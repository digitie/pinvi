import uuid
from unittest.mock import AsyncMock, Mock

import httpx
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.admin import grafana
from app.core.deps import get_db
from app.middleware.admin_proxy import AdminProxyMiddleware
from app.models.admin_account import AdminAccount
from tests.integration._admin_web import admin_headers

_PATH = "/admin/grafana/health"


def _client(
    monkeypatch: pytest.MonkeyPatch, role: str | None, reply: object
) -> tuple[TestClient, list[str]]:
    calls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(str(request.url))
        if isinstance(reply, Exception):
            raise reply
        return httpx.Response(int(str(reply)))

    real = httpx.AsyncClient
    monkeypatch.setattr(
        grafana.httpx,
        "AsyncClient",
        lambda **kwargs: real(transport=httpx.MockTransport(handler), **kwargs),
    )
    monkeypatch.setattr(
        grafana.settings, "pinvi_grafana_health_url", "http://grafana.internal:3000"
    )
    app = FastAPI()
    app.include_router(grafana.router)
    app.add_middleware(AdminProxyMiddleware)
    admin_id = uuid.uuid4()
    db = Mock(in_transaction=lambda: False)
    db.scalar = AsyncMock(
        return_value=AdminAccount(
            admin_id=admin_id, username="tester", roles=[role or "admin"], active=True
        )
    )
    app.dependency_overrides[get_db] = lambda: db
    # role이 없으면 관리 화면의 웹 서버를 거치지 않은 요청이다.
    headers = admin_headers(admin_id) if role else {}
    return TestClient(app, headers=headers), calls


def test_requires_admin_web(monkeypatch: pytest.MonkeyPatch) -> None:
    client, calls = _client(monkeypatch, None, 200)
    assert client.get(_PATH).status_code == 404
    assert calls == []


@pytest.mark.parametrize("role", ["cpo", "user"])
def test_hides_from_other_roles(monkeypatch: pytest.MonkeyPatch, role: str) -> None:
    client, calls = _client(monkeypatch, role, 200)
    assert client.get(_PATH).status_code == 404
    assert calls == []


@pytest.mark.parametrize("role", ["admin", "operator"])
@pytest.mark.parametrize(
    ("reply", "status"),
    [(200, "ok"), (503, "degraded"), (httpx.ConnectError("private detail"), "degraded")],
)
def test_reports_only_status(
    monkeypatch: pytest.MonkeyPatch, role: str, reply: object, status: str
) -> None:
    client, calls = _client(monkeypatch, role, reply)
    response = client.get(_PATH)
    assert response.status_code == 200
    assert response.json()["data"]["status"] == status
    assert set(response.json()["data"]) == {"status", "message"}
    assert "private detail" not in response.text and "grafana.internal" not in response.text
    assert calls == ["http://grafana.internal:3000/api/health"]
