"""관리자와 일반 사용자의 로그인이 서로의 API를 열지 않는다 — `docs/architecture/admin-login.md`."""

from __future__ import annotations

import re
import uuid
from collections.abc import AsyncIterator, Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
import pytest_asyncio
from fastapi.dependencies.models import Dependant
from fastapi.routing import APIRoute, RouteContext, iter_route_contexts
from httpx import ASGITransport, AsyncClient
from pydantic import SecretStr
from sqlalchemy import select

from app.core.config import Settings, settings
from app.core.deps import get_current_user_id
from app.core.ip_hash import client_ip_hash
from app.models.admin_account import AdminAccount, AdminAuthEvent
from app.models.audit import AdminAuditLog
from app.models.session import UserSession
from app.models.user import User
from app.services.admin_audit import append_admin_audit
from app.services.admin_role_transition import (
    RESTORE_ACTION,
    REVOKE_ACTION,
    AdminRoleTransitionError,
    apply_changes,
    plan_restore,
    plan_revoke,
)
from tests.integration._admin_web import (
    ACCOUNT_HEADER,
    ADMIN_PROXY_SECRET,
    SECRET_HEADER,
    admin_headers,
)

WEB = {SECRET_HEADER: ADMIN_PROXY_SECRET}


@pytest_asyncio.fixture
async def raw(session_factory) -> AsyncIterator[AsyncClient]:  # type: ignore[no-untyped-def]
    """관리 화면 웹 서버의 대역이 없는 client."""
    from app.main import app

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        yield client


@pytest.fixture
def unlimited(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "pinvi_rate_limit_enabled", False)


async def _user(session_factory: Any, *, roles: list[str]) -> uuid.UUID:
    async with session_factory() as db:
        user = User(
            email=f"{uuid.uuid4().hex}@pinvi.test",
            nickname="사람",
            status="active",
            roles=roles,
            email_verified_at=datetime.now(UTC),
        )
        db.add(user)
        await db.commit()
        return user.user_id


def _account(username: str = "root", **changes: Any) -> dict[str, Any]:
    return {
        "id": str(uuid.uuid4()),
        "username": username,
        "roles": ["admin", "operator", "cpo"],
        "active": True,
        **changes,
    }


async def _sync(client: AsyncClient, *accounts: dict[str, Any], at: datetime | None = None) -> int:
    response = await client.put(
        "/admin/internal/accounts",
        json={"listed_at": (at or datetime.now(UTC)).isoformat(), "accounts": list(accounts)},
        headers=WEB,
    )
    return response.status_code


def _callables(dependant: Dependant) -> Iterator[Any]:
    for child in dependant.dependencies:
        yield child.call
        yield from _callables(child)


def _routes() -> list[RouteContext]:
    from app.main import app

    return [
        route
        for route in iter_route_contexts(app.routes)
        if isinstance(route.original_route, APIRoute)
    ]


def _requests(route: RouteContext) -> Iterator[tuple[str, str]]:
    path = re.sub(r"\{[^}]+\}", str(uuid.uuid4()), route.path)
    for method in route.methods - {"HEAD", "OPTIONS"}:
        yield method, path


async def test_user_session_opens_no_admin_api(
    raw, session_factory, auth_cookies, unlimited
) -> None:
    """옛 관리자 권한이 남은 일반 계정으로도, 비밀 없이 계정 ID만 붙여도 열리지 않는다."""
    user_id = await _user(session_factory, roles=["user", "admin", "operator", "cpo"])
    raw.cookies.update(auth_cookies(str(user_id)))
    forged = {**admin_headers(user_id), SECRET_HEADER: "x" * 40}
    routes = [route for route in _routes() if route.path.startswith("/admin")]
    assert len(routes) > 100
    opened = []
    for route in routes:
        guards = [
            call
            for call in _callables(route.dependant)
            if getattr(call, "__module__", "") == "app.core.rbac"
        ]
        assert guards, f"권한 확인이 없는 관리 API: {route.path}"
        for method, path in _requests(route):
            for headers in ({}, forged):
                response = await raw.request(method, path, headers=headers)
                if response.status_code != 404:
                    opened.append((method, route.path, response.status_code))
    assert opened == []


@pytest.mark.parametrize(
    ("secret", "fault"),
    [
        ("", "missing"),
        (" " * 40, "missing"),
        ("short-secret", "invalid"),
        ("한" * 40, "invalid"),
        ("with space " * 4, "invalid"),
        ("shared-service-token-0123456789abcdef", "reused"),
    ],
)
async def test_broken_secret_closes_only_the_admin_api(
    raw, session_factory, auth_cookies, unlimited, monkeypatch, secret: str, fault: str
) -> None:
    """비밀이 없거나 짧거나 다른 토큰과 같으면, 그 값을 그대로 보내도 관리 API는 열리지 않고 나머지는 답한다."""
    admin = _account()
    await _sync(raw, admin)
    monkeypatch.setattr(settings, "pinvi_admin_proxy_secret", SecretStr(secret))
    monkeypatch.setattr(
        settings,
        "pinvi_kor_travel_transport_service_token",
        SecretStr("shared-service-token-0123456789abcdef"),
    )
    sent = [(SECRET_HEADER.encode(), secret.encode())]
    account = [sent[0], (ACCOUNT_HEADER.encode(), admin["id"].encode())]
    opened = [
        (method, route.path, response.status_code)
        for route in _routes()
        if route.path.startswith("/admin")
        for method, path in _requests(route)
        for headers in ([], sent, account)
        if (response := await raw.request(method, path, headers=headers)).status_code != 503
    ]
    assert opened == []

    assert (await raw.get("/health")).status_code == 200
    health = await raw.get("/health/admin-login")
    assert (health.status_code, health.json()) == (503, {"ready": False})
    assert settings.admin_proxy_problem() == fault
    user_id = await _user(session_factory, roles=["user"])
    raw.cookies.update(auth_cookies(str(user_id)))
    assert (await raw.get("/auth/me")).status_code == 200


async def test_empty_sync_tells_whether_the_secret_matches(raw, session_factory) -> None:
    """배포 확인이 쓰는 구분이다. 빈 목록 요청은 비밀이 맞으면 422, 틀리면 404이고 계정을 바꾸지 않는다."""
    await _sync(raw, _account())
    for headers, expected in ((WEB, 422), ({SECRET_HEADER: "x" * 40}, 404), ({}, 404)):
        response = await raw.put("/admin/internal/accounts", json={}, headers=headers)
        assert response.status_code == expected
    async with session_factory() as db:
        assert [row.active for row in await db.scalars(select(AdminAccount))] == [True]


def test_broken_secret_does_not_stop_the_api() -> None:
    settings_ = Settings(pinvi_admin_proxy_secret=SecretStr("short-secret"))
    assert settings_.admin_proxy_problem() == "invalid"
    assert "short-secret" not in repr(settings_)


async def test_admin_session_opens_no_user_api(raw, session_factory, unlimited) -> None:
    admin_id = await _user(session_factory, roles=["user", "admin", "operator", "cpo"])
    routes = [route for route in _routes() if not route.path.startswith("/admin")]
    checked, opened = 0, []
    for route in routes:
        calls = list(_callables(route.dependant))
        assert not any(getattr(call, "__module__", "") == "app.core.rbac" for call in calls)
        if get_current_user_id not in calls:
            continue
        for method, path in _requests(route):
            checked += 1
            response = await raw.request(method, path, headers=admin_headers(admin_id))
            if response.status_code != 401:
                opened.append((method, route.path, response.status_code))
    assert checked > 50
    assert opened == []


async def test_internal_api_is_closed_to_signed_in_admin(raw, session_factory) -> None:
    admin_id = await _user(session_factory, roles=["admin"])
    body = {"listed_at": datetime.now(UTC).isoformat(), "accounts": [_account()]}
    for headers in ({}, admin_headers(admin_id), {SECRET_HEADER: ""}):
        response = await raw.put("/admin/internal/accounts", json=body, headers=headers)
        assert response.status_code == 404


async def test_disabled_account_and_missing_role_are_closed(raw) -> None:
    root, operator = _account(), _account("op", roles=["operator"])
    assert await _sync(raw, root, operator) == 204
    path = "/admin/audit"
    assert (await raw.get(path, headers=admin_headers(root["id"]))).status_code == 200
    assert (await raw.get(path, headers=admin_headers(operator["id"]))).status_code == 404

    assert await _sync(raw, {**root, "active": False}, operator) == 204
    assert (await raw.get(path, headers=admin_headers(root["id"]))).status_code == 404


async def test_sync_follows_the_web_store(raw, session_factory) -> None:
    legacy_id = uuid.uuid4()
    async with session_factory() as db:
        db.add(AdminAccount(admin_id=legacy_id, roles=[], active=False, legacy=True))
        await db.commit()
    now = datetime.now(UTC)
    first, other = _account(), _account("op", roles=["operator"])
    assert await _sync(raw, first, other, at=now) == 204

    # 늦게 도착한 옛 목록은 새 목록을 덮지 않는다.
    assert await _sync(raw, {**first, "active": False}, at=now - timedelta(seconds=5)) == 409
    # 시계가 크게 되돌아갔으면 받는다.
    assert await _sync(raw, first, other, at=now - timedelta(minutes=10)) == 204
    # 옛 관리자의 ID로는 계정을 만들 수 없다.
    assert await _sync(raw, first, _account("x", id=str(legacy_id)), at=now) == 409

    # 저장소를 새로 만들면 같은 이름이 새 ID로 온다. 옛 줄은 꺼지고 남는다.
    again = _account()
    assert await _sync(raw, again, at=now + timedelta(seconds=1)) == 204
    async with session_factory() as db:
        rows = {str(row.admin_id): row for row in await db.scalars(select(AdminAccount))}
    assert {key: (row.username, row.active) for key, row in rows.items()} == {
        str(legacy_id): (None, False),
        first["id"]: ("root", False),
        other["id"]: ("op", False),
        again["id"]: ("root", True),
    }


@pytest.mark.parametrize(
    "accounts",
    [
        [],
        [_account(roles=["superuser"])],
        [_account(id="00000000-0000-0000-0000-00000000000a")] * 2,
        [_account(password="x")],
    ],
)
async def test_sync_rejects_bad_list(raw, accounts) -> None:
    assert await _sync(raw, *accounts) == 422


async def test_login_events_are_recorded_without_the_address(raw, session_factory) -> None:
    root = _account()
    assert await _sync(raw, root) == 204
    event = {
        "attempted_username": "root",
        "client_ip": "203.0.113.7",
        "event_type": "login",
        "next_path": "/admin",
        "outcome": "succeeded",
        "reason": "authenticated",
        "request_id": None,
        "user_agent": "browser",
    }
    assert (
        await raw.post("/admin/internal/auth-events", json=event, headers=WEB)
    ).status_code == 204
    other = {**event, "attempted_username": "다른 아이디", "outcome": "failed", "client_ip": None}
    assert (
        await raw.post("/admin/internal/auth-events", json=other, headers=WEB)
    ).status_code == 204

    response = await raw.get("/admin/auth-events", headers=admin_headers(root["id"]))
    assert response.status_code == 200, response.text
    failed, succeeded = response.json()["data"]
    assert (failed["username"], failed["admin_id"]) == ("다른 아이디", None)
    assert (succeeded["username"], succeeded["admin_id"]) == ("root", root["id"])
    assert "203.0.113.7" not in response.text
    async with session_factory() as db:
        row = await db.scalar(select(AdminAuthEvent).where(AdminAuthEvent.outcome == "succeeded"))
    assert row.ip_hash == client_ip_hash("203.0.113.7")


async def test_audit_keeps_the_browser_address(raw, session_factory) -> None:
    root = _account()
    assert await _sync(raw, root) == 204
    target = await _user(session_factory, roles=["user"])
    response = await raw.post(
        f"/admin/users/{target}/disable",
        json={"access_reason": "시험"},
        headers=admin_headers(root["id"], client_ip="203.0.113.9"),
    )
    assert response.status_code == 200, response.text
    async with session_factory() as db:
        row = await db.scalar(select(AdminAuditLog))
    assert str(row.actor_user_id) == root["id"]
    assert row.ip_hash == client_ip_hash("203.0.113.9")


async def test_legacy_roles_are_revoked_and_restored(raw, session_factory) -> None:
    root = _account()
    assert await _sync(raw, root) == 204
    async with session_factory() as db:
        old = User(
            email="old-admin@pinvi.test",
            status="active",
            roles=["user", "admin", "cpo"],
            access_token_version=3,
        )
        db.add(old)
        await db.flush()
        old_id = old.user_id
        db.add(
            UserSession(
                user_id=old_id,
                session_token_hash="old-admin-session",
                expires_at=datetime.now(UTC) + timedelta(days=1),
            )
        )
        await db.commit()

    async with session_factory() as db:
        with pytest.raises(AdminRoleTransitionError, match="로그인한 기록이 없습니다"):
            await apply_changes(db, await plan_revoke(db), action=REVOKE_ACTION, username="root")
        await db.rollback()

    async with session_factory() as db:
        db.add(
            AdminAuthEvent(
                event_type="login",
                outcome="succeeded",
                username="root",
                admin_id=uuid.UUID(root["id"]),
            )
        )
        await db.commit()

    async with session_factory() as db:
        changes = await plan_revoke(db)
        assert [change.after for change in changes] == [["user"]]
        await apply_changes(db, changes, action=REVOKE_ACTION, username="root")
        await db.commit()
        user = await db.get(User, old_id)
        session = await db.scalar(select(UserSession).where(UserSession.user_id == old_id))
        assert (user.roles, user.access_token_version) == (["user"], 4)
        assert session.revoked_at is not None
        assert await plan_revoke(db) == []

    async with session_factory() as db:
        await apply_changes(db, await plan_restore(db), action=RESTORE_ACTION, username="root")
        await db.commit()
        assert set((await db.get(User, old_id)).roles) == {"user", "admin", "cpo"}
        # 두 번 돌려도 다시 주지 않는다.
        assert await plan_restore(db) == []


async def test_audit_survives_deletion_of_the_former_admin(session_factory, raw) -> None:
    """분리 전의 관리자였던 일반 사용자를 지워도 작업 기록과 해시 사슬이 남는다."""
    root = _account()
    assert await _sync(raw, root) == 204
    former = await _user(session_factory, roles=["user"])
    async with session_factory() as db:
        db.add(AdminAccount(admin_id=former, roles=[], active=False, legacy=True))
        await db.flush()
        await append_admin_audit(
            db,
            actor_user_id=former,
            action="user.disable",
            resource_type="user",
            resource_id="x",
            before_state=None,
            after_state=None,
            access_reason="시험",
            target_pii_fields=None,
            ip_hash_input="",
            user_agent=None,
            request_id=uuid.uuid4(),
        )
        await db.commit()
        await db.delete(await db.get(User, former))
        await db.commit()

    response = await raw.get("/admin/audit/verify-chain", headers=admin_headers(root["id"]))
    assert response.json()["data"] == {"valid": True, "broken_at": None, "rows_checked": 1}
