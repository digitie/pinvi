# 로컬 고정 포트는 5432/12101/12105/12301/12501/12505로 재배정한다

> 이 문서는 종전 **ADR-037**이다. ADR 기준(시스템 전반에 걸치고 되돌리기 어려운 아키텍처 결정)에 들지 않는 정책 결정이라 2026-12-01에 ADR 목록에서 이 문서로 옮겼다.
> 본문은 원문 그대로이며 `결정 N`·`§N` 번호와 절 제목도 그대로다 — 코드·문서의 `ADR-037 …` 인용은 이 문서를 가리킨다. 본문의 "이 ADR"은 이 문서를 뜻하고, 상태 표기는 옮길 당시의 기록이다.
> 옮겼다고 결정의 효력이 바뀌지는 않는다. 이 문서는 옮긴 날 기준 기록이며 더 고치지 않는다 — 규칙·스펙의 현행 정본은 [`docs/runbooks/local-dev.md` §4.1](../runbooks/local-dev.md)이고 변경도 거기에 쓴다.

- **상태**: superseded by ADR-042
- **날짜**: 2026-06-12
- **결정자**: 사용자
- **컨텍스트**: Sprint 1~4 동안 Pinvi dev/API/Web/RustFS/kor-travel-map 포트가 여러 차례
  바뀌었고, 일부 문서에는 kor_travel_map admin UI 포트와 admin API base가 섞여 남았다.
  2026-06-12 기준 Docker 설정도 새 포트로 다시 로드되었으므로, 저장소의 설정·런북·문서
  전체가 같은 고정값을 따라야 한다.
- **결정**:
  - PostgreSQL host/container 포트는 표준 `5432`를 사용한다.
  - RustFS API는 `12101`, RustFS console은 `12105`를 사용한다.
  - `kor-travel-map` API/Admin API는 `12301`을 사용한다. Pinvi의
    `PINVI_KOR_TRAVEL_MAP_API_BASE_URL`과 `PINVI_KOR_TRAVEL_MAP_ADMIN_BASE_URL` 기본값은
    모두 `http://localhost:12301`이다.
  - 이전 agent/ai-companion 서비스는 `kor-travel-concierge`로 이름이 바뀌었고 Pinvi와의
    직접 관계를 끊는다. Pinvi는 agent API 포트를 예약하지 않고 `PINVI_AGENT_API_BASE_URL`도
    노출하지 않는다.
  - 본 저장소 Pinvi API는 `12501`, Web UI는 `12505`를 사용한다.
  - Dagster UI는 기존 고정 포트 `9023`을 유지한다.
- **결과**: 로컬 개발, Docker smoke, 문서 예시, 환경변수 기본값이 같은 포트 집합을
  공유한다. kor_travel_map admin API는 `12301`로 명확해져, 과거 admin UI 포트와 혼동하지 않는다.
- **참조**: `AGENTS.md`, `CLAUDE.md`, `.env.example`, `infra/docker-compose.yml`,
  `infra/docker-compose.app.yml`, `scripts/dev-up.sh`, `scripts/docker-app.sh`,
  `docs/runbooks/README.md`.
