"""공용 운영 콘솔 파이프라인 읽기 — 개요·Dagster 카탈로그·job·실행·정체·스케줄·실패 서명(common ops console §4.4~§4.8a).

- **외부 원천 순서(§5.6)**: Dagster를 읽는 응답은 `live_cursor`를 **먼저** 읽고 그다음 Dagster를 읽는다. 원장만 읽는
  응답(실패 서명)은 같은 REPEATABLE READ snapshot에서 cursor와 행을 읽는다.
- **원천 상태(§2.1-3)**: Dagster를 못 읽으면 가짜 0을 내지 않는다 — 그 칸은 null·빈 목록이고 `meta.sources`에
  `dagster: unavailable`(분류 코드)를 둔다. 실행 상세처럼 Dagster가 전부인 응답은 503 problem이다.
- **scope(§4.10)**: Dagster 응답의 run은 PinVi 위치·저장소만 남긴다. job_key가 PinVi 위치가 아니면 없는 것과 같다.
- **정체 추정(§7.3)**: DB 활동(`ops_monitor` 함수 — Manager 외부 선행)·procstat 수집기가 PinVi에 아직 없어 `postgres`·
  `procstat` 원천은 `unavailable`이고 추정은 `UNKNOWN`(low)이다. `suspected`는 경과 > `dagster/max_runtime`(없으면 600초)만
  본다 — "10분 무이벤트 + 활동 증거 없음" 절은 활동 증거 원천이 없어 판정하지 않는다(오탐 방지).
- 7일 통계·최근 20회·트리거 분포는 원장 `ops_run_summary`(브리지가 run 종료 때 쓴다)에서 계산한다. Dagster를 job마다
  조회하지 않는다.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from typing import Any

from kortravelcommon.dagster_diagnostics import TERMINAL_RUN_STATUSES, step_status
from kortravelcommon.dagster_ops import supports_full_reexecution
from kortravelcommon.dagster_run_scope import matches_run_events
from kortravelcommon.ops.action_handler import ActionAccess
from kortravelcommon.ops.action_store import ACTION_VISIBLE_SQL
from kortravelcommon.ops.cursor import CursorTampered, query_fingerprint
from kortravelcommon.ops.dagster_actions import DagsterActions, switch_allowed_actions
from kortravelcommon.ops.dagster_bridge import DagsterUnavailable, DeferBridgeRun
from kortravelcommon.ops.dagster_events import EventCursorError, matches_event, next_event_cursor
from kortravelcommon.ops.log_query import read_log_rows
from kortravelcommon.ops.models import (
    OpsAllowedAction,
    OpsCatalogJob,
    OpsCatalogMissing,
    OpsCodeLocation,
    OpsDagsterCatalog,
    OpsDependencyStatus,
    OpsFailureChainException,
    OpsFailureChainRun,
    OpsFailureChainStep,
    OpsFailureSignature,
    OpsJobAsset,
    OpsJobDetail,
    OpsJobDurationPoint,
    OpsJobFailureCause,
    OpsJobPolicy,
    OpsJobRetryPolicy,
    OpsJobScheduleRef,
    OpsJobStats7d,
    OpsOverviewAction,
    OpsOverviewData,
    OpsOverviewRun,
    OpsOverviewRuns,
    OpsOverviewSignature,
    OpsOverviewSignatures,
    OpsRun,
    OpsRunDetail,
    OpsRunEvent,
    OpsRunFailure,
    OpsRunListItem,
    OpsRunStallSummary,
    OpsRunStripItem,
    OpsRunTrigger,
    OpsScheduleFlags,
    OpsScheduleItem,
    OpsSourceStatus,
    OpsStallEstimate,
    OpsStallLastEventEvidence,
    OpsStep,
    OpsStepAttempt,
    OpsTickSummary,
    OpsTriggerCount,
)
from kortravelcommon.ops.signature import failure_components, root_error_class
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection

from app.core.ops_console import OPS_REDACTOR, SCHEMA
from app.db import session as db_session
from app.services import ops_dagster, ops_failures, ops_registry
from app.services.ops_console_read import ACTION_LOST_SQL, BadQuery, _ledger, cursor_codec
from app.services.ops_dagster import PINVI_DAGSTER_REPOSITORY_NAME

TERMINAL = TERMINAL_RUN_STATUSES
# GraphQL 조회 조건이다. 1.13.35의 `SUSPENDED`는 옛 host가 모르는 값이라 넣지 않는다(조회 전체가 거절된다).
ACTIVE_STATUSES = ("QUEUED", "NOT_STARTED", "STARTING", "STARTED", "CANCELING")
DEFAULT_STALL_SECONDS = 600  # common `STALLED_RUN_THRESHOLD_SECONDS`
ASSET_JOB_PREFIX = "__ASSET_JOB"
STRIP_RUNS = 20
TREND_RUNS = 50
OVERVIEW_PREVIEW = 5
_LEVELS = ("DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL")


class NotFound(LookupError):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


class SourceDown(RuntimeError):
    """응답 전체가 외부 원천에 달린 경우(503 problem)."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


@dataclass
class Result[T]:
    data: T
    sources: list[OpsSourceStatus] = field(default_factory=list)
    live_cursor: str | None = None
    ledger_id: str | None = None
    next_cursor: str | None = None


def _now() -> datetime:
    return datetime.now(UTC)


def ok(name: str) -> OpsSourceStatus:
    return OpsSourceStatus(name=name, status="ok", checked_at=_now())


def unavailable(name: str, reason: str) -> OpsSourceStatus:
    return OpsSourceStatus(name=name, status="unavailable", checked_at=_now(), reason=reason)


async def _live() -> tuple[str, str]:
    async with db_session.engine.connect() as conn:
        return await _ledger(conn)


async def dagster(operation: str, variables: Mapping[str, Any]) -> dict[str, Any]:
    executor = ops_dagster.request_executor()
    if executor is None:
        raise _Down("NOT_CONFIGURED")
    try:
        return dict(await executor.execute(operation, variables))
    except ValueError:
        raise
    except Exception as exc:
        raise _Down(ops_dagster.unavailable_reason(exc)) from exc


class _Down(Exception):
    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


def job_key_of(job_name: str) -> str:
    return f"{ops_dagster.location_name()}:{job_name}"


def job_name_of(job_key: str) -> str | None:
    location, sep, name = job_key.partition(":")
    if not sep or location != ops_dagster.location_name() or not name:
        return None
    return name


def _ms(seconds: float | None) -> int | None:
    return None if seconds is None else int(seconds * 1000)


def _elapsed_ms(started: datetime | None, ended: datetime | None, now: datetime) -> int | None:
    if started is None:
        return None
    return max(0, int(((ended or now) - started).total_seconds() * 1000))


def max_runtime_seconds(tags: Mapping[str, str]) -> int | None:
    raw = tags.get("dagster/max_runtime")
    try:
        value = int(float(raw)) if raw is not None else None
    except ValueError:
        return None
    return value if value and value > 0 else None


def stall_summary(
    status: str, tags: Mapping[str, str], started: datetime | None, now: datetime
) -> OpsRunStallSummary | None:
    if status in TERMINAL:
        return None
    limit = max_runtime_seconds(tags)
    threshold = limit or DEFAULT_STALL_SECONDS
    elapsed = _elapsed_ms(started, None, now)
    return OpsRunStallSummary(
        suspected=elapsed is not None and elapsed > threshold * 1000,
        basis="max_runtime" if limit else "default_threshold",
        threshold_ms=threshold * 1000,
    )


# 동작 판정(§4.3 allowed_actions) ----------------------------------------------------
def run_allowed_actions(
    run: dict[str, Any], *, replacement: bool, caller: ActionAccess
) -> list[OpsAllowedAction]:
    """공용 상태·권한 판정에 원본 실행당 재실행 1회 제한을 더한다."""
    controls = DagsterActions(ops_dagster.location_name(), PINVI_DAGSTER_REPOSITORY_NAME)
    items = controls.run_allowed(caller, run)
    return [
        item.model_copy(update={"disabled_reason": "ALREADY_REEXECUTED"})
        if item.action == "run.reexecute" and replacement and item.disabled_reason is None
        else item
        for item in items
    ]


def instigator_allowed_actions(
    kind: str, status: str, *, caller: ActionAccess | None
) -> list[OpsAllowedAction]:
    if caller is None:
        return []
    enabled = switch_allowed_actions(caller, kind, status)
    # PinVi는 권한이 있는 반대 방향도 비활성 사유와 함께 표시한다.
    if status == "RUNNING":
        return caller.allowed(f"{kind}.start", "ALREADY_RUNNING") + enabled
    if status == "STOPPED":
        return enabled + caller.allowed(f"{kind}.stop", "ALREADY_STOPPED")
    return []


def has_app_state(run: Mapping[str, Any]) -> bool:
    """전체 재실행 불가(common `supports_full_reexecution`의 제약 — 선택 범위·파티션·lineage)."""
    return not supports_full_reexecution(dict(run), ops_dagster.tag_map(run).keys())


async def has_replacement(run_id: str) -> str | None:
    """이 run을 원본으로 하는 대체 run(재실행)의 id."""
    data = await dagster(
        "KtOpsRuns",
        {"filter": {"tags": [{"key": ops_dagster.SOURCE_RUN_TAG, "value": run_id}]}, "limit": 5},
    )
    for item in _runs(data):
        return str(item["runId"])
    return None


def _runs(data: Mapping[str, Any]) -> list[dict[str, Any]]:
    result = data.get("runsOrError") or {}
    if result.get("__typename") != "Runs":
        raise _Down(str(result.get("__typename") or "NO_RESULT").upper()[:64])
    return [
        r
        for r in result.get("results") or []
        if isinstance(r, dict) and ops_dagster.run_in_scope(r)
    ]


# 스케줄·센서 ------------------------------------------------------------------------
def _error_code(error: Any) -> str | None:
    if isinstance(error, Mapping) and error.get("className"):
        return ops_dagster.unavailable_reason(Exception(str(error["className"])))
    return None


def _tick(state: Mapping[str, Any] | None) -> OpsTickSummary | None:
    ticks = (state or {}).get("ticks") or []
    if not ticks or not isinstance(ticks[0], Mapping):
        return None
    tick = ticks[0]
    run_ids = tick.get("runIds") or []
    error = tick.get("error")
    return OpsTickSummary(
        status=str(tick.get("status") or "UNKNOWN"),
        at=ops_failures.ts(tick.get("timestamp")),
        run_id=str(run_ids[0]) if run_ids else None,
        error_code=(
            ops_dagster.unavailable_reason(Exception(str(error["className"])))
            if isinstance(error, Mapping) and error.get("className")
            else None
        ),
    )


def _status(value: Any) -> str:
    return "RUNNING" if value == "RUNNING" else "STOPPED"


def schedule_items_from_location(
    data: Mapping[str, Any], *, caller: ActionAccess | None = None
) -> list[OpsScheduleItem]:
    """`KtOpsLocation` 응답 → 스케줄·센서 행(브리지 instigator 이벤트와 REST가 같은 변환을 쓴다)."""
    repo = _repository(data)
    items: list[OpsScheduleItem] = []
    for schedule in repo.get("schedules") or []:
        state = schedule.get("scheduleState") or {}
        status = _status(state.get("status"))
        default = schedule.get("defaultStatus")
        tick = _tick(state)
        future = ((schedule.get("futureTicks") or {}).get("results") or [{}])[0] or {}
        items.append(
            OpsScheduleItem(
                name=str(schedule["name"]),
                kind="schedule",
                code_location=ops_dagster.location_name(),
                repository=PINVI_DAGSTER_REPOSITORY_NAME,
                job_key=job_key_of(schedule["pipelineName"])
                if schedule.get("pipelineName")
                else None,
                status=status,
                default_status=_status(default) if default else None,
                cron=schedule.get("cronSchedule"),
                timezone=schedule.get("executionTimezone"),
                flags=OpsScheduleFlags(
                    override=bool(default) and _status(default) != status,
                    overdue=status == "RUNNING" and tick is None,
                ),
                holds=[],
                last_tick=tick,
                next_tick_at=ops_failures.ts(future.get("timestamp"))
                if status == "RUNNING"
                else None,
                src_ver=_src_ver(tick),
                allowed_actions=instigator_allowed_actions("schedule", status, caller=caller),
            )
        )
    for sensor in repo.get("sensors") or []:
        state = sensor.get("sensorState") or {}
        status = _status(state.get("status"))
        default = sensor.get("defaultStatus")
        tick = _tick(state)
        targets = [
            t.get("pipelineName") for t in sensor.get("targets") or [] if isinstance(t, Mapping)
        ]
        # 센서 다음 평가 = 마지막 tick + 최소 간격. Dagster `nextTick`은 시간 창 없이 그 센서의 tick 이력을 읽어
        # 공유 `job_ticks`에서 statement timeout을 부른다(ETL `test_ops_dagster_tick_window.py`가 막는다).
        interval = sensor.get("minIntervalSeconds")
        next_tick_at = (
            tick.at + timedelta(seconds=int(interval))
            if tick is not None and tick.at is not None and isinstance(interval, int | float)
            else None
        )
        items.append(
            OpsScheduleItem(
                name=str(sensor["name"]),
                kind="sensor",
                code_location=ops_dagster.location_name(),
                repository=PINVI_DAGSTER_REPOSITORY_NAME,
                job_key=job_key_of(targets[0]) if len(targets) == 1 and targets[0] else None,
                status=status,
                default_status=_status(default) if default else None,
                flags=OpsScheduleFlags(
                    override=bool(default) and _status(default) != status,
                    overdue=status == "RUNNING" and tick is None,
                ),
                holds=[],
                last_tick=tick,
                next_tick_at=next_tick_at if status == "RUNNING" else None,
                src_ver=_src_ver(tick),
                allowed_actions=instigator_allowed_actions("sensor", status, caller=caller),
            )
        )
    return items


def _src_ver(tick: OpsTickSummary | None) -> str:
    return f"{tick.at.timestamp():.3f}" if tick and tick.at else "0"


def _repository(data: Mapping[str, Any]) -> dict[str, Any]:
    repo = data.get("repositoryOrError") or {}
    if repo.get("__typename") != "Repository":
        raise _Down(_typename_code(repo.get("__typename")))
    location = repo.get("location") or {}
    if location.get("name") != ops_dagster.location_name():
        raise _Down("LOCATION_MISMATCH")
    return dict(repo)


def _typename_code(typename: Any) -> str:
    return {
        "RepositoryNotFoundError": "REPOSITORY_NOT_FOUND",
        "PythonError": "DAGSTER_PYTHON_ERROR",
    }.get(str(typename), "NO_RESULT")


async def schedules(*, caller: ActionAccess) -> Result[list[OpsScheduleItem]]:
    live, ledger_id = await _live()
    try:
        items = schedule_items_from_location(await dagster("KtOpsLocation", {}), caller=caller)
        source = ok("dagster")
    except _Down as exc:
        items, source = [], unavailable("dagster", exc.reason)
    return Result(items, [source], live, ledger_id)


# 원장 집계 -------------------------------------------------------------------------
async def _job_stats(conn: AsyncConnection, job_key: str | None) -> dict[str, OpsJobStats7d]:
    rows = (
        await conn.execute(
            text(
                "SELECT job_key, count(*) AS runs, "  # noqa: S608
                "avg((status = 'SUCCESS')::int)::float AS success_rate, "
                "avg(duration_ms)::float AS avg_ms, "
                "percentile_cont(0.95) WITHIN GROUP (ORDER BY duration_ms) AS p95_ms "
                f"FROM {_q('ops_run_summary')} WHERE ended_at > now() - interval '7 days' "
                "AND (CAST(:job AS text) IS NULL OR job_key = CAST(:job AS text)) GROUP BY job_key"
            ),
            {"job": job_key},
        )
    ).mappings()
    return {
        r["job_key"]: OpsJobStats7d(
            runs=int(r["runs"]),
            success_rate=round(float(r["success_rate"]), 4)
            if r["success_rate"] is not None
            else None,
            avg_ms=int(r["avg_ms"]) if r["avg_ms"] is not None else None,
            p95_ms=int(r["p95_ms"]) if r["p95_ms"] is not None else None,
        )
        for r in rows
    }


def _empty_stats() -> OpsJobStats7d:
    return OpsJobStats7d(runs=0, success_rate=None, avg_ms=None, p95_ms=None)


def _q(table: str) -> str:
    return f"{SCHEMA}.{table}"


async def _strips(conn: AsyncConnection) -> dict[str, list[OpsRunStripItem]]:
    rows = (
        await conn.execute(
            text(
                "SELECT job_key, run_id, status, started_at, duration_ms FROM ("  # noqa: S608
                "SELECT *, row_number() OVER (PARTITION BY job_key ORDER BY ended_at DESC NULLS LAST, "
                f"run_id DESC) AS rn FROM {_q('ops_run_summary')}) t WHERE rn <= :n "
                "ORDER BY job_key, ended_at ASC NULLS FIRST, run_id ASC"
            ),
            {"n": STRIP_RUNS},
        )
    ).mappings()
    out: dict[str, list[OpsRunStripItem]] = {}
    for r in rows:
        out.setdefault(r["job_key"], []).append(
            OpsRunStripItem(
                run_id=r["run_id"],
                status=r["status"],
                started_at=r["started_at"],
                duration_ms=r["duration_ms"],
            )
        )
    return out


_OPEN = "state = 'open' AND (mute_until IS NULL OR mute_until <= now())"  # 화면 상태 open


async def _open_signatures_by_job(conn: AsyncConnection) -> dict[str, int]:
    rows = await conn.execute(
        text(
            f"SELECT j AS job_key, count(*) FROM {_q('ops_failure_signature')}, "  # noqa: S608
            f"unnest(job_keys) AS j WHERE {_OPEN} AND signature NOT LIKE 'CANCELED:manual:%' "
            "GROUP BY j"
        )
    )
    return {str(r[0]): int(r[1]) for r in rows}


# 카탈로그 ---------------------------------------------------------------------------
async def catalog() -> Result[OpsDagsterCatalog]:
    live, ledger_id = await _live()
    try:
        data = await dagster("KtOpsLocation", {})
        repo = _repository(data)
        source = ok("dagster")
    except _Down as exc:
        return Result(
            OpsDagsterCatalog(locations=[]), [unavailable("dagster", exc.reason)], live, ledger_id
        )
    async with db_session.engine.connect() as conn:
        stats = await _job_stats(conn, None)
        strips = await _strips(conn)
        open_by_job = await _open_signatures_by_job(conn)
    entry = data.get("workspaceLocationEntryOrError") or {}
    load_error = (entry.get("locationOrLoadError") or {}) if isinstance(entry, Mapping) else {}
    schedules_by_job: dict[str, list[Mapping[str, Any]]] = {}
    for schedule in repo.get("schedules") or []:
        schedules_by_job.setdefault(str(schedule.get("pipelineName")), []).append(schedule)
    registered = ops_registry.registered_job_names()
    sensor_jobs = {
        str(target.get("pipelineName"))
        for sensor in repo.get("sensors") or []
        for target in sensor.get("targets") or []
        if target.get("pipelineName")
    }
    jobs = []
    for job in repo.get("jobs") or []:
        name = str(job.get("name") or "")
        if not name or not job.get("isJob") or name.startswith(ASSET_JOB_PREFIX):
            continue
        key = job_key_of(name)
        job_schedules = schedules_by_job.get(name, [])
        next_runs = [
            ops_failures.ts(
                ((s.get("futureTicks") or {}).get("results") or [{}])[0].get("timestamp")
            )
            for s in job_schedules
            if (s.get("scheduleState") or {}).get("status") == "RUNNING"
        ]
        upcoming = [t for t in next_runs if t is not None]
        jobs.append(
            OpsCatalogJob(
                job_key=key,
                name=name,
                label=None,
                last_runs=strips.get(key, []),
                stats_7d=stats.get(key, _empty_stats()),
                next_run_at=min(upcoming) if upcoming else None,
                schedule_names=[str(s["name"]) for s in job_schedules],
                open_signatures=open_by_job.get(key, 0),
                registered=name in registered,
                description=_description(job.get("description")),
                # 자동 시작 방식(schedule·sensor). 빈 목록은 수동 실행만.
                triggers=(["schedule"] if job_schedules else [])
                + (["sensor"] if name in sensor_jobs else []),
            )
        )
    location = OpsCodeLocation(
        name=ops_dagster.location_name(),
        load_status=str(entry.get("loadStatus") or "UNKNOWN"),
        error_code=(
            _error_code(load_error) if load_error.get("__typename") == "PythonError" else None
        ),
        updated_at=ops_failures.ts(entry.get("updatedTimestamp")),
        jobs=jobs,
        asset_count=len(repo.get("assetNodes") or []),
        schedule_count=len(repo.get("schedules") or []),
        sensor_count=len(repo.get("sensors") or []),
        assets_stale=None,
        dagster_version=_version(data.get("version")),
        missing=_missing(repo),
    )
    return Result(OpsDagsterCatalog(locations=[location]), [source], live, ledger_id)


def _description(value: Any) -> str | None:
    """코드 정의 설명 — 가린 뒤 공백을 접고 300자(공용 계약 상한)로 자른다."""
    if not isinstance(value, str):
        return None
    text = " ".join(OPS_REDACTOR.redact_text(value).split())
    return text[:300] or None


def _version(value: Any) -> str | None:
    return value[:64] if isinstance(value, str) and value else None


def _missing(repo: Mapping[str, Any]) -> list[OpsCatalogMissing]:
    """정적 등록부(`ops_registry`)에 있는데 이 위치에 적재되지 않은 정의(parity G9)."""

    def names(key: str) -> set[str]:
        return {str(item.get("name")) for item in repo.get(key) or [] if item.get("name")}

    assets = {
        "/".join(str(part) for part in path)
        for node in repo.get("assetNodes") or []
        if (path := (node.get("assetKey") or {}).get("path"))
    }
    return [
        OpsCatalogMissing(kind=kind, name=name)
        for kind, name in ops_registry.missing_definitions(
            jobs=names("jobs"),
            schedules=names("schedules"),
            sensors=names("sensors"),
            assets=assets,
        )
    ]


# job 상세 ---------------------------------------------------------------------------
async def job_detail(job_key: str) -> Result[OpsJobDetail]:
    name = job_name_of(job_key)
    if name is None:
        raise NotFound("JOB_NOT_FOUND")
    live, ledger_id = await _live()
    job: Mapping[str, Any] | None = None
    repo: Mapping[str, Any] = {}
    try:
        repo = _repository(await dagster("KtOpsLocation", {}))
        job = next((j for j in repo.get("jobs") or [] if j.get("name") == name), None)
        source = ok("dagster")
        if job is None:
            raise NotFound("JOB_NOT_FOUND")
    except _Down as exc:
        source = unavailable("dagster", exc.reason)
    async with db_session.engine.connect() as conn:
        stats = (await _job_stats(conn, job_key)).get(job_key)
        trend_rows = (
            (
                await conn.execute(
                    text(
                        "SELECT run_id, started_at, duration_ms, status FROM "  # noqa: S608
                        f"{_q('ops_run_summary')} WHERE job_key = :job "
                        "ORDER BY ended_at DESC NULLS LAST, run_id DESC LIMIT :n"
                    ),
                    {"job": job_key, "n": TREND_RUNS},
                )
            )
            .mappings()
            .all()
        )
        trigger_rows = (
            await conn.execute(
                text(
                    f"SELECT trigger_kind, count(*) FROM {_q('ops_run_summary')} "  # noqa: S608
                    "WHERE job_key = :job AND ended_at > now() - interval '30 days' "
                    "GROUP BY trigger_kind ORDER BY count(*) DESC, trigger_kind"
                ),
                {"job": job_key},
            )
        ).all()
        cause_rows = (
            (
                await conn.execute(
                    text(
                        "SELECT s.signature, s.state, s.mute_until, s.components, s.last_seen_at, "  # noqa: S608
                        "count(o.run_id) AS n FROM "
                        f"{_q('ops_failure_signature')} s JOIN {_q('ops_failure_occurrence')} o "
                        "ON o.signature = s.signature AND o.job_key = :job "
                        "AND o.at > now() - interval '30 days' "
                        "GROUP BY s.signature ORDER BY n DESC, s.signature LIMIT 20"
                    ),
                    {"job": job_key},
                )
            )
            .mappings()
            .all()
        )
        failure_total = int(
            (
                await conn.execute(
                    text(
                        f"SELECT count(*) FROM {_q('ops_failure_occurrence')} "  # noqa: S608
                        "WHERE job_key = :job AND at > now() - interval '30 days'"
                    ),
                    {"job": job_key},
                )
            ).scalar_one()
        )
    if job is None and not trend_rows and source.status == "ok":
        raise NotFound("JOB_NOT_FOUND")
    now = _now()
    tags = {
        str(t["key"]): str(t.get("value") or "")
        for t in (job or {}).get("tags") or []
        if isinstance(t, Mapping) and t.get("key")
    }
    max_runtime = max_runtime_seconds(tags)
    retries = tags.get("dagster/max_retries")
    schedule_refs = [
        OpsJobScheduleRef(
            name=str(s["name"]),
            cron=s.get("cronSchedule"),
            timezone=s.get("executionTimezone"),
            status=_status((s.get("scheduleState") or {}).get("status")),
        )
        for s in repo.get("schedules") or []
        if s.get("pipelineName") == name
    ]
    assets = [
        OpsJobAsset(
            asset_key="/".join(str(p) for p in (a.get("assetKey") or {}).get("path") or []),
            description=_description(a.get("description")),
        )
        for a in repo.get("assetNodes") or []
        if name in (a.get("jobNames") or [])
    ]
    detail = OpsJobDetail(
        job_key=job_key,
        name=name,
        description=(job or {}).get("description"),
        location=ops_dagster.location_name(),
        policy=OpsJobPolicy(
            concurrency_key=tags.get("dagster/concurrency_key"),
            tags=tags,
            max_runtime_ms=max_runtime * 1000 if max_runtime else None,
            retry=(
                OpsJobRetryPolicy(max_retries=int(retries), delay_ms=None)
                if retries is not None and retries.isdigit()
                else None
            ),
            schedules=schedule_refs,
        ),
        stats_7d=stats or _empty_stats(),
        duration_trend=[
            OpsJobDurationPoint(
                run_id=r["run_id"],
                started_at=r["started_at"],
                duration_ms=r["duration_ms"],
                status=r["status"],
            )
            for r in reversed(trend_rows)
        ],
        failure_causes=[
            OpsJobFailureCause(
                signature=r["signature"],
                count=int(r["n"]),
                state=ops_failures.view_state(r["state"], r["mute_until"], now),
                error_class=(r["components"] or {}).get("root_error_class") or None,
                step_key=(r["components"] or {}).get("step_key_normalized") or None,
                last_seen_at=r["last_seen_at"],
            )
            for r in cause_rows
        ],
        trigger_distribution=[OpsTriggerCount(kind=str(k), count=int(n)) for k, n in trigger_rows],
        failure_total=failure_total,
        resource_usage_provided=False,  # procstat 수집기(§7.2)가 없다 — 원천 미제공(구역 없음)
        assets=assets,
        allowed_actions=[],
    )
    return Result(detail, [source], live, ledger_id)


# 실행 목록 ---------------------------------------------------------------------------
def _trigger(tags: Mapping[str, str], parent: str | None) -> OpsRunTrigger:
    kind, name = ops_failures.trigger_of(tags, parent)
    return OpsRunTrigger(kind=kind, name=name)


async def list_runs(
    *,
    job_key: str | None,
    status: str | None,
    signature: str | None,
    started_from: datetime | None,
    started_to: datetime | None,
    page_size: int,
    cursor: str | None,
) -> Result[list[OpsRunListItem]]:
    """Dagster `runsOrError`(진행 중 포함, run id 역순) + 원장 서명. cursor는 Dagster runId를 서명해 감싼다."""
    filters = {
        "job_key": job_key,
        "status": status,
        "signature": signature,
        "started_from": started_from.isoformat() if started_from else None,
        "started_to": started_to.isoformat() if started_to else None,
    }
    fp = query_fingerprint(["run_id:desc"], filters)
    after: str | None = None
    if cursor is not None:
        try:
            after = str(cursor_codec().decode(cursor, kind="dagster.runs", fingerprint=fp))
        except (CursorTampered, ValueError, TypeError) as exc:
            raise BadQuery("CURSOR_TAMPERED") from exc
    live, ledger_id = await _live()
    flt: dict[str, Any] = {}
    if job_key is not None:
        name = job_name_of(job_key)
        if name is None:
            return Result([], [ok("dagster")], live, ledger_id)
        flt["pipelineName"] = name
    if status is not None:
        flt["statuses"] = [status]
    if started_from is not None:
        flt["createdAfter"] = started_from.timestamp()
    if started_to is not None:
        flt["createdBefore"] = started_to.timestamp()
    if signature is not None:
        async with db_session.engine.connect() as conn:
            ids = (
                (
                    await conn.execute(
                        text(
                            f"SELECT run_id FROM {_q('ops_failure_occurrence')} "  # noqa: S608
                            "WHERE signature = :sig ORDER BY at DESC LIMIT 500"
                        ),
                        {"sig": signature},
                    )
                )
                .scalars()
                .all()
            )
        if not ids:
            return Result([], [ok("dagster")], live, ledger_id)
        flt["runIds"] = list(ids)
    variables: dict[str, Any] = {"filter": flt, "limit": page_size + 1}
    if after is not None:
        variables["cursor"] = after
    try:
        data = await dagster("KtOpsRuns", variables)
        result = data.get("runsOrError") or {}
        if result.get("__typename") != "Runs":
            raise _Down(str(result.get("__typename") or "NO_RESULT").upper()[:64])
        raw = [r for r in result.get("results") or [] if isinstance(r, dict)]
    except _Down as exc:
        return Result([], [unavailable("dagster", exc.reason)], live, ledger_id)
    more = len(raw) > page_size
    page = raw[:page_size]
    next_cursor = (
        cursor_codec().encode(kind="dagster.runs", fingerprint=fp, key=str(page[-1]["runId"]))
        if more and page
        else None
    )
    scoped = [r for r in page if ops_dagster.run_in_scope(r)]
    signatures = await _summary_signatures([str(r["runId"]) for r in scoped])
    items = []
    for r in scoped:
        tags = ops_dagster.tag_map(r)
        started = ops_failures.ts(r.get("startTime"))
        ended = ops_failures.ts(r.get("endTime"))
        items.append(
            OpsRunListItem(
                run_id=str(r["runId"]),
                job_key=job_key_of(str(r["jobName"])),
                status=r["status"],
                started_at=started,
                ended_at=ended,
                duration_ms=_elapsed_ms(started, ended, _now()) if ended else None,
                trigger=_trigger(tags, tags.get("dagster/parent_run_id")),
                signature=signatures.get(str(r["runId"])),
            )
        )
    return Result(items, [ok("dagster")], live, ledger_id, next_cursor)


async def _summary_signatures(run_ids: Sequence[str]) -> dict[str, str]:
    if not run_ids:
        return {}
    async with db_session.engine.connect() as conn:
        rows = await conn.execute(
            text(
                f"SELECT run_id, signature FROM {_q('ops_run_summary')} "  # noqa: S608
                "WHERE run_id = ANY(:ids) AND signature IS NOT NULL"
            ),
            {"ids": list(run_ids)},
        )
        return {str(r[0]): str(r[1]) for r in rows}


# 실행 상세 ---------------------------------------------------------------------------
async def fetch_scoped_run(run_id: str) -> dict[str, Any]:
    """PinVi 위치의 run. 없거나 위치 밖이면 `NotFound`, Dagster 불통이면 `SourceDown`."""
    try:
        data = await dagster("KtOpsRunDetail", {"runId": run_id})
    except _Down as exc:
        raise SourceDown(exc.reason) from exc
    run = data.get("runOrError")
    if not isinstance(run, dict):
        raise SourceDown("NO_RESULT")
    if run.get("__typename") == "RunNotFoundError":
        raise NotFound("RUN_NOT_FOUND")
    if run.get("__typename") != "Run":
        raise SourceDown(_typename_code(run.get("__typename")))
    if not ops_dagster.run_in_scope(run, expected_run_id=run_id):
        raise NotFound("RUN_NOT_FOUND")  # 다른 앱 run은 없는 것과 같다(§4.10)
    return dict(run)


def _steps(run: Mapping[str, Any]) -> list[OpsStep]:
    steps = []
    for stat in run.get("stepStats") or []:
        if not isinstance(stat, Mapping) or not stat.get("stepKey"):
            continue
        status = step_status(stat.get("status")) or "PENDING"
        markers = [m for m in stat.get("attempts") or [] if isinstance(m, Mapping)]
        attempts = [
            OpsStepAttempt(
                n=i + 1,
                started_at=ops_failures.ts(m.get("startTime")),
                ended_at=ops_failures.ts(m.get("endTime")),
                status=status if i == len(markers) - 1 else "FAILED",
            )
            for i, m in enumerate(markers)
        ]
        steps.append(
            OpsStep(
                step_key=str(stat["stepKey"]),
                status=status,
                started_at=ops_failures.ts(stat.get("startTime")),
                ended_at=ops_failures.ts(stat.get("endTime")),
                attempts=attempts,
            )
        )
    return steps


def failure_chain(
    run: Mapping[str, Any],
    facts: ops_failures.FailureFacts,
    steps: Sequence[OpsStep],
    *,
    include_text: bool,
) -> OpsRunFailure:
    chain: list[Any] = [
        OpsFailureChainRun(level="run", code=facts.reason, at=ops_failures.ts(run.get("endTime")))
    ]
    if facts.step_key:
        step = next((s for s in steps if s.step_key == facts.step_key), None)
        chain.append(
            OpsFailureChainStep(
                level="step",
                step_key=facts.step_key,
                attempt=len(step.attempts) if step and step.attempts else None,
                at=facts.at,
            )
        )
    if facts.error is not None:
        components = failure_components(
            code_location=ops_dagster.location_name(),
            job_name=str(run.get("jobName") or ""),
            failure_reason=facts.reason,
            error=ops_failures.chain_stack(facts.error),
            app_prefixes=ops_failures.APP_PREFIXES,
        )
        chain.append(
            OpsFailureChainException(
                level="exception",
                class_=root_error_class(facts.error) or "UnknownError",
                message=facts.message if include_text else None,
                app_frame=components.app_frame or None,
                sqlstate=None,
            )
        )
    return OpsRunFailure(reason=facts.reason, chain=chain)


async def run_detail(
    run_id: str, *, caller: ActionAccess, include_text: bool
) -> Result[OpsRunDetail]:
    live, ledger_id = await _live()
    run = await fetch_scoped_run(run_id)
    now = _now()
    tags = ops_dagster.tag_map(run)
    status = str(run["status"])
    started = ops_failures.ts(run.get("startTime"))
    ended = ops_failures.ts(run.get("endTime"))
    steps = _steps(run)
    failure = None
    replacement: str | None = None
    try:
        if status in ("FAILURE", "CANCELED"):
            events = await ops_failures.fetch_failure_events(_RequestGraphQL(), run_id)
            facts = ops_failures.failure_facts(status, tags, events)
            failure = failure_chain(run, facts, steps, include_text=include_text)
        if status == "FAILURE":
            replacement = await has_replacement(run_id)
    except _Down as exc:
        raise SourceDown(exc.reason) from exc
    except (DeferBridgeRun, DagsterUnavailable) as exc:
        # 브리지의 실행 보류는 REST에서 부분 결과 없이 조회 실패로 응답한다.
        raise SourceDown("RUN_EVENTS_INVALID") from exc
    async with db_session.engine.connect() as conn:
        signature = (
            await conn.execute(
                text(f"SELECT signature FROM {_q('ops_run_summary')} WHERE run_id = :run"),  # noqa: S608
                {"run": run_id},
            )
        ).scalar_one_or_none()
        same = None
        if signature:
            same = int(
                (
                    await conn.execute(
                        text(
                            f"SELECT count(*) FROM {_q('ops_failure_occurrence')} "  # noqa: S608
                            "WHERE signature = :sig AND at > now() - interval '30 days'"
                        ),
                        {"sig": signature},
                    )
                ).scalar_one()
            )
    limit = max_runtime_seconds(tags)
    # 누가 실행했는지는 로그를 볼 수 있고 그 계정의 작업 기록도 볼 수 있을 때만 준다.
    show_actor = include_text and caller.can_audit(tags.get("kortravel/actor", ""))
    detail = OpsRunDetail(
        run=OpsRun(
            run_id=run_id,
            job_key=job_key_of(str(run["jobName"])),
            status=status,
            created_at=ops_failures.ts(run.get("creationTime")),
            started_at=started,
            ended_at=ended,
            elapsed_ms=_elapsed_ms(started, ended, now),
            max_runtime_ms=limit * 1000 if limit else None,
            trigger=_trigger(tags, run.get("parentRunId")),
            parent_run_id=run.get("parentRunId"),
            root_run_id=run.get("rootRunId"),
            attempt=ops_failures.attempt_of(tags),
            tags={
                k: OPS_REDACTOR.redact_text(v)
                for k, v in tags.items()
                if show_actor or k not in {"kortravel/actor", "kortravel/action_id"}
            },
            process=None,
        ),
        steps=steps,
        stall=stall_summary(status, tags, started, now),
        failure=failure,
        signature=signature,
        same_signature_count_30d=same,
        event_cursor=None,
        allowed_actions=run_allowed_actions(
            run, replacement=replacement is not None, caller=caller
        ),
    )
    return Result(detail, [ok("dagster")], live, ledger_id)


class _RequestGraphQL:
    """`ops_failures.fetch_failure_events`에 REST executor를 넘기는 얇은 대리(불통은 `_Down`)."""

    async def execute(self, operation: str, variables: Mapping[str, Any]) -> dict[str, Any]:
        return await dagster(operation, variables)


async def run_events(
    run_id: str,
    *,
    min_level: str | None,
    step_key: Sequence[str] | None,
    errors_only: bool,
    page_size: int,
    cursor: str | None,
) -> Result[list[OpsRunEvent]]:
    """Dagster event log(정본 — 원장에 복제하지 않는다). cursor는 Dagster cursor를 서명해 감싼다."""
    fp = query_fingerprint(
        ["storage:asc"],
        {
            "run_id": run_id,
            "min_level": min_level,
            "step_key": sorted(set(step_key)) if step_key else None,
            "errors_only": errors_only,
        },
    )
    after: str | None = None
    if cursor is not None:
        try:
            after = str(cursor_codec().decode(cursor, kind="dagster.events", fingerprint=fp))
        except (CursorTampered, ValueError, TypeError) as exc:
            raise BadQuery("CURSOR_TAMPERED") from exc
    await fetch_scoped_run(run_id)
    rank = _LEVELS.index(min_level) if min_level in _LEVELS else 0
    items: list[OpsRunEvent] = []
    position = after
    seen: set[str] = {after} if after is not None else set()
    allowed_levels = _LEVELS[rank:]
    steps = frozenset(step_key or ())
    try:
        for _ in range(5):  # 거른 뒤 빈 쪽이 이어지면 몇 쪽 더 읽는다
            data = await dagster(
                "KtOpsRunLogs", {"runId": run_id, "afterCursor": position, "limit": page_size}
            )
            conn = data.get("logsForRun")
            if not isinstance(conn, Mapping):
                raise SourceDown("RUN_EVENTS_INVALID")
            if conn.get("__typename") == "RunNotFoundError":
                raise NotFound("RUN_NOT_FOUND")
            if conn.get("__typename") != "EventConnection":
                raise SourceDown(_typename_code(conn.get("__typename")))
            events = conn.get("events")
            if not isinstance(events, list) or not matches_run_events(events, run_id):
                raise SourceDown("RUN_EVENTS_INVALID")
            start = position or "0"
            position = next_event_cursor(
                after=position, has_more=conn.get("hasMore"), cursor=conn.get("cursor")
            )
            if position is not None:
                if position in seen:
                    raise SourceDown("RUN_EVENTS_CURSOR_UNAVAILABLE")
                seen.add(position)
            for i, event in enumerate(events):
                step = event.get("stepKey")
                if step is not None and not isinstance(step, str):
                    raise SourceDown("RUN_EVENTS_INVALID")
                level = str(event.get("level") or "INFO").upper()
                level = level if level in _LEVELS else "INFO"
                failed = event.get("__typename") in ("ExecutionStepFailureEvent", "RunFailureEvent")
                if not matches_event(
                    level=level,
                    allowed_levels=allowed_levels,
                    step=step,
                    steps=steps,
                    errors_only=errors_only,
                    failed=failed,
                ):
                    continue
                at = ops_failures.ms_ts(event.get("timestamp"))
                if at is None:
                    continue
                message = event.get("message")
                items.append(
                    OpsRunEvent(
                        log_id=f"{run_id[:8]}:{_digest(start)}:{i}",
                        at=at,
                        level=level,
                        step_key=step,
                        event=str(event.get("eventType") or event.get("__typename") or "EVENT"),
                        message=OPS_REDACTOR.redact_text(str(message))[:2048] if message else None,
                    )
                )
            if items or position is None:
                break
    except EventCursorError as exc:
        raise SourceDown("RUN_EVENTS_CURSOR_UNAVAILABLE") from exc
    except _Down as exc:
        raise SourceDown(exc.reason) from exc
    next_cursor = (
        cursor_codec().encode(kind="dagster.events", fingerprint=fp, key=position)
        if position is not None
        else None
    )
    # 원본 위치가 짧아도 서명·인코딩 뒤 다음 요청의 쿼리 제한을 넘을 수 있다.
    if next_cursor is not None and len(next_cursor) > 2048:
        raise SourceDown("RUN_EVENTS_CURSOR_UNAVAILABLE")
    return Result(items, [ok("dagster")], next_cursor=next_cursor)


def _digest(value: str) -> str:
    import hashlib

    return hashlib.sha256(value.encode("utf-8")).hexdigest()[:8]


async def run_stall(run_id: str) -> Result[OpsStallEstimate]:
    """§7.3 — DB 활동·procstat 원천이 없어 `UNKNOWN`(low). 마지막 활동 근거는 step 시각(run 시작 포함)."""
    run = await fetch_scoped_run(run_id)
    status = str(run["status"])
    now = _now()
    sources = [
        ok("dagster"),
        unavailable("postgres", "OPS_MONITOR_MISSING"),
        unavailable("procstat", "NOT_DEPLOYED"),
    ]
    if status in TERMINAL:
        return Result(
            OpsStallEstimate(suspected=False, estimate=None, confidence=None, evidence=[]), sources
        )
    tags = ops_dagster.tag_map(run)
    started = ops_failures.ts(run.get("startTime"))
    marks: list[tuple[datetime, str | None]] = []
    if started is not None:
        marks.append((started, None))
    for stat in run.get("stepStats") or []:
        for key in ("startTime", "endTime"):
            moment = ops_failures.ts(stat.get(key))
            if moment is not None:
                marks.append((moment, str(stat.get("stepKey") or "") or None))
    last = max(marks, key=lambda m: m[0]) if marks else None
    summary = stall_summary(status, tags, started, now)
    return Result(
        OpsStallEstimate(
            suspected=bool(summary and summary.suspected),
            estimate="UNKNOWN",
            confidence="low",
            evidence=[
                OpsStallLastEventEvidence(
                    kind="last_event",
                    at=last[0] if last else None,
                    age_ms=int((now - last[0]).total_seconds() * 1000) if last else None,
                    step_key=last[1] if last else None,
                )
            ],
        ),
        sources,
    )


# 실패 서명 ---------------------------------------------------------------------------
_STATE_FILTER = {
    "open": "s.state = 'open' AND (s.mute_until IS NULL OR s.mute_until <= now())",
    "acked": "s.state = 'acked' AND (s.mute_until IS NULL OR s.mute_until <= now())",
    "muted": "s.state <> 'resolved' AND s.mute_until > now()",
    "resolved": "s.state = 'resolved'",
}

_DELIVERY_LATERAL = (
    "LEFT JOIN LATERAL (SELECT channel, status, created_at, sent_at, error_code FROM "  # noqa: S608
    f"{SCHEMA}.ops_alert_delivery d WHERE d.signature = s.signature "
    "ORDER BY d.created_at DESC LIMIT 1) dl ON true"
)
_COUNT_24H = (
    f"(SELECT count(*) FROM {SCHEMA}.ops_failure_occurrence o "  # noqa: S608
    "WHERE o.signature = s.signature AND o.at > now() - interval '24 hours') AS count_24h"
)


def _signature_select() -> str:
    cols = ", ".join(f"s.{c.strip()}" for c in ops_failures.SIGNATURE_COLUMNS.split(","))
    return (  # 식별자·조각은 모듈 상수뿐이다(입력 없음)
        f"SELECT {cols}, {_COUNT_24H}, dl.channel AS d_channel, dl.status AS d_status, "  # noqa: S608
        "dl.created_at AS d_created_at, dl.sent_at AS d_sent_at, dl.error_code AS d_error_code "
        f"FROM {_q('ops_failure_signature')} s {_DELIVERY_LATERAL}"
    )


def _view(
    row: Mapping[Any, Any], *, include_text: bool, caller: ActionAccess
) -> OpsFailureSignature:
    delivery = (
        None
        if row["d_status"] is None
        else {
            "channel": row["d_channel"],
            "status": row["d_status"],
            "created_at": row["d_created_at"],
            "sent_at": row["d_sent_at"],
            "error_code": row["d_error_code"],
        }
    )
    return ops_failures.signature_view(
        row,
        count_24h=int(row["count_24h"]),
        delivery=delivery,
        include_text=include_text,
        caller=caller,
    )


async def list_failures(
    *,
    include_canceled: bool,
    state: str | None,
    page_size: int,
    cursor: str | None,
    include_text: bool,
    caller: ActionAccess,
) -> Result[list[OpsFailureSignature]]:
    fp = query_fingerprint(
        ["last_seen_at:desc", "signature:desc"],
        {"include_canceled": include_canceled, "state": state},
    )
    after = None
    if cursor is not None:
        try:
            at_raw, ident = cursor_codec().decode(cursor, kind="failures", fingerprint=fp)
            after = (datetime.fromisoformat(str(at_raw)), str(ident))
        except (CursorTampered, ValueError, TypeError) as exc:
            raise BadQuery("CURSOR_TAMPERED") from exc
    where = ["true"]
    if not include_canceled:
        where.append("s.signature NOT LIKE 'CANCELED:manual:%'")
    if state is not None:
        where.append(_STATE_FILTER[state])
    sql = f"{_signature_select()} WHERE {' AND '.join(where)}"
    async with db_session.engine.connect() as conn:
        conn = await conn.execution_options(isolation_level="REPEATABLE READ")
        async with conn.begin():
            live, ledger_id = await _ledger(conn)
            rows, more = await read_log_rows(
                conn,
                sql,
                {},
                at_column="s.last_seen_at",
                key_column="s.signature",
                after=after,
                page_size=page_size,
            )
    next_cursor = None
    if more:
        last = rows[-1]._mapping
        next_cursor = cursor_codec().encode(
            kind="failures",
            fingerprint=fp,
            key=[last["last_seen_at"].isoformat(), last["signature"]],
        )
    items = [_view(row._mapping, include_text=include_text, caller=caller) for row in rows]
    return Result(items, [], live, ledger_id, next_cursor)


async def failure_detail(
    signature: str, *, include_text: bool, caller: ActionAccess
) -> Result[OpsFailureSignature]:
    """서명 하나(common UI `FailureSignatureDetail`의 `data`). 발생 run 목록은 `GET dagster/runs?signature=`."""
    async with db_session.engine.connect() as conn:
        conn = await conn.execution_options(isolation_level="REPEATABLE READ")
        async with conn.begin():
            live, ledger_id = await _ledger(conn)
            row = (
                (
                    await conn.execute(
                        text(f"{_signature_select()} WHERE s.signature = :sig"), {"sig": signature}
                    )
                )
                .mappings()
                .first()
            )
            if row is None:
                raise NotFound("SIGNATURE_NOT_FOUND")
    return Result(
        _view(row, include_text=include_text, caller=caller),
        [],
        live,
        ledger_id,
    )


# 개요 -------------------------------------------------------------------------------
async def overview(
    *, audit: bool = False, audit_actor: str | None = None
) -> Result[OpsOverviewData]:
    """`audit_actor`를 주면 최근 작업은 그 계정의 것만 준다(`ActionAccess.audit_actor`)."""
    live, ledger_id = await _live()
    now = _now()
    running: OpsOverviewRuns | None = None
    stalled: OpsOverviewRuns | None = None
    dagster_health: OpsDependencyStatus
    try:
        data = await dagster(
            "KtOpsRuns", {"filter": {"statuses": list(ACTIVE_STATUSES)}, "limit": 200}
        )
        runs = _runs(data)
        overview_runs = []
        stalled_runs = []
        for r in runs:
            tags = ops_dagster.tag_map(r)
            started = ops_failures.ts(r.get("startTime"))
            item = OpsOverviewRun(
                run_id=str(r["runId"]),
                job_key=job_key_of(str(r["jobName"])),
                status=r["status"],
                started_at=started,
                elapsed_ms=_elapsed_ms(started, None, now),
            )
            overview_runs.append(item)
            summary = stall_summary(str(r["status"]), tags, started, now)
            if summary is not None and summary.suspected:
                stalled_runs.append(item)
        running = OpsOverviewRuns(count=len(overview_runs), items=overview_runs[:OVERVIEW_PREVIEW])
        stalled = OpsOverviewRuns(count=len(stalled_runs), items=stalled_runs[:OVERVIEW_PREVIEW])
        source = ok("dagster")
        dagster_health = OpsDependencyStatus(name="dagster", status="ok", checked_at=now)
    except _Down as exc:
        source = unavailable("dagster", exc.reason)
        dagster_health = OpsDependencyStatus(
            name="dagster", status="unavailable", checked_at=now, reason=exc.reason
        )
    async with db_session.engine.connect() as conn:
        open_count = int(
            (
                await conn.execute(
                    text(
                        f"SELECT count(*) FROM {_q('ops_failure_signature')} "  # noqa: S608
                        f"WHERE {_OPEN} AND signature NOT LIKE 'CANCELED:manual:%'"
                    )
                )
            ).scalar_one()
        )
        open_rows = (
            (
                await conn.execute(
                    text(
                        f"SELECT s.signature, s.job_keys, s.last_seen_at, s.state, s.mute_until, "  # noqa: S608
                        f"{_COUNT_24H} FROM {_q('ops_failure_signature')} s WHERE "
                        f"{_STATE_FILTER['open']} AND s.signature NOT LIKE 'CANCELED:manual:%' "
                        "ORDER BY s.last_seen_at DESC LIMIT :n"
                    ),
                    {"n": OVERVIEW_PREVIEW},
                )
            )
            .mappings()
            .all()
        )
        action_rows = (
            (
                (
                    await conn.execute(
                        text(
                            "SELECT action_id::text AS action_id, action, target_kind, target_id, "  # noqa: S608
                            f"CASE WHEN {ACTION_LOST_SQL} THEN 'unknown' ELSE result END AS result, "
                            f"actor, created_at FROM {_q('ops_action')} "
                            f"WHERE (state = 'done' OR {ACTION_LOST_SQL}) "
                            f"AND {ACTION_VISIBLE_SQL} ORDER BY created_at DESC LIMIT 10"
                        ),
                        {"audit_actor": audit_actor},
                    )
                )
                .mappings()
                .all()
            )
            if audit
            else []
        )
    data_out = OpsOverviewData(
        provided=[
            "open_signatures",
            "running_runs",
            "stalled_runs",
            "dependencies",
            *(["recent_actions"] if audit else []),
        ],
        open_signatures=OpsOverviewSignatures(
            count=open_count,
            items=[
                OpsOverviewSignature(
                    signature=r["signature"],
                    job_keys=list(r["job_keys"] or []),
                    count_24h=int(r["count_24h"]),
                    last_seen_at=r["last_seen_at"],
                    state=ops_failures.view_state(r["state"], r["mute_until"], now),
                )
                for r in open_rows
            ],
        ),
        running_runs=running,
        stalled_runs=stalled,
        sla_exceeded_datasets=None,  # 데이터셋 레지스트리(datasets capability)는 PinVi에 없다
        dependencies=[
            dagster_health,
            OpsDependencyStatus(name="postgres", status="ok", checked_at=now),
        ],
        host_pressure=None,  # 호스트 지표(P3, Manager 외부 선행)
        recent_actions=[
            OpsOverviewAction(
                action_id=r["action_id"],
                action=r["action"],
                target={"kind": r["target_kind"], "id": r["target_id"]},
                result=r["result"],
                actor=r["actor"],
                at=r["created_at"],
            )
            for r in action_rows
        ]
        if audit
        else None,
    )
    return Result(data_out, [source, ok("postgres")], live, ledger_id)
