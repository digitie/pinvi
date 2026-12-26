"""`/admin/backup/*` — ADR-022 manual snapshot trigger.

이력(`/records`)과 복원 계획(`/restore-hotswap/plan`)은 common `db_backup` 계약 형식이다
(common `docs/architecture/backup-restore.md` §8·§9 PinVi 채택분, `app.services.backup_records`).
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status

from app.core.deps import DbSession
from app.core.logging import get_logger
from app.core.rbac import AdminActor, require_role
from app.core.request_ids import audit_request_id
from app.schemas.admin import (
    AdminBackupRecord,
    AdminBackupRestorePlan,
    AdminBackupRestoreRequest,
    AdminBackupRestoreRun,
    AdminBackupSnapshot,
    AdminBackupSnapshotRequest,
)
from app.schemas.envelope import Envelope
from app.services.admin_audit import append_admin_audit, append_admin_audit_to_schema
from app.services.backup_records import (
    BackupRestoreConfirmMismatchError,
    BackupRestorePlanMismatchError,
    BackupRestorePlanRejectedError,
    backup_record_json,
    build_restore_plan,
    verify_restore_request,
)
from app.services.backup_service import (
    BackupRestoreRun,
    BackupServiceError,
    BackupSnapshot,
    BackupSnapshotNotFoundError,
    create_backup_snapshot,
    list_backup_snapshots,
    mask_backup_path,
    restore_backup_hotswap,
    sanitize_backup_message,
)

logger = get_logger(__name__)
router = APIRouter(prefix="/admin/backup", tags=["admin"])


def _to_snapshot(snapshot: BackupSnapshot) -> AdminBackupSnapshot:
    return AdminBackupSnapshot(
        snapshot_id=snapshot.snapshot_id,
        filename=snapshot.filename,
        path=mask_backup_path(snapshot.path),
        size_bytes=snapshot.size_bytes,
        checksum_sha256=snapshot.checksum_sha256,
        status=snapshot.status,
        created_at=snapshot.created_at,
    )


def _to_restore_run(run: BackupRestoreRun) -> AdminBackupRestoreRun:
    return AdminBackupRestoreRun(
        restore_id=run.restore_id,
        snapshot_id=run.snapshot_id,
        snapshot_path=mask_backup_path(run.snapshot_path),
        restore_schema=run.restore_schema,
        previous_schema=run.previous_schema,
        status=run.status,
        phases=[
            {"name": phase.name, "status": phase.status, "message": phase.message}
            for phase in run.phases
        ],
        started_at=run.started_at,
        completed_at=run.completed_at,
    )


def _request_uuid(value: str | None) -> uuid.UUID:
    """감사 request ID — 헤더 값이 아니라 미들웨어가 정한 응답 request ID(`app.core.request_ids`)."""
    del value  # 헤더를 직접 믿지 않는다(신뢰 정책 우회 방지, common ops console §9.1)
    return audit_request_id()


@router.get("/snapshots", response_model=Envelope[list[AdminBackupSnapshot]])
async def list_backup_snapshots_endpoint(
    _admin: Annotated[AdminActor, Depends(require_role("admin", "operator", "cpo"))],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> Envelope[list[AdminBackupSnapshot]]:
    snapshots = list_backup_snapshots(limit=limit)
    return Envelope.of([_to_snapshot(snapshot) for snapshot in snapshots])


@router.get("/records", response_model=Envelope[list[AdminBackupRecord]])
async def list_backup_records_endpoint(
    _admin: Annotated[AdminActor, Depends(require_role("admin", "operator", "cpo"))],
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> Envelope[list[AdminBackupRecord]]:
    """common `BackupRecord` 형식 이력(최신순). 경로는 담지 않는다(파일 이름은 `labels.filename`)."""

    snapshots = list_backup_snapshots(limit=limit)
    return Envelope.of(
        [AdminBackupRecord.model_validate(backup_record_json(snapshot)) for snapshot in snapshots]
    )


@router.get("/restore-hotswap/plan", response_model=Envelope[AdminBackupRestorePlan])
async def restore_backup_hotswap_plan_endpoint(
    _admin: Annotated[AdminActor, Depends(require_role("admin"))],
    snapshot_id: Annotated[str, Query(min_length=1, max_length=200)],
) -> Envelope[AdminBackupRestorePlan]:
    """쓰기 없는 복원 계획. 실행 요청은 이 계획의 `run_id`·`plan_digest`·`confirm_phrase`를 보낸다."""

    try:
        plan = build_restore_plan(snapshot_id=snapshot_id)
    except BackupSnapshotNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": exc.code, "message": sanitize_backup_message(str(exc))},
        ) from exc
    except BackupServiceError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": exc.code, "message": sanitize_backup_message(str(exc))},
        ) from exc
    return Envelope.of(AdminBackupRestorePlan.model_validate(plan.to_json()))


@router.post(
    "/snapshot",
    status_code=status.HTTP_201_CREATED,
    response_model=Envelope[AdminBackupSnapshot],
)
async def create_backup_snapshot_endpoint(
    body: AdminBackupSnapshotRequest,
    request: Request,
    admin: Annotated[AdminActor, Depends(require_role("admin"))],
    db: DbSession,
    x_request_id: Annotated[str | None, Header(alias="X-Request-Id")] = None,
) -> Envelope[AdminBackupSnapshot]:
    request_id = _request_uuid(x_request_id)
    try:
        snapshot = await create_backup_snapshot(access_reason=body.access_reason)
    except BackupServiceError as exc:
        message = sanitize_backup_message(str(exc))
        await append_admin_audit(
            db,
            actor_user_id=admin.admin_id,
            action="backup.snapshot_failed",
            resource_type="backup_snapshot",
            resource_id=None,
            before_state=None,
            after_state={"error": {"code": exc.code, "message": message}},
            access_reason=body.access_reason,
            target_pii_fields=None,
            ip_hash_input=request.client.host if request.client else "",
            user_agent=request.headers.get("user-agent"),
            request_id=request_id,
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": exc.code, "message": message},
        ) from exc

    response = _to_snapshot(snapshot)
    await append_admin_audit(
        db,
        actor_user_id=admin.admin_id,
        action="backup.snapshot",
        resource_type="backup_snapshot",
        resource_id=snapshot.snapshot_id,
        before_state=None,
        after_state=response.model_dump(mode="json"),
        access_reason=body.access_reason,
        target_pii_fields=None,
        ip_hash_input=request.client.host if request.client else "",
        user_agent=request.headers.get("user-agent"),
        request_id=request_id,
    )
    await db.commit()
    return Envelope.of(response)


@router.post("/restore-hotswap", response_model=Envelope[AdminBackupRestoreRun])
async def restore_backup_hotswap_endpoint(
    body: AdminBackupRestoreRequest,
    request: Request,
    admin: Annotated[AdminActor, Depends(require_role("admin"))],
    db: DbSession,
    x_request_id: Annotated[str | None, Header(alias="X-Request-Id")] = None,
) -> Envelope[AdminBackupRestoreRun]:
    request_id = _request_uuid(x_request_id)
    if not body.confirm_schema_swap:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail={
                "code": "VALIDATION_ERROR",
                "message": "schema-swap 복구 확인이 필요합니다.",
            },
        )

    try:
        plan = verify_restore_request(
            snapshot_id=body.snapshot_id,
            run_id=body.run_id,
            plan_digest=body.plan_digest,
            confirm=body.confirm,
        )
    except (
        BackupRestorePlanRejectedError,
        BackupRestorePlanMismatchError,
        BackupRestoreConfirmMismatchError,
        BackupSnapshotNotFoundError,
    ) as exc:
        message = sanitize_backup_message(str(exc))
        await append_admin_audit(
            db,
            actor_user_id=admin.admin_id,
            action="backup.restore_hotswap_rejected",
            resource_type="backup_snapshot",
            resource_id=body.snapshot_id,
            before_state=None,
            after_state={"error": {"code": exc.code, "message": message}},
            access_reason=body.access_reason,
            target_pii_fields=None,
            ip_hash_input=request.client.host if request.client else "",
            user_agent=request.headers.get("user-agent"),
            request_id=request_id,
        )
        await db.commit()
        rejected_status = (
            status.HTTP_404_NOT_FOUND
            if isinstance(exc, BackupSnapshotNotFoundError)
            else status.HTTP_422_UNPROCESSABLE_CONTENT
            if isinstance(exc, BackupRestoreConfirmMismatchError)
            else status.HTTP_409_CONFLICT
        )
        raise HTTPException(
            status_code=rejected_status,
            detail={"code": exc.code, "message": message},
        ) from exc

    await append_admin_audit(
        db,
        actor_user_id=admin.admin_id,
        action="backup.restore_hotswap_started",
        resource_type="backup_snapshot",
        resource_id=body.snapshot_id,
        before_state=None,
        after_state={
            "snapshot_id": body.snapshot_id,
            "confirm_schema_swap": True,
            "run_id": plan.run_id,
            "plan_digest": plan.plan_digest,
        },
        access_reason=body.access_reason,
        target_pii_fields=None,
        ip_hash_input=request.client.host if request.client else "",
        user_agent=request.headers.get("user-agent"),
        request_id=request_id,
    )
    await db.commit()

    try:
        run = await restore_backup_hotswap(
            snapshot_id=body.snapshot_id,
            access_reason=body.access_reason,
            restore_id=plan.run_id,
        )
    except BackupSnapshotNotFoundError as exc:
        message = sanitize_backup_message(str(exc))
        await append_admin_audit(
            db,
            actor_user_id=admin.admin_id,
            action="backup.restore_hotswap_failed",
            resource_type="backup_snapshot",
            resource_id=body.snapshot_id,
            before_state=None,
            after_state={"error": {"code": exc.code, "message": message}},
            access_reason=body.access_reason,
            target_pii_fields=None,
            ip_hash_input=request.client.host if request.client else "",
            user_agent=request.headers.get("user-agent"),
            request_id=request_id,
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"code": exc.code, "message": message},
        ) from exc
    except BackupServiceError as exc:
        message = sanitize_backup_message(str(exc))
        # 화면은 요청 번호만 보인다. 까닭은 그 번호로 로그에서 찾는다.
        logger.warning("backup.restore_failed", error_code=exc.code, reason=message)
        await append_admin_audit(
            db,
            actor_user_id=admin.admin_id,
            action="backup.restore_hotswap_failed",
            resource_type="backup_snapshot",
            resource_id=body.snapshot_id,
            before_state=None,
            after_state={"error": {"code": exc.code, "message": message}},
            access_reason=body.access_reason,
            target_pii_fields=None,
            ip_hash_input=request.client.host if request.client else "",
            user_agent=request.headers.get("user-agent"),
            request_id=request_id,
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": exc.code, "message": message},
        ) from exc

    response = _to_restore_run(run)
    await append_admin_audit_to_schema(
        db,
        schema=run.previous_schema,
        actor_user_id=admin.admin_id,
        action="backup.restore_hotswap",
        resource_type="backup_snapshot",
        resource_id=run.snapshot_id,
        before_state=None,
        after_state={
            **response.model_dump(mode="json"),
            "audit_reflection_schema": run.previous_schema,
            "canonical_schema_after_restore": "app",
        },
        access_reason=body.access_reason,
        target_pii_fields=None,
        ip_hash_input=request.client.host if request.client else "",
        user_agent=request.headers.get("user-agent"),
        request_id=request_id,
    )
    await db.commit()
    return Envelope.of(response)
