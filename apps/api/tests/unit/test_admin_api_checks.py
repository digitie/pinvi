import uuid
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.api.v1.admin.api_checks import router
from app.core.deps import get_current_user_id, get_db


@pytest.mark.parametrize("role", ["admin", "operator", "cpo", "user"])
def test_database_check_preserves_rbac(role: str) -> None:
    app = FastAPI()
    app.include_router(router)
    user = SimpleNamespace(roles=[role])
    db = Mock(in_transaction=lambda: False)
    db.scalar = AsyncMock(side_effect=[user, user, 1, user, RuntimeError("private detail")])
    app.dependency_overrides[get_current_user_id] = lambda: str(uuid.uuid4())
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)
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
