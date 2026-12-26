"""수집 화면의 표 — 저장한 주기, 실행별 부하, 실시간 보기 표시(common `docs/runbooks/dagster-adoption.md` §23).

열과 제약은 common `schedule_settings_table`·`collection_load_tables`의 출력을 그대로 얼렸다. 시험이 설치된 common과 견준다.

- `dagster_schedule_settings`: PinVi는 화면에서 주기를 바꾸지 않으므로 늘 비어 있다. runtime 역할은 읽기만 한다.
- `collection_run_load`: ETL code server가 실행 중 5초마다 자원 사용량을 적고 API가 읽는다.
- `collection_run_load_watch`: 실시간 화면을 보는 동안만 자세히 재라는 표시 한 줄. API가 쓰고 ETL이 읽는다.
- 권한: API와 ETL은 같은 runtime 역할(`PINVI_APP_DB_USER`)로 접속한다. `ops_console`에는 자동 권한이 없어 여기서 직접 준다.
  DELETE는 주지 않는다. 오래된 기록은 기간을 본문에 고정한 `purge_collection_loads`로만 지운다(0113과 같다).
- 보존: 90일, job마다 최근 2,000회(common 기본값).

이전 이미지는 세 표를 읽거나 쓰지 않는다. downgrade는 이 revision의 표와 함수만 지운다(관측 데이터).
"""

from __future__ import annotations

import os
import re
from collections.abc import Sequence

from alembic import op

revision: str = "20261223_0120"
down_revision: str | None = "20261223_0119"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112' OR schema_revision = '20261212_0113' OR schema_revision = '20261216_0114' OR schema_revision = '20261217_0115' OR schema_revision = '20261218_0116' OR schema_revision = '20261218_0117' OR schema_revision = '20261223_0118' OR schema_revision = '20261223_0119')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261223_0120')"

SCHEMA = "ops_console"
TABLES = ("dagster_schedule_settings", "collection_run_load", "collection_run_load_watch")
KEEP_DAYS = 90
KEEP_RUNS_PER_JOB = 2000

_ROLE_IDENTIFIER = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")

# `ops_console`은 `--schema=app` 백업 밖이다. 이전 백업을 제자리 복원하면 표가 남아 있을 수 있어 있으면 이어서 쓴다.
TABLE_SQL = (
    f"""CREATE TABLE IF NOT EXISTS {SCHEMA}.dagster_schedule_settings (
  schedule_name VARCHAR(200) NOT NULL,
  cron VARCHAR(120),
  base_cron VARCHAR(500) NOT NULL,
  revision INTEGER NOT NULL,
  applied_cron VARCHAR(500),
  applied_revision INTEGER,
  applied_at TIMESTAMP WITH TIME ZONE,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
  updated_by VARCHAR(200) NOT NULL,
  reason VARCHAR(500) NOT NULL,
  PRIMARY KEY (schedule_name),
  CONSTRAINT dagster_schedule_settings_revision_check CHECK (revision >= 1),
  CONSTRAINT dagster_schedule_settings_applied_revision_check CHECK (applied_revision IS NULL OR applied_revision <= revision),
  CONSTRAINT dagster_schedule_settings_applied_shape_check CHECK ((applied_revision IS NULL) = (applied_at IS NULL) AND (applied_revision IS NULL) = (applied_cron IS NULL))
)""",
    f"""CREATE TABLE IF NOT EXISTS {SCHEMA}.collection_run_load (
  run_id VARCHAR(36) NOT NULL,
  job_name VARCHAR(200) NOT NULL,
  started_at TIMESTAMP WITH TIME ZONE NOT NULL,
  sampled_at TIMESTAMP WITH TIME ZONE NOT NULL,
  finished BOOLEAN NOT NULL,
  samples INTEGER NOT NULL,
  cpu_seconds DOUBLE PRECISION NOT NULL,
  peak_rss_bytes BIGINT NOT NULL,
  read_bytes BIGINT NOT NULL,
  write_bytes BIGINT NOT NULL,
  db_active_seconds DOUBLE PRECISION NOT NULL,
  db_lock_seconds DOUBLE PRECISION NOT NULL,
  db_read_bytes BIGINT NOT NULL,
  db_wal_bytes BIGINT NOT NULL,
  now_cpu_cores DOUBLE PRECISION NOT NULL,
  now_rss_bytes BIGINT NOT NULL,
  now_read_per_second DOUBLE PRECISION NOT NULL,
  now_write_per_second DOUBLE PRECISION NOT NULL,
  now_db_sessions INTEGER NOT NULL,
  now_db_active INTEGER NOT NULL,
  now_db_waiting INTEGER NOT NULL,
  PRIMARY KEY (run_id)
)""",
    f"CREATE INDEX IF NOT EXISTS collection_run_load_job_idx ON {SCHEMA}.collection_run_load (job_name, started_at)",
    f"CREATE INDEX IF NOT EXISTS collection_run_load_started_idx ON {SCHEMA}.collection_run_load (started_at)",
    f"""CREATE TABLE IF NOT EXISTS {SCHEMA}.collection_run_load_watch (
  id SMALLINT NOT NULL,
  until TIMESTAMP WITH TIME ZONE NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT collection_run_load_watch_one_row_check CHECK (id = 1)
)""",
)

_PURGE_SQL = f"""CREATE OR REPLACE FUNCTION {SCHEMA}.purge_collection_loads(p_batch integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $fn$
DECLARE
  v_batch integer := LEAST(GREATEST(COALESCE(p_batch, 1), 1), 5000);
  v_n integer;
BEGIN
  DELETE FROM {SCHEMA}.collection_run_load WHERE run_id IN (
    SELECT ranked.run_id FROM (
      SELECT run_id, started_at,
             row_number() OVER (PARTITION BY job_name ORDER BY started_at DESC) AS position
      FROM {SCHEMA}.collection_run_load) AS ranked
    WHERE ranked.started_at < pg_catalog.now() - interval '{KEEP_DAYS} days'
       OR ranked.position > {KEEP_RUNS_PER_JOB}
    LIMIT v_batch);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END
$fn$"""  # noqa: S608 - 식별자와 기간은 이 모듈의 상수뿐이다.


def _runtime_role() -> str | None:
    configured = os.environ.get("PINVI_APP_DB_USER")
    if configured is None or not configured.strip():
        return None
    if configured != configured.strip() or _ROLE_IDENTIFIER.fullmatch(configured) is None:
        raise RuntimeError("0120 app runtime role configuration is invalid")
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


def runtime_grant_sql(role: str) -> list[str]:
    """runtime 권한(bootstrap `apply_ops_console_acl_repair`가 같은 문장을 복구한다 — 시험이 대조)."""
    return [
        f'GRANT SELECT ON TABLE {SCHEMA}.dagster_schedule_settings TO "{role}"',
        f"GRANT SELECT, INSERT, UPDATE ON TABLE {SCHEMA}.collection_run_load, "
        f'{SCHEMA}.collection_run_load_watch TO "{role}"',
        f'GRANT EXECUTE ON FUNCTION {SCHEMA}.purge_collection_loads(integer) TO "{role}"',
    ]


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    role = _runtime_role()
    current = op.get_bind().exec_driver_sql("SELECT current_user").scalar_one()
    for statement in (*TABLE_SQL, _PURGE_SQL):
        op.execute(statement)
    for table in TABLES:
        op.execute(f"REVOKE ALL ON TABLE {SCHEMA}.{table} FROM PUBLIC")
    op.execute(f"REVOKE ALL ON FUNCTION {SCHEMA}.purge_collection_loads(integer) FROM PUBLIC")
    if role is not None and role != current:
        for statement in runtime_grant_sql(role):
            op.execute(statement)
    _boundary(_CHECK)


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    # 새 버전의 감사 이력이 있으면 이력을 삭제하지 않고 이전 제약 복원을 거부한다(0114~0119와 같다).
    _boundary(_PRIOR)
    op.execute(f"DROP FUNCTION IF EXISTS {SCHEMA}.purge_collection_loads(integer)")
    for table in reversed(TABLES):
        op.execute(f"DROP TABLE IF EXISTS {SCHEMA}.{table}")
