"""`/admin/debug/logs/*` — kor-travel-map sanitized ops logs read proxy."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from kortravelcommon.ops.models import LogLevel
from pydantic import ValidationError

from app.api.v1.admin.ops_proxy import map_ops_errors, next_cursor
from app.clients.kor_travel_map_admin import KorTravelMapAdminClientDep
from app.core.rbac import require_role
from app.models.user import User
from app.schemas.admin import (
    AdminUpstreamApiCallLogRecord,
    AdminUpstreamApiCallLogsResponse,
    AdminUpstreamSystemLogRecord,
    AdminUpstreamSystemLogsResponse,
)
from app.schemas.envelope import Envelope

router = APIRouter(prefix="/admin/ops/map", tags=["admin"])


@router.get("/logs", response_model=Envelope[AdminUpstreamSystemLogsResponse])
async def list_system_logs(
    _admin: Annotated[User, Depends(require_role("admin", "operator"))],
    admin_client: KorTravelMapAdminClientDep,
    level: Annotated[
        str | None,
        Query(pattern="^(debug|info|warning|error|critical)$"),
    ] = None,
    source: Annotated[str | None, Query()] = None,
    min_level: Annotated[LogLevel | None, Query()] = None,
    q: Annotated[str | None, Query()] = None,
    request_id: Annotated[str | None, Query()] = None,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    cursor: Annotated[str | None, Query()] = None,
) -> Envelope[AdminUpstreamSystemLogsResponse]:
    """kor-travel-map `/v1/ops/system-logs` proxy."""
    ranks = {"DEBUG": 10, "INFO": 20, "WARNING": 30, "ERROR": 40, "CRITICAL": 50}
    cutoff = ranks[min_level] if min_level else 0
    items: list[AdminUpstreamSystemLogRecord] = []
    # 이전 Map은 정확 수준만 받는다. 빈 쪽을 일정 범위까지 건너뛰되 upstream cursor를 유지한다.
    with map_ops_errors(message_subject="kor_travel_map system log"):
        for _ in range(4):
            payload = await admin_client.list_system_logs(
                level=level,
                min_level=min_level,
                source=source,
                q=q,
                request_id=request_id,
                page_size=page_size,
                cursor=cursor,
            )
            rows = _validate_items(
                payload,
                AdminUpstreamSystemLogRecord,
                "kor_travel_map system log item 형식이 올바르지 않습니다.",
            )
            items = [row for row in rows if ranks.get(row.level.upper(), 0) >= cutoff]
            after = next_cursor(_meta(payload))
            if items or not after or after == cursor:
                cursor = after if after != cursor else None
                break
            cursor = after
    return Envelope.of(
        AdminUpstreamSystemLogsResponse(items=items, page_size=page_size, next_cursor=cursor)
    )


@router.get("/calls/inbound", response_model=Envelope[AdminUpstreamApiCallLogsResponse])
async def list_upstream_api_call_logs(
    _admin: Annotated[User, Depends(require_role("admin", "operator"))],
    admin_client: KorTravelMapAdminClientDep,
    method: Annotated[str | None, Query()] = None,
    min_status: Annotated[int | None, Query(ge=100, le=599)] = None,
    path: Annotated[str | None, Query()] = None,
    request_id: Annotated[str | None, Query()] = None,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    cursor: Annotated[str | None, Query()] = None,
) -> Envelope[AdminUpstreamApiCallLogsResponse]:
    """kor-travel-map `/v1/ops/api-call-logs` proxy."""
    with map_ops_errors(message_subject="kor_travel_map api call log"):
        payload = await admin_client.list_ops_api_call_logs(
            method=method,
            min_status=min_status,
            path=path,
            request_id=request_id,
            page_size=page_size,
            cursor=cursor,
        )
    return Envelope.of(
        AdminUpstreamApiCallLogsResponse(
            items=_validate_items(
                payload,
                AdminUpstreamApiCallLogRecord,
                "kor_travel_map api call log item 형식이 올바르지 않습니다.",
            ),
            page_size=page_size,
            next_cursor=next_cursor(_meta(payload)),
        )
    )


def _meta(payload: dict[str, Any]) -> dict[str, Any]:
    meta = payload.get("meta")
    if not isinstance(meta, dict):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "FEATURE_SERVICE_BAD_GATEWAY",
                "message": "kor_travel_map log 응답 meta 형식이 올바르지 않습니다.",
            },
        )
    return meta


def _validate_items(
    payload: dict[str, Any],
    model: type[AdminUpstreamSystemLogRecord] | type[AdminUpstreamApiCallLogRecord],
    message: str,
) -> Any:
    data = payload.get("data")
    if not isinstance(data, dict):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "FEATURE_SERVICE_BAD_GATEWAY",
                "message": "kor_travel_map log 응답 data 형식이 올바르지 않습니다.",
            },
        )
    items = data.get("items")
    if not isinstance(items, list):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "FEATURE_SERVICE_BAD_GATEWAY",
                "message": "kor_travel_map log 목록에 items가 없습니다.",
            },
        )
    try:
        return [model.model_validate(item) for item in items]
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={"code": "FEATURE_SERVICE_BAD_GATEWAY", "message": message},
        ) from exc
