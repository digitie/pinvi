"""Transactional installation deliveries. No database transaction spans the FCM call."""

import asyncio
import secrets
from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID, uuid4

import httpx
from cryptography.fernet import InvalidToken
from fastapi import FastAPI
from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.fcm import MAX_MESSAGE_BYTES, DeliveryResult, FCMClient, encode_message
from app.core.config import settings
from app.db.session import async_session_factory
from app.models.poi import TripDayPoi
from app.models.travel_notification import PushDelivery as Delivery
from app.models.travel_notification import PushInstallation as Device
from app.models.travel_notification import TravelNotificationOccurrence as Event
from app.models.travel_notification import TravelNotificationPreference as Preference
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.models.user import User
from app.services.push_crypto import decrypt_token
from app.services.telegram_itinerary import effective_date

SYSTEM = {
    "trip_created": ("trip_created", "새 여행을 만들었어요"),
    "companion_invited": ("trip_invitation", "동행 초대가 도착했어요"),
    "trip_join_approved": ("trip_join", "동행 요청이 승인됐어요"),
    "trip_join_declined": ("trip_join", "동행 요청이 거절됐어요"),
}


async def devices(db: AsyncSession, user_id: UUID) -> list[Device]:
    return list(
        await db.scalars(
            select(Device)
            .where(
                Device.user_id == user_id,
                Device.revoked_at.is_(None),
                Device.token_ciphertext.is_not(None),
            )
            .order_by(Device.id)
        )
    )


async def enqueue_push(
    db: AsyncSession,
    *,
    user_id: UUID,
    key: str,
    kind: str,
    title: str,
    body: str,
    expires: datetime,
    version: int | None,
    trip: Trip | None = None,
    day_index: int | None = None,
    target_date: date | None = None,
    targets: Sequence[Device] | None = None,
    fingerprint: str | None = None,
    trip_versions: dict[str, int] | None = None,
    weather_expanded: str | None = None,
    visit_versions: dict[str, int] | None = None,
) -> bool:
    selected = await devices(db, user_id) if targets is None else targets
    if not selected:
        return False
    eid = await db.scalar(
        insert(Event)
        .values(
            user_id=user_id,
            occurrence_key=key,
            kind=kind,
            trip_id=trip.trip_id if trip else None,
            day_index=day_index,
            target_date=target_date,
            payload={
                "title": title[:90],
                "body": body[:540],
                **({"weather_expanded": weather_expanded} if weather_expanded else {}),
                **({"visit_versions": visit_versions} if visit_versions is not None else {}),
                "version": trip.version if trip else None,
                "fingerprint": fingerprint,
                "trip_versions": trip_versions,
            },
            expires_at=expires,
        )
        .on_conflict_do_nothing(index_elements=["user_id", "occurrence_key"])
        .returning(Event.id)
    )
    if eid is None:
        return False
    db.add_all(
        [
            Delivery(
                occurrence_id=eid,
                installation_id=d.id,
                binding_version=d.binding_version,
                consent_version=version,
            )
            for d in selected
        ]
    )
    return True


async def enqueue_test(db: AsyncSession, *, installation: Device) -> None:
    await enqueue_push(
        db,
        user_id=installation.user_id,
        key=f"test:{uuid4()}",
        kind="test",
        title="Pinvi 알림 연결 확인",
        body="이 기기에서 여행 알림을 받을 수 있어요.",
        expires=datetime.now(UTC) + timedelta(minutes=5),
        version=None,
        targets=[installation],
    )


async def enqueue_system(
    db: AsyncSession, *, user_id: UUID, category: str, source_id: UUID, trip: Trip
) -> None:
    if not settings.pinvi_push_enabled:
        return
    flag, title = SYSTEM[category]
    pref = await db.get(Preference, (user_id, "push"))
    if not pref or not getattr(pref, flag):
        return
    kind = "trip_invitation" if category == "companion_invited" else category
    await enqueue_push(
        db,
        user_id=user_id,
        key=f"{kind}:{source_id}",
        kind=kind,
        title=title,
        body="Pinvi에서 확인하세요.",
        trip=trip if kind in {"trip_created", "trip_join_approved"} else None,
        version=pref.version,
        expires=datetime.now(UTC) + timedelta(days=1),
    )


def message_for(event: Event, device: Device, now: datetime) -> dict[str, Any]:
    data = {"v": "1", "kind": event.kind, "event_id": str(event.id)}
    if event.trip_id:
        data["trip_id"] = str(event.trip_id)
        if event.day_index is not None and event.target_date:
            data.update(day_index=str(event.day_index), date=event.target_date.isoformat())
    alert = event.kind == "weather_alert"
    channel = (
        "trip_alert"
        if alert
        else (
            "trip_brief"
            if event.kind in {"departure_brief", "daily", "weekly", "manual"}
            else "trip_updates"
        )
    )
    title, body = event.payload["title"], event.payload["body"]
    if not device.preview and event.kind != "test":
        title = "Pinvi 기상특보" if alert else "Pinvi 여행 알림"
        body = (
            "새로운 소식이 있어요. 앱에서 확인하세요."
            if event.kind in {"daily", "departure_brief"}
            else "앱을 열어 확인하세요."
        )
    message: dict[str, Any] = {
        "token": decrypt_token(device.token_ciphertext or ""),
        "data": data,
        "notification": {"title": title, "body": body},
        "android": {
            "priority": "HIGH" if alert else "NORMAL",
            "ttl": f"{max(1, min(21600, int((event.expires_at - now).total_seconds())))}s",
            "notification": {
                "channel_id": channel,
                "tag": str(event.id),
                "visibility": "PRIVATE",
                "icon": "notification_icon",
            },
        },
    }
    expanded = event.payload.get("weather_expanded")
    if device.preview and event.kind in {"daily", "departure_brief"} and isinstance(expanded, str):
        # Android FCM 및 Expo의 BigTextStyle에 직접 전달한다. 탭용 data에는 위치를 넣지 않는다.
        android_content = message["android"]["notification"]
        android_content["body"] = f"{body}\n{expanded}"
        if len(encode_message(message)) > MAX_MESSAGE_BYTES:
            del android_content["body"]
    return message


async def allowed(db: AsyncSession, row: Delivery, event: Event, device: Device) -> bool:
    if (
        device.revoked_at
        or not device.token_ciphertext
        or device.user_id != event.user_id
        or device.binding_version != row.binding_version
    ):
        return False
    user = await db.get(User, event.user_id)
    if not user or not user.is_active or user.deleted_at or user.status != "active":
        return False
    if row.consent_version is not None:
        pref = await db.get(Preference, (event.user_id, "push"))
        if not pref or pref.version != row.consent_version:
            return False
    if event.kind == "weekly":
        expected = event.payload.get("trip_versions")
        if not expected:
            return False
        versions = await db.execute(
            select(Trip.trip_id, Trip.version).where(
                Trip.owner_user_id == event.user_id,
                Trip.deleted_at.is_(None),
                Trip.status != "archived",
                Trip.trip_id.in_([UUID(key) for key in expected]),
            )
        )
        if {str(tid): revision for tid, revision in versions} != expected:
            return False
    if event.trip_id:
        trip = await db.get(Trip, event.trip_id)
        if not trip or trip.deleted_at or trip.status == "archived":
            return False
        if event.kind == "trip_join_approved":
            from app.services.trip import TripNotFoundError, TripPermissionError, get_trip_access

            try:
                await get_trip_access(db, trip_id=event.trip_id, user_id=event.user_id)
            except TripNotFoundError, TripPermissionError:
                return False
        elif trip.owner_user_id != event.user_id:
            return False
        if event.kind not in {
            "trip_created",
            "trip_join_approved",
        } and trip.version != event.payload.get("version"):
            return False
        if event.day_index is not None and event.target_date:
            day = await db.get(TripDay, (event.trip_id, event.day_index))
            if not day or effective_date(trip, day) != event.target_date:
                return False
            if event.kind in {"daily", "departure_brief"}:
                # 여행 버전과 별개인 방문 삭제·날짜 이동·변경을 확인한다.
                visits = await db.execute(
                    select(TripDayPoi.attachment_id, TripDayPoi.version).where(
                        TripDayPoi.trip_id == event.trip_id,
                        TripDayPoi.day_index == event.day_index,
                        TripDayPoi.deleted_at.is_(None),
                    )
                )
                if {str(vid): rev for vid, rev in visits} != event.payload.get("visit_versions"):
                    return False
    return True


def finish(row: Delivery, result: DeliveryResult, now: datetime, expiry: datetime) -> None:
    row.lease_id = None
    row.lease_until = None
    if result.status == "accepted":
        row.status = "accepted"
        row.provider_message_id = result.name
        row.error_code = None
        row.sent_at = now
        return
    row.error_code = result.status
    if result.status in {"retry", "auth"} and row.attempts < 5:
        delay = max(60 * 2 ** (row.attempts - 1) + secrets.randbelow(16), result.retry_after)
        if delay < (expiry - now).total_seconds():
            row.status = "pending"
            row.next_attempt_at = now + timedelta(seconds=delay)
        else:
            row.status = "expired"
    else:
        row.status = "unknown" if result.status == "unknown" else "failed"


async def process_one(client: FCMClient) -> bool:
    now = datetime.now(UTC)
    async with async_session_factory.begin() as db:
        await db.execute(
            update(Delivery)
            .where(Delivery.status == "sending", Delivery.lease_until <= now)
            .values(status="unknown", lease_id=None, lease_until=None, error_code="lease_elapsed")
        )
        row = await db.scalar(
            select(Delivery)
            .where(Delivery.status == "pending", Delivery.next_attempt_at <= now)
            .order_by(Delivery.next_attempt_at)
            .with_for_update(skip_locked=True)
            .limit(1)
        )
        if row is None:
            return False
        event = await db.get(Event, row.occurrence_id)
        device = await db.get(Device, row.installation_id)
        if not event or event.expires_at <= now:
            row.status = "expired"
            return True
        if not device or not await allowed(db, row, event, device):
            row.status = "skipped"
            return True
        try:
            message = message_for(event, device, now)
        except ValueError, InvalidToken, KeyError:
            row.status = "failed"
            row.error_code = "invalid_config"
            return True
        row.status = "sending"
        row.attempts += 1
        row.lease_id = lease = uuid4()
        row.lease_until = now + timedelta(seconds=60)
        rid, token_version, expiry = row.id, device.token_version, event.expires_at
    try:
        async with asyncio.timeout(45):
            result = await client.send(message)
    except TimeoutError:
        result = DeliveryResult("unknown")
    async with async_session_factory.begin() as db:
        current = await db.get(Delivery, rid, with_for_update=True)
        if current and current.status == "sending" and current.lease_id == lease:
            finish(current, result, datetime.now(UTC), expiry)
            if result.status == "unregistered":
                await db.execute(
                    update(Device)
                    .where(
                        Device.id == current.installation_id,
                        Device.token_version == token_version,
                        Device.binding_version == current.binding_version,
                    )
                    .values(
                        revoked_at=datetime.now(UTC), token_ciphertext=None, token_fingerprint=None
                    )
                )
    return True


async def _worker(app: FastAPI, *, planning: bool) -> None:
    from app.core.logging import get_logger
    from app.services.push_planner import plan_batch

    async with httpx.AsyncClient(timeout=8, trust_env=False) as http:
        client = FCMClient(http)
        while True:
            try:
                if planning:
                    await plan_batch(app)
                elif await process_one(client):
                    continue
            except Exception as exc:
                get_logger("push").error("push.worker_error", reason=type(exc).__name__)
            await asyncio.sleep(30 if planning else 5)


@asynccontextmanager
async def push_lifespan(app: FastAPI) -> AsyncIterator[None]:
    if not settings.pinvi_push_enabled:
        yield
        return
    tasks = [asyncio.create_task(_worker(app, planning=p)) for p in (True, False)]
    try:
        yield
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
