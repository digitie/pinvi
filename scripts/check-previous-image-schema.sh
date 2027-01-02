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
# 이전 이미지가 쓰는 Python으로 돌린다.
python="$(sed -n 's/^FROM python:\([0-9]*\.[0-9]*\)[-@].*/\1/p' Dockerfile)"
[[ -n "$python" ]] || { echo "이전 커밋의 Dockerfile에서 Python 버전을 찾지 못했습니다" >&2; exit 2; }
uv sync --quiet --frozen --all-extras --python "$python"
export PATH="$PWD/.venv/bin:$PATH"
it=tests/integration

# 구조가 정확히 같은지 보는 시험처럼 달라지는 것이 맞는 시험만 이유와 함께 적는다. 지금은 라벨의 커밋 뒤에 내 차 표(0126)만 늘어
# migration 번호만 다르다.
differs=(
  # migration 번호가 정확히 같은지 본다.
  "$it/test_m05_activation_anchor_migration.py::test_0101_installs_m05_final_contract_with_minimal_public_surface"
  "$it/test_m05_activation_anchor_migration.py::test_online_alembic_serializes_concurrent_fresh_upgrades"
  "$it/test_m05_migrator_login_lifecycle.py::test_migrator_login_is_opened_only_for_migration_and_sealed_with_sessions"
  # cache-target 마감 명령은 아는 번호에서만 돈다. 되돌린 동안 쓰지 않는다.
  "$it/test_cache_target_causal_canary.py::test_final_boundary_appends_exact_audit_and_replays_only_exact_evidence"
  "$it/test_cache_target_causal_canary.py::test_final_boundary_audit_rejects_all_mutation"
  "$it/test_cache_target_causal_canary.py::test_crash_after_success_replay_rejects_current_state_drift[backlog]"
  "$it/test_cache_target_causal_canary.py::test_crash_after_success_replay_rejects_current_state_drift[snapshot-identity]"
  "$it/test_place_ai_questions.py::test_question_migration_round_trip"
)
target=("$it/test_previous_image.py" "$it/test_etl_sql_smoke.py")
if [[ "${1:-}" == "--all" ]]; then
  shift
  target=("$it")
fi

echo "이전 코드 ${revision:0:12}(Python $python), 지금 migration"
pytest -q -p no:cacheprovider "${target[@]}" "${differs[@]/#/--deselect=}" "$@"
