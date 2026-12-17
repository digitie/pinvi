"""Admin backup API hardening tests — T-250."""

from __future__ import annotations

import hashlib
import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from sqlalchemy import select

from app.api.v1.admin import backup as backup_api
from app.core.config import settings
from app.models.audit import AdminAuditLog
from app.models.user import User
from app.services.backup_service import BackupServiceError, BackupSnapshot

pytestmark = pytest.mark.asyncio


async def _create_admin(session_factory: Any) -> uuid.UUID:
    async with session_factory() as db:
        user = User(
            email=f"admin-backup-{uuid.uuid4().hex[:8]}@example.com",
            password_hash="x",
            status="active",
            roles=["user", "admin"],
            email_verified_at=datetime.now(UTC),
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return user.user_id


async def test_create_backup_snapshot_masks_path_and_audits_success(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    admin_id = await _create_admin(session_factory)
    request_id = uuid.uuid4()

    async def _fake_create_backup_snapshot(*, access_reason: str) -> BackupSnapshot:
        assert access_reason == "배포 전 백업"
        return BackupSnapshot(
            snapshot_id="pinvi-app-test",
            filename="pinvi-app-test.dump",
            path="/var/lib/pinvi/backups/pinvi-app-test.dump",
            size_bytes=128,
            checksum_sha256="a" * 64,
            status="verified",
            created_at=datetime(2026, 6, 28, 12, 0, tzinfo=UTC),
        )

    monkeypatch.setattr(backup_api, "create_backup_snapshot", _fake_create_backup_snapshot)

    resp = await client.post(
        "/admin/backup/snapshot",
        json={"access_reason": "배포 전 백업"},
        headers={"X-Request-Id": str(request_id)},
        cookies=auth_cookies(str(admin_id)),
    )

    assert resp.status_code == 201, resp.text
    data = resp.json()["data"]
    assert data["path"] == "backup://pinvi-app-test.dump"

    async with session_factory() as db:
        audit = await db.scalar(select(AdminAuditLog).where(AdminAuditLog.request_id == request_id))

    assert audit is not None
    assert audit.action == "backup.snapshot"
    assert audit.after_state["path"] == "backup://pinvi-app-test.dump"


async def test_create_backup_snapshot_failure_writes_sanitized_audit(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    admin_id = await _create_admin(session_factory)
    request_id = uuid.uuid4()

    async def _fake_create_backup_snapshot(*, access_reason: str) -> BackupSnapshot:
        raise BackupServiceError(
            "failed /var/lib/pinvi/backups/pinvi-app-prod.dump "
            "postgresql://pinvi:credential@example.invalid/pinvi"
        )

    monkeypatch.setattr(backup_api, "create_backup_snapshot", _fake_create_backup_snapshot)

    resp = await client.post(
        "/admin/backup/snapshot",
        json={"access_reason": "실패 기록 테스트"},
        headers={"X-Request-Id": str(request_id)},
        cookies=auth_cookies(str(admin_id)),
    )

    assert resp.status_code == 503, resp.text
    body = resp.json()
    assert body["error"]["code"] == "BACKUP_FAILED"
    assert "credential" not in body["error"]["message"]
    assert "backup://pinvi-app-prod.dump" in body["error"]["message"]

    async with session_factory() as db:
        audit = await db.scalar(select(AdminAuditLog).where(AdminAuditLog.request_id == request_id))

    assert audit is not None
    assert audit.action == "backup.snapshot_failed"
    assert audit.access_reason == "실패 기록 테스트"
    message = audit.after_state["error"]["message"]
    assert "credential" not in message
    assert "backup://pinvi-app-prod.dump" in message


async def test_backup_records_use_common_record_shape(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    admin_id = await _create_admin(session_factory)

    def _fake_list_backup_snapshots(*, limit: int = 50) -> list[BackupSnapshot]:
        assert limit == 20
        return [
            BackupSnapshot(
                snapshot_id="pinvi-app-records",
                filename="pinvi-app-records.dump",
                path="/var/lib/pinvi/backups/pinvi-app-records.dump",
                size_bytes=256,
                checksum_sha256="b" * 64,
                status="verified",
                created_at=datetime(2026, 6, 28, 12, 0, tzinfo=UTC),
            )
        ]

    monkeypatch.setattr(backup_api, "list_backup_snapshots", _fake_list_backup_snapshots)

    resp = await client.get(
        "/admin/backup/records?limit=20",
        cookies=auth_cookies(str(admin_id)),
    )

    assert resp.status_code == 200, resp.text
    [record] = resp.json()["data"]
    assert record["role"] == "pinvi_app"
    assert record["backup_id"] == "pinvi-app-records"
    assert record["state"] == "verified"
    assert record["sha256"] == "b" * 64
    assert record["labels"]["filename"] == "pinvi-app-records.dump"
    assert "/var/lib" not in resp.text


async def test_restore_plan_and_rejected_execute_are_server_judged(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Any,
) -> None:
    admin_id = await _create_admin(session_factory)
    monkeypatch.setattr(settings, "pinvi_environment", "development")
    monkeypatch.setattr(settings, "pinvi_backup_dir", str(tmp_path))
    monkeypatch.setattr(settings, "pinvi_backup_schema", "app")
    monkeypatch.setattr(settings, "pinvi_restore_hotswap_execute", False)
    (tmp_path / "pinvi-app-plan.dump").write_bytes(b"dump")
    (tmp_path / "pinvi-app-plan.dump.sha256").write_text(
        f"{hashlib.sha256(b'dump').hexdigest()}\n", encoding="utf-8"
    )

    async def _unexpected_restore(**_kwargs: Any) -> None:
        raise AssertionError("rejected plan must not reach the restore runner")

    monkeypatch.setattr(backup_api, "restore_backup_hotswap", _unexpected_restore)

    plan_resp = await client.get(
        "/admin/backup/restore-hotswap/plan?snapshot_id=pinvi-app-plan",
        cookies=auth_cookies(str(admin_id)),
    )
    assert plan_resp.status_code == 200, plan_resp.text
    plan = plan_resp.json()["data"]
    assert plan["can_run"] is True
    assert plan["confirm_phrase"] == "RESTORE app FROM pinvi-app-plan"

    request_id = uuid.uuid4()
    resp = await client.post(
        "/admin/backup/restore-hotswap",
        json={
            "snapshot_id": "pinvi-app-plan",
            "access_reason": "계획 위조 시험",
            "confirm_schema_swap": True,
            "run_id": plan["run_id"],
            "plan_digest": "0" * 64,
            "confirm": plan["confirm_phrase"],
        },
        headers={"X-Request-Id": str(request_id)},
        cookies=auth_cookies(str(admin_id)),
    )

    assert resp.status_code == 409, resp.text
    assert resp.json()["error"]["code"] == "RESTORE_PLAN_MISMATCH"
    async with session_factory() as db:
        audit = await db.scalar(select(AdminAuditLog).where(AdminAuditLog.request_id == request_id))
    assert audit is not None
    assert audit.action == "backup.restore_hotswap_rejected"
