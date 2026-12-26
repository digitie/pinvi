"""Map cache target 동기화의 저장된 상태. 상태 확인 경로와 관리 화면용 경로가 함께 쓴다."""

from __future__ import annotations

from kortravelcommon.health import ProbeFailure, bounded_probe
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models.cache_target_sync import (
    KtmCacheTargetCommand,
    KtmCacheTargetConsumer,
    KtmCacheTargetEventClaim,
    KtmCacheTargetEventClaimItem,
)
from app.schemas.health import CacheTargetSyncStatus


async def cache_target_sync_status(db: AsyncSession) -> CacheTargetSyncStatus:
    """접속 정보는 담지 않는다. DB 오류는 종류만 남긴다."""
    probe = await bounded_probe(lambda: _read(db))
    if isinstance(probe, ProbeFailure):
        raise RuntimeError(probe.error_type)
    return probe.value


async def _read(db: AsyncSession) -> CacheTargetSyncStatus:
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
    return CacheTargetSyncStatus(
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
