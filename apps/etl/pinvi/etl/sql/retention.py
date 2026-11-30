"""Retention SQL statements for ETL smoke tests and Dagster assets."""

from __future__ import annotations

from sqlalchemy import text

# deleted_users intentionally matches both 'pending_delete' and 'deleted' (kept
# equivalent to the API copy `admin_etl._PII_RETENTION_SUMMARY_SQL`). A soft-deleted
# account sits in 'pending_delete' during its grace window and still becomes a PII
# anonymization candidate once `deleted_at <= user_pii_cutoff`; this is locked by a
# `status='pending_delete'` fixture row in tests/test_pii_retention.py.
#
# Audit-PII retention is a *separate, API-only* window (90 days,
# `admin_etl.AUDIT_RETENTION_DAYS`): the admin_audit_log is append-only cold storage,
# so over-retention rows are flagged (skip-not-delete) rather than removed — nothing
# is deleted, so there is no KISA/PIPC audit-retention conflict.
PII_RETENTION_SUMMARY_SQL = text(
    """
    WITH deleted_users AS (
      SELECT user_id, roles
      FROM app.users
      WHERE status IN ('pending_delete', 'deleted')
        AND deleted_at IS NOT NULL
        AND deleted_at <= :user_pii_cutoff
    ),
    eligible_deleted_users AS (
      SELECT user_id
      FROM deleted_users
      WHERE NOT (roles && ARRAY['admin', 'operator', 'cpo']::varchar[])
    )
    SELECT
      (SELECT count(*) FROM eligible_deleted_users)::int
        AS deleted_user_pii_candidates,
      (
        SELECT count(*)
        FROM app.user_oauth_identities identities
        JOIN eligible_deleted_users deleted USING (user_id)
      )::int AS deleted_user_oauth_identity_candidates,
      (
        SELECT count(*)
        FROM deleted_users
        WHERE roles && ARRAY['admin', 'operator', 'cpo']::varchar[]
      )::int AS excluded_privileged_deleted_users,
      (
        SELECT count(*)
        FROM app.user_email_verifications
        WHERE purpose = 'signup'
          AND expires_at <= :now
      )::int AS expired_signup_verifications,
      (
        SELECT count(*)
        FROM app.user_email_verifications
        WHERE purpose = 'password_reset'
          AND expires_at <= :now
      )::int AS expired_password_reset_tokens,
      (
        SELECT count(*)
        FROM app.user_sessions
        WHERE revoked_at IS NOT NULL
          AND revoked_at <= :session_cutoff
      )::int AS old_revoked_sessions,
      (
        SELECT count(*)
        FROM app.user_sessions
        WHERE revoked_at IS NULL
          AND expires_at <= :session_cutoff
      )::int AS old_expired_sessions,
      (
        SELECT count(*)
        FROM app.oauth_login_states
        WHERE expires_at <= :now
      )::int AS expired_oauth_login_states,
      (
        SELECT count(*)
        FROM app.oauth_mobile_exchanges
        WHERE expires_at <= :now
      )::int AS expired_mobile_oauth_exchanges
    """
)

LOCATION_LOG_ARCHIVE_SUMMARY_SQL = text(
    """
    WITH candidates AS (
      SELECT log_id, occurred_at, content_hash
      FROM app.location_access_log
      WHERE occurred_at <= :archive_cutoff
    ),
    active_head AS (
      SELECT log_id, prev_hash
      FROM app.location_access_log
      WHERE occurred_at > :archive_cutoff
      ORDER BY log_id ASC
      LIMIT 1
    ),
    -- active head의 **체인상 직전 행**(ADR-083). occurred_at 순서와 log_id 순서가 어긋난 행(늦게 배수된 기록)이
    -- 있어도 실제 고리를 본다 — 직전 행이 남은 active 행이거나 이미 파기돼 앵커만 남았어도 맞게 비교한다.
    archive_tail AS (
      SELECT log_id, content_hash
      FROM (
        SELECT log_id, content_hash FROM app.location_access_log
        UNION ALL
        SELECT log_id, content_hash FROM app.location_access_log_archive
        UNION ALL
        SELECT log_id, content_hash FROM app.location_access_log_purge_anchor
      ) chain
      WHERE log_id < COALESCE((SELECT log_id FROM active_head), 9223372036854775807)
        AND (
          EXISTS (SELECT 1 FROM active_head)
          OR log_id IN (SELECT log_id FROM candidates)
        )
      ORDER BY log_id DESC
      LIMIT 1
    ),
    pending_outbox AS (
      SELECT occurred_at
      FROM app.location_audit_outbox
      WHERE processed_at IS NULL
    )
    SELECT
      (SELECT count(*) FROM candidates)::int AS total_candidates,
      (SELECT min(occurred_at) FROM candidates) AS oldest_candidate_at,
      (SELECT max(occurred_at) FROM candidates) AS newest_candidate_at,
      (SELECT log_id FROM archive_tail) AS archive_tail_log_id,
      (SELECT content_hash FROM archive_tail) AS archive_tail_content_hash,
      (SELECT log_id FROM active_head) AS active_head_log_id,
      (SELECT prev_hash FROM active_head) AS active_head_prev_hash,
      (
        SELECT count(*)
        FROM app.location_access_log
        WHERE occurred_at > :archive_cutoff
      )::int AS active_rows_after_cutoff,
      (SELECT count(*) FROM pending_outbox)::int AS pending_outbox_total,
      (
        SELECT count(*)
        FROM pending_outbox
        WHERE occurred_at <= :archive_cutoff
      )::int AS pending_outbox_before_cutoff,
      (SELECT min(occurred_at) FROM pending_outbox) AS oldest_pending_outbox_at
    """
)

LOCATION_LOG_ARCHIVE_PURPOSE_SQL = text(
    """
    SELECT purpose, count(*)::int AS total
    FROM app.location_access_log
    WHERE occurred_at <= :archive_cutoff
    GROUP BY purpose
    ORDER BY total DESC, purpose ASC
    LIMIT :purpose_limit
    """
)

# ADR-083 — 예약 자동 파기는 API 프로세스 안 worker가 실행한다. Dagster는 그 영수증을 읽기만 하고, 마지막 예약
# 실행이 실패(`failed`)면 dry-run asset을 실패시켜 run failure sensor 알림을 태운다.
LATEST_SCHEDULED_RETENTION_SQL = text(
    """
    WITH latest AS (
      SELECT schedule_date, mode, status, created_at
      FROM app.retention_runs
      WHERE trigger = 'schedule'
      ORDER BY schedule_date DESC, created_at DESC
      LIMIT 1
    )
    SELECT latest.schedule_date, latest.mode, latest.status,
           EXISTS (
             SELECT 1 FROM app.retention_runs
             WHERE trigger = 'schedule' AND status = 'approved'
               AND approval_revoked_at IS NULL
           ) AS approved,
           -- 실패한 영수증 뒤에 성공한 실행(관리자 수동 포함)이 있으면 해소된 것으로 본다.
           EXISTS (
             SELECT 1 FROM app.retention_runs later
             WHERE later.mode = 'execute' AND later.status = 'completed'
               AND later.created_at > latest.created_at
           ) AS resolved
    FROM latest
    """
)
