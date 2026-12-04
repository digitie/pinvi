"""장소 날씨 **상세** — kor-travel-weather service 표면 직접 읽기 (PinVi ADR-086, weather ADR-107).

`docs/integrations/kor-travel-weather.md` §10이 정본이다. 사용자가 열어서 보는 상세(예보 팝업·장소 정보 패널의
"날씨·예보"·날짜 날씨의 "+N" 펼침과 지난 날의 아침/점심/저녁·관리자 weather-values)만 이 경로다. 늘 보이는 기본
화면(배지·날짜 칩·지도 마커)은 계속 Map(또는 공개 weather) 경로를 읽는다 — 이 모듈을 부르지 않는다.

흐름(장소 하나):

1. ``GET /v1/service/weather/resolve`` — 좌표의 원천 위치 집합(``source_location_ids`` — 가장 가까운 측정소 + 주변
   격자 + 부분마다 값이 있는 가장 가까운 위치). 반경 20 → 50 → 100 km(공개·Map 경로와 같은 단계). 어느 반경에도
   없으면 확인된 "없음"이다.
2. ``POST /v1/service/weather/locations/batch`` — 그 위치들(50곳씩 청크, 청크 실패는 그 청크만 실패)의 관측·예보·
   세 구간 요약·특보. 응답은 Map weather 묶음과 같은 모양이라 해석·평탄화는 `weather_map_state.py`를 그대로 쓴다.
3. provider 우선순위 dedupe(`weather_metrics.py`) → 대상 날짜가 있으면 그 KST 날짜로 자른다 → `FeatureWeatherCard`.

**부분별 상태.** 부분(`current`·`forecasts.<style>`·`daily_summaries`)이 `not_loaded`·`unavailable`이면 "모른다"다.
그 부분을 맡은 위치(resolve가 부분마다 고른 위치)에서 "모른다"이거나, 청크 하나라도 실패했거나, 요청한 위치
전부가 `missing`이면 확신 있는 카드를 만들지 않고 ``KorTravelWeatherDetailUnavailable``이다(호출자가 503 — 화면은
기본 카드를 그대로 둔다). 전부 확인됐는데 값이 없을 때만 빈 카드다. 특보(`alerts`)가 `unavailable`이면 특보 없이 진행한다(특보는 보조 정보 — 기존 규칙과 같다).

**날짜 창(`detail_window`).** 대상 날짜가 없으면 기본 카드와 같은 창(관측 + 지금부터 3일 예보 + 특보)이다. 날짜가
있으면 trip view의 날짜별 카드와 같은 기준이다 — 지난 날은 세 구간 요약만(weather 보존 14일 안), 오늘은 관측 +
남은 예보 + 끝난 구간 요약 + 특보, 앞날은 그날 예보(weather 예보 창 15일 안).
"""

from __future__ import annotations

import asyncio
import logging
import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, Final

from pydantic import BaseModel, ConfigDict, Field, StrictBool, ValidationError

from app.clients.kor_travel_weather import (
    KorTravelWeatherContractError,
    WeatherValueOut,
    _decode_weather_value,
)
from app.clients.kor_travel_weather_detail import (
    FORECAST_STYLES,
    LAT_RANGE,
    LON_RANGE,
    MAX_BATCH_IDS,
    MAX_DAILY_DAYS,
    UNKNOWN_STATUSES,
    DetailSection,
    KorTravelWeatherDetailClient,
    KorTravelWeatherDetailNotFound,
    KorTravelWeatherDetailUnavailable,
    ResolvedSources,
)
from app.core.time import KST
from app.schemas.feature import FeatureWeatherCard
from app.services.weather_location_resolver import _RESOLVE_RADII_KM
from app.services.weather_map_state import (
    MapWeatherBatch,
    MapWeatherBundle,
    bundle_values,
    chunked,
)
from app.services.weather_metrics import (
    WeatherFact,
    dedupe_by_provider_priority,
    to_weather_metric,
)

logger = logging.getLogger(__name__)

#: 상세 요청 하나의 전체 예산(초). 해석(≤ 20초 read) + 값(≤ 20초 read)이 겹쳐도 사용자가 연 화면이 매달리지 않게.
DETAIL_REQUEST_BUDGET_SECONDS: Final = 25.0
#: 청크를 동시에 몇 개까지 보내는가(worker당 상세 동시 상한 4의 절반 — 다른 상세 하나가 같이 돌 수 있게).
_BATCH_CONCURRENCY: Final = 2
#: 대상 날짜가 없을 때 예보 창(기본 카드 `weather_card._asof_window`와 같다).
_DEFAULT_FORECAST_DAYS: Final = 3
#: 앞날 상한 — `forecast_to`(그 다음 날 00:00 KST)가 weather 예보 창(지금부터 15일) 안이어야 한다.
_MAX_FUTURE_DAYS: Final = 13


# ── weather 상세 묶음 = Map 묶음 + 특보 부분 ────────────────────────────────────────────────


class DetailAlertSection(BaseModel):
    """weather `DetailAlertSection` — 요청할 때만 오는 "지금 유효한 특보"(캐시하지 않은 DB 읽기)."""

    model_config = ConfigDict(extra="ignore", frozen=True)

    status: str
    alert_scope_unverified: StrictBool = False
    items: list[dict[str, Any]] = Field(default_factory=list)


class DetailWeatherBundle(MapWeatherBundle):
    alerts: DetailAlertSection | None = None


class DetailWeatherBatch(MapWeatherBatch):
    items: list[DetailWeatherBundle]  # type: ignore[assignment]


def parse_detail_batch(data: dict[str, Any]) -> DetailWeatherBatch:
    try:
        return DetailWeatherBatch.model_validate(data)
    except ValidationError as exc:
        raise KorTravelWeatherDetailUnavailable(
            f"weather 상세 응답 해석 실패: {exc.error_count()}건", code="UPSTREAM_CONTRACT"
        ) from exc


def alert_values(bundle: DetailWeatherBundle) -> list[WeatherValueOut]:
    """특보 행(`WeatherValueOut` — 공개 경로와 같은 행이라 `weather_domain="weather_alert"` → `advisory`)."""
    section = bundle.alerts
    if section is None or section.status != "ok":
        return []
    out: list[WeatherValueOut] = []
    for raw in section.items:
        try:
            out.append(_decode_weather_value(raw))
        except KorTravelWeatherContractError as exc:
            logger.warning("weather_detail.alert_decode_failed: %s — 그 특보만 뺀다", exc)
    return out


# ── 날짜 창 ────────────────────────────────────────────────────────────────────────────────


@dataclass(frozen=True, slots=True)
class DetailWindow:
    sections: tuple[DetailSection, ...]
    forecast_from: datetime | None = None
    forecast_to: datetime | None = None
    daily_days: int | None = None
    daily_dates: tuple[date, ...] = ()
    daily_complete_only: tuple[date, ...] = ()
    #: 있으면 값을 이 KST 날짜로 자른다(trip view 날짜 카드와 같은 기준).
    slice_date: date | None = None


def _kst_midnight(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=KST)


def detail_window(target: date | None, *, now: datetime) -> DetailWindow | None:
    """읽을 부분과 창. 읽을 것이 없으면(보존·예보 창 밖) None — 호출자는 빈 카드다."""
    if target is None:
        return DetailWindow(
            sections=("current", "forecasts", "alerts"),
            forecast_from=now,
            forecast_to=now + timedelta(days=_DEFAULT_FORECAST_DAYS),
        )
    today = now.astimezone(KST).date()
    if target < today:
        days = (today - target).days + 1  # 오늘 포함
        if days > MAX_DAILY_DAYS:
            return None
        return DetailWindow(
            sections=("daily_summaries",),
            # 하루 여유: 자정 무렵 PinVi와 weather의 "오늘"이 하루 어긋나도 대상 날짜가 창에 든다(상한 14).
            daily_days=min(MAX_DAILY_DAYS, days + 1),
            daily_dates=(target,),
            slice_date=target,
        )
    if target == today:
        return DetailWindow(
            sections=("current", "forecasts", "daily_summaries", "alerts"),
            # 지금보다 이른 `forecast_from`은 weather가 지금으로 당긴다 — 처음부터 지금을 보낸다.
            forecast_from=now,
            forecast_to=_kst_midnight(today + timedelta(days=1)),
            daily_days=2,  # 하루 여유(위와 같은 이유)
            daily_dates=(today,),
            # 오늘은 끝난 구간만(진행 중인 구간의 반쪽 요약을 보이지 않는다 — trip view와 같다).
            daily_complete_only=(today,),
            slice_date=today,
        )
    if (target - today).days > _MAX_FUTURE_DAYS:
        return None
    return DetailWindow(
        sections=("forecasts",),
        forecast_from=_kst_midnight(target),
        forecast_to=_kst_midnight(target + timedelta(days=1)),
        slice_date=target,
    )


# ── 수집 ──────────────────────────────────────────────────────────────────────────────────


@dataclass(slots=True)
class DetailValues:
    """확정된 값(모르는 부분이 있으면 이 값을 만들지 않고 ``Unavailable``을 올린다)."""

    values: list[WeatherFact] = field(default_factory=list)
    latest_known: datetime | None = None


def _value_kst_date(value: WeatherFact) -> date | None:
    instant = value.valid_at or value.target_at or value.observed_at or value.valid_from
    if instant is None:
        return None
    return instant.astimezone(KST).date()


async def resolve_sources(
    client: KorTravelWeatherDetailClient,
    *,
    lat: float,
    lon: float,
    radii_km: Sequence[float],
) -> ResolvedSources | None:
    """좌표 → 원천 위치 집합과 부분별 선택. 어느 반경에도 위치가 없으면 None(확인된 없음).

    weather 좌표 범위 밖(해외에 직접 추가한 장소 등)은 부르지 않고 None이다 — weather는 422로 거절한다.
    """
    if not (
        math.isfinite(lat)
        and math.isfinite(lon)
        and LAT_RANGE[0] <= lat <= LAT_RANGE[1]
        and LON_RANGE[0] <= lon <= LON_RANGE[1]
    ):
        return None
    for radius_km in radii_km:
        try:
            resolved = await client.resolve(lat=lat, lon=lon, radius_m=radius_km * 1000.0)
        except KorTravelWeatherDetailNotFound:
            continue
        return resolved if resolved.source_location_ids else None
    return None


def _required_parts(window: DetailWindow) -> list[str]:
    """이 창이 요청하는 비특보 부분 — resolve 선택 키와 같은 이름(`current`·`forecasts.<style>`·`daily_summaries`)."""
    parts: list[str] = []
    if "current" in window.sections:
        parts.append("current")
    if "forecasts" in window.sections:
        parts += [f"forecasts.{style}" for style in FORECAST_STYLES]
    if "daily_summaries" in window.sections:
        parts.append("daily_summaries")
    return parts


def _bundle_part_status(bundle: DetailWeatherBundle, part: str) -> str | None:
    section: Any
    if part == "current":
        section = bundle.current
    elif part == "daily_summaries":
        section = bundle.daily_summaries
    else:
        section = getattr(bundle.forecasts, part.split(".", 1)[1])
    return None if section is None else str(section.status)


def _unknown_parts(
    window: DetailWindow,
    resolved: ResolvedSources,
    *,
    bundles: Mapping[str, DetailWeatherBundle],
    missing: set[str],
    failed_chunk_ids: set[str],
) -> list[str]:
    """값이 "모른다"인 부분 — 그 부분을 맡은 위치(resolve가 고른 위치)에서 읽지 못했다.

    - resolve가 그 부분을 `not_loaded`·`unavailable`로 답했다.
    - 고른 위치가 실패한 청크에 들었거나, 배치가 묶음도 `missing`도 주지 않았다.
    - 고른 위치가 배치에서 `missing`이다 — resolve는 값이 있다고 했는데 지금 세대에 없다(세대 어긋남). "없음"이 아니다.
    - 고른 위치의 그 부분이 배치에서 `not_loaded`·`unavailable`이다.

    resolve가 `no_data`로 답한 부분(어느 위치에도 값이 없음)은 확인된 없음이다. 다른 위치의 실패는 이 부분과 무관하다.
    """
    unknown: list[str] = []
    for part in _required_parts(window):
        pick = resolved.picks.get(part)
        if pick is None or pick.status in UNKNOWN_STATUSES:
            unknown.append(part)
            continue
        if pick.status != "ok" or pick.location_id is None:
            continue
        location_id = pick.location_id
        bundle = bundles.get(location_id)
        if location_id in failed_chunk_ids or location_id in missing or bundle is None:
            unknown.append(part)
            continue
        if _bundle_part_status(bundle, part) in UNKNOWN_STATUSES:
            unknown.append(part)
    return unknown


async def collect_detail_values(
    client: KorTravelWeatherDetailClient,
    *,
    lat: float,
    lon: float,
    window: DetailWindow,
    radii_km: Sequence[float] = _RESOLVE_RADII_KM,
) -> DetailValues:
    """해석 → 값 묶음(청크) → 평탄화·dedupe·날짜 자르기.

    "모른다"를 "없다"로 내지 않는다 — 다음이면 확신 있는 카드를 만들지 않고 ``Unavailable``을 올린다(호출자는 503,
    화면은 기본 카드 유지): 해석 실패, 청크 하나라도 실패, 요청한 위치 전부가 `missing`, 요청한 비특보 부분 하나라도
    맡은 위치에서 `not_loaded`·`unavailable`(`_unknown_parts`). 특보 `unavailable`은 특보만 뺀다(소유자 결정 — 특보는
    보조 정보).
    """
    resolved = await resolve_sources(client, lat=lat, lon=lon, radii_km=radii_km)
    if resolved is None:
        return DetailValues()
    ids = list(resolved.source_location_ids)

    semaphore = asyncio.Semaphore(_BATCH_CONCURRENCY)
    errors: list[KorTravelWeatherDetailUnavailable] = []
    bundles: dict[str, DetailWeatherBundle] = {}
    missing: set[str] = set()
    failed_chunk_ids: set[str] = set()

    async def one(chunk: list[str]) -> None:
        async with semaphore:
            try:
                batch = parse_detail_batch(
                    await client.batch(
                        chunk,
                        sections=window.sections,
                        forecast_from=window.forecast_from
                        if "forecasts" in window.sections
                        else None,
                        forecast_to=window.forecast_to if "forecasts" in window.sections else None,
                        daily_days=window.daily_days
                        if "daily_summaries" in window.sections
                        else None,
                    )
                )
            except KorTravelWeatherDetailUnavailable as exc:
                (logger.debug if exc.code == "CIRCUIT_OPEN" else logger.warning)(
                    "weather_detail.batch_failed: %s",
                    exc,
                    extra={"location_count": len(chunk), "code": exc.code},
                )
                errors.append(exc)
                failed_chunk_ids.update(chunk)
                return
        for bundle in batch.items:
            bundles[bundle.location.location_id] = bundle
        for item in batch.missing:
            if item.location_id is not None:
                missing.add(item.location_id)

    await asyncio.gather(*(one(chunk) for chunk in chunked(ids, MAX_BATCH_IDS)))
    if errors:
        # 청크 하나라도 실패하면 그 위치들의 값을 모른다 — 남은 값으로 확신 있는 카드를 만들지 않는다.
        first = errors[0]
        retry_after = max((e.retry_after for e in errors if e.retry_after), default=None)
        raise KorTravelWeatherDetailUnavailable(
            str(first), code=first.code, retry_after=retry_after
        )
    if ids and missing.issuperset(ids):
        raise KorTravelWeatherDetailUnavailable(
            "weather가 요청한 위치 전부를 missing으로 답했다(세대 어긋남 — 없음이 아니라 모른다).",
            code="DETAIL_PARTIAL",
        )
    unknown = _unknown_parts(
        window, resolved, bundles=bundles, missing=missing, failed_chunk_ids=failed_chunk_ids
    )
    if unknown:
        logger.info("weather_detail.unknown_parts", extra={"parts": unknown})
        raise KorTravelWeatherDetailUnavailable(
            f"weather 상세의 부분을 모른다: {', '.join(unknown)}", code="DETAIL_PARTIAL"
        )

    values: list[WeatherFact] = []
    for location_id in ids:
        bundle = bundles.get(location_id)
        if bundle is None:
            continue
        values += bundle_values(
            bundle,
            daily_dates=window.daily_dates,
            daily_complete_only=window.daily_complete_only,
        )
        values += alert_values(bundle)

    deduped: list[WeatherFact] = list(dedupe_by_provider_priority(values))
    if window.slice_date is not None:
        deduped = [value for value in deduped if _value_kst_date(value) == window.slice_date]
    latest_known = max((value.known_at or value.collected_at for value in deduped), default=None)
    return DetailValues(values=deduped, latest_known=latest_known)


async def collect_detail_values_within_budget(
    client: KorTravelWeatherDetailClient,
    *,
    lat: float,
    lon: float,
    target: date | None,
    budget_seconds: float = DETAIL_REQUEST_BUDGET_SECONDS,
    now: datetime | None = None,
) -> tuple[DetailValues, DetailWindow | None]:
    """창을 정하고 예산 안에서 모은다. 예산을 넘기면 ``Unavailable(UPSTREAM_TIMEOUT)``."""
    window = detail_window(target, now=now or datetime.now(UTC))
    if window is None:
        return DetailValues(), None
    try:
        async with asyncio.timeout(budget_seconds):
            return await collect_detail_values(client, lat=lat, lon=lon, window=window), window
    except TimeoutError as exc:
        logger.warning("weather_detail.budget_exceeded", extra={"budget_seconds": budget_seconds})
        raise KorTravelWeatherDetailUnavailable(
            "weather 상세 예산 초과", code="UPSTREAM_TIMEOUT"
        ) from exc


async def build_weather_detail_card(
    client: KorTravelWeatherDetailClient,
    *,
    key: str,
    lat: float,
    lon: float,
    target: date | None,
    budget_seconds: float = DETAIL_REQUEST_BUDGET_SECONDS,
    now: datetime | None = None,
) -> FeatureWeatherCard:
    """좌표의 상세 카드(`FeatureWeatherCard` — 기본 카드와 같은 셰입). 모르면 ``Unavailable``."""
    asof = _kst_midnight(target) if target is not None else None
    result, _window = await collect_detail_values_within_budget(
        client, lat=lat, lon=lon, target=target, budget_seconds=budget_seconds, now=now
    )
    if not result.values:
        # 전부 확인됐는데 값이 없다(모르는 부분이 있었으면 위에서 `Unavailable`이었다).
        return FeatureWeatherCard(feature_id=key, asof=asof)
    metrics = [to_weather_metric(value) for value in result.values]
    return FeatureWeatherCard(
        feature_id=key,
        asof=asof,
        latest_at=result.latest_known,
        is_stale=any(value.source_stale for value in result.values),
        source_styles=sorted({metric.forecast_style for metric in metrics}),
        metrics=metrics,
    )
