"""숲·산 장소를 kor-travel-forest에서 읽는다(ADR-088) — client, Map 결과와 합치기, 장애 때의 동작."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Callable
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock
from uuid import UUID

import httpx
import pytest
from pydantic import SecretStr, ValidationError

from app.api.v1 import features as features_api
from app.api.v1 import search as search_api
from app.clients.kor_travel_forest import (
    MAX_BATCH_IDS,
    MAX_IN_BOUNDS,
    MAX_QUERY_LENGTH,
    MAX_SEARCH,
    SERVICE_TOKEN_HEADER,
    ForestPlace,
    KorTravelForestClient,
    KorTravelForestUnavailable,
    create_kor_travel_forest_client,
)
from app.clients.kor_travel_map import KorTravelMapFeatureNotFound, KorTravelMapUnavailable
from app.core.config import Settings
from app.schemas.feature import PlaceDetailCard
from app.services import forest_places
from app.services.category_labels import CategoryLabels
from app.services.feature_detail import build_detail_card
from app.services.feature_selection import FeatureSelection, selects
from app.services.forest_places import (
    ForestPlaces,
    merge_areas,
    merge_items,
    merge_search,
    overlay,
    read_feature,
    to_feature,
    to_summary,
    trip_card,
)
from app.services.fuel_unobserved import UnobservedFuelStations
from tests.openapi_subset import json_types, schema_errors

FOREST = "01a161cc-0000-7000-8000-000000000001"
TRAIL = "01a161cc-0000-7000-8000-000000000002"
OTHER = "01a161cc-0000-7000-8000-000000000009"
TOKEN = "fixture-" * 5

SPEC = json.loads(
    (Path(__file__).parents[1] / "contract" / "kor-travel-forest-openapi.json").read_text("utf-8")
)
Handler = Callable[[httpx.Request], Any]


def _raw(place_id: str = FOREST, **over: Any) -> dict[str, Any]:
    return {
        "place_id": place_id,
        "dataset": "krforest_recreation_forests",
        "kind": "place",
        "category": "03060100",
        "name": "산음자연휴양림",
        "latitude": 37.6,
        "longitude": 127.57,
        "region_name": "경기도",
        "address": "경기도 양평군 단월면 고북길 347",
        "phone_number": "031-774-8133",
        "homepage_url": "https://forest.example",
        "operating_status": None,
        "attribution": "산림청",
        "source_url": "https://source.example",
        "has_geometry": False,
        "revision": 3,
        "attributes": {
            "entrance_fee": "0원",
            "main_facilities": "야영장+산책로",
            "capacity": "300",
            "accommodation_available": "N",
            "reference_date": "2026-08-01",
        },
        "changed_at": "2026-12-23T01:00:00Z",
        "retired_at": None,
        **over,
    }


def _trail(**over: Any) -> dict[str, Any]:
    return _raw(
        TRAIL,
        **{
            "dataset": "knps_trails",
            "kind": "route",
            "category": "01020000",
            "name": "백운대코스",
            "address": None,
            "phone_number": None,
            "homepage_url": None,
            "attributes": {"length_meters": 3400, "duration_minutes": 120, "difficulty": "어려움"},
            **over,
        },
    )


def _place(raw: dict[str, Any] | None = None) -> ForestPlace:
    return ForestPlace.model_validate(raw or _raw())


def _client(handler: Handler, **kwargs: Any) -> KorTravelForestClient:
    http = httpx.AsyncClient(base_url="http://forest.test", transport=httpx.MockTransport(handler))
    return KorTravelForestClient(http, service_token=TOKEN, **kwargs)


class _Forest:
    """요청을 기록하고 정한 장소를 돌려주는 가짜 forest."""

    def __init__(self, *places: dict[str, Any], status: int = 200) -> None:
        self.places = {place["place_id"]: place for place in places}
        self.status = status
        self.requests: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if self.status != 200:
            return httpx.Response(self.status, text="down")
        if request.url.path.endswith("/batch"):
            ids = request.url.params.get_list("id")
            items = [{"requested_id": key, "place": self.places.get(key)} for key in ids]
            return httpx.Response(200, json={"items": items})
        return httpx.Response(200, json={"items": list(self.places.values()), "truncated": False})


class _Map:
    def __init__(self, feature: Any = None, *, delay: float = 0.0, **surfaces: Any) -> None:
        self.feature, self.delay, self.surfaces = feature, delay, surfaces

    async def _answer(self, value: Any) -> Any:
        await asyncio.sleep(self.delay)
        if isinstance(value, Exception):
            raise value
        return value

    async def get_feature(self, feature_id: str, **_: Any) -> Any:
        return await self._answer(self.feature)

    async def features_in_bounds(self, **_: Any) -> Any:
        return await self._answer(self.surfaces["bounds"])

    async def search_features(self, **_: Any) -> Any:
        return await self._answer(self.surfaces["search"])

    async def get_feature_containing_areas(self, feature_id: str, **_: Any) -> Any:
        return await self._answer(self.surfaces["areas"])

    async def categories(self) -> dict[str, Any]:
        return {"items": []}


def _map_feature(**over: Any) -> dict[str, Any]:
    return {
        "feature_id": FOREST,
        "kind": "place",
        "name": "옛 이름",
        "category": "03060100",
        "lon": 127.5,
        "lat": 37.5,
        "address": {"road": "옛 주소", "sigungu_name": "양평군"},
        "marker_icon": "park",
        "marker_color": "P-05",
        "urls": {"homepage": "https://old.example", "photo": "https://photo.example/1.jpg"},
        "detail": {"phones": ["000"], "facility_info": {"parking": "있음"}},
        "official_collections": ["한국관광 100선"],
        "updated_at": "2026-01-01T00:00:00+09:00",
        **over,
    }


# ── client ────────────────────────────────────────────────────────────────────


async def test_batch_splits_ids_and_sends_the_token() -> None:
    forest = _Forest(_raw())
    ids = [UUID(FOREST), *(UUID(int=n) for n in range(1, MAX_BATCH_IDS + 1))]

    found = await _client(forest).places_by_id(ids)

    assert [len(r.url.params.get_list("id")) for r in forest.requests] == [MAX_BATCH_IDS, 1]
    assert {r.headers[SERVICE_TOKEN_HEADER] for r in forest.requests} == {TOKEN}
    assert len(found) == len(ids)
    assert found[UUID(FOREST)] is not None
    assert found[UUID(int=1)] is None


async def test_an_answer_for_other_ids_is_refused() -> None:
    client = _client(lambda _: httpx.Response(200, json={"items": []}))
    with pytest.raises(KorTravelForestUnavailable) as info:
        await client.places_by_id([UUID(FOREST)])
    assert info.value.code == "CONTRACT"


@pytest.mark.parametrize("code", [403, 404])
async def test_refused_access_is_remembered_and_asked_again_later(code: int) -> None:
    now = [100.0]
    forest = _Forest(status=code)
    client = _client(forest, clock=lambda: now[0])
    for _ in range(3):
        with pytest.raises(KorTravelForestUnavailable) as info:
            await client.search("산음", datasets=["knps_trails"], limit=5)
        assert info.value.code == "UPSTREAM_DISABLED"
    assert len(forest.requests) == 1
    now[0] += 61
    with pytest.raises(KorTravelForestUnavailable):
        await client.search("산음", datasets=["knps_trails"], limit=5)
    assert len(forest.requests) == 2


async def test_repeated_failures_open_the_circuit() -> None:
    forest = _Forest(status=502)
    client = _client(forest)
    codes = []
    for _ in range(12):
        with pytest.raises(KorTravelForestUnavailable) as info:
            await client.areas_containing(latitude=37.6, longitude=127.0)
        codes.append(info.value.code)
    assert codes[-1] == "CIRCUIT_OPEN"
    assert len(forest.requests) < 12


async def test_a_full_bulkhead_rejects_without_sending() -> None:
    release, started = asyncio.Event(), asyncio.Event()
    sent = 0

    async def handler(_: httpx.Request) -> httpx.Response:
        nonlocal sent
        sent += 1
        started.set()
        await release.wait()
        return httpx.Response(200, json={"items": [], "truncated": False})

    client = _client(handler, max_concurrent_requests=1)
    slow = asyncio.create_task(client.areas_containing(latitude=37.6, longitude=127.0))
    await started.wait()
    with pytest.raises(KorTravelForestUnavailable) as info:
        await client.areas_containing(latitude=37.6, longitude=127.0)
    release.set()
    assert info.value.code == "BULKHEAD_FULL"
    assert await slow == []
    assert sent == 1


@pytest.mark.parametrize("query", ["산", " 산 ", "가" * (MAX_QUERY_LENGTH + 1)])
async def test_queries_forest_would_refuse_are_not_sent(query: str) -> None:
    forest = _Forest(_raw())
    assert await _client(forest).search(query, datasets=["knps_trails"], limit=5) == []
    assert forest.requests == []


# ── 설정 ──────────────────────────────────────────────────────────────────────


def _settings(**over: Any) -> Settings:
    return Settings(_env_file=None, **over)  # type: ignore[call-arg]


def test_forest_is_off_until_both_settings_are_given() -> None:
    assert create_kor_travel_forest_client(_settings()) is None
    only_url = _settings(pinvi_kor_travel_forest_base_url="http://forest.test")
    assert create_kor_travel_forest_client(only_url) is None
    both = _settings(
        pinvi_kor_travel_forest_base_url="http://forest.test",
        pinvi_kor_travel_forest_service_token=SecretStr(TOKEN),
    )
    assert create_kor_travel_forest_client(both) is not None


@pytest.mark.parametrize(
    "over",
    [
        {"pinvi_kor_travel_forest_base_url": "forest.test"},
        {"pinvi_kor_travel_forest_service_token": "short"},
        {"pinvi_kor_travel_forest_service_token": "한글" * 20},
        {
            "pinvi_kor_travel_forest_service_token": TOKEN,
            "pinvi_kor_travel_transport_service_token": TOKEN,
        },
    ],
)
def test_bad_settings_stop_startup_without_printing_the_token(over: dict[str, str]) -> None:
    with pytest.raises(ValidationError) as info:
        _settings(**over)
    assert "PINVI_KOR_TRAVEL_FOREST" in str(info.value.errors()[0]["msg"])


# ── 저장된 번호 찾기 ──────────────────────────────────────────────────────────


async def test_lookup_keeps_answers_and_tells_unknown_from_absent() -> None:
    now = [100.0]
    forest = _Forest(_raw())
    places = ForestPlaces(_client(forest), clock=lambda: now[0])

    found = await places.lookup([FOREST, OTHER, "f_legacy_1", FOREST.upper()])
    assert set(found.places) == {FOREST}
    assert found.unsure == frozenset()
    await places.lookup([FOREST, OTHER])
    assert len(forest.requests) == 1  # 있는 곳도 없는 곳도 기억한다

    now[0] += 301  # 찾은 값만 오래됐다
    forest.status = 502
    stale = await places.lookup([FOREST, OTHER, TRAIL])
    assert set(stale.places) == {FOREST}
    assert stale.unsure == {TRAIL}


async def test_slow_lookup_ends_in_time(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(forest_places, "LOOKUP_SECONDS", 0.05)

    async def handler(_: httpx.Request) -> httpx.Response:
        await asyncio.sleep(5)
        return httpx.Response(200)

    found = await asyncio.wait_for(ForestPlaces(_client(handler)).lookup([FOREST]), 1)
    assert found.unsure == {FOREST}


# ── 모양 바꾸기 ───────────────────────────────────────────────────────────────


def test_detail_uses_forest_values_and_keeps_what_only_map_has() -> None:
    merged = overlay(_map_feature(), _place(), FOREST)

    assert merged["name"] == "산음자연휴양림"
    assert (merged["lon"], merged["lat"]) == (127.57, 37.6)
    assert merged["address"] == {
        "road": "경기도 양평군 단월면 고북길 347",
        "sigungu_name": "양평군",
    }
    assert merged["urls"] == {
        "homepage": "https://forest.example",
        "photo": "https://photo.example/1.jpg",
    }
    assert merged["detail"]["phones"] == ["031-774-8133"]
    assert merged["detail"]["facility_info"] == {"parking": "있음"}
    assert merged["official_collections"] == ["한국관광 100선"]
    assert merged["visitor_info"]["fee_text"] == "무료"
    assert merged["visitor_info"]["accommodation_available"] is False


def test_forest_place_builds_the_same_card_as_a_map_place() -> None:
    card = build_detail_card(to_feature(_place()), labels=CategoryLabels({}))
    assert isinstance(card, PlaceDetailCard)
    assert card.phone == "031-774-8133"
    assert card.address_line == "경기도 양평군 단월면 고북길 347"
    assert "closed_on" not in card.model_dump(mode="json")


def test_ended_place_keeps_its_last_content_and_the_day() -> None:
    place = _place(_raw(retired_at="2026-12-31T16:00:00Z"))
    card = build_detail_card(to_feature(place), labels=CategoryLabels({}))
    assert card.model_dump(mode="json")["closed_on"] == "2027-01-01"  # KST
    assert card.name == "산음자연휴양림"


def test_trail_card_carries_length_and_time() -> None:
    card = trip_card(_place(_trail()), TRAIL)
    assert card["route"]["length_m"] == 3400
    assert card["route"]["duration_minutes"] == 120
    assert card["route"]["duration_basis"] == "source"


# ── 상세 ──────────────────────────────────────────────────────────────────────


@pytest.mark.parametrize("answer", [None, KorTravelMapUnavailable("down")])
async def test_forest_place_opens_without_map(answer: Any) -> None:
    places = ForestPlaces(_client(_Forest(_raw())))
    feature = await read_feature(_Map(answer), places, FOREST)  # type: ignore[arg-type]
    assert feature is not None
    assert feature["name"] == "산음자연휴양림"


async def test_slow_map_does_not_hold_a_forest_place(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(forest_places, "MAP_EXTRA_SECONDS", 0.05)
    places = ForestPlaces(_client(_Forest(_raw())))
    reading = read_feature(_Map(_map_feature(), delay=5), places, FOREST)  # type: ignore[arg-type]
    feature = await asyncio.wait_for(reading, 1)
    assert feature is not None
    assert feature["name"] == "산음자연휴양림"


async def test_other_places_open_while_forest_is_down() -> None:
    places = ForestPlaces(_client(_Forest(status=502)))
    client = _Map(_map_feature(feature_id=OTHER, name="경복궁"))
    feature = await read_feature(client, places, OTHER)  # type: ignore[arg-type]
    assert feature is not None
    assert feature["name"] == "경복궁"


async def test_missing_everywhere_is_not_found_only_when_forest_answered() -> None:
    up, down = _Forest(), _Forest(status=502)
    assert await read_feature(_Map(None), ForestPlaces(_client(up)), OTHER) is None  # type: ignore[arg-type]
    with pytest.raises(KorTravelMapUnavailable):
        await read_feature(_Map(None), ForestPlaces(_client(down)), OTHER)  # type: ignore[arg-type]
    # 옛 문자열 번호는 forest에 있을 수 없다.
    assert await read_feature(_Map(None), ForestPlaces(_client(down)), "f_old") is None  # type: ignore[arg-type]


# ── 지도와 검색 ───────────────────────────────────────────────────────────────


async def _bounds(map_items: list[dict[str, Any]], forest: _Forest, **over: Any) -> Any:
    client = _Map(bounds={"items": map_items, "clusters": [], "cluster_unit": "individual"})
    params: dict[str, Any] = {
        "kinds": None,
        "category_groups": None,
        "category": None,
        "cluster_unit": None,
        "limit": 500,
        "include_geometry": False,
        "zoom": 14,
        **over,
    }
    response = await features_api.features_in_bounds(
        "user-1",
        client,  # type: ignore[arg-type]
        forest=ForestPlaces(_client(forest)),
        bbox="127.5,37.5,127.7,37.7",
        **params,
    )
    return response.data


async def test_map_view_adds_and_replaces_forest_places() -> None:
    restaurant = {"feature_id": OTHER, "kind": "place", "name": "식당", "lon": 127.6, "lat": 37.6}
    data = await _bounds([_map_feature(address="옛 주소"), restaurant], _Forest(_raw()))
    assert [item.name for item in data.items] == ["산음자연휴양림", "식당"]
    alone = await _bounds([restaurant], _Forest(_raw()))
    assert {item.name for item in alone.items} == {"식당", "산음자연휴양림"}


@pytest.mark.parametrize(
    "over",
    [
        {"zoom": 9},
        {"kinds": ["event"]},
        {"category_groups": ["06010000"]},
        {"cluster_unit": "sigungu"},
    ],
)
async def test_forest_places_stay_out_of_other_views(over: dict[str, Any]) -> None:
    assert (await _bounds([], _Forest(_raw()), **over)).items == []


async def test_map_view_survives_a_forest_outage() -> None:
    restaurant = {"feature_id": OTHER, "kind": "place", "name": "식당", "lon": 127.6, "lat": 37.6}
    data = await _bounds([restaurant], _Forest(status=502))
    assert [item.name for item in data.items] == ["식당"]


def test_selection_picks_the_codes_below_a_group() -> None:
    selection = FeatureSelection(match=("place:03000000",), exclude=("place:03060200",))
    assert selects(selection, "place", "03060100")
    assert not selects(selection, "place", "03060200")
    assert not selects(selection, "route", "03060100")
    assert not selects(selection, "place", None)


def test_search_keeps_map_order_and_places_new_names_by_match() -> None:
    def item(key: str, name: str) -> dict[str, Any]:
        return {"feature_id": key, "name": name}

    found = merge_search(
        "산음",
        [item("a", "산음 식당"), item("b", "산음골 카페"), item("c", "양평 산장")],
        [item("d", "산음"), item("e", "산음자연휴양림"), item("c", "양평 산장")],
    )
    assert [row["feature_id"] for row in found] == ["d", "a", "b", "e", "c"]


def test_same_area_is_shown_once() -> None:
    ours = [{"feature_id": "1", "name": "북한산국립공원"}]
    theirs = [{"feature_id": "2", "name": "북한산국립공원"}, {"feature_id": "3", "name": "낙석"}]
    assert [row["feature_id"] for row in merge_areas(theirs, ours)] == ["3", "1"]
    assert merge_items([], [to_summary(_place())])[0]["address"] == _raw()["address"]


async def _search(map_answer: Any, forest: _Forest, monkeypatch: pytest.MonkeyPatch) -> Any:
    async def none(*_: Any, **__: Any) -> list[Any]:
        return []

    monkeypatch.setattr(search_api, "_search_my_pois", none)
    response = await search_api.unified_search(
        SimpleNamespace(),  # type: ignore[arg-type]
        FOREST,
        SimpleNamespace(in_transaction=lambda: False),  # type: ignore[arg-type]
        _Map(search=map_answer),  # type: ignore[arg-type]
        ForestPlaces(_client(forest)),
        SimpleNamespace(search=AsyncMock(return_value={"candidates": []})),  # type: ignore[arg-type]
        None,
        None,
        UnobservedFuelStations(),
        q="산음",
    )
    return response.data


async def test_search_shows_both_sides(monkeypatch: pytest.MonkeyPatch) -> None:
    items = [{"feature_id": OTHER, "kind": "place", "name": "산음 식당", "lon": 127.6, "lat": 37.6}]
    found = await _search({"items": items}, _Forest(_raw(), _trail(name="산음길")), monkeypatch)
    assert [row.name for row in found.results] == ["산음 식당", "산음자연휴양림", "산음길"]
    assert "features" not in found.degraded_sources


@pytest.mark.parametrize(
    ("map_answer", "status", "names"),
    [
        (KorTravelMapUnavailable("down"), 200, ["산음자연휴양림"]),
        (
            {"items": [{"feature_id": OTHER, "kind": "place", "name": "산음 식당"}]},
            502,
            ["산음 식당"],
        ),
        (KorTravelMapUnavailable("down"), 502, []),
    ],
)
async def test_search_says_so_when_one_side_is_missing(
    monkeypatch: pytest.MonkeyPatch, map_answer: Any, status: int, names: list[str]
) -> None:
    found = await _search(map_answer, _Forest(_raw(), status=status), monkeypatch)
    assert [row.name for row in found.results] == names
    assert found.degraded_sources.count("features") == 1


# ── 이 장소가 속한 구역 ───────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("answer", "status", "names", "degraded"),
    [
        ([{"feature_id": "9", "name": "낙석", "area_kind": "hazard_zone"}], 200, 2, []),
        (KorTravelMapUnavailable("down"), 200, 1, []),
        (KorTravelMapFeatureNotFound("없음"), 200, 1, []),
        ([], 502, 0, []),
        (KorTravelMapUnavailable("down"), 502, 0, ["containing_areas"]),
    ],
)
async def test_areas_come_from_whichever_side_answers(
    monkeypatch: pytest.MonkeyPatch, answer: Any, status: int, names: int, degraded: list[str]
) -> None:
    monkeypatch.setattr(features_api.settings, "pinvi_map_containing_areas_enabled", True)
    area = _raw(dataset="knps_protected_areas", kind="area", name="북한산국립공원", attributes={})
    card = PlaceDetailCard.model_validate(
        {"feature_id": OTHER, "name": "도선사", "coord": {"lon": 127.0, "lat": 37.6}}
    )
    await features_api._attach_containing_areas(
        card,
        _Map(areas=answer),  # type: ignore[arg-type]
        OTHER,
        forest=ForestPlaces(_client(_Forest(area, status=status))),
    )
    assert len(card.containing_areas) == names
    assert card.degraded_providers == degraded


# ── forest 계약 ───────────────────────────────────────────────────────────────

_PATHS = "/v1/service/exports/places"


def _parameters(path: str) -> dict[str, Any]:
    return {p["name"]: p["schema"] for p in SPEC["paths"][path]["get"]["parameters"]}


def test_every_field_read_from_forest_is_in_its_contract() -> None:
    schema = SPEC["components"]["schemas"]["ExportPlace"]
    for name, field in ForestPlace.model_fields.items():
        assert name in schema["properties"], name
        nullable = "null" in json_types(SPEC, schema["properties"][name])
        if field.is_required():
            assert name in schema["required"], name
            assert not nullable, name
    assert schema_errors(SPEC, schema, _raw(), "$") == []
    assert schema_errors(SPEC, schema, _raw(name=None), "$")  # 검증기가 실제로 잡는다


async def test_requests_stay_within_the_contract() -> None:
    forest = _Forest(_raw())
    places = ForestPlaces(_client(forest))
    await places.lookup([FOREST])
    await places.search("산음", limit=100)
    await places.in_bounds(west=127.0, south=37.0, east=128.0, north=43.0)
    await places.areas_containing(latitude=37.6, longitude=127.0)

    assert {r.url.path for r in forest.requests} == set(SPEC["paths"])
    for request in forest.requests:
        assert set(request.url.params) <= set(_parameters(request.url.path))
    assert _parameters(f"{_PATHS}/batch")["id"]["maxItems"] == MAX_BATCH_IDS
    assert _parameters(_PATHS)["limit"]["maximum"] == MAX_IN_BOUNDS
    assert _parameters(f"{_PATHS}/search")["limit"]["maximum"] == MAX_SEARCH
    assert _parameters(f"{_PATHS}/search")["q"]["maxLength"] == MAX_QUERY_LENGTH
    assert _parameters(f"{_PATHS}/search")["q"]["minLength"] == 2
