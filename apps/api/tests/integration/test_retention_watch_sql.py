"""Dagster 예약 파기 감시(ADR-083)를 실제 DB 영수증으로 — 범위별 판정(재리뷰 B1)·승인 대기 경보·자동 무효화 알림(M-a).

ETL `pinvi.etl.sql.retention`의 SQL을 마이그레이션된 schema에서 돌리고, 그 결과를 asset과 같은 판정 함수
(`pinvi.etl.retention_watch`, Dagster 비의존)에 넣는다.
"""

from __future__ import annotations

import importlib
import json
import sys
import uuid
from datetime import UTC, date, datetime, timedelta
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import text

from app.models.user import User

pytestmark = pytest.mark.asyncio

_ON = {"execute_enabled": True, "auto_execute_enabled": True}


def _etl() -> tuple[Any, Any]:
    etl_dir = Path(__file__).resolve().parents[3] / "etl"
    if str(etl_dir) not in sys.path:
        sys.path.insert(0, str(etl_dir))
    return (
        importlib.import_module("pinvi.etl.sql.retention"),
        importlib.import_module("pinvi.etl.retention_watch"),
    )


def _today() -> date:
    return datetime.now(UTC).astimezone(ZoneInfo("Asia/Seoul")).date()


async def _admin(session_factory: Any) -> uuid.UUID:
    async with session_factory() as db:
        user = User(
            email=f"watch_{uuid.uuid4().hex[:10]}@pinvi.test",
            password_hash="x",
            nickname="관리자",
            status="active",
            roles=["admin"],
            is_active=True,
            email_verified_at=datetime.now(UTC),
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return user.user_id


async def _run(
    db: Any,
    *,
    mode: str,
    scope: str,
    status: str,
    created_at: datetime,
    schedule_date: date | None = None,
    actor: uuid.UUID | None = None,
    approved_by: uuid.UUID | None = None,
    approved_at: datetime | None = None,
    revoked_at: datetime | None = None,
    revoked_reason: str | None = None,
) -> uuid.UUID:
    return (
        await db.execute(
            text(
                "INSERT INTO app.retention_runs (mode, scope, status, access_reason, actor_user_id, "
                "trigger, schedule_date, created_at, approved_by_user_id, approved_at, "
                "approval_revoked_at, approval_revoked_reason) VALUES (:mode, :scope, :status, "
                "'watch', :actor, :trigger, :day, :created, :approved_by, :approved_at, "
                ":revoked_at, :revoked_reason) RETURNING run_id"
            ),
            {
                "mode": mode,
                "scope": scope,
                "status": status,
                "actor": actor,
                "trigger": "schedule" if schedule_date is not None else "admin",
                "day": schedule_date,
                "created": created_at,
                "approved_by": approved_by,
                "approved_at": approved_at,
                "revoked_at": revoked_at,
                "revoked_reason": revoked_reason,
            },
        )
    ).scalar_one()


async def _watch(db: Any, *, now: datetime) -> Any:
    sql, watch = _etl()
    today = now.astimezone(ZoneInfo("Asia/Seoul")).date()
    rows = list((await db.execute(sql.LATEST_SCHEDULED_RETENTION_SQL)).mappings())
    state = (
        (
            await db.execute(
                sql.SCHEDULED_RETENTION_STATE_SQL, {"pending_since": watch.pending_since(today)}
            )
        )
        .mappings()
        .first()
    )
    revocations = list(
        (
            await db.execute(
                sql.SCHEDULED_RETENTION_AUTO_REVOCATIONS_SQL,
                {"revoked_since": now - timedelta(days=watch.AUTO_REVOCATION_LOOKBACK_DAYS)},
            )
        ).mappings()
    )
    return watch.judge_scheduled_retention(rows, state, revocations, today_kst=today, **_ON)


async def _approved_schedule(db: Any, admin: uuid.UUID, *, now: datetime) -> None:
    """이틀 전 예약 dry-run을 이틀 전에 승인했다(24시간 대기 지남)."""
    two_days = now - timedelta(days=2)
    await _run(
        db,
        mode="dry_run",
        scope="all",
        status="approved",
        created_at=two_days,
        schedule_date=_today() - timedelta(days=2),
        approved_by=admin,
        approved_at=two_days + timedelta(minutes=30),
    )


@pytest.mark.parametrize(
    ("pii", "location", "alarm_scope"),
    [
        ("failed", "completed", "pii"),
        ("completed", "failed", "location"),
        ("completed", "completed", None),
    ],
)
async def test_latest_schedule_is_judged_per_scope(
    session_factory: Any, pii: str, location: str, alarm_scope: str | None
) -> None:
    """PII 실패가 같은 날 위치 성공에 가려지지 않는다 — 가장 최근 예약 날짜를 범위마다 판정한다(재리뷰 B1)."""
    now = datetime.now(UTC)
    admin = await _admin(session_factory)
    async with session_factory() as db:
        await _approved_schedule(db, admin, now=now)
        today = _today()
        # 실행 순서는 pii → location. location 행이 더 늦게 만들어진다(예전 SQL은 그것 하나만 봤다).
        await _run(
            db,
            mode="execute",
            scope="pii",
            status=pii,
            created_at=now - timedelta(minutes=10),
            schedule_date=today,
        )
        await _run(
            db,
            mode="execute",
            scope="location",
            status=location,
            created_at=now - timedelta(minutes=5),
            schedule_date=today,
        )
        await db.commit()
        result = await _watch(db, now=now)
    assert result.metadata["scheduled_retention_armed"] is True
    assert result.metadata["scheduled_retention_scopes"] == {
        "location": f"execute:{location}",
        "pii": f"execute:{pii}",
    }
    if alarm_scope is None:
        assert result.alarm is None
    else:
        assert result.alarm is not None
        assert f"범위 {alarm_scope})" in result.alarm


async def test_failure_is_resolved_only_by_a_later_success_of_the_same_scope(
    session_factory: Any,
) -> None:
    now = datetime.now(UTC)
    admin = await _admin(session_factory)
    async with session_factory() as db:
        await _approved_schedule(db, admin, now=now)
        today = _today()
        await _run(
            db,
            mode="execute",
            scope="pii",
            status="failed",
            created_at=now - timedelta(minutes=30),
            schedule_date=today,
        )
        await _run(
            db,
            mode="execute",
            scope="location",
            status="completed",
            created_at=now - timedelta(minutes=29),
            schedule_date=today,
        )
        # 관리자가 위치만 다시 돌려 성공 — PII 실패는 그대로다.
        await _run(
            db,
            mode="execute",
            scope="location",
            status="completed",
            created_at=now - timedelta(minutes=10),
            actor=admin,
        )
        await db.commit()
        assert (await _watch(db, now=now)).alarm is not None
        # 관리자 PII 실행이 성공하면 해소된다.
        await _run(
            db,
            mode="execute",
            scope="pii",
            status="completed",
            created_at=now - timedelta(minutes=5),
            actor=admin,
        )
        await db.commit()
        assert (await _watch(db, now=now)).alarm is None


async def test_pending_approval_alarm_and_auto_revocation_notice(session_factory: Any) -> None:
    """자동 무효화 뒤 dry-run만 3일 쌓이면 경보, 자동 무효화는 영수증마다 한 번 정보성 알림(재리뷰 M-a)."""
    sql, _ = _etl()
    now = datetime.now(UTC)
    today = _today()
    admin = await _admin(session_factory)
    async with session_factory() as db:
        # 사흘 전 승인 → 배포로 파기 로직 버전이 바뀌어 자동 무효화(app_changed) → 그 뒤 dry-run 3일
        approved_at = now - timedelta(days=3, hours=2)
        await _run(
            db,
            mode="dry_run",
            scope="all",
            status="revoked",
            created_at=approved_at - timedelta(hours=1),
            schedule_date=today - timedelta(days=4),
            approved_by=admin,
            approved_at=approved_at,
            revoked_at=now - timedelta(days=3),
            revoked_reason="app_changed",
        )
        for days_ago in (2, 1, 0):
            await _run(
                db,
                mode="dry_run",
                scope="all",
                status="dry_run",
                created_at=now - timedelta(days=days_ago, minutes=1),
                schedule_date=today - timedelta(days=days_ago),
            )
        # 사람이 누른 해제는 알림 대상이 아니다.
        await _run(
            db,
            mode="dry_run",
            scope="all",
            status="revoked",
            created_at=now - timedelta(days=6),
            schedule_date=today - timedelta(days=6),
            approved_by=admin,
            approved_at=now - timedelta(days=6) + timedelta(hours=1),
            revoked_at=now - timedelta(days=5, hours=12),
            revoked_reason="manual",
        )
        await db.commit()
        result = await _watch(db, now=now)
        assert result.metadata["scheduled_retention_armed"] is False
        assert result.metadata["scheduled_retention_pending_dry_run_days"] == 3
        assert result.alarm is not None and "승인 없이" in result.alarm
        (notice,) = result.notices
        assert notice["reason"] == "app_changed"

        # 같은 영수증의 알림은 한 번만 outbox에 들어간다(asset 재실행·다음 날 실행).
        for _ in range(2):
            await db.execute(
                sql.RETENTION_NOTICE_INSERT_SQL,
                {
                    "category": "retention_approval_revoked",
                    "payload": json.dumps(notice, ensure_ascii=False),
                    "run_id": notice["retention_run_id"],
                },
            )
        await db.commit()
        outbox = (
            await db.execute(
                text(
                    "SELECT category, recipient, payload ->> 'audience' AS audience, status "
                    "FROM ops_console.ops_outbox WHERE channel = 'telegram'"
                )
            )
        ).all()
        assert [tuple(row) for row in outbox] == [
            ("retention_approval_revoked", "admin", "admin", "pending")
        ]

        # 재승인하면 승인 대기가 끝난다(승인 시각 뒤 dry-run이 없다).
        await db.execute(
            text(
                "UPDATE app.retention_runs SET status = 'approved', approved_by_user_id = :admin, "
                "approved_at = now() WHERE trigger = 'schedule' AND schedule_date = :today"
            ),
            {"admin": admin, "today": today},
        )
        await db.commit()
        reapproved = await _watch(db, now=now)
        assert reapproved.metadata["scheduled_retention_armed"] is True
        assert reapproved.alarm is None


async def test_two_pending_days_do_not_alarm_yet(session_factory: Any) -> None:
    now = datetime.now(UTC)
    today = _today()
    async with session_factory() as db:
        for days_ago in (1, 0):
            await _run(
                db,
                mode="dry_run",
                scope="all",
                status="dry_run",
                created_at=now - timedelta(days=days_ago, minutes=1),
                schedule_date=today - timedelta(days=days_ago),
            )
        await db.commit()
        result = await _watch(db, now=now)
    assert result.metadata["scheduled_retention_pending_dry_run_days"] == 2
    assert result.alarm is None
    assert result.notices == ()


async def test_worker_stall_without_approval_alarms(session_factory: Any) -> None:
    """승인이 없어도 worker는 매일 dry-run을 남긴다 — 마지막 영수증 뒤 2일이면 경보(운영 재리뷰)."""
    now = datetime.now(UTC)
    today = _today()
    async with session_factory() as db:
        empty = await _watch(db, now=now)
        assert empty.alarm is not None and "하나도 없다" in empty.alarm
        await _run(
            db,
            mode="dry_run",
            scope="all",
            status="dry_run",
            created_at=now - timedelta(days=2, minutes=1),
            schedule_date=today - timedelta(days=2),
        )
        await db.commit()
        stalled = await _watch(db, now=now)
    assert stalled.metadata["scheduled_retention_armed"] is False
    assert stalled.alarm is not None and "뒤로 없다" in stalled.alarm
