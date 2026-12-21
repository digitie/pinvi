"""탐색 지도 선택(`kinds` + `category_groups`) → Map 선택자(`match`/`exclude`) 번역.

설계: `docs/architecture/explore-map-category-chips.md` §3(PinVi API), Map ADR-134와 Map
`docs/architecture/feature-match-selectors.md`(선택자 계약 정본).

- 의미: 둘 다 비면 기본 3 kind(`place·event·notice`). 아니면 kinds와 (place 중 각 분류 그룹)의 합집합 — OR다.
  분류 그룹은 **place에만** 건다(제품 규칙이라 Map이 아니라 여기서 선택자로 표현한다).
- 주유소 계층(`06020000`)은 **실효 kind마다** `exclude=<kind>:06020000`으로 뺀다. 어떤 kind가 `0602`를 쓰는지에
  대한 데이터 가정에 기대지 않는다. kind가 일곱 가지뿐이라 exclude는 최대 7개로 Map 상한(16) 안이다.
  `category_groups=06020000`을 보내도 예외 규칙 없이 빈 결과다 — 주유소는 transport 레이어로만 본다.
- 형식(8자리 숫자)과 개수(kinds + groups 중복 제거 뒤 16 이하)만 여기서 먼저 본다. 카탈로그 존재·깊이 0은 Map이
  422로 판정하고 PinVi가 그 `details`를 그대로 전달한다.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass
from typing import Any, Final

from kortravelcommon.feature.category import PlaceCategoryCode

#: 아무것도 고르지 않았을 때의 kind(= 탐색 지도 '전체'). weather·route·area는 보이지 않는다.
#: `price`는 뺐다(소유자 결정 2026-12-02) — Map migration 419(Map ADR-114 결정 7)가 PG 유가 price Feature(주유소·
#: 휴게소)를 모두 퇴역시켜 이 kind로 오는 지도 항목이 없다. 휴게소 유가는 '휴게소' 분류 칩 → 장소 상세에서 본다.
#: `kinds=price`를 직접 보내면 그대로 전달한다(빈 결과).
DEFAULT_IN_BOUNDS_KINDS: Final[tuple[str, ...]] = ("place", "event", "notice")
#: Map 카탈로그 `06020000`(주유) — 이 계층은 transport 레이어가 그린다(ADR-076 D6).
FUEL_STATION_CATEGORY: Final[str] = PlaceCategoryCode.TRANSPORT_FUEL.value
#: 분류 그룹이 거는 kind.
CATEGORY_GROUP_KIND: Final[str] = "place"
#: Map `match`/`exclude` 각각의 상한(중복 제거 뒤). PinVi는 kinds + groups에 같은 상한을 먼저 건다.
MAX_SELECTORS: Final[int] = 16

_CATEGORY_GROUP_PATTERN = re.compile(r"[0-9]{8}")


class FeatureSelectionError(ValueError):
    """선택 값이 PinVi 선검증을 통과하지 못함 — 라우터가 422 `VALIDATION_ERROR`로 바꾼다."""

    def __init__(self, message: str, details: dict[str, Any]) -> None:
        super().__init__(message)
        self.details = details


@dataclass(frozen=True)
class FeatureSelection:
    """Map `GET /v1/features/in-bounds`에 보낼 선택자. 순서는 입력 순(중복 제거)이고 의미는 집합이다."""

    match: tuple[str, ...]
    exclude: tuple[str, ...]

    @property
    def effective_kinds(self) -> tuple[str, ...]:
        """`match`에 나온 kind(첫 등장 순)."""
        return _unique(selector.split(":", 1)[0] for selector in self.match)


def _unique(values: Any) -> tuple[str, ...]:
    return tuple(dict.fromkeys(values))


def build_in_bounds_selection(
    kinds: Sequence[str] | None, category_groups: Sequence[str] | None
) -> FeatureSelection:
    """`kinds`·`category_groups` → (`match`, `exclude`). 형식·개수 위반은 `FeatureSelectionError`."""
    groups = _unique(category_groups or ())
    invalid = [group for group in groups if not _CATEGORY_GROUP_PATTERN.fullmatch(group)]
    if invalid:
        raise FeatureSelectionError(
            "category_groups는 8자리 분류 코드입니다.",
            {"parameter": "category_groups", "invalid_values": invalid},
        )
    unique_kinds = _unique(kinds or ())
    received = len(unique_kinds) + len(groups)
    if received > MAX_SELECTORS:
        raise FeatureSelectionError(
            f"kinds와 category_groups는 합쳐 {MAX_SELECTORS}개까지 고를 수 있습니다.",
            {"max_items": MAX_SELECTORS, "received": received},
        )
    if not unique_kinds and not groups:
        match: tuple[str, ...] = DEFAULT_IN_BOUNDS_KINDS
    else:
        match = unique_kinds + tuple(f"{CATEGORY_GROUP_KIND}:{group}" for group in groups)
    selection = FeatureSelection(match=match, exclude=())
    exclude = tuple(f"{kind}:{FUEL_STATION_CATEGORY}" for kind in selection.effective_kinds)
    return FeatureSelection(match=match, exclude=exclude)
