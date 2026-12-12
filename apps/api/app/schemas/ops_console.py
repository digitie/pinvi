"""공용 운영 콘솔 로그·호출·타임라인 계약 모델 — common `kortravelcommon.ops.models`(§4.8·§9.2·§9.3)의 사본.

정본은 common Python 모델이다. PinVi가 고정한 common py(0.1.0.dev8)에는 envelope·호출 기록·live 모델만 있고
로그·타임라인·호출 집계 모델은 다음 py 발행에 들어간다. 그때까지 같은 이름·같은 필드로 여기 두고, py 핀을
올리는 PR이 이 파일을 지우고 common import로 바꾼다(`tests/unit/test_ops_console_contract.py`가 필드 집합을
대조한다 — 핀이 그 모델을 가지면 시험이 같은지 확인한다).
"""

from __future__ import annotations

from typing import Any, Literal

from kortravelcommon.ops.models import ErrorCode, Instant, SourceState
from pydantic import BaseModel, ConfigDict, Field

LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]
LogSource = Literal["system", "run", "audit", "request"]
TimelineKind = Literal["request", "call", "log", "action", "run_event"]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class LogRecord(_Model):
    """로그 한 줄(§4.8). `GET {ops}/logs` 항목과 `log.tail` 이벤트 `data`가 같은 모양이다."""

    log_id: str
    source: LogSource
    level: LogLevel
    at: Instant
    app: str | None = None
    logger: str | None = None
    event: str | None = None
    message: str
    request_id: str | None = None
    run_id: str | None = None
    actor: str | None = None
    detail: dict[str, Any] | None = None


class LogListData(_Model):
    items: list[LogRecord]


class TimelineItem(_Model):
    """요청 타임라인 항목(§4.8·§9.3). `ref`는 `kind`의 안정 키."""

    at: Instant
    app: str
    kind: TimelineKind
    ref: str
    summary: str
    level: LogLevel | None = None


class TimelineData(_Model):
    request_id: str
    items: list[TimelineItem]


class QuotaUsage(_Model):
    used: int = Field(ge=0)
    limit: int = Field(ge=1)
    resets_at: Instant | None = None


class OutboundTargetStats(_Model):
    target: str
    calls: int = Field(ge=0)
    errors: int = Field(ge=0)
    p95_ms: int | None = Field(default=None, ge=0)
    last_call_at: Instant | None = None
    quota: QuotaUsage | None = None
    quota_exhausted: bool = False


class OutboundCallsData(_Model):
    window_from: Instant
    window_to: Instant
    targets: list[OutboundTargetStats]


class InboundRequestRecord(_Model):
    request_log_id: str
    request_id: str
    at: Instant
    method: str
    route: str
    status: int
    duration_ms: int = Field(ge=0)
    actor: str | None = None
    client: str | None = None
    bytes_out: int | None = Field(default=None, ge=0)
    error_code: ErrorCode | None = None


class DependencyStatus(_Model):
    name: str
    status: SourceState
    checked_at: Instant
    reason: ErrorCode | None = None


class InboundListData(_Model):
    """`GET {ops}/calls/inbound` 응답 `data`. 다음 쪽은 `meta.page.next_cursor`."""

    items: list[InboundRequestRecord]


class CallListData(_Model):
    """`GET {ops}/calls/outbound/list` 응답 `data`(PinVi 확장 — 호출 목록 화면). 항목은 common `CallRecord`."""

    items: list[dict[str, Any]]
