"""관리자 계정 목록 맞추기와 로그인 기록 — `docs/architecture/admin-login.md` §4."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal, Self

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

AdminAccountRole = Literal["admin", "operator", "cpo"]


class AdminAccountEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: uuid.UUID
    username: str = Field(min_length=1, max_length=64)
    roles: list[AdminAccountRole] = Field(max_length=3)
    active: bool


class AdminAccountsSyncRequest(BaseModel):
    """웹의 계정 저장소에 있는 계정 전부."""

    model_config = ConfigDict(extra="forbid")

    #: 웹이 목록을 읽은 때. 늦게 도착한 옛 목록을 가려낸다.
    listed_at: AwareDatetime
    accounts: list[AdminAccountEntry] = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def _ids_are_unique(self) -> Self:
        if len({account.id for account in self.accounts}) != len(self.accounts):
            raise ValueError("같은 계정 ID가 두 번 있습니다.")
        return self


class AdminAuthEventCreate(BaseModel):
    """공용 `createHttpAuthAuditSink`의 기본 본문."""

    attempted_username: str | None = Field(default=None, max_length=64)
    client_ip: str | None = Field(default=None, max_length=64)
    event_type: Literal["login", "logout"]
    outcome: Literal["succeeded", "failed", "denied"]
    reason: str | None = Field(default=None, max_length=64)
    user_agent: str | None = Field(default=None, max_length=500)


class AdminAuthEventEntry(BaseModel):
    event_id: int
    occurred_at: datetime
    event_type: Literal["login", "logout"]
    outcome: Literal["succeeded", "failed", "denied"]
    reason: str | None = None
    username: str | None = None
    admin_id: uuid.UUID | None = None
    user_agent: str | None = None
