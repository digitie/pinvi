"""Map보다 먼저 묻는 원천(숲·산은 forest, 여객선 항구는 transport)을 하나로 묶는다.

원천마다 연결과 차단 장치가 따로다. 하나가 멈춰도 다른 원천과 Map은 그대로 보인다. 원천을 더할 때는 여기에 잇는다.
"""

from __future__ import annotations

import asyncio
from collections.abc import Iterable, Mapping, Sequence
from typing import Annotated, Any, Final
from uuid import UUID

from fastapi import Depends, Request

from app.services.ferry_ports import FERRY_PORTS_DATASET, FerryPorts
from app.services.forest_groups import GROUP, GROUP_DATASETS, ForestGroup, in_group
from app.services.forest_places import (
    NOTHING,
    PLACE_DATASETS,
    RESTROOM_DATASET,
    ForestPlaces,
    Found,
    Lookup,
    to_summary,
)

#: 지도의 장소로 하나씩 보여 주는 자료.
MAP_DATASETS: Final = (*PLACE_DATASETS, FERRY_PORTS_DATASET)

#: 지도 한 화면이 "숲·산"을 동시에 묻는 수.
GROUPS_AT_ONCE: Final = 3
#: "숲·산"을 기다리는 시간. 넘으면 그때까지 온 것만 보인다. 함께 고른 다른 분류를 늦추지 않는다.
GROUPS_SECONDS: Final = 2.0


def map_datasets(*, restrooms: bool) -> tuple[str, ...]:
    """화장실을 고르지 않았으면 화장실 자료를 묻지 않는다. 숨길 것이 원천의 상한을 채우지 않게 한다."""
    return tuple(name for name in MAP_DATASETS if restrooms or name != RESTROOM_DATASET)


class DirectPlaces:
    def __init__(self, forest: ForestPlaces | None = None, ports: FerryPorts | None = None) -> None:
        self._forest = forest
        self._ports = ports

    async def lookup(
        self, feature_ids: Iterable[str], saved: Mapping[str, UUID | None] | None = None
    ) -> Lookup:
        """저장된 번호를 모든 원천에 함께 묻는다. 한 원천이라도 찾으면 그 번호는 확실하다."""
        ids = list(feature_ids)

        async def nothing() -> Lookup:
            return NOTHING

        woods, ports = await asyncio.gather(
            self._forest.lookup(ids, saved) if self._forest else nothing(),
            self._ports.lookup(ids, saved) if self._ports else nothing(),
        )
        unsure = (woods.unsure - ports.places.keys()) | (ports.unsure - woods.places.keys())
        return Lookup({**woods.places, **ports.places}, unsure)

    async def search(self, query: str, *, limit: int) -> tuple[list[dict[str, Any]], bool]:
        """(이름으로 찾은 장소, 모든 원천이 답했는지)."""
        ports = self._ports.search(query, limit=limit) if self._ports else []
        woods = await self._forest.search(query, limit=limit) if self._forest else []
        complete = woods is not None and (self._ports is None or self._ports.settled)
        return [*(woods or []), *map(to_summary, ports)], complete

    async def in_bounds(
        self,
        box: tuple[float, float, float, float],
        *,
        datasets: Sequence[str] = MAP_DATASETS,
        listed: bool = False,
    ) -> Found | None:
        """범위(서, 남, 동, 북) 안의 장소(Map 항목 모양). 고른 원천을 하나도 읽지 못했으면 None."""
        answers: list[Found | None] = []
        woods = [name for name in datasets if name != FERRY_PORTS_DATASET]
        if woods and self._forest:
            answers.append(await self._forest.in_bounds(box, datasets=woods, listed=listed))
        # 추천 명단에 든 항구는 없다.
        if self._ports and FERRY_PORTS_DATASET in datasets and not listed:
            ports = [to_summary(place) for place in self._ports.in_bounds(box)]
            answers.append(Found(ports) if self._ports.settled else None)
        found = [answer for answer in answers if answer is not None]
        if not found:
            return Found() if not answers else None
        return Found(
            [item for part in found for item in part.items],
            truncated=any(part.truncated for part in found),
            missed=len(found) < len(answers),
        )

    async def in_groups(
        self, box: tuple[float, float, float, float], groups: Iterable[ForestGroup]
    ) -> Found | None:
        """지도 단추 "숲·산"에서 고른 묶음의 장소. 하나도 읽지 못했으면 None.

        나눠 묻는 까닭은 `GROUP_DATASETS`에 있다. 한 화면이 원천의 자리를 다 쓰지 않게 몇 개씩만 묻는다.
        """
        forest = self._forest
        if forest is None:
            return None
        asked = [
            (group, datasets)
            for group in dict.fromkeys(groups)
            for datasets in GROUP_DATASETS[group]
        ]
        slots = asyncio.Semaphore(GROUPS_AT_ONCE)

        async def ask(datasets: Sequence[str]) -> Found | None:
            async with slots:
                return await forest.in_bounds(box, datasets=datasets, lane="groups")

        if not asked:
            return Found()
        tasks = [asyncio.create_task(ask(datasets)) for _group, datasets in asked]
        try:
            await asyncio.wait(tasks, timeout=GROUPS_SECONDS)
        finally:
            late = [task for task in tasks if task.cancel()]
        found = [
            (group, part)
            for (group, _datasets), task in zip(asked, tasks, strict=True)
            if task not in late and (part := task.result()) is not None
        ]
        if not found:
            return None
        return Found(
            [
                {**item, GROUP: group}
                for group, part in found
                for item in part.items
                if in_group(item, group)
            ],
            truncated=any(part.truncated for _group, part in found),
            missed=len(found) < len(asked),
        )

    async def areas_containing(
        self, *, latitude: float, longitude: float
    ) -> list[dict[str, Any]] | None:
        if self._forest is None:
            return None
        return await self._forest.areas_containing(latitude=latitude, longitude=longitude)

    def hides(self, feature_id: str | None) -> bool:
        """Map이 주더라도 지도에 보이지 않을 장소인가."""
        return self._ports is not None and self._ports.hides(feature_id)


def get_optional_direct_places(request: Request) -> DirectPlaces | None:
    """이어진 원천이 하나도 없으면 None이고 Map만 쓴다."""
    forest = getattr(request.app.state, "forest_places", None)
    ports = getattr(request.app.state, "ferry_ports", None)
    forest = forest if isinstance(forest, ForestPlaces) else None
    ports = ports if isinstance(ports, FerryPorts) else None
    return DirectPlaces(forest, ports) if forest or ports else None


OptionalDirectPlacesDep = Annotated[DirectPlaces | None, Depends(get_optional_direct_places)]
