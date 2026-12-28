"""Telegram 설정 부분 변경의 동시 저장·주간 대상 검증."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime
from typing import Any

import pytest

from app.models.telegram_notification import TelegramPreferences
from app.models.telegram_target import TelegramTarget

pytestmark = pytest.mark.asyncio
PATH = "/users/me/telegram-notification-preferences"


async def _target(session_factory: Any, user_id: str) -> str:
    async with session_factory() as db:
        target = TelegramTarget(
            user_id=uuid.UUID(user_id),
            telegram_chat_id=str(uuid.uuid4()),
            last_verified_at=datetime.now(UTC),
        )
        db.add(target)
        await db.commit()
        return str(target.id)


async def test_patch_preserves_concurrent_changes_and_opt_outs(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)

    async def patch(**values: Any) -> dict[str, Any]:
        res = await client.patch(PATH, cookies=cookies, json=values)
        assert res.status_code == 200, res.text
        data: dict[str, Any] = res.json()["data"]
        return data

    # 최초 저장도 같은 행에서 직렬화한다. 먼저 연 화면은 수정한 값만 보낸다.
    await asyncio.gather(
        patch(trip_created_enabled=False),
        patch(companion_invited_enabled=False, daily_enabled=True),
    )
    saved = await patch(send_time="07:30", weekly_day=6, weather_enabled=True)
    assert saved == {
        "trip_created_enabled": False,
        "companion_invited_enabled": False,
        "daily_enabled": True,
        "weekly_enabled": False,
        "weekly_target_id": None,
        "weekly_day": 6,
        "send_time": "07:30",
        "weather_enabled": True,
    }
    async with session_factory() as db:
        pref = await db.get(TelegramPreferences, uuid.UUID(user_id))
        assert pref.weather_enabled_at is not None
        generation = pref.generation

    await patch(trip_created_enabled=True)
    async with session_factory() as db:
        pref = await db.get(TelegramPreferences, uuid.UUID(user_id))
        assert pref.generation == generation
    await patch(weather_enabled=False)
    async with session_factory() as db:
        pref = await db.get(TelegramPreferences, uuid.UUID(user_id))
        assert pref.weather_enabled_at is None
        assert pref.generation != generation


async def test_patch_rejects_unknown_invalid_or_incomplete_changes(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any
) -> None:
    cookies = auth_cookies(verified_user[0])
    initial = (await client.get(PATH, cookies=cookies)).json()["data"]
    for invalid in (
        {},
        {"daily_enabled": True, "generation": str(uuid.uuid4())},
        {"trip_created_enabled": None},
        {"weather_enabled": "true"},
        {"weekly_enabled": True},
        {"weekly_day": 7},
        {"weekly_day": True},
        {"send_time": "24:00"},
        {"daily_enabled": True, "weekly_target_id": str(uuid.uuid4())},
    ):
        response = await client.patch(PATH, cookies=cookies, json=invalid)
        assert response.status_code == 422, response.text
    assert (await client.get(PATH, cookies=cookies)).json()["data"] == initial


@pytest.mark.parametrize("state", ["disabled", "unverified", "deleted", "removed"])
async def test_unrelated_patch_ignores_stale_weekly_target(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any, state: str
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    target_id = await _target(session_factory, user_id)

    async def patch(**values: Any) -> Any:
        return await client.patch(PATH, cookies=cookies, json=values)

    assert (await patch(weekly_target_id=target_id)).json()["data"]["weekly_enabled"] is False
    assert (await patch(weekly_enabled=True)).status_code == 200
    assert (await patch(weekly_target_id=None)).status_code == 422
    async with session_factory() as db:
        target = await db.get(TelegramTarget, uuid.UUID(target_id))
        if state == "disabled":
            target.is_enabled = False
        elif state == "unverified":
            target.last_verified_at = None
        elif state == "deleted":
            target.deleted_at = datetime.now(UTC)
        else:
            await db.delete(target)
        await db.commit()

    changed = await patch(daily_enabled=True, companion_invited_enabled=False)
    assert changed.status_code == 200, changed.text
    data = changed.json()["data"]
    assert data["daily_enabled"] is True and data["companion_invited_enabled"] is False
    assert data["weekly_target_id"] == (None if state == "removed" else target_id)
    assert data["weekly_enabled"] is (state != "removed")
    assert (await patch(weekly_enabled=True)).status_code == 422
    replacement = await _target(session_factory, user_id)
    replaced = await patch(weekly_target_id=replacement)
    assert replaced.json()["data"]["weekly_enabled"] is (state != "removed")
    stopped = await patch(weekly_enabled=False, weekly_target_id=None)
    assert stopped.status_code == 200
    assert stopped.json()["data"]["weekly_target_id"] is None
