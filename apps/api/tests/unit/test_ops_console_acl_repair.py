"""bootstrap `apply_ops_console_acl_repair`가 common DDL 생성기의 runtime 권한과 같은지(손 사본 drift 방지)."""

from __future__ import annotations

import re
from pathlib import Path

from kortravelcommon.ops.events import LedgerConfig, ledger_upgrade_sql
from kortravelcommon.ops.store import store_upgrade_sql

from app.core.ops_console import NAMESPACE_KEY, SCHEMA

_SCRIPT = Path(__file__).resolve().parents[4] / "infra/postgres/bootstrap-pinvi-runtime-role.sh"
_PURGE = {
    f"GRANT EXECUTE ON FUNCTION {SCHEMA}.purge_expired(integer), "
    f"{SCHEMA}.advance_ledger_watermark(), {SCHEMA}.ops_event_delete_purged(integer) TO app_role"
}


def _norm(statement: str) -> str:
    return (
        re.sub(
            r"\s+",
            " ",
            statement.replace(':"app_role"', "app_role").replace('"app_role"', "app_role"),
        )
        .strip()
        .rstrip(";")
    )


def test_repair_grants_match_common_runtime_grants() -> None:
    text = _SCRIPT.read_text()
    body = text.split("apply_ops_console_acl_repair() {", 1)[1].split("\n}\n", 1)[0]
    sql = body.split("BEGIN;", 1)[1].split("COMMIT;", 1)[0]
    repair = {_norm(s) for s in sql.split(";") if s.strip()}
    cfg = LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA, runtime_roles=("app_role",))
    generated = {
        _norm(s)
        for s in ledger_upgrade_sql(cfg) + store_upgrade_sql(cfg)
        if s.startswith("GRANT ") and s.rstrip().endswith('"app_role"')
    }
    assert repair == generated | _PURGE


def test_repair_skips_when_schema_absent() -> None:
    text = _SCRIPT.read_text()
    body = text.split("apply_ops_console_acl_repair() {", 1)[1].split("\n}\n", 1)[0]
    assert "to_regnamespace('ops_console') IS NOT NULL" in body
    assert body.index("return 0") < body.index("BEGIN;")
