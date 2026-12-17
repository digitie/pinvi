"""migration 0117(운영 콘솔 동작 운영자 확정)의 DDL 지문과 앱 설정 대조.

0117은 실행 시점에 설치된 common 생성기(`store_patch_sql`)를 부른다. common을 올려 출력이 바뀌면 새 DB와 이미
0117을 적용한 DB의 `ops_console.ops_action`이 어긋난다. 이 시험이 실패하면 지문만 고치지 말고 이미 배포된 DB를
맞추는 새 migration을 더한 뒤 지문을 갱신한다.
"""

from __future__ import annotations

import hashlib
import importlib.util
from pathlib import Path
from types import ModuleType

from app.core.ops_console import LEDGER

# common 통합 브랜치 b260b923 `store_patch_sql`(역할 없음) + 0117 runtime 권한.
EXPECTED_SHA256 = "2de5a423fe886b0948401b38be7dd9e2b04cc0de3f5705e4393685ba706c725a"


def _migration() -> ModuleType:
    path = next(
        (Path(__file__).resolve().parents[2] / "alembic/versions").glob("20261218_0117_*.py")
    )
    spec = importlib.util.spec_from_file_location("m0117_fingerprint", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_0117_ddl_fingerprint_is_pinned() -> None:
    module = _migration()
    sql = "\n;\n".join(module.patch_sql() + module.runtime_grant_sql("app_role"))
    assert hashlib.sha256(sql.encode()).hexdigest() == EXPECTED_SHA256


def test_0117_matches_app_ledger_config() -> None:
    module = _migration()
    assert (module.NAMESPACE_KEY, module.SCHEMA) == (LEDGER.namespace_key, LEDGER.schema)


def test_0117_patch_grants_no_role_and_adds_operator_columns() -> None:
    sql = _migration().patch_sql()
    assert not any(statement.startswith("GRANT") for statement in sql)
    joined = "\n".join(sql)
    for column in ("resolution_actor", "resolution_reason"):
        assert f"ADD COLUMN IF NOT EXISTS {column}" in joined
    assert "ops_action_target_idx" in joined
