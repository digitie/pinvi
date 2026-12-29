"""여행 POI와 현재 공개 장소 보강본을 연결한다. 개인 핀은 조사 여부도 노출하지 않는다."""

from typing import Any, Literal

from sqlalchemy import JSON, Text, and_, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql import ColumnElement

from app.models.place_ai import PlaceAI as AI
from app.models.poi import TripDayPoi as Poi
from app.services import place_ai
from app.services.place_ai_questions import CATEGORIES

Kind = Literal["map", "manual", "private", "external"]
Status = Literal["empty", "pending", "ready", "failed", "review", "hidden", "excluded"]


def _manual() -> ColumnElement[bool]:
    return and_(
        Poi.source.is_(None) | (Poi.source == "manual"),
        or_(Poi.external_ref.is_(None), Poi.external_ref == JSON.NULL),
        Poi.feature_id.is_(None),
        Poi.feature_uuid.is_(None),
    )


def _private() -> ColumnElement[bool]:
    return or_(Poi.is_private.is_(True), and_(_manual(), Poi.is_private.is_(None)))


def kind(poi: Poi) -> Kind:
    manual = (
        poi.source in (None, "manual")
        and poi.external_ref is None
        and not poi.feature_uuid
        and poi.feature_id is None
    )
    if poi.is_private or (manual and poi.is_private is None):
        return "private"
    if manual:
        return "manual"
    return "map" if poi.feature_id or poi.feature_uuid else "external"


async def filters(
    db: AsyncSession, place_kind: Kind | None, status: Status | None, confidence: int | None
) -> list[ColumnElement[bool]]:
    predicates: list[ColumnElement[bool]] = []
    if place_kind:
        linked = or_(Poi.feature_id.is_not(None), Poi.feature_uuid.is_not(None))
        predicates.append(
            {
                "private": _private(),
                "manual": _manual() & ~_private(),
                "map": linked & ~_private(),
                "external": ~linked & ~_manual() & ~_private(),
            }[place_kind]
        )
    if status == "excluded":
        predicates.append(_private())
    if not confidence and status in (None, "excluded"):
        return predicates
    predicates.append(~_private())
    matches = select(AI.feature_id).where(AI.policy["private"].astext.is_distinct_from("true"))
    if confidence:
        matches = matches.where(AI.data["confidence"].astext == str(confidence))
    if status and status not in ("empty", "excluded"):
        matches = matches.where(place_ai._status() == status)
    if status == "empty" and not confidence:
        matches = matches.where(place_ai._status() != "empty")
    # 지도 장소는 DB에서 대조한다. 직접 등록은 주소 변경 뒤 이전 보강을 재사용하지 않도록
    # 보강 기록이 있는 후보에 한해 등록 때와 같은 키 생성기로 검증한다.
    matched = and_(
        Poi.feature_link_broken_at.is_(None),
        Poi.source.is_(None) | (Poi.source == "feature"),
        or_(Poi.external_ref.is_(None), Poi.external_ref == JSON.NULL),
        func.coalesce(cast(Poi.feature_uuid, Text), Poi.feature_id, "").in_(matches),
    )
    if place_kind != "map":
        candidates = matches.where(AI.feature_id.startswith("pin:")).subquery()
        rows = await db.execute(
            select(Poi, candidates.c.feature_id)
            .join(
                candidates,
                func.split_part(candidates.c.feature_id, ":", 2) == cast(Poi.attachment_id, Text),
            )
            .where(_manual(), Poi.deleted_at.is_(None), Poi.is_private.is_(False))
        )
        pins = [p.attachment_id for p, key in rows if place_ai._key(p) == key]
        if pins:
            matched = or_(matched, Poi.attachment_id.in_(pins))
    if status == "empty":
        predicates.append(~matched if not confidence else Poi.attachment_id.is_(None))
    else:
        predicates.append(matched)
    return predicates


async def summaries(db: AsyncSession, pois: list[Poi]) -> dict[str, dict[str, Any]]:
    keys = {p.attachment_id: place_ai._key(p) for p in pois if kind(p) != "private"}
    records = {}
    if ids := [key for key in keys.values() if key]:
        rows = await db.execute(
            select(AI, place_ai._status()).where(
                AI.feature_id.in_(ids), AI.policy["private"].astext.is_distinct_from("true")
            )
        )
        records = {row.feature_id: (row, status) for row, status in rows}
    result: dict[str, dict[str, Any]] = {}
    for poi in pois:
        private = kind(poi) == "private"
        key = keys.get(poi.attachment_id)
        ai, status = records.get(key or "", (None, "excluded" if private else "empty"))
        result[str(poi.attachment_id)] = _summary(poi, ai, status)
    return result


def _label(code: str | None) -> str | None:
    if isinstance(code, str) and code in CATEGORIES:
        return CATEGORIES[code].label.split(">")[-1].strip()
    return None


def _summary(poi: Poi, ai: AI | None, status: str) -> dict[str, Any]:
    data = ai.data if ai and ai.data else {}
    item = data.get("classification") or {}
    policy = ai.policy if ai else {}
    code = place_ai._override(policy) or policy.get("original_code")
    sources = [
        {"title": s["title"], "url": s["url"]}
        for s in data.get("sources", [])
        if s.get("title") and str(s.get("url", "")).startswith("https://")
    ]
    return dict(
        kind=kind(poi),
        status=status,
        confidence=data.get("confidence"),
        category=_label(code or poi.feature_snapshot.get("category")),
        proposed=_label(item.get("code")),
        reason=item.get("reason"),
        checked_at=data.get("checked_at"),
        sources=sources[:5],
        source_count=len(sources),
        address=ai.address if ai else None,
        has_record=ai is not None,
    )
