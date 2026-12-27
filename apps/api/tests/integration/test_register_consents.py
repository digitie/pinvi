"""회원가입 시 약관 동의 저장 흐름."""

from __future__ import annotations

import uuid

import pytest
from sqlalchemy import select

from app.models.user_consent import UserConsent

pytestmark = pytest.mark.asyncio


def _register_payload() -> dict[str, object]:
    return {
        "email": f"user-{uuid.uuid4()}@example.com",
        "password": "secret-pw-12345",
        "nickname": "약관사용자",
        "consents": [
            {"consent_type": "tos", "version": "v1.0"},
            {"consent_type": "privacy", "version": "v1.0"},
            {"consent_type": "lbs_tos", "version": "v1.0"},
            {"consent_type": "location_collection", "version": "v1.0"},
            {"consent_type": "marketing", "version": "v1.0"},
        ],
    }


async def test_register_records_signup_consents(client, session_factory) -> None:
    resp = await client.post("/auth/register", json=_register_payload())

    assert resp.status_code == 201
    user_id = uuid.UUID(resp.json()["data"]["user"]["user_id"])

    async with session_factory() as db:
        rows = list(
            (
                await db.execute(
                    select(UserConsent)
                    .where(UserConsent.user_id == user_id)
                    .order_by(UserConsent.consent_type)
                )
            ).scalars()
        )

    assert {row.consent_type for row in rows} == {
        "tos",
        "privacy",
        "lbs_tos",
        "location_collection",
        "marketing",
    }
    assert {row.version for row in rows} == {"v1.0"}
    assert all(row.withdrawn_at is None for row in rows)


async def test_register_rejects_missing_required_consent(client) -> None:
    payload = _register_payload()
    payload["consents"] = [{"consent_type": "tos", "version": "v1.0"}]

    resp = await client.post("/auth/register", json=payload)

    assert resp.status_code == 422
    assert resp.json()["error"]["code"] == "VALIDATION_ERROR"


async def test_new_account_can_accept_an_earlier_invite_after_verification(
    client, verified_user, auth_cookies, session_factory
) -> None:
    """수신자 가입 전 메일을 보내도 가입·인증·미리보기 뒤에 직접 참여할 수 있다."""
    from urllib.parse import parse_qs, urlsplit

    from app.models.email_queue import EmailQueue

    owner = auth_cookies(verified_user[0])
    signup = _register_payload()
    created = await client.post("/trips", json={"title": "동행 수락"}, cookies=owner)
    trip_id = created.json()["data"]["trip_id"]
    path = f"/trips/{trip_id}"
    pending = await client.post(
        f"{path}/members", json={"email": signup["email"], "role": "viewer"}, cookies=owner
    )
    member = f"{path}/members/{pending.json()['data']['companion_id']}"
    assert (await client.post("/auth/register", json=signup)).status_code == 201
    async with session_factory() as db:
        mail = await db.scalar(
            select(EmailQueue).where(
                EmailQueue.to_email == signup["email"], EmailQueue.template == "verify_email"
            )
        )
        assert mail is not None
        code = parse_qs(urlsplit(mail.payload["verify_url"]).query)["token"][0]
    assert (await client.post("/auth/verify-email", json={"token": code})).status_code == 200
    assert (await client.get(member + "/preview")).json()["data"]["status"] == "available"
    assert (await client.get(path)).status_code == 403
    assert (await client.post(member + "/accept")).status_code == 204
    assert (await client.get(path)).status_code == 200
    trips = (await client.get("/trips?scope=joined")).json()["data"]
    assert [row["trip_id"] for row in trips] == [trip_id]
