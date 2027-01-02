"""파기 실행의 안전 게이트 — 기간 파라미터 고정, 범위 급증 감지, 승인 유효성(ADR-083 재리뷰).

되돌릴 수 없는 삭제라 "사람이 본 숫자"와 "실제로 지우는 숫자"가 크게 어긋나면 실행하지 않는다.

**범위 급증 규칙**: 항목마다 실행 시점 후보 수가 `max(2 x 기준, 기준 + 100)`을 넘으면 급증으로 본다.

- 두 배: 승인한 백로그보다 대상이 갑자기 늘어난 경우(설정·코드 버그, 대량 탈퇴)를 잡는다. 백로그가 클수록 상대 비율이
  의미가 있다.
- +100: 매일 새로 기한이 도래하는 건수(메일·세션·동의 이력 등)는 승인 뒤에도 자연히 생긴다. 내부 테스트 단계 규모에서
  하루 유입은 수십 건 이하라 100은 정상 유입을 넘고, 기준이 0이거나 작을 때 두 배 규칙이 매일 재승인을 요구하지 않게 한다.

둘 다 넘을 때만 급증이다(작은 기준의 소량 증가, 큰 기준의 완만한 증가는 통과).

**관리자 로그인 기록은 건수가 아니라 나이로 막는다.** 이 기록은 더하기만 하므로, 승인하고 1년 안에 기한이 되는 것은 모두 승인할 때
이미 있던 기록이다. 늘었다고 설정이나 코드가 틀린 것은 아니다. 급증 규칙이 막으려는 잘못(기준 시각이 틀려 지우면 안 되는 것을 지움)은
파기 SQL이 DB 시계로 1년이 지난 행만 고르게 해서 막는다. 그래서 이 범주가 늘어도 다른 범주의 파기는 멈추지 않고, 로그만 남긴다.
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
    ("record_retention", "withdrawn_join_invites"),
    ("record_retention", "withdrawn_join_requests"),
    ("record_retention", "withdrawn_telegram_targets"),
    ("record_retention", "withdrawn_mcp_tokens"),
    ("record_retention", "withdrawn_car_connections"),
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
    ("record_retention", "expired_location_outbox"),
)

#: 건수 대신 나이로 막는 항목. 급증해도 실행을 막지 않고 로그로 알린다.
_AGE_GUARDED_KEYS: tuple[tuple[str, str], ...] = (
    ("record_retention", "expired_admin_auth_events"),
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
    "withdrawn_join_invites_and_requests",
    "telegram_targets",
    "mcp_tokens",
    "car_connections",
    "email_queue",
    "email_token_links",
    "consent_events",
    "user_consents",
    "dsr_requests",
    "admin_auth_events",
    "location_archive",
    "location_purge",
    "location_outbox",
    "trash_purge",
)


#: 수동 버전 — 아래 `RETENTION_LOGIC_SOURCES` **밖**에서 파기 동작이 바뀔 때(모델 정의, 설정 기본값 등) 올린다. 코드 쪽
#: 변경은 `retention_logic_digest()`, 마이그레이션은 `schema_head()`가 자동으로 잡는다.
RETENTION_LOGIC_VERSION = "2026-11-30.1"

#: 파기 동작을 정하는 코드(운영 재리뷰 — 승인 지문 범위). `(모듈, 최상위 이름)`이고 이름이 None이면 모듈 전체다.
#: 지우는 SQL·조건(휴지통 영구 삭제·RustFS 객체·신고 증거 보존 포함), 실행 단계 순서, 파기 기준 시각 계산과 그 상수,
#: 토큰 링크 키를 덮는다.
#: 이름 항목은 그 코드가 부르는 같은 모듈의 최상위 함수·상수와 쓰는 import까지 따라간다(`normalized_logic`). 요약 화면처럼
#: 파기 경로에서 닿지 않는 코드는 들어가지 않는다. 이름이 사라지면 `LookupError`로 실패한다 — 이름을 바꾸고 범위에서
#: 조용히 빠지지 않게.
RETENTION_LOGIC_SOURCES: tuple[tuple[str, tuple[str, ...] | None], ...] = (
    ("app.services.record_retention", None),
    ("app.services.attachment_retention", None),
    (
        "app.services.admin_retention",
        (
            "execute_retention",
            "_collect_candidates",
            "_execute_pii_retention",
            "_delete_avatar_objects",
            "finalize_avatar_purge",
            "finalize_location_outbox_purge",
            "_execute_location_archive",
            "_assert_location_precheck",
            "_EXECUTE_PII_SQL",
            "_ARCHIVE_LOCATION_SQL",
            "_DELETE_ARCHIVED_LOCATION_SQL",
        ),
    ),
    # 예약 실행의 범위 목록·순서(`pii` → `location`)와 단계
    (
        "app.services.retention_scheduler",
        ("run_scheduled_retention", "_execute", "_drain_attachment_retention"),
    ),
    ("app.services.email_service", ("TOKEN_LINK_PAYLOAD_KEYS", "minimized_token_payload")),
    # 파기 기준 시각(유예일·아카이브 개월)의 계산과 그 상수 — 상수는 대입문이라 값이 AST에 들어간다(운영 재리뷰 R1).
    (
        "app.services.admin_etl",
        (
            "PII_RETENTION_USER_GRACE_DAYS",
            "PII_RETENTION_SESSION_GRACE_DAYS",
            "AUDIT_RETENTION_DAYS",
            "LOCATION_LOG_ARCHIVE_RETENTION_MONTHS",
            "build_pii_retention_summary",
            "build_location_log_archive_summary",
            "_PII_RETENTION_SUMMARY_SQL",
            "_LOCATION_LOG_ARCHIVE_SUMMARY_SQL",
            "_subtract_months",
        ),
    ),
    ("app.services.storage_lifecycle", ("TRASH_RETENTION_DAYS", "lock_object")),
    # RustFS 객체 삭제(프로필 사진·첨부)
    ("app.services.rustfs_admin", ("delete_object",)),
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
    """코드의 동작 부분만 — 주석·docstring·서식·줄 위치를 뺀 AST 덤프 + 정렬한 import.

    - 주석·docstring만 고친 배포에서 승인이 풀리지 않게 한다(오탐 줄이기). SQL 문자열 안의 `--` 주석은 SQL 본문이라
      남는다(바뀌면 승인이 풀린다 — 보수적).
    - **import**: 모듈 전체 항목은 모든 import를, 이름 항목은 선택한 코드가 쓰는 이름을 묶는 import를 정렬해 넣는다
      — import 출처나 별칭만 바꿔 다른 함수가 불리게 해도 해시가 바뀐다(삭제 안전 재리뷰).
    - **같은 모듈 안 참조**: 이름 항목은 그 코드가 부르는 같은 모듈의 최상위 함수·상수까지 따라가 넣는다(전이 폐포)
      — 범위에 적은 함수의 도우미나 상수(유예일 등)가 바뀌어도 해시가 바뀐다(운영 재리뷰 R1).
    """
    tree = ast.parse(source)
    _drop_docstrings(tree)
    import_lines: dict[str, list[str]] = {}
    statements: list[ast.stmt] = []
    for node in tree.body:
        if isinstance(node, ast.Import):
            for alias in node.names:
                bound = alias.asname or alias.name.split(".")[0]
                import_lines.setdefault(bound, []).append(
                    f"import {alias.name} as {alias.asname or alias.name}"
                )
        elif isinstance(node, ast.ImportFrom):
            for alias in node.names:
                bound = alias.asname or alias.name
                import_lines.setdefault(bound, []).append(
                    f"from {'.' * node.level}{node.module or ''} import {alias.name} as {bound}"
                )
        else:
            statements.append(node)
    if names is None:
        selected = statements
        used = set(import_lines)
    else:
        by_name: dict[str, ast.stmt] = {}
        for node in statements:
            name = _top_level_name(node)
            if name is not None:
                by_name[name] = node
        missing = [name for name in names if name not in by_name]
        if missing:
            raise LookupError(f"retention logic source missing: {', '.join(missing)}")
        seen: set[str] = set()
        used = set()
        pending = list(names)
        while pending:
            name = pending.pop()
            if name in seen:
                continue
            seen.add(name)
            for child in ast.walk(by_name[name]):
                if isinstance(child, ast.Name):
                    if child.id in by_name and child.id not in seen:
                        pending.append(child.id)
                    elif child.id in import_lines:
                        used.add(child.id)
        selected = [by_name[name] for name in sorted(seen)]
    imports = sorted(line for bound in used for line in import_lines[bound])
    # `show_empty`: 3.13부터 빈 목록을 빼는 것이 기본이다. 3.12가 만든 승인이 Python만 바뀌어 풀리지 않게 한다.
    dumps = (ast.dump(node, include_attributes=False, show_empty=True) for node in selected)
    return "\n".join([*imports, *dumps])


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


@lru_cache(maxsize=1)
def schema_head() -> str:
    """이미지에 든 Alembic head(마이그레이션 파일을 정적으로 읽는다). 읽지 못하면 예외(fail-closed)."""
    from app.commands.admin_bootstrap import get_static_pinvi_head

    return get_static_pinvi_head()


def app_fingerprint() -> dict[str, Any]:
    """승인 스냅샷에 넣는 앱 식별 — 파기 코드 해시·수동 버전·schema head·파기 범주.

    이미지 revision을 쓰지 않는다 — 파기와 무관한 배포마다 승인이 풀리면 운영자가 매번 재승인해야 하고 무효화 신호가
    무뎌진다. 대신 파기 동작을 정하는 코드가 바뀐 배포(`RETENTION_LOGIC_SOURCES`)와 마이그레이션이 든 배포(트리거·제약이
    파기 동작을 바꿀 수 있다 — schema head)에서만 승인이 풀린다.
    """
    return {
        "logic_version": RETENTION_LOGIC_VERSION,
        "logic_digest": retention_logic_digest(),
        "schema_head": schema_head(),
        "categories": list(RETENTION_CATEGORIES),
    }


def warm_fingerprint() -> str | None:
    """기동 때 지문을 미리 계산한다. 실패하면 이유(예외 종류)를 돌려준다 — 기동은 막지 않는다(호출자가 로그·경보)."""
    try:
        app_fingerprint()
    except Exception as exc:  # 기동을 막지 않는다 — 파기 경로는 다시 계산하다 실패해 멈춘다
        return type(exc).__name__
    return None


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
        "admin_auth_event_retention_months": int(
            getattr(settings, "pinvi_admin_auth_event_retention_months", 12)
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
    except TypeError, ValueError:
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
    return _grew(baseline, current, keys)


def age_guarded_growth(
    baseline: Mapping[str, Any], current: Mapping[str, Any], *, scope: GrowthScope
) -> list[str]:
    """나이로 막는 항목 가운데 급증한 것. 실행을 막지 않는다 — 알리는 데만 쓴다."""
    return _grew(baseline, current, _AGE_GUARDED_KEYS) if scope in ("all", "pii") else []


def _grew(
    baseline: Mapping[str, Any], current: Mapping[str, Any], keys: tuple[tuple[str, str], ...]
) -> list[str]:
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
