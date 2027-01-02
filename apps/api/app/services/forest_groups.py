"""지도 분류 단추 "숲·산"의 묶음. 이름과 나눈 방식은 kor-travel-forest 공개 웹과 같다.

Map에 없는 자료가 많아 Map에 묻지 않고 forest에서만 읽는다. 넓은 화면에서는 가까운 곳끼리 묶어 수를 보인다.
"""

from __future__ import annotations

import math
from collections import defaultdict
from collections.abc import Iterable
from typing import Any, Final, Literal

from app.services.forest_places import (
    BARRIER_FREE_TRAILS,
    ECOTOUR_PLACES,
    FACILITIES,
    GARDENS,
    KID_FORESTS,
    NATIONAL_PARK,
    PEAKS,
    RENOWNED_FORESTS,
    SCENERY,
    VIEWPOINTS,
)

ForestGroup = Literal["trail", "forest", "park", "view", "facility"]

#: 묶음 → forest 자료. 안쪽 묶음마다 따로 묻는다. 수가 많은 자료(산길 코스, 보호지역, 경관자원)가 원천의 상한을 다 채워 같은 묶음의 다른 자료를
#: 밀어내지 않게 한다. 좌표가 없는 유아숲과 명품숲은 지도에 나오지 않지만, 원천이 좌표를 더하면 바로 보이게 적어 둔다.
GROUP_DATASETS: Final[dict[ForestGroup, tuple[tuple[str, ...], ...]]] = {
    "trail": (
        ("krforest_mountain_trails",),
        ("knps_trails", "krforest_dulle_trails", BARRIER_FREE_TRAILS, PEAKS),
    ),
    "forest": (
        (
            "krforest_recreation_forests",
            "krforest_arboretums",
            "krforest_welfare",
            GARDENS,
            KID_FORESTS,
            RENOWNED_FORESTS,
        ),
    ),
    "park": (
        ("knps_protected_areas",),
        ("knps_visitor_centers", "knps_shelters", "knps_campgrounds"),
    ),
    "view": ((SCENERY,), ("knps_geosites", VIEWPOINTS, ECOTOUR_PLACES)),
    "facility": ((FACILITIES,),),
}
#: 묶음으로 찾은 장소에 적는 칸.
GROUP: Final = "forest_group"
#: 이 확대부터 하나씩 보인다.
ITEMS_ZOOM: Final = 13
#: 묶는 칸의 크기(화면 픽셀).
CELL_PIXELS: Final = 64


def in_group(item: dict[str, Any], group: ForestGroup) -> bool:
    """`knps_protected_areas`에는 국립공원이 아닌 보호지역도 있다."""
    return group != "park" or item["kind"] != "area" or item.get("category_label") == NATIONAL_PARK


def cluster(
    items: Iterable[dict[str, Any]], zoom: int
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """(묶이지 않은 장소, 묶음). 묶음은 Map `ClusterSummary`와 같은 모양이고 자리는 든 장소의 가운데다."""
    cells: defaultdict[tuple[int, int], list[dict[str, Any]]] = defaultdict(list)
    size = 256 * 2**zoom / CELL_PIXELS
    for item in items:
        if item["lon"] is None or item["lat"] is None:
            continue
        x = (item["lon"] + 180) / 360
        y = 0.5 - math.asinh(math.tan(math.radians(item["lat"]))) / (2 * math.pi)
        cells[int(x * size), int(y * size)].append(item)
    singles = [cell[0] for cell in cells.values() if len(cell) == 1]
    clusters = [
        {
            "cluster_key": f"forest:{zoom}:{x}:{y}",
            "lon": sum(item["lon"] for item in cell) / len(cell),
            "lat": sum(item["lat"] for item in cell) / len(cell),
            "feature_count": len(cell),
        }
        for (x, y), cell in cells.items()
        if len(cell) > 1
    ]
    return singles, clusters
