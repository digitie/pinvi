"""`/health*` — `docs/api/health.md`."""

from __future__ import annotations

import os
import re
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from fastapi.responses import JSONResponse
from kortravelcommon.health import ProbeFailure, bounded_probe, liveness, readiness_status_code
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app import __version__
from app.core.config import settings
from app.core.deps import get_db
from app.models.cache_target_sync import (
    KtmCacheTargetCommand,
    KtmCacheTargetConsumer,
    KtmCacheTargetEventClaim,
    KtmCacheTargetEventClaimItem,
)
from app.schemas.health import (
    AdminLoginHealthResponse,
    CacheTargetSyncHealthResponse,
    FeatureReferenceReconciliationHealthResponse,
    HealthDbResponse,
    HealthResponse,
    ReadinessResponse,
    VersionResponse,
)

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
    """credential/host를 제외한 paired worker durable 상태."""
    probe = await bounded_probe(lambda: _cache_target_sync_status(db))
    if isinstance(probe, ProbeFailure):
        raise RuntimeError(probe.error_type)
    return probe.value


async def _cache_target_sync_status(db: AsyncSession) -> CacheTargetSyncHealthResponse:
    consumer = await db.get(
        KtmCacheTargetConsumer,
        settings.pinvi_kor_travel_map_cache_target_consumer_id,
    )
    applied_gap_events = (
        select(KtmCacheTargetEventClaimItem.event_id)
        .join(
            KtmCacheTargetEventClaim,
            KtmCacheTargetEventClaim.claim_id == KtmCacheTargetEventClaimItem.claim_id,
        )
        .where(
            KtmCacheTargetEventClaim.consumer_id
            == settings.pinvi_kor_travel_map_cache_target_consumer_id
        )
        .group_by(KtmCacheTargetEventClaimItem.event_id)
        .having(func.count(KtmCacheTargetEventClaimItem.acked_at) == 0)
        .subquery()
    )
    pending_gap = int(await db.scalar(select(func.count()).select_from(applied_gap_events)) or 0)
    pending_commands = int(
        await db.scalar(
            select(func.count())
            .select_from(KtmCacheTargetCommand)
            .where(KtmCacheTargetCommand.status.in_(("pending", "leased")))
        )
        or 0
    )
    dead_commands = int(
        await db.scalar(
            select(func.count())
            .select_from(KtmCacheTargetCommand)
            .where(KtmCacheTargetCommand.status == "dead_letter")
        )
        or 0
    )
    last_command_error = await db.scalar(
        select(KtmCacheTargetCommand.error_code)
        .where(KtmCacheTargetCommand.error_code.is_not(None))
        .order_by(
            KtmCacheTargetCommand.completed_at.desc().nullslast(),
            KtmCacheTargetCommand.updated_at.desc(),
        )
        .limit(1)
    )
    if not settings.pinvi_kor_travel_map_cache_target_sync_enabled:
        disabled_reason = "network_disabled_by_default"
    elif consumer is None:
        disabled_reason = "consumer_uninitialized"
    elif not consumer.ready:
        disabled_reason = f"consumer_{consumer.reconcile_status}"
    elif dead_commands:
        disabled_reason = "command_dead_letter"
    else:
        disabled_reason = None
    reconcile_status = consumer.reconcile_status if consumer is not None else "uninitialized"
    effective_ready = bool(
        settings.pinvi_kor_travel_map_cache_target_sync_enabled
        and consumer is not None
        and consumer.ready
        and consumer.reconcile_status == "matched"
        and dead_commands == 0
    )
    return CacheTargetSyncHealthResponse(
        enabled=settings.pinvi_kor_travel_map_cache_target_sync_enabled,
        ready=effective_ready,
        disabled_reason=disabled_reason,
        restore_epoch=consumer.active_restore_epoch if consumer is not None else None,
        local_applied_cursor=consumer.local_applied_cursor if consumer is not None else None,
        remote_acked_cursor=consumer.remote_acked_cursor if consumer is not None else None,
        pending_applied_gap=pending_gap,
        pending_commands=pending_commands,
        dead_letter_commands=dead_commands,
        snapshot_id=consumer.snapshot_id if consumer is not None else None,
        snapshot_count=consumer.snapshot_count if consumer is not None else None,
        snapshot_merkle_root=(
            consumer.snapshot_merkle_root.hex()
            if consumer is not None and consumer.snapshot_merkle_root is not None
            else None
        ),
        reconcile_status=reconcile_status,
        last_error=(
            str(last_command_error)
            if last_command_error is not None
            else (
                None
                if reconcile_status in {"uninitialized", "checking", "matched"}
                else reconcile_status
            )
        ),
    )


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
