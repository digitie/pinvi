"""Manual push HTTP and database contracts. No provider or worker is started."""

import asyncio
from collections.abc import AsyncIterator
from datetime import UTC, date, datetime
from typing import Any
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, update

from app.api.v1.push_manual import router
from app.models.travel_notification import PushDelivery, PushInstallation
from app.models.travel_notification import TravelNotificationOccurrence as Occurrence
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.models.user import User


@pytest.fixture
async def manual(
    verified_user: tuple[str, str], auth_cookies: Any, session_factory: Any
) -> AsyncIterator[tuple[AsyncClient, UUID, list[str]]]:
    uid = UUID(verified_user[0])
    paths = []
    async with session_factory.begin() as db:
        for title in ["서울", "부산"]:
            trip = Trip(owner_user_id=uid, title=title)
            db.add(trip)
            await db.flush()
            db.add(
                TripDay(
                    trip_id=trip.trip_id, day_index=1, date=date(2027, 1, 8), note="private note"
                )
            )
            paths.append(f"/trips/{trip.trip_id}/notifications")
    app = FastAPI()
    app.include_router(router)
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test", cookies=auth_cookies(str(uid))
    ) as ac:
        yield ac, uid, paths


def device(uid: UUID) -> PushInstallation:
    return PushInstallation(installation_id=uuid4(), user_id=uid, token_ciphertext="fixture-only")


async def test_permissions_and_scope(manual: Any, session_factory: Any, auth_cookies: Any) -> None:
    ac, uid, paths = manual
    path = paths[0]
    for body in [{}, {"day_index": True}, {"day_index": 0}, {"day_index": 1, "user_id": str(uid)}]:
        assert (await ac.post(path + "/preview", json=body)).status_code == 422
    assert (await ac.post(path + "/preview", json={"day_index": 2})).status_code == 404
    async with session_factory.begin() as db:
        other = User(email="other@pinvi.test", status="active", roles=["user"])
        db.add(other)
        await db.flush()
        db.add(device(other.user_id))
    body = {"day_index": None}
    preview = await ac.post(path + "/preview", json=body)
    assert preview.json()["data"]["device_count"] == 0
    send = {
        **body,
        "request_id": str(uuid4()),
        "fingerprint": preview.json()["data"]["fingerprint"],
    }
    assert (await ac.post(path + "/send", json=send)).status_code == 422
    ac.cookies.clear()
    for route, payload in [("/preview", body), ("/send", send)]:
        assert (await ac.post(path + route, json=payload)).status_code == 401
    ac.cookies.update(auth_cookies(str(other.user_id)))
    for route, payload in [("/preview", body), ("/send", send)]:
        assert (await ac.post(path + route, json=payload)).status_code == 403


async def test_preview_binding_and_retry(manual: Any, session_factory: Any) -> None:
    ac, uid, paths = manual
    path = paths[0]
    async with session_factory.begin() as db:
        revoked = device(uid)
        revoked.revoked_at = datetime.now(UTC)
        revoked.token_ciphertext = None
        db.add_all([device(uid), revoked])
    body = {"day_index": 1}
    response = await ac.post(path + "/preview", json=body)
    assert "no-store" in response.headers["cache-control"]
    preview = response.json()["data"]
    assert preview["device_count"] == 1
    assert "private note" not in preview["text"]
    send = {**body, "request_id": str(uuid4()), "fingerprint": preview["fingerprint"]}
    async with session_factory.begin() as db:
        await db.execute(update(Trip).values(title="새 제목", version=Trip.version + 1))
    assert (await ac.post(path + "/send", json=send)).status_code == 409
    send["fingerprint"] = (await ac.post(path + "/preview", json=body)).json()["data"][
        "fingerprint"
    ]
    async with session_factory.begin() as db:
        await db.execute(
            update(PushInstallation).values(binding_version=PushInstallation.binding_version + 1)
        )
    assert (await ac.post(path + "/send", json=send)).status_code == 409
    preview = (await ac.post(path + "/preview", json=body)).json()["data"]
    send["fingerprint"] = preview["fingerprint"]
    results = await asyncio.gather(*(ac.post(path + "/send", json=send) for _ in range(2)))
    assert all(r.json() == {"data": {"ok": True}} for r in results)
    async with session_factory.begin() as db:
        event = (await db.scalars(select(Occurrence))).one()
        assert event.target_date == date(2027, 1, 8)
        assert event.payload["body"] == preview["text"]
        assert (await db.scalars(select(PushDelivery))).one().occurrence_id == event.id
        await db.execute(
            update(PushInstallation).values(revoked_at=datetime.now(UTC), token_ciphertext=None)
        )
    assert (await ac.post(path + "/send", json=send)).status_code == 200
    conflicts: list[dict[str, str | None]] = [{"fingerprint": "different"}, {"day_index": None}]
    for change in conflicts:
        assert (await ac.post(path + "/send", json={**send, **change})).status_code == 409
    assert (await ac.post(paths[1] + "/send", json=send)).status_code == 409
    async with session_factory.begin() as db:
        await db.execute(
            update(Trip).where(Trip.trip_id == event.trip_id).values(deleted_at=datetime.now(UTC))
        )
    assert (await ac.post(path + "/send", json=send)).status_code == 404
    assert (await ac.post(path + "/preview", json=body)).status_code == 404


async def test_cap_counts_occurrences_across_trips(manual: Any, session_factory: Any) -> None:
    ac, uid, paths = manual
    async with session_factory.begin() as db:
        db.add_all([device(uid), device(uid)])
    requests = []
    for path in paths * 2:
        preview = (await ac.post(path + "/preview", json={"day_index": None})).json()["data"]
        assert preview["device_count"] == 2
        requests.append(
            (
                path + "/send",
                {
                    "day_index": None,
                    "fingerprint": preview["fingerprint"],
                    "request_id": str(uuid4()),
                },
            )
        )
    results = await asyncio.gather(*(ac.post(url, json=body) for url, body in requests))
    assert sorted(r.status_code for r in results) == [200, 200, 200, 429]
    url, body = requests[next(i for i, r in enumerate(results) if r.status_code == 200)]
    assert (await ac.post(url, json=body)).status_code == 200
    async with session_factory.begin() as db:
        events = list(await db.scalars(select(Occurrence)))
        assert len(events) == 3
        assert len(list(await db.scalars(select(PushDelivery)))) == 6
        await db.execute(
            update(PushDelivery)
            .where(PushDelivery.occurrence_id == events[0].id)
            .values(status="accepted")
        )
    assert (await ac.post(url, json={**body, "request_id": str(uuid4())})).status_code == 200


async def test_manual_summary_hides_link_in_trip_title(manual: Any, session_factory: Any) -> None:
    ac, uid, paths = manual
    async with session_factory.begin() as db:
        await db.execute(
            update(Trip).where(Trip.owner_user_id == uid).values(title="https://example.org/")
        )
    preview = await ac.post(paths[0] + "/preview", json={"day_index": None})
    assert preview.status_code == 200
    assert "example.org" not in preview.text
    assert "전체 일정" in preview.text
