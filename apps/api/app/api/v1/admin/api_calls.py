"""`/admin/api-calls` — 아웃바운드 호출 기록(`ops_console.ops_call_log`, common ops console §9.2) 읽기 전용."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.engine import RowMapping

from app.core.deps import DbSession
from app.core.rbac import require_role
from app.models.ops_console import ops_call_log
from app.models.user import User
from app.schemas.admin import AdminApiCallEntry
from app.schemas.envelope import Envelope

router = APIRouter(prefix="/admin/api-calls", tags=["admin"])


@router.get("", response_model=Envelope[list[AdminApiCallEntry]])
async def list_api_calls(
    _admin: Annotated[User, Depends(require_role("admin", "operator"))],
    db: DbSession,
    provider: Annotated[str | None, Query(max_length=64)] = None,
    status_code: Annotated[int | None, Query(ge=100, le=599)] = None,
    error_class: Annotated[str | None, Query(max_length=200)] = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
) -> Envelope[list[AdminApiCallEntry]]:
    c = ops_call_log.c
    filters: list[Any] = [c.direction == "outbound"]
    if provider:
        filters.append(c.target == provider)
    if status_code is not None:
        filters.append(c.status == status_code)
    if error_class:
        filters.append(c.error_class == error_class)
    result = await db.execute(
        select(ops_call_log)
        .where(*filters)
        .order_by(c.started_at.desc(), c.call_id.desc())
        .limit(limit)
    )
    return Envelope.of([_to_entry(row) for row in result.mappings()])


def _to_entry(row: RowMapping) -> AdminApiCallEntry:
    status = row["status"]
    error_class = row["error_class"]
    if error_class is not None:
        message: str | None = f"외부 HTTP 요청 실패: {error_class.rsplit('.', 1)[-1]}"
    elif status is not None and status >= 400:
        message = f"HTTP {status}"
    else:
        message = None
    return AdminApiCallEntry(
        log_id=row["call_id"],
        provider=row["target"],
        endpoint=row["url"],
        status_code=status,
        latency_ms=row["duration_ms"],
        error_class=error_class,
        error_message=message,
        request_id=row["request_id"],
        occurred_at=row["started_at"],
    )
