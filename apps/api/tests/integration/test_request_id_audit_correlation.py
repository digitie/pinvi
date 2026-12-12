"""운영 기본값(수신 `X-Request-Id` 불신)에서 감사 행·응답·요청 로그가 한 request ID를 쓰는지(common ops console §9.1).

옛 경로는 핸들러가 헤더를 직접 읽어 감사 행에 넣었다 — 신뢰 정책을 우회해 브라우저가 고른 값이 감사 행에 들어가고
응답 헤더·호출 로그와 어긋났다.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from typing import Any

import pytest
from sqlalchemy import select

from app.core.config import settings
from app.core.ops_console import request_sink
from app.models.audit import AdminAuditLog
from app.models.ops_console import ops_request_log
from app.models.user import User

pytestmark = pytest.mark.asyncio


async def test_audit_row_uses_server_issued_request_id_when_untrusted(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "pinvi_ops_trust_incoming_request_id", False)
    async with session_factory() as db:
        admin = User(
            email=f"corr_{uuid.uuid4().hex[:8]}@pinvi.test",
            password_hash="x",
            nickname="관리자",
            status="active",
            roles=["user", "admin"],
            email_verified_at=datetime.now(UTC),
        )
        db.add(admin)
        await db.commit()
        await db.refresh(admin)
    client_chosen = str(uuid.uuid4())

    resp = await client.post(
        "/admin/abuse/overrides",
        json={
            "limit_name": "auth_low",
            "identity_kind": "ip_email",
            "ip": "127.0.0.1",
            "email": "blocked@example.com",
            "action": "blocked",
            "ttl_minutes": 30,
            "access_reason": "login abuse burst",
        },
        headers={"X-Request-Id": client_chosen},
        cookies=auth_cookies(str(admin.user_id)),
    )
    assert resp.status_code == 201, resp.text
    issued = resp.headers["X-Request-Id"]
    assert issued != client_chosen

    await request_sink.flush()
    async with session_factory() as db:
        audit_ids = list(
            (
                await db.scalars(
                    select(AdminAuditLog.request_id).where(
                        AdminAuditLog.action == "rate_limit_override.create"
                    )
                )
            ).all()
        )
        logged = list(
            (
                await db.execute(
                    select(ops_request_log.c.request_id).where(
                        ops_request_log.c.route == "/admin/abuse/overrides"
                    )
                )
            ).scalars()
        )
    assert [str(value) for value in audit_ids] == [issued]
    assert logged == [issued]
