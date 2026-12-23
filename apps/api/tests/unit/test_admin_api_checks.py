import uuid
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.admin.api_checks import router
from app.core.deps import get_db
from app.middleware.admin_proxy import AdminProxyMiddleware
from app.models.admin_account import AdminAccount
from tests.integration._admin_web import admin_headers


@pytest.mark.parametrize("role", ["admin", "operator", "cpo", "user"])
def test_database_check_preserves_rbac(role: str) -> None:
    app = FastAPI()
    app.include_router(router)
    app.add_middleware(AdminProxyMiddleware)
    admin_id = uuid.uuid4()
    user = AdminAccount(admin_id=admin_id, username="tester", roles=[role], active=True)
    db = Mock(in_transaction=lambda: False)
    db.scalar = AsyncMock(side_effect=[user, user, 1, user, RuntimeError("private detail")])
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app, headers=admin_headers(admin_id))
    path = "/admin/api-checks/"
    assert client.post(path + "unknown").status_code == 404
    response = client.post(path + "database")
    if role in {"cpo", "user"}:
        assert response.status_code == 404
        assert db.scalar.await_count == 2
        return
    data = response.json()["data"]
    assert data == {"id": "database", "status": "ok", "elapsed_ms": data["elapsed_ms"]}
    assert str(db.scalar.call_args.args[0]) == "SELECT 1"
    response = client.post(path + "database")
    assert response.json()["data"]["status"] == "failed"
    assert "private detail" not in response.text
