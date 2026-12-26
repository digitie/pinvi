"""90일 넘게 유가 자료에 없는 주유소 — 지도·검색에서는 빼고, 상세와 저장한 장소에는 표시한다."""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import AsyncIterator
from typing import Any

import httpx
import pytest
import pytest_asyncio

from app.clients.kor_travel_geo import get_kor_travel_geo_client
from app.clients.kor_travel_map import (
    KorTravelMapUnavailable,
    get_kor_travel_map_client,
    get_optional_kor_travel_map_client,
)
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
_AT = f"{STATION['coord']['lon']},{STATION['coord']['lat']}"
NEAR = f"/transport/markers-near?points={_AT}&layers=fuel_station"
MARKERS = "/transport/markers-in-bounds?bbox=126.9,37.4,127.1,37.6&zoom=14&layers=fuel_station"


class _Map:
    """같은 이름의 주유소 두 곳 — 목록에 있는 것은 첫째뿐이다."""

    async def search_features(self, page_size: int = 10, **_kwargs: Any) -> dict[str, Any]:
        row = {"name": STATION["name"], "category": "06020000", "lon": 127.0, "lat": 37.5}
        rows = [{**row, "feature_id": PLACE_ID}, {**row, "feature_id": "other"}]
        return {"items": rows[:page_size]}

    async def features_nearby(self, **_kwargs: Any) -> dict[str, Any]:
        found = await self.search_features()
        return {"items": [{**row, "kind": "place"} for row in found["items"]]}

    async def categories(self, *, include_counts: bool = False) -> dict[str, Any]:
        return {"items": []}

    async def get_features(self, feature_ids: list[str], **_kwargs: Any) -> dict[str, Any]:
        raise KorTravelMapUnavailable("저장한 이름으로 보인다")

    async def get_feature(self, feature_id: str, **_kwargs: Any) -> dict[str, Any]:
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
    if path.endswith(("/fuel-stations", "/fuel-stations/near-batch")):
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
        get_optional_kor_travel_map_client: _Map,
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

    async def near() -> int:
        layer = (await client.get(NEAR, cookies=cookies)).json()["data"]["layers"][0]
        assert layer["status"] == "ok"
        return len(layer["items"])

    async def read() -> tuple[int, bool]:
        layer = (await client.get(MARKERS, cookies=cookies)).json()["data"]["layers"][0]
        assert layer["status"] == "ok"
        data = (await client.get(detail, cookies=cookies)).json()["data"]
        return len(layer["items"]), data["operation_unconfirmed"]

    assert (await read(), await near()) == ((1, False), 1)
    await _load(holder)
    assert (await read(), await near()) == ((0, True), 0)


async def test_nearby_hides_the_station_when_fuel_is_asked(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    grant_location_consent: Any,
    holder: UnobservedFuelStations,
) -> None:
    await grant_location_consent(verified_user[0])
    cookies = auth_cookies(verified_user[0])

    async def nearby() -> list[str]:
        url = "/features/nearby?lon=127.0&lat=37.5&radius_m=500&category=06020000"
        resp = await client.get(url, cookies=cookies)
        assert resp.status_code == 200, resp.text
        return [row["feature_id"] for row in resp.json()["data"]]

    assert await nearby() == [PLACE_ID, "other"]
    await _load(holder)
    assert await nearby() == ["other"]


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


async def _save(client: Any, cookies: Any, *places: str) -> str:
    """같은 이름의 주유소를 담은 여행을 만들고 ID를 준다."""
    trip = await client.post(
        "/trips",
        json={"title": "주유소 여행", "start_date": "2027-02-01", "end_date": "2027-02-01"},
        cookies=cookies,
    )
    assert trip.status_code == 201, trip.text
    trip_id = str(trip.json()["data"]["trip_id"])
    for index, place in enumerate(places):
        saved = await client.post(
            f"/trips/{trip_id}/pois",
            json={
                "day_index": 1,
                "sort_order": f"a{index}",
                "feature_id": place,
                "feature_snapshot": {"name": STATION["name"], "coord": {"lon": 127.0, "lat": 37.5}},
            },
            cookies=cookies,
        )
        assert saved.status_code == 201, saved.text
    return trip_id


async def test_search_hides_the_place_but_keeps_the_saved_one(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, holder: UnobservedFuelStations
) -> None:
    cookies = auth_cookies(verified_user[0])
    await _save(client, cookies, PLACE_ID)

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
    # 하나만 달라고 해도 숨긴 자리를 다음 결과로 채운다.
    one = await client.get(f"/search?q={STATION['name']}&limit=1", cookies=cookies)
    assert [r["feature_id"] for r in one.json()["data"]["results"] if r["source"] == "feature"] == [
        "other"
    ]


async def test_saved_station_is_marked_in_the_trip_and_the_shared_trip(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, holder: UnobservedFuelStations
) -> None:
    cookies = auth_cookies(verified_user[0])
    other = str(uuid.UUID(int=0xF002))
    trip_id = await _save(client, cookies, PLACE_ID, other)
    share = await client.post(f"/trips/{trip_id}/share-tokens", json={}, cookies=cookies)
    assert share.status_code == 201, share.text
    token = share.json()["data"]["url"].rsplit("/", 1)[-1]

    async def marks(path: str, **kwargs: Any) -> dict[str, bool]:
        resp = await client.get(path, **kwargs)
        assert resp.status_code == 200, resp.text
        pois = resp.json()["data"]["days"][0]["pois"]
        return {poi["feature_id"]: poi["operation_unconfirmed"] for poi in pois}

    shared = f"/trips/{trip_id}/shared/{token}"
    unmarked = {PLACE_ID: False, other: False}
    assert await marks(f"/trips/{trip_id}", cookies=cookies) == unmarked
    await _load(holder)
    # 처음 연 조회는 확인을 기다리지 않는다. 배경에서 확인이 끝나면 다음 조회에 나온다.
    await marks(shared)
    await asyncio.gather(*holder._tasks)
    # 이름이 같은 다른 주유소에는 붙지 않는다. 공유 화면은 로그인 없이도 같은 값을 받는다.
    marked = {PLACE_ID: True, other: False}
    assert await marks(shared) == marked
    assert await marks(f"/trips/{trip_id}", cookies=cookies) == marked
