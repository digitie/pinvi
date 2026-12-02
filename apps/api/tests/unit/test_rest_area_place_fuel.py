"""휴게소 장소 상세의 방향별 유가 해석(`services/transport_layers.py` `rest_area_fuel_stations`·라벨).

Map ADR-136(Map #1604)이 `RestAreaOut.fuel_prices`를 단일 객체에서 목록으로 바꾼다 — 전환기에는 두 모양이 다 올 수 있다.
"""

from __future__ import annotations

from typing import Any

import pytest

from app.schemas.transport import RestAreaStationFuelPrices
from app.services.transport_layers import rest_area_fuel_stations, rest_area_station_label

_ROW: dict[str, Any] = {
    "gasoline_price": 1650,
    "diesel_price": 1540,
    "lpg_price": None,
    "oil_company": "GS칼텍스",
    "observed_at": "2026-12-02T08:00:00+09:00",
}


def _prices(**overrides: Any) -> RestAreaStationFuelPrices:
    return RestAreaStationFuelPrices.model_validate({**_ROW, **overrides})


@pytest.mark.parametrize(
    ("service_area_name", "direction", "expected"),
    [
        # 이름 끝 괄호의 행선지가 먼저다(원천 방향 표기와 다를 수 있다 — Map 실측 89/226행).
        ("기흥휴게소주유소(부산)", "상행", "부산 방향"),
        ("기흥휴게소주유소 (서울) ", None, "서울 방향"),
        # 괄호가 없으면 원천 방향 표기. 이미 "방향"·"행"으로 끝나면 그대로.
        ("기흥휴게소주유소", "부산", "부산 방향"),
        ("기흥휴게소주유소", "하행", "하행"),
        ("기흥휴게소주유소", "부산방향", "부산방향"),
        # 둘 다 없으면 null — 화면이 "주유소 N"으로 부른다.
        (None, None, None),
        ("기흥휴게소주유소", "  ", None),
    ],
)
def test_station_label(
    service_area_name: str | None, direction: str | None, expected: str | None
) -> None:
    prices = _prices(service_area_name=service_area_name, direction=direction)
    assert rest_area_station_label(prices) == expected


def test_list_shape_keeps_every_direction_in_order() -> None:
    stations = rest_area_fuel_stations(
        [
            {**_ROW, "service_area_name": "망향휴게소주유소(부산)"},
            {**_ROW, "service_area_name": "망향휴게소주유소(서울)", "gasoline_price": 1660},
        ]
    )
    assert [(s.label, s.gasoline_price) for s in stations] == [
        ("부산 방향", 1650),
        ("서울 방향", 1660),
    ]


def test_legacy_single_object_is_one_row_and_null_is_empty() -> None:
    assert [s.oil_company for s in rest_area_fuel_stations(dict(_ROW))] == ["GS칼텍스"]
    assert rest_area_fuel_stations(None) == []
    assert rest_area_fuel_stations([]) == []


def test_a_broken_row_is_dropped_not_the_whole_list() -> None:
    stations = rest_area_fuel_stations(
        [{**_ROW, "observed_at": None}, {**_ROW, "service_area_name": "x(부산)"}, "oops"]
    )
    assert [s.label for s in stations] == ["부산 방향"]


def test_unknown_shape_is_empty() -> None:
    assert rest_area_fuel_stations("1650") == []
