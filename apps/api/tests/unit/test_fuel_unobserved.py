"""90일 넘게 유가 자료에 없는 주유소 목록 — 숨기지 말아야 할 때를 먼저 고정한다."""

from __future__ import annotations

import asyncio
from collections.abc import Callable
from typing import Any

import httpx
import pytest

from app.clients.kor_travel_map import KorTravelMapUnavailable
from app.clients.kor_travel_transport import KorTravelTransportClient
from app.clients.kor_travel_transport_state import TransportStateClient
from app.schemas.transport import FuelStationItem
from app.services import fuel_unobserved, transport_layers
from app.services.fuel_unobserved import (
    MAX_AGE_SECONDS,
    REFRESH_SECONDS,
    RETRY_SECONDS,
    PlaceCandidate,
    UnobservedFuelStations,
)
from tests import transport_state_fixtures as fx

GONE = {
    "feature_id": "f_global_p_gone",
    "natural_key": "A0009999",
    "name": "문닫은 주유소",
    "last_seen_at": "2026-09-01T00:00:00Z",
}


def body(
    items: list[dict[str, Any]] | None = None,
    *,
    status: str = "ok",
    undetermined: list[dict[str, Any]] | None = None,
    item_count: int | None = None,
) -> dict[str, Any]:
    items = [GONE] if items is None else items
    undetermined = undetermined or []
    return {
        "data": {
            "evaluation": {
                "status": status,
                "reason": None if status == "ok" else "collection_stale",
                "threshold_days": 90,
                "last_full_collection_at": "2026-12-22T18:00:00Z",
                "evaluated_at": "2026-12-23T00:00:00Z",
                "item_count": len(items) if item_count is None else item_count,
                "undetermined_count": len(undetermined),
            },
            "items": items,
            "undetermined": undetermined,
        },
        "meta": {"duration_ms": 1, "request_id": "r"},
    }


class _Clock:
    now = 1000.0

    def __call__(self) -> float:
        return self.now


class _Upstream:
    """응답을 바꿔 가며 부르는 transport."""

    def __init__(self) -> None:
        self.answer: Callable[[httpx.Request], httpx.Response] = lambda _r: httpx.Response(
            200, json=body()
        )
        self.paths: list[str] = []

        def handle(request: httpx.Request) -> httpx.Response:
            self.paths.append(request.url.path)
            return self.answer(request)

        http = httpx.AsyncClient(
            base_url="http://transport.test", transport=httpx.MockTransport(handle)
        )
        self.client = TransportStateClient(KorTravelTransportClient(http, service_token="t"))


def _timeout(request: httpx.Request) -> httpx.Response:
    raise httpx.ReadTimeout("slow", request=request)


def _hides(holder: UnobservedFuelStations, key: str = "A0009999") -> bool:
    return holder.current().contains(feature_id=None, natural_key=key)


async def test_hides_items_by_either_key_but_not_undetermined() -> None:
    upstream, holder = _Upstream(), UnobservedFuelStations()
    undecided = {**GONE, "feature_id": "f_global_p_maybe", "natural_key": "A0008888"}
    upstream.answer = lambda _r: httpx.Response(
        200, json=body(undetermined=[{**undecided, "reason": "mass_disappearance"}])
    )
    assert not _hides(holder)
    assert await holder.refresh(upstream.client) is True
    assert upstream.paths == ["/v1/service/transport/fuel-stations/unobserved"]
    assert _hides(holder)
    assert holder.current().contains(feature_id="f_global_p_gone", natural_key=None)
    assert not _hides(holder, "A0008888")
    assert not holder.current().contains(feature_id=None, natural_key=None)


@pytest.mark.parametrize(
    "answer",
    [
        lambda _r: httpx.Response(404, json=fx.problem_body(404, "NOT_FOUND")),
        lambda _r: httpx.Response(404, json={"detail": "Not Found"}),
        lambda _r: httpx.Response(503, json=fx.problem_body(503, "TRANSIENT_DB")),
        _timeout,
        lambda _r: httpx.Response(200, json=body(item_count=2)),
        lambda _r: httpx.Response(200, json={"data": {"items": []}, "meta": {}}),
        lambda _r: httpx.Response(200, text="<html>"),
    ],
    ids=["404", "404-no-code", "503", "timeout", "count", "shape", "not-json"],
)
async def test_failure_keeps_the_last_list_for_24_hours_only(
    answer: Callable[[httpx.Request], httpx.Response],
) -> None:
    clock = _Clock()
    upstream, holder = _Upstream(), UnobservedFuelStations(clock=clock)
    await holder.refresh(upstream.client)
    upstream.answer = answer
    clock.now += MAX_AGE_SECONDS - 1
    assert await holder.refresh(upstream.client) is False
    assert _hides(holder)
    clock.now += 1
    assert not _hides(holder)
    # 다시 읽으면 바로 돌아온다.
    upstream.answer = lambda _r: httpx.Response(200, json=body())
    await holder.refresh(upstream.client)
    assert _hides(holder)


async def test_failure_before_the_first_success_hides_nothing() -> None:
    upstream, holder = _Upstream(), UnobservedFuelStations()
    upstream.answer = _timeout
    assert await holder.refresh(upstream.client) is False
    assert not holder.current()


@pytest.mark.parametrize("status", ["unknown", "ok"])
async def test_a_new_empty_answer_unhides_at_once(status: str) -> None:
    upstream, holder = _Upstream(), UnobservedFuelStations()
    await holder.refresh(upstream.client)
    upstream.answer = lambda _r: httpx.Response(200, json=body([], status=status))
    assert await holder.refresh(upstream.client) is True
    assert not holder.current()


async def test_reads_every_six_hours_and_retries_failures_sooner(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    upstream, holder = _Upstream(), UnobservedFuelStations()
    waits: list[float] = []

    async def sleep(seconds: float) -> None:
        waits.append(seconds)
        if len(waits) == 1:
            upstream.answer = _timeout
        elif len(waits) == 2:
            # 예상 밖 오류에도 갱신이 멈추지 않는다.
            monkeypatch.setattr(fuel_unobserved, "parse_unobserved", lambda _d: 1 / 0)
            upstream.answer = lambda _r: httpx.Response(200, json=body())
        elif len(waits) == 3:
            raise asyncio.CancelledError

    monkeypatch.setattr(fuel_unobserved.asyncio, "sleep", sleep)
    with pytest.raises(asyncio.CancelledError):
        await holder.run(upstream.client)
    assert waits == [REFRESH_SECONDS, RETRY_SECONDS, RETRY_SECONDS]


# ── 지도 레이어 ─────────────────────────────────────────────────────────────


async def test_map_layers_drop_unobserved_stations() -> None:
    upstream = _Upstream()
    station = fx.item("fuel-stations")
    gone = {**station, **{k: GONE[k] for k in ("feature_id", "natural_key", "name")}}

    def answer(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/unobserved"):
            return httpx.Response(200, json=body())
        page = fx.list_body("fuel-stations")
        page["data"]["items"] = [gone, station]
        return httpx.Response(200, json=page)

    upstream.answer = answer
    holder = UnobservedFuelStations()

    async def shown() -> list[list[str]]:
        bounds = await transport_layers.markers_in_bounds(
            upstream.client,
            bbox=(126.0, 36.0, 128.0, 38.0),
            layers=["fuel_station"],
            limit=100,
            unobserved=holder.current(),
        )
        near = await transport_layers.markers_near_points(
            upstream.client,
            points=[(station["coord"]["lon"], station["coord"]["lat"])],
            layers=["fuel_station"],
            limit=100,
            unobserved=holder.current(),
        )
        return [
            sorted(i.natural_key or "" for i in layer.items if isinstance(i, FuelStationItem))
            for layer in (*bounds, *near)
        ]

    assert await shown() == [["A0001234", "A0009999"]] * 2
    await holder.refresh(upstream.client)
    assert await shown() == [["A0001234"]] * 2


# ── Map 장소(검색·저장한 장소) ──────────────────────────────────────────────


class _Map:
    def __init__(self, keys: dict[str, str | None]) -> None:
        self.keys = keys
        self.calls: list[str] = []
        self.fail = False

    async def get_feature(self, feature_id: str) -> dict[str, Any] | None:
        self.calls.append(feature_id)
        if self.fail:
            raise KorTravelMapUnavailable("down")
        key = self.keys.get(feature_id)
        ref = {"kind": "fuel_station", "natural_key": key, "state_feature_id": "f_global_p_x"}
        return {"feature_id": feature_id, "transport_ref": ref if key else None}


async def _loaded() -> UnobservedFuelStations:
    upstream, holder = _Upstream(), UnobservedFuelStations()
    await holder.refresh(upstream.client)
    return holder


async def test_places_are_confirmed_by_key_not_by_name() -> None:
    holder = await _loaded()
    places = _Map({"gone": "A0009999", "same-name": "A0000001", "no-key": None})
    candidates = [
        PlaceCandidate("gone", "문닫은주유소", "06020000"),
        PlaceCandidate("same-name", "문닫은 주유소", "06020000"),
        PlaceCandidate("no-key", "문닫은 주유소", None),
        PlaceCandidate("other-name", "PinVi 셀프주유소", "06020000"),
        PlaceCandidate("cafe", "문닫은 주유소", "02010100"),
        PlaceCandidate(None, "문닫은 주유소", None),
    ]
    assert await holder.places(places, candidates) == {"gone"}
    # 이름이 목록에 있는 주유소만 묻고, 한 번 확인한 것은 다시 묻지 않는다.
    assert sorted(places.calls) == ["gone", "no-key", "same-name"]
    assert await holder.places(places, candidates) == {"gone"}
    assert len(places.calls) == 3


async def test_unconfirmed_places_stay_visible() -> None:
    holder = await _loaded()
    places = _Map({"gone": "A0009999"})
    places.fail = True
    candidate = [PlaceCandidate("gone", "문닫은 주유소", "06020000")]
    assert await holder.places(places, candidate) == frozenset()
    # 실패는 기억하지 않는다.
    places.fail = False
    assert await holder.places(places, candidate) == {"gone"}


async def test_slow_map_does_not_hold_the_search(monkeypatch: pytest.MonkeyPatch) -> None:
    holder = await _loaded()

    class _Slow:
        async def get_feature(self, feature_id: str) -> dict[str, Any] | None:
            await asyncio.sleep(60)
            return None

    monkeypatch.setattr(fuel_unobserved, "CONFIRM_BUDGET_SECONDS", 0.01)
    candidate = [PlaceCandidate("gone", "문닫은 주유소", "06020000")]
    assert await holder.places(_Slow(), candidate) == frozenset()


async def test_no_list_means_no_lookup() -> None:
    places = _Map({"gone": "A0009999"})
    candidate = [PlaceCandidate("gone", "문닫은 주유소", "06020000")]
    assert await UnobservedFuelStations().places(places, candidate) == frozenset()
    assert places.calls == []
