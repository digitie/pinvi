"""공항 상세(`/transport/airports/iata/{iata}/…`)·지하철역 시간표(`/transport/rail-stations/timetable`) — transport
service export 직접 (ADR-086).

핵심 단언: 설정이 없으면 404 `TRANSPORT_EXPORT_DISABLED`(웹은 그 칸을 그리지 않는다), transport 404 code는 안정된
`details.reason`으로, code 없는 404는 인증 실패(503 `upstream_auth`)로, 503은 재시도 가능 503 + `Retry-After` 전달로
바뀐다. 입력은 transport에 닿기 전에 검증하고, 일반철도 키는 부르지 않는다. 원문 메시지·토큰은 싣지 않는다.
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import Callable, Coroutine, Iterator
from typing import Any
from urllib.parse import quote

import httpx
import pytest

from app.clients.kor_travel_map import KorTravelMapClient, get_optional_kor_travel_map_client
from app.clients.kor_travel_transport import (
    SERVICE_TOKEN_HEADER,
    KorTravelTransportClient,
    get_optional_kor_travel_transport_client,
)
from app.main import app
from tests import transport_export_fixtures as fx

pytestmark = pytest.mark.asyncio

Handler = Callable[[httpx.Request], httpx.Response]
AsyncHandler = Callable[[httpx.Request], Coroutine[Any, Any, httpx.Response]]
_FLIGHTS = f"/transport/airports/iata/{fx.AIRPORT_IATA}/flights"
_PARKING = f"/transport/airports/iata/{fx.AIRPORT_IATA}/parking"


def _timetable_url(key: str) -> str:
    return f"/transport/rail-stations/timetable?identity_key={quote(key, safe='')}"


def _detail_url(key: str) -> str:
    return f"/transport/rail-stations/detail?identity_key={quote(key, safe='')}"


class _Transport:
    def __init__(self, handler: Handler) -> None:
        self.requests: list[httpx.Request] = []

        def record(request: httpx.Request) -> httpx.Response:
            self.requests.append(request)
            return handler(request)

        self.client = KorTravelTransportClient(
            httpx.AsyncClient(
                base_url="http://transport.test", transport=httpx.MockTransport(record)
            ),
            service_token="svc-transport",
        )


def _install(handler: Handler | None) -> _Transport | None:
    if handler is None:
        app.dependency_overrides[get_optional_kor_travel_transport_client] = lambda: None
        return None
    fake = _Transport(handler)
    app.dependency_overrides[get_optional_kor_travel_transport_client] = lambda: fake.client
    return fake


def _install_map(handler: Handler | AsyncHandler) -> list[httpx.Request]:
    requests: list[httpx.Request] = []

    def record(request: httpx.Request) -> Any:
        requests.append(request)
        return handler(request)

    map_client = KorTravelMapClient(
        httpx.AsyncClient(base_url="http://map.test", transport=httpx.MockTransport(record))
    )
    app.dependency_overrides[get_optional_kor_travel_map_client] = lambda: map_client
    return requests


@pytest.fixture(autouse=True)
def _restore() -> Iterator[None]:
    # 앞뒤 역은 Map에 이어 묻는다. 따로 넣지 않은 시험은 Map이 없는 것으로 둔다.
    app.dependency_overrides[get_optional_kor_travel_map_client] = lambda: None
    yield
    app.dependency_overrides.pop(get_optional_kor_travel_map_client, None)
    app.dependency_overrides.pop(get_optional_kor_travel_transport_client, None)


async def _get(client: Any, auth_cookies: Any, user: tuple[str, str], url: str) -> httpx.Response:
    resp: httpx.Response = await client.get(url, cookies=auth_cookies(user[0]))
    return resp


async def test_requires_login(client: Any) -> None:
    _install(lambda _r: httpx.Response(200, json=fx.parking_body()))
    for url in (_FLIGHTS, _PARKING, _timetable_url(fx.RAIL_KEY), _detail_url(fx.RAIL_KEY)):
        resp = await client.get(url)
        assert resp.status_code == 401


async def test_feature_off_is_404_disabled(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    _install(None)
    for url in (_FLIGHTS, _PARKING, _timetable_url(fx.RAIL_KEY), _detail_url(fx.RAIL_KEY)):
        resp = await _get(client, auth_cookies, verified_user, url)
        assert resp.status_code == 404
        assert resp.json()["error"]["code"] == "TRANSPORT_EXPORT_DISABLED"


async def test_flights_are_sorted_and_projected(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    fake = _install(lambda _r: httpx.Response(200, json=fx.flights_body()))
    assert fake is not None
    resp = await _get(client, auth_cookies, verified_user, "/transport/airports/iata/gmp/flights")
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["iata_code"] == "GMP"
    assert data["local_date"] == "2026-12-02"
    assert data["sample"] is False
    assert data["collected_at"] == "2026-12-02T02:58:40Z"
    assert [item["flight_number"] for item in data["items"]] == ["KE1101", "OZ8902", "KE1203"]
    first = data["items"][0]
    assert first["estimated_at"] == "2026-12-01T23:40:00Z"
    assert first["codeshare_flight_numbers"] == ["KE1101", "DL7801"]
    # 쓰지 않는 원천 필드는 싣지 않는다.
    assert "marker_at" not in first and "airport_code" not in first
    request = fake.requests[0]
    assert request.url.path == "/v1/service/exports/airports/GMP/flights"
    assert dict(request.url.params) == {}
    assert request.headers[SERVICE_TOKEN_HEADER] == "svc-transport"


@pytest.mark.parametrize(
    ("code", "reason"),
    [
        ("AIRPORT_NOT_FOUND", "airport_not_found"),
        ("AIRPORT_FLIGHTS_UNSUPPORTED", "flights_unsupported"),
    ],
)
async def test_flights_404_codes_become_reasons(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, code: str, reason: str
) -> None:
    _install(lambda _r: httpx.Response(404, json=fx.problem_body(404, code, "원문 메시지")))
    resp = await _get(client, auth_cookies, verified_user, _FLIGHTS)
    assert resp.status_code == 404
    error = resp.json()["error"]
    assert error["code"] == "AIRPORT_FLIGHTS_UNAVAILABLE"
    assert error["details"] == {"reason": reason}
    assert "원문 메시지" not in resp.text


async def test_flights_disabled_upstream_hides_instead_of_retrying(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    _install(
        lambda _r: httpx.Response(
            503, json=fx.problem_body(503, "EXPORT_DISABLED"), headers={"Retry-After": "3600"}
        )
    )
    resp = await _get(client, auth_cookies, verified_user, _FLIGHTS)
    assert resp.status_code == 404
    assert resp.json()["error"]["details"] == {"reason": "flights_disabled"}


@pytest.mark.parametrize(
    ("code", "retry_after", "reason"),
    [
        ("FLIGHTS_UPSTREAM_UNAVAILABLE", "15", "flights_upstream_unavailable"),
        ("FLIGHTS_RATE_LIMITED", "240", "flights_rate_limited"),
        ("EXPORT_BUSY", "10", "busy"),
        ("TRANSIENT_DB", None, "transient_db"),
    ],
)
async def test_flights_503_passes_retry_after(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    code: str,
    retry_after: str | None,
    reason: str,
) -> None:
    headers = {"Retry-After": retry_after} if retry_after else {}
    _install(lambda _r: httpx.Response(503, json=fx.problem_body(503, code), headers=headers))
    resp = await _get(client, auth_cookies, verified_user, _FLIGHTS)
    assert resp.status_code == 503
    error = resp.json()["error"]
    assert error["code"] == "TRANSPORT_EXPORT_UNAVAILABLE"
    assert error["details"] == {"reason": reason}
    assert resp.headers.get("Retry-After") == retry_after


async def test_codeless_404_is_auth_not_missing_airport(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    _install(lambda _r: httpx.Response(404, json=fx.problem_body(404)))
    for url in (_FLIGHTS, _PARKING, _timetable_url(fx.RAIL_KEY), _detail_url(fx.RAIL_KEY)):
        resp = await _get(client, auth_cookies, verified_user, url)
        assert resp.status_code == 503, url
        assert resp.json()["error"]["details"] == {"reason": "upstream_auth"}


@pytest.mark.parametrize("iata", ["GM", "GMPX", "G1P", "%2E%2E%2F"])
async def test_bad_iata_is_rejected_before_transport(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, iata: str
) -> None:
    fake = _install(lambda _r: httpx.Response(200, json=fx.parking_body()))
    assert fake is not None
    resp = await _get(
        client, auth_cookies, verified_user, f"/transport/airports/iata/{iata}/parking"
    )
    assert resp.status_code in (404, 422)
    assert fake.requests == []


async def test_parking_projects_lots_totals_typical_and_pattern(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    _install(lambda _r: httpx.Response(200, json=fx.parking_body()))
    resp = await _get(client, auth_cookies, verified_user, _PARKING)
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["airport_name"] == "김포국제공항"
    assert data["stale"] is False
    assert data["totals"]["available_spaces"] == 310
    lot = data["lots"][0]
    assert lot["parking_lot_name"] == "국내선 제1주차장"
    assert lot["available_spaces"] == 27 and lot["total_spaces"] == 1200
    assert lot["typical"] == {"sample_days": 4, "occupancy_ratio": 85.0}
    # transport 내부 id·status_level은 싣지 않는다.
    assert "parking_lot_id" not in lot and "status_level" not in lot
    assert data["lots"][1]["typical"] is None
    assert data["typical_now"]["label"] == "평소보다 붐빔"
    assert data["typical_now"]["difference_points"] == 12.5
    assert data["weekday_hour_available"] is True
    assert len(data["weekday_hour"]["rows"][0]["average_available_spaces"]) == 24


async def test_parking_without_pattern_and_stale(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    body = fx.parking_body(weekday_hour=None, weekday_hour_available=False)
    body["meta"]["source_status"] = "stale"
    body["typical_now"].update(comparison="insufficient", label=None, difference_points=None)
    _install(lambda _r: httpx.Response(200, json=body))
    resp = await _get(client, auth_cookies, verified_user, _PARKING)
    data = resp.json()["data"]
    assert data["weekday_hour_available"] is False
    assert data["weekday_hour"] is None
    assert data["stale"] is True
    assert data["typical_now"]["label"] is None


@pytest.mark.parametrize(
    ("code", "reason"),
    [("AIRPORT_NOT_FOUND", "airport_not_found"), ("AIRPORT_NO_PARKING_DATA", "no_parking_data")],
)
async def test_parking_404_codes_become_reasons(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, code: str, reason: str
) -> None:
    _install(lambda _r: httpx.Response(404, json=fx.problem_body(404, code)))
    resp = await _get(client, auth_cookies, verified_user, _PARKING)
    assert resp.status_code == 404
    error = resp.json()["error"]
    assert error["code"] == "AIRPORT_PARKING_UNAVAILABLE"
    assert error["details"] == {"reason": reason}


async def test_parking_contract_drift_is_503(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    body = fx.parking_body()
    del body["typical_now"]["comparison"]
    _install(lambda _r: httpx.Response(200, json=body))
    resp = await _get(client, auth_cookies, verified_user, _PARKING)
    assert resp.status_code == 503
    assert resp.json()["error"]["details"] == {"reason": "upstream_contract"}


async def test_parking_query_timeout_passes_retry_after(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    _install(
        lambda _r: httpx.Response(
            503, json=fx.problem_body(503, "EXPORT_QUERY_TIMEOUT"), headers={"Retry-After": "5"}
        )
    )
    resp = await _get(client, auth_cookies, verified_user, _PARKING)
    assert resp.status_code == 503
    assert resp.json()["error"]["details"] == {"reason": "query_timeout"}
    assert resp.headers["Retry-After"] == "5"


async def test_timetable_projects_groups_and_normalizes_times(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    fake = _install(lambda _r: httpx.Response(200, json=fx.timetable_body()))
    assert fake is not None
    resp = await _get(client, auth_cookies, verified_user, _timetable_url(fx.RAIL_KEY))
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["identity_key"] == fx.RAIL_KEY
    assert data["station_name"] == "강남"
    assert data["status"] == "stored"
    assert data["next_departures_available"] is True
    group = data["groups"][0]
    assert group["destination_name"] == "시청"
    assert (group["first_time"], group["last_time"]) == ("05:30", "23:58")
    assert [row["departure_time"] for row in group["departures"]] == ["05:30", "12:10", "23:58"]
    assert group["next_departures"][0]["train_number"] == "2112"
    raw = fake.requests[0].url.raw_path.decode()
    assert raw == (
        "/v1/service/exports/rail-stations/" + quote(fx.RAIL_KEY, safe="") + "/timetable"
    )


async def test_timetable_not_collected_is_200(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    body = fx.timetable_body(
        status="not_collected", groups=[], next_departures_available=False, collected_at=None
    )
    body["meta"]["source_collected_at"] = None
    _install(lambda _r: httpx.Response(200, json=body))
    resp = await _get(client, auth_cookies, verified_user, _timetable_url(fx.RAIL_KEY))
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["status"] == "not_collected"
    assert data["groups"] == []


async def test_general_rail_key_is_404_without_calling(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    fake = _install(lambda _r: httpx.Response(200, json=fx.timetable_body()))
    assert fake is not None
    resp = await _get(client, auth_cookies, verified_user, _timetable_url(fx.GENERAL_RAIL_KEY))
    assert resp.status_code == 404
    error = resp.json()["error"]
    assert error["code"] == "RAIL_STATION_TIMETABLE_UNAVAILABLE"
    assert error["details"] == {"reason": "timetable_unsupported"}
    assert fake.requests == []


@pytest.mark.parametrize(
    ("code", "reason"),
    [
        ("RAIL_STATION_NOT_FOUND", "station_not_found"),
        ("RAIL_STATION_TIMETABLE_UNSUPPORTED", "timetable_unsupported"),
    ],
)
async def test_timetable_404_codes_become_reasons(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, code: str, reason: str
) -> None:
    _install(lambda _r: httpx.Response(404, json=fx.problem_body(404, code)))
    resp = await _get(client, auth_cookies, verified_user, _timetable_url(fx.RAIL_KEY))
    assert resp.status_code == 404
    assert resp.json()["error"]["details"] == {"reason": reason}


@pytest.mark.parametrize("key", ["", "x" * 401, "강남\n역", "a\x00b"])
async def test_bad_identity_key_is_rejected_before_transport(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, key: str
) -> None:
    fake = _install(lambda _r: httpx.Response(200, json=fx.timetable_body()))
    assert fake is not None
    resp = await _get(client, auth_cookies, verified_user, _timetable_url(key))
    assert resp.status_code == 422
    assert fake.requests == []


@pytest.mark.parametrize("key", [".", "..", "...."])
async def test_all_dot_identity_key_is_422_without_calling(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, key: str
) -> None:
    """`.`·`..`는 URL dot segment — 접힌 경로가 다른 export를 부르고 code 없는 404(거짓 인증 경보)가 된다."""
    fake = _install(lambda _r: httpx.Response(200, json=fx.timetable_body()))
    assert fake is not None
    resp = await _get(client, auth_cookies, verified_user, _timetable_url(key))
    assert resp.status_code == 422
    assert fake.requests == []


async def test_station_detail_projects_only_the_neighbors(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    fake = _install(lambda _r: httpx.Response(200, json=fx.rail_detail_body()))
    assert fake is not None
    resp = await _get(client, auth_cookies, verified_user, _detail_url(fx.RAIL_KEY))
    assert resp.status_code == 200, resp.text
    assert resp.json()["data"] == {
        "identity_key": fx.RAIL_KEY,
        "station_name": "강남",
        "status": "stored",
        "stale": False,
        "collected_at": "2026-12-22T20:50:00Z",
        "source_name": "KRIC",
        "routes": [
            {
                "route_code": "2",
                "route_name": "2호선",
                "previous": {
                    "status": "known",
                    "stops": [
                        {
                            "station_name": "교대(법원.검찰청)",
                            "identity_key": "서울교통공사|2호선|223|교대(법원.검찰청)",
                            "place": None,
                        }
                    ],
                },
                "next": {
                    "status": "known",
                    "stops": [
                        {
                            "station_name": "역삼",
                            "identity_key": "서울교통공사|2호선|223|역삼",
                            "place": None,
                        }
                    ],
                },
            }
        ],
        "amenities": [],
    }
    assert fake.requests[0].url.raw_path.decode() == (
        "/v1/service/exports/rail-stations/" + quote(fx.RAIL_KEY, safe="") + "/detail"
    )


@pytest.mark.parametrize("status", ["list_end", "branched", "sequence_gap", "unverified"])
async def test_station_detail_never_names_an_unconfirmed_neighbor(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, status: str
) -> None:
    # 확인하지 못한 쪽에 역이 실려 와도 이름을 내지 않는다.
    unconfirmed = {**fx.rail_neighbor("새절"), "status": status}
    body = fx.rail_detail_body(previous=unconfirmed)
    _install(lambda _r: httpx.Response(200, json=body))
    resp = await _get(client, auth_cookies, verified_user, _detail_url(fx.RAIL_KEY))
    assert resp.status_code == 200
    route = resp.json()["data"]["routes"][0]
    assert route["previous"] == {"status": status, "stops": []}
    assert [stop["station_name"] for stop in route["next"]["stops"]] == ["역삼"]


async def test_station_detail_names_every_branch(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    branched = {
        "status": "branched",
        "stop": None,
        "stops": [fx.rail_stop("용답"), {**fx.rail_stop("신답"), "identity_key": None}],
    }
    _install(lambda _r: httpx.Response(200, json=fx.rail_detail_body(next_=branched)))
    resp = await _get(client, auth_cookies, verified_user, _detail_url(fx.RAIL_KEY))
    side = resp.json()["data"]["routes"][0]["next"]
    assert side["status"] == "branched"
    assert [(stop["station_name"], stop["identity_key"]) for stop in side["stops"]] == [
        ("용답", "서울교통공사|2호선|223|용답"),
        ("신답", None),
    ]


async def test_station_detail_links_neighbors_to_map_places_in_one_call(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    _install(lambda _r: httpx.Response(200, json=fx.rail_detail_body()))
    key = "서울교통공사|2호선|223|역삼"
    item = {
        "identity_key": key,
        "feature_id": "f-yeoksam",
        "name": "역삼",
        "lon": 127.03,
        "lat": 37.5,
    }
    calls = _install_map(
        lambda _r: httpx.Response(200, json={"data": {"items": [item]}, "meta": {}})
    )
    for _ in range(2):  # 두 번째는 보관한 것을 쓴다(장소가 없는 역도).
        resp = await _get(client, auth_cookies, verified_user, _detail_url(fx.RAIL_KEY))
        route = resp.json()["data"]["routes"][0]
        assert route["next"]["stops"][0]["place"] == {
            "feature_id": "f-yeoksam",
            "coord": {"lon": 127.03, "lat": 37.5},
        }
        assert route["previous"]["stops"][0]["place"] is None
    assert [request.url.path for request in calls] == ["/v1/features/rail-stations"]
    assert calls[0].url.params.get_list("identity_key") == [
        "서울교통공사|2호선|223|교대(법원.검찰청)",
        key,
    ]


@pytest.mark.parametrize(("status", "sent"), [(404, 1), (422, 2), (500, 2), (503, 2)])
async def test_station_detail_keeps_names_when_map_cannot_find_places(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, status: int, sent: int
) -> None:
    # 이 조회가 없는 옛 Map의 404만 잠시 보관한다. 다른 실패는 다음에 다시 묻고, 한 번에 여러 번 보내지 않는다.
    _install(lambda _r: httpx.Response(200, json=fx.rail_detail_body()))
    calls = _install_map(lambda _r: httpx.Response(status, json={"code": "X"}))
    for _ in range(2):
        resp = await _get(client, auth_cookies, verified_user, _detail_url(fx.RAIL_KEY))
        assert resp.status_code == 200
        stop = resp.json()["data"]["routes"][0]["next"]["stops"][0]
        assert (stop["station_name"], stop["place"]) == ("역삼", None)
    assert len(calls) == sent


async def test_station_detail_keeps_names_when_map_is_slow(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    _install(lambda _r: httpx.Response(200, json=fx.rail_detail_body()))

    async def slow(_request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(5)
        return httpx.Response(200, json={"data": {"items": []}, "meta": {}})

    _install_map(slow)
    started = time.monotonic()
    resp = await _get(client, auth_cookies, verified_user, _detail_url(fx.RAIL_KEY))
    # 화면은 앞뒤 역을 0.5초만 기다린다. 5초를 다 기다리지 않는 것만 넉넉하게 본다.
    assert time.monotonic() - started < 3
    stop = resp.json()["data"]["routes"][0]["next"]["stops"][0]
    assert (stop["station_name"], stop["place"]) == ("역삼", None)


async def test_station_detail_drops_only_malformed_parts(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    good = {"code": "atm", "name": "현금인출기", "status": "no_data", "items": []}
    body = fx.rail_detail_body()
    body["routes"]["routes"][0]["previous"]["stop"]["identity_key"] = 7
    body["amenities"] = [
        {**good, "code": "new", "status": "planned"},
        {**good, "code": "floor", "items": [{"floor": 1}]},
        {**good, "code": "null", "items": None},
        "x",
        good,
    ]
    _install(lambda _r: httpx.Response(200, json=body))
    key = "서울교통공사|2호선|223|역삼"
    items = [
        {"identity_key": ["x"], "feature_id": "f"},
        {"identity_key": key, "feature_id": None, "lon": 127.0, "lat": 37.5},
    ]
    _install_map(lambda _r: httpx.Response(200, json={"data": {"items": items}, "meta": {}}))
    resp = await _get(client, auth_cookies, verified_user, _detail_url(fx.RAIL_KEY))
    assert resp.status_code == 200
    data = resp.json()["data"]
    route = data["routes"][0]
    previous, next_ = route["previous"]["stops"][0], route["next"]["stops"][0]
    assert (previous["station_name"], previous["identity_key"]) == ("교대(법원.검찰청)", None)
    assert (next_["station_name"], next_["place"]) == ("역삼", None)
    assert [amenity["code"] for amenity in data["amenities"]] == ["atm"]


async def test_station_detail_projects_amenities(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    item = {"ground": "지하", "floor": "1", "gate": "내부", "reference_date": "2025-12-31"}
    toilet = {
        "code": "toilet",
        "name": "화장실",
        "status": "listed",
        "items": [{**item, "operation_status": "운행"}],
        "reference_date": "2025-12-31",
        "collected_at": "2027-01-01T19:21:00Z",
    }
    locker = {"code": "locker", "name": "물품보관함", "status": "no_data", "items": []}
    body = {**fx.rail_detail_body(status="not_listed"), "amenities": [toilet, locker]}
    _install(lambda _r: httpx.Response(200, json=body))
    resp = await _get(client, auth_cookies, verified_user, _detail_url(fx.RAIL_KEY))
    shown, unknown = resp.json()["data"]["amenities"]
    assert (shown["status"], shown["reference_date"]) == ("listed", "2025-12-31")
    assert {k: v for k, v in shown["items"][0].items() if v is not None} == {
        "ground": "지하",
        "floor": "1",
        "gate": "내부",
        "operation_status": "운행",
    }
    assert (unknown["status"], unknown["items"]) == ("no_data", [])


@pytest.mark.parametrize("status", ["not_collected", "no_data", "not_listed", "unlinked"])
async def test_station_detail_without_routes_is_200(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, status: str
) -> None:
    _install(lambda _r: httpx.Response(200, json=fx.rail_detail_body(status=status)))
    resp = await _get(client, auth_cookies, verified_user, _detail_url(fx.RAIL_KEY))
    assert resp.status_code == 200
    data = resp.json()["data"]
    assert (data["status"], data["routes"]) == (status, [])


async def test_station_detail_known_neighbor_without_name_is_contract_error(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any
) -> None:
    body = fx.rail_detail_body(next_={"status": "known", "stop": None})
    _install(lambda _r: httpx.Response(200, json=body))
    resp = await _get(client, auth_cookies, verified_user, _detail_url(fx.RAIL_KEY))
    assert resp.status_code == 503
    assert resp.json()["error"]["details"] == {"reason": "upstream_contract"}


@pytest.mark.parametrize(
    ("code", "status", "reason"),
    [
        ("RAIL_STATION_NOT_FOUND", 404, "station_not_found"),
        ("RAIL_STATION_DETAIL_UNSUPPORTED", 404, "detail_unsupported"),
        (None, 503, "upstream_auth"),
    ],
)
async def test_station_detail_404_codes(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    code: str | None,
    status: int,
    reason: str,
) -> None:
    body = fx.problem_body(404, code) if code else {"detail": "Not Found"}
    _install(lambda _r: httpx.Response(404, json=body))
    resp = await _get(client, auth_cookies, verified_user, _detail_url(fx.RAIL_KEY))
    assert resp.status_code == status
    assert resp.json()["error"]["details"] == {"reason": reason}


@pytest.mark.parametrize(
    ("key", "status"), [(fx.GENERAL_RAIL_KEY, 404), ("..", 422), ("x" * 401, 422)]
)
async def test_station_detail_rejects_keys_before_transport(
    client: Any, verified_user: tuple[str, str], auth_cookies: Any, key: str, status: int
) -> None:
    fake = _install(lambda _r: httpx.Response(200, json=fx.rail_detail_body()))
    assert fake is not None
    resp = await _get(client, auth_cookies, verified_user, _detail_url(key))
    assert resp.status_code == status
    assert fake.requests == []


async def test_pinvi_bulkhead_full_sends_retry_after(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.clients.kor_travel_transport import KorTravelTransportUnavailable

    fake = _install(lambda _r: httpx.Response(200, json=fx.flights_body()))
    assert fake is not None

    async def full(*_args: Any, **_kwargs: Any) -> dict[str, Any]:
        raise KorTravelTransportUnavailable("full", code="BULKHEAD_FULL")

    monkeypatch.setattr(fake.client, "airport_flights", full)
    resp = await _get(client, auth_cookies, verified_user, _FLIGHTS)
    assert resp.status_code == 503
    assert resp.json()["error"]["details"] == {"reason": "busy"}
    assert resp.headers["Retry-After"] == "5"
