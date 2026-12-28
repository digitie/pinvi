"""Travel consent and per-installation push outbox."""

from datetime import date, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base

_TS = DateTime(timezone=True)


class PushInstallation(Base):
    __tablename__ = "push_installations"
    __table_args__ = (
        Index("ix_push_active_user", "user_id", postgresql_where=text("revoked_at IS NULL")),
        Index(
            "uq_push_active_token",
            "token_fingerprint",
            unique=True,
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    user_id: Mapped[UUID] = mapped_column(ForeignKey("app.users.user_id", ondelete="CASCADE"))
    installation_id: Mapped[UUID] = mapped_column(unique=True)
    family_id: Mapped[UUID | None]
    token_ciphertext: Mapped[str | None]
    token_fingerprint: Mapped[str | None]
    binding_version: Mapped[int] = mapped_column(server_default="1")
    token_version: Mapped[int] = mapped_column(server_default="1")
    preview: Mapped[bool] = mapped_column(server_default=text("false"))
    last_seen_at: Mapped[datetime] = mapped_column(_TS, server_default=text("now()"))
    revoked_at: Mapped[datetime | None] = mapped_column(_TS)
    last_test_at: Mapped[datetime | None] = mapped_column(_TS)


class TravelNotificationPreference(Base):
    __tablename__ = "travel_notification_preferences"
    __table_args__ = (
        CheckConstraint("channel IN ('push','telegram')", name="channel"),
        CheckConstraint("weekday BETWEEN 0 AND 6", name="weekday"),
        CheckConstraint("send_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'", name="send_time"),
    )
    user_id: Mapped[UUID] = mapped_column(
        ForeignKey("app.users.user_id", ondelete="CASCADE"), primary_key=True
    )
    channel: Mapped[str] = mapped_column(String(16), primary_key=True)
    departure_days: Mapped[list[int]] = mapped_column(JSONB, server_default=text("'[]'::jsonb"))
    daily: Mapped[bool] = mapped_column(server_default=text("false"))
    weekly: Mapped[bool] = mapped_column(server_default=text("false"))
    weather: Mapped[bool] = mapped_column(server_default=text("false"))
    trip_created: Mapped[bool] = mapped_column(server_default=text("false"))
    trip_invitation: Mapped[bool] = mapped_column(server_default=text("false"))
    trip_join: Mapped[bool] = mapped_column(server_default=text("false"))
    send_time: Mapped[str] = mapped_column(String(5), server_default="08:00")
    weekday: Mapped[int] = mapped_column(server_default="0")
    version: Mapped[int] = mapped_column(server_default="1")
    weather_enabled_at: Mapped[datetime | None] = mapped_column(_TS)
    updated_at: Mapped[datetime] = mapped_column(_TS, server_default=text("now()"))
    last_planned_at: Mapped[datetime | None] = mapped_column(_TS)


class TravelNotificationOccurrence(Base):
    __tablename__ = "travel_notification_occurrences"
    __table_args__ = (
        UniqueConstraint("user_id", "occurrence_key"),
        Index("ix_travel_occurrence_history", "user_id", "created_at", "id"),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    user_id: Mapped[UUID] = mapped_column(ForeignKey("app.users.user_id", ondelete="CASCADE"))
    occurrence_key: Mapped[str] = mapped_column(String(240))
    kind: Mapped[str] = mapped_column(String(48))
    trip_id: Mapped[UUID | None]
    day_index: Mapped[int | None]
    target_date: Mapped[date | None]
    payload: Mapped[dict[str, Any]] = mapped_column(JSONB, server_default=text("'{}'::jsonb"))
    expires_at: Mapped[datetime] = mapped_column(_TS)
    created_at: Mapped[datetime] = mapped_column(_TS, server_default=text("now()"))


class PushDelivery(Base):
    __tablename__ = "push_deliveries"
    __table_args__ = (
        UniqueConstraint("occurrence_id", "installation_id"),
        Index("ix_push_due", "next_attempt_at", postgresql_where=text("status = 'pending'")),
        Index("ix_push_lease", "lease_until", postgresql_where=text("lease_until IS NOT NULL")),
    )
    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    occurrence_id: Mapped[UUID] = mapped_column(
        ForeignKey("app.travel_notification_occurrences.id", ondelete="CASCADE")
    )
    installation_id: Mapped[UUID] = mapped_column(
        ForeignKey("app.push_installations.id", ondelete="CASCADE"), index=True
    )
    binding_version: Mapped[int]
    consent_version: Mapped[int | None]
    status: Mapped[str] = mapped_column(String(16), server_default="pending")
    attempts: Mapped[int] = mapped_column(server_default="0")
    lease_id: Mapped[UUID | None]
    provider_message_id: Mapped[str | None]
    error_code: Mapped[str | None] = mapped_column(String(64))
    next_attempt_at: Mapped[datetime] = mapped_column(_TS, server_default=text("now()"))
    lease_until: Mapped[datetime | None] = mapped_column(_TS)
    sent_at: Mapped[datetime | None] = mapped_column(_TS)
    created_at: Mapped[datetime] = mapped_column(_TS, server_default=text("now()"))
