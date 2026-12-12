"""pinvi-api 진입점이 command override와 무관하게 Prometheus multiprocess 파일을 비운다."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[4]
ENTRYPOINT = ROOT / "apps" / "api" / "docker-entrypoint.sh"
DOCKERFILE = ROOT / "apps" / "api" / "Dockerfile"

SH = shutil.which("sh")

pytestmark = pytest.mark.skipif(SH is None, reason="POSIX sh 필요")


def _run(env: dict[str, str], *command: str) -> subprocess.CompletedProcess[str]:
    assert SH is not None
    # 시험이 고정한 저장소 스크립트와 리터럴 인자만 실행한다.
    return subprocess.run(  # noqa: S603
        [SH, str(ENTRYPOINT), *command],
        env={"PATH": os.environ.get("PATH", ""), **env},
        capture_output=True,
        text=True,
        check=False,
    )


def test_clears_dead_process_files_then_execs_the_given_command(tmp_path: Path) -> None:
    metrics = tmp_path / "prom"
    metrics.mkdir()
    for name in ("counter_1.db", "counter_1012.db", "gauge_all_9351.db", ".hidden"):
        (metrics / name).write_bytes(b"x")
    (metrics / "nested").mkdir()
    (metrics / "nested" / "histogram_7.db").write_bytes(b"x")

    # 배포 command override(`uvicorn …` 대신 아무 command)와 같은 모양: 인자가 그대로 넘어간다.
    result = _run({"PROMETHEUS_MULTIPROC_DIR": str(metrics)}, "sh", "-c", 'echo "$0 $1"', "a", "b")

    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == "a b"
    assert metrics.is_dir()
    assert list(metrics.iterdir()) == []


def test_creates_missing_dir(tmp_path: Path) -> None:
    metrics = tmp_path / "missing" / "prom"
    result = _run({"PROMETHEUS_MULTIPROC_DIR": str(metrics)}, "true")
    assert result.returncode == 0, result.stderr
    assert metrics.is_dir()


def test_without_multiproc_dir_touches_nothing(tmp_path: Path) -> None:
    keep = tmp_path / "keep.db"
    keep.write_bytes(b"x")
    result = _run({}, "sh", "-c", "exit 7")
    assert result.returncode == 7
    assert keep.exists()


def _json_instruction(name: str) -> list[str]:
    lines = [line for line in DOCKERFILE.read_text(encoding="utf-8").splitlines()]
    found = [line[len(name) + 1 :] for line in lines if line.startswith(f"{name} ")]
    assert len(found) == 1, f"{name}가 정확히 하나여야 한다: {found}"
    value = json.loads(found[0])
    assert isinstance(value, list)
    return value


def test_dockerfile_cleans_in_entrypoint_not_in_cmd() -> None:
    # command만 덮어쓰는 배포에서도 정리가 남으려면 진입점에 있어야 한다.
    assert _json_instruction("ENTRYPOINT") == ["/bin/sh", "/usr/local/bin/pinvi-api-entrypoint"]
    cmd = _json_instruction("CMD")
    assert "rm " not in " ".join(cmd) and "PROMETHEUS_MULTIPROC_DIR" not in " ".join(cmd)
    assert (
        "COPY apps/api/docker-entrypoint.sh /usr/local/bin/pinvi-api-entrypoint"
        in DOCKERFILE.read_text(encoding="utf-8")
    )
