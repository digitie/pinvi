"""관리 목록 정렬의 허용 목록 — 질의로 고를 수 있는 이름마다 ORDER BY가 만들어지고 끝은 ID다."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any, get_args

import pytest
from sqlalchemy import column, table
from sqlalchemy.dialects import postgresql

from app.services import admin_sorts as sorts

NOW = datetime(2026, 1, 1, tzinfo=UTC)
CANDIDATES = table(
    "candidates",
    column("event_id"),
    column("event_sequence"),
    column("evidence_status"),
    column("observed_at"),
).alias("c")

LISTS: list[tuple[Any, Callable[[Any, Any], sorts.OrderBy], str]] = [
    (sorts.AdminUserSort, sorts.admin_user_order, "user_id"),
    (sorts.AdminTripSort, sorts.admin_trip_order, "trip_id"),
    (sorts.AdminPoiSort, sorts.admin_poi_order, "attachment_id"),
    (sorts.AdminFileSort, sorts.admin_file_order, "attachment_id"),
    (sorts.AdminFeatureRequestSort, sorts.admin_feature_request_order, "request_id"),
    (
        sorts.AdminReconciliationSort,
        lambda sort, order: sorts.admin_reconciliation_order(CANDIDATES, sort, order),
        "event_id",
    ),
    (sorts.AdminNoticePlanSort, sorts.admin_notice_plan_order, "curated_plan_id"),
    (sorts.AdminEmailSort, sorts.admin_email_order, "email_id"),
    (sorts.AdminAuditSort, sorts.admin_audit_order, "log_id"),
    (sorts.AdminLocationAuditSort, sorts.admin_location_audit_order, "log_id"),
    (
        sorts.AdminMcpTokenSort,
        lambda sort, order: sorts.admin_mcp_token_order(sort, order, now=NOW),
        "token_id",
    ),
    (sorts.AdminDsrSort, sorts.admin_dsr_order, "request_id"),
    (sorts.AdminIncidentSort, sorts.admin_incident_order, "incident_id"),
    (sorts.AdminReportSort, sorts.admin_report_order, "report_id"),
    (sorts.AdminBucketSort, sorts.admin_bucket_order, "window_start"),
    (sorts.AdminSuspiciousSort, sorts.admin_suspicious_order, "window_start"),
    (
        sorts.AdminOverrideSort,
        lambda sort, order: sorts.admin_override_order(sort, order, now=NOW),
        "override_id",
    ),
]


def _sql(clause: Any) -> str:
    return str(clause.compile(dialect=postgresql.dialect()))


@pytest.mark.parametrize(("names", "build", "tie"), LISTS)
def test_every_allowed_name_ends_with_the_row_id(names: Any, build: Any, tie: str) -> None:
    assert f".{tie} " in _sql(build(None, "asc")[-1])
    for name in get_args(names):
        for order in get_args(sorts.SortOrder):
            clauses = [_sql(clause) for clause in build(name, order)]
            assert f".{tie} " in clauses[-1], (name, order)
            # 방향은 모든 기준에 똑같이 걸린다 — 내림차순이 오름차순을 그대로 뒤집은 차례다.
            assert all(order.upper() in clause for clause in clauses), (name, order)


@pytest.mark.parametrize(("names", "build", "tie"), LISTS)
def test_unknown_names_are_never_put_in_the_statement(names: Any, build: Any, tie: str) -> None:
    with pytest.raises(KeyError):
        build("password_hash; --", "asc")


def test_retention_run_order_uses_only_fixed_names() -> None:
    assert sorts.admin_retention_run_order_sql(None, "asc") == "created_at DESC, run_id"
    for name in get_args(sorts.AdminRetentionRunSort):
        assert sorts.admin_retention_run_order_sql(name, "desc") == f"{name} DESC, run_id DESC"
    with pytest.raises(KeyError):
        sorts.admin_retention_run_order_sql("mode; --", "asc")  # type: ignore[arg-type]


def test_nulls_last_only_where_a_value_can_be_missing() -> None:
    assert "NULLS LAST" not in _sql(sorts.admin_user_order("created_at", "desc")[0])
    assert "NULLS LAST" in _sql(sorts.admin_user_order("nickname", "desc")[0])
