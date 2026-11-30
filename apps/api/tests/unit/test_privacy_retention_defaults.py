"""개인정보 보존·로그 가림 기본값(ADR-083, 소유자 결정 2026-11-30)."""

from __future__ import annotations

import hashlib
import logging
import re
from pathlib import Path

import pytest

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


def _period(months: int) -> str:
    """개월을 처리방침 표기로 — 12의 배수만 년으로 쓴다(버림 없음)."""
    return f"{months // 12}년" if months % 12 == 0 else f"{months}개월"


#: 처리방침 항목 → (정본 표 행 머리, 웹 문단 안 항목 머리). 행·항목 단위로 비교한다.
_ITEMS = {
    "mail": ("| 메일 발송 기록", "메일 발송 기록:"),
    "consent": ("| 동의·철회 기록, 권리 요청 기록", "동의·철회 기록"),
    "location": ("| 위치정보 이용·제공사실 확인자료", "위치정보 이용·제공사실 확인자료:"),
    "log": ("| 서버 접속 기록", "서버 접속 기록:"),
    "backup": ("| 데이터베이스 백업", "데이터베이스 백업:"),
    "trip": ("| 탈퇴 회원이 만든 여행", "탈퇴 회원의 여행:"),
    "procedure": ("1. **절차**:", "보유 기간이 지난 개인정보는"),
}
_WEB_LABELS = [web for _, web in _ITEMS.values()] + ["관리자 접근·처리 기록:"]


def _md_item(md: str, head: str) -> str:
    for index, line in enumerate(md.splitlines()):
        if line.startswith(head):
            if head.startswith("|"):
                return line
            # 번호 목록 항목은 다음 번호 줄 전까지
            rest = md.splitlines()[index:]
            block = [rest[0]]
            for nxt in rest[1:]:
                if nxt[:2].rstrip(".").isdigit() or not nxt.startswith("   "):
                    break
                block.append(nxt)
            return " ".join(block)
    raise AssertionError(f"정본에 {head!r} 없음")


def _web_item(web: str, label: str) -> str:
    start = web.index(label)
    end = len(web)
    for other in _WEB_LABELS:
        if other == label:
            continue
        found = web.find(other, start + len(label))
        if found != -1:
            end = min(end, found)
    quote = web.find("',", start)
    if quote != -1:
        end = min(end, quote)
    return web[start:end]


def _normalize(text: str) -> str:
    """정본의 굵게 표시(`**[단서]**`)만 걷는다 — 본문의 `*`(가린 메일 `a***@`)는 그대로 둔다."""
    return re.sub(r"\*\*(\[[^\]]*\])\*\*", r"\1", text)


def test_privacy_policy_periods_match_settings_on_both_copies() -> None:
    """정본(md)·웹 게시본(ts)이 항목마다 같은 기간·단서를 말하고, 그 값이 설정 기본값과 같다(ADR-083)."""
    fields = Settings.model_fields
    email_days = fields["pinvi_email_queue_retention_days"].default
    consent = _period(fields["pinvi_consent_record_retention_months"].default)
    dsr = _period(fields["pinvi_dsr_record_retention_months"].default)
    location_months = fields["pinvi_location_log_purge_months"].default
    wait_hours = fields["pinvi_retention_approval_min_wait_hours"].default
    expected = {
        "mail": [f"마지막 발송·전달 기록 후 {email_days}일"],
        "consent": [f"철회·변경으로 끝난 뒤 {consent}", f"처리 완료(거절·철회 포함) 후 {dsr}"],
        "location": [f"기록 후 {location_months}개월이 지나면 파기", "보존 기간 문구가 없다"],
        "log": ["a***@example.com", "크기 기준 순환", "[공개 전 확정: 90일 시간 기준 자동 삭제]"],
        "backup": ["최근 7개", "[공개 전 확정: 외부 보관 사본의 30일 정리]"],
        "trip": [
            "활성 계정에서 먼저",
            "메일을 받을 수 있는 경우에만",
            "[변호사 검토 필요:",
            "운영자가 가진 정보로는",
        ],
        "procedure": [f"승인 후 {wait_hours}시간"],
    }
    md = _normalize((_REPO / "docs/legal/privacy-policy.md").read_text(encoding="utf-8"))
    web = (_REPO / "apps/web/lib/legalDocs.ts").read_text(encoding="utf-8")
    for item, phrases in expected.items():
        md_head, web_head = _ITEMS[item]
        md_text = _md_item(md, md_head)
        web_text = _web_item(web, web_head)
        for phrase in phrases:
            assert phrase in md_text, (item, "md", phrase)
            assert phrase in web_text, (item, "web", phrase)


def test_period_labels_do_not_truncate() -> None:
    assert _period(36) == "3년"
    assert _period(30) == "30개월"


def test_access_log_masks_emails_in_path_and_query() -> None:
    record = logging.LogRecord(
        "uvicorn.access",
        logging.INFO,
        __file__,
        1,
        '%s - "%s %s HTTP/%s" %d',
        ("203.0.113.9:1", "GET", "/admin/users?q=alice@example.com&x=bob%40mail.co.kr", "1.1", 200),
        None,
    )
    AccessLogIpMaskingFilter().filter(record)
    assert record.getMessage() == (
        '203.0.113.0 - "GET /admin/users?q=a***@example.com&x=b***%40mail.co.kr HTTP/1.1" 200'
    )


# 파기 SQL이 바뀌면 이 해시가 깨진다. 파기 동작(지우는 대상·조건·순서)이 바뀌었으면 `RETENTION_LOGIC_VERSION`을 올리고
# (승인이 다시 필요해진다) 해시를 갱신한다. 주석·서식만 바뀌었으면 해시만 갱신한다. 둘은 한 쌍으로 고정한다.
_RETENTION_LOGIC_PIN = (
    "2026-11-30.1",
    "9825270a898bb07f464f8f65859ad50d474a86fa429774b213b4a619e213685d",
)


def test_retention_logic_version_tracks_destructive_sql() -> None:
    from app.services import admin_retention, record_retention, retention_guard

    statements = [
        admin_retention._EXECUTE_PII_SQL,
        admin_retention._ARCHIVE_LOCATION_SQL,
        admin_retention._DELETE_ARCHIVED_LOCATION_SQL,
        record_retention._TRANSFER_SQL,
        record_retention._WITHDRAWN_CONTENT_SQL,
        record_retention._RECORDS_SQL,
        record_retention._LOCATION_ARCHIVE_PURGE_SQL,
    ]
    digest = hashlib.sha256(
        "\n--\n".join(str(statement) for statement in statements).encode()
    ).hexdigest()
    assert (retention_guard.RETENTION_LOGIC_VERSION, digest) == _RETENTION_LOGIC_PIN, (
        "파기 SQL이 바뀌었다 — 동작이 바뀌었으면 RETENTION_LOGIC_VERSION을 올리고, 아니면 해시만 갱신하라"
    )
    assert retention_guard.app_fingerprint() == {
        "logic_version": retention_guard.RETENTION_LOGIC_VERSION,
        "categories": list(retention_guard.RETENTION_CATEGORIES),
    }


def test_unrelated_deploy_keeps_the_approval_fingerprint(monkeypatch: pytest.MonkeyPatch) -> None:
    """파기와 무관한 배포(이미지 revision만 바뀜)에서는 승인이 풀리지 않는다(운영 재리뷰)."""
    from app.services.retention_guard import app_fingerprint

    monkeypatch.setenv("PINVI_SOURCE_REVISION", "a" * 40)
    before = app_fingerprint()
    monkeypatch.setenv("PINVI_SOURCE_REVISION", "b" * 40)
    assert app_fingerprint() == before
