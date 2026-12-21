"""저장한 POI의 생성 열은 평면 좌표와 coord를 모두 지원한다."""

from __future__ import annotations

from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kor_travel_weather_detail import KorTravelWeatherDetailClient
from app.models.poi import TripDayPoi
from app.schemas.feature import FeatureWeatherCard
from app.services.weather_card import build_feature_weather_card


def poi_weather_key(poi: TripDayPoi) -> str:
    """위치 해석 캐시 키 — feature가 있으면 그 id(trip view와 캐시 공유), 없으면 POI 전용 키."""
    return poi.feature_id or f"poi:{poi.attachment_id}"


def poi_coord(poi: TripDayPoi) -> tuple[float, float] | None:
    """`(lat, lon)` — snapshot에 좌표가 없으면 None."""
    if poi.cache_target_lat is None or poi.cache_target_lon is None:
        return None
    return float(poi.cache_target_lat), float(poi.cache_target_lon)


async def build_poi_weather_card(
    db: AsyncSession,
    *,
    poi: TripDayPoi,
    weather_client: KorTravelWeatherDetailClient,
) -> FeatureWeatherCard:
    """POI 좌표의 현재 날씨·예보·특보 카드. 좌표가 없으면 빈 카드(`metrics=[]`)다."""
    key = poi_weather_key(poi)
    coord = poi_coord(poi)
    if coord is None:
        return FeatureWeatherCard(feature_id=key)
    lat, lon = coord
    return await build_feature_weather_card(
        db,
        feature_id=key,
        lat=lat,
        lon=lon,
        asof=None,
        weather_client=weather_client,
    )
