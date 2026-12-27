"""동행 초대 링크의 관리 및 참여 계약."""

import uuid
from datetime import date, datetime
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

InviteRole = Literal["viewer", "editor"]
InviteMode = Literal["single", "group"]
InviteStatus = Literal[
    "available", "pending", "joined", "owner", "declined", "wrong_account", "full", "unavailable"
]


class JoinInviteInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: InviteRole = "viewer"
    mode: InviteMode = "single"
    max_uses: int = Field(default=1, ge=1, le=50, strict=True)
    expires_in_days: int = Field(default=7, ge=1, le=30, strict=True)
    email: EmailStr | None = None

    @model_validator(mode="after")
    def validate_mode(self) -> Self:
        if self.mode == "single" and self.max_uses != 1:
            raise ValueError("개인 초대는 한 명만 참여할 수 있습니다.")
        if self.mode == "group" and (self.max_uses < 2 or self.email is not None):
            raise ValueError("단체 초대는 이메일 지정 없이 2~50명으로 설정해 주세요.")
        return self


class JoinInvite(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    invite_id: uuid.UUID
    role: InviteRole
    mode: InviteMode
    max_uses: int
    used_count: int
    expires_at: datetime
    revoked_at: datetime | None
    email: str | None = None
    email_bound: bool


class JoinInviteCreated(JoinInvite):
    url: str


class JoinRequest(BaseModel):
    request_id: uuid.UUID
    invite_id: uuid.UUID
    nickname: str
    role: InviteRole
    created_at: datetime


class JoinInvites(BaseModel):
    invites: list[JoinInvite]
    requests: list[JoinRequest]


class JoinDecision(BaseModel):
    decision: Literal["approve", "decline"]


class JoinToken(BaseModel):
    token: str = Field(min_length=1, max_length=256, repr=False)


class JoinMutation(JoinToken):
    expected_user_id: uuid.UUID


class JoinPreview(BaseModel):
    email_bound: bool
    trip_id: uuid.UUID
    title: str
    start_date: date | None
    end_date: date | None
    role: InviteRole
    mode: InviteMode
    status: InviteStatus
    expires_at: datetime
