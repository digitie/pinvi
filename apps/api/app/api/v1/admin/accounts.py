"""관리자 계정 목록 맞추기, 관리자 로그인 기록, 역할 형식 오류 보고 — `docs/architecture/admin-login.md` §4.

`/admin/internal/*`은 관리 화면의 웹 서버만 부른다. 로그인한 관리자의 요청(계정 ID가 붙은 요청)으로는 열리지 않는다.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status

from app.core.admin_roles_issue_metrics import (
    MAX_REPORT_BYTES,
    parse_admin_roles_issue_report,
    record_admin_roles_issues,
)
from app.core.deps import DbSession
from app.core.rbac import AdminActor, require_admin_web, require_role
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


async def _read_bounded_body(request: Request, limit: int) -> bytes | None:
    """본문을 ``limit``바이트까지만 읽는다. 넘으면 None."""
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > limit:
            return None
    return bytes(body)


@router.post(
    "/roles-issues",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses={400: {"description": "본문 형식 오류 또는 512바이트 초과"}},
)
async def report_admin_roles_issues(
    request: Request,
    admin: Annotated[AdminActor, Depends(require_role("admin", "operator", "cpo"))],
) -> Response:
    """관리자 셸이 받은 역할의 형식 오류 종류를 센다. Origin은 관리 화면의 웹 서버가 확인한다."""
    raw = await _read_bounded_body(request, MAX_REPORT_BYTES)
    issues = parse_admin_roles_issue_report(raw) if raw is not None else None
    if issues is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={"code": "VALIDATION_ERROR", "message": "issues 형식이 맞지 않습니다."},
        )
    record_admin_roles_issues(issues, str(admin.admin_id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)
