"""내 차 — `docs/api/my-car.md`. 허용한 계정이 아니면 모두 404다."""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import RedirectResponse

from app.clients.bluelink import BluelinkError
from app.core.deps import CurrentUserId, DbSession
from app.models.user import User
from app.schemas.envelope import Envelope
from app.schemas.my_car import (
    CarCompleteRequest,
    CarConnectRequest,
    CarConnectResponse,
    CarVehicleUpdateRequest,
    MyCarResponse,
)
from app.services import my_car as service

router = APIRouter(tags=["my-car"])


def _not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail={"code": "RESOURCE_NOT_FOUND", "message": "Not found."},
    )


async def _car_user_id(current_user_id: CurrentUserId, db: DbSession) -> uuid.UUID:
    user = await db.get(User, uuid.UUID(current_user_id))
    if user is None or not service.car_allowed(user):
        raise _not_found()
    return user.user_id


CarUserId = Annotated[uuid.UUID, Depends(_car_user_id)]


@router.get("/users/me/car", response_model=Envelope[MyCarResponse])
async def get_my_car(user_id: CarUserId, db: DbSession) -> Envelope[MyCarResponse]:
    return Envelope.of(await service.my_car(db, user_id=user_id))


@router.post("/users/me/car/connect", response_model=Envelope[CarConnectResponse])
async def connect_my_car(
    body: CarConnectRequest, user_id: CarUserId, db: DbSession
) -> Envelope[CarConnectResponse]:
    url = await service.start_connect(db, user_id=user_id, return_to=body.return_to)
    return Envelope.of(CarConnectResponse(authorize_url=url))


@router.get("/auth/bluelink/callback", response_class=RedirectResponse, status_code=303)
async def bluelink_callback(
    db: DbSession, code: str | None = None, state: str | None = None
) -> RedirectResponse:
    """현대자동차가 돌려보내는 곳. 토큰은 연결을 시작한 사용자가 돌아온 뒤에 받는다."""
    url = await service.receive_callback(db, state=state, code=code)
    if url is None:
        raise _not_found()
    return RedirectResponse(
        url,
        status_code=303,
        headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"},
    )


@router.post("/users/me/car/complete", response_model=Envelope[MyCarResponse])
async def complete_my_car(
    body: CarCompleteRequest, user_id: CarUserId, db: DbSession
) -> Envelope[MyCarResponse]:
    try:
        return Envelope.of(
            await service.complete_connect(db, user_id=user_id, handoff=body.connect)
        )
    except service.CarLinkExpiredError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "CAR_LINK_EXPIRED",
                "message": "연결 시간이 지났습니다. 처음부터 다시 연결해 주세요.",
            },
        ) from exc
    except BluelinkError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "CAR_LINK_FAILED",
                "message": "현대자동차에 연결하지 못했습니다. 잠시 뒤 다시 연결해 주세요.",
            },
        ) from exc


@router.post("/users/me/car/refresh", response_model=Envelope[MyCarResponse])
async def refresh_my_car(user_id: CarUserId, db: DbSession) -> Envelope[MyCarResponse]:
    try:
        return Envelope.of(await service.refresh_my_car(db, user_id=user_id))
    except service.CarNotConnectedError as exc:
        raise _not_found() from exc
    except service.CarRefreshTooSoonError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={
                "code": "CAR_REFRESH_TOO_SOON",
                "message": "방금 읽었습니다. 1분 뒤에 다시 읽어 주세요.",
            },
            headers={"Retry-After": str(exc.retry_after)},
        ) from exc


@router.patch("/users/me/car/vehicles/{vehicle_id}", response_model=Envelope[MyCarResponse])
async def update_my_car_vehicle(
    vehicle_id: uuid.UUID, body: CarVehicleUpdateRequest, user_id: CarUserId, db: DbSession
) -> Envelope[MyCarResponse]:
    try:
        return Envelope.of(
            await service.update_vehicle(db, user_id=user_id, vehicle_id=vehicle_id, body=body)
        )
    except service.CarNotFoundError as exc:
        raise _not_found() from exc


@router.delete("/users/me/car", status_code=status.HTTP_204_NO_CONTENT)
async def disconnect_my_car(user_id: CarUserId, db: DbSession) -> Response:
    await service.disconnect(db, user_id=user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
