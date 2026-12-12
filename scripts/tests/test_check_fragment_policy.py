"""PR diff의 조각 규칙 게이트(`scripts/check_fragment_policy.py`, `docs/tasks-rule.md` §11)."""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from types import ModuleType

ROOT = Path(__file__).resolve().parents[2]


def _load() -> ModuleType:
    path = ROOT / "scripts" / "check_fragment_policy.py"
    spec = importlib.util.spec_from_file_location("check_fragment_policy", path)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


policy = _load()
Stat = policy.LineStat
JOURNAL = "docs/journal.md"
CHANGELOG = "CHANGELOG.md"
RESUME = "docs/resume.md"


def test_ordinary_pr_adding_fragments_passes() -> None:
    changes = [
        ("A", "docs/journal.d/feat-x.md"),
        ("A", "changelog.d/feat-x.md"),
        ("M", "apps/api/app/main.py"),
        ("M", "docs/journal.d/README.md"),
    ]
    assert policy.violations(changes, {}) == []


def test_modifying_a_fragment_already_on_main_is_rejected() -> None:
    problems = policy.violations([("M", "docs/journal.d/feat-x.md")], {})
    assert len(problems) == 1
    assert "새 이름" in problems[0]
    assert policy.violations([("M", "changelog.d/feat-x.md")], {})


def test_new_journal_entries_are_rejected_but_body_fixes_pass() -> None:
    journal = policy.violations([("M", JOURNAL)], {JOURNAL: Stat(added_headings=1)})
    assert journal
    assert "journal.d" in journal[0]
    # 옛 항목 본문 정정(제목 추가 없음)은 막지 않는다.
    assert policy.violations([("M", JOURNAL)], {JOURNAL: Stat(added_bullets=2)}) == []


def test_new_changelog_bullets_are_rejected_but_rewording_and_release_cut_pass() -> None:
    added = policy.violations([("M", CHANGELOG)], {CHANGELOG: Stat(added_bullets=1)})
    assert added
    assert "changelog.d" in added[0]
    # 기존 불릿 문구 정정: 한 줄 빼고 한 줄 더함.
    reworded = Stat(added_bullets=1, deleted_bullets=1)
    assert policy.violations([("M", CHANGELOG)], {CHANGELOG: reworded}) == []
    # 릴리스 절 자르기: `## ` 제목만 더함.
    cut = Stat(added_headings=1)
    assert policy.violations([("M", CHANGELOG)], {CHANGELOG: cut}) == []


def test_new_resume_blocks_are_rejected_but_section_edits_pass() -> None:
    blocks = policy.violations([("M", RESUME)], {RESUME: Stat(added_headings=1, added_bullets=2)})
    assert blocks
    assert "다음:" in blocks[0]
    edits = Stat(added_bullets=3, deleted_bullets=1)
    assert policy.violations([("M", RESUME)], {RESUME: edits}) == []


def test_fold_pr_may_add_entries_to_all_canonicals() -> None:
    changes = [
        ("D", "docs/journal.d/feat-x.md"),
        ("D", "changelog.d/feat-x.md"),
        ("M", JOURNAL),
        ("M", CHANGELOG),
        ("M", RESUME),
    ]
    stats = {
        JOURNAL: Stat(added_headings=2),
        CHANGELOG: Stat(added_bullets=3),
        RESUME: Stat(added_headings=1),
    }
    assert policy.violations(changes, stats) == []


def test_fold_exemption_needs_a_pure_fold_diff() -> None:
    # 조각을 지우면서 다른 파일도 바꾸면 접기 PR이 아니다 — 삭제도, 정본 제목 추가도 위반.
    changes = [
        ("D", "docs/journal.d/feat-x.md"),
        ("M", JOURNAL),
        ("M", "apps/api/app/main.py"),
    ]
    problems = policy.violations(changes, {JOURNAL: Stat(added_headings=1)})
    assert any("접기 PR이 아닌데 조각을 지웠다" in problem for problem in problems)
    assert any(problem.startswith(JOURNAL) for problem in problems)


def test_non_fold_pr_deleting_a_fragment_is_rejected() -> None:
    problems = policy.violations(
        [("D", "docs/journal.d/feat-x.md"), ("A", "docs/journal.d/mine.md"), ("M", "x.py")],
        {},
    )
    assert len(problems) == 1
    assert "조각을 지웠다" in problems[0]


def test_readme_and_nested_paths_are_not_fragments() -> None:
    assert not policy.is_fragment("docs/journal.d/README.md")
    assert not policy.is_fragment("docs/journal.d/sub/x.md")
    assert not policy.is_fragment("docs/journal.d/x.txt")
    assert policy.is_fragment("changelog.d/x.md")
    # README 삭제는 접기로 치지 않는다.
    assert policy.violations(
        [("D", "docs/journal.d/README.md"), ("M", JOURNAL)], {JOURNAL: Stat(added_headings=1)}
    )


def test_patch_stat_counts_only_hunk_lines() -> None:
    patch = (
        "diff --git a/CHANGELOG.md b/CHANGELOG.md\n"
        "--- a/CHANGELOG.md\n"
        "+++ b/CHANGELOG.md\n"
        "@@ -5,1 +5,3 @@\n"
        "-- 옛 문구\n"
        "+- 고친 문구\n"
        "+- 새 불릿\n"
        "+## 2026-02-01 — 절\n"
        "+  - 하위 불릿은 세지 않는다\n"
    )
    assert policy.patch_stat(patch) == Stat(added_headings=1, added_bullets=2, deleted_bullets=1)
    assert policy.patch_stat("") == Stat()


def test_name_status_z_parsing_keeps_unusual_paths_verbatim() -> None:
    output = "M\0docs/journal.md\0A\0docs/journal.d/한글 이름.md\0D\0changelog.d/x.md\0"
    assert policy.parse_name_status_z(output) == [
        ("M", "docs/journal.md"),
        ("A", "docs/journal.d/한글 이름.md"),
        ("D", "changelog.d/x.md"),
    ]
    assert policy.parse_name_status_z("") == []
