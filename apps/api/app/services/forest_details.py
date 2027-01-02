"""숲·산 장소의 상세와 거기에 붙은 자료를 읽고 잠깐 기억한다. 상세 카드와 "출발 전 확인"이 함께 쓴다."""

from __future__ import annotations

import asyncio
import time
from collections import OrderedDict
from collections.abc import Callable
from typing import Final
from uuid import UUID

from app.clients.kor_travel_forest import ForestPlaceDetail, KorTravelForestClient

TTL_SECONDS: Final = 300.0
_CACHE_MAX: Final = 500


class ForestDetails:
    def __init__(
        self, client: KorTravelForestClient, *, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self._client = client
        self._clock = clock
        self._cache: OrderedDict[UUID, tuple[float, ForestPlaceDetail]] = OrderedDict()
        self._tasks: dict[UUID, asyncio.Task[ForestPlaceDetail]] = {}

    async def get(self, place_id: UUID) -> ForestPlaceDetail:
        """읽지 못하면 `KorTravelForestUnavailable`. 같은 장소를 함께 열어도 한 번만 묻는다."""
        kept = self._cache.get(place_id)
        if kept and kept[0] > self._clock():
            return kept[1]
        task = self._tasks.get(place_id)
        if task is None:
            task = asyncio.create_task(self._client.detail(place_id))
            self._tasks[place_id] = task
            task.add_done_callback(lambda done: self._finished(place_id, done))
        return await asyncio.shield(task)

    def _finished(self, place_id: UUID, task: asyncio.Task[ForestPlaceDetail]) -> None:
        self._tasks.pop(place_id, None)
        if task.cancelled() or task.exception() is not None:
            return
        self._cache[place_id] = (self._clock() + TTL_SECONDS, task.result())
        self._cache.move_to_end(place_id)
        while len(self._cache) > _CACHE_MAX:
            self._cache.popitem(last=False)

    async def aclose(self) -> None:
        tasks = list(self._tasks.values())
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
