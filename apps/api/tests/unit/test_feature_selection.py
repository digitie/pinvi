"""탐색 지도 선택 → Map 선택자 번역 (`services/feature_selection.py`).

설계 `docs/architecture/explore-map-category-chips.md` §2.3 번역 표의 모든 행을 고정한다. 순서는 입력 순이고 Map이
정렬해 echo한다 — 여기서는 보낼 목록과 그 집합(의미)을 함께 본다.
"""

from __future__ import annotations

import pytest

from app.services.feature_selection import (
    DEFAULT_IN_BOUNDS_KINDS,
    MAX_SELECTORS,
    FeatureSelectionError,
    build_in_bounds_selection,
)

FUEL = "06020000"
# 전각 숫자 "02010000"(U+FF10~) — 8자리처럼 보이지만 ASCII 숫자가 아니다.
_FULLWIDTH_02010000 = "".join(chr(0xFF10 + int(d)) for d in "02010000")


@pytest.mark.parametrize(
    ("kinds", "groups", "match", "exclude_kinds"),
    [
        # (없음) = 전체: 기본 3 kind에서 주유소를 뺀다(price는 2026-12-02에 기본에서 뺐다 — PG 유가 feature 퇴역)
        (None, None, ["place", "event", "notice"], ["place", "event", "notice"]),
        ([], [], ["place", "event", "notice"], ["place", "event", "notice"]),
        # {장소}
        (["place"], None, ["place"], ["place"]),
        # {축제·행사}
        (["event"], None, ["event"], ["event"]),
        # {음식점}
        (None, ["02010000"], ["place:02010000"], ["place"]),
        # {축제·행사, 음식점, 카페}
        (
            ["event"],
            ["02010000", "02020000"],
            ["event", "place:02010000", "place:02020000"],
            ["event", "place"],
        ),
        # {공지, 숙박}
        (["notice"], ["03000000"], ["notice", "place:03000000"], ["notice", "place"]),
        # API에 kinds=price가 직접 들어옴(웹에는 칩이 없다) — 그대로 전달하고, 관광지는 place에만 걸린다.
        (["price"], ["01000000"], ["price", "place:01000000"], ["price", "place"]),
        # {휴게소} — 웹은 고속도로 휴게소 06040100(하위 06040101 포함, Map ADR-134)을 보낸다.
        (None, ["06040100"], ["place:06040100"], ["place"]),
        # {역, 공항} — 웹은 역 칩 하나를 기차역·지하철역 두 코드로 펼쳐 보낸다(부모 06030000이 아니다).
        (
            None,
            ["06030300", "06030200", "06050000"],
            ["place:06030300", "place:06030200", "place:06050000"],
            ["place"],
        ),
        # {축제·행사, 공지} + 분류 칩 7개 전부 — 웹이 보낼 수 있는 최대(10개, 상한 16 안).
        (
            ["event", "notice"],
            [
                "01000000",
                "02010000",
                "02020000",
                "03000000",
                "06030300",
                "06030200",
                "06050000",
                "06040100",
            ],
            [
                "event",
                "notice",
                "place:01000000",
                "place:02010000",
                "place:02020000",
                "place:03000000",
                "place:06030300",
                "place:06030200",
                "place:06050000",
                "place:06040100",
            ],
            ["event", "notice", "place"],
        ),
        # API에 kinds=place&category_groups=02010000이 직접 들어옴 — 그대로 합집합(= 주유소를 뺀 장소).
        (["place"], ["02010000"], ["place", "place:02010000"], ["place"]),
        # API에 category_groups=06020000 — 예외 규칙 없이 그대로 전달(결과는 Map에서 빈 결과).
        (None, ["06020000"], ["place:06020000"], ["place"]),
        # kind 칩 3개 모두 — 기본과 같은 집합.
        (
            ["place", "event", "notice"],
            None,
            ["place", "event", "notice"],
            ["place", "event", "notice"],
        ),
    ],
)
def test_translation_table(
    kinds: list[str] | None,
    groups: list[str] | None,
    match: list[str],
    exclude_kinds: list[str],
) -> None:
    selection = build_in_bounds_selection(kinds, groups)
    assert list(selection.match) == match
    assert list(selection.exclude) == [f"{kind}:{FUEL}" for kind in exclude_kinds]


def test_all_kind_chips_equal_the_default_as_sets() -> None:
    default = build_in_bounds_selection(None, None)
    explicit = build_in_bounds_selection(["notice", "event", "place"], None)
    assert set(default.match) == set(explicit.match) == set(DEFAULT_IN_BOUNDS_KINDS)
    assert set(default.exclude) == set(explicit.exclude)


@pytest.mark.parametrize("kind", ["route", "area", "weather"])
def test_fuel_exclude_goes_to_every_effective_kind(kind: str) -> None:
    """어떤 kind가 0602를 쓰는지 가정하지 않는다 — 실효 kind마다 보낸다."""
    selection = build_in_bounds_selection([kind], ["02010000"])
    assert selection.exclude == (f"{kind}:{FUEL}", f"place:{FUEL}")


def test_duplicates_collapse_before_counting() -> None:
    selection = build_in_bounds_selection(["place", "place"], ["02010000", "02010000"])
    assert selection.match == ("place", "place:02010000")
    assert selection.exclude == (f"place:{FUEL}",)


@pytest.mark.parametrize(
    "bad", ["0201", "020100000", "02O10000", " 02010000", "02010000 ", "", _FULLWIDTH_02010000]
)
def test_category_group_must_be_eight_ascii_digits(bad: str) -> None:
    with pytest.raises(FeatureSelectionError) as raised:
        build_in_bounds_selection(None, ["02010000", bad])
    assert raised.value.details == {"parameter": "category_groups", "invalid_values": [bad]}


def test_kinds_plus_groups_over_sixteen_is_rejected_after_dedup() -> None:
    kinds = ["place", "event", "notice", "price", "weather", "route", "area"]
    groups = [f"0{i}000000" for i in range(1, 8)] + ["02010000", "02020000"]  # 9개
    assert len(kinds) + len(groups) == MAX_SELECTORS
    build_in_bounds_selection(kinds, [*groups, groups[0]])  # 중복은 세지 않는다 — 16 통과
    with pytest.raises(FeatureSelectionError) as raised:
        build_in_bounds_selection(kinds, [*groups, "03010000"])
    assert raised.value.details == {"max_items": MAX_SELECTORS, "received": MAX_SELECTORS + 1}


def test_selector_lists_stay_within_the_map_limits() -> None:
    kinds = ["place", "event", "notice", "price", "weather", "route", "area"]
    selection = build_in_bounds_selection(kinds, None)
    assert len(selection.match) <= MAX_SELECTORS
    assert len(selection.exclude) == len(kinds) <= MAX_SELECTORS


@pytest.mark.parametrize(
    "group,category,expected",
    [
        ("02010000", "02010100", True),
        ("02010000", "02020000", False),
        ("06000000", "06020100", False),
        ("06020000", "06020000", False),
        ("88010000", "88010100", True),  # 배포 순서상 Map에만 있는 새 분류
        ("00000000", "01000000", False),
    ],
)
def test_recommendation_category_matches_map_subtree(
    group: str, category: str, expected: bool
) -> None:
    from app.services.map_recommendations import _matches

    assert _matches(category, build_in_bounds_selection([], [group])) is expected
