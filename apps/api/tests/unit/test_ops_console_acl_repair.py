"""bootstrap `apply_ops_console_acl_repair`가 migration이 준 runtime 권한과 같은지(손 사본 drift 방지).

- 0112: common DDL 생성기(`ledger_upgrade_sql`·`store_upgrade_sql`)의 runtime 권한 + PinVi 보존 함수.
- 0113: migration `runtime_grant_sql`(파이프라인 표·`purge_pipeline_expired`) — 표가 있을 때만 준다.
- 0116: common `outbox_upgrade_sql` runtime 권한 + migration `runtime_grant_sql`(`purge_outbox_expired`) — 표가 있을 때만.
- 0117: common `store_patch_sql`(운영자 확정 열) + migration `runtime_grant_sql` — 열이 있을 때만(psql 조건).
"""

from __future__ import annotations

import hashlib
import importlib.util
import re
from pathlib import Path
from types import ModuleType

from kortravelcommon.ops.events import LedgerConfig, ledger_upgrade_sql
from kortravelcommon.ops.outbox import outbox_upgrade_sql
from kortravelcommon.ops.store import store_patch_sql, store_upgrade_sql

from app.core.ops_console import NAMESPACE_KEY, SCHEMA

_SCRIPT = Path(__file__).resolve().parents[4] / "infra/postgres/bootstrap-pinvi-runtime-role.sh"
_MIGRATION_0113 = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "20261212_0113_ops_console_pipeline.py"
)
_MIGRATION_0116 = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "20261217_0116_common_ops_outbox.py"
)
_MIGRATION_0117 = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "20261218_0117_ops_action_operator_resolution.py"
)
# 0113이 동결한 common dev10 `store_patch_sql` 문장 — 적용된 migration은 고치지 않는다(새 patch는 0117).
_FROZEN_0113_SHA256 = "8d1a12d23f6bd3264d6011fb54e958f9868783029c30ce9f4edcf6d8c3caf651"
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


def _body() -> str:
    text = _SCRIPT.read_text()
    return text.split("apply_ops_console_acl_repair() {", 1)[1].split("\n}\n", 1)[0]


def _blocks() -> list[set[str]]:
    blocks = []
    for chunk in _body().split("BEGIN;")[1:]:
        sql = chunk.split("COMMIT;", 1)[0]
        blocks.append({_norm(statement) for statement in re.findall(r"(?m)^GRANT [^;]+;", sql)})
    return blocks


def _load(name: str, path: Path) -> ModuleType:
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _migration_0113() -> ModuleType:
    return _load("m0113", _MIGRATION_0113)


def test_repair_grants_match_common_runtime_grants() -> None:
    ledger_block = _blocks()[0]
    cfg = LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA, runtime_roles=("app_role",))
    generated = {
        _norm(s)
        for s in ledger_upgrade_sql(cfg) + store_upgrade_sql(cfg)
        if s.startswith("GRANT ") and s.rstrip().endswith('"app_role"')
    }
    full_action_update = next(
        statement
        for statement in generated
        if statement.startswith("GRANT UPDATE (state,") and "ops_action" in statement
    )
    generated.remove(full_action_update)
    # 확정 열 넷은 그 열을 더한 patch migration(0113·0117)의 권한으로 따로 준다(열이 있을 때만).
    generated.add(
        full_action_update.replace(
            ", resolved_by, resolved_request_id, resolution_actor, resolution_reason", ""
        )
    )
    generated.add(_norm(_migration_0113()._store_patch_grant_sql("app_role")))
    generated |= {_norm(s) for s in _load("m0117", _MIGRATION_0117).runtime_grant_sql("app_role")}
    assert ledger_block == generated | _PURGE


def test_migration_0113_store_patch_stays_frozen() -> None:
    """0113은 dev10 생성기 출력을 동결했다 — 적용된 migration은 바꾸지 않는다(새 patch는 0117)."""
    frozen = "\n;\n".join(_migration_0113()._STORE_PATCH_SQL)
    assert hashlib.sha256(frozen.encode()).hexdigest() == _FROZEN_0113_SHA256
    body = _body()
    assert body.index(r"\if :ops_action_resolution_columns") < body.index(
        "GRANT UPDATE (resolved_by, resolved_request_id)"
    )


def test_migration_0117_runs_current_store_patch() -> None:
    cfg = LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA)
    assert _load("m0117", _MIGRATION_0117).patch_sql() == store_patch_sql(cfg)
    body = _body()
    assert body.index(r"\if :ops_action_operator_columns") < body.index(
        "GRANT UPDATE (resolution_actor, resolution_reason)"
    )


def test_repair_grants_match_migration_0113_runtime_grants() -> None:
    blocks = _blocks()
    assert len(blocks) == 3
    expected = {_norm(s) for s in _migration_0113().runtime_grant_sql("app_role")}
    assert blocks[1] == expected


def test_repair_grants_match_migration_0116_outbox_grants() -> None:
    cfg = LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA, runtime_roles=("app_role",))
    expected = {
        _norm(s)
        for s in outbox_upgrade_sql(cfg)
        if s.startswith("GRANT ") and s.rstrip().endswith('"app_role"')
    }
    expected |= {_norm(s) for s in _load("m0116", _MIGRATION_0116).runtime_grant_sql("app_role")}
    assert _blocks()[2] == expected
    body = _body()
    outbox_check = body.index("to_regclass('ops_console.ops_outbox') IS NOT NULL")
    third_begin = body.index("BEGIN;", outbox_check)
    assert outbox_check < body.index("return 0", outbox_check) < third_begin


def test_repair_skips_when_schema_or_pipeline_tables_absent() -> None:
    body = _body()
    assert "to_regnamespace('ops_console') IS NOT NULL" in body
    assert body.index("return 0") < body.index("BEGIN;")
    pipeline_check = body.index("to_regclass('ops_console.ops_run_summary') IS NOT NULL")
    second_begin = body.index("BEGIN;", body.index("COMMIT;"))
    assert pipeline_check < body.index("return 0", pipeline_check) < second_begin


def test_repair_runs_for_0112_and_0113_heads() -> None:
    text = _SCRIPT.read_text()
    for revision in ("20261212_0112", "20261212_0113", "20261217_0116", "20261218_0117"):
        block = text.split(f'if [ "${{applied_revision}}" = "{revision}" ]; then', 1)[1]
        block = block.split("  fi\n", 1)[0]
        assert "apply_ops_console_acl_repair" in block, revision
