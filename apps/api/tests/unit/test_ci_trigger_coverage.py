"""이미지 빌드가 읽는 파일이 바뀌면 그 이미지를 빌드하는 CI가 도는지 본다.

2026-09-02에 `apps/web/Dockerfile`의 deps 스테이지가 workspace manifest 하나를 빠뜨렸는데 `npm install`이
조용히 다른 트리를 만들어 프로덕션 이미지가 서지 않았다. CI는 전체 체크아웃 트리를 검증하고 이미지는
다른 트리를 만들어, 그 사실은 71분짜리 pinned rebuild에서야 드러났다.

`on.paths`에는 동적 값을 쓸 수 없어 목록을 Dockerfile에서 만들어 넣지 못하고 여기서 비교한다. 경로 목록은
workflow마다 `on.push.paths` 하나뿐이고 PR도 그것을 쓴다(`scripts/ci_scope.py`, 시험은 `test_ci_scope.py`).
"""

from __future__ import annotations

from pathlib import Path

import yaml

_ROOT = Path(__file__).resolve().parents[4]
_WORKFLOWS = _ROOT / ".github/workflows"


def _paths(name: str) -> set[str]:
    document = yaml.safe_load((_WORKFLOWS / name).read_text(encoding="utf-8"))
    # PyYAML은 YAML 1.1이라 `on:` 키를 불리언 True로 읽는다.
    return set(document[True]["push"]["paths"])


def _covers(pattern: str, source: str) -> bool:
    """`on.paths` 패턴이 구체 경로를 덮는가.

    두 종류를 뭉개면 안 된다 — `scripts/m05_*`는 **문자열 접두**이고
    `apps/web/**`는 **디렉터리 접두**다. 하나로 접으면 전자가 매치하지 않아
    있지도 않은 구멍을 보고한다.
    """

    source = source.rstrip("/")
    if pattern.endswith("/**"):
        base = pattern[:-3]
        return source == base or source.startswith(base + "/")
    if pattern.endswith("*"):
        return source.startswith(pattern[:-1])
    base = pattern.rstrip("/")
    return source == base or source.startswith(base + "/")


def _dockerfile_context_inputs(relative: str) -> set[str]:
    """Dockerfile이 빌드 컨텍스트에서 읽는 경로(디렉터리는 접미 `/`)."""

    text = (_ROOT / relative).read_text(encoding="utf-8")
    inputs: set[str] = set()
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped.startswith("COPY "):
            continue
        if "--from=" in stripped:
            continue  # 이전 스테이지에서 오는 것은 컨텍스트 입력이 아니다
        tokens = [t for t in stripped.split()[1:] if not t.startswith("--")]
        if len(tokens) < 2:
            continue
        for source in tokens[:-1]:
            if source in {".", "./"}:
                continue  # 컨텍스트 전체 — 개별 입력으로 셀 수 없다
            if "*" in source:
                # Dockerfile의 glob은 **실제 경로로 펼쳐서** 본다. 펼치지 않으면
                # `apps/*/package.json`이 `apps/web/**`에 덮이는 것을 보지 못해
                # 있지도 않은 구멍을 보고하고, 그 오탐을 없애려고 트리거에 중복
                # 항목을 넣게 된다 — 검사기가 목록을 더럽히는 셈이다.
                matched = [
                    str(hit.relative_to(_ROOT)).replace("\\", "/")
                    for hit in _ROOT.glob(source.rstrip("/"))
                ]
                assert matched, f"Dockerfile glob이 아무것도 매치하지 않는다: {source}"
                inputs.update(matched)
                continue
            inputs.add(source)
    return inputs


def test_image_build_inputs_are_covered_by_a_ci_trigger() -> None:
    """이미지가 읽는 파일이 바뀌면 그 이미지를 빌드하는 CI가 돌아야 한다.

    `scripts/validate-image-provenance.sh`는 **세 이미지 전부**의 COPY 입력인데
    어느 워크플로의 트리거에도 없었다 — 그 파일을 고쳐도 이미지 CI가 돌지 않았다.

    자기검증: 발견한 COPY 입력이 하한 미만이면 파서가 조용히 아무것도 못 찾은
    것이므로 실패한다. 그 하한이 없으면 이 검사 자체가 다섯 번째 침묵 선언이 된다.
    """

    images = {
        "apps/api/Dockerfile": "api.yml",
        "apps/web/Dockerfile": "web.yml",
        "apps/etl/Dockerfile": "etl.yml",
    }
    uncovered: list[str] = []
    for dockerfile, workflow in images.items():
        inputs = _dockerfile_context_inputs(dockerfile)
        assert len(inputs) >= 2, (
            f"{dockerfile}에서 COPY 입력을 {len(inputs)}개만 찾았다 — 파서가 깨졌다"
        )
        triggers = _paths(workflow)
        for source in sorted(inputs):
            if any(_covers(pattern, source) for pattern in triggers):
                continue
            uncovered.append(f"{workflow}: {source} ({dockerfile})")

    assert not uncovered, (
        "이미지 빌드 입력이 CI 트리거에 없다 — 그 파일을 고쳐도 이미지가 검증되지 "
        "않는다: " + repr(uncovered)
    )


def test_triggers_do_not_name_paths_that_do_not_exist() -> None:
    """존재하지 않는 경로를 거는 항목은 아무것도 지키지 않는다.

    루트 `pyproject.toml`이 `api.yml`과 aggregate 양쪽에 있었는데 그 파일은 이
    저장소에 없다. 죽은 항목은 목록을 읽는 사람에게 커버리지를 과장한다.
    """

    dead: list[str] = []
    for name in ("api.yml", "web.yml", "etl.yml", "mobile.yml", "prometheus-rules.yml"):
        for pattern in sorted(_paths(name)):
            if "*" in pattern:
                if not list(_ROOT.glob(pattern)):
                    dead.append(f"{name}: {pattern}")
            elif not (_ROOT / pattern).exists():
                dead.append(f"{name}: {pattern}")

    assert not dead, "트리거가 존재하지 않는 경로를 걸고 있다: " + repr(dead)
