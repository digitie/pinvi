# SPDX-License-Identifier: GPL-3.0-or-later
# SPDX-FileCopyrightText: 2026 Youn-sok Choi (digitie)
"""장소 AI의 공개 상태가 바뀐 여행에 커밋 후 재조회 신호만 보낸다."""

import asyncio
import logging
from collections.abc import Iterable
from uuid import UUID

from sqlalchemy import event, inspect, or_, select
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_session
from sqlalchemy.orm import Mapper, Session, SessionTransaction, load_only, object_session

from app.models.place_ai import PlaceAI
from app.models.poi import TripDayPoi as Poi
from app.models.trip import Trip
from app.services.place_ai_scope import pin_id
from app.services.realtime_broker import realtime_broker

logger = logging.getLogger(__name__)
_PENDING = "place_ai_changes"
_tasks: set[asyncio.Task[None]] = set()


def changed(db: Session, keys: Iterable[str]) -> None:
    tx = db.get_nested_transaction() or db.get_transaction()
    if tx is not None:
        db.info.setdefault(_PENDING, {}).setdefault(tx, set()).update(keys)


@event.listens_for(PlaceAI, "after_update")
def _updated(_mapper: Mapper[PlaceAI], _connection: Connection, place: PlaceAI) -> None:
    # 유료 호출 예약·재시도·Map 동기화처럼 화면에 변화가 없는 내부 쓰기는 제외한다.
    attrs = inspect(place).attrs
    if place.hidden and not attrs.hidden.history.has_changes():
        return
    job = attrs.job.history
    previous = job.deleted[0] if job.deleted else None
    policy = attrs.policy.history
    if (
        any(attrs[k].history.has_changes() for k in ("hidden", "data", "candidate", "error"))
        or (
            job.has_changes()
            and (
                bool(previous) != bool(place.job)
                or (previous or {}).get("deferred_until") != (place.job or {}).get("deferred_until")
            )
        )
        or (
            policy.deleted
            and any(
                policy.deleted[0].get(k) != place.policy.get(k)
                for k in ("locked_code", "corrected_code")
            )
        )
    ):
        db = object_session(place)
        if db is not None:
            changed(db, [place.feature_id])


@event.listens_for(Session, "after_transaction_end")
def _discard(db: Session, tx: SessionTransaction) -> None:
    if pending := db.info.get(_PENDING):
        pending.pop(tx, None)


@event.listens_for(Session, "after_commit")
def _committed(db: Session) -> None:
    pending = db.info.get(_PENDING)
    if not pending:
        return
    # 저장점 해제도 after_commit을 호출한다. 최상위 커밋까지 부모에 모은다.
    tx = db.get_nested_transaction() or db.get_transaction()
    if tx is None or not (keys := pending.pop(tx, None)):
        return
    if tx.parent is not None:
        pending.setdefault(tx.parent, set()).update(keys)
        return
    try:
        source = async_session(db)
        if source is None or not isinstance(source.bind, AsyncEngine):
            return
        task = asyncio.get_running_loop().create_task(_notify(source.bind, keys))
        _tasks.add(task)
        task.add_done_callback(_tasks.discard)
    except Exception:
        logger.warning("장소 AI 변경 알림 예약 실패")


async def _targets(db: AsyncSession, keys: set[str], trips: set[UUID]) -> set[UUID]:
    from app.services.place_ai import _key

    pins = {pid for key in keys if (pid := pin_id(key))}
    features = {key for key in keys if not key.startswith("pin:")}
    # 현재 조회와 같은 식별 규칙을 적용한다. 입력을 수정한 핀은 이전 작업과 분리된다.
    rows = await db.scalars(
        select(Poi)
        .join(Trip, Trip.trip_id == Poi.trip_id)
        .where(
            Poi.trip_id.in_(trips),
            Trip.deleted_at.is_(None),
            Poi.deleted_at.is_(None),
            Poi.feature_link_broken_at.is_(None),
            or_(
                Poi.attachment_id.in_(pins),
                Poi.feature_uuid.in_([UUID(key) for key in features]),
                (Poi.feature_uuid.is_(None)) & Poi.feature_id.in_(features),
            ),
        )
        .options(
            load_only(
                Poi.trip_id,
                Poi.attachment_id,
                Poi.source,
                Poi.is_private,
                Poi.external_ref,
                Poi.deleted_at,
                Poi.feature_link_broken_at,
                Poi.feature_uuid,
                Poi.feature_id,
                Poi.feature_snapshot,
                Poi.cache_target_lat,
                Poi.cache_target_lon,
            )
        )
    )
    return {poi.trip_id for poi in rows if _key(poi, consent=True) in keys}


async def _notify(engine: AsyncEngine, keys: set[str]) -> None:
    try:
        trips = await realtime_broker.connected_trip_ids()
        if not trips:
            return
        async with AsyncSession(engine) as db:
            targets = await _targets(db, keys, trips)
    except Exception:
        logger.warning("장소 AI 변경 알림 대상 조회 실패")
        return
    for trip_id in targets:
        try:
            realtime_broker.publish_event_nowait(
                trip_id=trip_id, event_type="place_ai.changed", actor_user_id=None, payload={}
            )
        except Exception:
            logger.warning("장소 AI 변경 알림 전송 실패")
