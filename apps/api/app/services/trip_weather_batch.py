"""Trip view weather — `kor-travel-weather` location 축 batch, feature batch와 완전 독립
(T-363/P4, ADR-068, 2026-09-17 사용자 방향 전환).

**설계 원칙 — map feature 파이프라인과 완전히 분리한다.** `trip_view_builder.py`의
feature batch(POI 존재·좌표·마커 표시용, `kor_travel_map.get_features`)와 이 모듈은
서로의 중간 결과를 주고받지 않는다. 이 함수는 `resolved_features`/`resolution_states`
(feature batch가 만드는 산출물)를 **받지 않는다** — 오직 POI 자신이 들고 있는
`feature_id`와 `feature_snapshot.coord`(POI 추가 시점에 저장된, Pinvi가 소유하는
좌표)만 입력으로 쓴다. 그 결과:

- weather 조회는 그 요청에서 `kor_travel_map` feature batch가 성공했는지, 그 feature가
  `retired`/`suppressed`/`missing`인지와 **무관**하다 — feature의 관리 상태가 어떻든
  POI가 좌표를 들고 있는 한 그 물리적 지점의 날씨를 그대로 보여준다(날씨는 장소의
  행정 상태를 모른다). 이 경로가 내는 상태는 `found`/`no_data`/`unavailable` 셋뿐이다
  — weather_client 미주입(`trip_view_builder.py`) 시에도 균일하게 `unavailable`이지
  feature 상태를 반영하지 않는다(T-365에서 구 `kor_travel_map` 날짜별 batch 경로와
  그 5-state 투영을 완전히 제거했다).
- feature batch(`get_features`) 호출이 이번 요청에서 실패하거나 아예 스킵돼도 weather
  조회는 영향받지 않는다 — snapshot에 좌표가 있으면 그대로 시도한다.

설계 `docs/integrations/kor-travel-weather.md` §3.4(2026-09-17 개정). 기존
`kor_travel_map` `POST /v1/features/weather/batch`(날짜마다 1회)를 location 축
batch로 바꾼다:

1. trip의 POI 중 `feature_id`가 있고 `feature_snapshot.coord`(lon/lat)가 있는 것만
   대상으로, `resolve_weather_location`(T-361, 캐시 우선)으로 location을 해석한다.
2. 해석된 모든 feature의 `source_location_ids` 합집합 `L`을 계산한다(§3.3 — 대표
   location 하나만 쓰면 기상청 예보가 조용히 누락된다. 이 축은 feature 단위가 아니라
   `L` 전체 단위로 한 번만 계산한다).
3. `GET /markers(L)` 1회(현재값+특보, ≤500개씩 청크) + `GET /forecast(location, from=이
   trip에서 필요한 최소 날짜, to=최대 날짜+1일)` location마다 1회, 병렬 — "날짜마다
   반복"이 아니라 "location마다 1회"다(날짜 fanout 없음).
4. feature마다: **자신의 대표 `location_id`를 card_key로 삼고**, 그 대표 id를 공유하는
   모든 feature의 `source_location_ids` 합집합(번들)에서 나온 값을 합쳐 provider
   우선순위로 dedupe한다 — 같은 location에 걸린 여러 POI가 자연히 카드를 공유한다.
   day마다 별도 `weather_cards`/`weather_by_feature_id` 네임스페이스이므로(Pydantic
   파티션 불변식은 day 단위) 같은 card_key라도 날짜별로 다른 카드 내용(그 날짜로
   슬라이스한 metrics)을 가질 수 있다.
5. 예산 10초(view당, `trip_view_builder`와 공유) 안에 끝내며 타임아웃/전체 실패 시
   미결 전체를 `unavailable`로 되돌린다(부분 실패를 추측하지 않는다). 예산은 location
   해석(코드 주석 2단계)과 값 조회(4단계)가 **함께** 쓴다 — 해석 실패(`KorTravelWeatherError`)는 그
   feature만 `unavailable`이고, 예산이 해석 중에 끝나면 pending 전체가 `unavailable`이다
   (ADR-074 결정 4(b), 500 금지). location fanout은 동시성 상한(`_FORECAST_CONCURRENCY`)을
   둔다.

**부분 실패 처리**: bundle 안의 한 location만 fetch 실패해도 다른 location이 값을
줬다면 그 값으로 `found`를 만든다(추측이 아니라 실제로 가진 데이터). bundle 전체가
실패했거나(모든 location 실패) 성공한 location들의 그 날짜 값이 0행이면서 실패한
location이 하나라도 있으면 `unavailable`(모른다를 `no_data`로 지어내지 않는다).
모든 location이 성공했는데 그 날짜 값이 0행이면 그때만 `no_data`(진짜로 확인된
없음)다.
"""

from __future__ import annotations

import asyncio
import contextvars
import logging
from collections.abc import (
    Awaitable,
    Callable,
    Collection,
    Coroutine,
    Iterable,
    Mapping,
    Sequence,
)
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kor_travel_map import KorTravelMapError
from app.clients.kor_travel_map_weather import KorTravelMapWeatherClient, WeatherSection
from app.clients.kor_travel_weather import (
    KorTravelWeatherClient,
    KorTravelWeatherError,
    WeatherValueOut,
    kor_travel_weather_call_deadline,
)
from app.clients.kor_travel_weather_detail import KorTravelWeatherDetailClient
from app.db import session as db_session
from app.db.session import release_read_connection
from app.models.poi import TripDayPoi
from app.services.trip_weather_summaries import (
    SUMMARY_OUTCOMES,
    SummaryWindow,
    TripSummaries,
    fetch_trip_summaries,
    load_persisted_picks,
    persist_picks,
    summary_window,
)
from app.services.weather_location_resolver import (
    WeatherLocationFound,
    WeatherLocationPending,
    WeatherLocationResolution,
    resolve_weather_location,
)
from app.services.weather_map_resolver import resolve_many_via_map
from app.services.weather_map_state import (
    MapBatchResult,
    MapWeatherBundle,
    bundle_values,
    fetch_alerts,
    fetch_location_bundles,
)
from app.services.weather_metrics import (
    WeatherFact,
    dedupe_by_provider_priority,
    to_weather_metric,
)

logger = logging.getLogger(__name__)

# 분리한 task의 강한 참조 — 이벤트 루프는 task를 약하게만 잡는다.
_DETACHED: set[asyncio.Task[Any]] = set()


def _detached[T](coro: Coroutine[Any, Any, T]) -> asyncio.Task[T]:
    """요청 문맥(request_id·deadline 범위)과 분리된 task로 돌린다. 예외는 여기서 회수한다(경고 방지)."""
    task = asyncio.get_running_loop().create_task(coro, context=contextvars.Context())
    _DETACHED.add(task)

    def done(finished: asyncio.Task[T]) -> None:
        _DETACHED.discard(finished)
        if not finished.cancelled() and finished.exception() is not None:
            logger.warning("trip_weather_batch.detached_failed: %r", finished.exception())

    task.add_done_callback(done)
    return task


_SEOUL = ZoneInfo("Asia/Seoul")

# markers 1회당 최대 location_id 개수(client가 강제하는 서버 상한과 동일, 안전하게 청크).
_MARKERS_CHUNK_SIZE = 500
# location마다 forecast()를 병렬로 부르되 동시 연결 수를 제한한다(설계 §3.4 "동시성 상한").
_FORECAST_CONCURRENCY = 10
# client 호출 deadline은 view deadline보다 이만큼 앞선다(예산의 1/10 이하) — attempt timeout이
# 바깥 취소보다 먼저 나야 회로차단이 그 실패를 센다(`kor_travel_weather_call_deadline`).
_CLIENT_DEADLINE_MARGIN_SECONDS = 0.1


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


def _chunked(items: Sequence[str], size: int) -> list[list[str]]:
    return [list(items[i : i + size]) for i in range(0, len(items), size)]


def _snapshot_coord(poi: TripDayPoi) -> tuple[float, float] | None:
    """POI 자신의 `feature_snapshot.coord` — feature batch 없이도 Pinvi가 이미 갖고 있다."""
    coord = poi.feature_snapshot.get("coord") if isinstance(poi.feature_snapshot, dict) else None
    if not isinstance(coord, dict):
        return None
    lat, lon = coord.get("lat"), coord.get("lon")
    if not isinstance(lat, int | float) or not isinstance(lon, int | float):
        return None
    return float(lat), float(lon)


async def build_trip_weather_via_kor_travel_weather(
    db: AsyncSession,
    *,
    pois: Sequence[TripDayPoi],
    day_effective_date: Mapping[int, date | None],
    weather_client: KorTravelWeatherClient,
    budget_seconds: float,
) -> tuple[dict[int, dict[str, dict[str, Any]]], dict[int, dict[str, dict[str, Any]]]]:
    """`kor-travel-weather` 기반 trip weather 투영 — 기존 셰입(`weather_by_day_index`,
    `weather_cards_by_day_index`)과 동일한 dict를 반환한다.

    feature batch 결과를 전혀 받지 않는다(모듈 docstring 참조) — POI 자신의
    `feature_snapshot.coord`만으로 동작한다.

    view 1회 = client 호출 deadline 범위 1개다 — 회로차단은 이 범위에서 실패를 최대 1회 센다
    (`kor_travel_weather_call_deadline`).
    """
    # 2)~4)는 view 예산 하나를 공유한다(ADR-074 결정 4(b), `kor-travel-weather.md` §8.3 "대응").
    deadline = asyncio.get_running_loop().time() + budget_seconds
    client_deadline = deadline - min(_CLIENT_DEADLINE_MARGIN_SECONDS, budget_seconds / 10)
    with kor_travel_weather_call_deadline(client_deadline):
        return await _build_trip_weather(
            db,
            pois=pois,
            day_effective_date=day_effective_date,
            weather_client=weather_client,
            deadline=deadline,
        )


_DayMaps = dict[int, dict[str, dict[str, Any]]]
_Resolve = Callable[[str, float, float], Awaitable[WeatherLocationResolution]]


@dataclass(slots=True)
class _Pending:
    weather_by_day_index: _DayMaps
    weather_cards_by_day_index: _DayMaps
    feature_days: dict[str, list[tuple[int, date]]] = field(default_factory=dict)
    coord_by_feature_id: dict[str, tuple[float, float]] = field(default_factory=dict)

    def mark(self, feature_ids: Sequence[str], state: str, *, overwrite: bool = True) -> None:
        for feature_id in feature_ids:
            for day_index, _effective_date in self.feature_days[feature_id]:
                day = self.weather_by_day_index[day_index]
                if overwrite:
                    day[feature_id] = {"state": state}
                else:
                    day.setdefault(feature_id, {"state": state})

    def result(self) -> tuple[_DayMaps, _DayMaps]:
        return self.weather_by_day_index, self.weather_cards_by_day_index


def _collect_pending(
    pois: Sequence[TripDayPoi], day_effective_date: Mapping[int, date | None]
) -> _Pending:
    """1) POI마다 좌표 유무만으로 대상 여부를 판정한다 — feature의 관리 상태(retired 등)는 이 모듈이
    알지도, 묻지도 않는다. (day_index, effective_date) 쌍으로 들고 다녀 이후 단계에서 None 재조회를 피한다.
    """
    day_indexes = sorted(day_effective_date)
    pending = _Pending(
        weather_by_day_index={di: {} for di in day_indexes},
        weather_cards_by_day_index={di: {} for di in day_indexes},
    )
    for poi in pois:
        feature_id = poi.feature_id
        effective_date = day_effective_date.get(poi.day_index)
        if feature_id is None or effective_date is None:
            continue
        coord = pending.coord_by_feature_id.get(feature_id) or _snapshot_coord(poi)
        if coord is None:
            pending.weather_by_day_index[poi.day_index][feature_id] = {"state": "unavailable"}
            continue
        pending.coord_by_feature_id[feature_id] = coord
        pending.feature_days.setdefault(feature_id, []).append((poi.day_index, effective_date))
    return pending


async def _resolve_all(
    pending: _Pending,
    resolve: _Resolve,
    *,
    deadline: float,
    errors: tuple[type[Exception], ...],
) -> dict[str, WeatherLocationFound] | None:
    """2) location 해석(캐시 우선) — feature마다 1회, **순차**(한 `AsyncSession`을 쓰므로 동시 실행 금지).

    실패는 두 층으로 투영한다: (i) resolve 호출마다 개별 try — 그 feature만 `unavailable`(`no_data` 아님 —
    관측소 없음을 지어내지 않는다)로 두고 계속 진행해 미스 1건이 적중 N건의 날씨를 빼앗지 않게 한다.
    (ii) 바깥 예산 — 피호출자가 SYN을 버리면 미스 1건이 호출당 connect 상한(≈6.6 s)까지 가므로 (i)만으로는
    예산을 못 지킨다. 예산이 끊기면 pending **전체**를 `unavailable`로 찍고 `None`을 돌려준다.
    """
    caught: tuple[type[Exception], ...] = (*errors, TimeoutError)
    resolutions: dict[str, WeatherLocationResolution] = {}
    unavailable_feature_ids: set[str] = set()
    try:
        async with asyncio.timeout_at(deadline):
            for feature_id in pending.feature_days:
                lat, lon = pending.coord_by_feature_id[feature_id]
                try:
                    resolutions[feature_id] = await resolve(feature_id, lat, lon)
                except caught as exc:
                    logger.warning(
                        "trip_weather_batch.resolve_failed: %s — 이 feature만 unavailable",
                        exc,
                        extra={"feature_id": feature_id},
                    )
                    unavailable_feature_ids.add(feature_id)
    except TimeoutError:
        # 예산이 2단계에서 끝났다 — 4단계 값 조회를 할 시간이 없으므로 이미 해석된 feature도
        # 포함해 pending **전체**를 `unavailable`로 찍는다(found 여부 무관, §8.3 "대응" (ii)).
        logger.error("trip_weather_batch.resolve_budget_exceeded — 미결 feature 전부 unavailable")
        pending.mark(list(pending.feature_days), "unavailable")
        return None

    found: dict[str, WeatherLocationFound] = {}
    for feature_id in pending.feature_days:
        resolution = resolutions.get(feature_id)
        if isinstance(resolution, WeatherLocationFound):
            found[feature_id] = resolution
            continue
        state = (
            "unavailable"
            if feature_id in unavailable_feature_ids
            or isinstance(resolution, WeatherLocationPending)
            else "no_data"
        )
        pending.mark([feature_id], state)
    return found


@dataclass(frozen=True, slots=True)
class _Bundles:
    by_card_key: dict[str, set[str]]
    location_ids: list[str]
    needed_dates: list[date]


def _bundles(pending: _Pending, found: Mapping[str, WeatherLocationFound]) -> _Bundles:
    """3) card_key(대표 location_id)별 bundle(source_location_ids 합집합)과 이 trip이 필요한 날짜."""
    by_card_key: dict[str, set[str]] = {}
    for resolution in found.values():
        by_card_key.setdefault(resolution.location_id, set()).update(resolution.source_location_ids)
    location_ids = sorted({loc for bundle in by_card_key.values() for loc in bundle})
    needed_dates = sorted(
        {
            effective_date
            for feature_id in found
            for _day_index, effective_date in pending.feature_days[feature_id]
        }
    )
    return _Bundles(by_card_key, location_ids, needed_dates)


def _project(
    pending: _Pending,
    found: Mapping[str, WeatherLocationFound],
    bundles: _Bundles,
    values_by_location: Mapping[str, Sequence[WeatherFact]],
    location_failed: Mapping[str, bool],
    forecast_until: date | None = None,
    summary_values_by_card_key: Mapping[str, Sequence[WeatherFact]] | None = None,
    summary_unknown_card_keys: Collection[str] = (),
    summary_dates: Collection[date] = (),
) -> None:
    """5) card_key별로 dedupe된 값을 day마다 그 날짜로 슬라이스해 카드/상태를 만든다.

    `forecast_until`(받은 예보의 마지막 KST 날짜)이 있으면 그 뒤 날짜의 `no_data`에 실어 화면이 "예보는 N일
    앞까지만" 안내를 하게 한다(2026-11-17 소유자 승인 결정 3). 값이 없는 이유가 예보 범위 밖일 때만 싣는다.

    세 구간 요약(Map 경로 — `trip_weather_summaries.py`)은 card_key별 행(`summary_values_by_card_key`)으로 받아 같은
    dedupe에 섞는다. 요약을 모르는 card_key(`summary_unknown_card_keys`)는 요약을 읽는 날짜(`summary_dates`)에 한해 그
    날 값이 없으면 `unavailable`이다 — 앞날은 요약과 무관하다.
    """
    summary_values = summary_values_by_card_key or {}
    deduped_by_card_key: dict[str, list[WeatherFact]] = {
        card_key: dedupe_by_provider_priority(
            [value for location_id in bundle for value in values_by_location.get(location_id, ())]
            + list(summary_values.get(card_key, ()))
        )
        for card_key, bundle in bundles.by_card_key.items()
    }
    any_failed_by_card_key: dict[str, bool] = {
        card_key: any(location_failed.get(location_id, False) for location_id in bundle)
        for card_key, bundle in bundles.by_card_key.items()
    }

    for feature_id, resolution in found.items():
        card_key = resolution.location_id
        deduped = deduped_by_card_key[card_key]
        for day_index, effective_date in pending.feature_days[feature_id]:
            day_values = [value for value in deduped if _value_seoul_date(value) == effective_date]
            if day_values:
                day_cards = pending.weather_cards_by_day_index[day_index]
                if card_key not in day_cards:
                    metrics = [to_weather_metric(value) for value in day_values]
                    latest_known = max(
                        (value.known_at or value.collected_at for value in day_values),
                        default=None,
                    )
                    day_cards[card_key] = {
                        "asof": _weather_target_at(effective_date),
                        "latest_at": latest_known,
                        "is_stale": any(value.source_stale for value in day_values),
                        "source_styles": sorted({metric.forecast_style for metric in metrics}),
                        "metrics": [metric.model_dump() for metric in metrics],
                    }
                pending.weather_by_day_index[day_index][feature_id] = {
                    "state": "found",
                    "card_key": card_key,
                }
            elif any_failed_by_card_key[card_key] or (
                card_key in summary_unknown_card_keys and effective_date in summary_dates
            ):
                pending.weather_by_day_index[day_index][feature_id] = {"state": "unavailable"}
            elif forecast_until is not None and effective_date > forecast_until:
                pending.weather_by_day_index[day_index][feature_id] = {
                    "state": "no_data",
                    "forecast_until": forecast_until,
                }
            else:
                pending.weather_by_day_index[day_index][feature_id] = {"state": "no_data"}


async def _build_trip_weather(
    db: AsyncSession,
    *,
    pois: Sequence[TripDayPoi],
    day_effective_date: Mapping[int, date | None],
    weather_client: KorTravelWeatherClient,
    deadline: float,
) -> tuple[_DayMaps, _DayMaps]:
    pending = _collect_pending(pois, day_effective_date)
    if not pending.feature_days:
        return pending.result()

    async def resolve(feature_id: str, lat: float, lon: float) -> WeatherLocationResolution:
        return await resolve_weather_location(
            db, feature_id=feature_id, lat=lat, lon=lon, client=weather_client
        )

    found = await _resolve_all(pending, resolve, deadline=deadline, errors=(KorTravelWeatherError,))
    if not found:
        return pending.result()
    # 4단계(markers·forecast) 동안 커넥션을 쥐지 않게 해석이 연 읽기 트랜잭션을 닫는다.
    await release_read_connection(db)

    bundles = _bundles(pending, found)
    range_from = _weather_target_at(bundles.needed_dates[0])
    range_to = _weather_target_at(bundles.needed_dates[-1]) + timedelta(days=1)

    # 4) markers 1회(청크) + forecast location마다 1회(병렬, 동시성 상한) — 예산 안에서.
    values_by_location: dict[str, list[WeatherFact]] = {loc: [] for loc in bundles.location_ids}
    location_failed: dict[str, bool] = dict.fromkeys(bundles.location_ids, False)
    try:
        async with asyncio.timeout_at(deadline):
            for chunk in _chunked(bundles.location_ids, _MARKERS_CHUNK_SIZE):
                markers = await weather_client.markers(chunk)
                for marker in markers:
                    values_by_location[marker.location_id].extend(marker.latest)
                    values_by_location[marker.location_id].extend(marker.alerts)

            semaphore = asyncio.Semaphore(_FORECAST_CONCURRENCY)

            async def _fetch_forecast(location_id: str) -> None:
                async with semaphore:
                    try:
                        forecast = await weather_client.forecast(
                            location_id, from_=range_from, to=range_to, limit=1000
                        )
                    except KorTravelWeatherError:
                        # 한 location 실패로 전체를 죽이지 않는다 — 아래 5)에서
                        # "부분 실패" 규칙으로 처리한다(추측하지 않는다).
                        location_failed[location_id] = True
                        return
                    values_by_location[location_id].extend(forecast)

            await asyncio.gather(*(_fetch_forecast(loc) for loc in bundles.location_ids))
    except (KorTravelWeatherError, TimeoutError) as exc:
        logger.error(
            "trip_weather_batch.failed: %s — 전체 미결 weather를 unavailable 처리",
            exc,
        )
        pending.mark(list(found), "unavailable", overwrite=False)
        return pending.result()

    _project(pending, found, bundles, values_by_location, location_failed)
    return pending.result()


async def _resolve_all_via_map(
    pending: _Pending,
    db: AsyncSession,
    map_client: KorTravelMapWeatherClient,
    *,
    deadline: float,
) -> dict[str, WeatherLocationFound] | None:
    """2) Map 경로 해석 — 캐시 한 쿼리, 미스는 상한 있는 동시성(`resolve_many_via_map`), 쓰기는 순차.

    feature별 Map 오류는 그 feature만 `unavailable`, 예산이 끊기면 pending 전체가 `unavailable`이다(직접 경로와 같은 규칙).
    """
    coords = {fid: pending.coord_by_feature_id[fid] for fid in pending.feature_days}
    try:
        async with asyncio.timeout_at(deadline):
            results = await resolve_many_via_map(db, coords, client=map_client)
    except TimeoutError:
        logger.error("trip_weather_batch.resolve_budget_exceeded — 미결 feature 전부 unavailable")
        pending.mark(list(pending.feature_days), "unavailable")
        return None
    found: dict[str, WeatherLocationFound] = {}
    failed = [fid for fid, res in results.items() if isinstance(res, KorTravelMapError)]
    if failed:
        logger.warning(
            "trip_weather_batch.map_resolve_failed — 그 feature만 unavailable",
            extra={"failed": len(failed), "total": len(results)},
        )
    for feature_id in pending.feature_days:
        resolution = results.get(feature_id)
        if isinstance(resolution, WeatherLocationFound):
            found[feature_id] = resolution
        elif isinstance(resolution, KorTravelMapError) or resolution is None:
            pending.mark([feature_id], "unavailable")
        else:
            pending.mark([feature_id], "no_data")
    return found


async def _summaries_and_persist(
    client: KorTravelWeatherDetailClient | None,
    coords: Mapping[str, tuple[float, float]],
    window: SummaryWindow,
    *,
    known: Mapping[str, str],
    now: datetime,
    rows_ready: asyncio.Event,
) -> TripSummaries:
    """요약을 읽고, 새로 고른·틀린 선택을 Map 해석 캐시 행에 반영한다(자기 세션 — 분리 task라 요청 세션을 쓰지 않는다).

    선택은 Map 해석 행에 남기므로 그 행이 써진 뒤(``rows_ready`` — view의 Map 해석이 끝남)에 쓴다. 차가운 view에서는 Map
    해석이 요약과 동시에 돌아 행이 아직 없을 수 있다. view가 먼저 끝나도 이 task는 끝까지 가서 선택을 남긴다 — 차가운
    worker의 다음 view는 resolve 없이 배치만 부른다.
    """
    summaries = await fetch_trip_summaries(client, coords, window, known=known)
    if summaries.new_picks or summaries.stale_features:
        try:
            await asyncio.wait_for(rows_ready.wait(), timeout=_ROWS_READY_WAIT_SECONDS)
        except TimeoutError:
            pass  # 행이 없으면 갱신이 0행일 뿐이다.
        async with db_session.async_session_factory() as session:
            await persist_picks(session, summaries, coords, now=now)
    return summaries


#: 요약 task가 Map 해석 행을 기다리는 상한(초) — 해석이 view 예산 밖으로 늘어져도 task가 매달리지 않게.
_ROWS_READY_WAIT_SECONDS = 30.0


def _count_summary_outcomes(
    coords: Mapping[str, tuple[float, float]],
    summaries: TripSummaries,
    *,
    known: Mapping[str, str],
    client_present: bool,
    timed_out: bool,
) -> None:
    for feature_id in coords:
        if timed_out:
            outcome = "budget_exceeded"
        elif not client_present:
            outcome = "no_client"
        elif feature_id in summaries.unknown_features:
            outcome = "unknown"
        elif feature_id not in summaries.location_by_feature:
            outcome = "none"
        elif feature_id in known:
            outcome = "persisted"
        else:
            outcome = "resolved"
        SUMMARY_OUTCOMES.labels(outcome=outcome).inc()


def _summaries_by_card_key(
    found: Mapping[str, WeatherLocationFound], summaries: TripSummaries
) -> tuple[dict[str, list[WeatherFact]], set[str]]:
    """feature별 요약 위치 → card_key별 요약 행(위치 중복 없이)과 요약을 모르는 card_key."""
    locations_by_card_key: dict[str, set[str]] = {}
    unknown: set[str] = set()
    for feature_id, resolution in found.items():
        card_key = resolution.location_id
        if feature_id in summaries.unknown_features:
            unknown.add(card_key)
        location_id = summaries.location_by_feature.get(feature_id)
        if location_id is not None:
            locations_by_card_key.setdefault(card_key, set()).add(location_id)
    values = {
        card_key: [
            value
            for location_id in sorted(location_ids)
            for value in summaries.values_by_location.get(location_id, ())
        ]
        for card_key, location_ids in locations_by_card_key.items()
    }
    return values, unknown


async def build_trip_weather_via_kor_travel_map(
    db: AsyncSession,
    *,
    pois: Sequence[TripDayPoi],
    day_effective_date: Mapping[int, date | None],
    map_client: KorTravelMapWeatherClient,
    weather_client: KorTravelWeatherClient | None,
    summary_client: KorTravelWeatherDetailClient | None,
    budget_seconds: float,
) -> tuple[_DayMaps, _DayMaps]:
    """Map weather 상태 표면 기반 trip weather 투영(ADR-077, 플래그 on) — 셰입은 직접 경로와 같다.

    1)·3)·5)는 직접 경로와 **같은 함수**다(대상 판정·bundle 합집합·날짜 슬라이스와 부분 실패 규칙). 다른 것은
    2) 해석 — Map `/nearest` + `/locations?near=`(`weather_map_resolver`), 캐시는 한 쿼리로 읽고 미스만 상한 있는
    동시성으로 묻는다(직접 경로처럼 순차가 아니다) — 와 4) 값 조회다: Map `POST /locations/batch`(bundle 위치 전체,
    50곳씩 청크)로 관측(`current`)·예보(`forecasts`, 이 trip 날짜 창 — 창이 이미 지났으면 요청하지 않는다)를 받고,
    특보는 kor-travel-weather `/markers`의 `alerts`로 합친다(weather client가 없으면 특보 없이).

    **세 구간 요약**(지난 일자 전부와 오늘의 끝난 구간 — 직접 경로의 과거 timeline 대신)은 Map이 아니라 kor-travel-weather
    service 표면에서 직접 읽는다(`trip_weather_summaries.py`, weather `docs/design/weather-detail-state-cache.md` §9 1단계).
    좌표만 있으면 되므로 Map 해석과 **동시에** 시작한다. `summary_client`(weather 상세 client)가 없으면 요약을 모른다 —
    Map으로 되돌아가지 않는다(단일 원천). 요약을 모르는 날은 그 날 다른 값이 없으면 `unavailable`이다.

    부분별 강등: 위치의 요청 부분 중 하나가 `not_loaded`·`unavailable`이거나 그 위치의 청크 호출이 실패하면
    그 위치를 "실패"로 센다 — 직접 경로의 location fetch 실패와 같은 규칙(값이 있으면 `found`, 없으면
    `unavailable`, 전부 확인됐는데 없을 때만 `no_data`). 예산(view당)이 끝나면 미결 전체가 `unavailable`이다.
    """
    deadline = asyncio.get_running_loop().time() + budget_seconds
    client_deadline = deadline - min(_CLIENT_DEADLINE_MARGIN_SECONDS, budget_seconds / 10)
    with kor_travel_weather_call_deadline(client_deadline):
        pending = _collect_pending(pois, day_effective_date)
        if not pending.feature_days:
            return pending.result()

        now = datetime.now(UTC)
        today = now.astimezone(_SEOUL).date()
        window = summary_window(
            [d for days in pending.feature_days.values() for _di, d in days], today=today
        )
        summary_coords = {
            feature_id: pending.coord_by_feature_id[feature_id]
            for feature_id, days in pending.feature_days.items()
            if any(d in window.dates for _di, d in days)
        }
        # 요약은 좌표만 있으면 된다 — Map 해석을 기다리지 않고 지금 시작한다. 남긴 선택(Map 해석 캐시 행)은 한 쿼리로
        # 읽어 resolve를 건너뛴다. 자기 task(요청 문맥과 분리)로 끝까지 가서 resolve 캐시와 남긴 선택을 채운다(view가 먼저
        # 끝나도 다음 view가 쓴다). view는 예산만큼만 기다린다.
        known: dict[str, str] = {}
        rows_ready = asyncio.Event()
        summary_task: asyncio.Task[TripSummaries] | None = None
        if summary_coords:
            if summary_client is not None:
                known = await load_persisted_picks(db, summary_coords, now=now)
                await release_read_connection(db)
            summary_task = _detached(
                _summaries_and_persist(
                    summary_client,
                    summary_coords,
                    window,
                    known=known,
                    now=now,
                    rows_ready=rows_ready,
                )
            )

        try:
            found = await _resolve_all_via_map(pending, db, map_client, deadline=deadline)
        finally:
            rows_ready.set()
        if not found:
            return pending.result()

        bundles = _bundles(pending, found)
        # 예보는 오늘부터 받는다 — 여행 날짜가 예보 범위 밖이어도 받은 예보의 마지막 날짜로 범위를 알린다(결정 3).
        # 값은 아래 `_project`가 날짜별로 잘라 쓰므로 창을 넓혀도 카드 내용은 같다. 예보 범위(약 열흘)가 상한이다.
        range_from = _weather_target_at(min(bundles.needed_dates[0], today))
        range_to = _weather_target_at(bundles.needed_dates[-1]) + timedelta(days=1)
        # 오늘 이후 일자가 없으면(지난 여행) 관측·예보·특보는 어느 날짜에도 들지 않는다 — Map·특보를 부르지 않는다.
        live_needed = bundles.needed_dates[-1] >= today
        sections: list[WeatherSection] = ["current"]
        if range_to > now:
            sections.append("forecasts")

        # #621: view 예산(1.5 s)은 Map client의 read timeout(3 s)보다 짧다. view가 Map 값 조회를 직접 취소하면
        # 그 취소는 회로에서 '결과 없음'이라 매달린 Map weather를 view 트래픽이 영영 세지 못한다. 그래서 값 조회는
        # 자기 task(요청 문맥과 분리)로 끝까지 가서 회로에 성공·실패를 남기고, view는 예산만큼만 기다린다.
        # 특보(weather `/markers`)는 캐시 공유 조회라 같은 이유로 이미 분리돼 있다 — 특보만 늦으면 특보 실패와 같은
        # 규칙으로 특보 없이 Map 값으로 응답한다.
        batch = MapBatchResult()
        alerts: dict[str, list[WeatherValueOut]] = {}
        if live_needed:
            batch_task = _detached(
                fetch_location_bundles(
                    map_client,
                    bundles.location_ids,
                    sections=sections,
                    # 지금보다 이른 `from`은 Map이 지금으로 당긴다(지난 예보 시각은 주지 않는다).
                    forecast_from=range_from,
                    forecast_to=range_to,
                )
            )
            alerts_task = _detached(fetch_alerts(weather_client, bundles.location_ids))
            try:
                async with asyncio.timeout_at(deadline):
                    batch = await asyncio.shield(batch_task)
            except TimeoutError:
                logger.error(
                    "trip_weather_batch.map_budget_exceeded — 미결 weather를 unavailable 처리"
                )
                pending.mark(list(found), "unavailable", overwrite=False)
                return pending.result()
            try:
                async with asyncio.timeout_at(deadline):
                    alerts = await asyncio.shield(alerts_task)
            except TimeoutError:
                logger.warning("trip_weather_batch.alerts_budget_exceeded — 특보 없이 진행")
                alerts = {}

        summaries = TripSummaries()
        if summary_task is not None:
            timed_out = False
            try:
                async with asyncio.timeout_at(deadline):
                    summaries = await asyncio.shield(summary_task)
            except TimeoutError:
                # 요약만 늦었다 — 그 날짜들은 모른다(값이 없으면 `unavailable`). 늦은 조회는 뒤에서 끝나 캐시를 채운다.
                logger.warning(
                    "trip_weather_batch.summary_budget_exceeded — 요약은 모른다",
                    extra={"features": len(summary_coords)},
                )
                timed_out = True
                summaries = TripSummaries.all_unknown(list(summary_coords))
            _count_summary_outcomes(
                summary_coords,
                summaries,
                known=known,
                client_present=summary_client is not None,
                timed_out=timed_out,
            )

        values_by_location: dict[str, list[WeatherFact]] = {}
        location_failed: dict[str, bool] = {}
        for location_id in bundles.location_ids:
            bundle = batch.bundles.get(location_id)
            values: list[WeatherFact] = []
            if bundle is not None:
                values += bundle_values(bundle)
            values += alerts.get(location_id, [])
            values_by_location[location_id] = values
            # Map이 묶음도 missing도 주지 않은 위치는 확인되지 않은 것이다(실패로 센다). Map을 부르지 않았으면 해당 없다.
            location_failed[location_id] = live_needed and (
                location_id in batch.failed or (bundle is None and location_id not in batch.missing)
            )
        summary_values, summary_unknown = _summaries_by_card_key(found, summaries)
        _project(
            pending,
            found,
            bundles,
            values_by_location,
            location_failed,
            forecast_until=forecast_horizon(batch.bundles.values())
            if live_needed and "forecasts" in sections
            else None,
            summary_values_by_card_key=summary_values,
            summary_unknown_card_keys=summary_unknown,
            summary_dates=window.dates,
        )
        return pending.result()
