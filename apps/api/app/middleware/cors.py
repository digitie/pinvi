"""브라우저의 다른 출처 요청 허용(`docs/api/common.md` §10)."""

from __future__ import annotations

from fastapi.middleware.cors import CORSMiddleware
from starlette.datastructures import Headers
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import settings
from app.middleware import map_auth

UPLOAD_PATH = "/storage/uploads/"


class PinviCORSMiddleware:
    """일반 웹의 출처는 전체 API를, 따로 연 관리 화면의 출처는 파일 올리기만 부를 수 있다.

    관리 화면의 다른 요청은 모두 관리 웹 서버를 거친다(`docs/architecture/admin-login.md` §8). 올리기는 서명된 주소로
    하므로 쿠키를 허용하지 않는다.
    """

    def __init__(self, app: ASGIApp) -> None:
        self._app = app
        self._default = CORSMiddleware(
            app,
            allow_origins=settings.pinvi_cors_allowed_origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
            expose_headers=["ETag", "Retry-After", "X-Request-ID"],
        )
        self._admin_origin = settings.pinvi_admin_web_origin
        self._admin_upload = CORSMiddleware(
            app,
            allow_origins=[self._admin_origin] if self._admin_origin else [],
            allow_methods=["PUT"],
            allow_headers=["*"],
        )

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and map_auth.map_request(scope):
            await map_auth.serve(self._app, scope, receive, send)
            return
        admin_upload = (
            self._admin_origin
            and scope["type"] == "http"
            and scope["path"].startswith(UPLOAD_PATH)
            and Headers(scope=scope).get("origin") == self._admin_origin
        )
        await (self._admin_upload if admin_upload else self._default)(scope, receive, send)
