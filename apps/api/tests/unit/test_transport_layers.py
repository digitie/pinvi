"""Transport → PinVi 레이어 투영·강등 (ADR-076 D4)."""

from __future__ import annotations

import asyncio
import copy
import json
import unicodedata
from collections.abc import Callable
from datetime import datetime
from typing import Any

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1.transport import router as transport_router
from app.clients.kor_travel_transport import KorTravelTransportClient, KorTravelTransportNotFound
from app.clients.kor_travel_transport_state import TransportStateClient
from app.core.config import settings
from app.core.deps import get_current_user_id, get_db
from app.core.time import KST
from app.schemas.transport import FuelStationItem, RestAreaFood, RestAreaItem
from app.services import transport_layers
from tests import transport_state_fixtures as fx

Handler = Callable[[httpx.Request], httpx.Response]


def _client(handler: Handler) -> TransportStateClient:
    http = httpx.AsyncClient(
        base_url="http://transport.test", transport=httpx.MockTransport(handler)
    )
    return TransportStateClient(KorTravelTransportClient(http, service_token="t"))


def _by_dataset(responses: dict[str, httpx.Response]) -> tuple[Handler, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        dataset = request.url.path.removeprefix("/v1/service/transport/").split("/")[0]
        return responses[dataset]

    return handler, seen


def test_clip_to_korea() -> None:
    assert transport_layers.clip_to_korea((120.0, 30.0, 140.0, 45.0)) == (124.0, 33.0, 132.0, 39.0)
    assert transport_layers.clip_to_korea((126.9, 37.4, 127.1, 37.6)) == (126.9, 37.4, 127.1, 37.6)
    assert transport_layers.clip_to_korea((100.0, 10.0, 110.0, 20.0)) is None


async def test_layers_degrade_independently() -> None:
    handler, seen = _by_dataset(
        {
            "fuel-stations": httpx.Response(
                503, json=fx.problem_body(503, "TRANSPORT_STATE_NOT_LOADED")
            ),
            "rest-areas": httpx.Response(200, json=fx.list_body("rest-areas", truncated=True)),
            "highway-incidents": httpx.Response(404, json=fx.problem_body(404, "NOT_FOUND")),
            "airports": httpx.Response(200, json={"data": {"items": "x"}, "meta": {}}),
        }
    )
    results = await transport_layers.markers_in_bounds(
        _client(handler),
        bbox=(126.0, 36.0, 128.0, 38.0),
        layers=["fuel_station", "rest_area", "highway_incident", "airport"],
        limit=100,
    )
    by_layer = {r.layer: r for r in results}
    assert by_layer["fuel_station"].status == "unavailable"
    assert by_layer["fuel_station"].reason == "NOT_LOADED"
    assert by_layer["highway_incident"].reason == "UPSTREAM_REJECTED"
    assert by_layer["airport"].reason == "UPSTREAM_CONTRACT"
    rest = by_layer["rest_area"]
    assert rest.status == "ok" and rest.truncated is True
    assert rest.fuel_price_freshness is not None
    item = rest.items[0]
    assert isinstance(item, RestAreaItem)
    assert item.model_dump(mode="json")["facility_type"] == "service_area"
    # 옛 단일 객체(vendored 스냅샷)도 PinVi 안에서는 한 행 목록이다.
    assert [p.gasoline_price for p in item.fuel_prices] == [1650]
    assert all(r.url.params["limit"] == "100" for r in seen)


async def test_bbox_outside_korea_skips_map() -> None:
    handler, seen = _by_dataset({})
    results = await transport_layers.markers_in_bounds(
        _client(handler), bbox=(100.0, 10.0, 110.0, 20.0), layers=["airport"], limit=10
    )
    assert results[0].status == "ok" and results[0].items == []
    assert seen == []


async def test_slow_layer_hits_deadline(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(transport_layers, "LAYER_DEADLINE_SECONDS", 0.01)

    class _Slow(TransportStateClient):
        async def list_items(self, *args: Any, **kwargs: Any) -> dict[str, Any]:
            await asyncio.sleep(1)
            return {}

    slow = _Slow(KorTravelTransportClient(httpx.AsyncClient(), service_token="t"))
    results = await transport_layers.markers_in_bounds(
        slow, bbox=(126.0, 37.0, 127.0, 38.0), layers=["airport"], limit=10
    )
    assert results[0].status == "unavailable"
    assert results[0].reason == "UPSTREAM_UNAVAILABLE"


async def test_status_maps_datasets_to_layers() -> None:
    handler, _ = _by_dataset({"status": httpx.Response(200, json=fx.status_body())})
    statuses = {s.layer: s for s in await transport_layers.layer_status(_client(handler))}
    assert set(statuses) == {"fuel_station", "rest_area", "highway_incident", "airport"}
    assert statuses["fuel_station"].available is False
    assert statuses["fuel_station"].reason == "NOT_LOADED"
    assert statuses["airport"].available is True
    assert statuses["airport"].freshness is not None


async def test_status_store_down_marks_every_layer() -> None:
    handler, _ = _by_dataset(
        {"status": httpx.Response(503, json=fx.problem_body(503, "TRANSPORT_STATE_UNAVAILABLE"))}
    )
    statuses = await transport_layers.layer_status(_client(handler))
    assert {s.reason for s in statuses} == {"STORE_UNAVAILABLE"}
    assert not any(s.available for s in statuses)


async def test_status_dataset_error_is_store_unavailable_without_message() -> None:
    body = fx.status_body(fuel_loaded=False)
    body["data"]["datasets"][0]["error"] = "redis: secret internal detail"
    handler, _ = _by_dataset({"status": httpx.Response(200, json=body)})
    statuses = {s.layer: s for s in await transport_layers.layer_status(_client(handler))}
    assert statuses["fuel_station"].reason == "STORE_UNAVAILABLE"
    assert "secret" not in statuses["fuel_station"].model_dump_json()


async def test_detail_and_mismatched_id() -> None:
    handler, _ = _by_dataset(
        {"fuel-stations": httpx.Response(200, json=fx.detail_body("fuel-stations"))}
    )
    detail = await transport_layers.detail(_client(handler), "fuel_station", fx.FUEL_STATION_ID)
    assert isinstance(detail.item, FuelStationItem)
    assert [p.price for p in detail.item.prices] == [1689.0, None]
    # 오피넷 uni_id — 상세 시트가 transport 가격 비교·이력(ADR-086)을 이 키로 묻는다.
    assert detail.item.natural_key == "A0001234"
    with pytest.raises(transport_layers.TransportContractError):
        await transport_layers.detail(_client(handler), "fuel_station", "other-id")


async def test_detail_carries_rest_area_food_for_rest_areas_and_paired_fuel_stations() -> None:
    handler, _ = _by_dataset(
        {
            "fuel-stations": httpx.Response(200, json=fx.detail_body("fuel-stations")),
            "rest-areas": httpx.Response(200, json=fx.detail_body("rest-areas")),
        }
    )
    rest = await transport_layers.detail(_client(handler), "rest_area", fx.REST_AREA_ID)
    assert rest.food is not None
    assert rest.food.std_rest_code == "000341"
    assert rest.food.recommended_menus == []
    assert rest.food.paired_distance_m is None
    assert [m.tags for m in rest.food.featured] == [["best"], ["premium", "recommended"]]
    station = await transport_layers.detail(_client(handler), "fuel_station", fx.FUEL_STATION_ID)
    assert station.food is not None
    assert station.food.rest_area_name == "행담도휴게소"
    assert station.food.recommended_menus == []
    assert station.food.paired_distance_m == 55.0


@pytest.mark.parametrize(
    ("dataset", "feature_id", "distance"),
    [("rest-areas", fx.REST_AREA_ID, None), ("fuel-stations", fx.FUEL_STATION_ID, 55.0)],
)
async def test_detail_forwards_ranked_food_from_map(
    monkeypatch: pytest.MonkeyPatch, dataset: str, feature_id: str, distance: float | None
) -> None:
    """Transport HTTP 응답부터 휴게소와 연결 주유소의 실제 라우터 직렬화까지 검증한다."""
    body = fx.detail_body(dataset)
    data = body["data"]
    food = data["food"] if dataset == "rest-areas" else data["rest_area_food"]["rest_area"]
    food["menus"] = [
        *food["featured"],
        {"name": "비빔밥", "tags": []},
        {"name": "돈가스", "tags": []},
    ]
    food["recommended_menus"] = [
        "반대편 메뉴",
        "돈가스",
        "돈가스",
        "냉모밀",
        "비빔밥",
        "어묵우동",
        "한우국밥",
    ]
    food["recommendation_reason"] = "응답에서 제외할 설명"
    handler, seen = _by_dataset({dataset: httpx.Response(200, json=body)})
    app = FastAPI()
    app.include_router(transport_router)
    app.dependency_overrides[get_db] = lambda: None
    monkeypatch.setattr(settings, "pinvi_kor_travel_map_transport_enabled", True)
    async with httpx.AsyncClient(
        base_url="http://transport.test", transport=httpx.MockTransport(handler)
    ) as upstream:
        async with httpx.AsyncClient(
            base_url="http://pinvi.test", transport=httpx.ASGITransport(app=app)
        ) as client:
            path = f"/transport/{dataset}/{feature_id}"
            app.state.kor_travel_transport_client = KorTravelTransportClient(
                upstream, service_token="fixture"
            )
            assert (await client.get(path)).status_code == 401
            assert not seen
            app.dependency_overrides[get_current_user_id] = lambda: "test-user"
            authorized = app.state.kor_travel_transport_client
            app.state.kor_travel_transport_client = None
            assert (await client.get(path)).status_code == 503
            assert not seen
            app.state.kor_travel_transport_client = authorized
            response = await client.get(path)

    assert response.status_code == 200
    assert [r.url.path for r in seen] == [f"/v1/service/transport/{dataset}/{feature_id}"]
    assert "X-Kor-Travel-Transport-Service-Token" in seen[0].headers
    assert "X-Kor-Travel-Map-Api-Key" not in seen[0].headers
    result = response.json()["data"]["food"]
    assert result["recommended_menus"] == ["돈가스", "비빔밥", "어묵우동"]
    assert result["paired_distance_m"] == distance
    assert result["menus"][1]["tags"] == ["premium", "recommended"]
    assert result["menus"][-1]["tags"] == []
    assert "recommendation_reason" not in result


@pytest.mark.parametrize("value", [None, "한우국밥", ["한우국밥"], [{"name": "한우국밥"}]])
async def test_recommendations_require_the_full_menu_list(value: Any) -> None:
    body = fx.detail_body("rest-areas")
    body["data"]["food"]["recommended_menus"] = value
    handler, _ = _by_dataset({"rest-areas": httpx.Response(200, json=body)})
    rest = await transport_layers.detail(_client(handler), "rest_area", fx.REST_AREA_ID)
    assert rest.food is not None and rest.food.featured
    assert rest.food.recommended_menus == []


async def test_other_direction_state_cannot_supply_recommendations() -> None:
    body = fx.detail_body("rest-areas")
    food = body["data"]["food"]
    food.update(feature_id="opposite", menus=food["featured"], recommended_menus=["한우국밥"])
    handler, _ = _by_dataset({"rest-areas": httpx.Response(200, json=body)})
    rest = await transport_layers.detail(_client(handler), "rest_area", fx.REST_AREA_ID)
    assert rest.food is not None and rest.food.recommended_menus == []
    assert rest.food.featured[1].tags == ["premium", "recommended"]


async def test_detail_without_or_with_a_broken_food_block_keeps_the_detail() -> None:
    plain = fx.detail_body("rest-areas", food=False)
    broken = fx.detail_body("fuel-stations")
    broken["data"]["rest_area_food"]["rest_area"]["menu_count"] = "many"
    no_distance = fx.detail_body("fuel-stations")
    no_distance["data"]["rest_area_food"]["distance_m"] = None
    handler_nd, _ = _by_dataset({"fuel-stations": httpx.Response(200, json=no_distance)})
    station_nd = await transport_layers.detail(
        _client(handler_nd), "fuel_station", fx.FUEL_STATION_ID
    )
    assert station_nd.food is None
    handler, _ = _by_dataset(
        {
            "rest-areas": httpx.Response(200, json=plain),
            "fuel-stations": httpx.Response(200, json=broken),
        }
    )
    rest = await transport_layers.detail(_client(handler), "rest_area", fx.REST_AREA_ID)
    assert rest.food is None
    station = await transport_layers.detail(_client(handler), "fuel_station", fx.FUEL_STATION_ID)
    assert station.food is None
    assert isinstance(station.item, FuelStationItem)


async def test_detail_404_propagates() -> None:
    handler, _ = _by_dataset(
        {"airports": httpx.Response(404, json=fx.problem_body(404, "NOT_FOUND"))}
    )
    with pytest.raises(KorTravelTransportNotFound):
        await transport_layers.detail(_client(handler), "airport", fx.AIRPORT_ID)


async def test_price_history_filters_product_and_uses_since() -> None:
    handler, seen = _by_dataset(
        {"fuel-stations": httpx.Response(200, json=fx.history_body(available=True))}
    )
    now = datetime(2026, 10, 23, 12, 0, tzinfo=KST)
    out = await transport_layers.fuel_price_history(
        _client(handler), fx.FUEL_STATION_ID, product_key="diesel", days=7, now=now
    )
    assert out.status == "available"
    assert [p.product_key for p in out.items] == ["diesel"]
    assert [p.product_key for p in out.current_prices] == ["diesel"]
    assert seen[0].url.params["since"] == "2026-10-16T12:00:00+09:00"
    # limit은 유종 합계 행 수라 한 유종만 볼 때는 Transport가 서버에서 거르게 한다(+ 상한 1000).
    assert seen[0].url.params["product_code"] == "D047"
    assert seen[0].url.params["limit"] == "1000"

    unknown = await transport_layers.fuel_price_history(
        _client(handler), fx.FUEL_STATION_ID, product_key="hydrogen", days=7, now=now
    )
    assert unknown.items == [] and unknown.current_prices == []
    assert "product_code" not in seen[1].url.params
    assert seen[1].url.params["limit"] == "1000"


async def test_price_history_without_product_sends_no_product_code() -> None:
    handler, seen = _by_dataset(
        {"fuel-stations": httpx.Response(200, json=fx.history_body(available=True))}
    )
    await transport_layers.fuel_price_history(
        _client(handler),
        fx.FUEL_STATION_ID,
        product_key=None,
        days=90,
        now=datetime(2026, 10, 23, 12, 0, tzinfo=KST),
    )
    assert "product_code" not in seen[0].url.params
    assert seen[0].url.params["limit"] == "1000"
    assert seen[0].url.params["since"] == "2026-07-25T12:00:00+09:00"


async def test_price_history_unavailable_is_not_an_error() -> None:
    handler, _ = _by_dataset(
        {"fuel-stations": httpx.Response(200, json=fx.history_body(available=False))}
    )
    out = await transport_layers.fuel_price_history(
        _client(handler),
        fx.FUEL_STATION_ID,
        product_key=None,
        days=30,
        now=datetime(2026, 10, 23, tzinfo=KST),
    )
    assert out.status == "unavailable" and out.reason == "disabled"
    assert len(out.current_prices) == 2


async def test_status_one_broken_freshness_degrades_only_that_layer() -> None:
    body = fx.status_body(fuel_loaded=True)
    incident = next(
        row for row in body["data"]["datasets"] if row["dataset"] == "transport.highway_incidents"
    )
    incident["freshness"] = {"broken": True}
    handler, _ = _by_dataset({"status": httpx.Response(200, json=body)})
    statuses = {s.layer: s for s in await transport_layers.layer_status(_client(handler))}
    assert statuses["highway_incident"].reason == "UPSTREAM_CONTRACT"
    assert statuses["airport"].available is True
    assert statuses["fuel_station"].available is True


async def test_one_bad_item_does_not_drop_the_layer() -> None:
    body = fx.list_body("airports")
    body["data"]["items"].append({"feature_id": "x" * 200})
    handler, _ = _by_dataset({"airports": httpx.Response(200, json=body)})
    [result] = await transport_layers.markers_in_bounds(
        _client(handler), bbox=(126.0, 37.0, 127.0, 38.0), layers=["airport"], limit=10
    )
    assert result.status == "ok"
    assert [i.feature_id for i in result.items] == [fx.AIRPORT_ID]


async def test_utc_and_naive_datetimes() -> None:
    body = fx.list_body("airports")
    body["data"]["freshness"]["loaded_at"] = "2026-10-23T00:05:00Z"
    handler, _ = _by_dataset({"airports": httpx.Response(200, json=body)})
    [ok] = await transport_layers.markers_in_bounds(
        _client(handler), bbox=(126.0, 37.0, 127.0, 38.0), layers=["airport"], limit=10
    )
    assert ok.status == "ok" and ok.freshness is not None
    assert ok.freshness.loaded_at.utcoffset() is not None

    body["data"]["freshness"]["loaded_at"] = "2026-10-23T09:05:00"  # naive — 계약 위반
    handler, _ = _by_dataset({"airports": httpx.Response(200, json=body)})
    [bad] = await transport_layers.markers_in_bounds(
        _client(handler), bbox=(126.0, 37.0, 127.0, 38.0), layers=["airport"], limit=10
    )
    assert bad.status == "unavailable" and bad.reason == "UPSTREAM_CONTRACT"


@pytest.mark.parametrize(
    "reason",
    ["upstream_unsupported", "request_rejected", "upstream_no_collection", "upstream_timeout"],
)
async def test_price_history_t4_reasons_pass_through(reason: str) -> None:
    """Map ADR-114 D6 T4 정렬로 늘어난 이유는 `upstream_contract`로 접지 않고 그대로 전한다."""
    body = fx.history_body(available=False)
    body["data"]["history"]["reason"] = reason
    handler, _ = _by_dataset({"fuel-stations": httpx.Response(200, json=body)})
    out = await transport_layers.fuel_price_history(
        _client(handler),
        fx.FUEL_STATION_ID,
        product_key=None,
        days=7,
        now=datetime(2026, 10, 23, tzinfo=KST),
    )
    assert out.status == "unavailable" and out.reason == reason


async def test_price_history_unknown_reason_is_folded_and_id_checked() -> None:
    body = fx.history_body(available=False)
    body["data"]["history"]["reason"] = "some new internal reason"
    handler, _ = _by_dataset({"fuel-stations": httpx.Response(200, json=body)})
    out = await transport_layers.fuel_price_history(
        _client(handler),
        fx.FUEL_STATION_ID,
        product_key=None,
        days=7,
        now=datetime(2026, 10, 23, tzinfo=KST),
    )
    assert out.reason == "upstream_contract"
    with pytest.raises(transport_layers.TransportContractError):
        await transport_layers.fuel_price_history(
            _client(handler),
            "other-id",
            product_key=None,
            days=7,
            now=datetime(2026, 10, 23, tzinfo=KST),
        )


def _near_page(items: list[tuple[str, float, float]], *, truncated: bool = False) -> dict[str, Any]:
    """Transport 근처 검색 응답 — (feature_id, lon, lat) 주유소 목록."""
    body = fx.list_body("fuel-stations", truncated=truncated)
    template = body["data"]["items"][0]
    body["data"]["items"] = [
        {**template, "feature_id": fid, "coord": {"lon": lon, "lat": lat}}
        for fid, lon, lat in items
    ]
    return body


def _legacy_map(handler: Handler) -> Handler:
    """묶음 근처 route가 없는 옛 Transport — ``POST …/near-batch``는 405(``GET /{feature_id}``가 경로를 잡는다)."""

    def wrapped(request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            return httpx.Response(405, json={"detail": "Method Not Allowed"})
        return handler(request)

    return wrapped


async def test_near_points_calls_transport_once_per_layer_with_every_point() -> None:
    """T-READ-04: 장소 60곳 x 레이어 2개 → Transport 묶음 조회 2번(중심 묶기 없이 장소 전부, 레이어별 반경)."""
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        dataset = request.url.path.removeprefix("/v1/service/transport/").split("/")[0]
        return httpx.Response(200, json=fx.list_body(dataset))

    points = [(127.0, 34.0 + i * 0.05) for i in range(60)]
    results = await transport_layers.markers_near_points(
        _client(handler), points=points, layers=["fuel_station", "highway_incident"], limit=50
    )
    assert [(r.layer, r.status) for r in results] == [
        ("fuel_station", "ok"),
        ("highway_incident", "ok"),
    ]
    assert sorted((r.method, r.url.path) for r in seen) == [
        ("POST", "/v1/service/transport/fuel-stations/near-batch"),
        ("POST", "/v1/service/transport/highway-incidents/near-batch"),
    ]
    bodies = {r.url.path.split("/")[-2]: json.loads(r.content) for r in seen}
    slack = transport_layers.NEAR_BATCH_SLACK_M
    assert bodies["fuel-stations"]["radius_m"] == float(10_000 + slack)
    assert bodies["highway-incidents"]["radius_m"] == float(20_000 + slack)
    for body in bodies.values():
        assert body["limit"] == 50
        assert body["points"] == [{"lon": lon, "lat": lat} for lon, lat in points]
    assert all(not r.url.params for r in seen)


async def test_near_batch_refilters_exact_radius_and_recomputes_distance() -> None:
    """Transport 묶음 응답(여유 반경·Transport 거리)을 PinVi 거리로 다시 거르고 가까운 순으로 둔다."""
    page = _near_page(
        [
            ("f_x_place_far", 127.0, 37.595),  # 약 10.6 km — 반경 밖
            ("f_x_place_mid", 127.0, 37.58),
            ("f_x_place_near", 127.0, 37.501),
        ]
    )
    for raw in page["data"]["items"]:
        raw["distance_m"] = 1.0  # Transport 거리는 쓰지 않는다

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=page)

    results = await transport_layers.markers_near_points(
        _client(handler),
        points=[(127.0, 37.5), (127.005, 37.505)],
        layers=["fuel_station"],
        limit=100,
    )
    fuel = results[0]
    assert fuel.status == "ok" and fuel.truncated is False
    assert [item.feature_id for item in fuel.items] == ["f_x_place_near", "f_x_place_mid"]
    assert fuel.items[0].distance_m is not None and 100 < fuel.items[0].distance_m < 200


async def test_near_batch_and_legacy_fallback_give_the_same_result() -> None:
    """같은 Transport 데이터에서 묶음 경로와 이전 Transport(405) fallback 경로의 결과가 같다."""
    stations = [
        ("f_x_place_shared", 127.0, 37.55),
        ("f_x_place_seoul", 127.0, 37.51),
        ("f_x_place_other", 127.0, 37.78),
        ("f_x_place_away", 127.0, 38.2),
    ]
    points = [(127.0, 37.5), (127.0, 37.7)]

    def within(lon: float, lat: float, radius: float) -> list[tuple[str, float, float]]:
        return [s for s in stations if transport_layers.haversine_m(s[1], s[2], lon, lat) <= radius]

    def handler(request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            body = json.loads(request.content)
            hits = {s for p in body["points"] for s in within(p["lon"], p["lat"], body["radius_m"])}
            return httpx.Response(200, json=_near_page(sorted(hits)))
        q = request.url.params
        return httpx.Response(
            200, json=_near_page(within(float(q["lon"]), float(q["lat"]), float(q["radius_m"])))
        )

    batch = await transport_layers.markers_near_points(
        _client(handler), points=points, layers=["fuel_station"], limit=100
    )
    legacy = await transport_layers.markers_near_points(
        _client(_legacy_map(handler)), points=points, layers=["fuel_station"], limit=100
    )
    assert batch[0].status == legacy[0].status == "ok"
    assert [(i.feature_id, i.distance_m) for i in batch[0].items] == [
        (i.feature_id, i.distance_m) for i in legacy[0].items
    ]
    assert [i.feature_id for i in batch[0].items] == [
        "f_x_place_seoul",
        "f_x_place_shared",
        "f_x_place_other",
    ]


async def test_near_batch_failure_degrades_layer_without_fallback() -> None:
    """405가 아닌 Transport 오류(503)는 옛 경로로 떨어지지 않고 그 레이어만 강등한다."""
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(503, json=fx.problem_body(503, "TRANSPORT_STATE_NOT_LOADED"))

    results = await transport_layers.markers_near_points(
        _client(handler), points=[(127.0, 37.5)], layers=["highway_incident"], limit=10
    )
    assert (results[0].status, results[0].reason) == ("unavailable", "NOT_LOADED")
    assert [r.method for r in seen] == ["POST"]


def test_cluster_points_merges_close_places_only() -> None:
    # 강남역 두 곳(약 300 m)은 한 중심, 부산은 따로.
    centers = transport_layers.cluster_points(
        [(127.0276, 37.4979), (127.0300, 37.4990), (129.0756, 35.1796)]
    )
    assert centers == [(127.0276, 37.4979), (129.0756, 35.1796)]


async def test_near_points_filters_exact_radius_and_dedupes() -> None:
    # 기준 장소 (127.0, 37.5). 위도 0.01도 ≈ 1.11 km → 0.08도 ≈ 8.9 km(안), 0.095도 ≈ 10.6 km(밖).
    page = _near_page(
        [
            ("f_x_place_far", 127.0, 37.595),
            ("f_x_place_mid", 127.0, 37.58),
            ("f_x_place_near", 127.0, 37.501),
        ]
    )
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json=page)

    results = await transport_layers.markers_near_points(
        _client(_legacy_map(handler)),
        # 두 기준 장소는 2 km 안이라 한 번만 조회한다.
        points=[(127.0, 37.5), (127.005, 37.505)],
        layers=["fuel_station"],
        limit=100,
    )
    assert len(seen) == 1
    params = seen[0].url.params
    assert seen[0].method == "GET"
    assert params["radius_m"] == str(float(10_000 + transport_layers.NEAR_MERGE_M))
    assert "min_lon" not in params
    fuel = results[0]
    assert fuel.status == "ok" and fuel.truncated is False
    assert [item.feature_id for item in fuel.items] == ["f_x_place_near", "f_x_place_mid"]
    assert fuel.items[0].distance_m is not None and fuel.items[0].distance_m < 200


async def test_near_points_unions_far_places_and_keeps_nearest_distance() -> None:
    seoul = _near_page([("f_x_place_shared", 127.0, 37.55), ("f_x_place_seoul", 127.0, 37.51)])
    other = _near_page([("f_x_place_shared", 127.0, 37.55), ("f_x_place_other", 127.0, 37.78)])
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        lat = float(request.url.params["lat"])
        return httpx.Response(200, json=seoul if lat < 37.6 else other)

    results = await transport_layers.markers_near_points(
        _client(_legacy_map(handler)),
        points=[(127.0, 37.5), (127.0, 37.7)],  # 약 22 km 떨어진 두 곳
        layers=["fuel_station"],
        limit=100,
    )
    assert len(seen) == 2
    ids = [item.feature_id for item in results[0].items]
    assert ids == ["f_x_place_seoul", "f_x_place_shared", "f_x_place_other"]
    shared = results[0].items[1]
    # 0.05도 ≈ 5.6 km(37.5 기준) — 37.7 기준(16.7 km)이 아니라 가까운 쪽 거리.
    assert shared.distance_m is not None and 5_000 < shared.distance_m < 6_000


async def test_near_points_limit_and_truncation() -> None:
    page = _near_page([(f"f_x_place_{i}", 127.0, 37.5 + i * 0.001) for i in range(5)])

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=page)

    results = await transport_layers.markers_near_points(
        _client(_legacy_map(handler)), points=[(127.0, 37.5)], layers=["fuel_station"], limit=3
    )
    assert results[0].truncated is True
    assert [item.feature_id for item in results[0].items] == [
        "f_x_place_0",
        "f_x_place_1",
        "f_x_place_2",
    ]


async def test_near_points_one_failed_query_degrades_layer() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if float(request.url.params["lat"]) > 37.6:
            return httpx.Response(503, json=fx.problem_body(503, "TRANSPORT_STATE_NOT_LOADED"))
        return httpx.Response(200, json=_near_page([]))

    results = await transport_layers.markers_near_points(
        _client(_legacy_map(handler)),
        points=[(127.0, 37.5), (127.0, 37.7)],
        layers=["highway_incident"],
        limit=10,
    )
    assert results[0].status == "unavailable"
    assert results[0].reason == "NOT_LOADED"


async def test_near_points_without_points_skips_map() -> None:
    handler, seen = _by_dataset({})
    results = await transport_layers.markers_near_points(
        _client(handler), points=[], layers=["fuel_station", "highway_incident"], limit=10
    )
    assert [(r.layer, r.status, r.items) for r in results] == [
        ("fuel_station", "ok", []),
        ("highway_incident", "ok", []),
    ]
    assert seen == []


# ── 휴게소 `fuel_prices` 객체 → 목록 전환(Map #1604, ADR-136) ─────────────────────────────


def _rest_area(fuel_prices: Any) -> dict[str, Any]:
    return {**fx.item("rest-areas"), "fuel_prices": fuel_prices, "layer": "rest_area"}


def _station(name: str, direction: str, gasoline: int) -> dict[str, Any]:
    return {
        **fx.REST_AREA_FUEL_PRICE,
        "service_area_name": name,
        "direction": direction,
        "gasoline_price": gasoline,
    }


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (None, []),
        ([], []),
        ("object", [("망향", 1650)]),
        ("list", [("옥천(부산)주유소", 1689), ("옥천(서울)주유소", 1679)]),
    ],
)
def test_rest_area_fuel_prices_accepts_object_list_and_null(raw: Any, expected: Any) -> None:
    if raw == "object":
        raw = dict(fx.REST_AREA_FUEL_PRICE_LEGACY)
    elif raw == "list":
        raw = [
            _station("옥천(부산)주유소", "부산", 1689),
            _station("옥천(서울)주유소", "서울", 1679),
        ]
    item = RestAreaItem.model_validate(_rest_area(raw))
    assert [(p.service_area_name, p.gasoline_price) for p in item.fuel_prices] == expected
    # 바깥(웹·모바일)으로는 늘 목록이다.
    assert isinstance(item.model_dump(mode="json")["fuel_prices"], list)


def test_rest_area_fuel_prices_rejects_non_object_rows() -> None:
    from pydantic import ValidationError

    with pytest.raises(ValidationError):
        RestAreaItem.model_validate(_rest_area("1650"))
    with pytest.raises(ValidationError):
        RestAreaItem.model_validate(_rest_area([1650]))


def test_rest_area_fuel_prices_output_schema_is_a_list() -> None:
    """입력은 세 모양을 받지만 PinVi 응답 schema(serialization)는 목록 하나다 — 웹·모바일이 분기하지 않게."""
    out = RestAreaItem.model_json_schema(mode="serialization")["properties"]["fuel_prices"]
    assert out["type"] == "array"


def _rest_list_body(items: list[Any]) -> dict[str, Any]:
    body = fx.list_body("rest-areas")
    body["data"]["items"] = items
    return body


async def _rest_layer(items: list[Any]) -> Any:
    handler, _ = _by_dataset({"rest-areas": httpx.Response(200, json=_rest_list_body(items))})
    (result,) = await transport_layers.markers_in_bounds(
        _client(handler), bbox=(126.0, 36.0, 128.0, 38.0), layers=["rest_area"], limit=100
    )
    return result


def _plain_rest(i: int, fuel_prices: Any) -> dict[str, Any]:
    return {**fx.item("rest-areas"), "feature_id": f"rest-{i}", "fuel_prices": fuel_prices}


async def test_list_shape_rest_areas_stay_ok_through_the_layer() -> None:
    result = await _rest_layer(
        [_plain_rest(0, [_station("옥천(부산)주유소", "부산", 1689)]), _plain_rest(1, [])]
    )
    assert result.status == "ok"
    assert [len(i.fuel_prices) for i in result.items] == [1, 0]


# ── 계약 위반 항목 강등 규칙(모든 레이어): 전부 어김, 또는 3개 이상이면서 절반 초과 ─────────────────────

_LAYER_DATASET: dict[str, str] = {
    "fuel_station": "fuel-stations",
    "rest_area": "rest-areas",
    "highway_incident": "highway-incidents",
}
# 레이어마다 필수 필드 하나를 지운 항목이 "계약 위반"이다.
_REQUIRED_FIELD: dict[str, str] = {
    "fuel_station": "name",
    "rest_area": "name",
    "highway_incident": "title",
}


def _layer_item(layer: str, i: int, *, bad: bool) -> dict[str, Any]:
    raw = {**fx.item(_LAYER_DATASET[layer]), "feature_id": f"{layer}-{i}"}
    if bad:
        del raw[_REQUIRED_FIELD[layer]]
    return raw


def _layer_page(layer: str, *, bad: int, good: int, start: int = 0) -> dict[str, Any]:
    body = fx.list_body(_LAYER_DATASET[layer])
    body["data"]["items"] = [_layer_item(layer, start + i, bad=True) for i in range(bad)] + [
        _layer_item(layer, start + 100 + i, bad=False) for i in range(good)
    ]
    return body


async def _viewport(layer: str, body: dict[str, Any]) -> Any:
    handler, _ = _by_dataset({_LAYER_DATASET[layer]: httpx.Response(200, json=body)})
    (result,) = await transport_layers.markers_in_bounds(
        _client(handler),
        bbox=(126.0, 36.0, 128.0, 38.0),
        layers=[layer],  # type: ignore[list-item]
        limit=100,
    )
    return result


@pytest.mark.parametrize("layer", ["fuel_station", "rest_area", "highway_incident"])
@pytest.mark.parametrize(("bad", "good"), [(1, 2), (2, 1), (1, 1), (2, 2)])
async def test_few_bad_items_are_skipped_and_layer_stays_ok(
    layer: str, bad: int, good: int
) -> None:
    """1/3·2/3·1/2·2/4 — 수가 적으면 항목 문제다. 남은 항목으로 `ok`."""
    result = await _viewport(layer, _layer_page(layer, bad=bad, good=good))
    assert result.status == "ok", result
    assert [i.feature_id for i in result.items] == [f"{layer}-{100 + i}" for i in range(good)]


@pytest.mark.parametrize("layer", ["fuel_station", "rest_area", "highway_incident"])
@pytest.mark.parametrize(("bad", "good"), [(1, 0), (2, 0), (3, 2), (4, 1), (5, 0)])
async def test_all_or_mass_bad_items_degrade_the_layer(
    layer: str, bad: int, good: int, caplog: pytest.LogCaptureFixture
) -> None:
    """1/1·2/2(전부)·3/5·4/5·5/5(3개 이상 + 절반 초과) — 계약 어긋남. `ok` + 빈/몇 개가 아니라 강등."""
    import logging

    with caplog.at_level(logging.WARNING, logger=transport_layers.logger.name):
        result = await _viewport(layer, _layer_page(layer, bad=bad, good=good))
    assert (result.status, result.reason) == ("unavailable", "UPSTREAM_CONTRACT")
    assert result.items == []
    # 경보 훅 — 계약 어긋남 강등은 ERROR다.
    alerts = [r for r in caplog.records if r.getMessage() == "transport.layer_unavailable"]
    assert [(r.levelno, r.__dict__["reason"]) for r in alerts] == [
        (logging.ERROR, "UPSTREAM_CONTRACT")
    ]


async def test_three_of_six_is_not_a_majority_and_stays_ok() -> None:
    result = await _viewport("fuel_station", _layer_page("fuel_station", bad=3, good=3))
    assert result.status == "ok" and len(result.items) == 3


async def test_not_loaded_layer_is_logged_as_warning_not_alert(
    caplog: pytest.LogCaptureFixture,
) -> None:
    import logging

    handler, _ = _by_dataset(
        {
            "fuel-stations": httpx.Response(
                503, json=fx.problem_body(503, "TRANSPORT_STATE_NOT_LOADED")
            )
        }
    )
    with caplog.at_level(logging.WARNING, logger=transport_layers.logger.name):
        await transport_layers.markers_in_bounds(
            _client(handler), bbox=(126.0, 36.0, 128.0, 38.0), layers=["fuel_station"], limit=10
        )
    alerts = [r for r in caplog.records if r.getMessage() == "transport.layer_unavailable"]
    assert [r.levelno for r in alerts] == [logging.WARNING]


def _legacy_pages(pages: list[dict[str, Any]]) -> Handler:
    """이전 Transport(405) fallback — 근처 GET마다 다음 페이지를 준다(기준 장소가 멀어 조회가 여러 번)."""
    queue = list(pages)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=queue.pop(0))

    return _legacy_map(handler)


def _near_layer_page(layer: str, *, bad: int, good: int, start: int) -> dict[str, Any]:
    body = _layer_page(layer, bad=bad, good=good, start=start)
    for raw in body["data"]["items"]:
        raw["coord"] = {"lon": 127.0, "lat": 37.5}
    return body


@pytest.mark.parametrize("layer", ["fuel_station", "highway_incident"])
async def test_near_path_sums_skipped_across_queries_before_deciding(layer: str) -> None:
    """반경 조회는 조회(페이지)마다가 아니라 레이어 전체로 판단한다 — 2/2 실패 조회 + 3/3 정상 조회 = 2/5 → ok."""
    pages = [
        _near_layer_page(layer, bad=2, good=0, start=0),
        _near_layer_page(layer, bad=0, good=3, start=10),
    ]
    results = await transport_layers.markers_near_points(
        _client(_legacy_pages(pages)),
        points=[(127.0, 37.5), (127.0, 37.9)],  # 2 km보다 멀어 옛 경로에서 조회 두 번
        layers=[layer],  # type: ignore[list-item]
        limit=50,
    )
    assert results[0].status == "ok"
    assert len(results[0].items) == 3


@pytest.mark.parametrize("layer", ["fuel_station", "highway_incident"])
async def test_near_path_degrades_when_the_sum_is_a_mass_failure(layer: str) -> None:
    """조회 하나씩은 2/3(ok)이지만 합은 4/6 — 3개 이상 + 절반 초과라 강등."""
    pages = [
        _near_layer_page(layer, bad=2, good=1, start=0),
        _near_layer_page(layer, bad=2, good=1, start=10),
    ]
    results = await transport_layers.markers_near_points(
        _client(_legacy_pages(pages)),
        points=[(127.0, 37.5), (127.0, 37.9)],
        layers=[layer],  # type: ignore[list-item]
        limit=50,
    )
    assert (results[0].status, results[0].reason) == ("unavailable", "UPSTREAM_CONTRACT")


# Map #1604(ADR-136) `RestAreaOut` 한 행 그대로 — `fuel_link`·전체 `RestAreaFuelPriceState` 목록(양방향 휴게소 두 주유소).
# 이름·코드는 Transport 골든 `tests/unit/golden/kor-travel-transport/rest-area-fuel-link-20261202.json`의 옥천 행이다.
_REST_AREA_OUT_1604: dict[str, Any] = {
    "feature_id": "f_x_place_okcheon0000000000",
    "kind": "place",
    "category": "06040101",
    "marker_icon": "fast-food",
    "marker_color": "P-06",
    "name": "옥천휴게소",
    "natural_key": "옥천휴게소::::",
    "coord": {"lon": 127.5683, "lat": 36.2942},
    "address": {"road": "충북 옥천군 옥천읍", "jibun": None, "bjd_code": None},
    "route_name": "경부선",
    "direction": None,
    "phone": None,
    "has_gas_station": True,
    "has_lpg_station": True,
    "has_ev_charger": True,
    "distance_m": None,
    "fuel_link": {
        "method": "name_route_code",
        "confidence": 1.0,
        "station_codes": ["000028", "000027"],
        "candidates": [],
    },
    "fuel_prices": [
        {
            "feature_id": "f_x_price_okcheon_busan000000",
            "kind": "price",
            "service_area_code": "B00013",
            "service_area_name": "옥천(부산)주유소",
            "std_rest_code": "000028",
            "route_code": "0010",
            "route_name": "경부선",
            "direction": "부산",
            "address": "충북 옥천군 옥천읍",
            "phone": "043-731-5900",
            "oil_company": "SK에너지",
            "gasoline_price": 1739,
            "diesel_price": 1629,
            "lpg_price": 1125,
            "unit": "KRW/L",
            "observed_at": "2026-12-02T07:26:55.762012Z",
        },
        {
            "feature_id": "f_x_price_okcheon_seoul000000",
            "kind": "price",
            "service_area_code": "B00014",
            "service_area_name": "옥천(서울)주유소",
            "std_rest_code": "000027",
            "route_code": "0010",
            "route_name": "경부선",
            "direction": "서울",
            "address": "충북 옥천군 옥천읍",
            "phone": None,
            "oil_company": "SK에너지",
            "gasoline_price": 1739,
            "diesel_price": None,
            "lpg_price": None,
            "unit": "KRW/L",
            "observed_at": "2026-12-02T07:26:55.762012Z",
        },
    ],
}


async def test_real_1604_rest_area_row_goes_through_items() -> None:
    body = fx.list_body("rest-areas")
    body["data"]["items"] = [copy.deepcopy(_REST_AREA_OUT_1604)]
    result = await _viewport("rest_area", body)
    assert result.status == "ok"
    (item,) = result.items
    assert isinstance(item, RestAreaItem)
    assert [
        (p.service_area_name, p.direction, p.gasoline_price, p.diesel_price)
        for p in item.fuel_prices
    ] == [
        ("옥천(부산)주유소", "부산", 1739, 1629),
        ("옥천(서울)주유소", "서울", 1739, None),
    ]
    # 소비하지 않는 Transport 필드(fuel_link·std_rest_code·route_code 등)는 PinVi 응답으로 새지 않는다.
    dumped = item.model_dump(mode="json")
    assert "fuel_link" not in dumped
    assert "std_rest_code" not in dumped["fuel_prices"][0]


@pytest.mark.parametrize("dataset", ["rest-areas", "fuel-stations"])
async def test_separate_menu_recommendations(dataset: str) -> None:
    body = fx.detail_body(dataset)
    data = body["data"]
    food = data["food"] if dataset == "rest-areas" else data["rest_area_food"]["rest_area"]
    food["menus"] = food["featured"]
    name = food["menus"][0]["name"]
    expected = [{"name": "쌀도넛", "matched": False}, {"name": name, "matched": True}]
    food["menu_recommendations"] = [
        *expected,
        {"name": "반대편 국밥", "matched": True},
        {"name": "오류", "matched": "false"},
        {"name": name, "matched": False},
    ]
    handler, _ = _by_dataset({dataset: httpx.Response(200, json=body)})
    if dataset == "rest-areas":
        detail = await transport_layers.detail(_client(handler), "rest_area", fx.REST_AREA_ID)
    else:
        detail = await transport_layers.detail(_client(handler), "fuel_station", fx.FUEL_STATION_ID)
    assert detail.food is not None
    assert detail.food.model_dump()["menu_recommendations"] == expected
    assert detail.food.recommended_menus == [name]


@pytest.mark.parametrize("dataset", ["rest-areas", "fuel-stations"])
def test_menu_guidance_only_hides_even_web_picks(dataset: str) -> None:
    data = fx.detail_body(dataset)["data"]
    raw = data["food"] if dataset == "rest-areas" else data["rest_area_food"]["rest_area"]
    raw.update(
        menu_count=1,
        menus=[{"name": "매장 안내", "price": 0}],
        menu_recommendations=[
            {"name": "군밤", "matched": False},
            {"name": "매장 안내", "matched": True},
        ],
        recommended_menus=["매장 안내"],
    )
    food = transport_layers._food("rest_area" if dataset == "rest-areas" else "fuel_station", data)
    assert food is not None and food.menus[0].price == 0
    assert food.menu_recommendations == []
    assert food.recommended_menus == []


def test_menu_guidance_and_picks_use_nfc_keys_and_keep_official_names() -> None:
    raw = fx.detail_body("rest-areas")["data"]["food"]
    official = unicodedata.normalize("NFD", "우동")
    raw["menus"] = [
        {"name": "매장 안내", "price": 0},
        {"name": "우동", "price": 0},
        {"name": official, "price": None},
        {"name": "국밥", "price": 7000},
    ]
    raw["menu_recommendations"] = [
        {"name": unicodedata.normalize("NFD", "매장 안내"), "matched": False},
        {"name": "우동", "matched": False},
        {"name": "우동", "matched": True},
        {"name": official, "matched": True},
        {"name": "군밤", "matched": False},
        {"name": unicodedata.normalize("NFD", "군밤"), "matched": False},
        {"name": unicodedata.normalize("NFD", "국밥"), "matched": True},
    ]
    food = RestAreaFood.model_validate(raw)
    assert food.model_dump()["menu_recommendations"] == [
        {"name": official, "matched": True},
        {"name": "군밤", "matched": False},
        {"name": "국밥", "matched": True},
    ]
    assert food.recommended_menus == [official, "국밥"]
    raw["recommended_menus"] = ["우동", official, unicodedata.normalize("NFD", "매장 안내")]
    raw["menu_recommendations"] = []
    assert RestAreaFood.model_validate(raw).recommended_menus == []
    del raw["menu_recommendations"]
    assert RestAreaFood.model_validate(raw).recommended_menus == [official]


def test_trip_points_keep_pinvi_bounds_and_deduplication() -> None:
    from fastapi import HTTPException

    from app.api.v1.transport import _parse_points

    assert _parse_points("124,33;132,43;124.0000001,33") == [(124, 33), (132, 43)]
    for raw in ("nan,37", "127,inf", "123.9,37", "127,43.1", "181,34"):
        with pytest.raises(HTTPException) as caught:
            _parse_points(raw)
        assert caught.value.status_code == 400


async def test_status_uses_transport_only_and_never_returns_credentials(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    app = FastAPI()
    app.include_router(transport_router)
    app.dependency_overrides[get_db] = lambda: None
    app.dependency_overrides[get_current_user_id] = lambda: "user"
    seen = []

    def status(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "transport.test"
        assert request.url.path == "/v1/service/transport/status"
        assert request.headers["X-Kor-Travel-Transport-Service-Token"] == "test-only"
        assert "X-Kor-Travel-Map-Service-Token" not in request.headers
        seen.append(request)
        if len(seen) > 1:
            return httpx.Response(404, json={"detail": "test-only"})
        return httpx.Response(200, json=fx.status_body(fuel_loaded=True))

    async with (
        httpx.AsyncClient(
            base_url="http://transport.test", transport=httpx.MockTransport(status)
        ) as upstream,
        httpx.AsyncClient(
            base_url="http://pinvi.test", transport=httpx.ASGITransport(app=app)
        ) as client,
    ):
        app.state.kor_travel_transport_client = KorTravelTransportClient(
            upstream, service_token="test-only"
        )
        monkeypatch.setattr(settings, "pinvi_kor_travel_map_transport_enabled", False)
        assert (await client.get("/transport/status")).json()["data"] == {
            "enabled": False,
            "layers": [],
        }
        assert not seen
        monkeypatch.setattr(settings, "pinvi_kor_travel_map_transport_enabled", True)
        data = (await client.get("/transport/status")).json()["data"]
        assert (
            data["enabled"]
            and len(data["layers"]) == 4
            and all(layer["available"] for layer in data["layers"])
        )
        response = await client.get("/transport/status")
        assert response.status_code == 200 and "test-only" not in response.text
        assert all(not layer["available"] for layer in response.json()["data"]["layers"])
        app.state.kor_travel_transport_client = None
        result = (await client.get("/transport/status")).json()["data"]
        assert all(not layer["available"] for layer in result["layers"])
        assert len(seen) == 2


@pytest.mark.parametrize("suffix", ["한", "\x00", "\x7f"])
async def test_invalid_transport_header_degrades_before_send(
    suffix: str, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    from unittest.mock import AsyncMock

    from app.clients.kor_travel_transport import create_kor_travel_transport_client
    from app.core.config import Settings
    from app.middleware.api_call_logging import ApiCallLoggingClient

    prefix = "synthetic-header-" * 2
    configured = Settings(
        _env_file=None,
        pinvi_kor_travel_transport_base_url="https://transport.test",
        pinvi_kor_travel_transport_service_token=prefix + suffix,
    )
    send = AsyncMock(side_effect=AssertionError("전송 금지"))
    monkeypatch.setattr(ApiCallLoggingClient, "send", send)
    monkeypatch.setattr(settings, "pinvi_kor_travel_map_transport_enabled", True)
    app = FastAPI()
    app.include_router(transport_router)
    app.dependency_overrides[get_db] = lambda: None
    app.dependency_overrides[get_current_user_id] = lambda: "user"
    upstream = create_kor_travel_transport_client(configured)
    assert upstream is not None
    app.state.kor_travel_transport_client = upstream
    try:
        async with httpx.AsyncClient(
            base_url="http://pinvi.test", transport=httpx.ASGITransport(app=app)
        ) as client:
            for path in (
                "/transport/status",
                "/transport/markers-in-bounds?bbox=126,37,127,38&zoom=12",
                "/transport/markers-near?points=127,37",
            ):
                response = await client.get(path)
                assert response.status_code == 200
                layers = response.json()["data"]["layers"]
                assert layers and all(row["reason"] == "UPSTREAM_AUTH" for row in layers)
                assert prefix not in response.text
            detail = await client.get(f"/transport/fuel-stations/{fx.FUEL_STATION_ID}")
            assert detail.status_code == 503
            assert detail.json()["detail"]["code"] == "TRANSPORT_UNAVAILABLE"
            assert prefix not in detail.text
    finally:
        await upstream.aclose()
    send.assert_not_called()
    assert prefix not in caplog.text
