"""`app.telegram_system_notification_outbox` — **퇴역 중인** 옛 시스템 Telegram 알림 outbox.

시스템 알림은 migration 0116부터 common `ops_console.ops_outbox`로 적재·전송한다(공용화 2단계 B18,
`app.services.telegram_outbox`). 이 표는 이관 원천으로만 남는다 — 배포 중 옛 코드가 넣은 대기 행은
`telegram_outbox.sweep_legacy_outbox`가 옮기고 `skipped`로 닫는다. 새 코드는 이 표에 적재하지 않는다.
표 퇴역은 별도 cleanup migration이 한다.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Integer, String, Text, func, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.dialects.postgresql import UUID as PgUUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class TelegramNotificationOutbox(Base):
    __tablename__ = "telegram_system_notification_outbox"

    id: Mapped[uuid.UUID] = mapped_column(
        PgUUID(as_uuid=True),
        primary_key=True,
        server_default=text("gen_random_uuid()"),
    )
    category: Mapped[str] = mapped_column(String(64), nullable=False)
    payload: Mapped[dict[str, Any]] = mapped_column(
        JSONB(astext_type=Text()),
        nullable=False,
        server_default=text("'{}'::jsonb"),
    )
    # pending → sent | skipped(대상/토큰 없음) | failed(재시도 소진)
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="pending")
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    last_error: Mapped[str | None] = mapped_column(Text())
    scheduled_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
