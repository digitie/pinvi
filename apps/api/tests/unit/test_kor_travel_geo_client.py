"""kor-travel-geo v2 REST client 계약 테스트 (httpx.MockTransport)."""

from __future__ import annotations

import json as _json
from collections.abc import Callable

import httpx
import pytest

from app.clients.kor_travel_geo import (
    GEO_BUSY_CODE,
    KorTravelGeoBadRequest,
    KorTravelGeoClient,
    KorTravelGeoUnavailable,
)

Handler = Callable[[httpx.Request], httpx.Response]


def _client(handler: Handler, **kwargs: object) -> KorTravelGeoClient:
    http = httpx.AsyncClient(
        base_url="http://kor-travel-geo.test",
        transport=httpx.MockTransport(handler),
    )
    params: dict[str, object] = {
        "api_key": "test-vworld-key",
        "max_attempts": 2,
        "backoff_base_seconds": 0.0,
    }
    params.update(kwargs)
    return KorTravelGeoClient(http, **params)  # type: ignore[arg-type]


async def test_reverse_posts_v2_and_passes_lon_lat() -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["key"] = request.url.params.get("key")
        seen["body"] = _json.loads(request.content)
        return httpx.Response(200, json={"status": "ok", "candidates": [{"address": "광안동"}]})

    client = _client(handler)
    data = await client.reverse(lon=129.118, lat=35.155, radius_m=200)
    assert seen["path"] == "/v2/reverse"
    assert seen["key"] == "test-vworld-key"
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
        seen["path"] = request.url.path
        seen["key"] = request.url.params.get("key")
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
    assert seen["key"] == "test-vworld-key"
    assert seen["body"] == {  # v2 계약: radius_km + levels[] (구 radius_m/boundary_level 폐지)
        "lon": 129.0,
        "lat": 35.0,
        "radius_km": 2.0,
        "levels": ["sigungu", "emd"],
    }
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


async def test_429_is_retried_after_a_short_wait(slept: list[float]) -> None:
    answers = [_busy(), httpx.Response(200, json={"status": "OK", "candidates": []})]
    client = _client(lambda _request: answers.pop(0))
    assert (await client.geocode(query="서울시청"))["status"] == "OK"
    assert slept == [1.0]
    await client.aclose()


@pytest.mark.parametrize(
    ("retry_after", "waited"),
    [("1", 1.0), ("30", 1.0), ("0", 0.0), (None, 0.0), ("Wed, 23 Dec 2026 00:00:00 GMT", 0.0)],
)
async def test_429_ends_as_busy_not_bad_request(
    slept: list[float], retry_after: str | None, waited: float
) -> None:
    sent = {"n": 0}

    def handler(_request: httpx.Request) -> httpx.Response:
        sent["n"] += 1
        return _busy(retry_after)

    client = _client(handler)
    with pytest.raises(KorTravelGeoUnavailable) as exc:
        await client.geocode(query="서울시청")
    assert exc.value.code == GEO_BUSY_CODE
    assert sent["n"] == 2
    assert slept == [waited]

    # 자동완성처럼 한 번만 보내는 호출은 기다리지 않는다.
    with pytest.raises(KorTravelGeoUnavailable):
        await client.search(query="서울", max_attempts=1)
    assert sent["n"] == 3
    assert slept == [waited]
    await client.aclose()


async def test_429_does_not_open_the_circuit(slept: list[float]) -> None:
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
