"""CI matrix shard가 시험을 빠뜨리지 않는지 본다.

`--splits N`과 matrix group 수가 다르면 일부 group의 시험이 아무 shard에서도 돌지 않는다.
`Aggregate CI gate`는 `api.yml` 전체의 결과를 받으므로 shard 이름을 따로 적지 않는다.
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


def test_integration_shards_match_splits() -> None:
    job = _jobs("api.yml")["integration-test"]
    groups = job["strategy"]["matrix"]["group"]
    run = next(step["run"] for step in job["steps"] if "--splits" in str(step.get("run", "")))
    splits = int(re.search(r"--splits[ =](\d+)", run).group(1))  # type: ignore[union-attr]

    assert "--group ${{ matrix.group }}" in run
    assert groups == list(range(1, splits + 1)), (
        f"matrix group {groups}와 --splits {splits}가 다르다 — 빠진 group의 시험이 돌지 않는다"
    )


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


def test_every_web_playwright_step_belongs_to_one_shard() -> None:
    suites = _jobs("web.yml")["e2e"]["strategy"]["matrix"]["suite"]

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
