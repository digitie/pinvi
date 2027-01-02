"""상세 맨 위의 "출발 전 확인"과 일정의 표시(`docs/design/new-source-data.md`).

- 원천마다 연결과 차단 장치가 따로다. 하나가 답하지 않으면 그 칸만 없다. 통제 자료만은 다르다. 읽지 못한 것을 "공지 없음"으로 보이지
  않도록 실패를 그대로 알린다.
- 일정은 장소마다 원천을 부르지 않는다. 통제는 뒤에서 읽어 둔 목록에서 찾고, 산불은 시군구를 모아 한 번씩만 묻는다.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import OrderedDict
from collections.abc import AsyncIterator, Callable, Collection, Iterable, Mapping
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from http import HTTPStatus
from typing import Annotated, Any, Final
from uuid import UUID

from fastapi import Depends, FastAPI, Request

from app.clients.kor_travel_forest import (
    ForestPlace,
    ForestPlaceDetail,
    KorTravelForestClient,
    KorTravelForestUnavailable,
)
from app.clients.kor_travel_geo import KorTravelGeoClient, KorTravelGeoError
from app.clients.kor_travel_weather import KorTravelWeatherClient
from app.core.time import KST
from app.schemas.place_info import FeatureSafety, InfoSection, SafetySign
from app.schemas.source_place import SourcePlace
from app.services.alert_freshness import AlertFreshness
from app.services.forest_details import ForestDetails
from app.services.forest_places import RESTROOM_DATASET, ForestPlaces, place_number
from app.services.landslide_notices import is_target
from app.services.trail_controls import OpenControls, control_section, control_sign, park_section
from app.services.wildfire import (
    UNREAD,
    Outlook,
    Unread,
    WildfireOutlooks,
    wildfire_section,
    wildfire_sign,
)

logger = logging.getLogger(__name__)

CONTROLS_REFRESH_SECONDS: Final = 300.0
CONTROLS_RETRY_SECONDS: Final = 60.0
#: 통제 목록 조회가 없는 옛 forest에 다시 묻기까지.
CONTROLS_ABSENT_SECONDS: Final = 600.0
#: 이보다 오래된 통제 목록은 쓰지 않는다. 하루에 한 번 바뀌는 자료라 잠깐의 장애로 표시를 지우지 않는다.
CONTROLS_MAX_AGE_SECONDS: Final = 86_400.0
AREAS: Final = "knps_protected_areas"
TRAILS: Final = "knps_trails"
#: 산·계곡(국립공원, 도립·군립공원, 산림욕장).
_MOUNTAINS: Final = "010201"
#: 산불 예보가 닿는 날. 그 뒤의 날짜는 묻지 않는다.
FORECAST_DAYS: Final = 5
_GEO_TIMEOUT_SECONDS: Final = 2.0
_GEO_CONCURRENCY: Final = 3
#: 바닷가처럼 좌표가 시군구 경계 밖에 조금 벗어날 때 가까운 곳을 쓰는 거리(km).
_NEAR_KM: Final = 0.5
_CODES_MAX: Final = 5_000
#: 줄을 선 조회의 상한. 열고 바로 닫은 여행의 조회가 쌓여 다른 상세를 기다리게 하지 않는다. 넘친 곳은 다음에 열 때 찾는다.
_CODES_WAITING: Final = 30
#: 상세가 산불위험예보를 기다리는 시간. 넘으면 확인하지 못했다고 알리고 통제 공지를 보인다.
FIRE_SECONDS: Final = 4.0

type Point = tuple[float, float]

UNREAD_SIGN: Final = SafetySign(
    kind="trail_control", text="통제 공지를 확인하지 못함 · 출발 전 확인", tone="plain"
)
#: 공원에만 붙은 공지. 이 길의 통제라고 적지 않는다.
PARK_SIGN: Final = SafetySign(
    kind="trail_control", text="국립공원 공지 있음 · 이 길인지 확인 필요", tone="plain"
)


def is_national_park(place: SourcePlace) -> bool:
    return place.dataset == AREAS and place.attributes.get("area_kind") == "national_park"


def _park_number(place: SourcePlace) -> UUID | None:
    """forest가 탐방로에 적어 준 국립공원의 번호."""
    return place.park_place_id if isinstance(place, ForestPlace) else None


def is_safety_target(feature: Mapping[str, Any], place: SourcePlace | None) -> bool:
    """출발 전에 확인할 것이 있을 수 있는 장소인가. 숲·산의 모든 장소(화장실은 뺀다)와 Map의 산, 휴양림, 야영장이다."""
    if isinstance(place, ForestPlace):
        return place.dataset != RESTROOM_DATASET
    category = feature.get("category")
    return is_target(dict(feature)) or (
        isinstance(category, str) and category.startswith(_MOUNTAINS)
    )


class SigunguCodes:
    """좌표 → 시군구 코드(다섯 자리). 찾은 것만 기억한다."""

    def __init__(self, geo: KorTravelGeoClient) -> None:
        self._geo = geo
        self._kept: OrderedDict[Point, str] = OrderedDict()
        self._tasks: dict[Point, asyncio.Task[str | Unread | None]] = {}
        self._slots = asyncio.Semaphore(_GEO_CONCURRENCY)

    async def at(self, point: Point) -> str | Unread | None:
        """시군구 밖이면 None, 찾지 못했으면 `UNREAD`."""
        # 약 100m로 줄여 가까운 장소가 한 답을 함께 쓴다.
        key = (round(point[0], 3), round(point[1], 3))
        if (kept := self._kept.get(key)) is not None:
            return kept
        task = self._tasks.get(key)
        if task is None:
            if len(self._tasks) >= _CODES_WAITING:
                return UNREAD
            task = asyncio.create_task(self._ask(key))
            self._tasks[key] = task
            task.add_done_callback(lambda _done: self._tasks.pop(key, None))
        return await asyncio.shield(task)

    async def _ask(self, point: Point) -> str | Unread | None:
        try:
            async with self._slots:
                body = await self._geo.regions_within_radius(
                    lon=point[0],
                    lat=point[1],
                    radius_km=_NEAR_KM,
                    levels=["sigungu"],
                    max_attempts=1,
                    attempt_timeout_seconds=_GEO_TIMEOUT_SECONDS,
                    circuit="safety",
                )
            code = code_of(body)
        except KorTravelGeoError:
            return UNREAD
        if code is not None:
            self._kept[point] = code
            while len(self._kept) > _CODES_MAX:
                self._kept.popitem(last=False)
        return code

    async def aclose(self) -> None:
        tasks = list(self._tasks.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)


def code_of(body: Mapping[str, Any]) -> str | None:
    """점이 든 시군구, 없으면 가까운 것의 코드."""
    rows = body.get("sigungu")
    found = [row for row in rows if isinstance(row, Mapping)] if isinstance(rows, list) else []
    found.sort(key=lambda row: row.get("relation") != "contains")
    code = str(found[0].get("code") or "")[:5] if found else ""
    return code if len(code) == 5 and code.isdigit() else None


@dataclass(frozen=True, slots=True)
class Visit:
    """일정의 한 곳."""

    key: str
    place: SourcePlace | None
    category: str | None
    point: Point | None
    day: date | None


class PlaceSafety:
    def __init__(
        self,
        *,
        forest: ForestPlaces | None = None,
        weather: KorTravelWeatherClient | None = None,
        geo: KorTravelGeoClient | None = None,
        clock: Callable[[], float] = time.monotonic,
        today: Callable[[], date] = lambda: datetime.now(KST).date(),
    ) -> None:
        self._forest = forest
        self._clock = clock
        self._today = today
        self.details = ForestDetails(forest.client, clock=clock) if forest else None
        self._codes = SigunguCodes(geo) if geo else None
        self._wildfire = WildfireOutlooks(weather, clock=clock) if weather else None
        self.alerts = AlertFreshness(weather) if weather else None
        self._controls: tuple[float, OpenControls] | None = None
        #: 마지막 조회가 잠깐의 장애로 실패했다. 이 조회가 아직 없는 forest는 여기에 들지 않는다.
        self._controls_failed = False
        #: 이 조회가 있는 forest인가. 아직 모르면 None.
        self._controls_offered: bool | None = None

    # ── 뒤에서 읽는 통제 목록 ──

    async def refresh_controls(self) -> float:
        """한 번 읽고, 다음에 읽을 때까지의 시간을 준다."""
        assert self._forest is not None
        client: KorTravelForestClient = self._forest.client
        try:
            listed = await client.trail_controls()
        except KorTravelForestUnavailable as exc:
            # 이 주소가 직접 404로 답한 때만 없는 것이다. 403이나 다른 조회 때문에 잠시 묻지 않은 것은 장애다.
            absent = exc.status == HTTPStatus.NOT_FOUND
            # 한 번이라도 읽은 뒤의 404는 사라진 것이 아니라 장애로 본다. 없다고 답한 forest가 잠깐 멈춰도 여전히 없는 것이다.
            if absent and self._controls_offered is None:
                self._controls_offered = False
            self._controls_failed = self._controls_offered is not False
            (logger.info if absent else logger.warning)(
                "trail_controls.read_failed", extra={"code": exc.code}
            )
            return CONTROLS_ABSENT_SECONDS if absent else CONTROLS_RETRY_SECONDS
        self._controls_offered = True
        self._controls_failed = listed.collected_at is None
        if listed.collected_at is None:
            # forest가 공단에서 아직 받지 못했다. 빈 목록을 통제가 없는 것으로 읽지 않는다.
            logger.warning("trail_controls.not_collected")
            return CONTROLS_RETRY_SECONDS
        self._controls = (self._clock(), OpenControls(listed))
        # 어느 공원의 것인지 몰라 화면에는 알리지 못한다. 빠진 것이 있다는 사실은 기록에 남긴다.
        incomplete = listed.truncated or listed.unplaced_count > 0
        (logger.warning if incomplete else logger.info)(
            "trail_controls.read",
            extra={
                "rows": len(listed.items),
                "unplaced": listed.unplaced_count,
                "truncated": listed.truncated,
            },
        )
        return CONTROLS_REFRESH_SECONDS

    async def run(self) -> None:
        while True:
            try:
                wait = await self.refresh_controls()
            except Exception:
                logger.exception("trail_controls.crashed")
                wait = CONTROLS_RETRY_SECONDS
            await asyncio.sleep(wait)

    def _open_controls(self) -> OpenControls | None:
        kept = self._controls
        if kept is None or self._clock() - kept[0] > CONTROLS_MAX_AGE_SECONDS:
            return None
        return kept[1]

    # ── 상세 ──

    async def sections(self, *, place: SourcePlace | None, point: Point | None) -> FeatureSafety:
        """통제 공지, 공원에만 붙은 공지, 산불위험예보. 통제 자료를 읽지 못하면 `KorTravelForestUnavailable`."""
        until = time.monotonic() + FIRE_SECONDS
        fire = asyncio.create_task(self._fire_section(point))
        try:
            woods = place if isinstance(place, ForestPlace) else None
            controls = await self._control_sections(woods) if woods else []
            done, _late = await asyncio.wait({fire}, timeout=max(0.0, until - time.monotonic()))
            last = fire.result() if done else UNREAD
            if isinstance(last, Unread):
                return FeatureSafety(sections=controls, wildfire_unread=True)
            return FeatureSafety(sections=[*controls, *([last] if last else [])])
        finally:
            fire.cancel()

    async def _control_sections(self, place: ForestPlace) -> list[InfoSection]:
        if self.details is None or place.dataset == RESTROOM_DATASET:
            return []
        today = self._today()
        on_trail = place.dataset == TRAILS
        if on_trail or is_national_park(place):
            detail, park = await asyncio.gather(
                self.details.get(place.place_id), self._park_of(place)
            )
            own = control_section(
                detail.supplements,
                today,
                on_trail=on_trail,
                truncated=detail.supplements_truncated,
                manager=detail.park_manager,
            )
        else:
            own, park = None, await self._park_of(place)
        around = (
            park_section(
                park.name,
                park.supplements,
                today,
                on_trail=on_trail,
                manager=park.park_manager,
            )
            if park
            else None
        )
        return [section for section in (own, around) if section]

    async def _park_of(self, place: ForestPlace) -> ForestPlaceDetail | None:
        """이 장소가 든 국립공원. 국립공원 자신이거나 공원 밖이면 None."""
        if self.details is None or self._forest is None or place.dataset == AREAS:
            return None
        number = _park_number(place)
        if number is None and place.latitude is not None and place.longitude is not None:
            areas = await self._forest.areas_containing(
                latitude=place.latitude, longitude=place.longitude
            )
            if areas is None:
                raise KorTravelForestUnavailable("국립공원을 찾지 못함", code="PARK_UNKNOWN")
            number = next(
                (
                    place_number(area["feature_id"])
                    for area in areas
                    if area["area_kind"] == "national_park"
                ),
                None,
            )
        return await self.details.get(number) if number else None

    async def _fire_section(self, point: Point | None) -> InfoSection | Unread | None:
        outlook = await self._outlook(point) if point else None
        return wildfire_section(outlook, self._today()) if isinstance(outlook, Outlook) else outlook

    async def _outlook(self, point: Point) -> Outlook | Unread | None:
        if self._codes is None or self._wildfire is None:
            return None
        code = await self._codes.at(point)
        return await self._wildfire.of(code) if isinstance(code, str) else code

    # ── 일정 ──

    async def fire_signs(self, visits: Iterable[Visit], found: dict[str, SafetySign]) -> None:
        """가는 날의 산불위험예보가 "높음" 이상인 곳을 `found`에 채운다.

        시간이 모자라 취소해도 그때까지 찾은 것이 남고, 읽던 것은 끝까지 읽어 다음 조회가 쓴다.
        """
        today = self._today()
        near = [
            (visit, visit.point, visit.day)
            for visit in visits
            if visit.point is not None
            and visit.day is not None
            and today <= visit.day < today + timedelta(days=FORECAST_DAYS)
            and is_safety_target({"category": visit.category, "kind": "place"}, visit.place)
        ]

        async def one(visit: Visit, point: Point, day: date) -> None:
            outlook = await self._outlook(point)
            if isinstance(outlook, Outlook) and (sign := wildfire_sign(outlook, day)):
                found[visit.key] = sign

        await asyncio.gather(*(one(*row) for row in near))

    def control_sign(self, visit: Visit) -> SafetySign | None:
        """통제 표시. 목록을 읽지 못했으면 "없음"으로 보이지 않게 그렇다고 적는다."""
        listed, place, today = self._open_controls(), visit.place, self._today()
        if place is None or (visit.day is not None and visit.day < today):
            return None
        is_park = is_national_park(place)
        if listed is None:
            unread = self._controls_failed and (is_park or place.dataset == TRAILS)
            return UNREAD_SIGN if unread else None
        own = control_sign(
            listed.of(place.place_id, is_park=is_park), visit.day, today, is_park=is_park
        )
        number = _park_number(place)
        if own or is_park or number is None:
            return own
        around = control_sign(listed.park_wide(number), visit.day, today)
        return PARK_SIGN if around else None

    async def aclose(self) -> None:
        for part in (self.details, self._codes, self._wildfire):
            if part is not None:
                await part.aclose()


@asynccontextmanager
async def place_safety_lifespan(app: FastAPI) -> AsyncIterator[None]:
    """forest, weather, geo client가 열린 뒤에 시작한다. 이어진 원천만 쓴다."""
    forest = getattr(app.state, "forest_places", None)
    weather = getattr(app.state, "kor_travel_weather_client", None)
    geo = getattr(app.state, "kor_travel_geo_client", None)
    safety = PlaceSafety(
        forest=forest if isinstance(forest, ForestPlaces) else None,
        weather=weather if isinstance(weather, KorTravelWeatherClient) else None,
        geo=geo if isinstance(geo, KorTravelGeoClient) else None,
    )
    app.state.place_safety = safety
    tasks: Collection[asyncio.Task[None]] = [
        *([asyncio.create_task(safety.run())] if safety.details else []),
        *([asyncio.create_task(safety.alerts.run())] if safety.alerts else []),
    ]
    try:
        yield
    finally:
        app.state.place_safety = None
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        await safety.aclose()


def get_place_safety(request: Request) -> PlaceSafety | None:
    value = getattr(request.app.state, "place_safety", None)
    return value if isinstance(value, PlaceSafety) else None


OptionalPlaceSafetyDep = Annotated[PlaceSafety | None, Depends(get_place_safety)]
