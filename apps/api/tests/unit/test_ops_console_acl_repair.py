"""bootstrap `apply_ops_console_acl_repair`가 migration이 준 runtime 권한과 같은지(손 사본 drift 방지).

- 0112: 동결한 common DDL(`_FROZEN_DDL`, py 1.6.0 생성기 출력)의 runtime 권한 + PinVi 보존 함수.
- 0113: migration `runtime_grant_sql`(파이프라인 표·`purge_pipeline_expired`) — 표가 있을 때만 준다.
- 0116: common py 1.7.0 `store_patch_sql`의 운영자 확정 열 UPDATE — 열이 있을 때만 준다.
- 0120: migration `runtime_grant_sql`(수집 화면 표·`purge_collection_loads`) — 표가 있을 때만 준다.
- 0117: common `outbox_upgrade_sql` runtime 권한 + migration `runtime_grant_sql`(`purge_outbox_expired`) — 표가 있을 때만.
"""

from __future__ import annotations

import hashlib
import importlib.util
import re
from pathlib import Path
from types import ModuleType

from kortravelcommon.ops.events import LedgerConfig
from kortravelcommon.ops.outbox import outbox_upgrade_sql
from kortravelcommon.ops.store import store_patch_downgrade_sql, store_patch_sql

from app.core.ops_console import NAMESPACE_KEY, SCHEMA

_SCRIPT = Path(__file__).resolve().parents[4] / "infra/postgres/bootstrap-pinvi-runtime-role.sh"
_MIGRATION_0113 = (
    Path(__file__).resolve().parents[2]
    / "alembic"
    / "versions"
    / "20261212_0113_ops_console_pipeline.py"
)
_MIGRATION_0116 = _MIGRATION_0113.with_name("20261218_0116_ops_operator_resolve.py")
_MIGRATION_0117 = _MIGRATION_0113.with_name("20261218_0117_common_ops_outbox.py")
_MIGRATION_0120 = _MIGRATION_0113.with_name("20261223_0120_ops_collections.py")
# 0113이 동결한 common dev10 `store_patch_sql` 문장 — 적용된 migration은 고치지 않는다(새 patch는 0116).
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


def _migration_0112() -> ModuleType:
    return _load("m0112", _MIGRATION_0113.with_name("20261212_0112_ops_console_ledger.py"))


def _migration_0116() -> ModuleType:
    return _load("m0116", _MIGRATION_0116)


def test_repair_grants_match_common_runtime_grants() -> None:
    ledger_block = _blocks()[0]
    generated = {
        _norm(s)
        for s in _migration_0112().frozen_ddl(("app_role",))
        if s.startswith("GRANT ") and s.rstrip().endswith('"app_role"')
    }
    full_action_update = next(
        statement
        for statement in generated
        if statement.startswith("GRANT UPDATE (state,") and "ops_action" in statement
    )
    generated.remove(full_action_update)
    # 확정 열 넷은 그 열을 더한 patch migration(0113·0116)의 권한으로 따로 준다(열이 있을 때만).
    generated.add(full_action_update.replace(", resolved_by, resolved_request_id", ""))
    generated.add(_norm(_migration_0113()._store_patch_grant_sql("app_role")))
    generated.add(_norm(_migration_0116().runtime_grant_sql("app_role")))
    assert ledger_block == generated | _PURGE


def test_migration_0116_frozen_store_patch_matches_common() -> None:
    # 0116은 설치된 common(py-v1.7.0)의 `store_patch_sql`을 그대로 얼린다. runtime 권한은 따로 준다.
    cfg = LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA)
    assert list(_migration_0116().UPGRADE_SQL) == store_patch_sql(cfg)
    body = _body()
    assert body.index(r"\if :ops_action_resolution_columns") < body.index(
        "GRANT UPDATE (resolved_by, resolved_request_id)"
    )
    assert body.index(r"\if :ops_action_operator_columns") < body.index(
        "GRANT UPDATE (resolution_actor, resolution_reason)"
    )


def test_migration_0113_store_patch_stays_frozen() -> None:
    """0113은 dev10 생성기 출력을 동결했다 — 적용된 migration은 바꾸지 않는다(새 patch는 0116)."""
    frozen = "\n;\n".join(_migration_0113()._STORE_PATCH_SQL)
    assert hashlib.sha256(frozen.encode()).hexdigest() == _FROZEN_0113_SHA256


def test_migration_0116_runtime_grant_is_common_operator_columns() -> None:
    cfg = LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA, runtime_roles=("app_role",))
    full = next(
        statement
        for statement in store_patch_sql(cfg)
        if statement.startswith("GRANT UPDATE (state,") and "ops_action" in statement
    )
    assert "resolution_actor, resolution_reason" in full
    assert _norm(_migration_0116().runtime_grant_sql("app_role")) == (
        f"GRANT UPDATE (resolution_actor, resolution_reason) ON TABLE {SCHEMA}.ops_action TO app_role"
    )


def test_migration_0116_frozen_downgrade_matches_common() -> None:
    """0116 downgrade는 설치된 common의 `store_patch_downgrade_sql` 출력을 그대로 얼린다.

    실행 시 생성기를 부르지 않는다(적용된 migration 동결). 어긋나면 common이 역연산을 바꾼 것이므로
    동결 SQL을 고치지 말고 원인을 본다. 첫 두 문장이 운영자 확정 행이 있으면 55000으로 거절한다.
    """
    cfg = LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA)
    downgrade = _migration_0116().DOWNGRADE_SQL
    assert list(downgrade) == store_patch_downgrade_sql(cfg)
    assert downgrade[0] == f"LOCK TABLE {SCHEMA}.ops_action IN ACCESS EXCLUSIVE MODE"
    assert "resolved_by = 'operator'" in downgrade[1]
    assert "object_not_in_prerequisite_state" in downgrade[1]
    assert not any("NOT VALID" in statement for statement in downgrade)
    for statement in downgrade:
        # `op.execute(str)`는 `text()`라 `:name`을 bind로 읽는다.
        assert not re.search(r"(?<![:\w]):[A-Za-z_]", statement), statement[:120]


def test_migration_0116_downgrade_restores_0113_guard() -> None:
    guard_0113 = next(s for s in _migration_0113()._STORE_PATCH_SQL if "ops_action_guard()" in s)
    guards = [s for s in _migration_0116().DOWNGRADE_SQL if "ops_action_guard()" in s]
    assert guards == [guard_0113]


def test_repair_grants_match_migration_0113_runtime_grants() -> None:
    blocks = _blocks()
    assert len(blocks) == 4
    expected = {_norm(s) for s in _migration_0113().runtime_grant_sql("app_role")}
    assert blocks[1] == expected


def test_repair_grants_match_migration_0117_outbox_grants() -> None:
    cfg = LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA, runtime_roles=("app_role",))
    expected = {
        _norm(s)
        for s in outbox_upgrade_sql(cfg)
        if s.startswith("GRANT ") and s.rstrip().endswith('"app_role"')
    }
    expected |= {_norm(s) for s in _load("m0117", _MIGRATION_0117).runtime_grant_sql("app_role")}
    assert _blocks()[2] == expected
    body = _body()
    outbox_check = body.index("to_regclass('ops_console.ops_outbox') IS NOT NULL")
    third_begin = body.index("BEGIN;", outbox_check)
    assert outbox_check < body.index("return 0", outbox_check) < third_begin


def test_repair_grants_match_migration_0120_collection_grants() -> None:
    granted = {_norm(s) for s in _load("m0120", _MIGRATION_0120).runtime_grant_sql("app_role")}
    assert _blocks()[3] == granted
    # 저장한 주기는 읽기만, 기록은 지우지 못한다.
    assert not any("DELETE" in statement for statement in granted)
    assert f"GRANT SELECT ON TABLE {SCHEMA}.dagster_schedule_settings TO app_role" in granted
    body = _body()
    check = body.index("to_regclass('ops_console.collection_run_load') IS NOT NULL")
    assert check < body.index("return 0", check) < body.index("BEGIN;", check)


def test_repair_skips_when_schema_or_pipeline_tables_absent() -> None:
    body = _body()
    assert "to_regnamespace('ops_console') IS NOT NULL" in body
    assert body.index("return 0") < body.index("BEGIN;")
    pipeline_check = body.index("to_regclass('ops_console.ops_run_summary') IS NOT NULL")
    second_begin = body.index("BEGIN;", body.index("COMMIT;"))
    assert pipeline_check < body.index("return 0", pipeline_check) < second_begin


def test_repair_runs_for_ops_console_heads() -> None:
    text = _SCRIPT.read_text()
    for revision in (
        "20261212_0112",
        "20261212_0113",
        "20261218_0116",
        "20261218_0117",
        "20261223_0118",
        "20261223_0119",
        "20261223_0120",
        "20261227_0121",
        "20261227_0122",
        "20261228_0123",
        "20261228_0124",
        "20261229_0125",
        "20261230_0126",
    ):
        block = text.split(f'if [ "${{applied_revision}}" = "{revision}" ]; then', 1)[1]
        block = block.split("  fi\n", 1)[0]
        assert "apply_runtime_acl_repair" in block, revision
        assert "apply_ops_console_acl_repair" in block, revision
