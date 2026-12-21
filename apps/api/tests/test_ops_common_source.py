"""로그 원천의 API 어휘와 실제 읽기 지원 범위를 구별한다."""

import asyncio

import pytest
from fastapi import FastAPI

from app.api.v1.admin import ops
from app.services import ops_console_read as reads


def test_source_default_and_order() -> None:
    app = FastAPI()
    app.include_router(ops.router)
    path = next(
        path for path in app.openapi()["paths"] if path.endswith("/logs") and "/map/" not in path
    )
    params = app.openapi()["paths"][path]["get"]["parameters"]
    source = next(p["schema"] for p in params if p["name"] == "source")
    assert source["default"] == "system"
    assert source["enum"] == ["system", "run", "audit", "request"]


def test_run_log_still_refused_before_database_access() -> None:
    with pytest.raises(reads.BadQuery, match="UNSUPPORTED_SOURCE"):
        asyncio.run(
            reads.list_logs(
                source="run",
                min_level=None,
                q=None,
                request_id=None,
                page_size=50,
                cursor=None,
            )
        )
