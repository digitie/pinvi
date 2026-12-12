"""공용 운영 콘솔(common ops console) 파이프라인 표 — run 요약·실패 서명·경보 전달(T-OPS-CONSOLE).

정본은 kor-travel-common `docs/architecture/ops-console.md` §6.1(브리지 산출)·§8(실패 서명)·§11(보존)이다.
common py 0.1.0.dev8의 DDL 생성기에는 이 표들이 아직 없어 PinVi가 설계 §8 열 그대로 만든다(common이 생성기를
내면 그 문장으로 바꾸는 migration을 따로 둔다 — 열 이름은 설계와 같게 맞춰 둔다).

- `ops_run_summary`: 브리지 `on_run_finished`가 run 종료 때 upsert(카탈로그 7일 통계·job 상세 소요·트리거 분포 원천).
  `max_cpu_pct_per_core`·`max_rss_bytes`는 procstat 수집기(§7.2)가 없는 동안 NULL이다.
- `ops_failure_signature`·`ops_failure_occurrence`: §8 서명 묶음과 발생 run. `state`는 저장 상태(open·acked·resolved)이고
  `muted`는 `mute_until > now()`로 읽을 때 계산한다(시각이 지나면 저절로 풀린다 — 되돌리는 쓰기가 없다).
- `ops_alert_delivery`: 경보 전달 기록(§8, UNIQUE(signature, run_id, channel)). 운영 Telegram 비밀이 없으면
  `disabled`로 남긴다(설계 §2.3 `delivery` domain의 `disabled`).
- **권한**: runtime 역할(`PINVI_APP_DB_USER`, 있으면)은 네 표에 SELECT·INSERT·UPDATE만 받는다. DELETE는 없다 —
  보존 삭제는 기간을 본문에 고정한 `SECURITY DEFINER` 함수 `purge_pipeline_expired`로만 한다(0112와 같은 방식,
  runtime이 보존 기간 전의 행을 지울 수 없다).
- 보존(§11): run 요약·발생·전달 90일, 서명은 마지막 발생 뒤 180일.

downgrade는 이 revision의 표·함수만 지운다(관측 데이터).
"""

from __future__ import annotations

import os
import re
from collections.abc import Sequence

from alembic import op

revision: str = "20261212_0113"
down_revision: str | None = "20261212_0112"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261212_0113')"

SCHEMA = "ops_console"
TABLES = (
    "ops_run_summary",
    "ops_failure_signature",
    "ops_failure_occurrence",
    "ops_alert_delivery",
)
RETENTION = {
    # 표: (시각 열, 보존, 삭제 키) — common 설계 §11 기본값
    "ops_run_summary": ("updated_at", "90 days", "run_id"),
    "ops_failure_occurrence": ("at", "90 days", "run_id"),
    "ops_alert_delivery": ("created_at", "90 days", "signature, run_id, channel"),
    "ops_failure_signature": ("last_seen_at", "180 days", "signature"),
}

_ROLE_IDENTIFIER = re.compile(r"^[a-z_][a-z0-9_]{0,62}$")
_CODE = "'^[A-Z][A-Z0-9_]{0,63}$'"


def _runtime_role() -> str | None:
    configured = os.environ.get("PINVI_APP_DB_USER")
    if configured is None or not configured.strip():
        return None
    if configured != configured.strip() or _ROLE_IDENTIFIER.fullmatch(configured) is None:
        raise RuntimeError("0113 app runtime role configuration is invalid")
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


def _table_sql() -> list[str]:
    s = SCHEMA
    return [
        f"""CREATE TABLE {s}.ops_run_summary (
  run_id               text        PRIMARY KEY,
  job_key              text        NOT NULL,
  status               text        NOT NULL CHECK (status IN ('SUCCESS', 'FAILURE', 'CANCELED')),
  trigger_kind         text        NOT NULL
                       CHECK (trigger_kind IN ('schedule', 'sensor', 'manual', 'reexecution', 'backfill')),
  trigger_name         text        NULL,
  created_at           timestamptz NULL,
  started_at           timestamptz NULL,
  ended_at             timestamptz NULL,
  duration_ms          bigint      NULL CHECK (duration_ms IS NULL OR duration_ms >= 0),
  attempt              integer     NOT NULL DEFAULT 1 CHECK (attempt >= 1),
  parent_run_id        text        NULL,
  root_run_id          text        NULL,
  signature            text        NULL,
  max_cpu_pct_per_core real        NULL,
  max_rss_bytes        bigint      NULL,
  updated_at           timestamptz NOT NULL DEFAULT now()
)""",
        f"CREATE INDEX ops_run_summary_job_ended_idx ON {s}.ops_run_summary (job_key, ended_at DESC)",
        f"CREATE INDEX ops_run_summary_updated_idx ON {s}.ops_run_summary (updated_at)",
        f"""CREATE TABLE {s}.ops_failure_signature (
  signature      text        PRIMARY KEY,
  components     jsonb       NOT NULL,
  job_keys       text[]      NOT NULL DEFAULT '{{}}',
  first_seen_at  timestamptz NOT NULL,
  last_seen_at   timestamptz NOT NULL,
  count_total    bigint      NOT NULL DEFAULT 0 CHECK (count_total >= 0),
  last_run_id    text        NULL,
  sample_message text        NULL CHECK (sample_message IS NULL OR length(sample_message) <= 300),
  state          text        NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'acked', 'resolved')),
  ack_by         text        NULL,
  ack_at         timestamptz NULL,
  ack_memo       text        NULL CHECK (ack_memo IS NULL OR length(ack_memo) <= 500),
  mute_until     timestamptz NULL,
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ops_failure_signature_ack_shape CHECK (state <> 'acked' OR ack_at IS NOT NULL)
)""",
        f"CREATE INDEX ops_failure_signature_last_seen_idx ON {s}.ops_failure_signature "
        "(last_seen_at DESC, signature DESC)",
        f"CREATE INDEX ops_failure_signature_job_keys_idx ON {s}.ops_failure_signature "
        "USING gin (job_keys)",
        f"""CREATE TABLE {s}.ops_failure_occurrence (
  run_id    text        PRIMARY KEY,
  signature text        NOT NULL REFERENCES {s}.ops_failure_signature (signature) ON DELETE CASCADE,
  job_key   text        NOT NULL,
  at        timestamptz NOT NULL
)""",
        f"CREATE INDEX ops_failure_occurrence_signature_idx ON {s}.ops_failure_occurrence "
        "(signature, at DESC)",
        f"CREATE INDEX ops_failure_occurrence_at_idx ON {s}.ops_failure_occurrence (at)",
        f"""CREATE TABLE {s}.ops_alert_delivery (
  signature  text        NOT NULL REFERENCES {s}.ops_failure_signature (signature) ON DELETE CASCADE,
  run_id     text        NOT NULL,
  channel    text        NOT NULL,
  status     text        NOT NULL
             CHECK (status IN ('pending', 'sent', 'failed', 'suppressed', 'disabled')),
  attempts   smallint    NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  error_code text        NULL CHECK (error_code IS NULL OR error_code ~ {_CODE}),
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at    timestamptz NULL,
  PRIMARY KEY (signature, run_id, channel)
)""",
        f"CREATE INDEX ops_alert_delivery_signature_idx ON {s}.ops_alert_delivery "
        "(signature, created_at DESC)",
        f"CREATE INDEX ops_alert_delivery_created_idx ON {s}.ops_alert_delivery (created_at)",
    ]


def _purge_function_sql() -> list[str]:
    s = SCHEMA
    definer = "SECURITY DEFINER SET search_path = pg_catalog, pg_temp"
    branches = []
    for table, (column, keep, key) in RETENTION.items():
        branches.append(  # 식별자·기간은 이 모듈의 상수뿐이다(입력 없음).
            f"""  DELETE FROM {s}.{table} WHERE ({key}) IN (
    SELECT {key} FROM {s}.{table}
    WHERE {column} < pg_catalog.now() - interval '{keep}'
    ORDER BY {column} LIMIT v_batch);
  GET DIAGNOSTICS v_n = ROW_COUNT;
  tbl := '{table}'; deleted := v_n; RETURN NEXT;"""  # noqa: S608
        )
    body = "\n".join(branches)
    return [
        # 보존 기간이 지난 행만 지운다(기간은 본문 상수 — 호출자가 줄일 수 없다). 표마다 한 batch.
        f"""CREATE FUNCTION {s}.purge_pipeline_expired(p_batch integer)
RETURNS TABLE (tbl text, deleted integer) LANGUAGE plpgsql {definer} AS $fn$
DECLARE
  v_batch integer := LEAST(GREATEST(COALESCE(p_batch, 1), 1), 5000);
  v_n integer;
BEGIN
{body}
END
$fn$""",
        f"REVOKE ALL ON FUNCTION {s}.purge_pipeline_expired(integer) FROM PUBLIC",
    ]


def runtime_grant_sql(role: str) -> list[str]:
    """runtime 권한(bootstrap `apply_ops_console_acl_repair`가 같은 문장을 복구한다 — 시험이 대조)."""
    tables = ", ".join(f"{SCHEMA}.{t}" for t in TABLES)
    return [
        f'GRANT SELECT, INSERT, UPDATE ON TABLE {tables} TO "{role}"',
        f'GRANT EXECUTE ON FUNCTION {SCHEMA}.purge_pipeline_expired(integer) TO "{role}"',
    ]


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    role = _runtime_role()
    current = op.get_bind().exec_driver_sql("SELECT current_user").scalar_one()
    runtime_roles = (role,) if role is not None and role != current else ()
    for statement in _table_sql() + _purge_function_sql():
        op.execute(statement)
    for table in TABLES:
        op.execute(f"REVOKE ALL ON TABLE {SCHEMA}.{table} FROM PUBLIC")
    for runtime in runtime_roles:
        for statement in runtime_grant_sql(runtime):
            op.execute(statement)
    _boundary(_CHECK)


def downgrade() -> None:
    op.execute(
        "DELETE FROM app.ktm_cache_target_boundary_audits WHERE schema_revision = '20261212_0113'"
    )
    _boundary(_PRIOR)
    op.execute(f"DROP FUNCTION IF EXISTS {SCHEMA}.purge_pipeline_expired(integer)")
    for table in ("ops_alert_delivery", "ops_failure_occurrence", "ops_failure_signature"):
        op.execute(f"DROP TABLE IF EXISTS {SCHEMA}.{table}")
    op.execute(f"DROP TABLE IF EXISTS {SCHEMA}.ops_run_summary")
