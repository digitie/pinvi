"""개인정보 보존·로그 가림 기본값(ADR-083, 소유자 결정 2026-11-30)."""

from __future__ import annotations

import logging
import re
from datetime import UTC, date, datetime
from pathlib import Path
from types import SimpleNamespace
from zoneinfo import ZoneInfo

import pytest
from kortravelcommon.pii_masking import MASKED_IP, AccessLogIpMaskingFilter, mask_email, mask_ip

from app.core.config import Settings
from app.services.email_service import (
    TOKEN_LINK_REMOVED_MARKER,
    minimized_token_payload,
)
from app.services.record_retention import record_retention_params


def test_retention_defaults_follow_owner_decision() -> None:
    fields = Settings.model_fields
    # 되돌릴 수 없는 삭제 — 배포 기본값으로 켜지 않는다(적대 리뷰). 운영자가 env로 켜고 dry-run을 승인한다.
    assert fields["pinvi_retention_execute_enabled"].default is False
    assert fields["pinvi_retention_auto_execute_enabled"].default is False
    assert fields["pinvi_retention_approval_min_wait_hours"].default == 24
    assert fields["pinvi_email_queue_retention_days"].default == 30
    assert fields["pinvi_consent_record_retention_months"].default == 36
    assert fields["pinvi_dsr_record_retention_months"].default == 36
    assert fields["pinvi_admin_auth_event_retention_months"].default == 12
    # 처리방침이 관리자 접근 기록을 "1년 이상" 둔다고 했다. 설정 실수로 더 짧아지지 않는다.
    assert any(
        getattr(rule, "ge", None) == 12
        for rule in fields["pinvi_admin_auth_event_retention_months"].metadata
    )
    assert fields["pinvi_location_log_purge_months"].default == 6
    assert fields["pinvi_naver_oauth_enabled"].default is False
    assert fields["pinvi_kakao_oauth_enabled"].default is False


@pytest.mark.parametrize(
    "now",
    [
        datetime(2028, 2, 28, 20, 0, tzinfo=UTC),  # 한국 2월 29일 05시
        datetime(2028, 2, 29, 10, 0, tzinfo=UTC),  # 한국 2월 29일 19시
        datetime(2028, 2, 29, 20, 0, tzinfo=UTC),  # 한국 3월 1일
        datetime(2029, 2, 28, 20, 0, tzinfo=UTC),  # 윤년 다음 해 3월 1일
        datetime(2027, 6, 1, 0, 0, tzinfo=UTC),
    ],
)
def test_admin_auth_event_is_kept_a_full_korean_calendar_year(now: datetime) -> None:
    kst = ZoneInfo("Asia/Seoul")
    params = record_retention_params(now=now, user_pii_cutoff=now)
    newest = params["admin_auth_event_cutoff"].astimezone(kst).date()
    today = now.astimezone(kst).date()
    try:
        anniversary = newest.replace(year=newest.year + 1)
    except ValueError:  # 2월 29일의 1년은 다음 해 2월 28일에 찬다
        anniversary = date(newest.year + 1, 2, 28)
    assert anniversary < today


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
        "backup": ["하루 1회", "최근 7개"],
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


# 승인 지문의 파기 코드 범위(운영 재리뷰). 리뷰가 짚은 동작 하나하나를 바꾸면 해시가 바뀌어야 하고, 주석·docstring·
# 서식만 바꾸면 그대로여야 한다. (모듈, 그 모듈 소스에서 한 번만 나오는 원문, 바꿀 원문)
_BEHAVIOR_CHANGES = (
    # 휴지통 영구 삭제·RustFS 객체·신고 증거
    ("app.services.attachment_retention", "batch_size: int = 20", "batch_size: int = 21"),
    (
        "app.services.attachment_retention",
        '_UNRESOLVED_REPORT_STATUSES = ("received", "reviewing", "hidden", "appealed")',
        '_UNRESOLVED_REPORT_STATUSES = ("received", "reviewing", "hidden")',
    ),
    # 실행 단계 순서·잠금
    ("app.services.admin_retention", "'lock_timeout', '5s'", "'lock_timeout', '6s'"),
    (
        "app.services.admin_retention",
        'if scope in ("all", "location"):',
        'if scope in ("location",):',
    ),
    # 탈퇴 회원 콘텐츠(이전 알림 조건)
    (
        "app.services.record_retention",
        'if row["heir_status"] == "active" and row["heir_email_status"] == "active":',
        'if row["heir_status"] == "active":',
    ),
    # 프로필 사진 객체 삭제
    (
        "app.services.admin_retention",
        "async def finalize_avatar_purge(",
        "async def finalize_avatar_purge2(",
    ),
    # 처리 끝난 위치 대기열 사본 — 대상 조건, 묶음 크기, 후속 단계
    (
        "app.services.record_retention",
        "        AND processed_at IS NOT NULL\n",
        "",
    ),
    (
        "app.services.record_retention",
        "LOCATION_OUTBOX_PURGE_BATCH_SIZE = 5_000",
        "LOCATION_OUTBOX_PURGE_BATCH_SIZE = 50_000",
    ),
    (
        "app.services.admin_retention",
        'if run.scope == "pii" or run.started_at is None:',
        "if run.started_at is None:",
    ),
    # 파기 기준 시각 — 유예일 0, 기준 시각 계산, 후보 수집, 예약 범위 순서(운영 재리뷰 R1)
    (
        "app.services.admin_etl",
        "PII_RETENTION_USER_GRACE_DAYS = 30",
        "PII_RETENTION_USER_GRACE_DAYS = 0",
    ),
    (
        "app.services.admin_etl",
        "user_pii_cutoff = current - timedelta(days=PII_RETENTION_USER_GRACE_DAYS)",
        "user_pii_cutoff = current",
    ),
    (
        "app.services.admin_etl",
        "archive_cutoff = _subtract_months(current, LOCATION_LOG_ARCHIVE_RETENTION_MONTHS)",
        "archive_cutoff = _subtract_months(current, 0)",
    ),
    (
        "app.services.admin_etl",
        "archive_cutoff = _subtract_months(current, LOCATION_LOG_ARCHIVE_RETENTION_MONTHS)",
        "archive_cutoff = current",
    ),
    # 같은 모듈 안 도우미 상수(전이 폐포) — 첨부 정리 묶음 상한
    (
        "app.services.retention_scheduler",
        "ATTACHMENT_RETENTION_MAX_BATCHES = 50",
        "ATTACHMENT_RETENTION_MAX_BATCHES = 5000",
    ),
    # import 출처·별칭 재지정(삭제 안전 재리뷰) — 모듈 전체 항목과 이름 항목 모두
    (
        "app.services.record_retention",
        "from app.services.admin_etl import _subtract_months",
        "from app.services.other import _subtract_months",
    ),
    (
        "app.services.attachment_retention",
        "from app.models.storage_lifecycle import AttachmentGcObject as G\n"
        "from app.models.storage_lifecycle import AttachmentUploadIntent as I",
        "from app.models.storage_lifecycle import AttachmentUploadIntent as G\n"
        "from app.models.storage_lifecycle import AttachmentGcObject as I",
    ),
    (
        "app.services.admin_retention",
        "from app.services import rustfs_admin\n",
        "from app.services import rustfs_other as rustfs_admin\n",
    ),
    # RustFS 객체 삭제
    (
        "app.services.rustfs_admin",
        "_client().delete_object(Bucket=settings.pinvi_rustfs_bucket, Key=key)",
        "_client().delete_object(Bucket=settings.pinvi_rustfs_bucket, Key=key + '/')",
    ),
    (
        "app.services.admin_retention",
        "user_pii_cutoff = (pii or await build_pii_retention_summary(db, now=now)).user_pii_cutoff",
        "user_pii_cutoff = now",
    ),
    (
        "app.services.retention_scheduler",
        'scopes: tuple[Literal["pii", "location"], ...] = ("pii", "location")',
        'scopes: tuple[Literal["pii", "location"], ...] = ("location", "pii")',
    ),
    # 기한 계산·토큰 링크 키
    (
        "app.services.admin_etl",
        "month_index = value.month - months - 1",
        "month_index = value.month - months",
    ),
    (
        "app.services.email_service",
        '"reset_password": ("reset_url",),',
        '"reset_password": ("reset",),',
    ),
    (
        "app.services.record_retention",
        '"email_token_cutoff": now - EMAIL_TOKEN_LINK_GRACE,',
        '"email_token_cutoff": now,',
    ),
    (
        "app.services.retention_scheduler",
        "_drain_attachment_retention(db)",
        "_drain_attachment_retention(db, 1)",
    ),
)


def test_retention_logic_digest_covers_each_destructive_behavior() -> None:
    from app.services.retention_guard import logic_digest, module_sources, retention_logic_digest

    sources = module_sources()
    base = logic_digest(sources)
    assert base == retention_logic_digest()
    for module_name, old, new in _BEHAVIOR_CHANGES:
        assert sources[module_name].count(old) == 1, (module_name, old)
        changed = {**sources, module_name: sources[module_name].replace(old, new)}
        if old.startswith("async def finalize_avatar_purge("):
            # 이름이 사라지면 조용히 범위에서 빠지지 않고 실패한다.
            with pytest.raises(LookupError):
                logic_digest(changed)
            continue
        assert logic_digest(changed) != base, (module_name, old)


def test_normalized_logic_does_not_depend_on_the_python_version() -> None:
    """Python 3.12가 낸 글자 그대로다. 달라지면 Python만 바꾼 배포에서 살아 있는 승인이 풀린다."""
    from app.services.retention_guard import normalized_logic

    source = """
import os as o


def purge(limit=1):
    rows = []
    return run(rows, o.sep)


def run(*args):
    return {}
"""
    assert normalized_logic(source, ("purge",)) == (
        "import os as o\n"
        "FunctionDef(name='purge', args=arguments(posonlyargs=[], args=[arg(arg='limit')], "
        "kwonlyargs=[], kw_defaults=[], defaults=[Constant(value=1)]), "
        "body=[Assign(targets=[Name(id='rows', ctx=Store())], value=List(elts=[], ctx=Load())), "
        "Return(value=Call(func=Name(id='run', ctx=Load()), args=[Name(id='rows', ctx=Load()), "
        "Attribute(value=Name(id='o', ctx=Load()), attr='sep', ctx=Load())], keywords=[]))], "
        "decorator_list=[], type_params=[])\n"
        "FunctionDef(name='run', args=arguments(posonlyargs=[], args=[], vararg=arg(arg='args'), "
        "kwonlyargs=[], kw_defaults=[], defaults=[]), body=[Return(value=Dict(keys=[], values=[]))], "
        "decorator_list=[], type_params=[])"
    )


def test_retention_logic_digest_ignores_comments_docstrings_and_unrelated_code() -> None:
    from app.services.retention_guard import logic_digest, module_sources

    sources = module_sources()
    base = logic_digest(sources)
    admin = sources["app.services.admin_retention"]
    record = sources["app.services.record_retention"]
    cosmetic = {
        **sources,
        # 주석 한 줄, 빈 줄, docstring 수정
        "app.services.admin_retention": admin.replace(
            "async def execute_retention(", "# 설명만 바뀐 줄\n\n\nasync def execute_retention(", 1
        ),
        "app.services.record_retention": record.replace('"""', '"""(문서만 고침) ', 1),
    }
    assert logic_digest(cosmetic) == base
    # 범위 밖 코드(요약 화면)는 바뀌어도 승인이 유지된다.
    unrelated = {
        **sources,
        "app.services.admin_retention": admin.replace(
            "async def build_retention_summary(", "async def build_retention_summary_v2(", 1
        ),
    }
    assert logic_digest(unrelated) == base


def test_retention_params_include_evidence_hold_and_token_grace() -> None:
    from app.services.retention_guard import retention_params

    params = retention_params(SimpleNamespace(pinvi_moderation_evidence_retention_days=90))
    assert params["moderation_evidence_retention_days"] == 90
    assert params["email_token_link_grace_seconds"] == 86400


def test_unrelated_deploy_keeps_the_approval_fingerprint(monkeypatch: pytest.MonkeyPatch) -> None:
    """파기와 무관한 배포(이미지 revision만 바뀜)에서는 승인이 풀리지 않는다(운영 재리뷰)."""
    from app.services.retention_guard import app_fingerprint

    monkeypatch.setenv("PINVI_SOURCE_REVISION", "a" * 40)
    before = app_fingerprint()
    monkeypatch.setenv("PINVI_SOURCE_REVISION", "b" * 40)
    assert app_fingerprint() == before
    assert set(before) == {"logic_version", "logic_digest", "schema_head", "categories"}


def test_fingerprint_includes_the_alembic_head() -> None:
    """마이그레이션이 든 배포는 승인을 푼다 — 지문에 이미지의 Alembic head가 들어간다(삭제 안전 재리뷰)."""
    from app.commands.admin_bootstrap import get_static_pinvi_head
    from app.services.retention_guard import app_fingerprint, warm_fingerprint

    assert app_fingerprint()["schema_head"] == get_static_pinvi_head()
    assert warm_fingerprint() is None
