"""관리 목록의 전체 기준 정렬 — 같은 값이 많아도 쪽을 넘길 때 빠지거나 두 번 나오지 않는다."""

from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from typing import Any, get_args

import pytest
from sqlalchemy import text

from app.core.config import settings
from app.models.attachment import CuratedPlanAttachment
from app.models.audit import AdminAuditLog, LocationAccessLog
from app.models.curated_plan import CuratedTripPlan
from app.models.dsr import DsrRequest
from app.models.email_queue import EmailQueue
from app.models.feature_reference_reconciliation import (
    KtmFeatureReferenceReconciliationDeliveryAttempt,
)
from app.models.feature_suggestion import FeatureSuggestion
from app.models.mcp_token import McpToken
from app.models.moderation import ContentReport
from app.models.poi import TripDayPoi
from app.models.rate_limit import RateLimitBucket, RateLimitOverride
from app.models.security import SecurityIncident
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.models.user import User
from app.services import admin_sorts as sorts

pytestmark = pytest.mark.asyncio

ROWS = 7
BASE = datetime(2026, 5, 1, tzinfo=UTC)


def _sha() -> str:
    return uuid.uuid4().hex * 2


async def _staff(session_factory: Any) -> uuid.UUID:
    async with session_factory() as db:
        user = User(
            email=f"staff-{uuid.uuid4().hex[:8]}@pinvi.test",
            password_hash="x",
            nickname="운영",
            status="active",
            roles=["user", "admin", "operator", "cpo"],
            email_verified_at=BASE,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return user.user_id


async def _seed(session_factory: Any, admin: uuid.UUID) -> None:
    """목록마다 `ROWS`행. 정렬하는 칸은 값이 두 가지뿐이라 대부분이 같은 값이다."""
    now = datetime.now(UTC)
    async with session_factory() as db:
        # `created_by_admin_id` 등이 가리키는 관리자 계정은 대역이 첫 요청에서 만든다.
        for i in range(ROWS):
            odd = i % 2
            when = BASE + timedelta(days=odd)
            stamps = {"created_at": when, "updated_at": when}
            db.add(
                User(
                    email=f"sort-{i}@pinvi.test",
                    nickname=None if odd else "same",
                    status="active" if odd else "disabled",
                    roles=["user"],
                    **stamps,
                )
            )
            trip = Trip(
                owner_user_id=admin,
                title=["가", "나"][odd],
                status=["draft", "planned"][odd],
                visibility="private",
                start_date=date(2026, 7, 1),
                end_date=date(2026, 7, 2),
                **stamps,
            )
            db.add(trip)
            await db.flush()
            db.add(TripDay(trip_id=trip.trip_id, day_index=1, date=date(2026, 7, 1)))
            await db.flush()
            db.add_all(
                [
                    TripDayPoi(
                        trip_id=trip.trip_id,
                        day_index=1,
                        sort_order="a0",
                        feature_id="feature-b",
                        # 이름이 빈 글자면 feature_id로 정렬한다(화면과 같다).
                        feature_snapshot={"name": ["feature-a", " "][odd]},
                        added_by_user_id=admin,
                        **stamps,
                    ),
                    CuratedPlanAttachment(
                        trip_id=trip.trip_id,
                        bucket="test",
                        storage_key=f"sort/{i}",
                        original_filename=["a.jpg", "b.jpg"][odd],
                        content_type="image/jpeg",
                        byte_size=1,
                        uploaded_by_user_id=admin,
                        **stamps,
                    ),
                    FeatureSuggestion(
                        requester_user_id=admin,
                        suggestion_type="new_place",
                        kind="place",
                        name=["가", "나"][odd],
                        lng=126 + i / 10,
                        lat=37,
                        **stamps,
                    ),
                    KtmFeatureReferenceReconciliationDeliveryAttempt(
                        event_id=uuid.uuid4(),
                        attempt_sequence=1,
                        event_sequence=1 + odd,
                        event_sha256=_sha(),
                        status="blocked",
                        block_fingerprint_sha256=_sha(),
                        observation_root_sha256=_sha(),
                        observed_at=when,
                    ),
                    CuratedTripPlan(
                        slug=f"sort-{i}",
                        title=["가", "나"][odd],
                        category="recommended",
                        is_published=bool(odd),
                        created_by_admin_id=admin,
                        updated_by_admin_id=admin,
                        **stamps,
                    ),
                    EmailQueue(
                        to_email="same@pinvi.test",
                        template=["a", "b"][odd],
                        subject="s",
                        status=["pending", "sent"][odd],
                        attempts=odd,
                        scheduled_at=when,
                    ),
                    AdminAuditLog(
                        actor_user_id=admin,
                        action=["a", "b"][odd],
                        resource_type="t",
                        ip_hash=_sha(),
                        request_id=uuid.uuid4(),
                        prev_hash=_sha(),
                        content_hash=_sha(),
                        occurred_at=when,
                    ),
                    LocationAccessLog(
                        user_id=admin,
                        occurred_at=when,
                        endpoint=["/a", "/b"][odd],
                        purpose=["nearby_attractions", "viewport_query"][odd],
                        request_id=uuid.uuid4(),
                        ip_hash=_sha(),
                        prev_hash=_sha(),
                        content_hash=_sha(),
                    ),
                    McpToken(
                        user_id=admin,
                        token_hash=_sha(),
                        token_prefix="p",
                        token_suffix="s",
                        name=["a", "b"][odd],
                        expires_at=None if odd else when,
                        last_used_at=when if odd else None,
                        **stamps,
                    ),
                    DsrRequest(
                        user_id=admin,
                        request_type=["access", "delete"][odd],
                        status=["received", "processing"][odd],
                        request_summary="s",
                        requester_email_hash=_sha(),
                        requester_email_masked=["a***", "b***"][odd],
                        due_at=when,
                        **stamps,
                    ),
                    SecurityIncident(
                        incident_type="t",
                        severity=["high", "critical", "low", "medium"][i % 4],
                        status=["detected", "triage"][odd],
                        summary="s",
                        affected_user_count=odd,
                        detected_at=when,
                        external_report_due_at=when,
                    ),
                    ContentReport(
                        target_type=["trip", "comment"][odd],
                        target_id=uuid.uuid4(),
                        reason_code=["spam", "other"][odd],
                        reason_text="r",
                        status=["received", "reviewing"][odd],
                        **stamps,
                    ),
                    RateLimitBucket(
                        bucket_hash=_sha(),
                        window_start=now.replace(second=0, microsecond=0),
                        limit_name=["login_ip", "auth_low"][odd],
                        count=[1, 1000][odd],
                        expires_at=now + timedelta(minutes=5 + odd),
                    ),
                    RateLimitOverride(
                        limit_name=["login_ip", "auth_low"][odd],
                        bucket_hash=_sha(),
                        identity_kind="ip",
                        identity_fingerprint=_sha(),
                        identity_label=["a", "b"][odd],
                        action=["blocked", "allowed"][odd],
                        reason="r",
                        created_by_user_id=admin,
                        expires_at=now + timedelta(days=1 + odd),
                    ),
                ]
            )
            await db.execute(
                text(
                    "INSERT INTO app.retention_runs (mode, scope, status, access_reason, "
                    "trigger, schedule_date, created_at) VALUES ('dry_run', 'all', :status, 'r', "
                    "'schedule', :day, :created_at)"
                ),
                {
                    "status": ["completed", "failed"][odd],
                    "day": BASE.date() + timedelta(days=i),
                    "created_at": when,
                },
            )
        await db.commit()


def _items(data: Any) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = data if isinstance(data, list) else data["items"]
    return rows


SEVERITY = ["low", "medium", "high", "critical"].index

# (경로, 정렬 이름, 행의 ID, 줄 수 질의, 쪽 넘김 질의, 응답 이름이 다른 칸)
PAGE: Callable[[int, int], dict[str, int]] = lambda page, size: {"page": page, "limit": size}  # noqa: E731
OFFSET: Callable[[int, int], dict[str, int]] = lambda page, size: {  # noqa: E731
    "offset": (page - 1) * size,
    "limit": size,
}
LISTS: list[tuple[str, Any, str, str, Any, dict[str, Any]]] = [
    ("/admin/users", sorts.AdminUserSort, "user_id", "limit", PAGE, {"email": None}),
    ("/admin/trips", sorts.AdminTripSort, "trip_id", "limit", PAGE, {}),
    ("/admin/pois", sorts.AdminPoiSort, "attachment_id", "limit", PAGE, {"feature_label": None}),
    ("/admin/files", sorts.AdminFileSort, "attachment_id", "limit", PAGE, {}),
    (
        "/admin/feature-requests",
        sorts.AdminFeatureRequestSort,
        "request_id",
        "limit",
        PAGE,
        {},
    ),
    (
        "/admin/feature-reference-reconciliations",
        sorts.AdminReconciliationSort,
        "event_id",
        "limit",
        PAGE,
        {},
    ),
    (
        "/admin/notice-plans",
        sorts.AdminNoticePlanSort,
        "notice_plan_id",
        "limit",
        OFFSET,
        {"updated_at": None},
    ),
    ("/admin/emails", sorts.AdminEmailSort, "email_id", "limit", None, {}),
    ("/admin/audit", sorts.AdminAuditSort, "log_id", "limit", None, {}),
    ("/admin/audit/location", sorts.AdminLocationAuditSort, "log_id", "limit", None, {}),
    (
        "/admin/mcp-tokens",
        sorts.AdminMcpTokenSort,
        "token_id",
        "limit",
        None,
        {"status": None},
    ),
    (
        "/admin/dsr",
        sorts.AdminDsrSort,
        "request_id",
        "page_size",
        None,
        {"requester": "requester_email_masked"},
    ),
    (
        "/admin/incidents",
        sorts.AdminIncidentSort,
        "incident_id",
        "page_size",
        None,
        {"severity": lambda row: SEVERITY(row["severity"])},
    ),
    (
        "/admin/moderation/reports",
        sorts.AdminReportSort,
        "report_id",
        "page_size",
        None,
        {},
    ),
    (
        "/admin/retention/runs",
        sorts.AdminRetentionRunSort,
        "run_id",
        "page_size",
        None,
        {},
    ),
]


def _assert_sorted(
    rows: list[dict[str, Any]], *, field: Any, row_id: str, descending: bool, label: Any
) -> None:
    def value(row: dict[str, Any]) -> Any:
        return field(row) if callable(field) else row[field]

    present = [row for row in rows if value(row) is not None]
    # 값이 없는 행은 방향과 상관없이 맨 뒤다.
    assert rows[: len(present)] == present, label
    keys = [(value(row), row[row_id]) for row in present]
    assert keys == sorted(keys, reverse=descending), label
    empty = [row[row_id] for row in rows[len(present) :]]
    assert empty == sorted(empty, reverse=descending), label


async def test_lists_sort_whole_result_and_page_without_gaps(
    client: Any, session_factory: Any, auth_cookies: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    # 목록과 정렬 이름을 모두 돌므로 요청이 많다.
    monkeypatch.setattr(settings, "pinvi_rate_limit_authenticated_per_minute", 100_000)
    admin = await _staff(session_factory)
    cookies = auth_cookies(str(admin))
    assert (await client.get("/admin/users", cookies=cookies)).status_code == 200
    await _seed(session_factory, admin)

    async def fetch(path: str, params: dict[str, Any]) -> list[dict[str, Any]]:
        response = await client.get(path, params=params, cookies=cookies)
        assert response.status_code == 200, (path, params, response.text)
        return _items(response.json()["data"])

    for path, names, row_id, size_key, paging, fields in LISTS:
        choices: list[tuple[str | None, str]] = [(None, "asc")]
        choices += [(name, order) for name in get_args(names) for order in ("asc", "desc")]
        for name, order in choices:
            label = (path, name, order)
            query = {} if name is None else {"sort": name, "order": order}
            rows = await fetch(path, {**query, size_key: 100})
            ids = [row[row_id] for row in rows]
            assert len(ids) >= ROWS, label
            assert len(set(ids)) == len(ids), label
            if paging is None:
                # 쪽이 없는 목록은 줄 수를 줄이면 같은 차례의 앞부분이다.
                for size in (1, 3, 5):
                    part = await fetch(path, {**query, size_key: size})
                    assert [row[row_id] for row in part] == ids[:size], label
            else:
                paged: list[Any] = []
                for page in range(1, len(ids) // 3 + 2):
                    paged += [
                        row[row_id] for row in await fetch(path, {**query, **paging(page, 3)})
                    ]
                assert paged == ids, label
            field = fields.get(name, name) if name else None
            if field is not None:
                _assert_sorted(
                    rows, field=field, row_id=row_id, descending=order == "desc", label=label
                )

        for bad in ({"sort": "no_such_column"}, {"sort": get_args(names)[0], "order": "up"}):
            response = await client.get(path, params=bad, cookies=cookies)
            assert response.status_code == 422, (path, bad, response.text)


async def test_poi_name_sort_matches_the_shown_name(
    client: Any, session_factory: Any, auth_cookies: Any
) -> None:
    admin = await _staff(session_factory)
    cookies = auth_cookies(str(admin))
    assert (await client.get("/admin/users", cookies=cookies)).status_code == 200
    await _seed(session_factory, admin)
    response = await client.get(
        "/admin/pois", params={"sort": "feature_label", "limit": 100}, cookies=cookies
    )
    shown = [row["feature_label"] or row["feature_id"] for row in _items(response.json()["data"])]
    assert shown == sorted(shown)
    assert set(shown) == {"feature-a", "feature-b"}


async def test_abuse_lists_sort_independently(
    client: Any, session_factory: Any, auth_cookies: Any
) -> None:
    admin = await _staff(session_factory)
    cookies = auth_cookies(str(admin))
    assert (await client.get("/admin/users", cookies=cookies)).status_code == 200
    await _seed(session_factory, admin)
    parts: list[tuple[str, str, Any, str, dict[str, Any]]] = [
        (
            "bucket",
            "buckets",
            sorts.AdminBucketSort,
            "bucket_hash_prefix",
            {"bucket": "bucket_hash_prefix"},
        ),
        ("suspicious", "suspicious", sorts.AdminSuspiciousSort, "bucket_hash_prefix", {}),
        ("override", "overrides", sorts.AdminOverrideSort, "override_id", {}),
    ]
    for prefix, key, names, row_id, fields in parts:
        for name in get_args(names):
            for order in ("asc", "desc"):
                query = {f"{prefix}_sort": name, f"{prefix}_order": order}
                results = []
                for size in (200, 3):
                    response = await client.get(
                        "/admin/abuse", params={**query, "page_size": size}, cookies=cookies
                    )
                    assert response.status_code == 200, response.text
                    rows = response.json()["data"][key]
                    results.append([row.get("bucket", row) for row in rows])
                full, part = results
                assert len(full) >= 3
                assert [row[row_id] for row in full][:3] == [row[row_id] for row in part]
                field = fields.get(name, name)
                if field is not None:
                    _assert_sorted(
                        full,
                        field=field,
                        row_id=row_id,
                        descending=order == "desc",
                        label=(key, name, order),
                    )
        response = await client.get("/admin/abuse", params={f"{prefix}_sort": "x"}, cookies=cookies)
        assert response.status_code == 422
