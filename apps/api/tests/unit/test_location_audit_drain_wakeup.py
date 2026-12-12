"""위치 감사 outbox drain worker — enqueue 깨우기와 안전망 주기(T-N3-PINVI).

전에는 1초마다 빈 poll(BEGIN·advisory lock·SELECT·COMMIT)을 돌았다. 지금은 같은 프로세스의 enqueue가
worker를 깨우고, 주기는 깨우기를 놓친 행을 줍는 안전망이다.
"""

from __future__ import annotations

import asyncio
import time
from typing import Any

import pytest

import app.services.location_audit as module


class _Session:
    async def __aenter__(self) -> _Session:
        return self

    async def __aexit__(self, *_: Any) -> None:
        return None


async def _start(
    monkeypatch: pytest.MonkeyPatch, *, interval: float, results: list[int | Exception | None]
) -> tuple[asyncio.Task[None], list[float], asyncio.Queue[int]]:
    calls: list[float] = []
    done: asyncio.Queue[int] = asyncio.Queue()
    loop = asyncio.get_running_loop()

    async def drain(_session: Any, *, batch_size: int) -> int | None:
        calls.append(loop.time())
        result = results.pop(0) if results else 0
        done.put_nowait(len(calls))
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.setattr(module, "async_session_factory", _Session)
    monkeypatch.setattr(module, "_drain_once", drain)
    task = asyncio.create_task(module._drain_loop(interval, 2))
    # 시작하자마자 한 번 돈다(재시작 전 잔여분).
    assert await asyncio.wait_for(done.get(), timeout=1) == 1
    return task, calls, done


async def _stop(task: asyncio.Task[None]) -> None:
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert module._drain_wakeup is None


async def test_enqueue_wakeup_drains_without_waiting_for_interval(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    task, calls, done = await _start(monkeypatch, interval=60.0, results=[0, 1])
    try:
        await asyncio.sleep(0.05)
        assert len(calls) == 1  # 깨우기 없으면 60초 주기까지 poll하지 않는다
        module._wake_drain()
        assert await asyncio.wait_for(done.get(), timeout=1) == 2
        await asyncio.sleep(0.05)
        assert len(calls) == 2  # 배치가 가득 차지 않았으니 다시 기다린다
    finally:
        await _stop(task)


async def test_full_batch_drains_again_immediately(monkeypatch: pytest.MonkeyPatch) -> None:
    task, _calls, done = await _start(monkeypatch, interval=60.0, results=[2, 2, 1])
    try:
        assert await asyncio.wait_for(done.get(), timeout=1) == 2
        assert await asyncio.wait_for(done.get(), timeout=1) == 3
    finally:
        await _stop(task)


async def test_interval_is_the_safety_net_without_wakeup(monkeypatch: pytest.MonkeyPatch) -> None:
    task, _calls, done = await _start(monkeypatch, interval=0.05, results=[0, 0])
    try:
        assert await asyncio.wait_for(done.get(), timeout=1) == 2
    finally:
        await _stop(task)


async def test_failure_backs_off_instead_of_spinning_on_wakeups(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    task, calls, done = await _start(
        monkeypatch, interval=0.2, results=[0, RuntimeError("db down"), 0]
    )
    try:
        module._wake_drain()
        assert await asyncio.wait_for(done.get(), timeout=1) == 2  # 실패
        for _ in range(5):
            module._wake_drain()
            await asyncio.sleep(0.01)
        assert len(calls) == 2  # 실패 뒤에는 깨우기가 와도 대기 시간을 지킨다
        assert await asyncio.wait_for(done.get(), timeout=1) == 3
        assert calls[2] - calls[1] >= 0.15
    finally:
        await _stop(task)


async def test_burst_of_wakeups_is_coalesced_into_one_round(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    task, calls, done = await _start(monkeypatch, interval=60.0, results=[0, 0])
    try:
        for _ in range(10):  # 이어지는 요청 10건
            module._wake_drain()
            await asyncio.sleep(0.01)
        assert await asyncio.wait_for(done.get(), timeout=1) == 2
        await asyncio.sleep(module._WAKE_COALESCE_SECONDS + 0.1)
        assert len(calls) == 2  # enqueue마다가 아니라 한 바퀴
        assert calls[1] - calls[0] >= module._WAKE_COALESCE_SECONDS
    finally:
        await _stop(task)


async def test_lock_held_elsewhere_retries_soon_instead_of_safety_net(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(module, "_LOCK_BUSY_RETRY_SECONDS", 0.05)
    # 첫 바퀴는 다른 drain이 lock을 쥐었다(None). 30초 안전망이 아니라 곧 다시 본다.
    task, calls, done = await _start(monkeypatch, interval=30.0, results=[None, 1])
    try:
        assert await asyncio.wait_for(done.get(), timeout=1) == 2
        assert calls[1] - calls[0] < 1.0
    finally:
        await _stop(task)


def test_poison_row_traceback_is_rate_limited(monkeypatch: pytest.MonkeyPatch) -> None:
    now = [1000.0]
    monkeypatch.setattr(time, "monotonic", lambda: now[0])
    monkeypatch.setattr(module, "_row_failure_logged_at", {})
    assert module._should_log_row_failure(7) is True
    now[0] += 1
    assert module._should_log_row_failure(7) is False  # 다음 바퀴 재시도는 debug
    assert module._should_log_row_failure(8) is True  # 다른 행은 따로 센다
    now[0] += module._ROW_FAILURE_LOG_INTERVAL_SECONDS
    assert module._should_log_row_failure(7) is True


def test_wakeup_without_worker_is_noop() -> None:
    assert module._drain_wakeup is None
    module._wake_drain()
