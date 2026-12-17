"""운영 경보 전송은 common `telegram_request` 계약을 따른다 — 분류 코드만, 비밀·응답 원문 없음."""

from __future__ import annotations

import json

import httpx
import pytest
from pydantic import SecretStr

from app.core.config import settings
from app.services import ops_failures

TOKEN = "123456:" + "A" * 35
ALERT = ops_failures.PendingAlert("sig:v1", "run-1", "pinvi_job", "STEP_FAILURE", None, None)


@pytest.fixture
def configured(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "kt_ops_telegram_bot_token", SecretStr(TOKEN))
    monkeypatch.setattr(settings, "kt_ops_telegram_chat_id", SecretStr("-100200"))
    monkeypatch.setattr(settings, "pinvi_telegram_api_base", "https://telegram.test/")


def _client(handler: httpx.MockTransport) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=handler)


@pytest.mark.asyncio
async def test_not_configured_does_not_call(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "kt_ops_telegram_bot_token", None)
    calls: list[httpx.Request] = []
    async with _client(httpx.MockTransport(lambda r: calls.append(r) or httpx.Response(200))) as c:
        assert await ops_failures._send(ALERT, c) == "NOT_CONFIGURED"
    assert calls == []


@pytest.mark.asyncio
@pytest.mark.usefixtures("configured")
async def test_success_posts_plain_text_to_configured_base() -> None:
    seen: list[httpx.Request] = []

    def handle(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"ok": True, "result": {}})

    async with _client(httpx.MockTransport(handle)) as c:
        assert await ops_failures._send(ALERT, c) is None
    (request,) = seen
    assert str(request.url) == f"https://telegram.test/bot{TOKEN}/sendMessage"
    body = json.loads(request.content)
    assert body["chat_id"] == "-100200"
    assert "parse_mode" not in body
    assert body["text"].startswith(f"[{ops_failures.APP_NAME}] pinvi_job · sig:v1")


@pytest.mark.asyncio
@pytest.mark.usefixtures("configured")
@pytest.mark.parametrize(
    ("response", "code"),
    [
        (httpx.Response(403, json={"ok": False, "description": TOKEN}), "TELEGRAM_HTTP_403"),
        (httpx.Response(429, json={"ok": False}), "TELEGRAM_HTTP_429"),
        (httpx.Response(200, json={"ok": False}), "TELEGRAM_REJECTED"),
        (httpx.Response(200, content=b"not json"), "TELEGRAM_BAD_RESPONSE"),
        (
            httpx.Response(200, content=b"x" * (ops_failures.ALERT_RESPONSE_BYTES + 1)),
            "TELEGRAM_NETWORK",
        ),
    ],
)
async def test_failures_become_codes(response: httpx.Response, code: str) -> None:
    async with _client(httpx.MockTransport(lambda _r: response)) as c:
        result = await ops_failures._send(ALERT, c)
    assert result == code
    assert TOKEN not in result


@pytest.mark.asyncio
@pytest.mark.usefixtures("configured")
async def test_network_error_is_classified() -> None:
    def boom(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down", request=request)

    async with _client(httpx.MockTransport(boom)) as c:
        assert await ops_failures._send(ALERT, c) == "TELEGRAM_NETWORK"


@pytest.mark.asyncio
@pytest.mark.usefixtures("configured")
async def test_hooked_client_is_refused_before_sending() -> None:
    # 호출 로그 hook이 bot 경로(비밀)를 기록하지 않게 common이 hook 달린 client를 거부한다.
    calls: list[httpx.Request] = []

    async def hook(_request: httpx.Request) -> None:
        return None

    transport = httpx.MockTransport(lambda r: calls.append(r) or httpx.Response(200))
    async with httpx.AsyncClient(transport=transport, event_hooks={"request": [hook]}) as c:
        assert await ops_failures._send(ALERT, c) == "TELEGRAM_CLIENT_HOOKS"
    assert calls == []
