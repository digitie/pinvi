# CLAUDE.md — 1쪽 진입 요약

이 파일은 Claude(Claude Code, Claude Agent SDK)가 가장 먼저 읽어야 할 1쪽 요약이다.
정식 정책·결정은 `AGENTS.md`, `SKILL.md`, `docs/decisions.md`가 갖는다.

> **다른 AI 도구 호환성** (`docs/runbooks/agent-entry-docs-sync.md`, 종전 ADR-016):
> Codex / Antigravity 등은 `AGENTS.md`를 1차 진입으로 사용한다. 본 파일과 `AGENTS.md`는
> 같은 결정·룰·식별자를 반영해야 한다 — 한 쪽 갱신 시 다른 쪽도 동기 갱신 필수.
>
> **작업 원칙**: 모호한 요청은 중요한 가정을 드러내고, 해석에 따라 구현 방향이
> 크게 달라지면 먼저 확인한다. 요청을 완전히 해결하는 최소 코드만 작성하고,
> 일회성 추상화·요청 밖 기능·관련 없는 포맷 변경을 피한다. 변경은 리뷰 가능한
> 범위로 유지하며, 버그 수정은 재현과 목적이 분명한 검증으로 확인한다. 완전한
> 검증이 불가능하면 미검증 범위를 명확히 남긴다.
>
> **Worktree + CodeGraph** (`docs/runbooks/codegraph-agent-worktrees-policy.md`, 종전
> ADR-017 — git 실행 위치는 아래 개발 환경): Claude Code는 `pinvi-claude` 전용 worktree
> (예: `/mnt/f/dev/pinvi-claude`)에서만 작업. trunk 직접 편집 금지. 작업마다
> 브랜치만 새로 (`git fetch && git switch -c agent/claude-<task> origin/main`
> — 로컬 `main` ref는 trunk가 점유하므로 worktree에서는 `origin/main`을 직접 사용),
> Linux native `codegraph sync`로 인덱스 유지. 절차는
> `docs/runbooks/codegraph-worktrees.md`.
>
> **개발 환경** (`docs/runbooks/linux-only-dev-environment.md`, 종전 ADR-051): **모든
> 개발·git·CodeGraph는 Linux에서 수행**한다.
> 기존 `/mnt/f/...` worktree에 Windows `F:/...` 포인터가 남아 있으면 Linux에서
> `git worktree repair <path>`를 먼저 실행한다. `command -v codegraph`가 `/mnt/c/...`,
> `.exe`, `.cmd`를 가리키면 중지하고 Linux native 설치/PATH로 교정한다. 의존성 설치,
> `pytest`, Docker, dev server, lint/typecheck/build/Vitest도 Linux에서 실행한다.
> Playwright는 N150에서만 실행하고, 기본은 `scripts/n150-playwright-runner.sh` Docker
> runner다. N150 Docker runner와 host browser 실행이 모두 runtime/권한/네트워크 문제로
> 불가능하면 Windows로 우회하지 않고 gate를 중단하며 사유를 기록한다. 절차·함정은
> `docs/dev-environment.md`. **dev/prod 분리**(`docs/runbooks/ops-domain-env-injection.md`,
> 종전 ADR-047): 별도 지시가 없으면 작업 대상은 **dev**다.
> **dev**는 이 worktree에서 직접(`npm run dev:up`) 또는 ktdctl로
> 띄우며 **내부 주소 `127.0.0.1`의 12xxx 고정 포트**만 쓴다(외부 미노출). **prod**는
> `kor-travel-docker-manager`(`ktdctl`)로 컨테이너를 올리고 **공식 도메인**(gitignore된
> `infra/.env.prod`)을 적용한다. 로컬 장기 실행 12xxx 고정 포트는 PostgreSQL `5432`,
> API `12801`, 웹 `12805`, Dagster webserver `12802`, Dagster code-server(gRPC,
> ADR-069) `12803`, kor-travel-map API/Admin API `12701`,
> RustFS API `12101`, RustFS console `12105`다. **포트 충돌 정책**(종전 ADR-047): 고정 포트가
> 이미 점유돼 있으면 **새 포트로 바꾸지 않고**, prod/dev 무관하게 **강제종료 여부를
> 사용자에게 묻는다**. 사용자가 거부하면(또는 비대화형 기본) **작업을 중지**한다
> (`npm run dev:up`은 자동 종료하지 않음; `PINVI_DEV_FORCE_KILL=1`로만 비대화형 강제종료).
> Docker 빌드/실행은 `kor-travel-docker-manager`(`ktdctl`)를 1차 경로로 쓰고, 불가 시
> `scripts/docker-app.sh`로 폴백한다 (Docker 진입 경로·포트 정책의 현행 정본은 `docs/runbooks/docker-app.md` §0·
> `docs/runbooks/local-dev.md` §4.1 — 결정 원문은 종전 ADR-040·ADR-042).
>
> **CodeGraph Commands**
>
> - 인덱싱 초기화: `codegraph init -i` (worktree마다 1회)
> - 동기화 상태 확인: `codegraph status`
> - 새 task 시작 시: `codegraph sync`
>
> **Telegram 완료 알림 MCP** — PR을 만들면 최종 응답 전 `mcp-telegram` MCP의
> `send_message`(`entity` 기본 `me`)로 완료 요약 + PR 링크를 보낸다. credential은
> worktree 로컬 `.env.mcp-telegram`(gitignore, GitHub secret 미사용)에만 둔다. 모든
> agent(claude/codex/antigravity) 공통. 셋업 `docs/runbooks/codegraph-worktrees.md`,
> 규칙 `AGENTS.md` "Telegram 작업 완료 알림 MCP".
>
> **Code Style & Rules** — 컴포넌트 / 함수 / 서비스를 수정하기 전 반드시 CodeGraph
> 의 `codegraph_explore` 도구로 영향도를 먼저 평가한다. grep / Read fan-out 대신
> 한 번의 MCP 호출로 관련 심볼 source + 호출 관계를 본다. 보조: `codegraph_impact`
> (반경) / `codegraph_callers` (호출자) / `codegraph_trace` (경로).

## 1. 이 저장소가 하는 일

`Pinvi`는 한국 여행 계획·기록·공유 애플리케이션이다. 한국 공공 API에서 모은
지도·날씨·이벤트·가격·공지·경로·구역 데이터를 사용해 사용자 여행 계획 흐름을
제공한다.

**구성**: `apps/api` (FastAPI), `apps/web` (Next.js), `apps/mobile` (Expo Dev Client
앱, 활성 — Sprint M-1, SDK 58 / minSdk 24), `apps/etl` (Dagster) + `infra/`, `docs/`. 지도 feature 도메인은 본
저장소가 아니라 **별 저장소**
`kor-travel-map`이 소유한다. Pinvi ↔ `kor-travel-map`은 최신
`kor-travel-map` **OpenAPI HTTP 계약**으로 통신한다(ADR-026, API/Admin API
`12701`).

## 2. 현 단계

**Sprint 1~4 완료**. Sprint 4의 라이브 feature read / 지도 UI / CI 게이트는
머지됐고, **v0.1.0** tag/GitHub Release는 2026-06-13에 완료됐다. 현재 기준선은
post-v0.1.0 `Unreleased` 보강 진행 단계다. 이후 Sprint 5 (실시간 + ETL + Grafana embed + Backup 1차 → **v0.2.0**) → Sprint
6 (MCP 외부 인터페이스 + Backup UI 핫스왑 + Korean geofencing + T108 N150 병행
배포 + 법무 → **v1.0.0**). 릴리즈 마일스톤 표는 `docs/sprints/README.md`.

ADR 현황과 다음 번호는 `docs/decisions.md`가 정본이다 — 여기에 번호를 적지 않는다(다음 번호는 그
파일의 "다음 ADR 번호" 절). 2026-12-01 ADR 범위 재정리로 ADR 목록에는 시스템 전반에 걸치고
되돌리기 어려운 아키텍처 결정만 남았다. 목록에서 빠진 번호는 같은 파일 끝 "번호 색인(이관)"이
옮긴 문서(`docs/architecture/`·`docs/runbooks/`·`docs/compliance/`·`docs/archive/`)를 가리키고,
번호·절 제목·효력은 그대로다. 번호 인용은 ADR 또는 번호 색인이 가리키는 문서에서 찾는다(드물게 번호 체계가 다른
문서를 가리키는 경우는 그 ADR의 설계 문서 줄에 적었다).
ADR-077의 Map weather 플래그가 켜지면 관리자 weather-values도 사용자와 같은 Map 관측·예보를 읽고 특보만 직접 조회한다(#675). Map에 없는 원천 dataset_key는 null이며 false 지연 신호를 fresh로 단정하지 않는다.
**TDR(Trip Detail Rewrite)** 마스터 계획 = `docs/execplan/trip-detail-rewrite.md`.
2026-06-06 정합성 감사:
`docs/audit/2026-06-06-doc-impl-audit.md`.

v1 산출물 요약: `v1` 브랜치에 9개월간 누적된 `apps/`, `docs/`, `infra/`,
`scripts/`, `skills/`. v2가 가져오는 항목은 설계 문서·PR로 한 건씩 정하고, 아키텍처 결정일 때만
ADR로 남긴다(`docs/decisions.md` 머리의 규약이 ADR-001의 "한 건씩 ADR로"보다 앞선다).

## 3. 진입 순서

1. `AGENTS.md` — 지시 우선순위, DO NOT 룰
2. `SKILL.md` — 도메인 어휘, 자주 묻는 작업
3. `docs/sprints/README.md` — Sprint 1~N 계획
4. `docs/architecture.md` — 책임 경계 (Pinvi vs `kor-travel-map`)
5. `docs/resume.md` — 다음 한 작업
6. 최신 journal 3건 — 아직 접히지 않은 조각(`python3 ../kor-travel-common/tools/fragments.py --root . print journal`,
   머지 순서) → `docs/journal.md` 상단 순(`docs/tasks-rule.md` §11.4)
7. 관련 ADR (`docs/decisions.md`)

## 3.1 Sprint 4까지 PR 운영

새 PR이 올라오거나 draft가 `ready_for_review`로 전환되면
`docs/runbooks/pr-review-sprint4.md`를 따른다. 리뷰 후 상세 코멘트를 남기고,
필요한 코드 수정·기반 라이브러리 PR·Pinvi sync·검증·머지까지 이어간다.
변경량 최소화보다 Sprint 1~4를 버틸 설계 정합성을 우선한다.
`.github/workflows/codex-pr-monitor.yml`이 외부 API key 없이 5분마다 열린 PR을
감시하고 review reminder를 남긴다. 실제 리뷰는 에이전트 또는 사람이 수행한다.

## 4. 의존 스택 (v2 확정 골격)

- 백엔드: Python 3.12 / FastAPI / Uvicorn / SQLAlchemy 2 async / asyncpg /
  Pydantic v2 / httpx + tenacity / Alembic / Dagster / kor-travel-map OpenAPI HTTP client
- 프론트엔드: Next.js 15 (App Router) + React 19 + TanStack Query v5 + Zustand +
  React Hook Form + Zod + shadcn/ui + Tailwind + **`vworld-map-web`**
  (`maplibre-vworld-react` Web 패키지, VWorld + MapLibre GL JS, ADR-046)
- 모바일: Expo SDK 58 + Expo Router + **Expo Dev Client** + EAS Build + React Native
  New Architecture + NativeWind. Expo Go는 사용하지 않고 Android `minSdkVersion`은
  24 이상이다(ADR-043, SDK 56+ 요구). SDK 58 + RN 0.88.1 상향은 T-352/T-353.
- 인프라: PostgreSQL 16 + PostGIS 3.5 + pg_trgm + pgcrypto / RustFS (S3 호환)
  / Docker Compose / N150 16GB 단일 운영 (ADR-067)
- 패키지 매니저: 백엔드 `uv`, 프론트 `npm`(workspaces)

## 5. 절대 금지 (가장 중요한 6개)

1. **main에 직접 push 금지** — 모든 변경은 feature branch + PR.
2. **`kor-travel-map`의 `feature`/`provider_sync` schema에 Pinvi가
   직접 DDL/migration 금지** — 해당 schema는 `kor-travel-map`이 소유.
   Pinvi는 `app` schema와 자체 도메인만 관리한다.
3. **Pinvi에서 provider raw → DTO 변환 직접 작성 금지** —
   `kor-travel-map.providers`에 위임. 새 provider는 그쪽 저장소에 PR.
   **날씨는 이관 후 `kor-travel-weather`가 같은 역할을 맡는다(ADR-068)** — 위임처만
   바뀌고 "Pinvi는 원천을 파싱하지 않는다"는 원칙은 동일하다.
4. **Pinvi 사용자 경로에서 `kor-travel-map` import 금지** — feature read/write
   request는 `PINVI_KOR_TRAVEL_MAP_API_BASE_URL`의 OpenAPI HTTP 계약을 호출한다.
5. **Windows git / Windows CodeGraph shim 사용 금지** — 개발·git·CodeGraph·테스트·
   docker·의존성은 Linux에서 실행한다. Playwright는 N150에서만 실행하며 N150이 불가하면
   gate를 중단한다(종전 ADR-051, `docs/dev-environment.md`).
6. **trunk** (`/mnt/f/dev/pinvi`, `~/pinvi-workspaces/pinvi`) **에 AI 도구가
   체크아웃 / 편집 금지** — Claude는 `pinvi-claude` worktree에서만 작업 (종전 ADR-017,
   `docs/runbooks/codegraph-worktrees.md`).

전체 룰은 `SKILL.md` §4, `AGENTS.md`.

## 6. 작업 후 체크리스트 (1줄)

`pytest -q` + `ruff check` + `mypy --strict` (`apps/api`, Linux) + `npm run
lint` + `npm run typecheck` (`apps/web`, Linux) + Playwright는 N150 전용 +
journal 조각 `docs/journal.d/<브랜치>.md` (+ ADR/`changelog.d/` 조각/OpenAPI 해당 시 — `journal.md`·`resume.md`·`CHANGELOG.md`는
PR에서 직접 고치지 않고 docs 전용 접기 PR이 머지 순서대로 접는다, `docs/tasks-rule.md` §11) +
**remote 푸시 직전 보안 감사**(`git diff --cached` 비밀/민감값 스캔 — 걸리면 push 금지. AGENTS.md "remote 푸시 전 보안 감사").

> **민감 운영 노트(LOCAL ONLY)**: prod 노드 접근/실 도메인/반복 배포 실수는 gitignore된
> `docs/deploy-runbook.local.md`(`*.local.md`, kor-travel-concierge 동일 패턴)에 둔다. git 미전파 → 각
> worktree에 수동 복사(AGENTS.md "prod 배포 & 민감 운영 노트"). 운영 배포는 GHCR 없이
> `ktdctl pinvi --build`(`docs/runbooks/deploy.md`).

## 7. 빠른 문서 검색

| 무엇을 하려는가                                 | 어디 보나                                                                                                                                                                                                                                                                                                                                                               |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API endpoint 구현 / 변경                        | `docs/api/<도메인>.md` + `docs/api/common.md` + rate limit `docs/architecture/http-rate-limit-postgres-bucket.md`                                                                                                                                                                                                                                                       |
| DB schema 변경                                  | ADR-071(migration forward-only, 운영 DB 재기준화 없음) + `docs/postgres-schema.md` + `docs/conventions/database.md` + 파기 migration `docs/architecture/pii-retention-destruction.md` 결정 7, 이력 `docs/architecture/alembic-rebaseline-0100-0101.md`(종전 ADR-065)                                                                                                    |
| kor-travel-map OpenAPI 호출 (feature 데이터)    | `docs/integrations/kor-travel-map-rest-api.md` (REST 계약 정본 + 연결 작업) + `docs/kor-travel-map-integration.md` (패턴 개요) + feature 상태 표시 `docs/architecture/trip-poi-feature-resolution-states.md`, 계약 재vendor `docs/architecture/map-service-provenance-artifact.md`, cache target token `docs/architecture/cache-target-command-consumer-scope-split.md` |
| 날씨 (`kor-travel-weather` 연동)                | `docs/integrations/kor-travel-weather.md` (ADR-068, 이관 완료) + `docs/execplan/t-359-weather-source-cutover.md` + ADR-068 설계 문서 `docs/architecture/weather-source-kor-travel-weather.md`                                                                                                                                                                           |
| Geocoding (주소/좌표/행정구역)                  | `docs/integrations/kor-travel-geo.md` (ADR-025, kor-travel-geo v2 REST 직접) + `docs/architecture/geocoding-open-decisions.md` + 좌표 범위 `docs/architecture/coordinate-range-rectangles.md`                                                                                                                                                                           |
| 외부 통합 (이메일/OAuth/AI companion 호출 계약) | `docs/integrations/<서비스>.md` + Kakao/Naver `docs/architecture/external-place-providers-display-only.md`, 상세 외부 보강 `docs/architecture/feature-detail-card-projection.md`                                                                                                                                                                                        |
| Frontend UI                                     | `docs/architecture/frontend.md` + `DESIGN.md` + trip 지도 마커 색·일자 값 `docs/architecture/trip-day-display-model.md`, 프로덕션 빌드 `docs/architecture/nextjs-production-build-webpack.md`                                                                                                                                                                           |
| 지도 (`vworld-map-web`)                         | `docs/integrations/maplibre-vworld.md` + `docs/design/marker-palette.md` + 라이브러리 갱신 `docs/architecture/web-map-client-vworld-map-web.md`·`docs/architecture/mobile-map-engine-vworld-map-rn.md`, 모바일 키 발급 `docs/architecture/mobile-vworld-key-runtime-policy.md`                                                                                          |
| Admin 콘솔                                      | `docs/api/admin.md` + `docs/runbooks/admin.md` + 카테고리 표시 보정 `docs/architecture/category-mapping-presentation-override.md`                                                                                                                                                                                                                                       |
| ETL asset                                       | `docs/runbooks/etl.md` + `docs/architecture/dagster-etl-bridge.md` + app-owned job 표준 `docs/architecture/app-owned-dagster-job-standard.md`                                                                                                                                                                                                                           |
| 사용자 위치 사용                                | `docs/architecture/user-location.md` + `docs/compliance/lbs-act.md` + 위치 획득 `docs/architecture/user-location-acquisition.md`, 좌표 출처·동의 게이트 `docs/architecture/location-coord-source-consent-gate.md`                                                                                                                                                       |
| Notice plan (추천 여행)                         | `docs/architecture/notice-plans.md` + `docs/api/notice-plans.md` + `docs/architecture/curated-trip-plan-sources.md`, `docs/architecture/curated-trip-plans-naming.md`, `docs/architecture/notice-plan-domain-migration.md`                                                                                                                                              |
| 인프라 / 배포                                   | `docs/runbooks/{local-dev,docker-app,deploy}.md` (N150 단일 운영 — ADR-067) + 운영 도메인·시크릿 `docs/runbooks/ops-domain-env-injection.md`, 포트 `docs/runbooks/local-port-policy.md`, DB bootstrap 접속 대상 `docs/architecture/shared-postgres-bootstrap-endpoint.md`                                                                                               |
| 릴리즈 마일스톤                                 | `docs/sprints/README.md` (v0.1.0 / v0.2.0 / v1.0.0 표)                                                                                                                                                                                                                                                                                                                  |
| MCP 외부 인터페이스                             | `docs/architecture/mcp-server.md` + `docs/runbooks/mcp-server.md` (ADR-019, Sprint 6)                                                                                                                                                                                                                                                                                   |
| 한국 전용 geofencing                            | `docs/architecture/korea-only-policy.md` + `docs/runbooks/korea-only.md` (ADR-018, Sprint 6)                                                                                                                                                                                                                                                                            |
| Backup / Restore                                | `docs/architecture/backup-restore.md` + `docs/runbooks/backup-restore.md` (종전 ADR-022, Sprint 5~6)                                                                                                                                                                                                                                                                    |
| Admin Grafana embed                             | `docs/runbooks/grafana-admin-embed.md` (Sprint 5)                                                                                                                                                                                                                                                                                                                       |
| Worktree + CodeGraph 운영                       | `docs/runbooks/codegraph-worktrees.md` (정책 원문 `docs/runbooks/codegraph-agent-worktrees-policy.md`, 종전 ADR-017)                                                                                                                                                                                                                                                    |
| 개발 환경 (Linux git + CodeGraph)               | `docs/agent-workflow.md` (런북) + `docs/dev-environment.md` (정책 원문 `docs/runbooks/linux-only-dev-environment.md`, 종전 ADR-051)                                                                                                                                                                                                                                     |
| 환경/도구 실패 패턴                             | `docs/agent-failure-patterns.md`                                                                                                                                                                                                                                                                                                                                        |
| 컴플라이언스 / PII                              | `docs/compliance/{lbs-act,pipa,data-policy}.md` + 보존기한 파기 `docs/architecture/pii-retention-destruction.md`                                                                                                                                                                                                                                                        |
| 장소 상세 출처·라이선스 표시                    | `docs/compliance/data-sources-license-notice.md` + `docs/compliance/place-source-image-license-display.md` + `docs/compliance/unverified-heritage-images.md` + `docs/architecture/place-wikipedia-introduction.md` + `docs/architecture/map-secondary-sources-display.md`                                                                                               |
| 테스트 작성                                     | `docs/conventions/testing.md`                                                                                                                                                                                                                                                                                                                                           |
| Sprint 작업                                     | `docs/sprints/SPRINT-<N>.md`                                                                                                                                                                                                                                                                                                                                            |
| 결정 / ADR                                      | `docs/decisions.md` (ADR 목록 + 끝의 번호 색인 — 옮긴 결정은 색인이 가리키는 문서)                                                                                                                                                                                                                                                                                      |
| v1과 비교                                       | `docs/v1-to-v2-mapping.md`                                                                                                                                                                                                                                                                                                                                              |

자세한 진입 순서는 `AGENTS.md` "AI Agent 작업 진입 절차".

ADR-078은 여행 휴지통30일·보존 첨부 과금·영속 업로드/GC를 정의하고, 영구 정리의 실행은 ADR-083(운영자 승인 뒤 예약 실행)을 따른다(#667). 운영 최종 검증은 Claude Code가 담당한다.

## 2026-11-11 공통 UI·모바일 스타일 이관

사용자 승인으로 관리자 표/Radix 프리미티브는 @kor-travel/ui0.2.0을 소비한다. 모바일은 NativeWind5.0.0-rc.1/react-native-css3.1.0-rc.1 및 웹과 동일 Tailwind/PostCSS4.3.5로 이관한다(ADR-079). 실제 검증과 한계는 docs/reports/mobile-nativewind5-20261111.md에 기록한다.

지도3종은 apps/web/vendor의 core1.0.1/web1.0.3/RN1.0.1 동일 tgz와 source9a7a348b02d61969b394c681b024d5851eef836b를 공유한다(GPL-3.0-only 고지·src 포함). 모바일의 .native는 RN, .web은 SSR 이후 public web 어댑터를 사용한다. 실제 상대file/SHA512는 각 common-artifacts.json과 lock을 따른다.

2026-11-12 공개 Dialog/ConfirmDialog와 AppShell 더보기도 common Radix 어댑터로 이관했다. 별도 portal/trap/inert/scroll/전역dismiss 엔진은 사용하지 않는다. 실제 c8 단일pack·잔여gate는 docs/reports/common-unification-20261111.md가 정본이다.
