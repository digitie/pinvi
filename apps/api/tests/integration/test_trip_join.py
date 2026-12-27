"""동행 링크 권한, 중복, 승인 경쟁과 탈퇴 후 재신청."""

import asyncio
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any
from unittest.mock import Mock

import pytest
from httpx import AsyncClient
from sqlalchemy import select, update

from app.core.security import decode_access_token
from app.models.companion import TripCompanion
from app.models.trip import Trip
from app.models.trip_join import TripJoinInvite
from app.models.user import User
from app.services.realtime_broker import realtime_broker
from tests.integration._ops_outbox import outbox_rows
from tests.integration.test_trips_api import _create_verified_user

pytestmark = pytest.mark.asyncio
GROUP = {"mode": "group", "max_uses": 2}


@pytest.fixture
async def trip(client, verified_user, auth_cookies):
    owner = auth_cookies(verified_user[0])
    created = await client.post("/trips", json={"title": "남해 동행"}, cookies=owner)
    assert created.status_code == 201, created.text
    return "/trips/" + created.json()["data"]["trip_id"], owner


def _mutation(body: dict[str, str], cookies: dict[str, str]) -> dict[str, str]:
    return {**body, "expected_user_id": str(decode_access_token(cookies["pinvi_access"])["sub"])}


async def _issue(
    client: AsyncClient, trip: tuple[str, dict[str, str]], **options: Any
) -> tuple[str, dict[str, str]]:
    path, owner = trip
    result = await client.post(path + "/join-invites", cookies=owner, json=options)
    assert result.status_code == 201, result.text
    data = result.json()["data"]
    assert data["email_bound"] == bool(options.get("email"))
    assert data["email"] is None
    assert "/join/" + path.split("/")[-1] + "/" in data["url"]
    return data["invite_id"], {"token": data["url"].rsplit("/", 1)[1]}


async def _list(client: AsyncClient, trip: tuple[str, dict[str, str]]) -> dict[str, Any]:
    path, owner = trip
    result = await client.get(path + "/join-invites", cookies=owner)
    assert result.status_code == 200, result.text
    return dict(result.json()["data"])


async def test_single_preview_idempotency_and_revocation(
    client, trip, session_factory, auth_cookies, monkeypatch
):
    path, owner = trip
    guest = auth_cookies(await _create_verified_user(session_factory, "guest@example.com"))
    invite_id, body = await _issue(client, trip)
    link = path + "/join-invites/" + invite_id
    assert (await client.post(path + "/join-invites", cookies=guest, json={})).status_code == 403
    assert (await client.get(path + "/join-invites", cookies=guest)).status_code == 403
    assert (await client.delete(link, cookies=guest)).status_code == 403
    assert (await client.post(path + "/join", json=body)).status_code == 401
    preview = await client.post(path + "/join-preview", json=body)
    assert preview.json()["data"]["status"] == "available"
    assert set(preview.json()["data"]) == {
        "email_bound",
        "trip_id",
        "title",
        "start_date",
        "end_date",
        "role",
        "mode",
        "status",
        "expires_at",
    }
    assert (await client.post(path + "/join-preview", json={"token": invite_id})).status_code == 404
    assert (await client.post(path + "/join", json=_mutation(body, owner), cookies=owner)).json()[
        "data"
    ]["status"] == "owner"
    assert (
        await client.post(path + "/join-decline", json=_mutation(body, guest), cookies=guest)
    ).status_code == 204
    listed = await _list(client, trip)
    assert listed["invites"][0]["used_count"] == 0
    assert body["token"] not in str(listed) and "token_hash" not in str(listed)
    assert (await client.get(path, cookies=guest)).status_code == 403

    publish = Mock()
    monkeypatch.setattr(realtime_broker, "publish_event_nowait", publish)
    results = await asyncio.gather(
        *(client.post(path + "/join", json=_mutation(body, guest), cookies=guest) for _ in range(2))
    )
    assert [r.json()["data"]["status"] for r in results] == ["joined", "joined"]
    publish.assert_called_once()
    assert publish.call_args.kwargs["event_type"] == "trip.member_changed"
    assert set(publish.call_args.kwargs["payload"]) == {"action", "companion_id"}
    assert (await _list(client, trip))["invites"][0]["used_count"] == 1
    assert (await client.delete(link, cookies=owner)).status_code == 204
    assert (await client.post(path + "/join-preview", json=body)).status_code == 404
    assert (
        await client.post(path + "/join", json=_mutation(body, guest), cookies=guest)
    ).status_code == 404
    assert (await client.get(path, cookies=guest)).status_code == 200
    _, edit = await _issue(client, trip, role="editor")
    repeated = await client.post(path + "/join", json=_mutation(edit, guest), cookies=guest)
    assert repeated.json()["data"]["role"] == "viewer"
    assert (await _list(client, trip))["invites"][0]["used_count"] == 0


@pytest.mark.parametrize("pending,link", [("co_owner", "viewer"), ("viewer", "editor")])
async def test_verified_email_consumes_pending_without_role_escalation(
    client, trip, session_factory, auth_cookies, pending, link
):
    path, owner = trip
    email = "target@example.com"
    old = await client.post(
        path + "/members", cookies=owner, json={"email": email, "role": pending}
    )
    companion_id = old.json()["data"]["companion_id"]
    invite_id, body = await _issue(client, trip, email=email.upper(), role=link)
    other = auth_cookies(await _create_verified_user(session_factory, "other@example.com"))
    guest_id = await _create_verified_user(session_factory, email)
    guest = auth_cookies(guest_id)
    wrong = await client.post(path + "/join-preview", cookies=other, json=body)
    assert wrong.json()["data"]["email_bound"] is True
    [listed] = (await _list(client, trip))["invites"]
    assert listed["email_bound"] is True and listed["email"] is None
    assert wrong.json()["data"]["status"] == "wrong_account"
    assert email not in wrong.text.lower()
    for endpoint in ("/join", "/join-decline"):
        assert (
            await client.post(path + endpoint, cookies=other, json=_mutation(body, other))
        ).status_code == 403
    async with session_factory() as db:
        invite = await db.get(TripJoinInvite, uuid.UUID(invite_id))
        assert invite.token_hash != body["token"] and invite.email_hash != email
        user = await db.get(User, uuid.UUID(guest_id))
        user.email_verified_at = None
        await db.commit()
        assert (
            await client.post(path + "/join", cookies=guest, json=_mutation(body, guest))
        ).status_code == 403
        user.email_verified_at = datetime.now(UTC)
        await db.commit()
    joined = await client.post(path + "/join", cookies=guest, json=_mutation(body, guest))
    assert joined.json()["data"]["status"] == "joined"
    assert joined.json()["data"]["role"] == "viewer"
    async with session_factory() as db:
        [row] = (await db.scalars(select(TripCompanion))).all()
        assert str(row.companion_id) == companion_id
        assert row.joined_by_link and row.joined_at and str(row.user_id) == guest_id
        assert row.role == "viewer" and row.invited_email is None


async def test_bound_decline_and_single_last_seat(client, trip, session_factory, auth_cookies):
    path, _ = trip
    email = "first@example.com"
    first = auth_cookies(await _create_verified_user(session_factory, email))
    second = auth_cookies(await _create_verified_user(session_factory, "second@example.com"))
    _, bound = await _issue(client, trip, email=email)
    assert (
        await client.post(path + "/join-decline", cookies=first, json=_mutation(bound, first))
    ).status_code == 204
    assert (
        await client.post(path + "/join", cookies=first, json=_mutation(bound, first))
    ).status_code == 403
    preview = await client.post(
        path + "/join-preview",
        headers={"Authorization": "Bearer " + first["pinvi_access"]},
        json=bound,
    )
    assert preview.json()["data"]["status"] == "declined"
    _, body = await _issue(client, trip)
    results = await asyncio.gather(
        *(client.post(path + "/join", json=_mutation(body, c), cookies=c) for c in (first, second))
    )
    assert sorted(r.status_code for r in results) == [200, 409]
    assert (await _list(client, trip))["invites"][0]["used_count"] == 1


async def test_group_cancellation_and_owner_decline(client, trip, session_factory, auth_cookies):
    path, owner = trip
    guest = auth_cookies(await _create_verified_user(session_factory, "request@example.com"))
    _, body = await _issue(client, trip, **GROUP)
    decision = path + "/join-requests/"
    results = await asyncio.gather(
        *(client.post(path + "/join", json=_mutation(body, guest), cookies=guest) for _ in range(2))
    )
    assert [r.json()["data"]["status"] for r in results] == ["pending", "pending"]
    assert (await client.get(path, cookies=guest)).status_code == 403
    [old] = (await _list(client, trip))["requests"]
    assert (
        await client.post(path + "/join-decline", json=_mutation(body, guest), cookies=guest)
    ).status_code == 204
    assert (await _list(client, trip))["requests"] == []
    assert (
        await client.post(path + "/join", json=_mutation(body, guest), cookies=guest)
    ).status_code == 200
    [new] = (await _list(client, trip))["requests"]
    assert new["request_id"] != old["request_id"]
    approve = {"decision": "approve"}
    assert (
        await client.post(decision + old["request_id"], cookies=owner, json=approve)
    ).status_code == 409
    current = decision + new["request_id"]
    assert (await client.post(current, cookies=guest, json=approve)).status_code == 403
    assert (
        await client.post(current, cookies=owner, json={"decision": "decline"})
    ).status_code == 204
    assert (await client.post(current, cookies=owner, json=approve)).status_code == 409
    [notice] = [r for r in await outbox_rows(session_factory) if r.category == "trip_join_declined"]
    assert notice.recipient == "user:" + _mutation(body, guest)["expected_user_id"]
    assert "거절" in notice.payload["text"] and body["token"] not in str(notice.payload)
    assert (
        await client.post(path + "/join", cookies=guest, json=_mutation(body, guest))
    ).status_code == 403
    assert (await _list(client, trip))["invites"][0]["used_count"] == 0


async def test_group_concurrent_approvals_respect_limit(
    client, trip, session_factory, auth_cookies, monkeypatch
):
    path, owner = trip
    _, body = await _issue(client, trip, role="editor", **GROUP)
    for i in range(3):
        guest = auth_cookies(await _create_verified_user(session_factory, f"guest{i}@example.com"))
        result = await client.post(path + "/join", json=_mutation(body, guest), cookies=guest)
        assert result.json()["data"]["status"] == "pending"
    requests = (await _list(client, trip))["requests"]
    assert len(requests) == 3
    publish = Mock()
    monkeypatch.setattr(realtime_broker, "publish_event_nowait", publish)
    results = await asyncio.gather(
        *(
            client.post(
                path + "/join-requests/" + item["request_id"],
                cookies=owner,
                json={"decision": "approve"},
            )
            for item in requests
        )
    )
    assert sorted(r.status_code for r in results) == [204, 204, 409]
    assert publish.call_count == 2
    listed = await _list(client, trip)
    assert listed["requests"] == [] and listed["invites"][0]["used_count"] == 2
    assert (await client.post(path + "/join-preview", json=body)).json()["data"]["status"] == "full"
    async with session_factory() as db:
        members = (await db.scalars(select(TripCompanion))).all()
        assert len(members) == 2
        assert all(
            m.joined_by_link and m.role == "editor" and m.invited_email is None for m in members
        )


@pytest.mark.parametrize("leave", [True, False])
async def test_group_after_removal_requires_new_approval(
    client, trip, session_factory, auth_cookies, leave
):
    path, owner = trip
    guest = auth_cookies(await _create_verified_user(session_factory, "again@example.com"))
    _, body = await _issue(client, trip, **GROUP)
    decision = path + "/join-requests/"
    approve = {"decision": "approve"}
    assert (
        await client.post(path + "/join", json=_mutation(body, guest), cookies=guest)
    ).status_code == 200
    [first] = (await _list(client, trip))["requests"]
    old = decision + first["request_id"]
    assert (await client.post(old, json=approve, cookies=owner)).status_code == 204
    [member] = (await client.get(path, cookies=owner)).json()["data"]["companions"]
    target = "me" if leave else member["companion_id"]
    assert (
        await client.delete(path + "/members/" + target, cookies=guest if leave else owner)
    ).status_code == 204
    assert (await client.post(old, json=approve, cookies=owner)).status_code == 409
    again = await client.post(path + "/join", json=_mutation(body, guest), cookies=guest)
    assert again.json()["data"]["status"] == "pending"
    assert (await client.get(path, cookies=guest)).status_code == 403
    [second] = (await _list(client, trip))["requests"]
    assert second["request_id"] != first["request_id"]
    assert (
        await client.post(decision + second["request_id"], json=approve, cookies=owner)
    ).status_code == 204
    assert (await client.get(path, cookies=guest)).status_code == 200


async def test_email_acceptance_then_leaving_cancels_group_request(
    client, trip, session_factory, auth_cookies
):
    path, owner = trip
    email = "email@example.com"
    pending = await client.post(path + "/members", cookies=owner, json={"email": email})
    accept = path + "/members/" + pending.json()["data"]["companion_id"] + "/accept"
    guest = auth_cookies(await _create_verified_user(session_factory, email))
    _, body = await _issue(client, trip, **GROUP)
    assert (
        await client.post(path + "/join", cookies=guest, json=_mutation(body, guest))
    ).status_code == 200
    [request] = (await _list(client, trip))["requests"]
    assert (await client.post(accept, cookies=guest)).status_code == 204
    assert (await client.delete(path + "/members/me", cookies=guest)).status_code == 204
    assert (await _list(client, trip))["requests"] == []
    old = path + "/join-requests/" + request["request_id"]
    assert (await client.post(old, cookies=owner, json={"decision": "approve"})).status_code == 409


@pytest.mark.parametrize("reason", ["expired", "revoked", "deleted", "disabled"])
async def test_group_rechecks_before_approval(client, trip, session_factory, auth_cookies, reason):
    path, owner = trip
    guest_id = await _create_verified_user(session_factory, "approve@example.com")
    guest = auth_cookies(guest_id)
    invite_id, body = await _issue(client, trip, **GROUP)
    assert (
        await client.post(path + "/join", cookies=guest, json=_mutation(body, guest))
    ).status_code == 200
    [item] = (await _list(client, trip))["requests"]
    decision = path + "/join-requests/" + item["request_id"]
    async with session_factory() as db:
        if reason == "expired":
            await db.execute(
                update(TripJoinInvite).values(expires_at=datetime.now(UTC) - timedelta(days=1))
            )
        elif reason == "revoked":
            assert (
                await client.delete(path + "/join-invites/" + invite_id, cookies=owner)
            ).status_code == 204
        elif reason == "disabled":
            await db.execute(
                update(User).where(User.user_id == uuid.UUID(guest_id)).values(is_active=False)
            )
        else:
            await db.execute(update(Trip).values(deleted_at=datetime.now(UTC)))
        await db.commit()
    result = await client.post(decision, json={"decision": "approve"}, cookies=owner)
    assert result.status_code == (403 if reason == "disabled" else 404)
    if reason != "disabled":
        assert (await client.post(path + "/join-preview", json=body)).status_code == 404
        assert (
            await client.post(path + "/join", json=_mutation(body, guest), cookies=guest)
        ).status_code == 404
    async with session_factory() as db:
        assert await db.scalar(select(TripCompanion)) is None


async def test_expected_account_and_final_role_on_approval(
    client, trip, session_factory, auth_cookies
):
    path, owner = trip
    email = "limited@example.com"
    pending = await client.post(
        path + "/members", cookies=owner, json={"email": email, "role": "viewer"}
    )
    assert pending.status_code == 201
    guest_id = await _create_verified_user(session_factory, email)
    guest = auth_cookies(guest_id)
    _, body = await _issue(client, trip, role="editor", **GROUP)
    for endpoint in ("/join", "/join-decline"):
        assert (await client.post(path + endpoint, cookies=guest, json=body)).status_code == 422
        assert (
            await client.post(path + endpoint, cookies=guest, json=_mutation(body, owner))
        ).status_code == 409
    assert (await _list(client, trip))["requests"] == []
    request = _mutation(body, guest)
    assert (await client.post(path + "/join", json=request, cookies=guest)).json()["data"][
        "role"
    ] == "viewer"
    [item] = (await _list(client, trip))["requests"]
    assert item["role"] == "viewer"
    approve = await client.post(
        path + "/join-requests/" + item["request_id"], json={"decision": "approve"}, cookies=owner
    )
    assert approve.status_code == 204, approve.text
    assert (
        await client.post(path + "/join-decline", json=request, cookies=guest)
    ).status_code == 409
    [notice] = [r for r in await outbox_rows(session_factory) if r.category == "trip_join_approved"]
    assert notice.recipient == f"user:{guest_id}" and notice.status == "pending"
    assert "승인" in notice.payload["text"] and email not in str(notice.payload)
    async with session_factory() as db:
        [member] = (await db.scalars(select(TripCompanion))).all()
        assert member.role == "viewer" and member.joined_by_link


async def test_active_account_required_on_join_and_approval(
    client, trip, session_factory, auth_cookies
):
    path, owner = trip
    guest_id = await _create_verified_user(session_factory, "profile@example.com")
    guest = auth_cookies(guest_id)
    _, group = await _issue(client, trip, **GROUP)
    _, single = await _issue(client, trip)
    assert (
        await client.post(path + "/join", json=_mutation(group, guest), cookies=guest)
    ).status_code == 200
    [item] = (await _list(client, trip))["requests"]
    async with session_factory() as db:
        await db.execute(
            update(User).where(User.user_id == uuid.UUID(guest_id)).values(status="pending_profile")
        )
        await db.commit()
    assert (
        await client.post(path + "/join", json=_mutation(single, guest), cookies=guest)
    ).status_code == 403
    assert (await _list(client, trip))["requests"] == []
    denied = await client.post(
        path + "/join-requests/" + item["request_id"], json={"decision": "approve"}, cookies=owner
    )
    assert denied.status_code == 403
    assert not any(r.category == "trip_join_approved" for r in await outbox_rows(session_factory))
