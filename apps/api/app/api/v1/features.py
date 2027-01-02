"""`/features/*` — `docs/api/features.md`.

지도 feature read는 `kor-travel-map`의 운영 HTTP API(`openapi.user.json`, 포트 12701)를
`app.clients.kor_travel_map.KorTravelMapClient`로 호출한다(ADR-026/027). Pinvi 책임: 권한 /
좌표 validation / 사용자 컨텍스트 / 응답 schema 투영 / 에러·저하 정책(T-178). kor_travel_map 책임:
정규화 / 클러스터링 / dedup / sources / weather.

`POST /features/requests` 큐(T-177)는 kor_travel_map를 직접 호출하지 않고 `app.feature_suggestions`
에만 적재한다 — Admin 검토 후 kor_travel_map feature change API 반영은 T-179.
"""

from __future__ import annotations

import asyncio
import math
import time
import uuid
from collections.abc import Coroutine, Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Any, cast

import structlog
from fastapi import APIRouter, Depends, HTTPException, Path, Query, Request, status
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kakao_local import KakaoLocalClient, KakaoLocalClientDep
from app.clients.kor_travel_forest import ForestPlace, KorTravelForestUnavailable
from app.clients.kor_travel_map import (
    KorTravelMapBadRequest,
    KorTravelMapClient,
    KorTravelMapError,
    KorTravelMapFeatureNotFound,
    KorTravelMapFilterEchoMismatch,
    KorTravelMapHttpClientDep,
    KorTravelMapRateLimited,
    KorTravelMapUnavailable,
)
from app.clients.kor_travel_transport import OptionalKorTravelTransportClientDep
from app.clients.kor_travel_weather_detail import OptionalKorTravelWeatherDetailClientDep
from app.clients.naver_local import NaverLocalClient, NaverLocalClientDep
from app.core.bbox import MAX_ZOOM, MIN_ZOOM, ViewportQuery, parse_bbox
from app.core.config import settings
from app.core.consent_deps import assert_location_consent, require_location_consent
from app.core.coord_range import (
    COORD_LAT_MAX,
    COORD_LAT_MIN,
    COORD_LON_MAX,
    COORD_LON_MIN,
)
from app.core.deps import CurrentUserId, DbSession
from app.core.removed_parameters import reject_removed_parameter
from app.core.time import KST
from app.middleware.location_audit import declare_location_audit
from app.models.feature_suggestion import FeatureSuggestion
from app.schemas.envelope import Envelope
from app.schemas.feature import (
    BBox,
    ContainingArea,
    Coord,
    ExternalRef,
    ExternalRefProvider,
    FeatureCategory,
    FeatureCluster,
    FeatureDetail,
    FeatureDetailCard,
    FeatureKind,
    FeatureRequestCreate,
    FeatureRequestResponse,
    FeatureRequestStatus,
    FeatureRequestType,
    FeaturesInBoundsResponse,
    FeatureSummary,
    FeatureWeatherCard,
    FuelStationTransportRef,
    PlaceDetailCard,
    RouteSummary,
)
from app.schemas.landslide import LandslideNoticeResponse
from app.schemas.map_recommendations import Recommendation
from app.schemas.place_info import FeatureSafety, HeritageZones
from app.services.category_labels import (
    EMPTY_CATEGORY_LABELS,
    CategoryLabels,
    get_category_labels,
)
from app.services.direct_places import DirectPlaces, OptionalDirectPlacesDep, map_datasets
from app.services.feature_detail import (
    apply_transport_availability,
    best_match_enrichment,
    build_detail_card,
)
from app.services.feature_request import find_active_suggestion_by_external_ref
from app.services.feature_selection import (
    RESTROOM_CATEGORY,
    FeatureSelection,
    FeatureSelectionError,
    build_in_bounds_selection,
    selects,
    split_unclustered,
    unclustered_groups,
)
from app.services.ferry_ports import FERRY_PORTS_DATASET
from app.services.forest_groups import GROUP as WOODS_GROUP
from app.services.forest_groups import ITEMS_ZOOM as WOODS_ITEMS_ZOOM
from app.services.forest_groups import ForestGroup
from app.services.forest_groups import cluster as cluster_woods
from app.services.forest_places import (
    KRFOREST_DATASETS,
    NOTHING,
    SEARCH_DATASETS,
    TWINS,
    Found,
    SamePlaces,
    merge_areas,
    merge_items,
    read_feature,
    read_feature_with_same_places,
)
from app.services.fuel_unobserved import PlaceCandidate, UnobservedFuelStationsDep
from app.services.landslide_notices import OptionalLandslideNoticesDep, is_target
from app.services.map_recommendations import PROVIDERS, forest_picks, official_places
from app.services.notice_plan_highlights import haversine_m
from app.services.place_info import build_place_info, heritage_zones
from app.services.place_safety import OptionalPlaceSafetyDep, is_safety_target
from app.services.place_sigungu import Place
from app.services.restrooms import is_restroom, without_restrooms
from app.services.same_places import attach_same_places
from app.services.transport_place_overlap import (
    overfetch_limit,
    without_transport_layer_features,
)
from app.services.weather_card import build_feature_weather_card

router = APIRouter(prefix="/features", tags=["features"])
log = structlog.get_logger("feature_detail_card")
# 상세 카드 3초 UI 예산에서 인증·직렬화·전송 여유를 남긴 handler 전체 대기 상한이다.
_DETAIL_CARD_BUDGET_SECONDS = 2.5
#: 출발 전 확인은 상세와 따로 그린다. 원천 셋을 차례로 묻는 가장 긴 길도 이 안에 끝낸다.
_SAFETY_BUDGET_SECONDS = 6.0


@contextmanager
def _detail_card_stage(durations: dict[str, float], stage: str) -> Iterator[None]:
    started = time.perf_counter()
    try:
        yield
    finally:
        durations[stage] = round((time.perf_counter() - started) * 1000, 3)


# 허용 viewport 한국 범위 (ADR-018)
# 좌표 **입력 유효** 범위다(한반도 전체). 서비스 지역 판정이 아니다 — 둘의 차이는
# `app/core/coord_range.py`와 ADR-064.
LNG_MIN, LNG_MAX = COORD_LON_MIN, COORD_LON_MAX
LAT_MIN, LAT_MAX = COORD_LAT_MIN, COORD_LAT_MAX
FEATURE_SUGGESTION_DAILY_LIMIT = 20
DECIMAL_6 = Decimal("0.000001")
# in-bounds 기본 kind(place·event·notice, ADR-056 — price는 2026-12-02에 뺐다)는 `services/feature_selection.py`가 갖는다.
# #635 도형 요청 상한. 웹은 줌 14 이상 한 화면과 limit 100을 보낸다
# (4K 화면·기울임 60°에서도 0.5° 안팎이라 1.0°는 여유가 있다).
# Map은 도형을 bbox로 자르지 않으므로 범위와 건수를 서버에서 직접 묶는다.
GEOMETRY_MAX_SPAN_DEG = 1.0
GEOMETRY_MAX_ITEMS = 200
# Map이 묶음 대신 개별 항목을 주기 시작하는 줌.
_ITEMS_ZOOM = 14

# Map `/v1/features/nearby` page_size 상한(vendored user OpenAPI). in-bounds는 응답을 거르지 않아
# 여유분을 더 청하지 않는다 — `limit`(≤2000 = Map `max_items` 상한)을 그대로 보낸다.
MAP_NEARBY_MAX_PAGE_SIZE = 500
_DEFAULT_NEARBY_KINDS: list[FeatureKind] = ["place"]


def normalize_asof_query(value: datetime | None) -> datetime | None:
    """HTTP `?asof=` query의 naive 값을 **KST(Asia/Seoul)**로 해석해 aware datetime으로 만든다.

    `datetime` query는 offset 없이도 파싱되므로(`?asof=2026-07-01T23:59:59`) 어딘가는 시간대를
    정해야 한다. 그 결정을 HTTP 경계에 두는 이유:

    * 이 값은 **한국 사용자가 입력한 벽시계 시각**이다. `docs/api/features.md` §2.3이 `asof`를
      KST aware로 규정하고 `services/trip_view_builder.py`도 여행 시각을 Asia/Seoul로 다룬다.
      naive를 UTC로 읽던 예전 transport 동작(구 `_as_aware_utc`)은 9시간 어긋난 시점의 날씨를
      조용히 돌려줬다.
    * transport(`clients/kor_travel_map.py`)는 시간대를 추측하지 않고 aware만 받는다
      (`_require_aware_datetime`). 모듈 단일 정책이므로 보정은 여기서 한 번만 한다.

    offset이 이미 있으면(`+09:00`/`Z`) 그대로 통과시킨다 — 사용자가 명시한 시간대를 덮어쓰지 않는다.

    **`asof`를 client에 넘기는 다른 라우터도 이 helper를 통과시켜야 한다.** 현재 호출자는
    이 모듈의 weather 라우터와 `api/v1/admin/features.py`의 weather-values 둘이다(후자는 한때
    raw query를 그대로 넘겨 naive 입력에서 transport ValueError → 500이었다). 새 호출자가
    생기면 여기를 통과시켜야 두 경계의 시간대 해석이 갈라지지 않는다.
    """
    if value is None or value.utcoffset() is not None:
        return value
    return value.replace(tzinfo=KST)


# Map 선택자 422(ADR-134)의 `details` 중 PinVi 422 본문에 옮기는 키(`forward_details`). 나머지는 버린다.
_FORWARDED_SELECTOR_DETAIL_KEYS: frozenset[str] = frozenset(
    {
        "unknown_categories",
        "invalid_selectors",
        "unknown_kinds",
        "max_items",
        "received",
        "parameter",
        "max_length",
    }
)


@contextmanager
def _map_kor_travel_map_errors(*, forward_details: bool = False) -> Iterator[None]:
    """kor-travel-map 도메인 예외 → HTTP status 변환 (T-178 저하 정책).

    transient(타임아웃/연결/5xx) = 503 FEATURE_SERVICE_UNAVAILABLE,
    429/409 = RATE_LIMITED(+Retry-After), 4xx = 422, 404 = RESOURCE_NOT_FOUND.
    선택자 echo 불일치(fail closed, Map ADR-134) = 503 FEATURE_FILTER_UNVERIFIED — 장애와 구분되는 code다.

    ``forward_details``면 Map 422의 problem ``details`` 중 선택자 검증 키(`_FORWARDED_SELECTOR_DETAIL_KEYS`)만 PinVi
    422 본문에 싣는다(in-bounds — 카탈로그 밖·깊이 0 코드는 Map이 판정한다).
    """
    try:
        yield
    except KorTravelMapFilterEchoMismatch as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "FEATURE_FILTER_UNVERIFIED",
                "message": "지도 feature 서비스가 요청한 분류 필터를 확인해 주지 않았습니다.",
            },
        ) from exc
    except KorTravelMapFeatureNotFound as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "RESOURCE_NOT_FOUND", "message": "Feature not found."},
        ) from exc
    except KorTravelMapRateLimited as exc:
        headers = (
            {"Retry-After": str(exc.retry_after_seconds)}
            if exc.retry_after_seconds is not None
            else None
        )
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={"code": "RATE_LIMITED", "message": "요청이 많아 잠시 후 다시 시도하세요."},
            headers=headers,
        ) from exc
    except KorTravelMapBadRequest as exc:
        detail: dict[str, Any] = {
            "code": exc.code or "VALIDATION_ERROR",
            "message": "잘못된 feature 요청입니다.",
        }
        if forward_details and exc.details:
            # 선택자 검증 키만 옮긴다 — Map 내부 파라미터 이름·되돌린 입력 같은 다른 키는 싣지 않는다.
            forwarded = {
                key: value
                for key, value in exc.details.items()
                if key in _FORWARDED_SELECTOR_DETAIL_KEYS
            }
            if forwarded:
                detail["details"] = forwarded
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=detail
        ) from exc
    except KorTravelMapUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "FEATURE_SERVICE_UNAVAILABLE",
                "message": "지도 feature 서비스가 일시적으로 사용 불가합니다.",
            },
        ) from exc


def _coord_from_kor_travel_map(dto: dict[str, Any]) -> Coord | None:
    """kor_travel_map 평면 `lon`/`lat`(nullable) → Coord | None."""
    lon = dto.get("lon")
    lat = dto.get("lat")
    if lon is None or lat is None:
        return None
    return Coord(lon=float(lon), lat=float(lat))


def _summary_from_kor_travel_map(
    dto: dict[str, Any], labels: CategoryLabels = EMPTY_CATEGORY_LABELS
) -> FeatureSummary:
    """kor_travel_map `FeatureSummary`/`NearbyFeatureSummary` → Pinvi FeatureSummary.

    `status`는 매핑하지 않는다 — Map 3축 feature state cutover(`1f2bdc3a feat(api): complete
    feature state cutover`)로 user 표면에서 사라졌고 대체 필드도 없다(state 축은 user
    profile에 노출되지 않는다). Pinvi 공개 스키마에서도 제거됐다(T-VN-42).
    """
    distance = dto.get("distance_m")
    return FeatureSummary(
        feature_id=str(dto["feature_id"]),
        kind=dto["kind"],
        name=dto.get("name") or dto.get("title") or "",
        coord=_coord_from_kor_travel_map(dto),
        category=dto.get("category"),
        category_label=dto.get("category_label") or labels.label(dto.get("category")),
        marker_color=dto.get("marker_color") or "P-13",
        marker_icon=dto.get("marker_icon") or "marker",
        distance_m=float(distance) if distance is not None else None,
        geometry=dto.get("geometry"),
        route=RouteSummary.from_kor_travel_map(dto.get("route")),
    )


def _cluster_from_kor_travel_map(dto: dict[str, Any]) -> FeatureCluster:
    """kor_travel_map `ClusterSummary` → Pinvi FeatureCluster (cluster_key = 행정코드 자연키)."""
    return FeatureCluster(
        cluster_key=str(dto["cluster_key"]),
        coord=Coord(lon=float(dto["lon"]), lat=float(dto["lat"])),
        feature_count=int(dto["feature_count"]),
    )


def _detail_from_kor_travel_map(
    dto: dict[str, Any], labels: CategoryLabels = EMPTY_CATEGORY_LABELS
) -> FeatureDetail:
    """kor_travel_map `FeatureDetailResponse` → Pinvi FeatureDetail.

    `status`는 매핑하지 않는다 — `_summary_from_kor_travel_map`과 같은 이유로 Map
    `FeatureDetailResponse`에서 사라졌고(`1f2bdc3a`) Pinvi 공개 스키마에도 없다(T-VN-42).
    """
    address = dto.get("address")
    return FeatureDetail(
        feature_id=str(dto["feature_id"]),
        kind=dto["kind"],
        name=dto.get("name") or dto.get("title") or "",
        coord=_coord_from_kor_travel_map(dto),
        category=dto.get("category"),
        category_label=labels.label(dto.get("category")),
        address=address if isinstance(address, dict) else None,
        legal_dong_code=dto.get("legal_dong_code"),
        sido_code=dto.get("sido_code"),
        sigungu_code=dto.get("sigungu_code"),
        marker_color=dto.get("marker_color") or "P-13",
        marker_icon=dto.get("marker_icon") or "marker",
        urls=dto.get("urls") if isinstance(dto.get("urls"), dict) else {},
        detail=dto.get("detail") if isinstance(dto.get("detail"), dict) else {},
        route=RouteSummary.from_kor_travel_map(dto.get("route")),
        updated_at=dto.get("updated_at") or datetime.now(UTC),
    )


def _category_from_kor_travel_map(dto: dict[str, Any]) -> FeatureCategory:
    """kor_travel_map `CategorySummary` → Pinvi FeatureCategory."""
    return FeatureCategory(
        code=str(dto["code"]),
        label=str(dto.get("label") or dto["code"]),
        parent_code=dto.get("parent_code"),
        depth=int(dto.get("depth", 0)),
        path=[str(p) for p in dto.get("path", [])],
        maki_icon=str(dto.get("maki_icon") or "marker"),
        is_active=bool(dto.get("is_active", True)),
        sort_order=int(dto.get("sort_order", 0)),
    )


def _current_user_uuid(current_user_id: str) -> uuid.UUID:
    try:
        return uuid.UUID(current_user_id)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_INVALID", "message": "토큰 sub 클레임이 잘못되었습니다."},
        ) from exc


def _decimal6(value: float) -> Decimal:
    return Decimal(str(value)).quantize(DECIMAL_6)


def _normalise_title(title: str) -> str:
    normalised = " ".join(title.split())
    if not normalised:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "VALIDATION_ERROR", "message": "title 은 공백만 입력할 수 없습니다."},
        )
    return normalised


def _normalise_categories(categories: list[str]) -> list[str]:
    seen: set[str] = set()
    normalised: list[str] = []
    for raw in categories:
        category = " ".join(raw.split())
        key = category.lower()
        if category and key not in seen:
            normalised.append(category)
            seen.add(key)
    return normalised


def _feature_request_response(row: FeatureSuggestion) -> FeatureRequestResponse:
    return FeatureRequestResponse(
        request_id=row.request_id,
        status=cast(FeatureRequestStatus, row.status),
        type=cast(FeatureRequestType, row.suggestion_type),
        kind=cast(FeatureKind, row.kind),
        title=row.name,
        coord=Coord(lon=float(row.lng), lat=float(row.lat)),
        categories=row.categories,
        note=row.note,
        target_feature_id=row.target_feature_id,
        source=row.source,
        external_ref=ExternalRef.model_validate(row.external_ref) if row.external_ref else None,
        created_at=row.created_at,
        resolved_at=row.resolved_at,
    )


def _dedup_response(
    duplicate: FeatureSuggestion,
    *,
    current_user_id: uuid.UUID,
    body: FeatureRequestCreate,
    name: str,
) -> FeatureRequestResponse:
    """전역 external_ref dedup 응답. **다른 사용자**의 제안이면 그 사용자의 note/name을 노출하지
    않고(PIPA) 현재 사용자 입력값으로 되돌려준다(status/request_id/시각만 기존 제안에서 취함)."""
    if duplicate.requester_user_id == current_user_id:
        return _feature_request_response(duplicate)
    return FeatureRequestResponse(
        request_id=duplicate.request_id,
        status=cast(FeatureRequestStatus, duplicate.status),
        type="new_place",
        kind=cast(FeatureKind, body.kind),
        title=name,
        coord=body.coord,
        categories=_normalise_categories(body.categories),
        note=body.note,
        target_feature_id=None,
        source=body.source,
        external_ref=body.external_ref,
        created_at=duplicate.created_at,
        resolved_at=duplicate.resolved_at,
    )


async def _find_duplicate_feature_suggestion(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
    suggestion_type: str,
    target_feature_id: str | None,
    kind: str,
    name: str,
    lng: Decimal,
    lat: Decimal,
) -> FeatureSuggestion | None:
    row = await db.scalar(
        select(FeatureSuggestion)
        .where(
            FeatureSuggestion.requester_user_id == user_id,
            FeatureSuggestion.status == "pending",
            FeatureSuggestion.suggestion_type == suggestion_type,
            FeatureSuggestion.target_feature_id.is_not_distinct_from(target_feature_id),
            FeatureSuggestion.kind == kind,
            func.lower(FeatureSuggestion.name) == name.lower(),
            FeatureSuggestion.lng == lng,
            FeatureSuggestion.lat == lat,
        )
        .order_by(FeatureSuggestion.created_at.desc())
    )
    return row


async def _enforce_feature_suggestion_rate_limit(
    db: AsyncSession,
    *,
    user_id: uuid.UUID,
) -> None:
    since = datetime.now(UTC) - timedelta(days=1)
    # 거절/중복(rejected/duplicate)은 한도 카운트에서 제외 — 거절 많이 받은 사용자가 정당한
    # 신규 제안을 못 하는 것을 방지(#108 리뷰). pending/approved/added만 남용 신호로 본다.
    submitted = await db.scalar(
        select(func.count(FeatureSuggestion.request_id)).where(
            FeatureSuggestion.requester_user_id == user_id,
            FeatureSuggestion.created_at >= since,
            FeatureSuggestion.status.in_(("pending", "approved", "added")),
        )
    )
    if int(submitted or 0) >= FEATURE_SUGGESTION_DAILY_LIMIT:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={
                "code": "RATE_LIMITED",
                "message": "feature 제안은 사용자당 24시간에 20건까지 등록할 수 있습니다.",
            },
            headers={"Retry-After": "86400"},
        )


async def _clusters_with_items(
    clusters: Coroutine[Any, Any, dict[str, Any]], items: Coroutine[Any, Any, dict[str, Any]]
) -> dict[str, Any]:
    """묶음 조회와 하나씩 받을 조회를 함께 보내 합친다.

    뒤쪽만 실패하면 묶음은 그대로 보이고 `truncated`로 빠진 것이 있다고 알린다. 잘못된 분류(422)는 숨기지 않는다.
    """
    results = await asyncio.gather(clusters, items, return_exceptions=True)
    grouped, singles = results[0], results[1]
    if isinstance(grouped, BaseException):
        raise grouped
    if isinstance(singles, KorTravelMapError) and not isinstance(singles, KorTravelMapBadRequest):
        log.warning("features_in_bounds.unclustered_failed", error=type(singles).__name__)
        return {**grouped, "truncated": True}
    if isinstance(singles, BaseException):
        raise singles
    return {
        **grouped,
        "items": [*grouped.get("items", []), *singles.get("items", [])],
        "truncated": bool(grouped.get("truncated") or singles.get("truncated")),
    }


def _edges(box: BBox) -> tuple[float, float, float, float]:
    return box.lng_min, box.lat_min, box.lng_max, box.lat_max


@dataclass(frozen=True, slots=True)
class _ForestPicks:
    #: 고른 추천 명단에 든 숲·산 장소.
    listed: list[dict[str, Any]] = field(default_factory=list)
    #: "숲"에서 고른 장소. None이면 "숲"을 고르지 않았거나 forest가 답하지 않은 것이다. 그때는 Map에 묻는다.
    woods: list[dict[str, Any]] | None = None
    truncated: bool = False
    #: forest가 답하지 않은 것이 있다.
    missed: bool = False


async def _forest_recommendations(
    forest: DirectPlaces | None,
    box: BBox,
    choices: list[Recommendation] | None,
    selection: FeatureSelection,
) -> _ForestPicks:
    if forest is None or not choices:
        return _ForestPicks()

    async def nothing() -> Found:
        return Found()

    with_lists, with_woods = bool(set(choices) - PROVIDERS.keys()), "forest" in choices
    lists, trees = await asyncio.gather(
        forest.in_bounds(_edges(box), datasets=SEARCH_DATASETS, listed=True)
        if with_lists
        else nothing(),
        forest.in_bounds(_edges(box), datasets=KRFOREST_DATASETS) if with_woods else nothing(),
    )
    return _ForestPicks(
        listed=forest_picks(lists.items if lists else [], choices, selection),
        woods=(
            [x for x in trees.items if selects(selection, x["kind"], x["category"])]
            if with_woods and trees
            else None
        ),
        truncated=any(found is not None and found.truncated for found in (lists, trees)),
        missed=lists is None or trees is None,
    )


async def _forest_group_places(
    forest: DirectPlaces | None, box: BBox, groups: list[ForestGroup] | None
) -> Found | None:
    if not groups:
        return Found()
    return await forest.in_groups(_edges(box), groups) if forest else None


@router.get("/in-bounds", response_model=Envelope[FeaturesInBoundsResponse])
async def features_in_bounds(
    _current_user: CurrentUserId,
    client: KorTravelMapHttpClientDep,
    forest: OptionalDirectPlacesDep,
    bbox: ViewportQuery,
    zoom: Annotated[int, Query(ge=MIN_ZOOM, le=MAX_ZOOM)],
    kinds: Annotated[list[FeatureKind] | None, Query()] = None,
    category_groups: Annotated[
        list[str] | None,
        Query(
            description=(
                "장소(place) 분류 그룹 반복 파라미터(8자리 분류 코드 — 그 하위 분류 전체). "
                "`kinds`와 OR로 합친다. kinds + category_groups는 중복 제거 뒤 16개까지."
            )
        ),
    ] = None,
    exclude_category_groups: Annotated[
        list[str] | None,
        Query(
            description=(
                "결과와 묶음 개수에서 뺄 장소 분류(8자리 코드, 반복). 화면이 낮은 확대에서 숨기는 "
                "역·공항에 쓴다. unclustered_category_groups와 합쳐 8개까지."
            )
        ),
    ] = None,
    unclustered_category_groups: Annotated[
        list[str] | None,
        Query(
            description=(
                "고른 장소 분류 가운데 묶음으로 세지 않고 하나씩 `items`로 받을 분류"
                "(8자리 코드, 반복)."
            )
        ),
    ] = None,
    category: Annotated[
        str | None,
        Query(
            deprecated=True,
            description="없앤 파라미터 — 값을 보내면 422 PARAMETER_REMOVED. `category_groups`를 쓴다.",
        ),
    ] = None,
    recommendations: Annotated[
        list[Recommendation] | None,
        Query(description="추천여행지 원천. 여러 개를 고르면 합집합으로 조회한다.", max_length=8),
    ] = None,
    forest_groups: Annotated[
        list[ForestGroup] | None,
        Query(
            description=(
                "지도 단추 '숲·산'의 묶음(반복). 다른 선택과 OR로 합친다. 이것만 보내면 숲·산 장소만 나온다."
            ),
            max_length=10,
        ),
    ] = None,
    cluster_unit: Annotated[str | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=2000)] = 500,
    include_geometry: Annotated[bool, Query()] = False,
) -> Envelope[FeaturesInBoundsResponse]:
    """viewport 내 feature(`items`) + 서버 클러스터(`clusters`). 클러스터링은 kor_travel_map 책임.

    필터는 kinds와 (place 중 category_groups 분류)의 합집합(OR)이고 둘 다 비면 기본 4 kind다. 주유소 계층은 실효 kind마다
    Map `exclude`로 서버에서 뺀다 — 묶음 개수와 항목 목록이 같은 Map 술어에서 나온다
    (`services/feature_selection.py`, `docs/architecture/explore-map-category-chips.md`).
    공중화장실은 `category_groups`로 그 분류를 고를 때만 나온다.
    `unclustered_category_groups`는 묶음 응답일 때만 따로 조회해 `items`에 더한다.

    장소를 하나씩 보여 주는 확대(줌 14부터)에서는 숲·산 장소를 forest 값으로 바꾸고, forest에만 있는 곳을 더한다(ADR-088).
    여객선 항구도 같은 방식으로 transport 값을 쓴다. `unclustered_category_groups`로 고르면 넓은 화면에서도 하나씩 나온다.
    `forest_groups`는 forest에서만 읽는다. 줌 12까지는 서버가 가까운 곳끼리 묶어 `clusters`에 더한다.
    원천이 답하지 않으면 Map 결과를 그대로 쓰고 `degraded_sources`에 `features`를 넣는다. 넓은 화면의 묶음 수는 Map이 센 것이다.
    """
    if category is not None:
        reject_removed_parameter(
            route="/features/in-bounds",
            parameter="category",
            message="category는 category_groups로 바뀌었습니다.",
        )
    try:
        selection = build_in_bounds_selection(
            ["place"] if recommendations and not kinds and not category_groups else kinds,
            category_groups,
            exclude_category_groups,
        )
        single_groups = unclustered_groups(unclustered_category_groups, exclude_category_groups)
    except FeatureSelectionError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "VALIDATION_ERROR", "message": str(exc), "details": exc.details},
        ) from exc
    if recommendations and (
        cluster_unit or include_geometry or any(k != "place" for k in kinds or ())
    ):
        raise HTTPException(
            status_code=422, detail="추천여행지는 장소와 자동 지도 집계만 지원합니다."
        )
    if include_geometry and zoom < 14:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "code": "VALIDATION_ERROR",
                "message": "경로·영역은 줌 14 이상에서 조회합니다.",
            },
        )
    only_woods = bool(forest_groups) and not (kinds or category_groups or recommendations)
    bbox_obj = parse_bbox(bbox)
    if include_geometry and (
        bbox_obj.lng_max - bbox_obj.lng_min > GEOMETRY_MAX_SPAN_DEG
        or bbox_obj.lat_max - bbox_obj.lat_min > GEOMETRY_MAX_SPAN_DEG
    ):
        # zoom은 호출자가 고르는 값이라 줌 검사만으로는 전국 도형 요청을 막지 못한다.
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "code": "VALIDATION_ERROR",
                "message": (
                    f"경로·영역은 가로·세로 {GEOMETRY_MAX_SPAN_DEG}° 이하 범위에서 조회합니다."
                ),
            },
        )
    # 도형 건수는 잘라서 묶는다(기본 limit 500을 거절하지 않는다).
    # 넘친 건은 Map의 truncated로 드러난다. 응답을 거르지 않으므로 여유분을 더 청하지 않는다.
    max_items = min(limit, GEOMETRY_MAX_ITEMS) if include_geometry else limit
    with _map_kor_travel_map_errors(forward_details=True):
        providers = [PROVIDERS[k] for k in recommendations or () if k in PROVIDERS]
        # Map과 함께 묻는다. 기다리는 시간은 `in_groups`가 자르므로 Map이 실패해도 곧 끝난다.
        asked_woods = asyncio.create_task(_forest_group_places(forest, bbox_obj, forest_groups))
        (official, more_official), picks = await asyncio.gather(
            official_places(client, bbox_obj, recommendations, selection),
            _forest_recommendations(forest, bbox_obj, recommendations, selection),
        )
        around = Found()
        if picks.listed:
            kept, added = merge_items(official, picks.listed)
            official = [*added, *kept]
        if picks.woods is not None:
            providers.remove(PROVIDERS["forest"])
        # 줌 12부터 개별 항목을 받아 화면에서만 가까운 점을 묶는다.
        as_items = official or (12 <= zoom < _ITEMS_ZOOM and cluster_unit is None)
        map_zoom = _ITEMS_ZOOM if as_items else zoom

        async def fetch(
            part: FeatureSelection, *, part_zoom: int, unit: str | None
        ) -> dict[str, Any]:
            return await client.features_in_bounds(
                min_lon=bbox_obj.lng_min,
                min_lat=bbox_obj.lat_min,
                max_lon=bbox_obj.lng_max,
                max_lat=bbox_obj.lat_max,
                match=list(part.match),
                exclude=list(part.exclude),
                providers=providers,
                zoom=part_zoom,
                cluster_unit=unit,
                max_items=max_items,
                include_geometry=include_geometry,
            )

        async def from_forest() -> Found | None:
            """화면 안에서 원천이 바로 준 장소. 묶어서 보여 주는 화면에는 더하지 않는다. 추천은 따로 읽었다."""
            if (
                forest is None
                or recommendations
                or cluster_unit is not None
                or map_zoom < _ITEMS_ZOOM
                or "place" not in selection.effective_kinds
            ):
                return Found()
            return await forest.in_bounds(
                _edges(bbox_obj),
                datasets=map_datasets(
                    restrooms=selects(selection, "place", RESTROOM_CATEGORY),
                ),
            )

        async def ports_alone() -> Found | None:
            """묶음 응답에서 하나씩 보여 주는 항구."""
            if forest is None or recommendations:
                return Found()
            return await forest.in_bounds(_edges(bbox_obj), datasets=(FERRY_PORTS_DATASET,))

        # 공식 목록만 고른 경우 빈 provider로 전체 지도를 요청하면 안 된다.
        data: dict[str, Any] = {}
        single: FeatureSelection | None = None
        ours: list[dict[str, Any]] = picks.woods or []
        missed = picks.missed
        if not only_woods and (providers or not recommendations):
            clustered: FeatureSelection | None = selection
            if cluster_unit is not None or map_zoom < _ITEMS_ZOOM:
                clustered, single = split_unclustered(selection, single_groups)
            if single is None:
                data, found = await asyncio.gather(
                    fetch(selection, part_zoom=map_zoom, unit=cluster_unit), from_forest()
                )
                missed = missed or found is None or found.missed
                around = found or around
                ours += [x for x in around.items if selects(selection, x["kind"], x["category"])]
            else:
                if clustered is None:
                    data = await fetch(single, part_zoom=_ITEMS_ZOOM, unit=None)
                else:
                    data = await _clusters_with_items(
                        fetch(clustered, part_zoom=map_zoom, unit=cluster_unit),
                        fetch(single, part_zoom=_ITEMS_ZOOM, unit=None),
                    )
                found = await ports_alone()
                missed = missed or found is None
                ours = [
                    x
                    for x in (found.items if found else [])
                    if selects(single, x["kind"], x["category"])
                ]
        if official:
            # 공개 목록과 원천 양쪽에 속한 장소도 한 번만 센다. 기존 마커 스타일은 보존한다.
            merged = {item["feature_id"]: item for item in official}
            merged.update(
                {
                    item["feature_id"]: item
                    for item in data.get("items", [])
                    if isinstance(item, dict)
                }
            )
            data["items"] = list(merged.values())
        grouped = await asked_woods
        missed = missed or grouped is None or grouped.missed
        woods = grouped.items if grouped else []
        wood_clusters: list[dict[str, Any]] = []
        if zoom < WOODS_ITEMS_ZOOM:
            woods, wood_clusters = cluster_woods(woods, zoom)
        ours = [*picks.listed, *ours, *woods]
        if ours:
            theirs = [item for item in data.get("items", []) if isinstance(item, dict)]
            kept, added = merge_items(theirs, ours)
            data["items"] = [*added, *kept]
        if forest is not None:
            data["items"] = [
                item
                for item in data.get("items", [])
                if isinstance(item, dict) and not forest.hides(item.get("feature_id"))
            ]
    twins = {item["feature_id"]: item[TWINS] for item in ours}
    same_places = {key for numbers in twins.values() for key in numbers}
    groups = {x["feature_id"]: x[WOODS_GROUP] for x in (grouped.items if grouped else [])}
    labels = await get_category_labels(client)
    items = [
        _summary_from_kor_travel_map(x, labels)
        for x in data.get("items", [])
        if isinstance(x, dict)
    ]
    clusters = []
    for cluster in data.get("clusters", []):
        if not isinstance(cluster, dict):
            continue
        singleton = cluster.get("singleton")
        if cluster.get("feature_count") == 1 and isinstance(singleton, dict):
            number = singleton.get("feature_id")
            if number in same_places or (forest is not None and forest.hides(number)):
                continue
            items.append(_summary_from_kor_travel_map(singleton, labels))
        else:
            clusters.append(_cluster_from_kor_travel_map(cluster))
    clusters += map(_cluster_from_kor_travel_map, wood_clusters)
    trimmed = len(items) > max_items
    woods_cut = grouped is not None and grouped.truncated
    if trimmed and groups:
        # 숲·산이 함께 고른 다른 분류를 밀어내지 않게 반씩 나눈다. 한쪽이 적으면 남는 자리는 다른 쪽이 쓴다.
        ranked = [x for x in items if x.feature_id in groups]
        others = [x for x in items if x.feature_id not in groups]
        room = max(max_items // 2, max_items - len(others))
        woods_cut = woods_cut or len(ranked) > room
        ranked = ranked[:room]
        items = [*others[: max_items - len(ranked)], *ranked]
    if trimmed and not official and not ours and single is None:
        # Map은 `max_items`를 넘겨 주지 않는다 — 넘겼다면 계약 위반이라 남기고 자른다(거르기가 아니라 상한 방어).
        log.warning(
            "features_in_bounds.trimmed_over_max_items",
            received=len(items),
            max_items=max_items,
        )
    items = items[:max_items]
    for item in items:
        item.same_feature_ids = twins.get(item.feature_id, [])
        item.forest_group = groups.get(item.feature_id)
    return Envelope.of(
        FeaturesInBoundsResponse(
            items=items,
            clusters=clusters,
            cluster_unit=data.get("cluster_unit"),
            truncated=any(
                (
                    data.get("truncated"),
                    trimmed,
                    more_official,
                    picks.truncated,
                    around.truncated,
                    woods_cut,
                )
            ),
            forest_truncated=woods_cut,
            degraded_sources=["features"] if missed else [],
            zoom=zoom,
            bbox=bbox_obj,
        )
    )


async def _forest_nearby(
    forest: DirectPlaces | None,
    lon: float,
    lat: float,
    radius_m: int,
    kinds: list[str],
    category: str | None,
) -> list[dict[str, Any]]:
    """둘레에서 원천이 바로 준 장소와 거리. 읽지 못하면 Map 결과만 보인다."""
    if forest is None or "place" not in kinds:
        return []
    high = radius_m / 111_000
    wide = high / max(0.1, math.cos(math.radians(lat)))
    found = await forest.in_bounds(
        (lon - wide, lat - high, lon + wide, lat + high),
        datasets=map_datasets(restrooms=is_restroom(category)),
    )
    near = [
        {**item, "distance_m": haversine_m(lon, lat, item["lon"], item["lat"])}
        for item in (found.items if found else [])
        if category is None or item["category"] == category
    ]
    return [item for item in near if item["distance_m"] <= radius_m]


@router.get("/nearby", response_model=Envelope[list[FeatureSummary]])
async def features_nearby(
    _current_user: CurrentUserId,
    unobserved: UnobservedFuelStationsDep,
    # 사용자 자신의 위치를 필수로 받는 경로다 — 동의 없이 좌표를 받지 않는다(T-327).
    _location_consent: Annotated[None, Depends(require_location_consent())],
    client: KorTravelMapHttpClientDep,
    forest: OptionalDirectPlacesDep,
    request: Request,
    lon: Annotated[float, Query(ge=LNG_MIN, le=LNG_MAX)],
    lat: Annotated[float, Query(ge=LAT_MIN, le=LAT_MAX)],
    radius_m: Annotated[int, Query(ge=10, le=50000)],
    kinds: Annotated[list[FeatureKind] | None, Query()] = None,
    category: Annotated[str | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> Envelope[list[FeatureSummary]]:
    """반경 검색 (distance_m 포함). 사용자 자신의 위치이므로 확인자료로 남긴다."""
    # 미들웨어는 핸들러가 선언한 좌표만 기록한다(T-330). 선언하지 않으면 이 경로의 법정 기록이
    # 조용히 사라지므로, `test_location_audit_middleware.py`가 경로별로 이를 붙잡는다.
    # "내 주변"이라는 endpoint의 의미상 좌표는 언제나 사용자 자신의 위치다 — 출처를 파라미터로
    # 받지 않고 `device`로 고정한다(그래서 위 dependency가 동의를 요구한다).
    declare_location_audit(request, lat=_decimal6(lat), lng=_decimal6(lon), source="device")
    with _map_kor_travel_map_errors():
        wanted = [str(k) for k in (kinds or _DEFAULT_NEARBY_KINDS)]
        data, ours = await asyncio.gather(
            client.features_nearby(
                lon=lon,
                lat=lat,
                radius_m=radius_m,
                kinds=wanted,
                category=category,
                page_size=overfetch_limit(limit, ceiling=MAP_NEARBY_MAX_PAGE_SIZE),
            ),
            _forest_nearby(forest, lon, lat, radius_m, wanted, category),
        )
    kept, added = merge_items([x for x in data.get("items", []) if isinstance(x, dict)], ours)
    found = [*kept, *added]
    if not is_restroom(category):
        # 여유분보다 화장실이 많은 곳에서는 `limit`보다 적게 줄 수 있다.
        found = without_restrooms(found)
    if forest is not None:
        found = [item for item in found if not forest.hides(item.get("feature_id"))]
    if ours:
        found.sort(key=lambda item: item.get("distance_m") or 0.0)
    labels = await get_category_labels(client)
    items = without_transport_layer_features(
        [_summary_from_kor_travel_map(x, labels) for x in found],
        requested_category=category,
    )
    # 주유소 분류를 골라 물은 때만 주유소가 남는다 — 지도 레이어와 같은 곳을 뺀다.
    hidden = await unobserved.places(
        client, [PlaceCandidate(item.feature_id, item.name, item.category) for item in items]
    )
    return Envelope.of([item for item in items if item.feature_id not in hidden][:limit])


# NOTE: `/features/search`(feature-only)는 통합 `GET /search`(source-tagged, ADR-054)로 대체됐다.
# feature 텍스트 검색은 이제 `app/api/v1/search.py`의 unified_search가 feature source로 포함한다.


@router.get("/requests/{request_id}", response_model=Envelope[FeatureRequestResponse])
async def get_feature_request(
    request_id: uuid.UUID,
    current_user_id: CurrentUserId,
    db: DbSession,
) -> Envelope[FeatureRequestResponse]:
    """사용자 본인이 등록한 feature 제안 큐 1건을 조회한다."""
    user_id = _current_user_uuid(current_user_id)
    row = await db.scalar(
        select(FeatureSuggestion).where(
            FeatureSuggestion.request_id == request_id,
            FeatureSuggestion.requester_user_id == user_id,
        )
    )
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "RESOURCE_NOT_FOUND", "message": "Feature request not found."},
        )
    return Envelope.of(_feature_request_response(row))


@router.get("/categories", response_model=Envelope[list[FeatureCategory]])
async def list_feature_categories(
    _current_user: CurrentUserId,
    client: KorTravelMapHttpClientDep,
    active_only: Annotated[bool, Query()] = True,
) -> Envelope[list[FeatureCategory]]:
    """kor_travel_map 카테고리 카탈로그 (마커 범례 / 필터 칩). 저빈도 → 클라이언트 긴 TTL 캐시 권장.

    **`active_only`는 Pinvi가 직접 적용한다 — upstream에 전달하지 않는다.**

    Map `/v1/categories`가 선언하는 query는 `include_counts` 하나뿐이고, FastAPI는 선언하지
    않은 query를 422가 아니라 조용히 버린다. 그래서 예전처럼 `?active_only=`를 상류로 넘기면
    "필터가 걸린 척하는" 전량 200이 돌아온다(런타임 신호 0). 확인해 보니 **삭제 전의 upstream
    `active_only`도 목록을 거른 적이 없다** — 그 스위치는 `db_feature_count`/`db_active`의
    집계 기준만 바꿨고 item 목록은 늘 정적 카탈로그 전량이었다(Map `routers/categories.py`
    `_STATIC_CATEGORIES`; 삭제 사유는 T-VN-04 F-1 "비공개 분포가 공개 표면에 노출"). 즉 이
    파라미터는 위임으로는 한 번도 동작한 적이 없다.

    파라미터를 **삭제하지 않고 로컬 필터로 구현한** 이유: 이건 Pinvi 공개 계약이고
    (`packages/api-client` `feature.categories({activeOnly})`, `docs/api/features.md` §2.6.1),
    그 의미는 Map이 항목마다 주는 `is_active`(스냅샷상 required bool)로 **로컬에서 정확히**
    표현된다. 없는 필터를 받아들이는 척하느니 실제로 적용한다.

    오늘 카탈로그 145건은 전부 `is_active=true`라 응답은 전량과 같다 — 이 필터는 Map이 항목을
    비활성화하는 순간부터 의미를 갖고, 그때 프런트가 "그런 카테고리 없음" 대신 조용히 잘못된
    칩을 그리지 않게 한다.
    """
    with _map_kor_travel_map_errors():
        data = await client.categories()
    items = [_category_from_kor_travel_map(c) for c in data.get("items", []) if isinstance(c, dict)]
    if active_only:
        items = [item for item in items if item.is_active]
    return Envelope.of(items)


@router.get("/{feature_id}", response_model=Envelope[FeatureDetail])
async def get_feature(
    feature_id: Annotated[str, Path(min_length=1, max_length=200)],
    _current_user: CurrentUserId,
    client: KorTravelMapHttpClientDep,
    forest: OptionalDirectPlacesDep,
) -> Envelope[FeatureDetail]:
    """feature 1건 상세."""
    with _map_kor_travel_map_errors():
        dto = await read_feature(client, forest, feature_id)
    if dto is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "RESOURCE_NOT_FOUND", "message": "Feature not found."},
        )
    return Envelope.of(_detail_from_kor_travel_map(dto, await get_category_labels(client)))


def _parse_providers(raw: str | None) -> list[ExternalRefProvider]:
    """`?providers=kakao,naver` → 순서 보존 + 중복 제거된 provider 목록."""
    if not raw:
        return []
    out: list[ExternalRefProvider] = []
    for token in raw.split(","):
        name = token.strip().lower()
        if name in ("kakao", "naver") and name not in out:
            out.append(cast(ExternalRefProvider, name))
    return out


async def _enrich_place_card(
    card: PlaceDetailCard,
    *,
    kakao_local: KakaoLocalClient | None,
    naver_local: NaverLocalClient | None,
    providers: list[ExternalRefProvider],
) -> None:
    """옵트인 외부 enrichment(display-only). provider당 실패는 degrade로 표시하고 카드는 내부 값 유지.

    좌표는 feature 자신의 공개 좌표(사용자 위치 아님)이므로 위치 감사 대상이 아니다.
    """
    lon = card.coord.lon if card.coord else None
    lat = card.coord.lat if card.coord else None

    async def load(provider: ExternalRefProvider) -> None:
        try:
            if provider == "kakao":
                if kakao_local is None:
                    card.degraded_providers.append(provider)
                    return
                data = await kakao_local.search_keyword(query=card.name, size=5, x=lon, y=lat)
                documents = data.get("documents")
            else:
                if naver_local is None:
                    card.degraded_providers.append(provider)
                    return
                data = await naver_local.search_local(query=card.name, display=5)
                documents = data.get("items")
            if documents is None:
                documents = []
            if not isinstance(documents, list):
                raise ValueError("invalid optional provider collection")
            enrichment = best_match_enrichment(
                provider,
                feature_name=card.name,
                feature_coord=card.coord,
                documents=[row for row in documents if isinstance(row, dict)],
            )
        except Exception as exc:
            # 선택 정보의 호출·JSON/collection·매칭 실패는 정본 카드를 버리지 않는다.
            # CancelledError는 BaseException이므로 전체 예산·호출자 취소를 그대로 전파한다.
            card.degraded_providers.append(provider)
            log.warning(
                "feature_detail_card.enrichment_failed",
                provider=provider,
                failure_type=type(exc).__name__,
            )
            return
        card.enrichment.append(enrichment)

    try:
        # TaskGroup은 예산·호출자 취소 때 형제를 취소하고 비동기 정리까지 회수한다.
        # provider의 일반 예외는 load 안에서 저하로 격리하므로 sibling을 버리지 않는다.
        async with asyncio.TaskGroup() as group:
            for provider in providers:
                group.create_task(load(provider))
    finally:
        order = {provider: index for index, provider in enumerate(providers)}
        card.enrichment.sort(key=lambda row: order[row.provider])


_CONTAINING_AREA_KINDS: tuple[str, ...] = ("national_park", "protected_area", "hazard_zone")
# Map은 feature **대표점 한 점**으로 판정한다 — route·area의 대표점은 무게중심이라 "선·면이 공원 안"을
# 뜻하지 않는다(공원을 두르는 둘레길의 무게중심은 공원 안). 점 feature 카드에만 붙인다.
_CONTAINING_CARD_KINDS: frozenset[str] = frozenset({"place", "event"})
# 선택 정보의 자기 예산(초) — 카드 전체 예산(2.5초)을 다 써서 뒤의 카카오·네이버 보강이 굶지 않게 한다.
_CONTAINING_AREAS_BUDGET_SECONDS = 0.8


async def _containing_area_rows(
    card: FeatureDetailCard,
    client: KorTravelMapClient,
    forest: DirectPlaces | None,
    feature_id: str,
) -> list[dict[str, Any]]:
    async def from_map() -> list[dict[str, Any]] | KorTravelMapError:
        try:
            return await client.get_feature_containing_areas(
                feature_id, area_kinds=_CONTAINING_AREA_KINDS
            )
        except KorTravelMapError as exc:
            return exc

    async def from_forest() -> list[dict[str, Any]] | None:
        if forest is None or card.coord is None:
            return None
        try:
            # forest가 느려도 Map이 준 구역은 보여야 한다.
            async with asyncio.timeout(_CONTAINING_AREAS_BUDGET_SECONDS * 0.75):
                return await forest.areas_containing(
                    latitude=card.coord.lat, longitude=card.coord.lon
                )
        except TimeoutError:
            return None

    map_rows, forest_rows = await asyncio.gather(from_map(), from_forest())
    if isinstance(map_rows, KorTravelMapError):
        # Map이 모르는 장소는 forest의 답이 전부다. Map이 멈춘 것이면 forest가 찾은 구역만 보인다.
        if forest_rows or (
            forest_rows is not None and isinstance(map_rows, KorTravelMapFeatureNotFound)
        ):
            return forest_rows or []
        raise map_rows
    return merge_areas(map_rows, forest_rows or [])


async def _attach_containing_areas(
    card: FeatureDetailCard,
    client: KorTravelMapClient,
    feature_id: str,
    labels: CategoryLabels = EMPTY_CATEGORY_LABELS,
    forest: DirectPlaces | None = None,
) -> None:
    """카드에 "이 장소를 덮는 구역"을 붙인다. 선택 정보라 실패는 저하(`containing_areas`)로만 남긴다.

    플래그(`pinvi_map_containing_areas_enabled`)가 꺼져 있으면 Map을 부르지 않는다 — Map 국립공원
    경계 재적재 전에는 3 km 버퍼 면이 답이라 틀린 "○○국립공원 안"을 보여 주게 된다.
    국립공원과 보호지역은 forest에도 좌표로 묻는다(ADR-088). 한쪽이 답하지 않아도 다른 쪽이 준 구역은 보인다.
    예산·호출자 취소(CancelledError/TimeoutError)는 그대로 전파해 상위 부분 카드 처리를 탄다.
    """
    if not settings.pinvi_map_containing_areas_enabled or card.kind not in _CONTAINING_CARD_KINDS:
        return
    try:
        # 이 timeout이 만료되면 여기서 TimeoutError — 바깥(카드 전체) 예산 만료는 취소로 와서 위로 전파된다.
        async with asyncio.timeout(_CONTAINING_AREAS_BUDGET_SECONDS):
            rows = await _containing_area_rows(card, client, forest, feature_id)
        areas: list[ContainingArea] = []
        for row in rows:
            try:
                category = row.get("category")
                areas.append(
                    ContainingArea.model_validate(
                        {
                            "feature_id": row.get("feature_id"),
                            "name": row.get("name"),
                            "area_kind": row.get("area_kind"),
                            "category_label": labels.label(
                                category if isinstance(category, str) else None
                            ),
                        }
                    )
                )
            except ValidationError:
                # 계약 밖 행 하나가 카드 전체를 저하시키지 않는다 — 그 행만 버린다.
                continue
    except (KorTravelMapError, TimeoutError) as exc:
        card.degraded_providers.append("containing_areas")
        log.warning("feature_detail_card.containing_areas_failed", failure_type=type(exc).__name__)
        return
    card.containing_areas = areas


def _attach_place_info(card: FeatureDetailCard, dto: dict[str, Any], same: SamePlaces) -> None:
    """Map과 forest가 붙여 준 다른 기관의 자료. 같은 곳의 다른 Map 장소에 붙은 것도 함께 보인다."""
    info = build_place_info(
        [dto, *same.features],
        place=same.place,
        supplements=same.supplements,
        today=datetime.now(KST).date(),
    )
    card.picks = info.picks
    card.info_sections = info.sections
    card.article = info.article
    card.heritage_zones_available = info.has_heritage_zones
    card.park_id = info.park_id
    if same.supplements_missed:
        card.degraded_providers.append("place_info")


@router.get("/{feature_id}/detail-card", response_model=Envelope[FeatureDetailCard])
async def get_feature_detail_card(
    feature_id: Annotated[str, Path(min_length=1, max_length=200)],
    _current_user: CurrentUserId,
    client: KorTravelMapHttpClientDep,
    kakao_local: KakaoLocalClientDep,
    naver_local: NaverLocalClientDep,
    transport_exports: OptionalKorTravelTransportClientDep,
    forest: OptionalDirectPlacesDep,
    unobserved: UnobservedFuelStationsDep,
    landslides: OptionalLandslideNoticesDep,
    safety: OptionalPlaceSafetyDep,
    providers: Annotated[str | None, Query()] = None,
) -> Envelope[FeatureDetailCard]:
    """단일 대기 예산으로 정본 상세를 읽고 늦은 선택 정보는 부분 카드로 표시한다.

    공항·지하철역 카드는 `transport_ref`와 함께 원천 직결 상세를 부를 수 있는지(`airport_insights_available`·
    `station_timetable_available`, ADR-086)를 싣는다. 이 경로는 transport를 부르지 않는다 — 웹이 그 칸을 열 때 부른다.
    """
    requested = _parse_providers(providers)
    started = time.perf_counter()
    durations: dict[str, float] = {}
    dto: dict[str, Any] | None = None
    card: FeatureDetailCard | None = None
    stage = "map_detail"
    exceeded = False
    outcome = "failed"
    try:
        with _map_kor_travel_map_errors():
            try:
                async with asyncio.timeout(_DETAIL_CARD_BUDGET_SECONDS):
                    with _detail_card_stage(durations, stage):
                        dto, same = await read_feature_with_same_places(
                            client,
                            forest,
                            feature_id,
                            details=safety.details if safety else None,
                        )
                    if dto is None:
                        raise HTTPException(
                            status_code=status.HTTP_404_NOT_FOUND,
                            detail={"code": "RESOURCE_NOT_FOUND", "message": "Feature not found."},
                        )
                    stage = "category_wait"
                    with _detail_card_stage(durations, stage):
                        labels = await get_category_labels(client)
                    card = build_detail_card(dto, labels)
                    if isinstance(card, PlaceDetailCard):
                        attach_same_places(card, same.features, labels)
                    if same.missed:
                        card.degraded_providers.append("same_places")
                    # 미지 코드와 카탈로그 자체를 못 받은 경우는 구분한다.
                    if not labels.by_code and isinstance(dto.get("category"), str):
                        category = dto["category"]
                        if len(category) == 8 and category.isascii() and category.isdigit():
                            card.degraded_providers.append("category_labels")
                    stage = "containing_areas"
                    with _detail_card_stage(durations, stage):
                        await _attach_containing_areas(card, client, feature_id, labels, forest)
                    stage = "enrichment"
                    with _detail_card_stage(durations, stage):
                        if requested and isinstance(card, PlaceDetailCard) and card.name:
                            await _enrich_place_card(
                                card,
                                kakao_local=kakao_local,
                                naver_local=naver_local,
                                providers=requested,
                            )
            except TimeoutError:
                exceeded = True
                if dto is None:
                    raise KorTravelMapUnavailable("detail-card request budget exceeded") from None
                if card is None:
                    card = build_detail_card(dto, EMPTY_CATEGORY_LABELS)
                    card.degraded_providers.append("category_labels")
                # 카드 예산이 구역 단계에서 끝났으면 "구역 없음"이 아니라 "구하지 못함"이다.
                if (
                    stage == "containing_areas"
                    and settings.pinvi_map_containing_areas_enabled
                    and "containing_areas" not in card.degraded_providers
                ):
                    card.degraded_providers.append("containing_areas")
                # 이미 받은 보강값은 보존하고 아직 끝나지 않은 요청만 저하로 표시한다.
                if isinstance(card, PlaceDetailCard) and card.name:
                    completed = {row.provider for row in card.enrichment} | set(
                        card.degraded_providers
                    )
                    card.degraded_providers.extend(p for p in requested if p not in completed)
        assert card is not None
        card.landslide_notice_available = landslides is not None and is_target(dto)
        card.safety_available = safety is not None and is_safety_target(dto, same.place)
        _attach_place_info(card, dto, same)
        if isinstance(card, PlaceDetailCard):
            ref = card.transport_ref
            card.operation_unconfirmed = isinstance(
                ref, FuelStationTransportRef
            ) and unobserved.current().contains(
                feature_id=ref.state_feature_id, natural_key=ref.natural_key
            )
        apply_transport_availability(
            card,
            exports_enabled=transport_exports is not None,
            state_enabled=settings.pinvi_kor_travel_map_transport_enabled,
        )
        # 완료 순서가 달라도 category 신호는 앞에 두고 provider 저하는 요청 순서로 고정한다.
        order: dict[str, int] = {provider: index for index, provider in enumerate(requested)}
        card.degraded_providers.sort(key=lambda name: order.get(name, -1))
        outcome = "degraded" if card.degraded_providers else "complete"
        return Envelope.of(card)
    finally:
        log.info(
            "feature_detail_card.completed",
            outcome=outcome,
            budget_exceeded=exceeded,
            deadline_stage=stage,
            total_ms=round((time.perf_counter() - started) * 1000, 3),
            stage_ms=durations,
        )


@router.get(
    "/{feature_id}/landslide-notice",
    response_model=Envelope[LandslideNoticeResponse],
    responses={404: {"description": "기능이 꺼져 있거나 없는 장소"}},
)
async def get_landslide_notice(
    feature_id: Annotated[str, Path(min_length=1, max_length=200)],
    _current_user: CurrentUserId,
    client: KorTravelMapHttpClientDep,
    forest: OptionalDirectPlacesDep,
    landslides: OptionalLandslideNoticesDep,
) -> Envelope[LandslideNoticeResponse]:
    """장소의 시군구에 발효 중인 산사태 예보. 상세 카드의 `landslide_notice_available`이 true일 때만 부른다.

    예보는 서버가 따로 읽어 둔 것이다. 발효 중인 것이 전국에 하나도 없으면 장소도 지역도 묻지 않는다.
    장소의 시군구를 정하지 못하면 오류가 아니라 `unknown`이다.
    """
    if landslides is None or forest is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "LANDSLIDE_NOTICE_DISABLED",
                "message": "산사태 안내가 꺼져 있습니다.",
            },
        )
    if (answer := landslides.nothing_in_effect()) is not None:
        return Envelope.of(answer)
    found = await forest.lookup([feature_id])
    if (place := found.places.get(feature_id)) is not None:
        point = _point(place.longitude, place.latitude)
        # 길의 선은 forest에만 있다.
        woods = place if isinstance(place, ForestPlace) else None
        return Envelope.of(
            await landslides.near(
                Place(
                    key=f"{place.place_id}:{woods.revision if woods else point}",
                    point=point,
                    is_route=place.kind == "route",
                    forest=woods,
                )
            )
        )
    dto, unsure = None, feature_id in found.unsure
    try:
        dto = await client.get_feature(feature_id)
    except KorTravelMapFeatureNotFound:
        pass
    except KorTravelMapError:
        unsure = True
    if dto is None and unsure:
        return Envelope.of(await landslides.near(Place(key=feature_id, point=None)))
    if dto is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "RESOURCE_NOT_FOUND", "message": "Feature not found."},
        )
    point = _point(dto.get("lon"), dto.get("lat"))
    return Envelope.of(
        await landslides.near(
            Place(key=f"{feature_id}:{point}", point=point, is_route=dto.get("kind") == "route")
        )
    )


@router.get(
    "/{feature_id}/safety",
    response_model=Envelope[FeatureSafety],
    responses={503: {"description": "통제 자료를 지금 읽을 수 없음"}},
)
async def get_feature_safety(
    feature_id: Annotated[str, Path(min_length=1, max_length=200)],
    _current_user: CurrentUserId,
    client: KorTravelMapHttpClientDep,
    forest: OptionalDirectPlacesDep,
    safety: OptionalPlaceSafetyDep,
) -> Envelope[FeatureSafety]:
    """출발 전에 확인할 것 — 탐방로 통제 공지와 산불위험예보. 상세 카드의 `safety_available`이 true일 때만 부른다.

    빈 목록은 붙은 자료가 없다는 뜻이지 안전하다는 뜻이 아니다. 통제 자료를 읽지 못하면 빈 목록 대신 503이다.
    """
    if safety is None:
        return Envelope.of(FeatureSafety(sections=[]))
    with _map_kor_travel_map_errors():
        found = await forest.lookup([feature_id]) if forest else NOTHING
        place = found.places.get(feature_id)
        if place is not None:
            point = _point(place.longitude, place.latitude)
        else:
            if feature_id in found.unsure:
                raise KorTravelMapUnavailable("어느 원천의 장소인지 확인하지 못했습니다.")
            dto = await client.get_feature(feature_id)
            if dto is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail={"code": "RESOURCE_NOT_FOUND", "message": "Feature not found."},
                )
            point = _point(dto.get("lon"), dto.get("lat"))
    try:
        async with asyncio.timeout(_SAFETY_BUDGET_SECONDS):
            found_safety = await safety.sections(place=place, point=point)
    except (KorTravelForestUnavailable, TimeoutError) as exc:
        log.warning("feature_safety.failed", code=getattr(exc, "code", "UPSTREAM_TIMEOUT"))
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "SAFETY_UNAVAILABLE",
                "message": "출발 전 확인할 정보를 읽지 못했습니다.",
            },
        ) from exc
    return Envelope.of(found_safety)


@router.get("/{feature_id}/heritage-zones", response_model=Envelope[HeritageZones])
async def get_feature_heritage_zones(
    feature_id: Annotated[str, Path(min_length=1, max_length=200)],
    _current_user: CurrentUserId,
    client: KorTravelMapHttpClientDep,
) -> Envelope[HeritageZones]:
    """국가유산 지정·보호구역의 선. 참고용이며 법적 효력이 없다."""
    with _map_kor_travel_map_errors():
        rows = await client.get_feature_boundaries(feature_id)
    return Envelope.of(heritage_zones(rows))


def _point(lon: float | None, lat: float | None) -> tuple[float, float] | None:
    return (lon, lat) if lon is not None and lat is not None else None


@router.get("/{feature_id}/weather", response_model=Envelope[FeatureWeatherCard])
async def get_feature_weather(
    feature_id: Annotated[str, Path(min_length=1, max_length=200)],
    _current_user: CurrentUserId,
    db: DbSession,
    weather_client: OptionalKorTravelWeatherDetailClientDep,
    safety: OptionalPlaceSafetyDep,
    lat: Annotated[float | None, Query(ge=-90, le=90)] = None,
    lon: Annotated[float | None, Query(ge=-180, le=180)] = None,
    asof: Annotated[
        datetime | None,
        Query(description="기준 시각. offset이 없으면 한국 시각(Asia/Seoul)으로 읽는다."),
    ] = None,
) -> Envelope[FeatureWeatherCard]:
    """이미 표시 중인 장소 좌표를 사용한다. ID는 응답 상관키로만 사용한다."""
    if weather_client is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "WEATHER_SERVICE_UNAVAILABLE",
                "message": "날씨 서비스가 일시적으로 사용 불가합니다.",
            },
        )
    normalized_asof = normalize_asof_query(asof)
    if lon is None or lat is None:
        return Envelope.of(FeatureWeatherCard(feature_id=feature_id, asof=normalized_asof))
    card = await build_feature_weather_card(
        db,
        feature_id=feature_id,
        lat=lat,
        lon=lon,
        asof=normalized_asof,
        weather_client=weather_client,
        alerts=safety.alerts if safety else None,
    )
    return Envelope.of(card)


@router.post(
    "/requests",
    response_model=Envelope[FeatureRequestResponse],
    status_code=status.HTTP_201_CREATED,
)
async def request_feature(
    body: FeatureRequestCreate,
    current_user_id: CurrentUserId,
    db: DbSession,
    request: Request,
) -> Envelope[FeatureRequestResponse]:
    """사용자가 feature 제안을 Pinvi 소유 큐에 등록한다. kor-travel-map 직접 호출은 하지 않는다."""
    user_id = _current_user_uuid(current_user_id)
    name = _normalise_title(body.title)
    lng = _decimal6(body.coord.lon)
    lat = _decimal6(body.coord.lat)
    # 지도에서 고른 POI 위치가 기본이다. 클라이언트가 자기 현재 위치로 제안하는 경우에만
    # `coord_source="device"`를 선언하고, 그때는 동의를 요구한다.
    if body.coord_source == "device":
        await assert_location_consent(db, user_id=user_id)
    declare_location_audit(request, lat=lat, lng=lng, source=body.coord_source)
    categories = _normalise_categories(body.categories)

    external_ref = body.external_ref.model_dump() if body.external_ref is not None else None

    # dedup: external_ref가 있으면 (provider, external_id) 전역 dedup(ADR-054), 없으면 기존 per-user dedup.
    if body.external_ref is not None:
        duplicate = await find_active_suggestion_by_external_ref(
            db,
            provider=body.external_ref.provider,
            external_id=body.external_ref.external_id,
        )
        if duplicate is not None:
            return Envelope.of(
                _dedup_response(duplicate, current_user_id=user_id, body=body, name=name)
            )
    else:
        duplicate = await _find_duplicate_feature_suggestion(
            db,
            user_id=user_id,
            suggestion_type=body.type,
            target_feature_id=body.target_feature_id,
            kind=body.kind,
            name=name,
            lng=lng,
            lat=lat,
        )
        if duplicate is not None:
            return Envelope.of(_feature_request_response(duplicate))

    await _enforce_feature_suggestion_rate_limit(db, user_id=user_id)
    row = FeatureSuggestion(
        requester_user_id=user_id,
        suggestion_type=body.type,
        target_feature_id=body.target_feature_id,
        kind=body.kind,
        name=name,
        lng=lng,
        lat=lat,
        categories=categories,
        note=body.note,
        source=body.source,
        external_ref=external_ref,
    )
    db.add(row)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        if body.external_ref is not None:
            duplicate = await find_active_suggestion_by_external_ref(
                db,
                provider=body.external_ref.provider,
                external_id=body.external_ref.external_id,
            )
            if duplicate is not None:
                return Envelope.of(
                    _dedup_response(duplicate, current_user_id=user_id, body=body, name=name)
                )
        else:
            duplicate = await _find_duplicate_feature_suggestion(
                db,
                user_id=user_id,
                suggestion_type=body.type,
                target_feature_id=body.target_feature_id,
                kind=body.kind,
                name=name,
                lng=lng,
                lat=lat,
            )
            if duplicate is not None:
                return Envelope.of(_feature_request_response(duplicate))
        raise
    await db.refresh(row)
    return Envelope.of(_feature_request_response(row))
