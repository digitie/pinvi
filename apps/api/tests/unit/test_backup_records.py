"""common db_backup 이력·복원 계획 어댑터 시험 — 공용화 2단계(backup-restore §9 PinVi)."""

from __future__ import annotations

import hashlib
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from kortravelcommon.db_backup import BackupRecord

from app.core.config import settings
from app.schemas.admin import AdminBackupRecord, AdminBackupRestorePlan
from app.services.backup_records import (
    BACKUP_RECORD_ROLE,
    RESTORE_PLAN_STEPS,
    BackupRestoreConfirmMismatchError,
    BackupRestorePlanMismatchError,
    BackupRestorePlanRejectedError,
    backup_record_json,
    build_restore_plan,
    new_restore_run_id,
    verify_restore_request,
)
from app.services.backup_service import BackupSnapshot, BackupSnapshotNotFoundError


@pytest.fixture(autouse=True)
def _backup_settings(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "pinvi_environment", "development")
    monkeypatch.setattr(settings, "pinvi_backup_dir", str(tmp_path / "backups"))
    monkeypatch.setattr(settings, "pinvi_backup_schema", "app")
    monkeypatch.setattr(settings, "pinvi_restore_hotswap_execute", False)


def _snapshot(*, status: str = "verified", checksum: str | None = "a" * 64) -> BackupSnapshot:
    return BackupSnapshot(
        snapshot_id="pinvi-app-20260606-003000",
        filename="pinvi-app-20260606-003000.dump",
        path="/var/lib/pinvi/backups/pinvi-app-20260606-003000.dump",
        size_bytes=2048,
        checksum_sha256=checksum,
        status=status,  # type: ignore[arg-type]
        created_at=datetime(2026, 6, 6, 0, 30, tzinfo=UTC),
    )


def _write_dump(name: str, *, verified: bool = True) -> None:
    directory = Path(settings.pinvi_backup_dir)
    directory.mkdir(parents=True, exist_ok=True)
    (directory / f"{name}.dump").write_bytes(b"dump")
    if verified:
        (directory / f"{name}.dump.sha256").write_text(
            f"{hashlib.sha256(b'dump').hexdigest()}  {name}.dump\n", encoding="utf-8"
        )


def test_backup_record_uses_common_record_shape() -> None:
    record = backup_record_json(_snapshot())

    common_keys = set(
        BackupRecord(role=BACKUP_RECORD_ROLE, backup_id="x", state="unreadable").to_json()
    )
    assert set(record) == common_keys
    assert record["role"] == BACKUP_RECORD_ROLE
    assert record["backup_id"] == "pinvi-app-20260606-003000"
    assert record["state"] == "verified"
    assert record["sha256"] == "a" * 64
    assert record["size_bytes"] == 2048
    assert record["created_at"] == "2026-06-06T00:30:00Z"
    assert record["labels"]["filename"] == "pinvi-app-20260606-003000.dump"
    assert record["labels"]["schema"] == "app"
    # 호스트 경로는 이력에 실리지 않는다.
    assert "/var/lib" not in str(record)
    AdminBackupRecord.model_validate(record)


def test_backup_record_unverified_snapshot_stays_available() -> None:
    record = backup_record_json(_snapshot(status="available", checksum=None))

    assert record["state"] == "available"
    assert record["sha256"] is None


def test_restore_plan_for_verified_snapshot_has_common_shape() -> None:
    _write_dump("pinvi-app-20260606-003000")

    plan = build_restore_plan(snapshot_id="pinvi-app-20260606-003000")
    body = plan.to_json()

    AdminBackupRestorePlan.model_validate(body)
    assert body["can_run"] is True
    assert body["confirm_phrase"] == "RESTORE app FROM pinvi-app-20260606-003000"
    assert body["steps"] == list(RESTORE_PLAN_STEPS)
    assert body["staging"] == f"app_restore_{plan.run_id}"
    assert body["previous"] == f"app_previous_{plan.run_id}"
    assert body["dump_sha256"] == hashlib.sha256(b"dump").hexdigest()
    assert [finding["code"] for finding in body["findings"]] == ["HOTSWAP_EXECUTE_DISABLED"]
    assert body["findings"][0]["blocking"] is False


def test_restore_plan_blocks_unverified_snapshot() -> None:
    _write_dump("pinvi-app-unverified", verified=False)

    plan = build_restore_plan(snapshot_id="pinvi-app-unverified")

    assert plan.can_run is False
    assert any(
        finding.code == "BACKUP_SNAPSHOT_UNVERIFIED" and finding.blocking
        for finding in plan.findings
    )


@pytest.mark.parametrize("environment", ["staging", "production"])
def test_restore_plan_is_read_only_in_strict_environments(
    monkeypatch: pytest.MonkeyPatch, environment: str
) -> None:
    monkeypatch.setattr(settings, "pinvi_environment", environment)

    plan = build_restore_plan(snapshot_id="pinvi-app-not-on-api-host")

    assert plan.can_run is False
    assert [finding.code for finding in plan.findings] == ["API_RESTORE_FORBIDDEN"]
    assert plan.dump_sha256 is None


def test_restore_plan_rejects_unknown_snapshot() -> None:
    with pytest.raises(BackupSnapshotNotFoundError):
        build_restore_plan(snapshot_id="../missing")


def test_verify_restore_request_accepts_matching_plan() -> None:
    _write_dump("pinvi-app-ok")
    plan = build_restore_plan(snapshot_id="pinvi-app-ok")

    verified = verify_restore_request(
        snapshot_id="pinvi-app-ok",
        run_id=plan.run_id,
        plan_digest=plan.plan_digest,
        confirm=plan.confirm_phrase,
    )

    assert verified.plan_digest == plan.plan_digest


def test_verify_restore_request_rejects_wrong_phrase() -> None:
    _write_dump("pinvi-app-ok")
    plan = build_restore_plan(snapshot_id="pinvi-app-ok")

    with pytest.raises(BackupRestoreConfirmMismatchError):
        verify_restore_request(
            snapshot_id="pinvi-app-ok",
            run_id=plan.run_id,
            plan_digest=plan.plan_digest,
            confirm="pinvi-app-ok.dump",
        )


def test_verify_restore_request_rejects_changed_dump() -> None:
    _write_dump("pinvi-app-ok")
    plan = build_restore_plan(snapshot_id="pinvi-app-ok")
    directory = Path(settings.pinvi_backup_dir)
    (directory / "pinvi-app-ok.dump").write_bytes(b"other")
    (directory / "pinvi-app-ok.dump.sha256").write_text(
        f"{hashlib.sha256(b'other').hexdigest()}\n", encoding="utf-8"
    )

    with pytest.raises(BackupRestorePlanMismatchError):
        verify_restore_request(
            snapshot_id="pinvi-app-ok",
            run_id=plan.run_id,
            plan_digest=plan.plan_digest,
            confirm=plan.confirm_phrase,
        )


def test_verify_restore_request_rejects_changed_execute_guard(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _write_dump("pinvi-app-ok")
    plan = build_restore_plan(snapshot_id="pinvi-app-ok")
    monkeypatch.setattr(settings, "pinvi_restore_hotswap_execute", True)

    with pytest.raises(BackupRestorePlanMismatchError):
        verify_restore_request(
            snapshot_id="pinvi-app-ok",
            run_id=plan.run_id,
            plan_digest=plan.plan_digest,
            confirm=plan.confirm_phrase,
        )


def test_verify_restore_request_rejects_expired_plan() -> None:
    _write_dump("pinvi-app-ok")
    old_run_id = new_restore_run_id(datetime.now(UTC) - timedelta(hours=2))
    plan = build_restore_plan(snapshot_id="pinvi-app-ok", run_id=old_run_id)

    with pytest.raises(BackupRestorePlanMismatchError):
        verify_restore_request(
            snapshot_id="pinvi-app-ok",
            run_id=plan.run_id,
            plan_digest=plan.plan_digest,
            confirm=plan.confirm_phrase,
        )


def test_verify_restore_request_rejects_malformed_run_id() -> None:
    _write_dump("pinvi-app-ok")

    with pytest.raises(BackupRestorePlanMismatchError):
        verify_restore_request(
            snapshot_id="pinvi-app-ok",
            run_id="../../etc",
            plan_digest="0" * 64,
            confirm="RESTORE app FROM pinvi-app-ok",
        )


@pytest.mark.parametrize("environment", ["staging", "production"])
def test_verify_restore_request_blocks_strict_environment(
    monkeypatch: pytest.MonkeyPatch, environment: str
) -> None:
    monkeypatch.setattr(settings, "pinvi_environment", environment)
    plan = build_restore_plan(snapshot_id="pinvi-app-strict")

    with pytest.raises(BackupRestorePlanRejectedError) as excinfo:
        verify_restore_request(
            snapshot_id="pinvi-app-strict",
            run_id=plan.run_id,
            plan_digest=plan.plan_digest,
            confirm=plan.confirm_phrase,
        )
    assert excinfo.value.code == "API_RESTORE_FORBIDDEN"
