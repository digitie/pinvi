"""kor-travel-map HTTP client 계약 테스트 (httpx.MockTransport)."""

from __future__ import annotations

from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
import pytest
from pydantic import ValidationError

from app.clients.kor_travel_map import (
    FeatureTripCard,
    FoundFeatureBatchItem,
    KorTravelMapBadRequest,
    KorTravelMapClient,
    KorTravelMapContractError,
    KorTravelMapError,
    KorTravelMapRateLimited,
    KorTravelMapUnavailable,
    MissingFeatureBatchItem,
    RetiredFeatureBatchItem,
    SuppressedFeatureBatchItem,
    UnchangedFeatureBatchItem,
)
from app.core.config import Settings

# in-bounds는 선택자(`match`)를 늘 보낸다 — 200 응답은 그 echo를 싣는다(Map ADR-134).
_ECHO_META: dict[str, object] = {"feature_match": {"match": ["place"], "exclude": []}}

Handler = Callable[[httpx.Request], httpx.Response]


def _client(handler: Handler, **kwargs: object) -> KorTravelMapClient:
    http = httpx.AsyncClient(
        base_url="http://kor_travel_map.test",
        transport=httpx.MockTransport(handler),
    )
    params: dict[str, object] = {"max_attempts": 2, "backoff_base_seconds": 0.0}
    params.update(kwargs)
    return KorTravelMapClient(http, **params)  # type: ignore[arg-type]


def _trip_card(feature_id: str, *, lon: float | None = 126.977) -> dict[str, Any]:
    return {
        "feature_id": feature_id,
        "kind": "place",
        "name": f"{feature_id} 이름",
        "category": "attraction",
        "lon": lon,
        "lat": 37.579,
        "address": {"road_address": "서울특별시 종로구"},
        "marker_icon": "monument",
        "marker_color": "P-01",
    }


def _weather_metric() -> dict[str, Any]:
    return {
        "forecast_style": "short",
        "metric_key": "TMP",
        "metric_name": "기온",
        "timeline_bucket": "forecast",
        "value_number": 24.5,
        "value_text": None,
        "unit": "℃",
        "severity": None,
        "issued_at": "2026-07-30T00:00:00Z",
        "valid_at": "2026-07-30T03:00:00Z",
        "valid_from": "2026-07-30T03:00:00Z",
        "valid_until": "2026-07-30T04:00:00Z",
        "observed_at": None,
        "effective_at": "2026-07-30T03:00:00Z",
        "provider": "python-kma-api",
        "weather_domain": "forecast",
    }


def test_feature_trip_card_snapshot_uses_trip_map_coordinate_shape() -> None:
    snapshot = FeatureTripCard(
        feature_id="f_1",
        kind="place",
        name="장소",
        category="attraction",
        lon=126.977,
        lat=37.579,
        address={"road": "서울"},
        marker_icon="monument",
        marker_color="P-01",
    ).as_snapshot()

    assert snapshot["coord"] == {"lon": 126.977, "lat": 37.579}
    assert "lon" not in snapshot
    assert "lat" not in snapshot


@pytest.mark.parametrize("batch_chunk_size", [0, 201])
def test_client_rejects_batch_chunk_size_outside_producer_cap(
    batch_chunk_size: int,
) -> None:
    with pytest.raises(ValueError, match=r"1\.\.200"):
        _client(lambda request: httpx.Response(500), batch_chunk_size=batch_chunk_size)


@pytest.mark.parametrize("batch_chunk_size", [0, 201])
def test_settings_reject_batch_chunk_size_outside_producer_cap(
    batch_chunk_size: int,
) -> None:
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            pinvi_kor_travel_map_batch_chunk_size=batch_chunk_size,
        )


async def test_client_accepts_producer_batch_cap() -> None:
    client = _client(lambda request: httpx.Response(500), batch_chunk_size=200)
    await client.aclose()


async def test_features_in_bounds_unwraps_data_and_repeats_selectors() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        echo = {"match": ["event", "place"], "exclude": ["place:06020000"]}
        return httpx.Response(
            200, json={"data": {"count": 1, "items": []}, "meta": {"feature_match": echo}}
        )

    client = _client(handler)
    data = await client.features_in_bounds(
        min_lon=129.0,
        min_lat=35.0,
        max_lon=129.2,
        max_lat=35.2,
        match=["place", "event"],
        exclude=["place:06020000"],
    )
    assert data == {"count": 1, "items": []}
    assert seen[0].url.path == "/v1/features/in-bounds"
    params = seen[0].url.params
    assert params.get_list("match") == ["place", "event"]
    assert params.get_list("exclude") == ["place:06020000"]
    # 옛 AND 계열은 보내지 않는다 — Map은 두 계열을 섞으면 422다(ADR-134).
    assert "kind" not in params and "category" not in params
    await client.aclose()


async def test_search_features_uses_v1_path_and_split_bbox() -> None:
    seen: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["query"] = str(request.url.query, "utf-8")
        return httpx.Response(200, json={"data": {"items": [], "next_cursor": None}})

    client = _client(handler)
    await client.search_features(
        q="광안리",
        min_lon=129.0,
        min_lat=35.0,
        max_lon=129.2,
        max_lat=35.2,
        page_size=20,
    )
    assert seen["path"] == "/v1/features/search"
    # ADR-048 clean cut: bbox는 분리 float 4개, pagination은 page_size.
    for token in ("min_lon=129", "min_lat=35", "max_lon=129.2", "max_lat=35.2", "page_size=20"):
        assert token in seen["query"], seen["query"]
    assert "bbox=" not in seen["query"]
    await client.aclose()


async def test_get_feature_404_returns_none() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404, json={"error": {"code": "FEATURE_NOT_FOUND"}})

    client = _client(handler)
    assert await client.get_feature("f_x") is None
    await client.aclose()


@pytest.mark.parametrize("method", ["get_feature", "get_public_beach", "get_public_festival"])
async def test_feature_id_is_one_escaped_path_segment(method: str) -> None:
    # 라우터가 %3F·%23을 디코드해 넘기므로 그대로 붙이면 Map에 query/경로를 덧붙일 수 있다.
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(404, json={"error": {"code": "FEATURE_NOT_FOUND"}})

    client = _client(handler)
    assert await getattr(client, method)("x?kind=foo#y/z") is None
    assert len(seen) == 1
    assert seen[0].url.query == b""
    assert seen[0].url.raw_path.endswith(b"/x%3Fkind%3Dfoo%23y%2Fz")
    for dot in (".", ".."):
        assert await getattr(client, method)(dot) is None
    assert len(seen) == 1
    await client.aclose()


async def test_get_feature_returns_data() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"data": {"feature_id": "f_x", "name": "광안리"}})

    client = _client(handler)
    feature = await client.get_feature("f_x")
    assert feature is not None
    assert feature["name"] == "광안리"
    await client.aclose()


async def test_get_features_chunks_and_merges() -> None:
    calls: list[dict[str, Any]] = []

    seen_path: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        import json as _json

        seen_path["path"] = request.url.path
        body = _json.loads(request.content)
        calls.append(body)
        items = []
        for request_item in body["items"]:
            feature_id = request_item["feature_id"]
            if feature_id == "f_found":
                items.append(
                    {
                        "state": "found",
                        "feature_id": feature_id,
                        "row_revision": 10,
                        "trip_card": _trip_card(feature_id),
                    }
                )
            elif feature_id == "f_retired":
                items.append({"state": "retired", "feature_id": feature_id, "row_revision": 11})
            elif feature_id == "f_suppressed":
                items.append({"state": "suppressed", "feature_id": feature_id, "row_revision": 12})
            elif feature_id == "f_missing":
                items.append({"state": "missing", "feature_id": feature_id})
            else:
                items.append(
                    {
                        "state": "unchanged",
                        "feature_id": feature_id,
                        "row_revision": request_item["known_row_revision"],
                    }
                )
        return httpx.Response(200, json={"data": {"items": items}, "meta": {}})

    client = _client(handler, batch_chunk_size=2)
    data = await client.get_features(
        ["f_found", "f_retired", "f_suppressed", "f_missing", "f_unchanged"],
        known_row_revisions={"f_unchanged": 13},
    )
    assert seen_path["path"] == "/v1/features/batch"  # #318: /pinvi 제거
    assert len(calls) == 3
    assert all(call["projection"] == "trip_card" for call in calls)
    assert calls[-1]["items"] == [{"feature_id": "f_unchanged", "known_row_revision": 13}]
    assert isinstance(data["f_found"], FoundFeatureBatchItem)
    assert data["f_found"].trip_card.name == "f_found 이름"
    assert isinstance(data["f_retired"], RetiredFeatureBatchItem)
    assert isinstance(data["f_suppressed"], SuppressedFeatureBatchItem)
    assert isinstance(data["f_missing"], MissingFeatureBatchItem)
    assert isinstance(data["f_unchanged"], UnchangedFeatureBatchItem)
    await client.aclose()


@pytest.mark.parametrize(
    ("batch_data", "known_row_revisions"),
    [
        ({}, None),
        ({"items": "not-an-array"}, None),
        ({"items": []}, None),
        ({"items": [{"state": "missing", "feature_id": "f_other"}]}, None),
        (
            {"items": [{"state": "missing", "feature_id": "f_1", "row_revision": 1}]},
            None,
        ),
        ({"items": [{"state": "future", "feature_id": "f_1"}]}, None),
        (
            {
                "items": [
                    {
                        "state": "found",
                        "feature_id": "f_1",
                        "row_revision": 1,
                        "trip_card": {"feature_id": "f_1"},
                    }
                ]
            },
            None,
        ),
        (
            {
                "items": [
                    {
                        "state": "found",
                        "feature_id": "f_1",
                        "row_revision": 1,
                        "trip_card": _trip_card("f_other"),
                    }
                ]
            },
            None,
        ),
        (
            {
                "items": [
                    {
                        "state": "retired",
                        "feature_id": "f_1",
                        "row_revision": 1,
                        "trip_card": _trip_card("f_1"),
                    }
                ]
            },
            None,
        ),
        (
            {
                "items": [
                    {
                        "state": "missing",
                        "feature_id": "f_1",
                        "feature_uuid": "f_1",
                        "trip_card": _trip_card("f_1"),
                    }
                ]
            },
            None,
        ),
        (
            {"items": [{"state": "found", "feature_id": "f_1", "row_revision": 1}]},
            None,
        ),
        (
            {
                "items": [
                    {
                        "state": "suppressed",
                        "feature_id": "f_1",
                        "feature_uuid": "f_1",
                        "row_revision": 1,
                        "trip_card": _trip_card("f_1"),
                    }
                ]
            },
            None,
        ),
        (
            {"items": [{"state": "unchanged", "feature_id": "f_1", "row_revision": 2}]},
            {"f_1": 1},
        ),
        (
            {
                "items": [
                    {
                        "state": "found",
                        "feature_id": "f_1",
                        "row_revision": 9_223_372_036_854_775_808,
                        "trip_card": _trip_card("f_1"),
                    }
                ]
            },
            None,
        ),
        (
            {
                "items": [
                    {
                        "state": "found",
                        "feature_id": "f_1",
                        "row_revision": 1,
                        "trip_card": _trip_card("f_1"),
                    }
                ]
            },
            {"f_1": 1},
        ),
    ],
    ids=[
        "missing-items",
        "items-not-array",
        "incomplete-partition",
        "unknown-id",
        "missing-extra-key",
        "future-state",
        "incomplete-trip-card",
        "mismatched-trip-card-id",
        "retired-with-trip-card",
        "missing-with-trip-card-despite-additive-key",
        "found-without-trip-card",
        "suppressed-with-trip-card-despite-additive-key",
        "wrong-unchanged-validator",
        "row-revision-outside-bigint",
        "ignored-matching-validator",
    ],
)
async def test_get_features_rejects_invalid_response_partition(
    batch_data: dict[str, Any],
    known_row_revisions: dict[str, int] | None,
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"data": batch_data, "meta": {}},
        )

    client = _client(handler)
    with pytest.raises(KorTravelMapContractError):
        await client.get_features(["f_1"], known_row_revisions=known_row_revisions)
    await client.aclose()


async def test_get_features_tolerates_additive_upstream_fields() -> None:
    """내부 소비자는 정확한 셰입을 핀하지 않는다 — 필요한 키만 검사하고 모르는 키는 버린다.

    2026-11-02 prod e2e: Map이 batch item에 `feature_uuid`를 더하자 정확-집합 검사가 batch 전체를
    거부해 모든 trip POI가 `unverified`가 됐다. 더해진 키는 값으로도 저장되지 않아야 한다
    (`FeatureTripCard`는 알려진 필드만 갖는다).
    """

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "data": {
                    "next_hint": "ignored",
                    "items": [
                        {
                            "state": "found",
                            "feature_id": "f_found",
                            "feature_uuid": "f_found",
                            "row_revision": 2,
                            "trip_card": {**_trip_card("f_found"), "future_field": "x"},
                        },
                        {"state": "missing", "feature_id": "f_missing", "feature_uuid": None},
                        {
                            "state": "retired",
                            "feature_id": "f_retired",
                            "feature_uuid": "f_retired",
                            "row_revision": 3,
                        },
                    ],
                },
                "meta": {},
            },
        )

    client = _client(handler)
    data = await client.get_features(["f_found", "f_missing", "f_retired"])
    found = data["f_found"]
    assert isinstance(found, FoundFeatureBatchItem)
    assert found.row_revision == 2
    assert found.trip_card.name == "f_found 이름"
    # 저장되는 것은 snapshot이다 — 더해진 키가 끼어들 수 없다.
    assert set(found.trip_card.as_snapshot()) == {
        "feature_id",
        "kind",
        "name",
        "category",
        "coord",
        "address",
        "marker_icon",
        "marker_color",
    }
    assert isinstance(data["f_missing"], MissingFeatureBatchItem)
    assert isinstance(data["f_retired"], RetiredFeatureBatchItem)
    await client.aclose()


async def test_get_features_deduplicates_input_and_skips_empty_request() -> None:
    calls: list[list[dict[str, Any]]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        import json as _json

        request_items = _json.loads(request.content)["items"]
        calls.append(request_items)
        return httpx.Response(
            200,
            json={
                "data": {
                    "items": [
                        {
                            "state": "found",
                            "feature_id": item["feature_id"],
                            "row_revision": 1,
                            "trip_card": _trip_card(item["feature_id"]),
                        }
                        for item in request_items
                    ],
                },
                "meta": {},
            },
        )

    client = _client(handler)
    assert await client.get_features([]) == {}
    assert calls == []
    result = await client.get_features(["f_1", "f_1"])
    assert list(result) == ["f_1"]
    assert isinstance(result["f_1"], FoundFeatureBatchItem)
    assert calls == [[{"feature_id": "f_1"}]]
    await client.aclose()


async def test_get_features_rejects_duplicate_found_json_member() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            content=(
                b'{"data":{"items":[{"state":"missing","state":"found",'
                b'"feature_id":"f_1"}]},"meta":{}}'
            ),
            headers={"content-type": "application/json"},
        )

    client = _client(handler)
    with pytest.raises(KorTravelMapError, match="중복 key"):
        await client.get_features(["f_1"])
    await client.aclose()


@pytest.mark.parametrize("raw_number", ["NaN", "Infinity", "-Infinity", "1e400"])
async def test_get_features_rejects_non_finite_json_numbers(raw_number: str) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            content=(
                '{"data":{"items":[{"state":"found","feature_id":"f_1","row_revision":1,'
                '"trip_card":{"feature_id":"f_1","kind":"place","name":"장소",'
                '"category":"attraction","lon":'
                f"{raw_number}"
                ',"lat":37.5,"address":{},"marker_icon":null,"marker_color":null}}]},'
                '"meta":{}}'
            ).encode(),
            headers={"content-type": "application/json"},
        )

    client = _client(handler)
    with pytest.raises(KorTravelMapContractError, match=r"비유한 수|범위를 벗어난 실수"):
        await client.get_features(["f_1"])
    await client.aclose()


@pytest.mark.parametrize(
    "known_row_revisions",
    [
        {"f_other": 1},
        {"f_1": 0},
        {"f_1": True},
        {"f_1": 9_223_372_036_854_775_808},
    ],
)
async def test_get_features_rejects_invalid_known_revisions(
    known_row_revisions: dict[str, int],
) -> None:
    client = _client(lambda request: httpx.Response(500))
    with pytest.raises(ValueError, match="known_row_revisions"):
        await client.get_features(["f_1"], known_row_revisions=known_row_revisions)
    await client.aclose()


async def test_get_features_is_all_or_nothing_across_chunks() -> None:
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if calls == 1:
            data = {
                "items": [
                    {
                        "state": "found",
                        "feature_id": "f_1",
                        "row_revision": 1,
                        "trip_card": _trip_card("f_1"),
                    }
                ]
            }
        else:
            data = {"items": [{"state": "future", "feature_id": "f_2"}]}
        return httpx.Response(200, json={"data": data, "meta": {}})

    client = _client(handler, batch_chunk_size=1)
    with pytest.raises(KorTravelMapContractError, match="state"):
        await client.get_features(["f_1", "f_2"])
    assert calls == 2
    await client.aclose()


# --- ADR-048 / kor_travel_map 0e45bd7 계약 (T-181) -------------------------------


async def test_in_bounds_sends_max_items_and_threads_cluster_unit() -> None:
    seen: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["query"] = str(request.url.query, "utf-8")
        # granularity는 meta.cluster.cluster_unit로 옴 (data.cluster_unit 폐기).
        return httpx.Response(
            200,
            json={
                "data": {"clusters": [], "items": []},
                "meta": {
                    "request_id": "r1",
                    "cluster": {"cluster_unit": "sigungu"},
                    **_ECHO_META,
                },
            },
        )

    client = _client(handler)
    data = await client.features_in_bounds(
        min_lon=129.0, min_lat=35.0, max_lon=129.2, max_lat=35.2, max_items=1000, match=["place"]
    )
    assert "max_items=1000" in seen["query"]
    assert "limit=" not in seen["query"]  # 구 limit 폐기
    assert data["cluster_unit"] == "sigungu"  # meta.cluster → data re-projection
    await client.aclose()


async def test_nearby_threads_meta_page_cursor() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "data": {"origin": {}, "items": [{"feature_id": "f1", "distance_m": 12}]},
                "meta": {
                    "request_id": "r2",
                    "page": {"page_size": 20, "next_cursor": "c2", "total": None},
                },
            },
        )

    client = _client(handler)
    data = await client.features_nearby(lon=129.0, lat=35.0, radius_m=500)
    # 구 data.next_cursor 폐기 → meta.page.next_cursor를 data로 threading.
    assert data["next_cursor"] == "c2"
    assert data["total"] is None
    assert data["items"][0]["distance_m"] == 12
    await client.aclose()


async def test_search_threads_meta_page_and_include_total() -> None:
    seen: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["query"] = str(request.url.query, "utf-8")
        return httpx.Response(
            200,
            json={
                "data": {"items": []},
                "meta": {
                    "request_id": "r3",
                    "page": {"page_size": 50, "next_cursor": None, "total": 7},
                },
            },
        )

    client = _client(handler)
    data = await client.search_features(q="광안리", include_total=True)
    assert "include_total=true" in seen["query"].lower()
    assert data["next_cursor"] is None
    assert data["total"] == 7
    await client.aclose()


async def test_public_beaches_uses_public_path_and_threads_page_meta() -> None:
    seen: dict[str, str] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["query"] = str(request.url.query, "utf-8")
        return httpx.Response(
            200,
            json={
                "data": {"items": [{"feature_id": "f_beach"}]},
                "meta": {"page": {"page_size": 20, "next_cursor": "n2", "total": 3}},
            },
        )

    client = _client(handler)
    data = await client.public_beaches(
        sido_code="26",
        sigungu_code="26110",
        q="광안리",
        page_size=20,
        cursor="c1",
    )
    assert seen["path"] == "/v1/public/beaches"
    for token in (
        "sido_code=26",
        "sigungu_code=26110",
        "q=",
        "page_size=20",
        "cursor=c1",
    ):
        assert token in seen["query"], seen["query"]
    assert "include_quality" not in seen["query"]
    assert "include_forecast" not in seen["query"]
    assert data["next_cursor"] == "n2"
    assert data["total"] == 3
    await client.aclose()


async def test_public_marker_and_detail_paths() -> None:
    seen: list[httpx.URL] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url)
        if request.url.path.endswith("/map-markers"):
            return httpx.Response(
                200,
                json={
                    "data": {
                        "layer_key": "beach",
                        "display_name": "해수욕장",
                        "marker_icon": "swimming",
                        "marker_color": "P-07",
                        "items": [],
                    },
                    "meta": {},
                },
            )
        return httpx.Response(
            200,
            json={
                "data": {
                    "feature_id": "f_beach",
                    "display_name": "광안리 해수욕장",
                    "address": {},
                    "source_providers": ["khoa"],
                    "updated_at": "2026-06-12T00:00:00+09:00",
                },
                "meta": {},
            },
        )

    client = _client(handler)
    await client.public_beach_markers(min_lon=129.0, min_lat=35.0, max_lon=129.2, max_lat=35.2)
    beach = await client.get_public_beach("f_beach")
    assert beach is not None
    assert [url.path for url in seen] == [
        "/v1/public/beaches/map-markers",
        "/v1/public/beaches/f_beach",
    ]
    detail_query = str(seen[1].query, "utf-8")
    assert detail_query == ""
    assert "include_quality" not in detail_query
    assert "include_forecast" not in detail_query
    await client.aclose()


async def test_public_festivals_uses_public_paths() -> None:
    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.path)
        if request.url.path.endswith("/monthly"):
            return httpx.Response(
                200,
                json={
                    "data": {"months": [{"year": 2026, "month": 6, "count": 1}], "items": []},
                    "meta": {"page": {"page_size": 12, "next_cursor": None, "total": 1}},
                },
            )
        return httpx.Response(
            200,
            json={
                "data": {
                    "layer_key": "festival",
                    "display_name": "축제",
                    "marker_icon": "star",
                    "marker_color": "P-11",
                    "items": [],
                },
                "meta": {},
            },
        )

    client = _client(handler)
    monthly = await client.public_festivals_monthly(year=2026, month=6, page_size=12)
    await client.public_festival_markers(year=2026, month=6, max_items=100)
    assert monthly["total"] == 1
    assert seen == ["/v1/public/festivals/monthly", "/v1/public/festivals/map-markers"]
    await client.aclose()


async def test_public_detail_404_returns_none() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404, json={"code": "FEATURE_NOT_FOUND"})

    client = _client(handler)
    assert await client.get_public_beach("missing") is None
    assert await client.get_public_festival("missing") is None
    await client.aclose()


async def test_problem_json_top_level_code_parsed() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        # RFC7807 problem+json — 머신 코드는 top-level 확장 `code`.
        return httpx.Response(
            422,
            headers={"Content-Type": "application/problem+json"},
            json={
                "type": "about:blank",
                "title": "Unprocessable Entity",
                "status": 422,
                "detail": "bbox invalid",
                "code": "INVALID_BBOX",
                "request_id": "r4",
            },
        )

    client = _client(handler)
    with pytest.raises(KorTravelMapBadRequest) as exc:
        await client.features_in_bounds(
            min_lon=129.0, min_lat=35.0, max_lon=129.2, max_lat=35.2, match=["place"]
        )
    assert exc.value.code == "INVALID_BBOX"
    await client.aclose()


async def test_5xx_retries_then_unavailable() -> None:
    attempts = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        return httpx.Response(503, json={"error": {"code": "UPSTREAM_UNAVAILABLE"}})

    client = _client(handler, max_attempts=3)
    with pytest.raises(KorTravelMapUnavailable):
        await client.get_feature("f_x")
    assert attempts["n"] == 3
    await client.aclose()


async def test_transport_error_raises_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("boom", request=request)

    client = _client(handler)
    with pytest.raises(KorTravelMapUnavailable):
        await client.healthz()
    await client.aclose()


async def test_rate_limited_429_with_retry_after() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            429, headers={"Retry-After": "15"}, json={"error": {"code": "RATE_LIMITED"}}
        )

    client = _client(handler)
    with pytest.raises(KorTravelMapRateLimited) as exc:
        await client.features_in_bounds(
            min_lon=129.0, min_lat=35.0, max_lon=129.2, max_lat=35.2, match=["place"]
        )
    assert exc.value.retry_after_seconds == 15
    await client.aclose()


async def test_422_raises_bad_request_with_code() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(422, json={"error": {"code": "INVALID_BBOX"}})

    client = _client(handler)
    with pytest.raises(KorTravelMapBadRequest) as exc:
        await client.features_in_bounds(
            min_lon=129.0, min_lat=35.0, max_lon=129.2, max_lat=35.2, match=["place"]
        )
    assert exc.value.code == "INVALID_BBOX"
    await client.aclose()


async def test_batch_404_path_raises_contract_error() -> None:
    # batch endpoint 자체 404는 item-level missing이 아니라 배포/계약 skew다.
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404, json={"error": {"code": "FEATURE_NOT_FOUND"}})

    client = _client(handler)
    with pytest.raises(KorTravelMapContractError, match="batch endpoint"):
        await client.get_features(["f_1"])
    await client.aclose()


async def test_service_token_header() -> None:
    seen: dict[str, str | None] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["token"] = request.headers.get("X-Kor-Travel-Map-Service-Token")
        return httpx.Response(200, json={"data": {"count": 0, "items": []}, "meta": _ECHO_META})

    with_token = _client(handler, service_token="secret-abc")
    await with_token.features_in_bounds(
        min_lon=129.0, min_lat=35.0, max_lon=129.2, max_lat=35.2, match=["place"]
    )
    assert seen["token"] == "secret-abc"
    await with_token.aclose()

    without = _client(handler)
    await without.features_in_bounds(
        min_lon=129.0, min_lat=35.0, max_lon=129.2, max_lat=35.2, match=["place"]
    )
    assert seen["token"] is None
    await without.aclose()


async def test_public_api_key_header_added_when_service_token_absent() -> None:
    seen: dict[str, str | None] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        assert "X-KTM-API-Key" not in request.headers
        seen["query_key"] = request.url.params.get("key")
        seen["api_key"] = request.headers.get("X-Kor-Travel-Map-Api-Key")
        seen["token"] = request.headers.get("X-Kor-Travel-Map-Service-Token")
        return httpx.Response(200, json={"data": {"items": []}, "meta": {}})

    client = _client(handler, public_api_key="public-key-123")
    await client.search_features(q="광안리")
    assert seen == {"query_key": None, "api_key": "public-key-123", "token": None}
    await client.aclose()


async def test_service_token_suppresses_public_api_key_header() -> None:
    seen: dict[str, str | None] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        assert "X-KTM-API-Key" not in request.headers
        seen["query_key"] = request.url.params.get("key")
        seen["api_key"] = request.headers.get("X-Kor-Travel-Map-Api-Key")
        seen["token"] = request.headers.get("X-Kor-Travel-Map-Service-Token")
        return httpx.Response(200, json={"data": {"items": []}, "meta": {}})

    client = _client(handler, service_token="svc-tok", public_api_key="public-key-123")
    await client.search_features(q="광안리")
    assert seen == {"query_key": None, "api_key": None, "token": "svc-tok"}
    await client.aclose()


@pytest.mark.parametrize(
    ("service_token", "public_api_key", "expected_token"),
    [
        ("svc-only", "", "svc-only"),
        ("", "public-only", None),
        ("svc-both", "public-both", "svc-both"),
    ],
    ids=["service-only", "public-only", "both"],
)
async def test_batch_is_service_token_only(
    service_token: str,
    public_api_key: str,
    expected_token: str | None,
) -> None:
    seen: dict[str, str | None] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        assert "X-KTM-API-Key" not in request.headers
        seen["query_key"] = request.url.params.get("key")
        seen["api_key"] = request.headers.get("X-Kor-Travel-Map-Api-Key")
        seen["token"] = request.headers.get("X-Kor-Travel-Map-Service-Token")
        return httpx.Response(
            200,
            json={
                "data": {"items": [{"state": "missing", "feature_id": "f_1"}]},
                "meta": {},
            },
        )

    client = _client(
        handler,
        service_token=service_token,
        public_api_key=public_api_key,
    )
    result = await client.get_features(["f_1"])
    assert isinstance(result["f_1"], MissingFeatureBatchItem)
    assert seen == {"query_key": None, "api_key": None, "token": expected_token}
    await client.aclose()


def test_deploy_contract_wires_map_user_credentials_to_api_only() -> None:
    root = Path(__file__).resolve().parents[4]
    compose = (root / "infra/docker-compose.app.yml").read_text(encoding="utf-8")
    api_block, non_api_block = compose.split("  app-web:", maxsplit=1)
    expected_compose_lines = {
        "PINVI_KOR_TRAVEL_MAP_API_BASE_URL": (
            "PINVI_KOR_TRAVEL_MAP_API_BASE_URL: "
            "${PINVI_KOR_TRAVEL_MAP_API_BASE_URL:-http://host.docker.internal:12701}"
        ),
        "PINVI_KOR_TRAVEL_MAP_SERVICE_TOKEN": (
            "PINVI_KOR_TRAVEL_MAP_SERVICE_TOKEN: ${PINVI_KOR_TRAVEL_MAP_SERVICE_TOKEN:-}"
        ),
        "PINVI_KOR_TRAVEL_MAP_PUBLIC_API_KEY": (
            "PINVI_KOR_TRAVEL_MAP_PUBLIC_API_KEY: ${PINVI_KOR_TRAVEL_MAP_PUBLIC_API_KEY:-}"
        ),
    }
    for env_name, compose_line in expected_compose_lines.items():
        assert compose_line in api_block
        assert env_name not in non_api_block

    for relative in (".env.example", "apps/api/.env.example", "infra/.env.prod.example"):
        example = (root / relative).read_text(encoding="utf-8")
        for env_name in expected_compose_lines:
            assert f"{env_name}=" in example
        public_key_context = example.split("PINVI_KOR_TRAVEL_MAP_PUBLIC_API_KEY=", maxsplit=1)[
            0
        ].rsplit("\n", maxsplit=2)
        assert "X-Kor-Travel-Map-Api-Key" in "\n".join(public_key_context)
        assert "query" not in "\n".join(public_key_context).lower()


async def test_in_bounds_threads_geometry_opt_in() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(
            200,
            json={
                "data": {"items": [], "clusters": [], "truncated": True},
                "meta": {"feature_match": {"match": ["area", "route"], "exclude": []}},
            },
        )

    client = _client(handler)
    try:
        data = await client.features_in_bounds(
            min_lon=127,
            min_lat=37.5,
            max_lon=127.1,
            max_lat=37.6,
            zoom=14,
            match=["route", "area"],
            include_geometry=True,
        )
    finally:
        await client.aclose()
    assert seen[0].url.params["include_geometry"] == "true"
    assert seen[0].url.params.get_list("match") == ["route", "area"]
    assert data["truncated"] is True
