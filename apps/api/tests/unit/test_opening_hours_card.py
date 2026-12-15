"""지도와 여행에서 함께 읽는 장소 카드의 영업시간 계약."""

from datetime import datetime

import pytest

from app.services.opening_hours import hours_summary


def schedule(end: str = "0200") -> dict[str, object]:
    return {
        "open_now": False,
        "periods": [{"open": {"day": 5, "time": "2000"}, "close": {"day": 6, "time": end}}],
        "weekday_text": ["금요일 저녁부터 운영"],
    }


@pytest.mark.parametrize(
    ("end", "saturday", "carry"),
    [("0200", "휴무", "02:00"), ("0559", "휴무", "05:59"), ("0600", "00:00~06:00", None)],
)
def test_week_and_actual_open(end: str, saturday: str, carry: str | None) -> None:
    at = datetime.fromisoformat("2026-12-18T16:00:00+00:00")
    result = hours_summary(schedule(end), at)
    assert result is not None
    assert result.status == "open"
    assert result.carry_until == carry
    assert result.week[5] == f"토요일: {saturday}"
    assert result.week[4].startswith("금요일: 20:00~익일 ")
    assert result.source_text == ["금요일 저녁부터 운영"]
    assert result.as_of == "2026-12-19 01:00"


def test_override_and_close_boundary() -> None:
    at = datetime.fromisoformat("2026-12-19T02:00:00+09:00")
    result = hours_summary(schedule(), at)
    assert result is not None and result.status == "closed"
    special = [
        {
            "date": "2026-12-20",
            "periods": [{"open": {"day": 0, "time": "1030"}, "close": {"day": 0, "time": "1430"}}],
        },
        {"date": "2026-12-19", "is_closed": True},
        {"date": "2026-12-12", "is_closed": True},
    ]
    result = hours_summary({**schedule(), "special_days": special}, at.replace(hour=1))
    assert result is not None and result.status == "closed" and result.carry_until is None
    assert result.exceptions == ["2026-12-19: 휴무", "2026-12-20: 10:30~14:30"]


def test_no_false_status_from_partial_or_invalid_data() -> None:
    at = datetime.fromisoformat("2026-12-19T12:00:00+09:00")
    assert hours_summary({"weekday_text": ["격주 운영"]}, at) is None
    assert hours_summary(schedule("9999"), at) is None
    result = hours_summary({**schedule(), "partial": True}, at)
    assert result is not None and result.status == "unknown"
    assert "토요일: 정보 없음" in result.week
