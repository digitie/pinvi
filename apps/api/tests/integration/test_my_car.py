"""내 차 연결부터 삭제까지. 현대자동차는 가짜다."""

from __future__ import annotations

import asyncio
from datetime import timedelta
from typing import Any
from urllib.parse import parse_qs, urlsplit
from uuid import UUID

import pytest
from sqlalchemy import func, select, text, update

from app.core.config import settings
from app.core.time import utc_now
from app.models.my_car import CarConnection, CarLinkState, CarReading, CarVehicle
from app.models.user import User
from app.services import my_car as service
from tests._fake_bluelink import EV, GAS, FakeBluelink, install_fake_bluelink

pytestmark = pytest.mark.asyncio
CAR = "/users/me/car"


@pytest.fixture
def fake(monkeypatch: pytest.MonkeyPatch, verified_user: Any) -> FakeBluelink:
    return install_fake_bluelink(monkeypatch, "other@example.com", verified_user[1].upper())


async def _callback(client: Any, **params: str) -> Any:
    return await client.get("/auth/bluelink/callback", params=params, follow_redirects=False)


async def _start(client: Any, return_to: str = "web") -> str:
    response = await client.post(f"{CAR}/connect", json={"return_to": return_to})
    assert response.status_code == 200, response.text
    return parse_qs(urlsplit(response.json()["data"]["authorize_url"]).query)["state"][0]


def _param(location: str, name: str) -> str:
    return parse_qs(urlsplit(location).query)[name][0]


async def _connect(client: Any) -> dict[str, Any]:
    location = (await _callback(client, state=await _start(client), code="code")).headers[
        "location"
    ]
    response = await client.post(f"{CAR}/complete", json={"connect": _param(location, "connect")})
    assert response.status_code == 200, response.text
    return response.json()["data"]


async def _count(session_factory: Any, model: Any) -> int:
    async with session_factory() as db:
        return int(await db.scalar(select(func.count()).select_from(model)))


async def _change(session_factory: Any, **values: Any) -> None:
    async with session_factory() as db:
        await db.execute(update(CarConnection).values(**values))
        await db.commit()


@pytest.mark.parametrize("why", ["not_allowed", "no_settings", "bad_key", "unverified"])
async def test_closed_for_everyone_else(
    client: Any,
    verified_user: Any,
    auth_cookies: Any,
    session_factory: Any,
    monkeypatch: pytest.MonkeyPatch,
    why: str,
) -> None:
    from pydantic import SecretStr

    install_fake_bluelink(
        monkeypatch, "other@example.com" if why == "not_allowed" else verified_user[1]
    )
    if why == "no_settings":
        monkeypatch.setattr(settings, "pinvi_bluelink_client_id", "")
    if why == "bad_key":
        monkeypatch.setattr(settings, "pinvi_bluelink_encryption_key", SecretStr("short"))
    if why == "unverified":
        async with session_factory() as db:
            await db.execute(update(User).values(email_verified_at=None))
            await db.commit()
    client.cookies.update(auth_cookies(verified_user[0]))
    missing = f"{CAR}/vehicles/{verified_user[0]}"
    for method, path, body in [
        ("GET", CAR, None),
        ("DELETE", CAR, None),
        ("POST", f"{CAR}/connect", {"return_to": "web"}),
        ("POST", f"{CAR}/complete", {"connect": "x" * 43}),
        ("POST", f"{CAR}/refresh", None),
        ("PATCH", missing, {"is_primary": True}),
    ]:
        response = await client.request(method, path, json=body)
        assert response.status_code == 404, (method, path)
    me = (await client.get("/auth/me")).json()["data"]
    assert "my_car" not in me
    assert (await _callback(client, state="x", code="y")).status_code == 404


async def test_connect_read_and_disconnect(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any, fake: FakeBluelink
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    assert (await client.get("/auth/me")).json()["data"]["my_car"] is True
    assert (await client.get(CAR)).json()["data"] == {
        "state": "not_connected",
        "problem": None,
        "read_at": None,
        "cars": [],
    }
    data = await _connect(client)
    ev, gas = data["cars"]
    assert data["state"] == "active" and ev["is_primary"] and not gas["is_primary"]
    assert ev["name"] == "시험 전기차" and ev["kind"] == "ev"
    # 내림이다 — 168.9km를 169km로 보이지 않는다.
    assert ev["range"]["km"] == 168 and ev["range"]["at"].startswith("2027-01-0")
    assert ev["battery"]["percent"] == 42 and ev["charging"]["state"] == "unplugged"
    assert set(ev["warnings"].values()) == {False}
    assert gas["warnings"].pop("incomplete") is False
    assert gas["battery"] is None and set(gas["warnings"].values()) == {None}
    gas["warnings"]["incomplete"] = False
    assert not any(GAS in path and "/ev/" in path for path in fake.calls)

    async with session_factory() as db:
        row = await db.scalar(select(CarConnection))
        assert "access" not in row.access_ciphertext and "refresh" not in row.refresh_ciphertext
        for vehicle in await db.scalars(select(CarVehicle)):
            assert "synthetic" not in vehicle.car_id_hash
        logged = await db.execute(text("SELECT to_jsonb(t)::text FROM ops_console.ops_call_log t"))
        assert not any("synthetic" in line or "access-" in line for line in logged.scalars())
    assert EV not in str(data)

    # 10분 안에는 다시 부르지 않는다.
    before = fake.calls.total()
    assert (await client.get(CAR)).json()["data"]["cars"] == data["cars"]
    assert fake.calls.total() == before

    gas_id = gas["vehicle_id"]
    changed = (
        await client.patch(
            f"{CAR}/vehicles/{gas_id}", json={"is_primary": True, "fuel_type": "diesel"}
        )
    ).json()["data"]["cars"]
    assert [(car["is_primary"], car["fuel_type"]) for car in changed] == [
        (True, "diesel"),
        (False, None),
    ]
    for bad in [{"fuel_type": "water"}, {"is_primary": False}, {"name": "x"}]:
        assert (await client.patch(f"{CAR}/vehicles/{gas_id}", json=bad)).status_code == 422
    other = f"{CAR}/vehicles/{verified_user[0]}"
    assert (await client.patch(other, json={"is_primary": True})).status_code == 404

    assert (await client.delete(CAR)).status_code == 204
    assert fake.calls["delete"] == 1 and fake.forms[-1]["access_token"] == "access-1"
    for model in (CarConnection, CarVehicle, CarReading, CarLinkState):
        assert await _count(session_factory, model) == 0
    assert (await client.get(CAR)).json()["data"]["state"] == "not_connected"
    assert (await client.post(f"{CAR}/refresh")).status_code == 404


async def test_state_belongs_to_one_user_and_one_use(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any, fake: FakeBluelink
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    first = await _start(client, "app")
    state = await _start(client, "app")
    # 새로 시작하면 앞의 것은 쓸 수 없다.
    assert (await _callback(client, state=first, code="c")).status_code == 404

    location = (await _callback(client, state=state, code="c")).headers["location"]
    handoff = _param(location, "connect")
    assert location == f"pinvi://car?connect={handoff}"
    again = (await _callback(client, state=state, code="c2")).headers["location"]
    assert again == "pinvi://car?connect_error=expired"

    async with session_factory() as db:
        stranger = User(
            email="other@example.com", status="active", is_active=True, email_verified_at=utc_now()
        )
        db.add(stranger)
        await db.commit()
        stranger_id = str(stranger.user_id)
    client.cookies.update(auth_cookies(stranger_id))
    stolen = await client.post(f"{CAR}/complete", json={"connect": handoff})
    assert stolen.status_code == 409 and stolen.json()["error"]["code"] == "CAR_LINK_EXPIRED"
    assert not fake.forms

    client.cookies.update(auth_cookies(verified_user[0]))
    assert (await client.post(f"{CAR}/complete", json={"connect": handoff})).status_code == 200
    assert (await client.post(f"{CAR}/complete", json={"connect": handoff})).status_code == 409
    assert fake.forms[0]["code"] == "c"

    client.cookies.update(auth_cookies(stranger_id))
    assert (await client.get(CAR)).json()["data"]["state"] == "not_connected"


async def test_denied_expired_and_foreign_return(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any, fake: FakeBluelink
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    for bad in ["https://evil.example", "//evil.example", ""]:
        assert (await client.post(f"{CAR}/connect", json={"return_to": bad})).status_code == 422
    web = f"{settings.pinvi_web_base_url.rstrip('/')}/settings/car"
    denied = await _callback(client, state=await _start(client), errCode="4003")
    assert denied.status_code == 303
    assert denied.headers["location"] == f"{web}?connect_error=denied"
    assert denied.headers["cache-control"] == "no-store"

    # 시간이 지나도 시작한 곳으로 돌아간다.
    for return_to, home in (("web", web), ("app", "pinvi://car")):
        for answer in ({"code": "c"}, {"errCode": "4003"}):
            state = await _start(client, return_to)
            async with session_factory() as db:
                await db.execute(update(CarLinkState).values(expires_at=utc_now()))
                await db.commit()
            late = await _callback(client, state=state, **answer)
            assert late.headers["location"] == f"{home}?connect_error=expired"

    fake.override["authorization_code"] = (400, {"errCode": "4002"})
    location = (await _callback(client, state=await _start(client), code="c")).headers["location"]
    failed = await client.post(f"{CAR}/complete", json={"connect": _param(location, "connect")})
    assert failed.status_code == 502 and failed.json()["error"]["code"] == "CAR_LINK_FAILED"
    assert await _count(session_factory, CarConnection) == 0


async def test_refresh_interval_and_partial_failure(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any, fake: FakeBluelink
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    await _connect(client)
    soon = await client.post(f"{CAR}/refresh")
    assert soon.status_code == 429 and 0 < int(soon.headers["retry-after"]) <= 60

    async def refresh() -> dict[str, Any]:
        await _change(session_factory, read_started_at=utc_now() - timedelta(seconds=61))
        response = await client.post(f"{CAR}/refresh")
        assert response.status_code == 200
        return response.json()["data"]

    # 한 항목만 실패하면 그 항목은 앞의 값과 시각을 그대로 둔다.
    fake.range_km = 90
    fake.override[f"/car/status/{EV}/ev/battery"] = (503, {})
    ev = (await refresh())["cars"][0]
    assert ev["range"]["km"] == 90 and ev["battery"]["percent"] == 42
    # 값이 없다는 답은 "없음"이다.
    fake.override[f"/car/status/{EV}/dte"] = (400, {"errCode": "4043"})
    assert (await refresh())["cars"][0]["range"] is None
    # 전체가 실패하면 앞의 값을 주고 까닭을 적는다.
    fake.override["/car/profile/carlist"] = (503, {})
    data = await refresh()
    assert data["problem"] == "unavailable" and len(data["cars"]) == 2
    # 현대자동차에서 사라진 차는 우리 쪽에서도 지우고 대표 차를 넘긴다.
    del fake.override["/car/profile/carlist"]
    fake.cars = fake.cars[1:]
    data = await refresh()
    assert data["problem"] is None
    assert [(car["name"], car["is_primary"]) for car in data["cars"]] == [("시험 기름차", True)]


async def test_unanswered_warning_keeps_its_state(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any, fake: FakeBluelink
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    washer = f"/car/status/warning/{EV}/washerFluid"
    fake.override[washer] = (200, {"status": True})
    # 그 차에 없는 경고등은 꺼진 것이다.
    fake.override[f"/car/status/warning/{EV}/lowFuel"] = (400, {"errCode": "4006"})
    first = (await _connect(client))["cars"][0]["warnings"]
    assert first["washer_fluid"] is True and first["low_fuel"] is False
    assert first["incomplete"] is False

    async def read() -> dict[str, Any]:
        await _change(session_factory, read_started_at=None)
        return (await client.get(CAR)).json()["data"]["cars"][0]["warnings"]

    fake.override[washer] = (503, {})
    assert await read() == first | {"incomplete": True}
    fake.override[washer] = (200, {"status": False})
    assert await read() == first | {"washer_fluid": False}


@pytest.mark.parametrize("failure", ["refused", "slow", "disconnected", "login"])
async def test_first_read_that_does_not_finish(
    client: Any,
    verified_user: Any,
    auth_cookies: Any,
    session_factory: Any,
    fake: FakeBluelink,
    monkeypatch: pytest.MonkeyPatch,
    failure: str,
) -> None:
    """차 목록을 받은 적이 없으면 `read_at`이 null이다. 차가 없다고 하지 않는다."""
    client.cookies.update(auth_cookies(verified_user[0]))
    if failure == "refused":
        fake.override["/car/profile/carlist"] = (503, {})
    if failure == "login":
        fake.override["/car/profile/carlist"] = (401, {"errCode": "4010"})
    if failure in {"slow", "disconnected"}:
        if failure == "slow":
            monkeypatch.setattr(service, "READ_TIMEOUT_SECONDS", 0.05)

        async def stuck(*_: Any) -> Any:
            if failure == "disconnected":
                assert (await client.delete(CAR)).status_code == 204
                raise TimeoutError
            await asyncio.sleep(5)

        monkeypatch.setattr(service, "_read_values", stuck)
    data = await _connect(client)
    assert data["cars"] == [] and data["read_at"] is None
    assert (data["state"], data["problem"]) == {
        "refused": ("active", "unavailable"),
        "slow": ("active", "unavailable"),
        "disconnected": ("not_connected", None),
        "login": ("expired", None),
    }[failure]


async def test_reading_in_another_request_is_not_an_empty_list(
    client: Any,
    verified_user: Any,
    auth_cookies: Any,
    session_factory: Any,
    fake: FakeBluelink,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    real = service._read_values
    seen: list[dict[str, Any]] = []

    async def watched(*args: Any) -> Any:
        seen.append((await client.get(CAR)).json()["data"])
        return await real(*args)

    monkeypatch.setattr(service, "_read_values", watched)
    assert len((await _connect(client))["cars"]) == 2
    assert seen == [{"state": "active", "problem": None, "read_at": None, "cars": []}]


async def test_first_connect_without_consent(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any, fake: FakeBluelink
) -> None:
    """제3자 제공 동의가 없으면 연결은 되고 차 없이 동의가 필요하다고 알린다."""
    client.cookies.update(auth_cookies(verified_user[0]))
    fake.override["/car/profile/carlist"] = (403, {"errCode": "5005"})
    data = await _connect(client)
    assert (data["state"], data["problem"], data["cars"]) == ("active", "consent", [])
    # 동의한 뒤 다시 읽으면 이어진다.
    fake.override.clear()
    await _change(session_factory, read_started_at=None)
    data = (await client.post(f"{CAR}/refresh")).json()["data"]
    assert data["problem"] is None and len(data["cars"]) == 2


async def test_withdrawn_consent_removes_values(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any, fake: FakeBluelink
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    await _connect(client)
    # 철회 알림은 받지 않는다. 다음 읽기 전에는 값이 남는다.
    assert await _count(session_factory, CarReading) == 2
    fake.override[f"/car/status/{EV}/dte"] = (403, {"errCode": "5005"})
    await _change(session_factory, read_started_at=utc_now() - timedelta(minutes=11))
    data = (await client.get(CAR)).json()["data"]
    assert data["problem"] == "consent"
    assert [(car["name"], car["is_primary"]) for car in data["cars"]] == [("시험 기름차", True)]
    assert await _count(session_factory, CarReading) == 1

    fake.override["/car/profile/carlist"] = (403, {"errCode": "5005"})
    await _change(session_factory, read_started_at=None)
    data = (await client.get(CAR)).json()["data"]
    assert (data["problem"], data["cars"]) == ("consent", [])
    assert (
        await _count(session_factory, CarVehicle) == await _count(session_factory, CarReading) == 0
    )


async def test_app_login_tells_the_app(
    client: Any, session_factory: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    """앱은 로그인 응답의 사용자를 그대로 쓴다. `/auth/me`와 같아야 메뉴가 나온다."""
    from app.core.security import hash_password

    install_fake_bluelink(monkeypatch, "car@example.com")
    async with session_factory() as db:
        for email in ("car@example.com", "other@example.com"):
            db.add(
                User(
                    email=email,
                    password_hash=hash_password("carcar-Test-1"),
                    nickname="시험",
                    status="active",
                    email_verified_at=utc_now(),
                )
            )
        await db.commit()
    for email, seen in (("car@example.com", True), ("other@example.com", False)):
        response = await client.post(
            "/mobile/auth/login", json={"email": email, "password": "carcar-Test-1"}
        )
        assert response.status_code == 200, response.text
        assert ("my_car" in response.json()["data"]["user"]) is seen


async def test_old_values_are_read_once(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any, fake: FakeBluelink
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    await _connect(client)
    await _change(session_factory, read_started_at=utc_now() - timedelta(minutes=11))
    await asyncio.gather(*(client.get(CAR) for _ in range(4)))
    assert fake.calls["/car/profile/carlist"] == 2


async def test_refresh_token_is_used_once(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any, fake: FakeBluelink
) -> None:
    from app.clients import bluelink

    uid = UUID(verified_user[0])
    client.cookies.update(auth_cookies(verified_user[0]))
    await _connect(client)
    await _change(session_factory, access_expires_at=utc_now())

    async def token() -> str:
        async with session_factory() as db, bluelink.http_client() as http:
            return (await service._access_token(db, bluelink.BluelinkClient(http), user_id=uid))[1]

    assert set(await asyncio.gather(*(token() for _ in range(5)))) == {"access-2"}
    assert fake.calls["refresh_token"] == 1

    # 남은 시간이 있어도 거절당하면 한 번 새로 받아 읽는다.
    fake.valid_access.clear()
    await _change(session_factory, read_started_at=None)
    assert (await client.get(CAR)).json()["data"]["problem"] is None
    assert fake.calls["refresh_token"] == 2


async def test_expired_login_keeps_choices_for_reconnect(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any, fake: FakeBluelink
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    gas = (await _connect(client))["cars"][1]
    await client.patch(
        f"{CAR}/vehicles/{gas['vehicle_id']}", json={"is_primary": True, "fuel_type": "lpg"}
    )
    fake.valid_refresh.clear()
    await _change(session_factory, access_expires_at=utc_now(), read_started_at=None)
    assert (await client.get(CAR)).json()["data"]["state"] == "expired"
    async with session_factory() as db:
        row = await db.scalar(select(CarConnection))
        assert row.access_ciphertext is None and row.refresh_ciphertext is None
    assert await _count(session_factory, CarReading) == 0
    before = fake.calls.total()
    assert (await client.post(f"{CAR}/refresh")).json()["data"]["state"] == "expired"
    assert fake.calls.total() == before

    # 다시 연결한 뒤 첫 읽기가 실패하면 값이 없는 차를 보이지 않는다.
    fake.override["/car/profile/carlist"] = (503, {})
    data = await _connect(client)
    assert (data["state"], data["problem"], data["read_at"]) == ("active", "unavailable", None)
    assert data["cars"] == []
    fake.override.clear()
    await _change(session_factory, read_started_at=None)
    data = (await client.get(CAR)).json()["data"]
    assert (data["cars"][0]["name"], data["cars"][0]["fuel_type"]) == ("시험 기름차", "lpg")


async def test_late_read_does_not_revive_a_disconnected_car(
    client: Any,
    verified_user: Any,
    auth_cookies: Any,
    session_factory: Any,
    fake: FakeBluelink,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    await _connect(client)
    await _change(session_factory, read_started_at=None)
    real = service._read_values

    async def slow(*args: Any) -> Any:
        values = await real(*args)
        assert (await client.delete(CAR)).status_code == 204
        return values

    monkeypatch.setattr(service, "_read_values", slow)
    assert (await client.get(CAR)).json()["data"]["state"] == "not_connected"
    assert await _count(session_factory, CarVehicle) == 0


@pytest.mark.parametrize("failure", ["refused", "key_changed"])
async def test_disconnect_deletes_even_when_hyundai_fails(
    client: Any,
    verified_user: Any,
    auth_cookies: Any,
    session_factory: Any,
    fake: FakeBluelink,
    monkeypatch: pytest.MonkeyPatch,
    failure: str,
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    await _connect(client)
    if failure == "refused":
        fake.override["delete"] = (503, {})
    else:
        install_fake_bluelink(monkeypatch, verified_user[1])
    assert (await client.delete(CAR)).status_code == 204
    assert fake.calls["delete"] == (1 if failure == "refused" else 0)
    for model in (CarConnection, CarVehicle, CarReading):
        assert await _count(session_factory, model) == 0


async def test_disconnect_renews_a_rejected_token_once(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any, fake: FakeBluelink
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    await _connect(client)
    # 시간은 남았지만 현대자동차가 먼저 무효로 만든 토큰이다.
    fake.valid_access.clear()
    assert (await client.delete(CAR)).status_code == 204
    assert fake.calls["refresh_token"] == 1 and fake.calls["delete"] == 2
    assert fake.forms[-1]["access_token"] == "access-2" and not fake.valid_access

    await _connect(client)
    fake.override["delete"] = (401, {"errCode": "4010"})
    assert (await client.delete(CAR)).status_code == 204
    assert fake.calls["refresh_token"] == 2 and fake.calls["delete"] == 4
    assert await _count(session_factory, CarConnection) == 0


async def test_ciphertext_moved_to_another_user_is_useless(
    client: Any,
    verified_user: Any,
    auth_cookies: Any,
    session_factory: Any,
    fake: FakeBluelink,
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    await _connect(client)
    async with session_factory() as db:
        other = User(email="other@example.com", status="active", email_verified_at=utc_now())
        db.add(other)
        await db.flush()
        mine = await db.scalar(select(CarConnection))
        db.add(
            CarConnection(
                user_id=other.user_id,
                connection_id=mine.connection_id,
                access_ciphertext=mine.access_ciphertext,
                refresh_ciphertext=mine.refresh_ciphertext,
                access_expires_at=mine.access_expires_at,
            )
        )
        await db.commit()
        before = fake.calls.total()
        assert (await service.my_car(db, user_id=other.user_id)).state == "expired"
    assert fake.calls.total() == before


@pytest.mark.parametrize("failure", [None, "refused", "key_changed"])
async def test_disconnect_all_before_changing_the_key(
    client: Any,
    verified_user: Any,
    auth_cookies: Any,
    session_factory: Any,
    fake: FakeBluelink,
    monkeypatch: pytest.MonkeyPatch,
    failure: str | None,
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    await _connect(client)
    await _start(client)
    # 새 연결을 막으려고 허용 목록을 먼저 비운다. 그래도 끊을 수 있어야 한다.
    monkeypatch.setattr(settings, "pinvi_bluelink_allowed_emails", "")
    if failure == "refused":
        fake.override["delete"] = (503, {})
    if failure == "key_changed":
        install_fake_bluelink(monkeypatch)
    async with session_factory() as db:
        assert await service.count_connections(db) == 1
        assert await service.disconnect_all(db) == (1, 0 if failure is None else 1)
        assert await service.disconnect_all(db) == (0, 0)
    assert fake.calls["delete"] == (0 if failure == "key_changed" else 1)
    for model in (CarConnection, CarVehicle, CarReading, CarLinkState):
        assert await _count(session_factory, model) == 0


async def test_disconnect_all_command(
    client: Any,
    verified_user: Any,
    auth_cookies: Any,
    session_factory: Any,
    fake: FakeBluelink,
    capsys: pytest.CaptureFixture[str],
) -> None:
    from app.commands import my_car_disconnect_all as command

    client.cookies.update(auth_cookies(verified_user[0]))
    await _connect(client)
    assert await command._run(confirm=False) == 0
    assert "끊을 연결: 1개" in capsys.readouterr().out
    assert await _count(session_factory, CarConnection) == 1
    assert await command._run(confirm=True) == 0
    assert "지운 연결: 1개" in capsys.readouterr().out
    assert fake.calls["delete"] == 1 and await _count(session_factory, CarConnection) == 0


async def test_account_deletion_removes_the_car(
    client: Any, verified_user: Any, auth_cookies: Any, session_factory: Any, fake: FakeBluelink
) -> None:
    client.cookies.update(auth_cookies(verified_user[0]))
    await _connect(client)
    await _start(client)
    await _change(session_factory, access_expires_at=utc_now())
    assert (await client.delete("/users/me")).status_code == 204
    # 만료된 access token은 갱신한 뒤 지운다.
    assert fake.calls["refresh_token"] == fake.calls["delete"] == 1
    for model in (CarConnection, CarVehicle, CarReading, CarLinkState):
        assert await _count(session_factory, model) == 0


@pytest.mark.parametrize("action", ["schedule_user_delete", "anonymize_user_now"])
async def test_admin_deletion_removes_the_car(
    client: Any,
    verified_user: Any,
    auth_cookies: Any,
    session_factory: Any,
    fake: FakeBluelink,
    action: str,
) -> None:
    from uuid import uuid4

    from app.services import admin_user_lifecycle

    client.cookies.update(auth_cookies(verified_user[0]))
    await _connect(client)
    async with session_factory() as db:
        result = await getattr(admin_user_lifecycle, action)(
            db, user_id=UUID(verified_user[0]), actor_id=uuid4()
        )
        await db.commit()
    assert result.car_tokens is not None and "access-1" not in repr(result)
    await service.revoke_tokens(result.car_tokens)
    assert fake.calls["delete"] == 1
    assert await _count(session_factory, CarConnection) == 0
