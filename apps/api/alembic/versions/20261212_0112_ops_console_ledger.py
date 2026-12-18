"""공용 운영 콘솔(common ops console) 원장·저장 레코드 — `ops_console` 스키마(T-OPS-CONSOLE).

정본은 kor-travel-common `docs/architecture/ops-console.md`(§5.7 원장, §9.2 저장 레코드, §11 보존)와
ADR-022·023이다. DDL은 common 생성기(`kortravelcommon.ops.events.ledger_upgrade_sql`·
`kortravelcommon.ops.store.store_upgrade_sql`)가 만든 문장이다. 처음에는 실행 시점에 설치된 생성기를 불렀지만,
common을 올리면 새 DB와 이미 0112를 적용한 DB의 모양이 갈라지므로 common py 1.6.0(04c7ea3, dev10 f874eaf와 같은
출력) 문장을 `_FROZEN_DDL`로 동결했다(T-223 common 1.7.0 채택). 이후 모양 변경은 새 revision(0113·0116의
`store_patch_sql`)이 맡는다.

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


# common py 1.6.0 `ledger_upgrade_sql(cfg) + store_upgrade_sql(cfg)` 출력(동결). cfg는
# `LedgerConfig(namespace_key=NAMESPACE_KEY, schema=SCHEMA, runtime_roles=(runtime,))`이고 runtime 역할 이름은
# `pinvi_runtime_role_placeholder` 자리표시자다. runtime 역할이 없으면 자리표시자가 든 GRANT만 빠진다(생성기와 같다).
_RUNTIME_PLACEHOLDER = "pinvi_runtime_role_placeholder"
_FROZEN_DDL: tuple[str, ...] = (
    """CREATE TABLE ops_console.ops_event (
  seq        bigint      PRIMARY KEY,
  topic      text        NOT NULL,
  key        text        NOT NULL,
  kind       text        NOT NULL,
  data       jsonb       NOT NULL,
  data_ref   text        NULL,
  dedupe_key text        NULL,
  created_at timestamptz NOT NULL,
  CONSTRAINT ops_event_dedupe_key_key UNIQUE (dedupe_key),
  CONSTRAINT ops_event_data_size CHECK (octet_length(data::text) <= 65536)
)""",
    """CREATE INDEX ops_event_topic_seq_idx ON ops_console.ops_event (topic, seq)""",
    """CREATE SEQUENCE ops_console.ops_event_seq AS bigint MINVALUE 1 START 1 CACHE 1 NO CYCLE""",
    """CREATE TABLE ops_console.ops_event_watermark (
  id             smallint PRIMARY KEY CHECK (id = 1),
  purged_through bigint   NOT NULL CHECK (purged_through >= 0),
  ledger_id      uuid     NOT NULL
)""",
    """INSERT INTO ops_console.ops_event_watermark (id, purged_through, ledger_id) VALUES (1, 0, gen_random_uuid())""",
    """CREATE TABLE ops_console.ops_event_pending (
  txid       bigint NOT NULL,
  ord        bigint GENERATED ALWAYS AS IDENTITY,
  topic      text   NOT NULL,
  key        text   NOT NULL,
  kind       text   NOT NULL,
  data       jsonb  NOT NULL,
  data_ref   text   NULL,
  dedupe_key text   NULL,
  PRIMARY KEY (txid, ord)
) WITH (autovacuum_vacuum_scale_factor = 0.0, autovacuum_vacuum_threshold = 500, autovacuum_vacuum_cost_limit = 2000, autovacuum_vacuum_cost_delay = 0)""",
    """CREATE TABLE ops_console.ops_event_txmark (
  txid          bigint   PRIMARY KEY,
  requeue_count smallint NOT NULL DEFAULT 0
) WITH (autovacuum_vacuum_scale_factor = 0.0, autovacuum_vacuum_threshold = 500, autovacuum_vacuum_cost_limit = 2000, autovacuum_vacuum_cost_delay = 0)""",
    """CREATE TABLE ops_console.ops_live_ticket_claim (
  nonce_sha256 bytea       PRIMARY KEY,
  expires_at   timestamptz NOT NULL
)""",
    """CREATE INDEX ops_live_ticket_claim_expires_idx ON ops_console.ops_live_ticket_claim (expires_at)""",
    """CREATE TABLE ops_console.ops_bridge_state (
  id                 smallint    PRIMARY KEY CHECK (id = 1),
  epoch              bigint      NOT NULL DEFAULT 0,
  leader             text        NULL,
  runs_updated_after double precision NULL,
  updated_at         timestamptz NOT NULL DEFAULT now()
)""",
    """INSERT INTO ops_console.ops_bridge_state (id) VALUES (1)""",
    """CREATE TABLE ops_console.ops_bridge_run (
  run_id      text             PRIMARY KEY,
  job_key     text             NOT NULL,
  status      text             NOT NULL,
  update_time double precision NULL,
  log_cursor  text             NULL,
  finished    boolean          NOT NULL DEFAULT false,
  updated_at  timestamptz      NOT NULL DEFAULT now()
)""",
    """CREATE INDEX ops_bridge_run_open_idx ON ops_console.ops_bridge_run (run_id) WHERE NOT finished""",
    """CREATE FUNCTION ops_console.emit_event(
  p_topic text, p_key text, p_kind text, p_data jsonb,
  p_dedupe_key text DEFAULT NULL, p_data_ref text DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $fn$
DECLARE
  v_txid bigint := pg_catalog.pg_current_xact_id()::text::bigint;
  v_bytes integer;
  v_data jsonb := p_data;
BEGIN
  IF p_topic IS NULL OR p_key IS NULL OR p_kind IS NULL OR p_data IS NULL THEN
    RAISE EXCEPTION 'emit_event: topic·key·kind·data는 null일 수 없습니다'
      USING ERRCODE = 'null_value_not_allowed';
  END IF;
  v_bytes := pg_catalog.octet_length(p_data::text);
  IF v_bytes > 65536 THEN
    v_data := pg_catalog.jsonb_build_object('truncated', true, 'bytes', v_bytes);
  END IF;
  INSERT INTO ops_console.ops_event_pending (txid, topic, key, kind, data, data_ref, dedupe_key)
  VALUES (v_txid, p_topic, p_key, p_kind, v_data, p_data_ref, p_dedupe_key);
  INSERT INTO ops_console.ops_event_txmark (txid) VALUES (v_txid) ON CONFLICT (txid) DO NOTHING;
END
$fn$""",
    """CREATE FUNCTION ops_console.ops_event_apply() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $fn$
DECLARE
  v_constraint text;
  r record;
BEGIN
  -- 두 번 자신을 deferred 줄 맨 뒤로 미룬다: 한 번만 미루는 다른 deferred trigger가 먼저 끝난다.
  IF NEW.requeue_count < 2 THEN
    UPDATE ops_console.ops_event_txmark SET requeue_count = requeue_count + 1 WHERE txid = NEW.txid;
    RETURN NULL;
  END IF;
  PERFORM pg_catalog.set_config('lock_timeout', '30s', true);
  PERFORM pg_catalog.set_config('synchronous_commit', 'on', true);
  PERFORM pg_catalog.pg_advisory_xact_lock(1347980886, 1);
  IF pg_catalog.current_setting('transaction_isolation') = 'read committed' THEN
    INSERT INTO ops_console.ops_event (seq, topic, key, kind, data, data_ref, dedupe_key, created_at)
    SELECT pg_catalog.nextval('ops_console.ops_event_seq'), q.topic, q.key, q.kind, q.data, q.data_ref,
           q.dedupe_key, pg_catalog.clock_timestamp()
    FROM (SELECT p.topic, p.key, p.kind, p.data, p.data_ref, p.dedupe_key
          FROM ops_console.ops_event_pending p WHERE p.txid = NEW.txid ORDER BY p.ord) q
    ON CONFLICT (dedupe_key) DO NOTHING;
  ELSE
    BEGIN
      INSERT INTO ops_console.ops_event (seq, topic, key, kind, data, data_ref, dedupe_key, created_at)
      SELECT pg_catalog.nextval('ops_console.ops_event_seq'), q.topic, q.key, q.kind, q.data, q.data_ref,
             q.dedupe_key, pg_catalog.clock_timestamp()
      FROM (SELECT p.topic, p.key, p.kind, p.data, p.data_ref, p.dedupe_key
            FROM ops_console.ops_event_pending p
            WHERE p.txid = NEW.txid
              AND (p.dedupe_key IS NULL OR NOT EXISTS (
                     SELECT 1 FROM ops_console.ops_event e WHERE e.dedupe_key = p.dedupe_key))
            ORDER BY p.ord) q;
    EXCEPTION WHEN unique_violation THEN
      GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
      IF v_constraint IS DISTINCT FROM 'ops_event_dedupe_key_key' THEN
        RAISE;
      END IF;
      -- 드문 fallback: 내 snapshot에 안 보이는 commit된 충돌. 행 단위로 다시 넣는다.
      FOR r IN SELECT p.topic, p.key, p.kind, p.data, p.data_ref, p.dedupe_key
               FROM ops_console.ops_event_pending p WHERE p.txid = NEW.txid ORDER BY p.ord LOOP
        BEGIN
          INSERT INTO ops_console.ops_event (seq, topic, key, kind, data, data_ref, dedupe_key, created_at)
          VALUES (pg_catalog.nextval('ops_console.ops_event_seq'), r.topic, r.key, r.kind, r.data,
                  r.data_ref, r.dedupe_key, pg_catalog.clock_timestamp());
        EXCEPTION WHEN unique_violation THEN
          GET STACKED DIAGNOSTICS v_constraint = CONSTRAINT_NAME;
          IF v_constraint IS DISTINCT FROM 'ops_event_dedupe_key_key' THEN
            RAISE;
          END IF;
        END;
      END LOOP;
    END;
  END IF;
  DELETE FROM ops_console.ops_event_pending WHERE txid = NEW.txid;
  DELETE FROM ops_console.ops_event_txmark WHERE txid = NEW.txid;
  RETURN NULL;
END
$fn$""",
    """CREATE CONSTRAINT TRIGGER ops_event_txmark_apply
  AFTER INSERT OR UPDATE ON ops_console.ops_event_txmark
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION ops_console.ops_event_apply()""",
    """CREATE FUNCTION ops_console.ops_event_advance_watermark(p_keep interval) RETURNS bigint
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $fn$
DECLARE
  v_w bigint;
  v_now bigint;
BEGIN
  -- 보존 하한 1시간: runtime 역할이 음수·0 보존으로 원장 전체를 지우지 못하게 한다.
  SELECT pg_catalog.max(seq) INTO v_w FROM ops_console.ops_event
  WHERE created_at < pg_catalog.now() - GREATEST(p_keep, interval '1 hour');
  UPDATE ops_console.ops_event_watermark
     SET purged_through = GREATEST(purged_through, COALESCE(v_w, 0))
   WHERE id = 1
  RETURNING purged_through INTO v_now;
  RETURN v_now;
END
$fn$""",
    """CREATE FUNCTION ops_console.ops_event_delete_purged(p_batch integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $fn$
DECLARE
  v_n integer;
BEGIN
  DELETE FROM ops_console.ops_event WHERE seq IN (
    SELECT e.seq FROM ops_console.ops_event e
    WHERE e.seq <= (SELECT w.purged_through FROM ops_console.ops_event_watermark w WHERE w.id = 1)
    ORDER BY e.seq LIMIT GREATEST(p_batch, 1));
  GET DIAGNOSTICS v_n = ROW_COUNT;
  RETURN v_n;
END
$fn$""",
    """REVOKE ALL ON TABLE ops_console.ops_event FROM PUBLIC""",
    """REVOKE ALL ON TABLE ops_console.ops_event_watermark FROM PUBLIC""",
    """REVOKE ALL ON TABLE ops_console.ops_event_pending FROM PUBLIC""",
    """REVOKE ALL ON TABLE ops_console.ops_event_txmark FROM PUBLIC""",
    """REVOKE ALL ON TABLE ops_console.ops_live_ticket_claim FROM PUBLIC""",
    """REVOKE ALL ON TABLE ops_console.ops_bridge_state FROM PUBLIC""",
    """REVOKE ALL ON TABLE ops_console.ops_bridge_run FROM PUBLIC""",
    """REVOKE ALL ON SEQUENCE ops_console.ops_event_seq FROM PUBLIC""",
    """REVOKE ALL ON FUNCTION ops_console.emit_event(text, text, text, jsonb, text, text) FROM PUBLIC""",
    """REVOKE ALL ON FUNCTION ops_console.ops_event_apply() FROM PUBLIC""",
    """REVOKE ALL ON FUNCTION ops_console.ops_event_advance_watermark(interval) FROM PUBLIC""",
    """REVOKE ALL ON FUNCTION ops_console.ops_event_delete_purged(integer) FROM PUBLIC""",
    'GRANT USAGE ON SCHEMA ops_console TO "pinvi_runtime_role_placeholder"',
    'GRANT SELECT ON TABLE ops_console.ops_event, ops_console.ops_event_watermark TO "pinvi_runtime_role_placeholder"',
    'GRANT EXECUTE ON FUNCTION ops_console.emit_event(text, text, text, jsonb, text, text) TO "pinvi_runtime_role_placeholder"',
    'GRANT SELECT, INSERT, DELETE ON TABLE ops_console.ops_live_ticket_claim TO "pinvi_runtime_role_placeholder"',
    'GRANT SELECT, UPDATE ON TABLE ops_console.ops_bridge_state TO "pinvi_runtime_role_placeholder"',
    'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE ops_console.ops_bridge_run TO "pinvi_runtime_role_placeholder"',
    """CREATE TABLE ops_console.ops_action (
  id                  bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor               text        NOT NULL,
  action_id           uuid        NOT NULL,
  action              text        NOT NULL,
  target_kind         text        NOT NULL,
  target_id           text        NOT NULL,
  tier                smallint    NOT NULL CHECK (tier BETWEEN 0 AND 3),
  reason              text        NULL,
  params              jsonb       NOT NULL DEFAULT '{}'::jsonb,
  dry_run             boolean     NOT NULL DEFAULT false,
  request_fingerprint text        NOT NULL,
  request_id          text        NULL,
  state               text        NOT NULL CHECK (state IN ('in_progress', 'done')),
  result              text        NULL
                      CHECK (result IN ('accepted', 'unchanged', 'blocked', 'unknown')),
  http_status         smallint    NULL,
  effect              jsonb       NULL,
  reason_code         text        NULL,
  lease_until         timestamptz NULL,
  attempt             smallint    NOT NULL DEFAULT 1 CHECK (attempt >= 1),
  attempt_token       uuid        NULL,
  recovered_request_id text       NULL,
  resolved_by         text        NULL CHECK (resolved_by IN ('requery')),
  resolved_request_id text        NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ops_action_actor_key UNIQUE (actor, action_id),
  CONSTRAINT ops_action_done_has_result CHECK (state <> 'done' OR result IS NOT NULL),
  CONSTRAINT ops_action_in_progress_shape CHECK (
    state <> 'in_progress'
    OR (result IS NULL AND lease_until IS NOT NULL AND attempt_token IS NOT NULL)),
  CONSTRAINT ops_action_http_status CHECK (http_status IS NULL OR http_status BETWEEN 200 AND 599)
)""",
    """CREATE INDEX ops_action_created_idx ON ops_console.ops_action (created_at)""",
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
    """CREATE TRIGGER ops_action_guard BEFORE UPDATE OR DELETE ON ops_console.ops_action
  FOR EACH ROW EXECUTE FUNCTION ops_console.ops_action_guard()""",
    """CREATE INDEX ops_action_request_idx ON ops_console.ops_action (request_id) WHERE request_id IS NOT NULL""",
    """CREATE TABLE ops_console.ops_log (
  log_id     text        PRIMARY KEY,
  at         timestamptz NOT NULL,
  level      text        NOT NULL
             CHECK (level IN ('DEBUG', 'INFO', 'WARNING', 'ERROR', 'CRITICAL')),
  logger     text        NOT NULL,
  event      text        NULL,
  message    text        NOT NULL,
  request_id text        NULL,
  run_id     text        NULL,
  actor      text        NULL,
  detail     jsonb       NOT NULL DEFAULT '{}'::jsonb
)""",
    """CREATE INDEX ops_log_at_idx ON ops_console.ops_log (at)""",
    """CREATE INDEX ops_log_request_idx ON ops_console.ops_log (request_id) WHERE request_id IS NOT NULL""",
    """CREATE TABLE ops_console.ops_request_log (
  request_log_id text     PRIMARY KEY,
  request_id  text        NOT NULL,
  at          timestamptz NOT NULL,
  method      text        NOT NULL,
  route       text        NOT NULL,
  status      smallint    NOT NULL,
  duration_ms integer     NOT NULL CHECK (duration_ms >= 0),
  actor       text        NULL,
  client      text        NULL,
  bytes_out   bigint      NULL,
  error_code  text        NULL
)""",
    """CREATE INDEX ops_request_log_at_idx ON ops_console.ops_request_log (at)""",
    """CREATE INDEX ops_request_log_request_idx ON ops_console.ops_request_log (request_id)""",
    """CREATE TABLE ops_console.ops_call_log (
  call_id     text        PRIMARY KEY,
  direction   text        NOT NULL CHECK (direction IN ('outbound', 'inbound')),
  request_id  text        NULL,
  run_id      text        NULL,
  step_key    text        NULL,
  target      text        NOT NULL,
  operation   text        NULL,
  method      text        NOT NULL,
  url         text        NOT NULL,
  status      smallint    NULL,
  result_code text        NULL,
  duration_ms integer     NOT NULL CHECK (duration_ms >= 0),
  bytes_in    bigint      NULL,
  attempt     smallint    NOT NULL DEFAULT 1,
  error_class text        NULL,
  started_at  timestamptz NOT NULL,
  ended_at    timestamptz NOT NULL
)""",
    """CREATE INDEX ops_call_log_started_idx ON ops_console.ops_call_log (started_at)""",
    """CREATE INDEX ops_call_log_request_idx ON ops_console.ops_call_log (request_id) WHERE request_id IS NOT NULL""",
    """CREATE INDEX ops_call_log_run_idx ON ops_console.ops_call_log (run_id, step_key) WHERE run_id IS NOT NULL""",
    """REVOKE ALL ON TABLE ops_console.ops_action FROM PUBLIC""",
    """REVOKE ALL ON TABLE ops_console.ops_log FROM PUBLIC""",
    """REVOKE ALL ON TABLE ops_console.ops_request_log FROM PUBLIC""",
    """REVOKE ALL ON TABLE ops_console.ops_call_log FROM PUBLIC""",
    'GRANT USAGE ON SCHEMA ops_console TO "pinvi_runtime_role_placeholder"',
    'GRANT SELECT, INSERT, DELETE ON TABLE ops_console.ops_action TO "pinvi_runtime_role_placeholder"',
    'GRANT UPDATE (state, result, http_status, effect, reason_code, lease_until, attempt, attempt_token, recovered_request_id, resolved_by, resolved_request_id, updated_at) ON TABLE ops_console.ops_action TO "pinvi_runtime_role_placeholder"',
    'GRANT SELECT, INSERT ON TABLE ops_console.ops_log, ops_console.ops_request_log, ops_console.ops_call_log TO "pinvi_runtime_role_placeholder"',
)


def frozen_ddl(runtime_roles: tuple[str, ...]) -> list[str]:
    """동결 DDL을 runtime 역할로 채운다(역할이 없으면 그 역할의 GRANT를 뺀다)."""
    statements: list[str] = []
    for statement in _FROZEN_DDL:
        if _RUNTIME_PLACEHOLDER not in statement:
            statements.append(statement)
            continue
        statements.extend(statement.replace(_RUNTIME_PLACEHOLDER, role) for role in runtime_roles)
    return statements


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

    # `ops_console`은 `--schema=app` 백업 밖이다. 0112 이전 백업을 제자리 복원하면 alembic은 0111인데 스키마는
    # 남아 있어 CREATE가 실패한다 — 이 revision을 적용하는 시점의 `ops_console`은 정의상 버려도 되는 관측
    # 데이터이므로 지우고 다시 만든다(재실행 가능).
    op.execute(f"DROP SCHEMA IF EXISTS {SCHEMA} CASCADE")
    op.execute(f"CREATE SCHEMA {SCHEMA}")
    op.execute(f"REVOKE ALL ON SCHEMA {SCHEMA} FROM PUBLIC")
    for statement in frozen_ddl(runtime_roles) + _purge_function_sql():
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
