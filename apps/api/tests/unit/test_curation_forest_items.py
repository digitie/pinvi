"""추천 여행 가져오기가 읽는 forest 추천 명단 — client와 Map에 없는 항목 고르기."""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any
from uuid import UUID

import httpx
import pytest

from app.clients.kor_travel_forest import (
    ForestListedPlace,
    ForestPlaceList,
    KorTravelForestClient,
    KorTravelForestUnavailable,
)
from app.services.curation_forest_items import NO_FOREST_ITEMS, read_forest_items
from tests.integration.test_admin_kor_travel_map_curation_collection_import import (
    COLLECTION_ID,
    ETAG_1,
    _snapshot,
)
from tests.openapi_subset import json_types, schema_errors
from tests.unit.test_forest_places import _client, _raw

pytestmark = pytest.mark.asyncio
SPEC = json.loads(
    (Path(__file__).parents[1] / "contract" / "kor-travel-forest-openapi.json").read_text("utf-8")
)
#: `_snapshot`의 1번 항목과 같은 번호, 그리고 Map에 없는 번호.
IN_MAP = "20000000-0000-0000-0000-000000000001"
ONLY_FOREST = "20000000-0000-0000-0000-000000000050"
PLACE = "01a161cc-0000-7000-8000-000000000050"


def listed(item_id: str = ONLY_FOREST, position: int = 5, **place: Any) -> dict[str, Any]:
    return {
        "item_id": item_id,
        "position": position,
        "name": "명단의 이름",
        "place": _raw(place.pop("place_id", PLACE), **place),
    }


def place_list(*items: dict[str, Any]) -> dict[str, Any]:
    return {
        "list_id": str(COLLECTION_ID),
        "key": "korean-tourism-100:2025-2026",
        "title": "한국관광 100선",
        "provider": "korea-tourism-organization",
        "source_name": "한국관광공사",
        "source_url": "https://example.test/",
        "item_summary": "공식 선정지",
        "items": list(items),
    }


def client(answer: Any, status: int = 200) -> KorTravelForestClient:
    return _client(lambda _request: httpx.Response(status, json=answer))


async def test_only_items_missing_from_map_are_added_with_their_map_number() -> None:
    read = await read_forest_items(
        client(place_list(listed(IN_MAP), listed(position=40))), COLLECTION_ID
    )
    (item,) = read.missing_from(_snapshot(revision=1, etag=ETAG_1, item_numbers=(1, 2)))
    assert (item.curation_item_id, item.item.sort_order, item.item.summary) == (
        UUID(ONLY_FOREST),
        40,
        "공식 선정지",
    )
    assert (item.feature.feature_id, item.feature.name) == (UUID(PLACE), "산음자연휴양림")
    assert item.feature.address == {"road": "경기도 양평군 단월면 고북길 347"}
    assert (item.row_revision, item.collection_id) == ("3", COLLECTION_ID)


async def test_a_place_map_already_lists_is_not_added_under_another_number() -> None:
    same = listed(place_id="30000000-0000-0000-0000-000000000001")
    read = await read_forest_items(client(place_list(same)), COLLECTION_ID)
    assert read.missing_from(_snapshot(revision=1, etag=ETAG_1, item_numbers=(1,))) == ()


async def test_retired_places_are_left_out_and_change_the_hash() -> None:
    before = await read_forest_items(client(place_list(listed())), COLLECTION_ID)
    gone = listed(retired_at="2026-12-24T00:00:00Z")
    after = await read_forest_items(client(place_list(gone)), COLLECTION_ID)
    assert after.items == () and None not in (before.items_hash, after.items_hash)
    assert before.items_hash != after.items_hash


async def test_changed_place_changes_the_item_proof() -> None:
    snapshot = _snapshot(revision=1, etag=ETAG_1, item_numbers=(1,))
    etags = set()
    for name in ("산음자연휴양림", "국립산음자연휴양림"):
        read = await read_forest_items(client(place_list(listed(name=name))), COLLECTION_ID)
        etags.add(read.missing_from(snapshot)[0].etag)
    assert len(etags) == 2


async def test_unknown_list_adds_nothing_but_a_closed_door_is_a_failure() -> None:
    """둘 다 404다. `code`가 없으면 조회가 꺼졌거나 토큰이 틀린 것이라 "없다"로 읽으면 안 된다."""
    unknown = client({"code": "PLACE_LIST_NOT_FOUND"}, 404)
    assert await read_forest_items(unknown, COLLECTION_ID) == NO_FOREST_ITEMS
    for status, body in ((404, {"detail": "Not Found"}), (503, {"code": "PLACE_LISTS_NOT_LOADED"})):
        with pytest.raises(KorTravelForestUnavailable):
            await read_forest_items(client(body, status), COLLECTION_ID)
    assert await read_forest_items(None, COLLECTION_ID) == NO_FOREST_ITEMS


async def test_a_refused_list_does_not_stop_place_lookups() -> None:
    def answer(request: httpx.Request) -> httpx.Response:
        if "/lists/" in request.url.path:
            return httpx.Response(404, json={"detail": "Not Found"})
        return httpx.Response(200, json={"items": [{"requested_id": PLACE, "place": _raw(PLACE)}]})

    handler: Callable[[httpx.Request], httpx.Response] = answer
    forest = _client(handler)
    with pytest.raises(KorTravelForestUnavailable):
        await forest.place_list(COLLECTION_ID)
    assert (await forest.places_by_id([UUID(PLACE)]))[UUID(PLACE)] is not None


async def test_the_list_is_in_the_forest_contract() -> None:
    schemas = SPEC["components"]["schemas"]
    for name, model in (
        ("ExportPlaceListDetail", ForestPlaceList),
        ("ExportListedPlace", ForestListedPlace),
    ):
        for field in model.model_fields:
            assert field in schemas[name]["required"], field
            assert "null" not in json_types(SPEC, schemas[name]["properties"][field]), field
    answer = place_list(listed())
    assert schema_errors(SPEC, schemas["ExportPlaceListDetail"], answer, "$") == []
    path = SPEC["paths"]["/v1/service/exports/places/lists/{list_id}"]["get"]
    assert {"200", "404", "503"} <= set(path["responses"])
