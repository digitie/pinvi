"""trip view의 세 구간 요약 — kor-travel-weather service 표면 직접 (weather `docs/design/weather-detail-state-cache.md` §9 1단계).

trip view(Map 경로, `trip_weather_batch.build_trip_weather_via_kor_travel_map`)의 **지난 일자와 오늘의 끝난 구간**은 세 구간
요약(KST 아침 [05,11)·점심 [11,17)·저녁 [17,23))으로 채운다. 그 요약은 Map(`weather.daily_summaries` 데이터셋)이 아니라
kor-travel-weather에서 직접 읽는다 — 요약은 weather가 계산·저장한 값이고(PinVi ADR-086), Map 데이터셋은 그것을 옮겨 담은 사본일 뿐이라
단일 원천을 둔다. Map에는 요약을 묻지 않는다(fallback 없음 — `kor_travel_map_weather.WeatherSection`에 요약이 없다).
관측·예보(`current`·`forecasts`)는 그대로 Map에서 읽는다.

흐름은 상세(`weather_detail.py`)와 같다:

1. 좌표마다 ``GET /v1/service/weather/resolve``(20 → 50 → 100 km, client의 10분 캐시) → **`daily_summaries` 선택**(요약이 실제로 있는
   가장 가까운 위치) 하나. 요약 위치는 그것뿐이다 — 원천 위치 집합 전체를 묻지 않는다. 고른 위치는 Map 해석 캐시 행
   (`weather_location_links.measurement_point["daily_summary"]`, 7일)에 남겨 차가운 worker가 좌표마다 resolve를 다시 하지 않게 한다
   (`load_persisted_picks`·`persist_picks`). resolve의 다른 부분이 "모른다"여도 요약 선택이 `ok`면 남긴다(client 캐시는 그런 해석을
   캐시하지 않는다).
2. 고른 위치(중복 제거)를 ``POST /v1/service/weather/locations/batch``(50곳씩, ``sections=["daily_summaries"]``,
   ``daily_days`` = 가장 이른 지난 일자부터 오늘 + 하루 여유)로 읽는다.
3. 행은 `weather_map_state.bundle_values`가 편다(지난 일자 전부, 오늘은 끝난 구간 `partial=false`만).

**"모른다"는 "없다"가 아니다**(상세와 같은 규칙). 다음이면 그 feature의 요약을 **모른다**(`unknown_features`) — 호출자는 그
날 다른 값이 없으면 `unavailable`이다:

- weather 상세 client가 없다(token 미설정 — 요약을 읽을 곳이 없다. Map으로 되돌아가지 않는다).
- resolve 실패(``KorTravelWeatherDetailUnavailable`` — 회로·bulkhead·timeout·인증·표면 꺼짐·계약 위반).
- resolve의 `daily_summaries` 선택이 `not_loaded`·`unavailable`.
- 고른 위치의 청크 호출 실패, 묶음이 없음, 그 묶음의 요약 부분이 `not_loaded`·`unavailable`.
- **선택이 틀림**: 배치가 고른 위치를 `missing`으로 답하거나(세대 어긋남) 그 위치의 요약 부분이 `ok`가 아님(`no_data` 포함 —
  다시 만든 세대에서 같은 id가 남았지만 요약이 없어졌다). 그 위치로는 "없음"을 말할 수 없다(근처 다른 위치에 있을 수 있다) —
  그 좌표의 resolve 캐시와 남긴 선택을 지워 다음 view가 다시 고른다.
- 전체 상한(``SUMMARY_TASK_CAP_SECONDS``)을 넘김.

어느 반경에도 위치가 없거나(resolve 404·국내 좌표 범위 밖) 선택이 `no_data`면 확인된 "없음"이다(행 없음, 모른다 아님).
"""

from __future__ import annotations

import asyncio
import logging
import weakref
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from typing import Any, Final

from prometheus_client import Counter
from sqlalchemy import Text, cast, func, literal, select, update
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kor_travel_weather_detail import (
    MAX_BATCH_IDS,
    MAX_DAILY_DAYS,
    UNKNOWN_STATUSES,
    KorTravelWeatherDetailClient,
    KorTravelWeatherDetailUnavailable,
)
from app.models.weather_location_link import WeatherLocationLink
from app.services.weather_detail import DetailWeatherBundle, parse_detail_batch, resolve_sources
from app.services.weather_location_resolver import (
    _RESOLVE_RADII_KM,
    MAP_RESOLVED_VIA,
    written_by_map,
)
from app.services.weather_map_state import bundle_values, chunked
from app.services.weather_metrics import WeatherFact

logger = logging.getLogger(__name__)

#: trip view 요약의 feature별 결과. `persisted`(남긴 선택 사용)·`resolved`(weather resolve)·`unknown`(모른다)·
#: `budget_exceeded`(view 예산 안에 오지 않음)·`no_client`(weather 상세 client 없음)·`none`(확인된 없음).
SUMMARY_OUTCOMES = Counter(
    "pinvi_trip_weather_summary_features_total",
    "Trip view daily-summary outcomes per feature (kor-travel-weather direct).",
    ("outcome",),
)

#: 요약 조회 전체 상한(초). trip view는 자기 예산(기본 1.5초)만큼만 기다리고, 늦은 조회는 이 상한까지 뒤에서 끝나 resolve
#: 캐시와 남긴 선택을 채운다(다음 view가 쓴다). 상세 요청 예산(`weather_detail.DETAIL_REQUEST_BUDGET_SECONDS`)과 같다.
SUMMARY_TASK_CAP_SECONDS: Final = 25.0
#: trip 요약이 weather 상세 client(worker당 동시 4)에서 쓰는 자리 — **worker 전체**(모든 view·task 합)에서 2. 나머지 2는
#: 사용자가 연 상세(`weather_detail.py`)의 몫이다 — 요약이 자리를 다 잡아 상세가 `BULKHEAD_FULL`이 되지 않게.
SUMMARY_SLOTS: Final = 2
#: 남긴 요약 선택의 수명 — Map 해석 캐시(`weather_map_resolver.CACHE_TTL`)와 같다.
PICK_TTL: Final = timedelta(days=7)
_PICK_KEY: Final = "daily_summary"
_PART: Final = "daily_summaries"

#: client(= lifespan = worker 프로세스)마다 하나인 요약 자리. 이벤트 루프에 묶이므로 client와 수명을 같이 한다.
_SLOTS: weakref.WeakKeyDictionary[KorTravelWeatherDetailClient, asyncio.Semaphore] = (
    weakref.WeakKeyDictionary()
)


def _slots(client: KorTravelWeatherDetailClient) -> asyncio.Semaphore:
    slots = _SLOTS.get(client)
    if slots is None:
        slots = asyncio.Semaphore(SUMMARY_SLOTS)
        _SLOTS[client] = slots
    return slots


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


@dataclass(slots=True)
class TripSummaries:
    """feature별 요약 위치와 위치별 행. 모르는 feature는 ``unknown_features``다(행이 없어도 "없음"이 아니다).

    ``new_picks``: 이번에 weather resolve로 고른 선택(남길 것). ``stale_features``: 남긴 선택이 틀렸다(feature → 그 틀린 위치,
    `missing`이거나 요약 부분이 `ok`가 아님) — 그 위치를 가리키는 선택만 지운다(그 사이 더 새 선택이 써졌으면 남긴다).
    """

    location_by_feature: dict[str, str] = field(default_factory=dict)
    values_by_location: dict[str, list[WeatherFact]] = field(default_factory=dict)
    unknown_features: set[str] = field(default_factory=set)
    new_picks: dict[str, str] = field(default_factory=dict)
    stale_features: dict[str, str] = field(default_factory=dict)

    @classmethod
    def all_unknown(cls, feature_ids: Sequence[str]) -> TripSummaries:
        return cls(unknown_features=set(feature_ids))


async def _pick_locations(
    client: KorTravelWeatherDetailClient,
    coords: Mapping[str, tuple[float, float]],
    slots: asyncio.Semaphore,
) -> tuple[dict[str, str], set[str]]:
    """좌표마다 resolve의 `daily_summaries` 선택 — (feature → 요약 위치, 모르는 feature). 같은 좌표는 한 번만 묻는다."""
    features_by_coord: dict[tuple[float, float], list[str]] = {}
    for feature_id, coord in coords.items():
        features_by_coord.setdefault(coord, []).append(feature_id)

    async def pick(coord: tuple[float, float]) -> str | KorTravelWeatherDetailUnavailable | None:
        lat, lon = coord
        async with slots:
            try:
                resolved = await resolve_sources(
                    client, lat=lat, lon=lon, radii_km=_RESOLVE_RADII_KM
                )
            except KorTravelWeatherDetailUnavailable as exc:
                return exc
        if resolved is None:
            return None  # 어느 반경에도 위치가 없다 — 확인된 없음.
        choice = resolved.picks.get(_PART)
        if choice is None or choice.status in UNKNOWN_STATUSES:
            return KorTravelWeatherDetailUnavailable(
                f"weather resolve의 요약 선택을 모른다({choice.status if choice else 'absent'})",
                code="DETAIL_PARTIAL",
            )
        if choice.status != "ok" or choice.location_id is None:
            return None  # `no_data` — 어느 위치에도 요약이 없다.
        return choice.location_id

    coord_list = list(features_by_coord)
    picks = await asyncio.gather(*(pick(coord) for coord in coord_list))
    location_by_feature: dict[str, str] = {}
    unknown: set[str] = set()
    errors: list[KorTravelWeatherDetailUnavailable] = []
    for coord, result in zip(coord_list, picks, strict=True):
        feature_ids = features_by_coord[coord]
        if isinstance(result, KorTravelWeatherDetailUnavailable):
            unknown.update(feature_ids)
            errors.append(result)
        elif result is not None:
            location_by_feature.update(dict.fromkeys(feature_ids, result))
    if errors:
        first = errors[0]
        # 회로가 열렸으면 그 사실은 client가 한 번 남겼다 — 좌표마다 다시 경고하지 않는다.
        (logger.debug if first.code == "CIRCUIT_OPEN" else logger.warning)(
            "trip_weather_summaries.resolve_failed: %s — 그 feature의 요약은 모른다",
            first,
            extra={"failed": len(errors), "total": len(coord_list), "code": first.code},
        )
    return location_by_feature, unknown


async def _read_bundles(
    client: KorTravelWeatherDetailClient,
    location_ids: Sequence[str],
    window: SummaryWindow,
    slots: asyncio.Semaphore,
) -> tuple[dict[str, DetailWeatherBundle], set[str], set[str]]:
    """요약 위치들의 묶음(50곳씩) — (위치 → 묶음, 읽지 못한 위치, 선택이 틀린 위치). 청크 실패는 그 청크만 실패다.

    **선택이 틀린 위치**: resolve는 "요약이 있는 가장 가까운 위치"로 골랐는데 지금 세대의 배치가 그 위치를 `missing`으로 답하거나
    요약 부분이 `ok`가 아니다(`no_data` 포함 — weather가 다시 만든 세대에서 같은 id가 남았지만 요약이 없어졌다). 그 위치로는
    확인된 "없음"을 말할 수 없다 — 근처의 다른 위치에 요약이 있을 수 있다. 읽지 못한 위치에도 든다(호출자는 "모른다"로 둔다).
    """
    bundles: dict[str, DetailWeatherBundle] = {}
    failed: set[str] = set()
    missing: set[str] = set()

    async def one(chunk: list[str]) -> None:
        async with slots:
            try:
                batch = parse_detail_batch(
                    await client.batch(chunk, sections=(_PART,), daily_days=window.daily_days)
                )
            except KorTravelWeatherDetailUnavailable as exc:
                (logger.debug if exc.code == "CIRCUIT_OPEN" else logger.warning)(
                    "trip_weather_summaries.batch_failed: %s",
                    exc,
                    extra={"location_count": len(chunk), "code": exc.code},
                )
                failed.update(chunk)
                return
        for bundle in batch.items:
            bundles[bundle.location.location_id] = bundle
        missing.update(item.location_id for item in batch.missing if item.location_id is not None)

    await asyncio.gather(*(one(chunk) for chunk in chunked(location_ids, MAX_BATCH_IDS)))
    # 묶음이 없는 위치(`missing` 포함 — resolve는 요약이 있다고 했는데 지금 세대에 없다)와 요약 부분을 모르는 위치는
    # 읽지 못한 것이다.
    wrong_pick = missing & set(location_ids)
    for location_id in location_ids:
        bundle = bundles.get(location_id)
        section = bundle.daily_summaries if bundle is not None else None
        if section is None or section.status in UNKNOWN_STATUSES:
            failed.add(location_id)
        elif section.status != "ok":
            wrong_pick.add(location_id)
            failed.add(location_id)
    return bundles, failed, wrong_pick


async def _fetch(
    client: KorTravelWeatherDetailClient,
    coords: Mapping[str, tuple[float, float]],
    window: SummaryWindow,
    known: Mapping[str, str],
) -> TripSummaries:
    slots = _slots(client)
    to_resolve = {fid: coord for fid, coord in coords.items() if fid not in known}
    resolved_picks, unknown = await _pick_locations(client, to_resolve, slots)
    location_by_feature = {**{fid: known[fid] for fid in coords if fid in known}, **resolved_picks}
    location_ids = list(dict.fromkeys(location_by_feature.values()))
    if not location_ids:
        return TripSummaries(unknown_features=unknown, new_picks=resolved_picks)
    bundles, failed, wrong_pick = await _read_bundles(client, location_ids, window, slots)
    values_by_location: dict[str, list[WeatherFact]] = {}
    for location_id in location_ids:
        bundle = bundles.get(location_id)
        if location_id in failed or bundle is None:
            continue
        values_by_location[location_id] = list(
            bundle_values(
                bundle, daily_dates=window.dates, daily_complete_only=window.complete_only
            )
        )
    unknown.update(fid for fid, loc in location_by_feature.items() if loc in failed)
    # 선택이 틀렸다(`missing`·요약 부분이 `ok` 아님) — 이번 view는 "모른다"이고, 그 좌표의 resolve 캐시와 남긴 선택을 지워
    # 다음 view가 다시 고르게 한다(남긴 선택이 7일 동안 확인된 "없음"을 말하지 않게).
    stale = {fid for fid, loc in location_by_feature.items() if loc in wrong_pick}
    for fid in stale:
        lat, lon = coords[fid]
        client.forget_resolve(lat=lat, lon=lon)
    return TripSummaries(
        location_by_feature={
            fid: loc for fid, loc in location_by_feature.items() if loc not in failed
        },
        values_by_location=values_by_location,
        unknown_features=unknown,
        new_picks={fid: loc for fid, loc in resolved_picks.items() if fid not in stale},
        stale_features={fid: known[fid] for fid in stale if fid in known},
    )


async def fetch_trip_summaries(
    client: KorTravelWeatherDetailClient | None,
    coords: Mapping[str, tuple[float, float]],
    window: SummaryWindow,
    *,
    known: Mapping[str, str] | None = None,
) -> TripSummaries:
    """``coords``(feature → (lat, lon))의 요약. 예외를 올리지 않는다 — 실패는 ``unknown_features``다.

    ``known``(feature → 남긴 요약 위치)에 든 feature는 resolve를 건너뛴다.
    """
    if not coords or not window.dates:
        return TripSummaries()
    if client is None:
        # 요약을 읽을 곳이 없다(token 미설정 배포·Telegram 안내) — Map으로 되돌아가지 않는다.
        logger.debug("trip_weather_summaries.no_client — 요약은 모른다")
        return TripSummaries.all_unknown(list(coords))
    try:
        async with asyncio.timeout(SUMMARY_TASK_CAP_SECONDS):
            return await _fetch(client, coords, window, known or {})
    except TimeoutError:
        logger.warning(
            "trip_weather_summaries.cap_exceeded",
            extra={"cap_seconds": SUMMARY_TASK_CAP_SECONDS, "features": len(coords)},
        )
        return TripSummaries.all_unknown(list(coords))


# ── 남긴 선택(Map 해석 캐시 행) ─────────────────────────────────────────────────────────


def _parse_pick(point: Any, *, now: datetime) -> str | None:
    pick = point.get(_PICK_KEY) if isinstance(point, dict) else None
    if not isinstance(pick, dict):
        return None
    location_id, resolved_at = pick.get("location_id"), pick.get("resolved_at")
    if not isinstance(location_id, str) or not location_id or not isinstance(resolved_at, str):
        return None
    try:
        at = datetime.fromisoformat(resolved_at)
    except ValueError:
        return None
    if at.tzinfo is None or now - at > PICK_TTL or at > now + timedelta(minutes=5):
        return None
    return location_id


async def load_persisted_picks(
    db: AsyncSession, coords: Mapping[str, tuple[float, float]], *, now: datetime
) -> dict[str, str]:
    """Map 해석 캐시 행에 남긴 요약 선택(feature → 위치). 좌표가 바뀌었거나 수명이 지났거나 Map 행이 아니면 없다."""
    if not coords:
        return {}
    result = await db.execute(
        select(WeatherLocationLink).where(WeatherLocationLink.feature_id.in_(list(coords)))
    )
    out: dict[str, str] = {}
    for row in result.scalars():
        if not written_by_map(row) or (row.lat, row.lon) != coords.get(row.feature_id):
            continue
        location_id = _parse_pick(row.measurement_point, now=now)
        if location_id is not None:
            out[row.feature_id] = location_id
    return out


async def persist_picks(
    db: AsyncSession,
    summaries: TripSummaries,
    coords: Mapping[str, tuple[float, float]],
    *,
    now: datetime,
) -> None:
    """새 선택을 Map 해석 캐시 행에 남기고 틀린 선택을 지운다. Map 행(좌표 일치)만 고친다 — 행이 없으면(아직 해석 전) 남기지
    않는다(다음 view). 실패는 삼킨다(캐시일 뿐이다)."""
    if not summaries.new_picks and not summaries.stale_features:
        return
    is_map_row = WeatherLocationLink.measurement_point["resolved_via"].astext == MAP_RESOLVED_VIA
    try:
        for feature_id, location_id in summaries.new_picks.items():
            lat, lon = coords[feature_id]
            pick = func.jsonb_build_object(
                cast(literal(_PICK_KEY), Text),
                func.jsonb_build_object(
                    cast(literal("location_id"), Text),
                    cast(literal(location_id), Text),
                    cast(literal("resolved_at"), Text),
                    cast(literal(now.isoformat()), Text),
                    type_=JSONB,
                ),
                type_=JSONB,
            )
            await db.execute(
                update(WeatherLocationLink)
                .where(
                    WeatherLocationLink.feature_id == feature_id,
                    WeatherLocationLink.lat == lat,
                    WeatherLocationLink.lon == lon,
                    is_map_row,
                )
                .values(
                    measurement_point=WeatherLocationLink.measurement_point.op(
                        "||", return_type=JSONB
                    )(pick)
                )
            )
        for feature_id, bad_location_id in summaries.stale_features.items():
            # 그 틀린 위치를 가리키는 선택만 지운다 — 그 사이 다른 view가 더 새 선택을 썼으면 남긴다.
            await db.execute(
                update(WeatherLocationLink)
                .where(
                    WeatherLocationLink.feature_id == feature_id,
                    is_map_row,
                    WeatherLocationLink.measurement_point[_PICK_KEY]["location_id"].astext
                    == bad_location_id,
                )
                .values(
                    measurement_point=WeatherLocationLink.measurement_point.op(
                        "-", return_type=JSONB
                    )(cast(literal(_PICK_KEY), Text))
                )
            )
        await db.commit()
    except SQLAlchemyError as exc:
        await db.rollback()
        logger.warning("trip_weather_summaries.persist_failed: %s — 다음 view가 다시 고른다", exc)
