"""`{ops}` = `/admin/ops` — 공용 운영 콘솔 REST·WS(common ops console §4·§5, T-OPS-CONSOLE).

capability: `overview`·`dagster`(카탈로그·job·실행·정체·스케줄)·`failures`(실패 서명)·`logs`(로그·요청 타임라인)·
`calls`(아웃바운드 집계·호출 목록·인바운드 요청)·`live`·`resources`(자원 + Docker 메타데이터)·`panels`(앱 상태 패널)·
`dependencies`(의존 서비스)·`collections`(수집 일정, 보기만), 동작은 `POST {ops}/actions`(§4.9). 권한 없는 주체에는 404(존재 숨김 — PinVi RBAC).
`panels`·`dependencies`는 common `build_ops_read_router`(parity §3.5, `denied_status=404`)가 경로·envelope를 맞춘다.
성공은 common envelope `{data, meta}`, 입력 오류는 problem+json(M3).
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Body, Depends, FastAPI, Header, Path, Query, Request
from fastapi.responses import JSONResponse
from kortravelcommon.ops.action_handler import ActionAccess, action_record_model, shown_effect
from kortravelcommon.ops.action_store import REPLAY_HEADERS, ActionRecord
from kortravelcommon.ops.actions import MIN_REASON_CHARS, parse_idempotency_key
from kortravelcommon.ops.capabilities import build_ops_capabilities
from kortravelcommon.ops.collection_console import CollectionConsole
from kortravelcommon.ops.cursor import CursorTampered, query_fingerprint
from kortravelcommon.ops.live import DEFAULT_TOPICS, Principal, can_read_audit
from kortravelcommon.ops.models import (
    LogLevel,
    LogSource,
    OpsActionHistory,
    OpsActionOutcome,
    OpsActionRequest,
    OpsActionResolution,
    OpsActionTarget,
    OpsCallRecord,
    OpsCapabilities,
    OpsDagsterCatalog,
    OpsEnvelope,
    OpsFailureList,
    OpsFailureSignature,
    OpsInboundRequestRecord,
    OpsJobDetail,
    OpsLogListData,
    OpsLogRecord,
    OpsMeta,
    OpsOutboundCallsData,
    OpsOverviewData,
    OpsPageMeta,
    OpsProblem,
    OpsRunDetail,
    OpsScheduleList,
    OpsStallEstimate,
    OpsTimelineData,
    RunStatus,
)
from kortravelcommon.ops.read_router import (
    OpsDependencyList,
    OpsReadError,
    OpsReaders,
    OpsReadQuery,
    OpsReadResult,
    build_ops_read_router,
)
from kortravelcommon.ops.resource_reader import ResourceReader
from kortravelcommon.ops.resource_router import build_resource_router
from pydantic import ValidationError

from app.clients.kor_travel_map import KorTravelMapBadRequest, KorTravelMapError
from app.clients.kor_travel_map_admin import KorTravelMapAdminClientDep
from app.core.config import settings
from app.core.rbac import AdminActor
from app.db import session as db_session
from app.schemas.ops_console import InboundListData, RunEventListData, RunListData
from app.services import ops_collections, ops_dagster, ops_panels, ops_system
from app.services import ops_console_actions as actions
from app.services import ops_console_pipeline as pipe
from app.services import ops_console_read as reads
from app.services.ops_console_live import live_router, ops_principal, ops_user

router = APIRouter(prefix="/admin/ops", tags=["admin-ops"])
router.include_router(live_router)

OpsPrincipal = Annotated[Principal, Depends(ops_principal)]
OpsUser = Annotated[AdminActor, Depends(ops_user)]
_PROBLEM = {"model": OpsProblem, "content": {"application/problem+json": {}}}
_ERRORS: dict[int | str, dict[str, Any]] = {404: _PROBLEM, 422: _PROBLEM}
_DAGSTER_ERRORS: dict[int | str, dict[str, Any]] = {404: _PROBLEM, 422: _PROBLEM, 503: _PROBLEM}
_ACTION_ERRORS: dict[int | str, dict[str, Any]] = {
    403: _PROBLEM,
    404: _PROBLEM,
    409: _PROBLEM,
    422: _PROBLEM,
}
CAPABILITIES = [
    "overview",
    "dagster",
    "failures",
    "logs",
    "calls",
    "live",
    "resources",
    "panels",
    "dependencies",
    "collections",
]


def _rid(request: Request) -> str:
    return str(getattr(request.state, "request_id", "") or "-")


_RESOURCE_TARGETS = (
    ("n150", "pinvi-api-latest"),
    ("n150", "pinvi-web-latest"),
    ("n150", "pinvi-dagster-code-server-latest"),
    ("n150", "kor-travel-shared-postgres"),
    ("n150", "kor-travel-dagster-daemon"),
    ("n150", "kor-travel-dagster-webserver"),
)


def _resource_reader(request: Request) -> ResourceReader:
    return _app_resource_reader(request.app)


def _app_resource_reader(app: FastAPI) -> ResourceReader:
    # 라우터는 모듈 단위로 등록하지만 DB 엔진과 캐시는 앱마다 분리한다.
    reader = getattr(app.state, "ops_resource_reader", None)
    if not isinstance(reader, ResourceReader):
        reader = ops_system.PinviResourceReader(
            lambda: db_session.engine,
            prometheus_url=settings.kt_ops_prometheus_url.strip(),
            dagster_url=settings.pinvi_dagster_base_url.strip(),
            container_targets=_RESOURCE_TARGETS,
            shared_network_targets=_RESOURCE_TARGETS,
            psi_unsupported_hosts=("odroid",),
        )
        app.state.ops_resource_reader = reader
    return reader


router.include_router(
    build_resource_router(
        _resource_reader,
        authenticate=ops_principal,
        request_id=_rid,
        denied_status=404,
    )
)


def _read_scope(query: OpsReadQuery) -> None:
    principal = query.principal
    if not isinstance(principal, Principal) or "ops:read" not in principal.scopes:
        raise OpsReadError(404, "NOT_FOUND")


async def _read_panels(query: OpsReadQuery) -> OpsReadResult:
    """outbox·PII·감사 보존·위치 로그 archive 요약 카드(값은 PinVi `ops_panels`)."""
    _read_scope(query)
    data, sources = await ops_panels.build_panels()
    return OpsReadResult(data=data, sources=sources or None)


async def _read_dependencies(query: OpsReadQuery) -> OpsReadResult:
    """의존 API·DB·Docker 수집 상태(`label`·`latency_ms`·`detail`)."""
    _read_scope(query)
    items = await ops_system.dependency_statuses(db_session.engine)
    return OpsReadResult(data=OpsDependencyList(items=items))


router.include_router(
    build_ops_read_router(
        OpsReaders(panels=_read_panels, dependencies=_read_dependencies),
        authenticate=ops_principal,
        request_id=_rid,
        denied_status=404,
    )
)


@dataclass(frozen=True)
class _CollectionCaller:
    principal: Principal
    console: CollectionConsole


def _collection_console(app: FastAPI) -> CollectionConsole:
    # 콘솔은 읽은 값을 잠시 담아 두므로 앱마다 하나만 만든다(자원 reader와 같다).
    console = getattr(app.state, "ops_collection_console", None)
    if not isinstance(console, CollectionConsole):
        console = ops_collections.build_console(_app_resource_reader(app))
        app.state.ops_collection_console = console
    return console


@asynccontextmanager
async def collections_warm_lifespan(app: FastAPI) -> AsyncIterator[None]:
    """수집 화면이 읽을 값을 뒤에서 한 번 미리 읽는다. 기동을 막지 않고, 실패하면 화면을 열 때 다시 읽는다."""
    if ops_dagster.state.bridge_executor is None:
        yield
        return
    task = asyncio.create_task(_collection_console(app).warm(), name="pinvi-ops-collections-warm")
    try:
        yield
    finally:
        task.cancel()
        await asyncio.gather(task, return_exceptions=True)


def _collection_caller(request: Request, principal: OpsPrincipal) -> _CollectionCaller:
    return _CollectionCaller(principal, _collection_console(request.app))


def _collection_reader(name: str) -> Callable[[OpsReadQuery], Awaitable[OpsReadResult]]:
    async def read(query: OpsReadQuery) -> OpsReadResult:
        caller = query.principal
        if not isinstance(caller, _CollectionCaller):
            raise OpsReadError(404, "NOT_FOUND")
        query = replace(query, principal=caller.principal)
        _read_scope(query)
        return await caller.console.readers()[name](query)

    return read


# 보기만 하므로 주기를 바꿔 보는 `collection_preview`는 열지 않는다.
router.include_router(
    build_ops_read_router(
        OpsReaders(
            collections=_collection_reader("collections"),
            collection=_collection_reader("collection"),
            collection_timeline=_collection_reader("collection_timeline"),
            collection_live=_collection_reader("collection_live"),
        ),
        authenticate=_collection_caller,
        request_id=_rid,
        denied_status=404,
    )
)


def _meta(request: Request, started: float, **extra: Any) -> OpsMeta:
    return OpsMeta(
        request_id=_rid(request),
        duration_ms=int((time.monotonic() - started) * 1000),
        generated_at=datetime.now(UTC),
        **extra,
    )


def _problem(
    request: Request,
    status: int,
    code: str,
    *,
    result: str | None = None,
    action_id: str | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    titles = {
        403: "Forbidden",
        404: "Not Found",
        409: "Conflict",
        422: "Unprocessable Content",
        503: "Service Unavailable",
    }
    body = OpsProblem(
        title=titles.get(status, "Error"),
        status=status,
        code=code,
        request_id=_rid(request),
        result=result,
        action_id=action_id,
    )
    payload = body.model_dump(mode="json", exclude_none=True)
    if result is not None:
        payload["action_id"] = action_id  # 동작 problem은 action_id가 null이어도 싣는다(§4.9)
    return JSONResponse(
        payload, status_code=status, media_type="application/problem+json", headers=headers
    )


def _require(principal: Principal, scope: str) -> None:
    if scope not in principal.scopes or (
        scope == "ops:logs" and not can_read_audit(principal.scopes)
    ):
        raise PermissionError(scope)


async def _guard(request: Request, fn: Callable[[], Any]) -> Any:
    try:
        return await fn()
    except reads.BadQuery as exc:
        return _problem(request, 422, exc.code)
    except pipe.NotFound as exc:
        return _problem(request, 404, exc.code)
    except pipe.SourceDown:
        return _problem(request, 503, "DAGSTER_UNAVAILABLE")
    except PermissionError:
        return _problem(request, 404, "RESOURCE_NOT_FOUND")


@router.get("/capabilities", response_model=OpsEnvelope[OpsCapabilities])
async def get_capabilities(
    request: Request, _p: OpsPrincipal, user: OpsUser
) -> OpsEnvelope[OpsCapabilities]:
    started = time.monotonic()
    return OpsEnvelope(
        data=build_ops_capabilities(
            _access(_p, user),
            capabilities=CAPABILITIES,
            topics=sorted(DEFAULT_TOPICS, key=lambda spec: spec.name),
            actions=sorted(actions.ACTIONS),
            live_enabled=True,
        ),
        meta=_meta(request, started),
    )


@router.get("/logs", response_model=OpsEnvelope[OpsLogListData], responses=_ERRORS)
async def get_logs(
    request: Request,
    principal: OpsPrincipal,
    user: OpsUser,
    source: Annotated[LogSource, Query()] = "system",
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
            audit_actor=_access(principal, user).audit_actor,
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
    user: OpsUser,
    request_id: Annotated[str, Path(max_length=64)],
    local_only: bool = False,
    include_map: bool = False,
) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[OpsTimelineData]:
        _require(principal, "ops:logs")
        client = getattr(request.app.state, "kor_travel_map_admin_client", None)
        if client is not None:
            client = client.with_request_id(_rid(request))
        timeline = await reads.build_timeline(
            request_id,
            local_only=local_only,
            map_client=client,
            include_map=include_map,
            audit_actor=_access(principal, user).audit_actor,
        )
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
    status_code: Annotated[int | None, Query(ge=100, le=599)] = None,
    error_class: Annotated[str | None, Query(max_length=200)] = None,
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
            status_code=status_code,
            error_class=error_class,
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
    user: OpsUser,
    min_status: Annotated[int | None, Query(ge=100, le=599)] = None,
    route: Annotated[str | None, Query(max_length=200)] = None,
    request_id: Annotated[str | None, Query(max_length=64)] = None,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    cursor: Annotated[str | None, Query(max_length=2048)] = None,
) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[InboundListData]:
        _require(principal, "ops:logs")
        page = await reads.list_inbound(
            audit_actor=_access(principal, user).audit_actor,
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


# --- Map 중계(common ops-console-parity §2.5) -------------------------------------------------
# Map 공용 `{ops}` 로그·인바운드 요청을 모양 그대로 중계해 공용 `LogExplorer`·`InboundRequestTable`이 PinVi
# 자기 로그와 같은 reader로 그린다. 옛 `/admin/ops/map/*` 변환 proxy(`debug_logs.py`)를 대신한다.


def _map_items[T: (OpsLogRecord, OpsInboundRequestRecord)](
    payload: dict[str, Any], model: type[T]
) -> tuple[list[T], str | None]:
    """Map 응답 항목을 PinVi가 pin한 common 모델로 검증한다(Map이 더 새 common이면 모르는 필드는 버린다)."""
    data = payload.get("data")
    items = data.get("items") if isinstance(data, dict) else None
    if not isinstance(items, list):
        raise _MapRelayDown
    fields = model.model_fields.keys()
    try:
        rows = [
            model.model_validate({key: value for key, value in item.items() if key in fields})
            for item in items
            if isinstance(item, dict)
        ]
    except ValidationError as exc:
        raise _MapRelayDown from exc
    if len(rows) != len(items):
        raise _MapRelayDown
    meta = payload.get("meta")
    page = meta.get("page") if isinstance(meta, dict) else None
    after = page.get("next_cursor") if isinstance(page, dict) else None
    return rows, after if isinstance(after, str) and after else None


class _MapRelayDown(Exception):
    """Map 중계 실패(미배포·인증·응답 형식) — 503 `SOURCE_UNAVAILABLE`."""


async def _map_guard(request: Request, fn: Callable[[], Any]) -> Any:
    try:
        return await _guard(request, fn)
    except KorTravelMapBadRequest as exc:
        return _problem(request, 422, exc.code or "BAD_QUERY")
    except KorTravelMapError, _MapRelayDown:
        return _problem(request, 503, "SOURCE_UNAVAILABLE")


@router.get(
    "/map/logs",
    response_model=OpsEnvelope[OpsLogListData],
    responses=_DAGSTER_ERRORS,
)
async def get_map_logs(
    request: Request,
    principal: OpsPrincipal,
    user: OpsUser,
    map_client: KorTravelMapAdminClientDep,
    min_level: Annotated[LogLevel | None, Query()] = None,
    q: Annotated[str | None, Query(max_length=200)] = None,
    request_id: Annotated[str | None, Query(max_length=64)] = None,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    cursor: Annotated[str | None, Query(max_length=2048)] = None,
) -> Any:
    """Map system 로그 중계(`ops:logs`). `q`는 Map 쪽에서 message·event·logger를 함께 찾는다."""
    started = time.monotonic()

    async def run() -> OpsEnvelope[OpsLogListData]:
        _require(principal, "ops:logs")
        payload = await map_client.relay_ops_logs(
            min_level=min_level, q=q, request_id=request_id, page_size=page_size, cursor=cursor
        )
        items, after = _map_items(payload, OpsLogRecord)
        # Map도 가리지만 그것에만 기대지 않는다.
        viewer = _access(principal, user).audit_actor
        items = [reads.own_accounts(item, viewer) for item in items]
        return OpsEnvelope(
            data=OpsLogListData(items=items),
            meta=_meta(request, started, page=OpsPageMeta(page_size=page_size, next_cursor=after)),
        )

    return await _map_guard(request, run)


@router.get(
    "/map/calls/inbound",
    response_model=OpsEnvelope[InboundListData],
    responses=_DAGSTER_ERRORS,
)
async def get_map_inbound(
    request: Request,
    principal: OpsPrincipal,
    user: OpsUser,
    map_client: KorTravelMapAdminClientDep,
    method: Annotated[str | None, Query(pattern=r"^[A-Za-z]{1,10}$")] = None,
    route: Annotated[str | None, Query(max_length=200)] = None,
    min_status: Annotated[int | None, Query(ge=100, le=599)] = None,
    request_id: Annotated[str | None, Query(max_length=64)] = None,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    cursor: Annotated[str | None, Query(max_length=2048)] = None,
) -> Any:
    """Map 인바운드 요청 중계(PinVi 쪽 `ops:logs` — 자기 인바운드 요청과 같은 권한)."""
    started = time.monotonic()

    async def run() -> OpsEnvelope[InboundListData]:
        _require(principal, "ops:logs")
        payload = await map_client.relay_ops_inbound(
            method=method.upper() if method else None,
            route=route,
            min_status=min_status,
            request_id=request_id,
            page_size=page_size,
            cursor=cursor,
        )
        items, after = _map_items(payload, OpsInboundRequestRecord)
        # Map도 가리지만 그것에만 기대지 않는다.
        viewer = _access(principal, user).audit_actor
        items = [reads.own_accounts(item, viewer) for item in items]
        return OpsEnvelope(
            data=InboundListData(items=items),
            meta=_meta(request, started, page=OpsPageMeta(page_size=page_size, next_cursor=after)),
        )

    return await _map_guard(request, run)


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


# 파이프라인(§4.4~§4.8a) ---------------------------------------------------------------
def _access(principal: Principal, user: AdminActor) -> ActionAccess:
    roles = user.roles if str(user.admin_id) == principal.sub else frozenset()
    return actions.access(principal.sub, principal.scopes, roles, name=user.username)


def _envelope(
    request: Request,
    started: float,
    res: pipe.Result[Any],
    *,
    page_size: int | None = None,
    data: Any = None,
) -> OpsEnvelope[Any]:
    """`data`를 주면 목록 wrapper(`{items}`)로 감싼 값을 싣는다."""
    return OpsEnvelope(
        data=res.data if data is None else data,
        meta=_meta(
            request,
            started,
            page=(
                OpsPageMeta(page_size=page_size, next_cursor=res.next_cursor)
                if page_size is not None
                else None
            ),
            live_cursor=res.live_cursor,
            ledger_id=res.ledger_id,
            sources=res.sources or None,
        ),
    )


@router.get("/overview", response_model=OpsEnvelope[OpsOverviewData], responses=_ERRORS)
async def get_overview(request: Request, principal: OpsPrincipal, user: OpsUser) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[Any]:
        _require(principal, "ops:read")
        return _envelope(
            request,
            started,
            await pipe.overview(
                audit=can_read_audit(principal.scopes),
                audit_actor=_access(principal, user).audit_actor,
            ),
        )

    return await _guard(request, run)


@router.get("/dagster/catalog", response_model=OpsEnvelope[OpsDagsterCatalog], responses=_ERRORS)
async def get_dagster_catalog(request: Request, principal: OpsPrincipal) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[Any]:
        _require(principal, "ops:read")
        return _envelope(request, started, await pipe.catalog())

    return await _guard(request, run)


@router.get(
    "/dagster/jobs/{job_key}", response_model=OpsEnvelope[OpsJobDetail], responses=_DAGSTER_ERRORS
)
async def get_dagster_job(
    request: Request,
    principal: OpsPrincipal,
    job_key: Annotated[str, Path(max_length=300)],
) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[Any]:
        _require(principal, "ops:read")
        return _envelope(request, started, await pipe.job_detail(job_key))

    return await _guard(request, run)


@router.get("/dagster/runs", response_model=OpsEnvelope[RunListData], responses=_DAGSTER_ERRORS)
async def get_dagster_runs(
    request: Request,
    principal: OpsPrincipal,
    job_key: Annotated[str | None, Query(max_length=300)] = None,
    status: Annotated[RunStatus | None, Query()] = None,
    signature: Annotated[str | None, Query(max_length=200)] = None,
    started_from: Annotated[datetime | None, Query()] = None,
    started_to: Annotated[datetime | None, Query()] = None,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    cursor: Annotated[str | None, Query(max_length=2048)] = None,
) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[Any]:
        _require(principal, "ops:read")
        for value in (started_from, started_to):
            if value is not None and value.tzinfo is None:
                raise reads.BadQuery("INSTANT_OFFSET_REQUIRED")
        res = await pipe.list_runs(
            job_key=job_key,
            status=status,
            signature=signature,
            started_from=started_from,
            started_to=started_to,
            page_size=page_size,
            cursor=cursor,
        )
        return _envelope(
            request, started, res, page_size=page_size, data=RunListData(items=res.data)
        )

    return await _guard(request, run)


@router.get(
    "/dagster/runs/{run_id}", response_model=OpsEnvelope[OpsRunDetail], responses=_DAGSTER_ERRORS
)
async def get_dagster_run(
    request: Request,
    principal: OpsPrincipal,
    user: OpsUser,
    run_id: Annotated[str, Path(max_length=64)],
) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[Any]:
        _require(principal, "ops:read")
        res = await pipe.run_detail(
            run_id, caller=_access(principal, user), include_text="ops:logs" in principal.scopes
        )
        return _envelope(request, started, res)

    return await _guard(request, run)


@router.get(
    "/dagster/runs/{run_id}/events",
    response_model=OpsEnvelope[RunEventListData],
    responses=_DAGSTER_ERRORS,
)
async def get_dagster_run_events(
    request: Request,
    principal: OpsPrincipal,
    run_id: Annotated[str, Path(max_length=64)],
    min_level: Annotated[LogLevel | None, Query()] = None,
    step_key: Annotated[list[str] | None, Query(max_length=300)] = None,
    errors_only: bool = False,
    page_size: Annotated[int, Query(ge=1, le=200)] = 100,
    cursor: Annotated[str | None, Query(max_length=2048)] = None,
) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[Any]:
        _require(principal, "ops:logs")
        res = await pipe.run_events(
            run_id,
            min_level=min_level,
            step_key=step_key,
            errors_only=errors_only,
            page_size=page_size,
            cursor=cursor,
        )
        return _envelope(
            request, started, res, page_size=page_size, data=RunEventListData(items=res.data)
        )

    return await _guard(request, run)


@router.get(
    "/dagster/runs/{run_id}/stall",
    response_model=OpsEnvelope[OpsStallEstimate],
    responses=_DAGSTER_ERRORS,
)
async def get_dagster_run_stall(
    request: Request,
    principal: OpsPrincipal,
    run_id: Annotated[str, Path(max_length=64)],
) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[Any]:
        _require(principal, "ops:metrics")
        return _envelope(request, started, await pipe.run_stall(run_id))

    return await _guard(request, run)


@router.get("/dagster/schedules", response_model=OpsEnvelope[OpsScheduleList], responses=_ERRORS)
async def get_dagster_schedules(request: Request, principal: OpsPrincipal, user: OpsUser) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[Any]:
        _require(principal, "ops:read")
        res = await pipe.schedules(caller=_access(principal, user))
        return _envelope(request, started, res, data=OpsScheduleList(items=res.data))

    return await _guard(request, run)


@router.get("/failures", response_model=OpsEnvelope[OpsFailureList], responses=_ERRORS)
async def get_failures(
    request: Request,
    principal: OpsPrincipal,
    user: OpsUser,
    include_canceled: bool = False,
    state: Annotated[Literal["open", "acked", "muted", "resolved"] | None, Query()] = None,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    cursor: Annotated[str | None, Query(max_length=2048)] = None,
) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[Any]:
        _require(principal, "ops:read")
        res = await pipe.list_failures(
            include_canceled=include_canceled,
            state=state,
            page_size=page_size,
            cursor=cursor,
            include_text="ops:logs" in principal.scopes,
            caller=_access(principal, user),
        )
        return _envelope(
            request, started, res, page_size=page_size, data=OpsFailureList(items=res.data)
        )

    return await _guard(request, run)


@router.get(
    "/failures/{signature}", response_model=OpsEnvelope[OpsFailureSignature], responses=_ERRORS
)
async def get_failure(
    request: Request,
    principal: OpsPrincipal,
    user: OpsUser,
    signature: Annotated[str, Path(max_length=300)],
) -> Any:
    started = time.monotonic()

    async def run() -> OpsEnvelope[Any]:
        _require(principal, "ops:read")
        res = await pipe.failure_detail(
            signature, include_text="ops:logs" in principal.scopes, caller=_access(principal, user)
        )
        return _envelope(request, started, res)

    return await _guard(request, run)


# 동작(§4.9) ------------------------------------------------------------------------
def _action_response(
    request: Request, started: float, record: ActionRecord, *, replayed: bool
) -> JSONResponse:
    headers = dict(REPLAY_HEADERS) if replayed else None
    if record.result == "blocked":
        return _problem(
            request,
            409,
            record.reason_code or "ACTION_BLOCKED",
            result="blocked",
            action_id=record.action_id,
            headers=headers,
        )
    outcome = OpsActionOutcome(
        action_id=record.action_id,
        action=record.action,
        target=OpsActionTarget(kind=record.target_kind, id=record.target_id),
        result=record.result,
        effect=shown_effect(record),
        reason_code=record.reason_code,
    )
    envelope: OpsEnvelope[OpsActionOutcome] = OpsEnvelope(
        data=outcome, meta=_meta(request, started)
    )
    return JSONResponse(
        envelope.model_dump(mode="json", exclude_none=True),
        status_code=record.http_status or 200,
        headers=headers,
    )


async def _run_action(
    request: Request,
    started: float,
    *,
    caller: ActionAccess,
    action_id: str,
    token: str,
    ctx_args: dict[str, Any],
) -> JSONResponse:
    store = actions.store()
    actor = caller.actor
    try:
        outcome = await actions.execute(actions.make_ctx(**ctx_args), caller=caller)
    except pipe.NotFound as exc:
        await store.complete(
            actor=actor, action_id=action_id, token=token, result="rejected", http_status=404
        )
        return _problem(request, 404, exc.code, result="rejected", action_id=action_id)
    # 취소와 미분류 예외에서는 시도를 끝내지 않는다. lease 만료 뒤 unknown을 상위에서 확인한다.
    record = await store.complete(
        actor=actor,
        action_id=action_id,
        token=token,
        result=outcome.result,
        http_status=outcome.http_status,
        effect=outcome.effect,
        reason_code=outcome.reason_code,
    )
    assert record is not None
    return _action_response(request, started, record, replayed=False)


@router.post("/actions", response_model=OpsEnvelope[OpsActionOutcome], responses=_ACTION_ERRORS)
async def post_action(
    request: Request,
    principal: OpsPrincipal,
    user: OpsUser,
    body: Annotated[dict[str, Any], Body()],
    idempotency_key: Annotated[str | None, Header(alias="Idempotency-Key")] = None,
) -> Any:
    """동작 실행. 결과 5종과 HTTP 상태는 §4.9 표, 같은 키·같은 본문 재요청은 저장 결과를 같은 상태로 재생한다."""
    started = time.monotonic()
    try:
        action_id = parse_idempotency_key(idempotency_key)
    except ValueError:
        return _problem(request, 422, "IDEMPOTENCY_KEY_INVALID", result="rejected")
    try:
        req = OpsActionRequest.model_validate(body)
    except ValidationError:
        return _problem(request, 422, "REQUEST_INVALID", result="rejected", action_id=action_id)
    try:
        caller = _access(principal, user)
        tier, params = actions.validate(caller, req)
    except actions.Rejected as exc:
        return _problem(request, exc.status, exc.code, result="rejected", action_id=action_id)
    actor = principal.sub
    body_in = actions.redacted_body(req)  # PinVi 가림기로 reason·memo를 먼저 가린다(지문도 이 본문)
    begin = await actions.store().begin(
        actor=actor,
        action_id=action_id,
        body=body_in,
        tier=tier,
        request_id=_rid(request),
        actor_name=caller.actor_name,
    )
    if begin.kind == "replay":
        if (
            begin.record is None
            or begin.record.action_id != action_id
            or begin.record.action != req.action
            or not actions.can_read(caller, begin.record)
        ):
            return _problem(request, 404, "ACTION_NOT_FOUND")
        return _action_response(request, started, begin.record, replayed=True)
    if begin.kind in ("in_progress", "mismatch"):
        code = (
            "IDEMPOTENCY_IN_PROGRESS"
            if begin.kind == "in_progress"
            else ("IDEMPOTENCY_KEY_MISMATCH")
        )
        return _problem(request, 409, code, result="blocked", action_id=action_id)
    assert begin.token is not None
    return await _run_action(
        request,
        started,
        caller=caller,
        action_id=action_id,
        token=begin.token,
        ctx_args={
            "actor": actor,
            "action_id": action_id,
            "request_id": _rid(request),
            "action": req.action,
            "target_id": req.target.id,
            "reason": body_in.get("reason"),
            "params": params,
        },
    )


def _action_id_or_none(value: str) -> str | None:
    try:
        return parse_idempotency_key(value)
    except ValueError:
        return None


@router.get(
    "/actions/{action_id}", response_model=OpsEnvelope[OpsActionOutcome], responses=_ACTION_ERRORS
)
async def get_action(
    request: Request,
    principal: OpsPrincipal,
    user: OpsUser,
    action_id: Annotated[str, Path(max_length=64)],
) -> Any:
    """저장된 결과("결과 확인"). `unknown`이면 대상을 다시 조회해 효과가 확인되면 common
    `ActionStore.resolve_unknown`으로 확정하고(다시 실행하지 않는다, `resolved_by = requery`), 확인되지
    않으면 `unknown` 그대로 현재 판정을 `effect.observed`에 싣는다."""
    started = time.monotonic()
    key = _action_id_or_none(action_id)
    caller = _access(principal, user)
    record = await actions.lookup(caller, key) if key else None
    if record is None:
        return _problem(request, 404, "ACTION_NOT_FOUND")
    effect = dict(shown_effect(record) or {})
    if record.result == "unknown":
        resolved, observed = await actions.requery(record, caller=caller, request_id=_rid(request))
        if resolved is not None:
            if not actions.can_read(caller, resolved):
                return _problem(request, 404, "ACTION_NOT_FOUND")
            record = resolved
            effect = dict(shown_effect(record) or {})
        else:
            effect["observed"] = observed
    outcome = OpsActionOutcome(
        action_id=record.action_id,
        action=record.action,
        target=OpsActionTarget(kind=record.target_kind, id=record.target_id),
        result=record.result or "unknown",
        effect=effect or None,
        reason_code=record.reason_code,
    )
    return OpsEnvelope(data=outcome, meta=_meta(request, started))


@router.post(
    "/actions/{action_id}/recover",
    response_model=OpsEnvelope[OpsActionOutcome],
    responses=_ACTION_ERRORS,
)
async def recover_action(
    request: Request,
    principal: OpsPrincipal,
    user: OpsUser,
    action_id: Annotated[str, Path(max_length=64)],
    body: Annotated[dict[str, Any] | None, Body()] = None,
) -> Any:
    """`unknown`을 상위 상태로 확정한다. 쓰기를 다시 할 수 있으므로 역할·tier를 이 시점에 다시 확인한다."""
    started = time.monotonic()
    key = _action_id_or_none(action_id)
    caller = _access(principal, user)
    record = await actions.lookup(caller, key) if key else None
    if record is None or key is None:
        return _problem(request, 404, "ACTION_NOT_FOUND")
    if record.result != "unknown":
        return _problem(request, 409, "ACTION_NOT_UNKNOWN", result="blocked", action_id=key)
    payload = body or {}
    reason, confirm = payload.get("reason"), payload.get("confirm_text")
    req = OpsActionRequest(
        action=record.action,
        target=OpsActionTarget(kind=record.target_kind, id=record.target_id),
        reason=reason if isinstance(reason, str) else None,
        confirm_text=confirm if isinstance(confirm, str) else None,
        params=record.params,
        dry_run=record.dry_run,
    )
    try:
        _, params = actions.validate(caller, req)
    except actions.Rejected as exc:
        return _problem(request, exc.status, exc.code, result="rejected", action_id=key)
    # 먼저 다시 조회해 효과가 확인되면 다시 보내지 않고 확정한다(resolve_unknown).
    resolved, _observed = await actions.requery(record, caller=caller, request_id=_rid(request))
    if resolved is not None:
        if not actions.can_read(caller, resolved):
            return _problem(request, 404, "ACTION_NOT_FOUND")
        return _action_response(request, started, resolved, replayed=False)
    if actions.needs_operator(record):
        return _problem(request, 409, "RECOVERY_NEEDS_OPERATOR", result="blocked", action_id=key)
    token = await actions.store().reopen_for_recover(principal.sub, key, request_id=_rid(request))
    if token is None:
        return _problem(request, 409, "IDEMPOTENCY_IN_PROGRESS", result="blocked", action_id=key)
    return await _run_action(
        request,
        started,
        caller=caller,
        action_id=key,
        token=token,
        ctx_args={
            "actor": principal.sub,
            "action_id": key,
            "request_id": _rid(request),
            "action": record.action,
            "target_id": record.target_id,
            "reason": record.reason,
            "params": params,
        },
    )


@router.post(
    "/actions/{action_id}/resolve",
    response_model=OpsEnvelope[OpsActionOutcome],
    responses=_ACTION_ERRORS,
)
async def resolve_action(
    request: Request,
    principal: OpsPrincipal,
    user: OpsUser,
    action_id: Annotated[str, Path(max_length=64)],
    body: Annotated[dict[str, Any], Body()],
) -> Any:
    """결과 미상(`unknown`)을 운영자가 대상 상태를 직접 확인해 확정한다(common parity §3.1, `ActionHistory`).

    다시 실행하지 않는다 — `applied`는 `accepted`, `not_applied`는 `blocked`(`OPERATOR_CONFIRMED_NOT_APPLIED`)로
    닫고 `resolved_by = operator`·확인자·가린 사유를 남긴다. 그 동작을 지금 실행할 수 있는 주체만 확정한다."""
    started = time.monotonic()
    key = _action_id_or_none(action_id)
    if key is None:
        return _problem(request, 404, "ACTION_NOT_FOUND")
    try:
        resolution = OpsActionResolution.model_validate(body, strict=True)
    except ValidationError:
        return _problem(request, 422, "REQUEST_INVALID", result="rejected", action_id=key)
    reason = resolution.reason.strip()
    if len(reason) < MIN_REASON_CHARS:
        return _problem(request, 422, "REASON_REQUIRED", result="rejected", action_id=key)
    caller = _access(principal, user)
    state, record = await actions.resolve_by_operator(
        caller,
        key,
        resolution=resolution.resolution,
        reason=reason,
        original_actor=resolution.actor,
        request_id=_rid(request),
    )
    if record is None or state == "not_found":
        return _problem(request, 404, "ACTION_NOT_FOUND")
    conflict = {
        "dry_run": "ACTION_NOT_RESOLVABLE",
        "in_progress": "IDEMPOTENCY_IN_PROGRESS",
        "not_unknown": "ACTION_NOT_UNKNOWN",
    }.get(state)
    if conflict is not None:
        return _problem(request, 409, conflict, result="blocked", action_id=key)
    outcome = OpsActionOutcome(
        action_id=record.action_id,
        action=record.action,
        target=OpsActionTarget(kind=record.target_kind, id=record.target_id),
        result=record.result or "unknown",
        effect=shown_effect(record),
        reason_code=record.reason_code,
    )
    return JSONResponse(
        OpsEnvelope(data=outcome, meta=_meta(request, started)).model_dump(
            mode="json", exclude_none=True
        ),
        headers={"Cache-Control": "no-store"},
    )


_HISTORY_QUERY = frozenset({"target_kind", "target_id", "page_size", "cursor"})


@router.get(
    "/actions",
    response_model=OpsEnvelope[OpsActionHistory],
    responses={404: _PROBLEM, 422: _PROBLEM},
)
async def list_action_history(request: Request, principal: OpsPrincipal, user: OpsUser) -> Any:
    """대상별 동작 감사 이력(`GET {ops}/actions?target_kind=&target_id=`, 최신 순, 서명 keyset cursor).

    지금 실행할 수 있는 동작만 보인다(권한 회수 뒤에는 그 동작의 행도 숨는다)."""
    started = time.monotonic()
    query = request.query_params
    target_kind = query.get("target_kind") or ""
    target_id = query.get("target_id") or ""
    cursor = query.get("cursor")
    try:
        page_size = int(query.get("page_size", "50"))
    except ValueError:
        page_size = 0
    if (
        not 0 < len(target_kind) <= 64
        or not 0 < len(target_id) <= 256
        or not 1 <= page_size <= 200
        or any(len(query.getlist(name)) > 1 for name in query)
        or not set(query) <= _HISTORY_QUERY
    ):
        return _problem(request, 422, "INVALID_QUERY")
    caller = _access(principal, user)
    if not caller.visible(actions.ACTIONS):
        return _problem(request, 404, "RESOURCE_NOT_FOUND")
    codec = reads.cursor_codec()
    fingerprint = query_fingerprint(
        "created_at_desc", {"target_kind": target_kind, "target_id": target_id}
    )
    before: tuple[str, int] | None = None
    if cursor is not None:
        try:
            if not 0 < len(cursor) <= 2048:
                raise CursorTampered("cursor 길이가 올바르지 않습니다.")
            raw = codec.decode(cursor, kind="ops.actions", fingerprint=fingerprint)
            if (
                not isinstance(raw, list)
                or len(raw) != 2
                or not isinstance(raw[0], str)
                or type(raw[1]) is not int
            ):
                raise CursorTampered("cursor 값이 올바르지 않습니다.")
            datetime.fromisoformat(raw[0])
            before = (raw[0], raw[1])
        except CursorTampered, ValueError:
            return _problem(request, 422, CursorTampered.code)
    records, nxt = await actions.history(
        caller, target_kind, target_id, limit=page_size, before=before
    )
    data = OpsActionHistory(items=[action_record_model(record) for record in records])
    next_cursor = (
        None
        if nxt is None
        else codec.encode(kind="ops.actions", fingerprint=fingerprint, key=[nxt[0], nxt[1]])
    )
    meta = _meta(request, started, page=OpsPageMeta(page_size=page_size, next_cursor=next_cursor))
    return JSONResponse(
        OpsEnvelope(data=data, meta=meta).model_dump(mode="json", exclude_none=True),
        headers={"Cache-Control": "no-store"},
    )
