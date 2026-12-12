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


def test_telegram_bot_token_path_is_fully_redacted() -> None:
    url = _redacted_url(
        httpx.URL("https://api.telegram.org/bot123456:ABCdefGhIJklmnOPqrstUVwxyz12345/sendMessage")
    )
    assert "ABCdef" not in url
    assert "123456" not in url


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
