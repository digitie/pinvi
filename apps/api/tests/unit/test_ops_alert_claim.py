"""겹친 리더의 동일 회차 재전송과 커밋 전 전송을 막는다."""

from __future__ import annotations

import asyncio
from contextlib import asynccontextmanager
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock

import pytest
from sqlalchemy import create_engine, text

from app.services import ops_failures as alerts

TTL = alerts.ALERT_PENDING_TTL
TICK = timedelta(microseconds=1)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("attempts", "elapsed", "reclaim"),
    [
        (0, timedelta(0), False),
        (1, TTL + TICK, True),
        (4, TTL - TICK, False),
        (0, TTL, False),
        (4, TTL + TICK, False),
    ],
)
async def test_overlapping_leaders_reserve_before_send(
    attempts: int, elapsed: timedelta, reclaim: bool, monkeypatch: pytest.MonkeyPatch
) -> None:
    # 저장소의 실제 UPDATE ... RETURNING을 메모리에서 실행한다. 시계와 서명 조회만 대체한다.
    engine = create_engine("sqlite://")
    monkeypatch.setattr(alerts, "SCHEMA", "main")
    now = datetime(2026, 12, 14, 23, 59, 59, 123456, tzinfo=UTC)
    expires = alerts._lease_code(now + TTL)
    with engine.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE ops_alert_delivery (signature TEXT, run_id TEXT, channel TEXT, "
                "status TEXT, attempts INTEGER, error_code TEXT, sent_at TEXT, "
                "created_at TEXT)"
            )
        )
        conn.execute(
            text(
                "INSERT INTO ops_alert_delivery VALUES ('sig','run',:channel,:status,:n,NULL,NULL,:created)"
            ),
            {
                "channel": alerts.CHANNEL,
                "status": "failed" if attempts else "pending",
                "n": attempts,
                "created": str(now),
            },
        )
        conn.connection.create_function("now", 0, lambda: now.isoformat())
        conn.connection.create_function("clock_timestamp", 0, lambda: now.isoformat())
        conn.connection.create_function(
            "timezone", 2, lambda zone, stamp: stamp if zone == "UTC" else None
        )

        def to_char(stamp: str, fmt: str) -> str:
            assert fmt == "YYYYMMDDHH24MISSUS"
            return datetime.fromisoformat(stamp).strftime("%Y%m%d%H%M%S%f")

        conn.connection.create_function("to_char", 2, to_char)

    commits = 0

    @asynccontextmanager
    async def begin() -> Any:
        nonlocal commits
        with engine.begin() as db:

            async def execute(stmt: Any, params: Any = None) -> Any:
                if str(stmt) == "SELECT now()":
                    return SimpleNamespace(scalar_one=lambda: now)
                if "FOR NO KEY UPDATE" in str(stmt):
                    return db.execute(text("SELECT 1 WHERE false"))
                if params and "deadline" in params:
                    params = {**params, "deadline": str(params["deadline"])}
                return db.execute(stmt, params)

            yield SimpleNamespace(execute=execute)
        commits += 1

    candidate = alerts.PendingAlert("sig", "run", "job", "failure", None, None, attempts)
    store: Any = SimpleNamespace(begin=begin)
    entered = asyncio.Event()
    release = asyncio.Event()

    async def send(item: alerts.PendingAlert) -> None:
        assert commits == 1
        assert item.attempts == attempts + 1
        entered.set()
        await release.wait()

    sender = AsyncMock(side_effect=send)
    monkeypatch.setattr(alerts, "_send", sender)
    async with asyncio.timeout(3):
        async with asyncio.TaskGroup() as tasks:
            tasks.create_task(alerts.deliver(store, [candidate]))
            await entered.wait()
            try:
                with engine.connect() as db:
                    assert db.execute(
                        text("SELECT status, attempts FROM ops_alert_delivery")
                    ).one() == ("pending", attempts + 1)
                # 이전 후보를 든 리더와 예약 직후 행을 다시 읽은 리더 모두 보내면 안 된다.
                current = replace(candidate, attempts=attempts + 1)
                await alerts.deliver(store, [candidate, current])
                sender.assert_awaited_once()
                now += elapsed
                if reclaim:
                    # 만료 뒤 다음 회차에서 실패했다면 이전 리더의 늦은 성공을 무시한다.
                    retry = AsyncMock(return_value="HTTP_429")
                    monkeypatch.setattr(alerts, "_send", retry)
                    await alerts.deliver(store, [current])
                    retry.assert_awaited_once()
            finally:
                release.set()
    sender.assert_awaited_once()
    with engine.connect() as db:
        result = db.execute(
            text("SELECT status, attempts, error_code FROM ops_alert_delivery")
        ).one()
        if reclaim:
            assert result == ("failed", 3, "HTTP_429")
        elif elapsed >= TTL:
            # sweeper가 아직 회수하지 않은 만료 행도 늦은 응답으로 완료하지 않는다.
            assert result == ("pending", attempts + 1, expires)
            assert db.scalar(text("SELECT sent_at FROM ops_alert_delivery")) is None
        else:
            assert result == ("sent", attempts + 1, None)
    engine.dispose()


@pytest.mark.asyncio
async def test_outage_expires_only_unleased_pending(monkeypatch: pytest.MonkeyPatch) -> None:
    engine = create_engine("sqlite://")
    monkeypatch.setattr(alerts, "SCHEMA", "main")
    sender = AsyncMock()
    monkeypatch.setattr(alerts, "_send", sender)
    now = datetime(2026, 12, 15, tzinfo=UTC)
    deadline = now - alerts.ALERT_GIVE_UP_AFTER
    active = alerts._lease_code(now + TTL)
    expired = alerts._lease_code(now)
    rows = [
        ("outage", "pending", 1, expired, deadline - TICK),
        ("boundary", "pending", 0, None, deadline),
        ("active", "pending", 2, active, deadline),
        ("maximum", "pending", alerts.ALERT_MAX_ATTEMPTS, None, now),
        ("retry", "pending", 1, None, deadline + TICK),
        ("sent", "sent", 1, None, deadline),
        ("failed", "failed", 2, "HTTP_429", deadline),
        ("disabled", "disabled", 0, None, deadline),
        ("suppressed", "suppressed", 0, None, deadline),
    ]
    with engine.begin() as db:
        db.exec_driver_sql(
            "CREATE TABLE ops_alert_delivery (signature TEXT, run_id TEXT, channel TEXT, "
            "status TEXT, attempts INTEGER, error_code TEXT, created_at REAL)"
        )
        db.exec_driver_sql("CREATE TABLE ops_failure_signature (signature TEXT, components TEXT)")
        db.exec_driver_sql("CREATE TABLE ops_failure_occurrence (run_id TEXT, job_key TEXT)")
        db.exec_driver_sql("INSERT INTO ops_failure_signature VALUES ('sig', NULL)")
        db.exec_driver_sql(
            "INSERT INTO ops_alert_delivery VALUES ('sig', ?, ?, ?, ?, ?, ?)",
            [
                (run, alerts.CHANNEL, state, n, code, at.timestamp())
                for run, state, n, code, at in rows
            ],
        )
        db.connection.create_function("now", 0, lambda: now.timestamp())
        db.connection.create_function("least", 2, min)

    @asynccontextmanager
    async def begin() -> Any:
        with engine.begin() as db:

            async def execute(stmt: Any, params: Any = None) -> Any:
                if str(stmt) == "SELECT now()":
                    return SimpleNamespace(scalar_one=lambda: now)
                # SQLite에서는 PostgreSQL의 시간 간격을 초로 표현한다.
                sql = (
                    str(stmt)
                    .replace("make_interval(secs => :ttl)", ":ttl")
                    .replace("interval '1 hour'", "3600")
                    .replace("interval '5 minutes'", "300")
                )
                return db.execute(text(sql), {**params, "deadline": params["deadline"].timestamp()})

            yield SimpleNamespace(execute=execute)

    store: Any = SimpleNamespace(begin=begin)
    for _ in range(2):
        assert [item.run_id for item in await alerts.due_retries(store)] == ["retry"]
    # 장애 전 후보를 보관한 리더도 만료 행을 다시 선점할 수 없다.
    await alerts.deliver(store, [alerts.PendingAlert("sig", "outage", "job", "", None, None, 1)])
    sender.assert_not_awaited()
    with engine.connect() as db:
        actual = {
            run: (state, n, code)
            for run, state, n, code in db.exec_driver_sql(
                "SELECT run_id, status, attempts, error_code FROM ops_alert_delivery"
            )
        }
    for run, state, n, code, _ in rows:
        if run in {"outage", "boundary", "maximum"}:
            assert actual[run] == ("failed", n, "DELIVERY_LEASE_EXPIRED")
        else:
            assert actual[run] == (state, n, code)
    engine.dispose()
