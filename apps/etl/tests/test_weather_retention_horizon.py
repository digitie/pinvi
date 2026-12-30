"""T-367 kor-travel-weather 보존 지평 가드 helper 테스트 (네트워크 없이)."""

from __future__ import annotations

from datetime import UTC, datetime

import httpx
import pytest
from dagster import Backoff, Failure, Jitter, build_asset_context

from pinvi.etl.assets.pinvi_weather_retention_horizon import (
    DEFAULT_MIN_RETENTION_DAYS,
    WeatherRetentionGuardError,
    _sample,
    evaluate_retention_horizon,
    pinvi_weather_retention_horizon_guard,
)
from pinvi.etl.resources import PinviNotificationPlannerResource


def test_evaluate_retention_horizon_passes_when_above_threshold() -> None:
    now = datetime(2026, 9, 30, tzinfo=UTC)
    oldest = datetime(2026, 9, 1, tzinfo=UTC)  # 29일 전

    result = evaluate_retention_horizon(location_id="e2e-seoul", oldest_known_at=oldest, now=now)

    assert result.passed is True
    assert result.effective_retention_days == pytest.approx(29.0)
    assert result.min_retention_days == DEFAULT_MIN_RETENTION_DAYS


def test_evaluate_retention_horizon_fails_when_below_threshold() -> None:
    now = datetime(2026, 9, 18, tzinfo=UTC)
    oldest = datetime(2026, 9, 17, tzinfo=UTC)  # 1일 전 — 보존이 기본 2일로 되돌아간 시나리오

    result = evaluate_retention_horizon(location_id="e2e-seoul", oldest_known_at=oldest, now=now)

    assert result.passed is False
    assert result.effective_retention_days == pytest.approx(1.0)


def test_evaluate_retention_horizon_fails_when_no_data_at_all() -> None:
    result = evaluate_retention_horizon(
        location_id="e2e-seoul",
        oldest_known_at=None,
        now=datetime(2026, 9, 18, tzinfo=UTC),
    )

    assert result.passed is False
    assert result.effective_retention_days == 0.0
    assert result.oldest_known_at is None


def test_default_min_retention_days_matches_owner_decision() -> None:
    # ADR-073(2026-10-13): kor-travel-weather 보존 16일 → 7일, 가드 임계 15일 → 6일
    # (보존 7일에 하루 여유 — KST 05:00 측정의 거짓 실패 방지).
    assert DEFAULT_MIN_RETENTION_DAYS == 6


def test_evaluate_retention_horizon_passes_at_exact_threshold() -> None:
    now = datetime(2026, 10, 13, tzinfo=UTC)
    oldest = datetime(2026, 10, 7, tzinfo=UTC)  # 정확히 6일 전

    result = evaluate_retention_horizon(location_id="e2e-seoul", oldest_known_at=oldest, now=now)

    assert result.passed is True
    assert result.effective_retention_days == pytest.approx(6.0)


def test_evaluate_retention_horizon_fails_just_below_threshold() -> None:
    now = datetime(2026, 10, 13, tzinfo=UTC)
    oldest = datetime(2026, 10, 7, 1, tzinfo=UTC)  # 5일 23시간 전

    result = evaluate_retention_horizon(location_id="e2e-seoul", oldest_known_at=oldest, now=now)

    assert result.passed is False
    assert result.min_retention_days == 6


def test_evaluate_retention_horizon_honors_custom_threshold() -> None:
    now = datetime(2026, 9, 18, tzinfo=UTC)
    oldest = datetime(2026, 9, 10, tzinfo=UTC)  # 8일 전 — 기본 임계 6일은 통과

    result = evaluate_retention_horizon(
        location_id="e2e-seoul", oldest_known_at=oldest, now=now, min_retention_days=10
    )

    assert result.passed is False
    assert result.min_retention_days == 10


def test_threshold_breach_is_not_retried() -> None:
    error = WeatherRetentionGuardError("실효 보존 1.0일 < 임계 6일")
    assert isinstance(error, Failure)
    assert error.allow_retries is False


def test_retry_policy_backs_off_with_jitter() -> None:
    policy = pinvi_weather_retention_horizon_guard.op.retry_policy
    assert policy is not None
    assert policy.max_retries == 3
    assert policy.backoff == Backoff.EXPONENTIAL
    assert policy.jitter == Jitter.PLUS_MINUS


@pytest.mark.asyncio
async def test_guard_requests_only_the_internal_sample(monkeypatch: pytest.MonkeyPatch) -> None:
    seen: list[httpx.Request] = []

    def handle(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(
            200,
            json={"data": {"location_id": "anchor-1", "oldest_known_at": "2025-01-01T00:00:00Z"}},
        )

    monkeypatch.setattr(
        PinviNotificationPlannerResource,
        "create_client",
        lambda self: httpx.AsyncClient(
            base_url=self.base_url, transport=httpx.MockTransport(handle)
        ),
    )
    planner = PinviNotificationPlannerResource(planner_key="p" * 40)
    with build_asset_context(asset_config={}) as context:
        result = await pinvi_weather_retention_horizon_guard(context, planner)

    (request,) = seen
    assert request.method == "POST"
    assert str(request.url) == "http://app-api:8000/internal/weather/retention-horizon"
    assert not request.content
    for name, value in planner.headers.items():
        assert request.headers[name] == value
    assert not any("weather" in name for name in request.headers)
    assert result["location_id"] == "anchor-1"
    assert result["passed"] is True


@pytest.mark.asyncio
async def test_missing_planner_key_never_calls_api(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        PinviNotificationPlannerResource, "create_client", lambda self: pytest.fail("호출 금지")
    )
    with pytest.raises(WeatherRetentionGuardError):
        await _sample(PinviNotificationPlannerResource())


@pytest.mark.asyncio
@pytest.mark.parametrize("status", [302, 403, 404, 409, 422, 503])
async def test_http_failure_is_private_and_only_5xx_retries(
    monkeypatch: pytest.MonkeyPatch, status: int
) -> None:
    def handle(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status, text="upstream-private")

    monkeypatch.setattr(
        PinviNotificationPlannerResource,
        "create_client",
        lambda self: httpx.AsyncClient(
            base_url=self.base_url, transport=httpx.MockTransport(handle)
        ),
    )
    error = RuntimeError if status == 503 else WeatherRetentionGuardError
    with pytest.raises(error) as exc:
        await _sample(PinviNotificationPlannerResource(planner_key="p" * 40))
    assert "upstream-private" not in str(exc.value)


@pytest.mark.asyncio
@pytest.mark.parametrize("raw", [None, "bad", "2026-01-01T24:00:00Z", "2026-01-01T00:00:00"])
async def test_empty_or_invalid_sample_fails_without_retry(
    monkeypatch: pytest.MonkeyPatch, raw: str | None
) -> None:
    def handle(request: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"data": {"location_id": "anchor", "oldest_known_at": raw}})

    monkeypatch.setattr(
        PinviNotificationPlannerResource,
        "create_client",
        lambda self: httpx.AsyncClient(
            base_url=self.base_url, transport=httpx.MockTransport(handle)
        ),
    )
    with (
        build_asset_context(asset_config={}) as context,
        pytest.raises(WeatherRetentionGuardError) as exc,
    ):
        await pinvi_weather_retention_horizon_guard(
            context, PinviNotificationPlannerResource(planner_key="p" * 40)
        )
    assert exc.value.allow_retries is False
