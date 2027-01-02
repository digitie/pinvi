"""모바일 전용 endpoint — `apps/mobile`(Expo Dev Client) 지원.

- VWorld 지도 키: 앱에 번들하지 않고 인증된 클라이언트에 server-issued로 발급(ADR-043). 로그인 없는
  공유 화면은 그 공유 토큰이 유효할 때만 같은 키를 발급한다(`/mobile/shared/{trip_id}/{token}/vworld/token`).
- 모바일 인증(`/mobile/auth/*`): 웹은 httpOnly cookie를 쓰지만 모바일은 cookie를 못 쓰므로
  access/refresh 토큰을 **본문으로** 반환한다(expo-implementation-plan §5 #2). 같은 인증 서비스를
  재사용하며, 웹 `/auth/*`(cookie) 경로는 그대로 둔다.
"""

from __future__ import annotations

import uuid
from typing import Annotated, Any, Literal, cast

from fastapi import APIRouter, Header, HTTPException, Request, Response, status
from sqlalchemy import select

from app.api.login_attempts import authenticate_login
from app.core.config import settings
from app.core.deps import CurrentUserId, DbSession
from app.core.logging import get_logger
from app.core.openapi import MOBILE_LOGOUT, declares_security
from app.models.user import User
from app.schemas.auth import AuthUser, LoginRequest, VerifyEmailRequest
from app.schemas.envelope import Envelope
from app.schemas.mobile import (
    MobileAuthResponse,
    MobileOAuthExchangeRequest,
    MobileOAuthStartRequest,
    MobileRefreshRequest,
    MobileVWorldTokenResponse,
    NativeGoogleExchangeRequest,
    NativeGoogleStartResponse,
)
from app.schemas.oauth import OAuthStartResponse
from app.services.auth_session import (
    RefreshTokenExpiredError,
    RefreshTokenInvalidError,
    issue_user_session,
    refresh_user_session,
    revoke_user_session,
)
from app.services.my_car import car_allowed
from app.services.oauth_google import (
    OAuthError,
    OAuthProviderError,
    OAuthStateInvalidError,
    build_authorize_url,
    consume_mobile_exchange,
    exchange_android_google,
    issue_android_nonce,
    issue_login_state,
)
from app.services.trip import TripNotFoundError, get_trip_for_share_token
from app.services.user_registration import (
    EmailNotVerifiedError,
    InvalidCredentialsError,
    VerificationTokenInvalidError,
    verify_email,
)

router = APIRouter(prefix="/mobile", tags=["mobile"])

log = get_logger("mobile")


def _vworld_key_or_503() -> str:
    if not settings.pinvi_vworld_api_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "VWORLD_NOT_CONFIGURED",
                "message": "VWorld 지도 키가 설정되지 않았습니다.",
            },
        )
    return settings.pinvi_vworld_api_key


@router.get("/vworld/token", response_model=Envelope[MobileVWorldTokenResponse])
async def get_vworld_token(
    current_user_id: CurrentUserId,
) -> Envelope[MobileVWorldTokenResponse]:
    """인증된 모바일 클라이언트에 server-issued VWorld 키를 발급한다 (ADR-043/045).

    웹은 빌드타임 `NEXT_PUBLIC_VWORLD_API_KEY`를 쓰지만, 모바일 앱은 키를 번들하지 않고
    이 endpoint로 받는다(`apps/mobile/lib/config.ts`). 키 미설정 시 503.

    인터림 정책(ADR-045): 현 단계는 raw `PINVI_VWORLD_API_KEY`를 인증된 클라이언트에 발급하는
    "문서화된 운영 제한"이다. `ttl_seconds`는 클라이언트 refetch 힌트이며 서버 강제 만료가
    아니다. 발급은 인증 게이트 + 구조화 감사 로그(user_id/ttl만; 키 원본은 절대 로깅하지 않음)로
    추적한다. 공개 배포 전에는 opaque 단기 token 또는 tile proxy로 대체한다(ADR-045 게이트).
    """
    api_key = _vworld_key_or_503()
    # 감사 로그 — 누가/언제 발급받았는지. 키 원본은 절대 싣지 않는다(ADR-045 §결정 3).
    log.info(
        "mobile.vworld_token_issued",
        user_id=current_user_id,
        ttl_seconds=settings.pinvi_vworld_token_ttl_seconds,
    )
    return Envelope.of(
        MobileVWorldTokenResponse(
            api_key=api_key,
            ttl_seconds=settings.pinvi_vworld_token_ttl_seconds,
        )
    )


@router.get(
    "/shared/{trip_id}/{token}/vworld/token",
    response_model=Envelope[MobileVWorldTokenResponse],
)
async def get_shared_vworld_token(
    trip_id: uuid.UUID,
    token: str,
    db: DbSession,
) -> Envelope[MobileVWorldTokenResponse]:
    """로그인 없는 공유 화면(모바일 `shared/[tripId]/[token]`)의 지도 키 — 공유 토큰 범위 발급.

    웹 공유 화면은 빌드타임 공개 설정 `NEXT_PUBLIC_VWORLD_API_KEY`로 바탕지도를 그린다(로그인 없음).
    모바일은 키를 번들하지 않으므로(ADR-043) 같은 키를 **그 여행의 유효한 공유 토큰을 가진 요청에만** 준다 —
    공유 화면 본문(`GET /trips/{id}/shared/{token}`)과 같은 검증(해제·만료·삭제된 여행은 404)이다. 교통 등
    로그인이 필요한 다른 endpoint의 인증은 바꾸지 않는다. 감사 로그에는 trip_id·ttl만 싣는다(토큰·키 원본 금지).
    """
    try:
        await get_trip_for_share_token(db, trip_id=trip_id, token=token)
    except TripNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    api_key = _vworld_key_or_503()
    log.info(
        "mobile.vworld_token_issued_shared",
        trip_id=str(trip_id),
        ttl_seconds=settings.pinvi_vworld_token_ttl_seconds,
    )
    return Envelope.of(
        MobileVWorldTokenResponse(
            api_key=api_key,
            ttl_seconds=settings.pinvi_vworld_token_ttl_seconds,
        )
    )


def _to_auth_user(user: Any) -> AuthUser:
    return AuthUser(
        user_id=user.user_id,
        email=user.email,
        nickname=user.nickname,
        avatar_url=user.avatar_url,
        status=user.status,
        roles=cast(list[Literal["user", "admin", "operator", "cpo"]], user.roles),
        email_verified_at=user.email_verified_at,
        has_password=bool(user.password_hash),
        oauth_identities=[],
        my_car=True if car_allowed(user) else None,
    )


def _client_meta(request: Request) -> tuple[str | None, str | None]:
    user_agent = request.headers.get("user-agent")
    ip_address = request.client.host if request.client is not None else None
    return user_agent, ip_address


def _mobile_auth_response(user: Any, issue: Any) -> Envelope[MobileAuthResponse]:
    return Envelope.of(
        MobileAuthResponse(
            user=_to_auth_user(user),
            access_token=issue.access_token,
            refresh_token=issue.refresh_token,
            expires_at=issue.expires_at,
        )
    )


@router.post("/auth/login", response_model=Envelope[MobileAuthResponse])
async def mobile_login(
    body: LoginRequest, request: Request, db: DbSession
) -> Envelope[MobileAuthResponse]:
    """모바일 로그인 — access/refresh 토큰을 본문으로 반환(SecureStore 보관용)."""
    try:
        user = await authenticate_login(db, email=body.email, password=body.password)
    except EmailNotVerifiedError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={
                "code": exc.code,
                "message": str(exc),
                "details": {"verification_email_dispatched": False},
            },
        ) from exc
    except InvalidCredentialsError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc

    user_agent, ip_address = _client_meta(request)
    issue = await issue_user_session(
        db,
        user_id=user.user_id,
        user_agent=user_agent,
        ip_address=ip_address,
        remember_me=body.remember_me,
    )
    return _mobile_auth_response(user, issue)


@router.post("/auth/verify-email", response_model=Envelope[MobileAuthResponse])
async def mobile_verify_email(
    body: VerifyEmailRequest, request: Request, db: DbSession
) -> Envelope[MobileAuthResponse]:
    """모바일 이메일 verify — 성공 시 로그인 상태로 토큰을 본문 반환."""
    try:
        user = await verify_email(db, token=body.token)
    except VerificationTokenInvalidError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": exc.code, "message": str(exc), "details": {"token": "invalid"}},
        ) from exc

    user_agent, ip_address = _client_meta(request)
    issue = await issue_user_session(
        db, user_id=user.user_id, user_agent=user_agent, ip_address=ip_address
    )
    return _mobile_auth_response(user, issue)


@router.post("/auth/refresh", response_model=Envelope[MobileAuthResponse])
async def mobile_refresh(
    body: MobileRefreshRequest, request: Request, db: DbSession
) -> Envelope[MobileAuthResponse]:
    """모바일 refresh — 본문 refresh token으로 새 access/refresh 토큰을 회전 발급."""
    user_agent, ip_address = _client_meta(request)
    try:
        refreshed = await refresh_user_session(
            db,
            refresh_token=body.refresh_token,
            user_agent=user_agent,
            ip_address=ip_address,
        )
    except (RefreshTokenExpiredError, RefreshTokenInvalidError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc

    return _mobile_auth_response(refreshed.user, refreshed.issue)


@router.post("/auth/logout", status_code=status.HTTP_204_NO_CONTENT)
@declares_security(MOBILE_LOGOUT)
async def mobile_logout(
    body: MobileRefreshRequest,
    db: DbSession,
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    """모바일 logout — 본문 refresh token으로 세션 폐기 + Bearer access JWT 무효화(#672)."""
    scheme, _, credential = (authorization or "").partition(" ")
    access_token = credential.strip() if scheme.lower() == "bearer" else None
    await revoke_user_session(
        db, refresh_token=body.refresh_token, access_token=access_token or None
    )


@router.post("/auth/oauth/google/start", response_model=Envelope[OAuthStartResponse])
async def mobile_oauth_google_start(
    db: DbSession, body: MobileOAuthStartRequest | None = None
) -> Envelope[OAuthStartResponse]:
    """모바일 Google OAuth 시작 — authorize URL 발급.

    웹 `/auth/oauth/google/start`와 같은 state/PKCE 발급을 쓰되 `return_to`를 앱 딥링크
    (`pinvi_mobile_oauth_redirect`)로 둔다. 공통 callback이 이 흐름을 모바일로 인지해 쿠키 대신
    1회용 code를 `pinvi://oauth?code=`로 돌려준다. 앱은 그 URL을
    `WebBrowser.openAuthSessionAsync`로 받아 `/mobile/auth/oauth/exchange`로 교환한다.
    """
    if not (settings.pinvi_google_oauth_client_id and settings.pinvi_google_oauth_client_secret):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "OAUTH_NOT_CONFIGURED", "message": "Google OAuth 미설정."},
        )
    state, nonce, code_verifier = await issue_login_state(
        db,
        mode="login",
        return_to=settings.pinvi_mobile_oauth_redirect,
        remember_me=body.remember_me if body is not None else False,
    )
    url = build_authorize_url(state=state, nonce=nonce, code_verifier=code_verifier)
    return Envelope.of(OAuthStartResponse(authorize_url=url))


@router.post("/auth/oauth/exchange", response_model=Envelope[MobileAuthResponse])
async def mobile_oauth_exchange(
    body: MobileOAuthExchangeRequest, request: Request, db: DbSession
) -> Envelope[MobileAuthResponse]:
    """1회용 OAuth code → access/refresh 토큰. callback이 발급한 code를 토큰과 교환."""
    try:
        exchange = await consume_mobile_exchange(db, code=body.code)
    except OAuthStateInvalidError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc

    user = await db.scalar(
        select(User).where(User.user_id == exchange.user_id, User.deleted_at.is_(None))
    )
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail={"code": "TOKEN_INVALID", "message": "사용자를 찾을 수 없습니다."},
        )

    return await _issue_oauth_session(db, request, user, exchange.remember_me)


async def _issue_oauth_session(
    db: DbSession, request: Request, user: User, remember_me: bool
) -> Envelope[MobileAuthResponse]:
    user_agent, ip_address = _client_meta(request)
    try:
        issue = await issue_user_session(
            db,
            user_id=user.user_id,
            user_agent=user_agent,
            ip_address=ip_address,
            remember_me=remember_me,
        )
    except RefreshTokenInvalidError as exc:
        raise HTTPException(403, detail={"code": exc.code, "message": str(exc)}) from exc
    return _mobile_auth_response(user, issue)


def _native_google_client_id() -> str:
    client_id = settings.pinvi_google_oauth_client_id.strip()
    if not client_id:
        raise HTTPException(
            503, detail={"code": "OAUTH_NOT_CONFIGURED", "message": "Google OAuth 미설정."}
        )
    return client_id


@router.post("/auth/oauth/google/native/start")
async def mobile_native_google_start(
    body: MobileOAuthStartRequest, db: DbSession, response: Response
) -> Envelope[NativeGoogleStartResponse]:
    """Android Google 로그인에 사용할 1회용 nonce를 발급한다."""
    client_id = _native_google_client_id()
    nonce = await issue_android_nonce(db, client_id=client_id, remember_me=body.remember_me)
    response.headers["Cache-Control"] = "no-store"
    return Envelope.of(NativeGoogleStartResponse(client_id=client_id, nonce=nonce))


@router.post("/auth/oauth/google/native/exchange")
async def mobile_native_google_exchange(
    body: NativeGoogleExchangeRequest, request: Request, db: DbSession, response: Response
) -> Envelope[MobileAuthResponse]:
    """Google ID 토큰을 검증하고 기존 PinVi 모바일 세션을 발급한다."""
    try:
        user, remember = await exchange_android_google(
            db, client_id=_native_google_client_id(), nonce=body.nonce, id_token=body.id_token
        )
    except OAuthError as exc:
        # 로그인 자격 오류로 기존 앱 세션의 401 갱신·재전송을 유발하지 않는다.
        raise HTTPException(
            503 if isinstance(exc, OAuthProviderError) else 400,
            detail={"code": exc.code, "message": str(exc)},
        ) from exc
    response.headers["Cache-Control"] = "no-store"
    return await _issue_oauth_session(db, request, user, remember)
