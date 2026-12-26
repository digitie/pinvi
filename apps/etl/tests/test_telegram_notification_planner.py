from __future__ import annotations

import time
from collections.abc import Callable
from typing import Any

import httpx
import pytest
from dagster import DagsterEventType, build_asset_context

from pinvi.etl.assets.pinvi_telegram_notification_planner import (
    CONNECT_RETRY_DELAYS_SECONDS,
    pinvi_telegram_notification_planner,
)
from pinvi.etl.definitions import defs
from pinvi.etl.resources import PinviNotificationPlannerResource


def test_missing_planner_configuration_is_noop() -> None:
    with build_asset_context() as context:
        assert pinvi_telegram_notification_planner(context, PinviNotificationPlannerResource()) == {
            "enqueued": 0
        }


@pytest.mark.parametrize(
    "status,body",
    [
        (200, {"data": {"users": 2, "enqueued": 3, "failed": 1}}),
        (503, {"detail": "private provider error"}),
        (200, {"data": {"users": True, "enqueued": -1}}),
    ],
)
def test_planner_calls_narrow_boundary_and_keeps_error_body_private(
    monkeypatch: pytest.MonkeyPatch, status: int, body: dict
) -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(status, json=body)

    monkeypatch.setattr(
        PinviNotificationPlannerResource,
        "create_client",
        lambda self: httpx.AsyncClient(
            base_url="http://owned.test", transport=httpx.MockTransport(handler)
        ),
    )
    resource = PinviNotificationPlannerResource(planner_key="owned-planner-test-key")
    with build_asset_context() as context:
        if status == 200 and body["data"]["enqueued"] == 3:
            assert pinvi_telegram_notification_planner(context, resource) == {
                "users": 2,
                "enqueued": 3,
                "failed": 1,
            }
        else:
            with pytest.raises(RuntimeError) as error:
                pinvi_telegram_notification_planner(context, resource)
            assert "private" not in str(error.value) and "owned-planner-test-key" not in str(
                error.value
            )
    assert seen[0].method == "POST" and seen[0].url.path == "/internal/telegram/plan"
    assert seen[0].headers["X-Pinvi-Notification-Planner-Key"] == "owned-planner-test-key"
    assert seen[0].headers["X-Pinvi-Service-Token"] == "owned-planner-test-key"


@pytest.mark.parametrize(
    "data,expected",
    [
        (
            {"users": 0, "enqueued": 0, "failed": 0, "skipped": 1},
            {"users": 0, "enqueued": 0, "failed": 0, "skipped": 1},
        ),
        (
            {"users": 5, "enqueued": 2, "failed": 0, "processed": 3, "deferred": 2},
            {"users": 5, "enqueued": 2, "failed": 0, "processed": 3, "deferred": 2},
        ),
        ({"users": 1, "enqueued": 0, "skipped": -1}, None),
        ({"users": 1, "enqueued": 0, "deferred": True}, None),
    ],
)
def test_planner_reports_single_flight_and_budget_counts(
    monkeypatch: pytest.MonkeyPatch, data: dict, expected: dict | None
) -> None:
    monkeypatch.setattr(
        PinviNotificationPlannerResource,
        "create_client",
        lambda self: httpx.AsyncClient(
            base_url="http://owned.test",
            transport=httpx.MockTransport(lambda request: httpx.Response(200, json={"data": data})),
        ),
    )
    resource = PinviNotificationPlannerResource(planner_key="owned-planner-test-key")
    with build_asset_context() as context:
        if expected is None:
            with pytest.raises(RuntimeError):
                pinvi_telegram_notification_planner(context, resource)
        else:
            assert pinvi_telegram_notification_planner(context, resource) == expected


def _run_job(
    monkeypatch: pytest.MonkeyPatch, handler: Callable[[httpx.Request], httpx.Response]
) -> tuple[Any, list[float]]:
    monkeypatch.setattr(
        PinviNotificationPlannerResource,
        "create_client",
        lambda self: httpx.AsyncClient(
            base_url="http://owned.test", transport=httpx.MockTransport(handler)
        ),
    )
    waits: list[float] = []
    # `retry_in_op`은 대기할 때 `time.sleep`을 그때 찾는다.
    monkeypatch.setattr(time, "sleep", waits.append)
    result = defs.resolve_job_def("pinvi_telegram_notification_planner_job").execute_in_process(
        resources={
            "notification_planner": PinviNotificationPlannerResource(
                planner_key="owned-planner-test-key"
            )
        },
        raise_on_error=False,
    )
    return result, waits


def test_api_restart_is_waited_out_inside_the_run(monkeypatch: pytest.MonkeyPatch) -> None:
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        if len(calls) <= 2:
            raise httpx.ConnectError("connection refused", request=request)
        return httpx.Response(200, json={"data": {"users": 1, "enqueued": 1}})

    result, waits = _run_job(monkeypatch, handler)
    assert result.success
    assert len(calls) == 3
    assert waits == list(CONNECT_RETRY_DELAYS_SECONDS[:2])
    retries = [e for e in result.all_events if e.event_type == DagsterEventType.STEP_UP_FOR_RETRY]
    assert [e.event_specific_data.seconds_to_wait for e in retries] == [0, 0]


def test_api_that_stays_down_fails_before_the_next_tick(monkeypatch: pytest.MonkeyPatch) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=request)

    result, waits = _run_job(monkeypatch, handler)
    assert not result.success
    assert waits == list(CONNECT_RETRY_DELAYS_SECONDS)
    # 재구축으로 API가 멈추는 시간(2~3분)보다 길고 다음 tick(5분)보다 짧다.
    assert 180 < sum(waits) < 300


@pytest.mark.parametrize("failure", ["read_timeout", "connect_timeout", "http_503"])
def test_other_failures_are_not_repeated(monkeypatch: pytest.MonkeyPatch, failure: str) -> None:
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.path)
        if failure == "read_timeout":
            raise httpx.ReadTimeout("slow", request=request)
        if failure == "connect_timeout":
            raise httpx.ConnectTimeout("slow", request=request)
        return httpx.Response(503)

    result, waits = _run_job(monkeypatch, handler)
    assert not result.success
    assert len(calls) == 1 and waits == []
