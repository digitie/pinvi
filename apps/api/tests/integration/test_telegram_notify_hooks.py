"""시스템 Telegram 알림 outbox 통합 테스트 — T-106 §8, common `ops.outbox` 채택(공용화 2단계 B18).

적재 hook(여행 생성·동행 초대) → `ops_console.ops_outbox` → common `process_outbox` 한 바퀴를 실제 DB로 돈다.
Telegram은 httpx MockTransport로 받는다(common 전송 경계는 event hook 없는 client만 받는다).
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import text

from tests.integration._ops_outbox import outbox_rows, seed_outbox_row

pytestmark = pytest.mark.asyncio

BOT_TOKEN = "111:system_token_abcdefghijklmnop"


class _FakeTelegram:
    """sendMessage 요청을 기록하고 정한 응답을 돌려주는 MockTransport."""

    def __init__(self, respond: Callable[[], httpx.Response] | None = None) -> None:
        self.sent: list[dict[str, Any]] = []
        self.paths: list[str] = []
        self._respond = respond or (
            lambda: httpx.Response(200, json={"ok": True, "result": {"message_id": 1}})
        )

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.paths.append(request.url.path)
        self.sent.append(json.loads(request.content))
        return self._respond()

    def transport(self) -> httpx.AsyncBaseTransport:
        return httpx.MockTransport(self.handler)


def _install(monkeypatch: pytest.MonkeyPatch, fake: _FakeTelegram) -> None:
    from app.core.config import settings
    from app.services import telegram_outbox

    monkeypatch.setattr(settings, "pinvi_telegram_bot_token_default", BOT_TOKEN)
    monkeypatch.setattr(telegram_outbox, "_http_transport", fake.transport)


@pytest.fixture
def fake_telegram(monkeypatch: pytest.MonkeyPatch) -> _FakeTelegram:
    fake = _FakeTelegram()
    _install(monkeypatch, fake)
    return fake


async def _seed_target(session_factory: Any, *, user_id: str, chat_id: str) -> uuid.UUID:
    from app.models.telegram_target import TelegramTarget

    async with session_factory() as db:
        target = TelegramTarget(
            user_id=uuid.UUID(user_id),
            telegram_chat_id=chat_id,
            is_default=True,
            last_verified_at=datetime.now(UTC),
        )
        db.add(target)
        await db.commit()
        await db.refresh(target)
        return target.id


async def _target(session_factory: Any, target_id: uuid.UUID) -> Any:
    async with session_factory() as db:
        return (
            await db.execute(
                text(
                    "SELECT is_enabled, generation, last_send_status FROM app.telegram_targets "
                    "WHERE id = :id"
                ),
                {"id": target_id},
            )
        ).one()


async def test_trip_create_enqueues_then_worker_sends(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    session_factory: Any,
    fake_telegram: _FakeTelegram,
) -> None:
    from app.services.telegram_outbox import process_system_outbox

    user_id, _ = verified_user
    target_id = await _seed_target(session_factory, user_id=user_id, chat_id="-100777")

    created = await client.post(
        "/trips",
        json={"title": "부산 2박 3일", "region_hint": "부산"},
        cookies=auth_cookies(user_id),
    )
    assert created.status_code == 201, created.text

    # hook은 전송하지 않고 outbox에 적재만.
    rows = await outbox_rows(session_factory)
    assert len(rows) == 1
    assert rows[0].category == "trip_created"
    assert rows[0].recipient == f"user:{user_id}"
    assert rows[0].status == "pending"
    assert fake_telegram.sent == []

    # worker 한 바퀴 → 전송 + sent 기록.
    result = await process_system_outbox()
    assert (result.claimed, result.sent) == (1, 1)
    assert len(fake_telegram.sent) == 1
    assert fake_telegram.sent[0]["chat_id"] == "-100777"
    assert "부산 2박 3일" in fake_telegram.sent[0]["text"]
    assert "parse_mode" not in fake_telegram.sent[0]

    rows = await outbox_rows(session_factory)
    assert rows[0].status == "sent"
    assert rows[0].sent_at is not None
    assert rows[0].lease_id is None
    assert (await _target(session_factory, target_id)).last_send_status == "ok"

    # common 전송 경계(hook 없는 client) 안의 호출도 운영 콘솔 호출 기록에 남고 봇 토큰은 가려진다.
    from app.middleware.api_call_logging import close_api_call_logs
    from tests.ops_console_fixtures import fetch_call_rows

    await close_api_call_logs()
    (call,) = await fetch_call_rows(session_factory, target="telegram")
    assert (call["method"], call["status"]) == ("POST", 200)
    assert call["url"].endswith("/sendMessage")
    assert BOT_TOKEN.split(":", 1)[1] not in call["url"]


async def test_companion_invite_enqueues_for_existing_user(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    session_factory: Any,
    fake_telegram: _FakeTelegram,
) -> None:
    from app.models.user import User
    from app.services.telegram_outbox import process_system_outbox

    owner_id, _ = verified_user
    async with session_factory() as db:
        invitee = User(
            email="friend@example.com",
            password_hash="x",
            nickname="친구",
            status="active",
            roles=["user"],
            email_verified_at=datetime.now(UTC),
        )
        db.add(invitee)
        await db.commit()
        await db.refresh(invitee)
        invitee_id = str(invitee.user_id)
    await _seed_target(session_factory, user_id=invitee_id, chat_id="-100555")

    cookies = auth_cookies(owner_id)
    created = await client.post("/trips", json={"title": "서울 주말"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]

    invited = await client.post(
        f"/trips/{trip_id}/members",
        json={"email": "friend@example.com", "display_name": "지훈"},
        cookies=cookies,
    )
    assert invited.status_code == 201, invited.text

    rows = await outbox_rows(session_factory)
    assert {row.category for row in rows} == {"trip_created", "companion_invited"}

    result = await process_system_outbox()
    # owner는 target 없음 → trip_created는 skipped, 초대 알림만 전송.
    assert (result.sent, result.skipped) == (1, 1)
    assert len(fake_telegram.sent) == 1
    sent = fake_telegram.sent[0]
    assert sent["chat_id"] == "-100555"
    assert "서울 주말" in sent["text"]
    assert "@" not in sent["text"]
    skipped = next(row for row in await outbox_rows(session_factory) if row.status == "skipped")
    assert skipped.error_code == "NO_TARGET"


@pytest.mark.parametrize(
    ("category", "other"),
    [("trip_created", "companion_invited"), ("companion_invited", "trip_created")],
)
async def test_system_opt_out_before_and_after_enqueue(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    session_factory: Any,
    fake_telegram: _FakeTelegram,
    category: str,
    other: str,
) -> None:
    from app.services.telegram_outbox import enqueue_user_notification, process_system_outbox

    user_id, _ = verified_user
    target_id = await _seed_target(session_factory, user_id=user_id, chat_id="-100333")
    cookies = auth_cookies(user_id)
    path = "/users/me/telegram-notification-preferences"

    async def queue(event: str) -> uuid.UUID | None:
        async with session_factory() as db:
            result = await enqueue_user_notification(
                db, category=event, user_id=uuid.UUID(user_id), text=event
            )
            await db.commit()
            return result

    assert await queue(category) is not None
    response = await client.put(path, json={f"{category}_enabled": False}, cookies=cookies)
    assert response.status_code == 200, response.text
    assert await queue(category) is None
    result = await process_system_outbox()
    assert (result.sent, result.skipped) == (0, 1)
    (row,) = await outbox_rows(session_factory)
    assert row.error_code == "PREFERENCE_DISABLED"
    assert fake_telegram.sent == []
    assert (await _target(session_factory, target_id)).last_send_status is None

    # 한 종류의 수신 거부는 다른 종류의 발송을 막지 않는다.
    assert await queue(other) is not None
    assert (await process_system_outbox()).sent == 1
    assert [sent["text"] for sent in fake_telegram.sent] == [other]


async def test_rate_limited_send_waits_for_provider_retry_after(
    verified_user: tuple[str, str],
    session_factory: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services.telegram_outbox import enqueue_user_notification, process_system_outbox

    user_id, _ = verified_user
    target_id = await _seed_target(session_factory, user_id=user_id, chat_id="-100888")
    fake = _FakeTelegram(
        lambda: httpx.Response(429, json={"ok": False, "parameters": {"retry_after": 3600}})
    )
    _install(monkeypatch, fake)

    async with session_factory() as db:
        await enqueue_user_notification(
            db, category="trip_created", user_id=uuid.UUID(user_id), text="일정"
        )
        await db.commit()
    before = datetime.now(UTC)
    result = await process_system_outbox()
    assert (result.retried, result.failed) == (1, 0)

    (row,) = await outbox_rows(session_factory)
    assert row.status == "pending"  # 재시도 대기
    assert row.attempts == 1
    assert row.error_code == "TELEGRAM_RATE_LIMITED"
    # 정책 간격(30초)보다 긴 공급자 retry_after를 따른다.
    assert row.scheduled_at >= before + timedelta(seconds=3599)
    assert (await _target(session_factory, target_id)).last_send_status == "failed:rate_limited"

    # 다음 바퀴는 예약하지 않는다.
    assert (await process_system_outbox()).claimed == 0


async def test_retry_exhaustion_marks_failed(
    session_factory: Any,
    verified_user: tuple[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services.telegram_outbox import MAX_TELEGRAM_ATTEMPTS, process_system_outbox

    user_id, _ = verified_user
    await _seed_target(session_factory, user_id=user_id, chat_id="-100999")
    _install(monkeypatch, _FakeTelegram(lambda: httpx.Response(502)))

    # 소진 직전 상태의 row를 직접 적재.
    async with session_factory() as db:
        await seed_outbox_row(
            db,
            category="trip_created",
            status="pending",
            recipient=f"user:{user_id}",
            payload={"user_id": user_id, "text": "마지막 시도"},
            attempts=MAX_TELEGRAM_ATTEMPTS - 1,
            scheduled_at=datetime.now(UTC) - timedelta(seconds=1),
        )
        await db.commit()

    result = await process_system_outbox()
    assert result.failed == 1
    (row,) = await outbox_rows(session_factory)
    assert row.status == "failed"
    assert row.attempts == MAX_TELEGRAM_ATTEMPTS
    assert row.error_code == "TELEGRAM_HTTP_502"


async def test_bot_forbidden_disables_target_and_bumps_generation(
    verified_user: tuple[str, str],
    session_factory: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services.telegram_outbox import enqueue_user_notification, process_system_outbox

    user_id, _ = verified_user
    target_id = await _seed_target(session_factory, user_id=user_id, chat_id="-100444")
    before = await _target(session_factory, target_id)
    _install(monkeypatch, _FakeTelegram(lambda: httpx.Response(403, json={"ok": False})))

    async with session_factory() as db:
        await enqueue_user_notification(
            db, category="trip_created", user_id=uuid.UUID(user_id), text="차단"
        )
        await db.commit()
    result = await process_system_outbox()
    assert result.failed == 1  # 영구 실패 — 재시도하지 않는다.

    (row,) = await outbox_rows(session_factory)
    assert (row.status, row.error_code) == ("failed", "TELEGRAM_FORBIDDEN")
    after = await _target(session_factory, target_id)
    assert after.is_enabled is False
    assert after.generation != before.generation
    assert after.last_send_status == "failed:bot_forbidden"


@pytest.mark.parametrize(
    "state", ["missing", "disabled", "unverified", "deleted", "duplicate", "valid"]
)
async def test_legacy_message_only_uses_verified_explicit_default(
    session_factory: Any,
    verified_user: tuple[str, str],
    fake_telegram: _FakeTelegram,
    state: str,
) -> None:
    from app.models.telegram_outbox import TelegramNotificationOutbox
    from app.models.telegram_target import TelegramTarget
    from app.services.telegram_outbox import process_system_outbox, sweep_legacy_outbox

    user_id, _ = verified_user
    now = datetime.now(UTC)
    async with session_factory() as db:
        if state != "missing":
            db.add(
                TelegramTarget(
                    user_id=uuid.UUID(user_id),
                    telegram_chat_id="1234",
                    is_default=True,
                    is_enabled=state != "disabled",
                    last_verified_at=None if state == "unverified" else now,
                    deleted_at=now if state == "deleted" else None,
                )
            )
        # 여행용으로 등록한 그룹에는 시스템 알림이 흘러가면 안 된다.
        db.add(
            TelegramTarget(
                user_id=uuid.UUID(user_id),
                telegram_chat_id="-100555",
                is_default=state == "duplicate",
                is_enabled=True,
                last_verified_at=now,
            )
        )
        db.add(
            TelegramNotificationOutbox(
                category="companion_invited",
                payload={"user_id": user_id, "text": "초대"},
                status="pending",
            )
        )
        await db.commit()

    assert await sweep_legacy_outbox() == 1
    result = await process_system_outbox()
    if state == "valid":
        assert [sent["chat_id"] for sent in fake_telegram.sent] == ["1234"]
    else:
        assert fake_telegram.sent == []
        assert result.skipped == 1
        (row,) = await outbox_rows(session_factory)
        assert row.error_code == "NO_TARGET"


async def test_legacy_worker_cannot_claim_or_renew_user_delivery(
    session_factory: Any, verified_user: tuple[str, str], fake_telegram: _FakeTelegram
) -> None:
    from kortravelcommon.ops.outbox import claim_messages, renew_lease

    from app.core.ops_console import LEDGER
    from app.services.telegram_outbox import process_system_outbox, send_limits

    user_id, _ = verified_user
    await _seed_target(session_factory, user_id=user_id, chat_id="111")
    # 새 워커 실행 뒤에도 공용 엔진을 사용하는 이전 워커에는 정책 표시가 없어야 한다.
    assert (await process_system_outbox()).claimed == 0
    async with session_factory() as db:
        await seed_outbox_row(
            db, category="trip_created", status="pending", recipient=f"user:{user_id}"
        )
        await seed_outbox_row(db, category="security_incident", status="pending")
        await db.commit()
        conn = await db.connection()
        claimed = await claim_messages(conn, LEDGER, send_limits(), channel="telegram")
        assert [m.recipient for m in claimed] == ["admin"]
        # 교체 직전 이미 예약한 사용자 행의 갱신도 이전 워커에서는 막는다.
        await conn.execute(text("SET LOCAL pinvi.telegram_delivery_policy = '0123'"))
        (message,) = await claim_messages(conn, LEDGER, send_limits(), channel="telegram")
        assert message.recipient == f"user:{user_id}"
        await conn.execute(text("RESET pinvi.telegram_delivery_policy"))
        assert not await renew_lease(conn, LEDGER, send_limits(), message)
        await db.rollback()
    assert fake_telegram.sent == []


async def test_no_target_is_skipped_terminal(
    client: Any,
    verified_user: tuple[str, str],
    auth_cookies: Any,
    session_factory: Any,
    fake_telegram: _FakeTelegram,
) -> None:
    from app.services.telegram_outbox import process_system_outbox

    user_id, _ = verified_user
    created = await client.post(
        "/trips", json={"title": "타겟 없음"}, cookies=auth_cookies(user_id)
    )
    assert created.status_code == 201

    result = await process_system_outbox()
    assert (result.skipped, result.sent) == (1, 0)
    (row,) = await outbox_rows(session_factory)
    assert row.status == "skipped"  # 재시도하지 않는다.
    assert fake_telegram.sent == []


async def test_admin_notification_uses_admin_chat_and_skips_without_one(
    session_factory: Any,
    monkeypatch: pytest.MonkeyPatch,
    fake_telegram: _FakeTelegram,
) -> None:
    from app.core.config import settings
    from app.services.telegram_outbox import enqueue_admin_notification, process_system_outbox

    async with session_factory() as db:
        await enqueue_admin_notification(
            db, category="security_incident", text="경보", payload={"incident_id": "x"}
        )
        await db.commit()
    monkeypatch.setattr(settings, "pinvi_telegram_admin_chat_id", "")
    assert (await process_system_outbox()).skipped == 1
    assert fake_telegram.sent == []

    async with session_factory() as db:
        await enqueue_admin_notification(db, category="security_incident", text="경보 2")
        await db.commit()
    monkeypatch.setattr(settings, "pinvi_telegram_admin_chat_id", " -100123 ")
    assert (await process_system_outbox()).sent == 1
    assert fake_telegram.sent == [
        {"chat_id": "-100123", "text": "경보 2", "disable_web_page_preview": True}
    ]
    rows = await outbox_rows(session_factory)
    assert [(row.recipient, row.status) for row in rows] == [
        ("admin", "skipped"),
        ("admin", "sent"),
    ]


async def test_missing_bot_token_skips_without_sending(
    verified_user: tuple[str, str],
    session_factory: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.core.config import settings
    from app.services import telegram_outbox

    fake = _FakeTelegram()
    monkeypatch.setattr(settings, "pinvi_telegram_bot_token_default", "")
    monkeypatch.setattr(telegram_outbox, "_http_transport", fake.transport)
    user_id, _ = verified_user
    async with session_factory() as db:
        await telegram_outbox.enqueue_user_notification(
            db, category="trip_created", user_id=uuid.UUID(user_id), text="x"
        )
        await db.commit()
    assert (await telegram_outbox.process_system_outbox()).skipped == 1
    (row,) = await outbox_rows(session_factory)
    assert (row.status, row.error_code) == ("skipped", "BOT_NOT_CONFIGURED")
    assert fake.sent == []


async def test_legacy_pending_rows_are_moved_once_and_closed(
    session_factory: Any,
) -> None:
    """배포 중 옛 코드가 옛 표에 넣은 대기 행을 새 outbox로 옮기고 닫는다(두 worker가 보내지 않는다)."""
    from app.models.telegram_outbox import TelegramNotificationOutbox
    from app.services.telegram_outbox import sweep_legacy_outbox

    user_id = str(uuid.uuid4())
    created = datetime.now(UTC) - timedelta(minutes=3)
    async with session_factory() as db:
        db.add_all(
            [
                TelegramNotificationOutbox(
                    category="etl_run_failure",
                    payload={"audience": "admin", "text": "ETL 실패"},
                    status="pending",
                    attempts=2,
                    created_at=created,
                ),
                TelegramNotificationOutbox(
                    category="trip_created",
                    payload={"user_id": user_id, "text": "여행"},
                    status="pending",
                    created_at=created + timedelta(seconds=1),
                ),
                TelegramNotificationOutbox(
                    category="trip_created",
                    payload={"text": "경로 없음"},
                    status="pending",
                    created_at=created + timedelta(seconds=2),
                ),
                TelegramNotificationOutbox(
                    category="trip_created",
                    payload={"user_id": user_id, "text": "이미 보냄"},
                    status="sent",
                    sent_at=created,
                ),
            ]
        )
        await db.commit()

    assert await sweep_legacy_outbox() == 3
    assert await sweep_legacy_outbox() == 0  # 다시 옮기지 않는다.
    rows = await outbox_rows(session_factory)
    assert [(row.recipient, row.category, row.attempts) for row in rows] == [
        ("admin", "etl_run_failure", 2),
        (f"user:{user_id}", "trip_created", 0),
    ]
    async with session_factory() as db:
        legacy = (
            await db.execute(
                text(
                    "SELECT payload->>'text' AS body, status FROM "
                    "app.telegram_system_notification_outbox ORDER BY created_at, id"
                )
            )
        ).all()
    assert sorted(tuple(row) for row in legacy) == sorted(
        [
            ("ETL 실패", "skipped"),
            ("여행", "skipped"),
            ("경로 없음", "failed"),
            ("이미 보냄", "sent"),
        ]
    )


async def test_retention_function_clears_bodies_then_deletes_rows(
    session_factory: Any,
) -> None:
    from app.services.telegram_outbox import purge_system_outbox

    now = datetime.now(UTC)
    async with session_factory() as db:
        await seed_outbox_row(
            db, category="old_row", status="sent", finished_at=now - timedelta(days=91)
        )
        await seed_outbox_row(
            db, category="old_body", status="failed", finished_at=now - timedelta(days=31)
        )
        await seed_outbox_row(
            db, category="recent", status="skipped", finished_at=now - timedelta(days=1)
        )
        await seed_outbox_row(
            db, category="waiting", status="pending", created_at=now - timedelta(days=200)
        )
        await db.commit()

    # 91일 행은 먼저 본문이 비워진 뒤 같은 호출에서 지워진다.
    assert await purge_system_outbox() == (2, 1)
    rows = {row.category: row for row in await outbox_rows(session_factory)}
    assert set(rows) == {"old_body", "recent", "waiting"}
    assert rows["old_body"].payload == {}
    assert rows["recent"].payload == {"text": "recent"}
    assert rows["waiting"].payload == {"text": "waiting"}
