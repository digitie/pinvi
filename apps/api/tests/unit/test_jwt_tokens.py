"""JWT 라이브러리와 무관하게 만든 토큰으로 접속·MCP 토큰 검증을 확인한다."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock

import pytest

from app.core.config import settings
from app.core.security import (
    InvalidTokenError,
    create_access_token,
    decode_access_token,
    hash_password,
)
from app.services.mcp_tokens import McpTokenError, authenticate_mcp_token, create_mcp_jwt

USER = uuid.UUID("33333333-3333-4333-8333-333333333333")
TOKEN = uuid.UUID("44444444-4444-4444-8444-444444444444")


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _token(claims: dict[str, Any], secret: str, *, alg: str = "HS256") -> str:
    """이전 라이브러리와 같은 형식의 토큰을 직접 서명한다."""
    parts = [{"alg": alg, "typ": "JWT"}, claims]
    body = ".".join(_b64(json.dumps(part, separators=(",", ":")).encode()) for part in parts)
    if alg == "none":
        return body + "."
    digest = {"HS256": hashlib.sha256, "HS512": hashlib.sha512}.get(alg, hashlib.sha256)
    return f"{body}.{_b64(hmac.new(secret.encode(), body.encode(), digest).digest())}"


def _access(**changes: Any) -> dict[str, Any]:
    now = int(time.time())
    claims = {"sub": str(USER), "exp": now + 600, "iat": now, "typ": "access", **changes}
    return {key: value for key, value in claims.items() if value is not None}


def _mcp(**changes: Any) -> dict[str, Any]:
    return _access(jti=str(TOKEN), scope="mcp:read", **{"typ": "mcp", **changes})


async def _authenticate(raw: str) -> Any:
    row = SimpleNamespace(revoked_at=None, expires_at=None, token_hash=hash_password(raw))
    db = AsyncMock()
    db.scalar.side_effect = [row, SimpleNamespace(user_id=USER)]
    return await authenticate_mcp_token(db, raw_token=raw)


def test_existing_access_token_stays_valid() -> None:
    claims = _access()
    assert decode_access_token(_token(claims, settings.pinvi_jwt_secret_key)) == claims


@pytest.mark.parametrize("lifetime", [None, 600])
async def test_existing_mcp_token_stays_valid(lifetime: int | None) -> None:
    # 수집할 때 정하면 앞 시험이 오래 걸릴 때 먼저 만료된다.
    expires = None if lifetime is None else int(time.time()) + lifetime
    raw = "mcp_" + _token(_mcp(exp=expires), settings.pinvi_mcp_jwt_secret)
    principal = await _authenticate(raw)
    assert (principal.user_id, principal.token_id) == (USER, TOKEN)
    assert principal.scopes == ("mcp:read",)


def test_new_tokens_keep_wire_format() -> None:
    expires = datetime.now(UTC) + timedelta(days=1)
    raw = create_mcp_jwt(user_id=USER, token_id=TOKEN, scopes=["mcp:read"], expires_at=expires)
    for token in (create_access_token(subject=str(USER)), raw.removeprefix("mcp_")):
        header, claims = (
            json.loads(base64.urlsafe_b64decode(part + "=" * (-len(part) % 4)))
            for part in token.split(".")[:2]
        )
        assert header == {"alg": "HS256", "typ": "JWT"}
        assert claims["sub"] == str(USER)
        assert type(claims["exp"]) is int and type(claims["iat"]) is int


def test_issuer_claim_is_carried_without_check() -> None:
    """접속 토큰은 발급자를 쓰지 않는다. 있으면 그대로 돌려주고 거절하지 않는다."""
    claims = _access(iss="any-issuer")
    assert decode_access_token(_token(claims, settings.pinvi_jwt_secret_key)) == claims


def test_clock_difference_does_not_reject_new_token() -> None:
    claims = _access(iat=int(time.time()) + 30)
    assert decode_access_token(_token(claims, settings.pinvi_jwt_secret_key)) == claims


async def test_clock_difference_does_not_reject_new_mcp_token() -> None:
    raw = "mcp_" + _token(_mcp(iat=int(time.time()) + 30), settings.pinvi_mcp_jwt_secret)
    assert (await _authenticate(raw)).token_id == TOKEN


@pytest.mark.parametrize("kind", [None, "mcp", "refresh"])
def test_access_token_requires_access_type(kind: str | None) -> None:
    with pytest.raises(InvalidTokenError):
        decode_access_token(_token(_access(typ=kind), settings.pinvi_jwt_secret_key))


@pytest.mark.parametrize("kind", [None, "access"])
async def test_mcp_token_requires_mcp_type(kind: str | None) -> None:
    """식별자와 scope를 모두 갖춰도 종류가 다르면 받지 않는다."""
    with pytest.raises(McpTokenError, match="typ"):
        await _authenticate("mcp_" + _token(_mcp(typ=kind), settings.pinvi_mcp_jwt_secret))


def _rejected(claims: dict[str, Any], secret: str) -> dict[str, str]:
    valid = _token(claims, secret)
    header, _, signature = valid.split(".")
    changed = _b64(json.dumps({**claims, "sub": str(TOKEN)}).encode())
    return {
        "expired": _token({**claims, "exp": int(time.time()) - 5}, secret),
        "none": _token(claims, secret, alg="none"),
        "other-hmac": _token(claims, secret, alg="HS512"),
        "asymmetric-header": _token(claims, secret, alg="RS256"),
        "other-secret": _token(claims, secret + "-other"),
        "changed-payload": f"{header}.{changed}.{signature}",
        "no-signature": f"{header}.{valid.split('.')[1]}.",
        "malformed": "not-a-token",
        "non-string-subject": _token({**claims, "sub": 7}, secret),
        "not-yet-valid": _token({**claims, "nbf": int(time.time()) + 600}, secret),
        "other-audience": _token({**claims, "aud": "other-service"}, secret),
    }


CASES = tuple(_rejected(_access(), settings.pinvi_jwt_secret_key))


@pytest.mark.parametrize("case", CASES)
def test_access_token_rejects(case: str) -> None:
    with pytest.raises(InvalidTokenError):
        decode_access_token(_rejected(_access(), settings.pinvi_jwt_secret_key)[case])


@pytest.mark.parametrize("case", CASES)
async def test_mcp_token_rejects(case: str) -> None:
    raw = "mcp_" + _rejected(_mcp(), settings.pinvi_mcp_jwt_secret)[case]
    with pytest.raises(McpTokenError):
        await _authenticate(raw)


async def test_access_and_mcp_tokens_are_not_interchangeable(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "pinvi_jwt_secret_key", "a" * 40)
    monkeypatch.setattr(settings, "pinvi_mcp_jwt_secret", "b" * 40)
    with pytest.raises(InvalidTokenError):
        decode_access_token(_token(_mcp(), "b" * 40))
    with pytest.raises(McpTokenError):
        await _authenticate("mcp_" + _token(_access(), "a" * 40))
    with pytest.raises(McpTokenError):
        await _authenticate("mcp_" + _token(_access(), "b" * 40))
