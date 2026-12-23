"""지도 추천의 공개 소속과 선택한 분류를 교차한다. Map의 공개 판정을 그대로 따른다."""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

from kortravelcommon.feature.category import category_subtree_prefix

from app.clients.kor_travel_map import KorTravelMapClient
from app.schemas.feature import BBox
from app.schemas.map_recommendations import Recommendation
from app.services.feature_selection import FeatureSelection
from app.services.transport_place_overlap import is_fuel_station_category

TOURISM_EDITIONS = {f"korean-tourism-100:{year}-{year + 1}" for year in range(2013, 2026, 2)}

PROVIDERS = {
    "concierge": "kor-travel-concierge-youtube",
    "heritage": "python-krheritage-api",
    "forest": "python-krforest-api",
}


def _official_members(items: object) -> Iterator[tuple[str, str, dict[str, Any]]]:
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
        yield source, title, member


def official_collections(items: object) -> dict[str, list[str]]:
    result: dict[str, list[str]] = {}
    for source, title, _ in _official_members(items):
        titles = result.setdefault(source, [])
        if title not in titles:
            titles.append(title)
    return result


def collection_sources(items: object) -> list[dict[str, str | None]]:
    """화면에 적을 명단의 출처. 같은 곳이 만든 명단이 여럿이면 처음 것의 주소를 쓴다."""
    result: dict[str, str | None] = {}
    for _, _, member in _official_members(items):
        name, url = member.get("source_name"), member.get("source_url")
        if isinstance(name, str) and name.strip():
            web = isinstance(url, str) and url.startswith(("https://", "http://"))
            result.setdefault(name.strip(), url if web else None)
    return [{"name": name, "url": url} for name, url in result.items()]


def forest_picks(
    items: list[dict[str, Any]], choices: list[Recommendation], selection: FeatureSelection
) -> list[dict[str, Any]]:
    """추천 명단에 든 숲·산 장소 가운데 고른 명단과 분류에 맞는 것."""
    wanted = set(choices) - PROVIDERS.keys()
    return [
        item
        for item in items
        if not wanted.isdisjoint(official_collections(item.get("curations")))
        and item.get("lon") is not None
        and _matches(item.get("category") or "", selection)
    ]


def _in_place_category(category: str, selector: str) -> bool:
    if not selector.startswith("place:"):
        return False
    code = selector[6:]
    try:
        code = category_subtree_prefix(code)
    except ValueError:
        # Map이 먼저 배포한 신규 분류는 기존 두 자리 단위 규칙으로 호환한다.
        while code.endswith("00"):
            code = code[:-2]
    return bool(code) and category.startswith(code)


def _matches(category: str, selection: FeatureSelection) -> bool:
    if is_fuel_station_category(category):
        return False
    if any(_in_place_category(category, selector) for selector in selection.exclude):
        return False
    return any(
        selector == "place" or _in_place_category(category, selector)
        for selector in selection.match
    )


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
