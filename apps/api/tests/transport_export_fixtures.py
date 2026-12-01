"""kor-travel-transport service export 응답 fixture (ADR-086).

transport PR #322(`docs/service-fuel-station-detail.md`, `backend/app/schemas.py`
`FuelPriceDistributionExport`·`FuelPriceHistoryExportPage`)의 예시를 그대로 옮겼다. 단위·통합 테스트가 함께 쓴다.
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
