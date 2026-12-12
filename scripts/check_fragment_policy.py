#!/usr/bin/env python3
"""PR이 journal·CHANGELOG·resume 정본 대신 조각을 쓰는지 본다(`docs/tasks-rule.md` §11.1·§11.5).

`base...HEAD`(merge-base부터 PR까지) diff에서 다음을 거절한다.

1. main에 이미 있는 조각을 고친 것(`M`) — 접기 PR이 그 파일을 지우면 modify/delete 충돌이 나고,
   고친 내용은 옛 머지 시각 자리에 접힌다. 같은 브랜치의 후속 PR도 새 이름 조각을 더한다.
2. 접기 PR이 아닌데 조각을 지운 것(`D`) — 남의 조각을 접지 않고 잃는다.
3. `docs/journal.md`에 **항목 제목 줄(`## `)을 더한 것** — 새 항목은 `docs/journal.d/` 조각으로 쓴다.
4. `CHANGELOG.md`에 **불릿(`- `)을 순증가시킨 것** — 새 변경은 `changelog.d/` 조각으로 쓴다.
   기존 불릿 문구 정정(한 줄 빼고 한 줄 더함)이나 릴리스 절 자르기(`## ` 제목만 더함)는 막지 않는다.
5. `docs/resume.md`에 **`## ` 제목 줄을 더한 것** — PR별 "다음 한 작업" 블록은 쓰지 않는다(§11.3).
   기존 절 본문 고치기는 막지 않는다.

예외 — **접기 PR** = 조각을 하나 이상 지우고, diff의 모든 경로가 `docs/journal.md`·`CHANGELOG.md`·
`docs/resume.md`·지운 조각뿐인 PR: 위 3·4·5를 모두 허용한다.

    python3 scripts/check_fragment_policy.py origin/main
"""

from __future__ import annotations

import re
import subprocess
import sys
from collections.abc import Iterable, Mapping
from dataclasses import dataclass

FRAGMENT_DIRS = ("docs/journal.d/", "changelog.d/")
JOURNAL = "docs/journal.md"
CHANGELOG = "CHANGELOG.md"
RESUME = "docs/resume.md"
CANONICALS = (JOURNAL, CHANGELOG, RESUME)
_HEADING = re.compile(r"^## ")
_BULLET = re.compile(r"^- ")


@dataclass(frozen=True)
class LineStat:
    added_headings: int = 0
    added_bullets: int = 0
    deleted_bullets: int = 0


def is_fragment(path: str) -> bool:
    for directory in FRAGMENT_DIRS:
        name = path.removeprefix(directory)
        if name != path and "/" not in name and name.endswith(".md") and name != "README.md":
            return True
    return False


def is_fold(changes: list[tuple[str, str]]) -> bool:
    deleted = [path for status, path in changes if status == "D" and is_fragment(path)]
    allowed = set(CANONICALS)
    return bool(deleted) and all(
        path in allowed or (status == "D" and is_fragment(path)) for status, path in changes
    )


def patch_stat(patch: str) -> LineStat:
    """`git diff -U0` 출력에서 더한 `## ` 제목과 더하고/뺀 최상위 불릿 수."""
    headings = added = deleted = 0
    in_hunk = False
    for line in patch.splitlines():
        if line.startswith("@@"):
            in_hunk = True
            continue
        if not in_hunk:
            continue  # diff --git / index / --- / +++ 머리
        if line.startswith("+"):
            content = line[1:]
            headings += bool(_HEADING.match(content))
            added += bool(_BULLET.match(content))
        elif line.startswith("-"):
            deleted += bool(_BULLET.match(line[1:]))
    return LineStat(headings, added, deleted)


def violations(changes: Iterable[tuple[str, str]], stats: Mapping[str, LineStat]) -> list[str]:
    """`changes` = (`git diff --name-status --no-renames`의 상태 글자, 경로)."""
    changes = list(changes)
    fold = is_fold(changes)
    problems = [
        f"{path}: main에 이미 있는 조각을 고쳤다 — 새 이름의 조각을 더하라(§11.1)"
        for status, path in changes
        if status == "M" and is_fragment(path)
    ]
    if fold:
        return problems
    problems += [
        f"{path}: 접기 PR이 아닌데 조각을 지웠다 — "
        "접기는 정본·resume·조각 삭제만 담는 docs PR(§11.2)"
        for status, path in changes
        if status == "D" and is_fragment(path)
    ]
    journal = stats.get(JOURNAL, LineStat())
    if journal.added_headings > 0:
        problems.append(
            f"{JOURNAL}에 항목 제목(## )을 더했다 — "
            "PR은 docs/journal.d/<브랜치>.md 조각에 쓴다(§11.1·§11.5)"
        )
    changelog = stats.get(CHANGELOG, LineStat())
    if changelog.added_bullets > changelog.deleted_bullets:
        problems.append(
            f"{CHANGELOG}에 불릿(- )을 더했다 — "
            "PR은 changelog.d/<브랜치>.md 조각에 쓴다(§11.1·§11.5)"
        )
    resume = stats.get(RESUME, LineStat())
    if resume.added_headings > 0:
        problems.append(
            f"{RESUME}에 제목(## )을 더했다 — PR별 '다음 한 작업' 블록은 쓰지 않고 "
            "journal 조각의 '- 다음:' 줄에 쓴다(§11.3)"
        )
    return problems


def _git(*args: str) -> str:
    # quotepath=off: 비ASCII 경로가 "\355..."로 인용돼 접두 비교가 빗나가지 않게.
    return subprocess.run(
        ["git", "-c", "core.quotepath=off", *args],
        check=True,
        capture_output=True,
        text=True,
        encoding="utf-8",
    ).stdout


def parse_name_status_z(output: str) -> list[tuple[str, str]]:
    """`--name-status -z --no-renames` 출력: 상태\\0경로\\0 반복."""
    fields = output.split("\0")
    return [
        (fields[index][:1], fields[index + 1])
        for index in range(0, len(fields) - 1, 2)
        if fields[index]
    ]


def main(argv: list[str]) -> int:
    base = argv[1] if len(argv) > 1 and argv[1] else "origin/main"
    span = f"{base}...HEAD"
    changes = parse_name_status_z(_git("diff", "--name-status", "-z", "--no-renames", span))
    changed = {path for _, path in changes}
    stats = {
        path: patch_stat(_git("diff", "--no-renames", "-U0", span, "--", path))
        for path in CANONICALS
        if path in changed
    }
    problems = violations(changes, stats)
    for problem in problems:
        print(problem, file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
