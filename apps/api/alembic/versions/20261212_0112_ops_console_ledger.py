"""공용 운영 콘솔(common ops console) 원장·저장 레코드 — `ops_console` 스키마(T-OPS-CONSOLE).

정본은 kor-travel-common `docs/architecture/ops-console.md`(§5.7 원장, §9.2 저장 레코드, §11 보존)와
ADR-022·023이다. DDL은 common 생성기(`kortravelcommon.ops.events.ledger_upgrade_sql`·
`kortravelcommon.ops.store.store_upgrade_sql`)가 만든 문장을 그대로 실행한다 — PinVi가 표 모양을 복사하지 않는다.

- **스키마 `ops_console`**: 기존 `ops` 스키마는 M05 봉인 객체(anchor·hotswap receipt)의 자리라 섞지 않는다.
  `app` 스키마 밖이라 M05 catalog fingerprint·`--schema=app` 백업 범위에 들지 않는다 — 이 표들은 운영
  관측(재개 창 24시간·로그 14일·요청 7일·호출 30일·동작 감사 400일)이고 DB 복원 때 함께 되살리지 않는다.
- **권한**: 원장 소유 역할 = 이 migration 역할(app schema owner). runtime 역할(`PINVI_APP_DB_USER`, 있으면)은
  common 생성기의 runtime 권한만 받는다 — `emit_event` EXECUTE·원장/watermark SELECT·ticket claim·브리지 상태,
  `ops_action` 상태 전이 열 UPDATE·로그 세 표 INSERT/SELECT. pending·txmark·`ops_event` 직접 쓰기와 sequence는 없다.
- **보존 삭제**: common은 정비 역할(`maintenance_roles`)에 DELETE를 주지만 PinVi는 별도 정비 login이 없다(역할
  생성은 DB 관리자 몫). 대신 보존 기간을 **함수 본문에 고정한** `SECURITY DEFINER` 함수 둘을 runtime에 연다 —
  runtime이 부를 수 있는 것은 "보존 기간이 지난 행 삭제"뿐이라 감사 행을 앞당겨 지울 수 없다.
  `ops_event`는 seq 기준(watermark 먼저 commit → 나눠 삭제, §5.7)만 쓴다.
- runtime 역할이 설정되지 않은 단일 역할 환경(로컬·CI)은 소유 역할이 모든 일을 한다.
- **`app.api_call_log` 퇴역**: 아웃바운드 호출 기록은 `ops_console.ops_call_log`가 대신한다(같은 사실 두 곳 금지,
  §9.2). 옛 행은 옮기지 않는다 — 보존 기간이 없던 손실 허용 관측이고 열 의미(provider·endpoint·latency)가 새
  기록(target·url·duration·request/run 상관)과 1:1이 아니다. MCP 호출을 이 표에 적던 경로는 인바운드 요청 로그로 옮겼다.

downgrade는 `ops_console` 스키마를 통째로 지우고(관측 데이터만 있다) 빈 `app.api_call_log`를 되살린다.
"""

from __future__ import annotations

import os
import re
from collections.abc import Sequence

from kortravelcommon.ops.events import LedgerConfig, ledger_upgrade_sql
from kortravelcommon.ops.store import store_upgrade_sql

from alembic import op

revision: str = "20261212_0112"
down_revision: str | None = "20261130_0111"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261212_0112')"

# 이 값들은 앱 코드(`app.core.ops_console`)와 같아야 한다 — 시험이 둘을 대조한다.
SCHEMA = "ops_console"
NAMESPACE_KEY = 1347980886  # 0x50494E56 'PINV' — 원장·브리지 advisory 키의 앱 네임스페이스
RETENTION = {
    # 표: (시각 열, 보존) — common 설계 §11 기본값
    "ops_log": ("at", "14 days"),
    "ops_request_log": ("at", "7 days"),
    "ops_call_log": ("started_at", "30 days"),
    "ops_action": ("created_at", "400 days"),
}
LEDGER_KEEP = "24 hours"

_ROLE_IDENTIFIER = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")


def _runtime_role() -> str | None:
    configured = os.environ.get("PINVI_APP_DB_USER")
    if configured is None or not configured.strip():
        return None
    if configured != configured.strip() or _ROLE_IDENTIFIER.fullmatch(configured) is None:
        raise RuntimeError("0112 app runtime role configuration is invalid")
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
    s = SCHEMA
    definer = "SECURITY DEFINER SET search_path = pg_catalog, pg_temp"
    branches = []
    for table, (column, keep) in RETENTION.items():
        extra = " AND t.state = 'done'" if table == "ops_action" else ""
        key = "id" if table == "ops_action" else _pk(table)
        branches.append(  # 식별자·기간은 이 모듈의 상수뿐이다(입력 없음).
            f"""  WITH doomed AS (
    SELECT t.{key} FROM {s}.{table} t
    WHERE t.{column} < pg_catalog.now() - interval '{keep}'{extra}
    ORDER BY t.{column} LIMIT v_batch)
  DELETE FROM {s}.{table} d USING doomed WHERE d.{key} = doomed.{key};
  GET DIAGNOSTICS v_n = ROW_COUNT;
  tbl := '{table}'; deleted := v_n; RETURN NEXT;"""  # noqa: S608
        )
    body = "\n".join(branches)
    return [
        # 보존 기간이 지난 행만 지운다(기간은 본문 상수 — 호출자가 줄일 수 없다). 표마다 한 batch.
        f"""CREATE FUNCTION {s}.purge_expired(p_batch integer)
RETURNS TABLE (tbl text, deleted integer) LANGUAGE plpgsql {definer} AS $fn$
DECLARE
  v_batch integer := LEAST(GREATEST(COALESCE(p_batch, 1), 1), 5000);
  v_n integer;
BEGIN
{body}
END
$fn$""",
        # 원장 watermark를 24시간 보존으로 올린다(이 transaction을 commit한 뒤 delete_purged로 나눠 지운다).
        f"""CREATE FUNCTION {s}.advance_ledger_watermark() RETURNS bigint
LANGUAGE sql {definer} AS $fn$
  SELECT {s}.ops_event_advance_watermark(interval '{LEDGER_KEEP}')
$fn$""",
        f"REVOKE ALL ON FUNCTION {s}.purge_expired(integer) FROM PUBLIC",
        f"REVOKE ALL ON FUNCTION {s}.advance_ledger_watermark() FROM PUBLIC",
    ]


def _pk(table: str) -> str:
    return {"ops_log": "log_id", "ops_request_log": "request_log_id", "ops_call_log": "call_id"}[
        table
    ]


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    role = _runtime_role()
    bind = op.get_bind()
    current = bind.exec_driver_sql("SELECT current_user").scalar_one()
    runtime_roles = (role,) if role is not None and role != current else ()
    cfg = LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA, runtime_roles=runtime_roles)

    # `ops_console`은 `--schema=app` 백업 밖이다. 0112 이전 백업을 제자리 복원하면 alembic은 0111인데 스키마는
    # 남아 있어 CREATE가 실패한다 — 이 revision을 적용하는 시점의 `ops_console`은 정의상 버려도 되는 관측
    # 데이터이므로 지우고 다시 만든다(재실행 가능).
    op.execute(f"DROP SCHEMA IF EXISTS {SCHEMA} CASCADE")
    op.execute(f"CREATE SCHEMA {SCHEMA}")
    op.execute(f"REVOKE ALL ON SCHEMA {SCHEMA} FROM PUBLIC")
    for statement in ledger_upgrade_sql(cfg) + store_upgrade_sql(cfg) + _purge_function_sql():
        op.execute(statement)
    for runtime in runtime_roles:
        op.execute(
            f"GRANT EXECUTE ON FUNCTION {SCHEMA}.purge_expired(integer), "
            f"{SCHEMA}.advance_ledger_watermark(), "
            f'{SCHEMA}.ops_event_delete_purged(integer) TO "{runtime}"'
        )
    # 새 DB 복원 뒤 `stamp 20261130_0111 && upgrade head`로 ops_console을 다시 만들 때 이미 없을 수 있다.
    op.execute("DROP TABLE IF EXISTS app.api_call_log")
    _boundary(_CHECK)


_API_CALL_LOG_RESTORE = (
    """CREATE TABLE app.api_call_log (
    log_id bigint NOT NULL,
    provider character varying(64) NOT NULL,
    endpoint text NOT NULL,
    status_code integer,
    latency_ms integer,
    error_class character varying(64),
    error_message text,
    request_id uuid,
    occurred_at timestamp with time zone DEFAULT now() NOT NULL
)""",
    "CREATE SEQUENCE app.api_call_log_log_id_seq START WITH 1 INCREMENT BY 1 NO MINVALUE "
    "NO MAXVALUE CACHE 1",
    "ALTER SEQUENCE app.api_call_log_log_id_seq OWNED BY app.api_call_log.log_id",
    "ALTER TABLE ONLY app.api_call_log ALTER COLUMN log_id SET DEFAULT "
    "nextval('app.api_call_log_log_id_seq'::regclass)",
    "ALTER TABLE ONLY app.api_call_log ADD CONSTRAINT pk_api_call_log PRIMARY KEY (log_id)",
    "CREATE INDEX ix_api_call_log_occurred ON app.api_call_log USING brin (occurred_at)",
    "CREATE INDEX ix_api_call_log_provider_time ON app.api_call_log USING btree "
    "(provider, occurred_at DESC)",
)


def downgrade() -> None:
    op.execute(
        "DELETE FROM app.ktm_cache_target_boundary_audits WHERE schema_revision = '20261212_0112'"
    )
    _boundary(_PRIOR)
    for statement in _API_CALL_LOG_RESTORE:
        op.execute(statement)
    op.execute(f"DROP SCHEMA IF EXISTS {SCHEMA} CASCADE")
