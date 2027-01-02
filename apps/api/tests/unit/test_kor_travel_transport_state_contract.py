"""Transport 상태 13경로와 여객선 항구 세 경로의 호환 기준. Transport docs/openapi.json에서 추출한 스냅샷과 대조한다."""

from __future__ import annotations

import inspect
import json
import re
from contextlib import suppress
from datetime import date, datetime
from pathlib import Path
from typing import Any

import httpx
import pytest
from pydantic import BaseModel

from app.api.v1.transport import _MAX_LIMIT
from app.clients import kor_travel_transport_ferry, kor_travel_transport_state
from app.clients.kor_travel_transport import KorTravelTransportClient, KorTravelTransportError
from app.clients.kor_travel_transport_ferry import FerryPort
from app.clients.kor_travel_transport_state import TransportStateClient
from app.core.time import KST
from app.schemas.transport import (
    PRICE_HISTORY_REASONS,
    AirportItem,
    FerryDeparture,
    FerryDestination,
    FerryFacility,
    FerryMonthly,
    FerryNotice,
    FerryRoute,
    FerryRouteStop,
    FerryService,
    FerrySupplementResponse,
    FerrySupplementTimes,
    FerryTimetableResponse,
    FuelPrice,
    FuelPriceHistoryPoint,
    FuelStationItem,
    HighwayIncidentItem,
    MenuRecommendation,
    RestAreaFood,
    RestAreaFuelPrices,
    RestAreaItem,
    RestAreaMenuItem,
    TransportAddress,
    TransportCoord,
    TransportFreshness,
)
from app.services.transport_layers import (
    LAYER_DATASET_PATH,
    LAYER_STATE_DATASET,
    NEAR_BATCH_DATASET_PATH,
    NEAR_BATCH_SLACK_M,
    NEAR_MAX_POINTS,
    NEAR_RADIUS_M,
    PRODUCT_CODE_BY_KEY,
)
from tests import transport_state_fixtures as fx
from tests.openapi_subset import json_types as _json_types
from tests.openapi_subset import schema_errors as _errors

_SNAPSHOT = Path(__file__).resolve().parent.parent / "contract" / "transport-state-v1.json"


@pytest.fixture(scope="module")
def spec() -> dict[str, Any]:
    snapshot: dict[str, Any] = json.loads(_SNAPSHOT.read_bytes())
    return snapshot


_LIST_QUERY = {
    "cursor",
    "limit",
    "lon",
    "lat",
    "radius_m",
    "min_lon",
    "min_lat",
    "max_lon",
    "max_lat",
}
_EXPECTED_QUERY: dict[str, set[str]] = {
    **{f"/v1/service/transport/{d}": _LIST_QUERY for d in LAYER_DATASET_PATH.values()},
    **{f"/v1/service/transport/{d}/{{feature_id}}": set() for d in LAYER_DATASET_PATH.values()},
    "/v1/service/transport/fuel-stations/{feature_id}/price-history": {
        "product_code",
        "since",
        "until",
        "limit",
        "cursor",  # Transport ADR-114 D6 T4 — PinVi는 보내지 않는다(첫 페이지만 읽는다)
    },
    "/v1/service/transport/status": set(),
    "/v1/service/transport/fuel-stations/unobserved": set(),
    "/v1/service/transport/ferry-ports": _LIST_QUERY,
    "/v1/service/transport/ferry-ports/{port_key}/timetable": {"date"},
    "/v1/service/transport/ferry-ports/{port_key}/supplement": set(),
    # Transport T-READ-04 묶음 근처 조회 — POST 본문만, query 없음.
    **{f"/v1/service/transport/{d}/near-batch": set() for d in NEAR_BATCH_DATASET_PATH.values()},
}


async def _sent_queries() -> dict[str, set[str]]:
    """client를 MockTransport로 실제 호출해 **나간** query 키를 경로별로 모은다(손으로 적은 표가 아니다)."""
    sent, _bodies = await _sent_requests()
    return sent


async def _sent_requests() -> tuple[dict[str, set[str]], dict[str, Any]]:
    """나간 (경로별 query 키, 경로별 JSON 본문)."""
    sent: dict[str, set[str]] = {}
    bodies: dict[str, Any] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.host == "transport.test"
        assert request.headers["X-Kor-Travel-Transport-Service-Token"] == "t"
        assert "X-Kor-Travel-Map-Service-Token" not in request.headers
        assert request.method == ("POST" if request.url.path.endswith("/near-batch") else "GET")
        sent.setdefault(request.url.path, set()).update(request.url.params.keys())
        if request.content:
            bodies[request.url.path] = json.loads(request.content)
        return httpx.Response(200, json={"data": {}, "meta": {"duration_ms": 0}})

    transport = KorTravelTransportClient(
        httpx.AsyncClient(base_url="http://transport.test", transport=httpx.MockTransport(handler)),
        service_token="t",
    )
    client = TransportStateClient(transport)
    # 빈 응답이라 읽기는 실패한다. 나간 요청만 본다.
    with suppress(KorTravelTransportError):
        await kor_travel_transport_ferry.read_ferry_ports(transport)
    with suppress(KorTravelTransportError):
        await kor_travel_transport_ferry.read_ferry_timetable(transport, "p1", date(2026, 12, 23))
    with suppress(KorTravelTransportError):
        await kor_travel_transport_ferry.read_ferry_supplement(transport, "p1")
    await client.status()
    await client.unobserved_fuel_stations()
    for dataset in LAYER_DATASET_PATH.values():
        await client.detail(dataset, "f1")
        await client.list_items(dataset, bbox=(126.0, 37.0, 127.0, 38.0), limit=10)
        await client.list_items(dataset, near=(126.5, 37.5, 1000.0), limit=10)
        await client.list_items(dataset, cursor="c", limit=10)
    await client.fuel_price_history(
        "f1", product_code="B027", since=datetime(2026, 10, 1, tzinfo=KST), limit=5
    )
    for layer, near_dataset in NEAR_BATCH_DATASET_PATH.items():
        await client.near_batch(
            near_dataset,
            points=[(126.5, 37.5)] * NEAR_MAX_POINTS,
            radius_m=float(NEAR_RADIUS_M[layer] + NEAR_BATCH_SLACK_M),
            limit=_MAX_LIMIT,
        )
    return sent, bodies


def _operation(spec: dict[str, Any], path: str) -> dict[str, Any]:
    """경로의 유일한 operation(transport 표면은 경로마다 method 하나 — GET 또는 near-batch POST)."""
    item = spec["paths"][path]
    ops = [item[m] for m in ("get", "post", "put", "patch", "delete") if m in item]
    assert len(ops) == 1, path
    op: dict[str, Any] = ops[0]
    return op


def _query_names(spec: dict[str, Any], path: str) -> set[str]:
    op = _operation(spec, path)
    return {p["name"] for p in op.get("parameters", []) if p["in"] == "query"}


def _template(path: str) -> str:
    return path.replace("/f1", "/{feature_id}").replace("/p1/", "/{port_key}/")


async def test_transport_query_parameters_are_pinned(spec: dict[str, Any]) -> None:
    transport_paths = {p for p in spec["paths"] if p.startswith("/v1/service/transport")}
    assert transport_paths == set(_EXPECTED_QUERY), "Transport 경로 집합이 바뀌었다"
    for path, expected in _EXPECTED_QUERY.items():
        assert _query_names(spec, path) == expected, path
    sent = await _sent_queries()
    assert {_template(path) for path in sent} == transport_paths
    for path, keys in sent.items():
        assert keys <= _query_names(spec, _template(path)), (path, keys)


def test_product_code_mapping_matches_vendored_spec(spec: dict[str, Any]) -> None:
    """Transport는 길이만 명시하므로 기존 유종 표와 실제 query 제약을 모두 확인한다."""
    op = spec["paths"]["/v1/service/transport/fuel-stations/{feature_id}/price-history"]["get"]
    (param,) = [p for p in op["parameters"] if p["name"] == "product_code"]
    assert PRODUCT_CODE_BY_KEY == {
        "gasoline": "B027",
        "diesel": "D047",
        "premium_gasoline": "B034",
        "kerosene": "C004",
        "lpg": "K015",
    }
    for code in PRODUCT_CODE_BY_KEY.values():
        assert not _errors(spec, param["schema"], code, "$")


def test_client_module_requests_exactly_the_transport_paths(spec: dict[str, Any]) -> None:
    """client 소스의 경로 리터럴 = vendored transport 경로 전체(빠진 경로 = 검사 구멍, 남은 것 = 죽은 핀)."""
    source = "".join(
        Path(inspect.getsourcefile(module) or "").read_text(encoding="utf-8")
        for module in (kor_travel_transport_state, kor_travel_transport_ferry)
    )
    requested = set(re.findall(r'"(/v1/[^"]*)"', source))
    transport_paths = {p for p in spec["paths"] if p.startswith("/v1/service/transport")}
    assert requested == transport_paths


async def test_near_batch_request_body_matches_transport_schema(spec: dict[str, Any]) -> None:
    """PinVi가 실제로 보낸 묶음 본문(상한까지 채움)이 Transport ``NearBatch``를 통과하고 상한이 맞는다."""
    _sent, bodies = await _sent_requests()
    schemas = spec["components"]["schemas"]
    request_schema = schemas["NearBatch"]
    for layer, near_dataset in NEAR_BATCH_DATASET_PATH.items():
        path = f"/v1/service/transport/{near_dataset}/near-batch"
        op = spec["paths"][path]["post"]
        assert op["requestBody"]["content"]["application/json"]["schema"] == {
            "$ref": "#/components/schemas/NearBatch"
        }
        # 응답은 같은 dataset의 목록 응답과 같은 schema다 — PinVi가 같은 해석기를 쓴다.
        list_op = spec["paths"][f"/v1/service/transport/{near_dataset}"]["get"]
        assert (
            op["responses"]["200"]["content"]["application/json"]["schema"]
            == list_op["responses"]["200"]["content"]["application/json"]["schema"]
        )
        body = bodies[path]
        errors = _errors(spec, {"$ref": "#/components/schemas/NearBatch"}, body, "$")
        assert errors == [], errors
        assert body["radius_m"] <= request_schema["properties"]["radius_m"]["maximum"], layer
    assert NEAR_MAX_POINTS == request_schema["properties"]["points"]["maxItems"]
    assert _MAX_LIMIT == request_schema["properties"]["limit"]["maximum"]
    assert set(LAYER_DATASET_PATH[layer] for layer in NEAR_BATCH_DATASET_PATH) == set(
        NEAR_BATCH_DATASET_PATH.values()
    )


def test_pinvi_limit_matches_transport_cap(spec: dict[str, Any]) -> None:
    for dataset in LAYER_DATASET_PATH.values():
        params = spec["paths"][f"/v1/service/transport/{dataset}"]["get"]["parameters"]
        limit = next(p for p in params if p["name"] == "limit")
        assert limit["schema"]["maximum"] == _MAX_LIMIT


def test_price_history_reasons_match_transport_enum(spec: dict[str, Any]) -> None:
    """PinVi가 아는 이유 = Transport `PriceHistoryBlock.reason` enum(모르는 값은 `upstream_contract`로 접힌다 — 새 이유가
    조용히 접히지 않게 exact로 핀한다)."""
    reason = spec["components"]["schemas"]["PriceHistoryBlock"]["properties"]["reason"]
    [enum] = [branch["enum"] for branch in reason["anyOf"] if "enum" in branch]
    assert set(PRICE_HISTORY_REASONS) == set(enum)
    assert len(PRICE_HISTORY_REASONS) == len(enum)


def test_status_dataset_names_are_pinned() -> None:
    """OpenAPI에서 `dataset`은 그냥 문자열이라 계약으로 검증할 수 없다 — Map
    `providers/kor_travel_transport_state.py`(e9d0e53c)의 이름을 여기 핀한다. Transport가 이름을 바꾸면 상태가
    레이어마다 `UPSTREAM_CONTRACT`로 보이므로(조용한 오답은 아니다) 그때 이 표와 함께 고친다.
    """
    assert LAYER_STATE_DATASET == {
        "fuel_station": "transport.fuel_stations",
        "rest_area": "transport.rest_areas",
        "highway_incident": "transport.highway_incidents",
        "airport": "transport.airports",
    }


_MODEL_SCHEMAS: list[tuple[type[BaseModel], str, set[str]]] = [
    # (PinVi 모델, Transport schema, PinVi가 붙이는 필드)
    (FuelStationItem, "FuelStationOut", {"layer"}),
    (RestAreaItem, "RestAreaOut", {"layer"}),
    (HighwayIncidentItem, "HighwayIncidentOut", {"layer"}),
    (AirportItem, "AirportOut", {"layer"}),
    (TransportCoord, "StateCoordinate", set()),
    (TransportAddress, "StateAddress", set()),
    (TransportFreshness, "TransportFreshness", set()),
    (FuelPrice, "FuelPriceState", set()),
    (RestAreaFuelPrices, "RestAreaFuelPriceState", set()),
    (RestAreaFood, "RestAreaFoodState", {"paired_distance_m"}),
    (RestAreaMenuItem, "RestAreaMenuItemState", set()),
    (MenuRecommendation, "RestAreaMenuRecommendationState", set()),
    (FuelPriceHistoryPoint, "PriceHistoryPoint", set()),
    (FerryPort, "FerryPortOut", set()),
    (FerryTimetableResponse, "FerryTimetableData", set()),
    (FerryDeparture, "FerryDeparture", set()),
    (FerryDestination, "FerryDestination", set()),
    (FerryNotice, "FerryNotice", set()),
    (FerrySupplementResponse, "FerrySupplementData", set()),
    (FerrySupplementTimes, "FerrySupplementTimes", set()),
    (FerryRoute, "FerryRouteOut", set()),
    (FerryService, "FerryServiceOut", set()),
    (FerryRouteStop, "FerryRouteStopOut", set()),
    (FerryMonthly, "FerryMonthlyOut", set()),
    (FerryFacility, "FerryFacilityOut", set()),
]


@pytest.mark.parametrize(("model", "schema_name", "local"), _MODEL_SCHEMAS)
def test_consumed_fields_exist_and_required_matches(
    spec: dict[str, Any], model: type[BaseModel], schema_name: str, local: set[str]
) -> None:
    schema = spec["components"]["schemas"][schema_name]
    properties = set(schema["properties"])
    required = set(schema.get("required", []))
    for name, field in model.model_fields.items():
        if name in local:
            continue
        assert name in properties, f"{schema_name}에 {name}이 없다"
        if field.is_required():
            assert name in required, f"{schema_name}.{name}은 Transport에서 required가 아니다"
        # 타입: Transport가 보낼 수 있는 JSON 타입 ⊆ PinVi가 받는 타입(null·number 확장 포함).
        ours = _json_types(model.model_json_schema(), model.model_json_schema()["properties"][name])
        theirs = _json_types(spec, properties_schema(schema, name))
        assert theirs <= ours, f"{schema_name}.{name}: Transport {theirs} ⊄ PinVi {ours}"


def test_ferry_timetable_states_are_all_known(spec: dict[str, Any]) -> None:
    theirs = spec["components"]["schemas"]["FerryTimetableData"]["properties"]["status"]["enum"]
    ours = FerryTimetableResponse.model_json_schema()["properties"]["status"]["enum"]
    assert set(ours) == set(theirs)


def test_ferry_forecast_states_are_all_known(spec: dict[str, Any]) -> None:
    theirs = spec["components"]["schemas"]["FerryDeparture"]["properties"]["forecast_status"]
    ours = FerryDeparture.model_json_schema()["properties"]["forecast_status"]
    assert set(ours["enum"]) == set(theirs["enum"])


def properties_schema(schema: dict[str, Any], name: str) -> dict[str, Any]:
    prop: dict[str, Any] = schema["properties"][name]
    return prop


def test_type_check_catches_a_narrowed_field(spec: dict[str, Any]) -> None:
    """타입 대조가 실제로 빨개지는지 — Transport가 null을 허용하는데 PinVi가 str만 받는 경우."""
    nullable_map = {"anyOf": [{"type": "string"}, {"type": "null"}]}
    assert not _json_types(spec, nullable_map) <= _json_types(spec, {"type": "string"})


# ── fixture 검증기(`tests/openapi_subset.py`) ───────────────────────────────


def test_validator_rejects_a_broken_fixture(spec: dict[str, Any]) -> None:
    """검증기가 실제로 잡는지 — 항진명제 게이트 방지."""
    broken = fx.list_body("fuel-stations")
    del broken["data"]["items"][0]["prices"]
    broken["data"]["items"][0]["unexpected"] = 1
    errors = _errors(spec, {"$ref": "#/components/schemas/FuelStationListResponse"}, broken, "$")
    assert any("prices: required 누락" in e for e in errors)
    assert any("unexpected: 선언되지 않은 필드" in e for e in errors)


@pytest.mark.parametrize(("name", "body"), sorted(fx.all_fixtures().items()))
def test_fixture_matches_vendored_schema(spec: dict[str, Any], name: str, body: Any) -> None:
    schema_name = fx.RESPONSE_SCHEMAS[name]
    errors = _errors(spec, {"$ref": f"#/components/schemas/{schema_name}"}, body, "$")
    assert errors == [], errors


def test_every_fixture_has_a_schema() -> None:
    assert set(fx.all_fixtures()) == set(fx.RESPONSE_SCHEMAS)


@pytest.mark.parametrize("dataset", ["rest-areas", "fuel-stations"])
def test_recommendations_follow_the_service_detail_schema(
    spec: dict[str, Any], dataset: str
) -> None:
    """두 상세 응답에서 같은 휴게소 먹거리 계약을 사용한다."""
    body = fx.detail_body(dataset)
    data = body["data"]
    food = data["food"] if dataset == "rest-areas" else data["rest_area_food"]["rest_area"]
    food["menus"] = food["featured"]
    official = food["menus"][0]["name"]
    food["menu_recommendations"] = [
        {"name": "찰옥수수", "matched": False},
        {"name": official, "matched": True},
    ]
    food["recommended_menus"] = [official]
    parsed = RestAreaFood.model_validate(food)
    ranked_items = [item.model_dump() for item in parsed.menu_recommendations]
    assert ranked_items == food["menu_recommendations"]
    assert parsed.recommended_menus == [official]
    schema = fx.RESPONSE_SCHEMAS[f"detail:{dataset}"]
    assert not _errors(spec, {"$ref": f"#/components/schemas/{schema}"}, body, "$")
    source = spec["components"]["schemas"]["RestAreaFoodState"]
    assert "recommended_menus" not in source.get("required", [])
    assert "menu_recommendations" not in source.get("required", [])
    for model, reference in (
        (source, "#/components/schemas/RestAreaMenuRecommendationState"),
        (RestAreaFood.model_json_schema(), "#/$defs/MenuRecommendation"),
    ):
        ranked = model["properties"]["menu_recommendations"]
        assert ranked["type"] == "array"
        assert ranked["items"]["$ref"] == reference
        assert ranked["maxItems"] == 3
        field = model["properties"]["recommended_menus"]
        assert field["type"] == "array"
        assert field["items"]["type"] == "string"
        assert field["maxItems"] == 3
