"""Map transport 상태 → PinVi 지도 레이어 (ADR-076).

Map `/v1/service/transport/*`를 PinVi 응답 schema로 투영한다. 지도·여행 화면이 깨지지 않도록 viewport
조회와 상태 조회는 **레이어별로 강등**한다 — 한 레이어의 Map 오류는 그 레이어의 ``status``가 될 뿐 HTTP
오류가 아니다. 상세·가격 추이는 사용자가 연 대화상자 안의 요청이라 오류를 그대로 올린다(라우터가 404/503).
"""

from __future__ import annotations

import asyncio
import logging
import math
import re
import unicodedata
from collections.abc import Mapping, Sequence
from datetime import datetime, timedelta
from typing import Any, Final, cast

from pydantic import TypeAdapter, ValidationError

from app.clients.kor_travel_map import (
    KorTravelMapBadRequest,
    KorTravelMapContractError,
    KorTravelMapError,
    KorTravelMapFeatureNotFound,
)
from app.clients.kor_travel_map_transport import (
    KorTravelMapTransportClient,
    KorTravelMapTransportCursorExpired,
    KorTravelMapTransportRouteMissing,
    KorTravelMapTransportUnavailable,
    NearBatchDatasetPath,
    TransportDatasetPath,
)
from app.schemas.transport import (
    PRICE_HISTORY_REASONS,
    TRANSPORT_LAYERS,
    FuelPrice,
    FuelPriceHistoryPoint,
    FuelPriceHistoryResponse,
    PriceHistoryUnavailableReason,
    RestAreaFood,
    RestAreaFuelStation,
    RestAreaItem,
    RestAreaPlaceDetailResponse,
    RestAreaStationFuelPrices,
    TransportDetailResponse,
    TransportFreshness,
    TransportItem,
    TransportLayer,
    TransportLayerResult,
    TransportLayerStatus,
    TransportUnavailableReason,
)

logger = logging.getLogger(__name__)

LAYER_DATASET_PATH: Final[dict[TransportLayer, TransportDatasetPath]] = {
    "fuel_station": "fuel-stations",
    "rest_area": "rest-areas",
    "highway_incident": "highway-incidents",
    "airport": "airports",
}

#: Map `TransportDatasetStatus.dataset` 이름(Map `kor_travel_transport_state.py`).
LAYER_MAP_DATASET: Final[dict[TransportLayer, str]] = {
    "fuel_station": "transport.fuel_stations",
    "rest_area": "transport.rest_areas",
    "highway_incident": "transport.highway_incidents",
    "airport": "transport.airports",
}

#: 국내 서비스 범위. viewport를 이 사각형과 교차해 Map에 보낸다 — 넓은 화면의 저배율 viewport가
#: Map의 영역 한 변 1,000 km 상한(422)에 걸리지 않게 한다(남북 약 670 km, 동서 약 710 km).
KOREA_TRANSPORT_BOUNDS: Final[tuple[float, float, float, float]] = (124.0, 33.0, 132.0, 39.0)

_ITEM_ADAPTER: Final[TypeAdapter[TransportItem]] = TypeAdapter(TransportItem)
_FRESHNESS_ADAPTER: Final[TypeAdapter[TransportFreshness]] = TypeAdapter(TransportFreshness)

_UPSTREAM_CODE_REASON: Final[dict[str, TransportUnavailableReason]] = {
    "TRANSPORT_STATE_NOT_LOADED": "NOT_LOADED",
    "TRANSPORT_STATE_UNAVAILABLE": "STORE_UNAVAILABLE",
    "UPSTREAM_AUTH": "UPSTREAM_AUTH",
}


class TransportContractError(KorTravelMapContractError):
    """Map 응답이 PinVi가 소비하는 필드 계약을 어겼다."""


#: 마커·상태 요청에서 레이어 하나가 응답을 붙잡을 수 있는 상한(초). 넘기면 그 레이어만 강등한다.
LAYER_DEADLINE_SECONDS: Final[float] = 3.0


def unavailable_reason(exc: KorTravelMapError | TimeoutError) -> TransportUnavailableReason:
    """client 예외 → 레이어 강등 사유."""
    if isinstance(exc, KorTravelMapTransportUnavailable):
        return _UPSTREAM_CODE_REASON.get(exc.code or "", "UPSTREAM_UNAVAILABLE")
    if isinstance(exc, KorTravelMapContractError):
        return "UPSTREAM_CONTRACT"
    if isinstance(
        exc,
        KorTravelMapFeatureNotFound | KorTravelMapBadRequest | KorTravelMapTransportCursorExpired,
    ):
        # 목록·상태에서 4xx는 Map 미배포(404)·검증 차이(422) 같은 계약 어긋남이다.
        return "UPSTREAM_REJECTED"
    return "UPSTREAM_UNAVAILABLE"


def clip_to_korea(
    bbox: tuple[float, float, float, float],
) -> tuple[float, float, float, float] | None:
    """viewport ∩ 국내 범위. 교차가 없으면 ``None``."""
    min_lon = max(bbox[0], KOREA_TRANSPORT_BOUNDS[0])
    min_lat = max(bbox[1], KOREA_TRANSPORT_BOUNDS[1])
    max_lon = min(bbox[2], KOREA_TRANSPORT_BOUNDS[2])
    max_lat = min(bbox[3], KOREA_TRANSPORT_BOUNDS[3])
    if min_lon > max_lon or min_lat > max_lat:
        return None
    return (min_lon, min_lat, max_lon, max_lat)


def _parse[T](adapter: TypeAdapter[T], raw: object, what: str) -> T:
    try:
        return adapter.validate_python(raw)
    except ValidationError as exc:
        raise TransportContractError(
            f"Map transport {what} 셰입이 올바르지 않습니다: {exc}"
        ) from exc


def _item(layer: TransportLayer, raw: object) -> TransportItem:
    if not isinstance(raw, Mapping):
        raise TransportContractError("Map transport item이 객체가 아닙니다.")
    # discriminator는 PinVi가 붙인다 — Map 응답에는 layer가 없다(kind는 place/notice라 구분이 안 된다).
    return _parse(_ITEM_ADAPTER, {**raw, "layer": layer}, f"{layer} item")


#: 이 수 이상이 어기고 그것이 절반을 넘으면 레이어를 강등한다(전부 어긴 경우는 수와 무관하게 강등).
CONTRACT_DEGRADE_MIN_SKIPPED: Final = 3


def _parse_items(layer: TransportLayer, raw_items: list[object]) -> tuple[list[TransportItem], int]:
    """목록 해석. 계약을 어긴 항목 하나가 레이어 전체를 지우지 않게 그 항목만 건너뛰고 건너뛴 수를 함께 준다."""
    items: list[TransportItem] = []
    skipped = 0
    for raw in raw_items:
        try:
            items.append(_item(layer, raw))
        except TransportContractError:
            skipped += 1
    return items, skipped


def _check_skipped(layer: TransportLayer, skipped: int, total: int) -> None:
    """건너뛴 항목이 계약 어긋남 수준이면 `TransportContractError`로 레이어를 강등시킨다(모든 레이어 공통).

    강등: **전부** 어겼거나(`skipped == total`), `CONTRACT_DEGRADE_MIN_SKIPPED`개 이상이면서 절반을 넘게 어겼을 때. 그보다
    적으면 항목 문제로 보고 남은 항목으로 `ok`다(1/1은 전부라 강등, 2/3은 수가 적어 `ok`). 남은 몇 개로 `ok`를 답하면 필드
    모양이 바뀐 것을 "근처에 없음"으로 감춘다 — 2026-12 Map #1604가 휴게소 `fuel_prices`를 객체→목록으로 바꿀 때 옛
    PinVi는 휴게소를 전부 조용히 버렸을 것이다.
    """
    if not skipped:
        return
    logger.warning(
        "transport.items_skipped", extra={"layer": layer, "skipped": skipped, "total": total}
    )
    if skipped == total or (skipped >= CONTRACT_DEGRADE_MIN_SKIPPED and skipped * 2 > total):
        raise TransportContractError(
            f"Map transport {layer} 항목 {skipped}/{total}개가 계약을 어겼습니다."
        )


def _items(layer: TransportLayer, raw_items: list[object]) -> list[TransportItem]:
    """한 응답의 목록 해석 + 강등 판단(viewport)."""
    items, skipped = _parse_items(layer, raw_items)
    _check_skipped(layer, skipped, len(raw_items))
    return items


def _log_layer_unavailable(
    layer: TransportLayer, reason: TransportUnavailableReason, exc: BaseException
) -> None:
    """레이어 강등 로그. 계약 어긋남(`UPSTREAM_CONTRACT`)은 경보 훅이라 ERROR, 나머지(적재 전·장애)는 WARNING."""
    level = logging.ERROR if reason == "UPSTREAM_CONTRACT" else logging.WARNING
    logger.log(
        level,
        "transport.layer_unavailable",
        extra={"layer": layer, "reason": reason, "error": type(exc).__name__},
    )


def _freshness(raw: object, what: str) -> TransportFreshness:
    return _parse(_FRESHNESS_ADAPTER, raw, what)


def _optional_freshness(raw: object, what: str) -> TransportFreshness | None:
    return None if raw is None else _freshness(raw, what)


async def _layer_in_bounds(
    client: KorTravelMapTransportClient,
    layer: TransportLayer,
    bbox: tuple[float, float, float, float] | None,
    limit: int,
) -> TransportLayerResult:
    if bbox is None:
        return TransportLayerResult(layer=layer, status="ok")
    try:
        data = await asyncio.wait_for(
            client.list_items(LAYER_DATASET_PATH[layer], bbox=bbox, limit=limit),
            timeout=LAYER_DEADLINE_SECONDS,
        )
        raw_items = data.get("items")
        truncated = data.get("truncated")
        if not isinstance(raw_items, list) or not isinstance(truncated, bool):
            raise TransportContractError(f"Map transport {layer} 목록 셰입이 올바르지 않습니다.")
        return TransportLayerResult(
            layer=layer,
            status="ok",
            freshness=_freshness(data.get("freshness"), f"{layer} freshness"),
            fuel_price_freshness=(
                _optional_freshness(data.get("fuel_price_freshness"), "fuel_price_freshness")
                if layer == "rest_area"
                else None
            ),
            truncated=truncated,
            items=_items(layer, raw_items),
        )
    except (KorTravelMapError, TimeoutError) as exc:
        reason = unavailable_reason(exc)
        _log_layer_unavailable(layer, reason, exc)
        return TransportLayerResult(layer=layer, status="unavailable", reason=reason)


async def markers_in_bounds(
    client: KorTravelMapTransportClient,
    *,
    bbox: tuple[float, float, float, float],
    layers: Sequence[TransportLayer],
    limit: int,
) -> list[TransportLayerResult]:
    """레이어별 viewport 결과. 레이어는 병렬로 부르고 각각 독립으로 강등한다."""
    clipped = clip_to_korea(bbox)
    return list(
        await asyncio.gather(*(_layer_in_bounds(client, layer, clipped, limit) for layer in layers))
    )


#: 여행 장소 기준 반경(m) — 주유소 10 km, 교통 돌발 20 km(소유자 결정 2026-11-16). 이 반경 표면은 이 두
#: 레이어만 받는다(휴게소·공항은 지도에서 뺐다).
NEAR_RADIUS_M: Final[dict[TransportLayer, int]] = {
    "fuel_station": 10_000,
    "highway_incident": 20_000,
}
#: 반경 표면 레이어의 Map 묶음 근처 조회 경로(Map T-READ-04).
NEAR_BATCH_DATASET_PATH: Final[dict[TransportLayer, NearBatchDatasetPath]] = {
    "fuel_station": "fuel-stations",
    "highway_incident": "highway-incidents",
}
#: 한 요청이 받는 기준 장소 수 상한. Map 묶음 근처 조회의 중심 상한(60)과 같다 — 한 번에 보낸다.
NEAR_MAX_POINTS: Final = 60
#: 묶음 조회 반경에 더하는 여유(m). Map(Valkey)과 PinVi의 지구 반경이 달라(약 0.03%) 경계의 항목이 한쪽에서만
#: 잡히지 않게 조금 넓혀 받고 PinVi 거리로 다시 거른다 — 옛 경로와 같은 집합이 된다.
NEAR_BATCH_SLACK_M: Final = 50
#: (옛 Map fallback) 이 거리 안의 기준 장소는 한 번의 Map 근처 조회로 묶는다(조회 반경을 이만큼 넓히고
#: 정확한 거리로 다시 거른다 — 묶어도 결과는 같다).
NEAR_MERGE_M: Final = 2_000
#: (옛 Map fallback) 동시에 보내는 Map 근처 조회 수.
NEAR_CONCURRENCY: Final = 6
#: 반경 조회 레이어 하나의 상한(초). 조회가 여러 번이라 viewport 상한보다 넉넉하다.
NEAR_LAYER_DEADLINE_SECONDS: Final[float] = 5.0
_EARTH_RADIUS_M: Final = 6_371_008.8


def haversine_m(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    """두 경위도 사이 대원 거리(m)."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dphi = p2 - p1
    dlmb = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dlmb / 2) ** 2
    return 2 * _EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(a)))


def cluster_points(
    points: Sequence[tuple[float, float]], merge_m: float = NEAR_MERGE_M
) -> list[tuple[float, float]]:
    """가까운 기준 장소를 묶은 조회 중심. 모든 장소는 어느 중심에서 ``merge_m`` 안에 있다."""
    centers: list[tuple[float, float]] = []
    for lon, lat in points:
        if not any(haversine_m(lon, lat, c_lon, c_lat) <= merge_m for c_lon, c_lat in centers):
            centers.append((lon, lat))
    return centers


async def _near_pages_per_center(
    client: KorTravelMapTransportClient,
    layer: TransportLayer,
    points: Sequence[tuple[float, float]],
    limit: int,
) -> list[dict[str, Any]]:
    """옛 Map 경로 — 가까운 장소를 묶은 중심마다 근처 조회 한 번(동시 ``NEAR_CONCURRENCY``)."""
    radius = NEAR_RADIUS_M[layer]
    semaphore = asyncio.Semaphore(NEAR_CONCURRENCY)

    async def one(center: tuple[float, float]) -> dict[str, Any]:
        async with semaphore:
            return await client.list_items(
                LAYER_DATASET_PATH[layer],
                near=(center[0], center[1], float(radius + NEAR_MERGE_M)),
                limit=limit,
            )

    return list(await asyncio.gather(*(one(center) for center in cluster_points(points))))


async def _near_pages(
    client: KorTravelMapTransportClient,
    layer: TransportLayer,
    points: Sequence[tuple[float, float]],
    limit: int,
) -> list[dict[str, Any]]:
    """레이어당 Map 묶음 근처 조회 한 번. 그 route가 없는 옛 Map(405)이면 중심마다 조회로 떨어진다."""
    try:
        page = await client.near_batch(
            NEAR_BATCH_DATASET_PATH[layer],
            points=points,
            radius_m=float(NEAR_RADIUS_M[layer] + NEAR_BATCH_SLACK_M),
            limit=limit,
        )
    except KorTravelMapTransportRouteMissing:
        # Map과 PinVi를 한 pair로 회전하므로 운영에서는 나오지 않는다 — 옛 Map과 짝지어진 경우의 안전망.
        logger.info("transport.near_batch_unsupported", extra={"layer": layer})
        return await _near_pages_per_center(client, layer, points, limit)
    return [page]


async def _layer_near_points(
    client: KorTravelMapTransportClient,
    layer: TransportLayer,
    points: Sequence[tuple[float, float]],
    limit: int,
) -> TransportLayerResult:
    radius = NEAR_RADIUS_M[layer]
    try:
        pages = await asyncio.wait_for(
            _near_pages(client, layer, points, limit),
            timeout=NEAR_LAYER_DEADLINE_SECONDS,
        )
        truncated = False
        freshness: TransportFreshness | None = None
        nearest: dict[str, tuple[float, TransportItem]] = {}
        # 강등 판단은 조회 하나가 아니라 레이어 전체(모든 조회의 합)로 한다.
        skipped_total = 0
        raw_total = 0
        for data in pages:
            raw_items = data.get("items")
            page_truncated = data.get("truncated")
            if not isinstance(raw_items, list) or not isinstance(page_truncated, bool):
                raise TransportContractError(
                    f"Map transport {layer} 목록 셰입이 올바르지 않습니다."
                )
            truncated = truncated or page_truncated
            page_freshness = _freshness(data.get("freshness"), f"{layer} freshness")
            # 여러 조회의 신선도 중 가장 오래된 것을 보인다(보수적).
            if freshness is None or page_freshness.age_seconds > freshness.age_seconds:
                freshness = page_freshness
            page_items, page_skipped = _parse_items(layer, raw_items)
            skipped_total += page_skipped
            raw_total += len(raw_items)
            for item in page_items:
                if item.coord is None:
                    continue
                # 넓힌 반경(묶은 중심·여유)이 아니라 실제 기준 장소들까지의 PinVi 거리로 다시 거른다.
                distance = min(
                    haversine_m(item.coord.lon, item.coord.lat, lon, lat) for lon, lat in points
                )
                if distance > radius:
                    continue
                seen = nearest.get(item.feature_id)
                if seen is None or distance < seen[0]:
                    nearest[item.feature_id] = (
                        distance,
                        item.model_copy(update={"distance_m": round(distance, 1)}),
                    )
        _check_skipped(layer, skipped_total, raw_total)
        ordered = sorted(nearest.values(), key=lambda pair: pair[0])
        if len(ordered) > limit:
            truncated = True
            ordered = ordered[:limit]
        return TransportLayerResult(
            layer=layer,
            status="ok",
            freshness=freshness,
            truncated=truncated,
            items=[item for _, item in ordered],
        )
    except (KorTravelMapError, TimeoutError) as exc:
        reason = unavailable_reason(exc)
        _log_layer_unavailable(layer, reason, exc)
        return TransportLayerResult(layer=layer, status="unavailable", reason=reason)


async def markers_near_points(
    client: KorTravelMapTransportClient,
    *,
    points: Sequence[tuple[float, float]],
    layers: Sequence[TransportLayer],
    limit: int,
) -> list[TransportLayerResult]:
    """기준 장소들(여행 장소)에서 레이어별 반경(`NEAR_RADIUS_M`) 안의 항목. 가까운 순, 레이어별 강등.

    레이어마다 Map 묶음 근처 조회(`near-batch`, Valkey GEOSEARCH 한 세대)를 한 번 부른다. Map이 합집합을
    가장 가까운 중심까지의 거리순으로 자르고, 정확한 거리 재확인·``limit``은 여기서 다시 한다. 옛 Map(405)이면
    중심마다 조회로 떨어진다. 기준 장소가 없으면 Map을 부르지 않고 빈 ``ok``다.
    """
    if not points:
        return [TransportLayerResult(layer=layer, status="ok") for layer in layers]
    return list(
        await asyncio.gather(
            *(_layer_near_points(client, layer, points, limit) for layer in layers)
        )
    )


def disabled_layers(layers: Sequence[TransportLayer]) -> list[TransportLayerResult]:
    return [TransportLayerResult(layer=layer, status="disabled") for layer in layers]


async def layer_status(client: KorTravelMapTransportClient) -> list[TransportLayerStatus]:
    """Map `/status` → 레이어별 가용성. Map 전체 장애도 레이어별 ``available=false``로 강등한다."""
    try:
        data = await asyncio.wait_for(client.status(), timeout=LAYER_DEADLINE_SECONDS)
        raw_datasets = data.get("datasets")
        if not isinstance(raw_datasets, list):
            raise TransportContractError("Map transport status datasets가 목록이 아닙니다.")
        by_name: dict[str, Mapping[str, Any]] = {}
        for raw in raw_datasets:
            if not isinstance(raw, Mapping) or not isinstance(raw.get("dataset"), str):
                raise TransportContractError(
                    "Map transport status dataset 셰입이 올바르지 않습니다."
                )
            by_name[raw["dataset"]] = raw
        statuses: list[TransportLayerStatus] = []
        for layer in TRANSPORT_LAYERS:
            raw_status = by_name.get(LAYER_MAP_DATASET[layer])
            if raw_status is None:
                statuses.append(
                    TransportLayerStatus(layer=layer, available=False, reason="UPSTREAM_CONTRACT")
                )
            elif raw_status.get("loaded") is True:
                try:
                    fresh = _freshness(raw_status.get("freshness"), f"{layer} freshness")
                except TransportContractError:
                    # 이 데이터셋만 강등한다 — 나머지 레이어 상태는 그대로 보인다.
                    statuses.append(
                        TransportLayerStatus(
                            layer=layer, available=False, reason="UPSTREAM_CONTRACT"
                        )
                    )
                else:
                    statuses.append(
                        TransportLayerStatus(layer=layer, available=True, freshness=fresh)
                    )
            else:
                statuses.append(
                    TransportLayerStatus(
                        layer=layer,
                        available=False,
                        # error가 있으면 그 데이터셋만 읽지 못한 것이다(나머지는 정상).
                        reason=(
                            "STORE_UNAVAILABLE"
                            if raw_status.get("error") is not None
                            else "NOT_LOADED"
                        ),
                    )
                )
        return statuses
    except (KorTravelMapError, TimeoutError) as exc:
        reason = unavailable_reason(exc)
        logger.warning("transport.status_unavailable", extra={"reason": reason})
        return [
            TransportLayerStatus(layer=layer, available=False, reason=reason)
            for layer in TRANSPORT_LAYERS
        ]


async def detail(
    client: KorTravelMapTransportClient, layer: TransportLayer, feature_id: str
) -> TransportDetailResponse:
    """단건. Map 오류는 그대로 올린다(라우터가 404/503으로 바꾼다)."""
    data = await client.detail(LAYER_DATASET_PATH[layer], feature_id)
    item = _item(layer, data.get("item"))
    if item.feature_id != feature_id:
        raise TransportContractError("Map transport 상세 feature_id가 요청과 다릅니다.")
    return TransportDetailResponse(
        item=item,
        freshness=_freshness(data.get("freshness"), f"{layer} freshness"),
        fuel_price_freshness=(
            _optional_freshness(data.get("fuel_price_freshness"), "fuel_price_freshness")
            if layer == "rest_area"
            else None
        ),
        food=_food(layer, data),
    )


#: 장소(Map PG 휴게소 place)에서 transport 휴게소를 찾는 근처 반경(m). 두 값은 같은 transport export 좌표에서 나와
#: 실측 거리 0이다 — 반경은 좌표 반올림·재적재 시차를 덮는 여유이고, 이웃 휴게소(대개 수 km)와는 이름으로 가른다.
REST_AREA_PLACE_RADIUS_M: Final[int] = 500
#: 그 반경 안 후보 상한. 양방향 휴게소·졸음쉼터가 겹쳐도 넉넉하다.
REST_AREA_PLACE_LIMIT: Final[int] = 20

_STATION_PRICES_ADAPTER: Final[TypeAdapter[RestAreaStationFuelPrices]] = TypeAdapter(
    RestAreaStationFuelPrices
)
_DESTINATION_RE: Final = re.compile(r"\(([^()]+)\)\s*$")


def _name_key(value: object) -> str:
    """이름 비교 키 — NFKC + 공백 제거. Map은 PG place와 transport 상태의 휴게소 이름을 같은 함수로 만든다(Map
    `krex.rest_area_display_name`) — 이 정규화는 표기 차이(전각·공백)만 흡수한다."""
    if not isinstance(value, str):
        return ""
    return "".join(unicodedata.normalize("NFKC", value).split())


def rest_area_station_label(prices: RestAreaStationFuelPrices) -> str | None:
    """휴게소 주유소 한 곳의 표시 이름 — 이름 끝 괄호의 행선지("기흥휴게소주유소(부산)" → "부산 방향")가 먼저, 없으면
    원천 방향 표기("하행"·"부산방향"), 그것도 없으면 null(화면이 "주유소 N"으로 부른다)."""
    match = _DESTINATION_RE.search(prices.service_area_name or "")
    destination = match.group(1).strip() if match else ""
    if destination:
        return f"{destination} 방향"
    direction = (prices.direction or "").strip()
    if not direction:
        return None
    return direction if direction.endswith(("방향", "행")) else f"{direction} 방향"


def rest_area_fuel_stations(raw: object) -> list[RestAreaFuelStation]:
    """Map 휴게소 `fuel_prices` → 주유소 목록. 새 목록(Map ADR-136)·옛 단일 객체·null을 모두 받는다.

    행 하나가 계약을 어기면 그 행만 버린다(휴게소 상세 전체를 막지 않는다). 목록도 객체도 아니면 빈 목록이다.
    """
    if raw is None:
        return []
    rows: list[object]
    if isinstance(raw, Mapping):
        rows = [raw]
    elif isinstance(raw, list):
        rows = raw
    else:
        logger.warning("map_transport_rest_area_fuel_contract shape=%s", type(raw).__name__)
        return []
    stations: list[RestAreaFuelStation] = []
    for row in rows:
        try:
            prices = _STATION_PRICES_ADAPTER.validate_python(row)
        except ValidationError:
            logger.warning("map_transport_rest_area_fuel_contract field=row")
            continue
        stations.append(
            RestAreaFuelStation(**prices.model_dump(), label=rest_area_station_label(prices))
        )
    return stations


async def rest_area_for_place(
    client: KorTravelMapTransportClient, *, name: str, lon: float, lat: float
) -> RestAreaPlaceDetailResponse:
    """지도 장소(휴게소 place)의 이름·좌표 → Map transport 휴게소 상세(유가 목록·먹거리·편의시설).

    장소 id(Map PG UUID)와 transport 상태 id는 다른 이름공간이다(ADR-076 D7, Map 상태 설계 "PinVi는 이 표면의 id를
    별도 네임스페이스로 다룬다") — 그래서 근처(``REST_AREA_PLACE_RADIUS_M``) 휴게소 중 **이름이 같은** 곳을 고른다(같은
    이름이 여럿이면 가장 가까운 곳). 없으면 ``KorTravelMapFeatureNotFound``(라우터 404 — 화면은 기본 카드로 남는다).
    Map 오류는 그대로 올린다.
    """
    wanted = _name_key(name)
    listing = await client.list_items(
        "rest-areas", near=(lon, lat, REST_AREA_PLACE_RADIUS_M), limit=REST_AREA_PLACE_LIMIT
    )
    raw_items = listing.get("items")
    candidates: list[tuple[float, str]] = []
    for raw in raw_items if isinstance(raw_items, list) else []:
        if not isinstance(raw, Mapping) or _name_key(raw.get("name")) != wanted or not wanted:
            continue
        feature_id = raw.get("feature_id")
        distance = raw.get("distance_m")
        if not isinstance(feature_id, str) or not feature_id:
            continue
        rank = (
            float(distance)
            if isinstance(distance, int | float) and not isinstance(distance, bool)
            else math.inf
        )
        candidates.append((rank, feature_id))
    if not candidates:
        raise KorTravelMapFeatureNotFound("이 장소와 이어진 transport 휴게소가 없습니다.")
    feature_id = min(candidates)[1]

    data = await client.detail("rest-areas", feature_id)
    raw_item = data.get("item")
    if not isinstance(raw_item, Mapping):
        raise TransportContractError("Map transport 휴게소 상세 item이 객체가 아닙니다.")
    # 유가는 따로 읽는다 — 목록·단일 객체 어느 모양이든 RestAreaItem 해석을 막지 않게.
    base = {key: value for key, value in raw_item.items() if key != "fuel_prices"}
    item = _item("rest_area", base)
    if not isinstance(item, RestAreaItem) or item.feature_id != feature_id:
        raise TransportContractError("Map transport 휴게소 상세 feature_id가 요청과 다릅니다.")
    return RestAreaPlaceDetailResponse(
        rest_area_feature_id=item.feature_id,
        name=item.name,
        route_name=item.route_name,
        direction=item.direction,
        phone=item.phone,
        has_gas_station=item.has_gas_station,
        has_lpg_station=item.has_lpg_station,
        has_ev_charger=item.has_ev_charger,
        fuel_stations=rest_area_fuel_stations(raw_item.get("fuel_prices")),
        freshness=_freshness(data.get("freshness"), "rest_area freshness"),
        fuel_price_freshness=_optional_freshness(
            data.get("fuel_price_freshness"), "fuel_price_freshness"
        ),
        food=_food("rest_area", data),
    )


def _food(layer: TransportLayer, data: Mapping[str, Any]) -> RestAreaFood | None:
    """휴게소 ``food``·주유소 ``rest_area_food.rest_area``(Map ADR-127). 모양이 다르면 버린다.

    먹거리는 상세의 덧붙임이다 — Map이 이 블록을 잘못 보내도 휴게소·주유소 상세는 그대로 보인다.
    """
    if layer == "rest_area":
        raw, distance = data.get("food"), None
    elif layer == "fuel_station":
        paired = data.get("rest_area_food")
        if not isinstance(paired, Mapping):
            return None
        raw, distance = paired.get("rest_area"), paired.get("distance_m")
    else:
        return None
    if raw is None:
        return None
    try:
        food = RestAreaFood.model_validate(raw)
    except ValidationError:
        logger.warning("map_transport_food_contract layer=%s", layer)
        return None
    if layer == "fuel_station":
        # Map 계약상 필수 거리다. 없거나 이상하면 어느 휴게소의 먹거리인지 보증할 수 없어 버린다.
        if (
            not isinstance(distance, int | float)
            or isinstance(distance, bool)
            or not math.isfinite(distance)
            or distance < 0
        ):
            logger.warning("map_transport_food_contract layer=%s field=distance_m", layer)
            return None
        food = food.model_copy(update={"paired_distance_m": float(distance)})
    return food


_HISTORY_POINTS_ADAPTER: Final[TypeAdapter[list[FuelPriceHistoryPoint]]] = TypeAdapter(
    list[FuelPriceHistoryPoint]
)
_PRICES_ADAPTER: Final[TypeAdapter[list[FuelPrice]]] = TypeAdapter(list[FuelPrice])

# Map 표준 product_key → 오피넷 원천 product_code(Map ``OPINET_PRODUCT_KEY_MAP``의 역).
# 가격 추이의 ``limit``은 유종 합계 행 수라, 한 유종만 볼 때는 Map이 서버에서 거르게 해야
# 다른 유종 행이 상한을 먹지 않는다. 모르는 key는 보내지 않고 아래 사후 필터에 맡긴다.
PRODUCT_CODE_BY_KEY: Final[Mapping[str, str]] = {
    "gasoline": "B027",
    "diesel": "D047",
    "premium_gasoline": "B034",
    "kerosene": "C004",
    "lpg": "K015",
}
# Map 상한. 90일 x 유종 5개(하루 1행 기준 450행)가 한 페이지에 들어간다.
_PRICE_HISTORY_LIMIT: Final = 1000


async def fuel_price_history(
    client: KorTravelMapTransportClient,
    feature_id: str,
    *,
    product_key: str | None,
    days: int,
    now: datetime,
) -> FuelPriceHistoryResponse:
    """주유소 가격 추이. 추이가 없으면 ``status=unavailable``(오류 아님)."""
    data = await client.fuel_price_history(
        feature_id,
        product_code=PRODUCT_CODE_BY_KEY.get(product_key) if product_key is not None else None,
        since=now - timedelta(days=days),
        limit=_PRICE_HISTORY_LIMIT,
    )
    history = data.get("history")
    if not isinstance(history, Mapping) or history.get("status") not in (
        "available",
        "unavailable",
    ):
        raise TransportContractError("Map 가격 추이 history 셰입이 올바르지 않습니다.")
    if data.get("feature_id") != feature_id:
        raise TransportContractError("Map 가격 추이 feature_id가 요청과 다릅니다.")
    raw_reason = history.get("reason")
    truncated = history.get("truncated")
    if not (raw_reason is None or isinstance(raw_reason, str)) or not isinstance(truncated, bool):
        raise TransportContractError("Map 가격 추이 history 셰입이 올바르지 않습니다.")
    # Map 원문은 넘기지 않는다 — 아는 enum만, 모르면 upstream_contract.
    reason: PriceHistoryUnavailableReason | None = None
    if raw_reason is not None:
        reason = (
            cast(PriceHistoryUnavailableReason, raw_reason)
            if raw_reason in PRICE_HISTORY_REASONS
            else "upstream_contract"
        )
    points = _parse(_HISTORY_POINTS_ADAPTER, history.get("items"), "가격 추이 items")
    current = _parse(_PRICES_ADAPTER, data.get("current_prices"), "current_prices")
    if product_key is not None:
        points = [point for point in points if point.product_key == product_key]
        current = [price for price in current if price.product_key == product_key]
    return FuelPriceHistoryResponse(
        feature_id=feature_id,
        status=history["status"],
        reason=reason,
        truncated=truncated,
        items=points,
        current_prices=current,
        freshness=_freshness(data.get("freshness"), "fuel_station freshness"),
    )
