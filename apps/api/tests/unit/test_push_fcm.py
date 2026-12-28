import json

import httpx
import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr

from app.clients import fcm
from app.core.config import settings
from app.services.push_crypto import decrypt_token, encrypt_token, token_fingerprint


def test_tokens_are_opaque(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        settings, "pinvi_push_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    first = encrypt_token("sample-device")
    assert first != encrypt_token("sample-device")
    assert decrypt_token(first) == "sample-device"
    assert token_fingerprint("sample-device") != token_fingerprint("another-device")


def test_unregistered_requires_explicit_fcm_detail() -> None:
    assert fcm.outcome(httpx.Response(404)).status == "rejected"
    response = httpx.Response(
        404,
        json={
            "error": {
                "details": [
                    {
                        "@type": "type.googleapis.com/google.firebase.fcm.v1.FcmError",
                        "errorCode": "UNREGISTERED",
                    }
                ]
            }
        },
    )
    assert fcm.outcome(response).status == "unregistered"
    assert fcm.outcome(httpx.Response(429)).retry_after == 60
    assert fcm.outcome(httpx.Response(503, headers={"Retry-After": "150"})).retry_after == 150


@pytest.mark.asyncio
async def test_direct_send_renews_once_and_preserves_utf8(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = []

    def handle(request: httpx.Request) -> httpx.Response:
        calls.append(request.url.host)
        if str(request.url) == fcm.OAUTH:
            return httpx.Response(200, json={"access_token": "fake", "expires_in": 3600})
        assert request.url.host == "fcm.googleapis.com"
        assert json.loads(request.content)["message"]["notification"]["title"] == "🌧️ 오후 비"
        return httpx.Response(
            401 if len(calls) == 2 else 200, json={"name": "projects/test/messages/123"}
        )

    monkeypatch.setattr(fcm, "_assertion", lambda: "fake")
    async with httpx.AsyncClient(transport=httpx.MockTransport(handle)) as http:
        client = fcm.FCMClient(http)
        assert (await client.send({"notification": {"title": "🌧️ 오후 비"}})).status == "accepted"
        assert (await client.send({"data": {"text": "눈" * 1400}})).status == "oversize"
    assert len(calls) == 4
