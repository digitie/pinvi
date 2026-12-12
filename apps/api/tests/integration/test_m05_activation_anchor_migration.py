"""0101 M05 통합 migration의 실제 PostgreSQL 계약을 검증한다."""

from __future__ import annotations

import asyncio
import hashlib
import importlib.util
import json
import os
import subprocess
import sys
import time
import uuid
from collections.abc import Mapping
from pathlib import Path

import pytest
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy.pool import NullPool

API_DIR = Path(__file__).resolve().parents[2]
_ROLE_PASSWORD = "m05-role-owner-test-only"


def _alembic_environment(
    database_url: str,
    environment: Mapping[str, str | None] | None = None,
) -> dict[str, str]:
    env = dict(os.environ)
    env["PINVI_DATABASE_URL"] = database_url
    for key, value in (environment or {}).items():
        if value is None:
            env.pop(key, None)
        else:
            env[key] = value
    return env


def _alembic(
    database_url: str,
    *args: str,
    check: bool = True,
    environment: Mapping[str, str | None] | None = None,
) -> subprocess.CompletedProcess[str]:
    env = _alembic_environment(database_url, environment)
    return subprocess.run(  # noqa: S603
        [sys.executable, "-m", "alembic", *args],
        cwd=API_DIR,
        env=env,
        check=check,
        capture_output=True,
        text=True,
    )


async def _execute_autocommit(database_url: str, sql: str) -> None:
    engine = create_async_engine(database_url, isolation_level="AUTOCOMMIT", poolclass=NullPool)
    try:
        async with engine.connect() as connection:
            await connection.execute(text(sql))
    finally:
        await engine.dispose()


async def _new_database(_database_url: str, prefix: str) -> tuple[str, str]:
    database_name = f"{prefix}_{uuid.uuid4().hex[:12]}"
    parsed = make_url(_database_url)
    target_url = parsed.set(database=database_name).render_as_string(hide_password=False)
    maintenance_url = parsed.set(database="postgres").render_as_string(hide_password=False)
    await _execute_autocommit(maintenance_url, f'CREATE DATABASE "{database_name}"')
    return target_url, maintenance_url


async def _drop_database(maintenance_url: str, database_url: str) -> None:
    database_name = make_url(database_url).database
    assert database_name is not None
    await _execute_autocommit(
        maintenance_url,
        f'DROP DATABASE IF EXISTS "{database_name}" WITH (FORCE)',
    )


def _role_database_url(database_url: str, *, role: str, password: str, database: str) -> str:
    return (
        make_url(database_url)
        .set(
            username=role,
            password=password,
            database=database,
        )
        .render_as_string(hide_password=False)
    )


def _rebaseline_module():  # type: ignore[no-untyped-def]
    path = API_DIR.parents[1] / "scripts" / "alembic_rebaseline.py"
    spec = importlib.util.spec_from_file_location("pinvi_alembic_rebaseline_test", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def _activation_migration_module():  # type: ignore[no-untyped-def]
    path = API_DIR / "alembic" / "versions" / "20260824_0101_m05_activation_contract.py"
    spec = importlib.util.spec_from_file_location("pinvi_m05_activation_migration_test", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def _root_owned_fstat(module):  # type: ignore[no-untyped-def]
    actual_fstat = module.os.fstat

    def root_owned(descriptor: int) -> os.stat_result:
        metadata = actual_fstat(descriptor)
        values = list(metadata)
        values[0] = (metadata.st_mode & ~0o777) | 0o600
        values[4] = 0
        return os.stat_result(values)

    return root_owned


class _MigrationOperations:
    """Alembic op proxy의 좁은 subset으로 migration helper를 실제 connection에 결박한다."""

    def __init__(self, bind) -> None:  # type: ignore[no-untyped-def]
        self._bind = bind

    def execute(self, statement: object) -> None:
        self._bind.execute(statement)

    def get_bind(self):  # type: ignore[no-untyped-def]
        return self._bind


def _rebaseline_evidence(module, preflight, tmp_path: Path):  # type: ignore[no-untyped-def]
    backup_manifest = module.BackupManifest(
        path=tmp_path / "snapshot.dump.m05-manifest",
        sha256="1" * 64,
        created_at="2026-08-24T00:00:00Z",
        dump_sha256="0" * 64,
        restore_list_sha256="2" * 64,
        source_database=preflight.database_name,
        source_database_oid=preflight.database_oid,
        source_system_identifier=preflight.system_identifier,
        source_hostaddr=preflight.server_addr,
        source_port=preflight.server_port,
    )
    artifact = module.BackupArtifact(sha256="0" * 64, manifest=backup_manifest)
    target = module.TargetManifest(
        path=tmp_path / "target.json",
        sha256="3" * 64,
        captured_at="2026-08-24T00:00:01Z",
        backup_manifest_sha256=backup_manifest.sha256,
        preflight=preflight.as_dict(),
    )
    return artifact, target


@pytest.mark.asyncio
async def test_0101_installs_m05_final_contract_with_minimal_public_surface(
    _database_url: str,
) -> None:
    """새 DB는 0100→0101만 거쳐 anchor, receipt, audit guard를 함께 얻는다."""

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_0101")
    try:
        upgraded = _alembic(target_url, "upgrade", "head")
        assert upgraded.returncode == 0, upgraded.stderr

        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.begin() as connection:
                assert (
                    await connection.scalar(text("SELECT version_num FROM app.alembic_version"))
                    == "20261212_0112"  # 현재 head — 0112(공용 운영 콘솔 ops_console 스키마)가 0111 뒤에 추가
                )
                assert (
                    await connection.scalar(
                        text("SELECT obj_description('app'::regnamespace, 'pg_namespace')")
                    )
                    == "pinvi-0100-fresh/v1"
                )
                assert (
                    await connection.execute(
                        text("SELECT marker, baseline_sha256 FROM pinvi_internal.baseline_origin")
                    )
                ).one() == (
                    "pinvi-0100-fresh/v1",
                    "cfb77c4402b49b4d03a15a1e2471cef13c6665b7b95efe4fedda6af7ae2b4b57",
                )
                boundary_definition = await connection.scalar(
                    text(
                        "SELECT pg_get_constraintdef(constraint_row.oid) "
                        "FROM pg_constraint constraint_row "
                        "JOIN pg_class relation ON relation.oid = constraint_row.conrelid "
                        "JOIN pg_namespace namespace ON namespace.oid = relation.relnamespace "
                        "WHERE namespace.nspname = 'app' "
                        "AND relation.relname = 'ktm_cache_target_boundary_audits' "
                        "AND pg_get_constraintdef(constraint_row.oid) "
                        "LIKE '%pinvi-cache-target-final-boundary/v1%'"
                    )
                )
                assert "schema_revision = '20260824_0101'::text" in boundary_definition

                coord_source_columns = await connection.execute(
                    text(
                        "SELECT table_name, is_nullable, data_type "
                        "FROM information_schema.columns "
                        "WHERE table_schema = 'app' "
                        "AND table_name IN ("
                        "'location_access_log', 'location_access_log_archive', "
                        "'location_audit_outbox') "
                        "AND column_name = 'coord_source'"
                    )
                )
                assert {(row[0], row[1], row[2]) for row in coord_source_columns} == {
                    ("location_access_log", "YES", "text"),
                    ("location_access_log_archive", "YES", "text"),
                    ("location_audit_outbox", "YES", "text"),
                }
                coord_source_constraints = dict(
                    (
                        await connection.execute(
                            text(
                                "SELECT relation.relname, pg_get_constraintdef(constraint_row.oid, true) "
                                "FROM pg_constraint constraint_row "
                                "JOIN pg_class relation ON relation.oid = constraint_row.conrelid "
                                "JOIN pg_namespace namespace ON namespace.oid = relation.relnamespace "
                                "WHERE namespace.nspname = 'app' "
                                "AND relation.relname IN ("
                                "'location_access_log', 'location_access_log_archive', "
                                "'location_audit_outbox') "
                                "AND constraint_row.contype = 'c' "
                                "AND pg_get_constraintdef(constraint_row.oid, true) "
                                "LIKE '%coord_source%'"
                            )
                        )
                    ).all()
                )
                assert set(coord_source_constraints) == {
                    "location_access_log",
                    "location_access_log_archive",
                    "location_audit_outbox",
                }
                for definition in coord_source_constraints.values():
                    assert "coord_source" in definition
                    assert "device" in definition
                    assert "map_pick" in definition
                purpose_definition = await connection.scalar(
                    text(
                        "SELECT pg_get_constraintdef(constraint_row.oid, true) "
                        "FROM pg_constraint constraint_row "
                        "JOIN pg_class relation ON relation.oid = constraint_row.conrelid "
                        "JOIN pg_namespace namespace ON namespace.oid = relation.relnamespace "
                        "WHERE namespace.nspname = 'app' "
                        "AND relation.relname = 'location_access_log' "
                        "AND constraint_row.conname = "
                        "'ck_location_access_log_ck_location_access_log_purpose'"
                    )
                )
                assert purpose_definition is not None
                assert "reverse_geocode" in purpose_definition

                trigger_rows = await connection.execute(
                    text(
                        "SELECT namespace.nspname, relation.relname, trigger_row.tgname, "
                        "trigger_row.tgenabled::text "
                        "FROM pg_trigger trigger_row "
                        "JOIN pg_class relation ON relation.oid = trigger_row.tgrelid "
                        "JOIN pg_namespace namespace ON namespace.oid = relation.relnamespace "
                        "WHERE (namespace.nspname, relation.relname) IN ("
                        "('app', 'admin_audit_log'), "
                        "('app', 'location_access_log_archive'), "
                        "('ops', 'm05_activation_database_anchor'), "
                        "('ops', 'm05_hotswap_release_receipts')) "
                        "AND trigger_row.tgname LIKE 'trg_%append_only%' "
                        "AND NOT trigger_row.tgisinternal"
                    )
                )
                assert {(row[0], row[1], row[2], row[3]) for row in trigger_rows} >= {
                    ("app", "admin_audit_log", "trg_admin_audit_log_append_only", "A"),
                    (
                        "app",
                        "location_access_log_archive",
                        "trg_location_access_log_archive_append_only",
                        "A",
                    ),
                    (
                        "app",
                        "location_access_log_archive",
                        "trg_location_access_log_archive_truncate_append_only",
                        "A",
                    ),
                    ("app", "admin_audit_log", "trg_admin_audit_log_truncate_append_only", "A"),
                    (
                        "ops",
                        "m05_activation_database_anchor",
                        "trg_m05_activation_database_anchor_append_only",
                        "A",
                    ),
                    (
                        "ops",
                        "m05_activation_database_anchor",
                        "trg_m05_activation_database_anchor_truncate_append_only",
                        "A",
                    ),
                    (
                        "ops",
                        "m05_hotswap_release_receipts",
                        "trg_m05_hotswap_release_receipts_append_only",
                        "A",
                    ),
                    (
                        "ops",
                        "m05_hotswap_release_receipts",
                        "trg_m05_hotswap_release_receipts_truncate_append_only",
                        "A",
                    ),
                }

                public_anchor_read = await connection.scalar(
                    text(
                        "SELECT EXISTS ("
                        "SELECT 1 FROM pg_class relation "
                        "CROSS JOIN LATERAL aclexplode(COALESCE(relation.relacl, "
                        "acldefault('r', relation.relowner))) acl "
                        "WHERE relation.oid = 'ops.m05_activation_database_anchor'::regclass "
                        "AND acl.grantee = 0 AND acl.privilege_type = 'SELECT' "
                        "AND NOT acl.is_grantable)"
                    )
                )
                assert public_anchor_read is True
                public_receipt_capability = await connection.scalar(
                    text(
                        "WITH objects AS ("
                        "SELECT relation.relacl AS acl, acldefault('r', relation.relowner) "
                        "AS default_acl FROM pg_class relation "
                        "WHERE relation.oid = 'ops.m05_hotswap_release_receipts'::regclass "
                        "UNION ALL "
                        "SELECT procedure.proacl, acldefault('f', procedure.proowner) "
                        "FROM pg_proc procedure WHERE procedure.oid IN ("
                        "'ops.m05_hotswap_release_topology_sha256("
                        "name,name,name,name,name,name)'::regprocedure, "
                        "'ops.record_m05_hotswap_release_receipt("
                        "uuid,text,text,text,text,text,text,text,name,name,name,name,name,name,"
                        "oid,oid,oid,oid,jsonb,jsonb,boolean,text)'::regprocedure, "
                        "'ops.verify_m05_hotswap_release_receipt(uuid,text)'::regprocedure)"
                        ") SELECT EXISTS (SELECT 1 FROM objects "
                        "CROSS JOIN LATERAL aclexplode(COALESCE(acl, default_acl)) privilege "
                        "WHERE privilege.grantee = 0)"
                    )
                )
                assert public_receipt_capability is False

                await connection.execute(
                    text(
                        "INSERT INTO ops.m05_activation_database_anchor "
                        "(generation, receipt_sha256, record_sha256) "
                        "VALUES (1, repeat('1', 64), repeat('2', 64))"
                    )
                )
                with pytest.raises(DBAPIError, match="append-only"):
                    await connection.execute(
                        text(
                            "UPDATE ops.m05_activation_database_anchor "
                            "SET generation = 2 WHERE generation = 1"
                        )
                    )
                await connection.rollback()
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_0101_absorbs_current_main_post_0061_contracts_and_backfill(
    _database_url: str,
) -> None:
    """0101은 N150 0061의 location audit·동의 데이터를 현재 main 계약으로 전진시킨다."""

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_0101_main")
    user_id = uuid.uuid4()
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr

        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.begin() as connection:
                await connection.execute(
                    text(
                        "INSERT INTO app.users (user_id, email, nickname) "
                        "VALUES (:user_id, :email, 'rebaseline')"
                    ),
                    {"user_id": user_id, "email": f"{user_id.hex}@pinvi.test"},
                )
                await connection.execute(
                    text(
                        """
                        INSERT INTO app.user_consents
                            (user_id, consent_type, version, agreed_at, withdrawn_at)
                        VALUES
                            (:user_id, 'tos', 'v1', '2026-01-01T00:00:00Z', NULL),
                            (:user_id, 'location_collection', 'v1', '2026-01-02T00:00:00Z',
                             '2026-01-03T00:00:00Z')
                        """
                    ),
                    {"user_id": user_id},
                )
        finally:
            await engine.dispose()

        activation = _alembic(target_url, "upgrade", "20260824_0101")
        assert activation.returncode == 0, activation.stderr

        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.connect() as connection:
                location_purpose_check = await connection.scalar(
                    text(
                        "SELECT pg_get_constraintdef(constraint_row.oid) "
                        "FROM pg_constraint constraint_row "
                        "JOIN pg_class relation ON relation.oid = constraint_row.conrelid "
                        "JOIN pg_namespace namespace ON namespace.oid = relation.relnamespace "
                        "WHERE namespace.nspname = 'app' "
                        "AND relation.relname = 'location_access_log' "
                        "AND constraint_row.conname = "
                        "'ck_location_access_log_ck_location_access_log_purpose'"
                    )
                )
                assert location_purpose_check is not None
                assert "third_party_place_search" in location_purpose_check

                events = (
                    await connection.execute(
                        text(
                            "SELECT consent_type, event, source "
                            "FROM app.user_consent_events "
                            "WHERE user_id = :user_id "
                            "ORDER BY consent_type, event"
                        ),
                        {"user_id": user_id},
                    )
                ).all()
                assert events == [
                    ("location_collection", "agreed", "backfill"),
                    ("location_collection", "withdrawn", "backfill"),
                    ("tos", "agreed", "backfill"),
                ]
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_rebaseline_0061_to_0100_preserves_data_and_seals_legacy_handoff(
    _legacy_pg16_database_url: str,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    """N150과 같은 0061 catalog는 data를 보존한 채 receipt-bound 0100으로 전환한다."""
    _database_url = _legacy_pg16_database_url

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_rebaseline")
    user_id = uuid.uuid4()
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.begin() as connection:
                await connection.execute(
                    text(
                        "INSERT INTO app.users (user_id, email, nickname) "
                        "VALUES (:user_id, :email, 'rebaseline')"
                    ),
                    {"user_id": user_id, "email": f"{user_id.hex}@pinvi.test"},
                )
                await connection.execute(
                    text(
                        "INSERT INTO app.user_consents "
                        "(user_id, consent_type, version, agreed_at, withdrawn_at) "
                        "VALUES (:user_id, 'privacy', 'v1', '2026-02-01T00:00:00Z', NULL)"
                    ),
                    {"user_id": user_id},
                )
                await connection.execute(
                    text("UPDATE app.alembic_version SET version_num = '20260821_0061'")
                )
        finally:
            await engine.dispose()

        module = _rebaseline_module()
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.connect() as connection:
                rebaseline_preflight = await module._preflight(connection, lock_version=False)
                backup_producer_hostaddr = await connection.scalar(
                    text("SELECT COALESCE(host(inet_server_addr()), '')")
                )
                assert rebaseline_preflight.server_addr == backup_producer_hostaddr
                assert "/" not in rebaseline_preflight.server_addr
        finally:
            await engine.dispose()
        artifact, target_manifest = _rebaseline_evidence(module, rebaseline_preflight, tmp_path)
        receipt_payloads: list[dict[str, object]] = []
        monkeypatch.setattr(
            module,
            "_prepare_receipt",
            lambda _path, payload: receipt_payloads.append(payload),
        )
        monkeypatch.setattr(
            module,
            "_finalize_receipt",
            lambda _path, payload: receipt_payloads.append(payload),
        )
        preflight, state = await module._apply(
            target_url, artifact, target_manifest, tmp_path / "receipt.json"
        )
        assert preflight.version_rows == ("20260821_0061",)
        assert state == "applied"
        assert [payload["state"] for payload in receipt_payloads] == ["prepared", "applied"]

        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.begin() as connection:
                assert (
                    await connection.scalar(
                        text("SELECT obj_description('app'::regnamespace, 'pg_namespace')")
                    )
                    == "pinvi-0100-legacy/v1"
                )
        finally:
            await engine.dispose()

        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.connect() as connection:
                assert (
                    await connection.scalar(text("SELECT version_num FROM app.alembic_version"))
                    == "20260824_0100"
                )
                assert (
                    await connection.scalar(
                        text("SELECT count(*) FROM app.users WHERE user_id = :user_id"),
                        {"user_id": user_id},
                    )
                    == 1
                )
                assert (
                    await connection.scalar(
                        text("SELECT count(*) FROM app.user_consents WHERE user_id = :user_id"),
                        {"user_id": user_id},
                    )
                    == 1
                )
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_0101_fresh_marker_rejects_populated_app_database(
    _database_url: str,
) -> None:
    """legacy data가 fresh schema comment를 위조해도 origin row 없이는 우회하지 못한다."""

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_fresh_marker")
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.begin() as connection:
                await connection.execute(
                    text(
                        "INSERT INTO app.users (user_id, email, nickname) "
                        "VALUES (:user_id, :email, 'forged-fresh')"
                    ),
                    {"user_id": uuid.uuid4(), "email": "forged-fresh@pinvi.test"},
                )
                await connection.execute(text("DROP SCHEMA pinvi_internal CASCADE"))
                migration = _activation_migration_module()
                with pytest.raises(RuntimeError, match="durable fresh 0100 origin"):
                    await connection.run_sync(migration._assert_fresh_0100_marker)
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_0101_fresh_marker_rejects_special_catalog_drift(
    _database_url: str,
) -> None:
    """0100 뒤에 추가된 collation도 fresh catalog fingerprint에서 검출한다."""

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_fresh_catalog")
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.begin() as connection:
                await connection.execute(
                    text(
                        "CREATE COLLATION app.m05_fresh_catalog_drift "
                        "(provider = libc, locale = 'C')"
                    )
                )
                migration = _activation_migration_module()
                with pytest.raises(RuntimeError, match="canonical fresh 0100 catalog fingerprint"):
                    await connection.run_sync(migration._assert_fresh_0100_marker)
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_0101_fresh_marker_rejects_function_and_operator_owner_drift(
    _database_url: str,
) -> None:
    """함수 소유자와 app operator 변화도 fresh catalog fingerprint에서 검출한다."""

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_catalog_owner")
    role = f"m05_catalog_owner_{uuid.uuid4().hex[:12]}"
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.connect() as connection:
                for drift_sql in (
                    (
                        f'CREATE ROLE "{role}" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE',
                        f'ALTER FUNCTION app.audit_log_append_only() OWNER TO "{role}"',
                    ),
                    (
                        f'CREATE ROLE "{role}" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE',
                        "CREATE OPERATOR app.#=# (LEFTARG = integer, RIGHTARG = integer, "
                        "PROCEDURE = pg_catalog.int4eq)",
                        f'ALTER OPERATOR app.#=# (integer, integer) OWNER TO "{role}"',
                    ),
                ):
                    transaction = await connection.begin()
                    try:
                        for statement in drift_sql:
                            await connection.execute(text(statement))
                        migration = _activation_migration_module()
                        with pytest.raises(
                            RuntimeError, match="canonical fresh 0100 catalog fingerprint"
                        ):
                            await connection.run_sync(migration._assert_fresh_0100_marker)
                    finally:
                        await transaction.rollback()
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_0101_legacy_handoff_revalidates_receipt_data_before_ddl(
    _legacy_pg16_database_url: str,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    """0100 stamp 뒤의 app data drift는 root receipt가 있어도 0101 DDL 전에 막는다."""
    _database_url = _legacy_pg16_database_url

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_handoff_data")
    user_id = uuid.uuid4()
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.begin() as connection:
                await connection.execute(
                    text(
                        "INSERT INTO app.users (user_id, email, nickname) "
                        "VALUES (:user_id, :email, 'handoff')"
                    ),
                    {"user_id": user_id, "email": f"{user_id.hex}@pinvi.test"},
                )
                await connection.execute(
                    text("UPDATE app.alembic_version SET version_num = '20260821_0061'")
                )

            rebaseline = _rebaseline_module()
            async with engine.connect() as connection:
                preflight = await rebaseline._preflight(connection, lock_version=False)
            artifact, target = _rebaseline_evidence(rebaseline, preflight, tmp_path)
            receipts: list[dict[str, object]] = []
            monkeypatch.setattr(
                rebaseline,
                "_prepare_receipt",
                lambda _path, payload: receipts.append(payload),
            )
            monkeypatch.setattr(
                rebaseline,
                "_finalize_receipt",
                lambda _path, payload: receipts.append(payload),
            )
            _, state = await rebaseline._apply(
                target_url, artifact, target, tmp_path / "receipt.json"
            )
            assert state == "applied"
            assert receipts[-1]["state"] == "applied"

            receipt_path = tmp_path / "applied-receipt.json"
            receipt_path.write_text(json.dumps(receipts[-1]), encoding="utf-8")
            receipt_path.chmod(0o600)
            migration = _activation_migration_module()
            monkeypatch.setenv("PINVI_M05_LEGACY_REBASELINE", "1")
            monkeypatch.setenv("PINVI_M05_LEGACY_REBASELINE_TARGET_PROFILE", "fresh-postgresql-16")
            monkeypatch.setenv("PINVI_M05_LEGACY_REBASELINE_RECEIPT_PATH", str(receipt_path))
            monkeypatch.setattr(migration.os, "geteuid", lambda: 0)
            monkeypatch.setattr(migration.os, "fstat", _root_owned_fstat(migration))

            async with engine.begin() as connection:
                await connection.run_sync(migration._assert_legacy_rebaseline_handoff)

            async with engine.begin() as connection:
                await connection.execute(
                    text("UPDATE app.users SET nickname = 'drifted' WHERE user_id = :user_id"),
                    {"user_id": user_id},
                )
                with pytest.raises(RuntimeError, match="data or catalog fingerprint"):
                    await connection.run_sync(migration._assert_legacy_rebaseline_handoff)
                assert (
                    await connection.scalar(
                        text("SELECT to_regclass('ops.m05_hotswap_release_receipts')")
                    )
                    is None
                )
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


def test_0101_legacy_catalog_serializer_matches_rebaseline_helper() -> None:
    """receipt producer와 0101 consumer가 같은 catalog·DDL fence serialization을 유지한다."""

    rebaseline = _rebaseline_module()
    migration = _activation_migration_module()

    assert (
        migration._LEGACY_REBASELINE_CATALOG_FINGERPRINT_SQL.strip()
        == rebaseline._CATALOG_FINGERPRINT_SQL.strip()
    )
    for fragment in (
        "pg_sequence",
        "pg_depend",
        "c.relreplident",
        "a.attacl",
        "t.tgdeferrable",
        "t.tgparentid",
        "t.tgqual",
    ):
        assert fragment in rebaseline._CATALOG_FINGERPRINT_SQL
    for fragment in (
        "relation_acl",
        "function_acl",
        "type_acl",
        "default_acl",
    ):
        assert fragment in rebaseline._ROLE_SECURITY_FINGERPRINT_SQL
    assert "pg_catalog.pg_authid" in rebaseline._REBASELINE_ROLE_SECURITY_FENCE_SQL
    assert "role_row.rolcreaterole" in rebaseline._REBASELINE_DDL_CAPABLE_SESSIONS_CTE
    assert "'x_extension', 'CREATE'" in rebaseline._REBASELINE_DDL_CAPABLE_SESSIONS_CTE
    assert (
        migration._LEGACY_REBASELINE_FINGERPRINT_SESSION_STATEMENTS
        == rebaseline._REBASELINE_FINGERPRINT_SESSION_STATEMENTS
    )
    assert (
        migration._LEGACY_REBASELINE_ROLE_SECURITY_FINGERPRINT_SQL.strip()
        == rebaseline._ROLE_SECURITY_FINGERPRINT_SQL.strip()
    )
    assert (
        migration._LEGACY_REBASELINE_DDL_CAPABLE_SESSIONS_CTE.strip()
        == rebaseline._REBASELINE_DDL_CAPABLE_SESSIONS_CTE.strip()
    )
    assert (
        migration._LEGACY_REBASELINE_DATABASE_FENCE_AUTHORITY_SQL.strip()
        == rebaseline._REBASELINE_DATABASE_FENCE_AUTHORITY_SQL.strip()
    )
    assert (
        migration._LEGACY_REBASELINE_APP_TABLES_SQL.strip()
        == rebaseline._REBASELINE_APP_TABLES_SQL.strip()
    )


@pytest.mark.asyncio
async def test_0101_legacy_catalog_fingerprint_covers_nonrelation_schema_objects(
    _database_url: str,
) -> None:
    """enum/domain/composite/operator 변화는 receipt 재검증 digest를 바꾼다."""

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_catalog_drift")
    cases = (
        (
            "CREATE TYPE app.receipt_status AS ENUM ('before')",
            "ALTER TYPE app.receipt_status ADD VALUE 'after'",
        ),
        (
            "CREATE DOMAIN app.receipt_code AS text",
            "ALTER DOMAIN app.receipt_code ADD CONSTRAINT receipt_code_nonempty "
            "CHECK (VALUE <> '')",
        ),
        (
            "CREATE TYPE app.receipt_pair AS (code text)",
            "ALTER TYPE app.receipt_pair ADD ATTRIBUTE sequence integer",
        ),
        (
            None,
            "CREATE OPERATOR app.#=# (LEFTARG = integer, RIGHTARG = integer, "
            "PROCEDURE = pg_catalog.int4eq)",
        ),
    )
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        migration = _activation_migration_module()
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.connect() as connection:
                for setup_sql, drift_sql in cases:
                    transaction = await connection.begin()
                    try:
                        if setup_sql is not None:
                            await connection.execute(text(setup_sql))
                        before = await connection.run_sync(
                            migration._legacy_rebaseline_catalog_fingerprint
                        )
                        await connection.execute(text(drift_sql))
                        after = await connection.run_sync(
                            migration._legacy_rebaseline_catalog_fingerprint
                        )
                        assert after != before
                    finally:
                        await transaction.rollback()
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_0101_legacy_receipt_rejects_parallel_ddl_capable_session(
    _database_url: str,
) -> None:
    """상속된 app owner도 SET ROLE 없이 DDL 가능하므로 receipt 검증에서 막는다."""

    suffix = uuid.uuid4().hex[:12]
    app_owner = f"m05_ddl_owner_{suffix}"
    inherited_member = f"m05_ddl_member_{suffix}"
    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_ddl_quiescence")
    try:
        for statement in (
            f'CREATE ROLE "{app_owner}" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE '
            "NOREPLICATION NOBYPASSRLS NOINHERIT;",
            f'CREATE ROLE "{inherited_member}" LOGIN INHERIT NOSUPERUSER NOCREATEDB '
            f"NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '{_ROLE_PASSWORD}';",
            f'GRANT "{app_owner}" TO "{inherited_member}" WITH INHERIT TRUE, SET FALSE;',
        ):
            await _execute_autocommit(maintenance_url, statement)
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        migration = _activation_migration_module()
        await _execute_autocommit(target_url, f'ALTER SCHEMA app OWNER TO "{app_owner}"')
        member_url = _role_database_url(
            target_url,
            role=inherited_member,
            password=_ROLE_PASSWORD,
            database=make_url(target_url).database or "",
        )
        engine = create_async_engine(target_url, poolclass=NullPool)
        member_engine = create_async_engine(member_url, poolclass=NullPool)
        try:
            async with member_engine.connect() as blocker:
                transaction = await blocker.begin()
                try:
                    assert (
                        await blocker.scalar(
                            text("SELECT has_schema_privilege(current_user, 'app', 'CREATE')")
                        )
                        is True
                    )
                    assert (
                        await blocker.scalar(
                            text("SELECT pg_has_role(current_user, :app_owner, 'USAGE')"),
                            {"app_owner": app_owner},
                        )
                        is True
                    )
                    assert (
                        await blocker.scalar(
                            text("SELECT pg_has_role(current_user, :app_owner, 'SET')"),
                            {"app_owner": app_owner},
                        )
                        is False
                    )
                    await blocker.execute(text("CREATE TABLE app.inherited_ddl_probe (id integer)"))
                    async with engine.begin() as probe:
                        with pytest.raises(RuntimeError, match="app DDL quiescence"):
                            await probe.run_sync(migration._assert_legacy_rebaseline_ddl_quiescence)
                finally:
                    await transaction.rollback()
        finally:
            await member_engine.dispose()
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)
        await _execute_autocommit(
            maintenance_url,
            f'DROP ROLE IF EXISTS "{inherited_member}", "{app_owner}";',
        )


@pytest.mark.asyncio
async def test_rebaseline_connection_fence_rejects_ddl_clients_and_restores_admission(
    _legacy_pg16_database_url: str,
) -> None:
    """0100 helper는 세션을 강제 종료하지 않고 기존 DDL client가 있으면 fail-close한다."""
    _database_url = _legacy_pg16_database_url

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_helper_fence")
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        rebaseline = _rebaseline_module()
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            blocker = await engine.connect()
            try:
                blocker_pid = await blocker.scalar(text("SELECT pg_backend_pid()"))
                assert isinstance(blocker_pid, int)
                await blocker.rollback()
                with pytest.raises(
                    rebaseline.RebaselineError,
                    match="pre-existing DDL-capable sessions",
                ):
                    async with engine.begin() as fence:
                        await rebaseline._acquire_rebaseline_database_connection_fence(fence)
                assert (
                    await blocker.scalar(
                        text("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pid = :pid)"),
                        {"pid": blocker_pid},
                    )
                    is True
                )
            finally:
                await blocker.close()
        finally:
            await engine.dispose()

        restored_engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with restored_engine.connect() as restored:
                assert await restored.scalar(text("SELECT 1")) == 1
        finally:
            await restored_engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
@pytest.mark.parametrize("fence_kind", ("helper", "migration"))
async def test_rebaseline_connection_fence_rejects_nonsuperuser_database_owner(
    _legacy_pg16_database_url: str,
    fence_kind: str,
) -> None:
    """다른 DDL owner를 종료할 수 없는 database owner는 lock 전에 fail-close한다."""
    _database_url = _legacy_pg16_database_url

    suffix = uuid.uuid4().hex[:12]
    fence_role = f"m05_nonsuper_fence_{suffix}"
    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_fence_auth")
    target_database = make_url(target_url).database
    assert target_database is not None
    owner_url = _role_database_url(
        target_url,
        role=fence_role,
        password=_ROLE_PASSWORD,
        database=target_database,
    )
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        await _execute_autocommit(
            maintenance_url,
            f'CREATE ROLE "{fence_role}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE '
            f"NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '{_ROLE_PASSWORD}';",
        )
        await _execute_autocommit(
            maintenance_url,
            f'ALTER DATABASE "{target_database}" OWNER TO "{fence_role}";',
        )
        module = _rebaseline_module() if fence_kind == "helper" else _activation_migration_module()
        owner_engine = create_async_engine(owner_url, poolclass=NullPool)
        blocker_engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            blocker = await blocker_engine.connect()
            try:
                blocker_pid = await blocker.scalar(text("SELECT pg_backend_pid()"))
                assert isinstance(blocker_pid, int)
                async with owner_engine.begin() as fence:
                    with pytest.raises(
                        RuntimeError, match="requires superuser connection fence authority"
                    ):
                        if fence_kind == "helper":
                            await module._acquire_rebaseline_database_connection_fence(fence)
                        else:
                            await fence.run_sync(
                                module._acquire_legacy_rebaseline_database_connection_fence
                            )
                assert (
                    await blocker.scalar(
                        text("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pid = :pid)"),
                        {"pid": blocker_pid},
                    )
                    is True
                )
            finally:
                await blocker.close()
        finally:
            await blocker_engine.dispose()
            await owner_engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)
        await _execute_autocommit(maintenance_url, f'DROP ROLE IF EXISTS "{fence_role}";')


@pytest.mark.asyncio
async def test_0101_connection_fence_rejects_ddl_clients_and_restores_admission(
    _database_url: str,
) -> None:
    """0101 legacy handoff도 세션을 강제 종료하지 않고 fail-close한다."""

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_0101_fence")
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        migration = _activation_migration_module()
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            blocker = await engine.connect()
            try:
                blocker_pid = await blocker.scalar(text("SELECT pg_backend_pid()"))
                assert isinstance(blocker_pid, int)
                await blocker.rollback()
                with pytest.raises(
                    RuntimeError,
                    match="pre-existing DDL-capable sessions",
                ):
                    async with engine.begin() as fence:
                        await fence.run_sync(
                            migration._acquire_legacy_rebaseline_database_connection_fence
                        )
                assert (
                    await blocker.scalar(
                        text("SELECT EXISTS (SELECT 1 FROM pg_stat_activity WHERE pid = :pid)"),
                        {"pid": blocker_pid},
                    )
                    is True
                )
            finally:
                await blocker.close()
        finally:
            await engine.dispose()

        restored_engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with restored_engine.connect() as restored:
                assert await restored.scalar(text("SELECT 1")) == 1
        finally:
            await restored_engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_rebaseline_app_table_fence_rejects_open_runtime_writer(
    _legacy_pg16_database_url: str,
) -> None:
    """0100/0101 app table fence는 진행 중인 runtime DML과 함께 진행하지 않는다."""
    _database_url = _legacy_pg16_database_url

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_app_fence")
    writer_engine = create_async_engine(target_url, poolclass=NullPool)
    fence_engine = create_async_engine(target_url, poolclass=NullPool)
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        rebaseline = _rebaseline_module()
        migration = _activation_migration_module()
        writer = await writer_engine.connect()
        writer_transaction = await writer.begin()
        try:
            user_id = uuid.uuid4()
            await writer.execute(
                text(
                    "INSERT INTO app.users (user_id, email, nickname) "
                    "VALUES (:user_id, :email, 'open-writer')"
                ),
                {"user_id": user_id, "email": f"{user_id.hex}@pinvi.test"},
            )

            with pytest.raises(
                rebaseline.RebaselineError,
                match="app table DML fence within 5s",
            ):
                async with fence_engine.begin() as fence:
                    await rebaseline._lock_rebaseline_app_tables(fence)

            def lock_migration_tables(bind) -> None:  # type: ignore[no-untyped-def]
                migration._lock_legacy_rebaseline_app_tables(bind, ("users",))

            with pytest.raises(
                RuntimeError,
                match="app table DML fence within 5s",
            ):
                async with fence_engine.begin() as fence:
                    await fence.run_sync(lock_migration_tables)
        finally:
            await writer_transaction.rollback()
            await writer.close()
    finally:
        await fence_engine.dispose()
        await writer_engine.dispose()
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
@pytest.mark.parametrize("fence_kind", ("helper", "migration"))
async def test_rebaseline_connection_fence_fails_closed_when_catalog_lock_is_blocked(
    _legacy_pg16_database_url: str,
    fence_kind: str,
) -> None:
    """배타 catalog lock이 authority proof도 막아도 0100/0101 fence는 유한 시간에 멈춘다."""
    _database_url = _legacy_pg16_database_url

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_fence_timeout")
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        module = _rebaseline_module() if fence_kind == "helper" else _activation_migration_module()
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            blocker = await engine.connect()
            fence = await engine.connect()
            blocker_transaction = await blocker.begin()
            fence_transaction = await fence.begin()
            try:
                # authority proof의 pg_database SELECT도 막는 외부 AccessExclusive lock을
                # transaction 종료까지 유지한다. timeout은 이 조회 전에 설정되어야 한다.
                await blocker.execute(
                    text("LOCK TABLE pg_catalog.pg_database IN ACCESS EXCLUSIVE MODE")
                )
                started_at = time.monotonic()
                with pytest.raises(
                    RuntimeError, match="could not acquire database connection fence within 5s"
                ):
                    if fence_kind == "helper":
                        await module._acquire_rebaseline_database_connection_fence(fence)
                    else:
                        await fence.run_sync(
                            module._acquire_legacy_rebaseline_database_connection_fence
                        )
                assert time.monotonic() - started_at < 7
            finally:
                await fence_transaction.rollback()
                await blocker_transaction.rollback()
                await fence.close()
                await blocker.close()
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_online_alembic_serializes_concurrent_fresh_upgrades(
    _database_url: str,
) -> None:
    """두 fresh runner가 함께 시작해도 하나의 0101 head만 만들고 둘 다 성공한다."""

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_concurrent_upgrade")
    processes: list[asyncio.subprocess.Process] = []
    engine = create_async_engine(target_url, poolclass=NullPool)
    try:
        async with engine.connect() as blocker:
            transaction = await blocker.begin()
            try:
                await blocker.execute(text("SELECT pg_advisory_xact_lock(1863432274, 20260824)"))
                environment = _alembic_environment(
                    target_url,
                    {
                        "PINVI_M05_LEGACY_REBASELINE": None,
                        "PINVI_M05_LEGACY_REBASELINE_RECEIPT_PATH": None,
                    },
                )
                for _ in range(2):
                    processes.append(
                        await asyncio.create_subprocess_exec(
                            sys.executable,
                            "-m",
                            "alembic",
                            "upgrade",
                            "head",
                            cwd=API_DIR,
                            env=environment,
                            stdout=asyncio.subprocess.PIPE,
                            stderr=asyncio.subprocess.PIPE,
                        )
                    )
                for _ in range(100):
                    waiters = await blocker.scalar(
                        text(
                            "SELECT count(*) FROM pg_locks "
                            "WHERE locktype = 'advisory' "
                            "AND classid = 1863432274 "
                            "AND objid = 20260824 "
                            "AND NOT granted"
                        )
                    )
                    if waiters == 2:
                        break
                    await asyncio.sleep(0.1)
                assert waiters == 2
                await transaction.commit()
            finally:
                if transaction.is_active:
                    await transaction.rollback()

        results = await asyncio.gather(
            *(asyncio.wait_for(process.communicate(), timeout=30) for process in processes)
        )
        for process, (stdout, stderr) in zip(processes, results, strict=True):
            assert process.returncode == 0, (stdout + stderr).decode()

        async with engine.connect() as connection:
            assert await connection.scalar(
                text("SELECT array_agg(version_num ORDER BY version_num) FROM app.alembic_version")
            ) == [
                "20261212_0112"
            ]  # 현재 head — 0112(공용 운영 콘솔 ops_console 스키마)가 0111 뒤에 추가
    finally:
        for process in processes:
            if process.returncode is None:
                process.kill()
                await process.wait()
        await engine.dispose()
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_rebaseline_preflight_rejects_same_shape_constraint_drift(
    _legacy_pg16_database_url: str,
) -> None:
    """제약 이름·열이 같아도 정의가 달라지면 0061 fingerprint는 fail-close한다."""
    _database_url = _legacy_pg16_database_url

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_drift")
    user_id = uuid.uuid4()
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        module = _rebaseline_module()
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.begin() as connection:
                await connection.execute(
                    text(
                        "INSERT INTO app.users (user_id, email, nickname) "
                        "VALUES (:user_id, :email, 'drift')"
                    ),
                    {"user_id": user_id, "email": f"{user_id.hex}@pinvi.test"},
                )
                await connection.execute(
                    text("UPDATE app.alembic_version SET version_num = '20260821_0061'")
                )
                await connection.execute(
                    text(
                        "ALTER TABLE app.user_consents "
                        "DROP CONSTRAINT ck_user_consents_ck_user_consents_consent_type"
                    )
                )
                await connection.execute(
                    text(
                        "ALTER TABLE app.user_consents "
                        "ADD CONSTRAINT ck_user_consents_ck_user_consents_consent_type "
                        "CHECK (consent_type IN ('tos'))"
                    )
                )
            async with engine.connect() as connection:
                with pytest.raises(module.RebaselineError, match="catalog fingerprint"):
                    await module._preflight(connection, lock_version=False)
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_rebaseline_preflight_rejects_data_less_0061_target(
    _legacy_pg16_database_url: str,
) -> None:
    """alembic row만 있는 empty clone은 production rebaseline 대상이 아니다."""
    _database_url = _legacy_pg16_database_url

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_empty")
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.begin() as connection:
                await connection.execute(
                    text("UPDATE app.alembic_version SET version_num = '20260821_0061'")
                )
            module = _rebaseline_module()
            async with engine.connect() as connection:
                with pytest.raises(module.RebaselineError, match="must contain app data rows"):
                    await module._preflight(connection, lock_version=False)
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_rebaseline_target_manifest_rejects_changed_data_fingerprint(
    _legacy_pg16_database_url: str,
    tmp_path: Path,
) -> None:
    """target manifest는 database OID·role뿐 아니라 app data content drift도 봉인한다."""
    _database_url = _legacy_pg16_database_url

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_target")
    first_user_id = uuid.uuid4()
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.begin() as connection:
                await connection.execute(
                    text(
                        "INSERT INTO app.users (user_id, email, nickname) "
                        "VALUES (:user_id, :email, 'target')"
                    ),
                    {
                        "user_id": first_user_id,
                        "email": f"{first_user_id.hex}@pinvi.test",
                    },
                )
                await connection.execute(
                    text("UPDATE app.alembic_version SET version_num = '20260821_0061'")
                )
            module = _rebaseline_module()
            async with engine.begin() as connection:
                preflight = await module._preflight(connection, lock_version=False)
                artifact, target = _rebaseline_evidence(module, preflight, tmp_path)
                await connection.execute(
                    text("UPDATE app.users SET nickname = 'changed' WHERE user_id = :user_id"),
                    {"user_id": first_user_id},
                )
            async with engine.connect() as connection:
                changed = await module._preflight(connection, lock_version=False)
            with pytest.raises(
                module.RebaselineError, match="identity or data fingerprint changed"
            ):
                module._assert_target_manifest(
                    target,
                    changed,
                    artifact.manifest.sha256,
                    artifact.manifest.created_at,
                    allow_baseline_revision=False,
                )
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_rebaseline_recovers_prepared_receipt_after_version_commit(
    _legacy_pg16_database_url: str,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
) -> None:
    """commit 뒤 receipt write가 끊겨도 같은 intent로 재실행하면 finalize한다."""
    _database_url = _legacy_pg16_database_url

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_receipt")
    user_id = uuid.uuid4()
    receipt = tmp_path / "receipt.json"
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.begin() as connection:
                await connection.execute(
                    text(
                        "INSERT INTO app.users (user_id, email, nickname) "
                        "VALUES (:user_id, :email, 'receipt')"
                    ),
                    {"user_id": user_id, "email": f"{user_id.hex}@pinvi.test"},
                )
                await connection.execute(
                    text("UPDATE app.alembic_version SET version_num = '20260821_0061'")
                )
            module = _rebaseline_module()
            async with engine.connect() as connection:
                preflight = await module._preflight(connection, lock_version=False)
            artifact, target = _rebaseline_evidence(module, preflight, tmp_path)
            stored: dict[str, dict[str, object]] = {}
            finalize_attempts = 0

            def prepare(_path: Path, payload: dict[str, object]) -> None:
                receipt.write_text("prepared\n", encoding="utf-8")
                stored["receipt"] = payload

            def read(_path: Path) -> dict[str, object]:
                return stored["receipt"]

            def finalize(_path: Path, payload: dict[str, object]) -> None:
                nonlocal finalize_attempts
                finalize_attempts += 1
                if finalize_attempts == 1:
                    raise OSError("simulated crash after commit")
                stored["receipt"] = payload

            monkeypatch.setattr(module, "_prepare_receipt", prepare)
            monkeypatch.setattr(module, "_read_receipt", read)
            monkeypatch.setattr(module, "_finalize_receipt", finalize)
            with pytest.raises(module.RebaselineError, match="rerun apply"):
                await module._apply(target_url, artifact, target, receipt)
            assert stored["receipt"]["state"] == "prepared"
            async with engine.connect() as connection:
                assert (
                    await connection.scalar(text("SELECT version_num FROM app.alembic_version"))
                    == "20260824_0100"
                )
            recovered, state = await module._apply(target_url, artifact, target, receipt)
            assert recovered.version_rows == ("20260824_0100",)
            assert state == "recovered"
            assert stored["receipt"]["state"] == "applied"
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


def test_rebaseline_backup_manifest_binds_archive_inventory(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """checksum sidecar만이 아니라 root producer manifest와 pg_restore inventory를 요구한다."""

    module = _rebaseline_module()
    backup = tmp_path / "snapshot.dump"
    backup.write_bytes(b"custom-archive-fixture")
    backup_sha256 = hashlib.sha256(backup.read_bytes()).hexdigest()
    checksum = tmp_path / "snapshot.dump.sha256"
    checksum.write_text(f"{backup_sha256}  {backup.name}\n", encoding="utf-8")
    manifest = tmp_path / "snapshot.dump.m05-manifest"
    manifest.write_text(
        "\n".join(
            (
                "version=1",
                f"dump_filename={backup.name}",
                "schema=app",
                f"dump_sha256={backup_sha256}",
                f"pg_restore_list_sha256={'2' * 64}",
                "source_database=pinvi",
                "source_database_oid=100",
                "source_system_identifier=200",
                "source_hostaddr=127.0.0.1",
                "source_port=5432",
                "created_at=2026-08-24T00:00:00Z",
            )
        )
        + "\n",
        encoding="utf-8",
    )
    monkeypatch.setattr(module, "_validate_private_root_file", lambda path, **_kwargs: path)
    monkeypatch.setattr(module, "_restore_list_sha256", lambda _path: "2" * 64)

    artifact = module._validate_backup(backup, checksum, manifest)

    assert artifact.sha256 == backup_sha256
    assert artifact.manifest.restore_list_sha256 == "2" * 64


def test_rebaseline_target_manifest_requires_exact_legacy_preflight_shape(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    """root-created target manifest도 partial/forged preflight를 fail-close한다."""

    module = _rebaseline_module()
    preflight = module.CatalogPreflight(
        database_name="pinvi",
        database_oid=100,
        system_identifier="200",
        server_addr="127.0.0.1",
        server_port=5432,
        session_user="pinvi_migrator",
        current_user="pinvi_migrator",
        server_version_num=160000,
        version_rows=(module.LEGACY_REVISION,),
        catalog_lines=module._EXPECTED_CATALOG_LINES,
        catalog_sha256=module._EXPECTED_CATALOG_SHA256,
        app_data_rows=1,
        app_data_table_lines=1,
        app_data_content_sha256="4" * 64,
        role_security_sha256="5" * 64,
    )
    target_path = tmp_path / "target.json"
    payload = module._target_manifest_payload(preflight, "3" * 64)
    del payload["preflight"]["app_data_content_sha256"]
    target_path.write_text(json.dumps(payload), encoding="utf-8")
    monkeypatch.setattr(module, "_validate_private_root_file", lambda path, **_kwargs: path)

    with pytest.raises(module.RebaselineError, match="preflight fields"):
        module._read_target_manifest(target_path)


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("setup_sql", "expected_message"),
    (
        (
            "CREATE SCHEMA ops; "
            "ALTER DEFAULT PRIVILEGES IN SCHEMA ops GRANT EXECUTE ON FUNCTIONS TO PUBLIC",
            "rejects migration-owner default privileges",
        ),
        (
            "CREATE SCHEMA ops; "
            "CREATE TABLE ops.m05_activation_database_anchor (generation bigint)",
            "refuses to replace pre-existing M05 objects",
        ),
    ),
)
async def test_0101_rejects_unsafe_existing_ops_state(
    _database_url: str,
    setup_sql: str,
    expected_message: str,
) -> None:
    """0101은 default ACL·부분 M05 object를 덮어쓰지 않고 0100에 남긴다."""

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_0101_reject")
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.begin() as connection:
                for statement in setup_sql.split("; "):
                    await connection.execute(text(statement))
        finally:
            await engine.dispose()

        failed = _alembic(target_url, "upgrade", "20260824_0101", check=False)
        assert failed.returncode != 0
        assert expected_message in (failed.stdout + failed.stderr)

        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.connect() as connection:
                assert (
                    await connection.scalar(text("SELECT version_num FROM app.alembic_version"))
                    == "20260824_0100"
                )
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_0101_can_use_a_separate_nonruntime_migration_owner(
    _database_url: str,
) -> None:
    """Fresh topology는 non-login owner와 one-shot SET ROLE만으로 0101을 실행한다."""

    suffix = uuid.uuid4().hex[:12]
    database_name = f"pinvi_m05_owner_{suffix}"
    app_owner = f"m05_app_owner_{suffix}"
    fence_role = f"m05_fence_{suffix}"
    migration_owner = f"m05_migration_{suffix}"
    migrator_login = f"m05_migrator_{suffix}"
    runtime_role = f"m05_runtime_{suffix}"
    stale_role = f"m05_stale_{suffix}"
    escape_role = f"m05_escape_{suffix}"
    parsed = make_url(_database_url)
    maintenance_url = parsed.set(database="postgres").render_as_string(hide_password=False)
    migrator_url = _role_database_url(
        _database_url,
        role=migrator_login,
        password=_ROLE_PASSWORD,
        database=database_name,
    )
    runtime_url = _role_database_url(
        _database_url,
        role=runtime_role,
        password=_ROLE_PASSWORD,
        database=database_name,
    )
    target_url = parsed.set(database=database_name).render_as_string(hide_password=False)

    try:
        for statement in (
            f"CREATE ROLE \"{fence_role}\" LOGIN NOINHERIT PASSWORD '{_ROLE_PASSWORD}';",
            f'CREATE ROLE "{app_owner}" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE '
            "NOREPLICATION NOBYPASSRLS NOINHERIT;",
            f'CREATE ROLE "{migration_owner}" NOLOGIN NOSUPERUSER NOCREATEDB '
            "NOCREATEROLE NOREPLICATION NOBYPASSRLS NOINHERIT;",
            f'CREATE ROLE "{migrator_login}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE '
            f"NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '{_ROLE_PASSWORD}';",
            f'CREATE ROLE "{runtime_role}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE '
            f"NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '{_ROLE_PASSWORD}';",
        ):
            await _execute_autocommit(maintenance_url, statement)
        await _execute_autocommit(
            maintenance_url,
            f'CREATE DATABASE "{database_name}" OWNER "{fence_role}";',
        )
        for statement in (
            f'GRANT "{app_owner}" TO "{migration_owner}" WITH INHERIT FALSE, SET TRUE;',
            f'GRANT "{app_owner}" TO "{migrator_login}" WITH INHERIT FALSE, SET TRUE;',
            f'GRANT "{migration_owner}" TO "{migrator_login}" WITH INHERIT FALSE, SET TRUE;',
            f'ALTER ROLE "{migrator_login}" IN DATABASE "{database_name}" '
            f'SET ROLE TO "{app_owner}";',
            f'REVOKE CONNECT ON DATABASE "{database_name}" FROM PUBLIC;',
            f'GRANT CONNECT ON DATABASE "{database_name}" TO "{runtime_role}", "{migrator_login}";',
            f'GRANT CREATE ON DATABASE "{database_name}" TO "{app_owner}";',
            f'CREATE SCHEMA app AUTHORIZATION "{app_owner}";',
            f'CREATE SCHEMA ops AUTHORIZATION "{migration_owner}";',
            "CREATE SCHEMA x_extension;",
            "CREATE EXTENSION pgcrypto SCHEMA x_extension;",
            "CREATE EXTENSION pg_trgm SCHEMA x_extension;",
            "CREATE EXTENSION citext SCHEMA x_extension;",
            "REVOKE ALL ON SCHEMA x_extension FROM PUBLIC;",
            "REVOKE ALL ON FUNCTION x_extension.digest(bytea, text) FROM PUBLIC;",
            f'GRANT USAGE ON SCHEMA x_extension TO "{app_owner}", '
            f'"{migration_owner}", "{runtime_role}";',
            f'GRANT EXECUTE ON FUNCTION x_extension.digest(bytea, text) TO "{app_owner}", '
            f'"{migration_owner}", "{runtime_role}";',
        ):
            await _execute_autocommit(target_url, statement)

        role_environment = {
            "PINVI_ENVIRONMENT": "staging",
            "PINVI_APP_DB_USER": runtime_role,
            "PINVI_MIGRATION_OWNER": migration_owner,
            "PINVI_MIGRATOR_DB_USER": migrator_login,
        }
        baseline = _alembic(
            migrator_url,
            "upgrade",
            "20260824_0100",
            environment=role_environment,
        )
        assert baseline.returncode == 0, baseline.stderr
        for statement in (
            """
            CREATE OR REPLACE FUNCTION pinvi_internal.acquire_fresh_0101_database_fence()
            RETURNS void
            LANGUAGE plpgsql
            SECURITY DEFINER
            SET search_path = pg_catalog
            AS $pinvi_fresh_0101_fence$
            BEGIN
                LOCK TABLE pg_catalog.pg_database IN ACCESS EXCLUSIVE MODE;
                LOCK TABLE pg_catalog.pg_authid, pg_catalog.pg_auth_members,
                          pg_catalog.pg_db_role_setting IN ACCESS EXCLUSIVE MODE;
            END
            $pinvi_fresh_0101_fence$;
            """,
            "ALTER FUNCTION pinvi_internal.acquire_fresh_0101_database_fence() OWNER TO pinvi;",
            "REVOKE ALL ON FUNCTION pinvi_internal.acquire_fresh_0101_database_fence() FROM PUBLIC;",
            f'GRANT EXECUTE ON FUNCTION pinvi_internal.acquire_fresh_0101_database_fence() TO "{app_owner}";',
        ):
            await _execute_autocommit(target_url, statement)
        await _execute_autocommit(
            maintenance_url,
            f"CREATE ROLE \"{stale_role}\" LOGIN NOINHERIT PASSWORD '{_ROLE_PASSWORD}';",
        )
        await _execute_autocommit(
            target_url,
            f'GRANT CREATE ON SCHEMA app TO "{migration_owner}";',
        )
        direct_schema_create = _alembic(
            migrator_url,
            "upgrade",
            "20260824_0101",
            check=False,
            environment=role_environment,
        )
        assert direct_schema_create.returncode != 0
        assert "0101 migration owner role contract is not satisfied" in (
            direct_schema_create.stdout + direct_schema_create.stderr
        )
        await _execute_autocommit(
            target_url,
            f'REVOKE CREATE ON SCHEMA app FROM "{migration_owner}";',
        )
        await _execute_autocommit(
            target_url,
            f'GRANT "{app_owner}" TO "{stale_role}" WITH INHERIT FALSE, SET TRUE;',
        )
        stale_membership = _alembic(
            migrator_url,
            "upgrade",
            "20260824_0101",
            check=False,
            environment=role_environment,
        )
        assert stale_membership.returncode != 0
        assert "0101 migration owner role contract is not satisfied" in (
            stale_membership.stdout + stale_membership.stderr
        )
        await _execute_autocommit(target_url, f'REVOKE "{app_owner}" FROM "{stale_role}";')
        await _execute_autocommit(maintenance_url, f'DROP ROLE "{stale_role}";')
        await _execute_autocommit(
            maintenance_url,
            f'CREATE ROLE "{escape_role}" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE '
            "NOREPLICATION NOBYPASSRLS NOINHERIT;",
        )
        for role_name in (migration_owner, app_owner, migrator_login):
            await _execute_autocommit(
                target_url,
                f'GRANT "{escape_role}" TO "{role_name}" WITH INHERIT FALSE, SET TRUE;',
            )
            escaped_owner = _alembic(
                migrator_url,
                "upgrade",
                "20260824_0101",
                check=False,
                environment=role_environment,
            )
            assert escaped_owner.returncode != 0
            assert "0101 migration owner role contract is not satisfied" in (
                escaped_owner.stdout + escaped_owner.stderr
            )
            await _execute_autocommit(target_url, f'REVOKE "{escape_role}" FROM "{role_name}";')
        await _execute_autocommit(maintenance_url, f'DROP ROLE "{escape_role}";')
        activation = _alembic(
            migrator_url,
            "upgrade",
            "20260824_0101",
            check=False,
            environment=role_environment,
        )
        assert activation.returncode == 0, activation.stderr

        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.connect() as connection:
                membership_contract = await connection.scalar(
                    text(
                        """
                        WITH schema_owner AS (
                            SELECT oid FROM pg_roles WHERE rolname = :app_owner
                        ),
                        migration_owner AS (
                            SELECT oid, rolcanlogin, rolsuper, rolcreaterole, rolcreatedb,
                                   rolreplication, rolbypassrls, rolinherit
                            FROM pg_roles WHERE rolname = :migration_owner
                        ),
                        migrator AS (
                            SELECT oid, rolcanlogin, rolsuper, rolcreaterole, rolcreatedb,
                                   rolreplication, rolbypassrls, rolinherit
                            FROM pg_roles WHERE rolname = :migrator_login
                        )
                        SELECT
                            (SELECT count(*) FROM migration_owner) = 1
                            AND (SELECT count(*) FROM migrator) = 1
                            AND EXISTS (
                                SELECT 1 FROM migration_owner role_row
                                WHERE NOT role_row.rolcanlogin
                                  AND NOT role_row.rolsuper
                                  AND NOT role_row.rolcreaterole
                                  AND NOT role_row.rolcreatedb
                                  AND NOT role_row.rolreplication
                                  AND NOT role_row.rolbypassrls
                                  AND NOT role_row.rolinherit
                                  AND NOT has_database_privilege(
                                      role_row.oid, current_database(), 'CREATE'
                                  )
                                  AND NOT has_database_privilege(
                                      role_row.oid, current_database(), 'CONNECT'
                                  )
                                  AND has_schema_privilege(
                                      role_row.oid, 'x_extension', 'USAGE'
                                  )
                                  AND NOT has_schema_privilege(
                                      role_row.oid, 'x_extension', 'CREATE'
                                  )
                                  AND has_schema_privilege(
                                      role_row.oid, 'ops', 'CREATE'
                                  )
                                  AND has_function_privilege(
                                      role_row.oid,
                                      'x_extension.digest(bytea,text)'::regprocedure,
                                      'EXECUTE'
                                  )
                            )
                            AND EXISTS (
                                SELECT 1 FROM migrator role_row
                                WHERE role_row.rolcanlogin
                                  AND NOT role_row.rolsuper
                                  AND NOT role_row.rolcreaterole
                                  AND NOT role_row.rolcreatedb
                                  AND NOT role_row.rolreplication
                                  AND NOT role_row.rolbypassrls
                                  AND NOT role_row.rolinherit
                                  AND (
                                      SELECT count(*) FROM pg_auth_members membership
                                      WHERE membership.member = role_row.oid
                                        AND membership.roleid IN (
                                            (SELECT oid FROM schema_owner),
                                            (SELECT oid FROM migration_owner)
                                        )
                                        AND NOT membership.admin_option
                                        AND NOT membership.inherit_option
                                        AND membership.set_option
                                  ) = 2
                                  AND NOT EXISTS (
                                      SELECT 1 FROM pg_auth_members membership
                                      WHERE membership.member = role_row.oid
                                        AND membership.roleid NOT IN (
                                            (SELECT oid FROM schema_owner),
                                            (SELECT oid FROM migration_owner)
                                        )
                                  )
                                  AND NOT EXISTS (
                                      SELECT 1 FROM pg_auth_members membership
                                      WHERE membership.roleid = role_row.oid
                                  )
                            )
                            AND EXISTS (
                                SELECT 1 FROM pg_auth_members membership
                                WHERE membership.member = (SELECT oid FROM migration_owner)
                                  AND membership.roleid = (SELECT oid FROM schema_owner)
                                  AND NOT membership.admin_option
                                  AND NOT membership.inherit_option
                                  AND membership.set_option
                            )
                            AND EXISTS (
                                SELECT 1 FROM pg_db_role_setting setting_row
                                WHERE setting_row.setrole = (SELECT oid FROM migrator)
                                  AND setting_row.setdatabase = (
                                      SELECT oid FROM pg_database
                                      WHERE datname = current_database()
                                  )
                                  AND ('role=' || :app_owner) = ANY(setting_row.setconfig)
                            )
                        """
                    ),
                    {
                        "app_owner": app_owner,
                        "migration_owner": migration_owner,
                        "migrator_login": migrator_login,
                    },
                )
                assert membership_contract is True
                owners = await connection.execute(
                    text(
                        "SELECT namespace.nspowner::regrole::text, "
                        "relation.relowner::regrole::text "
                        "FROM pg_namespace namespace "
                        "JOIN pg_class relation ON relation.relnamespace = namespace.oid "
                        "WHERE namespace.nspname = 'ops' "
                        "AND relation.relname = 'm05_hotswap_release_receipts'"
                    )
                )
                assert owners.one() == (migration_owner, migration_owner)
                assert (
                    await connection.scalar(
                        text(
                            "SELECT relation.relowner::regrole::text "
                            "FROM pg_class relation "
                            "WHERE relation.oid = 'app.user_consent_events'::regclass"
                        )
                    )
                    == app_owner
                )
                extension_access = await connection.scalar(
                    text(
                        "SELECT has_schema_privilege(:migration_owner, 'x_extension', 'USAGE') "
                        "AND NOT has_schema_privilege(:fence_role, 'x_extension', 'USAGE')"
                    ),
                    {"migration_owner": migration_owner, "fence_role": fence_role},
                )
                assert extension_access is True
                assert (
                    await connection.scalar(
                        text(
                            "SELECT has_table_privilege("
                            ":runtime_role, 'app.alembic_version', 'SELECT') "
                            "AND NOT has_table_privilege("
                            ":runtime_role, 'app.alembic_version', 'INSERT') "
                            "AND NOT has_table_privilege("
                            ":runtime_role, 'app.alembic_version', 'UPDATE') "
                            "AND NOT has_table_privilege("
                            ":runtime_role, 'app.alembic_version', 'DELETE')"
                        ),
                        {"runtime_role": runtime_role},
                    )
                    is True
                )
        finally:
            await engine.dispose()

        runtime_engine = create_async_engine(runtime_url, poolclass=NullPool)
        try:
            async with runtime_engine.connect() as connection:
                assert (
                    await connection.scalar(text("SELECT version_num FROM app.alembic_version"))
                    == "20260824_0101"
                )
                with pytest.raises(DBAPIError) as exc_info:
                    await connection.execute(
                        text("UPDATE app.alembic_version SET version_num = 'forged'")
                    )
                assert getattr(exc_info.value.orig, "sqlstate", None) == "42501"
        finally:
            await runtime_engine.dispose()

        migrator_engine = create_async_engine(migrator_url, poolclass=NullPool)
        try:
            async with migrator_engine.connect() as connection:
                session_roles = await connection.execute(text("SELECT session_user, current_user"))
                assert session_roles.one() == (migrator_login, app_owner)
                await connection.execute(text(f'SET ROLE "{migration_owner}"'))
                assert await connection.scalar(text("SELECT current_user")) == migration_owner
        finally:
            await migrator_engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)
        await _execute_autocommit(
            maintenance_url,
            f'DROP ROLE IF EXISTS "{stale_role}", "{runtime_role}", "{migrator_login}", '
            f'"{migration_owner}", "{app_owner}", "{fence_role}", "{escape_role}";',
        )


@pytest.mark.asyncio
async def test_0101_legacy_converges_all_app_catalog_owners(
    _database_url: str,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """root-only legacy 0101은 기존 app owner를 canonical non-login owner로 한 번만 수렴한다."""

    suffix = uuid.uuid4().hex[:12]
    app_owner = f"m05_legacy_app_owner_{suffix}"
    runtime_role = f"m05_legacy_runtime_{suffix}"
    migration_owner = f"m05_legacy_migration_{suffix}"
    migrator_login = f"m05_legacy_migrator_{suffix}"
    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_legacy_owner")
    try:
        for statement in (
            f'CREATE ROLE "{app_owner}" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE '
            "NOREPLICATION NOBYPASSRLS NOINHERIT;",
            f'CREATE ROLE "{runtime_role}" LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE '
            f"NOREPLICATION NOBYPASSRLS NOINHERIT PASSWORD '{_ROLE_PASSWORD}';",
            f'CREATE ROLE "{migration_owner}" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE '
            "NOREPLICATION NOBYPASSRLS NOINHERIT;",
            f'CREATE ROLE "{migrator_login}" NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE '
            "NOREPLICATION NOBYPASSRLS NOINHERIT;",
            f'GRANT "{app_owner}" TO "{migration_owner}" WITH INHERIT FALSE, SET TRUE;',
            f'GRANT "{app_owner}" TO "{migrator_login}" WITH INHERIT FALSE, SET TRUE;',
            f'GRANT "{migration_owner}" TO "{migrator_login}" WITH INHERIT FALSE, SET TRUE;',
        ):
            await _execute_autocommit(maintenance_url, statement)

        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.begin() as connection:
                await connection.execute(text("CREATE SCHEMA app"))
                await connection.execute(
                    text("CREATE TABLE app.alembic_version (version_num text NOT NULL)")
                )
                await connection.execute(
                    text("CREATE TYPE app.legacy_status AS ENUM ('created', 'completed')")
                )
                await connection.execute(text("CREATE DOMAIN app.legacy_code AS text"))
                await connection.execute(
                    text("CREATE TYPE app.legacy_pair AS (code text, amount integer)")
                )
                await connection.execute(
                    text(
                        "CREATE TABLE app.legacy_records "
                        "(record_id integer PRIMARY KEY, status app.legacy_status NOT NULL)"
                    )
                )
                await connection.execute(text("CREATE SEQUENCE app.legacy_sequence"))
                await connection.execute(
                    text("CREATE VIEW app.legacy_records_view AS SELECT * FROM app.legacy_records")
                )
                await connection.execute(
                    text(
                        "CREATE MATERIALIZED VIEW app.legacy_records_materialized "
                        "AS SELECT * FROM app.legacy_records"
                    )
                )
                await connection.execute(
                    text(
                        "CREATE FUNCTION app.legacy_increment(value integer) "
                        "RETURNS integer LANGUAGE sql AS 'SELECT value + 1'"
                    )
                )
                await connection.execute(
                    text(
                        "CREATE OPERATOR app.#=# ("
                        "LEFTARG = integer, RIGHTARG = integer, "
                        "PROCEDURE = pg_catalog.int4eq)"
                    )
                )

                legacy_owner = await connection.scalar(
                    text(
                        "SELECT namespace.nspowner::regrole::text "
                        "FROM pg_namespace namespace WHERE namespace.nspname = 'app'"
                    )
                )
                assert isinstance(legacy_owner, str)
                migration = _activation_migration_module()
                monkeypatch.setenv("PINVI_M05_LEGACY_REBASELINE", "1")
                monkeypatch.setenv(
                    "PINVI_M05_LEGACY_REBASELINE_TARGET_PROFILE", "fresh-postgresql-16"
                )
                monkeypatch.setenv("PINVI_APP_DB_USER", runtime_role)
                monkeypatch.setenv("PINVI_APP_SCHEMA_OWNER", app_owner)
                monkeypatch.setenv("PINVI_MIGRATION_OWNER", migration_owner)
                monkeypatch.setenv("PINVI_MIGRATOR_DB_USER", migrator_login)

                def converge(bind) -> None:  # type: ignore[no-untyped-def]
                    monkeypatch.setattr(migration, "op", _MigrationOperations(bind))
                    assert migration._converge_legacy_app_ownership(bind, legacy_owner) == app_owner
                    migration._restore_app_owner(app_owner)
                    assert bind.scalar(text("SELECT current_user")) == app_owner
                    migration._grant_legacy_runtime_app_privileges(bind, app_owner)
                    bind.execute(
                        text(
                            "CREATE TABLE app.legacy_runtime_default_acl_probe "
                            "(record_id bigserial PRIMARY KEY)"
                        )
                    )

                await connection.run_sync(converge)

                canonical_ownership = await connection.scalar(
                    text(
                        "WITH app_schema AS ("
                        "SELECT namespace.oid, namespace.nspowner FROM pg_namespace namespace "
                        "WHERE namespace.nspname = 'app'"
                        "), app_objects AS ("
                        "SELECT relation.relowner AS owner_oid FROM pg_class relation "
                        "JOIN app_schema schema ON schema.oid = relation.relnamespace "
                        "UNION ALL SELECT procedure.proowner FROM pg_proc procedure "
                        "JOIN app_schema schema ON schema.oid = procedure.pronamespace "
                        "UNION ALL SELECT type_row.typowner FROM pg_type type_row "
                        "JOIN app_schema schema ON schema.oid = type_row.typnamespace "
                        "UNION ALL SELECT operator_row.oprowner FROM pg_operator operator_row "
                        "JOIN app_schema schema ON schema.oid = operator_row.oprnamespace"
                        ") SELECT (SELECT nspowner FROM app_schema) = CAST(:app_owner AS regrole) "
                        "AND NOT EXISTS (SELECT 1 FROM app_objects "
                        "WHERE owner_oid <> CAST(:app_owner AS regrole))"
                    ),
                    {"app_owner": app_owner},
                )
                assert canonical_ownership is True
                runtime_privileges = await connection.execute(
                    text(
                        "SELECT "
                        "has_table_privilege(:runtime_role, 'app.legacy_records', "
                        "'SELECT, INSERT, UPDATE, DELETE'), "
                        "has_sequence_privilege(:runtime_role, 'app.legacy_sequence', "
                        "'USAGE, SELECT, UPDATE'), "
                        "has_table_privilege(:runtime_role, "
                        "'app.legacy_runtime_default_acl_probe', "
                        "'SELECT, INSERT, UPDATE, DELETE'), "
                        "has_sequence_privilege(:runtime_role, "
                        "'app.legacy_runtime_default_acl_probe_record_id_seq', "
                        "'USAGE, SELECT, UPDATE'), "
                        "has_table_privilege(:runtime_role, 'app.alembic_version', 'SELECT') "
                        "AND NOT has_table_privilege(:runtime_role, 'app.alembic_version', 'INSERT') "
                        "AND NOT has_table_privilege(:runtime_role, 'app.alembic_version', 'UPDATE') "
                        "AND NOT has_table_privilege(:runtime_role, 'app.alembic_version', 'DELETE')"
                    ),
                    {"runtime_role": runtime_role},
                )
                assert runtime_privileges.one() == (True, True, True, True, True)
        finally:
            await engine.dispose()

        runtime_url = _role_database_url(
            target_url,
            role=runtime_role,
            password=_ROLE_PASSWORD,
            database=make_url(target_url).database or "",
        )
        runtime_engine = create_async_engine(runtime_url, poolclass=NullPool)
        try:
            async with runtime_engine.connect() as connection:
                await connection.execute(text("SELECT version_num FROM app.alembic_version"))
                with pytest.raises(DBAPIError) as exc_info:
                    await connection.execute(
                        text("UPDATE app.alembic_version SET version_num = 'forged'")
                    )
                assert getattr(exc_info.value.orig, "sqlstate", None) == "42501"
        finally:
            await runtime_engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)
        await _execute_autocommit(
            maintenance_url,
            f'DROP ROLE IF EXISTS "{migrator_login}", "{migration_owner}", "{runtime_role}", '
            f'"{app_owner}";',
        )


@pytest.mark.asyncio
async def test_0101_requires_owner_roles_in_managed_environment(
    _database_url: str,
) -> None:
    """staging/production은 M05 owner role 입력 누락을 transaction 전체에서 거부한다."""

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_owner_required")
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr

        failed = _alembic(
            target_url,
            "upgrade",
            "20260824_0101",
            check=False,
            environment={
                "PINVI_ENVIRONMENT": "staging",
                "PINVI_M05_LEGACY_REBASELINE": "0",
                "PINVI_MIGRATION_OWNER": None,
                "PINVI_MIGRATOR_DB_USER": None,
            },
        )
        assert failed.returncode != 0
        assert "0101 managed migration requires migration and migrator roles" in (
            failed.stdout + failed.stderr
        )

        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.connect() as connection:
                assert (
                    await connection.scalar(text("SELECT version_num FROM app.alembic_version"))
                    == "20260824_0100"
                )
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)


@pytest.mark.asyncio
async def test_0101_legacy_rebaseline_profile_requires_root_owned_handoff(
    _database_url: str,
) -> None:
    """legacy profile은 root-owned 0061→0100 인수증 없이는 DDL 전에 거부한다."""

    target_url, maintenance_url = await _new_database(_database_url, "pinvi_m05_legacy_owner")
    try:
        baseline = _alembic(target_url, "upgrade", "20260824_0100")
        assert baseline.returncode == 0, baseline.stderr
        failed = _alembic(
            target_url,
            "upgrade",
            "20260824_0101",
            check=False,
            environment={
                "PINVI_ENVIRONMENT": "staging",
                "PINVI_M05_LEGACY_REBASELINE": "1",
                "PINVI_M05_LEGACY_REBASELINE_TARGET_PROFILE": "fresh-postgresql-16",
                "PINVI_MIGRATION_OWNER": "pinvi_migration_owner",
                "PINVI_MIGRATOR_DB_USER": "pinvi_migrator",
                "PINVI_M05_LEGACY_REBASELINE_RECEIPT_PATH": None,
            },
        )
        assert failed.returncode != 0
        assert "0101 legacy rebaseline requires an applied root-owned receipt" in (
            failed.stdout + failed.stderr
        )

        engine = create_async_engine(target_url, poolclass=NullPool)
        try:
            async with engine.connect() as connection:
                assert (
                    await connection.scalar(text("SELECT version_num FROM app.alembic_version"))
                    == "20260824_0100"
                )
                assert (
                    await connection.scalar(
                        text("SELECT to_regclass('ops.m05_hotswap_release_receipts')")
                    )
                    is None
                )
        finally:
            await engine.dispose()
    finally:
        await _drop_database(maintenance_url, target_url)
