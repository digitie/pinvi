"""Real ASGI, PostgreSQL, OAuth HTTP protocol. Never contact a provider."""

import asyncio
import base64
import hashlib
import logging
import secrets
from datetime import UTC, datetime, timedelta
from typing import Any
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from sqlalchemy import func, select, text, update

from app.core.config import settings
from app.models.map_auth import MapGrant, MapUser
from app.models.oauth_identity import OAuthLoginState, OAuthMobileExchange, UserOAuthIdentity
from app.models.session import UserSession
from app.models.user import User
from tests.integration._map_auth_db import Stores, _map_cluster, _map_databases  # noqa: F401

API = "https://pinvi-api.example.com"
CALLBACK = API + "/auth/oauth/google/callback"
ORIGINS = {
    "fuel": "https://fuel.example.com",
    "ev": "https://ev.example.com",
    "forest": "https://fr.example.com",
}
ANDROID = "fuel-android"


def proof(verifier: str) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")


def origin(app: str) -> dict[str, str]:
    return {"Origin": ORIGINS[app]} if app in ORIGINS else {}


def endpoint(app: str, route: str) -> str:
    return f"{API}/map-auth/{app}/{route}"


@pytest.fixture
def profile() -> dict[str, Any]:
    return {"sub": "synthetic-profile", "email": "map@example.com", "email_verified": True}


@pytest.fixture(autouse=True)
def google(
    monkeypatch: pytest.MonkeyPatch, map_databases: Stores, profile: dict[str, Any]
) -> dict[str, str]:
    monkeypatch.setattr(settings, "pinvi_oauth_callback_base_url", API)
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_id", "test.example.com")
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_secret", "unusable-test-value")
    codes: dict[str, str] = {}

    async def respond(self: Any, request: httpx.Request) -> httpx.Response:
        if str(request.url) == "https://oauth2.googleapis.com/token":
            form = parse_qs(request.content.decode())
            assert form["redirect_uri"] == [CALLBACK]
            assert form["client_id"] == ["test.example.com"]
            code = form["code"][0]
            if code == "outage":
                raise httpx.ConnectError("untrusted-provider-message")
            if codes.pop(code, None) != proof(form["code_verifier"][0]):
                return httpx.Response(400)
            return httpx.Response(200, json={"access_token": "provider-access"})
        assert str(request.url) == "https://openidconnect.googleapis.com/v1/userinfo"
        assert request.headers["authorization"] == "Bearer provider-access"
        return httpx.Response(200, json=profile)

    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", respond)
    return codes


async def start(
    client: httpx.AsyncClient, google: dict[str, str], app: str, remember: bool = True
) -> tuple[str, str, str]:
    verifier = secrets.token_urlsafe(32)
    response = await client.post(
        endpoint(app, "start"),
        headers=origin(app),
        json={"code_challenge": proof(verifier), "remember_me": remember},
    )
    assert response.status_code == 200 and set(response.json()) == {"authorize_url"}
    assert "set-cookie" not in response.headers and response.headers["cache-control"] == "no-store"
    auth = urlsplit(response.json()["authorize_url"])
    assert (auth.scheme, auth.netloc) == ("https", "accounts.google.com")
    query = parse_qs(auth.query)
    assert query["redirect_uri"] == [CALLBACK]
    assert query["code_challenge_method"] == ["S256"] and query["scope"] == ["openid email"]
    assert query["code_challenge"] != [proof(verifier)] and verifier not in auth.query
    google_code = secrets.token_urlsafe(32)
    google[google_code] = query["code_challenge"][0]
    return query["state"][0], google_code, verifier


async def ticket(
    client: httpx.AsyncClient, google: dict[str, str], app: str, remember: bool = True
) -> dict[str, str]:
    state, code, verifier = await start(client, google, app, remember)
    response = await client.get(
        CALLBACK, params={"code": code, "state": state, "return_to": "https://evil.example.com"}
    )
    assert response.status_code == 303 and "set-cookie" not in response.headers
    assert (
        response.headers["cache-control"] == "no-store"
        and response.headers["referrer-policy"] == "no-referrer"
    )
    target = response.headers["location"]
    prefix = ORIGINS[app] + "/#" if app in ORIGINS else "digitie-fuel://oauth?"
    assert target.startswith(prefix + "map_code=")
    assert code not in target and state not in target
    return {"code": target.removeprefix(prefix + "map_code="), "code_verifier": verifier}


@pytest.mark.parametrize(
    ("app", "remember"),
    [("fuel", True), ("forest", False), ("ev", True), (ANDROID, False), (ANDROID, True)],
)
async def test_google_only_no_pinvi_account(
    client: httpx.AsyncClient,
    session_factory: Any,
    map_databases: Stores,
    google: dict[str, str],
    app: str,
    remember: bool,
) -> None:
    body = await ticket(client, google, app, remember)
    result = await client.post(endpoint(app, "exchange"), json=body, headers=origin(app))
    assert result.status_code == 200
    payload = result.json()
    if app == ANDROID:
        assert "set-cookie" not in result.headers
        value = payload.pop("token")
        credentials = {"Authorization": "Bearer " + value}
    else:
        assert "token" not in payload
        cookie = result.headers["set-cookie"].lower()
        assert "domain=" not in cookie
        assert all(x in cookie for x in ["secure", "httponly", "path=/", "samesite=lax"])
        assert (
            ("max-age=2592000" in cookie)
            if remember
            else ("max-age" not in cookie and "expires=" not in cookie)
        )
        value = result.cookies[f"__Host-kt-{app}"]
        credentials = origin(app)
    assert payload == {"authenticated": True, "remember_me": remember}
    assert (await client.get(endpoint(app, "session"), headers=credentials)).json() == payload
    assert (await client.get(endpoint(app, "check"), headers=credentials)).status_code == 204
    async with map_databases["forest_auth" if app == "forest" else "fuel_ev_auth"]() as db:
        row = (await db.scalars(select(MapGrant))).one()
        assert row.kind == "session" and row.client == app and row.challenge is None
        assert row.digest == hashlib.sha256(value.encode()).hexdigest()
        ttl = (row.expires_at - datetime.now(UTC)).total_seconds()
        assert abs(ttl - (2592000 if remember else 43200)) < 60
        user = (await db.scalars(select(MapUser))).one()
        assert row.user_id == user.id and user.google_sub == "synthetic-profile"
        assert user.verified_email == "map@example.com" and user.created_at <= user.last_login_at
    async with session_factory() as db:
        assert await db.scalar(
            text(
                "SELECT to_regclass('app.map_auth_grants') IS NULL AND to_regnamespace('map_auth') IS NULL"
            )
        )
        for model in (User, UserSession, UserOAuthIdentity, OAuthLoginState, OAuthMobileExchange):
            assert not await db.scalar(select(func.count()).select_from(model))
    assert (await client.get(API + "/auth/me", headers=credentials)).status_code == 401
    logout = await client.post(endpoint(app, "logout"), headers=credentials, json={})
    assert logout.status_code == 204
    if app != ANDROID:
        assert "max-age=0" in logout.headers["set-cookie"].lower()
        credentials = {"Cookie": f"__Host-kt-{app}={value}"}
    assert (await client.get(endpoint(app, "check"), headers=credentials)).status_code == 401
    assert (await client.get(endpoint(app, "session"), headers=credentials)).status_code == 401


async def test_single_consumer_across_concurrent_callbacks_and_exchanges(
    client: httpx.AsyncClient,
    google: dict[str, str],
) -> None:
    state, code, verifier = await start(client, google, "fuel")
    callbacks = await asyncio.gather(
        *(client.get(CALLBACK, params={"code": code, "state": state}) for _ in range(2))
    )
    targets = [r.headers["location"] for r in callbacks]
    assert targets.count(ORIGINS["fuel"] + "/#map_error=denied") == 1
    (ticket_code,) = [v.split("map_code=")[1] for v in targets if "map_code=" in v]
    body = {"code": ticket_code, "code_verifier": verifier}
    for app, v in [("ev", verifier), ("fuel", secrets.token_urlsafe(32))]:
        result = await client.post(
            endpoint(app, "exchange"), headers=origin(app), json={**body, "code_verifier": v}
        )
        assert (
            result.status_code == 401 and not result.content and "set-cookie" not in result.headers
        )
    responses = await asyncio.gather(
        *(
            client.post(endpoint("fuel", "exchange"), headers=origin("fuel"), json=body)
            for _ in range(2)
        )
    )
    assert sorted(r.status_code for r in responses) == [200, 401]
    assert sum("set-cookie" in r.headers for r in responses) == 1
    assert (
        await client.post("/mobile/auth/oauth/exchange", json={"code": ticket_code})
    ).status_code >= 400


async def test_state_code_swaps_denial_replay_and_callback_pollution(
    client: httpx.AsyncClient, google: dict[str, str]
) -> None:
    s1, c1, _ = await start(client, google, "fuel")
    s2, c2, _ = await start(client, google, "forest")
    r = await client.get(CALLBACK, params=[("state", s1), ("state", s2), ("code", c1)])
    assert r.status_code == 401 and "location" not in r.headers and len(google) == 2
    r = await client.get(API + "/auth/oauth/naver/callback", params={"state": s1, "code": c1})
    assert r.status_code == 401 and len(google) == 2
    for state, code, app in [(s1, c2, "fuel"), (s2, c1, "forest"), (s1, c1, "fuel")]:
        r = await client.get(CALLBACK, params={"code": code, "state": state})
        assert r.headers["location"] == ORIGINS[app] + "/#map_error=denied"
        assert "set-cookie" not in r.headers
    assert not google


async def test_provider_denial_and_outage_consume_state(
    client: httpx.AsyncClient, google: dict[str, str]
) -> None:
    state, code, _ = await start(client, google, ANDROID)
    for extra in [{"error": "denied", "error_description": "untrusted-provider-message"}, {}]:
        r = await client.get(CALLBACK, params={"code": code, "state": state, **extra})
        assert r.headers["location"] == "digitie-fuel://oauth?map_error=denied"
        assert code in google
    state, code, _ = await start(client, google, "ev")
    r = await client.get(CALLBACK, params={"code": "outage", "state": state})
    assert r.headers["location"] == ORIGINS["ev"] + "/#map_error=denied"
    assert "untrusted-provider-message" not in r.text


async def test_origin_pinning_and_no_cors(
    client: httpx.AsyncClient, google: dict[str, str]
) -> None:
    body = {"code_challenge": proof("test"), "remember_me": True}
    for bad in [
        None,
        "null",
        ORIGINS["ev"],
        ORIGINS["fuel"] + "/",
        ORIGINS["fuel"] + ".evil.example.com",
    ]:
        r = await client.post(
            endpoint("fuel", "start"), json=body, headers={"origin": bad} if bad else {}
        )
        assert r.status_code == 401 and not r.content
        assert (
            "access-control-allow-origin" not in r.headers
            and r.headers["cache-control"] == "no-store"
        )
    r = await client.post(
        endpoint("fuel", "start"), json=body, headers=[("Origin", ORIGINS["fuel"])] * 2
    )
    assert r.status_code == 401
    r = await client.post(endpoint(ANDROID, "start"), json=body, headers=origin("fuel"))
    assert r.status_code == 401
    r = await client.options(
        endpoint("fuel", "start"),
        headers={**origin("fuel"), "Access-Control-Request-Method": "POST"},
    )
    assert r.status_code == 204 and "access-control-allow-origin" not in r.headers
    r = await client.post(endpoint("other", "start"), json=body)
    assert r.is_error and not r.content


async def test_no_redirect_params_weak_proofs_or_coercion(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    body = {"code_challenge": proof("test"), "remember_me": True}
    for change in [
        {"code_challenge": "short"},
        {"code_challenge": "+" * 43},
        {"remember_me": "true"},
        {"return_to": "https://evil.example.com"},
        {"client": "forest"},
        {"state": "chosen"},
    ]:
        r = await client.post(
            endpoint("fuel", "start"), json={**body, **change}, headers=origin("fuel")
        )
        assert r.status_code == 422 and not r.content
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_id", "")
    assert (
        await client.post(endpoint("fuel", "start"), json=body, headers=origin("fuel"))
    ).status_code == 401
    monkeypatch.setattr(settings, "pinvi_google_oauth_client_id", "test.example.com")
    monkeypatch.setattr(settings, "pinvi_oauth_callback_base_url", "http://pinvi-api.example.com")
    assert (await client.post(endpoint(ANDROID, "start"), json=body)).status_code == 401


async def test_scoped_bearer_and_web_cookie_isolation(
    client: httpx.AsyncClient, google: dict[str, str]
) -> None:
    body = await ticket(client, google, ANDROID)
    r = await client.post(endpoint(ANDROID, "exchange"), json=body)
    mobile = r.json()["token"]
    bearer = {"Authorization": f"Bearer {mobile}"}
    assert (await client.get(endpoint("fuel", "check"), headers=bearer)).status_code == 204
    for app, op in [("fuel", "session"), ("ev", "check"), ("forest", "check")]:
        assert (await client.get(endpoint(app, op), headers=bearer)).status_code == 401
    r = await client.post(endpoint("fuel", "logout"), headers={**origin("fuel"), **bearer}, json={})
    assert r.status_code == 401
    assert (await client.get(endpoint(ANDROID, "session"), headers=bearer)).status_code == 200
    r = await client.get(
        endpoint(ANDROID, "check"), headers={"cookie": f"__Host-kt-fuel-android={mobile}"}
    )
    assert r.status_code == 401
    body = await ticket(client, google, "fuel")
    for headers in [{}, origin("forest")]:
        assert (
            await client.post(endpoint("fuel", "exchange"), headers=headers, json=body)
        ).status_code == 401
    r = await client.post(endpoint("fuel", "exchange"), json=body, headers=origin("fuel"))
    web = r.cookies["__Host-kt-fuel"]
    client.cookies.clear()
    cookie = f"__Host-kt-fuel={web}"
    assert (
        await client.get(endpoint("fuel", "check"), headers={"cookie": cookie})
    ).status_code == 204
    for app, headers in [
        ("fuel", {"cookie": cookie, **origin("ev")}),
        ("fuel", {"cookie": cookie + "; " + cookie}),
        ("fuel", {"cookie": cookie, **bearer}),
        ("fuel", {"cookie": f"__Host-kt-fuel={mobile}"}),
        ("ev", {"cookie": f"__Host-kt-ev={web}"}),
        (ANDROID, {"authorization": f"Bearer {web}"}),
        ("fuel", {"cookie": f"pinvi_access={web}"}),
    ]:
        rejected = await client.get(endpoint(app, "check"), headers=headers)
        assert rejected.status_code == 401 and not rejected.content
    r = await client.post(
        endpoint("fuel", "logout"), json={}, headers={"cookie": cookie, **origin("ev")}
    )
    assert r.status_code == 401
    assert (
        await client.get(endpoint("fuel", "session"), headers={"cookie": cookie})
    ).status_code == 200


async def test_expired_state_code_and_session(
    client: httpx.AsyncClient, google: dict[str, str], map_databases: Stores
) -> None:
    async def expire() -> None:
        for factory in map_databases.values():
            async with factory.begin() as db:
                await db.execute(
                    update(MapGrant).values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
                )

    state, code, _ = await start(client, google, "forest")
    await expire()
    r = await client.get(CALLBACK, params={"code": code, "state": state})
    assert r.headers["location"] == ORIGINS["forest"] + "/#map_error=denied" and code in google
    body = await ticket(client, google, "ev")
    await expire()
    assert (
        await client.post(endpoint("ev", "exchange"), json=body, headers=origin("ev"))
    ).status_code == 401
    body = await ticket(client, google, "ev")
    assert (
        await client.post(endpoint("ev", "exchange"), json=body, headers=origin("ev"))
    ).status_code == 200
    await expire()
    for op in ["session", "check"]:
        assert (await client.get(endpoint("ev", op))).status_code == 401


async def test_session_error_is_closed_without_leaking_input(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.services import map_auth

    async def unavailable(*args: Any) -> bool:
        raise RuntimeError("synthetic-sensitive-message")

    monkeypatch.setattr(map_auth, "session", unavailable)
    result = await client.get(
        endpoint("fuel", "check"), headers={"Cookie": "__Host-kt-fuel=" + secrets.token_urlsafe(32)}
    )
    assert result.status_code == 503 and not result.content
    assert result.headers["cache-control"] == "no-store" and "set-cookie" not in result.headers


async def test_gateway_sessions_do_not_share_the_proxy_quota(
    client: httpx.AsyncClient,
    google: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from unittest.mock import Mock

    # Both clients must be measured in the same fixed window across a minute boundary.
    clock = Mock()
    clock.now.return_value = datetime.now(UTC)
    monkeypatch.setattr("app.middleware.rate_limit.datetime", clock)
    monkeypatch.setattr(settings, "pinvi_rate_limit_authenticated_per_minute", 1)
    url = endpoint("ev", "check")
    seen = []
    for _ in range(2):
        body = await ticket(client, google, "ev")
        r = await client.post(endpoint("ev", "exchange"), headers=origin("ev"), json=body)
        assert r.status_code == 200
        cookie = r.cookies["__Host-kt-ev"]
        seen.append(cookie)
        assert (await client.get(url)).status_code == 204
        client.cookies.clear()
    assert seen[0] != seen[1]
    repeated = await client.get(url, headers={"cookie": "__Host-kt-ev=" + seen[0]})
    assert repeated.status_code == 429
    assert not repeated.content and repeated.headers["cache-control"] == "no-store"


async def sign_in(client: httpx.AsyncClient, google: dict[str, str], app: str) -> httpx.Response:
    body = await ticket(client, google, app)
    response = await client.post(endpoint(app, "exchange"), json=body, headers=origin(app))
    assert response.status_code == 200
    return response


async def test_concurrent_fuel_ev_and_android_share_one_user(
    client: httpx.AsyncClient,
    google: dict[str, str],
    profile: dict[str, Any],
    map_databases: Stores,
    caplog: pytest.LogCaptureFixture,
) -> None:
    caplog.set_level(logging.INFO)
    # 서로 다른 최초 콜백도 같은 Google 주체면 한 사용자만 만든다.
    fuel, ev = await asyncio.gather(*(sign_in(client, google, app) for app in ("fuel", "ev")))
    mobile = await sign_in(client, google, ANDROID)
    for response in (fuel, ev, mobile):
        assert not (response.json().keys() - {"authenticated", "remember_me", "token"})
    async with map_databases["fuel_ev_auth"]() as db:
        user = (await db.scalars(select(MapUser))).one()
        grants = (await db.scalars(select(MapGrant))).all()
        assert {g.client for g in grants} == {"fuel", "ev", ANDROID}
        assert {g.user_id for g in grants} == {user.id}
        assert user.last_login_at is not None
    assert not any(value in caplog.text for value in (profile["sub"], profile["email"]))


async def test_forest_has_an_independent_identity(
    client: httpx.AsyncClient,
    google: dict[str, str],
    map_databases: Stores,
) -> None:
    await sign_in(client, google, "fuel")
    await sign_in(client, google, "forest")
    async with map_databases["fuel_ev_auth"]() as db:
        user = (await db.scalars(select(MapUser))).one()
    async with map_databases["forest_auth"]() as db:
        other = (await db.scalars(select(MapUser))).one()
        assert other.id != user.id and other.google_sub == user.google_sub
        assert (await db.scalars(select(MapGrant))).one().user_id == other.id


async def test_email_changes_without_merging_subjects(
    client: httpx.AsyncClient,
    google: dict[str, str],
    map_databases: Stores,
    profile: dict[str, Any],
    caplog: pytest.LogCaptureFixture,
) -> None:
    await sign_in(client, google, "fuel")
    async with map_databases["fuel_ev_auth"]() as db:
        user = (await db.scalars(select(MapUser))).one()
    profile["email"] = "changed-map@example.com"
    await sign_in(client, google, "fuel")
    profile["sub"] = "different-profile"
    await sign_in(client, google, "ev")
    async with map_databases["fuel_ev_auth"]() as db:
        users = {u.google_sub: u for u in await db.scalars(select(MapUser))}
        assert set(users) == {"synthetic-profile", "different-profile"}
        first = users["synthetic-profile"]
        assert first.id == user.id and first.created_at == user.created_at
        assert first.last_login_at > user.last_login_at
        assert users["different-profile"].id != user.id
        assert first.verified_email == users["different-profile"].verified_email == profile["email"]
    assert not any(
        s in caplog.text
        for s in (user.google_sub, user.verified_email, profile["sub"], profile["email"])
    )


@pytest.mark.parametrize(
    "values",
    [
        {"sub": ""},
        {"sub": " space "},
        {"sub": 7},
        {"sub": "x" * 256},
        {"email": None},
        {"email": "invalid"},
        {"email": "a@example.com\n"},
        {"email_verified": False},
        {"email_verified": 1},
        {"email_verified": "true"},
        {"email_verified": None},
    ],
)
async def test_reject_untrusted_identity(
    client: httpx.AsyncClient,
    google: dict[str, str],
    profile: dict[str, Any],
    map_databases: Stores,
    values: dict[str, Any],
) -> None:
    profile.update(values)
    state, code, _ = await start(client, google, "forest")
    response = await client.get(CALLBACK, params={"state": state, "code": code})
    assert response.status_code == 303
    assert response.headers["location"] == ORIGINS["forest"] + "/#map_error=denied"
    async with map_databases["forest_auth"]() as db:
        for model in (MapUser, MapGrant):
            assert not await db.scalar(select(func.count()).select_from(model))


async def test_bad_or_missing_dsn_never_falls_back(
    client: httpx.AsyncClient,
    google: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
    map_databases: Stores,
    session_factory: Any,
) -> None:
    import os

    name = "PINVI_FOREST_AUTH_DATABASE_URL"
    good = os.environ[name]
    separator = "&" if "?" in good else "?"
    state, code, _ = await start(client, google, "forest")
    for value in [
        None,
        "",
        "invalid",
        os.environ["PINVI_FUEL_EV_AUTH_DATABASE_URL"],
        good.replace("/forest_auth", "/pinvi_test"),
        good.replace("forest_auth:", "fuel_ev_auth:"),
        good + separator + "database=pinvi_test",
        good + separator + "user=postgres",
    ]:
        if value is None:
            monkeypatch.delenv(name)
        else:
            monkeypatch.setenv(name, value)
        r = await client.get(CALLBACK, params={"state": state, "code": code})
        assert r.status_code == 503 and not r.content and "location" not in r.headers
        assert code in google
    monkeypatch.setattr(settings, "pinvi_database_url", good)
    monkeypatch.setenv(name, good)
    assert (await client.get(CALLBACK, params={"state": state, "code": code})).status_code == 503
    assert code in google
    async with map_databases["forest_auth"]() as db:
        assert (await db.scalars(select(MapGrant))).one().kind == "state"
    async with session_factory() as db:
        assert await db.scalar(text("SELECT to_regnamespace('map_auth') IS NULL"))


async def test_one_disabled_store_does_not_affect_the_other(
    client: httpx.AsyncClient,
    google: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv("PINVI_FOREST_AUTH_DATABASE_URL")
    r = await client.get(
        endpoint("forest", "check"),
        headers={"cookie": "__Host-kt-forest=" + secrets.token_urlsafe(32)},
    )
    assert r.status_code == 503 and not r.content
    await sign_in(client, google, "fuel")


async def test_production_quota_and_callback_do_not_use_pinvi_db(
    client: httpx.AsyncClient,
    google: dict[str, str],
    map_databases: Stores,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.db import session as pinvi

    def forbidden(*args: Any, **kwargs: Any) -> None:
        pytest.fail("지도 요청이 PinVi DB를 사용했다")

    monkeypatch.setattr(pinvi, "async_session_factory", forbidden)
    monkeypatch.setattr(settings, "pinvi_rate_limit_backend", "postgres")
    from unittest.mock import Mock

    clock = Mock()
    clock.now.return_value = datetime.now(UTC)
    monkeypatch.setattr("app.middleware.rate_limit.datetime", clock)
    monkeypatch.setattr(settings, "pinvi_rate_limit_authenticated_per_minute", 1)
    await sign_in(client, google, "forest")
    url = endpoint("forest", "check")
    assert (await client.get(url)).status_code == 204
    assert (await client.get(url)).status_code == 429
    async with map_databases["forest_auth"]() as db:
        assert await db.scalar(text("SELECT sum(count) FROM map_auth.rate_limit_buckets")) == 5
    async with map_databases["fuel_ev_auth"]() as db:
        assert await db.scalar(text("SELECT count(*) FROM map_auth.rate_limit_buckets")) == 0


async def test_map_roles_and_wrong_database(
    map_databases: Stores,
    client: httpx.AsyncClient,
) -> None:
    import os

    from sqlalchemy import make_url
    from sqlalchemy.ext.asyncio import create_async_engine

    for name, other in [("fuel_ev_auth", "forest_auth"), ("forest_auth", "fuel_ev_auth")]:
        async with map_databases[name]() as db:
            assert (
                await db.execute(
                    text("""
            SELECT has_database_privilege(:principal, :other, 'CONNECT'),
                   has_database_privilege(:principal, current_database(), 'CREATE'),
                   has_table_privilege(:principal, 'map_auth.users', 'DELETE'),
                   has_column_privilege(:principal, 'map_auth.users', 'verified_email', 'SELECT'),
                   has_table_privilege(:principal, 'map_auth.store', 'UPDATE')
            """),
                    {"principal": name, "other": other},
                )
            ).one() == (False,) * 5
    url = make_url(os.environ["PINVI_FOREST_AUTH_DATABASE_URL"])
    bad = create_async_engine(url.set(database="fuel_ev_auth"), connect_args={"timeout": 3})
    try:
        with pytest.raises(Exception, match="permission denied for database"):
            async with bad.connect():
                pytest.fail("다른 저장소 연결 허용")
    finally:
        await bad.dispose()
    # 프록시가 다른 저장소를 가리키는 경우를 모의한다. DSN은 그대로 둔다.
    async with map_databases["forest_auth"].begin() as db:
        await db.execute(text("UPDATE map_auth.store SET name='fuel_ev_auth'"))
    try:
        r = await client.post(
            endpoint("forest", "start"),
            headers=origin("forest"),
            json={"code_challenge": proof("test"), "remember_me": True},
        )
        assert r.status_code == 503 and not r.content
    finally:
        async with map_databases["forest_auth"].begin() as db:
            await db.execute(text("UPDATE map_auth.store SET name='forest_auth'"))


async def test_existing_pinvi_identity_and_map_user_stay_independent(
    client: httpx.AsyncClient,
    google: dict[str, str],
    profile: dict[str, Any],
    map_databases: Stores,
    session_factory: Any,
) -> None:
    from app.services.oauth_google import GoogleClaims, resolve_google_login

    claims = GoogleClaims(
        provider_user_id=profile["sub"],
        email=profile["email"],
        email_verified=True,
        display_name="기존 사용자",
    )
    async with session_factory() as db:
        original = await resolve_google_login(db, claims=claims)
        pinvi_id = original.user.user_id
        before = (await db.scalars(select(UserOAuthIdentity))).one()
    await sign_in(client, google, "ev")
    profile["email"] = "new-address@example.com"
    await sign_in(client, google, "fuel")
    async with map_databases["fuel_ev_auth"]() as db:
        mapped = (await db.scalars(select(MapUser))).one()
        assert mapped.id != pinvi_id and mapped.verified_email == profile["email"]
    async with session_factory() as db:
        user = (await db.scalars(select(User))).one()
        identity = (await db.scalars(select(UserOAuthIdentity))).one()
        assert user.user_id == pinvi_id and user.email == claims.email
        assert identity.identity_id == before.identity_id
        assert identity.provider_email == before.provider_email
        assert identity.last_login_at == before.last_login_at
        assert not await db.scalar(select(func.count()).select_from(UserSession))
        again = await resolve_google_login(db, claims=claims)
        assert not again.created_user and again.user.user_id == pinvi_id


async def test_ticket_does_not_record_login_until_exchange(
    client: httpx.AsyncClient,
    google: dict[str, str],
    map_databases: Stores,
) -> None:
    body = await ticket(client, google, "ev")
    async with map_databases["fuel_ev_auth"]() as db:
        user = (await db.scalars(select(MapUser))).one()
        grant = (await db.scalars(select(MapGrant))).one()
        assert user.last_login_at is None and grant.kind == "code" and grant.user_id == user.id
    response = await client.post(endpoint("ev", "exchange"), json=body, headers=origin("ev"))
    assert response.status_code == 200
    async with map_databases["fuel_ev_auth"]() as db:
        logged_in = (await db.scalars(select(MapUser))).one()
        assert logged_in.id == user.id and logged_in.last_login_at is not None
        assert (await db.scalars(select(MapGrant))).one().kind == "session"
