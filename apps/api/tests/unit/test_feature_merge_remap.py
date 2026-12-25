"""합친 장소의 짝 파일 검증과 명령 인자."""

from __future__ import annotations

import hashlib
import json
import uuid
from pathlib import Path
from typing import Any

import pytest

import app.commands.feature_merge_remap as command
from app.services.feature_merge_remap import (
    MERGE_PAIRS_FORMAT,
    MergeRollbackReport,
    RollbackOutcome,
    parse_merge_pairs,
)
from app.services.rest_area_identity_remap import RestAreaPairsFileError

A = "00000000-0000-4000-8000-000000000001"
B = "00000000-0000-4000-8000-000000000002"
C = "00000000-0000-4000-8000-000000000003"
NEW = "f0000000-0000-4000-8000-000000000009"


def _document(*pairs: tuple[str, str], **overrides: Any) -> bytes:
    text = "".join(f"{old}\t{new}\n" for old, new in pairs)
    return json.dumps(
        {
            "format": MERGE_PAIRS_FORMAT,
            "generated_at": "2026-12-25T12:00:00Z",
            "plan_sha256": "a" * 64,
            "pair_count": len(pairs),
            "pairs_sha256": hashlib.sha256(text.encode()).hexdigest(),
            "pairs": [{"old_feature_uuid": old, "new_feature_uuid": new} for old, new in pairs],
            **overrides,
        }
    ).encode()


def test_two_old_places_may_share_one_new_place() -> None:
    pairs = parse_merge_pairs(_document((A, NEW), (B, NEW)))
    assert pairs.pairs == {uuid.UUID(A): uuid.UUID(NEW), uuid.UUID(B): uuid.UUID(NEW)}
    # 계산 방식은 Map과의 약속이라 값을 고정한다.
    assert pairs.sha256 == "eed83cb734a1576a551e68585a2c83c057cb3a5a27708b57a6aec57c2337aec5"


@pytest.mark.parametrize(
    "raw",
    [
        b"not json",
        b"[]",
        _document((A, NEW), format="kor-travel-map.rest-area-identity-pairs.v1"),
        _document((A, NEW), extra=1),
        _document((A, NEW), pair_count=2),
        _document((A, NEW), pair_count=True),
        _document((A, NEW), pairs_sha256="0" * 64),
        _document((A, NEW), plan_sha256="A" * 64),
        _document(),
        _document((B, NEW), (A, NEW)),
        _document((A, NEW), (A, C)),
        _document((A, B), (B, NEW)),
        _document((A, A)),
        _document((A.replace("-", ""), NEW)),
        _document((A, NEW.upper())),
        _document((A, NEW), pairs=[{"old_feature_uuid": A}]),
    ],
)
def test_broken_file_is_refused(raw: bytes) -> None:
    with pytest.raises(RestAreaPairsFileError):
        parse_merge_pairs(raw)


_ACTOR = ["--actor-user-id", A, "--access-reason", "시험"]


def _pairs_file(tmp_path: Path) -> tuple[str, str]:
    raw = _document((A, NEW))
    path = tmp_path / "pairs.json"
    path.write_bytes(raw)
    return str(path), json.loads(raw)["pairs_sha256"]


@pytest.mark.parametrize(
    "argv",
    [
        [],
        ["--pairs", "x", "--rollback", A],
        ["--pairs", "x", "--apply", *_ACTOR],
        ["--pairs", "x", "--apply", *_ACTOR, "--expect-pairs", "1"],
        ["--pairs", "x", "--apply", "--expect-pairs", "1", "--expect-sha256", "0" * 64],
        ["--rollback", A, "--apply", *_ACTOR],
    ],
)
def test_apply_needs_reviewed_values(argv: list[str]) -> None:
    with pytest.raises(SystemExit) as caught:
        command.main(argv)
    assert caught.value.code == 2


@pytest.mark.parametrize("wrong", ["--expect-pairs", "--expect-sha256"])
def test_mismatch_stops_before_db(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, wrong: str
) -> None:
    path, sha = _pairs_file(tmp_path)
    values = {"--expect-pairs": "1", "--expect-sha256": sha}
    values[wrong] = {"--expect-pairs": "2", "--expect-sha256": "0" * 64}[wrong]

    def _no_db(*_args: Any) -> None:
        raise AssertionError("검토와 다르면 DB에 닿지 않는다")

    monkeypatch.setattr(command, "_run", _no_db)
    argv = ["--pairs", path, "--apply", *_ACTOR]
    for key, value in values.items():
        argv += [key, value]
    assert command.main(argv) == 2


@pytest.mark.parametrize("apply", [False, True])
@pytest.mark.parametrize(
    ("counts", "code", "notice"),
    [
        ({"restorable": 2}, 0, ""),
        ({"edited": 1, "moved_on": 1}, 0, ""),
        ({"restorable": 1, "deleted": 1}, 0, ""),
        ({"already_restored": 2}, 3, "이미 앞 값"),
        ({"moved_on": 2}, 3, "나중 것부터"),
        ({"already_restored": 1, "deleted": 1}, 3, "나중 것부터"),
    ],
)
def test_rollback_exit_code(
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    apply: bool,
    counts: dict[RollbackOutcome, int],
    code: int,
    notice: str,
) -> None:
    report = MergeRollbackReport(
        dry_run=not apply, source_request_id=uuid.UUID(A), recorded_rows=sum(counts.values())
    )
    report.counts.update(counts)

    async def _run(*_args: Any) -> dict[str, Any]:
        return report.as_dict()

    monkeypatch.setattr(command, "_run", _run)
    argv = ["--rollback", A]
    if apply:
        argv += ["--apply", *_ACTOR, "--expect-rows", "2"]
    assert command.main(argv) == code
    out = capsys.readouterr()
    assert json.loads(out.out)["recorded_rows"] == report.recorded_rows
    assert notice in out.err and bool(out.err) == (code == 3)
