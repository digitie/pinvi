#!/bin/sh
# pinvi-api 이미지 진입점. Prometheus multiprocess 파일을 비운 뒤 받은 명령을 그대로 실행한다.
#
# 정리를 CMD(`sh -c "rm -rf … && exec uvicorn …"`)에 두면 배포가 command를 바꿀 때 함께 사라진다.
# Manager compose는 `uvicorn … --port 12801`로 command만 덮어써(entrypoint는 그대로) 정리가 빠졌고,
# 컨테이너 재시작마다 죽은 PID의 `*.db`가 남아 counter가 이전 값에 더해졌다(2026-12-11 n150:
# 17개 파일, 그중 PID 1이 아닌 것 16개). 진입점은 command override와 무관하게 돈다.
#
# 시작 때 한 번만 지운다 — 실행 중 `docker exec`로 띄운 프로세스의 파일은 다음 재시작까지 남는다
# (규모가 작아 주기 정리는 두지 않았다, `docs/runbooks/observability.md`).
#
# `PROMETHEUS_MULTIPROC_DIR`이 비어 있으면(로컬 단일 process 실행) 아무것도 지우지 않는다.
# 디렉터리 자체는 지우지 않고 안의 항목만 지운다(`find -mindepth 1 -delete` — 숨김 파일 포함).
set -eu

dir="${PROMETHEUS_MULTIPROC_DIR:-}"
if [ -n "$dir" ]; then
  mkdir -p "$dir"
  find "$dir" -mindepth 1 -delete
fi

exec "$@"
