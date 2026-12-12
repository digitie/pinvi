#!/bin/sh
# Web runtime 이미지에 HEALTHCHECK 전용 curl을 넣는다(H1).
#
# 종전 `node -e` probe는 점검마다 Node 인터프리터를 새로 띄워(x86 실측 29.5 ms CPU/회, curl 5.9 ms)
# 부하가 걸린 운영 호스트에서 probe 자신이 timeout을 내고 멀쩡한 컨테이너를 unhealthy로 만들었다.
# node:*-bookworm-slim에는 curl이 없다.
#
# Dockerfile의 RUN에서 apt-get을 직접 부르지 않고 이 정적 script로 감싸는 이유: 공통 프론트엔드
# 정책 guard(kor-travel-common `tools/check_node_toolchain.mjs`)는 Node Dockerfile의 RUN으로
# npm/npx와 몇몇 data 명령, 그리고 절대경로 정적 `sh /….sh`만 받는다.
# 이 파일은 아래 명령만 담는다 — `apps/api/tests/unit/test_http_healthcheck_probes.py`가 고정한다.
set -eu
apt-get update
apt-get install -y --no-install-recommends curl
rm -rf /var/lib/apt/lists/*
curl --version >/dev/null
