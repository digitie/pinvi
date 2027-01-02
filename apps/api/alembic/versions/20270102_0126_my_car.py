"""내 차 연결, 차, 마지막 값."""

import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

from alembic import op

revision = "20270102_0126"
down_revision = "20261229_0125"

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112' OR schema_revision = '20261212_0113' OR schema_revision = '20261216_0114' OR schema_revision = '20261217_0115' OR schema_revision = '20261218_0116' OR schema_revision = '20261218_0117' OR schema_revision = '20261223_0118' OR schema_revision = '20261223_0119' OR schema_revision = '20261223_0120' OR schema_revision = '20261227_0121' OR schema_revision = '20261227_0122' OR schema_revision = '20261228_0123' OR schema_revision = '20261228_0124' OR schema_revision = '20261229_0125')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20270102_0126')"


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
            "WHERE schema_revision = '20270102_0126')"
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
        "car_link_states",
        sa.Column("user_id", sa.Uuid(), primary_key=True),
        sa.Column("state_hash", sa.String(64), nullable=False),
        sa.Column("handoff_hash", sa.String(64)),
        sa.Column("code_ciphertext", sa.Text()),
        sa.Column("return_to", sa.String(8), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"], ["app.users.user_id"], name=op.f("fk_car_link_states_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.UniqueConstraint("state_hash", name=op.f("uq_car_link_states_state_hash")),
        sa.CheckConstraint("return_to IN ('web', 'app')", name=op.f("ck_car_link_states_return_to")),
        schema="app",
    )
    op.create_table(
        "car_connections",
        sa.Column("user_id", sa.Uuid(), primary_key=True),
        sa.Column("connection_id", sa.Uuid(), nullable=False),
        sa.Column("access_ciphertext", sa.Text()),
        sa.Column("refresh_ciphertext", sa.Text()),
        sa.Column("access_expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("status", sa.String(16), nullable=False, server_default="active"),
        sa.Column("problem", sa.String(16)),
        sa.Column(
            "connected_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()
        ),
        sa.Column("read_started_at", sa.DateTime(timezone=True)),
        sa.Column("read_at", sa.DateTime(timezone=True)),
        sa.ForeignKeyConstraint(
            ["user_id"], ["app.users.user_id"], name=op.f("fk_car_connections_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.CheckConstraint("status IN ('active', 'expired')", name=op.f("ck_car_connections_status")),
        sa.CheckConstraint(
            "status = 'expired' OR access_ciphertext IS NOT NULL",
            name=op.f("ck_car_connections_active_token"),
        ),
        sa.CheckConstraint(
            "problem IN ('unavailable', 'consent')", name=op.f("ck_car_connections_problem")
        ),
        schema="app",
    )
    op.create_table(
        "car_vehicles",
        sa.Column(
            "vehicle_id", sa.Uuid(), primary_key=True, server_default=sa.text("gen_random_uuid()")
        ),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("car_id_ciphertext", sa.Text(), nullable=False),
        sa.Column("car_id_hash", sa.String(64), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_primary", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("fuel_type", sa.String(24)),
        sa.ForeignKeyConstraint(
            ["user_id"], ["app.car_connections.user_id"],
            name=op.f("fk_car_vehicles_user_id_car_connections"), ondelete="CASCADE",
        ),
        sa.UniqueConstraint("user_id", "car_id_hash", name=op.f("uq_car_vehicles_user_id")),
        sa.CheckConstraint(
            "kind IN ('ev', 'gas', 'hybrid', 'phev', 'hydrogen', 'unknown')",
            name=op.f("ck_car_vehicles_kind"),
        ),
        sa.CheckConstraint(
            "fuel_type IN ('gasoline', 'premium_gasoline', 'diesel', 'lpg')",
            name=op.f("ck_car_vehicles_fuel_type"),
        ),
        schema="app",
    )
    op.create_index(
        "uq_car_vehicles_primary", "car_vehicles", ["user_id"], unique=True, schema="app",
        postgresql_where=sa.text("is_primary"),
    )
    op.create_table(
        "car_readings",
        sa.Column("vehicle_id", sa.Uuid(), primary_key=True),
        sa.Column("range_km", sa.Integer()),
        sa.Column("range_at", sa.DateTime(timezone=True)),
        sa.Column("odometer_km", sa.Integer()),
        sa.Column("odometer_at", sa.DateTime(timezone=True)),
        sa.Column("battery_percent", sa.Integer()),
        sa.Column("battery_at", sa.DateTime(timezone=True)),
        sa.Column("charging", sa.String(16)),
        sa.Column("charging_at", sa.DateTime(timezone=True)),
        sa.Column("warnings", JSONB(), nullable=False, server_default=sa.text("'{}'")),
        sa.ForeignKeyConstraint(
            ["vehicle_id"], ["app.car_vehicles.vehicle_id"],
            name=op.f("fk_car_readings_vehicle_id_car_vehicles"), ondelete="CASCADE",
        ),
        schema="app",
    )
    _boundary(_CHECK)


def downgrade() -> None:
    _boundary(_PRIOR)
    op.drop_table("car_readings", schema="app")
    op.drop_table("car_vehicles", schema="app")
    op.drop_table("car_connections", schema="app")
    op.drop_table("car_link_states", schema="app")
