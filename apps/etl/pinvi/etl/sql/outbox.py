"""Outbox SQL statements for ETL smoke tests and Dagster assets."""

from __future__ import annotations

from sqlalchemy import text

EMAIL_OUTBOX_SUMMARY_SQL = text(
    """
    SELECT
      count(*)::int AS total,
      count(*) FILTER (WHERE status = 'pending')::int AS pending_total,
      count(*) FILTER (
        WHERE status = 'pending' AND scheduled_at <= :now
      )::int AS pending_due,
      count(*) FILTER (
        WHERE status = 'pending' AND scheduled_at > :now
      )::int AS pending_backoff,
      count(*) FILTER (
        WHERE status = 'pending' AND scheduled_at <= :stuck_before
      )::int AS stuck_pending,
      count(*) FILTER (WHERE status = 'failed')::int AS failed,
      count(*) FILTER (WHERE status = 'bounced')::int AS bounced,
      count(*) FILTER (WHERE status = 'complained')::int AS complained,
      count(*) FILTER (
        WHERE status = 'failed' OR (status = 'pending' AND attempts >= :max_attempts)
      )::int AS retry_exhausted,
      min(scheduled_at) FILTER (WHERE status = 'pending') AS oldest_pending_scheduled_at
    FROM app.email_queue
    """
)

# NOTE: kept column-for-column equivalent to the API copy
# `app.services.admin_etl._EMAIL_OUTBOX_TEMPLATE_SQL` (includes the
# `delivery_delayed` / `suppressed` Resend status columns). The two copies must
# stay in sync — see apps/etl/tests + apps/api/tests/integration/test_etl_sql_smoke.py.
EMAIL_OUTBOX_TEMPLATE_SQL = text(
    """
    SELECT
      template,
      count(*)::int AS total,
      count(*) FILTER (WHERE status = 'pending')::int AS pending,
      count(*) FILTER (WHERE status = 'sent')::int AS sent,
      count(*) FILTER (WHERE status = 'delivered')::int AS delivered,
      count(*) FILTER (WHERE status = 'delivery_delayed')::int AS delivery_delayed,
      count(*) FILTER (WHERE status = 'failed')::int AS failed,
      count(*) FILTER (WHERE status = 'bounced')::int AS bounced,
      count(*) FILTER (WHERE status = 'complained')::int AS complained,
      count(*) FILTER (WHERE status = 'suppressed')::int AS suppressed
    FROM app.email_queue
    WHERE created_at >= :template_window_start
    GROUP BY template
    ORDER BY total DESC, template ASC
    LIMIT :template_limit
    """
)

TELEGRAM_OUTBOX_SUMMARY_SQL = text(
    """
    SELECT
      count(*)::int AS total,
      count(*) FILTER (WHERE status = 'pending')::int AS pending_total,
      count(*) FILTER (
        WHERE status = 'pending' AND scheduled_at <= :now
      )::int AS pending_due,
      count(*) FILTER (
        WHERE status = 'pending' AND scheduled_at > :now
      )::int AS pending_backoff,
      count(*) FILTER (
        WHERE status = 'pending' AND scheduled_at <= :stuck_before
      )::int AS stuck_pending,
      count(*) FILTER (WHERE status = 'sent')::int AS sent,
      count(*) FILTER (WHERE status = 'skipped')::int AS skipped,
      count(*) FILTER (WHERE status = 'failed')::int AS failed,
      count(*) FILTER (
        WHERE status = 'failed' OR (status = 'pending' AND attempts >= :max_attempts)
      )::int AS retry_exhausted,
      min(scheduled_at) FILTER (WHERE status = 'pending') AS oldest_pending_scheduled_at
    FROM (
        SELECT category,
               CASE WHEN status = 'expired' THEN 'failed' ELSE status END AS status,
               attempts, scheduled_at, created_at
        FROM ops_console.ops_outbox
        WHERE channel = 'telegram'
        UNION ALL
        SELECT n.category, d.status, d.attempts, d.scheduled_at, n.created_at
        FROM app.telegram_notification_deliveries AS d
        JOIN app.telegram_notifications AS n ON n.id = d.notification_id
        UNION ALL
        SELECT n.category, 'failed', 0, n.created_at, n.created_at
        FROM app.telegram_notifications AS n
        WHERE n.error_code IS NOT NULL
    ) AS telegram_outbox
    """
)

TELEGRAM_OUTBOX_CATEGORY_SQL = text(
    """
    SELECT
      category,
      count(*)::int AS total,
      count(*) FILTER (WHERE status = 'pending')::int AS pending,
      count(*) FILTER (WHERE status = 'sent')::int AS sent,
      count(*) FILTER (WHERE status = 'skipped')::int AS skipped,
      count(*) FILTER (WHERE status = 'failed')::int AS failed,
      count(*) FILTER (
        WHERE status = 'failed' OR (status = 'pending' AND attempts >= :max_attempts)
      )::int AS retry_exhausted
    FROM (
        SELECT category,
               CASE WHEN status = 'expired' THEN 'failed' ELSE status END AS status,
               attempts, scheduled_at, created_at
        FROM ops_console.ops_outbox
        WHERE channel = 'telegram'
        UNION ALL
        SELECT n.category, d.status, d.attempts, d.scheduled_at, n.created_at
        FROM app.telegram_notification_deliveries AS d
        JOIN app.telegram_notifications AS n ON n.id = d.notification_id
        UNION ALL
        SELECT n.category, 'failed', 0, n.created_at, n.created_at
        FROM app.telegram_notifications AS n
        WHERE n.error_code IS NOT NULL
    ) AS telegram_outbox
    WHERE created_at >= :category_window_start
    GROUP BY category
    ORDER BY total DESC, category ASC
    LIMIT :category_limit
    """
)
