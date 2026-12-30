"""`kor-travel-weather` 보존 지평 가드(T-367, ADR-068 게이트 G-3 — 임계는 ADR-073).

`kor-travel-weather`의 실효 보존이 **6일 미만**이면 실패하는 점검이다. 2026-10-13
소유자 결정(ADR-073)으로 그 서비스의 보존이 16일에서 7일로 줄었고 Pinvi 요구도 15일에서
7일로 내려갔다. 임계를 7이 아니라 6으로 두는 것은 하루 여유다 — KST 05:00 측정값은 대략
"7일 + 5시간 − 기준 location의 today−7 첫 행 시각"이라 임계 7은 여유가 몇 시간뿐이고,
수집 공백 한 번에 거짓 실패한다. 그 서비스가
공개하는 설정값(`KOR_TRAVEL_WEATHER_RETENTION_DAYS`)을 신뢰하는 대신, 실제로 아직
살아 있는 가장 오래된 관측/예보 행의 `known_at`(수신 시각)을 조회해 **실효** 보존을
직접 측정한다 — 외부 설정 회귀로 과거 여행 날씨가 조용히 사라지는 것을 막는 유일한
장치다(`docs/integrations/kor-travel-weather.md` §4.2 대가 2, §6-I).

API의 고정된 내부 점검만 호출한다. 날씨 서비스 자격과 실제 조회 조건은 API가 소유한다.
일시 오류만 재시도한다. 미설정·임계 미달·계약 위반은 즉시 실패한다.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
from dagster import Backoff, Failure, Field, Jitter, RetryPolicy, asset

from pinvi.etl.ops_calllog import call_log_scope
from pinvi.etl.resources import PinviNotificationPlannerResource

# ADR-073(2026-10-13): kor-travel-weather 보존 7일에 하루 여유를 둔 임계. run config로만 바꾼다.
DEFAULT_MIN_RETENTION_DAYS = 6


class WeatherRetentionGuardError(Failure):
    """실효 보존 임계 미달 또는 응답 계약 위반. 다시 불러도 같으므로 재시도하지 않는다."""

    def __init__(self, description: str) -> None:
        super().__init__(description=description, allow_retries=False)


@dataclass(frozen=True, slots=True)
class RetentionHorizonResult:
    location_id: str
    oldest_known_at: datetime | None
    effective_retention_days: float
    min_retention_days: int
    passed: bool

    def metadata(self) -> dict[str, Any]:
        return {
            "location_id": self.location_id,
            "oldest_known_at": (
                self.oldest_known_at.isoformat() if self.oldest_known_at is not None else None
            ),
            "effective_retention_days": round(self.effective_retention_days, 2),
            "min_retention_days": self.min_retention_days,
            "passed": self.passed,
        }


def evaluate_retention_horizon(
    *,
    location_id: str,
    oldest_known_at: datetime | None,
    now: datetime,
    min_retention_days: int = DEFAULT_MIN_RETENTION_DAYS,
) -> RetentionHorizonResult:
    """`oldest_known_at`과 `now`의 간격으로 실효 보존 일수를 계산합니다."""

    if oldest_known_at is None:
        return RetentionHorizonResult(
            location_id=location_id,
            oldest_known_at=None,
            effective_retention_days=0.0,
            min_retention_days=min_retention_days,
            passed=False,
        )
    effective_days = (now - oldest_known_at) / timedelta(days=1)
    return RetentionHorizonResult(
        location_id=location_id,
        oldest_known_at=oldest_known_at,
        effective_retention_days=effective_days,
        min_retention_days=min_retention_days,
        passed=effective_days >= min_retention_days,
    )


async def _sample(planner: PinviNotificationPlannerResource) -> tuple[str, datetime | None]:
    if not planner.planner_key.strip():
        raise WeatherRetentionGuardError("보존 검사 내부 인증이 설정되지 않았습니다.")
    async with planner.create_client() as client:
        try:
            response = await client.post(
                "/internal/weather/retention-horizon", headers=planner.headers, timeout=110.0
            )
        except httpx.TransportError:
            raise RuntimeError("보존 검사 API 연결 실패") from None
    if response.status_code >= 500:
        raise RuntimeError(f"보존 검사 API HTTP {response.status_code}")
    if response.status_code != 200:
        raise WeatherRetentionGuardError(f"보존 검사 API HTTP {response.status_code}")
    try:
        data = response.json()["data"]
        location_id, raw = data["location_id"], data["oldest_known_at"]
        if not isinstance(location_id, str) or not re.fullmatch(
            r"[A-Za-z0-9_-]{1,128}", location_id
        ):
            raise ValueError
        if raw is None:
            return location_id, None
        if not isinstance(raw, str) or raw[11:13] == "24":
            raise ValueError
        oldest = datetime.fromisoformat(raw)
        if oldest.tzinfo is None:
            raise ValueError
        return location_id, oldest
    except TypeError, KeyError, ValueError:
        raise WeatherRetentionGuardError("보존 검사 API 응답 형식 오류") from None


@asset(
    group_name="pinvi_weather_retention",
    # 일시 오류만 재시도한다(임계 미달·계약 위반은 `allow_retries=False`). jitter로 같은 분에
    # 몰린 다른 tenant 호출과 겹치지 않게 한다.
    retry_policy=RetryPolicy(
        max_retries=3, delay=60, backoff=Backoff.EXPONENTIAL, jitter=Jitter.PLUS_MINUS
    ),
    # schema가 없으면 run config 없는 launch(스케줄·UI)에서 op_config가 None이 된다.
    config_schema={
        "min_retention_days": Field(
            int, default_value=DEFAULT_MIN_RETENTION_DAYS, is_required=False
        ),
    },
    description=(
        f"kor-travel-weather 실효 보존이 {DEFAULT_MIN_RETENTION_DAYS}일 미만이면 실패하는 가드"
        "(T-367, ADR-068 G-3, 임계 ADR-073)"
    ),
)
async def pinvi_weather_retention_horizon_guard(  # type: ignore[no-untyped-def]
    context,
    notification_planner: PinviNotificationPlannerResource,
) -> dict[str, Any]:
    min_retention_days = int(
        context.op_config.get("min_retention_days", DEFAULT_MIN_RETENTION_DAYS)
    )
    now = datetime.now(UTC)
    async with call_log_scope(context):
        location_id, oldest_known_at = await _sample(notification_planner)

    result = evaluate_retention_horizon(
        location_id=location_id,
        oldest_known_at=oldest_known_at,
        now=now,
        min_retention_days=min_retention_days,
    )
    context.add_output_metadata(result.metadata())
    if not result.passed:
        raise WeatherRetentionGuardError(
            f"kor-travel-weather 실효 보존 {result.effective_retention_days:.1f}일 < "
            f"임계 {min_retention_days}일 (location_id={location_id}, "
            f"oldest_known_at={result.oldest_known_at})"
        )
    return result.metadata()
