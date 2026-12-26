"""정렬한 두 이슈 목록 합치기 — 쪽 크기와 상관없이 빠지거나 두 번 나오는 줄이 없다."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import get_args

import pytest

from app.schemas.admin import AdminIntegrityIssueRecord
from app.services.admin_integrity_merge import (
    IntegrityCursorError,
    integrity_sort_value,
    merge_integrity_issues,
)
from app.services.admin_sorts import AdminIntegritySort, SortOrder

BASE = datetime(2026, 5, 1, tzinfo=UTC)
SEVERITIES = ["critical", "info", "error", "warning"]


def _issues(prefix: str, count: int) -> list[AdminIntegrityIssueRecord]:
    return [
        AdminIntegrityIssueRecord(
            issue_id=f"{prefix}-{i:02d}",
            violation_type=["b_type", "a_type"][i % 2],
            severity=SEVERITIES[i % 4],
            message="m",
            status=["open", "resolved"][i % 2],
            detected_at=BASE + timedelta(days=i % 3),
        )
        for i in range(count)
    ]


class _Map:
    """Map처럼 쪽마다 커서를 준다. 같은 커서를 여러 번 읽어도 같은 자리에서 시작한다."""

    def __init__(self, rows: list[AdminIntegrityIssueRecord], size: int) -> None:
        self.rows, self.size, self.calls = rows, size, 0

    async def __call__(
        self, cursor: str | None
    ) -> tuple[list[AdminIntegrityIssueRecord], str | None]:
        self.calls += 1
        start = int(cursor or 0)
        end = start + self.size
        return self.rows[start:end], str(end) if end < len(self.rows) else None


@pytest.mark.asyncio
@pytest.mark.parametrize("order", get_args(SortOrder))
@pytest.mark.parametrize("sort", get_args(AdminIntegritySort))
@pytest.mark.parametrize(("own", "upstream"), [(0, 0), (5, 0), (0, 7), (5, 7), (12, 3)])
async def test_pages_cover_both_lists_once_in_order(
    own: int, upstream: int, sort: AdminIntegritySort, order: SortOrder
) -> None:
    def arrange(rows: list[AdminIntegrityIssueRecord]) -> list[AdminIntegrityIssueRecord]:
        return sorted(
            rows,
            key=lambda row: (integrity_sort_value(row, sort), row.issue_id),
            reverse=order == "desc",
        )

    app_rows, map_rows = arrange(_issues("app", own)), arrange(_issues("map", upstream))
    expected = {row.issue_id for row in (*app_rows, *map_rows)}
    first: list[str] | None = None
    # 마지막 경우는 쪽마다 크기가 달라진다.
    for sizes in ([1], [2], [3], [50], [5, 2, 1]):
        seen: list[AdminIntegrityIssueRecord] = []
        cursor: str | None = None
        for turn in range(100):
            size = sizes[min(turn, len(sizes) - 1)]
            page = await merge_integrity_issues(
                app_rows,
                _Map(map_rows, size),
                sort=sort,
                order=order,
                page_size=size,
                cursor=cursor,
            )
            seen += page.items
            cursor = page.next_cursor
            if cursor is None:
                break
            assert len(page.items) == size
        ids = [row.issue_id for row in seen]
        assert len(ids) == len(expected) and set(ids) == expected
        values = [integrity_sort_value(row, sort) for row in seen]
        assert values == sorted(values, reverse=order == "desc")
        first = first or ids
        assert ids == first


@pytest.mark.asyncio
async def test_severity_follows_its_degree_not_its_spelling() -> None:
    rows = sorted(
        _issues("app", 4), key=lambda row: integrity_sort_value(row, "severity"), reverse=True
    )
    assert [row.severity for row in rows] == ["critical", "error", "warning", "info"]


@pytest.mark.asyncio
async def test_cursor_from_another_sort_is_rejected() -> None:
    page = await merge_integrity_issues(
        _issues("app", 3), None, sort="detected_at", order="asc", page_size=1, cursor=None
    )
    assert page.next_cursor is not None
    for sort, order, cursor in (
        ("status", "asc", page.next_cursor),
        ("detected_at", "desc", page.next_cursor),
        ("detected_at", "asc", "12"),
        ("detected_at", "asc", "pinvi-integrity-sorted:%%%"),
        ("detected_at", "asc", "pinvi-integrity-sorted:W10"),
    ):
        with pytest.raises(IntegrityCursorError):
            await merge_integrity_issues(
                [],
                None,
                sort=sort,  # type: ignore[arg-type]
                order=order,  # type: ignore[arg-type]
                page_size=1,
                cursor=cursor,
            )
