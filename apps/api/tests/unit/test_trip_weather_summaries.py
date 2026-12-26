"""오늘과 지난 날의 요약 범위."""

from datetime import datetime, timedelta

from app.services import trip_weather_batch as ts
from tests import weather_detail_fixtures as fx

_TODAY = datetime.now(fx.KST).date()
_YESTERDAY = _TODAY - timedelta(days=1)


def test_window_keeps_today_and_past_days_inside_the_weather_request_window() -> None:
    old = _TODAY - timedelta(days=14)  # 오늘 포함 14일 밖 — weather 보존 밖이라 묻지 않는다
    edge = _TODAY - timedelta(days=13)
    window = ts.summary_window(
        [_TODAY + timedelta(days=2), _TODAY, edge, old, _YESTERDAY], today=_TODAY
    )
    assert window.dates == (edge, _YESTERDAY, _TODAY)
    assert window.complete_only == (_TODAY,)
    assert window.daily_days == 14  # 13일 전 + 오늘 + 하루 여유 = 15 → 상한 14


def test_window_without_today_or_past_days_reads_nothing() -> None:
    window = ts.summary_window([_TODAY + timedelta(days=1)], today=_TODAY)
    assert window == ts.SummaryWindow()
    window = ts.summary_window([_YESTERDAY], today=_TODAY)
    assert (window.dates, window.complete_only, window.daily_days) == ((_YESTERDAY,), (), 3)
