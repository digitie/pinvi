# 코딩 / DB / 테스트 규약

본 디렉토리는 v1 `skills/*.ko.md`를 Pinvi v2 컨텍스트로 정리한 규약 모음.
**모든 AI agent와 사람이 본 규약을 PR 제출 전 확인**.

## 1. 인덱스

| 파일                                   | 범위                                                             |
| -------------------------------------- | ---------------------------------------------------------------- |
| [coding-style.md](./coding-style.md)   | Python (FastAPI/Pydantic/SQLAlchemy) + TypeScript (Next.js) 규칙 |
| [database.md](./database.md)           | PostgreSQL/PostGIS/Alembic 규칙 (Pinvi app schema)               |
| [testing.md](./testing.md)             | pytest / Vitest / Playwright 매트릭스                            |
| [geospatial.md](./geospatial.md)       | 좌표 / SRID / lon-lat / fuzzy 금지                               |
| [normalization.md](./normalization.md) | 정규화 패턴 (1NF~BCNF + denorm)                                  |

## 2. 우선순위

- 본 규약과 SPEC V8 / ADR가 충돌하면 **accepted ADR 우선** (가장 최근 결정). `docs/decisions.md`
  끝 번호 색인에 원래 상태가 accepted로 적힌 옮긴 결정도 같다 — 충돌하면 멈추고 묻는다
- 코드 구체적 패턴이 본 규약에 없으면 → 본 디렉토리의 해당 규약 문서에 추가
- 컨벤션 변경은 PR로 한다. 구조에 영향을 주는 변경만 ADR(`docs/decisions.md`)을 함께 쓴다

## 3. AI agent 작업 가이드

새 PR 작성 시:

- [ ] [coding-style.md](./coding-style.md) lint/typecheck 통과
- [ ] [database.md](./database.md) — schema 변경 시 constraint 이름 / collation / index
- [ ] [testing.md](./testing.md) — 테스트 매트릭스 (unit/integration/e2e)
- [ ] [geospatial.md](./geospatial.md) — 좌표 다룰 때 lon-lat 순서 / SRID 명시
- [ ] [normalization.md](./normalization.md) — 새 테이블 설계 시 1NF~BCNF 점검

## 4. ADR 목록에서 옮긴 작업 규칙 (모든 PR)

2026-12-01 ADR 범위 재정리로 `docs/decisions.md`에서 설계·정책 문서로 옮긴 결정 가운데, 기능과
상관없이 모든 PR·에이전트 작업을 구속하는 규칙이 있는 곳이다. 규칙의 현행 정본은 각 문서 머리 안내가 가리키는 문서다.

| 주제                                                        | 결정 원문(기록)                                                                                                                                                                                                                                     | 현행 정본                                                                   |
| ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| PR 절차 (main 직접 push 차단)                               | [pr-only-workflow.md](../runbooks/pr-only-workflow.md) (종전 ADR-007)                                                                                                                                                                               | `docs/agent-guide.md` §8                                                    |
| 문서 언어                                                   | [documentation-language-policy.md](../runbooks/documentation-language-policy.md) (종전 ADR-009)                                                                                                                                                     | `AGENTS.md` "문서 언어 정책"                                                |
| `AGENTS.md` ↔ `CLAUDE.md` 동기                              | [agent-entry-docs-sync.md](../runbooks/agent-entry-docs-sync.md) (종전 ADR-016)                                                                                                                                                                     | `AGENTS.md` "AI 에이전트 도구 지원"                                         |
| agent별 고정 worktree·CodeGraph                             | [codegraph-agent-worktrees-policy.md](../runbooks/codegraph-agent-worktrees-policy.md) (종전 ADR-017)                                                                                                                                               | `docs/runbooks/codegraph-worktrees.md`                                      |
| CI (GitHub Actions)                                         | [github-actions-ci.md](../runbooks/github-actions-ci.md) (종전 ADR-021)                                                                                                                                                                             | `.github/workflows/README.md`                                               |
| Linux 개발 환경·Playwright 실행 위치                        | [linux-only-dev-environment.md](../runbooks/linux-only-dev-environment.md) (종전 ADR-051)                                                                                                                                                           | `docs/dev-environment.md`                                                   |
| 공개 repo의 운영 도메인·호스트·시크릿 비커밋, dev/prod      | [ops-domain-env-injection.md](../runbooks/ops-domain-env-injection.md) (종전 ADR-047)                                                                                                                                                               | `AGENTS.md` "운영 도메인 / 시크릿 비노출"·`docs/runbooks/local-dev.md` §4.1 |
| 로컬 포트 값                                                | [local-port-policy.md](../runbooks/local-port-policy.md) (종전 ADR-042)                                                                                                                                                                             | `docs/runbooks/local-dev.md` §4.1·`docs/runbooks/docker-app.md` §0          |
| 좌표를 일반 로그(Loki·Sentry)로 보내지 않음                 | [user-location-acquisition.md](../architecture/user-location-acquisition.md) (종전 ADR-012)                                                                                                                                                         | `docs/architecture/user-location.md`                                        |
| VWorld 원문 키·외부 provider 인증 헤더를 로그에 남기지 않음 | [mobile-vworld-key-runtime-policy.md](../architecture/mobile-vworld-key-runtime-policy.md) 결정 3 (종전 ADR-045), [external-place-providers-display-only.md](../architecture/external-place-providers-display-only.md) 결정 2 (ADR-054의 설계 문서) | 같은 문서                                                                   |
| 로그의 개인정보 가림                                        | [pii-retention-destruction.md](../architecture/pii-retention-destruction.md) 결정 5 (ADR-083의 설계 문서)                                                                                                                                           | 같은 문서                                                                   |
| 화면에 새 데이터 출처를 붙이면 출처 고지를 함께 고침        | [data-sources-license-notice.md](../compliance/data-sources-license-notice.md) 결정 8 (종전 ADR-084)                                                                                                                                                | `docs/legal/data-sources.md`                                                |
| 문서의 책임 분담 표기·provider 정식 이름                    | [v1-asset-inventory.md](../architecture/v1-asset-inventory.md) 결정 3·5 (종전 ADR-014)                                                                                                                                                              | `docs/v1-to-v2-mapping.md`                                                  |

한 기능·화면에만 걸리는 규칙(지도 마커 색, 외부 provider 출처 표시, 출처 이미지 표시, Dagster job 표준 등)은
`AGENTS.md`의 "작업 종류별 다음 진입 문서" 표가 작업 종류마다 가리킨다.
