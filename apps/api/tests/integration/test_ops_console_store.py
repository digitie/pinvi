"""운영 콘솔 저장 레코드·원장 — migration `20261212_0112` 결과를 실제 PG로 본다 (T-OPS-CONSOLE).

- 보존 삭제(`purge_expired`): 표마다 보존 기간이 지난 행만, `ops_action`은 `done`만.
- 원장: watermark를 올린 뒤 seq 기준으로 지운다. `emit_event`는 commit 뒤에만 `ops_event`에 보인다.
- 앱 경로: 인바운드 POST 오류가 `ops_request_log`에, structlog WARNING이 `ops_log` + `log.tail`에 남는다.
"""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import FastAPI
from kortravelcommon.ops.events import emit_event
from sqlalchemy import insert, select, text

from app.core.logging import get_logger
from app.core.ops_console import (
    SCHEMA,
    ops_telemetry_lifespan,
    purge_once,
    request_sink,
)
from app.models.ops_console import ops_call_log, ops_log, ops_request_log
from tests.ops_console_fixtures import call_log_row

pytestmark = pytest.mark.asyncio


def _log_row(log_id: str, at: datetime) -> dict[str, object]:
    return {
        "log_id": log_id,
        "at": at,
        "level": "WARNING",
        "logger": "app.fixture",
        "message": "fixture",
        "detail": {},
    }


def _request_row(request_log_id: str, at: datetime) -> dict[str, object]:
    return {
        "request_log_id": request_log_id,
        "request_id": str(uuid.uuid4()),
        "at": at,
        "method": "POST",
        "route": "/fixture",
        "status": 500,
        "duration_ms": 1,
    }


async def _insert_action(db, *, label: str, state: str, created_at: datetime) -> None:  # type: ignore[no-untyped-def]
    in_progress = state == "in_progress"
    await db.execute(
        text(
            "INSERT INTO ops_console.ops_action (actor, action_id, action, target_kind, target_id, "
            "tier, request_fingerprint, state, result, lease_until, attempt_token, created_at, "
            "updated_at) VALUES ('fixture-actor', :action_id, 'fixture.run', 'fixture', :label, "
            "1, 'fp', :state, :result, :lease, :token, :created_at, :created_at)"
        ),
        {
            "action_id": uuid.uuid4(),
            "label": label,
            "state": state,
            "result": None if in_progress else "accepted",
            "lease": created_at + timedelta(minutes=5) if in_progress else None,
            "token": uuid.uuid4() if in_progress else None,
            "created_at": created_at,
        },
    )


async def test_purge_once_deletes_only_rows_past_retention(session_factory) -> None:
    now = datetime.now(UTC)
    async with session_factory() as db:
        await db.execute(
            insert(ops_log),
            [
                _log_row("l_old", now - timedelta(days=15)),
                _log_row("l_new", now - timedelta(days=13)),
            ],
        )
        await db.execute(
            insert(ops_request_log),
            [
                _request_row("r_old", now - timedelta(days=8)),
                _request_row("r_new", now - timedelta(days=6)),
            ],
        )
        old_call = call_log_row(target="old", url="/old", started_at=now - timedelta(days=31))
        new_call = call_log_row(target="new", url="/new", started_at=now - timedelta(days=29))
        await db.execute(insert(ops_call_log), [old_call, new_call])
        await _insert_action(
            db, label="old-done", state="done", created_at=now - timedelta(days=401)
        )
        await _insert_action(
            db, label="new-done", state="done", created_at=now - timedelta(days=399)
        )
        # 감사 보호: 보존 기간이 지났어도 끝나지 않은 동작은 지우지 않는다.
        await _insert_action(
            db, label="old-in-progress", state="in_progress", created_at=now - timedelta(days=401)
        )
        await db.commit()

    totals = await purge_once()

    assert totals["ops_log"] == 1
    assert totals["ops_request_log"] == 1
    assert totals["ops_call_log"] == 1
    assert totals["ops_action"] == 1
    async with session_factory() as db:
        assert (await db.scalars(select(ops_log.c.log_id))).all() == ["l_new"]
        assert (await db.scalars(select(ops_request_log.c.request_log_id))).all() == ["r_new"]
        assert (await db.scalars(select(ops_call_log.c.call_id))).all() == [new_call["call_id"]]
        remaining = (
            await db.scalars(
                text("SELECT target_id FROM ops_console.ops_action ORDER BY target_id")
            )
        ).all()
        assert remaining == ["new-done", "old-in-progress"]


async def test_purge_once_advances_ledger_watermark_then_deletes_by_seq(session_factory) -> None:
    now = datetime.now(UTC)
    insert_event = text(
        "INSERT INTO ops_console.ops_event (seq, topic, key, kind, data, created_at) "
        "VALUES (nextval('ops_console.ops_event_seq'), 'fixture.topic', :key, 'fixture', "
        "'{}'::jsonb, :at) RETURNING seq"
    )
    async with session_factory() as db:
        old_seq = await db.scalar(insert_event, {"key": "old", "at": now - timedelta(hours=25)})
        new_seq = await db.scalar(insert_event, {"key": "new", "at": now - timedelta(hours=1)})
        await db.commit()
    assert old_seq < new_seq

    totals = await purge_once()

    assert totals["ops_event"] == 1
    async with session_factory() as db:
        purged_through = await db.scalar(
            text("SELECT purged_through FROM ops_console.ops_event_watermark WHERE id = 1")
        )
        keys = (await db.scalars(text("SELECT key FROM ops_console.ops_event ORDER BY seq"))).all()
    assert purged_through >= old_seq
    assert purged_through < new_seq
    assert keys == ["new"]


async def test_emit_event_is_visible_in_ledger_only_after_commit(session_factory) -> None:
    async with session_factory() as writer, session_factory() as observer:
        conn = await writer.connection()
        await emit_event(
            conn,
            SCHEMA,
            topic="fixture.topic",
            key="k-1",
            kind="fixture.changed",
            data={"value": 1, "token": "fixture-secret"},
        )
        before = await observer.scalar(
            text("SELECT count(*) FROM ops_console.ops_event WHERE key = 'k-1'")
        )
        await observer.rollback()
        assert before == 0
        await writer.commit()
        row = (
            await observer.execute(
                text("SELECT topic, kind, data FROM ops_console.ops_event WHERE key = 'k-1'")
            )
        ).one()
    assert row.topic == "fixture.topic"
    assert row.kind == "fixture.changed"
    assert row.data["value"] == 1
    assert "fixture-secret" not in json.dumps(row.data)
    async with session_factory() as db:
        pending = await db.scalar(text("SELECT count(*) FROM ops_console.ops_event_pending"))
    assert pending == 0


async def test_inbound_post_error_writes_request_log(client, session_factory) -> None:
    request_id = str(uuid.uuid4())
    response = await client.post(
        "/auth/register", json={"unexpected": True}, headers={"X-Request-Id": request_id}
    )
    assert response.status_code == 422
    assert response.headers["x-request-id"] == request_id
    await request_sink.flush()

    async with session_factory() as db:
        rows = (
            (
                await db.execute(
                    select(ops_request_log).where(ops_request_log.c.request_id == request_id)
                )
            )
            .mappings()
            .all()
        )
    assert len(rows) == 1
    row = rows[0]
    assert row["method"] == "POST"
    assert row["route"] == "/auth/register"
    assert row["status"] == 422
    assert row["duration_ms"] >= 0
    assert row["bytes_out"] > 0
    # client는 IP가 아니라 앱 비밀 키 HMAC(32 hex)
    assert row["client"] is None or len(row["client"]) == 32


async def test_structlog_warning_lands_in_ops_log_with_log_tail_event(session_factory) -> None:
    async with ops_telemetry_lifespan(FastAPI()):
        get_logger("app.fixture").warning(
            "fixture.ops_log_written", provider="kma", api_key="fixture-secret"
        )
        get_logger("app.fixture").info("fixture.info_is_below_threshold")

    async with session_factory() as db:
        rows = (await db.execute(select(ops_log))).mappings().all()
        events = (
            await db.execute(
                text("SELECT key, kind, data FROM ops_console.ops_event WHERE topic = 'log.tail'")
            )
        ).all()
    assert len(rows) == 1
    row = rows[0]
    assert row["event"] == "fixture.ops_log_written"
    assert row["level"] == "WARNING"
    assert row["logger"] == "app.fixture"
    assert row["detail"]["provider"] == "kma"
    assert "fixture-secret" not in json.dumps(row["detail"])
    assert [(event.key, event.kind) for event in events] == [(row["log_id"], "log.line")]
    assert events[0].data["event"] == "fixture.ops_log_written"
