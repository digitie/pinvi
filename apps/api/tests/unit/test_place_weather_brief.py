"""장소 예보 실제 배치 경로와 접근 제어. HTTP는 메모리 안에서만 처리한다."""

import json
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1 import place_weather_brief as api
from app.clients.kor_travel_weather_detail import (
    KorTravelWeatherDetailClient,
    get_optional_kor_travel_weather_detail_client,
)
from app.core.deps import get_current_user_id, get_db
from app.core.time import KST
from app.models.poi import TripDayPoi
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.schemas.place_weather_brief import PlaceWeather, PlaceWeatherBrief
from app.services.place_weather_brief import _fill, build_place_weather_brief, render_place_weather
from app.services.trip import TripPermissionError
from tests import weather_detail_fixtures as fx


def _poi(name: str) -> TripDayPoi:
    return TripDayPoi(
        attachment_id=uuid4(),
        day_index=1,
        feature_id=name,
        feature_snapshot={"name": name},
        cache_target_lat=37.5665,
        cache_target_lon=126.978,
    )


@pytest.mark.parametrize("stale", [False, True])
async def test_batch_weather_by_place_and_kst_noon(stale: bool) -> None:
    today = datetime.now(KST).date()
    target = today + timedelta(days=1)
    trip = Trip(trip_id=uuid4(), start_date=today)
    db = MagicMock(spec=AsyncSession)
    db.in_transaction.return_value = False
    db.get.return_value = TripDay(day_index=1, date=target)
    first, second, again, unknown = map(_poi, ["해변", "공원", "해변", "미정"])
    first.planned_arrival_at = datetime.fromisoformat(f"{target}T02:00:00Z")
    first.planned_departure_at = datetime.fromisoformat(f"{target}T04:00:00Z")
    again.planned_arrival_at = datetime.fromisoformat(f"{target}T06:00:00Z")
    unknown.cache_target_lat = None
    db.scalars.return_value = [first, second, again, unknown]

    def serve(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        if request.url.path.endswith("/resolve/batch"):
            (point,) = body["coordinates"]
            return httpx.Response(
                200, json={"data": {"items": [fx.resolve_body([fx.LOC_KMA], **point)["data"]]}}
            )
        assert "daily_summaries" not in body["sections"]
        group = fx.forecast_group(
            {"SKY": [1, 4, 1], "PTY": [0, 1, 0], "TMP": [0, 8, 9], "POP": [0, 80, None]},
            target_at=[f"{target}T{h}:00:00Z" for h in ("02", "03", "04")],
        )
        bundle = fx.kma_bundle()
        section = fx.forecast_section("short", groups=[group])
        section["freshness"]["stale"] = stale
        bundle["forecasts"] = {"short": section}
        return httpx.Response(200, json=fx.batch_body([bundle]))

    async with httpx.AsyncClient(
        base_url="http://weather.test", transport=httpx.MockTransport(serve)
    ) as http:
        brief = await build_place_weather_brief(
            db,
            trip=trip,
            day_index=1,
            client=KorTravelWeatherDetailClient(http, service_token=fx.TOKEN),
        )
    assert brief.date == target
    beach, park, missing = brief.places
    assert beach.times == ["11:00-13:00", "15:00"]
    assert park.times == []
    assert missing.morning is missing.afternoon is missing.daily is None
    if stale:
        assert beach.morning is beach.afternoon is None
        return
    assert beach.morning == park.morning and beach.morning
    assert beach.morning.icon == "sun"
    assert beach.morning.temperature_c == beach.morning.precipitation_probability == 0
    assert beach.afternoon and beach.afternoon.icon == "rain"
    text = render_place_weather(brief)
    assert "☀️ 11:00 맑음 0% 0°C" in text and "🌧️ 12:00 비 80%" in text


def test_daily_partial_and_limit() -> None:
    now = datetime.now(KST)
    places = [PlaceWeather(name=name, times=[]) for name in ["첫째", "둘째", "셋째", "넷째"]]
    for place, bucket, value in zip(
        places, ["daily", "morning", "afternoon", "morning"], [1, 1, 4, 3], strict=True
    ):
        metric = dict(
            valid_at=now,
            forecast_style="mid",
            timeline_bucket=bucket,
            metric_key="SKY",
            value_number=value,
            unit="code",
        )
        if place is places[-1]:
            metric["metric_key"] = "PTY"
        _fill(
            place,
            {"metrics": [metric, dict(metric, forecast_style="nowcast", value_number=2)]},
            now.date(),
        )
    text = render_place_weather(PlaceWeatherBrief(date=now.date(), places=places), limit=2)
    assert text.splitlines() == ["첫째 · 하루 ☀️ 맑음", "넷째 · 오전 🌨️ 눈 · 오후 미제공", "외 2곳"]


async def test_endpoint_access_and_date(monkeypatch: pytest.MonkeyPatch) -> None:
    app = FastAPI()
    app.include_router(api.router)
    db = MagicMock(spec=AsyncSession)
    trip = Trip(trip_id=uuid4(), start_date=datetime.now(KST).date())
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user_id] = lambda: str(uuid4())
    app.dependency_overrides[get_optional_kor_travel_weather_detail_client] = lambda: None
    access = AsyncMock(side_effect=TripPermissionError("권한 없음"))
    monkeypatch.setattr(api, "get_trip_access", access)
    url = f"/trips/{trip.trip_id}/days/2/weather/brief"
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://api.test"
    ) as http:
        assert (await http.get(url)).status_code == 403
        db.get.assert_not_called()
        access.side_effect = None
        access.return_value = (trip, "viewer")
        db.get.return_value = None
        assert (await http.get(url)).status_code == 404
        db.get.return_value = TripDay(day_index=2)
        db.scalars.return_value = []
        assert trip.start_date
        assert (await http.get(url)).json() == {
            "data": {"date": str(trip.start_date + timedelta(days=1)), "places": []}
        }
        trip.start_date = None
        assert (await http.get(url)).status_code == 422


def test_only_explicit_daily_extremes_and_no_observations() -> None:
    now = datetime.now(KST)
    place = PlaceWeather(name="산", times=[])
    metric = dict(
        valid_at=now, forecast_style="short", metric_key="TMN", value_number=0, unit="deg_c"
    )
    _fill(
        place,
        {
            "metrics": [
                metric,
                dict(metric, metric_key="TMX", value_number=8),
                dict(metric, forecast_style="observed", metric_key="TMP", value_number=10),
            ]
        },
        now.date(),
    )
    assert place.morning is place.afternoon is None
    assert place.daily and place.daily.label == "최저 0°C / 최고 8°C"
