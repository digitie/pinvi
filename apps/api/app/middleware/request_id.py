"""요청 ID — common `RequestIdMiddleware`(openapi M4·M4.1, ops console §9.1) + structlog 결박.

- 요청 ID는 common 미들웨어가 정한다: 수신 `X-Request-ID`는 `pinvi_ops_trust_incoming_request_id`가 켜졌을 때만
  (M4.1 형식이면) 재사용하고, 아니면 UUID v4를 발급한다 — 브라우저가 고른 값으로 남의 타임라인을 섞지 못하게.
  응답 헤더 `X-Request-ID`, `request.state.request_id`, common contextvar(호출 로그·로그 handler·요청 로그가 읽음)에
  같은 값을 둔다.
- `StructlogRequestContextMiddleware`는 그 값을 structlog contextvars(`request_id`·`path`·`method`)에 묶는다
  (`docs/integrations/loki.md` §3). 반드시 common 미들웨어 **안쪽**에 둔다.
"""

from __future__ import annotations

from typing import Any

import structlog
from kortravelcommon.ops.request_id import RequestIdMiddleware as CommonRequestIdMiddleware
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import settings


class RequestIdMiddleware(CommonRequestIdMiddleware):
    """common 미들웨어에 PinVi 신뢰 정책(설정)을 묶는다."""

    def __init__(self, app: ASGIApp) -> None:
        super().__init__(app, trust_incoming=_trust_incoming)


def _trust_incoming(_scope: Scope) -> bool:
    return settings.pinvi_ops_trust_incoming_request_id


class StructlogRequestContextMiddleware:
    """common 요청 ID를 structlog contextvars에 묶는다(순수 ASGI)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope.get("type") not in ("http", "websocket"):
            await self.app(scope, receive, send)
            return
        state: dict[str, Any] = scope.get("state") or {}
        structlog.contextvars.bind_contextvars(
            request_id=state.get("request_id"),
            path=scope.get("path"),
            method=scope.get("method", "WEBSOCKET"),
        )
        try:
            await self.app(scope, receive, send)
        finally:
            # 다음 요청에 영향 없도록 clear
            structlog.contextvars.clear_contextvars()
