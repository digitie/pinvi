"""바로 앞 이미지의 API가 지금 migration을 적용한 DB에서 도는지 본다.

`scripts/check-previous-image-schema.sh`가 이 파일을 **이전 커밋의** `tests/integration/`에 복사해 이전 코드로 돌린다. 그래서 이전 코드에 있는
이름만 쓰고, 새 표와 열은 SQL로 적는다. 지금 코드의 시험으로는 모이지 않는다(파일 이름이 `test_`로 시작하지 않는다).

DB 변경을 더할 때는 새 코드가 만들 줄을 SQL로 넣고 이전 코드가 그 줄을 읽는 화면을 부른다. 링크 동행도 기존 여행 상세에서 읽고 제거할 수 있어야 한다.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest
from sqlalchemy import text

from app.core.security import hash_password
from app.models.user import User
from tests.integration._admin_web import add_admin_account, admin_headers

pytestmark = pytest.mark.asyncio

_PASSWORD = "previous-image-pw-1"


async def test_previous_image_runs_on_this_schema(client: Any, session_factory: Any) -> None:
    async with session_factory() as db:
        member = User(
            email="previous@example.com",
            password_hash=hash_password(_PASSWORD),
            nickname="이전 이미지",
            status="active",
            roles=["user"],
            email_verified_at=datetime.now(UTC),
        )
        db.add(member)
        await db.flush()
        await db.execute(
            text(
                "INSERT INTO app.travel_notification_preferences "
                "(user_id, channel, departure_days) VALUES (:uid, 'push', '[7,2,1]')"
            ),
            {"uid": member.user_id},
        )
        admin_id = await add_admin_account(db, roles=("admin", "cpo"))
        await db.commit()

    assert (await client.get("/health")).status_code == 200
    assert (await client.get("/health/db")).status_code == 200

    response = await client.post(
        "/auth/login", json={"email": "previous@example.com", "password": _PASSWORD}
    )
    assert response.status_code == 200, response.text
    assert (await client.get("/auth/me")).status_code == 200
    client.cookies.clear()

    admin = admin_headers(admin_id)
    response = await client.post(
        "/admin/notice-plans", json={"slug": "old-image-plan", "title": "이전"}, headers=admin
    )
    assert response.status_code == 201, response.text
    for path in ("/admin/users", "/admin/files", "/admin/notice-plans", "/admin/retention/runs"):
        response = await client.get(path, headers=admin)
        assert response.status_code == 200, (path, response.text)
    response = await client.get("/admin/audit/verify-chain", headers=admin)
    assert response.status_code == 200, response.text
    assert response.json()["data"]["valid"] is True, response.text


async def test_previous_image_reads_link_member(
    client: Any, session_factory: Any, verified_user: Any, auth_cookies: Any
) -> None:
    from tests.integration.test_trips_api import _create_verified_user

    owner_id, _ = verified_user
    owner = auth_cookies(owner_id)
    member_id = await _create_verified_user(session_factory, "link-member@example.com")
    created = await client.post("/trips", json={"title": "초대한 여행"}, cookies=owner)
    trip_id = created.json()["data"]["trip_id"]
    async with session_factory() as db:
        companion_id = await db.scalar(
            text("""
                INSERT INTO app.trip_companions
                  (trip_id, user_id, role, invited_at, joined_at, joined_by_link)
                VALUES (:trip, :member, 'viewer', now(), now(), true)
                RETURNING companion_id
            """),
            {"trip": trip_id, "member": member_id},
        )
        await db.commit()
    path = f"/trips/{trip_id}"
    member = auth_cookies(member_id)
    assert (await client.get(path, cookies=member)).status_code == 200
    assert (await client.delete(f"{path}/members/{companion_id}", cookies=owner)).status_code == 204
    assert (await client.get(path, cookies=member)).status_code == 403


async def test_previous_image_preserves_telegram_opt_outs(
    client: Any, session_factory: Any, verified_user: Any, auth_cookies: Any
) -> None:
    import uuid

    from kortravelcommon.ops.outbox import OutboxMessage, claim_messages, enqueue

    from app.core.ops_console import LEDGER
    from app.services.telegram_outbox import CHANNEL, enqueue_user_notification, send_limits

    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    path = "/users/me/telegram-notification-preferences"
    async with session_factory() as db:
        await db.execute(
            text("""
                INSERT INTO app.telegram_notification_preferences
                    (user_id, trip_created_enabled, companion_invited_enabled)
                VALUES (:user_id, false, false)
            """),
            {"user_id": user_id},
        )
        await db.commit()
    assert (await client.get(path, cookies=cookies)).status_code == 200
    response = await client.put(path, json={"send_time": "09:00"}, cookies=cookies)
    assert response.status_code == 200, response.text
    async with session_factory() as db:
        row = await db.execute(
            text("""
                SELECT trip_created_enabled, companion_invited_enabled, send_time
                FROM app.telegram_notification_preferences WHERE user_id = :user_id
            """),
            {"user_id": user_id},
        )
        assert row.one() == (False, False, "09:00")

        # 0123을 쓰는 직전 이미지는 수신 거부한 알림을 적재하지 않는다.
        for category in ("trip_created", "companion_invited"):
            message_id = await enqueue_user_notification(
                db, category=category, user_id=uuid.UUID(user_id), text="여행"
            )
            assert message_id is None

        # 0122에서 이미 적재한 행도 정책 확인을 거치지 않는 워커에는 넘어가지 않는다.
        assert await enqueue(
            await db.connection(),
            LEDGER,
            OutboxMessage(
                channel=CHANNEL,
                recipient=f"user:{user_id}",
                category="trip_created",
                payload={"user_id": str(user_id), "text": "여행"},
            ),
        )
        assert not await claim_messages(
            await db.connection(), LEDGER, send_limits(), channel=CHANNEL
        )


async def test_previous_image_leaves_car_rows_alone(
    client: Any, session_factory: Any, verified_user: Any, auth_cookies: Any
) -> None:
    """이전 코드는 내 차 표를 모른다. 행이 있어도 탈퇴까지 그대로 돌지만 행은 남는다.

    그래서 기능을 켠 뒤에는 연결을 모두 끊고 되돌린다(docs/runbooks/deploy.md).
    """
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    async with session_factory() as db:
        await db.execute(
            text("""
                INSERT INTO app.car_link_states (user_id, state_hash, return_to, expires_at)
                VALUES (:user_id, 'synthetic-state', 'web', now())
            """),
            {"user_id": user_id},
        )
        await db.execute(
            text("""
                INSERT INTO app.car_connections
                    (user_id, connection_id, access_ciphertext, access_expires_at)
                VALUES (:user_id, gen_random_uuid(), 'synthetic', now())
            """),
            {"user_id": user_id},
        )
        await db.execute(
            text("""
                WITH car AS (
                    INSERT INTO app.car_vehicles (user_id, car_id_hash, name, kind, is_primary)
                    VALUES (:user_id, 'synthetic-car', '시험 차', 'ev', true)
                    RETURNING vehicle_id
                )
                INSERT INTO app.car_readings (vehicle_id, range_km) SELECT vehicle_id, 312 FROM car
            """),
            {"user_id": user_id},
        )
        await db.commit()
    assert (await client.get("/auth/me", cookies=cookies)).status_code == 200
    assert (await client.delete("/users/me", cookies=cookies)).status_code == 204
    async with session_factory() as db:
        left = await db.scalar(
            text("SELECT count(*) FROM app.car_connections WHERE user_id = :user_id"),
            {"user_id": user_id},
        )
    assert left == 1
