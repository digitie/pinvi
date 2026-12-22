"""소유 loopback HTTP와 실제 PG에서 provider 격리·회로·관측을 함께 검증한다."""

from __future__ import annotations

import asyncio
import json

import httpx
import pytest

from app.clients.kor_travel_geo import KorTravelGeoClient, KorTravelGeoUnavailable
from app.clients.kor_travel_map import KorTravelMapClient, KorTravelMapUnavailable
from app.clients.kor_travel_weather import KorTravelWeatherClient, KorTravelWeatherUnavailable
from app.middleware.api_call_logging import (
    ApiCallLoggingClient,
    api_call_event_hooks,
    close_api_call_logs,
)
from tests.ops_console_fixtures import fetch_call_rows, short_error


@pytest.mark.parametrize("provider", ["map", "geo", "weather"])
async def test_real_http_saturation_timeout_trial_and_log_batch(session_factory, provider) -> None:
    received = asyncio.Event()
    healthy = False
    requests = 0
    connections = set()
    now = [0.0]

    async def handle(reader, writer):
        nonlocal requests
        task = asyncio.current_task()
        connections.add(task)
        try:
            await reader.readuntil(b"\r\n\r\n")
            requests += 1
            received.set()
            if healthy:
                payload = (
                    {"status": "ok", "candidates": []}
                    if provider == "geo"
                    else {"data": [] if provider == "weather" else {}, "meta": {}}
                )
                body = json.dumps(payload).encode()
                writer.write(
                    f"HTTP/1.1 200 OK\r\nContent-Length: {len(body)}\r\nConnection: close\r\n\r\n".encode()
                    + body
                )
                await writer.drain()
            else:
                await reader.read()
        finally:
            writer.close()
            await writer.wait_closed()
            connections.discard(task)

    server = await asyncio.start_server(handle, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    http = ApiCallLoggingClient(
        base_url=f"http://127.0.0.1:{port}",
        timeout=1.0,
        event_hooks=api_call_event_hooks(provider=provider),
    )
    kwargs = {"max_attempts": 1, "max_concurrent_requests": 1, "clock": lambda: now[0]}
    if provider == "map":
        client = KorTravelMapClient(http, **kwargs)
        error = KorTravelMapUnavailable

        async def call():
            return await client.get_feature("fixture")
    elif provider == "geo":
        client = KorTravelGeoClient(http, api_key="fixture-private", **kwargs)
        error = KorTravelGeoUnavailable

        async def call():
            return await client.geocode(query="fixture")
    else:
        client = KorTravelWeatherClient(http, **kwargs)
        error = KorTravelWeatherUnavailable

        async def call():
            return await client.latest("fixture")

    pending = asyncio.create_task(call())
    try:
        await asyncio.wait_for(received.wait(), 2)
        with pytest.raises(error, match="동시 호출 상한"):
            await asyncio.wait_for(call(), 0.1)
        assert requests == 1
        pending.cancel()
        with pytest.raises(asyncio.CancelledError):
            await pending

        http.timeout = httpx.Timeout(0.03)
        for _ in range(3):
            with pytest.raises(error):
                await call()
        now[0] = 31.0
        with pytest.raises(error, match="회로 열림"):
            await call()
        assert requests == 4

        now[0] = 120.0
        healthy = True
        await call()
        assert requests == 5
    finally:
        pending.cancel()
        await asyncio.gather(pending, return_exceptions=True)
        await client.aclose()
        await close_api_call_logs()
        server.close()
        await server.wait_closed()
        if connections:
            await asyncio.wait_for(asyncio.gather(*connections), 2)

    rows = await fetch_call_rows(session_factory, target=provider)
    assert [short_error(row) for row in rows] == [
        "CancelledError",
        "ReadTimeout",
        "ReadTimeout",
        "ReadTimeout",
        None,
    ]
    assert "fixture-private" not in repr([row["url"] for row in rows])


@pytest.mark.parametrize(
    "provider,upstream_code,public_code,path",
    [
        (
            "map",
            "BULKHEAD_FULL",
            "FEATURE_SERVICE_UNAVAILABLE",
            "/features/in-bounds?bbox=129.0,35.0,129.2,35.2&zoom=12",
        ),
        (
            "map",
            "CIRCUIT_OPEN",
            "FEATURE_SERVICE_UNAVAILABLE",
            "/features/in-bounds?bbox=129.0,35.0,129.2,35.2&zoom=12",
        ),
        ("geo", "BULKHEAD_FULL", "GEOCODING_SERVICE_UNAVAILABLE", "/geo/search?query=fixture"),
        ("geo", "CIRCUIT_OPEN", "GEOCODING_SERVICE_UNAVAILABLE", "/geo/search?query=fixture"),
        ("geo", "UPSTREAM_BUSY", "GEOCODING_SERVICE_UNAVAILABLE", "/geo/search?query=fixture"),
    ],
)
async def test_public_unavailable_contract_hides_internal_resilience_code(
    client,
    verified_user,
    auth_cookies,
    provider,
    upstream_code,
    public_code,
    path,
) -> None:
    from app.clients.kor_travel_geo import get_kor_travel_geo_client
    from app.clients.kor_travel_map import get_kor_travel_map_client
    from app.main import app

    class Unavailable:
        async def features_in_bounds(self, **_kwargs):
            raise KorTravelMapUnavailable("fixture-private", code=upstream_code)

        async def search(self, **_kwargs):
            raise KorTravelGeoUnavailable("fixture-private", code=upstream_code)

    dependency = get_kor_travel_map_client if provider == "map" else get_kor_travel_geo_client
    app.dependency_overrides[dependency] = Unavailable
    try:
        response = await client.get(path, cookies=auth_cookies(verified_user[0]))
    finally:
        app.dependency_overrides.pop(dependency, None)
    assert response.status_code == 503
    payload = response.json()
    assert payload["error"]["code"] == public_code
    assert set(payload) == {"error"}
    assert set(payload["error"]) == {"code", "message"}
    assert response.headers["x-request-id"]
    assert "fixture-private" not in response.text
    assert upstream_code not in response.text
    if provider == "geo" and upstream_code != "CIRCUIT_OPEN":
        assert response.headers["retry-after"] == "1"
        assert "잠시 뒤 다시" in payload["error"]["message"]


@pytest.mark.parametrize(
    ("retry_after", "sent", "public_retry_after"),
    [(None, 2, "1"), ("30", 1, "30"), ("86400", 1, "60")],
)
async def test_geo_429_becomes_a_public_503_with_retry_after(
    client, verified_user, auth_cookies, retry_after, sent, public_retry_after
) -> None:
    """geo의 429 응답부터 공개 응답까지 실제 client로 잇는다."""
    from app.clients.kor_travel_geo import get_kor_travel_geo_client
    from app.main import app

    requests: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        requests.append(request.url.path)
        headers = {} if retry_after is None else {"Retry-After": retry_after}
        return httpx.Response(429, headers=headers, json={"error": {"code": "E0200"}})

    geo = KorTravelGeoClient(
        httpx.AsyncClient(base_url="http://geo.test", transport=httpx.MockTransport(handler)),
        api_key="fixture-private",
        backoff_base_seconds=0.0,
    )
    app.dependency_overrides[get_kor_travel_geo_client] = lambda: geo
    try:
        response = await client.get(
            "/geo/geocode?query=fixture", cookies=auth_cookies(verified_user[0])
        )
    finally:
        app.dependency_overrides.pop(get_kor_travel_geo_client, None)
        await geo.aclose()
    assert requests == ["/v2/geocode"] * sent
    assert response.status_code == 503
    assert response.headers["retry-after"] == public_retry_after
    error = response.json()["error"]
    assert error["code"] == "GEOCODING_SERVICE_UNAVAILABLE"
    assert "잠시 뒤 다시" in error["message"]
    assert "E0200" not in response.text
