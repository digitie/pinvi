"""Travel preferences and push delivery."""

from alembic import op

revision = "20261228_0124"
down_revision = "20261228_0123"

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112' OR schema_revision = '20261212_0113' OR schema_revision = '20261216_0114' OR schema_revision = '20261217_0115' OR schema_revision = '20261218_0116' OR schema_revision = '20261218_0117' OR schema_revision = '20261223_0118' OR schema_revision = '20261223_0119' OR schema_revision = '20261223_0120' OR schema_revision = '20261227_0121' OR schema_revision = '20261227_0122' OR schema_revision = '20261228_0123')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261228_0124')"


def _boundary(check: str) -> None:
    op.drop_constraint(
        op.f("ck_ktm_ct_boundary_contract"),
        "ktm_cache_target_boundary_audits",
        schema="app",
        type_="check",
    )
    # 이전 계약으로 복귀할 때도 확정된 0124 감사 행은 그대로 둔다. 새 행에는 이전 계약을 강제한다.
    has_new_audit = (
        check == _PRIOR
        and op.get_bind()
        .exec_driver_sql(
            "SELECT EXISTS (SELECT 1 FROM app.ktm_cache_target_boundary_audits "
            "WHERE schema_revision = '20261228_0124')"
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
    op.execute("""
        CREATE TABLE app.push_installations (
            id UUID DEFAULT gen_random_uuid() NOT NULL,
            user_id UUID NOT NULL,
            installation_id UUID NOT NULL,
            family_id UUID,
            token_ciphertext VARCHAR,
            token_fingerprint VARCHAR,
            binding_version INTEGER DEFAULT '1' NOT NULL,
            token_version INTEGER DEFAULT '1' NOT NULL,
            preview BOOLEAN DEFAULT false NOT NULL,
            last_seen_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
            revoked_at TIMESTAMP WITH TIME ZONE,
            last_test_at TIMESTAMP WITH TIME ZONE,
            CONSTRAINT pk_push_installations PRIMARY KEY (id),
            CONSTRAINT fk_push_installations_user_id FOREIGN KEY(user_id) REFERENCES app.users (user_id) ON DELETE CASCADE,
            CONSTRAINT uq_push_installations_installation_id UNIQUE (installation_id)
        )
    """)
    op.execute("""
        CREATE INDEX ix_push_active_user ON app.push_installations (user_id) WHERE revoked_at IS NULL
    """)
    op.execute("""
        CREATE UNIQUE INDEX uq_push_active_token ON app.push_installations (token_fingerprint) WHERE revoked_at IS NULL
    """)
    op.execute("""
        CREATE TABLE app.travel_notification_preferences (
            user_id UUID NOT NULL,
            channel VARCHAR(16) NOT NULL,
            departure_days JSONB DEFAULT '[]'::jsonb NOT NULL,
            daily BOOLEAN DEFAULT false NOT NULL,
            weekly BOOLEAN DEFAULT false NOT NULL,
            weather BOOLEAN DEFAULT false NOT NULL,
            trip_created BOOLEAN DEFAULT false NOT NULL,
            trip_invitation BOOLEAN DEFAULT false NOT NULL,
            trip_join BOOLEAN DEFAULT false NOT NULL,
            send_time VARCHAR(5) DEFAULT '08:00' NOT NULL,
            weekday INTEGER DEFAULT '0' NOT NULL,
            version INTEGER DEFAULT '1' NOT NULL,
            weather_enabled_at TIMESTAMP WITH TIME ZONE,
            updated_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
            last_planned_at TIMESTAMP WITH TIME ZONE,
            CONSTRAINT pk_travel_notification_preferences PRIMARY KEY (user_id, channel),
            CONSTRAINT ck_travel_notification_preferences_channel CHECK (channel IN ('push','telegram')),
            CONSTRAINT ck_travel_notification_preferences_weekday CHECK (weekday BETWEEN 0 AND 6),
            CONSTRAINT ck_travel_notification_preferences_send_time CHECK (send_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
            CONSTRAINT fk_travel_notification_preferences_user_id FOREIGN KEY(user_id) REFERENCES app.users (user_id) ON DELETE CASCADE
        )
    """)
    op.execute("""
        CREATE TABLE app.travel_notification_occurrences (
            id UUID DEFAULT gen_random_uuid() NOT NULL,
            user_id UUID NOT NULL,
            occurrence_key VARCHAR(240) NOT NULL,
            kind VARCHAR(48) NOT NULL,
            trip_id UUID,
            day_index INTEGER,
            target_date DATE,
            payload JSONB DEFAULT '{}'::jsonb NOT NULL,
            expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
            CONSTRAINT pk_travel_notification_occurrences PRIMARY KEY (id),
            CONSTRAINT uq_travel_notification_occurrences_user_id_occurrence_key UNIQUE (user_id, occurrence_key),
            CONSTRAINT fk_travel_notification_occurrences_user_id FOREIGN KEY(user_id) REFERENCES app.users (user_id) ON DELETE CASCADE
        )
    """)
    op.execute("""
        CREATE INDEX ix_travel_occurrence_history ON app.travel_notification_occurrences (user_id, created_at, id)
    """)
    op.execute("""
        CREATE TABLE app.push_deliveries (
            id UUID DEFAULT gen_random_uuid() NOT NULL,
            occurrence_id UUID NOT NULL,
            installation_id UUID NOT NULL,
            binding_version INTEGER NOT NULL,
            consent_version INTEGER,
            status VARCHAR(16) DEFAULT 'pending' NOT NULL,
            attempts INTEGER DEFAULT '0' NOT NULL,
            lease_id UUID,
            provider_message_id VARCHAR,
            error_code VARCHAR(64),
            next_attempt_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
            lease_until TIMESTAMP WITH TIME ZONE,
            sent_at TIMESTAMP WITH TIME ZONE,
            created_at TIMESTAMP WITH TIME ZONE DEFAULT now() NOT NULL,
            CONSTRAINT pk_push_deliveries PRIMARY KEY (id),
            CONSTRAINT uq_push_deliveries_occurrence_id_installation_id UNIQUE (occurrence_id, installation_id),
            CONSTRAINT fk_push_deliveries_occurrence_id FOREIGN KEY(occurrence_id) REFERENCES app.travel_notification_occurrences (id) ON DELETE CASCADE,
            CONSTRAINT fk_push_deliveries_installation_id FOREIGN KEY(installation_id) REFERENCES app.push_installations (id) ON DELETE CASCADE
        )
    """)
    op.execute("""
        CREATE INDEX ix_push_deliveries_installation_id ON app.push_deliveries (installation_id)
    """)
    op.execute("""
        CREATE INDEX ix_push_due ON app.push_deliveries (next_attempt_at) WHERE status = 'pending'
    """)
    op.execute("""
        CREATE INDEX ix_push_lease ON app.push_deliveries (lease_until) WHERE lease_until IS NOT NULL
    """)
    _boundary(_CHECK)


def downgrade() -> None:
    _boundary(_PRIOR)
    op.drop_table("push_deliveries", schema="app")
    op.drop_table("travel_notification_occurrences", schema="app")
    op.drop_table("travel_notification_preferences", schema="app")
    op.drop_table("push_installations", schema="app")
