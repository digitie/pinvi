"""Map 접수증이 모호하거나 전송 중 끊기면 접수 완료로 기록하지 않는다."""

from collections.abc import AsyncIterator

import httpx
import pytest

from app.clients.kor_travel_map_research import MapResearchClient

_FID = "01912345-6789-7abc-8def-0123456789ab"
_TICKET = (
    f'{{"data":{{"feature_id":"{_FID}","status":"queued","revision":1}},'
    '"meta":{"duration_ms":1}}'
).encode()


class _Body(httpx.AsyncByteStream):
    def __init__(self, *parts: bytes | httpx.ReadError) -> None:
        self.parts = parts
        self.closed = False
        self.read_count = 0

    async def __aiter__(self) -> AsyncIterator[bytes]:
        for part in self.parts:
            self.read_count += 1
            if isinstance(part, httpx.ReadError):
                raise part
            yield part

    async def aclose(self) -> None:
        self.closed = True


async def _send(body: _Body, *, encoding: str = "identity") -> str:
    def handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            202,
            stream=body,
            headers={
                "Content-Type": "application/json; charset=utf-8",
                "Content-Encoding": encoding,
            },
        )

    async with httpx.AsyncClient(
        base_url="https://map.test", transport=httpx.MockTransport(handler)
    ) as http:
        result = await MapResearchClient(http, token="t" * 40).submit(_FID)
    assert body.closed
    return result


@pytest.mark.parametrize(
    "payload",
    [
        _TICKET.replace(b'"data":', b'"data":null,"data":'),
        _TICKET.replace(b'"revision":1', b'"revision":0,"revision":1'),
        _TICKET.replace(b'"revision":1', b'"revision":0'),
        _TICKET.replace(b'"revision":1', b'"revision":1.0'),
        _TICKET.replace(b'{"duration_ms":1}', b"[]"),
        _TICKET + b"\xff",
    ],
)
async def test_ambiguous_or_invalid_ticket_is_retried(payload: bytes) -> None:
    assert await _send(_Body(payload)) == "retry"


async def test_ticket_must_finish_within_byte_limit_across_chunks() -> None:
    padding = b" " * (8192 - len(_TICKET))
    assert await _send(_Body(_TICKET, padding)) == "accepted"
    overflow = _Body(_TICKET, padding, b" ", b"unused")
    assert await _send(overflow) == "retry"
    assert overflow.read_count == 3
    assert await _send(_Body(_TICKET, httpx.ReadError("응답 중단"))) == "retry"


async def test_encoded_body_is_rejected_before_reading() -> None:
    body = _Body(_TICKET)
    assert await _send(body, encoding="gzip") == "retry"
    assert body.read_count == 0
