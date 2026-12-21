"""여행·공유·일일 안내의 날씨. 저장 좌표와 원천 위치를 각각 한 번씩만 읽는다."""

from __future__ import annotations

import asyncio
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from prometheus_client import Counter
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kor_travel_weather_detail import (
    LAT_RANGE,
    LON_RANGE,
    MAX_BATCH_IDS,
    MAX_DAILY_DAYS,
    DetailSection,
    KorTravelWeatherDetailClient,
    KorTravelWeatherDetailUnavailable,
    ResolvedSources,
)
from app.core.time import KST as _SEOUL
from app.db.session import release_read_connection
from app.models.poi import TripDayPoi
from app.services.poi_weather import poi_coord, poi_weather_key
from app.services.weather_detail import (
    _RESOLVE_RADII_KM,
    DetailWeatherBundle,
    DetailWindow,
    _unknown_parts,
    alert_values,
    parse_detail_batch,
)
from app.services.weather_map_state import MapWeatherBundle, bundle_values
from app.services.weather_metrics import WeatherFact, dedupe_by_provider_priority, to_weather_metric

SUMMARY_OUTCOMES = Counter(
    "pinvi_trip_weather_summary_features_total",
    "Trip view daily-summary outcomes per feature (kor-travel-weather direct).",
    ("outcome",),
)

type Coord = tuple[float, float]
type DayMaps = dict[int, dict[str, dict[str, Any]]]


def _weather_target_at(value: date) -> datetime:
    """해당 한국 일자의 24시간 timeline이 시작되는 aware datetime을 만든다."""
    return datetime.combine(value, time.min, tzinfo=_SEOUL)


def _value_seoul_date(value: WeatherFact) -> date | None:
    instant = value.valid_at or value.target_at or value.observed_at or value.valid_from
    if instant is None:
        return None
    return instant.astimezone(_SEOUL).date()


def forecast_horizon(bundles: Iterable[MapWeatherBundle]) -> date | None:
    """받은 예보(`ok` 부분)의 마지막 대상 시각의 KST 날짜. 예보가 하나도 없으면 None(범위를 모른다)."""
    latest: datetime | None = None
    for bundle in bundles:
        for _style, section in bundle.forecasts.by_style():
            if section.status != "ok":
                continue
            for group in section.groups:
                for target in group.target_at:
                    if latest is None or target > latest:
                        latest = target
    return latest.astimezone(_SEOUL).date() if latest is not None else None


@dataclass(frozen=True, slots=True)
class SummaryWindow:
    """요약을 읽을 날짜와 창. ``dates``가 비면 요약을 묻지 않는다."""

    dates: tuple[date, ...] = ()
    complete_only: tuple[date, ...] = ()
    daily_days: int | None = None


def summary_window(needed_dates: Sequence[date], *, today: date) -> SummaryWindow:
    """trip 일자 중 요약을 읽을 날짜 — 오늘과 지난 일자 중 weather 요청 창(오늘 포함 ``MAX_DAILY_DAYS``일) 안.

    창 밖의 더 오래된 일자는 weather 보존 밖이라 묻지 않는다(그 날은 확인된 "없음" — 종전 Map 경로의 14일과 같다).
    ``daily_days``에는 하루 여유를 둔다 — 자정 무렵 PinVi와 weather의 "오늘"이 하루 어긋나도 대상 날짜가 창에 든다(상세와 같다).
    """
    dates = tuple(
        sorted({d for d in needed_dates if d <= today and (today - d).days < MAX_DAILY_DAYS})
    )
    if not dates:
        return SummaryWindow()
    return SummaryWindow(
        dates=dates,
        complete_only=tuple(d for d in dates if d == today),
        daily_days=min(MAX_DAILY_DAYS, (today - dates[0]).days + 2),
    )


async def resolve_coordinates(
    client: KorTravelWeatherDetailClient, coords: Iterable[Coord]
) -> dict[Coord, ResolvedSources | None]:
    """반경 밖이면 다음 반경을 묻는다. 장애가 난 청크의 좌표는 결과에서 빼서 없음과 구별한다."""
    result: dict[Coord, ResolvedSources | None] = {}
    pending = sorted(set(coords))
    slots = asyncio.Semaphore(2)
    for radius in _RESOLVE_RADII_KM:
        if not pending:
            break

        async def one(chunk: list[Coord], radius_m: float) -> None:
            async with slots:
                try:
                    items = await client.resolve_batch(chunk, radius_m=radius_m)
                except KorTravelWeatherDetailUnavailable:
                    return
            result.update(zip(chunk, items, strict=True))

        await asyncio.gather(
            *(
                one(pending[i : i + MAX_BATCH_IDS], radius * 1000)
                for i in range(0, len(pending), MAX_BATCH_IDS)
            )
        )
        pending = [c for c in pending if c in result and result[c] is None]
        for c in pending:
            del result[c]
    result.update(dict.fromkeys(pending))
    return result


async def _read(
    client: KorTravelWeatherDetailClient,
    ids: list[str],
    window: DetailWindow,
    bundles: dict[str, DetailWeatherBundle],
) -> None:
    slots = asyncio.Semaphore(2)

    async def one(chunk: list[str]) -> None:
        async with slots:
            try:
                batch = parse_detail_batch(
                    await client.batch(
                        chunk,
                        sections=window.sections,
                        forecast_from=window.forecast_from,
                        forecast_to=window.forecast_to,
                        daily_days=window.daily_days,
                    )
                )
            except KorTravelWeatherDetailUnavailable:
                return
        returned = [item.location.location_id for item in batch.items] + [
            m.location_id for m in batch.missing
        ]
        if len(returned) != len(chunk) or set(returned) != set(chunk):
            return
        bundles.update((b.location.location_id, b) for b in batch.items)

    await asyncio.gather(
        *(one(ids[i : i + MAX_BATCH_IDS]) for i in range(0, len(ids), MAX_BATCH_IDS))
    )


def _window(dates: list[date], today: date, *, summaries: bool) -> DetailWindow:
    summary = summary_window(dates, today=today) if summaries else SummaryWindow()
    sections: list[DetailSection] = []
    start = end = None
    if max(dates) >= today:
        sections.extend(("current", "forecasts", "alerts"))
        start = _weather_target_at(today)
        end = _weather_target_at(today + timedelta(days=min(14, (max(dates) - today).days + 1)))
    if summary.dates:
        sections.append("daily_summaries")
    return DetailWindow(
        sections=tuple(sections),
        forecast_from=start,
        forecast_to=end,
        daily_days=summary.daily_days,
        daily_dates=summary.dates,
        daily_complete_only=summary.complete_only,
    )


def _card(values: list[WeatherFact], day: date) -> dict[str, Any]:
    metrics = [to_weather_metric(v) for v in values]
    return {
        "asof": _weather_target_at(day),
        "latest_at": max(v.known_at or v.collected_at for v in values),
        "is_stale": any(v.source_stale for v in values),
        "source_styles": sorted({m.forecast_style for m in metrics}),
        "metrics": [m.model_dump() for m in metrics],
    }


async def build_trip_weather_via_kor_travel_weather(
    db: AsyncSession,
    *,
    pois: Sequence[TripDayPoi],
    day_effective_date: Mapping[int, date | None],
    weather_client: KorTravelWeatherDetailClient | None,
    budget_seconds: float,
    summaries: bool = True,
    now: datetime | None = None,
) -> tuple[DayMaps, DayMaps]:
    states: DayMaps = {i: {} for i in day_effective_date}
    cards: DayMaps = {i: {} for i in day_effective_date}
    targets: dict[tuple[int, str], tuple[Coord, date]] = {}
    today = (now or datetime.now(UTC)).astimezone(_SEOUL).date()
    for poi in pois:
        i = poi.day_index
        day = day_effective_date.get(i)
        if day is None:
            continue
        key = poi_weather_key(poi)
        coord = poi_coord(poi)
        if key in states[i] and targets.get((i, key)) != (coord, day):
            key = f"poi:{poi.attachment_id}"
        states[i][key] = {"state": "unavailable"}
        if coord is None or weather_client is None:
            continue
        lat, lon = coord
        if (
            not (LAT_RANGE[0] <= lat <= LAT_RANGE[1] and LON_RANGE[0] <= lon <= LON_RANGE[1])
            or (today - day).days >= MAX_DAILY_DAYS
        ):
            states[i][key] = {"state": "no_data"}
            continue
        targets[i, key] = (coord, day)
    if not weather_client and summaries:
        for _ in {
            k
            for i, row in states.items()
            if (d := day_effective_date.get(i)) and 0 <= (today - d).days < MAX_DAILY_DAYS
            for k in row
        }:
            SUMMARY_OUTCOMES.labels(outcome="no_client").inc()
    if not targets or weather_client is None:
        return states, cards
    await release_read_connection(db)
    window = _window([day for _, day in targets.values()], today, summaries=summaries)
    resolved: dict[Coord, ResolvedSources | None] = {}
    bundles: dict[str, DetailWeatherBundle] = {}
    timed_out = False
    try:
        async with asyncio.timeout(budget_seconds):
            resolved = await resolve_coordinates(weather_client, (c for c, _ in targets.values()))
            ids = sorted(
                {loc for pick in resolved.values() if pick for loc in pick.source_location_ids}
            )
            if window.sections:
                await _read(weather_client, ids, window, bundles)
    except TimeoutError:
        # 마감 전에 받은 청크는 살린다. 확인하지 못한 좌표는 unavailable로 둔다.
        timed_out = True
    for _key, coord in {(k, c) for (_, k), (c, d) in targets.items() if d in window.daily_dates}:
        selection = resolved.get(coord)
        outcome = "unknown"
        if coord not in resolved:
            outcome = "budget_exceeded" if timed_out else "unknown"
        elif selection is None:
            outcome = "none"
        else:
            source = selection.picks["daily_summaries"]
            bundle = bundles.get(source.location_id or "")
            if source.status == "no_data":
                outcome = "none"
            elif (
                bundle
                and bundle.daily_summaries
                and bundle.daily_summaries.status in ("ok", "no_data")
            ):
                outcome = "resolved"
            elif timed_out:
                outcome = "budget_exceeded"
        SUMMARY_OUTCOMES.labels(outcome=outcome).inc()
    keys: dict[tuple[str, ...], str] = {}
    for (i, key), (coord, day) in targets.items():
        if coord not in resolved:
            continue
        pick = resolved[coord]
        if pick is None:
            states[i][key] = {"state": "no_data"}
            continue
        locations = pick.source_location_ids
        selected = [bundles[loc] for loc in locations if loc in bundles]
        if len(selected) != len(locations):
            weather_client.forget_resolve(lat=coord[0], lon=coord[1])
        daily = pick.picks["daily_summaries"].location_id
        values: list[WeatherFact] = []
        for b in selected:
            values.extend(
                bundle_values(
                    b,
                    daily_dates=window.daily_dates if b.location.location_id == daily else (),
                    daily_complete_only=window.daily_complete_only,
                )
            )
            values.extend(alert_values(b))
        facts = dedupe_by_provider_priority([v for v in values if _value_seoul_date(v) == day])
        if facts:
            # 같은 대표 지점이라도 보조 지점·요약 선택이 다르면 다른 카드다.
            identity = (*locations, daily or "")
            # 첫 묶음은 종전 대표 지점 키를 유지한다. 원천 구성이 다를 때만 별도 키를 쓴다.
            if identity not in keys:
                candidate = locations[0]
                while candidate in keys.values():
                    candidate += "-alt"
                keys[identity] = candidate
            card_key = keys[identity]
            cards[i][card_key] = _card(facts, day)
            states[i][key] = {"state": "found", "card_key": card_key}
            continue
        required = _window([day], today, summaries=summaries)
        if len(selected) != len(locations) or _unknown_parts(
            required, pick, bundles=bundles, missing=set(), failed_chunk_ids=set()
        ):
            continue
        states[i][key] = {"state": "no_data"}
        until = forecast_horizon(selected)
        if until and day > until:
            states[i][key]["forecast_until"] = until
    return states, cards
