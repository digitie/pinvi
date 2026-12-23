"""추천 여행 가져오기가 forest의 추천 명단도 읽는다(T-FOREST-CURATION-IMPORT, ADR-088).

숲·산 장소는 Map의 추천 명단에서 빠지고 forest의 같은 명단에 남는다. 가져오기는 Map 항목에 forest 항목을 더한다. Map이 준 값(항목 수,
해시, ETag)은 받은 그대로 두고, forest에서 읽은 것은 두 열에 따로 적는다.

- `source_forest_items_hash`: 가져올 때 읽은 forest 명단의 해시. forest를 읽지 않았거나 forest에 없는 명단이면 비어 있다.
- `source_forest_item_count`: 그 가운데 Map에 없어 더한 항목 수. 가져온 장소의 수는 Map 항목 수와 이 수의 합이다.

영수증 보호 함수는 두 열도 바꾸지 못하게 하고, 항목 수를 그 합과 견준다. 기존 행은 0과 NULL이라 뜻이 그대로다.

downgrade: forest 항목이 든 영수증이 있으면 거부한다. 되돌리면 항목 수가 맞지 않는 영수증이 된다.
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "20261223_0119"
down_revision: str | None = "20261223_0118"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_PRIOR = "contract_version = 'pinvi-cache-target-final-boundary/v1' AND status = 'succeeded' AND (schema_revision = '20260824_0101' OR schema_revision = '20260917_0102' OR schema_revision = '20261105_0103' OR schema_revision = '20261105_0104' OR schema_revision = '20261105_0105' OR schema_revision = '20261106_0106' OR schema_revision = '20261107_0107' OR schema_revision = '20261116_0108' OR schema_revision = '20261117_0109' OR schema_revision = '20261127_0110' OR schema_revision = '20261130_0111' OR schema_revision = '20261212_0112' OR schema_revision = '20261212_0113' OR schema_revision = '20261216_0114' OR schema_revision = '20261217_0115' OR schema_revision = '20261218_0116' OR schema_revision = '20261218_0117' OR schema_revision = '20261223_0118')"
_CHECK = _PRIOR[:-1] + " OR schema_revision = '20261223_0119')"

_TABLES = (
    ("curated_trip_plans", "ck_curated_trip_plans_forest_items"),
    ("ktm_curation_import_receipts", "ck_ktm_curation_import_receipts_forest_items"),
)
_FOREST_ITEMS = (
    "source_forest_item_count BETWEEN 0 AND 2000 AND "
    "(source_forest_items_hash IS NULL OR source_forest_items_hash ~ '^[0-9a-f]{64}$') AND "
    "(source_forest_item_count = 0 OR source_forest_items_hash IS NOT NULL)"
)

# 0100 기준 스키마의 함수에 forest 두 열을 더했다. 빈 값을 넣으면 0100의 함수가 된다.
_GUARD = """CREATE OR REPLACE FUNCTION "app"."guard_ktm_curation_import_receipt"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'pg_catalog'
    AS $$
DECLARE
    v_item_count bigint;
BEGIN
    IF TG_OP IN ('DELETE', 'TRUNCATE') THEN
        RAISE EXCEPTION 'curation import receipt is append-only' USING ERRCODE = '55000';
    END IF;

    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'pending'
           OR NEW.result_plan_id IS NOT NULL
           OR NEW.response_status IS NOT NULL
           OR NEW.response_body IS NOT NULL
           OR NEW.completed_at IS NOT NULL
        THEN
            RAISE EXCEPTION 'curation import receipt must start pending' USING ERRCODE = '55000';
        END IF;
        RETURN NEW;
    END IF;

    IF OLD.status <> 'pending' THEN
        RAISE EXCEPTION 'completed curation import receipt is immutable' USING ERRCODE = '55000';
    END IF;

    IF NEW.receipt_id IS DISTINCT FROM OLD.receipt_id
       OR NEW.actor_admin_id IS DISTINCT FROM OLD.actor_admin_id
       OR NEW.idempotency_key IS DISTINCT FROM OLD.idempotency_key
       OR NEW.request_fingerprint IS DISTINCT FROM OLD.request_fingerprint
       OR NEW.source_system IS DISTINCT FROM OLD.source_system
       OR NEW.source_curation_collection_id IS DISTINCT FROM OLD.source_curation_collection_id
       OR NEW.source_curation_collection_revision
          IS DISTINCT FROM OLD.source_curation_collection_revision
       OR NEW.source_curation_collection_etag
          IS DISTINCT FROM OLD.source_curation_collection_etag
       OR NEW.source_curation_item_set_hash_version
          IS DISTINCT FROM OLD.source_curation_item_set_hash_version
       OR NEW.source_curation_item_set_hash
          IS DISTINCT FROM OLD.source_curation_item_set_hash
       OR NEW.source_curation_item_count IS DISTINCT FROM OLD.source_curation_item_count
{changed}       OR NEW.mode IS DISTINCT FROM OLD.mode
       OR NEW.requested_is_published IS DISTINCT FROM OLD.requested_is_published
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
    THEN
        RAISE EXCEPTION 'curation import request tuple is immutable' USING ERRCODE = '55000';
    END IF;

    IF NEW.status <> 'completed' THEN
        RAISE EXCEPTION 'curation import receipt may only complete' USING ERRCODE = '55000';
    END IF;

    PERFORM 1
      FROM app.curated_trip_plans AS plan
     WHERE plan.curated_plan_id = NEW.result_plan_id
       AND plan.deleted_at IS NULL
       AND plan.source_system = NEW.source_system
       AND plan.source_curation_collection_id = NEW.source_curation_collection_id
       AND plan.source_curation_collection_revision =
           NEW.source_curation_collection_revision
       AND plan.source_curation_collection_etag = NEW.source_curation_collection_etag
       AND plan.source_curation_item_set_hash_version =
           NEW.source_curation_item_set_hash_version
       AND plan.source_curation_item_set_hash = NEW.source_curation_item_set_hash
       AND plan.source_curation_item_count = NEW.source_curation_item_count
{plan}       AND (
           NEW.requested_is_published IS NULL
           OR plan.is_published = NEW.requested_is_published
       )
     FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'curation import receipt result plan proof does not match'
            USING ERRCODE = '23514';
    END IF;

    -- deleted row도 잠가 completion 직후 concurrent undelete가 exact set을 깨지 못하게 한다.
    PERFORM 1
      FROM app.curated_plan_pois AS poi
     WHERE poi.curated_plan_id = NEW.result_plan_id
       AND poi.source_curation_item_id IS NOT NULL
     ORDER BY poi.curated_poi_id
     FOR UPDATE;

    SELECT count(*)
      INTO v_item_count
      FROM app.ktm_curation_import_receipt_items AS item
     WHERE item.receipt_id = OLD.receipt_id;
    IF v_item_count <> NEW.source_curation_item_count{added} THEN
        RAISE EXCEPTION 'curation import receipt item set is incomplete' USING ERRCODE = '55000';
    END IF;

    IF (
        SELECT count(*)
          FROM app.curated_plan_pois AS poi
         WHERE poi.curated_plan_id = NEW.result_plan_id
           AND poi.deleted_at IS NULL
           AND poi.source_curation_item_id IS NOT NULL
    ) <> v_item_count
       OR EXISTS (
           SELECT 1
             FROM app.ktm_curation_import_receipt_items AS item
             LEFT JOIN app.curated_plan_pois AS poi
               ON poi.curated_plan_id = NEW.result_plan_id
              AND poi.deleted_at IS NULL
              AND poi.source_curation_collection_id = item.source_curation_collection_id
              AND poi.source_curation_item_id = item.source_curation_item_id
              AND poi.source_curation_item_revision = item.source_curation_item_revision
              AND poi.source_curation_item_etag = item.source_curation_item_etag
              AND poi.feature_uuid = item.feature_uuid
            WHERE item.receipt_id = NEW.receipt_id
              AND poi.curated_poi_id IS NULL
       )
    THEN
        RAISE EXCEPTION 'curation import receipt POI set does not match'
            USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$;"""
_CHANGED = """       OR NEW.source_forest_items_hash IS DISTINCT FROM OLD.source_forest_items_hash
       OR NEW.source_forest_item_count IS DISTINCT FROM OLD.source_forest_item_count
"""
_PLAN = """       AND plan.source_forest_items_hash IS NOT DISTINCT FROM NEW.source_forest_items_hash
       AND plan.source_forest_item_count = NEW.source_forest_item_count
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
    for table, check in _TABLES:
        op.add_column(table, sa.Column("source_forest_items_hash", sa.String(64)), schema="app")
        op.add_column(
            table,
            sa.Column(
                "source_forest_item_count", sa.BigInteger(), nullable=False, server_default="0"
            ),
            schema="app",
        )
        op.create_check_constraint(op.f(check), table, _FOREST_ITEMS, schema="app")
    op.execute(
        _GUARD.format(changed=_CHANGED, plan=_PLAN, added=" + NEW.source_forest_item_count")
    )
    _boundary(_CHECK)


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    # 새 버전의 감사 이력이 있으면 이력을 삭제하지 않고 이전 제약 복원을 거부한다(0114~0118과 같다).
    _boundary(_PRIOR)
    op.execute("LOCK TABLE app.ktm_curation_import_receipts IN ACCESS EXCLUSIVE MODE")
    used = op.get_bind().exec_driver_sql(
        "SELECT EXISTS (SELECT 1 FROM app.ktm_curation_import_receipts "
        "WHERE source_forest_item_count > 0)"
    )
    if used.scalar_one():
        raise RuntimeError("forest 항목이 든 추천 여행 영수증이 있어 0119를 되돌릴 수 없습니다.")
    op.execute(_GUARD.format(changed="", plan="", added=""))
    for table, check in _TABLES:
        op.drop_constraint(op.f(check), table, schema="app", type_="check")
        op.drop_column(table, "source_forest_item_count", schema="app")
        op.drop_column(table, "source_forest_items_hash", schema="app")
