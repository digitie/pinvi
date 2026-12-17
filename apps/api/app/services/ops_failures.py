"""실패 서명·run 요약·경보 전달(common ops console §6.1 산출·§8) — 브리지 `on_run_finished`와 REST가 함께 쓴다.

- **run 요약**: run이 끝나면(SUCCESS·FAILURE·CANCELED) `ops_run_summary`를 upsert한다. 트리거는 Dagster run tag
  (`dagster/schedule_name`·`dagster/sensor_name`·`dagster/backfill`·부모 run)에서, 시도 번호는 `dagster/retry_number`에서 읽는다.
- **서명**: common `failure_components`·`classify_signature`(infra → CANCELED → v1). 구성 요소는 GraphQL 실패 이벤트의 오류
  (`className`·`stack`·`cause`)와 run tag `dagster/failure_reason`에서 뽑는다. PinVi ETL은 아직 아웃바운드 호출을 run에
  잇지 않아(`ops_call_log.run_id`) `upstream`은 빈 값이고, GraphQL 오류에는 SQLSTATE가 없어 `sqlstate`도 빈 값이다.
- **경보(§8)**: 새 서명·`resolved` 뒤 재발·음소거가 끝난 뒤 재발이면 전달 행을 만든다. 같은 서명 재발은 1시간에 1회로
  묶고(묶인 재발은 행 없이 횟수만), `acked`·음소거 중이면 `suppressed` 행, 사람이 한 취소(`CANCELED:manual:*`)는 행이 없다.
  운영 Telegram 비밀이 없으면 `disabled`, 있으면 `pending`으로 같은 transaction에 넣고 commit 뒤 보낸다(`deliver_pending`).
  실패·미전송은 leader의 sweeper가 지수 backoff(5분 → 최대 1시간)로 5회까지 다시 보낸다(at-least-once).
- **원장 이벤트에 자유 텍스트 없음(§10)**: `failure.signature` data는 식별자·상태·분류 코드·건수뿐이다.
"""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Mapping, Sequence
from dataclasses import asdict, dataclass, replace
from datetime import UTC, datetime, timedelta
from functools import partial
from typing import Any

import httpx
from kortravelcommon.dagster_run_scope import matches_run_events
from kortravelcommon.ops.action_handler import ActionAccess
from kortravelcommon.ops.alert_delivery import TelegramPolicy, telegram_request
from kortravelcommon.ops.dagster_bridge import BridgeRun, DagsterUnavailable, DeferBridgeRun
from kortravelcommon.ops.events import emit_events
from kortravelcommon.ops.failure_actions import failure_allowed_actions as common_failure_actions
from kortravelcommon.ops.failure_processor import DeliveryResult, process_alerts, transition
from kortravelcommon.ops.models import (
    AlertState,
    OpsAlertDelivery,
    OpsAllowedAction,
    OpsFailureAck,
    OpsFailureSignature,
    to_kst_iso,
)
from kortravelcommon.ops.signature import (
    FailureComponents,
    classify_signature,
    failure_components,
)
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from app.core.config import settings
from app.core.ops_console import APP_NAME, OPS_REDACTOR, SCHEMA
from app.services import ops_dagster

_log = logging.getLogger("pinvi.ops_console.failures")

APP_PREFIXES = ("pinvi",)
CHANNEL = "telegram"
BUNDLE_WINDOW = timedelta(hours=1)
ALERT_MAX_ATTEMPTS = 5
ALERT_PENDING_TTL = timedelta(minutes=5)
ALERT_GIVE_UP_AFTER = timedelta(days=1)
LOG_PAGE_LIMIT = 1000
LOG_MAX_PAGES = 5
SAMPLE_CHARS = 300
_ERROR_CODE = re.compile(r"^[A-Z][A-Z0-9_]{0,63}$")


# 순수 변환 ------------------------------------------------------------------------
def ts(seconds: Any) -> datetime | None:
    if isinstance(seconds, bool) or not isinstance(seconds, int | float):
        return None
    return datetime.fromtimestamp(float(seconds), UTC)


def ms_ts(value: Any) -> datetime | None:
    try:
        return datetime.fromtimestamp(int(str(value)) / 1000, UTC)
    except (TypeError, ValueError, OverflowError):
        return None


def iso(value: datetime | None) -> str | None:
    return None if value is None else to_kst_iso(value)


def trigger_of(tags: Mapping[str, str], parent_run_id: str | None) -> tuple[str, str | None]:
    """(trigger_kind, trigger_name) — schedule·sensor·backfill·reexecution·manual."""
    if tags.get("dagster/schedule_name"):
        return "schedule", tags["dagster/schedule_name"]
    if tags.get("dagster/sensor_name"):
        return "sensor", tags["dagster/sensor_name"]
    if tags.get("dagster/backfill"):
        return "backfill", tags["dagster/backfill"]
    if parent_run_id or tags.get("dagster/parent_run_id"):
        return "reexecution", None
    return "manual", None


def attempt_of(tags: Mapping[str, str]) -> int:
    raw = tags.get("dagster/retry_number")
    if raw is not None and raw.isdigit():
        return int(raw) + 1
    return 1


def one_line(message: Any, limit: int = SAMPLE_CHARS) -> str | None:
    """가린 원문 1줄(§4.5 `message` — 300자 상한)."""
    if not isinstance(message, str) or not message.strip():
        return None
    first = message.strip().splitlines()[0]
    return OPS_REDACTOR.redact_text(first)[:limit] or None


def _mentions_max_runtime(message: str) -> bool:
    """Dagster run monitoring의 상한 초과 취소 메시지(`... exceeded maximum runtime of N seconds`)."""
    lowered = message.lower()
    return "maximum runtime" in lowered or "max_runtime" in lowered


@dataclass(frozen=True)
class FailureFacts:
    reason: str
    step_key: str | None
    error: Mapping[str, Any] | None
    at: datetime | None
    message: str | None
    by_max_runtime: bool


def failure_facts(
    status: str, tags: Mapping[str, str], events: Sequence[Mapping[str, Any]]
) -> FailureFacts:
    """GraphQL 실패 이벤트(`KtOpsRunLogs`) + run tag → 서명 입력."""
    step_failures = [e for e in events if e.get("__typename") == "ExecutionStepFailureEvent"]
    run_failures = [e for e in events if e.get("__typename") == "RunFailureEvent"]
    last_step = step_failures[-1] if step_failures else None
    source = last_step or (run_failures[-1] if run_failures else None)
    error = source.get("error") if source is not None else None
    if not isinstance(error, Mapping):
        error = None
    if status == "CANCELED":
        reason = "CANCELED"
    else:
        reason = tags.get("dagster/failure_reason") or (
            "STEP_FAILURE" if last_step is not None else "RUN_FAILURE"
        )
    by_max_runtime = any(_mentions_max_runtime(str(e.get("message") or "")) for e in events)
    message = one_line(error.get("message")) if error is not None else None
    return FailureFacts(
        reason=reason,
        step_key=(
            str(last_step.get("stepKey")) if last_step and last_step.get("stepKey") else None
        ),
        error=error,
        at=ms_ts(source.get("timestamp")) if source is not None else None,
        message=message,
        by_max_runtime=by_max_runtime,
    )


def chain_stack(error: Mapping[str, Any] | None) -> Mapping[str, Any] | None:
    """오류의 `stack`을 원인 사슬(`cause`, 최대 8단계) 전체의 stack으로 바꾼다.

    Dagster wrapper(`DagsterExecutionStepExecutionError`)의 stack은 프레임워크 frame뿐이고 앱 frame은
    원인 쪽에 있다. 바깥 → 안 순서로 이어 붙이므로 common `app_frame`의 "가장 깊은 frame"이 안쪽 원인에서 나온다.
    """
    if not isinstance(error, Mapping):
        return None
    frames: list[str] = []
    current: Any = error
    for _ in range(9):
        if not isinstance(current, Mapping):
            break
        stack = current.get("stack")
        if isinstance(stack, list):
            frames.extend(str(frame) for frame in stack)
        elif isinstance(stack, str):
            frames.append(stack)
        current = current.get("cause")
    return {**error, "stack": frames}


def compute_signature(
    location: str, job_name: str, status: str, facts: FailureFacts
) -> tuple[str, FailureComponents]:
    components = failure_components(
        code_location=location,
        job_name=job_name,
        failure_reason=facts.reason,
        step_key=facts.step_key,
        error=chain_stack(facts.error),
        app_prefixes=APP_PREFIXES,
    )
    signature = classify_signature(
        components, canceled=status == "CANCELED", by_max_runtime=facts.by_max_runtime
    )
    return signature, components


def is_manual_cancel(signature: str) -> bool:
    return signature.startswith("CANCELED:manual:")


def is_infra(signature: str) -> bool:
    return signature.startswith("infra:")


def alert_configured() -> bool:
    token = settings.kt_ops_telegram_bot_token
    chat = settings.kt_ops_telegram_chat_id
    return bool(token and token.get_secret_value() and chat and chat.get_secret_value())


def alert_decision(
    prior: Mapping[str, Any] | None, last_alert_at: datetime | None, now: datetime, signature: str
) -> str | None:
    """전달 행 상태(`pending|disabled|suppressed`) 또는 None(행 없음 — 묶인 재발·사람 취소)."""
    state = prior["state"] if prior else None
    mute = prior["mute_until"] if prior and state != "resolved" else None
    change = transition(
        state,
        now=now,
        last_alert=last_alert_at,
        mute_until=mute,
        manual=is_manual_cancel(signature),
        coalesce=BUNDLE_WINDOW,
        reopened=state == "resolved"
        or (mute is not None and (last_alert_at is None or last_alert_at < mute)),
    )
    if change.reason in {"muted", "acked"}:
        return "suppressed"
    if not change.alert:
        return None
    return "pending" if alert_configured() else "disabled"


# GraphQL 읽기 ---------------------------------------------------------------------
async def fetch_run(graphql: Any, run_id: str) -> dict[str, Any] | None:
    """`KtOpsRunDetail` — PinVi 위치 밖이거나 없으면 None. Dagster 불통은 `DagsterUnavailable`."""
    data = await graphql.execute("KtOpsRunDetail", {"runId": run_id})
    run = data.get("runOrError")
    if not isinstance(run, dict):
        raise DagsterUnavailable("NO_RESULT")
    if run.get("__typename") == "RunNotFoundError":
        return None
    if run.get("__typename") != "Run":
        raise DagsterUnavailable(str(run.get("__typename") or "NO_RESULT"))
    return run if ops_dagster.run_in_scope(run, expected_run_id=run_id) else None


async def fetch_failure_events(graphql: Any, run_id: str) -> list[dict[str, Any]]:
    """`KtOpsRunLogs`를 끝까지(상한 5쪽 x 1000) 읽어 실패·취소 판단에 쓰는 이벤트만 남긴다."""
    keep: list[dict[str, Any]] = []
    cursor: str | None = None
    for _ in range(LOG_MAX_PAGES):
        data = await graphql.execute(
            "KtOpsRunLogs", {"runId": run_id, "afterCursor": cursor, "limit": LOG_PAGE_LIMIT}
        )
        conn = data.get("logsForRun") or {}
        if conn.get("__typename") == "RunNotFoundError":
            break
        if conn.get("__typename") != "EventConnection":
            raise DagsterUnavailable(str(conn.get("__typename") or "NO_RESULT"))
        events = conn.get("events")
        # 뒤쪽 페이지라도 출처가 섞이면 앞에서 읽은 실패까지 함께 보류한다.
        if not isinstance(events, list) or not matches_run_events(events, run_id):
            raise DeferBridgeRun
        for event in events:
            typename = event.get("__typename")
            text_value = str(event.get("message") or "").lower()
            if typename in (
                "ExecutionStepFailureEvent",
                "RunFailureEvent",
            ) or _mentions_max_runtime(text_value):
                keep.append(event)
        cursor = conn.get("cursor") or cursor
        if not conn.get("hasMore"):
            break
    return keep


# 브리지 콜백(fenced transaction 안) -------------------------------------------------
@dataclass(frozen=True)
class PendingAlert:
    signature: str
    run_id: str
    job_key: str
    reason: str
    step_key: str | None
    error_class: str | None
    attempts: int = 0


def _signature_event(row: Mapping[Any, Any], delivery: Mapping[str, Any] | None) -> dict[str, Any]:
    """`failure.signature` 원장 data — 자유 텍스트(sample_message·ack.memo) 없음(§10)."""
    components = row["components"] if isinstance(row["components"], dict) else {}
    return {
        "topic": "failure.signature",
        "key": row["signature"],
        "kind": "signature.updated",
        "data": {
            "signature": row["signature"],
            "state": view_state(row["state"], row["mute_until"], datetime.now(UTC)),
            "job_keys": list(row["job_keys"] or []),
            "reason": components.get("failure_reason") or "",
            "step_key": components.get("step_key_normalized") or None,
            "error_class": components.get("root_error_class") or None,
            "count_total": int(row["count_total"]),
            "last_seen_at": iso(row["last_seen_at"]),
            "mute_until": iso(row["mute_until"]),
            "delivery": (
                None
                if delivery is None
                else {"channel": delivery["channel"], "status": delivery["status"]}
            ),
        },
    }


SIGNATURE_COLUMNS = (
    "signature, components, job_keys, first_seen_at, last_seen_at, count_total, last_run_id, "
    "sample_message, state, ack_by, ack_at, ack_memo, mute_until"
)


async def record_run_finished(
    db: AsyncConnection,
    run: BridgeRun,
    detail: dict[str, Any] | None,
    failure_events: list[dict[str, Any]],
) -> PendingAlert | None:
    """미리 읽은 run 상세로 요약·실패 서명·경보 전달 행을 같은 트랜잭션에 적는다."""
    tags = ops_dagster.tag_map(detail) if detail else {}
    parent = detail.get("parentRunId") if detail else None
    trigger_kind, trigger_name = trigger_of(tags, parent)
    started = ts(detail.get("startTime")) if detail else ts(run.start_time)
    ended = ts(detail.get("endTime")) if detail else ts(run.end_time)
    created = ts(detail.get("creationTime")) if detail else None
    duration = (
        int((ended - started).total_seconds() * 1000)
        if started and ended and ended >= started
        else None
    )
    signature: str | None = None
    alert: PendingAlert | None = None
    events: list[dict[str, Any]] = []
    if run.status in ("FAILURE", "CANCELED"):
        facts = failure_facts(run.status, tags, failure_events)
        signature, components = compute_signature(run.location, run.job_name, run.status, facts)
        at = ended or facts.at or datetime.now(UTC)
        alert, signature_events = await _record_failure(db, run, signature, components, facts, at)
        events.extend(signature_events)
    elif run.status == "SUCCESS":
        events.extend(await _resolve_job(db, run.job_key))
    await db.execute(
        text(
            f"INSERT INTO {SCHEMA}.ops_run_summary (run_id, job_key, status, trigger_kind, "  # noqa: S608
            "trigger_name, created_at, started_at, ended_at, duration_ms, attempt, parent_run_id, "
            "root_run_id, signature, updated_at) VALUES (:run_id, :job_key, :status, :tk, :tn, "
            ":created, :started, :ended, :duration, :attempt, :parent, :root, :signature, now()) "
            "ON CONFLICT (run_id) DO UPDATE SET job_key = EXCLUDED.job_key, status = EXCLUDED.status, "
            "trigger_kind = EXCLUDED.trigger_kind, trigger_name = EXCLUDED.trigger_name, "
            "created_at = EXCLUDED.created_at, started_at = EXCLUDED.started_at, "
            "ended_at = EXCLUDED.ended_at, duration_ms = EXCLUDED.duration_ms, "
            "attempt = EXCLUDED.attempt, parent_run_id = EXCLUDED.parent_run_id, "
            "root_run_id = EXCLUDED.root_run_id, signature = EXCLUDED.signature, updated_at = now()"
        ),
        {
            "run_id": run.run_id,
            "job_key": run.job_key,
            "status": run.status,
            "tk": trigger_kind,
            "tn": trigger_name,
            "created": created,
            "started": started,
            "ended": ended,
            "duration": duration,
            "attempt": attempt_of(tags),
            "parent": parent,
            "root": detail.get("rootRunId") if detail else None,
            "signature": signature,
        },
    )
    await emit_events(db, SCHEMA, events, redactor=OPS_REDACTOR)
    return alert


async def _record_failure(
    db: AsyncConnection,
    run: BridgeRun,
    signature: str,
    components: FailureComponents,
    facts: FailureFacts,
    at: datetime,
) -> tuple[PendingAlert | None, list[dict[str, Any]]]:
    inserted = (
        await db.execute(
            text(
                f"INSERT INTO {SCHEMA}.ops_failure_signature (signature, components, job_keys, "  # noqa: S608
                "first_seen_at, last_seen_at, count_total, state) VALUES (:sig, "
                "CAST(:components AS jsonb), ARRAY[]::text[], :at, :at, 0, 'open') "
                "ON CONFLICT (signature) DO NOTHING RETURNING 1"
            ),
            {"sig": signature, "components": json.dumps(asdict(components)), "at": at},
        )
    ).first() is not None
    prior_row = (
        (
            await db.execute(
                text(
                    f"SELECT {SIGNATURE_COLUMNS} FROM {SCHEMA}.ops_failure_signature "  # noqa: S608
                    "WHERE signature = :sig FOR UPDATE"
                ),
                {"sig": signature},
            )
        )
        .mappings()
        .one()
    )
    prior = None if inserted else dict(prior_row)
    occurrence = (
        await db.execute(
            text(
                f"INSERT INTO {SCHEMA}.ops_failure_occurrence (run_id, signature, job_key, at) "  # noqa: S608
                "VALUES (:run, :sig, :job, :at) ON CONFLICT (run_id) DO NOTHING RETURNING 1"
            ),
            {"run": run.run_id, "sig": signature, "job": run.job_key, "at": at},
        )
    ).first()
    if occurrence is None:
        return None, []  # 같은 run을 이미 셌다(재처리) — 횟수·경보를 두 번 내지 않는다
    last_alert_at = (
        await db.execute(
            text(
                f"SELECT max(created_at) FROM {SCHEMA}.ops_alert_delivery "  # noqa: S608
                "WHERE signature = :sig AND status IN ('pending', 'sent', 'failed', 'disabled')"
            ),
            {"sig": signature},
        )
    ).scalar_one()
    now = datetime.now(UTC)
    decision = alert_decision(prior, last_alert_at, now, signature)
    reopen = prior is not None and prior["state"] == "resolved"
    row = (
        (
            await db.execute(
                text(
                    f"UPDATE {SCHEMA}.ops_failure_signature SET "  # noqa: S608
                    "job_keys = CASE WHEN CAST(:job AS text) = ANY(job_keys) THEN job_keys "
                    "ELSE array_append(job_keys, CAST(:job AS text)) END, "
                    "last_seen_at = GREATEST(last_seen_at, :at), count_total = count_total + 1, "
                    "last_run_id = :run, sample_message = COALESCE(:msg, sample_message), "
                    "state = CASE WHEN :reopen THEN 'open' ELSE state END, "
                    "ack_by = CASE WHEN :reopen THEN NULL ELSE ack_by END, "
                    "ack_at = CASE WHEN :reopen THEN NULL ELSE ack_at END, "
                    "ack_memo = CASE WHEN :reopen THEN NULL ELSE ack_memo END, "
                    f"updated_at = now() WHERE signature = :sig RETURNING {SIGNATURE_COLUMNS}"
                ),
                {
                    "sig": signature,
                    "job": run.job_key,
                    "at": at,
                    "run": run.run_id,
                    "msg": facts.message,
                    "reopen": reopen,
                },
            )
        )
        .mappings()
        .one()
    )
    delivery: dict[str, Any] | None = None
    alert: PendingAlert | None = None
    if decision is not None:
        await db.execute(
            text(
                f"INSERT INTO {SCHEMA}.ops_alert_delivery (signature, run_id, channel, status) "  # noqa: S608
                "VALUES (:sig, :run, :channel, :status) ON CONFLICT DO NOTHING"
            ),
            {"sig": signature, "run": run.run_id, "channel": CHANNEL, "status": decision},
        )
        delivery = {"channel": CHANNEL, "status": decision}
        if decision == "pending":
            alert = PendingAlert(
                signature=signature,
                run_id=run.run_id,
                job_key=run.job_key,
                reason=facts.reason,
                step_key=components.step_key_normalized or None,
                error_class=components.root_error_class or None,
            )
    return alert, [_signature_event(row, delivery)]


async def _resolve_job(db: AsyncConnection, job_key: str) -> list[dict[str, Any]]:
    """같은 job이 성공하면 그 job의 열린 서명은 `resolved`(§8). infra·사람 취소 서명은 job 성공과 무관하다."""
    rows = (
        (
            await db.execute(
                text(
                    f"UPDATE {SCHEMA}.ops_failure_signature SET state = 'resolved', "  # noqa: S608
                    "updated_at = now() WHERE CAST(:job AS text) = ANY(job_keys) "
                    "AND state IN ('open', 'acked') AND signature NOT LIKE 'infra:%' "
                    f"AND signature NOT LIKE 'CANCELED:manual:%' RETURNING {SIGNATURE_COLUMNS}"
                ),
                {"job": job_key},
            )
        )
        .mappings()
        .all()
    )
    return [_signature_event(row, None) for row in rows]


# 경보 전송(commit 뒤) ---------------------------------------------------------------
def alert_text(alert: PendingAlert) -> str:
    """첫 줄 `[pinvi] job · signature`(§8). 분류 코드만 — 예외 원문은 보내지 않는다."""
    lines = [f"[{APP_NAME}] {alert.job_key} · {alert.signature}", f"reason: {alert.reason}"]
    if alert.step_key:
        lines.append(f"step: {alert.step_key}")
    if alert.error_class:
        lines.append(f"error: {alert.error_class}")
    lines.append(f"run: {alert.run_id}")
    return OPS_REDACTOR.redact_text("\n".join(lines))


# 운영 경보 전송 계약 — common `telegram_request`(Map과 같은 발송기). 응답 본문·예외 원문은 저장하지 않고
# 분류 코드만 남긴다: HTTP 비200 `TELEGRAM_HTTP_<status>`, 연결·시간 초과 `TELEGRAM_NETWORK`,
# `ok`가 아님 `TELEGRAM_REJECTED`, JSON 아님 `TELEGRAM_BAD_RESPONSE`. 재시도는 전달 행의 sweeper가 정한다.
ALERT_MESSAGE_CHARS = 4000
ALERT_RESPONSE_BYTES = 64 * 1024


def _alert_policy() -> TelegramPolicy:
    return TelegramPolicy(
        timeout=settings.pinvi_telegram_timeout_seconds,
        size=ALERT_RESPONSE_BYTES,
        network="TELEGRAM_NETWORK",
        bad_json="TELEGRAM_BAD_RESPONSE",
        http_prefix="TELEGRAM_HTTP_",
    )


async def _send(alert: PendingAlert, http: httpx.AsyncClient | None = None) -> str | None:
    """보내고 실패 코드(UPPER_SNAKE)를 돌려준다. 성공이면 None.

    common `telegram_request`는 hook이 걸린 client를 거부한다(호출 로그 hook이 bot 경로를 남기지 않게) —
    hook 없는 전용 client를 이 전송에만 쓴다.
    """
    token = settings.kt_ops_telegram_bot_token
    chat = settings.kt_ops_telegram_chat_id
    if token is None or chat is None:
        return "NOT_CONFIGURED"
    owned = http is None
    client = http or httpx.AsyncClient(
        timeout=settings.pinvi_telegram_timeout_seconds,
        limits=httpx.Limits(max_connections=2, max_keepalive_connections=1),
        follow_redirects=False,
    )
    try:
        code = await telegram_request(
            client,
            token=token.get_secret_value(),
            chat_id=chat.get_secret_value(),
            message=alert_text(alert)[:ALERT_MESSAGE_CHARS],
            policy=_alert_policy(),
            api_base=settings.pinvi_telegram_api_base.rstrip("/"),
        )
    finally:
        if owned:
            await client.aclose()
    if code is None:
        return None
    return code if _ERROR_CODE.match(code) else "TELEGRAM_ERROR"


def _lease_code(at: datetime) -> str:
    # 0113에는 별도 예약 시각이 없다. pending 동안만 UTC 만료 시각을 고정 폭으로
    # 기록해 생성 시각(재시도 기준)과 실제 전송 시각을 보존한다.
    return at.astimezone(UTC).strftime("LEASE_%Y%m%d%H%M%S%f")


async def _claim(alert: PendingAlert, db: AsyncConnection) -> list[PendingAlert]:
    """후보 조회 뒤 리더가 바뀌어도 같은 회차를 한 번만 예약한다."""
    now = (await db.execute(text("SELECT now()"))).scalar_one()
    attempt = (
        await db.execute(
            text(
                f"UPDATE {SCHEMA}.ops_alert_delivery "  # noqa: S608
                "SET status = 'pending', attempts = attempts + 1, error_code = :lease "
                "WHERE signature = :sig AND run_id = :run AND channel = :channel "
                "AND attempts = :expected AND attempts < :maximum AND created_at > :deadline "
                "AND (status = 'failed' OR (status = 'pending' "
                "AND (error_code IS NULL OR error_code <= :cutoff))) RETURNING attempts"
            ),
            {
                "sig": alert.signature,
                "run": alert.run_id,
                "channel": CHANNEL,
                "expected": alert.attempts,
                "maximum": ALERT_MAX_ATTEMPTS,
                "deadline": now - ALERT_GIVE_UP_AFTER,
                "lease": _lease_code(now + ALERT_PENDING_TTL),
                "cutoff": _lease_code(now),
            },
        )
    ).scalar_one_or_none()
    return [] if attempt is None else [replace(alert, attempts=attempt)]


async def deliver(engine: AsyncEngine, alerts: Sequence[PendingAlert]) -> None:
    """`pending` 전달 행을 보내고 `sent`·`failed`로 바꾼다. 상태 갱신과 원장 이벤트는 한 transaction."""

    async def finish(db: AsyncConnection, alert: PendingAlert, result: DeliveryResult) -> bool:
        # 브리지와 같은 순서로 서명을 먼저 잠가 전달 이벤트가 직전 발생의
        # 커밋을 기다리고, 누적 건수를 읽은 뒤에는 새 발생이 앞지르지 못하게 한다.
        signature_row = (
            (
                await db.execute(
                    text(
                        f"SELECT {SIGNATURE_COLUMNS} FROM {SCHEMA}.ops_failure_signature "  # noqa: S608
                        "WHERE signature = :sig FOR NO KEY UPDATE"
                    ),
                    {"sig": alert.signature},
                )
            )
            .mappings()
            .first()
        )
        row = (
            (
                await db.execute(
                    text(
                        f"UPDATE {SCHEMA}.ops_alert_delivery SET "  # noqa: S608
                        "status = :status, error_code = :code, "
                        "sent_at = CASE WHEN :status = 'sent' THEN now() ELSE sent_at END "
                        "WHERE signature = :sig AND run_id = :run AND channel = :channel "
                        "AND attempts = :attempts AND status = 'pending' "
                        # 서명 잠금 대기 시간까지 포함해 갱신 시점의 UTC 시각을 _lease_code와 비교한다.
                        "AND error_code > ('LEASE_' || to_char("
                        "timezone('UTC', clock_timestamp()), 'YYYYMMDDHH24MISSUS')) "
                        "RETURNING status"
                    ),
                    {
                        "status": result.status,
                        "code": result.error,
                        "attempts": alert.attempts,
                        "sig": alert.signature,
                        "run": alert.run_id,
                        "channel": CHANNEL,
                    },
                )
            )
            .mappings()
            .first()
        )
        if row is None:
            return False
        if signature_row is not None:
            await emit_events(
                db,
                SCHEMA,
                [_signature_event(signature_row, {"channel": CHANNEL, "status": row["status"]})],
                redactor=OPS_REDACTOR,
            )
        if result.error:
            _log.warning("ops_console.alert_failed %s %s", alert.signature, result.error)
        return True

    for candidate in alerts:
        await process_alerts(engine, partial(_claim, candidate), _send, finish)


async def due_retries(engine: AsyncEngine, *, limit: int = 20) -> list[PendingAlert]:
    """sweeper 대상: TTL(5분)을 넘긴 `pending`과 backoff가 지난 `failed`(5회 미만, 하루 안)."""
    async with engine.begin() as db:
        now = (await db.execute(text("SELECT now()"))).scalar_one()
        cutoff = _lease_code(now)
        deadline = now - ALERT_GIVE_UP_AFTER
        await db.execute(
            text(
                f"UPDATE {SCHEMA}.ops_alert_delivery "  # noqa: S608
                "SET status = 'failed', error_code = 'DELIVERY_LEASE_EXPIRED' "
                "WHERE channel = :channel AND status = 'pending' "
                "AND (attempts >= :max OR created_at <= :deadline) "
                "AND (error_code IS NULL OR error_code <= :cutoff)"
            ),
            {
                "channel": CHANNEL,
                "max": ALERT_MAX_ATTEMPTS,
                "deadline": deadline,
                "cutoff": cutoff,
            },
        )
        rows = (
            (
                await db.execute(
                    text(
                        "SELECT d.signature, d.run_id, d.attempts, o.job_key, s.components "  # noqa: S608
                        f"FROM {SCHEMA}.ops_alert_delivery d "
                        f"JOIN {SCHEMA}.ops_failure_signature s ON s.signature = d.signature "
                        f"LEFT JOIN {SCHEMA}.ops_failure_occurrence o ON o.run_id = d.run_id "
                        "WHERE d.channel = :channel AND d.attempts < :max "
                        "AND d.created_at > :deadline AND ("
                        "(d.status = 'pending' AND (d.error_code IS NULL OR d.error_code <= :cutoff) "
                        "AND d.created_at < now() - make_interval(secs => :ttl)) "
                        # n번 시도한 실패의 다음 시각: 생성 + min(n시간, 5분 x (2^n - 1)) — 5·15·35·75분…
                        "OR (d.status = 'failed' AND d.created_at + LEAST("
                        "interval '1 hour' * d.attempts, "
                        "interval '5 minutes' * (power(2, d.attempts) - 1)) < now())) "
                        "ORDER BY d.created_at LIMIT :limit"
                    ),
                    {
                        "channel": CHANNEL,
                        "max": ALERT_MAX_ATTEMPTS,
                        "deadline": deadline,
                        "ttl": ALERT_PENDING_TTL.total_seconds(),
                        "cutoff": cutoff,
                        "limit": limit,
                    },
                )
            )
            .mappings()
            .all()
        )
    alerts = []
    for row in rows:
        components = row["components"] if isinstance(row["components"], dict) else {}
        alerts.append(
            PendingAlert(
                signature=row["signature"],
                run_id=row["run_id"],
                job_key=row["job_key"] or "",
                attempts=row["attempts"],
                reason=components.get("failure_reason") or "",
                step_key=components.get("step_key_normalized") or None,
                error_class=components.get("root_error_class") or None,
            )
        )
    return alerts


# 읽기 모양 ------------------------------------------------------------------------
def view_state(state: AlertState, mute_until: datetime | None, now: datetime) -> AlertState:
    """저장 상태 + 음소거 시각 → 화면 상태(open·acked·muted·resolved)."""
    if mute_until is not None and mute_until > now and state != "resolved":
        return "muted"
    return state


def failure_allowed_actions(
    state: str, *, caller: ActionAccess, acked: bool = False
) -> list[OpsAllowedAction]:
    # PinVi는 확인과 음소거를 독립 저장한다. 확인 후에도 음소거·해제할 수 있다.
    items = common_failure_actions(caller, "muted" if state == "muted" else "open")
    return [
        item.model_copy(update={"disabled_reason": "ALREADY_ACKED"})
        if item.action == "failure.ack" and (acked or state == "acked")
        else item
        for item in items
    ]


def signature_view(
    row: Mapping[Any, Any],
    *,
    count_24h: int,
    delivery: Mapping[str, Any] | None,
    include_text: bool,
    caller: ActionAccess,
    now: datetime | None = None,
) -> OpsFailureSignature:
    now = now or datetime.now(UTC)
    components = row["components"] if isinstance(row["components"], dict) else {}
    state = view_state(row["state"], row["mute_until"], now)
    ack = None
    if include_text and row["ack_at"] is not None:
        ack = OpsFailureAck(
            by=row["ack_by"] or "",
            at=row["ack_at"],
            memo=row["ack_memo"] if include_text else None,
        )
    return OpsFailureSignature(
        signature=row["signature"],
        state=state,
        job_keys=list(row["job_keys"] or []),
        reason=components.get("failure_reason") or "",
        step_key=components.get("step_key_normalized") or None,
        error_class=components.get("root_error_class") or None,
        sqlstate=components.get("sqlstate") or None,
        upstream=components.get("upstream") or None,
        first_seen_at=row["first_seen_at"],
        last_seen_at=row["last_seen_at"],
        count_24h=count_24h,
        count_total=int(row["count_total"]),
        last_run_id=row["last_run_id"],
        sample_message=row["sample_message"] if include_text else None,
        ack=ack,
        mute_until=row["mute_until"] if row["mute_until"] and row["mute_until"] > now else None,
        delivery=(
            None
            if delivery is None
            else OpsAlertDelivery(
                channel=delivery["channel"],
                status=delivery["status"],
                at=delivery["sent_at"] or delivery["created_at"],
                error_code=None if delivery["status"] == "pending" else delivery["error_code"],
            )
        ),
        allowed_actions=failure_allowed_actions(
            state, caller=caller, acked=row["state"] == "acked"
        ),
    )
