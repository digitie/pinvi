"""Telegram 알림 대상 API 통합 테스트 — T-106."""

from __future__ import annotations

import uuid
from collections.abc import Iterator
from datetime import UTC, datetime
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest

from app.api.v1.telegram_targets import get_telegram_client
from app.clients.telegram import TelegramError
from app.models.telegram_target import TelegramTarget

pytestmark = pytest.mark.asyncio


class _FakeTelegram:
    """검증과 테스트 전송을 흉내내는 가짜 client (실 Telegram 호출 없음)."""

    def __init__(
        self, *, result: dict[str, Any] | None = None, error: TelegramError | None = None
    ) -> None:
        self._result = result or {"telegram_chat_type": "group", "title_snapshot": "가족 단톡"}
        self._error = error
        self.send_to_target = AsyncMock(return_value={"message_id": 1})

    async def verify_target(self, token: str, chat_id: str) -> dict[str, Any]:
        if self._error is not None:
            raise self._error
        return self._result

    async def aclose(self) -> None:  # pragma: no cover - dependency 정리 인터페이스
        return None


def _override(fake: _FakeTelegram) -> Iterator[None]:
    from app.main import app

    app.dependency_overrides[get_telegram_client] = lambda: fake
    try:
        yield
    finally:
        app.dependency_overrides.pop(get_telegram_client, None)


@pytest.fixture
def _with_system_bot(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "pinvi_telegram_bot_token_default", "111:AAAA_system_token_value")


async def test_create_verifies_then_lists_and_deletes(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    _with_system_bot: None,
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    gen = _override(_FakeTelegram())
    next(gen)
    try:
        created = await client.post(
            "/users/me/telegram-targets",
            json={"telegram_chat_id": "-100999", "telegram_label": "가족", "is_default": True},
            cookies=cookies,
        )
        assert created.status_code == 201, created.text
        body = created.json()["data"]
        assert body["telegram_chat_id"] == "-100999"
        assert body["telegram_chat_type"] == "group"  # verify로 채워짐
        assert body["title_snapshot"] == "가족 단톡"
        assert body["last_send_status"] == "ok"
        target_id = body["id"]

        listed = await client.get("/users/me/telegram-targets", cookies=cookies)
        assert listed.status_code == 200
        assert [t["id"] for t in listed.json()["data"]] == [target_id]

        deleted = await client.delete(f"/users/me/telegram-targets/{target_id}", cookies=cookies)
        assert deleted.status_code == 204

        after = await client.get("/users/me/telegram-targets", cookies=cookies)
        assert after.json()["data"] == []
    finally:
        next(gen, None)


async def test_create_with_bot_forbidden_returns_403_and_persists_nothing(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    _with_system_bot: None,
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    error = TelegramError("blocked", code="bot_forbidden", status_code=403)
    gen = _override(_FakeTelegram(error=error))
    next(gen)
    try:
        created = await client.post(
            "/users/me/telegram-targets",
            json={"telegram_chat_id": "-100777"},
            cookies=cookies,
        )
        assert created.status_code == 403, created.text
        assert created.json()["error"]["code"] == "bot_forbidden"

        listed = await client.get("/users/me/telegram-targets", cookies=cookies)
        assert listed.json()["data"] == []  # rollback — 미저장
    finally:
        next(gen, None)


async def test_create_without_system_bot_is_unverified(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
) -> None:
    # 시스템 봇 토큰 미설정(dev) — verify 스킵, 미검증 상태로 생성.
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    gen = _override(_FakeTelegram())
    next(gen)
    try:
        created = await client.post(
            "/users/me/telegram-targets",
            json={"telegram_chat_id": "42"},
            cookies=cookies,
        )
        assert created.status_code == 201, created.text
        body = created.json()["data"]
        assert body["telegram_chat_type"] is None
        assert body["last_verified_at"] is None
    finally:
        next(gen, None)


async def test_verify_endpoint_updates_snapshot(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    _with_system_bot: None,
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    gen = _override(
        _FakeTelegram(result={"telegram_chat_type": "supergroup", "title_snapshot": "여행방"})
    )
    next(gen)
    try:
        created = await client.post(
            "/users/me/telegram-targets",
            json={"telegram_chat_id": "-100123"},
            cookies=cookies,
        )
        target_id = created.json()["data"]["id"]

        verified = await client.post(
            f"/users/me/telegram-targets/{target_id}/verify",
            cookies=cookies,
        )
        assert verified.status_code == 200, verified.text
        assert verified.json()["data"]["telegram_chat_type"] == "supergroup"
    finally:
        next(gen, None)


async def test_delete_unknown_target_returns_404(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    missing = await client.delete(
        "/users/me/telegram-targets/00000000-0000-4000-8000-000000000000",
        cookies=cookies,
    )
    assert missing.status_code == 404


async def test_change_default_and_test_only_the_owned_chat(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, _with_system_bot: None
) -> None:
    fake = _FakeTelegram()
    sender = fake.send_to_target
    gen = _override(fake)
    next(gen)
    try:
        cookies = auth_cookies(verified_user[0])
        base = "/users/me/telegram-targets"
        for chat in ("-10011", "-10022"):
            response = await client.post(
                base,
                json={
                    "telegram_chat_id": chat,
                    "is_default": chat == "-10011",
                    "telegram_message_thread_id": "23",
                },
                cookies=cookies,
            )
            assert response.status_code == 201
        selected = response.json()["data"]["id"]
        assert (await client.put(f"{base}/{selected}/default", cookies=cookies)).status_code == 200
        rows = (await client.get(base, cookies=cookies)).json()["data"]
        assert [r["id"] for r in rows if r["is_default"]] == [selected]
        assert (
            await client.post(f"{base}/{uuid.uuid4()}/test", cookies=cookies)
        ).status_code == 404
        # 분 경계에서 네 번째 요청이 다른 버킷을 쓰지 않도록 서비스 시각을 고정한다.
        with patch("app.services.telegram_targets.datetime") as clock:
            clock.now.return_value = datetime.now(UTC)
            for _ in range(3):
                assert (
                    await client.post(f"{base}/{selected}/test", cookies=cookies)
                ).status_code == 204
            assert sender.await_args.args[1] == "-10022"
            assert sender.await_args.kwargs["thread_id"] == "23"
            assert (
                await client.post(f"{base}/{selected}/test", cookies=cookies)
            ).status_code == 429
        assert sender.await_count == 3
    finally:
        next(gen, None)


async def test_delivery_forbidden_disables_target_and_rotates_generation(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    _with_system_bot: None,
    session_factory: Any,
) -> None:
    fake = _FakeTelegram()
    fake.send_to_target.side_effect = TelegramError(
        "blocked: -10033", code="bot_forbidden", status_code=403
    )
    gen = _override(fake)
    next(gen)
    try:
        cookies = auth_cookies(verified_user[0])
        base = "/users/me/telegram-targets"
        created = await client.post(base, json={"telegram_chat_id": "-10033"}, cookies=cookies)
        target_id = uuid.UUID(created.json()["data"]["id"])
        async with session_factory() as db:
            generation = (await db.get(TelegramTarget, target_id)).generation

        url = f"{base}/{target_id}/test"
        failed = await client.post(url, cookies=cookies)
        assert failed.status_code == 403
        assert failed.json()["error"]["code"] == "bot_forbidden"
        assert "-10033" not in failed.text
        async with session_factory() as db:
            target = await db.get(TelegramTarget, target_id)
            assert not target.is_enabled
            assert target.last_send_status == "failed:bot_forbidden"
            assert target.generation != generation
        assert (await client.post(url, cookies=cookies)).status_code == 422
        fake.send_to_target.assert_awaited_once()
    finally:
        next(gen, None)


async def test_delivery_rejects_noncanonical_chat_ids_before_sending(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, _with_system_bot: None
) -> None:
    fake = _FakeTelegram()
    gen = _override(fake)
    next(gen)
    try:
        cookies = auth_cookies(verified_user[0])
        base = "/users/me/telegram-targets"
        fullwidth_id = "\uff11\uff10\uff10\uff14\uff14"
        for chat in ("-010044", "+10044", fullwidth_id, "@example_chat", "0"):
            created = await client.post(base, json={"telegram_chat_id": chat}, cookies=cookies)
            target_id = created.json()["data"]["id"]
            failed = await client.post(f"{base}/{target_id}/test", cookies=cookies)
            assert failed.status_code == 422
            error = failed.json()["error"]
            assert error["code"] == "invalid_chat"
            assert chat not in error["message"]
        fake.send_to_target.assert_not_awaited()
    finally:
        next(gen, None)
