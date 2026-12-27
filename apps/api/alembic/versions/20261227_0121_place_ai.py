"""Canonical AI place queue, audit history and monthly reservations."""

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from alembic import op

revision = "20261227_0121"
down_revision = "20261223_0120"

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112' OR schema_revision = '20261212_0113' OR schema_revision = '20261216_0114' OR schema_revision = '20261217_0115' OR schema_revision = '20261218_0116' OR schema_revision = '20261218_0117' OR schema_revision = '20261223_0118' OR schema_revision = '20261223_0119' OR schema_revision = '20261223_0120')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261227_0121')"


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
    op.create_table(
        "place_ai",
        sa.Column("feature_id", sa.String(), primary_key=True),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("address", sa.String(), nullable=False),
        sa.Column("revision", sa.Integer(), nullable=False),
        sa.Column("hidden", sa.Boolean(), nullable=False),
        sa.Column("data", JSONB()),
        sa.Column("candidate", JSONB()),
        sa.Column("policy", JSONB(), nullable=False),
        sa.Column("job", JSONB()),
        sa.Column("due", sa.DateTime(timezone=True)),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("error", sa.String()),
        schema="app",
    )
    op.create_table(
        "place_ai_revisions",
        sa.Column("feature_id", sa.String(), primary_key=True),
        sa.Column("revision", sa.Integer(), primary_key=True),
        sa.Column("action", sa.String(), nullable=False),
        sa.Column("actor", sa.String()),
        sa.Column("reason", sa.String(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("snapshot", JSONB(), nullable=False),
        schema="app",
    )
    op.create_table(
        "place_ai_budget",
        sa.Column("month", sa.String(), primary_key=True),
        sa.Column("calls", sa.Integer(), nullable=False),
        schema="app",
    )
    op.create_index("ix_place_ai_due", "place_ai", ["due", "feature_id"], schema="app")
    _boundary(_CHECK)


def downgrade() -> None:
    _boundary(_PRIOR)
    op.drop_table("place_ai_budget", schema="app")
    op.drop_table("place_ai_revisions", schema="app")
    op.drop_table("place_ai", schema="app")
