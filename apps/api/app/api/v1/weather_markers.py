"""Weather 영역 관측 마커."""

from __future__ import annotations

import asyncio
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status

from app.clients.kor_travel_weather_detail import (
    KorTravelWeatherDetailUnavailable,
    OptionalKorTravelWeatherDetailClientDep,
)
from app.core.bbox import MAX_ZOOM, MIN_ZOOM, parse_bbox
from app.core.config import settings
from app.core.deps import CurrentUserId
from app.schemas.envelope import Envelope
from app.schemas.weather_map import WeatherMarkersInBoundsResponse
from app.services.weather_map_markers import (
    build_weather_markers_in_bounds,
)

router = APIRouter(prefix="/weather", tags=["weather"])

_DEFAULT_LIMIT = 100
_MAX_LIMIT = 100


def _weather_unavailable() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail={
            "code": "WEATHER_SERVICE_UNAVAILABLE",
            "message": "날씨 서비스가 일시적으로 사용 불가합니다.",
        },
    )


@router.get(
    "/markers-in-bounds",
    response_model=Envelope[WeatherMarkersInBoundsResponse],
)
async def weather_markers_in_bounds(
    _current_user: CurrentUserId,
    weather_client: OptionalKorTravelWeatherDetailClientDep,
    bbox: Annotated[str, Query(description="min_lon,min_lat,max_lon,max_lat")],
    zoom: Annotated[int, Query(ge=MIN_ZOOM, le=MAX_ZOOM)],
    limit: Annotated[int, Query(ge=1, le=_MAX_LIMIT)] = _DEFAULT_LIMIT,
) -> Envelope[WeatherMarkersInBoundsResponse]:
    bbox_obj = parse_bbox(bbox)
    if not settings.pinvi_kor_travel_weather_map_markers_enabled:
        return Envelope.of(WeatherMarkersInBoundsResponse(items=[], zoom=zoom, bbox=bbox_obj))
    if weather_client is None:
        raise _weather_unavailable()
    try:
        async with asyncio.timeout(settings.pinvi_kor_travel_weather_request_budget_seconds):
            items = await build_weather_markers_in_bounds(
                bbox=bbox_obj, zoom=zoom, limit=limit, weather_client=weather_client
            )
    except (KorTravelWeatherDetailUnavailable, TimeoutError) as exc:
        raise _weather_unavailable() from exc
    return Envelope.of(WeatherMarkersInBoundsResponse(items=items, zoom=zoom, bbox=bbox_obj))
