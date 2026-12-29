"""장소 조사 질문의 초안과 게시본. 복구할 때도 새 행을 추가한다."""

from datetime import datetime
from typing import Any

from sqlalchemy import DateTime, Index
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base


class PlaceAIQuestionRevision(Base):
    __tablename__ = "place_ai_question_revisions"
    __table_args__ = (Index("ix_place_ai_questions_scope", "scope", "revision"),)

    revision: Mapped[int] = mapped_column(primary_key=True, autoincrement=False)
    scope: Mapped[str]
    action: Mapped[str]
    actor: Mapped[str]
    reason: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    defaults_version: Mapped[str]
    config: Mapped[dict[str, Any]] = mapped_column(JSONB)
    snapshot: Mapped[list[dict[str, Any]]] = mapped_column(JSONB)
