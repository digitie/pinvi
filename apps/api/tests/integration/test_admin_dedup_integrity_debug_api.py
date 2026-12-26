"""Admin dedup/integrity/debug ops proxy 통합 테스트 (T-212)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import select

from app.clients.kor_travel_map import KorTravelMapUnavailable
from app.clients.kor_travel_map_admin import get_kor_travel_map_admin_client
from app.main import app
from app.models.attachment import CuratedPlanAttachment
from app.models.audit import AdminAuditLog
from app.models.curated_plan import CuratedPlanPoi, CuratedTripPlan
from app.models.data_integrity import DataIntegrityViolation
from app.models.poi import TripDayPoi
from app.models.trip import Trip
from app.models.trip_day import TripDay
from app.models.user import User
from app.services.admin_app_integrity import (
    list_pinvi_app_integrity_issue_page,
    produce_pinvi_app_integrity_violations,
)

pytestmark = pytest.mark.asyncio


async def _create_user(
    session_factory: Any,
    *,
    email: str,
    roles: list[str] | None = None,
) -> uuid.UUID:
    async with session_factory() as db:
        user = User(
            email=email,
            password_hash="x",
            status="active",
            roles=roles or ["user"],
            email_verified_at=datetime.now(UTC),
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return user.user_id


def _dedup_item() -> dict[str, Any]:
    return {
        "review_id": "dedup-1",
        "status": "pending",
        "total_score": 88,
        "name_score": 90,
        "spatial_score": 80,
        "category_score": 95,
        "distance_m": 12.5,
        "feature_a": {
            "feature_id": "f_a",
            "name": "해운대 카페",
            "kind": "place",
            "category": "01010100",
            "lon": 129.1,
            "lat": 35.1,
            "provider": "kma",
            "dataset_key": "places",
        },
        "feature_b": {
            "feature_id": "f_b",
            "name": "해운대 까페",
            "kind": "place",
            "category": "01010100",
            "lon": 129.1001,
            "lat": 35.1001,
            "provider": "visitkorea",
            "dataset_key": "places",
        },
        "created_at": "2026-06-12T00:00:00+09:00",
    }


def _issue_item() -> dict[str, Any]:
    return {
        "issue_id": "iss-1",
        "violation_type": "missing_coord",
        "severity": "error",
        "message": "좌표 없음",
        "payload": {"field": "coord"},
        "status": "open",
        "detected_at": "2026-06-12T00:00:00+09:00",
        "provider": "kma",
        "dataset_key": "places",
        "feature_id": "f_a",
        "source_record_key": "kma:places:1",
        "resolved_at": None,
    }


class _FakeOpsClient:
    def __init__(self) -> None:
        self.dedup_kwargs: dict[str, Any] | None = None
        self.issue_kwargs: dict[str, Any] | None = None
        self.report_kwargs: dict[str, Any] | None = None
        self.system_log_kwargs: dict[str, Any] | None = None
        self.api_log_kwargs: dict[str, Any] | None = None
        self.decision_args: tuple[str, dict[str, Any]] | None = None
        self.issue_action_args: tuple[str, dict[str, Any]] | None = None

    async def list_dedup_reviews(self, **kwargs: Any) -> dict[str, Any]:
        self.dedup_kwargs = kwargs
        return {
            "data": {"items": [_dedup_item()]},
            "meta": {"page": {"next_cursor": "dedup-next"}},
        }

    async def decide_dedup_review(self, review_id: str, **kwargs: Any) -> dict[str, Any]:
        self.decision_args = (review_id, kwargs)
        return {
            "review_id": review_id,
            "decision": kwargs["decision"],
            "changed": True,
            "master_feature_id": kwargs.get("master_feature_id"),
            "loser_feature_id": "f_b",
            "merge_id": "merge-1",
            "source_links_moved": 2,
            "source_links_dropped": 0,
        }

    async def list_integrity_issues(self, **kwargs: Any) -> dict[str, Any]:
        self.issue_kwargs = kwargs
        return {
            "data": {"items": [_issue_item()]},
            "meta": {"page": {"next_cursor": "issue-next"}},
        }

    async def patch_admin_issue(self, issue_id: str, **kwargs: Any) -> dict[str, Any]:
        self.issue_action_args = (issue_id, kwargs)
        issue = _issue_item()
        issue["status"] = "resolved"
        issue["resolved_at"] = "2026-06-12T00:03:00+09:00"
        return {"data": {"issue": issue}, "meta": {}}

    async def list_consistency_reports(self, **kwargs: Any) -> dict[str, Any]:
        self.report_kwargs = kwargs
        return {
            "data": {
                "items": [
                    {
                        "report_id": "rep-1",
                        "batch_id": "batch-1",
                        "started_at": "2026-06-12T00:00:00+09:00",
                        "finished_at": None,
                        "severity_max": "WARN",
                        "cases": [{"name": "coverage"}],
                        "summary": {"issues": 1},
                    }
                ]
            },
            "meta": {"page": {"next_cursor": "report-next"}},
        }

    async def relay_ops_logs(self, **kwargs: Any) -> dict[str, Any]:
        self.system_log_kwargs = kwargs
        return {
            "data": {
                "items": [
                    {
                        "log_id": "log-1",
                        "source": "system",
                        "level": "ERROR",
                        "at": "2026-06-12T00:00:00+09:00",
                        "app": "map",
                        "logger": "kortravelmap.api",
                        "event": "provider.timeout",
                        "message": "provider timeout",
                        "detail": {"provider": "kma"},
                        "request_id": kwargs.get("request_id") or "req-1",
                        # Map이 더 새 common이면 모르는 필드가 올 수 있다 — 중계는 버린다.
                        "future_field": 1,
                    }
                ]
            },
            "meta": {"page": {"page_size": 50, "next_cursor": "log-next"}},
        }

    async def relay_ops_inbound(self, **kwargs: Any) -> dict[str, Any]:
        self.api_log_kwargs = kwargs
        return {
            "data": {
                "items": [
                    {
                        "request_log_id": "api-1",
                        "request_id": kwargs.get("request_id") or "req-1",
                        "at": "2026-06-12T00:00:00+09:00",
                        "method": "GET",
                        "route": "/v1/features",
                        "status": 503,
                        "duration_ms": 1200,
                        "error_code": "UPSTREAM_TIMEOUT",
                    }
                ]
            },
            "meta": {"page": {"page_size": 50, "next_cursor": None}},
        }


def _override(fake: Any) -> None:
    app.dependency_overrides[get_kor_travel_map_admin_client] = lambda: fake


def _clear() -> None:
    app.dependency_overrides.pop(get_kor_travel_map_admin_client, None)


async def test_admin_dedup_review_proxies_filters(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    admin_id = await _create_user(
        session_factory, email="admin-dedup@example.com", roles=["user", "operator"]
    )
    fake = _FakeOpsClient()
    _override(fake)
    try:
        resp = await client.get(
            "/admin/dedup-review",
            params=[
                ("status", "pending"),
                ("provider", "kma"),
                ("dataset_key", "places"),
                ("min_score", "70"),
                ("q", "해운대"),
                ("page_size", "20"),
            ],
            cookies=auth_cookies(str(admin_id)),
        )
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["items"][0]["review_id"] == "dedup-1"
    assert data["next_cursor"] == "dedup-next"
    assert fake.dedup_kwargs is not None
    assert fake.dedup_kwargs["statuses"] == ["pending"]
    assert fake.dedup_kwargs["providers"] == ["kma"]
    assert fake.dedup_kwargs["dataset_keys"] == ["places"]
    assert fake.dedup_kwargs["min_score"] == 70
    assert fake.dedup_kwargs["q"] == "해운대"


async def test_admin_dedup_verdict_proxies_decision_and_writes_audit(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    admin_id = await _create_user(
        session_factory, email="admin-dedup-verdict@example.com", roles=["user", "admin"]
    )
    request_id = uuid.uuid4()
    fake = _FakeOpsClient()
    _override(fake)
    try:
        resp = await client.post(
            "/admin/dedup-review/dedup-1/verdict",
            json={
                "decision": "merged",
                "master_feature_id": "f_a",
                "access_reason": "중복 후보 병합",
                "kor_travel_map_reason": "동일 장소 확인",
            },
            headers={"X-Request-Id": str(request_id)},
            cookies=auth_cookies(str(admin_id)),
        )
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["decision"] == "merged"
    assert data["master_feature_id"] == "f_a"
    assert fake.decision_args is not None
    assert fake.decision_args[0] == "dedup-1"
    assert fake.decision_args[1] == {
        "decision": "merged",
        "decision_reason": "동일 장소 확인",
        "master_feature_id": "f_a",
        "idempotency_key": fake.decision_args[1]["idempotency_key"],
    }

    async with session_factory() as db:
        audit = await db.scalar(select(AdminAuditLog).where(AdminAuditLog.request_id == request_id))

    assert audit is not None
    assert audit.actor_user_id == admin_id
    assert audit.action == "dedup_review.decide"
    assert audit.resource_type == "dedup_review"
    assert audit.resource_id == "dedup-1"
    assert audit.access_reason == "중복 후보 병합"
    assert audit.after_state == {
        "command_id": fake.decision_args[1]["idempotency_key"],
        "decision": "merged",
        "changed": True,
        "master_feature_id": "f_a",
        "loser_feature_id": "f_b",
        "merge_id": "merge-1",
    }


async def test_admin_dedup_verdict_requires_master_for_merge(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    admin_id = await _create_user(
        session_factory, email="admin-dedup-verdict-invalid@example.com", roles=["user", "admin"]
    )
    fake = _FakeOpsClient()
    _override(fake)
    try:
        resp = await client.post(
            "/admin/dedup-review/dedup-1/verdict",
            json={"decision": "merged", "access_reason": "중복 후보 병합"},
            cookies=auth_cookies(str(admin_id)),
        )
    finally:
        _clear()
    assert resp.status_code == 422
    assert fake.decision_args is None


async def test_admin_integrity_routes_proxy_issues_and_reports(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    admin_id = await _create_user(
        session_factory, email="admin-integrity@example.com", roles=["user", "admin"]
    )
    fake = _FakeOpsClient()
    _override(fake)
    try:
        issues = await client.get(
            "/admin/integrity/issues",
            params={"status": "open", "severity": "error", "provider": "kma"},
            cookies=auth_cookies(str(admin_id)),
        )
        reports = await client.get(
            "/admin/integrity/reports",
            params={"severity_max": "WARN"},
            cookies=auth_cookies(str(admin_id)),
        )
    finally:
        _clear()

    assert issues.status_code == 200, issues.text
    assert reports.status_code == 200, reports.text
    assert issues.json()["data"]["items"][0]["issue_id"] == "iss-1"
    assert issues.json()["data"]["items"][0]["source"] == "kor_travel_map"
    assert reports.json()["data"]["items"][0]["report_id"] == "rep-1"
    assert fake.issue_kwargs is not None
    assert fake.issue_kwargs["status_filter"] == "open"
    assert fake.issue_kwargs["severity"] == "error"
    assert fake.issue_kwargs["provider"] == "kma"
    assert fake.report_kwargs == {
        "severity_max": "WARN",
        "page_size": 50,
        "cursor": None,
        "sort": None,
        "order": "asc",
    }


async def test_admin_integrity_pinvi_app_source_lists_known_violations(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    admin_id = await _create_user(
        session_factory, email="admin-integrity-app@example.com", roles=["user", "admin"]
    )
    trip_id = uuid.uuid4()
    broken_poi_id = uuid.uuid4()
    invalid_marker_poi_id = uuid.uuid4()
    deleted_poi_id = uuid.uuid4()
    curated_plan_id = uuid.uuid4()
    curated_poi_id = uuid.uuid4()
    now = datetime.now(UTC)
    async with session_factory() as db:
        db.add(
            Trip(
                trip_id=trip_id,
                owner_user_id=admin_id,
                title="정합성 테스트 여행",
                status="planned",
            )
        )
        await db.flush()
        db.add(TripDay(trip_id=trip_id, day_index=1))
        await db.flush()
        db.add_all(
            [
                TripDayPoi(
                    attachment_id=broken_poi_id,
                    trip_id=trip_id,
                    day_index=1,
                    sort_order="a0",
                    feature_id="feature-broken",
                    feature_link_broken_at=now,
                    added_by_user_id=admin_id,
                ),
                TripDayPoi(
                    attachment_id=invalid_marker_poi_id,
                    trip_id=trip_id,
                    day_index=1,
                    sort_order="a1",
                    feature_id="feature-invalid-marker",
                    custom_marker_color="P-99",
                    added_by_user_id=admin_id,
                ),
                TripDayPoi(
                    attachment_id=deleted_poi_id,
                    trip_id=trip_id,
                    day_index=1,
                    sort_order="a2",
                    feature_id="feature-deleted",
                    deleted_at=now,
                    added_by_user_id=admin_id,
                ),
                CuratedTripPlan(
                    curated_plan_id=curated_plan_id,
                    slug=f"integrity-{uuid.uuid4().hex[:8]}",
                    title="정합성 테스트 큐레이션",
                    category="recommended",
                    source_system="kor-travel-map",
                    source_curated_feature_id="curated-feature-plan",
                    created_by_admin_id=admin_id,
                    updated_by_admin_id=admin_id,
                ),
                DataIntegrityViolation(
                    rule_key="manual_quota_orphan",
                    entity_kind="user_quota",
                    entity_id=str(admin_id),
                    severity="critical",
                    message="사용자 quota override 점검 필요",
                    details={"feature_id": "feature-persisted", "quota_scope": "trip"},
                    detected_at=now,
                ),
            ]
        )
        await db.flush()
        db.add_all(
            [
                CuratedPlanPoi(
                    curated_poi_id=curated_poi_id,
                    curated_plan_id=curated_plan_id,
                    day_index=1,
                    sort_order="a0",
                    feature_id="feature-curated",
                    source_curated_feature_id="curated-feature-other",
                    source_curated_feature_item_id="curated-item-1",
                ),
                CuratedPlanAttachment(
                    trip_poi_id=deleted_poi_id,
                    bucket="pinvi-test",
                    storage_key="integrity/deleted-poi.jpg",
                    original_filename="deleted-poi.jpg",
                    content_type="image/jpeg",
                    byte_size=1024,
                    uploaded_by_user_id=admin_id,
                ),
            ]
        )
        await db.commit()

    fake = _FakeOpsClient()
    _override(fake)
    try:
        resp = await client.get(
            "/admin/integrity/issues",
            params={"source": "pinvi_app", "status": "open", "page_size": "20"},
            cookies=auth_cookies(str(admin_id)),
        )
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    items = resp.json()["data"]["items"]
    assert {item["source"] for item in items} == {"pinvi_app"}
    assert {item["violation_type"] for item in items} >= {
        "manual_quota_orphan",
        "broken_poi_feature_link",
        "invalid_trip_day_poi_marker_color",
        "curated_import_source_drift",
        "active_attachment_deleted_target",
    }
    assert any(item["feature_id"] == "feature-broken" for item in items)
    assert fake.issue_kwargs is None


async def test_admin_integrity_source_all_reserves_upstream_page_capacity(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    admin_id = await _create_user(
        session_factory, email="admin-integrity-all@example.com", roles=["user", "admin"]
    )
    now = datetime.now(UTC)
    async with session_factory() as db:
        db.add_all(
            [
                DataIntegrityViolation(
                    rule_key="app_issue_one",
                    entity_kind="test_entity",
                    entity_id=f"one:{admin_id}",
                    severity="warning",
                    message="첫 번째 앱 issue",
                    details={"feature_id": "feature-app-one"},
                    detected_at=now,
                ),
                DataIntegrityViolation(
                    rule_key="app_issue_two",
                    entity_kind="test_entity",
                    entity_id=f"two:{admin_id}",
                    severity="warning",
                    message="두 번째 앱 issue",
                    details={"feature_id": "feature-app-two"},
                    detected_at=now - timedelta(minutes=1),
                ),
            ]
        )
        await db.commit()

    fake = _FakeOpsClient()
    _override(fake)
    try:
        resp = await client.get(
            "/admin/integrity/issues",
            params={"source": "all", "status": "open", "page_size": "2"},
            cookies=auth_cookies(str(admin_id)),
        )
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert {item["source"] for item in data["items"]} == {"pinvi_app", "kor_travel_map"}
    assert data["next_cursor"]
    assert fake.issue_kwargs is not None
    assert fake.issue_kwargs["page_size"] == 1
    assert fake.issue_kwargs["cursor"] is None


async def test_admin_integrity_pinvi_app_source_paginates_with_cursor(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    admin_id = await _create_user(
        session_factory, email="admin-integrity-app-cursor@example.com", roles=["user", "admin"]
    )
    now = datetime.now(UTC)
    async with session_factory() as db:
        db.add_all(
            [
                DataIntegrityViolation(
                    rule_key="cursor_issue_one",
                    entity_kind="cursor_entity",
                    entity_id=f"one:{admin_id}",
                    severity="warning",
                    message="cursor one",
                    details={},
                    detected_at=now,
                ),
                DataIntegrityViolation(
                    rule_key="cursor_issue_two",
                    entity_kind="cursor_entity",
                    entity_id=f"two:{admin_id}",
                    severity="warning",
                    message="cursor two",
                    details={},
                    detected_at=now - timedelta(minutes=1),
                ),
            ]
        )
        await db.commit()

    fake = _FakeOpsClient()
    _override(fake)
    try:
        first = await client.get(
            "/admin/integrity/issues",
            params={"source": "pinvi_app", "status": "open", "page_size": "1"},
            cookies=auth_cookies(str(admin_id)),
        )
        assert first.status_code == 200, first.text
        first_data = first.json()["data"]
        assert first_data["next_cursor"]
        second = await client.get(
            "/admin/integrity/issues",
            params={
                "source": "pinvi_app",
                "status": "open",
                "page_size": "1",
                "cursor": first_data["next_cursor"],
            },
            cookies=auth_cookies(str(admin_id)),
        )
        assert second.status_code == 200, second.text
    finally:
        _clear()
    assert fake.issue_kwargs is None
    assert second.json()["data"]["items"][0]["issue_id"] != first_data["items"][0]["issue_id"]


async def test_admin_integrity_kor_travel_map_source_accepts_composite_cursor(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    admin_id = await _create_user(
        session_factory,
        email="admin-integrity-upstream-composite-cursor@example.com",
        roles=["user", "admin"],
    )
    fake = _FakeOpsClient()
    _override(fake)
    try:
        first = await client.get(
            "/admin/integrity/issues",
            params={"source": "all", "status": "open", "page_size": "2"},
            cookies=auth_cookies(str(admin_id)),
        )
        assert first.status_code == 200, first.text
        composite_cursor = first.json()["data"]["next_cursor"]
        assert composite_cursor

        second = await client.get(
            "/admin/integrity/issues",
            params={
                "source": "kor_travel_map",
                "status": "open",
                "page_size": "5",
                "cursor": composite_cursor,
            },
            cookies=auth_cookies(str(admin_id)),
        )
        assert second.status_code == 200, second.text
    finally:
        _clear()

    assert fake.issue_kwargs is not None
    assert fake.issue_kwargs["page_size"] == 5
    assert fake.issue_kwargs["cursor"] == "issue-next"


async def test_pinvi_app_integrity_producer_upserts_active_violation(
    session_factory: Any,
) -> None:
    owner_id = await _create_user(
        session_factory, email="integrity-producer@example.com", roles=["user", "admin"]
    )
    trip_id = uuid.uuid4()
    poi_id = uuid.uuid4()
    now = datetime.now(UTC)
    async with session_factory() as db:
        db.add(Trip(trip_id=trip_id, owner_user_id=owner_id, title="producer", status="planned"))
        await db.flush()
        db.add(TripDay(trip_id=trip_id, day_index=1))
        await db.flush()
        db.add(
            TripDayPoi(
                attachment_id=poi_id,
                trip_id=trip_id,
                day_index=1,
                sort_order="a0",
                feature_id="feature-producer",
                feature_link_broken_at=now,
                added_by_user_id=owner_id,
            )
        )
        await db.flush()

        assert await produce_pinvi_app_integrity_violations(db, limit=10) == 1
        assert await produce_pinvi_app_integrity_violations(db, limit=10) == 1

        rows = (
            await db.scalars(
                select(DataIntegrityViolation).where(
                    DataIntegrityViolation.rule_key == "broken_poi_feature_link",
                    DataIntegrityViolation.entity_kind == "trip_day_pois",
                    DataIntegrityViolation.entity_id == str(poi_id),
                )
            )
        ).all()

    assert len(rows) == 1
    assert rows[0].details["feature_id"] == "feature-producer"


async def _list_app_integrity_page(db: Any, *, page_size: int, cursor: str | None) -> Any:
    return await list_pinvi_app_integrity_issue_page(
        db,
        status_filter="open",
        severity=None,
        violation_type=None,
        provider=None,
        dataset_key=None,
        feature_id=None,
        page_size=page_size,
        cursor=cursor,
    )


async def test_pinvi_app_integrity_pagination_survives_persisted_overlap(
    session_factory: Any,
) -> None:
    """#345: reading after the producer persists rows that the read-side rules also
    recompute must still paginate every issue.

    Dedup of the persisted/recomputed overlap must not consume the ``has_more`` probe
    and silently drop the tail. Before the fix, page 1 returned only the two persisted
    issues with ``next_cursor=None``, dropping the recompute-only third issue.
    """
    owner_id = await _create_user(
        session_factory, email="integrity-overlap@example.com", roles=["user", "admin"]
    )
    trip_id = uuid.uuid4()
    poi_a = uuid.uuid4()
    poi_b = uuid.uuid4()
    poi_c = uuid.uuid4()
    now = datetime.now(UTC)
    async with session_factory() as db:
        db.add(Trip(trip_id=trip_id, owner_user_id=owner_id, title="overlap", status="planned"))
        await db.flush()
        db.add(TripDay(trip_id=trip_id, day_index=1))
        await db.flush()
        db.add_all(
            [
                TripDayPoi(
                    attachment_id=poi_a,
                    trip_id=trip_id,
                    day_index=1,
                    sort_order="a0",
                    feature_id="feature-overlap-a",
                    feature_link_broken_at=now,
                    added_by_user_id=owner_id,
                ),
                TripDayPoi(
                    attachment_id=poi_b,
                    trip_id=trip_id,
                    day_index=1,
                    sort_order="a1",
                    feature_id="feature-overlap-b",
                    feature_link_broken_at=now - timedelta(minutes=2),
                    added_by_user_id=owner_id,
                ),
            ]
        )
        await db.flush()
        # Producer persists the two issues known at this point.
        assert await produce_pinvi_app_integrity_violations(db, limit=10) == 2
        # A third issue appears AFTER the producer ran: poi_a/poi_b now exist both
        # persisted and recomputed (overlap), while poi_c exists only as a recomputed
        # rule row. Its detected_at sits between poi_a and poi_b so the recompute probe
        # would otherwise be spent on a duplicate of poi_a.
        db.add(
            TripDayPoi(
                attachment_id=poi_c,
                trip_id=trip_id,
                day_index=1,
                sort_order="a2",
                feature_id="feature-overlap-c",
                feature_link_broken_at=now - timedelta(minutes=1),
                added_by_user_id=owner_id,
            )
        )
        await db.commit()

    async with session_factory() as db:
        first = await _list_app_integrity_page(db, page_size=2, cursor=None)
        assert first.next_cursor is not None, "tail issue would be dropped without a next page"
        second = await _list_app_integrity_page(db, page_size=2, cursor=first.next_cursor)

    assert len(first.items) == 2
    seen = {item.source_record_key for item in [*first.items, *second.items]}
    assert seen == {
        f"trip_day_pois:{poi_a}",
        f"trip_day_pois:{poi_b}",
        f"trip_day_pois:{poi_c}",
    }


async def test_pinvi_app_integrity_pagination_stable_on_detected_at_ties(
    session_factory: Any,
) -> None:
    """#346: rows sharing ``detected_at`` must paginate in a deterministic order so no
    issue is skipped or duplicated across re-scanned offset pages."""
    owner_id = await _create_user(
        session_factory, email="integrity-ties@example.com", roles=["user", "admin"]
    )
    now = datetime.now(UTC)
    async with session_factory() as db:
        db.add_all(
            [
                DataIntegrityViolation(
                    rule_key="tie_rule",
                    entity_kind="tie_entity",
                    entity_id=f"{idx}:{owner_id}",
                    severity="warning",
                    message=f"tie {idx}",
                    details={},
                    detected_at=now,
                )
                for idx in range(4)
            ]
        )
        await db.commit()

    async with session_factory() as db:
        first = await _list_app_integrity_page(db, page_size=2, cursor=None)
        assert first.next_cursor is not None
        second = await _list_app_integrity_page(db, page_size=2, cursor=first.next_cursor)
        # Re-fetch page 1 to confirm the order is stable across requests.
        first_again = await _list_app_integrity_page(db, page_size=2, cursor=None)

    first_ids = [item.issue_id for item in first.items]
    second_ids = [item.issue_id for item in second.items]
    assert [item.issue_id for item in first_again.items] == first_ids
    assert len(first_ids) == 2
    assert len(second_ids) == 2
    assert set(first_ids).isdisjoint(second_ids)
    assert len(set(first_ids) | set(second_ids)) == 4


async def test_admin_integrity_issue_action_proxies_and_writes_audit(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    admin_id = await _create_user(
        session_factory, email="admin-integrity-action@example.com", roles=["user", "admin"]
    )
    request_id = uuid.uuid4()
    fake = _FakeOpsClient()
    _override(fake)
    try:
        resp = await client.post(
            "/admin/integrity/issues/iss-1/action",
            json={
                "action": "resolve",
                "access_reason": "운영자가 원천 데이터를 확인함",
                "kor_travel_map_reason": "source verified",
            },
            headers={"X-Request-Id": str(request_id)},
            cookies=auth_cookies(str(admin_id)),
        )
    finally:
        _clear()

    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["action"] == "resolve"
    assert data["issue"]["issue_id"] == "iss-1"
    assert data["issue"]["status"] == "resolved"
    assert fake.issue_action_args == (
        "iss-1",
        {
            "action": "resolve",
            "reason": "source verified",
            "operator": "pinvi-admin",
        },
    )

    async with session_factory() as db:
        audit = await db.scalar(select(AdminAuditLog).where(AdminAuditLog.request_id == request_id))

    assert audit is not None
    assert audit.actor_user_id == admin_id
    assert audit.action == "integrity_issue.action"
    assert audit.resource_type == "integrity_issue"
    assert audit.resource_id == "iss-1"
    assert audit.access_reason == "운영자가 원천 데이터를 확인함"
    assert audit.after_state == {
        "action": "resolve",
        "status": "resolved",
        "feature_id": "f_a",
        "provider": "kma",
        "dataset_key": "places",
        "violation_type": "missing_coord",
    }


async def test_admin_integrity_pinvi_app_issue_action_is_read_only(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    admin_id = await _create_user(
        session_factory, email="admin-integrity-action-app@example.com", roles=["user", "admin"]
    )
    fake = _FakeOpsClient()
    _override(fake)
    try:
        resp = await client.post(
            "/admin/integrity/issues/pinvi_app:broken_poi_feature_link:poi-1/action",
            json={"action": "resolve", "access_reason": "운영자가 앱 정합성 issue를 확인함"},
            cookies=auth_cookies(str(admin_id)),
        )
    finally:
        _clear()

    assert resp.status_code == 409, resp.text
    assert resp.json()["error"]["code"] == "PINVI_APP_INTEGRITY_ACTION_UNSUPPORTED"
    assert fake.issue_action_args is None


async def test_admin_ops_map_relays_common_logs_and_inbound(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    """`{ops}/map/*`는 Map 공용 `{ops}` 응답을 공용 모양 그대로 중계한다(common ops-console-parity §2.5)."""
    admin_id = await _create_user(
        session_factory, email="admin-debug@example.com", roles=["user", "operator"]
    )
    fake = _FakeOpsClient()
    _override(fake)
    try:
        system_logs = await client.get(
            "/admin/ops/map/logs",
            params={"min_level": "ERROR", "q": "kortravelmap.api", "request_id": "req-1"},
            cookies=auth_cookies(str(admin_id)),
        )
        first_kwargs = dict(fake.system_log_kwargs or {})
        api_logs = await client.get(
            "/admin/ops/map/calls/inbound",
            params={
                "method": "get",
                "min_status": "500",
                "route": "/v1/features",
                "request_id": "req-1",
            },
            cookies=auth_cookies(str(admin_id)),
        )
        retired = await client.get(
            "/admin/ops/map/logs",
            params={"source": "api", "level": "error"},
            cookies=auth_cookies(str(admin_id)),
        )
    finally:
        _clear()

    assert system_logs.status_code == 200, system_logs.text
    log = system_logs.json()["data"]["items"][0]
    assert log["log_id"] == "log-1"
    assert log["logger"] == "kortravelmap.api"
    assert "future_field" not in log
    assert system_logs.json()["meta"]["page"]["next_cursor"] == "log-next"
    assert first_kwargs == {
        "min_level": "ERROR",
        "q": "kortravelmap.api",
        "request_id": "req-1",
        "page_size": 50,
        "cursor": None,
    }
    assert api_logs.status_code == 200, api_logs.text
    assert api_logs.json()["data"]["items"][0]["status"] == 503
    assert api_logs.json()["meta"]["page"]["next_cursor"] is None
    assert fake.api_log_kwargs is not None
    assert fake.api_log_kwargs["method"] == "GET"
    assert fake.api_log_kwargs["min_status"] == 500
    assert fake.api_log_kwargs["route"] == "/v1/features"
    # 옛 정확 필터(source=logger·level)는 받지 않는다 — logger는 `q`가 덮는다.
    assert retired.status_code == 200
    assert fake.system_log_kwargs["q"] is None


@pytest.mark.parametrize("role", ["admin", "operator"])
async def test_admin_ops_map_relay_follows_the_action_record_rule(
    client: Any, session_factory: Any, auth_cookies: Any, role: str
) -> None:
    """Map이 계정을 그대로 주더라도 운영자에게는 다른 계정이 보이지 않는다."""
    viewer = await _create_user(
        session_factory, email=f"map-relay-{role}@example.com", roles=["user", role]
    )

    class NamingClient(_FakeOpsClient):
        async def relay_ops_logs(self, **kwargs: Any) -> dict[str, Any]:
            payload = await super().relay_ops_logs(**kwargs)
            payload["data"]["items"][0] |= {"actor": "map-account", "detail": {"user_id": "u-1"}}
            return payload

        async def relay_ops_inbound(self, **kwargs: Any) -> dict[str, Any]:
            payload = await super().relay_ops_inbound(**kwargs)
            payload["data"]["items"][0]["actor"] = "map-account"
            return payload

    _override(NamingClient())
    try:
        cookies = auth_cookies(str(viewer))
        logs = await client.get("/admin/ops/map/logs", cookies=cookies)
        inbound = await client.get("/admin/ops/map/calls/inbound", cookies=cookies)
    finally:
        _clear()
    log, request = (r.json()["data"]["items"][0] for r in (logs, inbound))
    shown = role == "admin"
    assert (log["actor"], request["actor"]) == (("map-account",) * 2 if shown else (None, None))
    assert (log["detail"]["user_id"] == "u-1") is shown


async def test_admin_ops_map_relay_failures_are_problem_json(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    operator_id = await _create_user(
        session_factory, email="map-relay-fail@example.com", roles=["user", "operator"]
    )
    user_id = await _create_user(session_factory, email="map-relay-user@example.com")

    class DownClient(_FakeOpsClient):
        async def relay_ops_logs(self, **kwargs: Any) -> dict[str, Any]:
            raise KorTravelMapUnavailable("Map 관리자 인증을 확인할 수 없습니다.")

        async def relay_ops_inbound(self, **kwargs: Any) -> dict[str, Any]:
            return {"data": {"items": [{"request_log_id": "x"}]}, "meta": {}}

    _override(DownClient())
    try:
        down = await client.get("/admin/ops/map/logs", cookies=auth_cookies(str(operator_id)))
        malformed = await client.get(
            "/admin/ops/map/calls/inbound", cookies=auth_cookies(str(operator_id))
        )
        hidden = await client.get("/admin/ops/map/logs", cookies=auth_cookies(str(user_id)))
    finally:
        _clear()
    for response in (down, malformed):
        assert response.status_code == 503, response.text
        assert response.headers["content-type"].startswith("application/problem+json")
        assert response.json()["code"] == "SOURCE_UNAVAILABLE"
    assert hidden.status_code == 404


async def test_legacy_debug_request_route_is_retired(
    client: Any, session_factory: Any, auth_cookies: Any
) -> None:
    admin_id = await _create_user(
        session_factory, email="retired-debug@example.com", roles=["user", "operator"]
    )
    response = await client.get(
        f"/admin/debug/request/{uuid.uuid4()}", cookies=auth_cookies(str(admin_id))
    )
    assert response.status_code == 404


async def test_non_admin_dedup_route_is_hidden(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    user_id = await _create_user(session_factory, email="plain-dedup@example.com")
    resp = await client.get("/admin/dedup-review", cookies=auth_cookies(str(user_id)))
    assert resp.status_code == 404


async def test_dedup_read_failure_returns_503_without_empty_success(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    operator_id = await _create_user(
        session_factory, email="dedup-read-fail@example.com", roles=["user", "operator"]
    )

    class UnavailableClient(_FakeOpsClient):
        async def list_dedup_reviews(self, **kwargs: Any) -> dict[str, Any]:
            raise KorTravelMapUnavailable("Map 관리자 인증을 확인할 수 없습니다.")

    _override(UnavailableClient())
    try:
        response = await client.get("/admin/dedup-review", cookies=auth_cookies(str(operator_id)))
    finally:
        _clear()
    assert response.status_code == 503, response.text
    assert response.json()["error"]["code"] == "FEATURE_SERVICE_UNAVAILABLE"
    assert "data" not in response.json()


async def test_dedup_verdict_key_is_bound_to_actor_target_and_input(
    client: Any,
    session_factory: Any,
    auth_cookies: Any,
) -> None:
    admin_ids = [
        await _create_user(session_factory, email=f"dedup-replay-{i}@example.com", roles=["admin"])
        for i in range(2)
    ]
    fake = _FakeOpsClient()
    body = {"decision": "rejected", "access_reason": "동일 검토"}
    keys: list[str] = []
    _override(fake)
    try:
        for actor, review_id, payload in [
            (admin_ids[0], "dedup-1", body),
            (admin_ids[0], "dedup-1", body),
            (admin_ids[0], "dedup-1", {**body, "access_reason": "다른 검토"}),
            (admin_ids[0], "dedup-2", body),
            (admin_ids[1], "dedup-1", body),
        ]:
            response = await client.post(
                f"/admin/dedup-review/{review_id}/verdict",
                json=payload,
                cookies=auth_cookies(str(actor)),
            )
            assert response.status_code == 200, response.text
            assert fake.decision_args is not None
            keys.append(fake.decision_args[1]["idempotency_key"])
    finally:
        _clear()
    assert keys[0] == keys[1]
    assert len(set(keys)) == 4
    assert all(uuid.UUID(key).version == 5 for key in keys)


async def test_map_lists_pass_the_chosen_sort_and_reject_unknown_names(
    client: Any, session_factory: Any, auth_cookies: Any
) -> None:
    admin_id = await _create_user(
        session_factory, email="map-sort@pinvi.test", roles=["user", "admin"]
    )
    cookies = auth_cookies(str(admin_id))
    fake = _FakeOpsClient()
    _override(fake)
    try:
        for path, sort, attribute in (
            ("/admin/dedup-review", "distance_m", "dedup_kwargs"),
            ("/admin/integrity/issues", "severity", "issue_kwargs"),
            ("/admin/integrity/reports", "case_count", "report_kwargs"),
        ):
            for query, expected in (
                ({"sort": sort, "order": "desc"}, (sort, "desc")),
                ({"sort": sort}, (sort, "asc")),
            ):
                response = await client.get(path, params=query, cookies=cookies)
                assert response.status_code == 200, response.text
                sent = getattr(fake, attribute)
                assert (sent["sort"], sent["order"]) == expected
            for bad in ({"sort": "payload"}, {"sort": sort, "order": "up"}):
                response = await client.get(path, params=bad, cookies=cookies)
                assert response.status_code == 422, (path, bad)

        response = await client.get(
            "/admin/integrity/issues",
            params={"sort": "severity", "cursor": "pinvi-integrity:e30"},
            cookies=cookies,
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "INVALID_CURSOR"
    finally:
        _clear()
