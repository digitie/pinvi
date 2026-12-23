"""kor-travel-transport service export 응답 fixture (ADR-086).

transport PR #322(`docs/service-fuel-station-detail.md`, `backend/app/schemas.py`
`FuelPriceDistributionExport`·`FuelPriceHistoryExportPage`)의 예시를 그대로 옮겼다. 공항·역 시간표는 transport main
158e9ad3 `docs/service-airport-detail.md`·`docs/service-rail-station-detail.md`의 예시와 `docs/openapi.json`
(`AirportFlightsExport`·`AirportParkingExport`·`RailStationTimetableExport`)을 따른다. 단위·통합 테스트가 함께 쓴다.
"""

from __future__ import annotations

import copy
from typing import Any

STATION_KEY = "A0000104"


def _comparison(scope: str, label: str, **overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "scope": scope,
        "label": label,
        "station_count": 5,
        "minimum_price": 1600.0,
        "average_price": 1690.0,
        "maximum_price": 1800.0,
        "price": 1700.0,
        "difference": 10.0,
        "percentile": 60.0,
        "grade": "C+",
        "grade_label": "조금 비싸요",
        "sufficient": True,
    }
    row.update(overrides)
    return row


_DISTRIBUTION: dict[str, Any] = {
    "meta": {
        "generated_at": "2026-12-02T03:00:01Z",
        "source_collected_at": "2026-12-02T01:10:00Z",
        "source_status": "ok",
        "item_count": 2,
    },
    "station_key": STATION_KEY,
    "station": {
        "name": "주유소104",
        "brand_code": "SKE",
        "brand_name": "SK에너지",
        "is_electronic": True,
        "is_kpetro": False,
    },
    "distribution": {
        "product_code": "B027",
        "generated_at": "2026-12-02T01:10:00Z",
        "update_pending": False,
        "minimum_sample": 3,
        "sido_value": "01",
        "sigungu_value": "0101",
        "sido_name": "서울",
        "sigungu_name": "종로구",
        "grade_rule": [
            {"grade": "A+", "label": "제일싸요", "percentile_below": 10.0},
            {"grade": "D", "label": "제일 비싸요", "percentile_below": None},
        ],
        "filters_applied": [],
        "sigungu": {
            "scope": "sigungu",
            "label": "종로구",
            "station_count": 5,
            "minimum_price": 1600.0,
            "average_price": 1690.0,
            "maximum_price": 1800.0,
            "sufficient": True,
            "bin_width": 20.0,
            "histogram": [
                {"start": 1600.0, "end": 1620.0, "count": 1},
                {"start": 1680.0, "end": 1700.0, "count": 2},
                {"start": 1700.0, "end": 1720.0, "count": 1},
                {"start": 1780.0, "end": 1800.0, "count": 1},
            ],
            "quantiles": [{"percent": 0, "price": 1600.0}, {"percent": 100, "price": 1800.0}],
        },
        "sido": {
            "scope": "sido",
            "label": "서울",
            "station_count": 7,
            "minimum_price": 1600.0,
            "average_price": 1764.29,
            "maximum_price": 2000.0,
        },
        "nationwide": {
            "scope": "nationwide",
            "label": "전국",
            "station_count": 10,
            "minimum_price": 1500.0,
            "average_price": 1700.0,
            "maximum_price": 2000.0,
        },
        "station": {
            "station_id": 104,
            "name": "주유소104",
            "price": 1700.0,
            "sells_product": True,
            "products": ["B027", "D047"],
            "comparisons": [
                _comparison("sigungu", "종로구"),
                _comparison(
                    "sido",
                    "서울",
                    average_price=1764.29,
                    difference=-64.29,
                    percentile=35.0,
                    grade="B+",
                    grade_label="조금 싸요",
                ),
                _comparison(
                    "nationwide",
                    "전국",
                    average_price=1711.0,
                    difference=-11.0,
                    percentile=50.0,
                    grade="B",
                    grade_label="평범해요",
                ),
            ],
            "product_grades": [
                {**_comparison("sigungu", "종로구"), "product_code": "B027"},
                {
                    **_comparison(
                        "sigungu",
                        "종로구",
                        price=1550.0,
                        difference=-20.0,
                        percentile=50.0,
                        grade="B",
                        grade_label="평범해요",
                    ),
                    "product_code": "D047",
                },
            ],
        },
    },
}

_HISTORY: dict[str, Any] = {
    "meta": {
        "generated_at": "2026-12-02T00:00:01Z",
        "source_collected_at": "2026-11-02T00:00:00Z",
        "source_status": "ok",
        "item_count": 3,
    },
    "station_key": STATION_KEY,
    "items": [
        {"product_code": "B027", "observed_at": "2026-12-01T00:00:00Z", "price": 1700.0},
        {"product_code": "D047", "observed_at": "2026-12-01T00:00:00Z", "price": None},
        {"product_code": "B027", "observed_at": "2026-11-30T00:00:00Z", "price": 1690.0},
    ],
    "next_cursor": None,
    "has_more": False,
}


def distribution_body(**overrides: Any) -> dict[str, Any]:
    body = copy.deepcopy(_DISTRIBUTION)
    body.update(overrides)
    return body


def history_body(**overrides: Any) -> dict[str, Any]:
    body = copy.deepcopy(_HISTORY)
    body.update(overrides)
    return body


def problem_body(status: int, code: str | None = None, detail: str = "problem") -> dict[str, Any]:
    body: dict[str, Any] = {"type": "about:blank", "title": "Problem", "status": status}
    body["detail"] = detail
    if code is not None:
        body["code"] = code
    return body


AIRPORT_IATA = "GMP"
RAIL_KEY = "서울교통공사|2호선|222|강남"
GENERAL_RAIL_KEY = "kric_general_portal:NAT010000"

_META = {
    "generated_at": "2026-12-02T03:00:01Z",
    "source_collected_at": "2026-12-02T02:58:40Z",
    "source_status": "ok",
    "item_count": 3,
}


def _flight(number: str, direction: str, scheduled: str, **overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "airport_code": "GMP",
        "direction": direction,
        "flight_number": number,
        "codeshare_flight_numbers": [number],
        "airline": "대한항공",
        "scheduled_at": scheduled,
        "estimated_at": None,
        "marker_at": scheduled,
        "origin_airport": "김포" if direction == "departure" else "제주",
        "destination_airport": "제주" if direction == "departure" else "김포",
        "status": "출발" if direction == "departure" else "도착",
        "line_type": "국내",
    }
    row.update(overrides)
    return row


_FLIGHTS: dict[str, Any] = {
    "meta": _META,
    "airport_code": "GMP",
    "local_date": "2026-12-02",
    "direction": None,
    "source": "kac_flight_status_gateway",
    "status": "success",
    # 일부러 예정 시각 순이 아니다 — PinVi가 정렬한다.
    "items": [
        _flight("KE1203", "departure", "2026-12-02T01:30:00Z", status=None),
        _flight(
            "KE1101",
            "departure",
            "2026-12-01T23:30:00Z",
            estimated_at="2026-12-01T23:40:00Z",
            codeshare_flight_numbers=["KE1101", "DL7801"],
        ),
        _flight("OZ8902", "arrival", "2026-12-02T00:10:00Z"),
    ],
}


def _lot(name: str, available: int, total: int, **overrides: Any) -> dict[str, Any]:
    row: dict[str, Any] = {
        "parking_lot_id": 3,
        "parking_lot_name": name,
        "terminal": "국내선",
        "category": "단기",
        "available_spaces": available,
        "total_spaces": total,
        "occupied_spaces": total - available,
        "occupancy_ratio": round(100 * (total - available) / total, 1),
        "status_level": "warning",
        "congestion_label": "혼잡",
        "observed_at": "2026-12-02T02:55:00Z",
        "fresh": True,
        "typical": {
            "sample_days": 4,
            "average_available_spaces": 180.5,
            "minimum_available_spaces": 40,
            "maximum_available_spaces": 320,
            "full_day_ratio": 0.0,
            "capacity": total,
            "occupancy_ratio": 85.0,
        },
        "comparison": "busier",
    }
    row.update(overrides)
    return row


_PARKING: dict[str, Any] = {
    "meta": {**_META, "source_collected_at": "2026-12-02T02:55:00Z", "item_count": 2},
    "airport_code": "GMP",
    "airport_name": "김포국제공항",
    "totals": {
        "lot_count": 2,
        "available_spaces": 310,
        "total_spaces": 2400,
        "occupancy_ratio": 87.1,
        "observed_at": "2026-12-02T02:55:00Z",
    },
    "lots": [
        _lot("국내선 제1주차장", 27, 1200),
        _lot("국내선 제2주차장", 283, 1200, typical=None, comparison="insufficient", fresh=False),
    ],
    "weekday_hour_available": True,
    "typical_now": {
        "weekday": 2,
        "hour": 12,
        "history_days": 28,
        "minimum_sample_days": 2,
        "threshold_points": 10.0,
        "lot_count": 2,
        "occupancy_ratio": 87.1,
        "typical_occupancy_ratio": 74.6,
        "difference_points": 12.5,
        "comparison": "busier",
        "label": "평소보다 붐빔",
    },
    "weekday_hour": {
        "history_days": 14,
        "rows": [
            {
                "weekday": 0,
                "weekday_name": "월",
                "observations": 2016,
                "average_available_spaces": [412.5, 430.0, *([300.0] * 21), None],
            },
            {
                "weekday": 2,
                "weekday_name": "수",
                "observations": 2016,
                "average_available_spaces": [*([None] * 6), *([150.0] * 18)],
            },
        ],
    },
}


def _train(number: str, departure: str, destination: str) -> dict[str, Any]:
    return {
        "train_number": number,
        "departure_time": departure,
        "arrival_time": None,
        "origin_name": "성수",
        "destination_name": destination,
    }


_TIMETABLE: dict[str, Any] = {
    "meta": {**_META, "source_collected_at": "2026-12-02T02:00:00Z", "item_count": 3},
    "identity_key": RAIL_KEY,
    "station_name": "강남",
    "line_name": "2호선",
    "service_date": "2026-12-02",
    "day_code": "8",
    "basis": "calendar",
    "status": "stored",
    "collection_status": "stored",
    "last_attempt_at": "2026-12-02T02:00:00Z",
    "collected_at": "2026-12-02T02:00:00Z",
    "stale": False,
    "source_name": "KRIC",
    "time_precision": None,
    "next_departures_available": True,
    "groups": [
        {
            "destination_name": "시청",
            "arrival_only": False,
            "first_time": "053000",
            "last_time": "235800",
            "next_departures": [_train("2112", "121000", "시청")],
            "departures": [
                _train("2002", "053000", "시청"),
                _train("2112", "121000", "시청"),
                _train("2998", "23:58", "시청"),
            ],
        }
    ],
}


def flights_body(**overrides: Any) -> dict[str, Any]:
    body = copy.deepcopy(_FLIGHTS)
    body.update(overrides)
    return body


def parking_body(**overrides: Any) -> dict[str, Any]:
    body = copy.deepcopy(_PARKING)
    body.update(overrides)
    return body


def rail_stop(name: str) -> dict[str, Any]:
    return {
        "sequence": 22,
        "operator_code": "S1",
        "station_code": "223",
        "station_name": name,
        "identity_key": f"서울교통공사|2호선|223|{name}",
    }


def rail_neighbor(name: str | None, status: str = "known") -> dict[str, Any]:
    """transport 역 상세의 `previous`·`next`. ``name``이 없으면 확인하지 못한 이웃이다."""
    if name is None:
        return {"status": status, "stop": None, "stops": []}
    return {"status": "known", "stop": rail_stop(name), "stops": [rail_stop(name)]}


def rail_detail_body(
    *,
    previous: dict[str, Any] | None = None,
    next_: dict[str, Any] | None = None,
    status: str = "stored",
    identity_key: str = RAIL_KEY,
) -> dict[str, Any]:
    stored = status == "stored"
    return {
        "meta": {
            "generated_at": "2026-12-23T00:00:00Z",
            "source_collected_at": "2026-12-22T20:50:00Z" if stored else None,
            "source_status": "ok",
            "item_count": 1,
        },
        "identity_key": identity_key,
        "station_name": "강남",
        "line_name": "2호선",
        "routes": {
            "status": status,
            "collection_status": "stored" if stored else None,
            "stale": False,
            "source_name": "KRIC",
            "routes": [
                {
                    "route_code": "2",
                    "route_name": "2호선",
                    "station_sequence": 23,
                    "has_branches": True,
                    "previous": previous or rail_neighbor("교대(법원.검찰청)"),
                    "next": next_ or rail_neighbor("역삼"),
                    "stops": [],
                }
            ]
            if stored
            else [],
        },
        "facilities": [],
        "facilities_collected_at": None,
    }


def timetable_body(**overrides: Any) -> dict[str, Any]:
    body = copy.deepcopy(_TIMETABLE)
    body.update(overrides)
    return body
