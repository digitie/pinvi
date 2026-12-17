"""CI matrix shard와 Aggregate gate가 기다리는 check 이름이 갈라지지 않는지 본다.

`Aggregate CI gate`가 유일한 required check다. gate는 shard check를 **이름 문자열**로 기다리므로

- workflow에만 shard가 있으면: 그 shard가 red여도 gate가 기다리지 않아 머지된다.
- gate에만 이름이 있으면: 오지 않을 check를 40분 폴링한 뒤 timeout으로 죽는다.
- `--splits N`과 matrix group 수가 다르면: 일부 group의 시험이 아무 shard에서도 돌지 않는다.

GitHub Actions matrix job의 check 이름은 `<job id> (<matrix 값>)`이다.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import yaml

_ROOT = Path(__file__).resolve().parents[4]
_WORKFLOWS = _ROOT / ".github/workflows"
_DURATIONS = _ROOT / "apps/api/tests/integration/.test_durations"


def _jobs(name: str) -> dict[str, dict]:  # type: ignore[type-arg]
    document = yaml.safe_load((_WORKFLOWS / name).read_text(encoding="utf-8"))
    jobs: dict[str, dict] = document["jobs"]  # type: ignore[type-arg]
    return jobs


def _gate_checks(prefix: str) -> set[str]:
    source = (_WORKFLOWS / "aggregate-ci.yml").read_text(encoding="utf-8")
    return set(re.findall(rf'requiredChecks\.push\("({re.escape(prefix)} \([^"]+\))"\)', source))


def test_integration_shards_match_splits_and_gate() -> None:
    job = _jobs("api.yml")["integration-test"]
    groups = job["strategy"]["matrix"]["group"]
    run = next(step["run"] for step in job["steps"] if "--splits" in str(step.get("run", "")))
    splits = int(re.search(r"--splits[ =](\d+)", run).group(1))  # type: ignore[union-attr]

    assert "--group ${{ matrix.group }}" in run
    assert groups == list(range(1, splits + 1)), (
        f"matrix group {groups}와 --splits {splits}가 다르다 — 빠진 group의 시험이 돌지 않는다"
    )
    assert _gate_checks("integration-test") == {f"integration-test ({g})" for g in groups}


def test_integration_split_uses_committed_durations() -> None:
    """shard 균형은 커밋된 실측 duration에 기대므로 경로와 형식이 맞아야 한다.

    duration 파일이 없으면 pytest-split은 개수 균등 분할로 조용히 돌아가 한 shard가 다시
    9분이 된다(2026-12-17 실측: 3.1/3.6/8.2/3.6분).
    """

    job = _jobs("api.yml")["integration-test"]
    run = next(step["run"] for step in job["steps"] if "--splits" in str(step.get("run", "")))
    assert "--durations-path tests/integration/.test_durations" in run

    durations = json.loads(_DURATIONS.read_text(encoding="utf-8"))
    assert isinstance(durations, dict) and len(durations) >= 1000
    for node_id, seconds in durations.items():
        assert node_id.startswith("tests/integration/"), node_id
        assert isinstance(seconds, int | float) and seconds >= 0, node_id


def test_web_e2e_shards_match_gate() -> None:
    suites = _jobs("web.yml")["e2e"]["strategy"]["matrix"]["suite"]

    assert _gate_checks("e2e") == {f"e2e ({suite})" for suite in suites}
    steps = _jobs("web.yml")["e2e"]["steps"]
    # 모든 Playwright 실행 step은 정확히 한 shard에 속해야 한다(빠지거나 두 번 돌지 않게).
    runners = [
        s
        for s in steps
        if "playwright test" in str(s.get("run", "")) or "test:e2e" in str(s.get("run", ""))
    ]
    assert runners
    for step in runners:
        assert re.fullmatch(r"matrix\.suite == '(\w+)'", step.get("if", "")), step["name"]
    covered = {re.search(r"'(\w+)'", s["if"]).group(1) for s in runners}  # type: ignore[union-attr]
    assert covered == set(suites)
