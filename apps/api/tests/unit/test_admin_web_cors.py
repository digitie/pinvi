"""따로 연 관리 화면의 출처에는 파일 올리기만 허용한다."""

from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings, settings
from app.middleware.cors import PinviCORSMiddleware

WEB = "https://pinvi.example.test"
ADMIN = "https://admin.example.test"


@pytest.fixture
def client(monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr(settings, "pinvi_cors_allowed_origins", [WEB])
    monkeypatch.setattr(settings, "pinvi_admin_web_origin", ADMIN)
    app = FastAPI()
    app.add_middleware(PinviCORSMiddleware)

    @app.put("/storage/uploads/{token}")
    async def upload(token: str) -> dict[str, str]:
        return {"token": token}

    @app.get("/users/me")
    async def me() -> dict[str, bool]:
        return {"ok": True}

    return TestClient(app)


def _preflight(client: TestClient, path: str, origin: str, method: str) -> tuple[int, str | None]:
    response = client.options(
        path,
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": "content-type",
        },
    )
    return response.status_code, response.headers.get("access-control-allow-origin")


def test_admin_web_can_only_upload(client: TestClient) -> None:
    assert _preflight(client, "/storage/uploads/t", ADMIN, "PUT") == (200, ADMIN)
    uploaded = client.put("/storage/uploads/t", headers={"Origin": ADMIN})
    assert uploaded.headers["access-control-allow-origin"] == ADMIN
    # 일반 사용자의 쿠키를 싣는 요청은 허용하지 않는다.
    assert "access-control-allow-credentials" not in uploaded.headers

    assert _preflight(client, "/storage/uploads/t", ADMIN, "DELETE")[0] == 400
    for path in ("/users/me", "/storage/uploads"):
        assert _preflight(client, path, ADMIN, "GET") == (400, None)
    read = client.get("/users/me", headers={"Origin": ADMIN})
    assert "access-control-allow-origin" not in read.headers


def test_public_web_is_unchanged(client: TestClient) -> None:
    for path, method in (("/storage/uploads/t", "PUT"), ("/users/me", "GET")):
        assert _preflight(client, path, WEB, method) == (200, WEB)
    read = client.get("/users/me", headers={"Origin": WEB})
    assert read.headers["access-control-allow-origin"] == WEB
    assert read.headers["access-control-allow-credentials"] == "true"


def test_without_a_separate_address_only_the_public_web_is_allowed(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "pinvi_cors_allowed_origins", [WEB])
    monkeypatch.setattr(settings, "pinvi_admin_web_origin", "")
    app = FastAPI()
    app.add_middleware(PinviCORSMiddleware)
    client = TestClient(app)
    for origin in (ADMIN, ""):
        assert _preflight(client, "/storage/uploads/t", origin, "PUT") == (400, None)


def test_admin_web_origin_must_be_an_origin(monkeypatch: pytest.MonkeyPatch) -> None:
    for value in ("", ADMIN, "http://127.0.0.1:12806"):
        monkeypatch.setenv("PINVI_ADMIN_WEB_ORIGIN", value)
        assert Settings().pinvi_admin_web_origin == value
    for value in (f"{ADMIN}/", f"{ADMIN}/admin", "admin.example.test", "*"):
        monkeypatch.setenv("PINVI_ADMIN_WEB_ORIGIN", value)
        with pytest.raises(ValidationError, match="PINVI_ADMIN_WEB_ORIGIN"):
            Settings()
