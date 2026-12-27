"""동행 초대 링크와 참여 요청, 링크로 가입한 동행 구분."""

import sqlalchemy as sa

from alembic import op

revision = "20261227_0122"
down_revision = "20261227_0121"

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112' OR schema_revision = '20261212_0113' OR schema_revision = '20261216_0114' OR schema_revision = '20261217_0115' OR schema_revision = '20261218_0116' OR schema_revision = '20261218_0117' OR schema_revision = '20261223_0118' OR schema_revision = '20261223_0119' OR schema_revision = '20261223_0120' OR schema_revision = '20261227_0121')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261227_0122')"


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
        "trip_companions",
        sa.Column("joined_by_link", sa.Boolean(), nullable=False, server_default=sa.false()),
        schema="app",
    )
    op.create_table(
        "trip_join_invites",
        sa.Column(
            "invite_id", sa.UUID(), primary_key=True, server_default=sa.text("gen_random_uuid()")
        ),
        sa.Column(
            "trip_id",
            sa.UUID(),
            sa.ForeignKey("app.trips.trip_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "created_by_user_id",
            sa.UUID(),
            sa.ForeignKey("app.users.user_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("email_hash", sa.String(64)),
        sa.Column("role", sa.String(16), nullable=False),
        sa.Column("mode", sa.String(8), nullable=False),
        sa.Column("max_uses", sa.Integer(), nullable=False),
        sa.Column("used_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("role IN ('viewer', 'editor')", name="role"),
        sa.CheckConstraint(
            "(mode = 'single' AND max_uses = 1) OR (mode = 'group' AND max_uses BETWEEN 2 AND 50 AND email_hash IS NULL)",
            name="mode",
        ),
        sa.CheckConstraint("used_count BETWEEN 0 AND max_uses", name="uses"),
        schema="app",
    )
    op.create_index("ix_trip_join_invites_trip_id", "trip_join_invites", ["trip_id"], schema="app")
    op.create_table(
        "trip_join_requests",
        sa.Column(
            "request_id", sa.UUID(), primary_key=True, server_default=sa.text("gen_random_uuid()")
        ),
        sa.Column(
            "invite_id",
            sa.UUID(),
            sa.ForeignKey("app.trip_join_invites.invite_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.UUID(),
            sa.ForeignKey("app.users.user_id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("resolved_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint(
            "status IN ('pending', 'approved', 'declined', 'cancelled')", name="status"
        ),
        schema="app",
    )
    op.create_index(
        "ix_trip_join_requests_invite_id", "trip_join_requests", ["invite_id"], schema="app"
    )
    op.create_index(
        "uq_trip_join_requests_pending",
        "trip_join_requests",
        ["invite_id", "user_id"],
        unique=True,
        postgresql_where=sa.text("status = 'pending'"),
        schema="app",
    )
    # 이메일 등 다른 경로로 가입한 뒤 탈퇴·제외되더라도 이전 대기 요청은 재승인할 수 없다.
    op.execute("""
        CREATE FUNCTION app.cancel_removed_member_requests() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            UPDATE app.trip_join_requests r SET status = 'cancelled', resolved_at = now()
            FROM app.trip_join_invites i
            WHERE i.trip_id = OLD.trip_id AND i.invite_id = r.invite_id
                AND r.user_id = OLD.user_id AND r.status = 'pending';
            RETURN OLD;
        END;
        $$
    """)
    op.execute("""
        CREATE TRIGGER cancel_removed_member_requests AFTER DELETE ON app.trip_companions
        FOR EACH ROW WHEN (OLD.user_id IS NOT NULL)
        EXECUTE FUNCTION app.cancel_removed_member_requests()
    """)
    _boundary(_CHECK)


def downgrade() -> None:
    _boundary(_PRIOR)
    op.execute("DROP TRIGGER cancel_removed_member_requests ON app.trip_companions")
    op.execute("DROP FUNCTION app.cancel_removed_member_requests()")
    op.drop_table("trip_join_requests", schema="app")
    op.drop_table("trip_join_invites", schema="app")
    op.drop_column("trip_companions", "joined_by_link", schema="app")
