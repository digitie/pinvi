"""Python 3.14가 `24:00:00`을 다음 날 0시로 받아들여도 밖에서 받은 시각은 계속 거부하는지 본다."""

from __future__ import annotations

from datetime import datetime

import pytest

from app.clients.kor_travel_weather import KorTravelWeatherContractError, _decode_datetime
from app.core.time import parse_iso_datetime
from app.services.admin_etl import _as_datetime
from app.services.source_introduction import map_recorded_on
from app.webhooks.resend import _parse_event_time

HOUR_24 = "2026-01-01T24:00:00+00:00"


@pytest.mark.parametrize(
    "value",
    [
        HOUR_24,
        "2026-01-01 24:00",
        "2026-01-01T24",
        "20260101T240000Z",
        "2026-W01-4T24:00:00",
        "2026W014T24:00:00",
        # 구분자는 아무 글자나 된다.
        "2026-01-01-24:00:00+00:00",
        "20260101-240000Z",
    ],
)
def test_hour_24_is_refused(value: str) -> None:
    with pytest.raises(ValueError):
        parse_iso_datetime(value)


@pytest.mark.parametrize(
    "value",
    ["2026-01-24T00:24:24.242424+09:00", "20240124T002400Z", "2026-W24-1T00:24", "2026-12-24"],
)
def test_other_values_read_like_fromisoformat(value: str) -> None:
    assert parse_iso_datetime(value) == datetime.fromisoformat(value)


def test_external_times_refuse_hour_24() -> None:
    assert _parse_event_time(HOUR_24) is None
    assert _as_datetime(HOUR_24) is None
    assert map_recorded_on({"updated_at": HOUR_24}) is None
    with pytest.raises(KorTravelWeatherContractError):
        _decode_datetime(HOUR_24, field_name="known_at", what="current")
