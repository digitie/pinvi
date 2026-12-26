"""운영 동작 `POST {ops}/actions`(common ops console §4.9) — common `ActionStore`(`ops_action`, 0112) 위의 PinVi 처리기.

- **순서**: 입력·역할·확인 단계(tier) 검사 → `ActionStore.begin`(in_progress 선기록, lease 60초) → 실행 → `complete`
  (결과 + 원장 `action` 이벤트 한 transaction). 입력 단계의 `rejected`는 저장하지 않는다(같은 키로 고쳐 재시도).
  대상이 없거나 PinVi 위치 밖이면 `complete(rejected)`로 행을 지우고 404다.
- **결과**: Dagster mutation을 보낸 뒤 응답을 못 받으면 `unknown`(202) — `GET {ops}/actions/{id}`·`.../recover`로 확정한다.
  mutation 전에 Dagster를 못 읽으면 효과가 없음이 확실하므로 `blocked`(`DAGSTER_UNAVAILABLE`)다.
- **역할**: `admin`·`operator`가 모든 동작을, `run.force_terminate`(tier 3)는 `admin`만 한다(그 밖은 403 `FORBIDDEN`).
- **재실행 멱등**: native Dagster webserver에는 `launchIdempotentRun`이 없다(common `dagster_webserver` 확장 전용). 그래서
  원본 run마다 PinVi advisory 잠금(두 정수: 원장 네임스페이스 + 1, `hashtext`)을 쥔 채 "대체 run이 이미 있나"
  (`kortravel/operator-source-run` tag)를 확인하고 `launchRunReexecution`을 보낸다 — 다른 `action_id`로 같은 실패
  run을 두 번 재실행해도 두 번째는 `unchanged`다(common `execute_run_action`의 "원본 run당 1회" 불변). 대체 run에는
  `kortravel/action_id`·`kortravel/actor`·`kortravel/request_id`를 단다(recover가 action_id로 찾는다).
- `reason`·`params.memo`는 PinVi 가림기(`OPS_REDACTOR` — common 규칙 + PinVi 추가)로 먼저 가린 본문을 `ActionStore`에 넘긴다
  (지문도 가린 본문으로 — 같은 키 재시도가 같은 지문을 낸다).
"""

from __future__ import annotations

import hashlib
import hmac
from collections.abc import Mapping
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any, Literal

from kortravelcommon.ops.action_handler import ActionAccess
from kortravelcommon.ops.action_store import ActionRecord, ActionStore, params_need_operator
from kortravelcommon.ops.actions import (
    DEFAULT_ACTION_TIERS,
    check_confirmation,
    force_terminate_phrase,
    result_http_status,
    run_tags,
)
from kortravelcommon.ops.dagster_actions import DAGSTER_TARGETS, validate_dagster_action
from kortravelcommon.ops.events import emit_events
from kortravelcommon.ops.failure_actions import FAILURE_TARGETS, validate_failure_alias
from kortravelcommon.ops.models import OpsActionRequest
from sqlalchemy import text

from app.core.config import settings
from app.core.ops_console import LEDGER, NAMESPACE_KEY, OPS_REDACTOR, SCHEMA
from app.db import session as db_session
from app.services import ops_console_pipeline as pipe
from app.services import ops_dagster, ops_failures

ACTION_LOCK_NAMESPACE = NAMESPACE_KEY + 1  # 원장(1)·브리지(2) 키와 겹치지 않는 별도 네임스페이스
OPS_ROLES = frozenset({"admin", "operator"})
ADMIN_ONLY = frozenset({"admin"})
MUTE_DEFAULT_HOURS = 24
MEMO_MAX = 500
# common `dagster_ops._CANCELABLE`. 외부 작업을 기다리며 멈춘 실행(`SUSPENDED`)도 취소할 수 있다.
CANCELABLE = frozenset({"QUEUED", "STARTING", "STARTED", "SUSPENDED"})


@dataclass(frozen=True)
class Spec:
    target_kind: str
    roles: frozenset[str]

    def tier(self, action: str) -> int:
        return DEFAULT_ACTION_TIERS[action]


# 공용 목록에 새 동작이 생겨도 PinVi 실행기가 지원하기 전에는 허용하지 않는다.
ACTIONS: Mapping[str, Spec] = {
    name: Spec(DAGSTER_TARGETS[name], ADMIN_ONLY if name == "run.force_terminate" else OPS_ROLES)
    for name in (
        "run.cancel",
        "run.force_terminate",
        "run.reexecute",
        "schedule.start",
        "schedule.stop",
        "sensor.start",
        "sensor.stop",
    )
} | {
    name: Spec("signature", OPS_ROLES) for name in ("failure.ack", "failure.mute", "failure.unmute")
}


def access(
    actor: str, scopes: frozenset[str], roles: frozenset[str], *, name: str | None = None
) -> ActionAccess:
    return ActionAccess(
        actor=actor,
        actor_name=name,
        scopes=scopes,
        actions=frozenset(name for name, spec in ACTIONS.items() if roles & spec.roles),
        # 운영자는 자기 작업 기록만, 관리자는 모든 계정의 기록을 본다.
        all_actors="admin" in roles,
    )


def can_read(caller: ActionAccess, record: ActionRecord) -> bool:
    spec = ACTIONS.get(record.action)
    return (
        caller.can_read(record)
        and spec is not None
        and record.target_kind == spec.target_kind
        and record.tier == spec.tier(record.action)
        and not record.dry_run
    )


class Rejected(Exception):
    """입력·확인·권한 거절(`rejected`, 저장하지 않음)."""

    def __init__(self, status: int, code: str) -> None:
        super().__init__(code)
        self.status = status
        self.code = code


@dataclass
class Outcome:
    result: str
    http_status: int
    effect: dict[str, Any] | None = None
    reason_code: str | None = None


@dataclass
class _Ctx:
    actor: str
    action_id: str
    request_id: str | None
    action: str
    target_id: str
    reason: str | None
    params: dict[str, Any] = field(default_factory=dict)
    sent: bool = False  # Dagster mutation을 보냈는가(응답 유실 = unknown)


def fingerprint_key() -> bytes:
    """`ops_action` 본문 지문 HMAC 키 — JWT 비밀에서 용도 분리 파생(새 비밀 없음)."""
    return hmac.new(
        settings.pinvi_jwt_secret_key.encode("utf-8"),
        b"pinvi-ops-console/action-fingerprint/v1",
        hashlib.sha256,
    ).digest()


def store() -> ActionStore:
    return ActionStore(db_session.engine, LEDGER, fingerprint_key=fingerprint_key())


async def lookup(caller: ActionAccess, key: str) -> ActionRecord | None:
    allowed = frozenset(caller.visible(ACTIONS))
    if not allowed:
        return None
    record = await store().get(caller.actor, key, allowed_actions=allowed)
    if record is None or record.action_id != key or not can_read(caller, record):
        return None
    return record


def validate(caller: ActionAccess, req: OpsActionRequest) -> tuple[int, dict[str, Any]]:
    """권한·대상·확인 문구를 검사하고 실행용 매개변수만 정규화한다."""
    spec = ACTIONS.get(req.action)
    if spec is None:
        raise Rejected(422, "UNKNOWN_ACTION")
    if req.target.kind != spec.target_kind or not req.target.id or len(req.target.id) > 200:
        raise Rejected(422, "TARGET_INVALID")
    if not caller.permits(req.action):
        raise Rejected(403, "FORBIDDEN")
    tier = spec.tier(req.action)
    phrase = force_terminate_phrase(req.target.id) if req.action == "run.force_terminate" else None
    code = check_confirmation(
        tier,
        reason=req.reason,
        confirm_text=req.confirm_text,
        confirm_phrase=phrase,
        dry_run=req.dry_run,
    )
    if code is not None:
        raise Rejected(422, code)
    params = dict(req.params)
    if req.action in FAILURE_TARGETS:
        error = validate_failure_alias(req, expected_kind="signature")
        # 원장 지문은 원문을 유지하고 실행용 사본만 정규화한다.
        if req.action == "failure.ack" and params.get("memo") is None:
            params.pop("memo", None)
        if req.action == "failure.mute":
            params.setdefault("hours", MUTE_DEFAULT_HOURS)
    elif req.target.kind == "run":
        # PinVi는 UUID 이외의 기존 실행 식별자도 위치·저장소 조회로 검증한다.
        error = "BAD_PARAMS" if params else None
    else:
        error = validate_dagster_action(req)
    if error is not None:
        raise Rejected(422, "PARAMS_INVALID")
    return tier, params


# 실행 -------------------------------------------------------------------------------
async def execute(ctx: _Ctx, *, caller: ActionAccess) -> Outcome:
    """동작 하나를 실행해 결과를 돌려준다(저장은 호출자)."""
    if ctx.actor != caller.actor or not caller.permits(ctx.action):
        raise Rejected(403, "FORBIDDEN")
    try:
        if ctx.action in ("run.cancel", "run.force_terminate"):
            return await _terminate(ctx, force=ctx.action == "run.force_terminate")
        if ctx.action == "run.reexecute":
            return await _reexecute(ctx)
        if ctx.action in ("schedule.start", "schedule.stop", "sensor.start", "sensor.stop"):
            return await _instigator(ctx)
        if ctx.action in FAILURE_TARGETS:
            return await _failure(ctx)
        raise Rejected(422, "UNKNOWN_ACTION")
    except pipe.SourceDown as exc:
        return _down(ctx, exc.code)
    except _Down as exc:
        return _down(ctx, exc.code)
    except pipe._Down as exc:
        return _down(ctx, exc.reason)


class _Down(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def _down(ctx: _Ctx, code: str) -> Outcome:
    if ctx.sent:
        return Outcome("unknown", 202, {"upstream": "dagster"}, code[:64])
    return Outcome("blocked", 409, None, "DAGSTER_UNAVAILABLE")


async def _mutate(ctx: _Ctx, operation: str, variables: Mapping[str, Any]) -> dict[str, Any]:
    executor = ops_dagster.request_executor()
    if executor is None:
        raise _Down("NOT_CONFIGURED")
    ctx.sent = True
    try:
        return dict(await executor.execute(operation, variables))
    except ValueError:
        raise
    except Exception as exc:
        raise _Down(ops_dagster.unavailable_reason(exc)) from exc


async def _terminate(ctx: _Ctx, *, force: bool) -> Outcome:
    run = await pipe.fetch_scoped_run(ctx.target_id)
    status = str(run["status"])
    effect = {"run_id": ctx.target_id}
    # common `run_actions`(dev10)와 같은 판정: 정상 취소는 대기·실행 중이고 `canTerminate`일 때,
    # 강제 종료는 끝나지 않은 모든 run(멈춘 `CANCELING`·launcher가 종료를 거절하는 좀비 `STARTED`).
    if status == "CANCELED":
        return Outcome("unchanged", 200, {**effect, "status": status})
    if status in pipe.TERMINAL:
        return Outcome("blocked", 409, None, "NOT_RUNNING")
    if force:
        policy = "MARK_AS_CANCELED_IMMEDIATELY"
    else:
        if status == "CANCELING":
            return Outcome("unchanged", 200, {**effect, "status": status})
        if status not in CANCELABLE or run.get("canTerminate") is not True:
            return Outcome("blocked", 409, None, "NOT_TERMINABLE")
        policy = "SAFE_TERMINATE"
    data = await _mutate(ctx, "KtOpsTerminateRun", {"runId": ctx.target_id, "policy": policy})
    result = data.get("terminateRun") or {}
    typename = result.get("__typename")
    if typename == "TerminateRunSuccess":
        observed = (result.get("run") or {}).get("status")
        return Outcome("accepted", 200 if force else 202, {**effect, "status": observed})
    if typename == "TerminateRunFailure":
        return Outcome("blocked", 409, None, "NOT_TERMINABLE")
    if typename == "RunNotFoundError":
        raise pipe.NotFound("RUN_NOT_FOUND")
    if typename == "UnauthorizedError":
        return Outcome("blocked", 409, None, "DAGSTER_UNAUTHORIZED")
    return Outcome("unknown", 202, {"upstream": "dagster"}, "DAGSTER_PYTHON_ERROR")


async def _reexecute(ctx: _Ctx) -> Outcome:
    async with db_session.engine.connect() as raw:
        conn = await raw.execution_options(isolation_level="AUTOCOMMIT")
        lock = {"ns": ACTION_LOCK_NAMESPACE, "key": f"reexecute:{ctx.target_id}"}
        await conn.execute(text("SELECT pg_advisory_lock(:ns, hashtext(:key))"), lock)
        try:
            return await _reexecute_locked(ctx)
        finally:
            await conn.execute(text("SELECT pg_advisory_unlock(:ns, hashtext(:key))"), lock)


async def _reexecute_locked(ctx: _Ctx) -> Outcome:
    run = await pipe.fetch_scoped_run(ctx.target_id)
    status = str(run["status"])
    if status != "FAILURE":
        return Outcome("blocked", 409, None, "NOT_FAILED")
    try:
        existing = await pipe.has_replacement(ctx.target_id)
    except pipe._Down as exc:
        raise _Down(exc.reason) from exc
    if existing is not None:
        return Outcome("unchanged", 200, {"run_id": existing, "source_run_id": ctx.target_id})
    if pipe.has_app_state(run):
        return Outcome("blocked", 409, None, "APP_STATE")
    tags = {
        ops_dagster.SOURCE_RUN_TAG: ctx.target_id,
        **run_tags(action_id=ctx.action_id, actor=ctx.actor, request_id=ctx.request_id),
    }
    data = await _mutate(
        ctx,
        "KtOpsReexecuteRun",
        {
            "params": {
                "parentRunId": ctx.target_id,
                "strategy": "ALL_STEPS",
                "extraTags": [{"key": k, "value": v} for k, v in tags.items()],
            }
        },
    )
    result = data.get("launchRunReexecution") or {}
    typename = result.get("__typename")
    if typename == "LaunchRunSuccess":
        new_id = (result.get("run") or {}).get("runId")
        return Outcome("accepted", 202, {"run_id": new_id, "source_run_id": ctx.target_id})
    if typename in ("UnauthorizedError",):
        return Outcome("blocked", 409, None, "DAGSTER_UNAUTHORIZED")
    if typename in ("RunConflict", "InvalidStepError", "PipelineNotFoundError"):
        return Outcome("blocked", 409, None, "REEXECUTION_REJECTED")
    return Outcome("unknown", 202, {"upstream": "dagster"}, "DAGSTER_PYTHON_ERROR")


async def _instigator(ctx: _Ctx) -> Outcome:
    kind, _, verb = ctx.action.partition(".")
    try:
        location = await pipe.dagster("KtOpsLocation", {})
        items = pipe.schedule_items_from_location(location)
    except pipe._Down as exc:
        raise _Down(exc.reason) from exc
    item = next((i for i in items if i.kind == kind and i.name == ctx.target_id), None)
    if item is None:
        raise pipe.NotFound(f"{kind.upper()}_NOT_FOUND")
    want = "RUNNING" if verb == "start" else "STOPPED"
    if item.status == want:
        return Outcome("unchanged", 200, {"name": item.name, "status": item.status})
    if verb == "start":
        operation = "KtOpsStartSchedule" if kind == "schedule" else "KtOpsStartSensor"
        selector = (
            {"scheduleSelector": {"scheduleName": item.name}}
            if kind == "schedule"
            else {"sensorSelector": {"sensorName": item.name}}
        )
        data_out = await _mutate(ctx, operation, selector)
    else:
        state_id = _instigation_state_id(location, kind, item.name)
        if state_id is None:
            return Outcome("blocked", 409, None, "STATE_NOT_FOUND")
        operation = "KtOpsStopSchedule" if kind == "schedule" else "KtOpsStopSensor"
        data_out = await _mutate(ctx, operation, {"id": state_id})
    field_name = {
        "KtOpsStartSchedule": "startSchedule",
        "KtOpsStopSchedule": "stopRunningSchedule",
        "KtOpsStartSensor": "startSensor",
        "KtOpsStopSensor": "stopSensor",
    }[operation]
    result = data_out.get(field_name) or {}
    typename = result.get("__typename")
    if typename in ("ScheduleStateResult", "Sensor", "StopSensorMutationResult"):
        state = (
            result.get("scheduleState")
            or result.get("sensorState")
            or result.get("instigationState")
            or {}
        )
        return Outcome("accepted", 200, {"name": item.name, "status": state.get("status")})
    if typename in ("ScheduleNotFoundError", "SensorNotFoundError"):
        raise pipe.NotFound(f"{kind.upper()}_NOT_FOUND")
    if typename == "UnauthorizedError":
        return Outcome("blocked", 409, None, "DAGSTER_UNAUTHORIZED")
    return Outcome("unknown", 202, {"upstream": "dagster"}, "DAGSTER_PYTHON_ERROR")


def _instigation_state_id(location: Mapping[str, Any], kind: str, name: str) -> str | None:
    repo = pipe._repository(location)
    rows = repo.get("schedules" if kind == "schedule" else "sensors") or []
    for row in rows:
        if row.get("name") == name:
            state = row.get("scheduleState" if kind == "schedule" else "sensorState") or {}
            value = state.get("id")
            return str(value) if value else None
    return None


async def _failure(ctx: _Ctx) -> Outcome:
    now = datetime.now(UTC)
    async with db_session.engine.begin() as db:
        row = (
            (
                await db.execute(
                    text(
                        f"SELECT {ops_failures.SIGNATURE_COLUMNS} FROM "  # noqa: S608
                        f"{SCHEMA}.ops_failure_signature WHERE signature = :sig FOR UPDATE"
                    ),
                    {"sig": ctx.target_id},
                )
            )
            .mappings()
            .first()
        )
        if row is None:
            raise pipe.NotFound("SIGNATURE_NOT_FOUND")
        state = ops_failures.view_state(row["state"], row["mute_until"], now)
        if ctx.action == "failure.ack":
            if row["state"] == "acked":
                return Outcome("unchanged", 200, {"signature": ctx.target_id, "state": state})
            memo = ctx.params.get("memo")
            sql = "state = 'acked', ack_by = :actor, ack_at = now(), ack_memo = :memo"
            values: dict[str, Any] = {
                "actor": ctx.actor,
                "memo": OPS_REDACTOR.redact_text(memo)[:MEMO_MAX]
                if isinstance(memo, str)
                else None,
            }
        elif ctx.action == "failure.mute":
            sql = "mute_until = now() + make_interval(hours => :hours)"
            values = {"hours": int(ctx.params.get("hours", MUTE_DEFAULT_HOURS))}
        else:  # failure.unmute
            if state != "muted":
                return Outcome("unchanged", 200, {"signature": ctx.target_id, "state": state})
            sql = "mute_until = NULL"
            values = {}
        updated = (
            (
                await db.execute(
                    text(
                        f"UPDATE {SCHEMA}.ops_failure_signature SET {sql}, updated_at = now() "  # noqa: S608
                        f"WHERE signature = :sig RETURNING {ops_failures.SIGNATURE_COLUMNS}"
                    ),
                    {"sig": ctx.target_id, **values},
                )
            )
            .mappings()
            .one()
        )
        await emit_events(
            db, SCHEMA, [ops_failures._signature_event(updated, None)], redactor=OPS_REDACTOR
        )
    effect: dict[str, Any] = {
        "signature": ctx.target_id,
        "state": ops_failures.view_state(updated["state"], updated["mute_until"], now),
    }
    if updated["mute_until"] is not None and updated["mute_until"] > now:
        effect["mute_until"] = updated["mute_until"].isoformat()
    return Outcome("accepted", 200, effect)


# recover --------------------------------------------------------------------------
async def probe(record: ActionRecord) -> dict[str, Any] | None:
    """`unknown` 동작의 현재 판정(상위 재조회). 판정 불가면 None."""
    try:
        if record.action == "run.reexecute":
            return {"run_id": await pipe.has_replacement(record.target_id)}
        if record.action in ("run.cancel", "run.force_terminate"):
            run = await pipe.fetch_scoped_run(record.target_id)
            return {"run_id": record.target_id, "status": run.get("status")}
        if record.action.startswith(("schedule.", "sensor.")):
            kind = record.action.partition(".")[0]
            items = pipe.schedule_items_from_location(await pipe.dagster("KtOpsLocation", {}))
            item = next((i for i in items if i.kind == kind and i.name == record.target_id), None)
            return None if item is None else {"name": item.name, "status": item.status}
    except pipe._Down, pipe.SourceDown, pipe.NotFound:
        return None
    return None


def settled(record: ActionRecord, observed: Mapping[str, Any] | None) -> Outcome | None:
    """recover: 상위 상태로 이미 효과가 확인되면 그 결과(재전송하지 않는다)."""
    if observed is None:
        return None
    if record.action == "run.reexecute" and observed.get("run_id"):
        return Outcome(
            "accepted", 202, {"run_id": observed["run_id"], "source_run_id": record.target_id}
        )
    if record.action == "run.cancel" and observed.get("status") in ("CANCELING", "CANCELED"):
        return Outcome("accepted", 202, dict(observed))
    if record.action == "run.force_terminate" and observed.get("status") == "CANCELED":
        return Outcome("accepted", 200, dict(observed))
    if record.action.startswith(("schedule.", "sensor.")):
        want = "RUNNING" if record.action.endswith(".start") else "STOPPED"
        if observed.get("status") == want:
            return Outcome("accepted", 200, dict(observed))
    return None


async def requery(
    record: ActionRecord, *, caller: ActionAccess, request_id: str | None
) -> tuple[ActionRecord | None, dict[str, Any] | None]:
    """ "결과 확인" — `unknown` 동작의 대상을 다시 조회해 효과가 확인되면 common
    `ActionStore.resolve_unknown`으로 확정한다(다시 실행하지 않는다). (확정된 기록 또는 None, 관측값)."""
    if not can_read(caller, record):
        return None, None
    observed = await probe(record)
    outcome = settled(record, observed)
    if outcome is None:
        return None, observed
    resolved = await store().resolve_unknown(
        record.actor,
        record.action_id,
        result=outcome.result,
        http_status=outcome.http_status,
        effect=outcome.effect,
        reason_code=outcome.reason_code,
        request_id=request_id,
    )
    return resolved, observed


def resolve_targets(caller: ActionAccess) -> dict[str, str]:
    """운영자 확정·이력 조회에서 이 주체가 볼 수 있는 동작 → 대상 kind(현재 권한 기준)."""
    return {name: ACTIONS[name].target_kind for name in caller.visible(ACTIONS)}


async def resolve_by_operator(
    caller: ActionAccess,
    key: str,
    *,
    resolution: Literal["applied", "not_applied"],
    reason: str,
    original_actor: str | None,
    request_id: str | None,
) -> tuple[str, ActionRecord | None]:
    """결과 미상(`unknown`) 동작을 운영자가 대상 상태를 확인해 확정한다(common `ActionStore.resolve_by_operator`).

    감사 행은 (원래 요청자, 동작 ID)로 찾고 해소자는 호출자다. 그 동작을 지금 실행할 수 있는 주체만 확정한다
    (`resolve_targets`). 사유는 PinVi 가림기로 먼저 가린다(common도 기본 가림을 다시 건다)."""
    targets = resolve_targets(caller)
    owner = original_actor or caller.actor
    # 운영자에게는 다른 계정의 기록이 없으므로 관리자만 확정한다.
    if not targets or not caller.can_audit(owner):
        return "not_found", None
    return await store().resolve_by_operator(
        owner,
        key,
        resolver=caller.actor,
        resolution=resolution,
        reason=OPS_REDACTOR.redact_text(reason),
        targets=targets,
        request_id=request_id,
    )


async def history(
    caller: ActionAccess,
    target_kind: str,
    target_id: str,
    *,
    limit: int,
    before: tuple[str, int] | None,
) -> tuple[list[ActionRecord], tuple[str, int] | None]:
    """대상 하나의 감사 이력(최신 순). 이 주체가 지금 실행할 수 있는 동작만 보인다."""
    allowed = frozenset(
        name for name, kind in resolve_targets(caller).items() if kind == target_kind
    )
    if not allowed:
        return [], None
    return await store().list_for_target(
        target_kind,
        target_id,
        allowed_actions=allowed,
        limit=limit,
        before=before,
        actor=caller.audit_actor,
    )


def redacted_body(req: OpsActionRequest) -> dict[str, Any]:
    """`ActionStore.begin`에 넘길 본문 — 자유 텍스트(`reason`·`params.memo`)를 PinVi 가림기로 먼저 가린다.

    common `ActionStore`는 기본 가림만 적용하므로 PinVi 추가 규칙(공유 링크·저장소 토큰 경로)이 감사 행에
    남지 않게 한다. 가림은 결정적이라 같은 본문의 재시도는 같은 지문을 낸다."""
    body = req.model_dump(mode="json")
    if isinstance(body.get("reason"), str):
        body["reason"] = OPS_REDACTOR.redact_text(body["reason"])
    params = body.get("params")
    if isinstance(params, dict) and isinstance(params.get("memo"), str):
        params["memo"] = OPS_REDACTOR.redact_text(params["memo"])
    return body


def http_status(outcome: Outcome) -> int:
    return result_http_status(outcome.result, asynchronous=outcome.http_status == 202)


def needs_operator(record: ActionRecord) -> bool:
    return params_need_operator(record)


def make_ctx(
    *,
    actor: str,
    action_id: str,
    request_id: str | None,
    action: str,
    target_id: str,
    reason: str | None,
    params: Mapping[str, Any],
) -> _Ctx:
    return _Ctx(
        actor=actor,
        action_id=action_id,
        request_id=request_id,
        action=action,
        target_id=target_id,
        reason=reason,
        params=dict(params),
    )
