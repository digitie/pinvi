"""위치 감사 대기열(`location_audit_outbox`)의 처리 끝난 행은 원본과 같은 기한에 지우고, 처리하지 못한 행은 남긴다(ADR-083)."""

from __future__ import annotations

import asyncio
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

import pytest
from sqlalchemy import select, text

from app.api.v1.admin.audit import _is_location_window_broken
from app.models.attachment import CuratedPlanAttachment
from app.models.audit import LocationAccessLog, LocationAuditOutbox
from app.models.storage_lifecycle import AttachmentGcObject
from app.services import admin_retention, record_retention, retention_scheduler
from app.services import attachment_retention as gc
from app.services.admin_retention import (
    RetentionPrecheckError,
    approve_scheduled_dry_run,
    finalize_location_outbox_purge,
)
from app.services.location_audit import drain_location_audit_outbox, previous_content_hash
from tests.integration.test_attachment_retention import _file
from tests.integration.test_pois_reorder import _add_poi, _make_trip
from tests.integration.test_privacy_retention_guard import (
    PHRASE,
    _dry_run,
    _manual_execute,
    _switches,
    _user,
)
from tests.integration.test_trips_api import _attachment_payload

pytestmark = pytest.mark.asyncio


async def _queue(session_factory: Any, user_id: uuid.UUID, *days_ago: int) -> None:
    now = datetime.now(UTC)
    async with session_factory() as db:
        for days in days_ago:
            db.add(
                LocationAuditOutbox(
                    user_id=user_id,
                    occurred_at=now - timedelta(days=days),
                    endpoint="/geo/reverse",
                    purpose="nearby_attractions",
                    lat=Decimal("37.500000"),
                    lng=Decimal("127.000000"),
                    request_id=uuid.uuid4(),
                    ip_hash="d" * 64,
                )
            )
            await db.flush()  # outbox_id가 넘긴 순서를 따르게 한다
        await db.commit()


async def _drain(session_factory: Any) -> int:
    async with session_factory() as db:
        return await drain_location_audit_outbox(db)


async def _queue_ages(session_factory: Any) -> list[tuple[int, bool]]:
    """남은 대기열 행의 (지난 날수, 처리 여부)."""
    now = datetime.now(UTC)
    async with session_factory() as db:
        rows = await db.scalars(select(LocationAuditOutbox).order_by(LocationAuditOutbox.outbox_id))
        return [((now - row.occurred_at).days, row.processed_at is not None) for row in rows]


async def test_only_processed_rows_past_the_deadline_are_deleted(
    client: Any, session_factory: Any, auth_cookies: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """화면의 건수, dry-run 건수, 실제로 지운 건수가 같고, 원본의 체인 검증은 그대로 통과한다."""
    _switches(monkeypatch, auto=False)
    admin = await _user(session_factory, roles=["user", "admin"])
    member = await _user(session_factory)
    await _queue(session_factory, member, 400, 10, 200, 3)
    assert await _drain(session_factory) == 4
    await _queue(session_factory, member, 1)  # 아직 처리하지 않은 행
    async with session_factory() as db:
        newest = await db.scalar(
            select(LocationAccessLog.content_hash)
            .order_by(LocationAccessLog.log_id.desc())
            .limit(1)
        )

    cookies = auth_cookies(str(admin))
    summary = (await client.get("/admin/retention/summary", cookies=cookies)).json()["data"]
    assert summary["record_retention"]["expired_location_outbox"] == 2
    assert summary["location_log_archive"]["pending_outbox_total"] == 1
    assert summary["location_log_archive"]["oldest_pending_outbox_at"] is not None

    dry = await _dry_run(session_factory, admin, "location")
    assert dry.candidate_snapshot["record_retention"]["expired_location_outbox"] == 2
    response = await client.post(
        "/admin/retention/execute",
        json={
            "scope": "location",
            "access_reason": "대기열 정리",
            "dry_run_id": str(dry.run_id),
            "confirm_phrase": f"{PHRASE} {str(dry.run_id)[:8]}",
        },
        cookies=cookies,
    )
    assert response.status_code == 200, response.text
    result = response.json()["data"]["result"]
    assert result["location"]["archive_rows_purged"] == 2
    assert result["location"]["outbox_rows_deleted"] == 2
    assert "outbox_error" not in result["location"]
    assert await _queue_ages(session_factory) == [(10, True), (3, True), (1, False)]

    async with session_factory() as db:
        assert await previous_content_hash(db) == newest
        rows = list(
            await db.scalars(select(LocationAccessLog).order_by(LocationAccessLog.log_id.desc()))
        )
        assert len(rows) == 2
        assert not await _is_location_window_broken(db, rows)
    # 남겨 둔 행도 뒤이어 체인에 들어간다
    assert await _drain(session_factory) == 1
    async with session_factory() as db:
        rows = list(
            await db.scalars(select(LocationAccessLog).order_by(LocationAccessLog.log_id.desc()))
        )
        assert rows[0].prev_hash == newest
        assert not await _is_location_window_broken(db, rows)


async def test_unprocessed_rows_are_kept_however_old(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _switches(monkeypatch, auto=False)
    admin = await _user(session_factory, roles=["user", "admin"])
    member = await _user(session_factory)
    await _queue(session_factory, member, 400)
    assert await _drain(session_factory) == 1
    await _queue(session_factory, member, 500)
    async with session_factory() as db:
        deleted = [
            count
            async for count in record_retention.purge_processed_location_outbox(
                db, now=datetime.now(UTC)
            )
        ]
        # 확정은 호출자가 한다
        await db.commit()
    assert deleted == [1]
    assert await _queue_ages(session_factory) == [(500, False)]
    # 기한이 지난 미처리 행이 있으면 위치 파기 전체가 멈추고 대기열도 그대로다
    dry = await _dry_run(session_factory, admin, "location")
    archive = dry.candidate_snapshot["location_log_archive"]
    assert archive["pending_outbox_before_cutoff"] == 1
    with pytest.raises(RetentionPrecheckError):
        await _manual_execute(session_factory, admin, dry, "location")
    assert await _queue_ages(session_factory) == [(500, False)]


async def test_deletion_is_batched_and_resumes_after_a_failure(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _switches(monkeypatch, auto=False)
    monkeypatch.setattr(record_retention, "LOCATION_OUTBOX_PURGE_BATCH_SIZE", 2)
    admin = await _user(session_factory, roles=["user", "admin"])
    member = await _user(session_factory)
    await _queue(session_factory, member, 300, 5, 290, 280, 270, 260)
    assert await _drain(session_factory) == 6
    run = await _manual_execute(
        session_factory, admin, await _dry_run(session_factory, admin, "location"), "location"
    )
    # 원본 파기만 확정된 상태 — 대기열은 후속 단계가 지운다
    assert len(await _queue_ages(session_factory)) == 6

    real = record_retention.purge_processed_location_outbox

    async def _breaks_after_first(db: Any, *, now: datetime) -> AsyncIterator[int]:
        async for deleted in real(db, now=now):
            yield deleted
            raise RuntimeError("연결 끊김")

    with monkeypatch.context() as patch:
        patch.setattr(admin_retention, "purge_processed_location_outbox", _breaks_after_first)
        async with session_factory() as db:
            broken = await finalize_location_outbox_purge(db, run=run)
    assert broken.status == "completed"
    assert broken.result["location"]["outbox_rows_deleted"] == 2
    assert broken.result["location"]["outbox_error"] == "RuntimeError"
    assert broken.result["location"]["archive_rows_purged"] == 5
    assert broken.result["destroyed_total"] == run.result["destroyed_total"] + 2
    assert [age for age, _ in await _queue_ages(session_factory)] == [5, 280, 270, 260]

    # 한 실행의 묶음 상한에 닿으면 멈추고, 다음 실행이 남은 것을 지운다
    monkeypatch.setattr(record_retention, "LOCATION_OUTBOX_PURGE_MAX_BATCHES", 1)
    async with session_factory() as db:
        capped = await finalize_location_outbox_purge(db, run=run)
    assert capped.result["location"]["outbox_rows_deleted"] == 2
    async with session_factory() as db:
        last = await finalize_location_outbox_purge(db, run=run)
    assert last.result["location"]["outbox_rows_deleted"] == 1
    assert "outbox_error" not in last.result["location"]
    assert await _queue_ages(session_factory) == [(5, True)]


async def test_deleted_count_is_recorded_when_the_process_stops(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _switches(monkeypatch, auto=False)
    monkeypatch.setattr(record_retention, "LOCATION_OUTBOX_PURGE_BATCH_SIZE", 2)
    admin = await _user(session_factory, roles=["user", "admin"])
    member = await _user(session_factory)
    await _queue(session_factory, member, 300, 290, 280, 270)
    assert await _drain(session_factory) == 4
    run = await _manual_execute(
        session_factory, admin, await _dry_run(session_factory, admin, "location"), "location"
    )
    real = record_retention.purge_processed_location_outbox

    async def _stopped(db: Any, *, now: datetime) -> AsyncIterator[int]:
        async for deleted in real(db, now=now):
            yield deleted
            raise asyncio.CancelledError

    monkeypatch.setattr(admin_retention, "purge_processed_location_outbox", _stopped)
    async with session_factory() as db:
        with pytest.raises(asyncio.CancelledError):
            await finalize_location_outbox_purge(db, run=run)
    assert len(await _queue_ages(session_factory)) == 2
    async with session_factory() as db:
        result = await db.scalar(
            text("SELECT result FROM app.retention_runs WHERE run_id = :run_id"),
            {"run_id": run.run_id},
        )
    assert result["location"]["outbox_rows_deleted"] == 2
    assert result["destroyed_total"] == run.result["destroyed_total"] + 2


async def test_deleted_count_survives_a_failed_final_record(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _switches(monkeypatch, auto=False)
    admin = await _user(session_factory, roles=["user", "admin"])
    member = await _user(session_factory)
    await _queue(session_factory, member, 300, 290)
    assert await _drain(session_factory) == 2
    run = await _manual_execute(
        session_factory, admin, await _dry_run(session_factory, admin, "location"), "location"
    )

    async def _unrecorded(_db: Any, *, run: Any, updates: Any) -> Any:
        return run

    async with session_factory() as db:
        with monkeypatch.context() as patch:
            patch.setattr(admin_retention, "patch_retention_run_result", _unrecorded)
            finalized = await finalize_location_outbox_purge(db, run=run)
        # 예약 실행은 이어서 다른 결과를 더한다
        patched = await admin_retention.patch_retention_run_result(
            db, run=finalized, updates={"approval_run_id": "x"}
        )
    assert patched.result["approval_run_id"] == "x"
    assert patched.result["location"]["outbox_rows_deleted"] == 2
    assert patched.result["destroyed_total"] == run.result["destroyed_total"] + 2


async def test_nothing_is_deleted_before_approval_and_the_wait(
    client: Any,
    verified_user: Any,
    session_factory: Any,
    auth_cookies: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """유예가 없는 첨부(따로 지운 것, 지운 장소의 것)와 대기열은 승인하고 기다린 뒤에만 지운다."""
    _switches(monkeypatch)
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    trip = await _make_trip(client, cookies)
    single = await _file(client, cookies, user_id, trip)
    gone = await client.delete(
        f"/trips/{trip}/attachments/{single['attachment_id']}", cookies=cookies
    )
    assert gone.status_code == 204, gone.text
    poi = await _add_poi(client, cookies, trip, sort_order="a0", feature_id=None)
    uploaded = await client.post(
        f"/trips/{trip}/pois/{poi['attachment_id']}/attachments",
        json=_attachment_payload(user_id, byte_size=60, purpose="poi_attachment"),
        cookies=cookies,
    )
    assert uploaded.status_code == 201, uploaded.text
    gone = await client.delete(f"/trips/{trip}/pois/{poi['attachment_id']}", cookies=cookies)
    assert gone.status_code == 204, gone.text
    keys = {single["storage_key"], uploaded.json()["data"]["storage_key"]}
    await _queue(session_factory, uuid.UUID(user_id), 400)
    assert await _drain(session_factory) == 1

    removed: list[str] = []

    async def _delete(bucket: str, key: str) -> None:
        removed.append(key)

    monkeypatch.setattr(gc, "delete_attachment_object", _delete)

    async def _untouched() -> None:
        assert removed == []
        assert len(await _queue_ages(session_factory)) == 1
        async with session_factory() as db:
            assert await db.scalar(select(AttachmentGcObject.storage_key).limit(1)) is None
            purged = await db.scalars(
                select(CuratedPlanAttachment.attachment_id).where(
                    CuratedPlanAttachment.purged_at.is_not(None)
                )
            )
            assert list(purged) == []
            executed = await db.scalar(
                text("SELECT count(*) FROM app.retention_runs WHERE mode = 'execute'")
            )
            assert executed == 0

    run = retention_scheduler.run_scheduled_retention
    # KST 정오에 돌린 것으로 본다 — 자정 근처에 시험해도 날짜가 어긋나지 않는다
    day1 = datetime.now(UTC).replace(hour=3, minute=0, second=0, microsecond=0)
    day2 = day1 + timedelta(days=1)
    for day in (day1, day2):
        assert await run(session_factory, now=day) == "dry_run"
        await _untouched()

    admin = await _user(session_factory, roles=["user", "admin"])
    async with session_factory() as db:
        latest = (
            await db.execute(
                text(
                    "SELECT run_id, candidate_snapshot FROM app.retention_runs "
                    "ORDER BY schedule_date DESC LIMIT 1"
                )
            )
        ).one()
        assert latest.candidate_snapshot["trash_purge"]["eligible_attachments"] == 2
        assert latest.candidate_snapshot["record_retention"]["expired_location_outbox"] == 1
        await approve_scheduled_dry_run(db, run_id=latest.run_id, approver_user_id=admin)
        # 예약 실행의 시계(day2)에 맞춰 승인 시각을 옮긴다
        await db.execute(
            text("UPDATE app.retention_runs SET approved_at = :at WHERE run_id = :r"),
            {"at": day2, "r": latest.run_id},
        )
        await db.commit()

    # 날짜가 바뀌었어도 승인 뒤 24시간이 되기 전에는 기다린다
    assert await run(session_factory, now=day2 + timedelta(hours=23, minutes=59)) == "waiting"
    await _untouched()
    assert await run(session_factory, now=day2 + timedelta(hours=24, minutes=1)) == "executed"
    assert set(removed) == keys
    assert await _queue_ages(session_factory) == []
