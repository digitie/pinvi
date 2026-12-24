"""운영 콘솔의 동률 정렬, 서명 커서, 역할별 공개 범위를 외부 연결 없이 확인한다."""

from contextlib import nullcontext
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock
from uuid import uuid4

import pytest
from kortravelcommon.ops.action_handler import ActionAccess
from kortravelcommon.ops.cursor import CursorCodec
from kortravelcommon.ops.models import OpsFailureSignature, OpsTimelineItem

from app.db import session as db_session
from app.services import ops_console_pipeline as pipeline
from app.services import ops_console_read as reads

AT = datetime(2026, 12, 14, tzinfo=UTC)


@pytest.fixture
def connection(monkeypatch: pytest.MonkeyPatch) -> MagicMock:
    conn = MagicMock()
    conn.begin.return_value = nullcontext()
    conn.execution_options = AsyncMock(return_value=conn)
    conn.execute = AsyncMock()
    conn.execute.return_value = MagicMock()
    conn.execute.return_value.mappings.return_value.all.return_value = []
    engine = SimpleNamespace(connect=lambda: nullcontext(conn))
    monkeypatch.setattr(db_session, "engine", engine)
    for module in (reads, pipeline):
        monkeypatch.setattr(module, "_ledger", AsyncMock(return_value=("17", "sample-ledger")))
        monkeypatch.setattr(
            module, "cursor_codec", lambda: CursorCodec({"test": b"k" * 32}, "test")
        )
    return conn


@pytest.mark.parametrize(
    ("source", "timestamp", "ident"),
    [
        ("system", "at", "log_id"),
        ("request", "at", "request_log_id"),
        ("audit", "created_at", "id"),
        ("inbound", "at", "request_log_id"),
        ("outbound", "started_at", "call_id"),
    ],
)
async def test_keyset_preserves_column_type_and_order(
    connection: MagicMock, monkeypatch: pytest.MonkeyPatch, source: str, timestamp: str, ident: str
) -> None:
    monkeypatch.setattr(reads, "_decode", lambda *args, **kwargs: (AT, "10"))
    if source == "inbound":
        await reads.list_inbound(
            audit_actor=None,
            min_status=400,
            route=None,
            request_id="req",
            page_size=5,
            cursor="test",
        )
    elif source == "outbound":
        await reads.list_outbound_calls(
            target="test", failed_only=True, request_id="req", page_size=5, cursor="test"
        )
    else:
        page = await reads.list_logs(
            source=source,
            min_level="WARNING",
            q="sample",
            request_id="req",
            page_size=5,
            cursor="test",
        )
        assert (page.live_cursor, page.ledger_id) == ("17", "sample-ledger")
        connection.execution_options.assert_awaited_once_with(isolation_level="REPEATABLE READ")
    stmt = connection.execute.await_args.args[0]
    compiled = stmt.compile()
    sql = str(compiled)
    table = stmt.get_final_froms()[0].fullname
    assert f"({table}.{timestamp}, {table}.{ident}) < (" in sql
    assert f"ORDER BY {table}.{timestamp} DESC, {table}.{ident} DESC" in sql
    values = list(compiled.params.values())
    assert "req" in values and AT in values and 6 in values
    assert (10 if source == "audit" else "10") in values


async def test_audit_rejects_non_numeric_key(connection: MagicMock) -> None:
    with pytest.raises(reads.BadQuery, match="CURSOR_TAMPERED"):
        await reads._audit_logs(connection, 0, None, None, 10, (AT, "log-a"), audit_actor=None)
    connection.execute.assert_not_awaited()


@pytest.mark.parametrize("include_text", [False, True])
async def test_failure_pages_keep_filters_visibility_and_last_emitted_key(
    connection: MagicMock, include_text: bool
) -> None:
    def row(signature: str) -> SimpleNamespace:
        return SimpleNamespace(
            _mapping={
                "signature": signature,
                "state": "acked",
                "components": {},
                "job_keys": [],
                "first_seen_at": AT,
                "last_seen_at": AT,
                "count_24h": 1,
                "count_total": 1,
                "last_run_id": None,
                "sample_message": "private",
                "ack_at": AT,
                "ack_by": "operator",
                "ack_memo": "private memo",
                "mute_until": None,
                "d_status": None,
            }
        )

    scopes = {"ops:read", "ops:logs"} if include_text else {"ops:read"}
    caller = ActionAccess("viewer", frozenset(scopes), frozenset())
    result = connection.execute.return_value
    result.all.side_effect = [[row("sig-b"), row("sig-a")], [row("sig-a")]]

    async def load(
        cursor: str | None, state: str = "acked"
    ) -> pipeline.Result[list[OpsFailureSignature]]:
        return await pipeline.list_failures(
            include_canceled=False,
            state=state,
            page_size=1,
            cursor=cursor,
            include_text=include_text,
            caller=caller,
        )

    first = await load(None)
    assert (first.live_cursor, first.ledger_id) == ("17", "sample-ledger")
    assert first.next_cursor and [item.signature for item in first.data] == ["sig-b"]
    assert first.data[0].sample_message == ("private" if include_text else None)
    if include_text:
        assert first.data[0].ack and first.data[0].ack.by == "operator"
    else:
        assert first.data[0].ack is None
    with pytest.raises(reads.BadQuery, match="CURSOR_TAMPERED"):
        await load(first.next_cursor, "open")
    second = await load(first.next_cursor)
    assert second.next_cursor is None and [item.signature for item in second.data] == ["sig-a"]
    sql, params = connection.execute.await_args.args
    assert "s.state = 'acked'" in str(sql) and "CANCELED:manual:" in str(sql)
    assert "ORDER BY s.last_seen_at DESC, s.signature DESC" in str(sql)
    assert params == {"after_at": AT, "after_key": "sig-b", "limit": 2}
    assert connection.execute.await_count == 2


async def test_timeline_ties_and_remote_identity(monkeypatch: pytest.MonkeyPatch) -> None:
    request_id = str(uuid4())
    local = [
        OpsTimelineItem(app="pinvi", at=AT, kind="log", ref=ref, summary="local")
        for ref in ("z", "a")
    ]
    monkeypatch.setattr(reads, "_local_timeline", AsyncMock(return_value=(local, True)))
    remote = {"app": "map", "kind": "call", "at": AT, "ref": "call", "summary": "remote"}
    items = [
        {**remote, "app": "pinvi", "ref": "spoof"},
        {**remote, "kind": "request", "ref": "old"},
        remote,
        {**remote, "at": AT - timedelta(seconds=1), "ref": "first"},
    ]
    client = SimpleNamespace(
        ops_timeline=AsyncMock(return_value={"data": {"request_id": request_id, "items": items}})
    )
    timeline = await reads.build_timeline(request_id, local_only=False, map_client=client)
    assert [item.ref for item in timeline.items] == ["first", "call", request_id, "a", "z"]
    assert [source.name for source in timeline.sources] == ["pinvi", "map"]
