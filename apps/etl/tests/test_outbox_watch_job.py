"""outbox 점검 job — 두 점검을 run 하나·프로세스 하나에서 돌고, 재시도 대기는 op 안에서 한다."""

from __future__ import annotations

import asyncio
import importlib
import time
from typing import Any

import pytest
from dagster import DagsterEventType
from kortravelcommon.dagster_runtime import SINGLE_PROCESS_EXECUTOR

from pinvi.etl import retry
from pinvi.etl.definitions import defs
from pinvi.etl.resources import PinviDatabaseResource

# 패키지가 asset을 모듈과 같은 이름으로 다시 내보내므로 모듈은 import_module로 잡는다.
email_module = importlib.import_module("pinvi.etl.assets.pinvi_email_outbox")
telegram_module = importlib.import_module("pinvi.etl.assets.pinvi_telegram_system_outbox")


class _Conn:
    async def __aenter__(self) -> object:
        return object()

    async def __aexit__(self, *exc: object) -> bool:
        return False


class _Engine:
    disposed = 0

    def connect(self) -> _Conn:
        return _Conn()

    async def dispose(self) -> None:
        _Engine.disposed += 1


class FakeDb(PinviDatabaseResource):
    def create_engine(self) -> Any:  # type: ignore[override]
        return _Engine()


class _Summary:
    def __init__(self, name: str) -> None:
        self.name = name

    def metadata(self) -> dict[str, Any]:
        return {"source": self.name}

    def result(self) -> dict[str, int]:
        return {"total": 1}


def _run(
    monkeypatch: pytest.MonkeyPatch, email_errors: list[Exception], *, email_hangs: int = 0
) -> tuple[Any, list[str]]:
    calls: list[str] = []
    hangs = [email_hangs]

    async def email(conn: object, **kwargs: object) -> _Summary:
        calls.append("email")
        if hangs[0]:
            hangs[0] -= 1
            await asyncio.sleep(3600)
        if email_errors:
            raise email_errors.pop(0)
        return _Summary("email")

    async def telegram(conn: object, **kwargs: object) -> _Summary:
        calls.append("telegram")
        return _Summary("telegram")

    monkeypatch.setattr(email_module, "collect_email_outbox_summary", email)
    monkeypatch.setattr(telegram_module, "collect_telegram_outbox_summary", telegram)
    job = defs.resolve_job_def("pinvi_outbox_watch_job")
    result = job.execute_in_process(
        resources={"db": FakeDb(dsn="postgresql+asyncpg://unused/unused")},
        raise_on_error=False,
    )
    return result, calls


def test_one_run_materializes_both_outbox_watches_in_process(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    job = defs.resolve_job_def("pinvi_outbox_watch_job")
    assert job.executor_def is SINGLE_PROCESS_EXECUTOR
    result, calls = _run(monkeypatch, [])
    assert result.success
    assert sorted(calls) == ["email", "telegram"]
    keys = {
        event.asset_key.to_user_string()
        for event in result.all_events
        if event.event_type == DagsterEventType.ASSET_MATERIALIZATION
    }
    assert keys == {"pinvi_email_outbox", "pinvi_telegram_system_outbox"}


def test_retry_waits_inside_the_op_and_other_watch_still_runs(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    waits: list[float] = []
    monkeypatch.setattr(retry, "WATCH_RETRY_BASE_SECONDS", 7)
    # `retry_in_op`은 대기할 때 `time.sleep`을 그때 찾는다.
    monkeypatch.setattr(time, "sleep", waits.append)
    result, calls = _run(monkeypatch, [ConnectionError("db blip")])
    assert result.success
    assert calls.count("email") == 2 and calls.count("telegram") == 1
    assert waits == [7.0]
    retries = [e for e in result.all_events if e.event_type == DagsterEventType.STEP_UP_FOR_RETRY]
    # executor 대기(op 밖 sleep)는 in-process에서 종료 요청을 막는다 — 0초여야 한다.
    assert [e.event_specific_data.seconds_to_wait for e in retries] == [0]


def test_exhausted_retries_fail_the_run_but_not_the_other_watch(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(retry, "WATCH_RETRY_BASE_SECONDS", 0)
    errors: list[Exception] = [ConnectionError("down")] * (retry.WATCH_MAX_RETRIES + 1)
    result, calls = _run(monkeypatch, list(errors))
    assert not result.success
    assert calls.count("email") == retry.WATCH_MAX_RETRIES + 1
    assert calls.count("telegram") == 1


def test_hung_check_times_out_so_the_other_watch_still_runs(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # 한 점검이 멈춰도 시도마다 상한에서 끊기고 재시도 뒤 다른 점검이 돈다.
    monkeypatch.setattr(retry, "WATCH_CHECK_TIMEOUT_SECONDS", 0.05)
    monkeypatch.setattr(retry, "WATCH_RETRY_BASE_SECONDS", 0)
    result, calls = _run(monkeypatch, [], email_hangs=1)
    assert result.success
    assert calls.count("email") == 2 and calls.count("telegram") == 1


def test_worst_case_fits_in_the_schedule_period() -> None:
    attempts = retry.WATCH_MAX_RETRIES + 1
    waits = sum(retry.WATCH_RETRY_BASE_SECONDS * 2**n for n in range(retry.WATCH_MAX_RETRIES))
    assert attempts * retry.WATCH_CHECK_TIMEOUT_SECONDS + waits < 15 * 60
