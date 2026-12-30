"""관리 API의 권한 확인 — `docs/architecture/admin-login.md` §2.

관리 화면의 웹 서버가 세션을 확인하고 내부 비밀과 계정 ID를 붙여 부른다(`app.middleware.admin_proxy`). 여기서는
`app.admin_accounts`에서 계정이 켜져 있는지와 권한을 읽는다. 일반 사용자의 쿠키와 토큰은 보지 않는다.
내부 비밀의 설정이 잘못됐으면 `503 ADMIN_LOGIN_UNAVAILABLE`, 그 밖에 하나라도 맞지 않으면 `404 RESOURCE_NOT_FOUND`다(SPEC V8 M-14 — 존재를 숨긴다).
"""

from __future__ import annotations

import uuid
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Literal

from fastapi import HTTPException, Request, status
from kortravelcommon.ops.context import actor_var
from sqlalchemy import select

from app.core.config import settings
from app.core.deps import DbSession
from app.core.openapi import ADMIN, ADMIN_WEB, declares_security
from app.db import session as db_session
from app.models.admin_account import AdminAccount

AdminRole = Literal["admin", "operator", "cpo"]

ADMIN_ROLES: frozenset[str] = frozenset({"admin", "operator", "cpo"})
#: 분리 전의 일반 계정에 남아 있을 수 있는 역할. 이 역할이 있는 계정은 탈퇴·정지 대상에서 빠지고 "로그인 유지"도 받지 않는다.
PRIVILEGED_ROLES = ADMIN_ROLES


@dataclass(frozen=True, slots=True)
class AdminActor:
    """요청을 보낸 관리자."""

    admin_id: uuid.UUID
    username: str
    roles: frozenset[str]


def _not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail={"code": "RESOURCE_NOT_FOUND", "message": "Not found."},
    )


def require_admin_proxy(request: Request) -> None:
    """DB 조회 없이 관리자 로그인 설정과 웹 프록시의 신뢰 여부만 확인한다."""
    if settings.admin_proxy_problem() is not None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "ADMIN_LOGIN_UNAVAILABLE",
                "message": "관리자 로그인 설정을 확인해야 합니다.",
            },
        )
    if getattr(request.state, "admin_proxy", False) is not True:
        raise _not_found()


@declares_security(ADMIN_WEB)
def require_admin_web(request: Request) -> None:
    """관리 화면의 웹 서버가 계정 없이 스스로 보낸 요청(목록 맞추기, 로그인 기록)만 받는다."""
    require_admin_proxy(request)
    if request.state.admin_id is not None:
        raise _not_found()


def require_role(*allowed: AdminRole) -> Callable[[Request, DbSession], Awaitable[AdminActor]]:
    """`require_role("admin")` / `require_role("admin", "operator")` 등 사용."""

    @declares_security(ADMIN)
    async def dependency(request: Request, db: DbSession) -> AdminActor:
        admin_id: uuid.UUID | None = getattr(request.state, "admin_id", None)
        require_admin_proxy(request)
        if admin_id is None:
            raise _not_found()
        account = await db.scalar(select(AdminAccount).where(AdminAccount.admin_id == admin_id))
        # 읽기 트랜잭션을 닫는다 — 외부 호출 동안 풀 커넥션을 쥐지 않게(#621, `get_current_user_id`와 같은 규칙).
        await db_session.release_read_connection(db)
        if account is None or not account.active or account.username is None:
            raise _not_found()
        roles = ADMIN_ROLES.intersection(account.roles)
        if not roles.intersection(allowed):
            raise _not_found()
        request.state.actor = str(admin_id)
        actor_var.set(str(admin_id))
        return AdminActor(admin_id=admin_id, username=account.username, roles=roles)

    return dependency
