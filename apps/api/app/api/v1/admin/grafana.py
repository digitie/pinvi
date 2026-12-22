"""관리자 Grafana 화면의 상태 확인."""

from typing import Annotated, Literal

import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.core.config import settings
from app.core.rbac import require_role
from app.models.user import User
from app.schemas.envelope import Envelope
from app.services import ops_system

router = APIRouter(prefix="/admin/grafana", tags=["admin"])


class AdminGrafanaHealth(BaseModel):
    status: Literal["ok", "degraded"]
    message: str


@router.get("/health")
async def get_grafana_health(
    _admin: Annotated[User, Depends(require_role("admin", "operator"))],
) -> Envelope[AdminGrafanaHealth]:
    """Grafana `/api/health`를 서버에서 확인한다. 내부 주소와 예외 원문은 돌려주지 않는다."""
    async with httpx.AsyncClient(
        timeout=httpx.Timeout(ops_system.SYSTEM_PROBE_TIMEOUT_SECONDS), follow_redirects=False
    ) as client:
        result = await ops_system.probe_http(
            client,
            name="grafana",
            label="Grafana",
            base_url=settings.pinvi_grafana_health_url,
            path="/api/health",
        )
    healthy = result.status == "ok"
    return Envelope.of(
        AdminGrafanaHealth(
            status="ok" if healthy else "degraded",
            message="Grafana health 확인" if healthy else "Grafana health 확인 필요",
        )
    )
