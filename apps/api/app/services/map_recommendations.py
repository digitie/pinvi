"""지도 추천의 공개 소속과 선택한 분류를 교차한다. Map의 공개 판정을 그대로 따른다."""

from __future__ import annotations

from typing import Any

from app.clients.kor_travel_map import KorTravelMapClient
from app.schemas.feature import BBox
from app.schemas.map_recommendations import Recommendation
from app.services.feature_selection import FeatureSelection

TOURISM_EDITIONS = {f"korean-tourism-100:{year}-{year + 1}" for year in range(2013, 2026, 2)}

PROVIDERS = {
    "concierge": "kor-travel-concierge-youtube",
    "heritage": "python-krheritage-api",
    "forest": "python-krforest-api",
}


def official_collections(items: object) -> dict[str, list[str]]:
    result: dict[str, list[str]] = {}
    for member in items if isinstance(items, list) else []:
        if not isinstance(member, dict) or member.get("status") != "included":
            continue
        key = member.get("collection_key")
        title = member.get("title")
        if not isinstance(key, str) or not isinstance(title, str) or not title.strip():
            continue
        if (
            key.startswith("heritage-visit-campaign:")
            and member.get("provider") == "korea-heritage-agency"
        ):
            source = "passport2" if key.endswith(":passport-2") else "campaign"
        elif (
            key.startswith("lighthouse-stamp-tour:")
            and member.get("provider") == "korea-institute-of-aids-to-navigation"
        ):
            source = "lighthouse"
        elif (
            key.startswith("arboretum-garden-stamp-tour:")
            and member.get("provider") == "korea-arboreta-and-gardens-institute"
        ):
            source = "arboretum"
        elif key in TOURISM_EDITIONS and member.get("provider") == "korea-tourism-organization":
            source = "tourism100"
        else:
            continue
        titles = result.setdefault(source, [])
        if title not in titles:
            titles.append(title)
    return result


def _matches(category: str, selection: FeatureSelection) -> bool:
    if category.startswith("0602"):
        return False
    for selector in selection.match:
        if selector == "place":
            return True
        if selector.startswith("place:"):
            code = selector[6:]
            while code.endswith("00"):
                code = code[:-2]
            if code and category.startswith(code):
                return True
    return False


async def official_places(
    client: KorTravelMapClient,
    box: BBox,
    choices: list[Recommendation] | None,
    selection: FeatureSelection,
) -> tuple[list[dict[str, Any]], bool]:
    requested = set(choices or ()) - PROVIDERS.keys()
    if not requested:
        return [], False
    # 공개 그룹은 동일 Feature의 다른 소속도 싣는다. 선택한 공식 소속이 하나라도 있어야 한다.
    found: dict[str, dict[str, Any]] = {}
    cursor = None
    for _ in range(4):
        data = await client.public_curation_groups(
            min_lon=box.lng_min,
            min_lat=box.lat_min,
            max_lon=box.lng_max,
            max_lat=box.lat_max,
            page_size=500,
            cursor=cursor,
        )
        for group in data.get("items", []):
            if not isinstance(group, dict) or requested.isdisjoint(
                official_collections(group.get("curations"))
            ):
                continue
            feature = group.get("feature")
            if not isinstance(feature, dict) or feature.get("kind") not in ("place", "area"):
                continue
            fid = feature.get("feature_id")
            if not fid or feature.get("lon") is None or feature.get("lat") is None:
                continue
            if not _matches(feature.get("category") or "", selection):
                continue
            found[fid] = feature
        cursor = data.get("next_cursor")
        if not cursor:
            break
    return list(found.values()), bool(cursor)
