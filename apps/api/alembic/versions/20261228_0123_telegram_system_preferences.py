"""여행 생성·동행 초대 Telegram 알림의 수신 설정을 분리한다."""

import sqlalchemy as sa

from alembic import op

revision = "20261228_0123"
down_revision = "20261227_0122"

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112' OR schema_revision = '20261212_0113' OR schema_revision = '20261216_0114' OR schema_revision = '20261217_0115' OR schema_revision = '20261218_0116' OR schema_revision = '20261218_0117' OR schema_revision = '20261223_0118' OR schema_revision = '20261223_0119' OR schema_revision = '20261223_0120' OR schema_revision = '20261227_0121' OR schema_revision = '20261227_0122')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261228_0123')"


def _boundary(check: str) -> None:
    op.drop_constraint(
        op.f("ck_ktm_ct_boundary_contract"),
        "ktm_cache_target_boundary_audits",
        schema="app",
        type_="check",
    )
    # 이전 계약으로 복귀할 때도 확정된 0123 감사 행은 그대로 둔다. 새 행에는 이전 계약을 강제한다.
    has_new_audit = (
        check == _PRIOR
        and op.get_bind()
        .exec_driver_sql(
            "SELECT EXISTS (SELECT 1 FROM app.ktm_cache_target_boundary_audits "
            "WHERE schema_revision = '20261228_0123')"
        )
        .scalar_one()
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
    # 기존 행과 이전 버전에서 추가하는 행 모두 종전 발송 정책을 유지한다.
    op.add_column(
        "telegram_notification_preferences",
        sa.Column("trip_created_enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        schema="app",
    )
    op.add_column(
        "telegram_notification_preferences",
        sa.Column(
            "companion_invited_enabled", sa.Boolean(), nullable=False, server_default=sa.true()
        ),
        schema="app",
    )
    # 이전 워커는 수신 거부와 기본 대상 검증을 모른다. 예약과 발송 직전 갱신의
    # UPDATE RETURNING에서 해당 행을 제외해 새 워커가 처리할 수 있도록 남긴다.
    op.execute("""
        CREATE FUNCTION app.block_legacy_telegram_lease() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
            RETURN NULL;
        END;
        $$
    """)
    op.execute("""
        CREATE TRIGGER block_legacy_telegram_lease
        BEFORE UPDATE OF lease_id, scheduled_at ON ops_console.ops_outbox
        FOR EACH ROW WHEN (
            NEW.channel = 'telegram' AND NEW.recipient LIKE 'user:%'
            AND NEW.lease_id IS NOT NULL
            AND current_setting('pinvi.telegram_delivery_policy', true) IS DISTINCT FROM '0123'
        )
        EXECUTE FUNCTION app.block_legacy_telegram_lease()
    """)
    _boundary(_CHECK)


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("DROP TRIGGER block_legacy_telegram_lease ON ops_console.ops_outbox")
    op.execute("DROP FUNCTION app.block_legacy_telegram_lease()")
    _boundary(_PRIOR)
    op.drop_column("telegram_notification_preferences", "companion_invited_enabled", schema="app")
    op.drop_column("telegram_notification_preferences", "trip_created_enabled", schema="app")
