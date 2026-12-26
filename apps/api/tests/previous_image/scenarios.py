"""바로 앞 이미지의 API가 지금 migration을 적용한 DB에서 도는지 본다.

`scripts/check-previous-image-schema.sh`가 이 파일을 **이전 커밋의** `tests/integration/`에 복사해 이전 코드로 돌린다. 그래서 이전 코드에 있는
이름만 쓰고, 새 표와 열은 SQL로 적는다. 지금 코드의 시험으로는 모이지 않는다(파일 이름이 `test_`로 시작하지 않는다).

DB 변경을 더할 때는 새 코드가 만들 줄을 SQL로 넣고 이전 코드가 그 줄을 읽는 화면을 부른다. 지금은 라벨의 커밋과 migration이 같아
주요 화면과 쓰기만 본다.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest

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
