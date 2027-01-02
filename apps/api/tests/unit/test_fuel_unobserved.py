"""90일 넘게 유가 자료에 없는 주유소 목록 — 숨기지 말아야 할 때를 먼저 고정한다."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from types import SimpleNamespace
from typing import Any

import httpx
import pytest
from fastapi import FastAPI

from app import main
from app.clients.kor_travel_map import (
    FUEL_REFS_MAX_CONCURRENT_REQUESTS,
    KorTravelMapClient,
    KorTravelMapUnavailable,
)
from app.clients.kor_travel_transport import KorTravelTransportClient
from app.clients.kor_travel_transport_state import TransportStateClient
from app.core.config import settings
from app.mcp.tools import registry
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


class _Clock:
    now = 1000.0

    def __call__(self) -> float:
        return self.now


class _Upstream:
    """응답을 바꿔 가며 부르는 transport."""

    def __init__(self) -> None:
        self.answer: Callable[[httpx.Request], httpx.Response] = lambda _r: httpx.Response(
            200, json=fx.unobserved_body()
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
    undecided = {
        **fx.UNOBSERVED_STATION,
        "feature_id": "f_global_p_maybe",
        "natural_key": "A0008888",
    }
    upstream.answer = lambda _r: httpx.Response(
        200, json=fx.unobserved_body(undetermined=[{**undecided, "reason": "mass_disappearance"}])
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
        lambda _r: httpx.Response(200, json=fx.unobserved_body(item_count=2)),
        lambda _r: httpx.Response(200, json=fx.unobserved_body(undetermined_count=1)),
        lambda _r: httpx.Response(200, json={"data": {"items": []}, "meta": {}}),
        lambda _r: httpx.Response(200, text="<html>"),
    ],
    ids=[
        "404",
        "404-no-code",
        "503",
        "timeout",
        "count",
        "undetermined-count",
        "shape",
        "not-json",
    ],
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
    upstream.answer = lambda _r: httpx.Response(200, json=fx.unobserved_body())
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
    upstream.answer = lambda _r: httpx.Response(200, json=fx.unobserved_body([], status=status))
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
            upstream.answer = lambda _r: httpx.Response(200, json=fx.unobserved_body())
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
    gone = {
        **station,
        **{k: fx.UNOBSERVED_STATION[k] for k in ("feature_id", "natural_key", "name")},
    }

    def answer(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/unobserved"):
            return httpx.Response(200, json=fx.unobserved_body())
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

    async def get_feature(self, feature_id: str, *, circuit: str) -> dict[str, Any] | None:
        assert circuit == "fuel_refs"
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
        PlaceCandidate("cafe", "문닫은 주유소", "02010100"),
        PlaceCandidate(None, "문닫은 주유소", None),
    ]
    assert await holder.places(places, candidates) == {"gone"}
    # 한 번 확인한 것은 다시 묻지 않는다.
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
        async def get_feature(self, feature_id: str, *, circuit: str) -> dict[str, Any] | None:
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


# ── 여행 조회(기다리지 않는다) ───────────────────────────────────────────────


async def test_known_places_never_wait_and_are_filled_in_the_background() -> None:
    holder = await _loaded()
    release = asyncio.Event()

    class _Waiting(_Map):
        async def get_feature(self, feature_id: str, *, circuit: str) -> dict[str, Any] | None:
            await release.wait()
            return await super().get_feature(feature_id, circuit=circuit)

    places = _Waiting({"gone": "A0009999", "same-name": "A0000001"})
    candidates = [
        PlaceCandidate("gone", "문닫은 주유소", None),
        PlaceCandidate("same-name", "문닫은 주유소", None),
        PlaceCandidate("cafe", "PinVi 카페", None),
        PlaceCandidate(None, "문닫은 주유소", None),
    ]
    holder.ask_later(places, candidates)
    # 확인하는 동안 다시 불려도 같은 장소를 두 번 묻지 않는다.
    holder.ask_later(places, candidates)
    assert holder.known(candidates) == frozenset()
    release.set()
    await asyncio.gather(*holder._tasks)
    assert sorted(places.calls) == ["gone", "same-name"]
    assert holder.known(candidates) == {"gone"}
    holder.ask_later(places, candidates)
    assert not holder._tasks


async def test_background_failure_is_asked_again_and_close_stops_the_rest() -> None:
    holder = await _loaded()
    places = _Map({"gone": "A0009999"})
    places.fail = True
    candidate = [PlaceCandidate("gone", "문닫은 주유소", None)]
    holder.ask_later(places, candidate)
    await asyncio.gather(*holder._tasks)
    assert holder.known(candidate) == frozenset()
    places.fail = False
    await asyncio.sleep(0)
    holder.ask_later(places, candidate)
    await asyncio.gather(*holder._tasks)
    assert holder.known(candidate) == {"gone"}

    class _Stuck:
        async def get_feature(self, feature_id: str, *, circuit: str) -> dict[str, Any] | None:
            await asyncio.Event().wait()
            return None

    holder.ask_later(_Stuck(), [PlaceCandidate("later", "문닫은 주유소", None)])
    stuck = list(holder._tasks)
    await asyncio.wait_for(holder.aclose(), timeout=1)
    assert [task.cancelled() for task in stuck] == [True]


async def test_confirmed_places_survive_the_next_refresh() -> None:
    upstream, holder = _Upstream(), UnobservedFuelStations()
    await holder.refresh(upstream.client)
    places = _Map({"gone": "A0009999", "no-key": None})
    candidates = [
        PlaceCandidate("gone", "문닫은 주유소", None),
        PlaceCandidate("no-key", "문닫은 주유소", None),
    ]
    assert await holder.places(places, candidates) == {"gone"}
    await holder.refresh(upstream.client)
    assert holder.known(candidates) == {"gone"}
    # 키가 없던 장소만 다시 묻는다.
    await holder.places(places, candidates)
    assert sorted(places.calls) == ["gone", "no-key", "no-key"]
    # 다시 관측되면 바로 사라진다.
    upstream.answer = lambda _r: httpx.Response(200, json=fx.unobserved_body([]))
    await holder.refresh(upstream.client)
    assert holder.known(candidates) == frozenset()


async def test_refresh_log_tells_why_nothing_is_hidden(monkeypatch: pytest.MonkeyPatch) -> None:
    logged: list[dict[str, Any]] = []

    def info(event: str, *, extra: dict[str, Any]) -> None:
        assert event == "fuel_unobserved.refreshed"
        logged.append(extra)

    monkeypatch.setattr(fuel_unobserved.logger, "info", info)
    upstream, holder = _Upstream(), UnobservedFuelStations()
    undecided = {**fx.UNOBSERVED_STATION, "reason": "mass_disappearance"}
    upstream.answer = lambda _r: httpx.Response(
        200, json=fx.unobserved_body(undetermined=[undecided])
    )
    await holder.refresh(upstream.client)
    upstream.answer = lambda _r: httpx.Response(200, json=fx.unobserved_body([], status="unknown"))
    await holder.refresh(upstream.client)
    assert [(row["status"], row["count"], row["undetermined_count"]) for row in logged] == [
        ("ok", 1, 1),
        ("unknown", 0, 0),
    ]
    assert logged[0]["reason"] is None
    assert logged[1]["reason"]


async def test_renamed_station_is_found_by_its_key() -> None:
    holder = await _loaded()
    places = _Map({"renamed": "A0009999", "open": "A0000001"})
    candidates = [
        PlaceCandidate("renamed", "새 이름 주유소", "06020000"),
        PlaceCandidate("open", "영업 주유소", "06020000"),
        PlaceCandidate("old-label", "다른 주유소", "주유소"),
        PlaceCandidate("cafe", "카페", "02010100"),
    ]
    # 이름이 다르면 검색을 붙잡지 않고 배경에서 확인한다.
    assert await holder.places(places, candidates) == frozenset()
    await asyncio.gather(*holder._tasks)
    assert sorted(places.calls) == ["open", "renamed"]
    assert await holder.places(places, candidates) == {"renamed"}
    # 짝을 알면 분류나 이름이 없어도 찾는다.
    assert holder.known([PlaceCandidate("renamed", None, None)]) == {"renamed"}


async def test_lookups_are_capped_per_request_and_shared_across_requests() -> None:
    holder = await _loaded()
    running = peak = 0

    class _Counting(_Map):
        async def get_feature(self, feature_id: str, *, circuit: str) -> dict[str, Any] | None:
            nonlocal running, peak
            running += 1
            peak = max(peak, running)
            await asyncio.sleep(0)
            running -= 1
            return await super().get_feature(feature_id, circuit=circuit)

    def batch(prefix: str, name: str) -> list[PlaceCandidate]:
        return [PlaceCandidate(f"{prefix}{n:02}", name, "06020000") for n in range(30)]

    places = _Counting({})
    named, others = batch("n", "문닫은 주유소"), batch("o", "영업 주유소")
    await asyncio.gather(holder.places(places, named), holder.places(places, others))
    await asyncio.gather(*holder._tasks)
    # 앞에 나온 결과부터 20곳씩만 묻는다.
    assert sorted(places.calls) == [f"{p}{n:02}" for p in "no" for n in range(20)]
    assert peak == FUEL_REFS_MAX_CONCURRENT_REQUESTS


async def test_background_queue_and_memory_are_bounded(monkeypatch: pytest.MonkeyPatch) -> None:
    holder = await _loaded()
    monkeypatch.setattr(fuel_unobserved, "_BACKGROUND_MAX", 5)
    monkeypatch.setattr(fuel_unobserved, "_CONFIRM_CACHE_MAX", 3)
    places = _Map({str(n): "A0009999" for n in range(9)})
    candidates = [PlaceCandidate(str(n), "문닫은 주유소", None) for n in range(9)]
    holder.ask_later(places, candidates[:4])
    holder.ask_later(places, candidates[4:])
    await asyncio.gather(*holder._tasks)
    assert sorted(places.calls) == ["0", "1", "2", "3", "4"]
    # 오래된 것부터 버린다.
    assert holder.known(candidates) == {"2", "3", "4"}


# ── 연결 ────────────────────────────────────────────────────────────────────


def _map_client(handler: Callable[[httpx.Request], httpx.Response]) -> KorTravelMapClient:
    http = httpx.AsyncClient(base_url="http://map.test", transport=httpx.MockTransport(handler))
    return KorTravelMapClient(
        http, service_token="fixture", max_attempts=1, backoff_base_seconds=0.0
    )


async def test_background_checks_leave_a_slot_for_the_waiting_search() -> None:
    release = asyncio.Event()

    class _Slow(_Map):
        async def get_feature(self, feature_id: str, *, circuit: str) -> dict[str, Any] | None:
            if feature_id.startswith("later"):
                await release.wait()
            return await super().get_feature(feature_id, circuit=circuit)

    holder = await _loaded()
    places = _Slow({"gone": "A0009999"})
    holder.ask_later(
        places, [PlaceCandidate(f"later{n}", "다른 주유소", "06020000") for n in range(20)]
    )
    await asyncio.sleep(0)
    found = asyncio.create_task(
        holder.places(places, [PlaceCandidate("gone", "문닫은 주유소", "06020000")])
    )
    done, _ = await asyncio.wait({found}, timeout=1)
    release.set()
    assert done and found.result() == {"gone"}
    await holder.aclose()


async def test_failing_list_does_not_open_the_map_state_circuit() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if "unobserved" in request.url.path:
            raise httpx.ReadTimeout("slow", request=request)
        return httpx.Response(200, json={"data": {"store": {}, "datasets": []}, "meta": {}})

    http = httpx.AsyncClient(
        base_url="http://transport.test", transport=httpx.MockTransport(handler)
    )
    client = TransportStateClient(KorTravelTransportClient(http, service_token="t"))
    holder = UnobservedFuelStations()
    for _ in range(4):
        assert await holder.refresh(client) is False
    assert await client.status() == {"store": {}, "datasets": []}
    await http.aclose()


async def test_confirmation_does_not_share_the_detail_circuit_or_slots() -> None:
    down = True

    def handler(request: httpx.Request) -> httpx.Response:
        if down:
            raise httpx.ConnectError("down", request=request)
        return httpx.Response(200, json={"data": {"feature_id": "x"}, "meta": {}})

    client = _map_client(handler)
    try:
        holder = await _loaded()
        await holder.places(
            client, [PlaceCandidate(f"p{n}", "문닫은 주유소", None) for n in range(20)]
        )
        down = False
        assert await client.get_feature("x") == {"feature_id": "x"}
        with pytest.raises(KorTravelMapUnavailable):
            await client.get_feature("x", circuit="fuel_refs")
        assert client._bulkheads["fuel_refs"] is not client._bulkheads["features"]
    finally:
        await client.aclose()


@pytest.mark.parametrize("enabled", [True, False])
async def test_app_reads_the_list_while_it_runs(
    monkeypatch: pytest.MonkeyPatch, enabled: bool
) -> None:
    @asynccontextmanager
    async def idle(_app: FastAPI) -> AsyncIterator[None]:
        yield

    for name in dir(main):
        if name.endswith("_lifespan") and name != "fuel_unobserved_lifespan":
            monkeypatch.setattr(main, name, idle)
    monkeypatch.setattr(settings, "pinvi_kor_travel_map_transport_enabled", enabled)
    http = httpx.AsyncClient(
        base_url="http://transport.test",
        transport=httpx.MockTransport(lambda _r: httpx.Response(200, json=fx.unobserved_body())),
    )
    app = FastAPI()
    app.state.kor_travel_transport_client = KorTravelTransportClient(http, service_token="t")
    async with main._background_workers(app):
        holder = app.state.fuel_unobserved
        assert isinstance(holder, UnobservedFuelStations)
        for _ in range(50):
            if holder.current():
                break
            await asyncio.sleep(0.01)
        assert _hides(holder) is enabled
    assert app.state.fuel_unobserved is None
    await http.aclose()


async def test_mcp_search_hides_the_station_and_fills_the_page() -> None:
    sizes: list[int] = []
    keys = {"gone": "A0009999", "open": "A0000001"}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/features/search":
            sizes.append(int(request.url.params["page_size"]))
            rows = [("gone", "문닫은 주유소"), ("open", "문닫은 주유소"), ("next", "다음 주유소")]
            items = [{"feature_id": i, "name": n, "category": "06020000"} for i, n in rows]
            return httpx.Response(200, json={"data": {"items": items[: sizes[-1]]}, "meta": {}})
        ref = request.url.path.rsplit("/", 1)[-1]
        found = {
            "kind": "fuel_station",
            "natural_key": keys.get(ref, "A1"),
            "state_feature_id": "s",
        }
        return httpx.Response(
            200, json={"data": {"feature_id": ref, "transport_ref": found}, "meta": {}}
        )

    client, holder = _map_client(handler), UnobservedFuelStations()
    state = SimpleNamespace(kor_travel_map_client=client, fuel_unobserved=holder)
    request: Any = SimpleNamespace(app=SimpleNamespace(state=state))
    args = registry.SearchFeaturesArgs(q="주유소", limit=2)

    async def search() -> list[str]:
        data = await registry._search_features(request=request, args=args)
        return [item["feature_id"] for item in data["items"]]

    try:
        assert await search() == ["gone", "open"]
        await holder.refresh(_Upstream().client)
        assert await search() == ["open", "next"]
        # 뺄 몫을 늘 더 받아 다시 묻지 않는다.
        assert sizes == [22, 22]
    finally:
        await holder.aclose()
        await client.aclose()
