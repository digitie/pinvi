"""관리 화면의 웹 서버가 보낸 요청을 알아본다 — `docs/architecture/admin-login.md` §2.

웹 서버는 관리자의 세션과 Origin을 확인한 뒤 `/admin/*`를 부르면서 아래 헤더를 붙인다.

- `X-Pinvi-Admin-Proxy-Secret`: 내부 비밀(`PINVI_ADMIN_PROXY_SECRET`)
- `X-Pinvi-Actor`: 로그인한 계정의 ID. 계정이 없는 내부 요청에는 없다. 옛 이름 `X-Pinvi-Admin-Id`도 같은 값으로
  함께 온다. 하나만 와도 받고, 두 값이 다르면 요청을 인정하지 않는다
- `X-Pinvi-Admin-Client-Ip`: 웹 서버가 본 접속 주소. 작업 기록의 주소가 웹 서버 주소로 남지 않게 한다

비밀이 없거나 잘못 설정됐으면 어떤 요청도 인정하지 않는다(권한 확인이 503으로 답한다). 비밀이 맞으면 `request.state.admin_proxy`를 참으로 두고, 일반 사용자의 쿠키와 `Authorization`은 버린다. 맞지 않으면 아무 표시도
하지 않는다(권한 확인이 404로 답한다). 이 헤더들은 어느 경우에도 안쪽으로 넘기지 않는다. 가장 바깥에 둔다.
"""

from __future__ import annotations

import ipaddress
import uuid

from kortravelcommon.auth import constant_time_equal
from starlette.types import ASGIApp, Receive, Scope, Send

from app.core.config import settings

SECRET_HEADER = "X-Pinvi-Admin-Proxy-Secret"  # noqa: S105 — 헤더 이름
ACCOUNT_HEADER = "X-Pinvi-Actor"
LEGACY_ACCOUNT_HEADER = "X-Pinvi-Admin-Id"
CLIENT_IP_HEADER = "X-Pinvi-Admin-Client-Ip"

_OWN = {
    name.lower().encode()
    for name in (SECRET_HEADER, ACCOUNT_HEADER, LEGACY_ACCOUNT_HEADER, CLIENT_IP_HEADER)
}
_USER_CREDENTIALS = {b"cookie", b"authorization"}


def _uuid(value: str | None) -> uuid.UUID | None:
    try:
        return uuid.UUID(value) if value else None
    except ValueError:
        return None


def _ip(value: str | None) -> str | None:
    try:
        return str(ipaddress.ip_address(value)) if value else None
    except ValueError:
        return None


class AdminProxyMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] not in ("http", "websocket"):
            await self.app(scope, receive, send)
            return
        headers: list[tuple[bytes, bytes]] = scope["headers"]
        # 이름이 두 번 온 헤더는 믿지 않는다(빈 값으로 본다).
        sent: dict[bytes, str] = {}
        for name, value in headers:
            if name in _OWN:
                sent[name] = "" if name in sent else value.decode("latin-1")
        if not sent:
            await self.app(scope, receive, send)
            return

        accounts = [
            sent[name]
            for name in (ACCOUNT_HEADER.lower().encode(), LEGACY_ACCOUNT_HEADER.lower().encode())
            if name in sent
        ]
        expected = settings.pinvi_admin_proxy_secret.get_secret_value()
        verified = (
            scope["type"] == "http"
            and scope["path"].startswith("/admin/")
            and settings.admin_proxy_problem() is None
            and len(set(accounts)) <= 1
            and constant_time_equal(sent.get(SECRET_HEADER.lower().encode(), ""), expected)
        )
        dropped = _OWN | _USER_CREDENTIALS if verified else _OWN
        scope = {**scope, "headers": [item for item in headers if item[0] not in dropped]}
        if verified:
            state = dict(scope.get("state") or {})
            state["admin_proxy"] = True
            state["admin_id"] = _uuid(accounts[0] if accounts else None)
            scope["state"] = state
            client_ip = _ip(sent.get(CLIENT_IP_HEADER.lower().encode()))
            scope["client"] = (client_ip, 0) if client_ip else None
        await self.app(scope, receive, send)
