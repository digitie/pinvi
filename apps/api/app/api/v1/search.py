"""`GET /search` — 통합 검색(source-tagged) — `docs/api/search.md`(ADR-054).

feature(kor-travel-map) + address(kor-travel-geo) + 내 POI(Pinvi DB)를 먼저 모으고, 내부 결과가
K(`pinvi_place_search_internal_threshold`) 미만일 때만 Kakao/Naver Local(표시 전용)로 보강한다.
결과는 단일 `PlaceSearchResult[]`로 합쳐 internal → kakao → naver 순으로 반환한다. 한 소스가
불가해도 전체를 실패시키지 않고 해당 소스만 `degraded_sources`에 기록한다.

"내 주변 검색"으로 사용자 좌표를 Kakao에 넘기는 것은 위치정보 제3자 제공이다(§9): `lat`/`lon`이
함께 오면 좌표를 Kakao에만 전달하고 `location_audit`에 기록한다(Naver는 좌표 파라미터 없음).
"""

from __future__ import annotations

import asyncio
import uuid
from decimal import Decimal
from typing import Annotated, Any

from fastapi import APIRouter, Query, Request
from sqlalchemy import or_, select

from app.clients.kakao_local import KakaoLocalClientDep, KakaoLocalError
from app.clients.kor_travel_geo import KorTravelGeoClientDep, KorTravelGeoError
from app.clients.kor_travel_map import (
    MAP_SEARCH_MAX_PAGE_SIZE,
    KorTravelMapError,
    KorTravelMapHttpClientDep,
)
from app.clients.naver_local import NaverLocalClientDep, NaverLocalError
from app.core.bbox import parse_bbox_numbers
from app.core.config import settings
from app.core.consent_deps import assert_location_consent
from app.core.deps import CurrentUserId, DbSession
from app.db import session as db_session
from app.middleware.location_audit import declare_location_audit
from app.models.poi import TripDayPoi
from app.models.trip import Trip
from app.schemas.envelope import Envelope
from app.schemas.feature import BBox
from app.schemas.search import PlaceSearchResponse, PlaceSearchResult
from app.services.admin_pois import extract_feature_coord
from app.services.category_labels import get_category_labels
from app.services.direct_places import OptionalDirectPlacesDep
from app.services.forest_places import merge_search
from app.services.fuel_unobserved import PlaceCandidate, UnobservedFuelStationsDep
from app.services.place_search import (
    address_candidate_to_result,
    feature_item_to_result,
    kakao_document_to_result,
    my_poi_to_result,
    naver_item_to_result,
)
from app.services.transport_place_overlap import overfetch_limit

router = APIRouter(tags=["search"])

_MY_POI_LIMIT = 10
# 자동완성의 주소 소스(kor-travel-geo `/v2/search`) 예산. 평소 0.3~1초다. 짧은 검색어("하회")에서 geo가
# DB statement timeout(504 E0504, ~5초)을 내면 재시도해도 같으므로 1회만, 짧게 끊고 `addresses`를
# degrade로 둔다 — 예전에는 5초씩 3회 재시도가 feature 결과까지 16초 붙잡았다(2026-11-02 prod e2e).
_ADDRESS_SEARCH_TIMEOUT_SECONDS = 3.0


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _snapshot_coord(snapshot: dict[str, Any]) -> tuple[float | None, float | None]:
    """POI feature snapshot에서 `(lon, lat)`.

    T-VN-H29: 과거 구현은 중첩 `coord` 하나만 봤다. kor-travel-map curated import로 들어온 POI의
    snapshot은 좌표를 **top-level `lon`/`lat`**에 담고(`CuratedFeatureDetailFeatureSnapshotView`는
    `extra="forbid"`이고 `coord` property가 아예 없다) 따라서 그 read는 **구조적으로 항상 None**이라
    통합 검색에서만 좌표가 null로 나왔다. 같은 payload를 `admin_pois`/`kasi`는 정상 해석한다.
    중복 구현 대신 그 정본 추출기를 재사용한다(top-level + coord/coordinate/location/geometry,
    lon/lng/longitude/x 별칭, 숫자 강제 변환까지 처리).
    """
    return extract_feature_coord(snapshot)


async def _search_my_pois(db: DbSession, *, user_id: uuid.UUID, q: str) -> list[dict[str, Any]]:
    """내 여행의 POI 중 이름/메모가 q에 매칭되는 것(소유 trip 한정)."""
    needle = f"%{_escape_like(q)}%"
    stmt = (
        select(TripDayPoi, Trip.title)
        .join(Trip, Trip.trip_id == TripDayPoi.trip_id)
        .where(
            Trip.owner_user_id == user_id,
            Trip.deleted_at.is_(None),
            TripDayPoi.deleted_at.is_(None),
            or_(
                TripDayPoi.feature_snapshot["name"].astext.ilike(needle, escape="\\"),
                TripDayPoi.user_note.ilike(needle, escape="\\"),
            ),
        )
        .order_by(TripDayPoi.updated_at.desc())
        .limit(_MY_POI_LIMIT)
    )
    rows = await db.execute(stmt)
    out: list[dict[str, Any]] = []
    for poi, trip_title in rows:
        snapshot = poi.feature_snapshot if isinstance(poi.feature_snapshot, dict) else {}
        lon, lat = _snapshot_coord(snapshot)
        out.append(
            {
                "poi_id": str(poi.attachment_id),
                "trip_id": str(poi.trip_id),
                "trip_title": trip_title,
                "feature_id": poi.feature_id,
                "name": snapshot.get("name"),
                "user_note": poi.user_note,
                "lon": lon,
                "lat": lat,
            }
        )
    return out


_KOREA_LNG = (124.0, 132.0)
_KOREA_LAT = (33.0, 43.0)


def _parse_bias_bbox(raw: str | None) -> BBox | None:
    """지역 편향 bbox. 형식이 틀리면 400, 한국 범위 밖 값은 범위 안으로 좁힌다(편향일 뿐이다)."""
    if raw is None or not raw.strip():
        return None
    parsed = parse_bbox_numbers(raw)
    lng_min, lat_min, lng_max, lat_max = parsed
    lng_lo, lng_hi = sorted((lng_min, lng_max))
    lat_lo, lat_hi = sorted((lat_min, lat_max))
    clamped = BBox(
        lng_min=min(max(lng_lo, _KOREA_LNG[0]), _KOREA_LNG[1]),
        lat_min=min(max(lat_lo, _KOREA_LAT[0]), _KOREA_LAT[1]),
        lng_max=min(max(lng_hi, _KOREA_LNG[0]), _KOREA_LNG[1]),
        lat_max=min(max(lat_hi, _KOREA_LAT[0]), _KOREA_LAT[1]),
    )
    # 한국과 겹치지 않아 선/점으로 줄어든 범위(뒤바뀐 위경도 등)는 편향하지 않는다.
    if clamped.lng_min >= clamped.lng_max or clamped.lat_min >= clamped.lat_max:
        return None
    return clamped


_AUDIT_PRECISION = Decimal("0.000001")


def _audit_decimal(value: float) -> Decimal:
    """확인자료에 적을 좌표 — 저장 정밀도(`numeric(9,6)`)로 맞춘다."""
    return Decimal(str(value)).quantize(_AUDIT_PRECISION)


@router.get("/search", response_model=Envelope[PlaceSearchResponse])
async def unified_search(
    request: Request,
    current_user_id: CurrentUserId,
    db: DbSession,
    kor_travel_map: KorTravelMapHttpClientDep,
    forest: OptionalDirectPlacesDep,
    kor_travel_geo: KorTravelGeoClientDep,
    kakao_local: KakaoLocalClientDep,
    naver_local: NaverLocalClientDep,
    unobserved: UnobservedFuelStationsDep,
    q: Annotated[str, Query(min_length=2, max_length=120)],
    limit: Annotated[int, Query(ge=1, le=50)] = 10,
    lat: Annotated[float | None, Query(ge=-90, le=90)] = None,
    lon: Annotated[float | None, Query(ge=-180, le=180)] = None,
    bbox: Annotated[
        str | None,
        Query(
            max_length=100,
            description=(
                "지역 편향 `lng_min,lat_min,lng_max,lat_max` — 여행 장소 범위 또는 지금 지도 화면(웹은 "
                "소수 2자리로 거칠게 보낸다). Map `/v1/features/search`에 bbox로 넘겨 Map이 일치 단계 안에서만 "
                "범위 안을 앞에 둔다(필터 아님 — 범위 밖 이름 일치는 범위 안 유사도만 결과보다 앞). 외부 provider(Kakao/Naver)에는 보내지 않는다. 탐색 지도 화면은 동의 후 "
                "기기 위치로 자동 센터링될 수 있으나 `/features/in-bounds`와 같은 수준의 화면 범위다."
            ),
        ),
    ] = None,
) -> Envelope[PlaceSearchResponse]:
    user_id = uuid.UUID(current_user_id)
    bias = _parse_bias_bbox(bbox)
    degraded: list[str] = []
    # "내 주변 검색": lat+lon이 함께 오면 좌표를 Kakao에만 전달한다. 위치 감사(§9)는 좌표가 실제로
    # Kakao에 제3자 제공된 경우에만 기록해야 하므로, near-me라도 우선 no-disclosure((None,None))로 두어
    # location_audit 미들웨어의 query 파라미터 fallback을 무력화하고, 실제 Kakao 호출 지점에서만
    # 좌표로 덮어쓴다(short-circuit/ provider 부재 시 거짓 제3자 제공 기록 방지).
    near_me = lat is not None and lon is not None
    if near_me:
        # 사용자 좌표를 제3자(Kakao)에 제공하는 경로다 — 동의를 먼저 확인한다(T-327).
        # dependency로 걸지 않는 이유: 좌표 없는 키워드 검색까지 막히기 때문이다.
        # 동의 조회의 읽기 트랜잭션은 assert_location_consent가 Map·geo 호출 전에 닫는다(#621).
        await assert_location_consent(db, user_id=user_id)
        # 출처를 여기서 함께 선언한다. 좌표만 세팅하면 이 행이 `coord_source=NULL`로 남는데, NULL의
        # 계약상 의미는 "이 컬럼이 없던 시기의 행"이라 **제3자 제공이 실제로 일어난 가장 민감한
        # 행**이 레거시와 구분되지 않는다(T-329 리뷰 지적).
        declare_location_audit(request, lat=None, lng=None, source="device")

    results: list[PlaceSearchResult] = []

    # ── 내부 소스: feature → address → my_poi ──────────────────────────────
    # feature(Map)와 address(geo)는 서로 독립인 HTTP 호출이라 동시에 보낸다 — 느린 소스 하나가 다른
    # 소스의 결과를 붙잡지 않는다. 표시 순서는 그대로 feature → address다.
    async def _feature_results() -> list[PlaceSearchResult] | None:
        # 편향 bbox는 Map에 그대로 넘기고 Map의 순서를 그대로 쓴다. Map은 bbox를 **일치 단계 안에서만**
        # 가중한다(필터 아님 — 화면 밖 이름 일치가 화면 안 trigram 유사도만 행보다 앞, Map
        # `test_bbox_never_lifts_a_similarity_only_row_over_a_name_match`). 예전에는 bbox 없이 전국 40건을
        # 받아 화면 안 행을 클라이언트에서 앞으로 당겼는데, 일치 단계를 몰라 서울 화면의 "안동하회마을"
        # 검색에서 서울 식당 "안동장"(유사도만)이 안동하회마을(이름 일치)보다 먼저 나왔다(live e2e SRCH-002).
        async def _from_map() -> list[dict[str, Any]] | None:
            try:
                data = await kor_travel_map.search_features(
                    q=q,
                    # 숨길 주유소가 있을 때만 뺄 몫을 더 받는다.
                    page_size=(
                        overfetch_limit(limit, ceiling=MAP_SEARCH_MAX_PAGE_SIZE)
                        if unobserved.current()
                        else limit
                    ),
                    min_lon=bias.lng_min if bias is not None else None,
                    min_lat=bias.lat_min if bias is not None else None,
                    max_lon=bias.lng_max if bias is not None else None,
                    max_lat=bias.lat_max if bias is not None else None,
                )
            except KorTravelMapError:
                return None
            return [item for item in data.get("items") or [] if isinstance(item, dict)]

        async def _from_sources() -> tuple[list[dict[str, Any]], bool]:
            return await forest.search(q, limit=limit) if forest is not None else ([], True)

        map_items, (direct_items, all_answered), labels = await asyncio.gather(
            _from_map(), _from_sources(), get_category_labels(kor_travel_map)
        )
        # 한쪽이 멈추면 다른 쪽만 보여 준다. 빠진 것이 있다고 알린다.
        if map_items is None or not all_answered:
            degraded.append("features")
        if map_items is None and not direct_items:
            return None
        items = merge_search(q, map_items or [], direct_items)
        found = [r for item in items if (r := feature_item_to_result(item, labels)) is not None]
        # 90일 넘게 유가 자료에 없는 주유소는 뺀다(지도 레이어와 같은 목록).
        hidden = await unobserved.places(
            kor_travel_map, [PlaceCandidate(r.feature_id, r.name, r.category) for r in found]
        )
        return [r for r in found if r.feature_id not in hidden][:limit]

    async def _address_results() -> list[PlaceSearchResult] | None:
        try:
            # httpx timeout은 단계(connect·read…)별 상한이라 합계가 넘칠 수 있다 — 전체를 한 번 더 묶는다.
            async with asyncio.timeout(_ADDRESS_SEARCH_TIMEOUT_SECONDS):
                address_data = await kor_travel_geo.search(
                    query=q,
                    kind="address",
                    size=limit,
                    max_attempts=1,
                    attempt_timeout_seconds=_ADDRESS_SEARCH_TIMEOUT_SECONDS,
                )
        except (KorTravelGeoError, TimeoutError):
            return None
        return [
            r
            for cand in address_data.get("candidates") or []
            if isinstance(cand, dict) and (r := address_candidate_to_result(cand)) is not None
        ]

    feature_results, address_results = await asyncio.gather(_feature_results(), _address_results())
    if feature_results is not None:
        results.extend(feature_results)
    if address_results is None:
        degraded.append("addresses")
    else:
        results.extend(address_results)

    my_pois = [my_poi_to_result(poi) for poi in await _search_my_pois(db, user_id=user_id, q=q)]
    # 내 POI 조회의 읽기 트랜잭션을 Map·Kakao·Naver 호출 전에 닫는다(#621).
    await db_session.release_read_connection(db)
    # 저장한 주유소는 빼지 않고 표시만 한다.
    unconfirmed = await unobserved.places(
        kor_travel_map, [PlaceCandidate(r.feature_id, r.name, r.category) for r in my_pois]
    )
    for result in my_pois:
        result.operation_unconfirmed = result.feature_id in unconfirmed
    results.extend(my_pois)

    # ── internal-first short-circuit: 내부 **장소** 결과 ≥ K면 provider 미호출(§10) ──
    # 주소 후보는 세지 않는다 — "하회…길"처럼 도로명만 여러 개 맞는 검색어가 장소 0건인데도
    # Kakao/Naver 보강을 막지 않게(주소 결과는 예전엔 매퍼 버그로 늘 0건이라 K에 들어간 적이 없다).
    internal_place_count = len(feature_results or []) + len(my_pois)
    if internal_place_count < settings.pinvi_place_search_internal_threshold:
        # Kakao와 Naver는 서로 독립인 외부 호출이라 함께 기다린다(T-READ-PIN-07) — 예전에는 Kakao가 끝난 뒤
        # Naver를 불러 이 구간이 두 지연의 합이었다. 결과 순서(kakao → naver)와 `degraded_sources` 순서는
        # 그대로다. 각 호출이 자기 오류만 `None`으로 바꾸므로 한쪽 실패가 다른 쪽 결과를 지우지 않는다.
        async def _kakao_results() -> list[PlaceSearchResult] | None:
            if kakao_local is None:
                return None
            try:
                if lat is not None and lon is not None:
                    # 좌표를 실제로 Kakao에 제3자 제공하는 지점 — 여기서만 감사 기록(§9).
                    # `near_me`와 같은 조건이지만 여기서 다시 쓰는 이유는, 좌표가 non-None임을
                    # 이 지점에서 타입으로도 보이게 하기 위해서다.
                    declare_location_audit(
                        request,
                        lat=_audit_decimal(lat),
                        lng=_audit_decimal(lon),
                        source="device",
                    )
                kakao_data = await kakao_local.search_keyword(
                    query=q,
                    size=limit,
                    x=lon if near_me else None,
                    y=lat if near_me else None,
                )
            except KakaoLocalError:
                return None
            return [
                r
                for doc in kakao_data.get("documents") or []
                if isinstance(doc, dict) and (r := kakao_document_to_result(doc)) is not None
            ]

        async def _naver_results() -> list[PlaceSearchResult] | None:
            if naver_local is None:
                return None
            try:
                naver_data = await naver_local.search_local(query=q, display=limit)
            except NaverLocalError:
                return None
            return [
                r
                for item in naver_data.get("items") or []
                if isinstance(item, dict) and (r := naver_item_to_result(item)) is not None
            ]

        kakao_results, naver_results = await asyncio.gather(_kakao_results(), _naver_results())
        if kakao_results is None:
            degraded.append("kakao")
        else:
            results.extend(kakao_results)
        if naver_results is None:
            degraded.append("naver")
        else:
            results.extend(naver_results)

    return Envelope.of(PlaceSearchResponse(results=results, degraded_sources=degraded))
