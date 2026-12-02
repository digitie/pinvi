"""관리자 weather-values — 사용자 카드와 같은 설정의 소스에서 정본 사실을 조립한다.

ADR-077의 Map 모드이면 관측·예보를 Map 상태로, 특보만 weather 직접으로 읽는다.
직접 모드는 기존 weather 경로를 유지하며 장애 시 다른 소스로 숨은 fallback하지 않는다.
공통 collect_weather_values가 해석·dedupe를 소유하며 직접 경로의 관리자 예산은 사용자 카드와
별도 설정을 사용한다. 관리자 투영은 provenance를 보존한다.

Map에 원천 dataset_key가 없으므로 null이다. 직접 weather 값은 실제 key를 보존한다.
정수 provider_dataset_id·dataset_display_name도 대응물이 없으면 null이며 known_at은 원문이다.
is_stale는 실제 선택한 사실의 지연 신호다. false만으로 최신 확인을 뜻하지 않는다.

좌표는 비공개 feature도 조회할 수 있는 admin 상세에서 얻는다. asof 축소는 사용자
단건 카드와 같고, 빈 결과는 조회 실패와 무자료를 구별하지 못하므로 UI는 판정 불가로 안내한다.

**ADR-086 (2026-12-02).** weather service 상세 client(`PINVI_KOR_TRAVEL_WEATHER_SERVICE_TOKEN`)가 있으면 위 두 모드와
무관하게 kor-travel-weather `/v1/service/weather/*`에서 직접 읽는다(관측·예보·세 구간 요약·특보 — 특보도 같은 묶음
응답이라 캐시를 거치지 않는다). `asof` 날짜 창은 사용자 상세와 같다(`weather_detail.detail_window` — 지난 날은 세
구간 요약). 일시 장애·모르는 부분은 빈 결과다(숨은 fallback 없음 — 위 원칙 그대로). 단 인증 거절·표면 꺼짐
(`UPSTREAM_AUTH`·`UPSTREAM_DISABLED` — weather 쪽 설정 문제)은 기존 경로로 읽는다. token이 없으면 지금과 같다.
"""

from __future__ import annotations

import logging
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kor_travel_map_weather import KorTravelMapWeatherClient
from app.clients.kor_travel_weather import KorTravelWeatherClient
from app.clients.kor_travel_weather_detail import (
    KorTravelWeatherDetailClient,
    KorTravelWeatherDetailUnavailable,
)
from app.core.config import settings
from app.core.time import KST
from app.db.session import release_read_connection
from app.schemas.admin import AdminFeatureWeatherMetric, AdminFeatureWeatherValuesResponse
from app.services.weather_card import collect_weather_values
from app.services.weather_detail import collect_detail_values_within_budget
from app.services.weather_metrics import WeatherFact, to_weather_metric

logger = logging.getLogger(__name__)

#: 상세 경로가 이 이유로 실패하면 기존 경로로 읽는다(설정 문제 — weather 쪽 token 제거·표면 꺼짐).
_FALL_BACK_CODES = frozenset({"UPSTREAM_AUTH", "UPSTREAM_DISABLED"})


def _to_admin_weather_metric(value: WeatherFact) -> AdminFeatureWeatherMetric:
    base = to_weather_metric(value)
    return AdminFeatureWeatherMetric(
        **base.model_dump(),
        provider_dataset_id=None,
        dataset_key=getattr(value, "dataset_key", None),
        dataset_display_name=None,
        known_at=value.known_at,
    )


async def build_admin_feature_weather_values(
    db: AsyncSession,
    *,
    feature_id: str,
    lat: float,
    lon: float,
    asof: datetime | None,
    weather_client: KorTravelWeatherClient | None,
    map_weather_client: KorTravelMapWeatherClient | None = None,
    map_budget_seconds: float = 5.0,
    detail_client: KorTravelWeatherDetailClient | None = None,
) -> AdminFeatureWeatherValuesResponse:
    """`feature_id`의 좌표로 `kor-travel-weather` 사실을 모아 admin weather-values로 투영."""
    deduped: Sequence[WeatherFact]
    latest_known: datetime | None
    if detail_client is not None:
        target = asof.astimezone(KST).date() if asof is not None else None
        # weather 호출 동안 커넥션을 쥐지 않게 권한 조회가 연 읽기 트랜잭션을 닫는다.
        await release_read_connection(db)
        try:
            result, _window = await collect_detail_values_within_budget(
                detail_client, lat=lat, lon=lon, target=target
            )
        except KorTravelWeatherDetailUnavailable as exc:
            if exc.code not in _FALL_BACK_CODES:
                # 관리자 화면은 빈 결과를 "판정 불가"로 안내한다 — 일시 장애·모르는 부분은 숨은 fallback을 하지 않는다.
                logger.warning(
                    "admin_weather_values.detail_failed: %s — 빈 결과(장애, no_data 아님)",
                    exc,
                    extra={"feature_id": feature_id, "code": exc.code},
                )
                return AdminFeatureWeatherValuesResponse(feature_id=feature_id, asof=asof)
            # weather 쪽 token이 빠졌거나 표면이 꺼졌다 — 설정 문제라 기존 경로(Map·공개 weather)로 읽는다.
            if map_weather_client is None and weather_client is None:
                return AdminFeatureWeatherValuesResponse(feature_id=feature_id, asof=asof)
            logger.warning(
                "admin_weather_values.detail_off_fallback: %s — 기존 경로로 읽는다",
                exc,
                extra={"feature_id": feature_id, "code": exc.code},
            )
        else:
            deduped, latest_known = result.values, result.latest_known
            return _response(feature_id, asof, deduped, latest_known)
    deduped, latest_known = await collect_weather_values(
        db,
        feature_id=feature_id,
        lat=lat,
        lon=lon,
        asof=asof,
        weather_client=weather_client,
        map_weather_client=map_weather_client,
        map_budget_seconds=map_budget_seconds,
        direct_budget_seconds=settings.pinvi_kor_travel_weather_admin_request_budget_seconds,
        fresh_alerts=True,
    )
    return _response(feature_id, asof, deduped, latest_known)


def _response(
    feature_id: str,
    asof: datetime | None,
    deduped: Sequence[WeatherFact],
    latest_known: datetime | None,
) -> AdminFeatureWeatherValuesResponse:
    if not deduped:
        return AdminFeatureWeatherValuesResponse(feature_id=feature_id, asof=asof)

    items = [_to_admin_weather_metric(value) for value in deduped]
    source_styles = sorted({item.forecast_style for item in items})

    return AdminFeatureWeatherValuesResponse(
        feature_id=feature_id,
        asof=asof,
        latest_at=latest_known,
        is_stale=any(value.source_stale for value in deduped),
        source_styles=source_styles,
        items=items,
    )
