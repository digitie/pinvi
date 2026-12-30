"""지도 전용 Google 로그인 자격."""

import sqlalchemy as sa

from alembic import op

revision = "20261230_0126"
down_revision = "20261229_0125"

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112' OR schema_revision = '20261212_0113' OR schema_revision = '20261216_0114' OR schema_revision = '20261217_0115' OR schema_revision = '20261218_0116' OR schema_revision = '20261218_0117' OR schema_revision = '20261223_0118' OR schema_revision = '20261223_0119' OR schema_revision = '20261223_0120' OR schema_revision = '20261227_0121' OR schema_revision = '20261227_0122' OR schema_revision = '20261228_0123' OR schema_revision = '20261228_0124' OR schema_revision = '20261229_0125')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261230_0126')"


def _boundary(check: str) -> None:
    op.drop_constraint(
        op.f("ck_ktm_ct_boundary_contract"),
        "ktm_cache_target_boundary_audits",
        schema="app",
        type_="check",
    )
    # 이전 계약으로 복귀할 때도 확정된 0126 감사 행은 그대로 둔다. 새 행에는 이전 계약을 강제한다.
    has_new_audit = (
        check == _PRIOR
        and (op.get_context().as_sql or op.get_bind()
        .exec_driver_sql(
            "SELECT EXISTS (SELECT 1 FROM app.ktm_cache_target_boundary_audits "
            "WHERE schema_revision = '20261230_0126')"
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
    op.create_table(
        "map_auth_grants",
        sa.Column("digest", sa.String(64), primary_key=True),
        sa.Column("client", sa.String(12), nullable=False),
        sa.Column("kind", sa.String(8), nullable=False),
        sa.Column("challenge", sa.String(43)),
        sa.Column("remember", sa.Boolean(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("client IN ('fuel', 'ev', 'forest', 'fuel-android')", name="client"),
        sa.CheckConstraint("kind IN ('state', 'code', 'session')", name="kind"),
        sa.CheckConstraint("(kind = 'session') = (challenge IS NULL)", name="proof"),
        schema="app",
    )
    op.create_index("ix_map_auth_grants_expires_at", "map_auth_grants", ["expires_at"], schema="app")
    _boundary(_CHECK)


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    _boundary(_PRIOR)
    op.drop_table("map_auth_grants", schema="app")
