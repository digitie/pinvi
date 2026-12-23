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

_STEP_CONDITIONS = {
    None,
    # 나눈 화면 시험이 자기 몫만 돈다. 모두 도는지는 아래 이름의 시험이 본다.
    # test_ci_shard_checks.py::test_every_web_playwright_step_belongs_to_one_shard
    "matrix.suite == 'mocked'",
    "matrix.suite == 'canvas'",
    # 검사가 아니라 자료를 올린다.
    "failure()",
    "inputs.store_integration_durations",
}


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

    # GitHub은 .yaml도 읽는다. 위 시험들은 .yml만 보므로 하나로 정한다.
    assert not list(_WORKFLOWS.glob("*.yaml"))
    names = [p.stem for p in _WORKFLOWS.glob("*.yml")]
    found = {name for name in names if "pull_request" in _load(name)["on"]}
    assert found == {"aggregate-ci", *_ADVISORY}
    assert not [name for name in names if "pull_request_target" in _load(name)["on"]]


def test_required_check_names_belong_to_one_job() -> None:
    """같은 이름의 검사가 둘이면 엉뚱한 성공이 필수 검사를 채운다."""

    owners = [
        (path.name, job_id)
        for path in _WORKFLOWS.glob("*.yml")
        for job_id, job in _load(path.stem)["jobs"].items()
        if {job_id, job.get("name")} & {"gate", "Aggregate CI gate"}
    ]
    assert owners == [("aggregate-ci.yml", "aggregate"), ("aggregate-ci.yml", "gate")]


@pytest.mark.parametrize("name", _CALLED)
def test_called_jobs_are_not_skipped_on_pull_requests(name: str) -> None:
    """부른 workflow 안에서 건너뛴 job은 gate에 보이지 않는다. PR에서 안 도는 것은 이름을 적는다."""

    skipped = {"contract-staleness"} if name == "api" else set()
    for job_id, job in _load(name)["jobs"].items():
        if job_id in skipped:
            continue
        assert job.get("if") in (None, "github.event_name != 'schedule'"), job_id
        assert "continue-on-error" not in job, job_id
        for step in job.get("steps", []):
            assert "continue-on-error" not in step, (job_id, step)
            # 조건이 붙은 step은 건너뛰어도 job이 성공이다. 새 조건은 이유를 확인하고 더한다.
            assert step.get("if") in _STEP_CONDITIONS, (job_id, step)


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
        # 화면 시험이 모바일 소스를 읽는다.
        (["apps/mobile/src/a.ts"], {"web", "mobile"}),
        (["scripts/verify-node-modules-lock.mjs"], {"web"}),
        (["apps/api/app/main.py"], {"api"}),
        # ETL 시험이 운영 콘솔 조회와 등록부를 읽는다.
        (["apps/api/app/services/ops_dagster.py"], {"api", "etl"}),
        (["apps/api/app/services/ops_registry.py"], {"api", "etl"}),
        (["scripts/m05_hotswap_topology.sql"], {"api"}),
        # API 시험이 읽는 다른 앱의 파일과 문서.
        (["apps/etl/workspace.yaml"], {"api", "etl"}),
        (["apps/etl/pyproject.toml"], {"api", "etl"}),
        (["apps/web/playwright.live-mutating.config.ts"], {"api", "web"}),
        (
            ["apps/web/e2e/admin-feature-reference-reconciliations-live-mutating.live.ts"],
            {"api", "web"},
        ),
        (["apps/web/tests/fixtures/detail-card-golden.json"], {"api", "web"}),
        (["apps/web/lib/legalDocs.ts"], {"api", "web"}),
        (["docs/legal/privacy-policy.md"], {"api", "web"}),
        (["docs/runbooks/admin-live-e2e.md"], {"api"}),
        (["docs/runbooks/v100-live-gate.md"], {"api"}),
        (["docs/runbooks/rest-area-identity-remap.md"], {"api"}),
        (["scripts/generate_m05_pair_contract.py"], {"api"}),
        (["infra/nginx/Dockerfile"], {"api"}),
        (["scripts/tests/test_container_base_images.py"], {"api"}),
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
    monkeypatch.setenv("GITHUB_BASE_REF", "main")
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "out"))
    assert ci_scope.main(list(_SCOPED)) == 0
    assert (tmp_path / "out").read_text(encoding="utf-8").splitlines() == [
        *(f"{name}={'true' if name in expected else 'false'}" for name in _SCOPED),
        "base-branch=false",
    ]


@pytest.mark.parametrize("base", ["claude/other", ""])
def test_stacked_pull_request_runs_everything_and_reports_its_base(
    base: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("GITHUB_BASE_REF", base)
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "out"))
    assert ci_scope.main(list(_SCOPED)) == 0
    assert (tmp_path / "out").read_text(encoding="utf-8").splitlines() == [
        *(f"{name}=true" for name in _SCOPED),
        "base-branch=true",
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
    # 최상위 env와 defaults는 gate의 판정까지 바꾼다.
    assert set(document) == {"name", "on", "permissions", "concurrency", "jobs"}
    jobs = document["jobs"]
    assert set(jobs) == {"changes", "base-branch", *_CALLED, "aggregate", "gate"}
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
        name: f"${{{{ steps.scope.outputs.{name} }}}}" for name in (*_SCOPED, "base-branch")
    }
    assert set(jobs["changes"]) == {"runs-on", "timeout-minutes", "outputs", "steps"}
    checkout, scope = jobs["changes"]["steps"]
    # ref를 주면 merge commit이 아니라 PR head를 받아, 마지막 커밋만 비교하게 된다.
    assert re.fullmatch(r"actions/checkout@[0-9a-f]{40}", checkout.pop("uses"))
    assert checkout == {"with": {"fetch-depth": 2, "persist-credentials": False}}
    assert scope == {"id": "scope", "run": f"python3 scripts/ci_scope.py {' '.join(_SCOPED)}"}
    # 키를 모두 비교한다. continue-on-error가 붙으면 막지 못해도 통과로 보인다.
    common = {"needs", "if", "runs-on", "timeout-minutes", "steps"}
    base = jobs["base-branch"]
    assert set(base) == common
    assert base["needs"] == "changes"
    assert base["if"] == "needs.changes.outputs.base-branch == 'true'"
    (step,) = base["steps"]
    assert set(step) == {"run"}
    message, last = step["run"].splitlines()
    assert re.fullmatch(r'echo "::error::[^"$`]+"', message)
    assert last == "exit 1"
    old = jobs["aggregate"]
    assert set(old) == {"name", *common}
    assert old["name"] == "Aggregate CI gate"
    assert old["needs"] == ["changes", "base-branch", *_CALLED]
    assert old["if"] == "${{ !cancelled() }}"
    gate = jobs["gate"]
    # 이름이 바뀌면 필수 검사가 결과를 받지 못한다.
    assert set(gate) == common
    assert gate["needs"] == ["changes", "base-branch", *_CALLED, "aggregate"]
    assert gate["if"] == "${{ !cancelled() }}"
    (step,) = gate["steps"]
    assert set(step) == {"uses", "with"}
    assert re.fullmatch(
        r"digitie/kor-travel-common/\.github/actions/gate@[0-9a-f]{40}", step["uses"]
    )
    assert step["with"] == {
        "needs": "${{ toJSON(needs) }}",
        "skippable": "".join(f"{name}: {name}\n" for name in ("base-branch", *_SCOPED)),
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
    outputs = {**dict.fromkeys(_SCOPED, scope), "base-branch": "false"}
    needs["changes"] = {"result": "success", "outputs": outputs}
    needs["base-branch"] = {"result": "skipped", "outputs": {}}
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


def test_gate_blocks_a_stacked_pull_request_even_when_every_check_passes() -> None:
    needs = _needs()
    needs["changes"]["outputs"]["base-branch"] = "true"  # type: ignore[index]
    needs["base-branch"]["result"] = "failure"
    assert not _gate(needs)
