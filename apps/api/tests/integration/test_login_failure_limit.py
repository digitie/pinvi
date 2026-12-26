"""비밀번호 로그인 실패 한도 — 웹과 앱이 함께 세고 계정은 잠그지 않는다."""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import select
from sqlalchemy.exc import OperationalError

from app.api import login_attempts
from app.core.config import settings
from app.core.security import hash_password
from app.models.rate_limit import RateLimitBucket
from app.models.user import User

pytestmark = pytest.mark.asyncio

PASSWORD = "login-limit-pw-12345"
PATHS = ("/auth/login", "/mobile/auth/login")


@pytest.fixture(autouse=True, params=["memory", "postgres"])
def _limits(request: pytest.FixtureRequest, monkeypatch: pytest.MonkeyPatch) -> str:
    monkeypatch.setattr(settings, "pinvi_rate_limit_enabled", True)
    monkeypatch.setattr(settings, "pinvi_rate_limit_backend", request.param)
    monkeypatch.setattr(settings, "pinvi_rate_limit_fail_open", False)
    monkeypatch.setattr(settings, "pinvi_rate_limit_auth_per_minute", 1000)
    monkeypatch.setattr(settings, "pinvi_rate_limit_login_ip_per_minute", 1000)
    monkeypatch.setattr(settings, "pinvi_rate_limit_login_email_failures", 3)

    class _Frozen(datetime):
        """10분 창의 경계에서 시험이 갈리지 않게 시각을 창 한가운데로 둔다."""

        offset = timedelta()

        @classmethod
        def now(cls, tz: Any = None) -> datetime:
            seconds = int(datetime.now(UTC).timestamp()) // 600 * 600 + 300
            return datetime.fromtimestamp(seconds, UTC) + cls.offset

    monkeypatch.setattr(login_attempts, "datetime", _Frozen)
    return str(request.param)


async def _user(session_factory: Any, *, verified: bool = True) -> str:
    email = f"limit_{uuid.uuid4().hex[:8]}@example.com"
    async with session_factory() as db:
        db.add(
            User(
                email=email,
                password_hash=hash_password(PASSWORD),
                nickname="한도",
                status="active" if verified else "pending_verification",
                email_verified_at=datetime.now(UTC) if verified else None,
            )
        )
        await db.commit()
    return email


async def _login(client: Any, path: str, email: str, password: str = "wrong") -> Any:
    return await client.post(path, json={"email": email, "password": password})


async def test_failures_are_counted_together_and_recover_in_next_window(
    client: Any, session_factory: Any
) -> None:
    email = await _user(session_factory)

    codes = [(await _login(client, PATHS[i % 2], email)).status_code for i in range(3)]
    assert codes == [401, 401, 401]
    for path in PATHS:
        limited = await _login(client, path, email, PASSWORD)
        assert limited.status_code == 429, limited.text
        assert limited.json()["error"]["code"] == "RATE_LIMITED"
        assert limited.headers["Retry-After"] == "300"

    other = await _user(session_factory)
    assert (await _login(client, PATHS[0], other, PASSWORD)).status_code == 200

    login_attempts.datetime.offset = timedelta(seconds=600)  # type: ignore[attr-defined]
    assert (await _login(client, PATHS[0], email, PASSWORD)).status_code == 200


async def test_right_password_is_not_counted(client: Any, session_factory: Any) -> None:
    email = await _user(session_factory)
    unverified = await _user(session_factory, verified=False)

    for path in PATHS * 3:
        assert (await _login(client, path, email, PASSWORD)).status_code == 200
        response = await _login(client, path, unverified, PASSWORD)
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "EMAIL_NOT_VERIFIED"


async def test_unknown_account_answers_the_same(client: Any, session_factory: Any) -> None:
    known = await _user(session_factory)
    unknown = f"nobody_{uuid.uuid4().hex[:8]}@example.com"

    seen = {
        email: [
            (r.status_code, r.json()["error"]["code"], r.json()["error"]["message"])
            for r in [await _login(client, PATHS[0], email) for _ in range(4)]
        ]
        for email in (known, unknown)
    }

    assert seen[known] == seen[unknown]
    assert [row[0] for row in seen[known]] == [401, 401, 401, 429]


async def test_parallel_attempts_do_not_pass_the_limit(
    client: Any, session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    email = await _user(session_factory)
    checked = 0
    original = login_attempts.authenticate

    async def counting(*args: Any, **kwargs: Any) -> User:
        nonlocal checked
        checked += 1
        return await original(*args, **kwargs)

    monkeypatch.setattr(login_attempts, "authenticate", counting)
    responses = await asyncio.gather(*(_login(client, PATHS[i % 2], email) for i in range(8)))

    assert sorted(r.status_code for r in responses) == [401] * 3 + [429] * 5
    assert checked == 3


async def test_rejected_right_passwords_are_not_counted(
    client: Any, session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "pinvi_rate_limit_login_email_failures", 1)
    email = await _user(session_factory)
    entered, proceed = asyncio.Event(), asyncio.Event()
    original = login_attempts.authenticate

    async def waiting(*args: Any, **kwargs: Any) -> User:
        entered.set()
        await proceed.wait()
        return await original(*args, **kwargs)

    monkeypatch.setattr(login_attempts, "authenticate", waiting)
    first = asyncio.create_task(_login(client, PATHS[0], email, PASSWORD))
    await asyncio.wait_for(entered.wait(), 10)
    assert (await _login(client, PATHS[1], email, PASSWORD)).status_code == 429
    proceed.set()
    assert (await first).status_code == 200
    assert (await _login(client, PATHS[1], email, PASSWORD)).status_code == 200


async def test_store_failure_follows_the_existing_setting(
    client: Any, session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    email = await _user(session_factory)

    async def broken(**_: Any) -> None:
        raise OperationalError("SELECT 1", {}, RuntimeError("down"))

    monkeypatch.setattr(login_attempts, "reserve_hit", broken)
    closed = await _login(client, PATHS[0], email, PASSWORD)
    assert closed.status_code == 503
    assert closed.json()["error"]["code"] == "SERVICE_UNAVAILABLE"

    monkeypatch.setattr(settings, "pinvi_rate_limit_fail_open", True)
    assert (await _login(client, PATHS[0], email, PASSWORD)).status_code == 200


async def test_failed_undo_does_not_block_a_right_password(
    client: Any, session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    email = await _user(session_factory)

    async def broken(_: Any) -> None:
        raise OperationalError("UPDATE", {}, RuntimeError("down"))

    monkeypatch.setattr(login_attempts, "release_hit", broken)
    assert (await _login(client, PATHS[0], email, PASSWORD)).status_code == 200


async def test_bucket_keeps_no_address(client: Any, session_factory: Any, _limits: str) -> None:
    if _limits != "postgres":
        pytest.skip("Postgres에 저장한 값만 본다")
    email = await _user(session_factory)
    await _login(client, PATHS[0], email)

    async with session_factory() as db:
        query = select(RateLimitBucket).where(RateLimitBucket.limit_name == "login_failure")
        row = (await db.scalars(query)).one()
        assert row.count == 1
        assert email not in row.bucket_hash and len(row.bucket_hash) == 64
        assert row.window_start.timestamp() % 600 == 0
