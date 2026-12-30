"""`/trips/{trip_id}/pois/*` — `docs/api/pois.md`."""

from __future__ import annotations

import uuid
from typing import Annotated, Any

from fastapi import APIRouter, BackgroundTasks, Header, HTTPException, Request, status

from app.core.deps import CurrentUserId, DbSession
from app.db import session as db_session
from app.models.poi import TripDayPoi
from app.schemas.envelope import Envelope
from app.schemas.feature import ExternalRef
from app.schemas.poi import (
    PoiCreate,
    PoiMoveRequest,
    PoiMoveResponse,
    PoiReorderRequest,
    PoiResponse,
    PoiUpdate,
)
from app.services.feature_request import auto_fire_external_feature_request
from app.services.poi import (
    PoiMoveValidationError,
    PoiNotFoundError,
    PoiVersionConflictError,
    SortOrderConflictError,
    create_poi,
    get_poi,
    move_poi,
    poi_rise_sets,
    reorder_pois,
    soft_delete_poi,
    update_poi,
)
from app.services.poi_region import (
    geo_client_from_app,
    needs_region_lookup,
    resolve_poi_region_in_background,
)
from app.services.realtime_broker import realtime_broker
from app.services.trip import (
    TripDayValidationError,
    TripNotFoundError,
    TripPermissionError,
    get_trip_for_user_write,
)

router = APIRouter(prefix="/trips/{trip_id}/pois", tags=["pois"])


def _to_response(
    poi: TripDayPoi,
    *,
    rise_set: dict[str, Any] | None = None,
) -> PoiResponse:
    return PoiResponse(
        attachment_id=poi.attachment_id,
        trip_id=poi.trip_id,
        day_index=poi.day_index,
        sort_order=poi.sort_order,
        feature_id=poi.feature_id,
        feature_link_broken_at=poi.feature_link_broken_at,
        feature_snapshot=poi.feature_snapshot,
        custom_marker_color=poi.custom_marker_color,
        custom_marker_icon=poi.custom_marker_icon,
        source=poi.source,
        is_private=poi.is_private,
        external_ref=poi.external_ref,
        planned_arrival_at=poi.planned_arrival_at,
        planned_departure_at=poi.planned_departure_at,
        user_note=poi.user_note,
        budget_amount=poi.budget_amount,
        actual_amount=poi.actual_amount,
        currency=poi.currency,
        user_url=poi.user_url,
        rise_set=rise_set,
        version=poi.version,
        created_at=poi.created_at,
        updated_at=poi.updated_at,
    )


async def _auto_fire_feature_request(
    *,
    poi: TripDayPoi,
    requester_user_id: uuid.UUID,
    external_ref: ExternalRef,
    feature_snapshot: dict[str, object],
    user_note: str | None,
) -> None:
    """외부 pick POI의 user-authored name/coord를 뽑아 feature-request auto-fire로 넘긴다."""
    name = feature_snapshot.get("name") or feature_snapshot.get("title")
    coord = feature_snapshot.get("coord")
    if not isinstance(name, str) or not name.strip() or not isinstance(coord, dict):
        return  # user-authored name/coord가 없으면 auto-fire 불가(조용히 스킵)
    raw_lon = coord.get("lon", coord.get("longitude"))
    raw_lat = coord.get("lat", coord.get("latitude"))
    try:
        lon = float(raw_lon)  # type: ignore[arg-type]
        lat = float(raw_lat)  # type: ignore[arg-type]
    except TypeError, ValueError:
        return
    await auto_fire_external_feature_request(
        db_session.async_session_factory,
        poi_id=poi.attachment_id,
        requester_user_id=requester_user_id,
        provider=external_ref.provider,
        external_id=external_ref.external_id,
        deep_link_url=external_ref.deep_link_url,
        name=name.strip(),
        lon=lon,
        lat=lat,
        note=user_note,
    )


def _schedule_region_lookup(
    background_tasks: BackgroundTasks, request: Request, poi: TripDayPoi
) -> None:
    """좌표만 있는 장소의 시도를 응답 뒤에 조회한다(`services/poi_region`). geo가 없으면 건너뛴다."""
    if not needs_region_lookup(poi.feature_snapshot):
        return
    client = geo_client_from_app(request.app)
    if client is not None:
        background_tasks.add_task(resolve_poi_region_in_background, client, poi.attachment_id)


async def _trip_or_404(db, trip_id: uuid.UUID, user_id: uuid.UUID):  # type: ignore[no-untyped-def]
    try:
        return await get_trip_for_user_write(db, trip_id=trip_id, user_id=user_id)
    except TripNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    except TripPermissionError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=Envelope[PoiResponse],
)
async def create_poi_endpoint(
    trip_id: uuid.UUID,
    body: PoiCreate,
    current_user_id: CurrentUserId,
    db: DbSession,
    request: Request,
    background_tasks: BackgroundTasks,
) -> Envelope[PoiResponse]:
    actor_id = uuid.UUID(current_user_id)
    await _trip_or_404(db, trip_id, actor_id)
    external_ref = body.external_ref.model_dump() if body.external_ref is not None else None
    try:
        poi = await create_poi(
            db,
            trip_id=trip_id,
            day_index=body.day_index,
            sort_order=body.sort_order,
            feature_id=body.feature_id,
            feature_snapshot=body.feature_snapshot,
            added_by_user_id=actor_id,
            custom_marker_color=body.custom_marker_color,
            custom_marker_icon=body.custom_marker_icon,
            planned_arrival_at=body.planned_arrival_at,
            planned_departure_at=body.planned_departure_at,
            user_note=body.user_note,
            budget_amount=body.budget_amount,
            actual_amount=body.actual_amount,
            currency=body.currency,
            user_url=body.user_url,
            source=body.source,
            is_private=body.is_private,
            external_ref=external_ref,
        )
    except TripDayValidationError as exc:
        raise HTTPException(
            status_code=422, detail={"code": exc.code, "message": str(exc)}
        ) from exc
    except TripNotFoundError as exc:
        raise HTTPException(
            status_code=404, detail={"code": exc.code, "message": str(exc)}
        ) from exc
    except SortOrderConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc

    # ADR-054 F4: 외부 pick(kakao/naver)이고 아직 feature에 연결되지 않았으면 feature-request를
    # best-effort로 auto-fire한다(POI 트랜잭션과 분리, 실패해도 POI 생성은 유지). 이후 admin 승인 시
    # reconciliation이 feature_id를 채운다. name/coord는 user-authored snapshot에서 가져온다.
    if body.external_ref is not None and body.feature_id is None:
        await _auto_fire_feature_request(
            poi=poi,
            requester_user_id=actor_id,
            external_ref=body.external_ref,
            feature_snapshot=body.feature_snapshot,
            user_note=body.user_note,
        )
        await db.refresh(poi)

    rise_sets = await poi_rise_sets(db, [poi])
    response = _to_response(poi, rise_set=rise_sets[poi.attachment_id])
    _schedule_region_lookup(background_tasks, request, poi)
    realtime_broker.publish_event_nowait(
        trip_id=trip_id,
        event_type="poi.created",
        actor_user_id=uuid.UUID(current_user_id),
        payload={"poi": response.model_dump(mode="json")},
        version=response.version,
    )
    return Envelope.of(response)


@router.patch("/{poi_id}", response_model=Envelope[PoiResponse])
async def update_poi_endpoint(
    trip_id: uuid.UUID,
    poi_id: uuid.UUID,
    body: PoiUpdate,
    current_user_id: CurrentUserId,
    db: DbSession,
    if_match: Annotated[int, Header(alias="If-Match")],
    request: Request,
    background_tasks: BackgroundTasks,
) -> Envelope[PoiResponse]:
    await _trip_or_404(db, trip_id, uuid.UUID(current_user_id))
    try:
        poi = await get_poi(db, attachment_id=poi_id, trip_id=trip_id)
        poi = await update_poi(
            db,
            poi=poi,
            expected_version=if_match,
            patch=body.model_dump(exclude_unset=True),
        )
    except PoiNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    except (PoiVersionConflictError, SortOrderConflictError) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    rise_sets = await poi_rise_sets(db, [poi])
    response = _to_response(poi, rise_set=rise_sets[poi.attachment_id])
    if "feature_snapshot" in body.model_fields_set:
        _schedule_region_lookup(background_tasks, request, poi)
    realtime_broker.publish_event_nowait(
        trip_id=trip_id,
        event_type="poi.updated",
        actor_user_id=uuid.UUID(current_user_id),
        payload={
            "poi_id": str(poi.attachment_id),
            "changes": body.model_dump(exclude_unset=True, mode="json"),
            "version": poi.version,
        },
        version=poi.version,
    )
    return Envelope.of(response)


@router.delete(
    "/{poi_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={409: {"description": "VERSION_CONFLICT — 확인한 방문이 변경됨"}},
)
async def delete_poi_endpoint(
    trip_id: uuid.UUID,
    poi_id: uuid.UUID,
    current_user_id: CurrentUserId,
    db: DbSession,
    if_match: Annotated[int | None, Header(alias="If-Match")] = None,
) -> None:
    """일정의 방문만 삭제한다. If-Match가 있으면 잠금 후 방문 버전을 확인한다."""
    await _trip_or_404(db, trip_id, uuid.UUID(current_user_id))
    try:
        poi = await get_poi(db, attachment_id=poi_id, trip_id=trip_id)
        await soft_delete_poi(db, poi=poi, expected_version=if_match)
    except PoiVersionConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    except PoiNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    realtime_broker.publish_event_nowait(
        trip_id=trip_id,
        event_type="poi.deleted",
        actor_user_id=uuid.UUID(current_user_id),
        payload={"poi_id": str(poi_id)},
    )


@router.post("/reorder", response_model=Envelope[list[PoiResponse]])
async def reorder_pois_endpoint(
    trip_id: uuid.UUID,
    body: PoiReorderRequest,
    current_user_id: CurrentUserId,
    db: DbSession,
) -> Envelope[list[PoiResponse]]:
    await _trip_or_404(db, trip_id, uuid.UUID(current_user_id))
    moves = [(m.poi_id, m.new_sort_order) for m in body.moves]
    try:
        updated = await reorder_pois(db, trip_id=trip_id, moves=moves, day_index=body.day_index)
    except PoiNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    except SortOrderConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    rise_sets = await poi_rise_sets(db, updated)
    response = [_to_response(p, rise_set=rise_sets[p.attachment_id]) for p in updated]
    realtime_broker.publish_event_nowait(
        trip_id=trip_id,
        event_type="poi.reordered",
        actor_user_id=uuid.UUID(current_user_id),
        payload={
            "moves": [
                {"poi_id": str(poi.attachment_id), "new_sort_order": poi.sort_order}
                for poi in updated
            ]
        },
        version=max((poi.version for poi in updated), default=None),
    )
    return Envelope.of(response)


@router.post("/{poi_id}/move", response_model=Envelope[PoiMoveResponse])
async def move_poi_endpoint(
    trip_id: uuid.UUID,
    poi_id: uuid.UUID,
    body: PoiMoveRequest,
    current_user_id: CurrentUserId,
    db: DbSession,
    if_match: Annotated[int, Header(alias="If-Match")],
) -> Envelope[PoiMoveResponse]:
    """장소 하나를 일자 안에서, 또는 다른 일자로 옮긴다(드래그 앤 드롭 한 번 = 호출 한 번)."""
    actor_id = uuid.UUID(current_user_id)
    await _trip_or_404(db, trip_id, actor_id)
    try:
        poi = await get_poi(db, attachment_id=poi_id, trip_id=trip_id)
        result = await move_poi(
            db,
            poi=poi,
            expected_version=if_match,
            day_index=body.day_index,
            before_poi_id=body.before_poi_id,
        )
    except PoiNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    except PoiMoveValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    except (PoiVersionConflictError, SortOrderConflictError) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    rise_sets = await poi_rise_sets(db, [result.poi, *result.changed])
    moved = _to_response(result.poi, rise_set=rise_sets[result.poi.attachment_id])
    changed = [_to_response(p, rise_set=rise_sets[p.attachment_id]) for p in result.changed]
    if result.changed:
        realtime_broker.publish_event_nowait(
            trip_id=trip_id,
            event_type="poi.moved",
            actor_user_id=actor_id,
            payload={
                "poi_id": str(result.poi.attachment_id),
                "from_day_index": result.from_day_index,
                "to_day_index": result.poi.day_index,
                "before_poi_id": str(body.before_poi_id) if body.before_poi_id else None,
                "moves": [
                    {
                        "poi_id": str(p.attachment_id),
                        "day_index": p.day_index,
                        "new_sort_order": p.sort_order,
                        "version": p.version,
                    }
                    for p in result.changed
                ],
            },
            version=result.poi.version,
        )
    return Envelope.of(
        PoiMoveResponse(poi=moved, from_day_index=result.from_day_index, changed=changed)
    )
