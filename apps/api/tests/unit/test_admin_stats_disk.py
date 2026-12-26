"""관리자 통계의 디스크 값 — 볼 수 없는 백업 폴더를 상위 폴더의 값으로 대신하지 않는다."""

from __future__ import annotations

import os
from pathlib import Path

import pytest

from app.api.v1.admin.stats import _disk_usage_snapshot
from app.core.config import settings


@pytest.mark.skipif(os.geteuid() == 0, reason="root는 권한 오류를 만나지 않는다")
def test_unreadable_backup_directory_has_no_disk_numbers(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    parent = tmp_path / "disk"
    parent.mkdir()
    monkeypatch.setattr(settings, "pinvi_backup_dir", str(parent / "backups"))
    # 아직 만들지 않은 폴더는 상위 폴더의 값이다.
    assert _disk_usage_snapshot()[0] is not None
    parent.chmod(0o000)
    try:
        assert _disk_usage_snapshot() == (None, None, None)
    finally:
        parent.chmod(0o700)
