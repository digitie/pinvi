"""호출 기록 URL 가림 — IP host(common pii 가림 뒤 URL로 다시 못 읽음)에서도 실패하지 않는다."""

from __future__ import annotations

import httpx

from app.middleware.api_call_logging import _redacted_url


def test_ip_host_url_is_redacted_without_error() -> None:
    url = _redacted_url(httpx.URL("http://127.0.0.1:18080/v1/items?serviceKey=secret-value"))
    assert "127.0.0.1" not in url
    assert "secret-value" not in url


def test_telegram_bot_token_path_is_fully_redacted() -> None:
    url = _redacted_url(
        httpx.URL("https://api.telegram.org/bot123456:ABCdefGhIJklmnOPqrstUVwxyz12345/sendMessage")
    )
    assert "ABCdef" not in url
    assert "123456" not in url
