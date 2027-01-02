"""공중화장실은 골랐을 때만 보인다(소유자 결정 2027-01-02).

지도에서는 `category_groups`로 화장실 분류를 고를 때만 나온다. `/features/in-bounds`는 Map 선택자로 빼므로
(`services/feature_selection.py`) 묶음 개수에도 들지 않는다. Map의 검색과 둘레 조회에는 제외 조건이 없어 이 모듈이 답에서 뺀다.

- 검색은 검색어에 "화장실"이 있을 때만 화장실을 보인다.
- 둘레 조회는 `category`로 화장실을 고를 때만 보인다.
- 번호로 여는 상세와 여행에 저장한 화장실은 빼지 않는다.
"""

from __future__ import annotations

from collections.abc import Iterable
from typing import Any, Final

from kortravelcommon.feature.category import category_subtree_prefix

from app.clients.kor_travel_map import (
    MAP_SEARCH_MAX_PAGE_SIZE,
    KorTravelMapClient,
    KorTravelMapError,
)
from app.services.feature_selection import RESTROOM_CATEGORY
from app.services.transport_place_overlap import overfetch_limit

_PREFIX: Final[str] = category_subtree_prefix(RESTROOM_CATEGORY)
_WORD: Final[str] = "화장실"


def is_restroom(category: str | None) -> bool:
    return (category or "").startswith(_PREFIX)


def asks_for_restrooms(query: str) -> bool:
    """검색어가 화장실을 찾는가. 띄어쓰기는 보지 않는다."""
    return _WORD in "".join(query.split())


def without_restrooms(items: Iterable[Any]) -> list[dict[str, Any]]:
    return [
        item for item in items if isinstance(item, dict) and not is_restroom(item.get("category"))
    ]


async def search_map(
    client: KorTravelMapClient, query: str, *, limit: int, **where: Any
) -> dict[str, Any]:
    """Map 검색. 화장실을 찾는 말이 아니면 화장실을 뺀다.

    화장실과 숨길 주유소를 뺄 몫까지 `limit`보다 넉넉히 받는다. 자르는 것은 부르는 쪽이 한다. "시청"처럼 이름에 그 말이 든
    화장실이 아주 많아 그래도 모자라면 한 번만 크게 다시 받는다. Map의 cursor는 처음과 같은 `page_size`에서만 쓸 수 있어
    처음부터 받는다.
    """
    page_size = overfetch_limit(limit, ceiling=MAP_SEARCH_MAX_PAGE_SIZE)
    data = await client.search_features(q=query, page_size=page_size, **where)
    if asks_for_restrooms(query):
        return data
    found = data.get("items") or []
    kept = without_restrooms(found)
    if len(kept) < limit and len(found) >= page_size < MAP_SEARCH_MAX_PAGE_SIZE:
        try:
            data = await client.search_features(
                q=query, page_size=MAP_SEARCH_MAX_PAGE_SIZE, **where
            )
        except KorTravelMapError:
            return {**data, "items": kept}
        kept = without_restrooms(data.get("items") or [])
    return {**data, "items": kept}
