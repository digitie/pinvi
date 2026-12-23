"""관리자 계정을 일반 사용자와 나눈다(ADR-089).

`docs/architecture/admin-login.md` §4가 정본이다.

- `app.admin_accounts`: 관리자 계정의 사본. 계정과 비밀번호의 정본은 관리 화면 웹의 저장소이고 여기에는 ID·이름·권한·켜짐만
  둔다. 분리 전의 관리자는 **같은 ID로** `legacy` 줄을 만든다. 기록의 ID를 그대로 두므로 작업 기록의 해시 사슬이 바뀌지 않는다.
- 관리자만 쓰는 열은 외래 키가 가리키는 표만 바꾼다. 값과 열 이름은 그대로다. 이전 이미지는 옛 관리자 ID로 기록하고 그 ID가
  `legacy` 줄로 있으므로 이 구조에서 그대로 돈다. 이전 이미지가 이 뒤에 준 관리자 역할도 `trg_users_legacy_admin`이 `legacy` 줄로
  남긴다. 일반 계정의 관리자 역할은 여기서 빼지 않는다. 이전 이미지로 돌아갈 일이 없어지면 다음 migration에서 트리거를 지운다.
- 사용자와 관리자가 함께 쓰는 세 표는 관리자 열을 따로 더한다. 이미 있는 줄은 옮기지 않는다.
- `app.admin_auth_events`: 관리자 로그인·로그아웃 기록. 작업 기록(`admin_audit_log`)은 작업자 ID가 있어야 하므로 따로 둔다.
"""

from __future__ import annotations

from collections.abc import Sequence

from alembic import op

revision: str = "20261223_0118"
down_revision: str | None = "20261218_0117"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112' OR schema_revision = '20261212_0113' OR schema_revision = '20261216_0114' OR schema_revision = '20261217_0115' OR schema_revision = '20261218_0116' OR schema_revision = '20261218_0117')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261223_0118')"

#: 관리자만 쓰는 열 — (표, 열, 제약 이름, 이전 ON DELETE)
ADMIN_COLUMNS: tuple[tuple[str, str, str, str], ...] = (
    ("admin_audit_log", "actor_user_id", "fk_admin_audit_log_actor_user_id", "RESTRICT"),
    (
        "category_mappings",
        "created_by_user_id",
        "fk_category_mappings_created_by_user_id",
        "SET NULL",
    ),
    (
        "category_mappings",
        "updated_by_user_id",
        "fk_category_mappings_updated_by_user_id",
        "SET NULL",
    ),
    ("content_reports", "reviewer_user_id", "fk_content_reports_reviewer_user_id", "SET NULL"),
    (
        "curated_trip_plans",
        "created_by_admin_id",
        "fk_curated_trip_plans_created_by_admin_id",
        "RESTRICT",
    ),
    (
        "curated_trip_plans",
        "updated_by_admin_id",
        "fk_curated_trip_plans_updated_by_admin_id",
        "RESTRICT",
    ),
    ("dsr_requests", "assigned_cpo_user_id", "fk_dsr_requests_assigned_cpo_user_id", "SET NULL"),
    (
        "email_suppressions",
        "released_by_user_id",
        "fk_email_suppressions_released_by_user_id",
        "SET NULL",
    ),
    (
        "feature_suggestions",
        "reviewed_by_admin_id",
        "fk_feature_suggestions_reviewed_by_admin_id",
        "SET NULL",
    ),
    (
        "ktm_curation_cutover_backfill_receipts",
        "actor_admin_id",
        "fk_ktm_curation_cutover_backfill_receipts_actor",
        "RESTRICT",
    ),
    (
        "ktm_curation_cutover_mapping_receipts",
        "actor_admin_id",
        "fk_ktm_curation_cutover_mapping_receipts_actor",
        "RESTRICT",
    ),
    (
        "ktm_curation_import_receipts",
        "actor_admin_id",
        "fk_ktm_curation_import_receipts_actor",
        "RESTRICT",
    ),
    (
        "rate_limit_overrides",
        "created_by_user_id",
        "fk_rate_limit_overrides_created_by_user_id",
        "RESTRICT",
    ),
    (
        "rate_limit_overrides",
        "revoked_by_user_id",
        "fk_rate_limit_overrides_revoked_by_user_id",
        "SET NULL",
    ),
    ("retention_runs", "actor_user_id", "fk_retention_runs_actor_user_id", "RESTRICT"),
    (
        "retention_runs",
        "approval_revoked_by_user_id",
        "fk_retention_runs_approval_revoked_by_user_id",
        "RESTRICT",
    ),
    ("retention_runs", "approved_by_user_id", "fk_retention_runs_approved_by_user_id", "RESTRICT"),
    (
        "security_incidents",
        "assigned_cpo_user_id",
        "fk_security_incidents_assigned_cpo_user_id",
        "SET NULL",
    ),
)

#: 함께 쓰는 표 — (표, 사용자 열, 새 관리자 열, 제약 이름 뒷부분, 하나는 꼭 있어야 하는가)
SHARED_COLUMNS: tuple[tuple[str, str, str, str, bool], ...] = (
    ("curated_plan_attachments", "uploaded_by_user_id", "uploaded_by_admin_id", "uploader", True),
    ("attachment_upload_intents", "user_id", "admin_id", "uploader", True),
    ("content_moderation_actions", "actor_user_id", "actor_admin_id", "actor", False),
)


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


def _legacy_accounts_sql() -> str:
    """관리자 권한이 있거나 관리자 작업을 한 사용자. 이름과 이메일은 옮기지 않는다."""
    used = "\n".join(
        f"  UNION SELECT {column} FROM app.{table} WHERE {column} IS NOT NULL"
        for table, column, _name, _action in ADMIN_COLUMNS
    )
    return (
        "INSERT INTO app.admin_accounts (admin_id, legacy, active)\n"
        "SELECT admin_id, true, false FROM (\n"
        "  SELECT user_id AS admin_id FROM app.users\n"
        "  WHERE roles && ARRAY['admin', 'operator', 'cpo']::varchar[]\n"
        f"{used}\n) AS known"
    )


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute(
        """CREATE TABLE app.admin_accounts (
  admin_id uuid CONSTRAINT pk_admin_accounts PRIMARY KEY,
  username text,
  roles text[] NOT NULL DEFAULT '{}',
  active boolean NOT NULL,
  legacy boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  synced_at timestamptz,
  CONSTRAINT ck_admin_accounts_roles CHECK (roles <@ ARRAY['admin', 'operator', 'cpo']::text[]),
  CONSTRAINT ck_admin_accounts_legacy CHECK (
    CASE WHEN legacy THEN username IS NULL AND NOT active AND roles = '{}'::text[]
         ELSE username IS NOT NULL AND synced_at IS NOT NULL END)
)"""
    )
    # 옛 관리자를 새로 만드는 동안 관리자 작업이나 권한 부여가 끼어들지 못하게 한다.
    op.execute("LOCK TABLE app.users IN SHARE ROW EXCLUSIVE MODE")
    for table in sorted({table for table, *_ in ADMIN_COLUMNS}):
        op.execute(f"LOCK TABLE app.{table} IN SHARE ROW EXCLUSIVE MODE")
    op.execute(_legacy_accounts_sql())
    op.execute(
        """CREATE FUNCTION app.remember_legacy_admin() RETURNS trigger LANGUAGE plpgsql
SET search_path = pg_catalog AS $$
BEGIN
  INSERT INTO app.admin_accounts (admin_id, legacy, active) VALUES (NEW.user_id, true, false)
  ON CONFLICT (admin_id) DO NOTHING;
  RETURN NULL;
END $$"""
    )
    op.execute(
        "CREATE TRIGGER trg_users_legacy_admin AFTER INSERT OR UPDATE OF roles ON app.users "
        "FOR EACH ROW WHEN (NEW.roles && ARRAY['admin', 'operator', 'cpo']::varchar[]) "
        "EXECUTE FUNCTION app.remember_legacy_admin()"
    )
    for table, column, name, _action in ADMIN_COLUMNS:
        op.execute(f"ALTER TABLE app.{table} DROP CONSTRAINT {name}")
        op.execute(
            f"ALTER TABLE app.{table} ADD CONSTRAINT {name} FOREIGN KEY ({column}) "
            "REFERENCES app.admin_accounts (admin_id) ON DELETE RESTRICT"
        )
    for table, user_column, admin_column, short, required in SHARED_COLUMNS:
        op.execute(
            f"ALTER TABLE app.{table} ADD COLUMN {admin_column} uuid "
            f"CONSTRAINT fk_{table}_{admin_column} REFERENCES app.admin_accounts (admin_id) "
            "ON DELETE RESTRICT"
        )
        if required:
            op.execute(f"ALTER TABLE app.{table} ALTER COLUMN {user_column} DROP NOT NULL")
        op.execute(
            f"ALTER TABLE app.{table} ADD CONSTRAINT ck_{table}_{short} CHECK "
            f"(num_nonnulls({user_column}, {admin_column}) {'= 1' if required else '<= 1'})"
        )
    op.execute(
        """CREATE TABLE app.admin_auth_events (
  event_id bigint GENERATED ALWAYS AS IDENTITY CONSTRAINT pk_admin_auth_events PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  event_type text NOT NULL,
  outcome text NOT NULL,
  reason text,
  username text,
  admin_id uuid CONSTRAINT fk_admin_auth_events_admin_id
    REFERENCES app.admin_accounts (admin_id) ON DELETE RESTRICT,
  ip_hash text,
  user_agent text,
  CONSTRAINT ck_admin_auth_events_event_type CHECK (event_type IN ('login', 'logout')),
  CONSTRAINT ck_admin_auth_events_outcome CHECK (outcome IN ('succeeded', 'failed', 'denied'))
)"""
    )
    op.execute(
        "CREATE INDEX ix_admin_auth_events_occurred_at "
        "ON app.admin_auth_events (occurred_at DESC, event_id DESC)"
    )
    _boundary(_CHECK)


def downgrade() -> None:
    """분리 뒤의 관리자가 남긴 기록이 있으면 외래 키를 되돌릴 수 없어 멈춘다. 기록은 지우지 않는다."""
    op.execute("SET LOCAL lock_timeout = '5s'")
    _boundary(_PRIOR)
    op.execute("DROP TABLE app.admin_auth_events")
    for table, user_column, admin_column, short, required in SHARED_COLUMNS:
        op.execute(f"ALTER TABLE app.{table} DROP CONSTRAINT ck_{table}_{short}")
        if required:
            op.execute(f"ALTER TABLE app.{table} ALTER COLUMN {user_column} SET NOT NULL")
        else:
            op.execute(
                f"DO $$ BEGIN IF EXISTS (SELECT 1 FROM app.{table} WHERE {admin_column} IS NOT NULL) "
                "THEN RAISE EXCEPTION '0118 관리자 기록이 있어 되돌릴 수 없습니다'; END IF; END $$"
            )
        op.execute(f"ALTER TABLE app.{table} DROP COLUMN {admin_column}")
    for table, column, name, action in ADMIN_COLUMNS:
        op.execute(f"ALTER TABLE app.{table} DROP CONSTRAINT {name}")
        op.execute(
            f"ALTER TABLE app.{table} ADD CONSTRAINT {name} FOREIGN KEY ({column}) "
            f"REFERENCES app.users (user_id) ON DELETE {action}"
        )
    op.execute("DROP TRIGGER trg_users_legacy_admin ON app.users")
    op.execute("DROP FUNCTION app.remember_legacy_admin()")
    op.execute("DROP TABLE app.admin_accounts")
