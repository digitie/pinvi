"""여객선 항구. 정본은 kor-travel-transport다. 800곳이 안 되어 전체를 worker 메모리에 두고 번호, 범위, 이름으로 찾는다.

- 사용자 요청은 목록을 읽는 것을 기다리지 않는다.
- 읽지 못하면 마지막 목록을 계속 쓴다. 한 번도 읽지 못했으면 어떤 번호가 항구인지 모르므로 `Lookup.unsure`로, 지도와
  검색에는 `settled`로 알린다.
- transport가 목록이나 장소 번호를 아직 주지 않으면 항구를 따로 읽지 않는 것과 같다. 그때는 Map의 항구를 그대로 쓴다.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import AsyncIterator, Iterable, Mapping, Sequence
from contextlib import asynccontextmanager, suppress
from typing import Final
from uuid import UUID

from fastapi import FastAPI

from app.clients.kor_travel_transport import (
    KorTravelTransportClient,
    KorTravelTransportError,
)
from app.clients.kor_travel_transport_ferry import (
    FerryPort,
    FerryPortsNotProvided,
    read_ferry_ports,
)
from app.core.config import settings
from app.schemas.source_place import SourcePlace
from app.services.forest_places import Lookup, name_key, place_number

logger = logging.getLogger(__name__)

FERRY_PORTS_DATASET: Final = "transport_ferry_ports"
REFRESH_SECONDS: Final = 3 * 3600.0
#: 읽지 못했을 때 다시 읽는 간격.
RETRY_SECONDS: Final = 300.0
#: 이름 끝이 이것이면 이미 항구를 말한다. Map이 저장한 이름과 같은 규칙이라 저장한 여행의 이름이 바뀌지 않는다.
_PORT_WORDS: Final = ("항", "터미널", "선착장", "포구", "부두", "나루")


def display_name(name: str) -> str:
    """원천 이름 → 화면 이름. "덕적도_진리"는 "덕적도 진리 여객선터미널"이다."""
    text = " ".join(name.replace("_", " ").split())
    return text if text.endswith(_PORT_WORDS) else f"{text} 여객선터미널"


def _place(port: FerryPort) -> SourcePlace:
    source, _, port_id = port.port_key.partition(":")
    address = port.address
    return SourcePlace(
        place_id=port.feature_id,
        dataset=FERRY_PORTS_DATASET,
        kind="place",
        category=port.category,
        name=display_name(port.name),
        latitude=port.coord.lat if port.coord else None,
        longitude=port.coord.lon if port.coord else None,
        address=(address.road or address.jibun) if address else None,
        retired_at=port.retired_at,
        transport_ref={
            "kind": "ferry_port",
            "port_key": port.port_key,
            "source": source,
            "port_id": port_id,
        },
    )


class FerryPorts:
    """worker 하나의 항구 목록."""

    def __init__(self) -> None:
        #: 번호(합쳐진 옛 번호 포함) → 장소.
        self._places: dict[str, SourcePlace] = {}
        #: 지도에 보이는 곳.
        self._shown: list[SourcePlace] = []
        #: 이름으로 찾을 수 있는 곳. 배가 없는 항구도 든다.
        self._named: list[SourcePlace] = []
        self._hidden: frozenset[str] = frozenset()
        #: 읽은 적이 있거나, transport가 아직 주지 않는 것을 확인했다.
        self.settled = False

    async def lookup(
        self, feature_ids: Iterable[str], saved: Mapping[str, UUID | None] | None = None
    ) -> Lookup:
        """`saved`는 옛 글자 번호(`f_…`)와 함께 저장해 둔 UUID다."""
        numbers = {key: (saved or {}).get(key) or place_number(key) for key in feature_ids}
        places = {
            key: place
            for key, number in numbers.items()
            if (place := self._places.get(key) or self._places.get(str(number)))
        }
        if self.settled:
            return Lookup(places, frozenset())
        return Lookup(places, frozenset(key for key, number in numbers.items() if number))

    def in_bounds(self, box: tuple[float, float, float, float]) -> list[SourcePlace]:
        """범위(서, 남, 동, 북) 안의 항구."""
        west, south, east, north = box
        return [
            place
            for place in self._shown
            if place.latitude is not None
            and place.longitude is not None
            and west <= place.longitude <= east
            and south <= place.latitude <= north
        ]

    def search(self, query: str, *, limit: int) -> list[SourcePlace]:
        """이름에 검색어가 든 항구. 배가 있는 곳부터, 이름이 짧은 순서다."""
        word = name_key(query)
        if len(word) < 2:
            return []
        found = [place for place in self._named if word in name_key(place.name)]
        found.sort(key=lambda place: (self.hides(str(place.place_id)), len(place.name), place.name))
        return found[:limit]

    def hides(self, feature_id: str | None) -> bool:
        """지도에 보이지 않을 항구인가. 배가 없거나 원천에서 사라진 곳이다. Map에는 남아 있을 수 있다."""
        return feature_id in self._hidden

    async def refresh(self, client: KorTravelTransportClient) -> bool:
        """목록을 새로 읽는다. 읽지 못하면 마지막 목록을 그대로 두고 False."""
        try:
            self._replace(await read_ferry_ports(client))
        except FerryPortsNotProvided:
            self.settled = True
            logger.warning("ferry_ports.not_provided", extra={"kept": len(self._shown)})
            return False
        except (KorTravelTransportError, ValueError) as exc:
            logger.warning(
                "ferry_ports.unavailable",
                extra={
                    "error": type(exc).__name__,
                    "code": getattr(exc, "code", None),
                    "kept": len(self._shown),
                },
            )
            return False
        logger.info("ferry_ports.refreshed", extra={"count": len(self._shown)})
        return True

    def _replace(self, ports: Sequence[FerryPort]) -> None:
        places: dict[str, SourcePlace] = {}
        shown: list[SourcePlace] = []
        named: list[SourcePlace] = []
        hidden: set[str] = set()
        for port in ports:
            place = _place(port)
            numbers = [str(port.feature_id), *port.previous_feature_ids]
            if not places.keys().isdisjoint(numbers):
                raise ValueError("항구 번호 중복")
            places.update(dict.fromkeys(numbers, place))
            if port.retired_at is None:
                named.append(place)
            if port.retired_at is None and port.has_departures is not False:
                shown.append(place)
                hidden.update(numbers[1:])
            else:
                hidden.update(numbers)
        # 사라진 항구도 목록에 남는다. 번호가 빠졌으면 저장한 여행이 끊기므로 새 목록을 쓰지 않는다.
        if not self._places.keys() <= places.keys():
            raise ValueError("있던 항구 번호가 목록에서 빠짐")
        self._places, self._shown, self._named = places, shown, named
        self._hidden = frozenset(hidden)
        self.settled = True

    async def run(self, client: KorTravelTransportClient) -> None:
        while True:
            try:
                ok = await self.refresh(client)
            except Exception:
                logger.exception("ferry_ports.crashed")
                ok = False
            await asyncio.sleep(REFRESH_SECONDS if ok else RETRY_SECONDS)


@asynccontextmanager
async def ferry_ports_lifespan(app: FastAPI) -> AsyncIterator[None]:
    """transport client가 열린 뒤에 시작한다. 교통 기능이 꺼져 있으면 항구도 Map의 것을 그대로 쓴다."""
    client = getattr(app.state, "kor_travel_transport_client", None)
    task: asyncio.Task[None] | None = None
    app.state.ferry_ports = None
    if settings.pinvi_kor_travel_map_transport_enabled and isinstance(
        client, KorTravelTransportClient
    ):
        app.state.ferry_ports = FerryPorts()
        task = asyncio.create_task(app.state.ferry_ports.run(client))
    try:
        yield
    finally:
        app.state.ferry_ports = None
        if task is not None:
            task.cancel()
            with suppress(asyncio.CancelledError):
                await task
