"""보존기한 자동 파기 예약 실행(ADR-083).

API 프로세스 안 worker가 `pinvi_retention_auto_check_interval_seconds`마다 깨어, KST로 그날의 실행 시각
(기본 04:45)이 지났고 그날의 예약 영수증이 없으면 한 번 실행한다.

- **하루 한 번**: `retention_runs`의 부분 unique(`schedule_date` WHERE trigger='schedule')가 보장한다. worker가
  여럿(uvicorn workers)이거나 재기동해도 같은 날 두 번 지우지 않는다. 막힌 날(kill-switch·precheck)도 실패 영수증을
  남겨 그날은 다시 시도하지 않는다.
- **승인 없이는 지우지 않는다**: 관리자가 가장 최근 예약 dry-run 영수증을 승인(`POST /admin/retention/runs/{id}/approve`,
  감사 기록 `retention.schedule_approve`)하고 `pinvi_retention_approval_min_wait_hours`(기본 24시간)가 지나야 실제로
  지운다. 그 전에는 매일 dry-run 영수증(후보 건수·처리 범위)만 남긴다. 복원·복제한 DB라도 승인 행이 없으면 지우지 않는다.
  예약 실행의 감사 행위자는 그 승인자다.
- **굳은 `executing` 정리**: 실행마다 먼저 `pinvi_retention_stale_executing_hours`(기본 6시간) 넘게 `executing`인 영수증을
  `failed`(`STALE_EXECUTING`)로 바꾼다 — 프로세스가 도중에 죽거나 취소되면 남는 행이고, 그대로 두면 이후 실행이 모두 막힌다.
- **범위**: `scope="all"`(PII 익명화·탈퇴 회원 콘텐츠·메일/동의/권리 요청 기록·위치 확인자료) 뒤 프로필 사진 파일
  삭제, 그다음 휴지통 정리(30일 지난 여행·첨부 파일). 휴지통 정리는 실행 한 번에 묶음 상한이 있어 남은 것은 다음
  날 이어 한다.
- **로그에는 건수만** 남긴다. 사용자 식별자·이메일은 남기지 않는다. 관리자 감사 기록(`admin_audit_log`)은 사람
  행위자가 있어야 하므로 예약 실행은 `retention_runs` 영수증이 증적이다.
"""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import AsyncIterator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager, suppress
from datetime import UTC, date, datetime, timedelta
from typing import Any, Literal
from zoneinfo import ZoneInfo

from fastapi import FastAPI
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.logging import get_logger
from app.services.admin_retention import (
    RetentionExecutionError,
    create_retention_dry_run,
    execute_retention,
    finalize_avatar_purge,
    patch_retention_run_result,
    record_retention_run_failure,
    record_scheduled_retention_refusal,
    recover_stale_executing_runs,
)
from app.services.attachment_retention import execute_attachment_retention

log = get_logger("retention.schedule")

KST = ZoneInfo("Asia/Seoul")
SCHEDULED_ACCESS_REASON = "예약 자동 파기(ADR-083)"
#: 한 번 실행에서 휴지통 정리를 반복하는 상한(묶음 20건 x 50 = 1,000 객체). 남은 것은 다음 날 이어 한다.
ATTACHMENT_RETENTION_MAX_BATCHES = 50
_ATTACHMENT_COUNT_KEYS = (
    "expired_trips_started",
    "retired_references",
    "objects_deleted",
    "objects_failed",
    "trips_deleted",
    "objects_verified",
    "verification_failed",
)

ScheduleOutcome = Literal[
    "disabled", "not_due", "already_ran", "dry_run", "waiting", "executed", "refused"
]
SessionFactory = Callable[[], AbstractAsyncContextManager[AsyncSession]]


def schedule_date_for(now: datetime) -> date | None:
    """`now`가 그날 KST 실행 시각을 지났으면 그 KST 날짜, 아니면 None."""
    settings = get_settings()
    local = now.astimezone(KST)
    due = local.replace(
        hour=settings.pinvi_retention_auto_execute_hour_kst,
        minute=settings.pinvi_retention_auto_execute_minute_kst,
        second=0,
        microsecond=0,
    )
    return local.date() if local >= due else None


def _counts(value: Any, *, depth: int = 0) -> Any:
    """로그용 — 결과 dict에서 숫자·불리언만 남긴다(키 목록·객체 키 같은 문자열은 버린다)."""
    if isinstance(value, bool | int | float):
        return value
    if isinstance(value, dict) and depth < 3:
        out = {key: _counts(item, depth=depth + 1) for key, item in value.items()}
        return {key: item for key, item in out.items() if item is not None and item != {}}
    return None


async def _drain_attachment_retention(db: AsyncSession) -> dict[str, Any]:
    totals = dict.fromkeys(_ATTACHMENT_COUNT_KEYS, 0)
    batches = 0
    for _ in range(ATTACHMENT_RETENTION_MAX_BATCHES):
        result = await execute_attachment_retention(db)
        batches += 1
        progress = 0
        for key in _ATTACHMENT_COUNT_KEYS:
            value = int(result.get(key) or 0)
            totals[key] += value
            if key != "objects_failed" and key != "verification_failed":
                progress += value
        if progress == 0:
            break
    return {**totals, "batches": batches}


async def run_scheduled_retention(
    session_factory: SessionFactory, *, now: datetime | None = None
) -> ScheduleOutcome:
    settings = get_settings()
    if not (
        settings.pinvi_retention_execute_enabled and settings.pinvi_retention_auto_execute_enabled
    ):
        return "disabled"
    current = now or datetime.now(UTC)
    schedule_date = schedule_date_for(current)
    if schedule_date is None:
        return "not_due"
    async with session_factory() as db:
        recovered = await recover_stale_executing_runs(db, now=current)
        if recovered:
            log.error("retention.schedule_recovered_stale_executing", count=recovered)
        if await db.scalar(
            text(
                "SELECT 1 FROM app.retention_runs "
                "WHERE trigger = 'schedule' AND schedule_date = :schedule_date"
            ),
            {"schedule_date": schedule_date},
        ):
            return "already_ran"
        approval = (
            (
                await db.execute(
                    text(
                        "SELECT run_id, approved_by_user_id, approved_at FROM app.retention_runs "
                        "WHERE trigger = 'schedule' AND status = 'approved' "
                        "ORDER BY approved_at DESC LIMIT 1"
                    )
                )
            )
            .mappings()
            .first()
        )
        if approval is None:
            return await _dry_run(db, schedule_date=schedule_date, now=current)
        wait = timedelta(hours=settings.pinvi_retention_approval_min_wait_hours)
        if approval["approved_at"] > current - wait:
            return "waiting"
        return await _execute(
            db,
            schedule_date=schedule_date,
            now=current,
            approver_user_id=approval["approved_by_user_id"],
            approval_run_id=approval["run_id"],
        )


async def _dry_run(db: AsyncSession, *, schedule_date: date, now: datetime) -> ScheduleOutcome:
    try:
        run = await create_retention_dry_run(
            db,
            actor_user_id=None,
            scope="all",
            access_reason=SCHEDULED_ACCESS_REASON,
            now=now,
            trigger="schedule",
            schedule_date=schedule_date,
        )
        await db.commit()
    except IntegrityError:
        await db.rollback()
        return "already_ran"
    log.info(
        "retention.schedule_dry_run",
        run_id=str(run.run_id),
        schedule_date=schedule_date.isoformat(),
        candidates=_counts(run.candidate_snapshot),
    )
    return "dry_run"


async def _execute(
    db: AsyncSession,
    *,
    schedule_date: date,
    now: datetime,
    approver_user_id: uuid.UUID,
    approval_run_id: uuid.UUID,
) -> ScheduleOutcome:
    try:
        run, avatar_keys = await execute_retention(
            db,
            actor_user_id=None,
            scope="all",
            access_reason=SCHEDULED_ACCESS_REASON,
            confirm_phrase=None,
            now=now,
            trigger="schedule",
            schedule_date=schedule_date,
            audit_actor_user_id=approver_user_id,
        )
    except asyncio.CancelledError:
        # 종료 중 취소 — 영수증은 `executing`으로 남고 트랜잭션은 연결과 함께 되돌려진다. 다음 실행이 굳은 행을 정리한다.
        log.error("retention.schedule_cancelled", schedule_date=schedule_date.isoformat())
        raise
    except IntegrityError:
        # 같은 날짜 영수증을 다른 worker가 먼저 만들었다.
        await db.rollback()
        return "already_ran"
    except RetentionExecutionError as exc:
        await db.rollback()
        if exc.run_id is None:
            try:
                await record_scheduled_retention_refusal(
                    db,
                    schedule_date=schedule_date,
                    scope="all",
                    access_reason=SCHEDULED_ACCESS_REASON,
                    error=exc,
                    now=now,
                )
            except IntegrityError:
                await db.rollback()
                return "already_ran"
        log.error("retention.schedule_refused", code=exc.code, run_id=str(exc.run_id))
        return "refused"
    try:
        await db.commit()
    except Exception as exc:
        await record_retention_run_failure(db, run.run_id, exc)
        log.error("retention.schedule_commit_failed", run_id=str(run.run_id))
        return "refused"
    run = await finalize_avatar_purge(db, run=run, storage_keys=avatar_keys)
    try:
        attachments: dict[str, Any] = await _drain_attachment_retention(db)
    except Exception as exc:
        await db.rollback()
        attachments = {"error": type(exc).__name__}
        log.error("retention.schedule_attachment_failed", error=type(exc).__name__)
    run = await patch_retention_run_result(
        db,
        run=run,
        updates={"attachments": attachments, "approval_run_id": str(approval_run_id)},
    )
    log.info(
        "retention.schedule_executed",
        run_id=str(run.run_id),
        schedule_date=schedule_date.isoformat(),
        result=_counts(run.result),
    )
    return "executed"


async def _schedule_loop(session_factory: SessionFactory, interval: float) -> None:
    while True:
        # 먼저 잠든다 — 기동 직후(배포·마이그레이션 직후)에 바로 지우지 않는다.
        await asyncio.sleep(interval)
        try:
            await run_scheduled_retention(session_factory)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            # 예외 문자열에는 SQL 바인드 값이 섞일 수 있다 — 종류만 남긴다.
            log.error("retention.schedule_failed", error=type(exc).__name__)


@asynccontextmanager
async def retention_schedule_worker_lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = get_settings()
    if not (
        settings.pinvi_retention_execute_enabled and settings.pinvi_retention_auto_execute_enabled
    ):
        yield
        return
    from app.db.session import async_session_factory

    task = asyncio.create_task(
        _schedule_loop(async_session_factory, settings.pinvi_retention_auto_check_interval_seconds),
        name="retention-schedule",
    )
    app.state.retention_schedule_worker = task
    try:
        yield
    finally:
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
        app.state.retention_schedule_worker = None
