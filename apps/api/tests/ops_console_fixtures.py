"""운영 콘솔 호출 로그(`ops_call_log`) 시험 도우미 — DB 없이 common 큐가 넘기는 기록을 받는다.

`app.core.ops_console.call_sink`(common `QueueCallSink`)의 writer만 바꿔 끼운다 — 큐·flush·재시도·버림
동작은 실제 그대로 시험한다.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from app.core.ops_console import call_sink


class RecordingCallWriter:
    """`call_sink` writer 대역. `fail=True`면 DB 실패처럼 예외를 올린다(큐가 버리고 센다)."""

    def __init__(self, events: list[str] | None = None) -> None:
        self.rows: list[dict[str, Any]] = []
        self.fail = False
        self.events = events

    async def __call__(self, records: list[dict[str, Any]]) -> None:
        if self.events is not None:
            self.events.append("persist")
        if self.fail:
            raise RuntimeError("password=private-log-database")
        self.rows.extend(records)


def install_call_writer(
    monkeypatch: pytest.MonkeyPatch, writer: RecordingCallWriter | None = None
) -> RecordingCallWriter:
    recorder = writer if writer is not None else RecordingCallWriter()
    monkeypatch.setattr(call_sink, "_writer", recorder)
    return recorder


def call_log_row(
    *,
    target: str,
    url: str,
    started_at: datetime | None = None,
    duration_ms: int = 0,
    status: int | None = None,
    error_class: str | None = None,
    request_id: str | None = None,
    method: str = "GET",
) -> dict[str, Any]:
    """`ops_console.ops_call_log`에 직접 넣을 한 행(읽기 쪽 시험용)."""
    started = started_at if started_at is not None else datetime.now(UTC)
    return {
        "call_id": "c_" + uuid.uuid4().hex,
        "direction": "outbound",
        "request_id": request_id,
        "target": target,
        "method": method,
        "url": url,
        "status": status,
        "duration_ms": duration_ms,
        "attempt": 1,
        "error_class": error_class,
        "started_at": started,
        "ended_at": started + timedelta(milliseconds=duration_ms),
    }


async def fetch_call_rows(session_factory: Any, *, target: str | None = None) -> list[Any]:
    """`ops_call_log` 행을 시작 시각 순으로 읽는다(먼저 `close_api_call_logs()`로 큐를 비운다)."""
    from sqlalchemy import select

    from app.models.ops_console import ops_call_log

    stmt = select(ops_call_log).order_by(ops_call_log.c.started_at, ops_call_log.c.call_id)
    if target is not None:
        stmt = stmt.where(ops_call_log.c.target == target)
    async with session_factory() as db:
        return list((await db.execute(stmt)).mappings().all())


def short_error(row: Any) -> str | None:
    """`error_class`는 `module.QualName`이다 — 시험 비교용으로 마지막 이름만."""
    value = row["error_class"]
    return None if value is None else str(value).rsplit(".", 1)[-1]
