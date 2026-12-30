# SPDX-License-Identifier: GPL-3.0-or-later
# SPDX-FileCopyrightText: 2026 Youn-sok Choi (digitie)
"""게시와 같은 트랜잭션에 최신 판만 예약하고 커밋된 공개본을 Map에 전달한다."""

import asyncio
import json
import logging
from time import time
from typing import Any
from uuid import uuid4

import httpx
from kortravelcommon.public_enrichment import PinviPublicData, index_sources
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.clients.kor_travel_map_enrichment import MapEnrichmentClient, MapEnrichmentRejected
from app.core.config import settings
from app.core.feature_alias_contract import parse_canonical_feature_uuid
from app.db import session
from app.models.place_ai import PlaceAI
from app.services.place_ai_questions import UNKNOWN

type Doc = dict[str, Any]
logger = logging.getLogger(__name__)
_ACTIONS = {
    "published",
    "no_successor",
    "publish",
    "edit",
    "restore",
    "hide",
    "show",
    "lock_classification",
    "unlock_classification",
    "undo_classification",
}
# 용량이 부족하면 방문 정보와 공지를 우선한다. 메뉴는 참조 메모보다 먼저 결정한다.
_FACTS = (
    "visit",
    "homepage",
    "notices",
    "menus",
    "reservations",
    "exhibitions",
    "tips",
    "family",
    "reviews",
)
_PUBLIC = {*_FACTS, "confidence", "checked_at", "sources"}


def _size(value: Doc) -> int:
    return len(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode())


def enqueue(place: PlaceAI, action: str) -> None:
    if action not in _ACTIONS or not place.data or place.policy.get("private"):
        return
    try:
        parse_canonical_feature_uuid(place.feature_id)
    except ValueError:
        return
    previous = place.policy.get("map_sync", {})
    place.policy = {
        **place.policy,
        "map_sync": {"pending": place.revision, "completed": previous.get("completed", 0)},
    }


def _public_data(data: Doc) -> Doc:
    from app.services.place_ai_provider import Result, public_fields

    selected = {k: v for k, v in public_fields(data).items() if k in _PUBLIC}
    for field in ("menus", "exhibitions"):
        for item in selected.get(field, []):
            item.pop("photo_ids", None)
    for reservation in selected.get("reservations", []):
        reservation.pop("notes", None)
    photo_sources = {photo.get("source_id") for photo in data.get("photos", [])}
    selected["sources"] = [
        source
        for source in selected.get("sources", [])
        if not source["id"].startswith("media_") and source["id"] not in photo_sources
    ]
    # 중첩 필드도 공개 스키마에 선언된 값만 내보낸다. 분류는 별도 확정값만 사용한다.
    result = Result.model_validate({**selected, "category": data["category"]}, extra="ignore")
    clean = result.model_dump(mode="json", include=_PUBLIC, exclude_unset=True)
    sources = index_sources((s["id"], s) for s in clean["sources"])
    metadata: Doc = {k: clean[k] for k in ("confidence", "checked_at") if k in clean}
    payload: Doc = {**metadata, "sources": []}
    for key in _FACTS:
        if key in clean:
            payload[key] = None if key in ("visit", "homepage") else []

    # Map의 최대 판 번호와 분류까지 포함해 UTF-8 본문 크기를 계산한다.
    remaining = 256 * 1024 - _size(
        {"revision": 9007199254740991, "category_code": "99999999", "data": payload}
    )
    used: set[str] = set()
    menus: set[str] = set()
    for key in _FACTS:
        group = clean.get(key)
        if not group:
            continue
        for item in group if isinstance(group, list) else [group]:
            refs = [sid for sid in item.get("source_ids", []) if sid in sources]
            if not refs or (item.get("menu_id") and item["menu_id"] not in menus):
                continue
            item["source_ids"] = refs
            urls = {sources[sid]["url"] for sid in refs}
            if key == "homepage" and item["url"] not in urls:
                continue
            for link in ("url", "booking_url"):
                if item.get(link) and item[link] not in urls:
                    item[link] = None
            # 항목과 새 근거를 한 묶음으로 넣는다. 각 배열 구분자 한 바이트도 예약한다.
            extra = set(refs) - used
            cost = _size(item) + 1 + sum(_size(sources[sid]) + 1 for sid in extra)
            if cost > remaining:
                continue
            remaining -= cost
            used.update(extra)
            if key == "menus":
                menus.add(item["id"])
            if isinstance(group, list):
                payload[key].append(item)
            else:
                payload[key] = item
    if not used:
        payload = {**metadata, "sources": []}
    else:
        payload["sources"] = [source for sid, source in sources.items() if sid in used]
    return PinviPublicData.model_validate(payload).model_dump(mode="json", exclude_unset=True)


async def run_once(factory: async_sessionmaker[AsyncSession], client: MapEnrichmentClient) -> bool:
    from app.services.place_ai import _override

    now = time()
    sync = PlaceAI.policy["map_sync"]
    async with factory.begin() as db:
        place = await db.scalar(
            select(PlaceAI)
            .where(
                PlaceAI.data.is_not(None),
                PlaceAI.revision > 0,
                PlaceAI.feature_id.regexp_match(r"^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$"),
                or_(
                    PlaceAI.policy["private"].is_(None), PlaceAI.policy["private"].astext == "false"
                ),
                or_(
                    # 도입 전의 공개본은 첫 선점 때 대기 판을 만든다.
                    sync.is_(None) & PlaceAI.hidden.is_(False),
                    sync["pending"].as_integer().is_not(None)
                    & or_(sync["next_at"].is_(None), sync["next_at"].as_float() <= now),
                ),
            )
            .order_by(PlaceAI.hidden.desc(), sync.is_(None), PlaceAI.updated_at, PlaceAI.feature_id)
            .limit(1)
            .with_for_update(skip_locked=True)
        )
        if place is None:
            return False
        state = place.policy.get("map_sync", {})
        fid = place.feature_id
        revision = state.get("pending", place.revision)
        data = None if place.hidden else place.data
        code = None if place.hidden else _override(place.policy)
        if code == UNKNOWN:
            code = None
        lease = str(uuid4())
        state = {**state, "pending": revision, "lease": lease, "next_at": now + 30}
        place.policy = {**place.policy, "map_sync": state}

    # 네트워크 대기 중에는 게시 행을 잠그지 않는다. 중단되면 선점 만료 후 같은 판을 재전송한다.
    rejected = False
    try:
        ok = await client.put(fid, revision, code, _public_data(data) if data is not None else None)
    except MapEnrichmentRejected:
        rejected, ok = True, False
    except Exception:
        ok = False
    async with factory.begin() as db:
        place = await db.get(PlaceAI, fid, with_for_update=True)
        if place is None or place.policy.get("map_sync", {}).get("lease") != lease:
            return True
        if rejected:
            state = {"failed": revision, "completed": state.get("completed", 0)}
            logger.warning("place_ai.map_sync_rejected")
        elif ok:
            state = {"completed": revision}
        else:
            attempts = state.get("attempts", 0) + 1
            state = {
                "pending": revision,
                "completed": state.get("completed", 0),
                "attempts": attempts,
                "next_at": time() + min(3600, 5 * 2 ** min(attempts - 1, 10)),
            }
            logger.warning("place_ai.map_sync_retry")
        place.policy = {**place.policy, "map_sync": state}
    return True


async def worker() -> None:
    token = settings.pinvi_kor_travel_map_enrichment_token
    if token is None:
        return
    async with httpx.AsyncClient(
        base_url=settings.pinvi_kor_travel_map_api_base_url, trust_env=False, timeout=8
    ) as http:
        client = MapEnrichmentClient(http, token=token.get_secret_value())
        while True:
            try:
                worked = await run_once(session.async_session_factory, client)
            except Exception:
                logger.warning("place_ai.map_sync_worker_failed")
                worked = False
            await asyncio.sleep(0.05 if worked else 2)
