"""DB 연결 없이 Pinvi의 풀 상태별 Prometheus 계약을 검증한다."""

from types import SimpleNamespace
from unittest.mock import Mock, call

import pytest

from app.db import session
from app.middleware import prometheus


def test_pool_gauges_keep_negative_overflow_and_zero_without_checkout(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    pool = Mock()
    pool.size.return_value = 5
    pool.checkedin.return_value = 0
    pool.checkedout.return_value = 2
    pool.overflow.return_value = -3
    monkeypatch.setattr(session, "engine", SimpleNamespace(sync_engine=SimpleNamespace(pool=pool)))
    gauge = Mock()
    monkeypatch.setattr(prometheus, "DB_POOL_CONNECTIONS", gauge)

    prometheus.update_db_pool_metrics()

    assert pool.mock_calls == [call.size(), call.checkedin(), call.checkedout(), call.overflow()]
    assert gauge.mock_calls == [
        call.labels(state="size"),
        call.labels().set(5.0),
        call.labels(state="checked_in"),
        call.labels().set(0.0),
        call.labels(state="checked_out"),
        call.labels().set(2.0),
        call.labels(state="overflow"),
        call.labels().set(-3.0),
    ]


@pytest.mark.parametrize(
    "invalid", [float("nan"), float("inf"), True, -1, pytest.param(10**400, id="too-large")]
)
def test_pool_invalid_and_failed_counts_do_not_erase_other_states(
    monkeypatch: pytest.MonkeyPatch,
    invalid: object,
) -> None:
    pool = SimpleNamespace(
        size=lambda: invalid,
        checkedin=Mock(side_effect=RuntimeError("private detail")),
        checkedout=lambda: 2,
        overflow=lambda: -1,
    )
    monkeypatch.setattr(session, "engine", SimpleNamespace(sync_engine=SimpleNamespace(pool=pool)))
    assert prometheus._db_pool_snapshot() == {
        "size": 0.0,
        "checked_in": 0.0,
        "checked_out": 2.0,
        "overflow": -1.0,
    }


@pytest.mark.parametrize(
    "engine",
    [
        None,
        SimpleNamespace(sync_engine=SimpleNamespace(pool=None)),
        SimpleNamespace(sync_engine=SimpleNamespace(pool=object())),
    ],
)
def test_missing_pool_observers_reset_all_four_states(
    monkeypatch: pytest.MonkeyPatch,
    engine: object,
) -> None:
    monkeypatch.setattr(session, "engine", engine)
    assert prometheus._db_pool_snapshot() == {
        "size": 0.0,
        "checked_in": 0.0,
        "checked_out": 0.0,
        "overflow": 0.0,
    }
