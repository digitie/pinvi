"""산사태 예보 안내 — 발효 판정, 지역 맞추기, "없음"과 "모름"을 가르기, 꺼짐."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from itertools import pairwise
from pathlib import Path
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock
from uuid import UUID

import httpx
import pytest
from fastapi import FastAPI, HTTPException

from app.api.v1 import features as features_api
from app.clients.kor_travel_forest import KorTravelForestClient, KorTravelForestUnavailable
from app.clients.kor_travel_geo import KorTravelGeoClient, KorTravelGeoError
from app.clients.kor_travel_map import KorTravelMapFeatureNotFound, KorTravelMapUnavailable
from app.core.config import Settings
from app.schemas.landslide import LandslideNoticeResponse
from app.schemas.source_place import SourcePlace
from app.services import landslide_notices, place_sigungu
from app.services.category_labels import CategoryLabels
from app.services.direct_places import DirectPlaces
from app.services.forest_places import ForestPlaces, Lookup
from app.services.fuel_unobserved import UnobservedFuelStations
from app.services.landslide_notices import (
    LandslideNotices,
    area_of,
    is_target,
    landslide_notices_lifespan,
    parse,
)
from app.services.place_sigungu import (
    PlaceSigungu,
    Sigungu,
    covering_circle,
    haversine_m,
    parse_regions,
    points_along,
)
from tests.openapi_subset import schema_errors

SPEC = json.loads(
    (Path(__file__).parents[1] / "contract" / "kor-travel-forest-openapi.json").read_text("utf-8")
)
KST_NOW = datetime(2026, 7, 18, 14, 32, tzinfo=UTC) - timedelta(hours=9)
PLACE = "01a161cc-0000-7000-8000-000000000001"
TRAIL = "01a161cc-0000-7000-8000-000000000002"
SOURCE = "/v1/service/exports/source-features/krforest_landslide_forecast_issues"

#: 시험용 지도 — 경도 띠마다 시군구 하나. (서쪽 끝, 시도 코드, 시도, 시군구 코드, 시군구)
BANDS = [
    (127.0, "41", "경기도", "41820", "가평군"),
    (127.2, "51", "강원특별자치도", "51110", "춘천시"),
    (127.4, "51", "강원특별자치도", "51720", "홍천군"),
    (127.6, "48", "경상남도", "48121", "창원시 의창구"),
    (127.8, "41", "경기도", "41111", "수원시 장안구"),
    (128.0, "36", "세종특별자치시", "36110", "세종특별자치시"),
    (128.2, "12", "전남광주통합특별시", "12210", "동구"),
    (128.4, None, "", "", ""),  # 바다
]
DEGREE_KM = 88.0  # 북위 37.5도의 경도 1도


def _forecast(institution: Any = "경기도 가평군", kind: Any = "주의보", **over: Any) -> dict:
    issued = KST_NOW - timedelta(hours=5)
    return {
        "forecast_kind": kind,
        "issuing_institution": institution,
        "source_status": "발령",
        "issued_at": issued.isoformat(),
        "ends_at": (issued + timedelta(hours=48)).isoformat(),
        "is_end_assumed": True,
        "analyzed_at": None,
        **over,
    }


def _page(*rows: dict, **state: Any) -> dict[str, Any]:
    at = "2026-07-18T05:20:00Z"
    return {
        "generated_at": at,
        "collection": {
            "source": "krforest_landslide_forecast_issues",
            "failed": False,
            "stale": False,
            "last_attempt_failed": False,
            "last_applied_at": at,
            "last_success_at": at,
            "partially_unread": False,
            **state,
        },
        "dataset": {
            "dataset": "krforest_landslide_forecast_issues",
            "title": "산사태 예보",
            "provider": "python-krforest-api",
            "entity_type": "landslide_forecast_issue",
            "kind": "notice",
            "category": "99000000",
            "attribution": "산림청",
            "source_url": "https://www.data.go.kr/data/15074798/openapi.do",
            "subsets": {},
        },
        "items": [
            {
                "source_entity_id": f"row-{index}",
                "name": "산사태 예보",
                "attributes": row,
                "revision": 1,
                "changed_at": at,
                "first_seen_at": at,
                "last_seen_at": at,
                "raw": {},
                "raw_payload_hash": "hash",
            }
            for index, row in enumerate(rows)
        ],
        "has_more": False,
        "next_cursor": None,
    }


def _place(place_id: str = PLACE, lon: float | None = 127.1, **over: Any) -> dict[str, Any]:
    return {
        "place_id": place_id,
        "dataset": "krforest_recreation_forests",
        "kind": "place",
        "category": "03030000",
        "name": "잣향기자연휴양림",
        "latitude": 37.5,
        "longitude": lon,
        "attributes": {},
        "revision": 1,
        "changed_at": "2026-07-01T00:00:00Z",
        **over,
    }


def _trail(*lons: float, **over: Any) -> dict[str, Any]:
    return _place(
        TRAIL,
        lons[0] if lons else 127.1,
        **{
            "dataset": "krforest_mountain_trails",
            "kind": "route",
            "category": "01080500",
            "geometry": {"type": "LineString", "coordinates": [[lon, 37.5, 300] for lon in lons]}
            if lons
            else None,
            **over,
        },
    )


class _World:
    """forest와 geo를 함께 흉내 낸다. 무엇을 몇 번 불렀는지 센다."""

    def __init__(self, *forecasts: dict, places: tuple[dict, ...] = (), **state: Any) -> None:
        self.page: Any = _page(*forecasts, **state)
        self.places = {item["place_id"]: item for item in places}
        self.geo_down = False
        self.now = KST_NOW
        self.forest_calls: list[httpx.Request] = []
        self.geo_calls: list[dict[str, Any]] = []
        transport = httpx.MockTransport(self._forest)
        self.forest = KorTravelForestClient(
            httpx.AsyncClient(base_url="http://forest.test", transport=transport),
            service_token="fixture-" * 5,
        )
        self.geo = KorTravelGeoClient(
            httpx.AsyncClient(base_url="http://geo.test", transport=httpx.MockTransport(self._geo)),
            api_key="fixture-key",
            backoff_base_seconds=0.0,
        )
        self.regions = PlaceSigungu(self.forest, self.geo)
        self.notices = LandslideNotices(self.forest, self.regions, now=lambda: self.now)
        self.forest_places = ForestPlaces(self.forest)
        self.map: Any = SimpleNamespace(get_feature=self._map)
        self.map_answer: Any = None

    async def _map(self, _feature_id: str) -> Any:
        if isinstance(self.map_answer, Exception):
            raise self.map_answer
        return self.map_answer

    def _forest(self, request: httpx.Request) -> httpx.Response:
        self.forest_calls.append(request)
        path = request.url.path
        if path == SOURCE:
            page = self.page(request) if callable(self.page) else self.page
            return page if isinstance(page, httpx.Response) else httpx.Response(200, json=page)
        if path.endswith("/batch"):
            ids = request.url.params.get_list("id")
            items = [{"requested_id": key, "place": self.places.get(key)} for key in ids]
            return httpx.Response(200, json={"items": items})
        if path.endswith("/places"):
            body = {"items": list(self.places.values()), "truncated": False}
            return httpx.Response(200, json=body)
        return httpx.Response(200, json=self.places[path.rsplit("/", 1)[1]])

    def _geo(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        self.geo_calls.append(body)
        if self.geo_down:
            return httpx.Response(503, json={})
        lon, reach = body["lon"], body["radius_km"] / DEGREE_KM
        sido, sigungu = {}, []
        for (west, code, name, sgg_code, sgg), (east, *_) in pairwise(BANDS):
            if code is None or lon + reach < west or lon - reach >= east:
                continue
            relation = "contains" if west <= lon < east else "overlaps"
            sido[code] = {"code": code, "name": name, "relation": relation}
            sigungu.append({"code": sgg_code, "name": sgg, "relation": relation})
        return httpx.Response(
            200, json={"status": "OK", "sido": list(sido.values()), "sigungu": sigungu, "emd": []}
        )

    async def ask(self, feature_id: str = PLACE) -> LandslideNoticeResponse:
        answer = await features_api.get_landslide_notice(
            feature_id, "user", self.map, DirectPlaces(self.forest_places), self.notices
        )
        assert answer.data is not None
        return answer.data

    async def read_and_ask(self, feature_id: str = PLACE) -> LandslideNoticeResponse:
        assert await self.notices.refresh()
        return await self.ask(feature_id)


def _seen(answer: LandslideNoticeResponse) -> tuple[str, list[tuple[str, str]]]:
    return answer.status, [(item.issuer, item.kind) for item in answer.notices]


# ── 지역 이름 ─────────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("institution", "area"),
    [
        ("경기도 가평군", ("41", "가평군")),
        ("경상남도 창원시", ("48", "창원시")),
        ("강원도 춘천시", ("51", "춘천시")),
        ("전라북도 전주시", ("52", "전주시")),
        ("광주광역시 동구", ("46", "동구")),
        ("전라남도 구례군", ("46", "구례군")),
        ("전남광주통합특별시 구례군", ("46", "구례군")),
        ("세종특별자치시", ("36", None)),
        ("경기도", ("41", None)),
        ("경상북도 북부지소", ("47", None)),
        ("광주시", None),  # 경기도 광주시일 수도 있다
        ("산림청", None),
        ("", None),
    ],
)
def test_institution_name_gives_the_area(institution: str, area: tuple | None) -> None:
    assert area_of(institution) == (Sigungu(*area) if area else None)


@pytest.mark.parametrize(
    ("lon", "institution", "shown"),
    [
        (127.7, "경상남도 창원시", True),  # 창원시 의창구에 있는 장소
        (127.9, "경기도 수원시", True),
        (127.1, "경기도 수원시", False),
        (127.1, "경기도", True),
        (127.9, "경기도", True),
        (127.3, "경기도", False),
        (128.1, "세종특별자치시", True),
        (128.3, "광주광역시 동구", True),
        (128.3, "대구광역시 동구", False),
        (127.5, "강원도 홍천군", True),
    ],
)
async def test_notice_reaches_only_places_in_its_area(
    lon: float, institution: str, shown: bool
) -> None:
    world = _World(_forecast(institution), places=(_place(lon=lon),))
    assert _seen(await world.read_and_ask()) == (
        "ok",
        [(institution, "주의보")] if shown else [],
    )


async def test_place_just_off_the_coast_uses_the_nearest_area() -> None:
    world = _World(_forecast("광주광역시 동구"), places=(_place(lon=128.403),))
    assert len((await world.read_and_ask()).notices) == 1


# ── 등산로 ────────────────────────────────────────────────────────────────────


async def test_trail_shows_every_sigungu_it_passes() -> None:
    world = _World(
        _forecast("강원도 홍천군", "경보"),
        _forecast("경기도 가평군"),
        _forecast("경상남도 창원시"),
        places=(_trail(127.15, 127.45),),
    )
    assert _seen(await world.read_and_ask(TRAIL)) == (
        "ok",
        [("강원도 홍천군", "경보"), ("경기도 가평군", "주의보")],
    )
    asked = len(world.geo_calls)
    await world.ask(TRAIL)
    assert len(world.geo_calls) == asked  # 찾은 시군구는 기억한다


async def test_trail_near_but_not_in_a_sigungu_does_not_show_it() -> None:
    # 원은 춘천까지 덮지만 길은 가평 안에서 돌아 나온다.
    line = [[127.15, 37.4], [127.19, 37.5], [127.15, 37.6]]
    trail = _trail(127.15, geometry={"type": "MultiLineString", "coordinates": [line]})
    world = _World(_forecast("강원도 춘천시"), places=(trail,))
    assert _seen(await world.read_and_ask(TRAIL)) == ("ok", [])
    assert len(world.geo_calls) > 1


async def test_ridge_trail_on_the_border_shows_both_sides() -> None:
    world = _World(_forecast("강원도 춘천시"), places=(_trail(127.1, 127.1995),))
    assert len((await world.read_and_ask(TRAIL)).notices) == 1


async def test_trail_is_not_walked_when_nothing_around_it_is_in_effect() -> None:
    world = _World(_forecast("경상남도 창원시"), places=(_trail(127.15, 127.45),))
    assert _seen(await world.read_and_ask(TRAIL)) == ("ok", [])
    assert len(world.geo_calls) == 1
    # 그 뒤 둘레에 새로 발령되면 그때 길을 따라 묻는다.
    world.page = _page(_forecast("강원도 춘천시"))
    assert len((await world.read_and_ask(TRAIL)).notices) == 1


async def test_trail_without_a_line_is_not_called_clear() -> None:
    world = _World(_forecast(), places=(_trail(),))
    assert _seen(await world.read_and_ask(TRAIL)) == ("unknown", [])

    # Map에만 있는 길은 시작점만 안다.
    other = _World(_forecast())
    other.map_answer = {"kind": "route", "lon": 127.1, "lat": 37.5}
    assert _seen(await other.read_and_ask(TRAIL)) == ("partial", [("경기도 가평군", "주의보")])
    other.map_answer = {"kind": "route", "lon": 127.3, "lat": 37.5}
    assert _seen(await other.ask(TRAIL)) == ("unknown", [])


def test_points_follow_the_line_at_a_fixed_step() -> None:
    line = [(127.0, 37.5), (127.004, 37.5), (127.03, 37.5)]
    points = list(points_along([line]))
    gaps = [haversine_m(*a, *b) for a, b in pairwise(points)]
    assert (points[0], points[-1]) == (line[0], line[-1])
    assert gaps[:-1] == pytest.approx([500.0] * (len(gaps) - 1), abs=1)
    assert gaps[-1] <= 501
    long = list(points_along([[(126.0, 37.5), (129.0, 37.5)]]))
    assert len(long) <= place_sigungu.MAX_POINTS + 2


def test_circle_covers_the_whole_line() -> None:
    lines = [[(127.0, 37.0), (127.3, 37.9)], [(127.9, 37.2)]]
    center, radius_km = covering_circle(lines)
    assert all(haversine_m(*center, *p) <= radius_km * 1000 for line in lines for p in line)


def test_broken_region_answer_is_a_failure() -> None:
    with pytest.raises(KorTravelGeoError):
        parse_regions({"sido": [], "sigungu": [{"code": "41820", "name": "가평군"}]})


# ── 발효 중인 것 고르기 ───────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("row", "shown"),
    [
        ({"source_status": "해제"}, False),
        ({"source_status": "자동해제"}, False),
        # 해제를 듣지 못한 것은 48시간이 지나도 보인다.
        ({"issued_at": (KST_NOW - timedelta(days=5)).isoformat()}, True),
        ({"issued_at": (KST_NOW - timedelta(days=7)).isoformat()}, False),
        (
            {"is_end_assumed": False, "ends_at": (KST_NOW + timedelta(minutes=1)).isoformat()},
            True,
        ),
        ({"is_end_assumed": False, "ends_at": KST_NOW.isoformat()}, False),
        ({"source_status": None}, True),
    ],
)
async def test_in_effect(row: dict[str, Any], shown: bool) -> None:
    world = _World(_forecast(**row), places=(_place(),))
    answer = await world.read_and_ask()
    assert (answer.status, len(answer.notices)) == ("ok", int(shown))


async def test_highest_first_and_only_the_latest_of_a_kind() -> None:
    def at(hours: int) -> str:
        return (KST_NOW - timedelta(hours=hours)).isoformat()

    world = _World(
        _forecast(issued_at=at(3)),
        _forecast(issued_at=at(30)),
        _forecast(kind="예비경보", issued_at=at(2)),
        _forecast(kind="경보", issued_at=at(4)),
        _forecast("경기도", "경보", issued_at=at(1), source_status="해제"),
        _forecast("경기도", "경보", issued_at=at(9)),
        places=(_place(),),
    )
    answer = await world.read_and_ask()
    assert [(item.kind, item.level) for item in answer.notices] == [
        ("경보", "warning"),
        ("예비경보", "other"),
        ("주의보", "advisory"),
    ]
    assert answer.notices[-1].issued_at == KST_NOW - timedelta(hours=3)


def test_unreadable_rows_are_counted_not_dropped_silently() -> None:
    rows = [_forecast(), _forecast(None), _forecast(""), _forecast("산림청"), _forecast(kind=" ")]
    forecasts, unread = parse([*rows, _forecast(issued_at="어제"), {}])
    assert (len(forecasts), unread) == (1, 6)


# ── "없음"과 "모름" ───────────────────────────────────────────────────────────


async def test_nothing_in_effect_asks_neither_place_nor_region() -> None:
    world = _World(places=(_place(),))
    answer = await world.read_and_ask()
    assert _seen(answer) == ("ok", [])
    assert answer.as_of == datetime(2026, 7, 18, 5, 20, tzinfo=UTC)
    assert [request.url.path for request in world.forest_calls] == [SOURCE]
    assert world.geo_calls == []


async def test_before_the_first_reading_it_is_unknown() -> None:
    assert await _World().ask() == LandslideNoticeResponse(status="unknown")


@pytest.mark.parametrize(
    "failure",
    [
        httpx.Response(503, json={"code": "EXPORT_NO_HISTORY"}),
        httpx.Response(503, json={"code": "EXPORT_SOURCE_NOT_CURRENT"}),
        httpx.Response(500, text="down"),
        httpx.Response(404, json={"code": "HTTP_404"}),
        httpx.Response(200, json={"items": []}),
    ],
)
async def test_failed_reading_never_says_clear(failure: httpx.Response) -> None:
    world = _World(places=(_place(),))
    world.page = failure
    assert not await world.notices.refresh()
    assert (await world.ask()).status == "unknown"
    # 이 조회가 막혀도 다른 숲·산 장소는 계속 읽는다.
    assert (await world.forest_places.lookup([PLACE])).places


async def test_dead_landslide_reading_leaves_places_and_map_open() -> None:
    world = _World(places=(_place(),))
    world.page = httpx.Response(500, text="down")
    for _ in range(8):
        assert not await world.notices.refresh()
    calls = len(world.forest_calls)
    assert not await world.notices.refresh()
    assert len(world.forest_calls) == calls  # 산사태 쪽 차단 장치가 열렸다
    assert (await world.forest_places.lookup([PLACE])).places
    assert await world.forest_places.in_bounds((127.0, 37.0, 128.0, 38.0))
    assert len(world.forest_calls) == calls + 2


async def test_stale_reading_keeps_what_was_in_effect() -> None:
    world = _World(_forecast(), places=(_place(), _place(TRAIL, lon=127.3)))
    assert (await world.read_and_ask()).status == "ok"
    world.page = httpx.Response(503, json={"code": "EXPORT_SOURCE_NOT_CURRENT"})
    assert not await world.notices.refresh()
    assert (await world.ask()).status == "ok"  # 한 번 실패로 바꾸지 않는다

    world.now += timedelta(minutes=20)
    answer = await world.ask()
    assert _seen(answer) == ("stale", [("경기도 가평군", "주의보")])
    assert answer.as_of == datetime(2026, 7, 18, 5, 20, tzinfo=UTC)
    assert _seen(await world.ask(TRAIL)) == ("unknown", [])  # 다른 지역은 없다고 말하지 않는다

    world.now += timedelta(days=7)
    assert _seen(await world.ask()) == ("unknown", [])


async def test_forest_that_failed_its_last_collection_is_not_current() -> None:
    world = _World(_forecast(), last_attempt_failed=True, places=(_place(),))
    assert (await world.read_and_ask()).status == "stale"
    world.page = _page(last_attempt_failed=True)
    assert _seen(await world.read_and_ask()) == ("unknown", [])


@pytest.mark.parametrize("by_forest", [True, False])
async def test_partly_read_is_told_with_and_without_a_notice(by_forest: bool) -> None:
    extra = () if by_forest else (_forecast(None),)
    world = _World(_forecast(), *extra, partially_unread=by_forest, places=(_place(),))
    assert _seen(await world.read_and_ask()) == ("partial", [("경기도 가평군", "주의보")])
    world.page = _page(*extra, partially_unread=by_forest)
    assert _seen(await world.read_and_ask()) == ("partial", [])


async def test_geo_failure_is_unknown_and_not_remembered() -> None:
    world = _World(_forecast(), places=(_place(), _trail(127.15, 127.45)))
    world.geo_down = True
    await world.notices.refresh()
    assert _seen(await world.ask()) == ("unknown", [])
    assert _seen(await world.ask(TRAIL)) == ("unknown", [])
    world.geo_down = False
    assert len((await world.ask()).notices) == 1
    assert len((await world.ask(TRAIL)).notices) == 1


async def test_changed_trail_is_asked_again() -> None:
    world = _World(_forecast(), places=(_trail(127.3, 127.35),))
    assert _seen(await world.read_and_ask(TRAIL)) == ("ok", [])
    world.places[TRAIL] = _trail(127.1, 127.15, revision=2)
    world.forest_places = ForestPlaces(world.forest)
    assert len((await world.ask(TRAIL)).notices) == 1


async def test_a_place_of_another_source_is_asked_by_its_point() -> None:
    world = _World(_forecast())
    port = SourcePlace(
        place_id=UUID(PLACE),
        dataset="ports",
        kind="place",
        category="07000000",
        name="항구",
        longitude=_place()["longitude"],
        latitude=_place()["latitude"],
    )

    class Ports:
        async def lookup(self, *_: Any) -> Lookup:
            return Lookup({PLACE: port})

    await world.notices.refresh()
    answer = await features_api.get_landslide_notice(
        PLACE,
        "user",
        world.map,
        DirectPlaces(world.forest_places, Ports()),  # type: ignore[arg-type]
        world.notices,
    )
    assert _seen(answer.data) == ("ok", [("경기도 가평군", "주의보")])


async def test_slow_region_answers_unknown_then_finishes_behind(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    world = _World(_forecast(), places=(_place(),))
    gate = asyncio.Event()
    ask = world.geo.regions_within_radius

    async def slow(**kwargs: Any) -> dict[str, Any]:
        await gate.wait()
        return await ask(**kwargs)

    monkeypatch.setattr(world.geo, "regions_within_radius", slow)
    monkeypatch.setattr(landslide_notices, "REGION_WAIT_SECONDS", 0.01)
    await world.notices.refresh()
    assert [item.status for item in await asyncio.gather(world.ask(), world.ask())] == [
        "unknown",
        "unknown",
    ]
    gate.set()
    await asyncio.gather(*world.regions._tasks.values())
    assert len(world.geo_calls) == 1  # 함께 연 요청은 한 번만 묻는다
    assert len((await world.ask()).notices) == 1
    assert len(world.geo_calls) == 1


async def test_place_known_only_to_map() -> None:
    world = _World(_forecast())
    world.map_answer = {"kind": "place", "lon": 127.1, "lat": 37.5}
    assert len((await world.read_and_ask("map-camp")).notices) == 1
    world.map_answer = KorTravelMapUnavailable("down")
    assert (await world.ask("other")).status == "unknown"
    world.map_answer = KorTravelMapFeatureNotFound("none")
    with pytest.raises(HTTPException) as missing:
        await world.ask("gone")
    assert missing.value.status_code == 404


# ── 대상과 켜고 끄기 ──────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("kind", "category", "route_type", "target"),
    [
        ("route", "01080500", "hiking_course", True),
        ("route", "01020103", "hiking_trail", True),
        ("route", "01080500", "trekking", True),
        ("route", "01080500", "walking_course", False),  # 두루누비
        ("route", "01080500", "cycling_course", False),
        ("place", "03030000", None, True),
        ("place", "03030101", None, True),
        ("place", "03060100", None, True),
        ("place", "03060201", None, True),
        ("place", "03080100", None, True),
        ("place", "01030000", None, True),
        ("place", "01030101", None, True),
        ("place", "01030300", None, False),  # 테마 정원
        ("place", "02010100", None, False),
        ("area", "01020000", None, False),
        ("place", None, None, False),
    ],
)
def test_targets(kind: str, category: str | None, route_type: str | None, target: bool) -> None:
    route = {"route_type": route_type} if route_type else None
    assert is_target({"kind": kind, "category": category, "route": route}) is target


@pytest.mark.parametrize(
    ("on", "place", "offered"),
    [(True, _trail(127.1), True), (False, _trail(127.1), False), (True, _place(), True)],
)
async def test_detail_card_tells_the_web_whether_to_ask(
    on: bool, place: dict[str, Any], offered: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    world = _World(places=(place,))
    labels = AsyncMock(return_value=CategoryLabels({}))
    monkeypatch.setattr(features_api, "get_category_labels", labels)
    card = await features_api.get_feature_detail_card(
        SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace())),  # type: ignore[arg-type]
        place["place_id"],
        "user",
        world.map,
        None,
        None,
        None,
        DirectPlaces(world.forest_places),
        UnobservedFuelStations(),
        world.notices if on else None,
    )
    # 꺼져 있으면 응답에 칸 자체가 없다. 상세는 산사태 예보를 읽지 않는다.
    assert card.data is not None
    assert ("landslide_notice_available" in card.data.model_dump()) is offered
    assert SOURCE not in {request.url.path for request in world.forest_calls}
    assert world.geo_calls == []


def test_it_is_off_by_default() -> None:
    assert Settings.model_fields["pinvi_landslide_notice_enabled"].default is False


@pytest.mark.parametrize("enabled", [False, True])
async def test_lifespan_reads_only_when_on(enabled: bool, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        landslide_notices.settings, "pinvi_landslide_notice_enabled", enabled, raising=False
    )
    world, app = _World(), FastAPI()
    app.state.forest_places = world.forest_places
    app.state.kor_travel_geo_client = world.geo
    async with landslide_notices_lifespan(app):
        for _ in range(20):
            await asyncio.sleep(0)
        assert (app.state.landslide_notices is not None) is enabled
        assert len(world.forest_calls) == int(enabled)
    assert app.state.landslide_notices is None


async def test_off_answers_404_without_calling_anything() -> None:
    world = _World(places=(_place(),))
    with pytest.raises(HTTPException) as off:
        await features_api.get_landslide_notice(
            PLACE, "user", world.map, DirectPlaces(world.forest_places), None
        )
    assert off.value.detail["code"] == "LANDSLIDE_NOTICE_DISABLED"  # type: ignore[index]
    assert (world.forest_calls, world.geo_calls) == ([], [])


# ── forest 계약 ───────────────────────────────────────────────────────────────


async def test_reads_every_page_or_fails() -> None:
    first = {**_page(_forecast()), "has_more": True, "next_cursor": "7"}

    def pages(request: httpx.Request) -> dict[str, Any]:
        return _page(_forecast("강원도 춘천시")) if "cursor" in request.url.params else first

    world = _World()
    world.page = pages
    assert len((await world.forest.landslide_forecasts()).items) == 2
    world.page = first  # 끝나지 않는 응답
    with pytest.raises(KorTravelForestUnavailable):
        await world.forest.landslide_forecasts()


async def test_requests_and_answers_match_the_forest_contract() -> None:
    schemas = SPEC["components"]["schemas"]
    assert schema_errors(SPEC, schemas["SourceFeatureExportPage"], _page(_forecast()), "$") == []
    detail = {**_trail(127.1, 127.2), "attribution": "", "source_url": "", "has_geometry": True}
    assert schema_errors(SPEC, schemas["ExportPlaceDetail"], {**detail, "aliases": []}, "$") == []

    world = _World(_forecast(), places=(_trail(127.1, 127.15),))
    await world.read_and_ask(TRAIL)
    declared: dict[str, Callable[[str], bool]] = {
        SOURCE.rsplit("/", 1)[0] + "/{dataset}": lambda path: path == SOURCE,
        "/v1/service/exports/places/{place_id}": lambda path: path.endswith(TRAIL),
    }
    for template, matches in declared.items():
        names = {p["name"] for p in SPEC["paths"][template]["get"]["parameters"]}
        sent = [request for request in world.forest_calls if matches(request.url.path)]
        assert sent
        assert all(set(request.url.params) <= names for request in sent)
