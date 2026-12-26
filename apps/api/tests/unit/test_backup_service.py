"""Backup service unit tests — ADR-022 Sprint 5 1차."""

from __future__ import annotations

import asyncio
import hashlib
import json
import os
from pathlib import Path

import anyio
import pytest

from app.core.config import settings
from app.services import backup_service
from app.services.backup_service import (
    BackupDiskGuardError,
    BackupServiceError,
    BackupSnapshotNotFoundError,
    BackupSnapshotUnverifiedError,
    create_backup_snapshot,
    list_backup_snapshots,
    restore_backup_hotswap,
)


@pytest.fixture(autouse=True)
def _backup_settings(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "pinvi_environment", "development")
    monkeypatch.setattr(settings, "pinvi_backup_dir", str(tmp_path / "backups"))
    monkeypatch.setattr(settings, "pinvi_backup_schema", "app")
    monkeypatch.setattr(settings, "pinvi_backup_timeout_seconds", 5)
    monkeypatch.setattr(settings, "pinvi_restore_timeout_seconds", 5)
    monkeypatch.setattr(
        settings,
        "pinvi_database_url",
        "postgresql+asyncpg://pinvi:pinvi@localhost:5432/pinvi",
    )
    monkeypatch.setattr(settings, "pinvi_restore_database_url", "")
    monkeypatch.setattr(settings, "pinvi_restore_hotswap_execute", False)
    monkeypatch.setattr(settings, "pinvi_restore_drain_command", "")
    monkeypatch.setattr(settings, "pinvi_restore_allow_no_drain", False)
    monkeypatch.setattr(settings, "pinvi_restore_drain_verified", False)
    monkeypatch.setattr(settings, "pinvi_restore_app_role", "")


def _write_script(path: Path, body: str) -> None:
    path.write_text(body, encoding="utf-8")
    path.chmod(path.stat().st_mode | 0o111)


def test_repo_root_resolves_monorepo_root() -> None:
    root = backup_service.repo_root()

    assert (root / "package.json").is_file()
    assert (root / "scripts" / "backup-db.sh").is_file()
    assert (root / "apps" / "api" / "pyproject.toml").is_file()
    assert backup_service.backup_script_path() == root / "scripts" / "backup-db.sh"


def test_repo_root_falls_back_for_shallow_module_path(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class _FakeModulePath:
        def __init__(self, parents: tuple[Path, ...]) -> None:
            self.parents = parents

        def resolve(self) -> _FakeModulePath:
            return self

    class _FakePath:
        def __init__(self, value: str) -> None:
            self.value = value

        def resolve(self) -> _FakeModulePath:
            return _FakeModulePath((tmp_path,))

    monkeypatch.setattr(backup_service, "Path", _FakePath)

    assert backup_service.repo_root() == tmp_path


@pytest.mark.asyncio
async def test_create_backup_snapshot_from_script_output(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    script = tmp_path / "backup.sh"
    _write_script(
        script,
        """#!/usr/bin/env bash
set -euo pipefail
mkdir -p "$PINVI_BACKUP_DIR"
file="$PINVI_BACKUP_DIR/pinvi-app-test.dump"
printf 'dump' > "$file"
sha256sum "$file" > "$file.sha256"
printf 'BACKUP_FILE=%s\n' "$file"
""",
    )
    monkeypatch.setattr(settings, "pinvi_backup_script_path", str(script))

    snapshot = await create_backup_snapshot(access_reason="테스트 백업")

    assert snapshot.snapshot_id == "pinvi-app-test"
    assert snapshot.status == "verified"
    assert snapshot.size_bytes == 4
    assert snapshot.checksum_sha256 is not None


@pytest.mark.asyncio
async def test_create_backup_snapshot_raises_for_failed_script(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    script = tmp_path / "backup.sh"
    _write_script(
        script,
        """#!/usr/bin/env bash
echo failed >&2
exit 9
""",
    )
    monkeypatch.setattr(settings, "pinvi_backup_script_path", str(script))

    with pytest.raises(BackupServiceError):
        await create_backup_snapshot(access_reason="실패 테스트")


@pytest.mark.asyncio
@pytest.mark.parametrize("environment", ["staging", "production"])
async def test_create_backup_snapshot_refuses_strict_api_writer_before_child_spawn(
    monkeypatch: pytest.MonkeyPatch,
    environment: str,
) -> None:
    monkeypatch.setattr(settings, "pinvi_environment", environment)

    async def unexpected_child(*_args: object, **_kwargs: object) -> None:
        raise AssertionError("strict API backup must not spawn a child process")

    monkeypatch.setattr(asyncio, "create_subprocess_exec", unexpected_child)

    with pytest.raises(BackupServiceError, match="root-owned trusted backup producer"):
        await create_backup_snapshot(access_reason="strict provenance regression")


def test_list_backup_snapshots_sorts_recent_first(tmp_path: Path) -> None:
    backup_dir = Path(settings.pinvi_backup_dir)
    backup_dir.mkdir(parents=True)
    old = backup_dir / "pinvi-app-20260601.dump"
    new = backup_dir / "pinvi-app-20260602.dump"
    old.write_text("old", encoding="utf-8")
    new.write_text("new", encoding="utf-8")
    os.utime(old, (1_000, 1_000))
    os.utime(new, (2_000, 2_000))

    snapshots = list_backup_snapshots()

    assert [snapshot.filename for snapshot in snapshots] == [new.name, old.name]


def test_list_backup_snapshots_only_verifies_matching_checksum(tmp_path: Path) -> None:
    backup_dir = Path(settings.pinvi_backup_dir)
    backup_dir.mkdir(parents=True)
    dump = backup_dir / "pinvi-app-corrupt.dump"
    dump.write_text("dump", encoding="utf-8")
    dump.with_suffix(".dump.sha256").write_text("bad  pinvi-app-corrupt.dump\n", encoding="utf-8")

    snapshot = list_backup_snapshots()[0]

    assert snapshot.status == "available"
    assert snapshot.checksum_sha256 is None


def test_strict_backup_listing_reads_only_root_metadata_catalog(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    catalog_directory = tmp_path / "backup-catalog"
    catalog_directory.mkdir(mode=0o700)
    catalog = {
        "snapshots": [
            {
                "checksum_sha256": "a" * 64,
                "created_at": "2026-08-24T00:00:00Z",
                "filename": "pinvi-app-20260824.dump",
                "size_bytes": 123,
                "snapshot_id": "pinvi-app-20260824",
                "status": "verified",
            }
        ],
        "version": 1,
    }
    current = catalog_directory / "current.json"
    current.write_text(json.dumps(catalog), encoding="utf-8")
    current.chmod(0o600)
    monkeypatch.setattr(settings, "pinvi_environment", "production")
    monkeypatch.setattr(settings, "pinvi_backup_dir", str(catalog_directory))

    snapshots = list_backup_snapshots()

    assert len(snapshots) == 1
    assert snapshots[0].path == "backup://pinvi-app-20260824.dump"
    assert snapshots[0].checksum_sha256 == "a" * 64
    # Python 3.14는 24시를 다음 날 0시로 읽는다. 적힌 것과 다른 날짜로 보이지 않는다.
    catalog["snapshots"][0]["created_at"] = "2026-08-24T24:00:00Z"  # type: ignore[index]
    current.write_text(json.dumps(catalog), encoding="utf-8")
    assert list_backup_snapshots() == []
    catalog["snapshots"][0]["created_at"] = "2026-08-24T00:00:00Z"  # type: ignore[index]
    current.write_text(json.dumps(catalog), encoding="utf-8")
    assert len(list_backup_snapshots()) == 1
    current.chmod(0o644)
    assert list_backup_snapshots() == []


@pytest.mark.skipif(os.geteuid() == 0, reason="root는 권한 오류를 만나지 않는다")
@pytest.mark.parametrize("mode", [0o000, 0o600])
def test_unreadable_backup_directory_is_not_an_empty_list(mode: int) -> None:
    """폴더를 볼 권한이 없으면 "백업 없음"이 아니라 오류다. 0o600은 이름만 읽히고 안의 파일은 볼 수 없다."""
    assert list_backup_snapshots() == []
    directory = Path(settings.pinvi_backup_dir)
    directory.mkdir(parents=True)
    (directory / "pinvi-app-20260601.dump").write_text("dump", encoding="utf-8")
    directory.chmod(mode)
    try:
        with pytest.raises(PermissionError):
            list_backup_snapshots()
        with pytest.raises(PermissionError):
            backup_service.get_backup_snapshot(snapshot_id="pinvi-app-20260601")
    finally:
        directory.chmod(0o700)
    assert len(list_backup_snapshots()) == 1
    with pytest.raises(BackupSnapshotNotFoundError):
        backup_service.get_backup_snapshot(snapshot_id="pinvi-app-20260602")


@pytest.mark.asyncio
async def test_create_backup_snapshot_rejects_low_disk_space(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    script = tmp_path / "backup.sh"
    _write_script(script, "#!/usr/bin/env bash\nexit 0\n")
    monkeypatch.setattr(settings, "pinvi_backup_script_path", str(script))
    monkeypatch.setattr(settings, "pinvi_backup_min_free_bytes", 10**18)

    with pytest.raises(BackupDiskGuardError):
        await create_backup_snapshot(access_reason="디스크 가드 테스트")


def test_restore_lock_database_url_accepts_psql_driverless_url(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(
        settings,
        "pinvi_restore_database_url",
        "postgresql://pinvi:pinvi@localhost:5432/pinvi",
    )

    assert (
        backup_service._restore_lock_database_url()
        == "postgresql+asyncpg://pinvi:pinvi@localhost:5432/pinvi"
    )


@pytest.mark.asyncio
async def test_restore_target_identity_must_match_application_database(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    application_identity = {
        "PINVI_RESTORE_EXPECTED_DATABASE_NAME": "pinvi",
        "PINVI_RESTORE_EXPECTED_DATABASE_OID": "100",
        "PINVI_RESTORE_EXPECTED_SYSTEM_IDENTIFIER": "200",
        "PINVI_RESTORE_EXPECTED_HOSTADDR": "127.0.0.1",
        "PINVI_RESTORE_EXPECTED_PORT": "5432",
    }
    target_identity = {**application_identity, "PINVI_RESTORE_EXPECTED_DATABASE_OID": "101"}
    calls: list[str] = []

    async def fake_database_identity(database_url: str) -> dict[str, str]:
        calls.append(database_url)
        return application_identity if len(calls) == 1 else target_identity

    monkeypatch.setattr(backup_service, "_database_identity", fake_database_identity)

    with pytest.raises(BackupServiceError, match="not the application database"):
        await backup_service._restore_target_identity()

    assert len(calls) == 2


@pytest.mark.asyncio
async def test_restore_backup_hotswap_runs_script_and_parses_phases(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    backup_dir = anyio.Path(settings.pinvi_backup_dir)
    await backup_dir.mkdir(parents=True)
    snapshot = backup_dir / "pinvi-app-restore.dump"
    await snapshot.write_text("dump", encoding="utf-8")
    await (backup_dir / "pinvi-app-restore.dump.sha256").write_text(
        f"{hashlib.sha256(b'dump').hexdigest()}\n", encoding="utf-8"
    )
    script = tmp_path / "restore-hotswap.sh"
    _write_script(
        script,
        """#!/usr/bin/env bash
set -euo pipefail
test "$1" = run
test -f "$2"
test "${PINVI_RESTORE_API_TRIGGER}" = "1"
test "${PINVI_M05_RESTORE_TEST_MODE}" = "0"
test -z "${PINVI_RESTORE_WRITE_ROLES:-}"
printf 'RESTORE_PHASE=preparing:success:checked\\n'
printf 'RESTORE_PHASE=restoring:success:restored %s\\n' "$3"
printf 'RESTORE_PHASE=validating:success:validated\\n'
printf 'RESTORE_PHASE=draining:success:drained\\n'
printf 'RESTORE_PHASE=switching:success:switched %s\\n' "$4"
""",
    )
    monkeypatch.setenv("PINVI_M05_RESTORE_TEST_MODE", "1")
    monkeypatch.setenv("PINVI_RESTORE_WRITE_ROLES", "must-not-reach-child")
    monkeypatch.setattr(settings, "pinvi_restore_hotswap_script_path", str(script))

    run = await restore_backup_hotswap(
        snapshot_id="pinvi-app-restore",
        access_reason="복구 훈련",
    )

    assert run.snapshot_id == "pinvi-app-restore"
    assert run.status == "succeeded"
    assert run.restore_schema.startswith("app_restore_")
    assert run.previous_schema.startswith("app_previous_")
    assert [phase.status for phase in run.phases] == ["success"] * 5


@pytest.mark.asyncio
@pytest.mark.parametrize("environment", ["staging", "production"])
async def test_restore_backup_hotswap_refuses_strict_api_execution_before_child_spawn(
    monkeypatch: pytest.MonkeyPatch,
    environment: str,
) -> None:
    monkeypatch.setattr(settings, "pinvi_environment", environment)

    async def unexpected_child(*_args: object, **_kwargs: object) -> None:
        raise AssertionError("strict API restore must not spawn a child process")

    monkeypatch.setattr(asyncio, "create_subprocess_exec", unexpected_child)

    with pytest.raises(BackupServiceError, match="root-owned one-shot restore runner"):
        await restore_backup_hotswap(
            snapshot_id="must-not-be-loaded",
            access_reason="strict boundary regression",
        )


def test_app_api_compose_does_not_receive_restore_executor_authority() -> None:
    root = Path(__file__).resolve().parents[4]
    compose = (root / "infra/docker-compose.app.yml").read_text(encoding="utf-8")
    api_block = compose.split("  app-api:", maxsplit=1)[1].split("  app-backup:", maxsplit=1)[0]

    assert "PINVI_DATABASE_URL" in api_block
    assert "PINVI_RESTORE_TRUSTED_BACKUP_HOST_DIR" not in api_block
    assert "PINVI_BACKUP_CATALOG_HOST_DIR" in api_block
    assert "target: /var/lib/pinvi/backup-catalog" in api_block
    assert "read_only: true" in api_block
    assert "PINVI_BACKUP_TRUSTED" not in api_block
    for variable in (
        "PINVI_RESTORE_DATABASE_URL",
        "PINVI_RESTORE_FENCE_DATABASE_URL",
        "PINVI_RESTORE_HOTSWAP_EXECUTE",
        "PINVI_RESTORE_DRAIN_COMMAND",
        "PINVI_RESTORE_ALLOW_NO_DRAIN",
        "PINVI_RESTORE_DRAIN_VERIFIED",
        "PINVI_RESTORE_APP_ROLE",
        "PINVI_RESTORE_WRITE_ROLES",
    ):
        assert variable not in api_block

    assert "  app-backup:" in compose
    assert 'profiles: ["maintenance"]' in compose
    assert 'PINVI_BACKUP_TRUSTED: "1"' in compose


def test_strict_settings_reject_restore_executor_authority() -> None:
    from app.core.config import Settings

    with pytest.raises(ValueError, match="root-owned one-shot restore runner"):
        Settings(
            _env_file=None,
            pinvi_environment="staging",
            pinvi_restore_database_url="postgresql://restore-owner@db:5432/pinvi",
            pinvi_restore_fence_database_url="postgresql://target-owner@db:5432/pinvi",
            pinvi_restore_hotswap_execute=True,
        )


@pytest.mark.asyncio
async def test_restore_backup_hotswap_timeout_kills_script_process_group(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    backup_dir = anyio.Path(settings.pinvi_backup_dir)
    await backup_dir.mkdir(parents=True)
    snapshot = backup_dir / "pinvi-app-timeout.dump"
    await snapshot.write_text("dump", encoding="utf-8")
    await (backup_dir / "pinvi-app-timeout.dump.sha256").write_text(
        f"{hashlib.sha256(b'dump').hexdigest()}\n", encoding="utf-8"
    )
    marker = tmp_path / "child-survived"
    script = tmp_path / "restore-hotswap-timeout.sh"
    _write_script(
        script,
        """#!/usr/bin/env bash
set -euo pipefail
cleanup_marker="${PINVI_TIMEOUT_CLEANUP_MARKER}"
trap 'touch "$cleanup_marker"; exit 143' TERM INT
(sleep 20; touch "$PINVI_TIMEOUT_MARKER") &
while :; do :; done
""",
    )
    monkeypatch.setenv("PINVI_TIMEOUT_MARKER", str(marker))
    cleanup_marker = tmp_path / "timeout-cleanup"
    monkeypatch.setenv("PINVI_TIMEOUT_CLEANUP_MARKER", str(cleanup_marker))
    monkeypatch.setattr(settings, "pinvi_restore_hotswap_script_path", str(script))
    monkeypatch.setattr(settings, "pinvi_restore_timeout_seconds", 0.05)

    with pytest.raises(BackupServiceError, match="timed out"):
        await restore_backup_hotswap(
            snapshot_id="pinvi-app-timeout",
            access_reason="timeout 테스트",
        )

    await anyio.sleep(1.2)
    assert not marker.exists()
    assert cleanup_marker.exists()


@pytest.mark.asyncio
async def test_restore_backup_hotswap_cancellation_kills_script_process_group(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    backup_dir = anyio.Path(settings.pinvi_backup_dir)
    await backup_dir.mkdir(parents=True)
    snapshot = backup_dir / "pinvi-app-cancel.dump"
    await snapshot.write_text("dump", encoding="utf-8")
    await (backup_dir / "pinvi-app-cancel.dump.sha256").write_text(
        f"{hashlib.sha256(b'dump').hexdigest()}\n", encoding="utf-8"
    )
    marker = tmp_path / "child-survived-cancel"
    script = tmp_path / "restore-hotswap-cancel.sh"
    _write_script(
        script,
        """#!/usr/bin/env bash
set -euo pipefail
cleanup_marker="${PINVI_CANCEL_CLEANUP_MARKER}"
trap 'touch "$cleanup_marker"; exit 143' TERM INT
(sleep 20; touch "${PINVI_CANCEL_MARKER}") &
while :; do :; done
""",
    )
    monkeypatch.setenv("PINVI_CANCEL_MARKER", str(marker))
    cleanup_marker = tmp_path / "cancel-cleanup"
    monkeypatch.setenv("PINVI_CANCEL_CLEANUP_MARKER", str(cleanup_marker))
    monkeypatch.setattr(settings, "pinvi_restore_hotswap_script_path", str(script))

    restore_task = asyncio.create_task(
        restore_backup_hotswap(
            snapshot_id="pinvi-app-cancel",
            access_reason="취소 정리 테스트",
        )
    )
    await anyio.sleep(0.1)
    restore_task.cancel()

    with pytest.raises(asyncio.CancelledError):
        await restore_task

    await anyio.sleep(1.2)
    assert not marker.exists()
    assert cleanup_marker.exists()


@pytest.mark.asyncio
async def test_restore_backup_hotswap_rejects_snapshot_without_verified_checksum() -> None:
    backup_dir = anyio.Path(settings.pinvi_backup_dir)
    await backup_dir.mkdir(parents=True)
    snapshot = backup_dir / "pinvi-app-unverified.dump"
    await snapshot.write_text("dump", encoding="utf-8")

    with pytest.raises(BackupSnapshotUnverifiedError):
        await restore_backup_hotswap(
            snapshot_id="pinvi-app-unverified",
            access_reason="복구 훈련",
        )


@pytest.mark.asyncio
async def test_restore_backup_hotswap_rejects_unknown_snapshot() -> None:
    with pytest.raises(BackupSnapshotNotFoundError):
        await restore_backup_hotswap(
            snapshot_id="../missing",
            access_reason="잘못된 복구",
        )


@pytest.mark.asyncio
async def test_restore_backup_hotswap_uses_plan_restore_id(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    backup_dir = anyio.Path(settings.pinvi_backup_dir)
    await backup_dir.mkdir(parents=True)
    await (backup_dir / "pinvi-app-plan.dump").write_text("dump", encoding="utf-8")
    await (backup_dir / "pinvi-app-plan.dump.sha256").write_text(
        f"{hashlib.sha256(b'dump').hexdigest()}\n", encoding="utf-8"
    )
    script = tmp_path / "restore-hotswap.sh"
    _write_script(
        script,
        """#!/usr/bin/env bash
set -euo pipefail
test "$3" = app_restore_20260606003000_abcdef12
test "$4" = app_previous_20260606003000_abcdef12
printf 'RESTORE_PHASE=preparing:success:checked\n'
""",
    )
    monkeypatch.setattr(settings, "pinvi_restore_hotswap_script_path", str(script))

    run = await restore_backup_hotswap(
        snapshot_id="pinvi-app-plan",
        access_reason="계획 id 결속",
        restore_id="20260606003000_abcdef12",
    )

    assert run.restore_id == "20260606003000_abcdef12"
    assert run.restore_schema == "app_restore_20260606003000_abcdef12"

    with pytest.raises(BackupServiceError, match="restore id"):
        await restore_backup_hotswap(
            snapshot_id="pinvi-app-plan",
            access_reason="계획 id 결속",
            restore_id="app; DROP SCHEMA app",
        )
