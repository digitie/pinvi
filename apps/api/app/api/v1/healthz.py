"""`/health*` — `docs/api/health.md`."""

from __future__ import annotations

import os
import re
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse
from kortravelcommon.health import ProbeFailure, bounded_probe, liveness, readiness_status_code
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app import __version__
from app.core.config import settings
from app.core.deps import get_db
from app.schemas.health import (
    AdminLoginHealthResponse,
    CacheTargetSyncHealthResponse,
    FeatureReferenceReconciliationHealthResponse,
    HealthDbResponse,
    HealthResponse,
    ReadinessResponse,
    VersionResponse,
)
from app.services.cache_target_status import cache_target_sync_status

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse.model_validate(liveness())


@router.get("/health/db", response_model=HealthDbResponse)
async def health_db(
    db: Annotated[AsyncSession, Depends(get_db)],
) -> HealthDbResponse:
    probe = await bounded_probe(lambda: db.execute(text("SELECT 1")))
    if isinstance(probe, ProbeFailure):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "DB_UNAVAILABLE",
                "message": "DB 연결에 실패했습니다.",
                "details": {"reason": probe.error_type},
            },
        )
    return HealthDbResponse(latency_ms=int(probe.latency_ms))


@router.get(
    "/readyz", response_model=ReadinessResponse, responses={503: {"model": ReadinessResponse}}
)
async def readyz(db: Annotated[AsyncSession, Depends(get_db)]) -> JSONResponse:
    """요청을 받을 준비가 됐는지. DB에 닿지 않으면 503이다."""
    probe = await bounded_probe(lambda: db.execute(text("SELECT 1")))
    ready = not isinstance(probe, ProbeFailure)
    if isinstance(probe, ProbeFailure):
        state = "timeout" if probe.error_type == "TimeoutError" else "failed"
    else:
        state = "ok"
    body = ReadinessResponse.model_validate(
        {
            "status": "ok" if ready else "degraded",
            "ready": ready,
            "components": [{"name": "db", "status": state, "latency_ms": probe.latency_ms}],
        }
    )
    return JSONResponse(status_code=readiness_status_code(ready), content=body.model_dump())


@router.get("/version", response_model=VersionResponse)
async def version() -> VersionResponse:
    """이미지에 적힌 커밋. 이미지 밖에서 돌면 `commit`은 비어 있다."""
    revision = os.environ.get("PINVI_SOURCE_REVISION", "")
    return VersionResponse(
        version=__version__, commit=revision if re.fullmatch(r"[0-9a-f]{40}", revision) else None
    )


@router.get(
    "/health/admin-login",
    response_model=AdminLoginHealthResponse,
    responses={503: {"model": AdminLoginHealthResponse}},
)
async def admin_login_health() -> AdminLoginHealthResponse | JSONResponse:
    """관리 API를 열 수 있는 설정인지. 밖에서도 열리므로 이유는 시작 로그와 `pinvi-deploy-check`에만 남긴다."""
    response = AdminLoginHealthResponse(ready=settings.admin_proxy_problem() is None)
    if not response.ready:
        return JSONResponse(
            status_code=readiness_status_code(response.ready), content=response.model_dump()
        )
    return response


@router.get("/health/cache-target-sync", response_model=CacheTargetSyncHealthResponse)
async def cache_target_sync_health(
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CacheTargetSyncHealthResponse:
    """동기화가 정상인지. 자세한 상태는 `GET /admin/ops/pinvi/cache-target-sync`가 준다."""
    return CacheTargetSyncHealthResponse(ready=(await cache_target_sync_status(db)).ready)


@router.get(
    "/health/feature-reference-reconciliation",
    response_model=FeatureReferenceReconciliationHealthResponse,
    responses={503: {"model": FeatureReferenceReconciliationHealthResponse}},
)
async def feature_reference_reconciliation_health(
    request: Request,
) -> FeatureReferenceReconciliationHealthResponse | JSONResponse:
    """M05 paired worker의 permanent pairing fault를 token 없이 노출한다."""

    fault = getattr(request.app.state, "feature_reference_reconciliation_runtime_fault", None)
    enabled = settings.pinvi_kor_travel_map_feature_reference_reconciliation_enabled
    response = FeatureReferenceReconciliationHealthResponse(
        enabled=enabled,
        ready=not enabled or fault is None,
        fault=fault,
    )
    if not response.ready:
        return JSONResponse(
            status_code=readiness_status_code(response.ready), content=response.model_dump()
        )
    return response
