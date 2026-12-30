"""Google의 외부 HTTP만 대체하고 실제 ASGI 경로와 PostgreSQL 18을 왕복한다."""

import hashlib
import re
import secrets
from datetime import timedelta
from typing import Any

import httpx
import pytest
from sqlalchemy import func, select, update

from app.core.config import settings
from app.models.map_auth import MapGrant, MapUser
from app.models.oauth_identity import OAuthLoginState, OAuthMobileExchange, UserOAuthIdentity
from app.models.session import UserSession
from app.models.user import User
from tests.integration import test_map_auth as flow
from tests.integration._map_auth_db import Stores, _map_cluster, _map_databases  # noqa: F401

google = flow.google
profile = flow.profile

CLIENTS = (*flow.ORIGINS, flow.ANDROID)


@pytest.fixture(autouse=True)
def _postgres_limits(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "pinvi_rate_limit_backend", "postgres")


def _destination(app: str) -> str:
    return "digitie-fuel://oauth?" if app == flow.ANDROID else flow.ORIGINS[app] + "/#"


def _failure(response: httpx.Response, status: int = 401) -> None:
    assert response.status_code == status and not response.content
    assert response.headers["cache-control"] == "no-store"
    assert "set-cookie" not in response.headers and "location" not in response.headers


def _credentials(app: str, value: str) -> dict[str, str]:
    if app == flow.ANDROID:
        return {"Authorization": f"Bearer {value}"}
    return {"Cookie": f"__Host-kt-{app}={value}"}


async def _probe(client: httpx.AsyncClient, app: str, value: str, remember: bool) -> None:
    headers = _credentials(app, value)
    session = await client.get(flow.endpoint(app, "session"), headers=headers)
    assert session.status_code == 200
    assert session.json() == {"authenticated": True, "remember_me": remember}
    assert session.headers["cache-control"] == "no-store"
    for target in [app, "fuel"] if app == flow.ANDROID else [app]:
        response = await client.get(flow.endpoint(target, "check"), headers=headers)
        assert response.status_code == 204 and not response.content
        assert "set-cookie" not in response.headers


@pytest.mark.parametrize("app", CLIENTS)
@pytest.mark.parametrize("remember", [False, True])
async def test_pinned_round_trip(
    client: httpx.AsyncClient,
    google: dict[str, str],
    map_databases: Stores,
    app: str,
    remember: bool,
) -> None:
    state, code, verifier = await flow.start(client, google, app, remember)
    params = {"state": state, "code": code, "return_to": "https://ignored.invalid/path"}
    callback = await client.get(
        flow.CALLBACK, params=params, headers={"X-Forwarded-Host": "ignored.invalid"}
    )
    assert callback.status_code == 303 and "set-cookie" not in callback.headers
    assert callback.headers["referrer-policy"] == "no-referrer"
    destination = _destination(app)
    match = re.fullmatch(
        re.escape(destination) + r"map_code=([A-Za-z0-9_-]{43})", callback.headers["location"]
    )
    assert match and code not in google
    body = {"code": match[1], "code_verifier": verifier}
    replay = await client.get(flow.CALLBACK, params=params)
    assert replay.headers["location"] == destination + "map_error=denied"

    # 교환권은 앱과 PKCE에 동시에 묶인다. 다른 앱의 시도로 정당한 교환을 소진하지 않는다.
    other = "ev" if app == "fuel" else "fuel"
    _failure(
        await client.post(flow.endpoint(other, "exchange"), headers=flow.origin(other), json=body)
    )
    exchange = flow.endpoint(app, "exchange")
    headers = flow.origin(app)
    _failure(
        await client.post(
            exchange, headers=headers, json={**body, "code_verifier": secrets.token_urlsafe(32)}
        )
    )
    result = await client.post(exchange, headers=headers, json=body)
    assert result.status_code == 200 and result.headers["cache-control"] == "no-store"
    payload = result.json()
    if app == flow.ANDROID:
        assert "set-cookie" not in result.headers
        value = payload.pop("token")
    else:
        assert list(result.cookies) == [f"__Host-kt-{app}"]
        value = result.cookies[f"__Host-kt-{app}"]
    assert payload == {"authenticated": True, "remember_me": remember}
    client.cookies.clear()
    _failure(await client.post(exchange, headers=headers, json=body))
    await _probe(client, app, value, remember)
    for target in CLIENTS:
        if target != app:
            _failure(
                await client.get(
                    flow.endpoint(target, "check"), headers=_credentials(target, value)
                )
            )

    store = map_databases["forest_auth" if app == "forest" else "fuel_ev_auth"]
    async with store() as db:
        grant = (await db.scalars(select(MapGrant))).one()
        assert (grant.kind, grant.client, grant.remember) == ("session", app, remember)
        assert grant.digest == hashlib.sha256(value.encode()).hexdigest()
        account = await db.get(MapUser, grant.user_id)
        assert account and account.last_login_at
        ttl = (grant.expires_at - account.last_login_at).total_seconds()
        assert abs(ttl - (30 * 86400 if remember else 12 * 3600)) < 5

    signed_out = await client.post(
        flow.endpoint(app, "logout"), json={}, headers={**headers, **_credentials(app, value)}
    )
    assert signed_out.status_code == 204 and not signed_out.content
    if app == flow.ANDROID:
        assert "set-cookie" not in signed_out.headers
    else:
        assert "Max-Age=0" in signed_out.headers["set-cookie"]
    for route in ("session", "check"):
        _failure(await client.get(flow.endpoint(app, route), headers=_credentials(app, value)))
    async with store() as db:
        assert not await db.scalar(select(func.count()).select_from(MapGrant))


@pytest.mark.parametrize("app", CLIENTS)
@pytest.mark.parametrize("denial", ["consent", "unverified", "outage"])
async def test_denial_consumes_only_state(
    client: httpx.AsyncClient,
    google: dict[str, str],
    profile: dict[str, Any],
    map_databases: Stores,
    app: str,
    denial: str,
) -> None:
    state, code, _ = await flow.start(client, google, app)
    params = {"state": state, "code": code}
    if denial == "consent":
        params.update(error="access_denied", error_description="untrusted")
    elif denial == "unverified":
        profile["email_verified"] = False
    else:
        params["code"] = "outage"
    for query in [params, {"state": state, "code": code}]:
        result = await client.get(flow.CALLBACK, params=query)
        assert result.status_code == 303 and "set-cookie" not in result.headers
        assert result.headers["location"] == _destination(app) + "map_error=denied"
        profile["email_verified"] = True
    assert (code in google) == (denial != "unverified")
    _failure(await client.get(flow.endpoint(app, "check")))
    for factory in map_databases.values():
        async with factory() as db:
            for model in (MapGrant, MapUser):
                assert not await db.scalar(select(func.count()).select_from(model))


async def _login(client: httpx.AsyncClient, provider: dict[str, str], app: str) -> str:
    body = await flow.ticket(client, provider, app)
    result = await client.post(flow.endpoint(app, "exchange"), json=body, headers=flow.origin(app))
    assert result.status_code == 200
    client.cookies.clear()
    return result.json()["token"] if app == flow.ANDROID else result.cookies[f"__Host-kt-{app}"]


@pytest.mark.parametrize("expired", CLIENTS)
async def test_expiry_and_store_failure_are_scoped(
    client: httpx.AsyncClient,
    google: dict[str, str],
    map_databases: Stores,
    monkeypatch: pytest.MonkeyPatch,
    expired: str,
) -> None:
    values = {app: await _login(client, google, app) for app in CLIENTS}
    assert len(set(values.values())) == len(CLIENTS)
    with monkeypatch.context() as disabled:
        disabled.delenv("PINVI_FOREST_AUTH_DATABASE_URL")
        for route in ("check", "session"):
            url = flow.endpoint("forest", route)
            _failure(await client.get(url, headers=_credentials("forest", values["forest"])), 503)
        await _probe(client, "fuel", values["fuel"], True)
    await _probe(client, "forest", values["forest"], True)

    store = map_databases["forest_auth" if expired == "forest" else "fuel_ev_auth"]
    async with store.begin() as db:
        # 30일을 기다리는 대신 대상 세션 한 행만 과거로 옮긴다. 검증 시계는 바꾸지 않는다.
        changed = await db.scalar(
            update(MapGrant)
            .where(MapGrant.kind == "session", MapGrant.client == expired)
            .values(expires_at=func.now() - timedelta(seconds=1))
            .returning(MapGrant.digest)
        )
        assert changed == hashlib.sha256(values[expired].encode()).hexdigest()
    headers = _credentials(expired, values[expired])
    for route in ("session", "check"):
        _failure(await client.get(flow.endpoint(expired, route), headers=headers))
    if expired == flow.ANDROID:
        _failure(await client.get(flow.endpoint("fuel", "check"), headers=headers))
    for app, value in values.items():
        if app != expired:
            await _probe(client, app, value, True)


async def test_signins_bind_by_subject_not_shared_email(
    client: httpx.AsyncClient,
    google: dict[str, str],
    profile: dict[str, Any],
    map_databases: Stores,
    session_factory: Any,
) -> None:
    original = profile.copy()
    first = {app: await _login(client, google, app) for app in CLIENTS}
    # 한 IP에 OAuth 요청을 열 번 넘게 몰지 않는다. 두 번째 브라우저는 별도 시험 IP다.
    from app.main import app as api

    transport = httpx.ASGITransport(app=api, client=("192.0.2.27", 50123))
    async with httpx.AsyncClient(transport=transport) as other_client:
        profile["sub"] = "another-subject"
        second = await _login(other_client, google, "ev")
        profile.update(sub=original["sub"], email="updated@example.com")
        updated = await _login(other_client, google, "fuel")

    async def owners(store: str) -> dict[str, MapUser]:
        async with map_databases[store]() as db:
            rows = await db.execute(
                select(MapGrant.digest, MapUser).join(MapUser).where(MapGrant.kind == "session")
            )
            return {digest: user for digest, user in rows}

    def digest(token: str) -> str:
        return hashlib.sha256(token.encode()).hexdigest()

    shared = await owners("fuel_ev_auth")
    forest = await owners("forest_auth")
    assert set(forest) == {digest(first["forest"])}
    assert set(shared) == {
        digest(v) for v in [first["fuel"], first["ev"], first[flow.ANDROID], second, updated]
    }
    original_user = shared[digest(first["fuel"])]
    assert (
        original_user.google_sub == original["sub"]
        and original_user.verified_email == profile["email"]
    )
    for value in [first["ev"], first[flow.ANDROID], updated]:
        assert shared[digest(value)].id == original_user.id
    other = shared[digest(second)]
    isolated = forest[digest(first["forest"])]
    assert isolated.google_sub == original["sub"] and other.google_sub == "another-subject"
    assert isolated.verified_email == other.verified_email == original["email"]
    assert len({original_user.id, other.id, isolated.id}) == 3
    for app, value in first.items():
        await _probe(client, app, value, True)
    async with session_factory() as db:
        for model in (User, UserOAuthIdentity, UserSession, OAuthLoginState, OAuthMobileExchange):
            assert not await db.scalar(select(func.count()).select_from(model))
