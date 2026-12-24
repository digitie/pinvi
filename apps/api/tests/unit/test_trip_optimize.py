"""T-261/T-262: nearest-neighbor seed + 2-opt 동선 최적화 단위 테스트."""

from __future__ import annotations

import random
import uuid
from types import SimpleNamespace

import pytest

from app.services.trip import (
    TripOptimizeError,
    _optimize_day_order,
    _path_distance_m,
    _two_opt_improve,
)


def _poi(lon: float, lat: float) -> SimpleNamespace:
    return SimpleNamespace(
        attachment_id=uuid.uuid4(),
        feature_snapshot={"coord": {"lon": lon, "lat": lat}},
        sort_order="a0",
    )


def test_two_opt_uncrosses_a_bad_order() -> None:
    # lon 0,1,2,3 (lat 0) — 최적 open path는 정렬 순서다.
    pois = [_poi(0, 0), _poi(1, 0), _poi(2, 0), _poi(3, 0)]
    coord_by_id = {p.attachment_id: (float(i), 0.0) for i, p in enumerate(pois)}
    bad = [pois[0], pois[2], pois[1], pois[3]]  # 0→2→1→3 (교차)
    bad_dist = _path_distance_m(bad, coord_by_id)

    improved = _two_opt_improve(bad, coord_by_id, fix_start=True)

    assert [p.attachment_id for p in improved] == [p.attachment_id for p in pois]
    assert _path_distance_m(improved, coord_by_id) < bad_dist


def test_two_opt_keeps_start_when_fixed() -> None:
    pois = [_poi(0, 0), _poi(1, 0), _poi(2, 0), _poi(3, 0)]
    coord_by_id = {p.attachment_id: (float(i), 0.0) for i, p in enumerate(pois)}
    bad = [pois[2], pois[0], pois[1], pois[3]]

    improved = _two_opt_improve(bad, coord_by_id, fix_start=True)

    assert improved[0].attachment_id == pois[2].attachment_id  # 시작 POI 고정


def test_optimize_day_order_two_opt_beats_input_order() -> None:
    pois = [_poi(0, 0), _poi(2, 0), _poi(1, 0), _poi(3, 0)]  # 입력 자체가 교차
    ordered, total, previous, warnings = _optimize_day_order(
        pois, start_poi_id=pois[0].attachment_id, strategy="two_opt"
    )
    assert total is not None and previous is not None
    assert total < previous
    assert warnings == []
    assert ordered[0].attachment_id == pois[0].attachment_id


def test_optimize_day_order_appends_coordless_pois() -> None:
    # 줄일 거리가 없으면 순서를 그대로 두므로, 좌표 있는 장소끼리 줄일 거리가 있는 예를 쓴다.
    a = _poi(0, 0)
    b = SimpleNamespace(attachment_id=uuid.uuid4(), feature_snapshot={}, sort_order="a0")
    c, d = _poi(2, 0), _poi(1, 0)

    ordered, total, previous, warnings = _optimize_day_order(
        [a, b, c, d], start_poi_id=None, strategy="two_opt"
    )

    assert ordered[-1].attachment_id == b.attachment_id  # 좌표 없는 POI는 뒤로
    assert total is not None and previous is not None
    assert any("좌표가 없" in w for w in warnings)


def test_nearest_neighbor_only_strategy_skips_two_opt() -> None:
    pois = [_poi(0, 0), _poi(2, 0), _poi(1, 0), _poi(3, 0)]
    ordered, total, _previous, _warnings = _optimize_day_order(
        pois, start_poi_id=pois[0].attachment_id, strategy="nearest_neighbor"
    )
    # NN seed: 0 → 1 → 2 → 3 (근접). 여기선 2-opt 결과와 동일하지만 경로 유효성만 확인.
    assert total is not None
    assert ordered[0].attachment_id == pois[0].attachment_id


@pytest.mark.parametrize("strategy", ["two_opt", "nearest_neighbor"])
@pytest.mark.parametrize("fix_start", [True, False])
@pytest.mark.parametrize("size", [3, 4, 5, 7, 9])
def test_optimize_never_returns_a_longer_order(size: int, fix_start: bool, strategy: str) -> None:
    """근접 순서에서만 2-opt를 시작하면 지금보다 긴 순서가 나왔다."""
    rng = random.Random(size)  # noqa: S311
    for _ in range(60):
        pois = [_poi(rng.uniform(126, 129), rng.uniform(35, 38)) for _ in range(size)]
        ordered, total, previous, _ = _optimize_day_order(
            pois,
            start_poi_id=pois[0].attachment_id if fix_start else None,
            strategy=strategy,
        )
        assert total is not None and previous is not None
        assert total <= previous
        assert sorted(p.attachment_id for p in ordered) == sorted(p.attachment_id for p in pois)
        if fix_start:
            assert ordered[0] is pois[0]
        if total == previous:
            assert ordered == pois
        # 바꾼 순서를 다시 계산해도 더 길어지지 않는다.
        _, again, _, _ = _optimize_day_order(
            ordered,
            start_poi_id=ordered[0].attachment_id if fix_start else None,
            strategy=strategy,
        )
        assert again is not None and again <= total


def test_optimize_keeps_current_order_when_nothing_gets_shorter() -> None:
    """거리가 줄지 않으면 좌표 없는 장소도 제자리에 둔다."""
    a, c = _poi(127, 37), _poi(128, 37)
    b = SimpleNamespace(attachment_id=uuid.uuid4(), feature_snapshot={}, sort_order="a0")
    ordered, total, previous, _ = _optimize_day_order(
        [a, b, c], start_poi_id=a.attachment_id, strategy="two_opt"
    )
    assert ordered == [a, b, c]
    assert total == previous


def test_optimize_keeps_coordless_start_first() -> None:
    start = SimpleNamespace(attachment_id=uuid.uuid4(), feature_snapshot={}, sort_order="a0")
    pois = [start, _poi(126, 37), _poi(128, 37), _poi(127, 37), _poi(129, 37)]
    ordered, total, previous, _ = _optimize_day_order(
        pois, start_poi_id=start.attachment_id, strategy="two_opt"
    )
    assert ordered[0] is start
    assert total is not None and previous is not None and total < previous


def test_optimize_rejects_start_from_another_day() -> None:
    with pytest.raises(TripOptimizeError):
        _optimize_day_order([_poi(126, 37)], start_poi_id=uuid.uuid4(), strategy="two_opt")


def test_two_opt_stops_at_the_limit_with_a_valid_order() -> None:
    rng = random.Random(7)  # noqa: S311 - 재현 가능한 시험 자료
    pois = [_poi(rng.uniform(126, 129), rng.uniform(35, 38)) for _ in range(60)]
    coord_by_id = {
        p.attachment_id: (p.feature_snapshot["coord"]["lon"], p.feature_snapshot["coord"]["lat"])
        for p in pois
    }
    lengths = [_path_distance_m(pois, coord_by_id)]
    for limit in (0, 200, 2_000, 100_000):
        order = _two_opt_improve(pois, coord_by_id, fix_start=True, max_checks=limit)
        assert order[0] is pois[0]
        assert {p.attachment_id for p in order} == set(coord_by_id)
        lengths.append(_path_distance_m(order, coord_by_id))
    assert lengths[1] == lengths[0]
    assert lengths == sorted(lengths, reverse=True)
    assert lengths[-1] < lengths[0]
