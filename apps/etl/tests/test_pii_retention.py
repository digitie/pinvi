"""PII retention dry-run asset helper 테스트."""

from __future__ import annotations

from datetime import UTC, date, datetime

import pytest

from pinvi.etl.assets.pinvi_pii_retention import (
    pii_retention_cutoffs,
    pii_retention_summary_from_row,
    scheduled_retention_metadata,
)


def test_pii_retention_summary_metadata_is_bounded_and_dry_run() -> None:
    now = datetime(2026, 6, 28, 0, 30, tzinfo=UTC)
    cutoffs = pii_retention_cutoffs(now=now)
    summary = pii_retention_summary_from_row(
        {
            "deleted_user_pii_candidates": 2,
            "deleted_user_oauth_identity_candidates": 1,
            "excluded_privileged_deleted_users": 1,
            "expired_signup_verifications": 3,
            "expired_password_reset_tokens": 1,
            "old_revoked_sessions": 2,
            "old_expired_sessions": 1,
            "expired_oauth_login_states": 1,
            "expired_mobile_oauth_exchanges": 1,
        },
        cutoffs=cutoffs,
    )

    assert cutoffs.user_pii_cutoff == datetime(2026, 5, 29, 0, 30, tzinfo=UTC)
    assert cutoffs.session_cutoff == datetime(2026, 5, 29, 0, 30, tzinfo=UTC)
    assert summary.total_candidates == 12
    assert summary.result()["dry_run"] is True
    assert summary.result()["total_candidates"] == 12

    metadata = summary.metadata()
    assert metadata["excluded_privileged_deleted_users"] == 1
    assert metadata["user_pii_grace_days"] == 30
    assert "email" not in str(metadata)
    assert "token_hash" not in str(metadata)
    assert "user_id" not in str(metadata)


def test_scheduled_retention_metadata_reports_and_fails_on_failed_run() -> None:
    """ADR-083 — 마지막 예약 자동 파기가 실패면 dry-run asset을 실패시켜 run failure 알림을 태운다."""
    assert scheduled_retention_metadata(None) == {"scheduled_retention": "none"}
    ok = scheduled_retention_metadata(
        {"schedule_date": date(2026, 12, 1), "mode": "execute", "status": "completed"}
    )
    assert ok == {
        "scheduled_retention_date": "2026-12-01",
        "scheduled_retention_mode": "execute",
        "scheduled_retention_status": "completed",
    }
    with pytest.raises(RuntimeError, match="2026-12-02"):
        scheduled_retention_metadata(
            {"schedule_date": date(2026, 12, 2), "mode": "execute", "status": "failed"}
        )


def test_scheduled_retention_metadata_flags_stale_or_missing_receipts_when_enabled() -> None:
    """예약 파기를 켠 배포에서 영수증이 없거나 2일 넘게 멈추면 알림을 태운다(ADR-083)."""
    today = date(2026, 12, 5)
    with pytest.raises(RuntimeError, match="하나도 없다"):
        scheduled_retention_metadata(None, today_kst=today, auto_execute_enabled=True)
    row = {"schedule_date": date(2026, 12, 3), "mode": "dry_run", "status": "dry_run"}
    with pytest.raises(RuntimeError, match="2026-12-03"):
        scheduled_retention_metadata(row, today_kst=today, auto_execute_enabled=True)
    # 끈 배포에서는 멈춤을 문제 삼지 않는다
    assert scheduled_retention_metadata(row, today_kst=today)["scheduled_retention_date"] == (
        "2026-12-03"
    )
    fresh = {"schedule_date": date(2026, 12, 4), "mode": "execute", "status": "completed"}
    assert scheduled_retention_metadata(fresh, today_kst=today, auto_execute_enabled=True)
