"""개인정보 보존·로그 가림 기본값(ADR-083, 소유자 결정 2026-11-30)."""

from __future__ import annotations

import logging
from pathlib import Path

from app.core.config import Settings
from app.core.pii_masking import MASKED_IP, AccessLogIpMaskingFilter, mask_email, mask_ip
from app.services.email_service import (
    TOKEN_LINK_REMOVED_MARKER,
    minimized_token_payload,
)


def test_retention_defaults_follow_owner_decision() -> None:
    fields = Settings.model_fields
    # 되돌릴 수 없는 삭제 — 배포 기본값으로 켜지 않는다(적대 리뷰). 운영자가 env로 켜고 dry-run을 승인한다.
    assert fields["pinvi_retention_execute_enabled"].default is False
    assert fields["pinvi_retention_auto_execute_enabled"].default is False
    assert fields["pinvi_retention_approval_min_wait_hours"].default == 24
    assert fields["pinvi_email_queue_retention_days"].default == 30
    assert fields["pinvi_consent_record_retention_months"].default == 36
    assert fields["pinvi_dsr_record_retention_months"].default == 36
    assert fields["pinvi_location_log_purge_months"].default == 6
    assert fields["pinvi_naver_oauth_enabled"].default is False
    assert fields["pinvi_kakao_oauth_enabled"].default is False


def test_mask_email_keeps_first_letter_and_domain() -> None:
    assert mask_email("alice@example.com") == "a***@example.com"
    assert mask_email("a@example.com") == "a***@example.com"
    assert mask_email("not-an-email") == "***"


def test_mask_ip_keeps_only_network() -> None:
    assert mask_ip("203.0.113.77") == "203.0.113.0"
    assert mask_ip("203.0.113.77:51234") == "203.0.113.0"
    assert mask_ip("[2001:db8:abcd:12::1]:443") == "2001:db8:abcd::"
    assert mask_ip("2001:db8:abcd:12::1") == "2001:db8:abcd::"
    assert mask_ip("::ffff:198.51.100.9") == "198.51.100.0"
    assert mask_ip("unknown") == MASKED_IP


def test_websocket_error_log_masks_client_address() -> None:
    record = logging.LogRecord(
        "uvicorn.error",
        logging.INFO,
        __file__,
        1,
        '%s - "WebSocket %s" [accepted]',
        ("[2001:db8:abcd:12::7]:5555", "/ws/trips/abc"),
        None,
    )
    assert AccessLogIpMaskingFilter().filter(record) is True
    assert record.getMessage() == '2001:db8:abcd:: - "WebSocket /ws/trips/abc" [accepted]'
    version = logging.LogRecord(
        "uvicorn.error", logging.INFO, __file__, 1, "HTTP/%s %s", ("1.1", "198.51.100.4:1"), None
    )
    AccessLogIpMaskingFilter().filter(version)
    assert version.getMessage() == "HTTP/1.1 198.51.100.0"


def test_access_log_is_fail_closed_for_unparseable_address() -> None:
    record = logging.LogRecord(
        "uvicorn.access",
        logging.INFO,
        __file__,
        1,
        '%s - "%s %s HTTP/%s" %d',
        ("weird-host:80", "GET", "/", "1.1", 200),
        None,
    )
    AccessLogIpMaskingFilter().filter(record)
    assert record.getMessage().startswith(MASKED_IP)


def test_access_log_filter_masks_client_address_only() -> None:
    record = logging.LogRecord(
        "uvicorn.access",
        logging.INFO,
        __file__,
        1,
        '%s - "%s %s HTTP/%s" %d',
        ("198.51.100.23:40000", "GET", "/health", "1.1", 200),
        None,
    )
    assert AccessLogIpMaskingFilter().filter(record) is True
    assert record.getMessage() == '198.51.100.0 - "GET /health HTTP/1.1" 200'


def test_token_payload_minimization_drops_only_token_links() -> None:
    assert minimized_token_payload(
        "verify_email", {"verify_url": "https://x/?token=a", "expires_in_hours": 24}
    ) == {"expires_in_hours": 24, TOKEN_LINK_REMOVED_MARKER: True}
    assert minimized_token_payload("trip_invite", {"invite_url": "https://x/t"}) is None
    assert minimized_token_payload("reset_password", {"expires_in_minutes": 60}) is None


_REPO = Path(__file__).resolve().parents[4]


def test_privacy_policy_periods_match_settings_on_both_copies() -> None:
    """정본(md)·웹 게시본(ts)이 같은 기간과 같은 공개 전 단서를 말하고, 그 값이 설정 기본값과 같다(ADR-083)."""
    fields = Settings.model_fields
    email_days = fields["pinvi_email_queue_retention_days"].default
    consent_years = fields["pinvi_consent_record_retention_months"].default // 12
    dsr_years = fields["pinvi_dsr_record_retention_months"].default // 12
    location_months = fields["pinvi_location_log_purge_months"].default
    wait_hours = fields["pinvi_retention_approval_min_wait_hours"].default
    phrases = [
        f"마지막 발송·전달 기록 후 {email_days}일",
        f"철회·변경으로 끝난 뒤 {consent_years}년",
        f"처리 완료(거절·철회 포함) 후 {dsr_years}년",
        f"기록 후 {location_months}개월이 지나면 파기",
        f"승인 후 {wait_hours}시간",
        "[공개 전 확정: 90일 시간 기준 자동 삭제]",
        "[공개 전 확정: 외부 보관 사본의 30일 정리 확인]",
        "보존 기간 문구가 없다",
        "크기 기준 순환",
    ]
    md = (_REPO / "docs/legal/privacy-policy.md").read_text(encoding="utf-8").replace("**", "")
    web = (_REPO / "apps/web/lib/legalDocs.ts").read_text(encoding="utf-8")
    for phrase in phrases:
        assert phrase in md, phrase
        assert phrase in web, phrase
