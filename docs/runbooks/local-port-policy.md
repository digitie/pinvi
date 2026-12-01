# 로컬 포트 정책은 `kor-travel-docker-manager` target 대역을 따른다

> 이 문서는 종전 **ADR-042**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 정책 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-042 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/runbooks/local-dev.md` §4.1](local-dev.md)·[`docs/runbooks/docker-app.md` §0](docker-app.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-06-13
- **결정자**: 사용자 + Codex

### 컨텍스트

ADR-037은 Pinvi API/Web과 `kor-travel-map`을 각각 `12501`/`12505`/`12301`에 고정했다.
하지만 `kor-travel-docker-manager`가 TripMate 계열 공용 target registry와
`docs/ports.md`를 정리하면서 `db → storage → gra → cadv → prom → geo → conc → map → pinvi`
순서의 100 단위 포트 대역을 정본으로 제공한다. Pinvi가 예전 포트를 계속 쓰면
`kor-travel-geo`, `kor-travel-map`, 공용 observability와 충돌한다.

### 결정

- 로컬 포트 정책의 source of truth는 `kor-travel-docker-manager`
  `config/docker-targets.yml`과 `docs/ports.md`다.
- PostgreSQL host 포트는 표준 `5432`를 유지한다.
- RustFS host 포트는 API `12101`, console `12105`를 유지하되, 컨테이너 내부 포트는
  docker-manager와 같이 API `9000`, console `9001`을 사용한다.
- 공용 observability는 Grafana `12205`, cAdvisor `12301`, Prometheus `12401`을 사용한다.
- `kor-travel-geo`는 API `12501`, Web UI `12505`를 사용한다. Pinvi의
  `PINVI_KOR_TRAVEL_GEO_BASE_URL` 기본값은 `http://localhost:12501`이다.
- `kor-travel-concierge`는 API `12601`, MCP `12602`, Web UI `12605` 대역을 사용한다.
  Pinvi는 이 서비스를 직접 호출하지 않는다.
- `kor-travel-map`은 API/Admin API `12701`, Dagster `12702`, Web UI `12705`를 사용한다.
  Pinvi의 `PINVI_KOR_TRAVEL_MAP_API_BASE_URL`과
  `PINVI_KOR_TRAVEL_MAP_ADMIN_BASE_URL` 기본값은 `http://localhost:12701`이다.
- Pinvi 자체 로컬 포트는 API `12801`, Dagster dev `12802`, Web UI `12805`다.
  docker-manager가 현재 Pinvi Dagster를 관리하지 않으므로 Dagster는 Pinvi 대역의
  추가 service 포트(`+2`)로 배정한다.
- `kor-travel-docker-manager` 자체 Backend API와 Dashboard는 `12901`, `12905`를 사용한다.
- Docker 실행 1차 경로는 `ktdctl srv --build`이며, Pinvi 폴백 스크립트와 compose도 같은
  포트 계약을 따른다.

### 근거

- 모든 TripMate 계열 앱이 같은 포트 대역 규칙을 공유해야 동시 기동과 포트 점유 정리가
  예측 가능하다.
- Pinvi API가 `12501`을 계속 쓰면 새 `kor-travel-geo` API 대역과 충돌한다.
- `kor-travel-map` API/Admin API가 `12701`로 이동했으므로 Pinvi HTTP client 기본값도
  같은 host 포트를 바라봐야 한다.

### 결과

- ADR-037의 포트 고정값은 본 ADR이 supersede한다.
- `.env.example`, API settings, Web 기본 API URL, Playwright mock, Docker compose,
  dev/smoke/deploy scripts, runbook 문서가 `kor-travel-docker-manager` 대역과 정렬된다.
- 기존 로컬 `.env`에 예전 포트가 남아 있으면 새 기본값을 덮어쓰므로 수동 정리가 필요하다.

### 참조

- `kor-travel-docker-manager/config/docker-targets.yml`
- `kor-travel-docker-manager/docs/ports.md`
- `docs/runbooks/docker-app.md`
- `docs/runbooks/local-dev.md`
- `.env.example`
- `infra/docker-compose.yml`
- `infra/docker-compose.app.yml`
