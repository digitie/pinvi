"""90일 넘게 유가 자료에 나오지 않은 주유소 — 숨김 대상 목록(`docs/execplan/fuel-station-unobserved.md`).

판정은 kor-travel-transport가 한다. 여기서는 그 목록을 6시간마다 읽어 두고, 지도·검색이 거를 때와 상세가 "운영 여부 확인
필요"를 붙일 때 쓴다. 사용자 요청은 목록 조회를 기다리지 않는다.

- 성공 응답의 ``status=ok``면 ``items``가 새 목록이고, ``unknown``이면 바로 목록을 비운다. ``undetermined``는 숨기지 않는다.
- 404·503·시간 초과·형식 오류는 "대상 0곳"이 아니라 판정 불가다. 직전 목록을 마지막 성공에서 24시간까지만 쓰고, 그 뒤에는
  아무것도 숨기지 않는다.
- 목록은 worker 메모리에만 있다. 다시 뜬 직후 읽지 못하면 아무것도 숨기지 않는다.
"""

from __future__ import annotations

import asyncio
import logging
import time
import unicodedata
from collections.abc import AsyncIterator, Callable, Iterable
from contextlib import asynccontextmanager, suppress
from dataclasses import dataclass
from typing import Annotated, Any, Final, Literal, Protocol

from fastapi import Depends, FastAPI, Request
from pydantic import BaseModel, Field, ValidationError

from app.clients.kor_travel_map import KorTravelMapError
from app.clients.kor_travel_transport import KorTravelTransportClient, KorTravelTransportError
from app.clients.kor_travel_transport_state import StateContractError, TransportStateClient
from app.core.config import settings
from app.schemas.feature import FuelStationTransportRef
from app.services.feature_detail import transport_ref_of
from app.services.transport_place_overlap import is_fuel_station_category

logger = logging.getLogger(__name__)

REFRESH_SECONDS: Final = 6 * 3600.0
#: 읽지 못했을 때 다시 읽는 간격.
RETRY_SECONDS: Final = 600.0
#: 판정 불가가 이어질 때 직전 목록을 쓰는 상한(마지막 성공부터).
MAX_AGE_SECONDS: Final = 24 * 3600.0
#: 장소 하나가 목록의 주유소인지 확인하는 Map 상세 조회 — 한 요청의 개수·동시 수·전체 시간 상한.
CONFIRM_MAX_LOOKUPS: Final = 20
_CONFIRM_CONCURRENCY: Final = 5
CONFIRM_BUDGET_SECONDS: Final = 2.0
_CONFIRM_CACHE_MAX: Final = 4096


class _Evaluation(BaseModel):
    status: Literal["ok", "unknown"]
    reason: str | None = None
    item_count: int = Field(ge=0)
    undetermined_count: int = Field(ge=0)


class _Station(BaseModel):
    feature_id: str = Field(min_length=1)
    natural_key: str = Field(min_length=1)
    name: str


class _Unobserved(BaseModel):
    evaluation: _Evaluation
    items: list[_Station]
    undetermined: list[dict[str, Any]]


def _name_key(name: str) -> str:
    """이름 비교 키 — 띄어쓰기와 대소문자, 전각 문자 차이를 없앤다."""
    return "".join(unicodedata.normalize("NFKC", name).split()).casefold()


@dataclass(frozen=True, slots=True)
class UnobservedStations:
    """숨김 대상 한 벌. 빈 값이면 아무것도 숨기지 않는다. 뒤의 셋은 로그용이다."""

    feature_ids: frozenset[str] = frozenset()
    natural_keys: frozenset[str] = frozenset()
    names: frozenset[str] = frozenset()
    status: str = "ok"
    reason: str | None = None
    undetermined_count: int = 0

    def __bool__(self) -> bool:
        return bool(self.natural_keys)

    def contains(self, *, feature_id: str | None, natural_key: str | None) -> bool:
        """transport 상태 id나 오피넷 주유소 ID로 확인한다."""
        return feature_id in self.feature_ids or natural_key in self.natural_keys


NOTHING_UNOBSERVED: Final = UnobservedStations()


def parse_unobserved(data: dict[str, Any]) -> UnobservedStations:
    """transport 응답 → 숨김 대상. 항목 수가 맞지 않으면 계약 오류다(잘린 목록을 믿지 않는다)."""
    try:
        body = _Unobserved.model_validate(data)
    except ValidationError as exc:
        raise StateContractError("미관측 주유소 응답 형식 오류") from exc
    if len(body.items) != body.evaluation.item_count or (
        len(body.undetermined) != body.evaluation.undetermined_count
    ):
        raise StateContractError("미관측 주유소 항목 수 불일치")
    verdict = body.evaluation
    if verdict.status != "ok":
        return UnobservedStations(
            status=verdict.status,
            reason=verdict.reason,
            undetermined_count=verdict.undetermined_count,
        )
    return UnobservedStations(
        feature_ids=frozenset(item.feature_id for item in body.items),
        natural_keys=frozenset(item.natural_key for item in body.items),
        names=frozenset(_name_key(item.name) for item in body.items),
        reason=verdict.reason,
        undetermined_count=verdict.undetermined_count,
    )


class _MapDetailClient(Protocol):
    async def get_feature(self, feature_id: str) -> dict[str, Any] | None: ...


@dataclass(frozen=True, slots=True)
class PlaceCandidate:
    """검색 결과나 저장한 장소. Map 장소 ID는 transport 키와 다른 이름공간이다."""

    feature_id: str | None
    name: str | None
    category: str | None


class UnobservedFuelStations:
    """worker 하나의 목록과 갱신 시각."""

    def __init__(self, *, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._stations = NOTHING_UNOBSERVED
        self._read_at: float | None = None
        #: Map 장소 ID → 오피넷 주유소 ID(주유소가 아니거나 키가 없으면 None). 목록을 새로 읽으면 None은 다시 묻는다.
        self._keys: dict[str, str | None] = {}
        #: 배경에서 확인 중인 장소와 그 작업.
        self._asking: set[str] = set()
        self._tasks: set[asyncio.Task[None]] = set()

    def current(self) -> UnobservedStations:
        if self._read_at is None or self._clock() - self._read_at >= MAX_AGE_SECONDS:
            return NOTHING_UNOBSERVED
        return self._stations

    async def refresh(self, client: TransportStateClient) -> bool:
        """목록을 한 번 읽는다. 판정 불가면 직전 목록을 그대로 두고 False."""
        try:
            stations = parse_unobserved(await client.unobserved_fuel_stations())
        except KorTravelTransportError as exc:
            logger.warning(
                "fuel_unobserved.unavailable",
                extra={
                    "error": type(exc).__name__,
                    "code": getattr(exc, "code", None),
                    "hiding": len(self.current().natural_keys),
                },
            )
            return False
        self._stations = stations
        self._read_at = self._clock()
        # 찾은 키는 바뀌지 않는다. 비우면 6시간마다 저장한 주유소의 표시가 한 번씩 빠진다.
        self._keys = {ref: key for ref, key in self._keys.items() if key is not None}
        logger.info(
            "fuel_unobserved.refreshed",
            extra={
                "status": stations.status,
                "reason": stations.reason,
                "count": len(stations.natural_keys),
                "undetermined_count": stations.undetermined_count,
            },
        )
        return True

    async def run(self, client: TransportStateClient) -> None:
        while True:
            try:
                ok = await self.refresh(client)
            except Exception:
                # 예상 밖 오류로 갱신이 멈추면 24시간 뒤 숨김이 조용히 풀린다 — 남기고 계속 돈다.
                logger.exception("fuel_unobserved.crashed")
                ok = False
            await asyncio.sleep(REFRESH_SECONDS if ok else RETRY_SECONDS)

    async def places(
        self, client: _MapDetailClient, candidates: Iterable[PlaceCandidate]
    ) -> frozenset[str]:
        """후보 가운데 목록에 있는 주유소의 Map 장소 ID.

        Map 목록 응답에는 주유소 키가 없다. 주유소이면서 이름이 목록에 있는 것만 Map 상세의 ``transport_ref``로 확인한다.
        이름만 같은 다른 주유소와 확인하지 못한 장소는 넣지 않는다.
        """
        stations = self.current()
        wanted = self._named(stations, candidates)
        await self._confirm(client, [ref for ref in sorted(wanted) if ref not in self._keys])
        return self._listed(stations, wanted)

    def ask_later(self, client: _MapDetailClient, candidates: Iterable[PlaceCandidate]) -> None:
        """모르는 장소를 배경에서 확인한다. 여행 조회처럼 기다리면 안 되는 곳이 쓰고, 답은 ``known``으로 읽는다."""
        wanted = self._named(self.current(), candidates)
        refs = sorted(wanted - self._keys.keys() - self._asking)[:CONFIRM_MAX_LOOKUPS]
        if not refs:
            return
        self._asking.update(refs)
        task = asyncio.create_task(self._confirm(client, refs))
        self._tasks.add(task)

        def done(finished: asyncio.Task[None]) -> None:
            self._tasks.discard(finished)
            self._asking.difference_update(refs)
            if not finished.cancelled() and (error := finished.exception()) is not None:
                logger.warning(
                    "fuel_unobserved.confirm_failed", extra={"error": type(error).__name__}
                )

        task.add_done_callback(done)

    def known(self, candidates: Iterable[PlaceCandidate]) -> frozenset[str]:
        """후보 가운데 지금까지 확인한 것만으로 목록에 있는 장소. 조회하지 않는다."""
        stations = self.current()
        return self._listed(stations, self._named(stations, candidates))

    async def aclose(self) -> None:
        tasks = list(self._tasks)
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)

    @staticmethod
    def _named(stations: UnobservedStations, candidates: Iterable[PlaceCandidate]) -> set[str]:
        if not stations:
            return set()
        return {
            item.feature_id
            for item in candidates
            if item.feature_id
            and item.name
            and _name_key(item.name) in stations.names
            and (item.category is None or is_fuel_station_category(item.category))
        }

    def _listed(self, stations: UnobservedStations, refs: set[str]) -> frozenset[str]:
        return frozenset(ref for ref in refs if self._keys.get(ref) in stations.natural_keys)

    async def _confirm(self, client: _MapDetailClient, refs: list[str]) -> None:
        if not refs:
            return
        keys = self._keys
        slots = asyncio.Semaphore(_CONFIRM_CONCURRENCY)

        async def one(ref: str) -> None:
            async with slots:
                try:
                    dto = await client.get_feature(ref)
                except KorTravelMapError:
                    return
            found = transport_ref_of(dto) if dto is not None else None
            if len(keys) < _CONFIRM_CACHE_MAX:
                keys[ref] = (
                    found.natural_key if isinstance(found, FuelStationTransportRef) else None
                )

        with suppress(TimeoutError):
            async with asyncio.timeout(CONFIRM_BUDGET_SECONDS):
                await asyncio.gather(*(one(ref) for ref in refs[:CONFIRM_MAX_LOOKUPS]))


@asynccontextmanager
async def fuel_unobserved_lifespan(app: FastAPI) -> AsyncIterator[None]:
    """transport client가 열린 뒤에 시작한다. 교통 상태 기능이 꺼져 있으면 읽지도 숨기지도 않는다."""
    client = getattr(app.state, "kor_travel_transport_client", None)
    holder = UnobservedFuelStations()
    app.state.fuel_unobserved = holder
    task: asyncio.Task[None] | None = None
    if settings.pinvi_kor_travel_map_transport_enabled and isinstance(
        client, KorTravelTransportClient
    ):
        task = asyncio.create_task(holder.run(TransportStateClient(client)))
    try:
        yield
    finally:
        if task is not None:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task
        await holder.aclose()
        app.state.fuel_unobserved = None


def get_unobserved_fuel_stations(request: Request) -> UnobservedFuelStations:
    holder = getattr(request.app.state, "fuel_unobserved", None)
    return holder if isinstance(holder, UnobservedFuelStations) else UnobservedFuelStations()


UnobservedFuelStationsDep = Annotated[UnobservedFuelStations, Depends(get_unobserved_fuel_stations)]
