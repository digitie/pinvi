"""Weather 보존 검사에서 두 인증 경계와 외부 호출 한도를 검증한다."""

from __future__ import annotations

import asyncio
from datetime import datetime
from typing import Any

import httpx
import pytest
from pydantic import SecretStr

from app.api.v1.telegram_planner import LEGACY_TOKEN_HEADER, TOKEN_HEADER
from app.clients.kor_travel_weather_detail import SERVICE_TOKEN_HEADER
from app.core.config import settings
from app.main import app
from tests.unit.test_kor_travel_weather_client import _LOCATION, _WEATHER_VALUE, _envelope

PATH = "/internal/weather/retention-horizon"
PLANNER = "p1" * 20
NEXT = "n2" * 20
WEATHER = "w3" * 20


@pytest.fixture
def probe(
    monkeypatch: pytest.MonkeyPatch,
) -> tuple[httpx.AsyncClient, list[httpx.Request], list[httpx.Response]]:
    monkeypatch.setattr(settings, "pinvi_telegram_planner_key", PLANNER)
    monkeypatch.setattr(settings, "pinvi_telegram_planner_key_next", NEXT)
    monkeypatch.setattr(settings, "pinvi_kor_travel_weather_service_token", SecretStr(WEATHER))
    monkeypatch.setattr(settings, "pinvi_kor_travel_weather_base_url", "https://weather.test")
    requests: list[httpx.Request] = []
    replies: list[httpx.Response] = []

    async def send(_self: object, request: httpx.Request) -> httpx.Response:
        requests.append(request)
        assert request.method == "GET"
        assert request.url.host == "weather.test"
        assert request.headers.get_list(SERVICE_TOKEN_HEADER) == [WEATHER]
        assert TOKEN_HEADER not in request.headers and LEGACY_TOKEN_HEADER not in request.headers
        assert "key" not in request.url.params and WEATHER not in str(request.url)
        return replies.pop(0)

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", send)
    return (
        httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://api.test"),
        requests,
        replies,
    )


def _resolve(location_id: str = "airkorea-station-abc") -> httpx.Response:
    return httpx.Response(
        200,
        json=_envelope(
            {
                "requested": {"latitude": 37.5665, "longitude": 126.978},
                "location": {**_LOCATION, "location_id": location_id},
                "distance_km": 0.27,
                "measurement_point": None,
                "source_locations": [],
                "latest": [],
                "forecast": [],
                "alerts": [],
            }
        ),
    )


@pytest.mark.parametrize("key", [PLANNER, NEXT])
async def test_fixed_read_only_pair_and_minimal_result(probe: Any, key: str) -> None:
    client, requests, replies = probe
    replies.extend(
        [
            _resolve(),
            httpx.Response(
                200,
                json=_envelope(
                    [
                        {**_WEATHER_VALUE, "collected_at": "2026-09-01T00:00:00Z"},
                        {
                            **_WEATHER_VALUE,
                            "known_at": None,
                            "collected_at": "2026-09-02T00:00:00Z",
                        },
                    ]
                ),
            ),
        ]
    )
    async with client:
        response = await client.post(PATH, headers={TOKEN_HEADER: key, LEGACY_TOKEN_HEADER: key})
    assert response.status_code == 200
    data = response.json()["data"]
    assert set(data) == {"location_id", "oldest_known_at"}
    assert data["location_id"] == _LOCATION["location_id"]
    assert datetime.fromisoformat(data["oldest_known_at"]) == datetime.fromisoformat(
        "2026-09-02T00:00:00Z"
    )
    resolve, forecast = requests
    assert resolve.url.path == "/v1/weather/resolve"
    assert dict(resolve.url.params) == {"lat": "37.5665", "lon": "126.978"}
    assert resolve.extensions["timeout"]["read"] == 60
    assert forecast.url.path == "/v1/weather/locations/airkorea-station-abc/forecast"
    assert forecast.extensions["timeout"]["read"] == 30
    assert set(forecast.url.params) == {"to", "limit", "history"}
    assert forecast.url.params["history"] == "true" and forecast.url.params["limit"] == "50"
    assert all(value not in response.text for value in (PLANNER, NEXT, WEATHER))


async def test_no_unauthorized_or_arbitrary_request(
    probe: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    client, requests, _ = probe
    async with client:
        for headers in (
            {},
            {TOKEN_HEADER: WEATHER},
            {TOKEN_HEADER: PLANNER, LEGACY_TOKEN_HEADER: NEXT},
            [(TOKEN_HEADER, PLANNER), (TOKEN_HEADER, PLANNER)],
        ):
            assert (await client.post(PATH, headers=headers)).status_code == 404
        client.headers[TOKEN_HEADER] = PLANNER
        assert (await client.get(PATH)).status_code == 405
        assert (await client.post(PATH + "?lat=1")).status_code == 400
        assert (await client.post(PATH, json={"url": "https://other.invalid"})).status_code == 400
        for value in (None, SecretStr(""), SecretStr(PLANNER), SecretStr(NEXT)):
            monkeypatch.setattr(settings, "pinvi_kor_travel_weather_service_token", value)
            assert (await client.post(PATH)).status_code == 409
    assert not requests


@pytest.mark.parametrize(("status", "expected"), [(302, 422), (401, 422), (403, 422), (503, 503)])
async def test_failure_does_not_retry_redirect_or_echo(
    probe: Any, status: int, expected: int
) -> None:
    client, requests, replies = probe
    replies.append(
        httpx.Response(status, headers={"Location": "https://other.invalid"}, text="private error")
    )
    async with client:
        response = await client.post(PATH, headers={TOKEN_HEADER: PLANNER})
    assert response.status_code == expected and len(requests) == 1
    assert "private error" not in response.text


async def test_bad_anchor_cannot_control_path(probe: Any) -> None:
    client, requests, replies = probe
    replies.append(_resolve("../other?x=1"))
    async with client:
        assert (await client.post(PATH, headers={TOKEN_HEADER: PLANNER})).status_code == 422
    assert len(requests) == 1


@pytest.mark.parametrize(
    "rows",
    [
        [],
        [{**_WEATHER_VALUE, "location_id": "other"}],
        [{**_WEATHER_VALUE, "known_at": "2026-01-01T24:00:00Z"}],
    ],
)
async def test_empty_or_invalid_observations(probe: Any, rows: list[dict[str, Any]]) -> None:
    client, requests, replies = probe
    replies.extend([_resolve(), httpx.Response(200, json=_envelope(rows))])
    async with client:
        response = await client.post(PATH, headers={TOKEN_HEADER: PLANNER})
    assert len(requests) == 2
    if rows:
        assert response.status_code == 422
    else:
        assert response.status_code == 200 and response.json()["data"]["oldest_known_at"] is None


async def test_overlapping_probe_is_rejected_and_lock_is_released(
    probe: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, requests, _ = probe
    started = asyncio.Event()
    release = asyncio.Event()

    async def slow_send(_self: object, request: httpx.Request) -> httpx.Response:
        requests.append(request)
        started.set()
        await release.wait()
        return httpx.Response(503)

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", slow_send)
    async with client:
        client.headers[TOKEN_HEADER] = PLANNER
        first = asyncio.create_task(client.post(PATH))
        try:
            await asyncio.wait_for(started.wait(), timeout=5)
            assert (await asyncio.wait_for(client.post(PATH), timeout=5)).status_code == 503
            assert len(requests) == 1
        finally:
            release.set()
            await first
        assert (await client.post(PATH)).status_code == 503
        assert len(requests) == 2
