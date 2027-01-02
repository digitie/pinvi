"""숲·산 장소를 kor-travel-forest에서 읽는다(ADR-088) — client, Map 결과와 합치기, 장애 때의 동작."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Callable
from pathlib import Path
from types import SimpleNamespace
from typing import Any, get_args
from unittest.mock import AsyncMock, patch
from uuid import UUID

import httpx
import pytest
from pydantic import BaseModel, SecretStr, ValidationError

from app.api.v1 import features as features_api
from app.api.v1 import search as search_api
from app.clients import kor_travel_forest as forest_client
from app.clients.kor_travel_forest import (
    MAX_BATCH_IDS,
    MAX_IN_BOUNDS,
    MAX_QUERY_LENGTH,
    MAX_SEARCH,
    SERVICE_TOKEN_HEADER,
    ForestPlace,
    ForestPlaceDetail,
    KorTravelForestClient,
    KorTravelForestUnavailable,
    TrailControl,
    TrailControls,
    create_kor_travel_forest_client,
)
from app.clients.kor_travel_map import (
    KorTravelMapClient,
    KorTravelMapFeatureNotFound,
    KorTravelMapUnavailable,
)
from app.core.config import Settings
from app.mcp.tools import registry
from app.schemas.feature import PlaceDetailCard
from app.services import forest_places
from app.services import notice_plan_highlights as highlights
from app.services.category_labels import CategoryLabels
from app.services.direct_places import DirectPlaces
from app.services.feature_detail import build_detail_card
from app.services.feature_selection import FeatureSelection, selects
from app.services.forest_places import (
    OTHER_NAMES,
    TWINS,
    ForestPlaces,
    merge_areas,
    merge_search,
    overlay,
    read_feature,
    same_numbers,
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


def contract_row(model: str, **values: Any) -> dict[str, Any]:
    """forest 계약 사본의 모양으로 만든 답. 적지 않은 칸은 비어 있는 값이고, 계약에 없는 칸을 적으면 실패한다."""
    schema = SPEC["components"]["schemas"][model]
    assert set(values) <= set(schema["properties"]), set(values) - set(schema["properties"])
    empty: dict[str, Any] = {"array": [], "object": {}, "boolean": False, "integer": 0}
    row = {}
    for name, shape in schema["properties"].items():
        kinds = json_types(SPEC, shape)
        row[name] = values.get(
            name, None if "null" in kinds else empty.get(next(iter(kinds)), "비어 있음")
        )
    assert schema_errors(SPEC, schema, row, model) == []
    return row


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
        "lists": [],
        "photos": [],
        "map_place_ids": [],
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

    def __init__(self, *places: dict[str, Any], status: int = 200, truncated: bool = False) -> None:
        self.truncated = truncated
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
        params, places = request.url.params, list(self.places.values())
        if params.get_list("dataset"):
            places = [p for p in places if p["dataset"] in params.get_list("dataset")]
        if params.get("listed"):
            places = [p for p in places if p["lists"]]
        return httpx.Response(200, json={"items": places, "truncated": self.truncated})


class _Map:
    def __init__(self, feature: Any = None, *, delay: float = 0.0, **surfaces: Any) -> None:
        self.feature, self.delay, self.surfaces = feature, delay, surfaces

    async def _answer(self, value: Any) -> Any:
        await asyncio.sleep(self.delay)
        if isinstance(value, Exception):
            raise value
        return value

    async def get_feature(self, feature_id: str, **_: Any) -> Any:
        others = self.surfaces.get("features", {})
        return await self._answer(others.get(feature_id, self.feature))

    async def features_in_bounds(self, **query: Any) -> Any:
        self.surfaces.setdefault("asked", []).append(query)
        return await self._answer(self.surfaces["bounds"])

    async def features_nearby(self, **_: Any) -> Any:
        return await self._answer(self.surfaces["nearby"])

    async def public_curation_groups(self, **_: Any) -> Any:
        return await self._answer(self.surfaces.get("groups", {"items": []}))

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


async def test_batch_sends_the_token_and_tells_unknown_ids() -> None:
    forest = _Forest(_raw())
    found = await _client(forest).places_by_id([UUID(FOREST), UUID(int=1)])
    assert [r.headers[SERVICE_TOKEN_HEADER] for r in forest.requests] == [TOKEN]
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


async def test_slow_map_views_leave_details_and_trips_alone(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """지도 조회가 자리를 다 쓰고 회로까지 열어도 번호 조회는 그대로다."""
    monkeypatch.setattr(forest_client, "TIMEOUT_SECONDS", 0.2)
    forest = _Forest(_raw())

    async def handler(request: httpx.Request) -> httpx.Response:
        if not request.url.path.endswith("/batch"):
            await asyncio.sleep(30)
        return forest(request)

    client = _client(handler)
    places = ForestPlaces(client)
    views = [asyncio.create_task(places.in_bounds((127.0, 37.0, 128.0, 38.0))) for _ in range(6)]
    await asyncio.sleep(0.05)
    assert set((await places.lookup([FOREST])).places) == {FOREST}
    assert await asyncio.gather(*views) == [None] * 6
    with pytest.raises(KorTravelForestUnavailable) as info:
        await client.areas_containing(latitude=37.6, longitude=127.0)
    assert info.value.code == "CIRCUIT_OPEN"
    assert set((await ForestPlaces(client).lookup([FOREST])).places) == {FOREST}


@pytest.mark.parametrize("query", ["산", " 산 ", "가" * (MAX_QUERY_LENGTH + 1)])
async def test_queries_forest_would_refuse_are_not_sent(query: str) -> None:
    forest = _Forest(_raw())
    assert await _client(forest).search(query, datasets=["knps_trails"], limit=5) == []
    assert forest.requests == []


# ── 설정 ──────────────────────────────────────────────────────────────────────


def _settings(**over: Any) -> Settings:
    return Settings(_env_file=None, **over)  # type: ignore[call-arg]


def test_forest_is_off_until_both_settings_are_given(caplog: pytest.LogCaptureFixture) -> None:
    assert create_kor_travel_forest_client(_settings()) is None
    assert caplog.records == []
    for half in (
        _settings(pinvi_kor_travel_forest_base_url="http://forest.test"),
        _settings(pinvi_kor_travel_forest_service_token=SecretStr(TOKEN)),
    ):
        caplog.clear()
        assert create_kor_travel_forest_client(half) is None
        assert "half_configured" in caplog.text
        assert TOKEN not in caplog.text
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


async def test_a_long_trip_asks_only_for_what_is_left(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(forest_places, "LOOKUP_SECONDS", 0.2)
    forest, slow = _Forest(), True

    async def handler(request: httpx.Request) -> httpx.Response:
        if slow and forest.requests:
            await asyncio.sleep(5)
        return forest(request)

    places = ForestPlaces(_client(handler))
    ids = [str(UUID(int=n)) for n in range(1, MAX_BATCH_IDS + 51)]
    assert len((await places.lookup(ids)).unsure) == 50
    slow = False
    assert (await places.lookup(ids)).unsure == frozenset()
    assert [len(r.url.params.get_list("id")) for r in forest.requests] == [MAX_BATCH_IDS, 50]


async def test_an_old_text_number_is_asked_by_the_uuid_saved_with_it() -> None:
    """Map에서 지워 옛 번호를 풀 곳이 없어도 forest에서 열린다."""
    places = ForestPlaces(_client(_Forest(_raw())))
    old = "f_4183033000_p_0123456789abcdef"
    found = await places.lookup([old, "f_other"], {old: UUID(FOREST), "f_other": None})
    assert set(found.places) == {old}
    feature = await read_feature(_Map(None), places, old, UUID(FOREST))  # type: ignore[arg-type]
    assert feature is not None
    assert (feature["feature_id"], feature["name"]) == (old, "산음자연휴양림")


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
    assert merged["visitor_info"]["capacity"] == "300명"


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


@pytest.mark.parametrize(
    ("duplicate_of", "left", "name", "requests"),
    [
        ({"place_id": OTHER}, {"name": "남은 기록"}, "남은 기록", 2),
        ({"place_id": OTHER}, {"retired_at": "2026-12-30T00:00:00Z"}, "옛 기록", 2),
        # 남은 기록을 forest가 모른다.
        ({"place_id": OTHER}, None, "옛 기록", 2),
        # 남은 기록을 알려 주지 않는 forest
        ({"name": "번호 없음"}, {}, "옛 기록", 1),
        (None, {}, "옛 기록", 1),
    ],
)
async def test_an_ended_record_opens_as_the_one_that_is_left(
    duplicate_of: Any, left: dict[str, Any] | None, name: str, requests: int
) -> None:
    ended = _raw(
        name="옛 기록",
        retired_at="2026-12-31T16:00:00Z",
        attributes={"duplicate_of": duplicate_of},
    )
    forest = _Forest(ended, *([] if left is None else [_raw(OTHER, **left)]))
    places = ForestPlaces(_client(forest))
    for _ in range(2):  # 두 번째는 기억한 값으로 답한다.
        feature = await read_feature(_Map(None), places, FOREST)  # type: ignore[arg-type]
        assert feature is not None
        assert (feature["feature_id"], feature["name"]) == (FOREST, name)
        assert (feature["closed_on"] is None) is (name == "남은 기록")
    assert len(forest.requests) == requests


async def test_an_ended_record_is_unsure_when_the_one_left_cannot_be_read() -> None:
    """남은 기록을 읽지 못한 것뿐이면 종료됐다고 하지 않는다."""
    old = _raw(retired_at="2026-12-31T16:00:00Z", attributes={"duplicate_of": {"place_id": OTHER}})
    forest = _Forest(old, _raw(OTHER))
    down = True

    def answer(request: httpx.Request) -> httpx.Response:
        if down and OTHER in request.url.params.get_list("id"):
            return httpx.Response(502)
        return forest(request)

    places = DirectPlaces(ForestPlaces(_client(answer)))
    found = await places.lookup([FOREST])
    assert (found.places[FOREST].retired_at is not None, found.unsure) == (True, {FOREST})
    feature = await read_feature(_Map(None), places, FOREST)  # type: ignore[arg-type]
    assert feature is not None
    assert (feature["name"], feature["closed_on"]) == ("산음자연휴양림", None)
    down = False
    found = await places.lookup([FOREST])
    assert (found.places[FOREST].retired_at, found.unsure) == (None, frozenset())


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
        forest=DirectPlaces(ForestPlaces(_client(forest))),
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


@pytest.mark.parametrize(
    ("over", "asked"),
    [({}, False), ({"kinds": ["place"]}, False), ({"category_groups": ["05060000"]}, True)],
)
async def test_map_view_reads_park_restrooms_only_when_chosen(
    over: dict[str, Any], asked: bool
) -> None:
    forest = _Forest(_raw(TRAIL, dataset="knps_restrooms", category="05060000", name="화장실"))
    data = await _bounds([], forest, **over)
    assert ([item.name for item in data.items] == ["화장실"]) is asked
    assert ("knps_restrooms" in forest.requests[0].url.params.get_list("dataset")) is asked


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


@pytest.mark.parametrize("listed", [[{"name": "축령산 수목원"}], None, "틀린 모양", [{}, 3]])
def test_search_ranks_by_names_in_other_sources(listed: Any) -> None:
    """수목원 자료의 이름으로 찾아도 대표가 앞에 온다. 그 이름은 응답에 나가지 않는다."""
    ours = to_summary(
        ForestPlace.model_validate(
            _raw(name="축령산자연휴양림", attributes={"also_listed": listed})
        )
    )
    theirs = [{"feature_id": str(n), "name": f"경기 축령산 수목원 {n}"} for n in range(10)]
    found = merge_search("축령산수목원", theirs, [ours])
    known = isinstance(listed, list) and listed[0]
    assert [row["feature_id"] for row in found].index(FOREST) == (0 if known else 10)
    assert OTHER_NAMES not in found[0] and TWINS not in found[0]


def test_same_area_is_shown_once() -> None:
    ours = [{"feature_id": "1", "name": "북한산국립공원"}]
    theirs = [{"feature_id": "2", "name": "북한산국립공원"}, {"feature_id": "3", "name": "낙석"}]
    assert [row["feature_id"] for row in merge_areas(theirs, ours)] == ["3", "1"]


async def _search(map_answer: Any, forest: _Forest, monkeypatch: pytest.MonkeyPatch) -> Any:
    async def none(*_: Any, **__: Any) -> list[Any]:
        return []

    monkeypatch.setattr(search_api, "_search_my_pois", none)
    response = await search_api.unified_search(
        SimpleNamespace(),  # type: ignore[arg-type]
        FOREST,
        SimpleNamespace(in_transaction=lambda: False),  # type: ignore[arg-type]
        _Map(search=map_answer),  # type: ignore[arg-type]
        DirectPlaces(ForestPlaces(_client(forest))),
        SimpleNamespace(search=AsyncMock(return_value={"candidates": []})),  # type: ignore[arg-type]
        None,
        None,
        UnobservedFuelStations(),
        None,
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


# ── 추천 명단, 관광사진 ───────────────────────────────────────────────────────

HUNDRED = {
    "key": "korean-tourism-100:2023-2024",
    "title": "2023-2024 한국관광 100선",
    "provider": "korea-tourism-organization",
    "source_name": "문화체육관광부·한국관광공사",
    "source_url": "https://korean.visitkorea.or.kr/",
}
PHOTO = {
    "url": "https://tong.visitkorea.or.kr/cms2/website/29/1.jpg",
    "title": "산음의 가을",
    "attribution": "한국관광공사 (김영호)",
    "license": "공공누리 제1유형",
    "month": "202410",
    "location": None,
}


async def _recommended(
    choices: list[Any], forest: _Forest, *, zoom: int = 14, **surfaces: Any
) -> tuple[Any, list[Any]]:
    asked: list[Any] = []
    answer = {"items": surfaces.pop("items", []), "clusters": [], "cluster_unit": None}
    client = _Map(bounds=answer, asked=asked, **surfaces)
    response = await features_api.features_in_bounds(
        "user-1",
        client,  # type: ignore[arg-type]
        forest=DirectPlaces(ForestPlaces(_client(forest))),
        bbox="125.0,33.0,131.0,39.0",
        zoom=zoom,
        kinds=None,
        category_groups=None,
        category=None,
        cluster_unit=None,
        recommendations=choices,
        limit=500,
        include_geometry=False,
    )
    return response.data, asked


async def test_official_lists_show_forest_places_once() -> None:
    curations = [
        {"status": "included", "collection_key": HUNDRED["key"], **HUNDRED},
    ]
    in_both = {"feature": _map_feature(), "curations": curations}
    elsewhere = {"feature": _map_feature(feature_id=OTHER, name="경복궁"), "curations": curations}
    forest = _Forest(_raw(lists=[HUNDRED]), _raw(TRAIL, name="명단에 없는 숲"))
    for zoom in (7, 14):
        data, asked = await _recommended(
            ["tourism100"], forest, zoom=zoom, groups={"items": [in_both, elsewhere]}
        )
        assert sorted(item.name for item in data.items) == ["경복궁", "산음자연휴양림"]
        assert asked == []  # 명단만 골랐으면 전체 지도를 묻지 않는다.
    other_list, _asked = await _recommended(["passport2"], forest)
    assert other_list.items == []


@pytest.mark.parametrize("zoom", [7, 14])
async def test_forest_choice_reads_forest_and_falls_back_to_map(zoom: int) -> None:
    forest = _Forest(_raw(), _raw(TRAIL, dataset="knps_restrooms", name="화장실"))
    data, asked = await _recommended(["forest"], forest, zoom=zoom)
    assert ([item.name for item in data.items], asked) == (["산음자연휴양림"], [])

    _data, asked = await _recommended(["forest", "concierge"], forest, zoom=zoom)
    assert asked[0]["providers"] == ["kor-travel-concierge-youtube"]

    assert (data.truncated, data.degraded_sources) == (False, [])
    cut, _asked = await _recommended(["forest"], _Forest(_raw(), truncated=True), zoom=zoom)
    assert cut.truncated is True

    down, asked = await _recommended(
        ["forest"], _Forest(status=502), zoom=zoom, items=[_map_feature()]
    )
    assert [item.name for item in down.items] == ["옛 이름"]
    assert down.degraded_sources == ["features"]
    assert asked[0]["providers"] == ["python-krforest-api"]


async def test_detail_shows_lists_of_both_sides_and_photos() -> None:
    theirs = {
        "status": "included",
        "collection_key": "korean-tourism-100:2025-2026",
        "title": "2025-2026 한국관광 100선",
        "provider": "korea-tourism-organization",
    }
    place = _place(_raw(lists=[HUNDRED], photos=[PHOTO, {**PHOTO, "license": "모름", "url": "x"}]))
    both = overlay(_map_feature(curations=[theirs]), place, FOREST)
    for feature, count in ((both, 2), (to_feature(place), 1)):
        card = build_detail_card(feature, CategoryLabels({}))
        assert isinstance(card, PlaceDetailCard)
        assert len(card.official_collections) == count
        assert [source.name for source in card.collection_sources] == [HUNDRED["source_name"]]
        assert card.introduction is not None
        [image] = card.introduction.images
        assert (image.title, image.author, image.kogl_type) == ("산음의 가을", "김영호", 1)
    # Map이 사진만 갖고 있어도 forest의 이용 안내가 나온다.
    photo = {
        "url": "https://tong.visitkorea.or.kr/2.jpg",
        "caption": "산음의 봄",
        "license": {
            "kogl_type": 1,
            "derivatives_allowed": True,
            "commercial_allowed": True,
            "attribution": "한국관광공사 (김영호)",
        },
    }
    gallery = _map_feature(visitor_info={"source": "tourapi_photo_gallery", "images": [photo]})
    card = build_detail_card(overlay(gallery, _place(_raw()), FOREST), CategoryLabels({}))
    assert isinstance(card, PlaceDetailCard) and card.introduction is not None
    assert card.visit_guide is not None and card.visit_guide.fee_text == "무료"
    assert [image.url for image in card.introduction.images] == [photo["url"]]
    # 휴양림 표준데이터가 아닌 장소도 사진이 나온다.
    garden = _place(_raw(dataset="krforest_arboretums", photos=[PHOTO], attributes={}))
    card = build_detail_card(to_feature(garden), CategoryLabels({}))
    assert isinstance(card, PlaceDetailCard) and card.introduction is not None
    assert card.visit_guide is None


# ── 같은 곳의 다른 자료 ───────────────────────────────────────────────────────

TOUR = "01a161cc-0000-7000-8000-0000000000a1"
CAMP = "01a161cc-0000-7000-8000-0000000000a2"


def _tour(category: str = "03030000", **over: Any) -> dict[str, Any]:
    license_ = {
        "kogl_type": 1,
        "derivatives_allowed": True,
        "commercial_allowed": True,
        "attribution": "한국관광공사",
    }
    images = [
        {"url": url, "license": license_}
        for url in (PHOTO["url"], "https://tong.visitkorea.or.kr/cms/resource/2.jpg")
    ]
    info = {
        "source": "tourapi",
        "description": "관광공사 소개",
        "images": images,
        "usage_hours": "09:00~18:00",
        "fee_text": "어른 1,000원",
        "accessibility": [
            {"group": "physical", "facility": "parking", "label": "주차", "text": "2면"}
        ],
    }
    return _map_feature(
        feature_id=TOUR, name="산음 휴양림", category=category, visitor_info=info, **over
    )


def _camp() -> dict[str, Any]:
    info = {
        "source": "gocamping",
        "description": "고캠핑 소개",
        "usage_hours": "14:00~11:00",
        "rest_days": "현재 휴장",
        "reservation": "온라인",
    }
    detail = {"facility_info": {"gocamping_content_id": "1", "manage_status": "휴장"}}
    return _map_feature(feature_id=CAMP, name="산음 야영장", visitor_info=info, detail=detail)


async def _card(client: _Map, forest: _Forest, feature_id: str = FOREST) -> Any:
    labels = AsyncMock(return_value=CategoryLabels({"03060100": "야영장"}))
    with patch.object(features_api, "get_category_labels", labels):
        response = await features_api.get_feature_detail_card(
            feature_id,
            "user-1",
            client,  # type: ignore[arg-type]
            None,
            None,
            None,
            DirectPlaces(ForestPlaces(_client(forest))),
            UnobservedFuelStations(),
            None,
            None,
        )
    return response.data


async def test_detail_adds_what_the_same_place_has_elsewhere() -> None:
    raw = _raw(category="03030000", map_place_ids=[CAMP, TOUR], photos=[PHOTO])
    card = await _card(_Map(features={TOUR: _tour(), CAMP: _camp()}), _Forest(raw))

    assert card.name == "산음자연휴양림"
    assert card.introduction.overview == "관광공사 소개"  # 관광공사가 고캠핑보다 앞이다
    assert card.introduction.attribution == "한국관광공사"
    assert [image.url.rsplit("/", 1)[1] for image in card.introduction.images] == [
        "1.jpg",
        "2.jpg",
    ]
    first, tour, camp = card.visit_guide, *card.more_visit_guides
    assert (first.provider, first.fee_text, first.usage_hours) == (
        "krforest_recreation_forest",
        "무료",
        None,
    )
    assert (tour.provider, tour.usage_hours, tour.fee_text) == ("tourapi", "09:00~18:00", None)
    assert [item.facility for item in tour.accessibility] == ["parking"]
    assert (camp.provider, camp.usage_hours, camp.reservation) == ("gocamping", None, "온라인")
    # 휴양림이 쉬는 것은 아니다.
    assert card.operating_status is None
    assert (camp.rest_days, camp.hours_apply) == ("현재 휴장", False)
    assert first.hours_apply and tour.hours_apply
    assert card.degraded_providers == []


async def test_the_opened_old_number_is_not_another_place() -> None:
    """남은 기록이 옛 번호를 같은 곳으로 알려 줘도, Map에 남은 옛 값을 다른 자료처럼 덧붙이지 않는다."""
    ended = _raw(
        retired_at="2026-12-31T16:00:00Z", attributes={"duplicate_of": {"place_id": OTHER}}
    )
    left = _raw(OTHER, name="남은 기록", map_place_ids=[FOREST, CAMP])
    client = _Map(features={FOREST: _tour(), CAMP: _camp()})
    card = await _card(client, _Forest(ended, left))
    assert card.name == "남은 기록"
    assert [guide.provider for guide in card.more_visit_guides] == ["gocamping"]


@pytest.mark.parametrize(
    ("answer", "delay", "degraded"),
    [
        (KorTravelMapFeatureNotFound("없음"), 0.0, []),
        (None, 0.0, []),
        (KorTravelMapUnavailable("down"), 0.0, ["same_places"]),
        (None, 5.0, ["same_places"]),
    ],
)
async def test_detail_without_the_same_place(
    monkeypatch: pytest.MonkeyPatch, answer: Any, delay: float, degraded: list[str]
) -> None:
    """지웠거나 숨긴 짝은 없는 것이고, 늦거나 멈춘 것은 못 받았다고 알린다. 어느 쪽이든 forest 정보는 보인다."""
    monkeypatch.setattr(forest_places, "MAP_EXTRA_SECONDS", 0.05)
    client = _Map(answer, delay=delay)
    card = await asyncio.wait_for(_card(client, _Forest(_raw(map_place_ids=[TOUR]))), 1)
    assert (card.name, card.more_visit_guides) == ("산음자연휴양림", [])
    assert card.degraded_providers == degraded


async def test_a_closed_campground_says_so() -> None:
    raw = _raw(dataset="knps_campgrounds", category="03060100", attributes={}, map_place_ids=[CAMP])
    card = await _card(_Map(features={CAMP: _camp()}), _Forest(raw))
    assert card.operating_status == "temporarily_closed"
    assert (card.visit_guide.provider, card.more_visit_guides) == ("gocamping", [])
    assert (card.visit_guide.rest_days, card.visit_guide.hours_apply) == ("현재 휴장", True)


async def test_hours_of_the_whole_place_come_before_those_of_a_part() -> None:
    """야영장 이용시간이 먼저 와도 휴양림의 것을 가리지 않는다."""
    tour_camp = _camp()
    tour_camp["visitor_info"] = {**tour_camp["visitor_info"], "source": "tourapi"}
    whole = _tour()
    whole["visitor_info"] = {**whole["visitor_info"], "source": "gocamping"}
    raw = _raw(category="03030000", map_place_ids=[CAMP, TOUR])
    card = await _card(_Map(features={TOUR: whole, CAMP: tour_camp}), _Forest(raw))
    hours = [(g.usage_hours, g.hours_apply) for g in card.more_visit_guides]
    assert hours == [("09:00~18:00", True), (None, False)]


async def _real_map_card(
    handler: Handler, pairs: int
) -> tuple[KorTravelMapClient, asyncio.Task[Any]]:
    """상세 자리가 둘뿐인 실제 Map client로 짝이 여럿인 숲·산 상세를 연다."""
    http = httpx.AsyncClient(base_url="https://map.test", transport=httpx.MockTransport(handler))
    client = KorTravelMapClient(
        http, public_api_key="k", backoff_base_seconds=0, surface_concurrency={"features": 2}
    )
    numbers = [f"01a161cc-0000-7000-8000-0000000000b{n}" for n in range(pairs)]
    raw = _raw(map_place_ids=numbers)
    card: Any = asyncio.create_task(_card(client, _Forest(raw)))  # type: ignore[arg-type]
    return client, card


async def test_one_forest_detail_with_five_pairs_leaves_other_details_alone() -> None:
    release, busy, most = asyncio.Event(), 0, 0

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal busy, most
        number = request.url.path.rsplit("/", 1)[1]
        if number[-2] == "b":
            busy += 1
            most = max(most, busy)
            await release.wait()
            busy -= 1
        return httpx.Response(200, json={"data": _map_feature(feature_id=number), "meta": {}})

    client, card = await _real_map_card(handler, 5)
    try:
        await asyncio.sleep(0.05)
        others = await asyncio.gather(*(client.get_feature(OTHER) for _ in range(2)))
        assert [other["feature_id"] for other in others if other] == [OTHER, OTHER]
        release.set()
        assert (await card).degraded_providers == []
        assert most == 2
    finally:
        await client.aclose()


async def test_failing_pairs_do_not_close_other_details() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        number = request.url.path.rsplit("/", 1)[1]
        if number[-2] == "b":
            return httpx.Response(502, text="down")
        return httpx.Response(200, json={"data": _map_feature(feature_id=number), "meta": {}})

    client, card = await _real_map_card(handler, 3)
    try:
        assert (await card).degraded_providers == ["same_places"]
        for _ in range(3):
            other = await client.get_feature(OTHER)
            assert other is not None and other["feature_id"] == OTHER
    finally:
        await client.aclose()


async def test_the_other_number_still_opens_its_own_place() -> None:
    card = await _card(_Map(_tour()), _Forest(_raw(map_place_ids=[TOUR])), TOUR)
    assert (card.name, card.visit_guide.fee_text) == ("산음 휴양림", "어른 1,000원")


async def test_map_view_shows_one_marker_for_the_same_place() -> None:
    restaurant = _map_feature(feature_id=OTHER, name="식당")
    raw = _raw(map_place_ids=[CAMP, TOUR])
    for items in ([_tour(), _map_feature(), _camp(), restaurant], [_tour(), _camp(), restaurant]):
        data = await _bounds(items, _Forest(raw))
        assert [item.name for item in data.items] == ["산음자연휴양림", "식당"]
        assert data.items[0].feature_id == FOREST
        assert (data.truncated, data.degraded_sources) == (False, [])
        assert (await _bounds(items, _Forest(raw, truncated=True))).truncated is True
        down = await _bounds(items, _Forest(raw, status=502))
        assert "산음 휴양림" in {item.name for item in down.items}
        assert down.degraded_sources == ["features"]
    # 분류 조건으로 숲·산 장소가 빠지면 Map 장소가 나온다.
    data = await _bounds([_tour(category="01000000")], _Forest(raw), category_groups=["01000000"])
    assert [item.name for item in data.items] == ["산음 휴양림"]


async def test_map_marker_carries_the_numbers_it_stands_for() -> None:
    """관광공사 번호로 담은 곳 옆에 숲·산 표시가 또 나오지 않게, 표시가 대신하는 번호를 함께 준다."""
    restaurant = _map_feature(feature_id=OTHER, name="식당")
    for map_items in ([_tour(), restaurant], [restaurant]):
        data = await _bounds(map_items, _Forest(_raw(map_place_ids=[CAMP, TOUR])))
        same = {item.feature_id: item.same_feature_ids for item in data.items}
        assert same == {FOREST: [CAMP, TOUR], OTHER: []}
    # forest가 답하지 않으면 Map 장소가 제 번호로 나온다.
    alone = await _bounds([_tour()], _Forest(_raw(), status=502))
    assert [(item.feature_id, item.same_feature_ids) for item in alone.items] == [(TOUR, [])]


async def test_search_keeps_the_seat_of_the_same_place(monkeypatch: pytest.MonkeyPatch) -> None:
    items = [_tour(), _map_feature(feature_id=OTHER, name="산음 식당"), _camp()]
    found = await _search({"items": items}, _Forest(_raw(map_place_ids=[TOUR, CAMP])), monkeypatch)
    assert [row.name for row in found.results] == ["산음자연휴양림", "산음 식당"]


async def _mcp_search(item: dict[str, Any], forest: ForestPlaces | None) -> list[dict[str, Any]]:
    answer = httpx.MockTransport(
        lambda _: httpx.Response(200, json={"data": {"items": [item]}, "meta": {}})
    )
    client = KorTravelMapClient(
        httpx.AsyncClient(base_url="https://map.test", transport=answer), public_api_key="k"
    )
    state = SimpleNamespace(kor_travel_map_client=client, forest_places=forest)
    try:
        found = await registry._search_features(
            request=SimpleNamespace(app=SimpleNamespace(state=state)),  # type: ignore[arg-type]
            args=registry.SearchFeaturesArgs(q="산음", bounds="127,37,128,38"),
        )
    finally:
        await client.aclose()
    return list(found["items"])


async def test_mcp_search_keeps_the_region_and_shows_the_same_place_once() -> None:
    forest = _Forest(_raw(map_place_ids=[TOUR]), _raw(TRAIL, name="산음 밖", latitude=35.0))
    [item] = await _mcp_search(_tour(), ForestPlaces(_client(forest)))
    assert (item["feature_id"], item["name"]) == (FOREST, "산음자연휴양림")
    assert forest_places.TWINS not in item


def test_nearby_picks_of_a_notice_plan_show_one_place_with_every_list() -> None:
    def group(number: str, title: str) -> dict[str, Any]:
        curation = {
            "theme_name": title,
            "title": title,
            "edition_key": "2025-2026",
            "item_summary": "소개",
            "source_url": "https://example.test",
            "status": "included",
        }
        feature = _map_feature(feature_id=number, name=number)
        return {"feature": feature, "curations": [curation]}

    listed = [to_summary(_place(_raw(lists=[HUNDRED], map_place_ids=[TOUR])))]
    groups = [group(OTHER, "다른 곳"), group(TOUR, HUNDRED["title"]), group(FOREST, "수목원")]
    found = highlights.select_curated(
        highlights.with_forest_groups(groups, listed), exclude_feature_ids=set(), anchors=[]
    )
    themes = {pick.feature_id: [theme.collection_title for theme in pick.themes] for pick in found}
    assert set(themes) == {OTHER, FOREST}
    assert sorted(themes[FOREST]) == sorted([HUNDRED["title"], "수목원"])


@pytest.mark.parametrize("planned", [TOUR, FOREST])
async def test_a_place_already_in_the_plan_is_not_picked_again(
    monkeypatch: pytest.MonkeyPatch, planned: str
) -> None:
    """어느 번호로 담았든 같은 곳은 주변 추천에 다시 나오지 않는다."""
    snapshot = {"lon": 127.57, "lat": 37.6}
    plan = SimpleNamespace(curated_plan_id=UUID(int=1), starts_on=None, ends_on=None)
    pois = [SimpleNamespace(feature_id=planned, feature_snapshot=snapshot)]
    monkeypatch.setattr(highlights, "get_published_plan", AsyncMock(return_value=plan))
    monkeypatch.setattr(highlights, "list_plan_pois", AsyncMock(return_value=pois))
    monkeypatch.setattr(highlights, "_fetch_festival_items", AsyncMock(return_value=[]))
    curation = {"status": "included", "theme_name": "명단", "edition_key": "", **HUNDRED}
    groups = [
        {"feature": feature, "curations": [curation]}
        for feature in (_map_feature(), _tour(), _map_feature(feature_id=OTHER, name="경복궁"))
    ]
    forest = _Forest(_raw(lists=[HUNDRED], map_place_ids=[TOUR]))
    found = await highlights.build_plan_highlights(
        object(),  # type: ignore[arg-type]
        notice_plan_id=UUID(int=1),
        client=_Map(groups={"items": groups}),  # type: ignore[arg-type]
        forest=ForestPlaces(_client(forest)),
    )
    assert [pick.feature_id for pick in found.curated] == [OTHER]


async def test_nearby_sorts_forest_places_by_distance() -> None:
    near = {**_map_feature(feature_id=OTHER, name="식당"), "distance_m": 10.0}
    tour = {**_tour(), "distance_m": 20.0}
    far = {**_map_feature(feature_id=CAMP, name="먼 식당"), "distance_m": 900.0}
    forest = _Forest(_raw(map_place_ids=[TOUR]), _raw(TRAIL, name="범위 밖", latitude=37.9))
    response = await features_api.features_nearby(
        "user-1",
        UnobservedFuelStations(),
        None,
        _Map(nearby={"items": [near, tour, far]}),  # type: ignore[arg-type]
        DirectPlaces(ForestPlaces(_client(forest))),
        SimpleNamespace(state=SimpleNamespace()),  # type: ignore[arg-type]
        lon=127.57,
        lat=37.601,
        radius_m=1000,
        kinds=None,
        category=None,
        limit=100,
    )
    assert [item.name for item in response.data] == ["식당", "산음자연휴양림", "먼 식당"]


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
        forest=DirectPlaces(ForestPlaces(_client(_Forest(area, status=status)))),
    )
    assert len(card.containing_areas) == names
    assert card.degraded_providers == degraded


# ── forest가 멈췄을 때 다른 장소 ──────────────────────────────────────────────


async def _never(_: httpx.Request) -> httpx.Response:
    await asyncio.sleep(30)
    return httpx.Response(200)


def _refused(request: httpx.Request) -> httpx.Response:
    raise httpx.ConnectError("refused", request=request)


OUTAGES: dict[str, Handler] = {
    "연결 거부": _refused,
    "답 없음": _never,
    "5xx": lambda _: httpx.Response(503, text="down"),
    "토큰 거절": lambda _: httpx.Response(404, json={}),
    "틀린 모양": lambda _: httpx.Response(200, json={"items": [{"name": 3}]}),
    "JSON 아님": lambda _: httpx.Response(200, text="<html>"),
}


async def _surfaces(forest: ForestPlaces | None, monkeypatch: pytest.MonkeyPatch) -> dict[str, Any]:
    """숲·산이 아닌 장소를 여는 화면들의 답."""

    async def none(*_: Any, **__: Any) -> list[Any]:
        return []

    monkeypatch.setattr(search_api, "_search_my_pois", none)
    palace = _map_feature(feature_id=OTHER, name="경복궁")
    listed = {
        "feature": palace,
        "curations": [{"status": "included", "collection_key": HUNDRED["key"], **HUNDRED}],
    }
    client: Any = _Map(
        palace,
        bounds={"items": [palace], "clusters": [], "cluster_unit": "individual"},
        search={"items": [palace]},
        nearby={"items": [{**palace, "distance_m": 10.0}]},
        groups={"items": [listed]},
    )
    request: Any = SimpleNamespace(
        app=SimpleNamespace(state=SimpleNamespace()), state=SimpleNamespace()
    )
    unobserved = UnobservedFuelStations()
    direct = None if forest is None else DirectPlaces(forest)

    async def view(recommendations: list[Any] | None) -> Any:
        return await features_api.features_in_bounds(
            "user-1",
            client,
            forest=direct,
            bbox="127.4,37.4,127.7,37.7",
            zoom=14,
            kinds=None,
            category_groups=None,
            category=None,
            cluster_unit=None,
            recommendations=recommendations,
            limit=500,
            include_geometry=False,
        )

    with patch.object(
        features_api, "get_category_labels", AsyncMock(return_value=CategoryLabels({}))
    ):
        answers = {
            "상세": await features_api.get_feature_detail_card(
                OTHER, "user-1", client, None, None, None, direct, unobserved, None, None
            ),
            "지도": await view(None),
            "추천": await view(["tourism100", "forest"]),
            "가까운 장소": await features_api.features_nearby(
                "user-1",
                unobserved,
                None,
                client,
                direct,
                request,
                lon=127.5,
                lat=37.5,
                radius_m=1000,
                kinds=None,
                category=None,
                limit=100,
            ),
        }
    found = await search_api.unified_search(
        request,
        FOREST,
        SimpleNamespace(in_transaction=lambda: False),  # type: ignore[arg-type]
        client,
        direct,
        SimpleNamespace(search=AsyncMock(return_value={"candidates": []})),  # type: ignore[arg-type]
        None,
        None,
        unobserved,
        None,
        q="경복궁",
    )
    return {
        **{name: answer.data for name, answer in answers.items()},
        "검색": found.data.results,
        "MCP 검색": await _mcp_search(palace, forest),
    }


@pytest.mark.parametrize("circuit", ["닫힘", "열림"])
@pytest.mark.parametrize("outage", OUTAGES)
async def test_other_places_are_the_same_while_forest_is_down(
    monkeypatch: pytest.MonkeyPatch, outage: str, circuit: str
) -> None:
    monkeypatch.setattr(forest_client, "TIMEOUT_SECONDS", 0.05)
    normal = await _surfaces(None, monkeypatch)
    client = _client(OUTAGES[outage])
    if circuit == "열림":
        for _ in range(12):
            with pytest.raises(KorTravelForestUnavailable):
                await client.areas_containing(latitude=37.6, longitude=127.0)
            with pytest.raises(KorTravelForestUnavailable):
                await client.places_by_id([UUID(FOREST)])

    started = asyncio.get_running_loop().time()
    broken = await _surfaces(ForestPlaces(client), monkeypatch)
    assert asyncio.get_running_loop().time() - started < 1
    for name in ("지도", "추천"):
        assert broken[name].degraded_sources == ["features"]
        broken[name].degraded_sources = []
    assert broken == normal

    # 저장된 여행: 물어보지 못한 번호는 "없음"이 아니라 "모름"이고, 다음에 다시 묻는다.
    places = ForestPlaces(client)
    assert (await places.lookup([FOREST])).unsure == {FOREST}
    assert (await places.lookup([FOREST])).unsure == {FOREST}


# ── forest 계약 ───────────────────────────────────────────────────────────────

_PATHS = "/v1/service/exports/places"


def _parameters(path: str) -> dict[str, Any]:
    return {p["name"]: p["schema"] for p in SPEC["paths"][path]["get"]["parameters"]}


@pytest.mark.parametrize(
    ("model", "name"),
    [
        (ForestPlace, "ExportPlace"),
        (ForestPlaceDetail, "ExportPlaceDetail"),
        (TrailControl, "ExportTrailControl"),
        (TrailControls, "ExportTrailControls"),
    ],
)
def test_every_field_read_from_forest_is_in_its_contract(model: type[BaseModel], name: str) -> None:
    schema = SPEC["components"]["schemas"][name]
    for key, field in model.model_fields.items():
        if key == "transport_ref":  # transport가 준 장소에만 있는 칸
            continue
        assert key in schema["properties"], key
        if "null" in json_types(SPEC, schema["properties"][key]):
            assert type(None) in get_args(field.annotation), key
        if field.is_required():
            assert key in schema["required"], key


def test_the_contract_check_catches_a_wrong_row() -> None:
    schema = SPEC["components"]["schemas"]["ExportPlace"]
    assert schema_errors(SPEC, schema, _raw(), "$") == []
    assert schema_errors(SPEC, schema, _raw(name=None), "$")  # 검증기가 실제로 잡는다


def test_what_is_read_from_the_attached_rows_is_in_the_contract() -> None:
    detail = SPEC["components"]["schemas"]["ExportPlaceDetail"]["properties"]
    assert {"supplements", "supplements_truncated"} <= set(detail)
    row = SPEC["components"]["schemas"]["ExportPlaceSupplement"]["properties"]
    assert {
        "dataset",
        "name",
        "attribution",
        "attributes",
        "homepage_url",
        "reference_date",
        "collected_at",
        "match",
        "timing",
        "notice_group",
    } <= set(row)
    for name, known in (
        ("timing", {"current", "unknown", "planned", "past"}),
        ("notice_group", {"control", "other"}),
    ):
        assert next(set(x["enum"]) for x in row[name]["anyOf"] if "enum" in x) == known


async def test_requests_stay_within_the_contract() -> None:
    forest = _Forest(_raw())
    places = ForestPlaces(_client(forest))
    await places.lookup([FOREST])
    await places.search("산음", limit=100)
    await places.search("지리산 화장실", limit=100)
    await places.in_bounds((127.0, 37.0, 128.0, 43.0), listed=True)
    await places.areas_containing(latitude=37.6, longitude=127.0)

    # 장소 하나의 선과 산사태 예보는 `test_landslide_notices.py`, 추천 명단은 `test_curation_forest_items.py`가 본다.
    others = {
        f"{_PATHS}/{{place_id}}",  # `test_place_safety.py`도 본다.
        f"{_PATHS}/lists/{{list_id}}",
        "/v1/service/exports/source-features/{dataset}",
        "/v1/service/exports/trail-controls",  # `test_place_safety.py`가 본다. 묻는 값이 없다.
    }
    assert {r.url.path for r in forest.requests} == set(SPEC["paths"]) - others
    for request in forest.requests:
        allowed = _parameters(request.url.path)
        assert set(request.url.params) <= set(allowed)
        for name in request.url.params:
            shape = next((x for x in allowed[name].get("anyOf", []) if "maxItems" in x), {})
            most = shape.get("maxItems", allowed[name].get("maxItems"))
            assert most is None or len(request.url.params.get_list(name)) <= most
    assert _parameters(f"{_PATHS}/batch")["id"]["maxItems"] == MAX_BATCH_IDS
    assert _parameters(_PATHS)["limit"]["maximum"] == MAX_IN_BOUNDS
    assert _parameters(f"{_PATHS}/search")["limit"]["maximum"] == MAX_SEARCH
    assert _parameters(f"{_PATHS}/search")["q"]["maxLength"] == MAX_QUERY_LENGTH
    assert _parameters(f"{_PATHS}/search")["q"]["minLength"] == 2


@pytest.mark.parametrize(
    ("saved", "place", "same"),
    [
        # forest가 두 자료를 묶기 전에는 다른 번호가 없다.
        (FOREST, {}, []),
        (FOREST, {"map_place_ids": [TOUR, OTHER]}, [TOUR, OTHER]),
        # 수목원 자료의 번호로 저장한 곳: 지도에는 대표만 나온다.
        (
            OTHER,
            {"place_id": OTHER, "attributes": {"duplicate_of": {"place_id": FOREST}}},
            [FOREST],
        ),
        # 관광공사 번호로 저장한 곳
        (TOUR, {"map_place_ids": [TOUR, OTHER]}, [FOREST, OTHER]),
        # 길은 짝의 번호 없이 이름만 온다.
        (FOREST, {"attributes": {"duplicate_of": {"name": "다른 길"}}}, []),
        (FOREST, {"attributes": {"duplicate_of": {"place_id": "틀린 번호"}}}, []),
        (FOREST, {"attributes": {"duplicate_of": "틀린 모양"}}, []),
    ],
)
def test_same_numbers(saved: str, place: dict[str, Any], same: list[str]) -> None:
    assert same_numbers(ForestPlace.model_validate(_raw(**place)), saved) == same
