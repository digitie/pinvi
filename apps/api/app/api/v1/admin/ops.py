"""`{ops}` = `/admin/ops` — 공용 운영 콘솔 REST·WS(common ops console §4·§5, T-OPS-CONSOLE).

이 PR의 capability: `logs`(로그·요청 타임라인), `calls`(아웃바운드 집계·호출 목록·인바운드 요청), `live`.
Dagster 카탈로그·실행·실패·동작은 브리지 채택 PR에서 더한다. 권한 없는 주체에는 404(존재 숨김 — PinVi RBAC).
성공은 common envelope `{data, meta}`, 입력 오류는 problem+json(M3).
"""

from __future__ import annotations

import time
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Path, Query, Request
from fastapi.responses import JSONResponse
from kortravelcommon.ops.live import Principal
from kortravelcommon.ops.models import (
    LogLevel,
    OpsCallRecord,
    OpsCapabilities,
    OpsEnvelope,
    OpsLogListData,
    OpsMeta,
    OpsOutboundCallsData,
    OpsPageMeta,
    OpsProblem,
    OpsTimelineData,
)

from app.schemas.ops_console import InboundListData
from app.services import ops_console_read as reads
from app.services.ops_console_live import live_router, ops_principal, topic_names

router = APIRouter(prefix="/admin/ops", tags=["admin-ops"])
router.include_router(live_router)

OpsPrincipal = Annotated[Principal, Depends(ops_principal)]
_PROBLEM = {"model": OpsProblem, "content": {"application/problem+json": {}}}
_ERRORS: dict[int | str, dict[str, Any]] = {404: _PROBLEM, 422: _PROBLEM}
CAPABILITIES = ["logs", "calls", "live"]


def _rid(request: Request) -> str:
    return str(getattr(request.state, "request_id", "") or "-")


def _meta(request: Request, started: float, **extra: Any) -> OpsMeta:
    return OpsMeta(
        request_id=_rid(request),
        duration_ms=int((time.monotonic() - started) * 1000),
        generated_at=datetime.now(UTC),
        **extra,
    )


def _problem(request: Request, status: int, code: str) -> JSONResponse:
    titles = {404: "Not Found", 422: "Unprocessable Entity", 403: "Forbidden"}
    body = OpsProblem(
        title=titles.get(status, "Error"), status=status, code=code, request_id=_rid(request)
    )
    return JSONResponse(
        body.model_dump(mode="json", exclude_none=True),
        status_code=status,
        media_type="application/problem+json",
    )


def _require(principal: Principal, scope: str) -> None:
    if scope not in principal.scopes:  # 관리자 역할은 모두 갖는다 — 서비스 주체 확장 대비
        raise PermissionError(scope)


async def _guard(request: Request, fn: Callable[[], Any]) -> Any:
    try:
        return await fn()
    except reads.BadQuery as exc:
        return _problem(request, 422, exc.code)
    except PermissionError:
        return _problem(request, 404, "RESOURCE_NOT_FOUND")


@router.get("/capabilities", response_model=OpsEnvelope[OpsCapabilities])
async def get_capabilities(request: Request, _p: OpsPrincipal) -> OpsEnvelope[OpsCapabilities]:
    started = time.monotonic()
    return OpsEnvelope(
        data=OpsCapabilities(capabilities=CAPABILITIES, topics=topic_names(), actions=[]),
        meta=_meta(request, started),
    )


@router.get("/logs", response_model=OpsEnvelope[OpsLogListData], responses=_ERRORS)
async def get_logs(
    request: Request,
    principal: OpsPrincipal,
    source: Annotated[Literal["system", "run", "audit", "request"], Query()] = "system",
    min_level: Annotated[LogLevel | None, Query()] = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
    request_id: Annotated[str | None, Query(max_length=64)] = None,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    cursor: Annotated[str | None, Query(max_length=2048)] = None,
) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[OpsLogListData]:
        _require(principal, "ops:logs")
        page = await reads.list_logs(
            source=source,
            min_level=min_level,
            q=q,
            request_id=request_id,
            page_size=page_size,
            cursor=cursor,
        )
        return OpsEnvelope(
            data=OpsLogListData(items=page.items),
            meta=_meta(
                request,
                started,
                page=OpsPageMeta(page_size=page_size, next_cursor=page.next_cursor),
                live_cursor=page.live_cursor,
                ledger_id=page.ledger_id,
            ),
        )

    return await _guard(request, run)


@router.get(
    "/timeline/{request_id}", response_model=OpsEnvelope[OpsTimelineData], responses=_ERRORS
)
async def get_timeline(
    request: Request,
    principal: OpsPrincipal,
    request_id: Annotated[str, Path(max_length=64)],
    local_only: bool = False,
) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[OpsTimelineData]:
        _require(principal, "ops:logs")
        client = getattr(request.app.state, "kor_travel_map_admin_client", None)
        if client is not None:
            client = client.with_request_id(_rid(request))
        timeline = await reads.build_timeline(request_id, local_only=local_only, map_client=client)
        return OpsEnvelope(
            data=OpsTimelineData(request_id=request_id, items=timeline.items),
            meta=_meta(request, started, sources=timeline.sources),
        )

    return await _guard(request, run)


@router.get("/calls/outbound", response_model=OpsEnvelope[OpsOutboundCallsData], responses=_ERRORS)
async def get_outbound(
    request: Request,
    principal: OpsPrincipal,
    window_hours: Annotated[int, Query(ge=1, le=24 * 30)] = 24,
) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[OpsOutboundCallsData]:
        _require(principal, "ops:read")
        window_from, window_to, targets = await reads.outbound_stats(
            window=timedelta(hours=window_hours)
        )
        return OpsEnvelope(
            data=OpsOutboundCallsData(
                window_from=window_from, window_to=window_to, targets=targets
            ),
            meta=_meta(request, started),
        )

    return await _guard(request, run)


@router.get(
    "/calls/outbound/list", response_model=OpsEnvelope[list[OpsCallRecord]], responses=_ERRORS
)
async def get_outbound_list(
    request: Request,
    principal: OpsPrincipal,
    target: Annotated[str | None, Query(max_length=64)] = None,
    failed_only: bool = False,
    request_id: Annotated[str | None, Query(max_length=64)] = None,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    cursor: Annotated[str | None, Query(max_length=2048)] = None,
) -> Any:
    """아웃바운드 호출 목록(PinVi 확장 — 호출 표 화면). 항목은 common `OpsCallRecord`."""
    started = time.monotonic()

    async def run() -> OpsEnvelope[list[OpsCallRecord]]:
        _require(principal, "ops:read")
        page = await reads.list_outbound_calls(
            target=target,
            failed_only=failed_only,
            request_id=request_id,
            page_size=page_size,
            cursor=cursor,
        )
        return OpsEnvelope(
            data=page.items,
            meta=_meta(
                request,
                started,
                page=OpsPageMeta(page_size=page_size, next_cursor=page.next_cursor),
            ),
        )

    return await _guard(request, run)


@router.get("/calls/inbound", response_model=OpsEnvelope[InboundListData], responses=_ERRORS)
async def get_inbound(
    request: Request,
    principal: OpsPrincipal,
    min_status: Annotated[int | None, Query(ge=100, le=599)] = None,
    route: Annotated[str | None, Query(max_length=200)] = None,
    request_id: Annotated[str | None, Query(max_length=64)] = None,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    cursor: Annotated[str | None, Query(max_length=2048)] = None,
) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[InboundListData]:
        _require(principal, "ops:read")
        page = await reads.list_inbound(
            min_status=min_status,
            route=route,
            request_id=request_id,
            page_size=page_size,
            cursor=cursor,
        )
        return OpsEnvelope(
            data=InboundListData(items=page.items),
            meta=_meta(
                request,
                started,
                page=OpsPageMeta(page_size=page_size, next_cursor=page.next_cursor),
            ),
        )

    return await _guard(request, run)


@router.get("/calls/{call_id}", response_model=OpsEnvelope[OpsCallRecord], responses=_ERRORS)
async def get_call(
    request: Request,
    principal: OpsPrincipal,
    call_id: Annotated[str, Path(max_length=64)],
) -> Any:
    started = time.monotonic()

    async def run() -> Any:
        _require(principal, "ops:logs")
        record = await reads.get_call(call_id)
        if record is None:
            return _problem(request, 404, "CALL_NOT_FOUND")
        return OpsEnvelope(data=record, meta=_meta(request, started))

    return await _guard(request, run)
