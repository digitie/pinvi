"""실행별 DB 상관 키와 시스템 통지의 트랜잭션 경계."""

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest
from dagster import job, op
from sqlalchemy.dialects import postgresql

from pinvi.etl import resources, sensors
from pinvi.etl.sql.retention import enqueue_retention_notices


def test_run_id_only_goes_to_its_own_engine(monkeypatch):
    create = Mock()
    monkeypatch.setattr(resources, "create_async_engine", create)
    db = resources.PinviDatabaseResource(dsn="offline")
    base = {"statement_timeout": "60000", "lock_timeout": "5000"}
    db.create_engine()
    original = create.call_args.kwargs["connect_args"]["server_settings"]
    assert original == base
    context = SimpleNamespace(run_id=None, dagster_run=None)
    for value, expected in [
        ("01234567-1234-4234-a234-0123456789ab", "dagster-run:01234567"),
        ("not-a-run", None),
        (None, None),
        ("abcdef01-1234-4234-a234-0123456789ab", "dagster-run:abcdef01"),
    ]:
        context.run_id = value
        db.setup_for_execution(context)
        db.create_engine()
        settings = create.call_args.kwargs["connect_args"]["server_settings"]
        assert settings == (dict(base, application_name=expected) if expected else base)
    assert original == base


@pytest.mark.asyncio
async def test_failure_and_retention_keep_dedupe_and_recipient(monkeypatch):
    engine = Mock(dispose=AsyncMock())
    conn = AsyncMock()
    conn.execute.side_effect = [Mock(scalar_one_or_none=Mock(return_value=v)) for v in ("id", None)]
    transaction = AsyncMock()
    transaction.__aenter__.return_value = conn
    engine.begin.return_value = transaction
    monkeypatch.setattr(sensors, "create_async_engine", Mock(return_value=engine))
    failure = {"run_id": "r", "text": "실패"}
    notice = {"retention_run_id": "r", "text": "무효"}
    await sensors._insert_outbox("offline", failure)
    engine.dispose.assert_awaited_once()
    await enqueue_retention_notices(conn, (notice,))
    assert conn.execute.await_count == 2
    for call, category, payload in zip(
        conn.execute.await_args_list,
        ("etl_run_failure", "retention_approval_revoked"),
        (failure, notice),
        strict=True,
    ):
        statement, data = call.args
        sql = str(statement.compile(dialect=postgresql.dialect())).replace('"', "")
        assert "INSERT INTO ops_console.ops_outbox" in sql
        assert "ON CONFLICT (channel, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING" in sql
        assert data["channel"] == "telegram" and data["recipient"] == "admin"
        assert data["category"] == category and data["dedupe"] == f"{category}:r"
        assert json.loads(data["payload"]) == payload
    conn.commit.assert_not_called()
    conn.rollback.assert_not_called()


@pytest.mark.asyncio
async def test_outbox_error_rolls_back_without_second_send(monkeypatch):
    engine = Mock(dispose=AsyncMock())
    transaction = AsyncMock()
    conn = transaction.__aenter__.return_value
    conn.execute.side_effect = RuntimeError("offline")
    engine.begin.return_value = transaction
    monkeypatch.setattr(sensors, "create_async_engine", Mock(return_value=engine))
    with pytest.raises(RuntimeError, match="offline"):
        await sensors._insert_outbox("offline", {"run_id": "r"})
    assert transaction.__aexit__.await_args.args[0] is RuntimeError
    conn.execute.assert_awaited_once()
    engine.dispose.assert_awaited_once()


def test_real_dagster_resource_is_scoped_to_the_run(monkeypatch):
    create = Mock()
    monkeypatch.setattr(resources, "create_async_engine", create)
    db = resources.PinviDatabaseResource(dsn="offline")

    @op(required_resource_keys={"db"})
    def observe(context):
        context.resources.db.create_engine()

    @job(resource_defs={"db": db})
    def sample():
        observe()

    result = sample.execute_in_process()
    settings = create.call_args.kwargs["connect_args"]["server_settings"]
    assert settings["application_name"] == "dagster-run:" + result.run_id[:8]
    db.create_engine()
    assert "application_name" not in create.call_args.kwargs["connect_args"]["server_settings"]
