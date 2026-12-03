#!/usr/bin/env bash
# EAS Build pre-install hook — apps/mobile package.json "eas-build-pre-install"이 부른다.
# 절차·배경: docs/runbooks/mobile-eas-build.md
#
# 1) EAS 이미지의 node에 딸린 npm은 저장소가 고정한 npm과 다르다(node 26.13.1 → npm 11.20.0).
#    .npmrc engine-strict=true라 그대로면 `npm ci`가 EBADENGINE으로 멈추므로, root package.json
#    engines.npm 버전을 먼저 설치한다.
# 2) development(Dev Client) 밖의 profile은 JS가 APK 안에 묶이므로 API 주소가 빌드 때 정해져야 한다.
#    EXPO_PUBLIC_PINVI_API_URL이 없거나 localhost면 기기에서 쓸 수 없는 APK가 나오므로 빌드를 멈춘다.
#    값은 EAS 프로젝트 환경 변수(preview/production environment)에 둔다 — 운영 도메인은 커밋하지 않는다.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
profile="${EAS_BUILD_PROFILE:-}"
api_url="${EXPO_PUBLIC_PINVI_API_URL:-}"

if [ "$profile" != "development" ]; then
  case "$api_url" in
    "" | *localhost* | *127.0.0.1*)
      echo "EAS profile '${profile:-?}': EXPO_PUBLIC_PINVI_API_URL이 비었거나 로컬 주소다('${api_url}')." >&2
      echo "EAS 환경 변수로 운영 API 주소를 넣고 다시 빌드한다(docs/runbooks/mobile-eas-build.md)." >&2
      exit 1
      ;;
  esac
fi

npm_required="$(node -p "require('${root}/package.json').engines.npm")"
if [ "$(npm -v)" != "$npm_required" ]; then
  npm install -g "npm@${npm_required}" --no-audit --no-fund
fi
echo "node $(node -v) / npm $(npm -v) / profile ${profile:-?}"
