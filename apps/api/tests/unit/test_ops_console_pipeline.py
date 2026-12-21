"""공용 운영 콘솔 파이프라인 단위 시험 — 서명 매핑·경보 판정·allowed_actions·GraphQL scope·레지스트리·동작 입력 검사."""

from __future__ import annotations

import importlib.util
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, Mock, call

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from kortravelcommon.ops.action_handler import ActionAccess
from kortravelcommon.ops.cursor import CursorCodec
from kortravelcommon.ops.dagster_bridge import BridgeRun, DagsterUnavailable, DeferBridgeRun
from kortravelcommon.ops.live import Principal
from kortravelcommon.ops.models import OpsActionRequest, OpsActionTarget, OpsAllowedAction
from pydantic import SecretStr

from app.api.v1.admin import ops
from app.core.config import settings
from app.core.ops_console import SCHEMA
from app.services import ops_console_actions as actions
from app.services import ops_console_bridge, ops_dagster, ops_failures
from app.services import ops_console_pipeline as pipe

LOCATION = settings.pinvi_dagster_location_name
WRAPPED_ERROR = {
    "className": "DagsterExecutionStepExecutionError",
    "message": "Error occurred while executing op",
    "stack": [],
    "cause": {
        "className": "httpx.ReadTimeout",
        "message": "timed out https://api.example.test/x?serviceKey=abc123",
        "stack": [
            'File "/app/pinvi/etl/assets/outbox.py", line 12, in watch\n',
            'File "/usr/lib/python3/site-packages/httpx/_client.py", line 9, in send\n',
        ],
        "cause": None,
    },
}


def _step_failure(step_key: str, error: dict[str, Any] | None = None) -> dict[str, Any]:
    return {
        "__typename": "ExecutionStepFailureEvent",
        "runId": "mine",
        "message": "step failed",
        "timestamp": "1765500000000",
        "level": "ERROR",
        "stepKey": step_key,
        "eventType": "STEP_FAILURE",
        "error": error or WRAPPED_ERROR,
    }


# 서명 ---------------------------------------------------------------------------------
def test_signature_unwraps_dagster_wrapper_and_normalizes_step_key() -> None:
    facts = ops_failures.failure_facts(
        "FAILURE", {"dagster/failure_reason": "STEP_FAILURE"}, [_step_failure("fetch[3].load_7")]
    )
    signature, components = ops_failures.compute_signature(LOCATION, "outbox_job", "FAILURE", facts)
    assert components.root_error_class == "httpx.ReadTimeout"
    assert components.step_key_normalized == "fetch.load"
    assert components.app_frame == "pinvi.etl.assets.outbox:watch"
    assert signature.startswith("v1:") and len(signature) == 15
    # 같은 원인(다른 mapping index·다른 message)은 같은 서명
    other = dict(WRAPPED_ERROR, cause=dict(WRAPPED_ERROR["cause"], message="other 42"))  # type: ignore[arg-type]
    facts2 = ops_failures.failure_facts(
        "FAILURE",
        {"dagster/failure_reason": "STEP_FAILURE"},
        [_step_failure("fetch[9].load_7", other)],
    )
    assert ops_failures.compute_signature(LOCATION, "outbox_job", "FAILURE", facts2)[0] == signature
    # 다른 job은 다른 서명
    assert ops_failures.compute_signature(LOCATION, "other_job", "FAILURE", facts)[0] != signature


def test_sample_message_is_redacted_single_line() -> None:
    facts = ops_failures.failure_facts("FAILURE", {}, [_step_failure("fetch")])
    assert facts.reason == "STEP_FAILURE"
    assert facts.message is not None and "abc123" not in facts.message


def test_infra_and_cancel_signatures() -> None:
    infra = ops_failures.failure_facts("FAILURE", {"dagster/failure_reason": "START_TIMEOUT"}, [])
    assert (
        ops_failures.compute_signature(LOCATION, "j", "FAILURE", infra)[0] == "infra:START_TIMEOUT"
    )
    manual = ops_failures.failure_facts("CANCELED", {}, [])
    sig = ops_failures.compute_signature(LOCATION, "j", "CANCELED", manual)[0]
    assert sig == f"CANCELED:manual:{LOCATION}:j" and ops_failures.is_manual_cancel(sig)
    timed_out = ops_failures.failure_facts(
        "CANCELED", {}, [{"__typename": "EngineEvent", "message": "Run exceeded maximum runtime"}]
    )
    assert ops_failures.compute_signature(LOCATION, "j", "CANCELED", timed_out)[0] == (
        f"CANCELED:max_runtime:{LOCATION}:j"
    )


def test_trigger_and_attempt_from_tags() -> None:
    assert ops_failures.trigger_of({"dagster/schedule_name": "s"}, None) == ("schedule", "s")
    assert ops_failures.trigger_of({"dagster/sensor_name": "x"}, None) == ("sensor", "x")
    assert ops_failures.trigger_of({"dagster/backfill": "b1"}, None) == ("backfill", "b1")
    assert ops_failures.trigger_of({}, "parent")[0] == "reexecution"
    assert ops_failures.trigger_of({}, None) == ("manual", None)
    assert ops_failures.attempt_of({"dagster/retry_number": "2"}) == 3
    assert ops_failures.attempt_of({}) == 1


# 경보 판정 -----------------------------------------------------------------------------
def _prior(state: str = "open", mute_until: datetime | None = None) -> dict[str, Any]:
    return {"state": state, "mute_until": mute_until}


def test_alert_decision_matrix(monkeypatch: pytest.MonkeyPatch) -> None:
    now = datetime.now(UTC)
    sig = "v1:abcdefabcdef"
    monkeypatch.setattr(settings, "kt_ops_telegram_bot_token", None)
    assert ops_failures.alert_decision(None, None, now, sig) == "disabled"
    monkeypatch.setattr(settings, "kt_ops_telegram_bot_token", SecretStr("1:x"))
    monkeypatch.setattr(settings, "kt_ops_telegram_chat_id", SecretStr("-1"))
    assert ops_failures.alert_decision(None, None, now, sig) == "pending"  # 새 서명
    assert ops_failures.alert_decision(_prior("resolved"), now, now, sig) == "pending"  # 재발
    recent = now - timedelta(minutes=10)
    assert ops_failures.alert_decision(_prior(), recent, now, sig) is None  # 1시간 묶음
    assert ops_failures.alert_decision(_prior(), now - timedelta(hours=2), now, sig) == "pending"
    assert ops_failures.alert_decision(_prior("acked"), None, now, sig) == "suppressed"
    muted = _prior(mute_until=now + timedelta(hours=1))
    assert ops_failures.alert_decision(muted, None, now, sig) == "suppressed"
    ended = _prior(mute_until=now - timedelta(minutes=1))
    assert ops_failures.alert_decision(ended, recent - timedelta(hours=1), now, sig) == "pending"
    assert ops_failures.alert_decision(None, None, now, "CANCELED:manual:x:y") is None


def test_alert_text_first_line_has_app_job_signature() -> None:
    alert = ops_failures.PendingAlert("v1:abc", "run-1", f"{LOCATION}:j", "STEP_FAILURE", "s", "E")
    assert ops_failures.alert_text(alert).splitlines()[0] == f"[pinvi] {LOCATION}:j · v1:abc"


def test_view_state_muted_until_expiry() -> None:
    now = datetime.now(UTC)
    assert ops_failures.view_state("open", now + timedelta(hours=1), now) == "muted"
    assert ops_failures.view_state("open", now - timedelta(hours=1), now) == "open"
    assert ops_failures.view_state("resolved", now + timedelta(hours=1), now) == "resolved"


# allowed_actions ----------------------------------------------------------------------
def _by_action(items: list[OpsAllowedAction]) -> dict[str, OpsAllowedAction]:
    return {a.action: a for a in items}


ADMIN = frozenset({"admin"})
OPERATOR = frozenset({"operator"})


def _caller(roles: frozenset[str]) -> ActionAccess:
    return actions.access("owner", frozenset({"ops:read"}), roles)


def _run(status: str, can_terminate: bool) -> dict[str, Any]:
    return {
        "runId": "5f0c1a2b-0000",
        "status": status,
        "canTerminate": can_terminate,
        "mode": "default",
        "solidSelection": None,
        "stepKeysToExecute": None,
        "assetSelectionCount": 0,
        "assetCheckSelectionCount": 0,
    }


@pytest.mark.parametrize(
    ("status", "can_terminate", "roles", "cancel", "force", "reexec"),
    [
        # common `run_allowed_actions`(dev10): 정상 취소 = 대기·실행 중 + canTerminate,
        # 강제 종료 = 끝나지 않은 모든 run, 재실행 = 앱 상태 없는 실패 run.
        ("STARTED", True, ADMIN, None, None, "NOT_FAILED"),
        ("STARTED", False, ADMIN, "NOT_TERMINABLE", None, "NOT_FAILED"),
        ("CANCELING", True, ADMIN, "NOT_TERMINABLE", None, "NOT_FAILED"),
        ("CANCELING", True, OPERATOR, "NOT_TERMINABLE", "hidden", "NOT_FAILED"),
        ("FAILURE", False, OPERATOR, "NOT_RUNNING", "hidden", None),
        ("SUCCESS", False, ADMIN, "NOT_RUNNING", "NOT_RUNNING", "NOT_FAILED"),
        ("STARTED", True, frozenset({"user"}), "hidden", "hidden", "hidden"),
    ],
)
def test_run_allowed_actions_matrix(
    status: str,
    can_terminate: bool,
    roles: frozenset[str],
    cancel: str | None,
    force: str | None,
    reexec: str | None,
) -> None:
    got = _by_action(
        pipe.run_allowed_actions(
            _run(status, can_terminate), replacement=False, caller=_caller(roles)
        )
    )
    for name, reason, tier in (
        ("run.cancel", cancel, 2),
        ("run.force_terminate", force, 3),
        ("run.reexecute", reexec, 1),
    ):
        if reason == "hidden":
            assert name not in got
        else:
            assert got[name].disabled_reason == reason and got[name].tier == tier
    if "run.force_terminate" in got:
        assert got["run.force_terminate"].confirm_phrase == "5f0c1a2b"
    assert not any(a.dry_run for a in got.values())  # PinVi UI가 ui 0.2.11 전 — dry_run 항목 없음


def test_reexecute_reasons_app_state_and_replacement() -> None:
    def reexec(*, has_app_state: bool = False, replacement: bool = False) -> str | None:
        run = _run("FAILURE", False)
        if has_app_state:
            run["assetSelectionCount"] = 1
        items = pipe.run_allowed_actions(run, replacement=replacement, caller=_caller(ADMIN))
        return _by_action(items)["run.reexecute"].disabled_reason

    assert reexec() is None
    assert reexec(has_app_state=True) == "APP_STATE"
    assert reexec(replacement=True) == "ALREADY_REEXECUTED"


def test_instigator_and_failure_allowed_actions() -> None:
    running = _by_action(
        pipe.instigator_allowed_actions("schedule", "RUNNING", caller=_caller(OPERATOR))
    )
    assert running["schedule.start"].disabled_reason == "ALREADY_RUNNING"
    assert running["schedule.stop"].disabled_reason is None
    stopped = _by_action(
        pipe.instigator_allowed_actions("sensor", "STOPPED", caller=_caller(OPERATOR))
    )
    assert stopped["sensor.start"].disabled_reason is None
    assert stopped["sensor.stop"].disabled_reason == "ALREADY_STOPPED"
    acked = _by_action(ops_failures.failure_allowed_actions("acked", caller=_caller(ADMIN)))
    assert acked["failure.ack"].disabled_reason == "ALREADY_ACKED"
    assert acked["failure.unmute"].disabled_reason == "NOT_MUTED"
    assert acked["failure.mute"].tier == 2 and acked["failure.mute"].disabled_reason is None
    both = _by_action(
        ops_failures.failure_allowed_actions("muted", caller=_caller(ADMIN), acked=True)
    )
    assert both["failure.ack"].disabled_reason == "ALREADY_ACKED"
    assert both["failure.unmute"].disabled_reason is None
    muted = _by_action(ops_failures.failure_allowed_actions("muted", caller=_caller(ADMIN)))
    assert muted["failure.unmute"].disabled_reason is None


def test_stall_summary_uses_max_runtime_tag_or_default() -> None:
    now = datetime.now(UTC)
    started = now - timedelta(seconds=700)
    summary = pipe.stall_summary("STARTED", {}, started, now)
    assert summary is not None and summary.suspected and summary.basis == "default_threshold"
    tagged = pipe.stall_summary("STARTED", {"dagster/max_runtime": "3600"}, started, now)
    assert tagged is not None and not tagged.suspected and tagged.threshold_ms == 3_600_000
    assert pipe.stall_summary("SUCCESS", {}, started, now) is None


# GraphQL 레지스트리·scope ---------------------------------------------------------------
def test_registry_rejects_unknown_operation() -> None:
    with pytest.raises(ValueError, match="등록되지 않은"):
        ops_dagster.prepare("KtOpsDropEverything", {})
    with pytest.raises(ValueError):
        ops_dagster.prepare("query { runsOrError { __typename } }", {})


def test_scope_injection_overrides_caller_location() -> None:
    _, variables = ops_dagster.prepare(
        "KtOpsRuns",
        {
            "filter": {
                "tags": [
                    {"key": "dagster/code_location", "value": "kor_travel_map"},
                    {"key": "kortravel/action_id", "value": "a"},
                ]
            },
            "limit": 5,
        },
    )
    tags = variables["filter"]["tags"]
    assert {"key": "dagster/code_location", "value": LOCATION} in tags
    assert {"key": "dagster/code_location", "value": "kor_travel_map"} not in tags
    assert {"key": "kortravel/action_id", "value": "a"} in tags
    _, loc = ops_dagster.prepare(
        "KtOpsLocation", {"repositorySelector": {"repositoryLocationName": "evil"}}
    )
    assert loc["repositorySelector"]["repositoryLocationName"] == LOCATION
    assert loc["location"] == LOCATION
    _, sched = ops_dagster.prepare(
        "KtOpsStartSchedule",
        {"scheduleSelector": {"scheduleName": "s", "repositoryLocationName": "evil"}},
    )
    assert sched["scheduleSelector"] == {
        "repositoryLocationName": LOCATION,
        "repositoryName": "__repository__",
        "scheduleName": "s",
    }


def _node(run_id: str, repository: str = "__repository__") -> dict[str, Any]:
    return {
        "__typename": "Run",
        "runId": run_id,
        "jobName": "pinvi_job",
        "status": "FAILURE",
        "repositoryOrigin": {"repositoryLocationName": LOCATION, "repositoryName": repository},
    }


async def test_mixed_runs_filter_before_join_and_keep_raw_cursor(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    mine = _node("mine")
    other = _node("other")
    other["repositoryOrigin"]["repositoryLocationName"] = "kor_travel_map"
    foreign = _node("foreign", "other")
    rows = [mine, other, foreign, _node("next")]
    data = {"runsOrError": {"__typename": "Runs", "results": rows}}
    assert pipe._runs(data) == [mine, rows[-1]]
    assert not ops_dagster.run_in_scope({})
    assert not ops_dagster.run_in_scope(_node(""))
    codec = Mock()
    codec.encode.return_value = "signed"
    signatures = AsyncMock(return_value={})
    monkeypatch.setattr(pipe, "dagster", AsyncMock(return_value=data))
    monkeypatch.setattr(pipe, "_live", AsyncMock(return_value=("cursor", "ledger")))
    monkeypatch.setattr(pipe, "_summary_signatures", signatures)
    monkeypatch.setattr(pipe, "cursor_codec", lambda: codec)
    result = await pipe.list_runs(
        job_key=None,
        status=None,
        signature=None,
        started_from=None,
        started_to=None,
        page_size=3,
        cursor=None,
    )
    assert [item.run_id for item in result.data] == ["mine"]
    signatures.assert_awaited_once_with(["mine"])
    assert result.next_cursor == "signed"
    assert codec.encode.call_args.kwargs["key"] == "foreign"


async def _events() -> Any:
    return await pipe.run_events(
        "mine", min_level=None, step_key=None, errors_only=False, page_size=10, cursor=None
    )


@pytest.mark.parametrize("node", [_node("mine", "other"), _node("swapped"), _node("")])
async def test_unowned_detail_stops_followup_reads_and_actions(
    monkeypatch: pytest.MonkeyPatch, node: dict[str, Any]
) -> None:
    graphql = AsyncMock()
    graphql.execute.return_value = {"runOrError": node}
    monkeypatch.setattr(pipe, "dagster", graphql.execute)
    monkeypatch.setattr(pipe, "_live", AsyncMock(return_value=("cursor", "ledger")))
    mutate = AsyncMock()
    monkeypatch.setattr(actions, "_mutate", mutate)
    with pytest.raises(pipe.NotFound):
        await pipe.run_detail("mine", caller=_caller(ADMIN), include_text=True)
    with pytest.raises(pipe.NotFound):
        await _events()
    with pytest.raises(pipe.NotFound):
        await pipe.run_stall("mine")
    ctx = actions._Ctx("owner", "key", None, "run.cancel", "mine", None)
    with pytest.raises(pipe.NotFound):
        await actions._terminate(ctx, force=False)
    ctx.action = "run.reexecute"
    with pytest.raises(pipe.NotFound):
        await actions._reexecute_locked(ctx)
    assert await ops_failures.fetch_run(graphql, "mine") is None
    assert graphql.execute.await_args_list == [call("KtOpsRunDetail", {"runId": "mine"})] * 6
    mutate.assert_not_awaited()


def _page(cursor: str, *events: dict[str, Any], more: bool = True) -> dict[str, Any]:
    return {
        "logsForRun": {
            "__typename": "EventConnection",
            "events": list(events),
            "hasMore": more,
            "cursor": cursor,
        }
    }


async def test_filtered_event_pages_keep_position_and_signed_scope(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    codec = CursorCodec({"test": b"x" * 32}, "test")
    monkeypatch.setattr(pipe, "cursor_codec", lambda: codec)
    detail = {"runOrError": _node("mine")}
    low = dict(_step_failure("a"), level="DEBUG")
    failed = dict(_step_failure("b"), level="INFO")
    excluded = _step_failure("other")
    read = AsyncMock(
        side_effect=[
            detail,
            *[_page(str(i), low, excluded) for i in range(5)],
            detail,
            _page("5", low),
            _page("5", excluded, failed, failed, more=False),
        ]
    )
    monkeypatch.setattr(pipe, "dagster", read)

    async def query(
        cursor: str | None, run: str = "mine", steps: tuple[str, ...] = ("a", "b")
    ) -> Any:
        return await pipe.run_events(
            run,
            min_level="INFO",
            step_key=steps,
            errors_only=True,
            page_size=3,
            cursor=cursor,
        )

    first = await query(None, steps=("b", "a", "b"))
    assert not first.data and first.next_cursor and first.next_cursor != "4"
    assert read.await_count == 6
    with pytest.raises(pipe.BadQuery):
        await query(first.next_cursor, run="other")
    with pytest.raises(pipe.BadQuery):
        await query(first.next_cursor, steps=("b",))
    assert read.await_count == 6
    last = await query(first.next_cursor)
    assert last.next_cursor is None
    assert [item.log_id for item in last.data] == [f"mine:{pipe._digest('5')}:{i}" for i in (1, 2)]
    assert [
        c.args[1]["afterCursor"] for c in read.await_args_list if c.args[0] == "KtOpsRunLogs"
    ] == [None, "0", "1", "2", "3", "4", "5"]


@pytest.mark.parametrize("positions", [("A", "A"), ("A", "B", "A")])
async def test_event_cursor_cycle_stops_immediately(
    monkeypatch: pytest.MonkeyPatch, positions: tuple[str, ...]
) -> None:
    read = AsyncMock(side_effect=[{"runOrError": _node("mine")}, *map(_page, positions)])
    monkeypatch.setattr(pipe, "dagster", read)
    with pytest.raises(pipe.SourceDown, match="RUN_EVENTS_CURSOR_UNAVAILABLE"):
        await _events()
    assert read.await_count == len(positions) + 1


async def test_event_cursor_limit_applies_after_signing(monkeypatch: pytest.MonkeyPatch) -> None:
    codec = CursorCodec({"test": b"x" * 32}, "test")
    position = "a" * 1500
    assert len(codec.encode(kind="dagster.events", fingerprint="0" * 16, key=position)) > 2048
    monkeypatch.setattr(pipe, "cursor_codec", lambda: codec)
    read = AsyncMock(
        side_effect=[{"runOrError": _node("mine")}, _page(position, _step_failure("a"))]
    )
    monkeypatch.setattr(pipe, "dagster", read)
    with pytest.raises(pipe.SourceDown, match="RUN_EVENTS_CURSOR_UNAVAILABLE"):
        await _events()
    assert read.await_count == 2


@pytest.mark.parametrize("bad", [{}, {"runId": "foreign"}, {"runId": None}, None])
async def test_event_page_must_match_detail(monkeypatch: pytest.MonkeyPatch, bad: object) -> None:
    page = _page("bad", _step_failure("valid"))
    page["logsForRun"]["events"].append(bad)
    graphql = AsyncMock()
    graphql.execute.side_effect = [{"runOrError": _node("mine")}, page]
    monkeypatch.setattr(pipe, "dagster", graphql.execute)
    with pytest.raises(pipe.SourceDown, match="RUN_EVENTS_INVALID"):
        await _events()

    # 두 번째 페이지의 불일치도 첫 페이지의 결과를 무효화한다.
    first = _page("first", _step_failure("first"))
    graphql.execute.side_effect = [first, page]
    with pytest.raises(DeferBridgeRun):
        await ops_failures.fetch_failure_events(graphql, "mine")
    graphql.execute.side_effect = [first, page]
    bridge = ops_console_bridge.build_bridge(graphql)
    with pytest.raises(DeferBridgeRun):
        await bridge._fetch_logs("mine", None)


@pytest.mark.parametrize("status", ["FAILURE", "CANCELED"])
@pytest.mark.parametrize("bad", [{}, {"runId": "foreign"}, {"runId": None}, None])
def test_run_detail_rejects_unverified_second_page(
    monkeypatch: pytest.MonkeyPatch, status: str, bad: object
) -> None:
    app = FastAPI()
    app.include_router(ops.router)
    app.dependency_overrides[ops.ops_user] = lambda: Mock(user_id="reader", roles=[])
    app.dependency_overrides[ops.ops_principal] = lambda: Principal(
        sub="reader", scopes=frozenset({"ops:read", "ops:logs"})
    )
    first = _page("first", _step_failure("private-step"))
    second = _page("last", _step_failure("valid"), more=False)
    if bad is None:
        second = {"logsForRun": None}
    else:
        second["logsForRun"]["events"].append(bad)
    read = AsyncMock(
        side_effect=[{"runOrError": dict(_node("mine"), status=status)}, first, second]
    )
    monkeypatch.setattr(pipe, "_live", AsyncMock(return_value=("cursor", "ledger")))
    monkeypatch.setattr(pipe, "dagster", read)

    with TestClient(app) as client:
        response = client.get("/admin/ops/dagster/runs/mine")
    assert read.await_count == 3
    assert read.await_args.args[1]["afterCursor"] == "first"
    assert response.status_code == 503
    assert response.json()["code"] == "DAGSTER_UNAVAILABLE"
    assert "private-step" not in response.text and "foreign" not in response.text


@pytest.mark.parametrize("operation", ["KtOpsRunEvents", "KtOpsRunLogs"])
def test_bridge_requests_event_run_id(operation: str) -> None:
    document, _ = ops_dagster.prepare(operation, {"runId": "mine"})
    assert "on MessageEvent { runId" in " ".join(document.split())


@pytest.mark.parametrize(
    ("node", "owned"),
    [(_node("mine"), True), (_node("mine", "other"), False), (_node("swapped"), False)],
)
async def test_bridge_checks_stored_run_via_registry(node: dict[str, Any], owned: bool) -> None:
    graphql = AsyncMock()
    graphql.execute.return_value = {"pipelineRunOrError": node}
    bridge = ops_console_bridge.build_bridge(graphql)
    assert await bridge._owns_stored_run("mine", f"{LOCATION}:pinvi_job") is owned
    graphql.execute.assert_awaited_once_with("KtOpsBridgeRunScope", {"runId": "mine"})
    document, variables = ops_dagster.prepare(*graphql.execute.await_args.args)
    assert "repositoryName" in document and variables == {"runId": "mine"}


@pytest.mark.parametrize(
    "node",
    [
        {"__typename": "RunNotFoundError"},
        _node("swapped"),
        _node("mine", "other"),
        dict(_node("mine"), jobName="other"),
        dict(
            _node("mine"),
            repositoryOrigin={
                "repositoryLocationName": "other",
                "repositoryName": "__repository__",
            },
        ),
    ],
)
async def test_bridge_defers_unowned_terminal_detail(node: dict[str, Any]) -> None:
    graphql = AsyncMock()
    graphql.execute.return_value = {"runOrError": node}
    bridge = ops_console_bridge.build_bridge(graphql)
    run = BridgeRun("mine", LOCATION, "pinvi_job", "FAILURE", None, None, None)
    with pytest.raises(DeferBridgeRun):
        await bridge._prepare_finished(run, "final")
    graphql.execute.assert_awaited_once_with("KtOpsRunDetail", {"runId": "mine"})
    assert not bridge._alerts


async def test_bridge_propagates_terminal_service_error() -> None:
    graphql = AsyncMock()
    graphql.execute.return_value = {"runOrError": {"__typename": "PythonError"}}
    bridge = ops_console_bridge.build_bridge(graphql)
    run = BridgeRun("mine", LOCATION, "pinvi_job", "FAILURE", None, None, None)
    with pytest.raises(DagsterUnavailable, match="PythonError"):
        await bridge._prepare_finished(run, "final")


async def test_executor_sends_named_operation_and_maps_errors() -> None:
    seen: list[dict[str, Any]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        seen.append(body)
        if body["operationName"] == "KtOpsRunDetail":
            return httpx.Response(
                200, json={"data": {"runOrError": {"__typename": "RunNotFoundError"}}}
            )
        if body["operationName"] == "KtOpsLocation":
            return httpx.Response(502, text="bad gateway")
        return httpx.Response(200, json={"errors": [{"message": "boom"}]})

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        executor = ops_dagster.PinviDagsterGraphQL(client, "http://dagster.test/")
        data = await executor.execute("KtOpsRunDetail", {"runId": "r1"})
        assert data["runOrError"]["__typename"] == "RunNotFoundError"
        assert seen[0]["operationName"] == "KtOpsRunDetail"
        assert seen[0]["query"] == ops_dagster.OPS_DAGSTER_DOCUMENTS["KtOpsRunDetail"]
        with pytest.raises(DagsterUnavailable, match="HTTP_502"):
            await executor.execute("KtOpsLocation", {})
        with pytest.raises(DagsterUnavailable, match="GRAPHQL_ERROR"):
            await executor.execute("KtOpsRuns", {"filter": {}, "limit": 1})
        with pytest.raises(ValueError):
            await executor.execute("KtOpsNope", {})
        assert len(seen) == 3  # 등록되지 않은 operation은 보내지 않는다


def test_every_registry_document_is_named_after_its_key() -> None:
    for name, document in ops_dagster.OPS_DAGSTER_DOCUMENTS.items():
        assert name.startswith("KtOps")
        assert f"{'mutation' if 'mutation ' in document else 'query'} {name}" in document
    assert set(ops_dagster.REGISTRY) >= set(ops_dagster.OPS_DAGSTER_DOCUMENTS)


# 동작 입력 검사 ---------------------------------------------------------------------------
def _validate(action: str, kind: str, target: str = "5f0c1a2b-9999", **kw: Any) -> Any:
    caller = _caller(kw.pop("roles", ADMIN))
    req = OpsActionRequest(action=action, target=OpsActionTarget(kind=kind, id=target), **kw)
    return actions.validate(caller, req)


@pytest.mark.parametrize(
    ("action", "kind", "kw", "status", "code"),
    [
        ("run.nuke", "run", {}, 422, "UNKNOWN_ACTION"),
        ("run.cancel", "schedule", {"reason": "다섯 글자 이상"}, 422, "TARGET_INVALID"),
        ("run.cancel", "run", {}, 422, "REASON_REQUIRED"),
        ("run.cancel", "run", {"reason": "짧음"}, 422, "REASON_REQUIRED"),
        (
            "run.force_terminate",
            "run",
            {"reason": "멈춘 run 정리", "confirm_text": "nope"},
            422,
            "CONFIRM_TEXT_MISMATCH",
        ),
        (
            "run.force_terminate",
            "run",
            {"reason": "멈춘 run 정리", "confirm_text": "5f0c1a2b", "roles": OPERATOR},
            403,
            "FORBIDDEN",
        ),
        (
            "failure.mute",
            "signature",
            {"reason": "공공 API 점검", "params": {"hours": 169}},
            422,
            "PARAMS_INVALID",
        ),
        (
            "failure.mute",
            "signature",
            {"reason": "공공 API 점검", "params": {"hours": 0}},
            422,
            "PARAMS_INVALID",
        ),
        ("failure.ack", "failure", {"params": {"other": 1}}, 422, "TARGET_INVALID"),
        ("failure.ack", "signature", {"params": {"memo": None, "other": 1}}, 422, "PARAMS_INVALID"),
        (
            "failure.mute",
            "signature",
            {"reason": "공공 API 점검", "params": {"hours": True}},
            422,
            "PARAMS_INVALID",
        ),
        (
            "failure.ack",
            "signature",
            {"roles": frozenset(), "params": {"other": 1}},
            403,
            "FORBIDDEN",
        ),
        ("failure.ack", "signature", {"params": {"memo": "x" * 501}}, 422, "PARAMS_INVALID"),
        ("failure.ack", "signature", {"params": {"other": 1}}, 422, "PARAMS_INVALID"),
        ("schedule.start", "schedule", {"dry_run": True}, 422, "DRY_RUN_UNSUPPORTED"),
        ("run.reexecute", "run", {"roles": frozenset({"user"})}, 403, "FORBIDDEN"),
    ],
)
def test_action_validation_rejections(
    action: str, kind: str, kw: dict[str, Any], status: int, code: str
) -> None:
    with pytest.raises(actions.Rejected) as caught:
        _validate(action, kind, **kw)
    assert (caught.value.status, caught.value.code) == (status, code)


@pytest.mark.parametrize(
    ("action", "params", "execution"),
    [
        ("failure.ack", {}, {}),
        ("failure.ack", {"memo": None}, {}),
        ("failure.ack", {"memo": "가" * 500}, {"memo": "가" * 500}),
        ("failure.mute", {}, {"hours": 24}),
        ("failure.mute", {"hours": 1}, {"hours": 1}),
        ("failure.mute", {"hours": 168}, {"hours": 168}),
    ],
)
def test_failure_alias_preserves_fingerprint(
    action: str, params: dict[str, Any], execution: dict[str, Any]
) -> None:
    req = OpsActionRequest(
        action=action,
        target=OpsActionTarget(kind="signature", id="test"),
        params=params,
        reason="공급자 점검 중",
    )
    before = actions.redacted_body(req)
    assert actions.validate(_caller(OPERATOR), req)[1] == execution
    assert actions.redacted_body(req) == before
    assert req.params == params and req.target.kind == "signature"


def test_action_validation_accepts_and_normalizes_params() -> None:
    tier, params = _validate("failure.mute", "signature", reason="공공 API 점검 중")
    assert tier == 2 and params == {"hours": 24}
    tier, _ = _validate(
        "run.force_terminate", "run", reason="멈춘 run 정리", confirm_text="5f0c1a2b"
    )
    assert tier == 3
    tier, params = _validate("failure.ack", "signature", params={"memo": "확인함"})
    assert tier == 0 and params == {"memo": "확인함"}


# migration 상수 --------------------------------------------------------------------------
def test_migration_0113_matches_app_constants() -> None:
    path = (
        Path(__file__).resolve().parents[2]
        / "alembic"
        / "versions"
        / ("20261212_0113_ops_console_pipeline.py")
    )
    spec = importlib.util.spec_from_file_location("m0113", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.SCHEMA == SCHEMA
    assert module.down_revision == "20261212_0112"
    assert module._CHECK.endswith("OR schema_revision = '20261212_0113')")
    assert module.RETENTION["ops_failure_signature"][1] == "180 days"
    assert {v[1] for k, v in module.RETENTION.items() if k != "ops_failure_signature"} == {
        "90 days"
    }


@pytest.mark.parametrize("collect", [False, True])
async def test_bridge_forwards_common_failure_hint(collect: bool) -> None:
    graphql = AsyncMock()
    events = [dict(_step_failure("fetch"), runId="run")]
    graphql.execute.return_value = {
        "logsForRun": {
            "__typename": "EventConnection",
            "events": events,
            "cursor": "next",
            "hasMore": False,
        }
    }
    bridge = ops_console_bridge.build_bridge(graphql)
    hint: dict[str, Any] | None = {} if collect else None
    assert await bridge._fetch_logs("run", None, hint) == (events, "next", 1, False)
    if hint is not None:
        assert hint["step"]["stepKey"] == "fetch"


def test_sensor_next_tick_is_last_tick_plus_min_interval(monkeypatch: pytest.MonkeyPatch) -> None:
    """센서 다음 평가는 Dagster `nextTick`(창 없는 tick 이력 조회) 대신 마지막 tick + 최소 간격으로 계산한다."""
    monkeypatch.setattr(settings, "pinvi_dagster_location_name", "pinvi.etl.definitions")
    last = datetime(2026, 12, 18, 3, 0, tzinfo=UTC)

    def sensor(name: str, status: str, ticks: list[dict[str, Any]]) -> dict[str, Any]:
        return {
            "name": name,
            "defaultStatus": "RUNNING",
            "minIntervalSeconds": 30,
            "targets": [],
            "sensorState": {"id": name, "status": status, "ticks": ticks},
        }

    tick = {"status": "SKIPPED", "timestamp": last.timestamp(), "runIds": [], "error": None}
    data = {
        "repositoryOrError": {
            "__typename": "Repository",
            "location": {"name": "pinvi.etl.definitions"},
            "schedules": [],
            "sensors": [
                sensor("running", "RUNNING", [tick]),
                sensor("no_tick", "RUNNING", []),
                sensor("stopped", "STOPPED", [tick]),
            ],
        }
    }
    items = {item.name: item for item in pipe.schedule_items_from_location(data)}
    assert items["running"].next_tick_at == last + timedelta(seconds=30)
    assert items["no_tick"].next_tick_at is None
    assert items["stopped"].next_tick_at is None
    assert "nextTick" not in ops_dagster.OPS_DAGSTER_DOCUMENTS["KtOpsLocation"]


def test_steps_keep_local_unknown_fallback_and_attempt_history() -> None:
    row = {"stepKey": "load", "status": "IN_PROGRESS", "attempts": [{}, {}]}
    step, unknown = pipe._steps({"stepStats": [row, {**row, "status": "NEW"}]})
    assert step.status == "RUNNING"
    assert [attempt.status for attempt in step.attempts] == ["FAILED", "RUNNING"]
    assert unknown.status == "PENDING"
    assert "CANCELING" not in pipe.TERMINAL
    assert pipe.TERMINAL == {"SUCCESS", "FAILURE", "CANCELED"}
