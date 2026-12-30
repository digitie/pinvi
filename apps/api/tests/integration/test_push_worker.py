"""Push-only schedule and delivery through a fake transport with real PostgreSQL."""

from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import AsyncMock
from uuid import UUID, uuid4

import pytest
from cryptography.fernet import Fernet
from fastapi import FastAPI
from pydantic import SecretStr
from sqlalchemy import select

from app.clients.fcm import DeliveryResult
from app.core.config import settings
from app.models.poi import TripDayPoi
from app.models.travel_notification import (
    PushDelivery,
    PushInstallation,
    TravelNotificationOccurrence,
    TravelNotificationPreference,
)
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.services import push_outbox, push_planner
from app.services.push_crypto import encrypt_token
from app.services.telegram_itinerary import KST


@pytest.mark.asyncio
@pytest.mark.parametrize("delete_visit", [False, True])
async def test_departure_without_telegram(
    delete_visit: bool,
    verified_user: tuple[str, str],
    session_factory: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for module in (push_planner, push_outbox):
        monkeypatch.setattr(module, "async_session_factory", session_factory)
    monkeypatch.setattr(
        settings, "pinvi_push_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    uid = UUID(verified_user[0])
    now = datetime.now(UTC)
    tomorrow = now.astimezone(KST).date() + timedelta(days=1)
    async with session_factory.begin() as db:
        trip = Trip(title="두 곳", owner_user_id=uid, start_date=tomorrow, end_date=tomorrow)
        db.add(trip)
        await db.flush()
        db.add(TripDay(trip_id=trip.trip_id, day_index=1))
        await db.flush()
        visit_id = uuid4()
        db.add(
            TripDayPoi(
                attachment_id=visit_id,
                trip_id=trip.trip_id,
                day_index=1,
                sort_order="a",
                added_by_user_id=uid,
                feature_snapshot={"name": "청송 얼음골"},
                source="manual",
            )
        )
        db.add(
            TravelNotificationPreference(
                user_id=uid, channel="push", departure_days=[7, 2, 1], daily=True, send_time="00:00"
            )
        )
        for label in ["phone", "tablet"]:
            db.add(
                PushInstallation(
                    user_id=uid,
                    installation_id=uuid4(),
                    token_ciphertext=encrypt_token(label),
                    preview=label == "phone",
                )
            )
    app = FastAPI()
    await push_planner.plan_batch(app)
    await push_planner._plan_briefs(app, uid, now)
    async with session_factory() as db:
        event = (
            await db.scalars(
                select(TravelNotificationOccurrence).where(
                    TravelNotificationOccurrence.user_id == uid
                )
            )
        ).one()
        assert event.kind == "departure_brief" and event.target_date == tomorrow
        assert event.occurrence_key.endswith(":eve")
    assert event.payload["visit_versions"] == {str(visit_id): 1}
    if delete_visit:
        async with session_factory.begin() as db:
            visit = await db.get(TripDayPoi, visit_id)
            visit.deleted_at = datetime.now(UTC)
    client = AsyncMock()
    client.send.return_value = DeliveryResult("accepted", name="test")
    assert await push_outbox.process_one(client)
    assert await push_outbox.process_one(client)
    if delete_visit:
        client.send.assert_not_awaited()
        async with session_factory() as db:
            assert list(
                await db.scalars(
                    select(PushDelivery.status).where(PushDelivery.occurrence_id == event.id)
                )
            ) == ["skipped", "skipped"]
        return
    sent = {c.args[0]["token"]: c.args[0] for c in client.send.call_args_list}
    assert sent["phone"]["data"]["date"] == tomorrow.isoformat()
    assert sent["tablet"]["notification"]["title"] == "Pinvi 여행 알림"
    async with session_factory() as db:
        statuses = list(
            await db.scalars(
                select(PushDelivery.status).where(PushDelivery.occurrence_id == event.id)
            )
        )
        assert statuses == ["accepted", "accepted"]


@pytest.mark.asyncio
async def test_weekly_summary_omits_contact(
    verified_user: tuple[str, str], session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    for module in (push_planner, push_outbox):
        monkeypatch.setattr(module, "async_session_factory", session_factory)
    uid = UUID(verified_user[0])
    now = datetime.now(UTC)
    today = now.astimezone(KST).date()
    async with session_factory.begin() as db:
        db.add(
            Trip(title="예약 me@example.org", owner_user_id=uid, start_date=today, end_date=today)
        )
        db.add(
            TravelNotificationPreference(
                user_id=uid,
                channel="push",
                weekly=True,
                weekday=today.weekday(),
                departure_days=[],
                daily=False,
                send_time="00:00",
            )
        )
        db.add(
            PushInstallation(user_id=uid, installation_id=uuid4(), token_ciphertext="fixture-only")
        )
    await push_planner._plan_briefs(FastAPI(), uid, now)
    async with session_factory() as db:
        event = (
            await db.scalars(
                select(TravelNotificationOccurrence).where(
                    TravelNotificationOccurrence.user_id == uid
                )
            )
        ).one()
        assert event.kind == "weekly"
        assert event.payload["body"] == f"{today:%m.%d} 여행"
