# SPDX-License-Identifier: GPL-3.0-or-later
# SPDX-FileCopyrightText: 2026 Youn-sok Choi (digitie)
"""여행 채널의 장소 AI 재조회 신호와 트랜잭션 경계를 검증한다."""

import asyncio
from datetime import datetime
from unittest.mock import AsyncMock, Mock
from uuid import UUID

import pytest
from pydantic import SecretStr

from app.core.config import settings
from app.services import place_ai as ai
from app.services import place_ai_provider, place_ai_realtime
from app.services.realtime_broker import realtime_broker
from tests.integration.test_poi_place_details_api import _add_poi
from tests.integration.test_pois_reorder import _make_trip
from tests.unit.test_realtime_broker import FakeSocket

KEY = "01912345-6789-7abc-8def-0123456789ab"


@pytest.fixture
async def channels(monkeypatch, verified_user):
    monkeypatch.setattr(settings, "place_ai_enabled", True)
    monkeypatch.setattr(settings, "place_ai_api_key", SecretStr("test-only"))

    async def connect(trip):
        socket = FakeSocket()
        await realtime_broker.connect(socket, trip_id=UUID(trip), user_id=UUID(verified_user[0]))
        return socket

    await realtime_broker.reset()
    try:
        yield connect
    finally:
        await realtime_broker.reset()


def _changes(socket):
    return [m for m in socket.messages if m["type"] == "place_ai.changed"]


async def _drain():
    async with asyncio.timeout(5):
        await asyncio.gather(*place_ai_realtime._tasks)
        await asyncio.gather(*realtime_broker._background_tasks)


async def _expect(socket, trip, count):
    await _drain()
    assert len(_changes(socket)) == count
    for event in _changes(socket):
        assert event == {
            "type": "place_ai.changed",
            "trip_id": trip,
            "actor_user_id": None,
            "version": None,
            "ts": event["ts"],
            "payload": {},
        }


async def test_private_pin_consent_publish_and_hide(
    client, verified_user, auth_cookies, session_factory, channels, monkeypatch
):
    cookies = auth_cookies(verified_user[0])
    trip = await _make_trip(client, cookies)
    socket = await channels(trip)
    pin = await _add_poi(
        client,
        cookies,
        trip,
        source="manual",
        is_private=True,
        feature_snapshot={"title": "전시관", "address": "어느 도로"},
        user_note="비공개 메모",
    )
    url = f"/trips/{trip}/pois/{pin['attachment_id']}/ai-info"
    assert (await client.post(url + "/refresh", cookies=cookies)).status_code == 403
    assert not _changes(socket)
    for _ in range(2):
        response = await client.post(
            f"{url}/refresh?consent=true&poi_version={pin['version']}", cookies=cookies
        )
        assert response.json()["data"]["status"] == "pending"
    await _expect(socket, trip, 1)
    result = ai._validate(
        dict(
            category="general",
            checked_at=ai.now().isoformat(),
            sources=[dict(id="s", title="운영처", url="https://museum.go.kr/")],
            tips=[dict(text="동문 입구", source_ids=["s"])],
        )
    )
    monkeypatch.setattr(place_ai_provider, "research_place", AsyncMock(return_value=result))
    assert await ai.run_once(session_factory, AsyncMock())
    await _expect(socket, trip, 2)
    assert (await client.get(url, cookies=cookies)).json()["data"]["status"] == "ready"
    async with session_factory.begin() as db:
        p = await ai._linked(db, UUID(trip), UUID(pin["attachment_id"]))
        await ai.admin_action(
            db, p.feature_id, "admin", revision=p.revision, action="hide", reason="철회"
        )
        await _expect(socket, trip, 2)
    await _expect(socket, trip, 3)
    assert (await client.get(url, cookies=cookies)).json()["data"]["status"] == "empty"


async def test_monthly_limit_defers_and_resumes_with_realtime_signal(
    client, verified_user, auth_cookies, session_factory, channels, monkeypatch
):
    at = datetime(2026, 12, 31, 23, 59, tzinfo=ai.KST)
    resume = datetime(2027, 1, 1, tzinfo=ai.KST)
    monkeypatch.setattr(ai, "now", lambda: at)
    monkeypatch.setattr(settings, "place_ai_monthly_limit", 0)
    cookies = auth_cookies(verified_user[0])
    trip = await _make_trip(client, cookies)
    socket = await channels(trip)
    pin = await _add_poi(
        client,
        cookies,
        trip,
        source="manual",
        is_private=False,
        feature_snapshot={"title": "전시관", "address": "어느 도로"},
    )
    url = f"/trips/{trip}/pois/{pin['attachment_id']}/ai-info"
    await _expect(socket, trip, 1)
    search = AsyncMock(
        return_value=ai._validate(
            dict(
                category="general",
                checked_at=resume.isoformat(),
                sources=[dict(id="s", title="운영처", url="https://museum.go.kr/")],
                tips=[dict(text="동문 입구", source_ids=["s"])],
            )
        )
    )
    monkeypatch.setattr(place_ai_provider, "research_place", search)
    assert await ai.run_once(session_factory, AsyncMock())
    await _expect(socket, trip, 2)
    for response in (
        await client.get(url, cookies=cookies),
        await client.post(url + "/refresh", cookies=cookies),
    ):
        info = response.json()["data"]
        assert info["status"] == "pending"
        assert datetime.fromisoformat(info["deferred_until"]) == resume
    assert not await ai.run_once(session_factory, AsyncMock())
    search.assert_not_awaited()
    await _expect(socket, trip, 2)

    at = resume
    assert (await client.get(url, cookies=cookies)).json()["data"]["deferred_until"] is None
    monkeypatch.setattr(settings, "place_ai_monthly_limit", 1)
    assert await ai.run_once(session_factory, AsyncMock())
    search.assert_awaited_once()
    # 대기 해제와 결과 공개가 별도 트랜잭션으로 커밋된다.
    await _expect(socket, trip, 4)
    info = (await client.get(url, cookies=cookies)).json()["data"]
    assert info["status"] == "ready" and info["deferred_until"] is None


async def test_shared_place_commit_rollback_and_failure(
    client, verified_user, auth_cookies, session_factory, channels
):
    cookies = auth_cookies(verified_user[0])
    first, second, other = [await _make_trip(client, cookies) for _ in range(3)]
    for trip in (first, second):
        await _add_poi(client, cookies, trip, feature_id=KEY)
    await _add_poi(client, cookies, first, feature_id=KEY, sort_order="b0")
    await _add_poi(client, cookies, other, feature_id=KEY, is_private=True)
    async with session_factory.begin() as db:
        await db.delete(await db.get(ai.P, KEY))
    a, b, unrelated = [await channels(trip) for trip in (first, second, other)]
    async with session_factory() as db:
        async with db.begin_nested():
            await ai.enqueue(db, [KEY])
        await db.rollback()
        async with db.begin():
            savepoint = await db.begin_nested()
            await ai.enqueue(db, [KEY])
            await savepoint.rollback()
        assert await ai.backfill(db, UUID(first), None) == 1
        await db.commit()
        await _expect(a, first, 0)
        assert await ai.backfill(db, UUID(first), 1) == 1
        await db.commit()
    await _expect(a, first, 1)
    await _expect(b, second, 1)
    async with session_factory.begin() as db:
        await ai.enqueue(db, [KEY])
    source = AsyncMock()
    source.get_feature.return_value = None
    assert await ai.run_once(session_factory, source)
    await _expect(a, first, 2)
    await _expect(b, second, 2)
    assert not _changes(unrelated)
    async with session_factory() as db:
        assert (await db.get(ai.P, KEY)).error == "identity_unverified"


async def test_notification_failures_do_not_interrupt_work(
    client, verified_user, auth_cookies, session_factory, channels, monkeypatch
):
    cookies = auth_cookies(verified_user[0])
    trip = await _make_trip(client, cookies)
    socket = await channels(trip)
    with monkeypatch.context() as patch:
        lookup = AsyncMock(side_effect=RuntimeError("조회 실패"))
        patch.setattr(place_ai_realtime, "_targets", lookup)
        await _add_poi(client, cookies, trip, feature_id=KEY)
        await _expect(socket, trip, 0)
        lookup.assert_awaited_once()
    source = AsyncMock()
    source.get_feature.return_value = None
    publish = Mock(side_effect=RuntimeError("전파 실패"))
    monkeypatch.setattr(realtime_broker, "publish_event_nowait", publish)
    assert await ai.run_once(session_factory, source)
    await _expect(socket, trip, 0)
    publish.assert_called_once_with(
        trip_id=UUID(trip), event_type="place_ai.changed", actor_user_id=None, payload={}
    )
    async with session_factory() as db:
        assert (await db.get(ai.P, KEY)).error == "identity_unverified"


async def test_changed_pin_does_not_receive_old_job_result(
    client, verified_user, auth_cookies, session_factory, channels
):
    cookies = auth_cookies(verified_user[0])
    trip = await _make_trip(client, cookies)
    socket = await channels(trip)
    pin = await _add_poi(
        client,
        cookies,
        trip,
        source="manual",
        is_private=False,
        feature_snapshot={"title": "전시관", "address": "어느 도로"},
    )
    await _expect(socket, trip, 1)
    async with session_factory.begin() as db:
        poi = await db.get(ai.Poi, UUID(pin["attachment_id"]))
        poi.feature_snapshot = {**poi.feature_snapshot, "title": "다른 장소"}
    assert await ai.run_once(session_factory, AsyncMock())
    await _expect(socket, trip, 1)
