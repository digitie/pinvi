"""Push-only subscribers also run when the Telegram scheduler is disabled."""

import hashlib
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from uuid import UUID

from fastapi import FastAPI
from sqlalchemy import select

from app.clients.weather_alert_events import ScopedAlertEvent
from app.core.logging import get_logger
from app.db.session import async_session_factory
from app.models.travel_notification import PushInstallation
from app.models.travel_notification import TravelNotificationOccurrence as Event
from app.models.travel_notification import TravelNotificationPreference as Preference
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.models.user import User
from app.services import telegram_weather as alerts
from app.services.place_weather_brief import (
    build_place_weather_brief,
    push_label,
    render_push_weather,
)
from app.services.push_outbox import enqueue_push
from app.services.telegram_itinerary import KST, effective_date


@dataclass(frozen=True)
class Brief:
    key: str
    kind: str
    target: date
    day_index: int | None
    title: str


def scheduled(trip: Trip, days: list[TripDay], pref: Preference, today: date) -> list[Brief]:
    if not trip.start_date or trip.deleted_at or trip.status == "archived":
        return []
    delta = (trip.start_date - today).days
    first = next((d for d in days if effective_date(trip, d) == trip.start_date), None)
    result: dict[str, Brief] = {}
    if pref.daily:
        for day in days:
            target = effective_date(trip, day)
            if target not in {today, today + timedelta(days=1)} or target is None:
                continue
            when = "today" if target == today else "eve"
            key = f"daily:{trip.trip_id}:{target}:{when}"
            label = "오늘" if when == "today" else "내일"
            result.setdefault(
                key, Brief(key, "daily", target, day.day_index, f"{label} · {trip.title}")
            )
    if delta in {1, 2, 7} and delta in pref.departure_days:
        key = f"departure:{trip.trip_id}:{trip.start_date}:D{delta}"
        if delta == 1 and first:
            key = f"daily:{trip.trip_id}:{trip.start_date}:eve"
        label = "내일 출발" if delta == 1 else f"출발 {delta}일 전"
        result[key] = Brief(
            key,
            "departure_brief",
            trip.start_date,
            first.day_index if first else None,
            f"{label} · {trip.start_date:%m.%d} 날씨",
        )
    return list(result.values())


async def _plan_briefs(app: FastAPI, uid: UUID, now: datetime) -> None:
    local = now.astimezone(KST)
    today = local.date()
    expiry = datetime.combine(today + timedelta(days=1), time.min, KST)
    async with async_session_factory() as db:
        pref = await db.get(Preference, (uid, "push"))
        if not pref or local.strftime("%H:%M") < pref.send_time:
            return
        trips = list(
            await db.scalars(
                select(Trip)
                .where(
                    Trip.owner_user_id == uid,
                    Trip.deleted_at.is_(None),
                    Trip.status != "archived",
                    Trip.start_date <= today + timedelta(days=7),
                    (Trip.end_date >= today)
                    | (Trip.start_date >= today)
                    | select(TripDay.trip_id)
                    .where(
                        TripDay.trip_id == Trip.trip_id,
                        TripDay.date.in_([today, today + timedelta(days=1)]),
                    )
                    .exists()
                    | Trip.end_date.is_(None),
                )
                .order_by(Trip.start_date)
            )
        )
        done = set(
            await db.scalars(
                select(Event.occurrence_key).where(
                    Event.user_id == uid, Event.created_at >= now - timedelta(days=2)
                )
            )
        )
        version = pref.version
        pending = []
        week = []
        week_versions = {}
        for trip in trips:
            if trip.start_date and today <= trip.start_date < today + timedelta(days=7):
                week_versions[str(trip.trip_id)] = trip.version
                week.append(f"{trip.start_date:%m.%d} {push_label(trip.title, '여행', 60)}")
            if not pref.daily and (
                not trip.start_date or (trip.start_date - today).days not in pref.departure_days
            ):
                continue
            days = list(
                await db.scalars(
                    select(TripDay)
                    .where(TripDay.trip_id == trip.trip_id)
                    .order_by(TripDay.day_index)
                )
            )
            for item in scheduled(trip, days, pref, today):
                if item.key in done:
                    continue
                visit_versions: dict[str, int] = {}
                title, expanded = item.title, None
                body = "여행에서 첫날 방문지를 확인하세요."
                if item.day_index is not None:
                    brief = await build_place_weather_brief(
                        db,
                        trip=trip,
                        day_index=item.day_index,
                        visit_versions=visit_versions,
                        client=getattr(app.state, "kor_travel_weather_detail_client", None),
                    )
                    title, body, expanded = render_push_weather(brief, title, trip_title=trip.title)
                pending.append(
                    (trip.trip_id, trip.version, item, title, body, expanded, visit_versions)
                )
        weekly = (
            pref.weekly
            and pref.weekday == today.weekday()
            and bool(week)
            and f"weekly:{today}" not in done
        )
    if not pending and not weekly:
        return
    async with async_session_factory.begin() as db:
        current = await db.get(Preference, (uid, "push"), with_for_update=True)
        if not current or current.version != version:
            return
        for tid, revision, item, title, body, expanded, expected_visits in pending:
            live = await db.get(Trip, tid)
            if not live or live.deleted_at or live.version != revision or live.owner_user_id != uid:
                continue
            await enqueue_push(
                db,
                user_id=uid,
                key=item.key,
                kind=item.kind,
                title=title,
                weather_expanded=expanded,
                visit_versions=expected_visits,
                body=body,
                trip=live,
                version=version,
                expires=expiry,
                day_index=item.day_index,
                target_date=item.target,
            )
        if weekly:
            await enqueue_push(
                db,
                user_id=uid,
                key=f"weekly:{today}",
                kind="weekly",
                trip_versions=week_versions,
                title=f"이번 주 여행 {len(week)}건",
                body=" · ".join(week),
                version=version,
                expires=expiry,
            )


def _push_alert_message(title: str, event: ScopedAlertEvent) -> str:
    return alerts.alert_message(push_label(title, "여행", 160), event)


async def _plan_alerts(app: FastAPI, uid: UUID, now: datetime) -> None:
    prepared = await alerts.prepare_weather(
        uid, now=now, client=getattr(app.state, "kor_travel_weather_client", None), push=True
    )
    if not prepared:
        return
    async with async_session_factory.begin() as db:
        pref = await db.get(Preference, (uid, "push"), with_for_update=True)
        if not pref or not pref.weather or not pref.weather_enabled_at:
            return
        for item in prepared:
            trip = await db.get(Trip, item.trip_id, with_for_update=True)
            if (
                not trip
                or trip.owner_user_id != uid
                or trip.deleted_at
                or trip.status == "archived"
                or trip.version != item.trip_version
                or not item.bjd_code
                or trip.primary_region_code != item.bjd_code
            ):
                continue
            if not item.data or item.error or alerts.response_error(item.data, now=now):
                continue
            groups: dict[str, list[ScopedAlertEvent]] = {}
            for obs in item.data.events:
                if alerts._matches_region(item.bjd_code, obs.bjd_prefixes):
                    groups.setdefault(obs.announcement_id, []).append(obs)
            for group in groups.values():
                _, event = await alerts._observe(db, trip, group)
                if not event or not event.issued_at or event.action not in alerts.ACTIONS:
                    continue
                if (
                    not pref.weather_enabled_at <= event.issued_at <= now
                    or event.first_seen_at > now
                ):
                    continue
                expiry = min(now + timedelta(minutes=15), event.issued_at + timedelta(minutes=30))
                if expiry <= now:
                    continue
                digest = hashlib.sha256(
                    f"{event.announcement_id}:{event.action}".encode()
                ).hexdigest()
                await enqueue_push(
                    db,
                    user_id=uid,
                    key=f"weather:{trip.trip_id}:{digest}",
                    kind="weather_alert",
                    title=f"⚠️ 기상특보 · {alerts.ACTIONS[event.action]}",
                    body=_push_alert_message(trip.title, event),
                    trip=trip,
                    version=pref.version,
                    expires=expiry,
                )


async def plan_batch(app: FastAPI) -> None:
    now = datetime.now(UTC)
    async with async_session_factory.begin() as db:
        candidates = list(
            await db.scalars(
                select(Preference)
                .join(User, Preference.user_id == User.user_id)
                .where(
                    Preference.channel == "push",
                    User.deleted_at.is_(None),
                    User.status == "active",
                    User.is_active,
                    (Preference.last_planned_at.is_(None))
                    | (Preference.last_planned_at < now - timedelta(minutes=4)),
                    select(PushInstallation.id)
                    .where(
                        PushInstallation.user_id == Preference.user_id,
                        PushInstallation.revoked_at.is_(None),
                    )
                    .exists(),
                )
                .order_by(Preference.last_planned_at.asc().nullsfirst())
                .with_for_update(of=Preference, skip_locked=True)
                .limit(20)
            )
        )
        jobs = [
            (p.user_id, p.weather, p.daily or p.weekly or bool(p.departure_days))
            for p in candidates
        ]
        for p in candidates:
            p.last_planned_at = now
    for uid, weather, briefs in jobs:
        for enabled, plan in ((weather, _plan_alerts), (briefs, _plan_briefs)):
            if enabled:
                try:
                    await plan(app, uid, now)
                except Exception as exc:
                    get_logger("push").warning("push.plan_failed", reason=type(exc).__name__)
