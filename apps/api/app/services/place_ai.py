"""Durable single-flight place research. Never replay a committed paid-call reservation."""

import asyncio
import calendar
import logging
from collections.abc import AsyncIterator, Iterable
from contextlib import asynccontextmanager, suppress
from datetime import date, datetime, time, timedelta
from typing import Any
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from fastapi import FastAPI, HTTPException
from kortravelcommon.feature.category import PlaceCategoryCode
from sqlalchemy import JSON, case, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.clients.kor_travel_map import (
    KorTravelMapClient,
    KorTravelMapFeatureNotFound,
    create_kor_travel_map_client,
)
from app.core.config import settings
from app.core.feature_alias_contract import parse_canonical_feature_uuid
from app.db import session
from app.models.place_ai import PlaceAI as P
from app.models.place_ai import PlaceAIBudget as Budget
from app.models.place_ai import PlaceAIRevision as Revision
from app.models.poi import TripDayPoi as Poi
from app.models.poi_research import PoiResearchRequest
from app.models.trip import Trip
from app.services.feature_detail import address_line

type Doc = dict[str, Any]
KST = ZoneInfo("Asia/Seoul")
logger = logging.getLogger(__name__)
COMMON = ["homepage", "visit", "reservations", "notices", "family", "reviews"]
AUTO = ["exhibitions", "notices"]


def now() -> datetime:
    return datetime.now(KST)


def _fields(category: str) -> list[str]:
    if category == "infer":
        return [*COMMON, "exhibitions", "menus"]
    return [*COMMON, "exhibitions" if category in ("gallery", "museum") else "menus"]


def _expires(stamp: str) -> datetime:
    start = datetime.fromisoformat(stamp).astimezone(KST)
    year, m = divmod(start.year * 12 + start.month + 2, 12)
    return start.replace(
        year=year, month=m + 1, day=min(start.day, calendar.monthrange(year, m + 1)[1])
    )


def _ends(data: Doc) -> dict[str, date]:
    return {
        f"{e['id']}:{e['end_date']}": date.fromisoformat(e["end_date"])
        for e in data.get("exhibitions", [])
        if e.get("end_date") and not e.get("permanent") and not e.get("cancelled")
    }


def _expired(p: P, at: datetime) -> list[str]:
    if not p.data or p.hidden or p.job or p.error or p.candidate:
        return []
    clocks = p.policy.get("checked", {})
    attempts = p.policy.get("attempted", {})
    expired = [
        k
        for k in _fields(p.data["category"])
        if _expires(clocks.get(k, p.policy.get("initial_at", p.data["checked_at"]))) <= at
        and (k not in attempts or _expires(attempts[k]) <= at)
    ]
    if "exhibitions" not in expired and any(
        d < at.date() and key not in p.policy.get("seen", []) for key, d in _ends(p.data).items()
    ):
        expired.append("exhibitions")
    return expired


def _schedule(p: P, at: datetime) -> None:
    p.due = None
    if (
        not p.data
        or p.hidden
        or p.error
        or p.candidate
        or p.data["category"] not in ("museum", "gallery")
    ):
        return
    end = max(_ends(p.data).values(), default=None)
    if not end or end < at.date() or end.isoformat() in p.policy.get("cycles", []):
        return
    due = datetime.combine(end - timedelta(days=1), time(9), KST)
    checked = p.policy.get("checked", {}).get("exhibitions", p.data["checked_at"])
    if (manual := p.policy.get("attempted", {}).get("exhibitions")) and datetime.fromisoformat(
        manual
    ) >= due:
        return
    if datetime.fromisoformat(checked) < due:
        p.due = due


def _reference(value: Poi | str | UUID | None) -> str | None:
    if isinstance(value, Poi):
        if (
            value.source not in (None, "feature")
            or value.external_ref is not None
            or value.deleted_at
            or value.feature_link_broken_at
        ):
            return None
        value = value.feature_uuid or value.feature_id
    try:
        return str(parse_canonical_feature_uuid(str(value)))
    except ValueError:
        return None


def _job(kind: str, fields: list[str] | None = None) -> Doc:
    return dict(kind=kind, fields=fields or [], id=str(uuid4()))


async def enqueue(db: AsyncSession, pois: Iterable[Poi | str | UUID | None]) -> None:
    ids = sorted({key for poi in pois if (key := _reference(poi))})
    if not ids or not settings.place_ai_enabled:
        return
    await db.flush()
    prior = set(
        await db.scalars(
            select(PoiResearchRequest.feature_id).where(
                PoiResearchRequest.feature_id.in_(ids),
                or_(
                    PoiResearchRequest.state == "accepted",
                    PoiResearchRequest.claim_id.is_not(None),
                    PoiResearchRequest.attempts > 0,
                ),
            )
        )
    )
    at = now()
    rows = [
        dict(
            feature_id=key,
            updated_at=at,
            job=None if key in prior else _job("initial"),
            due=None if key in prior else at,
            error="legacy" if key in prior else None,
        )
        for key in ids
    ]
    await db.execute(insert(P).values(rows).on_conflict_do_nothing(index_elements=[P.feature_id]))


async def backfill(db: AsyncSession, trip_id: UUID, maximum: int | None) -> int:
    if not settings.place_ai_enabled or not settings.place_ai_api_key:
        raise HTTPException(503, "AI 장소 보강을 사용할 수 없습니다.")
    pois = await db.scalars(select(Poi).where(Poi.trip_id == trip_id, Poi.deleted_at.is_(None)))
    keys = sorted(
        {
            key
            for poi in pois
            if (key := _reference(poi))
            and (
                not (poi.feature_snapshot or {}).get("category")
                or _category(poi.feature_snapshot or {})
            )
        }
    )
    if not keys:
        return 0
    existing = set(await db.scalars(select(P.feature_id).where(P.feature_id.in_(keys))))
    prior = set(
        await db.scalars(
            select(PoiResearchRequest.feature_id).where(PoiResearchRequest.feature_id.in_(keys))
        )
    )
    pending = [key for key in keys if key not in existing and key not in prior]
    if maximum is None or not pending:
        return len(pending)
    if len(pending) > maximum:
        raise HTTPException(409, "장소 수가 변경되었습니다. 다시 확인해 주세요.")
    at = now()
    inserted = await db.scalars(
        insert(P)
        .values(
            [dict(feature_id=key, updated_at=at, job=_job("initial"), due=at) for key in pending]
        )
        .on_conflict_do_nothing(index_elements=[P.feature_id])
        .returning(P.feature_id)
    )
    return len(inserted.all())


def _audit(db: AsyncSession, p: P, action: str, reason: str = "", actor: object = None) -> None:
    p.revision += 1
    p.updated_at = now()
    db.add(
        Revision(
            feature_id=p.feature_id,
            revision=p.revision,
            action=action,
            reason=reason,
            actor=str(actor) if actor else None,
            created_at=p.updated_at,
            snapshot=dict(
                data=p.data,
                candidate=p.candidate,
                policy=p.policy,
                hidden=p.hidden,
                job=p.job,
                error=p.error,
            ),
        )
    )


async def _linked(db: AsyncSession, trip_id: UUID, poi_id: UUID, lock: bool = False) -> P | None:
    query = (
        select(Poi)
        .join(Trip, Trip.trip_id == Poi.trip_id)
        .where(
            Poi.trip_id == trip_id,
            Poi.attachment_id == poi_id,
            Poi.deleted_at.is_(None),
            Trip.deleted_at.is_(None),
        )
    )
    poi = await db.scalar(
        query.with_for_update(read=True).execution_options(populate_existing=True)
        if lock
        else query
    )
    if not poi:
        raise HTTPException(404, "POI not found")
    key = _reference(poi)
    return await db.get(P, key, with_for_update=lock, populate_existing=True) if key else None


async def _recheck(p: P, data: Doc) -> Doc:
    from app.services.place_ai_photos import recheck_photos

    return await recheck_photos(data, p.feature_id, name=p.name, address=p.address)


def _display_hours(data: Doc) -> Doc:
    """사용자 응답 사본에만 Common의 주간 일정과 예외일을 표시한다."""
    from app.services.opening_hours import hours_summary, opening_hours_text

    visit = data.get("visit") or {}
    for item in [visit, *data.get("exhibitions", [])]:
        hours = item.get("opening_hours")
        if not hours:
            continue
        summary = hours_summary(hours)
        lines = [opening_hours_text(hours)]
        if summary and summary.exceptions:
            if item is visit:
                item["hours_exceptions"] = summary.exceptions
            else:
                lines.extend(summary.exceptions)
        item["hours"] = " · ".join(line.replace("\n", " · ") for line in lines if line) or None
    return data


async def _info(p: P | None) -> Doc:
    if not p or p.hidden:
        return dict(status="empty", data=None, refreshable=[], refreshing=False)
    status = "ready" if p.data else "pending" if p.job else "failed" if p.error else "empty"
    notice = None
    if not p.data:
        if p.candidate:
            notice = "AI 검색을 마쳤습니다. 확인된 항목부터 공개됩니다."
        elif p.error == "no_evidence":
            notice = "공개 자료에서 확인할 수 있는 정보가 없습니다."
        elif p.error and p.error not in {"unsupported", "legacy"}:
            notice = "AI 정보를 확인하지 못했습니다. 기존 장소 정보는 그대로 볼 수 있습니다."
    return dict(
        status=status,
        notice=notice,
        data={
            **_display_hours(await _recheck(p, p.data)),
            "checked_fields": dict(p.policy.get("checked", {})),
        }
        if p.data
        else None,
        refreshable=_expired(p, now()) if settings.place_ai_enabled else [],
        refreshing=bool(p.job and p.data),
    )


async def get_info(db: AsyncSession, trip_id: UUID, poi_id: UUID) -> Doc:
    return await _info(await _linked(db, trip_id, poi_id))


async def refresh_info(db: AsyncSession, trip_id: UUID, poi_id: UUID, user_id: UUID) -> Doc:
    p = await _linked(db, trip_id, poi_id, True)
    if p and p.job and not p.hidden:
        return await _info(p)
    if not p or not user_id or not settings.place_ai_enabled or not (fields := _expired(p, now())):
        raise HTTPException(409, "Refresh unavailable")
    p.job = _job("user", fields)
    p.due = now()
    _audit(db, p, "user_refresh", ",".join(fields))
    return await _info(p)


def _status() -> Any:
    return case(
        (P.hidden, "hidden"),
        (P.job.is_not(None), "pending"),
        (P.candidate.is_not(None), "review"),
        (P.error.is_not(None), "failed"),
        (P.data.is_not(None), "ready"),
        else_="empty",
    )


async def _row(db: AsyncSession, p: P, status: str) -> Doc:
    history = await db.execute(
        select(Revision.revision, Revision.action, Revision.created_at, Revision.reason)
        .where(Revision.feature_id == p.feature_id)
        .order_by(Revision.revision.desc())
    )
    auto = (
        p.due
        if not p.job and p.due and await db.scalar(select(_active(p.feature_id, p.due)))
        else None
    )
    return dict(
        feature_id=p.feature_id,
        name=p.name,
        address=p.address,
        revision=p.revision,
        status=status,
        data=await _recheck(p, p.data) if p.data else None,
        candidate=await _recheck(p, p.candidate) if p.candidate else None,
        hidden=p.hidden,
        updated_at=p.updated_at.isoformat(),
        error=p.error,
        next_auto_at=auto.isoformat() if auto else None,
        history=[
            dict(
                revision=h.revision,
                action=h.action,
                reason=h.reason,
                created_at=h.created_at.isoformat(),
            )
            for h in history
        ],
    )


async def admin_list(
    db: AsyncSession, q: str | None = "", status: str | None = "", limit: int = 50, offset: int = 0
) -> Doc:
    query = select(P, _status())
    if q:
        query = query.where(
            or_(*(col.icontains(q, autoescape=True) for col in (P.name, P.address, P.feature_id)))
        )
    if status:
        query = query.where(_status() == status)
    total = await db.scalar(select(func.count()).select_from(query.subquery()))
    rows = await db.execute(
        query.order_by(P.updated_at.desc(), P.feature_id).offset(offset).limit(limit)
    )
    return dict(items=[await _row(db, p, s) for p, s in rows], total=total)


def _validate(data: Doc) -> Doc:
    from app.services.place_ai_provider import validate_result

    return validate_result(data)


def _merge(old: Doc | None, new: Doc, fields: list[str], at: datetime) -> Doc:
    """Provider citation IDs are scoped to one call. Reindex before mixing editions."""
    from copy import deepcopy

    base = deepcopy(old or dict(category=new["category"], sources=[]))
    if new["category"] != base["category"]:
        raise ValueError("category mismatch")
    sources = {s["id"]: s for s in base["sources"]}
    incoming = deepcopy(new)
    renamed = {}
    for source in incoming["sources"]:
        key = source["id"]
        if key in sources and sources[key]["url"] != source["url"]:
            key = "s" + uuid4().hex[:12]
        renamed[source["id"]] = key
        sources[key] = {**source, "id": key}
    photos = {photo["id"]: photo for photo in base.get("photos", [])}
    for photo in incoming.get("photos", []):
        photo["source_id"] = renamed[photo["source_id"]]
        if photo["id"] in photos and photos[photo["id"]]["url"] != photo["url"]:
            raise ValueError("Conflicting photo identity")
        photos[photo["id"]] = photo
    for field in fields:
        value = incoming[field]
        if not value or (field == "visit" and not value.get("source_ids")):
            continue
        for fact in value if isinstance(value, list) else [value]:
            fact["source_ids"] = [renamed[i] for i in fact["source_ids"]]
        if field in ("family", "notices", "reviews", "reservations"):
            # A reservation target is independently editable. Notes have no stable
            # ID, so only replace exact matches, including date and menu scope.
            keys = (
                ("target",)
                if field == "reservations"
                else ("text", "menu_id", "start_date", "end_date")
            )
            prior_items = {tuple(item.get(k) for k in keys): item for item in base.get(field, [])}
            for item in value:
                identity = tuple(item.get(k) for k in keys)
                previous = prior_items.pop(identity, None)
                if previous and field == "reservations" and previous["status"] == item["status"]:
                    for k, v in previous.items():
                        if item.get(k) is None:
                            item[k] = v
                    item["source_ids"] = list(
                        dict.fromkeys(item["source_ids"] + previous["source_ids"])
                    )
            value.extend(prior_items.values())
        if field == "exhibitions":
            # 이미 같은 전시로 확인된 항목만 이전 판의 관람시간과 근거를 유지한다.
            previous_shows = {show["id"]: show for show in base.get(field, [])}
            for show in value:
                old_show = previous_shows.get(show["id"])
                if not old_show or show.get("opening_hours") or show.get("hours"):
                    continue
                if old_show.get("opening_hours") or old_show.get("hours"):
                    show["opening_hours"] = old_show.get("opening_hours")
                    show["hours"] = old_show.get("hours")
                    show["source_ids"] = list(
                        dict.fromkeys(show["source_ids"] + old_show["source_ids"])
                    )
        if field in ("exhibitions", "menus"):
            ids = {item["id"] for item in value}
            value.extend(
                item
                for item in base.get(field, [])
                if item["id"] not in ids
                and (
                    field == "menus"
                    or not item.get("end_date")
                    or item["end_date"] >= at.date().isoformat()
                )
            )
        if field == "visit" and base.get(field):
            prior = base[field]
            if value.get("opening_hours"):
                for key in ("hours", "closed_days", "break_time"):
                    prior.pop(key, None)
            elif value.get("hours"):
                prior.pop("opening_hours", None)
            value = {**prior, **{k: v for k, v in value.items() if v}}
            value["source_ids"] = list(dict.fromkeys(prior["source_ids"] + value["source_ids"]))
        base[field] = value
    photo_ids = {
        i
        for field in ("menus", "exhibitions")
        for item in base.get(field, [])
        for i in item.get("photo_ids", [])
    }
    base["photos"] = [
        photo for key, photo in photos.items() if key in photo_ids or photo["kind"] == "menu_board"
    ]
    used = {photo["source_id"] for photo in base["photos"]}
    for k in _fields(new["category"]):
        obj = base.get(k)
        for fact in obj if isinstance(obj, list) else [obj]:
            if fact:
                used.update(fact["source_ids"])
    base.update(sources=[s for key, s in sources.items() if key in used], checked_at=at.isoformat())
    return _validate(base)


def _publish(p: P, data: Doc, fields: list[str], stamp: str) -> None:
    checked = {**p.policy.get("checked", {}), **dict.fromkeys(fields, stamp)}
    if not fields and p.data:
        data = {**data, "checked_at": p.data["checked_at"]}
    p.policy = {"initial_at": (p.data or data)["checked_at"], **p.policy}
    seen = set(p.policy.get("seen", []))
    if "exhibitions" in fields:
        for version in (p.data or {}, data):
            seen.update(
                k
                for k, d in _ends(version).items()
                if d < datetime.fromisoformat(stamp).astimezone(KST).date()
            )
    p.policy = {**p.policy, "checked": checked, "seen": sorted(seen)}
    p.data = data


async def admin_action(
    db: AsyncSession,
    feature_id: str | UUID,
    user_id: object,
    *,
    revision: int,
    action: str,
    reason: str,
    fields: list[str] | None = None,
    data: Doc | None = None,
    restore_revision: int | None = None,
) -> Doc:
    p = await db.get(P, str(feature_id), with_for_update=True, populate_existing=True)
    if not p:
        raise HTTPException(404, "Place not found")
    if revision != p.revision or (p.job and action not in ("hide", "show")):
        raise HTTPException(409, "Revision changed or research in progress")
    if not reason.strip() or (fields and not set(fields) <= {*COMMON, "menus", "exhibitions"}):
        raise HTTPException(422, "Invalid reason or fields")
    if action in ("hide", "show"):
        p.hidden = action == "hide"
    elif action == "refresh":
        if (
            p.candidate
            or not settings.place_ai_enabled
            or (fields and p.data and not set(fields) <= set(_fields(p.data["category"])))
        ):
            raise HTTPException(409, "Review existing candidate or check research scope")
        p.error = None
        p.job = _job("admin", fields)
        p.due = now()
    elif action == "reject" and p.candidate:
        p.candidate = None
        p.error = None
    elif action == "publish" and p.candidate:
        allowed = p.policy["proposed"]
        selected = fields or allowed
        if not set(selected) <= set(allowed):
            raise HTTPException(422, "Field not researched")
        stamp = p.candidate["checked_at"]
        try:
            result = (
                _merge(p.data, p.candidate, selected, datetime.fromisoformat(stamp))
                if fields
                else p.candidate
            )
        except ValueError as exc:
            raise HTTPException(422, "Selection excludes a referenced item") from exc
        result = await _recheck(p, result)
        _publish(p, result, [k for k in selected if k in p.policy["evidenced"]], stamp)
        p.candidate = None
        p.error = None
    elif action == "edit" and data:
        try:
            result = _validate(data)
        except ValueError as exc:
            raise HTTPException(422, "Invalid place data") from exc
        prior = p.data or p.candidate
        if not prior or result["category"] != prior["category"]:
            raise HTTPException(409, "No matching edition")
        result["checked_at"] = prior["checked_at"]
        normalized = _validate(prior)
        changed = {k for k in _fields(result["category"]) if result[k] != normalized[k]}
        p.policy = {**p.policy, "protected": sorted(changed.union(p.policy.get("protected", [])))}
        p.data = await _recheck(p, result)
        p.candidate = None
        p.error = None
    elif action == "restore" and restore_revision is not None:
        saved = await db.get(Revision, (p.feature_id, restore_revision))
        if not saved or not saved.snapshot["data"]:
            raise HTTPException(409, "No published edition")
        restored = _validate(saved.snapshot["data"])
        live = {(photo["id"], photo["url"]) for photo in (p.data or {}).get("photos", [])}
        restored["photos"] = [
            photo for photo in restored["photos"] if (photo["id"], photo["url"]) in live
        ]
        available = {photo["id"] for photo in restored["photos"]}
        for item in restored["menus"] + restored["exhibitions"]:
            item["photo_ids"] = [i for i in item["photo_ids"] if i in available]
        p.data = await _recheck(p, restored)
        p.policy = {
            **p.policy,
            "checked": saved.snapshot["policy"].get("checked", {}),
            "protected": _fields(p.data["category"]),
        }
        p.candidate = None
        p.error = None
    else:
        raise HTTPException(409, "Invalid transition")
    if not p.job:
        _schedule(p, now())
    _audit(db, p, action, reason, user_id)
    await db.flush()
    return await _row(
        db, p, str(await db.scalar(select(_status()).where(P.feature_id == p.feature_id)))
    )


def _active(key: Any, due: Any = None) -> Any:
    from sqlalchemy import Date, cast

    query = (
        select(Poi.attachment_id)
        .join(Trip, Trip.trip_id == Poi.trip_id)
        .where(
            or_(
                Poi.feature_uuid.cast(P.feature_id.type) == key,
                (Poi.feature_uuid.is_(None)) & (Poi.feature_id == key),
            ),
            Poi.deleted_at.is_(None),
            Poi.feature_link_broken_at.is_(None),
            or_(Poi.external_ref.is_(None), Poi.external_ref == JSON.NULL),
            or_(Poi.source.is_(None), Poi.source == "feature"),
            Trip.deleted_at.is_(None),
        )
    )
    if due is not None:
        query = query.where(
            Trip.status.not_in(("completed", "archived")),
            Trip.end_date > cast(func.timezone("Asia/Seoul", due), Date) + 1,
        )
    return query.exists()


def _category(dto: Doc) -> str | None:
    code = dto.get("category")
    if code in ("01000000", "01040000", "02000000"):
        return "infer"
    if not isinstance(code, str) or code not in PlaceCategoryCode:
        return None
    return {"010401": "museum", "010402": "gallery"}.get(code[:6]) or {
        "0201": "restaurant",
        "0202": "cafe",
    }.get(code[:4])


async def _reserve(db: AsyncSession, at: datetime) -> bool:
    limit = settings.place_ai_monthly_limit
    if limit <= 0:
        return False
    stmt = insert(Budget).values(month=at.strftime("%Y-%m"), calls=1)
    return bool(
        await db.scalar(
            stmt.on_conflict_do_update(
                index_elements=[Budget.month],
                set_={"calls": Budget.calls + 1},
                where=Budget.calls < limit,
            ).returning(Budget.calls)
        )
    )


def _stop(db: AsyncSession, p: P, reason: str) -> None:
    p.error = reason
    _audit(db, p, "failed", reason)
    p.job = None
    p.due = None


async def _claim(db: AsyncSession, client: KorTravelMapClient) -> Doc | None:
    at = now()
    p = await db.scalar(
        select(P)
        .where(P.due <= at, or_(P.job.is_not(None), _active(P.feature_id, P.due)))
        .order_by(P.due, P.feature_id)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    if not p:
        return None
    if p.job and p.job.get("paid"):
        _stop(db, p, "outcome_unknown")
        return {}
    auto = not p.job
    if auto:
        _schedule(p, at)
        if not p.due or p.due > at:
            return {}
    job = p.job or _job("auto", AUTO)
    if not await db.scalar(select(_active(p.feature_id))):
        p.job = None
        p.due = None
        if not p.revision:
            await db.delete(p)
        else:
            _schedule(p, at)
            _audit(db, p, "cancelled", "unlinked")
        return {}
    try:
        async with asyncio.timeout(8):
            dto = await client.get_feature(p.feature_id)
    except KorTravelMapFeatureNotFound:
        dto = None
    except Exception:
        failures = job.get("preflight_failures", 0) + 1
        p.job = {**job, "preflight_failures": failures}
        p.due = at + timedelta(seconds=min(3600, 30 * 2 ** min(failures - 1, 7)))
        return {}
    if (
        not dto
        or str(dto.get("feature_uuid") or dto.get("feature_id")) != p.feature_id
        or dto.get("kind") != "place"
        or not (category := _category(dto))
    ):
        _stop(db, p, "unsupported")
        return {}
    name = str(dto.get("name") or "").strip()
    address = address_line(dto.get("address"))
    if not name or not address or (p.name and (p.name != name or p.address != address)):
        _stop(db, p, "identity_unverified")
        return {}
    p.name, p.address = name, address
    if category == "infer" and (p.data or p.candidate):
        category = (p.data or p.candidate or {})["category"]
    fields = job["fields"] or _fields(category)
    if not set(fields) <= set(_fields(category)) or (p.data and category != p.data["category"]):
        _stop(db, p, "category_changed")
        return {}
    at = now()
    if job["kind"] == "auto":
        _schedule(p, at)
        if not p.due or p.due > at or not await db.scalar(select(_active(p.feature_id, p.due))):
            p.job = None
            return {}
    elif not await db.scalar(select(_active(p.feature_id))):
        p.job = None
        if not p.revision:
            await db.delete(p)
            return {}
        _schedule(p, at)
        _audit(db, p, "cancelled", "unlinked")
        return {}
    if job["kind"] == "user" and p.data:
        # A user request coinciding with D-1 shares the paid call.
        _schedule(p, at)
        if p.due and p.due <= at and await db.scalar(select(_active(p.feature_id, p.due))):
            fields = list(dict.fromkeys([*fields, *AUTO]))
    if not await _reserve(db, at):
        p.job = job
        if job["kind"] == "auto":
            # Never keep an expired D-1 reservation in front of manual work.
            end = max(_ends(p.data or {}).values())
            if end.month == at.month:
                p.policy = {**p.policy, "cycles": [*p.policy.get("cycles", []), end.isoformat()]}
                p.job = None
                p.due = None
                _audit(db, p, "skipped", "monthly_limit")
                return {}
        p.due = (
            at.replace(day=1, hour=0, minute=0, second=0, microsecond=0) + timedelta(days=32)
        ).replace(day=1)
        return {}
    if job["kind"] == "auto":
        cycle = max(_ends(p.data or {}).values()).isoformat()
        job = {**job, "end": cycle}
        p.policy = {**p.policy, "cycles": [*p.policy.get("cycles", []), cycle]}
    p.job = {**job, "fields": fields, "paid": at.isoformat()}
    p.due = at + timedelta(minutes=10)
    _audit(db, p, "reserved", job["kind"])
    return dict(
        key=p.feature_id,
        job=p.job,
        name=name,
        address=address,
        category=category,
        fields=fields,
        dto=dto,
    )


def _conflicts(dto: Doc, data: Doc) -> set[str]:
    from app.services.feature_detail import _business_hours, _homepage
    from app.services.opening_hours import hours_summary

    detail = dto.get("detail") or {}
    site = _homepage(dto.get("urls"), detail)
    hours, summary = _business_hours(detail, fuel=False)
    conflicts = set()
    if site and data.get("homepage") and site.rstrip("/") != data["homepage"]["url"].rstrip("/"):
        conflicts.add("homepage")
    schedule = data["visit"].get("opening_hours")
    if schedule and (hours or summary):
        candidate = hours_summary(schedule)
        original = detail.get("business_hours") or detail.get("opening_hours")
        if (
            not isinstance(original, dict)
            or original.get("timezone", "Asia/Seoul") != schedule["timezone"]
            or not summary
            or not candidate
            or summary.week != candidate.week
            or summary.exceptions != candidate.exceptions
        ):
            conflicts.add("visit")
    for key, value in (
        ("hours", hours),
        ("admission", detail.get("admission")),
        ("closed_days", detail.get("closed_days")),
    ):
        if value and data["visit"].get(key) and value != data["visit"][key]:
            conflicts.add("visit")
    return conflicts


def _apply(p: P, claim: Doc, result: Doc, at: datetime) -> str:
    fields = claim["fields"]
    if claim["category"] == "infer":
        fields = [field for field in fields if field in _fields(result["category"])]
    elif result["category"] != claim["category"]:
        raise ValueError("Wrong category")
    if not set(fields) <= result.keys():
        raise ValueError("Incomplete response")
    from copy import deepcopy

    from app.services.feature_detail import _homepage
    from app.services.place_ai_identity import stabilize
    from app.services.place_ai_photos import attach_photos

    result = _validate(result)
    if result["photos"]:
        raise ValueError("Unexpected provider photos")
    stabilize(deepcopy(p.data or {}), result)
    evidenced = [
        k
        for k in fields
        if result[k]
        and (k != "visit" or any(v for key, v in result[k].items() if key != "source_ids"))
    ]
    dto = claim["dto"]
    site = _homepage(dto.get("urls"), dto.get("detail"))
    cited = {
        i
        for k in evidenced
        for fact in (result[k] if isinstance(result[k], list) else [result[k]])
        for i in fact["source_ids"]
    }
    verified = bool(
        site
        and site.startswith("https://")
        and any(
            source["id"] in cited and source["url"].rstrip("/") == site.rstrip("/")
            for source in result["sources"]
        )
        and (result["homepage"] or {}).get("scope") != "brand"
        and (not result["homepage"] or result["homepage"]["url"].rstrip("/") == site.rstrip("/"))
    )
    candidate = attach_photos(_merge(p.data, result, fields, at), dto, p.feature_id, at)
    blocked = set(fields) & (
        _conflicts(claim["dto"], candidate) | set(p.policy.get("protected", []))
    )
    # Never publish notes which reference a menu still awaiting review.
    if "menus" in blocked:
        blocked.update(
            k
            for k in ("family", "notices", "reviews")
            if k in fields and any(n.get("menu_id") for n in result[k])
        )
    kind = claim["job"]["kind"]
    if kind == "user":
        seen = set(p.policy.get("seen", []))
        if "exhibitions" in fields:
            seen.update(k for k, d in _ends(p.data or {}).items() if d < at.date())
        p.policy = {
            **p.policy,
            "attempted": {**p.policy.get("attempted", {}), **dict.fromkeys(fields, at.isoformat())},
            "seen": sorted(seen),
        }
    if kind == "admin" or not verified:
        blocked = set(fields)
    if blocked:
        safe = [k for k in evidenced if k not in blocked]
        if safe:
            partial = attach_photos(_merge(p.data, result, safe, at), dto, p.feature_id, at)
            _publish(p, partial, safe, at.isoformat())
        p.candidate = candidate
        p.policy = {**p.policy, "proposed": sorted(blocked), "evidenced": evidenced}
        return "review"
    _publish(p, candidate, evidenced, at.isoformat())
    if (
        claim["job"]["kind"] == "auto"
        and max(_ends(candidate).values(), default=date.min).isoformat() <= claim["job"]["end"]
    ):
        return "no_successor"
    return "published"


def _failure_code(exc: Exception) -> str:
    """Persist only fixed codes. Provider exceptions may contain the full response."""
    from json import JSONDecodeError

    if isinstance(exc, TimeoutError):
        return "search_timeout"
    if isinstance(exc, JSONDecodeError):
        return "invalid_json"
    if isinstance(exc, ValueError):
        return {
            "No supported facts": "no_evidence",
            "Unsupported place": "unsupported",
            "Duplicate JSON key": "duplicate_json_key",
            "Incomplete research": "incomplete_fields",
            "Unknown citation": "unverified_citation",
            "Missing citation": "missing_citation",
            "Uncited link": "uncited_link",
            "Invalid citation": "invalid_citation",
            "Unexpected visit hours": "invalid_visit_hours",
            "Unexpected exhibition hours": "invalid_exhibition_hours",
            "Invalid opening hours": "invalid_opening_hours",
            "Invalid place request": "invalid_request",
        }.get(str(exc), "validation_failed")
    return "outcome_unknown"


async def run_once(
    factory: async_sessionmaker[AsyncSession] | None = None,
    client: KorTravelMapClient | None = None,
) -> bool:
    if not settings.place_ai_enabled or not settings.place_ai_api_key:
        return False
    from app.services.place_ai_provider import research_place

    factory = factory or session.async_session_factory
    owned = client is None
    client = client or create_kor_travel_map_client(settings)
    try:
        async with factory.begin() as db:
            claim = await _claim(db, client)
    finally:
        if owned:
            await client.aclose()
    if not claim:
        return claim is not None
    failure = "outcome_unknown"
    try:
        async with asyncio.timeout(480):
            result = await research_place(
                claim["name"], claim["address"], claim["category"], claim["fields"]
            )
    except Exception as exc:
        failure = _failure_code(exc)
        result = None
    async with factory.begin() as db:
        p = await db.get(P, claim["key"], with_for_update=True)
        if p and p.job == claim["job"]:
            if result is None:
                if (
                    p.job
                    and p.job["kind"] == "initial"
                    and not p.job.get("retried")
                    and failure
                    in {
                        "invalid_json",
                        "incomplete_fields",
                        "unverified_citation",
                        "validation_failed",
                        "no_evidence",
                        "search_timeout",
                    }
                ):
                    p.job = {**_job("initial"), "retried": True}
                    p.due = now() + timedelta(seconds=30)
                    _audit(db, p, "failed", failure)
                else:
                    _stop(db, p, failure)
            else:
                try:
                    action = _apply(p, claim, result, now())
                except ValueError, KeyError, TypeError:
                    _stop(db, p, "invalid_result")
                else:
                    p.job = None
                    _schedule(p, now())
                    _audit(db, p, action, claim["job"]["kind"])
    return True


async def _worker(app: FastAPI) -> None:
    while True:
        try:
            worked = await run_once(client=app.state.kor_travel_map_client)
        except Exception:
            logger.warning("place_ai.worker_failed")
            worked = False
        await asyncio.sleep(0.2 if worked else 5)


@asynccontextmanager
async def place_ai_lifespan(app: FastAPI) -> AsyncIterator[None]:
    if not settings.place_ai_enabled or not settings.place_ai_api_key:
        yield
        return
    task = asyncio.create_task(_worker(app), name="place-ai")
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
