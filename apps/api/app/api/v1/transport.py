"""`/transport/*` — 지도 transport 레이어(주유소·휴게소·고속도로 돌발·공항), Map REST 경유 (ADR-076).

PinVi는 transport 데이터를 kor-travel-map `/v1/service/transport/*`로만 읽는다(Map ADR-114 결정 5). 설계
정본은 `docs/execplan/map-transport-integration.md`, 엔드포인트 계약은 `docs/api/transport.md`.

- `/transport/status`·`/transport/markers-in-bounds`는 **5xx를 내지 않는다** — Map 장애·적재 전은 레이어별
  상태로 강등한다(지도·여행 화면 보호).
- 상세·가격 추이는 사용자가 연 대화상자의 요청이라 404 `TRANSPORT_FEATURE_NOT_FOUND`·503
  `TRANSPORT_UNAVAILABLE`/`TRANSPORT_DISABLED`를 그대로 낸다.
- `PINVI_KOR_TRAVEL_MAP_TRANSPORT_ENABLED`가 꺼져 있으면(기본) Map을 부르지 않는다.
- 예외(ADR-086): 주유소 상세의 가격 등급·지역 비교·30일 이력(`/fuel-stations/opinet/{station_id}/…`)은
  kor-travel-transport service export를 서버가 직접 부른다. 설정이 없으면 404 `TRANSPORT_EXPORT_DISABLED`.
"""

from __future__ import annotations

import logging
import math
from typing import Annotated, NoReturn

from fastapi import APIRouter, HTTPException, Path, Query, status
from pydantic import ValidationError

from app.clients.kor_travel_map import (
    KorTravelMapClient,
    KorTravelMapError,
    KorTravelMapFeatureNotFound,
    OptionalKorTravelMapHttpClientDep,
)
from app.clients.kor_travel_map_transport import KorTravelMapTransportClient
from app.clients.kor_travel_transport import (
    KorTravelTransportClient,
    KorTravelTransportError,
    KorTravelTransportNotFound,
    KorTravelTransportUnavailable,
    OptionalKorTravelTransportClientDep,
)
from app.core.bbox import MAX_ZOOM, MIN_ZOOM
from app.core.config import settings
from app.core.deps import CurrentUserId
from app.core.time import kst_now
from app.schemas.envelope import Envelope
from app.schemas.feature import BBox
from app.schemas.transport import (
    TRANSPORT_LAYERS,
    FuelPriceDistribution,
    FuelPriceHistoryResponse,
    FuelProductCode,
    FuelStationItem,
    FuelStationPriceDistributionResponse,
    FuelStationPricePoint,
    FuelStationPriceTrendResponse,
    FuelStationSummary,
    TransportDetailResponse,
    TransportLayer,
    TransportLayerResult,
    TransportLayerStatus,
    TransportMarkersInBoundsResponse,
    TransportMarkersNearResponse,
    TransportStatusResponse,
)
from app.services import transport_layers

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/transport", tags=["transport"])

_DEFAULT_LIMIT = 200
#: Map `/v1/service/transport/*` `limit` 상한과 같다.
_MAX_LIMIT = 500
#: Map path `feature_id` 패턴(`^[A-Za-z0-9_\-]+$`, 1..128) — Map에 닿기 전에 막는다(경로 주입 차단).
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


def _require_client(client: KorTravelMapClient | None) -> KorTravelMapTransportClient:
    if not settings.pinvi_kor_travel_map_transport_enabled:
        raise _unavailable("TRANSPORT_DISABLED")
    if client is None:
        raise _unavailable()
    return KorTravelMapTransportClient(client)


def _raise_for(exc: KorTravelMapError) -> NoReturn:
    if isinstance(exc, KorTravelMapFeatureNotFound):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "TRANSPORT_FEATURE_NOT_FOUND",
                "message": "교통 정보 항목을 찾을 수 없습니다.",
            },
        ) from exc
    raise _unavailable() from exc


def _parse_bbox(raw: str) -> BBox:
    """`lng_min,lat_min,lng_max,lat_max` → 국내 범위(`BBox` 제약)로 clamp한 `BBox`.

    `core.bbox.parse_bbox`는 범위 밖 값에서 `BBox` 검증 오류(500)를 낸다 — 이 표면은 5xx를 내지 않으므로
    범위 밖은 clamp하고, 숫자가 아니거나 비유한·빈 교차면 400이다.
    """
    invalid = HTTPException(
        status_code=status.HTTP_400_BAD_REQUEST,
        detail={
            "code": "VALIDATION_ERROR",
            "message": "bbox 는 'lng_min,lat_min,lng_max,lat_max' 형식이어야 합니다.",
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
    client: OptionalKorTravelMapHttpClientDep,
) -> Envelope[TransportStatusResponse]:
    """레이어 컨트롤 표시 여부·레이어별 가용성. 꺼져 있으면 ``enabled=false``(Map 미호출)."""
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
            layers=await transport_layers.layer_status(KorTravelMapTransportClient(client)),
        )
    )


@router.get("/markers-in-bounds", response_model=Envelope[TransportMarkersInBoundsResponse])
async def transport_markers_in_bounds(
    _current_user: CurrentUserId,
    client: OptionalKorTravelMapHttpClientDep,
    bbox: Annotated[str, Query(description="lng_min,lat_min,lng_max,lat_max")],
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
            KorTravelMapTransportClient(client),
            bbox=bbox_obj.as_tuple(),
            layers=wanted,
            limit=limit,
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
        except ValueError as exc:
            raise invalid from exc
        if not (
            math.isfinite(lon)
            and math.isfinite(lat)
            and 124.0 <= lon <= 132.0
            and 33.0 <= lat <= 43.0
        ):
            raise invalid
        point = (round(lon, 6), round(lat, 6))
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
    client: OptionalKorTravelMapHttpClientDep,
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
            KorTravelMapTransportClient(client),
            points=parsed_points,
            layers=wanted,
            limit=limit,
        )
    return Envelope.of(
        TransportMarkersNearResponse(
            radius_m={layer: transport_layers.NEAR_RADIUS_M[layer] for layer in wanted},
            layers=results,
        )
    )


async def _detail(
    client: KorTravelMapClient | None, layer: TransportLayer, feature_id: str
) -> Envelope[TransportDetailResponse]:
    resolved = _require_client(client)
    try:
        return Envelope.of(await transport_layers.detail(resolved, layer, feature_id))
    except KorTravelMapError as exc:
        _raise_for(exc)


@router.get("/fuel-stations/{feature_id}", response_model=Envelope[TransportDetailResponse])
async def fuel_station_detail(
    _current_user: CurrentUserId,
    client: OptionalKorTravelMapHttpClientDep,
    export_client: OptionalKorTravelTransportClientDep,
    feature_id: FeatureIdPath,
) -> Envelope[TransportDetailResponse]:
    envelope = await _detail(client, "fuel_station", feature_id)
    item = envelope.data.item
    # ADR-086 — 웹이 첫 화면부터 새 시트/예전 시트를 고르게 한다(꺼진 배포에서 탐색 요청·화면 점프 없음).
    envelope.data.fuel_insights_available = (
        export_client is not None
        and isinstance(item, FuelStationItem)
        and bool(item.natural_key and item.natural_key.strip())
    )
    return envelope


@router.get("/rest-areas/{feature_id}", response_model=Envelope[TransportDetailResponse])
async def rest_area_detail(
    _current_user: CurrentUserId,
    client: OptionalKorTravelMapHttpClientDep,
    feature_id: FeatureIdPath,
) -> Envelope[TransportDetailResponse]:
    return await _detail(client, "rest_area", feature_id)


@router.get("/highway-incidents/{feature_id}", response_model=Envelope[TransportDetailResponse])
async def highway_incident_detail(
    _current_user: CurrentUserId,
    client: OptionalKorTravelMapHttpClientDep,
    feature_id: FeatureIdPath,
) -> Envelope[TransportDetailResponse]:
    return await _detail(client, "highway_incident", feature_id)


@router.get("/airports/{feature_id}", response_model=Envelope[TransportDetailResponse])
async def airport_detail(
    _current_user: CurrentUserId,
    client: OptionalKorTravelMapHttpClientDep,
    feature_id: FeatureIdPath,
) -> Envelope[TransportDetailResponse]:
    return await _detail(client, "airport", feature_id)


@router.get(
    "/fuel-stations/{feature_id}/price-history",
    response_model=Envelope[FuelPriceHistoryResponse],
)
async def fuel_station_price_history(
    _current_user: CurrentUserId,
    client: OptionalKorTravelMapHttpClientDep,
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
    except KorTravelMapError as exc:
        _raise_for(exc)


# ── 주유소 가격 비교·이력 — kor-travel-transport service export 직접 (ADR-086) ─────────────────
# 키는 Map 상세의 `natural_key`(오피넷 uni_id)다. Map feature_id 경로(`/fuel-stations/{feature_id}`)와
# 섞이지 않게 `opinet/` 아래에 둔다. 설정(base URL + token)이 없으면 404 `TRANSPORT_EXPORT_DISABLED` —
# 웹 시트는 이 code를 보고 예전 모습(Map 경유 "가격 추이 보기")으로 남는다.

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
}


def _require_export_client(client: KorTravelTransportClient | None) -> KorTravelTransportClient:
    if client is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "TRANSPORT_EXPORT_DISABLED",
                "message": "주유소 가격 비교 기능이 꺼져 있습니다.",
            },
        )
    return client


def _export_unavailable(code: str, retry_after: int | None = None) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail={
            "code": "TRANSPORT_EXPORT_UNAVAILABLE",
            "message": "주유소 가격 정보를 일시적으로 불러올 수 없습니다.",
            "details": {"reason": _EXPORT_UNAVAILABLE_REASONS.get(code, "upstream_unavailable")},
        },
        headers={"Retry-After": str(retry_after)} if retry_after else None,
    )


def _raise_export(exc: KorTravelTransportError, *, not_found: HTTPException) -> NoReturn:
    if isinstance(exc, KorTravelTransportUnavailable):
        raise _export_unavailable(exc.code, exc.retry_after) from exc
    if isinstance(exc, KorTravelTransportNotFound):
        raise not_found from exc
    raise _export_unavailable("UPSTREAM_UNAVAILABLE") from exc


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
        result = FuelStationPriceDistributionResponse(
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
