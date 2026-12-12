"""공용 운영 콘솔 파이프라인 화면 payload 모델 — common UI `ops-contract-pipeline.ts`(common PR #122)의 사본.

정본은 common이다(설계 `docs/architecture/ops-console.md` §4.4~§4.8a, 설계 JSON에 없는 개요·job 상세·실행 이벤트는
TS 파일이 임시 정본). PinVi가 고정한 common py(0.1.0.dev8)에는 이 Pydantic 모델이 아직 없어 **같은 이름·같은
필드**로 여기 둔다. common py가 정본 모델을 내면 핀을 올리는 PR이 이 파일을 지우고 common import로 바꾼다.
TS 타입 `OpsX`는 Python 모델 `OpsX`(이름 그대로) — 화면이 필드 이름으로 읽으므로 필드는 한 글자도 바꾸지 않는다
(`class`처럼 Python 예약어는 alias). TS의 인라인 객체 타입은 이름을 붙인 모델(`OpsScheduleFlags` 등)이다.
"""

from __future__ import annotations

from typing import Literal

from kortravelcommon.ops.models import ActionResult, ActionTarget, AllowedAction, Instant
from pydantic import BaseModel, ConfigDict, Field

OpsRunStatus = Literal[
    "QUEUED", "NOT_STARTED", "STARTING", "STARTED", "CANCELING", "SUCCESS", "FAILURE", "CANCELED"
]
OpsStepStatus = Literal["PENDING", "RUNNING", "RETRYING", "SUCCEEDED", "FAILED", "SKIPPED"]
OpsScheduleStatus = Literal["RUNNING", "STOPPED"]
OpsAlertState = Literal["open", "acked", "muted", "resolved"]
OpsDeliveryStatus = Literal["sent", "failed", "suppressed", "disabled", "pending"]
OpsRunEventLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]
OpsStallEstimateCode = Literal[
    "LOCK_WAIT",
    "IDLE_IN_TX",
    "DB_ACTIVE",
    "UPSTREAM_WAIT",
    "CPU_BOUND",
    "NO_PROCESS",
    "SLOT_WAIT",
    "UNKNOWN",
]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", populate_by_name=True)


# §4.4 Dagster 카탈로그 -----------------------------------------------------------
class OpsRunStripItem(_Model):
    run_id: str
    status: OpsRunStatus
    started_at: Instant | None
    duration_ms: int | None


class OpsJobStats7d(_Model):
    runs: int
    success_rate: float | None
    avg_ms: int | None
    p95_ms: int | None


class OpsCatalogJob(_Model):
    job_key: str
    name: str
    label: str | None = None
    last_runs: list[OpsRunStripItem]
    stats_7d: OpsJobStats7d
    next_run_at: Instant | None
    schedule_names: list[str]
    open_signatures: int


class OpsCodeLocation(_Model):
    name: str
    load_status: str
    error_code: str | None
    updated_at: Instant | None
    jobs: list[OpsCatalogJob]
    asset_count: int
    schedule_count: int
    sensor_count: int
    assets_stale: int | None


class OpsDagsterCatalog(_Model):
    locations: list[OpsCodeLocation]


# §4.5 실행 상세 ------------------------------------------------------------------
class OpsRunTrigger(_Model):
    kind: str  # schedule·sensor·manual·reexecution(+ PinVi: backfill)
    name: str | None = None


class OpsRunProcess(_Model):
    container: str | None
    pid: int | None
    host: str | None


class OpsRun(_Model):
    run_id: str
    job_key: str
    status: OpsRunStatus
    created_at: Instant | None
    started_at: Instant | None
    ended_at: Instant | None
    elapsed_ms: int | None
    max_runtime_ms: int | None
    trigger: OpsRunTrigger | None
    parent_run_id: str | None
    root_run_id: str | None
    attempt: int | None
    tags: dict[str, str]
    process: OpsRunProcess | None


class OpsStepAttempt(_Model):
    n: int
    started_at: Instant | None
    ended_at: Instant | None
    status: OpsStepStatus
    error_class: str | None = None


class OpsStep(_Model):
    step_key: str
    status: OpsStepStatus
    started_at: Instant | None
    ended_at: Instant | None
    attempts: list[OpsStepAttempt]


class OpsRunStallSummary(_Model):
    suspected: bool
    basis: str
    threshold_ms: int | None


class OpsFailureChainRun(_Model):
    level: Literal["run"] = "run"
    code: str
    at: Instant | None


class OpsFailureChainStep(_Model):
    level: Literal["step"] = "step"
    step_key: str
    attempt: int | None
    at: Instant | None


class OpsFailureChainException(_Model):
    level: Literal["exception"] = "exception"
    class_: str = Field(alias="class")
    message: str | None = None
    app_frame: str | None = None
    sqlstate: str | None = None


class OpsFailureChainUpstream(_Model):
    level: Literal["upstream"] = "upstream"
    call_id: str
    target: str
    operation: str | None = None
    status: int | None
    result_code: str | None = None
    quota_state: str | None = None


OpsFailureChainLink = (
    OpsFailureChainRun | OpsFailureChainStep | OpsFailureChainException | OpsFailureChainUpstream
)


class OpsRunFailure(_Model):
    reason: str
    chain: list[OpsFailureChainLink]


class OpsRunDetail(_Model):
    run: OpsRun
    steps: list[OpsStep]
    stall: OpsRunStallSummary | None
    failure: OpsRunFailure | None
    signature: str | None
    same_signature_count_30d: int | None
    event_cursor: str | None
    allowed_actions: list[AllowedAction]


class OpsStallPgActivityEvidence(_Model):
    kind: Literal["pg_activity"] = "pg_activity"
    pid: int
    state: str | None
    wait_event_type: str | None
    wait_event: str | None
    blocked_by: list[int]
    xact_age_ms: int | None
    query_fingerprint: str | None


class OpsStallLastEventEvidence(_Model):
    kind: Literal["last_event"] = "last_event"
    at: Instant | None
    age_ms: int | None
    step_key: str | None


class OpsStallEstimate(_Model):
    suspected: bool
    estimate: OpsStallEstimateCode | None
    confidence: Literal["high", "medium", "low"] | None
    evidence: list[OpsStallPgActivityEvidence | OpsStallLastEventEvidence]


class OpsRunEvent(_Model):
    log_id: str
    at: Instant
    level: OpsRunEventLevel
    step_key: str | None
    event: str
    message: str | None = None


class OpsRunEventList(_Model):
    items: list[OpsRunEvent]


# §4.6 실패 서명 ------------------------------------------------------------------
class OpsFailureAck(_Model):
    by: str
    at: Instant
    memo: str | None = None


class OpsAlertDelivery(_Model):
    channel: str
    status: OpsDeliveryStatus
    at: Instant | None
    error_code: str | None


class OpsFailureSignature(_Model):
    signature: str
    state: OpsAlertState
    job_keys: list[str]
    reason: str
    step_key: str | None
    error_class: str | None
    sqlstate: str | None
    upstream: str | None
    first_seen_at: Instant
    last_seen_at: Instant
    count_24h: int
    count_total: int
    last_run_id: str | None
    sample_message: str | None = None
    ack: OpsFailureAck | None
    mute_until: Instant | None
    delivery: OpsAlertDelivery | None
    allowed_actions: list[AllowedAction]


class OpsFailureList(_Model):
    items: list[OpsFailureSignature]


class OpsFailureOccurrence(_Model):
    """서명 상세의 발생 run(PinVi — 설계 §4.1 "발생 run 목록 포함"의 모양, TS 미정)."""

    run_id: str
    job_key: str
    at: Instant


class OpsFailureSignatureDetail(_Model):
    """`GET {ops}/failures/{signature}` — 서명 + 최근 발생 run(최대 50)."""

    signature: OpsFailureSignature
    occurrences: list[OpsFailureOccurrence]


# §4.8a 스케줄·센서 ---------------------------------------------------------------
class OpsScheduleHold(_Model):
    kind: str
    reason_code: str
    since: Instant | None
    until: Instant | None
    source: str


class OpsTickSummary(_Model):
    status: str
    at: Instant | None
    run_id: str | None
    error_code: str | None


class OpsScheduleFlags(_Model):
    override: bool
    overdue: bool


class OpsScheduleItem(_Model):
    name: str
    kind: Literal["schedule", "sensor"]
    job_key: str | None
    status: OpsScheduleStatus
    default_status: OpsScheduleStatus | None
    cron: str | None = None
    timezone: str | None = None
    flags: OpsScheduleFlags
    holds: list[OpsScheduleHold]
    last_tick: OpsTickSummary | None
    next_tick_at: Instant | None
    src_ver: str
    allowed_actions: list[AllowedAction]


class OpsScheduleList(_Model):
    items: list[OpsScheduleItem]


# job 상세(설계 미정 — TS가 임시 정본) ------------------------------------------------
class OpsJobRetryPolicy(_Model):
    max_retries: int
    delay_ms: int | None
    backoff: str | None = None


class OpsJobScheduleRef(_Model):
    name: str
    cron: str | None
    timezone: str | None
    status: OpsScheduleStatus


class OpsJobPolicy(_Model):
    concurrency_key: str | None
    tags: dict[str, str]
    max_runtime_ms: int | None
    retry: OpsJobRetryPolicy | None
    schedules: list[OpsJobScheduleRef]


class OpsJobDurationPoint(_Model):
    run_id: str
    started_at: Instant | None
    duration_ms: int | None
    status: OpsRunStatus


class OpsJobFailureCause(_Model):
    signature: str
    count: int
    state: OpsAlertState | None = None
    error_class: str | None = None
    step_key: str | None = None
    last_seen_at: Instant | None = None


class OpsJobResourcePoint(_Model):
    run_id: str
    started_at: Instant | None
    max_cpu_pct_per_core: float | None
    max_rss_bytes: int | None


class OpsTriggerCount(_Model):
    kind: str
    count: int


class OpsJobAsset(_Model):
    asset_key: str
    stale: bool | None = None


class OpsJobDetail(_Model):
    job_key: str
    name: str
    label: str | None = None
    description: str | None = None
    location: str
    policy: OpsJobPolicy
    stats_7d: OpsJobStats7d | None
    duration_trend: list[OpsJobDurationPoint]
    failure_causes: list[OpsJobFailureCause]
    trigger_distribution: list[OpsTriggerCount]
    resource_usage: list[OpsJobResourcePoint] | None
    assets: list[OpsJobAsset]
    allowed_actions: list[AllowedAction]


class OpsRunListItem(_Model):
    run_id: str
    job_key: str
    status: OpsRunStatus
    started_at: Instant | None
    ended_at: Instant | None
    duration_ms: int | None
    trigger: OpsRunTrigger | None
    signature: str | None


class OpsRunList(_Model):
    items: list[OpsRunListItem]


# 운영 개요(설계 미정 — TS가 임시 정본) ------------------------------------------------
class OpsOverviewRun(_Model):
    run_id: str
    job_key: str
    status: OpsRunStatus
    started_at: Instant | None
    elapsed_ms: int | None


class OpsOverviewHost(_Model):
    host: str
    cpu_pct: float | None
    mem_used_bytes: int | None
    mem_total_bytes: int | None
    io_some_avg10: float | None
    sampled_at: Instant | None


class OpsOverviewAction(_Model):
    action_id: str
    action: str
    target: ActionTarget
    result: ActionResult
    actor: str
    at: Instant


class OpsDependencyHealth(_Model):
    name: str
    status: Literal["ok", "stale", "unavailable"]
    checked_at: Instant | None
    reason: str | None = None


class OpsOverviewSignature(_Model):
    signature: str
    job_keys: list[str]
    count_24h: int
    last_seen_at: Instant
    state: OpsAlertState


class OpsOverviewSignatures(_Model):
    count: int
    items: list[OpsOverviewSignature]


class OpsOverviewRuns(_Model):
    count: int
    items: list[OpsOverviewRun]


class OpsOverviewDataset(_Model):
    dataset_key: str
    label: str
    state: Literal["fresh", "due", "stale", "failing", "unknown"]


class OpsOverviewDatasets(_Model):
    count: int
    items: list[OpsOverviewDataset]


class OpsOverviewData(_Model):
    open_signatures: OpsOverviewSignatures | None
    running_runs: OpsOverviewRuns | None
    stalled_runs: OpsOverviewRuns | None
    sla_exceeded_datasets: OpsOverviewDatasets | None
    dependencies: list[OpsDependencyHealth] | None
    host_pressure: list[OpsOverviewHost] | None
    recent_actions: list[OpsOverviewAction] | None
