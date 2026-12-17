"""Map 장소별 조사 요청 원장. 여행·계정·POI 식별자나 요청 본문은 보관하지 않는다."""

import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Index, String, func, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class PoiResearchRequest(Base):
    __tablename__ = "poi_research_requests"
    __table_args__ = (
        CheckConstraint("state IN ('pending', 'accepted', 'failed')", name="state"),
        Index(
            "ix_poi_research_due",
            "next_attempt_at",
            "feature_id",
            postgresql_where=text("state = 'pending'"),
        ),
    )

    feature_id: Mapped[str] = mapped_column(String(200), primary_key=True)
    state: Mapped[str] = mapped_column(String(12), server_default="pending")
    attempts: Mapped[int] = mapped_column(server_default="0")
    next_attempt_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    claim_id: Mapped[uuid.UUID | None]
