"""현대자동차 클라이언트 — 모두 가짜 응답이다."""

from __future__ import annotations

import asyncio
from datetime import datetime
from typing import Any
from urllib.parse import parse_qs, urlsplit
from uuid import UUID

import httpx
import pytest

from app.clients.bluelink import (
    BluelinkClient,
    BluelinkConsentError,
    BluelinkError,
    BluelinkLoginError,
    BluelinkNoDataError,
    BluelinkNotRegisteredError,
    BluelinkRefusedError,
    BluelinkUnsupportedError,
    CarKind,
    Measured,
    authorize_url,
)
from app.core.config import settings
from app.core.redaction import redact_secrets
from app.core.time import KST
from app.services import car_crypto
from tests._fake_bluelink import install_fake_bluelink

pytestmark = pytest.mark.asyncio
SENT = datetime(2027, 1, 2, 8, 12, tzinfo=KST)


def _client(status: int, body: Any) -> BluelinkClient:
    def answer(_: httpx.Request) -> httpx.Response:
        if isinstance(body, bytes):
            return httpx.Response(status, content=body)
        return httpx.Response(status, json=body)

    return BluelinkClient(httpx.AsyncClient(transport=httpx.MockTransport(answer)))


async def test_authorize_url_keeps_the_secret_out(monkeypatch: pytest.MonkeyPatch) -> None:
    install_fake_bluelink(monkeypatch, "a@example.com")
    url = authorize_url(state="s t", redirect_uri="https://api.example.com/auth/bluelink/callback")
    assert parse_qs(urlsplit(url).query) == {
        "response_type": ["code"],
        "client_id": ["fake-client"],
        "redirect_uri": ["https://api.example.com/auth/bluelink/callback"],
        "state": ["s t"],
    }
    assert "fake-secret" not in url


PHEV = {"value": 30, "unit": 1, "phevTotalValue": 600, "phevTotalUnit": 1}


@pytest.mark.parametrize(
    ("kind", "body", "expected"),
    [
        ("ev", {"value": 168, "unit": 1, "timestamp": "20270102081200"}, Measured(168, SENT)),
        ("gas", {"value": 100, "unit": 3}, Measured(160.9344, None)),
        ("ev", {"value": 5000, "unit": 2}, Measured(5, None)),
        # 배터리와 기름을 더한 거리는 PHEV에서만 쓴다.
        ("phev", PHEV, Measured(600, None)),
        ("phev", {"value": 30, "unit": 1}, Measured(30, None)),
        ("hybrid", PHEV, Measured(30, None)),
        ("gas", PHEV | {"phevTotalValue": 0}, Measured(30, None)),
        # 0km는 값이다. 차 종류를 모를 때만 믿지 않는다.
        ("ev", {"value": 0, "unit": 1}, Measured(0, None)),
        ("unknown", {"value": 0, "unit": 1}, None),
        ("unknown", {"value": 168, "unit": 1}, Measured(168, None)),
        ("ev", {"value": 168, "unit": 9}, None),
        ("ev", {"value": -1, "unit": 1}, None),
        ("ev", {"value": None, "unit": 1}, None),
        ("ev", {"value": 1, "unit": 1, "timestamp": "20271399000000"}, Measured(1, None)),
    ],
)
async def test_range(kind: CarKind, body: dict[str, Any], expected: Measured | None) -> None:
    found = await _client(200, body).range_km("t", "c", kind)
    if expected is None:
        assert found is None
    else:
        assert found is not None
        assert found.value == pytest.approx(expected.value)
        assert found.at == expected.at


async def test_odometer_uses_the_latest_row() -> None:
    rows = [
        {"value": 10, "unit": 1, "timestamp": "20261231231200"},
        {"value": 20, "unit": 1, "timestamp": "20270101231200"},
        {"value": 99, "unit": 1},
    ]
    found = await _client(200, {"odometers": rows}).odometer_km("t", "c")
    assert found == Measured(20, SENT)
    assert await _client(200, {"odometers": []}).odometer_km("t", "c") is None


@pytest.mark.parametrize(
    ("utc", "kst"),
    [
        ("20270102145959", datetime(2027, 1, 2, 23, 59, 59, tzinfo=KST)),
        # 한국에서는 자정을 넘긴 다음 날이다.
        ("20270102150000", datetime(2027, 1, 3, tzinfo=KST)),
        ("20261231153000", datetime(2027, 1, 1, 0, 30, tzinfo=KST)),
    ],
)
async def test_only_the_odometer_time_is_utc(utc: str, kst: datetime) -> None:
    odometer = await _client(
        200, {"odometers": [{"value": 1, "unit": 1, "timestamp": utc}]}
    ).odometer_km("t", "c")
    assert odometer is not None and odometer.at == kst
    # 같은 전송의 주행 가능 거리는 한국 시각으로 온다.
    local = {"value": 1, "unit": 1, "timestamp": kst.strftime("%Y%m%d%H%M%S")}
    distance = await _client(200, local).range_km("t", "c", "gas")
    assert distance is not None and distance.at == odometer.at


@pytest.mark.parametrize(
    ("body", "state"),
    [
        ({"batteryPlugin": 0, "batteryCharge": False}, "unplugged"),
        ({"batteryPlugin": 2, "batteryCharge": False}, "plugged"),
        ({"batteryPlugin": 1, "batteryCharge": True}, "charging"),
        ({}, None),
    ],
)
async def test_charging(body: dict[str, Any], state: str | None) -> None:
    found = await _client(200, body).charging("t", "c")
    assert (found[0] if found else None) == state


async def test_missing_warning_is_unknown_not_off() -> None:
    assert await _client(200, {"status": True}).warning("t", "c", "brake_oil") is True
    assert await _client(200, {"status": False}).warning("t", "c", "brake_oil") is False
    assert await _client(200, {"msgId": "m"}).warning("t", "c", "brake_oil") is None
    assert await _client(200, {"status": "false"}).warning("t", "c", "brake_oil") is None


@pytest.mark.parametrize(
    ("status", "body", "error"),
    [
        (401, {"errCode": "4010"}, BluelinkLoginError),
        (401, {}, BluelinkLoginError),
        (400, {"errCode": "5005"}, BluelinkConsentError),
        (400, {"errCode": "4045"}, BluelinkNoDataError),
        (400, {"errCode": "4006"}, BluelinkUnsupportedError),
        (405, {"errCode": "4051", "errMsg": "secret"}, BluelinkNotRegisteredError),
        (405, {"errCode": "secret"}, BluelinkError),
        (200, {"errCode": "5001"}, BluelinkError),
        (502, b"<html>", BluelinkError),
        (200, b"[]", BluelinkError),
    ],
)
async def test_errors(status: int, body: Any, error: type[BluelinkError]) -> None:
    with pytest.raises(BluelinkError) as caught:
        await _client(status, body).battery_percent("secret-access", "secret-car")
    assert type(caught.value) is error
    assert "secret" not in str(caught.value)
    assert caught.value.code.isdigit()


async def test_transport_error_hides_the_car_id() -> None:
    def fail(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectTimeout(str(request.url), request=request)

    client = BluelinkClient(httpx.AsyncClient(transport=httpx.MockTransport(fail)))
    with pytest.raises(BluelinkError) as caught:
        await client.range_km("t", "secret-car", "ev")
    assert "secret-car" not in str(caught.value)
    assert caught.value.__cause__ is None


async def test_only_two_codes_mean_an_empty_car_list() -> None:
    assert await _client(200, {"cars": []}).cars("t") == []
    for code in ("4045", "4046"):
        assert await _client(400, {"errCode": code}).cars("t") == []
    for code in ("4006", "4041", "4043", "5032", "5001"):
        with pytest.raises(BluelinkError):
            await _client(400, {"errCode": code}).cars("t")


@pytest.mark.parametrize(
    ("status", "body", "ended"),
    [
        (400, {"errCode": "4011"}, True),
        (403, {"errCode": "4012"}, True),
        (400, {"error": "invalid_grant"}, True),
        # 우리 앱의 인증이 틀린 것일 수 있다. 사용자의 토큰이 끝났다고 보지 않는다.
        (401, {"errCode": "4010"}, False),
        (401, {"error": "invalid_client"}, False),
        (401, {}, False),
    ],
)
async def test_refused_client_is_not_an_ended_token(
    status: int, body: dict[str, Any], ended: bool
) -> None:
    expected = BluelinkLoginError if ended else BluelinkRefusedError
    client = _client(status, body)
    with pytest.raises(expected):
        await client.refresh(refresh_token="r", redirect_uri="u")
    with pytest.raises(expected):
        await client.delete_token(access_token="a", redirect_uri="u")


async def test_one_call_has_one_time_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    async def drip(_: httpx.Request) -> httpx.Response:
        await asyncio.sleep(5)
        return httpx.Response(200, json={})

    monkeypatch.setattr(settings, "pinvi_bluelink_timeout_seconds", 0.01)
    client = BluelinkClient(httpx.AsyncClient(transport=httpx.MockTransport(drip)))
    with pytest.raises(BluelinkError, match="TimeoutError"):
        await client.cars("t")


async def test_repr_hides_secrets(monkeypatch: pytest.MonkeyPatch) -> None:
    from app.clients import bluelink

    fake = install_fake_bluelink(monkeypatch, "a@example.com")
    client = BluelinkClient(bluelink.http_client())
    tokens = await client.exchange(code="c", redirect_uri="https://api.example.com/cb")
    assert fake.forms[-1]["code"] == "c"
    assert "access-1" not in repr(tokens) and "refresh-1" not in repr(tokens)
    cars = await client.cars(tokens.access)
    assert [car.kind for car in cars] == ["ev", "gas"]
    assert "synthetic" not in repr(cars)


async def test_rejected_token_request_means_login_again() -> None:
    for status in (400, 401, 403):
        with pytest.raises(BluelinkRefusedError):
            await _client(status, {"errCode": "4002"}).refresh(refresh_token="r", redirect_uri="u")
    with pytest.raises(BluelinkError) as caught:
        await _client(503, {}).refresh(refresh_token="r", redirect_uri="u")
    assert not isinstance(caught.value, BluelinkLoginError)


@pytest.mark.parametrize(
    "path",
    [
        "/api/v1/car/status/secret-car/dte",
        "/api/v1/car/status/secret-car/ev/battery",
        "/api/v1/car/status/warning/secret-car/lowFuel",
        "/api/v1/car/status/warning/secret%2Dcar/lowFuel",
    ],
)
async def test_car_id_is_redacted_from_logged_urls(path: str) -> None:
    redacted = redact_secrets(f"GET https://data.example.com{path} 200")
    assert "secret" not in redacted and "[REDACTED]" in redacted
    assert redacted.endswith(f"/{path.rsplit('/', 1)[-1]} 200")
    assert redact_secrets(redacted) == redacted


async def test_callback_query_is_redacted() -> None:
    line = redact_secrets("GET /auth/bluelink/callback?code=secret-code&state=secret-state 303")
    assert "secret" not in line


async def test_crypto(monkeypatch: pytest.MonkeyPatch) -> None:
    install_fake_bluelink(monkeypatch, "a@example.com")
    owner = UUID(int=1)
    secret = car_crypto.encrypt_secret("token", user_id=owner, kind="access")
    assert "token" not in secret
    assert car_crypto.decrypt_secret(secret, user_id=owner, kind="access") == "token"
    for user_id, kind in ((UUID(int=2), "access"), (owner, "refresh")):
        with pytest.raises(car_crypto.CarSecretUnreadableError):
            car_crypto.decrypt_secret(secret, user_id=user_id, kind=kind)
    first = car_crypto.car_id_fingerprint("car")
    assert first == car_crypto.car_id_fingerprint("car") and len(first) == 64
    install_fake_bluelink(monkeypatch, "a@example.com")
    assert car_crypto.car_id_fingerprint("car") != first
    with pytest.raises(car_crypto.CarSecretUnreadableError):
        car_crypto.decrypt_secret(secret, user_id=owner, kind="access")
