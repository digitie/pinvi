"""Trip API 통합 테스트 — create / get / list / 낙관적 락 (SPRINT-2 DoD)."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, date, datetime, timedelta

import pytest

pytestmark = pytest.mark.asyncio


async def _create_verified_user(session_factory, email: str) -> str:  # type: ignore[no-untyped-def]
    from app.models.user import User

    async with session_factory() as db:
        user = User(
            email=email,
            status="active",
            email_verified_at=datetime.now(UTC),
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return str(user.user_id)


async def test_create_and_get_trip(client, verified_user, auth_cookies) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)

    resp = await client.post(
        "/trips",
        json={
            "title": "부산 2박 3일",
            "region_hint": "부산",
            "primary_region_code": "26110",
            "visibility": "private",
        },
        cookies=cookies,
    )
    assert resp.status_code == 201, resp.text
    trip = resp.json()["data"]
    assert trip["title"] == "부산 2박 3일"
    assert trip["owner_user_id"] == user_id
    assert trip["primary_region_code"] == "26110"
    assert trip["primary_region_source"] == "manual"
    assert trip["version"] == 1

    trip_id = trip["trip_id"]
    got = await client.get(f"/trips/{trip_id}", cookies=cookies)
    assert got.status_code == 200
    detail = got.json()["data"]
    assert detail["trip"]["trip_id"] == trip_id
    assert detail["trip"]["primary_region_code"] == "26110"
    assert detail["days"] == []
    assert detail["companions"] == []
    assert detail["share_links"] == []
    assert detail["broken_feature_count"] == 0


async def test_list_trips_only_owner(client, verified_user, auth_cookies) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    for i in range(3):
        r = await client.post("/trips", json={"title": f"여행 {i}"}, cookies=cookies)
        assert r.status_code == 201

    resp = await client.get("/trips", cookies=cookies)
    assert resp.status_code == 200
    assert len(resp.json()["data"]) == 3
    assert resp.json()["meta"]["has_more"] is False


async def test_list_trips_bucket_search_and_cursor(client, verified_user, auth_cookies) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    today = date.today()
    fixtures = [
        {
            "title": "지난 부산 여행",
            "region_hint": "부산",
            "start_date": str(today - timedelta(days=10)),
            "end_date": str(today - timedelta(days=8)),
        },
        {
            "title": "부산 여름 여행",
            "region_hint": "부산",
            "start_date": str(today + timedelta(days=2)),
            "end_date": str(today + timedelta(days=4)),
        },
        {
            "title": "서울 주말 여행",
            "region_hint": "서울",
            "start_date": str(today + timedelta(days=8)),
            "end_date": str(today + timedelta(days=10)),
        },
    ]
    for body in fixtures:
        created = await client.post("/trips", json=body, cookies=cookies)
        assert created.status_code == 201, created.text

    past = await client.get("/trips?bucket=past", cookies=cookies)
    assert past.status_code == 200, past.text
    assert [row["title"] for row in past.json()["data"]] == ["지난 부산 여행"]

    future_busan = await client.get("/trips?bucket=future&q=부산", cookies=cookies)
    assert future_busan.status_code == 200, future_busan.text
    assert [row["title"] for row in future_busan.json()["data"]] == ["부산 여름 여행"]

    first = await client.get("/trips?bucket=all&limit=2", cookies=cookies)
    assert first.status_code == 200, first.text
    first_payload = first.json()
    assert len(first_payload["data"]) == 2
    assert first_payload["meta"]["has_more"] is True
    assert first_payload["meta"]["cursor"]

    second = await client.get(
        f"/trips?bucket=all&limit=2&cursor={first_payload['meta']['cursor']}",
        cookies=cookies,
    )
    assert second.status_code == 200, second.text
    second_payload = second.json()
    assert len(second_payload["data"]) == 1
    assert second_payload["meta"]["has_more"] is False
    listed_ids = {row["trip_id"] for row in first_payload["data"] + second_payload["data"]}
    assert len(listed_ids) == 3

    invalid_cursor = await client.get("/trips?cursor=not-a-cursor", cookies=cookies)
    assert invalid_cursor.status_code == 422


async def test_trip_requires_auth(client) -> None:
    resp = await client.post("/trips", json={"title": "익명"})
    assert resp.status_code == 401


async def test_trip_optimistic_lock(client, verified_user, auth_cookies) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post("/trips", json={"title": "원본"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]

    # 올바른 version → 성공
    ok = await client.patch(
        f"/trips/{trip_id}",
        json={"title": "수정본"},
        headers={"If-Match": "1"},
        cookies=cookies,
    )
    assert ok.status_code == 200
    assert ok.json()["data"]["version"] == 2

    # stale version → 409
    conflict = await client.patch(
        f"/trips/{trip_id}",
        json={"title": "다시 수정"},
        headers={"If-Match": "1"},
        cookies=cookies,
    )
    assert conflict.status_code == 409
    assert conflict.json()["error"]["code"] == "VERSION_CONFLICT"
    assert "동시 편집 충돌" in conflict.json()["error"]["message"]


async def test_trip_primary_region_update_and_validation(
    client, verified_user, auth_cookies
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post(
        "/trips",
        json={"title": "지역 여행", "primary_region_code": "11"},
        cookies=cookies,
    )
    assert created.status_code == 201, created.text
    trip = created.json()["data"]
    assert trip["primary_region_code"] == "11"
    assert trip["primary_region_source"] == "manual"

    cleared = await client.patch(
        f"/trips/{trip['trip_id']}",
        json={"primary_region_code": None},
        headers={"If-Match": "1"},
        cookies=cookies,
    )
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["data"]["primary_region_code"] is None
    assert cleared.json()["data"]["primary_region_source"] is None

    invalid = await client.post(
        "/trips",
        json={"title": "잘못된 지역", "primary_region_code": "SEOUL"},
        cookies=cookies,
    )
    assert invalid.status_code == 422


async def test_share_link_uses_web_base_url(
    client,
    verified_user,
    auth_cookies,
    monkeypatch,
) -> None:
    from app.api.v1 import trips as trips_router

    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    monkeypatch.setattr(
        trips_router.settings,
        "pinvi_web_base_url",
        "https://pinvi.example",
    )
    created = await client.post("/trips", json={"title": "공유 여행"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]

    resp = await client.post(
        f"/trips/{trip_id}/share-tokens",
        json={"visibility": "view_only"},
        cookies=cookies,
    )

    assert resp.status_code == 201, resp.text
    share = resp.json()["data"]
    assert share["url"] == f"https://pinvi.example/shared/{trip_id}/{share['token']}"
    assert "app.pinvi.local" not in share["url"]

    detail = await client.get(f"/trips/{trip_id}", cookies=cookies)
    assert detail.status_code == 200, detail.text
    share_link = detail.json()["data"]["share_links"][0]
    assert share_link["share_id"] == share["share_id"]
    assert share_link["visibility"] == "view_only"
    assert "token" not in share_link


async def test_owner_can_invite_existing_user_and_queue_trip_invite(
    client,
    verified_user,
    auth_cookies,
    session_factory,
) -> None:
    from sqlalchemy import select

    from app.models.email_queue import EmailQueue

    owner_id, _ = verified_user
    companion_email = f"friend_{uuid.uuid4().hex[:8]}@example.com"
    companion_id = await _create_verified_user(session_factory, companion_email)

    created = await client.post(
        "/trips",
        json={"title": "동반자 여행"},
        cookies=auth_cookies(owner_id),
    )
    trip_id = created.json()["data"]["trip_id"]

    resp = await client.post(
        f"/trips/{trip_id}/members",
        json={"email": companion_email, "display_name": "친구", "role": "viewer"},
        cookies=auth_cookies(owner_id),
    )

    assert resp.status_code == 201, resp.text
    companion = resp.json()["data"]
    assert companion["user_id"] == companion_id
    assert companion["invited_email"] == companion_email
    assert companion["joined_at"] is not None

    detail = await client.get(f"/trips/{trip_id}", cookies=auth_cookies(owner_id))
    assert detail.status_code == 200, detail.text
    companions = detail.json()["data"]["companions"]
    assert [row["companion_id"] for row in companions] == [companion["companion_id"]]

    async with session_factory() as db:
        queued = await db.scalar(
            select(EmailQueue).where(
                EmailQueue.to_email == companion_email,
                EmailQueue.template == "trip_invite",
            )
        )
        assert queued is not None
        assert queued.payload["trip_id"] == trip_id
        assert queued.payload["companion_id"] == companion["companion_id"]


async def test_companion_cannot_invite_or_issue_share_link(
    client,
    verified_user,
    auth_cookies,
    session_factory,
) -> None:
    owner_id, _ = verified_user
    companion_email = f"viewer_{uuid.uuid4().hex[:8]}@example.com"
    companion_id = await _create_verified_user(session_factory, companion_email)
    owner_cookies = auth_cookies(owner_id)

    created = await client.post("/trips", json={"title": "권한 여행"}, cookies=owner_cookies)
    trip_id = created.json()["data"]["trip_id"]
    invite = await client.post(
        f"/trips/{trip_id}/members",
        json={"email": companion_email, "role": "viewer"},
        cookies=owner_cookies,
    )
    assert invite.status_code == 201

    companion_cookies = auth_cookies(companion_id)
    invite_by_companion = await client.post(
        f"/trips/{trip_id}/members",
        json={"email": f"other_{uuid.uuid4().hex[:8]}@example.com", "role": "viewer"},
        cookies=companion_cookies,
    )
    assert invite_by_companion.status_code == 403

    share_by_companion = await client.post(
        f"/trips/{trip_id}/share-tokens",
        json={"visibility": "comment"},
        cookies=companion_cookies,
    )
    assert share_by_companion.status_code == 403


async def test_companion_can_comment_and_owner_can_delete(
    client,
    verified_user,
    auth_cookies,
    session_factory,
) -> None:
    owner_id, _ = verified_user
    companion_email = f"commenter_{uuid.uuid4().hex[:8]}@example.com"
    companion_id = await _create_verified_user(session_factory, companion_email)
    owner_cookies = auth_cookies(owner_id)

    created = await client.post("/trips", json={"title": "댓글 여행"}, cookies=owner_cookies)
    trip_id = created.json()["data"]["trip_id"]
    invite = await client.post(
        f"/trips/{trip_id}/members",
        json={"email": companion_email, "role": "viewer"},
        cookies=owner_cookies,
    )
    assert invite.status_code == 201

    comment = await client.post(
        f"/trips/{trip_id}/comments",
        json={"body": "  일정 확인했습니다.  ", "target_type": "trip"},
        cookies=auth_cookies(companion_id),
    )
    assert comment.status_code == 201, comment.text
    comment_data = comment.json()["data"]
    assert comment_data["body"] == "일정 확인했습니다."
    assert comment_data["author_user_id"] == companion_id

    comments = await client.get(f"/trips/{trip_id}/comments", cookies=owner_cookies)
    assert comments.status_code == 200
    assert [row["comment_id"] for row in comments.json()["data"]] == [comment_data["comment_id"]]

    deleted = await client.delete(
        f"/trips/{trip_id}/comments/{comment_data['comment_id']}",
        cookies=owner_cookies,
    )
    assert deleted.status_code == 204
    after_delete = await client.get(f"/trips/{trip_id}/comments", cookies=owner_cookies)
    assert after_delete.json()["data"] == []


async def test_viewer_companion_cannot_write_and_email_masked(
    client,
    verified_user,
    auth_cookies,
    session_factory,
) -> None:
    owner_id, _ = verified_user
    viewer_email = f"viewer_{uuid.uuid4().hex[:8]}@example.com"
    viewer_id = await _create_verified_user(session_factory, viewer_email)
    editor_email = f"editor_{uuid.uuid4().hex[:8]}@example.com"
    editor_id = await _create_verified_user(session_factory, editor_email)
    owner_cookies = auth_cookies(owner_id)

    created = await client.post("/trips", json={"title": "권한 분리"}, cookies=owner_cookies)
    trip_id = created.json()["data"]["trip_id"]
    for email, role in ((viewer_email, "viewer"), (editor_email, "editor")):
        invite = await client.post(
            f"/trips/{trip_id}/members",
            json={"email": email, "role": role},
            cookies=owner_cookies,
        )
        assert invite.status_code == 201, invite.text

    # viewer는 day 생성(쓰기) 불가, editor는 가능.
    day_by_viewer = await client.post(
        f"/trips/{trip_id}/days",
        json={"day_index": 1, "title": "몰래"},
        cookies=auth_cookies(viewer_id),
    )
    assert day_by_viewer.status_code == 403, day_by_viewer.text
    day_by_editor = await client.post(
        f"/trips/{trip_id}/days",
        json={"day_index": 1, "title": "editor day"},
        cookies=auth_cookies(editor_id),
    )
    assert day_by_editor.status_code == 201, day_by_editor.text

    # viewer 상세 — 다른 동반자 invited_email 마스킹 + share_links 비노출.
    viewer_detail = await client.get(f"/trips/{trip_id}", cookies=auth_cookies(viewer_id))
    assert viewer_detail.status_code == 200, viewer_detail.text
    viewer_data = viewer_detail.json()["data"]
    assert all(row["invited_email"] is None for row in viewer_data["companions"])
    assert viewer_data["share_links"] == []

    # owner 상세 — invited_email 노출.
    owner_detail = await client.get(f"/trips/{trip_id}", cookies=owner_cookies)
    owner_emails = {row["invited_email"] for row in owner_detail.json()["data"]["companions"]}
    assert viewer_email in owner_emails


def _attachment_payload(
    user_id: str,
    filename: str = "trip-cover.jpg",
    *,
    purpose: str = "trip_attachment",
    byte_size: int = 1234,
) -> dict[str, object]:
    return {
        "bucket": "pinvi-media",
        "storage_key": f"user-uploads/{purpose}/{user_id}/2026/06/{uuid.uuid4().hex}.jpg",
        "original_filename": filename,
        "content_type": "image/jpeg",
        "byte_size": byte_size,
        "role": "image",
        "description": "테스트 첨부",
        "sort_order": 0,
    }


def _poi_payload(day_index: int, sort_order: str, lon: float, lat: float) -> dict[str, object]:
    return {
        "day_index": day_index,
        "sort_order": sort_order,
        "feature_id": f"feature-{uuid.uuid4().hex}",
        "feature_snapshot": {
            "name": f"POI {sort_order}",
            "coord": {"longitude": lon, "latitude": lat},
        },
    }


async def test_trip_day_crud_and_delete_cascades_pois(client, verified_user, auth_cookies) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post("/trips", json={"title": "day CRUD"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]

    day = await client.post(
        f"/trips/{trip_id}/days",
        json={"day_index": 1, "date": "2026-06-10", "title": "첫날"},
        cookies=cookies,
    )
    assert day.status_code == 201, day.text
    assert day.json()["data"]["title"] == "첫날"

    patched = await client.patch(
        f"/trips/{trip_id}/days/1",
        json={"title": "도착일", "note": "비행기"},
        headers={"If-Match": "1"},
        cookies=cookies,
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["data"]["note"] == "비행기"
    assert patched.json()["data"]["version"] == 2

    # 동시 편집 충돌 — stale If-Match는 409 (T-287 optimistic lock)
    stale = await client.patch(
        f"/trips/{trip_id}/days/1",
        json={"title": "변경"},
        headers={"If-Match": "1"},
        cookies=cookies,
    )
    assert stale.status_code == 409, stale.text
    assert stale.json()["error"]["code"] == "VERSION_CONFLICT"

    poi = await client.post(
        f"/trips/{trip_id}/pois",
        json=_poi_payload(1, "a", 126.978, 37.5665),
        cookies=cookies,
    )
    assert poi.status_code == 201, poi.text

    # stale delete도 409 (version)
    stale_delete = await client.request(
        "DELETE", f"/trips/{trip_id}/days/1", headers={"If-Match": "1"}, cookies=cookies
    )
    assert stale_delete.status_code == 409, stale_delete.text
    assert stale_delete.json()["error"]["code"] == "VERSION_CONFLICT"

    # ADR-055 F2: POI가 있는 일자는 force 없이 삭제 시 409 DAY_HAS_POIS.
    blocked = await client.request(
        "DELETE", f"/trips/{trip_id}/days/1", headers={"If-Match": "2"}, cookies=cookies
    )
    assert blocked.status_code == 409, blocked.text
    assert blocked.json()["error"]["code"] == "DAY_HAS_POIS"
    # poi_count는 error envelope의 details 아래에 노출된다(클라이언트가 F2 경고에 사용).
    assert blocked.json()["error"]["details"]["poi_count"] == 1

    # force=true면 POI까지 cascade 삭제 후 204.
    deleted = await client.request(
        "DELETE", f"/trips/{trip_id}/days/1?force=true", headers={"If-Match": "2"}, cookies=cookies
    )
    assert deleted.status_code == 204
    detail = await client.get(f"/trips/{trip_id}", cookies=cookies)
    assert detail.status_code == 200, detail.text
    assert detail.json()["data"]["days"] == []


async def test_trip_day_marker_color_crud_and_validation(
    client, verified_user, auth_cookies
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post("/trips", json={"title": "일자 색"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]

    # 색 override(팔레트 키)로 일자 생성.
    day = await client.post(
        f"/trips/{trip_id}/days",
        json={"day_index": 1, "marker_color": "P-07", "title": "1일차"},
        cookies=cookies,
    )
    assert day.status_code == 201, day.text
    assert day.json()["data"]["marker_color"] == "P-07"

    patched = await client.patch(
        f"/trips/{trip_id}/days/1",
        json={"marker_color": "P-12"},
        headers={"If-Match": "1"},
        cookies=cookies,
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["data"]["marker_color"] == "P-12"

    # 명시적 NULL은 override 제거(기본색 사용).
    reset = await client.patch(
        f"/trips/{trip_id}/days/1",
        json={"marker_color": None},
        headers={"If-Match": "2"},
        cookies=cookies,
    )
    assert reset.status_code == 200, reset.text
    assert reset.json()["data"]["marker_color"] is None

    # 무효 팔레트 키는 422.
    invalid = await client.post(
        f"/trips/{trip_id}/days",
        json={"day_index": 2, "marker_color": "P-99"},
        cookies=cookies,
    )
    assert invalid.status_code == 422, invalid.text


async def test_trip_create_with_date_range_creates_day_layers(
    client, verified_user, auth_cookies
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post(
        "/trips",
        json={"title": "3박 4일", "start_date": "2026-06-10", "end_date": "2026-06-13"},
        cookies=cookies,
    )
    assert created.status_code == 201, created.text
    trip_id = created.json()["data"]["trip_id"]

    detail = await client.get(f"/trips/{trip_id}", cookies=cookies)
    assert detail.status_code == 200, detail.text
    days = detail.json()["data"]["days"]
    # ADR-055: date는 override-only(NULL)로 두고 effective_date를 파생한다.
    assert [(d["day_index"], d["date"], d["effective_date"], d["out_of_range"]) for d in days] == [
        (1, None, "2026-06-10", False),
        (2, None, "2026-06-11", False),
        (3, None, "2026-06-12", False),
        (4, None, "2026-06-13", False),
    ]


async def test_trip_day_create_fills_deleted_hole_and_validates_date_conflicts(
    client, verified_user, auth_cookies
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post(
        "/trips",
        json={"title": "기간 제한", "start_date": "2026-06-10", "end_date": "2026-06-11"},
        cookies=cookies,
    )
    assert created.status_code == 201, created.text
    trip_id = created.json()["data"]["trip_id"]

    # 기간이 다 찬 뒤의 일자 추가는 7일 상한 안에서 종료일을 함께 늘린다(2026-12-12 소유자 결정).
    extended = await client.post(f"/trips/{trip_id}/days", json={}, cookies=cookies)
    assert extended.status_code == 201, extended.text
    assert extended.json()["data"]["day_index"] == 3
    trip_after = await client.get(f"/trips/{trip_id}", cookies=cookies)
    assert trip_after.json()["data"]["trip"]["end_date"] == "2026-06-12"

    deleted = await client.request(
        "DELETE", f"/trips/{trip_id}/days/1", headers={"If-Match": "1"}, cookies=cookies
    )
    assert deleted.status_code == 204, deleted.text

    recreated = await client.post(
        f"/trips/{trip_id}/days",
        json={"title": "다시 첫날"},
        cookies=cookies,
    )
    assert recreated.status_code == 201, recreated.text
    assert recreated.json()["data"]["day_index"] == 1
    # ADR-055: date override 없이 만들면 NULL(effective_date는 view에서 파생).
    assert recreated.json()["data"]["date"] is None

    # 명시 override 날짜끼리도 중복 검증 422. 먼저 day1을 06-10으로 고정.
    pin_day1 = await client.patch(
        f"/trips/{trip_id}/days/1",
        json={"date": "2026-06-10"},
        headers={"If-Match": "1"},
        cookies=cookies,
    )
    assert pin_day1.status_code == 200, pin_day1.text
    duplicate_date = await client.patch(
        f"/trips/{trip_id}/days/2",
        json={"date": "2026-06-10"},
        headers={"If-Match": "1"},
        cookies=cookies,
    )
    assert duplicate_date.status_code == 422, duplicate_date.text
    assert duplicate_date.json()["error"]["code"] == "VALIDATION_ERROR"

    out_of_range = await client.patch(
        f"/trips/{trip_id}/days/2",
        json={"date": "2026-06-13"},
        headers={"If-Match": "1"},
        cookies=cookies,
    )
    assert out_of_range.status_code == 422, out_of_range.text
    assert out_of_range.json()["error"]["code"] == "VALIDATION_ERROR"

    duplicate_index = await client.post(
        f"/trips/{trip_id}/days",
        json={"day_index": 3, "title": "셋째 날"},
        cookies=cookies,
    )
    assert duplicate_index.status_code == 409, duplicate_index.text


async def test_trip_day_create_extends_end_date_up_to_seven_days(
    client, verified_user, auth_cookies
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post(
        "/trips",
        json={"title": "늘어나는 여행", "start_date": "2026-12-23", "end_date": "2026-12-27"},
        cookies=cookies,
    )
    assert created.status_code == 201, created.text
    trip_id = created.json()["data"]["trip_id"]

    for expected_index, expected_end in ((6, "2026-12-28"), (7, "2026-12-29")):
        added = await client.post(f"/trips/{trip_id}/days", json={}, cookies=cookies)
        assert added.status_code == 201, added.text
        assert added.json()["data"]["day_index"] == expected_index
        trip = await client.get(f"/trips/{trip_id}", cookies=cookies)
        assert trip.json()["data"]["trip"]["end_date"] == expected_end

    over = await client.post(f"/trips/{trip_id}/days", json={}, cookies=cookies)
    assert over.status_code == 422, over.text
    assert over.json()["error"]["message"] == "여행은 최대 7일까지 만들 수 있습니다."
    trip = await client.get(f"/trips/{trip_id}", cookies=cookies)
    assert trip.json()["data"]["trip"]["end_date"] == "2026-12-29"


async def test_trip_date_range_is_capped_at_seven_days(client, verified_user, auth_cookies) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    too_long = await client.post(
        "/trips",
        json={"title": "8일 여행", "start_date": "2026-12-23", "end_date": "2026-12-30"},
        cookies=cookies,
    )
    assert too_long.status_code == 422, too_long.text

    created = await client.post(
        "/trips",
        json={"title": "7일 여행", "start_date": "2026-12-23", "end_date": "2026-12-29"},
        cookies=cookies,
    )
    assert created.status_code == 201, created.text
    trip_id = created.json()["data"]["trip_id"]
    widened = await client.patch(
        f"/trips/{trip_id}",
        json={"end_date": "2026-12-30"},
        headers={"If-Match": str(created.json()["data"]["version"])},
        cookies=cookies,
    )
    assert widened.status_code == 422, widened.text


async def test_trip_copy_shared_view_and_attachments(
    client,
    verified_user,
    auth_cookies,
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post(
        "/trips",
        json={
            "title": "원본 여행",
            "start_date": "2026-06-10",
            "end_date": "2026-06-10",
        },
        cookies=cookies,
    )
    trip_id = created.json()["data"]["trip_id"]
    day = await client.patch(
        f"/trips/{trip_id}/days/1",
        json={"title": "원본 day", "marker_color": "P-05"},
        headers={"If-Match": "1"},
        cookies=cookies,
    )
    assert day.status_code == 200, day.text
    poi = await client.post(
        f"/trips/{trip_id}/pois",
        json=_poi_payload(1, "a", 126.978, 37.5665),
        cookies=cookies,
    )
    poi_id = poi.json()["data"]["attachment_id"]

    trip_attachment = await client.post(
        f"/trips/{trip_id}/attachments",
        json=_attachment_payload(user_id),
        cookies=cookies,
    )
    assert trip_attachment.status_code == 201, trip_attachment.text
    poi_attachment = await client.post(
        f"/trips/{trip_id}/pois/{poi_id}/attachments",
        json=_attachment_payload(user_id, "poi.jpg", purpose="poi_attachment"),
        cookies=cookies,
    )
    assert poi_attachment.status_code == 201, poi_attachment.text

    copied = await client.post(
        f"/trips/{trip_id}/copy",
        json={"title": "복사본", "scope": "all", "date_shift_days": 7},
        cookies=cookies,
    )
    assert copied.status_code == 201, copied.text
    copy_data = copied.json()["data"]
    copied_trip_id = copy_data["trip"]["trip_id"]
    assert copy_data["created_trip"] is True
    assert copy_data["copied_day_count"] == 1
    assert copy_data["copied_poi_count"] == 1
    assert copy_data["copied_attachment_count"] == 2
    assert copy_data["trip"]["start_date"] == "2026-06-17"

    copied_detail = await client.get(f"/trips/{copied_trip_id}", cookies=cookies)
    copied_day = copied_detail.json()["data"]["days"][0]
    # ADR-055: date는 override-only(NULL). effective_date가 shift된 start_date에서 파생된다.
    assert copied_day["date"] is None
    assert copied_day["effective_date"] == "2026-06-17"
    # 일자 색 override는 copy에 보존된다.
    assert copied_day["marker_color"] == "P-05"
    copied_poi_id = copied_day["pois"][0]["poi_id"]

    copied_trip_attachments = await client.get(
        f"/trips/{copied_trip_id}/attachments",
        cookies=cookies,
    )
    assert copied_trip_attachments.status_code == 200, copied_trip_attachments.text
    assert (
        copied_trip_attachments.json()["data"][0]["source_attachment_id"]
        == (trip_attachment.json()["data"]["attachment_id"])
    )
    copied_poi_attachments = await client.get(
        f"/trips/{copied_trip_id}/pois/{copied_poi_id}/attachments",
        cookies=cookies,
    )
    assert copied_poi_attachments.status_code == 200, copied_poi_attachments.text
    assert (
        copied_poi_attachments.json()["data"][0]["source_attachment_id"]
        == (poi_attachment.json()["data"]["attachment_id"])
    )

    share = await client.post(
        f"/trips/{copied_trip_id}/share-tokens",
        json={"visibility": "view_only"},
        cookies=cookies,
    )
    token = share.json()["data"]["token"]
    shared = await client.get(f"/trips/{copied_trip_id}/shared/{token}")
    assert shared.status_code == 200, shared.text
    shared_data = shared.json()["data"]
    assert shared_data["visibility"] == "view_only"
    assert shared_data["trip"]["trip_id"] == copied_trip_id
    assert "share_links" not in shared_data
    assert "companions" not in shared_data

    removed = await client.delete(
        f"/trips/{copied_trip_id}/attachments/{copied_trip_attachments.json()['data'][0]['attachment_id']}",
        cookies=cookies,
    )
    assert removed.status_code == 204
    after_delete = await client.get(f"/trips/{copied_trip_id}/attachments", cookies=cookies)
    assert after_delete.json()["data"] == []


async def test_trip_copy_all_includes_auto_created_day_rows(
    client,
    verified_user,
    auth_cookies,
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post("/trips", json={"title": "day row 없는 여행"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]
    poi = await client.post(
        f"/trips/{trip_id}/pois",
        json=_poi_payload(2, "a", 126.978, 37.5665),
        cookies=cookies,
    )
    assert poi.status_code == 201, poi.text

    copied = await client.post(
        f"/trips/{trip_id}/copy",
        json={"title": "복사본", "scope": "all"},
        cookies=cookies,
    )
    assert copied.status_code == 201, copied.text
    copy_data = copied.json()["data"]
    assert copy_data["copied_day_count"] == 1
    assert copy_data["copied_poi_count"] == 1

    copied_detail = await client.get(
        f"/trips/{copy_data['trip']['trip_id']}",
        cookies=cookies,
    )
    assert copied_detail.status_code == 200, copied_detail.text
    assert copied_detail.json()["data"]["days"][0]["day_index"] == 2


async def test_trip_day_distance_matrix_and_optimize(
    client,
    verified_user,
    auth_cookies,
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post("/trips", json={"title": "최적화 여행"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]
    first = await client.post(
        f"/trips/{trip_id}/pois",
        json=_poi_payload(1, "a", 126.0, 37.0),
        cookies=cookies,
    )
    second = await client.post(
        f"/trips/{trip_id}/pois",
        json=_poi_payload(1, "b", 128.0, 37.0),
        cookies=cookies,
    )
    third = await client.post(
        f"/trips/{trip_id}/pois",
        json=_poi_payload(1, "c", 126.1, 37.0),
        cookies=cookies,
    )
    first_id = first.json()["data"]["attachment_id"]
    second_id = second.json()["data"]["attachment_id"]
    third_id = third.json()["data"]["attachment_id"]

    matrix = await client.get(f"/trips/{trip_id}/days/1/distance-matrix", cookies=cookies)
    assert matrix.status_code == 200, matrix.text
    distances = matrix.json()["data"]["distances_meters"]
    assert len(distances) == 3
    assert distances[0][0] == 0
    assert distances[0][2] < distances[0][1]

    optimized = await client.post(
        f"/trips/{trip_id}/days/1/optimize",
        json={"start_poi_id": first_id, "persist": True},
        cookies=cookies,
    )
    assert optimized.status_code == 200, optimized.text
    assert optimized.json()["data"]["ordered_poi_ids"] == [first_id, third_id, second_id]
    assert optimized.json()["data"]["moves"]

    detail = await client.get(f"/trips/{trip_id}", cookies=cookies)
    pois = detail.json()["data"]["days"][0]["pois"]
    assert [poi["poi_id"] for poi in pois] == [first_id, third_id, second_id]

    # 더 줄일 것이 없으면 저장을 눌러도 순서와 버전이 그대로다.
    again = await client.post(
        f"/trips/{trip_id}/days/1/optimize",
        json={"start_poi_id": first_id, "persist": True},
        cookies=cookies,
    )
    assert again.json()["data"]["moves"] == []
    detail = await client.get(f"/trips/{trip_id}", cookies=cookies)
    after = detail.json()["data"]["days"][0]["pois"]
    assert [(poi["poi_id"], poi["version"]) for poi in after] == [
        (poi["poi_id"], poi["version"]) for poi in pois
    ]


async def test_trip_day_optimize_rejects_a_stale_preview(
    client,
    verified_user,
    auth_cookies,
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post("/trips", json={"title": "미리 본 순서"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]
    url = f"/trips/{trip_id}/days/1/optimize"

    async def add(rank: str, lon: float) -> str:
        response = await client.post(
            f"/trips/{trip_id}/pois", json=_poi_payload(1, rank, lon, 37.0), cookies=cookies
        )
        assert response.status_code == 201, response.text
        return response.json()["data"]["attachment_id"]

    async def order() -> list[str]:
        detail = await client.get(f"/trips/{trip_id}", cookies=cookies)
        return [poi["poi_id"] for poi in detail.json()["data"]["days"][0]["pois"]]

    base = [await add("a", 126.0), await add("b", 128.0), await add("c", 126.1)]
    preview = await client.post(
        url, json={"start_poi_id": base[0], "persist": False}, cookies=cookies
    )
    shown = preview.json()["data"]["ordered_poi_ids"]
    assert shown == [base[0], base[2], base[1]]
    assert await order() == base

    apply = {
        "start_poi_id": base[0],
        "persist": True,
        "base_poi_ids": base,
        "expected_poi_ids": shown,
    }
    # 미리 본 새 순서가 다시 계산한 것과 다르면 저장하지 않는다.
    wrong = await client.post(url, json={**apply, "expected_poi_ids": base}, cookies=cookies)
    assert wrong.status_code == 409, wrong.text
    assert wrong.json()["error"]["code"] == "TRIP_OPTIMIZE_CONFLICT"

    # 그사이 동행이 장소를 넣었다.
    added = await add("d", 127.0)
    stale = await client.post(url, json=apply, cookies=cookies)
    assert stale.status_code == 409, stale.text
    assert stale.json()["error"]["code"] == "TRIP_OPTIMIZE_CONFLICT"
    assert await order() == [*base, added]

    base = [*base, added]
    preview = await client.post(
        url, json={"start_poi_id": base[0], "persist": False}, cookies=cookies
    )
    shown = preview.json()["data"]["ordered_poi_ids"]
    saved = await client.post(
        url,
        json={**apply, "base_poi_ids": base, "expected_poi_ids": shown},
        cookies=cookies,
    )
    assert saved.status_code == 200, saved.text
    assert await order() == shown


async def test_trip_view_counts_poi_attachments_for_members_only(
    client,
    verified_user,
    auth_cookies,
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post("/trips", json={"title": "첨부 수"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]
    poi_ids = []
    for rank in ("a", "b"):
        poi = await client.post(
            f"/trips/{trip_id}/pois", json=_poi_payload(1, rank, 126.0, 37.0), cookies=cookies
        )
        poi_ids.append(poi.json()["data"]["attachment_id"])
    attachments = []
    for name in ("a1.jpg", "a2.jpg"):
        response = await client.post(
            f"/trips/{trip_id}/pois/{poi_ids[0]}/attachments",
            json=_attachment_payload(user_id, name, purpose="poi_attachment"),
            cookies=cookies,
        )
        assert response.status_code == 201, response.text
        attachments.append(response.json()["data"]["attachment_id"])

    async def counts() -> list[int | None]:
        detail = await client.get(f"/trips/{trip_id}", cookies=cookies)
        return [poi["attachment_count"] for poi in detail.json()["data"]["days"][0]["pois"]]

    assert await counts() == [2, 0]
    await client.delete(
        f"/trips/{trip_id}/pois/{poi_ids[0]}/attachments/{attachments[0]}", cookies=cookies
    )
    assert await counts() == [1, 0]

    share = await client.post(
        f"/trips/{trip_id}/share-tokens", json={"visibility": "view_only"}, cookies=cookies
    )
    assert share.status_code == 201, share.text
    token = share.json()["data"]["token"]
    client.cookies.clear()
    shared = await client.get(f"/trips/{trip_id}/shared/{token}")
    assert shared.status_code == 200, shared.text
    assert [p["attachment_count"] for p in shared.json()["data"]["days"][0]["pois"]] == [None, None]


async def test_other_user_cannot_access(
    client, verified_user, auth_cookies, session_factory
) -> None:
    owner_id, _ = verified_user
    created = await client.post("/trips", json={"title": "비공개"}, cookies=auth_cookies(owner_id))
    trip_id = created.json()["data"]["trip_id"]

    # 다른 사용자
    from app.models.user import User

    async with session_factory() as db:
        other = User(
            email=f"other_{uuid.uuid4().hex[:8]}@example.com",
            status="active",
            email_verified_at=datetime.now(UTC),
        )
        db.add(other)
        await db.commit()
        await db.refresh(other)
        other_id = str(other.user_id)

    resp = await client.get(f"/trips/{trip_id}", cookies=auth_cookies(other_id))
    assert resp.status_code == 403


async def test_trip_attachment_limit_and_reorder(
    client,
    verified_user,
    auth_cookies,
    monkeypatch,
) -> None:
    from app.core.config import settings

    monkeypatch.setattr(settings, "pinvi_max_attachments_per_target", 2)
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post("/trips", json={"title": "첨부 한도"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]

    a1 = await client.post(
        f"/trips/{trip_id}/attachments",
        json=_attachment_payload(user_id, "a1.jpg"),
        cookies=cookies,
    )
    assert a1.status_code == 201, a1.text
    a2 = await client.post(
        f"/trips/{trip_id}/attachments",
        json=_attachment_payload(user_id, "a2.jpg"),
        cookies=cookies,
    )
    assert a2.status_code == 201

    # 한도(2) 초과 → 409.
    a3 = await client.post(
        f"/trips/{trip_id}/attachments",
        json=_attachment_payload(user_id, "a3.jpg"),
        cookies=cookies,
    )
    assert a3.status_code == 409, a3.text
    assert a3.json()["error"]["code"] == "ATTACHMENT_LIMIT_EXCEEDED"

    # 재정렬: a1을 sort_order=10으로 → 목록에서 a2(0)가 먼저.
    a1_id = a1.json()["data"]["attachment_id"]
    a2_id = a2.json()["data"]["attachment_id"]
    patched = await client.patch(
        f"/trips/{trip_id}/attachments/{a1_id}",
        json={"sort_order": 10},
        cookies=cookies,
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["data"]["sort_order"] == 10

    listed = await client.get(f"/trips/{trip_id}/attachments", cookies=cookies)
    ids = [row["attachment_id"] for row in listed.json()["data"]]
    assert ids == [a2_id, a1_id]


async def test_trip_attachment_rejects_unowned_storage_ref(
    client,
    verified_user,
    auth_cookies,
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post("/trips", json={"title": "첨부 검증"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]

    wrong_user_payload = _attachment_payload(str(uuid.uuid4()), "other.jpg")
    wrong_user = await client.post(
        f"/trips/{trip_id}/attachments",
        json=wrong_user_payload,
        cookies=cookies,
    )
    assert wrong_user.status_code == 422, wrong_user.text
    assert wrong_user.json()["error"]["code"] == "INVALID_ATTACHMENT_STORAGE_REF"

    wrong_bucket_payload = {
        **_attachment_payload(user_id, "bucket.jpg"),
        "bucket": "other-bucket",
    }
    wrong_bucket = await client.post(
        f"/trips/{trip_id}/attachments",
        json=wrong_bucket_payload,
        cookies=cookies,
    )
    assert wrong_bucket.status_code == 422, wrong_bucket.text
    assert wrong_bucket.json()["error"]["code"] == "INVALID_ATTACHMENT_STORAGE_REF"


async def test_trip_attachment_download_url(client, verified_user, auth_cookies) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post("/trips", json={"title": "다운로드"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]
    payload = _attachment_payload(user_id, "dl.jpg")
    att = await client.post(f"/trips/{trip_id}/attachments", json=payload, cookies=cookies)
    assert att.status_code == 201, att.text
    att_id = att.json()["data"]["attachment_id"]

    resp = await client.get(f"/trips/{trip_id}/attachments/{att_id}/download-url", cookies=cookies)
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    assert data["method"] == "GET"
    assert data["bucket"] == payload["bucket"]
    assert data["storage_key"] == payload["storage_key"]
    assert "/storage/downloads/" in data["download_url"]
    assert "127.0.0.1" not in data["download_url"]

    # 없는 첨부 → 404
    missing = await client.get(
        f"/trips/{trip_id}/attachments/{uuid.uuid4()}/download-url", cookies=cookies
    )
    assert missing.status_code == 404


async def test_trip_day_poi_and_user_file_libraries(
    client,
    verified_user,
    auth_cookies,
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post("/trips", json={"title": "파일 모음"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]
    day = await client.post(
        f"/trips/{trip_id}/days",
        json={"day_index": 1, "date": "2026-06-10", "title": "파일 day"},
        cookies=cookies,
    )
    assert day.status_code == 201, day.text
    poi = await client.post(
        f"/trips/{trip_id}/pois",
        json=_poi_payload(1, "a", 126.978, 37.5665),
        cookies=cookies,
    )
    assert poi.status_code == 201, poi.text
    poi_id = poi.json()["data"]["attachment_id"]

    trip_attachment = await client.post(
        f"/trips/{trip_id}/attachments",
        json=_attachment_payload(user_id, "trip.jpg"),
        cookies=cookies,
    )
    assert trip_attachment.status_code == 201, trip_attachment.text
    day_attachment = await client.post(
        f"/trips/{trip_id}/days/1/attachments",
        json=_attachment_payload(
            user_id,
            "day.jpg",
            purpose="trip_day_attachment",
        ),
        cookies=cookies,
    )
    assert day_attachment.status_code == 201, day_attachment.text
    poi_attachment = await client.post(
        f"/trips/{trip_id}/pois/{poi_id}/attachments",
        json=_attachment_payload(user_id, "poi.jpg", purpose="poi_attachment"),
        cookies=cookies,
    )
    assert poi_attachment.status_code == 201, poi_attachment.text

    day_list = await client.get(f"/trips/{trip_id}/days/1/attachments", cookies=cookies)
    assert day_list.status_code == 200, day_list.text
    assert day_list.json()["data"][0]["trip_day_index"] == 1

    trip_files = await client.get(f"/trips/{trip_id}/files", cookies=cookies)
    assert trip_files.status_code == 200, trip_files.text
    trip_file_data = trip_files.json()["data"]
    assert trip_file_data["total"] == 3
    assert {row["target_scope"] for row in trip_file_data["items"]} == {"trip", "day", "poi"}

    user_files = await client.get("/users/me/files", cookies=cookies)
    assert user_files.status_code == 200, user_files.text
    user_file_data = user_files.json()["data"]
    assert user_file_data["total"] == 3
    assert {row["original_filename"] for row in user_file_data["items"]} == {
        "trip.jpg",
        "day.jpg",
        "poi.jpg",
    }

    day_attachment_id = day_attachment.json()["data"]["attachment_id"]
    day_download = await client.get(
        f"/trips/{trip_id}/days/1/attachments/{day_attachment_id}/download-url",
        cookies=cookies,
    )
    assert day_download.status_code == 200, day_download.text
    assert day_download.json()["data"]["method"] == "GET"

    poi_attachment_id = poi_attachment.json()["data"]["attachment_id"]
    user_download = await client.get(
        f"/users/me/files/{poi_attachment_id}/download-url",
        cookies=cookies,
    )
    assert user_download.status_code == 200, user_download.text
    assert user_download.json()["data"]["storage_key"].endswith(".jpg")

    deleted = await client.delete(f"/users/me/files/{poi_attachment_id}", cookies=cookies)
    assert deleted.status_code == 204
    after_delete = await client.get("/users/me/files", cookies=cookies)
    assert after_delete.status_code == 200
    assert after_delete.json()["data"]["total"] == 2

    trip_level_attachment_id = trip_attachment.json()["data"]["attachment_id"]
    trip_level_delete = await client.delete(
        f"/trips/{trip_id}/attachments/{trip_level_attachment_id}",
        cookies=cookies,
    )
    assert trip_level_delete.status_code == 204


async def test_attachment_upload_url_and_trip_quota_overrides(
    client,
    verified_user,
    auth_cookies,
    session_factory,
) -> None:
    from sqlalchemy import select

    from app.models.user import User
    from app.services.storage_policy import get_storage_settings

    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post("/trips", json={"title": "quota"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]

    async with session_factory() as db:
        settings_row = await get_storage_settings(db, create=True)
        settings_row.attachment_max_upload_bytes = 1000
        settings_row.trip_attachment_quota_bytes = 5000
        settings_row.user_attachment_quota_bytes = 5000
        await db.commit()

    too_large_url = await client.post(
        "/storage/upload-urls",
        json={
            "purpose": "trip_attachment",
            "filename": "too-large.jpg",
            "content_type": "image/jpeg",
            "content_length": 1001,
        },
        cookies=cookies,
    )
    assert too_large_url.status_code == 422, too_large_url.text
    assert too_large_url.json()["error"]["code"] == "FILE_TOO_LARGE"

    async with session_factory() as db:
        settings_row = await get_storage_settings(db, create=True)
        settings_row.attachment_max_upload_bytes = 2000
        settings_row.trip_attachment_quota_bytes = 1500
        settings_row.user_attachment_quota_bytes = 5000
        await db.commit()

    first = await client.post(
        f"/trips/{trip_id}/attachments",
        json=_attachment_payload(user_id, "first.jpg", byte_size=900),
        cookies=cookies,
    )
    assert first.status_code == 201, first.text

    quota_blocked = await client.post(
        f"/trips/{trip_id}/attachments",
        json=_attachment_payload(user_id, "second.jpg", byte_size=700),
        cookies=cookies,
    )
    assert quota_blocked.status_code == 409, quota_blocked.text
    assert quota_blocked.json()["error"]["code"] == "ATTACHMENT_QUOTA_EXCEEDED"

    async with session_factory() as db:
        user = await db.scalar(select(User).where(User.user_id == uuid.UUID(user_id)))
        assert user is not None
        user.attachment_max_upload_bytes_override = 3000
        user.trip_attachment_quota_bytes_override = 3000
        user.user_attachment_quota_bytes_override = 5000
        await db.commit()

    override_url = await client.post(
        "/storage/upload-urls",
        json={
            "purpose": "trip_attachment",
            "filename": "allowed-by-user-override.jpg",
            "content_type": "image/jpeg",
            "content_length": 2500,
        },
        cookies=cookies,
    )
    assert override_url.status_code == 200, override_url.text
    assert override_url.json()["data"]["max_upload_bytes"] == 3000
    assert "/storage/uploads/" in override_url.json()["data"]["upload_url"]

    second = await client.post(
        f"/trips/{trip_id}/attachments",
        json=_attachment_payload(user_id, "second.jpg", byte_size=700),
        cookies=cookies,
    )
    assert second.status_code == 201, second.text


@pytest.mark.parametrize(
    "patch",
    [
        {"end_date": "2026-06-09"},
        {"start_date": "2026-06-14"},
        {"start_date": "2026-06-15", "end_date": "2026-06-14"},
        {"start_date": None, "end_date": "2026-06-09"},
    ],
)
async def test_trip_patch_rejects_reversed_dates_without_mutation(
    client, verified_user, auth_cookies, patch
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post(
        "/trips",
        json={"title": "날짜 검증", "start_date": "2026-06-10", "end_date": "2026-06-13"},
        cookies=cookies,
    )
    assert created.status_code == 201, created.text
    trip_id = created.json()["data"]["trip_id"]
    response = await client.patch(
        f"/trips/{trip_id}",
        json={**patch, "title": "저장되면 안 됨", "primary_region_code": "11"},
        headers={"If-Match": "1"},
        cookies=cookies,
    )
    assert response.status_code == 422, response.text
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert response.json()["error"]["message"] == "종료일은 시작일 이후여야 합니다."
    detail = await client.get(f"/trips/{trip_id}", cookies=cookies)
    trip = detail.json()["data"]["trip"]
    assert trip["start_date"] == "2026-06-10"
    assert trip["end_date"] == "2026-06-13"
    assert trip["title"] == "날짜 검증"
    assert trip["primary_region_code"] is None
    assert trip["version"] == 1


async def test_trip_patch_dates_merge_existing_and_accept_same_day(
    client, verified_user, auth_cookies
) -> None:
    user_id, _ = verified_user
    cookies = auth_cookies(user_id)
    created = await client.post("/trips", json={"title": "날짜 미정"}, cookies=cookies)
    trip_id = created.json()["data"]["trip_id"]
    partial = await client.patch(
        f"/trips/{trip_id}",
        json={"start_date": "2026-06-10"},
        headers={"If-Match": "1"},
        cookies=cookies,
    )
    assert partial.status_code == 422, partial.text
    valid = await client.patch(
        f"/trips/{trip_id}",
        json={"start_date": "2026-06-10", "end_date": "2026-06-13"},
        headers={"If-Match": "1"},
        cookies=cookies,
    )
    assert valid.status_code == 200, valid.text
    same_day = await client.patch(
        f"/trips/{trip_id}",
        json={"end_date": "2026-06-10"},
        headers={"If-Match": "2"},
        cookies=cookies,
    )
    assert same_day.status_code == 200, same_day.text
    assert same_day.json()["data"]["end_date"] == "2026-06-10"
    stale = await client.patch(
        f"/trips/{trip_id}",
        json={"end_date": "2026-06-09"},
        headers={"If-Match": "1"},
        cookies=cookies,
    )
    assert stale.status_code == 409, stale.text


async def test_pending_email_requires_verified_match_and_accepts_once(
    client, verified_user, auth_cookies, session_factory
) -> None:
    from app.models.user import User

    owner = auth_cookies(verified_user[0])
    created = await client.post("/trips", json={"title": "가입 전 초대"}, cookies=owner)
    path = "/trips/" + created.json()["data"]["trip_id"]
    email = "invitee@example.com"
    invite = await client.post(
        f"{path}/members", json={"email": email.upper(), "role": "viewer"}, cookies=owner
    )
    pending = invite.json()["data"]
    assert pending["user_id"] is pending["joined_at"] is None
    member = f"{path}/members/{pending['companion_id']}"
    accept = member + "/accept"
    assert (await client.post(accept)).status_code == 401
    other = auth_cookies(await _create_verified_user(session_factory, "other@example.com"))
    assert (await client.post(accept, cookies=other)).status_code == 403
    async with session_factory() as db:
        user = User(email=email, status="active")
        db.add(user)
        await db.commit()
        guest = auth_cookies(str(user.user_id))
        assert (await client.post(accept, cookies=guest)).status_code == 403
        user.email_verified_at = datetime.now(UTC)
        await db.commit()

    assert (await client.get(path, cookies=guest)).status_code == 403
    results = await asyncio.gather(
        client.post(accept, cookies=guest), client.post(accept, cookies=guest)
    )
    assert [r.status_code for r in results] == [204, 204]
    detail = (await client.get(path, cookies=owner)).json()["data"]
    [joined] = detail["companions"]
    assert joined["companion_id"] == pending["companion_id"]
    assert joined["user_id"] == str(user.user_id)
    assert joined["joined_at"] and joined["role"] == "viewer"
    assert (await client.delete(member, cookies=owner)).status_code == 204
    assert (await client.post(accept, cookies=guest)).status_code == 404
    assert (await client.get(path, cookies=guest)).status_code == 403


async def test_unverified_existing_account_and_cancelled_invite(
    client, auth_cookies, session_factory
) -> None:
    from app.models.user import User

    owner_email = "owner@example.com"
    owner = auth_cookies(await _create_verified_user(session_factory, owner_email))
    email = "unverified@example.com"
    async with session_factory() as db:
        user = User(email=email, status="pending_verification")
        db.add(user)
        await db.commit()
    guest = auth_cookies(str(user.user_id))
    # 두 번째 자기 초대가 실패하면 첫 번째 대기 초대와 여행 생성도 함께 취소한다.
    payload = {"title": "초대 취소", "companions": [{"email": email}, {"email": owner_email}]}
    assert (await client.post("/trips", json=payload, cookies=owner)).status_code == 409
    assert (await client.get("/trips", cookies=owner)).json()["data"] == []
    created = await client.post("/trips", json={"title": "초대 취소"}, cookies=owner)
    path = "/trips/" + created.json()["data"]["trip_id"]
    invite = await client.post(f"{path}/members", json={"email": email}, cookies=owner)
    pending = invite.json()["data"]
    assert pending["user_id"] is pending["joined_at"] is None
    assert (await client.get(path, cookies=guest)).status_code == 403
    member = f"{path}/members/{pending['companion_id']}"
    assert (await client.delete(member, cookies=owner)).status_code == 204
    assert (await client.post(member + "/accept", cookies=guest)).status_code == 404


async def test_member_scope_role_change_and_leave(
    client, verified_user, auth_cookies, session_factory
) -> None:
    owner = auth_cookies(verified_user[0])
    email = "member@example.com"
    guest = auth_cookies(await _create_verified_user(session_factory, email))
    mine = await client.post("/trips", json={"title": "내 여행"}, cookies=guest)
    mine_id = mine.json()["data"]["trip_id"]
    created = await client.post("/trips", json={"title": "함께 여행"}, cookies=owner)
    trip_id = created.json()["data"]["trip_id"]
    path = f"/trips/{trip_id}"
    invite = await client.post(
        f"{path}/members", json={"email": email, "role": "viewer"}, cookies=owner
    )
    member = f"{path}/members/{invite.json()['data']['companion_id']}"
    assert (await client.post(member + "/accept", cookies=guest)).status_code == 204
    for params, ids in (
        ({}, {mine_id}),
        ({"scope": "owned"}, {mine_id}),
        ({"scope": "joined"}, {trip_id}),
        ({"scope": "all"}, {mine_id, trip_id}),
        ({"scope": "all", "q": "함께"}, {trip_id}),
    ):
        response = await client.get("/trips", params=params, cookies=guest)
        assert {row["trip_id"] for row in response.json()["data"]} == ids
    assert (await client.delete(path + "/members/me", cookies=owner)).status_code == 403
    assert (await client.delete(member, cookies=guest)).status_code == 403
    assert (await client.patch(member, json={"role": "editor"}, cookies=guest)).status_code == 403
    assert (await client.patch(member, json={"role": "co_owner"}, cookies=owner)).status_code == 422
    assert (await client.patch(member, json={"role": "editor"}, cookies=owner)).status_code == 204
    assert (
        await client.post(path + "/days", json={"day_index": 1}, cookies=guest)
    ).status_code == 201
    assert (await client.patch(member, json={"role": "viewer"}, cookies=owner)).status_code == 204
    assert (
        await client.post(path + "/days", json={"day_index": 2}, cookies=guest)
    ).status_code == 403
    assert (await client.delete(path + "/members/me", cookies=guest)).status_code == 204
    assert (await client.get(path, cookies=guest)).status_code == 403
    assert (await client.get("/trips?scope=joined", cookies=guest)).json()["data"] == []
    assert (await client.post(member + "/accept", cookies=guest)).status_code == 404


async def test_trashed_trip_excludes_members_and_pending_acceptance(
    client, verified_user, auth_cookies, session_factory
) -> None:
    owner = auth_cookies(verified_user[0])
    guest = auth_cookies(await _create_verified_user(session_factory, "joined@example.com"))
    created = await client.post("/trips", json={"title": "휴지통 여행"}, cookies=owner)
    path = "/trips/" + created.json()["data"]["trip_id"]
    for email in ("joined@example.com", "waiting@example.com"):
        response = await client.post(f"{path}/members", json={"email": email}, cookies=owner)
        assert response.status_code == 201
    pending = response.json()["data"]["companion_id"]
    waiting = auth_cookies(await _create_verified_user(session_factory, "waiting@example.com"))
    assert (
        await client.request("DELETE", path, json={"mode": "soft_delete"}, cookies=owner)
    ).status_code == 204
    assert (
        await client.post(f"{path}/members/{pending}/accept", cookies=waiting)
    ).status_code == 404
    for params in ("scope=joined", "scope=all&trashed=true", "scope=joined&trashed=true"):
        assert (await client.get(f"/trips?{params}", cookies=guest)).json()["data"] == []
    assert (
        len((await client.get("/trips?trashed=true&scope=all", cookies=owner)).json()["data"]) == 1
    )


async def test_pending_email_does_not_upgrade_or_duplicate_existing_link_member(
    client, verified_user, auth_cookies, session_factory
) -> None:
    from app.models.companion import TripCompanion

    owner = auth_cookies(verified_user[0])
    email = "linked@example.com"
    created = await client.post("/trips", json={"title": "중복 초대"}, cookies=owner)
    trip_id = created.json()["data"]["trip_id"]
    path = f"/trips/{trip_id}"
    invite = await client.post(
        path + "/members", json={"email": email, "role": "co_owner"}, cookies=owner
    )
    accept = f"{path}/members/{invite.json()['data']['companion_id']}/accept"
    user_id = await _create_verified_user(session_factory, email)
    guest = auth_cookies(user_id)
    # 과거 초대와 별도 가입 행이 공존하는 경우를 재현한다.
    async with session_factory() as db:
        now = datetime.now(UTC)
        linked = TripCompanion(
            trip_id=uuid.UUID(trip_id),
            user_id=uuid.UUID(user_id),
            role="viewer",
            joined_by_link=True,
            invited_at=now,
            joined_at=now,
        )
        db.add(linked)
        await db.commit()
    preview = await client.get(accept.removesuffix("/accept") + "/preview", cookies=guest)
    assert preview.json()["data"]["status"] == "joined"
    assert preview.json()["data"]["role"] == "viewer"
    assert (await client.post(accept, cookies=guest)).status_code == 204
    [member] = (await client.get(path, cookies=owner)).json()["data"]["companions"]
    assert member["companion_id"] == str(linked.companion_id)
    assert member["role"] == "viewer"
    target = f"{path}/members/{member['companion_id']}"
    assert (await client.patch(target, json={"role": "editor"}, cookies=owner)).status_code == 204
    async with session_factory() as db:
        row = await db.get(TripCompanion, linked.companion_id)
        assert row.joined_by_link and row.role == "editor"
    assert (await client.delete(target, cookies=owner)).status_code == 204
    assert (await client.post(accept, cookies=guest)).status_code == 404


async def test_reissue_pending_email_invite_rotates_once_without_auto_join(
    client, verified_user, auth_cookies, session_factory
) -> None:
    from sqlalchemy import select

    from app.models.email_queue import EmailQueue

    owner = auth_cookies(verified_user[0])
    email = "reissue@example.com"
    created = await client.post("/trips", json={"title": "재발급"}, cookies=owner)
    path = "/trips/" + created.json()["data"]["trip_id"]
    result = await client.post(
        path + "/members",
        json={"email": email, "role": "viewer", "display_name": "동행"},
        cookies=owner,
    )
    old = result.json()["data"]["companion_id"]
    guest = auth_cookies(await _create_verified_user(session_factory, email))
    reissue = f"{path}/members/{old}/reissue"
    assert (await client.post(reissue, cookies=guest)).status_code == 403
    results = await asyncio.gather(
        client.post(reissue, cookies=owner), client.post(reissue, cookies=owner)
    )
    assert sorted(r.status_code for r in results) == [204, 404]
    [new] = (await client.get(path, cookies=owner)).json()["data"]["companions"]
    assert new["companion_id"] != old
    assert new["user_id"] is new["joined_at"] is None
    assert new["invited_nickname"] == "동행" and new["role"] == "viewer"
    assert new["invited_email"] == email
    async with session_factory() as db:
        queued = await db.scalars(select(EmailQueue).where(EmailQueue.template == "trip_invite"))
        assert {(r.payload["companion_id"], r.status) for r in queued} == {
            (old, "suppressed"),
            (new["companion_id"], "pending"),
        }
    assert (await client.post(f"{path}/members/{old}/accept", cookies=guest)).status_code == 404
    member = f"{path}/members/{new['companion_id']}"
    assert (await client.post(member + "/accept", cookies=guest)).status_code == 204
    assert (await client.post(member + "/reissue", cookies=owner)).status_code == 409


async def _wait_for_trip_lock(db) -> None:
    from sqlalchemy import text

    # 다른 세션이 실제로 이 트랜잭션의 잠금을 기다리는 시점까지 동기화한다.
    blocked = text(
        "SELECT EXISTS (SELECT FROM pg_locks WHERE NOT granted "
        "AND pg_backend_pid() = ANY(pg_blocking_pids(pid)))"
    )
    async with asyncio.timeout(5):
        while not await db.scalar(blocked):  # noqa: ASYNC110 - PostgreSQL 잠금 대기는 이벤트가 없다.
            await asyncio.sleep(0.01)


@pytest.mark.parametrize("remove", [False, True])
async def test_waiting_edit_rechecks_membership_after_role_change(
    client, verified_user, auth_cookies, session_factory, remove
) -> None:
    from app.models.companion import TripCompanion
    from app.models.trip import Trip

    owner = auth_cookies(verified_user[0])
    email = "writer@example.com"
    guest = auth_cookies(await _create_verified_user(session_factory, email))
    created = await client.post("/trips", json={"title": "편집 전"}, cookies=owner)
    trip_id = uuid.UUID(created.json()["data"]["trip_id"])
    path = f"/trips/{trip_id}"
    invite = await client.post(
        path + "/members", json={"email": email, "role": "editor"}, cookies=owner
    )
    member_id = uuid.UUID(invite.json()["data"]["companion_id"])
    async with asyncio.TaskGroup() as group, session_factory() as db:
        await db.get(Trip, trip_id, with_for_update=True)
        member = await db.get(TripCompanion, member_id)
        if remove:
            await db.delete(member)
        else:
            member.role = "viewer"
        await db.flush()
        edit = group.create_task(
            client.patch(path, json={"title": "편집 후"}, headers={"If-Match": "1"}, cookies=guest)
        )
        await _wait_for_trip_lock(db)
        await db.commit()
    assert edit.result().status_code == 403
    assert (await client.get(path, cookies=owner)).json()["data"]["trip"]["title"] == "편집 전"


async def test_reissue_mail_queue_failure_keeps_previous_invite(
    client, verified_user, auth_cookies, session_factory, monkeypatch
) -> None:
    from sqlalchemy import select

    from app.models.email_queue import EmailQueue
    from app.services import trip

    owner = auth_cookies(verified_user[0])
    created = await client.post("/trips", json={"title": "재발급 취소"}, cookies=owner)
    trip_id = uuid.UUID(created.json()["data"]["trip_id"])
    path = f"/trips/{trip_id}"
    result = await client.post(
        path + "/members", json={"email": "retry@example.com"}, cookies=owner
    )
    old = result.json()["data"]["companion_id"]

    async def fail_enqueue(db, **kwargs):
        await db.flush()
        raise RuntimeError("대기열 오류")

    monkeypatch.setattr(trip, "enqueue_trip_invite_email", fail_enqueue)
    with pytest.raises(RuntimeError, match="대기열 오류"):
        async with session_factory() as db:
            await trip.reissue_email_invite(
                db,
                trip_id=trip_id,
                companion_id=uuid.UUID(old),
                actor_id=uuid.UUID(verified_user[0]),
            )
    [member] = (await client.get(path, cookies=owner)).json()["data"]["companions"]
    assert member["companion_id"] == old
    async with session_factory() as db:
        [mail] = (
            await db.scalars(select(EmailQueue).where(EmailQueue.template == "trip_invite"))
        ).all()
        assert mail.status == "pending" and mail.payload["companion_id"] == old


async def test_email_preview_requires_verified_match_and_does_not_accept(
    client, verified_user, auth_cookies, session_factory
) -> None:
    from app.models.user import User

    owner = auth_cookies(verified_user[0])
    email = "preview@example.com"
    trip = {"title": "동행 미리보기", "start_date": "2027-01-01", "end_date": "2027-01-03"}
    created = await client.post("/trips", json=trip, cookies=owner)
    trip_id = created.json()["data"]["trip_id"]
    path = f"/trips/{trip_id}"
    invited = await client.post(
        path + "/members", json={"email": email.upper(), "role": "co_owner"}, cookies=owner
    )
    member = f"{path}/members/{invited.json()['data']['companion_id']}"
    url = member + "/preview"
    assert (await client.get(url)).status_code == 401
    other = auth_cookies(await _create_verified_user(session_factory, "other@example.com"))
    denied = await client.get(url, cookies=other)
    assert denied.status_code == 403 and trip["title"] not in denied.text
    async with session_factory() as db:
        user = User(email=email, status="active")
        db.add(user)
        await db.commit()
        guest = auth_cookies(str(user.user_id))
        assert (await client.get(url, cookies=guest)).status_code == 403
        user.email_verified_at = datetime.now(UTC)
        await db.commit()

    expected = {**trip, "trip_id": trip_id, "role": "co_owner", "status": "available"}
    for _ in range(2):
        preview = await client.get(url, cookies=guest)
        assert preview.status_code == 200, preview.text
        assert preview.headers["cache-control"] == "no-store"
        assert preview.json()["data"] == expected
    assert (await client.get(path, cookies=guest)).status_code == 403
    assert (await client.post(member + "/accept", cookies=other)).status_code == 403
    assert (await client.post(member + "/accept", cookies=guest)).status_code == 204
    assert (await client.post(member + "/accept", cookies=guest)).status_code == 204
    joined = await client.get(url, cookies=guest)
    assert joined.json()["data"] == {**expected, "status": "joined"}
    assert (await client.delete(member, cookies=owner)).status_code == 204
    assert (await client.get(url, cookies=guest)).status_code == 404


async def test_email_preview_for_existing_user_and_deleted_trip(
    client, verified_user, auth_cookies, session_factory
) -> None:
    owner = auth_cookies(verified_user[0])
    email = "joined-preview@example.com"
    guest = auth_cookies(await _create_verified_user(session_factory, email))
    created = await client.post("/trips", json={"title": "날짜 미정"}, cookies=owner)
    path = "/trips/" + created.json()["data"]["trip_id"]
    invited = await client.post(path + "/members", json={"email": email}, cookies=owner)
    member = f"{path}/members/{invited.json()['data']['companion_id']}"
    url = member + "/preview"
    data = (await client.get(url, cookies=guest)).json()["data"]
    assert data["start_date"] is data["end_date"] is None
    assert data["status"] == "joined" and data["role"] == "editor"
    assert (await client.post(member + "/accept", cookies=guest)).status_code == 204
    deleted = await client.request("DELETE", path, json={"mode": "soft_delete"}, cookies=owner)
    assert deleted.status_code == 204
    assert (await client.get(url, cookies=guest)).status_code == 404
