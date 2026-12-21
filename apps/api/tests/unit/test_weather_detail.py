"""장소 날씨 상세 — weather service 표면 직접(ADR-086) 수집·창·부분 상태 (`services/weather_detail.py`)."""

from __future__ import annotations

import json
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest

from app.clients.kor_travel_weather_detail import (
    KorTravelWeatherDetailClient,
    KorTravelWeatherDetailUnavailable,
)
from app.core.time import KST
from app.services import weather_detail as wd
from tests import weather_detail_fixtures as fx

_BATCH = "/v1/service/weather/locations/batch"
_RESOLVE = "/v1/service/weather/resolve"
_NOW = datetime(2026, 12, 2, 3, 0, tzinfo=UTC)  # 2026-12-02 12:00 KST
_TODAY = _NOW.astimezone(KST).date()


def _client(
    handler: Callable[[httpx.Request], httpx.Response],
) -> tuple[KorTravelWeatherDetailClient, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    http = httpx.AsyncClient(base_url="http://weather.test", transport=httpx.MockTransport(record))
    return KorTravelWeatherDetailClient(http, service_token=fx.TOKEN), seen


def _router(
    *,
    resolve: dict[str, Any] | None = None,
    batch: Callable[[list[str]], httpx.Response] | None = None,
) -> Callable[[httpx.Request], httpx.Response]:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == _RESOLVE:
            body = resolve or fx.resolve_body()
            params = request.url.params
            body["data"]["requested"] = {
                "latitude": float(params["lat"]),
                "longitude": float(params["lon"]),
                "radius_m": float(params.get("radius_m", 20000)),
            }
            return httpx.Response(200, json=body)
        assert request.url.path == _BATCH
        ids = json.loads(request.content)["location_ids"]
        if batch is not None:
            return batch(ids)
        return httpx.Response(200, json=fx.batch_body([fx.kma_bundle()], [fx.LOC_AIR]))

    return handler


def _batch_bodies(seen: list[httpx.Request]) -> list[dict[str, Any]]:
    return [json.loads(r.content) for r in seen if r.url.path == _BATCH]


# ── 창 ────────────────────────────────────────────────────────────────────────────────────


def test_window_without_date_matches_the_basic_card() -> None:
    window = wd.detail_window(None, now=_NOW)
    assert window is not None
    assert window.sections == ("current", "forecasts", "alerts")
    assert window.forecast_from == _NOW
    assert window.forecast_to == _NOW + timedelta(days=3)
    assert window.slice_date is None
    assert window.daily_dates == ()


def test_window_past_day_reads_daily_summaries_with_one_day_of_slack() -> None:
    window = wd.detail_window(_TODAY - timedelta(days=3), now=_NOW)
    assert window is not None
    assert window.sections == ("daily_summaries",)
    # 오늘 포함 4일 + 자정 무렵 PinVi·weather 날짜 어긋남 여유 1일.
    assert window.daily_days == 5
    assert window.daily_dates == (_TODAY - timedelta(days=3),)
    assert window.daily_complete_only == ()
    assert wd.detail_window(_TODAY - timedelta(days=14), now=_NOW) is None  # 15일 = 보존 밖


def test_window_slack_is_capped_at_the_weather_limit() -> None:
    window = wd.detail_window(_TODAY - timedelta(days=13), now=_NOW)
    assert window is not None
    assert window.daily_days == 14  # 14 + 1이 아니라 weather 상한 14


def test_window_today_reads_everything_and_only_finished_slots() -> None:
    window = wd.detail_window(_TODAY, now=_NOW)
    assert window is not None
    assert window.sections == ("current", "forecasts", "daily_summaries", "alerts")
    assert window.forecast_from == _NOW
    assert window.forecast_to == datetime(2026, 12, 3, tzinfo=KST)
    assert window.daily_days == 2  # 오늘 + 여유 1일
    assert window.daily_complete_only == (_TODAY,)
    assert window.slice_date == _TODAY


def test_window_future_day_reads_that_day_forecast_inside_the_15_day_window() -> None:
    target = _TODAY + timedelta(days=5)
    window = wd.detail_window(target, now=_NOW)
    assert window is not None
    assert window.sections == ("forecasts",)
    assert window.forecast_from == datetime(2026, 12, 7, tzinfo=KST)
    assert window.forecast_to == datetime(2026, 12, 8, tzinfo=KST)
    assert wd.detail_window(_TODAY + timedelta(days=14), now=_NOW) is None


# ── 수집 ──────────────────────────────────────────────────────────────────────────────────


def _now_window() -> wd.DetailWindow:
    window = wd.detail_window(None, now=datetime.now(UTC))
    assert window is not None
    return window


async def test_resolve_then_batch_flattens_current_forecast_and_alerts() -> None:
    client, seen = _client(_router())
    result = await wd.collect_detail_values(client, lat=37.5665, lon=126.978, window=_now_window())
    styles = {value.forecast_style for value in result.values}
    assert {"observed", "ultra_short", "short"} <= styles
    alerts = [v for v in result.values if v.weather_domain == "weather_alert"]
    assert [a.metric_name for a in alerts] == ["강풍주의보"]
    body = _batch_bodies(seen)[0]
    assert body["location_ids"] == [fx.LOC_AIR, fx.LOC_KMA]
    assert body["sections"] == ["current", "forecasts", "alerts"]
    assert "daily_days" not in body  # 요약을 요청하지 않으면 보내지 않는다


async def test_resolve_widens_radius_on_not_found_and_empty_everywhere_is_confirmed_none() -> None:
    not_found = fx.all_fixtures()["problem_not_found"]

    def none_anywhere(request: httpx.Request) -> httpx.Response:
        return httpx.Response(404, json=not_found)

    client, seen = _client(none_anywhere)
    result = await wd.collect_detail_values(client, lat=37.5, lon=127.0, window=_now_window())
    assert result.values == []
    radii = [r.url.params["radius_m"] for r in seen]
    assert radii == ["20000.0", "50000.0", "100000.0"]
    assert not [r for r in seen if r.url.path == _BATCH]


async def test_chunks_of_50_and_any_failed_chunk_makes_the_card_unknown() -> None:
    ids = [f"kma-grid-{i}" for i in range(120)]

    def batch(chunk: list[str]) -> httpx.Response:
        if chunk[0] == "kma-grid-50":
            return httpx.Response(
                503, json=fx.problem_body(503, "DETAIL_UNAVAILABLE"), headers={"retry-after": "7"}
            )
        return httpx.Response(200, json=fx.batch_body([fx.kma_bundle(lid) for lid in chunk]))

    client, seen = _client(_router(resolve=fx.resolve_body(ids), batch=batch))
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await wd.collect_detail_values(client, lat=37.5, lon=127.0, window=_now_window())
    assert sorted(len(b["location_ids"]) for b in _batch_bodies(seen)) == [20, 50, 50]
    # 나머지 청크 값으로 확신 있는 카드를 만들지 않는다 — 그 청크의 Retry-After를 싣는다.
    assert info.value.code == "DETAIL_UNAVAILABLE"
    assert info.value.retry_after == 7


async def test_every_chunk_failing_raises_with_retry_after() -> None:
    def batch(_chunk: list[str]) -> httpx.Response:
        return httpx.Response(
            503, json=fx.problem_body(503, "DETAIL_UNAVAILABLE"), headers={"retry-after": "5"}
        )

    client, _ = _client(_router(batch=batch))
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await wd.collect_detail_values(client, lat=37.5, lon=127.0, window=_now_window())
    assert info.value.code == "DETAIL_UNAVAILABLE"
    assert info.value.retry_after == 5


async def test_not_loaded_section_at_its_picked_location_makes_the_card_unknown() -> None:
    # 관측은 다른 위치에서 `ok`여도, 단기 예보를 맡은 KMA 격자의 단기 예보가 `not_loaded`면 확신 있는 카드가 아니다.
    def batch(_chunk: list[str]) -> httpx.Response:
        kma = fx.kma_bundle()
        kma["forecasts"]["short"] = fx.forecast_section("short", "not_loaded")
        return httpx.Response(200, json=fx.batch_body([kma, fx.air_bundle()]))

    client, _ = _client(_router(batch=batch))
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await wd.collect_detail_values(client, lat=37.5, lon=127.0, window=_now_window())
    assert info.value.code == "DETAIL_PARTIAL"
    assert "forecasts.short" in str(info.value)


async def test_unknown_section_at_a_location_that_is_not_picked_does_not_matter() -> None:
    # 측정소의 요약이 `not_loaded`여도 오늘 요약을 맡은 위치는 KMA 격자다 — 그 실패는 이 카드와 무관하다.
    window = wd.detail_window(datetime.now(KST).date(), now=datetime.now(UTC))
    assert window is not None

    def batch(_chunk: list[str]) -> httpx.Response:
        return httpx.Response(200, json=fx.batch_body([fx.kma_bundle(), fx.air_bundle()]))

    client, _ = _client(_router(batch=batch))
    result = await wd.collect_detail_values(client, lat=37.5, lon=127.0, window=window)
    assert result.values


async def test_resolve_reporting_a_part_unknown_makes_the_card_unknown() -> None:
    resolve = fx.resolve_body(picks={"forecasts.mid": ("unavailable", None)})
    client, seen = _client(_router(resolve=resolve))
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await wd.collect_detail_values(client, lat=37.5, lon=127.0, window=_now_window())
    assert info.value.code == "DETAIL_PARTIAL"
    assert "forecasts.mid" in str(info.value)
    assert _batch_bodies(seen)  # 값은 읽었지만 버린다


async def test_picked_location_missing_from_the_batch_is_unknown_not_none() -> None:
    def batch(_chunk: list[str]) -> httpx.Response:
        return httpx.Response(200, json=fx.batch_body([fx.air_bundle()], [fx.LOC_KMA]))

    client, _ = _client(_router(batch=batch))
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await wd.collect_detail_values(client, lat=37.5, lon=127.0, window=_now_window())
    assert info.value.code == "DETAIL_PARTIAL"


async def test_picked_location_neither_returned_nor_missing_is_unknown() -> None:
    def batch(_chunk: list[str]) -> httpx.Response:
        return httpx.Response(200, json=fx.batch_body([fx.air_bundle()]))  # KMA 없음

    client, _ = _client(_router(batch=batch))
    with pytest.raises(KorTravelWeatherDetailUnavailable):
        await wd.collect_detail_values(client, lat=37.5, lon=127.0, window=_now_window())


async def test_every_requested_location_missing_is_unknown_not_an_empty_card() -> None:
    # resolve가 어느 부분도 고르지 않았어도(전부 `no_data`) 배치가 전부 `missing`이면 세대 어긋남이다 — "없음"이 아니다.
    no_picks = fx.resolve_body(picks={part: ("no_data", None) for part in fx.PICK_PARTS})

    def batch(chunk: list[str]) -> httpx.Response:
        return httpx.Response(200, json=fx.batch_body([], chunk))

    client, _ = _client(_router(resolve=no_picks, batch=batch))
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await wd.build_weather_detail_card(client, key="poi:1", lat=37.5, lon=127.0, target=None)
    assert info.value.code == "DETAIL_PARTIAL"


async def test_alerts_unavailable_does_not_fail_the_card() -> None:
    def batch(_chunk: list[str]) -> httpx.Response:
        item = fx.kma_bundle()
        item["alerts"] = fx.alerts_section("unavailable")
        return httpx.Response(200, json=fx.batch_body([item], [fx.LOC_AIR]))

    client, _ = _client(_router(batch=batch))
    result = await wd.collect_detail_values(client, lat=37.5, lon=127.0, window=_now_window())
    assert result.values
    assert not [v for v in result.values if v.weather_domain == "weather_alert"]


async def test_past_day_card_is_the_three_slot_summary_of_that_day_only() -> None:
    now = datetime.now(UTC)
    today = now.astimezone(KST).date()
    yesterday = today - timedelta(days=1)

    def batch(chunk: list[str]) -> httpx.Response:
        # 요청한 부분(요약)만 담는다 — 관측·예보가 섞이면 자정 무렵 날짜 자르기가 흔들린다.
        only_daily = fx.bundle(
            fx.LOC_KMA,
            daily=fx.daily_section(
                slots=[fx.daily_slot(yesterday, "noon"), fx.daily_slot(today, "morning")]
            ),
        )
        return httpx.Response(200, json=fx.batch_body([only_daily], [fx.LOC_AIR]))

    client, seen = _client(_router(batch=batch))
    card = await wd.build_weather_detail_card(
        client, key="f_x", lat=37.5, lon=127.0, target=yesterday, now=now
    )
    body = _batch_bodies(seen)[0]
    assert body["sections"] == ["daily_summaries"]
    assert body["daily_days"] == 3  # 어제·오늘 + 여유 1일
    assert card.asof == datetime.combine(yesterday, datetime.min.time(), tzinfo=KST)
    assert {m.forecast_style for m in card.metrics} == {"daily_summary"}
    assert {m.timeline_bucket for m in card.metrics} == {"noon"}  # fixture의 어제 구간


async def test_card_confirmed_empty_is_an_empty_card() -> None:
    # resolve가 모든 부분을 `no_data`로 답하고 배치도 값 없는 부분만 주면 그때만 빈 카드다.
    no_picks = fx.resolve_body(picks={part: ("no_data", None) for part in fx.PICK_PARTS})

    def batch(_chunk: list[str]) -> httpx.Response:
        empty = fx.bundle(
            fx.LOC_KMA,
            current=fx.current_section("no_data"),
            forecasts={"short": fx.forecast_section("short", "no_data")},
        )
        return httpx.Response(200, json=fx.batch_body([empty], [fx.LOC_AIR]))

    client, _ = _client(_router(resolve=no_picks, batch=batch))
    card = await wd.build_weather_detail_card(client, key="poi:1", lat=37.5, lon=127.0, target=None)
    assert card.feature_id == "poi:1" and card.metrics == []


async def test_out_of_window_date_makes_no_call() -> None:
    client, seen = _client(_router())
    card = await wd.build_weather_detail_card(
        client, key="f_x", lat=37.5, lon=127.0, target=_TODAY - timedelta(days=60)
    )
    assert card.metrics == [] and seen == []


async def test_budget_exceeded_is_upstream_timeout() -> None:
    import asyncio

    class _Hang(httpx.AsyncBaseTransport):
        async def handle_async_request(self, request: httpx.Request) -> httpx.Response:
            await asyncio.sleep(5)
            raise AssertionError("unreachable")

    http = httpx.AsyncClient(base_url="http://weather.test", transport=_Hang())
    client = KorTravelWeatherDetailClient(http, service_token=fx.TOKEN)
    with pytest.raises(KorTravelWeatherDetailUnavailable) as info:
        await wd.build_weather_detail_card(
            client, key="f_x", lat=37.5, lon=127.0, target=None, budget_seconds=0.05
        )
    assert info.value.code == "UPSTREAM_TIMEOUT"


async def test_coordinates_outside_the_weather_range_make_no_call() -> None:
    client, seen = _client(_router())
    card = await wd.build_weather_detail_card(
        client, key="poi:overseas", lat=35.68, lon=139.69, target=None
    )
    assert card.metrics == [] and seen == []


async def test_basic_card_keeps_observations_when_one_forecast_is_not_loaded() -> None:
    resolve = fx.resolve_body(picks={"forecasts.short": ("not_loaded", None)})

    def batch(_chunk: list[str]) -> httpx.Response:
        kma = fx.kma_bundle()
        kma["forecasts"]["short"] = fx.forecast_section("short", "not_loaded")
        return httpx.Response(200, json=fx.batch_body([kma, fx.air_bundle()]))

    client, _ = _client(_router(resolve=resolve, batch=batch))
    card = await wd.build_weather_detail_card(
        client, key="f", lat=37.5, lon=127.0, target=None, allow_partial=True
    )
    assert "observed" in card.source_styles and "short" not in card.source_styles
    with pytest.raises(KorTravelWeatherDetailUnavailable):
        await wd.build_weather_detail_card(client, key="f", lat=37.5, lon=127.0, target=None)
