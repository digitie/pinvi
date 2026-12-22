"""90일 넘게 유가 자료에 없는 주유소 — 지도·검색에서는 빼고, 상세와 저장한 장소에는 표시한다."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from typing import Any

import httpx
import pytest
import pytest_asyncio

from app.clients.kor_travel_geo import get_kor_travel_geo_client
from app.clients.kor_travel_map import get_kor_travel_map_client
from app.clients.kor_travel_transport import (
    KorTravelTransportClient,
    get_optional_kor_travel_transport_client,
)
from app.clients.kor_travel_transport_state import TransportStateClient
from app.core.config import settings
from app.main import app
from app.services.fuel_unobserved import UnobservedFuelStations, get_unobserved_fuel_stations
from tests import transport_state_fixtures as fx

pytestmark = pytest.mark.asyncio

STATION = fx.item("fuel-stations")
PLACE_ID = str(uuid.UUID(int=0xF001))
REF = {
    "kind": "fuel_station",
    "natural_key": STATION["natural_key"],
    "state_feature_id": STATION["feature_id"],
}
OTHER_REF = {**REF, "natural_key": "A0000001", "state_feature_id": "f_global_p_other"}
MARKERS = "/transport/markers-in-bounds?bbox=126.9,37.4,127.1,37.6&zoom=14&layers=fuel_station"


class _Map:
    """같은 이름의 주유소 두 곳 — 목록에 있는 것은 첫째뿐이다."""

    async def search_features(self, **_kwargs: Any) -> dict[str, Any]:
        row = {"name": STATION["name"], "category": "06020000", "lon": 127.0, "lat": 37.5}
        return {"items": [{**row, "feature_id": PLACE_ID}, {**row, "feature_id": "other"}]}

    async def features_nearby(self, **_kwargs: Any) -> dict[str, Any]:
        found = await self.search_features()
        return {"items": [{**row, "kind": "place"} for row in found["items"]]}

    async def categories(self, *, include_counts: bool = False) -> dict[str, Any]:
        return {"items": []}

    async def get_feature(self, feature_id: str) -> dict[str, Any]:
        return {
            "feature_id": feature_id,
            "kind": "place",
            "name": STATION["name"],
            "category": "06020000",
            "transport_ref": REF if feature_id == PLACE_ID else OTHER_REF,
        }


class _Geo:
    async def search(self, **_kwargs: Any) -> dict[str, Any]:
        return {"candidates": []}


def _transport(request: httpx.Request) -> httpx.Response:
    path = request.url.path
    if path.endswith("/unobserved"):
        gone = {
            **fx.UNOBSERVED_STATION,
            **{k: STATION[k] for k in ("feature_id", "natural_key", "name")},
        }
        return httpx.Response(200, json=fx.unobserved_body([gone]))
    if path.endswith("/fuel-stations"):
        return httpx.Response(200, json=fx.list_body("fuel-stations"))
    return httpx.Response(200, json=fx.detail_body("fuel-stations"))


@pytest_asyncio.fixture
async def holder(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[UnobservedFuelStations]:
    monkeypatch.setattr(settings, "pinvi_kor_travel_map_transport_enabled", True)
    transport = KorTravelTransportClient(
        httpx.AsyncClient(
            base_url="http://transport.test", transport=httpx.MockTransport(_transport)
        ),
        service_token="svc",
    )
    stations = UnobservedFuelStations()
    overrides = {
        get_optional_kor_travel_transport_client: lambda: transport,
        get_kor_travel_map_client: _Map,
        get_kor_travel_geo_client: _Geo,
        get_unobserved_fuel_stations: lambda: stations,
    }
    app.dependency_overrides.update(overrides)
    try:
        yield stations
    finally:
        for dependency in overrides:
            app.dependency_overrides.pop(dependency, None)
        await transport.aclose()


async def _load(stations: UnobservedFuelStations) -> None:
    client = app.dependency_overrides[get_optional_kor_travel_transport_client]()
    assert await stations.refresh(TransportStateClient(client))


async def test_marker_is_hidden_and_direct_detail_is_marked(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, holder: UnobservedFuelStations
) -> None:
    cookies = auth_cookies(verified_user[0])
    detail = f"/transport/fuel-stations/{STATION['feature_id']}"

    async def read() -> tuple[int, bool]:
        layer = (await client.get(MARKERS, cookies=cookies)).json()["data"]["layers"][0]
        assert layer["status"] == "ok"
        data = (await client.get(detail, cookies=cookies)).json()["data"]
        return len(layer["items"]), data["operation_unconfirmed"]

    assert await read() == (1, False)
    await _load(holder)
    assert await read() == (0, True)


async def test_detail_card_is_marked(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, holder: UnobservedFuelStations
) -> None:
    await _load(holder)
    cookies = auth_cookies(verified_user[0])

    async def marked(feature_id: str) -> bool:
        resp = await client.get(f"/features/{feature_id}/detail-card", cookies=cookies)
        assert resp.status_code == 200, resp.text
        return bool(resp.json()["data"]["operation_unconfirmed"])

    assert await marked(PLACE_ID) is True
    # 이름이 같은 다른 주유소에는 붙지 않는다.
    assert await marked("other") is False


async def test_search_hides_the_place_but_keeps_the_saved_one(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, holder: UnobservedFuelStations
) -> None:
    cookies = auth_cookies(verified_user[0])
    trip = await client.post(
        "/trips",
        json={"title": "주유소 여행", "start_date": "2027-02-01", "end_date": "2027-02-01"},
        cookies=cookies,
    )
    assert trip.status_code == 201, trip.text
    trip_id = trip.json()["data"]["trip_id"]
    saved = await client.post(
        f"/trips/{trip_id}/pois",
        json={
            "day_index": 1,
            "sort_order": "a0",
            "feature_id": PLACE_ID,
            "feature_snapshot": {"name": STATION["name"], "coord": {"lon": 127.0, "lat": 37.5}},
        },
        cookies=cookies,
    )
    assert saved.status_code == 201, saved.text

    async def search() -> list[tuple[str, str, bool]]:
        resp = await client.get(f"/search?q={STATION['name']}", cookies=cookies)
        assert resp.status_code == 200, resp.text
        return [
            (row["source"], row["feature_id"], row["operation_unconfirmed"])
            for row in resp.json()["data"]["results"]
        ]

    before = [("feature", PLACE_ID, False), ("feature", "other", False)]
    assert await search() == [*before, ("my_poi", PLACE_ID, False)]
    await _load(holder)
    assert await search() == [("feature", "other", False), ("my_poi", PLACE_ID, True)]
