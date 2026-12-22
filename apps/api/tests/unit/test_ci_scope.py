"""`aggregate-ci.yml`이 부르는 workflow와 `scripts/ci_scope.py`의 판정을 묶는다.

`Aggregate CI gate`는 유일한 필수 검사다. 부른 workflow가 빠지거나, 필요 없다는 판정 없이 건너뛴
것이 통과하면 실패한 검사를 달고 병합된다.
"""

from __future__ import annotations

import importlib.util
import itertools
import os
import subprocess
from pathlib import Path

import pytest
import yaml

_ROOT = Path(__file__).resolve().parents[4]
_WORKFLOWS = _ROOT / ".github/workflows"
_SPEC = importlib.util.spec_from_file_location("ci_scope", _ROOT / "scripts/ci_scope.py")
assert _SPEC is not None and _SPEC.loader is not None
ci_scope = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(ci_scope)

_CALLED = ("web", "mobile")


def _load(name: str) -> dict:  # type: ignore[type-arg]
    document: dict = yaml.safe_load(  # type: ignore[type-arg]
        (_WORKFLOWS / f"{name}.yml").read_text(encoding="utf-8")
    )
    # YAML 1.1은 맨 키 `on`을 True로 읽는다.
    document["on"] = document.pop(True)
    return document


@pytest.mark.parametrize("name", _CALLED)
def test_push_paths_are_the_only_list_and_are_read_exactly(name: str) -> None:
    on = _load(name)["on"]
    assert set(on) == {"workflow_call", "push"}, "PR 조건은 push paths가 겸한다"
    text = (_WORKFLOWS / f"{name}.yml").read_text(encoding="utf-8")
    assert ci_scope.push_paths(text) == on["push"]["paths"]
    # 판정과 배선을 바꾸면 불리는 쪽도 돌아야 한다.
    for path in ("scripts/ci_scope.py", ".github/workflows/aggregate-ci.yml"):
        assert path in on["push"]["paths"]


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
        (["docs/a.md"], ["web=false", "mobile=false"]),
        (["docs/a.md", "apps/web/src/a.ts"], ["web=true", "mobile=false"]),
        (["packages/schemas/src/a.ts"], ["web=true", "mobile=true"]),
        # 종전에는 mobile.yml만 돌고 집계 job은 기다리지 않던 경로다.
        (["scripts/mobile-eas-pre-install.sh"], ["web=false", "mobile=true"]),
        # 바뀐 파일을 알 수 없으면 건너뛰지 않는다.
        ([], ["web=true", "mobile=true"]),
        (None, ["web=true", "mobile=true"]),
    ],
)
def test_scope_output(
    files: list[str] | None,
    expected: list[str],
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(ci_scope, "changed_files", lambda: files)
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "out"))
    assert ci_scope.main(list(_CALLED)) == 0
    assert (tmp_path / "out").read_text(encoding="utf-8").splitlines() == expected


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


def test_gate_calls_and_needs_every_workflow() -> None:
    document = _load("aggregate-ci")
    # ready로 바꿀 때 전체가 다시 돌지 않도록 기본 이벤트만 받는다. draft도 판정한다.
    assert document["on"] == {"pull_request": None}
    jobs = document["jobs"]
    for name in _CALLED:
        assert jobs[name] == {
            "needs": "changes",
            "if": f"needs.changes.outputs.{name} == 'true'",
            "uses": f"./.github/workflows/{name}.yml",
        }
        assert jobs["changes"]["outputs"][name] == f"${{{{ steps.scope.outputs.{name} }}}}"
    assert jobs["changes"]["steps"][-1]["run"] == f"python3 scripts/ci_scope.py {' '.join(_CALLED)}"
    gate = jobs["aggregate"]
    assert gate["name"] == "Aggregate CI gate"
    assert gate["needs"] == ["changes", *_CALLED]
    assert gate["if"] == "always()"


_RESULTS = ("success", "failure", "cancelled", "skipped")


@pytest.mark.parametrize("changes", _RESULTS)
def test_gate_passes_only_success_or_a_justified_skip(changes: str) -> None:
    step = _load("aggregate-ci")["jobs"]["aggregate"]["steps"][0]
    assert set(step["env"]) == {"CHANGES", "WEB", "MOBILE"}
    states = [f"{needed}/{result}" for needed in ("true", "false", "") for result in _RESULTS]
    good = {"true/success", "false/skipped"}
    for web, mobile in itertools.product(states, repeat=2):
        if web not in good and mobile not in good and web != mobile:
            continue  # 둘 다 나쁜 조합은 대표만 본다.
        result = subprocess.run(  # noqa: S603
            ["bash", "-e", "-c", step["run"]],  # noqa: S607
            env={**os.environ, "CHANGES": changes, "WEB": web, "MOBILE": mobile},
            capture_output=True,
        )
        expected = changes == "success" and web in good and mobile in good
        assert (result.returncode == 0) is expected, (changes, web, mobile)
