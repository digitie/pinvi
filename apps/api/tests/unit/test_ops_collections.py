"""수집 화면의 설명, 표 정의, 공유 Dagster 조회(DB 없이)."""

from __future__ import annotations

import importlib.util
import re
from pathlib import Path
from typing import Any

import httpx
import pytest
from kortravelcommon.collection_spec import check_collections, locked_reason
from kortravelcommon.ops.dagster_bridge import DagsterUnavailable
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateIndex, CreateTable

from app.services import ops_collections, ops_dagster
from app.services.ops_collections_catalog import CATALOG
from app.services.ops_registry import PINVI_ETL_SCHEDULES

_MIGRATION = (
    Path(__file__).resolve().parents[2] / "alembic/versions/20261223_0120_ops_collections.py"
)


def test_catalog_describes_every_registered_schedule_and_locks_them_all() -> None:
    assert check_collections(CATALOG) == []
    assert {spec.schedule for spec in CATALOG.specs} == {item.name for item in PINVI_ETL_SCHEDULES}
    for spec in CATALOG.specs:
        assert locked_reason(spec), spec.schedule
        assert not spec.edit.editable


def test_migration_tables_match_the_installed_common() -> None:
    spec = importlib.util.spec_from_file_location("m0120", _MIGRATION)
    assert spec is not None and spec.loader is not None
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    dialect = postgresql.dialect()  # type: ignore[no-untyped-call]
    common = []
    for table in (ops_collections.SETTINGS_TABLE, *ops_collections.LOAD_TABLES):
        common.append(str(CreateTable(table).compile(dialect=dialect)))
        for index in sorted(table.indexes, key=lambda item: str(item.name)):
            common.append(str(CreateIndex(index).compile(dialect=dialect)))

    def norm(statement: str) -> str:
        return re.sub(r"\s+", " ", statement.replace("IF NOT EXISTS ", "")).strip()

    assert [norm(s) for s in migration.TABLE_SQL] == [norm(s) for s in common]
    assert (migration.KEEP_DAYS, migration.KEEP_RUNS_PER_JOB) == (90, 2000)


def _executor(handler: Any) -> ops_dagster.PinviDagsterGraphQL:
    client = httpx.AsyncClient(
        transport=httpx.MockTransport(handler), timeout=httpx.Timeout(5.0, connect=2.0)
    )
    return ops_dagster.PinviDagsterGraphQL(client, "http://dagster.invalid")


async def test_read_shared_returns_the_whole_body_and_waits_longer() -> None:
    seen: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(request)
        return httpx.Response(200, json={"data": {"a": None}, "errors": [{"message": "x"}]})

    body = await _executor(handler).read_shared("query OpsX { a }", {"v": 1})
    # 일부만 실패한 응답을 거르지 않고 그대로 넘긴다. 판단은 common이 한다.
    assert body == {"data": {"a": None}, "errors": [{"message": "x"}]}
    assert seen[0].extensions["timeout"]["read"] == ops_dagster.SHARED_READ_TIMEOUT_SECONDS


@pytest.mark.parametrize(
    "document",
    ["mutation M { a }", " mutation M { a }", "query Q { a } mutation M { b }", "{ a }", ""],
)
async def test_read_shared_sends_only_read_queries(document: str) -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        raise AssertionError("보내면 안 된다")

    with pytest.raises(ValueError, match="읽기"):
        await _executor(handler).read_shared(document, {})


async def test_read_shared_reports_failures_as_unavailable() -> None:
    for response in (httpx.Response(500), httpx.Response(200, text="x")):
        with pytest.raises(DagsterUnavailable):
            await _executor(lambda _request, r=response: r).read_shared("query Q { a }", {})


async def test_registered_operations_still_return_only_data() -> None:
    ok = httpx.Response(200, json={"data": {"runOrError": {}}})
    assert await _executor(lambda _r: ok).execute("KtOpsRunDetail", {"runId": "x"}) == {
        "runOrError": {}
    }
    bad = httpx.Response(200, json={"data": {}, "errors": [{"message": "x"}]})
    with pytest.raises(DagsterUnavailable, match="GRAPHQL_ERROR"):
        await _executor(lambda _r: bad).execute("KtOpsRunDetail", {"runId": "x"})
