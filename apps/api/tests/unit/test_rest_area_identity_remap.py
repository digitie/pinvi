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
        # 새 UUID가 퇴역 목록에 있다
        {"retired_rest_area_feature_uuids": [str(OLD), str(AMBIG), str(NEW)]},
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
