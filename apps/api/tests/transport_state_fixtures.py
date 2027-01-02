"""Transport `/v1/service/transport/*` 응답 fixture (ADR-076).

모든 fixture는 vendored `contract/transport-state-v1.json`의 응답 schema에 맞는다 —
`tests/unit/test_kor_travel_transport_state_contract.py`가 매번 대조한다(낡은 대역이 계약 파손을 가리지
않게). 단위·통합 테스트가 함께 쓴다.
"""

from __future__ import annotations

import copy
from typing import Any

FUEL_STATION_ID = "f_x_place_0123456789abcdef"
REST_AREA_ID = "f_x_place_fedcba9876543210"
INCIDENT_ID = "f_x_notice_00aa11bb22cc33dd"
AIRPORT_ID = "f_x_place_a1b2c3d4e5f60718"


def freshness(dataset: str, *, stale: bool = False, collected: bool = True) -> dict[str, Any]:
    return {
        "dataset": dataset,
        "generation": "g-20261023T0900",
        "source_collected_at": "2026-10-23T09:00:00+09:00" if collected else None,
        "loaded_at": "2026-10-23T09:05:00+09:00",
        "age_seconds": 600,
        "max_age_seconds": 172800,
        "stale": stale,
        "item_count": 1,
    }


def meta(*, page: bool = True, next_cursor: str | None = None) -> dict[str, Any]:
    out: dict[str, Any] = {"duration_ms": 3, "request_id": "req-1"}
    if page:
        out["page"] = {"page_size": 200, "next_cursor": next_cursor}
    return out


_FUEL_STATION: dict[str, Any] = {
    "feature_id": FUEL_STATION_ID,
    "kind": "place",
    "category": "06020000",
    "marker_icon": "fuel",
    "marker_color": "P-08",
    "name": "PinVi 셀프주유소",
    "natural_key": "A0001234",
    "coord": {"lon": 127.0276, "lat": 37.4979},
    "address": {"road": "서울 강남구 테헤란로 1", "jibun": None, "bjd_code": "1168010100"},
    "brand_code": "SKE",
    "brand_name": "SK에너지",
    "phone": "02-000-0000",
    "is_self": True,
    "is_24h": False,
    "has_carwash": True,
    "has_cvs": None,
    "has_maintenance": False,
    "lpg_available": False,
    "prices": [
        {
            "product_key": "gasoline",
            "product_code": "B027",
            "product_name": "휘발유",
            "price": 1689.0,
            "unit": "KRW/L",
            "collected_at": "2026-10-23T09:00:00+09:00",
            "provider_updated_at": "2026-10-23T06:00:00+09:00",
        },
        {
            "product_key": "diesel",
            "product_code": "D047",
            "product_name": "경유",
            "price": None,
            "unit": "KRW/L",
            "collected_at": "2026-10-23T09:00:00+09:00",
            "provider_updated_at": None,
        },
    ],
    "source_last_seen_at": "2026-10-23T09:00:00+09:00",
    "distance_m": None,
}

#: 휴게소 주유소 한 곳의 최신 유가 — Map acf20df8 `RestAreaFuelPriceState`(0615 표준 코드 `std_rest_code`·`route_code`,
#: `match_key` 없음). `_REST_AREA["fuel_prices"]`의 원소이고, 행 하나를 만드는 시험이 펼쳐 쓴다.
REST_AREA_FUEL_PRICE: dict[str, Any] = {
    "feature_id": "f_x_price_1111222233334444",
    "kind": "price",
    "service_area_code": "A00001",
    "service_area_name": "망향",
    "std_rest_code": "000123",
    "route_code": "0010",
    "route_name": "경부선",
    "direction": "부산",
    "address": None,
    "phone": None,
    "oil_company": "GS칼텍스",
    "gasoline_price": 1650,
    "diesel_price": 1540,
    "lpg_price": None,
    "unit": "KRW/L",
    "observed_at": "2026-10-23T08:00:00+09:00",
}

#: 옛 Map(#1604 전) 모양 — `fuel_prices`가 행 하나짜리 객체이고 `match_key`가 있다. 전환기 관용(#848)을 시험할 때만 쓴다
#: (vendored 스냅샷 대조 대상이 아니다).
REST_AREA_FUEL_PRICE_LEGACY: dict[str, Any] = {
    **{k: v for k, v in REST_AREA_FUEL_PRICE.items() if k not in {"std_rest_code", "route_code"}},
    "match_key": "망향휴게소::경부선::부산",
}

_REST_AREA: dict[str, Any] = {
    "feature_id": REST_AREA_ID,
    "kind": "place",
    "category": "06040101",
    "marker_icon": "fast-food",
    "marker_color": "P-06",
    "name": "망향휴게소",
    "natural_key": "망향휴게소::경부선::부산",
    "coord": {"lon": 127.2, "lat": 36.9},
    "address": {"road": "충남 천안시 서북구", "jibun": None, "bjd_code": None},
    "route_name": "경부선",
    "direction": "부산",
    "phone": None,
    "has_gas_station": True,
    "has_lpg_station": False,
    "has_ev_charger": True,
    # Map acf20df8(#1604, ADR-136): 휴게소 주유소마다 한 행인 목록 — 양방향 휴게소는 방향마다 한 행.
    "fuel_prices": [REST_AREA_FUEL_PRICE],
    "distance_m": None,
}

_INCIDENT: dict[str, Any] = {
    "feature_id": INCIDENT_ID,
    "kind": "notice",
    "category": "99000000",
    "marker_icon": "roadblock",
    "marker_color": "P-01",
    "title": "경부선 사고",
    "notice_type": "highway_incident",
    "natural_key": "INC-1",
    "coord": {"lon": 127.1, "lat": 37.2},
    "message": "2차로 사고 처리 중",
    "incident_type": "사고",
    "incident_type_code": "1",
    "process_status": "처리중",
    "process_status_code": "2",
    "route_name": "경부선",
    "route_no": "0010",
    "direction": "서울",
    "point_name": "기흥IC",
    "congestion_length": 1.5,
    "occurred_at": "2026-10-23T08:40:00+09:00",
    "distance_m": None,
}

_AIRPORT: dict[str, Any] = {
    "feature_id": AIRPORT_ID,
    "kind": "place",
    "category": "06030100",
    "marker_icon": "airport",
    "marker_color": "P-10",
    "name": "김포국제공항",
    "name_english": "Gimpo International Airport",
    "iata_code": "GMP",
    "icao_code": "RKSS",
    "municipality": "서울",
    "coord": {"lon": 126.7906, "lat": 37.5583},
    "address": {"road": "서울 강서구 하늘길 112", "jibun": None, "bjd_code": None},
    "distance_m": None,
}

ITEMS: dict[str, dict[str, Any]] = {
    "fuel-stations": _FUEL_STATION,
    "rest-areas": _REST_AREA,
    "highway-incidents": _INCIDENT,
    "airports": _AIRPORT,
}

DATASET_NAMES: dict[str, str] = {
    "fuel-stations": "transport.fuel_stations",
    "rest-areas": "transport.rest_areas",
    "highway-incidents": "transport.highway_incidents",
    "airports": "transport.airports",
}

#: fixture 이름 → vendored OpenAPI 응답 schema 이름.
RESPONSE_SCHEMAS: dict[str, str] = {
    "list:fuel-stations": "FuelStationListResponse",
    "list:rest-areas": "RestAreaListResponse",
    "list:highway-incidents": "HighwayIncidentListResponse",
    "list:airports": "AirportListResponse",
    "detail:fuel-stations": "FuelStationDetailResponse",
    "detail:rest-areas": "RestAreaDetailResponse",
    "detail:highway-incidents": "HighwayIncidentDetailResponse",
    "detail:airports": "AirportDetailResponse",
    "history:available": "ServiceStationPriceHistoryResponse",
    "history:unavailable": "ServiceStationPriceHistoryResponse",
    "status": "TransportStatusResponse",
    "unobserved": "UnobservedFuelStationsResponse",
    "problem:not_loaded": "ProblemDetails",
}


def item(dataset: str) -> dict[str, Any]:
    return copy.deepcopy(ITEMS[dataset])


def list_body(dataset: str, *, truncated: bool = False) -> dict[str, Any]:
    data: dict[str, Any] = {
        "items": [item(dataset)],
        "truncated": truncated,
        "freshness": freshness(DATASET_NAMES[dataset]),
    }
    if dataset == "rest-areas":
        data["fuel_price_freshness"] = freshness("transport.rest_area_fuel_prices")
    return {"data": data, "meta": meta()}


#: Map `RestAreaFoodState`(Map ADR-127) — 휴게소 상세 ``food``, 주유소 상세 ``rest_area_food.rest_area``.
REST_AREA_FOOD: dict[str, Any] = {
    "feature_id": REST_AREA_ID,
    "rest_area_name": "행담도휴게소",
    "natural_key": "행담도휴게소::::",
    "coord": {"lon": 126.8, "lat": 36.9},
    "std_rest_code": "000341",
    "ex_name": "행담도휴게소",
    "route_code": "0150",
    "route_name": "서해안선",
    "direction_code": "up",
    "link_method": "name_exact",
    "link_confidence": 1.0,
    "menu_count": 62,
    "price_min": 3000,
    "price_median": 9000,
    "price_max": 16000,
    "featured": [
        {"name": "어묵우동", "price": 7500, "tags": ["best"], "season": "all_year"},
        {"name": "한우국밥", "price": 13000, "tags": ["premium", "recommended"], "season": None},
    ],
    "seasonal": [{"name": "냉모밀", "price": 8000, "tags": [], "season": "summer"}],
    "menu_updated_on": "2026-01-09",
    "source_collected_at": "2026-11-27T18:50:00Z",
    "attribution": "한국도로공사",
}


def detail_body(dataset: str, *, food: bool = True) -> dict[str, Any]:
    data: dict[str, Any] = {"item": item(dataset), "freshness": freshness(DATASET_NAMES[dataset])}
    if dataset == "rest-areas":
        data["fuel_price_freshness"] = None
        data["food"] = copy.deepcopy(REST_AREA_FOOD) if food else None
        data["food_freshness"] = freshness("transport.rest_area_food") if food else None
    if dataset == "fuel-stations":
        data["rest_area_food"] = (
            {
                "confidence": 0.95,
                "method": "name_direction",
                "distance_m": 55.0,
                "rest_area": copy.deepcopy(REST_AREA_FOOD),
            }
            if food
            else None
        )
        data["food_freshness"] = freshness("transport.rest_area_food") if food else None
    return {"data": data, "meta": meta(page=False)}


def history_body(*, available: bool) -> dict[str, Any]:
    history: dict[str, Any] = (
        {
            "status": "available",
            "reason": None,
            "generated_at": "2026-10-23T09:10:00+09:00",
            "source_collected_at": "2026-10-22T09:00:00+09:00",
            "source_status": "ok",
            "has_more": False,
            "next_cursor": None,
            "truncated": False,
            "items": [
                {
                    "product_key": "gasoline",
                    "product_code": "B027",
                    "product_name": "휘발유",
                    "price": 1689.0,
                    "provider_updated_at": None,  # Map ADR-114 D6: 행별 값은 지금 항상 null
                    "observed_at": "2026-10-23T06:00:00+09:00",
                    "collected_at": None,
                },
                {
                    "product_key": "diesel",
                    "product_code": "D047",
                    "product_name": "경유",
                    "price": 1570.0,
                    "provider_updated_at": None,
                    "observed_at": "2026-10-22T06:00:00+09:00",
                    "collected_at": None,
                },
            ],
        }
        if available
        else {
            "status": "unavailable",
            "reason": "disabled",
            "generated_at": None,
            "source_collected_at": None,
            "source_status": None,
            "has_more": False,
            "next_cursor": None,
            "truncated": False,
            "items": [],
        }
    )
    return {
        "data": {
            "feature_id": FUEL_STATION_ID,
            "natural_key": "A0001234",
            "current_prices": item("fuel-stations")["prices"],
            "history": history,
            "freshness": freshness("transport.fuel_stations"),
        },
        # Map은 가격 추이에도 meta.page(page_size=limit, next_cursor=history.next_cursor)를 싣는다.
        "meta": meta(),
    }


def status_body(*, fuel_loaded: bool = False) -> dict[str, Any]:
    datasets: list[dict[str, Any]] = []
    for name in (
        "transport.fuel_stations",
        "transport.rest_areas",
        "transport.rest_area_fuel_prices",
        "transport.rest_area_food",
        "transport.highway_incidents",
        "transport.airports",
    ):
        loaded = fuel_loaded or name != "transport.fuel_stations"
        datasets.append(
            {
                "dataset": name,
                "loaded": loaded,
                "freshness": freshness(name) if loaded else None,
                "error": None,
            }
        )
    return {"data": {"store": "ok", "datasets": datasets}, "meta": meta(page=False)}


UNOBSERVED_STATION = {
    "feature_id": "f_global_p_gone",
    "natural_key": "A0009999",
    "name": "문닫은 주유소",
    "last_seen_at": "2026-09-01T00:00:00Z",
}


def unobserved_body(
    items: list[dict[str, Any]] | None = None,
    *,
    status: str = "ok",
    undetermined: list[dict[str, Any]] | None = None,
    item_count: int | None = None,
    undetermined_count: int | None = None,
) -> dict[str, Any]:
    items = [UNOBSERVED_STATION] if items is None else items
    undetermined = undetermined or []
    return {
        "data": {
            "evaluation": {
                "status": status,
                "reason": None if status == "ok" else "collection_stale",
                "threshold_days": 90,
                "last_full_collection_at": "2026-12-22T18:00:00Z",
                "evaluated_at": "2026-12-23T00:00:00Z",
                "item_count": len(items) if item_count is None else item_count,
                "undetermined_count": (
                    len(undetermined) if undetermined_count is None else undetermined_count
                ),
            },
            "items": items,
            "undetermined": undetermined,
        },
        "meta": meta(page=False),
    }


def problem_body(status: int, code: str) -> dict[str, Any]:
    return {
        "type": "about:blank",
        "title": code,
        "status": status,
        "detail": code,
        "code": code,
        "instance": "/v1/service/transport/status",
        "request_id": "req-1",
        "errors": [],
    }


def all_fixtures() -> dict[str, dict[str, Any]]:
    """계약 게이트가 대조하는 fixture 전부(`RESPONSE_SCHEMAS`와 같은 키)."""
    out: dict[str, dict[str, Any]] = {}
    for dataset in ITEMS:
        out[f"list:{dataset}"] = list_body(dataset)
        out[f"detail:{dataset}"] = detail_body(dataset)
    out["history:available"] = history_body(available=True)
    out["history:unavailable"] = history_body(available=False)
    out["status"] = status_body()
    out["unobserved"] = unobserved_body(
        undetermined=[{**UNOBSERVED_STATION, "reason": "mass_disappearance"}]
    )
    out["problem:not_loaded"] = problem_body(503, "TRANSPORT_STATE_NOT_LOADED")
    return out
