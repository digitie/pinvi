"""여객선 항구를 transport 목록에서 바로 읽는다 — 번호 찾기, Map과 하나로 합치기, 막혔을 때의 동작."""

from __future__ import annotations

from collections.abc import Callable
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock
from uuid import UUID

import httpx
import pytest

from app.api.v1 import features as features_api
from app.api.v1 import search as search_api
from app.clients.kor_travel_forest import KorTravelForestClient
from app.clients.kor_travel_map import KorTravelMapUnavailable
from app.clients.kor_travel_transport import KorTravelTransportClient
from app.schemas.feature import FerryPortTransportRef, PlaceDetailCard
from app.services.category_labels import CategoryLabels
from app.services.direct_places import DirectPlaces, get_optional_direct_places
from app.services.feature_detail import build_detail_card
from app.services.ferry_ports import FerryPorts, display_name
from app.services.forest_places import ForestPlaces, read_feature, to_feature, trip_card
from app.services.fuel_unobserved import UnobservedFuelStations

KEPT = "01a161cc-0000-7000-8000-0000000000a1"  # Map의 번호를 이어받은 항구
NEW = "01a161cc-0000-5000-8000-0000000000a2"  # Map에 없는 항구
IDLE = "01a161cc-0000-7000-8000-0000000000a3"  # 배가 없는 항구
GONE = "01a161cc-0000-7000-8000-0000000000a4"  # 원천에서 사라진 항구
MERGED = "01a161cc-0000-7000-8000-0000000000a5"  # Map이 KEPT에 합친 옛 번호
OLD = "f_1100000000_p_a1b2c3"  # KEPT의 옛 모양 번호. UUID가 아니다
OTHER = "01a161cc-0000-7000-8000-0000000000ff"


def _port(feature_id: str, name: str, **over: Any) -> dict[str, Any]:
    return {
        "feature_id": feature_id,
        "port_key": f"data_go_kr_maritime:{feature_id[-2:]}",
        "name": name,
        "category": "06060000",
        "coord": {"lon": 126.4, "lat": 34.8},
        "coord_source": "manual",
        "address": {"road": "전남 목포시 해안로 1", "jibun": None},
        "previous_feature_ids": [],
        "has_departures": True,
        "distance_m": None,
        "retired_at": None,
        **over,
    }


PORTS = [
    _port(KEPT, "덕적도_진리", previous_feature_ids=[MERGED, OLD]),
    _port(NEW, "목포", coord=None),
    _port(IDLE, "빈배", has_departures=False),
    _port(GONE, "옛섬", retired_at="2026-12-01T00:00:00Z"),
]
Answer = Callable[[httpx.Request], httpx.Response]


def _page(
    items: list[dict[str, Any]], *, total: int | None = None, cursor: str | None = None
) -> Any:
    return httpx.Response(
        200,
        json={
            "data": {
                "items": items,
                "truncated": False,
                "freshness": {"item_count": len(items) if total is None else total},
            },
            "meta": {"page": {"next_cursor": cursor}},
        },
    )


class _Transport:
    def __init__(self, answer: Answer | None = None) -> None:
        self.answer: Answer = answer or (lambda _: _page(PORTS))
        self.cursors: list[str | None] = []
        http = httpx.AsyncClient(
            base_url="http://transport.test", transport=httpx.MockTransport(self._handle)
        )
        self.client = KorTravelTransportClient(http, service_token="t")

    def _handle(self, request: httpx.Request) -> httpx.Response:
        assert request.url.path == "/v1/service/transport/ferry-ports"
        self.cursors.append(request.url.params.get("cursor"))
        return self.answer(request)


async def _loaded(transport: _Transport | None = None) -> FerryPorts:
    ports = FerryPorts()
    assert await ports.refresh((transport or _Transport()).client)
    return ports


class _Map:
    def __init__(self, **surfaces: Any) -> None:
        self.surfaces = surfaces
        self.asked: list[dict[str, Any]] = []

    async def get_feature(self, _feature_id: str, **_: Any) -> Any:
        answer = self.surfaces.get("feature")
        if isinstance(answer, Exception):
            raise answer
        return answer

    async def features_in_bounds(self, **query: Any) -> Any:
        self.asked.append(query)
        return self.surfaces["bounds"]

    async def search_features(self, **_: Any) -> Any:
        return self.surfaces["search"]

    async def categories(self) -> dict[str, Any]:
        return {"items": []}


def _map_port(feature_id: str, name: str, **over: Any) -> dict[str, Any]:
    return {
        "feature_id": feature_id,
        "kind": "place",
        "name": name,
        "category": "06060000",
        "lon": 129.0,
        "lat": 35.1,
        "marker_icon": "ferry",
        "marker_color": "P-10",
        **over,
    }


# ── 목록 읽기 ─────────────────────────────────────────────────────────────────


async def test_every_page_is_read_before_the_list_is_used() -> None:
    transport = _Transport(
        lambda request: (
            _page(PORTS[2:], total=4)
            if request.url.params.get("cursor") == "next"
            else _page(PORTS[:2], total=4, cursor="next")
        )
    )
    ports = await _loaded(transport)
    assert transport.cursors == [None, "next"]
    assert set((await ports.lookup([KEPT, NEW, IDLE, GONE, OTHER])).places) == {
        KEPT,
        NEW,
        IDLE,
        GONE,
    }


async def test_reading_starts_over_when_the_data_changes_midway() -> None:
    answers = [
        _page(PORTS[:2], total=4, cursor="next"),
        httpx.Response(409, json={"code": "TRANSPORT_STATE_GENERATION_EXPIRED"}),
        _page(PORTS),
    ]
    transport = _Transport(lambda _: answers.pop(0))
    await _loaded(transport)
    assert transport.cursors == [None, "next", None]


@pytest.mark.parametrize(
    "broken",
    [
        lambda _: _page(PORTS, total=5),
        lambda _: _page([*PORTS, _port(MERGED, "겹침")]),
        lambda _: _page([{**PORTS[0], "feature_id": None}]),
        lambda _: httpx.Response(200, json={"data": {"items": [], "freshness": {"item_count": 0}}}),
        lambda _: _page([], cursor="again"),
        lambda _: _page(PORTS[1:]),
        lambda _: httpx.Response(503, json={"code": "TRANSIENT_DB"}),
        lambda _: httpx.Response(404, json={"code": "NOT_FOUND"}),
    ],
    ids=[
        "개수",
        "번호 겹침",
        "번호 없음",
        "쪽 표시 없음",
        "끝없는 쪽",
        "번호 빠짐",
        "장애",
        "목록 없음",
    ],
)
async def test_a_bad_answer_keeps_the_last_list(broken: Answer) -> None:
    transport = _Transport()
    ports = await _loaded(transport)
    transport.answer = broken
    assert not await ports.refresh(transport.client)
    found = await ports.lookup([KEPT, OTHER])
    assert set(found.places) == {KEPT}
    assert not found.unsure


@pytest.mark.parametrize(
    "answer",
    [
        lambda _: httpx.Response(404, json={"code": "NOT_FOUND"}),
        lambda _: httpx.Response(404, json={"detail": "Not Found"}),
        lambda _: _page([{k: v for k, v in PORTS[0].items() if k != "feature_id"}]),
    ],
    ids=["경로 없음", "코드 없는 404", "번호 칸 없음"],
)
async def test_an_unread_list_is_unsure_but_a_missing_one_is_not(answer: Answer) -> None:
    transport = _Transport(lambda _: httpx.Response(503, json={"code": "TRANSIENT_DB"}))
    ports = FerryPorts()
    await ports.refresh(transport.client)
    assert (await ports.lookup([KEPT, "f_old"])).unsure == {KEPT}
    transport.answer = answer
    await ports.refresh(transport.client)
    assert not (await ports.lookup([KEPT])).unsure


# ── 모양 ──────────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("raw", "shown"),
    [
        ("백령도", "백령도 여객선터미널"),
        ("덕적도_진리", "덕적도 진리 여객선터미널"),
        ("연안부두", "연안부두"),
        ("제주항", "제주항"),
    ],
)
def test_names_follow_the_rule_map_saved_them_with(raw: str, shown: str) -> None:
    assert display_name(raw) == shown


async def test_a_port_opens_with_its_timetable_key() -> None:
    ports = await _loaded()
    place = (await ports.lookup([KEPT])).places[KEPT]
    feature = to_feature(place, KEPT)
    assert (feature["marker_icon"], feature["marker_color"]) == ("ferry", "P-10")
    card = build_detail_card(feature, CategoryLabels())
    assert isinstance(card, PlaceDetailCard)
    assert isinstance(card.transport_ref, FerryPortTransportRef)
    assert card.transport_ref.port_key == "data_go_kr_maritime:a1"


async def test_a_retired_port_keeps_its_last_name_and_place() -> None:
    place = (await (await _loaded()).lookup([GONE])).places[GONE]
    assert place.retired_at is not None
    card = trip_card(place, GONE)
    assert (card["name"], card["coord"]) == ("옛섬 여객선터미널", {"lon": 126.4, "lat": 34.8})


# ── 번호로 찾기 ───────────────────────────────────────────────────────────────


async def test_saved_numbers_open_without_map() -> None:
    direct = DirectPlaces(ports=await _loaded())
    down = _Map(feature=KorTravelMapUnavailable("down"))
    for number in (KEPT, MERGED, OLD, NEW, IDLE):
        feature = await read_feature(down, direct, number)  # type: ignore[arg-type]
        assert feature is not None
        assert feature["feature_id"] == number


async def test_the_position_comes_from_transport() -> None:
    direct = DirectPlaces(ports=await _loaded())
    wrong = _Map(
        feature=_map_port(KEPT, "덕적도 진리 여객선터미널", address={}, urls={}, detail={})
    )
    feature = await read_feature(wrong, direct, KEPT)  # type: ignore[arg-type]
    assert feature is not None
    assert (feature["lon"], feature["lat"]) == (126.4, 34.8)


async def test_unknown_is_not_absent_until_the_list_is_read() -> None:
    absent = _Map(feature=None)
    with pytest.raises(KorTravelMapUnavailable):
        await read_feature(absent, DirectPlaces(ports=FerryPorts()), OTHER)  # type: ignore[arg-type]
    assert await read_feature(absent, DirectPlaces(ports=await _loaded()), OTHER) is None  # type: ignore[arg-type]


async def test_an_old_number_opens_by_the_number_saved_with_it() -> None:
    old = "f_1100000000_p_unknown"
    ports = await _loaded()
    assert (await ports.lookup([old])).places == {}
    direct = DirectPlaces(ports=ports)
    assert set((await direct.lookup([old], {old: UUID(NEW)})).places) == {old}
    feature = await read_feature(_Map(feature=None), direct, old, UUID(NEW))  # type: ignore[arg-type]
    assert feature is not None
    assert (feature["feature_id"], feature["name"]) == (old, "목포 여객선터미널")
    assert (await FerryPorts().lookup([old], {old: UUID(NEW)})).unsure == {old}


# ── 지도와 검색 ───────────────────────────────────────────────────────────────


async def _in_bounds(
    ports: FerryPorts, client: _Map, zoom: int, *, forest: ForestPlaces | None = None, **over: Any
) -> Any:
    query = {
        "kinds": None,
        "category_groups": None,
        "exclude_category_groups": None,
        "unclustered_category_groups": None,
        "recommendations": None,
        "category": None,
        "cluster_unit": None,
        "include_geometry": False,
        "limit": 500,
        **over,
    }
    answer = await features_api.features_in_bounds(
        "user", client, DirectPlaces(forest, ports), bbox="125,33,130,38", zoom=zoom, **query
    )
    return answer.data


async def test_one_port_is_shown_once_with_the_transport_position() -> None:
    client = _Map(
        bounds={
            "items": [
                _map_port(KEPT, "옛 이름"),
                _map_port(IDLE, "빈배"),
                _map_port(GONE, "옛섬"),
                _map_port(MERGED, "합친 곳"),
                _map_port(OTHER, "식당", category="02010000"),
            ],
            "clusters": [],
        }
    )
    data = await _in_bounds(await _loaded(), client, 14)
    assert [item.feature_id for item in data.items] == [KEPT, OTHER]
    assert data.items[0].coord.lon == 126.4


async def test_ports_are_single_on_a_wide_map_when_asked() -> None:
    def wide() -> _Map:
        return _Map(bounds={"items": [], "clusters": [], "cluster_unit": "sido"})

    ports = await _loaded()
    asked = {"category_groups": ["06060000"], "unclustered_category_groups": ["06060000"]}
    data = await _in_bounds(ports, wide(), 9, **asked)
    assert [item.feature_id for item in data.items] == [KEPT]
    # 고르지 않으면 넓은 지도에 더하지 않는다.
    assert (await _in_bounds(ports, wide(), 9)).items == []


@pytest.mark.parametrize("zoom", [9, 14])
async def test_ports_of_map_stay_while_transport_gives_no_list(zoom: int) -> None:
    """transport가 목록을 아직 주지 않으면 빠진 것이 없다. 한 번도 읽지 못했으면 빠진 것이 있다고 알린다."""
    not_provided, unread = FerryPorts(), FerryPorts()
    assert not await not_provided.refresh(_Transport(lambda _: httpx.Response(404, json={})).client)
    assert not await unread.refresh(_Transport(lambda _: httpx.Response(502, text="down")).client)
    client = _Map(bounds={"items": [_map_port(KEPT, "목포")], "clusters": []})
    asked = {"category_groups": ["06060000"], "unclustered_category_groups": ["06060000"]}
    for ports, missing in ((not_provided, []), (unread, ["features"])):
        data = await _in_bounds(ports, client, zoom, **asked)
        assert [item.feature_id for item in data.items] == [KEPT]
        assert data.degraded_sources == missing
        assert (await DirectPlaces(ports=ports).search("목포", limit=5)) == ([], not missing)


async def test_other_choices_do_not_bring_ports() -> None:
    client = _Map(bounds={"items": [], "clusters": []})
    data = await _in_bounds(await _loaded(), client, 14, category_groups=["02010000"])
    assert data.items == []


async def test_search_finds_a_port_that_map_does_not_have(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(search_api, "_search_my_pois", AsyncMock(return_value=[]))
    response = await search_api.unified_search(
        SimpleNamespace(),  # type: ignore[arg-type]
        KEPT,
        SimpleNamespace(in_transaction=lambda: False),  # type: ignore[arg-type]
        _Map(search={"items": []}),  # type: ignore[arg-type]
        DirectPlaces(ports=await _loaded()),
        SimpleNamespace(search=AsyncMock(return_value={"candidates": []})),  # type: ignore[arg-type]
        None,
        None,
        UnobservedFuelStations(),
        None,
        q="목포",
    )
    assert [item.feature_id for item in response.data.results] == [NEW]
    assert "features" not in response.data.degraded_sources


async def test_search_lists_ports_without_boats_last_and_never_retired_ones() -> None:
    ports = await _loaded(
        _Transport(
            lambda _: _page(
                [
                    _port(IDLE, "섬", has_departures=False),
                    _port(KEPT, "덕적도_진리섬"),
                    _port(GONE, "옛섬", retired_at="2026-12-01T00:00:00Z"),
                ]
            )
        )
    )
    # "여객선터미널"은 모든 이름에 든다.
    assert [str(place.place_id) for place in ports.search("여객선", limit=5)] == [KEPT, IDLE]
    assert [str(place.place_id) for place in ports.in_bounds((125, 33, 130, 38))] == [KEPT]


async def test_one_source_down_does_not_stop_the_other() -> None:
    def down(_: httpx.Request) -> httpx.Response:
        return httpx.Response(502, text="down")

    http = httpx.AsyncClient(base_url="http://forest.test", transport=httpx.MockTransport(down))
    woods = ForestPlaces(KorTravelForestClient(http, service_token="fixture-" * 5))
    direct = DirectPlaces(woods, await _loaded())
    found = await direct.lookup([KEPT, OTHER])
    assert set(found.places) == {KEPT}
    assert found.unsure == {OTHER}
    items, complete = await direct.search("덕적도", limit=5)
    assert ([item["feature_id"] for item in items], complete) == ([KEPT], False)
    around = await direct.in_bounds((125, 33, 130, 38))
    assert around is not None
    assert [item["feature_id"] for item in around.items] == [KEPT]
    assert around.missed
    # 숲만 고른 조회는 "없음"이 아니라 "읽지 못함"이다.
    assert await direct.in_bounds((125, 33, 130, 38), datasets=("krforest_welfare",)) is None


async def test_the_map_says_when_one_of_the_sources_is_missing() -> None:
    http = httpx.AsyncClient(
        base_url="http://forest.test",
        transport=httpx.MockTransport(lambda _: httpx.Response(502, text="down")),
    )
    woods = ForestPlaces(KorTravelForestClient(http, service_token="fixture-" * 5))
    for source, missing in ((woods, ["features"]), (None, [])):
        client = _Map(bounds={"items": [], "clusters": []})
        data = await _in_bounds(await _loaded(), client, 14, forest=source)
        assert [item.feature_id for item in data.items] == [KEPT]
        assert data.degraded_sources == missing


def test_nothing_is_added_when_no_source_is_connected() -> None:
    app = SimpleNamespace(state=SimpleNamespace())
    assert get_optional_direct_places(SimpleNamespace(app=app)) is None  # type: ignore[arg-type]
