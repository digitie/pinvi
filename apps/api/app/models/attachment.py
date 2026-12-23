"""`app.curated_plan_attachments` — trip / curated plan 첨부."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.models.mixins import TimestampMixin


class CuratedPlanAttachment(Base, TimestampMixin):
    """trip / trip_poi / curated_plan / curated_poi 중 정확히 하나."""

    __tablename__ = "curated_plan_attachments"
    __table_args__ = (
        ForeignKeyConstraint(
            ["trip_id", "trip_day_index"],
            ["app.trip_days.trip_id", "app.trip_days.day_index"],
            name="fk_curated_plan_attachments_trip_day",
            ondelete="CASCADE",
        ),
        CheckConstraint(
            "num_nonnulls(uploaded_by_user_id, uploaded_by_admin_id) = 1", name="uploader"
        ),
    )

    attachment_id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        primary_key=True,
        server_default=text("gen_random_uuid()"),
    )
    trip_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("app.trips.trip_id", ondelete="CASCADE"),
    )
    trip_day_index: Mapped[int | None] = mapped_column(Integer)
    trip_poi_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("app.trip_day_pois.attachment_id", ondelete="CASCADE"),
    )
    curated_plan_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("app.curated_trip_plans.curated_plan_id", ondelete="CASCADE"),
    )
    curated_poi_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("app.curated_plan_pois.curated_poi_id", ondelete="CASCADE"),
    )
    source_attachment_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("app.curated_plan_attachments.attachment_id", ondelete="SET NULL"),
    )
    bucket: Mapped[str] = mapped_column(String(80), nullable=False)
    storage_key: Mapped[str] = mapped_column(String(1024), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(255), nullable=False)
    byte_size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    public_url: Mapped[str | None] = mapped_column(Text())
    checksum_sha256: Mapped[str | None] = mapped_column(String(64))
    role: Mapped[str] = mapped_column(String(40), nullable=False, server_default="attachment")
    description: Mapped[str | None] = mapped_column(Text())
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    #: 올린 사람은 사용자나 관리자 중 하나다. 관리자는 추천 여행의 첨부만 올린다.
    uploaded_by_user_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("app.users.user_id", ondelete="RESTRICT"),
    )
    uploaded_by_admin_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("app.admin_accounts.admin_id", ondelete="RESTRICT"),
    )
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    restore_blocked: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    moderation_hold: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    # 확정 takedown 시각. 설정된 hold는 증거 보존 기간 동안만 남고 업로더·여행 용량에 계산하지 않는다.
    evidence_hold_started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    purged_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    @property
    def notice_plan_id(self) -> uuid.UUID | None:
        """Deprecated API alias retained for `/notice-plans` compatibility."""

        return self.curated_plan_id

    @property
    def notice_poi_id(self) -> uuid.UUID | None:
        """Deprecated API alias retained for `/notice-plans` compatibility."""

        return self.curated_poi_id


PlanPoiAttachment = CuratedPlanAttachment
