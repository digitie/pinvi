"""관리 목록의 정렬 — 고를 수 있는 칸과 차례를 한곳에 둔다.

질의는 `sort=<칸>`과 `order=asc|desc`다. `sort`를 주지 않으면 목록마다 정한 기본 차례다. 어느 쪽이든 마지막
기준은 행의 ID라서 값이 같은 행의 차례가 흔들리지 않는다. 값이 없는 행은 방향과 상관없이 맨 뒤다.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from datetime import datetime
from typing import Any, Literal

from sqlalchemy import and_, case, func
from sqlalchemy.sql import ColumnElement

from app.middleware.rate_limit import configured_user_bucket_limits, rate_limit_policies
from app.models.attachment import CuratedPlanAttachment
from app.models.audit import AdminAuditLog, LocationAccessLog
from app.models.curated_plan import CuratedTripPlan
from app.models.dsr import DsrRequest
from app.models.email_queue import EmailQueue
from app.models.feature_suggestion import FeatureSuggestion
from app.models.mcp_token import McpToken
from app.models.moderation import ContentReport
from app.models.poi import TripDayPoi
from app.models.rate_limit import RateLimitBucket, RateLimitOverride
from app.models.security import SecurityIncident
from app.models.trip import Trip
from app.models.user import User

SortOrder = Literal["asc", "desc"]
OrderBy = list[ColumnElement[Any]]

AdminUserSort = Literal["email", "nickname", "status", "created_at"]
AdminTripSort = Literal["title", "status", "visibility", "updated_at"]
AdminPoiSort = Literal["feature_label", "trip_title", "day_index", "sort_order", "updated_at"]
AdminFileSort = Literal["original_filename", "created_at"]
AdminFeatureRequestSort = Literal["type", "name", "status", "created_at"]
AdminReconciliationSort = Literal["event_sequence", "status", "observed_at"]
AdminNoticePlanSort = Literal["title", "category", "is_published", "updated_at"]
AdminEmailSort = Literal["to_email", "template", "status", "attempts", "scheduled_at"]
AdminAuditSort = Literal["log_id", "action", "occurred_at"]
AdminLocationAuditSort = Literal["log_id", "purpose", "endpoint", "occurred_at"]
AdminMcpTokenSort = Literal["name", "status", "expires_at", "last_used_at", "created_at"]
AdminDsrSort = Literal["created_at", "requester", "request_type", "status", "due_at"]
AdminIncidentSort = Literal[
    "detected_at", "severity", "status", "affected_user_count", "external_report_due_at"
]
AdminReportSort = Literal["target_type", "reason_code", "status", "created_at"]
AdminRetentionRunSort = Literal["created_at", "mode", "status"]
AdminBucketSort = Literal["bucket", "limit_name", "count", "remaining", "expires_at"]
AdminSuspiciousSort = Literal["limit_name", "count"]
AdminOverrideSort = Literal["identity_label", "limit_name", "action", "status", "expires_at"]

# 아래 네 목록은 Map이 정렬한다. 이름은 Map API의 `sort`와 같다.
AdminDedupSort = Literal[
    "total_score", "distance_m", "status", "feature_a_name", "feature_b_name", "created_at"
]
AdminIntegritySort = Literal["detected_at", "severity", "status", "violation_type"]
AdminConsistencyReportSort = Literal["started_at", "finished_at", "severity_max", "case_count"]
AdminImportJobSort = Literal["created_at", "finished_at", "status", "progress", "current_stage"]


def _directed(column: ColumnElement[Any], order: SortOrder) -> ColumnElement[Any]:
    ordered = column.desc() if order == "desc" else column.asc()
    # 비지 않는 칸에 NULLS LAST를 붙이면 내림차순에서 색인을 타지 못한다.
    return ordered.nulls_last() if getattr(column, "nullable", True) else ordered


def order_by(
    columns: Mapping[str, Any],
    sort: str | None,
    order: SortOrder,
    *,
    tie: Any,
    default: Sequence[ColumnElement[Any]],
) -> OrderBy:
    """허용 목록의 칸으로 만든 ORDER BY. `tie`는 행마다 다른 ID다(여러 칸이면 tuple)."""
    ties = [_expression(item) for item in (tie if isinstance(tie, tuple) else (tie,))]
    if sort is None:
        return [*default, *(item.asc() for item in ties)]
    column = _expression(columns[sort])
    return [
        _directed(column, order),
        *(_directed(item, order) for item in ties if item is not column),
    ]


def _expression(column: Any) -> ColumnElement[Any]:
    expression: ColumnElement[Any] = getattr(column, "expression", column)
    return expression


def admin_user_order(sort: AdminUserSort | None, order: SortOrder) -> OrderBy:
    return order_by(
        {
            "email": User.email,
            "nickname": User.nickname,
            "status": User.status,
            "created_at": User.created_at,
        },
        sort,
        order,
        tie=User.user_id,
        default=[User.created_at.desc()],
    )


def admin_trip_order(sort: AdminTripSort | None, order: SortOrder) -> OrderBy:
    return order_by(
        {
            "title": Trip.title,
            "status": Trip.status,
            "visibility": Trip.visibility,
            "updated_at": Trip.updated_at,
        },
        sort,
        order,
        tie=Trip.trip_id,
        default=[Trip.updated_at.desc()],
    )


def admin_poi_order(sort: AdminPoiSort | None, order: SortOrder) -> OrderBy:
    # 화면의 이름(`extract_feature_label`, 없으면 feature_id)과 같은 값이다.
    label = func.coalesce(
        *(
            func.nullif(func.btrim(TripDayPoi.feature_snapshot[key].astext), "")
            for key in ("name", "title", "title_snapshot", "place_name")
        ),
        TripDayPoi.feature_id,
    )
    return order_by(
        {
            "feature_label": label,
            "trip_title": Trip.title,
            "day_index": TripDayPoi.day_index,
            "sort_order": TripDayPoi.sort_order,
            "updated_at": TripDayPoi.updated_at,
        },
        sort,
        order,
        tie=TripDayPoi.attachment_id,
        default=[TripDayPoi.updated_at.desc()],
    )


def admin_file_order(sort: AdminFileSort | None, order: SortOrder) -> OrderBy:
    return order_by(
        {
            "original_filename": CuratedPlanAttachment.original_filename,
            "created_at": CuratedPlanAttachment.created_at,
        },
        sort,
        order,
        tie=CuratedPlanAttachment.attachment_id,
        default=[CuratedPlanAttachment.created_at.desc()],
    )


def admin_feature_request_order(sort: AdminFeatureRequestSort | None, order: SortOrder) -> OrderBy:
    return order_by(
        {
            "type": FeatureSuggestion.suggestion_type,
            "name": FeatureSuggestion.name,
            "status": FeatureSuggestion.status,
            "created_at": FeatureSuggestion.created_at,
        },
        sort,
        order,
        tie=FeatureSuggestion.request_id,
        default=[FeatureSuggestion.created_at.asc()],
    )


def admin_reconciliation_order(
    candidates: Any, sort: AdminReconciliationSort | None, order: SortOrder
) -> OrderBy:
    return order_by(
        {
            "event_sequence": candidates.c.event_sequence,
            "status": candidates.c.evidence_status,
            "observed_at": candidates.c.observed_at,
        },
        sort,
        order,
        tie=candidates.c.event_id,
        default=[candidates.c.observed_at.desc()],
    )


def admin_notice_plan_order(sort: AdminNoticePlanSort | None, order: SortOrder) -> OrderBy:
    return order_by(
        {
            "title": CuratedTripPlan.title,
            "category": CuratedTripPlan.category,
            "is_published": CuratedTripPlan.is_published,
            "updated_at": CuratedTripPlan.updated_at,
        },
        sort,
        order,
        tie=CuratedTripPlan.curated_plan_id,
        default=[CuratedTripPlan.updated_at.desc()],
    )


def admin_email_order(sort: AdminEmailSort | None, order: SortOrder) -> OrderBy:
    return order_by(
        {
            "to_email": EmailQueue.to_email,
            "template": EmailQueue.template,
            "status": EmailQueue.status,
            "attempts": EmailQueue.attempts,
            "scheduled_at": EmailQueue.scheduled_at,
        },
        sort,
        order,
        tie=EmailQueue.email_id,
        default=[EmailQueue.scheduled_at.desc()],
    )


def admin_audit_order(sort: AdminAuditSort | None, order: SortOrder) -> OrderBy:
    return order_by(
        {
            "log_id": AdminAuditLog.log_id,
            "action": AdminAuditLog.action,
            "occurred_at": AdminAuditLog.occurred_at,
        },
        sort or "log_id",
        order if sort else "desc",
        tie=AdminAuditLog.log_id,
        default=[],
    )


def admin_location_audit_order(sort: AdminLocationAuditSort | None, order: SortOrder) -> OrderBy:
    return order_by(
        {
            "log_id": LocationAccessLog.log_id,
            "purpose": LocationAccessLog.purpose,
            "endpoint": LocationAccessLog.endpoint,
            "occurred_at": LocationAccessLog.occurred_at,
        },
        sort or "log_id",
        order if sort else "desc",
        tie=LocationAccessLog.log_id,
        default=[],
    )


def admin_mcp_token_order(
    sort: AdminMcpTokenSort | None, order: SortOrder, *, now: datetime
) -> OrderBy:
    status = case(
        (McpToken.revoked_at.is_not(None), "revoked"),
        (and_(McpToken.expires_at.is_not(None), McpToken.expires_at <= now), "expired"),
        else_="active",
    )
    return order_by(
        {
            "name": McpToken.name,
            "status": status,
            "expires_at": McpToken.expires_at,
            "last_used_at": McpToken.last_used_at,
            "created_at": McpToken.created_at,
        },
        sort,
        order,
        tie=McpToken.token_id,
        default=[McpToken.created_at.desc()],
    )


def admin_dsr_order(sort: AdminDsrSort | None, order: SortOrder) -> OrderBy:
    return order_by(
        {
            "created_at": DsrRequest.created_at,
            "requester": DsrRequest.requester_email_masked,
            "request_type": DsrRequest.request_type,
            "status": DsrRequest.status,
            "due_at": DsrRequest.due_at,
        },
        sort,
        order,
        tie=DsrRequest.request_id,
        default=[DsrRequest.due_at.asc(), DsrRequest.created_at.desc()],
    )


def admin_incident_order(sort: AdminIncidentSort | None, order: SortOrder) -> OrderBy:
    severity = case(
        {"low": 0, "medium": 1, "high": 2, "critical": 3}, value=SecurityIncident.severity
    )
    return order_by(
        {
            "detected_at": SecurityIncident.detected_at,
            "severity": severity,
            "status": SecurityIncident.status,
            "affected_user_count": SecurityIncident.affected_user_count,
            "external_report_due_at": SecurityIncident.external_report_due_at,
        },
        sort,
        order,
        tie=SecurityIncident.incident_id,
        default=[SecurityIncident.detected_at.desc()],
    )


def admin_report_order(sort: AdminReportSort | None, order: SortOrder) -> OrderBy:
    return order_by(
        {
            "target_type": ContentReport.target_type,
            "reason_code": ContentReport.reason_code,
            "status": ContentReport.status,
            "created_at": ContentReport.created_at,
        },
        sort,
        order,
        tie=ContentReport.report_id,
        default=[ContentReport.created_at.desc()],
    )


#: `app.retention_runs`는 원문 SQL로 읽는다. 여기 적은 이름만 문장에 들어간다.
_RETENTION_RUN_COLUMNS: dict[str, str] = {
    "created_at": "created_at",
    "mode": "mode",
    "status": "status",
}


def admin_retention_run_order_sql(sort: AdminRetentionRunSort | None, order: SortOrder) -> str:
    if sort is None:
        return "created_at DESC, run_id"
    direction = "DESC" if order == "desc" else "ASC"
    return f"{_RETENTION_RUN_COLUMNS[sort]} {direction}, run_id {direction}"


def admin_bucket_order(sort: AdminBucketSort | None, order: SortOrder) -> OrderBy:
    # `_bucket_record`의 상한과 같다: 이용자별 설정, 정책, 0의 차례.
    limits = [
        (and_(RateLimitBucket.limit_name == name, RateLimitBucket.bucket_hash == bucket), limit)
        for (name, bucket), limit in configured_user_bucket_limits().items()
    ] + [
        (RateLimitBucket.limit_name == policy.name, policy.limit_per_minute)
        for policy in rate_limit_policies()
    ]
    return order_by(
        {
            "bucket": RateLimitBucket.bucket_hash,
            "limit_name": RateLimitBucket.limit_name,
            "count": RateLimitBucket.count,
            "remaining": func.greatest(0, case(*limits, else_=0) - RateLimitBucket.count),
            "expires_at": RateLimitBucket.expires_at,
        },
        sort,
        order,
        tie=(RateLimitBucket.bucket_hash, RateLimitBucket.window_start),
        default=[RateLimitBucket.count.desc(), RateLimitBucket.updated_at.desc()],
    )


def admin_suspicious_order(sort: AdminSuspiciousSort | None, order: SortOrder) -> OrderBy:
    return admin_bucket_order(sort, order)


def admin_override_order(
    sort: AdminOverrideSort | None, order: SortOrder, *, now: datetime
) -> OrderBy:
    status = case(
        (RateLimitOverride.revoked_at.is_not(None), "revoked"),
        (RateLimitOverride.expires_at <= now, "expired"),
        else_=RateLimitOverride.action,
    )
    return order_by(
        {
            "identity_label": RateLimitOverride.identity_label,
            "limit_name": RateLimitOverride.limit_name,
            "action": RateLimitOverride.action,
            "status": status,
            "expires_at": RateLimitOverride.expires_at,
        },
        sort,
        order,
        tie=RateLimitOverride.override_id,
        default=[RateLimitOverride.created_at.desc()],
    )
