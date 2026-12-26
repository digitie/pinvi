"""`/admin/ops/pinvi/*` — kor-travel-map ETL 운영 요약과 동기화 상태(PinVi 쪽은 공용 `{ops}` 카탈로그·패널)."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.clients.kor_travel_map_admin import KorTravelMapAdminClientDep
from app.core.deps import get_db
from app.core.rbac import AdminActor, require_role
from app.schemas.admin import AdminEtlSummary
from app.schemas.envelope import Envelope
from app.schemas.health import CacheTargetSyncStatus
from app.services.admin_etl import build_admin_etl_summary
from app.services.cache_target_status import cache_target_sync_status

router = APIRouter(prefix="/admin/ops/pinvi", tags=["admin"])


@router.get("/etl-summary", response_model=Envelope[AdminEtlSummary])
async def get_admin_etl_summary(
    _admin: Annotated[AdminActor, Depends(require_role("admin", "operator"))],
    admin_client: KorTravelMapAdminClientDep,
) -> Envelope[AdminEtlSummary]:
    """Admin ETL 화면의 Map 요약.

    feature/provider ETL 상태는 kor-travel-map `/v1/ops/*`에서 읽는다. upstream 일부 장애는 화면을 막지 않고
    `kor_travel_map.status=degraded|down`으로 반환한다. PinVi Dagster 등록부 비교는 `{ops}/dagster/catalog`,
    outbox·보존 요약은 `{ops}/panels`다.
    """
    return Envelope.of(await build_admin_etl_summary(admin_client))


@router.get("/cache-target-sync", response_model=Envelope[CacheTargetSyncStatus])
async def get_admin_cache_target_sync(
    _admin: Annotated[AdminActor, Depends(require_role("admin", "operator"))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Envelope[CacheTargetSyncStatus]:
    """Map cache target 동기화의 저장된 상태(진행 위치, 밀린 수, 마지막 오류 코드)."""
    return Envelope(data=await cache_target_sync_status(db))
