"""예약 planner 할 일 점검 — Dagster가 매분 빈 run을 띄우지 않게 하는 읽기 전용 경계.

점검은 planner 조건의 상위집합이어야 한다: planner가 적재하는 분에는 반드시 due이고,
적재가 끝나 발생키가 생기면 다시 due가 아니어야 run이 줄어든다.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import select

from app.models.telegram_notification import TelegramPreferences
from app.models.telegram_target import TelegramTarget
from app.models.trip_telegram_target import TripTelegramTarget
from app.models.user import User

pytestmark = pytest.mark.asyncio

PREFERENCES = "/users/me/telegram-notification-preferences"
PENDING = "/internal/telegram/plan/pending"
KEY = "owned-planner-key-0123456789abcdef"
# 한국 2026-11-05(목) 08:00 = UTC 11-04 23:00.
KST_0800_NOV5 = datetime(2026, 11, 4, 23, 0, tzinfo=UTC)


async def _trip_with_target(
    client: Any, user_id: str, cookies: Any, session_factory: Any, *, link: bool = True
) -> tuple[str, str]:
    response = await client.post(
        "/trips",
        json={"title": "부산 점검", "start_date": "2026-11-05", "end_date": "2026-11-06"},
        cookies=cookies,
    )
    assert response.status_code == 201, response.text
    trip_id = response.json()["data"]["trip_id"]
    async with session_factory() as db:
        target = TelegramTarget(
            user_id=uuid.UUID(user_id),
            telegram_chat_id="-100700",
            last_verified_at=datetime.now(UTC),
        )
        db.add(target)
        await db.flush()
        if link:
            db.add(TripTelegramTarget(trip_id=uuid.UUID(trip_id), telegram_target_id=target.id))
        await db.commit()
        return trip_id, str(target.id)


async def test_no_opt_in_means_nothing_pending(session_factory: Any) -> None:
    from app.services.telegram_planner import pending_work

    result = await pending_work(now=KST_0800_NOV5)
    assert result == {
        "due": False,
        "users": 0,
        "weather": 0,
        "departure": 0,
        "daily": 0,
        "weekly": 0,
    }


async def test_daily_and_weekly_pending_follow_send_time_and_clear_after_planning(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any
) -> None:
    from app.services.telegram_planner import pending_work, plan_due

    user_id = verified_user[0]
    cookies = auth_cookies(user_id)
    _, target_id = await _trip_with_target(client, user_id, cookies, session_factory)
    body = {
        "daily_enabled": True,
        "weekly_enabled": True,
        "weekly_target_id": target_id,
        "weekly_day": 3,
        "send_time": "08:00",
    }
    assert (await client.put(PREFERENCES, json=body, cookies=cookies)).status_code == 200

    # send_time 1분 전: planner도 아무것도 만들지 않는다.
    before = KST_0800_NOV5 - timedelta(minutes=1)
    assert (await pending_work(now=before))["due"] is False
    assert (await plan_due(now=before))["enqueued"] == 0

    pending = await pending_work(now=KST_0800_NOV5)
    assert pending == {
        "due": True,
        "users": 1,
        "weather": 0,
        "departure": 0,
        "daily": 1,
        "weekly": 1,
    }
    planned = await plan_due(now=KST_0800_NOV5)
    assert planned["enqueued"] == 3  # 오늘·내일 일간 2 + 주간 1

    # 발생키가 생겼으니 같은 날 남은 분에는 run을 띄우지 않는다.
    after = await pending_work(now=KST_0800_NOV5 + timedelta(minutes=1))
    assert after["due"] is False and after["users"] == 1
    assert (await plan_due(now=KST_0800_NOV5 + timedelta(minutes=1)))["enqueued"] == 0


async def test_daily_without_linked_target_is_not_pending(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any
) -> None:
    from app.services.telegram_planner import pending_work, plan_due

    user_id = verified_user[0]
    cookies = auth_cookies(user_id)
    await _trip_with_target(client, user_id, cookies, session_factory, link=False)
    body = {"daily_enabled": True, "send_time": "08:00"}
    assert (await client.put(PREFERENCES, json=body, cookies=cookies)).status_code == 200
    assert (await pending_work(now=KST_0800_NOV5))["due"] is False
    assert (await plan_due(now=KST_0800_NOV5))["enqueued"] == 0


async def test_weather_pending_only_while_a_trip_is_in_progress(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any
) -> None:
    from app.services.telegram_planner import pending_work, plan_due

    user_id = verified_user[0]
    cookies = auth_cookies(user_id)
    await _trip_with_target(client, user_id, cookies, session_factory)
    body = {"weather_enabled": True, "send_time": "23:59"}
    assert (await client.put(PREFERENCES, json=body, cookies=cookies)).status_code == 200

    def acted(result: dict[str, int]) -> bool:
        return result["enqueued"] + result["failed"] > 0

    # 여행 전날(KST 11-04)에는 특보 대상 여행이 없고 planner도 아무것도 쓰지 않는다.
    before = KST_0800_NOV5 - timedelta(days=1)
    assert (await pending_work(now=before))["due"] is False
    assert not acted(await plan_due(now=before))
    # 여행 기간에는 새 발표 여부를 weather에 물어야 하므로 매분 대상이다. weather client가
    # 없으면 planner는 조회 실패 이력(`weather_alert_error`)을 남긴다 — 실제로 일을 하는 분이다.
    during = await pending_work(now=KST_0800_NOV5)
    assert during["due"] is True and during["weather"] == 1
    assert acted(await plan_due(now=KST_0800_NOV5))
    # 여행 종료 다음 날(KST 11-07)에는 다시 대상이 아니다.
    after = KST_0800_NOV5 + timedelta(days=2)
    assert (await pending_work(now=after))["due"] is False
    assert not acted(await plan_due(now=after))


async def test_undated_trip_and_weekly_only_match_the_planner(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any
) -> None:
    from app.services.telegram_planner import pending_work, plan_due

    user_id = verified_user[0]
    cookies = auth_cookies(user_id)
    response = await client.post("/trips", json={"title": "날짜 미정"}, cookies=cookies)
    assert response.status_code == 201, response.text
    undated = response.json()["data"]["trip_id"]
    async with session_factory() as db:
        target = TelegramTarget(
            user_id=uuid.UUID(user_id),
            telegram_chat_id="-100701",
            last_verified_at=datetime.now(UTC),
        )
        db.add(target)
        await db.flush()
        db.add(TripTelegramTarget(trip_id=uuid.UUID(undated), telegram_target_id=target.id))
        await db.commit()
        target_id = str(target.id)
    body = {
        "weather_enabled": True,
        "daily_enabled": True,
        "weekly_enabled": True,
        "weekly_target_id": target_id,
        "weekly_day": 3,
        "send_time": "08:00",
    }
    assert (await client.put(PREFERENCES, json=body, cookies=cookies)).status_code == 200
    # 날짜 없는 여행은 특보·일간·주간 어느 쪽에도 걸리지 않는다.
    assert (await pending_work(now=KST_0800_NOV5))["due"] is False
    result = await plan_due(now=KST_0800_NOV5)
    assert result["enqueued"] + result["failed"] == 0

    # 7일 안 출발 여행이 생기면 주간만 due — 일간·특보는 오늘 기간이 아니다.
    response = await client.post(
        "/trips",
        json={"title": "다음 주", "start_date": "2026-11-08", "end_date": "2026-11-09"},
        cookies=cookies,
    )
    assert response.status_code == 201, response.text
    pending = await pending_work(now=KST_0800_NOV5)
    assert pending == {
        "due": True,
        "users": 1,
        "weather": 0,
        "departure": 0,
        "daily": 0,
        "weekly": 1,
    }
    assert (await plan_due(now=KST_0800_NOV5))["enqueued"] == 1
    assert (await pending_work(now=KST_0800_NOV5))["due"] is False


async def test_inactive_user_is_not_pending(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any
) -> None:
    from app.services.telegram_planner import pending_work

    user_id = verified_user[0]
    cookies = auth_cookies(user_id)
    await _trip_with_target(client, user_id, cookies, session_factory)
    body = {"weather_enabled": True, "daily_enabled": True, "send_time": "08:00"}
    assert (await client.put(PREFERENCES, json=body, cookies=cookies)).status_code == 200
    assert (await pending_work(now=KST_0800_NOV5))["due"] is True
    async with session_factory() as db:
        user = await db.get(User, uuid.UUID(user_id))
        assert user is not None
        user.deleted_at = datetime.now(UTC)
        await db.commit()
        assert await db.scalar(select(TelegramPreferences.user_id)) is not None
    result = await pending_work(now=KST_0800_NOV5)
    assert result["due"] is False and result["users"] == 1


@pytest.mark.parametrize("path", [PENDING, "/internal/telegram/plan"])
async def test_next_key_is_accepted_and_unusable_keys_are_not(
    client: Any, monkeypatch: pytest.MonkeyPatch, path: str
) -> None:
    """다음 키도 통하고, 없거나 짧은 키는 그 값을 그대로 보내도 이 경로만 닫힌다."""
    from app.core.config import settings

    async def status(key: str) -> int:
        method = "GET" if path == PENDING else "POST"
        headers = {"X-Pinvi-Notification-Planner-Key": key}
        return int((await client.request(method, path, headers=headers)).status_code)

    monkeypatch.setattr(settings, "pinvi_telegram_planner_key", KEY)
    monkeypatch.setattr(settings, "pinvi_telegram_planner_key_next", KEY[::-1])
    assert [await status(KEY), await status(KEY[::-1])] == [200, 200]
    monkeypatch.setattr(settings, "pinvi_telegram_planner_key_next", "")
    assert await status(KEY[::-1]) == 404
    for unusable in ("", "short-key", "change-me-" * 4):
        monkeypatch.setattr(settings, "pinvi_telegram_planner_key", unusable)
        assert await status(unusable) == 404
    assert (await client.get("/health")).status_code == 200


async def test_pending_route_uses_the_planner_key_only(
    client: Any, verified_user: Any, auth_cookies: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "pinvi_telegram_planner_key", KEY)
    cookies = auth_cookies(verified_user[0])
    assert (await client.get(PENDING, cookies=cookies)).status_code == 404
    assert (
        await client.get(PENDING, headers={"X-Pinvi-Notification-Planner-Key": "wrong"})
    ).status_code == 404
    good = await client.get(PENDING, headers={"X-Pinvi-Notification-Planner-Key": KEY})
    assert good.status_code == 200
    assert good.json()["data"] == {
        "due": False,
        "users": 0,
        "weather": 0,
        "departure": 0,
        "daily": 0,
        "weekly": 0,
    }


@pytest.mark.parametrize(("lead", "daily"), [(7, False), (2, False), (1, False), (1, True)])
async def test_departure_once_and_guard(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any, lead: int, daily: bool
) -> None:
    from app.models.telegram_notification import TelegramDelivery, TelegramNotification
    from app.models.travel_notification import TravelNotificationPreference
    from app.services.telegram_notifications import _guard
    from app.services.telegram_planner import pending_work, plan_due

    uid = uuid.UUID(verified_user[0])
    trip_id, _ = await _trip_with_target(client, str(uid), auth_cookies(str(uid)), session_factory)
    now = KST_0800_NOV5 - timedelta(days=lead)
    async with session_factory() as db:
        db.add(TravelNotificationPreference(user_id=uid, channel="telegram", departure_days=[lead]))
        if daily:
            db.add(TelegramPreferences(user_id=uid, daily_enabled=True))
        await db.commit()
    assert not (await pending_work(now=now - timedelta(seconds=1)))["due"]
    assert (await pending_work(now=now))["departure"] == 1
    assert (await plan_due(now=now))["enqueued"] == 1
    assert not (await pending_work(now=now))["due"]
    assert (await plan_due(now=now))["enqueued"] == 0
    async with session_factory() as db:
        row = (await db.scalars(select(TelegramNotification))).one()
        delivery = (await db.scalars(select(TelegramDelivery))).one()
        key = f"departure:{trip_id}:2026-11-05:D{lead}"
        assert row.occurrence_key == (f"daily:{trip_id}:2026-11-05:eve" if daily else key)
        assert row.schedule_snapshot["departure_key"] == key
        assert f"D-{lead}" in "".join(row.chunks)
        assert f"/trips/{trip_id}/weather/1?date=2026-11-05" in "".join(row.chunks)
        assert (await _guard(db, row, delivery, now=now))[1] is None
        assert (await _guard(db, row, delivery, now=now + timedelta(hours=16)))[
            1
        ] == "schedule_expired"
        pref = await db.get(TravelNotificationPreference, (uid, "telegram"))
        pref.version += 1
        await db.flush()
        assert (await _guard(db, row, delivery, now=now))[1] == "departure_consent_changed"


async def test_departure_fallback_rechecks_first_destination(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any
) -> None:
    from app.models.poi import TripDayPoi
    from app.models.telegram_notification import TelegramDelivery, TelegramNotification
    from app.models.travel_notification import TravelNotificationPreference
    from app.services.telegram_notifications import _guard
    from app.services.telegram_planner import plan_due

    uid = uuid.UUID(verified_user[0])
    trip_id, _ = await _trip_with_target(client, str(uid), auth_cookies(str(uid)), session_factory)
    now = KST_0800_NOV5 - timedelta(days=1)

    def place(index: int) -> TripDayPoi:
        return TripDayPoi(
            trip_id=uuid.UUID(trip_id),
            day_index=index,
            sort_order="a0",
            feature_snapshot={"name": "광안리"},
            added_by_user_id=uid,
        )

    async with session_factory() as db:
        db.add(TravelNotificationPreference(user_id=uid, channel="telegram", departure_days=[1]))
        db.add(place(2))
        await db.commit()
    assert (await plan_due(now=now))["enqueued"] == 1
    async with session_factory() as db:
        row = (await db.scalars(select(TelegramNotification))).one()
        delivery = (await db.scalars(select(TelegramDelivery))).one()
        assert "/weather/2?date=2026-11-06" in "".join(row.chunks)
        assert (await _guard(db, row, delivery, now=now))[1] is None
        db.add(place(1))
        await db.flush()
        assert (await _guard(db, row, delivery, now=now))[1] == "schedule_changed"
