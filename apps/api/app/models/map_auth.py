"""전용 DB의 지도 계정과 자격. PinVi Alembic 메타데이터에 등록하지 않는다."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import DateTime, ForeignKey, MetaData, String, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class MapBase(DeclarativeBase):
    metadata = MetaData(schema="map_auth")


class MapUser(MapBase):
    __tablename__ = "users"

    id: Mapped[UUID] = mapped_column(primary_key=True, server_default=text("gen_random_uuid()"))
    google_sub: Mapped[str] = mapped_column(String(255, collation="C"), unique=True)
    verified_email: Mapped[str] = mapped_column(String(254))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()")
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class MapGrant(MapBase):
    __tablename__ = "grants"

    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    client: Mapped[str] = mapped_column(String(12))
    kind: Mapped[str] = mapped_column(String(8))
    challenge: Mapped[str | None] = mapped_column(String(43))
    remember: Mapped[bool]
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    user_id: Mapped[UUID | None] = mapped_column(ForeignKey(MapUser.id, ondelete="CASCADE"))
