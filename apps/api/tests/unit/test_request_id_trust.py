"""요청 ID 신뢰 정책 — common `RequestIdMiddleware` + `pinvi_ops_trust_incoming_request_id` (§9.1).

시험 세션은 결정적 request id를 위해 신뢰를 켜 둔다(`tests/conftest.py`). 여기서는 운영 기본값(끔)과
켠 경우를 각각 고정한다.
"""

from __future__ import annotations

import uuid

import httpx
import pytest
from fastapi import FastAPI, Request

from app.core.config import Settings, settings
from app.middleware.request_id import RequestIdMiddleware

VALID_V4 = "3f2b8c1e-4d5a-4b6c-8d7e-9f0a1b2c3d4e"
VALID_ULID = "01ARZ3NDEKTSV4RRFFQ69G5FAV"


def _app() -> FastAPI:
    app = FastAPI()

    @app.get("/rid")
    async def rid(request: Request) -> dict[str, str]:
        return {"state": request.state.request_id}

    app.add_middleware(RequestIdMiddleware)
    return app


async def _get(headers: dict[str, str]) -> httpx.Response:
    transport = httpx.ASGITransport(app=_app())
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        return await client.get("/rid", headers=headers)


def _assert_server_issued(response: httpx.Response, *, not_equal: str) -> None:
    issued = response.headers["x-request-id"]
    assert issued != not_equal
    assert uuid.UUID(issued).version == 4
    assert response.json() == {"state": issued}


def test_production_default_does_not_trust_incoming_request_id() -> None:
    assert Settings.model_fields["pinvi_ops_trust_incoming_request_id"].default is False


async def test_default_settings_ignore_valid_incoming_request_id(monkeypatch) -> None:
    monkeypatch.setattr(settings, "pinvi_ops_trust_incoming_request_id", False)
    response = await _get({"X-Request-ID": VALID_V4})
    _assert_server_issued(response, not_equal=VALID_V4)


@pytest.mark.parametrize("incoming", [VALID_V4, VALID_ULID])
async def test_trusted_setting_honors_valid_incoming_request_id(monkeypatch, incoming) -> None:
    monkeypatch.setattr(settings, "pinvi_ops_trust_incoming_request_id", True)
    response = await _get({"X-Request-ID": incoming})
    assert response.headers["x-request-id"] == incoming
    assert response.json() == {"state": incoming}


@pytest.mark.parametrize(
    "incoming",
    [
        "not-a-uuid",
        "3f2b8c1e-4d5a-1b6c-8d7e-9f0a1b2c3d4e",  # UUID v1 — M4.1 밖
        "x" * 200,
    ],
)
async def test_trusted_setting_replaces_invalid_incoming_request_id(monkeypatch, incoming) -> None:
    monkeypatch.setattr(settings, "pinvi_ops_trust_incoming_request_id", True)
    response = await _get({"X-Request-ID": incoming})
    _assert_server_issued(response, not_equal=incoming)


async def test_missing_header_gets_server_issued_id(monkeypatch) -> None:
    monkeypatch.setattr(settings, "pinvi_ops_trust_incoming_request_id", True)
    response = await _get({})
    _assert_server_issued(response, not_equal="")
