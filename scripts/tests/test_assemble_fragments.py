"""journal·CHANGELOG 조각 접기(`scripts/assemble_fragments.py`, `docs/tasks-rule.md` §11)."""

from __future__ import annotations

import importlib.util
import os
import subprocess
import sys
from pathlib import Path
from types import ModuleType

import pytest

ROOT = Path(__file__).resolve().parents[2]


def _load() -> ModuleType:
    path = ROOT / "scripts" / "assemble_fragments.py"
    spec = importlib.util.spec_from_file_location("assemble_fragments", path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    # dataclass가 자기 모듈을 sys.modules에서 찾는다.
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


af = _load()

CHANGELOG_BASE = (
    "# 변경 이력\n\n## 개발 중 — 묶음\n\n- 옛 변경\n\n## 2026-01-01 — 지난 묶음\n\n- 더 옛 변경\n"
)


def _git(repo: Path, *args: str, when: int | None = None) -> str:
    env = {
        **os.environ,
        "GIT_AUTHOR_NAME": "t",
        "GIT_AUTHOR_EMAIL": "t@example.invalid",
        "GIT_COMMITTER_NAME": "t",
        "GIT_COMMITTER_EMAIL": "t@example.invalid",
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_NOSYSTEM": "1",
    }
    if when is not None:
        env["GIT_AUTHOR_DATE"] = env["GIT_COMMITTER_DATE"] = f"@{when} +0000"
    return subprocess.run(
        ["git", "-C", str(repo), *args], check=True, capture_output=True, text=True, env=env
    ).stdout


def _write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(text.encode("utf-8"))


@pytest.fixture
def repo(tmp_path: Path) -> Path:
    _git(tmp_path, "init", "-q", "-b", "main")
    _write(tmp_path / "docs/journal.md", "## 2026-01-01 (claude) — 옛 항목\n\n- 본문\n")
    _write(tmp_path / "CHANGELOG.md", CHANGELOG_BASE)
    _write(tmp_path / "docs/journal.d/README.md", "# 조각 디렉터리\n")
    _git(tmp_path, "add", "-A")
    _git(tmp_path, "commit", "-q", "-m", "base", when=1_000)
    return tmp_path


def _branch_with_fragment(repo: Path, branch: str, name: str, body: str, when: int) -> None:
    _git(repo, "checkout", "-q", "-b", branch, "main")
    _write(repo / "docs/journal.d" / name, body)
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "-m", branch, when=when)
    _git(repo, "checkout", "-q", "main")


def _merge(repo: Path, branch: str, when: int) -> None:
    _git(repo, "merge", "-q", "--no-ff", "-m", f"merge {branch}", branch, when=when)


def test_fragments_fold_newest_merge_first_regardless_of_name_or_branch_time(
    repo: Path,
) -> None:
    # a는 브랜치 커밋이 더 늦지만 먼저 머지됐다; z는 이름이 뒤지만 나중에 머지됐다.
    _branch_with_fragment(repo, "a", "a.md", "## 2026-02-01 (claude) — A\n\n- a\n", when=5_000)
    _branch_with_fragment(repo, "z", "z.md", "## 2026-02-02 (codex) — Z\n", when=2_000)
    _merge(repo, "a", when=6_000)
    _merge(repo, "z", when=7_000)
    # squash 머지(PinVi 기본)에 해당하는 first-parent 직접 커밋도 같은 규칙.
    _write(repo / "docs/journal.d/m.md", "## 2026-02-03 (claude) — M\n")
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "-m", "squash m", when=6_500)

    fragments = af.collect(repo, af.TARGETS["journal"])
    assert [f.name for f in fragments] == ["z.md", "m.md", "a.md"]
    assert [f.merged_at for f in fragments] == [7_000, 6_500, 6_000]

    assert af.main(["--apply", "--base", "main"], root=repo) == 0
    journal = (repo / "docs/journal.md").read_text(encoding="utf-8")
    assert journal == (
        "## 2026-02-02 (codex) — Z\n\n## 2026-02-03 (claude) — M\n\n"
        "## 2026-02-01 (claude) — A\n\n- a\n\n"
        "## 2026-01-01 (claude) — 옛 항목\n\n- 본문\n"
    )
    remaining = sorted(p.name for p in (repo / "docs/journal.d").iterdir())
    assert remaining == ["README.md"]
    # CHANGELOG 조각이 없으면 건드리지 않는다.
    assert (repo / "CHANGELOG.md").read_text(encoding="utf-8") == CHANGELOG_BASE


def test_uncommitted_fragment_is_newest_and_ties_break_by_name(repo: Path) -> None:
    _git(repo, "checkout", "-q", "-b", "two", "main")
    _write(repo / "docs/journal.d/b.md", "## 2026-02-01 (claude) — B\n")
    _write(repo / "docs/journal.d/a.md", "## 2026-02-01 (claude) — A\n")
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "-m", "two", when=3_000)
    _git(repo, "checkout", "-q", "main")
    _merge(repo, "two", when=4_000)
    _write(repo / "docs/journal.d/zz-local.md", "## 2026-02-02 (claude) — LOCAL\n")

    names = [f.name for f in af.collect(repo, af.TARGETS["journal"])]
    assert names == ["zz-local.md", "a.md", "b.md"]


def test_renamed_fragment_uses_the_merge_that_brought_it_in(repo: Path) -> None:
    _write(repo / "docs/journal.d/old.md", "## 2026-02-01 (claude) — OLD\n")
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "-m", "old", when=2_000)
    _git(repo, "mv", "docs/journal.d/old.md", "docs/journal.d/new.md")
    _git(repo, "commit", "-q", "-m", "rename", when=3_000)

    [fragment] = af.collect(repo, af.TARGETS["journal"])
    assert (fragment.name, fragment.merged_at) == ("new.md", 3_000)


def test_changelog_bullets_fold_under_the_dev_section_newest_first(repo: Path) -> None:
    _write(repo / "changelog.d/x.md", "- 옛 조각\n")
    _git(repo, "add", "-A")
    _git(repo, "commit", "-q", "-m", "x", when=2_000)
    _write(repo / "changelog.d/y.md", "\n- 새 조각 첫째\n- 새 조각 둘째\n\n")

    assert af.main(["--apply", "--base", "main"], root=repo) == 0
    assert (repo / "CHANGELOG.md").read_text(encoding="utf-8") == (
        "# 변경 이력\n\n## 개발 중 — 묶음\n\n"
        "- 새 조각 첫째\n- 새 조각 둘째\n- 옛 조각\n- 옛 변경\n\n"
        "## 2026-01-01 — 지난 묶음\n\n- 더 옛 변경\n"
    )
    assert not (repo / "changelog.d/x.md").exists()
    assert not (repo / "changelog.d/y.md").exists()


@pytest.mark.parametrize(
    ("document", "expected"),
    [
        # 개발 중 절이 비어 다음 절이 바로 오면 사이에 빈 줄을 둔다.
        (
            "# 변경 이력\n\n## 개발 중 — 새 묶음\n\n## 2026-01-01 — 옛\n",
            "# 변경 이력\n\n## 개발 중 — 새 묶음\n\n- new\n\n## 2026-01-01 — 옛\n",
        ),
        ("## 개발 중 — x\n", "## 개발 중 — x\n\n- new\n"),
        ("﻿# T\n\n## 개발 중 — x\n- old\n", "# T\n\n## 개발 중 — x\n\n- new\n- old\n"),
    ],
)
def test_assemble_changelog_places_bullets_at_the_top_of_the_dev_section(
    document: str, expected: str
) -> None:
    assert af.assemble_changelog(document, "- new\n") == expected


def test_changelog_without_a_leading_dev_section_is_refused(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _write(repo / "CHANGELOG.md", "# 변경 이력\n\n## 2026-01-01 — 릴리스\n\n- x\n")
    _write(repo / "changelog.d/c.md", "- c\n")
    _write(repo / "docs/journal.d/j.md", "## 2026-02-01 (claude) — J\n")
    before = (repo / "docs/journal.md").read_bytes()

    assert af.main(["--apply", "--base", "main"], root=repo) == 1
    assert "개발 중" in capsys.readouterr().err
    # 하나라도 실패하면 아무것도 쓰지 않는다(journal도 그대로).
    assert (repo / "docs/journal.md").read_bytes() == before
    assert (repo / "docs/journal.d/j.md").exists()
    assert (repo / "changelog.d/c.md").exists()


@pytest.mark.parametrize(
    ("name", "body", "needle"),
    [
        ("bad name.md", "## 2026-02-01 (claude) — x\n", "이름"),
        ("x.md", "본문만\n", "첫 줄"),
        ("x.md", "## 제목만\n", "첫 줄"),
        ("x.md", "", "비어"),
        ("x.md", "## 2026-02-01 (claude) — x\n# 제목\n", "'# '"),
        ("x.md", "## 2026-02-01 (claude) — x\n<<<<<<< HEAD\n", "충돌"),
        ("x.md", "## 2026-02-01 (claude) — x\r\n", "LF"),
        ("x.md", "﻿## 2026-02-01 (claude) — x\n", "BOM"),
    ],
)
def test_invalid_journal_fragment_is_rejected(
    repo: Path, name: str, body: str, needle: str, capsys: pytest.CaptureFixture[str]
) -> None:
    _write(repo / "docs/journal.d" / name, body)
    before = (repo / "docs/journal.md").read_bytes()

    assert af.main(["--check"], root=repo) == 1
    assert af.main(["--apply", "--base", "main"], root=repo) == 1
    assert needle in capsys.readouterr().err
    assert (repo / "docs/journal.md").read_bytes() == before
    assert (repo / "docs/journal.d" / name).exists()


@pytest.mark.parametrize(
    ("body", "needle"),
    [
        ("## 2026-02-01 — 제목\n\n- x\n", "불릿"),
        ("- x\n### 소제목\n", "제목 금지"),
        ("- x\n\n- y\n", "빈 줄"),
    ],
)
def test_invalid_changelog_fragment_is_rejected(
    repo: Path, body: str, needle: str, capsys: pytest.CaptureFixture[str]
) -> None:
    _write(repo / "changelog.d/x.md", body)

    assert af.main(["--check"], root=repo) == 1
    assert needle in capsys.readouterr().err
    assert (repo / "CHANGELOG.md").read_text(encoding="utf-8") == CHANGELOG_BASE


def test_print_shows_pending_block_without_writing(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _write(repo / "docs/journal.d/p.md", "\n## 2026-02-01 (claude) — P\n\n- p\n\n\n")
    before = (repo / "docs/journal.md").read_bytes()

    assert af.main(["--print", "journal", "--base", "main"], root=repo) == 0
    assert capsys.readouterr().out == "## 2026-02-01 (claude) — P\n\n- p\n\n"
    assert (repo / "docs/journal.md").read_bytes() == before


@pytest.mark.parametrize(
    ("document", "expected"),
    [
        ("# T\n\n## old\n", "# T\n\n## new\n\n## old\n"),
        ("# T\n## old\n", "# T\n\n## new\n\n## old\n"),
        ("# T\n", "# T\n\n## new\n\n"),
        ("## old\n", "## new\n\n## old\n"),
        ("\n\n## old\n", "## new\n\n## old\n"),
        # 머리 BOM 뒤의 제목도 제목으로 본다(BOM은 떨어진다).
        ("﻿# T\n\n## old\n", "# T\n\n## new\n\n## old\n"),
    ],
)
def test_assemble_journal_keeps_a_leading_h1_on_top(document: str, expected: str) -> None:
    assert af.assemble_journal(document, "## new\n\n") == expected


def test_apply_refuses_a_fold_branch_with_a_sync_merge(
    repo: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _git(repo, "checkout", "-q", "-b", "fold", "main")
    _branch_with_fragment(repo, "a", "a.md", "## 2026-02-01 (claude) — A\n", when=2_000)
    _merge(repo, "a", when=3_000)  # main에 새 머지
    _git(repo, "checkout", "-q", "fold")
    _git(repo, "merge", "-q", "--no-ff", "-m", "sync", "main", when=4_000)

    assert af.main(["--apply", "--base", "main"], root=repo) == 1
    assert "동기화 merge" in capsys.readouterr().err
    assert (repo / "docs/journal.d/a.md").exists()
    # 읽기 전용 모드는 경고만 하고 보여 준다.
    assert af.main(["--print", "journal", "--base", "main"], root=repo) == 0
    captured = capsys.readouterr()
    assert captured.out == "## 2026-02-01 (claude) — A\n\n"
    assert "경고" in captured.err


def test_apply_refuses_a_shallow_clone_and_a_missing_base(
    repo: Path, tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    _branch_with_fragment(repo, "a", "a.md", "## 2026-02-01 (claude) — A\n", when=2_000)
    _merge(repo, "a", when=3_000)
    shallow = tmp_path / "shallow"
    _git(tmp_path, "clone", "-q", "--depth", "1", repo.as_uri(), str(shallow))

    assert af.main(["--apply", "--base", "origin/main"], root=shallow) == 1
    assert "shallow" in capsys.readouterr().err
    assert af.main(["--apply", "--base", "no-such-ref"], root=repo) == 1
    assert "no-such-ref" in capsys.readouterr().err
