"""영역별 관측을 기존 온도·강수 아이콘으로 변환한다."""

from __future__ import annotations

import logging
from collections.abc import Sequence

from kortravelcommon.feature import GeoPoint
from pydantic import ValidationError

from app.clients.kor_travel_weather_detail import (
    KorTravelWeatherDetailClient,
    KorTravelWeatherDetailUnavailable,
)
from app.schemas.feature import BBox, Coord
from app.schemas.weather_map import WeatherCondition, WeatherMapMarker
from app.services.weather_map_state import (
    MapWeatherContractError,
    MapWeatherLocation,
    observation_values,
    parse_location_list,
)
from app.services.weather_metrics import WeatherFact, dedupe_by_provider_priority, normalize_metric

logger = logging.getLogger(__name__)

#: 도시/지역 스케일부터 표시(§ 모듈 docstring). 5~7은 항상 빈 목록.
MIN_WEATHER_MARKER_ZOOM = 8
_TEMP_NORM_KEYS = {"T1H", "TMP"}
_PRECIP_NORM_KEYS = {"RN1", "PCP"}


def _pick_temperature(deduped: Sequence[WeatherFact]) -> tuple[float, str] | None:
    """안전 정규화된 온도(`T1H`/`TMP`) 중 가장 최근 수신 값을 하나 고릅니다. 없으면 `None`."""

    candidates: list[tuple[WeatherFact, float]] = []
    for value in deduped:
        norm_key, number, _unit = normalize_metric(value)
        if norm_key in _TEMP_NORM_KEYS and number is not None:
            candidates.append((value, number))
    if not candidates:
        return None
    best_value, best_number = max(
        candidates, key=lambda pair: pair[0].known_at or pair[0].collected_at
    )
    return best_number, best_value.provider


def _derive_condition(
    deduped: Sequence[WeatherFact], *, temperature_c: float | None
) -> WeatherCondition:
    """강수 신호가 있을 때만 rainy/snowy로 판정하고, 없으면 항상 cloudy(§ 모듈 docstring)."""

    for value in deduped:
        norm_key, number, _unit = normalize_metric(value)
        if norm_key in _PRECIP_NORM_KEYS and number is not None and number > 0:
            if temperature_c is not None and temperature_c <= 0:
                return "snowy"
            return "rainy"
    return "cloudy"


def _marker(
    *, location_id: str, name: str, lon: float, lat: float, values: Sequence[WeatherFact]
) -> WeatherMapMarker | None:
    deduped = dedupe_by_provider_priority(values)
    temperature = _pick_temperature(deduped)
    if temperature is None:
        return None
    temperature_c, provider = temperature
    condition = _derive_condition(deduped, temperature_c=temperature_c)
    try:
        return WeatherMapMarker(
            location_id=location_id,
            name=name,
            coord=Coord(lon=lon, lat=lat),
            temperature_c=temperature_c,
            condition=condition,
            provider=provider,
        )
    except ValidationError:
        logger.warning(
            "weather_map_markers.invalid_marker_skipped",
            extra={"location_id": location_id},
        )
        return None


def _marker_from_location(item: MapWeatherLocation) -> WeatherMapMarker | None:
    """Weather 위치와 최신 관측 → marker. 좌표·관측이 없으면 `None`."""
    if item.coord is None or not item.observations:
        return None
    return _marker(
        location_id=item.location_id,
        name=item.name,
        lon=float(item.coord.lon),
        lat=float(item.coord.lat),
        values=observation_values(item.location_id, item.observations),
    )


async def build_weather_markers_in_bounds(
    *,
    bbox: BBox,
    zoom: int,
    limit: int,
    weather_client: KorTravelWeatherDetailClient,
) -> list[WeatherMapMarker]:
    if zoom < MIN_WEATHER_MARKER_ZOOM:
        return []
    clipped = bbox.as_tuple()
    if clipped[0] >= clipped[2] or clipped[1] >= clipped[3]:
        return []
    try:
        listing = parse_location_list(await weather_client.markers(bbox=clipped, limit=limit))
    except MapWeatherContractError as exc:
        raise KorTravelWeatherDetailUnavailable(
            "영역 관측 응답 형식 오류", code="UPSTREAM_CONTRACT"
        ) from exc
    if any(item.observations for item in listing.items) and listing.current_freshness is None:
        raise KorTravelWeatherDetailUnavailable("관측 저장소 미준비", code="UPSTREAM_UNAVAILABLE")
    markers = [_marker_from_location(item) for item in listing.items]
    return [
        marker
        for marker in markers
        if marker is not None
        and GeoPoint(lon=marker.coord.lon, lat=marker.coord.lat).in_bounds(
            west=clipped[0], south=clipped[1], east=clipped[2], north=clipped[3]
        )
    ][:limit]
