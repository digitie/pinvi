"""휴게소 정체 재매핑 — 짝 파일 검증과 행 분류(순수 함수)."""

from __future__ import annotations

import json
import uuid
from typing import Any

import pytest

from app.services.rest_area_identity_remap import (
    PAIRS_FORMAT,
    RestAreaPairsFileError,
    _Row,
    classify_reference,
    parse_rest_area_pairs,
)

OLD = uuid.UUID("aaaaaaaa-0000-4000-8000-000000000001")
NEW = uuid.UUID("00000000-0000-4000-8000-000000000002")
AMBIG = uuid.UUID("00000000-0000-4000-8000-000000000003")
UNPAIRED = uuid.UUID("00000000-0000-4000-8000-000000000004")
CAND_A = uuid.UUID("00000000-0000-4000-8000-00000000000a")
CAND_B = uuid.UUID("00000000-0000-4000-8000-00000000000b")
OTHER = uuid.UUID("00000000-0000-4000-8000-0000000000ff")


def _document(**overrides: Any) -> dict[str, Any]:
    document: dict[str, Any] = {
        "format": PAIRS_FORMAT,
        "generated_at": "2026-12-03T00:00:00Z",
        "pairs": [
            {
                "old_feature_uuid": str(OLD),
                "new_feature_uuid": str(NEW),
                "old_natural_key": "강릉(강릉)::::",
                "new_natural_key": "강릉(강릉)::0050::E",
            }
        ],
        "ambiguous": [
            {
                "old_feature_uuid": str(AMBIG),
                "old_natural_key": "같은이름::::",
                "candidate_new_feature_uuids": [str(CAND_A), str(CAND_B)],
            }
        ],
        "retired_rest_area_feature_uuids": [str(OLD), str(AMBIG), str(UNPAIRED)],
        "active_rest_area_feature_uuids": [str(NEW), str(CAND_A), str(CAND_B)],
    }
    document.update(overrides)
    return document


def _parse(document: dict[str, Any]):  # type: ignore[no-untyped-def]
    return parse_rest_area_pairs(json.dumps(document).encode())


def test_valid_file_parses() -> None:
    pairs = _parse(_document())
    assert pairs.pairs == {OLD: NEW}
    assert pairs.ambiguous == {AMBIG}
    assert pairs.retired == {OLD, AMBIG, UNPAIRED}
    assert len(pairs.sha256) == 64


@pytest.mark.parametrize(
    "overrides",
    [
        {"format": "other"},
        {"pairs": "x"},
        # 옛 UUID가 아직 퇴역하지 않았다(PG 적재 전 export)
        {"retired_rest_area_feature_uuids": [str(AMBIG), str(UNPAIRED)]},
        # 새 UUID가 퇴역 목록에 있다(활성 목록과도 겹친다)
        {"retired_rest_area_feature_uuids": [str(OLD), str(AMBIG), str(NEW)]},
        # 새 UUID가 살아 있는 휴게소가 아니다(활성 목록에 없다)
        {"active_rest_area_feature_uuids": [str(CAND_A), str(CAND_B)]},
        # 활성 목록이 없다(옛 형식 파일)
        {"active_rest_area_feature_uuids": None},
        # 옛 휴게소 둘이 한 새 휴게소로 모인다
        {
            "pairs": [
                {"old_feature_uuid": str(OLD), "new_feature_uuid": str(NEW)},
                {"old_feature_uuid": str(UNPAIRED), "new_feature_uuid": str(NEW)},
            ]
        },
        # 대문자 UUID — canonical이 아니다
        {
            "pairs": [
                {"old_feature_uuid": str(OLD).upper(), "new_feature_uuid": str(NEW)},
            ]
        },
        # 같은 옛 UUID가 두 짝에
        {
            "pairs": [
                {"old_feature_uuid": str(OLD), "new_feature_uuid": str(NEW)},
                {"old_feature_uuid": str(OLD), "new_feature_uuid": str(CAND_A)},
            ]
        },
        # 모호 목록과 짝이 겹친다
        {
            "ambiguous": [
                {
                    "old_feature_uuid": str(OLD),
                    "candidate_new_feature_uuids": [str(CAND_A), str(CAND_B)],
                }
            ]
        },
        # 후보가 하나면 모호가 아니다
        {
            "ambiguous": [
                {"old_feature_uuid": str(AMBIG), "candidate_new_feature_uuids": [str(CAND_A)]}
            ]
        },
    ],
)
def test_invalid_files_fail_closed(overrides: dict[str, Any]) -> None:
    with pytest.raises(RestAreaPairsFileError):
        _parse(_document(**overrides))


def test_non_json_fails_closed() -> None:
    with pytest.raises(RestAreaPairsFileError):
        parse_rest_area_pairs(b"\xff not json")


def _row(
    feature_id: str | None, feature_uuid: uuid.UUID | None = None, *, curation_bound: bool = False
) -> _Row:
    return _Row(
        relation="trip_day_pois",
        target_id=OTHER,
        feature_id=feature_id,
        feature_uuid=feature_uuid,
        curation_bound=curation_bound,
    )


@pytest.mark.parametrize(
    ("row", "expected"),
    [
        # 새로 담긴 POI: feature_id = UUID 문자열, shadow 비어 있음
        (_row(str(OLD)), ("remappable", OLD)),
        # legacy f_* + cutover가 채운 shadow
        (_row("f_legacy", OLD), ("remappable", OLD)),
        (_row(str(OLD), OLD, curation_bound=True), ("curation_bound", OLD)),
        (_row(str(AMBIG)), ("ambiguous", AMBIG)),
        (_row(str(UNPAIRED)), ("unpaired", UNPAIRED)),
        (_row(str(NEW)), ("already_new", NEW)),
        (_row("f_legacy", NEW), ("already_new", NEW)),
        # legacy 축은 옛 휴게소, canonical 축은 다른 Feature — 모순
        (_row(str(OLD), OTHER), ("conflict", OLD)),
        (_row(str(OTHER)), None),
        (_row("f_unrelated"), None),
        (_row(None), None),
        # 대문자 UUID 문자열은 canonical 리터럴이 아니다
        (_row(str(OLD).upper()), None),
    ],
)
def test_classify_reference(row: _Row, expected: tuple[str, uuid.UUID] | None) -> None:
    assert classify_reference(row, _parse(_document())) == expected


# ── CLI: 적용은 운영자가 검토한 파일·수에 묶인다(DB에 닿기 전에 멈춘다) ──


def _write(tmp_path: Any) -> tuple[str, str]:
    import hashlib

    raw = json.dumps(_document()).encode()
    path = tmp_path / "pairs.json"
    path.write_bytes(raw)
    return str(path), hashlib.sha256(raw).hexdigest()


_APPLY = ["--apply", "--actor-user-id", str(OTHER), "--access-reason", "시험"]


@pytest.mark.parametrize(
    "missing",
    [
        ["--expect-ambiguous", "1", "--expect-sha256", "x"],
        ["--expect-pairs", "1", "--expect-sha256", "x"],
        ["--expect-pairs", "1", "--expect-ambiguous", "1"],
    ],
)
def test_apply_requires_all_expectations(tmp_path: Any, missing: list[str]) -> None:
    from app.commands.rest_area_identity_remap import main

    path, _ = _write(tmp_path)
    with pytest.raises(SystemExit) as caught:
        main(["--pairs", path, *_APPLY, *missing])
    assert caught.value.code == 2


@pytest.mark.parametrize(
    "override",
    [
        {"--expect-pairs": "215"},
        {"--expect-ambiguous": "0"},
        {"--expect-sha256": "0" * 64},
    ],
)
def test_apply_refuses_mismatch_before_db(
    tmp_path: Any, monkeypatch: pytest.MonkeyPatch, override: dict[str, str]
) -> None:
    import app.commands.rest_area_identity_remap as command

    path, sha = _write(tmp_path)
    expectations = {"--expect-pairs": "1", "--expect-ambiguous": "1", "--expect-sha256": sha}
    expectations.update(override)

    def _no_db(*_args: Any, **_kwargs: Any) -> int:
        raise AssertionError("검토와 다른 파일이면 DB에 닿지 않는다")

    monkeypatch.setattr(command.asyncio, "run", _no_db)
    argv = ["--pairs", path, *_APPLY]
    for key, value in expectations.items():
        argv += [key, value]
    assert command.main(argv) == 2


def test_apply_with_matching_expectations_reaches_db(
    tmp_path: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    import app.commands.rest_area_identity_remap as command

    path, sha = _write(tmp_path)
    reached: list[bool] = []

    def _fake_run(coro: Any) -> int:
        coro.close()
        reached.append(True)
        return 0

    monkeypatch.setattr(command.asyncio, "run", _fake_run)
    argv = ["--pairs", path, *_APPLY, "--expect-pairs", "1", "--expect-ambiguous", "1"]
    assert command.main([*argv, "--expect-sha256", sha.upper()]) == 0
    assert reached == [True]
