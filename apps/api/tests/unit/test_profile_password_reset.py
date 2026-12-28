"""프로필과 공개 재설정의 인증 경계를 메모리 안에서만 검증한다."""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import httpx
import pytest
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1 import auth
from app.core.deps import get_current_user_id, get_db
from app.services import user_registration

PROFILE = "/auth/me/password/reset"
PUBLIC = "/auth/password/reset"
BODY = {"token": "x" * 43, "new_password": "테스트용 비밀번호"}
EMAIL = "profile@example.com"


@pytest.fixture
async def flow(monkeypatch: pytest.MonkeyPatch) -> AsyncIterator[SimpleNamespace]:
    app = FastAPI()
    app.include_router(auth.router)
    db = Mock(spec=AsyncSession)
    app.dependency_overrides[get_db] = lambda: db
    issue = AsyncMock()
    revoke = AsyncMock()
    hash_password = Mock(return_value="changed")
    enqueue = AsyncMock()
    monkeypatch.setattr(auth, "_issue_session_and_set_cookies", issue)
    monkeypatch.setattr(user_registration, "revoke_active_user_sessions", revoke)
    monkeypatch.setattr(user_registration, "hash_password", hash_password)
    monkeypatch.setattr(user_registration, "enqueue_password_reset_email", enqueue)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        yield SimpleNamespace(
            app=app,
            client=client,
            db=db,
            issue=issue,
            revoke=revoke,
            hash_password=hash_password,
            enqueue=enqueue,
        )


def sign_in(flow: SimpleNamespace) -> uuid.UUID:
    user_id = uuid.uuid4()
    flow.app.dependency_overrides[get_current_user_id] = lambda: str(user_id)
    return user_id


def verification(owner: uuid.UUID) -> SimpleNamespace:
    return SimpleNamespace(
        user_id=owner, used_at=None, expires_at=datetime.now(UTC) + timedelta(minutes=5)
    )


def assert_unchanged(flow: SimpleNamespace) -> None:
    flow.hash_password.assert_not_called()
    flow.db.commit.assert_not_awaited()
    flow.db.execute.assert_not_awaited()
    flow.db.add.assert_not_called()
    flow.issue.assert_not_awaited()
    flow.revoke.assert_not_awaited()
    flow.enqueue.assert_not_awaited()


async def test_profile_requires_authentication(flow: SimpleNamespace) -> None:
    for path, body in (
        (PROFILE, {**BODY, "expected_user_id": str(uuid.uuid4())}),
        (PROFILE + "-request", {"email": EMAIL}),
    ):
        response = await flow.client.post(path, json=body)
        assert response.status_code == 401
    flow.db.scalar.assert_not_awaited()
    assert_unchanged(flow)


async def test_stale_profile_stops_before_lookup(flow: SimpleNamespace) -> None:
    sign_in(flow)
    response = await flow.client.post(PROFILE, json={**BODY, "expected_user_id": str(uuid.uuid4())})
    assert response.status_code == 409
    flow.db.scalar.assert_not_awaited()
    assert_unchanged(flow)


async def test_other_accounts_link_is_invalid_and_stays_unused(flow: SimpleNamespace) -> None:
    current = sign_in(flow)
    other = verification(uuid.uuid4())
    flow.db.scalar.side_effect = [other, None]
    body = {**BODY, "expected_user_id": str(current)}
    mismatch = await flow.client.post(PROFILE, json=body)
    invalid = await flow.client.post(PROFILE, json=body)
    assert mismatch.status_code == invalid.status_code == 422
    assert mismatch.json() == invalid.json()
    assert "set-cookie" not in mismatch.headers
    assert other.used_at is None
    assert flow.db.scalar.await_count == 2
    assert current in flow.db.scalar.await_args.args[0].compile().params.values()
    assert_unchanged(flow)


async def test_profile_request_scopes_email_to_session(flow: SimpleNamespace) -> None:
    current = sign_in(flow)
    flow.db.scalar.return_value = None
    response = await flow.client.post(PROFILE + "-request", json={"email": EMAIL})
    assert response.status_code == 422
    query = flow.db.scalar.await_args.args[0]
    assert {current, EMAIL} <= set(query.compile().params.values())
    assert_unchanged(flow)


@pytest.mark.parametrize("profile", [True, False])
async def test_matching_profile_and_public_reset(
    flow: SimpleNamespace, profile: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    owner = sign_in(flow) if profile else uuid.uuid4()
    link = verification(owner)
    user = SimpleNamespace(
        user_id=owner,
        email=EMAIL,
        email_verified_at=datetime.now(UTC),
        status="active",
        roles=["user"],
        access_token_version=2,
        password_hash=None,
        nickname=None,
        avatar_url=None,
        avatar_kind="default",
        avatar_bucket=None,
        avatar_content_type=None,
        avatar_byte_size=None,
        avatar_updated_at=None,
    )
    identities = AsyncMock(return_value=[])
    monkeypatch.setattr(auth, "_list_oauth_identities", identities)
    flow.db.scalar.side_effect = [link, user]
    body = {**BODY, "expected_user_id": str(owner)} if profile else BODY
    response = await flow.client.post(PROFILE if profile else PUBLIC, json=body)
    assert response.status_code == 200
    assert response.json()["data"]["user_id"] == str(owner)
    assert response.json()["data"]["has_password"] is True
    assert identities.await_count == int(profile)
    assert user.password_hash == "changed"
    assert user.access_token_version == 3
    assert link.used_at is not None
    flow.db.commit.assert_awaited_once()
    flow.revoke.assert_awaited_once()
    assert flow.revoke.await_args.kwargs["user_id"] == owner
    flow.issue.assert_awaited_once()
    assert flow.issue.await_args.kwargs["user_id"] == owner


async def test_public_request_still_accepts_unknown_address(flow: SimpleNamespace) -> None:
    flow.db.scalar.return_value = None
    response = await flow.client.post(PUBLIC + "-request", json={"email": EMAIL})
    assert response.status_code == 200
    assert response.json() == {"data": {"accepted": True}}
    assert_unchanged(flow)
