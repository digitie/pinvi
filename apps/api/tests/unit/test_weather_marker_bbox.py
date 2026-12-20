"""지도 범위 오류는 날씨 공급자 선택과 무관하게 조회 전에 거절한다."""

from unittest.mock import Mock

import pytest
from fastapi import HTTPException

from app.api.v1.weather_markers import weather_markers_in_bounds
from app.core.bbox import parse_bbox
from app.core.config import settings


@pytest.mark.asyncio
@pytest.mark.parametrize("via_map", [False, True])
@pytest.mark.parametrize(
    "bbox",
    ["128,36,127,37", "127,37,128,36", "123,36,128,37", "127,36,128,44", "nan,36,128,37"],
)
async def test_reject_invalid_bounds_before_lookup(
    monkeypatch: pytest.MonkeyPatch, via_map: bool, bbox: str
) -> None:
    monkeypatch.setattr(settings, "pinvi_kor_travel_weather_map_markers_enabled", True)
    monkeypatch.setattr(settings, "pinvi_kor_travel_map_weather_enabled", via_map)
    weather, maps = Mock(), Mock()
    with pytest.raises(HTTPException) as error:
        await weather_markers_in_bounds(
            _current_user="test",
            weather_client=weather,
            kor_travel_map_client=maps,
            bbox=bbox,
            zoom=12,
        )
    assert error.value.status_code == 400
    assert isinstance(error.value.detail, dict)
    assert error.value.detail["code"] == "VALIDATION_ERROR"
    assert not weather.mock_calls
    assert not maps.mock_calls


def test_inclusive_bounds() -> None:
    assert parse_bbox("124,33,132,43").as_tuple() == (124, 33, 132, 43)
    assert parse_bbox("127,37,127,37").as_tuple() == (127, 37, 127, 37)
