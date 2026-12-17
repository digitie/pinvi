"""공용 운영 콘솔 동작 감사 행 보강 — 운영자 확정·대상별 이력 색인(common ops-console-parity §3.1, §4 PinVi 1).

정본은 kor-travel-common `docs/architecture/ops-console-parity.md`다. DDL은 common 생성기
`kortravelcommon.ops.store.store_patch_sql`이 만든 문장을 그대로 실행한다 — PinVi가 문장을 복사하지 않는다
(0116과 같은 방식, 지문은 `tests/unit/test_ops_action_patch_migration.py`가 고정한다).

- **열**: `ops_console.ops_action`에 `resolution_actor`·`resolution_reason`(common 운영자 확정
  `POST {ops}/actions/{id}/resolve`의 해소자·가린 사유 — common `ActionStore`가 읽는다. PinVi 경로 채택은
  후속)을 더하고, `resolved_by` 검사를 `requery`·`operator` 둘로 넓힌다(0113 dev10 동결본은 `requery`만).
- **색인**: `ops_action_target_idx`(대상별 감사 이력 `GET {ops}/actions?target_kind=&target_id=`).
- **감사 보호 함수**: `ops_action_guard()`를 새 정의로 바꾼다 — 확정 표시 네 열은 `unknown` 확정 전이에서만 붙는다.
- **권한**: 생성기를 역할 없이 부른다(0113과 같다 — 0112 runtime 권한은 이미 있다). runtime 역할(`PINVI_APP_DB_USER`,
  있으면)에는 새 두 열의 UPDATE만 더한다(`runtime_grant_sql` — bootstrap `apply_ops_console_acl_repair`가 같은 문장을
  복구한다). 운영자 확정은 runtime이 하는 상태 전이 UPDATE다.
- `ops_console`은 `--schema=app` 백업 밖이다(0112 복원 규칙).

앱 배포 전에 실행해야 한다 — common `ActionStore`가 새 열을 읽는다(store_patch_sql docstring).
downgrade는 0113 동결 정의(감사 보호 함수)로 되돌리고 새 열·색인·검사를 지운다. 이미 남은 `operator` 확정 행이
있으면 `resolved_by` 검사는 `NOT VALID`로 되살린다(감사 행을 고치지 않는다).
"""

from __future__ import annotations

import importlib.util
import os
import re
from collections.abc import Sequence
from pathlib import Path

from kortravelcommon.ops.events import LedgerConfig
from kortravelcommon.ops.store import store_patch_sql

from alembic import op

revision: str = "20261218_0117"
down_revision: str | None = "20261217_0116"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112' OR schema_revision = '20261212_0113' OR schema_revision = '20261216_0114' OR schema_revision = '20261217_0115' OR schema_revision = '20261217_0116')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261218_0117')"

# 이 값들은 앱 코드(`app.core.ops_console`)와 같아야 한다 — 시험이 둘을 대조한다.
SCHEMA = "ops_console"
NAMESPACE_KEY = 1347980886

_ROLE_IDENTIFIER = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")


def _runtime_role() -> str | None:
    configured = os.environ.get("PINVI_APP_DB_USER")
    if configured is None or not configured.strip():
        return None
    if configured != configured.strip() or _ROLE_IDENTIFIER.fullmatch(configured) is None:
        raise RuntimeError("0117 app runtime role configuration is invalid")
    return configured


def _boundary(check: str) -> None:
    op.drop_constraint(
        op.f("ck_ktm_ct_boundary_contract"),
        "ktm_cache_target_boundary_audits",
        schema="app",
        type_="check",
    )
    op.create_check_constraint(
        op.f("ck_ktm_ct_boundary_contract"), "ktm_cache_target_boundary_audits", check, schema="app"
    )


def patch_sql() -> list[str]:
    """common 생성기 출력(역할 없음) — 시험이 지문을 고정한다."""
    return store_patch_sql(LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA))


def runtime_grant_sql(role: str) -> list[str]:
    """runtime 권한 중 이 revision이 더하는 것(bootstrap `apply_ops_console_acl_repair`가 같은 문장을 복구한다)."""
    return [
        f"GRANT UPDATE (resolution_actor, resolution_reason) ON TABLE {SCHEMA}.ops_action "
        f'TO "{role}"'
    ]


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    role = _runtime_role()
    current = op.get_bind().exec_driver_sql("SELECT current_user").scalar_one()
    for statement in patch_sql():
        op.execute(statement)
    if role is not None and role != current:
        for statement in runtime_grant_sql(role):
            op.execute(statement)
    _boundary(_CHECK)


def _guard_0113() -> str:
    """0113이 동결한 감사 보호 함수 정의(dev10)."""
    path = next(Path(__file__).resolve().parent.glob("20261212_0113_*.py"))
    spec = importlib.util.spec_from_file_location("m0113_guard", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    guard = next(s for s in module._STORE_PATCH_SQL if "FUNCTION" in s)
    assert isinstance(guard, str)
    return guard


def downgrade() -> None:
    op.execute(
        "DELETE FROM app.ktm_cache_target_boundary_audits WHERE schema_revision = '20261218_0117'"
    )
    _boundary(_PRIOR)
    s = SCHEMA
    op.execute(_guard_0113())
    op.execute(f"ALTER TABLE {s}.ops_action DROP CONSTRAINT IF EXISTS ops_action_operator_resolution")
    op.execute(f"DROP INDEX IF EXISTS {s}.ops_action_target_idx")
    op.execute(f"ALTER TABLE {s}.ops_action DROP COLUMN IF EXISTS resolution_reason")
    op.execute(f"ALTER TABLE {s}.ops_action DROP COLUMN IF EXISTS resolution_actor")
    op.execute(f"ALTER TABLE {s}.ops_action DROP CONSTRAINT IF EXISTS ops_action_resolved_by_check")
    op.execute(
        f"ALTER TABLE {s}.ops_action ADD CONSTRAINT ops_action_resolved_by_check "
        "CHECK (resolved_by IN ('requery')) NOT VALID"
    )
