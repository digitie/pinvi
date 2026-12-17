"""Dagster run-failure sensor — ADR-050 실패 알림 (Sentry + system outbox).

app-owned Dagster job의 run이 retry를 모두 소진하고 실패하면, PII/secret 없는 요약을
시스템 Telegram outbox(`ops_console.ops_outbox`, channel=telegram·수신자 admin)에 적재해 API outbox
worker가 전송하게 하고, Sentry가 구성돼 있으면 함께 통지한다. 예외 message/stack은 행 데이터나
비밀을 담을 수 있어 payload에 넣지 않고 **예외 클래스명**과 run 식별자만 남긴다.
"""

from __future__ import annotations

import asyncio
import json
import os
from datetime import UTC, datetime
from typing import Any

from dagster import DefaultSensorStatus, RunFailureSensorContext, run_failure_sensor
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from pinvi.etl.schedules import (
    kasi_special_days_job,
    pinvi_location_log_archive_job,
    pinvi_outbox_watch_job,
    pinvi_pii_retention_job,
    pinvi_telegram_notification_planner_job,
    pinvi_weather_retention_horizon_job,
)

# ADR-050: app-owned Dagster job 전체를 실패 통지 대상으로 명시한다. monitored_jobs를
# 비우면 Dagster가 sensor.jobs 조회 시 raise하므로 반드시 채운다.
_MONITORED_JOBS = [
    kasi_special_days_job,
    pinvi_outbox_watch_job,
    pinvi_pii_retention_job,
    pinvi_location_log_archive_job,
    pinvi_telegram_notification_planner_job,
    pinvi_weather_retention_horizon_job,
]

OUTBOX_CATEGORY = "etl_run_failure"
# 실패 통지 지연은 최대 이 간격이다. 30초(기본) → 120초(T-DAGSTER-RUN-COST): 하루 2,880 tick이 전부 SKIPPED였고
# 대상 job은 15분·하루 주기라 2분 늦은 관리자 통지로 충분하다.
RUN_FAILURE_SENSOR_INTERVAL_SECONDS = 120
_MAX_ERROR_CLASS_LEN = 200

# common `kortravelcommon.ops.outbox.enqueue`와 같은 한 문장(채널·수신자·dedupe 충돌 무시). 같은 run의 실패 통지는
# 한 번만 들어간다(sensor 재평가·재시작).
_INSERT_OUTBOX_SQL = text(
    """
    INSERT INTO ops_console.ops_outbox (channel, recipient, category, dedupe_key, payload)
    VALUES ('telegram', 'admin', :category, :dedupe_key, CAST(:payload AS jsonb))
    ON CONFLICT (channel, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
    """
)


def build_run_failure_payload(
    *,
    job_name: str,
    run_id: str,
    error_class: str | None,
    occurred_at: datetime,
) -> dict[str, Any]:
    """PII/secret-free 실패 알림 payload — run 식별자와 예외 '클래스'만 담는다.

    예외 message/stack은 행 데이터·자격증명을 담을 수 있어 제외한다(ADR-050).
    outbox worker 계약(API `telegram_outbox.py`)에 맞춰 `text`를 포함한다(`audience="admin"`은 옛 표와 같은
    모양을 유지하는 표시다 — 경로는 수신자 `admin`이 정한다). text/structured 모두 operational identifier만 담는다.
    """
    cls = (error_class or "UnknownError")[:_MAX_ERROR_CLASS_LEN]
    occurred = occurred_at.astimezone(UTC).isoformat()
    text = (
        f"[Pinvi ETL] Dagster run 실패 — job={job_name}, error={cls}, "
        f"run_id={run_id}, at={occurred}"
    )
    return {
        "audience": "admin",
        "text": text,
        "kind": OUTBOX_CATEGORY,
        "job_name": job_name,
        "run_id": run_id,
        "error_class": cls,
        "occurred_at": occurred,
    }


def _error_class_from_context(context: RunFailureSensorContext) -> str | None:
    event = context.failure_event
    data = getattr(event, "event_specific_data", None)
    error = getattr(data, "error", None)
    cls_name = getattr(error, "cls_name", None)
    return cls_name if isinstance(cls_name, str) else None


async def _insert_outbox(dsn: str, payload: dict[str, Any]) -> None:
    engine = create_async_engine(
        dsn,
        pool_size=1,
        max_overflow=0,
        pool_timeout=5,
        connect_args={
            "timeout": 5,
            "command_timeout": 5,
            "server_settings": {"statement_timeout": "5000", "lock_timeout": "3000"},
        },
    )
    try:
        async with engine.begin() as conn:
            await conn.execute(
                _INSERT_OUTBOX_SQL,
                {
                    "category": OUTBOX_CATEGORY,
                    "dedupe_key": f"{OUTBOX_CATEGORY}:{payload['run_id']}",
                    "payload": json.dumps(payload),
                },
            )
    finally:
        await engine.dispose()


def _capture_sentry(payload: dict[str, Any]) -> bool:
    """Sentry는 선택 사항 — DSN 미설정이거나 sentry-sdk 미설치면 skip한다."""
    if not os.getenv("SENTRY_DSN"):
        return False
    try:
        import sentry_sdk
    except ImportError:
        return False
    sentry_sdk.capture_message(
        f"Pinvi ETL run failure: {payload['job_name']} ({payload['error_class']})",
        level="error",
    )
    return True


@run_failure_sensor(
    name="pinvi_run_failure_sensor",
    description=(
        "ADR-050: app-owned Dagster job 실패를 Sentry + "
        "시스템 Telegram outbox(ops_console.ops_outbox)로 통지"
    ),
    monitored_jobs=_MONITORED_JOBS,
    minimum_interval_seconds=RUN_FAILURE_SENSOR_INTERVAL_SECONDS,
    default_status=DefaultSensorStatus.RUNNING,
)
def pinvi_run_failure_sensor(context: RunFailureSensorContext) -> None:
    payload = build_run_failure_payload(
        job_name=context.dagster_run.job_name,
        run_id=context.dagster_run.run_id,
        error_class=_error_class_from_context(context),
        occurred_at=datetime.now(UTC),
    )

    # Sentry/outbox 둘 다 best-effort — 통지 실패가 daemon tick을 깨지 않게 한다.
    try:
        _capture_sentry(payload)
    except Exception:  # noqa: BLE001 - best-effort: notification failure must not break the daemon tick
        context.log.error("sentry capture failed for ETL run failure")

    dsn = os.getenv("PINVI_DATABASE_URL")
    if not dsn:
        context.log.error("PINVI_DATABASE_URL unset — run failure notification not enqueued")
        return
    try:
        asyncio.run(_insert_outbox(dsn, payload))
    except Exception:  # noqa: BLE001 - best-effort: notification failure must not break the daemon tick
        context.log.error("failed to enqueue ETL run failure notification to outbox")
