"""운영자가 직접 실행하는 읽기 전용 연결 점검."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException
from kortravelcommon.admin_checks import CheckRegistry
from pydantic import BaseModel
from sqlalchemy import text

from app.core.deps import DbSession
from app.core.rbac import require_role
from app.models.user import User
from app.schemas.envelope import Envelope

router = APIRouter(prefix="/admin/api-checks", tags=["admin"])


class AdminCheckResult(BaseModel):
    id: str
    status: Literal["ok", "failed", "timeout", "unconfigured"]
    elapsed_ms: float


@router.post("/{check_id}")
async def run_admin_check(
    check_id: str,
    _admin: Annotated[User, Depends(require_role("admin", "operator"))],
    db: DbSession,
) -> Envelope[AdminCheckResult]:
    async def database() -> bool:
        value: object = await db.scalar(text("SELECT 1"))
        return value == 1

    registry = CheckRegistry({"database": database})
    try:
        result = await registry.run(check_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Unknown API check") from None
    return Envelope.of(AdminCheckResult(**result))
