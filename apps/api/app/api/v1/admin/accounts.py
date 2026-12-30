"""관리자 계정 목록 맞추기, 관리자 로그인 기록, 역할 형식 오류 보고 — `docs/architecture/admin-login.md` §4.

`/admin/internal/*`은 관리 화면의 웹 서버만 부른다. 로그인한 관리자의 요청(계정 ID가 붙은 요청)으로는 열리지 않는다.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from fastapi.responses import JSONResponse
from kortravelcommon.web.admin_roles_issues import make_admin_roles_issue_router
from starlette.types import Receive, Scope, Send

from app.core.admin_roles_issue_metrics import COUNTERS
from app.core.config import settings
from app.core.deps import DbSession
from app.core.errors import build_error
from app.core.rbac import AdminActor, require_admin_proxy, require_admin_web, require_role
from app.schemas.admin_accounts import (
    AdminAccountsSyncRequest,
    AdminAuthEventCreate,
    AdminAuthEventEntry,
)
from app.schemas.envelope import Envelope
from app.services.admin_accounts import (
    AdminAccountsConflictError,
    AdminAccountsStaleError,
    list_admin_auth_events,
    record_admin_auth_event,
    sync_admin_accounts,
)

router = APIRouter(prefix="/admin", tags=["admin"])


@router.put(
    "/internal/accounts",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin_web)],
    include_in_schema=False,
)
async def sync_accounts(body: AdminAccountsSyncRequest, db: DbSession) -> Response:
    try:
        await sync_admin_accounts(db, accounts=body.accounts, listed_at=body.listed_at)
    except (AdminAccountsStaleError, AdminAccountsConflictError) as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail={"code": exc.code, "message": str(exc)}
        ) from exc
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/internal/auth-events",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(require_admin_web)],
    include_in_schema=False,
)
async def record_auth_event(body: AdminAuthEventCreate, db: DbSession) -> Response:
    await record_admin_auth_event(db, event=body)
    await db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/auth-events", response_model=Envelope[list[AdminAuthEventEntry]])
async def list_auth_events(
    _admin: Annotated[AdminActor, Depends(require_role("admin", "cpo"))],
    db: DbSession,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> Envelope[list[AdminAuthEventEntry]]:
    rows = await list_admin_auth_events(db, limit=limit)
    return Envelope.of(
        [AdminAuthEventEntry.model_validate(row, from_attributes=True) for row in rows]
    )


async def _report_subject(
    admin: Annotated[AdminActor, Depends(require_role("admin", "operator", "cpo"))],
) -> str:
    return str(admin.admin_id)


def _report_origins() -> list[str]:
    # 관리 웹을 분리한 경우 일반 웹의 출처까지 허용하지 않는다.
    origin = settings.pinvi_admin_web_origin
    return [origin] if origin else settings.pinvi_cors_allowed_origins


def _report_error(status_code: int, code: str, message: str) -> Response:
    if status_code == 400:
        code = "VALIDATION_ERROR"
    return JSONResponse(build_error(code, message), status_code=status_code)


class _ReportRouter(APIRouter):
    async def handle(self, scope: Scope, receive: Receive, send: Send) -> None:
        # 공용 라우터는 Depends보다 먼저 Origin을 검사한다. 그 앞에서 관리 API의 503·404를 지킨다.
        if scope["type"] == "http" and scope["method"] == "POST":
            require_admin_proxy(Request(scope))
        await super().handle(scope, receive, send)


def roles_issue_router() -> APIRouter:
    """웹 서버가 전달한 원래 Origin을 계정 조회 전에 확인하고 관리자별로 집계한다."""
    report = make_admin_roles_issue_router(
        path="/roles-issues",
        operation_id="report_admin_roles_issues_admin_roles_issues_post",
        subject_guard=_report_subject,
        allowed_origins=_report_origins,
        on_report=COUNTERS.report,
        on_dropped=COUNTERS.dropped,
        render_error=_report_error,
    )
    guarded = _ReportRouter()
    guarded.include_router(report)
    return guarded


router.include_router(roles_issue_router())
