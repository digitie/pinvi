"""PII retention dry-run asset helper 테스트."""

from __future__ import annotations

from datetime import UTC, date, datetime
from typing import Any

import pytest
from dagster import Failure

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


def _row(
    day: date, status: str, *, approved: bool = True, resolved: bool = False
) -> dict[str, Any]:
    return {
        "schedule_date": day,
        "mode": "execute",
        "status": status,
        "approved": approved,
        "resolved": resolved,
    }


def test_scheduled_retention_metadata_only_judges_when_armed() -> None:
    """꺼진 배포·승인 전에는 실패·멈춤을 판정하지 않는다(오경보 방지, ADR-083 재리뷰)."""
    today = date(2026, 12, 5)
    failed = _row(date(2026, 12, 5), "failed")
    for execute, auto, approved in ((False, True, True), (True, False, True), (True, True, False)):
        meta = scheduled_retention_metadata(
            _row(date(2026, 12, 5), "failed", approved=approved),
            today_kst=today,
            execute_enabled=execute,
            auto_execute_enabled=auto,
        )
        assert meta["scheduled_retention_armed"] is False
    assert (
        scheduled_retention_metadata(
            None, today_kst=today, execute_enabled=True, auto_execute_enabled=True
        )["scheduled_retention"]
        == "none"
    )
    with pytest.raises(Failure) as raised:
        scheduled_retention_metadata(
            failed, today_kst=today, execute_enabled=True, auto_execute_enabled=True
        )
    assert raised.value.allow_retries is False


def test_scheduled_retention_failure_is_resolved_by_a_later_success_or_age() -> None:
    today = date(2026, 12, 5)
    armed = {"today_kst": today, "execute_enabled": True, "auto_execute_enabled": True}
    # 그 뒤 관리자 수동 실행이 성공했으면 해소
    assert scheduled_retention_metadata(_row(today, "failed", resolved=True), **armed)
    # 오래된 실패 영수증은 실패가 아니라 멈춤으로 본다
    with pytest.raises(Failure, match="2026-12-03"):
        scheduled_retention_metadata(_row(date(2026, 12, 3), "failed"), **armed)
    with pytest.raises(Failure, match="2026-12-02"):
        scheduled_retention_metadata(_row(date(2026, 12, 2), "completed"), **armed)
    assert scheduled_retention_metadata(_row(date(2026, 12, 4), "completed"), **armed)
