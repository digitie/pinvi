"""`/geo/*` + `/regions/*` — kor-travel-geo v2 REST geocoding/행정구역.

`docs/api/regions.md` + `docs/integrations/kor-travel-geo.md` (ADR-025). 좌표는 `(lon, lat)`,
대한민국 범위(ADR-018). kor-travel-geo client 미주입 시 503(GEOCODING_SERVICE_UNAVAILABLE).
"""

from __future__ import annotations

import math
import uuid
from decimal import Decimal
from typing import Annotated, Any, NoReturn

from fastapi import APIRouter, HTTPException, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kor_travel_geo import (
    GEO_BUSY_CODE,
    KorTravelGeoBadRequest,
    KorTravelGeoClientDep,
    KorTravelGeoUnavailable,
)
from app.core.consent_deps import assert_location_consent
from app.core.coord_range import COORD_LAT_MAX, COORD_LAT_MIN, COORD_LON_MAX, COORD_LON_MIN
from app.core.coord_source import CONSENT_REQUIRED_COORD_SOURCES, CoordSource
from app.core.deps import CurrentUserId, DbSession
from app.middleware.location_audit import declare_location_audit
from app.schemas.envelope import Envelope
from app.schemas.geo import (
    BoundaryLevel,
    GeoCandidateList,
    RegionCovering,
    RegionsWithinRadius,
    RegionWithinRadiusItem,
    SearchKind,
)

geo_router = APIRouter(prefix="/geo", tags=["geo"])
regions_router = APIRouter(prefix="/regions", tags=["regions"])

#: 붐빌 때 사용자에게 전하는 ``Retry-After``의 상한(초).
_RETRY_AFTER_MAX_SECONDS = 60.0

LON = Query(ge=COORD_LON_MIN, le=COORD_LON_MAX, description="경도(좌표 입력 유효 범위)")
LAT = Query(ge=COORD_LAT_MIN, le=COORD_LAT_MAX, description="위도(좌표 입력 유효 범위)")


def _candidate_list(payload: dict[str, Any]) -> GeoCandidateList:
    return GeoCandidateList(
        status=str(payload.get("status", "ok")),
        candidates=[c for c in payload.get("candidates", []) if isinstance(c, dict)],
        total=payload.get("total") if isinstance(payload.get("total"), int) else None,
    )


def _public_retry_after(seconds: float | None) -> int:
    """사용자에게 줄 ``Retry-After``(초). geo가 먼 미래를 적어도 상한까지만 전한다."""
    return max(1, math.ceil(min(seconds or 0.0, _RETRY_AFTER_MAX_SECONDS)))


def _raise_geo_http(exc: KorTravelGeoUnavailable | KorTravelGeoBadRequest) -> NoReturn:
    if isinstance(exc, KorTravelGeoUnavailable):
        # geo가 붐비거나(429) PinVi의 동시 호출 자리가 찼다. 둘 다 잠시 뒤면 풀린다.
        if exc.code in {GEO_BUSY_CODE, "BULKHEAD_FULL"}:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail={
                    "code": "GEOCODING_SERVICE_UNAVAILABLE",
                    "message": "주소 조회가 몰리고 있습니다. 잠시 뒤 다시 시도해 주세요.",
                },
                headers={"Retry-After": str(_public_retry_after(exc.retry_after_seconds))},
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "GEOCODING_SERVICE_UNAVAILABLE",
                "message": "geocoding 서비스가 일시적으로 사용 불가합니다.",
            },
        ) from exc
    raise HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        detail={"code": exc.code or "VALIDATION_ERROR", "message": str(exc)},
    ) from exc


_AUDIT_PRECISION = Decimal("0.000001")


async def _gate_and_declare(
    request: Request,
    *,
    db: AsyncSession,
    user_id: str,
    lon: float,
    lat: float,
    coord_source: CoordSource,
) -> None:
    """출처가 `device`면 위치 동의를 요구하고, 어느 쪽이든 확인자료에 출처를 함께 남긴다.

    `map_pick`을 게이트하지 않는 이유는 그것이 개인위치정보가 아니기 때문이다 — 사용자가 지도에서
    찍은 점을 동의 철회로 막으면 동의와 무관한 기능이 깨진다. 반대로 `device`를 열어 두면 철회한
    사용자의 실제 위치가 통과한다. 이 갈림을 계약으로 만든 것이 `coord_source`다.
    """
    if coord_source in CONSENT_REQUIRED_COORD_SOURCES:
        # 동의 조회의 읽기 트랜잭션은 assert_location_consent가 닫는다(#621).
        await assert_location_consent(db, user_id=uuid.UUID(user_id))
    declare_location_audit(
        request, lat=_audit_decimal(lat), lng=_audit_decimal(lon), source=coord_source
    )


def _audit_decimal(value: float) -> Decimal:
    """확인자료에 적을 좌표 — 저장 정밀도(소수점 6자리)로 맞춘다.

    `location_access_log.lat/lng`가 `numeric(9,6)`이므로 여기서 맞춰 두면 기록된 값과 핸들러가
    상류에 보낸 값의 대응이 자릿수 반올림 때문에 흐려지지 않는다.
    """
    return Decimal(str(value)).quantize(_AUDIT_PRECISION)


@geo_router.get("/geocode", response_model=Envelope[GeoCandidateList])
async def geocode(
    _current_user: CurrentUserId,
    client: KorTravelGeoClientDep,
    query: Annotated[str, Query(min_length=1, max_length=200)],
    sig_cd: Annotated[str | None, Query(max_length=5)] = None,
    bjd_cd: Annotated[str | None, Query(max_length=10)] = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 10,
) -> Envelope[GeoCandidateList]:
    """주소 → 좌표 후보."""
    try:
        payload = await client.geocode(query=query, sig_cd=sig_cd, bjd_cd=bjd_cd, limit=limit)
    except (KorTravelGeoUnavailable, KorTravelGeoBadRequest) as exc:
        _raise_geo_http(exc)
    return Envelope.of(_candidate_list(payload))


@geo_router.get("/reverse", response_model=Envelope[GeoCandidateList])
async def reverse(
    _current_user: CurrentUserId,
    client: KorTravelGeoClientDep,
    request: Request,
    db: DbSession,
    lon: Annotated[float, LON],
    lat: Annotated[float, LAT],
    radius_m: Annotated[int, Query(ge=10, le=5000)] = 200,
    coord_source: Annotated[CoordSource, Query()] = "map_pick",
) -> Envelope[GeoCandidateList]:
    """좌표 → 주소/행정구역 후보. 기본 출처는 지도 클릭(`map_pick`)이다."""
    # 좌표 출처를 선언받아 확인자료에 그대로 적고, `device`일 때만 동의를 요구한다(T-329).
    await _gate_and_declare(
        request, db=db, user_id=_current_user, lon=lon, lat=lat, coord_source=coord_source
    )
    try:
        payload = await client.reverse(lon=lon, lat=lat, radius_m=radius_m)
    except (KorTravelGeoUnavailable, KorTravelGeoBadRequest) as exc:
        _raise_geo_http(exc)
    return Envelope.of(_candidate_list(payload))


@geo_router.get("/search", response_model=Envelope[GeoCandidateList])
async def search(
    _current_user: CurrentUserId,
    client: KorTravelGeoClientDep,
    query: Annotated[str, Query(min_length=2, max_length=200)],
    type: Annotated[SearchKind, Query()] = "address",
    sig_cd: Annotated[str | None, Query(max_length=5)] = None,
    page: Annotated[int, Query(ge=1, le=100)] = 1,
    size: Annotated[int, Query(ge=1, le=50)] = 10,
) -> Envelope[GeoCandidateList]:
    """주소/도로명/행정구역/장소 검색(자동완성)."""
    try:
        payload = await client.search(query=query, kind=type, sig_cd=sig_cd, page=page, size=size)
    except (KorTravelGeoUnavailable, KorTravelGeoBadRequest) as exc:
        _raise_geo_http(exc)
    return Envelope.of(_candidate_list(payload))


@regions_router.get("/covering-point", response_model=Envelope[RegionCovering])
async def regions_covering_point(
    _current_user: CurrentUserId,
    client: KorTravelGeoClientDep,
    request: Request,
    db: DbSession,
    lon: Annotated[float, LON],
    lat: Annotated[float, LAT],
    boundary_level: Annotated[BoundaryLevel, Query()] = "emd",
    coord_source: Annotated[CoordSource, Query()] = "map_pick",
) -> Envelope[RegionCovering]:
    """좌표를 포함하는 행정구역(단건) — kor-travel-geo `/v2/reverse`의 최선 후보 region. 미매치 404.

    `boundary_level`은 응답에 echo되는 요청 hint다(reverse region에서 파생하지 않는다)."""
    # 좌표 출처를 선언받아 확인자료에 그대로 적고, `device`일 때만 동의를 요구한다(T-329).
    await _gate_and_declare(
        request, db=db, user_id=_current_user, lon=lon, lat=lat, coord_source=coord_source
    )
    try:
        payload = await client.reverse(lon=lon, lat=lat, include_region=True)
    except (KorTravelGeoUnavailable, KorTravelGeoBadRequest) as exc:
        _raise_geo_http(exc)
    region = _first_region(payload)
    if region is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": "RESOURCE_NOT_FOUND", "message": "행정구역을 찾을 수 없습니다."},
        )
    return Envelope.of(RegionCovering(boundary_level=boundary_level, region=region))


def _first_region(payload: dict[str, Any]) -> dict[str, Any] | None:
    for candidate in payload.get("candidates", []):
        if isinstance(candidate, dict):
            region = candidate.get("region")
            if isinstance(region, dict) and region:
                return region
    return None


def _regions_within_radius(payload: dict[str, Any]) -> RegionsWithinRadius:
    def _items(level: str) -> list[RegionWithinRadiusItem]:
        items: list[RegionWithinRadiusItem] = []
        for raw in payload.get(level, []):
            if not isinstance(raw, dict):
                continue
            code = raw.get("code")
            relation = raw.get("relation")
            if not isinstance(code, str) or relation not in ("contains", "overlaps"):
                continue
            name = raw.get("name")
            items.append(
                RegionWithinRadiusItem(
                    code=code, name=name if isinstance(name, str) else None, relation=relation
                )
            )
        return items

    center = payload.get("center")
    radius_km = payload.get("radius_km")
    return RegionsWithinRadius(
        center=center if isinstance(center, dict) else {},
        radius_km=float(radius_km) if isinstance(radius_km, int | float) else 0.0,
        sido=_items("sido"),
        sigungu=_items("sigungu"),
        emd=_items("emd"),
    )


@regions_router.get("/within-radius", response_model=Envelope[RegionsWithinRadius])
async def regions_within_radius(
    _current_user: CurrentUserId,
    client: KorTravelGeoClientDep,
    request: Request,
    db: DbSession,
    lon: Annotated[float, LON],
    lat: Annotated[float, LAT],
    radius_km: Annotated[float, Query(gt=0, le=500.0)] = 3.0,
    levels: Annotated[list[BoundaryLevel] | None, Query()] = None,
    coord_source: Annotated[CoordSource, Query()] = "map_pick",
) -> Envelope[RegionsWithinRadius]:
    """좌표 반경 내 행정구역 — level별(sido/sigungu/emd) 그룹. 기본 levels=[sigungu, emd]."""
    # 좌표 출처를 선언받아 확인자료에 그대로 적고, `device`일 때만 동의를 요구한다(T-329).
    await _gate_and_declare(
        request, db=db, user_id=_current_user, lon=lon, lat=lat, coord_source=coord_source
    )
    try:
        payload = await client.regions_within_radius(
            lon=lon, lat=lat, radius_km=radius_km, levels=levels or ["sigungu", "emd"]
        )
    except (KorTravelGeoUnavailable, KorTravelGeoBadRequest) as exc:
        _raise_geo_http(exc)
    return Envelope.of(_regions_within_radius(payload))
