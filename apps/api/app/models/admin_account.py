"""관리자 계정의 사본과 관리자 로그인 기록 — `docs/architecture/admin-login.md` §4.

계정과 비밀번호의 정본은 관리 화면 웹의 저장소다. API는 여기에서 켜짐과 권한만 읽는다.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import BigInteger, Boolean, DateTime, ForeignKey, Identity, Text, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class AdminAccount(Base):
    __tablename__ = "admin_accounts"

    admin_id: Mapped[uuid.UUID] = mapped_column(PgUUID(as_uuid=True), primary_key=True)
    #: 분리 전의 관리자(`legacy`)는 비어 있다. 저장소를 새로 만들면 같은 이름의 줄이 여럿일 수 있어 유일하지 않다.
    username: Mapped[str | None] = mapped_column(Text())
    roles: Mapped[list[str]] = mapped_column(ARRAY(Text()), server_default=text("'{}'"))
    active: Mapped[bool] = mapped_column(Boolean)
    legacy: Mapped[bool] = mapped_column(Boolean, server_default=text("false"))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()")
    )
    #: 이 줄을 마지막으로 맞춘 목록을 웹이 읽은 때.
    synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AdminAuthEvent(Base):
    __tablename__ = "admin_auth_events"

    event_id: Mapped[int] = mapped_column(BigInteger, Identity(always=True), primary_key=True)
    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=text("now()")
    )
    event_type: Mapped[str] = mapped_column(Text())
    outcome: Mapped[str] = mapped_column(Text())
    reason: Mapped[str | None] = mapped_column(Text())
    username: Mapped[str | None] = mapped_column(Text())
    admin_id: Mapped[uuid.UUID | None] = mapped_column(
        PgUUID(as_uuid=True),
        ForeignKey("app.admin_accounts.admin_id", ondelete="RESTRICT"),
    )
    ip_hash: Mapped[str | None] = mapped_column(Text())
    user_agent: Mapped[str | None] = mapped_column(Text())
