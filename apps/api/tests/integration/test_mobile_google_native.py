"""Android Google 로그인에만 유효한 일회용 nonce와 PinVi 세션."""

import asyncio
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock

import pytest
from kortravelcommon.service_login.google import Identity
from sqlalchemy import select, update

from app.core.config import settings
from app.middleware.rate_limit import _policy_for_request
from app.models.oauth_identity import OAuthLoginState
from app.models.session import UserSession
from app.models.user import User
from app.services import oauth_google

START = "/mobile/auth/oauth/google/native/start"
EXCHANGE = "/mobile/auth/oauth/google/native/exchange"
CLIENT = "android-test.apps.googleusercontent.com"
EMAIL = "mobile@example.com"


@pytest.fixture
def verify(monkeypatch):
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_id", CLIENT)
    callback = AsyncMock(return_value=Identity("subject", EMAIL))
    monkeypatch.setattr(oauth_google, "verify_google_id_token", callback)
    return callback


async def start(client, remember=False):
    response = await client.post(START, json={"remember_me": remember})
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    data = response.json()["data"]
    assert set(data) == {"client_id", "nonce"}
    assert data["client_id"] == CLIENT and len(data["nonce"]) == 43
    return {"nonce": data["nonce"], "id_token": "synthetic"}


async def test_native_single_use_and_existing_account(client, session_factory, verify):
    body = await start(client, True)
    async with session_factory() as db:
        row = (await db.scalars(select(OAuthLoginState))).one()
        assert body["nonce"] not in (row.nonce_hash, row.state_hash)
        with pytest.raises(oauth_google.OAuthStateInvalidError):
            await oauth_google.consume_login_state(db, state=body["nonce"])

    results = await asyncio.gather(*(client.post(EXCHANGE, json=body) for _ in range(2)))
    assert sorted(r.status_code for r in results) == [200, 400]
    verify.assert_awaited_with("synthetic", client_id=CLIENT, nonce=body["nonce"])
    success = next(r for r in results if r.status_code == 200)
    assert success.headers["cache-control"] == "no-store"
    assert not success.cookies
    first = success.json()["data"]
    assert first["access_token"] and first["refresh_token"]
    async with session_factory() as db:
        assert (await db.scalars(select(UserSession.remember_me))).one() is True
    second = await start(client)
    assert second["nonce"] != body["nonce"]
    again = await client.post(EXCHANGE, json=second)
    assert again.json()["data"]["user"]["user_id"] == first["user"]["user_id"]
    async with session_factory() as db:
        assert sorted(await db.scalars(select(UserSession.remember_me))) == [False, True]


async def test_native_invalid_or_unavailable_does_not_consume(client, verify):
    body = await start(client)
    for exception, status in [(ValueError, 400), (RuntimeError, 503)]:
        verify.side_effect = exception("private-reason")
        response = await client.post(EXCHANGE, json=body)
        assert response.status_code == status
        assert "private-reason" not in response.text
        assert body["id_token"] not in response.text
    verify.side_effect = None
    assert (await client.post(EXCHANGE, json=body)).status_code == 200


async def test_native_rejects_wrong_client_expired_and_unissued(
    client, session_factory, verify, monkeypatch
):
    body = await start(client)
    forged = dict(body, nonce="x" * 43)
    assert (await client.post(EXCHANGE, json=forged)).status_code == 400
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_id", "other")
    assert (await client.post(EXCHANGE, json=body)).status_code == 400
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_id", CLIENT)
    async with session_factory() as db:
        await db.execute(
            update(OAuthLoginState).values(expires_at=datetime.now(UTC) - timedelta(seconds=5))
        )
        await db.commit()
    assert (await client.post(EXCHANGE, json=body)).status_code == 400


async def test_native_no_automatic_email_link(client, session_factory, verify):
    async with session_factory() as db:
        db.add(
            User(email=EMAIL, nickname="기존", status="active", email_verified_at=datetime.now(UTC))
        )
        await db.commit()
    body = await start(client)
    response = await client.post(EXCHANGE, json=body)
    assert response.status_code == 400
    assert "OAUTH_ACCOUNT_LINK_REQUIRED" in response.text
    assert "OAUTH_STATE_INVALID" in (await client.post(EXCHANGE, json=body)).text
    async with session_factory() as db:
        assert await db.scalar(select(UserSession)) is None


async def test_native_input_and_configuration(client, verify, monkeypatch):
    assert _policy_for_request(START).name == _policy_for_request(EXCHANGE).name == "oauth"
    body = await start(client)
    invalid = await client.post(EXCHANGE, json={**body, "remember_me": True})
    assert invalid.status_code == 422
    assert body["id_token"] not in invalid.text
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_id", "")
    assert (await client.post(START, json={})).status_code == 503
    assert (await client.post(EXCHANGE, json=body)).status_code == 503
    verify.assert_not_awaited()


async def test_native_signed_token_bound_to_issued_nonce(client, monkeypatch):
    """외부 키 조회만 대체하고 Common 검증과 실제 DB 소비를 함께 실행한다."""
    import httpx
    import jwt
    from cryptography.hazmat.primitives.asymmetric import rsa
    from kortravelcommon.service_login import native

    monkeypatch.setattr(settings, "pinvi_google_oauth_client_id", CLIENT)
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    public = jwt.algorithms.RSAAlgorithm.to_jwk(key.public_key(), as_dict=True)

    async def local_keys(self, request):
        assert str(request.url) == "https://www.googleapis.com/oauth2/v3/certs"
        return httpx.Response(
            200, json={"keys": [dict(public, kid="test", alg="RS256", use="sig")]}
        )

    monkeypatch.setattr(native, "_cache", (0, 0, {}))
    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", local_keys)
    body = await start(client)
    now = datetime.now(UTC)
    body["id_token"] = jwt.encode(
        {
            "iss": "https://accounts.google.com",
            "aud": CLIENT,
            "sub": "native-test",
            "email": EMAIL,
            "email_verified": True,
            "nonce": body["nonce"],
            "iat": now,
            "exp": now + timedelta(minutes=2),
        },
        key,
        algorithm="RS256",
        headers={"kid": "test"},
    )
    other = await start(client)
    swapped = dict(body, nonce=other["nonce"])
    assert (await client.post(EXCHANGE, json=swapped)).status_code == 400
    assert (await client.post(EXCHANGE, json=body)).status_code == 200
    assert (await client.post(EXCHANGE, json=body)).status_code == 400
