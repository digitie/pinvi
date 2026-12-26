"""지도 weather marker 빌더 단위 테스트 (T-368, ADR-068).

`kor-travel-map`을 전혀 참조하지 않는다 — 이 경로가 T-363과 같은 "완전 분리"
원칙을 따른다는 것 자체가 테스트 대상이다.
"""

from __future__ import annotations

from datetime import UTC, datetime

from app.clients.kor_travel_weather import WeatherValueOut
from app.services.weather_map_markers import _derive_condition, _pick_temperature


def _weather_value(
    *,
    location_id: str = "loc-1",
    metric_key: str,
    value_number: float | None,
    forecast_style: str = "short",
    provider: str = "python-kma-api",
    unit: str | None = "deg_c",
    known_at: datetime | None = None,
) -> WeatherValueOut:
    return WeatherValueOut(
        value_id=f"wv-{location_id}-{metric_key}",
        location_id=location_id,
        provider=provider,
        dataset_key="kma_short_forecast",
        weather_domain="forecast",
        forecast_style=forecast_style,
        metric_key=metric_key,
        target_at=datetime(2026, 9, 18, 12, tzinfo=UTC),
        normalization_version="kma-v1",
        collected_at=datetime(2026, 9, 18, 0, tzinfo=UTC),
        source_record_key="sr-1",
        value_number=value_number,
        unit=unit,
        known_at=known_at or datetime(2026, 9, 18, 0, tzinfo=UTC),
    )


def test_pick_temperature_returns_none_without_temp_metric() -> None:
    values = [_weather_value(metric_key="PRECIP", value_number=0.0)]

    assert _pick_temperature(values) is None


def test_pick_temperature_extracts_normalized_value_and_provider() -> None:
    values = [_weather_value(metric_key="TEMP", value_number=21.5, provider="openweathermap")]

    result = _pick_temperature(values)

    assert result == (21.5, "openweathermap")


def test_pick_temperature_prefers_most_recently_known_reading() -> None:
    older = _weather_value(
        metric_key="TEMP",
        value_number=10.0,
        provider="python-kma-api",
        known_at=datetime(2026, 9, 18, 0, tzinfo=UTC),
    )
    newer = _weather_value(
        metric_key="TEMP",
        value_number=15.0,
        provider="openweathermap",
        known_at=datetime(2026, 9, 18, 6, tzinfo=UTC),
    )

    result = _pick_temperature([older, newer])

    assert result == (15.0, "openweathermap")


# ── _derive_condition ────────────────────────────────────────────────────────


def test_derive_condition_defaults_to_cloudy_without_precip_signal() -> None:
    values = [_weather_value(metric_key="TEMP", value_number=20.0)]

    assert _derive_condition(values, temperature_c=20.0) == "cloudy"


def test_derive_condition_rainy_when_precip_positive_and_warm() -> None:
    values = [_weather_value(metric_key="PRECIP", value_number=2.0, forecast_style="ultra_short")]

    assert _derive_condition(values, temperature_c=15.0) == "rainy"


def test_derive_condition_snowy_when_precip_positive_and_freezing() -> None:
    values = [_weather_value(metric_key="PRECIP", value_number=2.0, forecast_style="ultra_short")]

    assert _derive_condition(values, temperature_c=-1.0) == "snowy"


def test_derive_condition_ignores_zero_precip() -> None:
    values = [_weather_value(metric_key="PRECIP", value_number=0.0, forecast_style="ultra_short")]

    assert _derive_condition(values, temperature_c=-5.0) == "cloudy"


def test_derive_condition_never_claims_sunny() -> None:
    """맑음을 근거 없이 단정하지 않는다는 설계 원칙 자체를 고정한다."""

    values = [_weather_value(metric_key="TEMP", value_number=25.0)]

    assert _derive_condition(values, temperature_c=25.0) != "sunny"


# ── build_weather_markers_in_bounds ─────────────────────────────────────────
