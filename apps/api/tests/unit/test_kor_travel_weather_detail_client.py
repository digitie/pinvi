"""kor-travel-weather service 상세 client (ADR-086, weather ADR-107) — httpx.MockTransport."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from pydantic import SecretStr, ValidationError

from app.clients.kor_travel_weather_detail import (
    CONNECT_TIMEOUT_SECONDS,
    READ_TIMEOUT_SECONDS,
    SERVICE_TOKEN_HEADER,
    KorTravelWeatherDetailClient,
    KorTravelWeatherDetailNotFound,
    KorTravelWeatherDetailUnavailable,
    ResolvePick,
    create_kor_travel_weather_detail_client,
    weather_detail_configured,
)
from app.core.config import Settings
from tests import weather_detail_fixtures as fx

Handler = Callable[[httpx.Request], httpx.Response]
_BATCH = "/v1/service/weather/locations/batch"
_RESOLVE = "/v1/service/weather/resolve"


class _Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def _client(
    handler: Handler, *, clock: _Clock | None = None, **kwargs: Any
) -> tuple[KorTravelWeatherDetailClient, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    http = httpx.AsyncClient(base_url="http://weather.test", transport=httpx.MockTransport(record))
    client = KorTravelWeatherDetailClient(
        http, service_token=fx.TOKEN, clock=clock or _Clock(), **kwargs
    )
    return client, seen


def _ok(body: dict[str, Any]) -> Handler:
    return lambda _request: httpx.Response(200, json=body)


# ── 인증 헤더·요청 모양 ────────────────────────────────────────────────────────────────────


async def test_batch_sends_token_header_and_body() -> None:
    client, seen = _client(_ok(fx.batch_body([fx.kma_bundle()])))
    start = datetime.now(UTC) + timedelta(minutes=1)
    data = await client.batch(
        ["kma-grid-60-127", "airkorea-station-abc"],
        sections=["current", "forecasts", "alerts"],
        forecast_styles=["ultra_short", "short"],
        forecast_from=start,
        forecast_to=start + timedelta(days=1),
        daily_days=3,
    )
    assert data["items"][0]["location"]["location_id"] == fx.LOC_KMA
    request = seen[0]
    assert request.method == "POST"
    assert request.url.path == _BATCH
    assert request.headers[SERVICE_TOKEN_HEADER] == fx.TOKEN
    body = json.loads(request.content)
    assert body == {
        "location_ids": ["kma-grid-60-127", "airkorea-station-abc"],
        "sections": ["current", "forecasts", "alerts"],
        "forecast_styles": ["ultra_short", "short"],
        "forecast_from": start.isoformat(),
        "forecast_to": (start + timedelta(days=1)).isoformat(),
        "daily_days": 3,
    }
    timeout = request.extensions["timeout"]
    assert timeout["connect"] == CONNECT_TIMEOUT_SECONDS
    assert timeout["read"] == READ_TIMEOUT_SECONDS


async def test_resolve_sends_query_and_token() -> None:
    client, seen = _client(_ok(fx.resolve_body()))
    resolved = await client.resolve(lat=37.5665, lon=126.978, radius_m=20000.0)
    assert resolved.source_location_ids == (fx.LOC_AIR, fx.LOC_KMA)
    assert resolved.picks["current"] == ResolvePick("ok", fx.LOC_KMA)
    assert resolved.picks["forecasts.mid"] == ResolvePick("no_data", None)
    assert not resolved.degraded
    request = seen[0]
    assert request.method == "GET"
    assert request.url.path == _RESOLVE
    assert dict(request.url.params) == {"lat": "37.5665", "lon": "126.978", "radius_m": "20000.0"}
    assert request.headers[SERVICE_TOKEN_HEADER] == fx.TOKEN


@pytest.mark.parametrize(
    "kwargs",
    [
        {"location_ids": []},
        {"location_ids": [f"loc-{i}" for i in range(51)]},
        {"location_ids": ["a", "a"]},
        {"location_ids": ["a"], "sections": []},
        {"location_ids": ["a"], "forecast_styles": []},
        {"location_ids": ["a"], "daily_days": 0},
        {"location_ids": ["a"], "daily_days": 15},
        {"location_ids": ["a"], "forecast_from": datetime(2026, 12, 2, 9, 0)},  # naive
    ],
)
async def test_batch_rejects_inputs_weather_would_422(kwargs: dict[str, Any]) -> None:
    client, seen = _client(_ok(fx.batch_body([])))
    ids = kwargs.pop("location_ids")
    with pytest.raises(ValueError):
        await client.batch(ids, **kwargs)
    assert seen == []


@pytest.mark.parametrize(
    ("lat", "lon", "radius_m"),
    [(32.9, 127.0, None), (37.0, 132.1, None), (float("nan"), 127.0, None), (37.0, 127.0, 0.0)],
)
async def test_resolve_rejects_out_of_range_inputs(
    lat: float, lon: float, radius_m: float | None
) -> None:
    client, seen = _client(_ok(fx.resolve_body()))
    with pytest.raises(ValueError):
        await client.resolve(lat=lat, lon=lon, radius_m=radius_m)
    assert seen == []


def test_empty_token_is_rejected() -> None:
    http = httpx.AsyncClient(base_url="http://weather.test")
    with pytest.raises(ValueError):
        KorTravelWeatherDetailClient(http, service_token="   ")


# ── 오류 의미: 401·404·503 ─────────────────────────────────────────────────────────────────


async def test_401_is_upstream_auth_and_token_is_not_in_the_message() -> None:
    client, _ = _client(lambda _r: httpx.Response(401, json=fx.problem_body(401, "HTTP_ERROR")))
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await client.batch(["a"])
    assert info.value.code == "UPSTREAM_AUTH"
    assert fx.TOKEN not in str(info.value)


@pytest.mark.parametrize(
    ("status_code", "body", "code"),
    [
        (401, fx.problem_body(401, "HTTP_ERROR"), "UPSTREAM_AUTH"),
        (404, fx.problem_body(404, "HTTP_ERROR", "Not Found"), "UPSTREAM_DISABLED"),
    ],
)
async def test_auth_and_disabled_are_latched_for_a_minute(
    status_code: int, body: dict[str, Any], code: str
) -> None:
    # weather 쪽 token이 빠지면 상세를 열 때마다 왕복하지 않는다 — 60초 동안 같은 오류를 바로 준다.
    clock = _Clock()
    client, seen = _client(lambda _r: httpx.Response(status_code, json=body), clock=clock)
    with pytest.raises(KorTravelWeatherDetailUnavailable) as first:
        await client.batch(["a"])
    assert (first.value.code, first.value.retry_after) == (code, 60)
    clock.now += 15.0
    with pytest.raises(KorTravelWeatherDetailUnavailable) as latched:
        await client.resolve(lat=37.5, lon=127.0)
    assert (latched.value.code, latched.value.retry_after) == (code, 45)
    assert len(seen) == 1
    clock.now += 46.0
    with pytest.raises(KorTravelWeatherDetailUnavailable):
        await client.batch(["a"])
    assert len(seen) == 2


async def test_detail_unavailable_503_is_not_latched() -> None:
    client, seen = _client(
        lambda _r: httpx.Response(503, json=fx.problem_body(503, "DETAIL_UNAVAILABLE"))
    )
    for _ in range(2):
        with pytest.raises(KorTravelWeatherDetailUnavailable):
            await client.batch(["a"])
    assert len(seen) == 2


async def test_batch_404_means_the_surface_is_off() -> None:
    # 운영 weather에 service read token이 없으면 표면이 404 `Not Found`다 — "없음"이 아니라 "모른다".
    client, _ = _client(
        lambda _r: httpx.Response(404, json=fx.problem_body(404, "HTTP_ERROR", "Not Found"))
    )
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await client.batch(["a"])
    assert info.value.code == "UPSTREAM_DISABLED"


async def test_resolve_404_route_missing_is_unavailable_not_empty() -> None:
    client, _ = _client(
        lambda _r: httpx.Response(404, json=fx.problem_body(404, "HTTP_ERROR", "Not Found"))
    )
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await client.resolve(lat=37.5, lon=127.0)
    assert info.value.code == "UPSTREAM_DISABLED"


async def test_resolve_404_without_a_problem_body_is_unavailable_not_empty() -> None:
    client, _ = _client(lambda _r: httpx.Response(404, text="<html>not here</html>"))
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await client.resolve(lat=37.5, lon=127.0)
    assert info.value.code == "UPSTREAM_DISABLED"


async def test_resolve_404_no_location_is_not_found_and_cached() -> None:
    body = fx.all_fixtures()["problem_not_found"]
    client, seen = _client(lambda _r: httpx.Response(404, json=body))
    for _ in range(2):
        with pytest.raises(KorTravelWeatherDetailNotFound):
            await client.resolve(lat=37.5, lon=127.0, radius_m=20000.0)
    assert len(seen) == 1  # "없음"도 10분 캐시


async def test_503_detail_unavailable_keeps_code_and_retry_after_without_opening_circuit() -> None:
    clock = _Clock()
    client, seen = _client(
        lambda _r: httpx.Response(
            503,
            json=fx.problem_body(503, "DETAIL_UNAVAILABLE"),
            headers={"retry-after": "5"},
        ),
        clock=clock,
    )
    for _ in range(4):
        with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
            await client.batch(["a"])
        assert info.value.code == "DETAIL_UNAVAILABLE"
        assert info.value.retry_after == 5
    assert len(seen) == 4  # code 있는 503은 weather가 살아 있다는 뜻 — 회로가 열리지 않았다


async def test_codeless_5xx_opens_the_circuit_after_three() -> None:
    clock = _Clock()
    client, seen = _client(lambda _r: httpx.Response(502, text="bad gateway"), clock=clock)
    for _ in range(3):
        with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
            await client.batch(["a"])
        assert info.value.code == "UPSTREAM_UNAVAILABLE"
    clock.now += 20.0
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await client.batch(["a"])
    assert info.value.code == "CIRCUIT_OPEN"
    assert info.value.retry_after == 100  # 회로가 시험 호출을 받기까지 남은 초
    assert len(seen) == 3
    clock.now += 101.0  # open 120초 뒤 half-open 시험 하나
    with pytest.raises(KorTravelWeatherDetailUnavailable):
        await client.batch(["a"])
    assert len(seen) == 4


async def test_504_without_code_is_upstream_timeout() -> None:
    client, _ = _client(lambda _r: httpx.Response(504, text="gateway timeout"))
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await client.batch(["a"])
    assert info.value.code == "UPSTREAM_TIMEOUT"


async def test_422_is_a_contract_rejection() -> None:
    client, _ = _client(
        lambda _r: httpx.Response(422, json=fx.problem_body(422, "VALIDATION_ERROR"))
    )
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await client.batch(["a"])
    assert info.value.code == "UPSTREAM_REJECTED"


async def test_non_envelope_200_is_a_contract_error() -> None:
    client, _ = _client(lambda _r: httpx.Response(200, json=["not", "an", "envelope"]))
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await client.batch(["a"])
    assert info.value.code == "UPSTREAM_CONTRACT"


# ── timeout·연결 실패·동시 상한 ────────────────────────────────────────────────────────────


async def test_read_timeout_is_upstream_timeout() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    client, _ = _client(handler)
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await client.batch(["a"])
    assert info.value.code == "UPSTREAM_TIMEOUT"


async def test_connect_error_is_upstream_unavailable_and_counts_for_the_circuit() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused", request=request)

    client, seen = _client(handler)
    for _ in range(3):
        with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
            await client.resolve(lat=37.5, lon=127.0)
        assert info.value.code == "UPSTREAM_UNAVAILABLE"
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await client.resolve(lat=37.5, lon=127.0)
    assert info.value.code == "CIRCUIT_OPEN"
    assert len(seen) == 3


async def test_bulkhead_full_waits_then_rejects_without_calling() -> None:
    release = asyncio.Event()
    calls = 0

    class _Slow(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
            nonlocal calls
            calls += 1
            await release.wait()
            return httpx.Response(200, json=fx.batch_body([]), request=request)

    http = httpx.AsyncClient(base_url="http://weather.test", transport=_Slow())
    client = KorTravelWeatherDetailClient(
        http, service_token=fx.TOKEN, max_concurrent_requests=1, slot_wait_seconds=0.05
    )
    first = asyncio.create_task(client.batch(["a"]))
    await asyncio.sleep(0.01)
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await client.batch(["b"])
    assert info.value.code == "BULKHEAD_FULL"
    release.set()
    await first
    assert calls == 1


async def test_resolve_success_is_cached_by_coord_and_radius_until_ttl() -> None:
    clock = _Clock()
    client, seen = _client(
        lambda r: httpx.Response(
            200, json=fx.resolve_body(radius_m=float(r.url.params["radius_m"]))
        ),
        clock=clock,
    )
    first = await client.resolve(lat=37.5665, lon=126.978, radius_m=20000.0)
    second = await client.resolve(lat=37.5665, lon=126.978, radius_m=20000.0)
    assert second == first
    assert second.source_location_ids == (fx.LOC_AIR, fx.LOC_KMA)
    await client.resolve(lat=37.5665, lon=126.978, radius_m=50000.0)  # 다른 반경은 다른 키
    assert len(seen) == 2
    clock.now += 601.0
    await client.resolve(lat=37.5665, lon=126.978, radius_m=20000.0)
    assert len(seen) == 3


async def test_degraded_resolve_is_not_cached() -> None:
    # 어느 부분이든 `not_loaded`·`unavailable`인 해석은 10분 동안 붙잡지 않는다 — 다음 열기가 다시 묻는다.
    client, seen = _client(_ok(fx.all_fixtures()["resolve_degraded"]))
    first = await client.resolve(lat=37.5665, lon=126.978, radius_m=20000.0)
    assert first.degraded
    await client.resolve(lat=37.5665, lon=126.978, radius_m=20000.0)
    assert len(seen) == 2


async def test_resolve_contract_drift_is_upstream_contract() -> None:
    body = fx.resolve_body()
    del body["data"]["forecasts"]["short"]
    client, _ = _client(_ok(body))
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await client.resolve(lat=37.5665, lon=126.978)
    assert info.value.code == "UPSTREAM_CONTRACT"


async def test_batch_is_never_cached() -> None:
    client, seen = _client(_ok(fx.batch_body([fx.kma_bundle()])))
    await client.batch(["a"])
    await client.batch(["a"])
    assert len(seen) == 2


# ── 설정 ──────────────────────────────────────────────────────────────────────────────────


def _settings(**overrides: object) -> Settings:
    values: dict[str, object] = {
        "pinvi_environment": "test",
        "pinvi_kor_travel_weather_base_url": "http://weather.test",
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)  # type: ignore[arg-type]


def test_empty_or_blank_token_keeps_the_feature_off() -> None:
    assert create_kor_travel_weather_detail_client(_settings()) is None
    blank = _settings(pinvi_kor_travel_weather_service_token=SecretStr("  "))
    assert not weather_detail_configured(blank)
    assert create_kor_travel_weather_detail_client(blank) is None


def test_token_turns_the_feature_on() -> None:
    configured = _settings(pinvi_kor_travel_weather_service_token=SecretStr(fx.TOKEN))
    assert weather_detail_configured(configured)
    client = create_kor_travel_weather_detail_client(configured)
    assert isinstance(client, KorTravelWeatherDetailClient)


def test_token_must_differ_from_other_service_credentials() -> None:
    with pytest.raises(ValidationError):
        _settings(
            pinvi_kor_travel_weather_service_token=SecretStr("shared-token"),
            pinvi_kor_travel_transport_service_token=SecretStr("shared-token"),
        )
    with pytest.raises(ValidationError):
        _settings(pinvi_kor_travel_weather_service_token=SecretStr("has space"))


async def test_resolve_batch_order_duplicates_and_shared_cache() -> None:
    a, b = (37.5, 127.0), (35.0, 128.0)
    client, seen = _client(
        _ok({"data": {"items": [fx.resolve_body(lat=a[0], lon=a[1])["data"], None]}})
    )
    results = await client.resolve_batch([a, b, a], radius_m=20000)
    assert results[0] == results[2] and results[1] is None
    assert await client.resolve(lat=a[0], lon=a[1], radius_m=20000) == results[0]
    with pytest.raises(KorTravelWeatherDetailNotFound):
        await client.resolve(lat=b[0], lon=b[1], radius_m=20000)
    assert len(seen) == 1 and seen[0].url.path == _RESOLVE + "/batch"
    assert seen[0].headers[SERVICE_TOKEN_HEADER] == fx.TOKEN
    assert json.loads(seen[0].content) == {
        "coordinates": [{"lat": lat, "lon": lon} for lat, lon in (a, b)],
        "radius_m": 20000,
    }


async def test_short_response_is_not_absence() -> None:
    client, _ = _client(_ok({"data": {"items": []}}))
    with pytest.raises(KorTravelWeatherDetailUnavailable, match="길이"):
        await client.resolve_batch([(37.0, 127.0)], radius_m=20000)


async def test_parallel_reads_survive_first_caller_cancellation() -> None:
    started, release = asyncio.Event(), asyncio.Event()
    calls = 0

    async def handle(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        started.set()
        await release.wait()
        return httpx.Response(200, json=fx.batch_body([]))

    http = httpx.AsyncClient(base_url="http://weather.test", transport=httpx.MockTransport(handle))
    client = KorTravelWeatherDetailClient(http, service_token=fx.TOKEN)
    a = asyncio.create_task(client.batch(["a"]))
    await asyncio.wait_for(started.wait(), timeout=2)
    b = asyncio.create_task(client.batch(["a"]))
    await asyncio.sleep(0)
    a.cancel()
    with pytest.raises(asyncio.CancelledError):
        await a
    release.set()
    assert await b == fx.batch_body([])["data"]
    assert calls == 1
    await client.aclose()


async def test_resolve_batch_swapped_order_cannot_poison_cache() -> None:
    a, b = (37.5, 127.0), (35.0, 128.0)
    items = [fx.resolve_body(lat=y, lon=x)["data"] for y, x in (b, a)]
    client, _ = _client(_ok({"data": {"items": items}}))
    with pytest.raises(KorTravelWeatherDetailUnavailable, match="좌표"):
        await client.resolve_batch([a, b], radius_m=20000)
    assert not client._resolve_cache


@pytest.mark.parametrize("lat,lon", [(33.0, 124.0), (43.0, 132.0)])
async def test_batch_accepts_weather_bounds_and_shares_single_lookup(
    lat: float, lon: float
) -> None:
    client, seen = _client(_ok({"data": {"items": [None]}}))
    assert await client.resolve_batch([(lat, lon)], radius_m=20000) == [None]
    with pytest.raises(KorTravelWeatherDetailNotFound):
        await client.resolve(lat=lat, lon=lon, radius_m=20000)
    assert len(seen) == 1


@pytest.mark.parametrize(
    "lat,lon", [(43.001, 127), (37, 123.999), (float("nan"), 127), (37, float("inf"))]
)
async def test_invalid_coordinate_stops_entire_batch_before_io(lat: float, lon: float) -> None:
    client, seen = _client(_ok({"data": {}}))
    with pytest.raises(ValueError):
        await client.resolve_batch([(37, 127), (lat, lon)], radius_m=20000)
    with pytest.raises(ValueError):
        await client.resolve(lat=lat, lon=lon)
    assert not seen


@pytest.mark.parametrize("problem", ["lat", "lon", "radius", "missing", "empty", "foreign"])
@pytest.mark.parametrize("radius", [None, 20000.0])
async def test_bad_single_resolution_cannot_poison_batch_cache(
    problem: str, radius: float | None
) -> None:
    good = fx.resolve_body(["A"], lat=37, lon=127)["data"]
    bad = fx.resolve_body(["B"], lat=37, lon=127)
    data = bad["data"]
    if problem == "lat":
        data["requested"]["latitude"] = 36
    elif problem == "lon":
        data["requested"]["longitude"] = 128
    elif problem == "radius":
        data["requested"]["radius_m"] = 50000
    elif problem == "missing":
        del data["requested"]
    elif problem == "empty":
        data["source_location_ids"] = []
    else:
        data["source_location_ids"] = ["C"]

    def serve(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200, json=bad if request.method == "GET" else {"data": {"items": [good]}}
        )

    client, seen = _client(serve)
    try:
        with pytest.raises(KorTravelWeatherDetailUnavailable) as exc:
            await client.resolve(lat=37, lon=127, radius_m=radius)
        assert exc.value.code == "UPSTREAM_CONTRACT"
        result = await client.resolve_batch([(37, 127)], radius_m=20000)
        assert result[0] and result[0].source_location_ids == ("A",)
        assert await client.resolve(lat=37, lon=127) == result[0]
        assert [r.method for r in seen] == ["GET", "POST"]
    finally:
        await client.aclose()


@pytest.mark.parametrize("invalid", ["가", "\x00", "\x7f", "\x01", " "])
async def test_bad_header_rejected_before_request_slot(
    invalid: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    from unittest.mock import AsyncMock

    async with httpx.AsyncClient(base_url="http://weather.test") as http:
        client = KorTravelWeatherDetailClient(
            http, service_token=f"synthetic-prefix{invalid}suffix"
        )
        acquire = AsyncMock(side_effect=AssertionError("unexpected slot"))
        monkeypatch.setattr(client._slots, "acquire", acquire)
        assert client._headers is None
        with pytest.raises(KorTravelWeatherDetailUnavailable) as caught:
            await client.resolve_batch([(37.5, 127.0)], radius_m=20000)
        assert caught.value.code == "UPSTREAM_AUTH"
        assert "synthetic-prefix" not in str(caught.value)
        assert not client._pending
        acquire.assert_not_called()
