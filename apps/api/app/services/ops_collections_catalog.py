"""수집 화면에 보일 일정 설명. 공용 규칙은 common `docs/runbooks/dagster-adoption.md` §23.

PinVi는 보기만 한다. 여섯 일정 모두 화면에서 주기를 바꿀 수 없고, 이유를 함께 적는다. 기본 cron은 `ops_registry`의 등록부에서
읽는다. ETL의 일정 metadata가 이 설명과 같은지는 `apps/etl/tests/test_ops_collections_metadata.py`가 견준다.
"""

from __future__ import annotations

from kortravelcommon.collection_spec import (
    INTERNAL,
    TO_CONFIRM,
    Cadence,
    CollectionCatalog,
    CollectionSpec,
    EditRule,
    Quota,
    Recommendation,
)

from app.services.ops_registry import PINVI_ETL_SCHEDULES

_CRONS = {item.name: item.cron_schedule for item in PINVI_ETL_SCHEDULES}
_KASI = "https://www.data.go.kr/data/15012690/openapi.do"


def _internal(
    schedule: str, label: str, provides: str, reason: str, *, cadence: Cadence | None = None
) -> CollectionSpec:
    return CollectionSpec(
        schedule=schedule,
        label=label,
        kind=INTERNAL,
        provides=provides,
        recommended=Recommendation(cron=_CRONS[schedule], reason=reason),
        cadence=cadence,
        edit=EditRule(locked_reason="운영 작업"),
    )


CATALOG = CollectionCatalog(
    specs=(
        CollectionSpec(
            schedule="kasi_special_days_job_schedule",
            label="공휴일과 절기",
            kind="reference",
            provides="공휴일, 국경일, 기념일, 24절기, 잡절",
            source="한국천문연구원 특일 정보",
            source_update="실시간",
            terms="이용허락범위 제한 없음",
            quota=Quota(daily_limit=TO_CONFIRM),
            apply_url=_KASI,
            docs_url=_KASI,
            recommended=Recommendation(
                cron=_CRONS["kasi_special_days_job_schedule"],
                reason="새로 정해진 임시공휴일을 하루 안에 받습니다.",
            ),
            edit=EditRule(locked_reason="PinVi는 주기를 코드에서만 바꿉니다"),
        ),
        _internal(
            "pinvi_telegram_notification_planner_schedule",
            "여행 알림 예약",
            "보낼 때가 된 여행 알림과 기상특보 알림을 발송 대기열에 넣기",
            "기상특보를 5분마다 받으므로 더 자주 볼 필요가 없습니다.",
            cadence=Cadence(every="보낼 알림이 있을 때", mode="check"),
        ),
        _internal(
            "pinvi_outbox_watch_schedule",
            "발송 대기열 점검",
            "이메일과 텔레그램 발송이 밀리거나 실패했는지 확인",
            "발송이 멈추면 15분 안에 알아챕니다.",
        ),
        _internal(
            "pinvi_location_log_archive_schedule",
            "위치 기록 보관 점검",
            "보관할 때가 된 위치 기록이 남아 있는지 확인",
            "보관 기한이 하루 단위입니다.",
        ),
        _internal(
            "pinvi_weather_retention_horizon_schedule",
            "날씨 보존 기간 점검",
            "지난 여행의 날씨를 볼 수 있는 기간이 줄지 않았는지 확인",
            "보존 기간이 하루 단위로 바뀝니다.",
        ),
        _internal(
            "pinvi_pii_retention_schedule",
            "개인정보 보존 기한 점검",
            "보존 기한이 지난 개인정보가 남아 있는지 확인",
            "보존 기한이 하루 단위입니다.",
        ),
    ),
    schedules=_CRONS,
    to_confirm=frozenset({("kasi_special_days_job_schedule", "quota")}),
)
