"""명세의 인증 선언과 오류 모양이 실제 동작과 같은지 본다(공용 규약 M8, N1)."""

from __future__ import annotations

from typing import Any
from unittest.mock import AsyncMock

import httpx
import pytest
from fastapi import FastAPI

from app.api.v1.healthz import router as health_router
from app.core.deps import get_db
from app.core.openapi import SECURITY_SCHEMES
from app.main import app

#: 로그인 없이 부르는 경로. 주소에 든 토큰(공유 링크, 저장소 주소)은 인증 방식으로 선언할 수 없다.
PUBLIC = {
    "GET /health",
    "GET /health/admin-login",
    "GET /health/cache-target-sync",
    "GET /health/db",
    "GET /health/feature-reference-reconciliation",
    "GET /readyz",
    "GET /version",
    "POST /map-auth/{client}/start",
    "POST /map-auth/{client}/exchange",
    "POST /auth/login",
    "GET /auth/oauth/providers",
    "GET /auth/oauth/{provider}/callback",
    "POST /auth/oauth/{provider}/start",
    "POST /auth/password/reset",
    "POST /auth/password/reset-request",
    "POST /auth/register",
    "POST /auth/verify-email",
    "POST /auth/verify-email/resend",
    "POST /mobile/auth/login",
    "POST /mobile/auth/oauth/exchange",
    "POST /mobile/auth/oauth/google/start",
    "POST /mobile/auth/refresh",
    "POST /mobile/auth/verify-email",
    "GET /mobile/shared/{trip_id}/{token}/vworld/token",
    "GET /notice-plans",
    "GET /notice-plans/{notice_plan_id}",
    "GET /notice-plans/{notice_plan_id}/highlights",
    "GET /public/beaches",
    "GET /public/beaches/map-markers",
    "GET /public/beaches/{feature_id}",
    "GET /public/festivals/map-markers",
    "GET /public/festivals/monthly",
    "GET /public/festivals/{feature_id}",
    "GET /storage/downloads/{token}",
    "PUT /storage/uploads/{token}",
    "POST /trips/{trip_id}/join-preview",
    "GET /trips/{trip_id}/shared/{token}",
    "GET /trips/{trip_id}/shared/{token}/comments",
}


def _operations() -> dict[str, dict[str, Any]]:
    return {
        f"{method.upper()} {path}": operation
        for path, item in app.openapi()["paths"].items()
        for method, operation in item.items()
    }


def test_only_poi_delete_allows_omitting_if_match_among_versioned_writes() -> None:
    operations = _operations()
    path = "/trips/{trip_id}/pois/{poi_id}"
    deletion = operations[f"DELETE {path}"]
    assert {"204", "409", "422"} <= deletion["responses"].keys()
    for name in (f"DELETE {path}", f"PATCH {path}", f"POST {path}/move"):
        (header,) = (p for p in operations[name]["parameters"] if p["name"] == "If-Match")
        assert header["in"] == "header"
        assert header["required"] is (name != f"DELETE {path}")
        schema = header["schema"]
        assert any(s["type"] == "integer" for s in schema.get("anyOf", [schema]))


def test_every_operation_declares_its_credentials() -> None:
    operations = _operations()
    assert {name for name, item in operations.items() if "security" not in item} == PUBLIC
    schemes = app.openapi()["components"]["securitySchemes"]
    assert set(SECURITY_SCHEMES) | {"ServiceToken", "TelegramPlannerKey"} == set(schemes)
    used = {key for item in operations.values() for way in item.get("security", []) for key in way}
    assert used == set(schemes)


def test_admin_operations_need_the_admin_web_secret() -> None:
    admin = {name: item for name, item in _operations().items() if " /admin/" in name}
    assert admin
    assert all("AdminProxySecret" in way for item in admin.values() for way in item["security"])
    assert _operations()["GET /auth/me"]["security"] == [{"UserSession": []}, {"UserBearer": []}]


def test_declared_credentials_are_not_repeated_as_parameters() -> None:
    names = {
        parameter["name"].lower()
        for item in _operations().values()
        for parameter in item.get("parameters", [])
        if parameter["in"] in {"header", "cookie"}
    }
    assert not names & {"authorization", "pinvi_access", "pinvi_refresh"}


async def test_validation_error_matches_the_declared_shape() -> None:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.post("/auth/login", json={"email": 1})
    declared = _operations()["POST /auth/login"]["responses"]["422"]["content"]["application/json"]
    assert declared["schema"] == {"$ref": "#/components/schemas/ValidationErrorResponse"}
    model = app.openapi()["components"]["schemas"]["ValidationErrorResponse"]
    error = model["properties"]["error"]
    body = response.json()
    assert response.status_code == 422
    assert set(body) == set(model["properties"])
    assert set(body["error"]) == set(error["required"])
    items = error["properties"]["details"]["properties"]["errors"]["items"]
    assert body["error"]["details"]["errors"]
    assert all(set(item) == set(items["required"]) for item in body["error"]["details"]["errors"])


@pytest.mark.parametrize("revision", ["a" * 40, "development", ""])
async def test_version_reports_only_a_real_commit(
    monkeypatch: pytest.MonkeyPatch, revision: str
) -> None:
    monkeypatch.setenv("PINVI_SOURCE_REVISION", revision)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/version")
    body = response.json()
    assert response.status_code == 200
    assert (body["service"], body["version"]) == ("pinvi-api", app.version)
    assert body["commit"] == (revision if len(revision) == 40 else None)


@pytest.mark.parametrize(
    ("failure", "state"),
    [
        (None, "ok"),
        (OSError("private-marker"), "failed"),
        (TimeoutError("private-marker"), "timeout"),
    ],
)
async def test_readyz_follows_the_database(failure: Exception | None, state: str) -> None:
    db = AsyncMock()
    db.execute.side_effect = failure
    probe = FastAPI()
    probe.include_router(health_router)
    probe.dependency_overrides[get_db] = lambda: db
    transport = httpx.ASGITransport(app=probe)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/readyz")
    body = response.json()
    assert response.status_code == (200 if failure is None else 503)
    assert body["ready"] is (failure is None)
    assert body["status"] == ("ok" if failure is None else "degraded")
    assert [(item["name"], item["status"]) for item in body["components"]] == [("db", state)]
    assert "private-marker" not in response.text


def test_map_credentials_never_advertise_pinvi_access() -> None:
    for op in [
        "GET /map-auth/{client}/session",
        "GET /map-auth/{client}/check",
        "POST /map-auth/{client}/logout",
    ]:
        item = _operations()[op]
        assert item["security"] == [
            {"MapFuel": []},
            {"MapEv": []},
            {"MapForest": []},
            {"MapAndroid": []},
        ]
        assert "content" not in item["responses"]["422"]
