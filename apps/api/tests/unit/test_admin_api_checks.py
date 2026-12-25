import uuid
from unittest.mock import AsyncMock, Mock

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app.api.v1.admin.api_checks import router
from app.core.deps import get_db
from app.middleware.admin_proxy import (
    ACCOUNT_HEADER,
    CLIENT_IP_HEADER,
    LEGACY_ACCOUNT_HEADER,
    SECRET_HEADER,
    AdminProxyMiddleware,
)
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


def _forwarded(headers: dict[str, str]) -> dict[str, object]:
    """미들웨어를 지난 요청에서 알아본 계정과 남은 헤더 이름을 돌려준다."""
    app = FastAPI()
    app.add_middleware(AdminProxyMiddleware)

    @app.get("/admin/seen")
    def seen(request: Request) -> dict[str, object]:
        account = getattr(request.state, "admin_id", None)
        return {
            "account": str(account) if account else None,
            "verified": getattr(request.state, "admin_proxy", False),
            "names": sorted(name for name in request.headers if name.startswith("x-pinvi")),
        }

    result: dict[str, object] = TestClient(app).get("/admin/seen", headers=headers).json()
    return result


def test_the_account_comes_under_either_name() -> None:
    admin_id, other = str(uuid.uuid4()), str(uuid.uuid4())
    base = {
        name: value
        for name, value in admin_headers(admin_id).items()
        if name in (SECRET_HEADER, CLIENT_IP_HEADER)
    }
    for names in (
        (ACCOUNT_HEADER,),
        (LEGACY_ACCOUNT_HEADER,),
        (ACCOUNT_HEADER, LEGACY_ACCOUNT_HEADER),
    ):
        assert _forwarded({**base, **dict.fromkeys(names, admin_id)}) == {
            "account": admin_id,
            "verified": True,
            "names": [],
        }
    refused = {"account": None, "verified": False, "names": []}
    assert _forwarded({**base, ACCOUNT_HEADER: admin_id, LEGACY_ACCOUNT_HEADER: other}) == refused
    assert _forwarded(dict.fromkeys((ACCOUNT_HEADER, LEGACY_ACCOUNT_HEADER), admin_id)) == refused
