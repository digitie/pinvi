"""지도 전용 일회 자격과 불투명 세션. 사용자·권한·공급자 토큰을 저장하지 않는다."""

from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class MapGrant(Base):
    __tablename__ = "map_auth_grants"
    __table_args__ = (
        CheckConstraint("client IN ('fuel', 'ev', 'forest', 'fuel-android')", name="client"),
        CheckConstraint("kind IN ('state', 'code', 'session')", name="kind"),
        CheckConstraint("(kind = 'session') = (challenge IS NULL)", name="proof"),
        Index("ix_map_auth_grants_expires_at", "expires_at"),
    )

    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    client: Mapped[str] = mapped_column(String(12))
    kind: Mapped[str] = mapped_column(String(8))
    challenge: Mapped[str | None] = mapped_column(String(43))
    remember: Mapped[bool]
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
