"""지도 단추 "숲·산" — 묶음마다 forest에서만 읽고, 넓은 화면에서는 묶고, 옛 forest에서도 아는 것은 보인다."""

from __future__ import annotations

import asyncio
from typing import Any, get_args

import httpx
import pytest

from app.api.v1 import features as features_api
from app.services import direct_places
from app.services.direct_places import GROUPS_AT_ONCE, DirectPlaces
from app.services.forest_groups import GROUP_DATASETS, ForestGroup, cluster
from app.services.forest_places import (
    NEW_DATASETS,
    SEARCH_DATASETS,
    ForestPlaces,
    Found,
    merge_items,
    to_summary,
)
from app.services.place_search import feature_item_to_result
from tests.unit.test_forest_places import (
    FOREST,
    OTHER,
    TRAIL,
    _client,
    _Forest,
    _Map,
    _map_feature,
    _place,
    _raw,
    _trail,
)

PEAK = "01a161cc-0000-7000-8000-000000000011"
BOX = (127.0, 37.0, 128.0, 38.0)


def _peak(place_id: str = PEAK, **over: Any) -> dict[str, Any]:
    values = {"dataset": "krmount_peaks", "category": "01020100", "name": "백운대"}
    return _raw(place_id, **{**values, "attributes": {}, **over})


class _OldForest(_Forest):
    """새 자료의 이름을 모르는 forest."""

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if set(request.url.params.get_list("dataset")) & set(NEW_DATASETS):
            self.requests.append(request)
            return httpx.Response(422, json={"title": "Unprocessable", "status": 422})
        return super().__call__(request)


async def _bounds(
    forest: _Forest | None, groups: list[ForestGroup], *, zoom: int = 14, **over: Any
) -> tuple[Any, list[Any]]:
    asked: list[Any] = []
    answer = {"items": over.pop("items", []), "clusters": over.pop("clusters", [])}
    client = _Map(bounds=answer, asked=asked)
    response = await features_api.features_in_bounds(
        "user-1",
        client,  # type: ignore[arg-type]
        forest=DirectPlaces(ForestPlaces(_client(forest))) if forest else None,
        bbox="127.0,37.0,128.0,38.0",
        zoom=zoom,
        forest_groups=groups,
        **{"kinds": None, "category_groups": None, "category": None, **over},
    )
    return response.data, asked


def test_every_group_has_known_datasets() -> None:
    assert set(GROUP_DATASETS) == set(get_args(ForestGroup))
    listed = [name for parts in GROUP_DATASETS.values() for names in parts for name in names]
    assert len(listed) == len(set(listed))
    assert set(listed) <= {*SEARCH_DATASETS, *NEW_DATASETS}
    assert set(NEW_DATASETS) <= set(listed)


async def test_only_woods_are_chosen_so_map_is_not_asked() -> None:
    forest = _Forest(_trail(), _peak(), _raw())
    data, asked = await _bounds(forest, ["trail"])
    assert {(item.name, item.category_label) for item in data.items} == {
        ("백운대코스", "국립공원 탐방로"),
        ("백운대", "봉우리"),
    }
    assert asked == []
    assert data.degraded_sources == []


async def test_woods_join_the_other_choices() -> None:
    cafe = {"feature_id": OTHER, "kind": "place", "name": "식당", "lon": 127.6, "lat": 37.6}
    data, asked = await _bounds(
        _Forest(_raw()), ["forest"], items=[_map_feature(), cafe], kinds=["place"]
    )
    assert len(asked) == 1
    assert sorted((item.name, item.forest_group) for item in data.items) == [
        ("산음자연휴양림", "forest"),
        ("식당", None),
    ]


async def test_wide_views_are_clustered_on_the_server() -> None:
    near = [_peak(f"01a161cc-0000-7000-8000-00000000010{i}", name=f"봉{i}") for i in range(3)]
    far = _peak(longitude=127.95, latitude=37.05, name="먼 봉")
    data, _asked = await _bounds(_Forest(*near, far), ["trail"], zoom=10)
    assert [item.name for item in data.items] == ["먼 봉"]
    (group,) = data.clusters
    assert group.feature_count == 3
    assert (group.coord.lon, group.coord.lat) == pytest.approx((127.57, 37.6))
    singles, _asked = await _bounds(_Forest(*near, far), ["trail"], zoom=13)
    assert len(singles.items) == 4


def test_places_without_a_position_are_not_clustered() -> None:
    assert cluster([{"lon": None, "lat": 37.0}], 9) == ([], [])


async def test_only_national_parks_are_drawn_from_the_protected_areas() -> None:
    def area(place_id: str, kind: str) -> dict[str, Any]:
        return _raw(
            place_id,
            dataset="knps_protected_areas",
            kind="area",
            name=kind,
            attributes={"area_kind": kind},
        )

    shelter = _raw(TRAIL, dataset="knps_shelters", name="대피소", attributes={})
    forest = _Forest(area(FOREST, "national_park"), area(OTHER, "wetland"), shelter)
    data, _asked = await _bounds(forest, ["park"])
    assert {item.name for item in data.items} == {"national_park", "대피소"}


async def test_shops_on_the_trail_are_never_shown() -> None:
    def facility(place_id: str, code: str) -> dict[str, Any]:
        values = {"place_type_code": code}
        return _raw(place_id, dataset="krmount_trail_facilities", name=code, attributes=values)

    forest = _Forest(facility(FOREST, "SPRING"), facility(OTHER, "FOOD"), facility(TRAIL, "ETC"))
    data, _asked = await _bounds(forest, ["facility"])
    assert {item.name: item.category_label for item in data.items} == {
        "SPRING": "약수터",
        "ETC": "숲길 시설",
    }
    found = await ForestPlaces(_client(forest)).search("가게", limit=10)
    assert found is not None
    assert {item["name"] for item in found} == {"SPRING", "ETC"}


async def test_an_old_forest_shows_what_it_knows() -> None:
    now = [0.0]
    forest = _OldForest(_trail())
    places = ForestPlaces(_client(forest), clock=lambda: now[0])
    direct = DirectPlaces(places)
    found = await direct.in_groups(BOX, ["trail", "facility"])
    assert found is not None
    assert [item["name"] for item in found.items] == ["백운대코스"]
    assert not found.missed
    sent = len(forest.requests)
    await direct.in_groups(BOX, ["trail"])
    assert len(forest.requests) == sent + 2  # 모르는 이름을 다시 보내지 않는다.
    searched = await places.search("백운대", limit=5)
    assert searched is not None
    assert len(searched) == 1
    now[0] = 601.0
    sent = len(forest.requests)
    await direct.in_groups(BOX, ["trail"])
    assert len(forest.requests) == sent + 3


async def test_another_422_does_not_make_forest_look_old() -> None:
    refusing = [True]
    forest = _Forest(_trail(), _peak())

    def handler(request: httpx.Request) -> httpx.Response:
        if refusing[0]:
            return httpx.Response(422, json={"title": "Unprocessable", "status": 422})
        return forest(request)

    places = ForestPlaces(_client(handler))
    assert await places.search("백운대", limit=5) is None
    refusing[0] = False
    found = await DirectPlaces(places).in_groups(BOX, ["trail"])
    assert found is not None
    assert {item["name"] for item in found.items} == {"백운대코스", "백운대"}


async def test_a_view_outside_the_country_is_not_asked() -> None:
    forest = _Forest(_peak())
    found = await DirectPlaces(ForestPlaces(_client(forest))).in_groups(
        (132.0, 37.0, 132.0, 38.0), ["trail"]
    )
    assert found is not None
    assert (found.items, found.missed, forest.requests) == ([], False, [])


async def test_one_view_asks_a_few_at_a_time() -> None:
    now, most = [0], [0]

    class Slow:
        async def in_bounds(self, *_: Any, **__: Any) -> Found:
            now[0] += 1
            most[0] = max(most[0], now[0])
            await asyncio.sleep(0)
            now[0] -= 1
            return Found()

    direct = DirectPlaces(Slow())  # type: ignore[arg-type]
    found = await direct.in_groups(BOX, list(GROUP_DATASETS))
    assert found is not None
    assert not found.missed
    assert most[0] == GROUPS_AT_ONCE


async def test_a_slow_forest_shows_what_came_and_does_not_hold_the_map(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(direct_places, "GROUPS_SECONDS", 0.05)

    class Uneven:
        slow = ("knps_trails",)

        async def in_bounds(self, *_: Any, datasets: Any, **__: Any) -> Found:
            if set(self.slow) & set(datasets):
                await asyncio.sleep(60)
            return Found()

    places = Uneven()
    direct = DirectPlaces(places)  # type: ignore[arg-type]
    async with asyncio.timeout(5):
        found = await direct.in_groups(BOX, ["trail", "view"])
        assert found is not None
        assert found.missed
        places.slow = tuple(name for part in GROUP_DATASETS["trail"] for name in part)
        assert await direct.in_groups(BOX, ["trail"]) is None


async def test_the_map_is_asked_while_forest_is_answering(monkeypatch: pytest.MonkeyPatch) -> None:
    asked = asyncio.Event()
    ask_map = _Map.features_in_bounds

    async def after_map(*_: Any) -> Found:
        await asked.wait()
        return Found()

    async def watched(self: _Map, **query: Any) -> Any:
        asked.set()
        return await ask_map(self, **query)

    monkeypatch.setattr(DirectPlaces, "in_groups", after_map)
    monkeypatch.setattr(_Map, "features_in_bounds", watched)
    async with asyncio.timeout(5):
        data, _asked = await _bounds(_Forest(), ["trail"], kinds=["place"])
    assert data.degraded_sources == []


async def test_a_forest_that_is_down_is_told_apart_from_no_places() -> None:
    for forest in (_Forest(status=502), None):
        data, _asked = await _bounds(forest, ["trail", "view"])
        assert (data.items, data.degraded_sources) == ([], ["features"])
    empty, _asked = await _bounds(_Forest(), ["trail"])
    assert (empty.items, empty.degraded_sources) == ([], [])


async def test_a_cut_list_is_told() -> None:
    data, _asked = await _bounds(_Forest(_peak(), truncated=True), ["trail"])
    assert (data.truncated, data.forest_truncated) == (True, True)
    whole, _asked = await _bounds(_Forest(_peak()), ["trail"])
    assert (whole.truncated, whole.forest_truncated) == (False, False)


async def test_woods_do_not_push_out_the_other_choices() -> None:
    peaks = [_peak(f"01a161cc-0000-7000-8000-0000000001{i:02}", name=f"봉{i}") for i in range(20)]
    cafes = [
        {
            "feature_id": f"01a161cc-0000-7000-8000-0000000002{i:02}",
            "kind": "place",
            "name": f"식당{i}",
            "lon": 127.6,
            "lat": 37.6,
        }
        for i in range(20)
    ]

    async def shown(count: int) -> tuple[int, int, bool]:
        data, _asked = await _bounds(
            _Forest(*peaks), ["trail"], items=cafes[:count], kinds=["place"], limit=10
        )
        woods = sum(item.forest_group == "trail" for item in data.items)
        return woods, len(data.items) - woods, data.forest_truncated

    assert await shown(20) == (5, 5, True)
    assert await shown(2) == (8, 2, True)


def test_search_results_name_the_kind_of_place() -> None:
    _kept, (item,) = merge_items([], [to_summary(_place(_peak()))])
    result = feature_item_to_result(item)
    assert result is not None
    assert result.category_label == "봉우리"
    assert result.category == "01020100"
