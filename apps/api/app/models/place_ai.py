"""One queue slot per canonical place, append-only snapshots and KST call reservations."""

from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Index
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class PlaceAI(Base):
    __tablename__ = "place_ai"
    __table_args__ = (Index("ix_place_ai_due", "due", "feature_id"),)
    feature_id: Mapped[str] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(default="")
    address: Mapped[str] = mapped_column(default="")
    revision: Mapped[int] = mapped_column(default=0)
    hidden: Mapped[bool] = mapped_column(default=False)
    data: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    candidate: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    policy: Mapped[dict[str, Any]] = mapped_column(JSONB, default=dict)
    job: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    due: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    error: Mapped[str | None]


class PlaceAIRevision(Base):
    __tablename__ = "place_ai_revisions"
    feature_id: Mapped[str] = mapped_column(primary_key=True)
    revision: Mapped[int] = mapped_column(primary_key=True)
    action: Mapped[str]
    actor: Mapped[str | None]
    reason: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    snapshot: Mapped[dict[str, Any]] = mapped_column(JSONB)


class PlaceAIBudget(Base):
    __tablename__ = "place_ai_budget"
    month: Mapped[str] = mapped_column(primary_key=True)
    calls: Mapped[int]
