#!/usr/bin/env python3
"""PR이 바꾼 파일로 어떤 workflow를 돌릴지 정한다(`aggregate-ci.yml`의 `changes` job).

경로 목록의 정본은 각 workflow의 `on.push.paths` 하나다. PR 조건을 따로 적지 않으므로 push와 PR,
workflow와 집계 job의 목록이 갈라지지 않는다. 표준 라이브러리만 쓴다(runner의 python3로 바로 돈다).

사용법: python3 scripts/ci_scope.py web mobile
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path

WORKFLOWS = Path(__file__).resolve().parents[1] / ".github" / "workflows"
_ITEM = re.compile(r"""      - (['"]?)(?P<path>[^'"\s]+)\1""")


def push_paths(text: str) -> list[str]:
    """`on.push.paths`를 읽는다. 아는 모양이 아니면 추측하지 않고 실패한다."""

    lines = text.splitlines()
    start = lines.index("    paths:", lines.index("  push:", lines.index("on:"))) + 1
    paths = []
    for line in lines[start:]:
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if not line.startswith("      "):
            break
        item = _ITEM.fullmatch(line)
        if item is None:
            raise ValueError(f"읽을 수 없는 경로 줄: {line!r}")
        paths.append(item["path"])
    if not paths:
        raise ValueError("on.push.paths가 비어 있다")
    return paths


def matches(pattern: str, path: str) -> bool:
    """이 저장소가 쓰는 세 모양만 받는다: `dir/**`, `접두*`, 정확한 경로."""

    head = pattern.removesuffix("/**")
    if head != pattern and not re.search(r"[*?\[!]", head):
        return path.startswith(head + "/")
    head = pattern.removesuffix("*")
    if re.search(r"[*?\[!]", head):
        raise ValueError(f"지원하지 않는 경로 모양: {pattern!r}")
    if head != pattern:
        return path.startswith(head) and "/" not in path[len(head) :]
    return path == pattern


def on_main() -> bool:
    return os.environ.get("GITHUB_BASE_REF") == "main"


def changed_files() -> list[str] | None:
    """PR merge commit이 바꾼 파일. 모두 돌려야 하면 None이다.

    base가 main이 아니거나 merge commit이 아니면 비교할 수 없으므로 모두 돌린다.
    """

    def git(*args: str) -> str:
        return subprocess.run(["git", *args], check=True, capture_output=True, text=True).stdout

    if not on_main():
        return None
    if len(git("rev-list", "--parents", "-n", "1", "HEAD").split()) != 3:
        return None
    # 이름을 바꾼 파일은 옛 경로와 새 경로를 모두 본다.
    names = git("diff", "--name-only", "--no-renames", "-z", "HEAD^1", "HEAD")
    return [name for name in names.split("\0") if name]


def main(names: list[str]) -> int:
    files = changed_files()
    lines = []
    for name in names:
        paths = push_paths((WORKFLOWS / f"{name}.yml").read_text(encoding="utf-8"))
        hit = None if files is None else [f for f in files if any(matches(p, f) for p in paths)]
        # 바뀐 파일을 하나도 못 읽었으면 건너뛸 근거가 없다.
        needed = not files or bool(hit)
        lines.append(f"{name}={'true' if needed else 'false'}")
        print(lines[-1], (hit or [])[:10])
    # base를 바꿔도 CI는 다시 돌지 않는다. main에 대고 검사한 결과만 gate를 통과시킨다.
    lines.append(f"base-branch={'false' if on_main() else 'true'}")
    print(lines[-1])
    if output := os.environ.get("GITHUB_OUTPUT"):
        with open(output, "a", encoding="utf-8") as handle:
            handle.write("".join(f"{line}\n" for line in lines))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
