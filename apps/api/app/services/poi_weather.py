"""저장한 POI의 생성 열은 평면 좌표와 coord를 모두 지원한다."""

from __future__ import annotations

from collections.abc import Iterator, Sequence

from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kor_travel_weather_detail import KorTravelWeatherDetailClient
from app.models.poi import TripDayPoi
from app.schemas.feature import FeatureWeatherCard
from app.services.alert_freshness import AlertFreshness
from app.services.weather_card import build_feature_weather_card


def poi_weather_key(poi: TripDayPoi) -> str:
    """위치 해석 캐시 키 — feature가 있으면 그 id(trip view와 캐시 공유), 없으면 POI 전용 키."""
    return poi.feature_id or f"poi:{poi.attachment_id}"


def poi_coord(poi: TripDayPoi) -> tuple[float, float] | None:
    """`(lat, lon)` — snapshot에 좌표가 없으면 None."""
    if poi.cache_target_lat is None or poi.cache_target_lon is None:
        return None
    return float(poi.cache_target_lat), float(poi.cache_target_lon)


def day_weather_keys(pois: Sequence[TripDayPoi]) -> Iterator[tuple[TripDayPoi, str, str]]:
    """일자별 표시 키와 새로고침 키. 같은 ID에 여러 좌표가 있으면 순서와 무관하게 분리한다."""
    groups: dict[tuple[int, str], dict[tuple[float, float] | None, str]] = {}
    for poi in pois:
        group = groups.setdefault((poi.day_index, poi_weather_key(poi)), {})
        coord = poi_coord(poi)
        key = f"poi:{poi.attachment_id}"
        # 충돌 그룹 내 같은 좌표는 가장 작은 POI 키로 갱신 간격을 공유한다.
        group[coord] = min(group.get(coord, key), key)
    for poi in pois:
        key = poi_weather_key(poi)
        group = groups[poi.day_index, key]
        if len(group) == 1:
            yield poi, key, key
        else:
            yield poi, f"poi:{poi.attachment_id}", group[poi_coord(poi)]


async def build_poi_weather_card(
    db: AsyncSession,
    *,
    poi: TripDayPoi,
    weather_client: KorTravelWeatherDetailClient,
    alerts: AlertFreshness | None = None,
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
        alerts=alerts,
    )
