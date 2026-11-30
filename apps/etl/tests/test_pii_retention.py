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
from pinvi.etl.retention_watch import (
    PENDING_APPROVAL_ALARM_DAYS,
    judge_scheduled_retention,
    pending_since,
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
    day: date, status: str, *, scope: str = "pii", mode: str = "execute", resolved: bool = False
) -> dict[str, Any]:
    return {
        "scope": scope,
        "schedule_date": day,
        "mode": mode,
        "status": status,
        "resolved": resolved,
    }


def _state(*, approved: bool = True, pending: int = 0) -> dict[str, Any]:
    return {"approved": approved, "pending_dry_run_days": pending}


_ON = {"execute_enabled": True, "auto_execute_enabled": True}
_TODAY = date(2026, 12, 5)


def test_scheduled_retention_is_not_judged_when_a_switch_is_off() -> None:
    """꺼진 배포에서는 실패·멈춤·승인 대기를 판정하지 않는다(오경보 방지, ADR-083 재리뷰)."""
    failed = [_row(_TODAY, "failed")]
    for execute, auto in ((False, True), (True, False)):
        watch = judge_scheduled_retention(
            failed,
            _state(pending=9),
            [_revocation("switch_off")],
            today_kst=_TODAY,
            execute_enabled=execute,
            auto_execute_enabled=auto,
        )
        assert watch.alarm is None
        assert watch.notices == ()
        assert watch.metadata["scheduled_retention_armed"] is False
    off_none = judge_scheduled_retention(
        [], None, today_kst=_TODAY, execute_enabled=False, auto_execute_enabled=False
    )
    assert off_none.alarm is None
    assert off_none.metadata["scheduled_retention"] == "none"


def test_each_scope_is_judged_separately() -> None:
    """PII 실패가 같은 날 위치 성공에 가려지지 않는다(재리뷰 B1)."""
    pii_failed = [_row(_TODAY, "completed", scope="location"), _row(_TODAY, "failed")]
    watch = judge_scheduled_retention(pii_failed, _state(), today_kst=_TODAY, **_ON)
    assert watch.alarm is not None and "범위 pii" in watch.alarm
    location_failed = [_row(_TODAY, "completed"), _row(_TODAY, "failed", scope="location")]
    watch = judge_scheduled_retention(location_failed, _state(), today_kst=_TODAY, **_ON)
    assert watch.alarm is not None and "범위 location" in watch.alarm
    both_ok = [_row(_TODAY, "completed"), _row(_TODAY, "completed", scope="location")]
    assert judge_scheduled_retention(both_ok, _state(), today_kst=_TODAY, **_ON).alarm is None
    # 같은 범위의 뒤 성공이 있으면 해소
    resolved = [_row(_TODAY, "failed", resolved=True), _row(_TODAY, "completed", scope="location")]
    assert judge_scheduled_retention(resolved, _state(), today_kst=_TODAY, **_ON).alarm is None


def test_old_failure_is_reported_as_a_stall() -> None:
    with_state = {"state": _state(), "today_kst": _TODAY, **_ON}
    old_failure = judge_scheduled_retention([_row(date(2026, 12, 3), "failed")], **with_state)
    assert old_failure.alarm is not None and "2026-12-03 뒤로 없다" in old_failure.alarm
    stalled = judge_scheduled_retention([_row(date(2026, 12, 2), "completed")], **with_state)
    assert stalled.alarm is not None and "2026-12-02" in stalled.alarm
    ok = judge_scheduled_retention([_row(date(2026, 12, 4), "completed")], **with_state)
    assert ok.alarm is None


def test_pending_approval_alarms_after_three_days_without_approval() -> None:
    """자동 무효화 뒤 아무도 재승인하지 않으면 파기가 조용히 멈춘다 — N일째 경보(재리뷰 M-a)."""
    dry = [_row(_TODAY, "dry_run", scope="all", mode="dry_run")]
    two = judge_scheduled_retention(dry, _state(approved=False, pending=2), today_kst=_TODAY, **_ON)
    assert two.alarm is None
    three = judge_scheduled_retention(
        dry, _state(approved=False, pending=PENDING_APPROVAL_ALARM_DAYS), today_kst=_TODAY, **_ON
    )
    assert three.alarm is not None and "승인 없이" in three.alarm
    assert pending_since(_TODAY) == date(2026, 12, 3)
    # 유효한 승인이 있으면(24시간 대기 포함) 승인 대기 경보는 없다
    armed = judge_scheduled_retention(dry, _state(pending=9), today_kst=_TODAY, **_ON)
    assert armed.alarm is None


def test_worker_stall_alarms_even_without_approval() -> None:
    """승인이 없어도 worker는 매일 dry-run 영수증을 남긴다 — 2일 넘게 없거나 하나도 없으면 경보(운영 재리뷰)."""
    stale = [_row(date(2026, 12, 3), "dry_run", scope="all", mode="dry_run")]
    watch = judge_scheduled_retention(stale, _state(approved=False), today_kst=_TODAY, **_ON)
    assert watch.alarm is not None and "2026-12-03 뒤로 없다" in watch.alarm
    yesterday = [_row(date(2026, 12, 4), "dry_run", scope="all", mode="dry_run")]
    ok = judge_scheduled_retention(yesterday, _state(approved=False), today_kst=_TODAY, **_ON)
    assert ok.alarm is None
    none = judge_scheduled_retention([], _state(approved=False), today_kst=_TODAY, **_ON)
    assert none.alarm is not None and "하나도 없다" in none.alarm


def _revocation(reason: str) -> dict[str, Any]:
    return {
        "run_id": "00000000-0000-0000-0000-000000000001",
        "schedule_date": _TODAY,
        "approval_revoked_at": datetime(2026, 12, 4, 19, 45, tzinfo=UTC),
        "approval_revoked_reason": reason,
    }


def test_auto_revocation_becomes_an_admin_notice_without_personal_data() -> None:
    watch = judge_scheduled_retention(
        [_row(_TODAY, "dry_run", scope="all", mode="dry_run")],
        _state(approved=False, pending=1),
        [_revocation("app_changed")],
        today_kst=_TODAY,
        **_ON,
    )
    assert watch.alarm is None
    (notice,) = watch.notices
    assert notice["audience"] == "admin"
    assert notice["retention_run_id"] == "00000000-0000-0000-0000-000000000001"
    assert "파기 로직 버전" in notice["text"]
    assert "@" not in str(notice)


def test_asset_metadata_raises_failure_without_retries() -> None:
    watch = judge_scheduled_retention([_row(_TODAY, "failed")], _state(), today_kst=_TODAY, **_ON)
    with pytest.raises(Failure) as raised:
        scheduled_retention_metadata(watch)
    assert raised.value.allow_retries is False
    ok = judge_scheduled_retention([_row(_TODAY, "completed")], _state(), today_kst=_TODAY, **_ON)
    assert scheduled_retention_metadata(ok)["scheduled_retention_notices"] == 0
