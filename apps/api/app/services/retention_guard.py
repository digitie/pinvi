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

import ast
import hashlib
import importlib
import inspect
from collections.abc import Mapping
from functools import lru_cache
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


#: 수동 버전 — 아래 `RETENTION_LOGIC_SOURCES` **밖**에서 파기 동작이 바뀔 때(마이그레이션의 트리거·제약, 모델 정의 등)
#: 올린다. 코드 쪽 변경은 `retention_logic_digest()`가 자동으로 잡는다.
RETENTION_LOGIC_VERSION = "2026-11-30.1"

#: 파기 동작을 정하는 코드(운영 재리뷰 — 승인 지문 범위). `(모듈, 최상위 이름)`이고 이름이 None이면 모듈 전체다.
#: 지우는 SQL·조건(휴지통 영구 삭제·RustFS 객체·신고 증거 보존 포함), 실행 단계 순서, 기한 계산, 토큰 링크 키를 덮는다.
#: 요약·화면·승인 흐름 코드는 넣지 않는다(바뀌어도 지우는 것이 같다). 이름이 사라지면 `LookupError`로 실패한다 — 이름을
#: 바꾸고 범위에서 조용히 빠지지 않게.
RETENTION_LOGIC_SOURCES: tuple[tuple[str, tuple[str, ...] | None], ...] = (
    ("app.services.record_retention", None),
    ("app.services.attachment_retention", None),
    (
        "app.services.admin_retention",
        (
            "execute_retention",
            "_execute_pii_retention",
            "_delete_avatar_objects",
            "finalize_avatar_purge",
            "_execute_location_archive",
            "_assert_location_precheck",
            "_EXECUTE_PII_SQL",
            "_ARCHIVE_LOCATION_SQL",
            "_DELETE_ARCHIVED_LOCATION_SQL",
        ),
    ),
    ("app.services.retention_scheduler", ("_execute", "_drain_attachment_retention")),
    ("app.services.email_service", ("TOKEN_LINK_PAYLOAD_KEYS", "minimized_token_payload")),
    ("app.services.admin_etl", ("_subtract_months",)),
    ("app.services.storage_lifecycle", ("TRASH_RETENTION_DAYS", "lock_object")),
)


def _drop_docstrings(tree: ast.AST) -> None:
    for node in ast.walk(tree):
        if not isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        body = node.body
        if (
            body
            and isinstance(body[0], ast.Expr)
            and isinstance(body[0].value, ast.Constant)
            and isinstance(body[0].value.value, str)
        ):
            node.body = body[1:] or [ast.Pass()]


def _top_level_name(node: ast.stmt) -> str | None:
    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
        return node.name
    if isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
        return node.target.id
    if isinstance(node, ast.Assign) and len(node.targets) == 1:
        target = node.targets[0]
        if isinstance(target, ast.Name):
            return target.id
    return None


def normalized_logic(source: str, names: tuple[str, ...] | None) -> str:
    """코드의 동작 부분만 — 주석·docstring·서식·줄 위치·import를 뺀 AST 덤프.

    주석·docstring만 고친 배포에서 승인이 풀리지 않게 한다(오탐 줄이기). SQL 문자열 안의 `--` 주석은 SQL 본문이라
    남는다(바뀌면 승인이 풀린다 — 보수적).
    """
    tree = ast.parse(source)
    _drop_docstrings(tree)
    statements = [node for node in tree.body if not isinstance(node, (ast.Import, ast.ImportFrom))]
    if names is not None:
        by_name = {_top_level_name(node): node for node in statements}
        missing = [name for name in names if name not in by_name]
        if missing:
            raise LookupError(f"retention logic source missing: {', '.join(missing)}")
        statements = [by_name[name] for name in names]
    return "\n".join(ast.dump(node, include_attributes=False) for node in statements)


def logic_digest(sources: Mapping[str, str]) -> str:
    """`RETENTION_LOGIC_SOURCES`를 주어진 모듈 소스로 해시한다(시험이 변형한 소스를 넣는다)."""
    digest = hashlib.sha256()
    for module_name, names in RETENTION_LOGIC_SOURCES:
        digest.update(module_name.encode())
        digest.update(b"\0")
        digest.update(normalized_logic(sources[module_name], names).encode())
        digest.update(b"\0")
    return digest.hexdigest()


def module_sources() -> dict[str, str]:
    return {
        module_name: inspect.getsource(importlib.import_module(module_name))
        for module_name, _ in RETENTION_LOGIC_SOURCES
    }


@lru_cache(maxsize=1)
def retention_logic_digest() -> str:
    """실행 중인 이미지의 파기 코드 해시. 소스를 읽지 못하면 예외 — dry-run·승인·실행이 모두 멈춘다(fail-closed)."""
    return logic_digest(module_sources())


def app_fingerprint() -> dict[str, Any]:
    """승인 스냅샷에 넣는 앱 식별 — 파기 코드 해시·수동 버전·파기 범주.

    이미지 revision을 쓰지 않는다 — 파기와 무관한 배포마다 승인이 풀리면 운영자가 매번 재승인해야 하고 무효화 신호가
    무뎌진다. 대신 파기 동작을 정하는 코드가 바뀐 배포에서만 승인이 풀린다(`RETENTION_LOGIC_SOURCES`).
    """
    return {
        "logic_version": RETENTION_LOGIC_VERSION,
        "logic_digest": retention_logic_digest(),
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
    from app.services.record_retention import EMAIL_TOKEN_LINK_GRACE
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
        # 신고된 첨부의 증거 보존 — 휴지통 영구 삭제가 이 기간이 지난 첨부만 지운다(운영 재리뷰).
        "moderation_evidence_retention_days": int(
            getattr(settings, "pinvi_moderation_evidence_retention_days", 180)
        ),
        # 발송 worker를 거치지 않은 토큰 링크의 정리 지연.
        "email_token_link_grace_seconds": int(EMAIL_TOKEN_LINK_GRACE.total_seconds()),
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
