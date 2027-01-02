"""`app.trip` ↔ `feature.feature` join — Trip 응답 빌더.

Trip 상세 응답에 POI별 feature 정보 (좌표 / 마커 / 카테고리) 를 채워주는 빌더.
kor_travel_map `POST /v1/features/batch`(`KorTravelMapClient.get_features`) batch 호출로 N+1 회피.

SPRINT-4 산출물 `apps/api/app/services/trip_view_builder.py`.

데이터 모델 주의:
- `TripDay` PK = composite `(trip_id, day_index)` — 단일 `day_id` 컬럼 없음
- `TripDayPoi` PK = `attachment_id` UUID 컬럼 (legacy 명명). FK `(trip_id, day_index)`
  로 TripDay 에 연결
"""

from __future__ import annotations

import asyncio
import logging
import uuid
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from typing import Any, assert_never

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kor_travel_map import (
    FoundFeatureBatchItem,
    KorTravelMapClient,
    KorTravelMapError,
    MissingFeatureBatchItem,
    RetiredFeatureBatchItem,
    SuppressedFeatureBatchItem,
    UnchangedFeatureBatchItem,
)
from app.clients.kor_travel_weather_detail import KorTravelWeatherDetailClient
from app.core.config import settings
from app.core.markers import resolve_display_marker_color
from app.core.time import KST
from app.db.session import release_read_connection
from app.models.attachment import CuratedPlanAttachment
from app.models.companion import TripCompanion
from app.models.kasi import KasiSpecialDay
from app.models.poi import TripDayPoi
from app.models.share_link import TripShareLink
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.schemas.place_info import SafetySign
from app.services.alert_freshness import alert_names, without_alerts
from app.services.direct_places import DirectPlaces
from app.services.feature_cache import CachedFeature, cache_generation_observer, feature_cache
from app.services.forest_places import NOTHING, same_numbers, trip_card
from app.services.fuel_unobserved import PlaceCandidate, UnobservedFuelStations
from app.services.kasi import extract_feature_coordinates
from app.services.place_safety import PlaceSafety, Visit
from app.services.sun_times import DayReference, resolve_day_reference, sun_rise_set_dict
from app.services.trip_weather_batch import (
    build_trip_weather_via_kor_travel_weather,
)

logger = logging.getLogger(__name__)
# 직접 경로(플래그 off, 운영 미사용)의 view 예산. 그 회로 집계(#703/#717 — deadline이 깎은 timeout은 정상 read의
# 절반 이상을 받았을 때만 실패)가 이 길이에 기대므로 #621의 짧은 view 예산은 Map 경로에만 적용한다.
_WEATHER_BATCH_VIEW_BUDGET_SECONDS = 10.0
#: 날씨를 다 읽은 뒤 산불위험예보를 더 기다리는 시간.
SAFETY_GRACE_SECONDS = 0.5


async def build_trip_view(
    db: AsyncSession,
    *,
    trip: Trip,
    kor_travel_map_client: KorTravelMapClient | None,
    weather_detail_client: KorTravelWeatherDetailClient | None = None,
    include_management: bool = True,
    include_attachment_counts: bool = False,
    unobserved_fuel: UnobservedFuelStations | None = None,
    forest: DirectPlaces | None = None,
    safety: PlaceSafety | None = None,
) -> dict[str, Any]:
    """Trip + 모든 Day + 모든 POI + (feature snapshot 또는 라이브러리 fresh fetch).

    동작:
    1. trip의 day 목록 + 모든 POI 로드 (`trip_id` 단일 인덱스로 batch query)
    2. feature-backed POI의 `feature_id` 수집 후 unique 리스트로
    3. `kor_travel_map_client.get_features(ids, known_row_revisions=...)` 1회 batch 호출
    4. `kor-travel-weather`의 location 축 batch(`trip_weather_batch.py`)로 POI별 weather
       조회 — feature batch(3번)와 완전히 독립이다(ADR-068, T-363/T-365)
    5. POI에 feature 정보 merge — upstream 5-state를 소비자 상태로 exhaustively 투영

    `forest`가 있으면 숲·산 장소를 먼저 forest에서 찾고 나머지만 Map에 묻는다(ADR-088). forest가 답하지
    않으면 모두 Map에 묻고, 그때 Map이 없다고 한 장소는 `unverified`로 둔다.

    transport 실패나 불완전 응답은 feature 부재의 근거가 아니다. 이 경우 저장 snapshot을
    유지하고 `feature_resolution_state=unverified`로 둔다.

    kor_travel_map client가 미주입 (`kor_travel_map_client=None`) 인 경우 — POI의 stored `feature_snapshot`
    만 사용 (fresh fetch 없음). 사용자에게 stale 경고 표시.

    `weather_detail_client`가 미주입(`None`)인 경우 — 같은 원칙으로 weather 조회를 시도하지
    않고 POI마다 균일하게 `unavailable`로 표시한다(feature 상태와 무관, MCP 도구처럼
    live 호출을 안 하는 소비자가 이 경로를 쓴다).

    `unobserved_fuel`이 있으면 90일 넘게 유가 자료에 없는 주유소의 장소에 `operation_unconfirmed`를
    켠다. 날씨를 읽는 동안 배경에서 확인하고 따로 기다리지 않는다. 그때까지 확인하지 못한 장소는
    표시 없이 나가고 다음 조회에 나온다.

    `safety`가 있으면 장소마다 통제 공지와 산불위험예보의 표시(`safety_signs`)를 붙이고, 기상특보 수집이 끊겼을 때
    특보를 빼고 `alert_check`를 준다. 통제는 읽어 둔 목록에서 찾고, 산불은 날씨와 함께 읽으며 날씨가 끝난 뒤
    `SAFETY_GRACE_SECONDS`만 더 기다린다. 늦은 표시는 다음 조회에 나온다.

    `include_attachment_counts`는 첨부를 볼 수 있는 구성원에게만 켠다. 꺼져 있으면 `attachment_count`는
    None이다(공유 링크, MCP).

    Args:
        db: AsyncSession.
        trip: Trip 인스턴스 (eager loaded 권장).
        kor_travel_map_client: 라이브러리 client. None 가능 (placeholder).
        weather_detail_client: `kor-travel-weather` client. None 가능(위 참조).

    Returns:
        dict: {
            "trip": Trip dict,
            "days": [{day_index, date, pois: [...]}, ...],
            "companions": [...],
            "share_links": [...],
            "broken_feature_count": int,
        }
    """
    # Day 로드 — `(trip_id, day_index)` composite PK
    day_query = select(TripDay).where(TripDay.trip_id == trip.trip_id).order_by(TripDay.day_index)
    days_result = await db.execute(day_query)
    days = list(days_result.scalars())

    # ADR-055: effective_date(파생) + out_of_range + 일자 색 override를 일자별로 미리 계산한다.
    # date는 override-only이므로 비면 trip.start_date + (day_index-1)로 파생한다.
    day_effective_date: dict[int, date | None] = {}
    day_out_of_range: dict[int, bool] = {}
    day_color_override: dict[int, str | None] = {}
    for day in days:
        if day.date is not None:
            eff = day.date
        elif trip.start_date is not None:
            eff = trip.start_date + timedelta(days=day.day_index - 1)
        else:
            eff = None
        day_effective_date[day.day_index] = eff
        day_out_of_range[day.day_index] = bool(
            trip.start_date is not None
            and trip.end_date is not None
            and eff is not None
            and (eff < trip.start_date or eff > trip.end_date)
        )
        day_color_override[day.day_index] = day.marker_color

    # 공휴일은 raw date가 아니라 effective_date 기준으로 조회한다(파생 일자도 공휴일 표시).
    holidays_by_date = await _load_holidays_by_date(db, list(day_effective_date.values()))
    day_holidays: dict[int, list[dict[str, Any]]] = {
        di: (holidays_by_date.get(eff, []) if eff is not None else [])
        for di, eff in day_effective_date.items()
    }

    companion_query = (
        select(TripCompanion)
        .where(TripCompanion.trip_id == trip.trip_id)
        .order_by(TripCompanion.invited_at.desc(), TripCompanion.companion_id.asc())
    )
    companion_result = await db.execute(companion_query)
    companions = list(companion_result.scalars())

    # 동반자 PII(invited_email)와 공유 링크 메타는 owner/co_owner(관리 권한)에게만 노출.
    companions_view = [
        _companion_to_dict(c, include_management=include_management) for c in companions
    ]
    share_links_view: list[dict[str, Any]] = []
    if include_management:
        share_link_query = (
            select(TripShareLink)
            .where(TripShareLink.trip_id == trip.trip_id)
            .order_by(TripShareLink.created_at.desc(), TripShareLink.share_id.asc())
        )
        share_link_result = await db.execute(share_link_query)
        share_links_view = [_share_link_to_dict(s) for s in share_link_result.scalars()]

    if not days:
        return {
            "trip": _trip_to_dict(trip),
            "days": [],
            "companions": companions_view,
            "share_links": share_links_view,
            "broken_feature_count": 0,
        }

    # POI 로드 — trip_id 단일 인덱스
    poi_query = (
        select(TripDayPoi)
        .where(TripDayPoi.trip_id == trip.trip_id, TripDayPoi.deleted_at.is_(None))
        .order_by(TripDayPoi.day_index, TripDayPoi.sort_order)
    )
    poi_result = await db.execute(poi_query)
    pois = list(poi_result.scalars())
    from app.services.place_ai import trip_classifications
    from app.services.place_ai_questions import CATEGORIES

    categories = await trip_classifications(db, pois) if settings.place_ai_enabled else {}
    attachment_counts: dict[uuid.UUID, int] = {}
    if include_attachment_counts and pois:
        # 장소마다 따로 세지 않고 한 번에 묶어 센다(부분 색인 `idx_*_trip_poi`가 있으면 그것을 쓴다).
        count_rows = await db.execute(
            select(CuratedPlanAttachment.trip_poi_id, func.count())
            .where(
                CuratedPlanAttachment.trip_poi_id.in_([poi.attachment_id for poi in pois]),
                CuratedPlanAttachment.deleted_at.is_(None),
            )
            .group_by(CuratedPlanAttachment.trip_poi_id)
        )
        attachment_counts = {poi_id: count for poi_id, count in count_rows if poi_id}

    # feature_id batch 수집 (unique). feature 없는 자유 POI는 snapshot만 사용한다.
    feature_ids: list[str] = []
    seen: set[str] = set()
    for poi in pois:
        feature_id = poi.feature_id
        if feature_id is None:
            continue
        if feature_id not in seen:
            seen.add(feature_id)
            feature_ids.append(feature_id)

    # process-local cache의 fresh hit는 그대로 쓰고, 만료 entry는 row_revision을
    # validator로 보내 unchanged payload를 생략한다. cache miss와 stale을 한
    # set-based batch로 합치며 upstream 상태를 추측하지 않는다.
    resolved_features: dict[str, dict[str, Any]] = {}
    resolution_states: dict[str, str] = {}
    in_forest = NOTHING
    if forest is not None and feature_ids:
        await release_read_connection(db)
        in_forest = await forest.lookup(
            feature_ids,
            {
                poi.feature_id: poi.feature_uuid
                for poi in pois
                if poi.feature_id and poi.feature_uuid
            },
        )
        for feature_id, place in in_forest.places.items():
            # 원천에서 사라진 곳도 forest가 마지막 이름과 위치를 준다.
            resolved_features[feature_id] = trip_card(place, feature_id)
            resolution_states[feature_id] = "retired" if place.retired_at else "found"
        feature_ids = [key for key in feature_ids if key not in in_forest.places]
    if kor_travel_map_client is not None and feature_ids:
        use_cache = settings.pinvi_feature_cache_enabled
        if use_cache:
            await cache_generation_observer.observe(
                db,
                consumer_id=settings.pinvi_kor_travel_map_cache_target_consumer_id,
            )
            fresh_cache, stale_cache, missing_ids = feature_cache.get_many(feature_ids)
            for feature_id, cached in fresh_cache.items():
                resolved_features[feature_id] = cached.trip_card
                resolution_states[feature_id] = "found"
        else:
            stale_cache = {}
            missing_ids = feature_ids
        refresh_ids = [
            feature_id
            for feature_id in feature_ids
            if feature_id in stale_cache or feature_id in missing_ids
        ]
        if refresh_ids:
            refresh = feature_cache.begin_refresh(refresh_ids) if use_cache else None
            # 읽기는 끝났다 — Map 호출 동안 풀 커넥션을 쥐지 않는다(읽기 전용 view 경로).
            await release_read_connection(db)
            try:
                feature_batch = await kor_travel_map_client.get_features(
                    refresh_ids,
                    known_row_revisions={
                        feature_id: stale_cache[feature_id].row_revision
                        for feature_id in refresh_ids
                        if feature_id in stale_cache
                    },
                )
                cache_updates: dict[str, CachedFeature] = {}
                invalidated: dict[str, int | None] = {}
                for feature_id in refresh_ids:
                    item = feature_batch[feature_id]
                    if isinstance(item, FoundFeatureBatchItem):
                        snapshot = item.trip_card.as_snapshot()
                        resolved_features[feature_id] = snapshot
                        resolution_states[feature_id] = "found"
                        cache_updates[feature_id] = CachedFeature(
                            trip_card=snapshot,
                            row_revision=item.row_revision,
                        )
                    elif isinstance(item, UnchangedFeatureBatchItem):
                        cached = stale_cache[feature_id]
                        resolved_features[feature_id] = cached.trip_card
                        resolution_states[feature_id] = "found"
                        cache_updates[feature_id] = cached
                    elif isinstance(item, RetiredFeatureBatchItem):
                        resolution_states[feature_id] = "retired"
                        invalidated[feature_id] = item.row_revision
                    elif isinstance(item, SuppressedFeatureBatchItem):
                        resolution_states[feature_id] = "suppressed"
                        invalidated[feature_id] = item.row_revision
                    elif isinstance(item, MissingFeatureBatchItem):
                        resolution_states[feature_id] = "missing"
                        invalidated[feature_id] = (
                            stale_cache[feature_id].row_revision
                            if feature_id in stale_cache
                            else None
                        )
                    else:
                        assert_never(item)
                if use_cache:
                    assert refresh is not None
                    feature_cache.invalidate_many(invalidated, refresh=refresh)
                    feature_cache.put_many(cache_updates, refresh=refresh)
            except KorTravelMapError as exc:
                logger.error("get_features batch 실패: %s — snapshot 링크 상태 미확인", exc)
                for feature_id in refresh_ids:
                    resolution_states[feature_id] = "unverified"
                    stale_feature = stale_cache.get(feature_id)
                    if stale_feature is not None:
                        resolved_features[feature_id] = stale_feature.trip_card
    for feature_id in in_forest.unsure:
        if resolution_states.get(feature_id) in {"missing", "retired"}:
            resolution_states[feature_id] = "unverified"

    fuel_candidates = [
        PlaceCandidate(poi.feature_id, _poi_title(view), _poi_category(view))
        for poi in pois
        for view in (_poi_feature_view(poi, resolved_features),)
    ]
    if unobserved_fuel is not None and kor_travel_map_client is not None:
        unobserved_fuel.ask_later(kor_travel_map_client, fuel_candidates)

    safety_signs, reading_fire = _start_safety(
        safety,
        [
            Visit(
                key=str(poi.attachment_id),
                place=in_forest.places.get(poi.feature_id or ""),
                category=_poi_category(view),
                point=extract_feature_coordinates(view) if isinstance(view, dict) else None,
                day=day_effective_date.get(poi.day_index),
            )
            for poi in pois
            for view in (_poi_feature_view(poi, resolved_features),)
        ],
    )
    try:
        (
            weather_by_day_index,
            weather_cards_by_day_index,
        ) = await build_trip_weather_via_kor_travel_weather(
            db,
            pois=pois,
            day_effective_date=day_effective_date,
            weather_client=weather_detail_client,
            budget_seconds=settings.pinvi_trip_view_weather_budget_seconds,
        )
        if reading_fire is not None and not reading_fire.done():
            await release_read_connection(db)
            await asyncio.wait({reading_fire}, timeout=SAFETY_GRACE_SECONDS)
    finally:
        if reading_fire is not None:
            reading_fire.cancel()
    alert_check = _check_alerts(safety, day_effective_date, weather_cards_by_day_index)

    # 일출·일몰은 좌표·날짜로 바로 계산한다(2026-11-16 소유자 요청 18, `services/sun_times.py`). 일자 기준
    # 좌표는 그 일자 POI들의 centroid, 기준 라벨은 가장 먼저 추가된 장소(`resolve_day_reference`)다.
    computed_at = datetime.now(UTC)
    by_created: list[TripDayPoi] = sorted(pois, key=lambda poi: (poi.created_at, poi.attachment_id))
    day_references: dict[int, DayReference | None] = {
        day.day_index: resolve_day_reference(
            [poi for poi in by_created if poi.day_index == day.day_index]
        )
        for day in days
    }

    unconfirmed_fuel: frozenset[str] = (
        unobserved_fuel.known(fuel_candidates) if unobserved_fuel is not None else frozenset()
    )

    # day_index → POI 리스트
    pois_by_day_index: dict[int, list[dict[str, Any]]] = {}
    broken_count = 0
    for poi in pois:
        feature_id = poi.feature_id
        if feature_id is None:
            resolution_state = "not_linked"
        else:
            resolution_state = resolution_states.get(feature_id, "unverified")
        if resolution_state in {"missing", "retired"}:
            broken_count += 1

        feature_view = _poi_feature_view(poi, resolved_features)
        if corrected := categories.get(poi.attachment_id):
            feature_view = {
                **feature_view,
                "category": corrected,
                "category_label": CATEGORIES[corrected].label.split(">")[-1].strip(),
            }
        title = _poi_title(feature_view)

        pois_by_day_index.setdefault(poi.day_index, []).append(
            {
                "poi_id": str(poi.attachment_id),  # legacy 컬럼명
                "feature_id": poi.feature_id,
                "same_feature_ids": (
                    same_numbers(ours, feature_id)
                    if feature_id and (ours := in_forest.places.get(feature_id))
                    else []
                ),
                "sort_order": poi.sort_order,
                "title": title,
                "feature": feature_view,
                "marker_color": poi.custom_marker_color
                or (feature_view.get("marker_color") if isinstance(feature_view, dict) else None),
                "marker_icon": poi.custom_marker_icon
                or (feature_view.get("marker_icon") if isinstance(feature_view, dict) else None),
                # ADR-055: 지도 핀·목록 뱃지 parity용 서버 계산 색 — custom(POI) > 일자색(override/기본).
                "display_marker_color": resolve_display_marker_color(
                    poi.day_index,
                    day_color_override.get(poi.day_index),
                    poi.custom_marker_color,
                ),
                "feature_resolution_state": resolution_state,
                "operation_unconfirmed": feature_id in unconfirmed_fuel,
                "safety_signs": safety_signs.signs(str(poi.attachment_id)),
                "attachment_count": (
                    attachment_counts.get(poi.attachment_id, 0)
                    if include_attachment_counts
                    else None
                ),
                "user_note": poi.user_note,
                "planned_arrival_at": poi.planned_arrival_at,
                "planned_departure_at": poi.planned_departure_at,
                "budget_amount": poi.budget_amount,
                "actual_amount": poi.actual_amount,
                "currency": poi.currency,
                "user_url": poi.user_url,
                "rise_set": sun_rise_set_dict(
                    locdate=day_effective_date.get(poi.day_index),
                    # 최신 feature 좌표(없으면 저장 snapshot) — 화면 지도 핀과 같은 좌표.
                    coord=(
                        extract_feature_coordinates(feature_view)
                        if isinstance(feature_view, dict)
                        else None
                    )
                    or extract_feature_coordinates(
                        poi.feature_snapshot if isinstance(poi.feature_snapshot, dict) else {}
                    ),
                    now=computed_at,
                ),
                "feature_link_broken_at": poi.feature_link_broken_at,
                "version": poi.version,
                "created_at": poi.created_at,
                "updated_at": poi.updated_at,
            }
        )

    return {
        "trip": _trip_to_dict(trip),
        "days": [
            {
                "day_index": d.day_index,
                "date": d.date,
                "effective_date": day_effective_date[d.day_index],
                "out_of_range": day_out_of_range[d.day_index],
                "marker_color": d.marker_color,
                "title": d.title,
                "note": d.note,
                "version": d.version,
                "holidays": day_holidays[d.day_index],
                "rise_set": sun_rise_set_dict(
                    locdate=day_effective_date[d.day_index],
                    coord=(
                        (ref.longitude, ref.latitude)
                        if (ref := day_references.get(d.day_index)) is not None
                        else None
                    ),
                    now=computed_at,
                ),
                "rise_set_reference": (
                    ref.reference_label if (ref := day_references.get(d.day_index)) else None
                ),
                "weather_cards": weather_cards_by_day_index[d.day_index],
                "weather_by_feature_id": weather_by_day_index[d.day_index],
                "pois": pois_by_day_index.get(d.day_index, []),
            }
            for d in days
        ],
        "companions": companions_view,
        "share_links": share_links_view,
        "broken_feature_count": broken_count,
        "alert_check": alert_check,
    }


@dataclass(frozen=True, slots=True)
class _SafetySigns:
    controls: dict[str, SafetySign]
    #: 뒤에서 읽는 동안 채워진다.
    fire: dict[str, SafetySign]

    def signs(self, key: str) -> list[dict[str, Any]]:
        found = (self.controls.get(key), self.fire.get(key))
        return [sign.model_dump() for sign in found if sign is not None]


def _start_safety(
    safety: PlaceSafety | None, visits: list[Visit]
) -> tuple[_SafetySigns, asyncio.Task[None] | None]:
    """통제 표시는 바로 찾고, 산불위험예보는 뒤에서 읽기 시작한다."""
    if safety is None:
        return _SafetySigns({}, {}), None
    controls = {visit.key: sign for visit in visits if (sign := safety.control_sign(visit))}
    fire: dict[str, SafetySign] = {}

    async def read() -> None:
        try:
            await safety.fire_signs(visits, fire)
        except Exception:
            # 표시가 없을 뿐 일정은 열린다.
            logger.exception("trip_safety.fire_failed")

    return _SafetySigns(controls, fire), asyncio.create_task(read())


def _check_alerts(
    safety: PlaceSafety | None,
    dates: Mapping[int, date | None],
    cards_by_day: dict[int, dict[str, dict[str, Any]]],
) -> dict[str, Any] | None:
    """특보 수집이 끊겼으면 날씨 카드에서 특보를 빼고, 오늘이나 내일의 일정이 있을 때 알린다."""
    since = safety.alerts.broken_since() if safety and safety.alerts else None
    if since is None:
        return None
    names: list[str] = []
    for cards in cards_by_day.values():
        for key, card in cards.items():
            names += alert_names(card["metrics"])
            cards[key] = without_alerts(card)
    today = datetime.now(KST).date()
    if not any(day in (today, today + timedelta(days=1)) for day in dates.values()):
        return None
    return {"last_success_at": since, "last_alerts": list(dict.fromkeys(names))}


def _poi_feature_view(poi: TripDayPoi, resolved: dict[str, dict[str, Any]]) -> dict[str, Any]:
    """최신 feature, 없으면 저장 snapshot."""
    return resolved.get(poi.feature_id or "") or poi.feature_snapshot or {}


def _poi_title(feature_view: dict[str, Any]) -> str | None:
    if not isinstance(feature_view, dict):
        return None
    return feature_view.get("name") or feature_view.get("title")


def _poi_category(feature_view: dict[str, Any]) -> str | None:
    category = feature_view.get("category") if isinstance(feature_view, dict) else None
    return category if isinstance(category, str) else None


def _trip_to_dict(trip: Trip) -> dict[str, Any]:
    return {
        "trip_id": trip.trip_id,
        "owner_user_id": trip.owner_user_id,
        "title": trip.title,
        "description": trip.description,
        "region_hint": trip.region_hint,
        "primary_region_code": trip.primary_region_code,
        "primary_region_source": trip.primary_region_source,
        "start_date": trip.start_date,
        "end_date": trip.end_date,
        "visibility": trip.visibility,
        "status": trip.status,
        "version": trip.version,
        "created_at": trip.created_at,
        "updated_at": trip.updated_at,
    }


async def _load_holidays_by_date(
    db: AsyncSession,
    dates: list[date | None],
) -> dict[date, list[dict[str, Any]]]:
    unique_dates = sorted({value for value in dates if value is not None})
    if not unique_dates:
        return {}

    result = await db.execute(
        select(KasiSpecialDay)
        .where(
            KasiSpecialDay.sol_date.in_(unique_dates),
            KasiSpecialDay.is_holiday.is_(True),
        )
        .order_by(KasiSpecialDay.sol_date.asc(), KasiSpecialDay.name.asc())
    )
    holidays_by_date: dict[date, list[dict[str, Any]]] = {}
    seen: dict[date, set[tuple[str, str]]] = {}
    for row in result.scalars():
        key = (row.dataset, row.name)
        row_seen = seen.setdefault(row.sol_date, set())
        if key in row_seen:
            continue
        row_seen.add(key)
        holidays_by_date.setdefault(row.sol_date, []).append(
            {
                "date": row.sol_date,
                "name": row.name,
                "dataset": row.dataset,
            }
        )
    return holidays_by_date


def _companion_to_dict(companion: TripCompanion, *, include_management: bool) -> dict[str, Any]:
    # 비관리 viewer에게는 invited_email(PII)을 마스킹. 닉네임/역할은 협업 표시용으로 유지.
    return {
        "companion_id": companion.companion_id,
        "trip_id": companion.trip_id,
        "user_id": companion.user_id,
        "invited_email": companion.invited_email if include_management else None,
        "invited_nickname": companion.invited_nickname,
        "role": companion.role,
        "invited_at": companion.invited_at,
        "joined_at": companion.joined_at,
        "created_at": companion.created_at,
        "updated_at": companion.updated_at,
    }


def _share_link_to_dict(share_link: TripShareLink) -> dict[str, Any]:
    return {
        "share_id": share_link.share_id,
        "visibility": share_link.visibility,
        "expires_at": share_link.expires_at,
        "revoked_at": share_link.revoked_at,
        "last_used_at": share_link.last_used_at,
        "created_at": share_link.created_at,
    }
