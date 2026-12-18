"""HTTP security headers for API responses.

헤더 계산·미들웨어는 common `kortravelcommon.web.security_headers`가 정본이다(공용화 2단계,
2026-12-17). PinVi는 `Permissions-Policy: geolocation=(self)`를 더하고, HSTS는 실제 https 요청이거나
`pinvi_environment == "production"`일 때만 싣는다(`X-Forwarded-Proto`는 믿지 않는다 — #344).
500 응답은 미들웨어 밖이라 아래 exception handler가 같은 헤더를 붙인다(#343).
"""

from __future__ import annotations

import logging
from typing import Final

from kortravelcommon.ops.context import request_id_var
from kortravelcommon.ops.request_log import route_template
from kortravelcommon.web import security_headers as _common
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.types import ASGIApp

from app.core.config import settings
from app.core.errors import build_error

PINVI_EXTRA_HEADERS: Final[dict[str, str]] = {"Permissions-Policy": "geolocation=(self)"}


def _force_hsts() -> bool:
    return settings.pinvi_environment == "production"


class SecurityHeadersMiddleware(_common.SecurityHeadersMiddleware):
    """common 순수 ASGI 미들웨어 + PinVi 값. HSTS 강제 여부는 미들웨어 stack을 만들 때 읽는다."""

    def __init__(self, app: ASGIApp) -> None:
        super().__init__(app, force_hsts=_force_hsts(), extra=PINVI_EXTRA_HEADERS)


_unhandled_log = logging.getLogger("pinvi.http")


def _fallback_server_error_response() -> JSONResponse:
    return JSONResponse(
        status_code=500,
        content=build_error("INTERNAL_ERROR", "서버 오류가 발생했습니다."),
    )


async def security_headers_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """500 handler that attaches baseline security headers to the error response.

    Registered on the app (ServerErrorMiddleware) rather than caught in the
    SecurityHeadersMiddleware: Starlette's ServerErrorMiddleware still re-raises
    ``exc`` after sending this response, so the traceback is logged by the server and
    tests asserting exception propagation keep working — while real clients still get a
    500 carrying X-Content-Type-Options/X-Frame-Options/CSP (#343, replaces the
    swallow-in-middleware approach that broke rollback tests).
    """
    # 운영 콘솔 system 로그(`ops_log`)에 남긴다 — uvicorn.error는 root로 전파되지 않고, 이 시점엔 요청 ID
    # 미들웨어가 contextvar를 이미 되돌렸으므로 `state.request_id`를 다시 묶는다. 예외 원문은 형식 이름만(가림).
    rid = getattr(request.state, "request_id", None)
    token = request_id_var.set(rid if isinstance(rid, str) else None)
    try:
        _unhandled_log.error(
            "http.unhandled %s %s | %s",
            request.method,
            route_template(request.scope) or "<unmatched>",  # ops_request_log.route와 같은 템플릿
            f"{type(exc).__module__}.{type(exc).__qualname__}",
            extra={"event": "http.unhandled"},
        )
    finally:
        request_id_var.reset(token)
    response = _fallback_server_error_response()
    apply_security_headers(
        response,
        path=request.url.path,
        secure_transport=_is_secure_request(request),
    )
    return response


def apply_security_headers(
    response: Response,
    *,
    path: str,
    secure_transport: bool = False,
) -> None:
    _common.apply_security_headers(
        response,
        path=path,
        secure_transport=secure_transport,
        force_hsts=_force_hsts(),
        extra=PINVI_EXTRA_HEADERS,
    )


def _is_secure_request(request: Request) -> bool:
    # Deliberately does NOT trust ``X-Forwarded-Proto``: any client can set that
    # header, which would let an attacker force an ``Strict-Transport-Security``
    # response over plain HTTP (#344).
    return request.url.scheme == "https"
