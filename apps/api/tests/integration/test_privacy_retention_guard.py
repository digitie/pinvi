"""파기 안전 게이트(ADR-083 재리뷰) — 스냅샷 = 실제, 승인 신선도·무효화, 범위 급증, 수동 실행 게이트, 보류, downgrade."""

from __future__ import annotations

import os
import subprocess
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy import text

from app.core.config import settings
from app.models.email_queue import EmailQueue
from app.models.user import User
from app.services import retention_scheduler
from app.services.admin_retention import (
    RetentionApprovalError,
    RetentionScopeGrewError,
    approve_scheduled_dry_run,
    create_retention_dry_run,
    execute_retention,
    kst_date,
)
from app.services.location_audit import append_location_log

pytestmark = pytest.mark.asyncio

API_DIR = Path(__file__).resolve().parents[2]
PHRASE = "EXECUTE RETENTION"


async def _user(
    session_factory: Any,
    *,
    status: str = "active",
    deleted_days_ago: int | None = None,
    roles: list[str] | None = None,
) -> uuid.UUID:
    now = datetime.now(UTC)
    async with session_factory() as db:
        user = User(
            email=f"guard_{uuid.uuid4().hex[:10]}@pinvi.test",
            password_hash="x",
            nickname="회원",
            status=status,
            roles=roles or ["user"],
            is_active=status == "active",
            deleted_at=None if deleted_days_ago is None else now - timedelta(days=deleted_days_ago),
            email_verified_at=now,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return user.user_id


async def _trip(db: Any, owner: uuid.UUID, *, deleted_days_ago: int | None = None) -> uuid.UUID:
    return (
        await db.execute(
            text(
                "INSERT INTO app.trips (owner_user_id, title, deleted_at) VALUES (:owner, '여행', "
                "CASE WHEN CAST(:days AS int) IS NULL THEN NULL "
                "ELSE now() - make_interval(days => CAST(:days AS int)) END) RETURNING trip_id"
            ),
            {"owner": owner, "days": deleted_days_ago},
        )
    ).scalar_one()


async def _member(db: Any, trip_id: uuid.UUID, user_id: uuid.UUID, role: str = "editor") -> None:
    await db.execute(
        text(
            "INSERT INTO app.trip_companions (trip_id, user_id, role, joined_at) "
            "VALUES (:trip, :user, :role, now() - interval '3 days')"
        ),
        {"trip": trip_id, "user": user_id, "role": role},
    )


def _switches(monkeypatch: pytest.MonkeyPatch, *, auto: bool = True) -> None:
    monkeypatch.setattr(settings, "pinvi_retention_execute_enabled", True, raising=False)
    monkeypatch.setattr(settings, "pinvi_retention_auto_execute_enabled", auto, raising=False)
    monkeypatch.setattr(settings, "pinvi_retention_auto_execute_hour_kst", 0, raising=False)
    monkeypatch.setattr(settings, "pinvi_retention_auto_execute_minute_kst", 0, raising=False)


async def _dry_run(session_factory: Any, actor: uuid.UUID | None, scope: str = "all") -> Any:
    async with session_factory() as db:
        run = await create_retention_dry_run(
            db,
            actor_user_id=actor,
            scope=scope,  # type: ignore[arg-type]
            access_reason="guard",
            trigger="admin" if actor is not None else "schedule",
            schedule_date=None if actor is not None else kst_date(datetime.now(UTC)),
        )
        await db.commit()
    return run


async def _manual_execute(session_factory: Any, actor: uuid.UUID, dry_run: Any, scope: str) -> Any:
    async with session_factory() as db:
        run, _ = await execute_retention(
            db,
            actor_user_id=actor,
            scope=scope,  # type: ignore[arg-type]
            access_reason="guard",
            confirm_phrase=f"{PHRASE} {str(dry_run.run_id)[:8]}",
            dry_run_id=dry_run.run_id,
        )
        await db.commit()
    return run


async def _seed_everything(session_factory: Any) -> None:
    """메일·동의·DSR·탈퇴 여행·위치·사용자가 버린 여행이 모두 기한을 넘긴 상태."""
    now = datetime.now(UTC)
    gone = await _user(session_factory, status="deleted", deleted_days_ago=365 * 3 + 40)
    withdrawn = await _user(session_factory, status="pending_delete", deleted_days_ago=40)
    heir = await _user(session_factory)
    active = await _user(session_factory)
    async with session_factory() as db:
        await _trip(db, withdrawn)  # 단독 → 휴지통
        shared = await _trip(db, withdrawn)
        await _member(db, shared, heir)  # → 이전
        await _trip(db, active, deleted_days_ago=40)  # 이용자가 버린 여행 → 휴지통 영구 삭제
        for days in (40, 2):
            stamp = now - timedelta(days=days)
            db.add(
                EmailQueue(
                    to_email=f"m{days}@pinvi.test",
                    template="reset_password",
                    subject="s",
                    payload={"reset_url": "https://x/?token=t"},
                    status="sent",
                    scheduled_at=stamp,
                    sent_at=stamp,
                    created_at=stamp,
                    updated_at=stamp,
                )
            )
        await db.execute(
            text(
                "INSERT INTO app.user_consent_events (user_id, consent_type, version, event, source, "
                "occurred_at) VALUES (:u, 'tos', 'v1.0', 'agreed', 'register', now() - interval '400 days')"
            ),
            {"u": gone},
        )
        await db.execute(
            text(
                "INSERT INTO app.dsr_requests (request_type, status, request_summary, "
                "requester_email_hash, requester_email_masked, completed_at) VALUES ('access', "
                "'completed', '열람', :h, 'a***@pinvi.test', now() - interval '1200 days')"
            ),
            {"h": uuid.uuid4().hex},
        )
        await db.execute(
            text(
                "INSERT INTO app.admin_auth_events (event_type, outcome, occurred_at) "
                "SELECT 'login', 'succeeded', now() - make_interval(days => d) "
                "FROM unnest(ARRAY[500, 400, 5]) AS d"
            )
        )
        for days in (300, 250, 5):
            await append_location_log(
                db,
                user_id=active,
                endpoint="/geo/reverse",
                purpose="nearby_attractions",
                lat=Decimal("37.500000"),
                lng=Decimal("127.000000"),
                request_id=uuid.uuid4(),
                ip_hash="f" * 64,
                occurred_at=now - timedelta(days=days),
                commit=False,
            )
        await db.commit()


_RECORD_TO_RESULT = {
    "withdrawn_trips_to_transfer": ("withdrawn_content", "trips_transferred"),
    "withdrawn_trips_to_trash": ("withdrawn_content", "trips_trashed"),
    "withdrawn_memberships": ("withdrawn_content", "memberships_removed"),
    "withdrawn_comments": ("withdrawn_content", "comments_anonymized"),
    "withdrawn_share_links": ("withdrawn_content", "share_links_revoked"),
    "withdrawn_mcp_tokens": ("withdrawn_content", "mcp_tokens_revoked"),
    "withdrawn_car_connections": ("withdrawn_content", "car_connections_deleted"),
    "expired_email_queue": ("records", "email_queue_deleted"),
    "email_token_payloads": ("records", "email_token_links_removed"),
    "expired_consent_events": ("records", "consent_events_deleted"),
    "expired_user_consents": ("records", "user_consents_deleted"),
    "expired_dsr_requests": ("records", "dsr_requests_deleted"),
    "expired_admin_auth_events": ("records", "admin_auth_events_deleted"),
}


async def test_dry_run_counts_equal_what_execution_destroys(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """dry-run 스냅샷의 건수가 실제 실행이 지우는 건수와 같다(메일·동의·DSR·여행·위치·휴지통)."""
    _switches(monkeypatch, auto=False)
    admin = await _user(session_factory, roles=["user", "admin"])
    await _seed_everything(session_factory)
    dry = await _dry_run(session_factory, admin)
    snap = dry.candidate_snapshot
    record = snap["record_retention"]
    assert record["expired_location_archive"] == 2  # 원본 2건(아카이브 이동 전)도 센다
    assert record["email_token_payloads"] == 1  # 같은 실행에서 지울 행은 링크 제거에 세지 않는다
    assert record["expired_admin_auth_events"] == 2
    assert snap["trash_purge"]["expired_trips"] == 1

    pii_dry = await _dry_run(session_factory, admin, "pii")
    pii_run = await _manual_execute(session_factory, admin, pii_dry, "pii")
    for key, (section, result_key) in _RECORD_TO_RESULT.items():
        assert record[key] == pii_run.result[section][result_key], key
    assert (
        snap["pii_retention"]["deleted_user_pii_candidates"]
        == pii_run.result["pii"]["anonymized_users"]
    )

    location_dry = await _dry_run(session_factory, admin, "location")
    location_run = await _manual_execute(session_factory, admin, location_dry, "location")
    assert (
        location_run.result["location"]["archive_rows_purged"] == record["expired_location_archive"]
    )

    from app.services.attachment_retention import execute_attachment_retention

    async with session_factory() as db:
        drained = await execute_attachment_retention(db)
    assert drained["trips_deleted"] == snap["trash_purge"]["expired_trips"]


async def test_manual_execute_requires_a_fresh_same_scope_dry_run_and_bound_phrase(
    client: Any, session_factory: Any, auth_cookies: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _switches(monkeypatch, auto=False)
    cpo = await _user(session_factory, roles=["user", "cpo"])
    dry = await _dry_run(session_factory, cpo, "pii")
    cookies = auth_cookies(str(cpo))
    body = {"scope": "pii", "access_reason": "수동", "dry_run_id": str(dry.run_id)}
    # 설정 문구만으로는 안 된다 — dry-run id 앞 8자리가 들어가야 한다
    plain = await client.post(
        "/admin/retention/execute", json={**body, "confirm_phrase": PHRASE}, cookies=cookies
    )
    assert plain.status_code == 422, plain.text
    # 범위가 다른 dry-run
    other = await client.post(
        "/admin/retention/execute",
        json={**body, "scope": "location", "confirm_phrase": f"{PHRASE} {str(dry.run_id)[:8]}"},
        cookies=cookies,
    )
    assert other.status_code == 409 and other.json()["error"]["code"] == "RETENTION_DRY_RUN_INVALID"
    # 24시간 지난 dry-run
    async with session_factory() as db:
        await db.execute(
            text(
                "UPDATE app.retention_runs SET created_at = now() - interval '25 hours' "
                "WHERE run_id = :r"
            ),
            {"r": dry.run_id},
        )
        await db.commit()
    stale = await client.post(
        "/admin/retention/execute",
        json={**body, "confirm_phrase": f"{PHRASE} {str(dry.run_id)[:8]}"},
        cookies=cookies,
    )
    assert stale.status_code == 409 and stale.json()["error"]["code"] == "RETENTION_DRY_RUN_INVALID"
    # dry-run id 없는 요청은 스키마가 거부한다
    missing = await client.post(
        "/admin/retention/execute",
        json={"scope": "pii", "access_reason": "수동", "confirm_phrase": PHRASE},
        cookies=cookies,
    )
    assert missing.status_code == 422


async def test_manual_execute_refuses_when_scope_grew_since_dry_run(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _switches(monkeypatch, auto=False)
    admin = await _user(session_factory, roles=["user", "admin"])
    dry = await _dry_run(session_factory, admin, "pii")
    old = datetime.now(UTC) - timedelta(days=40)
    async with session_factory() as db:
        for index in range(101):
            db.add(
                EmailQueue(
                    to_email=f"bulk{index}@pinvi.test",
                    template="trip_invite",
                    subject="s",
                    payload={},
                    status="failed",
                    scheduled_at=old,
                    created_at=old,
                    updated_at=old,
                )
            )
        await db.commit()
    with pytest.raises(RetentionScopeGrewError) as raised:
        await _manual_execute(session_factory, admin, dry, "pii")
    assert any("expired_email_queue" in item for item in raised.value.grew)
    async with session_factory() as db:
        assert await db.scalar(text("SELECT count(*) FROM app.email_queue")) == 101


async def test_admin_auth_event_growth_does_not_stop_the_run(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    """관리자 로그인 기록은 건수가 아니라 나이로 막는다. 늘어도 다른 범주의 파기는 그대로 한다."""
    _switches(monkeypatch, auto=False)
    admin = await _user(session_factory, roles=["user", "admin"])
    await _seed_everything(session_factory)
    dry = await _dry_run(session_factory, admin, "pii")
    async with session_factory() as db:
        await db.execute(
            text(
                "INSERT INTO app.admin_auth_events (event_type, outcome, occurred_at) "
                "SELECT 'login', 'failed', now() - interval '400 days' FROM generate_series(1, 300)"
            )
        )
        await db.commit()
    run = await _manual_execute(session_factory, admin, dry, "pii")
    assert run.result["records"]["admin_auth_events_deleted"] == 302
    assert run.result["records"]["email_queue_deleted"] == 1
    assert "record_retention.expired_admin_auth_events: 2→302" in caplog.text
    async with session_factory() as db:
        assert await db.scalar(text("SELECT count(*) FROM app.admin_auth_events")) == 1


async def _approved_schedule(
    session_factory: Any, approver: uuid.UUID, *, hours_ago: int = 30
) -> Any:
    dry = await _dry_run(session_factory, None)
    async with session_factory() as db:
        run = await approve_scheduled_dry_run(db, run_id=dry.run_id, approver_user_id=approver)
        await db.execute(
            text(
                "UPDATE app.retention_runs SET approved_at = now() - make_interval(hours => :h) "
                "WHERE run_id = :r"
            ),
            {"h": hours_ago, "r": run.run_id},
        )
        await db.commit()
    return run


async def _approval_state(session_factory: Any, run_id: uuid.UUID) -> tuple[str, str | None]:
    async with session_factory() as db:
        row = (
            await db.execute(
                text(
                    "SELECT status, approval_revoked_reason FROM app.retention_runs WHERE run_id = :r"
                ),
                {"r": run_id},
            )
        ).one()
    return row.status, row.approval_revoked_reason


async def test_approval_rejects_old_or_mismatched_dry_runs(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _switches(monkeypatch)
    admin = await _user(session_factory, roles=["user", "admin"])
    dry = await _dry_run(session_factory, None)
    async with session_factory() as db:
        await db.execute(
            text(
                "UPDATE app.retention_runs SET schedule_date = schedule_date - 2 WHERE run_id = :r"
            ),
            {"r": dry.run_id},
        )
        await db.commit()
    async with session_factory() as db:
        with pytest.raises(RetentionApprovalError, match="older than yesterday"):
            await approve_scheduled_dry_run(db, run_id=dry.run_id, approver_user_id=admin)
    fresh = await _dry_run(session_factory, None)
    monkeypatch.setattr(settings, "pinvi_email_queue_retention_days", 45, raising=False)
    async with session_factory() as db:
        with pytest.raises(RetentionApprovalError, match="period parameters"):
            await approve_scheduled_dry_run(db, run_id=fresh.run_id, approver_user_id=admin)
    monkeypatch.setattr(settings, "pinvi_email_queue_retention_days", 30, raising=False)
    monkeypatch.setattr(settings, "pinvi_retention_auto_execute_enabled", False, raising=False)
    async with session_factory() as db:
        with pytest.raises(RetentionApprovalError, match="must both be enabled"):
            await approve_scheduled_dry_run(db, run_id=fresh.run_id, approver_user_id=admin)


async def test_switch_off_restart_and_receipt_gap_and_role_loss_revoke_the_approval(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _switches(monkeypatch)
    admin = await _user(session_factory, roles=["user", "admin"])
    run = retention_scheduler.run_scheduled_retention

    # ① 스위치를 내린 채 기동하면 승인이 무효
    first = await _approved_schedule(session_factory, admin)
    assert await retention_scheduler.revoke_approvals_when_disabled(session_factory) == 1
    assert await _approval_state(session_factory, first.run_id) == ("revoked", "switch_off")

    # ② 승인자 권한 상실 → 다음 실행이 무효로 하고 dry-run만 남긴다
    async with session_factory() as db:
        await db.execute(text("DELETE FROM app.retention_runs"))
        await db.commit()
    second = await _approved_schedule(session_factory, admin)
    async with session_factory() as db:
        await db.execute(
            text(
                "UPDATE app.admin_accounts SET roles = ARRAY['operator']::varchar[] "
                "WHERE admin_id = :u"
            ),
            {"u": admin},
        )
        await db.commit()
    tomorrow = datetime.now(UTC) + timedelta(days=1)
    assert await run(session_factory, now=tomorrow) == "dry_run"
    assert await _approval_state(session_factory, second.run_id) == (
        "revoked",
        "approver_lost_role",
    )

    # ③ 예약 영수증 공백(하루 넘게) → 무효
    async with session_factory() as db:
        await db.execute(
            text(
                "UPDATE app.admin_accounts SET roles = ARRAY['admin']::varchar[] WHERE admin_id = :u"
            ),
            {"u": admin},
        )
        await db.execute(text("DELETE FROM app.retention_runs"))
        await db.commit()
    third = await _approved_schedule(session_factory, admin)
    later = datetime.now(UTC) + timedelta(days=4)
    assert await run(session_factory, now=later) == "dry_run"
    assert await _approval_state(session_factory, third.run_id) == ("revoked", "receipt_gap")


async def test_deploy_that_changes_destructive_code_revokes_the_approval(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """파기 코드가 바뀐 배포(승인 지문의 코드 해시가 다름) 뒤 첫 예약 실행은 지우지 않고 승인을 무효로 한다."""
    from app.services import retention_guard

    _switches(monkeypatch)
    admin = await _user(session_factory, roles=["user", "admin"])
    approved = await _approved_schedule(session_factory, admin)
    monkeypatch.setattr(retention_guard, "retention_logic_digest", lambda: "0" * 64)
    tomorrow = datetime.now(UTC) + timedelta(days=1)
    assert await retention_scheduler.run_scheduled_retention(session_factory, now=tomorrow) == (
        "dry_run"
    )
    assert await _approval_state(session_factory, approved.run_id) == ("revoked", "app_changed")


async def test_manual_execute_and_approval_refuse_a_dry_run_with_another_fingerprint(
    client: Any, session_factory: Any, auth_cookies: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """파기 코드가 바뀐 이미지는 예전 이미지가 만든 dry-run으로 실행·승인하지 않는다(409)."""
    from app.services import retention_guard

    _switches(monkeypatch)
    cpo = await _user(session_factory, roles=["user", "cpo"])
    cookies = auth_cookies(str(cpo))
    manual = await _dry_run(session_factory, cpo, "pii")
    scheduled = await _dry_run(session_factory, None)
    monkeypatch.setattr(retention_guard, "retention_logic_digest", lambda: "0" * 64)

    executed = await client.post(
        "/admin/retention/execute",
        json={
            "scope": "pii",
            "access_reason": "수동",
            "dry_run_id": str(manual.run_id),
            "confirm_phrase": f"{PHRASE} {str(manual.run_id)[:8]}",
        },
        cookies=cookies,
    )
    assert executed.status_code == 409, executed.text
    assert executed.json()["error"]["code"] == "RETENTION_DRY_RUN_INVALID"

    approved = await client.post(
        f"/admin/retention/runs/{scheduled.run_id}/approve",
        json={"access_reason": "승인"},
        cookies=cookies,
    )
    assert approved.status_code == 409, approved.text
    assert approved.json()["error"]["code"] == "RETENTION_APPROVAL_INVALID"
    async with session_factory() as db:
        done = await db.scalar(
            text(
                "SELECT count(*) FROM app.retention_runs "
                "WHERE (mode = 'execute' AND status = 'completed') OR status = 'approved'"
            )
        )
    # 아무것도 실행·승인되지 않았다
    assert done == 0


async def test_scheduler_requires_reapproval_when_scope_grew(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _switches(monkeypatch)
    admin = await _user(session_factory, roles=["user", "admin"])
    approval = await _approved_schedule(session_factory, admin)
    old = datetime.now(UTC) - timedelta(days=40)
    async with session_factory() as db:
        for index in range(150):
            db.add(
                EmailQueue(
                    to_email=f"grow{index}@pinvi.test",
                    template="trip_invite",
                    subject="s",
                    payload={},
                    status="failed",
                    scheduled_at=old,
                    created_at=old,
                    updated_at=old,
                )
            )
        await db.commit()
    tomorrow = datetime.now(UTC) + timedelta(days=1)
    assert await retention_scheduler.run_scheduled_retention(session_factory, now=tomorrow) == (
        "reapproval_required"
    )
    assert await _approval_state(session_factory, approval.run_id) == ("revoked", "scope_grew")
    async with session_factory() as db:
        assert await db.scalar(text("SELECT count(*) FROM app.email_queue")) == 150
        modes = (
            (
                await db.execute(
                    text(
                        "SELECT mode FROM app.retention_runs WHERE trigger = 'schedule' "
                        "AND schedule_date = :d"
                    ),
                    {"d": kst_date(tomorrow)},
                )
            )
            .scalars()
            .all()
        )
    assert list(modes) == ["dry_run"]


async def test_grace_period_companion_holds_the_trip_and_mutual_withdrawal_trashes_both(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _switches(monkeypatch, auto=False)
    admin = await _user(session_factory, roles=["user", "admin"])
    owner = await _user(session_factory, status="pending_delete", deleted_days_ago=40)
    in_grace = await _user(session_factory, status="pending_delete", deleted_days_ago=5)
    a = await _user(session_factory, status="pending_delete", deleted_days_ago=40)
    b = await _user(session_factory, status="pending_delete", deleted_days_ago=35)
    async with session_factory() as db:
        held = await _trip(db, owner)
        await _member(db, held, in_grace, "co_owner")
        trip_a = await _trip(db, a)
        await _member(db, trip_a, b)
        trip_b = await _trip(db, b)
        await _member(db, trip_b, a)
        await db.commit()
    dry = await _dry_run(session_factory, admin, "pii")
    assert dry.candidate_snapshot["record_retention"]["withdrawn_trips_held"] == 1
    run = await _manual_execute(session_factory, admin, dry, "pii")
    assert run.result["withdrawn_content"]["trips_trashed"] == 2
    async with session_factory() as db:
        state = dict(
            (await db.execute(text("SELECT trip_id, deleted_at IS NOT NULL FROM app.trips"))).all()
        )
    assert state == {held: False, trip_a: True, trip_b: True}


async def test_scheduled_run_drains_user_trashed_trips_for_real(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """예약 실행의 휴지통 정리(실제 `attachment_retention`)가 이용자가 버린 30일 지난 여행을 지운다."""
    _switches(monkeypatch)
    admin = await _user(session_factory, roles=["user", "admin"])
    member = await _user(session_factory)
    async with session_factory() as db:
        await _trip(db, member, deleted_days_ago=31)
        await db.commit()
    approval = await _approved_schedule(session_factory, admin)
    assert approval.candidate_snapshot["trash_purge"]["expired_trips"] == 1
    tomorrow = datetime.now(UTC) + timedelta(days=1)
    assert await retention_scheduler.run_scheduled_retention(session_factory, now=tomorrow) == (
        "executed"
    )
    async with session_factory() as db:
        assert await db.scalar(text("SELECT count(*) FROM app.trips")) == 0
        result = await db.scalar(
            text(
                "SELECT result FROM app.retention_runs WHERE trigger = 'schedule' "
                "AND scope = 'pii' AND mode = 'execute'"
            )
        )
    assert result["attachments"]["trips_deleted"] == 1
    assert result["destroyed_total"] >= 1


async def test_second_location_run_passes_precheck_when_anchor_is_the_predecessor(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _switches(monkeypatch, auto=False)
    admin = await _user(session_factory, roles=["user", "admin"])
    member = await _user(session_factory)
    now = datetime.now(UTC)
    async with session_factory() as db:
        await append_location_log(
            db,
            user_id=member,
            endpoint="/geo/reverse",
            purpose="nearby_attractions",
            lat=Decimal("37.5"),
            lng=Decimal("127.0"),
            request_id=uuid.uuid4(),
            ip_hash="a" * 64,
            occurred_at=now - timedelta(days=300),
            commit=True,
        )
    first = await _manual_execute(
        session_factory, admin, await _dry_run(session_factory, admin, "location"), "location"
    )
    assert first.result["location"]["archive_rows_purged"] == 1
    async with session_factory() as db:
        await append_location_log(
            db,
            user_id=member,
            endpoint="/geo/reverse",
            purpose="nearby_attractions",
            lat=Decimal("37.5"),
            lng=Decimal("127.0"),
            request_id=uuid.uuid4(),
            ip_hash="b" * 64,
            occurred_at=now,
            commit=True,
        )
    second_dry = await _dry_run(session_factory, admin, "location")
    archive = second_dry.candidate_snapshot["location_log_archive"]
    assert archive["chain_bridge_required"] is True
    assert archive["bridge_anchor_matches"] is True
    second = await _manual_execute(session_factory, admin, second_dry, "location")
    assert second.status == "completed"


def _alembic(database_url: str, *args: str) -> subprocess.CompletedProcess[str]:
    env = dict(os.environ)
    env["PINVI_DATABASE_URL"] = database_url
    return subprocess.run(  # noqa: S603
        ["alembic", *args],  # noqa: S607 -- repository venv의 고정 CLI
        cwd=API_DIR,
        env=env,
        check=False,
        capture_output=True,
        text=True,
    )


async def test_0111_downgrade_is_refused_only_after_a_real_purge(
    session_factory: Any, _database_url: str
) -> None:
    admin = await _user(session_factory, roles=["user", "admin"])
    async with session_factory() as db:
        await db.execute(
            text(
                "INSERT INTO app.retention_runs (mode, scope, status, access_reason, actor_user_id, "
                "result) VALUES ('execute', 'all', 'completed', 'nothing', :a, "
                "'{\"destroyed_total\": 0}'::jsonb)"
            ),
            {"a": admin},
        )
        await db.commit()
    down = _alembic(_database_url, "downgrade", "20261127_0110")
    assert down.returncode == 0, down.stderr
    up = _alembic(_database_url, "upgrade", "head")
    assert up.returncode == 0, up.stderr
    async with session_factory() as db:
        await db.execute(
            text(
                "INSERT INTO app.retention_runs (mode, scope, status, access_reason, actor_user_id, "
                "result) VALUES ('execute', 'pii', 'completed', 'purged', :a, "
                "'{\"destroyed_total\": 3}'::jsonb)"
            ),
            {"a": admin},
        )
        await db.commit()
    refused = _alembic(_database_url, "downgrade", "20261127_0110")
    assert refused.returncode != 0
    assert "downgrade 거부" in refused.stderr + refused.stdout
