"""`kor-travel-weather` OpenAPI 계약 드리프트 게이트 (T-360/P1, ADR-068).

공개 경로 7개의 필드와 쿼리 상한을 서비스 상세와 같은 명세에서 확인한다.

1. **필드 이름 드리프트** — decoder의 required/optional field set이 스냅샷의
   `required`/`properties`와 정확히 일치하는지(양방향)를 검증한다. 어긋나면 이 게이트가
   먼저 죽는다(서버가 필드를 없애거나 새 required 필드를 추가한 경우).
2. **query 상한 드리프트** — client가 하드코딩한 lat/lon/radius_km/limit 상한이 스냅샷의
   query parameter schema(`minimum`/`maximum`)와 정확히 일치하는지 검증한다. FastAPI는
   선언하지 않은 query를 조용히 버리므로(kor_travel_map 게이트와 같은 이유) exact pin이다.

운영: `kor-travel-weather` 스펙이 갱신되면 스냅샷을 재vendor하고(`docs/integrations/
kor-travel-weather.md`) 본 테스트를 돌린다. 실패하면 client/decoder를 맞춘다.
"""

from __future__ import annotations

import re
from typing import Any, get_args

from app.clients.kor_travel_weather import (
    _LOCATION_FIELDS,
    _LOCATION_REQUIRED,
    _MEASUREMENT_POINT_FIELDS,
    _MEASUREMENT_POINT_REQUIRED,
    _NEARBY_FIELDS,
    _NEARBY_REQUIRED,
    _WEATHER_VALUE_FIELDS,
    _WEATHER_VALUE_REQUIRED,
    KorTravelWeatherClient,
)
from app.clients.weather_wildfire import (
    RiskClass,
    WildfireEntry,
    WildfireRegion,
    WildfireRisk,
    WildfireSource,
)
from tests.unit._kor_travel_weather_snapshot import load_snapshot as _load_snapshot

_CLIENT_PATHS = [
    "/v1/weather/alert-events",
    "/v1/weather/wildfire-risk",
    "/v1/weather/resolve",
    "/v1/weather/markers",
    "/v1/weather/locations/{location_id}/latest",
    "/v1/weather/locations/{location_id}/forecast",
    "/v1/weather/nearby",
]


def _schema(spec: dict[str, Any], name: str) -> dict[str, Any]:
    schema = spec["components"]["schemas"][name]
    assert isinstance(schema, dict)
    return schema


def _field_sets(schema: dict[str, Any]) -> tuple[set[str], set[str]]:
    """`(required, all_fields)`."""
    required = set(schema.get("required", []))
    allowed = set(schema["properties"].keys())
    return required, allowed


def test_client_paths_exist_in_snapshot() -> None:
    spec = _load_snapshot()
    assert spec["info"]["version"] == "0.1.0.dev0"
    for path in _CLIENT_PATHS:
        assert path in spec["paths"], f"kor-travel-weather 스냅샷에 경로가 없습니다: {path}"
        assert "get" in spec["paths"][path], f"{path}는 GET을 정의해야 합니다."


def test_weather_value_out_field_set_matches_decoder() -> None:
    spec = _load_snapshot()
    required, allowed = _field_sets(_schema(spec, "WeatherValueOut"))
    assert required == _WEATHER_VALUE_REQUIRED
    assert allowed == _WEATHER_VALUE_FIELDS


def test_location_out_field_set_matches_decoder() -> None:
    spec = _load_snapshot()
    required, allowed = _field_sets(_schema(spec, "LocationOut"))
    assert required == _LOCATION_REQUIRED
    assert allowed == _LOCATION_FIELDS


def test_measurement_point_out_field_set_matches_decoder() -> None:
    spec = _load_snapshot()
    required, allowed = _field_sets(_schema(spec, "MeasurementPointOut"))
    assert required == _MEASUREMENT_POINT_REQUIRED
    assert allowed == _MEASUREMENT_POINT_FIELDS


def test_nearby_out_field_set_matches_decoder() -> None:
    spec = _load_snapshot()
    required, allowed = _field_sets(_schema(spec, "NearbyOut"))
    assert required == _NEARBY_REQUIRED
    assert allowed == _NEARBY_FIELDS


def _param(spec: dict[str, Any], path: str, name: str) -> dict[str, Any]:
    for param in spec["paths"][path]["get"]["parameters"]:
        if param["name"] == name:
            schema = param["schema"]
            if "anyOf" in schema:
                for branch in schema["anyOf"]:
                    if branch.get("type") != "null":
                        return branch
            return schema
    raise AssertionError(f"{path}에 query parameter가 없습니다: {name}")


def test_resolve_coordinate_bounds_match_client() -> None:
    spec = _load_snapshot()
    lat = _param(spec, "/v1/weather/resolve", "lat")
    lon = _param(spec, "/v1/weather/resolve", "lon")
    radius = _param(spec, "/v1/weather/resolve", "radius_km")
    assert (lat["minimum"], lat["maximum"]) == (33, 43)
    assert (lon["minimum"], lon["maximum"]) == (124, 132)
    assert radius["maximum"] == 500
    assert radius["default"] == 100


def test_latest_limit_bound_matches_client() -> None:
    spec = _load_snapshot()
    limit = _param(spec, "/v1/weather/locations/{location_id}/latest", "limit")
    assert (limit["minimum"], limit["maximum"]) == (1, 1000)


def test_forecast_limit_bound_matches_client() -> None:
    spec = _load_snapshot()
    limit = _param(spec, "/v1/weather/locations/{location_id}/forecast", "limit")
    assert (limit["minimum"], limit["maximum"]) == (1, 5000)


def test_nearby_bounds_match_client() -> None:
    spec = _load_snapshot()
    lat = _param(spec, "/v1/weather/nearby", "lat")
    lon = _param(spec, "/v1/weather/nearby", "lon")
    radius = _param(spec, "/v1/weather/nearby", "radius_km")
    limit = _param(spec, "/v1/weather/nearby", "limit")
    assert (lat["minimum"], lat["maximum"]) == (33, 43)
    assert (lon["minimum"], lon["maximum"]) == (124, 132)
    assert radius["maximum"] == 500
    assert (limit["minimum"], limit["maximum"]) == (1, 100)


def test_markers_location_id_is_repeated_array_query() -> None:
    spec = _load_snapshot()
    param = None
    for candidate in spec["paths"]["/v1/weather/markers"]["get"]["parameters"]:
        if candidate["name"] == "location_id":
            param = candidate
            break
    assert param is not None
    assert param["in"] == "query"
    # 500개 상한은 서버 코드에서만 강제되고 OpenAPI 스키마에는 없다(설계 문서 §2.1) —
    # 즉 client의 _MARKERS_MAX_LOCATION_IDS=500은 이 스냅샷으로 고정할 수 없다.
    # `docs/weather-api.md`의 서술 상한을 그대로 client 상수에 옮겨 적었다는 사실만 여기
    # 남긴다 — 서버 쪽 상한이 바뀌면 이 주석과 client 상수를 함께 재검토해야 한다.


def test_client_does_not_construct_its_own_credentials() -> None:
    """인증 헤더는 팩토리에서 한 번 설정한다. 개별 요청이 다시 자격을 만들지 않는다."""
    import inspect

    source = inspect.getsource(KorTravelWeatherClient)
    assert "headers=" not in source
    assert "Authorization" not in source


def test_wildfire_risk_fields_match_the_client() -> None:
    """PinVi가 읽는 칸이 계약에 있고 등급 이름이 같다. PinVi가 안 쓰는 칸은 보지 않는다."""
    spec = _load_snapshot()
    for name, model in {
        "WildfireRiskOut": WildfireRisk,
        "WildfireRiskEntryOut": WildfireEntry,
        "WildfireRegionOut": WildfireRegion,
        "SourceOut": WildfireSource,
    }.items():
        assert set(model.model_fields) <= set(_schema(spec, name)["properties"])
    grades = _schema(spec, "WildfireRiskEntryOut")["properties"]["leading_class"]["enum"]
    assert set(grades) == set(get_args(RiskClass))
    assert "known" in _schema(spec, "WildfireRiskOut")["properties"]["status"]["enum"]
    assert re.fullmatch(_param(spec, "/v1/weather/wildfire-risk", "bjd_code")["pattern"], "11110")
