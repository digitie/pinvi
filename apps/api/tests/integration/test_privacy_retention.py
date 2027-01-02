"""보존기한 파기(ADR-083) — 탈퇴 회원 콘텐츠·메일/동의/DSR 기록·위치 확인자료·예약 실행 승인."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

import pytest
from sqlalchemy import select, text

from app.core.config import settings
from app.models.email_queue import EmailQueue
from app.models.user import User
from app.services import retention_scheduler
from app.services.admin_retention import execute_retention
from app.services.email_service import TOKEN_LINK_REMOVED_MARKER, process_pending_email_batch
from app.services.location_audit import append_location_log, previous_content_hash
from app.services.record_retention import (
    build_record_retention_summary,
    execute_record_retention,
    record_retention_params,
)

pytestmark = pytest.mark.asyncio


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
            email=f"ret_{uuid.uuid4().hex[:10]}@pinvi.test",
            password_hash="x",
            nickname="회원",
            map_recommendations={"selected": ["tourism100"], "active": True},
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


async def _trip(db: Any, owner: uuid.UUID, title: str) -> uuid.UUID:
    return (
        await db.execute(
            text(
                "INSERT INTO app.trips (owner_user_id, title) VALUES (:owner, :title) "
                "RETURNING trip_id"
            ),
            {"owner": owner, "title": title},
        )
    ).scalar_one()


async def _companion(
    db: Any, trip_id: uuid.UUID, user_id: uuid.UUID, role: str, *, joined_days_ago: int = 10
) -> None:
    await db.execute(
        text(
            "INSERT INTO app.trip_companions (trip_id, user_id, role, joined_at) "
            "VALUES (:trip, :user, :role, now() - make_interval(days => :days))"
        ),
        {"trip": trip_id, "user": user_id, "role": role, "days": joined_days_ago},
    )


def _enable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "pinvi_retention_execute_enabled", True, raising=False)


async def _execute(session_factory: Any, *, scope: str, actor: uuid.UUID | None) -> Any:
    async with session_factory() as db:
        run, _ = await execute_retention(
            db,
            actor_user_id=None,
            scope=scope,  # type: ignore[arg-type]
            access_reason="ADR-083 test",
            confirm_phrase=None,
            trigger="schedule",
            schedule_date=datetime.now(UTC).date(),
            audit_actor_user_id=actor,
        )
        await db.commit()
    return run


async def test_link_members_are_excluded_from_inheritance_and_grace_hold(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.models.companion import TripCompanion
    from app.models.trip import Trip

    _enable(monkeypatch)
    admin = await _user(session_factory, roles=["user", "admin"])
    withdrawn = await _user(session_factory, status="pending_delete", deleted_days_ago=31)
    recent = await _user(session_factory, status="pending_delete", deleted_days_ago=5)
    editor = await _user(session_factory)
    viewer = await _user(session_factory)
    async with session_factory() as db:
        mixed = await _trip(db, withdrawn, "이메일 동행과 링크 동행")
        links_only = await _trip(db, withdrawn, "링크로만 참여")
        await _companion(db, mixed, viewer, "viewer")
        now = datetime.now(UTC)
        for trip_id, member in ((mixed, editor), (links_only, editor), (links_only, recent)):
            db.add(
                TripCompanion(
                    trip_id=trip_id,
                    user_id=member,
                    role="editor",
                    joined_at=now,
                    invited_at=now,
                    joined_by_link=True,
                )
            )
        await db.commit()

    run = await _execute(session_factory, scope="pii", actor=admin)
    snapshot = run.candidate_snapshot["record_retention"]
    assert snapshot["withdrawn_trips_to_transfer"] == 1
    assert snapshot["withdrawn_trips_to_trash"] == 1
    assert snapshot["withdrawn_trips_held"] == 0
    async with session_factory() as db:
        assert (await db.get(Trip, mixed)).owner_user_id == viewer
        assert (await db.get(Trip, links_only)).deleted_at is not None


async def test_withdrawn_owner_trips_go_to_best_member_and_only_solo_trips_are_trashed(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _enable(monkeypatch)
    admin = await _user(session_factory, roles=["user", "admin"])
    withdrawn = await _user(session_factory, status="pending_delete", deleted_days_ago=31)
    recent = await _user(session_factory, status="pending_delete", deleted_days_ago=5)
    co_owner = await _user(session_factory)
    editor = await _user(session_factory)
    viewer = await _user(session_factory)
    disabled_co_owner = await _user(session_factory, status="disabled")
    disabled_only = await _user(session_factory, status="disabled")
    other = await _user(session_factory)

    async with session_factory() as db:
        solo = await _trip(db, withdrawn, "혼자 여행")
        with_co_owner = await _trip(db, withdrawn, "공동 소유자 있음")
        await _companion(db, with_co_owner, editor, "editor", joined_days_ago=20)
        await _companion(db, with_co_owner, co_owner, "co_owner", joined_days_ago=5)
        editor_only = await _trip(db, withdrawn, "편집자만")
        await _companion(db, editor_only, viewer, "viewer", joined_days_ago=30)
        await _companion(db, editor_only, editor, "editor", joined_days_ago=3)
        active_first = await _trip(db, withdrawn, "비활성 공동 소유자")
        await _companion(db, active_first, disabled_co_owner, "co_owner")
        await _companion(db, active_first, viewer, "viewer")
        inactive_only = await _trip(db, withdrawn, "비활성 동반자만")
        await _companion(db, inactive_only, disabled_only, "editor")
        await db.execute(
            text(
                "INSERT INTO app.trip_share_links (trip_id, token_hash, created_by_user_id) "
                "VALUES (:trip, :hash, :user)"
            ),
            {"trip": with_co_owner, "hash": uuid.uuid4().hex, "user": withdrawn},
        )
        foreign = await _trip(db, other, "남의 여행")
        await _companion(db, foreign, withdrawn, "editor")
        await db.execute(
            text(
                "INSERT INTO app.trip_comments (trip_id, author_user_id, body) "
                "VALUES (:trip, :author, '탈퇴자 댓글')"
            ),
            {"trip": foreign, "author": withdrawn},
        )
        recent_trip = await _trip(db, recent, "유예 중 여행")
        await db.execute(
            text(
                "INSERT INTO app.telegram_targets (user_id, telegram_chat_id, telegram_label) "
                "VALUES (:user, '12345', '내 채팅')"
            ),
            {"user": withdrawn},
        )
        await db.execute(
            text(
                "INSERT INTO app.mcp_tokens (user_id, token_hash, token_prefix, token_suffix, name) "
                "VALUES (:user, 'h', 'p', 's', '토큰')"
            ),
            {"user": withdrawn},
        )
        await db.execute(
            text(
                "INSERT INTO app.car_connections (user_id, connection_id, access_ciphertext, "
                "access_expires_at) SELECT id, gen_random_uuid(), 'x', now() "
                "FROM unnest(ARRAY[CAST(:gone AS uuid), CAST(:kept AS uuid)]) AS id"
            ),
            {"gone": withdrawn, "kept": recent},
        )
        await db.commit()

    started = datetime.now(UTC)
    run = await _execute(session_factory, scope="pii", actor=admin)

    content = run.result["withdrawn_content"]
    assert content["trips_transferred"] == 4
    assert content["trips_trashed"] == 1
    assert content["new_owners_notified"] == 3  # 비활성 상속자에게는 메일을 보내지 않는다
    assert content["share_links_revoked"] == 1
    assert content["memberships_removed"] == 1
    assert content["comments_anonymized"] == 1
    assert content["telegram_targets_removed"] == 1
    assert content["mcp_tokens_revoked"] == 1
    assert content["car_connections_deleted"] == 1
    snapshot = run.candidate_snapshot["record_retention"]
    assert snapshot["withdrawn_users"] == 1
    assert snapshot["withdrawn_trips_to_transfer"] == 4
    assert snapshot["withdrawn_trips_to_inactive_heir"] == 1
    assert snapshot["withdrawn_trips_to_trash"] == 1

    async with session_factory() as db:
        prefs = text("SELECT map_recommendations FROM app.users WHERE user_id = :uid")
        assert await db.scalar(prefs, {"uid": withdrawn}) is None
        assert await db.scalar(prefs, {"uid": recent}) == {
            "selected": ["tourism100"],
            "active": True,
        }
        rows = {
            row.trip_id: row
            for row in (
                await db.execute(
                    text("SELECT trip_id, owner_user_id, deleted_at, status FROM app.trips")
                )
            ).all()
        }
        members = (
            await db.execute(text("SELECT trip_id, user_id, role FROM app.trip_companions"))
        ).all()
        comment_author = await db.scalar(text("SELECT author_user_id FROM app.trip_comments"))
        target = (
            await db.execute(
                text(
                    "SELECT telegram_chat_id, is_enabled, telegram_label FROM app.telegram_targets"
                )
            )
        ).one()
        link_revoked = await db.scalar(text("SELECT revoked_at FROM app.trip_share_links"))
        mails = (
            await db.execute(
                text(
                    "SELECT user_id, template FROM app.email_queue "
                    "WHERE template = 'trip_ownership_transferred'"
                )
            )
        ).all()
        audits = (
            await db.execute(
                text(
                    "SELECT actor_user_id, resource_id FROM app.admin_audit_log "
                    "WHERE action = 'retention.trip_owner_transferred'"
                )
            )
        ).all()

    # 가입을 마친 동반자가 있으면 지우지 않고 넘긴다: 활성 > 역할(co_owner > editor > viewer) > 먼저 합류
    assert rows[with_co_owner].owner_user_id == co_owner
    assert rows[editor_only].owner_user_id == editor
    assert rows[active_first].owner_user_id == viewer
    assert rows[inactive_only].owner_user_id == disabled_only
    for trip_id in (with_co_owner, editor_only, active_first, inactive_only):
        assert rows[trip_id].deleted_at is None
    # 새 소유자의 동반자 행은 사라지고, 다른 동반자의 콘텐츠·자리는 그대로다
    by_trip: dict[uuid.UUID, set[tuple[uuid.UUID, str]]] = {}
    for member in members:
        by_trip.setdefault(member.trip_id, set()).add((member.user_id, member.role))
    assert by_trip[with_co_owner] == {(editor, "editor")}
    assert by_trip[active_first] == {(disabled_co_owner, "co_owner")}
    assert foreign not in by_trip  # 탈퇴자의 동반자 자리는 지운다
    # 진짜 단독 소유 여행만 휴지통 — 지금부터 30일 유예
    assert rows[solo].status == "draft"  # status는 그대로 — 운영자 복구 때 원래 상태로 돌아온다
    assert rows[solo].deleted_at is not None and rows[solo].deleted_at >= started
    assert rows[recent_trip].deleted_at is None  # 유예 중인 탈퇴자는 건드리지 않는다
    assert comment_author is None
    assert target.telegram_chat_id.startswith("deleted:") and target.is_enabled is False
    assert target.telegram_label is None
    assert link_revoked is not None
    assert sorted(m.user_id for m in mails) == sorted([co_owner, editor, viewer])
    assert len(audits) == 4 and {a.actor_user_id for a in audits} == {admin}

    # 같은 날 다시 돌아도 휴지통 여행의 유예가 다시 늘어나지 않는다(이미 휴지통이면 그대로)
    async with session_factory() as db:
        first_deleted_at = await db.scalar(
            text("SELECT deleted_at FROM app.trips WHERE trip_id = :t"), {"t": solo}
        )
    async with session_factory() as db:
        await execute_retention(
            db,
            actor_user_id=admin,
            scope="pii",
            access_reason="again",
            confirm_phrase=settings.pinvi_retention_execute_confirm_phrase,
        )
        await db.commit()
    async with session_factory() as db:
        assert (
            await db.scalar(
                text("SELECT deleted_at FROM app.trips WHERE trip_id = :t"), {"t": solo}
            )
            == first_deleted_at
        )


async def test_record_retention_purges_after_periods_and_keeps_dsr_evidence_mail(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _enable(monkeypatch)
    now = datetime.now(UTC)
    active = await _user(session_factory)
    gone = await _user(session_factory, status="deleted", deleted_days_ago=365 * 3 + 40)

    async with session_factory() as db:
        emails: dict[str, uuid.UUID] = {}
        for to_email, status, age_days, payload, touched_days in (
            ("old@pinvi.test", "sent", 31, {"verify_url": "https://x/verify?token=a"}, 31),
            # updated_at이 최근이어도(토큰 제거 UPDATE·webhook) 마지막 발송·전달 시각 기준으로 지운다
            ("touched@pinvi.test", "delivered", 40, {}, 1),
            ("fresh@pinvi.test", "failed", 2, {"reset_url": "https://x/reset?token=b"}, 2),
            ("pending@pinvi.test", "pending", 90, {"verify_url": "https://x/verify?token=c"}, 90),
            ("dsr@pinvi.test", "sent", 60, {}, 60),
        ):
            stamp = now - timedelta(days=age_days)
            row = EmailQueue(
                to_email=to_email,
                template="reset_password" if "reset_url" in payload else "verify_email",
                subject="s",
                payload=payload,
                status=status,
                scheduled_at=stamp,
                sent_at=None if status in ("pending", "failed") else stamp,
                created_at=stamp,
                updated_at=now - timedelta(days=touched_days),
            )
            db.add(row)
            await db.flush()
            emails[to_email] = row.email_id
        old_event = now - timedelta(days=365 * 3 + 30)
        for user_id, event, occurred in (
            (active, "agreed", old_event - timedelta(days=10)),
            (active, "withdrawn", old_event),
            (gone, "agreed", now - timedelta(days=400)),
        ):
            await db.execute(
                text(
                    "INSERT INTO app.user_consent_events "
                    "(user_id, consent_type, version, event, source, occurred_at) "
                    "VALUES (:u, 'marketing', 'v1.0', :e, 'settings', :at)"
                ),
                {"u": user_id, "e": event, "at": occurred},
            )
        await db.execute(
            text(
                "INSERT INTO app.user_consents (user_id, consent_type, version) "
                "VALUES (:u, 'tos', 'v1.0')"
            ),
            {"u": gone},
        )
        for completed_days_ago, notice in ((365 * 3 + 5, None), (30, emails["dsr@pinvi.test"])):
            await db.execute(
                text(
                    "INSERT INTO app.dsr_requests (request_type, status, request_summary, "
                    "requester_email_hash, requester_email_masked, completed_at, "
                    "result_notice_email_id) "
                    "VALUES ('access', 'completed', '열람', :h, 'a***@pinvi.test', :done, :notice)"
                ),
                {
                    "h": uuid.uuid4().hex,
                    "done": now - timedelta(days=completed_days_ago),
                    "notice": notice,
                },
            )
        for name, age in (("old", timedelta(days=370)), ("kept", timedelta(days=364))):
            await db.execute(
                text(
                    "INSERT INTO app.admin_auth_events (event_type, outcome, username, occurred_at) "
                    "VALUES ('login', 'succeeded', :name, :at)"
                ),
                {"name": name, "at": now - age},
            )
        await db.commit()

    run = await _execute(session_factory, scope="pii", actor=None)

    assert run.result["records"] == {
        "email_token_links_removed": 1,
        "email_queue_deleted": 2,
        "consent_events_deleted": 2,
        "user_consents_deleted": 1,
        "dsr_requests_deleted": 1,
        "admin_auth_events_deleted": 1,
    }
    async with session_factory() as db:
        left = {row.to_email: row for row in (await db.scalars(select(EmailQueue))).all()}
        events = (
            await db.execute(text("SELECT user_id, event FROM app.user_consent_events"))
        ).all()
        dsr_left = await db.scalar(text("SELECT count(*) FROM app.dsr_requests"))
        logins = (await db.scalars(text("SELECT username FROM app.admin_auth_events"))).all()
    assert set(left) == {"fresh@pinvi.test", "pending@pinvi.test", "dsr@pinvi.test"}
    assert "reset_url" not in left["fresh@pinvi.test"].payload
    assert left["fresh@pinvi.test"].payload[TOKEN_LINK_REMOVED_MARKER] is True
    assert "verify_url" in left["pending@pinvi.test"].payload
    assert [(row.user_id, row.event) for row in events] == [(active, "withdrawn")]
    assert dsr_left == 1
    assert logins == ["kept"]


async def test_admin_auth_event_cutoff_is_inclusive_and_never_shorter_than_a_year(
    session_factory: Any,
) -> None:
    """기준 시각과 같은 기록까지 지우고 바로 뒤는 남긴다. 앱의 기준이 틀려도 1년이 안 된 기록은 남는다."""
    now = datetime.now(UTC)
    params = {"now": now, "user_pii_cutoff": now - timedelta(days=30)}
    cutoff = record_retention_params(**params)["admin_auth_event_cutoff"]
    async with session_factory() as db:
        for name, at in (
            ("at", cutoff),
            ("after", cutoff + timedelta(microseconds=1)),
            ("recent", now - timedelta(days=30)),
        ):
            await db.execute(
                text(
                    "INSERT INTO app.admin_auth_events (event_type, outcome, username, occurred_at) "
                    "VALUES ('login', 'failed', :name, :at)"
                ),
                {"name": name, "at": at},
            )
        await db.commit()

        async def left() -> list[str]:
            names = await db.scalars(
                text("SELECT username FROM app.admin_auth_events ORDER BY occurred_at")
            )
            return list(names)

        summary = await build_record_retention_summary(db, **params)
        assert summary.expired_admin_auth_events == 1
        result = await execute_record_retention(db, **params)
        assert result["admin_auth_events_deleted"] == 1
        assert await left() == ["after", "recent"]

        # 앱 시계가 두 해 앞서도 DB 시계로 1년이 안 된 기록은 세지도 지우지도 않는다.
        # "after"는 하루를 더 두느라 남은 것이고 1년은 지났다.
        ahead = {**params, "now": now + timedelta(days=730)}
        summary = await build_record_retention_summary(db, **ahead)
        result = await execute_record_retention(db, **ahead)
        assert summary.expired_admin_auth_events == result["admin_auth_events_deleted"] == 1
        assert await left() == ["recent"]


async def test_location_purge_uses_occurred_at_and_keeps_chain_anchors(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """occurred_at과 log_id 순서가 어긋난 기록(늦게 배수된 행)도 6개월 지난 것만 지우고 체인은 이어진다."""
    _enable(monkeypatch)
    user = await _user(session_factory)
    now = datetime.now(UTC)
    async with session_factory() as db:
        for days in (400, 10, 200):  # log_id 1·2·3 — 2번만 6개월 안
            await append_location_log(
                db,
                user_id=user,
                endpoint="/geo/reverse",
                purpose="nearby_attractions",
                lat=Decimal("37.500000"),
                lng=Decimal("127.000000"),
                request_id=uuid.uuid4(),
                ip_hash="c" * 64,
                occurred_at=now - timedelta(days=days),
                commit=False,
            )
        await db.commit()
        hashes = {
            row.log_id: row
            for row in (
                await db.execute(
                    text(
                        "SELECT log_id, content_hash, prev_hash, occurred_at "
                        "FROM app.location_access_log"
                    )
                )
            ).all()
        }
    ids = sorted(hashes)

    run = await _execute(session_factory, scope="location", actor=None)

    assert run.result["location"]["archived_rows"] == 2
    assert run.result["location"]["archive_rows_purged"] == 2
    async with session_factory() as db:
        remaining = (await db.execute(text("SELECT log_id FROM app.location_access_log"))).all()
        archive_left = await db.scalar(text("SELECT count(*) FROM app.location_access_log_archive"))
        anchors = {
            row.log_id: row.content_hash
            for row in (
                await db.execute(
                    text("SELECT log_id, content_hash FROM app.location_access_log_purge_anchor")
                )
            ).all()
        }
        # 남은 행(2번)의 직전 해시를 앵커에서 찾는다
        before_middle = await previous_content_hash(db, before_log_id=ids[1])
        before_new = await previous_content_hash(db)
    assert [row.log_id for row in remaining] == [ids[1]]
    assert archive_left == 0
    assert anchors == {ids[0]: hashes[ids[0]].content_hash, ids[2]: hashes[ids[2]].content_hash}
    assert before_middle == hashes[ids[1]].prev_hash
    assert before_new == hashes[ids[2]].content_hash

    # 6개월이 안 된 아카이브 행은 파기 GUC를 켜도 DB 트리거가 거부한다
    async with session_factory() as db:
        await db.execute(
            text(
                "INSERT INTO app.location_access_log_archive (log_id, user_id, occurred_at, "
                "endpoint, purpose, lat, lng, request_id, ip_hash, prev_hash, content_hash, "
                "retention_run_id) SELECT log_id, user_id, occurred_at, endpoint, purpose, lat, lng, "
                "request_id, ip_hash, prev_hash, content_hash, :run FROM app.location_access_log"
            ),
            {"run": run.run_id},
        )
        await db.commit()
    async with session_factory() as db:
        await db.execute(
            text("SELECT set_config('app.retention_location_archive_purge_allowed', 'on', true)")
        )
        with pytest.raises(Exception, match="append-only"):
            await db.execute(text("DELETE FROM app.location_access_log_archive"))


async def test_sent_token_email_drops_link_and_cannot_be_resent(
    client: Any, session_factory: Any, auth_cookies: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "pinvi_resend_api_key", "")
    now = datetime.now(UTC)
    async with session_factory() as db:
        db.add(
            EmailQueue(
                to_email="token@pinvi.test",
                subject="Pinvi 이메일 인증",
                template="verify_email",
                payload={"verify_url": "https://pinvi.test/verify?token=x", "user_id": "u"},
                scheduled_at=now,
            )
        )
        await db.commit()
    async with session_factory() as db:
        result = await process_pending_email_batch(db, now=now)
    assert result.sent == 1
    async with session_factory() as db:
        row = await db.scalar(select(EmailQueue).where(EmailQueue.to_email == "token@pinvi.test"))
        assert row is not None
        assert row.payload == {"user_id": "u", TOKEN_LINK_REMOVED_MARKER: True}
        email_id = row.email_id

    admin = await _user(session_factory, roles=["user", "admin"])
    resend = await client.post(f"/admin/emails/{email_id}/resend", cookies=auth_cookies(str(admin)))
    assert resend.status_code == 409, resend.text
    assert resend.json()["error"]["code"] == "EMAIL_TOKEN_LINK_REMOVED"


def _schedule_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    _enable(monkeypatch)
    monkeypatch.setattr(settings, "pinvi_retention_auto_execute_enabled", True, raising=False)
    monkeypatch.setattr(settings, "pinvi_retention_auto_execute_hour_kst", 0, raising=False)
    monkeypatch.setattr(settings, "pinvi_retention_auto_execute_minute_kst", 0, raising=False)


def _fake_attachment_retention(monkeypatch: pytest.MonkeyPatch) -> list[int]:
    drained: list[int] = []

    async def _fake(db: Any, *, batch_size: int = 20) -> dict[str, Any]:
        drained.append(batch_size)
        return {"expired_trips_started": 0, "objects_deleted": 0, "trips_deleted": 0}

    monkeypatch.setattr(retention_scheduler, "execute_attachment_retention", _fake)
    return drained


async def _trip_deleted_at(session_factory: Any, trip_id: uuid.UUID) -> datetime | None:
    async with session_factory() as db:
        value: datetime | None = await db.scalar(
            text("SELECT deleted_at FROM app.trips WHERE trip_id = :t"), {"t": trip_id}
        )
        return value


async def test_scheduler_needs_admin_approval_and_24h_before_deleting(
    client: Any, session_factory: Any, auth_cookies: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _schedule_settings(monkeypatch)
    drained = _fake_attachment_retention(monkeypatch)
    admin = await _user(session_factory, roles=["user", "admin"])
    withdrawn = await _user(session_factory, status="pending_delete", deleted_days_ago=31)
    async with session_factory() as db:
        solo = await _trip(db, withdrawn, "혼자 여행")
        await db.commit()

    run = retention_scheduler.run_scheduled_retention
    day1 = datetime.now(UTC)
    assert await run(session_factory, now=day1) == "dry_run"
    assert await run(session_factory, now=day1) == "already_ran"
    # 승인이 없으면 날이 바뀌어도 dry-run만 남긴다
    day2 = day1 + timedelta(days=1)
    assert await run(session_factory, now=day2) == "dry_run"
    assert await _trip_deleted_at(session_factory, solo) is None

    async with session_factory() as db:
        runs = (
            await db.execute(
                text(
                    "SELECT run_id, schedule_date FROM app.retention_runs "
                    "WHERE trigger = 'schedule' ORDER BY schedule_date"
                )
            )
        ).all()
    stale, latest = runs[0].run_id, runs[1].run_id
    refused = await client.post(
        f"/admin/retention/runs/{stale}/approve",
        json={"access_reason": "옛 영수증"},
        cookies=auth_cookies(str(admin)),
    )
    assert refused.status_code == 409
    approved = await client.post(
        f"/admin/retention/runs/{latest}/approve",
        json={"access_reason": "dry-run 건수 확인"},
        cookies=auth_cookies(str(admin)),
    )
    assert approved.status_code == 200, approved.text
    assert approved.json()["data"]["status"] == "approved"

    day3 = day2 + timedelta(days=1)
    # 승인 뒤 대기 시간이 안 지났으면 기다린다(그날 영수증도 만들지 않는다)
    monkeypatch.setattr(settings, "pinvi_retention_approval_min_wait_hours", 72, raising=False)
    assert await run(session_factory, now=day3) == "waiting"
    monkeypatch.setattr(settings, "pinvi_retention_approval_min_wait_hours", 24, raising=False)
    executed_at = day3
    assert await run(session_factory, now=executed_at) == "executed"
    assert await run(session_factory, now=executed_at) == "already_ran"
    assert drained == [20]
    assert await _trip_deleted_at(session_factory, solo) is not None

    async with session_factory() as db:
        last = (
            await db.execute(
                text(
                    "SELECT mode, status, actor_user_id, result FROM app.retention_runs "
                    "WHERE trigger = 'schedule' ORDER BY schedule_date DESC LIMIT 1"
                )
            )
        ).one()
        audit_actions = (
            await db.execute(
                text("SELECT action, actor_user_id FROM app.admin_audit_log ORDER BY log_id")
            )
        ).all()
    assert (last.mode, last.status, last.actor_user_id) == ("execute", "completed", None)
    assert last.result["approval_run_id"] == str(latest)
    assert ("retention.schedule_approve", admin) in [
        (a.action, a.actor_user_id) for a in audit_actions
    ]


async def test_scheduler_does_not_delete_on_a_copied_db_without_approval(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """복원·복제한 DB에 예약 영수증이 이미 있어도 승인 행이 없으면 지우지 않는다."""
    _schedule_settings(monkeypatch)
    _fake_attachment_retention(monkeypatch)
    withdrawn = await _user(session_factory, status="pending_delete", deleted_days_ago=40)
    async with session_factory() as db:
        solo = await _trip(db, withdrawn, "혼자 여행")
        for days_ago, mode, status in ((3, "dry_run", "dry_run"), (2, "execute", "completed")):
            await db.execute(
                text(
                    "INSERT INTO app.retention_runs (mode, scope, status, access_reason, trigger, "
                    "schedule_date) VALUES (:mode, 'all', :status, 'copied', 'schedule', :day)"
                ),
                {
                    "mode": mode,
                    "status": status,
                    "day": (datetime.now(UTC) - timedelta(days=days_ago)).date(),
                },
            )
        await db.commit()
    assert await retention_scheduler.run_scheduled_retention(session_factory) == "dry_run"
    assert await _trip_deleted_at(session_factory, solo) is None


async def test_scheduler_recovers_stale_executing_receipts(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    _schedule_settings(monkeypatch)
    admin = await _user(session_factory, roles=["user", "admin"])
    async with session_factory() as db:
        await db.execute(
            text(
                "INSERT INTO app.retention_runs (mode, scope, status, access_reason, actor_user_id, "
                "started_at) VALUES ('execute', 'all', 'executing', 'crashed', :actor, :started)"
            ),
            {"actor": admin, "started": datetime.now(UTC) - timedelta(hours=7)},
        )
        await db.execute(
            text(
                "INSERT INTO app.retention_runs (mode, scope, status, access_reason, actor_user_id, "
                "started_at) VALUES ('execute', 'all', 'executing', 'running', :actor, :started)"
            ),
            {"actor": admin, "started": datetime.now(UTC) - timedelta(hours=1)},
        )
        await db.commit()
    await retention_scheduler.run_scheduled_retention(session_factory)
    async with session_factory() as db:
        rows = dict(
            (
                await db.execute(
                    text(
                        "SELECT access_reason, status || ':' || COALESCE(error_message, '') "
                        "FROM app.retention_runs WHERE trigger = 'admin'"
                    )
                )
            ).all()
        )
    assert rows == {"crashed": "failed:STALE_EXECUTING", "running": "executing:"}


async def test_scheduler_respects_kill_switch_and_time_of_day(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "pinvi_retention_auto_execute_enabled", True, raising=False)
    monkeypatch.setattr(settings, "pinvi_retention_execute_enabled", False, raising=False)
    assert await retention_scheduler.run_scheduled_retention(session_factory) == "disabled"
    monkeypatch.setattr(settings, "pinvi_retention_execute_enabled", True, raising=False)
    monkeypatch.setattr(settings, "pinvi_retention_auto_execute_enabled", False, raising=False)
    assert await retention_scheduler.run_scheduled_retention(session_factory) == "disabled"
    monkeypatch.setattr(settings, "pinvi_retention_auto_execute_enabled", True, raising=False)
    monkeypatch.setattr(settings, "pinvi_retention_auto_execute_hour_kst", 4, raising=False)
    monkeypatch.setattr(settings, "pinvi_retention_auto_execute_minute_kst", 45, raising=False)
    # 2026-12-01 04:44 KST = 2026-11-30 19:44 UTC
    before = datetime(2026, 11, 30, 19, 44, tzinfo=UTC)
    assert await retention_scheduler.run_scheduled_retention(session_factory, now=before) == (
        "not_due"
    )
    due = retention_scheduler.schedule_date_for(before + timedelta(minutes=1))
    assert due is not None and due.isoformat() == "2026-12-01"
    async with session_factory() as db:
        assert await db.scalar(text("SELECT count(*) FROM app.retention_runs")) == 0


async def test_withdrawal_removes_telegram_chat_id_immediately(
    client: Any, session_factory: Any, auth_cookies: Any
) -> None:
    member = await _user(session_factory)
    async with session_factory() as db:
        await db.execute(
            text(
                "INSERT INTO app.telegram_targets (user_id, telegram_chat_id, telegram_label) "
                "VALUES (:user, '777', '채팅')"
            ),
            {"user": member},
        )
        await db.commit()
    resp = await client.delete("/users/me", cookies=auth_cookies(str(member)))
    assert resp.status_code == 204, resp.text
    async with session_factory() as db:
        row = (
            await db.execute(
                text("SELECT telegram_chat_id, is_enabled, deleted_at FROM app.telegram_targets")
            )
        ).one()
    assert row.telegram_chat_id.startswith("deleted:")
    assert row.is_enabled is False and row.deleted_at is not None


async def test_inheritance_reselects_after_waiting_for_member_removal(session_factory: Any) -> None:
    from app.models.trip import Trip
    from app.services.record_retention import execute_withdrawn_content
    from tests.integration.test_trips_api import _wait_for_trip_lock

    withdrawn = await _user(session_factory, status="pending_delete", deleted_days_ago=31)
    removed = await _user(session_factory)
    remaining = await _user(session_factory)
    async with session_factory() as db:
        trip_id = await _trip(db, withdrawn, "승계 직전 제외")
        await _companion(db, trip_id, removed, "editor")
        await _companion(db, trip_id, remaining, "viewer")
        await db.commit()

    async def transfer() -> None:
        now = datetime.now(UTC)
        async with session_factory() as db:
            await execute_withdrawn_content(
                db, now=now, user_pii_cutoff=now - timedelta(days=30), audit_actor_user_id=None
            )
            await db.commit()

    async with asyncio.TaskGroup() as group, session_factory() as db:
        await db.get(Trip, trip_id, with_for_update=True)
        await db.execute(
            text("DELETE FROM app.trip_companions WHERE trip_id = :trip AND user_id = :user"),
            {"trip": trip_id, "user": removed},
        )
        group.create_task(transfer())
        await _wait_for_trip_lock(db)
        await db.commit()
    async with session_factory() as db:
        assert (await db.get(Trip, trip_id)).owner_user_id == remaining


async def test_anonymization_removes_only_withdrawn_invites_and_requests(
    session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.models.trip_join import TripJoinInvite, TripJoinRequest

    _enable(monkeypatch)
    admin = await _user(session_factory, roles=["user", "admin"])
    gone = await _user(session_factory, status="pending_delete", deleted_days_ago=31)
    owner = await _user(session_factory)
    guest = await _user(session_factory)
    async with session_factory() as db:
        invites = []
        for user_id in (gone, owner):
            trip_id = await _trip(db, user_id, "탈퇴자 초대 정리")
            invite = TripJoinInvite(
                trip_id=trip_id,
                created_by_user_id=user_id,
                token_hash=uuid.uuid4().hex,
                role="viewer",
                mode="group",
                max_uses=5,
                used_count=1,
                expires_at=datetime.now(UTC) + timedelta(days=1),
            )
            db.add(invite)
            await db.flush()
            invites.append(invite.invite_id)
        for invite_id, user_id, status in (
            (invites[0], guest, "approved"),
            (invites[1], gone, "approved"),
            (invites[1], gone, "pending"),
            (invites[1], guest, "pending"),
        ):
            db.add(TripJoinRequest(invite_id=invite_id, user_id=user_id, status=status))
        await db.commit()

    run = await _execute(session_factory, scope="pii", actor=admin)
    snapshot = run.candidate_snapshot["record_retention"]
    content = run.result["withdrawn_content"]
    assert snapshot["withdrawn_join_invites"] == content["join_invites_deleted"] == 1
    assert snapshot["withdrawn_join_requests"] == content["join_requests_deleted"] == 3
    async with session_factory() as db:
        [kept] = (await db.scalars(select(TripJoinInvite))).all()
        [request] = (await db.scalars(select(TripJoinRequest))).all()
        assert kept.invite_id == request.invite_id == invites[1]
        assert kept.used_count == 1
        assert request.user_id == guest and request.status == "pending"
