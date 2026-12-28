"""일정 알림 API. 큐 payload·chat credential은 응답하지 않는다."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Annotated, Literal, TypedDict

from pydantic import BaseModel, ConfigDict, Field, StrictBool, model_validator, with_config


class TelegramItineraryPreview(BaseModel):
    message: str
    content_digest: str = Field(pattern=r"^[0-9a-f]{64}$")
    day_indexes: list[int]


class TelegramSendRequest(BaseModel):
    request_id: uuid.UUID
    scope: Literal["trip", "day"] = "trip"
    day_index: int | None = Field(default=None, ge=1)
    # 구형 클라이언트만 생략한다. 수신자 순서와 중복은 발송 범위를 바꾸지 않는다.
    expected_target_ids: set[uuid.UUID] | None = Field(default=None, min_length=1, max_length=3)

    expected_content_digest: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")

    @model_validator(mode="after")
    def check_scope(self) -> TelegramSendRequest:
        if (self.scope == "day") != (self.day_index is not None):
            raise ValueError("day 범위에만 day_index가 필요합니다.")
        if self.expected_content_digest is not None and self.expected_target_ids is None:
            raise ValueError("미리보기 확인 시 수신자 목록도 필요합니다.")
        return self


_SEND_TIME_PATTERN = r"^([01][0-9]|2[0-3]):[0-5][0-9]$"


@with_config(ConfigDict(extra="forbid"))
class TelegramPreferencesPatch(TypedDict, total=False):
    """명시한 항목만 변경한다. 주간 대상만 null로 해제할 수 있다."""

    trip_created_enabled: StrictBool
    companion_invited_enabled: StrictBool
    weather_enabled: StrictBool
    daily_enabled: StrictBool
    weekly_enabled: StrictBool
    send_time: Annotated[str, Field(pattern=_SEND_TIME_PATTERN)]
    weekly_day: Annotated[int, Field(strict=True, ge=0, le=6)]
    weekly_target_id: uuid.UUID | None


class TelegramPreferencesBody(BaseModel):
    trip_created_enabled: bool = True
    companion_invited_enabled: bool = True
    weather_enabled: bool = False
    daily_enabled: bool = False
    weekly_enabled: bool = False
    send_time: str = Field(default="08:00", pattern=_SEND_TIME_PATTERN)
    weekly_day: int = Field(default=0, ge=0, le=6)
    weekly_target_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def check_weekly_target(self) -> TelegramPreferencesBody:
        if self.weekly_enabled and self.weekly_target_id is None:
            raise ValueError("주간 알림 대상을 선택하세요.")
        return self


class TelegramDeliveryResponse(BaseModel):
    id: uuid.UUID
    target_id: uuid.UUID | None
    status: str
    sent_chunks: int
    total_chunks: int
    attempts: int
    retry_at: datetime | None
    error_code: str | None
    error_message: str | None


class TelegramNotificationResponse(BaseModel):
    id: uuid.UUID
    category: str
    trip_ids: list[uuid.UUID]
    created_at: datetime
    error_code: str | None = None
    error_message: str | None = None
    deliveries: list[TelegramDeliveryResponse]
