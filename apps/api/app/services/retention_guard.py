"""파기 실행의 안전 게이트 — 기간 파라미터 고정, 범위 급증 감지, 승인 유효성(ADR-083 재리뷰).

되돌릴 수 없는 삭제라 "사람이 본 숫자"와 "실제로 지우는 숫자"가 크게 어긋나면 실행하지 않는다.

**범위 급증 규칙**: 항목마다 실행 시점 후보 수가 `max(2 x 기준, 기준 + 100)`을 넘으면 급증으로 본다.

- 두 배: 승인한 백로그보다 대상이 갑자기 늘어난 경우(설정·코드 버그, 대량 탈퇴)를 잡는다. 백로그가 클수록 상대 비율이
  의미가 있다.
- +100: 매일 새로 기한이 도래하는 건수(메일·세션·동의 이력 등)는 승인 뒤에도 자연히 생긴다. 내부 테스트 단계 규모에서
  하루 유입은 수십 건 이하라 100은 정상 유입을 넘고, 기준이 0이거나 작을 때 두 배 규칙이 매일 재승인을 요구하지 않게 한다.

둘 다 넘을 때만 급증이다(작은 기준의 소량 증가, 큰 기준의 완만한 증가는 통과).
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any, Literal

from app.core.config import Settings

GROWTH_MULTIPLIER = 2
GROWTH_ABSOLUTE = 100

#: 범위 비교 대상(스냅샷 섹션, 키). 파괴가 일어나는 항목만 — 순수 정보 건수는 넣지 않는다.
_PII_KEYS: tuple[tuple[str, str], ...] = (
    ("pii_retention", "deleted_user_pii_candidates"),
    ("pii_retention", "deleted_user_oauth_identity_candidates"),
    ("record_retention", "withdrawn_trips_to_transfer"),
    ("record_retention", "withdrawn_trips_to_trash"),
    ("record_retention", "withdrawn_memberships"),
    ("record_retention", "withdrawn_comments"),
    ("record_retention", "withdrawn_share_links"),
    ("record_retention", "withdrawn_telegram_targets"),
    ("record_retention", "withdrawn_mcp_tokens"),
    ("record_retention", "expired_email_queue"),
    ("record_retention", "email_token_payloads"),
    ("record_retention", "expired_consent_events"),
    ("record_retention", "expired_user_consents"),
    ("record_retention", "expired_dsr_requests"),
    ("trash_purge", "expired_trips"),
    ("trash_purge", "eligible_attachments"),
)
_LOCATION_KEYS: tuple[tuple[str, str], ...] = (
    ("location_log_archive", "total_candidates"),
    ("record_retention", "expired_location_archive"),
)

GrowthScope = Literal["all", "pii", "location"]

#: 이 앱 버전이 지우는 범주. 범주가 늘거나 바뀌면 승인 때 본 범위와 실제 범위가 달라지므로 승인을 무효로 한다.
RETENTION_CATEGORIES: tuple[str, ...] = (
    "pii_anonymize",
    "oauth_identities",
    "sessions_and_tokens",
    "avatar_objects",
    "withdrawn_trips_transfer",
    "withdrawn_trips_trash",
    "withdrawn_contributions",
    "telegram_targets",
    "mcp_tokens",
    "email_queue",
    "email_token_links",
    "consent_events",
    "user_consents",
    "dsr_requests",
    "location_archive",
    "location_purge",
    "trash_purge",
)


#: 파기 동작(지우는 SQL·순서·조건)의 버전. 승인 스냅샷에 들어가 승인 때와 다르면 승인이 무효가 된다.
#: 이미지 revision을 쓰지 않는다 — 파기와 무관한 배포마다 승인이 풀리면 운영자가 매번 재승인해야 하고, 무효화가 잦으면
#: 그 신호가 무뎌진다(운영 재리뷰). **파기 SQL·조건을 바꾸면 이 값을 올린다** — 잊지 않게
#: `tests/unit/test_privacy_retention_defaults.py::test_retention_logic_version_tracks_destructive_sql`가 파기 SQL의
#: 해시를 이 버전과 함께 고정한다.
RETENTION_LOGIC_VERSION = "2026-11-30.1"


def app_fingerprint() -> dict[str, Any]:
    """승인 스냅샷에 넣는 앱 식별 — 파기 로직 버전(`RETENTION_LOGIC_VERSION`)과 파기 범주 목록."""
    return {
        "logic_version": RETENTION_LOGIC_VERSION,
        "categories": list(RETENTION_CATEGORIES),
    }


def retention_params(settings: Settings | Any) -> dict[str, int]:
    """승인·실행이 같은 기간으로 판단했는지 대조하는 파라미터. 하나라도 바뀌면 이전 dry-run은 무효다."""
    from app.services.admin_etl import (
        AUDIT_RETENTION_DAYS,
        LOCATION_LOG_ARCHIVE_RETENTION_MONTHS,
        PII_RETENTION_SESSION_GRACE_DAYS,
        PII_RETENTION_USER_GRACE_DAYS,
    )
    from app.services.storage_lifecycle import TRASH_RETENTION_DAYS

    return {
        "user_pii_grace_days": PII_RETENTION_USER_GRACE_DAYS,
        "session_grace_days": PII_RETENTION_SESSION_GRACE_DAYS,
        "audit_retention_days": AUDIT_RETENTION_DAYS,
        "location_archive_months": LOCATION_LOG_ARCHIVE_RETENTION_MONTHS,
        "location_purge_months": int(getattr(settings, "pinvi_location_log_purge_months", 6)),
        "email_queue_retention_days": int(
            getattr(settings, "pinvi_email_queue_retention_days", 30)
        ),
        "consent_record_retention_months": int(
            getattr(settings, "pinvi_consent_record_retention_months", 36)
        ),
        "dsr_record_retention_months": int(
            getattr(settings, "pinvi_dsr_record_retention_months", 36)
        ),
        "trash_retention_days": TRASH_RETENTION_DAYS,
    }


def growth_limit(baseline: int) -> int:
    return max(GROWTH_MULTIPLIER * baseline, baseline + GROWTH_ABSOLUTE)


def _count(snapshot: Mapping[str, Any], section: str, key: str) -> int | None:
    part = snapshot.get(section)
    if not isinstance(part, Mapping) or key not in part:
        return None
    try:
        return int(part[key] or 0)
    except (TypeError, ValueError):
        return None


def scope_growth(
    baseline: Mapping[str, Any], current: Mapping[str, Any], *, scope: GrowthScope
) -> list[str]:
    """급증한 항목 이름 목록(`section.key: 기준→현재`). 비교할 수 없는 항목(기준에 없음)은 급증으로 본다."""
    keys: tuple[tuple[str, str], ...] = ()
    if scope in ("all", "pii"):
        keys += _PII_KEYS
    if scope in ("all", "location"):
        keys += _LOCATION_KEYS
    grew: list[str] = []
    for section, key in keys:
        now = _count(current, section, key)
        if now is None:
            continue
        base = _count(baseline, section, key)
        if base is None:
            if now > 0:
                grew.append(f"{section}.{key}: ?→{now}")
            continue
        if now > growth_limit(base):
            grew.append(f"{section}.{key}: {base}→{now}")
    return grew
