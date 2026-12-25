"""정렬한 정합성 이슈 두 목록(PinVi와 Map)을 한 차례로 합친다.

두 목록은 이미 같은 칸과 방향으로 정렬되어 있다. 그래서 앞에서부터 견주어 합치면 전체 기준 차례가 되고, 다음
쪽은 두 목록에서 각각 어디까지 썼는지만 알면 이어진다. Map은 쪽 단위로만 주므로 커서에는 "지금 읽던 Map 쪽의
커서"와 "그 쪽에서 이미 쓴 줄 수"를 담는다. 값이 같으면 PinVi 것이 먼저다.
"""

from __future__ import annotations

import base64
import binascii
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

from app.schemas.admin import AdminIntegrityIssueRecord
from app.services.admin_sorts import AdminIntegritySort, SortOrder

UpstreamPage = tuple[list[AdminIntegrityIssueRecord], str | None]
FetchUpstream = Callable[[str | None], Awaitable[UpstreamPage]]

_CURSOR_PREFIX = "pinvi-integrity-sorted:"
_SEVERITIES = ("info", "warning", "error", "critical")


class IntegrityCursorError(ValueError):
    """읽을 수 없거나 다른 정렬에서 받은 커서."""


@dataclass(frozen=True)
class IntegrityIssuePage:
    items: list[AdminIntegrityIssueRecord]
    next_cursor: str | None


@dataclass
class _Position:
    app: int = 0
    upstream: str | None = None
    skip: int = 0
    upstream_done: bool = False


def integrity_sort_value(issue: AdminIntegrityIssueRecord, sort: AdminIntegritySort) -> Any:
    if sort == "severity":
        # 모르는 심각도는 가장 낮은 것보다 앞에 둔다.
        return _SEVERITIES.index(issue.severity) if issue.severity in _SEVERITIES else -1
    return getattr(issue, sort)


async def merge_integrity_issues(
    app_issues: list[AdminIntegrityIssueRecord],
    fetch_upstream: FetchUpstream | None,
    *,
    sort: AdminIntegritySort,
    order: SortOrder,
    page_size: int,
    cursor: str | None,
) -> IntegrityIssuePage:
    at = _decode(cursor, sort=sort, order=order)
    rows: list[AdminIntegrityIssueRecord] = []
    following: str | None = None

    async def load() -> None:
        """안 쓴 Map 줄이 앞에 오게 맞춘다. 남은 줄이 없으면 `upstream_done`이다."""
        nonlocal rows, following
        while fetch_upstream is not None and not at.upstream_done:
            rows, following = await fetch_upstream(at.upstream)
            if at.skip < len(rows):
                return
            # 쪽 크기를 줄이면 이미 쓴 줄이 여러 쪽에 걸칠 수 있다.
            at.skip -= len(rows)
            at.upstream = following
            at.upstream_done = following is None
        rows = []

    if fetch_upstream is None:
        at.upstream_done = True
    await load()

    items: list[AdminIntegrityIssueRecord] = []
    while len(items) < page_size:
        own = app_issues[at.app] if at.app < len(app_issues) else None
        upstream = None if at.upstream_done else rows[at.skip]
        if own is None and upstream is None:
            break
        if upstream is None or (own is not None and not _precedes(upstream, own, sort, order)):
            assert own is not None
            items.append(own)
            at.app += 1
            continue
        items.append(upstream)
        at.skip += 1
        if at.skip == len(rows):
            at.skip = 0
            at.upstream = following
            at.upstream_done = following is None
            if len(items) < page_size:
                await load()

    finished = at.upstream_done and at.app >= len(app_issues)
    return IntegrityIssuePage(
        items=items, next_cursor=None if finished else _encode(at, sort=sort, order=order)
    )


def _precedes(
    left: AdminIntegrityIssueRecord,
    right: AdminIntegrityIssueRecord,
    sort: AdminIntegritySort,
    order: SortOrder,
) -> bool:
    a, b = integrity_sort_value(left, sort), integrity_sort_value(right, sort)
    return bool(a > b if order == "desc" else a < b)


def _encode(at: _Position, *, sort: str, order: str) -> str:
    raw = json.dumps(
        [sort, order, at.app, at.upstream, at.skip, at.upstream_done], separators=(",", ":")
    ).encode()
    return _CURSOR_PREFIX + base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _decode(cursor: str | None, *, sort: str, order: str) -> _Position:
    if not cursor:
        return _Position()
    token = cursor.removeprefix(_CURSOR_PREFIX)
    if token == cursor:
        raise IntegrityCursorError
    try:
        value = json.loads(base64.urlsafe_b64decode(token + "=" * (-len(token) % 4)))
    except (binascii.Error, ValueError) as exc:
        raise IntegrityCursorError from exc
    match value:
        case [str(s), str(o), int(app), str() | None as upstream, int(skip), bool(done)] if (
            (s, o) == (sort, order) and app >= 0 and skip >= 0
        ):
            return _Position(app=app, upstream=upstream, skip=skip, upstream_done=done)
    raise IntegrityCursorError
