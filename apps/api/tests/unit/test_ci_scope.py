"""`aggregate-ci.yml`이 부르는 workflow와 `scripts/ci_scope.py`의 판정을 묶는다.

`gate`는 유일한 필수 검사다(옮기는 동안은 `Aggregate CI gate`). 부른 workflow가 빠지거나, 필요 없다는 판정 없이 건너뛴
것이 통과하면 실패한 검사를 달고 병합된다.
"""

from __future__ import annotations

import importlib.util
import json
import os
import re
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

_ROOT = Path(__file__).resolve().parents[4]
_WORKFLOWS = _ROOT / ".github/workflows"
_SPEC = importlib.util.spec_from_file_location("ci_scope", _ROOT / "scripts/ci_scope.py")
assert _SPEC is not None and _SPEC.loader is not None
ci_scope = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(ci_scope)

# 바꾼 파일에 따라 도는 것과 모든 PR에서 도는 것.
_SCOPED = ("api", "web", "mobile", "etl", "prometheus-rules")
_ALWAYS = ("common-adoption", "doc-fragments")
_CALLED = (*_SCOPED, *_ALWAYS)
# PR에서 스스로 돌지만 gate가 보지 않는 것. 실패해도 병합을 막지 않으므로 늘리지 않는다.
_ADVISORY = {"common-frontend-policy", "codex-pr-review"}


def _load(name: str) -> dict:  # type: ignore[type-arg]
    document: dict = yaml.safe_load(  # type: ignore[type-arg]
        (_WORKFLOWS / f"{name}.yml").read_text(encoding="utf-8")
    )
    # YAML 1.1은 맨 키 `on`을 True로 읽는다.
    document["on"] = document.pop(True)
    return document


@pytest.mark.parametrize("name", _SCOPED)
def test_push_paths_are_the_only_list_and_are_read_exactly(name: str) -> None:
    on = _load(name)["on"]
    assert "workflow_call" in on
    assert "pull_request" not in on, "PR 조건은 push paths가 겸한다"
    text = (_WORKFLOWS / f"{name}.yml").read_text(encoding="utf-8")
    assert ci_scope.push_paths(text) == on["push"]["paths"]
    # 판정과 배선을 바꾸면 불리는 쪽도 돌아야 한다.
    for path in ("scripts/ci_scope.py", ".github/workflows/aggregate-ci.yml"):
        assert any(ci_scope.matches(pattern, path) for pattern in on["push"]["paths"])


def test_no_other_workflow_runs_on_pull_requests() -> None:
    """gate 밖에서 도는 PR 검사는 실패해도 병합된다."""

    found = {p.stem for p in _WORKFLOWS.glob("*.yml") if "pull_request" in _load(p.stem)["on"]}
    assert found == {"aggregate-ci", *_ADVISORY}


@pytest.mark.parametrize("name", _CALLED)
def test_called_jobs_are_not_skipped_on_pull_requests(name: str) -> None:
    """부른 workflow 안에서 건너뛴 job은 gate에 보이지 않는다. PR에서 안 도는 것은 이름을 적는다."""

    skipped = {"contract-staleness"} if name == "api" else set()
    for job_id, job in _load(name)["jobs"].items():
        if job_id in skipped:
            continue
        assert job.get("if") in (None, "github.event_name != 'schedule'"), job_id
        assert "continue-on-error" not in job, job_id


@pytest.mark.parametrize(
    ("pattern", "path", "expected"),
    [
        ("apps/web/**", "apps/web/src/a.ts", True),
        ("apps/web/**", "apps/web-old/a.ts", False),
        ("scripts/m05_*", "scripts/m05_a.py", True),
        ("scripts/m05_*", "scripts/m05_dir/a.py", False),
        ("package.json", "package.json", True),
        ("package.json", "apps/web/package.json", False),
    ],
)
def test_matches(pattern: str, path: str, expected: bool) -> None:
    assert ci_scope.matches(pattern, path) is expected


@pytest.mark.parametrize("pattern", ["!docs/**", "apps/*/package.json", "**/*.ts", "a?.py"])
def test_unknown_pattern_shapes_fail_instead_of_skipping(pattern: str) -> None:
    with pytest.raises(ValueError, match="지원하지 않는"):
        ci_scope.matches(pattern, "docs/a.md")


@pytest.mark.parametrize(
    ("files", "expected"),
    [
        (["docs/a.md"], set()),
        (["docs/a.md", "apps/web/src/a.ts"], {"web"}),
        (["packages/schemas/src/a.ts"], {"web", "mobile"}),
        # 종전에는 mobile.yml만 돌고 집계 job은 기다리지 않던 경로다.
        (["scripts/mobile-eas-pre-install.sh"], {"mobile"}),
        (["apps/api/app/main.py"], {"api"}),
        # ETL 시험이 운영 콘솔 조회와 등록부를 읽는다.
        (["apps/api/app/services/ops_dagster.py"], {"api", "etl"}),
        (["apps/api/app/services/ops_registry.py"], {"api", "etl"}),
        (["scripts/m05_hotswap_topology.sql"], {"api"}),
        (["infra/prometheus/alerts.yml"], {"api", "prometheus-rules"}),
        (["tests/prometheus/alerts_test.yml"], {"prometheus-rules"}),
        # 이 시험들이 workflow를 읽으므로 workflow만 바꿔도 API 시험이 돈다.
        ([".github/workflows/doc-fragments.yml"], {"api"}),
        ([".github/workflows/aggregate-ci.yml"], set(_SCOPED)),
        (["scripts/ci_scope.py"], set(_SCOPED)),
        # 바뀐 파일을 알 수 없으면 건너뛰지 않는다.
        ([], set(_SCOPED)),
        (None, set(_SCOPED)),
    ],
)
def test_scope_output(
    files: list[str] | None,
    expected: set[str],
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(ci_scope, "changed_files", lambda: files)
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "out"))
    assert ci_scope.main(list(_SCOPED)) == 0
    assert (tmp_path / "out").read_text(encoding="utf-8").splitlines() == [
        f"{name}={'true' if name in expected else 'false'}" for name in _SCOPED
    ]


def test_changed_files_reads_the_merge_commit(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def git(*args: str) -> None:
        identity = ("-c", "user.name=t", "-c", "user.email=t@example.invalid")
        subprocess.run(  # noqa: S603
            ["git", *identity, *args],  # noqa: S607
            cwd=tmp_path,
            check=True,
            capture_output=True,
        )

    git("init", "-b", "main")
    (tmp_path / "old.txt").write_text("같은 내용\n" * 20, encoding="utf-8")
    git("add", "old.txt")
    git("commit", "-m", "base")
    monkeypatch.chdir(tmp_path)
    monkeypatch.setenv("GITHUB_BASE_REF", "main")
    assert ci_scope.changed_files() is None

    git("switch", "-c", "pr")
    git("mv", "old.txt", "new.txt")
    git("commit", "-m", "rename")
    git("switch", "main")
    (tmp_path / "main-only.txt").write_text("main\n", encoding="utf-8")
    git("add", "main-only.txt")
    git("commit", "-m", "main")
    git("merge", "--no-ff", "-m", "merge", "pr")
    assert ci_scope.changed_files() == ["new.txt", "old.txt"]
    # 다른 branch에 쌓은 PR은 줄이지 않는다.
    for base in ("claude/other", ""):
        monkeypatch.setenv("GITHUB_BASE_REF", base)
        assert ci_scope.changed_files() is None


def test_gate_calls_and_needs_every_workflow() -> None:
    document = _load("aggregate-ci")
    # ready로 바꿀 때 전체가 다시 돌지 않도록 기본 이벤트만 받는다. draft도 판정한다.
    assert document["on"] == {"pull_request": None}
    assert document["permissions"] == {"contents": "read"}
    jobs = document["jobs"]
    assert set(jobs) == {"changes", *_CALLED, "aggregate", "gate"}
    for name in _SCOPED:
        assert jobs[name] == {
            "needs": "changes",
            "if": f"needs.changes.outputs.{name} == 'true'",
            "uses": f"./.github/workflows/{name}.yml",
        }
    for name in _ALWAYS:
        assert jobs[name] == {"uses": f"./.github/workflows/{name}.yml"}
        on = _load(name)["on"]
        assert "workflow_call" in on
        assert "pull_request" not in on
    assert jobs["changes"]["outputs"] == {
        name: f"${{{{ steps.scope.outputs.{name} }}}}" for name in _SCOPED
    }
    assert jobs["changes"]["steps"][-1]["run"] == f"python3 scripts/ci_scope.py {' '.join(_SCOPED)}"
    old = jobs["aggregate"]
    assert old["name"] == "Aggregate CI gate"
    assert old["needs"] == ["changes", *_CALLED]
    assert old["if"] == "${{ !cancelled() }}"
    gate = jobs["gate"]
    # 이름이 바뀌면 필수 검사가 결과를 받지 못한다.
    assert "name" not in gate
    assert gate["needs"] == ["changes", *_CALLED, "aggregate"]
    assert gate["if"] == "${{ !cancelled() }}"
    (step,) = gate["steps"]
    assert set(step) == {"uses", "with"}
    assert re.fullmatch(
        r"digitie/kor-travel-common/\.github/actions/gate@[0-9a-f]{40}", step["uses"]
    )
    assert step["with"] == {
        "needs": "${{ toJSON(needs) }}",
        "skippable": "".join(f"{name}: {name}\n" for name in _SCOPED),
    }


def _gate(needs: dict[str, dict[str, object]]) -> bool:
    (step,) = _load("aggregate-ci")["jobs"]["aggregate"]["steps"]
    assert step["env"] == {"NEEDS": "${{ toJSON(needs) }}"}
    assert step["shell"] == "python"
    result = subprocess.run(  # noqa: S603
        [sys.executable, "-c", step["run"]],
        env={**os.environ, "NEEDS": json.dumps(needs), "PYTHONIOENCODING": "utf-8"},
        capture_output=True,
    )
    assert b"Traceback" not in result.stderr, result.stderr
    return result.returncode == 0


def _needs(scope: str = "true") -> dict[str, dict[str, object]]:
    needs: dict[str, dict[str, object]] = {
        name: {"result": "success", "outputs": {}} for name in _CALLED
    }
    needs["changes"] = {"result": "success", "outputs": dict.fromkeys(_SCOPED, scope)}
    return needs


@pytest.mark.parametrize("name", ["changes", *_CALLED])
@pytest.mark.parametrize("result", ["success", "failure", "cancelled", "skipped"])
@pytest.mark.parametrize("scope", ["true", "false", ""])
def test_gate_passes_only_success_or_a_justified_skip(name: str, result: str, scope: str) -> None:
    needs = _needs(scope)
    needs[name]["result"] = result
    justified = result == "skipped" and scope == "false" and name in _SCOPED
    assert _gate(needs) is (result == "success" or justified)


def test_gate_passes_a_docs_only_pull_request_and_blocks_when_changes_dies() -> None:
    needs = _needs("false")
    for name in _SCOPED:
        needs[name]["result"] = "skipped"
    assert _gate(needs)
    needs["changes"] = {"result": "failure", "outputs": {}}
    assert not _gate(needs)
