"""알림에서 연 여행일의 현재 접근권과 일정을 다시 확인한다."""

import uuid

from fastapi import APIRouter, HTTPException

from app.clients.kor_travel_weather_detail import OptionalKorTravelWeatherDetailClientDep
from app.core.deps import CurrentUserId, DbSession
from app.schemas.envelope import Envelope
from app.schemas.place_weather_brief import PlaceWeatherBrief
from app.services.place_weather_brief import build_place_weather_brief
from app.services.trip import (
    TripNotFoundError,
    TripPermissionError,
    TripValidationError,
    get_trip_access,
)

router = APIRouter(prefix="/trips", tags=["trips"])


@router.get("/{trip_id}/days/{day_index}/weather/brief")
async def get_place_weather_brief(
    trip_id: uuid.UUID,
    day_index: int,
    current_user_id: CurrentUserId,
    db: DbSession,
    client: OptionalKorTravelWeatherDetailClientDep,
) -> Envelope[PlaceWeatherBrief]:
    try:
        trip, _ = await get_trip_access(db, trip_id=trip_id, user_id=uuid.UUID(current_user_id))
        brief = await build_place_weather_brief(db, trip=trip, day_index=day_index, client=client)
    except (TripNotFoundError, TripPermissionError, TripValidationError) as exc:
        status = (
            404
            if isinstance(exc, TripNotFoundError)
            else 403
            if isinstance(exc, TripPermissionError)
            else 422
        )
        raise HTTPException(
            status_code=status, detail={"code": exc.code, "message": str(exc)}
        ) from exc
    return Envelope.of(brief)
