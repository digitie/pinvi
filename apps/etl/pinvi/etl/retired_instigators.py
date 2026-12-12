"""배포 뒤 1회: 코드에서 사라진 PinVi instigator의 RUNNING 상태를 공유 instance에서 멈춘다.

T-DAGSTER-RUN-COST에서 인프라 재시도 sensor 5개를 `pinvi_infra_retry` 하나로, outbox 점검 schedule
둘을 `pinvi_outbox_watch_schedule` 하나로 합쳤다. Dagster는 코드에서 빠진 instigator의 저장 상태를
지우지 않으므로 옛 7개가 `dagster_shared.instigators`에 RUNNING으로 남고, daemon이 "찾을 수 없음"
tick을 계속 쌓는다(2026-12-12 리뷰 실측: 옛 sensor tick 약 14.5k·schedule 약 2.6k).

PinVi code server 컨테이너 안에서 실행한다(공유 instance의 `dagster.yaml`·DB env를 그대로 쓴다):

    docker exec -i pinvi-dagster-code-server-latest python -m pinvi.etl.retired_instigators          # 미리보기
    docker exec -i pinvi-dagster-code-server-latest python -m pinvi.etl.retired_instigators --apply  # 멈춤

멈추기만 한다(상태 행·tick 이력은 지우지 않는다). PinVi location의 이 이름들만 고르며 다른 테넌트·
지금 코드에 있는 instigator는 건드리지 않는다. 다시 실행해도 안전하다(이미 멈춘 것은 고르지 않는다).
"""

from __future__ import annotations

import sys
from collections.abc import Iterable, Sequence
from typing import Any

from pinvi.etl.run_tags import PINVI_LOCATION_NAME

RETIRED: frozenset[tuple[str, str]] = frozenset(
    {
        ("SENSOR", "pinvi_infra_retry_pinvi_email_outbox_job"),
        ("SENSOR", "pinvi_infra_retry_pinvi_location_log_archive_job"),
        ("SENSOR", "pinvi_infra_retry_pinvi_pii_retention_job"),
        ("SENSOR", "pinvi_infra_retry_pinvi_telegram_system_outbox_job"),
        ("SENSOR", "pinvi_infra_retry_pinvi_weather_retention_horizon_job"),
        ("SCHEDULE", "pinvi_email_outbox_schedule"),
        ("SCHEDULE", "pinvi_telegram_system_outbox_schedule"),
    }
)


def _location(state: Any) -> str | None:
    try:
        return state.origin.repository_origin.code_location_origin.location_name
    except AttributeError:
        return None


def select_retired(states: Iterable[Any]) -> list[Any]:
    """RUNNING이고 PinVi location에 속한 은퇴 instigator만."""
    return [
        state
        for state in states
        if getattr(state.status, "value", state.status) == "RUNNING"
        and _location(state) == PINVI_LOCATION_NAME
        and (getattr(state.instigator_type, "value", state.instigator_type), state.name) in RETIRED
    ]


def main(argv: Sequence[str] | None = None) -> int:
    from dagster import DagsterInstance
    from dagster._core.definitions.run_request import InstigatorType

    apply = list(sys.argv[1:] if argv is None else argv) == ["--apply"]
    with DagsterInstance.get() as instance:
        targets = select_retired(instance.all_instigator_state())
        for state in targets:
            kind = state.instigator_type.value
            print(f"{'stop' if apply else 'would stop'} {kind} {state.name}", flush=True)
            if not apply:
                continue
            if state.instigator_type == InstigatorType.SENSOR:
                instance.stop_sensor(state.instigator_origin_id, state.selector_id, None)
            else:
                instance.stop_schedule(state.instigator_origin_id, state.selector_id, None)
    print(f"retired RUNNING: {len(targets)}{'' if apply else ' (dry run; --apply로 멈춤)'}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
