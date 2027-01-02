"""`/transport/*` — 지도 transport 레이어(주유소·휴게소·고속도로 돌발·공항), Transport 직결 (ADR-076).

교통 상태는 Transport `/v1/service/transport/*`로만 읽는다. 엔드포인트 계약은 `docs/api/transport.md`.

- `/transport/status`·`/transport/markers-in-bounds`는 **5xx를 내지 않는다** — Transport 장애·적재 전은 레이어별
  상태로 강등한다(지도·여행 화면 보호). 90일 넘게 유가 자료에 없는 주유소는 마커에서 빼고, 상세에는
  `operation_unconfirmed`를 단다(`services/fuel_unobserved.py`).
- 상세·가격 추이는 사용자가 연 대화상자의 요청이라 404 `TRANSPORT_FEATURE_NOT_FOUND`·503
  `TRANSPORT_UNAVAILABLE`/`TRANSPORT_DISABLED`를 그대로 낸다.
- `PINVI_KOR_TRAVEL_MAP_TRANSPORT_ENABLED`가 꺼져 있으면(기본) Transport를 부르지 않는다.
- 예외(ADR-086): 주유소 상세의 가격 등급·지역 비교·30일 이력(`/fuel-stations/opinet/{station_id}/…`), 공항 상세의
  오늘 출도착·주차(`/airports/iata/{iata}/…`), 지하철역 시간표와 앞뒤 역(`/rail-stations/timetable`·`/detail`)은
  kor-travel-transport service export를 서버가 직접 부른다. 설정이 없으면 404 `TRANSPORT_EXPORT_DISABLED`.
- 여객선 항구의 하루 시간표(`/ferry-ports/timetable`)도 같은 방식이다.
"""

from __future__ import annotations

import asyncio
import logging
import math
import re
from datetime import date, timedelta
from typing import Annotated, Any, Final, NoReturn

from fastapi import APIRouter, HTTPException, Path, Query, status
from kortravelcommon.feature import GeoPoint
from pydantic import ValidationError

from app.clients.kor_travel_map import (
    KorTravelMapClient,
    KorTravelMapError,
    OptionalKorTravelMapHttpClientDep,
)
from app.clients.kor_travel_transport import (
    IDENTITY_KEY_MAX_LENGTH,
    KorTravelTransportClient,
    KorTravelTransportError,
    KorTravelTransportNotFound,
    KorTravelTransportUnavailable,
    OptionalKorTravelTransportClientDep,
    is_general_rail_key,
)
from app.clients.kor_travel_transport_ferry import read_ferry_supplement, read_ferry_timetable
from app.clients.kor_travel_transport_state import TransportStateClient
from app.core.bbox import MAX_ZOOM, MIN_ZOOM, ViewportQuery
from app.core.config import settings
from app.core.deps import CurrentUserId
from app.core.time import kst_now
from app.schemas.envelope import Envelope
from app.schemas.feature import BBox
from app.schemas.mobility import (
    Dataset,
    MobilityPage,
    Parking,
    ParkingPage,
    ParkLots,
    ShelterPage,
    SmallFerryPage,
    StationPage,
)
from app.schemas.transport import (
    TRANSPORT_LAYERS,
    AirportBusesResponse,
    AirportDepartureResponse,
    AirportFlight,
    AirportFlightsResponse,
    AirportParkingLot,
    AirportParkingResponse,
    AirportParkingTotals,
    AirportParkingTypicalNow,
    AirportParkingWeekdayHour,
    FerrySupplementResponse,
    FerryTimetableResponse,
    FuelPriceDistribution,
    FuelPriceHistoryResponse,
    FuelProductCode,
    FuelStationItem,
    FuelStationPriceDistributionResponse,
    FuelStationPricePoint,
    FuelStationPriceTrendResponse,
    FuelStationSummary,
    RailDestinationGroup,
    RailStationDetailResponse,
    RailStationPlace,
    RailStationTimetableResponse,
    TransportDetailResponse,
    TransportLayer,
    TransportLayerResult,
    TransportLayerStatus,
    TransportMarkersInBoundsResponse,
    TransportMarkersNearResponse,
    TransportStatusResponse,
)
from app.services import transport_layers
from app.services.fuel_unobserved import UnobservedFuelStationsDep

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/transport", tags=["transport"])

_DEFAULT_LIMIT = 200
#: Transport `/v1/service/transport/*` `limit` 상한과 같다.
_MAX_LIMIT = 500
#: Transport path `feature_id` 패턴(`^[A-Za-z0-9_\-]+$`, 1..128) — Transport에 닿기 전에 막는다(경로 주입 차단).
_FEATURE_ID_PATTERN = r"^[A-Za-z0-9_\-]+$"

FeatureIdPath = Annotated[str, Path(min_length=1, max_length=128, pattern=_FEATURE_ID_PATTERN)]


def _unavailable(code: str = "TRANSPORT_UNAVAILABLE") -> HTTPException:
    message = (
        "교통 정보 기능이 꺼져 있습니다."
        if code == "TRANSPORT_DISABLED"
        else "교통 정보를 일시적으로 불러올 수 없습니다."
    )
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail={"code": code, "message": message},
    )


def _require_client(client: KorTravelTransportClient | None) -> TransportStateClient:
    if not settings.pinvi_kor_travel_map_transport_enabled:
        raise _unavailable("TRANSPORT_DISABLED")
    if client is None:
        raise _unavailable()
    return TransportStateClient(client)


def _raise_for(exc: KorTravelTransportError) -> NoReturn:
    if isinstance(exc, KorTravelTransportNotFound):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "TRANSPORT_FEATURE_NOT_FOUND",
                "message": "교통 정보 항목을 찾을 수 없습니다.",
            },
        ) from exc
    raise _unavailable() from exc


def _parse_bbox(raw: str) -> BBox:
    """`min_lon,min_lat,max_lon,max_lat` → 국내 범위(`BBox` 제약)로 clamp한 `BBox`.

    `core.bbox.parse_bbox`는 범위 밖 값에서 `BBox` 검증 오류(500)를 낸다 — 이 표면은 5xx를 내지 않으므로
    범위 밖은 clamp하고, 숫자가 아니거나 비유한·빈 교차면 400이다.
    """
    invalid = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail={
            "code": "VALIDATION_ERROR",
            "message": "bbox 는 'min_lon,min_lat,max_lon,max_lat' 형식이어야 합니다.",
        },
    )
    parts = raw.split(",")
    if len(parts) != 4:
        raise invalid
    try:
        w, s, e, n = (float(p) for p in parts)
    except ValueError as exc:
        raise invalid from exc
    if not all(math.isfinite(v) for v in (w, s, e, n)):
        raise invalid

    def clamp(value: float, lo: float, hi: float) -> float:
        return min(hi, max(lo, value))

    return BBox(
        lng_min=clamp(min(w, e), 124.0, 132.0),
        lat_min=clamp(min(s, n), 33.0, 43.0),
        lng_max=clamp(max(w, e), 124.0, 132.0),
        lat_max=clamp(max(s, n), 33.0, 43.0),
    )


def _parse_layers(raw: list[str] | None) -> list[TransportLayer]:
    """`layers`(반복 또는 쉼표 구분) → 중복 없는 레이어 목록. 생략하면 전부."""
    if not raw:
        return list(TRANSPORT_LAYERS)
    wanted = {part.strip() for value in raw for part in value.split(",") if part.strip()}
    unknown = wanted - set(TRANSPORT_LAYERS)
    if unknown or not wanted:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "VALIDATION_ERROR",
                "message": f"layers는 {', '.join(TRANSPORT_LAYERS)} 중에서 고릅니다.",
            },
        )
    return [layer for layer in TRANSPORT_LAYERS if layer in wanted]


@router.get("/status", response_model=Envelope[TransportStatusResponse])
async def transport_status(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
) -> Envelope[TransportStatusResponse]:
    """레이어 컨트롤 표시 여부·레이어별 가용성. 꺼져 있으면 ``enabled=false``(Transport 미호출)."""
    if not settings.pinvi_kor_travel_map_transport_enabled:
        return Envelope.of(TransportStatusResponse(enabled=False))
    if client is None:
        return Envelope.of(
            TransportStatusResponse(
                enabled=True,
                layers=[
                    TransportLayerStatus(
                        layer=layer, available=False, reason="UPSTREAM_UNAVAILABLE"
                    )
                    for layer in TRANSPORT_LAYERS
                ],
            )
        )
    return Envelope.of(
        TransportStatusResponse(
            enabled=True,
            layers=await transport_layers.layer_status(TransportStateClient(client)),
        )
    )


@router.get("/markers-in-bounds", response_model=Envelope[TransportMarkersInBoundsResponse])
async def transport_markers_in_bounds(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    unobserved: UnobservedFuelStationsDep,
    bbox: ViewportQuery,
    zoom: Annotated[int, Query(ge=MIN_ZOOM, le=MAX_ZOOM)],
    layers: Annotated[list[str] | None, Query(max_length=8)] = None,
    limit: Annotated[int, Query(ge=1, le=_MAX_LIMIT)] = _DEFAULT_LIMIT,
) -> Envelope[TransportMarkersInBoundsResponse]:
    """viewport 안 transport 마커. 레이어마다 ``status``로 강등하고 5xx를 내지 않는다."""
    bbox_obj = _parse_bbox(bbox)
    wanted = _parse_layers(layers)
    if not settings.pinvi_kor_travel_map_transport_enabled:
        results = transport_layers.disabled_layers(wanted)
    elif client is None:
        results = [
            TransportLayerResult(layer=layer, status="unavailable", reason="UPSTREAM_UNAVAILABLE")
            for layer in wanted
        ]
    else:
        results = await transport_layers.markers_in_bounds(
            TransportStateClient(client),
            bbox=bbox_obj.as_tuple(),
            layers=wanted,
            limit=limit,
            unobserved=unobserved.current(),
        )
    return Envelope.of(TransportMarkersInBoundsResponse(bbox=bbox_obj, zoom=zoom, layers=results))


def _parse_points(raw: str) -> list[tuple[float, float]]:
    """`lon,lat;lon,lat;…` → 국내 범위 기준 장소 목록(중복 제거, 순서 유지).

    국내 범위(`BBox` 제약) 밖이거나 숫자가 아니면 400이다 — 여행 장소는 국내 좌표다.
    """
    invalid = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail={
            "code": "VALIDATION_ERROR",
            "message": (
                "points 는 'lon,lat;lon,lat' 형식의 국내 좌표"
                f"(최대 {transport_layers.NEAR_MAX_POINTS}곳)여야 합니다."
            ),
        },
    )
    points: list[tuple[float, float]] = []
    for part in raw.split(";"):
        if not part.strip():
            continue
        values = part.split(",")
        if len(values) != 2:
            raise invalid
        try:
            lon, lat = (float(v) for v in values)
            position = GeoPoint(lon=lon, lat=lat)
        except ValueError as exc:
            raise invalid from exc
        if not position.in_bounds(west=124, south=33, east=132, north=43):
            raise invalid
        point = (round(position.lon, 6), round(position.lat, 6))
        if point not in points:
            points.append(point)
    if len(points) > transport_layers.NEAR_MAX_POINTS:
        raise invalid
    return points


def _parse_near_layers(raw: list[str] | None) -> list[TransportLayer]:
    """반경 표면 레이어 — `NEAR_RADIUS_M`에 있는 레이어만. 생략하면 그 전부."""
    allowed = list(transport_layers.NEAR_RADIUS_M)
    if not raw:
        return allowed
    wanted = {part.strip() for value in raw for part in value.split(",") if part.strip()}
    if not wanted or wanted - set(allowed):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "VALIDATION_ERROR",
                "message": f"layers는 {', '.join(allowed)} 중에서 고릅니다.",
            },
        )
    return [layer for layer in allowed if layer in wanted]


@router.get("/markers-near", response_model=Envelope[TransportMarkersNearResponse])
async def transport_markers_near(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    unobserved: UnobservedFuelStationsDep,
    points: Annotated[
        str,
        Query(
            max_length=2_000,
            description="기준 장소 'lon,lat;lon,lat'(여행 장소, 최대 60곳). 비우면 빈 결과.",
        ),
    ] = "",
    layers: Annotated[list[str] | None, Query(max_length=8)] = None,
    limit: Annotated[int, Query(ge=1, le=_MAX_LIMIT)] = _DEFAULT_LIMIT,
) -> Envelope[TransportMarkersNearResponse]:
    """기준 장소들에서 레이어별 반경(주유소 10 km·교통 돌발 20 km) 안의 항목. 5xx를 내지 않는다."""
    parsed_points = _parse_points(points)
    wanted = _parse_near_layers(layers)
    if not settings.pinvi_kor_travel_map_transport_enabled:
        results = transport_layers.disabled_layers(wanted)
    elif client is None:
        results = [
            TransportLayerResult(layer=layer, status="unavailable", reason="UPSTREAM_UNAVAILABLE")
            for layer in wanted
        ]
    else:
        results = await transport_layers.markers_near_points(
            TransportStateClient(client),
            points=parsed_points,
            layers=wanted,
            limit=limit,
            unobserved=unobserved.current(),
        )
    return Envelope.of(
        TransportMarkersNearResponse(
            radius_m={layer: transport_layers.NEAR_RADIUS_M[layer] for layer in wanted},
            layers=results,
        )
    )


async def _detail(
    client: KorTravelTransportClient | None, layer: TransportLayer, feature_id: str
) -> Envelope[TransportDetailResponse]:
    resolved = _require_client(client)
    try:
        return Envelope.of(await transport_layers.detail(resolved, layer, feature_id))
    except KorTravelTransportError as exc:
        _raise_for(exc)


@router.get("/fuel-stations/{feature_id}", response_model=Envelope[TransportDetailResponse])
async def fuel_station_detail(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    unobserved: UnobservedFuelStationsDep,
    feature_id: FeatureIdPath,
) -> Envelope[TransportDetailResponse]:
    envelope = await _detail(client, "fuel_station", feature_id)
    item = envelope.data.item
    # ADR-086 — 웹이 첫 화면부터 새 시트/예전 시트를 고르게 한다(꺼진 배포에서 탐색 요청·화면 점프 없음).
    envelope.data.fuel_insights_available = isinstance(item, FuelStationItem) and bool(
        item.natural_key and item.natural_key.strip()
    )
    envelope.data.operation_unconfirmed = transport_layers.is_unobserved(item, unobserved.current())
    return envelope


@router.get("/rest-areas/{feature_id}", response_model=Envelope[TransportDetailResponse])
async def rest_area_detail(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    feature_id: FeatureIdPath,
) -> Envelope[TransportDetailResponse]:
    return await _detail(client, "rest_area", feature_id)


@router.get("/highway-incidents/{feature_id}", response_model=Envelope[TransportDetailResponse])
async def highway_incident_detail(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    feature_id: FeatureIdPath,
) -> Envelope[TransportDetailResponse]:
    return await _detail(client, "highway_incident", feature_id)


@router.get("/airports/{feature_id}", response_model=Envelope[TransportDetailResponse])
async def airport_detail(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    feature_id: FeatureIdPath,
) -> Envelope[TransportDetailResponse]:
    return await _detail(client, "airport", feature_id)


@router.get(
    "/fuel-stations/{feature_id}/price-history",
    response_model=Envelope[FuelPriceHistoryResponse],
)
async def fuel_station_price_history(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    feature_id: FeatureIdPath,
    product_key: Annotated[str | None, Query(min_length=1, max_length=40)] = None,
    days: Annotated[int, Query(ge=1, le=90)] = 30,
) -> Envelope[FuelPriceHistoryResponse]:
    """가격 추이. 추이가 없으면 200 + ``status=unavailable``(transport가 아직 내보내지 않음 등)."""
    resolved = _require_client(client)
    try:
        return Envelope.of(
            await transport_layers.fuel_price_history(
                resolved,
                feature_id,
                product_key=product_key,
                days=days,
                now=kst_now(),
            )
        )
    except KorTravelTransportError as exc:
        _raise_for(exc)


# ── 주유소 가격 비교·이력 — kor-travel-transport service export 직접 (ADR-086) ─────────────────
# 키는 교통 상세의 `natural_key`(오피넷 uni_id)다. 상태 feature_id 경로(`/fuel-stations/{feature_id}`)와
# 섞이지 않게 `opinet/` 아래에 둔다. 설정(base URL + token)이 없으면 404 `TRANSPORT_EXPORT_DISABLED` —
# 웹 시트는 이 code를 보고 예전 모습(기존 "가격 추이 보기")으로 남는다.

#: 오피넷 uni_id(예 ``A0000104``, 선행 0 유지). transport 경로에 그대로 넣으므로 경로 주입을 여기서 막는다.
OpinetStationIdPath = Annotated[str, Path(min_length=1, max_length=32, pattern=r"^[A-Za-z0-9]+$")]

#: transport 404 code → PinVi `details.reason`. 셋 다 "비교 영역을 숨긴다"이고 다음 수집이 풀 수 있다.
_COMPARISON_NOT_FOUND_REASONS: dict[str, str] = {
    "STATION_NOT_FOUND": "station_not_found",
    "STATION_REGION_UNKNOWN": "station_region_unknown",
    "STATION_NOT_PRICED": "station_not_priced",
}
#: transport·전송 분류 → PinVi 503 `details.reason`. 모르는 code는 `upstream_unavailable`로 접는다(원문 비노출).
_EXPORT_UNAVAILABLE_REASONS: dict[str, str] = {
    "EXPORT_NO_PUBLISHED_STATISTICS": "no_published_statistics",
    "EXPORT_NO_HISTORY": "no_history",
    "EXPORT_QUERY_TIMEOUT": "query_timeout",
    "EXPORT_BUSY": "busy",
    "TRANSIENT_DB": "transient_db",
    "UPSTREAM_AUTH": "upstream_auth",
    "UPSTREAM_TIMEOUT": "upstream_timeout",
    "UPSTREAM_UNAVAILABLE": "upstream_unavailable",
    "UPSTREAM_REJECTED": "upstream_rejected",
    "UPSTREAM_CONTRACT": "upstream_contract",
    "BULKHEAD_FULL": "busy",
    "CIRCUIT_OPEN": "upstream_unavailable",
    # 공항 출도착(transport `docs/service-airport-detail.md`).
    "FLIGHTS_UPSTREAM_UNAVAILABLE": "flights_upstream_unavailable",
    "FLIGHTS_RATE_LIMITED": "flights_rate_limited",
}


_FUEL_DISABLED_MESSAGE = "주유소 가격 비교 기능이 꺼져 있습니다."
_FUEL_UNAVAILABLE_MESSAGE = "주유소 가격 정보를 일시적으로 불러올 수 없습니다."


def _require_export_client(
    client: KorTravelTransportClient | None, message: str = _FUEL_DISABLED_MESSAGE
) -> KorTravelTransportClient:
    if client is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "TRANSPORT_EXPORT_DISABLED", "message": message},
        )
    return client


#: PinVi 쪽 동시 상한(`BULKHEAD_FULL`)일 때 클라이언트에 주는 재시도 간격(초) — 자리는 수 초 안에 빈다.
_BULKHEAD_RETRY_AFTER_SECONDS = 5


def _export_unavailable(
    code: str, retry_after: int | None = None, *, message: str = _FUEL_UNAVAILABLE_MESSAGE
) -> HTTPException:
    if retry_after is None and code == "BULKHEAD_FULL":
        retry_after = _BULKHEAD_RETRY_AFTER_SECONDS
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail={
            "code": "TRANSPORT_EXPORT_UNAVAILABLE",
            "message": message,
            "details": {"reason": _EXPORT_UNAVAILABLE_REASONS.get(code, "upstream_unavailable")},
        },
        headers={"Retry-After": str(retry_after)} if retry_after else None,
    )


def _raise_export(
    exc: KorTravelTransportError,
    *,
    not_found: HTTPException,
    message: str = _FUEL_UNAVAILABLE_MESSAGE,
) -> NoReturn:
    if isinstance(exc, KorTravelTransportUnavailable):
        raise _export_unavailable(exc.code, exc.retry_after, message=message) from exc
    if isinstance(exc, KorTravelTransportNotFound):
        raise not_found from exc
    raise _export_unavailable("UPSTREAM_UNAVAILABLE", message=message) from exc


def _source_stale(body: dict[str, object]) -> bool:
    meta = body.get("meta")
    return isinstance(meta, dict) and meta.get("source_status") == "stale"


@router.get(
    "/fuel-stations/opinet/{station_id}/price-distribution",
    response_model=Envelope[FuelStationPriceDistributionResponse],
)
async def fuel_station_price_distribution(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    station_id: OpinetStationIdPath,
    product_code: FuelProductCode | None = None,
) -> Envelope[FuelStationPriceDistributionResponse]:
    """가격 등급(유종 배지)·시군구/시도/전국 비교(링)·시군구 분포. 생략한 유종은 transport가 고른다.

    404 ``TRANSPORT_EXPORT_DISABLED``(설정 없음) · 404 ``FUEL_STATION_COMPARISON_UNAVAILABLE``(``details.reason``
    = station_not_found | station_region_unknown | station_not_priced) · 503 ``TRANSPORT_EXPORT_UNAVAILABLE``
    (``details.reason``, transport가 준 `Retry-After`를 그대로 싣는다).
    """
    resolved = _require_export_client(client)
    try:
        body = await resolved.fuel_price_distribution(station_id, product_code=product_code)
    except KorTravelTransportNotFound as exc:
        reason = _COMPARISON_NOT_FOUND_REASONS.get(exc.code or "")
        if reason is None:
            # 이 경로의 station 404는 모두 code가 있다 — code 없는 404는 인증 실패(경로 은닉)다.
            logger.warning("transport.fuel_distribution_hidden_404")
            raise _export_unavailable("UPSTREAM_AUTH") from exc
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "FUEL_STATION_COMPARISON_UNAVAILABLE",
                "message": "이 주유소는 지역 가격 비교를 제공하지 않습니다.",
                "details": {"reason": reason},
            },
        ) from exc
    except KorTravelTransportError as exc:
        _raise_export(exc, not_found=_export_unavailable("UPSTREAM_UNAVAILABLE"))
    try:
        # Fuel 공유 링크는 오피넷 uni_id가 아니라 같은 응답의 공개 주유소 번호를 쓴다.
        dist = body.get("distribution")
        station = dist.get("station") if isinstance(dist, dict) else None
        key = station.get("station_id") if isinstance(station, dict) else None
        result = FuelStationPriceDistributionResponse(
            public_station_key=(str(key) if type(key) is int and 0 < key <= 2**53 - 1 else None),
            station_id=station_id,
            station=FuelStationSummary.model_validate(body.get("station")),
            stale=_source_stale(body),
            distribution=FuelPriceDistribution.model_validate(body.get("distribution")),
        )
    except ValidationError as exc:
        logger.warning("transport.fuel_distribution_contract", extra={"errors": exc.error_count()})
        raise _export_unavailable("UPSTREAM_CONTRACT") from exc
    return Envelope.of(result)


@router.get(
    "/fuel-stations/opinet/{station_id}/price-history",
    response_model=Envelope[FuelStationPriceTrendResponse],
)
async def fuel_station_price_trend(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    station_id: OpinetStationIdPath,
) -> Envelope[FuelStationPriceTrendResponse]:
    """최근 30일 모든 유종 가격 이력(최신순, 가격 null 포함). 차트는 웹이 그린다.

    404 ``TRANSPORT_EXPORT_DISABLED`` · 404 ``FUEL_STATION_HISTORY_NOT_FOUND``(모르는 주유소) · 503
    ``TRANSPORT_EXPORT_UNAVAILABLE``(``no_history``·``query_timeout`` 등, `Retry-After` 전달).
    """
    resolved = _require_export_client(client)
    try:
        body = await resolved.fuel_price_history(station_id)
    except KorTravelTransportError as exc:
        if isinstance(exc, KorTravelTransportNotFound):
            # 모르는 주유소일 수도, 토큰·allowlist 거절(경로 은닉)일 수도 있다 — 운영에서 구분할 수 있게 남긴다.
            logger.warning("transport.fuel_history_404", extra={"code": exc.code})
        _raise_export(
            exc,
            not_found=HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={
                    "code": "FUEL_STATION_HISTORY_NOT_FOUND",
                    "message": "이 주유소의 가격 이력이 없습니다.",
                },
            ),
        )
    raw_items = body.get("items")
    if not isinstance(raw_items, list):
        logger.warning("transport.fuel_history_contract", extra={"errors": "items"})
        raise _export_unavailable("UPSTREAM_CONTRACT")
    try:
        result = FuelStationPriceTrendResponse(
            station_id=station_id,
            stale=_source_stale(body),
            truncated=body.get("has_more") is True,
            items=[FuelStationPricePoint.model_validate(item) for item in raw_items],
        )
    except ValidationError as exc:
        logger.warning("transport.fuel_history_contract", extra={"errors": exc.error_count()})
        raise _export_unavailable("UPSTREAM_CONTRACT") from exc
    return Envelope.of(result)


# ── 공항 상세·지하철역 시간표 — kor-travel-transport service export 직접 (ADR-086) ────────────────
# 키는 장소 상세 카드의 `transport_ref`(Map 공개 상세)다 — 공항 IATA, 역 노선 `identity_key`(transport 형식, `|` 유지).
# 오류 의미는 주유소와 같다: 설정 없음 404 `TRANSPORT_EXPORT_DISABLED`, "이 장소는 그 상세가 없다"는 404 + 안정된
# `details.reason`(화면은 그 칸을 숨긴다), 일시 장애는 503 `TRANSPORT_EXPORT_UNAVAILABLE` + transport `Retry-After`.
# transport code 없는 404는 인증 실패(경로 은닉)라 503 `upstream_auth`다.

_AIRPORT_DISABLED_MESSAGE = "공항 상세 정보 기능이 꺼져 있습니다."
_AIRPORT_UNAVAILABLE_MESSAGE = "공항 정보를 일시적으로 불러올 수 없습니다."
_TIMETABLE_DISABLED_MESSAGE = "역 시간표 기능이 꺼져 있습니다."
_TIMETABLE_UNAVAILABLE_MESSAGE = "역 시간표를 일시적으로 불러올 수 없습니다."
_STATION_DETAIL_DISABLED_MESSAGE = "역 상세 기능이 꺼져 있습니다."
_STATION_DETAIL_NOT_FOUND_MESSAGE = "이 노선은 앞뒤 역을 제공하지 않습니다."
_STATION_DETAIL_UNAVAILABLE_MESSAGE = "앞뒤 역을 일시적으로 불러올 수 없습니다."

#: transport 공항 경로 패턴과 같다(영문 3자, 대소문자 무관). 경로 주입은 여기서 막는다. 카드의 `transport_ref.iata_code`
#: (Map 계약 `[A-Z0-9]{3}`)는 더 넓다 — 숫자가 든 코드는 카드 플래그가 false라 이 경로를 부르지 않는다.
IataPath = Annotated[str, Path(min_length=3, max_length=3, pattern=r"^[A-Za-z]{3}$")]
#: transport 철도역 키 — 길이 상한(400)과 제어 문자 금지만 둔다. 키는 운영기관·노선·역번호·역명을 `|`로 이은
#: 원문이라 한글·공백·괄호·`/`가 들어간다. 경로가 아니라 query로 받아(프록시가 `%2F`를 풀어도 깨지지 않는다)
#: client가 transport 경로 한 마디로 전부 인코딩한다.
_IDENTITY_KEY_PATTERN = r"^[^\x00-\x1f\x7f]+$"

_FLIGHTS_NOT_FOUND_REASONS: dict[str, str] = {
    "AIRPORT_NOT_FOUND": "airport_not_found",
    "AIRPORT_FLIGHTS_UNSUPPORTED": "flights_unsupported",
}
_PARKING_NOT_FOUND_REASONS: dict[str, str] = {
    "AIRPORT_NOT_FOUND": "airport_not_found",
    "AIRPORT_NO_PARKING_DATA": "no_parking_data",
}
_DEPARTURE_NOT_FOUND_REASONS: dict[str, str] = {
    "AIRPORT_DEPARTURE_UNSUPPORTED": "departure_unsupported",
}
_BUSES_NOT_FOUND_REASONS: dict[str, str] = {"AIRPORT_BUS_NOT_FOUND": "no_buses"}
_TIMETABLE_NOT_FOUND_REASONS: dict[str, str] = {
    "RAIL_STATION_NOT_FOUND": "station_not_found",
    "RAIL_STATION_TIMETABLE_UNSUPPORTED": "timetable_unsupported",
}
_STATION_DETAIL_NOT_FOUND_REASONS: dict[str, str] = {
    "RAIL_STATION_NOT_FOUND": "station_not_found",
    "RAIL_STATION_DETAIL_UNSUPPORTED": "detail_unsupported",
}


def _detail_not_found(code: str, message: str, reason: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail={"code": code, "message": message, "details": {"reason": reason}},
    )


def _raise_coded_export(
    exc: KorTravelTransportError,
    *,
    reasons: dict[str, str],
    not_found_code: str,
    not_found_message: str,
    unavailable_message: str,
    log_event: str,
) -> NoReturn:
    """transport 404 code → PinVi 404 reason, code 없는 404 → 503 `upstream_auth`, 나머지는 503."""
    if isinstance(exc, KorTravelTransportNotFound):
        reason = reasons.get(exc.code or "")
        if reason is None:
            # 이 경로들의 "대상 없음" 404는 모두 code가 있다 — code 없는 404는 인증 실패(경로 은닉)다.
            logger.warning(log_event, extra={"code": exc.code})
            raise _export_unavailable("UPSTREAM_AUTH", message=unavailable_message) from exc
        raise _detail_not_found(not_found_code, not_found_message, reason) from exc
    _raise_export(
        exc,
        not_found=_export_unavailable("UPSTREAM_UNAVAILABLE", message=unavailable_message),
        message=unavailable_message,
    )


def _collected_at(body: dict[str, Any]) -> Any:
    meta = body.get("meta")
    return meta.get("source_collected_at") if isinstance(meta, dict) else None


@router.get(
    "/airports/iata/{iata}/flights",
    response_model=Envelope[AirportFlightsResponse],
)
async def airport_flights(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    iata: IataPath,
) -> Envelope[AirportFlightsResponse]:
    """오늘(한국) 출발·도착 전체를 예정 시각 순으로. 방향 전환은 화면이 한 응답 안에서 한다(요청 1건).

    404 ``TRANSPORT_EXPORT_DISABLED`` · 404 ``AIRPORT_FLIGHTS_UNAVAILABLE``(``details.reason`` = airport_not_found |
    flights_unsupported | flights_disabled) · 503 ``TRANSPORT_EXPORT_UNAVAILABLE``(flights_upstream_unavailable ·
    flights_rate_limited · busy … , transport `Retry-After` 전달).
    """
    resolved = _require_export_client(client, _AIRPORT_DISABLED_MESSAGE)
    try:
        body = await resolved.airport_flights(iata, today=kst_now().date())
    except KorTravelTransportUnavailable as exc:
        if exc.code == "EXPORT_DISABLED":
            # transport 쪽 운영 설정으로 출도착이 꺼졌다(Retry-After 3600) — 재시도가 아니라 그 칸을 숨긴다.
            raise _detail_not_found(
                "AIRPORT_FLIGHTS_UNAVAILABLE",
                "이 공항은 운항 정보를 제공하지 않습니다.",
                "flights_disabled",
            ) from exc
        _raise_export(
            exc,
            not_found=_export_unavailable("UPSTREAM_UNAVAILABLE"),
            message=_AIRPORT_UNAVAILABLE_MESSAGE,
        )
    except KorTravelTransportError as exc:
        _raise_coded_export(
            exc,
            reasons=_FLIGHTS_NOT_FOUND_REASONS,
            not_found_code="AIRPORT_FLIGHTS_UNAVAILABLE",
            not_found_message="이 공항은 운항 정보를 제공하지 않습니다.",
            unavailable_message=_AIRPORT_UNAVAILABLE_MESSAGE,
            log_event="transport.airport_flights_hidden_404",
        )
    raw_items = body.get("items")
    try:
        if not isinstance(raw_items, list):
            raise ValueError("items")
        items = [AirportFlight.model_validate(item) for item in raw_items]
        result = AirportFlightsResponse(
            iata_code=iata.upper(),
            local_date=body.get("local_date"),
            sample=body.get("status") == "sample",
            collected_at=_collected_at(body),
            items=sorted(items, key=lambda item: (item.scheduled_at, item.flight_number)),
        )
    except (ValidationError, ValueError) as exc:
        logger.warning("transport.airport_flights_contract", extra={"error": type(exc).__name__})
        raise _export_unavailable(
            "UPSTREAM_CONTRACT", message=_AIRPORT_UNAVAILABLE_MESSAGE
        ) from exc
    return Envelope.of(result)


@router.get(
    "/airports/iata/{iata}/departure",
    response_model=Envelope[AirportDepartureResponse],
)
async def airport_departure(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    iata: IataPath,
) -> Envelope[AirportDepartureResponse]:
    """출발 혼잡도와 체크인부터 탑승까지 걸리는 시간(국내선 다섯 공항), 출국장 대기(인천). 저장된 값만 짧게 기다려 읽는다.

    404 ``AIRPORT_DEPARTURE_UNAVAILABLE``(자료가 없는 공항) · 503 ``TRANSPORT_EXPORT_UNAVAILABLE``(아직 수집 전이면
    ``no_history``). 어느 쪽이든 화면은 이 칸을 만들지 않는다.
    """
    resolved = _require_export_client(client, _AIRPORT_DISABLED_MESSAGE)
    try:
        body = await resolved.airport_departure(iata)
        return Envelope.of(AirportDepartureResponse.model_validate(body))
    except KorTravelTransportError as exc:
        _raise_coded_export(
            exc,
            reasons=_DEPARTURE_NOT_FOUND_REASONS,
            not_found_code="AIRPORT_DEPARTURE_UNAVAILABLE",
            not_found_message="이 공항은 출발 수속 정보를 제공하지 않습니다.",
            unavailable_message=_AIRPORT_UNAVAILABLE_MESSAGE,
            log_event="transport.airport_departure_hidden_404",
        )
    except ValidationError as exc:
        logger.warning("transport.airport_departure_contract", extra={"errors": exc.error_count()})
        raise _export_unavailable(
            "UPSTREAM_CONTRACT", message=_AIRPORT_UNAVAILABLE_MESSAGE
        ) from exc


@router.get("/airports/iata/{iata}/buses", response_model=Envelope[AirportBusesResponse])
async def airport_buses(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    iata: IataPath,
) -> Envelope[AirportBusesResponse]:
    """공항버스 노선. 404 ``AIRPORT_BUSES_UNAVAILABLE``(노선이 없는 공항), 나머지는 `departure`와 같다."""
    resolved = _require_export_client(client, _AIRPORT_DISABLED_MESSAGE)
    try:
        body = await resolved.airport_buses(iata)
        return Envelope.of(AirportBusesResponse.model_validate(body))
    except KorTravelTransportError as exc:
        _raise_coded_export(
            exc,
            reasons=_BUSES_NOT_FOUND_REASONS,
            not_found_code="AIRPORT_BUSES_UNAVAILABLE",
            not_found_message="이 공항은 버스 노선을 제공하지 않습니다.",
            unavailable_message=_AIRPORT_UNAVAILABLE_MESSAGE,
            log_event="transport.airport_buses_hidden_404",
        )
    except ValidationError as exc:
        logger.warning("transport.airport_buses_contract", extra={"errors": exc.error_count()})
        raise _export_unavailable(
            "UPSTREAM_CONTRACT", message=_AIRPORT_UNAVAILABLE_MESSAGE
        ) from exc


@router.get(
    "/airports/iata/{iata}/parking",
    response_model=Envelope[AirportParkingResponse],
)
async def airport_parking(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    iata: IataPath,
) -> Envelope[AirportParkingResponse]:
    """주차장별 여유·전체 면, 합계, 공항 단위 "평소 대비", 요일·시간대 패턴(사전집계가 없으면 null).

    404 ``TRANSPORT_EXPORT_DISABLED`` · 404 ``AIRPORT_PARKING_UNAVAILABLE``(``details.reason`` = airport_not_found |
    no_parking_data) · 503 ``TRANSPORT_EXPORT_UNAVAILABLE``(query_timeout · transient_db · busy …, `Retry-After`).
    """
    resolved = _require_export_client(client, _AIRPORT_DISABLED_MESSAGE)
    try:
        body = await resolved.airport_parking(iata)
    except KorTravelTransportError as exc:
        _raise_coded_export(
            exc,
            reasons=_PARKING_NOT_FOUND_REASONS,
            not_found_code="AIRPORT_PARKING_UNAVAILABLE",
            not_found_message="이 공항은 주차 정보를 제공하지 않습니다.",
            unavailable_message=_AIRPORT_UNAVAILABLE_MESSAGE,
            log_event="transport.airport_parking_hidden_404",
        )
    raw_lots = body.get("lots")
    try:
        if not isinstance(raw_lots, list):
            raise ValueError("lots")
        weekday_hour = body.get("weekday_hour")
        result = AirportParkingResponse(
            iata_code=iata.upper(),
            airport_name=body.get("airport_name"),
            stale=_source_stale(body),
            totals=AirportParkingTotals.model_validate(body.get("totals")),
            lots=[AirportParkingLot.model_validate(lot) for lot in raw_lots],
            typical_now=AirportParkingTypicalNow.model_validate(body.get("typical_now")),
            weekday_hour_available=body.get("weekday_hour_available") is True
            and weekday_hour is not None,
            weekday_hour=(
                AirportParkingWeekdayHour.model_validate(weekday_hour)
                if weekday_hour is not None
                else None
            ),
        )
    except (ValidationError, ValueError) as exc:
        logger.warning("transport.airport_parking_contract", extra={"error": type(exc).__name__})
        raise _export_unavailable(
            "UPSTREAM_CONTRACT", message=_AIRPORT_UNAVAILABLE_MESSAGE
        ) from exc
    return Envelope.of(result)


_HHMMSS = re.compile(r"^(\d{2})(\d{2})(\d{2})?$")
_HH_MM = re.compile(r"^(\d{1,2}):(\d{2})(?::\d{2})?$")


def _clock_text(value: object) -> str | None:
    """transport 시간표 시각 원문(``HHMMSS``·``HHMM``·``HH:MM[:SS]``) → ``HH:MM``. 모르는 형식은 원문 그대로."""
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip()
    match = _HHMMSS.fullmatch(text) or _HH_MM.fullmatch(text)
    if match is None:
        return text
    return f"{int(match.group(1)):02d}:{match.group(2)}"


def _timetable_group(raw: object) -> RailDestinationGroup:
    group = RailDestinationGroup.model_validate(raw)
    group.first_time = _clock_text(group.first_time)
    group.last_time = _clock_text(group.last_time)
    for row in (*group.next_departures, *group.departures):
        row.departure_time = _clock_text(row.departure_time)
        row.arrival_time = _clock_text(row.arrival_time)
    return group


IdentityKeyQuery = Annotated[
    str,
    Query(
        min_length=1,
        max_length=IDENTITY_KEY_MAX_LENGTH,
        pattern=_IDENTITY_KEY_PATTERN,
        description="장소 상세 `transport_ref.lines[].identity_key`(transport 형식, `|` 유지)",
    ),
]


def _check_station_key(identity_key: str, *, code: str, message: str, reason: str) -> None:
    """transport를 부르기 전에 거르는 키 — 점으로만 된 키(422)와 일반철도·KTX 키(404)."""
    if set(identity_key) == {"."}:
        # `.`·`..`는 URL dot segment라 경로가 접혀 다른 export를 부르게 된다(그러면 code 없는 404 → 거짓 인증 경보).
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "code": "VALIDATION_ERROR",
                "message": "identity_key는 점(.)으로만 될 수 없습니다.",
            },
        )
    if is_general_rail_key(identity_key):
        raise _detail_not_found(code, message, reason)


@router.get(
    "/rail-stations/timetable",
    response_model=Envelope[RailStationTimetableResponse],
)
async def rail_station_timetable(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    identity_key: IdentityKeyQuery,
) -> Envelope[RailStationTimetableResponse]:
    """도시철도 역 노선 하나의 오늘 예정 시간표 — 행선지별 다음 열차 3개·첫차·막차·전체.

    일반철도·KTX 키(``kric_general_portal:``)는 transport를 부르지 않고 404다. 404 ``TRANSPORT_EXPORT_DISABLED`` ·
    404 ``RAIL_STATION_TIMETABLE_UNAVAILABLE``(``details.reason`` = station_not_found | timetable_unsupported) ·
    503 ``TRANSPORT_EXPORT_UNAVAILABLE``(query_timeout · busy …, `Retry-After`).
    """
    resolved = _require_export_client(client, _TIMETABLE_DISABLED_MESSAGE)
    _check_station_key(
        identity_key,
        code="RAIL_STATION_TIMETABLE_UNAVAILABLE",
        message="이 노선은 역 시간표를 제공하지 않습니다.",
        reason="timetable_unsupported",
    )
    try:
        body = await resolved.rail_station_timetable(identity_key, today=kst_now().date())
    except KorTravelTransportError as exc:
        _raise_coded_export(
            exc,
            reasons=_TIMETABLE_NOT_FOUND_REASONS,
            not_found_code="RAIL_STATION_TIMETABLE_UNAVAILABLE",
            not_found_message="이 노선은 역 시간표를 제공하지 않습니다.",
            unavailable_message=_TIMETABLE_UNAVAILABLE_MESSAGE,
            log_event="transport.rail_timetable_hidden_404",
        )
    raw_groups = body.get("groups")
    try:
        if not isinstance(raw_groups, list):
            raise ValueError("groups")
        result = RailStationTimetableResponse(
            identity_key=identity_key,
            station_name=body.get("station_name"),
            line_name=body.get("line_name"),
            service_date=body.get("service_date"),
            basis=body.get("basis"),
            status=body.get("status"),
            collection_status=body.get("collection_status"),
            stale=body.get("stale") is True or _source_stale(body),
            collected_at=body.get("collected_at"),
            source_name=body.get("source_name"),
            next_departures_available=body.get("next_departures_available") is True,
            groups=[_timetable_group(group) for group in raw_groups],
        )
    except (ValidationError, ValueError) as exc:
        logger.warning("transport.rail_timetable_contract", extra={"error": type(exc).__name__})
        raise _export_unavailable(
            "UPSTREAM_CONTRACT", message=_TIMETABLE_UNAVAILABLE_MESSAGE
        ) from exc
    return Envelope.of(result)


@router.get(
    "/rail-stations/detail",
    response_model=Envelope[RailStationDetailResponse],
)
async def rail_station_detail(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    map_client: OptionalKorTravelMapHttpClientDep,
    identity_key: IdentityKeyQuery,
) -> Envelope[RailStationDetailResponse]:
    """도시철도 역 노선 하나의 앞뒤 역. 확인된 이웃만 이름이 있고, Map에 장소가 있으면 그것도 준다. 편의시설은 KRIC 자료다.

    시간표와 따로 부른다 — 시간표는 1분마다, 역 순서는 일주일에 한 번 바뀐다. 404 ``TRANSPORT_EXPORT_DISABLED`` ·
    404 ``RAIL_STATION_DETAIL_UNAVAILABLE``(``details.reason`` = station_not_found | detail_unsupported) ·
    503 ``TRANSPORT_EXPORT_UNAVAILABLE``.
    """
    resolved = _require_export_client(client, _STATION_DETAIL_DISABLED_MESSAGE)
    _check_station_key(
        identity_key,
        code="RAIL_STATION_DETAIL_UNAVAILABLE",
        message=_STATION_DETAIL_NOT_FOUND_MESSAGE,
        reason="detail_unsupported",
    )
    try:
        detail = await resolved.rail_station_detail(identity_key)
    except KorTravelTransportError as exc:
        _raise_coded_export(
            exc,
            reasons=_STATION_DETAIL_NOT_FOUND_REASONS,
            not_found_code="RAIL_STATION_DETAIL_UNAVAILABLE",
            not_found_message=_STATION_DETAIL_NOT_FOUND_MESSAGE,
            unavailable_message=_STATION_DETAIL_UNAVAILABLE_MESSAGE,
            log_event="transport.rail_detail_hidden_404",
        )
    await _attach_station_places(detail, map_client)
    return Envelope.of(detail)


async def _attach_station_places(
    detail: RailStationDetailResponse, map_client: KorTravelMapClient | None
) -> None:
    """앞뒤 역에 Map 장소를 붙인다. 찾지 못하면(조회가 없는 옛 Map 포함) 이름만 남는다."""
    stops = [
        stop
        for route in detail.routes
        for side in (route.previous, route.next)
        for stop in side.stops
        if stop.identity_key
    ]
    if map_client is None or not stops:
        return
    try:
        places = await map_client.rail_station_places(
            [stop.identity_key for stop in stops if stop.identity_key]
        )
    except KorTravelMapError as exc:
        logger.warning("transport.rail_neighbor_places", extra={"error": type(exc).__name__})
        return
    for stop in stops:
        if place := places.get(stop.identity_key or ""):
            lon, lat = place.get("lon"), place.get("lat")
            try:
                stop.place = RailStationPlace.model_validate(
                    {
                        "feature_id": place.get("feature_id"),
                        "coord": None if lon is None or lat is None else {"lon": lon, "lat": lat},
                    }
                )
            except ValueError as exc:
                logger.warning(
                    "transport.rail_neighbor_places", extra={"error": type(exc).__name__}
                )


#: 시간표를 볼 수 있는 날(오늘 포함). transport가 저장하는 날과 같다.
FERRY_TIMETABLE_DAYS = 7
_FERRY_UNAVAILABLE_MESSAGE = "배 시간표를 일시적으로 불러올 수 없습니다."


FerryPortKey = Annotated[
    str,
    Query(
        min_length=3,
        max_length=161,
        pattern=r"^[a-z0-9_]+:[A-Za-z0-9_-]+$",
        description="장소 상세 `transport_ref.port_key`",
    ),
]


@router.get("/ferry-ports/supplement", response_model=Envelope[FerrySupplementResponse])
async def ferry_supplement(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    port_key: FerryPortKey,
) -> Envelope[FerrySupplementResponse]:
    """항구에 들르는 항로의 순서, 월별 계획과 운항, 항구 시설. 오늘 다니는지는 알려 주지 않는다.

    404 ``TRANSPORT_EXPORT_DISABLED`` · 404 ``FERRY_SUPPLEMENT_UNAVAILABLE`` · 503 ``TRANSPORT_EXPORT_UNAVAILABLE``.
    """
    message = "항구 정보를 일시적으로 불러올 수 없습니다."
    resolved = _require_export_client(
        client if settings.pinvi_kor_travel_map_transport_enabled else None,
        "항구 정보 기능이 꺼져 있습니다.",
    )
    try:
        return Envelope.of(await read_ferry_supplement(resolved, port_key))
    except KorTravelTransportError as exc:
        logger.warning("transport.ferry_supplement", extra={"error": type(exc).__name__})
        _raise_export(
            exc,
            not_found=_detail_not_found(
                "FERRY_SUPPLEMENT_UNAVAILABLE", "이 항구의 정보가 없습니다.", "not_provided"
            ),
            message=message,
        )


@router.get("/ferry-ports/timetable", response_model=Envelope[FerryTimetableResponse])
async def ferry_timetable(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    port_key: FerryPortKey,
    day: Annotated[
        date | None, Query(alias="date", description="운항일(한국 날짜). 비우면 오늘이다.")
    ] = None,
) -> Envelope[FerryTimetableResponse]:
    """여객선 항구 하나의 하루 계획 출발편. 결항은 그날 아침 운항예보로만 알고, 실제 운항 결과가 아니다.

    오늘부터 7일까지다(그 밖은 422). 404 ``TRANSPORT_EXPORT_DISABLED`` · 404 ``FERRY_TIMETABLE_UNAVAILABLE``(항구가 없거나
    transport가 아직 시간표를 주지 않음) · 503 ``TRANSPORT_EXPORT_UNAVAILABLE``.
    """
    resolved = _require_export_client(
        client if settings.pinvi_kor_travel_map_transport_enabled else None,
        "배 시간표 기능이 꺼져 있습니다.",
    )
    today = kst_now().date()
    day = day or today
    if not today <= day < today + timedelta(days=FERRY_TIMETABLE_DAYS):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "code": "VALIDATION_ERROR",
                "message": f"오늘부터 {FERRY_TIMETABLE_DAYS}일 안의 날짜만 볼 수 있습니다.",
            },
        )
    try:
        return Envelope.of(await read_ferry_timetable(resolved, port_key, day))
    except KorTravelTransportError as exc:
        logger.warning("transport.ferry_timetable", extra={"error": type(exc).__name__})
        _raise_export(
            exc,
            not_found=HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={
                    "code": "FERRY_TIMETABLE_UNAVAILABLE",
                    "message": "이 항구의 시간표를 받지 못했습니다.",
                },
            ),
            message=_FERRY_UNAVAILABLE_MESSAGE,
        )


@router.get("/national-parks/parking", response_model=Envelope[ParkLots])
async def national_park_parking(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    park_id: Annotated[
        str,
        Query(
            max_length=40,
            pattern=r"^[A-Za-z0-9_-]+$",
            description="국립공원공단 공원 번호(예: jirisan)",
        ),
    ],
) -> Envelope[ParkLots]:
    """국립공원 하나의 주차장. 번호가 똑같은 것만 준다. 이름이나 주소로 잇지 않는다. 없으면 빈 목록이다."""
    message = "국립공원 주차장을 불러올 수 없습니다."
    resolved = _require_export_client(client, message)
    try:
        # 교통의 검색은 글자가 들었는지만 본다. 번호가 똑같은지는 여기서 가린다.
        body = await resolved.mobility_extra("park-parking", q=park_id)
        rows = [row for row in body.get("items") or [] if row.get("park_id") == park_id]
        first = rows[0] if rows else {}
        return Envelope.of(
            ParkLots.model_validate(
                {
                    "park_id": park_id,
                    "park_name": first.get("park_name"),
                    "reference_date": first.get("reference_date"),
                    "items": rows,
                }
            )
        )
    except KorTravelTransportError as exc:
        _raise_export(
            exc,
            not_found=_export_unavailable("UPSTREAM_UNAVAILABLE", message=message),
            message=message,
        )
    except ValidationError, AttributeError, TypeError:
        raise _export_unavailable("UPSTREAM_CONTRACT", message=message) from None


#: 검색 결과가 온 뒤에 남은 자리를 더 기다리는 시간. 함께 묻기 시작하므로 보통은 기다리지 않는다.
_SPACES_WAIT_SECONDS: Final = 0.5


async def _add_spaces(lots: list[Parking], spaces_read: asyncio.Task[dict[str, Any]]) -> None:
    """주차장의 남은 자리를 같은 번호의 주차장에 붙인다. 받지 못했거나 오래된 값이면 아무것도 붙이지 않는다.

    원천의 0은 만차인지 모르는 것인지 가를 수 없어 교통이 수를 비워 준다. 이때도 받은 시각은 붙여 화면이 "모른다"고 적게 한다.
    """
    if not lots:
        return
    try:
        body = await asyncio.wait_for(spaces_read, timeout=_SPACES_WAIT_SECONDS)
        spaces = {row["provider_id"]: row for row in body["items"] if not row["is_stale"]}
        for lot in lots:
            if row := spaces.get(lot.provider_id):
                found = Parking.model_validate(
                    {
                        **lot.model_dump(),
                        "available_spaces": row["available_spaces"] or None,
                        "availability_collected_at": row["availability_collected_at"],
                    }
                )
                lot.available_spaces = found.available_spaces
                lot.availability_collected_at = found.availability_collected_at
    except (
        KorTravelTransportError,
        ValidationError,
        KeyError,
        TypeError,
        TimeoutError,
    ) as exc:
        logger.info("transport.parking_spaces", extra={"error": type(exc).__name__})


@router.get("/mobility/{dataset}", response_model=Envelope[MobilityPage])
async def mobility(
    _current_user: CurrentUserId,
    client: OptionalKorTravelTransportClientDep,
    dataset: Dataset,
    q: Annotated[str, Query(max_length=100)] = "",
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
    offset: Annotated[int, Query(ge=0, le=10_000_000)] = 0,
) -> Envelope[MobilityPage]:
    """주차장·충전소·졸음쉼터·유람선과 도선 검색. 수집 시각은 원천 관측 시각과 다르다."""
    message = "교통 시설 정보를 불러올 수 없습니다."
    resolved = _require_export_client(client, message)
    spaces = (
        asyncio.create_task(resolved.mobility_extra("parking-spaces", q=q.strip()))
        if dataset == "parking-live" and q.strip()
        else None
    )
    try:
        body = await resolved.mobility(dataset, q=q.strip(), limit=limit, offset=offset)
        page = {
            "items": body.get("items"),
            "has_more": body.get("has_more"),
            "collected_at": body.get("collected_at"),
            "dataset": dataset,
        }
        result: MobilityPage
        if dataset == "ev":
            result = StationPage.model_validate(page)
        elif dataset == "shelters":
            result = ShelterPage.model_validate(page)
        elif dataset == "small-ferry":
            result = SmallFerryPage.model_validate(page)
        else:
            result = ParkingPage.model_validate(page)
            if spaces is not None:
                await _add_spaces(result.items, spaces)
    except KorTravelTransportError as exc:
        _raise_export(
            exc,
            not_found=_export_unavailable("UPSTREAM_UNAVAILABLE", message=message),
            message=message,
        )
    except ValidationError:
        raise _export_unavailable("UPSTREAM_CONTRACT", message=message) from None
    finally:
        if spaces is not None:
            spaces.cancel()
            await asyncio.gather(spaces, return_exceptions=True)
    return Envelope[MobilityPage].of(result)
