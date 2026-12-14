"""공용 운영 콘솔 파이프라인 단위 시험 — 서명 매핑·경보 판정·allowed_actions·GraphQL scope·레지스트리·동작 입력 검사."""

from __future__ import annotations

import importlib.util
import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock

import httpx
import pytest
from kortravelcommon.ops.action_handler import ActionAccess
from kortravelcommon.ops.dagster_bridge import DagsterUnavailable
from kortravelcommon.ops.models import OpsActionRequest, OpsActionTarget, OpsAllowedAction
from pydantic import SecretStr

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


def test_run_in_scope_drops_other_locations() -> None:
    mine = {
        "repositoryOrigin": {"repositoryLocationName": LOCATION, "repositoryName": "__repository__"}
    }
    other = {
        "repositoryOrigin": {
            "repositoryLocationName": "kor_travel_map",
            "repositoryName": "__repository__",
        }
    }
    assert ops_dagster.run_in_scope(mine)
    assert not ops_dagster.run_in_scope(other)
    assert not ops_dagster.run_in_scope({})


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
    events = [_step_failure("fetch")]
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
