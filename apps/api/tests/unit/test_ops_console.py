"""`app.core.ops_console` — structlog JSON 줄 풀기·migration 상수 대조 (T-OPS-CONSOLE)."""

from __future__ import annotations

import importlib.util
import json
import logging
from pathlib import Path
from types import ModuleType

from app.core import ops_console
from app.core.ops_console import StructlogOpsLogHandler

MIGRATION = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "20261212_0112_ops_console_ledger.py"
)


def _record(msg: object, *, level: int = logging.WARNING, exc_info=None) -> logging.LogRecord:
    return logging.LogRecord("app.fixture", level, __file__, 1, msg, None, exc_info)


def _load_migration() -> ModuleType:
    spec = importlib.util.spec_from_file_location("pinvi_migration_0112", MIGRATION)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_structlog_json_line_is_split_into_event_and_redacted_detail() -> None:
    line = json.dumps(
        {
            "event": "Provider.fetch_failed",
            "level": "warning",
            "timestamp": "2026-12-12T00:00:00+09:00",
            "logger": "app.fixture",
            "request_id": "should-not-be-detail",
            "path": "/x",
            "method": "GET",
            "provider": "kma",
            "api_key": "fixture-secret-value",
            "url": "https://api.test/v1?serviceKey=fixture-secret-query",
            "attempt": 2,
        }
    )
    built = StructlogOpsLogHandler().build_record(_record(line))
    assert built["event"] == "provider.fetch_failed"
    assert built["message"] == "Provider.fetch_failed"
    assert built["level"] == "WARNING"
    assert built["logger"] == "app.fixture"
    detail = built["detail"]
    assert set(detail) == {"provider", "api_key", "url", "attempt"}
    assert detail["provider"] == "kma"
    assert detail["attempt"] == 2
    assert detail["api_key"] == "[REDACTED]"
    assert "fixture-secret-query" not in detail["url"]
    assert "fixture-secret" not in json.dumps(built, ensure_ascii=False)


def test_free_text_event_stays_message_without_event_code() -> None:
    line = json.dumps({"event": "외부 호출 실패: token=abc123secret", "detail_key": "v"})
    built = StructlogOpsLogHandler().build_record(_record(line))
    assert built["event"] is None
    assert built["message"].startswith("외부 호출 실패")
    assert "abc123secret" not in built["message"]
    assert built["detail"] == {"detail_key": "v"}


def test_structlog_exception_type_is_appended_without_traceback_text() -> None:
    line = json.dumps(
        {
            "event": "email.drain_failed",
            "exception": [
                {"exc_type": "ConnectionError", "exc_value": "password=leak", "frames": []}
            ],
        }
    )
    built = StructlogOpsLogHandler().build_record(_record(line, level=logging.ERROR))
    assert built["event"] == "email.drain_failed"
    assert built["message"] == "email.drain_failed | ConnectionError"
    assert built["level"] == "ERROR"
    assert built["detail"] == {}
    assert "leak" not in json.dumps(built)


def test_non_json_message_falls_back_to_common_record() -> None:
    built = StructlogOpsLogHandler().build_record(_record("plain text password=hunter2"))
    assert built["event"] is None
    assert built["message"].startswith("plain text")
    assert "hunter2" not in built["message"]
    assert built["detail"] == {}

    broken = StructlogOpsLogHandler().build_record(_record("{not json"))
    assert broken["message"] == "{not json"
    assert broken["detail"] == {}

    as_list = StructlogOpsLogHandler().build_record(_record("[1, 2]"))
    assert as_list["message"] == "[1, 2]"


def test_extra_event_wins_over_structlog_event() -> None:
    record = _record(json.dumps({"event": "free.text_event"}))
    record.event = "explicit.code"
    built = StructlogOpsLogHandler().build_record(record)
    assert built["event"] == "explicit.code"


def test_app_constants_match_migration_0112() -> None:
    migration = _load_migration()
    assert migration.SCHEMA == ops_console.SCHEMA
    assert migration.NAMESPACE_KEY == ops_console.NAMESPACE_KEY
    assert ops_console.LEDGER.schema == migration.SCHEMA
    assert ops_console.LEDGER.namespace_key == migration.NAMESPACE_KEY
