"""아웃바운드 호출 기록 통합 테스트 — 실제 PG `ops_console.ops_call_log`(common ops console §9.4)."""

from __future__ import annotations

import asyncio
import uuid
from contextlib import asynccontextmanager

import httpx
import pytest
from sqlalchemy import text

from app.clients.resend import create_resend_client
from app.core.config import settings
from app.core.ops_console import call_sink
from app.middleware.api_call_logging import (
    ApiCallLoggingClient,
    ApiCallTracker,
    api_call_event_hooks,
    close_api_call_logs,
)
from tests.ops_console_fixtures import fetch_call_rows, short_error

pytestmark = pytest.mark.asyncio


async def test_api_call_tracker_persists_httpx_response(session_factory) -> None:
    request_id = str(uuid.uuid4())
    tracker = ApiCallTracker()

    async def _handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(202, json={"ok": True}, request=request)

    async with httpx.AsyncClient(
        transport=httpx.MockTransport(_handler),
        event_hooks={"request": [tracker.on_request], "response": [tracker.on_response]},
    ) as client:
        response = await client.get(
            "https://provider.pinvi.test/v1/items",
            extensions={"pinvi_provider": "resend", "request_id": request_id},
        )

    await close_api_call_logs()
    assert response.status_code == 202

    rows = await fetch_call_rows(session_factory, target="resend")
    assert len(rows) == 1
    row = rows[0]
    assert row["direction"] == "outbound"
    assert row["url"] == "https://provider.pinvi.test/v1/items"
    assert row["method"] == "GET"
    assert row["status"] == 202
    assert row["request_id"] == request_id
    assert row["duration_ms"] >= 0
    assert row["attempt"] == 1
    assert row["started_at"].tzinfo is not None
    assert row["ended_at"] >= row["started_at"]


async def test_api_call_event_hooks_tag_provider_and_redact_url(session_factory) -> None:
    async def _handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"ok": True}, request=request)

    async with httpx.AsyncClient(
        transport=httpx.MockTransport(_handler),
        event_hooks=api_call_event_hooks(provider="kor_travel_geo"),
    ) as client:
        await client.get("https://geo.example.test/v2/geocode?key=secret-key&q=서울")

    await close_api_call_logs()
    rows = await fetch_call_rows(session_factory, target="kor_travel_geo")
    assert len(rows) == 1
    # common 가림 규칙: 비밀 query 값만 `[REDACTED]`, 나머지는 원래 인코딩 그대로
    assert rows[0]["url"] == "https://geo.example.test/v2/geocode?key=[REDACTED]&q=[REDACTED]"
    assert "secret-key" not in rows[0]["url"]


async def test_resend_client_persists_provider_log(
    monkeypatch: pytest.MonkeyPatch,
    session_factory,
) -> None:
    monkeypatch.setattr(settings, "pinvi_resend_api_key", "re_test")
    monkeypatch.setattr(settings, "pinvi_resend_api_base_url", "https://api.resend.com")

    async def _handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/emails"
        assert request.headers["authorization"] == "Bearer re_test"
        return httpx.Response(200, json={"id": "email_mocked"}, request=request)

    async with create_resend_client(transport=httpx.MockTransport(_handler)) as client:
        resend_id = await client.send_email(
            {
                "from": "Pinvi <noreply@send.pinvi.test>",
                "to": ["user@pinvi.test"],
                "subject": "테스트",
                "html": "<p>ok</p>",
            }
        )

    await close_api_call_logs()
    assert resend_id == "email_mocked"
    rows = await fetch_call_rows(session_factory, target="resend")
    assert [(row["url"], row["status"], row["method"]) for row in rows] == [
        ("https://api.resend.com/emails", 200, "POST")
    ]


async def test_log_table_lock_does_not_block_http_and_records_resume(session_factory) -> None:
    """관측 표가 잠겨 flush가 멈춰도 업무 HTTP는 막히지 않고, 잠금이 풀리면 기록이 이어진다."""
    tracker = ApiCallTracker()
    dropped_before = call_sink.dropped

    async def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"ok": True}, request=request)

    async with session_factory() as blocker:
        await blocker.execute(text("LOCK TABLE ops_console.ops_call_log IN SHARE MODE"))
        async with httpx.AsyncClient(
            transport=httpx.MockTransport(handler),
            event_hooks={"request": [tracker.on_request], "response": [tracker.on_response]},
        ) as client:
            response = await asyncio.wait_for(client.get("https://provider.pinvi.test/locked"), 1)
            assert response.status_code == 200
            async with session_factory() as observer:
                for _ in range(200):
                    waiting = await observer.scalar(
                        text("""
                        SELECT EXISTS (
                            SELECT 1 FROM pg_catalog.pg_locks
                            WHERE relation = 'ops_console.ops_call_log'::regclass
                              AND database = (SELECT oid FROM pg_database
                                              WHERE datname = current_database())
                              AND NOT granted
                        )
                    """)
                    )
                    if waiting:
                        break
                    await asyncio.sleep(0.01)
                else:
                    pytest.fail("background flush did not reach the lock wait")
            # 잠금 대기 중에도 다음 업무 호출은 바로 끝난다.
            response = await asyncio.wait_for(
                client.get("https://provider.pinvi.test/while-locked"), 1
            )
            assert response.status_code == 200
        await blocker.rollback()
    await close_api_call_logs()
    rows = await fetch_call_rows(session_factory)
    assert {row["url"] for row in rows} == {
        "https://provider.pinvi.test/locked",
        "https://provider.pinvi.test/while-locked",
    }
    assert call_sink.dropped == dropped_before


async def test_real_loopback_http_failures_are_batched_in_owned_postgres(session_factory) -> None:
    """실제 TCP HTTP response·read timeout·연결 실패와 요청 ID·비밀 제거를 함께 확인한다."""

    @asynccontextmanager
    async def fixture_server():
        connections = set()

        async def handle(reader, writer):
            task = asyncio.current_task()
            connections.add(task)
            try:
                data = await reader.readuntil(b"\r\n\r\n")
                if b"/hang" in data.split(b"\r\n", 1)[0]:
                    await reader.read()  # client timeout/close 때 종료한다.
                else:
                    writer.write(
                        b"HTTP/1.1 503 Service Unavailable\r\nContent-Length: 2\r\nConnection: close\r\n\r\n{}"
                    )
                    await writer.drain()
            finally:
                writer.close()
                await writer.wait_closed()
                connections.discard(task)

        server = await asyncio.start_server(handle, "127.0.0.1", 0)
        try:
            port = server.sockets[0].getsockname()[1]
            yield f"http://127.0.0.1:{port}"
        finally:
            server.close()
            await server.wait_closed()
            if connections:
                await asyncio.wait_for(asyncio.gather(*connections), 2)

    request_id = str(uuid.uuid4())
    async with fixture_server() as base:
        async with ApiCallLoggingClient(
            timeout=30,
            event_hooks=api_call_event_hooks(provider="owned_http"),
        ) as client:
            response = await client.get(
                f"{base}/response?key=fixture-secret",
                extensions={"request_id": request_id},
            )
            assert response.status_code == 503
            with pytest.raises(httpx.ReadTimeout):
                await client.get(f"{base}/hang", timeout=httpx.Timeout(30, read=0.05))
    # 명시적으로 닫힌 같은 소유 loopback listener에 연결한다. 실제 provider가 아니다.
    async with ApiCallLoggingClient(
        timeout=30,
        event_hooks=api_call_event_hooks(provider="owned_http"),
    ) as client:
        with pytest.raises(httpx.ConnectError):
            await client.get(f"{base}/closed")
    await close_api_call_logs()
    rows = await fetch_call_rows(session_factory, target="owned_http")
    assert [(row["status"], short_error(row)) for row in rows] == [
        (503, None),
        (None, "ReadTimeout"),
        (None, "ConnectError"),
    ]
    assert rows[1]["error_class"] == "httpx.ReadTimeout"
    assert rows[0]["request_id"] == request_id
    assert rows[0]["bytes_in"] == 2
    assert all(row["duration_ms"] >= 0 for row in rows)
    assert "fixture-secret" not in repr([row["url"] for row in rows])
