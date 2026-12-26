"""관리 화면 웹 서버의 대역 — `docs/architecture/admin-login.md` §2.

관리 API는 웹 서버가 내부 비밀과 계정 ID를 붙여 부른 요청만 받는다. 시험은 `auth_cookies(<ID>)`로 "이 사람이 불렀다"를
나타내므로, `/admin/*`로 가는 요청이면 그 쿠키를 웹 서버가 붙이는 헤더로 바꾼다. 나머지 요청은 그대로 보낸다.
일반 세션으로 관리 API가 열리지 않는지는 이 대역 없이 `test_admin_login_split.py`에서 본다.
"""

from __future__ import annotations

import uuid
from datetime import UTC, datetime
from http.cookies import SimpleCookie
from typing import Any

from httpx import ASGITransport, Request, Response
from sqlalchemy import event, or_
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import InvalidTokenError, decode_access_token
from app.middleware.admin_proxy import ACCOUNT_HEADER, CLIENT_IP_HEADER, SECRET_HEADER
from app.models.admin_account import AdminAccount
from app.models.user import User

ADMIN_PROXY_SECRET = "test-admin-proxy-secret-0123456789abcdef"
_ROLES = ("admin", "operator", "cpo")


def admin_headers(admin_id: object, *, client_ip: str = "127.0.0.1") -> dict[str, str]:
    return {
        SECRET_HEADER: ADMIN_PROXY_SECRET,
        ACCOUNT_HEADER: str(admin_id),
        CLIENT_IP_HEADER: client_ip,
    }


class AdminWebTransport(ASGITransport):
    async def handle_async_request(self, request: Request) -> Response:
        cookie = SimpleCookie(request.headers.get("cookie", "")).get("pinvi_access")
        if request.url.path.startswith("/admin/") and cookie is not None:
            try:
                subject = decode_access_token(cookie.value).get("sub")
            except InvalidTokenError:
                subject = None
            if subject is not None:
                del request.headers["cookie"]
                request.headers.update(admin_headers(subject))
        return await super().handle_async_request(request)


def _upsert(admin_id: uuid.UUID, roles: list[str]) -> Any:
    statement = insert(AdminAccount).values(
        admin_id=admin_id,
        username=admin_id.hex,
        roles=roles,
        active=True,
        legacy=False,
        synced_at=datetime.now(UTC),
    )
    new = statement.excluded
    return statement.on_conflict_do_update(
        index_elements=["admin_id"],
        set_={
            "username": new.username,
            "roles": new.roles,
            # 역할을 준 사용자는 DB가 먼저 분리 전의 관리자로 적는다. 시험이 끈 계정은 다시 켜지 않는다.
            "active": or_(AdminAccount.legacy, AdminAccount.active),
            "legacy": False,
            "synced_at": new.synced_at,
        },
    )


async def add_admin_account(
    db: AsyncSession, admin_id: uuid.UUID | None = None, *, roles: tuple[str, ...] = ("admin",)
) -> uuid.UUID:
    """일반 사용자와 관계없는 관리자 계정을 만든다."""
    admin_id = admin_id or uuid.uuid4()
    await db.execute(_upsert(admin_id, list(roles)))
    return admin_id


@event.listens_for(User, "after_insert")
@event.listens_for(User, "after_update")
def _admin_account_for_user(_mapper: Any, connection: Any, user: User) -> None:
    """시험이 역할을 준 사용자와 같은 ID의 관리자 계정을 만든다."""
    roles = [role for role in _ROLES if role in (user.roles or [])]
    if roles:
        connection.execute(_upsert(user.user_id, roles))
