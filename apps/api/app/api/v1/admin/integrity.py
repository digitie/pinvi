"""`/admin/integrity/*` — kor-travel-map + Pinvi app consistency."""

from __future__ import annotations

import base64
import binascii
import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from pydantic import ValidationError

from app.api.v1.admin.ops_proxy import map_ops_errors, next_cursor, parse_request_id
from app.clients.kor_travel_map_admin import KorTravelMapAdminClientDep
from app.core.deps import DbSession
from app.core.rbac import AdminActor, require_role
from app.schemas.admin import (
    AdminConsistencyReportRecord,
    AdminConsistencyReportsResponse,
    AdminIntegrityIssueActionRequest,
    AdminIntegrityIssueActionResponse,
    AdminIntegrityIssueRecord,
    AdminIntegrityIssuesResponse,
)
from app.schemas.envelope import Envelope
from app.services.admin_app_integrity import (
    list_pinvi_app_integrity_issue_page,
    sorted_pinvi_app_integrity_issues,
)
from app.services.admin_audit import append_admin_audit
from app.services.admin_integrity_merge import IntegrityCursorError, merge_integrity_issues
from app.services.admin_sorts import AdminConsistencyReportSort, AdminIntegritySort, SortOrder

router = APIRouter(prefix="/admin/integrity", tags=["admin"])
_INTEGRITY_CURSOR_PREFIX = "pinvi-integrity:"

IntegrityIssueSource = Annotated[
    str,
    Query(pattern="^(all|kor_travel_map|pinvi_app)$"),
]


@router.get("/issues", response_model=Envelope[AdminIntegrityIssuesResponse])
async def list_integrity_issues(
    _admin: Annotated[AdminActor, Depends(require_role("admin", "operator"))],
    admin_client: KorTravelMapAdminClientDep,
    db: DbSession,
    source: IntegrityIssueSource = "all",
    status_filter: Annotated[
        str | None,
        Query(alias="status", pattern="^(open|acknowledged|resolved|ignored)$"),
    ] = "open",
    severity: Annotated[
        str | None,
        Query(pattern="^(info|warning|error|critical)$"),
    ] = None,
    violation_type: Annotated[str | None, Query()] = None,
    provider: Annotated[str | None, Query()] = None,
    dataset_key: Annotated[str | None, Query()] = None,
    feature_id: Annotated[str | None, Query()] = None,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    cursor: Annotated[str | None, Query()] = None,
    sort: Annotated[AdminIntegritySort | None, Query()] = None,
    order: Annotated[SortOrder, Query()] = "asc",
) -> Envelope[AdminIntegrityIssuesResponse]:
    """Return kor-travel-map issues and Pinvi app-owned integrity issues."""
    if sort is not None:
        filters: dict[str, str | None] = {
            "status_filter": status_filter,
            "severity": severity,
            "violation_type": violation_type,
            "provider": provider,
            "dataset_key": dataset_key,
            "feature_id": feature_id,
        }

        async def fetch_upstream(
            upstream_cursor: str | None,
        ) -> tuple[list[AdminIntegrityIssueRecord], str | None]:
            with map_ops_errors(message_subject="kor_travel_map integrity issue"):
                payload = await admin_client.list_integrity_issues(
                    **filters,
                    page_size=page_size,
                    cursor=upstream_cursor,
                    sort=sort,
                    order=order,
                )
            return (
                _validate_items(
                    payload,
                    AdminIntegrityIssueRecord,
                    "kor_travel_map integrity issue item 형식이 올바르지 않습니다.",
                ),
                next_cursor(_meta(payload)),
            )

        app_issues: list[AdminIntegrityIssueRecord] = []
        if source != "kor_travel_map":
            app_issues = await sorted_pinvi_app_integrity_issues(
                db, **filters, sort=sort, order=order
            )
        try:
            merged = await merge_integrity_issues(
                app_issues,
                fetch_upstream if source != "pinvi_app" else None,
                sort=sort,
                order=order,
                page_size=page_size,
                cursor=cursor,
            )
        except IntegrityCursorError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={
                    "code": "INVALID_CURSOR",
                    "message": "정합성 issue cursor가 지금 정렬과 맞지 않습니다.",
                },
            ) from exc
        return Envelope.of(
            AdminIntegrityIssuesResponse(
                items=merged.items, page_size=page_size, next_cursor=merged.next_cursor
            )
        )

    app_items: list[AdminIntegrityIssueRecord] = []
    upstream_items: list[AdminIntegrityIssueRecord] = []
    app_next_cursor: str | None = None
    upstream_next_cursor: str | None = None

    cursor_state = _decode_integrity_cursor(
        cursor,
        default_source="app" if source == "pinvi_app" else "upstream",
    )
    app_done = bool(cursor_state.get("app_done"))
    upstream_done = bool(cursor_state.get("upstream_done"))

    if source == "pinvi_app":
        app_page_size = page_size
    elif source == "all" and not app_done:
        if upstream_done:
            app_page_size = page_size
        else:
            app_page_size = 0 if page_size == 1 else max(1, page_size // 2)
    else:
        app_page_size = 0

    if source in {"all", "pinvi_app"} and app_page_size > 0:
        app_page = await list_pinvi_app_integrity_issue_page(
            db,
            status_filter=status_filter,
            severity=severity,
            violation_type=violation_type,
            provider=provider,
            dataset_key=dataset_key,
            feature_id=feature_id,
            page_size=app_page_size,
            cursor=_cursor_string(cursor_state.get("app")),
        )
        app_items = app_page.items
        app_next_cursor = app_page.next_cursor
        app_done = app_next_cursor is None

    should_fetch_upstream = source in {"all", "kor_travel_map"} and not upstream_done
    if should_fetch_upstream:
        upstream_page_size = page_size if source == "kor_travel_map" else page_size - len(app_items)
        if upstream_page_size > 0:
            upstream_cursor = _cursor_string(cursor_state.get("upstream"))
            with map_ops_errors(message_subject="kor_travel_map integrity issue"):
                payload = await admin_client.list_integrity_issues(
                    status_filter=status_filter,
                    severity=severity,
                    violation_type=violation_type,
                    provider=provider,
                    dataset_key=dataset_key,
                    feature_id=feature_id,
                    page_size=upstream_page_size,
                    cursor=upstream_cursor,
                )
            upstream_items = _validate_items(
                payload,
                AdminIntegrityIssueRecord,
                "kor_travel_map integrity issue item 형식이 올바르지 않습니다.",
            )
            upstream_next_cursor = next_cursor(_meta(payload))
            upstream_done = upstream_next_cursor is None

    if source == "pinvi_app":
        response_next_cursor = _encode_integrity_cursor(
            app_cursor=app_next_cursor,
            upstream_cursor=None,
            app_done=app_done,
            upstream_done=True,
        )
    elif source == "all":
        response_next_cursor = _encode_integrity_cursor(
            app_cursor=app_next_cursor,
            upstream_cursor=upstream_next_cursor,
            app_done=app_done,
            upstream_done=upstream_done,
        )
    else:
        response_next_cursor = upstream_next_cursor

    return Envelope.of(
        AdminIntegrityIssuesResponse(
            items=[*app_items, *upstream_items],
            page_size=page_size,
            next_cursor=response_next_cursor,
        )
    )


@router.post(
    "/issues/{issue_id}/action",
    response_model=Envelope[AdminIntegrityIssueActionResponse],
)
async def action_integrity_issue(
    issue_id: str,
    body: AdminIntegrityIssueActionRequest,
    request: Request,
    admin: Annotated[AdminActor, Depends(require_role("admin"))],
    db: DbSession,
    admin_client: KorTravelMapAdminClientDep,
    x_request_id: Annotated[str | None, Header(alias="X-Request-Id")] = None,
) -> Envelope[AdminIntegrityIssueActionResponse]:
    """kor-travel-map `/v1/admin/issues/{id}` 상태 조치 relay + Pinvi audit."""
    if issue_id.startswith("pinvi_app:"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "PINVI_APP_INTEGRITY_ACTION_UNSUPPORTED",
                "message": "Pinvi app-owned integrity issue 조치는 아직 read-only입니다.",
            },
        )

    reason = body.kor_travel_map_reason or body.access_reason
    with map_ops_errors(message_subject="kor_travel_map integrity issue action"):
        payload = await admin_client.patch_admin_issue(
            issue_id,
            action=body.action,
            reason=reason,
            operator="pinvi-admin",
        )
    issue = _validate_issue(
        payload,
        "kor_travel_map integrity issue action 응답 형식이 올바르지 않습니다.",
    )
    result = AdminIntegrityIssueActionResponse(action=body.action, issue=issue)

    await append_admin_audit(
        db,
        actor_user_id=admin.admin_id,
        action="integrity_issue.action",
        resource_type="integrity_issue",
        resource_id=issue_id,
        before_state=None,
        after_state={
            "action": body.action,
            "status": issue.status,
            "feature_id": issue.feature_id,
            "provider": issue.provider,
            "dataset_key": issue.dataset_key,
            "violation_type": issue.violation_type,
        },
        access_reason=body.access_reason,
        target_pii_fields=None,
        ip_hash_input=request.client.host if request.client else "",
        user_agent=request.headers.get("user-agent"),
        request_id=parse_request_id(x_request_id),
    )
    await db.commit()
    return Envelope.of(result)


@router.get("/reports", response_model=Envelope[AdminConsistencyReportsResponse])
async def list_consistency_reports(
    _admin: Annotated[AdminActor, Depends(require_role("admin", "operator"))],
    admin_client: KorTravelMapAdminClientDep,
    severity_max: Annotated[str | None, Query(pattern="^(OK|WARN|ERROR)$")] = None,
    page_size: Annotated[int, Query(ge=1, le=200)] = 50,
    cursor: Annotated[str | None, Query()] = None,
    sort: Annotated[AdminConsistencyReportSort | None, Query()] = None,
    order: Annotated[SortOrder, Query()] = "asc",
) -> Envelope[AdminConsistencyReportsResponse]:
    """kor-travel-map `/v1/ops/consistency/reports` proxy."""
    with map_ops_errors(message_subject="kor_travel_map consistency report"):
        payload = await admin_client.list_consistency_reports(
            severity_max=severity_max,
            page_size=page_size,
            cursor=cursor,
            sort=sort,
            order=order,
        )
    return Envelope.of(
        AdminConsistencyReportsResponse(
            items=_validate_items(
                payload,
                AdminConsistencyReportRecord,
                "kor_travel_map consistency report item 형식이 올바르지 않습니다.",
            ),
            page_size=page_size,
            next_cursor=next_cursor(_meta(payload)),
        )
    )


def _encode_integrity_cursor(
    *,
    app_cursor: str | None,
    upstream_cursor: str | None,
    app_done: bool,
    upstream_done: bool,
) -> str | None:
    if app_done and upstream_done:
        return None
    payload = {
        "app": app_cursor,
        "upstream": upstream_cursor,
        "app_done": app_done,
        "upstream_done": upstream_done,
    }
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()
    token = base64.urlsafe_b64encode(raw).decode().rstrip("=")
    return f"{_INTEGRITY_CURSOR_PREFIX}{token}"


def _decode_integrity_cursor(
    cursor: str | None,
    *,
    default_source: str,
) -> dict[str, Any]:
    if not cursor:
        return {}
    if not cursor.startswith(_INTEGRITY_CURSOR_PREFIX):
        return {default_source: cursor}
    token = cursor[len(_INTEGRITY_CURSOR_PREFIX) :]
    try:
        padded = token + "=" * (-len(token) % 4)
        decoded = base64.urlsafe_b64decode(padded.encode()).decode()
        payload = json.loads(decoded)
    except (binascii.Error, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "code": "INVALID_CURSOR",
                "message": "정합성 issue cursor 형식이 올바르지 않습니다.",
            },
        ) from exc
    if not isinstance(payload, dict):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "code": "INVALID_CURSOR",
                "message": "정합성 issue cursor 형식이 올바르지 않습니다.",
            },
        )
    return {
        "app": _cursor_string(payload.get("app")),
        "upstream": _cursor_string(payload.get("upstream")),
        "app_done": payload.get("app_done") is True,
        "upstream_done": payload.get("upstream_done") is True,
    }


def _cursor_string(value: Any) -> str | None:
    return value if isinstance(value, str) and value else None


def _meta(payload: dict[str, Any]) -> dict[str, Any]:
    meta = payload.get("meta")
    if not isinstance(meta, dict):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "FEATURE_SERVICE_BAD_GATEWAY",
                "message": "kor_travel_map consistency 응답 meta 형식이 올바르지 않습니다.",
            },
        )
    return meta


def _validate_issue(payload: dict[str, Any], message: str) -> AdminIntegrityIssueRecord:
    data = payload.get("data")
    if not isinstance(data, dict):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "FEATURE_SERVICE_BAD_GATEWAY",
                "message": "kor_travel_map consistency 응답 data 형식이 올바르지 않습니다.",
            },
        )
    issue = data.get("issue")
    if not isinstance(issue, dict):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={"code": "FEATURE_SERVICE_BAD_GATEWAY", "message": message},
        )
    try:
        return AdminIntegrityIssueRecord.model_validate(issue)
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={"code": "FEATURE_SERVICE_BAD_GATEWAY", "message": message},
        ) from exc


def _validate_items(
    payload: dict[str, Any],
    model: type[AdminIntegrityIssueRecord] | type[AdminConsistencyReportRecord],
    message: str,
) -> Any:
    data = payload.get("data")
    if not isinstance(data, dict):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "FEATURE_SERVICE_BAD_GATEWAY",
                "message": "kor_travel_map consistency 응답 data 형식이 올바르지 않습니다.",
            },
        )
    items = data.get("items")
    if not isinstance(items, list):
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={
                "code": "FEATURE_SERVICE_BAD_GATEWAY",
                "message": "kor_travel_map consistency 목록에 items가 없습니다.",
            },
        )
    try:
        return [model.model_validate(item) for item in items]
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={"code": "FEATURE_SERVICE_BAD_GATEWAY", "message": message},
        ) from exc
