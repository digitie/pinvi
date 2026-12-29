"""`/trips/{trip_id}/pois/{poi_id}/place-details` — 장소 영업 정보(영업시간·휴무일·전화·웹사이트).

- `GET`: 저장된 값, 없으면 출처에서 한 번 받아 저장한 값. 여행 멤버(viewer 포함)면 볼 수 있다. 출처
  장애는 200 `status="unavailable"`로 조용히 알린다(저장하지 않는다).
- `POST .../refresh`: "다시 읽어오기" — 편집 권한(owner/co_owner/editor)만. 같은 장소 60초에 1회
  (`429 RATE_LIMITED` + `Retry-After`). 출처 장애는 `503 PLACE_DETAILS_UNAVAILABLE`이고 기존 값을 둔다.
- `GET .../kakao-phone`: 저장된 전화가 없을 때 패널이 표시 시점에 부르는 Kakao Local 라이브 조회(멤버).
  저장하지 않는다(ADR-054, 메모리 캐시만). 못 찾거나 장애면 200 `matched=false`.
"""

from __future__ import annotations

import uuid
from typing import Annotated, Any, Literal

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import AwareDatetime, BaseModel, BeforeValidator, Field

from app.clients.kakao_local import KakaoLocalClientDep
from app.clients.kor_travel_map import OptionalKorTravelMapHttpClientDep
from app.core.deps import CurrentUserId, DbSession
from app.models.poi import TripDayPoi
from app.models.poi_place_detail import TripPoiPlaceDetail
from app.schemas.envelope import Envelope
from app.schemas.feature import ExternalEnrichment
from app.schemas.poi import PoiPlaceDetails
from app.services import place_ai
from app.services.direct_places import OptionalDirectPlacesDep
from app.services.poi import PoiNotFoundError, get_poi
from app.services.poi_kakao_phone import kakao_phone_for_poi
from app.services.poi_place_details import (
    REFRESH_INTERVAL,
    PlaceDetailsRefreshTooSoon,
    PlaceDetailsUnavailable,
    get_or_fetch_place_details,
    refresh_place_details,
)
from app.services.trip import (
    TripNotFoundError,
    TripPermissionError,
    get_trip_access,
    get_trip_for_user_write,
)

router = APIRouter(prefix="/trips/{trip_id}/pois", tags=["pois"])


def _to_response(row: TripPoiPlaceDetail) -> PoiPlaceDetails:
    return PoiPlaceDetails(
        poi_id=row.poi_id,
        status="ready" if row.status == "ready" else "empty",
        opening_hours=list(row.opening_hours or []),
        closed_days=row.closed_days,
        phone=row.phone,
        website=row.website,
        sources=dict(row.sources or {}),
        fetched_at=row.fetched_at,
        refresh_available_at=row.fetched_at + REFRESH_INTERVAL,
    )


async def _load_poi(
    db: DbSession, trip_id: uuid.UUID, poi_id: uuid.UUID, user_id: str, *, write: bool
) -> TripDayPoi:
    try:
        if write:
            await get_trip_for_user_write(db, trip_id=trip_id, user_id=uuid.UUID(user_id))
        else:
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


@router.get("/{poi_id}/place-details", response_model=Envelope[PoiPlaceDetails])
async def get_poi_place_details(
    trip_id: uuid.UUID,
    poi_id: uuid.UUID,
    current_user_id: CurrentUserId,
    db: DbSession,
    map_client: OptionalKorTravelMapHttpClientDep,
    forest: OptionalDirectPlacesDep,
) -> Envelope[PoiPlaceDetails]:
    poi = await _load_poi(db, trip_id, poi_id, current_user_id, write=False)
    try:
        row = await get_or_fetch_place_details(db, poi=poi, map_client=map_client, forest=forest)
    except PlaceDetailsUnavailable:
        return Envelope.of(PoiPlaceDetails(poi_id=poi_id, status="unavailable"))
    return Envelope.of(_to_response(row))


@router.post("/{poi_id}/place-details/refresh", response_model=Envelope[PoiPlaceDetails])
async def refresh_poi_place_details(
    trip_id: uuid.UUID,
    poi_id: uuid.UUID,
    current_user_id: CurrentUserId,
    db: DbSession,
    map_client: OptionalKorTravelMapHttpClientDep,
    forest: OptionalDirectPlacesDep,
) -> Envelope[PoiPlaceDetails]:
    poi = await _load_poi(db, trip_id, poi_id, current_user_id, write=True)
    try:
        row = await refresh_place_details(
            db, poi=poi, actor_id=uuid.UUID(current_user_id), map_client=map_client, forest=forest
        )
    except (TripNotFoundError, PoiNotFoundError) as exc:
        raise HTTPException(404, detail={"code": exc.code, "message": str(exc)}) from exc
    except TripPermissionError as exc:
        raise HTTPException(403, detail={"code": exc.code, "message": str(exc)}) from exc
    except PlaceDetailsRefreshTooSoon as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={
                "code": "RATE_LIMITED",
                "message": f"{exc.retry_after_seconds}초 뒤에 다시 읽어올 수 있습니다.",
            },
            headers={"Retry-After": str(exc.retry_after_seconds)},
        ) from exc
    except PlaceDetailsUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "PLACE_DETAILS_UNAVAILABLE",
                "message": "장소 정보를 가져오지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
            },
        ) from exc
    return Envelope.of(_to_response(row))


@router.get("/{poi_id}/place-details/kakao-phone", response_model=Envelope[ExternalEnrichment])
async def get_poi_kakao_phone(
    trip_id: uuid.UUID,
    poi_id: uuid.UUID,
    current_user_id: CurrentUserId,
    db: DbSession,
    kakao_local: KakaoLocalClientDep,
) -> Envelope[ExternalEnrichment]:
    poi = await _load_poi(db, trip_id, poi_id, current_user_id, write=False)
    return Envelope.of(await kakao_phone_for_poi(db, poi=poi, kakao=kakao_local))


class PlaceInfo(BaseModel):
    notice: str | None = None
    status: Literal["empty", "pending", "ready", "failed"]
    data: dict[str, Any] | None
    refreshable: list[str]
    refreshing: bool
    deferred_until: AwareDatetime | None = Field(
        default=None,
        description="월 한도 소진으로 보강을 재개할 예정 시각. 미래이면 대기 중입니다.",
    )
    can_start: bool = False
    needs_consent: bool = False


class BackfillRequest(BaseModel):
    maximum: int | None = Field(default=None, ge=1)


class BackfillResult(BaseModel):
    count: int


@router.post("/ai-backfill")
async def backfill_places(
    trip_id: uuid.UUID, body: BackfillRequest, db: DbSession, current_user_id: CurrentUserId
) -> Envelope[BackfillResult]:
    try:
        _, role = await get_trip_access(
            db, trip_id=trip_id, user_id=uuid.UUID(current_user_id), lock=body.maximum is not None
        )
    except TripNotFoundError as exc:
        raise HTTPException(404, "여행을 찾을 수 없습니다.") from exc
    except TripPermissionError as exc:
        raise HTTPException(403, "여행 소유자만 실행할 수 있습니다.") from exc
    if role != "owner":
        raise HTTPException(403, "여행 소유자만 실행할 수 있습니다.")
    count = await place_ai.backfill(db, trip_id, body.maximum)
    if body.maximum is not None:
        await db.commit()
    return Envelope.of(BackfillResult(count=count))


@router.get("/{poi_id}/ai-info")
async def read_ai_place(
    trip_id: uuid.UUID, poi_id: uuid.UUID, db: DbSession, current_user_id: CurrentUserId
) -> Envelope[PlaceInfo]:
    await _load_poi(db, trip_id, poi_id, current_user_id, write=False)
    info = PlaceInfo.model_validate(
        await place_ai.get_info(db, trip_id, poi_id, uuid.UUID(current_user_id))
    )
    return Envelope.of(info)


def _consent_version(value: str | None) -> int | None:
    # 소수 표기 등의 잘못된 버전도 누락과 동일하게 동의 검증에서 거절한다.
    if value and len(value) <= 10 and value.isascii() and value.isdecimal():
        return int(value)
    return None


@router.post(
    "/{poi_id}/ai-info/refresh",
    responses={409: {"description": "동의 버전 누락·불일치 또는 보강 불가"}},
)
async def refresh_ai_place(
    trip_id: uuid.UUID,
    poi_id: uuid.UUID,
    db: DbSession,
    current_user_id: CurrentUserId,
    consent: bool = False,
    poi_version: Annotated[
        int | None,
        BeforeValidator(_consent_version),
        Query(description="동의 화면에 표시한 POI의 version. consent=true이면 필수입니다."),
    ] = None,
) -> Envelope[PlaceInfo]:
    await _load_poi(db, trip_id, poi_id, current_user_id, write=True)
    info = PlaceInfo.model_validate(
        await place_ai.refresh_info(
            db,
            trip_id,
            poi_id,
            uuid.UUID(current_user_id),
            consent=consent,
            poi_version=poi_version,
        )
    )
    await db.commit()
    return Envelope.of(info)


class PlaceReport(BaseModel):
    field: Literal[
        "homepage",
        "menus",
        "visit",
        "notices",
        "reservations",
        "family",
        "reviews",
        "tips",
        "classification",
        "exhibitions",
        "photos",
    ]
    checked_at: str


@router.post("/{poi_id}/ai-info/report")
async def report_ai_place(
    trip_id: uuid.UUID,
    poi_id: uuid.UUID,
    body: PlaceReport,
    db: DbSession,
    current_user_id: CurrentUserId,
) -> Envelope[dict[str, bool]]:
    """여행이나 신고자 정보를 남기지 않고 현재 공개본의 해당 항목을 검토 대상으로 보낸다."""
    await _load_poi(db, trip_id, poi_id, current_user_id, write=False)
    row = await place_ai._linked(db, trip_id, poi_id, True)
    if not row or row.hidden or not row.data or not row.data.get(body.field):
        raise HTTPException(404, "Item unavailable")
    if row.job or row.data["checked_at"] != body.checked_at:
        raise HTTPException(409, "Edition changed or research in progress")
    reports = row.policy.get("reported", {})
    if reports.get(body.field) != body.checked_at:
        row.policy = {**row.policy, "reported": {**reports, body.field: body.checked_at}}
        if not row.error:
            row.error = "reported"
        row.due = None
        place_ai._audit(db, row, "report", body.field)
        await db.commit()
    return Envelope.of({"reported": True})
