"""Only Map's current, explicitly licensed originals can back AI place photo references."""

import asyncio
from copy import deepcopy
from datetime import datetime
from hashlib import sha256
from typing import Any
from zoneinfo import ZoneInfo

from app.clients.kor_travel_map import create_kor_travel_map_client
from app.core.config import settings
from app.services.feature_detail import address_line
from app.services.source_introduction import source_image_url, visitor_info_of, visitor_introduction

type Doc = dict[str, Any]
_KST = ZoneInfo("Asia/Seoul")
_EXPIRY = ("expires_at", "rights_expires_at", "valid_until")


def _active(record: Doc, at: datetime) -> bool:
    if any(record.get(k) for k in ("revoked", "revoked_at", "rights_revoked_at", "rights_revoked")):
        return False
    for key in _EXPIRY:
        if (stamp := record.get(key)) is not None:
            try:
                end = datetime.fromisoformat(stamp)
                if end.tzinfo is None or end <= at:
                    return False
            except TypeError, ValueError:
                return False
    return True


def _clear(data: Doc) -> Doc:
    result = deepcopy(data)
    result["photos"] = []
    for field in ("menus", "exhibitions"):
        for item in result.get(field, []):
            item["photo_ids"] = []
    result["sources"] = [s for s in result.get("sources", []) if not s["id"].startswith("media_")]
    return result


def attach_photos(data: Doc, dto: Doc, feature_id: str, at: datetime) -> Doc:
    """Rebuild from a worker's Map DTO. Never forward URLs or matches proposed by a model."""
    result = _clear(data)
    info = visitor_info_of(dto)
    if (
        not info
        or dto.get("kind") != "place"
        or str(dto.get("feature_uuid") or dto.get("feature_id")) != feature_id
        or not _active(info, at)
        or not _active(dto, at)
    ):
        return result
    images = info.get("images")
    if not isinstance(images, list):
        return result
    eligible = []
    blocked = set()
    deadlines: dict[str, str] = {}
    for raw in images:
        if not isinstance(raw, dict):
            continue
        rights = raw.get("license")
        if not isinstance(rights, dict) or not _active(raw, at) or not _active(rights, at):
            blocked.add(source_image_url(raw.get("url")))
        else:
            url = source_image_url(raw.get("url"))
            if url:
                # A changed or missing expiry must not revive an earlier grant.
                deadline = "|".join(
                    str(r.get(k) or "") for r in (dto, info, raw, rights) for k in _EXPIRY
                )
                if deadlines.setdefault(url, deadline) != deadline:
                    blocked.add(url)
                eligible.append(raw)
    intro = visitor_introduction(
        {**info, "images": eligible, "unverified_images": []}, name=str(dto.get("name") or "")
    )
    if not intro:
        return result
    food = data["category"] in ("restaurant", "cafe")
    for image in intro.images:
        title = image.title
        if (
            not title
            or image.url in blocked
            or any(c in title + (image.author or "") for c in "<>")
        ):
            continue
        # A place-level gallery is not evidence for a particular dish or exhibition.
        target = None
        if food and title in {"메뉴판", "가격표", "메뉴 보드", f"{dto.get('name')} 메뉴판"}:
            kind = "menu_board"
        else:
            field, key = ("menus", "name") if food else ("exhibitions", "title")
            matches = [
                i
                for i in result.get(field, [])
                if title
                in (
                    i[key],
                    f"{dto.get('name')} {i[key]}",
                    f"{i[key]} 포스터" if not food else i[key],
                )
            ]
            if len(matches) != 1:
                continue
            target = matches[0]
            kind = "dish" if food else ("poster" if title.endswith("포스터") else "exhibition")
        credit = f"{title} · {image.attribution}"
        if image.author:
            credit += f" ({image.author})"
        credit += f" · {image.license_label}"
        identity = "\0".join((feature_id, image.url, credit, kind, deadlines[image.url]))
        digest = sha256(identity.encode()).hexdigest()[:32]
        pid, sid = "photo_" + digest, "media_" + digest
        result["sources"].append(dict(id=sid, title=credit, url=image.license_url))
        result["photos"].append(dict(id=pid, url=image.url, alt=title, kind=kind, source_id=sid))
        if target is not None:
            target["photo_ids"].append(pid)
    return result


async def recheck_photos(data: Doc, feature_id: str, *, name: str, address: str) -> Doc:
    """Read/restore only the intersection of this edition and the current Map grant."""
    if not data.get("photos"):
        return _clear(data)
    try:
        client = create_kor_travel_map_client(settings)
        try:
            async with asyncio.timeout(3):
                dto = await client.get_feature(feature_id)
        finally:
            await client.aclose()
        if (
            not dto
            or not name
            or not address
            or str(dto.get("name") or "").strip() != name
            or address_line(dto.get("address")) != address
        ):
            return _clear(data)
        current = attach_photos(data, dto, feature_id, datetime.now(_KST))
    except Exception:
        # A failed optional source must not expose stale photos or hide the place.
        return _clear(data)
    saved = {(p["id"], p["url"]) for p in data["photos"]}
    current["photos"] = [p for p in current["photos"] if (p["id"], p["url"]) in saved]
    ids = {p["id"] for p in current["photos"]}
    sources = {p["source_id"] for p in current["photos"]}
    current["sources"] = [
        s for s in current["sources"] if not s["id"].startswith("media_") or s["id"] in sources
    ]
    for field in ("menus", "exhibitions"):
        for item in current.get(field, []):
            item["photo_ids"] = [i for i in item["photo_ids"] if i in ids]
    return current
