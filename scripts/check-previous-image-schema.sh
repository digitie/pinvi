#!/usr/bin/env bash
# 바로 앞 이미지의 API와 ETL 코드를 지금 migration을 적용한 DB에서 돌린다(docs/runbooks/deploy.md "되돌리기").
#
# 이전 커밋은 API 이미지의 `io.kor-travel-pinvi.rollback-revision` 라벨이다. Manager는 그 커밋의 이미지로만 되돌리므로, 라벨을 바꾸면 이 시험을
# 다시 통과해야 한다. Docker와 uv가 있는 Linux에서 부른다. 인자는 pytest에 그대로 넘긴다.
#
#   scripts/check-previous-image-schema.sh          # 되돌린 상황과 ETL의 SQL만(몇 분)
#   scripts/check-previous-image-schema.sh --all    # 이전 커밋의 통합 시험 전체도
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
revision="$(sed -n 's/.*io\.kor-travel-pinvi\.rollback-revision="\([0-9a-f]\{40\}\)".*/\1/p' "$root/apps/api/Dockerfile")"
[[ -n "$revision" ]] || { echo "apps/api/Dockerfile에 되돌릴 커밋이 없습니다" >&2; exit 2; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
git -C "$root" archive "$revision" | tar -x -C "$work"
rm -rf "$work/apps/api/alembic/versions"
cp -r "$root/apps/api/alembic/versions" "$work/apps/api/alembic/versions"
cp "$root/apps/api/tests/previous_image/scenarios.py" "$work/apps/api/tests/integration/test_previous_image.py"

cd "$work/apps/api"
uv sync --quiet --frozen --all-extras
export PATH="$PWD/.venv/bin:$PATH"
it=tests/integration

# 구조가 정확히 같은지 보는 시험이라 달라지는 것이 맞다. 되돌린 이미지는 실행 중에 이것을 보지 않는다.
differs=(
  # migration 번호와 외래 키의 정의
  "$it/test_m05_activation_anchor_migration.py::test_0101_installs_m05_final_contract_with_minimal_public_surface"
  "$it/test_m05_activation_anchor_migration.py::test_online_alembic_serializes_concurrent_fresh_upgrades"
  "$it/test_m05_migrator_login_lifecycle.py::test_migrator_login_is_opened_only_for_migration_and_sealed_with_sessions"
  # 영수증 표의 열 목록과 외래 키. 0118이 외래 키를 바꾸고 0119가 열을 더한다.
  "$it/test_tvn40_curation_import_receipts.py::test_tvn40_curation_receipt_catalog_is_exact_and_detects_semantic_drift"
  # cache-target 마감 명령은 아는 번호에서만 돈다. 되돌린 동안 쓰지 않는다(runbook).
  "$it/test_cache_target_causal_canary.py::test_final_boundary_appends_exact_audit_and_replays_only_exact_evidence"
  "$it/test_cache_target_causal_canary.py::test_final_boundary_audit_rejects_all_mutation"
)
# 관리자 역할이 없는 사용자를 작업자로 넣은 시험 자료다. 실제 코드는 관리자만 작업자로 적으므로 새 외래 키가 막는 것이 맞다.
# 빼지 않고 마지막에 모든 사용자를 관리자로 보고 돌려, 막은 것이 이 외래 키뿐인지 확인한다.
roleless=("$it/test_etl_sql_smoke.py::test_etl_raw_sql_statements_return_expected_counts_with_seeded_rows")
target=("$it/test_previous_image.py" "$it/test_etl_sql_smoke.py")
if [[ "${1:-}" == "--all" ]]; then
  shift
  target=("$it")
  roleless+=(
    "$it/test_admin_etl_provider_sync_api.py::test_admin_etl_summary_and_pinvi_panels"
    "$it/test_admin_retention_api.py::test_retention_execute_anonymizes_pii_and_archives_location_logs"
    "$it/test_admin_retention_api.py::test_retention_execute_blocks_location_archive_when_old_outbox_is_pending"
    "$it/test_attachment_retention.py::test_moderation_hold_survives_appeal_review_reject_until_restore"
    "$it/test_attachment_retention.py::test_confirmed_takedown_is_evidence_for_retention_then_deleted_with_trash_trip"
    "$it/test_attachment_retention.py::test_evidence_retention_waits_for_open_appeal_and_restore_clears_it"
    "$it/test_attachment_retention.py::test_hidden_without_takedown_keeps_counting_and_has_no_evidence_expiry"
    "$it/test_attachment_retention.py::test_0107_backfills_only_confirmed_takedown_holds"
    "$it/test_attachment_retention.py::test_appeal_after_cleanup_is_queued_does_not_strand_row_or_trash_trip"
    "$it/test_feature_reference_reconciliation.py::test_rebind_commits_final_receipt_before_ack_material_and_replays_locally"
    "$it/test_feature_reference_reconciliation.py::test_worker_calls_ack_only_after_final_receipt_commit"
    "$it/test_feature_reference_reconciliation.py::test_append_only_evidence_trigger_fires_in_replica_mode"
    "$it/test_feature_reference_reconciliation.py::test_non_owner_runtime_login_cannot_disable_or_bypass_m05_evidence_guard"
    "$it/test_feature_reference_reconciliation.py::test_receipt_bound_curation_poi_blocks_without_feature_rebind"
    "$it/test_feature_reference_reconciliation.py::test_concurrent_consumer_delivery_uses_one_receipt_and_one_applied_attempt"
    "$it/test_rate_limit_resilience.py::test_expired_and_revoked_overrides_cannot_bypass_or_block_counting"
    "$it/test_retention_archive_fidelity.py::test_archived_row_keeps_the_coordinate_source"
    "$it/test_retention_archive_fidelity.py::test_archive_rows_cannot_be_updated_or_deleted"
    "$it/test_retention_archive_fidelity.py::test_retention_delete_permission_does_not_open_the_archive"
    "$it/test_retention_archive_fidelity.py::test_chain_survives_archiving_the_older_rows"
    "$it/test_retention_archive_fidelity.py::test_append_after_full_archive_keeps_the_chain_linked"
    "$it/test_security_incidents_schema.py::test_security_incident_model_round_trip"
    "$it/test_tvn40_cutover_mapping_receipts.py::test_cutover_mapping_receipt_seals_exact_members_and_rejects_late_insert"
    "$it/test_tvn40_cutover_mapping_receipts.py::test_cutover_mapping_receipt_rejects_incomplete_terminal_set"
    "$it/test_tvn40_cutover_mapping_receipts.py::test_cutover_mapping_capture_is_release_singleton_and_exact_replay"
  )
fi
skip=("${differs[@]}" "${roleless[@]}")
run() { pytest -q -p no:cacheprovider "$@"; }

echo "이전 코드 ${revision:0:12}, 지금 migration"
run "${target[@]}" "${skip[@]/#/--deselect=}" "$@"

echo "작업자에게 관리자 역할이 없는 시험 자료"
admins=alembic/versions/20261223_0118_admin_accounts.py
condition="WHEN (NEW.roles && ARRAY\['admin', 'operator', 'cpo'\]::varchar\[\]) "
grep -q "$condition" "$admins"
sed -i "s/$condition//" "$admins"
run "${roleless[@]}" "$@"
