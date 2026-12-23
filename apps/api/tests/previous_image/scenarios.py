"""바로 앞 이미지의 API가 지금 migration을 적용한 DB에서 도는지 본다.

`scripts/check-previous-image-schema.sh`가 이 파일을 **이전 커밋의** `tests/integration/`에 복사해 이전 코드로 돌린다. 그래서 이전 코드에 있는
이름만 쓰고, 새 표와 열은 SQL로 적는다. 지금 코드의 시험으로는 모이지 않는다(파일 이름이 `test_`로 시작하지 않는다).

DB 변경을 더할 때는 새 코드가 만들 줄을 `_written_by_new_image`에 더한다. 되돌린 뒤 이전 코드가 그 줄을 읽게 된다.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from sqlalchemy import text

from app.core.security import hash_password
from app.models.user import User
from app.services.admin_audit import append_admin_audit

pytestmark = pytest.mark.asyncio

_PASSWORD = "previous-image-pw-1"


async def _user(session_factory: Any, *roles: str) -> tuple[uuid.UUID, str]:
    email = f"prev_{uuid.uuid4().hex[:8]}@example.com"
    async with session_factory() as db:
        user = User(
            email=email,
            password_hash=hash_password(_PASSWORD),
            nickname="이전 이미지",
            status="active",
            roles=["user", *roles],
            email_verified_at=datetime.now(UTC),
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return user.user_id, email


async def _login(client: Any, email: str) -> dict[str, str]:
    client.cookies.clear()
    response = await client.post("/auth/login", json={"email": email, "password": _PASSWORD})
    assert response.status_code == 200, response.text
    cookies = {"pinvi_access": response.cookies["pinvi_access"]}
    client.cookies.clear()
    return cookies


async def _written_by_new_image(session_factory: Any) -> tuple[uuid.UUID, uuid.UUID]:
    """새 이미지의 관리자가 남긴 줄. (관리자 ID, 첨부가 있는 추천 여행 ID)"""
    admin_id, plan_id = uuid.uuid4(), uuid.uuid4()
    key = f"user-uploads/curated_plan_attachment/{admin_id}/2026/12/{uuid.uuid4().hex}.jpg"
    values = {"admin": admin_id, "plan": plan_id, "key": key}
    async with session_factory() as db:
        for statement in (
            "INSERT INTO app.admin_accounts (admin_id, username, roles, active, synced_at) "
            "VALUES (:admin, 'root', '{admin,operator,cpo}', true, now())",
            "INSERT INTO app.admin_auth_events (event_type, outcome, username, admin_id) "
            "VALUES ('login', 'succeeded', 'root', :admin)",
            "INSERT INTO app.curated_trip_plans "
            "(curated_plan_id, slug, title, created_by_admin_id, updated_by_admin_id) "
            "VALUES (:plan, 'new-image-plan', '새 이미지의 추천 여행', :admin, :admin)",
            "INSERT INTO app.attachment_upload_intents "
            "(bucket, storage_key, admin_id, byte_size, expires_at) "
            "VALUES ('pinvi-media', :key, :admin, 10, now())",
            "INSERT INTO app.curated_plan_attachments (curated_plan_id, bucket, "
            "storage_key, original_filename, content_type, byte_size, role, uploaded_by_admin_id) "
            "VALUES (:plan, 'pinvi-media', :key, 'a.jpg', 'image/jpeg', 10, 'image', :admin)",
        ):
            names = {name for name in values if f":{name}" in statement}
            await db.execute(text(statement), {name: values[name] for name in names})
        await append_admin_audit(
            db,
            actor_user_id=admin_id,
            action="notice_plan.create",
            resource_type="notice_plan",
            resource_id=str(plan_id),
            before_state=None,
            after_state={"title": "새 이미지의 추천 여행"},
            access_reason="새 이미지",
            target_pii_fields=None,
            ip_hash_input="127.0.0.1",
            user_agent=None,
            request_id=uuid.uuid4(),
        )
        await db.commit()
    return admin_id, plan_id


async def test_previous_image_runs_on_this_schema(client: Any, session_factory: Any) -> None:
    new_admin, plan_id = await _written_by_new_image(session_factory)
    assert (await client.get("/health")).status_code == 200
    assert (await client.get("/health/db")).status_code == 200

    _, member_email = await _user(session_factory)
    member = await _login(client, member_email)
    assert (await client.get("/auth/me", cookies=member)).status_code == 200
    assert (await client.get("/admin/users", cookies=member)).status_code == 404

    # 옛 관리자는 일반 계정의 역할로 들어온다. 새 이미지가 만든 줄이 섞여 있어도 화면이 열린다.
    admin_id, admin_email = await _user(session_factory, "admin", "cpo")
    admin = await _login(client, admin_email)
    for path in (
        "/admin/users",
        "/admin/files",
        "/admin/notice-plans",
        f"/admin/notice-plans/{plan_id}",
        f"/admin/notice-plans/{plan_id}/attachments",
        "/admin/retention/runs",
    ):
        response = await client.get(path, cookies=admin)
        assert response.status_code == 200, (path, response.text)

    # 옛 관리자의 쓰기와 작업 기록.
    response = await client.post(
        "/admin/notice-plans", json={"slug": "old-image-plan", "title": "이전"}, cookies=admin
    )
    assert response.status_code == 201, response.text
    entries = (await client.get("/admin/audit", cookies=admin)).json()["data"]
    assert {entry["actor_user_id"] for entry in entries} == {str(new_admin), str(admin_id)}
    chain = (await client.get("/admin/audit/verify-chain", cookies=admin)).json()["data"]
    assert chain["valid"] is True, chain


async def test_role_granted_by_the_previous_image_can_write(
    client: Any, session_factory: Any
) -> None:
    """되돌린 동안 새로 준 관리자 역할로도 기록을 쓴다."""
    _, admin_email = await _user(session_factory, "admin")
    promoted_id, promoted_email = await _user(session_factory)
    response = await client.post(
        f"/admin/users/{promoted_id}/roles/grant",
        json={"role": "admin", "access_reason": "되돌린 동안의 관리자"},
        cookies=await _login(client, admin_email),
    )
    assert response.status_code == 200, response.text
    promoted = await _login(client, promoted_email)
    response = await client.post(
        "/admin/notice-plans", json={"slug": "promoted-plan", "title": "이전"}, cookies=promoted
    )
    assert response.status_code == 201, response.text
