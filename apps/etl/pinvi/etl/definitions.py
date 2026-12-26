"""Dagster code location 진입점."""

from __future__ import annotations

import os

from dagster import Definitions, EnvVar
from kortravelcommon.dagster import infrastructure_retry_sensor_for_jobs
from kortravelcommon.dagster_runtime import RETRY_WAIT_EXECUTOR

from pinvi.etl.assets import (
    pinvi_email_outbox,
    pinvi_kasi_special_days,
    pinvi_location_log_archive,
    pinvi_pii_retention,
    pinvi_telegram_notification_planner,
    pinvi_telegram_system_outbox,
    pinvi_weather_retention_horizon_guard,
)
from pinvi.etl.collection_loads import start as start_collection_loads
from pinvi.etl.resources import (
    KasiResource,
    KorTravelWeatherResource,
    PinviDatabaseResource,
    PinviNotificationPlannerResource,
)
from pinvi.etl.run_tags import INFRA_RETRY_JOBS, PINVI_LOCATION_NAME, PINVI_PROJECT, recovery_policy
from pinvi.etl.schedules import (
    kasi_special_days_job,
    pinvi_location_log_archive_job,
    pinvi_outbox_watch_job,
    pinvi_pii_retention_job,
    pinvi_telegram_notification_planner_job,
    pinvi_weather_retention_horizon_job,
    schedules,
)
from pinvi.etl.sensors import pinvi_run_failure_sensor

defs = Definitions(
    assets=[
        pinvi_email_outbox,
        pinvi_kasi_special_days,
        pinvi_location_log_archive,
        pinvi_pii_retention,
        pinvi_telegram_system_outbox,
        pinvi_telegram_notification_planner,
        pinvi_weather_retention_horizon_guard,
    ],
    # asset job을 명시 등록한다. run_failure_sensor가 있으면 schedule-only job의
    # get_job_def가 dig_for_warning→sensor.jobs(raise) 경로를 타므로, 명시 등록으로
    # 직접 해석되게 한다.
    jobs=[
        kasi_special_days_job,
        pinvi_outbox_watch_job,
        pinvi_pii_retention_job,
        pinvi_location_log_archive_job,
        pinvi_telegram_notification_planner_job,
        pinvi_weather_retention_horizon_job,
    ],
    schedules=schedules,
    sensors=[pinvi_run_failure_sensor],
    # 이름 있는 job은 각자 executor를 고른다(`schedules.py`). 이 기본값은 asset UI Materialize용
    # 암묵 `__ASSET_JOB`만 받는다 — 어떤 asset이든 고를 수 있으므로 재시도 대기(RetryPolicy)가
    # 있는 asset에도 맞는 `RETRY_WAIT_EXECUTOR`(예전 multiprocess max_concurrent=1과 같다)다.
    executor=RETRY_WAIT_EXECUTOR,
    resources={
        "notification_planner": PinviNotificationPlannerResource(
            base_url=EnvVar("PINVI_NOTIFICATION_PLANNER_API_URL")
            if os.environ.get("PINVI_NOTIFICATION_PLANNER_API_URL")
            else "http://app-api:8000",
            planner_key=EnvVar("PINVI_TELEGRAM_PLANNER_KEY")
            if os.environ.get("PINVI_TELEGRAM_PLANNER_KEY")
            else "",
        ),
        "db": PinviDatabaseResource(
            dsn=EnvVar("PINVI_DATABASE_URL"),
            pool_size=1,
        ),
        "kasi": KasiResource(
            service_key=EnvVar("DATA_GO_KR_SERVICE_KEY"),
        ),
        "kor_travel_weather": KorTravelWeatherResource(
            base_url=EnvVar("PINVI_KOR_TRAVEL_WEATHER_BASE_URL"),
        ),
    },
)


# 인프라 재시도 sensor는 대상 job 전부를 sensor 하나가 본다(Common T-484a). job마다 하나씩이면
# 60초마다 sensor 수만큼 tick이 돌았다(2026-12-11 n150: sensor 5개 × 하루 1,436 tick, 전부 SKIPPED).
# 합친 sensor는 한 tick에 RunRequest를 하나만 낸다 — 여러 job이 함께 인프라 실패하면 tick마다
# 하나씩 재시도한다. resolve한 job으로 정책을 검사하고, 대상은 asset job 정의로 다시 주입해
# config/selection을 보존한다(`with_updated_job`은 대상을 job 하나로 바꾸므로 쓰지 않는다).
_base_defs = defs
_retry_sensor = infrastructure_retry_sensor_for_jobs(
    name="pinvi_infra_retry",
    project=PINVI_PROJECT,
    location_name=PINVI_LOCATION_NAME,
    jobs={
        name: (_base_defs.resolve_job_def(name), recovery_policy(name))
        for name in sorted(INFRA_RETRY_JOBS)
    },
).with_updated_jobs([job for job in _base_defs.jobs if job.name in INFRA_RETRY_JOBS])
defs = Definitions.merge(_base_defs, Definitions(sensors=[_retry_sensor]))

# code server에서만 측정 스레드를 띄운다. 실행 프로세스와 시험에서는 아무 일도 하지 않는다.
start_collection_loads()

# gRPC module autodiscovery는 이름이 private여도 모든 Definitions 객체를 센다.
# 조립용 임시 정의를 모듈에 남기면 code location 자체가 로드되지 않는다.
del _base_defs
