"""HTTP rate-limit middleware.

Production/staging uses a PostgreSQL fixed-window bucket so multiple Uvicorn
workers and deployment nodes share the same counters. Development/test defaults
to process-local memory to keep unit tests and local shells lightweight.

고정 창 계산·bucket HMAC·메모리 저장소·만료 bucket 청소는 common
`kortravelcommon.web.rate_limit`이 정본이다(공용화 2단계, 2026-12-17). 운영자 차단·허용 override와
같은 문장에서 증가를 결정하는 `_CHECK_SQL`, 로그인 경로의 본문 e-mail 식별, 경로별 정책 표, 저장소
장애 시 fail-closed(`pinvi_rate_limit_fail_open` 기본 False)는 PinVi에 남는다 — 그래서 common
`RateLimitMiddleware` 대신 이 미들웨어가 프리미티브만 쓴다.
"""

from __future__ import annotations

import asyncio
import ipaddress
import json
import logging
import os
import re
import secrets
import uuid
from contextlib import suppress
from dataclasses import dataclass
from datetime import UTC, datetime
from email.message import Message as HeaderMessage
from math import ceil
from typing import Final, Literal, Protocol, cast

from kortravelcommon.web import rate_limit as _common
from pydantic import validate_email
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.core.config import settings
from app.core.errors import build_error
from app.core.map_credentials import Client, Denied, credential, request_client
from app.core.security import InvalidTokenError, decode_access_token
from app.db import session as db_session
from app.db.map_auth import engine_for
from app.middleware.map_auth import map_request

logger = logging.getLogger(__name__)

IdentityKind = Literal["ip", "ip_email", "user", "shared_token"]
BackendName = Literal["memory", "postgres"]

USER_LIMIT_NAMES: Final[tuple[str, ...]] = (
    "authenticated_default",
    "feature_search",
    "storage_upload_urls",
    "trip_exports",
)


def _configured_user_limit(policy_name: str, raw_key: str) -> int | None:
    """_identity_key의 검증된 user prefix만 설정 membership으로 사용한다."""
    if policy_name not in USER_LIMIT_NAMES or not raw_key.startswith("user:"):
        return None
    subject = raw_key[len("user:") :]
    try:
        if str(uuid.UUID(subject)) != subject:
            return None
    except ValueError:
        return None
    return settings.pinvi_rate_limit_user_limit_overrides.get(subject)


def configured_user_bucket_limits() -> dict[tuple[str, str], int]:
    """관리자 관측에도 같은 기존 HMAC identity의 유효 상한을 적용한다. UUID는 응답하지 않는다."""
    return {
        (name, _bucket_hash(name, "user:" + subject)): cap
        for subject, cap in settings.pinvi_rate_limit_user_limit_overrides.items()
        for name in USER_LIMIT_NAMES
    }


LOGIN_PATHS: Final[set[str]] = {"/auth/login", "/mobile/auth/login"}
#: 본문에 이메일 없이 토큰만 오는 경로.
TOKEN_ONLY_PATHS: Final[set[str]] = {
    "/auth/verify-email",
    "/mobile/auth/verify-email",
    "/auth/password/reset",
    "/auth/me/password/reset",
}
AUTH_LOW_PATHS: Final[set[str]] = {
    *LOGIN_PATHS,
    *TOKEN_ONLY_PATHS,
    "/auth/register",
    "/auth/password/reset-request",
    "/auth/me/password/reset-request",
}
#: 틀린 비밀번호를 이메일별로 세는 bucket 이름. 경로 정책이 아니라 `api/login_attempts.py`가 쓴다.
LOGIN_FAILURE_LIMIT_NAME: Final = "login_failure"
OAUTH_LIMIT_PATH_RE: Final[re.Pattern[str]] = re.compile(
    r"^/auth/oauth/(providers|[^/]+/(start|callback))$"
)
TRIP_EXPORT_PATH_RE: Final[re.Pattern[str]] = re.compile(r"^/trips/[^/]+/exports/")
SHARED_TRIP_PATH_RE: Final[re.Pattern[str]] = re.compile(
    r"^/trips/[^/]+/shared/([^/]+)(?:/comments(?:/[^/]+)?)?$"
)


@dataclass(frozen=True)
class RateLimitPolicy:
    name: str
    limit_per_minute: int
    identity_kind: IdentityKind


@dataclass(frozen=True)
class RateLimitOverrideDecision:
    override_id: uuid.UUID
    action: Literal["blocked", "allowed"]
    expires_at: datetime


@dataclass(frozen=True)
class RateLimitStoreResult:
    count: int
    override: RateLimitOverrideDecision | None = None


class RateLimitBackend(Protocol):
    async def hit(
        self,
        *,
        bucket_hash: str,
        limit_name: str,
        window_start: datetime,
        expires_at: datetime,
    ) -> int:
        """Increment a bucket and return the new count."""


class MemoryRateLimitBackend(_common.MemoryRateLimitBackend):
    """common 메모리 저장소에 되돌리기만 더한다."""

    async def release(self, *, bucket_hash: str, window_start: datetime) -> None:
        async with self._lock:
            entry = self._counts.get((bucket_hash, window_start))
            if entry is not None:
                count, expires_at = entry
                self._counts[bucket_hash, window_start] = (max(0, count - 1), expires_at)


class PostgresRateLimitBackend:
    # override와 증가는 같은 statement snapshot에서 결정한다. configured cap이 있으면
    # 과거 allowed는 우회가 아니며 blocked는 생성 순서와 무관하게 우선한다.
    #
    # T-READ-PIN-05: 모든 요청이 handler 앞에서 이 문장을 COMMIT한다. 동기 COMMIT이면 요청마다 WAL flush
    # (fsync)를 기다린다 — 디스크가 밀리는 호스트에서는 상류를 부르지 않는 route도 초 단위였다. 이 표는
    # 1분 창의 개수이고 crash 직전 몇백 ms의 증가를 잃어도 한도 판정이 조금 느슨해질 뿐이므로, 이
    # transaction에만 `synchronous_commit = off`를 건다(`set_config(..., true)` = `SET LOCAL`, COMMIT과 함께
    # 사라져 pool 연결에 남지 않는다). 따로 `SET LOCAL`을 보내면 요청마다 왕복이 하나 늘어 FROM의 한 행
    # 자리에서 함께 평가한다(volatile 함수라 planner가 지우지 않는다). 위치 감사 outbox 등 다른 쓰기에는
    # 걸지 않는다 — 위치정보법 확인자료는 동기 COMMIT을 유지한다.
    _CHECK_SQL: Final = text(
        """
        WITH active_override AS MATERIALIZED (
          SELECT override_id, action, expires_at
          FROM app.rate_limit_overrides
          WHERE bucket_hash = :bucket_hash AND limit_name = :limit_name
            AND revoked_at IS NULL AND expires_at > :now
          ORDER BY CASE WHEN :prefer_blocked THEN action = 'blocked' ELSE false END DESC,
                   created_at DESC
          LIMIT 1
        ), incremented AS (
          INSERT INTO app.rate_limit_buckets (
            bucket_hash, window_start, limit_name, count, expires_at
          )
          SELECT :bucket_hash, :window_start, :limit_name, 1, :expires_at
          WHERE NOT EXISTS (
            SELECT 1 FROM active_override
            WHERE action = 'blocked' OR NOT :prefer_blocked
          )
          ON CONFLICT (bucket_hash, window_start)
          DO UPDATE SET
            count = app.rate_limit_buckets.count + 1,
            limit_name = EXCLUDED.limit_name,
            expires_at = GREATEST(app.rate_limit_buckets.expires_at, EXCLUDED.expires_at),
            updated_at = now()
          RETURNING count
        )
        SELECT COALESCE((SELECT count FROM incremented), 0) AS count,
               active_override.override_id, active_override.action, active_override.expires_at
        FROM (SELECT set_config('synchronous_commit', 'off', true)) AS one_row(value)
        LEFT JOIN active_override ON true
        """
    )

    async def check(
        self,
        *,
        bucket_hash: str,
        limit_name: str,
        window_start: datetime,
        expires_at: datetime,
        now: datetime,
        prefer_blocked: bool = False,
    ) -> RateLimitStoreResult:
        async with db_session.async_session_factory() as session:
            row = (
                await session.execute(
                    self._CHECK_SQL,
                    {
                        "bucket_hash": bucket_hash,
                        "limit_name": limit_name,
                        "window_start": window_start,
                        "expires_at": expires_at,
                        "now": now,
                        "prefer_blocked": prefer_blocked,
                    },
                )
            ).one()
            decision = (
                RateLimitOverrideDecision(
                    override_id=row.override_id,
                    action=cast(Literal["blocked", "allowed"], row.action),
                    expires_at=row.expires_at,
                )
                if row.override_id is not None
                else None
            )
            await session.commit()
            return RateLimitStoreResult(count=int(row._mapping["count"]), override=decision)

    async def hit(
        self,
        *,
        bucket_hash: str,
        limit_name: str,
        window_start: datetime,
        expires_at: datetime,
    ) -> int:
        return await _common_postgres_backend().hit(
            bucket_hash=bucket_hash,
            limit_name=limit_name,
            window_start=window_start,
            expires_at=expires_at,
        )

    _RELEASE_SQL: Final = text(
        """
        UPDATE app.rate_limit_buckets
        SET count = GREATEST(count - 1, 0), updated_at = now()
        FROM (SELECT set_config('synchronous_commit', 'off', true)) AS one_row(value)
        WHERE bucket_hash = :bucket_hash AND window_start = :window_start
        """
    )

    async def release(self, *, bucket_hash: str, window_start: datetime) -> None:
        async with db_session.async_session_factory() as session:
            await session.execute(
                self._RELEASE_SQL, {"bucket_hash": bucket_hash, "window_start": window_start}
            )
            await session.commit()


def _common_postgres_backend() -> _common.PostgresRateLimitBackend:
    # 엔진은 매번 `app.db.session.engine`에서 읽는다(시험이 엔진을 바꿔 끼운다).
    return _common.PostgresRateLimitBackend(db_session.engine, table="app.rate_limit_buckets")


_MEMORY_BACKEND = MemoryRateLimitBackend()
_POSTGRES_BACKEND = PostgresRateLimitBackend()


@dataclass(frozen=True)
class ReservedHit:
    """먼저 세어 둔 한 번. `release_hit`로 되돌린다."""

    count: int
    retry_after: int
    bucket_hash: str
    window_start: datetime


async def reserve_hit(
    *, limit_name: str, raw_key: str, window_seconds: int, now: datetime
) -> ReservedHit:
    window = _common.fixed_window(now, window_seconds)
    bucket_hash = _bucket_hash(limit_name, raw_key)
    count = await _settings_backend().hit(
        bucket_hash=bucket_hash,
        limit_name=limit_name,
        window_start=window.start,
        expires_at=window.expires_at,
    )
    return ReservedHit(count, window.retry_after(now), bucket_hash, window.start)


async def release_hit(reserved: ReservedHit) -> None:
    await _settings_backend().release(
        bucket_hash=reserved.bucket_hash, window_start=reserved.window_start
    )


class RateLimitMiddleware:
    def __init__(self, app: ASGIApp, backend: RateLimitBackend | None = None) -> None:
        self.app = app
        self._backend = backend

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not settings.pinvi_rate_limit_enabled:
            await self.app(scope, receive, send)
            return

        request = Request(scope)
        path = request.url.path
        method = request.method.upper()
        if method == "OPTIONS" or _is_bypass_path(path) or _is_internal_admin_request(request):
            await self.app(scope, receive, send)
            return

        policies = _policies_for_request(path, visitor_known=_visitor_address_known(request))
        body_messages: list[Message] | None = None
        email: str | None = None
        if policies[-1].identity_kind == "ip_email" and _is_json(request):
            body_messages = await _collect_body(receive)
            if body_messages is None:
                too_large = JSONResponse(
                    status_code=413,
                    content=build_error("PAYLOAD_TOO_LARGE", "요청 본문이 너무 큽니다."),
                )
                await too_large(scope, receive, send)
                return
            receive = _replay_receive(body_messages)
            email = _email_from_body(_body_bytes(body_messages))

        now = datetime.now(UTC)
        for policy in policies:
            response = await self._rejection(
                request, path=path, policy=policy, email=email, now=now
            )
            if response is not None:
                await response(scope, receive, send)
                return
        await self.app(scope, receive, send)

    async def _rejection(
        self,
        request: Request,
        *,
        path: str,
        policy: RateLimitPolicy,
        email: str | None,
        now: datetime,
    ) -> JSONResponse | None:
        """이 정책으로 한 번 세고, 거절해야 하면 그 응답을 돌려준다."""
        window_seconds = max(1, settings.pinvi_rate_limit_window_seconds)
        window = _common.fixed_window(now, window_seconds)
        window_start, expires_at = window.start, window.expires_at
        raw_key = _identity_key(request, path=path, policy=policy, email=email)
        bucket_hash = _bucket_hash(policy.name, raw_key)
        configured_limit = _configured_user_limit(policy.name, raw_key)
        effective_limit = (
            configured_limit if configured_limit is not None else policy.limit_per_minute
        )

        override_decision = None
        count = 0
        store_unavailable = False
        # 이 경계에는 저장소 I/O만 둔다. 응답 전송이나 핸들러 오류를 한도 오류로
        # 재분류하면 fail-open에서 이미 실행한 사용자 mutation을 다시 실행할 수 있다.
        try:
            if self._uses_postgres_store() and map_request(request.scope):
                # 지도 요청의 세션별 카운터도 PinVi DB에 남기지 않는다.
                backend = _common.PostgresRateLimitBackend(
                    engine_for(request_client(request)), table="map_auth.rate_limit_buckets"
                )
                count = await backend.hit(
                    bucket_hash=bucket_hash,
                    limit_name=policy.name,
                    window_start=window_start,
                    expires_at=expires_at,
                )
                if secrets.randbelow(64) == 0:
                    await backend.cleanup_expired(now=now, batch_size=256)
            elif self._uses_postgres_store():
                result = await _POSTGRES_BACKEND.check(
                    bucket_hash=bucket_hash,
                    limit_name=policy.name,
                    window_start=window_start,
                    expires_at=expires_at,
                    now=now,
                    prefer_blocked=configured_limit is not None,
                )
                override_decision, count = result.override, result.count
            else:
                count = await self._backend_for_settings().hit(
                    bucket_hash=bucket_hash,
                    limit_name=policy.name,
                    window_start=window_start,
                    expires_at=expires_at,
                )
        except SQLAlchemyError as exc:
            store_unavailable = True
            logger.warning(
                "rate_limit.store_unavailable",
                extra={"error_type": type(exc).__name__, "limit_name": policy.name},
            )

        if store_unavailable and (
            map_request(request.scope) or not settings.pinvi_rate_limit_fail_open
        ):
            return JSONResponse(
                status_code=503,
                content=build_error(
                    "SERVICE_UNAVAILABLE",
                    "요청 한도 확인 저장소를 사용할 수 없습니다.",
                ),
            )

        if override_decision is not None and override_decision.action == "blocked":
            retry_after = max(
                1,
                min(3600, ceil((override_decision.expires_at - now).total_seconds())),
            )
            return JSONResponse(
                status_code=429,
                content=build_error(
                    "RATE_LIMIT_BLOCKED",
                    "운영 정책에 따라 요청이 일시 차단되었습니다.",
                    {
                        "limit_name": policy.name,
                        "override_id": str(override_decision.override_id),
                        "expires_at": override_decision.expires_at.isoformat(),
                    },
                ),
                headers={"Retry-After": str(retry_after)},
            )

        if count > effective_limit:
            retry_after = window.retry_after(now)
            return JSONResponse(
                status_code=429,
                content=build_error(
                    "RATE_LIMITED",
                    "요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.",
                    {"limit": effective_limit, "window_seconds": window_seconds},
                ),
                headers={"Retry-After": str(retry_after)},
            )
        return None

    def _uses_postgres_store(self) -> bool:
        return self._backend is None and _effective_backend_name() == "postgres"

    def _backend_for_settings(self) -> RateLimitBackend:
        if self._backend is not None:
            return self._backend
        return _settings_backend()


def _settings_backend() -> PostgresRateLimitBackend | MemoryRateLimitBackend:
    return _POSTGRES_BACKEND if _effective_backend_name() == "postgres" else _MEMORY_BACKEND


def _effective_backend_name() -> BackendName:
    configured = settings.pinvi_rate_limit_backend.lower().strip()
    if configured == "auto":
        return "postgres" if settings.pinvi_environment in {"production", "staging"} else "memory"
    if configured == "postgres":
        return "postgres"
    return "memory"


def effective_rate_limit_backend_name() -> BackendName:
    return _effective_backend_name()


def rate_limit_policy_for_name(name: str) -> RateLimitPolicy:
    if name == "public":
        return RateLimitPolicy(
            "public",
            settings.pinvi_rate_limit_public_per_minute,
            "ip",
        )
    if name == "auth_low":
        return RateLimitPolicy(
            "auth_low",
            settings.pinvi_rate_limit_auth_per_minute,
            "ip_email",
        )
    if name == "login_ip":
        return RateLimitPolicy(
            "login_ip",
            settings.pinvi_rate_limit_login_ip_per_minute,
            "ip",
        )
    if name == "oauth":
        return RateLimitPolicy(
            "oauth",
            settings.pinvi_rate_limit_oauth_per_minute,
            "ip",
        )
    if name == "storage_upload_urls":
        return RateLimitPolicy(
            "storage_upload_urls",
            settings.pinvi_rate_limit_storage_upload_per_minute,
            "user",
        )
    if name == "feature_search":
        return RateLimitPolicy(
            "feature_search",
            settings.pinvi_rate_limit_feature_search_per_minute,
            "user",
        )
    if name == "trip_exports":
        return RateLimitPolicy(
            "trip_exports",
            settings.pinvi_rate_limit_trip_export_per_minute,
            "user",
        )
    if name == "shared_trip":
        return RateLimitPolicy(
            "shared_trip",
            settings.pinvi_rate_limit_shared_token_per_minute,
            "shared_token",
        )
    if name == "authenticated_default":
        return RateLimitPolicy(
            "authenticated_default",
            settings.pinvi_rate_limit_authenticated_per_minute,
            "user",
        )
    raise KeyError(name)


def rate_limit_policies() -> list[RateLimitPolicy]:
    return [
        rate_limit_policy_for_name(name)
        for name in [
            "public",
            "auth_low",
            "login_ip",
            "oauth",
            "storage_upload_urls",
            "feature_search",
            "trip_exports",
            "shared_trip",
            "authenticated_default",
        ]
    ]


def _policy_for_request(path: str) -> RateLimitPolicy:
    normalized_path = _normalize_path(path)
    if normalized_path.startswith("/public/") or re.fullmatch(
        r"/trips/[^/]+/join-preview", normalized_path
    ):
        return rate_limit_policy_for_name("public")
    if normalized_path in AUTH_LOW_PATHS:
        return rate_limit_policy_for_name("auth_low")
    if OAUTH_LIMIT_PATH_RE.match(normalized_path) or re.fullmatch(
        r"/map-auth/[^/]+/(start|exchange)", normalized_path
    ):
        return rate_limit_policy_for_name("oauth")
    if normalized_path in {"/storage/upload-urls", "/admin/storage/upload-urls"}:
        return rate_limit_policy_for_name("storage_upload_urls")
    if normalized_path in {"/features/in-bounds", "/search", "/weather/markers-in-bounds"}:
        # T-368: weather marker는 /features/in-bounds와 같은 pan/zoom 이벤트로
        # 병렬 호출되므로 같은 버킷이어야 한다 — 다르면 빠른 팬 중 weather marker만
        # 조용히 사라진다.
        return rate_limit_policy_for_name("feature_search")
    if TRIP_EXPORT_PATH_RE.match(normalized_path):
        return rate_limit_policy_for_name("trip_exports")
    if SHARED_TRIP_PATH_RE.match(normalized_path):
        return rate_limit_policy_for_name("shared_trip")
    return rate_limit_policy_for_name("authenticated_default")


def _policies_for_request(path: str, *, visitor_known: bool) -> tuple[RateLimitPolicy, ...]:
    """이 요청을 세는 정책 전부. 경로의 기본 정책이 마지막이다.

    접속 주소가 방문자의 것인지 모르면 주소만으로 세는 낮은 한도를 쓰지 않는다. 본문에 이메일이 없는 경로는 일반
    한도로 센다.
    """
    normalized = _normalize_path(path)
    if not visitor_known and normalized in TOKEN_ONLY_PATHS:
        return (rate_limit_policy_for_name("authenticated_default"),)
    policy = _policy_for_request(path)
    if visitor_known and normalized in LOGIN_PATHS:
        return rate_limit_policy_for_name("login_ip"), policy
    return (policy,)


def _visitor_address_known(request: Request) -> bool:
    """접속 주소가 공인 주소인가. 사설·loopback이면 앞단의 주소일 수 있어 방문자의 것으로 보지 않는다."""
    try:
        address = ipaddress.ip_address(_client_ip(request))
    except ValueError:
        return False
    return (getattr(address, "ipv4_mapped", None) or address).is_global


def _front_address_configured() -> bool:
    """uvicorn이 믿을 앞단 주소(`FORWARDED_ALLOW_IPS`)를 받았는가. 기본값인 loopback만 있으면 받지 않은 것이다."""
    for raw in os.environ.get("FORWARDED_ALLOW_IPS", "").split(","):
        value = raw.strip()
        if value == "*":
            return True
        with suppress(ValueError):
            if not ipaddress.ip_network(value, strict=False).is_loopback:
                return True
    return False


def rate_limit_config_warnings() -> list[str]:
    """시작할 때 남길 경고."""
    if (
        not settings.pinvi_rate_limit_enabled
        or settings.pinvi_environment not in {"production", "staging"}
        or settings.pinvi_rate_limit_client_ip_header.strip()
        or _front_address_configured()
    ):
        return []
    return [
        "FORWARDED_ALLOW_IPS에 앞단 주소가 없습니다. 접속 주소가 공인 주소가 아니면 로그인의 IP별 한도를 쓰지 않습니다."
    ]


def _normalize_path(path: str) -> str:
    if path.startswith("/v1/"):
        return path[3:]
    return path


def _is_bypass_path(path: str) -> bool:
    return any(
        path == bypass or path.startswith(f"{bypass}/")
        for bypass in settings.pinvi_rate_limit_bypass_paths
    )


def _admin_id(request: Request) -> str | None:
    value = getattr(request.state, "admin_id", None)
    return None if value is None else str(value)


def _is_internal_admin_request(request: Request) -> bool:
    """웹 서버가 계정 없이 부르는 요청(계정 목록 맞추기, 로그인 기록).

    횟수는 웹이 제한한다. 여기서도 세면 로그인 실패 기록이 몰릴 때 계정 목록을 맞추지 못해 정상 로그인까지 막힌다.
    """
    return getattr(request.state, "admin_proxy", False) is True and _admin_id(request) is None


def _identity_key(
    request: Request,
    *,
    path: str,
    policy: RateLimitPolicy,
    email: str | None,
) -> str:
    if map_request(request.scope):
        # Gateway checks share an upstream IP. Apply the normal limit per opaque
        # session, never by PinVi JWT subject or a client-supplied account ID.
        match = re.fullmatch(
            r"/map-auth/(fuel|ev|forest|fuel-android)/(session|check|logout)", path
        )
        if match:
            try:
                client, value = credential(
                    request, cast(Client, match[1]), check=match[2] == "check"
                )
            except Denied:
                pass
            else:
                # As with Bearer, only _bucket_hash output goes to storage.
                return f"map:{client}:{value}"
        return f"map:ip:{_client_ip(request)}"
    if policy.identity_kind == "ip":
        return f"ip:{_client_ip(request)}"
    if policy.identity_kind == "ip_email":
        email_part = email or "unknown"
        return f"ip:{_client_ip(request)}:email:{email_part}"
    if policy.identity_kind == "shared_token":
        match = SHARED_TRIP_PATH_RE.match(_normalize_path(path))
        token = match.group(1) if match is not None else "unknown"
        return f"shared:{token}"

    subject = _admin_id(request) or _access_token_subject(request)
    if subject is not None:
        return f"user:{subject}"
    bearer_token = _bearer_token(request)
    if bearer_token:
        return f"bearer:{bearer_token}"
    return f"ip:{_client_ip(request)}"


def rate_limit_identity_key(
    identity_kind: IdentityKind,
    *,
    ip: str | None = None,
    email: str | None = None,
    user_id: str | None = None,
    shared_token: str | None = None,
) -> str:
    if identity_kind == "ip":
        return f"ip:{ip or 'unknown'}"
    if identity_kind == "ip_email":
        email_part = (email or "unknown").strip().lower() or "unknown"
        return f"ip:{ip or 'unknown'}:email:{email_part}"
    if identity_kind == "shared_token":
        return f"shared:{shared_token or 'unknown'}"
    return f"user:{user_id or 'unknown'}"


def _client_ip(request: Request) -> str:
    header_name = settings.pinvi_rate_limit_client_ip_header.strip()
    if header_name:
        header_value = request.headers.get(header_name)
        if header_value:
            return header_value.split(",", 1)[0].strip()
    if request.client is None:
        return "unknown"
    return request.client.host


def _is_json(request: Request) -> bool:
    """FastAPI가 본문을 JSON으로 읽는 조건과 같다."""
    message = HeaderMessage()
    message["content-type"] = request.headers.get("content-type", "")
    subtype = message.get_content_subtype()
    return message.get_content_maintype() == "application" and (
        subtype == "json" or subtype.endswith("+json")
    )


def _access_token_subject(request: Request) -> str | None:
    token = request.cookies.get("pinvi_access")
    if token is None:
        token = _bearer_token(request)
    if token is None:
        return None
    try:
        payload = decode_access_token(token)
    except InvalidTokenError:
        return None
    subject = payload.get("sub")
    return subject if isinstance(subject, str) else None


def _bearer_token(request: Request) -> str | None:
    authorization = request.headers.get("authorization", "")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        return None
    return token


def _bucket_hash(policy_name: str, raw_key: str) -> str:
    return _common.bucket_hash(settings.pinvi_jwt_secret_key, policy_name, raw_key)


def rate_limit_bucket_hash(policy_name: str, raw_key: str) -> str:
    return _bucket_hash(policy_name, raw_key)


_CLEANUP_BATCH_SIZE: Final = 1000


async def cleanup_expired_rate_limit_buckets(*, batch_size: int = _CLEANUP_BATCH_SIZE) -> int:
    """요청과 독립된 짧은 transaction에서 만료 bucket만 제한 수량 정리한다(common `cleanup_expired`)."""
    return await _common_postgres_backend().cleanup_expired(batch_size=batch_size)


class RateLimitBucketCleanup:
    """API lifespan 소유 task. 한도 요청은 이 task나 청소를 기다리지 않는다."""

    def __init__(self, *, interval_seconds: float = 60.0, timeout_seconds: float = 5.0) -> None:
        if interval_seconds <= 0 or timeout_seconds <= 0:
            raise ValueError("청소 주기와 timeout은 양수여야 합니다.")
        self._interval_seconds = interval_seconds
        self._timeout_seconds = timeout_seconds
        self._task: asyncio.Task[None] | None = None

    def start(self) -> None:
        if self._task is None:
            self._task = asyncio.create_task(self._run(), name="rate-limit-bucket-cleanup")

    async def stop(self) -> None:
        if self._task is None:
            return
        task = self._task
        task.cancel()
        try:
            with suppress(asyncio.CancelledError):
                await task
        finally:
            self._task = None

    async def _run(self) -> None:
        while True:
            await asyncio.sleep(self._interval_seconds)
            try:
                # 전체 주기 예산은 한 번만 건다. 한 transaction은 계속 1000행 이하이며,
                # 꽉 찬 batch 뒤에는 다음 batch를 처리해 유입량보다 느린 고정 처리량을 피한다.
                async with asyncio.timeout(self._timeout_seconds):
                    while True:
                        removed = await cleanup_expired_rate_limit_buckets(
                            batch_size=_CLEANUP_BATCH_SIZE
                        )
                        if removed < _CLEANUP_BATCH_SIZE:
                            break
                        await asyncio.sleep(0)
            except (SQLAlchemyError, OSError) as exc:
                # driver close 오류가 외부 취소를 덮어써도 task 종료 의도를 삼키지 않는다.
                task = asyncio.current_task()
                if task is not None and task.cancelling():
                    raise asyncio.CancelledError from None
                # asyncpg 연결 생성의 ConnectionRefusedError와 deadline TimeoutError도
                # OSError다. CancelledError는 BaseException이므로 그대로 전파한다.
                logger.warning(
                    "rate_limit.cleanup_failed",
                    extra={"error_type": type(exc).__name__},
                )


async def _collect_body(receive: Receive) -> list[Message] | None:
    """본문을 모두 모은다. 상한을 넘으면 그만 읽고 None을 준다."""
    messages: list[Message] = []
    size = 0
    while True:
        message = await receive()
        messages.append(message)
        size += len(message.get("body", b""))
        if size > settings.pinvi_rate_limit_body_peek_max_bytes:
            return None
        if message["type"] != "http.request" or not message.get("more_body", False):
            break
    return messages


def _replay_receive(messages: list[Message]) -> Receive:
    index = 0

    async def receive() -> Message:
        nonlocal index
        if index < len(messages):
            message = messages[index]
            index += 1
            return message
        return {"type": "http.request", "body": b"", "more_body": False}

    return receive


def _body_bytes(messages: list[Message]) -> bytes:
    body = b""
    for message in messages:
        if message["type"] == "http.request":
            body += cast(bytes, message.get("body", b""))
    return body


def _email_from_body(body: bytes) -> str | None:
    try:
        payload = json.loads(body)
    except ValueError, RecursionError:
        return None
    if not isinstance(payload, dict):
        return None
    email = payload.get("email")
    if not isinstance(email, str):
        return None
    normalized = email.strip().lower()
    with suppress(ValueError):
        # 로그인·재설정 schema와 같은 정규화. `이름 <주소>` 꼴도 같은 주소로 센다.
        normalized = validate_email(normalized)[1].lower()
    try:
        normalized.encode()
    except UnicodeEncodeError:
        return None
    return normalized or None
