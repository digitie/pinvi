#!/usr/bin/env bash
set -euo pipefail

usage() {
  cat <<'USAGE'
Usage:
  scripts/n150-playwright-runner.sh -- <command> [args...]

Runs a Playwright command in the official Playwright Docker image. The default
network is host so N150 tests can reach http://127.0.0.1:12805 from inside the
container.

Examples:
  PINVI_ADMIN_LIVE_E2E=1 \
  PINVI_ADMIN_LIVE_WEB_URL=http://127.0.0.1:12805 \
  scripts/n150-playwright-runner.sh -- \
    npm -w @pinvi/web run test:e2e:admin-live -- --grep "UI login rejects malformed email" --workers=1

  PINVI_ADMIN_LIVE_E2E=1 PINVI_ADMIN_LIVE_CASE_LIMIT=200 \
  scripts/n150-playwright-runner.sh -- npm -w @pinvi/web run test:e2e:admin-live

Environment:
  PINVI_PLAYWRIGHT_RUNNER_IMAGE        Override Docker image.
  PINVI_PLAYWRIGHT_RUNNER_NETWORK      Docker network, default: host.
  PINVI_PLAYWRIGHT_RUNNER_REPO_ROOT    Repository root, default: script parent.
  PINVI_PLAYWRIGHT_RUNNER_SKIP_NPM_CI  Set to 1 to reuse the node_modules volume without the
                                       lockfile check (local debugging only; live phases refuse it).
  PINVI_PLAYWRIGHT_RUNNER_FORCE_NPM_CI Set to 1 to run npm ci even when the install key matches.
  PINVI_PLAYWRIGHT_RUNNER_IO_GUARD     n150 I/O guard run before docker starts, default
                                       $HOME/io-guard.sh (waits while PSI io full avg60 > 20%).
                                       Set to "off" to skip; a missing guard only prints a note.

Dependencies: node_modules lives in a named volume keyed by an install key (sha256 of
package-lock.json, every tracked package.json/.npmrc/vendor .tgz, Node/npm version, image and
arch). When the key stamp matches and scripts/verify-node-modules-lock.mjs confirms the tree
equals the lockfile, npm ci is skipped. Otherwise npm ci runs under nice/ionice with
--prefer-offline against the npm cache volume, then the tree is verified and the stamp written.
  PINVI_PLAYWRIGHT_RUNNER_VOLUME_PREFIX Named volume prefix, default: pinvi-playwright.
  PINVI_PLAYWRIGHT_RUNNER_TMPFS_SIZE   test-results/playwright-report tmpfs size,
                                       default: 1g (e.g. 512m, 2g). Raise this if a run
                                       fails with ENOSPC while writing traces.
USAGE
}

if [[ "${1:-}" == "-h" || "${1:-}" == "--help" ]]; then
  usage
  exit 0
fi

if [[ "${1:-}" == "--" ]]; then
  shift
fi

if [[ "$#" -eq 0 ]]; then
  usage >&2
  exit 2
fi

if [[ "$(uname -s)" != "Linux" ]]; then
  echo "error: this runner must be launched from Linux/N150" >&2
  exit 1
fi

actual_arch="$(uname -m)"
actual_hostname="$(hostname -s 2>/dev/null || hostname)"
actual_os_version="$(sed -n 's/^VERSION_ID=//p' /etc/os-release 2>/dev/null | tr -d '"')"
if [[ "$actual_arch" != "x86_64" ]] \
  || [[ "$actual_hostname" != "n150" && "$actual_hostname" != "digitie-at-n150" ]] \
  || [[ "$actual_os_version" != "26.04" ]]; then
  echo "error: this runner must be launched on the N150 x86_64 host" >&2
  exit 1
fi

docker_bin="/usr/bin/docker"
if [[ ! -x "${docker_bin}" ]]; then
  echo "error: pinned /usr/bin/docker is required" >&2
  exit 1
fi

repo_root="${PINVI_PLAYWRIGHT_RUNNER_REPO_ROOT:-}"
if [[ -z "$repo_root" ]]; then
  repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
fi
repo_root="$(cd "$repo_root" && pwd)"
cd "$repo_root"

assert_exact_live_checkout() {
  local expected_revision="${PINVI_LIVE_EXPECTED_REVISION:-}"
  local actual_revision
  if [[ -z "$expected_revision" || ! "$expected_revision" =~ ^[0-9a-f]{40}$ ]]; then
    echo "error: live UI requires PINVI_LIVE_EXPECTED_REVISION as a full lowercase commit" >&2
    exit 1
  fi
  actual_revision="$(git rev-parse --verify HEAD^{commit})"
  if [[ "$actual_revision" != "$expected_revision" ]]; then
    echo "error: live UI checkout ${actual_revision} does not match expected ${expected_revision}" >&2
    exit 1
  fi
  if [[ -n "$(git status --porcelain=v1 --untracked-files=all)" ]]; then
    echo "error: live UI checkout must be clean" >&2
    exit 1
  fi
}

is_digest_pinned_playwright_image() {
  [[ "$1" =~ ^mcr\.microsoft\.com/playwright(:[^@[:space:]]+)?@sha256:[0-9a-f]{64}$ ]]
}

live_ui_requested="0"
if [[ "${PINVI_ADMIN_LIVE_E2E:-0}" == "1" \
  || "${PINVI_LIVE_UI_E2E:-0}" == "1" \
  || "${PINVI_M04_LIVE_E2E:-0}" == "1" \
  || -n "${PINVI_M04_UI_VERIFICATION_ID:-}" \
  || -n "${PINVI_M05_UI_VERIFICATION_ID:-}" \
  || "${PINVI_M05_LIVE_E2E:-0}" == "1" \
  || "${PINVI_LIVE_MUTATING_E2E:-0}" == "1" \
  || "${PINVI_BACKUP_LIVE_MUTATING_E2E:-0}" == "1" \
  || "${PINVI_LIVE_FEATURE_RESOLUTION_E2E:-0}" == "1" \
  || "${PINVI_LIVE_ATTACHMENT_E2E:-0}" == "1" ]]; then
  live_ui_requested="1"
  assert_exact_live_checkout
fi

if ! command -v node >/dev/null 2>&1; then
  echo "error: node is required to resolve package-lock Playwright version" >&2
  exit 1
fi

playwright_version="${PINVI_PLAYWRIGHT_VERSION:-}"
if [[ -z "$playwright_version" ]]; then
  playwright_version="$(
    node -e "const p=require('./package-lock.json'); const pkg=p.packages && p.packages['node_modules/@playwright/test']; if (!pkg) process.exit(1); console.log(pkg.version)"
  )"
fi

image="${PINVI_PLAYWRIGHT_RUNNER_IMAGE:-mcr.microsoft.com/playwright:v${playwright_version}-noble}"
network="${PINVI_PLAYWRIGHT_RUNNER_NETWORK:-host}"
skip_npm_ci="${PINVI_PLAYWRIGHT_RUNNER_SKIP_NPM_CI:-0}"
volume_prefix="${PINVI_PLAYWRIGHT_RUNNER_VOLUME_PREFIX:-pinvi-playwright}"

# test-results/playwright-report tmpfs 크기.
#
# 기본이 64m일 때 T-356 e2e에서 `ENOSPC: no space left on device`로 실패가 났다. 실패 원인이
# assertion이 아니라 `finally`의 `context.close()`였다 — 즉 코드가 아니라 러너 한계다.
# `trace: 'retain-on-failure'`는 통과 케이스도 일단 기록한 뒤 버리므로, 워커가 여럿이면
# 순간 사용량이 64m를 쉽게 넘는다. 증거를 잃으면 게이트 신뢰도가 떨어지므로 기본을 올리고
# 조절 가능하게 둔다. tmpfs 자체는 유지한다 — trace/report가 named volume이나 clean
# checkout에 남지 않게 하는 격리 장치다.
tmpfs_size="${PINVI_PLAYWRIGHT_RUNNER_TMPFS_SIZE:-1g}"
if [[ ! "$tmpfs_size" =~ ^[0-9]+[kmgKMG]$ ]]; then
  echo "error: PINVI_PLAYWRIGHT_RUNNER_TMPFS_SIZE must look like 512m or 2g" >&2
  exit 1
fi
evidence_owner="$(id -u):$(id -g)"
generic_live_requested="0"
if [[ "${PINVI_LIVE_MUTATING_E2E:-0}" == "1" \
  || "${PINVI_BACKUP_LIVE_MUTATING_E2E:-0}" == "1" \
  || "${PINVI_LIVE_FEATURE_RESOLUTION_E2E:-0}" == "1" \
  || "${PINVI_LIVE_ATTACHMENT_E2E:-0}" == "1" ]]; then
  generic_live_requested="1"
fi
if [[ "$live_ui_requested" == "1" || "$generic_live_requested" == "1" ]]; then
  if ! is_digest_pinned_playwright_image "$image"; then
    echo "error: every live UI phase requires an official digest-pinned Playwright image" >&2
    exit 1
  fi
  if [[ "$network" != "host" || "$skip_npm_ci" != "0" ]]; then
    echo "error: every live UI phase requires host networking and a lockfile-verified npm install (SKIP_NPM_CI=1 is refused)" >&2
    exit 1
  fi
fi
if [[ "$generic_live_requested" == "1" ]]; then
  if [[ "${PINVI_LIVE_MUTATING_E2E:-0}" == "1" \
    || "${PINVI_LIVE_FEATURE_RESOLUTION_E2E:-0}" == "1" \
    || "${PINVI_LIVE_ATTACHMENT_E2E:-0}" == "1" ]]; then
    if [[ -z "${PINVI_LIVE_WEB_URL:-}" || -z "${PINVI_LIVE_API_URL:-}" \
      || -z "${PINVI_LIVE_EMAIL:-}" || -z "${PINVI_LIVE_PASSWORD:-}" ]]; then
      echo "error: generic live UI requires PINVI_LIVE_WEB_URL, PINVI_LIVE_API_URL, PINVI_LIVE_EMAIL, and PINVI_LIVE_PASSWORD" >&2
      exit 1
    fi
  fi
  if [[ "${PINVI_BACKUP_LIVE_MUTATING_E2E:-0}" == "1" ]]; then
    if [[ "${PINVI_BACKUP_LIVE_STAGING:-0}" != "1" ]]; then
      echo "error: backup live mutation requires PINVI_BACKUP_LIVE_STAGING=1" >&2
      exit 1
    fi
    if [[ -z "${PINVI_LIVE_WEB_URL:-${PINVI_ADMIN_LIVE_WEB_URL:-}}" \
      || ( -z "${PINVI_BACKUP_LIVE_USERNAME:-${PINVI_ADMIN_LIVE_USERNAME:-}}" \
        && -z "${PINVI_BACKUP_LIVE_STORAGE_STATE:-${PINVI_ADMIN_LIVE_STORAGE_STATE:-}}" ) \
      || ( -z "${PINVI_BACKUP_LIVE_PASSWORD:-${PINVI_ADMIN_LIVE_PASSWORD:-}}" \
        && -z "${PINVI_BACKUP_LIVE_STORAGE_STATE:-${PINVI_ADMIN_LIVE_STORAGE_STATE:-}}" ) ]]; then
      echo "error: backup live mutation requires an explicit web URL and admin credential or storage state" >&2
      exit 1
    fi
  fi
fi
# Live catalog(scripts/n150-live-catalog.sh)의 결과 디렉터리. test-results/playwright-report는 tmpfs라
# 컨테이너와 함께 사라지므로, 카탈로그 run은 report·trace·shots를 호출자가 만든 절대 경로 디렉터리에
# 같은 경로로 mount해 남긴다. M04/M05 evidence directory와는 별개의 mount다.
output_dir="${PINVI_PLAYWRIGHT_RUNNER_OUTPUT_DIR:-}"
if [[ -n "$output_dir" ]]; then
  if [[ "$output_dir" != /* || ! -d "$output_dir" ]]; then
    echo "error: PINVI_PLAYWRIGHT_RUNNER_OUTPUT_DIR must be an existing absolute directory" >&2
    exit 1
  fi
  # The dir is mounted read-write into a root container and re-owned afterwards, so accept only a fresh,
  # empty, real directory outside the checkout — never /, $HOME or anything under the repository.
  if [[ -L "$output_dir" || -n "$(ls -A -- "$output_dir")" ]]; then
    echo "error: PINVI_PLAYWRIGHT_RUNNER_OUTPUT_DIR must be an empty directory (not a symlink)" >&2
    exit 1
  fi
  output_real="$(cd "$output_dir" && pwd -P)"
  case "$output_real" in
    /|"$(cd "${HOME:-/}" && pwd -P)"|"$repo_root"|"$repo_root"/*)
      echo "error: PINVI_PLAYWRIGHT_RUNNER_OUTPUT_DIR must not be /, \$HOME or inside the checkout" >&2
      exit 1 ;;
  esac
fi
evidence_dir="${PINVI_M05_UI_EVIDENCE_DIR:-${PINVI_M04_UI_EVIDENCE_DIR:-}}"
if [[ -n "${PINVI_M04_UI_EVIDENCE_DIR:-}" && -n "${PINVI_M05_UI_EVIDENCE_DIR:-}" ]]; then
  echo "error: only one M04/M05 UI evidence directory may be mounted per runner invocation" >&2
  exit 1
fi
if [[ -n "${PINVI_M04_UI_VERIFICATION_ID:-}" && -n "${PINVI_M05_UI_VERIFICATION_ID:-}" ]]; then
  echo "error: M04 and M05 attested UI runs cannot share one runner invocation" >&2
  exit 1
fi
if [[ -n "$evidence_dir" ]]; then
  if [[ "$evidence_dir" != /* || ! -d "$evidence_dir" ]]; then
    echo "error: M04/M05 UI evidence directory must be an existing absolute directory" >&2
    exit 1
  fi
fi

if [[ "${PINVI_M04_LIVE_E2E:-}" == "1" || -n "${PINVI_M04_UI_VERIFICATION_ID:-}" ]]; then
  expected_m04_image="${PINVI_M04_PLAYWRIGHT_RUNNER_IMAGE_REF:-}"
  if [[ "$image" != "$expected_m04_image" ]] || ! is_digest_pinned_playwright_image "$image"; then
    echo "error: M04 live UI requires the attested immutable Playwright image" >&2
    exit 1
  fi
  if [[ "$network" != "host" || "$skip_npm_ci" != "0" ]]; then
    echo "error: M04 live UI requires host networking and a lockfile-verified npm install" >&2
    exit 1
  fi
  required_m04_env=(
    PINVI_M04_LIVE_E2E
    PINVI_M04_LIVE_FEATURE_REQUEST_ID
    PINVI_M04_UI_API_URL
    PINVI_M04_UI_EVIDENCE_DIR
    PINVI_M04_UI_VERIFICATION_ID
    PINVI_M04_PLAYWRIGHT_RUNNER_IMAGE_ID
    PINVI_M04_PLAYWRIGHT_RUNNER_IMAGE_REF
    PINVI_SOURCE_REVISION
    PINVI_LIVE_WEB_URL
  )
  for name in "${required_m04_env[@]}"; do
    if [[ -z "${!name:-}" ]]; then
      echo "error: M04 live UI requires ${name}" >&2
      exit 1
    fi
  done
  if [[ "${PINVI_M04_LIVE_E2E}" != "1" ]]; then
    echo "error: M04 live UI requires PINVI_M04_LIVE_E2E=1" >&2
    exit 1
  fi
  if [[ -z "${PINVI_M04_LIVE_STORAGE_STATE:-}" && ( -z "${PINVI_M04_LIVE_EMAIL:-}" || -z "${PINVI_M04_LIVE_PASSWORD:-}" ) ]]; then
    echo "error: M04 live UI requires admin credentials or storage state" >&2
    exit 1
  fi
fi

if [[ -n "${PINVI_M05_UI_VERIFICATION_ID:-}" ]]; then
  expected_m05_image="${PINVI_M05_PLAYWRIGHT_RUNNER_IMAGE_REF:-}"
  if [[ "$image" != "$expected_m05_image" ]] || ! is_digest_pinned_playwright_image "$image"; then
    echo "error: M05 live UI requires the attested immutable Playwright image" >&2
    exit 1
  fi
  if [[ "$network" != "host" || "$skip_npm_ci" != "0" ]]; then
    echo "error: M05 live UI requires host networking and a lockfile-verified npm install" >&2
    exit 1
  fi
fi

# Node/npm toolchain — #738 root anchor(package.json engines·.nvmrc·.npmrc engine-strict).
# 공식 Playwright 이미지(digest 고정, M04/M05 게이트가 검사)는 자체 Node(v1.66.1-noble = v26)를
# 싣고 있어 `npm ci --engine-strict`가 EBADENGINE으로 죽는다(2026-11-16 live catalog). 이미지는
# 그대로 두고, 컨테이너 안에서 nodejs.org 공식 tarball을 아래 SHA-256(SHASUMS256.txt 값)으로
# 검증해 PATH 앞에 둔 뒤 npm ci와 테스트 명령을 그 Node로 돌린다. 버전은 .nvmrc·engines와
# 같아야 한다(어긋나면 여기서 멈춘다).
runner_node_version="26.15.1"
runner_npm_version="12.2.3"
runner_node_sha256_x64="1866b4e5a0116e006cdffd40c32980429760613406df18fa5e8900efd0a662cd"
runner_node_sha256_arm64="445cbe20f8dd106dabd470c81bcb0f7758684dac81dc2b68dffcb8af6de927b5"
if [[ -f "$repo_root/.nvmrc" ]] && [[ "$(tr -d '[:space:]' < "$repo_root/.nvmrc")" != "$runner_node_version" ]]; then
  echo "error: runner Node $runner_node_version does not match .nvmrc — update the pinned tarball and SHA-256" >&2
  exit 1
fi

# 설치 키 — 매 실행 fresh `npm ci`가 n150 SATA SSD의 PSI io를 2분가량 80–90%로 올려(IO 게이트 20%)
# prod 적재와 부딪혔다(2026-12-12). node_modules volume은 아래 키가 같고 트리가 lockfile과 같을 때만
# 재사용한다. 키는 설치 결과를 정하는 입력 전부의 내용 해시다: package-lock.json, 추적되는 모든
# package.json·.npmrc·vendor .tgz(file: 의존성), Node/npm 버전, 실행 이미지, 아키텍처.
force_npm_ci="${PINVI_PLAYWRIGHT_RUNNER_FORCE_NPM_CI:-0}"
if [[ "$force_npm_ci" != "0" && "$force_npm_ci" != "1" ]]; then
  echo "error: PINVI_PLAYWRIGHT_RUNNER_FORCE_NPM_CI must be 0 or 1" >&2
  exit 1
fi
# 서명 검증에는 재사용한 설치를 쓰지 않는다.
if [[ "${PINVI_M04_LIVE_E2E:-0}" == "1" || -n "${PINVI_M04_UI_VERIFICATION_ID:-}" \
  || "${PINVI_M05_LIVE_E2E:-0}" == "1" || -n "${PINVI_M05_UI_VERIFICATION_ID:-}" ]]; then
  force_npm_ci=1
  skip_npm_ci=0
fi
install_inputs="$(
  cd "$repo_root" || exit 1
  git -C "$repo_root" ls-files -z -- package-lock.json \
    ':(glob)**/package.json' ':(glob)**/.npmrc' ':(glob)**/*.tgz' \
    | LC_ALL=C sort -z | xargs -0 -r sha256sum --
)" || install_inputs=""
if [[ -z "$install_inputs" ]] || ! grep -q ' package-lock.json$' <<<"$install_inputs"; then
  echo "error: could not hash package-lock.json and package manifests for the install key" >&2
  exit 1
fi
install_key="$(
  printf '%s\nnode=%s npm=%s image=%s arch=%s\n' "$install_inputs" \
    "$runner_node_version" "$runner_npm_version" "$image" "$actual_arch" | sha256sum | cut -d' ' -f1
)"

# n150 I/O 가드: PSI io full avg60이 상한(기본 20%)을 넘는 동안 docker를 띄우지 않고 기다린다.
io_guard="${PINVI_PLAYWRIGHT_RUNNER_IO_GUARD:-${HOME:-/nonexistent}/io-guard.sh}"
if [[ "$io_guard" != "off" ]]; then
  if [[ "$EUID" == 0 ]]; then
    # sudo가 전달한 경로를 실행하지 않는다.
    awk -v limit="${IO_GUARD_PSI_FULL_MAX:-20}" '
      /^full / { for (i=2; i<=NF; i++) if ($i ~ /^avg60=[0-9]+([.][0-9]+)?$/) {
        seen=1; pressure=substr($i, 7)+0
      } }
      END { exit (!seen || limit !~ /^[0-9]+([.][0-9]+)?$/ || pressure > limit) }
    ' /proc/pressure/io || {
      echo "error: I/O pressure unavailable or above limit; retry later" >&2
      exit 75
    }
  elif [[ -x "$io_guard" ]]; then
    if ! "$io_guard" --wait; then
      echo "error: I/O guard $io_guard refused to start (exit 75); retry later or set PINVI_PLAYWRIGHT_RUNNER_IO_GUARD=off" >&2
      exit 75
    fi
  else
    echo "note: I/O guard $io_guard not found — starting without the PSI io check" >&2
  fi
fi

docker_args=(
  run
  --rm
  --ipc=host
  --network "$network"
  -e "PINVI_PLAYWRIGHT_RUNNER_EVIDENCE_OWNER=$evidence_owner"
  -e HOME=/tmp/pinvi-playwright-home
  -e npm_config_cache=/tmp/.npm
  -e PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
  -e PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
  -e PINVI_PLAYWRIGHT_RUNNER_SKIP_NPM_CI="$skip_npm_ci"
  -e "PINVI_PLAYWRIGHT_RUNNER_FORCE_NPM_CI=$force_npm_ci"
  -e "PINVI_PLAYWRIGHT_RUNNER_INSTALL_KEY=$install_key"
  -e "PINVI_PLAYWRIGHT_RUNNER_NODE_VERSION=$runner_node_version"
  -e "PINVI_PLAYWRIGHT_RUNNER_NPM_VERSION=$runner_npm_version"
  -e "PINVI_PLAYWRIGHT_RUNNER_NODE_SHA256_X64=$runner_node_sha256_x64"
  -e "PINVI_PLAYWRIGHT_RUNNER_NODE_SHA256_ARM64=$runner_node_sha256_arm64"
)

allowed_env_names=(
  CI
  DEBUG
  NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED
  PLAYWRIGHT_BASE_URL
  PINVI_ADMIN_LIVE_AUTH_REFRESH_MS
  PINVI_ADMIN_LIVE_CASE_ATTEMPTS
  PINVI_ADMIN_LIVE_CASE_END
  PINVI_ADMIN_LIVE_CASE_LIMIT
  PINVI_ADMIN_LIVE_CASE_START
  PINVI_ADMIN_LIVE_E2E
  PINVI_ADMIN_LIVE_USERNAME
  PINVI_ADMIN_LIVE_LOGIN_ATTEMPTS
  PINVI_ADMIN_LIVE_PASSWORD
  PINVI_ADMIN_LIVE_RETRY_BACKOFF_MS
  PINVI_ADMIN_LIVE_STORAGE_STATE
  PINVI_ADMIN_LIVE_TEST_TIMEOUT_MS
  PINVI_ADMIN_LIVE_THROTTLE_MS
  PINVI_ADMIN_LIVE_WEB_URL
  PINVI_ADMIN_LIVE_WORKERS
  PINVI_BACKUP_LIVE_USERNAME
  PINVI_BACKUP_LIVE_MUTATING_E2E
  PINVI_BACKUP_LIVE_PASSWORD
  PINVI_BACKUP_LIVE_REASON_PREFIX
  PINVI_BACKUP_LIVE_STAGING
  PINVI_BACKUP_LIVE_STORAGE_STATE
  PINVI_BACKUP_LIVE_THROTTLE_MS
  PINVI_E2E_ADMIN_USERNAME
  PINVI_E2E_ADMIN_PASSWORD
  PINVI_E2E_ALLOW_RESIDUAL_SUGGESTIONS
  PINVI_E2E_API_URL
  PINVI_E2E_COMPANION_EMAIL
  PINVI_E2E_OUTPUT_DIR
  PINVI_E2E_SEED_SUN_TRIP
  PINVI_E2E_SESSION
  PINVI_E2E_SESSION_MINUTES
  PINVI_E2E_SHOT_DIR
  PINVI_E2E_TELEGRAM_CHAT_ID
  PINVI_E2E_TELEGRAM_FORBIDDEN_CHAT_ID
  PINVI_E2E_TRIP_VIEW_BUDGET_MS
  PINVI_E2E_TRS
  PINVI_E2E_TRS_PLACE_THROTTLE_MS
  PINVI_E2E_TRS_TRIP_THROTTLE_MS
  PINVI_E2E_USER2_EMAIL
  PINVI_E2E_USER2_PASSWORD
  PINVI_E2E_USER_EMAIL
  PINVI_E2E_USER_PASSWORD
  PINVI_E2E_WEATHER_VIA_MAP
  PINVI_LIVE_API_URL
  PINVI_LIVE_ATTACHMENT_E2E
  PINVI_LIVE_EMAIL
  PINVI_LIVE_FEATURE_CACHE_REVALIDATION
  PINVI_LIVE_FEATURE_CACHE_WAIT_MS
  PINVI_LIVE_FEATURE_RESOLUTION_E2E
  PINVI_LIVE_FOUND_FEATURE_ID
  PINVI_LIVE_FOUND_FEATURE_LAT
  PINVI_LIVE_FOUND_FEATURE_LON
  PINVI_LIVE_FOUND_FEATURE_NAME
  PINVI_LIVE_MAP_PROXY_PORT
  PINVI_LIVE_MAP_UPSTREAM_PORT
  PINVI_LIVE_MISSING_FEATURE_ID
  PINVI_LIVE_MUTATING_E2E
  PINVI_LIVE_PASSWORD
  PINVI_LIVE_RETIRED_FEATURE_ID
  PINVI_LIVE_SCREENSHOT_DIR
  PINVI_LIVE_SUPPRESSED_FEATURE_ID
  PINVI_LIVE_TRIP_PREFIX
  PINVI_LIVE_UI_E2E
  PINVI_LIVE_WEB_URL
  PINVI_LIVE_EXPECTED_REVISION
  PINVI_LIVE_WEATHER_DATE
  PINVI_LIVE_WEATHER_FEATURE_ID
  PINVI_LIVE_WEATHER_FEATURE_LAT
  PINVI_LIVE_WEATHER_FEATURE_LON
  PINVI_LIVE_WEATHER_FEATURE_NAME
  PINVI_LIVE_WEATHER_NO_DATA_FEATURE_ID
  PINVI_LIVE_WEATHER_NO_DATA_FEATURE_LAT
  PINVI_LIVE_WEATHER_NO_DATA_FEATURE_LON
  PINVI_LIVE_WEATHER_NO_DATA_FEATURE_NAME
  PINVI_LIVE_WEATHER_PROXY_PORT
  PINVI_LIVE_WEATHER_TRIP_VIEW_E2E
  PINVI_LIVE_WEATHER_UPSTREAM_HOST
  PINVI_LIVE_WEATHER_UPSTREAM_PORT
  PINVI_M04_LIVE_EMAIL
  PINVI_M04_LIVE_E2E
  PINVI_M04_LIVE_FEATURE_REQUEST_ID
  PINVI_M04_LIVE_PASSWORD
  PINVI_M04_PLAYWRIGHT_RUNNER_IMAGE_ID
  PINVI_M04_PLAYWRIGHT_RUNNER_IMAGE_REF
  PINVI_M04_LIVE_REASON
  PINVI_M04_LIVE_STORAGE_STATE
  PINVI_M04_UI_API_URL
  PINVI_M04_UI_EVIDENCE_DIR
  PINVI_M04_UI_VERIFICATION_ID
  PINVI_M05_LIVE_EMAIL
  PINVI_M05_LIVE_E2E
  PINVI_M05_LIVE_EVENT_ID
  PINVI_M05_LIVE_IMPACT_COUNT
  PINVI_M05_LIVE_OLD_FEATURE_ID
  PINVI_M05_LIVE_PASSWORD
  PINVI_M05_LIVE_REPLACEMENT_FEATURE_ID
  PINVI_M05_LIVE_STORAGE_STATE
  PINVI_M05_PLAYWRIGHT_RUNNER_IMAGE_ID
  PINVI_M05_PLAYWRIGHT_RUNNER_IMAGE_REF
  PINVI_M05_UI_API_URL
  PINVI_M05_UI_EVIDENCE_DIR
  PINVI_M05_UI_VERIFICATION_ID
  PINVI_SOURCE_REVISION
)
for name in "${allowed_env_names[@]}"; do
  if [[ -v "${name}" ]]; then
    docker_args+=(--env "${name}")
  fi
done

docker_args+=(
  -v "$repo_root:/work"
  -v "${volume_prefix}-node-modules:/work/node_modules"
  -v "${volume_prefix}-npm-cache:/tmp/.npm"
  # live runner가 실패해도 trace/report가 named volume이나 clean checkout에 남지 않는다.
  # M04/M05 증거는 아래 별도 evidence directory의 fixed marker만 허용한다.
  --tmpfs "/work/apps/web/test-results:rw,noexec,nosuid,size=${tmpfs_size}"
  --tmpfs "/work/apps/web/playwright-report:rw,noexec,nosuid,size=${tmpfs_size}"
)
if [[ -n "$evidence_dir" ]]; then
  docker_args+=( -v "$evidence_dir:$evidence_dir" )
fi
if [[ -n "$output_dir" ]]; then
  docker_args+=( -v "$output_dir:$output_dir" -e "PINVI_PLAYWRIGHT_RUNNER_OUTPUT_DIR=$output_dir" )
fi
docker_args+=(
  -w /work
  "$image"
  bash
  -lc
  'set -euo pipefail
node_version="$PINVI_PLAYWRIGHT_RUNNER_NODE_VERSION"
case "$(uname -m)" in
  x86_64) node_arch=x64; node_sha256="$PINVI_PLAYWRIGHT_RUNNER_NODE_SHA256_X64" ;;
  aarch64) node_arch=arm64; node_sha256="$PINVI_PLAYWRIGHT_RUNNER_NODE_SHA256_ARM64" ;;
  *) echo "error: no pinned Node tarball for $(uname -m)" >&2; exit 1 ;;
esac
node_dist="node-v${node_version}-linux-${node_arch}"
node_cache=/tmp/.npm/_pinvi-node
node_tarball="$node_cache/${node_dist}.tar.gz"
mkdir -p "$node_cache"
# 같은 volume을 쓰는 러너끼리: 준비부터 테스트 종료까지 배타 잠금을 유지한다. 테스트가
# 도는 동안 다른 러너가 node_modules를 지우고 다시 깔지 못한다.
exec 9>/tmp/.npm/.pinvi-runner.lock
if ! flock -n 9; then
  echo "playwright_runner: waiting for another runner on the same volumes" >&2
  flock 9
fi
if [[ ! -f "$node_tarball" ]] || ! printf "%s  %s
" "$node_sha256" "$node_tarball" | sha256sum -c --status; then
  rm -f "$node_tarball"
  node_part="$(mktemp "$node_cache/.${node_dist}.XXXXXX")"
  # 이미지의 Node fetch로 내려받는다(curl 의존 없음). 신뢰는 아래 고정 SHA-256 검증에서 온다.
  node -e "fetch(process.argv[1]).then(async (r) => { if (!r.ok) throw new Error(\"HTTP \" + r.status); require(\"fs\").writeFileSync(process.argv[2], Buffer.from(await r.arrayBuffer())); }).catch((e) => { console.error(e.message); process.exit(1); })"     "https://nodejs.org/dist/v${node_version}/${node_dist}.tar.gz" "$node_part"
  if ! printf "%s  %s
" "$node_sha256" "$node_part" | sha256sum -c --status; then
    rm -f "$node_part"
    echo "error: ${node_dist}.tar.gz SHA-256 mismatch" >&2
    exit 1
  fi
  mv -f "$node_part" "$node_tarball"
fi
# 검증된 tarball을 풀고 exact npm을 얹은 Node는 cache volume에 한 번만 만든다(매 실행 ~200MB
# 압축 해제·npm 전역 설치를 하지 않는다). ready 표식은 tarball SHA-256과 npm 버전이다.
node_root="$node_cache/${node_dist}-npm${PINVI_PLAYWRIGHT_RUNNER_NPM_VERSION}"
node_ready="${node_sha256} npm@${PINVI_PLAYWRIGHT_RUNNER_NPM_VERSION}"
if [[ ! -f "$node_root/.pinvi-node-ready" || "$(cat "$node_root/.pinvi-node-ready")" != "$node_ready" ]]; then
  rm -rf "$node_root" "$node_root.part"
  mkdir -p "$node_root.part"
  tar -xzf "$node_tarball" -C "$node_root.part" --strip-components=1 --no-same-owner
  PATH="$node_root.part/bin:$PATH" "$node_root.part/bin/npm" install --global --no-audit --no-fund \
    "npm@${PINVI_PLAYWRIGHT_RUNNER_NPM_VERSION}" >/dev/null
  printf "%s\n" "$node_ready" > "$node_root.part/.pinvi-node-ready"
  mv "$node_root.part" "$node_root"
fi
export PATH="$node_root/bin:$PATH"
hash -r
if [[ "$(node --version)" != "v${node_version}" ]]; then
  echo "error: expected Node v${node_version}, got $(node --version)" >&2
  exit 1
fi
if [[ "$(npm --version)" != "$PINVI_PLAYWRIGHT_RUNNER_NPM_VERSION" ]]; then
  echo "error: expected npm ${PINVI_PLAYWRIGHT_RUNNER_NPM_VERSION}, got $(npm --version)" >&2
  exit 1
fi
echo "playwright_runner_node=$(node --version) npm=$(npm --version)"
# node_modules 재사용: 설치 키 stamp가 같고 트리가 package-lock.json과 같을 때만 npm ci를 건너뛴다.
# 설치가 필요하면 nice/ionice(idle)로 낮춘 npm ci가 cache volume을 먼저 본다(--prefer-offline).
install_key="$PINVI_PLAYWRIGHT_RUNNER_INSTALL_KEY"
install_stamp=/work/node_modules/.pinvi-install-key
if [[ "${PINVI_PLAYWRIGHT_RUNNER_SKIP_NPM_CI:-0}" == "1" ]]; then
  echo "playwright_runner_npm=reuse-unchecked"
elif [[ "${PINVI_PLAYWRIGHT_RUNNER_FORCE_NPM_CI:-0}" != "1" && -f "$install_stamp" \
  && "$(cat "$install_stamp")" == "$install_key" ]] \
  && node scripts/verify-node-modules-lock.mjs /work >/dev/null; then
  echo "playwright_runner_npm=reuse key=${install_key:0:12}"
else
  rm -f "$install_stamp"
  echo "playwright_runner_npm=install key=${install_key:0:12}"
  nice -n 19 ionice -c 3 -t npm ci --no-audit --no-fund --engine-strict --prefer-offline
  node scripts/verify-node-modules-lock.mjs /work
  printf "%s\n" "$install_key" > "$install_stamp"
fi
test_status=0
"$@" || test_status=$?

# Docker runner는 기본 root로 실행된다. smoke attestation은 호출자 소유 0700
# evidence directory를 다시 읽어야 하므로, attested marker 하나만 host caller로
# 되돌린다. staging/production runner가 root라면 root:root 소유가 그대로 유지된다.
marker_path=""
if [[ -n "${PINVI_M04_UI_VERIFICATION_ID:-}" && -n "${PINVI_M04_UI_EVIDENCE_DIR:-}" ]]; then
  marker_path="${PINVI_M04_UI_EVIDENCE_DIR}/m04-ui-run.json"
elif [[ -n "${PINVI_M05_UI_VERIFICATION_ID:-}" && -n "${PINVI_M05_UI_EVIDENCE_DIR:-}" ]]; then
  marker_path="${PINVI_M05_UI_EVIDENCE_DIR}/ui-run.json"
fi
if [[ -n "$marker_path" && -e "$marker_path" ]]; then
  if [[ ! -f "$marker_path" || -L "$marker_path" ]]; then
    echo "error: attested UI evidence marker must be a regular non-symlink file" >&2
    exit 1
  fi
  chown "$PINVI_PLAYWRIGHT_RUNNER_EVIDENCE_OWNER" "$marker_path"
  chmod 600 "$marker_path"
fi
# live catalog 결과 디렉터리는 호출자 소유로 되돌린다(컨테이너는 root).
if [[ -n "${PINVI_PLAYWRIGHT_RUNNER_OUTPUT_DIR:-}" && -d "${PINVI_PLAYWRIGHT_RUNNER_OUTPUT_DIR}" ]]; then
  chown -R --no-dereference "$PINVI_PLAYWRIGHT_RUNNER_EVIDENCE_OWNER" "${PINVI_PLAYWRIGHT_RUNNER_OUTPUT_DIR}"
fi
exit "$test_status"'
  bash
  "$@"
)

echo "playwright_runner_image=$image"
echo "playwright_runner_network=$network"
exec "${docker_bin}" "${docker_args[@]}"
