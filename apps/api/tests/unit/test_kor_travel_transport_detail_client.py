"""kor-travel-transport 공항·역 시간표 export client (ADR-086) — httpx.MockTransport.

transport main 158e9ad3 `docs/service-airport-detail.md`·`docs/service-rail-station-detail.md`: 오늘만 부른다(날짜·방향을
보내지 않는다), 출도착·주차 read 30초·시간표 10초, 역 키는 경로 한 마디로 전부 인코딩, 일반철도 키는 부르지 않는다.
"""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from datetime import date
from typing import Any
from urllib.parse import quote

import httpx
import pytest

from app.clients.kor_travel_transport import (
    AIRPORT_READ_TIMEOUT_SECONDS,
    TIMETABLE_READ_TIMEOUT_SECONDS,
    KorTravelTransportClient,
    KorTravelTransportError,
    KorTravelTransportNotFound,
    KorTravelTransportUnavailable,
    is_general_rail_key,
)
from tests import transport_export_fixtures as fx

Handler = Callable[[httpx.Request], httpx.Response]
_TODAY = date(2026, 12, 2)


class _Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def _client(
    handler: Handler, *, clock: _Clock | None = None, **kwargs: Any
) -> tuple[KorTravelTransportClient, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    http = httpx.AsyncClient(
        base_url="http://transport.test", transport=httpx.MockTransport(record)
    )
    client = KorTravelTransportClient(
        http, service_token="svc-transport-token", clock=clock or _Clock(), **kwargs
    )
    return client, seen


async def test_flights_ask_for_today_both_directions_with_long_read_timeout() -> None:
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.flights_body()))
    body = await client.airport_flights("gmp", today=_TODAY)
    assert len(body["items"]) == 3
    request = seen[0]
    assert request.url.path == "/v1/service/exports/airports/GMP/flights"
    # 날짜·방향을 보내지 않는다 — transport가 자기 오늘, 두 방향 전체로 답한다.
    assert dict(request.url.params) == {}
    assert request.extensions["timeout"]["read"] == AIRPORT_READ_TIMEOUT_SECONDS
    await client.aclose()


async def test_flights_cache_60s_per_airport_and_korean_date() -> None:
    clock = _Clock()
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.flights_body()), clock=clock)
    await client.airport_flights("GMP", today=_TODAY)
    await client.airport_flights("gmp", today=_TODAY)
    assert len(seen) == 1
    await client.airport_flights("GMP", today=date(2026, 12, 3))
    assert len(seen) == 2  # 자정을 넘기면 다른 키
    clock.now += 61
    await client.airport_flights("GMP", today=date(2026, 12, 3))
    assert len(seen) == 3
    await client.aclose()


async def test_parking_cache_is_120s() -> None:
    clock = _Clock()
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.parking_body()), clock=clock)
    await client.airport_parking("GMP")
    clock.now += 119
    await client.airport_parking("GMP")
    assert len(seen) == 1
    clock.now += 2
    body = await client.airport_parking("GMP")
    assert len(seen) == 2
    assert seen[0].url.path == "/v1/service/exports/airports/GMP/parking"
    assert seen[0].extensions["timeout"]["read"] == AIRPORT_READ_TIMEOUT_SECONDS
    assert body["typical_now"]["label"] == "평소보다 붐빔"
    await client.aclose()


@pytest.mark.parametrize("iata", ["GM", "GMPX", "G1P", "../", "가나다"])
async def test_bad_iata_is_rejected_before_calling(iata: str) -> None:
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.parking_body()))
    with pytest.raises(ValueError):
        await client.airport_parking(iata)
    with pytest.raises(ValueError):
        await client.airport_flights(iata, today=_TODAY)
    assert seen == []
    await client.aclose()


async def test_timetable_encodes_the_whole_key_as_one_segment() -> None:
    key = "서울교통공사|9호선|9 22/1|신논현(교보)"
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.timetable_body()))
    await client.rail_station_timetable(key, today=_TODAY)
    request = seen[0]
    raw = request.url.raw_path.decode()
    assert raw.startswith("/v1/service/exports/rail-stations/")
    assert raw.endswith("/timetable")
    segment = raw.removeprefix("/v1/service/exports/rail-stations/").removesuffix("/timetable")
    # `/`·공백·`|`·한글이 모두 인코딩돼 경로가 한 마디다.
    assert "/" not in segment and " " not in segment and "|" not in segment
    assert "%2F" in segment
    assert dict(request.url.params) == {}
    assert request.extensions["timeout"]["read"] == TIMETABLE_READ_TIMEOUT_SECONDS
    await client.aclose()


async def test_timetable_cache_is_60s_per_key_and_date() -> None:
    clock = _Clock()
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.timetable_body()), clock=clock)
    await client.rail_station_timetable(fx.RAIL_KEY, today=_TODAY)
    await client.rail_station_timetable(fx.RAIL_KEY, today=_TODAY)
    assert len(seen) == 1
    clock.now += 61
    await client.rail_station_timetable(fx.RAIL_KEY, today=_TODAY)
    assert len(seen) == 2
    await client.aclose()


async def test_station_detail_encodes_the_key_and_caches_for_an_hour() -> None:
    clock = _Clock()
    body = fx.rail_detail_body(identity_key="운영|1.5호선|1/2|역 이름")
    client, seen = _client(lambda _r: httpx.Response(200, json=body), clock=clock)
    await client.rail_station_detail("운영|1.5호선|1/2|역 이름")
    raw = seen[0].url.raw_path.decode()
    segment = raw.removeprefix("/v1/service/exports/rail-stations/").removesuffix("/detail")
    assert raw.endswith("/detail")
    assert not set(segment) & set("/. |")
    clock.now += 3599
    await client.rail_station_detail("운영|1.5호선|1/2|역 이름")
    assert len(seen) == 1
    clock.now += 2
    await client.rail_station_detail("운영|1.5호선|1/2|역 이름")
    assert len(seen) == 2
    await client.aclose()


async def test_station_detail_cache_keeps_stations_apart_and_the_same_answer() -> None:
    other = "서울교통공사|2호선|201|시청"
    bodies = {
        fx.RAIL_KEY: fx.rail_detail_body(),
        other: fx.rail_detail_body(next_=fx.rail_neighbor("을지로입구"), identity_key=other),
    }

    def handler(request: httpx.Request) -> httpx.Response:
        key = next(key for key in bodies if quote(key, safe="") in request.url.raw_path.decode())
        return httpx.Response(200, json=bodies[key])

    client, seen = _client(handler)
    first = [await client.rail_station_detail(key) for key in bodies]
    assert [detail.identity_key for detail in first] == [fx.RAIL_KEY, other]
    assert [detail.routes[0].next.stops[0].station_name for detail in first] == [
        "역삼",
        "을지로입구",
    ]
    # 보관한 답은 처음 답과 같다.
    assert [await client.rail_station_detail(key) for key in bodies] == first
    assert len(seen) == 2
    await client.aclose()


@pytest.mark.parametrize(
    ("bad", "error"),
    [
        (httpx.Response(404, json=fx.problem_body(404, "RAIL_STATION_NOT_FOUND")), None),
        (httpx.Response(404, json={"detail": "Not Found"}), None),
        (httpx.Response(503, json=fx.problem_body(503, "TRANSIENT_DB")), "TRANSIENT_DB"),
        (
            httpx.Response(200, json=fx.rail_detail_body(next_={"status": "known", "stop": None})),
            "UPSTREAM_CONTRACT",
        ),
        (
            httpx.Response(200, json=fx.rail_detail_body(identity_key="다른|노선|1|역")),
            "UPSTREAM_CONTRACT",
        ),
        (
            httpx.Response(200, json={**fx.rail_detail_body(), "routes": {"status": "stored"}}),
            "UPSTREAM_CONTRACT",
        ),
    ],
    ids=["404", "404-no-code", "503", "known-without-stop", "other-station", "no-route-list"],
)
async def test_station_detail_failure_is_not_kept(bad: httpx.Response, error: str | None) -> None:
    """실패와 계약이 어긋난 200은 보관하지 않는다. transport가 고쳐지면 바로 다음 호출이 성공한다."""
    responses = [bad, httpx.Response(200, json=fx.rail_detail_body())]
    client, seen = _client(lambda _r: responses.pop(0))
    with pytest.raises(KorTravelTransportError) as caught:
        await client.rail_station_detail(fx.RAIL_KEY)
    if error is None:
        assert isinstance(caught.value, KorTravelTransportNotFound)
    else:
        assert isinstance(caught.value, KorTravelTransportUnavailable)
        assert caught.value.code == error
    detail = await client.rail_station_detail(fx.RAIL_KEY)
    assert detail.routes[0].previous.stops[0].station_name == "교대(법원.검찰청)"
    assert len(seen) == 2
    await client.aclose()


@pytest.mark.parametrize("where", ["routes", "meta"])
async def test_station_detail_stale_comes_from_either_mark(where: str) -> None:
    body = fx.rail_detail_body()
    if where == "routes":
        body["routes"]["stale"] = True
    else:
        body["meta"]["source_status"] = "stale"
    client, _seen = _client(lambda _r: httpx.Response(200, json=body))
    assert (await client.rail_station_detail(fx.RAIL_KEY)).stale is True
    await client.aclose()


async def test_station_detail_ignores_routes_that_are_not_stored() -> None:
    body = fx.rail_detail_body()
    body["routes"]["status"] = "not_listed"
    client, _seen = _client(lambda _r: httpx.Response(200, json=body))
    detail = await client.rail_station_detail(fx.RAIL_KEY)
    assert (detail.status, detail.routes) == ("not_listed", [])
    await client.aclose()


async def test_station_detail_without_routes_is_cached_for_five_minutes() -> None:
    clock = _Clock()
    body = fx.rail_detail_body(status="not_collected")
    client, seen = _client(lambda _r: httpx.Response(200, json=body), clock=clock)
    await client.rail_station_detail(fx.RAIL_KEY)
    clock.now += 299
    await client.rail_station_detail(fx.RAIL_KEY)
    assert len(seen) == 1
    clock.now += 2
    await client.rail_station_detail(fx.RAIL_KEY)
    assert len(seen) == 2
    await client.aclose()


async def test_station_detail_failures_do_not_stop_timetables() -> None:
    """역 상세가 이어서 실패해 회로가 열려도 시간표는 그대로 부른다."""

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/detail"):
            raise httpx.ConnectError("down", request=request)
        return httpx.Response(200, json=fx.timetable_body())

    client, _seen = _client(handler)
    codes = []
    for _ in range(12):
        with pytest.raises(KorTravelTransportUnavailable) as caught:
            await client.rail_station_detail(fx.RAIL_KEY)
        codes.append(caught.value.code)
    assert codes[-1] == "CIRCUIT_OPEN"
    body = await client.rail_station_timetable(fx.RAIL_KEY, today=_TODAY)
    assert body["station_name"] == "강남"
    await client.aclose()


async def test_general_rail_key_is_never_sent() -> None:
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.timetable_body()))
    with pytest.raises(ValueError):
        await client.rail_station_timetable(fx.GENERAL_RAIL_KEY, today=_TODAY)
    with pytest.raises(ValueError):
        await client.rail_station_timetable("x" * 401, today=_TODAY)
    for key in (fx.GENERAL_RAIL_KEY, "x" * 401, ".."):
        with pytest.raises(ValueError):
            await client.rail_station_detail(key)
    assert seen == []
    await client.aclose()


def test_general_rail_detection_by_prefix_or_source() -> None:
    assert is_general_rail_key("kric_general_portal:NAT010000")
    assert is_general_rail_key("한국철도공사|경부선|P123|서울", "kric_general_portal")
    assert not is_general_rail_key(fx.RAIL_KEY, "kric_public_file")


async def test_coded_404_and_503_keep_code_and_retry_after() -> None:
    responses = [
        httpx.Response(404, json=fx.problem_body(404, "AIRPORT_NO_PARKING_DATA")),
        httpx.Response(
            503,
            json=fx.problem_body(503, "FLIGHTS_RATE_LIMITED"),
            headers={"Retry-After": "240"},
        ),
    ]
    client, _seen = _client(lambda _r: responses.pop(0))
    with pytest.raises(KorTravelTransportNotFound) as missing:
        await client.airport_parking("GMP")
    assert missing.value.code == "AIRPORT_NO_PARKING_DATA"
    with pytest.raises(KorTravelTransportUnavailable) as limited:
        await client.airport_flights("GMP", today=_TODAY)
    assert limited.value.code == "FLIGHTS_RATE_LIMITED"
    assert limited.value.retry_after == 240
    await client.aclose()


async def test_slow_flights_do_not_take_fuel_or_parking_slots() -> None:
    """출도착 lane이 꽉 차도(제공기관 대기 최대 20초) 주유소·주차 lane은 바로 부른다."""
    release = asyncio.Event()

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/flights"):
            await release.wait()
            return httpx.Response(200, json=fx.flights_body())
        if request.url.path.endswith("/parking"):
            return httpx.Response(200, json=fx.parking_body())
        return httpx.Response(200, json=fx.history_body())

    http = httpx.AsyncClient(
        base_url="http://transport.test", transport=httpx.MockTransport(handler)
    )
    client = KorTravelTransportClient(
        http,
        service_token="t",
        max_concurrent_requests=1,
        detail_lane_concurrency=1,
        slot_wait_seconds=0.05,
        cache_ttl_seconds=0,
    )
    stuck = asyncio.create_task(client.airport_flights("GMP", today=_TODAY))
    await asyncio.sleep(0)
    with pytest.raises(KorTravelTransportUnavailable) as full:
        await client.airport_flights("CJU", today=_TODAY)
    assert full.value.code == "BULKHEAD_FULL"
    assert (await client.fuel_price_history(fx.STATION_KEY))["items"]
    assert (await client.airport_parking("GMP"))["airport_code"] == "GMP"
    release.set()
    await stuck
    await client.aclose()


async def test_flight_timeouts_open_only_the_flights_circuit() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/flights"):
            raise httpx.ReadTimeout("slow", request=request)
        return httpx.Response(200, json=fx.history_body())

    client, seen = _client(handler, cache_ttl_seconds=0)
    for _ in range(3):
        with pytest.raises(KorTravelTransportUnavailable):
            await client.airport_flights("GMP", today=_TODAY)
    with pytest.raises(KorTravelTransportUnavailable) as opened:
        await client.airport_flights("GMP", today=_TODAY)
    assert opened.value.code == "CIRCUIT_OPEN"
    assert (await client.fuel_price_history(fx.STATION_KEY))["items"]
    assert len(seen) == 4
    await client.aclose()


async def test_concurrent_flights_for_one_airport_share_one_request() -> None:
    """worker 안 single-flight — 같은 공항·날짜의 동시 요청은 진행 중인 한 건을 기다린다(대기자마다 사본)."""
    release = asyncio.Event()
    seen: list[httpx.Request] = []

    async def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        await release.wait()
        return httpx.Response(200, json=fx.flights_body(local_date=_TODAY.isoformat()))

    http = httpx.AsyncClient(
        base_url="http://transport.test", transport=httpx.MockTransport(handler)
    )
    client = KorTravelTransportClient(http, service_token="t", detail_lane_concurrency=1)
    first = asyncio.create_task(client.airport_flights("GMP", today=_TODAY))
    second = asyncio.create_task(client.airport_flights("gmp", today=_TODAY))
    await asyncio.sleep(0.01)
    release.set()
    a, b = await asyncio.gather(first, second)
    assert len(seen) == 1
    assert a == b and a is not b
    await client.aclose()


async def test_shared_flights_failure_reaches_every_waiter_and_is_not_kept() -> None:
    release = asyncio.Event()
    calls = 0

    async def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        await release.wait()
        return httpx.Response(503, json=fx.problem_body(503, "FLIGHTS_UPSTREAM_UNAVAILABLE"))

    http = httpx.AsyncClient(
        base_url="http://transport.test", transport=httpx.MockTransport(handler)
    )
    client = KorTravelTransportClient(http, service_token="t")
    tasks = [asyncio.create_task(client.airport_flights("GMP", today=_TODAY)) for _ in range(3)]
    await asyncio.sleep(0.01)
    release.set()
    results = await asyncio.gather(*tasks, return_exceptions=True)
    assert all(isinstance(r, KorTravelTransportUnavailable) for r in results)
    assert calls == 1
    # 실패는 남기지 않는다 — 다음 요청은 다시 부른다.
    with pytest.raises(KorTravelTransportUnavailable):
        await client.airport_flights("GMP", today=_TODAY)
    assert calls == 2
    await client.aclose()


async def test_flights_are_not_cached_when_transport_answers_another_day() -> None:
    """자정 무렵 transport의 "오늘"이 PinVi와 다르면 그 목록을 오늘 키에 캐시하지 않는다."""
    client, seen = _client(
        lambda _r: httpx.Response(200, json=fx.flights_body(local_date="2026-12-01"))
    )
    await client.airport_flights("GMP", today=_TODAY)
    await client.airport_flights("GMP", today=_TODAY)
    assert len(seen) == 2
    await client.aclose()


@pytest.mark.parametrize("key", [".", "..", "..."])
async def test_all_dot_rail_key_is_rejected_before_calling(key: str) -> None:
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.timetable_body()))
    with pytest.raises(ValueError):
        await client.rail_station_timetable(key, today=_TODAY)
    assert seen == []
    await client.aclose()


async def test_dots_in_rail_key_are_percent_encoded() -> None:
    """`.`도 인코딩해 httpx가 dot segment로 접지 않게 한다(경로가 다른 export로 새지 않는다)."""
    client, seen = _client(lambda _r: httpx.Response(200, json=fx.timetable_body()))
    await client.rail_station_timetable("운영|1.5호선|1|..역", today=_TODAY)
    raw = seen[0].url.raw_path.decode()
    assert raw.endswith("/timetable")
    segment = raw.removeprefix("/v1/service/exports/rail-stations/").removesuffix("/timetable")
    assert "." not in segment and "/" not in segment
    assert segment.count("%2E") == 3
    await client.aclose()
