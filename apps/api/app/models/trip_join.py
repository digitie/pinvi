"""동행 초대와 계정별 참여 이력. 초대 원문과 이메일은 저장하지 않는다."""

import uuid
from datetime import datetime
from typing import Literal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class TripJoinInvite(Base):
    __tablename__ = "trip_join_invites"
    __table_args__ = (
        CheckConstraint("role IN ('viewer', 'editor')", name="role"),
        CheckConstraint(
            "(mode = 'single' AND max_uses = 1) OR (mode = 'group' AND max_uses BETWEEN 2 AND 50 AND email_hash IS NULL)",
            name="mode",
        ),
        CheckConstraint("used_count BETWEEN 0 AND max_uses", name="uses"),
    )

    invite_id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    trip_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("app.trips.trip_id", ondelete="CASCADE"), index=True
    )
    created_by_user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("app.users.user_id", ondelete="CASCADE")
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    email_hash: Mapped[str | None] = mapped_column(String(64))
    role: Mapped[Literal["viewer", "editor"]] = mapped_column(String(16))
    mode: Mapped[Literal["single", "group"]] = mapped_column(String(8))
    max_uses: Mapped[int]
    used_count: Mapped[int] = mapped_column(server_default="0")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    @property
    def email_bound(self) -> bool:
        return self.email_hash is not None


class TripJoinRequest(Base):
    __tablename__ = "trip_join_requests"
    __table_args__ = (
        Index(
            "uq_trip_join_requests_pending",
            "invite_id",
            "user_id",
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
        CheckConstraint(
            "status IN ('pending', 'approved', 'declined', 'cancelled')", name="status"
        ),
    )

    request_id: Mapped[uuid.UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    invite_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("app.trip_join_invites.invite_id", ondelete="CASCADE"), index=True
    )
    user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("app.users.user_id", ondelete="CASCADE"))
    status: Mapped[str] = mapped_column(String(16))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
