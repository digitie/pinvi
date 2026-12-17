"""시험용 `ops_console.ops_outbox` 행 적재·조회(시스템 Telegram 알림, migration 0116)."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import text


async def seed_outbox_row(
    db: Any,
    *,
    category: str,
    status: str,
    recipient: str = "admin",
    payload: dict[str, Any] | None = None,
    attempts: int = 0,
    scheduled_at: datetime | None = None,
    created_at: datetime | None = None,
    finished_at: datetime | None = None,
    sent_at: datetime | None = None,
) -> None:
    """상태 제약(끝난 행의 `finished_at`, `sent`의 `sent_at`)을 맞춰 한 행을 넣는다. commit은 호출자."""
    now = datetime.now(UTC)
    if status != "pending" and finished_at is None:
        finished_at = now
    if status == "sent" and sent_at is None:
        sent_at = finished_at
    await db.execute(
        text(
            "INSERT INTO ops_console.ops_outbox (channel, recipient, category, payload, status, "
            "attempts, scheduled_at, created_at, finished_at, sent_at) VALUES ('telegram', "
            ":recipient, :category, CAST(:payload AS jsonb), :status, :attempts, :scheduled_at, "
            ":created_at, :finished_at, :sent_at)"
        ),
        {
            "recipient": recipient,
            "category": category,
            "payload": json.dumps(payload or {"text": category}),
            "status": status,
            "attempts": attempts,
            "scheduled_at": scheduled_at or now,
            "created_at": created_at or now,
            "finished_at": finished_at,
            "sent_at": sent_at,
        },
    )


async def outbox_rows(session_factory: Any) -> list[Any]:
    async with session_factory() as db:
        result = await db.execute(
            text(
                "SELECT id, recipient, category, payload, status, attempts, error_code, "
                "scheduled_at, sent_at, lease_id, dedupe_key "
                "FROM ops_console.ops_outbox ORDER BY seq"
            )
        )
        return list(result)
