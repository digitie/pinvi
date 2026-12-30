"""PinVi의 기존 Google 로그인 요청과 공용 코드 교환 계약."""

import base64
import hashlib
import hmac
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest

from app.core.config import settings
from app.services import oauth_google as oauth


def test_pending_login_keeps_legacy_pkce(monkeypatch: pytest.MonkeyPatch) -> None:
    key = "x" * 40
    monkeypatch.setattr(settings, "pinvi_jwt_secret_key", key)
    digest = hmac.digest(key.encode(), b"pinvi-oauth-pkce:pending", "sha256")
    verifier = oauth._derive_code_verifier("pending")
    assert verifier == base64.urlsafe_b64encode(digest).decode().rstrip("=")
    url = oauth.build_authorize_url(state="pending", nonce="nonce", code_verifier=verifier)
    params = parse_qs(urlsplit(url).query)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
    assert params["code_challenge"] == [challenge.decode().rstrip("=")]
    assert params["code_challenge_method"] == ["S256"]
    assert params["scope"] == ["openid email profile"]
    assert params["nonce"] == ["nonce"]


@pytest.mark.parametrize("verified", [True, False, "false"])
async def test_google_exchange_uses_pinvi_callback_and_verified_identity(
    verified: bool | str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "pinvi_oauth_callback_base_url", "https://pinvi.example.com")

    def respond(request: httpx.Request) -> httpx.Response:
        if request.method == "POST":
            form = parse_qs(request.content.decode())
            assert form["redirect_uri"] == ["https://pinvi.example.com/auth/oauth/google/callback"]
            assert form["code_verifier"] == ["proof"]
            return httpx.Response(200, json={"access_token": "synthetic"})
        return httpx.Response(
            200,
            json={
                "sub": "subject",
                "email": "user@example.com",
                "email_verified": verified,
                "name": "사용자",
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
        exchange = oauth.exchange_code_for_claims(code="code", code_verifier="proof", client=client)
        if verified is True:
            claims = await exchange
            assert claims == oauth.GoogleClaims("subject", "user@example.com", True, "사용자")
        else:
            with pytest.raises(oauth.OAuthEmailUnverifiedError):
                await exchange


async def test_google_provider_error_hides_response() -> None:
    async with httpx.AsyncClient(
        transport=httpx.MockTransport(lambda _: httpx.Response(400, text="private-response"))
    ) as client:
        with pytest.raises(oauth.OAuthProviderError) as error:
            await oauth.exchange_code_for_claims(code="code", code_verifier="proof", client=client)
    assert "private-response" not in str(error.value)
