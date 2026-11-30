"""Google OAuth 안전 매칭 (G-4) 통합 — login / safe-link / no-link / new (SPRINT-2 DoD).

`resolve_google_login` 의 핵심 분기를 실제 DB 에 대해 검증.
"""

from __future__ import annotations

import hashlib
import uuid
from datetime import UTC, datetime
from urllib.parse import parse_qs, urlparse

import pytest
from sqlalchemy import select

from app.core.config import settings
from app.models.oauth_identity import OAuthLoginState, UserOAuthIdentity
from app.models.session import UserSession
from app.models.user import User
from app.models.user_email_verification import UserEmailVerification
from app.services.auth_session import hash_session_token
from app.services.oauth_google import (
    GoogleClaims,
    OAuthAccountLinkRequiredError,
    OAuthClaims,
    OAuthEmailUnverifiedError,
    consume_login_state,
    issue_login_state,
    link_google_to_user,
    resolve_google_login,
    resolve_oauth_login,
)

pytestmark = pytest.mark.asyncio


def _claims(*, sub: str, email: str | None, verified: bool) -> GoogleClaims:
    return GoogleClaims(
        provider_user_id=sub,
        email=email,
        email_verified=verified,
        display_name="구글 사용자",
    )


def _oauth_claims(
    *, sub: str, email: str | None, verified: bool, display_name: str = "소셜 사용자"
) -> OAuthClaims:
    return OAuthClaims(
        provider_user_id=sub,
        email=email,
        email_verified=verified,
        display_name=display_name,
    )


async def test_new_user_created(session_factory) -> None:
    async with session_factory() as db:
        result = await resolve_google_login(
            db, claims=_claims(sub="g-1", email="new@gmail.com", verified=True)
        )
        assert result.created_user is True
        assert result.linked_existing is False
        assert result.user.email == "new@gmail.com"
        assert result.user.email_verified_at is not None
        assert result.user.status == "active"


async def test_existing_identity_logs_in(session_factory) -> None:
    # 1차 로그인 → identity 생성
    async with session_factory() as db:
        first = await resolve_google_login(
            db, claims=_claims(sub="g-2", email="repeat@gmail.com", verified=True)
        )
        first_user_id = first.user.user_id

    # 2차 로그인 → 같은 사용자, 신규 생성 X
    async with session_factory() as db:
        second = await resolve_google_login(
            db, claims=_claims(sub="g-2", email="repeat@gmail.com", verified=True)
        )
        assert second.created_user is False
        assert second.linked_existing is False
        assert second.user.user_id == first_user_id

    async with session_factory() as db:
        identities = list(
            (
                await db.execute(
                    select(UserOAuthIdentity).where(UserOAuthIdentity.provider_user_id == "g-2")
                )
            ).scalars()
        )
        assert len(identities) == 1


async def test_same_verified_email_requires_explicit_link(session_factory) -> None:
    """Google email_verified=true + 같은 이메일 로컬 계정 → 자동 연결 금지."""
    async with session_factory() as db:
        local = User(
            email="local@gmail.com",
            password_hash="x",
            status="active",
            email_verified_at=datetime.now(UTC),
        )
        db.add(local)
        await db.commit()
        await db.refresh(local)
        local_id = local.user_id

    async with session_factory() as db:
        with pytest.raises(OAuthAccountLinkRequiredError):
            await resolve_google_login(
                db, claims=_claims(sub="g-3", email="local@gmail.com", verified=True)
            )

    async with session_factory() as db:
        linked = await db.scalar(
            select(UserOAuthIdentity).where(UserOAuthIdentity.user_id == local_id)
        )
        assert linked is None


async def test_no_link_when_email_unverified(session_factory) -> None:
    """Google email_verified=false → 로그인 거부 + 자동 연결 금지."""
    async with session_factory() as db:
        local = User(
            email="victim@gmail.com",
            password_hash="x",
            status="active",
            email_verified_at=datetime.now(UTC),
        )
        db.add(local)
        await db.commit()
        await db.refresh(local)
        local_id = local.user_id

    async with session_factory() as db:
        with pytest.raises(OAuthEmailUnverifiedError):
            await resolve_google_login(
                db, claims=_claims(sub="g-4", email="victim@gmail.com", verified=False)
            )

    # victim 계정에는 google identity 가 붙지 않았어야 한다
    async with session_factory() as db:
        linked = await db.scalar(
            select(UserOAuthIdentity).where(UserOAuthIdentity.user_id == local_id)
        )
        assert linked is None


async def test_naver_new_user_requires_pinvi_email_verification(session_factory) -> None:
    async with session_factory() as db:
        with pytest.raises(OAuthEmailUnverifiedError):
            await resolve_oauth_login(
                db,
                provider="naver",
                claims=_oauth_claims(
                    sub="naver-1",
                    email="naver-new@example.com",
                    verified=False,
                    display_name="네이버 사용자",
                ),
            )

    async with session_factory() as db:
        user = await db.scalar(select(User).where(User.email == "naver-new@example.com"))
        assert user is not None
        assert user.status == "pending_verification"
        assert user.email_verified_at is None
        identity = await db.scalar(
            select(UserOAuthIdentity).where(
                UserOAuthIdentity.provider == "naver",
                UserOAuthIdentity.provider_user_id == "naver-1",
            )
        )
        assert identity is not None
        assert identity.user_id == user.user_id
        verification = await db.scalar(
            select(UserEmailVerification).where(UserEmailVerification.user_id == user.user_id)
        )
        assert verification is not None
        assert verification.purpose == "signup"


async def test_kakao_new_user_created_when_email_verified(session_factory) -> None:
    async with session_factory() as db:
        result = await resolve_oauth_login(
            db,
            provider="kakao",
            claims=_oauth_claims(
                sub="kakao-1",
                email="kakao-new@example.com",
                verified=True,
                display_name="카카오 사용자",
            ),
        )
        assert result.created_user is True
        assert result.user.email == "kakao-new@example.com"
        assert result.user.status == "active"
        assert result.user.email_verified_at is not None


async def test_kakao_rejects_unverified_email(session_factory) -> None:
    async with session_factory() as db:
        with pytest.raises(OAuthEmailUnverifiedError):
            await resolve_oauth_login(
                db,
                provider="kakao",
                claims=_oauth_claims(
                    sub="kakao-2", email="kakao-unverified@example.com", verified=False
                ),
            )

    async with session_factory() as db:
        user = await db.scalar(select(User).where(User.email == "kakao-unverified@example.com"))
        assert user is None


async def test_link_google_rejects_identity_owned_by_another_user(session_factory) -> None:
    first = User(
        email="google-owner@example.com",
        password_hash="x",
        status="active",
        email_verified_at=datetime.now(UTC),
    )
    second = User(
        email="google-linker@example.com",
        password_hash="x",
        status="active",
        email_verified_at=datetime.now(UTC),
    )
    async with session_factory() as db:
        db.add_all([first, second])
        await db.flush()
        db.add(
            UserOAuthIdentity(
                user_id=first.user_id,
                provider="google",
                provider_user_id="linked-google-sub",
                provider_email=first.email,
                provider_email_verified=True,
                display_name_snapshot="Google User",
                linked_at=datetime.now(UTC),
                last_login_at=datetime.now(UTC),
            )
        )
        await db.commit()
        second_id = second.user_id

    async with session_factory() as db:
        with pytest.raises(OAuthAccountLinkRequiredError):
            await link_google_to_user(
                db,
                user_id=second_id,
                claims=_claims(sub="linked-google-sub", email="owner@gmail.com", verified=True),
            )


async def test_link_google_rejects_different_google_for_same_user(session_factory) -> None:
    user = User(
        email="already-linked@example.com",
        password_hash="x",
        status="active",
        email_verified_at=datetime.now(UTC),
    )
    async with session_factory() as db:
        db.add(user)
        await db.flush()
        db.add(
            UserOAuthIdentity(
                user_id=user.user_id,
                provider="google",
                provider_user_id="first-google-sub",
                provider_email=user.email,
                provider_email_verified=True,
                display_name_snapshot="Google User",
                linked_at=datetime.now(UTC),
                last_login_at=datetime.now(UTC),
            )
        )
        await db.commit()
        user_id = user.user_id

    async with session_factory() as db:
        with pytest.raises(OAuthAccountLinkRequiredError):
            await link_google_to_user(
                db,
                user_id=user_id,
                claims=_claims(sub="second-google-sub", email="second@gmail.com", verified=True),
            )


async def test_link_google_rejects_email_owned_by_another_user(session_factory) -> None:
    current = User(
        email="current@example.com",
        password_hash="x",
        status="active",
        email_verified_at=datetime.now(UTC),
    )
    owner = User(
        email="owner@example.com",
        password_hash="x",
        status="active",
        email_verified_at=datetime.now(UTC),
    )
    async with session_factory() as db:
        db.add_all([current, owner])
        await db.flush()
        current_id = current.user_id
        await db.commit()

    async with session_factory() as db:
        with pytest.raises(OAuthAccountLinkRequiredError):
            await link_google_to_user(
                db,
                user_id=current_id,
                claims=_claims(sub="owner-email-google", email="owner@example.com", verified=True),
            )


async def test_providers_endpoint_exposes_configured_social_providers(client, monkeypatch) -> None:
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_id", "google-client")
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_secret", "google-secret")
    monkeypatch.setattr(settings, "pinvi_naver_oauth_client_id", "naver-client")
    monkeypatch.setattr(settings, "pinvi_naver_oauth_client_secret", "naver-secret")
    monkeypatch.setattr(settings, "pinvi_kakao_oauth_rest_api_key", "kakao-rest-key")
    monkeypatch.setattr(settings, "pinvi_kakao_oauth_client_secret", "")
    monkeypatch.setattr(settings, "pinvi_naver_oauth_enabled", True)
    monkeypatch.setattr(settings, "pinvi_kakao_oauth_enabled", True)

    resp = await client.get("/auth/oauth/providers")

    assert resp.status_code == 200
    providers = resp.json()["data"]["providers"]
    assert providers == [
        {"provider": "google", "enabled": True},
        {"provider": "naver", "enabled": True},
        {"provider": "kakao", "enabled": True},
    ]


async def test_naver_kakao_stay_disabled_by_default_even_with_keys(client, monkeypatch) -> None:
    """네이버·카카오 로그인은 지금 쓰지 않는다(소유자 결정 2026-11-30).

    키만으로는 열리지 않는다 — 특히 카카오 로그인 키는 Kakao Local 검색이 함께 쓰므로, 검색용으로 키를
    넣어도 로그인이 조용히 열리면 안 된다. 켜는 경로(명시 플래그)는 지우지 않고 남겨 둔다.
    """
    assert type(settings).model_fields["pinvi_naver_oauth_enabled"].default is False
    assert type(settings).model_fields["pinvi_kakao_oauth_enabled"].default is False
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_id", "google-client")
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_secret", "google-secret")
    monkeypatch.setattr(settings, "pinvi_naver_oauth_client_id", "naver-client")
    monkeypatch.setattr(settings, "pinvi_naver_oauth_client_secret", "naver-secret")
    monkeypatch.setattr(settings, "pinvi_kakao_oauth_rest_api_key", "kakao-rest-key")
    monkeypatch.setattr(settings, "pinvi_naver_oauth_enabled", False)
    monkeypatch.setattr(settings, "pinvi_kakao_oauth_enabled", False)

    resp = await client.get("/auth/oauth/providers")

    assert resp.status_code == 200
    assert resp.json()["data"]["providers"] == [
        {"provider": "google", "enabled": True},
        {"provider": "naver", "enabled": False},
        {"provider": "kakao", "enabled": False},
    ]
    for provider in ("naver", "kakao"):
        start = await client.post(
            f"/auth/oauth/{provider}/start", json={"return_to": "/trips", "mode": "login"}
        )
        assert start.status_code != 200, provider


async def test_providers_endpoint_disables_google_without_secret(client, monkeypatch) -> None:
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_id", "google-client")
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_secret", "")

    resp = await client.get("/auth/oauth/providers")

    assert resp.status_code == 200
    providers = resp.json()["data"]["providers"]
    assert providers == [
        {"provider": "google", "enabled": False},
        {"provider": "naver", "enabled": False},
        {"provider": "kakao", "enabled": False},
    ]


async def test_me_returns_linked_oauth_identities(
    client,
    session_factory,
    verified_user,
    auth_cookies,
) -> None:
    user_id, email = verified_user
    linked_at = datetime.now(UTC)
    async with session_factory() as db:
        db.add(
            UserOAuthIdentity(
                user_id=uuid.UUID(user_id),
                provider="google",
                provider_user_id="me-linked-google",
                provider_email=email,
                provider_email_verified=True,
                display_name_snapshot="Google User",
                linked_at=linked_at,
                last_login_at=linked_at,
            )
        )
        await db.commit()

    resp = await client.get("/auth/me", cookies=auth_cookies(user_id))

    assert resp.status_code == 200
    data = resp.json()["data"]
    assert data["email"] == email
    assert data["has_password"] is False
    assert data["oauth_identities"] == [
        {
            "provider": "google",
            "provider_email": email,
            "provider_email_verified": True,
            "display_name": "Google User",
            "linked_at": linked_at.isoformat().replace("+00:00", "Z"),
            "last_login_at": linked_at.isoformat().replace("+00:00", "Z"),
        }
    ]


async def test_google_start_returns_enveloped_authorize_url(client, monkeypatch) -> None:
    monkeypatch.setattr(
        settings,
        "pinvi_google_oauth_client_id",
        "test-client.apps.googleusercontent.com",
    )
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_secret", "test-secret")

    resp = await client.post(
        "/auth/oauth/google/start",
        json={"return_to": "/trips", "mode": "login"},
    )

    assert resp.status_code == 200
    authorize_url = resp.json()["data"]["authorize_url"]
    parsed = urlparse(authorize_url)
    params = parse_qs(parsed.query)
    assert parsed.netloc == "accounts.google.com"
    assert params["client_id"] == ["test-client.apps.googleusercontent.com"]
    assert params["redirect_uri"] == ["http://localhost:12801/auth/oauth/google/callback"]
    assert params["response_type"] == ["code"]
    assert params["state"][0]
    assert params["code_challenge"][0]
    assert params["code_challenge_method"] == ["S256"]


@pytest.mark.parametrize(
    ("provider", "client_attr", "secret_attr", "client_value", "expected_netloc"),
    [
        (
            "naver",
            "pinvi_naver_oauth_client_id",
            "pinvi_naver_oauth_client_secret",
            "naver-client",
            "nid.naver.com",
        ),
        (
            "kakao",
            "pinvi_kakao_oauth_rest_api_key",
            "pinvi_kakao_oauth_client_secret",
            "kakao-rest-key",
            "kauth.kakao.com",
        ),
    ],
)
async def test_social_start_returns_provider_authorize_url(
    client,
    monkeypatch,
    provider: str,
    client_attr: str,
    secret_attr: str,
    client_value: str,
    expected_netloc: str,
) -> None:
    monkeypatch.setattr(settings, client_attr, client_value)
    monkeypatch.setattr(settings, secret_attr, "test-secret")
    monkeypatch.setattr(settings, f"pinvi_{provider}_oauth_enabled", True)

    resp = await client.post(
        f"/auth/oauth/{provider}/start",
        json={"return_to": "/trips", "mode": "login"},
    )

    assert resp.status_code == 200
    authorize_url = resp.json()["data"]["authorize_url"]
    parsed = urlparse(authorize_url)
    params = parse_qs(parsed.query)
    assert parsed.netloc == expected_netloc
    assert params["client_id"] == [client_value]
    assert params["redirect_uri"] == [f"http://localhost:12801/auth/oauth/{provider}/callback"]
    assert params["response_type"] == ["code"]
    assert params["state"][0]
    assert "code_challenge" not in params


async def test_google_start_rejects_link_mode_without_authenticated_link_endpoint(client) -> None:
    resp = await client.post(
        "/auth/oauth/google/start",
        json={"return_to": "/profile", "mode": "link"},
    )

    assert resp.status_code == 400
    assert resp.json()["error"]["code"] == "OAUTH_LINK_REQUIRES_AUTH"


async def test_google_link_stores_user_bound_link_state(
    client,
    session_factory,
    verified_user,
    auth_cookies,
    monkeypatch,
) -> None:
    user_id, _email = verified_user
    monkeypatch.setattr(
        settings,
        "pinvi_google_oauth_client_id",
        "test-client.apps.googleusercontent.com",
    )
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_secret", "test-secret")

    resp = await client.post(
        "/auth/oauth/google/link",
        json={"return_to": "/profile"},
        cookies=auth_cookies(user_id),
    )

    assert resp.status_code == 200
    authorize_url = resp.json()["data"]["authorize_url"]
    state = parse_qs(urlparse(authorize_url).query)["state"][0]
    state_hash = hashlib.sha256(state.encode("utf-8")).hexdigest()

    async with session_factory() as db:
        row = await db.scalar(
            select(OAuthLoginState).where(OAuthLoginState.state_hash == state_hash)
        )
        assert row is not None
        assert row.mode == "link"
        assert row.return_to_path == "/profile"
        assert row.user_id == uuid.UUID(user_id)


async def test_login_state_replays_pkce_code_verifier(session_factory) -> None:
    async with session_factory() as db:
        state, _nonce, code_verifier = await issue_login_state(
            db,
            mode="login",
            return_to="/trips",
        )
        consumed = await consume_login_state(db, state=state)

    assert consumed.code_verifier == code_verifier
    assert consumed.mode == "login"
    assert consumed.return_to_path == "/trips"


async def test_unlink_google_requires_password(
    client,
    session_factory,
    verified_user,
    auth_cookies,
) -> None:
    user_id, email = verified_user
    async with session_factory() as db:
        db.add(
            UserOAuthIdentity(
                user_id=uuid.UUID(user_id),
                provider="google",
                provider_user_id="unlink-blocked-google",
                provider_email=email,
                provider_email_verified=True,
                display_name_snapshot="Google User",
                linked_at=datetime.now(UTC),
                last_login_at=datetime.now(UTC),
            )
        )
        await db.commit()

    resp = await client.delete("/auth/oauth/google", cookies=auth_cookies(user_id))

    assert resp.status_code == 409
    assert resp.json()["error"]["code"] == "OAUTH_UNLINK_PASSWORD_REQUIRED"
    async with session_factory() as db:
        identity = await db.scalar(
            select(UserOAuthIdentity).where(
                UserOAuthIdentity.provider_user_id == "unlink-blocked-google"
            )
        )
        assert identity is not None


async def test_unlink_google_deletes_identity_when_password_exists(
    client,
    session_factory,
    auth_cookies,
) -> None:
    user = User(
        email="unlink-google@example.com",
        password_hash="hash",
        nickname="unlink",
        status="active",
        email_verified_at=datetime.now(UTC),
    )
    async with session_factory() as db:
        db.add(user)
        await db.flush()
        db.add(
            UserOAuthIdentity(
                user_id=user.user_id,
                provider="google",
                provider_user_id="unlink-ok-google",
                provider_email=user.email,
                provider_email_verified=True,
                display_name_snapshot="Google User",
                linked_at=datetime.now(UTC),
                last_login_at=datetime.now(UTC),
            )
        )
        await db.commit()
        user_id = str(user.user_id)

    resp = await client.delete("/auth/oauth/google", cookies=auth_cookies(user_id))

    assert resp.status_code == 204
    async with session_factory() as db:
        identity = await db.scalar(
            select(UserOAuthIdentity).where(
                UserOAuthIdentity.provider_user_id == "unlink-ok-google"
            )
        )
        assert identity is None


async def test_link_callback_conflict_redirects_to_profile(
    client,
    session_factory,
    verified_user,
    monkeypatch,
) -> None:
    user_id, _email = verified_user

    owner = User(
        email="callback-owner@example.com",
        password_hash="hash",
        nickname="owner",
        status="active",
        email_verified_at=datetime.now(UTC),
    )
    async with session_factory() as db:
        db.add(owner)
        await db.flush()
        db.add(
            UserOAuthIdentity(
                user_id=owner.user_id,
                provider="google",
                provider_user_id="callback-conflict-google",
                provider_email=owner.email,
                provider_email_verified=True,
                display_name_snapshot="Google User",
                linked_at=datetime.now(UTC),
                last_login_at=datetime.now(UTC),
            )
        )
        state, _nonce, _code_verifier = await issue_login_state(
            db,
            mode="link",
            return_to="/profile",
            user_id=uuid.UUID(user_id),
        )
        await db.commit()

    async def fake_exchange_code_for_claims(**_kwargs) -> GoogleClaims:
        return _claims(
            sub="callback-conflict-google",
            email="callback-owner@example.com",
            verified=True,
        )

    monkeypatch.setattr(
        "app.api.v1.oauth.exchange_code_for_claims",
        fake_exchange_code_for_claims,
    )

    resp = await client.get(
        f"/auth/oauth/google/callback?code=test-code&state={state}",
        follow_redirects=False,
    )

    assert resp.status_code == 303
    location = resp.headers["location"]
    parsed = urlparse(location)
    params = parse_qs(parsed.query)
    assert f"{parsed.scheme}://{parsed.netloc}{parsed.path}" == "http://localhost:12805/profile"
    assert params["error"] == ["OAUTH_ACCOUNT_LINK_REQUIRED"]


async def test_login_callback_persists_refresh_session(
    client,
    session_factory,
    monkeypatch,
) -> None:
    async with session_factory() as db:
        state, _nonce, _code_verifier = await issue_login_state(
            db,
            mode="login",
            return_to="/trips",
        )
        await db.commit()

    async def fake_exchange_code_for_claims(**_kwargs) -> GoogleClaims:
        return _claims(sub="callback-login-google", email="callback-login@gmail.com", verified=True)

    monkeypatch.setattr(
        "app.api.v1.oauth.exchange_code_for_claims",
        fake_exchange_code_for_claims,
    )

    resp = await client.get(
        f"/auth/oauth/google/callback?code=test-code&state={state}",
        follow_redirects=False,
    )

    assert resp.status_code == 303
    assert resp.headers["location"] == "http://localhost:12805/trips"
    refresh_token = resp.cookies.get("pinvi_refresh")
    assert refresh_token is not None

    async with session_factory() as db:
        identity = await db.scalar(
            select(UserOAuthIdentity).where(
                UserOAuthIdentity.provider_user_id == "callback-login-google"
            )
        )
        assert identity is not None
        session = await db.scalar(
            select(UserSession).where(UserSession.user_id == identity.user_id)
        )
        assert session is not None
        assert session.session_token_hash == hash_session_token(refresh_token)
        assert session.revoked_at is None


async def test_callback_invalid_state_redirects_to_login(client) -> None:
    resp = await client.get(
        "/auth/oauth/google/callback?code=test-code&state=invalid-state",
        follow_redirects=False,
    )

    assert resp.status_code == 303
    location = resp.headers["location"]
    parsed = urlparse(location)
    params = parse_qs(parsed.query)
    assert f"{parsed.scheme}://{parsed.netloc}{parsed.path}" == "http://localhost:12805/login"
    assert params["error"] == ["OAUTH_STATE_INVALID"]


async def test_callback_provider_denied_redirects_to_login(client) -> None:
    resp = await client.get(
        "/auth/oauth/google/callback?error=access_denied&error_description=cancelled",
        follow_redirects=False,
    )

    assert resp.status_code == 303
    location = resp.headers["location"]
    parsed = urlparse(location)
    params = parse_qs(parsed.query)
    assert f"{parsed.scheme}://{parsed.netloc}{parsed.path}" == "http://localhost:12805/login"
    assert params["error"] == ["OAUTH_PROVIDER_DENIED"]
