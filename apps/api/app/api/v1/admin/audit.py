"""`/admin/audit/*` — admin_audit_log read-only + chain 검증."""

from __future__ import annotations

import uuid
from decimal import Decimal
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Query, Response
from kortravelcommon import hash_chain
from pydantic import AwareDatetime
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.deps import DbSession
from app.core.rbac import AdminActor, require_role
from app.models.audit import AdminAuditLog, LocationAccessLog
from app.schemas.admin import AdminAuditEntry, AdminLocationAuditEntry
from app.schemas.envelope import Envelope
from app.services.admin_sorts import (
    AdminAuditSort,
    AdminLocationAuditSort,
    SortOrder,
    admin_audit_order,
    admin_location_audit_order,
)
from app.services.location_audit import location_log_payload, previous_content_hash

router = APIRouter(prefix="/admin/audit", tags=["admin"])


@router.get("", response_model=Envelope[list[AdminAuditEntry]])
async def list_audit_log(
    _admin: Annotated[AdminActor, Depends(require_role("admin", "cpo"))],
    db: DbSession,
    limit: int = 50,
    sort: Annotated[AdminAuditSort | None, Query()] = None,
    order: Annotated[SortOrder, Query()] = "asc",
) -> Envelope[list[AdminAuditEntry]]:
    result = await db.execute(
        select(AdminAuditLog).order_by(*admin_audit_order(sort, order)).limit(limit)
    )
    rows = list(result.scalars())
    return Envelope.of([_to_entry(r) for r in rows])


@router.get("/verify-chain", response_model=Envelope[dict[str, Any]])
async def verify_chain(
    _admin: Annotated[AdminActor, Depends(require_role("cpo"))],
    db: DbSession,
) -> Envelope[dict[str, Any]]:
    """admin_audit_log chain 검증 — 깨진 row가 있으면 첫 위치 반환."""
    result = await db.execute(select(AdminAuditLog).order_by(AdminAuditLog.log_id))
    rows = list(result.scalars())
    verification = hash_chain.verify_chain(
        rows,
        key=lambda row: row.log_id,
        prev_hash=lambda row: row.prev_hash,
        content_hash=lambda row: row.content_hash,
        payload=_admin_audit_payload,
    )
    # 응답 `rows_checked`는 읽은 전체 행 수다(common의 `rows_checked`는 어긋난 행까지 센 수).
    return Envelope.of(
        {
            "valid": verification.valid,
            "broken_at": verification.broken_at,
            "rows_checked": len(rows),
        }
    )


def _admin_audit_payload(row: AdminAuditLog) -> dict[str, Any]:
    return {
        "actor_user_id": str(row.actor_user_id),
        "action": row.action,
        "resource_type": row.resource_type,
        "resource_id": row.resource_id,
        "before_state": row.before_state,
        "after_state": row.after_state,
        "access_reason": row.access_reason,
        "target_pii_fields": row.target_pii_fields,
        "ip_hash": row.ip_hash,
        "user_agent": row.user_agent,
        "request_id": str(row.request_id),
        "occurred_at": row.occurred_at.isoformat(),
    }


@router.get("/location", response_model=Envelope[list[AdminLocationAuditEntry]])
async def list_location_audit_log(
    _cpo: Annotated[AdminActor, Depends(require_role("cpo"))],
    db: DbSession,
    response: Response,
    user_id: uuid.UUID | None = None,
    from_: Annotated[AwareDatetime | None, Query(alias="from")] = None,
    to: AwareDatetime | None = None,
    limit: Annotated[int, Query(ge=1, le=500)] = 100,
    sort: Annotated[AdminLocationAuditSort | None, Query()] = None,
    order: Annotated[SortOrder, Query()] = "asc",
) -> Envelope[list[AdminLocationAuditEntry]]:
    filters: list[Any] = []
    if user_id is not None:
        filters.append(LocationAccessLog.user_id == user_id)
    if from_ is not None:
        filters.append(LocationAccessLog.occurred_at >= from_)
    if to is not None:
        filters.append(LocationAccessLog.occurred_at <= to)

    stmt = (
        select(LocationAccessLog)
        .where(*filters)
        .order_by(*admin_location_audit_order(sort, order))
        .limit(limit)
    )
    result = await db.execute(stmt)
    rows = list(result.scalars())
    if await _is_location_window_broken(db, rows):
        response.headers["X-Chain-Broken"] = "true"
    return Envelope.of([_to_location_entry(row) for row in rows])


def _to_entry(r: AdminAuditLog) -> AdminAuditEntry:
    return AdminAuditEntry(
        log_id=r.log_id,
        actor_user_id=r.actor_user_id,
        action=r.action,
        resource_type=r.resource_type,
        resource_id=r.resource_id,
        access_reason=r.access_reason,
        target_pii_fields=r.target_pii_fields,
        prev_hash=r.prev_hash,
        content_hash=r.content_hash,
        occurred_at=r.occurred_at,
    )


def _to_location_entry(r: LocationAccessLog) -> AdminLocationAuditEntry:
    return AdminLocationAuditEntry(
        log_id=r.log_id,
        user_id=r.user_id,
        occurred_at=r.occurred_at,
        endpoint=r.endpoint,
        purpose=r.purpose,
        lat_masked=_mask_coord(r.lat),
        lng_masked=_mask_coord(r.lng),
        lon_masked=_mask_coord(r.lng),
        request_id=r.request_id,
        ip_hash=r.ip_hash,
        prev_hash=r.prev_hash,
        content_hash=r.content_hash,
    )


async def _is_location_window_broken(db: AsyncSession, window: list[LocationAccessLog]) -> bool:
    """반환 윈도우의 해시체인 무결성만 검증 — 전체 테이블 풀스캔(O(n)) 회피.

    윈도우를 log_id 오름차순으로 정렬하고, 윈도우 직전 행의 content_hash를 앵커로
    삼아 윈도우 내부의 prev_hash/content_hash 연속성을 확인한다(O(window)).
    윈도우 밖 변조는 별도 전체 감사 작업의 몫이다.
    """
    if not window:
        return False
    ordered = sorted(window, key=lambda r: r.log_id)
    # 앵커 링크: 최소 log_id 행의 prev_hash가 직전 글로벌 행 content_hash와 일치하는지 1회 확인.
    # (필터로 윈도우가 비연속이어도 prev_hash는 항상 글로벌 직전 행을 가리키므로 정확하다.)
    # 아카이브까지 함께 본다. active 테이블만 보면 retention 실행 후 최고참 행의 앵커가 사라져
    # **정상 체인이 상시 파손으로 보고된다**(T-335).
    anchor_prev = await previous_content_hash(db, before_log_id=ordered[0].log_id)
    # 첫 행 앵커 1회 + 각 행 self-consistency(content_hash == H(prev_hash, fields)) — 필터/윈도우
    # 비연속과 무관하게 표시된 행의 필드 변조를 탐지한다(common `verify_window`).
    # payload 구성은 쓰기 측과 **같은 함수**를 쓴다. 여기에 필드 목록을 복제하면 컬럼이 늘 때
    # 한쪽만 갱신돼 정상 행이 변조로 판정된다 — T-329가 실제로 그렇게 깨뜨렸다.
    verification = hash_chain.verify_window(
        ordered,
        anchor_prev=anchor_prev,
        key=lambda row: row.log_id,
        prev_hash=lambda row: row.prev_hash,
        content_hash=lambda row: row.content_hash,
        payload=lambda row: location_log_payload(
            user_id=row.user_id,
            occurred_at=row.occurred_at,
            endpoint=row.endpoint,
            purpose=row.purpose,
            lat=row.lat,
            lng=row.lng,
            request_id=row.request_id,
            ip_hash=row.ip_hash,
            coord_source=row.coord_source,
        ),
    )
    return not verification.valid


def _coord_str(value: Decimal | None) -> str | None:
    if value is None:
        return None
    return str(value.quantize(Decimal("0.000001")))


def _mask_coord(value: Decimal | None) -> str | None:
    if value is None:
        return None
    return str(value.quantize(Decimal("0.0001")))
