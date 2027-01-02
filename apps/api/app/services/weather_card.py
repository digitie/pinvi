"""사용자 기본 카드는 부분 장애 시 확인된 값만 표시하고 상세 오류는 전용 라우트가 처리한다."""

from datetime import datetime

from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kor_travel_weather_detail import (
    KorTravelWeatherDetailClient,
    KorTravelWeatherDetailUnavailable,
)
from app.core.config import settings
from app.core.time import KST
from app.db.session import release_read_connection
from app.schemas.feature import FeatureWeatherCard
from app.services.alert_freshness import AlertFreshness, check_card
from app.services.weather_detail import build_weather_detail_card


async def build_feature_weather_card(
    db: AsyncSession,
    *,
    feature_id: str,
    lat: float,
    lon: float,
    asof: datetime | None,
    weather_client: KorTravelWeatherDetailClient,
    alerts: AlertFreshness | None = None,
) -> FeatureWeatherCard:
    await release_read_connection(db)
    target = asof.astimezone(KST).date() if asof else None
    today = datetime.now(KST).date()
    if target and target < today:
        return FeatureWeatherCard(feature_id=feature_id, asof=asof)
    try:
        card = await build_weather_detail_card(
            weather_client,
            key=feature_id,
            lat=lat,
            lon=lon,
            target=target,
            allow_partial=True,
            budget_seconds=settings.pinvi_kor_travel_weather_request_budget_seconds,
        )
    except KorTravelWeatherDetailUnavailable:
        card = FeatureWeatherCard(feature_id=feature_id, asof=asof)
    # 날씨를 읽지 못했어도 특보 수집이 끊긴 것은 알린다.
    return check_card(
        card.model_copy(update={"asof": asof}), alerts, shows_alerts=target in (None, today)
    )
