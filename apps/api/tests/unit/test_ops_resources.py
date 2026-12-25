"""운영 자원 조회는 지표 권한에 한정하고 캐시 적중 시에도 권한을 검사한다."""

from __future__ import annotations

import asyncio
from types import SimpleNamespace
from uuid import uuid4

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from kortravelcommon.ops import resource_snapshot
from kortravelcommon.ops.live import SCOPE_AUDIT, Principal

from app.api.v1.admin import ops
from app.core.rbac import AdminActor
from app.services import ops_console_live


def _app() -> FastAPI:
    app = FastAPI()
    app.include_router(ops.router)
    user = SimpleNamespace(admin_id="opaque", username="operator", roles=frozenset({"operator"}))
    app.dependency_overrides[ops.ops_user] = lambda: user
    return app


def test_audit_topic_and_rest_follow_scopes() -> None:
    app = _app()
    scopes = frozenset({"ops:read", "ops:metrics"})
    app.dependency_overrides[ops.ops_principal] = lambda: Principal(sub="opaque", scopes=scopes)
    with TestClient(app) as client:
        data = client.get("/admin/ops/capabilities").json()["data"]
        assert "logs" not in data["capabilities"]
        assert {"action", "log.tail", "dagster.run_log"}.isdisjoint(data["topics"])
        assert client.get("/admin/ops/logs?source=audit").status_code == 404
        assert client.get("/admin/ops/calls/inbound").status_code == 404
        scopes = frozenset({"ops:read", "ops:logs"})
        data = client.get("/admin/ops/capabilities").json()["data"]
        assert "logs" in data["capabilities"] and "log.tail" in data["topics"]
        assert "action" not in data["topics"]  # 다른 계정의 작업이 담겨 `ops:audit`가 있어야 온다


def test_operator_ticket_has_no_live_audit_scope() -> None:
    """운영자 ticket에 `ops:audit`가 들어가면 다른 계정의 작업이 실시간으로 온다."""
    user = AdminActor(admin_id=uuid4(), username="operator", roles=frozenset({"operator"}))
    principal = asyncio.run(ops_console_live.ops_principal(user))
    assert SCOPE_AUDIT not in principal.scopes


def test_resource_access_and_capability(monkeypatch: pytest.MonkeyPatch) -> None:
    app = _app()
    calls = []

    async def fail_db(_engine: object) -> None:
        calls.append("db")
        raise RuntimeError("private-db")

    async def upstream(_transport: object, _request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, text="private-upstream")

    monkeypatch.setattr(resource_snapshot, "read_database", fail_db)
    monkeypatch.setattr(httpx.AsyncHTTPTransport, "handle_async_request", upstream)
    scopes = frozenset({"ops:read"})
    app.dependency_overrides[ops.ops_principal] = lambda: Principal(sub="opaque", scopes=scopes)
    path = "/admin/ops/resources"
    with TestClient(app) as client:
        assert client.get(path).status_code == 404
        assert not hasattr(app.state, "ops_resource_reader")
        caps = client.get("/admin/ops/capabilities").json()["data"]["capabilities"]
        assert "resources" not in caps
        scopes = frozenset({"ops:read", "ops:metrics"})
        caps = client.get("/admin/ops/capabilities").json()["data"]["capabilities"]
        assert "resources" in caps
        assert client.get(path + "?url=injected").status_code == 422
        assert not calls
        response = client.get(path)
        assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
        assert "private-" not in response.text
        # Docker socket 메타데이터 원천(`ops_system.PinviResourceReader`)도 함께 선언한다.
        assert {s["name"] for s in response.json()["meta"]["sources"]} == {
            "dagster",
            "prometheus",
            "postgres",
            "docker",
        }
        scopes = frozenset({"ops:read"})
        assert client.get(path).status_code == 404
        assert calls == ["db"]
