"""ETL 아웃바운드 호출 기록(common `ops.calllog`) — 켜짐 조건·범위·상관 키·transport 래핑."""

from __future__ import annotations

import asyncio
import re
from pathlib import Path
from typing import Any

import httpx
import pytest
from kortravelcommon.ops.context import run_id_var, step_key_var

from pinvi.etl import ops_calllog
from pinvi.etl.resources import (
    KasiResource,
    KorTravelWeatherResource,
    PinviNotificationPlannerResource,
)

_ENVS = (ops_calllog.ENABLED_ENV, ops_calllog.DSN_ENV, "PINVI_ENVIRONMENT")


@pytest.fixture(autouse=True)
def _clean_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in _ENVS:
        monkeypatch.delenv(name, raising=False)


@pytest.mark.parametrize(
    ("env", "expected"),
    [
        ({}, False),
        ({"PINVI_ENVIRONMENT": "production"}, False),  # DSN 없으면 꺼짐
        ({"PINVI_DATABASE_URL": "postgresql+asyncpg://x/y"}, False),
        (
            {"PINVI_DATABASE_URL": "postgresql+asyncpg://x/y", "PINVI_ENVIRONMENT": "production"},
            True,
        ),
        ({"PINVI_DATABASE_URL": "postgresql+asyncpg://x/y", "PINVI_ENVIRONMENT": "smoke"}, True),
        (
            {"PINVI_DATABASE_URL": "postgresql+asyncpg://x/y", "PINVI_ENVIRONMENT": "development"},
            False,
        ),
        (
            {
                "PINVI_DATABASE_URL": "postgresql+asyncpg://x/y",
                "PINVI_ENVIRONMENT": "production",
                "PINVI_ETL_CALL_LOG_ENABLED": "false",
            },
            False,
        ),
        (
            {"PINVI_DATABASE_URL": "postgresql+asyncpg://x/y", "PINVI_ETL_CALL_LOG_ENABLED": "1"},
            True,
        ),
    ],
)
def test_enabled_conditions(
    env: dict[str, str], expected: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    for name, value in env.items():
        monkeypatch.setenv(name, value)
    assert ops_calllog.call_log_enabled() is expected


def test_outside_scope_resources_keep_default_transport() -> None:
    assert ops_calllog.call_log_transport("x") is None
    assert KasiResource(service_key="k").create_call_log_session() is None
    client = KorTravelWeatherResource(base_url="http://weather.invalid").create_client()
    assert not isinstance(client._transport, ops_calllog.AsyncCallLogTransport)


class _Step:
    key = "pinvi_kasi_special_days"


class _StepContext:
    step = _Step()


class _Context:
    run_id = "11111111-2222-3333-4444-555555555555"

    def get_step_execution_context(self) -> _StepContext:
        return _StepContext()


class _FakeEngine:
    disposed = False

    async def dispose(self) -> None:
        self.disposed = True


def test_scope_records_calls_with_run_correlation(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(ops_calllog.DSN_ENV, "postgresql+asyncpg://x/y")
    monkeypatch.setenv(ops_calllog.ENABLED_ENV, "true")
    engine = _FakeEngine()
    written: list[dict[str, Any]] = []

    def writer(_engine: Any, _cfg: Any) -> Any:
        async def write(records: list[dict[str, Any]]) -> None:
            written.extend(records)

        return write

    monkeypatch.setattr(ops_calllog, "_create_engine", lambda: engine)
    monkeypatch.setattr(ops_calllog, "call_log_writer", writer)

    def handle(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"ok": True})

    async def run() -> None:
        async with ops_calllog.call_log_scope(_Context()):
            assert run_id_var.get() == _Context.run_id
            assert step_key_var.get() == "pinvi_kasi_special_days"
            transport = ops_calllog.call_log_transport(
                ops_calllog.KASI_CALL_TARGET, inner=httpx.MockTransport(handle)
            )
            assert transport is not None
            async with httpx.AsyncClient(transport=transport) as client:
                response = await client.get(
                    "https://apis.data.go.kr/B090041/x/getRestDeInfo?serviceKey=SECRETKEY&solYear=2026"
                )
                assert response.status_code == 200
        assert run_id_var.get() is None
        assert ops_calllog.call_log_transport("x") is None

    asyncio.run(run())
    assert engine.disposed
    (record,) = written
    assert record["target"] == "kasi"
    assert record["run_id"] == _Context.run_id
    assert record["step_key"] == "pinvi_kasi_special_days"
    assert record["status"] == 200
    assert "SECRETKEY" not in record["url"]


def test_scope_records_transport_failure_and_does_not_swallow_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv(ops_calllog.DSN_ENV, "postgresql+asyncpg://x/y")
    monkeypatch.setenv(ops_calllog.ENABLED_ENV, "true")
    written: list[dict[str, Any]] = []

    def writer(_engine: Any, _cfg: Any) -> Any:
        async def write(records: list[dict[str, Any]]) -> None:
            written.extend(records)

        return write

    monkeypatch.setattr(ops_calllog, "_create_engine", _FakeEngine)
    monkeypatch.setattr(ops_calllog, "call_log_writer", writer)

    def boom(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down", request=request)

    async def run() -> None:
        async with ops_calllog.call_log_scope(_Context()):
            transport = ops_calllog.call_log_transport(
                ops_calllog.WEATHER_CALL_TARGET, inner=httpx.MockTransport(boom)
            )
            assert transport is not None
            async with httpx.AsyncClient(transport=transport) as client:
                await client.get("http://weather.invalid/v1/x")

    with pytest.raises(httpx.ConnectError):
        asyncio.run(run())
    (record,) = written
    assert record["target"] == "kor_travel_weather"
    assert record["status"] is None
    assert record["error_class"].endswith("ConnectError")


def test_scope_resources_wrap_inside_scope(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(ops_calllog.DSN_ENV, "postgresql+asyncpg://x/y")
    monkeypatch.setenv(ops_calllog.ENABLED_ENV, "true")
    monkeypatch.setattr(ops_calllog, "_create_engine", _FakeEngine)

    async def run() -> None:
        async with ops_calllog.call_log_scope(_Context()):
            session = KasiResource(service_key="k").create_call_log_session()
            assert session is not None
            weather = KorTravelWeatherResource(base_url="http://w.invalid").create_client()
            planner = PinviNotificationPlannerResource().create_client()
            for client in (session, weather, planner):
                assert isinstance(client._transport, ops_calllog.AsyncCallLogTransport)
                await client.aclose()

    asyncio.run(run())


def test_namespace_matches_api_migration() -> None:
    # API `app.core.ops_console`와 같은 원장·스키마여야 같은 표에 쓴다.
    root = Path(__file__).resolve().parents[2]
    source = (root / "api" / "app" / "core" / "ops_console.py").read_text(encoding="utf-8")
    assert f'SCHEMA = "{ops_calllog.SCHEMA}"' in source
    match = re.search(r"NAMESPACE_KEY = (\d+)", source)
    assert match is not None and int(match.group(1)) == ops_calllog.NAMESPACE_KEY
