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
from collections.abc import Awaitable, Callable, Collection, Iterable, Mapping, Sequence
from dataclasses import dataclass, field, replace
from http import HTTPStatus
from typing import Any, Final, Literal, Protocol
from uuid import UUID

from kortravelcommon.feature.category import mapbox_maki_icon_or_none

from app.clients.kor_travel_forest import (
    MAX_BATCH_IDS,
    ForestPlace,
    KorTravelForestClient,
    KorTravelForestUnavailable,
)
from app.clients.kor_travel_map import (
    FeatureTripCard,
    KorTravelMapClient,
    KorTravelMapError,
    KorTravelMapFeatureNotFound,
    KorTravelMapUnavailable,
)
from app.core.time import KST
from app.schemas.source_place import SourcePlace
from app.services.forest_details import ForestDetails
from app.services.restrooms import asks_for_restrooms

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
#: 추천 "숲"이 보여 주는 자료(산림청).
KRFOREST_DATASETS: Final = PLACE_DATASETS[:3]
ROUTE_DATASETS: Final = ("knps_trails", "krforest_mountain_trails", "krforest_dulle_trails")
AREA_DATASETS: Final = ("knps_protected_areas",)
SEARCH_DATASETS: Final = PLACE_DATASETS + ROUTE_DATASETS + AREA_DATASETS
#: Map에는 없고 forest에만 있는 자료. 검색과 지도의 "숲·산" 단추에서만 보인다. 이 이름을 모르는 옛 forest는 422로 답한다.
SCENERY: Final = "knps_scenic_resources"
VIEWPOINTS: Final = "knps_viewpoints"
GARDENS: Final = "krforest_gardens"
KID_FORESTS: Final = "krforest_kid_forests"
RENOWNED_FORESTS: Final = "krforest_renowned_forests"
BARRIER_FREE_TRAILS: Final = "krforest_barrier_free_trails"
ECOTOUR_PLACES: Final = "krforest_ecotour_places"
PEAKS: Final = "krmount_peaks"
FACILITIES: Final = "krmount_trail_facilities"
NEW_DATASETS: Final = (
    SCENERY,
    VIEWPOINTS,
    GARDENS,
    KID_FORESTS,
    RENOWNED_FORESTS,
    BARRIER_FREE_TRAILS,
    ECOTOUR_PLACES,
    PEAKS,
    FACILITIES,
)
NATIONAL_PARK: Final = "국립공원"
#: 종류 이름. forest 공개 웹과 같다. 이름만으로 무엇인지 알기 어려운 곳이 많아 분류 이름 대신 보인다.
_LABELS: Final = {
    "knps_trails": "국립공원 탐방로",
    "knps_visitor_centers": "탐방안내소",
    "knps_shelters": "대피소",
    "knps_campgrounds": "야영장",
    "knps_geosites": "지질명소",
    SCENERY: "경관자원",
    VIEWPOINTS: "조망점",
    "knps_restrooms": "화장실",
    "krforest_recreation_forests": "자연휴양림",
    "krforest_arboretums": "수목원",
    "krforest_welfare": "산림복지시설",
    GARDENS: "정원",
    KID_FORESTS: "유아숲체험원",
    RENOWNED_FORESTS: "명품숲",
    BARRIER_FREE_TRAILS: "무장애나눔길",
    PEAKS: "봉우리",
    FACILITIES: "숲길 시설",
    ECOTOUR_PLACES: "생태관광지",
}
_FACILITY_LABELS: Final = {
    "TOILET": "화장실",
    "SPRING": "약수터",
    "REST": "쉼터",
    "SIGN": "갈림길",
    "PEAK": "봉우리",
    "PHOTO": "포토존",
}
#: 문을 닫았는지 알 수 없어 보이지 않는 숲길 시설.
_HIDDEN_FACILITIES: Final = frozenset({"FOOD", "STORE"})
#: 새 자료를 모르는 forest에 다시 물어보기까지의 시간.
_NEW_DATASETS_RETRY_SECONDS: Final = 600.0
#: 화장실을 찾을 때만 묻는 자료.
RESTROOM_DATASET: Final = "knps_restrooms"

#: 표식 색. Map이 쓰던 값 그대로다. 적지 않은 자료는 국립공원 색이다.
_MARKER_COLORS: Final = {
    "krforest_recreation_forests": "P-05",
    "krforest_arboretums": "P-05",
    "krforest_welfare": "P-05",
    GARDENS: "P-05",
    KID_FORESTS: "P-05",
    RENOWNED_FORESTS: "P-05",
    "knps_restrooms": "P-13",
    "transport_ferry_ports": "P-10",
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
#: 상세 하나가 동시에 읽는 같은 곳의 자료 수. 전용 자리(`SAME_PLACES_MAX_CONCURRENT_REQUESTS`)를 혼자 다 쓰지 않는다.
SAME_PLACES_AT_ONCE: Final = 2
#: 여행 하나의 번호를 모두 묻는 시간. 번호가 많아 여러 번 나눠 물어도 이 안에 끝낸다.
LOOKUP_SECONDS: Final = 2.0


@dataclass(frozen=True, slots=True)
class Lookup:
    places: Mapping[str, SourcePlace]
    #: 원천이 답하지 않아 그 원천의 장소인지 알 수 없는 번호. 종료된 기록을 찾았지만 같은 곳의 남은 기록을 읽지 못한 번호도 든다.
    unsure: frozenset[str] = frozenset()


NOTHING: Final = Lookup({})


class PlaceLookup(Protocol):
    async def lookup(
        self, feature_ids: Iterable[str], saved: Mapping[str, UUID | None] | None = None
    ) -> Lookup: ...


@dataclass(frozen=True, slots=True)
class Found:
    """범위 안의 장소(Map 항목 모양)."""

    items: list[dict[str, Any]] = field(default_factory=list)
    #: 원천이 상한까지만 줬다. 더 있다.
    truncated: bool = False
    #: 답하지 않은 원천이 있다. 답한 원천의 장소만 들었다.
    missed: bool = False


class ForestPlaces:
    def __init__(
        self, client: KorTravelForestClient, *, clock: Callable[[], float] = time.monotonic
    ) -> None:
        self._client = client
        self._clock = clock
        self._cache: OrderedDict[UUID, tuple[float, ForestPlace | None]] = OrderedDict()
        #: forest가 새 자료의 이름을 모르는 동안.
        self._old_until = 0.0

    @property
    def client(self) -> KorTravelForestClient:
        return self._client

    async def lookup(
        self, feature_ids: Iterable[str], saved: Mapping[str, UUID | None] | None = None
    ) -> Lookup:
        """저장된 번호 가운데 숲·산 장소를 찾는다. 실패해도 예외를 내지 않는다.

        `saved`는 옛 글자 번호(`f_…`)와 함께 저장해 둔 UUID다. forest는 UUID만 안다.
        보관한 지 오래된 값은 다시 묻고, 묻지 못하면 그 값을 그대로 쓴다. 답은 묶음마다 바로 기억해, 번호가 많은 여행도 다시 열 때는
        남은 것만 묻는다. 원천에서 빠진 옛 기록은 같은 곳의 남은 기록으로 바꿔 준다. 그 기록을 읽지 못하면 옛 기록을 주고 `unsure`에도
        적는다. 종료됐다고 단정하지 않는다.
        """
        saved = saved or {}
        numbers = {
            key: number for key in feature_ids if (number := place_number(key) or saved.get(key))
        }
        asked = set(numbers.values())
        failed = False
        try:
            async with asyncio.timeout(LOOKUP_SECONDS):
                await self._ask(asked)
                await self._ask({left for number in asked if (left := self._left_as(number))})
        except (KorTravelForestUnavailable, TimeoutError) as exc:
            failed = True
            code = getattr(exc, "code", "UPSTREAM_TIMEOUT")
            logger.warning("forest_places.lookup_failed", extra={"code": code})
        places, unsure = {}, set()
        for key, number in numbers.items():
            entry = self._cache.get(number)
            if entry is None:
                unsure.add(key)
            elif entry[1] is not None:
                kept = self._cache.get(self._left_as(number) or number)
                if kept is None:
                    unsure.add(key)
                shown = kept[1] if kept else None
                places[key] = shown if shown and shown.retired_at is None else entry[1]
        return Lookup(places, frozenset(unsure) if failed else frozenset())

    async def _ask(self, numbers: Iterable[UUID]) -> None:
        now = self._clock()
        wanted = [number for number in numbers if self._cache.get(number, (0.0,))[0] <= now]
        for at in range(0, len(wanted), MAX_BATCH_IDS):
            part = await self._client.places_by_id(wanted[at : at + MAX_BATCH_IDS])
            for number, place in part.items():
                self._remember(number, place, now)

    def _left_as(self, number: UUID) -> UUID | None:
        """원천에서 빠진 옛 기록이면, 같은 곳의 남은 기록의 번호."""
        place = self._cache.get(number, (0.0, None))[1]
        return _shown_number(place) if place and place.retired_at else None

    def _remember(self, number: UUID, place: ForestPlace | None, now: float) -> None:
        ttl = ABSENT_TTL_SECONDS if place is None else FOUND_TTL_SECONDS
        self._cache[number] = (now + ttl, place)
        self._cache.move_to_end(number)
        while len(self._cache) > _CACHE_MAX_ENTRIES:
            self._cache.popitem(last=False)

    async def search(self, query: str, *, limit: int) -> list[dict[str, Any]] | None:
        """이름으로 찾은 숲·산 장소(Map 항목 모양). 읽지 못하면 None."""
        datasets = [
            name
            for name in (*SEARCH_DATASETS, *NEW_DATASETS)
            if name != RESTROOM_DATASET or asks_for_restrooms(query)
        ]
        try:
            places = await self._asking_known(
                datasets,
                lambda names: self._client.search(query, datasets=names, limit=limit),
            )
        except KorTravelForestUnavailable as exc:
            logger.warning("forest_places.search_failed", extra={"code": exc.code})
            return None
        return [to_summary(place) for place in places or () if _shown(place)]

    async def _asking_known[T](
        self, datasets: Sequence[str], ask: Callable[[Sequence[str]], Awaitable[T]]
    ) -> T | None:
        """새 자료의 이름을 모르는 옛 forest면 아는 것만 다시 묻는다. 아는 것이 없으면 None.

        422에는 다른 까닭도 있다. 아는 이름만으로 답을 받았을 때만 옛 forest로 기억한다.
        """
        old = [name for name in datasets if name not in NEW_DATASETS]
        if len(old) == len(datasets):
            return await ask(datasets)
        if self._clock() < self._old_until:
            return await ask(old) if old else None
        try:
            return await ask(datasets)
        except KorTravelForestUnavailable as exc:
            if exc.status != HTTPStatus.UNPROCESSABLE_ENTITY:
                raise
        if not old:
            return None
        answer = await ask(old)
        self._old_until = self._clock() + _NEW_DATASETS_RETRY_SECONDS
        return answer

    async def in_bounds(
        self,
        box: tuple[float, float, float, float],
        *,
        datasets: Sequence[str] = PLACE_DATASETS,
        listed: bool = False,
        lane: Literal["places", "groups"] = "places",
    ) -> Found | None:
        """범위(서, 남, 동, 북) 안의 숲·산 장소. 경로와 경계는 `datasets`에 적을 때만 나온다. 읽지 못하면 None."""
        west, south, east, north = box
        north = min(north, FOREST_NORTH)
        # 지도를 나라 밖으로 옮기면 서쪽과 동쪽이 같은 값으로 잘려 온다.
        if north <= south or east <= west:
            return Found()
        try:
            answer = await self._asking_known(
                datasets,
                lambda names: self._client.places_in_bounds(
                    west=west,
                    south=south,
                    east=east,
                    north=north,
                    datasets=names,
                    listed=listed,
                    lane=lane,
                ),
            )
        except KorTravelForestUnavailable as exc:
            logger.warning("forest_places.in_bounds_failed", extra={"code": exc.code})
            return None
        places, truncated = answer or ([], False)
        return Found([to_summary(place) for place in places if _shown(place)], truncated)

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


def place_number(feature_id: str) -> UUID | None:
    """소문자 표준 표기만 받는다. 다른 표기는 Map에서도 다른 문자열이다."""
    try:
        number = UUID(feature_id)
    except ValueError:
        return None
    return number if str(number) == feature_id else None


# ── Map 모양으로 바꾸기 ───────────────────────────────────────────────────────


def _people(value: object) -> str | None:
    """원천은 수만 준다."""
    text = _text(value)
    return f"{int(text):,}명" if text and text.isdecimal() else text


def _text(value: object) -> str | None:
    text = value.strip() if isinstance(value, str) else ""
    return text or None


def _curations(place: SourcePlace) -> list[dict[str, Any]]:
    """든 추천 명단(Map `curations` 모양)."""
    return [
        {
            "status": "included",
            "collection_key": item.key,
            "title": item.title,
            "provider": item.provider,
            "source_name": item.source_name,
            "source_url": item.source_url,
            "theme_name": item.title,
            "edition_key": "",  # 연도가 제목에 있다. 화면은 둘을 이어 보인다.
        }
        for item in place.lists
    ]


def _photos(place: SourcePlace) -> dict[str, Any]:
    """관광사진(Map `visitor_info.images` 모양). 이용 조건을 아는 것만 싣는다."""
    images = [
        {
            "url": photo.url,
            "caption": photo.title,
            "license": {
                "kogl_type": 1,
                "derivatives_allowed": True,
                "commercial_allowed": True,
                "attribution": photo.attribution,
            },
        }
        for photo in place.photos
        if photo.license == "공공누리 제1유형"
    ]
    return {"images": images} if images else {}


def _visitor_info(place: SourcePlace) -> dict[str, Any] | None:
    """휴양림 표준데이터의 이용 안내와 관광사진. Map `visitor_info`와 같은 값이다."""
    photos = _photos(place)
    if place.dataset != "krforest_recreation_forests":
        return {"source": "tourapi_photo_gallery", **photos} if photos else None
    values = place.attributes
    fee = _text(values.get("entrance_fee"))
    return {
        "source": "krforest_recreation_forest",
        "reference_date": values.get("reference_date"),
        "fee_text": "무료" if fee is not None and fee.replace(" ", "") in _FREE_FEES else fee,
        "facilities": _text(values.get("main_facilities")),
        "capacity": _people(values.get("capacity")),
        "accommodation_available": _STAYS.get(
            (_text(values.get("accommodation_available")) or "").upper()
        ),
        **photos,
    }


def _route(place: SourcePlace) -> dict[str, Any] | None:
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


def to_feature(place: SourcePlace, feature_id: str | None = None) -> dict[str, Any]:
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
        "curations": _curations(place),
        "transport_ref": place.transport_ref,
        "updated_at": place.changed_at.isoformat() if place.changed_at else None,
        "closed_on": (
            place.retired_at.astimezone(KST).date().isoformat() if place.retired_at else None
        ),
    }


#: 짧은 모양에 싣는 같은 곳의 다른 번호(Map의 다른 자료, 대표가 대신하는 수목원 자료). 합칠 때만 쓰고 응답에는 나가지 않는다.
TWINS: Final = "same_place_ids"
#: 다른 자료에 적힌 이름. 검색 순위에만 쓰고 응답에는 나가지 않는다.
OTHER_NAMES: Final = "other_names"
_INNER: Final = frozenset({TWINS, OTHER_NAMES})


def _shown_number(place: SourcePlace) -> UUID | None:
    """이 기록 대신 지도와 검색에 나오는 대표의 번호."""
    shown = place.attributes.get("duplicate_of")
    shown = shown.get("place_id") if isinstance(shown, Mapping) else None
    return place_number(shown) if isinstance(shown, str) else None


def same_numbers(place: SourcePlace, feature_id: str) -> list[str]:
    """저장된 번호 `feature_id`와 같은 곳을 가리키는 다른 번호.

    두 자료에 함께 있거나 옛 기록이 남은 휴양림은 지도와 검색에 대표 하나만 나온다.
    """
    shown = _shown_number(place)
    numbers = [place.place_id, *([shown] if shown else []), *place.map_place_ids]
    return [key for key in dict.fromkeys(map(str, numbers)) if key != feature_id]


def _shown(place: SourcePlace) -> bool:
    return (
        place.dataset != FACILITIES
        or place.attributes.get("place_type_code") not in _HIDDEN_FACILITIES
    )


def kind_label(place: SourcePlace) -> str | None:
    """장소의 종류 이름. 없으면 분류 이름을 쓴다."""
    if place.dataset == "knps_protected_areas":
        return NATIONAL_PARK if place.attributes.get("area_kind") == "national_park" else None
    label = _LABELS.get(place.dataset)
    if place.dataset == FACILITIES:
        return _FACILITY_LABELS.get(str(place.attributes.get("place_type_code")), label)
    return label


def _other_names(place: SourcePlace) -> list[str]:
    listed = place.attributes.get("also_listed")
    rows = listed if isinstance(listed, list) else []
    return [name for row in rows if isinstance(row, Mapping) and (name := _text(row.get("name")))]


def to_summary(place: SourcePlace) -> dict[str, Any]:
    """목록과 검색에 쓰는 짧은 모양(Map `FeatureSummary`). 주소는 한 줄 글자다."""
    feature = to_feature(place)
    keys = ("feature_id", "kind", "name", "lon", "lat", "category", "marker_icon", "marker_color")
    return {
        **{key: feature[key] for key in keys},
        "address": _text(place.address) or _text(place.region_name),
        "category_label": kind_label(place),
        "route": feature["route"],
        "curations": feature["curations"],
        TWINS: [str(number) for number in place.map_place_ids],
        OTHER_NAMES: _other_names(place),
    }


def _address(place: SourcePlace) -> dict[str, Any]:
    address, region = _text(place.address), _text(place.region_name)
    return {"road": address} if address else {"sido_name": region} if region else {}


def overlay(map_feature: Mapping[str, Any], place: SourcePlace, feature_id: str) -> dict[str, Any]:
    """Map 상세에 forest 값을 덮는다.

    이름, 위치, 연락처, 이용 안내는 forest가 정본이다. Map이 다른 자료에서 붙인 것(위키백과 소개, 자세한 주소)은 forest에 없으므로 Map 값을
    남긴다. 추천 명단은 둘을 합친다.
    """
    ours = to_feature(place, feature_id)
    merged = {**map_feature, **{key: value for key, value in ours.items() if value is not None}}
    for key in ("address", "urls", "detail", "visitor_info"):
        theirs, mine = map_feature.get(key), ours[key]
        if isinstance(theirs, Mapping):
            merged[key] = {**theirs, **{k: v for k, v in (mine or {}).items() if v}}
    lists = [item for item in map_feature.get("curations") or [] if isinstance(item, Mapping)]
    known = {item.get("collection_key") for item in lists if item.get("status") == "included"}
    merged["curations"] = [
        *lists,
        *(item for item in ours["curations"] if item["collection_key"] not in known),
    ]
    if isinstance(info := (map_feature.get("detail") or {}).get("facility_info"), Mapping):
        merged["detail"]["facility_info"] = {**info, **ours["detail"]["facility_info"]}
    theirs, mine = map_feature.get("visitor_info"), ours["visitor_info"]
    if mine is not None and isinstance(theirs, Mapping) and theirs.get("source") == mine["source"]:
        # 숙박 "불가"와 빈 값도 원천이 말한 값이다.
        merged["visitor_info"] = {**theirs, **mine}
    elif (
        mine is not None
        and isinstance(theirs, Mapping)
        and theirs.get("source") == "tourapi_photo_gallery"
    ):
        # Map이 사진만 갖고 있으면 forest의 이용 안내에 그 사진을 붙인다.
        merged["visitor_info"] = {"images": theirs.get("images"), **mine}
    elif isinstance(theirs, Mapping):
        merged["visitor_info"] = dict(theirs)
    return merged


def trip_card(place: SourcePlace, feature_id: str) -> dict[str, Any]:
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


@dataclass(frozen=True, slots=True)
class SamePlaces:
    """같은 곳을 가리키는 Map의 다른 자료."""

    features: list[dict[str, Any]] = field(default_factory=list)
    #: 제때 읽지 못한 것이 있다. Map이 "없음"이라고 답한 것은 세지 않는다.
    missed: bool = False
    #: 상세를 연 장소가 숲·산이나 항구일 때 그 원천의 값.
    place: SourcePlace | None = None
    #: 다른 기관의 자료가 숲·산 장소에 대해 알려 주는 것(forest 모양).
    supplements: list[dict[str, Any]] = field(default_factory=list)
    supplements_missed: bool = False


async def _within[T](task: asyncio.Task[T], seconds: float) -> T | None:
    async with asyncio.timeout(seconds):
        return await task


async def _same_places(
    client: KorTravelMapClient, place: SourcePlace, opened: Collection[str]
) -> SamePlaces:
    """정한 시간 안에 온 것만 준다. forest가 준 순서를 지킨다. `opened`는 지금 연 번호라 다른 자료가 아니다."""
    numbers = [number for number in place.map_place_ids if str(number) not in opened]
    if not numbers:
        return SamePlaces()
    slots = asyncio.Semaphore(SAME_PLACES_AT_ONCE)

    async def read(number: UUID) -> dict[str, Any] | None:
        async with slots:
            return await client.get_feature(str(number), circuit="same_places")

    tasks = [asyncio.create_task(read(number)) for number in numbers]
    try:
        await asyncio.wait(tasks, timeout=MAP_EXTRA_SECONDS)
        found, missed = [], False
        for task in tasks:
            if not task.done():
                missed = True
            elif isinstance(exc := task.exception(), KorTravelMapError):
                missed = missed or not isinstance(exc, KorTravelMapFeatureNotFound)
            elif feature := task.result():
                found.append(feature)
        return SamePlaces(found, missed)
    finally:
        for task in tasks:
            task.cancel()


async def _supplements(
    details: ForestDetails | None, place: SourcePlace
) -> tuple[list[dict[str, Any]], bool]:
    """(장소에 붙은 자료, 제때 읽지 못했는지)."""
    if details is None or not isinstance(place, ForestPlace):
        return [], False
    try:
        async with asyncio.timeout(MAP_EXTRA_SECONDS):
            return (await details.get(place.place_id)).supplements, False
    except KorTravelForestUnavailable, TimeoutError:
        return [], True


async def read_feature(
    client: KorTravelMapClient,
    forest: PlaceLookup | None,
    feature_id: str,
    number: UUID | None = None,
) -> dict[str, Any] | None:
    """장소 하나의 상세(Map 응답 모양). 숲·산 장소면 forest 값이 앞선다. 없는 장소면 None.

    `number`는 옛 글자 번호와 함께 저장해 둔 UUID다.
    """
    feature, _same = await read_feature_with_same_places(
        client, forest, feature_id, number, same=False
    )
    return feature


async def read_feature_with_same_places(
    client: KorTravelMapClient,
    forest: PlaceLookup | None,
    feature_id: str,
    number: UUID | None = None,
    *,
    same: bool = True,
    details: ForestDetails | None = None,
) -> tuple[dict[str, Any] | None, SamePlaces]:
    """`read_feature`에 같은 곳의 다른 자료와 장소에 붙은 자료를 더한다(숲·산 장소일 때만).

    - 숲·산 장소는 Map이 멈추거나 지웠어도 보인다.
    - forest가 답하지 않으면 Map 값을 그대로 쓴다. Map에도 없으면 "없음"이 아니라 `KorTravelMapUnavailable`이다.
    """
    if forest is None:
        return await client.get_feature(feature_id), SamePlaces()
    reading = asyncio.create_task(client.get_feature(feature_id))
    try:
        found = await forest.lookup([feature_id], {feature_id: number})
        place = found.places.get(feature_id)
        if place is None:
            feature = await reading
            if feature is None and feature_id in found.unsure:
                raise KorTravelMapUnavailable("다른 원천의 장소인지 확인하지 못했습니다.")
            return feature, SamePlaces()
        opened = {feature_id, str(number)}
        others = asyncio.create_task(_same_places(client, place, opened)) if same else None
        attached = asyncio.create_task(_supplements(details, place))
        try:
            try:
                feature = await _within(reading, MAP_EXTRA_SECONDS)
            except KorTravelMapError, TimeoutError:
                feature = None
            merged = (
                overlay(feature, place, feature_id) if feature else to_feature(place, feature_id)
            )
            if feature_id in found.unsure:
                merged["closed_on"] = None
            rows, missed = await attached
            found_same = await others if others else SamePlaces()
            return merged, replace(
                found_same, place=place, supplements=rows, supplements_missed=missed
            )
        finally:
            attached.cancel()
            if others:
                others.cancel()
    finally:
        if not reading.done():
            reading.cancel()
        elif not reading.cancelled():
            reading.exception()  # 쓰지 않은 실패를 경고로 남기지 않는다.


# ── Map 결과와 합치기 ─────────────────────────────────────────────────────────


def merge_items(
    map_items: Sequence[dict[str, Any]], forest_items: Sequence[dict[str, Any]]
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """(Map의 순서를 지킨 목록, forest에만 있는 것).

    숲·산 장소가 있으면 같은 번호와 같은 곳의 Map 장소를 그것 하나로 바꾼다. 자리는 그 가운데 가장 앞이다. 목록이 잘려도 둘 다 사라지지 않는다.
    """
    ours = {item["feature_id"]: item for item in forest_items}
    owner = {key: number for number, item in ours.items() for key in item.get(TWINS, ())}
    owner.update({number: number for number in ours})
    theirs = {item.get("feature_id"): item for item in map_items}
    kept, placed = [], set()
    for item in map_items:
        number = owner.get(item.get("feature_id", ""))
        if number is None:
            kept.append(item)
        elif number not in placed:
            placed.add(number)
            kept.append({**theirs.get(number, {}), **_filled(ours[number])})
    added = [
        {key: value for key, value in item.items() if key not in _INNER}
        for number, item in ours.items()
        if number not in placed
    ]
    return kept, added


def _filled(item: Mapping[str, Any]) -> dict[str, Any]:
    return {
        key: value
        for key, value in item.items()
        if key not in _INNER and value not in (None, {}, [])
    }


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

    이름이 같은 것, 검색어로 시작하는 것, 검색어가 든 것, 나머지 순서다. 같은 정도면 Map 결과가 앞이다. 다른 자료에 적힌 이름이
    맞아도 이름이 맞은 것으로 친다.
    """
    kept, added = merge_items(map_items, forest_items)
    word = name_key(query)
    others = {item["feature_id"]: item.get(OTHER_NAMES, ()) for item in forest_items}

    def match(name: str) -> int:
        name = name_key(name)
        return 0 if name == word else 1 if name.startswith(word) else 2 if word in name else 3

    def rank(item: Mapping[str, Any]) -> int:
        names = [str(item.get("name") or ""), *others.get(item.get("feature_id", ""), ())]
        return min(map(match, names))

    for item in added:
        mine = rank(item)
        at = max((index for index, other in enumerate(kept, 1) if rank(other) <= mine), default=0)
        kept.insert(at, item)
    return kept


def name_key(name: str) -> str:
    return "".join(name.split()).casefold()
