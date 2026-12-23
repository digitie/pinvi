"""비밀번호 로그인 — 웹(`/auth/login`)과 앱(`/mobile/auth/login`)이 함께 쓴다.

IP별·IP+이메일별 한도는 `RateLimitMiddleware`가 센다. 여기서는 **틀린 비밀번호만** 이메일별로 센다. 계정을 잠그지 않는다 —
한도를 넘으면 그 이메일의 비밀번호 로그인만 창이 끝날 때까지 거절하고, 이미 로그인한 세션과 다른 로그인 방법은 그대로다.
없는 계정도 똑같이 세어 가입 여부를 알리지 않는다.
"""

from __future__ import annotations

from contextlib import suppress
from datetime import UTC, datetime
from typing import Final

from fastapi import HTTPException, status
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.logging import get_logger
from app.db.session import release_read_connection
from app.middleware.rate_limit import (
    LOGIN_FAILURE_LIMIT_NAME,
    ReservedHit,
    release_hit,
    reserve_hit,
)
from app.models.user import User
from app.services.user_registration import InvalidCredentialsError, authenticate

log = get_logger("auth")

LOGIN_FAILURE_WINDOW_SECONDS: Final = 600


async def _reserve(email: str) -> ReservedHit | None:
    if not settings.pinvi_rate_limit_enabled:
        return None
    try:
        return await reserve_hit(
            limit_name=LOGIN_FAILURE_LIMIT_NAME,
            raw_key=f"email:{email.strip().lower()}",
            window_seconds=LOGIN_FAILURE_WINDOW_SECONDS,
            now=datetime.now(UTC),
        )
    except SQLAlchemyError as exc:
        log.warning("auth.login_failure_store_unavailable", error_type=type(exc).__name__)
        if settings.pinvi_rate_limit_fail_open:
            return None
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "SERVICE_UNAVAILABLE",
                "message": "요청 한도 확인 저장소를 사용할 수 없습니다.",
            },
        ) from exc


async def _release(reserved: ReservedHit) -> None:
    try:
        await release_hit(reserved)
    except SQLAlchemyError as exc:
        # 되돌리지 못하면 실패가 하나 더 세어질 뿐이다. 맞는 비밀번호의 로그인을 막지 않는다.
        log.warning("auth.login_failure_release_failed", error_type=type(exc).__name__)


async def authenticate_login(db: AsyncSession, *, email: str, password: str) -> User:
    """`authenticate`와 같은 예외를 내고, 그 이메일의 실패가 한도를 넘었으면 429를 낸다.

    먼저 하나를 세고 비밀번호가 틀린 것이 아니면 되돌린다. 확인한 뒤에 세면 동시에 온 요청이 모두 한도를 지나간다.
    """
    reserved = await _reserve(email)
    limit = settings.pinvi_rate_limit_login_email_failures
    if reserved is not None and reserved.count > limit:
        log.warning("auth.login_failure_limited")
        # 비밀번호를 보지 않았으므로 실패로 세지 않는다.
        await _release(reserved)
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail={
                "code": "RATE_LIMITED",
                "message": "요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.",
                "details": {"limit": limit, "window_seconds": LOGIN_FAILURE_WINDOW_SECONDS},
            },
            headers={"Retry-After": str(reserved.retry_after)},
        )
    wrong_password = False
    try:
        return await authenticate(db, email=email, password=password)
    except InvalidCredentialsError:
        wrong_password = True
        raise
    finally:
        if reserved is not None and not wrong_password:
            # 연결 하나를 쥔 채 되돌리기용 연결을 기다리지 않게 읽기 트랜잭션을 먼저 끝낸다.
            with suppress(SQLAlchemyError):
                await release_read_connection(db)
            await _release(reserved)
