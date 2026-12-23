"""숲·산 장소의 정본은 kor-travel-forest다(ADR-088). Map 응답과 같은 모양으로 바꾸고 Map 결과와 합친다.

forest는 Map의 장소 번호를 이어받았다. 저장된 여행의 번호를 그대로 물으면 되고, 두 곳의 같은 장소는 번호가 같다.

**모르는 것과 없는 것을 가른다.** forest가 답하지 않으면 그 번호가 숲·산 장소인지 알 수 없다. 이때 Map이 없다고 해도 "없는 장소"로 단정하지
않는다. `Lookup.unsure`가 그 번호들이다.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections import OrderedDict
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Annotated, Any, Final
from uuid import UUID

from fastapi import Depends, Request
from kortravelcommon.feature.category import mapbox_maki_icon_or_none

from app.clients.kor_travel_forest import (
    ForestPlace,
    KorTravelForestClient,
    KorTravelForestUnavailable,
)
from app.clients.kor_travel_map import (
    FeatureTripCard,
    KorTravelMapClient,
    KorTravelMapError,
    KorTravelMapUnavailable,
)
from app.core.time import KST

logger = logging.getLogger(__name__)

#: 지도와 검색에 내는 자료. forest에는 화면에 내지 않는 자료(숲길 지점, 전국 봉우리 코스)도 있어 이름을 적은 것만 쓴다.
PLACE_DATASETS: Final = (
    "krforest_recreation_forests",
    "krforest_arboretums",
    "krforest_welfare",
    "knps_visitor_centers",
    "knps_shelters",
    "knps_campgrounds",
    "knps_restrooms",
    "knps_geosites",
)
ROUTE_DATASETS: Final = ("knps_trails", "krforest_mountain_trails", "krforest_dulle_trails")
AREA_DATASETS: Final = ("knps_protected_areas",)
SEARCH_DATASETS: Final = PLACE_DATASETS + ROUTE_DATASETS + AREA_DATASETS

#: 표식 색. Map이 쓰던 값 그대로다. 적지 않은 자료는 국립공원 색이다.
_MARKER_COLORS: Final = {
    "krforest_recreation_forests": "P-05",
    "krforest_arboretums": "P-05",
    "krforest_welfare": "P-05",
    "knps_restrooms": "P-13",
}
_FREE_FEES: Final = frozenset({"0", "0원", "무료", "없음", "무"})
_STAYS: Final = {"Y": True, "N": False}

FOUND_TTL_SECONDS: Final = 300.0
#: 숲·산이 아닌 번호를 기억하는 시간. 여행을 열 때마다 식당과 역까지 forest에 묻지 않게 한다.
ABSENT_TTL_SECONDS: Final = 1800.0
_CACHE_MAX_ENTRIES: Final = 20_000
#: forest가 받는 북쪽 끝. PinVi 지도는 더 북쪽까지 움직인다.
FOREST_NORTH: Final = 39.5
#: 숲·산 장소를 이미 찾았을 때 Map이 덧붙일 것(사진, 추천 명단)을 기다리는 시간. 넘으면 forest 값만 보인다.
MAP_EXTRA_SECONDS: Final = 1.0
#: 여행 하나의 번호를 모두 묻는 시간. 번호가 많아 여러 번 나눠 물어도 이 안에 끝낸다.
LOOKUP_SECONDS: Final = 2.0


@dataclass(frozen=True, slots=True)
class Lookup:
    places: Mapping[str, ForestPlace]
    #: forest가 답하지 않아 숲·산 장소인지 알 수 없는 번호.
    unsure: frozenset[str] = frozenset()


NOTHING: Final = Lookup({})


class ForestPlaces:
    def __init__(
        self, client: KorTravelForestClient, *, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self._client = client
        self._clock = clock
        self._cache: OrderedDict[UUID, tuple[float, ForestPlace | None]] = OrderedDict()

    async def lookup(self, feature_ids: Iterable[str]) -> Lookup:
        """저장된 번호 가운데 숲·산 장소를 찾는다. 실패해도 예외를 내지 않는다.

        보관한 지 오래된 값은 다시 묻고, 묻지 못하면 그 값을 그대로 쓴다.
        """
        numbers = {key: number for key in feature_ids if (number := _number(key)) is not None}
        now = self._clock()
        wanted = [
            number for number in set(numbers.values()) if self._cache.get(number, (0.0,))[0] <= now
        ]
        failed = False
        if wanted:
            try:
                async with asyncio.timeout(LOOKUP_SECONDS):
                    answers = await self._client.places_by_id(wanted)
            except (KorTravelForestUnavailable, TimeoutError) as exc:
                failed = True
                code = getattr(exc, "code", "UPSTREAM_TIMEOUT")
                logger.warning("forest_places.lookup_failed", extra={"code": code})
            else:
                for number, place in answers.items():
                    self._remember(number, place, now)
        places, unsure = {}, set()
        for key, number in numbers.items():
            entry = self._cache.get(number)
            if entry is None:
                unsure.add(key)
            elif entry[1] is not None:
                places[key] = entry[1]
        return Lookup(places, frozenset(unsure) if failed else frozenset())

    def _remember(self, number: UUID, place: ForestPlace | None, now: float) -> None:
        ttl = ABSENT_TTL_SECONDS if place is None else FOUND_TTL_SECONDS
        self._cache[number] = (now + ttl, place)
        self._cache.move_to_end(number)
        while len(self._cache) > _CACHE_MAX_ENTRIES:
            self._cache.popitem(last=False)

    async def search(self, query: str, *, limit: int) -> list[dict[str, Any]] | None:
        """이름으로 찾은 숲·산 장소(Map 항목 모양). 읽지 못하면 None."""
        try:
            places = await self._client.search(query, datasets=SEARCH_DATASETS, limit=limit)
        except KorTravelForestUnavailable as exc:
            logger.warning("forest_places.search_failed", extra={"code": exc.code})
            return None
        return [to_summary(place) for place in places]

    async def in_bounds(
        self, *, west: float, south: float, east: float, north: float
    ) -> list[dict[str, Any]]:
        """범위 안의 숲·산 장소(경로와 경계는 뺀다). 읽지 못하면 빈 목록이다."""
        north = min(north, FOREST_NORTH)
        if north <= south:
            return []
        try:
            places, _truncated = await self._client.places_in_bounds(
                west=west, south=south, east=east, north=north, datasets=PLACE_DATASETS
            )
        except KorTravelForestUnavailable as exc:
            logger.warning("forest_places.in_bounds_failed", extra={"code": exc.code})
            return []
        return [to_summary(place) for place in places]

    async def areas_containing(
        self, *, latitude: float, longitude: float
    ) -> list[dict[str, Any]] | None:
        """좌표를 덮는 국립공원과 보호지역(Map `containing-areas` 항목 모양). 읽지 못하면 None."""
        if latitude > FOREST_NORTH:
            return []
        try:
            areas = await self._client.areas_containing(latitude=latitude, longitude=longitude)
        except KorTravelForestUnavailable as exc:
            logger.warning("forest_places.areas_failed", extra={"code": exc.code})
            return None
        return [
            {
                "feature_id": str(area.place_id),
                "name": area.name,
                "area_kind": area.attributes.get("area_kind") or "protected_area",
                "category": area.category,
            }
            for area in areas
        ]


def _number(feature_id: str) -> UUID | None:
    """소문자 표준 표기만 받는다. 다른 표기는 Map에서도 다른 문자열이다."""
    try:
        number = UUID(feature_id)
    except ValueError:
        return None
    return number if str(number) == feature_id else None


# ── Map 모양으로 바꾸기 ───────────────────────────────────────────────────────


def _text(value: object) -> str | None:
    text = value.strip() if isinstance(value, str) else ""
    return text or None


def _visitor_info(place: ForestPlace) -> dict[str, Any] | None:
    """휴양림 표준데이터의 이용 안내. Map `visitor_info`와 같은 값이다."""
    if place.dataset != "krforest_recreation_forests":
        return None
    values = place.attributes
    fee = _text(values.get("entrance_fee"))
    return {
        "source": "krforest_recreation_forest",
        "reference_date": values.get("reference_date"),
        "fee_text": "무료" if fee is not None and fee.replace(" ", "") in _FREE_FEES else fee,
        "facilities": _text(values.get("main_facilities")),
        "capacity": _text(values.get("capacity")),
        "accommodation_available": _STAYS.get(
            (_text(values.get("accommodation_available")) or "").upper()
        ),
    }


def _route(place: ForestPlace) -> dict[str, Any] | None:
    if place.kind != "route":
        return None
    values = place.attributes
    minutes = values.get("duration_minutes") or values.get("ascent_minutes")
    return {
        "route_type": "trekking" if place.dataset == "krforest_dulle_trails" else "hiking_course",
        "route_name": place.name,
        "mountain_name": values.get("mountain_name"),
        "length_m": values.get("length_meters"),
        "duration_minutes": minutes,
        "duration_basis": "source" if minutes else None,
        "difficulty": values.get("difficulty"),
        "shape": values.get("course_shape"),
    }


def to_feature(place: ForestPlace, feature_id: str | None = None) -> dict[str, Any]:
    """forest 장소 → Map 장소 응답 모양. `feature_id`를 주면 물어본 번호를 그대로 둔다."""
    phone, status = _text(place.phone_number), _text(place.operating_status)
    return {
        "feature_id": feature_id or str(place.place_id),
        "kind": place.kind,
        "name": place.name,
        "lon": place.longitude,
        "lat": place.latitude,
        "category": place.category,
        "address": _address(place),
        "marker_icon": mapbox_maki_icon_or_none(place.category) or "park",
        "marker_color": _MARKER_COLORS.get(place.dataset, "P-06"),
        "urls": {"homepage": place.homepage_url} if _text(place.homepage_url) else {},
        "detail": {
            "phones": [phone] if phone else [],
            "facility_info": {"operating_status": status} if status else {},
        },
        "visitor_info": _visitor_info(place),
        "route": _route(place),
        "updated_at": place.changed_at.isoformat(),
        "closed_on": (
            place.retired_at.astimezone(KST).date().isoformat() if place.retired_at else None
        ),
    }


def to_summary(place: ForestPlace) -> dict[str, Any]:
    """목록과 검색에 쓰는 짧은 모양(Map `FeatureSummary`). 주소는 한 줄 글자다."""
    feature = to_feature(place)
    keys = ("feature_id", "kind", "name", "lon", "lat", "category", "marker_icon", "marker_color")
    return {
        **{key: feature[key] for key in keys},
        "address": _text(place.address) or _text(place.region_name),
        "route": feature["route"],
    }


def _address(place: ForestPlace) -> dict[str, Any]:
    address, region = _text(place.address), _text(place.region_name)
    return {"road": address} if address else {"sido_name": region} if region else {}


def overlay(map_feature: Mapping[str, Any], place: ForestPlace, feature_id: str) -> dict[str, Any]:
    """Map 상세에 forest 값을 덮는다.

    이름, 위치, 연락처, 이용 안내는 forest가 정본이다. Map이 다른 자료에서 붙인 것(관광사진, 위키백과 소개, 추천 명단, 자세한 주소)은 forest에
    없으므로 Map 값을 남긴다.
    """
    ours = to_feature(place, feature_id)
    merged = {**map_feature, **{key: value for key, value in ours.items() if value is not None}}
    for key in ("address", "urls", "detail", "visitor_info"):
        theirs, mine = map_feature.get(key), ours[key]
        if isinstance(theirs, Mapping):
            merged[key] = {**theirs, **{k: v for k, v in (mine or {}).items() if v}}
    if isinstance(info := (map_feature.get("detail") or {}).get("facility_info"), Mapping):
        merged["detail"]["facility_info"] = {**info, **ours["detail"]["facility_info"]}
    theirs, mine = map_feature.get("visitor_info"), ours["visitor_info"]
    if mine is not None and isinstance(theirs, Mapping) and theirs.get("source") == mine["source"]:
        # 숙박 "불가"와 빈 값도 원천이 말한 값이다.
        merged["visitor_info"] = {**theirs, **mine}
    elif isinstance(theirs, Mapping):
        merged["visitor_info"] = dict(theirs)
    return merged


def trip_card(place: ForestPlace, feature_id: str) -> dict[str, Any]:
    """여행 항목에 넣을 장소 정보. Map batch의 `trip_card`와 같은 모양이다."""
    feature = to_feature(place, feature_id)
    return FeatureTripCard(
        feature_id=feature_id,
        kind=place.kind,
        name=place.name,
        category=place.category,
        lon=place.longitude,
        lat=place.latitude,
        address=feature["address"],
        marker_icon=feature["marker_icon"],
        marker_color=feature["marker_color"],
        route=feature["route"],
    ).as_snapshot()


async def read_feature(
    client: KorTravelMapClient, forest: ForestPlaces | None, feature_id: str
) -> dict[str, Any] | None:
    """장소 하나의 상세(Map 응답 모양). 숲·산 장소면 forest 값이 앞선다. 없는 장소면 None.

    - 숲·산 장소는 Map이 멈추거나 지웠어도 보인다.
    - forest가 답하지 않으면 Map 값을 그대로 쓴다. Map에도 없으면 "없음"이 아니라 `KorTravelMapUnavailable`이다.
    """
    if forest is None:
        return await client.get_feature(feature_id)
    reading = asyncio.create_task(client.get_feature(feature_id))
    try:
        found = await forest.lookup([feature_id])
        place = found.places.get(feature_id)
        if place is None:
            feature = await reading
            if feature is None and feature_id in found.unsure:
                raise KorTravelMapUnavailable("숲·산 장소인지 확인하지 못했습니다.")
            return feature
        try:
            async with asyncio.timeout(MAP_EXTRA_SECONDS):
                feature = await reading
        except (KorTravelMapError, TimeoutError):
            feature = None
        return overlay(feature, place, feature_id) if feature else to_feature(place, feature_id)
    finally:
        if not reading.done():
            reading.cancel()
        elif not reading.cancelled():
            reading.exception()  # 쓰지 않은 실패를 경고로 남기지 않는다.


# ── Map 결과와 합치기 ─────────────────────────────────────────────────────────


def merge_items(
    map_items: Sequence[dict[str, Any]], forest_items: Sequence[dict[str, Any]]
) -> list[dict[str, Any]]:
    """같은 번호는 forest 것으로 바꾸고 나머지는 뒤에 붙인다. Map의 순서와 거리는 남긴다."""
    ours = {item["feature_id"]: item for item in forest_items}
    merged = [
        {**item, **_filled(ours.pop(item["feature_id"]))}
        if item.get("feature_id") in ours
        else item
        for item in map_items
    ]
    return [*merged, *ours.values()]


def _filled(item: Mapping[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in item.items() if value not in (None, {}, [])}


def merge_areas(
    map_areas: Sequence[dict[str, Any]], forest_areas: Sequence[dict[str, Any]]
) -> list[dict[str, Any]]:
    """장소를 덮는 구역. 같은 구역이 두 번 나오지 않게 번호와 이름을 함께 본다."""
    seen = {area["feature_id"] for area in forest_areas} | {area["name"] for area in forest_areas}
    others = [
        area for area in map_areas if seen.isdisjoint((area.get("feature_id"), area.get("name")))
    ]
    return [*others, *forest_areas]


def merge_search(
    query: str, map_items: Sequence[dict[str, Any]], forest_items: Sequence[dict[str, Any]]
) -> list[dict[str, Any]]:
    """검색 결과를 합친다. Map의 순서는 바꾸지 않고, forest에만 있는 것을 이름이 맞는 정도에 따라 끼워 넣는다.

    이름이 같은 것, 검색어로 시작하는 것, 검색어가 든 것, 나머지 순서다. 같은 정도면 Map 결과가 앞이다.
    """
    merged = merge_items(map_items, forest_items)
    kept, added = merged[: len(map_items)], merged[len(map_items) :]
    word = _key(query)

    def rank(item: Mapping[str, Any]) -> int:
        name = _key(str(item.get("name") or ""))
        return 0 if name == word else 1 if name.startswith(word) else 2 if word in name else 3

    for item in added:
        mine = rank(item)
        at = max((index for index, other in enumerate(kept, 1) if rank(other) <= mine), default=0)
        kept.insert(at, item)
    return kept


def _key(name: str) -> str:
    return "".join(name.split()).casefold()


# ── 의존성 ────────────────────────────────────────────────────────────────────


def get_optional_forest_places(request: Request) -> ForestPlaces | None:
    value = getattr(request.app.state, "forest_places", None)
    return value if isinstance(value, ForestPlaces) else None


OptionalForestPlacesDep = Annotated[ForestPlaces | None, Depends(get_optional_forest_places)]
