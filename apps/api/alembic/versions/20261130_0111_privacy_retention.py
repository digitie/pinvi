"""개인정보 보존기한 파기 — 예약 실행 영수증·승인·위치 확인자료 체인 앵커(ADR-083).

- `retention_runs.trigger`(`admin`|`schedule`)·`schedule_date`: 예약 실행(API 안 worker)이 관리자 없이 남기는 영수증.
  예약 행은 `actor_user_id`가 없고 KST 날짜가 있다(CHECK). 같은 날짜의 예약 행은 하나뿐이다(부분 unique).
- `retention_runs.approved_by_user_id`·`approved_at`: 예약 dry-run 영수증을 관리자가 승인한 기록. 예약 실행은 승인
  기록이 있고 그 승인이 24시간 지난 뒤에만 실제로 지운다. 승인 상태(`approved`·`revoked`)는 예약 dry-run 행에만 쓴다(CHECK).
- `retention_runs.approval_revoked_*`: 승인 무효화(관리자 해제·스위치 내림·영수증 공백·기간 변경·범위 급증·승인자 권한
  상실)의 시각·사유·행위자. 무효가 된 승인은 `revoked`로 남고, 예약 실행은 다시 dry-run만 남겨 재승인을 기다린다.
- 예약 행의 unique는 `(schedule_date, scope)`다 — 예약 실행은 `pii`와 `location`을 따로 돌려(위치 precheck가 막혀도
  PII 법정 파기는 진행) 하루 두 행이 생길 수 있다. dry-run은 `all` 한 행.
- `location_access_log_purge_anchor`: 위치정보 이용·제공사실 확인자료를 6개월 뒤 파기하면 hash chain의 앞 고리가
  사라진다. 지운 행 가운데 **남은 행의 직전 행**과 지운 행 중 마지막 행의 `log_id`·`content_hash`만(개인정보 없음)
  남겨, 다음 append의 `prev_hash`와 확인자료 열람의 앵커 검증이 GENESIS로 되돌아가지 않게 한다. 앵커는 INSERT만
  허용한다(UPDATE·DELETE·TRUNCATE는 append-only 트리거가 막는다 — 갱신 경로는 `ON CONFLICT DO NOTHING` 추가뿐).
- `app.audit_log_append_only()`: 아카이브 DELETE를 같은 transaction의 `app.retention_location_archive_purge_allowed=on`
  **이고** 그 행이 6개월 이상 지났을 때만 연다(DB 쪽 하한). 원본 DELETE의 GUC와 다른 이름이라 원본 삭제를 연 실행이
  아카이브까지 지우지 않는다. UPDATE·TRUNCATE는 그대로 막는다. GUC는 앱 역할 세션이면 누구나 켤 수 있으므로 이 예외의
  보호 수준은 앱 역할의 DELETE 권한과 같다 — 실수 방지 장치이지 권한 경계가 아니다(SECURITY DEFINER로 좁히는 안은
  M05 봉인 토폴로지의 definer 함수 열거에 영향을 줘 보류, ADR-083).

기존 행: `trigger`는 기본값 `admin`으로 채워지고 `actor_user_id`가 이미 NOT NULL이었으므로 CHECK를 만족한다.

**downgrade 금지(forward-fix만)**: 실제로 파기한 실행(`result.destroyed_total > 0`, 관리자·예약 모두) 또는 위치 앵커 행이
생긴 DB에서는 downgrade가 거부된다.
되돌린 코드는 예약 영수증(actor 없음)을 읽지 못하고, 파기된 행은 되돌릴 수 없으며 앵커를 지우면 체인이 끊긴다.
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql as pg

from alembic import op

revision: str = "20261130_0111"
down_revision: str | None = "20261127_0110"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261130_0111')"


_APPEND_ONLY_ORIGINAL = """
CREATE OR REPLACE FUNCTION app.audit_log_append_only() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
        BEGIN
          IF TG_TABLE_SCHEMA = 'app'
             AND TG_TABLE_NAME = 'location_access_log'
             AND TG_OP = 'DELETE'
             AND current_setting('app.retention_location_delete_allowed', true) = 'on' THEN
            RETURN OLD;
          END IF;
          RAISE EXCEPTION 'audit log is append-only — % blocked', TG_OP;
        END;
        $$
"""

_APPEND_ONLY_WITH_ARCHIVE_PURGE = """
CREATE OR REPLACE FUNCTION app.audit_log_append_only() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
        BEGIN
          IF TG_TABLE_SCHEMA = 'app'
             AND TG_TABLE_NAME = 'location_access_log'
             AND TG_OP = 'DELETE'
             AND current_setting('app.retention_location_delete_allowed', true) = 'on' THEN
            RETURN OLD;
          END IF;
          IF TG_TABLE_SCHEMA = 'app'
             AND TG_TABLE_NAME = 'location_access_log_archive'
             AND TG_OP = 'DELETE'
             AND current_setting('app.retention_location_archive_purge_allowed', true) = 'on'
             AND OLD.occurred_at <= now() - interval '6 months' THEN
            RETURN OLD;
          END IF;
          RAISE EXCEPTION 'audit log is append-only — % blocked', TG_OP;
        END;
        $$
"""


_STATUS_PRIOR = (
    "(status)::text = ANY ((ARRAY['dry_run'::character varying, 'approved'::character varying, "
    "'executing'::character varying, 'completed'::character varying, 'failed'::character varying, "
    "'rolled_back'::character varying])::text[])"
)
_STATUS_WITH_REVOKED = (
    "status IN ('dry_run', 'approved', 'revoked', 'executing', 'completed', 'failed', 'rolled_back')"
)
_STATUS_CHECK = "ck_retention_runs_ck_retention_runs_status"

_ANCHOR_GUARD = """
CREATE OR REPLACE FUNCTION app.location_access_log_purge_anchor_append_only() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
        BEGIN
          RAISE EXCEPTION 'location purge anchor is append-only — % blocked', TG_OP;
        END;
        $$
"""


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


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.add_column(
        "retention_runs",
        sa.Column(
            "trigger", sa.String(length=16), nullable=False, server_default=sa.text("'admin'")
        ),
        schema="app",
    )
    op.add_column("retention_runs", sa.Column("schedule_date", sa.Date()), schema="app")
    op.add_column(
        "retention_runs",
        sa.Column(
            "approved_by_user_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey(
                "app.users.user_id",
                ondelete="RESTRICT",
                name=op.f("fk_retention_runs_approved_by_user_id"),
            ),
        ),
        schema="app",
    )
    op.add_column(
        "retention_runs",
        sa.Column("approved_at", sa.DateTime(timezone=True)),
        schema="app",
    )
    op.add_column(
        "retention_runs",
        sa.Column("approval_revoked_at", sa.DateTime(timezone=True)),
        schema="app",
    )
    op.add_column(
        "retention_runs",
        sa.Column("approval_revoked_reason", sa.String(length=32)),
        schema="app",
    )
    op.add_column(
        "retention_runs",
        sa.Column(
            "approval_revoked_by_user_id",
            pg.UUID(as_uuid=True),
            sa.ForeignKey(
                "app.users.user_id",
                ondelete="RESTRICT",
                name=op.f("fk_retention_runs_approval_revoked_by_user_id"),
            ),
        ),
        schema="app",
    )
    op.drop_constraint(op.f(_STATUS_CHECK), "retention_runs", schema="app", type_="check")
    op.create_check_constraint(
        op.f(_STATUS_CHECK), "retention_runs", _STATUS_WITH_REVOKED, schema="app"
    )
    op.alter_column("retention_runs", "actor_user_id", nullable=True, schema="app")
    op.create_check_constraint(
        op.f("ck_retention_runs_trigger"),
        "retention_runs",
        "trigger IN ('admin', 'schedule')",
        schema="app",
    )
    op.create_check_constraint(
        op.f("ck_retention_runs_trigger_actor"),
        "retention_runs",
        "(trigger = 'admin' AND actor_user_id IS NOT NULL AND schedule_date IS NULL) "
        "OR (trigger = 'schedule' AND actor_user_id IS NULL AND schedule_date IS NOT NULL)",
        schema="app",
    )
    op.create_check_constraint(
        op.f("ck_retention_runs_approval"),
        "retention_runs",
        "(status NOT IN ('approved', 'revoked') AND approved_at IS NULL "
        "AND approved_by_user_id IS NULL AND approval_revoked_at IS NULL) "
        "OR (status IN ('approved', 'revoked') AND trigger = 'schedule' AND mode = 'dry_run' "
        "AND approved_at IS NOT NULL AND approved_by_user_id IS NOT NULL "
        "AND ((status = 'approved' AND approval_revoked_at IS NULL) "
        "OR (status = 'revoked' AND approval_revoked_at IS NOT NULL "
        "AND approval_revoked_reason IS NOT NULL)))",
        schema="app",
    )
    op.create_index(
        op.f("uq_retention_runs_schedule_date"),
        "retention_runs",
        ["schedule_date", "scope"],
        unique=True,
        schema="app",
        postgresql_where=sa.text("trigger = 'schedule'"),
    )
    op.create_table(
        "location_access_log_purge_anchor",
        sa.Column("log_id", sa.BigInteger(), nullable=False),
        sa.Column("content_hash", sa.String(length=64), nullable=False),
        sa.Column("retention_run_id", pg.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "purged_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")
        ),
        sa.PrimaryKeyConstraint("log_id", name=op.f("pk_location_access_log_purge_anchor")),
        schema="app",
    )
    op.execute(_ANCHOR_GUARD)
    op.execute(
        "CREATE TRIGGER trg_location_access_log_purge_anchor_append_only "
        "BEFORE UPDATE OR DELETE ON app.location_access_log_purge_anchor "
        "FOR EACH ROW EXECUTE FUNCTION app.location_access_log_purge_anchor_append_only()"
    )
    op.execute(
        "CREATE TRIGGER trg_location_access_log_purge_anchor_truncate_append_only "
        "BEFORE TRUNCATE ON app.location_access_log_purge_anchor "
        "FOR EACH STATEMENT EXECUTE FUNCTION app.location_access_log_purge_anchor_append_only()"
    )
    op.execute(_APPEND_ONLY_WITH_ARCHIVE_PURGE)
    _boundary(_CHECK)


def downgrade() -> None:
    bind = op.get_bind()
    purged = bind.scalar(
        sa.text(
            # 실제로 파기한 실행만 센다(관리자 실행 포함) — 아무것도 지우지 않은 예약·수동 실행은 막지 않는다.
            "SELECT EXISTS (SELECT 1 FROM app.location_access_log_purge_anchor) "
            "OR EXISTS (SELECT 1 FROM app.retention_runs WHERE mode = 'execute' "
            "AND status = 'completed' AND COALESCE((result->>'destroyed_total')::int, 0) > 0)"
        )
    )
    if purged:
        raise RuntimeError(
            "20261130_0111 downgrade 거부: 예약 파기가 이미 실행됐다(되돌릴 수 없음) — forward-fix만 한다"
        )
    op.execute(
        "DELETE FROM app.ktm_cache_target_boundary_audits WHERE schema_revision = '20261130_0111'"
    )
    _boundary(_PRIOR)
    op.execute(_APPEND_ONLY_ORIGINAL)
    op.drop_table("location_access_log_purge_anchor", schema="app")
    op.execute("DROP FUNCTION IF EXISTS app.location_access_log_purge_anchor_append_only()")
    op.execute("DELETE FROM app.retention_runs WHERE trigger = 'schedule'")
    op.drop_index(
        op.f("uq_retention_runs_schedule_date"), table_name="retention_runs", schema="app"
    )
    op.drop_constraint(op.f(_STATUS_CHECK), "retention_runs", schema="app", type_="check")
    op.create_check_constraint(op.f(_STATUS_CHECK), "retention_runs", _STATUS_PRIOR, schema="app")
    for name in (
        "ck_retention_runs_approval",
        "ck_retention_runs_trigger_actor",
        "ck_retention_runs_trigger",
    ):
        op.drop_constraint(op.f(name), "retention_runs", schema="app", type_="check")
    op.alter_column("retention_runs", "actor_user_id", nullable=False, schema="app")
    op.drop_column("retention_runs", "approval_revoked_by_user_id", schema="app")
    op.drop_column("retention_runs", "approval_revoked_reason", schema="app")
    op.drop_column("retention_runs", "approval_revoked_at", schema="app")
    op.drop_column("retention_runs", "approved_at", schema="app")
    op.drop_column("retention_runs", "approved_by_user_id", schema="app")
    op.drop_column("retention_runs", "schedule_date", schema="app")
    op.drop_column("retention_runs", "trigger", schema="app")
