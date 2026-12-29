"""장소 AI 질문 관리 이력."""

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from alembic import op

revision = "20261229_0125"
down_revision = "20261228_0124"

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112' OR schema_revision = '20261212_0113' OR schema_revision = '20261216_0114' OR schema_revision = '20261217_0115' OR schema_revision = '20261218_0116' OR schema_revision = '20261218_0117' OR schema_revision = '20261223_0118' OR schema_revision = '20261223_0119' OR schema_revision = '20261223_0120' OR schema_revision = '20261227_0121' OR schema_revision = '20261227_0122' OR schema_revision = '20261228_0123' OR schema_revision = '20261228_0124')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261229_0125')"


def _boundary(check: str) -> None:
    op.drop_constraint(
        op.f("ck_ktm_ct_boundary_contract"),
        "ktm_cache_target_boundary_audits",
        schema="app",
        type_="check",
    )
    # 이전 계약으로 복귀할 때도 확정된 0125 감사 행은 그대로 둔다. 새 행에는 이전 계약을 강제한다.
    has_new_audit = (
        check == _PRIOR
        and (op.get_context().as_sql or op.get_bind()
        .exec_driver_sql(
            "SELECT EXISTS (SELECT 1 FROM app.ktm_cache_target_boundary_audits "
            "WHERE schema_revision = '20261229_0125')"
        )
        .scalar_one())
    )
    op.create_check_constraint(
        op.f("ck_ktm_ct_boundary_contract"),
        "ktm_cache_target_boundary_audits",
        check,
        schema="app",
        postgresql_not_valid=has_new_audit,
    )


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.add_column("trip_day_pois", sa.Column("is_private", sa.Boolean(), nullable=True), schema="app")
    op.add_column("trip_day_pois", sa.Column("pin_consent_owner_id", sa.Uuid(), nullable=True), schema="app")
    op.create_table(
        "place_ai_question_revisions",
        sa.Column("revision", sa.Integer(), primary_key=True, autoincrement=False),
        sa.Column("scope", sa.String(), nullable=False),
        sa.Column("action", sa.String(), nullable=False),
        sa.Column("actor", sa.String(), nullable=False),
        sa.Column("reason", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("defaults_version", sa.String(), nullable=False),
        sa.Column("config", JSONB(), nullable=False),
        sa.Column("snapshot", JSONB(), nullable=False),
        schema="app",
    )
    op.create_index(
        "ix_place_ai_questions_scope", "place_ai_question_revisions",
        ["scope", "revision"], schema="app",
    )
    _boundary(_CHECK)


def downgrade() -> None:
    _boundary(_PRIOR)
    op.drop_table("place_ai_question_revisions", schema="app")
    op.drop_column("trip_day_pois", "is_private", schema="app")
    op.drop_column("trip_day_pois", "pin_consent_owner_id", schema="app")
