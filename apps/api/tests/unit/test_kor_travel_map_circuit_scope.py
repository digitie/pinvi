"""#702 — Map 회로가 Map 정상인데 열리던 문제.

운영 기록(2026-11-06 n150 `app.api_call_log`): 실패는 전부 전국 bbox(zoom 6~8) `/v1/features/in-bounds`의
5초 ``ReadTimeout``이었고, 같은 요청을 3번 다시 보냈으며(``ReadTimeout`` x3), 열린 공용 회로가
검색·상세·trip batch까지 120초 끊었다. weather·transport 표면도 같은 회로를 셌다.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable

import httpx
import pytest

from app.clients.kor_travel_map import (
    KEEPALIVE_EXPIRY_SECONDS,
    LISTS_CIRCUIT_OPEN_SECONDS,
    LISTS_MAX_CONCURRENT_REQUESTS,
    RAIL_STATIONS_CACHE_TTL_SECONDS,
    RAIL_STATIONS_CIRCUIT_OPEN_SECONDS,
    RAIL_STATIONS_MISSING_TTL_SECONDS,
    KorTravelMapClient,
    KorTravelMapContractError,
    KorTravelMapError,
    KorTravelMapUnavailable,
    create_kor_travel_map_client,
)
from app.clients.kor_travel_transport import KorTravelTransportClient, KorTravelTransportUnavailable
from app.clients.kor_travel_transport_state import TransportStateClient
from app.core.config import Settings

# in-bounds는 선택자(`match`)를 늘 보낸다 — 200 응답은 그 echo를 싣는다(Map ADR-134). 다른 경로에는 무해하다.
_ECHO_META: dict[str, object] = {"feature_match": {"match": ["place"], "exclude": []}}

Handler = Callable[[httpx.Request], httpx.Response]
_OK = {"data": {}, "meta": _ECHO_META}


def _client(handler: Handler, **kwargs: object) -> KorTravelMapClient:
    http = httpx.AsyncClient(base_url="http://map.test", transport=httpx.MockTransport(handler))
    params: dict[str, object] = {
        "max_attempts": 3,
        "backoff_base_seconds": 0.0,
        "service_token": "svc-token-secret",
    }
    params.update(kwargs)
    return KorTravelMapClient(http, **params)  # type: ignore[arg-type]


async def _in_bounds(client: KorTravelMapClient) -> object:
    return await client.features_in_bounds(
        min_lon=124.8, min_lat=34.94, max_lon=130.2, max_lat=38.03, zoom=7, match=["place"]
    )


async def test_read_timeout_is_sent_once_and_logged_with_its_class(
    caplog: pytest.LogCaptureFixture,
) -> None:
    sent = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal sent
        sent += 1
        raise httpx.ReadTimeout("slow", request=request)

    client = _client(handler)
    with caplog.at_level(logging.WARNING, logger="app.clients.kor_travel_map"):
        with pytest.raises(KorTravelMapUnavailable) as info:
            await _in_bounds(client)
    # Map은 요청을 받아 처리 중이다 — 같은 무거운 질의를 겹쳐 쌓지 않는다.
    assert sent == 1
    assert info.value.error_class == "ReadTimeout"
    messages = [r.getMessage() for r in caplog.records]
    assert any(
        "kor_travel_map.unavailable" in m and "ReadTimeout" in m and "sent=1" in m for m in messages
    ), messages
    assert all("svc-token-secret" not in m and "min_lon" not in m for m in messages)
    await client.aclose()


async def test_connection_failures_still_retry_with_backoff() -> None:
    sent = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal sent
        sent += 1
        raise httpx.ConnectError("refused", request=request)

    client = _client(handler)
    with pytest.raises(KorTravelMapUnavailable) as info:
        await client.get_feature("f_x")
    assert sent == 3
    assert info.value.error_class == "ConnectError"
    await client.aclose()


async def test_rail_station_places_fail_once_and_alone() -> None:
    sent = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal sent
        if request.url.path == "/v1/features/rail-stations":
            sent += 1
            raise httpx.ConnectError("refused", request=request)
        return httpx.Response(200, json={"data": {"items": []}, "meta": _ECHO_META})

    client = _client(handler)
    for _ in range(3):
        with pytest.raises(KorTravelMapUnavailable):
            await client.rail_station_places(["k"])
    with pytest.raises(KorTravelMapUnavailable) as info:
        await client.rail_station_places(["k"])
    # 다시 보내지 않아 세 번 불러 세 번만 나갔고, 자기 회로만 열렸다.
    assert (sent, info.value.code) == (3, "CIRCUIT_OPEN")
    assert await client.get_feature_containing_areas("f_x") == []
    await client.aclose()


@pytest.mark.parametrize("slow", [False, True])
async def test_rail_station_circuit_counts_server_errors_and_total_timeout(slow: bool) -> None:
    now, sent, broken = 0.0, 0, True

    async def handler(_request: httpx.Request) -> httpx.Response:
        nonlocal sent
        sent += 1
        if broken and slow:
            await asyncio.sleep(5)
        item = {"identity_key": "k", "feature_id": "f_x"}
        status = 503 if broken else 200
        return httpx.Response(status, json={"data": {"items": [item]}, "meta": {}})

    client = _client(handler, clock=lambda: now)
    for _ in range(4):
        with pytest.raises(KorTravelMapError):
            await client.rail_station_places(["k"])
    assert sent == 3
    # 회로가 열린 시간은 짧고, 그 뒤 한 번 성공하면 닫힌다.
    now, broken = RAIL_STATIONS_CIRCUIT_OPEN_SECONDS, False
    assert "k" in await client.rail_station_places(["k"])
    assert sent == 4
    await client.aclose()


async def test_missing_rail_station_route_is_asked_again_soon() -> None:
    now, status = 0.0, 404

    def handler(_request: httpx.Request) -> httpx.Response:
        item = {"identity_key": "k", "feature_id": "f_x"}
        return httpx.Response(status, json={"data": {"items": [item]}, "meta": {}})

    client = _client(handler, clock=lambda: now)
    assert await client.rail_station_places(["k"]) == {}
    # 옛 Map이 새 Map으로 바뀌었다.
    now, status = RAIL_STATIONS_MISSING_TTL_SECONDS - 1, 200
    assert await client.rail_station_places(["k"]) == {}
    now += 1
    assert (await client.rail_station_places(["k"]))["k"]["feature_id"] == "f_x"
    # 찾은 것은 오래 보관한다.
    status = 500
    now += RAIL_STATIONS_CACHE_TTL_SECONDS - 1
    assert "k" in await client.rail_station_places(["k"])
    await client.aclose()


async def test_viewport_timeouts_do_not_cut_search_detail_or_batch() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/features/in-bounds":
            raise httpx.ReadTimeout("slow nationwide viewport", request=request)
        if request.url.path == "/v1/features/search":
            return httpx.Response(200, json={"data": {"items": []}, "meta": _ECHO_META})
        return httpx.Response(200, json={"data": {"feature_id": "f_x"}, "meta": _ECHO_META})

    client = _client(handler)
    for _ in range(3):
        with pytest.raises(KorTravelMapUnavailable):
            await _in_bounds(client)
    with pytest.raises(KorTravelMapUnavailable) as info:
        await _in_bounds(client)
    assert info.value.code == "CIRCUIT_OPEN"
    # 다른 표면은 그대로 Map에 닿는다.
    assert (await client.search_features(q="안동하회마을"))["items"] == []
    assert await client.get_feature("f_x") == {"feature_id": "f_x"}
    await client.aclose()


_SURFACES: dict[str, tuple[str, Callable[[KorTravelMapClient], Awaitable[object]]]] = {
    "features": ("/v1/features/f_x", lambda client: client.get_feature("f_x")),
    "search": ("/v1/features/search", lambda client: client.search_features(q="경포")),
    "trips": ("/v1/features/batch", lambda client: client.get_features(["f_x"])),
}


@pytest.mark.parametrize("slow", _SURFACES)
async def test_detail_search_and_trip_batch_do_not_block_each_other(slow: str) -> None:
    """셋 중 하나가 자리를 다 쓰거나 회로를 열어도 나머지 둘은 Map에 닿는다."""
    slow_path, call_slow = _SURFACES[slow]
    release, failing = asyncio.Event(), False

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == slow_path:
            if failing:
                raise httpx.ReadTimeout("slow", request=request)
            await release.wait()
        if request.url.path == "/v1/features/batch":
            item = {"feature_id": "f_x", "state": "unchanged", "row_revision": 1}
            return httpx.Response(200, json={"data": {"items": [item]}, "meta": {}})
        return httpx.Response(200, json={"data": {"items": []}, "meta": {}})

    async def others_reach_map() -> None:
        for name, (_path, call) in _SURFACES.items():
            if name != slow:
                try:
                    await asyncio.wait_for(call(client), 1)
                except KorTravelMapContractError:
                    # batch의 대역 응답은 계약 검사에 걸린다. 여기서는 Map에 닿았는지만 본다.
                    assert name == "trips"

    http = httpx.AsyncClient(base_url="http://map.test", transport=httpx.MockTransport(handler))
    client = KorTravelMapClient(http, service_token="t", max_concurrent_requests=1)
    held = asyncio.create_task(call_slow(client))  # type: ignore[arg-type]
    try:
        await asyncio.sleep(0.01)
        with pytest.raises(KorTravelMapUnavailable) as full:
            await call_slow(client)
        assert full.value.code == "BULKHEAD_FULL"
        await others_reach_map()
        release.set()
        await asyncio.gather(held, return_exceptions=True)
        failing = True
        for _ in range(3):
            with pytest.raises(KorTravelMapUnavailable):
                await call_slow(client)
        with pytest.raises(KorTravelMapUnavailable) as opened:
            await call_slow(client)
        assert opened.value.code == "CIRCUIT_OPEN"
        await others_reach_map()
    finally:
        release.set()
        await asyncio.gather(held, return_exceptions=True)
        await client.aclose()


async def test_feature_failures_do_not_cut_the_viewport() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/features/in-bounds":
            return httpx.Response(
                200, json={"data": {"items": [], "clusters": []}, "meta": _ECHO_META}
            )
        raise httpx.ReadTimeout("slow detail", request=request)

    client = _client(handler)
    for _ in range(4):
        with pytest.raises(KorTravelMapUnavailable):
            await client.get_feature("f_x")
    assert (await _in_bounds(client))["items"] == []
    await client.aclose()


async def test_transport_failures_never_open_the_map_feature_circuits() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path.startswith("/v1/service/transport/"):
            raise httpx.ReadTimeout("slow transport", request=request)
        return httpx.Response(200, json={"data": {"items": [], "clusters": []}, "meta": _ECHO_META})

    client = _client(handler)
    transport = TransportStateClient(
        KorTravelTransportClient(
            httpx.AsyncClient(
                base_url="http://transport.test", transport=httpx.MockTransport(handler)
            ),
            service_token="fixture",
        )
    )
    for _ in range(3):
        with pytest.raises(KorTravelTransportUnavailable):
            await transport.list_items("rest-areas", bbox=(126.0, 37.0, 127.0, 38.0))
    with pytest.raises(KorTravelTransportUnavailable, match="회로 열림"):
        await transport.list_items("rest-areas", bbox=(126.0, 37.0, 127.0, 38.0))
    assert (await _in_bounds(client))["items"] == []
    await client.get_feature("f_x")
    await client.aclose()


async def test_stale_disconnect_on_get_is_resent_once_even_without_retry() -> None:
    sent = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal sent
        sent += 1
        if sent == 1:
            raise httpx.RemoteProtocolError(
                "Server disconnected without sending a response.", request=request
            )
        return httpx.Response(200, json={"data": {"items": []}, "meta": _ECHO_META})

    client = _client(handler)
    assert (await client._send("GET", "/v1/features", retry=False, circuit="features")).json()[
        "data"
    ]["items"] == []
    assert sent == 2
    await client.aclose()


async def test_stale_resend_is_once_and_counts_as_one_failure() -> None:
    sent = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal sent
        sent += 1
        raise httpx.RemoteProtocolError("disconnected", request=request)

    client = _client(handler)
    for calls in (1, 2):
        with pytest.raises(KorTravelMapUnavailable):
            await client._send("GET", "/v1/features", retry=False, circuit="features")
        assert sent == 2 * calls
    # 논리 호출 하나가 실패 하나다 — 세 번째에서야 회로가 열린다.
    with pytest.raises(KorTravelMapUnavailable):
        await client._send("GET", "/v1/features", retry=False, circuit="features")
    assert sent == 6
    with pytest.raises(KorTravelMapUnavailable, match="회로 열림"):
        await client._send("GET", "/v1/features", retry=False, circuit="features")
    assert sent == 6
    await client.aclose()


@pytest.mark.parametrize(
    "error",
    [httpx.ReadError, httpx.WriteError, httpx.ReadTimeout, httpx.WriteTimeout],
)
async def test_errors_after_map_got_the_request_are_never_resent(
    error: type[httpx.TransportError],
) -> None:
    """Map이 요청을 받은 뒤의 끊김·timeout은 무거운 질의 도중일 수 있다 — GET·POST batch 모두 한 번만."""
    sent = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal sent
        sent += 1
        raise error("mid-query", request=request)

    client = _client(handler)
    with pytest.raises(KorTravelMapUnavailable):
        await _in_bounds(client)
    assert sent == 1
    with pytest.raises(KorTravelMapUnavailable):
        await client.get_features(["f_a"])
    assert sent == 2
    await client.aclose()


async def test_persistent_disconnect_on_retrying_get_is_bounded() -> None:
    """free resend 1번 + 연결 실패 재시도는 attempt 상한 안 — 끊김만 반복되면 2번에서 멈춘다."""
    sent = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal sent
        sent += 1
        raise httpx.RemoteProtocolError("disconnected", request=request)

    client = _client(handler)
    with pytest.raises(KorTravelMapUnavailable):
        await client.get_feature("f_x")
    assert sent == 2
    await client.aclose()


async def test_viewport_5xx_still_retries_within_attempts() -> None:
    sent = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal sent
        sent += 1
        return httpx.Response(503, json={"code": "UPSTREAM"})

    client = _client(handler)
    with pytest.raises(KorTravelMapUnavailable) as info:
        await _in_bounds(client)
    assert sent == 3
    assert info.value.error_class == "HTTP503"
    await client.aclose()


def _slow_list_handler(request: httpx.Request) -> httpx.Response:
    slow = ("/v1/public/beaches", "/v1/public/festivals/map-markers")
    counting = request.url.params.get("include_counts") == "true"
    if request.url.path.startswith(slow) or counting:
        return httpx.Response(503, json={"code": "READ_TIMEOUT"})
    if request.url.path == "/v1/features/f_x":
        return httpx.Response(200, json={"data": {"feature_id": "f_x"}})
    return httpx.Response(200, json={"data": {"items": [], "clusters": []}, "meta": _ECHO_META})


@pytest.mark.parametrize(
    "read",
    [
        lambda client: client.public_beaches(),
        lambda client: client.public_beach_markers(),
        lambda client: client.public_festival_markers(),
        lambda client: client.categories(include_counts=True),
    ],
    ids=["beaches", "beach_markers", "festival_markers", "category_counts"],
)
async def test_slow_list_does_not_cut_search_detail_or_viewport(
    read: Callable[[KorTravelMapClient], Awaitable[object]],
) -> None:
    client = _client(_slow_list_handler)
    for _ in range(3):
        with pytest.raises(KorTravelMapUnavailable) as info:
            await read(client)
        assert info.value.code == "READ_TIMEOUT"
    with pytest.raises(KorTravelMapUnavailable) as opened:
        await read(client)
    assert opened.value.code == "CIRCUIT_OPEN"
    assert (await client.search_features(q="경포"))["items"] == []
    assert await client.get_feature("f_x") == {"feature_id": "f_x"}
    assert (await _in_bounds(client))["items"] == []
    assert (await client.categories())["items"] == []
    await client.aclose()


async def test_public_list_circuit_reopens_for_a_trial_after_a_short_wait() -> None:
    now = [0.0]
    slow = True

    def handler(request: httpx.Request) -> httpx.Response:
        return (
            _slow_list_handler(request)
            if slow
            else httpx.Response(200, json={"data": {"items": []}, "meta": {}})
        )

    client = _client(handler, clock=lambda: now[0])
    for _ in range(3):
        with pytest.raises(KorTravelMapUnavailable):
            await client.public_beaches()
    now[0] = 9.5
    with pytest.raises(KorTravelMapUnavailable) as opened:
        await client.public_beaches()
    # 다시 시험할 때까지 남은 시간을 올림해 알려 준다.
    assert opened.value.retry_after_seconds == 21
    slow = False
    now[0] = LISTS_CIRCUIT_OPEN_SECONDS
    assert (await client.public_beaches())["items"] == []
    await client.aclose()


async def test_public_list_uses_its_own_concurrency_slots() -> None:
    release = asyncio.Event()

    async def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/v1/public/beaches":
            await release.wait()
        return httpx.Response(200, json={"data": {"items": []}, "meta": {}})

    http = httpx.AsyncClient(base_url="http://map.test", transport=httpx.MockTransport(handler))
    client = KorTravelMapClient(http, surface_concurrency={"features": 1})
    waiting = [
        asyncio.create_task(client.public_beaches()) for _ in range(LISTS_MAX_CONCURRENT_REQUESTS)
    ]
    try:
        await asyncio.sleep(0)
        with pytest.raises(KorTravelMapUnavailable) as full:
            await client.public_beaches()
        assert full.value.code == "BULKHEAD_FULL"
        assert (await client.search_features(q="경포"))["items"] == []
    finally:
        release.set()
        await asyncio.gather(*waiting)
        await client.aclose()


async def test_dead_map_still_opens_the_feature_circuit() -> None:
    """Map이 정말 죽으면 상세 회로는 종전대로 빠르게 끊는다."""
    sent = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal sent
        sent += 1
        raise httpx.ConnectError("refused", request=request)

    client = _client(handler, max_attempts=1, clock=lambda: 0.0)
    for _ in range(3):
        with pytest.raises(KorTravelMapUnavailable):
            await client.get_feature("f_x")
    with pytest.raises(KorTravelMapUnavailable) as opened:
        await client.get_feature("f_x")
    assert opened.value.code == "CIRCUIT_OPEN"
    assert opened.value.retry_after_seconds == 120
    assert sent == 3
    await client.aclose()


async def test_circuit_open_is_logged_once_with_scope_and_class(
    caplog: pytest.LogCaptureFixture,
) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    client = _client(handler)
    with caplog.at_level(logging.WARNING, logger="app.clients.kor_travel_map"):
        for _ in range(5):
            with pytest.raises(KorTravelMapUnavailable):
                await _in_bounds(client)
    opened = [r.getMessage() for r in caplog.records if "circuit_open" in r.getMessage()]
    assert opened == [
        "kor_travel_map.circuit_open scope=viewport path=/v1/features/in-bounds "
        "error=ReadTimeout trial=False"
    ]
    await client.aclose()


async def test_non_idempotent_request_is_not_resent_after_disconnect() -> None:
    sent = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal sent
        sent += 1
        raise httpx.RemoteProtocolError("disconnected", request=request)

    client = _client(handler)
    with pytest.raises(KorTravelMapUnavailable):
        await client._send("POST", "/v1/service/weather/locations/batch", json={}, retry=False)
    assert sent == 1
    with pytest.raises(KorTravelMapUnavailable):
        await client.get_features(["f_a"])
    assert sent == 2
    await client.aclose()


async def test_real_server_closing_a_kept_alive_connection_is_survived() -> None:
    """실제 소켓: 첫 응답은 keep-alive로 주고, 같은 연결의 다음 요청은 읽고 응답 없이 닫는다.

    uvicorn이 idle 연결을 닫는 순간 client가 그 연결을 재사용한 경우와 같은 결과(`RemoteProtocolError`)다.
    """
    body = b'{"data": {"items": []}, "meta": {}}'
    requests = 0

    async def handle(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        nonlocal requests
        served_on_this_connection = 0
        try:
            while True:
                try:
                    await reader.readuntil(b"\r\n\r\n")
                except (asyncio.IncompleteReadError, ConnectionError):
                    return
                requests += 1
                if served_on_this_connection >= 1:
                    return  # 응답 없이 닫는다
                served_on_this_connection += 1
                writer.write(
                    b"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\n"
                    + f"Content-Length: {len(body)}\r\n\r\n".encode()
                    + body
                )
                await writer.drain()
        finally:
            writer.close()

    server = await asyncio.start_server(handle, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    http = httpx.AsyncClient(base_url=f"http://127.0.0.1:{port}", timeout=2.0)
    client = KorTravelMapClient(http, service_token="svc", max_attempts=1)
    try:
        for _ in range(4):
            assert (
                await client._send("GET", "/v1/features", retry=False, circuit="features")
            ).json()["data"]["items"] == []
        # 2·3·4번째 논리 호출은 각각 끊긴 재사용 연결 1번 + 새 연결 1번이다.
        assert requests == 7
    finally:
        await client.aclose()
        server.close()
        await server.wait_closed()


async def test_pooled_connections_expire_before_map_keep_alive() -> None:
    client = create_kor_travel_map_client(Settings(_env_file=None))
    try:
        pool = client._http._transport._pool  # type: ignore[attr-defined]
        # Map uvicorn 기본 --timeout-keep-alive는 5초다.
        assert pool._keepalive_expiry == KEEPALIVE_EXPIRY_SECONDS < 5.0
    finally:
        await client.aclose()


# ── T-READ-PIN-04 — Map이 "예산을 다 썼다"고 답한 503은 다시 보내지 않는다 ─────────────────────────


def _counting_503(code: str | None, status_code: int = 503) -> tuple[Handler, dict[str, int]]:
    counter = {"sent": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        counter["sent"] += 1
        body: dict[str, object] = {"type": "about:blank", "title": "unavailable"}
        if code is not None:
            body["code"] = code
        return httpx.Response(
            status_code, json=body, headers={"content-type": "application/problem+json"}
        )

    return handler, counter


@pytest.mark.parametrize("code", ["READ_TIMEOUT", "POOL_BUSY"])
async def test_map_budget_exhausted_503_is_sent_once(code: str) -> None:
    handler, counter = _counting_503(code)
    client = _client(handler)
    with pytest.raises(KorTravelMapUnavailable) as info:
        await _in_bounds(client)
    # 같은 무거운 질의를 다시 보내면 멈춘 요청 하나가 세 번이 된다(Map T-READ-03의 전제).
    assert counter["sent"] == 1
    assert info.value.code == code
    assert info.value.error_class == "HTTP503"
    assert info.value.status_code == 503
    await client.aclose()


async def test_map_budget_exhausted_503_on_single_feature_get_is_sent_once() -> None:
    handler, counter = _counting_503("READ_TIMEOUT")
    client = _client(handler)
    with pytest.raises(KorTravelMapUnavailable):
        await client.get_feature("f_x")
    assert counter["sent"] == 1
    await client.aclose()


async def test_map_budget_exhausted_503_on_trip_card_batch_is_sent_once_per_chunk() -> None:
    # 여행 보기의 batch(POST, chunk 단위)도 같은 분기를 탄다 — chunk 하나가 한 번만 나간다.
    handler, counter = _counting_503("POOL_BUSY")
    client = _client(handler)
    with pytest.raises(KorTravelMapUnavailable) as info:
        await client.get_features(["f_a", "f_b"])
    assert counter["sent"] == 1
    assert info.value.code == "POOL_BUSY"
    await client.aclose()


@pytest.mark.parametrize(
    ("code", "status_code"),
    [("LOCK_TIMEOUT", 503), (None, 500), ("UPSTREAM", 503), ("READ_TIMEOUT_LIKE", 503)],
)
async def test_other_5xx_still_retry_three_times(code: str | None, status_code: int) -> None:
    handler, counter = _counting_503(code, status_code)
    client = _client(handler)
    with pytest.raises(KorTravelMapUnavailable) as info:
        await _in_bounds(client)
    assert counter["sent"] == 3
    assert info.value.code is None
    await client.aclose()


async def test_non_json_5xx_still_retries() -> None:
    sent = 0

    def handler(request: httpx.Request) -> httpx.Response:
        nonlocal sent
        sent += 1
        return httpx.Response(502, text="<html>bad gateway</html>")

    client = _client(handler)
    with pytest.raises(KorTravelMapUnavailable):
        await _in_bounds(client)
    assert sent == 3
    await client.aclose()


async def test_map_budget_exhausted_503_counts_once_per_call_toward_the_circuit() -> None:
    handler, counter = _counting_503("READ_TIMEOUT")
    client = _client(handler)
    # 회로 문턱(연속 3번)까지 한 호출에 한 번씩만 보낸다.
    for _ in range(3):
        with pytest.raises(KorTravelMapUnavailable) as info:
            await _in_bounds(client)
        assert info.value.code == "READ_TIMEOUT"
    assert counter["sent"] == 3
    # 세 호출이 세 실패로 세어져 회로가 열렸다 — 네 번째는 Map에 가지 않는다.
    with pytest.raises(KorTravelMapUnavailable) as opened:
        await _in_bounds(client)
    assert opened.value.code == "CIRCUIT_OPEN"
    assert counter["sent"] == 3
    await client.aclose()


async def test_map_budget_exhausted_503_without_retry_is_still_returned_as_response() -> None:
    # retry=False 호출자(단발 조회)는 5xx 응답을 그대로 받아 code를 직접 읽는다.
    handler, counter = _counting_503("READ_TIMEOUT")
    client = _client(handler)
    resp = await client._send("GET", "/v1/features", retry=False, circuit=None)
    assert resp.status_code == 503
    assert counter["sent"] == 1
    await client.aclose()
