"""동행 링크 발급 제한과 계정·권한 판정."""

import uuid
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock

import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.companion import TripCompanion
from app.models.trip import Trip
from app.models.trip_join import TripJoinInvite
from app.models.user import User
from app.schemas.trip_join import JoinInviteInput
from app.services.trip_join import _email_hash, _require_live, _role, _state


@pytest.mark.parametrize(
    "invalid",
    [
        {"role": "co_owner"},
        {"max_uses": 2},
        {"mode": "group"},
        {"mode": "group", "max_uses": 51},
        {"mode": "group", "max_uses": 2, "email": "user@example.com"},
        {"expires_in_days": 0},
        {"expires_in_days": 31},
        {"expires_in_days": True},
        {"email": "invalid"},
        {"used_count": 1},
        {"mode": "group", "max_uses": 2, "approval_required": False},
    ],
)
def test_reject_invalid_invites(invalid: dict[str, object]) -> None:
    with pytest.raises(ValidationError):
        JoinInviteInput.model_validate(invalid)


def test_invite_defaults_and_group_limits() -> None:
    single = JoinInviteInput()
    assert (single.mode, single.role, single.max_uses, single.expires_in_days) == (
        "single",
        "viewer",
        1,
        7,
    )
    for size in (2, 50):
        assert JoinInviteInput(mode="group", max_uses=size, expires_in_days=30).max_uses == size


def test_email_hash_bound_to_token_and_normalized_account() -> None:
    bound = _email_hash("first", "Me@Example.com")
    assert bound == _email_hash("first", " me@example.com ")
    assert bound != _email_hash("second", "me@example.com")
    assert bound != _email_hash("first", "another@example.com")


@pytest.mark.parametrize("expired,revoked", [(False, True), (True, False)])
def test_expired_or_revoked_invite_is_unavailable(expired: bool, revoked: bool) -> None:
    now = datetime.now(UTC)
    invite = TripJoinInvite(
        expires_at=now if expired else now + timedelta(days=1), revoked_at=now if revoked else None
    )
    with pytest.raises(HTTPException) as error:
        _require_live(invite)
    assert error.value.status_code == 404


def test_pending_invite_cannot_elevate_role_and_existing_role_survives() -> None:
    editor = TripJoinInvite(role="editor")
    viewer = TripJoinInvite(role="viewer")
    pending = TripCompanion(role="viewer")
    assert _role(editor, pending) == "viewer"
    pending.role = "co_owner"
    assert _role(viewer, pending) == "viewer"
    assert _role(editor, pending) == "editor"
    pending.role = "editor"
    pending.joined_at = datetime.now(UTC)
    assert _role(viewer, pending) == "editor"


async def test_preview_rechecks_user_and_prefers_existing_membership_over_full() -> None:
    db = AsyncMock(spec=AsyncSession)
    trip = Trip(owner_user_id=uuid.uuid4())
    user = User(user_id=uuid.uuid4(), email="one@example.com")
    invite = TripJoinInvite(email_hash=_email_hash("first", user.email), max_uses=1, used_count=1)
    assert await _state(db, trip, invite, "first", user, None) == "wrong_account"
    user.email_verified_at = datetime.now(UTC)
    user.email = "two@example.com"
    assert await _state(db, trip, invite, "first", user, None) == "wrong_account"
    member = TripCompanion(joined_at=datetime.now(UTC))
    assert await _state(db, trip, invite, "first", user, member) == "joined"
    assert await _state(db, trip, invite, "first", None, None) == "full"
    db.scalar.assert_not_awaited()
