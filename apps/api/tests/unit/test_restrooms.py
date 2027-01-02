"""공중화장실은 찾을 때만 검색에 나온다(`services/restrooms.py`, 소유자 결정 2027-01-02)."""

from __future__ import annotations

from typing import Any, cast

import pytest

from app.clients.kor_travel_map import KorTravelMapClient, KorTravelMapUnavailable
from app.services.direct_places import map_datasets
from app.services.forest_places import ForestPlaces
from app.services.restrooms import asks_for_restrooms, is_restroom, search_map

RESTROOM = "05060000"


class _Map:
    """`items`를 `page_size`만큼 준다. `broken`이면 둘째 요청부터 실패한다."""

    def __init__(self, items: list[dict[str, Any]], *, broken: bool = False) -> None:
        self.items = items
        self.broken = broken
        self.sizes: list[int] = []

    async def search_features(self, *, q: str, page_size: int, **where: Any) -> dict[str, Any]:
        if self.broken and self.sizes:
            raise KorTravelMapUnavailable("down")
        self.sizes.append(page_size)
        return {"items": self.items[:page_size], "next_cursor": None}


def _rows(count: int, category: str) -> list[dict[str, Any]]:
    return [{"feature_id": f"{category}-{n}", "category": category} for n in range(count)]


async def _search(fake: _Map, query: str = "시청") -> list[str]:
    data = await search_map(cast(KorTravelMapClient, fake), query, limit=10)
    return [item["category"] for item in data["items"]]


@pytest.mark.parametrize(
    ("query", "asks"),
    [
        ("화장실", True),
        ("서울역 공중화장실", True),
        ("화장 실", True),
        ("시청", False),
        ("화장품", False),
    ],
)
def test_only_the_word_asks_for_restrooms(query: str, asks: bool) -> None:
    assert asks_for_restrooms(query) is asks


def test_restroom_is_the_whole_subtree() -> None:
    assert is_restroom(RESTROOM) and is_restroom("05060100")
    assert not is_restroom("05070000") and not is_restroom(None)


async def test_a_few_restrooms_leave_search_without_another_call() -> None:
    fake = _Map([*_rows(20, RESTROOM), *_rows(40, "01000000")])
    assert await _search(fake) == ["01000000"] * 10
    assert fake.sizes == [30]
    # 한 쪽이 차지 않았으면 더 받을 것이 없다.
    short = _Map([*_rows(1, RESTROOM), *_rows(3, "01000000")])
    assert await _search(short) == ["01000000"] * 3
    assert short.sizes == [30]


async def test_asking_for_restrooms_keeps_them() -> None:
    fake = _Map(_rows(12, RESTROOM))
    assert await _search(fake, "시청 화장실") == [RESTROOM] * 12
    assert fake.sizes == [30]


async def test_page_full_of_restrooms_is_read_again_once() -> None:
    fake = _Map([*_rows(30, RESTROOM), *_rows(5, "01000000")])
    assert await _search(fake) == ["01000000"] * 5
    assert fake.sizes == [30, 200]


async def test_failed_second_read_keeps_the_first() -> None:
    fake = _Map([*_rows(28, RESTROOM), *_rows(9, "01000000")], broken=True)
    assert await _search(fake) == ["01000000"] * 2


def test_park_restrooms_are_read_for_the_map_only_when_chosen() -> None:
    assert set(map_datasets(restrooms=True)) - set(map_datasets(restrooms=False)) == {
        "knps_restrooms"
    }


@pytest.mark.parametrize(("query", "asked"), [("지리산", False), ("지리산 화장실", True)])
async def test_park_restrooms_are_searched_only_when_asked(query: str, asked: bool) -> None:
    seen: list[str] = []

    class _Forest:
        async def search(self, query: str, *, datasets: list[str], limit: int) -> list[Any]:
            seen.extend(datasets)
            return []

    await ForestPlaces(cast(Any, _Forest())).search(query, limit=10)
    assert "knps_shelters" in seen
    assert ("knps_restrooms" in seen) is asked
