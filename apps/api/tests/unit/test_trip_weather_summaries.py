"""trip view 세 구간 요약 — kor-travel-weather 직접 (`services/trip_weather_summaries.py`, weather 설계 §9 1단계).

핵심 단언: 요약 위치는 resolve의 `daily_summaries` 선택 하나뿐이고(원천 위치 집합 전체가 아니다), 배치는
``sections=["daily_summaries"]``만 묻는다. "모른다"(client 없음·resolve/배치 실패·`not_loaded`·세대 어긋남)는
`unknown_features`이고 "없다"(반경 안 위치 없음·선택 `no_data`)와 섞지 않는다.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from datetime import datetime, timedelta
from typing import Any

import httpx

from app.clients.kor_travel_weather_detail import KorTravelWeatherDetailClient
from app.core.time import KST
from app.services import trip_weather_summaries as ts
from tests import weather_detail_fixtures as fx

_BATCH = "/v1/service/weather/locations/batch"
_RESOLVE = "/v1/service/weather/resolve"
_TODAY = datetime.now(KST).date()
_YESTERDAY = _TODAY - timedelta(days=1)
_SEOUL = (37.5665, 126.978)
_BUSAN = (35.1796, 129.0756)


def _client(
    handler: Callable[[httpx.Request], httpx.Response],
) -> tuple[KorTravelWeatherDetailClient, list[httpx.Request]]:
    seen: list[httpx.Request] = []

    def record(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return handler(request)

    http = httpx.AsyncClient(base_url="http://weather.test", transport=httpx.MockTransport(record))
    return KorTravelWeatherDetailClient(http, service_token=fx.TOKEN), seen


def _summary_bundle(location_id: str = fx.LOC_KMA, status: str = "ok") -> dict[str, Any]:
    return fx.bundle(
        location_id,
        daily=fx.daily_section(
            status,
            location_id=location_id,
            slots=[
                fx.daily_slot(_YESTERDAY, "morning"),
                fx.daily_slot(_TODAY, "morning"),
                fx.daily_slot(_TODAY, "noon", partial=True),
            ],
        ),
    )


def _router(
    *,
    resolve: Callable[[httpx.Request], httpx.Response] | None = None,
    batch: Callable[[list[str]], httpx.Response] | None = None,
) -> Callable[[httpx.Request], httpx.Response]:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == _RESOLVE:
            if resolve is not None:
                return resolve(request)
            return httpx.Response(200, json=fx.resolve_body())
        assert request.url.path == _BATCH
        ids = json.loads(request.content)["location_ids"]
        if batch is not None:
            return batch(ids)
        return httpx.Response(200, json=fx.batch_body([_summary_bundle(i) for i in ids]))

    return handler


def _window() -> ts.SummaryWindow:
    return ts.summary_window([_YESTERDAY, _TODAY], today=_TODAY)


def test_window_keeps_today_and_past_days_inside_the_weather_request_window() -> None:
    old = _TODAY - timedelta(days=14)  # 오늘 포함 14일 밖 — weather 보존 밖이라 묻지 않는다
    edge = _TODAY - timedelta(days=13)
    window = ts.summary_window(
        [_TODAY + timedelta(days=2), _TODAY, edge, old, _YESTERDAY], today=_TODAY
    )
    assert window.dates == (edge, _YESTERDAY, _TODAY)
    assert window.complete_only == (_TODAY,)
    assert window.daily_days == 14  # 13일 전 + 오늘 + 하루 여유 = 15 → 상한 14


def test_window_without_today_or_past_days_reads_nothing() -> None:
    window = ts.summary_window([_TODAY + timedelta(days=1)], today=_TODAY)
    assert window == ts.SummaryWindow()
    window = ts.summary_window([_YESTERDAY], today=_TODAY)
    assert (window.dates, window.complete_only, window.daily_days) == ((_YESTERDAY,), (), 3)


async def test_reads_only_the_resolve_summary_pick_with_summary_section() -> None:
    client, seen = _client(_router())
    result = await ts.fetch_trip_summaries(client, {"f-a": _SEOUL, "f-b": _SEOUL}, _window())
    # 같은 좌표는 한 번만 해석한다(client 캐시와 별개로 같은 view 안에서).
    assert len([r for r in seen if r.url.path == _RESOLVE]) == 1
    [batch] = [json.loads(r.content) for r in seen if r.url.path == _BATCH]
    # 요약 위치는 원천 위치 집합([AIR, KMA]) 전체가 아니라 resolve의 `daily_summaries` 선택 하나다.
    assert batch == {
        "location_ids": [fx.LOC_KMA],
        "sections": ["daily_summaries"],
        "daily_days": 3,
    }
    assert result.unknown_features == set()
    assert result.location_by_feature == {"f-a": fx.LOC_KMA, "f-b": fx.LOC_KMA}
    values = result.values_by_location[fx.LOC_KMA]
    assert {v.forecast_style for v in values} == {"daily_summary"}
    buckets = {(v.target_at.astimezone(KST).date(), v.timeline_bucket) for v in values}
    # 오늘은 끝난 구간(`partial=false`)만 — 진행 중인 점심은 빠진다.
    assert buckets == {(_YESTERDAY, "morning"), (_TODAY, "morning")}


async def test_without_detail_client_every_feature_is_unknown_and_nothing_is_called() -> None:
    result = await ts.fetch_trip_summaries(None, {"f-a": _SEOUL}, _window())
    assert result.unknown_features == {"f-a"}
    assert result.values_by_location == {}


async def test_no_dates_or_no_features_reads_nothing() -> None:
    client, seen = _client(_router())
    assert await ts.fetch_trip_summaries(client, {}, _window()) == ts.TripSummaries()
    assert await ts.fetch_trip_summaries(client, {"f": _SEOUL}, ts.SummaryWindow()) == (
        ts.TripSummaries()
    )
    assert seen == []


async def test_unknown_summary_pick_is_unknown_not_none() -> None:
    body = fx.resolve_body(picks={"daily_summaries": ("not_loaded", None)})
    client, seen = _client(_router(resolve=lambda r: httpx.Response(200, json=body)))
    result = await ts.fetch_trip_summaries(client, {"f-a": _SEOUL}, _window())
    assert result.unknown_features == {"f-a"}
    assert not [r for r in seen if r.url.path == _BATCH]


async def test_no_data_pick_and_no_location_in_any_radius_are_confirmed_none() -> None:
    no_data = fx.resolve_body(picks={"daily_summaries": ("no_data", None)})
    not_found = fx.all_fixtures()["problem_not_found"]

    def resolve(request: httpx.Request) -> httpx.Response:
        if float(request.url.params["lat"]) == _SEOUL[0]:
            return httpx.Response(200, json=no_data)
        return httpx.Response(404, json=not_found)

    client, seen = _client(_router(resolve=resolve))
    result = await ts.fetch_trip_summaries(client, {"f-a": _SEOUL, "f-b": _BUSAN}, _window())
    assert result == ts.TripSummaries()
    assert not [r for r in seen if r.url.path == _BATCH]


async def test_resolve_failure_only_marks_that_coordinate_unknown() -> None:
    def resolve(request: httpx.Request) -> httpx.Response:
        if float(request.url.params["lat"]) == _BUSAN[0]:
            return httpx.Response(503, json=fx.problem_body(503, "DETAIL_UNAVAILABLE"))
        return httpx.Response(200, json=fx.resolve_body())

    client, _seen = _client(_router(resolve=resolve))
    result = await ts.fetch_trip_summaries(client, {"f-a": _SEOUL, "f-b": _BUSAN}, _window())
    assert result.unknown_features == {"f-b"}
    assert result.location_by_feature == {"f-a": fx.LOC_KMA}
    assert result.values_by_location[fx.LOC_KMA]


async def test_batch_failure_missing_and_unknown_section_are_unknown() -> None:
    for batch in (
        lambda ids: httpx.Response(503, json=fx.problem_body(503, "DETAIL_UNAVAILABLE")),
        lambda ids: httpx.Response(200, json=fx.batch_body([], ids)),  # 세대 어긋남
        lambda ids: httpx.Response(
            200, json=fx.batch_body([_summary_bundle(ids[0], status="unavailable")])
        ),
    ):
        client, _seen = _client(_router(batch=batch))
        result = await ts.fetch_trip_summaries(client, {"f-a": _SEOUL}, _window())
        assert result.unknown_features == {"f-a"}
        assert result.location_by_feature == {}
        assert result.values_by_location == {}


async def test_cap_exceeded_is_unknown(monkeypatch: Any) -> None:
    monkeypatch.setattr(ts, "SUMMARY_TASK_CAP_SECONDS", 0.0)
    client, _seen = _client(_router())
    result = await ts.fetch_trip_summaries(client, {"f-a": _SEOUL}, _window())
    assert result.unknown_features == {"f-a"}


async def test_known_pick_skips_resolve_and_new_picks_are_reported() -> None:
    client, seen = _client(_router())
    result = await ts.fetch_trip_summaries(
        client, {"f-a": _SEOUL, "f-b": _BUSAN}, _window(), known={"f-a": "kma-grid-known"}
    )
    resolves = [r for r in seen if r.url.path == _RESOLVE]
    assert [float(r.url.params["lat"]) for r in resolves] == [_BUSAN[0]]
    [batch] = [json.loads(r.content) for r in seen if r.url.path == _BATCH]
    assert sorted(batch["location_ids"]) == sorted(["kma-grid-known", fx.LOC_KMA])
    # 새로 고른 것만 남긴다(이미 남긴 것은 다시 쓰지 않는다).
    assert result.new_picks == {"f-b": fx.LOC_KMA}
    assert result.stale_features == {}


async def test_summary_pick_is_kept_even_when_other_resolve_parts_are_unknown() -> None:
    """resolve의 다른 부분이 "모른다"여도 요약 선택이 `ok`면 쓰고 남긴다(client 캐시는 그런 해석을 캐시하지 않는다)."""
    body = fx.resolve_body(picks={"current": ("not_loaded", None)})
    client, _seen = _client(_router(resolve=lambda r: httpx.Response(200, json=body)))
    result = await ts.fetch_trip_summaries(client, {"f-a": _SEOUL}, _window())
    assert result.unknown_features == set()
    assert result.new_picks == {"f-a": fx.LOC_KMA}


async def test_missing_pick_evicts_resolve_cache_and_marks_persisted_pick_stale() -> None:
    client, seen = _client(
        _router(batch=lambda ids: httpx.Response(200, json=fx.batch_body([], ids)))
    )
    # 1) 남긴 선택이 지금 세대에 없다 — 지울 것으로 알린다.
    result = await ts.fetch_trip_summaries(client, {"f-a": _SEOUL}, _window(), known={"f-a": "x"})
    assert result.unknown_features == {"f-a"}
    assert result.stale_features == {"f-a": "x"}
    assert result.new_picks == {}
    # 2) 새로 고른 선택이 missing — resolve 캐시를 지워 다음 호출이 다시 묻는다.
    for _ in range(2):
        result = await ts.fetch_trip_summaries(client, {"f-b": _BUSAN}, _window())
        assert result.unknown_features == {"f-b"}
        assert result.new_picks == {}
    assert len([r for r in seen if r.url.path == _RESOLVE]) == 2


def test_persisted_pick_parsing_respects_ttl_and_shape() -> None:
    now = datetime.now(KST)
    fresh = {"daily_summary": {"location_id": "kma-1", "resolved_at": now.isoformat()}}
    old = {
        "daily_summary": {
            "location_id": "kma-1",
            "resolved_at": (now - ts.PICK_TTL - timedelta(minutes=1)).isoformat(),
        }
    }
    naive = {"daily_summary": {"location_id": "kma-1", "resolved_at": "2026-12-05T00:00:00"}}
    assert ts._parse_pick(fresh, now=now) == "kma-1"
    assert ts._parse_pick(old, now=now) is None
    assert ts._parse_pick(naive, now=now) is None
    assert ts._parse_pick({"resolved_via": "kor_travel_map"}, now=now) is None
    assert ts._parse_pick(None, now=now) is None


async def test_persisted_pick_whose_summary_turned_no_data_is_stale_not_confirmed_none() -> None:
    """같은 id가 새 세대에 남았지만 요약이 `no_data`가 됐다 — 남긴 선택으로 7일 동안 "없음"을 말하지 않는다(#862 리뷰 B2).

    이번 view는 "모른다"이고, resolve 캐시와 남긴 선택을 지워 다음에 근처의 다른 위치를 다시 고르게 한다.
    """
    client, seen = _client(
        _router(
            batch=lambda ids: httpx.Response(
                200, json=fx.batch_body([_summary_bundle(ids[0], status="no_data")])
            )
        )
    )
    result = await ts.fetch_trip_summaries(
        client, {"f-a": _SEOUL}, _window(), known={"f-a": fx.LOC_KMA}
    )
    assert result.unknown_features == {"f-a"}
    assert result.stale_features == {"f-a": fx.LOC_KMA}
    assert result.location_by_feature == {}
    assert result.values_by_location == {}
    # 새로 고른 선택도 요약이 `no_data`면 남기지 않고 resolve 캐시를 지운다(다음 호출이 다시 묻는다).
    for _ in range(2):
        again = await ts.fetch_trip_summaries(client, {"f-b": _BUSAN}, _window())
        assert again.unknown_features == {"f-b"}
        assert again.new_picks == {}
    assert len([r for r in seen if r.url.path == _RESOLVE]) == 2
