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
async def test_departure_without_telegram(
    verified_user: tuple[str, str], session_factory: Any, monkeypatch: pytest.MonkeyPatch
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
    client = AsyncMock()
    client.send.return_value = DeliveryResult("accepted", name="test")
    assert await push_outbox.process_one(client)
    assert await push_outbox.process_one(client)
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
