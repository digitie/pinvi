"""`ops_console` 스키마 읽기용 표 정의 — common 운영 콘솔 저장 레코드(§9.2).

DDL 정본은 common 생성기(`kortravelcommon.ops.store.store_upgrade_sql`)이고 migration `20261212_0112`가 실행한다.
여기는 조회 질의를 쓰기 위한 열 선언뿐이며 `app` 메타데이터(`app.db.base.metadata`)와 분리한다 — alembic
autogenerate 대상이 아니다.
"""

from __future__ import annotations

from sqlalchemy import (
    BigInteger,
    Boolean,
    Column,
    DateTime,
    Float,
    Integer,
    MetaData,
    SmallInteger,
    Table,
    Text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.dialects.postgresql import UUID as PgUUID

from app.core.ops_console import SCHEMA

ops_metadata = MetaData(schema=SCHEMA)

ops_call_log = Table(
    "ops_call_log",
    ops_metadata,
    Column("call_id", Text, primary_key=True),
    Column("direction", Text, nullable=False),
    Column("request_id", Text),
    Column("run_id", Text),
    Column("step_key", Text),
    Column("target", Text, nullable=False),
    Column("operation", Text),
    Column("method", Text, nullable=False),
    Column("url", Text, nullable=False),
    Column("status", SmallInteger),
    Column("result_code", Text),
    Column("duration_ms", Integer, nullable=False),
    Column("bytes_in", BigInteger),
    Column("attempt", SmallInteger, nullable=False),
    Column("error_class", Text),
    Column("started_at", DateTime(timezone=True), nullable=False),
    Column("ended_at", DateTime(timezone=True), nullable=False),
)

ops_log = Table(
    "ops_log",
    ops_metadata,
    Column("log_id", Text, primary_key=True),
    Column("at", DateTime(timezone=True), nullable=False),
    Column("level", Text, nullable=False),
    Column("logger", Text, nullable=False),
    Column("event", Text),
    Column("message", Text, nullable=False),
    Column("request_id", Text),
    Column("run_id", Text),
    Column("actor", Text),
    Column("detail", JSONB, nullable=False),
)

ops_request_log = Table(
    "ops_request_log",
    ops_metadata,
    Column("request_log_id", Text, primary_key=True),
    Column("request_id", Text, nullable=False),
    Column("at", DateTime(timezone=True), nullable=False),
    Column("method", Text, nullable=False),
    Column("route", Text, nullable=False),
    Column("status", SmallInteger, nullable=False),
    Column("duration_ms", Integer, nullable=False),
    Column("actor", Text),
    Column("client", Text),
    Column("bytes_out", BigInteger),
    Column("error_code", Text),
)

ops_action = Table(
    "ops_action",
    ops_metadata,
    Column("id", BigInteger, primary_key=True),
    Column("actor", Text, nullable=False),
    Column("action_id", PgUUID(as_uuid=False), nullable=False),
    Column("action", Text, nullable=False),
    Column("target_kind", Text, nullable=False),
    Column("target_id", Text, nullable=False),
    Column("tier", SmallInteger, nullable=False),
    Column("reason", Text),
    Column("params", JSONB, nullable=False),
    Column("dry_run", Boolean, nullable=False),
    Column("request_fingerprint", Text, nullable=False),
    Column("request_id", Text),
    Column("state", Text, nullable=False),
    Column("result", Text),
    Column("http_status", SmallInteger),
    Column("effect", JSONB),
    Column("reason_code", Text),
    Column("lease_until", DateTime(timezone=True)),
    Column("attempt", SmallInteger, nullable=False),
    Column("attempt_token", PgUUID(as_uuid=False)),
    Column("recovered_request_id", Text),
    Column("resolved_by", Text),
    Column("resolved_request_id", Text),
    # 운영자 확정(migration `20261218_0116`, common py 1.7.0 `store_patch_sql`)
    Column("resolution_actor", Text),
    Column("resolution_reason", Text),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("updated_at", DateTime(timezone=True), nullable=False),
)

# 파이프라인 표(migration `20261212_0113`) — run 요약·실패 서명·발생·경보 전달(§6.1·§8).
ops_run_summary = Table(
    "ops_run_summary",
    ops_metadata,
    Column("run_id", Text, primary_key=True),
    Column("job_key", Text, nullable=False),
    Column("status", Text, nullable=False),
    Column("trigger_kind", Text, nullable=False),
    Column("trigger_name", Text),
    Column("created_at", DateTime(timezone=True)),
    Column("started_at", DateTime(timezone=True)),
    Column("ended_at", DateTime(timezone=True)),
    Column("duration_ms", BigInteger),
    Column("attempt", Integer, nullable=False),
    Column("parent_run_id", Text),
    Column("root_run_id", Text),
    Column("signature", Text),
    Column("max_cpu_pct_per_core", Float),
    Column("max_rss_bytes", BigInteger),
    Column("updated_at", DateTime(timezone=True), nullable=False),
)

ops_failure_signature = Table(
    "ops_failure_signature",
    ops_metadata,
    Column("signature", Text, primary_key=True),
    Column("components", JSONB, nullable=False),
    Column("job_keys", ARRAY(Text), nullable=False),
    Column("first_seen_at", DateTime(timezone=True), nullable=False),
    Column("last_seen_at", DateTime(timezone=True), nullable=False),
    Column("count_total", BigInteger, nullable=False),
    Column("last_run_id", Text),
    Column("sample_message", Text),
    Column("state", Text, nullable=False),
    Column("ack_by", Text),
    Column("ack_at", DateTime(timezone=True)),
    Column("ack_memo", Text),
    Column("mute_until", DateTime(timezone=True)),
    Column("updated_at", DateTime(timezone=True), nullable=False),
)

ops_failure_occurrence = Table(
    "ops_failure_occurrence",
    ops_metadata,
    Column("run_id", Text, primary_key=True),
    Column("signature", Text, nullable=False),
    Column("job_key", Text, nullable=False),
    Column("at", DateTime(timezone=True), nullable=False),
)

ops_alert_delivery = Table(
    "ops_alert_delivery",
    ops_metadata,
    Column("signature", Text, primary_key=True),
    Column("run_id", Text, primary_key=True),
    Column("channel", Text, primary_key=True),
    Column("status", Text, nullable=False),
    Column("attempts", SmallInteger, nullable=False),
    Column("error_code", Text),
    Column("created_at", DateTime(timezone=True), nullable=False),
    Column("sent_at", DateTime(timezone=True)),
)
