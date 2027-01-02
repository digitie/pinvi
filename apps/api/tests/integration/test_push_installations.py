"""Local Postgres only. No sender runs in the ASGI test transport."""

from typing import Any
from uuid import UUID, uuid4

import pytest
from cryptography.fernet import Fernet
from pydantic import SecretStr
from sqlalchemy import select

from app.core.config import settings
from app.models import PushDelivery, PushInstallation, TravelNotificationPreference
from app.services.auth_session import issue_user_session

pytestmark = pytest.mark.asyncio
PREF = "/users/me/travel-notification-preferences"
HISTORY = "/users/me/travel-notifications"
DEVICES = "/users/me/push-installations/"


async def test_consent_patch(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any
) -> None:
    uid = verified_user[0]
    client.cookies.update(auth_cookies(uid))
    defaults = (await client.get(PREF)).json()["data"]
    assert defaults["push"]["send_time"] == "08:00"
    assert defaults["push"]["departure_days"] == defaults["telegram"]["departure_days"] == []
    for invalid in [
        {"departure_days": [1, 1]},
        {"departure_days": [True]},
        {"weekday": 7},
        {"send_time": "24:00"},
        {"daily": None},
    ]:
        assert (await client.patch(PREF, json={"push": invalid})).status_code == 422
    body = {"push": {"daily": True, "weather": True}, "telegram": {"departure_days": [7, 1]}}
    result = (await client.patch(PREF, json=body)).json()["data"]
    assert result["push"]["daily"] and result["telegram"] == body["telegram"]
    async with session_factory() as db:
        pref = await db.get(TravelNotificationPreference, (UUID(uid), "push"))
        version = pref.version
        assert pref.weather_enabled_at
    await client.patch(PREF, json=body)
    result = (await client.patch(PREF, json={"telegram": {"departure_days": []}})).json()["data"]
    assert result["push"]["daily"] and result["telegram"]["departure_days"] == []
    async with session_factory() as db:
        assert (await db.get(TravelNotificationPreference, (UUID(uid), "push"))).version == version


async def test_registration_and_logout(
    client: Any, verified_user: Any, session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(
        settings, "pinvi_push_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    uid = UUID(verified_user[0])
    async with session_factory() as db:
        login = await issue_user_session(db, user_id=uid)
        await db.commit()
    client.cookies.update(
        {"pinvi_access": login.access_token, "pinvi_refresh": login.refresh_token}
    )
    path = DEVICES + str(uuid4())
    body = {"token": "synthetic-one", "preview": False}
    for _ in range(2):
        assert (await client.put(path, json=body)).json() == {"data": {"ok": True}}
    assert (await client.put(DEVICES + str(uuid4()), json=body)).status_code == 409
    body["token"] = "synthetic-two"
    assert (await client.put(path, json=body)).status_code == 200
    async with session_factory() as db:
        device = await db.scalar(select(PushInstallation))
        assert device.family_id and device.token_version == 2
        assert device.token_ciphertext and "synthetic" not in device.token_ciphertext
    assert (await client.post(path + "/test")).status_code == 200
    assert (await client.post(path + "/test")).status_code == 429
    page = (await client.get(HISTORY)).json()["data"]
    assert page["items"][0]["kind"] == "test"
    assert page["items"][0]["status"] == "pending"
    assert "synthetic" not in str(page)
    assert (await client.post("/auth/logout")).status_code == 204
    async with session_factory() as db:
        device = await db.scalar(select(PushInstallation))
        assert (
            device.revoked_at
            and device.token_ciphertext is None
            and device.token_fingerprint is None
        )
        assert await db.scalar(select(PushDelivery.status)) == "skipped"


async def test_owner_isolation_and_cursor(
    client: Any,
    verified_user: Any,
    auth_cookies: Any,
    session_factory: Any,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from datetime import UTC, datetime

    from app.models.user import User

    monkeypatch.setattr(
        settings, "pinvi_push_encryption_key", SecretStr(Fernet.generate_key().decode())
    )
    async with session_factory() as db:
        other = User(
            email=f"{uuid4()}@pinvi.test",
            nickname="other",
            status="active",
            email_verified_at=datetime.now(UTC),
        )
        db.add(other)
        await db.commit()
    owner = auth_cookies(verified_user[0])
    client.cookies.update(owner)
    for i in range(2):
        path = DEVICES + str(uuid4())
        body = {"token": f"fake-device-{i}", "preview": False}
        assert (await client.put(path, json=body)).status_code == 200
        assert (await client.post(path + "/test")).status_code == 200
    first = (await client.get(HISTORY, params={"limit": 1})).json()["data"]
    second = (await client.get(HISTORY, params={"cursor": first["next_cursor"]})).json()["data"]
    assert second["items"][0]["id"] != first["items"][0]["id"]
    assert second["next_cursor"] is None
    client.cookies.update(auth_cookies(str(other.user_id)))
    assert (await client.get(HISTORY)).json()["data"]["items"] == []
    assert (await client.get(HISTORY, params={"cursor": first["next_cursor"]})).status_code == 422
    assert (await client.put(path, json=body)).status_code == 409
    assert (await client.post(path + "/test")).status_code == 404
    await client.delete(path)
    client.cookies.update(owner)
    assert (await client.post(path + "/test")).status_code == 429
    assert (await client.delete(path)).json() == {"data": {"ok": True}}
    assert (await client.post(path + "/test")).status_code == 404
    client.cookies.update(auth_cookies(str(other.user_id)))
    assert (await client.put(path, json=body)).status_code == 200
    assert (await client.get(HISTORY)).json()["data"]["items"] == []


async def test_migration_round_trip(session_factory: Any, monkeypatch: pytest.MonkeyPatch) -> None:
    from unittest.mock import AsyncMock

    from alembic.config import Config
    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from alembic.script import ScriptDirectory
    from sqlalchemy import Connection, inspect, text

    from app.services import cache_target_final_boundary as boundary
    from tests.integration import test_cache_target_causal_canary as canary

    # 0124 당시에 생성된 감사 기록을 재현한다.
    monkeypatch.setattr(boundary, "_schema_revision", AsyncMock(return_value="20261228_0124"))

    await canary.test_final_boundary_appends_exact_audit_and_replays_only_exact_evidence(
        session_factory
    )

    def round_trip(conn: Connection) -> None:
        script = ScriptDirectory.from_config(Config("alembic.ini")).get_revision("20261228_0124")
        assert script is not None
        audit = text(
            "SELECT transaction_id, schema_revision, evidence_sha256 "
            "FROM app.ktm_cache_target_boundary_audits"
        )
        original = conn.execute(audit).one()
        assert original.schema_revision == "20261228_0124"
        with Operations.context(MigrationContext.configure(conn)):
            scripts = ScriptDirectory.from_config(Config("alembic.ini"))
            newer = [scripts.get_revision(name) for name in ("20270102_0126", "20261229_0125")]
            for revision in newer:
                assert revision is not None
                revision.module.downgrade()
            script.module.downgrade()
            assert conn.execute(audit).one() == original
            assert not inspect(conn).has_table("push_installations", schema="app")
            assert inspect(conn).has_table("telegram_notification_preferences", schema="app")
            script.module.upgrade()
            for revision in reversed(newer):
                assert revision is not None
                revision.module.upgrade()
            assert conn.execute(audit).one() == original
            assert inspect(conn).has_table("push_deliveries", schema="app")

    async with session_factory() as db:
        connection = await db.connection()
        await connection.run_sync(round_trip)
