"""공용 정책을 실제 PinVi job/instance에 적용한 장애 경계."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from dagster import DagsterInstance, DagsterRunStatus, build_schedule_context
from dagster._core.remote_origin import (
    RegisteredCodeLocationOrigin,
    RemoteJobOrigin,
    RemoteRepositoryOrigin,
)
from kortravelcommon.dagster import has_active_run
from kortravelcommon.dagster_runtime import (
    RETRY_WAIT_EXECUTOR,
    SINGLE_PROCESS_EXECUTOR,
    policy_waits,
)

from pinvi.etl.definitions import defs
from pinvi.etl.run_tags import INFRA_RETRY_JOBS, PINVI_LOCATION_NAME, PINVI_PROJECT


@pytest.fixture(autouse=True)
def resource_env(monkeypatch):
    monkeypatch.setenv("PINVI_DATABASE_URL", "postgresql+asyncpg://unused/unused")
    monkeypatch.setenv("DATA_GO_KR_SERVICE_KEY", "unused")
    monkeypatch.setenv("PINVI_KOR_TRAVEL_WEATHER_BASE_URL", "http://weather.invalid")


@pytest.mark.parametrize(
    "status",
    [
        DagsterRunStatus.QUEUED,
        DagsterRunStatus.STARTING,
        DagsterRunStatus.STARTED,
        DagsterRunStatus.CANCELING,
    ],
)
def test_active_run_suppresses_schedule_and_terminal_unblocks(status, tmp_path):
    job = defs.resolve_job_def("pinvi_outbox_watch_job")
    schedule = defs.get_schedule_def("pinvi_outbox_watch_schedule")
    with DagsterInstance.local_temp(tempdir=str(tmp_path)) as instance:
        origin = RemoteJobOrigin(
            RemoteRepositoryOrigin(
                RegisteredCodeLocationOrigin(PINVI_LOCATION_NAME), "__repository__"
            ),
            job.name,
        )
        run = instance.create_run_for_job(
            job, status=status, tags=dict(job.tags), remote_job_origin=origin
        )
        with build_schedule_context(
            instance=instance, scheduled_execution_time=datetime.now(UTC)
        ) as context:
            assert not schedule.evaluate_tick(context).run_requests
        instance.report_run_canceled(run)
        with build_schedule_context(
            instance=instance, scheduled_execution_time=datetime.now(UTC)
        ) as context:
            assert len(schedule.evaluate_tick(context).run_requests) == 1


def test_foreign_project_does_not_block_and_metadata_error_is_not_empty():
    job = defs.resolve_job_def("pinvi_outbox_watch_job")
    with DagsterInstance.ephemeral() as instance:
        instance.create_run_for_job(
            job, status=DagsterRunStatus.STARTED, tags={"kortravelcommon/project": "geo"}
        )
        assert not has_active_run(
            instance, job_name=job.name, project=PINVI_PROJECT, location_name=PINVI_LOCATION_NAME
        )

    class Broken:
        def get_runs(self, **kwargs):
            raise RuntimeError("metadata offline")

    with pytest.raises(RuntimeError, match="offline"):
        has_active_run(
            Broken(), job_name=job.name, project=PINVI_PROJECT, location_name=PINVI_LOCATION_NAME
        )


def test_retry_allowlist_executor_and_notification_cover_every_named_job():
    repository = defs.get_repository_def()
    jobs = [job for job in repository.get_all_jobs() if job.name != "__ASSET_JOB"]
    # 0109: kasi_poi_rise_set_job·pinvi_trip_day_rise_sets_job 은퇴. outbox 점검 job 둘은 하나로.
    assert len(jobs) == 6
    for job in jobs:
        assert job.tags["kortravelcommon/job"] == f"pinvi/{job.name}"
        assert job.tags["dagster/max_retries"] == ("1" if job.name in INFRA_RETRY_JOBS else "0")
        assert job.tags["dagster/retry_on_asset_or_op_failure"] == "false"
        # 재시도 대기(RetryPolicy.delay)가 있는 하루 1회 job만 step 자식 프로세스를 쓴다.
        waits = any(
            policy_waits(node.definition.retry_policy) for node in job.graph.node_dict.values()
        )
        expected = RETRY_WAIT_EXECUTOR if waits else SINGLE_PROCESS_EXECUTOR
        assert job.executor_def is expected, job.name
    in_process = {job.name for job in jobs if job.executor_def is SINGLE_PROCESS_EXECUTOR}
    assert in_process == {"pinvi_outbox_watch_job", "pinvi_telegram_notification_planner_job"}
    monitored = defs.get_sensor_def("pinvi_run_failure_sensor")._monitored_jobs
    assert {job.name for job in monitored} == {job.name for job in jobs}
    # 인프라 재시도 sensor는 하나이고 그 대상이 재시도 허용 job 전부다(Common T-484a).
    retry_sensors = [s for s in repository.sensor_defs if s.name.startswith("pinvi_infra_retry")]
    assert [s.name for s in retry_sensors] == ["pinvi_infra_retry"]
    assert {job.name for job in retry_sensors[0].jobs} == INFRA_RETRY_JOBS
    assert len(INFRA_RETRY_JOBS) == 4


def _infra_failure(instance, job):
    from dagster import DagsterEvent, DagsterEventType
    from dagster._core.events import JobFailureData, RunFailureReason

    run = instance.create_run_for_job(
        job,
        status=DagsterRunStatus.FAILURE,
        tags={**job.tags, "dagster/code_location": PINVI_LOCATION_NAME},
    )
    instance.report_dagster_event(
        DagsterEvent(
            event_type_value=DagsterEventType.RUN_FAILURE.value,
            job_name=job.name,
            event_specific_data=JobFailureData(
                None, failure_reason=RunFailureReason.RUN_WORKER_RESTART
            ),
        ),
        run.run_id,
    )
    return run


def test_one_infra_retry_sensor_requests_failed_jobs_one_tick_at_a_time(tmp_path, monkeypatch):
    """두 job이 같은 scan에서 인프라 실패하면 첫 tick에 하나, 다음 tick에 나머지(Common T-484a)."""
    import kortravelcommon.dagster as recovery
    from dagster import build_sensor_context

    # 막 실패한 event는 자리 잡을 때까지(기본 120초) 판정하지 않는다 — 시험에서는 바로 본다.
    monkeypatch.setattr(recovery, "FAILURE_SETTLE_SECONDS", 0)

    sensor = defs.get_sensor_def("pinvi_infra_retry")
    first_job = defs.resolve_job_def("pinvi_outbox_watch_job")
    second_job = defs.resolve_job_def("pinvi_pii_retention_job")
    with DagsterInstance.local_temp(tempdir=str(tmp_path)) as instance:
        earlier = _infra_failure(instance, first_job)
        later = _infra_failure(instance, second_job)
        with build_sensor_context(
            instance=instance, repository_def=defs.get_repository_def()
        ) as context:
            first = sensor.evaluate_tick(context)
        assert [r.job_name for r in first.run_requests] == [first_job.name]
        assert first.run_requests[0].tags["kortravelcommon/infra_retry_parent"] == earlier.run_id
        with build_sensor_context(
            instance=instance, repository_def=defs.get_repository_def(), cursor=first.cursor
        ) as context:
            second = sensor.evaluate_tick(context)
        assert [r.job_name for r in second.run_requests] == [second_job.name]
        assert second.run_requests[0].tags["kortravelcommon/infra_retry_parent"] == later.run_id
