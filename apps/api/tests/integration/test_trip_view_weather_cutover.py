"""장소 조회 없이 저장 좌표로 여행 날씨를 만든다."""

import json
import uuid
from datetime import UTC, date, datetime
from typing import Any

import httpx
import pytest

from tests import weather_detail_fixtures as fx
from tests.integration.test_weather_detail_direct_api import _detail_client

pytestmark = pytest.mark.asyncio


async def _build_view(  # type: ignore[no-untyped-def]
    session_factory,
    *,
    pois: list[tuple[int, date, str | None, dict[str, Any]]],
    map_client: Any,
    weather_client: Any,
) -> dict[str, Any]:
    """`pois`: `(day_index, effective_date, feature_id, feature_snapshot)` 목록."""
    from app.models.poi import TripDayPoi
    from app.models.trip import Trip
    from app.models.trip_day import TripDay
    from app.models.user import User
    from app.services.feature_cache import feature_cache
    from app.services.trip_view_builder import build_trip_view

    feature_cache.clear()
    user_id = uuid.uuid4()
    trip_id = uuid.uuid4()
    now = datetime.now(UTC)
    days_by_index = {day_index: effective_date for day_index, effective_date, _fid, _snap in pois}
    async with session_factory() as db:
        db.add(
            User(
                user_id=user_id,
                email=f"trip_weather_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=now,
            )
        )
        await db.flush()
        trip = Trip(trip_id=trip_id, owner_user_id=user_id, title="T-363 테스트 여행")
        db.add(trip)
        db.add_all(
            [
                TripDay(trip_id=trip_id, day_index=day_index, date=effective_date)
                for day_index, effective_date in days_by_index.items()
            ]
        )
        await db.flush()
        db.add_all(
            [
                TripDayPoi(
                    trip_id=trip_id,
                    day_index=day_index,
                    sort_order=f"a{i:02d}",
                    feature_id=feature_id,
                    feature_snapshot=snapshot,
                    added_by_user_id=user_id,
                    currency="KRW",
                )
                for i, (day_index, _eff, feature_id, snapshot) in enumerate(pois)
            ]
        )
        await db.commit()
        await db.refresh(trip)
        view = await build_trip_view(
            db, trip=trip, kor_travel_map_client=map_client, weather_detail_client=weather_client
        )
    feature_cache.clear()
    return view


def _day(view: dict[str, Any], day_index: int) -> dict[str, Any]:
    return next(d for d in view["days"] if d["day_index"] == day_index)


@pytest.mark.parametrize("status", [200, 503, 404])
async def test_manual_and_saved_share_coordinates(session_factory: Any, status: int) -> None:
    def handle(r: httpx.Request) -> httpx.Response:
        if r.url.path.endswith("/resolve/batch"):
            assert json.loads(r.content)["coordinates"] == [{"lat": 37.5, "lon": 127.0}]
            item = (
                fx.resolve_body([fx.LOC_KMA], lat=37.5, lon=127.0)["data"]
                if status != 404
                else None
            )
            return httpx.Response(200, json={"data": {"items": [item]}})
        return httpx.Response(status, json=fx.batch_body([fx.kma_bundle()]))

    client, seen = _detail_client(handle)
    day = datetime.now(fx.KST).date()
    coords = {"lat": 37.5, "lon": 127.0}
    view = await _build_view(
        session_factory,
        pois=[
            (1, day, None, {"name": "장소", **coords}),
            (1, day, "f", {"name": "장소", "coord": coords}),
        ],
        map_client=None,
        weather_client=client,
    )
    d = _day(view, 1)
    states = d["weather_by_feature_id"]
    assert len(states) == 2 and any(key.startswith("poi:") for key in states)
    assert {r["state"] for r in states.values()} == {
        {200: "found", 503: "unavailable", 404: "no_data"}[status]
    }
    assert len(d["weather_cards"]) == int(status == 200)
    assert len(seen) == (3 if status == 404 else 2)
