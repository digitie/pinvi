"""KST 출발·일간·주간 발생키 planner. Dagster는 좁은 인증 HTTP 경계만 호출한다."""

from __future__ import annotations

import asyncio
import traceback
import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from time import monotonic

from sqlalchemy import func, or_, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import NullPool
from sqlalchemy.sql import Select

from app.clients.kor_travel_weather import KorTravelWeatherClient
from app.clients.kor_travel_weather_detail import KorTravelWeatherDetailClient
from app.core.config import settings
from app.core.logging import get_logger
from app.db import session as db_session
from app.db.session import SESSION_TIMEOUT_SERVER_SETTINGS
from app.models.poi import TripDayPoi
from app.models.telegram_notification import TelegramNotification, TelegramPreferences
from app.models.telegram_target import TelegramTarget
from app.models.travel_notification import TravelNotificationPreference
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.models.user import User
from app.services.sun_times import compute_sun_times, resolve_day_reference
from app.services.telegram_itinerary import KST, effective_date, local_time, summary
from app.services.telegram_messages import departure_title, weather_message
from app.services.telegram_metrics import PLANNING_FAILURES
from app.services.telegram_notifications import (
    TelegramMessageTooLarge,
    departure_preference,
    destination_digest,
    enqueue,
    itinerary,
    linked_targets,
    place_context,
    preferences,
)
from app.services.telegram_weather import plan_weather, prepare_weather

logger = get_logger("telegram_planner")


async def daily_context(
    db: AsyncSession,
    trip: Trip,
    day: TripDay,
    *,
    detail_client: KorTravelWeatherDetailClient | None,
    now: datetime,
) -> str:
    return await place_context(db, trip, day, detail_client)


def _daily_key(trip_id: uuid.UUID, target_date: date, today: date) -> str:
    return f"daily:{trip_id}:{target_date}:{'today' if target_date == today else 'eve'}"


@dataclass(frozen=True)
class Brief:
    trip: Trip
    day: TripDay | None
    key: str
    daily: bool
    lead: int | None = None
    version: str | None = None


Prepared = dict[str, tuple[str, str | None, str]]


async def _briefs(
    db: AsyncSession,
    uid: uuid.UUID,
    pref: TelegramPreferences | None,
    dep: TravelNotificationPreference | None,
    today: date,
    *,
    lock: bool = False,
) -> AsyncIterator[Brief]:
    daily = bool(pref and pref.daily_enabled)
    leads = set(dep.departure_days if dep else ()) & {1, 2, 7}
    if not daily and not leads:
        return
    query = (
        select(Trip)
        .where(Trip.owner_user_id == uid, Trip.deleted_at.is_(None), Trip.status != "archived")
        .order_by(Trip.trip_id)
    )
    if not daily:
        query = query.where(Trip.start_date.in_([today + timedelta(days=n) for n in leads]))
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    for trip in await db.scalars(query):
        start = trip.start_date
        lead = (start - today).days if start else None
        days = list(
            await db.scalars(
                select(TripDay).where(TripDay.trip_id == trip.trip_id).order_by(TripDay.day_index)
            )
        )
        due = {
            target: d
            for d in reversed(days)
            if daily and (target := effective_date(trip, d)) in (today, today + timedelta(days=1))
        }
        if not due and lead not in leads:
            continue
        if not await linked_targets(db, trip):
            continue
        candidates: list[Brief] = []
        aliases: set[str] = set()
        first = next(
            (d for d in days if d.day_index == 1 and effective_date(trip, d) == start), None
        )
        departure_key = f"departure:{trip.trip_id}:{start}:D{lead}"
        # Even after a preference change, either previously queued key covers this eve.
        if first and start and lead == 1:
            aliases = {departure_key, _daily_key(trip.trip_id, start, today)}
        if dep and start and lead in leads:
            visits = set(
                await db.scalars(
                    select(TripDayPoi.day_index).where(
                        TripDayPoi.trip_id == trip.trip_id, TripDayPoi.deleted_at.is_(None)
                    )
                )
            )
            visit = min(
                (
                    d
                    for d in days
                    if d.day_index in visits and (effective_date(trip, d) or date.min) >= start
                ),
                key=lambda d: (effective_date(trip, d) or date.max, d.day_index),
                default=first,
            )
            merged = daily and bool(aliases)
            if merged:
                due.pop(start, None)
            key = _daily_key(trip.trip_id, start, today) if merged else departure_key
            candidates.append(Brief(trip, visit, key, merged, lead, str(dep.version)))
        candidates.extend(
            Brief(trip, d, _daily_key(trip.trip_id, t, today), True) for t, d in due.items()
        )
        existing = set(
            await db.scalars(
                select(TelegramNotification.occurrence_key).where(
                    TelegramNotification.user_id == uid,
                    TelegramNotification.occurrence_key.in_(aliases | {c.key for c in candidates}),
                )
            )
        )
        for item in candidates:
            if item.key not in existing and not (item.key in aliases and aliases & existing):
                yield item


async def _prepare_daily_contexts(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    now: datetime,
    detail_client: KorTravelWeatherDetailClient | None,
) -> Prepared:
    pref = await preferences(db, user_id)
    local = now.astimezone(KST)
    send_time = pref.send_time if pref else "08:00"
    if not _active(await db.get(User, user_id)) or local.strftime("%H:%M") < send_time:
        return {}
    dep = await departure_preference(db, user_id)
    contexts: Prepared = {}
    async for item in _briefs(db, user_id, pref, dep, local.date()):
        digest = await destination_digest(db, item.trip, item.day, departure=item.lead is not None)
        context = "날씨: 일정에 등록된 장소의 날씨를 확인할 수 없어요."
        if item.day:
            try:
                context = await daily_context(
                    db, item.trip, item.day, detail_client=detail_client, now=now
                )
            except TimeoutError, OSError:
                scheduled = local.replace(
                    hour=int(send_time[:2]), minute=int(send_time[3:]), second=0, microsecond=0
                )
                if (
                    item.lead
                    and local < scheduled + timedelta(minutes=15)
                    and local.strftime("%H:%M") < "23:55"
                ):
                    continue
                target = effective_date(item.trip, item.day)
                assert target
                context = weather_message(
                    trip_id=item.trip.trip_id,
                    day_index=item.day.day_index,
                    target=target,
                    forecast="날씨를 불러오지 못했어요.",
                )
        contexts[item.key] = (digest, item.version, context)
    return contexts


async def _sunrise_context(db: AsyncSession, trip: Trip, day: TripDay) -> str:
    # 일정 화면과 같은 값 — 그 일자 장소 centroid·날짜로 astral 계산(`services/sun_times.py`, 요청 18).
    target = effective_date(trip, day)
    pois = list(
        await db.scalars(
            select(TripDayPoi)
            .where(
                TripDayPoi.trip_id == trip.trip_id,
                TripDayPoi.day_index == day.day_index,
                TripDayPoi.deleted_at.is_(None),
            )
            .order_by(TripDayPoi.created_at, TripDayPoi.attachment_id)
        )
    )
    reference = resolve_day_reference(pois)
    sunrise_at = (
        compute_sun_times(
            longitude=reference.longitude, latitude=reference.latitude, on=target
        ).sunrise_at
        if target is not None and reference is not None
        else None
    )
    sunrise = local_time(sunrise_at) if sunrise_at is not None else "정보 없음"
    return f"일출: {sunrise} (KST)"


def schedule_snapshot(
    trips: list[Trip], *, today: date, day: TripDay | None = None
) -> dict[str, object]:
    snapshots: dict[str, dict[str, object]] = {}
    for trip in trips:
        entry: dict[str, object] = {
            "start_date": trip.start_date.isoformat() if trip.start_date else None,
            "end_date": trip.end_date.isoformat() if trip.end_date else None,
        }
        if day is not None:
            target = effective_date(trip, day)
            entry.update(
                day_index=day.day_index, effective_date=target.isoformat() if target else None
            )
        snapshots[str(trip.trip_id)] = entry
    return {"reference_date": today.isoformat(), "trips": snapshots}


async def plan_user(
    db: AsyncSession,
    user_id: uuid.UUID,
    *,
    now: datetime,
    prepared_contexts: Prepared | None = None,
) -> int:
    pref = await preferences(db, user_id, lock=True)
    user = await db.get(User, user_id)
    if not _active(user):
        return 0
    local = now.astimezone(KST)
    today = local.date()
    expires_at = local.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1)
    if local.strftime("%H:%M") < (pref.send_time if pref else "08:00"):
        return 0
    dep = await departure_preference(db, user_id, lock=True)
    count = 0
    async for item in _briefs(db, user_id, pref, dep, today, lock=True):
        trip, day = item.trip, item.day
        digest = await destination_digest(db, trip, day, departure=item.lead is not None)
        context = "날씨: 정보를 확인하지 못했습니다."
        if prepared_contexts is not None:
            prepared = prepared_contexts.get(item.key)
            if not prepared or prepared[:2] != (digest, item.version):
                continue
            context = prepared[2]
        targets = await linked_targets(db, trip)
        if not targets:
            continue
        snapshot = schedule_snapshot([trip], today=today, day=day)
        snapshot["destination_digest"] = digest
        if item.lead:
            assert trip.start_date
            snapshot.update(
                departure_version=item.version,
                departure_days_before=item.lead,
                departure_key=f"departure:{trip.trip_id}:{trip.start_date}:D{item.lead}",
            )
            title = departure_title(summary(trip.title, 200), trip.start_date, item.lead)
        else:
            assert day
            title = "오늘 일정" if effective_date(trip, day) == today else "내일 일정"
        if day:
            if item.daily and item.lead and day.day_index != 1:
                title += "\n" + await itinerary(db, trip, 1)
            title += "\n" + await itinerary(db, trip, day.day_index)
            context += "\n" + await _sunrise_context(db, trip, day)
        await enqueue(
            db,
            user_id=user_id,
            key=item.key,
            category="daily_brief" if item.daily else "departure_brief",
            fingerprint=item.key,
            trip_ids=[trip.trip_id],
            message=title + "\n\n" + context,
            recipients=[(target, link) for target, link in targets],
            consent_generation=pref.generation if item.daily and pref else None,
            schedule_snapshot=snapshot,
            expires_at=expires_at,
        )
        count += 1
    if not pref or not pref.weekly_enabled:
        return count
    trips = list(
        (
            await db.scalars(
                select(Trip)
                .where(Trip.owner_user_id == user_id, Trip.deleted_at.is_(None))
                .order_by(Trip.trip_id)
                .with_for_update()
            )
        ).all()
    )
    if (
        pref.weekly_enabled
        and local.weekday() == pref.weekly_day
        and pref.weekly_target_id is not None
    ):
        upcoming = [
            trip
            for trip in trips
            if trip.start_date is not None and today <= trip.start_date < today + timedelta(days=7)
        ]
        if upcoming:
            target = await db.scalar(
                select(TelegramTarget).where(
                    TelegramTarget.id == pref.weekly_target_id,
                    TelegramTarget.user_id == user_id,
                    TelegramTarget.deleted_at.is_(None),
                    TelegramTarget.is_enabled.is_(True),
                    TelegramTarget.last_verified_at.is_not(None),
                )
            )
            if target is not None:
                key = f"weekly:{today}"
                existing = await db.scalar(
                    select(TelegramNotification.id).where(
                        TelegramNotification.user_id == user_id,
                        TelegramNotification.occurrence_key == key,
                    )
                )
                if existing is None:
                    message = "🧳 앞으로 7일의 여행\n" + "\n".join(
                        f"• {summary(trip.title, 200)} · {trip.start_date} ~ {trip.end_date or '미정'}"
                        for trip in sorted(
                            upcoming,
                            key=lambda value: (value.start_date or date.max, str(value.trip_id)),
                        )
                    )
                    await enqueue(
                        db,
                        user_id=user_id,
                        key=key,
                        category="weekly_summary",
                        fingerprint=key,
                        trip_ids=[trip.trip_id for trip in upcoming],
                        message=message,
                        recipients=[(target, None)],
                        consent_generation=pref.generation,
                        schedule_snapshot=schedule_snapshot(upcoming, today=today),
                        expires_at=expires_at,
                    )
                    count += 1
    return count


# planner 단일 실행 잠금. Dagster 호출이 timeout으로 끊겨도 API 쪽 실행은 끝까지 돌므로
# 다음 tick이 겹치지 않도록 프로세스 경계를 넘는 session advisory lock으로 막는다.
_PLANNER_LOCK_NAMESPACE = 0x54474C50  # "TGLP"
_PLANNER_LOCK_RESOURCE = 0x504C414E  # "PLAN"


@asynccontextmanager
async def _single_flight() -> AsyncIterator[bool]:
    """잠금을 얻으면 True.

    잠금 연결은 요청 pool 밖의 전용 NullPool 연결이다 — 매 tick 최대 예산 동안 pool 연결 하나를
    묶어 두지 않는다. 끝에는 연결을 닫아 어떤 경로로 끝나도 잠금이 남지 않게 한다. 연결이 tick 도중
    끊기면 잠금도 풀려 다음 tick이 겹칠 수 있지만, 발생키 unique가 중복 적재를 막는다.
    """
    lock_engine = create_async_engine(
        db_session.engine.url,
        poolclass=NullPool,
        hide_parameters=True,
        connect_args={"server_settings": SESSION_TIMEOUT_SERVER_SETTINGS},
    )
    connection = lock_engine.connect()
    started = False
    try:
        await connection.start()
        started = True
        acquired = await connection.scalar(
            text("SELECT pg_try_advisory_lock(:namespace, :resource)"),
            {"namespace": _PLANNER_LOCK_NAMESPACE, "resource": _PLANNER_LOCK_RESOURCE},
        )
        # transaction을 닫아 idle-in-transaction timeout과 무관하게 session 잠금만 유지한다.
        await connection.commit()
        yield acquired is True
    finally:

        async def discard() -> None:
            # 연결을 폐기하면 backend가 끝나며 session 잠금도 함께 풀린다(unlock 실패 경로 없음).
            try:
                if started:
                    try:
                        await connection.invalidate()
                    finally:
                        await connection.close()
            finally:
                await lock_engine.dispose()

        task = asyncio.create_task(discard())
        try:
            await asyncio.shield(task)
        except asyncio.CancelledError:
            await task
            raise


def _active(user: User | None) -> bool:
    return (
        user is not None and user.is_active and user.deleted_at is None and user.status == "active"
    )


def _subscribers() -> Select[uuid.UUID, TelegramPreferences, TravelNotificationPreference]:
    return (
        select(User.user_id, TelegramPreferences, TravelNotificationPreference)
        .outerjoin(TelegramPreferences, TelegramPreferences.user_id == User.user_id)
        .outerjoin(
            TravelNotificationPreference,
            (TravelNotificationPreference.user_id == User.user_id)
            & (TravelNotificationPreference.channel == "telegram"),
        )
        .where(
            or_(
                TelegramPreferences.weather_enabled.is_(True),
                TelegramPreferences.daily_enabled.is_(True),
                TelegramPreferences.weekly_enabled.is_(True),
                func.jsonb_array_length(TravelNotificationPreference.departure_days) > 0,
            )
        )
        .order_by(TelegramPreferences.last_planned_at.asc().nulls_first(), User.user_id)
    )


async def _weekly_pending(
    db: AsyncSession, user_id: uuid.UUID, pref: TelegramPreferences, *, today: date
) -> bool:
    """`plan_user` 주간 분기가 오늘 회차를 아직 적재하지 않았는가."""
    if pref.weekly_target_id is None:
        return False
    upcoming = await db.scalar(
        select(Trip.trip_id)
        .where(
            Trip.owner_user_id == user_id,
            Trip.deleted_at.is_(None),
            Trip.start_date >= today,
            Trip.start_date < today + timedelta(days=7),
        )
        .limit(1)
    )
    if upcoming is None:
        return False
    target = await db.scalar(
        select(TelegramTarget.id).where(
            TelegramTarget.id == pref.weekly_target_id,
            TelegramTarget.user_id == user_id,
            TelegramTarget.deleted_at.is_(None),
            TelegramTarget.is_enabled.is_(True),
            TelegramTarget.last_verified_at.is_not(None),
        )
    )
    if target is None:
        return False
    existing = await db.scalar(
        select(TelegramNotification.id).where(
            TelegramNotification.user_id == user_id,
            TelegramNotification.occurrence_key == f"weekly:{today}",
        )
    )
    return existing is None


async def pending_work(*, now: datetime | None = None) -> dict[str, int | bool]:
    """Dagster 예약이 이번 분에 planner run을 띄울지 정하는 읽기 전용 점검.

    매분 run을 띄우면 운영 run의 절반이 할 일 없는 planner였다(동의 사용자 0명에도 매분
    launch). 이 점검은 `_plan_users`가 이번 tick에 무언가를 적재할 **가능성이 있는**
    사용자만 센다. 일간·주간은 `plan_user`와 **같은 조건**을 그대로 옮겼고, 특보만 새 발표
    여부를 모르므로 넓게(여행 기간 전체) 잡는다. 여기가 planner보다 좁아지면 알림을 놓친다 —
    `plan_user`·`prepare_weather`의 조건을 바꾸면 이 함수도 같이 바꾸고
    `tests/integration/test_telegram_planner_pending.py`의 planner 대조 시험을 늘린다.

    - 특보: 동의(`weather_enabled_at`)가 있고 오늘(KST)이 기간 안인 여행이 있으면 매분
      대상이다. 새 발표가 있는지는 weather를 불러야 알 수 있으므로 여기서 부르지 않는다.
    - 일간: `send_time`이 지났고, 오늘·내일 일자 중 발생키가 없고 연결 대상이 있는 일자가 있다.
    - 주간: 요일·`send_time`이 맞고 7일 안 출발 여행·검증 대상이 있으며 오늘 발생키가 없다.

    외부 HTTP를 부르지 않고 잠금도 잡지 않는다. 사용자 식별자·본문은 응답하지 않는다.
    """
    current = now or datetime.now(UTC)
    local = current.astimezone(KST)
    today = local.date()
    hhmm = local.strftime("%H:%M")
    weather = daily = weekly = departure = 0
    async with db_session.async_session_factory() as db:
        prefs = (await db.execute(_subscribers())).all()
        for uid, pref, dep in prefs:
            if not _active(await db.get(User, uid)):
                continue
            if hhmm >= (pref.send_time if pref else "08:00"):
                briefs = [item async for item in _briefs(db, uid, pref, dep, today)]
                daily += int(any(item.daily for item in briefs))
                departure += int(any(item.lead for item in briefs))
            if pref is None:
                continue
            if pref.weather_enabled and pref.weather_enabled_at is not None:
                in_trip = await db.scalar(
                    select(Trip.trip_id)
                    .where(
                        Trip.owner_user_id == pref.user_id,
                        Trip.deleted_at.is_(None),
                        Trip.start_date <= today,
                        Trip.end_date >= today,
                    )
                    .limit(1)
                )
                if in_trip is not None:
                    weather += 1
            if hhmm < pref.send_time:
                continue
            if (
                pref.weekly_enabled
                and local.weekday() == pref.weekly_day
                and await _weekly_pending(db, pref.user_id, pref, today=today)
            ):
                weekly += 1
    return {
        "due": bool(weather or daily or weekly or departure),
        "departure": departure,
        "users": len(prefs),
        "weather": weather,
        "daily": daily,
        "weekly": weekly,
    }


async def plan_due(
    *,
    now: datetime | None = None,
    detail_client: KorTravelWeatherDetailClient | None = None,
    weather_client: KorTravelWeatherClient | None = None,
) -> dict[str, int]:
    """한 tick. 이전 실행이 남아 있으면 건너뛰고, 시간 예산을 넘기면 남은 사용자를 다음 tick으로 미룬다."""
    async with _single_flight() as acquired:
        if not acquired:
            return {"users": 0, "enqueued": 0, "failed": 0, "skipped": 1}
        return await _plan_users(
            now=now, detail_client=detail_client, weather_client=weather_client
        )


async def _plan_users(
    *,
    now: datetime | None,
    detail_client: KorTravelWeatherDetailClient | None,
    weather_client: KorTravelWeatherClient | None,
) -> dict[str, int]:
    current = now or datetime.now(UTC)
    started = monotonic()
    budget = settings.pinvi_telegram_planner_budget_seconds
    async with db_session.async_session_factory() as db:
        # 지난 tick에서 처리하지 못한(가장 오래 기다린) 사용자부터 처리한다.
        user_ids = list(await db.scalars(_subscribers()))
    enqueued = failed = processed = 0
    for user_id in user_ids:
        if processed and monotonic() - started >= budget:
            break
        processed += 1
        try:
            # 처리 전에 cursor를 옮긴다. 이 사용자가 실패해도 다음 tick은 뒤 사용자부터 시작한다.
            async with db_session.async_session_factory() as cursor_db:
                await cursor_db.execute(
                    insert(TelegramPreferences)
                    .values(user_id=user_id, last_planned_at=func.clock_timestamp())
                    .on_conflict_do_update(
                        index_elements=["user_id"], set_={"last_planned_at": func.clock_timestamp()}
                    )
                )
                await cursor_db.commit()
            weather_prepared = await prepare_weather(
                user_id,
                now=current + timedelta(seconds=monotonic() - started),
                client=weather_client,
            )
            async with db_session.async_session_factory() as weather_db:
                weather_count, weather_failed = await plan_weather(
                    weather_db,
                    user_id,
                    weather_prepared,
                    now=current + timedelta(seconds=monotonic() - started),
                )
                await weather_db.commit()
            enqueued += weather_count
            failed += weather_failed
            if weather_failed:
                PLANNING_FAILURES.labels(code="WEATHER_ALERT_CHECK_FAILED").inc(weather_failed)
            async with db_session.async_session_factory() as context_db:
                contexts = await _prepare_daily_contexts(
                    context_db,
                    user_id,
                    now=current,
                    detail_client=detail_client,
                )
            async with db_session.async_session_factory() as db:
                enqueued += await plan_user(
                    db,
                    user_id,
                    now=current,
                    prepared_contexts=contexts,
                )
                await db.commit()
        except TelegramMessageTooLarge:
            # 한 사용자의 입력 제한을 다른 사용자에게 전파하지 않는다. 원문·예외·대상ID는 저장하지 않는다.
            failed += 1
            day = current.astimezone(KST).date().isoformat()
            key = f"planning_error:{day}"
            async with db_session.async_session_factory() as db:
                created = await db.scalar(
                    insert(TelegramNotification)
                    .values(
                        user_id=user_id,
                        occurrence_key=key,
                        category="planning_error",
                        request_fingerprint=key,
                        trip_ids=[],
                        chunks=[],
                        error_code=TelegramMessageTooLarge.code,
                        error_message="일정이 너무 길어 예약 알림을 만들지 못했습니다. 장소·메모를 줄이거나 일정을 나누어 주세요.",
                    )
                    .on_conflict_do_nothing(index_elements=["user_id", "occurrence_key"])
                    .returning(TelegramNotification.id)
                )
                await db.commit()
            if created is not None:
                PLANNING_FAILURES.labels(code=TelegramMessageTooLarge.code).inc()
        except Exception as exc:
            # 한 사용자의 예상 밖 오류가 user_id 뒤 순서의 모든 예약을 매분 멈추지 않게 한다.
            # 이 사용자의 미커밋 변경은 세션 종료로 롤백된다. 예외 원문은 사용자 데이터를 담을 수
            # 있으므로 고정 label과 예외 형식 이름만 남긴다.
            failed += 1
            PLANNING_FAILURES.labels(code="PLANNING_UNEXPECTED").inc()
            frames = traceback.extract_tb(exc.__traceback__)[-5:]
            logger.warning(
                "telegram.planning_failed",
                user_id=str(user_id),
                error=type(exc).__name__,
                at=" <- ".join(
                    f"{f.filename.rsplit('/', 1)[-1]}:{f.lineno}" for f in reversed(frames)
                ),
            )
    return {
        "users": len(user_ids),
        "enqueued": enqueued,
        "failed": failed,
        "processed": processed,
        "deferred": len(user_ids) - processed,
    }
