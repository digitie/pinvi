"""Dagster schedule 정의.

켜짐 상태는 코드가 정본이다(공유 Dagster plane D4) — 공유 `dagster_shared` instance는 이력을
새로 시작하므로 DB에서 손으로 켠 상태는 옮겨지지 않는다. 운영에서 도는 schedule은
모두 `default_status=RUNNING`을 선언한다(`tests/test_definitions.py`가 고정).

**executor**: run마다 run worker가 code location 전체를 import한다. `multiprocess_executor`는
step마다 자식 프로세스를 하나 더 띄워 같은 import를 반복하므로, 재시도 대기가 없는 job은
step을 run worker 안에서 도는 `SINGLE_PROCESS_EXECUTOR`다. 재시도 대기(`RetryPolicy(delay=...)`)가
있는 하루 1회 job은 `executor_for`가 `RETRY_WAIT_EXECUTOR`(대기 중에도 종료 요청을 처리)를 고른다.
outbox 점검 asset 둘은 재시도 대기를 op 안에서 하므로(`pinvi.etl.retry`) in-process다.
"""

from __future__ import annotations

from dagster import DefaultScheduleStatus, define_asset_job
from kortravelcommon.dagster import coalescing_schedule
from kortravelcommon.dagster_runtime import executor_for

from pinvi.etl.assets import (
    pinvi_email_outbox,
    pinvi_kasi_special_days,
    pinvi_location_log_archive,
    pinvi_pii_retention,
    pinvi_telegram_notification_planner,
    pinvi_telegram_system_outbox,
    pinvi_weather_retention_horizon_guard,
)
from pinvi.etl.notification_planner_gate import planner_has_pending_work
from pinvi.etl.run_tags import PINVI_LOCATION_NAME, PINVI_PROJECT, job_tags

kasi_special_days_job = define_asset_job(
    "kasi_special_days_job",
    selection=["pinvi_kasi_special_days"],
    tags=job_tags("kasi_special_days_job"),
    executor_def=executor_for(pinvi_kasi_special_days.op),
)

# 같은 15분 주기의 읽기 전용 점검 둘을 run 하나에 담는다(예전 job 둘 = 하루 192 run → 96 run).
# 두 asset은 서로 의존하지 않아 한쪽이 실패해도 다른 쪽은 돈다(run 상태는 FAILURE).
pinvi_outbox_watch_job = define_asset_job(
    "pinvi_outbox_watch_job",
    selection=["pinvi_email_outbox", "pinvi_telegram_system_outbox"],
    tags=job_tags("pinvi_outbox_watch_job"),
    executor_def=executor_for(pinvi_email_outbox.op, pinvi_telegram_system_outbox.op),
)

pinvi_pii_retention_job = define_asset_job(
    "pinvi_pii_retention_job",
    selection=["pinvi_pii_retention"],
    tags=job_tags("pinvi_pii_retention_job"),
    executor_def=executor_for(pinvi_pii_retention.op),
)

pinvi_location_log_archive_job = define_asset_job(
    "pinvi_location_log_archive_job",
    selection=["pinvi_location_log_archive"],
    tags=job_tags("pinvi_location_log_archive_job"),
    executor_def=executor_for(pinvi_location_log_archive.op),
)

pinvi_weather_retention_horizon_job = define_asset_job(
    "pinvi_weather_retention_horizon_job",
    selection=["pinvi_weather_retention_horizon_guard"],
    tags=job_tags("pinvi_weather_retention_horizon_job"),
    executor_def=executor_for(pinvi_weather_retention_horizon_guard.op),
)

pinvi_telegram_notification_planner_job = define_asset_job(
    "pinvi_telegram_notification_planner_job",
    selection=["pinvi_telegram_notification_planner"],
    tags=job_tags("pinvi_telegram_notification_planner_job"),
    executor_def=executor_for(pinvi_telegram_notification_planner.op),
)

# planner tick 주기. 매분 → 5분(T-DAGSTER-RUN-COST): 2026-12-11 n150 24시간 tick 1,440회가 전부 SKIPPED였다.
# - 일간·주간 예약: planner는 같은 KST 날의 `send_time`이 **지난** 첫 tick에 적재한다(`plan_user`의
#   `hhmm >= send_time` 비교, 날이 바뀌면 그날 회차는 없다). 그래서 **매시 59분** tick도 둔다 — 없으면
#   마지막 tick이 23:57이라 23:58·23:59 예약이 영원히 오지 않는다(2026-12-12 리뷰 재현). 지연은 최대
#   4분 59초다(`tests/test_notification_planner_gate.py`가 하루 1,440개 `send_time`을 모두 대조).
# - 특보: kor-travel-weather의 특보 수집이 5분 주기(`*/5`)라 매분 tick은 새 발표를 더 빨리 보지
#   못했다. 그 수집이 끝난 뒤 보도록 2분 늦춘다. 적재 창(발표 뒤 30분)보다 충분히 짧다.
# - tick이 5배 드물어진 만큼 API의 tick당 처리 예산(`PINVI_TELEGRAM_PLANNER_BUDGET_SECONDS`)을 60 → 240초로,
#   이 호출 timeout을 120 → 300초로 올렸다(`PinviNotificationPlannerResource`). 사용자 순환 속도는 그대로다.
PLANNER_CRON = "2-59/5,59 * * * *"

schedules = [
    # tick은 5분마다 + 매시 59분(`PLANNER_CRON`), run은 할 일이 있을 때만 띄운다.
    coalescing_schedule(
        project=PINVI_PROJECT,
        location_name=PINVI_LOCATION_NAME,
        name="pinvi_telegram_notification_planner_schedule",
        job=pinvi_telegram_notification_planner_job,
        cron_schedule=PLANNER_CRON,
        execution_timezone="Asia/Seoul",
        default_status=DefaultScheduleStatus.RUNNING,
        should_execute=planner_has_pending_work,
        required_resource_keys={"notification_planner"},
    ),
    coalescing_schedule(
        project=PINVI_PROJECT,
        location_name=PINVI_LOCATION_NAME,
        job=kasi_special_days_job,
        cron_schedule="30 3 * * *",
        execution_timezone="Asia/Seoul",
        default_status=DefaultScheduleStatus.RUNNING,
    ),
    coalescing_schedule(
        project=PINVI_PROJECT,
        location_name=PINVI_LOCATION_NAME,
        name="pinvi_outbox_watch_schedule",
        job=pinvi_outbox_watch_job,
        cron_schedule="*/15 * * * *",
        execution_timezone="Asia/Seoul",
        default_status=DefaultScheduleStatus.RUNNING,
    ),
    coalescing_schedule(
        project=PINVI_PROJECT,
        location_name=PINVI_LOCATION_NAME,
        name="pinvi_pii_retention_schedule",
        job=pinvi_pii_retention_job,
        cron_schedule="30 5 * * *",
        execution_timezone="Asia/Seoul",
        default_status=DefaultScheduleStatus.RUNNING,
    ),
    coalescing_schedule(
        project=PINVI_PROJECT,
        location_name=PINVI_LOCATION_NAME,
        name="pinvi_location_log_archive_schedule",
        job=pinvi_location_log_archive_job,
        cron_schedule="30 4 * * *",
        execution_timezone="Asia/Seoul",
        default_status=DefaultScheduleStatus.RUNNING,
    ),
    coalescing_schedule(
        project=PINVI_PROJECT,
        location_name=PINVI_LOCATION_NAME,
        name="pinvi_weather_retention_horizon_schedule",
        job=pinvi_weather_retention_horizon_job,
        cron_schedule="0 5 * * *",
        execution_timezone="Asia/Seoul",
        default_status=DefaultScheduleStatus.RUNNING,
    ),
]
