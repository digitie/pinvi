"""Authenticated device registration, travel consent and push history."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from fastapi import APIRouter, Cookie, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt, field_validator
from sqlalchemy import select, tuple_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

from app.core.deps import CurrentUserId, DbSession
from app.models.session import UserSession
from app.models.travel_notification import (
    PushDelivery,
    PushInstallation,
)
from app.models.travel_notification import TravelNotificationOccurrence as Occurrence
from app.models.travel_notification import TravelNotificationPreference as Preference
from app.schemas.envelope import Envelope
from app.services.auth_session import hash_session_token, lock_user_sessions, unlink_push
from app.services.push_crypto import encrypt_token, token_fingerprint

router = APIRouter(prefix="/users/me", tags=["travel-notifications"])


class TelegramPreferences(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)
    departure_days: list[StrictInt] = Field(default_factory=list, max_length=3)

    @field_validator("departure_days")
    @classmethod
    def validate_days(cls, days: list[int]) -> list[int]:
        if len(set(days)) != len(days) or not set(days) <= {1, 2, 7}:
            raise ValueError("Expected distinct departure offsets from 7, 2, 1")
        return sorted(days, reverse=True)


class PushPreferences(TelegramPreferences):
    daily: StrictBool = False
    weekly: StrictBool = False
    weather: StrictBool = False
    trip_created: StrictBool = False
    trip_invitation: StrictBool = False
    trip_join: StrictBool = False
    send_time: str = Field(default="08:00", pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")
    weekday: StrictInt = Field(default=0, ge=0, le=6)


class Preferences(BaseModel):
    model_config = ConfigDict(extra="forbid")
    push: PushPreferences = Field(default_factory=PushPreferences)
    telegram: TelegramPreferences = Field(default_factory=TelegramPreferences)


@router.get("/travel-notification-preferences")
async def preferences(current_user_id: CurrentUserId, db: DbSession) -> Envelope[Preferences]:
    rows = await db.scalars(select(Preference).where(Preference.user_id == UUID(current_user_id)))
    return Envelope.of(Preferences.model_validate({row.channel: row for row in rows}))


@router.patch("/travel-notification-preferences")
async def patch_preferences(
    body: Preferences, current_user_id: CurrentUserId, db: DbSession
) -> Envelope[Preferences]:
    uid = UUID(current_user_id)
    for channel, changes in body.model_dump(exclude_unset=True).items():
        if not changes:
            continue
        await db.execute(
            insert(Preference).values(user_id=uid, channel=channel).on_conflict_do_nothing()
        )
        row = await db.get(Preference, (uid, channel), with_for_update=True)
        assert row is not None
        if any(getattr(row, key) != value for key, value in changes.items()):
            now = datetime.now(UTC)
            if "weather" in changes and row.weather != changes["weather"]:
                row.weather_enabled_at = now if changes["weather"] else None
            for key, value in changes.items():
                setattr(row, key, value)
            row.version += 1
            row.updated_at = now
    await db.flush()
    result = await preferences(current_user_id, db)
    await db.commit()
    return result


class Registration(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(min_length=1, max_length=4096, pattern=r"^\S+$", repr=False)
    preview: StrictBool


class Accepted(BaseModel):
    ok: bool = True


@router.put("/push-installations/{installation_id}")
async def register(
    installation_id: UUID,
    body: Registration,
    current_user_id: CurrentUserId,
    db: DbSession,
    pinvi_refresh: str | None = Cookie(default=None),
) -> Envelope[Accepted]:
    uid = UUID(current_user_id)
    await lock_user_sessions(db, user_id=uid)
    now = datetime.now(UTC)
    family = None
    if pinvi_refresh:
        family = await db.scalar(
            select(UserSession.family_id).where(
                UserSession.user_id == uid,
                UserSession.session_token_hash == hash_session_token(pinvi_refresh),
                UserSession.revoked_at.is_(None),
                UserSession.expires_at > now,
            )
        )
        if family is None:
            raise HTTPException(401, "Session expired")
    row = await db.scalar(
        select(PushInstallation)
        .where(PushInstallation.installation_id == installation_id)
        .with_for_update()
    )
    if row and row.revoked_at is None and row.user_id != uid:
        raise HTTPException(409, "Installation already registered")
    try:
        fingerprint = token_fingerprint(body.token)
        ciphertext = encrypt_token(body.token)
    except ValueError:
        raise HTTPException(503, "Push registration unavailable") from None
    if row is None:
        row = PushInstallation(installation_id=installation_id, user_id=uid)
        db.add(row)
    elif row.token_fingerprint != fingerprint:
        row.token_version += 1
        if row.revoked_at is not None:
            row.binding_version += 1
    row.user_id = uid
    row.family_id = family
    row.last_seen_at = now
    row.revoked_at = None
    row.preview = body.preview
    row.token_ciphertext = ciphertext
    row.token_fingerprint = fingerprint
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        raise HTTPException(409, "Installation already registered") from None
    return Envelope.of(Accepted())


@router.delete("/push-installations/{installation_id}")
async def unregister(
    installation_id: UUID, current_user_id: CurrentUserId, db: DbSession
) -> Envelope[Accepted]:
    await unlink_push(db, user_id=UUID(current_user_id), installation_id=installation_id)
    await db.commit()
    return Envelope.of(Accepted())


@router.post("/push-installations/{installation_id}/test")
async def send_test(
    installation_id: UUID, current_user_id: CurrentUserId, db: DbSession
) -> Envelope[Accepted]:
    from app.services.push_outbox import enqueue_test

    installation = await db.scalar(
        select(PushInstallation)
        .where(
            PushInstallation.installation_id == installation_id,
            PushInstallation.user_id == UUID(current_user_id),
            PushInstallation.revoked_at.is_(None),
        )
        .with_for_update()
    )
    if installation is None:
        raise HTTPException(404, "Installation unavailable")
    now = datetime.now(UTC)
    if installation.last_test_at and now - installation.last_test_at < timedelta(minutes=1):
        raise HTTPException(429, "Please wait before testing again")
    installation.last_test_at = now
    await enqueue_test(db, installation=installation)
    await db.commit()
    return Envelope.of(Accepted())


class HistoryItem(BaseModel):
    id: UUID
    kind: str
    status: str
    created_at: datetime


class History(BaseModel):
    items: list[HistoryItem]
    next_cursor: str | None


@router.get("/travel-notifications")
async def history(
    current_user_id: CurrentUserId,
    db: DbSession,
    cursor: UUID | None = None,
    limit: int = Query(default=30, ge=1, le=100),
) -> Envelope[History]:
    uid = UUID(current_user_id)
    query = select(Occurrence.id, Occurrence.kind, Occurrence.created_at).where(
        Occurrence.user_id == uid
    )
    if cursor:
        anchor = (await db.execute(query.where(Occurrence.id == cursor))).one_or_none()
        if anchor is None:
            raise HTTPException(422, "Invalid cursor")
        query = query.where(
            tuple_(Occurrence.created_at, Occurrence.id) < (anchor.created_at, anchor.id)
        )
    rows = (
        await db.execute(
            query.order_by(Occurrence.created_at.desc(), Occurrence.id.desc()).limit(limit + 1)
        )
    ).all()
    statuses: dict[UUID, set[str]] = {row.id: set() for row in rows[:limit]}
    for key, state in await db.execute(
        select(PushDelivery.occurrence_id, PushDelivery.status).where(
            PushDelivery.occurrence_id.in_(statuses.keys())
        )
    ):
        statuses[key].add(state)
    items = []
    for row in rows[:limit]:
        states = statuses[row.id]
        state = (
            next(iter(states))
            if len(states) == 1
            else "pending"
            if "pending" in states
            else "partial"
            if states
            else "skipped"
        )
        items.append(HistoryItem(id=row.id, kind=row.kind, status=state, created_at=row.created_at))
    return Envelope.of(
        History(items=items, next_cursor=str(items[-1].id) if len(rows) > limit else None)
    )
