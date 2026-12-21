"""관리자도 Weather에서 직접 읽고 출처와 지연 신호를 보존한다."""

from __future__ import annotations

import logging
from collections.abc import Sequence
from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kor_travel_weather_detail import (
    KorTravelWeatherDetailClient,
    KorTravelWeatherDetailUnavailable,
)
from app.core.config import settings
from app.core.time import KST
from app.db.session import release_read_connection
from app.schemas.admin import AdminFeatureWeatherMetric, AdminFeatureWeatherValuesResponse
from app.services.weather_detail import collect_detail_values_within_budget
from app.services.weather_metrics import WeatherFact, to_weather_metric

logger = logging.getLogger(__name__)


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
    detail_client: KorTravelWeatherDetailClient,
) -> AdminFeatureWeatherValuesResponse:
    await release_read_connection(db)
    try:
        result, _ = await collect_detail_values_within_budget(
            detail_client,
            lat=lat,
            lon=lon,
            target=asof.astimezone(KST).date() if asof else None,
            budget_seconds=settings.pinvi_kor_travel_weather_admin_request_budget_seconds,
        )
    except KorTravelWeatherDetailUnavailable:
        return AdminFeatureWeatherValuesResponse(feature_id=feature_id, asof=asof)
    return _response(feature_id, asof, result.values, result.latest_known)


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
