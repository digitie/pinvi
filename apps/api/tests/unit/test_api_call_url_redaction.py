"""호출 기록 URL 가림 — common 규칙(dev9 구조 유지) + PinVi 추가 규칙(`OPS_REDACTOR`)."""

from __future__ import annotations

import httpx

from app.middleware.api_call_logging import _redacted_url


def test_infra_ip_host_is_kept_and_query_secret_redacted() -> None:
    url = _redacted_url(httpx.URL("http://127.0.0.1:18080/v1/items?serviceKey=secret-value"))
    assert url == "http://127.0.0.1:18080/v1/items?serviceKey=[REDACTED]"
    assert httpx.URL(url).host == "127.0.0.1"  # 구조 유지 — 다시 파싱된다


def test_public_ip_host_is_replaced_but_url_stays_parseable() -> None:
    url = _redacted_url(httpx.URL("http://8.8.8.8/v1/x?appkey=zzz"))
    assert url == "http://redacted.invalid/v1/x?appkey=[REDACTED]"


def test_telegram_bot_token_path_is_redacted() -> None:
    # common 1.8.0은 `/bot<id>:<토큰>`의 토큰만 가리고 공개 봇 id는 남긴다(host와 무관 — 자체 Bot API 서버 포함).
    url = _redacted_url(
        httpx.URL("https://api.telegram.org/bot123456:ABCdefGhIJklmnOPqrstUVwxyz12345/sendMessage")
    )
    assert "ABCdef" not in url
    assert "UVwxyz12345" not in url
    assert url == "https://api.telegram.org/bot123456:[REDACTED]/sendMessage"


def test_pinvi_path_tokens_and_sig_are_redacted() -> None:
    cases = {
        "https://api.example.test/trips/t-1/shared/SECRET1/comments": "SECRET1",
        "https://web.example.test/shared/t-1/SECRET2": "SECRET2",
        "https://web.example.test/login?next=%2Fshared%2Ft-1%2FSECRET3": "SECRET3",
        "https://s.example.test/storage/downloads/SECRET4?sig=SECRET5": "SECRET4",
    }
    for raw, secret in cases.items():
        url = _redacted_url(httpx.URL(raw))
        assert secret not in url, url
        assert "SECRET5" not in url


def test_redaction_failure_never_reaches_the_http_call(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    """가림은 `record_call`의 예외 격리 밖(인자 계산)에서 돈다 — 실패해도 업무 호출을 깨지 않고 URL을 남기지 않는다."""
    import asyncio

    from app.core import ops_console
    from app.middleware.api_call_logging import (
        REDACTION_FAILED_URL,
        ApiCallLoggingClient,
        api_call_event_hooks,
    )

    def boom(_text: str) -> str:
        raise RuntimeError("redactor bug")

    monkeypatch.setattr(ops_console.OPS_REDACTOR, "redact_text", boom)
    submitted: list[dict[str, object]] = []
    monkeypatch.setattr(ops_console.call_sink, "submit", submitted.append)

    async def run() -> int:
        transport = httpx.MockTransport(lambda request: httpx.Response(204, request=request))
        async with ApiCallLoggingClient(
            transport=transport, event_hooks=api_call_event_hooks(provider="t")
        ) as client:
            response = await client.get("https://upstream.example.test/v1/x?key=secret")
        return response.status_code

    assert asyncio.run(run()) == 204
    assert [record["url"] for record in submitted] == [REDACTION_FAILED_URL]


def test_redaction_failure_keeps_stream_and_transport_error_paths(monkeypatch) -> None:  # type: ignore[no-untyped-def]
    """stream 응답(끝까지·조기 close)과 전송 오류 경로도 가림 실패로 깨지지 않고, 원래 예외가 그대로 오른다."""
    import asyncio

    import pytest

    from app.core import ops_console
    from app.middleware.api_call_logging import (
        REDACTION_FAILED_URL,
        ApiCallLoggingClient,
        api_call_event_hooks,
    )

    def boom(_text: str) -> str:
        raise RuntimeError("redactor bug")

    monkeypatch.setattr(ops_console.OPS_REDACTOR, "redact_text", boom)
    submitted: list[dict[str, object]] = []
    monkeypatch.setattr(ops_console.call_sink, "submit", submitted.append)

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/down":
            raise httpx.ConnectError("refused", request=request)
        return httpx.Response(200, content=b"x" * 64, request=request)

    async def run() -> None:
        async with ApiCallLoggingClient(
            transport=httpx.MockTransport(handler), event_hooks=api_call_event_hooks(provider="t")
        ) as client:
            async with client.stream("GET", "https://u.example.test/full") as response:
                assert await response.aread() == b"x" * 64
            async with client.stream("GET", "https://u.example.test/early"):
                pass
            with pytest.raises(httpx.ConnectError):
                await client.get("https://u.example.test/down")

    asyncio.run(run())
    assert [record["url"] for record in submitted] == [REDACTION_FAILED_URL] * 3
    assert submitted[2]["error_class"] == "httpx.ConnectError"
