"""PinVi Dagster 정의 등록부 — 운영 콘솔 카탈로그의 "등록부 vs live" 비교 원천(common ops-console-parity G9).

`apps/etl/pinvi/etl/definitions.py`가 실제로 선언한 asset·job·schedule·sensor의 정적 사본이다. 카탈로그 reader
(`ops_console_pipeline.catalog`)가 Dagster에 적재된 정의와 비교해 `OpsCatalogJob.registered`(live job이 등록부에 있나)와
`OpsCodeLocation.missing`(등록부에 있는데 Dagster에 없는 정의)을 채운다. 어긋나면
`apps/etl/tests/test_ops_registry_definition_lists.py`가 빨개진다(T-377 — 원소는 `Registered*(...)` 키워드 리터럴 호출).

옛 `admin_etl.PINVI_ETL_*`(설명·trigger 포함 화면 사본)를 대신한다. 설명은 Dagster job 정의가 정본이라 두지 않는다.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

MissingKind = Literal["job", "schedule", "sensor", "asset"]


@dataclass(frozen=True, slots=True)
class RegisteredAsset:
    key: str
    group_name: str


@dataclass(frozen=True, slots=True)
class RegisteredJob:
    name: str
    asset_keys: list[str] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class RegisteredSchedule:
    name: str
    job_name: str
    cron_schedule: str
    execution_timezone: str | None = None


@dataclass(frozen=True, slots=True)
class RegisteredSensor:
    name: str
    job_name: str | None = None


PINVI_ETL_ASSETS = [
    RegisteredAsset(key="pinvi_telegram_notification_planner", group_name="pinvi_telegram"),
    RegisteredAsset(key="pinvi_kasi_special_days", group_name="pinvi_kasi"),
    RegisteredAsset(key="pinvi_email_outbox", group_name="pinvi_email"),
    RegisteredAsset(key="pinvi_telegram_system_outbox", group_name="pinvi_telegram"),
    RegisteredAsset(key="pinvi_pii_retention", group_name="pinvi_retention"),
    RegisteredAsset(key="pinvi_location_log_archive", group_name="pinvi_retention"),
    RegisteredAsset(
        key="pinvi_weather_retention_horizon_guard", group_name="pinvi_weather_retention"
    ),
]

PINVI_ETL_JOBS = [
    RegisteredJob(
        name="pinvi_telegram_notification_planner_job",
        asset_keys=["pinvi_telegram_notification_planner"],
    ),
    RegisteredJob(name="kasi_special_days_job", asset_keys=["pinvi_kasi_special_days"]),
    RegisteredJob(
        name="pinvi_outbox_watch_job",
        asset_keys=["pinvi_email_outbox", "pinvi_telegram_system_outbox"],
    ),
    RegisteredJob(name="pinvi_pii_retention_job", asset_keys=["pinvi_pii_retention"]),
    RegisteredJob(name="pinvi_location_log_archive_job", asset_keys=["pinvi_location_log_archive"]),
    RegisteredJob(
        name="pinvi_weather_retention_horizon_job",
        asset_keys=["pinvi_weather_retention_horizon_guard"],
    ),
]

PINVI_ETL_SCHEDULES = [
    RegisteredSchedule(
        name="pinvi_telegram_notification_planner_schedule",
        job_name="pinvi_telegram_notification_planner_job",
        cron_schedule="2-59/5,59 * * * *",
        execution_timezone="Asia/Seoul",
    ),
    RegisteredSchedule(
        name="kasi_special_days_job_schedule",
        job_name="kasi_special_days_job",
        cron_schedule="30 3 * * *",
        execution_timezone="Asia/Seoul",
    ),
    RegisteredSchedule(
        name="pinvi_outbox_watch_schedule",
        job_name="pinvi_outbox_watch_job",
        cron_schedule="*/15 * * * *",
        execution_timezone="Asia/Seoul",
    ),
    RegisteredSchedule(
        name="pinvi_pii_retention_schedule",
        job_name="pinvi_pii_retention_job",
        cron_schedule="30 5 * * *",
        execution_timezone="Asia/Seoul",
    ),
    RegisteredSchedule(
        name="pinvi_location_log_archive_schedule",
        job_name="pinvi_location_log_archive_job",
        cron_schedule="30 4 * * *",
        execution_timezone="Asia/Seoul",
    ),
    RegisteredSchedule(
        name="pinvi_weather_retention_horizon_schedule",
        job_name="pinvi_weather_retention_horizon_job",
        cron_schedule="0 5 * * *",
        execution_timezone="Asia/Seoul",
    ),
]

# run failure 통지 sensor와 인프라 재시도 sensor 하나. 둘 다 대상 job이 여럿이라 `job_name`이 없다 —
# 재시도 대상 job 집합은 ETL `pinvi.etl.run_tags.INFRA_RETRY_JOBS`가 정본이다(Common T-484a).
PINVI_ETL_SENSORS = [
    RegisteredSensor(name="pinvi_run_failure_sensor"),
    RegisteredSensor(name="pinvi_infra_retry"),
]


def registered_job_names() -> frozenset[str]:
    return frozenset(job.name for job in PINVI_ETL_JOBS)


def missing_definitions(
    *,
    jobs: set[str],
    schedules: set[str],
    sensors: set[str],
    assets: set[str],
) -> list[tuple[MissingKind, str]]:
    """등록부에 있는데 live에 없는 정의 `(kind, name)` — kind는 common `OpsCatalogMissing.kind`."""
    missing: list[tuple[MissingKind, str]] = []
    missing += [("job", j.name) for j in PINVI_ETL_JOBS if j.name not in jobs]
    missing += [("schedule", s.name) for s in PINVI_ETL_SCHEDULES if s.name not in schedules]
    missing += [("sensor", s.name) for s in PINVI_ETL_SENSORS if s.name not in sensors]
    missing += [("asset", a.key) for a in PINVI_ETL_ASSETS if a.key not in assets]
    return missing
