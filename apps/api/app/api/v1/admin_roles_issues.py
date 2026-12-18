"""`POST /auth/me/roles-issues` — 관리자 셸의 세션 역할 형식 오류 보고(`docs/api/auth.md` §3.6).

본문은 오류 종류 목록(`{"issues": ["unknown-role"]}`)뿐이고, 결과는 Prometheus counter
`pinvi_web_admin_roles_issues_total{issue}` 하나다(`app.core.admin_roles_issue_metrics`).

- 로그인 사용자만(`CurrentUserId` — 웹 cookie). 역할은 묻지 않는다: 역할 형식이 틀린 계정이 보내는 보고다.
- ``Origin``이 반드시 있어야 하고 CORS 허용 origin 중 하나여야 한다(없거나 다르면 403). 브라우저 beacon·fetch는
  POST에 Origin을 항상 붙이므로, 다른 사이트의 페이지가 로그인한 브라우저로 지표를 부풀리지 못한다. beacon이
  CORS 사전 요청 없이 보낼 수 있게 ``text/plain`` 본문도 받는데, 그 경로의 위조도 이 Origin 검사가 막는다.
  헤더를 마음대로 쓰는 비브라우저 client는 사용자별·worker별 상한이 묶는다.
- 본문 512바이트 상한, 형식 오류는 400. 형식이 맞으면 상한에 걸려도 204(브라우저는 모른다).
"""

from __future__ import annotations

from fastapi import APIRouter, Request, Response, status
from fastapi.responses import JSONResponse

from app.core.admin_roles_issue_metrics import (
    MAX_REPORT_BYTES,
    parse_admin_roles_issue_report,
    record_admin_roles_issues,
)
from app.core.config import settings
from app.core.deps import CurrentUserId
from app.core.errors import build_error

router = APIRouter(prefix="/auth", tags=["auth"])

_NO_STORE = {"cache-control": "no-store"}


def _origin_allowed(request: Request) -> bool:
    origin = request.headers.get("origin")
    if not origin:
        return False
    allowed = {value.rstrip("/") for value in settings.pinvi_cors_allowed_origins}
    return origin.rstrip("/") in allowed


async def _read_bounded_body(request: Request, limit: int) -> bytes | None:
    """본문을 ``limit``바이트까지만 읽는다. 넘으면 None(나머지는 읽지 않는다)."""
    declared = request.headers.get("content-length")
    if declared is not None:
        try:
            if int(declared) > limit:
                return None
        except ValueError:
            return None
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > limit:
            return None
    return bytes(body)


@router.post(
    "/me/roles-issues",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses={
        400: {"description": "본문 형식 오류 또는 512바이트 초과"},
        403: {"description": "Origin 없음 또는 허용 origin 아님"},
    },
)
async def report_admin_roles_issues(request: Request, user_id: CurrentUserId) -> Response:
    """세션 역할 형식 오류 종류를 센다(관리자 셸 `onIssue`, 페이지 적재당 1회)."""
    if not _origin_allowed(request):
        return JSONResponse(
            status_code=status.HTTP_403_FORBIDDEN,
            content=build_error("ORIGIN_REQUIRED", "허용된 Origin에서만 보낼 수 있습니다."),
            headers=_NO_STORE,
        )
    raw = await _read_bounded_body(request, MAX_REPORT_BYTES)
    issues = parse_admin_roles_issue_report(raw) if raw is not None else None
    if issues is None:
        return JSONResponse(
            status_code=status.HTTP_400_BAD_REQUEST,
            content=build_error("VALIDATION_ERROR", "issues 형식이 맞지 않습니다."),
            headers=_NO_STORE,
        )
    record_admin_roles_issues(issues, user_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT, headers=_NO_STORE)
