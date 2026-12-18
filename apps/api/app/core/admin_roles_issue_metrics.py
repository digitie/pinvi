"""관리자 셸의 세션 역할 형식 오류 보고 → Prometheus counter.

관리자 web(`apps/web`)은 `GET /auth/me`의 `roles`를 공용 `useAdminRoles`(AC-17)로 읽는다. 형식이 틀리면
화면은 "최소 권한 + 안내"로 처리하고, 셸(layout)이 `onIssue`로 오류 **종류**만 `POST /auth/me/roles-issues`에
보낸다. PinVi web(Next)에는 Prometheus scrape 경로가 없으므로 이미 중앙 Prometheus가 긁는 API `/metrics`
(job `pinvi-api`)에 싣는다.

설계는 kor-travel-geo #707(`kor-travel-geo-ui/lib/admin-roles-issue-metrics.ts`)을 그대로 따른다.

- 라벨은 ``issue`` 하나, 값은 공용 ``AdminRolesIssue``의 닫힌 목록 다섯 개뿐이다. 응답 본문·역할 값·사용자 id·
  토큰·URL은 지표에 남기지 않는다. 시계열은 issue 다섯 개 + dropped 하나로 고정이다.
- 브라우저는 문서(페이지 적재) 하나에서 같은 묶음을 한 번만 보내므로 이 counter는 "그 오류를 본 문서 수"(상한
  적용)다. `/auth/me`는 서버 enum 역할만 내려 주므로 정상 운영에서는 0이고, 0이 아니면 API와 web의 역할 목록이
  어긋난 결함이다.
- 넘침 방지: 창(60초)마다 사용자 하나가 받아들여지는 보고 수(5)와 프로세스(worker) 전체 보고 수(30)에 상한을
  둔다. 넘친 보고는 라벨 없는 dropped counter로만 센다(응답은 똑같이 204). 사용자 키는 user id의 해시 앞부분만
  worker 메모리에 창 동안 둔다. 다중 worker(`PROMETHEUS_MULTIPROC_DIR`)에서는 상한이 worker마다 따로 걸린다 —
  전체 상한은 worker 수 곱하기 30이다(지표 부풀리기 방지용 안전판이라 공유 저장소까지 쓰지 않는다).
"""

from __future__ import annotations

import hashlib
import json
import time
from collections.abc import Callable
from typing import Final

from prometheus_client import Counter

ADMIN_ROLES_ISSUE_KINDS: Final[tuple[str, ...]] = (
    "missing",
    "not-array",
    "invalid-entry",
    "unknown-role",
    "too-many",
)
_ISSUE_KIND_SET: Final[frozenset[str]] = frozenset(ADMIN_ROLES_ISSUE_KINDS)

#: ``{"issues":["unknown-role"]}`` 꼴이면 100바이트도 안 된다. 넘으면 읽지 않고 거절한다.
MAX_REPORT_BYTES: Final[int] = 512

ADMIN_ROLES_ISSUES_TOTAL = Counter(
    "pinvi_web_admin_roles_issues_total",
    "Admin web documents that saw a session role format issue, by issue kind "
    "(once per document, rate-limited). Should stay 0; non-zero means the API and "
    "web role lists disagree.",
    ("issue",),
)
ADMIN_ROLES_ISSUE_REPORTS_DROPPED_TOTAL = Counter(
    "pinvi_web_admin_roles_issue_reports_dropped_total",
    "Admin role issue reports dropped by the per-user or per-worker rate limit.",
)
# 0부터 내보내야 rate()·increase()가 첫 보고를 놓치지 않는다.
for _issue in ADMIN_ROLES_ISSUE_KINDS:
    ADMIN_ROLES_ISSUES_TOTAL.labels(issue=_issue)


def parse_admin_roles_issue_report(raw: bytes) -> tuple[str, ...] | None:
    """보고 본문을 검사한다. ``issues``가 닫힌 목록의 값 1~5개가 아니면 None. 다른 키는 무시한다.

    중복은 하나로 접는다(순서는 처음 나온 순서).
    """
    if len(raw) > MAX_REPORT_BYTES:
        return None
    try:
        payload = json.loads(raw)
    except (ValueError, UnicodeDecodeError):
        return None
    if not isinstance(payload, dict):
        return None
    issues = payload.get("issues")
    if not isinstance(issues, list) or not 0 < len(issues) <= len(ADMIN_ROLES_ISSUE_KINDS):
        return None
    if not all(isinstance(issue, str) and issue in _ISSUE_KIND_SET for issue in issues):
        return None
    return tuple(dict.fromkeys(issues))


def _subject_key(subject: str) -> str:
    return hashlib.sha256(subject.encode("utf-8")).hexdigest()[:22]


class AdminRolesIssueLimiter:
    """고정 창 상한. 창마다 사용자당 ``per_subject``건, worker 전체 ``total``건까지 받아들인다."""

    def __init__(
        self,
        *,
        window_seconds: float = 60.0,
        total: int = 30,
        per_subject: int = 5,
        max_subjects: int = 256,
        now: Callable[[], float] = time.monotonic,
    ) -> None:
        self._window_seconds = window_seconds
        self._total = total
        self._per_subject = per_subject
        self._max_subjects = max_subjects
        self._now = now
        self._window_start = float("-inf")
        self._accepted = 0
        self._per_key: dict[str, int] = {}

    def admit(self, subject: str) -> bool:
        current = self._now()
        if current - self._window_start >= self._window_seconds or current < self._window_start:
            self._window_start = current
            self._accepted = 0
            self._per_key = {}
        key = _subject_key(subject)
        used = self._per_key.get(key)
        subject_full = (
            len(self._per_key) >= self._max_subjects if used is None else used >= self._per_subject
        )
        if subject_full or self._accepted >= self._total:
            return False
        self._per_key[key] = (used or 0) + 1
        self._accepted += 1
        return True


_limiter = AdminRolesIssueLimiter()


def record_admin_roles_issues(
    issues: tuple[str, ...],
    subject: str,
    *,
    limiter: AdminRolesIssueLimiter | None = None,
) -> bool:
    """검사를 통과한 보고를 센다. 상한에 걸리면 dropped만 올리고 False."""
    if not (limiter or _limiter).admit(subject):
        ADMIN_ROLES_ISSUE_REPORTS_DROPPED_TOTAL.inc()
        return False
    for issue in issues:
        ADMIN_ROLES_ISSUES_TOTAL.labels(issue=issue).inc()
    return True
