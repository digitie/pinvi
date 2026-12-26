"""저장 좌표 새로고침과 권한·쿨다운 검증."""

from __future__ import annotations

import json
import uuid
from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta
from typing import Any
from unittest.mock import AsyncMock

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import select

from app.clients.kor_travel_weather_detail import (
    create_kor_travel_weather_detail_client,
    get_optional_kor_travel_weather_detail_client,
)
from app.core.config import Settings, settings
from app.main import app
from app.models.poi import TripDayPoi
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.models.weather_location_link import WeatherLocationLink
from tests import weather_detail_fixtures as detail
from tests import weather_map_fixtures as fx
from tests.integration.test_weather_detail_direct_api import _detail_client

pytestmark = pytest.mark.asyncio

_LAT, _LON = 37.5665, 126.978


@pytest.fixture(autouse=True)
def _restore() -> Iterator[None]:
    yield
    app.dependency_overrides.pop(get_optional_kor_travel_weather_detail_client, None)


def _install(status: int = 200) -> list[httpx.Request]:
    def handle(req: httpx.Request) -> httpx.Response:
        assert req.url.path == "/v1/service/weather/resolve/batch"
        body = json.loads(req.content)
        items = [
            detail.resolve_body([fx.LOC_KMA], **point, radius_m=body["radius_m"])["data"]
            if status == 200
            else None
            for point in body["coordinates"]
        ]
        return httpx.Response(503 if status == 503 else 200, json={"data": {"items": items}})

    client, seen = _detail_client(handle)
    app.dependency_overrides[get_optional_kor_travel_weather_detail_client] = lambda: (
        client if status else None
    )
    return seen


async def _seed(
    session_factory: Any,
    owner_id: str,
    *,
    pois: list[tuple[str | None, bool]],
    day: date = date(2026, 11, 20),
) -> tuple[uuid.UUID, list[uuid.UUID]]:
    """1일차에 `(feature_id, 좌표 있음)` 장소들을 둔다."""
    trip_id = uuid.uuid4()
    owner = uuid.UUID(owner_id)
    async with session_factory() as db:
        db.add(Trip(trip_id=trip_id, owner_user_id=owner, title="날씨 새로고침"))
        db.add(TripDay(trip_id=trip_id, day_index=1, date=day))
        await db.flush()
        rows = [
            TripDayPoi(
                trip_id=trip_id,
                day_index=1,
                sort_order=f"a{i:02d}",
                feature_id=feature_id,
                feature_snapshot=(
                    {"title": "장소", "coord": {"lon": _LON, "lat": _LAT}}
                    if with_coord
                    else {"title": "좌표 없음"}
                ),
                added_by_user_id=owner,
                currency="KRW",
            )
            for i, (feature_id, with_coord) in enumerate(pois)
        ]
        db.add_all(rows)
        await db.commit()
        return trip_id, [row.attachment_id for row in rows]


async def _stale_map_link(session_factory: Any, feature_id: str, *, age: timedelta) -> None:
    async with session_factory() as db:
        db.add(
            WeatherLocationLink(
                feature_id=feature_id,
                location_id="kma-old-anchor",
                source_location_ids=["kma-old-anchor"],
                lat=_LAT,
                lon=_LON,
                distance_km=1.0,
                measurement_point={"resolved_via": "kor_travel_map", "selection_version": 2},
                resolved_at=datetime.now(UTC) - age,
                stale=False,
            )
        )
        await db.commit()


async def _link(session_factory: Any, feature_id: str) -> WeatherLocationLink | None:
    async with session_factory() as db:
        return await db.scalar(
            select(WeatherLocationLink).where(WeatherLocationLink.feature_id == feature_id)
        )


def _url(trip_id: uuid.UUID) -> str:
    return f"/trips/{trip_id}/days/1/weather/refresh"


async def test_weather_reresolves_cached_link_then_cools_down(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any
) -> None:
    seen = _install()
    user_id, _ = verified_user
    feature_id = f"f_refresh_{uuid.uuid4().hex[:8]}"
    trip_id, _ = await _seed(
        session_factory, user_id, pois=[(feature_id, True), (None, True), ("f_nocoord", False)]
    )
    # 이전 배포에서 하루 전 해석된 행도 갱신한다.
    await _stale_map_link(session_factory, feature_id, age=timedelta(days=1))

    resp = await client.post(_url(trip_id), json={}, cookies=auth_cookies(user_id))
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["refreshed"] == 2
    assert data["skipped"] == 1
    assert data["cooldown"] == 0 and data["failed"] == 0 and data["no_data"] == 0
    assert data["retry_after_seconds"] is None
    assert len(seen) == 1
    row = await _link(session_factory, feature_id)
    assert row is not None
    assert row.location_id == fx.LOC_KMA
    assert datetime.now(UTC) - row.resolved_at < timedelta(seconds=30)

    again = await client.post(_url(trip_id), cookies=auth_cookies(user_id))
    assert again.status_code == 200, again.text
    data = again.json()["data"]
    assert data["refreshed"] == 0 and data["cooldown"] == 2
    assert 1 <= data["retry_after_seconds"] <= 60
    assert len(seen) == 1  # 쿨다운 중엔 Weather를 부르지 않는다


async def test_single_poi_and_error_outcomes(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any
) -> None:
    user_id, _ = verified_user
    f_a, f_b = f"f_a_{uuid.uuid4().hex[:8]}", f"f_b_{uuid.uuid4().hex[:8]}"
    trip_id, (poi_a, _poi_b) = await _seed(
        session_factory, user_id, pois=[(f_a, True), (f_b, True)]
    )

    _install(404)
    resp = await client.post(
        _url(trip_id), json={"poi_id": str(poi_a)}, cookies=auth_cookies(user_id)
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert (data["refreshed"], data["no_data"], data["skipped"]) == (0, 1, 0)
    assert await _link(session_factory, f_a) is None
    assert await _link(session_factory, f_b) is None  # 다른 장소는 건드리지 않는다

    _install(503)
    resp = await client.post(_url(trip_id), cookies=auth_cookies(user_id))
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"]["failed"] == 2

    missing = await client.post(
        _url(trip_id), json={"poi_id": str(uuid.uuid4())}, cookies=auth_cookies(user_id)
    )
    assert missing.status_code == 404


async def test_non_member_is_forbidden_and_missing_token_is_503(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any
) -> None:
    from app.models.user import User

    user_id, _ = verified_user
    trip_id, _ = await _seed(session_factory, user_id, pois=[(f"f_{uuid.uuid4().hex[:8]}", True)])
    stranger = uuid.uuid4()
    async with session_factory() as db:
        db.add(
            User(
                user_id=stranger,
                email=f"wxr_{uuid.uuid4().hex[:8]}@pinvi.test",
                status="active",
                email_verified_at=datetime.now(UTC),
            )
        )
        await db.commit()
    seen = _install()
    denied = await client.post(_url(trip_id), cookies=auth_cookies(str(stranger)))
    assert denied.status_code == 403
    assert len(seen) == 0

    _install(0)
    unavailable = await client.post(_url(trip_id), cookies=auth_cookies(user_id))
    assert unavailable.status_code == 503
    assert unavailable.json()["error"]["code"] == "WEATHER_SERVICE_UNAVAILABLE"


async def test_conflicting_feature_coordinates_share_cooldown_with_each_single_refresh(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any
) -> None:
    seen = _install()
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    feature = f"f_{uuid.uuid4().hex}"
    trip_id, ids = await _seed(session_factory, user_id, pois=[(feature, True)] * 3)
    async with session_factory() as db:
        row = await db.get(TripDayPoi, ids[1])
        row.feature_snapshot = {"coord": {"lat": 36, "lon": 127}}
        await db.commit()
    result = await client.post(_url(trip_id), json={}, cookies=cookies)
    assert result.status_code == 200
    assert result.json()["data"]["refreshed"] == 2
    assert len(seen) == 1
    assert json.loads(seen[0].content)["coordinates"] == [
        {"lat": 36, "lon": 127},
        {"lat": _LAT, "lon": _LON},
    ]
    for poi_id in reversed(ids):
        retry = await client.post(_url(trip_id), json={"poi_id": str(poi_id)}, cookies=cookies)
        assert retry.status_code == 200
        assert retry.json()["data"]["cooldown"] == 1
    assert len(seen) == 1
    assert await _link(session_factory, feature) is None


@pytest.mark.parametrize("invalid", ["가", "\x00", "\x7f"], ids=["unicode", "nul", "del"])
async def test_invalid_weather_header_isolated_from_trip(
    client: Any,
    session_factory: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    invalid: str,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    owner, _ = verified_user
    trip_id, _ = await _seed(
        session_factory, owner, pois=[(None, True)], day=datetime.now(detail.KST).date()
    )
    config = Settings(
        _env_file=None,
        pinvi_environment="test",
        pinvi_kor_travel_weather_base_url="http://weather.test",
        pinvi_kor_travel_weather_service_token=SecretStr(
            f"synthetic-weather-prefix{invalid}suffix"
        ),
    )
    weather = create_kor_travel_weather_detail_client(config)
    assert weather is not None
    send = AsyncMock(side_effect=AssertionError("unexpected weather request"))
    monkeypatch.setattr(weather._http, "send", send)
    monkeypatch.setattr(settings, "pinvi_kor_travel_weather_map_markers_enabled", True)
    app.dependency_overrides[get_optional_kor_travel_weather_detail_client] = lambda: weather
    try:
        trip = await client.get(f"/trips/{trip_id}", cookies=auth_cookies(owner))
        markers = await client.get(
            "/weather/markers-in-bounds?bbox=126.9,37.4,127.1,37.6&zoom=10",
            cookies=auth_cookies(owner),
        )
    finally:
        await weather.aclose()
    send.assert_not_called()
    assert "synthetic-weather-prefix" not in trip.text + markers.text + caplog.text
    assert markers.status_code == 503
    assert trip.status_code == 200
    [day] = trip.json()["data"]["days"]
    assert day["weather_cards"] == {}
    assert list(day["weather_by_feature_id"].values()) == [{"state": "unavailable"}]
