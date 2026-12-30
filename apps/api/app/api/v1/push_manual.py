"""Owner-confirmed, single-occurrence push summaries of a trip or one day."""

import hashlib
import json
from datetime import UTC, date, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, StrictInt
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import CurrentUserId, DbSession
from app.models.poi import TripDayPoi
from app.models.travel_notification import PushDelivery, PushInstallation
from app.models.travel_notification import TravelNotificationOccurrence as Occurrence
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.schemas.envelope import Envelope
from app.services.auth_session import lock_user_sessions
from app.services.place_weather_brief import push_label
from app.services.push_outbox import devices, enqueue_push
from app.services.telegram_itinerary import effective_date
from app.services.telegram_notifications import owned_trip_locked
from app.services.trip import TripNotFoundError, TripPermissionError

router = APIRouter(prefix="/trips/{trip_id}/notifications", tags=["travel-notifications"])
MANUAL_PENDING_LIMIT = 3


class ManualPushRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    day_index: StrictInt | None = Field(ge=1, le=2147483647)


class ManualPushSend(ManualPushRequest):
    fingerprint: str = Field(min_length=1, max_length=128)
    request_id: UUID


class ManualPushPreview(BaseModel):
    fingerprint: str
    device_count: int
    text: str


class ManualPushAccepted(BaseModel):
    ok: bool = True


async def _owned_trip(db: AsyncSession, trip_id: UUID, uid: UUID) -> Trip:
    try:
        return await owned_trip_locked(db, trip_id, uid)
    except TripNotFoundError as exc:
        raise HTTPException(404, str(exc)) from exc
    except TripPermissionError as exc:
        raise HTTPException(403, str(exc)) from exc


async def _preview(
    db: AsyncSession, trip: Trip, index: int | None
) -> tuple[ManualPushPreview, list[PushInstallation], date | None]:
    days_query = select(TripDay).where(TripDay.trip_id == trip.trip_id)
    places_query = select(TripDayPoi.attachment_id, TripDayPoi.version).where(
        TripDayPoi.trip_id == trip.trip_id, TripDayPoi.deleted_at.is_(None)
    )
    if index is not None:
        days_query = days_query.where(TripDay.day_index == index)
        places_query = places_query.where(TripDayPoi.day_index == index)
    days = list(await db.scalars(days_query.order_by(TripDay.day_index)))
    if index is not None and not days:
        raise HTTPException(404, "일자를 찾을 수 없습니다.")
    places = (
        await db.execute(
            places_query.order_by(
                TripDayPoi.day_index, TripDayPoi.sort_order, TripDayPoi.attachment_id
            )
        )
    ).all()
    target_date = effective_date(trip, days[0]) if index is not None else None
    scope = (
        f"전체 일정 · {len(days)}일"
        if index is None
        else f"{index}일차 · {target_date or '날짜 미정'}"
    )
    text = f"{push_label(trip.title, '여행', 80)} · {scope} · 장소 {len(places)}곳"
    targets = await devices(db, trip.owner_user_id)
    # Bind the submitted summary to the underlying itinerary and exact installation bindings.
    snapshot = [
        "push",
        str(trip.owner_user_id),
        str(trip.trip_id),
        trip.version,
        index,
        text,
        [(day.day_index, day.version) for day in days],
        [(str(pid), version) for pid, version in places],
        [(str(d.id), d.binding_version, d.token_version, d.preview) for d in targets],
    ]
    fingerprint = hashlib.sha256(json.dumps(snapshot).encode()).hexdigest()
    return (
        ManualPushPreview(fingerprint=fingerprint, device_count=len(targets), text=text),
        targets,
        target_date,
    )


@router.post("/preview")
async def preview_notification(
    trip_id: UUID,
    body: ManualPushRequest,
    current_user_id: CurrentUserId,
    db: DbSession,
    response: Response,
) -> Envelope[ManualPushPreview]:
    response.headers["Cache-Control"] = "private, no-store"
    trip = await _owned_trip(db, trip_id, UUID(current_user_id))
    preview, _, _ = await _preview(db, trip, body.day_index)
    return Envelope.of(preview)


@router.post("/send")
async def send_notification(
    trip_id: UUID, body: ManualPushSend, current_user_id: CurrentUserId, db: DbSession
) -> Envelope[ManualPushAccepted]:
    uid = UUID(current_user_id)
    trip = await _owned_trip(db, trip_id, uid)
    # Serialize retries, device registration and the cross-trip cap for this owner.
    await lock_user_sessions(db, user_id=uid)
    key = f"manual:{body.request_id}"
    existing = await db.scalar(
        select(Occurrence).where(Occurrence.user_id == uid, Occurrence.occurrence_key == key)
    )
    if existing is not None:
        if (
            existing.trip_id != trip_id
            or existing.day_index != body.day_index
            or existing.payload.get("fingerprint") != body.fingerprint
        ):
            raise HTTPException(409, "같은 요청 ID를 다른 알림에 사용할 수 없습니다.")
        return Envelope.of(ManualPushAccepted())

    preview, targets, target_date = await _preview(db, trip, body.day_index)
    if preview.fingerprint != body.fingerprint:
        raise HTTPException(409, "일정이나 수신 기기가 바뀌었습니다. 미리보기를 다시 확인하세요.")
    if not targets:
        raise HTTPException(422, "알림을 받을 기기를 먼저 연결하세요.")

    now = datetime.now(UTC)
    pending = await db.scalar(
        select(func.count(func.distinct(Occurrence.id)))
        .select_from(Occurrence)
        .join(PushDelivery, PushDelivery.occurrence_id == Occurrence.id)
        .where(
            Occurrence.user_id == uid,
            Occurrence.kind == "manual",
            Occurrence.expires_at > now,
            PushDelivery.status.in_(("pending", "sending")),
        )
    )
    if (pending or 0) >= MANUAL_PENDING_LIMIT:
        raise HTTPException(429, "이전 일정 전송이 완료된 후 다시 시도하세요.")
    queued = await enqueue_push(
        db,
        user_id=uid,
        key=key,
        kind="manual",
        title="Pinvi 여행 일정",
        body=preview.text,
        expires=now + timedelta(hours=6),
        version=None,
        trip=trip,
        day_index=body.day_index,
        target_date=target_date,
        targets=targets,
        fingerprint=preview.fingerprint,
    )
    if not queued:
        raise HTTPException(409, "알림 요청을 확인하고 다시 시도하세요.")
    await db.commit()
    return Envelope.of(ManualPushAccepted())
