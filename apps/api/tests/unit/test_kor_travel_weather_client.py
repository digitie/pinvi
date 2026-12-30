"""`kor-travel-weather` client 계약 테스트 (httpx.MockTransport, T-360/P1)."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

import httpx
import pytest

from app.clients import kor_travel_weather as kor_travel_weather_module
from app.clients.kor_travel_weather import (
    KorTravelWeatherBadRequest,
    KorTravelWeatherClient,
    KorTravelWeatherConnectFailed,
    KorTravelWeatherContractError,
    KorTravelWeatherDeadlineExhausted,
    KorTravelWeatherNotFound,
    KorTravelWeatherUnavailable,
    create_kor_travel_weather_client,
    kor_travel_weather_call_deadline,
    kor_travel_weather_timeout,
)
from app.core.config import Settings

Handler = Callable[[httpx.Request], httpx.Response]


def _client(handler: Handler, **kwargs: object) -> KorTravelWeatherClient:
    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(handler),
    )
    params: dict[str, object] = {"max_attempts": 2, "backoff_base_seconds": 0.0}
    params.update(kwargs)
    return KorTravelWeatherClient(http, **params)  # type: ignore[arg-type]


def _envelope(data: object) -> dict[str, object]:
    return {
        "data": data,
        "meta": {"request_id": "r1", "generated_at": "2026-09-17T00:00:00+09:00", "duration_ms": 1},
    }


_LOCATION = {
    "location_id": "airkorea-station-abc",
    "name": "중구",
    "latitude": 37.5,
    "longitude": 126.9,
    "nx": None,
    "ny": None,
    "region_code": None,
    "enabled": True,
    "metadata": {},
}

_WEATHER_VALUE = {
    "value_id": "wv1",
    "location_id": "airkorea-station-abc",
    "provider": "python-kma-api",
    "dataset_key": "kma_short_forecast",
    "weather_domain": "weather",
    "forecast_style": "short",
    "metric_key": "TMP",
    "metric_name": None,
    "source_metric_key": None,
    "source_metric_name": None,
    "value_number": 21.0,
    "value_text": None,
    "unit": "deg_c",
    "severity": None,
    "issued_at": None,
    "valid_at": None,
    "valid_from": None,
    "valid_until": None,
    "observed_at": None,
    "target_at": "2026-09-17T12:00:00+09:00",
    "known_at": "2026-09-17T00:00:00+09:00",
    "normalization_version": "kma-v1",
    "collected_at": "2026-09-17T00:00:00+09:00",
    "source_record_key": "sr1",
}


async def test_resolve_sends_lat_lon_radius_and_decodes() -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["params"] = dict(request.url.params)
        return httpx.Response(
            200,
            json=_envelope(
                {
                    "requested": {"latitude": 37.5665, "longitude": 126.978},
                    "location": _LOCATION,
                    "distance_km": 0.27,
                    "measurement_point": None,
                    "source_locations": [_LOCATION],
                    "latest": [_WEATHER_VALUE],
                    "forecast": [],
                    "alerts": [],
                }
            ),
        )

    client = _client(handler)
    result = await client.resolve(lat=37.5665, lon=126.978, radius_km=30)
    assert seen["path"] == "/v1/weather/resolve"
    assert seen["params"] == {"lat": "37.5665", "lon": "126.978", "radius_km": "30"}
    assert result.location.location_id == "airkorea-station-abc"
    assert len(result.source_locations) == 1
    assert result.latest[0].metric_key == "TMP"
    assert result.latest[0].target_at.tzinfo is not None
    await client.aclose()


async def test_resolve_rejects_out_of_range_coordinates_before_request() -> None:
    called = {"value": False}

    def handler(request: httpx.Request) -> httpx.Response:
        called["value"] = True
        return httpx.Response(200, json=_envelope({}))

    client = _client(handler)
    with pytest.raises(ValueError):
        await client.resolve(lat=50.0, lon=126.0)
    with pytest.raises(ValueError):
        await client.resolve(lat=37.0, lon=200.0)
    with pytest.raises(ValueError):
        await client.resolve(lat=37.0, lon=126.0, radius_km=501)
    assert called["value"] is False
    await client.aclose()


async def test_markers_sends_repeated_location_id_query() -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["ids"] = request.url.params.get_list("location_id")
        return httpx.Response(
            200,
            json=_envelope(
                [{"location_id": "a", "measurement_point": None, "latest": [], "alerts": []}]
            ),
        )

    client = _client(handler)
    result = await client.markers(["a", "b"])
    assert seen["path"] == "/v1/weather/markers"
    assert seen["ids"] == ["a", "b"]
    assert result[0].location_id == "a"
    await client.aclose()


async def test_markers_rejects_empty_and_over_cap_before_request() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=_envelope([]))

    client = _client(handler)
    with pytest.raises(ValueError):
        await client.markers([])
    with pytest.raises(ValueError):
        await client.markers([f"loc-{i}" for i in range(501)])
    await client.aclose()


async def test_latest_builds_path_and_decodes_list() -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["limit"] = request.url.params.get("limit")
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    client = _client(handler)
    result = await client.latest("loc-1", limit=50)
    assert seen["path"] == "/v1/weather/locations/loc-1/latest"
    assert seen["limit"] == "50"
    assert len(result) == 1
    await client.aclose()


async def test_nearby_sends_lat_lon_radius_limit_and_decodes() -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["params"] = dict(request.url.params)
        return httpx.Response(
            200,
            json=_envelope(
                [
                    {
                        **_LOCATION,
                        "distance_km": 1.2,
                        "measurement_point": None,
                        "latest": [_WEATHER_VALUE],
                        "forecast": [],
                        "alerts": [],
                    }
                ]
            ),
        )

    client = _client(handler)
    result = await client.nearby(lat=37.5665, lon=126.978, radius_km=10, limit=30)
    assert seen["path"] == "/v1/weather/nearby"
    assert seen["params"] == {"lat": "37.5665", "lon": "126.978", "radius_km": "10", "limit": "30"}
    assert result[0].location_id == "airkorea-station-abc"
    assert result[0].distance_km == 1.2
    assert result[0].latest[0].metric_key == "TMP"
    await client.aclose()


async def test_nearby_rejects_out_of_range_params_before_request() -> None:
    called = {"value": False}

    def handler(request: httpx.Request) -> httpx.Response:
        called["value"] = True
        return httpx.Response(200, json=_envelope([]))

    client = _client(handler)
    with pytest.raises(ValueError):
        await client.nearby(lat=50.0, lon=126.0)
    with pytest.raises(ValueError):
        await client.nearby(lat=37.0, lon=126.0, radius_km=501)
    with pytest.raises(ValueError):
        await client.nearby(lat=37.0, lon=126.0, limit=101)
    with pytest.raises(ValueError):
        await client.nearby(lat=37.0, lon=126.0, limit=0)
    assert called["value"] is False
    await client.aclose()


async def test_forecast_requires_aware_datetime() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json=_envelope([]))

    client = _client(handler)
    with pytest.raises(ValueError):
        await client.forecast("loc-1", from_=datetime(2026, 9, 17))  # naive
    await client.aclose()


async def test_forecast_sends_from_to_dataset_and_metric() -> None:
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["params"] = dict(request.url.params)
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    client = _client(handler)
    start = datetime(2026, 9, 17, 0, 0, tzinfo=UTC)
    end = datetime(2026, 9, 18, 0, 0, tzinfo=UTC)
    await client.forecast(
        "loc-1", from_=start, to=end, dataset_key="kma_short_forecast", metric_key="TMP"
    )
    params = seen["params"]
    assert isinstance(params, dict)
    assert params["from"] == start.isoformat()
    assert params["to"] == end.isoformat()
    assert params["dataset_key"] == "kma_short_forecast"
    assert params["metric_key"] == "TMP"
    assert "history" not in params  # False는 생략된다
    await client.aclose()


async def test_404_raises_not_found_with_problem_fields() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            404,
            json={
                "type": "about:blank",
                "title": "찾을 수 없음",
                "status": 404,
                "detail": "location을 찾을 수 없습니다.",
                "code": "HTTP_ERROR",
                "request_id": "r1",
            },
        )

    client = _client(handler)
    with pytest.raises(KorTravelWeatherNotFound) as exc:
        await client.latest("missing")
    assert exc.value.status_code == 404
    assert exc.value.code == "HTTP_ERROR"
    assert exc.value.detail == "location을 찾을 수 없습니다."
    await client.aclose()


async def test_422_raises_bad_request_with_problem_fields() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            422,
            json={
                "type": "about:blank",
                "title": "요청 검증 실패",
                "status": 422,
                "detail": "요청 값이 API 계약에 맞지 않습니다.",
                "code": "VALIDATION_ERROR",
                "request_id": "r1",
                "errors": [{"loc": ["query", "lat"], "msg": "too big", "type": "less_than_equal"}],
            },
        )

    client = _client(handler)
    with pytest.raises(KorTravelWeatherBadRequest) as exc:
        await client.latest("loc-1")
    assert exc.value.status_code == 422
    assert exc.value.code == "VALIDATION_ERROR"
    await client.aclose()


async def test_5xx_retries_then_unavailable() -> None:
    attempts = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        return httpx.Response(503, json={"code": "UPSTREAM"})

    client = _client(handler, max_attempts=3)
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.latest("loc-1")
    assert attempts["n"] == 3
    await client.aclose()


async def test_transport_error_raises_unavailable() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("boom", request=request)

    client = _client(handler)
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.latest("loc-1")
    await client.aclose()


async def test_missing_field_raises_contract_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        broken = dict(_WEATHER_VALUE)
        del broken["target_at"]
        return httpx.Response(200, json=_envelope([broken]))

    client = _client(handler)
    with pytest.raises(KorTravelWeatherContractError):
        await client.latest("loc-1")
    await client.aclose()


async def test_unexpected_extra_field_is_tolerated() -> None:
    """내부 소비자는 정확한 셰입을 핀하지 않는다 — 더해진 필드는 무시한다(필수·타입 검사는 유지)."""

    def handler(request: httpx.Request) -> httpx.Response:
        extended = dict(_WEATHER_VALUE)
        extended["unexpected_new_field"] = "surprise"
        return httpx.Response(200, json=_envelope([extended]))

    client = _client(handler)
    values = await client.latest("loc-1")
    assert values[0].metric_key == "TMP"
    await client.aclose()


async def test_additive_field_is_warned_once_per_key_set(caplog: pytest.LogCaptureFixture) -> None:
    """더해진 키가 실은 선택 필드의 개명이면 값이 조용히 빈다 — 운영 로그에 한 번은 보여야 한다."""
    kor_travel_weather_module._WARNED_ADDITIVE.clear()

    def handler(request: httpx.Request) -> httpx.Response:
        extended = dict(_WEATHER_VALUE)
        extended["renamed_value_field"] = 1.0
        return httpx.Response(200, json=_envelope([extended]))

    client = _client(handler)
    with caplog.at_level("DEBUG", logger=kor_travel_weather_module.__name__):
        await client.latest("loc-1")
        await client.latest("loc-1")
    warnings = [r for r in caplog.records if r.levelname == "WARNING" and "additive" in r.message]
    assert len(warnings) == 1
    assert "renamed_value_field" in warnings[0].message
    await client.aclose()


async def test_resolve_tolerates_additive_top_level_field() -> None:
    """2026-11-02 prod: weather가 resolve 응답에 `alert_scope_unverified`를 더하자 정확-집합 검사가
    모든 trip POI 날씨를 `unavailable`로 만들었다."""

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json=_envelope(
                {
                    "requested": {"latitude": 37.5665, "longitude": 126.978},
                    "location": _LOCATION,
                    "distance_km": 0.27,
                    "measurement_point": None,
                    "source_locations": [_LOCATION],
                    "latest": [_WEATHER_VALUE],
                    "forecast": [],
                    "alerts": [],
                    "alert_scope_unverified": True,
                }
            ),
        )

    client = _client(handler)
    result = await client.resolve(lat=37.5665, lon=126.978)
    assert result.location.location_id == "airkorea-station-abc"
    assert result.latest[0].metric_key == "TMP"
    await client.aclose()


async def test_missing_data_key_raises_contract_error() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"meta": {}})

    client = _client(handler)
    with pytest.raises(KorTravelWeatherContractError):
        await client.latest("loc-1")
    await client.aclose()


# ── ADR-074 결정 4: connect 분리 + 회로차단 (`kor-travel-weather.md` §8.3 "대응") ──────────
#
# 수용 전제는 **SYN을 버리는 호스트**다 — RST 호스트(연결 거부)는 변경 전에도 즉시 예외라
# 검사가 되지 않는다. 아래 `_syn_drop_handler`는 요청에 실린 connect timeout만큼 기다린 뒤
# `ConnectTimeout`을 낸다(커널이 SYN 재전송 끝에 포기하는 모양). MockTransport는 timeout을
# 집행하지 않으므로 handler가 그 몫을 한다.


def _syn_drop_handler(calls: list[float]) -> Callable[[httpx.Request], Any]:
    async def handler(request: httpx.Request) -> httpx.Response:
        connect = request.extensions["timeout"]["connect"]
        calls.append(connect)
        await asyncio.sleep(connect)
        raise httpx.ConnectTimeout("SYN dropped", request=request)

    return handler


class _FakeClock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


def test_settings_timeout_splits_connect_from_read() -> None:
    """기본 connect 2.0 s·read 10 s — `httpx.Timeout(10.0, connect=2.0)`."""
    app_settings = Settings()
    assert app_settings.pinvi_kor_travel_weather_connect_timeout_seconds == 2.0
    assert kor_travel_weather_timeout(app_settings) == httpx.Timeout(10.0, connect=2.0)


async def test_factory_client_carries_split_timeout() -> None:
    client = create_kor_travel_weather_client(
        Settings(
            pinvi_kor_travel_weather_timeout_seconds=10.0,
            pinvi_kor_travel_weather_connect_timeout_seconds=2.0,
        )
    )
    try:
        assert client._http.timeout == httpx.Timeout(10.0, connect=2.0)
    finally:
        await client.aclose()


async def test_syn_drop_call_is_bounded_by_connect_timeout_not_read() -> None:
    """회로 닫힘 첫 호출: attempt마다 connect 상한만 기다린다(read 상한이 아니다).

    실제 수치(connect 2 s, read 10 s)를 1/10로 줄여 잰다 — attempt ≤ connect, 호출 ≤
    attempts x connect + backoff. 단일 timeout이면 attempt마다 read 값(1.0)을 기다린다.
    """
    calls: list[float] = []
    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(_syn_drop_handler(calls)),
        timeout=kor_travel_weather_timeout(
            Settings(
                pinvi_kor_travel_weather_timeout_seconds=1.0,
                pinvi_kor_travel_weather_connect_timeout_seconds=0.2,
            )
        ),
    )
    client = KorTravelWeatherClient(http, max_attempts=3, backoff_base_seconds=0.0)
    loop = asyncio.get_running_loop()
    started = loop.time()
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.latest("loc-1")
    elapsed = loop.time() - started
    assert calls == [0.2, 0.2, 0.2]
    assert elapsed < 3 * 0.2 + 0.3
    await client.aclose()


async def test_circuit_opens_after_three_failed_logical_calls() -> None:
    """단위는 논리 호출(attempt 아님): 3회 연속 실패 → open 동안 transport 0회·즉시 Unavailable."""
    attempts = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        return httpx.Response(503, json={"code": "UPSTREAM"})

    clock = _FakeClock()
    client = _client(handler, max_attempts=2, clock=clock)
    for _ in range(2):
        with pytest.raises(KorTravelWeatherUnavailable):
            await client.latest("loc-1")
    # 논리 호출 2회 = attempt 4회. attempt 수로 셌다면 이미 열렸을 것이다.
    assert attempts["n"] == 4
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.latest("loc-1")
    assert attempts["n"] == 6

    # open: transport를 부르지 않고 즉시 실패한다 — 같은 엔드포인트(location_id 무관)는 같은 회로다.
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        await client.latest("loc-1")
    clock.now += 29.9
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        await client.latest("loc-2")
    assert attempts["n"] == 6
    # 회로는 엔드포인트마다다(T-378) — 다른 엔드포인트는 여전히 transport에 닿는다.
    with pytest.raises(KorTravelWeatherUnavailable) as exc_info:
        await client.markers(["loc-1"])
    assert "회로 열림" not in str(exc_info.value)
    assert attempts["n"] == 8
    await client.aclose()


async def test_circuit_half_open_trial_closes_on_success_and_reopens_on_failure() -> None:
    fail = {"on": True}
    attempts = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        if fail["on"]:
            return httpx.Response(503, json={"code": "UPSTREAM"})
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    clock = _FakeClock()
    client = _client(handler, max_attempts=1, clock=clock)
    for _ in range(3):
        with pytest.raises(KorTravelWeatherUnavailable):
            await client.latest("loc-1")
    assert attempts["n"] == 3

    # open 간격 뒤 half-open 시험 1회 — 실패면 다시 open 간격 동안 대기한다.
    clock.now += kor_travel_weather_module._CIRCUIT_OPEN_SECONDS
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.latest("loc-1")
    assert attempts["n"] == 4
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        await client.latest("loc-1")
    assert attempts["n"] == 4

    # 다시 open 간격 뒤 시험이 성공하면 닫히고 이후 호출은 정상이다.
    clock.now += kor_travel_weather_module._CIRCUIT_OPEN_SECONDS
    fail["on"] = False
    assert len(await client.latest("loc-1")) == 1
    assert len(await client.latest("loc-1")) == 1
    assert attempts["n"] == 6
    await client.aclose()


async def test_circuit_half_open_admits_only_one_trial_at_a_time() -> None:
    release = asyncio.Event()
    attempts = {"n": 0}

    async def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        if attempts["n"] <= 3:
            return httpx.Response(503, json={"code": "UPSTREAM"})
        await release.wait()
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    clock = _FakeClock()
    client = _client(handler, max_attempts=1, clock=clock)
    for _ in range(3):
        with pytest.raises(KorTravelWeatherUnavailable):
            await client.latest("loc-1")
    clock.now += kor_travel_weather_module._CIRCUIT_OPEN_SECONDS
    trial = asyncio.create_task(client.latest("loc-1"))
    for _ in range(5):
        await asyncio.sleep(0)
    # 시험 호출이 진행 중이면 다른 호출은 transport에 닿지 않는다(닿으면 handler가 멈추므로
    # 상한을 둔다 — 회귀가 hang이 아니라 실패로 보이게).
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        async with asyncio.timeout(2.0):
            await client.latest("loc-1")
    release.set()
    assert len(await trial) == 1
    assert attempts["n"] == 4
    await client.aclose()


async def test_cancelled_trial_releases_half_open_slot() -> None:
    """결과 없이 취소된 시험 호출은 회로 상태를 바꾸지 않고 시험 자리만 돌려준다."""
    attempts = {"n": 0}
    hang = {"on": True}

    async def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        if attempts["n"] <= 3:
            return httpx.Response(503, json={"code": "UPSTREAM"})
        if hang["on"]:
            await asyncio.Event().wait()
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    clock = _FakeClock()
    client = _client(handler, max_attempts=1, clock=clock)
    for _ in range(3):
        with pytest.raises(KorTravelWeatherUnavailable):
            await client.latest("loc-1")
    clock.now += kor_travel_weather_module._CIRCUIT_OPEN_SECONDS
    trial = asyncio.create_task(client.latest("loc-1"))
    for _ in range(5):
        await asyncio.sleep(0)
    trial.cancel()
    with pytest.raises(asyncio.CancelledError):
        await trial
    hang["on"] = False
    async with asyncio.timeout(2.0):
        assert len(await client.latest("loc-1")) == 1
    await client.aclose()


async def test_4xx_is_not_a_circuit_failure() -> None:
    """404/422는 피호출자가 살아 있다는 뜻이다 — 회로 실패로 세지 않는다."""
    attempts = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        return httpx.Response(404, json={"code": "NOT_FOUND"})

    client = _client(handler, clock=_FakeClock())
    for _ in range(5):
        with pytest.raises(KorTravelWeatherNotFound):
            await client.latest("loc-1")
    assert attempts["n"] == 5
    await client.aclose()


async def test_success_resets_consecutive_failure_count() -> None:
    script = iter([503, 503, 200, 503, 503, 200])
    attempts = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        code = next(script)
        if code == 200:
            return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))
        return httpx.Response(code, json={"code": "UPSTREAM"})

    client = _client(handler, max_attempts=1, clock=_FakeClock())
    for expect_ok in (False, False, True, False, False, True):
        if expect_ok:
            await client.latest("loc-1")
        else:
            with pytest.raises(KorTravelWeatherUnavailable):
                await client.latest("loc-1")
    assert attempts["n"] == 6
    await client.aclose()


async def test_late_non_trial_failure_does_not_free_half_open_slot() -> None:
    """회로가 열리기 전에 출발한 옛 호출의 늦은 실패가 진행 중인 시험 자리를 비우면 안 된다."""
    release_old = asyncio.Event()
    attempts = {"n": 0}

    async def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        n = attempts["n"]
        if n == 1:  # 옛 호출 A — 회로가 닫혀 있을 때 출발, 나중에 실패
            await release_old.wait()
            return httpx.Response(503, json={"code": "UPSTREAM"})
        if n <= 4:  # 연속 실패 3회 → open
            return httpx.Response(503, json={"code": "UPSTREAM"})
        if n == 5:  # half-open 시험 호출 T — 끝나지 않는다
            await asyncio.Event().wait()
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    clock = _FakeClock()
    client = _client(handler, max_attempts=1, clock=clock)
    old_call = asyncio.create_task(client.latest("loc-1"))
    for _ in range(5):
        await asyncio.sleep(0)
    for _ in range(3):
        with pytest.raises(KorTravelWeatherUnavailable):
            await client.latest("loc-1")
    clock.now += kor_travel_weather_module._CIRCUIT_OPEN_SECONDS
    trial = asyncio.create_task(client.latest("loc-1"))
    for _ in range(5):
        await asyncio.sleep(0)
    assert attempts["n"] == 5

    release_old.set()
    with pytest.raises(KorTravelWeatherUnavailable):
        await old_call
    clock.now += kor_travel_weather_module._CIRCUIT_OPEN_SECONDS
    # 시험 T가 아직 진행 중이므로 두 번째 시험은 허가되지 않는다.
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        async with asyncio.timeout(2.0):
            await client.latest("loc-1")
    assert attempts["n"] == 5
    trial.cancel()
    with pytest.raises(asyncio.CancelledError):
        await trial
    await client.aclose()


def _hanging_handler(read_waits: list[float]) -> Callable[[httpx.Request], Any]:
    """연결은 받고 응답하지 않는 피호출자 — 요청의 read timeout만큼 기다린 뒤 `ReadTimeout`."""

    async def handler(request: httpx.Request) -> httpx.Response:
        read = request.extensions["timeout"]["read"]
        read_waits.append(read)
        await asyncio.sleep(read)
        raise httpx.ReadTimeout("no response", request=request)

    return handler


async def test_read_timeout_is_not_retried() -> None:
    """2026-11-02 prod 점검: 연결은 됐는데 응답이 늦은 호출을 재시도하면 단건 날씨 카드가 read
    10 s x 3회 + backoff ≈ 31 s를 붙잡았다(브라우저 연결 슬롯을 점유). 같은 피호출자는 다시 보내도
    같은 만큼 느리다 — read timeout은 1회로 끝낸다."""
    read_waits: list[float] = []
    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(_hanging_handler(read_waits)),
        timeout=httpx.Timeout(0.05, connect=0.05),
    )
    client = KorTravelWeatherClient(http, max_attempts=3, backoff_base_seconds=0.0)
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.latest("loc-1")
    assert len(read_waits) == 1
    await client.aclose()


def _card_scope(loop: asyncio.AbstractEventLoop, budget: float) -> Any:
    """단건 카드와 같은 범위 — `/resolve`만, 예산 절반 이상 받은 attempt만 센다."""
    return kor_travel_weather_call_deadline(
        loop.time() + budget,
        count_short_timeouts_for=("resolve",),
        min_counted_remaining=budget / 2,
    )


async def test_card_scope_counts_short_deadline_resolve_timeouts_so_the_circuit_opens() -> None:
    """리뷰: 단건 카드 예산(≈3.9 s)은 read(10 s)의 절반보다 짧아 deadline에 깎인 timeout이 '소진'으로
    분류됐다 — 응답하지 않는 `/resolve`를 카드 트래픽으로는 영영 세지 못했다. 카드 범위는 센다."""
    read_waits: list[float] = []
    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(_hanging_handler(read_waits)),
        timeout=httpx.Timeout(0.2, connect=0.2),
    )
    client = KorTravelWeatherClient(http, max_attempts=3, backoff_base_seconds=0.0)
    loop = asyncio.get_running_loop()
    for _ in range(3):
        with _card_scope(loop, 0.05):
            with pytest.raises(KorTravelWeatherUnavailable):
                await client.resolve(lat=36.7, lon=128.8)
    with _card_scope(loop, 0.05):
        with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
            await client.resolve(lat=36.7, lon=128.8)
    assert len(read_waits) == 3
    # 카드의 실패는 카드 전용 회로에 쌓였다 — trip view 등이 공유하는 `resolve` 회로는 닫힌 채다.
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.resolve(lat=36.7, lon=128.8)
    assert len(read_waits) == 4
    await client.aclose()


async def test_card_scope_does_not_count_attempts_below_the_card_minimum() -> None:
    """카드 예산의 절반도 못 받은 attempt(예산 끝에서 시작한 호출)는 세지 않는다."""
    read_waits: list[float] = []
    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(_hanging_handler(read_waits)),
        timeout=httpx.Timeout(1.0, connect=0.2),
    )
    client = KorTravelWeatherClient(http, max_attempts=3, backoff_base_seconds=0.0)
    loop = asyncio.get_running_loop()
    for _ in range(4):
        with _card_scope(loop, 0.2):
            await asyncio.sleep(0.12)  # 남은 시간 ≈0.08 < 최소 0.1
            with pytest.raises(KorTravelWeatherDeadlineExhausted):
                await client.resolve(lat=36.7, lon=128.8)
    assert len(read_waits) == 4
    await client.aclose()


async def test_pool_timeout_is_not_a_weather_failure() -> None:
    """우리 쪽 httpx 연결 풀 경합(`PoolTimeout`)은 피호출자 장애가 아니다 — 회로를 열지 않는다."""
    attempts = {"n": 0}

    def pool_busy(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        raise httpx.PoolTimeout("pool busy", request=request)

    client = _client(pool_busy, max_attempts=3)
    for _ in range(4):
        with pytest.raises(KorTravelWeatherDeadlineExhausted, match="연결 풀"):
            await client.latest("loc-1")
    assert attempts["n"] == 4
    await client.aclose()


async def test_card_scope_respects_a_shared_circuit_opened_by_long_budget_calls() -> None:
    """trip view(긴 예산)가 연 공유 `resolve` 회로를 카드도 존중한다 — 죽은 `/resolve`에 카드가 더 매달리지
    않게. 카드는 그 회로의 시험 자리를 잡지 않는다."""
    attempts = {"n": 0}

    def fail(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        return httpx.Response(503, json={"code": "UPSTREAM"})

    client = _client(fail, max_attempts=1)
    for _ in range(3):
        with pytest.raises(KorTravelWeatherUnavailable):
            await client.resolve(lat=36.7, lon=128.8)
    assert attempts["n"] == 3
    loop = asyncio.get_running_loop()
    with _card_scope(loop, 5.0):
        with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
            await client.resolve(lat=36.7, lon=128.8)
    assert attempts["n"] == 3
    await client.aclose()


async def test_pool_phase_timeout_is_capped_below_the_attempt_budget() -> None:
    """pool 단계 timeout이 attempt 전체 timeout보다 먼저 나야 풀 경합이 `PoolTimeout`으로 드러난다."""
    seen: dict[str, float] = {}

    def record(request: httpx.Request) -> httpx.Response:
        seen.update(request.extensions["timeout"])
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    client = _client(record)
    loop = asyncio.get_running_loop()
    with kor_travel_weather_call_deadline(loop.time() + 0.5):
        await client.latest("loc-1")
    assert seen["pool"] < seen["read"]
    await client.aclose()


def test_card_scope_rejects_a_bare_string() -> None:
    with pytest.raises(TypeError):
        with kor_travel_weather_call_deadline(0.0, count_short_timeouts_for="resolve"):
            pass


async def test_card_scope_does_not_count_latest_forecast_shared_with_trip_view() -> None:
    """재리뷰: latest·forecast 회로는 trip view와 공유한다 — 카드의 짧은 예산에서 잘린 것(느리지만 살아
    있는 4~9 s 응답 포함)으로 그 회로를 열지 않는다."""
    read_waits: list[float] = []
    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(_hanging_handler(read_waits)),
        timeout=httpx.Timeout(0.2, connect=0.2),
    )
    client = KorTravelWeatherClient(http, max_attempts=3, backoff_base_seconds=0.0)
    loop = asyncio.get_running_loop()
    for _ in range(4):
        with _card_scope(loop, 0.05):
            with pytest.raises(KorTravelWeatherDeadlineExhausted):
                await client.latest("loc-1")
    # 회로가 닫힌 채라 네 번 모두 transport에 닿았다
    assert len(read_waits) == 4
    await client.aclose()


async def test_connect_failure_and_5xx_are_still_retried() -> None:
    attempts = {"connect": 0, "5xx": 0}

    def refuse(request: httpx.Request) -> httpx.Response:
        attempts["connect"] += 1
        raise httpx.ConnectError("refused", request=request)

    client = _client(refuse, max_attempts=3)
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.latest("loc-1")
    assert attempts["connect"] == 3
    await client.aclose()

    def upstream(request: httpx.Request) -> httpx.Response:
        attempts["5xx"] += 1
        return httpx.Response(502, json={"code": "UPSTREAM"})

    client = _client(upstream, max_attempts=3)
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.latest("loc-1")
    assert attempts["5xx"] == 3
    await client.aclose()


async def test_call_deadline_caps_attempt_timeout_and_counts_as_failure() -> None:
    """호출자 deadline 안에서는 attempt timeout이 남은 시간으로 깎여 **실패로 끝난다**.

    바깥 `asyncio.timeout` 취소는 회로 실패로 세지 않으므로, 이것이 없으면 응답하지 않는
    피호출자(read 10 s x 3회)는 trip view 예산(10 s)에 늘 취소돼 회로를 열지 못한다. attempt
    예산(0.15 s)이 정상 read(0.2 s)의 절반 이상이라 "의미 있는 예산"으로 센다.
    """
    read_waits: list[float] = []
    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(_hanging_handler(read_waits)),
        timeout=httpx.Timeout(0.2, connect=0.2),
    )
    client = KorTravelWeatherClient(http, max_attempts=3, backoff_base_seconds=0.0)
    loop = asyncio.get_running_loop()
    for _ in range(3):
        started = loop.time()
        with kor_travel_weather_call_deadline(started + 0.15):
            with pytest.raises(KorTravelWeatherUnavailable):
                await client.latest("loc-1")
        assert loop.time() - started < 0.15 + 0.1
    # attempt 하나가 남은 시간(≤0.15 s)까지만 기다렸고 재시도 없이 끝났다(남은 시간 0).
    assert len(read_waits) == 3
    assert all(wait <= 0.15 for wait in read_waits)
    # 세 번의 논리 호출 실패로 회로가 열렸다 — 다음 호출은 transport에 닿지 않는다.
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        await client.latest("loc-1")
    assert len(read_waits) == 3
    await client.aclose()


async def test_exhausted_call_deadline_sends_nothing_and_is_not_a_failure() -> None:
    attempts = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    client = _client(handler, clock=_FakeClock())
    past = asyncio.get_running_loop().time() - 1.0
    for _ in range(5):
        with kor_travel_weather_call_deadline(past):
            with pytest.raises(KorTravelWeatherDeadlineExhausted):
                await client.latest("loc-1")
    assert attempts["n"] == 0
    # 예산 소진은 피호출자 장애의 증거가 아니다 — 회로는 닫힌 채다.
    assert len(await client.latest("loc-1")) == 1
    await client.aclose()


async def test_short_budget_timeout_is_exhaustion_not_a_failure() -> None:
    """정상 read의 절반보다 짧은 예산에서 깎인 timeout은 "호출자 예산 소진"이다 — 회로 미집계.

    느리지만 살아 있는 피호출자에서 view 예산 끝의 병렬 forecast가 함께 끊겨도 회로가 열리면 안 된다.
    """
    hang = {"on": True}
    attempts = {"n": 0}

    async def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        if hang["on"]:
            read = request.extensions["timeout"]["read"]
            await asyncio.sleep(read)
            raise httpx.ReadTimeout("slow", request=request)
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(handler),
        timeout=httpx.Timeout(1.0, connect=0.2),
    )
    client = KorTravelWeatherClient(http, max_attempts=3, backoff_base_seconds=0.0)
    loop = asyncio.get_running_loop()
    for _ in range(5):
        with kor_travel_weather_call_deadline(loop.time() + 0.1):
            with pytest.raises(KorTravelWeatherDeadlineExhausted):
                await client.latest("loc-1")
    # 각 호출은 deadline에서 끊긴 attempt 1회로 끝났다(남은 시간 0 — 재시도 없음).
    assert attempts["n"] == 5
    hang["on"] = False
    assert len(await client.latest("loc-1")) == 1
    await client.aclose()


async def test_one_deadline_scope_counts_at_most_one_failure() -> None:
    """한 deadline 범위(trip view 1회)의 병렬 호출 실패는 회로 실패 1회다."""
    fail = {"on": True}
    attempts = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        if fail["on"]:
            return httpx.Response(503, json={"code": "UPSTREAM"})
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    client = _client(handler, max_attempts=1, clock=_FakeClock())
    loop = asyncio.get_running_loop()
    with kor_travel_weather_call_deadline(loop.time() + 5.0):
        results = await asyncio.gather(
            *(client.latest(f"loc-{i}") for i in range(10)), return_exceptions=True
        )
    assert all(isinstance(r, KorTravelWeatherUnavailable) for r in results)
    assert attempts["n"] == 10
    fail["on"] = False
    # 회로는 닫힌 채다 — 다음 호출이 transport에 닿는다.
    assert len(await client.latest("loc-1")) == 1
    await client.aclose()


async def test_trickling_body_is_bounded_by_attempt_total_timeout() -> None:
    """httpx 단계별 timeout은 조각마다 다시 잰다 — 본문이 찔끔찔끔 오면 deadline을 넘는다.
    attempt 전체를 남은 시간으로 묶어야 한다."""

    async def trickle() -> Any:
        for _ in range(40):
            await asyncio.sleep(0.05)
            yield b" "

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, content=trickle())

    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(handler),
        timeout=httpx.Timeout(0.2, connect=0.2),
    )
    client = KorTravelWeatherClient(http, max_attempts=3, backoff_base_seconds=0.0)
    loop = asyncio.get_running_loop()
    started = loop.time()
    with kor_travel_weather_call_deadline(started + 0.3):
        with pytest.raises(KorTravelWeatherUnavailable) as exc_info:
            async with asyncio.timeout(3.0):
                await client.latest("loc-1")
    assert loop.time() - started < 0.3 + 0.5
    # 예산 0.3 s는 정상 read(0.2 s)의 절반 이상 — 진짜 실패로 센다.
    assert not isinstance(exc_info.value, KorTravelWeatherDeadlineExhausted)
    await client.aclose()


class _SleepSpyAsyncio:
    """client 모듈의 `asyncio`만 바꿔 끼우는 대역 — `sleep` 요청을 기록하고 실제로는 자지 않는다.

    나머지 속성(`timeout`, `get_running_loop` …)은 진짜 `asyncio`로 넘긴다. 전역 `asyncio.sleep`을
    건드리지 않으므로 이벤트 루프·pytest-asyncio에는 영향이 없다.
    """

    def __init__(self) -> None:
        self.slept: list[float] = []

    def __getattr__(self, name: str) -> Any:
        return getattr(asyncio, name)

    async def sleep(self, delay: float) -> None:
        self.slept.append(delay)
        await asyncio.sleep(0)


async def test_backoff_longer_than_remaining_stops_and_counts(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """backoff가 deadline을 넘으면 자지 않고 멈춘다 — 자다가 바깥 취소(미집계)를 맞지 않게.

    벽시계 경과로 판정하지 않는다(CI 러너 부하에 따라 MockTransport 호출 하나가 0.1 s를 넘었다).
    "자지 않았다"는 sleep 요청 기록으로, "멈췄다"는 호출당 attempt 1회로 단언한다. 예산(30 s)은
    어떤 러너 지연보다 넉넉하고 첫 backoff(60 s)보다는 짧다.
    """
    attempts = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        return httpx.Response(503, json={"code": "UPSTREAM"})

    spy = _SleepSpyAsyncio()
    monkeypatch.setattr(kor_travel_weather_module, "asyncio", spy)
    clock = _FakeClock()
    client = _client(handler, max_attempts=3, backoff_base_seconds=60.0, clock=clock)
    loop = asyncio.get_running_loop()
    for n in range(1, 4):
        with kor_travel_weather_call_deadline(loop.time() + 30.0):
            with pytest.raises(KorTravelWeatherUnavailable) as exc_info:
                await client.latest("loc-1")
        assert not isinstance(exc_info.value, KorTravelWeatherDeadlineExhausted)
        assert attempts["n"] == n  # 재시도 없이 멈췄다
    assert spy.slept == []  # backoff를 자지 않았다
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        await client.latest("loc-1")
    await client.aclose()


async def test_nested_deadline_cannot_widen_budget() -> None:
    attempts = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    client = _client(handler, clock=_FakeClock())
    loop = asyncio.get_running_loop()
    with kor_travel_weather_call_deadline(loop.time() - 1.0):
        with kor_travel_weather_call_deadline(loop.time() + 60.0):
            with pytest.raises(KorTravelWeatherDeadlineExhausted):
                await client.latest("loc-1")
    assert attempts["n"] == 0
    await client.aclose()


async def test_nested_scope_shares_counting_state() -> None:
    """중첩 범위는 바깥과 집계 상태를 공유한다 — 안팎에서 실패를 두 번 세지 않는다."""
    fail = {"on": True}

    def handler(request: httpx.Request) -> httpx.Response:
        if fail["on"]:
            return httpx.Response(503, json={"code": "UPSTREAM"})
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    client = _client(handler, max_attempts=1, clock=_FakeClock())
    loop = asyncio.get_running_loop()
    for _ in range(2):
        with kor_travel_weather_call_deadline(loop.time() + 5.0):
            with pytest.raises(KorTravelWeatherUnavailable):
                await client.latest("loc-1")
            with kor_travel_weather_call_deadline(loop.time() + 5.0):
                with pytest.raises(KorTravelWeatherUnavailable):
                    await client.latest("loc-1")
    # 범위 2개 = 실패 2회 < 임계 3 — 회로는 닫힌 채다.
    fail["on"] = False
    assert len(await client.latest("loc-1")) == 1
    await client.aclose()


# ── T-378: 엔드포인트별 성공 관측·연속 실패 ──────────────────────────────────────────────


def _split_handler(forecast: str) -> tuple[Callable[[httpx.Request], Any], dict[str, int]]:
    """`latest`는 늘 응답하고 `forecast`만 `forecast` 방식으로 실패하는 피호출자."""
    calls = {"latest": 0, "forecast": 0}

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/forecast"):
            calls["forecast"] += 1
            if forecast == "hang":
                read = request.extensions["timeout"]["read"]
                await asyncio.sleep(read)
                raise httpx.ReadTimeout("no response", request=request)
            return httpx.Response(503, json={"code": "UPSTREAM"})
        calls["latest"] += 1
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    return handler, calls


async def test_forecast_hang_opens_circuit_although_other_endpoint_answers_in_the_view() -> None:
    """한 view에서 latest는 응답하고 forecast만 멈춘다 — forecast hang이 view마다 실패로 세져 3 view 뒤 열린다.

    종전에는 범위 전체의 성공 관측(latest)이 forecast의 deadline timeout을 "소진"으로 바꾸고, latest 성공이
    연속 실패 수를 되돌려 회로가 영영 열리지 않았다(view마다 예산 끝까지 기다림, #584 최종 리뷰).
    """
    handler, calls = _split_handler("hang")
    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(handler),
        timeout=httpx.Timeout(0.2, connect=0.2),
    )
    client = KorTravelWeatherClient(http, max_attempts=3, backoff_base_seconds=0.0)
    loop = asyncio.get_running_loop()
    for _ in range(3):
        with kor_travel_weather_call_deadline(loop.time() + 0.15):
            assert len(await client.latest("loc-1")) == 1
            with pytest.raises(KorTravelWeatherUnavailable) as exc_info:
                await client.forecast("loc-1")
            assert not isinstance(exc_info.value, KorTravelWeatherDeadlineExhausted)
    assert calls == {"latest": 3, "forecast": 3}
    # forecast 연속 실패 3회 — forecast 회로만 열린다. latest는 계속 transport에 닿는다.
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        await client.forecast("loc-2")
    assert len(await client.latest("loc-1")) == 1
    assert calls == {"latest": 4, "forecast": 3}
    await client.aclose()


async def test_same_endpoint_success_still_makes_its_deadline_timeout_exhaustion() -> None:
    """같은 엔드포인트가 그 view에서 이미 응답했으면 그 엔드포인트의 deadline timeout은 소진이다(종전 규칙)."""
    seen = {"n": 0}

    async def handler(request: httpx.Request) -> httpx.Response:
        seen["n"] += 1
        if request.url.path.startswith("/v1/weather/locations/slow/"):
            read = request.extensions["timeout"]["read"]
            await asyncio.sleep(read)
            raise httpx.ReadTimeout("slow", request=request)
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(handler),
        timeout=httpx.Timeout(0.2, connect=0.2),
    )
    client = KorTravelWeatherClient(http, max_attempts=3, backoff_base_seconds=0.0)
    loop = asyncio.get_running_loop()
    for _ in range(4):
        with kor_travel_weather_call_deadline(loop.time() + 0.15):
            assert len(await client.latest("fast")) == 1
            with pytest.raises(KorTravelWeatherDeadlineExhausted):
                await client.latest("slow")
    # 소진은 세지 않으므로 회로는 닫힌 채다.
    assert len(await client.latest("fast")) == 1
    await client.aclose()


async def test_other_endpoint_success_does_not_reset_failing_endpoint_count() -> None:
    """forecast 실패 사이사이 latest가 성공해도 forecast의 연속 실패는 이어진다 — 3회째에 forecast만 열린다.

    half-open 시험도 엔드포인트마다다: 30 s 뒤 forecast 시험이 실패하면 forecast만 다시 열리고, latest는
    그동안 내내 닫힌 채 응답한다.
    """
    handler, calls = _split_handler("503")
    clock = _FakeClock()
    client = _client(handler, max_attempts=1, clock=clock)
    for _ in range(2):
        with pytest.raises(KorTravelWeatherUnavailable):
            await client.forecast("loc-1")
        assert len(await client.latest("loc-1")) == 1
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.forecast("loc-1")
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        await client.forecast("loc-1")
    assert len(await client.latest("loc-1")) == 1
    assert calls == {"latest": 3, "forecast": 3}

    clock.now += kor_travel_weather_module._CIRCUIT_OPEN_SECONDS
    with pytest.raises(KorTravelWeatherUnavailable) as exc_info:
        await client.forecast("loc-1")  # half-open 시험 — 실패해 다시 연다
    assert "회로 열림" not in str(exc_info.value)
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        await client.forecast("loc-1")
    assert len(await client.latest("loc-1")) == 1
    assert calls == {"latest": 4, "forecast": 4}
    await client.aclose()


async def test_circuit_key_is_the_endpoint_not_the_location_id() -> None:
    """회로 key는 호출부의 리터럴 엔드포인트 이름이다 — location_id가 매번 달라도(`/` 포함) 같은 회로에 센다."""
    attempts = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        return httpx.Response(503, json={"code": "UPSTREAM"})

    client = _client(handler, max_attempts=1, clock=_FakeClock())
    for location_id in ("loc-1", "a/b", "c/d/e"):
        with pytest.raises(KorTravelWeatherUnavailable) as exc_info:
            await client.latest(location_id)
        assert "회로 열림" not in str(exc_info.value)
    assert attempts["n"] == 3
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        await client.latest("never-seen/before")
    assert attempts["n"] == 3
    await client.aclose()


async def test_location_id_is_quoted_as_one_path_segment() -> None:
    """`/`·`?`·`#`가 든 location_id도 경로 세그먼트 하나로 quote돼 나간다(경로를 쪼개거나 바꾸지 않는다)."""
    seen: list[bytes] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request.url.raw_path.split(b"?", 1)[0])
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    client = _client(handler, clock=_FakeClock())
    await client.latest("a/b")
    await client.forecast("x/../y?z#w")
    await client.latest("plain-id_1.2")
    assert seen == [
        b"/v1/weather/locations/a%2Fb/latest",
        b"/v1/weather/locations/x%2F..%2Fy%3Fz%23w/forecast",
        b"/v1/weather/locations/plain-id_1.2/latest",
    ]
    await client.aclose()


# ── T-379: host 회로 — connect 단계 실패는 서비스 전체 장애의 증거 ─────────────────────────


def _refused_handler(calls: dict[str, int]) -> Callable[[httpx.Request], httpx.Response]:
    """연결을 거부하는 피호출자(RST) — 경로 끝 조각별로 transport 도달 수를 센다."""

    def handler(request: httpx.Request) -> httpx.Response:
        leaf = request.url.path.rsplit("/", 1)[-1]
        calls[leaf] = calls.get(leaf, 0) + 1
        raise httpx.ConnectError("refused", request=request)

    return handler


async def _fail_each_endpoint_once(client: KorTravelWeatherClient) -> None:
    """서로 다른 엔드포인트 셋을 한 번씩 부른다 — 엔드포인트 회로는 어느 것도 임계(3)에 닿지 않는다."""
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.latest("loc-1")
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.markers(["loc-1"])
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.resolve(lat=37.5, lon=127.0)


async def test_connect_failures_across_endpoints_open_host_circuit() -> None:
    """연결 거부가 엔드포인트 셋에서 한 번씩 — host 회로가 열려 처음 보는 엔드포인트도 transport 0회다."""
    calls: dict[str, int] = {}
    client = _client(_refused_handler(calls), max_attempts=1, clock=_FakeClock())
    await _fail_each_endpoint_once(client)
    assert calls == {"latest": 1, "markers": 1, "resolve": 1}
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        await client.forecast("loc-1")
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        await client.nearby(lat=37.5, lon=127.0)
    assert calls == {"latest": 1, "markers": 1, "resolve": 1}
    await client.aclose()


async def test_syn_drop_connect_timeouts_across_endpoints_open_host_circuit() -> None:
    """정상 connect 상한에서 난 `ConnectTimeout`(SYN drop)도 connect 단계 실패다."""
    waits: list[float] = []
    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(_syn_drop_handler(waits)),
        timeout=httpx.Timeout(1.0, connect=0.05),
    )
    client = KorTravelWeatherClient(
        http, max_attempts=1, backoff_base_seconds=0.0, clock=_FakeClock()
    )
    await _fail_each_endpoint_once(client)
    assert waits == [0.05, 0.05, 0.05]
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        await client.forecast("loc-1")
    assert len(waits) == 3
    await client.aclose()


async def test_read_timeouts_and_5xx_do_not_open_host_circuit() -> None:
    """연결은 된 실패(read timeout·5xx)는 엔드포인트 회로 몫이다 — host 회로는 닫힌 채다."""
    attempts = {"n": 0}

    async def handler(request: httpx.Request) -> httpx.Response:
        attempts["n"] += 1
        if request.url.path.endswith("/markers"):
            return httpx.Response(503, json={"code": "UPSTREAM"})
        if request.url.path.endswith("/forecast"):
            return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))
        await asyncio.sleep(request.extensions["timeout"]["read"])
        raise httpx.ReadTimeout("no response", request=request)

    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(handler),
        timeout=httpx.Timeout(0.05, connect=0.05),
    )
    client = KorTravelWeatherClient(
        http, max_attempts=1, backoff_base_seconds=0.0, clock=_FakeClock()
    )
    for _ in range(2):
        await _fail_each_endpoint_once(client)
    assert attempts["n"] == 6
    # 실패 6회지만 엔드포인트마다 2회(< 3)이고 host 회로는 세지 않았다 — 처음 보는 엔드포인트가 닿는다.
    assert len(await client.forecast("loc-1")) == 1
    assert attempts["n"] == 7
    await client.aclose()


async def test_deadline_capped_connect_timeout_is_not_a_host_failure() -> None:
    """deadline이 connect 상한을 깎아서 난 `ConnectTimeout`은 연결 불가의 증거가 아니다 — host 미집계."""
    waits: list[float] = []
    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(_syn_drop_handler(waits)),
        # read 0.1 → "의미 있는 예산" 하한 0.05 s. 남은 ≈0.15 s는 하한 이상이지만 connect 0.5 s보다 짧다.
        timeout=httpx.Timeout(0.1, connect=0.5),
    )
    client = KorTravelWeatherClient(
        http, max_attempts=1, backoff_base_seconds=0.0, clock=_FakeClock()
    )
    loop = asyncio.get_running_loop()
    for _ in range(3):
        with kor_travel_weather_call_deadline(loop.time() + 0.15):
            await _fail_each_endpoint_once(client)
    # 범위마다 첫 호출(latest)만 deadline에 깎인 connect를 기다리고 끝난다 — 남은 시간이 없어 뒤 둘은
    # 보내지 않은 소진이다. 어느 경우든 host 실패가 아니다.
    assert waits and all(wait < 0.5 for wait in waits)
    sent = len(waits)
    # host 회로는 닫힌 채라 처음 보는 엔드포인트는 transport에 닿는다(여전히 SYN drop이라 실패).
    with pytest.raises(KorTravelWeatherUnavailable) as exc_info:
        await client.forecast("loc-1")
    assert "회로 열림" not in str(exc_info.value)
    assert len(waits) == sent + 1
    await client.aclose()


async def test_any_response_resets_host_failure_count() -> None:
    """응답을 받은 호출은 host 연속 실패 수를 되돌린다 — 실패 2 · 성공 · 실패 2로는 열리지 않는다."""
    refuse = {"on": True}
    calls: dict[str, int] = {}
    refused = _refused_handler(calls)

    def handler(request: httpx.Request) -> httpx.Response:
        if refuse["on"]:
            return refused(request)
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    client = _client(handler, max_attempts=1, clock=_FakeClock())
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.latest("loc-1")
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.markers(["loc-1"])
    refuse["on"] = False
    assert len(await client.forecast("loc-1")) == 1
    refuse["on"] = True
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.resolve(lat=37.5, lon=127.0)
    with pytest.raises(KorTravelWeatherUnavailable):
        await client.nearby(lat=37.5, lon=127.0)
    # 성공 뒤 host 연속 실패 2 — 닫힘. 다음 호출은 transport에 닿는다.
    with pytest.raises(KorTravelWeatherUnavailable) as exc_info:
        await client.forecast("loc-1")
    assert "회로 열림" not in str(exc_info.value)
    assert calls == {"latest": 1, "markers": 1, "resolve": 1, "nearby": 1, "forecast": 1}
    # 그 실패가 세 번째 연속 connect 실패다 — 이제 열린다(markers 엔드포인트 회로는 실패 1회뿐).
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        await client.markers(["loc-2"])
    await client.aclose()


async def test_host_half_open_trial_reopens_on_connect_failure_and_closes_on_response() -> None:
    refuse = {"on": True}
    calls: dict[str, int] = {}
    refused = _refused_handler(calls)

    def handler(request: httpx.Request) -> httpx.Response:
        if refuse["on"]:
            return refused(request)
        leaf = request.url.path.rsplit("/", 1)[-1]
        calls[leaf] = calls.get(leaf, 0) + 1
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    clock = _FakeClock()
    client = _client(handler, max_attempts=1, clock=clock)
    await _fail_each_endpoint_once(client)

    # open 간격 뒤 host half-open 시험 1회 — connect 실패면 모든 엔드포인트가 다시 open 간격 동안 막힌다.
    clock.now += kor_travel_weather_module._CIRCUIT_OPEN_SECONDS
    with pytest.raises(KorTravelWeatherUnavailable) as exc_info:
        await client.forecast("loc-1")
    assert "회로 열림" not in str(exc_info.value)
    with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
        await client.latest("loc-2")
    assert sum(calls.values()) == 4

    # 다시 open 간격 뒤 시험이 응답을 받으면 host 회로가 닫히고 다른 엔드포인트도 transport에 닿는다.
    clock.now += kor_travel_weather_module._CIRCUIT_OPEN_SECONDS
    refuse["on"] = False
    assert len(await client.forecast("loc-1")) == 1
    assert len(await client.latest("loc-1")) == 1
    assert sum(calls.values()) == 6
    await client.aclose()


async def test_one_deadline_scope_counts_at_most_one_host_failure() -> None:
    """한 view(deadline 범위)에서 여러 엔드포인트가 연결 실패해도 host 실패는 1회다 — view 3개째에 열린다."""
    calls: dict[str, int] = {}
    client = _client(_refused_handler(calls), max_attempts=1, clock=_FakeClock())
    loop = asyncio.get_running_loop()
    for _ in range(2):
        with kor_travel_weather_call_deadline(loop.time() + 5.0):
            await _fail_each_endpoint_once(client)
            with pytest.raises(KorTravelWeatherUnavailable) as exc_info:
                await client.nearby(lat=37.5, lon=127.0)
            # 같은 범위의 네 번째 연결 실패도 host 실패를 더하지 않는다 — 닫힌 채라 transport에 닿았다.
            assert "회로 열림" not in str(exc_info.value)
    assert calls == {"latest": 2, "markers": 2, "resolve": 2, "nearby": 2}
    # 범위 2개 = host 실패 2회. 세 번째 범위의 첫 연결 실패가 임계다.
    with kor_travel_weather_call_deadline(loop.time() + 5.0):
        with pytest.raises(KorTravelWeatherUnavailable):
            await client.markers(["loc-1"])
        with pytest.raises(KorTravelWeatherUnavailable, match="회로 열림"):
            await client.forecast("loc-1")
    assert calls == {"latest": 2, "markers": 3, "resolve": 2, "nearby": 2}
    await client.aclose()


async def test_host_trial_answered_with_5xx_closes_host_circuit() -> None:
    """host 시험 호출이 연결은 됐는데 5xx면 host 회로는 닫힌다(T-379 리뷰).

    슬롯만 돌려주면 host가 half-open에 머물러, 시험이 진행 중인 동안 다른 엔드포인트 호출이 전부 거부된다
    (연결은 되지만 오류를 내는 서비스에서 호출이 하나씩 줄 선다). 5xx 자체는 엔드포인트 회로가 센다.
    """
    phase = {"v": "refuse"}
    release = asyncio.Event()
    calls: dict[str, int] = {}
    refused = _refused_handler(calls)

    async def handler(request: httpx.Request) -> httpx.Response:
        if phase["v"] == "refuse":
            return refused(request)
        if phase["v"] == "5xx":
            return httpx.Response(503, json={"code": "UPSTREAM"})
        if request.url.path.endswith("/latest"):
            await release.wait()
        return httpx.Response(200, json=_envelope([_WEATHER_VALUE]))

    clock = _FakeClock()
    client = _client(handler, max_attempts=1, clock=clock)
    await _fail_each_endpoint_once(client)
    clock.now += kor_travel_weather_module._CIRCUIT_OPEN_SECONDS
    phase["v"] = "5xx"
    with pytest.raises(KorTravelWeatherUnavailable) as exc_info:
        await client.forecast("loc-1")  # host 시험 — 연결은 됐다
    assert "회로 열림" not in str(exc_info.value)

    # host가 닫혔으면 끝나지 않는 latest가 진행 중이어도 다른 엔드포인트는 transport에 닿는다.
    phase["v"] = "mixed"
    pending = asyncio.create_task(client.latest("loc-1"))
    for _ in range(5):
        await asyncio.sleep(0)
    async with asyncio.timeout(2.0):
        assert len(await client.forecast("loc-1")) == 1
    release.set()
    assert len(await pending) == 1
    await client.aclose()


async def test_deadline_cut_last_attempt_keeps_earlier_connect_failure() -> None:
    """앞 attempt가 정상 상한에서 연결 실패했고 마지막 attempt만 deadline에 잘렸으면 결과는 연결 실패다."""
    waits: list[float] = []
    http = httpx.AsyncClient(
        base_url="http://kor-travel-weather.test",
        transport=httpx.MockTransport(_syn_drop_handler(waits)),
        # read 0.2 → 의미 있는 예산 하한 0.1 s. 첫 attempt는 connect 0.2 s를 다 받고, 둘째는 남은 ≈0.15 s로
        # 깎인다(하한 이상이라 소진이 아니다).
        timeout=httpx.Timeout(0.2, connect=0.2),
    )
    client = KorTravelWeatherClient(
        http, max_attempts=3, backoff_base_seconds=0.0, clock=_FakeClock()
    )
    loop = asyncio.get_running_loop()
    with kor_travel_weather_call_deadline(loop.time() + 0.35):
        with pytest.raises(KorTravelWeatherConnectFailed):
            await client.latest("loc-1")
    # 둘째부터는 deadline에 깎인 attempt다(남은 시간이 0에 가까우면 셋째가 붙을 수도 있다).
    assert waits[0] == 0.2 and len(waits) >= 2 and all(w < 0.2 for w in waits[1:])
    await client.aclose()


async def test_resolve_read_override_is_local_and_keeps_connect_write_and_pool_limits() -> None:
    started = asyncio.Event()
    release = asyncio.Event()
    seen: dict[str, dict[str, float | None]] = {}

    async def handler(request: httpx.Request) -> httpx.Response:
        seen[request.url.path] = dict(request.extensions["timeout"])
        if request.url.path.endswith("/resolve"):
            started.set()
            await release.wait()
            return httpx.Response(
                200,
                json=_envelope(
                    {
                        "requested": {"latitude": 37.5, "longitude": 126.9},
                        "location": _LOCATION,
                        "distance_km": 0.1,
                        "measurement_point": None,
                        "source_locations": [],
                        "latest": [],
                        "forecast": [],
                        "alerts": [],
                    }
                ),
            )
        return httpx.Response(200, json=_envelope([]))

    base = httpx.Timeout(connect=0.2, read=0.3, write=0.4, pool=0.5)
    http = httpx.AsyncClient(
        base_url="http://fixture.test", timeout=base, transport=httpx.MockTransport(handler)
    )
    client = KorTravelWeatherClient(http, max_attempts=1)
    pending = asyncio.create_task(client.resolve(lat=37.5, lon=126.9, read_timeout_seconds=45.0))
    try:
        await asyncio.wait_for(started.wait(), 1)
        await client.latest("fixture")
        await client.forecast("fixture")
        release.set()
        await pending
        assert seen["/v1/weather/resolve"] == {
            "connect": 0.2,
            "read": 45.0,
            "write": 0.4,
            "pool": 0.5,
        }
        for path in (
            "/v1/weather/locations/fixture/latest",
            "/v1/weather/locations/fixture/forecast",
        ):
            assert seen[path] == base.as_dict()
        assert http.timeout == base
    finally:
        pending.cancel()
        await asyncio.gather(pending, return_exceptions=True)
        await client.aclose()


@pytest.mark.parametrize("read_timeout", [0.0, -1.0, float("nan"), float("inf")])
async def test_resolve_read_override_rejects_invalid_limits_before_transport(
    read_timeout: float,
) -> None:
    calls = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        return httpx.Response(200, json=_envelope({}))

    client = _client(handler)
    try:
        with pytest.raises(ValueError):
            await client.resolve(lat=37.5, lon=126.9, read_timeout_seconds=read_timeout)
        assert calls == 0
    finally:
        await client.aclose()


async def test_slow_5xx_consumes_one_attempt_but_fast_5xx_still_retries() -> None:
    calls = 0
    slow = True

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if slow:
            await asyncio.sleep(0.04)
        return httpx.Response(504, json={"code": "UPSTREAM_TIMEOUT"})

    http = httpx.AsyncClient(
        base_url="http://fixture.test",
        timeout=0.06,
        transport=httpx.MockTransport(handler),
    )
    client = KorTravelWeatherClient(http, max_attempts=3, backoff_base_seconds=0)
    try:
        with pytest.raises(KorTravelWeatherUnavailable):
            await client.latest("fixture")
        assert calls == 1
        slow = False
        with pytest.raises(KorTravelWeatherUnavailable):
            await client.latest("fixture")
        assert calls == 4
    finally:
        await client.aclose()


async def test_client_lifespan_closes_http(monkeypatch: pytest.MonkeyPatch) -> None:
    from fastapi import FastAPI

    calls: list[str] = []

    class Client:
        async def aclose(self) -> None:
            calls.append("client.close")

    client = Client()

    monkeypatch.setattr(
        kor_travel_weather_module, "create_kor_travel_weather_client", lambda _: client
    )
    app = FastAPI()

    async def run() -> None:
        async with kor_travel_weather_module.kor_travel_weather_client_lifespan(app):
            assert app.state.kor_travel_weather_client is client
            calls.append("running")

    await run()
    assert calls == ["running", "client.close"]
    assert app.state.kor_travel_weather_client is None


@pytest.mark.parametrize(
    ("native_read", "override_read", "delay", "expected_calls"),
    [
        (0.1, 45.0, 0.06, 1),
        (0.2, 0.1, 0.06, 1),
        (None, 0.1, 0.06, 1),
        (0.1, None, 0.06, 1),
        (None, None, 0.0, 3),
        (0.1, 45.0, 0.0, 3),
    ],
)
async def test_resolve_long_read_never_extends_slow_5xx_retry_budget(
    native_read: float | None,
    override_read: float | None,
    delay: float,
    expected_calls: int,
) -> None:
    calls = 0

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        if delay:
            await asyncio.sleep(delay)
        return httpx.Response(504, json={"code": "UPSTREAM_TIMEOUT"})

    http = httpx.AsyncClient(
        base_url="http://fixture.test",
        timeout=httpx.Timeout(native_read),
        transport=httpx.MockTransport(handler),
    )
    client = KorTravelWeatherClient(http, max_attempts=3, backoff_base_seconds=0)
    try:
        with pytest.raises(KorTravelWeatherUnavailable):
            await client.resolve(lat=37.5, lon=126.9, read_timeout_seconds=override_read)
        assert calls == expected_calls
    finally:
        await client.aclose()


async def test_resolve_long_read_keeps_effective_timeout_meaningful_floor() -> None:
    calls = 0

    async def handler(request: httpx.Request) -> httpx.Response:
        nonlocal calls
        calls += 1
        await asyncio.sleep(request.extensions["timeout"]["read"])
        raise httpx.ReadTimeout("fixture deadline", request=request)

    http = httpx.AsyncClient(
        base_url="http://fixture.test",
        timeout=0.1,
        transport=httpx.MockTransport(handler),
    )
    client = KorTravelWeatherClient(http, max_attempts=1)
    try:
        for _ in range(4):
            with kor_travel_weather_call_deadline(asyncio.get_running_loop().time() + 0.08):
                with pytest.raises(KorTravelWeatherDeadlineExhausted):
                    await client.resolve(lat=37.5, lon=126.9, read_timeout_seconds=45.0)
        assert calls == 4
    finally:
        await client.aclose()


@pytest.mark.parametrize("configured", [True, False])
async def test_weather_reader_sends_only_weather_service_header(configured: bool) -> None:
    from pydantic import SecretStr

    token = "synthetic-weather-reader-32"
    client = create_kor_travel_weather_client(
        Settings(
            pinvi_kor_travel_weather_base_url="https://weather.example.test",
            pinvi_kor_travel_weather_service_token=SecretStr(token) if configured else None,
        )
    )
    try:
        http = client._http
        request = http.build_request("GET", "/v1/weather/nearby")
        assert request.headers.get("x-kor-travel-weather-service-token") == (
            token if configured else None
        )
        assert token not in str(request.url)
        assert "authorization" not in request.headers
        assert "x-ktw-api-key" not in request.headers
        assert not http.follow_redirects
    finally:
        await client.aclose()
