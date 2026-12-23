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
target=(tests/integration/test_previous_image.py tests/integration/test_etl_sql_smoke.py)
if [[ "${1:-}" == "--all" ]]; then
  shift
  target=(tests/integration)
fi
skip=(
  # 관리자 역할이 없는 사용자를 작업자로 넣은 시험 자료다. 실제 코드는 관리자만 작업자로 적으므로 새 외래 키가 막는 것이 맞다.
  tests/integration/test_etl_sql_smoke.py::test_etl_raw_sql_statements_return_expected_counts_with_seeded_rows
  # 영수증 표의 열 목록이 정확히 같은지 본다. 0119가 열을 더해 달라지는 것이 맞고, 앱은 실행 중에 이 목록을 보지 않는다.
  tests/integration/test_tvn40_curation_import_receipts.py::test_tvn40_curation_receipt_catalog_is_exact_and_detects_semantic_drift
)
echo "이전 코드 ${revision:0:12}, 지금 migration"
PATH="$PWD/.venv/bin:$PATH" pytest "${target[@]}" -q -p no:cacheprovider "${skip[@]/#/--deselect=}" "$@"
