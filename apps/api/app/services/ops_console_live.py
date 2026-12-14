"""공용 운영 콘솔 실시간 채널 `WS {ops}/live` 배선(common ops console §5, ADR-022).

- 채널 본체(ticket 검증·nonce 1회 사용·구독 색인·재전송·backpressure·heartbeat·polling 대체)는 common
  `LiveHub`·`build_live_router`다. PinVi는 인증(관리자 세션 → scope)·origin 허용 목록·ticket 비밀만 준다.
- 세션이 API에 있으므로 ticket은 API `POST {ops}/live/ticket`이 발급한다(§5.2-1). 발급과 검증을 같은
  프로세스가 하므로 별도 비밀을 두지 않고 JWT 비밀에서 용도 분리 파생한다(32바이트, JWT 비밀 교체 시 함께 바뀜).
- `LiveHub`는 lifespan에서 만든다(시험이 DB 엔진을 바꿔 끼운다). 라우터는 import 때 만들어야 하므로
  현재 hub에 위임하는 얇은 대리 객체를 넘긴다.
- PinVi trip WS(`/ws/trips/{trip_id}`, ADR-035)와는 별개 채널이다(close code 어휘만 같다).
"""

from __future__ import annotations

import hashlib
import hmac
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, Any, cast
from urllib.parse import urlsplit

from fastapi import Depends, FastAPI
from kortravelcommon.ops.live import DEFAULT_TOPICS, LiveHub, Principal, build_live_router

from app.core.config import settings
from app.core.ops_console import APP_NAME, SCHEMA
from app.core.rbac import require_role
from app.db import session as db_session
from app.models.user import User

AUDIENCE = f"{APP_NAME}-ops-live"
# 관리자 역할 → scope(§10.1). admin·operator는 운영 콘솔 전체(읽기·로그·지표)를 본다. 동작 권한은 REST가 판정한다.
OPS_SCOPES = frozenset({"ops:read", "ops:logs", "ops:metrics"})


ops_user = require_role("admin", "operator")
"""운영 콘솔 주체 의존성 — 한 요청에서 `ops_principal`과 동작 처리기가 같은 callable을 써 한 번만 조회된다."""


async def ops_principal(
    user: Annotated[User, Depends(ops_user)],
) -> Principal:
    """관리자 세션 → common `Principal`(sub = 불투명 user id, 이메일 아님)."""
    return Principal(sub=str(user.user_id), scopes=OPS_SCOPES)


def ticket_key() -> bytes:
    return hmac.new(
        settings.pinvi_jwt_secret_key.encode("utf-8"),
        b"pinvi-ops-console/live-ticket/v1",
        hashlib.sha256,
    ).digest()


def allowed_origins() -> frozenset[str]:
    """`{ops}/live`·ticket 발급을 허용할 관리자 화면 origin(scheme://host[:port], 끝 `/` 없음)."""
    raw = [value for value in settings.kt_ops_live_allowed_origins.split(",") if value.strip()]
    configured = raw or [settings.pinvi_web_base_url]
    origins: set[str] = set()
    for value in configured:
        parts = urlsplit(value.strip())
        if parts.scheme in ("http", "https") and parts.netloc:
            origins.add(f"{parts.scheme}://{parts.netloc}")
    return frozenset(origins)


class _HubProxy:
    """import 때 만든 라우터가 lifespan의 현재 `LiveHub`를 쓰게 한다."""

    hub: LiveHub | None = None

    def _current(self) -> LiveHub:
        if self.hub is None:
            raise RuntimeError("ops live hub is not running")
        return self.hub

    def __getattr__(self, name: str) -> Any:
        return getattr(self._current(), name)


hub_proxy = _HubProxy()
live_router = build_live_router(cast(LiveHub, hub_proxy), authenticate=ops_principal)


def topic_names(scopes: frozenset[str]) -> list[str]:
    return sorted(spec.name for spec in DEFAULT_TOPICS if spec.permits(scopes))


@asynccontextmanager
async def ops_live_lifespan(_app: FastAPI) -> AsyncIterator[None]:
    hub = LiveHub(
        db_session.engine,
        SCHEMA,
        audience=AUDIENCE,
        ticket_keys=ticket_key(),
        allowed_origins=allowed_origins(),
    )
    hub_proxy.hub = hub
    try:
        yield
    finally:
        hub_proxy.hub = None
        await hub.shutdown()
