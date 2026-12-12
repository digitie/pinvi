"""배포 뒤 옛 instigator 멈춤 도구 — PinVi location의 은퇴 이름·RUNNING만 고른다."""

from __future__ import annotations

from types import SimpleNamespace

from pinvi.etl.definitions import defs
from pinvi.etl.retired_instigators import RETIRED, select_retired
from pinvi.etl.run_tags import PINVI_LOCATION_NAME


def _state(kind: str, name: str, status: str = "RUNNING", location: str = PINVI_LOCATION_NAME):
    origin = SimpleNamespace(
        repository_origin=SimpleNamespace(
            code_location_origin=SimpleNamespace(location_name=location)
        )
    )
    return SimpleNamespace(
        instigator_type=SimpleNamespace(value=kind),
        status=SimpleNamespace(value=status),
        name=name,
        origin=origin,
    )


def test_retired_names_are_not_in_current_definitions() -> None:
    repository = defs.get_repository_def()
    current = {("SENSOR", s.name) for s in repository.sensor_defs} | {
        ("SCHEDULE", s.name) for s in repository.schedule_defs
    }
    assert len(RETIRED) == 7
    assert not RETIRED & current


def test_selects_only_running_pinvi_retired() -> None:
    keep = _state("SENSOR", "pinvi_infra_retry_pinvi_email_outbox_job")
    states = [
        keep,
        _state("SCHEDULE", "pinvi_email_outbox_schedule", status="STOPPED"),
        _state("SENSOR", "pinvi_infra_retry", ),  # 지금 코드에 있는 것
        _state("SENSOR", "pinvi_infra_retry_pinvi_pii_retention_job", location="other.loc"),
        _state("SCHEDULE", "pinvi_email_outbox_schedule_x"),
    ]
    assert select_retired(states) == [keep]
