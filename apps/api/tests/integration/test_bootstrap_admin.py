"""PinVi one-shot admin bootstrap 검증."""

from __future__ import annotations

import hashlib
import json
import os
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from sqlalchemy import select

from app.commands.admin_bootstrap import get_database_pinvi_head, run_admin_bootstrap_transaction
from app.core.security import hash_password, verify_password
from app.models.session import UserSession
from app.models.user import User
from app.services.bootstrap_admin import (
    MAX_CREDENTIAL_FILE_BYTES,
    BootstrapAdminCredential,
    BootstrapAdminError,
    FixedAccountsCredential,
    read_bootstrap_admin_credential_file,
)

_EMAIL = "bootstrap-admin@example.com"
_PASSWORD = "temporary-test-passphrase"


def _write_credential_file(
    tmp_path: Path,
    *,
    email: str = _EMAIL,
    password: str = _PASSWORD,
) -> Path:
    path = tmp_path / "pinvi-admin-credential.json"
    path.write_text(
        json.dumps({"email": email, "password": password}),
        encoding="utf-8",
    )
    path.chmod(0o600)
    return path


def _email_sha256(email: str = _EMAIL) -> str:
    return hashlib.sha256(email.casefold().encode("utf-8")).hexdigest()


async def _current_head(session_factory) -> str:  # type: ignore[no-untyped-def]
    async with session_factory() as db:
        head = await get_database_pinvi_head(db)
        await db.rollback()
        return head


@pytest.mark.asyncio
async def test_admin_bootstrap_does_not_create_admin(session_factory, tmp_path: Path) -> None:
    credential_file = _write_credential_file(tmp_path)
    expected_head = await _current_head(session_factory)

    result = await run_admin_bootstrap_transaction(
        expected_head=expected_head, credential_file=credential_file
    )

    assert result.action == "unchanged"
    assert result.pinvi_head == expected_head
    assert result.admin_email_sha256 == _email_sha256()
    async with session_factory() as db:
        assert await db.scalar(select(User).where(User.email == _EMAIL)) is None


@pytest.mark.asyncio
async def test_admin_bootstrap_leaves_existing_account_alone(
    session_factory, tmp_path: Path
) -> None:
    """권한을 뺀 계정에 배포가 권한을 다시 주지 않는다."""
    old_hash = hash_password("old-password")
    async with session_factory() as db:
        db.add(User(email=_EMAIL, password_hash=old_hash, status="active", roles=["user"]))
        await db.commit()

    result = await run_admin_bootstrap_transaction(
        expected_head=await _current_head(session_factory),
        credential_file=_write_credential_file(tmp_path),
    )

    assert result.action == "unchanged"
    async with session_factory() as db:
        user = await db.scalar(select(User).where(User.email == _EMAIL))
        assert user is not None
        assert user.roles == ["user"]
        assert user.password_hash == old_hash


@pytest.mark.asyncio
async def test_admin_bootstrap_rejects_head_mismatch_before_credential_access(
    session_factory,
    tmp_path: Path,
) -> None:
    missing_credential_file = tmp_path / "missing.json"

    with pytest.raises(BootstrapAdminError) as exc_info:
        await run_admin_bootstrap_transaction(
            expected_head="not_the_candidate_head",
            credential_file=missing_credential_file,
        )

    assert exc_info.value.code == "schema_revision_mismatch"
    assert exc_info.value.phase == "schema_check"


@pytest.mark.asyncio
async def test_admin_bootstrap_rolls_back_admin_on_invalid_credential_json(
    session_factory,
    tmp_path: Path,
) -> None:
    credential_file = tmp_path / "pinvi-admin-credential.json"
    credential_file.write_text(
        json.dumps({"email": _EMAIL, "password": _PASSWORD, "extra": "reject"}),
        encoding="utf-8",
    )
    credential_file.chmod(0o600)
    expected_head = await _current_head(session_factory)

    with pytest.raises(BootstrapAdminError) as exc_info:
        await run_admin_bootstrap_transaction(
            expected_head=expected_head,
            credential_file=credential_file,
        )

    assert exc_info.value.code == "credential_file_json_invalid"
    async with session_factory() as db:
        user = await db.scalar(select(User).where(User.email == _EMAIL))
        assert user is None


def test_credential_file_rejects_relative_path(tmp_path: Path) -> None:
    credential_file = _write_credential_file(tmp_path)

    with pytest.raises(BootstrapAdminError) as exc_info:
        read_bootstrap_admin_credential_file(credential_file.relative_to(tmp_path))

    assert exc_info.value.code == "credential_file_path_invalid"


def test_credential_file_rejects_group_readable_mode(tmp_path: Path) -> None:
    credential_file = _write_credential_file(tmp_path)
    credential_file.chmod(0o640)

    with pytest.raises(BootstrapAdminError) as exc_info:
        read_bootstrap_admin_credential_file(credential_file)

    assert exc_info.value.code == "credential_file_mode_invalid"


def test_credential_file_rejects_duplicate_json_keys(tmp_path: Path) -> None:
    credential_file = tmp_path / "pinvi-admin-credential.json"
    credential_file.write_text(
        '{"email":"bootstrap-admin@example.com","password":"temporary-test-passphrase",'
        '"password":"second-temporary-test-passphrase"}',
        encoding="utf-8",
    )
    credential_file.chmod(0o600)

    with pytest.raises(BootstrapAdminError) as exc_info:
        read_bootstrap_admin_credential_file(credential_file)

    assert exc_info.value.code == "credential_file_json_invalid"


def test_credential_file_rejects_symlink(tmp_path: Path) -> None:
    credential_file = _write_credential_file(tmp_path)
    symlink = tmp_path / "credential-link.json"
    symlink.symlink_to(credential_file)

    with pytest.raises(BootstrapAdminError) as exc_info:
        read_bootstrap_admin_credential_file(symlink)

    assert exc_info.value.code == "credential_file_not_regular"


def test_credential_file_rejects_hardlink(tmp_path: Path) -> None:
    credential_file = _write_credential_file(tmp_path)
    hardlink = tmp_path / "credential-hardlink.json"
    try:
        os.link(credential_file, hardlink)
    except OSError:
        pytest.skip("hardlink creation is unavailable on this filesystem")

    with pytest.raises(BootstrapAdminError) as exc_info:
        read_bootstrap_admin_credential_file(credential_file)

    assert exc_info.value.code == "credential_file_link_count_invalid"


def test_credential_file_rejects_owner_mismatch(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    credential_file = _write_credential_file(tmp_path)
    monkeypatch.setattr(os, "geteuid", lambda: credential_file.stat().st_uid + 1)

    with pytest.raises(BootstrapAdminError) as exc_info:
        read_bootstrap_admin_credential_file(credential_file)

    assert exc_info.value.code == "credential_file_owner_mismatch"


def test_credential_file_rejects_oversized_content(tmp_path: Path) -> None:
    credential_file = tmp_path / "pinvi-admin-credential.json"
    credential_file.write_bytes(b"{" + (b" " * MAX_CREDENTIAL_FILE_BYTES) + b"}")
    credential_file.chmod(0o600)

    with pytest.raises(BootstrapAdminError) as exc_info:
        read_bootstrap_admin_credential_file(credential_file)

    assert exc_info.value.code == "credential_file_size_invalid"


# --- 고정 관리자/테스트 사용자 (값은 테스트 전용 가짜 값) ---------------------------

_FIXED_LOGIN = "fixedlogin"
_FIXED_ADMIN_PASSWORD = "x."
_FIXED_TEST_EMAIL = "fixed-tester@example.com"
_FIXED_TEST_PASSWORD = "y!"


def _fixed_accounts(
    *,
    admin_password: str = _FIXED_ADMIN_PASSWORD,
    test_password: str = _FIXED_TEST_PASSWORD,
) -> FixedAccountsCredential:
    return FixedAccountsCredential(
        admin=BootstrapAdminCredential(email=_FIXED_LOGIN, password=admin_password),
        test_user=BootstrapAdminCredential(email=_FIXED_TEST_EMAIL, password=test_password),
    )


async def _bootstrap_with_fixed(  # type: ignore[no-untyped-def]
    session_factory,
    tmp_path: Path,
    fixed: FixedAccountsCredential | None = None,
):
    return await run_admin_bootstrap_transaction(
        expected_head=await _current_head(session_factory),
        credential_file=_write_credential_file(tmp_path),
        fixed_accounts=fixed or _fixed_accounts(),
    )


@pytest.mark.asyncio
async def test_fixed_test_user_is_created_and_can_log_in(
    client, session_factory, tmp_path: Path
) -> None:
    result = await _bootstrap_with_fixed(session_factory, tmp_path)

    assert (result.fixed_admin_action, result.fixed_test_user_action) == ("unchanged", "created")
    async with session_factory() as db:
        assert await db.scalar(select(User).where(User.email == _FIXED_LOGIN)) is None
    login = await client.post(
        "/auth/login", json={"email": _FIXED_TEST_EMAIL, "password": _FIXED_TEST_PASSWORD}
    )
    assert login.status_code == 200, login.text
    assert login.json()["data"]["roles"] == ["user"]

    again = await _bootstrap_with_fixed(session_factory, tmp_path)
    assert (again.fixed_admin_action, again.fixed_test_user_action) == ("unchanged", "unchanged")


@pytest.mark.asyncio
async def test_fixed_test_user_is_reasserted_after_drift(session_factory, tmp_path: Path) -> None:
    await _bootstrap_with_fixed(session_factory, tmp_path)
    async with session_factory() as db:
        tester = await db.scalar(select(User).where(User.email == _FIXED_TEST_EMAIL))
        assert tester is not None
        tester.password_hash = hash_password("changed-by-user")
        tester.roles = ["user", "admin"]
        tester.deleted_at = datetime.now(UTC)
        tester.email_verified_at = None
        db.add(
            UserSession(
                user_id=tester.user_id,
                session_token_hash="tester-session",
                expires_at=datetime.now(UTC) + timedelta(days=1),
            )
        )
        await db.commit()

    result = await _bootstrap_with_fixed(session_factory, tmp_path)

    assert result.fixed_test_user_action == "updated"
    async with session_factory() as db:
        tester = await db.scalar(select(User).where(User.email == _FIXED_TEST_EMAIL))
        assert tester is not None
        assert tester.roles == ["user"]
        assert tester.deleted_at is None
        assert tester.email_verified_at is not None
        assert tester.password_hash is not None
        assert verify_password(_FIXED_TEST_PASSWORD, tester.password_hash)
        session = await db.scalar(
            select(UserSession).where(UserSession.session_token_hash == "tester-session")
        )
        assert session is not None
        assert session.revoked_at is not None


@pytest.mark.asyncio
async def test_fixed_test_user_conflicting_with_primary_admin_rolls_back(
    session_factory,
    tmp_path: Path,
) -> None:
    conflicting = FixedAccountsCredential(
        admin=None,
        test_user=BootstrapAdminCredential(email=_EMAIL, password=_FIXED_TEST_PASSWORD),
    )

    with pytest.raises(BootstrapAdminError) as exc_info:
        await _bootstrap_with_fixed(session_factory, tmp_path, conflicting)

    assert exc_info.value.code == "fixed_accounts_conflict"
    async with session_factory() as db:
        assert await db.scalar(select(User).where(User.email == _EMAIL)) is None


@pytest.mark.asyncio
async def test_short_password_registration_is_still_rejected(client) -> None:
    resp = await client.post(
        "/auth/register",
        json={
            "email": "short-pw@example.com",
            "password": _FIXED_TEST_PASSWORD,
            "nickname": "n",
            "consents": [
                {"consent_type": kind, "version": "v1.0"}
                for kind in ("tos", "privacy", "lbs_tos", "location_collection")
            ],
        },
    )
    assert resp.status_code == 422
