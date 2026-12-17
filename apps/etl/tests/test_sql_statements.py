"""ETL raw SQL statement import + dialect-compile guard.

Scope (issue #348): this guard only proves the SQL constants import and compile
for the PostgreSQL dialect (``text(...)`` is opaque to SQLAlchemy — grammar,
tables, columns, ``FILTER`` and casts are NOT validated here). The load-bearing
check that the statements run with correct count logic against the real
Alembic-migrated ``app`` schema lives in
``apps/api/tests/integration/test_etl_sql_smoke.py``.
"""

from __future__ import annotations

from sqlalchemy.dialects import postgresql

from pinvi.etl.sql.outbox import (
    EMAIL_OUTBOX_SUMMARY_SQL,
    EMAIL_OUTBOX_TEMPLATE_SQL,
    TELEGRAM_OUTBOX_CATEGORY_SQL,
    TELEGRAM_OUTBOX_SUMMARY_SQL,
)
from pinvi.etl.sql.retention import (
    LATEST_SCHEDULED_RETENTION_SQL,
    LOCATION_LOG_ARCHIVE_PURPOSE_SQL,
    LOCATION_LOG_ARCHIVE_SUMMARY_SQL,
    PII_RETENTION_SUMMARY_SQL,
    RETENTION_NOTICE_INSERT_SQL,
    SCHEDULED_RETENTION_AUTO_REVOCATIONS_SQL,
    SCHEDULED_RETENTION_STATE_SQL,
)


def test_etl_raw_sql_statements_import_and_compile_for_postgresql() -> None:
    """All statements import and compile for the PostgreSQL dialect (import guard)."""
    dialect = postgresql.dialect()
    statements = [
        EMAIL_OUTBOX_SUMMARY_SQL,
        EMAIL_OUTBOX_TEMPLATE_SQL,
        TELEGRAM_OUTBOX_SUMMARY_SQL,
        TELEGRAM_OUTBOX_CATEGORY_SQL,
        PII_RETENTION_SUMMARY_SQL,
        LOCATION_LOG_ARCHIVE_SUMMARY_SQL,
        LOCATION_LOG_ARCHIVE_PURPOSE_SQL,
        LATEST_SCHEDULED_RETENTION_SQL,
        SCHEDULED_RETENTION_STATE_SQL,
        SCHEDULED_RETENTION_AUTO_REVOCATIONS_SQL,
        RETENTION_NOTICE_INSERT_SQL,
    ]

    compiled = [str(statement.compile(dialect=dialect)) for statement in statements]

    # 시스템 Telegram 알림 적재는 common outbox 표(`ops_console.ops_outbox`, API migration 0116)다.
    assert all("app." in sql or "ops_console.ops_outbox" in sql for sql in compiled)
    notice = str(RETENTION_NOTICE_INSERT_SQL.compile(dialect=dialect))
    assert "INSERT INTO ops_console.ops_outbox" in notice
    assert "ON CONFLICT (channel, dedupe_key)" in notice
    assert any("app.users" in sql for sql in compiled)
    assert any("app.location_access_log" in sql for sql in compiled)


def test_email_template_sql_is_converged_with_api_copy() -> None:
    """ETL email-template SQL must select the same Resend status columns as the API copy.

    Locks the convergence done in issue #349: the extracted
    ``EMAIL_OUTBOX_TEMPLATE_SQL`` keeps the ``delivery_delayed`` / ``suppressed``
    columns present in ``admin_etl._EMAIL_OUTBOX_TEMPLATE_SQL``.
    """
    sql = str(EMAIL_OUTBOX_TEMPLATE_SQL.compile(dialect=postgresql.dialect()))
    for column in (
        "pending",
        "sent",
        "delivered",
        "delivery_delayed",
        "failed",
        "bounced",
        "complained",
        "suppressed",
    ):
        assert f"AS {column}" in sql


def test_pii_retention_sql_matches_pending_delete_and_deleted() -> None:
    """deleted_users filter stays widened to both lifecycle statuses (issue #349)."""
    sql = str(PII_RETENTION_SUMMARY_SQL.compile(dialect=postgresql.dialect()))
    assert "status IN ('pending_delete', 'deleted')" in sql
