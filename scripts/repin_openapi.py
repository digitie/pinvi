"""검토한 명세와 바이트가 같을 때만 Map 또는 Weather 커밋 핀을 옮긴다."""

from __future__ import annotations

import argparse
import hashlib
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TESTS = ROOT / "apps/api/tests"
UNIT = TESTS / "unit"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("service", choices=["map", "weather"])
    parser.add_argument("repo", type=Path)
    parser.add_argument("old")
    parser.add_argument("new")
    args = parser.parse_args()
    for rev in (args.old, args.new):
        if not re.fullmatch("[0-9a-f]{40}", rev):
            parser.error("전체 커밋 SHA가 필요합니다.")

    def check(source: str, target: str) -> None:
        raw = subprocess.check_output(
            [
                "git",
                "--no-replace-objects",
                "-C",
                args.repo,
                "show",
                f"{args.new}^{{commit}}:{source}",
            ]
        )
        if raw != (TESTS / "contract" / target).read_bytes():
            parser.error(f"{target} 변경 감지 — 계약 검토와 스냅샷 갱신이 필요합니다.")

    if args.service == "map":
        for name, suffix in (("admin", ""), ("user", ".user"), ("service", ".service")):
            check(
                f"packages/kor-travel-map-api/openapi{suffix}.json",
                f"kor-travel-map-openapi-{name}.json",
            )
        for filename in (
            "feature-alias-map-v1-golden.json",
            "cache-target-source-v1-golden.json",
        ):
            check(f"contracts/{filename}", filename)
        pins = {
            ROOT / ".env.example": 2,
            ROOT / "contracts/kor-travel-map-service-provenance-v1.json": 1,
            UNIT / "_kor_travel_map_snapshot_pin.py": 1,
            UNIT / "test_kor_travel_map_admin_contract.py": 1,
            UNIT / "test_kor_travel_map_contract.py": 1,
            UNIT / "test_kor_travel_map_cache_target_contract.py": 1,
            UNIT / "test_kor_travel_map_feature_request_contract.py": 1,
            UNIT / "test_feature_reference_reconciliation_contract.py": 1,
        }
    else:
        check(
            "packages/kor-travel-weather-api/openapi.json",
            "kor-travel-weather-openapi.json",
        )
        pins = {UNIT / "_kor_travel_weather_snapshot.py": 1}

    changes = {}
    for path, count in pins.items():
        source = path.read_text(encoding="utf-8")
        if source.count(args.old) != count:
            parser.error(f"{path} 기존 핀이 일치하지 않습니다.")
        changes[path] = source.replace(args.old, args.new)
    if args.service == "map":
        artifact = ROOT / "contracts/kor-travel-map-service-provenance-v1.json"
        workflow = ROOT / ".github/workflows/api.yml"
        policy = workflow.read_text(encoding="utf-8")
        before = hashlib.sha256(artifact.read_bytes()).hexdigest()
        after = hashlib.sha256(changes[artifact].encode("utf-8")).hexdigest()
        if policy.count(before) != 1:
            parser.error("API 이미지 검증의 기존 계약 해시가 일치하지 않습니다.")
        changes[workflow] = policy.replace(before, after)
    for path, content in changes.items():
        path.write_text(content, encoding="utf-8")


if __name__ == "__main__":
    main()
