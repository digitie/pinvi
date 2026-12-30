"""Common의 gate 예외는 job 이름과 키만 보므로 PinVi에서 실제 조건식까지 확인한다."""

import re
import tomllib
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
NOT_SCHEDULE = "github.event_name != 'schedule'"
API_CONDITIONS = {
    "lint-typecheck-test": NOT_SCHEDULE,
    "integration-test": NOT_SCHEDULE,
    "docker-provenance-image": NOT_SCHEDULE,
    "contract-staleness": "github.event_name == 'schedule' || github.event_name == 'workflow_dispatch'",
}


class GatePolicyTests(unittest.TestCase):
    def test_only_api_event_conditions_are_exempt(self) -> None:
        config = tomllib.loads(
            (ROOT / "kor-travel-common.policy.toml").read_text(encoding="utf-8")
        )
        self.assertIn("gate", config)
        gate = config["gate"]
        self.assertEqual(gate["workflow"], ".github/workflows/aggregate-ci.yml")
        self.assertFalse(gate.get("outside"))
        self.assertCountEqual(
            [row[:3] for row in gate["exceptions"]],
            [["api.yml", job, "if"] for job in API_CONDITIONS],
        )

    def test_api_event_conditions(self) -> None:
        # Common이 요구하는 두 칸 job과 네 칸 키 형식에서 한 줄짜리 if만 허용한다.
        text = (ROOT / ".github/workflows/api.yml").read_text(encoding="utf-8")
        jobs = text.split("\njobs:\n", 1)[1]
        jobs = "\n".join(
            line
            for line in jobs.splitlines()
            if line.strip() and not line.lstrip().startswith("#")
        )
        parts = re.split(r"(?m)^  ([\w-]+): *$", jobs)
        blocks = dict(zip(parts[1::2], parts[2::2], strict=True))
        for job, condition in API_CONDITIONS.items():
            with self.subTest(job=job):
                conditions = re.findall(
                    r"^    if: (.+)$(?=\n    [a-z]|\s*\Z)", blocks[job], re.MULTILINE
                )
                self.assertEqual(conditions, [condition])


if __name__ == "__main__":
    unittest.main()
