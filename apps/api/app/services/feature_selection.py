"""탐색 지도 선택(`kinds` + `category_groups`) → Map 선택자(`match`/`exclude`) 번역.

설계: `docs/architecture/explore-map-category-chips.md` §3(PinVi API), Map ADR-134와 Map
`docs/architecture/feature-match-selectors.md`(선택자 계약 정본).

- 의미: 둘 다 비면 기본 3 kind(`place·event·notice`). 아니면 kinds와 (place 중 각 분류 그룹)의 합집합 — OR다.
  분류 그룹은 **place에만** 건다(제품 규칙이라 Map이 아니라 여기서 선택자로 표현한다).
- 주유소 계층(`06020000`)은 **실효 kind마다** `exclude=<kind>:06020000`으로 뺀다. 어떤 kind가 `0602`를 쓰는지에
  대한 데이터 가정에 기대지 않는다. kind가 일곱 가지뿐이라 exclude는 최대 7개로 Map 상한(16) 안이다.
  `category_groups=06020000`을 보내도 예외 규칙 없이 빈 결과다 — 주유소는 transport 레이어로만 본다.
- 공중화장실(`05060000`)은 그 분류를 골랐을 때만 보인다(소유자 결정 2027-01-02). 고르지 않았으면 `exclude=place:05060000`을
  보낸다. 장소 전체나 편의시설(`05000000`)을 고른 것은 화장실을 고른 것이 아니다.
- `exclude_category_groups`는 화면이 지금 보이지 않는 장소 분류(낮은 확대의 역·공항)다. 주유소처럼 `exclude=place:<코드>`로
  빼므로 묶음 개수에서도 빠진다. `unclustered_category_groups`는 묶음으로 세지 않고 하나씩 받을 분류다(`split_unclustered`).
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
#: Map 카탈로그 `05060000`(화장실) — 골랐을 때만 보인다.
RESTROOM_CATEGORY: Final[str] = PlaceCategoryCode.CONVENIENCE_TOILET.value
#: 분류 그룹이 거는 kind.
CATEGORY_GROUP_KIND: Final[str] = "place"
#: Map `match`/`exclude` 각각의 상한(중복 제거 뒤). PinVi는 kinds + groups에 같은 상한을 먼저 건다.
MAX_SELECTORS: Final[int] = 16
#: 화면이 뺄 수 있는 분류(`exclude_category_groups` + `unclustered_category_groups`) 상한 — Map `exclude` 상한에서 주유소
#: 제외가 쓰는 자리(kind 일곱)와 화장실 제외 하나를 뺀 값이다.
MAX_EXCLUDED_GROUPS: Final[int] = MAX_SELECTORS - 7 - 1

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


def selects(selection: FeatureSelection, kind: str, category: str | None) -> bool:
    """Map 밖에서 온 장소에 같은 선택을 적용한다. 분류 코드는 그 아래 분류를 모두 고른다."""

    def hit(selector: str) -> bool:
        wanted, _, code = selector.partition(":")
        if wanted != kind:
            return False
        prefix = code
        while prefix.endswith("00"):
            prefix = prefix[:-2]
        return (category or "").startswith(prefix)

    return any(map(hit, selection.match)) and not any(map(hit, selection.exclude))


def _unique(values: Any) -> tuple[str, ...]:
    return tuple(dict.fromkeys(values))


def _category_groups(parameter: str, values: Sequence[str] | None) -> tuple[str, ...]:
    """중복을 없앤 분류 코드. 8자리 숫자가 아니면 `FeatureSelectionError`."""
    groups = _unique(values or ())
    invalid = [group for group in groups if not _CATEGORY_GROUP_PATTERN.fullmatch(group)]
    if invalid:
        raise FeatureSelectionError(
            f"{parameter}는 8자리 분류 코드입니다.",
            {"parameter": parameter, "invalid_values": invalid},
        )
    return groups


def unclustered_groups(
    unclustered_category_groups: Sequence[str] | None,
    exclude_category_groups: Sequence[str] | None,
) -> tuple[str, ...]:
    """하나씩 받을 분류. 형식과 제외 분류를 합친 개수를 검사한다."""
    groups = _category_groups("unclustered_category_groups", unclustered_category_groups)
    received = len(_unique((*groups, *(exclude_category_groups or ()))))
    if received > MAX_EXCLUDED_GROUPS:
        raise FeatureSelectionError(
            "exclude_category_groups와 unclustered_category_groups는 합쳐 "
            f"{MAX_EXCLUDED_GROUPS}개까지 보낼 수 있습니다.",
            {"max_items": MAX_EXCLUDED_GROUPS, "received": received},
        )
    return groups


def split_unclustered(
    selection: FeatureSelection, groups: Sequence[str]
) -> tuple[FeatureSelection | None, FeatureSelection | None]:
    """묶음 응답에서 `groups`를 떼어 (묶어도 되는 선택, 하나씩 받을 선택)으로 나눈다.

    고른 분류만 뗀다 — 장소 전체를 골랐거나 같은 코드를 골랐을 때다. 남는 것이 없는 쪽은 `None`이다.
    """
    single = tuple(
        selector
        for selector in (f"{CATEGORY_GROUP_KIND}:{group}" for group in groups)
        if (CATEGORY_GROUP_KIND in selection.match or selector in selection.match)
        and selector not in selection.exclude
    )
    if not single:
        return selection, None
    rest = tuple(selector for selector in selection.match if selector not in single)
    clustered = (
        FeatureSelection(match=rest, exclude=_unique((*selection.exclude, *single)))
        if rest
        else None
    )
    place_exclude = tuple(
        selector for selector in selection.exclude if selector.startswith(f"{CATEGORY_GROUP_KIND}:")
    )
    return clustered, FeatureSelection(match=single, exclude=place_exclude)


def build_in_bounds_selection(
    kinds: Sequence[str] | None,
    category_groups: Sequence[str] | None,
    exclude_category_groups: Sequence[str] | None = None,
) -> FeatureSelection:
    """`kinds`·`category_groups` → (`match`, `exclude`). 형식·개수 위반은 `FeatureSelectionError`."""
    groups = _category_groups("category_groups", category_groups)
    excluded = _category_groups("exclude_category_groups", exclude_category_groups)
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
    if CATEGORY_GROUP_KIND in selection.effective_kinds:
        if not any(group.startswith(RESTROOM_CATEGORY[:4]) for group in groups):
            excluded = (RESTROOM_CATEGORY, *excluded)
        exclude = _unique((*exclude, *(f"{CATEGORY_GROUP_KIND}:{group}" for group in excluded)))
    return FeatureSelection(match=match, exclude=exclude)
