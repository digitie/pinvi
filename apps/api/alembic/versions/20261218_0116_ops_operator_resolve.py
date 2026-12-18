"""공용 운영 콘솔 `ops_action` 운영자 확정 — Common Python 1.7.0 `store_patch_sql`(T-223 채택).

kor-travel-common py-v1.7.0(ddee2322418d)은 결과 미상(unknown) 동작을 운영자가 확정하는
`POST {ops}/actions/{id}/resolve`와 대상별 감사 이력을 더했고, `ActionStore`가 새 열을 읽는다.
CHANGELOG가 앱에 **배포 전** `store_patch_sql(cfg)` 적용을 요구하므로 그 문장을 이 revision에 동결한다
(Weather `0064_ops_operator_resolve`·Geo `0039_ops_action_resolution`과 같은 내용).

- 열 `resolution_actor`·`resolution_reason`, `resolved_by` 허용값 `operator` 추가, 운영자 확정 모양 제약,
  대상 이력 색인 `ops_action_target_idx`, 감사 보호 함수(확정 표시 네 열을 unknown 확정에서만 바꾼다).
- runtime 역할(`PINVI_APP_DB_USER`, 있으면)은 새 두 열의 UPDATE만 더 받는다(common `_grants`와 같은 열 집합).
  bootstrap `apply_ops_console_acl_repair`가 같은 권한을 복구한다(시험이 대조).
- 정비 역할이 없으므로 `maintenance_roles`는 비어 있고 보호 함수의 정비 분기는 `(false)`다(0112·0113과 같다).

downgrade는 common py-v1.8.1 `store_patch_downgrade_sql(LEDGER)` 출력을 그대로 동결한다(실행 시 생성기를 부르지
않는다 — 적용된 migration은 바뀌지 않는다). `ops_action`을 ACCESS EXCLUSIVE로 잠근 뒤 운영자 확정 행
(`resolved_by = 'operator'`)이 하나라도 있으면 `55000`(object_not_in_prerequisite_state)으로 거절하고 아무것도 바꾸지
않는다 — 그 행의 확정 주체·사유는 0115 스키마에 담을 곳이 없고 `'requery'`로 바꾸면 감사 기록을 위조하게 된다.
운영자가 보존(백업) 여부를 정해 직접 정리한 뒤 다시 내린다. 그다음 0113 보호 함수로 되돌리고 추가 객체를 지운다.
"""

from __future__ import annotations

import os
import re
from collections.abc import Sequence

from alembic import op

revision: str = "20261218_0116"
down_revision: str | None = "20261217_0115"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112' OR schema_revision = '20261212_0113' OR schema_revision = '20261216_0114' OR schema_revision = '20261217_0115')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261218_0116')"

_ROLE_IDENTIFIER = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")


def _runtime_role() -> str | None:
    configured = os.environ.get("PINVI_APP_DB_USER")
    if configured is None or not configured.strip():
        return None
    if configured != configured.strip() or _ROLE_IDENTIFIER.fullmatch(configured) is None:
        raise RuntimeError("0116 app runtime role configuration is invalid")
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


def runtime_grant_sql(role: str) -> str:
    """runtime이 운영자 확정을 기록할 열(bootstrap `apply_ops_console_acl_repair`가 같은 문장을 복구한다)."""
    return (
        "GRANT UPDATE (resolution_actor, resolution_reason) ON TABLE ops_console.ops_action "
        f'TO "{role}"'
    )


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    role = _runtime_role()
    current = op.get_bind().exec_driver_sql("SELECT current_user").scalar_one()
    for statement in UPGRADE_SQL:
        op.execute(statement)
    if role is not None and role != current:
        op.execute(runtime_grant_sql(role))
    _boundary(_CHECK)


def downgrade() -> None:
    # 새 버전의 감사 이력이 있으면 이력을 삭제하지 않고 이전 제약 복원을 거부한다(0115와 같다).
    op.execute("SET LOCAL lock_timeout = '5s'")
    _boundary(_PRIOR)
    for statement in DOWNGRADE_SQL:
        op.execute(statement)


# common py-v1.7.0 `store_patch_sql(LedgerConfig(schema="ops_console", runtime_roles=()))` 그대로.
# runtime 권한은 위 `runtime_grant_sql`이 따로 준다(역할은 배포 환경 값이다).
UPGRADE_SQL: tuple[str, ...] = (
    """ALTER TABLE ops_console.ops_action ADD COLUMN IF NOT EXISTS resolved_by text NULL""",
    """ALTER TABLE ops_console.ops_action ADD COLUMN IF NOT EXISTS resolved_request_id text NULL""",
    """ALTER TABLE ops_console.ops_action ADD COLUMN IF NOT EXISTS resolution_actor text NULL""",
    """ALTER TABLE ops_console.ops_action ADD COLUMN IF NOT EXISTS resolution_reason text NULL""",
    """ALTER TABLE ops_console.ops_action DROP CONSTRAINT IF EXISTS ops_action_resolved_by_check""",
    """ALTER TABLE ops_console.ops_action ADD CONSTRAINT ops_action_resolved_by_check CHECK (resolved_by IN ('requery', 'operator'))""",
    """ALTER TABLE ops_console.ops_action DROP CONSTRAINT IF EXISTS ops_action_operator_resolution""",
    """ALTER TABLE ops_console.ops_action ADD CONSTRAINT ops_action_operator_resolution CHECK ((resolved_by IS NOT DISTINCT FROM 'operator') = (resolution_actor IS NOT NULL) AND (resolution_reason IS NULL OR resolved_by = 'operator'))""",
    """CREATE INDEX IF NOT EXISTS ops_action_target_idx ON ops_console.ops_action (target_kind, target_id, created_at DESC, id DESC)""",
    """CREATE OR REPLACE FUNCTION ops_console.ops_action_guard() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $fn$
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- 첫 시도의 진행 중 거절만(lease 안 — 만료된 시도는 효과가 있었을 수 있다)
    IF OLD.state = 'in_progress' AND OLD.attempt = 1 AND OLD.lease_until >= pg_catalog.now() THEN
      RETURN OLD;
    END IF;
    IF OLD.state = 'done' AND ((false) OR pg_catalog.pg_has_role(
         current_user, (SELECT c.relowner FROM pg_catalog.pg_class c WHERE c.oid = TG_RELID),
         'MEMBER')) THEN
      RETURN OLD;  -- 보존 삭제(purge_older_than)는 정비 역할만
    END IF;
    RAISE EXCEPTION 'ops_action: 완료된 감사 행은 지울 수 없다'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- 확정 표시(재조회·운영자)는 unknown → 확정 전이에서만 붙는다(위조·떼기 금지).
  IF (NEW.resolved_by IS DISTINCT FROM OLD.resolved_by
      OR NEW.resolved_request_id IS DISTINCT FROM OLD.resolved_request_id
      OR NEW.resolution_actor IS DISTINCT FROM OLD.resolution_actor
      OR NEW.resolution_reason IS DISTINCT FROM OLD.resolution_reason)
     AND NOT (OLD.state = 'done' AND OLD.result = 'unknown' AND NEW.state = 'done'
              AND NEW.result IS DISTINCT FROM 'unknown'
              AND NEW.resolved_by IN ('requery', 'operator')) THEN
    RAISE EXCEPTION 'ops_action: 확정 표시는 unknown 확정에서만 바꿀 수 있다'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- 정비 역할(표 소유자 아님)은 purge 전 lease 만료 시도를 unknown(202)으로 확정하는 것만 한다.
  IF (false) AND NOT pg_catalog.pg_has_role(current_user,
       (SELECT c.relowner FROM pg_catalog.pg_class c WHERE c.oid = TG_RELID), 'MEMBER') THEN
    IF OLD.state = 'in_progress' AND OLD.lease_until < pg_catalog.now()
       AND NEW.state = 'done' AND NEW.result = 'unknown' AND NEW.http_status = 202
       AND NEW.attempt = OLD.attempt AND NEW.attempt_token IS NOT DISTINCT FROM OLD.attempt_token
       AND NEW.effect IS NOT DISTINCT FROM OLD.effect
       AND NEW.reason_code IS NOT DISTINCT FROM OLD.reason_code THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'ops_action: 정비 역할은 만료 시도의 unknown 확정만 할 수 있다'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- 같은 시도 안의 전이(renew·완료·lease 만료 확정·같은 시도의 늦은 확정): 시도·토큰 고정
  IF NEW.attempt = OLD.attempt AND NEW.attempt_token IS NOT DISTINCT FROM OLD.attempt_token
     AND ((OLD.state = 'in_progress' AND NEW.state = 'done')
          OR (OLD.state = 'in_progress' AND NEW.state = 'in_progress'
              AND OLD.lease_until >= pg_catalog.now())  -- 만료된 lease는 되살리지 않는다
          OR (OLD.state = 'done' AND OLD.result = 'unknown' AND NEW.state = 'done')) THEN
    RETURN NEW;
  END IF;
  -- recover: unknown → 새 시도(시도 +1, 새 토큰)
  IF OLD.state = 'done' AND OLD.result = 'unknown' AND NEW.state = 'in_progress'
     AND NEW.attempt = OLD.attempt + 1
     AND NEW.attempt_token IS DISTINCT FROM OLD.attempt_token THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'ops_action: 허용되지 않는 상태 전이 % → %', OLD.state, NEW.state
    USING ERRCODE = 'insufficient_privilege';
END
$fn$""",
)

# common py-v1.8.1 `store_patch_downgrade_sql(LedgerConfig(schema="ops_console"))` 그대로(1.7.0 패치의 역연산).
# `tests/unit/test_ops_console_acl_repair.py`가 설치된 common 출력과 같은지 대조한다.
DOWNGRADE_SQL: tuple[str, ...] = (
    """LOCK TABLE ops_console.ops_action IN ACCESS EXCLUSIVE MODE""",
    """DO $guard$
BEGIN
  IF EXISTS (SELECT 1 FROM ops_console.ops_action WHERE resolved_by = 'operator') THEN
    RAISE EXCEPTION 'ops_action: 운영자 확정 행이 있어 1.7.0 패치를 되돌릴 수 없다(감사 기록 손실)'
      USING ERRCODE = 'object_not_in_prerequisite_state',
            HINT = '운영자 확정 행(resolved_by = operator)을 보존·정리한 뒤 다시 실행한다';
  END IF;
END
$guard$""",
    """CREATE OR REPLACE FUNCTION ops_console.ops_action_guard() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp AS $fn$
BEGIN
  IF TG_OP = 'DELETE' THEN
    -- 첫 시도의 진행 중 거절만(lease 안 — 만료된 시도는 효과가 있었을 수 있다)
    IF OLD.state = 'in_progress' AND OLD.attempt = 1 AND OLD.lease_until >= pg_catalog.now() THEN
      RETURN OLD;
    END IF;
    IF OLD.state = 'done' AND ((false) OR pg_catalog.pg_has_role(
         current_user, (SELECT c.relowner FROM pg_catalog.pg_class c WHERE c.oid = TG_RELID),
         'MEMBER')) THEN
      RETURN OLD;  -- 보존 삭제(purge_older_than)는 정비 역할만
    END IF;
    RAISE EXCEPTION 'ops_action: 완료된 감사 행은 지울 수 없다'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- 재조회 확정 표시는 unknown → 확정 전이에서만 붙는다(위조·떼기 금지).
  IF (NEW.resolved_by IS DISTINCT FROM OLD.resolved_by
      OR NEW.resolved_request_id IS DISTINCT FROM OLD.resolved_request_id)
     AND NOT (OLD.state = 'done' AND OLD.result = 'unknown' AND NEW.state = 'done'
              AND NEW.result IS DISTINCT FROM 'unknown' AND NEW.resolved_by = 'requery') THEN
    RAISE EXCEPTION 'ops_action: 재조회 확정 표시는 unknown 확정에서만 바꿀 수 있다'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- 정비 역할(표 소유자 아님)은 purge 전 lease 만료 시도를 unknown(202)으로 확정하는 것만 한다.
  IF (false) AND NOT pg_catalog.pg_has_role(current_user,
       (SELECT c.relowner FROM pg_catalog.pg_class c WHERE c.oid = TG_RELID), 'MEMBER') THEN
    IF OLD.state = 'in_progress' AND OLD.lease_until < pg_catalog.now()
       AND NEW.state = 'done' AND NEW.result = 'unknown' AND NEW.http_status = 202
       AND NEW.attempt = OLD.attempt AND NEW.attempt_token IS NOT DISTINCT FROM OLD.attempt_token
       AND NEW.effect IS NOT DISTINCT FROM OLD.effect
       AND NEW.reason_code IS NOT DISTINCT FROM OLD.reason_code THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'ops_action: 정비 역할은 만료 시도의 unknown 확정만 할 수 있다'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  -- 같은 시도 안의 전이(renew·완료·lease 만료 확정·같은 시도의 늦은 확정): 시도·토큰 고정
  IF NEW.attempt = OLD.attempt AND NEW.attempt_token IS NOT DISTINCT FROM OLD.attempt_token
     AND ((OLD.state = 'in_progress' AND NEW.state = 'done')
          OR (OLD.state = 'in_progress' AND NEW.state = 'in_progress'
              AND OLD.lease_until >= pg_catalog.now())  -- 만료된 lease는 되살리지 않는다
          OR (OLD.state = 'done' AND OLD.result = 'unknown' AND NEW.state = 'done')) THEN
    RETURN NEW;
  END IF;
  -- recover: unknown → 새 시도(시도 +1, 새 토큰)
  IF OLD.state = 'done' AND OLD.result = 'unknown' AND NEW.state = 'in_progress'
     AND NEW.attempt = OLD.attempt + 1
     AND NEW.attempt_token IS DISTINCT FROM OLD.attempt_token THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'ops_action: 허용되지 않는 상태 전이 % → %', OLD.state, NEW.state
    USING ERRCODE = 'insufficient_privilege';
END
$fn$""",
    """DROP INDEX IF EXISTS ops_console.ops_action_target_idx""",
    """ALTER TABLE ops_console.ops_action DROP CONSTRAINT IF EXISTS ops_action_operator_resolution""",
    """ALTER TABLE ops_console.ops_action DROP CONSTRAINT IF EXISTS ops_action_resolved_by_check""",
    """ALTER TABLE ops_console.ops_action ADD CONSTRAINT ops_action_resolved_by_check CHECK (resolved_by IN ('requery'))""",
    """ALTER TABLE ops_console.ops_action DROP COLUMN IF EXISTS resolution_reason""",
    """ALTER TABLE ops_console.ops_action DROP COLUMN IF EXISTS resolution_actor""",
)
