"""여행에 새로 저장한 Map 장소별 조사 요청. 기존 여행은 일괄 등록하지 않는다."""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261217_0115"
down_revision: str | None = "20261216_0114"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112' OR schema_revision = '20261212_0113' OR schema_revision = '20261216_0114')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261217_0115')"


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
        "poi_research_requests",
        sa.Column("feature_id", sa.String(200), primary_key=True),
        sa.Column("state", sa.String(12), nullable=False, server_default="pending"),
        sa.Column("attempts", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("next_attempt_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("claim_id", sa.UUID()),
        sa.CheckConstraint("state IN ('pending', 'accepted', 'failed')", name="state"),
        schema="app",
    )
    op.create_index(
        "ix_poi_research_due", "poi_research_requests", ["next_attempt_at", "feature_id"],
        schema="app", postgresql_where=sa.text("state = 'pending'"),
    )
    _boundary(_CHECK)


def downgrade() -> None:
    # 새 버전의 감사 이력이 있으면 이력을 삭제하지 않고 이전 제약 복원을 거부한다.
    _boundary(_PRIOR)
    op.drop_table("poi_research_requests", schema="app")
