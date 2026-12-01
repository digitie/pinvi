# Docker 빌드/실행은 kor-travel-docker-manager를 1차 경로로 쓰고 docker-app.sh로 폴백한다

> 이 문서는 종전 **ADR-040**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 기능·원천 단위의 설계 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-040 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/runbooks/docker-app.md` §0](docker-app.md)이고 변경도 거기에 쓴다.

- **상태**: accepted
- **날짜**: 2026-06-13
- **결정자**: 사용자
- **컨텍스트**: Pinvi가 의존하는 Docker 인프라(통합 PostgreSQL/PostGIS, RustFS,
  Grafana, cAdvisor, Prometheus, `kor-travel-geo` API/Web)는 `kor-travel-map`,
  `kor-travel-concierge`, `kor-travel-geo`와 공용이다. 이 공용 인프라는 별도 저장소
  `kor-travel-docker-manager`가 `ktdctl` CLI / API / 대시보드와
  `config/docker-targets.yml` target registry로 일괄 관리한다(`docker compose up -d`
  - idempotent 초기화). 그동안 Pinvi 문서는 `scripts/docker-app.sh`만 Docker 진입으로
    안내해 공용 인프라와 앱 컨테이너 경로가 분리되지 않았다.
- **결정**:
  - **Docker 빌드/실행의 1차 경로는 `kor-travel-docker-manager`**다. 공용 의존 인프라와
    Pinvi API/Web 앱 컨테이너는 `ktdctl srv --build`로 올린다(`srv`는 `pinvi` target의
    짧은 별칭, db→storage→gra→cadv→prom→geo→conc→map→pinvi 누적).
  - **Pinvi 폴백 app smoke**는 `infra/docker-compose.app.yml` +
    `scripts/docker-app.sh build/up/smoke`가 맡는다. docker-manager가 없거나 Pinvi app만
    격리 검증해야 할 때 사용한다.
  - **폴백**: `kor-travel-docker-manager` 미설치/미기동, `ktdctl` 부재, WSL/네트워크
    문제 등으로 1차 경로를 쓸 수 없으면 `scripts/docker-app.sh`(공용 인프라 일부는
    `infra/docker-compose.yml`)로 진행한다. 폴백 시 포트 정책(ADR-042)을 유지한다.
- **결과**: 공용 인프라와 Pinvi 앱 컨테이너는 한 곳(`ktdctl`)에서 일관되게 올라가고,
  docker-manager가 없는 환경에서도 Pinvi 저장소 스크립트 폴백으로 막히지 않는다.
- **참조**: `docs/runbooks/docker-app.md` §0, `CLAUDE.md`, `AGENTS.md`,
  `kor-travel-docker-manager/docs/docker-management.md`, `scripts/docker-app.sh`,
  `infra/docker-compose.app.yml`.
