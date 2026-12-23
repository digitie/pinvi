"""추천 여행을 가져올 때 forest에 있는 숲·산 항목을 더한다(ADR-088).

한 추천 명단이 두 곳에 나뉘어 있다. 숲·산 장소는 forest에, 나머지는 Map에 있고 명단 번호, 항목 번호, 순서가 같다. Map에 있는 항목은 Map 값을 쓰고
Map에 없는 것만 forest에서 더한다. 번호가 같으므로 항목이 Map에서 forest로 옮겨 가도 여행의 같은 장소로 남는다.

**빠뜨리지 않는다.** forest가 답하지 않으면 가져오기를 멈춘다. 더하지 않고 넘어가면 숲·산이 빠진 추천 여행이 되고, 이미 있던 장소도 지워진다.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Annotated, Final
from uuid import UUID

from fastapi import Depends, Request
from pydantic import BaseModel

from app.clients.kor_travel_forest import ForestListedPlace, KorTravelForestClient
from app.clients.kor_travel_map_curation import (
    CurationCollectionSnapshotSet,
    CurationItemDetailSnapshot,
    CurationSnapshotFeature,
    CurationSnapshotItem,
)
from app.services.forest_places import ForestPlaces, to_feature

#: Map이 가져온 명단의 항목에 쓰는 관계. 숲·산 항목도 Map에서 이 값이었다.
_RELATION: Final = "nearby_option"


@dataclass(frozen=True, slots=True)
class ForestItems:
    """forest 명단의 항목. `items_hash`가 None이면 이 명단에 숲·산 장소가 없거나 forest를 쓰지 않는다."""

    items_hash: str | None = None
    items: tuple[ForestListedPlace, ...] = ()
    summary: str = ""

    def missing_from(
        self, snapshot: CurationCollectionSnapshotSet
    ) -> tuple[CurationItemDetailSnapshot, ...]:
        """Map 스냅샷에 없는 항목을 Map 항목 모양으로."""
        known = {item.curation_item_id for item in snapshot.items}
        places = {item.feature.feature_id for item in snapshot.items}
        return tuple(
            _to_item(item, snapshot, self.summary)
            for item in self.items
            if item.item_id not in known and item.place.place_id not in places
        )


NO_FOREST_ITEMS: Final = ForestItems()


async def read_forest_items(
    client: KorTravelForestClient | None, collection_id: UUID
) -> ForestItems:
    """forest 명단을 읽는다. 은퇴한 장소는 Map 명단에서처럼 뺀다. 읽지 못하면 `KorTravelForestUnavailable`."""
    found = await client.place_list(collection_id) if client is not None else None
    if found is None:
        return NO_FOREST_ITEMS
    items = tuple(item for item in found.items if item.place.retired_at is None)
    return ForestItems(
        _digest([found.item_summary, *map(_values, items)]), items, found.item_summary
    )


def _to_item(
    listed: ForestListedPlace, snapshot: CurationCollectionSnapshotSet, summary: str
) -> CurationItemDetailSnapshot:
    place = listed.place
    feature = to_feature(place)
    return CurationItemDetailSnapshot(
        curation_item_id=listed.item_id,
        collection_id=snapshot.collection_id,
        row_revision=str(place.revision),
        etag=f"sha256:{_digest([summary, _values(listed)])}",
        updated_at=place.changed_at,
        collection=snapshot.collection,
        item=CurationSnapshotItem(
            feature_id=place.place_id,
            relation=_RELATION,
            sort_order=listed.position,
            title=listed.name,
            summary=summary,
        ),
        feature=CurationSnapshotFeature(
            feature_id=place.place_id,
            name=place.name,
            category=place.category,
            kind=place.kind,
            lon=place.longitude,
            lat=place.latitude,
            address=feature["address"],
            detail=feature["detail"],
            source_record_key=None,
        ),
    )


def _values(value: BaseModel) -> object:
    return value.model_dump(mode="json")


def _digest(values: Sequence[object]) -> str:
    encoded = json.dumps(values, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def get_optional_forest_client(request: Request) -> KorTravelForestClient | None:
    """forest를 설정하지 않았으면 None이고 Map 명단만 쓴다."""
    places = getattr(request.app.state, "forest_places", None)
    return places.client if isinstance(places, ForestPlaces) else None


OptionalForestClientDep = Annotated[
    KorTravelForestClient | None, Depends(get_optional_forest_client)
]
