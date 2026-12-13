"""`MeteredQueueSink` — 종료 drain 상한·장애 중 버림 지표·빈 Context worker(common ops console §9.4)."""

from __future__ import annotations

import asyncio
import contextvars
import time
from typing import Any

import pytest
from kortravelcommon.ops.context import request_id_var

from app.core.ops_console import TELEMETRY_RECORDS, MeteredQueueSink

pytestmark = pytest.mark.asyncio


def _sample(sink: str, outcome: str) -> float:
    return TELEMETRY_RECORDS.labels(sink=sink, outcome=outcome)._value.get()


async def test_close_is_bounded_when_database_hangs() -> None:
    async def hanging_writer(_records: list[dict[str, Any]]) -> None:
        await asyncio.sleep(60)

    sink = MeteredQueueSink("t_hang", hanging_writer)
    for i in range(250):
        sink.submit({"n": i})
    started = time.monotonic()
    await sink.close(timeout=0.3)
    assert time.monotonic() - started < 2.0
    assert sink.dropped >= 150  # 큐에 남은 기록은 버리고 센다
    assert _sample("t_hang", "dropped") == sink.dropped


async def test_dropped_metric_is_published_during_overflow_without_flush() -> None:
    gate = asyncio.Event()

    async def blocked_writer(_records: list[dict[str, Any]]) -> None:
        await gate.wait()

    sink = MeteredQueueSink("t_overflow", blocked_writer, max_queue=10)
    for i in range(50):
        sink.submit({"n": i})
    assert sink.dropped > 0
    assert _sample("t_overflow", "dropped") == sink.dropped  # flush가 끝나기 전에도 보인다
    gate.set()
    await sink.close(timeout=1.0)


async def test_worker_does_not_inherit_request_context() -> None:
    seen: list[str | None] = []

    async def writer(_records: list[dict[str, Any]]) -> None:
        seen.append(request_id_var.get())

    sink = MeteredQueueSink("t_ctx", writer, flush_seconds=0.01)

    async def in_request() -> None:
        request_id_var.set("018f6b2e-7c1a-4d3e-9a4b-2f1c0e5d8a77")
        sink.submit({"n": 1})

    await asyncio.create_task(in_request(), context=contextvars.copy_context())
    await asyncio.sleep(0.1)
    await sink.close(timeout=1.0)
    assert seen and all(value is None for value in seen)
