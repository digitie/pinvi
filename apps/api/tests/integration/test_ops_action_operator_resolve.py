"""운영자 확정 — migration `20261218_0116`(common py 1.7.0 `store_patch_sql`) 결과를 실제 PG로 본다.

- 결과 미상(unknown) 행만 운영자가 확정할 수 있고, 확정 표시(행위자·사유)는 그 전이에서만 붙는다.
- `resolved_by = 'operator'`와 `resolution_actor`는 함께만 있다(모양 제약).
- 대상별 감사 이력 색인이 있다.
- downgrade(common `store_patch_downgrade_sql` 동결)는 운영자 확정 행이 있으면 55000으로 거절하고, 없으면 0115
  모양으로 되돌린다(시험은 트랜잭션을 되돌려 head 스키마를 남긴다).
"""

from __future__ import annotations

import importlib.util
import uuid
from pathlib import Path
from types import ModuleType

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

pytestmark = pytest.mark.asyncio


async def _insert_unknown(db) -> uuid.UUID:  # type: ignore[no-untyped-def]
    action_id = uuid.uuid4()
    await db.execute(
        text(
            "INSERT INTO ops_console.ops_action (actor, action_id, action, target_kind, target_id, "
            "tier, request_fingerprint, state, result, http_status) VALUES ('fixture-actor', "
            ":action_id, 'fixture.run', 'fixture', 'resolve', 1, 'fp', 'done', 'unknown', 202)"
        ),
        {"action_id": action_id},
    )
    return action_id


_RESOLVE = text(
    "UPDATE ops_console.ops_action SET result = 'accepted', http_status = 200, "
    "resolved_by = :resolved_by, resolution_actor = :actor, resolution_reason = :reason "
    "WHERE action_id = :action_id"
)


async def test_operator_resolves_unknown_action(session_factory) -> None:
    async with session_factory() as db:
        action_id = await _insert_unknown(db)
        await db.execute(
            _RESOLVE,
            {
                "resolved_by": "operator",
                "actor": "ops-admin",
                "reason": "수동 확인",
                "action_id": action_id,
            },
        )
        row = (
            await db.execute(
                text(
                    "SELECT result, resolved_by, resolution_actor, resolution_reason "
                    "FROM ops_console.ops_action WHERE action_id = :action_id"
                ),
                {"action_id": action_id},
            )
        ).one()
        await db.rollback()
    assert tuple(row) == ("accepted", "operator", "ops-admin", "수동 확인")


async def test_operator_resolution_requires_actor(session_factory) -> None:
    async with session_factory() as db:
        action_id = await _insert_unknown(db)
        with pytest.raises(DBAPIError, match="ops_action_operator_resolution"):
            await db.execute(
                _RESOLVE,
                {"resolved_by": "operator", "actor": None, "reason": None, "action_id": action_id},
            )
        await db.rollback()


async def test_resolution_marks_only_on_unknown_resolution(session_factory) -> None:
    async with session_factory() as db:
        action_id = await _insert_unknown(db)
        await db.execute(
            _RESOLVE,
            {
                "resolved_by": "operator",
                "actor": "ops-admin",
                "reason": None,
                "action_id": action_id,
            },
        )
        # 확정된 행의 확정 표시는 다시 바꿀 수 없다(감사 보호 함수).
        with pytest.raises(DBAPIError, match="확정 표시는 unknown 확정에서만"):
            await db.execute(
                text(
                    "UPDATE ops_console.ops_action SET resolution_actor = 'someone-else' "
                    "WHERE action_id = :action_id"
                ),
                {"action_id": action_id},
            )
        await db.rollback()


async def test_target_history_index_exists(session_factory) -> None:
    async with session_factory() as db:
        found = (
            await db.execute(
                text("SELECT to_regclass('ops_console.ops_action_target_idx') IS NOT NULL")
            )
        ).scalar_one()
    assert found is True


def _migration_0116() -> ModuleType:
    path = (
        Path(__file__).resolve().parents[2]
        / "alembic/versions/20261218_0116_ops_operator_resolve.py"
    )
    spec = importlib.util.spec_from_file_location("m0116_downgrade", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


async def test_downgrade_refuses_when_operator_resolution_exists(session_factory) -> None:
    downgrade_sql = _migration_0116().DOWNGRADE_SQL
    async with session_factory() as db:
        action_id = await _insert_unknown(db)
        await db.execute(
            _RESOLVE,
            {
                "resolved_by": "operator",
                "actor": "ops-admin",
                "reason": "수동 확인",
                "action_id": action_id,
            },
        )
        conn = await db.connection()
        with pytest.raises(DBAPIError) as raised:
            for statement in downgrade_sql:
                await conn.exec_driver_sql(statement)
        assert getattr(raised.value.orig, "sqlstate", None) == "55000"
        await db.rollback()


async def test_downgrade_restores_requery_only_shape(session_factory) -> None:
    downgrade_sql = _migration_0116().DOWNGRADE_SQL
    async with session_factory() as db:
        conn = await db.connection()
        # 다른 시험(API 확정 경로)이 남긴 운영자 확정 행은 이 트랜잭션 안에서만 지운다 — 표 소유자는 완료 행을
        # 지울 수 있다(감사 보호 함수의 보존 삭제 분기). 거절 경로는 위 시험이 본다.
        await conn.exec_driver_sql(
            "DELETE FROM ops_console.ops_action WHERE resolved_by = 'operator'"
        )
        for statement in downgrade_sql:
            await conn.exec_driver_sql(statement)
        columns = (
            (
                await db.execute(
                    text(
                        "SELECT column_name FROM information_schema.columns "
                        "WHERE table_schema = 'ops_console' AND table_name = 'ops_action' "
                        "AND column_name IN ('resolved_by', 'resolved_request_id', "
                        "'resolution_actor', 'resolution_reason') ORDER BY column_name"
                    )
                )
            )
            .scalars()
            .all()
        )
        index = (
            await db.execute(text("SELECT to_regclass('ops_console.ops_action_target_idx')"))
        ).scalar_one()
        check = (
            await db.execute(
                text(
                    "SELECT pg_get_constraintdef(oid) FROM pg_constraint "
                    "WHERE conname = 'ops_action_resolved_by_check'"
                )
            )
        ).scalar_one()
        await db.rollback()
    assert columns == ["resolved_by", "resolved_request_id"]
    assert index is None
    assert "requery" in check and "operator" not in check and "NOT VALID" not in check
