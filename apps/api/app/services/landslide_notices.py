"""발효 중인 산사태 예보를 장소 상세에 알린다(`docs/design/landslide-notice.md`).

예보는 kor-travel-forest가 산림청에서 받은 것이다. 여기서는 5분마다 뒤에서 읽어 두고, 상세를 연 사람은 그 조회를 기다리지 않는다.

**없음과 모름을 가른다.** 끝까지 읽었고 이 지역에 발효 중인 것이 없을 때만 `ok`와 빈 목록이다. 새로 읽지 못했거나, 일부를 읽지 못했거나,
장소의 시군구를 정하지 못하면 다른 상태로 답한다.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator, Callable, Iterable
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Final

from fastapi import Depends, FastAPI, Request
from pydantic import AwareDatetime, BaseModel, ValidationError

from app.clients.kor_travel_forest import KorTravelForestClient, KorTravelForestUnavailable
from app.clients.kor_travel_geo import KorTravelGeoClient
from app.core.config import settings
from app.schemas.landslide import LandslideLevel, LandslideNotice, LandslideNoticeResponse
from app.services.forest_places import ForestPlaces
from app.services.korea_regions import sido_from_name
from app.services.place_sigungu import Place, PlaceSigungu, Sigungu

logger = logging.getLogger(__name__)

REFRESH_SECONDS: Final = 300.0
RETRY_SECONDS: Final = 60.0
#: 마지막으로 읽은 뒤 이만큼 지나면 새 자료가 아니다. 한두 번의 실패로 바꾸지 않는다.
CURRENT_FOR: Final = timedelta(minutes=15)
#: 해제를 듣지 못한 예보를 보이는 기간(발령부터). forest가 주는 기간과 같다.
UNRELEASED_FOR: Final = timedelta(days=7)
#: 장소의 시군구를 기다리는 시간. 넘으면 뒤에서 마저 찾고 다음 요청이 쓴다.
REGION_WAIT_SECONDS: Final = 4.0

_ENDED: Final = frozenset({"해제", "자동해제"})
_LEVELS: Final[dict[str, LandslideLevel]] = {"경보": "warning", "주의보": "advisory"}
_ORDER: Final[dict[LandslideLevel, int]] = {"warning": 0, "other": 1, "advisory": 2}


class _Attributes(BaseModel):
    forecast_kind: str
    issuing_institution: str
    source_status: str | None = None
    issued_at: AwareDatetime
    ends_at: AwareDatetime
    is_end_assumed: bool


@dataclass(frozen=True, slots=True)
class Forecast:
    kind: str
    issuer: str
    area: Sigungu
    issued_at: datetime
    #: 이때부터 보이지 않는다. 해제됐으면 발령 시각이다.
    until: datetime

    @property
    def level(self) -> LandslideLevel:
        return _LEVELS.get(self.kind, "other")


@dataclass(frozen=True, slots=True)
class Reading:
    """forest에서 한 번 읽은 것."""

    forecasts: tuple[Forecast, ...]
    #: forest가 산림청 자료와 마지막으로 맞춘 시각.
    as_of: datetime
    read_at: datetime
    #: 읽지 못한 예보가 있다. 어느 지역 것인지 모른다.
    partial: bool
    #: forest의 마지막 수집이 실패했다. 받은 것은 그 전의 자료다.
    behind: bool


def area_of(institution: str) -> Sigungu | None:
    """발령 기관 이름의 지역. 시도를 알 수 없으면 None이다.

    `경상남도 창원시`는 창원시 전체, `경기도`와 `경상북도 북부지소`는 그 도 전체다.
    """
    words = institution.split()
    sido = sido_from_name(words[0]) if words else None
    if sido is None:
        return None
    name = words[1] if len(words) > 1 and words[1][-1] in "시군구" else None
    return Sigungu(sido, name)


def parse(rows: Iterable[Any]) -> tuple[tuple[Forecast, ...], int]:
    """읽은 예보와, 읽지 못한 행의 수. 같은 기관의 같은 종류는 가장 늦게 발령한 것만 남긴다."""
    latest: dict[tuple[str, str], Forecast] = {}
    unread = 0
    for row in rows:
        try:
            values = _Attributes.model_validate(row)
        except ValidationError:
            unread += 1
            continue
        kind = values.forecast_kind.strip()
        issuer = " ".join(values.issuing_institution.split())
        area = area_of(issuer)
        if not kind or area is None:
            unread += 1
            continue
        key = (issuer, kind)
        if values.source_status in _ENDED:
            until = values.issued_at
        elif values.is_end_assumed:
            until = values.issued_at + UNRELEASED_FOR
        else:
            until = values.ends_at
        found = Forecast(kind, issuer, area, values.issued_at, until)
        if key not in latest or latest[key].issued_at < found.issued_at:
            latest[key] = found
    return tuple(latest.values()), unread


class LandslideNotices:
    def __init__(
        self,
        forest: KorTravelForestClient,
        regions: PlaceSigungu,
        *,
        now: Callable[[], datetime] = lambda: datetime.now(UTC),
    ) -> None:
        self._forest = forest
        self._regions = regions
        self._now = now
        self._reading: Reading | None = None

    async def refresh(self) -> bool:
        """예보를 한 번 읽는다. 실패하면 앞서 읽은 것을 그대로 두고 False."""
        try:
            page = await self._forest.landslide_forecasts()
        except KorTravelForestUnavailable as exc:
            logger.warning("landslide.read_failed", extra={"code": exc.code})
            return False
        state = page.collection
        if state.last_applied_at is None:
            logger.warning("landslide.read_failed", extra={"code": "NO_APPLIED_AT"})
            return False
        forecasts, unread = parse(item.attributes for item in page.items)
        self._reading = Reading(
            forecasts,
            as_of=state.last_applied_at,
            read_at=self._now(),
            partial=state.partially_unread or unread > 0,
            behind=state.last_attempt_failed,
        )
        logger.info(
            "landslide.read",
            extra={
                "rows": len(page.items),
                "in_effect": len(self._in_effect()),
                "unread": unread,
            },
        )
        return True

    async def run(self) -> None:
        while True:
            try:
                ok = await self.refresh()
            except Exception:
                logger.exception("landslide.crashed")
                ok = False
            await asyncio.sleep(REFRESH_SECONDS if ok else RETRY_SECONDS)

    async def aclose(self) -> None:
        await self._regions.aclose()

    def nothing_in_effect(self) -> LandslideNoticeResponse | None:
        """전국에 발효 중인 것이 없거나 아직 읽지 못했으면 바로 답한다. 이때는 장소도 지역도 묻지 않는다."""
        return None if self._in_effect() else self._answer(())

    async def near(self, place: Place) -> LandslideNoticeResponse:
        """이 장소가 있는(등산로면 지나는) 시군구에 발효 중인 예보."""
        active = self._in_effect()
        if not active:
            return self._answer(())
        areas = [item.area for item in active]
        try:
            async with asyncio.timeout(REGION_WAIT_SECONDS):
                found = await self._regions.matching(place, areas)
        except TimeoutError:
            logger.warning("landslide.region_slow")
            return self._answer((), sure=False)
        hits = [item for item in active if item.area in found.areas]
        return self._answer(hits, sure=found.sure)

    def _in_effect(self) -> list[Forecast]:
        now = self._now()
        reading = self._reading
        return [item for item in reading.forecasts if now < item.until] if reading else []

    def _answer(self, hits: Iterable[Forecast], *, sure: bool = True) -> LandslideNoticeResponse:
        reading = self._reading
        if reading is None:
            return LandslideNoticeResponse(status="unknown")
        notices = [
            LandslideNotice(
                kind=item.kind, level=item.level, issuer=item.issuer, issued_at=item.issued_at
            )
            for item in sorted(
                hits, key=lambda item: (_ORDER[item.level], -item.issued_at.timestamp())
            )
        ]
        current = not reading.behind and self._now() - reading.read_at < CURRENT_FOR
        if not notices and (not current or not sure):
            return LandslideNoticeResponse(status="unknown", as_of=reading.as_of)
        partial = reading.partial or not sure
        return LandslideNoticeResponse(
            status="stale" if not current else "partial" if partial else "ok",
            as_of=reading.as_of,
            notices=notices,
        )


@asynccontextmanager
async def landslide_notices_lifespan(app: FastAPI) -> AsyncIterator[None]:
    """forest와 geo client가 열린 뒤에 시작한다. 꺼져 있으면 아무것도 부르지 않는다."""
    app.state.landslide_notices = None
    forest = getattr(app.state, "forest_places", None)
    geo = getattr(app.state, "kor_travel_geo_client", None)
    if not settings.pinvi_landslide_notice_enabled:
        yield
        return
    if not isinstance(forest, ForestPlaces) or not isinstance(geo, KorTravelGeoClient):
        logger.warning("landslide.forest_not_configured")
        yield
        return
    notices = LandslideNotices(forest.client, PlaceSigungu(forest.client, geo))
    app.state.landslide_notices = notices
    task = asyncio.create_task(notices.run())
    try:
        yield
    finally:
        app.state.landslide_notices = None
        task.cancel()
        with suppress(asyncio.CancelledError):
            await task
        await notices.aclose()


def get_landslide_notices(request: Request) -> LandslideNotices | None:
    value = getattr(request.app.state, "landslide_notices", None)
    return value if isinstance(value, LandslideNotices) else None


OptionalLandslideNoticesDep = Annotated[LandslideNotices | None, Depends(get_landslide_notices)]


#: 안내를 붙이는 장소 — 휴양림, 수목원, 야영장, 대피소. 분류 코드의 앞자리다.
_PLACE_PREFIXES: Final = ("0303", "010301", "0306", "0308")
_ARBORETUM: Final = "01030000"
_TRAILS: Final = frozenset({"01020103", "01080500"})
#: 두루누비의 걷기·자전거 코스는 등산로가 아니다.
_NOT_TRAILS: Final = frozenset({"walking_course", "cycling_course"})


def is_target(feature: dict[str, Any]) -> bool:
    """등산로, 휴양림, 야영장, 대피소, 수목원인가(Map 응답 모양)."""
    category = feature.get("category")
    if not isinstance(category, str):
        return False
    if feature.get("kind") == "route":
        route = feature.get("route")
        kind = route.get("route_type") if isinstance(route, dict) else None
        return category in _TRAILS and kind not in _NOT_TRAILS
    return feature.get("kind") == "place" and (
        category == _ARBORETUM or category.startswith(_PLACE_PREFIXES)
    )
