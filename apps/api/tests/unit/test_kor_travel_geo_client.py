"""kor-travel-geo v2 REST client 계약 테스트 (httpx.MockTransport)."""

from __future__ import annotations

import asyncio
import json as _json
from collections.abc import Awaitable, Callable

import httpx
import pytest

from app.clients.kor_travel_geo import (
    GEO_BUSY_CODE,
    KorTravelGeoBadRequest,
    KorTravelGeoClient,
    KorTravelGeoUnavailable,
)

Handler = Callable[[httpx.Request], httpx.Response]
GEO_KEY = "g" * 32


def _assert_geo_auth(request: httpx.Request) -> None:
    assert request.method == "POST"
    assert request.headers.get_list("X-KTG-API-Key") == [GEO_KEY]
    assert "key" not in request.url.params
    assert GEO_KEY not in str(request.url)
    assert GEO_KEY.encode() not in request.content


def _client(handler: Handler, **kwargs: object) -> KorTravelGeoClient:
    http = httpx.AsyncClient(
        base_url="http://kor-travel-geo.test",
        transport=httpx.MockTransport(handler),
    )
    params: dict[str, object] = {
        "api_key": GEO_KEY,
        "max_attempts": 2,
        "backoff_base_seconds": 0.0,
    }
    params.update(kwargs)
    return KorTravelGeoClient(http, **params)  # type: ignore[arg-type]


async def test_reverse_posts_v2_and_passes_lon_lat() -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        _assert_geo_auth(request)
        seen["path"] = request.url.path
        seen["body"] = _json.loads(request.content)
        return httpx.Response(200, json={"status": "ok", "candidates": [{"address": "광안동"}]})

    client = _client(handler)
    data = await client.reverse(lon=129.118, lat=35.155, radius_m=200)
    assert seen["path"] == "/v2/reverse"
    assert seen["body"] == {  # None은 제거, lon/lat 그대로
        "lon": 129.118,
        "lat": 35.155,
        "radius_m": 200,
        "include_region": True,
        "include_zipcode": True,
    }
    assert data["candidates"][0]["address"] == "광안동"
    await client.aclose()


async def test_search_uses_type_key() -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        _assert_geo_auth(request)
        seen["path"] = request.url.path
        seen["body"] = _json.loads(request.content)
        return httpx.Response(200, json={"status": "ok", "total": 0, "candidates": []})

    client = _client(handler)
    await client.search(query="테헤란로", kind="road", sig_cd="11680", size=20)
    assert seen["path"] == "/v2/search"
    body = seen["body"]
    assert isinstance(body, dict)
    assert body["type"] == "road" and body["query"] == "테헤란로" and body["size"] == 20
    await client.aclose()


async def test_regions_within_radius_posts_radius_km_and_levels() -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        _assert_geo_auth(request)
        seen["path"] = request.url.path
        seen["body"] = _json.loads(request.content)
        return httpx.Response(
            200,
            json={
                "status": "ok",
                "center": {"lon": 129.0, "lat": 35.0},
                "radius_km": 2.0,
                "sido": [],
                "sigungu": [],
                "emd": [],
            },
        )

    client = _client(handler)
    await client.regions_within_radius(
        lon=129.0, lat=35.0, radius_km=2.0, levels=["sigungu", "emd"]
    )
    assert seen["path"] == "/v2/regions/within-radius"
    assert seen["body"] == {  # v2 계약: radius_km + levels[] (구 radius_m/boundary_level 폐지)
        "lon": 129.0,
        "lat": 35.0,
        "radius_km": 2.0,
        "levels": ["sigungu", "emd"],
    }
    await client.aclose()


async def test_geo_forbidden_never_retries_with_query_key_or_leaks_to_healthz() -> None:
    paths: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        paths.append(request.url.path)
        if request.url.path == "/v1/healthz":
            assert "X-KTG-API-Key" not in request.headers
            assert "key" not in request.url.params
            return httpx.Response(200, json={"status": "ok"})
        _assert_geo_auth(request)
        return httpx.Response(403, json={"code": "FORBIDDEN"})

    client = _client(handler)
    try:
        with pytest.raises(KorTravelGeoBadRequest) as exc:
            await client.geocode(query="서울시청")
        assert exc.value.code == "FORBIDDEN"
        assert await client.healthz() == {"status": "ok"}
        assert paths == ["/v2/geocode", "/v1/healthz"]
    finally:
        await client.aclose()


async def test_missing_api_key_raises_unavailable_before_request() -> None:
    called = {"value": False}

    def handler(request: httpx.Request) -> httpx.Response:
        called["value"] = True
        return httpx.Response(200, json={"status": "ok", "candidates": []})

    client = _client(handler, api_key="")
    with pytest.raises(KorTravelGeoUnavailable):
        await client.search(query="테헤란로")
    assert called["value"] is False
    await client.aclose()


async def test_5xx_retries_then_unavailable() -> None:
    attempts = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        _assert_geo_auth(request)
        attempts["n"] += 1
        return httpx.Response(503, json={"code": "UPSTREAM"})

    client = _client(handler, max_attempts=3)
    with pytest.raises(KorTravelGeoUnavailable):
        await client.geocode(query="서울시청")
    assert attempts["n"] == 3
    await client.aclose()


@pytest.fixture
def slept(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    delays: list[float] = []

    async def sleep(seconds: float) -> None:
        delays.append(seconds)

    monkeypatch.setattr("app.clients.kor_travel_geo.asyncio.sleep", sleep)
    return delays


def _busy(retry_after: str | None = "1") -> httpx.Response:
    """geo가 동시 조회 제한으로 거절한 응답 모양."""
    headers = {} if retry_after is None else {"Retry-After": retry_after}
    return httpx.Response(429, headers=headers, json={"error": {"code": "E0200"}})


@pytest.mark.parametrize(
    ("retry_after", "waited"),
    # 없거나 0이거나 읽을 수 없으면 기본 간격만큼 기다린다. 바로 다시 보내지 않는다.
    [("1", 1.0), ("0", 0.2), (None, 0.2), ("soon", 0.2)],
)
async def test_429_is_retried_once_after_a_short_wait(
    slept: list[float], retry_after: str | None, waited: float
) -> None:
    answers = [_busy(retry_after), httpx.Response(200, json={"status": "OK", "candidates": []})]
    client = _client(lambda _request: answers.pop(0), backoff_base_seconds=0.2)
    assert (await client.geocode(query="서울시청"))["status"] == "OK"
    assert slept == [waited]
    await client.aclose()


async def test_429_twice_ends_as_busy_within_a_second(slept: list[float]) -> None:
    sent = {"n": 0}

    def handler(_request: httpx.Request) -> httpx.Response:
        sent["n"] += 1
        return _busy()

    # 운영 기본값(3회)이어도 429는 한 번만 다시 보낸다.
    client = _client(handler, max_attempts=3, backoff_base_seconds=0.2)
    with pytest.raises(KorTravelGeoUnavailable) as exc:
        await client.geocode(query="서울시청")
    assert exc.value.code == GEO_BUSY_CODE
    assert exc.value.retry_after_seconds == 1.0
    assert sent["n"] == 2
    assert sum(slept) <= 1.0

    # 자동완성처럼 한 번만 보내는 호출은 기다리지 않는다.
    slept.clear()
    with pytest.raises(KorTravelGeoUnavailable):
        await client.search(query="서울", max_attempts=1)
    assert sent["n"] == 3
    assert slept == []
    await client.aclose()


async def test_resend_after_429_is_a_single_attempt(slept: list[float]) -> None:
    answers = [_busy(), httpx.Response(503), httpx.Response(200, json={"status": "OK"})]
    client = _client(lambda _request: answers.pop(0), max_attempts=3)
    with pytest.raises(KorTravelGeoUnavailable) as exc:
        await client.geocode(query="서울시청")
    assert exc.value.code != GEO_BUSY_CODE
    assert len(answers) == 1  # 두 번만 보냈다.
    assert slept == [1.0]
    await client.aclose()


@pytest.mark.parametrize(
    ("retry_after", "answered_in"),
    [("30", 0.0), ("1", 3.0)],
    ids=["geo가 오래 기다리라고 함", "429가 늦게 옴"],
)
async def test_429_is_not_retried_when_it_would_take_too_long(
    slept: list[float], retry_after: str, answered_in: float
) -> None:
    now = [0.0]
    sent = {"n": 0}

    def handler(_request: httpx.Request) -> httpx.Response:
        sent["n"] += 1
        now[0] += answered_in
        return _busy(retry_after)

    client = _client(handler, max_attempts=3, clock=lambda: now[0])
    with pytest.raises(KorTravelGeoUnavailable) as exc:
        await client.geocode(query="서울시청")
    assert exc.value.code == GEO_BUSY_CODE
    assert exc.value.retry_after_seconds == float(retry_after)
    assert sent["n"] == 1
    assert slept == []
    await client.aclose()


async def test_429_uses_only_the_attempts_that_are_left(slept: list[float]) -> None:
    answers = [httpx.Response(503), _busy()]
    client = _client(lambda _request: answers.pop(0), max_attempts=2)
    with pytest.raises(KorTravelGeoUnavailable) as exc:
        await client.geocode(query="서울시청")
    assert exc.value.code == GEO_BUSY_CODE
    assert answers == []
    assert slept == [0.0]  # 503 뒤의 기존 재시도만 기다렸다.
    await client.aclose()


async def test_waiting_after_429_does_not_hold_a_slot(monkeypatch: pytest.MonkeyPatch) -> None:
    """여러 명이 429 뒤에 기다리는 동안 다른 사람의 조회는 그대로 된다."""
    waiting = 0
    all_waiting = asyncio.Event()
    resume = asyncio.Event()

    async def sleep(_seconds: float) -> None:
        nonlocal waiting
        waiting += 1
        if waiting == 8:
            all_waiting.set()
        await resume.wait()

    monkeypatch.setattr("app.clients.kor_travel_geo.asyncio.sleep", sleep)

    def handler(request: httpx.Request) -> httpx.Response:
        busy = request.url.path == "/v2/geocode" and not resume.is_set()
        return _busy() if busy else httpx.Response(200, json={"status": "OK"})

    client = _client(handler, max_concurrent_requests=8)
    calls = [asyncio.create_task(client.geocode(query=f"주소 {n}")) for n in range(8)]
    await asyncio.wait_for(all_waiting.wait(), 5)
    assert (await client.reverse(lon=127.0, lat=37.5))["status"] == "OK"
    resume.set()
    assert [answer["status"] for answer in await asyncio.gather(*calls)] == ["OK"] * 8
    await client.aclose()


async def test_429_does_not_open_the_circuit() -> None:
    busy = {"on": True}

    def handler(_request: httpx.Request) -> httpx.Response:
        return _busy() if busy["on"] else httpx.Response(200, json={"status": "OK"})

    client = _client(handler, max_attempts=1)
    for _ in range(20):
        with pytest.raises(KorTravelGeoUnavailable) as exc:
            await client.geocode(query="서울시청")
        assert exc.value.code == GEO_BUSY_CODE
    busy["on"] = False
    assert (await client.reverse(lon=127.0, lat=37.5))["status"] == "OK"
    await client.aclose()


async def _open_circuit(call: Callable[[], Awaitable[object]]) -> None:
    for _ in range(20):
        with pytest.raises(KorTravelGeoUnavailable) as exc:
            await call()
        if exc.value.code == "CIRCUIT_OPEN":
            return
    raise AssertionError("회로가 열리지 않았다")


async def test_429_on_the_trial_call_closes_the_circuit() -> None:
    now = [0.0]
    answer = {"response": httpx.Response(503)}
    client = _client(lambda _request: answer["response"], max_attempts=1, clock=lambda: now[0])
    await _open_circuit(lambda: client.geocode(query="서울시청"))

    now[0] += 3600
    answer["response"] = _busy()
    with pytest.raises(KorTravelGeoUnavailable) as exc:
        await client.geocode(query="서울시청")
    assert exc.value.code == GEO_BUSY_CODE
    # geo가 답했으므로 회로가 닫혀, 다음 조회를 바로 보낸다.
    answer["response"] = httpx.Response(200, json={"status": "OK"})
    assert (await client.geocode(query="서울시청"))["status"] == "OK"
    await client.aclose()


async def test_one_failure_after_a_busy_trial_does_not_reopen_the_circuit() -> None:
    now = [0.0]
    answers = [httpx.Response(503)] * 20
    client = _client(lambda _request: answers.pop(0), max_attempts=1, clock=lambda: now[0])
    await _open_circuit(lambda: client.geocode(query="서울시청"))

    now[0] += 3600
    answers[:] = [_busy(), httpx.Response(503), httpx.Response(200, json={"status": "OK"})]
    for _ in range(2):
        with pytest.raises(KorTravelGeoUnavailable):
            await client.geocode(query="서울시청")
    # 429로 회로가 닫혔으므로 그 뒤의 실패 한 번으로 다시 열리지 않는다.
    assert (await client.geocode(query="서울시청"))["status"] == "OK"
    await client.aclose()


async def test_background_timeouts_do_not_block_screen_lookups() -> None:
    timing_out = {"on": True}

    def handler(request: httpx.Request) -> httpx.Response:
        if timing_out["on"]:
            raise httpx.ReadTimeout("slow", request=request)
        return httpx.Response(200, json={"status": "OK"})

    client = _client(handler, max_attempts=1)
    await _open_circuit(lambda: client.reverse(lon=127.0, lat=37.5, background=True))
    timing_out["on"] = False
    assert (await client.reverse(lon=127.0, lat=37.5))["status"] == "OK"
    await client.aclose()


async def test_4xx_raises_bad_request_with_code() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(422, json={"code": "INVALID_QUERY"})

    client = _client(handler)
    with pytest.raises(KorTravelGeoBadRequest) as exc:
        await client.geocode(query="")
    assert exc.value.code == "INVALID_QUERY"
    await client.aclose()


async def test_transport_error_raises_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("boom", request=request)

    client = _client(handler)
    with pytest.raises(KorTravelGeoUnavailable):
        await client.reverse(lon=129.0, lat=35.0)
    await client.aclose()


async def test_search_attempt_override_sends_once_on_504() -> None:
    """자동완성은 geo 504(DB statement timeout)를 재시도하지 않는다 — 기본 client 설정은 그대로."""
    attempts = {"n": 0}
    seen_timeouts: list[object] = []

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        seen_timeouts.append(request.extensions.get("timeout"))
        return httpx.Response(504, json={"error": {"code": "E0504"}})

    client = _client(handler, max_attempts=3)
    with pytest.raises(KorTravelGeoUnavailable):
        await client.search(
            query="하회", kind="address", max_attempts=1, attempt_timeout_seconds=3.0
        )
    assert attempts["n"] == 1
    assert isinstance(seen_timeouts[0], dict)
    assert seen_timeouts[0]["read"] == 3.0

    attempts["n"] = 0
    with pytest.raises(KorTravelGeoUnavailable):
        await client.search(query="하회", kind="address")
    assert attempts["n"] == 3
    await client.aclose()
