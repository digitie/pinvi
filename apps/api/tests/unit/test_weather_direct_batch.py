"""동일한 두 여행 요청과 50개 경계를 실제 HTTP 대역에서 동시에 검증한다."""

import asyncio
import json
from datetime import datetime, timedelta
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from freezegun import freeze_time

from app.clients.kor_travel_weather_detail import SERVICE_TOKEN_HEADER, KorTravelWeatherDetailClient
from app.services.trip_weather_batch import build_trip_weather_via_kor_travel_weather
from tests import weather_detail_fixtures as fx


def poi(n: int, day: int = 1) -> Any:
    return SimpleNamespace(
        attachment_id=str(n),
        feature_id=None,
        day_index=day,
        cache_target_lat=37 + n / 1000,
        cache_target_lon=127.0,
    )


@pytest.mark.parametrize("clock", ["00:10", "12:00", "23:50"])
async def test_parallel_views_use_two_concurrent_chunks_for_51_distinct_points(clock: str) -> None:
    """어제 카드에는 요약만 있다. 날짜가 바뀌는 때에도 같은지 세 시각에서 본다."""
    at = datetime.fromisoformat(f"2026-12-23T{clock}:00+09:00")
    with freeze_time(at, tick=True, real_asyncio=True):
        await _assert_parallel_views()


async def _assert_parallel_views() -> None:
    requests: list[str] = []
    both = asyncio.Event()

    async def serve(r: httpx.Request) -> httpx.Response:
        assert r.headers[SERVICE_TOKEN_HEADER] == fx.TOKEN
        requests.append(r.url.path)
        body = json.loads(r.content)
        if r.url.path.endswith("/resolve/batch"):
            if len(requests) == 2:
                both.set()
            await both.wait()
            items = [
                fx.resolve_body([fx.LOC_KMA], **point)["data"] for point in body["coordinates"]
            ]
            return httpx.Response(200, json={"data": {"items": items}})
        assert body["location_ids"] == [fx.LOC_KMA]
        assert set(body["sections"]) == {"current", "forecasts", "alerts", "daily_summaries"}
        await asyncio.sleep(0.01)
        return httpx.Response(200, json=fx.batch_body([fx.kma_bundle()]))

    client = KorTravelWeatherDetailClient(
        httpx.AsyncClient(base_url="http://weather.test", transport=httpx.MockTransport(serve)),
        service_token=fx.TOKEN,
    )
    today = datetime.now(fx.KST).date()

    async def view() -> Any:
        return await build_trip_weather_via_kor_travel_weather(
            SimpleNamespace(in_transaction=lambda: False),
            pois=[poi(n) for n in range(51)] + [poi(1, 2)],
            day_effective_date={1: today, 2: today - timedelta(days=1)},
            weather_client=client,
            budget_seconds=3,
        )

    try:
        for states, cards in await asyncio.gather(view(), view()):
            assert len(states[1]) == 51
            assert {s["state"] for s in states[1].values()} == {"found"}
            assert len(cards[1]) == 1
            assert "advisory" in next(iter(cards[1].values()))["source_styles"]
            assert next(iter(cards[2].values()))["source_styles"] == ["daily_summary"]
        assert requests == ["/v1/service/weather/resolve/batch"] * 2 + [
            "/v1/service/weather/locations/batch"
        ]
    finally:
        await client.aclose()


@pytest.mark.parametrize("failure", ["timeout", "503", "missing"])
async def test_unknown_location_is_not_no_data(failure: str) -> None:
    async def serve(r: httpx.Request) -> httpx.Response:
        if r.url.path.endswith("/resolve/batch"):
            return httpx.Response(
                200,
                json={
                    "data": {"items": [fx.resolve_body([fx.LOC_KMA], lat=37.0, lon=127.0)["data"]]}
                },
            )
        if failure == "timeout":
            await asyncio.Event().wait()
        return httpx.Response(
            503 if failure == "503" else 200, json=fx.batch_body([], [fx.LOC_KMA])
        )

    client = KorTravelWeatherDetailClient(
        httpx.AsyncClient(base_url="http://weather.test", transport=httpx.MockTransport(serve)),
        service_token=fx.TOKEN,
    )
    try:
        states, cards = await build_trip_weather_via_kor_travel_weather(
            SimpleNamespace(in_transaction=lambda: False),
            pois=[poi(0)],
            day_effective_date={1: datetime.now(fx.KST).date()},
            weather_client=client,
            budget_seconds=0.2,
        )
        assert states[1]["poi:0"] == {"state": "unavailable"} and not cards[1]
    finally:
        await client.aclose()


def test_day_keys_are_order_independent_and_coalesce_equal_coordinates() -> None:
    from app.services.poi_weather import day_weather_keys

    first, second, third, tomorrow = poi(1), poi(2), poi(3), poi(4, 2)
    rows = [first, second, third, tomorrow]
    third.cache_target_lat = first.cache_target_lat
    for row in rows:
        row.feature_id = "f_shared"
    for order in (rows, rows[::-1]):
        assert {
            p.attachment_id: (shown, refresh) for p, shown, refresh in day_weather_keys(order)
        } == {
            "1": ("poi:1", "poi:1"),
            "2": ("poi:2", "poi:2"),
            "3": ("poi:3", "poi:1"),
            "4": ("f_shared", "f_shared"),
        }
    assert {pair for _, *rest in day_weather_keys([first, third]) for pair in rest} == {"f_shared"}
