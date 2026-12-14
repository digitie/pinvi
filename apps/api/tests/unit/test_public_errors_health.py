"""API 검증 오류와 DB 상태 응답의 공개 범위."""

from unittest.mock import AsyncMock
from uuid import UUID

import httpx
import pytest
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError

from app.api.v1.healthz import cache_target_sync_health, router
from app.core.deps import get_db
from app.core.errors import http_exception_handler, validation_exception_handler
from app.mcp.tools.registry import call_tool


async def test_tool_validation_omits_input() -> None:
    with pytest.raises(HTTPException) as caught:
        await call_tool(
            name="get_trip",
            arguments={"trip_id": "private-marker"},
            user_id=UUID(int=0),
            db=AsyncMock(),
            request=Request({"type": "http"}),
        )
    assert caught.value.status_code == 422
    assert "private-marker" not in str(caught.value.detail)
    assert caught.value.detail["details"]["errors"][0]["loc"] == ["trip_id"]


async def test_validation_error_keeps_envelope_without_raw_values() -> None:
    app = FastAPI()
    app.add_exception_handler(RequestValidationError, validation_exception_handler)

    @app.get("/input")
    async def check(count: int) -> int:
        return count

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.get("/input?count=private-marker")
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    item = error["details"]["errors"][0]
    assert item["loc"] == ["query", "count"]
    assert set(item) == {"loc", "type", "msg"}
    assert "private-marker" not in response.text


@pytest.mark.parametrize("failure", [None, RuntimeError("private-marker"), TimeoutError()])
async def test_db_probe_respects_liveness_and_redacts_failures(failure: Exception | None) -> None:
    app = FastAPI()
    app.add_exception_handler(HTTPException, http_exception_handler)
    app.include_router(router)
    db = AsyncMock()
    db.execute.side_effect = failure
    app.dependency_overrides[get_db] = lambda: db
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        live = await client.get("/health")
        assert live.json()["service"] == "pinvi-api"
        db.execute.assert_not_called()
        response = await client.get("/health/db")
    db.execute.assert_awaited_once()
    if failure is None:
        assert response.status_code == 200
        assert response.json()["database"] == "ok"
        assert response.json()["latency_ms"] >= 0
    else:
        assert response.status_code == 503
        assert response.json()["error"]["code"] == "DB_UNAVAILABLE"
        assert response.json()["error"]["details"] == {"reason": type(failure).__name__}
        assert "private-marker" not in response.text


async def test_cache_target_check_keeps_status_and_drops_database_exception() -> None:
    db = AsyncMock()
    db.get.side_effect = RuntimeError("private-marker")
    with pytest.raises(RuntimeError) as caught:
        await cache_target_sync_health(db)
    assert "private-marker" not in str(caught.value)
    assert caught.value.__context__ is None
