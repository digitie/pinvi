"""장소 하나의 날씨 — 기본 카드(`/weather`)와 열어서 보는 상세(`/weather/detail`, ADR-086).

- `GET /trips/{trip_id}/pois/{poi_id}/weather` — 장소 목록의 날씨 배지(아이콘 + 현재 기온 + 오늘 최고/최저)가 늘
  읽는 기본 카드. 소스 선택(Map 경로/kor-travel-weather 공개 경로)과 503 정책은 `GET /features/{id}/weather`와 같다.
  예보 팝업은 상세가 오기 전·상세가 꺼졌거나 실패했을 때 이 카드를 그대로 보인다.
- `GET /trips/{trip_id}/pois/{poi_id}/weather/detail` — 사용자가 연 상세(예보 팝업·장소 정보 패널 "날씨·예보", 날짜
  날씨의 "+N" 펼침·지난 날 시간대별 — `date`)를 kor-travel-weather service 표면에서 직접 읽는다(ADR-086). 셰입은
  기본 카드와 같은 `FeatureWeatherCard`다. 설정(service token)이 없으면 404 `WEATHER_DETAIL_DISABLED`(화면은 기본
  카드로 남는다), weather를 지금 읽을 수 없으면 503 `WEATHER_DETAIL_UNAVAILABLE`(`details.reason`, `Retry-After`).

여행 멤버(읽기 권한 포함)면 볼 수 있다.
"""

from __future__ import annotations

import uuid
from datetime import date as Date
from typing import Annotated, Final

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kor_travel_map import OptionalKorTravelMapHttpClientDep
from app.clients.kor_travel_map_weather import create_map_weather_client
from app.clients.kor_travel_weather import OptionalKorTravelWeatherClientDep
from app.clients.kor_travel_weather_detail import (
    KorTravelWeatherDetailUnavailable,
    OptionalKorTravelWeatherDetailClientDep,
)
from app.core.config import settings
from app.core.deps import CurrentUserId, DbSession
from app.db.session import release_read_connection
from app.models.poi import TripDayPoi
from app.schemas.envelope import Envelope
from app.schemas.feature import FeatureWeatherCard
from app.services.poi import PoiNotFoundError, get_poi
from app.services.poi_weather import build_poi_weather_card, poi_coord, poi_weather_key
from app.services.trip import TripNotFoundError, TripPermissionError, get_trip_access
from app.services.weather_detail import build_weather_detail_card

router = APIRouter(prefix="/trips/{trip_id}/pois", tags=["pois"])


async def _readable_poi(
    db: AsyncSession, *, trip_id: uuid.UUID, poi_id: uuid.UUID, user_id: str
) -> TripDayPoi:
    try:
        await get_trip_access(db, trip_id=trip_id, user_id=uuid.UUID(user_id))
        return await get_poi(db, attachment_id=poi_id, trip_id=trip_id)
    except (TripNotFoundError, PoiNotFoundError) as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    except TripPermissionError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc


@router.get("/{poi_id}/weather", response_model=Envelope[FeatureWeatherCard])
async def get_poi_weather(
    trip_id: uuid.UUID,
    poi_id: uuid.UUID,
    current_user_id: CurrentUserId,
    db: DbSession,
    map_client: OptionalKorTravelMapHttpClientDep,
    weather_client: OptionalKorTravelWeatherClientDep,
) -> Envelope[FeatureWeatherCard]:
    poi = await _readable_poi(db, trip_id=trip_id, poi_id=poi_id, user_id=current_user_id)
    map_mode = settings.pinvi_kor_travel_map_weather_enabled
    map_weather_client = (
        create_map_weather_client(map_client)
        if map_mode and map_client is not None and map_client.has_service_token
        else None
    )
    if (map_mode and map_weather_client is None) or (not map_mode and weather_client is None):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "WEATHER_SERVICE_UNAVAILABLE",
                "message": "날씨 서비스가 일시적으로 사용 불가합니다.",
            },
        )
    card = await build_poi_weather_card(
        db,
        poi=poi,
        weather_client=weather_client,
        map_weather_client=map_weather_client,
        map_budget_seconds=settings.pinvi_kor_travel_map_weather_request_budget_seconds,
    )
    return Envelope.of(card)


# ── 상세 — kor-travel-weather service 표면 직접 (ADR-086) ───────────────────────────────────

#: weather·전송 분류 → 503 `details.reason`. 모르는 code는 `upstream_unavailable`로 접는다(원문 비노출).
_DETAIL_UNAVAILABLE_REASONS: Final[dict[str, str]] = {
    "DETAIL_UNAVAILABLE": "detail_unavailable",
    "UPSTREAM_AUTH": "upstream_auth",
    "UPSTREAM_DISABLED": "upstream_disabled",
    "UPSTREAM_TIMEOUT": "upstream_timeout",
    "UPSTREAM_UNAVAILABLE": "upstream_unavailable",
    "UPSTREAM_REJECTED": "upstream_rejected",
    "UPSTREAM_CONTRACT": "upstream_contract",
    "BULKHEAD_FULL": "busy",
    "CIRCUIT_OPEN": "upstream_unavailable",
}
#: PinVi 쪽 동시 상한(`BULKHEAD_FULL`)일 때 클라이언트에 주는 재시도 간격(초).
_BULKHEAD_RETRY_AFTER_SECONDS: Final = 5


def weather_detail_unavailable(exc: KorTravelWeatherDetailUnavailable) -> HTTPException:
    retry_after = exc.retry_after
    if retry_after is None and exc.code == "BULKHEAD_FULL":
        retry_after = _BULKHEAD_RETRY_AFTER_SECONDS
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail={
            "code": "WEATHER_DETAIL_UNAVAILABLE",
            "message": "날씨 상세를 일시적으로 불러올 수 없습니다.",
            "details": {
                "reason": _DETAIL_UNAVAILABLE_REASONS.get(exc.code, "upstream_unavailable")
            },
        },
        headers={"Retry-After": str(retry_after)} if retry_after else None,
    )


@router.get("/{poi_id}/weather/detail", response_model=Envelope[FeatureWeatherCard])
async def get_poi_weather_detail(
    trip_id: uuid.UUID,
    poi_id: uuid.UUID,
    current_user_id: CurrentUserId,
    db: DbSession,
    detail_client: OptionalKorTravelWeatherDetailClientDep,
    date: Annotated[
        Date | None, Query(description="대상 KST 날짜. 없으면 지금(관측 + 3일 예보 + 특보).")
    ] = None,
) -> Envelope[FeatureWeatherCard]:
    """열어서 보는 장소 날씨 상세 — kor-travel-weather에서 직접(ADR-086).

    `date`가 없으면 기본 카드와 같은 창(관측 + 지금부터 3일 예보 + 특보), 있으면 그 날짜로 자른 카드다 — 지난 날은 세
    구간 요약(weather 보존 14일 안), 오늘은 관측 + 남은 예보 + 끝난 구간 요약 + 특보, 앞날은 그날 예보(15일 안).
    창 밖 날짜와 좌표 없는 장소는 빈 카드다.
    """
    if detail_client is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "WEATHER_DETAIL_DISABLED",
                "message": "날씨 상세 기능이 꺼져 있습니다.",
            },
        )
    poi = await _readable_poi(db, trip_id=trip_id, poi_id=poi_id, user_id=current_user_id)
    key = poi_weather_key(poi)
    coord = poi_coord(poi)
    if coord is None:
        return Envelope.of(FeatureWeatherCard(feature_id=key))
    # weather 호출(최대 25초) 동안 커넥션을 쥐지 않게 권한 조회가 연 읽기 트랜잭션을 닫는다.
    await release_read_connection(db)
    lat, lon = coord
    try:
        card = await build_weather_detail_card(
            detail_client, key=key, lat=lat, lon=lon, target=date
        )
    except KorTravelWeatherDetailUnavailable as exc:
        raise weather_detail_unavailable(exc) from exc
    return Envelope.of(card)
