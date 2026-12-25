"""FastAPI 의존성 — DB session / 현재 사용자 / RBAC.

Sprint 1 시점에는 DB session + 현재 사용자만. Admin / location_audit는 Sprint 2~3에서.
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Cookie, Depends, Header, HTTPException, Request, status
from kortravelcommon.ops.context import actor_var
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.openapi import USER, declares_security
from app.core.security import InvalidTokenError, decode_access_token
from app.db import session as db_session
from app.models.user import User


async def get_db() -> AsyncIterator[AsyncSession]:
    # 모듈 속성으로 동적 참조 — 통합 테스트가 `db_session.async_session_factory` 를
    # 함수 스코프 엔진으로 monkeypatch 한다. `from ... import async_session_factory`
    # 로 이름을 박으면 import 순서(테스트 모듈이 app 을 top-level import 하는 경우)에
    # 따라 패치 이전의 기본(localhost) 팩토리를 잡아 "relation app.users does not
    # exist" 가 난다.
    async with db_session.async_session_factory() as session:
        yield session


DbSession = Annotated[AsyncSession, Depends(get_db)]


def _bearer_token(authorization: str | None) -> str | None:
    """`Authorization: Bearer <jwt>` → 토큰. 모바일 앱은 cookie 대신 Bearer를 쓴다."""
    if not authorization:
        return None
    scheme, _, credential = authorization.partition(" ")
    if scheme.lower() != "bearer" or not credential.strip():
        return None
    return credential.strip()


@declares_security(USER)
async def get_current_user_id(
    request: Request,
    db: DbSession,
    pinvi_access: Annotated[str | None, Cookie(alias="pinvi_access")] = None,
    authorization: Annotated[str | None, Header()] = None,
) -> str:
    """access JWT 추출(웹=`pinvi_access` cookie / 모바일=`Authorization: Bearer`) +
    사용자 상태와 token version 검증."""
    access_token = pinvi_access or _bearer_token(authorization)
    if not access_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_INVALID", "message": "인증 정보가 없습니다."},
        )
    try:
        payload = decode_access_token(access_token)
    except InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_INVALID", "message": str(exc)},
        ) from exc
    subject = payload.get("sub")
    if not isinstance(subject, str):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_INVALID", "message": "토큰 sub 클레임이 잘못되었습니다."},
        )
    try:
        user_id = uuid.UUID(subject)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_INVALID", "message": "토큰 sub 클레임이 잘못되었습니다."},
        ) from exc

    user = await db.scalar(
        select(User).where(
            User.user_id == user_id,
            User.deleted_at.is_(None),
            User.is_active.is_(True),
        )
    )
    if user is None or user.status in {"disabled", "pending_delete", "deleted"}:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_INVALID", "message": "사용자를 찾을 수 없습니다."},
        )

    current_version = user.access_token_version or 0
    token_version = payload.get("token_version")
    if token_version is None:
        if current_version != 0:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail={"code": "TOKEN_INVALID", "message": "토큰 버전이 만료되었습니다."},
            )
    elif (
        not isinstance(token_version, int)
        or isinstance(token_version, bool)
        or token_version != current_version
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_INVALID", "message": "토큰 버전이 만료되었습니다."},
        )

    request.state.user_id = str(user.user_id)
    # 운영 콘솔 관측 기록의 actor(불투명 사용자 id, 이메일 아님 — common ops console §10): 요청 로그는
    # `state.actor`, system 로그·호출 로그는 common contextvar를 읽는다.
    request.state.actor = str(user.user_id)
    actor_var.set(str(user.user_id))
    # 인증 조회가 연 읽기 트랜잭션을 여기서 닫는다 — 핸들러가 외부 호출(Map·weather)을 하는
    # 동안 커넥션을 쥐고 있지 않게. 핸들러의 다음 쿼리는 새 트랜잭션을 연다.
    await db_session.release_read_connection(db)
    return str(user.user_id)


CurrentUserId = Annotated[str, Depends(get_current_user_id)]
