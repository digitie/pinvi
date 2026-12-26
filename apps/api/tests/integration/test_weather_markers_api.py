"""영역 관측 API 시험."""

from __future__ import annotations

from typing import Any

import pytest

from app.clients.kor_travel_weather_detail import get_optional_kor_travel_weather_detail_client
from app.core.config import settings
from app.main import app
from tests import weather_detail_fixtures as fx

pytestmark = pytest.mark.asyncio

_BBOX = "126.9,37.4,127.1,37.6"


class _FakeWeatherClient:
    def __init__(self) -> None:
        self.calls: list[dict[str, Any]] = []

    async def markers(self, **kwargs: Any) -> dict[str, Any]:
        self.calls.append(kwargs)
        return fx.marker_body(
            [
                fx.service_marker(
                    "loc-1", lat=37.5, lon=127.0, observations=[fx.observation("T1H", 23.5)]
                )
            ]
        )["data"]


def _override(weather_client: Any) -> None:
    app.dependency_overrides[get_optional_kor_travel_weather_detail_client] = lambda: weather_client


def _clear() -> None:
    app.dependency_overrides.pop(get_optional_kor_travel_weather_detail_client, None)


@pytest.fixture(autouse=True)
def _reset_flag() -> Any:
    original = settings.pinvi_kor_travel_weather_map_markers_enabled
    yield
    settings.pinvi_kor_travel_weather_map_markers_enabled = original


async def test_flag_off_returns_empty_without_calling_client(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _email = verified_user
    settings.pinvi_kor_travel_weather_map_markers_enabled = False
    weather_client = _FakeWeatherClient()
    _override(weather_client)
    try:
        resp = await client.get(
            f"/weather/markers-in-bounds?bbox={_BBOX}&zoom=10",
            cookies=auth_cookies(user_id),
        )
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["items"] == []
    assert data["zoom"] == 10
    assert weather_client.calls == []


async def test_flag_on_returns_markers_with_temperature(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _email = verified_user
    settings.pinvi_kor_travel_weather_map_markers_enabled = True
    weather_client = _FakeWeatherClient()
    _override(weather_client)
    try:
        resp = await client.get(
            f"/weather/markers-in-bounds?bbox={_BBOX}&zoom=10&limit=30",
            cookies=auth_cookies(user_id),
        )
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert len(data["items"]) == 1
    marker = data["items"][0]
    assert marker["location_id"] == "loc-1"
    assert "feature_id" not in marker
    assert marker["temperature_c"] == 23.5
    assert marker["condition"] == "cloudy"
    assert marker["coord"] == {"lon": 127.0, "lat": 37.5}
    assert len(weather_client.calls) == 1
    assert weather_client.calls[0]["limit"] == 30


async def test_flag_on_zoom_below_threshold_returns_empty_without_calling_nearby(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _email = verified_user
    settings.pinvi_kor_travel_weather_map_markers_enabled = True
    weather_client = _FakeWeatherClient()
    _override(weather_client)
    try:
        resp = await client.get(
            f"/weather/markers-in-bounds?bbox={_BBOX}&zoom=5",
            cookies=auth_cookies(user_id),
        )
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    assert resp.json()["data"]["items"] == []
    assert weather_client.calls == []


async def test_flag_on_without_weather_client_returns_503(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _email = verified_user
    settings.pinvi_kor_travel_weather_map_markers_enabled = True
    _override(None)
    try:
        resp = await client.get(
            f"/weather/markers-in-bounds?bbox={_BBOX}&zoom=10",
            cookies=auth_cookies(user_id),
        )
    finally:
        _clear()

    assert resp.status_code == 503
    assert resp.json()["error"]["code"] == "WEATHER_SERVICE_UNAVAILABLE"


async def test_invalid_bbox_returns_400(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _email = verified_user
    resp = await client.get(
        "/weather/markers-in-bounds?bbox=not-a-bbox&zoom=10",
        cookies=auth_cookies(user_id),
    )

    assert resp.status_code == 400
    assert resp.json()["error"]["code"] == "VALIDATION_ERROR"


async def test_zoom_out_of_range_returns_422(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    user_id, _email = verified_user
    resp = await client.get(
        f"/weather/markers-in-bounds?bbox={_BBOX}&zoom=3",
        cookies=auth_cookies(user_id),
    )

    assert resp.status_code == 422


async def test_mismatched_feature_returns_unavailable_without_echo(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    class BrokenClient(_FakeWeatherClient):
        async def markers(self, **kwargs: Any) -> dict[str, Any]:
            data = await super().markers(**kwargs)
            data["items"][0]["location_id"] = "mismatched-station"
            return data

    settings.pinvi_kor_travel_weather_map_markers_enabled = True
    _override(BrokenClient())
    try:
        resp = await client.get(
            f"/weather/markers-in-bounds?bbox={_BBOX}&zoom=10",
            cookies=auth_cookies(verified_user[0]),
        )
    finally:
        _clear()
    assert resp.status_code == 503
    assert "mismatched-station" not in resp.text
