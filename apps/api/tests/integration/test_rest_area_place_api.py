"""`GET /transport/rest-areas/{state_feature_id}` — 지도 장소(휴게소 place)의 `transport_ref.kind="rest_area"`로 여는 휴게소 상세.

핵심 단언:
- 웹은 장소 카드의 `transport_ref.state_feature_id`(Map #1604)로 이 경로를 바로 부른다 — 이름·좌표 매칭은 없다
  (T-REST-AREA-REF ②로 `/transport/rest-areas/by-place` 폴백을 걷었다).
- 응답 `item.fuel_prices`는 새 목록(Map ADR-136, 방향마다 한 행)·옛 단일 객체·null 모두 목록이다(해석은 #848
  `RestAreaItem`). 계약을 어긴 상세는 503(단건이라 건너뛸 수 없다).
- 옛 폴백 주소 `/rest-areas/by-place`는 이제 상태 id 경로로 해석돼 Transport 404 → 404 `TRANSPORT_FEATURE_NOT_FOUND`다(이름
  매칭으로 엉뚱한 휴게소를 고르지 않는다).
"""

from __future__ import annotations

import copy
from collections.abc import Iterator
from typing import Any

import httpx
import pytest

from app.clients.kor_travel_transport import (
    KorTravelTransportClient,
    get_optional_kor_travel_transport_client,
)
from app.core.config import settings
from app.main import app
from tests import transport_state_fixtures as fx

pytestmark = pytest.mark.asyncio

_NAME = "평택휴게소"
_LON, _LAT = 127.2, 36.9

#: Map ADR-136 목록 모양 — 양방향 휴게소의 방향별 주유소 둘. 실제 원천 행(2026-12-02 prod): 괄호가 이름 가운데에 오고
#: 원천 `direction`은 괄호와 어긋난다(평택(평택)주유소의 direction이 "제천") — 표시 이름은 웹 라벨 함수(#848)가 괄호로 만든다.
_TWO_WAY_PRICES: list[dict[str, Any]] = [
    {
        **fx.REST_AREA_FUEL_PRICE,
        "feature_id": "f_global_r_1111222233334444",
        "service_area_name": "평택(평택)주유소",
        "direction": "제천",
        "gasoline_price": 1650,
        "diesel_price": 1540,
        "lpg_price": None,
    },
    {
        **fx.REST_AREA_FUEL_PRICE,
        "feature_id": "f_global_r_5555666677778888",
        "service_area_name": "평택(제천)주유소",
        "direction": "평택",
        "gasoline_price": 1660,
        "diesel_price": None,
        "lpg_price": 1020,
    },
]


class _Transport:
    """근처 목록과 상세만 답하는 Map. 목록 항목과 상세 `fuel_prices` 모양을 시험마다 바꾼다."""

    def __init__(self, list_items: list[dict[str, Any]], fuel_prices: Any) -> None:
        self.requests: list[httpx.Request] = []
        self._list_items = list_items
        self._fuel_prices = fuel_prices

        def handle(request: httpx.Request) -> httpx.Response:
            self.requests.append(request)
            path = request.url.path.removeprefix("/v1/service/transport/")
            if path == "rest-areas":
                body = fx.list_body("rest-areas")
                body["data"]["items"] = copy.deepcopy(self._list_items)
                return httpx.Response(200, json=body)
            if path.startswith("rest-areas/"):
                wanted = path.split("/", 1)[1]
                if wanted not in {item["feature_id"] for item in self._list_items}:
                    return httpx.Response(404, json=fx.problem_body(404, "NOT_FOUND"))
                body = fx.detail_body("rest-areas")
                item = next(i for i in self._list_items if i["feature_id"] == wanted)
                body["data"]["item"] = {**copy.deepcopy(item), "fuel_prices": self._fuel_prices}
                body["data"]["fuel_price_freshness"] = fx.freshness(
                    "transport.rest_area_fuel_prices", stale=True
                )
                return httpx.Response(200, json=body)
            return httpx.Response(404, json=fx.problem_body(404, "NOT_FOUND"))

        self.client = KorTravelTransportClient(
            httpx.AsyncClient(
                base_url="http://transport.test", transport=httpx.MockTransport(handle)
            ),
            service_token="svc",
        )


def _area(feature_id: str, name: str, distance_m: float) -> dict[str, Any]:
    return {
        **fx.item("rest-areas"),
        "feature_id": feature_id,
        "name": name,
        "distance_m": distance_m,
    }


def _install(fake: _Transport) -> _Transport:
    app.dependency_overrides[get_optional_kor_travel_transport_client] = lambda: fake.client
    return fake


@pytest.fixture(autouse=True)
def _restore() -> Iterator[None]:
    original = settings.pinvi_kor_travel_map_transport_enabled
    yield
    settings.pinvi_kor_travel_map_transport_enabled = original
    app.dependency_overrides.pop(get_optional_kor_travel_transport_client, None)


async def _get(
    client: Any, auth_cookies: Any, user: tuple[str, str], state_feature_id: str
) -> httpx.Response:
    resp: httpx.Response = await client.get(
        f"/transport/rest-areas/{state_feature_id}", cookies=auth_cookies(user[0])
    )
    return resp


async def test_two_way_rest_area_returns_one_station_per_direction(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    settings.pinvi_kor_travel_map_transport_enabled = True
    fake = _install(
        _Transport(
            [
                _area("f_global_p_neighbor", "천안삼거리휴게소", 120.0),
                _area("f_global_p_far", _NAME, 300.0),
                _area("f_global_p_near", _NAME, 4.0),
            ],
            copy.deepcopy(_TWO_WAY_PRICES),
        )
    )
    resp = await _get(client, auth_cookies, verified_user, "f_global_p_near")
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    item = data["item"]
    assert item["layer"] == "rest_area"
    assert item["feature_id"] == "f_global_p_near"
    assert item["name"] == _NAME
    # 방향별 행이 순서대로 — 행 이름·방향은 화면 라벨(`@pinvi/domain` restAreaFuelStationLabel)의 입력이다.
    stations = item["fuel_prices"]
    assert [s["service_area_name"] for s in stations] == [
        "평택(평택)주유소",
        "평택(제천)주유소",
    ]
    assert [s["gasoline_price"] for s in stations] == [1650, 1660]
    assert stations[1]["lpg_price"] == 1020
    assert data["fuel_price_freshness"]["stale"] is True
    assert data["food"]["menu_count"] == 62
    assert item["has_ev_charger"] is True
    # 근처 검색 없이 상태 id 상세 한 번만 부른다.
    assert [r.url.path for r in fake.requests] == [
        "/v1/service/transport/rest-areas/f_global_p_near"
    ]


async def test_legacy_single_object_becomes_one_station(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    settings.pinvi_kor_travel_map_transport_enabled = True
    _install(_Transport([_area(fx.REST_AREA_ID, _NAME, 0.0)], dict(fx.REST_AREA_FUEL_PRICE_LEGACY)))
    resp = await _get(client, auth_cookies, verified_user, fx.REST_AREA_ID)
    assert resp.status_code == 200, resp.text
    stations = resp.json()["data"]["item"]["fuel_prices"]
    assert len(stations) == 1
    assert stations[0]["direction"] == "부산"
    assert stations[0]["oil_company"] == "GS칼텍스"


async def test_no_linked_prices_is_an_empty_list(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    settings.pinvi_kor_travel_map_transport_enabled = True
    _install(_Transport([_area(fx.REST_AREA_ID, _NAME, 0.0)], []))
    resp = await _get(client, auth_cookies, verified_user, fx.REST_AREA_ID)
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"]["item"]["fuel_prices"] == []


async def test_a_broken_fuel_row_is_a_contract_error_not_a_silent_drop(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    """#848 규칙: 계약을 어긴 행은 그 항목을 무효로 한다(레이어 목록은 그 항목만 건너뛰고 대량이면 강등). 단건 상세는
    건너뛸 수 없으므로 503 — 웹은 "다시 시도"를 보이고 기본 카드는 그대로다. 행을 몰래 버려 '유가 없음'처럼 보이지 않는다."""
    settings.pinvi_kor_travel_map_transport_enabled = True
    broken = [copy.deepcopy(_TWO_WAY_PRICES[0]), {**_TWO_WAY_PRICES[1], "observed_at": None}]
    _install(_Transport([_area(fx.REST_AREA_ID, _NAME, 0.0)], broken))
    resp = await _get(client, auth_cookies, verified_user, fx.REST_AREA_ID)
    assert resp.status_code == 503
    assert resp.json()["error"]["code"] == "TRANSPORT_UNAVAILABLE"


async def test_unknown_state_id_is_404(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    settings.pinvi_kor_travel_map_transport_enabled = True
    fake = _install(_Transport([_area("f_global_p_neighbor", _NAME, 3.0)], []))
    resp = await _get(client, auth_cookies, verified_user, "f_global_p_missing")
    assert resp.status_code == 404
    assert resp.json()["error"]["code"] == "TRANSPORT_FEATURE_NOT_FOUND"
    assert [r.url.path for r in fake.requests] == [
        "/v1/service/transport/rest-areas/f_global_p_missing"
    ]


async def test_flag_off_never_calls_map(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    settings.pinvi_kor_travel_map_transport_enabled = False
    fake = _install(_Transport([_area(fx.REST_AREA_ID, _NAME, 0.0)], []))
    resp = await _get(client, auth_cookies, verified_user, fx.REST_AREA_ID)
    assert resp.status_code == 503
    assert resp.json()["error"]["code"] == "TRANSPORT_DISABLED"
    assert fake.requests == []


async def test_old_by_place_fallback_is_gone(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    """T-REST-AREA-REF ②: 이름·좌표 매칭 폴백은 없다. 옛 주소는 상태 id "by-place"로 해석돼 404이고, 근처 검색(이름
    매칭)을 하지 않는다 — 웹은 `transport_ref`가 없는 카드에서 휴게소 칸을 그리지 않는다."""
    settings.pinvi_kor_travel_map_transport_enabled = True
    fake = _install(_Transport([_area(fx.REST_AREA_ID, _NAME, 0.0)], []))
    resp = await client.get(
        "/transport/rest-areas/by-place",
        params={"name": _NAME, "lon": _LON, "lat": _LAT},
        cookies=auth_cookies(verified_user[0]),
    )
    assert resp.status_code == 404
    assert resp.json()["error"]["code"] == "TRANSPORT_FEATURE_NOT_FOUND"
    assert all(r.url.path != "/v1/service/transport/rest-areas" for r in fake.requests)


async def test_requires_login(client: Any) -> None:
    resp = await client.get(f"/transport/rest-areas/{fx.REST_AREA_ID}")
    assert resp.status_code == 401
