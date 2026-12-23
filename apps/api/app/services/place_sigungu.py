"""장소가 있는 시군구를 kor-travel-geo에 묻는다. 등산로는 길이 지나는 시군구를 모두 찾는다.

찾은 것만 기억한다. 실패는 기억하지 않으므로 다음 요청이 다시 묻는다. 잇따른 실패는 geo의 뒤쪽 조회 회로가 막는다.
"""

from __future__ import annotations

import asyncio
import math
from collections import OrderedDict
from collections.abc import Iterable, Iterator, Sequence
from dataclasses import dataclass
from itertools import pairwise
from typing import Any, Final, NamedTuple

from app.clients.kor_travel_forest import (
    ForestPlace,
    KorTravelForestClient,
    KorTravelForestUnavailable,
)
from app.clients.kor_travel_geo import KorTravelGeoClient, KorTravelGeoError
from app.services.korea_regions import sido_from_name
from app.services.notice_plan_highlights import haversine_m

#: 선을 따라 묻는 간격과 한 길에서 묻는 횟수의 상한. 긴 길은 간격을 넓힌다.
STEP_M: Final = 500.0
MAX_POINTS: Final = 200
#: 길에서 이만큼(km) 안에 있는 시군구는 지나는 것으로 본다. 능선은 흔히 시군구의 경계다.
ROUTE_WIDTH_KM: Final = 0.1
#: 바닷가처럼 좌표가 시군구 경계 밖에 조금 벗어날 때 가까운 곳을 쓰는 거리(km).
NEAR_KM: Final = 0.5
_GEO_TIMEOUT_SECONDS: Final = 2.0
_GEO_CONCURRENCY: Final = 3
_CACHE_MAX: Final = 5_000

Point = tuple[float, float]
Line = Sequence[Point]


#: 시도 이름의 코드. 전남과 광주는 합쳐져 전남광주통합특별시가 됐다. 예전 이름으로 온 것도 같은 곳으로 본다.
_MERGED: Final = {"29": "46"}


def sido_key(name: str) -> str | None:
    if name == "전남광주통합특별시":
        return "46"
    code = sido_from_name(name)
    return _MERGED.get(code, code) if code else None


class Sigungu(NamedTuple):
    sido: str
    #: 시·군·구 이름의 첫 낱말(`창원시 의창구` → `창원시`). 시도 전체면 None.
    name: str | None


@dataclass(frozen=True, slots=True)
class Place:
    """한 점(경도, 위도)이거나 길."""

    key: str
    point: Point | None
    is_route: bool = False
    #: 길의 선을 물어볼 forest 장소. 없으면 시작점만 안다.
    forest: ForestPlace | None = None


@dataclass(frozen=True, slots=True)
class Matches:
    areas: frozenset[Sigungu]
    #: 빠진 곳이 없다고 말할 수 있는가.
    sure: bool


@dataclass(frozen=True, slots=True)
class _Known:
    """`around`는 선 전체를 덮는 원에 든 시군구, `exact`는 실제로 지나는 시군구."""

    around: frozenset[Sigungu]
    exact: frozenset[Sigungu] | None


class PlaceSigungu:
    def __init__(self, forest: KorTravelForestClient, geo: KorTravelGeoClient) -> None:
        self._forest = forest
        self._geo = geo
        self._slots = asyncio.Semaphore(_GEO_CONCURRENCY)
        self._known: OrderedDict[str, _Known] = OrderedDict()
        self._tasks: dict[str, asyncio.Task[_Known | None]] = {}

    async def matching(self, place: Place, areas: Iterable[Sigungu]) -> Matches:
        """`areas` 가운데 이 장소와 겹치는 것."""
        wanted = frozenset(areas)
        known = self._known.get(place.key)
        if known is None or (known.exact is None and _hits(known.around, wanted)):
            known = await self._find(place, wanted)
        if known is None:
            return Matches(frozenset(), sure=False)
        # 선을 모르는 길은 시작점의 시군구만 안다. 나머지에 없다고 말할 수 없다.
        sure = not place.is_route or place.forest is not None
        if known.exact is not None:
            return Matches(_hits(known.exact, wanted), sure=sure)
        # 다른 요청이 먼저 묻던 답이면 이번 예보를 가르지 못했을 수 있다.
        return Matches(frozenset(), sure=not _hits(known.around, wanted))

    async def _find(self, place: Place, wanted: frozenset[Sigungu]) -> _Known | None:
        """같은 장소를 함께 열어도 한 번만 묻는다. 요청이 먼저 끝나도 끝까지 찾아 기억한다."""
        task = self._tasks.get(place.key)
        if task is None:
            task = asyncio.create_task(self._ask(place, wanted))
            self._tasks[place.key] = task
            task.add_done_callback(lambda done: self._finished(place.key, done))
        return await asyncio.shield(task)

    def _finished(self, key: str, task: asyncio.Task[_Known | None]) -> None:
        self._tasks.pop(key, None)
        if task.cancelled() or task.exception() is not None:
            return
        if (known := task.result()) is not None:
            self._known[key] = known
            self._known.move_to_end(key)
            while len(self._known) > _CACHE_MAX:
                self._known.popitem(last=False)

    async def _ask(self, place: Place, wanted: frozenset[Sigungu]) -> _Known | None:
        try:
            if place.is_route and place.forest is not None:
                return await self._along(place.forest, wanted)
            if place.point is None:
                return None
            here = await self._at(place.point)
            return _Known(here, here) if here else None
        except (KorTravelGeoError, KorTravelForestUnavailable):
            return None

    async def _along(self, route: ForestPlace, wanted: frozenset[Sigungu]) -> _Known | None:
        lines = lines_of(await self._forest.geometry(route.place_id))
        if not lines:
            return None
        around = await self._within(*covering_circle(lines))
        if not around:
            return None
        if len(around) == 1:
            return _Known(around, around)
        if not _hits(around, wanted):
            # 둘레에도 발효 중인 곳이 없다. 어디를 지나는지는 필요할 때 찾는다.
            return _Known(around, None)
        exact: set[Sigungu] = set()
        points = list(points_along(lines))
        for start in range(0, len(points), _GEO_CONCURRENCY):
            batch = points[start : start + _GEO_CONCURRENCY]
            for here in await asyncio.gather(
                *(self._within(point, ROUTE_WIDTH_KM) for point in batch)
            ):
                exact |= here
            if around <= exact:
                break
        return _Known(around, frozenset(exact)) if exact else None

    async def _at(self, point: Point) -> frozenset[Sigungu]:
        found = await self._regions(point, NEAR_KM)
        inside = frozenset(area for area, contains in found if contains)
        return inside or frozenset(area for area, _ in found)

    async def _within(self, center: Point, radius_km: float) -> frozenset[Sigungu]:
        return frozenset(area for area, _ in await self._regions(center, radius_km))

    async def _regions(self, center: Point, radius_km: float) -> list[tuple[Sigungu, bool]]:
        async with self._slots:
            body = await self._geo.regions_within_radius(
                lon=center[0],
                lat=center[1],
                radius_km=radius_km,
                levels=["sido", "sigungu"],
                max_attempts=1,
                attempt_timeout_seconds=_GEO_TIMEOUT_SECONDS,
                background=True,
            )
        return parse_regions(body)

    async def aclose(self) -> None:
        tasks = list(self._tasks.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


def _hits(found: frozenset[Sigungu], wanted: frozenset[Sigungu]) -> frozenset[Sigungu]:
    """시도 전체에 발령된 것은 그 시도의 어느 시군구와도 겹친다."""
    sidos = {area.sido for area in found}
    return frozenset(
        area for area in wanted if (area.sido in sidos if area.name is None else area in found)
    )


def parse_regions(body: dict[str, Any]) -> list[tuple[Sigungu, bool]]:
    """geo 응답의 시군구와, 가운데 점이 그 안에 있는지. 읽을 수 없는 항목이 있으면 실패다(일부만 믿지 않는다)."""
    try:
        sidos = {
            item["code"][:2]: sido
            for item in body["sido"]
            if (sido := sido_key(item["name"])) is not None
        }
        return [
            (
                Sigungu(sidos[item["code"][:2]], item["name"].split(" ")[0]),
                item["relation"] == "contains",
            )
            for item in body["sigungu"]
        ]
    except (KeyError, TypeError, AttributeError) as exc:
        raise KorTravelGeoError("행정구역 응답을 읽지 못했습니다.") from exc


def lines_of(geometry: dict[str, Any] | None) -> list[Line]:
    """GeoJSON 선. 떨어진 구간은 따로 둔다. 선이 아니거나 읽을 수 없으면 빈 목록이다."""
    if geometry is None:
        return []
    coordinates = geometry.get("coordinates")
    parts: list[Any] = (
        [coordinates] if geometry.get("type") == "LineString" else list(coordinates or [])
    )
    if geometry.get("type") not in ("LineString", "MultiLineString"):
        return []
    try:
        return [[(float(at[0]), float(at[1])) for at in part] for part in parts if part]
    except (TypeError, ValueError, IndexError):
        return []


def covering_circle(lines: Sequence[Line]) -> tuple[Point, float]:
    """선과 그 둘레(`ROUTE_WIDTH_KM`)를 모두 덮는 원의 가운데와 반지름(km). 가장 작은 원은 아니다."""
    points = [point for line in lines for point in line]
    lons, lats = [p[0] for p in points], [p[1] for p in points]
    center = ((min(lons) + max(lons)) / 2, (min(lats) + max(lats)) / 2)
    far = max(haversine_m(*center, *point) for point in points)
    return center, max(NEAR_KM, math.ceil(far / 100) / 10 + ROUTE_WIDTH_KM)


def points_along(lines: Sequence[Line]) -> Iterator[Point]:
    """선마다 시작점, 끝점과 그 사이의 일정한 간격."""
    legs = [(a, b, haversine_m(*a, *b)) for line in lines for a, b in pairwise(line)]
    step = max(STEP_M, sum(length for *_, length in legs) / MAX_POINTS)
    for line in lines:
        yield line[0]
        walked = 0.0
        for a, b in pairwise(line):
            length = haversine_m(*a, *b)
            at = step - walked
            while at < length:
                ratio = at / length
                yield a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio
                at += step
            walked = length - (at - step)
        if len(line) > 1:
            yield line[-1]
