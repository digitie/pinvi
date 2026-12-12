"""PinVi 호출 지점 관측(`ApiCallTracker`·`ApiCallLoggingClient`) — common `ops_call_log` 기록 모양.

큐 자체(상한·batch·재시도·버림)는 common `QueueCallSink`의 책임이라 여기서는 PinVi가 더한 것만 본다:
attempt당 한 번 기록(응답·전송 오류·취소·stream EOF/조기 close), provider tag, URL 가림, 상관 키.
"""

from __future__ import annotations

import asyncio
import uuid

import httpx
import pytest

from app.middleware.api_call_logging import (
    ApiCallLoggingClient,
    ApiCallTracker,
    api_call_event_hooks,
    close_api_call_logs,
)
from tests.ops_console_fixtures import RecordingCallWriter, install_call_writer, short_error


async def test_response_does_not_wait_for_log_database(monkeypatch) -> None:
    release = asyncio.Event()

    class SlowWriter(RecordingCallWriter):
        async def __call__(self, records):
            await release.wait()
            await super().__call__(records)

    writer = install_call_writer(monkeypatch, SlowWriter())
    tracker = ApiCallTracker()
    request = httpx.Request("GET", "https://fixture.invalid/item")
    await tracker.on_request(request)
    task = asyncio.create_task(tracker.on_response(httpx.Response(200, request=request)))
    try:
        await asyncio.sleep(0)
        assert task.done(), "HTTP response hook is waiting for the logging database"
    finally:
        release.set()
        await task
        await close_api_call_logs()
    assert len(writer.rows) == 1
    assert writer.rows[0]["status"] == 200
    assert writer.rows[0]["direction"] == "outbound"


@pytest.mark.parametrize("error_type", [httpx.ReadTimeout, httpx.ConnectError])
async def test_transport_failure_is_recorded_without_response_hook(monkeypatch, error_type) -> None:
    writer = install_call_writer(monkeypatch)
    request_id = str(uuid.uuid4())

    async def fail(request: httpx.Request) -> httpx.Response:
        raise error_type("Authorization: Bearer should-never-persist", request=request)

    async with ApiCallLoggingClient(
        transport=httpx.MockTransport(fail),
        event_hooks=api_call_event_hooks(provider="fixture"),
    ) as client:
        with pytest.raises(error_type):
            await client.get(
                "https://fixture.invalid/item?key=fixture-private",
                extensions={"request_id": request_id},
            )
    await close_api_call_logs()
    assert len(writer.rows) == 1
    row = writer.rows[0]
    assert row["error_class"] == f"{error_type.__module__}.{error_type.__qualname__}"
    assert row["status"] is None
    assert row["target"] == "fixture"
    assert row["request_id"] == request_id
    assert row["duration_ms"] >= 0
    assert row["started_at"] and row["ended_at"]
    assert row["url"] == "https://fixture.invalid/item?key=[REDACTED]"
    assert "should-never-persist" not in repr(row)
    assert "fixture-private" not in repr(row)


async def test_invalid_request_id_extension_is_not_used_as_correlation(monkeypatch) -> None:
    writer = install_call_writer(monkeypatch)

    async def ok(request: httpx.Request) -> httpx.Response:
        return httpx.Response(204, request=request)

    async with ApiCallLoggingClient(
        transport=httpx.MockTransport(ok),
        event_hooks=api_call_event_hooks(provider="fixture"),
    ) as client:
        await client.get("https://fixture.invalid/x", extensions={"request_id": "not-a-uuid"})
    await close_api_call_logs()
    assert [row["request_id"] for row in writer.rows] == [None]


async def test_blank_provider_tag_falls_back_to_unknown(monkeypatch) -> None:
    writer = install_call_writer(monkeypatch)

    async def ok(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, request=request)

    async with ApiCallLoggingClient(
        transport=httpx.MockTransport(ok),
        event_hooks=api_call_event_hooks(provider="   "),
    ) as client:
        await client.get("https://fixture.invalid/x")
    await close_api_call_logs()
    assert [row["target"] for row in writer.rows] == ["unknown"]


async def test_telegram_bot_token_in_path_is_redacted(monkeypatch) -> None:
    writer = install_call_writer(monkeypatch)

    async def ok(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, request=request)

    async with ApiCallLoggingClient(
        transport=httpx.MockTransport(ok),
        event_hooks=api_call_event_hooks(provider="telegram"),
    ) as client:
        await client.get(
            "https://api.telegram.org/bot123456:abcdefghiABCDEFGHI123456789/sendMessage"
        )
    await close_api_call_logs()
    assert [row["url"] for row in writer.rows] == [
        "https://api.telegram.org/bot[REDACTED]/sendMessage"
    ]


async def test_cancelled_attempt_is_observed_and_reraises_cancellation(monkeypatch) -> None:
    writer = install_call_writer(monkeypatch)
    entered = asyncio.Event()

    async def hang(request: httpx.Request) -> httpx.Response:
        entered.set()
        await asyncio.Event().wait()
        return httpx.Response(200, request=request)

    async with ApiCallLoggingClient(
        transport=httpx.MockTransport(hang),
        event_hooks=api_call_event_hooks(provider="fixture"),
    ) as client:
        pending = asyncio.create_task(client.get("https://fixture.invalid/cancel"))
        await entered.wait()
        pending.cancel()
        with pytest.raises(asyncio.CancelledError):
            await pending
    await close_api_call_logs()
    assert [short_error(row) for row in writer.rows] == ["CancelledError"]


async def test_body_failure_is_not_misreported_as_http_success(monkeypatch) -> None:
    writer = install_call_writer(monkeypatch)

    class BrokenStream(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b"partial"
            raise httpx.ReadError("token=private")

    async def response(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, stream=BrokenStream(), request=request)

    async with ApiCallLoggingClient(
        transport=httpx.MockTransport(response),
        event_hooks=api_call_event_hooks(provider="fixture"),
    ) as client:
        with pytest.raises(httpx.ReadError):
            await client.get("https://fixture.invalid/broken")
    await close_api_call_logs()
    assert [short_error(row) for row in writer.rows] == ["ReadError"]
    assert writer.rows[0]["status"] is None


async def test_response_and_exception_cannot_duplicate_same_attempt(monkeypatch) -> None:
    writer = install_call_writer(monkeypatch)
    tracker = ApiCallTracker()
    request = httpx.Request("GET", "https://fixture.invalid/duplicate")
    await tracker.on_request(request)
    await tracker.on_response(httpx.Response(503, request=request))
    tracker.on_error(request, RuntimeError())
    await close_api_call_logs()
    assert len(writer.rows) == 1
    assert writer.rows[0]["status"] == 503
    assert writer.rows[0]["error_class"] is None


async def test_log_database_failure_drops_without_failing_the_call(monkeypatch) -> None:
    writer = install_call_writer(monkeypatch)
    writer.fail = True

    async def ok(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, request=request)

    async with ApiCallLoggingClient(
        transport=httpx.MockTransport(ok),
        event_hooks=api_call_event_hooks(provider="fixture"),
    ) as client:
        response = await client.get("https://fixture.invalid/x")
    await close_api_call_logs()
    assert response.status_code == 200
    assert writer.rows == []


@pytest.mark.parametrize("mode", ["failure", "cancel", "incomplete", "complete"])
async def test_stream_records_final_body_result_once(monkeypatch, mode) -> None:
    writer = install_call_writer(monkeypatch)
    started = asyncio.Event()
    closed = asyncio.Event()

    class Stream(httpx.AsyncByteStream):
        async def __aiter__(self):
            yield b"first"
            started.set()
            if mode == "failure":
                raise httpx.ReadError("token=fixture-private")
            if mode == "cancel":
                await asyncio.Event().wait()
            yield b"last"

        async def aclose(self):
            closed.set()

    async def handler(request):
        return httpx.Response(200, stream=Stream(), request=request)

    async with ApiCallLoggingClient(
        transport=httpx.MockTransport(handler),
        event_hooks=api_call_event_hooks(provider="stream_fixture"),
    ) as client:

        async def read():
            async with client.stream("GET", "https://fixture.invalid/stream") as response:
                if mode == "incomplete":
                    return
                await response.aread()

        if mode == "failure":
            with pytest.raises(httpx.ReadError):
                await read()
        elif mode == "cancel":
            task = asyncio.create_task(read())
            await started.wait()
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await task
        else:
            await read()
    await close_api_call_logs()
    assert closed.is_set()
    assert len(writer.rows) == 1
    expected = {
        "failure": "ReadError",
        "cancel": "CancelledError",
        "incomplete": "ResponseNotRead",
        "complete": None,
    }
    assert short_error(writer.rows[0]) == expected[mode]
    assert writer.rows[0]["target"] == "stream_fixture"
    assert "fixture-private" not in repr(writer.rows)
