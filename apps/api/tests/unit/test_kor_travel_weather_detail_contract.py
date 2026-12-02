"""kor-travel-weather service 상세 표면 계약 게이트 (PinVi ADR-086, weather ADR-107).

weather `46e67fcd`(2026-12-02 배포)의 `packages/kor-travel-weather-api/openapi.json`을 byte 그대로 vendor하고
(`contract/kor-travel-weather-detail-openapi.json`, SHA-256 핀) `/v1/service/weather/*`와 PinVi 쪽을 대조한다.
공개 표면 스냅샷(`kor-travel-weather-openapi.json`, `test_kor_travel_weather_contract.py`)과는 따로 둔다 — 그 게이트는
옛 커밋의 공개 경로 필드 집합을 등호로 묶고 있어, 이 PR이 재vendor하면 상세와 무관한 공개 경로 시험이 흔들린다.

1. **인증·경로·입력 상한** — service token 헤더 이름, 경로·메서드, `/resolve` query 이름(exact)과 좌표·반경 상한,
   배치 본문 키·`location_ids` 50·`daily_days` 1~14·`sections`/`forecast_styles` 값.
2. **필드** — PinVi 해석 모델(`weather_map_state.py` + `weather_detail.py`)이 읽는 필드가 weather schema properties에
   있고, 모델에서 필수인 필드는 weather에서도 required다. Map 전용 `feature_id`는 모델에서 선택이어야 한다.
3. **fixture** — `tests/weather_detail_fixtures.py`의 대표 본문이 vendored schema에 맞고 PinVi 모델로 해석된다.

weather 계약이 바뀌면: 스냅샷을 재vendor하고 `_UPSTREAM_COMMIT`·`_SNAPSHOT_SHA256`을 갱신한 뒤 이 시험을 돌린다.
"""

from __future__ import annotations

import hashlib
import json
import typing
from pathlib import Path
from typing import Any

import pytest
from pydantic import BaseModel

from app.clients import kor_travel_weather_detail as detail_client
from app.services import weather_detail as wd
from app.services import weather_map_state as st
from tests import weather_detail_fixtures as fx
from tests.openapi_subset import schema_errors

_SNAPSHOT = (
    Path(__file__).resolve().parent.parent / "contract" / "kor-travel-weather-detail-openapi.json"
)
_UPSTREAM_COMMIT = "46e67fcd24b5a24b3b1bbdb621cc399cf80031e9"
_SNAPSHOT_SHA256 = "8171954354bfbdeedeaf3d9ef35f24cfbdb7b8d0057dace00deceddf810a7d3c"
_PREFIX = "/v1/service/weather"


@pytest.fixture(scope="module")
def spec() -> dict[str, Any]:
    raw = _SNAPSHOT.read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    assert digest == _SNAPSHOT_SHA256, (
        f"kor-travel-weather-detail-openapi.json이 핀과 다릅니다(upstream {_UPSTREAM_COMMIT} 기준 재vendor 후"
        f" 상수도 갱신할 것): {digest}"
    )
    loaded: dict[str, Any] = json.loads(raw)
    return loaded


def _schema(spec: dict[str, Any], name: str) -> dict[str, Any]:
    schema: dict[str, Any] = spec["components"]["schemas"][name]
    return schema


def _ref_name(schema: dict[str, Any]) -> str:
    return str(schema["$ref"]).rsplit("/", 1)[-1]


# ── 1. 인증·경로·입력 상한 ─────────────────────────────────────────────────────────────────


def test_service_token_header_is_the_declared_security_scheme(spec: dict[str, Any]) -> None:
    scheme = spec["components"]["securitySchemes"]["ServiceReadToken"]
    assert scheme["in"] == "header"
    assert scheme["name"] == detail_client.SERVICE_TOKEN_HEADER
    for method, path in (
        ("post", f"{_PREFIX}/locations/batch"),
        ("get", f"{_PREFIX}/resolve"),
    ):
        assert spec["paths"][path][method]["security"] == [{"ServiceReadToken": []}]


def test_client_paths_exist_with_their_methods(spec: dict[str, Any]) -> None:
    assert detail_client._BATCH_PATH == f"{_PREFIX}/locations/batch"
    assert detail_client._RESOLVE_PATH == f"{_PREFIX}/resolve"
    assert "post" in spec["paths"][detail_client._BATCH_PATH]
    assert "get" in spec["paths"][detail_client._RESOLVE_PATH]
    # 503(`DETAIL_UNAVAILABLE`)·401·404는 선언된 응답이다 — client 오류 의미의 근거.
    for path, method in (
        (detail_client._BATCH_PATH, "post"),
        (detail_client._RESOLVE_PATH, "get"),
    ):
        assert {"200", "401", "404", "503"} <= set(spec["paths"][path][method]["responses"])


def test_resolve_query_names_and_bounds(spec: dict[str, Any]) -> None:
    params = {
        p["name"]: p["schema"]
        for p in spec["paths"][detail_client._RESOLVE_PATH]["get"]["parameters"]
    }
    assert set(params) == {"lat", "lon", "radius_m"}
    assert (params["lat"]["minimum"], params["lat"]["maximum"]) == detail_client.LAT_RANGE
    assert (params["lon"]["minimum"], params["lon"]["maximum"]) == detail_client.LON_RANGE
    assert params["radius_m"]["maximum"] == detail_client.MAX_RADIUS_M
    assert params["radius_m"]["exclusiveMinimum"] == 0


def test_batch_request_body_keys_and_limits(spec: dict[str, Any]) -> None:
    body = _schema(spec, "DetailBatchRequest")
    props = body["properties"]
    assert set(props) == {
        "location_ids",
        "sections",
        "forecast_styles",
        "forecast_from",
        "forecast_to",
        "daily_days",
    }
    assert body["required"] == ["location_ids"]
    assert props["location_ids"]["maxItems"] == detail_client.MAX_BATCH_IDS == wd.MAX_BATCH_IDS
    assert props["location_ids"]["minItems"] == 1
    assert props["daily_days"]["minimum"] == 1
    assert props["daily_days"]["maximum"] == detail_client.MAX_DAILY_DAYS


def _enum_of_array(spec: dict[str, Any], prop: dict[str, Any]) -> set[str]:
    for branch in prop.get("anyOf", [prop]):
        if branch.get("type") == "array":
            items = branch["items"]
            if "$ref" in items:
                items = _schema(spec, _ref_name(items))
            return set(items["enum"])
    raise AssertionError(f"배열 분기가 없다: {prop}")


def test_section_and_style_values_match(spec: dict[str, Any]) -> None:
    props = _schema(spec, "DetailBatchRequest")["properties"]
    assert _enum_of_array(spec, props["sections"]) == set(
        typing.get_args(detail_client.DetailSection)
    )
    assert _enum_of_array(spec, props["forecast_styles"]) == set(
        typing.get_args(detail_client.DetailForecastStyle)
    )


# ── 2. 필드 ────────────────────────────────────────────────────────────────────────────────

_MODEL_SCHEMAS: list[tuple[type[BaseModel], str]] = [
    (wd.DetailWeatherBundle, "DetailBundle"),
    (st.MapWeatherLocation, "DetailLocationOut"),
    (st.MapWeatherCoord, "DetailCoordinate"),
    (st.MapWeatherSource, "DetailSectionSource"),
    (st.MapWeatherFreshness, "DetailFreshness"),
    (st.MapWeatherCurrentSection, "DetailCurrentSection"),
    (st.MapWeatherObservation, "DetailObservation"),
    (st.MapWeatherForecastSections, "DetailForecastSections"),
    (st.MapWeatherForecastSection, "DetailForecastSection"),
    (st.MapWeatherForecastGroup, "DetailForecastGroup"),
    (st.MapWeatherDailySection, "DetailDailySection"),
    (st.MapWeatherDailySlot, "DetailDailySlotOut"),
    (st.MapWeatherSlotDelta, "DetailSlotDelta"),
    (wd.DetailWeatherBatch, "DetailBatchData"),
    (st.MapWeatherBatchMissing, "DetailBatchMissing"),
    (wd.DetailAlertSection, "DetailAlertSection"),
]


@pytest.mark.parametrize(("model", "schema_name"), _MODEL_SCHEMAS)
def test_model_fields_exist_and_required_match(
    spec: dict[str, Any], model: type[BaseModel], schema_name: str
) -> None:
    schema = _schema(spec, schema_name)
    props = set(schema.get("properties", {}))
    required = set(schema.get("required", []))
    for name, info in model.model_fields.items():
        if name not in props:
            # Map 전용 필드(`feature_id`, 위치 목록의 `observations`) — weather 응답에는 없으니 선택이어야 한다.
            assert not info.is_required(), (
                f"{model.__name__}.{name}는 weather에 없다 — 선택이어야 한다"
            )
            continue
        if info.is_required():
            assert name in required, (
                f"{model.__name__}.{name}는 필수인데 weather는 required가 아니다"
            )


def test_location_and_source_feature_id_are_optional() -> None:
    assert not st.MapWeatherLocation.model_fields["feature_id"].is_required()
    assert not st.MapWeatherSource.model_fields["feature_id"].is_required()


def test_section_status_values_are_pinned(spec: dict[str, Any]) -> None:
    expected = set(typing.get_args(st.SectionStatus))
    for name in ("DetailCurrentSection", "DetailForecastSection", "DetailDailySection"):
        assert set(_schema(spec, name)["properties"]["status"]["enum"]) == expected
    assert set(_schema(spec, "DetailAlertSection")["properties"]["status"]["enum"]) == {
        "ok",
        "unavailable",
    }


def test_alert_items_are_the_public_weather_value_shape(spec: dict[str, Any]) -> None:
    from app.clients.kor_travel_weather import _WEATHER_VALUE_FIELDS, _WEATHER_VALUE_REQUIRED

    items = _schema(spec, "DetailAlertSection")["properties"]["items"]["items"]
    value = _schema(spec, _ref_name(items))
    assert set(value["properties"]) == _WEATHER_VALUE_FIELDS
    assert set(value["required"]) == _WEATHER_VALUE_REQUIRED


# ── 3. fixture ─────────────────────────────────────────────────────────────────────────────


@pytest.mark.parametrize("name", sorted(fx.RESPONSE_SCHEMAS))
def test_fixtures_match_the_vendored_schema(spec: dict[str, Any], name: str) -> None:
    body = fx.all_fixtures()[name]
    errors = schema_errors(spec, _schema(spec, fx.RESPONSE_SCHEMAS[name]), body, name)
    assert errors == []


def test_validator_is_not_a_tautology(spec: dict[str, Any]) -> None:
    body = fx.all_fixtures()["batch_full"]
    body["data"]["items"][0]["location"]["feature_id"] = "f_x"  # Map 전용 필드는 weather에 없다
    assert schema_errors(spec, _schema(spec, "DetailBatchResponse"), body, "mutated")


def test_batch_fixtures_parse_with_the_pinvi_models() -> None:
    fixtures = fx.all_fixtures()
    for name in ("batch_full", "batch_db_path"):
        batch = wd.parse_detail_batch(fixtures[name]["data"])
        assert batch.items
        assert all(item.location.feature_id is None for item in batch.items)


def test_resolve_fixtures_parse_and_pick_keys_match_the_schema(spec: dict[str, Any]) -> None:
    fixtures = fx.all_fixtures()
    resolved = detail_client.parse_resolved(fixtures["resolve"]["data"])
    assert not resolved.degraded
    assert detail_client.parse_resolved(fixtures["resolve_degraded"]["data"]).degraded
    # PinVi가 읽는 선택 키 = weather `DetailResolveForecastPicks` 키 + current·daily_summaries.
    picks = _schema(spec, "DetailResolveForecastPicks")["properties"]
    assert set(picks) == set(detail_client.FORECAST_STYLES)
    assert set(resolved.picks) == {
        "current",
        "daily_summaries",
        *(f"forecasts.{style}" for style in detail_client.FORECAST_STYLES),
    }
    assert set(_schema(spec, "DetailResolvePick")["properties"]["status"]["enum"]) >= set(
        detail_client.UNKNOWN_STATUSES
    )
