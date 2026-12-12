"""진입점을 거치지 않아도 Prometheus multiprocess 디렉터리가 있다(T-N3-PINVI)."""

from __future__ import annotations

import os
import subprocess
import sys
import tempfile
from pathlib import Path

import pytest

from app.core import prometheus_dir

API_DIR = Path(__file__).resolve().parents[2]


def test_unset_is_single_process_noop(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv(prometheus_dir.ENV, raising=False)
    assert prometheus_dir.ensure_multiprocess_dir() is None


def test_creates_missing_dir(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    target = tmp_path / "shm" / "pinvi-prometheus"
    monkeypatch.setenv(prometheus_dir.ENV, str(target))
    assert prometheus_dir.ensure_multiprocess_dir() == str(target)
    assert target.is_dir()
    assert prometheus_dir.ensure_multiprocess_dir() == str(target)  # 이미 있으면 그대로


def test_falls_back_to_tempdir_when_unwritable(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    blocker = tmp_path / "not-a-dir"
    blocker.write_text("x")
    monkeypatch.setenv(prometheus_dir.ENV, str(blocker / "pinvi-prometheus"))
    monkeypatch.setattr(tempfile, "gettempdir", lambda: str(tmp_path / "tmp"))
    fallback = str(tmp_path / "tmp" / prometheus_dir.FALLBACK_NAME)
    assert prometheus_dir.ensure_multiprocess_dir() == fallback
    assert os.environ[prometheus_dir.ENV] == fallback
    assert Path(fallback).is_dir()


def test_app_import_defines_metrics_without_entrypoint(tmp_path: Path) -> None:
    """진입점 없이 새 process에서 metric 모듈을 import해도 깨지지 않는다(예전에는 FileNotFoundError)."""
    target = tmp_path / "missing" / "pinvi-prometheus"
    env = {**os.environ, prometheus_dir.ENV: str(target)}
    code = (
        "import app.core.db_pool as m; "
        "m.DB_POOL_WAIT_SECONDS.labels(outcome='acquired').observe(0.001)"
    )
    # 시험이 고정한 인자만 실행한다.
    result = subprocess.run(  # noqa: S603
        [sys.executable, "-c", code],
        cwd=str(API_DIR),
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert result.returncode == 0, result.stderr
    assert any(target.glob("histogram_*.db"))
