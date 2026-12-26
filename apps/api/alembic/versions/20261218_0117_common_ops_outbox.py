"""시스템 Telegram 알림 outbox를 common `ops_console.ops_outbox`로 옮긴다(공용화 2단계 B18).

정본은 kor-travel-common `docs/architecture/ops-outbox.md`(§2 계약·§6 채택)다. DDL은 common 생성기
`kortravelcommon.ops.outbox.outbox_upgrade_sql`이 만든 문장을 그대로 실행한다 — PinVi가 표 모양을 복사하지 않는다
(0112와 같은 방식, 지문은 `tests/unit/test_ops_outbox_migration.py`가 고정한다).

- **표**: `ops_console.ops_outbox`(채널·수신자·적재 순번·lease·전송 한도). 적재는 API 요청 transaction
  (`enqueue_user_notification`·`enqueue_admin_notification`)과 ETL(실패 sensor·보존 알림)이 하고, 전송은 API
  lifespan worker 하나가 `process_outbox`로 한다. 운영 경보(`ops_alert_delivery`)는 다른 봇
  (`KT_OPS_TELEGRAM_BOT_TOKEN`)이라 예산을 나누지 않는다(`alert_budget_index_sql` 없음, `share_alert_budget=False`).
- **옛 대기 행 이관**: `app.telegram_system_notification_outbox`의 `pending` 행을 설계 §6.3 문장으로 옮기고, 옮긴 행은
  `skipped`(경로를 알 수 없는 행은 `failed`)로 닫아 두 worker가 같은 알림을 보내지 않게 한다. 옛 표는 지우지 않는다
  (배포 중 옛 코드가 적재한 행은 새 worker가 같은 규칙으로 옮긴다 — `telegram_outbox.sweep_legacy_outbox`). 옛 표
  퇴역은 별도 cleanup migration이 한다.
- **권한**: runtime 역할(`PINVI_APP_DB_USER`, 있으면)은 common 생성기의 runtime 권한(SELECT·INSERT·상태 열 UPDATE)만
  받는다. PinVi에는 별도 정비 login이 없으므로(0112 docstring) common `purge_outbox`(정비 역할 DELETE) 대신 보존 기간을
  본문에 고정한 `SECURITY DEFINER` 함수 `purge_outbox_expired`를 runtime에 연다 — 문장은 common `purge_outbox`와 같고
  기간(본문 30일·행 90일)은 호출자가 줄일 수 없다.
- `ops_console`은 `--schema=app` 백업 밖이다. 백업 복원 뒤 아직 보내지 않은 알림은 되살아나지 않는다(0112 복원 규칙).

downgrade는 전송 worker(API)를 멈춘 뒤 실행한다. 표를 잠그고 아직 보내지 않은 알림(전송 중 lease 행 제외)을 옛 표로 되돌린 뒤
이 revision의 표·함수를 지운다. 0117 경계 감사 이력이 있으면 지우지 않고 거부한다(0114~0116과 같다).
"""

from __future__ import annotations

import os
import re
from collections.abc import Sequence

from kortravelcommon.ops.events import LedgerConfig
from kortravelcommon.ops.outbox import outbox_downgrade_sql, outbox_upgrade_sql

from alembic import op

revision: str = "20261218_0117"
down_revision: str | None = "20261218_0116"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112' OR schema_revision = '20261212_0113' OR schema_revision = '20261216_0114' OR schema_revision = '20261217_0115' OR schema_revision = '20261218_0116')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261218_0117')"

# 이 값들은 앱 코드(`app.core.ops_console`)와 같아야 한다 — 시험이 둘을 대조한다.
SCHEMA = "ops_console"
NAMESPACE_KEY = 1347980886
PAYLOAD_KEEP = "30 days"
ROW_KEEP = "90 days"

_ROLE_IDENTIFIER = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")

# 설계 §6.3 이관 문장 + 경로·분류 검사. 옮길 수 없는 행(수신자·분류 형식 위반)은 옮기지 않고 아래에서 `failed`로 닫는다.
_ROUTABLE = (
    "(payload->>'audience' = 'admin' OR payload->>'user_id' IS NOT NULL) "
    "AND category ~ '^[a-z][a-z0-9_.:-]{0,63}$'"
)
# 한 문장(한 스냅샷)으로 옮기고 닫는다 — 옛 worker가 쥔 행(`FOR UPDATE`)은 건너뛰고 새 worker의
# `sweep_legacy_outbox`가 나중에 줍는다(옮긴 뒤 옛 worker가 `sent`로 끝내 두 번 나가는 창이 없다).
_MIGRATE_PENDING = (
    f"""WITH moved AS (
  SELECT id, category, payload, attempts, scheduled_at, created_at, ({_ROUTABLE}) AS routable
  FROM app.telegram_system_notification_outbox
  WHERE status = 'pending'
  ORDER BY created_at, id
  FOR UPDATE SKIP LOCKED
), inserted AS (
  INSERT INTO {SCHEMA}.ops_outbox (channel, recipient, category, payload, attempts,
    scheduled_at, created_at)
  SELECT 'telegram',
         CASE WHEN payload->>'audience' = 'admin' THEN 'admin' ELSE 'user:' || (payload->>'user_id') END,
         category, payload, LEAST(attempts, 20), scheduled_at, created_at
  FROM moved WHERE routable
  ORDER BY created_at, id
  RETURNING 1
)
UPDATE app.telegram_system_notification_outbox AS o
SET status = CASE WHEN moved.routable THEN 'skipped' ELSE 'failed' END,
    last_error = CASE WHEN moved.routable THEN 'migrated to {SCHEMA}.ops_outbox (20261218_0117)'
                      ELSE 'unroutable payload at 20261218_0117' END
FROM moved
WHERE o.id = moved.id""",
)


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


def _purge_function_sql() -> list[str]:
    """common `purge_outbox`의 두 문장(본문 비우기 → 행 삭제)을 기간 고정 함수로 — 한 번에 batch 하나씩."""
    s = SCHEMA
    definer = "SECURITY DEFINER SET search_path = pg_catalog, pg_temp"
    return [
        f"""CREATE OR REPLACE FUNCTION {s}.purge_outbox_expired(p_batch integer)
RETURNS TABLE (purged integer, deleted integer) LANGUAGE plpgsql {definer} AS $fn$
DECLARE
  v_batch integer := LEAST(GREATEST(COALESCE(p_batch, 1), 1), 5000);
BEGIN
  UPDATE {s}.ops_outbox SET payload = '{{}}'::jsonb, payload_purged_at = pg_catalog.now()
  WHERE id IN (SELECT id FROM {s}.ops_outbox
    WHERE status <> 'pending' AND payload_purged_at IS NULL
      AND finished_at < pg_catalog.now() - interval '{PAYLOAD_KEEP}'
    ORDER BY finished_at LIMIT v_batch FOR UPDATE SKIP LOCKED);
  GET DIAGNOSTICS purged = ROW_COUNT;
  DELETE FROM {s}.ops_outbox WHERE id IN (SELECT id FROM {s}.ops_outbox
    WHERE status <> 'pending' AND finished_at < pg_catalog.now() - interval '{ROW_KEEP}'
    ORDER BY finished_at LIMIT v_batch FOR UPDATE SKIP LOCKED);
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN NEXT;
END
$fn$""",
        f"REVOKE ALL ON FUNCTION {s}.purge_outbox_expired(integer) FROM PUBLIC",
    ]


def runtime_grant_sql(role: str) -> list[str]:
    """runtime 권한 중 PinVi가 더하는 것(bootstrap `apply_ops_console_acl_repair`가 같은 문장을 복구한다)."""
    return [f'GRANT EXECUTE ON FUNCTION {SCHEMA}.purge_outbox_expired(integer) TO "{role}"']


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    role = _runtime_role()
    current = op.get_bind().exec_driver_sql("SELECT current_user").scalar_one()
    runtime_roles = (role,) if role is not None and role != current else ()
    cfg = LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA, runtime_roles=runtime_roles)
    # `ops_console`은 `--schema=app` 백업 밖이다. 0117 이전 백업을 제자리 복원하면 `app.alembic_version`만
    # 이전 revision으로 돌아가고 표는 남는다(미전송 알림 포함) — 그때는 표를 다시 만들지 않고 이어서 쓴다(0112와 같은 재실행 불변).
    exists = (
        op.get_bind()
        .exec_driver_sql(f"SELECT to_regclass('{SCHEMA}.ops_outbox') IS NOT NULL")
        .scalar_one()
    )
    for statement in ([] if exists else outbox_upgrade_sql(cfg)) + _purge_function_sql():
        op.execute(statement)
    for runtime in runtime_roles:
        for statement in runtime_grant_sql(runtime):
            op.execute(statement)
    for statement in _MIGRATE_PENDING:
        op.execute(statement)
    _boundary(_CHECK)


def downgrade() -> None:
    # 새 버전의 감사 이력이 있으면 이력을 삭제하지 않고 이전 제약 복원을 거부한다(0114~0116과 같다).
    op.execute("SET LOCAL lock_timeout = '5s'")
    _boundary(_PRIOR)
    # 전송 worker(API lifespan)를 멈춘 뒤 실행한다. 표를 잠가 되돌리는 동안 새 적재·lease를 막는다. lease가 아직 살아
    # 있는 행(전송 중)은 되돌리지 않는다(중복 발송 방지). lease가 끝난 행은 common과 같이 다시 보낼 대상으로 본다
    # (최소 한 번 전송 — common은 만료 lease 행을 다시 예약한다).
    op.execute(f"LOCK TABLE {SCHEMA}.ops_outbox IN EXCLUSIVE MODE")
    # 아직 보내지 않은 알림은 옛 worker가 이어 보내게 되돌린다(시도 수·다음 시각 유지).
    op.execute(
        f"""INSERT INTO app.telegram_system_notification_outbox
  (category, payload, status, attempts, scheduled_at, created_at)
SELECT category, payload, 'pending', attempts, scheduled_at, created_at
FROM {SCHEMA}.ops_outbox
WHERE channel = 'telegram' AND status = 'pending'
  AND (lease_id IS NULL OR scheduled_at <= pg_catalog.now())
ORDER BY seq"""
    )
    op.execute(f"DROP FUNCTION IF EXISTS {SCHEMA}.purge_outbox_expired(integer)")
    cfg = LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA)
    for statement in outbox_downgrade_sql(cfg):
        op.execute(statement)
