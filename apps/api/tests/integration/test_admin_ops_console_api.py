"""공용 운영 콘솔 `{ops}` = `/admin/ops` REST 통합 시험(common ops console §4.1·§4.8·§9.3)."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from sqlalchemy import insert

from app.models.audit import AdminAuditLog, LocationAccessLog
from app.models.email_queue import EmailQueue
from app.models.ops_console import ops_call_log, ops_log, ops_request_log
from app.models.user import User

pytestmark = pytest.mark.asyncio


async def _user(session_factory: Any, roles: list[str]) -> str:
    async with session_factory() as db:
        user = User(
            email=f"ops_{uuid.uuid4().hex[:8]}@pinvi.test",
            password_hash="x",
            nickname="운영",
            status="active",
            roles=roles,
            email_verified_at=datetime.now(UTC),
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)
        return str(user.user_id)


def _call(
    request_id: str, target: str, *, status: int | None = 200, at: datetime
) -> dict[str, Any]:
    return {
        "call_id": "c_" + uuid.uuid4().hex,
        "direction": "outbound",
        "request_id": request_id,
        "run_id": None,
        "step_key": None,
        "target": target,
        "operation": None,
        "method": "GET",
        "url": "https://upstream.example.test/v1/x?serviceKey=[REDACTED]",
        "status": status,
        "result_code": None,
        "duration_ms": 12,
        "bytes_in": None,
        "attempt": 1,
        "error_class": None,
        "started_at": at,
        "ended_at": at + timedelta(milliseconds=12),
    }


async def test_ops_surface_hidden_from_non_admin(client, session_factory, auth_cookies) -> None:
    user_id = await _user(session_factory, ["user"])
    resp = await client.get("/admin/ops/capabilities", cookies=auth_cookies(user_id))
    assert resp.status_code == 404
    resp = await client.get("/admin/ops/resources", cookies=auth_cookies(user_id))
    assert resp.status_code == 404


async def test_capabilities_lists_logs_calls_live(client, session_factory, auth_cookies) -> None:
    admin = await _user(session_factory, ["user", "admin"])
    resp = await client.get("/admin/ops/capabilities", cookies=auth_cookies(admin))
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["data"]["ops_contract"] == 1
    assert set(body["data"]["capabilities"]) == {
        "overview",
        "dagster",
        "failures",
        "logs",
        "calls",
        "resources",
        "live",
        "panels",
        "dependencies",
        "collections",
    }
    assert "log.tail" in body["data"]["topics"]
    assert body["meta"]["request_id"]


async def test_system_logs_keyset_cursor_and_tamper(client, session_factory, auth_cookies) -> None:
    admin = await _user(session_factory, ["user", "operator"])
    now = datetime.now(UTC)
    async with session_factory() as db:
        await db.execute(
            insert(ops_log),
            [
                {
                    "log_id": f"l_{i:02d}",
                    "at": now - timedelta(seconds=i),
                    "level": "ERROR" if i % 2 else "WARNING",
                    "logger": "pinvi.test",
                    "event": "test.event",
                    "message": f"message {i}",
                    "request_id": "request-only" if i == 2 else None,
                    "run_id": "run-only" if i == 3 else None,
                    "actor": None,
                    "detail": {},
                }
                for i in range(5)
            ],
        )
        await db.commit()
    for term, expected in (("REQUEST-ONLY", "l_02"), ("run-only", "l_03")):
        found = await client.get(
            f"/admin/ops/logs?source=system&q={term}", cookies=auth_cookies(admin)
        )
        assert found.status_code == 200
        assert [row["log_id"] for row in found.json()["data"]["items"]] == [expected]
    first = await client.get(
        "/admin/ops/logs?source=system&page_size=2", cookies=auth_cookies(admin)
    )
    assert first.status_code == 200, first.text
    page = first.json()
    assert [item["log_id"] for item in page["data"]["items"]] == ["l_00", "l_01"]
    assert page["meta"]["live_cursor"] is not None
    assert page["meta"]["ledger_id"]
    cursor = page["meta"]["page"]["next_cursor"]
    second = await client.get(
        f"/admin/ops/logs?source=system&page_size=2&cursor={cursor}", cookies=auth_cookies(admin)
    )
    assert [item["log_id"] for item in second.json()["data"]["items"]] == ["l_02", "l_03"]
    # 다른 질의에 재사용한 cursor는 422 CURSOR_TAMPERED
    reused = await client.get(
        f"/admin/ops/logs?source=system&min_level=ERROR&page_size=2&cursor={cursor}",
        cookies=auth_cookies(admin),
    )
    assert reused.status_code == 422
    assert reused.headers["content-type"].startswith("application/problem+json")
    assert reused.json()["code"] == "CURSOR_TAMPERED"
    errors = await client.get(
        "/admin/ops/logs?source=system&min_level=ERROR", cookies=auth_cookies(admin)
    )
    assert {item["level"] for item in errors.json()["data"]["items"]} == {"ERROR"}


async def test_timeline_merges_local_sources_and_marks_map_unavailable(
    client, session_factory, auth_cookies
) -> None:
    admin = await _user(session_factory, ["user", "admin"])
    rid = str(uuid.uuid4())
    now = datetime.now(UTC)
    async with session_factory() as db:
        await db.execute(
            insert(ops_request_log),
            [
                {
                    "request_log_id": "r_" + uuid.uuid4().hex,
                    "request_id": rid,
                    "at": now,
                    "method": "POST",
                    "route": "/trips/{trip_id}",
                    "status": 201,
                    "duration_ms": 40,
                    "actor": None,
                    "client": None,
                    "bytes_out": 10,
                    "error_code": None,
                }
            ],
        )
        await db.execute(
            insert(ops_call_log),
            [_call(rid, "kor_travel_map", at=now + timedelta(milliseconds=5))],
        )
        audit_common = {
            "request_id": uuid.UUID(rid),
            "ip_hash": "0" * 64,
            "prev_hash": uuid.uuid4().hex * 2,
            "content_hash": uuid.uuid4().hex * 2,
        }
        db.add_all(
            [
                AdminAuditLog(
                    **audit_common,
                    occurred_at=now + timedelta(milliseconds=10),
                    actor_user_id=uuid.UUID(admin),
                    action="update",
                    resource_type="trip",
                ),
                LocationAccessLog(
                    **audit_common,
                    occurred_at=now + timedelta(milliseconds=15),
                    user_id=uuid.UUID(admin),
                    endpoint="/trips",
                    purpose="nearby_attractions",
                ),
                EmailQueue(
                    created_at=now + timedelta(milliseconds=20),
                    scheduled_at=now,
                    to_email="test@example.test",
                    template="test",
                    subject="test",
                    payload={"request_id": rid},
                ),
            ]
        )
        await db.commit()
    resp = await client.get(f"/admin/ops/timeline/{rid}", cookies=auth_cookies(admin))
    assert resp.status_code == 200, resp.text
    body = resp.json()
    kinds = [item["kind"] for item in body["data"]["items"]]
    assert kinds == ["request", "call", "action", "log", "log"]
    assert [item["ref"].split(":")[0] for item in body["data"]["items"][2:]] == [
        "admin_audit",
        "location_access",
        "email",
    ]
    assert "[REDACTED]" in body["data"]["items"][1]["summary"]
    sources = {source["name"]: source for source in body["meta"]["sources"]}
    assert sources["pinvi"]["status"] == "ok"
    # Map으로 간 호출이 있으나 ops:logs 자격이 없다 → Map 원천만 unavailable(전체는 성공)
    assert sources["map"]["status"] == "unavailable"
    assert sources["map"]["reason"] in {"NOT_CONFIGURED", "UPSTREAM_UNSUPPORTED"}

    local = await client.get(
        f"/admin/ops/timeline/{rid}?local_only=true", cookies=auth_cookies(admin)
    )
    assert [s["name"] for s in local.json()["meta"]["sources"]] == ["pinvi"]

    bad = await client.get("/admin/ops/timeline/not-a-request-id", cookies=auth_cookies(admin))
    assert bad.status_code == 422


async def test_direct_map_request_timeline_is_explicit_and_local_only_wins(
    client, session_factory, auth_cookies, monkeypatch
) -> None:
    from app.main import app

    admin = await _user(session_factory, ["user", "operator"])
    request_id = str(uuid.uuid4())
    looked_up: list[str] = []

    class MapTimeline:
        def with_request_id(self, _correlation_id: str) -> MapTimeline:
            return self

        async def ops_timeline(self, requested_id: str) -> dict[str, Any]:
            looked_up.append(requested_id)
            return {
                "data": {
                    "items": [
                        {
                            "app": "map",
                            "at": datetime.now(UTC).isoformat(),
                            "kind": "request",
                            "ref": requested_id,
                            "summary": "GET /v1/features",
                        }
                    ]
                }
            }

    monkeypatch.setattr(app.state, "kor_travel_map_admin_client", MapTimeline(), raising=False)
    path = f"/admin/ops/timeline/{request_id}"
    ordinary = await client.get(path, cookies=auth_cookies(admin))
    assert ordinary.status_code == 200
    assert ordinary.json()["data"]["items"] == []
    assert looked_up == []

    direct = await client.get(path + "?include_map=true", cookies=auth_cookies(admin))
    assert direct.status_code == 200, direct.text
    assert [item["app"] for item in direct.json()["data"]["items"]] == ["map"]
    assert looked_up == [request_id]

    local = await client.get(
        path + "?local_only=true&include_map=true", cookies=auth_cookies(admin)
    )
    assert local.status_code == 200
    assert local.json()["data"]["items"] == []
    assert looked_up == [request_id]


async def test_outbound_stats_and_call_detail(client, session_factory, auth_cookies) -> None:
    admin = await _user(session_factory, ["user", "admin"])
    now = datetime.now(UTC)
    rows = [
        _call(str(uuid.uuid4()), "kakao_local", at=now - timedelta(minutes=1)),
        _call(str(uuid.uuid4()), "kakao_local", status=502, at=now - timedelta(minutes=2)),
        _call(str(uuid.uuid4()), "resend", at=now - timedelta(days=3)),  # 창 밖
    ]
    async with session_factory() as db:
        await db.execute(insert(ops_call_log), rows)
        await db.commit()
    resp = await client.get("/admin/ops/calls/outbound", cookies=auth_cookies(admin))
    assert resp.status_code == 200, resp.text
    targets = {t["target"]: t for t in resp.json()["data"]["targets"]}
    assert set(targets) == {"kakao_local"}
    assert targets["kakao_local"]["calls"] == 2
    assert targets["kakao_local"]["errors"] == 1

    listed = await client.get(
        "/admin/ops/calls/outbound/list?failed_only=true", cookies=auth_cookies(admin)
    )
    assert [c["status"] for c in listed.json()["data"]] == [502]

    detail = await client.get(f"/admin/ops/calls/{rows[0]['call_id']}", cookies=auth_cookies(admin))
    assert detail.status_code == 200
    assert detail.json()["data"]["target"] == "kakao_local"
    missing = await client.get("/admin/ops/calls/c_missing", cookies=auth_cookies(admin))
    assert missing.status_code == 404


async def test_live_ticket_requires_allowed_origin(client, session_factory, auth_cookies) -> None:
    from app.core.config import settings
    from app.services.ops_console_live import ops_live_lifespan

    admin = await _user(session_factory, ["user", "admin"])
    async with ops_live_lifespan(None):  # type: ignore[arg-type]
        denied = await client.post(
            "/admin/ops/live/ticket",
            cookies=auth_cookies(admin),
            headers={"Origin": "https://evil.example.test"},
        )
        assert denied.status_code == 403
        origin = settings.pinvi_web_base_url.rstrip("/")
        ok = await client.post(
            "/admin/ops/live/ticket",
            cookies=auth_cookies(admin),
            headers={"Origin": origin, "Sec-Fetch-Site": "same-site"},
        )
        assert ok.status_code == 200, ok.text
        data = ok.json()["data"]
        assert data["ticket"].startswith("kt1.")
        assert data["protocol"] == "kt-ops-live.v1"
