"""공통 `code`가 있는 오류를 `code`가 없는 오류와 똑같이 다룬다(API 규약 M3)."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

import httpx
import pytest

from app.clients.kor_travel_forest import KorTravelForestClient, KorTravelForestUnavailable
from app.clients.kor_travel_transport import (
    KorTravelTransportClient,
    KorTravelTransportError,
)
from app.clients.kor_travel_transport_state import TransportStateClient
from app.core.problem_codes import GENERIC_PROBLEM_CODES, specific_problem_code
from tests import transport_export_fixtures as fx

CASES = [
    (401, "UNAUTHORIZED"),
    (403, "FORBIDDEN"),
    (404, "ROUTE_NOT_FOUND"),
    (405, "METHOD_NOT_ALLOWED"),
    (409, "CONFLICT"),
    (422, "VALIDATION_ERROR"),
    (429, "RATE_LIMITED"),
    (500, "INTERNAL_ERROR"),
    (502, "BAD_GATEWAY"),
    (503, "SERVICE_UNAVAILABLE"),
    (504, "GATEWAY_TIMEOUT"),
    (418, "HTTP_ERROR"),
]
Seen = list[tuple[str, str | None, bool]]


async def _repeat(call: Callable[[], Awaitable[Any]], sent: list[httpx.Request]) -> Seen:
    """같은 조회를 일곱 번 한다. 예외의 종류와 code, 서버까지 갔는지가 회로와 잠금의 동작을 드러낸다."""
    seen: Seen = []
    for _ in range(7):
        before = len(sent)
        with pytest.raises((KorTravelForestUnavailable, KorTravelTransportError)) as info:
            await call()
        seen.append((type(info.value).__name__, info.value.code, len(sent) > before))
    return seen


def _http(status: int, code: str | None) -> tuple[httpx.AsyncClient, list[httpx.Request]]:
    sent: list[httpx.Request] = []

    def answer(request: httpx.Request) -> httpx.Response:
        sent.append(request)
        return httpx.Response(status, json=fx.problem_body(status, code))

    return (
        httpx.AsyncClient(base_url="http://upstream.test", transport=httpx.MockTransport(answer)),
        sent,
    )


async def _forest(status: int, code: str | None) -> Seen:
    http, sent = _http(status, code)
    client = KorTravelForestClient(http, service_token="t" * 32)
    return await _repeat(lambda: client.areas_containing(latitude=37.6, longitude=127.0), sent)


async def _export(status: int, code: str | None) -> Seen:
    http, sent = _http(status, code)
    client = KorTravelTransportClient(http, service_token="t" * 32)
    return await _repeat(lambda: client.fuel_price_history(fx.STATION_KEY), sent)


async def _state(status: int, code: str | None) -> Seen:
    http, sent = _http(status, code)
    client = TransportStateClient(KorTravelTransportClient(http, service_token="t" * 32))
    return await _repeat(client.status, sent)


@pytest.mark.parametrize("run", [_forest, _export, _state])
@pytest.mark.parametrize(("status", "code"), CASES)
async def test_a_generic_code_changes_nothing(
    run: Callable[[int, str | None], Awaitable[Seen]], status: int, code: str
) -> None:
    assert await run(status, code) == await run(status, None)


def test_only_a_specific_code_is_kept() -> None:
    assert {code for _, code in CASES} == GENERIC_PROBLEM_CODES
    assert specific_problem_code("NOT_FOUND") == "NOT_FOUND"
    assert specific_problem_code("EXPORT_BUSY") == "EXPORT_BUSY"
    assert [specific_problem_code(value) for value in (None, "", 3)] == [None, None, None]
