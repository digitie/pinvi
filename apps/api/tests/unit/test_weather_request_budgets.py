"""직접 weather 카드와 관리자 요청은 각 설정 예산을 사용한다."""

from __future__ import annotations

from types import SimpleNamespace

from app.services import admin_weather_values, weather_card


async def test_direct_card_reads_its_configured_budget(monkeypatch) -> None:
    seen = []

    async def collect(*_args, **_kwargs):
        seen.append(_kwargs["budget_seconds"])
        from app.schemas.feature import FeatureWeatherCard

        return FeatureWeatherCard(feature_id="fixture")

    monkeypatch.setattr(
        weather_card,
        "settings",
        SimpleNamespace(pinvi_kor_travel_weather_request_budget_seconds=0.25),
        raising=False,
    )
    monkeypatch.setattr(weather_card, "build_weather_detail_card", collect)
    await weather_card.build_feature_weather_card(
        SimpleNamespace(in_transaction=lambda: False),
        feature_id="fixture",
        lat=37.5,
        lon=127.0,
        asof=None,
        weather_client=None,
    )
    assert 0.20 < seen[0] <= 0.25


async def test_admin_uses_its_budget_instead_of_card_budget(monkeypatch) -> None:
    seen = []

    async def collect(*_args, **kwargs):
        seen.append(kwargs.get("budget_seconds"))
        return SimpleNamespace(values=[], latest_known=None), None

    monkeypatch.setattr(
        admin_weather_values,
        "settings",
        SimpleNamespace(pinvi_kor_travel_weather_admin_request_budget_seconds=0.8),
        raising=False,
    )
    monkeypatch.setattr(admin_weather_values, "collect_detail_values_within_budget", collect)
    await admin_weather_values.build_admin_feature_weather_values(
        SimpleNamespace(in_transaction=lambda: False),
        feature_id="fixture",
        lat=37.5,
        lon=127.0,
        asof=None,
        detail_client=None,
    )
    assert seen == [0.8]
