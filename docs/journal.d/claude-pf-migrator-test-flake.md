## 2026-12-12 (claude) — app-postgres healthcheck가 초기화 임시 서버를 healthy로 오인하던 문제(PF, M05 reset 시험 flake)

- 증상: CI `integration-test (3)`의 `test_m05_migrator_login_lifecycle.py::test_fresh_role_catalog_reset_rejects_public_type_residue`가
  `DROP DATABASE pinvi;`에서 `database "pinvi" is being accessed by other users / There is 1 other session`으로 간헐 실패(#865·#866,
  main `d4515160`·`0b4f4251`).
- 원인: 다른 시험·pool·in-process worker 누수가 아니다. 이 시험은 격리된 Compose project의 새 `app-postgres` 컨테이너를 쓰므로 pytest
  프로세스 쪽 연결은 그 DB에 닿을 수 없다. postgres `docker-entrypoint.sh`는 초기화 동안 `listen_addresses=''`(unix socket 전용) 임시
  서버를 띄우고, postgis 이미지의 `/docker-entrypoint-initdb.d/10_postgis.sh`가 그 위에서 `pinvi` DB에 접속해 `postgis`·
  `postgis_topology`·`fuzzystrmatch`·`postgis_tiger_geocoder`를 만든다. healthcheck `pg_isready -U … -d pinvi`는 unix socket으로
  묻기 때문에 이 임시 서버를 ready로 보고(`start_interval: 2s`), `docker compose up --wait`가 초기화 도중 풀린다. 그 순간 시험의
  `DROP DATABASE`가 init script 세션과 부딪히면 실패하고, 부딪히지 않으면 init script가 사라진 DB에 접속하다 실패할 수 있다.
- 수정: healthcheck를 TCP loopback(`pg_isready -h 127.0.0.1 …`)으로 바꿨다. 임시 서버는 TCP를 열지 않으므로 실제 서버가 뜬 뒤에만
  healthy가 된다. 같은 race가 `app-db-runtime-role`의 `depends_on: service_healthy`, 개발용 `infra/docker-compose.yml`, CI
  `api.yml` postgres service의 `--health-cmd`에도 있어 함께 고쳤다. `pg_isready`는 인증 거절도 "응답함"으로 보므로 password가 필요 없다.
- 검증(WSL docker, 새 project마다 `up --wait app-postgres` 직후 `DROP DATABASE pinvi`, 각 15회): 수정 전 15/15가 초기화 도중
  풀렸고(로그의 ready 줄 1개) 10/15 실패 — "being accessed" 6회(한 번은 `pg_stat_activity`에 `psql: CREATE EXTENSION IF NOT
  EXISTS postgis;`가 직접 잡힘), DROP 성공 뒤 init script가 죽어 컨테이너가 내려간 exit 137 4회. 수정 후 15/15 초기화 완료 뒤
  풀렸고(ready 줄 3개) 0/15 실패. 실제 시험도 WSL(passwordless sudo)에서 반복 통과했다.
- 다음: 없음. 운영 healthcheck 의미는 같다(실제 서버가 TCP로 응답).
