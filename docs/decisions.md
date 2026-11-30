# decisions.md — ADR (Architecture Decision Records)

이 문서는 `Pinvi`의 누적 ADR이다. 결정이 뒤집힐 때도 이전 기록은 지우지 않고
`superseded by ADR-XXX`로 표시한다. 각 ADR은 PR과 함께 커밋되어 코드/문서/결정이
동기된다.

`kor-travel-map`의 ADR과 충돌·연계가 있으면 양쪽 ADR이 서로 참조한다.

## ADR-001: v1은 `v1` 브랜치 보존, main은 v2로 재시작

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: v1은 9개월 운영하면서 FastAPI 백엔드, Next.js 프론트, Dagster
  ETL, Admin 콘솔, 다수의 provider 어댑터, 광범위한 docs를 축적했지만 다음
  문제가 누적되었다:
  - 지도 feature 도메인이 `apps/api` 안에 직접 박혀 있어 책임이 흐림.
  - provider raw → DTO 변환이 `apps/api/app/etl/<provider>/`에 산재.
  - WSL/NTFS 작업 흐름이 ext4 직접 작업본 vs WSL 미러로 두 번 바뀜.
  - skill/runbook/decisions 사이의 일관성이 흐려짐.
- **결정**: 현재 main의 모든 commit을 `v1` 브랜치에 보존하고, main은 같은 시점에서
  분기 후 대량 삭제 + v2 골격 신규 작성으로 다시 시작한다.
  - 지도 feature 도메인은 별 저장소 `kor-travel-map`으로 완전 분리한다
    (`kor-travel-map`의 ADR-001 mirror).
  - Pinvi ↔ `kor-travel-map`은 함수 직접 호출 (`kor-travel-map` ADR-003).
  - v1의 개별 자산(예: 인증 라우트, Admin 콘솔, Resend 통합)은 v2에서 한 건씩
    ADR로 결정하고 가져온다.
- **근거**:
  - 책임 경계(Pinvi vs `kor-travel-map`)를 처음부터 명확히 박는다.
  - v1 코드를 완전히 폐기하지 않음 — `v1` 브랜치 + git history로 복구 가능.
  - 새 에이전트가 main만 봐도 v2 의도가 명확.
- **결과 (긍정)**:
  - 의존 계층, 책임 경계, 작업 흐름을 처음부터 일관되게 박을 수 있다.
  - v1의 부분 폐기/유지 결정을 ADR로 명시적으로 박는다.
- **결과 (부정)**:
  - main의 워킹트리에는 직전 9개월 코드가 보이지 않는다 (`v1` 브랜치 참고 필요).
  - 일부 v1 코드를 v2에 가져올 때 cherry-pick 대신 재작성이 필요.
- **후속**:
  - `v1` 브랜치 origin push 완료 (T-000).
  - v2 골격(README/AGENTS/CLAUDE/SKILL + docs/) 작성 (본 PR).
  - Sprint 1 진입 PR에서 `apps/` scaffolding 박음.

## ADR-002: Pinvi ↔ `kor-travel-map`은 함수 직접 호출 (REST 없음)

- **상태**: superseded by ADR-026
- **날짜**: 2026-05-25
- **결정자**: 사용자
- **컨텍스트**: 지도 feature 도메인을 별 저장소로 분리하기로 했다(ADR-001).
  Pinvi가 그 라이브러리를 어떻게 호출할지 결정 필요. 선택지:
  - (A) HTTP 마이크로서비스로 띄우고 REST 호출
  - (B) 같은 venv에 `pip install`해서 함수 직접 호출
- **결정**: (B) `pip install` + 함수 직접 호출. `kor-travel-map` ADR-003 mirror.
- **근거**:
  - 두 코드베이스가 같은 운영 환경(Odroid 단일 노드)에서 동작 → HTTP overhead 무의미.
  - 직렬화/역직렬화 비용 없음 — Pydantic DTO 직접 전달.
  - DB connection pool/transaction 공유 가능.
- **결과 (긍정)**: 운영 단순화 + 성능 향상 + 디버깅 용이 + 타입 안전성.
- **결과 (부정)**: 라이브러리 변경 시 Pinvi 재배포 필요 (단일 venv).
- **후속**:
  - `kor-travel-map` 의존은 `apps/api/pyproject.toml`에 git URL pin (`@<sha>`).
  - 라이브러리는 자체 client/engine을 생성하지 않고 모두 Pinvi에서 주입.
  - 사용 패턴은 `docs/kor-travel-map-integration.md`.

## ADR-003: `feature` / `provider_sync` schema는 `kor-travel-map`이 소유

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: 같은 PostgreSQL 데이터베이스(`pinvi`)에 두 저장소가 schema를
  나누어 가질 때 DDL/migration 책임을 어디에 두는지 결정 필요.
- **결정**:
  - `feature`, `provider_sync` schema의 DDL + Alembic migration은 `kor-travel-map`
    이 소유.
  - `app`, `ops` schema는 Pinvi가 소유.
  - `x_extension` schema는 운영자가 수동 부트스트랩 (PostGIS / pg_trgm / pgcrypto).
- **근거**:
  - 책임이 한 저장소에 몰리지 않게 분산.
  - Feature 스키마 변경은 라이브러리 PR에서 마이그레이션과 함께 박힌다 — 라이브러리
    버전 핀이 곧 schema 호환성 핀.
- **결과 (긍정)**: schema 책임이 명확. Pinvi가 라이브러리 schema에 함부로 손대지
  못한다.
- **결과 (부정)**:
  - 두 Alembic을 따로 돌려야 한다. 운영 절차에 추가 단계.
  - schema 간 외래키 참조 시 alembic dependency 순서를 잘 정해야 한다.
- **후속**:
  - 운영 절차에 `kor-travel-map alembic upgrade head` → PinVi
    `pinvi-admin-bootstrap` one-shot 순서 박음(2026-08-06 T-VN-41-F1D-C 전환).
  - `docs/postgres-schema.md`에 `app` schema만 기록. `feature` / `provider_sync`는
    그쪽 저장소의 `docs/postgres-schema.md`를 참조.

## ADR-004: WSL ext4 미러 단일 모델 (ext4 직접 작업본 vs export 모델 폐기)

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: v1 운영 중에 작업 모델이 두 번 흔들렸다:
  - 모델 A — WSL ext4 직접 작업본 (`~/dev/pinvi`)과 NTFS export
    (`/mnt/f/dev/pinvi`)
  - 모델 B — NTFS 직접 작업 + WSL 미러 테스트
    v1의 마지막 상태(codex/wsl-test-mirror-docs)는 모델 B로 정렬되어 있다.
- **결정**: **모델 B (WSL 미러)**를 v2의 표준으로 박는다.
  - 작업 디렉토리는 NTFS (`F:\dev\pinvi`) — 사용자의 일상 작업 위치.
  - WSL2 미러 (`~/pinvi-workspaces/pinvi`) — `git`/`pytest`/`docker`/`npm`
    등 실행 위치.
  - 명령 전후로 rsync로 양방향 동기.
- **근거**:
  - 사용자가 NTFS에서 IDE/탐색기를 자연스럽게 사용한다.
  - WSL2 ext4가 inotify/I/O 성능 + 파일 권한에 안전.
  - "직접 작업본" 모델은 NTFS의 변경을 ext4로 가져오는 흐름이 모호 — "미러" 모델은
    rsync 한 방향만 보면 된다.
- **결과 (긍정)**: 작업 흐름이 단순. NTFS는 view, ext4 미러는 작업.
- **결과 (부정)**: rsync 단계가 명령 전후로 필요. 누락 시 stale state.
- **후속**:
  - `docs/dev-environment.md`에 rsync 절차 박음.
  - `AGENTS.md` "개발 환경 정책" 갱신.
  - PowerShell `rg.exe` 금지, WSL `rg` 강제.

## ADR-005: provider raw → DTO 변환은 `kor-travel-map`에 위임 (Pinvi 어댑터 제거)

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: v1에는 `apps/api/app/etl/<provider>/sources.py`, `loaders.py`,
  `opinet_source.py` 등 provider raw → 내부 모델 변환이 직접 박혀 있었다.
- **결정**: v2에서는 그 책임을 모두 `kor-travel-map.providers`로 이전한다.
  Pinvi에는 `KorTravelMapGateway` / `KorTravelMapAdapter` 같은 wrapper class를 두지
  않는다 (`kor-travel-map` ADR-006 mirror).
- **근거**:
  - 같은 provider에 대해 두 곳에서 변환 로직을 유지하지 않는다.
  - dedup / source_link / feature_id 정책이 라이브러리에 일관되게 박혀 있다.
  - 라이브러리 단위 테스트가 fixture 기반으로 가능.
- **결과 (긍정)**: Pinvi `apps/api`의 코드량 감소. provider 추가 시 작업 위치가
  하나.
- **결과 (부정)**: 새 provider는 라이브러리에 PR을 먼저 보내야 함. 두 단계 PR.
- **후속**:
  - Dagster asset 코드 (`apps/etl/assets/<name>.py`)는 얇은 어댑터로만 — provider
    client 주입 + `AsyncKorTravelMapClient` 호출 + 로깅.
  - v1의 provider 어댑터 코드는 cherry-pick하지 않는다 — 라이브러리 ADR-006 후속
    으로 재작성.

## ADR-006: Dagster code location 분리 (`apps/etl` 독립)

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: v1은 `apps/api/app/dagster_etl/`에 asset/job/schedule이 있었다.
  Dagster 데몬과 FastAPI 프로세스가 같은 코드 위치를 공유했다.
- **결정**: v2에서는 Dagster code location을 `apps/etl/`로 분리한다. FastAPI는
  Dagster 코드를 import하지 않는다.
- **근거**:
  - Dagster 데몬 재시작이 FastAPI 재시작과 결합되지 않는다.
  - `apps/etl`의 의존성(`dagster`, `dagit`)이 `apps/api`의 venv에 들어가지 않는다.
  - Dagster code location 표준 패턴.
- **결과 (긍정)**: 분리된 venv + 별도 컨테이너 + 재시작 독립.
- **결과 (부정)**: 두 venv 유지 — `apps/api`와 `apps/etl` 모두 `kor-travel-map`
  의존성을 갖는다.
- **후속**:
  - `infra/docker-compose.yml`에 `dagster` 서비스 정의.
  - `apps/etl/pyproject.toml` 신설 (코드 작성 단계).
  - schedule/sensor는 `apps/etl/definitions.py`에 등록.

## ADR-007: PR-only workflow + main branch protection

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자
- **컨텍스트**: v1은 일부 직접 push와 일부 PR이 섞여 있었다. 운영자/에이전트가
  실수로 main에 push하는 경우가 발생.
- **결정**: 모든 변경은 feature branch + PR. main 직접 push 금지. GitHub branch
  protection으로 서버에서도 거부.
- **근거**:
  - 단일 작성자라도 PR 페이지에서 한 번 더 변경 확인.
  - 자동 status check(lint, test, import-linter, openapi drift)를 강제할 수 있다.
  - `kor-travel-map`과 동일 패턴(ADR-021).
- **결과 (긍정)**: 회귀 방지 + 자동 게이트 + 일관된 워크플로.
- **결과 (부정)**: 작은 docs 변경도 PR을 거쳐야 한다 — 약간의 오버헤드.
- **후속**:
  - 운영자가 GitHub branch protection 설정 (Require PR, Require approvals,
    Require status checks).
  - `docs/agent-guide.md` §8에 PR 워크플로 박힘.

## ADR-008: Postgres extension은 `x_extension` schema에 분리

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: PostGIS / pg_trgm / pgcrypto를 `public`에 설치하면 dump/restore,
  schema 비교, 권한 부여에서 혼선이 생긴다. `kor-travel-map`은 ADR-008로
  `x_extension`을 채택했다.
- **결정**: Pinvi도 동일하게 `x_extension` schema를 사용한다.
- **근거**:
  - `feature`/`provider_sync`/`app`/`ops` schema가 깨끗하게 비즈니스 데이터만 가진다.
  - search_path를 `public, x_extension`으로 두면 호출 측 코드 변경 없음.
- **결과 (긍정)**: 운영 schema dump가 깨끗. 권한 관리 단순.
- **결과 (부정)**: 첫 부트스트랩 시 `CREATE EXTENSION ... SCHEMA x_extension` 한 줄
  추가.
- **후속**:
  - `docs/dev-environment.md` §5에 부트스트랩 SQL 박음.
  - `apps/api/app/core/config.py`의 connect_args에 `search_path` 설정 박음
    (코드 작성 단계).

## ADR-009: 한국어 문서 정책 + 코드 식별자 영문 유지

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자
- **컨텍스트**: v1 문서는 한국어 중심이지만 일부 영문이 섞여 일관성이 흐려졌다.
- **결정**:
  - 모든 Markdown 문서는 한국어 산문.
  - 코드 식별자 / API 필드명 / 명령 / URL / 환경변수 / 라이브러리·provider 영어
    이름은 그대로 보존.
  - 새 문서는 기존 문서와 동일 규칙을 우선.
- **근거**:
  - 도메인 어휘(법정동, 시군구, 공공API)가 한국어 중심.
  - 외부 식별자를 한글로 번역하면 검색·grep가 불가능.
- **결과 (긍정)**: 일관성 + 가독성.
- **결과 (부정)**: 일부 영어권 협업자에게 진입 장벽 — 다만 본 저장소는 한국 도메인
  특화.
- **후속**: AGENTS.md "문서 언어 정책"에 박힘.

## ADR-010: SPEC V8 6편 채택 + 책임 분담 정정 반영

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: 외부에서 제공된 "여행 계획 서비스 SW 개발 명세서 V8" 6부작
  (`spec_v8_0_infrastructure` ~ `spec_v8_5_execution`)이 v1 시점에 작성되어
  `kor-travel-map` 분리 이전의 단일 모노레포 가정을 일부 포함한다. 다만
  원본의 후속 메모(M~R, 2026-05-16 ~ 2026-05-20)에는 이미 같은 책임 분리
  결정이 들어 있다. v2 골격 작성 후 본 SPEC을 어떻게 반영할지 결정 필요.
- **결정**:
  - SPEC V8 6편을 Pinvi v2의 작업 기준으로 채택한다.
  - 본 저장소에 `docs/spec/v8/` 디렉토리 신설 후 6편 적용 노트 작성 — 원본의
    의도를 v2 책임 분담(ADR-001/002/003)으로 재정리한다.
  - 단일 모노레포 가정 부분(예: `feature.features` schema가 Pinvi 안에 있다는
    문장)은 후속 메모와 ADR-003에 따라 `kor-travel-map`이 소유하는 것으로
    재해석. 원본을 수정하지 않고 본 저장소의 적용 노트에서 정리.
  - SPEC V8의 Sprint 1~6 계획(P장)을 본 저장소의 `docs/sprints/SPRINT-*.md`로
    가져온다. Sprint 3(Admin)이 Sprint 4(지도)보다 앞이라는 원본 결정 유지.
  - SPEC V8 N-7.2의 "WSL ext4 직접 작업본 + NTFS export" 모델은 ADR-004의 "WSL
    미러 단일 모델"로 정정 (v1 운영 중 발견한 양방향 동기 모호함 해소).
  - 16색 마커 팔레트(I-6)와 Airbnb 디자인 reference(`DESIGN.md` /
    `airbnb-marker-palette.html`)를 v1에서 가져와 `docs/design/`에 박는다.
- **근거**:
  - SPEC V8은 v1 시점의 작성이지만 도메인 정의/API/Admin/Sprint 계획이 매우
    구체적 — v2가 이를 모두 새로 작성할 필요 없다.
  - 원본의 후속 메모가 이미 책임 분리를 반영 — 추가 큰 결정 없이 적용 가능.
  - kor-travel-map과 정합 유지를 위해 본 저장소도 같은 분리 원칙을 박는다.
- **결과 (긍정)**:
  - Sprint 1~6 계획이 즉시 가용 — 별도 plan 작성 비용 없음.
  - API 명세 + DB schema 골격이 명확.
  - 위치정보법 / PIPA 컴플라이언스 항목이 명시됨.
- **결과 (부정)**:
  - SPEC V8의 일부 도메인 모델 문장이 책임 분리 이전 표현으로 남아 있어 본
    저장소 적용 노트가 cross-reference로 정리해야 한다.
  - 원본의 docx는 외부 저장소에 두고 본 저장소는 적용 노트만 가짐 — 원본
    갱신 시 동기 비용.
- **후속**:
  - `docs/spec/v8/{README, 00-infrastructure, 01-data, 02-backend, 03-frontend,
04-admin, 05-execution}.md` 신규 작성 (본 PR).
  - `docs/sprints/SPRINT-{2,3,4,5,6}.md` 신규 작성 (본 PR).
  - `docs/design/marker-palette.md` 신규 + 저장소 루트 `DESIGN.md` /
    `airbnb-marker-palette.html` 복원 (본 PR).
  - `docs/data-model.md`, `docs/postgres-schema.md`, `docs/architecture.md`,
    `docs/kor-travel-map-integration.md` 갱신 — SPEC V8 후속 메모와 정합.
  - 원본 docx는 운영자가 `refdocs/` 또는 외부에 보관. 본 저장소 git에는
    포함하지 않음.

## ADR-011: Frontend 스택 + Next.js / Expo 공용 패키지 구조

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: SPEC V8은 Next.js 15 + Zustand + TanStack Query + RHF + Zod +
  dnd-kit + Tailwind를 권장하지만 (1) UI 컴포넌트 라이브러리(shadcn/ui 등)
  미지정, (2) 디자인 톤(Airbnb DESIGN.md / airbnb-marker-palette.html)과의 결합
  방식 미지정, (3) 추후 Expo 모바일 앱 추가 가능성 미반영. 사용자가 (a) 스택
  상세 (shadcn/ui 포함) 명시, (b) DESIGN.md / 팔레트 톤·UX 따름 명시, (c)
  Next.js / Expo 공용 코드(주요 로직 + 데이터 정의) 구조 명시, (d) Expo 프론트
  구성 명시를 요청.
- **결정**:
  - 웹: Next.js 15 + React 19 + **shadcn/ui** + Tailwind + Zustand + TanStack
    Query v5 + React Hook Form + Zod + dnd-kit + react-kakao-maps-sdk
  - 모바일 (v2): Expo SDK 56+ + Expo Router + NativeWind (Tailwind for RN) +
    동일 Zustand / TanStack Query / RHF + Zod (공용)
  - 디자인 톤: 본 저장소 루트 `DESIGN.md` + `airbnb-marker-palette.html`을
    v1.0의 단일 기준으로 사용 (Pinvi 자체 브랜드 확정 시 ADR로 교체)
  - 공용 코드 위치: `packages/{schemas,api-client,state,design-tokens,hooks,i18n}`
    — Zod schema / 데이터 정의 / API 클라이언트 / 상태 store / 디자인 토큰 /
    공용 hook / 메시지 카탈로그를 모든 앱이 import
  - 플랫폼 어댑터 패턴: 스토리지(localStorage/AsyncStorage), 위치(navigator/
    expo-location), 지도(kakao-maps-sdk/react-native-maps) 등은 `apps/*/lib/`에
    두고, 공용 코드는 어댑터를 함수 인자로 받음
  - `packages/*`에서 DOM / Node / next/_ / react-native/_ import 금지
    (ESLint `no-restricted-imports`)
- **근거**:
  - shadcn/ui는 Tailwind 기반 vendoring 모델 — DESIGN.md의 Airbnb 톤을 컴포넌트
    레벨에서 customizing하기 적합 (vendored copy를 직접 수정 가능)
  - 공용 패키지를 처음부터 박으면 Expo 추가 시 큰 재작성 없이 점진 전환 가능
  - Zod schema가 단일 진실 — API 응답 파싱 / 폼 validator / 타입 정의 한 곳
  - SPEC V8 C-4 (v2/장기) "푸시 알림 → Web Push API"를 앞당겨 실제 모바일 앱
    까지의 경로를 v1.0 단계부터 박음
- **결과 (긍정)**:
  - 디자인 톤이 명시적 — 진입 에이전트가 추측하지 않음
  - 공용 패키지가 v1.0에 박혀 있어 Expo 추가 시 비용 적음
  - 스택이 사용자 요구와 일치 (React/Next.js/TanStack Query/Zod/Zustand/RHF/
    shadcn/ui/Tailwind)
- **결과 (부정)**:
  - 모노레포 패키지 관리 비용 — npm workspaces / TypeScript project references
  - v1.0 단계에서는 `packages/*`가 부분적으로만 사용 — 의도된 over-engineering
- **후속**:
  - `docs/architecture/frontend.md` 신규 (본 PR)
  - `docs/design/marker-palette.md`에 P-01~P-16 박힘
  - Sprint 1에 `packages/*` skeleton 등록
  - Sprint 1~2에 공용 schema / api-client / state 활성화
  - Expo `apps/mobile`은 v1.0 출시 후 별도 Sprint M-1 (Mobile)에서 추가

## ADR-012: 사용자 위치 정보 획득 — Geolocation + expo-location + 공용 hook

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: SPEC V8은 위치정보법(O-1 LBS 신고, O-2 4 분리 동의, O-3 감사
  로그 chain)을 명시하지만 클라이언트 측 위치 획득 메커니즘이 구체적이지 않음.
  사용자가 "프론트엔드 웹/앱에서 사용자 위치 정보를 얻어옴을 기능 사양에 명시"
  요청.
- **결정**:
  - 웹: `navigator.geolocation` (HTTPS 필수, Secure Context)
  - 모바일: `expo-location` (foreground only, v1.0 — background는 v2 후보)
  - 공용 hook: `packages/hooks/src/useUserLocation.ts` — `LocationAdapter`를
    인자로 받는 추상화. 웹/모바일이 각자의 어댑터를 주입
  - 동의: `app.user_consents.consent_type = 'location_collection'` (G-5의 4
    필수 동의 중 하나)
  - 권한 prompt: 사용자 명시 액션 (지도 진입 / "내 위치" 버튼) 후에만 호출
  - 좌표 서버 전송 시 `app.location_access_log` content_hash chain 자동 적재
    (`location_audit` 미들웨어)
  - fallback chain: 동의 X → UI 비활성 / 권한 거부 → viewport 중심점 → 거주
    시군구 → 서울 시청
  - 좌표 정밀도 제한: 6자리 → UI 표시는 4자리 (~10m)까지
  - 좌표는 일반 로그(Loki / Sentry)에 적재하지 않고 `location_access_log`에만
  - CPO 권한만 `location_access_log` SELECT
- **근거**:
  - 위치정보법 / PIPA 위반 시 형사 처벌 + 매출 3% (최대 10%) 과징금
  - audit chain (prev_hash + content_hash)으로 변조 검증
  - 공용 hook으로 웹/모바일 동일 사용 패턴 → 추후 코드 중복 회피
- **결과 (긍정)**: 컴플라이언스 정합 + Expo 추가 시 위치 코드 재사용
- **결과 (부정)**: 클라이언트마다 어댑터를 구현해야 함 (cost는 1회성)
- **후속**: `docs/architecture/user-location.md` 신규. Sprint 2 진입 시
  `useUserLocation` 활성화 + `location_audit` 미들웨어 박음.

## ADR-013: Notice plan (추천 여행) 도메인 v1에서 v2로 이전 + "notice" 명명 분리

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: v1 (`v1` 브랜치 마지막)에 9개월 운영한 추천 여행 plan 도메인이
  존재:
  - `notice_plans` (Admin이 작성한 추천 여행)
  - `notice_pois` (해당 plan의 POI)
  - `plan_poi_attachments` (단일 테이블 4 대상 — trip / trip_poi / notice_plan /
    notice_poi 첨부)
  - `POST /notice-plans/{id}/copy` (사용자 trip으로 복사)
  - `docs/architecture/plan-poi-attachments.md`
  - **2026-06-06 보정**: 아래 v1 명칭(`notice_plans`, `notice_pois`,
    `plan_poi_attachments`)은 ADR-029가 DB/ORM 정본을 `curated_trip_plans`,
    `curated_plan_pois`, `curated_plan_attachments`로 개명하면서 supersede했다.
    `/notice-plans` API 경로와 `notice_plan_id` 응답 필드는 Sprint 4 호환 alias로
    유지한다.
    사용자가 "v1에서 notice poi 관련 문서/코드 확인해서 보강할 것" 요청. 또한
    같은 단어 "notice"가 두 개의 별개 개념에 쓰여 혼동:
  1. **notice feature** — 지도 위 공지/자연현상 (SPEC V8 D-10, kind=notice,
     `kor-travel-map` 소유)
  2. **notice plan** — Admin이 작성한 추천 여행 plan (Pinvi `app` schema)
- **결정**:
  - v1의 추천 여행 plan 도메인을 v2로 가져온다. 초기 도입 이름은
    `app.notice_plans` + `app.notice_pois` + `app.plan_poi_attachments`였으나,
    ADR-029 이후 DB/ORM 정본은 `app.curated_trip_plans` +
    `app.curated_plan_pois` + `app.curated_plan_attachments`다.
  - **v1 코드를 cherry-pick하지 않고 본 저장소의 schema 정합성 + SPEC V8 E-6
    (COLLATE "C") + import-linter 계약에 맞춰 재작성**한다.
  - 명명 정정: "notice plan" (Pinvi 도메인) vs "notice feature" (라이브러리
    도메인) — 모든 신규 문서에서 두 개념을 명시적으로 구분.
  - v1 컬럼 `position INT` (trip_pois)는 v2의 `sort_order TEXT COLLATE "C"`로
    교체 (SPEC V8 E-6 Critical).
  - v1의 `map_feature_id UUID` 컬럼은 v2에서 제거 후보 (라이브러리 `feature_id
TEXT`만 reference).
  - 단일 테이블 4 대상 모델은 v1과 동일하게 유지 (`num_nonnulls(...) = 1`
    CHECK).
  - RustFS 설정은 v1 환경변수 패턴 그대로 유지.
- **근거**:
  - v1에서 사용자 가시 동작이 안정적 — 운영 검증된 도메인
  - 코드 재작성이 cherry-pick보다 schema 정합성 안전
  - 명명 분리로 향후 혼동 비용 절감 (notice feature와 직관적으로 구분)
- **결과 (긍정)**: v1 자산의 가치 보존 + v2 schema 정합
- **결과 (부정)**: v1 → v2 재작성 비용 (Sprint 2에서 박음)
- **후속**:
  - `docs/architecture/notice-plans.md` 신규 (본 PR)
  - `docs/data-model.md` § (Trip / POI 다음에) curated trip plan 도메인 추가
  - Sprint 2 Alembic `20260602_0005_notice_plans_and_attachments.py` +
    T-137 rename migration `20260607_0011_curated_trip_plans.py`
  - Sprint 4에 사용자 listing + copy 다이얼로그 UI
  - Sprint 6에 Admin notice plan 작성기 UI

## ADR-014: v1 자산 전수 조사 + 누락 항목 일괄 반영 + 문서 일관성 정리

- **상태**: accepted
- **날짜**: 2026-05-25
- **결정자**: 사용자 + Claude
- **컨텍스트**: v2 골격 작성 후 v1의 9개월 운영 자산 (docs 50+ / apps/api / apps/web /
  scripts / config / skills 등)이 v2에 부분적으로만 반영됨. 사용자가 "v1 코드와
  문서를 전반적으로 확인해서 v2에 반영할 수 있는 부분 중 아직 안된 것은 일단
  빠짐없이 반영하고 그 후 문서의 일관성, 문서간 충돌여부를 확인해서 정리. 또한
  AI Agent가 작업할 수 있도록 문서의 상세함과 명확함을 보완"을 요청.
- **결정**:
  1. v1 자산 전수 조사 → `docs/v1-to-v2-mapping.md` 매핑 매트릭스 작성
  2. 누락된 영역을 본 PR로 일괄 신규 작성:
     - `docs/api/` 11개 (README/common/auth/users/trips/pois/features/notice-plans/storage/admin/public/regions/health/websocket)
     - `docs/integrations/` 9개 (README/resend/social-login/gemini/telegram/kakao-map/sentry/loki)
     - `docs/runbooks/` 7개 (README/local-dev/docker-app/etl/admin/file-storage/odroid-docker)
     - `docs/compliance/` 4개 (README/lbs-act/pipa/data-policy)
     - `docs/conventions/` 6개 (README/coding-style/database/testing/geospatial/normalization)
     - `docs/architecture/` 5개 추가 (map-marker-design/youtube-travel-intelligence/mcp-tools/dagster-etl-bridge/api-contract)
     - `docs/data-sources/README.md` 인덱스 + cross-ref
  3. ADR-005 / ADR-001 / ADR-004 일관성 점검 — 모든 신규 문서가 책임 분담 (Pinvi
     vs `kor-travel-map`) 명시
  4. AI agent 진입 절차 강화 — `AGENTS.md` + `CLAUDE.md`에 작업 종류별 진입 문서표
  5. 명명 일관성: `pyXyz` 짧은 alias 사용 금지 → `python-xyz-api` canonical
- **근거**:
  - v1의 9개월 운영 노하우를 v2로 가져오지 않으면 같은 결정을 반복
  - AI agent가 본 저장소 단일 진입점에서 모든 도메인 작업을 시작할 수 있어야 함
  - 문서 일관성 결여는 책임 분담 (Pinvi vs 라이브러리) 오인의 가장 큰 원인
- **결과 (긍정)**:
  - AI agent가 한 PR에서 작업 진입에 필요한 모든 문서를 찾을 수 있음
  - v1 자산 (특히 notice_plans / plan_poi_attachments / oauth flow / Resend
    템플릿 / Telegram target / RustFS shared / Sentry PII 마스킹)이 명문화됨
  - 컴플라이언스 (LBS / PIPA) 박힘 — Sprint 6 출시 직전 체크 가능
- **결과 (부정)**:
  - 본 PR 문서량 큼 (~30 신규 파일) — review 비용 증가
  - 일부 문서는 design-only (구현 placeholder) — 코드 작성 단계에서 추가 갱신 필요
- **후속**:
  - 본 PR 머지 후 Sprint 1 진입 PR (`apps/{api,web,etl}` + `packages/*`
    scaffolding) 작성
  - Sprint별 진입 시 본 문서 디테일을 코드에 맞춰 검증
  - `docs/v1-to-v2-mapping.md`를 살아 있는 문서로 유지 — 새 v1 자산 발견 또는
    v2 작업 진행 시 상태 갱신
  - `docs/conventions/{coding-style,database,testing}.md`을 PR 템플릿에 cross-ref
  - 추후 메이저 변경 시 본 ADR superseded 처리

## ADR-015: 지도 클라이언트 변경 — Kakao Maps SDK → `maplibre-vworld-js`

- **상태**: superseded by ADR-046 (ADR-011 frontend 스택의 지도 항목 정정 — SPEC V8
  A-1 #4 채택 superseded. Kakao 폐기 / VWorld + MapLibre 채택 결정은 유효하고, 웹
  소비 패키지와 의존성 핀 방식은 ADR-046이 대체)
- **날짜**: 2026-05-26
- **결정자**: 사용자
- **컨텍스트**: SPEC V8 A-1 #4 + ADR-011은 `react-kakao-maps-sdk`를 채택했지만,
  사용자가 내부 라이브러리 `maplibre-vworld-js` (Antigravity 2.0 + Gemini 3.1
  Pro로 만든 VWorld + MapLibre GL JS 선언형 React 통합)를 이미 보유하고 있어
  지도 클라이언트를 전환.
- **결정**:
  - 지도 SDK를 `maplibre-vworld-js`로 변경
  - 환경변수 `NEXT_PUBLIC_KAKAO_MAP_APP_KEY` / `KAKAO_REST_API_KEY` 제거 →
    `NEXT_PUBLIC_VWORLD_API_KEY`만 사용
  - `apps/web/lib/coordAdapter.ts` (`(lat, lng)` 변환 어댑터) 제거 — VWorld는
    `(lng, lat)` GeoJSON 순서를 따르므로 Pinvi stack과 일관
  - 라이브러리는 git URL pin 또는 npm 배포로 `apps/web`이 직접 import
  - Pinvi에 wrapper class 만들지 않음 (ADR-005 mirror) — 부족 기능은
    `maplibre-vworld-js` 저장소에 PR
  - 라이브러리에 있는 `PlaceMarker` / `PriceMarker` / `WeatherMarker` /
    `ClusterLayer` (이전 `MarkerClusterer`) / `PolygonArea` / `RouteLine` /
    `Popup` (이전 `MapPopup`) generic primitive 직접 사용
  - 16색 팔레트 (P-01 ~ P-16) hex 값을 라이브러리 마커 컴포넌트에 props로 전달
  - **Pinvi 도메인 wrapper (`PinviFeatureLayer`)와 팔레트 상수
    (`PINVI_MARKER_PALETTE` / `PINVI_CATEGORY_MARKERS` /
    `resolvePinviMarkerStyle`)는 라이브러리에 두지 않고 `apps/web/lib`에서
    직접 구현** — 라이브러리는 generic primitive에 한정
- **근거**:
  - 좌표 순서 일관 — `(lng, lat)` 전체 stack
  - 선언형 React — `useEffect`로 명령형 호출 불필요
  - 마커 / 클러스터 / Popup / Polygon / RouteLine generic primitive 라이브러리에 내장 (Pinvi 도메인 매핑은 `apps/web/lib`에서 어댑터)
  - VWorld는 국토교통부 공식 — 위탁자 명시 간소 (국내)
  - 카카오맵 SDK 오프라인 캐싱 약관 제약 회피 (PWA v2 후보 활성화)
  - 같은 진영 (Antigravity / 내부 자산) — wrapper 추가 없이 직접 의존 가능
- **결과 (긍정)**:
  - 좌표 어댑터 제거 → 코드 단순화
  - WebGL GPU 렌더링 (60fps fractional zoom)
  - 16색 + Maki 통합 더 자연스러움
  - 사용 / 보강 권한이 Pinvi 측에 있음 (내부 라이브러리)
- **결과 (부정)**:
  - Kakao Local 검색이 빠짐 — `/search` 구현은 `kor-travel-map`의 검색
    함수로 대체 (또는 라이브러리 추가)
  - Kakao 모빌리티 길찾기가 빠짐 — Sprint 6 일정 최적화는 OR-Tools 직선 거리 +
    라이브러리 PR로 대응
  - VWorld 일 호출 한도 + 도메인 화이트리스트는 새로 학습 필요
- **후속**:
  - `docs/integrations/maplibre-vworld.md` 신규 (본 PR)
  - `docs/integrations/kakao-map.md` 폐기 표시 (본 PR)
  - `docs/architecture/frontend.md` / `map-marker-design.md` / `user-location.md`
    / `api/features.md` / `api/common.md` / `spec/v8/{00,03,05}.md` /
    `sprints/SPRINT-{1,4}.md` / `runbooks/docker-app.md` /
    `compliance/{data-policy,pipa}.md` / `conventions/geospatial.md` /
    `integrations/{sentry,loki}.md` 모두 본 PR로 갱신
  - 라이브러리 부족 기능은 `docs/integrations/maplibre-vworld.md` §6에 카탈로그
    유지 → 발견 시 `maplibre-vworld-js` 저장소에 PR

## ADR-016: AI 에이전트 도구 다중 지원 — `AGENTS.md` ↔ `CLAUDE.md` 동기 정책

- **상태**: accepted
- **날짜**: 2026-05-26
- **결정자**: 사용자
- **컨텍스트**: 본 저장소는 Claude Code 외에 OpenAI Codex / Google Antigravity /
  Cursor / Copilot 등 여러 AI 코딩 도구로도 작업한다. Claude는 `CLAUDE.md`를
  1차 진입으로 보지만 Codex / Antigravity는 `AGENTS.md`를 1차로 본다. 한 쪽만
  갱신하면 도구별로 다른 결정·식별자가 반영되어 fact drift 발생.
- **결정**:
  - 본 저장소의 진입 가이드는 두 파일 (`AGENTS.md` + `CLAUDE.md`)이 **항상 같은
    결정·룰·식별자를 반영**한다.
  - 한 파일 갱신 시 다른 파일도 같은 PR 내에서 동기 갱신 — `docs/agent-guide.md`
    §7.1 PR 체크리스트에 항목 추가.
  - 도구별 1차 진입:
    - **Claude Code / Claude Agent SDK** — `CLAUDE.md` → `AGENTS.md` → `SKILL.md`
    - **OpenAI Codex (CLI)** — `AGENTS.md` → `SKILL.md`
    - **Google Antigravity (Gemini)** — `AGENTS.md` → `SKILL.md`
    - **Cursor / Copilot** — `AGENTS.md` + `SKILL.md`
  - `SKILL.md`는 도메인 어휘 / DO NOT 카탈로그로 공통 — 두 진입 파일이 모두
    참조.
  - `CLAUDE.md` 첫 줄에 "다른 AI 도구 호환성" 안내 박힘.
  - `AGENTS.md` 진입 절차 첫 섹션에 도구별 1차 진입 표 박힘.
  - 사용자 / 다른 도구가 `.codex/agents/<role>.md` 같은 별도 파일을 두면 본
    저장소의 `AGENTS.md`에 위임하는 1쪽 stub만 둔다 (v1에서 했던 것처럼 별도
    rule 전체를 옮기지 않는다).
- **근거**:
  - 도구 다양화는 막을 수 없음 — Pinvi 자체도 Antigravity로 만든
    `maplibre-vworld-js` (ADR-015)를 사용
  - fact drift는 운영 사고의 흔한 원인 (특히 식별자 / 환경변수 / 정책 충돌)
  - 두 파일 동기는 PR 리뷰 시점에 자연스럽게 강제 가능
- **결과 (긍정)**:
  - 도구 변경 시 새 가이드 작성 비용 없음 — 기존 파일이 모두 호환
  - PR 체크리스트로 동기 강제 — drift 가능성 낮음
- **결과 (부정)**:
  - PR마다 두 파일 함께 갱신해야 함 — 약간의 오버헤드
  - `CLAUDE.md` 1쪽 분량 유지하면서 `AGENTS.md` 본문과 일치해야 — 요약 갱신
    누락 시 drift
- **후속**:
  - `AGENTS.md` 머리에 "AI 에이전트 도구 지원 — `AGENTS.md` 단일 진실" 섹션 박음
  - `CLAUDE.md` 머리에 호환성 안내 박음
  - `SKILL.md` 진입 안내에 도구별 표 박음
  - `docs/agent-guide.md` 머리에 동기 룰 박음 + §7.1 체크리스트
  - 향후 도구 추가 시 본 ADR superseded 또는 항목 추가

## ADR-017: CodeGraph 인덱스 + agent별 고정 worktree 운영

- **상태**: accepted (단, 2026-05-31 Windows `git.exe` amendment는 ADR-051이 supersede)
- **날짜**: 2026-05-26
- **amendment (2026-05-27)**: worktree 이름 prefix `geo-` → `pinvi-` 변경
  (`geo-claude` → `pinvi-claude` 등). 사용자 지시. 경로 예시도 `F:/dev/pinvi-<agent>`.
  실제 worktree 디렉터리는 `git worktree move`로 rename.
- **amendment (2026-05-31)**: Windows worktree(NTFS, 예: `F:/dev/pinvi-claude`)에서
  git 명령은 **Windows 버전 git (`git.exe`)** 으로 실행한다 (사용자 지시). WSL git으로
  `/mnt/f/...` NTFS 경로를 조작하지 않는다 — 권한·I/O 성능·CRLF 변환 문제. pytest /
  docker / npm 등 나머지 실행은 ADR-004대로 WSL ext4 미러를 유지한다 (git만 예외).
  `.codegraph/`는 본 ADR 후속(`.gitignore`)에 이미 반영됨.
- **결정자**: 사용자
- **컨텍스트**: AGENTS.md / CLAUDE.md 동기 정책 (ADR-016)으로 Claude Code / OpenAI
  Codex / Google Antigravity 2.0 + Gemini 3.1 Pro 세 도구가 본 저장소를 동시에
  편집한다. 도구마다 별도 worktree를 쓰지 않으면 (1) 같은 디렉터리에 두 도구가
  체크아웃 충돌, (2) `.next` / `.venv` / IDE 캐시 / 인덱스가 서로 덮어쓰기,
  (3) AI 도구마다 작업 흐름·체크아웃 상태가 불투명해진다. 동시에 `colbymchenry/
codegraph`는 SQLite 기반 코드 지식 그래프로 Claude Code의 grep / Read fan-out
  비용을 ~35% / 70% 줄여준다 (저자 벤치). codegraph는 worktree마다 `.codegraph/`
  로컬 인덱스를 두며 1회 init 후 incremental sync로 유지된다.
- **결정**:
  - **agent별 고정 worktree**:
    - Claude Code → worktree 이름 `pinvi-claude` (예: `F:/dev/pinvi-claude`)
    - OpenAI Codex (CLI / VS Code) → `pinvi-codex`
    - Google Antigravity 2.0 → `pinvi-antigravity`
    - worktree 이름은 고정. 경로는 자유 (예: NTFS `F:/dev/pinvi-<agent>`,
      WSL `~/pinvi-workspaces/pinvi-<agent>`).
  - **작업 단위는 worktree가 아니라 branch**:
    - 새 작업 시작 시 같은 worktree 안에서 `git fetch && git switch -c agent/<agent>-<task> origin/main`.
      (로컬 `main` ref는 trunk가 점유 — worktree에서는 `origin/main`을 직접 기준 ref로 쓴다.
      자세한 사유는 `docs/runbooks/codegraph-worktrees.md` §3.3.)
    - 즉 worktree는 영속, 브랜치만 task마다 새로.
  - **CodeGraph**: - worktree마다 **1회** `codegraph init -i` (interactive — `npx
@colbymchenry/codegraph` 또는 글로벌 `codegraph init -i`). - 이후 task 시작 시 `codegraph sync` (incremental). - `.codegraph/` 디렉터리는 `.gitignore`에 박힘 (로컬 SQLite, 머신 / worktree
    마다 별개).
  - **사람이 직접 만지는 trunk** `F:/dev/pinvi` (메인 checkout)은 자유.
    AI 도구는 절대 trunk를 직접 만지지 않고 각자의 worktree만 사용.
  - **runbook** `docs/runbooks/codegraph-worktrees.md`가 1차 reference.
- **근거**:
  - 도구 동시 사용은 ADR-016이 이미 인정. 별 worktree 없이 운영하면 fact drift가
    아니라 file drift / lock 충돌이 직접 발생한다.
  - codegraph는 100% 로컬 (네트워크 호출 없음), MIT, 한 번 init 후 `codegraph
sync`가 file watcher 없이도 가능 → CI / 자동화에 친화적.
  - branch만 새로 따는 패턴은 worktree create / delete 비용을 0으로 만든다.
  - `.codegraph/`를 ignore하면 도구 / OS / worktree마다 인덱스가 격리되어
    충돌이 발생하지 않는다 (SQLite WAL 파일 포함).
- **결과 (긍정)**:
  - AI 도구마다 동시에 무관한 task 진행 가능 (Claude는 Sprint 3 Admin, Codex는
    Sprint 4 지도 prep 등). 충돌은 PR 머지 시점에만 발생.
  - codegraph 인덱스로 Claude Code의 Explore sub-agent 비용 ↓.
  - 새 task 시 90초 setup → `git fetch && git switch -c ... && codegraph sync`.
- **결과 (부정)**:
  - worktree 3개 추가 디스크 사용 (Next.js `.next` 캐시 등 포함 시 worktree당
    ~수 GB). 단 `.gitignore` 항목은 worktree 간 공유 안 됨 — 사용자가 신경 쓸 것.
  - codegraph 인덱스 worktree마다 별개 = 디스크 추가. 단 `.codegraph/` 크기는
    저장소 코드 size의 ~10% 수준 (저자 사양).
  - 첫 init 1회 비용 (대형 monorepo는 5~15분).
- **후속**:
  - `docs/runbooks/codegraph-worktrees.md` 작성 (본 PR)
  - `.gitignore`에 `.codegraph/` 추가 (본 PR)
  - `CLAUDE.md` / `AGENTS.md`에 worktree 정책 reference (본 PR)
  - 향후 도구 추가 시 본 ADR에 worktree 이름 추가 (ADR-016과 동일 운영).

## ADR-018: 한국 전용 서비스 — geofencing 3중 안전망

- **상태**: accepted
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **컨텍스트**: Pinvi v1은 한국 사용자만 대상. 한국 공공 API (VWorld / KMA /
  VisitKorea 등) TOS가 한국 도메인 / IP 제한을 두는 항목이 있고, LBS 사업자
  신고도 국내 대상 한정. 해외 IP는 차단해 트래픽 / API 한도 / 법적 리스크를
  통째로 줄인다.
- **결정**:
  - **3중 안전망** (어느 하나가 뚫려도 다음이 막음):
    1. **Cloudflare WAF rule** — "Country ≠ KR → Block 451". 가장 외곽.
    2. **nginx `geo` 모듈 + GeoIP2 DB** — `infra/nginx/geo-kr.conf`로
       비KR `return 451`. 컨테이너 단계.
    3. **FastAPI middleware** (`apps/api/app/middleware/geofence.py`) —
       `X-Real-IP` 또는 `CF-Connecting-IP` 헤더 기준 MaxMind 또는
       `python-vworld-api`의 행정구역 조회로 검증. 응용 단계 fallback.
  - **차단 응답**: HTTP 451 (Unavailable For Legal Reasons) + landing page
    안내 (한/영) — "Pinvi는 한국 거주자 전용 서비스입니다."
  - **예외**: admin / cpo role 사용자는 비KR에서도 접근 허용 (운영자 출장 등).
    `geofence.py`에서 인증된 사용자 role 확인 후 우회.
  - **VPN / Tor**: Cloudflare WAF에서 known VPN/Tor exit node도 차단 옵션
    적용. 위 3중 안전망 위에서 동작.
  - **모니터링**: 451 응답 카운트 → Loki + Grafana 대시보드.
- **근거**:
  - VWorld TOS: 국내 서비스 한정 권장
  - LBS 사업자 신고: 국내 사용자 대상으로 신청
  - 외부 API 일 호출 한도 보호 (KMA / VisitKorea 등)
  - 결제 / 환불 / 법무 부담 최소화
- **결과 (긍정)**:
  - API 호출 / DB 부하 / 보안 위협 모두 감소
  - PIPA / LBS 컴플라이언스 단순화
  - VWorld / 카카오 / KMA TOS 위반 가능성 차단
- **결과 (부정)**:
  - 해외 거주 한국인 → 차단됨 (불편). 추후 인증 사용자에 한해 IP 무관 허용
    옵션 검토.
  - GeoIP DB 갱신 주기 관리 필요 (월 1회)
  - Cloudflare 무료 플랜 한도 내 운영
- **후속**:
  - `docs/architecture/korea-only-policy.md` — 절차 / 예외 / 모니터링 (본 PR)
  - `docs/runbooks/korea-only.md` — Cloudflare WAF rule 설정 / nginx geo
    설정 / GeoIP DB 갱신 cron (본 PR)
  - Sprint 6에 구현 (DoD에 포함)
  - 해외 진출 결정 시 본 ADR superseded — 동시 결정 PR 필수
- **참조**: SPRINT-6 DoD, `docs/compliance/lbs-act.md`

## ADR-019: Pinvi MCP 외부 인터페이스 서빙 (read-only)

- **상태**: accepted
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **컨텍스트**: AI agent (Claude Code / Codex / Antigravity / 사용자 본인의
  Claude Desktop 등)가 Pinvi 데이터를 직접 query할 수 있으면 trip planning
  loop가 짧아진다 — "내 부산 여행에 추가할 카페 추천" / "다음 주 일정 보여줘"
  등을 사용자가 AI 도구에 직접 물어볼 수 있다. MCP (Model Context Protocol,
  Anthropic 표준)는 이런 외부 노출의 사실상 표준 포맷.
- **결정**:
  - Pinvi가 **MCP 서버를 노출**한다 (Sprint 6, v1.0에 포함).
  - **트랜스포트**: stdio + SSE 둘 다 지원. stdio는 Claude Desktop 로컬, SSE
    는 Claude Code remote MCP / web client. (`apps/api/app/mcp/server.py`)
  - **인증**: 전용 MCP 토큰 (JWT scope=`mcp:read`). 일반 `pinvi_access`
    cookie 토큰과 분리 — MCP 토큰은 long-lived (30일 default, 무한대 옵션) +
    사용자가 `/users/me/mcp-tokens`에서 발급 / 회수.
  - **tools (1차)** — 모두 **read-only**:
    - `list_trips` — 본인 trip 목록
    - `get_trip(trip_id)` — trip + POI + day 트리
    - `list_pois(trip_id, day_index?)` — POI 필터
    - `search_features(q, kind?, bounds?)` — feature 검색 (라이브러리 read 위임)
    - `get_user_profile` — 본인 프로필 (마스킹 적용)
  - **mutating tool은 v1.1 이후 검토** — MCP 인증 보안 검증 + 사용자 UX 패턴
    파악 후. (예: `add_poi_to_trip` / `optimize_day`)
  - **rate limit**: 사용자당 60 calls/min — admin_audit_log + api_call_log에
    기록.
  - **scope 확장 정책**: ADR-019 amendment 또는 후속 ADR.
- **근거**:
  - Anthropic MCP 표준 — Claude / Codex 양쪽 지원. (Antigravity / Cursor /
    opencode도 차츰 지원)
  - 본 저장소가 codegraph로 이미 MCP를 사용 중 (ADR-017) → 운영 친숙
  - read-only 1차로 시작 → 보안 / UX 검증 후 확장
- **결과 (긍정)**:
  - 사용자가 AI 도구로 trip planning 자연어 query 가능
  - 외부 챗봇 / 자동화 통합 길 열림
  - MCP token은 일반 cookie 토큰과 분리 → blast radius 제한
- **결과 (부정)**:
  - MCP 표준 자체가 빠르게 진화 — breaking change 추적 비용
  - 토큰 leak 시 사용자 trip 전체 노출 — 사용자 교육 필요
  - 신규 도메인 / port 노출 → 보안 surface 증가
- **후속**:
  - `docs/architecture/mcp-server.md` — 트랜스포트 / 인증 / tool 상세 (본 PR)
  - `docs/runbooks/mcp-server.md` — 토큰 발급 / 회수 / 모니터링 (본 PR)
  - Sprint 6 DoD에 포함. 본격 구현은 별 PR.
  - mutating tool은 v1.1 ADR-019-amend로 결정.
- **참조**: ADR-017 (codegraph MCP), `docs/runbooks/codegraph-worktrees.md`

## ADR-020: T-107 (Gemini AI Companion) 별도 서비스 분리

- **상태**: accepted
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **amendment (2026-06-29)**: `kor-travel-concierge` API가 이미 존재하므로 T-113
  `kor-travel-concierge` 별 repo 신설 task는 backlog에서 제거한다. 향후 Pinvi의 AI companion
  연동이 필요하면 신규 repo/scaffold를 만들지 않고 기존 `kor-travel-concierge` API를 활용하는
  consumer/client 통합 task로 정의한다.
- **컨텍스트**: 원래 backlog T-107은 본 저장소에 Gemini 통합 (Sprint 4 후보).
  하지만 AI provider (Gemini / Claude / GPT)는 빠르게 진화하고 모델 변경 /
  rate limit / 비용 / 책임 분리 측면에서 본 서비스와 lifecycle이 다르다. 또
  본 저장소가 한국 전용 (ADR-018)인 반면 AI API는 글로벌 (US/EU 호스팅).
- **결정**:
  - T-107을 본 저장소에서 **제거**. 별 repo `kor-travel-concierge` (또는
    사용자 지정 명)로 분리.
  - **통신 패턴**: 로컬 docker-to-docker 호출 — `kor-travel-concierge`이
    별도 컨테이너로 동일 호스트(Odroid / N150)에서 실행, Pinvi API는
    `http://ai-companion:8000/...`으로 호출.
  - **인터페이스**: HTTP API + MCP 토큰 (ADR-019 재사용 가능) 두 가지 지원.
  - **AI provider**: Gemini / Claude / Codex 중 사용자 선택. 별 repo의
    내부 결정.
  - **본 저장소의 통합**: `docs/integrations/ai-companion.md` 신규 — 호출
    컨트랙트 + 헬스체크 + 재시도 / 회로 차단.
  - `apps/api/app/services/ai_companion_client.py` (Sprint 6) — httpx +
    tenacity wrapper.
- **근거**:
  - AI provider lifecycle / 비용 / 법적 책임을 본 서비스와 분리
  - 한국 전용 정책 (ADR-018)과 글로벌 AI API의 호스팅 위치 충돌 회피
  - 사용자가 provider 교체 시 본 저장소 영향 최소화
  - MCP 외부 인터페이스 (ADR-019) 재사용 가능
- **결과 (긍정)**:
  - 책임 경계 명확
  - AI 모델 / provider 변경이 본 서비스 배포에 영향 없음
  - 본 저장소 PR 수 / 복잡도 감소
- **결과 (부정)**:
  - 별도 서비스 운영 부담
  - docker-to-docker 호출 leg 추가 (latency / failure mode)
  - 두 repo CI/CD 동기 필요
- **후속**:
  - 기존 `kor-travel-concierge` API 계약 확인 — Pinvi consumer/client 연동 task 착수 시점
  - `docs/integrations/ai-companion.md` 신규 (Sprint 6 진입 시)
  - `docs/tasks.md`에서 T-107 제거. 후속 T-113 별 repo 신설 task도 2026-06-29 제거.
- **참조**: ADR-019 (MCP), ADR-018 (한국 전용)

## ADR-021: GitHub Actions CI/CD 재활성화

- **상태**: accepted
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **amendment (2026-06-02)**: GitHub Actions에서 외부 LLM API key를 사용하지
  않는다. `OPENAI_API_KEY`는 등록하지 않고 앞으로도 쓰지 않는다(사용자 지시).
  `codex-pr-review.yml` / `codex-pr-monitor.yml`은 `openai/codex-action` 호출을
  제거하고, PR마다 리뷰 필요 체크리스트와 head SHA 마커만 남긴다. 실제 리뷰는
  `docs/runbooks/pr-review-sprint4.md` 기준으로 에이전트 또는 사람이 로컬/connector/
  `gh`를 사용해 수행한다.
- **amendment (2026-06-02)**: 프론트엔드 실행(`next dev`), lint/typecheck/build,
  Vitest는 WSL ext4 테스트 미러에서 수행한다. Playwright 기반 브라우저 e2e만
  Windows Node/브라우저에서 실행한다. e2e 대상 dev server는 WSL에서 띄운다.
- **amendment (2026-06-05)**: required status check는 `Aggregate CI gate` 하나로
  강제한다. `api` / `web` / `etl` workflow는 path-filtered 상태를 유지하고,
  aggregate gate가 PR 변경 파일을 기준으로 필요한 check(`lint-typecheck-test`,
  `lint-typecheck-build`, `sanity`)만 기다린다. docs-only PR은 aggregate gate 자체만
  통과하면 된다.
- **amendment (2026-06-07)**: PR review reminder는 `scripts/pr_review_monitor.py`로
  단일화한다. `pull_request` 이벤트는 `opened` / `ready_for_review` / `reopened` /
  `synchronize`에서 즉시 대상 PR을 확인하고, 5분 schedule은 GitHub 지연 가능성을
  감안한 보정 감시로 둔다. 알림 본문은 `kor-travel-map`과 같은 MCP 진입 방식
  (CodeGraph / Playwright / Sequential Thinking / Telegram)을 명시하되, 외부 LLM API
  key와 GitHub secret은 계속 쓰지 않는다.
- **컨텍스트**: Sprint 1~3 진행 중 사용자 지시 "깃헙 ci / cd 쓰지마"로 PR #10
  직전 모든 `.github/workflows/`를 삭제했었다. Sprint 4 진입 시 사용자 결정
  뒤집힘 — 운영 가시화 / 정합성 게이트 / Sprint 4 이후 회귀 방지를 위해
  CI/CD 부활.
- **결정**:
  - **Sprint 4 진입 PR**에서 `.github/workflows/` 5개 workflow 복원:
    - `api.yml` — `apps/api` ruff + mypy --strict + pytest -q + alembic check
    - `web.yml` — `apps/web` lint + typecheck + build
    - `etl.yml` — `apps/etl` ruff + mypy + dagster validate (Sprint 5 본격 활성)
    - `codex-pr-review.yml` — PR review reminder trigger(API key 없음)
    - `codex-pr-monitor.yml` — 5분 주기 PR 감시 + review reminder(API key 없음)
  - **branch protection**: main 직접 push 금지와 PR-only 머지 정책을 적용한다.
    path-filtered workflow를 required status check로 바로 묶으면 docs-only PR이
    대기 상태에 갇힐 수 있으므로, required check는 항상 실행되는 aggregate gate가
    생긴 뒤 추가한다.
  - **secret 관리**: 현재 필수 GitHub Actions secret 없음. `RESEND_API_KEY_TEST` 등
    외부 통합 테스트 secret은 필요 시 별도 카탈로그에 추가한다.
  - **로컬 검증 병행**: WSL에서 `pytest` / `ruff` / `npm run lint`는 계속 1차
    검증. GitHub Actions는 2차 안전망.
  - **AI agent 리뷰 운영**: Actions는 리뷰 필요 알림만 남긴다. 실제 리뷰 코멘트와
    수정·검증·머지는 에이전트 또는 사람이 수행한다.
- **근거**:
  - Sprint 4 이후 산출물이 커지면서 회귀 가능성 ↑
  - 한 명의 AI agent + 사용자만으로는 모든 PR 정합성 검증 어려움
  - GitHub Actions는 무료 플랜 한도 내에서 충분
- **결과 (긍정)**:
  - 모든 PR이 동일 게이트 통과 → 회귀 방지
  - 사용자 + AI agent가 코드 변경에만 집중 가능
- **결과 (부정)**:
  - GitHub Actions 비용 (초기 무료 한도 후 유료 가능)
  - workflow 자체 유지보수 부담
  - secret이 필요한 외부 통합은 별도 등록 절차가 필요
- **후속**:
  - Sprint 4 진입 PR에 `.github/workflows/` 복원
  - `docs/runbooks/pr-review-sprint4.md` 갱신 — workflow status 확인 절차
  - secret 카탈로그 — `docs/runbooks/secrets.md` 신규 (Sprint 5)
- **참조**: ADR-007 (PR-only), `docs/runbooks/pr-review-sprint4.md`

## ADR-022: Backup / Restore 핫스왑 정책

- **상태**: superseded by ADR-067
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **컨텍스트**: Sprint 6 DoD에 "백업 + 복구 훈련 1회"가 있고 SPEC V8도 RTO 1h
  / RPO 24h 요구. 단순 pg_restore는 다운타임 발생 — 핫스왑 패턴 (블루-그린
  유사)으로 복구 중 트래픽 무중단을 목표.
- **결정**:
  - **2단계 구현**:
    - **Sprint 5 (1차)**: `scripts/backup-db.sh` + `scripts/restore-db.sh`
      - `POST /admin/backup/snapshot` (manual trigger). UI는 없음.
    - **Sprint 6 (finalize)**: Backup/Restore UI + 핫스왑 워크플로
      (`/admin/backup` 페이지).
  - **Backup**:
    - `pg_dump --format=custom` → `app` + `app.audit` schema만
      (라이브러리 schema는 `kor-travel-map`이 별도 백업).
    - 결과 파일을 RustFS (`backup` 버킷) + 옵션으로 외부 (BackBlaze B2 또는
      NAS) 미러.
    - **자동**: 매일 03:00 KST (Dagster schedule 또는 systemd timer).
    - **수동**: `POST /admin/backup/snapshot` (admin role 전용, audit log).
  - **Restore (핫스왑)**:
    - 1. `pg_restore`를 같은 Postgres database의 임시 schema
         `app_restore_<ts>`에 적용한다. 신규 DB instance 방식은 쓰지 않는다.
    - 2. restored schema가 healthy하면 짧은 write drain 후 schema rename으로
         cut-over한다: `app` → `app_previous_<ts>`,
         `app_restore_<ts>` → `app`.
    - 3. previous schema는 N150/staging 7일 보존 후 자동 삭제한다. (당시 Odroid M1S
         24시간 보존안은 ADR-067에 의해 폐기됐다.)
    - 핫스왑은 무중단이 아니라 near-zero downtime(목표 30~90초) schema-swap이다.
  - **훈련**: 분기 1회 staging에서 핫스왑 PoC. Sprint 6 종료 시 1회 prod에서
    훈련 (read-only mode + 가족 베타 사용자에게 안내).
  - **모니터링**: backup 성공/실패 → admin_audit_log + Grafana 대시보드.
    RPO 위반 시 알림.
- **구현 보정 (2026-06-06)**:
  - PostgreSQL custom format은 단일 파일 artifact라 `pg_dump --jobs`와 함께 쓰지
    않는다. 병렬 처리는 restore 단계의 `pg_restore --jobs`에서만 적용한다.
- **구현 보정 (2026-06-06, T-145)**:
  - Odroid M1S / N150 단일 노드 예산을 고려해 신규 DB instance 방식은 폐기하고,
    동일 database schema-swap으로 확정한다. SQLAlchemy metadata가 `app` schema를 직접
    참조하므로 `DATABASE_URL` 교체가 아니라 schema rename이 cut-over다.
- **근거**:
  - SPEC V8 RTO 1h / RPO 24h 요구
  - 사용자 데이터 (PII / trip / 동의 이력) 보호가 최우선
  - 무중단 복구는 사용자 신뢰 / 운영 부담 모두 줄임
- **결과 (긍정)**:
  - 복구 시 다운타임 최소 (~분 단위)
  - 분기 훈련으로 절차 / 도구 검증
  - admin UI로 운영자가 직접 트리거 가능
- **결과 (부정)**:
  - 구현 복잡도 ↑ (단순 pg_restore 대비)
  - restore schema와 previous schema 보존 중 일시적으로 `app` schema 데이터의 추가
    디스크가 필요
  - cut-over 중 짧은 write drain / API-Web restart가 필요
  - restore는 point-in-time rollback이므로 snapshot 이후 audit row는 previous schema에
    forensic 보존되고 canonical chain에서는 사라짐
- **후속**:
  - `docs/runbooks/backup-restore.md` 신규 (본 PR) — 절차 + 트러블슈팅
  - `docs/architecture/backup-restore.md` 신규 — 핫스왑 아키텍처
  - Sprint 5: 1차 구현. Sprint 6: 핫스왑 finalize + UI + 훈련
- **참조**: SPEC V8 §운영, `docs/runbooks/odroid-docker.md`

## ADR-023: 운영 하드웨어 확장 — Odroid M1S + N150 16GB 병행

- **상태**: superseded by ADR-067 (Postgres streaming replication / hot-standby 가정은 ADR-039가 supersede)
- **날짜**: 2026-05-27
- **결정자**: 사용자
- **컨텍스트**: 원래 운영 환경은 Odroid M1S (ARM64, Ubuntu 24.04, ADR
  들에서 single node 가정). 사용자가 신규 박스 N150 16GB / NVMe 1TB /
  Ubuntu 26.04 도입 검토. Odroid를 폐기하지 않고 **병행 운영**으로 결정.
- **결정**:
  - **두 노드 병행**:
    - **Odroid M1S** (ARM64) — 기존 위치. dev/staging 또는 백업 운영.
    - **N150 16GB + NVMe 1TB** (x86_64) — primary 운영. Ubuntu 26.04 LTS.
  - **이미지**: `apps/api/Dockerfile`을 multi-platform build로 — `linux/amd64`
    - `linux/arm64`. GitHub Actions에서 `docker buildx`로 두 플랫폼 빌드 후
      GHCR push.
  - **데이터 운영**:
    - Postgres streaming replication은 사용하지 않는다(ADR-039).
    - 장애 대응은 backup/restore 후 수동 DNS / nginx upstream switch로 제한한다.
    - RustFS 동기화는 별도 backup/mirror 절차로 다루고, 본 ADR은 live mirror를 강제하지 않는다.
  - **선택 기준 (사용자 작업 환경에서)**:
    - 평상시 트래픽 / 일 호출 한도 / Dagster ETL 부하 → N150이 처리
    - Odroid는 ARM64 검증, 백업 복구 훈련, 필요 시 수동 대체 운영
  - **운영 비용 / 전력**: Odroid는 저전력 (5W) → 야간 / 비상시 단독 운영도
    가능. N150은 일반 전력.
  - **N150 환경 사전 검토 항목** (사용자가 도입 전 확인할 것):
    - Ubuntu 26.04 (예정 또는 BETA — 시점 따라 24.04 LTS fallback)
    - PostgreSQL 16 + PostGIS 3.5 호환
    - Docker / Compose 24+ 호환
    - NVMe 1TB 가용 IOPS (random 4k 80K+ 권장 — Dagster + Postgres bg)
    - 16GB RAM 사용량 ceiling (api 2GB + web 1GB + postgres 4GB + dagster
      2GB + rustfs 1GB + grafana/loki 1.5GB + 여유 4.5GB)
- **근거**:
  - 운영 안정성 / 장애 복구 시간 ↓
  - Odroid 자산 활용 + N150 신규 자원의 보강 효과
  - 멀티 플랫폼 빌드 = 향후 다른 ARM SBC / x86 NUC 등에도 호환
- **결과 (긍정)**:
  - 단일 플랫폼에 묶이지 않고 x86_64/ARM64 양쪽 배포 경로를 확보
  - 신규 기능 (Dagster ETL / Grafana / MCP 서버) 부하 흡수
- **결과 (부정)**:
  - 운영 / 모니터링 복잡도 ↑
  - DB live sync가 없으므로 장애 시 RPO는 최신 backup/snapshot에 의존
  - 두 노드의 OS / 패키지 / 시간 동기화 부담
  - 멀티 플랫폼 이미지 빌드 CI 시간 ↑
- **후속**:
  - `infra/n150/README.md` 신규 (Sprint 6) — 배포 절차
  - `docs/runbooks/odroid-docker.md` 갱신 — N150 병행 시 변경점
  - `apps/api/Dockerfile` multi-platform (Sprint 4 CI 활성화 시 함께)
  - 사용자 N150 도입 시점 / 사양 확정 후 본 ADR amendment
- **참조**: ADR-022 (백업), `docs/runbooks/odroid-docker.md`

## ADR-024: NTFS worktree = git source of truth + WSL ext4 일회용 테스트 미러

- **상태**: superseded by ADR-051
- **날짜**: 2026-06-01
- **결정자**: 사용자 + Claude
- **컨텍스트**: ADR-017로 AI 도구(Claude / Codex / Antigravity)마다 NTFS에 고정
  worktree(`F:/dev/pinvi-<agent>`)를 두고, NTFS worktree에서 git을 Windows 버전
  git(`git.exe`)으로 실행하기로 했다. 그런데 `docs/dev-environment.md`는 여전히
  ADR-004 시절의 구 모델("WSL ext4 미러가 표준 작업 위치", "Git source of truth는
  ext4", commit은 ext4 한 쪽에서만, 양방향 rsync)을 서술하고 있었다. 두 모델이
  공존하면서 다음 실제 사고가 반복됐다:
  - **worktree 포인터 환경 혼용**: codex worktree의 `.git`는
    `gitdir: /mnt/f/dev/pinvi/.git/worktrees/pinvi-codex`(WSL에서 생성),
    claude worktree는 `gitdir: F:/dev/pinvi/.git/worktrees/...`(Windows에서
    생성)로 절대경로 표기가 환경별로 달랐다. 같은 worktree를 다른 환경 git으로
    다루면 `fatal: not a git repository` / `git worktree list`에서 `prunable`로
    표시되고, 그 상태로 `git worktree prune`을 돌리면 살아있는 worktree 등록까지
    지워질 수 있다.
  - **source of truth 모호**: "ext4에서 commit" vs "NTFS worktree에서 commit"이
    문서마다 달라, 에이전트가 양방향 rsync 후 어느 쪽을 push 기준으로 삼을지
    헤맸다. 특히 rsync 왕복 중 파일 일부에 중복/오염이 섞이는 사고가 있었다.
  - **WSL에서 Windows 도구 PATH 오염**: `npm`/`git`이 `/mnt/c/...`의 Windows
    shim으로 잡혀 `node: not found`, UNC 경로 경고, 잘못된 경로 전달이 발생.
    같은 NTFS+WSL 혼용 문제를 별 저장소 `kor-travel-geo`가 ADR-041로 이미
    해결했고(동일 패턴), 본 저장소도 그 패턴으로 통일한다.
- **결정**:
  - **git source of truth = NTFS worktree**. 코드 편집 / branch / commit / push /
    PR은 NTFS worktree(`F:/dev/pinvi-<agent>`)에서 Windows git(`git.exe`)으로만
    수행한다. ADR-004의 "Git source of truth는 ext4" 문장은 **supersede**.
  - **WSL ext4 = 일회용 테스트 미러**. 의존성 설치(`uv`/`pip`/`npm`), 테스트
    (`pytest`/통합), Docker, 장기 실행(`uvicorn`)은 ext4 미러
    (`~/pinvi-workspaces/pinvi-<agent>`)에서 수행한다. **미러에서는 commit /
    push 하지 않는다.**
  - **rsync는 단방향(NTFS → ext4)**. 작업/검증 직전 NTFS worktree → ext4 미러로
    `rsync -a --delete` 복사. 검증 중 발견한 수정은 **NTFS worktree에 직접 반영**
    하고 다시 단방향 sync한다. ext4 → NTFS 역카피를 source-of-truth 절차로 쓰지
    않는다(포매터가 ext4에서 파일을 고쳤을 때만, 그 파일에 한해 NTFS로 단방향
    sync-back 후 `git diff`로 확인).
  - **worktree는 환경 전용**: 각 worktree의 git은 한 환경에서만 다룬다. 같은
    worktree를 Windows git과 WSL git으로 번갈아 조작하지 않는다. `git worktree
prune`은 그 worktree를 운용하는 환경에서만 실행한다. 환경을 바꿔야 하면 먼저
    `git worktree repair <경로>`로 포인터를 그 환경 기준으로 맞춘다.
  - **데이터(`dataset/`, `refdocs/`)**는 NTFS 원본을 기준으로 두고 ext4 미러에서는
    절대경로 또는 심볼릭 링크로 참조한다(ext4에서 변경 금지).
- **근거**:
  - NTFS worktree를 단일 git 기준으로 두면 "어디서 commit?" 모호함이 사라진다.
    Windows 탐색기 / IDE에서 같은 파일을 그대로 본다.
  - ext4를 실행 전용 일회용으로 두면 양방향 동기의 오염 위험이 사라지고, 미러는
    언제든 폐기·재생성 가능하다(I/O·inotify·권한은 ext4가 우월).
  - `kor-travel-geo` ADR-041과 동일 패턴 → 도구·저장소 간 일관.
- **결과 (긍정)**: 환경 모델 단일화. codex/antigravity도 같은 절차를 따른다.
  worktree prune 사고·rsync 오염·git.exe vs WSL git 혼용이 문서로 차단된다.
- **결과 (부정)**: 작업 직전 단방향 rsync 1회가 필요. ext4에서 포맷한 파일은
  NTFS로 sync-back 후 diff 확인하는 한 단계가 추가된다.
- **후속**:
  - `docs/dev-environment.md` 신 모델로 전면 재작성 (본 PR).
  - `AGENTS.md` "WSL ext4 미러" 섹션 + `CLAUDE.md` worktree 블록 동기 (ADR-016).
  - `docs/runbooks/codegraph-worktrees.md`에 Windows/WSL git 포인터 함정 절 +
    ADR-024 참조 추가.
- **참조**: ADR-004(미러 모델 — 디스크/경로는 유지, source-of-truth 주장만
  supersede), ADR-017(worktree + git.exe), `kor-travel-geo` 진영
  ADR-041, `docs/dev-environment.md`.

## ADR-025: 사용자 대면 geocoding은 `kor-travel-geo` v2 REST API 직접 호출

- **상태**: accepted
- **날짜**: 2026-06-02
- **결정자**: 사용자 + Claude
- **컨텍스트**: Pinvi는 두 종류의 외부 도메인 데이터를 쓴다.
  1. **Feature 데이터**(place/event/notice/price/weather/route/area) — 당시 기준은
     `kor-travel-map` 함수 직접 호출(ADR-002)이었으나, 이후 ADR-026으로
     OpenAPI HTTP 계약으로 전환.
  2. **Geocoding/주소**(주소→좌표 geocode, 좌표→주소 reverse, 주소/장소 search,
     행정구역 region 조회) — 사용자가 "geocoding 관련 기능은 kor-travel-geo v2 API에
     직접 접근"하라고 지시.
     그런데 기존 문서(`docs/api/regions.md`, `docs/kor-travel-map-integration.md`)는
     region/주소 조회를 **kor-travel-map 함수 호출 경유**로 서술해, 지시와 어긋났다.
     한편 `kor-travel-geo`는 이미 v2 REST API(`POST /v2/geocode|reverse|search`,
     candidate 목록 표면)를 제공하고, kor-travel-map도 자기 ETL 적재 시 이 v2 REST를
     HTTP로 호출한다(kor-travel-map `address-geocoding.md`, ADR-006). 즉 v2 REST가
     geocoding의 공식 표면이다.
- **결정**:
  - **Pinvi 사용자 대면 geocoding은 `kor-travel-geo` v2 REST API를 직접 HTTP 호출**
    한다. `apps/api`가 `httpx.AsyncClient`로 `POST /v2/geocode|reverse|search`를
    부른다. kor-travel-map을 경유하지 않는다.
    - 신설 endpoint(예): `GET /geo/search`, `GET /geo/reverse`, `GET /geo/geocode`
      — Pinvi가 v2 candidate를 자기 응답 셰입(`{data, meta}`)으로 래핑.
  - **Feature 데이터는 kor-travel-map 계약** — 본 결정은 geocoding 경계만 다루며,
    feature 데이터 경계는 이후 ADR-026의 OpenAPI HTTP 계약을 따른다.
  - **경계**: Pinvi는 kor-travel-geo의 **v2 REST 표면만** 의존한다. python 패키지
    (`kor_travel_geo`) in-process import나 DB 직접 접근을 사용자 대면 경로에서 쓰지
    않는다(kor-travel-map이 ETL 내부에서 쓰는 것과 별개). v1 vworld-호환 표면(`/v1/
address/*`)도 신규 사용하지 않는다 — candidate 중심 v2만.
  - **region 조회**(시도/시군구/법정동)도 v2로 수렴: 좌표→행정구역은 `POST
/v2/reverse`(`include_region=true`)의 `candidates[].region`, 행정구역 검색은
    `POST /v2/search`(`type="district"`)로 처리한다. 기존 `regions.md`의 kor-travel-map
    경유 서술은 본 ADR로 정정한다.
  - **VWorld/juso/epost 등 외부 API 직접 호출 금지** — 모두 kor-travel-geo REST 내부
    책임(`fallback="api"`). Pinvi는 v2 응답만 신뢰.
- **근거**:
  - 사용자 지시 + kor-travel-geo가 이미 v2 REST를 공식 표면으로 제공.
  - geocoding은 feature 적재와 lifecycle/배포가 다르다(별 서비스로 기동 가능,
    HTTP 경계가 자연스럽다). 함수 호출로 묶으면 kor-travel-map에 불필요한 결합.
  - kor-travel-map과 동일한 v2 표면을 공유 → 좌표·코드 해석 일관(같은 `(lon,lat)`,
    같은 region 코드 체계).
- **결과 (긍정)**: geocoding 의존이 명확한 HTTP 경계 1개로 단순화. kor-travel-map
  버전과 독립적으로 geocoding 진화. 캐싱/rate-limit을 Pinvi가 자기 경계에서 관리.
- **결과 (부정)**: in-process 함수 호출 대비 HTTP hop(직렬화·네트워크). 단 같은
  호스트(docker network)면 무시 가능. kor-travel-geo REST 서비스가 reachable해야 함
  (healthz 의존).
- **후속**:
  - `docs/integrations/kor-travel-geo.md` 신규 — v2 endpoint 계약 + httpx client 주입 +
    환경변수 + 캐싱 + 에러 매핑 + 위치 감사 + 사용처 + AI agent 체크리스트 (본 PR).
  - `docs/api/regions.md` 정정 — kor-travel-map 경유 → kor-travel-geo v2 직접.
  - `docs/architecture/user-location.md` — 역지오코딩 region label 경로를 v2 reverse로.
  - `docs/kor-travel-map-integration.md` — geocoding은 본 경계 밖임을 명시.
  - 열린 결정은 `docs/architecture/geocoding-open-decisions.md`에 별도 정리(본 PR).
- **참조**: ADR-002(superseded), ADR-026(kor-travel-map OpenAPI HTTP), ADR-003(schema
  책임), `kor-travel-map` `docs/address-geocoding.md`·ADR-006,
  `kor-travel-geo` `docs/api-reference/v2/*`.

## ADR-026: Pinvi ↔ `kor-travel-map`은 최신 OpenAPI HTTP 계약으로 전환

- **상태**: accepted
- **날짜**: 2026-06-04
- **결정자**: 사용자 + Codex
- **컨텍스트**: ADR-002는 `kor-travel-map`을 같은 venv에서 함수 직접 호출하는
  모델로 Pinvi 통합을 정의했다. 그러나 2026-06-04에 최신 `kor-travel-map`
  `main`을 새로 받아 확인한 결과, 그 저장소의 현재 권위 계약은
  `packages/kor-travel-map-admin/openapi.user.json`(Pinvi/user-facing subset)과
  `packages/kor-travel-map-admin/openapi.json`(Admin/ops/debug 포함 전체 OpenAPI)이다.
  `docs/pinvi-rest-api.md`와 `docs/openapi-admin-contract.md`도 Pinvi가
  kor-travel-map을 import/DB 직접 접근하지 않고 OpenAPI HTTP로 호출해야 한다고
  명시한다.
- **결정**:
  - Pinvi는 `kor-travel-map`을 **독립 프로그램의 OpenAPI HTTP API**로
    호출한다. 로컬 고정 포트는 API/Admin API `12301`.
    이 포트 값은 ADR-042에서 docker-manager 대역 정책에 따라 `12701`로 supersede됐다.
  - Pinvi 사용자/서비스 경로에서 `from kor_travel_map.map import ...`,
    `AsyncKorTravelMapClient`, `feature`/`provider_sync` 직접 SQL/ORM 접근을 쓰지
    않는다. HTTP client는 transport wrapper만 허용한다.
  - Pinvi/user-facing 권위 계약은 kor-travel-map 최신 `openapi.user.json`이다.
    현재 주요 경로는 `GET /features/in-bounds`, `GET /features/search`,
    `GET /features/nearby/by-target`, `GET /features/{feature_id}`,
    `POST /pinvi/features/batch`, `POST /admin/feature-update-requests`,
    `GET /admin/feature-update-requests/{request_id}`다.
  - Admin/ops/debug 경로는 최신 `openapi.json`을 따른다. 일반 사용자 API에서는
    admin/offline/dedup/ops/debug 경로를 노출하지 않는다.
  - `feature` / `provider_sync` schema 소유권은 ADR-003 그대로 유지한다. Pinvi는
    `feature_id`와 snapshot만 `app` schema에 저장하고 최신 feature 정보는
    kor-travel-map API로 조회한다.
  - Geocoding/주소/행정구역은 ADR-025 그대로 `kor-travel-geo` v2 REST 직접 호출이다.
- **근거**:
  - 최신 kor-travel-map `main`의 구현 산출물이 OpenAPI를 권위 계약으로 제공한다.
  - 독립 HTTP 경계는 kor-travel-map 자체 Admin/Dagster/ops 운영과 Pinvi 사용자 앱의
    배포·장애·버전 관리를 분리한다.
  - Pinvi가 `feature` schema 내부 모델이나 provider 변환 로직을 다시 알 필요가
    없다.
- **결과 (긍정)**: Pinvi와 kor-travel-map의 런타임 결합이 낮아지고, OpenAPI drift
  검증으로 계약 변경을 잡을 수 있다. 최신 kor-travel-map Admin/ops 표면과 일관된다.
- **결과 (부정)**: 함수 직접 호출 대비 HTTP hop과 장애 경계가 생긴다. Pinvi
  read 경로는 kor-travel-map API reachable 상태를 확인해야 하며, POI snapshot fallback
  정책이 필요하다.
- **후속**:
  - `docs/kor-travel-map-integration.md`를 OpenAPI HTTP 기준으로 전면 갱신.
  - `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, `README.md`, API/ETL 문서의 함수 호출
    표현을 OpenAPI HTTP 표현으로 정정.
  - feature read 구현 시 `httpx.MockTransport` 계약 테스트와 kor-travel-map
    `openapi.user.json` drift 확인을 추가.
- **참조**: ADR-002(superseded), ADR-003(schema 책임), ADR-025(kor-travel-geo v2 REST),
  `kor-travel-map` 최신 `packages/kor-travel-map-admin/openapi.user.json`,
  `docs/pinvi-rest-api.md`, `docs/openapi-admin-contract.md`.
- **2026-06-06 정정(ADR-027)**: 위 "근거/참조"가 가정한 kor-travel-map 산출물
  (`kor-travel-map-admin` 패키지, `openapi.user.json`, 포트 12301, `/pinvi/features/batch`)
  은 2026-06-06 `kor-travel-map` `main`(`HEAD=b775c74`) 실측 결과 **존재하지
  않는다.** kor-travel-map의 실제 HTTP 표면은 인증 없는 debug-UI(`kor-travel-map-debug-ui`,
  포트 8087, `GET /features` bbox·`GET /features/{id}`)뿐이다. ADR-026의 HTTP 방향은
  ADR-027에서 유지하되, 그 계약은 kor-travel-map이 **신규로 구축해야 할 목표**임을
  명확히 한다.

## ADR-027: kor-travel-map 통합은 운영급 HTTP 서비스로 확정 (ADR-026 reality-check)

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 사용자 (DEC-01)
- **컨텍스트**: 2026-06-06 문서·구현 정합성 감사
  (`docs/audit/2026-06-06-doc-impl-audit.md`)에서 두 저장소의 통합 모델이 정반대임을
  확인했다. Pinvi는 ADR-026으로 HTTP 계약(포트 12301)을 선언했으나, kor-travel-map은
  9개월간 in-process 함수 라이브러리(kor_travel_map ADR-003)로 만들어졌고 HTTP는 인증 없는
  debug-UI(8087)뿐이며, ADR-026이 참조한 kor_travel_map 산출물은 실재하지 않는다.
- **결정**:
  - 통합 모델은 **운영급 HTTP 서비스(DEC-01 안 B)** 로 확정한다. ADR-026 유지.
  - 이 HTTP 계약(인증 있는 운영 API, 포트 12301, 전 엔드포인트, OpenAPI 생성 +
    drift gate)은 kor-travel-map이 **신규로 구축해야 할 목표**다. 현재 미존재임을 인지한다.
    이 포트 값은 ADR-042에서 docker-manager 대역 정책에 따라 `12701`로 supersede됐다.
  - Pinvi가 kor-travel-map에 필요로 하는 능력의 권위 명세는
    `docs/kor-travel-map-requirements.md`다. kor-travel-map 에이전트가 이를 읽고 우선순위·계약을
    회신한다.
  - **클러스터링(DEC-04)**: 지도 in-bounds 클러스터링은 **kor-travel-map 서버(DB 집계)**
    가 수행한다(단일 노드 대역폭·성능). Pinvi `cluster_query.py`는 fallback 한정.
  - **feature 갱신요청 큐(DEC-05)**: 큐는 Pinvi `app` schema가 소유하고, Admin 승인
    시에만 kor-travel-map 적재 경로를 호출한다. kor_travel_map HTTP 표면 최소화.
- **결과**: feature read 전 경로가 kor_travel_map HTTP 서비스 가용성에 의존한다. v0.1.0은
  이 연동 완료까지 대기한다(DEC-06, `docs/sprints/README.md`).
- **후속**: T-066(HTTP client 구현), T-124(계약 정렬), T-148(SPRINT-4 재작성). kor-travel-map
  측 신규 HTTP 서비스 구축은 kor_travel_map 저장소 백로그.
- **참조**: ADR-026, ADR-002(superseded), `docs/kor-travel-map-requirements.md`,
  `docs/decisions-needed-2026-06-06.md` DEC-01/04/05.

## ADR-028: 정규 `feature_id` 포맷은 kor-travel-map `make_feature_id` 출력

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 사용자 (DEC-02)
- **컨텍스트**: `feature_id`가 3곳에서 다름 — Pinvi 문서 `f_{bjd}_{kind[0]}_{sha1[:16]}`,
  kor_travel_map 실제 `core.make_feature_id`(예 `{kind}:{hash}`), Pinvi **코드는 UUID**(버그).
- **결정**: feature 소유자는 kor-travel-map이므로 **`make_feature_id`의 출력이 정본**이다.
  Pinvi는 이를 **불투명 문자열**로 그대로 저장·전달한다. kor-travel-map이 확정 포맷을
  명문화한다(`docs/kor-travel-map-requirements.md` K-13). Pinvi 코드의 UUID 가정은
  제거한다(T-125).
- **참조**: ADR-027, `docs/api/features.md`, `apps/api/app/services/trip_view_builder.py`.

## ADR-029: `notice_plans` 명칭 충돌 해소 — 큐레이션은 `curated_trip_plans`

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 사용자 (DEC-03)
- **컨텍스트**: `app.notice_plans`가 "큐레이션 여행 템플릿"과 "시스템 공지" 두 뜻으로
  동명 충돌(감사 D-01/D-04).
- **결정**: 사용자 대면 "추천/큐레이션 여행"은 **`app.curated_trip_plans`**(하위
  `curated_plan_pois`, `curated_plan_attachments`)로 개명한다. `app.notice_plans`는
  운영 공지 전용으로 한정한다. 스키마 정본화는 T-137.
- **후속**: T-137에서 ORM/Alembic과 `docs/architecture/notice-plans.md`,
  `docs/api/notice-plans.md`, `docs/data-model.md`, `docs/postgres-schema.md`를 정렬했다.
- **참조**: 감사 D-01/D-04.

## ADR-030: 외부 API 규약 정본

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 사용자 (DEC-07)
- **컨텍스트**: envelope 4종·pagination 4종·좌표 4종·datetime 2종·버전 prefix 미확정이
  도메인마다 혼재(감사 A-03/04/07/08/10).
- **결정** (이후 모든 외부 API의 정본; `docs/api/common.md`가 단일 출처):
  - list 응답 = `{"data": [...], "meta": {...}}`(data는 배열). 단건 = `{"data": {...}}`.
  - 사용자 대면 list 페이지네이션 = **cursor**. Admin/S3 continuation은 예외로 명문.
  - 좌표 = `{"longitude": .., "latitude": ..}`(lng-first, 6자리). WS 포함 전 구간 동일.
  - datetime = ISO 8601 `+09:00`(KST). admin 포함 통일.
  - id 필드 = `<entity>_id`. 현재 사용자 객체는 `data.user`로 통일.
  - **URL 버전 prefix = `/v1` 노출**(라우터가 이미 `api/v1`).
  - 생성 성공 status = 영속 리소스 생성 시 `201`, 그 외 `200`.
  - 에러는 `common.md` 표준 taxonomy만 사용. 누락 코드(`DB_UNAVAILABLE`,
    `TRIPS_OWNED` 등)는 표에 등록하거나 표준 코드로 대체.
- **후속**: `common.md`/`api-contract.md` 정본화(본 PR 1차) + per-domain 일괄 정렬
  (T-123/T-124/T-126 등).
- **참조**: 감사 A-03/04/07/08/09/10/16/22, `docs/decisions-needed-2026-06-06.md` DEC-07.

## ADR-031: POI delete 정책(soft) + `trip_day_pois.feature_id` nullable

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 사용자 권고 기본값 채택 (DEC-08/DEC-09)
- **컨텍스트**: POI delete가 pois.md "미정" vs admin.md "hard"로 충돌(감사 A-15);
  `trip_day_pois.feature_id` NOT NULL이라 kor_travel_map에 없는 자유 메모 장소를 일정에 못
  넣음(감사 D-18).
- **결정**:
  - POI delete는 **soft delete**(`deleted_at`)로 통일한다. 복구·공유 링크 안정성 우선.
  - `app.trip_day_pois.feature_id`를 **nullable**로 하고, feature 없이 사용자 좌표·
    이름만으로 POI를 추가하는 경로를 허용한다.
- **후속**: `docs/api/pois.md`/`admin.md` 정렬(T-126 인접), 스키마 변경(T-138 인접).
- **참조**: 감사 A-15/D-18, `docs/decisions-needed-2026-06-06.md` DEC-08/09.

## ADR-032: 인증 토큰 기준은 access JWT + httpOnly cookie

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 구현 기준 백필 (T-151)
- **컨텍스트**: Sprint 1~2에서 회원가입/로그인/OAuth vertical slice가 먼저 구현됐지만,
  Sprint 문서에는 인증 토큰 모델이 번호 미배정 placeholder로 남아 있었다. 현재 구현은
  `apps/api/app/core/security.py`, `core/deps.py`, `api/v1/auth.py`에 박혀 있다.
- **결정**:
  - 비밀번호 저장은 Argon2id hash를 사용한다.
  - 인증 성공 시 `pinvi_access` httpOnly cookie에 HS256 access JWT를 저장한다.
    access JWT는 `sub`, `exp`, `iat`, `typ=access`를 담고, 권한 판단은 토큰 claim이
    아니라 서버 DB 조회로 수행한다.
  - `pinvi_refresh`는 opaque httpOnly cookie로 내려보내되, 서버 저장/회전/폐기와
    `POST /auth/refresh` 완성은 T-134의 명시 후속으로 둔다.
  - cookie는 `SameSite=Lax`, 운영 환경 `Secure=true`, access 15분, refresh 7일을
    기본값으로 한다.
  - 현재 활성 OAuth provider는 Google뿐이다. Naver/Kakao는 T-122 future provider로
    보류하며 현재 런타임에서 사용하지 않는다.
- **결과**: 사용자 API는 browser cookie 기반으로 단순하게 시작하고, refresh session
  저장소가 완성될 때까지 재발급/강제 세션 폐기 기능은 제한된다. Admin/RBAC는 access
  token의 `sub`로 사용자를 찾은 뒤 DB roles를 기준으로 판단한다.
- **후속**: T-134에서 `user_sessions` persistence, refresh token rotation, logout all,
  세션 목록/폐기 UI를 구현한다. OAuth provider 확장은 T-122에서 별도 PR로 다룬다.
- **참조**: `docs/api/auth.md`, `docs/integrations/social-login.md`,
  `apps/api/app/core/security.py`, `apps/api/app/api/v1/auth.py`.

## ADR-033: Admin 권한은 `users.roles[]` + 서버 dependency가 정본

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 구현 기준 백필 (T-151)
- **컨텍스트**: Sprint 3 Admin 콘솔은 RBAC를 구현했지만, Sprint 문서에는 RBAC
  ADR 번호가 배정되지 않았다. 현재 구현은 `users.roles` 배열과 `require_role`
  dependency를 기준으로 한다.
- **결정**:
  - 사용자 권한은 `app.users.roles TEXT[]`에 저장한다. 기본값은 `user`다.
  - Admin API는 `require_role(...)` dependency로 현재 사용자 row를 다시 조회하고,
    허용 role이 없으면 Admin 리소스 존재를 숨기기 위해 404 `RESOURCE_NOT_FOUND`를
    반환한다.
  - 현재 role vocabulary는 `user`, `admin`, `operator`, `cpo`다. endpoint별 허용
    role은 서버 dependency가 정본이며, Next.js Admin guard는 UX 보조 수단이다.
  - 개인정보/위치/감사 관련 action은 role 통과 후에도 별도 사유 입력과 audit log를
    남긴다.
- **결과**: 권한 정책은 token claim이나 frontend route guard에 의존하지 않는다. 권한
  매트릭스 테이블은 아직 만들지 않고, endpoint dependency로 Sprint 3~4 범위를 버틴다.
- **후속**: role이 늘어나거나 세부 scope가 필요해지면 `docs/architecture/admin-rbac.md`
  와 권한 매트릭스 테이블을 별도 ADR로 추가한다.
- **참조**: `docs/api/admin.md`, `docs/runbooks/admin.md`,
  `apps/api/app/core/rbac.py`, `apps/api/app/models/user.py`.

## ADR-034: Admin 감사 로그는 append-only hash chain으로 남긴다

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 구현 기준 백필 (T-151)
- **컨텍스트**: Sprint 3에서 `admin_audit_log` content hash chain과 위험 action
  사유 입력을 구현했으나, 해당 운영 기준의 ADR 번호가 없었다.
- **결정**:
  - Admin mutating action과 개인정보 열람 action은 `app.admin_audit_log`에 append-only로
    기록한다.
  - 각 row는 `prev_hash`와 `content_hash`를 저장한다. 신규 row의 `prev_hash`는 직전
    row의 `content_hash`이며, genesis 값에서 시작한다.
  - 감사 payload는 actor, action, resource type/id, before/after JSON, access reason,
    target PII fields, IP hash, user agent, request id, occurred_at을 포함한다.
  - 감사 로그는 삭제/수정 API를 만들지 않는다. 마스킹된 조회와 hash chain 검증만
    Admin 콘솔에 노출한다.
  - `prev_hash`는 unique constraint로 보호한다. 같은 head에서 두 row가 갈라지는 fork를
    DB가 거부한다.
  - `append_admin_audit()`는 마지막 row 조회 전에 PostgreSQL transaction-level advisory lock을
    획득해 병렬 admin action도 한 체인 head로 직렬화한다.
- **결과**: Admin 운영 행위의 추적성과 변조 감지 기준이 생긴다. 병렬 worker에서도
  app-level append 경로는 한 번에 하나의 head만 확정한다.
- **후속**: T-146의 location-audit async outbox와 함께 장기 보존/partitioning 정책을
  재검토한다.
- **참조**: `docs/api/admin.md`, `docs/compliance/pipa.md`,
  `apps/api/app/models/audit.py`, `apps/api/app/services/admin_audit.py`.

## ADR-035: Trip 실시간 협업은 단일 프로세스 in-memory WebSocket broker로 시작한다

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 구현 기준 백필 (T-128)
- **컨텍스트**: Sprint 5 DoD는 `WS /ws/trips/{trip_id}` 기반 POI CRUD/reorder
  broadcast와 presence를 요구한다. 현재 운영 모델은 N150 단일 노드 가족
  베타이며, WebSocket 수평 확장보다 빠른 vertical slice와 명확한 HTTP optimistic lock
  계약이 우선이다.
- **결정**:
  - `apps/api/app/services/realtime_broker.py`에 process-local in-memory broker를 둔다.
    broker는 `trip_id -> connection set`을 관리한다.
  - `WS /ws/trips/{trip_id}`는 access JWT cookie 또는 query token으로 인증하고,
    `app.trips.owner_user_id` / `app.trip_companions.user_id` DB 조회로 권한을 확인한다.
  - Trip/POI HTTP mutation은 DB commit 후 `trip.updated`, `poi.created`,
    `poi.updated`, `poi.deleted`, `poi.reordered`, `poi.moved`(2026-11-27 `POST /pois/{id}/move`)를
    같은 trip 채널에 publish한다.
  - presence는 `presence.heartbeat` 기반으로 `viewing_day`와 online 상태를 broadcast한다.
  - Sprint 5 운영에서는 WebSocket worker 1개 또는 sticky session을 전제로 한다.
  - 다중 worker fan-out, durable replay, restart 이후 presence 보존이 필요해지면 Redis
    Streams 또는 PostgreSQL LISTEN/NOTIFY 기반 broker ADR을 새로 쓴다.
- **결과**:
  - kor-travel-map HTTP feature read와 무관하게 Pinvi 자체 실시간 협업 slice를 검증할 수
    있다.
  - worker 간 broadcast는 아직 보장하지 않는다.
  - offline client replay와 event persistence는 제공하지 않는다.
- **후속**:
  - `apps/web/lib/websocket.ts`와 presence store / conflict dialog 연결.
  - `apps/api/app/services/optimistic_lock.py` 분리 여부는 Trip/POI version 정책이
    복잡해지는 시점에 재검토한다.
- **참조**: `docs/architecture/websocket-broker.md`, `docs/api/websocket.md`,
  `apps/api/app/api/v1/ws.py`, `apps/api/app/services/realtime_broker.py`.

## ADR-036: Curated trip plan은 자체 큐레이션과 kor_travel_map curated_features import를 모두 지원한다

- **상태**: accepted
- **날짜**: 2026-06-12
- **결정자**: 사용자
- **컨텍스트**: ADR-029는 추천 여행 템플릿의 이름을 `curated_trip_plans` 계열로
  정리했지만, curated POI와 kor_travel_map feature의 연결 정책은 모호하게 남았다. 특히
  Pinvi 내부에서 자유 메모/임시 장소 POI는 `feature_id` 없이 존재할 수 있어야
  하지만, kor-travel-map import처럼 이미 알고 있는 kor_travel_map `feature_id`가 함께 들어오는
  경우에는 POI를 feature-backed로 연결할 수 있다.
  또한 2026-06-12 기준 `kor-travel-map`에 `curated_features` 기능이 추가되어,
  Pinvi가 해당 REST API를 호출해 `curated_features`를 Pinvi
  `curated_trip_plans`로 1:1 복사하는 후속 흐름을 설계에 포함해야 한다. 단,
  `curated_features`의 상세 REST 계약과 구현은 아직 Pinvi에 붙지 않았다.
- **결정**:
  - Curated trip plan의 생성 소스는 둘 다 정식이다.
    1. **Pinvi-native 큐레이션**: Admin/운영자가 Pinvi 안에서 직접 기획/생성하는
       추천 plan.
    2. **kor_travel_map `curated_features` import**: Pinvi가 kor-travel-map REST API로
       curated feature 정보를 조회해 Pinvi `curated_trip_plans` /
       `curated_plan_pois`로 1:1 복사하는 추천 plan.
  - `app.trip_day_pois.feature_id`와 `app.curated_plan_pois.feature_id`는 nullable이다.
    POI는 feature 없이도 존재할 수 있다(ADR-031 유지).
  - Curated trip plan은 POI 묶음이며, 각 POI는 선택적으로 kor_travel_map feature에 연결된다.
    외래키는 두지 않고 `feature_id` 문자열만 저장한다(Pinvi ↔ kor_travel_map 책임 분리).
  - kor-travel-map import가 `feature_id`를 제공하는 경우 Pinvi는 같은 curated plan 안에서 해당
    feature-backed POI를 먼저 찾고, 없으면 새 `curated_plan_pois` row를 생성해 plan에
    연결한다. 이미 있으면 기존 POI를 재사용한다.
  - kor_travel_map `curated_features` import에서는 kor_travel_map curated feature 1건을 Pinvi
    curated trip plan 1건으로, 그 하위 항목/POI를 `curated_plan_pois`로 복사한다.
    kor_travel_map 항목이 `feature_id`를 제공하면 feature-backed POI로 저장하고, 제공하지 않거나
    Pinvi-native로 만든 자유 장소는 `feature_id = null`로 저장한다.
  - feature 없는 curated POI는 copy 시 feature 없는 사용자 `trip_day_pois`로 복사된다.
    임시 `curated:<id>` 같은 가짜 feature id를 만들지 않는다.
- **결과**: Pinvi가 자체적으로 만든 추천 plan과 kor_travel_map `curated_features`에서 가져온
  추천 plan이 같은 Pinvi 도메인 모델을 공유한다. 사람/Admin이 만든 자유 POI와
  kor-travel-map import가 만든 feature-backed POI가 같은 curated plan 안에 공존할 수 있고,
  kor_travel_map feature 표준화가 가능한 import 경로는 feature-backed 경로를 사용해 중복 POI 생성을
  줄인다.
- **후속**:
  - kor_travel_map `curated_features` import endpoint와 client를 유지하고, source version/etag
    provenance 컬럼을 갱신한다.
- **참조**: ADR-029, ADR-031, `docs/architecture/notice-plans.md`,
  `apps/api/app/services/notice_plan.py`.

## ADR-037: 로컬 고정 포트는 5432/12101/12105/12301/12501/12505로 재배정한다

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

## ADR-038: HTTP rate limit은 운영에서 Postgres 고정-window 버킷을 사용한다

- **상태**: accepted
- **날짜**: 2026-06-13
- **결정자**: Codex
- **컨텍스트**: T-195는 `/public/*`, 인증 사용자 경로, 로그인/가입/재설정 같은 abuse
  표면에 공통 rate-limit를 요구한다. 단순 process-local memory limiter는 Uvicorn worker
  2개에서 한도를 worker 수만큼 늘려 버린다. Redis는
  현재 Pinvi 운영 스택에 없고, Postgres는 이미 필수 의존이다.
- **결정**:
  - FastAPI 전역 `RateLimitMiddleware`를 둔다.
  - `PINVI_RATE_LIMIT_BACKEND=auto` 기본값은 `production`/`staging`에서 Postgres,
    `development`/`test`/`smoke`에서 memory를 사용한다.
  - 운영/staging Postgres backend는 `app.rate_limit_buckets`에 1분 fixed-window counter를
    atomic upsert로 저장한다.
  - bucket key는 정책명과 IP/user/token/email 식별자를 HMAC-SHA256으로 해시해 저장하고,
    원문 IP/email/token은 DB에 저장하지 않는다.
  - rate-limit 저장소 장애는 기본 fail-closed(`503 SERVICE_UNAVAILABLE`)다.
  - `/health`, `/health/db`, `/metrics`, `/docs`, `/redoc`, `/openapi.json`과 `OPTIONS`는
    rate-limit에서 제외한다.
- **2026-11-05 #653 보완**: 검증된 사용자 UUID별 양의 상한을 설정으로 네 사용자 정책에 적용한다. 대상의 유효 blocked가 우선하고 allowed도 상한을 우회하지 않는다. 비대상의 기존 선택 의미와 identity/HMAC 산식은 유지한다. 관리자 관측도 같은 한도를 사용한다. 전역 기본값은 바꾸지 않으며 운영 명단은 코드에 고정하지 않는다.
- **결과**:
  - 운영에서 다중 worker/두 노드가 같은 한도를 공유한다.
  - Redis 없이도 Sprint 6 운영 배포 전 abuse guard를 닫을 수 있다.
  - 모든 요청에 Postgres hit가 생기므로 고트래픽 전환 시 Redis/token-bucket ADR을
    새로 검토한다.
- **후속**:
  - T-195 구현: `app.rate_limit_buckets` migration, `RateLimitMiddleware`, 단위 테스트,
    API 문서 갱신.
  - T-108 운영 배포 문서에서 production/staging은 `PINVI_RATE_LIMIT_BACKEND=postgres` 또는
    `auto` + `PINVI_ENVIRONMENT=production`을 강제한다.
- **참조**: `docs/api/common.md` §8, `docs/api/public.md`, `apps/api/app/middleware/rate_limit.py`.

## ADR-039: 운영 노드 간 Postgres streaming replication은 사용하지 않는다

- **상태**: superseded by ADR-067
- **날짜**: 2026-06-13
- **결정자**: 사용자
- **컨텍스트**: ADR-067 이전 운영 모델에서 N150을 primary, Odroid를 replica/hot-standby로
  두는 안을 검토했다. 이 항목은 당시 streaming replication을 채택하지 않은 역사 기록이다.
- **결정**:
  - 당시 N150/Odroid 병행 운영에서도 Postgres streaming replication은 구성하지 않았다.
  - `pg_basebackup`, physical replication slot, `pg_is_in_recovery()` 기반 doctor,
    `pg_promote()` 기반 failover 절차를 Pinvi 운영 문서와 스크립트에 두지 않는다.
  - 현재 Odroid 실행·복구·대체 배포 경로는 ADR-067에 따라 폐기한다.
  - 장애 대응은 `docs/runbooks/backup-restore.md`의 snapshot/restore 절차와 수동
    Cloudflare/nginx 전환을 따른다.
- **근거**:
  - 현재 운영 규모에서는 live replication의 설정·감시·split-brain 위험이 이득보다 크다.
  - 이미 ADR-022에 backup/restore 핫스왑 정책이 있으므로, 우선 그 절차를 정본으로 삼는다.
- **결과 (긍정)**:
  - (당시) 운영 runbook과 doctor가 streaming replication을 구성하지 않는 방식과 일치했다.
  - replica/promote 오조작으로 인한 split-brain 위험을 줄인다.
- **결과 (부정)**:
  - N150 장애 시 RPO/RTO는 최신 backup과 수동 복구 숙련도에 의존한다.
  - 현재 운영 노드·복구 대상은 ADR-067의 N150 하나다.
- **후속**:
  - T-108 문서/스크립트에서 streaming replication 관련 내용과 코드를 제거한다.
  - 향후 live replication이 다시 필요해지면 ADR-067을 supersede하는 새 ADR로 Patroni/repmgr/managed Postgres 등
    대안을 비교한다.
- **참조**: ADR-022, ADR-023, `docs/runbooks/deploy.md`,
  `docs/runbooks/backup-restore.md`.

## ADR-040: Docker 빌드/실행은 kor-travel-docker-manager를 1차 경로로 쓰고 docker-app.sh로 폴백한다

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

## ADR-041: Expo `apps/mobile` 구조 스캐폴드를 추가하고 활성화는 Sprint M-1로 분리한다

- **상태**: accepted (2026-06-16 **활성화 완료**)
- **날짜**: 2026-06-13
- **결정자**: 사용자 + Claude
- **2026-06-16 활성화**: Sprint M-1 활성화 완료 — `apps/mobile`을 root `workspaces`에 등록하고
  Expo SDK 56 의존성을 설치(`package-lock.json` 갱신, `expo install --check`로 네이티브 모듈
  정합). 루트 `npm run typecheck`에 `apps/mobile`이 포함되며 전 workspace typecheck/lint/web
  build/Vitest(68) 통과. **의도적 CI-safe 유예는 종료** — web CI `npm ci`가 Expo 트리를 설치하고
  typecheck에 `apps/mobile`을 포함한다(web CI가 다소 무거워짐). 후속(2026-06-16): `expo-doctor`
  **21/21 통과**(빌드 준비) — `newArchEnabled` flag 제거(SDK 56 기본), metro hierarchical lookup
  복원, react 19.2.6 단일화. EAS 클라우드 빌드는 Expo 계정 로그인이 필요해 사용자가
  `eas login` / `eas init` / `eas build`를 수행한다.
- **컨텍스트**: ADR-011이 Next.js 웹 + Expo 모바일 공용 패키지 구조를 박았고,
  `packages/*`(schemas/api-client/state/design-tokens/hooks/i18n)는 처음부터 플랫폼
  무관 + 어댑터 주입형으로 작성됐다(frontend.md §2, §6). 남은 것은 `apps/mobile` Expo
  앱을 실제로 박는 일이다. 다만 CI(`.github/workflows/web.yml`)가 `npm ci`로 설치하므로,
  `apps/mobile`을 root `workspaces`에 넣으면 Expo/RN 의존성을 `package-lock.json`에
  커밋해야 하고(안 하면 `npm ci` 실패), 커밋하면 매 web CI가 무거운 Expo 트리를 설치하게
  된다.
- **결정**:
  - `apps/mobile`에 **Expo SDK 53 구조 스캐폴드**를 추가한다: `app/`(Expo Router 진입 +
    `(auth)` group), `lib/`(api/location/storage/stores 플랫폼 어댑터),
    app.json/babel/metro/tailwind(NativeWind)/tsconfig, 공용 패키지 import 검증. 공용
    로직·데이터는 `@pinvi/*`에서 그대로 가져오고 `apps/mobile`은 어댑터 + RN 화면만
    갖는다(frontend.md §2.1).
  - **CI-safe를 위해 스캐폴드는 install 그래프 밖에 둔다**: root `workspaces`에 등록하지
    않고 의존성도 설치하지 않는다(`package-lock.json` 미변경). 따라서 스캐폴드 추가 PR은
    web/api/etl CI를 트리거하지 않고 머지된다.
  - **활성화(workspaces 등록 + `npm install` + `expo install` 버전 정합 + development
    build 생성 + 화면 구현 + EAS)는 별도 Sprint M-1**에서 수행한다. 절차는
    `apps/mobile/README.md`이며, 런타임 기준선은 ADR-043을 따른다.
- **결과**: ADR-011의 모바일 구조가 코드로 박혔고, 활성화 비용(설치/화면)만 남았다. 공용
  패키지가 RN에서 import되는 wiring을 코드로 증명한다. 본 스캐폴드의 CI footprint는 0이다.
- **참조**: `apps/mobile/README.md`, `docs/architecture/frontend.md` (§2, §6, §8, §10),
  ADR-011, `.github/workflows/web.yml`, `.github/workflows/aggregate-ci.yml`.

## ADR-042: 로컬 포트 정책은 `kor-travel-docker-manager` target 대역을 따른다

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

## ADR-043: 모바일 앱은 Expo Dev Client와 EAS Build를 기준으로 하고 Expo Go를 사용하지 않는다

- **상태**: accepted
- **날짜**: 2026-06-15
- **결정자**: 사용자 + Codex
- **2026-06-16 갱신**: 기준 Expo SDK를 **53 → 56**으로 상향한다(사용자 결정). RN 0.85 / React
  19.2 기준이며 `apps/mobile/package.json`·README·`frontend.md`·`expo-implementation-plan.md`와
  maplibre-vworld-react example(SDK 56)에 정합한다. Dev Client / EAS / New Architecture /
  Android minSdk 24 / VWorld 비번들 정책은 동일하게 유지한다.

### 컨텍스트

ADR-041로 `apps/mobile` Expo SDK 53 스캐폴드는 추가됐지만, 실제 모바일 실행 경로가
Expo Go인지, Expo Dev Client인지, EAS Build인지가 명시적으로 고정되지 않았다. Pinvi
모바일은 위치, SecureStore, 향후 VWorld 지도/토큰 발급, native map 계층, React Native
New Architecture 검증을 포함하므로 Expo Go의 고정 native runtime에 기대면 실제 운영
바이너리와 개발 검증이 갈라진다. 또한 Android 최소 SDK와 VWorld API key 처리 방식은
초기 스캐폴드 단계에서 기준선을 박아야 후속 Sprint M-1 구현이 흔들리지 않는다.

### 결정

- `apps/mobile`은 **Expo Dev Client**를 사용한다. development build에는
  `expo-dev-client`를 포함하고, Metro 실행은 `expo start --dev-client`를 기준으로 한다.
- **Expo Go는 사용하지 않는다.** README, npm script, 활성화 절차에서 Expo Go QR 실행 경로를
  안내하지 않는다.
- **EAS Build를 모바일 빌드 정본으로 둔다.** `apps/mobile/eas.json`에
  `development` / `preview` / `production` profile을 두며, `development` profile은
  `developmentClient: true`와 internal distribution을 사용한다.
- React Native는 **New Architecture 기준**이다. SDK 56(RN 0.85)에서 New Architecture가
  기본이며, `app.json`의 `newArchEnabled` flag는 SDK 56 app config 스키마에서 제거됐다(별도 설정
  불필요 — `expo-doctor`가 추가 property로 거부).
- Android는 **`minSdkVersion` 24 이상**을 기준으로 한다(Expo SDK 56의 `expo.modules.ui`가
  minSdk 24를 요구 — 2026-06-16 EAS 빌드 manifest merge 실패로 확인). Expo managed/CNG 흐름에서
  `expo-build-properties` config plugin으로 `android.minSdkVersion = 24`을 설정한다.
- 모바일 앱에는 `EXPO_PUBLIC_VWORLD_API_KEY`를 두지 않는다. 앱 설정에는 Pinvi API base와
  VWorld server-issued token endpoint 같은 public 설정만 둔다. 실제 VWorld API key/token은
  Pinvi API가 발급하고, 모바일 클라이언트는 그 endpoint를 호출해 단기 token 또는 proxy 세션을
  받아 사용한다.

### 근거

- Expo 공식 문서에서 development build는 `expo-dev-client`를 포함한 debug build이며,
  production-grade 앱은 Expo Go보다 development build가 적합하다고 설명한다.
- EAS Build의 기본 development profile은 `developmentClient: true` + internal distribution을
  기준으로 하므로 Pinvi의 장치 테스트/팀 배포 흐름과 맞다.
- Expo Go는 앱 native library set이 고정되어 있어 native config, custom plugin, key 발급형
  지도 구조를 검증하기 어렵다.
- native 앱에 VWorld key를 직접 번들하면 웹의 origin whitelist와 같은 보호가 불가능하다.
  모바일은 서버 발급/프록시 세션 방식으로 분리하는 편이 보안·폐기·rate-limit에 유리하다.

### 결과

- `apps/mobile/package.json`의 기본 start/android/ios script는 Dev Client 경로를 사용한다.
- `apps/mobile/eas.json`이 추가되어 EAS Build profile이 코드로 고정된다.
- `apps/mobile/app.json`은 `expo-dev-client`, `expo-build-properties`(minSdk 24),
  VWorld server-issued 설정을 갖는다(New Architecture는 SDK 56 기본).
- Sprint M-1에서 workspace 등록과 lockfile 갱신을 하더라도 Expo Go로 후퇴하지 않는다.

### 후속

- Sprint M-1 활성화 시 WSL ext4 미러에서 `npm install`과
  `npm --workspace @pinvi/mobile exec -- expo install --check`를 실행해 Expo SDK 56 호환
  버전을 lockfile에 반영한다.
- 모바일 지도 구현 전 Pinvi API에 VWorld 단기 token/proxy session 발급 endpoint를 추가하고,
  rate-limit/audit/redaction 정책을 문서화한다.
- 모바일 지도 엔진(`maplibre-react-native` 또는 WebView 임베드)은 별도 ADR로 확정한다.

### 참조

- ADR-011, ADR-041
- `apps/mobile/README.md`
- `docs/architecture/frontend.md`
- `docs/integrations/maplibre-vworld.md`

## ADR-044: 모바일 지도 엔진은 `maplibre-vworld-react`(`vworld-map-rn`)이며 vendored tarball로 소비한다

- **상태**: accepted
- **날짜**: 2026-06-16
- **결정자**: 사용자 + Claude

### 컨텍스트

ADR-043의 후속(“모바일 지도 엔진은 별도 ADR로 확정”). 모바일 지도는 별 저장소
`digitie/maplibre-vworld-react`(RN 패키지 `vworld-map-rn`, 공통 `vworld-map-core`)가 소유하며,
`@maplibre/maplibre-react-native` 위에서 VWorld 타일을 표출한다. 이 패키지들은 **의도적으로 npm에
발행하지 않는다**(maplibre-vworld-js와 동일 방침). 따라서 Pinvi가 소비하려면 발행 없이 설치
가능한 경로가 필요하고, npm은 workspace-symlink된 `vworld-map-core`를 단일 tarball로 번들하지
못하므로 `core` + `rn` **두 tarball을 함께 핀**해야 한다(해당 저장소 #2).

### 결정

- 모바일 지도 엔진은 `vworld-map-rn`으로 확정한다(WebView 임베드 대안 폐기).
- 소비는 **vendored tarball**(`apps/mobile/vendor/vworld-map-{core,rn}-<ver>.tgz`)을 `file:`
  의존으로 핀한다. `core`/`rn` 두 개를 함께 핀해 `rn`의 `vworld-map-core` 의존을 top-level에서
  만족시킨다. CI(`npm ci`)가 네트워크/외부 release asset에 의존하지 않고 self-contained.
- VWorld 키는 ADR-043대로 **server-issued** — `GET /mobile/vworld/token`으로 받아
  `VWorldMapView`의 `apiKey`로 주입한다. 앱에 키를 번들하지 않는다.
- `@maplibre/maplibre-react-native`는 네이티브 모듈이므로 config plugin을 `app.json`에 추가하고,
  지도 화면은 **EAS Dev Client 빌드에서만** 동작한다(Expo Go 미사용, ADR-043).
- 라이브러리 변경이 필요하면 `maplibre-vworld-react`에 이슈→PR→머지 후 tarball을 재pack해 핀을
  갱신한다(예: 본 라운드의 #21 markers color parity).

### 근거

- npm 미발행은 상위 라이브러리 방침이고, vendored tarball은 외부 release asset URL보다 CI
  재현성이 높다(블롭이 repo에 self-contained, lockfile integrity로 고정).
- `vworld-map-rn`은 `tileUrlTransform`(키 주입 훅)·controlled camera(`flyTo`/`fitBounds`)·
  도메인 프리미티브(Place/Price/Weather/Cluster)·Marker prop parity를 제공해 ADR-043 키 정책과
  Pinvi 마커 팔레트를 만족한다(해당 저장소 #3/#8/#5/#6/#10 해소 확인).

### 후속

- 트립 POI 16색 마커/클러스터·feature 검색(POI 추가)·VWorld token TTL 갱신을 후속 화면에서 연결.
- 라이브러리 버전 핀 갱신 시 `apps/mobile/vendor/` tarball + lockfile을 함께 갱신한다.

### 참조

- ADR-043, ADR-026(외부 계약), `digitie/maplibre-vworld-react`(#2 git/tarball 설치, #21 markers parity)
- `docs/architecture/expo-implementation-plan.md` §4, `apps/mobile/app/(app)/map.tsx`

## ADR-045: 모바일 VWorld 키 런타임 정책 — 현 단계는 인증 게이트 + 감사 로깅의 "문서화된 운영 제한", opaque token/tile proxy는 공개 배포 전 게이트

- **상태**: accepted
- **날짜**: 2026-06-17
- **결정자**: 사용자 + Claude

### 컨텍스트

ADR-043/044는 "모바일은 VWorld 키를 앱에 번들하지 않고 `GET /mobile/vworld/token`으로
server-issued로 받는다"까지만 정했다. 현재 구현(`apps/api/app/api/v1/mobile.py`)은
인증된 클라이언트에 **실제 장기 `PINVI_VWORLD_API_KEY` 원본을 그대로** 내려준다.
응답의 `ttl_seconds`는 클라이언트 refetch 힌트일 뿐 **서버가 강제하는 만료가 아니며**,
opaque token도 tile proxy도 아니다(이슈 #215 P1 — #194/#208). 즉 "키를 번들하지 않는다"는
앱 바이너리 정적 추출은 막지만, 인증 토큰을 확보한 주체는 런타임에 원본 키를 얻는다.

웹은 origin 화이트리스트로 키 도용을 제한하지만(ADR-015, maplibre-vworld §8), native
앱은 origin 보호가 없어 이 제약이 더 크다. 운영(공개 배포) 전에 키 노출면을 좁혀야 한다.

### 결정

- **현 단계(Dev Client + 내부 테스트, Sprint M-1)** 는 raw key 발급을 **명시적·한시적
  운영 제한으로 수용**한다. 단, 다음을 강제한다:
  1. endpoint는 **인증 필수**(`CurrentUserId`) — 익명 발급 금지. (구현됨)
  2. 키 미설정 시 **503** — 빈 키를 흘리지 않는다. (구현됨)
  3. 발급 시 **구조화 감사 로그**(`mobile.vworld_token_issued`, `user_id`/`ttl_seconds`만)
     를 남긴다. **키 원본은 로그/Sentry/`api_call_log` 어디에도 남기지 않는다.** (본 ADR에서 추가)
  4. endpoint는 운영 rate-limit 미들웨어(ADR-038, Postgres fixed-window) 적용 범위에 둔다.
  5. 클라이언트는 `ttl_seconds` 경과 시 token을 **refetch**하고, 네트워크 복구/foreground
     재개 시 재시도한다(후속 — `map.tsx` AppState/NetInfo 연동).
- **공개 배포(앱스토어/플레이스토어 정식 배포, Sprint M-2 이후) 전 하드 게이트**: raw key
  발급을 폐기하고 다음 중 하나로 대체한다.
  - (A) **Pinvi 서명 opaque 단기 token** — 서버가 짧은 TTL을 **강제 만료**하고, 타일 요청은
    Pinvi가 검증/교환한다. 또는
  - (B) **tile proxy** — 앱은 Pinvi 경유로 타일을 받고, 원본 키는 서버에만 둔다
    (maplibre-vworld §4.6 `transformRequest` 프록시의 모바일 대응).
- 위 중 무엇으로 갈지는 운영 트래픽/VWorld TOS·한도(maplibre-vworld §9) 측정 후 별도 ADR로
  확정한다. 본 ADR은 **그때까지의 인터림 정책과 게이트 조건**을 박는다.

### 근거

- "번들 안 함"만으로는 native 키 노출을 막지 못한다 — 정적 추출 ≠ 런타임 추출. 인터림
  단계에서도 인증 게이트 + 감사 로깅 + 키 redaction으로 노출면을 좁히고 추적 가능하게 둔다.
- 단기 opaque token/proxy는 서버 강제 만료·교환 검증이 필요해 구현 비용이 있다. Dev Client
  내부 테스트 단계에서 이를 선결로 묶으면 모바일 진행이 막힌다 — 공개 배포 게이트로 미룬다.
- raw key를 로그에 남기지 않는 것은 즉시·저비용이고 사고 위험이 가장 크므로 본 ADR에서 강제한다.

### 후속

- `map.tsx`에 `ttl_seconds` 기반 refetch + AppState(foreground 재개)/NetInfo(네트워크 복구)
  재시도를 연결(이슈 #215 P1 — #208 reconnect smoke).
- vendored tarball(`apps/mobile/vendor/vworld-map-{core,rn}-*.tgz`) source commit/checksum/
  provenance를 `apps/mobile/README.md` 또는 본 ADR 참조 문서에 기록(이슈 #215 P1 — #208).
- 공개 배포 게이트 도달 시 (A)/(B) 결정 ADR을 신규로 박는다.

### 참조

- ADR-043(키 정책), ADR-044(지도 엔진), ADR-038(rate-limit), ADR-015/maplibre-vworld §8(웹 키 정책)
- `apps/api/app/api/v1/mobile.py` `get_vworld_token`, `apps/mobile/app/(app)/map.tsx`
- 이슈 #215 P1(#194/#208)

## ADR-046: Web 지도 클라이언트도 `maplibre-vworld-react`의 `vworld-map-web`으로 전환

- **상태**: accepted
- **날짜**: 2026-06-18
- **결정자**: 사용자 + Codex

### 컨텍스트

ADR-015는 Kakao Maps SDK를 폐기하고 VWorld + MapLibre GL JS 기반 내부 라이브러리를 웹
지도 클라이언트로 채택했다. 이후 별 저장소 `digitie/maplibre-vworld-react`가 공통 core와
웹/모바일 패키지를 함께 소유하는 구조가 됐고, 모바일은 ADR-044에서 이미 `vworld-map-rn` +
`vworld-map-core` vendored tarball 소비로 확정됐다.

사용자는 웹 지도뷰도 "maplibre vworld react"로 변경하고 기존 `maplibre-vworld-js`
의존성을 삭제하라고 지시했다. 현재 `maplibre-vworld-react`는 npm에 발행하지 않는 방침이므로,
웹도 모바일과 같은 self-contained tarball pin 방식이 필요하다.

### 결정

- `apps/web` 지도 클라이언트 의존성은 `maplibre-vworld` / `maplibre-vworld-js`가 아니라
  `maplibre-vworld-react`의 웹 패키지 **`vworld-map-web`**과 공통 패키지
  **`vworld-map-core`**로 둔다.
- `vworld-map-web`은 `apps/web/vendor/vworld-map-web-1.0.0.tgz`를 `file:` 의존으로
  핀한다. `vworld-map-core`는 Mobile이 이미 사용하는
  `apps/mobile/vendor/vworld-map-core-1.0.0.tgz` file spec을 Web도 공유해 npm workspace
  hoist가 같은 package instance를 보도록 한다. CI(`npm ci`)가 외부 release asset이나
  git archive에 의존하지 않도록 한다.
- `maplibre-gl`은 `vworld-map-web`의 peer/runtime 기반이므로 `apps/web` 의존성에 계속 둔다.
- Pinvi 앱 코드는 `apps/web/components/map/vworldPrimitives.tsx`를 단일 import facade로
  유지한다. 단, 이는 Pinvi 도메인 wrapper가 아니라 SSR/dynamic import와 타입 re-export를 모으는
  웹 앱 내부 경계다.
- VWorld 웹 키 정책은 ADR-015의 `NEXT_PUBLIC_VWORLD_API_KEY` + VWorld origin whitelist 모델을
  유지한다. 모바일 키 런타임 정책은 ADR-043/045를 따른다.
- 부족 기능이나 공통 primitive 변경은 `maplibre-vworld-react` 저장소에 이슈/PR로 처리하고,
  Pinvi에는 provider/feature 도메인 wrapper를 만들지 않는다(ADR-005 mirror).

### 근거

- 웹과 모바일이 같은 `maplibre-vworld-react` 계열(`vworld-map-core`)을 공유하면 좌표, 마커,
  클러스터, URL redaction 같은 공통 primitive drift가 줄어든다.
- vendored tarball은 npm 미발행 방침을 유지하면서 lockfile integrity와 repo self-contained
  빌드를 제공한다.
- 기존 `maplibre-vworld` dist의 Next dev `require("react")` 보정 shim은 새 `vworld-map-web`
  패키지 소비에서는 필요하지 않다.

### 결과

- `apps/web/package.json`에서 `maplibre-vworld` 의존성을 제거하고
  `vworld-map-core` / `vworld-map-web` `file:` 의존성을 추가한다.
- `apps/web/next.config.mjs`의 `transpilePackages`는 `vworld-map-core`,
  `vworld-map-web`을 포함한다.
- 웹 지도 컴포넌트는 `vworld-map-web`의 `VWorldMapView`, `ClusterLayer`, `MakiMarker`,
  `Popup`, `UserLocationMarker`, `MapContextMenu`를 사용한다.
- 기존 `maplibre-vworld/style.css`와 dev React `require` shim은 제거한다.

### 후속

- `maplibre-vworld-react` 패키지 갱신 시 `apps/web/vendor/` tarball과 `package-lock.json`을
  함께 갱신하고, source commit / checksum provenance를 통합 문서나 작업 일지에 기록한다.
- v0.1.0 release notes에는 웹 지도 의존성이 `vworld-map-web`으로 바뀐 사실을 반영한다.

### 참조

- ADR-015, ADR-044, ADR-045
- `docs/integrations/maplibre-vworld.md`
- `docs/tasks.md` T-201

## ADR-047: 운영 도메인은 gitignore된 `.env`로만 주입(공개 repo 비노출) + Dagster webserver는 12802

- **상태**: accepted
- **날짜**: 2026-06-20
- **결정자**: 사용자 + Claude

### 컨텍스트

`digitie/pinvi`는 **공개 repo**다. 그런데 운영 도메인(개인 dynamic-DNS 도메인)이
`.env.example`·런북·API 예시 문서 등 추적 파일 23곳에 하드코딩되어 외부에 노출되어
있었고, 일부는 구 표기(`pinviapi`, 하이픈 없음)였다. 또한
`infra/docker-compose.app.yml`은 `PINVI_ENVIRONMENT: smoke`·CORS·web build arg를
하드코딩해 운영 `.env`가 도메인을 override할 수 없었다. Dagster는 `apps/etl/Dockerfile`이
없어 컨테이너 경로가 미완성이었고, dev compose는 `12802:3000`(컨테이너 3000)으로
webserver 포트가 호스트 매핑과 불일치했다.

사용자 운영 주소(실값은 비공개 `infra/.env.prod`에만; 여기 표기는 placeholder):
web `pinvi.example.com`, api `pinvi-api.example.com`, dagster
`pinvi-dagster.example.com`, RustFS API `s3-api.example.com`, RustFS 콘솔
`s3.example.com`. 모두 reverse proxy → 로컬 고정 포트.

### 결정

- **실제 운영 도메인/시크릿은 공개 repo에 커밋하지 않는다.** gitignore된
  `infra/.env.prod`(템플릿 `infra/.env.prod.example`, placeholder `*.example.com`)에만
  두고, compose `--env-file`(scripts의 `PINVI_ENV_FILE`, 기본 `.env`)로 주입한다.
  추적 문서/예시의 실도메인은 모두 `*.example.com` placeholder로 치환한다.
- CI(`docker-images.yml`)의 빌드타임 `NEXT_PUBLIC_PINVI_API_URL`은
  `secrets.NEXT_PUBLIC_PINVI_API_URL`(또는 manual dispatch input)에서 받고, 코드에는
  placeholder fallback만 둔다.
- `infra/docker-compose.app.yml`의 운영 민감 값(ENVIRONMENT/DATABASE_URL/JWT/CORS/
  WEB_BASE_URL/OAUTH_CALLBACK/RUSTFS public/SENTRY env, web build arg)은
  `${VAR:-smoke기본값}`으로 override 가능하게 한다. 모바일 app bundle id(`app.json`)는
  앱 정체성(스토어/딥링크)이라 비노출 대상이 아니다(유지).
- **Dagster webserver는 컨테이너/호스트 모두 12802로 바인딩한다.** `apps/etl/Dockerfile`을
  신설(`dagster-webserver -h 0.0.0.0 -p 12802 -m pinvi.etl.definitions`)하고, dev/prod
  compose 모두 `12802:12802` + profile `etl`로 서비스를 둔다. `pinvi-dagster.<domain>`은
  reverse proxy → `:12802`.

### 근거

- 공개 repo에서 개인 운영 도메인 비노출은 기본 보안 위생이며, 단일 `.env` 진입은 운영자가
  도메인/시크릿을 한곳에서 관리하게 한다.
- presigned 서명 host(`PINVI_RUSTFS_PUBLIC_ENDPOINT_URL`)는 브라우저 접근 도메인(`s3-api`)과
  일치해야 유효하므로 server→RustFS 내부 endpoint(`app-rustfs:9000`)와 분리한다.
- Dagster 포트를 12802로 통일하면 CLAUDE.md 로컬 고정 포트 정책과 dev/prod가 일치한다.

### dev/prod 운영 모델

- **별도 지시가 없으면 작업 대상은 dev.** dev/prod는 같은 12xxx 고정 포트를 쓴다.
- **dev**: 이 worktree에서 직접 띄운다 — native `scripts/dev-up.sh`(uvicorn/next/dagster를
  `127.0.0.1`의 12xxx로 bind) 또는 dev Docker(`infra/docker-compose.yml`). **dev Docker의
  기본 네트워크는 host 모드**: 컨테이너가 호스트 net을 공유해 `127.0.0.1`의 12xxx로 직접
  bind하고(remap·서비스 DNS 없음), 내부 참조는 `127.0.0.1:port`를 쓴다. RustFS는 host
  모드라 `RUSTFS_ADDRESS=:12101`/`:12105`로 직접 bind한다. observability profile은 metric
  스크레이프 타겟 때문에 bridge 유지.
- **prod**: `kor-travel-docker-manager`(`ktdctl`)로 컨테이너를 올리고 **공식 도메인**
  (gitignore `infra/.env.prod`, reverse proxy → 12xxx)을 적용한다.
- **포트 충돌 정책**: 고정 포트가 이미 점유돼 있으면 **새 포트로 바꾸지 않는다.** prod/dev
  무관하게 **강제종료 여부를 사용자에게 묻고**, 거부하면(또는 비대화형 기본) **작업을 중지**
  한다. `scripts/dev-up.sh`는 자동 종료하지 않으며 `PINVI_DEV_FORCE_KILL=1`로만 비대화형
  강제종료한다. `scripts/dev-down.sh`는 명시적 종료 경로다.

### 결과

- 신규: `infra/.env.prod.example`(추적), `infra/.env.prod`(gitignore), `apps/etl/Dockerfile`.
- 변경: `infra/docker-compose.app.yml`(parameterize + `app-dagster` 서비스),
  `infra/docker-compose.yml`(dev 기본 host 네트워크 + RustFS 12101/12105 직접 bind + dagster
  12802), `scripts/dev-up.sh`(127.0.0.1 bind + 포트 점유 시 ask-before-kill),
  `scripts/{deploy-node,docker-app}.sh`(`PINVI_ENV_FILE`/`PINVI_ENABLE_DAGSTER`),
  `.gitignore`(`.env.prod`/`.env.production`), `.github/workflows/docker-images.yml`(secret 주입),
  `CLAUDE.md`/`AGENTS.md` 포트·dev/prod 정책, 추적 문서 23곳 도메인 placeholder화.

### 참조

- ADR-024(NTFS/ext4), ADR-040/042(Docker/포트), ADR-038(rate-limit), `docs/runbooks/deploy.md`,
  `docs/runbooks/docker-app.md`, `docs/runbooks/local-dev.md`

## ADR-048: kor-travel-geo v2 공개 API key는 VWorld key와 동일하게 사용하고 저장 책임은 kor-travel-geo에 둔다

- **상태**: superseded by ADR-075 (2026-10-14)
- **날짜**: 2026-06-24
- **결정자**: 사용자 + Codex

### 컨텍스트

`kor-travel-geo` 최신 v2 REST 표면(`/v2/geocode`, `/v2/reverse`, `/v2/search`,
`/v2/regions/within-radius`)은 공개 주소 API 보호를 위해 `key` query 파라미터를
검증한다. 해당 저장소는 `ops.public_api_keys`에 공개 API key hash/hint/status를 저장하고,
활성 DB key가 없으면 `KTG_VWORLD_API_KEY`를 기본 공개 key로 검증한다.

Pinvi는 이미 모바일 지도용 server-issued key 발급(`GET /mobile/vworld/token`,
ADR-043/045)을 위해 `PINVI_VWORLD_API_KEY`를 갖고 있다. 여기서 별도
`PINVI_KOR_TRAVEL_GEO_API_KEY`를 만들면 같은 실제 key가 두 환경변수로 갈라져 drift가
생긴다.

### 결정

- Pinvi가 `kor-travel-geo` v2 REST를 호출할 때는 모든 v2 POST 요청에
  `key=<PINVI_VWORLD_API_KEY>` query를 붙인다.
- Pinvi에는 별도 `PINVI_KOR_TRAVEL_GEO_API_KEY`를 두지 않는다. 운영자는 Pinvi의
  `PINVI_VWORLD_API_KEY`와 `kor-travel-geo`의 `KTG_VWORLD_API_KEY`를 같은 실제 값으로
  설정한다.
- 공개 API key의 추출, hash 저장, 활성/폐기 상태 관리는 `kor-travel-geo`가 소유한다.
  Pinvi는 그 저장소의 공개 REST 계약을 호출하는 소비자일 뿐, `ops.public_api_keys`를
  직접 쓰거나 관리하지 않는다.
- `PINVI_VWORLD_API_KEY`가 비어 있으면 Pinvi geocoding client는 upstream 호출 전에
  `GEOCODING_SERVICE_UNAVAILABLE` 계열로 degrade한다. 빈 key를 upstream에 보내지 않는다.
- Pinvi 로그에는 key 원본과 query가 포함된 upstream URL을 남기지 않는다. 실패 로그는 기존처럼
  path만 기록한다.

### 근거

- 사용자가 "키는 VWorld API 키와 동일"하다고 확정했다. 한 값을 두 환경변수로 따로 관리하지
  않는 편이 운영 실수를 줄인다.
- key hash 저장/폐기/감사는 `kor-travel-geo`가 이미 `ops.public_api_keys`로 소유한다.
  Pinvi가 그 테이블을 직접 다루면 저장소 경계를 침범한다.
- `PINVI_VWORLD_API_KEY`는 이미 서버 전용 secret이다. 웹 노출 키(`NEXT_PUBLIC_VWORLD_API_KEY`)
  와는 별개로 유지하고, 모바일/geo server-to-server 호출만 이 값을 쓴다.

### 결과

- `apps/api/app/clients/kor_travel_geo.py`가 v2 POST마다 `key` query를 자동 추가한다.
- `.env.example`, `apps/api/.env.example`, `infra/.env.prod.example`은 같은 VWorld key가
  `kor-travel-geo` v2 공개 API key로도 쓰임을 명시한다.
- `docs/integrations/kor-travel-geo.md`는 최신 v2 후보 좌표(`point{lon,lat}`)와 key
  흐름을 기준으로 갱신한다.

### 결과 (부정)

- `PINVI_VWORLD_API_KEY`가 없는 개발 환경에서는 geocoding 호출이 실제 upstream까지 가지 않고
  503 계열로 degrade한다. 로컬에서 `/geo/*`를 live로 검증하려면 VWorld key와
  `kor-travel-geo`의 `KTG_VWORLD_API_KEY`가 모두 필요하다.
- query parameter key는 upstream access log에 남을 수 있으므로 `kor-travel-geo`/reverse proxy
  쪽 redaction도 계속 필요하다. Pinvi는 자기 로그에서 full URL을 남기지 않는 것으로 범위를
  지킨다.

### 후속

- `kor-travel-geo`가 DB 생성 public API key만 허용하고 `KTG_VWORLD_API_KEY` fallback을 폐기하면
  Pinvi도 별도 ADR로 key 공급 방식을 재검토한다.
- 운영 배포 시 `infra/.env.prod`와 `kor-travel-geo` env에 같은 raw key가 들어갔는지 runbook
  smoke checklist에서 확인한다.

## ADR-049: 외부 계약 동기화(2026-06-25) — kor-travel-map 큐레이션 import는 admin detail-snapshot, kor-travel-geo `/v2/regions/within-radius`는 `radius_km`+`levels[]` 그룹 응답

- **상태**: accepted
- **날짜**: 2026-06-25
- **보정**: 2026-07-29 — issue #881에서 발견한 hidden alias/OpenAPI 분기를 제거하고
  canonical 경로와 AdminBFF 인증 경계를 정본화
- **결정자**: 사용자 + Claude

### 컨텍스트

`kor-travel-map`(origin/main `88316a6`)과 `kor-travel-geo`(origin/main `5e8a5d4`)의
최신 계약을 점검한 결과, Pinvi가 소비하던 두 표면에 breaking 변경이 있었다.

- **kor-travel-map PR #533("Curated API 범용 계약 정리", 2026-06-25)**: 공개
  `GET /v1/curated-features/{id}/pinvi-copy`를 폐지하고, item을 포함한 큐레이션
  snapshot을 admin 표면 `GET /v1/admin/curated-features/{id}/detail-snapshot`로 옮겼다.
  동시에 snapshot의 plan-level 객체 키를 `plan`→`content`로 개명했다(product 고유 'pinvi'
  용어 제거). Pinvi `KorTravelMapClient.get_curated_pinvi_copy()`는 이제 404가 된다.
- **kor-travel-geo `/v2/regions/within-radius`(geo ADR-056/060/062)**: 요청이
  `{radius_m, boundary_level}`에서 `{radius_km, levels[]}`로, 응답이 `{status, candidates[]}`
  에서 level별 그룹 `{center, radius_km, sido[], sigungu[], emd[]}`(각 item
  `{code, name, relation: contains|overlaps}`)로 바뀌었다. level 어휘도 `legal_dong`→`emd`다.
  Pinvi는 `payload['candidates']`를 읽어 항상 빈 목록을 반환하고 있었다.

### 결정

- **큐레이션 import**: snapshot 조회를 user client에서 admin client
  (`KorTravelMapAdminClient.get_curated_detail_snapshot`)로 옮긴다.
  `GET /v1/admin/features/curated/{id}/detail-snapshot`를 admin base
  (`PINVI_KOR_TRAVEL_MAP_ADMIN_BASE_URL`)로 호출한다. AdminBFF gate가 켜진 환경에서는
  `X-Kor-Travel-Map-Admin-Proxy-Secret`과 `X-Kor-Travel-Map-Actor`가 필수이며, local dev에서만
  gate opt-out을 허용한다. `X-Kor-Travel-Map-Service-Token`은 별도의 server-to-server
  pass-through 자격이며 AdminBFF 자격을 대신하지 않는다. import 라우터는 이미 admin RBAC
  아래에서 동작하므로 권한 경계가 일관적이다. snapshot의 plan-level 객체는 `content` 키로 읽는다.
- **geo within-radius**: Pinvi `/regions/within-radius`는 **endpoint 경로는 유지**하되 v2
  계약을 그대로 반영한다 — 요청 query를 `radius_km`(≤500) + `levels[]`(sido|sigungu|emd,
  기본 `[sigungu, emd]`)로, 응답을 level별 그룹(`RegionsWithinRadius`)으로 바꾼다.
  `BoundaryLevel` enum의 `legal_dong`을 `emd`로 개명하고 `/regions/covering-point`의 기본값도
  `emd`로 맞춘다.
- Pinvi 사용자 경로의 다른 표면(feature read/search/nearby/in-bounds, geo
  geocode/reverse/search, geo v2 공개 key=ADR-048)은 이미 최신 계약과 일치하므로 바꾸지 않는다.
  `kor-travel-concierge`는 여전히 직접 통합 없이 문서 경계 참조만 둔다(그쪽 contract도 PinVi
  직접 연결을 배제하므로 직접 연결을 신설하지 않는다 — Sprint 6 MCP 결정 사항으로 보류).

### 근거

- 두 변경 모두 upstream이 이미 origin/main에 배포한 breaking 계약이라 Pinvi가 따라가지 않으면
  큐레이션 import는 404, within-radius는 빈 응답으로 조용히 실패한다.
- within-radius는 Pinvi 자체 consumer(web/mobile)가 없어 라우터 표면을 v2 계약에 맞춰 바꾸는
  편이 변환 레이어를 두는 것보다 단순하다.
- import가 admin 토큰을 요구하는 것은 upstream이 snapshot을 admin 전용으로 옮긴 결과이며,
  import 라우터 자체가 이미 admin 전용이라 권한 경계가 어긋나지 않는다.

### 결과

- `apps/api/app/clients/kor_travel_map_admin.py`에 `get_curated_detail_snapshot` 추가,
  `apps/api/app/clients/kor_travel_map.py`에서 `get_curated_pinvi_copy` 제거,
  `apps/api/app/services/notice_plan.py`/`app/api/v1/admin/notice_plans.py`가 admin client +
  `content` 키를 쓴다.
- `apps/api/app/clients/kor_travel_geo.py`/`app/api/v1/geo.py`/`app/schemas/geo.py`가
  `radius_km`+`levels[]` 요청과 그룹 응답(`RegionsWithinRadius`)을 쓴다.
- 관련 계약 문서(`docs/integrations/kor-travel-map-rest-api.md`,
  `docs/kor-travel-map-requirements.md`, `docs/integrations/kor-travel-geo.md`,
  `docs/api/regions.md`, `docs/architecture/{notice-plans,geocoding-open-decisions}.md`)를 갱신한다.

### 후속

- upstream 큐레이션 계약이 다시 바뀌면(예: 공개 표면 재도입) import client를 재검토한다.
- within-radius의 `relation`(contains/overlaps) 의미를 UI에서 쓰게 되면 별도 표시 규칙을 정한다.

## ADR-050: Pinvi app-owned Dagster job 표준

- **상태**: accepted
- **날짜**: 2026-06-28
- **결정자**: Codex

### 컨텍스트

Sprint 5 `v0.2.0` 범위에는 KASI 외에도 email outbox, PII retention, location log
archive, Telegram system summary 같은 Pinvi `app` schema 소유 운영 job이 남아 있다.
반면 feature/provider 적재, raw provider 변환, dedup, coverage는 ADR-026/027 이후
`kor-travel-map`이 소유한다. T-238은 이후 ETL 구현이 이 책임 경계를 흔들지 않도록
Pinvi Dagster job의 공통 표준을 먼저 고정한다.

### 결정

- Pinvi `apps/etl`에는 **Pinvi `app` schema 소유 job만** 둔다. `feature` /
  `provider_sync` schema 적재, provider raw → DTO 변환, record linkage, coverage 갱신은
  `kor-travel-map` PR로 처리한다.
- Dagster module import 시점에는 DB, network, 파일 write 같은 side effect를 만들지 않는다.
  외부 client와 DB engine은 resource에서 lazy 생성한다.
- 모든 schedule은 `execution_timezone="Asia/Seoul"`을 명시한다.
- 외부 API, DB write, outbox delivery처럼 transient failure가 가능한 job은 기본
  `RetryPolicy(max_retries=3, delay=60, backoff=Backoff.EXPONENTIAL)`를 쓴다. 이미
  queue worker나 provider client가 자체 retry를 수행하는 경우에는 이중 retry를 피하려고
  Dagster retry를 낮추거나 끈다.
- 모든 mutating job은 idempotency key를 갖는다. 반복 실행 가능한 daily/month bucket,
  `(provider, business_key)`, `(category, idempotency_key)` unique key, 또는 queue row
  claim(`FOR UPDATE SKIP LOCKED`) 중 하나로 중복 실행을 막는다.
- run metadata와 log에는 bounded summary만 남긴다. PII, secret, raw token, full URL query,
  긴 raw payload는 남기지 않는다.
- retry가 모두 소진된 실패는 Dagster `run_failure_sensor`에서 Sentry와
  `app.telegram_system_notification_outbox`로 전달한다. 개별 asset/job은 Telegram을 직접
  호출하지 않는다.
- PII delete/anonymize, location archive/delete, backup/restore처럼 파괴적이거나 복구가 필요한
  작업은 Sprint 5에서 dry-run이 기본이다. 실제 실행은 별도 task에서 kill-switch,
  `access_reason`, admin audit, staging mutating e2e, rollback 절차가 모두 갖춰진 뒤 허용한다.
- Admin `/admin/etl/summary`는 Pinvi app-owned job registry와 최신 실행 metadata를 표시하고,
  `kor-travel-map` upstream 상태는 read-only degraded state로 분리한다.

### 근거

- Pinvi와 `kor-travel-map`의 책임 경계를 job 코드 수준에서 강제하지 않으면 Sprint 5 ETL 구현이
  다시 provider 적재 wrapper로 흐를 위험이 있다.
- outbox/retention/archive 계열은 재시도와 수동 재실행이 잦으므로 idempotency와 bounded log가
  선행되어야 운영 사고를 줄일 수 있다.
- 파괴적 job을 dry-run으로 먼저 닫으면 Sprint 5 범위 안에서 관측성과 UI를 검증하면서도
  Sprint 6 법무/운영 게이트 전 실제 삭제·익명화 위험을 피할 수 있다.

### 결과

- `docs/runbooks/etl.md`는 ADR-050을 새 app-owned job 체크리스트의 기준으로 삼는다.
- `docs/architecture/dagster-etl-bridge.md`와 Sprint 5 문서는 `app` schema job 표준, retry,
  idempotency, 알림, dry-run gate를 명시한다.
- T-239~T-243은 이 ADR을 기준으로 구현·검증한다.

### 후속

- T-239 `pinvi_email_outbox`, T-240 `pinvi_pii_retention`, T-241
  `pinvi_location_log_archive`, T-242 Telegram summary/outbox, T-243 Dagster live gate에서
  각 job별 idempotency key와 dry-run/실행 경계를 구체화한다.
- 실제 retention/location 삭제·익명화는 T-276에서 kill-switch와 운영 dashboard를 포함해 별도
  검증한다.

## ADR-051: 개발·git·CodeGraph는 Linux 기준, Playwright는 N150 전용 실행

- **상태**: accepted
- **날짜**: 2026-06-28
- **결정자**: 사용자 + Codex

### 컨텍스트

ADR-024는 NTFS worktree를 git source of truth로 두고 Windows `git.exe`로 branch/commit/push를
수행하도록 정했다. 그러나 실제 Codex worktree에서 `.git` 포인터가 `F:/...`로 남아 WSL/Linux
git이 `fatal: not a git repository`를 내고, `git worktree list`에서는 정상 worktree가
`prunable`처럼 보이는 문제가 재현됐다. 동시에 CodeGraph도 WSL PATH에서 `/mnt/c/...` Windows npm
shim으로 잡히면 Linux-only 실행 원칙을 깨고, 같은 포인터/경로 혼용 문제를 다시 만든다.

사용자는 2026-06-28에 “모든 개발은 WSL을 포함한 Linux 환경에서만 진행, git/CodeGraph도 Linux에서
실행, Playwright live/UI gate는 N150 환경에서만 실행”으로 운영 기준을 재지정했다.
따라서 ADR-024와 ADR-017의 Windows `git.exe` amendment를 supersede한다.

### 결정

- **모든 개발 작업은 Linux 환경에서 수행한다.** 기본 로컬 실행 위치는 WSL/Linux이며, N150은
  운영/live 검증 위치다. Playwright live/UI gate는 N150에서만 실행하고, N150에서 브라우저
  검증이 불가능하면 gate를 중단한다.
- **git / branch / commit / push / PR은 Linux git으로 수행한다.** NTFS 경로(`/mnt/f/...`)에 있는
  기존 고정 worktree도 Linux git 기준으로 `git worktree repair <path>`를 수행해 `.git`/`gitdir`
  포인터를 `/mnt/...` 경로로 맞춘다. 이후 같은 worktree를 Windows `git.exe`로 조작하지 않는다.
- **CodeGraph는 Linux native 실행만 허용한다.** `command -v codegraph`가 `/mnt/c/...`, `.exe`,
  `.cmd` 같은 Windows shim을 가리키면 중지하고 Linux Node/npm 또는 Linux standalone 설치로
  교정한 뒤 `codegraph status`/`codegraph sync`를 실행한다.
- **의존성 설치, `pytest`, Docker, dev server, lint/typecheck/build/Vitest도 Linux에서 수행한다.**
  기존 “NTFS source + ext4 테스트 미러” 모델은 폐기한다. 필요하면 `/mnt/f/...` 고정 worktree를
  Linux git으로 직접 운용하거나, Linux ext4 worktree를 새로 만들어 그곳을 source of truth로 삼는다.
- **Playwright live/UI gate는 N150 x86_64 전용이다.** N150 Docker runner와 host browser가
  준비되지 않으면 다른 호스트로 우회하지 않고 gate를 중단한다.
- **기록 문서는 실행 위치를 “Linux / N150”으로 구체적으로 적는다.** live/UI gate 중단 시에는
  N150 runner 또는 host browser의 실패 사유와 실행 명령을 남긴다.
  “WSL ext4 미러”, “NTFS git”, “Windows Playwright 기본” 같은 구 문구는 새 PR에서 발견되는 대로
  ADR-051 기준으로 정정한다.

### 근거

- 한 worktree를 Windows git과 Linux git이 번갈아 만지는 모델은 `.git` 포인터 drift를 구조적으로
  만든다. 한 환경, 즉 Linux로 통일하는 편이 장애면이 작다.
- 현재 개발·검증 명령 대부분(`pytest`, Docker, npm, dev server, CodeGraph)은 Linux에서 더 자연스럽고
  운영 N150도 Linux라 환경 차이가 줄어든다.
- Playwright는 실제 운영 브라우저 접근성·네트워크·CORS·WebSocket drift를 잡기 위해 N150 live
  검증을 수행한다. Windows runner는 live/UI gate의 실행 경로로 지원하지 않는다.

### 결과 (긍정)

- `fatal: not a git repository ... F:/...`와 `prunable` 오판을 한 환경 기준으로 정리할 수 있다.
- CodeGraph 인덱스와 git 포인터가 같은 Linux 경로 체계를 쓰므로 새 task 진입 절차가 단순해진다.
- N150 전용 Playwright로 운영 drift를 더 빨리 발견한다.

### 결과 (부정)

- 기존 Windows git 기반 worktree는 1회 `git worktree repair`가 필요하다.
- Linux native `codegraph`가 설치되지 않은 WSL은 먼저 PATH/설치를 고쳐야 한다.
- N150 Playwright runtime이 준비되지 않은 기간에는 live/UI gate를 중단하고 사유를 기록한다.

### 후속

- `AGENTS.md`, `CLAUDE.md`, `SKILL.md`의 개발 환경 요약을 ADR-051 기준으로 동기화한다.
- `docs/dev-environment.md`, `docs/agent-workflow.md`,
  `docs/runbooks/codegraph-worktrees.md`, `docs/agent-failure-patterns.md`의 NTFS/Windows git 모델을
  Linux-only 모델로 정정한다.
- `docs/tasks.md`, `docs/tasks-done.md`, `docs/resume.md`, `docs/journal.md`에 본 전환 작업과 후속
  작업 흐름을 반영한다.

## ADR-052: Pinvi category mapping은 taxonomy가 아니라 Admin presentation override만 저장

- **상태**: accepted
- **날짜**: 2026-06-29
- **결정자**: 사용자 + Codex

### 컨텍스트

`kor-travel-map`이 category taxonomy와 upstream `maki_icon` 정본을 소유한다는 결정은
ADR-026/027과 marker 팔레트 정책에 이미 박혀 있다. 다만 Pinvi Admin에서는 운영자가 특정 category
code의 표시명, 마커 색, 마커 아이콘을 Pinvi UX에 맞게 보정해야 하는 요구가 생겼다. 이 값을
`kor-travel-map` taxonomy에 다시 쓰면 책임 경계가 흐려지고, 반대로 Pinvi에 category tree를 복제하면
동기화 drift가 생긴다.

### 결정

- Pinvi는 `app.category_mappings`에 **presentation override만** 저장한다.
- `category_key`는 `kor-travel-map` `/v1/categories`의 category code이며 Pinvi FK를 두지 않는다.
  존재 확인은 Admin mutation 시 최신 upstream catalog 조회로 수행한다.
- 저장 가능한 override는 `display_name_ko`, `marker_color`(`P-01`~`P-16`), `marker_icon`(maki id)
  세 필드로 제한한다. category tree, active 여부, sort order, feature count는 계속 upstream 응답을
  따른다.
- `GET /admin/category-mappings`는 upstream item과 Pinvi override를 merge해 `upstream_*`,
  `effective_*`, `has_override`를 함께 반환한다. 응답 `mode`는 `pinvi_override`다.
- `PATCH /admin/category-mappings/{category_key}`와 `DELETE /admin/category-mappings/{category_key}`는
  `admin` 전용이며 `access_reason`과 `admin_audit_log` 기록을 필수로 한다. `operator`는 조회만
  가능하다.
- rollback은 override row 삭제다. upstream taxonomy에는 어떤 mutation도 보내지 않는다.

### 근거

- category code 정본과 Pinvi UX 표시 보정을 분리하면 `kor-travel-map` 계약을 침범하지 않으면서도
  운영자가 즉시 마커 표현을 보정할 수 있다.
- override row를 삭제하는 rollback은 감사와 복구 절차가 단순하고, upstream drift가 있을 때도
  최신 catalog를 기준으로 다시 계산할 수 있다.

### 결과

- `app.category_mappings`는 Pinvi `app` schema 소유 table이지만, category taxonomy table이 아니다.
- Admin category mapping UI는 read-only preview가 아니라 audited override editor를 포함한다.
- JSON export는 upstream/effective/override 값을 함께 내보내 운영자가 적용 상태를 검토할 수 있다.

### 후속

- bulk JSON import가 필요하면 같은 contract 위에 별도 PR로 추가한다. bulk import도 단건 mutation과
  동일하게 `access_reason`, validation, audit 기록을 요구한다.

## ADR-053: Trip day 경로 최적화는 순수 Python nearest-neighbor + 2-opt(haversine)로 한다 — OR-Tools/실도로 거리 보류

- **상태**: accepted
- **날짜**: 2026-06-29
- **결정자**: 사용자 + Claude

### 컨텍스트

Sprint 6 일정 최적화(T-261~263, SPEC H-8/I-8)는 trip day의 POI 순서를 최단 동선으로 재정렬한다.
초안(SPRINT-6 산출물)은 Google OR-Tools(TSP/VRP)를 후보로 적었으나 OR-Tools는 무거운 native
의존성이라 운영 이미지/Odroid M1S(ARM) 빌드 부담이 크다. trip day의 POI 수는 대개 적다(≈≤20).

### 결정

- 최적화 엔진은 **순수 Python**: nearest-neighbor seed → **2-opt** open-path local search
  (`services/trip.py` `_optimize_day_order`/`_two_opt_improve`). 신규 의존성을 추가하지 않는다.
- 거리 기준은 **haversine 직선거리**를 유지한다. 카카오 모빌리티 실도로 거리는 도입하지 않는다
  (쿼터/비용/캐시 인프라 부담).
- `start_poi_id` 지정 시 index 0을 고정한다. 좌표 없는 POI는 기존 순서로 뒤에 둔다.
- POI 수가 `_TWO_OPT_MAX_POIS`(기본 60)를 넘으면 2-opt를 생략하고 NN seed만 적용한다
  (full-recompute 기반 2-opt 비용 상한).
- API `strategy`는 `two_opt`(기본)·`nearest_neighbor`(seed만)를 받고, 응답은
  `previous_distance_meters`를 함께 반환해 UI가 단축률을 표시한다.

### 근거

- trip day 규모에서 NN + 2-opt는 사실상 최적에 근접하며 native 의존성 0으로 N150에서
  동일 동작한다. haversine는 도보/관광 동선 재정렬에 충분하고 외부 호출이 없어 비용/장애 표면이 없다.

### 결과

- `optimize_trip_day(strategy=)`는 `(ordered, moves, total_distance, previous_distance, warnings)`를
  반환한다. 계약 변경은 pydantic/zod/api-client에 반영됐다(PR #315, T-261~263).

### 후속

- 대규모(>60 POI)·실도로 거리·OR-Tools가 실제로 필요해지면 본 ADR을 supersede하는 별도 ADR로
  엔진을 교체한다(`strategy` 확장 또는 distance provider 추가).

## ADR-054: 외부 장소 provider(Kakao Local + Naver Local)는 서버측 display-only 검색·place-link으로 도입한다 — ADR-015의 "Local 검색 kor-travel-map 경유" 부분을 supersede

- **상태**: accepted
- **날짜**: 2026-07-15
- **결정자**: 사용자 + Claude

### 컨텍스트

ADR-015는 지도 클라이언트를 Kakao Maps SDK → VWorld/MapLibre로 바꾸면서 부수적으로 **Local(장소)
검색도 kor-travel-map 라이브러리 경유로 라우팅**한다고 박았다(`docs/integrations/kakao-map.md` 표
"Local 검색"). 지도 엔진·좌표 순서 결정 자체는 유효하다(ADR-046). 문제는 검색 경로다.

Trip detail 재작성(TDR)의 F3/F4 요구는 두 가지 구체적 gap을 만든다.

- **주소 자동완성 gap**: 현재 `MapSearchBox`는 `GET /features/search`(FeatureSummary: name+category,
  **주소 없음**)만 소비한다. 사용자가 "장소명이 아니라 주소로" 찾을 때, feature 카탈로그에는 없지만
  실제로 존재하는 장소를 찾을 때 결과가 비어 버린다.
- **place-link gap**: kor-travel-geo(주소→좌표)와 kor-travel-map(등록된 feature)만으로는 "지금 카카오/네이버
  지도에 있는 임의의 장소"를 검색·선택·딥링크할 수 없다. kor-travel-map은 **큐레이션된 feature 카탈로그**이지
  전국 POI 검색 인덱스가 아니다(ADR-026/027). 이 gap을 kor-travel-map에 신규 계약으로 요구하는 것은
  그쪽 범위 밖이고, kor-travel-map이 Kakao/Naver를 대신 프록시하게 만드는 책임 전가다.

즉 ADR-015 시점의 "라이브러리 경유" 가정은 **feature 카탈로그 read**에는 맞지만
**주소 자동완성 + 임의 장소 검색/딥링크**에는 애초에 채울 수 없는 계약이었다. 그래서 Kakao Local /
Naver Local(검색)을 Pinvi 서버에서 **직접, 단 display-only로** 호출하는 경로를 다시 연다. ADR-015의
지도 엔진·좌표 순서 결정은 그대로 두고, "Local 검색은 kor-travel-map 경유" 항목만 supersede한다.

### 결정

#### 1. 서버측 provider client 2개 (`clients/kor_travel_geo.py` 패턴)

- `clients/kakao_local.py`, `clients/naver_local.py`를 `KorTravelGeoClient`와 동일 골격으로 만든다:
  단일 `httpx.AsyncClient` 팩토리 + `api_call_event_hooks(async_session_factory, provider=…)` +
  수동 지수 백오프 재시도 + `*_client_lifespan`(app.state 등록) + `Depends` 게이트(503 fallback).
  provider tag는 각각 `"kakao_local"`, `"naver_search"`로 두어 `app.api_call_log`에 집계된다.
- **모든 provider 호출은 서버측 httpx**다. 브라우저는 provider API를 직접 치지 않는다.

#### 2. 시크릿 / 헤더 인증 (M18)

- **Kakao Local: 신규 키를 발급하지 않는다.** 기존 OAuth 앱 키 `pinvi_kakao_oauth_rest_api_key`에
  **로컬(Local) product를 활성화**해 그대로 재사용하고, `Authorization: KakaoAK {REST_API_KEY}`
  헤더로 인증한다. 중복 Kakao 키 발급 금지.
- **Naver는 별도 검색(Search) API 앱 credential이 필요**하다(OAuth 앱과 다른 앱). 신규 설정
  `pinvi_naver_search_client_id` / `pinvi_naver_search_client_secret`를 추가하고
  `X-Naver-Client-Id` / `X-Naver-Client-Secret` 헤더로 인증한다. 기존 `pinvi_naver_oauth_*`(로그인
  전용)와 혼용 금지.
- 신규 시크릿은 `core/config.py`에서 `SecretStr`로 타입한다. Kakao는 **query가 아니라 헤더** 인증이라
  `api_call_logging.sanitize_api_call_endpoint`의 query 마스킹 대상이 아니며, `Authorization`/
  `X-Naver-Client-Secret` 헤더가 로그로 새지 않도록 endpoint 로깅은 URL만 남긴다(헤더 미기록).

#### 3. CSP 정정 (M18) — 서버측 호출이므로 provider host는 connect-src에서 뺀다

- provider API host(`dapi.kakao.com`, `openapi.naver.com`)는 브라우저가 호출하지 않으므로 web
  `connect-src`에 **넣지 않는다**. (ADR-015 이전 문서의 `dapi.kakao.com` CSP 항목은 폐기 상태 유지.)
- 브라우저가 직접 여는 것은 **딥링크 내비게이션 host**뿐이다: `map.kakao.com`, `map.naver.com`.
  이는 새 탭 이동(anchor navigation)이라 `connect-src`가 아니라 필요 시 navigation 허용이면 충분하다.
- **어트리뷰션 로고는 원격 img-src가 아니라 로컬 asset으로 번들**한다(카카오/네이버 CI). 원격
  이미지 host를 CSP에 추가하지 않는다.
- **maki glyph unpkg 문제는 modal PR 전에 self-host로 확정**한다. detail modal이 maki 아이콘을
  unpkg 등 원격에서 끌지 않도록, glyph/sprite를 Pinvi asset으로 self-host해 CSP 원격 host 0을 유지한다.

#### 4. ToS = display-only / 비영속 / 비전달 (M1/D4)

- Kakao/Naver 결과는 **표시 전용**이다. provider 파생 콘텐츠(phone/address/road_address/category/
  rating 등)를 **절대 영속하거나 하류로 전달하지 않는다**.
- 영속 대상은 **사용자 작성 필드**뿐: 사용자가 입력/유지한 name, 사용자가 놓은 좌표, 사용자 note +
  불투명 참조 `{provider, external_id, deep_link_url}`. 상세는 **조회 시 provider를 live 재호출**한다.
- 기본 자동완성 소스는 kor-travel-geo(주소) + kor-travel-map(feature)이며, Kakao/Naver는 display-only
  보강이다(내부 우선, §7).

#### 5. 어트리뷰션 UI (M19) — 하드 요구

- Kakao/Naver 소스가 붙은 **모든 검색 행과 상세 뷰**에 가시적 "카카오" / "네이버 검색" 어트리뷰션 +
  provider 백링크(딥링크)를 표시한다. 어트리뷰션 없는 provider 결과 렌더링 금지.

#### 6. location_audit — 제3자 제공 커버 (M12)

- `/search`의 near-coordinate를 Kakao/Naver로 보내는 것은 **위치정보 제3자 제공**이다(LBS법).
- `/search`(또는 `/v1/search`)를 `middleware/location_audit.py`의 `PURPOSE_BY_PATH`에 purpose
  `"third_party_place_search"`로 등록한다. 핸들러에서 좌표를 `request.state.location_audit_coord`에
  세팅해 `_extract_coord`가 집는다.
- 좌표는 별도 `lat`/`lon` query 파라미터로 받고(문자열/자유형 아님), **위치 동의 플로우** 뒤에
  게이트한다. 사용자가 "내 주변 검색"을 고른 경우에만 provider로 좌표를 전송한다. 동의 없으면
  키워드-only 검색(좌표 미전송, 감사 미기록).

#### 7. 쿼터 / 캐시 / 내부 우선 short-circuit (M20)

- Kakao/Naver는 **내부 결과(feature + my_poi + address)가 K개 미만일 때만** 호출한다(internal-first
  short-circuit). 내부로 충분하면 외부 provider 미호출.
- 서버 short-TTL 캐시를 `(q, 반올림된 coord-cell)` 키로 둔다. 클라이언트 debounce / min query length /
  cancel-in-flight를 유지한다. Naver 오픈 쿼터 ≈25k/day 기준으로 예산을 잡는다.
- **degraded-source 동작**: provider 호출 실패는 검색 전체를 실패시키지 않는다. 내부 결과는 그대로
  반환하고 실패한 소스를 `degraded_sources`에 담아 UI가 "일부 소스 일시 불가"를 표시한다.

#### 8. 통합 검색 계약 — `GET /search` 단일화 (M14/D1, 계약 정본은 검색 doc)

- 경로는 `GET /search` 하나만 유지한다. 응답은 타입드 `{results: PlaceSearchResult[],
degraded_sources: string[]}`. `PlaceSearchResult`는 **source-tagged union**:
  `source ∈ {feature, my_poi, kakao, naver, address}`.
  필드 = `{source, feature_id?, external_id?, name, address, road_address?, coord{lon,lat},
category?, marker_color?, marker_icon?, provider_url?, phone?}` — 단 `phone`은 display-only이며
  절대 영속하지 않는다.
- **ordering**: 내부(feature + my_poi + address) 먼저, 그다음 kakao, 그다음 naver. 부분 degradation
  에서도 순서 안정.
- `address` source는 kor-travel-geo geocode 결과다(주소 자동완성 gap 해결).
- 기존 `unified_search`/`UnifiedSearchResult`가 흘리던 untyped `list[dict]`를 이 타입드 계약으로
  대체한다. **`GET /features/search`는 삭제**한다(그것은 `source=feature` 한 갈래일 뿐).
  **`/search/places`는 만들지 않는다**(경로 분열 방지).

#### 9. feature-request 파이프라인 확장 (M2/M3)

- `source`(`feature|kakao|naver|manual`) + 불투명 `external_ref({provider, external_id,
deep_link_url})`를 **`FeatureSuggestion`과 `trip_day_pois` 둘 다**에 둔다. POI 쪽은 snapshot에
  묻지 않고 **1급 컬럼**으로 둔다(reconciliation·조회 성능).
- **자동 발화(auto-fire)는 best-effort이며 POI 생성과 디커플**한다: 비-feature Kakao/Naver pick으로
  POI를 만들면 POI 생성은 **항상 성공**하고, feature-request enqueue는 rate-limit/중복 시 조용히
  skip한다(사용자 흐름 비차단).
- 자동 발화는 **수동 20/day 한도(`FEATURE_SUGGESTION_DAILY_LIMIT`)와 분리된 비차단 예산**을 쓰고,
  자체 idempotency 키 `(user, provider, external_id)`를 24h 유지해 재클릭/재추가 중복 발화를 막는다.
  (기존 per-user `_find_duplicate_feature_suggestion`과 별개 레이어.)
- **GLOBAL dedup**: 서로 다른 요청자라도 `(provider, external_id)`가 같으면 suggestion 하나로 병합하고
  interested-user count만 증가시킨다.
- **승인 후 reconciliation**: admin 승인 → `KorTravelMapAdminClient.create_feature`가 opaque
  `feature_id`를 mint하면, 그 `(provider, external_id)`와 일치하는 **모든 `trip_day_pois`에
  feature_id를 부착**하고 snapshot-only 상태를 해제한다.
- **create_feature로 전달하는 것은 사용자 작성 name + 좌표 + note + external_ref뿐**이다. provider
  파생 콘텐츠(phone/address/category 등)는 절대 전달하지 않는다(§4 ToS와 정합).

### 근거

- kor-travel-geo/kor-travel-map만으로는 **주소 자동완성 + 임의 장소 place-link**를 채울 수 없다는 것이
  ADR-015 이후 실제 확인된 gap이다. 그 gap을 kor-travel-map 계약으로 밀면 책임 경계(ADR-026/027)를
  침범한다 → Pinvi 서버에서 provider를 직접, 단 display-only로 호출하는 것이 최소 침습 경로다.
- display-only + 사용자 작성 필드만 영속하는 규칙은 Kakao/Naver Local ToS(콘텐츠 재배포/영속 금지)를
  위반하지 않으면서도 사용자 흐름(검색→선택→딥링크→feature-request)을 완결한다.
- 서버측 호출이므로 provider host를 `connect-src`에 넣을 이유가 없다. CSP 표면을 딥링크 navigation
  host + 로컬 asset으로 국한하면 원격 스크립트/이미지/연결 host 0을 유지한다.
- 좌표를 별도 파라미터 + 동의 게이트 + `PURPOSE_BY_PATH` 감사로 다루면 제3자 위치 제공(LBS법)이
  기존 감사 체인에 그대로 편입되고, 동의 없는 사용자는 키워드 검색으로 저하 없이 동작한다.
- 자동 발화를 POI 생성과 20/day 한도에서 디커플하면 "임의 장소를 담았는데 POI가 실패"하는 UX 사고를
  구조적으로 제거하고, GLOBAL dedup + reconciliation이 중복 요청 폭주와 승인 후 수기 재연결을 없앤다.

### 결과

- 신규 client 2개, 신규 `SecretStr` 설정 2개(Naver Search), Kakao 키 재사용(로컬 product 활성화),
  provider 태그 2개가 `api_call_log`에 추가된다. `docs/integrations/kakao-map.md`의 "Local 검색은
  kor-travel-map 경유" 항목은 본 ADR로 superseded(문서에 supersede 주석 추가).
- `GET /search`가 타입드 source-tagged 계약으로 재작성되고 `GET /features/search`는 삭제된다.
  api-client / zod schema / OpenAPI 슬라이스가 T-302 PR과 함께 갱신된다.
- `FeatureSuggestion`·`trip_day_pois`에 `source` + `external_ref` 컬럼이 생긴다(마이그레이션은 T-303).
  자동 발화·GLOBAL dedup·reconciliation은 T-303 범위.
- web은 provider 콘텐츠를 캐시/영속하지 않고 상세를 열 때마다 서버가 live 재호출한다. 어트리뷰션은
  모든 Kakao/Naver 행·상세의 하드 요구.

### 후속

- T-302: client + config + `GET /search` 재작성 + location_audit + quota/cache + api-client (본 ADR 라이딩).
- T-303: feature-request 파이프라인 확장(컬럼/자동 발화/dedup/reconciliation).
- detail-card의 opt-in 외부 enrichment(`?providers=kakao,naver`, display-only, match-confidence
  guard)는 ADR-056(T-304)에서 같은 display-only·어트리뷰션 규칙을 재사용한다.
- 공개 배포 전, VWorld/Kakao 키 런타임 정책(ADR-045)과 정합하게 provider 응답의 opaque token/tile
  proxy 필요성을 재검토한다(현재는 서버측 호출 + 감사 로깅으로 게이트).

## ADR-055: Trip-day 표시 모델 — 파생 effective_date + 일자 팔레트 색 + 서버 계산 display_marker_color + 일자 rise/set

- **상태**: accepted
- **날짜**: 2026-07-15
- **결정자**: 사용자 + Claude

### 컨텍스트

Trip detail 재작성(TDR)의 6·8번 feature는 (a) trip 지도가 POI를 **일자별 16색 마커**로 칠하고
(b) 일자 행이 공휴일 + 일출/일몰을 보이게 한다. 동시에 여행 기간이 줄면 범위를 벗어난 일자를
경고하고(F1), POI가 있는 일자 삭제를 확인해야 한다(F2). 이 화면들의 근본 데이터는 **일자
표시 모델**이다. 현재 구현에는 이 모델을 깨뜨리는 결함이 있다.

- `services/poi.py#ensure_trip_day`(≈58–60행)는 auto-생성 일자에 대해 `trip_days.date =
trip.start_date + (day_index-1)`을 **materialize**한다. 반면 `services/trip.py#update_trip`은
  start_date 편집 시 기존 일자의 `date`를 건드리지 않는다. 결과적으로 `trip_days.date`는
  **frozen 값 + NULL이 섞인 상태**가 되어, `date ?? derived` 류의 어떤 로직도 틀린다(start_date를
  바꿔도 예전에 만들어진 일자는 옛 날짜를 그대로 보인다).
- 마커 색은 지금 feature/snapshot에서 온 값만 있고 **일자 축(day_index)** 개념이 없다. per-POI
  custom override(F7, `trip_day_pois.custom_marker_color/custom_marker_icon` + `resolveMarkerStyle`
  custom tier)는 이미 있으나 "이 일자 전체를 한 색으로"가 없다.
- 일출/일몰은 `app.trip_poi_rise_sets`(PER-POI, ETL-fill, snapshot-only)만 있다. **일자 단위**
  값이 없고, per-POI 최초값을 그냥 골라 쓰면 sort_order(LexoRank)가 사용자 드래그로 바뀔 때
  기준점이 흔들린다.
- 공휴일은 unmerged branch `agent/codex-admin-holiday-ui`에서 `TripViewDay.holidays[]`(KASI
  `app.kasi_special_days` join, `services/trip_view_builder.py`)로 이미 계산된다.

`day_index`는 (trip_id, day_index) composite PK이며 reorder 연산이 없어 **영구적으로
sparse/gappy**하다. 모든 civil date는 Asia/Seoul plain DATE이고 `now()` 파생을 쓰지 않는다.

### 결정

#### 1. effective_date는 항상 파생한다 (materialize 폐지)

- `ensure_trip_day`는 더 이상 `date`를 채우지 않는다 — 신규 일자는 `date=None`으로 생성한다.
- `trip_days.date`는 **명시적 per-day override 전용** 컬럼으로 의미를 바꾼다.
- 서버가 언제나 `effective_date = date ?? (start_date + (day_index - 1))`를 계산한다. start_date가
  NULL이면 effective_date도 NULL이다.
- start_date 편집은 override가 없는 모든 일자를 자동 reflow한다(별도 UPDATE 불필요 — 파생이므로).
- `trip_days`에 `CHECK (day_index >= 1)`를 추가한다. day_index는 sparse/gappy를 유지한다.
- **backfill 없음**: 기존 frozen `date` 값은 그대로 두면 override로 해석되어 동작이 바뀐다.
  마이그레이션은 `start_date + (day_index-1)`과 동일한 frozen `date`를 NULL로 정규화한다(사용자가
  실제로 조정한 값만 override로 남긴다).

#### 2. out_of_range는 서버 필드다 (클라 재계산 금지)

- `TripViewDay`에 `out_of_range: bool` — start_date가 있고 `effective_date > end_date`일 때 true.
- `apps/web/lib/tripDateLabels.ts`는 effective_date/out_of_range를 **더 이상 파생하지 않고** 서버
  값을 consume만 한다. 공유 뷰·shared endpoint view-builder도 같은 필드를 emit한다.

#### 3. marker_color: nullable + 일자 팔레트 기본값 (공용 resolver에서 계산)

- `trip_days.marker_color` = **NULLABLE `String(16)`**. NULL은 팔레트 기본값
  `P-{((day_index-1) % 16) + 1:02d}`을 뜻한다(P-01~P-16 순환).
- 이 팔레트 파생은 **공용 `@pinvi/domain` resolver**(`packages/domain/src/marker.ts`)에서 계산하고,
  `services/trip_view_builder.py`가 이를 **mirror**한다(서버·웹·모바일 단일 정의).
- backfill·3-insert-site materialize 없음. `PATCH /days/{i}`는 **`exclude_unset`**로 처리해
  요청에서 생략된 `marker_color`가 저장된 override를 clobber하지 못하게 한다(명시적 `null`만
  "기본값으로 되돌리기").

#### 4. 우선순위 체인 (PIN)

일자 색을 도입하며 마커 색 우선순위를 다음으로 **고정**한다:

```
custom(POI) > dayColor > resolved > upstream > snapshot > category > kind > fallback
```

- `dayColor`는 **항상 존재하는 server-resolved tier보다 위**에 놓는다. 그렇지 않으면 resolved가
  늘 채워져 있으므로 trip 지도에서 per-day 색이 절대 이기지 못한다.
- 이는 trip 지도에서 per-feature 색을 **의도적으로 일자 색으로 덮는다**. 단, per-POI custom(F7)은
  여전히 최상위로 이긴다.
- resolver 순수성 유지: `dayColor`는 `MarkerStyleInput`에 **선택적으로 주입되는 입력**으로 추가하고
  (custom과 resolved 사이 tier), 기존 `resolveMarkerStyle`의 나머지 순서·순수성은 그대로 둔다.

#### 5. display_marker_color: 서버가 POI마다 1개 계산 (지도 = 리스트 badge)

- `TripView`의 각 POI에 서버가 `display_marker_color`를 계산한다(`custom > dayColor > resolved >
upstream` 축약 — §4 체인의 색 부분).
- 웹은 이 값을 **지도 핀과 `TripPoiList` 번호 badge 양쪽에 동일하게** 렌더한다. 클라이언트 측
  우선순위 계산 없음 → 지도/리스트 색 parity 보장, mobile-safe.

#### 6. 일자 일출/일몰: 전용 `app.trip_day_rise_sets`

- 신규 table `app.trip_day_rise_sets`, key `(trip_id, day_index)`, 자체 ETL asset,
  status `pending|success|error`.
- **결정적 기준 좌표**: (1) 그 일자 POI centroid → (2) 없으면 `created_at` 최선(first-ADDED) POI →
  (3) 그래도 없으면 `primary_region_code` centroid fallback. **"earliest-by-sort_order"는 거부**한다
  (LexoRank는 사용자 드래그로 바뀌어 기준점이 불안정).
- `TripViewDay`에 `rise_set` + `rise_set_reference`("XX 장소 기준")를 노출한다.

#### 7. 비동기 pending/stale

- effective_date가 바뀌면 rise/set을 **파생-date 일자에만 scope된 단일 batched UPDATE**로 re-seed한다.
- 마지막 성공값은 **null로 지우지 않고** `stale`/`needs_refetch` 플래그를 세워 유지한다(UI는
  "계산 중" 표시).
- ETL 완료 신호(WS 이벤트 또는 bounded client poll)를 emit해 값이 도착하면 헤더가 갱신된다.

#### 8. DELETE-day 관용구

- **1차**: 클라이언트가 이미 로드된 `poi_count`로 confirm(round-trip 0). POI가 있으면 확인 다이얼로그.
- **서버 self-defense**: `?cascade=true` 없이 DELETE하면 POI가 있을 때만 `409 DAY_HAS_POIS`(body에
  **고유 `code`** + `poi_count`)를 반환한다. version-conflict 409는 자기 code를 유지한다. 항상-204가
  아니다.

#### 9. 공유 뷰 per-feature 가시성 매트릭스 (PIN)

`SharedTripView.tsx`(공개 read-only)와 shared endpoint view-builder는 아래를 따른다:

| feature                            | trip detail(소유자) | SharedTripView(공개) |
| ---------------------------------- | ------------------- | -------------------- |
| 일자 색 마커(display_marker_color) | O                   | O                    |
| 공휴일 badge(holidays[])           | O                   | O                    |
| 일출/일몰(rise_set)                | O                   | O                    |
| out_of_range 경고/연장 배너        | O                   | **X**                |
| F4 자동 feature-request            | O                   | **X**                |
| F3 검색/autocomplete               | O                   | **X**                |

shared endpoint view-builder는 소유자 뷰와 **동일한 일자 필드**(effective_date, display_marker_color,
holidays, rise_set/reference)를 emit한다.

### 근거

- **파생 > materialize**: day_index가 sparse/reorder-free이므로 effective_date는 순수 함수다.
  materialize는 start_date 편집과 영원히 어긋나므로(현 결함) 저장할 이유가 없다. override 컬럼만
  남기면 "사용자가 특정 일자만 다른 날짜로"라는 실제 요구도 그대로 표현된다.
- **dayColor를 resolved 위에**: server-resolved는 늘 채워져 있으므로 그 아래에 두면 per-day 색이
  구조적으로 死문(dead)이 된다. 반대로 per-POI custom은 사용자가 개별 지정한 최상위 의도라 dayColor
  위에 둔다.
- **서버 단일 display_marker_color**: 지도와 리스트가 각자 우선순위를 계산하면 drift가 난다. 서버가
  1개로 확정해 내려주면 parity가 자명하고 모바일도 `paletteHex(display_marker_color)` 직접 소비로
  안전하다.
- **결정적 기준 좌표**: 일출/일몰은 좌표 1개에 대한 계산이므로 기준점이 안정해야 캐시·재계산이
  결정적이다. LexoRank sort_order 기반은 드래그마다 기준이 바뀌어 부적합하다.
- **stale-keep**: 값을 null로 지우면 헤더가 깜빡이며 비어 UX가 나쁘다. 마지막 성공값 + "계산 중"이
  더 낫다.
- **exclude_unset**: PATCH가 부분 갱신인데 생략 필드를 기본값으로 덮으면 저장된 override를 조용히
  잃는다. `null`(초기화)과 생략(무변경)을 구분해야 한다.

### 결과

- `trip_days`: `date` 의미 변경(override-only) + `CHECK (day_index >= 1)` + nullable `marker_color
String(16)`. `ensure_trip_day`는 `date=None`으로 생성.
- 신규 table `app.trip_day_rise_sets(trip_id, day_index, status, stale, rise_set 값, reference…)`
  - 전용 ETL asset + batched re-seed + 완료 signal(T-305).
- `resolveMarkerStyle`에 `dayColor` optional tier 추가(순수 유지). `trip_view_builder.py`가 팔레트
  파생·display_marker_color·effective_date·out_of_range를 mirror/계산.
- `TripViewDay` 확장: `effective_date`, `out_of_range`, `marker_color`(effective), `holidays[]`,
  `rise_set`, `rise_set_reference`. per-POI `display_marker_color`.
- `tripDateLabels.ts`는 파생 로직 제거 → 서버 필드 consume. DELETE `/days/{i}`에 409 `DAY_HAS_POIS`
  가드 추가.
- pydantic/zod(`packages/schemas`)/api-client 계약 동기 갱신(T-301과 함께). 공유 endpoint
  view-builder도 동일 필드 emit.
- **copy_trip 주의(범위 외, 문서화)**: 기존 target 일자로 merge-into할 때는 **target 일자 색을
  유지**하고 source 색은 버린다. 버그가 아니라 정의된 동작이다.

### 후속

- **모바일 범위 외**(T-284 scope gate): resolver는 순수 유지하되 모바일 지도는 이번 스프린트에
  `dayColor`를 threading하지 않는다(모바일이 조용히 recolor되지 않게). 이후 별도 task로 모바일 지도에
  dayColor 주입 + 공유 화면 enrichment를 mirror한다.
- 다중-일자 cluster 색 규칙(neutral/mixed)은 별도로 정하거나 명시적으로 defer한다.
- `prefers-reduced-motion`(flyTo/fitBounds/day-color churn)은 알려진 gap으로 남긴다.

## ADR-056: Feature 상세는 kind별 투영 `detail-card` + 옵트인 외부 enrichment로 읽고, 풀스크린 모달을 공용 `useModalDialog`로 연다

- **상태**: accepted
- **날짜**: 2026-07-15
- **결정자**: 사용자 + Claude

### 컨텍스트

현재 사용자 상세 읽기는 `GET /features/{id}`(`FeatureDetail`) 하나뿐인데, 이 응답은
kor_travel_map 원본을 그대로 투영한 **불투명 dict**다: `address: dict[str, Any]`,
`urls: dict[str, Any]`, `detail: dict[str, Any]`. `FeatureMapView`는 이걸
`featureApi.get` + `weather`로 읽어 260px `Popup`에 `addressLine()`/`currentTempC()`
같은 **클라이언트 방어 파서**로 겨우 한 줄씩 뽑아 쓰고 있다(키 미확정 → `pick('road') ??
pick('full') ??…`). 이 구조로는 place/event/notice/price 각각의 사용자 표시 필드를
타입 안전하게 노출할 수 없고, F5(뷰포트 feature 풀스크린 상세 모달) 요구를 지탱하지 못한다.

추가로 세 가지 갭이 있다: (1) `_DEFAULT_INBOUNDS_KINDS`가 `[place, event, notice]`라
price 마커가 기본 뷰포트에서 빠진다. (2) trip POI 중 `feature_id=null`인 항목(ADR-031
soft-delete / ADR-054 외부 소스 스냅샷 POI)은 참조할 feature가 없어 상세 모달을 열 근거가
없다. (3) Kakao/Naver 실시간 상세(전화/링크)를 붙이고 싶지만 ADR-054가 이를 **display-only,
비영속**으로 못박았으므로 상세 읽기 계약도 그 규칙을 지켜야 한다. UI 쪽은 기존
`ConflictDialog`가 focus trap/restoration 없이 `document` keydown만 걸어 WCAG 2.4.3/2.1.2를
위반하고, 새 상세 모달·확인 모달이 같은 결함을 복제할 위험이 있다.

### 결정

- **`GET /features/{id}/detail-card`를 THE 사용자 상세 읽기로 신설한다.** 응답 스키마
  `FeatureDetailCard`는 **kind로 판별하는 discriminated union**(Pydantic `Field(discriminator=
"kind")`, `packages/schemas` Zod 미러)이며, kind별 arm은 **일반 사용자 노출 필드만** 담는다:
  - `place` — name/category/address(한 줄 표시용 정규화)/marker/좌표/영업정보 등 일반 필드
  - `event` — name/기간/장소/카테고리
  - `notice` — name/공지 본문·기간
  - `price` — name/품목·가격 표시 필드
  - **GENERIC FALLBACK arm** — `name`/`category`/`address`/`kind`만. `weather`/`route`/`area`는
    이 fallback으로 처리하고 kind별 리치 arm을 만들지 않는다(현 스프린트 스코프 밖).
    원본 `detail`/`urls` 불투명 dict는 이 응답에 그대로 노출하지 않는다(서버가 투영·정제).
- **`GET /features/{id}`(`FeatureDetail`)는 raw/debug passthrough로 강등한다.** 불투명 dict를
  그대로 반환하는 이 엔드포인트는 디버그/관리 용도로만 유지하고, 사용자 경로(모달·팝업)는
  `detail-card`로 전환한다. `FeatureMapView`의 클라이언트 파서(`addressLine`/`currentTempC`
  중 상세용)는 제거하고 서버 투영 값을 소비한다.
- **외부 enrichment는 옵트인 `?providers=kakao,naver`**다. 미지정이 기본(내부만). enrichment는
  ADR-054대로 **display-only·라이브 재조회·비영속**이며, provider당 실패는 응답의 `degraded`
  마커(`/search`의 `degraded_sources`와 동일 패턴)로 표시하고 카드 본문은 내부 값으로 degrade한다.
  가시적 "카카오"/"네이버 검색" attribution + back-link는 enrichment 행마다 필수(ADR-054 M19).
- **match-confidence 가드**: 외부 매칭은 name + 좌표 fuzzy match다. 신뢰도가 임계 미만이면
  틀린 전화/URL을 붙이는 대신 **"일치하는 외부 정보 없음"**을 표시한다(오귀속 방지).
- **feature-less trip POI(`feature_id=null`)는 저장된 POI 스냅샷으로 모달을 렌더한다.**
  `feature_id` 없이도 `trip_day_pois`의 user-authored name/좌표/note + 불투명 `external_ref`
  (ADR-054)만으로 모달을 구성한다. 옵트인 enrichment는 `external_ref`의 `(provider, external_id)`
  로 라이브 재조회한다.
- **`price`를 `_DEFAULT_INBOUNDS_KINDS`에 추가**한다(`[place, event, notice, price]`).
- **공용 `useModalDialog` 훅**을 신설한다: focus trap + focus restoration + Escape + backdrop
  클릭 닫기 + `aria-modal` + `history`/`popstate` 뒤로가기 닫기. `ConfirmDialog`,
  `FeatureDetailModal`, **리팩터된 `ConflictDialog`**가 모두 이 훅을 경유한다(현
  `ConflictDialog`의 trap/restoration 결여를 해소).
- **`FeatureDetailModal`은 모바일에서 bottom sheet**다: drag-handle + X를 thumb zone에 두고
  `overflow-y-auto overscroll-contain`, `padding: max(1rem, env(safe-area-inset-*))`. ~~모바일에서
  마커 탭은 중간 아이콘 없이 **시트를 바로 연다**.~~ → **2026-11-30 개정(아래 "개정")**: 모바일도 작은
  미리보기 팝업이 먼저 뜨고, "상세보기"를 눌러야 시트가 열린다.
- **weather는 인라인 기온 팝업을 유지**하고 "상세보기"(풀스크린 모달) 대상에서 제외한다.
  `WeatherMarker` + `currentTempC` 인라인 표시는 그대로 둔다.

### 근거

- kor_travel_map 원본을 불투명하게 흘리던 계약을 kind별 투영으로 바꾸면, 클라이언트가 응답 키를
  추측(`pick(...)`)하지 않고 타입 안전하게 표시할 수 있고 kind마다 다른 사용자 필드를 정확히
  노출한다. weather/route/area까지 리치 arm을 만드는 대신 GENERIC FALLBACK으로 덮어 스코프를
  좁게 유지한다.
- enrichment를 옵트인·display-only로 두면 ADR-054의 ToS(비영속) 경계를 상세 읽기에서도 그대로
  지키면서, 기본 경로는 외부 호출 0으로 비용/장애 표면이 없다. match-confidence 가드는 오귀속
  (엉뚱한 장소의 전화/URL)이라는 신뢰 리스크를 UX 레벨에서 차단한다.
- 스냅샷 기반 모달은 `feature_id=null` POI(soft-delete·외부 소스)도 동일 UI로 열게 해
  "상세를 못 여는 POI"라는 빈틈을 없앤다 — Pinvi 소유 스냅샷만 읽으므로 kor_travel_map 소유
  경계를 침범하지 않는다.
- 모달 3종(`ConfirmDialog`/`FeatureDetailModal`/`ConflictDialog`)이 접근성 로직을 각자 복제하면
  drift와 WCAG 회귀가 반복된다. 단일 `useModalDialog`로 focus trap/restoration/Escape/popstate를
  한 곳에서 보장한다.

### 결과

- `apps/api/app/schemas/feature.py`에 `FeatureDetailCard`(discriminated union) + kind별 arm +
  generic fallback arm이 추가되고, `apps/api/app/api/v1/features.py`에
  `GET /features/{id}/detail-card`(옵트인 `providers`, `degraded` 필드)가 신설된다.
  `GET /features/{id}`는 raw/debug로 문서에 명시된다. `_DEFAULT_INBOUNDS_KINDS`에 `price` 추가.
  Zod 미러는 `packages/schemas/src/feature.ts`, 클라이언트 메서드는 `api-client`에 반영한다.
- `apps/web/components/map/FeatureMapView.tsx`는 상세 소비를 `detail-card`로 전환하고 상세용
  클라이언트 파서를 제거한다. 마커 팝업 → "상세보기" → `FeatureDetailModal`(양 지도: 뷰포트
  지도·trip 지도)로 흐름이 이어진다. weather 마커는 인라인 기온 팝업으로 유지(모달 제외).
- `apps/web`에 `useModalDialog` 훅 + `FeatureDetailModal`(모바일 bottom sheet) 신규,
  `ConfirmDialog`·`ConflictDialog`는 이 훅으로 리팩터된다.
- ToS 준수: enrichment로 받은 provider 콘텐츠(전화/주소/카테고리/평점)는 어떤 경로로도 영속하지
  않는다(ADR-054). 저장은 user-authored 필드 + 불투명 `external_ref`만.

### 후속

- weather/route/area 리치 상세 arm은 필요 시 본 ADR을 확장하는 후속 PR로 추가한다(현재는 generic
  fallback). weather는 기존 `GET /features/{id}/weather` 카드가 별도로 존재한다.
- enrichment provider 확대(예: 추가 로컬 검색 소스)는 `providers` 파라미터·`degraded` 계약을 그대로
  두고 소스만 추가한다.
- match-confidence 임계값은 운영 데이터로 튜닝하고, 임계 근처 로그를 남겨 오귀속/누락 비율을 관측한다.
- `prefers-reduced-motion`(시트 슬라이드/flyTo)은 알려진 갭으로 남기고 후속에서 다룬다(ADR-055 후속과 동일).

### 개정 — 2026-11-30: 모바일 마커 탭도 미리보기 팝업 먼저(소유자 결정)

- **결정**: 탐색 지도(`FeatureMapView`)·여행 지도(`TripMapView`) 모두, 모바일에서도 feature 마커를 누르면 데스크톱과
  같은 작은 미리보기 팝업(`FeaturePopupCard` — 사진·분류·날씨·주소·오늘 영업시간·출처/공공누리·소개 한 줄)이 먼저
  뜬다. 전체 상세 시트는 팝업의 "상세보기"로만 연다. 시트가 열리면 팝업을 내리고, 시트를 닫으면 선택을 끝낸다(팝업을
  다시 띄우거나 다시 읽지 않는다). 모바일 팝업은 다른 곳 탭(`closeOnClick`)과 지도 드래그(`dragstart`)로 닫힌다.
- **근거**: 2026-11-29 팝업이 상세의 핵심(분류·주소·영업·날씨·사진·소개)을 작은 면적에 담게 되면서, 바로 시트로 가면
  지도 맥락을 잃는 비용이 이득보다 커졌다(소유자 2026-11-30). 팝업 버튼은 coarse pointer에서 44px(DESIGN.md).
- **영향**: 팝업 비키기(`usePopupClearOfOverlays`)는 두 지도 모두 적용한다 — 그 자동 `panBy`는 drag가 아니라 팝업을
  닫지 않고 내 위치 따라가기(#816)도 끄지 않는다. 좌표 없는 검색 결과 feature는 계속 시트로 바로 간다. live 카탈로그의
  "모바일 직행" 단계(CORE-013·CORE-019·SRCH-045)는 "팝업 → 상세보기 → 시트"로 바꿨다.

## ADR-057: 여행 POI의 원천 feature 상태는 5상태 batch로 읽고 revision-aware stale cache로 재검증한다

- **상태**: accepted
- **날짜**: 2026-07-30
- **결정자**: 사용자 + Codex

### 컨텍스트

기존 PinVi batch 소비자는 kor-travel-map 응답을 `found|missing` 두 상태로만 해석했다.
이 구조에서는 삭제된 feature, 존재하지만 공개가 억제된 feature, 저장소에 없는 ID를
구분할 수 없고, 전송·인증·계약 실패까지 `missing`으로 오인할 위험이 있었다. process-local
TTL cache도 projection revision을 저장하지 않아 만료 때 전체 표시 payload를 다시 전송받았다.

### 결정

- kor-travel-map `POST /v1/features/batch`의 고정 `trip_card` projection과
  `found|retired|suppressed|missing|unchanged` discriminated union을 typed consumer
  계약으로 사용한다. 요청·응답 ID와 순서는 정확히 일치해야 한다.
- PinVi `feature_resolution_state`는
  `not_linked|found|retired|suppressed|missing|unverified`로 고정한다.
  `unchanged`는 유효한 stale card가 있을 때만 `found`로 투영한다.
- `retired|missing` POI만 `broken_feature_count`에 포함한다. `suppressed`는 현재 공개
  불가 상태이지 참조 무결성 파손이 아니며, `unverified`는 장애 때문에 판정하지 못한
  상태이므로 둘 다 broken으로 세지 않는다.
- cache는 `trip_card + row_revision`을 저장한다. fresh hit는 batch를 생략하고 만료
  entry는 삭제하지 않은 채 `known_row_revision` validator로 보낸다. `unchanged`이면
  payload를 재사용하고 TTL을 갱신한다.
- `retired|suppressed|missing`은 cache를 폐기한다. transport·인증·계약 실패 시 만료
  card가 있으면 표시만 유지하되 상태는 반드시 `unverified`로 노출한다.
- Web·Mobile 안내 문구는 `@pinvi/domain`의 exhaustiveness-checked resolver 하나를
  공유한다.

### 근거

존재, lifecycle, 공개 가시성, 전송 신뢰도를 서로 다른 축으로 보존해야 사용자에게
"종료", "비공개", "없음", "확인 실패"를 정확히 설명할 수 있다. revision validator는
변경되지 않은 카드 payload와 parsing을 생략하면서도 cache freshness를 갱신한다.
process-local cache는 read path에 영속 부작용을 만들지 않고 기존 bounded LRU 운용 경계를
유지한다.

### 결과

- Python client는 다섯 원천 arm을 dataclass union으로 decode하고 알 수 없는 미래 상태를
  fail-closed 처리한다.
- Trip builder는 원천 상태를 exhaustive하게 투영하며 transport 실패를 원천 상태로
  축약하지 않는다.
- Pydantic/Zod/Web/Mobile 계약이 여섯 소비자 상태를 공유한다.
- 상세 실행·검증은
  [`docs/execplan/t-vn-11-service-batch-consumer.md`](execplan/t-vn-11-service-batch-consumer.md)를
  따른다.

## ADR-058: POI cache target은 DB source generation과 ServiceToken pull outbox로 동기화한다

- **상태**: accepted
- **날짜**: 2026-07-31
- **결정자**: 사용자 + Codex
- **참조**: kor-travel-map ADR-081, `T-VN-41A/B/C`

### 컨텍스트

PinVi POI는 여러 user/admin/copy 경로에서 생성·변경·soft delete되지만 현재 Map cache target에
transactional하게 투영되지 않는다. Map 결과도 process-local cache revision만으로는 누락·중복·restore
전환을 재구성할 수 없다. 사용자 write가 원격 Map 응답을 기다리게 하면 서비스 장애가 PinVi transaction에
전파되고, callback push는 별도 inbound 인증·네트워크 경계를 만든다.

### 결정

- `TripDayPoi.attachment_id`의 lowercase UUID를 `target_key`, `pinvi`를 `external_system`으로 쓴다.
- canonical POI state의 semantic change는 PinVi DB trigger가 source head의 양의
  `source_generation`을 증가시키고 command outbox를 같은 transaction에 기록한다. 모든 원격 target/refresh
  호출은 worker가 ServiceToken service API로 수행한다.
- Map result는 callback이 아니라 external system별 단일 전역 pull stream으로 소비한다. delivery ACK는
  `relay_order` contiguous prefix이고 target 상태 비교는
  `(restore_epoch, source_generation, target_sequence)`다.
- `cache_target.reconciled`는 target tuple을 갖지 않는 stream-scoped receipt다. source fingerprint와
  payload의 request ID/fixed snapshot ID/expected·actual Merkle root를 앞서 고정한 durable reconciliation
  expectation에 대조한다. 최신 일반 snapshot은 별도 관측값이므로 expectation을 덮어쓰지 않는다.
  count/high-watermark는 expectation의 request-bound snapshot 값을 유지하고 가짜 target key나 POI
  mutation을 만들지 않는다.
- inbox insert, target tuple CAS, durable cache generation, local applied checkpoint를 한 transaction에 commit한
  뒤 ACK한다. ACK 전 crash의 재전달은 같은 event ID로 side effect 없이 처리한다.
- batch 중간 semantic poison은 전체 local transaction을 rollback하고 성공한 contiguous prefix만 다시
  commit·ACK한 뒤 첫 미ACK event를 permanent NACK한다. Map의
  `409 dead_letter_requires_prefix_ack`는 local consumer도 blocked로 fail-close한다.
- Map-owned positive `restore_epoch`의 CAS/idempotent restore fence 뒤에만 restored writer를 열고, epoch가
  바뀌면 old inbox/checkpoint/cache observation을 active state에서 격리한 뒤 fixed snapshot을 채택한다.
- stream control의 `active_reconciliation` descriptor가 있으면 request-bound paged snapshot만 채택한다.
  descriptor 일치와 local atomic commit 뒤 completion을 보내고, Map이 `ready`이며 descriptor를 제거한 것을
  다시 확인하기 전에는 PinVi consumer를 ready로 열지 않는다.
- command producer, consumer, restore fence, recovery replay principal을 서로 다른 credential/scope로 분리한다.
  PinVi는 admin route나 AdminBFF credential을 사용하지 않는다.
- relay는 기본 off다. compatible manifest, pinned OpenAPI/source revision, epoch handshake, backlog/DLQ,
  active+tombstone Merkle count/root가 모두 맞을 때만 fail-closed로 켠다.
- 최초 Map 0건·PinVi N건 backfill은 ordinary ready gate를 완화하지 않는다. 전용 runner가 DB source-writer
  advisory fence를 잡고 recovery begin(preparing) → PUT drain → reconciliation ETag seal(running) → bound
  snapshot/completion을 수행한다. cutover UUID와 source identity/precondition ETag를 durable하게 기록해
  idempotent resume하며 ordinary API에는 recovery credential을 주입하지 않는다.
- source serializer와 Merkle v1 정본은 Map ADR-081이고 PinVi는 byte fixture를 vendor한 독립 구현을 CI에서
  계산한다.

exact path, event type, DB 상태 전이와 live gate는
[`docs/execplan/t-vn-41-cache-target-consumer.md`](execplan/t-vn-41-cache-target-consumer.md)가 정본이다.

### 근거

DB-owned generation과 transaction-coupled command outbox는 78-symbol POI write graph의 누락을 application
hook보다 강하게 막는다. pull/ack는 사용자 write critical path에서 원격 장애를 제거하고 at-least-once
복구를 가능하게 한다. epoch barrier와 active+tombstone Merkle는 두 DB를 직접 연결하지 않고 restore 뒤
stale resurrection과 event omission을 검증한다.

### 결과

- **긍정**: POI write와 target command가 같이 commit/rollback하고 Map 장애가 사용자 write를 rollback하지
  않는다.
- **긍정**: 중복, ACK crash window, poison event, restore epoch와 checksum 불일치를 재생·감사할 수 있다.
- **부정**: source head, command outbox, event inbox/checkpoint, 역할별 credential과 reconciliation 운영이
  추가된다.
- **부정**: 전역 prefix의 poison event가 해결될 때까지 같은 stream의 뒤 event 전파도 의도적으로 멈춘다.

### 후속

- paired Map OpenAPI와 Merkle golden fixture를 pin하고 DB/client/worker/cache gate를 구현한다.
- n150 isolated restore clone과 synthetic private POI로 duplicate/omission/epoch/checksum을 증명한다.

## ADR-059: cache target command와 consumer 권한을 generation 7에서 clean-cut 분리한다

- **상태**: accepted
- **날짜**: 2026-08-02
- **결정자**: 사용자 + Codex
- **참조**: ADR-058, `T-VN-41-P`

### 컨텍스트

generation 6까지 Map의 `cache-target:consumer` scope는 event 소비뿐 아니라 target mutation과 refresh
command까지 허용하는 umbrella 권한이었다. PinVi는 command/consumer token과 transport를 이미 나눴지만,
서버 scope가 이를 강제하지 않으면 credential 오배치가 정상 동작하고 침해 반경도 역할 경계를 넘는다.
아직 서비스 전 단계이므로 기존 umbrella 계약을 호환 유지할 이유가 없다.

### 결정

- generation 7은 target PUT/DELETE와 refresh create를 exact `cache-target:command` scope에만 허용하고,
  target GET과 refresh status GET은 consumer의 `cache-target:read`로 분리한다.
- legacy `cache-target:consumer` scope 자체를 enum/auth에서 clean-cut 삭제한다. consumer는 PinVi 역할
  이름일 뿐 scope 문자열이 아니다.
- consumer 역할에는 `cache-target:read`, `cache-target:claim`, `cache-target:ack`,
  `cache-target:nack`, `cache-target:snapshot` exact 5개 scope 배열만 부여한다.
- PinVi ordinary runtime은 서로 다른 command/consumer token과 role-bound client를 유지한다. 두 token의
  상호 교환 성공을 negative live/config gate 실패로 취급한다.
- generation 6 manifest/source 조합은 호환 fallback 없이 fail-close한다. paired Map final release가
  확정될 때 Map exact release, OpenAPI SHA-256, generation 7을 하나의 pinset으로 exact 재핀한다.
  artifact owner/functional owner 이중 provenance는 control-plane 정본으로 두지 않는다.
- Map final provenance가 확정되기 전에는 placeholder나 임시 SHA를 runtime 상수에 넣지 않는다.

### 근거

클라이언트 구조뿐 아니라 서버 authorization까지 역할 경계를 강제해야 token 오배치와 탈취의 침해 반경을
실제로 줄일 수 있다. 호환 shim 없이 세대를 올리면 잘못된 manifest가 조용히 권한을 넓히는 상태를
방지하고 배포 pair를 단일한 검증 가능한 계약으로 유지한다.

### 결과

- **긍정**: command와 consumer 역할 credential의 최소 권한이 HTTP authorization에서 강제된다.
- **긍정**: generation/source/OpenAPI 불일치가 startup 전에 명확히 실패한다.
- **부정**: Map과 PinVi와 docker-manager manifest를 같은 cutover 단위로 갱신해야 한다.
- **부정**: generation 6 배포와 혼합 운영할 수 없다.

### 후속

- paired Map exact scope/OpenAPI 변경을 확정하고 PinVi provenance 상수와 vendored artifact를 재핀했다.
- config/contract/transport negative test와 n150 token swap live gate를 통과한다.

## ADR-060: production causal receipt는 frozen local evidence와 bracketing remote attestation을 결합한다

- **상태**: accepted
- **날짜**: 2026-08-02
- **결정자**: 사용자 + Codex
- **참조**: ADR-058, ADR-059, `T-VN-41-P`

### 컨텍스트

성공 직전의 local count/Merkle가 remote snapshot과 같아도 remote stream에 미소비 event가 더 있으면 causal
수렴을 증명하지 못한다. 특히 추가 event의 net target identity가 원래 상태로 돌아오면 count/Merkle만으로
진행도 차이를 발견할 수 없다. observation 뒤 command/event/claim material이 바뀌는 경합도 resume 때만
재검증하면 최초 성공 receipt가 생성된 순간의 provenance를 보장하지 못한다.

### 결정

- canary 성공과 성공 run replay는 consumer/command/head/event/claim/claim-item writer를 bounded PostgreSQL
  `SHARE` table lock으로 고정한 하나의 transaction에서 local evidence를 fresh 재검증한다.
- command fingerprint, event의 source command/generation/source·payload fingerprint, claim item의
  cursor/fingerprint/ACK 시각과 claim의 consumer/status/ACK cursor/완료 시각을 typed run column과 composite
  FK로 결박한다. phase/final nullable material은 `num_nonnulls`와 explicit `IS NOT NULL` 조건으로
  all-or-none을 강제한다.
- local evidence가 고정된 동안 consumer-role HTTP transport로 `get_stream → get_snapshot → get_stream`을
  읽는다. 두 stream control tuple은 exact하게 같고 ready이며 blocked/active reconciliation이 없어야 한다.
  remote epoch/control version/ETag와 snapshot high-watermark를 local mirror와 분리해 저장한다.
- generic snapshot high-watermark의 일반 계약은 commit-safe replay lower-bound로 유지한다. 고립된 canary
  성공 순간에는 미소비 event가 없어야 하므로 local applied, local remote-ACK mirror, 실제 remote snapshot
  high-watermark 세 cursor의 exact equality를 더 강하게 요구한다.
- 이미 성공한 run도 fresh remote live call과 전체 local provenance 재검증 없이는 receipt를 반환하지 않는다.
- forward commit의 final boundary는 canary live call과 분리한다. Manager가 `csv5 → Map H35 gc → final
all-writer fence → stopped-Map DB typed evidence → Pin finalize` 순서를 소유하며, Pin finalize는 HTTP를
  호출하지 않는다. Map evidence object/SHA-256과 fresh Pin provenance를 한 transaction에서 대조한다.
- final audit는 outer transaction PK, cutover unique, canonical 13-field request SHA-256, initial/final writer
  fence, Map evidence, prior receipt와 전체 evidence SHA-256을 typed column에 저장하고 UPDATE/DELETE/TRUNCATE를
  거부한다. Manager는 receipt의 `audit_id`를 fresh 조회해 정확히 한 행임을 다시 증명한다.
- config·CLI·service timeout/poll은 finite 양수만 허용하고, 잘못된 CLI argv는 supplied value나 usage 없이
  typed JSON 한 줄로 종료한다.

### 근거

DB identity와 원격 stream 진행도는 서로 다른 trust source다. 각각 독립 관측한 뒤 동일 성공 transaction에
결박해야 net-zero 상태 변화, restore/control race, observation 이후 변조를 모두 fail-close할 수 있다.

### 결과

- **긍정**: receipt가 성공한 순간의 command→event→ACK와 remote stream 수렴을 재현 가능한 typed 증거로
  남긴다.
- **긍정**: 동일 성공 run의 재호출도 stale receipt cache로 동작하지 않는다.
- **긍정**: writer stop 뒤 final proof에는 네트워크 재진입이 없고, 응답 유실 replay도 동일 request/audit
  한 행으로만 수렴한다.
- **부정**: canary finalization의 세 remote read 동안 관련 local writer가 잠시 대기한다.
- **부정**: 일반 consumer보다 강한 cursor exact equality 때문에 실제 미소비 event가 있으면 canary가
  수렴할 때까지 성공하지 않는다.

### 후속

- migration `0048`, canary service/CLI, schema·race·remote drift 테스트와 운영 runbook을 같은 계약으로
  갱신한다.
- n150 paired live proof에서 remote control/cursor 독립 receipt를 확인한다.

## ADR-061: Map service provenance는 capability별 metadata가 아닌 단일 vendor artifact로 고정한다

- **상태**: accepted
- **날짜**: 2026-08-06
- **결정자**: 사용자 + Codex
- **참조**: `T-VN-41-F1J`, kor-travel-map ADR-079

### 컨텍스트

기존 PinVi의 `cache-target-upstream-map-v1.json`은 cache-target generation만 Map service
artifact와 결박했다. C6c cancel-probe fixture는 같은 Map service release에 속하지만, 이를
cache-target compatible-pair manifest에 덧붙이면 두 기능의 독립적인 rollback·preflight 경계를
혼합하게 된다. 반대로 각 consumer가 release SHA를 따로 복사하면 source-of-truth drift를
감지하기 어렵고, 서비스 전 단계에서는 그런 호환 shim을 유지할 이유가 없다.

### 결정

- PinVi는 `contracts/kor-travel-map-service-provenance-v1.json` 하나에 Map release revision,
  exact service OpenAPI SHA-256, named capability generation을 기록한다.
- cache-target runtime pin은 그 파일의 `cache_target` capability에서만 파생한다. 기존
  cache-target 전용 upstream metadata는 clean-cut 삭제한다.
- `c6c_cancel_probe` capability는 같은 artifact에 기록하지만, 기존 compatible-pair manifest의
  schema/version을 바꾸지 않는다. Manager preflight는 trusted PinVi checkout의 일반 provenance와
  vendored bytes를 읽어 별도 fixture 권한 경계를 검증한다.
- PinVi ordinary runtime은 C6c fixture scope/token/route를 받지 않는다. canonical unsafe cancellation
  `409`을 typed conflict로 보존하는 client 계약만 유지한다.
- 현재는 production이 아니므로 data preservation·backup·restore는 이 결정의 범위가 아니다. 모든
  live proof는 새로 만든 격리 stack에서 실행하고 데이터와 credential을 폐기한다.

### 근거

서비스 artifact의 release와 bytes는 capability마다 분리되지 않는다. 일반 provenance가 한 release를
한 번만 선언하면 cache-target과 C6c 모두 Map exact head를 강제하면서도 권한·운영 manifest·rollback
판단을 섞지 않는다. capability generation을 명시하면 old image의 404나 새 image의 의미 변경도
fixture mutation 전에 fail-close할 수 있다.

### 결과

- **긍정**: Map release/SHA/capability drift가 vendor byte, runtime config, Manager preflight에서
  같은 방식으로 실패한다.
- **긍정**: PinVi에는 fixture 권한이나 endpoint가 추가되지 않아 ordinary runtime의 권한면이 늘지 않는다.
- **부정**: Map service artifact가 바뀔 때 cache-target pin도 같은 artifact revision으로 함께 재vendor해야 한다.
- **부정**: Manager는 trusted PinVi checkout을 preflight 입력으로 가져야 하며 임의 수기 SHA를 허용하지 않는다.

### 후속

- F1J-C에서 general provenance migration, snapshot/runtime/CI regression과 Manager input preflight를 구현한다.
- F1J-D에서 n150 isolated dynamic fixture와 Admin UI E2E로 정확한 provenance를 검증한다.

## 다음 ADR 번호

다음 후보는 **ADR-076**이다(마지막은 ADR-075). 새 ADR은 이 절이 아니라 파일 끝에 추가한다.

## ADR-062: 동의 이력은 현재 상태 테이블이 아니라 append 전용 이벤트 테이블이 갖는다

- **상태**: 채택 (2026-08-24, T-326)
- **맥락**: `app.user_consents`는 `(user_id, consent_type, version)`이 PK인 현재 상태 테이블이다.
  재동의가 같은 row를 in-place로 되살리고(`withdrawn_at → None`, `agreed_at` 덮어쓰기) 모든 화면이
  같은 버전 상수를 쓰므로, 철회했다는 사실이 남지 않는다. `docs/legal/terms-of-service.md` 제4조가
  이용자에게 "동의 이력은 시점·버전과 함께 기록된다"고 고지하므로 그 진술이 거짓인 상태였다.
- **결정**: 현재 상태 테이블은 **그대로 두고** `app.user_consent_events`(append 전용)를 신설한다.
  동의/철회가 일어날 때마다 같은 트랜잭션에서 이벤트를 남긴다.
- **대안과 기각 사유**:
  - `user_consents`를 다행(多行) append로 전환 — 소비자 계약이 깨진다. 웹·모바일 설정 화면이
    type당 **첫 행**을 고르고, 마케팅 발송 게이트는 `withdrawn_at IS NULL` 행의 **존재**만 본다.
    다행이 되면 유효한 동의가 "철회됨"으로 표시되거나 철회자에게 메일이 나간다.
  - version에 suffix를 붙여 새 row 생성 — 같은 문제에 더해 버전 표기가 오염된다.
- **범위 밖**: hash chain·append-only 트리거. 이 테이블의 목적은 법정 무결성 증명이 아니라 이벤트
  유실 방지이며, 애플리케이션에는 UPDATE/DELETE 경로가 없다. 실제 긴장은 `CASCADE` FK이므로
  사용자 하드 삭제 경로가 생기면 보존 정책을 먼저 정한다.
- **결과**: 백필(`0064`)은 현재 상태에서 복원 가능한 것만 넣는다 — 이미 덮어써진 과거 사이클은
  만들어내지 않는다(없는 이력을 추정해 넣는 것이 더 나쁜 증빙이다). 서버측 동의 게이트(T-327)는
  이 테이블이 아니라 `has_valid_consents`라는 단일 읽기 지점을 통해 현재 상태를 본다.

## ADR-063: 위치 확인자료는 좌표와 함께 **출처**(`device`/`map_pick`)를 기록하고, 동의 게이트는 `device`에만 건다

- **Status**: Accepted (2026-08-24, T-329)
- **Context**: `location_access_log`가 좌표를 적으면서 그것이 사용자 자신의 위치인지 사용자가
  지도에서 고른 지점인지 구분하지 않았다. 구분이 없으면 두 가지가 동시에 불가능해진다.
  (a) 사용자에게 보여줄 "위치 사용 내역"이 지도 클릭까지 "당신의 위치를 썼다"고 말한다.
  (b) 좌표 endpoint에 동의 게이트를 걸 수 없다 — 걸면 지도에서 POI를 고르는 기능이 깨지고,
  안 걸면 철회한 사용자의 실제 위치도 통과한다. T-327이 `/regions/*`와 `POST /features/requests`,
  `/geo/reverse`를 미게이트로 남긴 이유가 정확히 이것이었다.
- **Decision**:
  - `location_access_log`/`location_audit_outbox`에 nullable `coord_source`를 두고 값은
    `device`(사용자 자신의 위치, 개인위치정보) 또는 `map_pick`(사용자가 지도에서 고른 지점)이다.
    NULL은 "기록 시점에 이 개념이 없었다"는 뜻이며 과거 행을 소급 판정하지 않는다.
  - 동의 게이트(T-327)는 `device`에만 건다. `map_pick`은 개인위치정보가 아니므로 게이트하지 않는다.
  - 출처를 파라미터로 받는 경로: `/regions/covering-point`, `/regions/within-radius`,
    `/geo/reverse`(query), `POST /features/requests`(body). 기본값은 모두 `map_pick`이다 —
    현재 실사용 호출자가 전부 지도 클릭이고, 기본값이 `device`면 기존 흐름이 403으로 깨진다.
  - 출처가 endpoint의 의미로 정해지는 경로는 선언을 받지 않고 서버가 `device`로 고정한다
    (`/features/nearby`, `/search` near-me 분기). 클라이언트가 `map_pick`이라 우겨도 무시된다.
  - `/geo/reverse`를 `PURPOSE_BY_PATH`에 `reverse_geocode`로 등록해 실제로 감사한다. 문서 3곳이
    오래 그렇게 규정했지만 구현된 적이 없었고(T-330에서 문서 정정), 출처를 적을 수 있게 된
    지금은 지도 클릭을 `map_pick`으로 정직하게 남길 수 있다.
  - 해시 체인 payload는 출처가 없을 때 **키 자체를 넣지 않는다**. payload가 `sort_keys=True`
    canonical JSON이라 `"coord_source": null`을 넣으면 이 컬럼이 없던 시절 행 전체의
    content_hash가 어긋나 체인 검증이 무너진다.
- **한계 (명시)**: `coord_source`는 **클라이언트의 선언**이다. 서버는 좌표만 보고 그것이 단말
  측위 결과인지 지도 탭 결과인지 알 수 없으므로, `map_pick`이라 거짓 선언하면 게이트를 지난다.
  그럼에도 이 설계를 택한 근거: (1) 게이트가 막으려는 것은 자사 클라이언트가 철회를 존중하지 않는
  것이지 적대적 클라이언트가 아니다 — 후자는 자기 자격증명으로 자기 좌표를 보내는 것이라 위협
  모델이 다르다. (2) 거짓 선언도 확인자료에 그대로 남아 사후에 드러난다. (3) 좌표만으로 출처를
  판정할 방법이 없으므로 대안은 "전부 막기"(기능 파손)나 "전부 열기"(현재 상태)뿐이다.
- **Consequences**: 확인자료가 "누구의 위치였는가"를 답할 수 있게 된다. 동의 철회가 지도 기능을
  깨뜨리지 않으면서 실제 위치 수집만 차단한다. 새 좌표 endpoint를 추가하는 사람은 출처를 선언해야
  하며(`declare_location_audit`이 좌표와 출처를 한 호출로 묶는다), 경로별 감사 여부는
  `tests/integration/test_location_audit_middleware.py`와 `test_location_coord_source.py`가 고정한다.
- **Alternatives**: (a) 모든 좌표 경로 게이트 — 지도 클릭 기반 POI 생성·역지오코딩이 깨진다.
  (b) 게이트 없음(현재) — 철회가 서버에서 무의미해진다. (c) 서버가 출처를 추론 — 좌표만으로는
  불가능하고, 정확도/이동성 같은 힌트를 받아도 결국 클라이언트 선언이라 (현재 안)과 같은 한계다.

## ADR-064: 좌표 범위는 사각형 둘(입력 유효 / 서비스 범위)로 두고 행정구역 폴리곤은 도입하지 않는다

- **Status**: Accepted (2026-08-24, T-331)
- **Context**: 저장소에는 오래전부터 lat 범위가 **두 개** 있었고 어느 쪽도 무엇인지 적혀 있지
  않았다 — `33~43`(`/features/nearby`, `/regions/*`, `CoordSchema`)과 `33~39.5`(`new_place` 제안
  검증, `ktm_cache_target_heads`/`poi` CheckConstraint). 이름이 없으니 서비스 지역을 물어야 할
  자리에서 입력 범위를 쓰는 일이 실제로 생겼다: T-325의 지도 자동 센터링이 `CoordSchema`로
  "국내인가"를 판정해 한반도 북단(온성 42.95)까지 통과시켰다. T-331은 "대마도가 포함되니
  폴리곤이 필요하다"로 기표됐다.
- **핵심 사실**: **어떤 위도선도 남북한을 가르지 못한다.** 개성(37.97°N)이 강원 고성(38.38°N)보다
  남쪽이기 때문이다. 즉 사각형을 어떻게 조여도 "국내인가"라는 질문에는 답할 수 없다 — 대마도는
  이 성질의 한 사례일 뿐이고, 상한 조정으로 고쳐지는 문제가 아니다.
- **Decision**:
  - 두 사각형에 이름을 붙여 정본으로 삼는다: `COORD_*`(입력 유효, 한반도 전체)와
    `SERVICE_AREA_*`(서비스 범위, lat ≤ 39.5). Python은 `app/core/coord_range.py`, TS는
    `@pinvi/schemas`의 `COORD_INPUT_BOUNDS`/`SERVICE_AREA_BOUNDS`/`isInServiceArea`.
  - 지도 센터링 판정(`isCoordInServiceArea`)은 서비스 범위를 쓴다. 이 함수는 "국내인가"를
    답한다고 주장하지 않는다 — 답하는 것은 "지도를 여기로 옮길 만한가"이고, 틀렸을 때의 결과는
    사용자가 빈 지도를 보는 것뿐이다.
  - **행정구역 폴리곤을 도입하지 않는다.** 저장소·DB에 폴리곤 데이터가 없고, 좌표 기반 차단
    기능도 없다(ADR-018의 한국 전용 차단은 IP 기반이며 좌표를 보지 않는다). 정확한 판정의
    유일한 소비자가 없는 상태에서 데이터·동기화 비용을 지불할 근거가 없다.
  - 정확한 판정이 필요해지면(좌표 기반 차단 등) 경로는 폴리곤 파일이 아니라 **kor-travel-geo
    행정구역 조회**다 — 이미 계약이 있고(`/regions/covering-point`는 미매치 404), 경계 데이터의
    정본을 그쪽이 소유한다(ADR-025/049).
  - 한계는 문서가 아니라 **테스트로 고정한다**. `mapCenter.test.ts`가 대마도·평양·개성이 통과함을
    단언하고, 개성 < 고성을 단언한다. 폴리곤이 도입되면 그 테스트가 red가 되어 이 결정을 다시
    보게 만든다.
- **Consequences**: "국내 판정"이라는 이름의 부정확한 함수가 사라진다. 두 범위의 용도가 코드에
  드러나 잘못된 쪽을 쓰는 실수가 줄어든다. 대마도·평양 오탐은 **남는다** — 그것이 이 판정의
  성질이며, 지도 배치 용도에서는 수용 가능한 오차다.
- **Alternatives**: (a) 폴리곤 도입 — 소비자가 없고 비용만 발생. (b) 상한 조정 — 개성/고성 관계
  때문에 원리적으로 불가능. (c) kor-travel-geo 위임 — 지도 진입마다 왕복이 추가되고 실패 모드가
  생기는데, 얻는 것은 안내 문구의 정확도뿐이라 지금은 비용이 이익을 넘는다.

## ADR-065: Pinvi Alembic 이력은 0100 기준선과 0101 현재 main·M05 통합 revision으로 재기준화한다

- **상태**: accepted
- **날짜**: 2026-08-24
- **결정자**: 사용자 + Codex

### 컨텍스트

Pinvi의 active Alembic graph는 `20260601_0001`부터 `20260821_0061`까지 긴
forward-only 이력을 갖고 있다. 현재 N150 운영 DB는 PostgreSQL 16에서 정확히
`20260821_0061`을 가리키며, `app` schema에 실제 데이터가 있다. 최신 `main`은 그 뒤
location-audit purpose·동의 이벤트/backfill·좌표 출처를 `0062`~`0065`에 추가했다. M05 branch도
`0062`·`0063`·`0064` revision 번호를 독립적으로 사용했으므로, 두 계보를 그대로 합치면 Alembic
revision ID 충돌과 `0061` parent가 없는 분기 그래프가 된다.

사용자는 과거 revision별 in-place upgrade 호환을 더 이상 유지하지 않기로 했다. 다만
이 결정은 운영 데이터 삭제 권한을 주지 않는다. 따라서 새 설치는 간결한 기준선으로
시작하되, 현재 N150의 `0061` 데이터는 한 번의 검증된 전환으로 보존해야 한다.

### 결정

- active Alembic graph는 다음 두 revision만 유지한다.
  - `20260824_0100`: `down_revision = None`인 Pinvi `app` schema의 새 설치 기준선.
    기존 `0001`부터 `0061`까지의 최종 catalog를 재현한다.
  - `20260824_0101`: `down_revision = 20260824_0100`이며 current main의
    location-audit purpose·좌표 출처, 동의 이벤트 table/backfill과 M05의 anchor·audit guard·receipt
    DDL/권한 계약을 하나로 통합한다.
- 과거 revision 파일은 active graph에서 제거한다. 과거 DB의 일반
  `alembic upgrade head`는 지원하지 않는다.
- 새 DB는 빈 catalog에서 `alembic upgrade head`로 `0100 → 0101`을 적용한다.
- 현재 N150 운영 DB만 별도 root-only rebaseline 도구로 지원한다. 이 도구는 다음을
  모두 확인한 뒤 하나의 transaction에서 legacy provenance comment와
  `app.alembic_version`을 함께 `0100` handoff로 기록한다. 이 단계는 사용자 데이터나
  `app` 객체 DDL을 변경하지 않는다.
  - version row가 정확히 하나이고 `20260821_0061`이다.
  - M05 `ops` anchor/receipt 객체가 아직 없다.
  - shared structural catalog fingerprint와 final-boundary/M05 security·trigger sentinel이
    모두 일치한다. fingerprint line의 정렬은 PostgreSQL locale 차이를 없애기 위해
    `COLLATE "C"`로 고정한다.
  - root-only producer가 만든 새 backup의 checksum 검증 결과가 명시적으로 주어진다.
- rebaseline 뒤에만 표준 `alembic upgrade 20260824_0101`을 실행한다. 이 단계가 N150의
  `0061` data에 동의 이벤트 backfill·location-audit 좌표 출처 계약을 적용한 뒤 M05 object를 만든다.
  실패 시 version을 임의로 stamp하거나 이전 migration을 되살리지 않고, 검증한 backup으로 복구한
  뒤 원인을 수정한다.
- `0061`이 아닌 기존 DB, fingerprint가 다른 DB, backup이 확인되지 않은 DB는
  rebaseline을 거부한다. 해당 DB는 검증된 backup을 새 `0101` DB로 복구하는 별도
  절차만 허용한다.
- `0101`의 `ops` receipt object owner는 app runtime·schema-swap executor·fence database
  owner와 분리된 migration owner다. fresh topology의 app schema owner·migration owner는 모두
  non-login이며, one-shot migrator login은 두 역할에 `INHERIT FALSE, SET TRUE`로만 membership을
  받고 database 기본 role은 app schema owner로 고정한다. `0101`은 기존 app DDL을 owner로 끝낸
  뒤 M05 object만 `SET LOCAL ROLE migration_owner`로 만들고 Alembic version row 전에는 app owner로
  복귀한다. migration owner는 database `CREATE`를 받지 않고, `x_extension` `USAGE`와 필요한
  function `EXECUTE`만 받으며 runtime/fence/hotswap의 membership·CONNECT surface를 갖지 않는다. 일반
  Compose 재기동은 migrator를 처음부터 `NOLOGIN`·database `CONNECT` 없음으로 둔다. wrapper는
  migration 직전에만 이를 열고 dependency 재실행 없이 one-shot을 수행하며, 성공·실패 뒤 모두
  `CONNECT` revoke·기존 migrator backend 종료·`NOLOGIN` 검증으로 다시 봉인한다.
- 현재 N150 `0061` DB는 **rebaseline helper (`0100`) 자체에서는** 기존 app object owner를 바꾸지
  않는다. fresh backup·read-only preflight·별도 운영 승인이 모두 끝난 한 번의 root-only legacy
  profile에서만 기존 app owner가 app portion을 수행하고 같은 transaction에서 M05 부분만 migration
  owner로 전환한다. 이어지는 legacy 전용 `0101` tail은 receipt의 DB identity·`0100` handoff row뿐
  아니라 post-stamp app data/catalog fingerprint를 다시 검증하고 regular/partitioned app table의
  writer lock을 잡는다. 검증 뒤에만 `app` schema와 그 안의 `pg_class`·`pg_proc`·`pg_type` owner를
  `PINVI_APP_SCHEMA_OWNER` 하나로 수렴한다. `REASSIGN OWNED`나 `app` 밖 catalog 변경은 허용하지
  않는다. 이 profile은 일반 deploy에 사용하지 않는다. legacy는 일반 migrator URL을 재사용하지 않고
  별도 Compose profile의 root-only URL로만 실행한다. `0101` 시작 전에는 rebaseline helper가 만든
  root-owned `0600` applied receipt를 read-only로 전달한다.
- M05 activation은 이 revision 전환만으로 켜지지 않으며 계속 `false`다.

### 근거

옛 M05와 최신 main이 같은 `0062`·`0063`·`0064` 식별자를 사용하고, 최신 main의 `0065`도
최종 head 계약에 포함해야 하므로 두 계보를 유지한 채 병합하는 것은 불가능하다. history 호환을
종료한 이상, N150의 실제 기준점인 `0061`을 `0100`으로
보존하고 그 뒤의 현재 기능을 `0101` 하나에 명시적으로 합치는 편이 가장 작고 검증 가능하다.
반면 N150 DB에는 실제 데이터가 있으므로 단순 drop/recreate나 무검증 `alembic stamp`는 데이터
보존과 audit chain 신뢰를 훼손한다. locale-independent structural fingerprint와 fresh backup을 함께
요구하면 history 유지 비용은 끝내면서도 현재 운영 catalog를 fail-closed로 전환할 수 있다.

### 결과 (긍정)

- 새 설치와 CI는 `0100 → 0101` 두 단계만 검증한다.
- current main의 post-`0061` data contract와 M05의 DDL·ACL·append-only receipt,
  owner-bound verification 계약은 하나의 reviewable revision에 모인다.
- 운영 `0061` 데이터는 재생성 없이 명시적·감사 가능한 전환 경로를 가진다.

### 결과 (부정)

- 과거 revision에서의 일반 forward upgrade는 더 이상 지원하지 않는다.
- `0100` baseline과 catalog fingerprint를 생성·검증하는 일회성 구현 비용이 든다.
- 운영 rebaseline은 fresh backup과 root-only 실행 권한이 없으면 진행할 수 없다.

### 후속

- `docs/execplan/t-vn-m05-alembic-rebaseline.md`의 구현·검증·운영 전환 절차를 따른다.
- `0100` fresh bootstrap과 N150 `0061 → 0100 → 0101` disposable rehearsal을 PostgreSQL 16에서
  검증한다.
- production rebaseline은 PR merge 뒤에도 별도 운영 변경 승인과 fresh backup 검증이 있어야 한다.

## ADR-066: Next.js 16 프로덕션 빌드는 Turbopack이 아니라 webpack을 쓴다 (지도 청크 런타임 크래시)

- **상태**: accepted
- **날짜**: 2026-08-26
- **결정자**: 사용자 + Claude
- **참조**: T-354, PR #489

### 컨텍스트

T-354로 `apps/web`을 Next.js 15 → 16(Turbopack)으로 올리자, lint·typecheck·`next build`(Turbopack)
자체는 성공했지만 CI e2e job에서 지도(`/map`, `/trips`, admin trip 상세 등 `vworld-map-web`을
렌더링하는 모든 페이지)를 여는 49개 테스트가 전부 실패했다. 실패 목록을 나눠보면 지도가 없는
페이지(설정, 로그인, admin CRUD 등)는 전부 통과했고, 지도를 렌더링하는 페이지·다이얼로그·폼만
예외 없이 실패했다 — 정확히 지도 컴포넌트를 렌더링하는 경로와 일치한다.

로컬에서 CI와 같은 production build(`next build && next start`)로 재현하자 `/map` 브라우저
콘솔에 `Error: Module 10950 was instantiated because it was required from module 77971, but
the module factory is not available.`가 떴고, 이 예외가 앱 에러 바운더리까지 전파돼 지도
컴포넌트가 fallback UI조차 그리지 못했다. 같은 코드를 `next build --webpack`으로 다시 빌드하면
콘솔 에러 없이 fallback UI(VWorld 키 미설정 시 정상 동작)가 렌더링됐고, 이전에 실패했던 19개
대표 e2e(map-*, dialog-focus, form-a11y, trips-dashboard)를 재실행하자 전부 통과했다. 이는
이번 세션의 `react-hooks/set-state-in-effect` 리팩터나 다른 애플리케이션 코드 변경과 무관하며,
Next.js 16 Turbopack 프로덕션 번들러가 `vworld-map-web`(vendored `maplibre-vworld-react`
패키지, MapLibre GL JS 포함, ADR-046)의 모듈 그래프를 청크로 나누는 과정에서 인스턴스화 순서를
깨는 런타임 버그로 확인된다.

### 결정

- `apps/web/package.json`의 `build` 스크립트를 `next build` → `next build --webpack`으로
  고정한다. CI(`lint-typecheck-build`, e2e job의 playwright `webServer`)와
  `apps/web/Dockerfile`(`npm --workspace apps/web run build`)이 모두 이 스크립트 하나를
  거치므로 별도 수정 없이 전부 webpack 산출물을 쓴다.
- `dev` 스크립트(`next dev`)는 이번 변경 범위에서 제외한다 — 로컬 개발 서버는 CI·배포 경로가
  아니고, 이번 조사에서 쓴 mock 없이 dev 모드만 단독 검증하기엔 백엔드 의존성이 얽혀 결론을
  내리기 어려웠다. 개발자가 로컬 `npm run dev`에서 같은 증상(지도가 전혀 렌더링되지 않음)을
  보고하면 그때 `dev` 스크립트도 `--webpack`으로 맞춘다.
- 업스트림(Next.js Turbopack) 수정이 나오기 전까지는 webpack 고정을 유지한다. Turbopack으로
  되돌리려면 이 ADR을 갱신하고 지도 렌더 e2e 전체가 통과하는지 재검증한다.

### 근거

Next 16 자체의 정적 타입체크·lint·webpack 빌드 산출물은 모두 정상이라 애플리케이션 코드 결함이
아니다. 반면 재현은 100% 결정적이었다(Turbopack 빌드 = 항상 크래시, webpack 빌드 = 항상 정상).
코드 레벨로 우회하려면 `vworld-map-web`/`maplibre-vworld-react`의 내부 module 경계를 바꿔야
하는데 그 패키지는 별도 vendored tarball(ADR-046)이라 이 저장소에서 원인 모듈 그래프를 직접
고칠 수 없다. 빌드 플래그 하나로 완전히 우회되므로, 업스트림 수정을 기다리는 동안 배포 가능한
상태를 유지하는 가장 작은 개입이다.

### 결과 (긍정)

- 지도 기능이 포함된 모든 페이지가 다시 정상 렌더링된다. PR #489의 e2e 49건 실패가 이 변경만으로
  해소된다(로컬 재현·재검증 완료).
- 코드·컴포넌트 변경이 전혀 없어 리뷰 범위가 build 스크립트 한 줄로 좁혀진다.

### 결과 (부정)

- Next 16의 기본값(Turbopack build)에서 벗어나므로, Turbopack 전용 빌드 최적화의 이점을 받지
  못한다.
- 업스트림 버그이므로 Pinvi 저장소에서 직접 고칠 수 없고, 수정 시점을 통제할 수 없다.

### 후속

- Next.js/Turbopack 업스트림에 유사 리포트가 있는지 확인하고, 없으면 최소 재현 사례로 이슈를
  등록한다(vendored 패키지라 정확한 module 경로를 특정하지 못했으므로 별도 최소 재현이 필요할
  수 있음).
- 업스트림이 고쳐지면 `next build --webpack` → `next build`로 되돌리고 지도 e2e 전체로
  재검증한 뒤 이 ADR을 superseded 표시한다.
- `dev` 스크립트에서 동일 증상이 보고되면 같은 플래그를 추가한다.

## ADR-067: Odroid 실행 환경 영구 퇴역, N150 단일 운영

- **상태**: accepted
- **날짜**: 2026-08-26
- **결정자**: 사용자 + Codex
- **대체**: ADR-023의 Odroid 실행·대체 운영 범위

### 컨텍스트

Odroid M1S는 더 이상 Pinvi의 실행·배포·복구 환경으로 사용하지 않는다. N150이 유일한 운영
노드이며, 운영 배포와 live UI 검증은 N150의 manager 경로와 N150 Playwright runner만을
정본으로 삼는다. Odroid를 계속 실행 대상으로 남겨 두면 UPS shutdown hook, ARM64 fallback,
대체 DB 복구 절차가 실제 운영 계약처럼 남아 정전·복구 시 잘못된 경로를 선택할 수 있다.

### 결정

- Odroid의 API/Web/Dagster 실행, DB 복구, public traffic 전환, UPS shutdown hook, doctor
  실행을 Pinvi의 지원 범위에서 영구 제거한다.
- `N150 + kor-travel-docker-manager`를 유일한 staging/production 실행·배포 경로로 사용한다.
- `scripts/deploy-node.sh`의 staging/production mutation과 격리 fallback은 N150의
  `unix:///var/run/docker.sock` 로컬 Docker target에서만 허용한다. 직접 `migrate`/`up`/
  `dagster`도 fresh-stack 계약을 우회할 수 없다. Odroid doctor와 Odroid runbook은 실행
  가능한 절차가 아니라 퇴역 안내로 남긴다.
- `linux/arm64` 빌드·패키지 호환성 검증처럼 실행 노드를 전제하지 않는 역사적/CI 자료는
  별도 필요가 있을 때까지 보존할 수 있지만, Odroid runtime을 생성하거나 전환하는 명령은
  제공하지 않는다.

### 결과

- 운영 대상과 장애 전환 대상이 N150 하나로 고정되어 배포·복구·UPS 제어의 책임 경계가
  분명해진다.
- 기존 ADR-023, SPEC V8, Sprint 기록의 Odroid 언급은 역사 기록으로 남고, 현재 진입
  문서·런북·스크립트는 이 ADR을 따른다.
- Odroid 자산을 다시 실행 대상으로 되돌리려면 이 ADR을 superseded로 갱신하고 별도 운영
  검증·복구·전원 정책을 새로 승인해야 한다.

### 후속

- 진입 문서와 N150 배포 런북에서 Odroid active path를 제거한다.
- Odroid doctor는 fail-closed 퇴역 안내만 출력한다.
- PR 검증은 N150 격리 배포와 N150 live UI gate로 완료한다.

## ADR-068: 날씨 소스를 `kor-travel-map`에서 `kor-travel-weather`로 이관한다 (기상청 커버리지 게이트 조건부)

- **상태**: accepted (설계 확정, cutover는 게이트 G-1 조건부). 결정 8의 보존 목표치·G-3 임계는
  ADR-073이 개정했다(보존 요구 15일 → 7일, 가드 임계 15일 → 6일)
- **날짜**: 2026-09-17
- **결정자**: 사용자 + Claude
- **참조**: T-359(설계) ~ T-367, `docs/integrations/kor-travel-weather.md`,
  `docs/execplan/t-359-weather-source-cutover.md`
- **대체**: 없음. Pinvi ADR 중 "날씨 소스는 `kor-travel-map`"을 **명시 결정한 ADR은
  존재하지 않는다** — 관행으로 굳었을 뿐이다(ADR-015/026은 지도 클라이언트와 HTTP 계약
  전환이지 날씨 소유권이 아니다). 본 ADR이 그 공백을 처음으로 명문화한다.
  feature/지도 도메인 소유권은 그대로 `kor-travel-map`이다.

### 컨텍스트

Pinvi는 날씨를 전량 `kor-travel-map`의 feature API에서 받는다 — 단건
`GET /v1/features/{id}/weather`, 시점 조회 `…/weather/snapshot`, 여행 일자
`POST /v1/features/weather/batch`, Admin `…/admin/features/{id}/weather`. 진입은
**client 두 파일**이다 — 사용자 경로 3개는 `apps/api/app/clients/kor_travel_map.py`
(`feature_weather`가 `/weather`와 `/weather/snapshot` 둘을 겸한다, `get_weather_batch`),
Admin 1개는 별도 transport인 `apps/api/app/clients/kor_travel_map_admin.py`
(`get_feature_weather`)다.

형제 저장소 `kor-travel-weather`가 독립 날씨 서비스로 운영 중이다(2026-08-30 최초 커밋,
141 커밋, 운영 인스턴스 `git_commit 3411ecc` 확인). 그 저장소의
`docs/integration-map.md`는 Pinvi를 **명시적 1급 소비자**로 적고 호출 순서까지
규정해 뒀으나, 양쪽 어디에도 실제 연동 코드는 없다. Pinvi가 첫 소비자가 된다.

날씨를 전용 서비스가 갖는 편이 경계상 옳다 — `kor-travel-map`은 장소/축제/가격 도메인을
갖고, 날씨는 장소에 종속되지 않는 독립 시계열이다.

### 결정

1. **Pinvi의 날씨 소스를 `kor-travel-weather` 공개 REST(`/v1/weather/*`)로 이관한다.**
   `kor-travel-map`의 weather 4개 소비 경로는 전환 완료 후 제거한다.
2. **Pinvi 공개 계약의 경로·응답 셰입은 바꾸지 않는다.**
   `GET /features/{id}/weather`, `TripViewDay.weather_by_feature_id` + `weather_cards`를
   유지하고 `location_id`를 web/mobile에 노출하지 않는다. 소스 교체를 API 내부에 가둔다.
   **예외 둘을 명시한다.**
   - **`?asof=` 의미가 좁아진다.** 대상 서비스에는 시점 조회 엔드포인트가 없고 보존이
     2일이라, `target_at`이 과거인 조회는 결정 8의 스냅샷이 붙기 전까지 `no_data`가 된다.
     경로·파라미터는 남지만 **동작 범위가 줄어드는 공개 계약 변경**이다.
   - **Admin weather-values는 셰입이 바뀐다.** `AdminFeatureWeatherMetric`의
     `provider_dataset_id`(int)·`dataset_display_name`(str)은 `kor-travel-map`의 정수
     dataset registry에서 오며 `kor-travel-weather`에 **대응물이 없다**. `known_at`도
     nullable이 된다. 세 필드를 nullable로 넓히고 Pydantic·Zod·Admin 테이블 렌더러를
     함께 고친다. 없는 값을 지어내 채우지 않는다 — provenance 표면에서 거짓 lineage는
     금지다.
3. **`feature_id` ↔ `location_id` 해석은 Pinvi가 소유·캐시한다**
   (`app.weather_location_links`). `/v1/weather/resolve`는 응답이 3.1 MB이므로 좌표
   해석 1회용으로만 쓰고 조회 경로에 두지 않는다.
4. **번들 구성원 전체(`source_locations`)를 캐시하고 합산한다.** 대표 `location` 하나만
   쓰면 기상청 예보가 조용히 누락된다(실측 확인).
5. **`card_key := location_id`**. 현재 `weather_cards` 파티션 불변식(Pydantic + Zod)을
   그대로 유지한다.
6. **cutover는 게이트 G-1에 건다** — `kor-travel-weather`가 임의 좌표에 대해 KMA 격자
   앵커를 provisioning하기 전에는 전환하지 않는다. 2026-09-17 실측 기준 전국 KMA 격자
   앵커는 `e2e-seoul` 1개뿐이고, 실제 관광지에서는 상용 provider 예보만 잡힌다.
   G-1은 표본 좌표 커버리지 테스트로 **기계적으로** 강제한다.
   6b. **cutover는 게이트 G-2(개인정보 처리방침 정합)에도 건다.** 현재
   `docs/compliance/data-policy.md`는 날씨 출처를 "기상청"으로 적고 제공 provider가 전부
   국내 공공기관이므로 **국외 이전 의무가 발생하지 않는다**고 선언한다. 상용 provider
   (OpenWeatherMap·WeatherAPI·wttr.in·Open-Meteo 등 국외 사업자)의 값을 표시하는 순간 그
   선언이 사실과 어긋난다. 처리방침·위탁 목록 갱신과 국외 이전 판단을 마치기 전에는
   비KMA provider 값을 사용자에게 **표시하지 않는다**. 이는 UX 판단이 아니라 법적 의무다.
   **갱신을 마친 뒤에는 표시한다** (사용자 결정 2026-09-17) — 단 카드에 **출처(provider)를
   명시**해 사용자가 기상청 값과 상용 값을 구분할 수 있게 한다. 즉 순서가 고정이다:
   처리방침 갱신 → 출처 표기 구현 → 표시 허용.
7. **KMA 격자 provisioning은 `kor-travel-weather`가 구현한다.** Pinvi는 provider 원천
   변환을 작성하지 않는다(금지룰 3 유지).
8. **과거 날씨는 `kor-travel-weather`의 보존 연장으로 해결한다** (사용자 결정
   2026-09-17, 선택지 C). Pinvi는 별도 스냅샷 테이블을 만들지 않는다.
   `kor-travel-weather` 기본 보존은 2일(`known_at` day partition drop)이고 Pinvi는 여행
   기록 앱이므로 지난 여행 일자 날씨가 필요하다. Pinvi는 `known_at`을 항상 "지금"으로만
   보내 왔으므로 bitemporal replay 손실은 없고, 손실 축은 `target_at` 과거 구간 하나다.
   **연장 목표치는 15일로 확정됐다**(사용자 결정 2026-09-17, 반영 예정 — 아직 배포되지
   않음). 그쪽 ADR-062가 선언한 3년 목표의 일부만 먼저 배포하는 것이며, 15일은 **여전히
   짧다** — 여행 종료 15일이 지난 뒤 상세를 열람·공유하면 그 날짜의 과거 날씨는 여전히
   `no_data`다. 이 잔여 한계를 감춘 채로 "과거 날씨 지원"이라고 표기하지 않는다.
   **이는 외부 저장소 소관이며 게이트 G-3으로 건다.** 두 결과를 감수한다:
   - **소급되지 않는다.** 보존을 늘려도 이미 drop된 partition은 돌아오지 않는다.
     연장 시점 이전 여행의 날씨는 영구 소실이다.
   - **외부 설정에 종속된다.** 보존이 되돌아가면(15일 미만으로 후퇴) 과거 여행 날씨가
     조용히 사라진다. Pinvi 측에 보존 지평 가드(**임계 15일** 미만이면 실패하는 점검,
     T-367)를 둔다.
   - **→ 2026-10-13 개정(ADR-073)**: 목표치 15일은 **7일**로, 가드 임계 15일은 하루 여유를
     둔 **6일**로 내려갔다. `kor-travel-weather` 보존이 16일에서 7일로 줄었기 때문이다. 위
     15일 서술은 결정 당시 기록으로 남긴다 — 현재 기준은 ADR-073이다.
9. **`retired` 상태는 선행 feature batch에서 가져온다** — flag off인 구 경로와
   Admin weather-values(T-364)에 적용된다. 날씨 서비스는 feature lifecycle을
   모르므로 판정처를 옮긴다. `suppressed`/`missing`이 이미 그 구조다.
   **9b(2026-09-17, T-363 구현 중 사용자 결정으로 개정)**: **trip view(P4, flag
   on)에는 결정 9를 적용하지 않는다.** weather 조회는 feature batch 파이프라인과
   완전히 분리한다 — `resolved_features`/`resolution_states`를 주고받지 않는
   별도 함수(`app/services/trip_weather_batch.py`)로 두고, POI 자신의
   `feature_snapshot.coord`(POI 추가 시점에 저장된 Pinvi 소유 값)만으로 동작한다.
   그 결과 이 경로는 `retired`/`suppressed`/`missing`을 내지 않고
   `found`/`no_data`/`unavailable` 셋만 낸다 — feature가 관리상 사라졌어도 POI가
   좌표를 들고 있으면 그 물리적 지점의 날씨를 그대로 보여준다(날씨는 장소의 행정
   상태를 모른다는 원칙을 극단까지 적용). 단건(T-362)은 POI 문맥이 없어(bare
   `feature_id`만 받음) 이 분리가 불가능하므로 결정 9의 원 설계 그대로 유지한다.
10. **provider 우선순위를 Pinvi 상수로 고정한다** — KMA > AirKorea(대기질) > 상용,
    동률 시 `known_at` 최신. 한 location에 provider별 어휘 두 벌이 동시에 오므로 `unit`
    필드를 항상 읽고 가정하지 않는다.
11. **(2026-09-17 사용자 결정, T-364 구현 중 추가) `kor-travel-map`은 weather 관련
    기능을 `kind='weather'` feature type을 포함해 완전히 제거할 예정이다 — weather
    feature 개념은 Pinvi(=`kor-travel-weather` 소비)에만 남는다.** 데이터 복원·
    하위 호환은 고려 대상이 아니다(map 쪽 weather 데이터/feature는 소급 보존
    없이 사라진다). 이 결정은 이관 이유(결정 없음)를 강화할 뿐 아니라 새 공백을
    만든다 — `FeatureMapView.tsx`의 `WeatherMarker`는 지금 map의 `kind='weather'`
    feature inbounds 조회로 **위치**를 얻는데, map이 그 feature type을 없애면 이
    marker들이 조용히 0개가 된다. `kor-travel-weather`는 "feature"가 아니라
    "location" 개념만 가지므로 marker 위치 공급에는 **새 경로**(viewport 기준
    location 목록 조회, 해당 서비스가 그런 API를 갖고 있는지부터 확인 필요)가
    필요하다 — 단순 소스 교체가 아니라 별도 설계 대상이다. **범위 밖으로 남기고
    후속 task(T-368, 미정)로 연다** — `docs/integrations/kor-travel-weather.md`
    §4.6 참조.
12. **(2026-09-18, T-368 조사·구현) 위 결정 11의 "공백" 우려는 조사 결과 이미
    현실이었다 — `FeatureMapView.tsx`가 지도 마커를 가져오는 유일한 경로가
    `weather` kind를 기본에서 이미 제외하고 있어 weather marker가 운영에서
    하나도 표시되지 않고 있었다.** 사용자 판단: 단순 원복이 아니라 **이번
    기회에 제대로 완성한다** — `kor-travel-weather`의 `GET /v1/weather/nearby`
    (반경 기반, 위치+현재값을 한 번에 줌)를 직접 조회하는 완전히 독립된 새
    endpoint(`GET /weather/markers-in-bounds`)를 만든다. `kor-travel-map`을
    전혀 참조하지 않으므로 결정 11이 만든 정합 문제 자체가 사라진다. 부수
    결정: (a) 전국 스케일(zoom<8)에서는 표시하지 않는다 — bbox가
    `kor-travel-weather` 반경 상한(500km)을 한 번의 원형 쿼리로 못 덮는다.
    (b) `condition`(맑음/흐림/비/눈)은 provider마다 하늘상태 코드 체계가 달라
    안전하게 정규화 못 하므로, 강수 신호가 있을 때만 rainy/snowy로 판정하고
    없으면 항상 cloudy다 — **sunny는 절대 반환하지 않는다**(결정 없이 "맑음"을
    단정하지 않는다는 기존 원칙의 연장). (c) 온도를 못 구한 location은 목록에서
    뺀다 — 예전처럼 `0`으로 가장하지 않는다. 상세는
    `docs/integrations/kor-travel-weather.md` §4.6/§7-3, `docs/api/weather.md`.
13. **(2026-09-18, T-365 완료) G-1은 원래 기준(전국 임의 좌표) 미달 상태로 영구
    수용하고 cutover를 완료한다.** N150 프로덕션 재실측: KMA 격자 앵커 128/1,432
    location(~9%, 수도권·강원 위주 — 2026-09-17의 1개에서 128배 증가했으나 여전히
    부분적). 사용자 판단: "g1은 더 개선 불가"로 명시 승인 — `kor-travel-weather`
    저장소 쪽 KMA anchor 확장은 Pinvi 소관 밖(금지룰 3)이라 그 완료를 무기한 기다리지
    않는다. G-2(T-366)는 이미 해소, G-3(T-367 guard)은 자연 증가 중(실측 시점 약
    9.6일, 15일 목표를 향해 계속 증가)이라 두 게이트는 이 결정을 막지 않는다. 실행:
    세 flag(`pinvi_kor_travel_weather_{single_feature,trip_view,admin}_enabled`)를
    기본값 전환이 아니라 **완전히 삭제**하고, `kor_travel_map.py`/`kor_travel_map_admin.py`의
    구 날씨 client 메서드(`get_weather_batch`/`feature_weather`/`get_feature_weather`)와
    관련 dataclass·decode 헬퍼·상수를 전량 삭제했다 — 대체 코드 경로가 없는 flag는
    의미 없는 dead config라는 이 프로젝트의 anti-backward-compat-shim 원칙을 그대로
    적용했다. `build_trip_view`의 `weather_client`는 계속 Optional로 남긴다 — MCP
    tool registry(`apps/api/app/mcp/tools/registry.py`)가 weather client를 전혀 주입하지
    않으므로, 미주입 시 POI마다 균일하게 `unavailable`로 표시하는 fallback이
    필요하다(feature 해석 상태와 무관 — 결정 9b "완전 분리"를 fallback 경로에도
    동일 적용). 상세는 `docs/integrations/kor-travel-weather.md` §7-4.

### 근거

- 실측이 문서 주장을 뒤집었다. 서울시청 `/resolve`의 대표 location은 AirKorea
  측정소였고 KMA 예보는 **다른** location에 있었다. 대표 location 단건 조회는
  `openweathermap`만 돌려줬다 — 결정 4는 이 실측에서 나왔다.
- 공간 커버리지 자체는 충분하다(표본 8개 관광지 최근접 앵커 0.1~7.7 km). 막는 것은
  밀도가 아니라 **출처**다 — 결정 6.
- 공개 계약 유지(결정 2)로 web/mobile/`packages` 변경이 사실상 0이 되고, 되돌리기가
  서버 feature flag 하나로 끝난다.

### 결과

- `apps/mobile`에는 날씨 코드가 없으므로 이관 대상이 아니다.
- 일출/일몰(KASI, ADR-055 `app.trip_day_rise_sets`)은 Pinvi 자체 소유라 무관하다.
- 인증이 사라진다 — `kor-travel-weather` 공개 read는 토큰이 없다. ServiceToken 배선이
  weather 경로에서 빠진다.
- 캐싱 책임이 Pinvi로 온다 — 대상 서비스는 ETag/Cache-Control/rate limit이 없다.
- 특보(`alerts[]`)를 직접 받게 되어 신규 표면을 붙일 여지가 생긴다(범위 밖, 후속).
- `kor-travel-map`은 weather 생산을 계속한다. 이 ADR은 map의 ADR-062를 되돌리지 않고
  **소비자 하나가 빠지는 것**이다. map 측 중복 투자 고지 여부는 사용자 판단으로 남긴다.
- `kor-travel-map`의 `weather-feature-normalization.md`에 있는 "PinVi는 별도 weather DB를
  만들지 않는다"는 문장은 map을 소스로 쓰는 전제에서 쓰였다. 결정 8이 그 전제를 대체한다.
- **개인정보 처리방침·위탁 목록이 갱신 대상이 된다** — 결정 6b. `docs/compliance/
data-policy.md`의 "날씨: 기상청"과 "국외 이전 의무 발생 안 함"이 사실과 어긋나게 된다.
- **web 변경은 0이 아니다.** `TripWeatherSummary.tsx`의 `WEATHER_LABELS`·`WEATHER_RE`·
  `DUST_RE`는 KMA 코드 전용이라 상용 어휘(`TEMP`/`HUMIDITY`/`WIND_SPEED`/`PRECIP_PROB`
  등)를 **한 건도 인식하지 못하고 조용히 버린다**. metric key를 서버에서 정규화하거나
  클라이언트 분류기를 함께 고쳐야 한다 — 어느 쪽이든 T-362/T-363 범위다.
- **`kind='weather'` feature 표면은 그대로 남는다.** map이 KMA 격자마다 weather-kind
  feature를 계속 생성하고 Pinvi 지도는 그것을 `WeatherMarker`로 그린다
  (`FeatureMapView.tsx`). 즉 marker의 **존재**는 map feature에서, marker에 채울 **값**은
  weather 서비스에서 오는 이원 구조가 된다. 이 분기를 T-362에서 명시적으로 다룬다.

### 후속

- 설계 정본: `docs/integrations/kor-travel-weather.md`
- 실행: `docs/execplan/t-359-weather-source-cutover.md` — P0~P7, flag 기반
- Task: **T-359**(P0 설계, 완료) · **T-360**(P1 client) · **T-361**(P2 해석·캐시) ·
  **T-362**(P3 단건) · **T-363**(P4 Trip view) · **T-364**(P5 Admin) ·
  **T-365**(P6 기본값 on + 구 경로 제거, G-1·G-2·G-3 게이트) ·
  **T-366**(P7 처리방침 갱신 + 출처 표기 — G-2 해소, T-365보다 선행) ·
  **T-367**(보존 지평 가드 — G-3 회귀 탐지)
- **사용자 결정 완료(2026-09-17)** — 설계 문서 §7에 확정 기록:
  - 과거 날씨 = **C**(`kor-travel-weather` 보존 연장). Pinvi 스냅샷 테이블은 만들지
    않는다 → 게이트 **G-3**.
  - 상용 provider = **처리방침 갱신 후 표시**하되 카드에 출처를 명시한다.
- 남은 외부 의존 둘 다 `kor-travel-weather` 소관: **G-1**(KMA 격자 커버리지),
  **G-3**(보존 연장).
- **T-363 진행 상황(2026-09-17)**: 백엔드(`trip_weather_batch.py` 신설, flag
  `pinvi_kor_travel_weather_trip_view_enabled`, 통합테스트 12건) 완료 — 결정 9b
  (feature batch와 완전 분리)까지 반영. e2e 코드(`startWeatherProxy`, flag-on
  sub-test, `live-mutating-e2e.md` 실행 절)도 완료했으나 **실행은 보류** —
  kor-travel-map 운영 DB에 `retired`/`suppressed` fixture가 0개라 Admin UI에서
  더미 feature를 만들어야 하는데 그 생성 토큰이 서버엔 SHA-256 해시로만 있어
  (원문은 admin BFF만 앎) 의도적으로 프로그램적 우회가 막힌 경로였다.
- **T-367 완료(2026-09-17)**: 보존 지평 가드(`pinvi_weather_retention_horizon_guard`
  Dagster asset, 매일 KST 05:00) — 실효 보존을 직접 측정해 15일 미만이면 실패한다
  (임계는 ADR-073으로 2026-10-13부터 6일 — 보존 7일에 하루 여유).
  게이트 G-3 자체는 해소하지 않는다(외부 선행 조건은 그대로) — 회귀를 잡는 상시
  감시다.
- **T-368 완료(2026-09-18)**: 결정 12 참조 — `kor-travel-map`을 전혀 거치지 않는
  `GET /weather/markers-in-bounds` 신설로 지도 weather marker를 완성했다.
- **T-364 완료(2026-09-17)**: Admin weather-values를 flag
  `pinvi_kor_travel_weather_admin_enabled`(기본 off)로 전환. `AdminFeatureWeatherMetric`의
  `provider_dataset_id`/`dataset_display_name`/`known_at`을 nullable로 넓혔다
  (`dataset_key`는 두 소스 모두 있어 그대로 required). `asof`는 flag on에서
  T-362와 같은 축소 규칙으로 지원(flag off는 기존 422 유지) — T-362와 마찬가지로
  POI 문맥이 없는 bare `feature_id`라 결정 9b(완전 분리)는 적용되지 않는다.
  통합테스트 24건 green.
- **결정 11 후속은 결정 12로 해소됐다(T-368, 2026-09-18)** — 위 참조.
- **T-365 완료(2026-09-18)**: 결정 13 참조 — G-1 부분 상태(~9%)를 영구 수용하고
  세 flag·구 `kor-travel-map` 날씨 경로를 완전히 삭제해 `kor-travel-weather`가
  유일한 날씨 소스가 됐다. T-359~T-368 전체 완료.

## ADR-069: Dagster를 code-server(gRPC)로 분리한다 — webserver/daemon은 유저 코드를 만지지 않는다

- **상태**: accepted
- **날짜**: 2026-09-19
- **결정자**: 사용자 + Claude

### 컨텍스트

2026-09-19 N150 실측(PR #558/kor-travel-docker-manager#356)으로 PinVi Dagster가
**한 번도 job을 실행한 적이 없다**는 사실이 드러났다 — instance storage가
컨테이너 로컬 SQLite였고(`DAGSTER_HOME`에 볼륨 없음), `QueuedRunCoordinator`를
dequeue할 daemon도 없었다. 그 두 가지는 이미 고쳤다: `apps/etl/dagster.yaml`을
이미지에 굽고 `dagster-postgres`를 의존성에 추가해 instance storage를
`pinvi-postgres`의 별도 database(`pinvi_dagster`)로 옮겼고, Manager compose에
`pinvi-dagster-daemon` 서비스를 등록했다.

이 ADR은 **그다음 겹**을 다룬다. `pinvi-dagster`(webserver)와
`pinvi-dagster-daemon`은 지금 `pinvi.etl.definitions`를 **각자 프로세스 안에서
직접 import**한다. 형제 프로젝트 `kor-travel-weather`는 같은 형태에서 실제
장애를 겪었다 — `dagster dev`가 내부에서 관리하는 code-server 자식 프로세스가
"살아있지만 응답 없음(wedged)" 상태에 빠졌는데, `dagster dev`의 자체
`ProxyServerManager`는 바깥 proxy의 생존만 감시하고 그 안의 worker는 감시하지
않는다(`dagster-io/dagster#24050`). 그 결과 8시간 동안 수집이 멈췄고 아무도
몰랐다.

PinVi는 `dagster dev`를 프로덕션에 쓰지 않으므로 **그 특정 사고와 100% 같은
경로는 아니다** — 하지만 구조적으로 같은 위험이 남아 있다: webserver/daemon이
유저 코드(job/asset/resource)를 자기 프로세스 안에서 직접 실행하므로, 그 코드의
버그·무거운 import·리소스 누수가 UI 응답성이나 daemon의 schedule/sensor
tick·heartbeat 자체를 끌고 내려갈 수 있다. `kor-travel-docker-manager`의
`docs/platform-topology.md` §5/§7도 같은 문제를 "**어느 프로젝트도
code-server(gRPC)를 분리해 쓰지 않는다**"로 명시하고, 향후 프로젝트 간 공유
control-plane 전환의 **1단계 선행 조건**으로 "프로젝트마다 code-server를
분리한다"를 이미 지정해 두었다.

사용자 지시: "pinvi의 dagster 구조를 weather와 같이 변경. 공용 db 및
기타구조와 원칙은 manager 레포 참조." — `kor-travel-weather`의 이미 검증된
3-프로세스 분리(code-server/webserver/daemon)를 참조 구현으로 삼되, PinVi의
실제 배포 모델(Manager `ktdctl`이 소유하는 `network_mode: host` 단일 호스트
compose, 자체 nginx 게이트웨이 없음)에 맞게 적용한다.

### 결정

1. **`pinvi.etl.definitions`를 실제로 import·실행하는 프로세스를 별도
   `pinvi-dagster-code-server` 컨테이너로 분리한다.** `dagster api grpc -p 12803
-m pinvi.etl.definitions`. webserver/daemon은 새 `apps/etl/workspace.yaml`의
   `grpc_server` 항목으로 이 컨테이너에 접속하고(`-w` 플래그), **더 이상 유저
   코드를 직접 import하지 않는다.**
2. **`host: 127.0.0.1`을 쓴다 — weather의 서비스명 DNS(bridge network)가 아니다.**
   Manager compose와 PinVi 자체 dev compose 모두 PinVi 서비스를
   `network_mode: host`로 띄운다(ADR-047 dev/prod 운영 모델, `platform-topology.md`
   §5) — 컨테이너 간 통신은 전부 host의 loopback을 거친다. weather는 자체 bridge
   network + `dagster-code-server` 서비스명으로 접속하지만, PinVi는 그 모델을
   쓰지 않으므로 그대로 베끼지 않는다.
3. **workspace.yaml도 dagster.yaml과 같은 원칙으로 이미지에 굽는다(마운트 금지).**
   마운트가 빠지면 `-w` 플래그가 파일을 못 찾아 그 자리에서 죽는다 — 조용한 실패
   경로는 아니지만, 이미지 하나로 세 역할(webserver/daemon/code-server)을 전부
   command만 바꿔 돌리는 이 구조에서 이미지 자체가 자기완결적이어야 로컬 smoke와
   프로덕션이 갈리지 않는다.
4. **자체 nginx 게이트웨이는 두지 않는다.** weather는 자체 basic-auth
   게이트웨이(`dagster-gateway`)로 UI를 보호하지만, PinVi의 Dagster UI는 이미
   ADR-047의 reverse proxy(`pinvi-dagster.<domain>` → `:12802`) 뒤에 있고 Manager가
   그 경계를 소유한다 — 같은 보호를 이중으로 두지 않는다.
5. **Manager compose 쪽 배선**(`pinvi-dagster-code-server` 신설, `pinvi-dagster`/
   `pinvi-dagster-daemon`의 command를 `-w`로 전환, `config/docker-targets.yml`
   등록)은 `kor-travel-docker-manager` 저장소의 짝이 되는 PR이 소유한다 — 이
   ADR은 PinVi가 공급하는 이미지 쪽 계약(포트 12803, workspace.yaml의 경로와
   내용)만 고정한다.

### 근거

- weather의 사고는 `dagster dev`가 code-server 자식을 감시하지 못하는 데서
  왔지만, PinVi가 겪을 수 있는 실제 위험은 더 넓다 — webserver/daemon 프로세스
  자체가 유저 코드를 담고 있으면, 그 코드의 어떤 결함도 UI/schedule/sensor의
  가용성과 직접 묶인다. 분리하면 code-server가 죽어도(`restart: unless-stopped`가
  되살린다) webserver/daemon은 계속 뜬 채로 상태를 정확히 보고한다 —
  `test_dagster_daemon_liveness_contract.py`가 이미 요구하는 "생존을 무엇이
  보는가"의 연장이다.
- `platform-topology.md` §7의 미래 공유 control-plane 전환은 "프로젝트마다
  code-server를 먼저 분리"를 1단계 전제로 이미 명시한다 — 이번 변경은 그
  1단계를 PinVi에서 충족시키지만, 공유 control-plane 자체(§7의 11000/11001/11002
  대역)는 이 ADR의 범위가 아니다. 그 전환은 여러 프로젝트를 함께 묶는 별도
  결정이 필요하다.
- host 네트워크 모델을 그대로 따르는 이유는 일관성이다 — PinVi만 bridge
  network로 바꾸면 Manager의 다른 모든 서비스와 다른 네트워크 모델을 쓰게 되고,
  `PINVI_DAGSTER_PG_URL`/`PINVI_DATABASE_URL` 등 기존 환경변수가 전부
  `127.0.0.1` 가정 위에 있어 그 하나만 바꾸는 것은 비용 대비 이득이 없다.

### 결과

- 신규: `apps/etl/workspace.yaml`.
- 변경: `apps/etl/Dockerfile`(workspace.yaml COPY, `EXPOSE 12803`).
- `apps/etl/dagster.yaml`/`pyproject.toml`은 이미 T-온 PR #558로 갖춰져 있어
  변경 없음 — 이 ADR은 그 위에 code-server 계층만 얹는다.
- Manager 쪽 `pinvi-dagster-code-server` 서비스·`docker-targets.yml`·
  `platform-topology.md` §5 표 갱신은 `kor-travel-docker-manager` 저장소의 짝
  PR이 담당(위 결정 5).
- `docs/runbooks/etl.md`/`docs/architecture/dagster-etl-bridge.md` 갱신 — 3-역할
  topology, workspace.yaml, 포트 12803 반영.

### 후속

- Manager 쪽 짝 PR이 머지되고 N150에 배포된 뒤, code-server를 강제로 죽여
  webserver/daemon이 살아있는 채로 상태를 정확히 보고하는지 실측 확인한다
  (weather PR #61의 "force-killed dagster-code-server" 검증과 동일한 절차).
- `platform-topology.md` §7의 공유 control-plane 전환은 이 ADR이 만들지
  않는다 — 다음 단계(공유 instance storage로 이전)는 여러 프로젝트가 함께
  움직여야 하는 별도 결정이며, 그 결정이 내려지면 새 ADR로 갈음한다.

## ADR-070: DB를 `kor-travel-shared-postgres`(:11000)로 옮긴다 — M05 role topology bootstrap의 endpoint allowlist 확장

- **상태**: accepted
- **날짜**: 2026-09-20
- **결정자**: 사용자("kor-travel-shared-postgres로 db를 옮겨놔", "데이터 보존 불필요") + Claude
- **관련**: `kor-travel-docker-manager` ADR-45, `infra/postgres/bootstrap-pinvi-runtime-role.sh`

### 컨텍스트

`kor-travel-docker-manager`가 concierge에 이어 PinVi도 공용 제어 평면 PostgreSQL
instance(`kor-travel-shared-postgres`, `:11000`)로 옮기기로 결정했다(그쪽 ADR-45).
Manager 쪽 compose·역할·데이터베이스 provisioning은 그 저장소가 소유하지만, PinVi
자신의 M05 role topology bootstrap 스크립트(`infra/postgres/bootstrap-pinvi-runtime-role.sh`)는
**하드코딩된 endpoint allowlist**로 접속 대상을 `app-postgres:5432`(일반 PinVi
compose 네트워크)와 `127.0.0.1:12800`(Manager의 구 전용 instance) 둘로만 제한하고
있었다. 공용 instance(`127.0.0.1:11000`)는 이 allowlist에 없어, Manager 쪽에서
DSN을 아무리 바꿔도 이 스크립트 자체가 그 endpoint를 거부한다.

사용자는 이 마이그레이션에서 **데이터 보존을 요구하지 않았다** — 옛 `pinvi`/
`pinvi_dagster`의 데이터는 옮기지 않고, 공용 instance에 fresh 상태로 M05 role
topology(app/schema-owner/migration-owner/migrator 4개 role 분리, `x_extension`/
`ops`/`pinvi_internal` 스키마, CONNECT 격리)를 처음부터 재구성한다. 이 스크립트는
원래 fresh database를 대상으로 처음부터 role topology를 세우도록 설계돼 있어
(`reset_fresh_role_catalog` 경로), 이 요구사항과 정확히 맞는다.

### 결정

`bootstrap-pinvi-runtime-role.sh`의 endpoint allowlist에 `127.0.0.1:11000`을
세 번째 허용 endpoint로 추가한다. 스크립트의 나머지 로직(role 생성, 스키마 소유권,
CONNECT 격리, migrator sealing)은 **손대지 않는다** — 이 스크립트는 이미
`PGHOST`/`PGPORT`를 환경변수로 받아 그대로 psql에 전달하므로, endpoint 자체가
role/schema/database 이름에 하드코딩돼 있지 않다. 허용된 endpoint 목록만 넓히면
같은 스크립트가 공용 instance에서도 동일하게 동작한다.

Manager 쪽에서 이 스크립트를 실행할 root bootstrap 계정(`POSTGRES_USER`)은 이제
PinVi 전용 instance 자신의 superuser가 아니라 공용 cluster 관리자
(`shared_admin`/`KOR_TRAVEL_SHARED_POSTGRES_USER`)다 — 이 스크립트는 그 계정이
LOCK/CREATE ROLE 등 superuser급 권한을 갖는다고만 가정하고, 어떤 특정 계정 이름도
요구하지 않으므로 이 전환에 영향받지 않는다.

### 근거

- **allowlist를 없애지 않고 항목만 추가한 이유**: 이 allowlist는 M05 보안 모델의
  의도적인 fail-closed 방어선이다(임의 endpoint로의 우회 방지). 완전히 열거나
  정규식으로 느슨하게 만들면 이 방어의 목적이 사라진다 — Manager가 실제로 쓰는
  좌표(dedicated 12800, shared 11000)만 정확히 나열하는 것이 이 설계의 취지에
  맞다.
- **role topology 로직 자체를 단순화(예: 단일 role 모델로 축소)하지 않은 이유**:
  concierge처럼 단일 앱 role로 충분한 프로젝트와 달리, PinVi는 이미 4-role 분리
  (app/schema-owner/migration-owner/migrator)를 자체 보안 설계로 갖고 있다.
  instance를 옮긴다는 이유만으로 이 분리를 포기하는 것은 이번 마이그레이션의
  범위를 넘는 별도의 보안 결정이며, 사용자가 그런 지시를 하지 않았다.

### 결과

- `infra/postgres/bootstrap-pinvi-runtime-role.sh`: endpoint allowlist에
  `127.0.0.1:11000` 추가, 관련 주석 갱신.
- `apps/api/tests/unit/test_m05_migration_role_wiring.py`:
  `test_bootstrap_only_accepts_the_declared_postgres_endpoints`가 새 allowlist
  문자열과 `(127.0.0.1, 11000)` 성공 케이스를 검증하도록 갱신.
- Manager 쪽 compose·역할·데이터베이스 provisioning, C6c 배포 계약 확장은
  `kor-travel-docker-manager` ADR-45가 소유한다.

### 확인하지 않은 것

- n150에서의 실제 fresh bootstrap 실행과 `DATABASE_URL` cutover는 Manager 쪽
  배포 단계에서 수행한다 — 이 ADR은 PinVi가 제공하는 스크립트 계약만 고정한다.
- 옛 전용 instance(`pinvi-postgres`)의 데이터·폐기 시점은 이 ADR이 정하지 않는다.

## ADR-071: Alembic 이력은 이제 forward-only로 쌓고 운영 DB를 재기준화하지 않는다 — 배포는 DB를 보존한다

- **상태**: accepted
- **날짜**: 2026-09-26
- **결정자**: 사용자("마이그레이션 전진", "PinVi에도 forward-only ADR을 남긴다") + Claude
- **관련**: `kor-travel-docker-manager` ADR-51, `kor-travel-map` ADR-102, 이 문서의 ADR-065(0100/0101
  재기준화)·ADR-070("데이터 보존 불필요")

### 컨텍스트

지금까지 Manager의 pinned-runtime 재구축은 새 pinset마다 PinVi DB를 template0으로 지우고 다시
만들었다. 그래서 PinVi DB는 배포마다 빈 DB에서 `0100 → 0101 → 0102`를 새로 올렸고, ADR-065의
재기준화나 ADR-070의 "데이터 보존 불필요"가 운영 비용 없이 가능했다.

2026-09-26 사용자가 배포 모델을 바꿨다(Manager ADR-51). 배포는 DB를 보존하고 멱등 one-shot으로
head까지 올린다. DB를 지우는 길은 명시적 `rebuild-pinned --restart --reason`뿐이다.

### 결정

1. **새 스키마 변경은 `0102` 위에 revision을 더해 쌓는다.** 이미 head에 있는 운영 DB에서
   `pinvi-admin-bootstrap`의 `alembic upgrade head`가 그대로 올릴 수 있어야 한다. 실데이터 위에서
   돈다는 전제로 쓴다(잠금 시간, backfill, NOT NULL 추가 순서).
2. **운영 DB를 재기준화하지 않는다.** ADR-065 같은 baseline 재접기는 **stamp bridge와 함께일
   때만** 한다 — head `H`에 있는 기존 DB가 새 root로 옮겨 갈 수 있어야 한다. 빈 DB만 올라오는
   재접기는 이제 운영 DB를 해석하지 못해 배포를 막는다.
3. **downgrade는 배포 경로에 없다.** Manager는 downgrade를 실행하지 않는다. 더 낮은 head의
   코드로 되돌리려면 roll-forward(고친 revision을 더함)나 `--restart`(데이터 손실)다.
4. **0101 fresh-install fence는 빈 DB 전용으로 남는다.** Manager는 `app.alembic_version`이 없을
   때만 fence를 세운다. 기존 DB에서는 0101이 다시 돌지 않는다.

### 잃는 것

- 배포가 더는 "빈 DB에서 0100 → head가 동작한다"를 증명하지 않는다. 그 경로는 `--restart`,
  M05 격리 하네스, CI에서만 돈다.
- `pinvi-admin-bootstrap`이 매 배포 bootstrap admin을 "복구"한다 — 의도적으로 비활성화한 admin을
  다시 켜고, `.env`와 비밀번호가 다르면 재설정하고 세션을 폐기한다. 전에는 DB가 늘 새것이라
  문제가 되지 않았다. 이 동작이 운영에서 문제가 되면 bootstrap을 "없을 때만 만든다"로 좁힌다.
- 손으로 고친 행·객체(drift)를 배포가 지워 주지 않는다.

### 결과

- ADR-070의 "데이터 보존 불필요"는 **이관 시점의 판단**으로 남고, 그 뒤의 배포에는 적용되지
  않는다.

## ADR-072: Common Dagster 정책과 운영 UI를 PinVi에 채택한다

- 상태: accepted
- 날짜: 2026-10-05
- 결정자: 사용자(“pinvi 도 반영. 완료 후 pr 머지”) + Codex
- Common exact SHA와 frozen UI artifact를 사용한다. 복구 allowlist는 읽기 전용 job에 한정한다.
- KASI는 bounded streaming/배치 commit을 사용한다. 일부 완료분 보존과 upsert 조건을 명시한다.
- API/JWT/RBAC 및 Map HTTP 소유권을 유지하고 DTO 변경은 OpenAPI·TS/Zod와 함께 한다.
- consumer YAML이 공유 daemon 설정을 자동 적용한다는 가정을 하지 않는다.
- 상세: `docs/runbooks/common-dagster.md`, 계획: `docs/execplan/t-370-common-dagster.md`.

## ADR-073: `kor-travel-weather` 보존 요구를 15일에서 7일로 낮춘다 (ADR-068 결정 8·G-3 개정)

- **상태**: accepted
- **날짜**: 2026-10-13
- **결정자**: 사용자(소유자)
- **개정 대상**: ADR-068 결정 8(과거 날씨 = `kor-travel-weather` 보존 연장, 목표치 15일)과
  게이트 G-3(실효 보존 15일 이상). ADR-068의 나머지 결정은 그대로다.
- **참조**: T-372, T-367(보존 지평 가드), `docs/integrations/kor-travel-weather.md` §4.2·§6-I·§7-1

### 컨텍스트

ADR-068 결정 8은 과거 여행 날씨를 Pinvi 스냅샷 테이블이 아니라 `kor-travel-weather`의
보존 연장으로 해결하기로 했고 그 목표치를 15일로 잡았다. 그 서비스는 16일 보존으로
운영돼 왔다. 2026-10-13 소유자가 `kor-travel-weather`의 보존을 **7일**로 줄이기로
결정했다. Pinvi의 요구(15일)가 그대로면 T-367 가드가 매일 실패하고, 문서는 사실과 다른
보존 범위를 약속하게 된다.

### 결정

1. **Pinvi의 보존 요구를 7일로 낮춘다.** 게이트 G-3의 요구는 "보존 **7일**"이다.
2. **T-367 가드 임계는 6일로 둔다(보존 7일에 하루 여유)** — `pinvi_weather_retention_horizon_guard`의
   `DEFAULT_MIN_RETENTION_DAYS = 6`. 가드는 KST 05:00에 기준 location의 살아남은 가장 오래된
   행까지의 간격을 재므로, 보존이 정확히 7일이어도 측정값은 대략 "7일 + 5시간 − today−7 첫
   행 시각"이다. 임계를 7로 두면 여유가 몇 시간뿐이라 수집 공백 한 번에 거짓 실패한다.
   다른 값이 필요하면 코드 상수가 아니라 run config `min_retention_days`로 넘긴다(기존
   config schema 그대로).
3. **스냅샷 테이블은 여전히 만들지 않는다.** ADR-068 결정 8의 선택지 C(보존은 사실을
   소유한 서비스가 진다)는 유지한다. 보존 범위만 줄어든다.

### 결과

- **7일보다 오래된 여행 일자의 날씨는 볼 수 없다.** trip view는 그 날짜에 대해 대상
  서비스가 0행을 돌려주므로 `no_data`("이 날짜의 날씨 정보가 없습니다.")로 조용히
  표시한다 — 오류나 `unavailable`이 아니다. 여행 종료 7일이 지난 뒤 상세를 열람·공유하면
  지난 일자의 날씨는 모두 비어 있다. 이전(15일)보다 짧아진 이 한계를 "과거 날씨 지원"으로
  표기하지 않는다.
- **소급되지 않는다.** 보존을 줄이는 시점에 7일보다 오래된 partition은 drop되며 다시
  늘려도 돌아오지 않는다.
- 단건 `GET /features/{id}/weather?asof=`의 동작은 바뀌지 않는다 — 어제(KST) 이전
  `asof`는 원래부터 `no_data`다(현재값 `latest()`를 함께 합치는 경로라 과거 날짜 카드로
  쓰지 않는다).
- **가드 임계는 6일이다 — 보존 7일에 대해 하루 여유를 둔다.** 가드는 실효 보존이 6일
  아래로 내려갈 때만 실패한다. 그래서 보존이 7일에서 6일대로 조금 줄어드는 것은 잡지 않고
  (여유의 대가), 16일 → 7일 축소 자체도 잡지 않는다(새 임계 이상이므로).

### 후속

- 코드: `apps/etl/pinvi/etl/assets/pinvi_weather_retention_horizon.py`,
  `apps/etl/tests/test_weather_retention_horizon.py`.
- 문서: `docs/integrations/kor-travel-weather.md`, `docs/api/features.md`,
  `docs/architecture/dagster-etl-bridge.md`, `docs/runbooks/etl.md`.

## ADR-074: `kor-travel-weather` 호출은 ETL과 API 두 경로이며 base URL은 Manager compose가 두 블록에 주입한다 — odroid(192.168.1.13) 전환 대응

- **상태**: proposed — **부분 구현(2026-10-15)**: 결정 1·2(Manager 주입)는 Manager #476으로 배포됐고
  (아래 "구현 현황"), 결정 4(T-374)는 PR `feat/track2-weather-odroid`에서 구현 중이다. 원래 순서
  "T-374 → 플립"은 지켜지지 않았다 — weather가 먼저 odroid로 옮겼다. accepted 조건은 '결과' 절 그대로.
- **날짜**: 2026-10-13 (구현 현황 갱신 2026-10-15)
- **결정자**: 사용자(소유자) + Claude (제안)
- **관련**: ADR-067(odroid 실행 환경 퇴역) **유지** — Pinvi 실행 노드는 그대로 N150이고
  odroid는 Pinvi가 REST로 부르는 피호출자의 호스트일 뿐이다, supersede 아님. ADR-068(유일 날씨
  소스)·ADR-073(보존 7일·가드 6일) 불변. 교차 저장소: Manager **ADR-58**(proposed, 호스트
  프로필·`hosts:`·R1~R7·배포 순서), weather 저장소 `deploy/n150.md`·`docs/integration-map.md`
  (Track 2 문서 PR), Map ADR-110·geo ADR-070·concierge ADR-50(같은 프로그램). Track 1(geo
  주소 갱신 대응: geo ADR-069·Map ADR-109)의 두 상호작용 — geo 이전 직후 Map·concierge 센서의
  전량 재계획·재지오코딩, 센서 ≤5분 LAN 폴링 — 은 Map·concierge 몫이며 Pinvi에는 센서가 없어
  영향 0이다; Pinvi 쪽 접점은 §열린 결정 1(geo base URL)뿐이다.
- **참조**: `docs/integrations/kor-travel-weather.md` §8(사실·표·T-374 사양), T-373·T-374·T-375,
  Manager `docs/prod-deployment.md`(플립 절차)·`docs/bindings.md` B-6(consumer origin 결박).
  **Manager 쪽 식별자 주의**: ADR-58·registry `hosts:`·`prod-deployment.md` 플립 절·B-6·T-MGR-01c/06·
  Prometheus federate는 전부 Track 2 **설계** 항목이라 Manager Track 2 문서 PR 머지 전에는 Manager
  main(2026-10-13 `094d397`: `bindings.md`는 B-1~B-4까지, registry에 `hosts:` 없음, tasks에 T-MGR-*
  없음)에 **없다** — 아래에서는 반복하지 않는다.

### 컨텍스트

Track 2 프로그램(소유자 지시 2026-10-13)은 geo·weather·transport를 n150에서 odroid
(192.168.1.13)로 옮긴다. 포트·URL·이름은 n150과 같고 호스트만 `.14 → .13`이다. Pinvi는
옮기지 않는다 — `kor-travel-weather`를 REST로 부르는 소비자로서 영향만 받는다.

사실(worktree head 97f2baf2; Manager origin/main@094d397 compose 기준):

1. **호출 경로가 둘인데 값의 자리가 다르다.** ETL code-server는 Manager compose 리터럴
   `PINVI_KOR_TRAVEL_WEATHER_BASE_URL: http://127.0.0.1:14101`(`:2134`)을 받는다
   (`apps/etl/pinvi/etl/definitions.py:66-68`). **pinvi-api는 아무것도 받지 않는다** — Manager
   `pinvi-api` 블록(`:1935-2010`)에 그 변수가 없어 코드 기본값 `http://localhost:14101`
   (`apps/api/app/core/config.py:903`)로 trip view 날씨·단건 카드·resolver·Admin weather-values·
   지도 마커를 부른다(`clients/kor_travel_weather.py:649-660`, lifespan `:663-682`). 오늘은
   loopback이라 우연히 맞다. 저장소 안 세 번째 loopback 소비자는 live-mutating e2e의 weather
   프록시(`apps/web/e2e/trip-feature-resolution-live-mutating.live.ts:509-513`, upstream 호스트
   `127.0.0.1` 리터럴 + 포트 변수만)다 — 운영 경로가 아니라 T-375로 분리(`kor-travel-weather.md`
   §8.1).
2. **4단계 조회의 `KorTravelWeatherError`는 삼켜져 빈 날씨가 된다**
   (`services/trip_weather_batch.py:206`, `services/weather_card.py:89`; §3.5의 `unavailable`
   설계). 그래서 1의 누락은 weather 플립 뒤 오류 없이 "날씨 없음"으로만 보인다 — 조용한 회귀.
3. **장애 의미가 바뀐다.** 같은 호스트에서는 피호출자 다운이 RST라 ≈0.6 s(3회 시도+backoff)에
   드러나지만 odroid 전원·링크 장애는 SYN 타임아웃까지 간다. client는 `httpx.AsyncClient(timeout=10.0)`
   한 값(`clients/kor_travel_weather.py:651-653`, connect 미분리) + 3회 재시도(`:480-501`) = 호출당
   ≈30.6 s. **location 캐시 적중**이면 trip view는 view 예산 10 s(`trip_view_builder.py:46,280`;
   `trip_weather_batch.py:191`)에 잘려 `unavailable`, 단건 카드는 ≈30.6 s 뒤 빈 카드다. **캐시
   미스**(새 POI·좌표 변경)면 resolver 호출이 예산·try 밖이라(`trip_weather_batch.py:151-157`;
   `weather_card.py:119-121`; `weather_location_resolver.py:74-82`는 `NotFound`만 잡음) POI당
   ≈30.6 s 순차 블록 뒤 `KorTravelWeatherUnavailable`이 catch-all 500(`main.py:117`)으로 떨어진다
   — 상세 표는 `kor-travel-weather.md` §8.3.
4. 공개 read 무인증(`config.py:898-899`), 보존 7일·가드 6일(ADR-073)은 호스트와 무관하다.

### 구현 현황 (2026-10-15 — 사실 갱신, 아래 컨텍스트·결정 본문은 2026-10-13 작성 그대로)

- **weather 이전 완료**: `kor-travel-weather`는 odroid `192.168.1.13`에서 돈다. **포트는 14101이 아니라
  `12201`이다**(소유자가 포트 체계를 통일 — 2026-10-13 본문의 "포트·URL·이름 동일"은 포트에 대해서는 더
  맞지 않는다). n150의 옛 `14101` 리스너는 없다. weather 저장소 standalone compose(개발)는 여전히
  `14101`이라 Pinvi 코드 기본값 `localhost:14101`은 개발용으로 맞다.
- **결정 1·2 실현**: Manager #476(T-MGR-06i, merged)이 `PINVI_KOR_TRAVEL_WEATHER_BASE_URL` 기본값
  `http://192.168.1.13:12201`을 `pinvi-dagster-code-server`**와** `pinvi-api` 두 블록에 주입한다(compose
  `${PINVI_KOR_TRAVEL_WEATHER_BASE_URL:-…}` 형식 — 값의 정본은 Manager). `.env` 재정의의 validate 거부
  (B-6)는 이 ADR이 확인하지 않았다 — Manager 쪽 사실로 둔다.
- **열린 결정 1 해소**: geo도 같은 PR에서 `PINVI_KOR_TRAVEL_GEO_BASE_URL`(`http://192.168.1.13:12501`)·
  `PINVI_KOR_TRAVEL_GEO_API_KEY`가 `pinvi-api` 블록에 주입된다; 키 정책은 ADR-075(geo 전용 키, VWorld
  fallback 없음 — ADR-048 대체).
- **배포 검증**: 핀 PinVi `44d8ecc8` 배포에서 D1/D2 통과, pinvi-api → weather `/health` 200, geo reverse
  정상(2026-10-15 운영자 확인). 이 배포에는 T-374가 **없다** — odroid 전원·링크 장애 시 §'결과'의 지연·
  캐시 미스 500이 지금 운영에 열려 있다. 그래서 T-374를 다음 배포에 싣는다.
- **결정 3(게이트)·전원 off drill**: 기록 없음(미수행). T-374 배포 뒤 §8.2-3대로 한다.
- 코드 정리: T-373(`.env.example`·`runbooks/etl.md` 서술), T-374(결정 4), T-375(e2e 프록시 upstream 호스트
  변수) — 한 PR(`feat/track2-weather-odroid`).

### 결정

1. **운영 base URL의 정본은 Manager registry `hosts:`+`host:`(Manager ADR-58 R1/R2)이며, Pinvi
   두 블록이 받는 값은 그로부터 파생된 커밋 compose 기본값이다.** root `.env` 재정의가 registry와
   다르면 Manager `targets validate`가 거부하도록 **예정**이다(T-MGR-01c 산출물, `bindings.md` B-6 —
   **계획·미구현**, 오늘 validate는 그 불일치를 보지 않는다) — `.env`는 값의 두 번째 자리가 아니다.
   Pinvi 코드 기본값 `localhost:14101`(`config.py:903`)과 `.env.example:204`는 **개발용으로
   유지**하고, Pinvi 저장소에 `192.168.1.13` 리터럴을 박지 않는다.
   `.env.example:201-203`의 "N150 고정 포트" 주석은 "포트 14101 불변·호스트는 Manager registry"로
   고친다(T-373). **2026-10-15 대체**: "포트 14101 불변"은 틀렸다 — 운영 포트는 `12201`이다(위
   "구현 현황"). T-373은 주석을 "운영 값은 Manager compose 기본값(`192.168.1.13:12201`), `localhost:14101`은
   개발용"으로 고쳤다; 코드 기본값·리터럴 금지 원칙은 그대로다.
2. **Pinvi 요구: pinvi-api 블록도 ETL과 같은 변수 이름 `PINVI_KOR_TRAVEL_WEATHER_BASE_URL`을
   받는다.** 형식·기본값·결박은 Manager 소유(ADR-58 R2, T-MGR-01c, `bindings.md` B-6). Pinvi는
   변수 이름을 바꾸지 않는다.
3. **전환 게이트는 효과로 검사한다**: n150 weather-api stop 상태에서 ETL 보존 지평 가드 1 run
   SUCCESS + trip view weather card `found` ≥ 1 + odroid access log peer `192.168.1.14`. "HTTP
   200"만으로 통과시키지 않는다. 선행 조건·순서는 `kor-travel-weather.md` §8.2.
4. **connect 분리 + resolver 예외 투영 + 짧은 회로차단**(T-374, 코드 — **플립 전에 머지·배포**,
   설계 §13 "(PNV) → OPS"; 단위·통합 수용은 mock이라 의존 없음). 결정은 셋이고 수치·키
   이름·수용 기준의 정본은 `kor-travel-weather.md` §8.3 "대응" 한 곳이다(여기 복제하지 않는다):
   (a) pinvi-api weather client의 connect timeout을 read와 분리한다. (b) resolver 단계의
   `Unavailable`은 호출자가 `unavailable`(trip view, `no_data` 아님)·빈 카드(단건)로 투영한다 —
   500 금지. (c) 짧은 회로차단은 `found`를 지어내지 않고 `unavailable`을 더 빨리 낸다; 기본값은
   모듈 상수(env 노출 없음), ETL 제외. 수용 테스트 전제는 SYN을 버리는 호스트(지연
   `ConnectTimeout` mock)다 — RST 호스트는 변경 전에도 초록이라 검사가 아니다. live 수용(trip view
   p95 < 3 s)은 플립 뒤 **odroid 전원 off drill**(§8.2-3; weather-api `stop`은 RST라 검사가 아니다).
5. **인증은 추가하지 않는다.** 공개 read 무인증은 이미 공개 인터넷 상태라 별도 과제로 둔다.
   Map 핀 bump·M05 pair 회전과 무관하다(계약 파일 불변).

### 결과

- 긍정: 값의 자리가 한 곳(Manager registry → compose 파생물)이라 호스트가 또 바뀌어도 Pinvi
  변경은 0이다. 플립 뒤 "날씨가 조용히 빈다"를 게이트 3이 잡는다.
- 부정: T-374 없이 플립하면 odroid 장애 시 캐시 적중 trip view ≈10 s·단건 ≈30 s 지연, **캐시 미스면
  N×30.6 s 뒤 500**이다(500은 오늘 RST에서도 나는 기존 결함 — 호스트 이동이 지연만 키운다). 그래서
  T-374를 플립 전에 넣는다; 플립 뒤에만 의미 있는 것은 live drill(전원 off)뿐이다.
- 이 ADR이 accepted가 되는 조건: T-374 머지·배포 + Manager T-MGR-01c 머지 + 게이트 3 통과 기록 +
  전원 off drill 기록.

### 열린 결정(소유자)

1. **Pinvi → `kor-travel-geo` base URL도 같은 공백이다.** `pinvi_kor_travel_geo_base_url`
   (`config.py:894`, 기본 `localhost:12501`; `clients/kor_travel_geo.py:195-206`; `api/v1/search.py:110`)
   는 Manager `pinvi-api` 블록에 주입되지 않는다(compose에 `PINVI_KOR_TRAVEL_GEO_*` 0건) —
   Manager ADR-58 consumer origin 목록(B-6)에 없는 행. geo 플립 전에 T-MGR-01c 범위에 넣을지
   (추천), 별도 T로 할지. 또 loopback 면제 소멸로 `key=PINVI_VWORLD_API_KEY`(ADR-048)가 실제로
   대조된다 — geo 키 정책(geo ADR-070)의 소비자에 Pinvi를 포함할 것.
2. 결정 4(c)의 회로차단 기본값(§8.3: 3회·30 s·공유)을 바꿀지(바꾸면 그때 settings로 승격),
   geo client에도 같은 connect 분리를 적용할지(추천: 적용, T-374에 포함), ETL
   `KorTravelWeatherResource`에도 `connect_timeout` 필드를 둘지(설계 T-PNV-02 범위 밖 — 하루
   1회라 효과가 작아 선택).
3. weather 장애 알람을 Pinvi 쪽에 둘지(지금은 ETL 가드 하루 1회뿐) — Manager Prometheus
   federate의 `up`에 맡기는 것을 추천(Pinvi 변경 0).

### 후속

- 문서: `docs/integrations/kor-travel-weather.md` §8(이 PR). `.env.example` 주석은 T-373.
- 코드: T-374(`apps/api/app/core/config.py:903-905`, `apps/api/app/clients/kor_travel_weather.py`,
  `services/trip_weather_batch.py`, `services/weather_card.py`, `.env.example` 새 키 줄;
  `apps/etl/pinvi/etl/resources.py`는 열린 결정 2). T-375(live-mutating e2e 프록시 upstream 호스트
  변수 + `docs/runbooks/live-mutating-e2e.md`).
- 순서(값·절차는 복제하지 않고 포인터만): **T-374 머지·배포**(의존 없음) → odroid 초기화(Manager
  ADR-58 §11.1/T-OPS-01 — 2026-10-13 현재 NTP 드롭인·compose v2/buildx·방화벽·fstab bind·swapfile
  **미완**) → Manager T-MGR-01c(pinvi-api 블록 변수) → weather 플립 PR(T-MGR-06) → odroid `ensure
weather`(6b) → n150 `ensure pinvi`(7) → 게이트 3(§8.2-2) → 전원 off drill(§8.2-3).

## ADR-075: kor-travel-geo 공개 API key는 geo가 발급한 전용 key이며 VWorld key로 fallback하지 않는다 (ADR-048 대체)

- **상태**: accepted
- **날짜**: 2026-10-14
- **결정자**: 사용자(소유자, "pinvi geo 연동해") + Claude
- **관련**: ADR-048(superseded), ADR-043(모바일 VWorld token), ADR-074(odroid 전환)

### 배경

ADR-048은 geo v2 `key`를 서버 VWorld key와 같은 값으로 쓰고 geo의 `KTG_VWORLD_API_KEY`도 같은 값으로
두기로 했다. 그러나 kor-travel-geo는 `ops.public_api_keys`에 활성 key가 하나라도 있으면 그 표의 key만
받고, `KTG_VWORLD_API_KEY`는 그 표가 비었을 때의 기본값이다(`kortravelgeo/api/public_api_key.py`).
운영 geo에는 Map용 발급 key가 있어 VWorld key는 거부된다. ADR-048 후속 조건("geo가 DB 생성 key만
허용하면 재검토")이 사실상 충족된 상태였다. 동시에 VWorld key는 모바일(`/mobile/vworld/token`)·
브라우저(`NEXT_PUBLIC_VWORLD_API_KEY`)에 노출되므로, geo에 등록하면 geo가 사실상 공개된다.

### 결정

1. Pinvi는 geo가 발급한 전용 key `PINVI_KOR_TRAVEL_GEO_API_KEY`(SecretStr)를 geo `key`로 보낸다.
2. VWorld key로 fallback하지 않는다. 미설정(빈 문자열 포함)이면 geo 호출은 `KorTravelGeoUnavailable`(503 degrade).
3. geo key가 VWorld key와 같으면 기동 검증이 거부한다. geo key는 Map trust-boundary credential 집합에도 들어가
   cache target role token과의 재사용을 막는다.
4. 운영 주입은 Manager compose(pinvi-api 블록)와 저장소 `infra/docker-compose.app.yml` 둘 다 명시 전달한다.
   key 발급·hash 저장·폐기는 kor-travel-geo가 소유한다(Pinvi는 저장하지 않음).

### 결과

- 2026-10-14 odroid geo에서 label `pinvi-api` key를 발급해 n150 Manager root `.env`에 저장했다.
- geo 쪽 `KTG_VWORLD_API_KEY`를 Pinvi key와 맞출 필요가 없어졌다.

## ADR-076: 지도 교통 정보(transport) 레이어는 kor-travel-map REST로만 읽고, 레이어별로 강등한다

- **상태**: accepted (구현 PR, 운영 활성화는 Manager 배선 뒤)
- **날짜**: 2026-10-23
- **결정자**: 사용자(소유자, Map ADR-114 "PinVi는 transport·weather를 Map REST로만", 범위 "화면까지") + Claude
- **관련**: kor-travel-map ADR-114, ADR-026(Map OpenAPI 계약), ADR-068(weather는 별도 — 이번 범위 밖), ADR-005(transport-only client)
- **설계·리뷰**: `docs/execplan/map-transport-integration.md`(적대 설계 리뷰 1회 반영 §7)

### 결정

1. 주유소·휴게소(유가 포함)·고속도로 돌발·공항은 Map `/v1/service/transport/*`(service token)로만 읽는다. kor-travel-transport를
   직접 부르지 않는다. client는 `app/clients/kor_travel_map_transport.py`로 따로 두되 `KorTravelMapClient`의 연결·토큰·로깅·엄격한
   JSON 해석을 공유한다. 재시도는 0회(503 `NOT_LOADED`는 결정적), 409는 cursor 세대 만료, 401/403은 `UPSTREAM_AUTH`.
2. PinVi 표면은 `/transport/status`·`/transport/markers-in-bounds`(로그인 필요, **5xx 없음** — 레이어별 `ok|unavailable|disabled`)와
   상세 4종·주유소 가격 추이(404/503을 그대로 낸다)다. Map 원문 오류는 넘기지 않고 enum reason만 노출한다.
3. transport `feature_id`(`make_feature_id`)는 POI·feature 상세가 쓰는 Map PG feature UUID와 다른 이름공간이다 — POI 추가·
   `/features/{id}`로 흘려보내지 않는다(상세는 전용 대화상자).
4. `PINVI_KOR_TRAVEL_MAP_TRANSPORT_ENABLED`(기본 false)가 꺼져 있으면 Map을 부르지 않고 클라이언트는 컨트롤을 숨긴다. 비로그인
   공유 여행 화면은 켜지 않는다.
5. 신선도는 Map `age_seconds` + 응답 이후 경과로 세고(기기 시계 무관), 오래됨은 Map `stale`만 따른다.

### 결과

- 운영에서 켜려면 Manager pinvi-api 블록에 `PINVI_KOR_TRAVEL_MAP_SERVICE_TOKEN`(Map `KOR_TRAVEL_MAP_API_SERVICE_TOKEN`과 같은 값)과
  플래그를 넘겨야 한다 — 지금 운영 pinvi-api에는 Map service token이 없다.
- 서버 캐시는 두지 않는다(Map이 Valkey에서 읽고, 캐시는 신선도 문구를 거짓으로 만든다). weather의 Map 경유 전환은 Map 2단계 뒤 별도.

### 보강 D6 (2026-11-27) — 장소 layer와 겹치지 않는다, 표시는 transport 공개 화면을 따른다

- 소유자 요청: "주유소"·"교통 돌발" 토글을 끄면 그 항목이 일반 장소 마커·주변 목록에도 없어야 하고, 켜면 한 번만 보여야 한다.
  Map PG에 남은 주유소 장소(카테고리 `0602` 계층)·krex 교통 notice(`99000000`+`roadblock`)를 `/features/in-bounds`·
  `/features/nearby`가 **서버에서** 뺀다(`app/services/transport_place_overlap.py`). Map에는 제외 필터가 없어 PinVi가 거른다.
  주유소 계층을 `category`로 명시한 요청, 통합 검색, 여행 장소(POI)는 거르지 않는다(사용자의 명시적 선택). Map 서버 클러스터 개수는
  이 항목을 포함한다 — 정확히 하려면 Map in-bounds에 제외 필터가 필요하다(후속). 거른 몫은 Map에 여유분을 더 청해 채운다.
- 여행 지도의 transport 레이어는 여행 장소 반경(주유소 10 km)만 그리므로, 화면 안이라도 반경 밖 주유소는 이제 보이지 않는다
  (전에는 일반 장소 마커로 보였다). 여행 지도는 여행 장소 주변을 보는 화면이라 의도한 결과로 받아들인다. 탐색 지도도 transport 조회
  상한(웹 200·모바일 100)을 넘는 밀집 화면에서는 상한 밖 주유소가 보이지 않는다(상한 문구 "일부만 표시 — 확대하세요"가 알린다).
- 주유소·교통 돌발 상세와 지도 마커는 kor-travel-transport 공개 유가 화면과 같은 정보·모양으로 그린다(규칙은 `docs/api/transport.md`
  "표시 규칙"). 취급하지 않는 유종은 그리지 않는다. 원천이 주지 않는 값(품질인증 등)은 만들지 않는다.

## ADR-077: weather 관측·예보는 kor-travel-map weather 상태 표면으로 읽는다(플래그), 특보만 kor-travel-weather 직접

- **상태**: accepted (구현 PR, 플래그 기본 off — 운영 활성화는 Map weather 적재·Manager 배선 뒤)
- **날짜**: 2026-10-24
- **결정자**: 사용자(소유자, Map ADR-114 "PinVi는 transport·weather를 Map REST로만" — 이행 순서 4) + Claude
- **관련**: kor-travel-map ADR-114 W0~W8(weather 2단계, Map #1367), ADR-068(weather 소스 이관), ADR-074(weather 호스트·회로차단),
  ADR-076(transport — 같은 client·강등 관례)
- **설계 정본**: `docs/integrations/kor-travel-weather.md` §9

### 결정

1. `PINVI_KOR_TRAVEL_MAP_WEATHER_ENABLED`(기본 false)가 켜지면 단건 weather 카드(`GET /features/{id}/weather`)·trip view
   weather·지도 weather marker(`GET /weather/markers-in-bounds`)의 관측·예보를 Map `/v1/service/weather/*`(service token)로 읽는다.
   꺼져 있으면 지금처럼 kor-travel-weather를 직접 부르고 **Map weather 표면은 부르지 않는다**.
   **2026-11-05 #675 보완**: Admin weather-values도 같은 설정을 따른다. 비공개 좌표는 admin 상세로 얻고, Map 상태에 없는 원천 dataset_key는 null로 보존한다. 직접 경로 고정 예외는 해제한다.
2. 경로별 Map route: 위치 해석 = `GET /nearest`(20 → 50 → 100 km, 해석이 쓰는 부분을 명시) + `GET /locations?near=`, 카드·trip =
   `POST /locations/batch`(해석이 저장한 source 위치 전체, 50곳씩 청크), marker = `GET /locations`(영역 + `include_current=true`).
   위치 집합은 직접 `/resolve`와 같은 규칙(가장 가까운 측정소 + `max(5 km, d + 5 km)` 안의 측정소 아닌 위치 — 측정소는 weather
   location_id 접두어 `airkorea-`·`khoa-`·`krex-`·`krforest-`(산악기상·산림 미세먼지 포함)로 가린다 — Map·weather export에 측정소 표시가 없다)에 `/nearest`의 부분별 source를 더한 **상위 집합**이다. 캐시 표 `weather_location_links`는 같지만 두
   경로는 **서로의 행을 쓰지 않는다**(Map 행은 `measurement_point.resolved_via = "kor_travel_map"` 표식 — migration 없음) — 플래그를
   바꾸면 행마다 한 번 다시 해석한다. 재해석: 좌표 변경·7일 TTL, 핵심 부분(관측·초단기·단기) 실패는 `stale`이되 15분 동안은 stale 값을
   그대로 쓴다. trip view는 미스만 동시성 4로 해석한다. 쓰기는 upsert.
3. **공개 응답 셰입은 바꾸지 않는다.** Map 묶음을 kor-travel-weather 평탄 행과 같은 축(`MapWeatherValue`, `WeatherFact` 구조 타입)으로
   펴서 기존 provider 우선순위 dedupe·안전 KMA metric key 정규화·`WeatherMetric` 투영을 그대로 태운다. `external` 예보 묶음은
   `short`로(weather가 외부 provider 예보를 `short`로 저장한다), 단위·이름은 weather provider 고정 표(KMA·KHOA·외부 provider
   metric별, `WIND_SPEED`는 provider별)로 채우고 표에 없는 provider의 풍속 예보만 버린다. 지난 trip 일자와 오늘의 끝난 구간은 세 구간
   요약을 `forecast_style="daily_summary"`·`SLOT_*` key 행으로 편다(직접 경로의 과거 timeline 대신 — 셰입은 같고 값의 style이
   하나 늘어난다; web `TripWeatherSummary`가 "시간대별" 묶음으로 보인다). `vs_previous_day`는 해석 모델이 Map 값 그대로 보존한다
   (공개 응답에는 아직 싣지 않는다).
4. 강등은 부분별이다: 못 읽은 부분은 행이 없을 뿐 나머지로 카드를 채우고, trip은 직접 경로의 "location 실패" 규칙(값이 있으면
   `found`, 없으면 `unavailable`, 전부 확인됐을 때만 `no_data`)을 그대로 쓴다. Map 자체 장애는 카드 = 빈 카드(500 없음), trip =
   `unavailable`, marker = 직접 경로와 같은 503 `WEATHER_SERVICE_UNAVAILABLE`(관측 데이터셋을 못 읽었을 때도 503, 빈 목록 아님).
   service token이 없으면 카드도 직접 경로의 client 없음과 같은 503이고, 플래그 on + token 없음은 설정 검사가 기동을 거부한다.
   빠른 실패: 호출 read 3초·connect 1초, 카드·marker 요청 예산 5초, 회로차단(연속 3번 → 30초 열림, `NOT_LOADED`는 세지 않음).
5. 특보는 Map에 없다(Map ADR-114 W7 범위 밖) — 켜도 kor-travel-weather `/markers`의 `alerts`만 직접 읽어 합친다. weather client가
   없거나 실패하면 특보 없이 진행한다.
6. client는 `app/clients/kor_travel_map_weather.py`(transport와 같은 관례 — 재시도 0, 401/403 `UPSTREAM_AUTH`, 409 cursor 만료,
   token 없으면 Map 미호출), 계약 게이트는 `tests/unit/test_kor_travel_map_weather_contract.py`(query exact 핀·배치 본문·소비 필드·
   닫힌 어휘·fixture schema 대조).

### 결과

- 운영에서 켜려면 ① Map weather Dagster job·schedule 7개 활성화(기본 STOPPED, Map ADR-114 W8)와 적재 확인(`GET /v1/service/weather/status`)
  ② Manager pinvi-api 블록에 `PINVI_KOR_TRAVEL_MAP_WEATHER_ENABLED` 배선(service token은 ADR-076 때 이미 배선됨) ③ 플래그 on.
- Map 핵심 데이터셋(관측·초단기·단기)이 오래 `not_loaded`면 해석 행이 stale로 남아 feature마다 15분에 한 번 다시 해석한다(반경
  최대 셋 + 목록 + upsert) — 폭주는 아니지만 일곱 schedule을 함께 켠다. 반경 안에 위치가 없는 feature는 행을 쓰지 않아 요청마다 다시 묻는다.
- 단건 카드는 `asof`=오늘이어도 그날의 지난 예보 시각을 잃는다(Map이 `from`을 지금으로 당긴다) — 관측만 남는다.
- 플래그를 켜도 kor-travel-weather 의존은 특보와 Admin weather-values로 남는다(Map ADR-114 이행 순서 4의 "직접 호출 제거"는 특보
  경로가 Map에 생긴 뒤).

## ADR-078 — 30일 여행 휴지통과 보존 첨부의 쿼터·객체 정리

상태: 수락 (2026-11-05, #667). 사용자가 휴지통 30일 뒤 영구 삭제와 파일 GC까지 확정했다.

### 결정

1. 여행은 삭제 후 30일 미만에만 복원한다. 기한이 지났거나 purge_started_at이 기록되면 복원할 수 없다. 실제 영구 정리는 관리자 보존 콘솔에서 명시적으로 실행하며, 이 변경에서 운영 schedule을 새로 켜지 않는다.
2. 첨부는 부모의 활성 여부와 무관하게 purged_at 전까지 업로더·여행 총량에 포함한다. 복원은 이미 과금한 참조를 노출하므로 추가 용량으로 검사하지 않는다. 일자 hard delete 전에 보존 참조를 삭제 여행 첨부로 옮긴다. 복사/합치기/부분 복사는 실제 업로더와 대상 여행 총량을 잠금 안에서 검사한다.
3. 업로드 URL 발급부터 미등록 예약 용량을 과금한다. proxy PUT 시작 표식을 먼저 커밋하고 같은 키는 한 번만 사용한다. 실제 PUT 완료 기록이 없는 객체는 첨부로 등록할 수 없다. 예약→첨부 전환과 실패 rollback은 같은 트랜잭션이다. avatar/media_asset은 이 첨부 예약의 대상이 아니지만 proxy의 객체 정리 표식 검사는 적용한다.
4. 객체별 정렬된 advisory 잠금으로 새 참조·복사·PUT와 정리 시작을 직렬화한다. 영구 GC 표식의 커밋 뒤에만 객체를 삭제하며 같은 키의 재사용을 금지한다. 다른 활성/복원 가능한 참조가 보호하면 그 객체를 남기고 삭제 대상 참조만 정리한다.
5. 영속 lease·시도 횟수·안전한 오류 코드로 실패/중단을 재시도한다. 확인된 삭제 뒤에만 과금을 해제한다. versioning이 켜진 버킷은 정확히 같은 키의 과거 버전과 삭제 표식까지 제거한다. 인접 prefix 키는 건드리지 않는다.
6. 실제 PUT 작업의 취소는 thread 종료까지 회수한다. 프로세스 종료/완료 기록 유실은 예약에 남기고 만료 및 시작 후 30분의 보호 기간 뒤 정리한다. 이미 삭제된 영구 키도 1시간 뒤 실행부터 다시 확인·삭제한다. 30분은 작업 정착을 기다리는 정책이며 모든 네트워크 지연의 엄밀한 상한이나 정확히 한 번 처리·순간 물리 저장량의 보장은 아니다. 재확인은 관리자가 정리를 실행할 때 진행된다.
7. 신고 hide/takedown은 moderation_hold로 복원 가능 파일을 보존하고 계속 과금한다. appeal/review/reject만으로 보존을 해제하지 않는다. restore만 보존을 해제한다 — 최상위 부모의 삭제/만료도 hold 파일을 지우지 않는다(2026-11-06 소유자 결정으로 변경, 이전에는 부모 삭제/만료가 hold보다 우선했다). 확정 takedown은 증거로 180일(설정 가능) 보존하며 그동안 용량에서 제외하고, 기간이 지나고 열린 신고가 없으면 자동 삭제한다(2026-11-07 소유자 결정). 0103은 조치 이력에서 보수적으로 보존을 역산하며 단순 actioned_at을 hide로 추측하지 않는다.
8. 상태 조회는 admin/operator/cpo, 정리 실행은 admin/cpo만 허용한다. 실행 사유·정확한 문구·확인창과 요청/완료 감사 기록을 둔다. 한 실행은 새 여행20개·후보 객체 묶음·삭제20개와 재확인2개로 제한한다. HTTP/저장소 실패와 여행 잠금 충돌은 안전한 코드로 안내하며 재시도한다.

### 한계와 운영 경계

역사적으로 예약/첨부 기록이 없는 객체를 추측해 삭제하지 않는다. 기존 관리자 RustFS force 삭제는 명시적인 특권 우회이며 자동 GC의 참조 보존·확인 후 과금 해제 보장 밖이다. native presigned PUT을 직접 발급하는 신뢰된 내부 helper/과거 외부 capability도 새 첨부 HTTP의 일회성 proxy 보장과 같다고 주장하지 않는다.

앱이 소유하는 app 테이블과 신규 0103 migration으로 처리한다. 봉인된 0100/0101은 수정하지 않으며 M05 지원 revision·runtime ACL repair를 같이 확장한다. 실제 운영 적용·최종 운영 검증은 Claude Code가 담당한다.

버전 삭제의 근거: [S3 DeleteObject](https://docs.aws.amazon.com/AmazonS3/latest/API/API_DeleteObject.html), [ListObjectVersions](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectVersions.html).

## ADR-079: 관리자 공통 Radix UI와 모바일 NativeWind5 RC·Tailwind4 통일

- 상태: accepted (2026-11-11 사용자 명시 승인)

관리자 표와 overlay는 common VirtualTable/shadcn Radix를 사용하고 공급 산출물·exact 버전·lock 해시를 CI에서 검사한다. 모바일의 NativeWind4/Tailwind3 구성은 NativeWind5.0.0-rc.1/engine3.1.0-rc.1 및 웹/common과 같은 Tailwind/PostCSS4.3.5로 대체한다. 기존 웹 preset은 토큰 정본으로 유지하고 모바일용 Tailwind4 CSS를 생성한다. RC의 실기기 검증 한계는 별도 기록한다. 인증·세션 정책은 바꾸지 않는다. [공통 UI 기록](reports/common-unification-20261111.md), [모바일 이관](reports/mobile-nativewind5-20261111.md).

## ADR-080: 장소 출처 이미지 — 공공누리 제0유형 표시, 제2·4유형은 비상업 동안 표시(설정), 모든 유형 크롭 금지

- 상태: accepted (2026-11-29 소유자 결정 — 원문 "상용서비스 예정없고, 0유형 허용")
- 대체: `source_introduction._SHOW_KOGL_TYPE0_IMAGES`·`_SHOW_NONCOMMERCIAL_ONLY_IMAGES`(둘 다 `False` 상수, #809·T-VISITOR-INFO ②④)

### 배경

장소 상세의 출처 소개(Map `visitor_info`, Map ADR-126)는 이미지마다 공공누리 유형을 준다. PinVi는 지금까지 제1·3유형만
보였다 — 제2·4유형(상업적 이용금지)은 PinVi가 상업 서비스인지 소유자가 판단하기 전까지, 제0유형(2026-01-28 문체부 개편으로
신설된 자유이용 — 출처표시 의무 없음·상업·변경 허용)은 원천 표기 근거를 확인하기 전까지 빼 두었다.

### 결정

1. **PinVi는 상업 서비스가 아니다**(현재 상용화 예정 없음). 그래서 제2·4유형 이미지를 보인다. 이 판단은 설정
   `PINVI_KOGL_NONCOMMERCIAL_IMAGES_ENABLED`(기본 `true` = 이 결정값)로 둔다 — 상수가 아니라 env인 까닭은 상용화할 때
   코드 수정·재검토 PR 없이 운영 env만 내려 바로 숨길 수 있게 하려는 것이다.
2. **제0유형 이미지를 보인다**(설정 없이 늘). 상업 이용도 허용하는 유형이라 상용화 여부와 무관하다. 유형 링크는
   `https://www.kogl.or.kr/info/licenseType0.do`(2026-11-29 응답 200, 제목 "제 0유형: 자유 이용").
3. **모든 표시 지점은 출처 이미지를 크롭·필터·오버레이 없이 원본 비율로만 그린다**(`@pinvi/domain` `SOURCE_IMAGE_FIT =
'contain'`, 유형 불문). 제4유형 약관의 변경금지("저작물을 변경하거나 2차적 저작물 등으로 작성할 수 없습니다")에
   `object-fit: cover` 크롭(일부만 잘라 보임)·색 필터·이미지 위 글자/배지 합성이 해당할 소지가 있고, 제0유형 약관도 "일부를
   잘라 이용한 사진저작물"을 저작인격권 침해 예로 든다. 유형별로 갈라 그리는 것보다 하나로 `contain`이 단순하고 실수가
   없다. 표시 크기 축소(브라우저·OS가 원본을 작게 그림)는 원본을 바꾸지 않으므로 허용하고, 서버·원천 썸네일 사본은 쓰지
   않는다(원본 `url`만). 이미지마다 공공누리 유형 링크, 표시 지점마다 출처 줄을 붙인다 — 제0유형은 출처 표시 의무가 없지만
   같은 모양으로 붙인다. 마커 팝업·목록 썸네일 같은 작은 표시 지점은 `introductionThumbnail()`(대표 이미지 + 출처 줄 + 그
   이미지의 유형 링크)을 쓴다.
4. 옛 평면 키 경로(`detail.facility_info.license`, Map이 `visitor_info`를 주지 않을 때)도 같은 정책이다 — Map이 원천 코드
   그대로 싣는 `Type0`·`Type2`·`Type4`를 읽고 같은 판정(`kogl_type_shown`)을 거친다.

### 재검토 조건

- **PinVi를 상용화하면(광고·유료 기능·제휴 수익·유료 API 등 어떤 형태든) 제2·4유형을 다시 숨긴다** — 운영 env
  `PINVI_KOGL_NONCOMMERCIAL_IMAGES_ENABLED=false`(Manager root `.env` + Manager compose의 PinVi API environment 배선)로
  내리고 API를 재생성한다. 상용화 결정 PR은 이 ADR을 `superseded`로 갱신한다. 이미 사용자 기기에 캐시된 화면은 다음 상세 조회부터
  빠진다(서버가 이미지를 저장·재배포하지 않는다).
- 공공누리 유형 체계가 다시 바뀌거나 원천(TourAPI 등)이 제0유형을 다른 코드로 내면 이 판정을 다시 본다.

### 결과

- 제0·2·4유형 TourAPI 이미지가 장소 상세(웹 지도 상세 카드·여행 `PlaceInfoPanel`·모바일 `PlaceSheet`)에 보인다.
- 한계: #809 내부 모바일 빌드는 이미지 `kogl_type`이 1·3 밖이면 상세 카드 검증이 실패한다(`docs/api/pois.md`). 공개
  출시본이 없어 받아들인다.
- Map 쪽: 관광지(`visitkorea_attractions`)는 `Type1~4`를 `visitor_info`에 담고, 축제(`visitkorea`)는 `Type1·3`만 담는다.
  제0유형·축제 제2·4유형을 PinVi가 보려면 Map 매핑이 필요하다(Map PR #1578).

## ADR-081: 공공누리 유형 미확인 국가유산 이미지는 내부 테스트 단계에서만, 별도 목록·출처·변경 없이 보인다

- 상태: accepted (2026-11-29 소유자 결정 — 원문 "테스트용이니 이미지까지 담아"), **내부 테스트 단계 한정**
- 관계: Map ADR-126 개정(2026-11-29) — Map `visitor_info.unverified_images`의 소비. ADR-080(공공누리 0·2·4유형 표시)과
  독립이다(이 ADR은 유형을 **모르는** 이미지다).

국가유산청 이미지 API의 이용 조건 코드(`imageNuri` — `A/F`·`B/F`·`C/F`·`D/F`)가 어떤 공공누리 유형인지 확인되지 않았다.
그래도 내부 테스트 동안 국가유산 장소 사진을 보인다. 상세 카드 `introduction`에 `images`(유형 확인)와 **따로**
`unverified_images[]`(`url`·`alt`·`attribution`·`notice`·`source_license_code`·`no_derivatives=true`)를 둔다 — 섞으면
`images`를 읽는 화면(옛 앱 포함)이 유형 확인된 사진으로 그리므로, 모르는 클라이언트는 새 필드를 무시해 그리지 않게
한다. 허용 원천은 `krheritage`, 호스트는 `www.khs.go.kr` https(정확 일치)다(원천 `http://www.khs.go.kr/…`는 같은 경로 https로 올린다 —
https 200, http는 https로 302). 출처는 PinVi 고정 "국가유산청, www.khs.go.kr"을 이미지마다 붙이고 "공공누리 유형 확인
중(내부 테스트용)"을 함께 적는다. 조건을 모르므로 가장 엄격하게(공공누리 제4유형처럼) 다룬다 — 크롭·필터·오버레이 없이
원본 비율(`object-contain`/`resizeMode="contain"`)로만, 캡션은 이미지 밖, 공공누리 링크 없음. Map 값이 변경·상업 허용을
주장하면 모순이라 그 이미지를 뺀다.

설정 `PINVI_UNVERIFIED_HERITAGE_IMAGES_ENABLED`(기본 true, compose 전달)로 끈다 — 끄면 그 이미지만 상세에서 빠지고
소개문·확인된 이미지는 그대로다. **정식 공개 전 국가유산청 질의(① `imageNuri` 코드표 ② 원본 URL 직접 표시 허용)
회신으로 재검토한다. 회신 전에 정식 공개하면 이 설정과 Map `KOR_TRAVEL_MAP_ALLOW_UNVERIFIED_HERITAGE_IMAGES`를 false로
내린다.** 회신이 공공누리 유형을 주면 Map이 그 이미지를 `images`(유형 확인)로 옮기고 이 목록은 빈다. 개인정보 처리방침
§8에 국가유산청 이미지 서버(`www.khs.go.kr`, 이용자 기기 직접 요청)를 더했다.

그리는 규칙은 ADR-080의 "모든 표시 지점" 규칙(`@pinvi/domain` `SOURCE_IMAGE_FIT`)을 그대로 따른다. 지도 마커 팝업
(`apps/web/lib/featurePopupMedia.ts`, #820)은 공공누리 유형 확인 사진이 없을 때만 유형 미확인 첫 장을 쓴다
(`unverifiedIntroductionThumbnail`) — 사진 곁에 출처 줄("출처: 국가유산청, www.khs.go.kr")과 "공공누리 유형 확인 중" 안내를
말줄임 없이 붙이고 공공누리 링크는 없다. 서버 설정이 꺼지면 목록이 비어 팝업에도 사진이 없다.
Map은 이미지 호스트를 제한하지 않고 원천 URL을 그대로 내므로 호스트 허용(정확 일치 `www.khs.go.kr`, https 올림)은 PinVi 서버와
화면이 이중으로 한다. 계약: Map user·admin OpenAPI 재vendor와 `_CONSUMED_FIELD_CONTRACTS`(`PlaceVisitorInfo.unverified_images`·
`UnverifiedPlaceImage`) 추가가 **필요하다** — Map 머지 → PinVi 재vendor → pair 회전 순서로, 다른 Map PR들과 한 회차로 묶는다
(T-VISITOR-INFO ⑤).

## ADR-082: 장소 상세의 위키백과 소개 — 원천 소개를 덮지 않는 보조 칸, 보여 준 판 출처·발췌 표시, fail-closed, kill switch

- 상태: proposed (2026-11-29, 내부 테스트 단계 — 소유자 요청 "장소 상세 정보 원천에 위키백과를 추가", 비상업. Map ADR-131와
  함께 정식 공개 전 재검토: 매칭 정확도 표본 감사·라이선스 표시 점검 뒤 accepted 또는 철회). 2026-11-30 적대 리뷰 2인 반영.
- 관계: Map ADR-131·ADR-133(`visitor_info_supplements` — `source` 판별 union, Map PR #1587)의 소비. ADR-080(공공누리
  이미지)·ADR-081·Map ADR-126(`visitor_info`)을 바꾸지 않는다.

### 배경

Map은 관광 소개 원천이 primary인 장소에 한국어 위키백과 문서 도입부(평문 원문, 8,000 코드포인트 상한)를 매칭 규칙
(`wikipedia-match-v1`, 모호하면 담지 않음)으로 붙여 공개 상세 `visitor_info_supplements`로 낸다. 본문 라이선스는 CC BY-SA 4.0
(저작자 표시·동일조건변경허락)이고 공공누리가 아니다. 원천 소개문(`visitor_info.description`)이 없는 장소가 많다.

### 결정

1. **투영** — detail-card `PlaceDetailCard.introduction_supplements: list[IntroductionSupplement]`(기본 `[]`, 최대 1건, place만).
   Map `visitor_info_supplements` 항목은 `source`로 갈리는 판별 union이다(Map ADR-133 뒤 모양):
   - `source="wikipedia"` — `language`·`title`·`source_url`(문서 최신판)·`revision_id`·`revision_url`(보여 주는 판 `?oldid=`)·
     `revision_timestamp`·`wikidata_id`·`attribution`·`license`(`TextContentLicense`)·`description`·`truncated_fields`·`retrieved_at`.
   - `source="provider"` — `{"visitor_info": PlaceVisitorInfo}`, 대표가 아닌 provider(공공누리) 원천의 방문 안내(Map ADR-133
     결정 3). **Map이 아직 채우지 않는다**(Map 후속 T-SECONDARY-VISITOR-INFO). PinVi는 이 항목을 알아보고 **지금은 건너뛴다**
     — 표시 설계는 Map이 채우기 시작할 때의 후속(T-WIKIPEDIA ⑤)이다. 모르는 `source`도 건너뛴다.
   Map PR이 머지 전이라 vendored Map OpenAPI 스냅샷(`apps/api/tests/contract/`)은 이 PR에서 다시 vendor하지 않는다. 그래서
   PinVi는 Map 모양을 typed로 묶지 않고 **항목마다** 필요한 키만 관용 있게 읽는다 — 한 항목이 어긋나면 그 항목만 버리고
   목록 전체를 버리지 않는다(필드가 없으면 빈 목록). 위키백과는 첫 유효 1건만 보인다. Map 머지 뒤 스냅샷 재vendor와
   `_SCHEMA_FIELDS` 고정은 후속 PR이다(T-WIKIPEDIA ①). `revision_id`·`revision_timestamp`·`wikidata_id`·`retrieved_at`은
   화면에 쓰지 않아 싣지 않는다(판 식별은 `revision_url`이 한다).
2. **fail-closed** — `source == "wikipedia"`, `language == "ko"`, `license.kind == "cc_by_sa_4_0"`이고 조건 값 4개가 모두
   `true`, 문서 링크가 `https://ko.wikipedia.org/…`, **판 링크가 같은 호스트이면서 `oldid`(양의 정수 — `revision_id`가 오면 그와
   같은 값)를 가진 영구 링크**, 제목·출처 문구·본문이 비지 않을 때만 싣는다. 모르는 원천·라이선스 종류(열린 enum)는 버린다.
   라이선스 이름·링크는 PinVi가 고정한다(`CC BY-SA 4.0`, creativecommons.org `deed.ko`). 본문은 소개문과 같은 평문 정리
   (알려진 태그·제어 문자만)만 하고, 8,000자(유니코드 코드포인트 — Map과 같은 셈)를 넘으면 자르지 않고 뺀다(자르는 곳은
   Map 하나 — `truncated_fields`로 전달). 화면(`@pinvi/domain` `cardWikipedia`)도 같은 원천·라이선스·링크 규칙으로 한 번 더 거른다.
3. **표시 규칙(Map ADR-131와 같음)** — 원천 소개문이 있으면 그것이 소개이고 위키백과는 섞지 않는 별도 `위키백과`
   칸(지도 상세 카드: 이용 안내 뒤 구역, 여행 패널·모바일 시트: `소개` 뒤 항목 — 패널 항목 버튼은 다른 항목과 같은 아이콘
   전용 규칙). 원천 소개문이 없으면 위키백과를 소개 자리에 둔다(원천 이미지가 있으면 그 아래). 어느 쪽이든 제목
   **`위키백과 · 도입부 발췌`**를 붙여(웹 `h3`, 모바일 `accessibilityRole="header"`) 원천 소개와 구분하고 문서 전체가 아닌
   발췌임을 보이며, 다른 글과 한 문단으로 합치지 않는다.
4. **CC BY-SA 의무** — 본문과 함께 출처와 라이선스 링크를 늘 보인다. 출처 링크는 **보여 준 판**(`revision_url`, `?oldid=`)으로
   건다(최신판 `source_url`은 지금 보이는 글과 다를 수 있다). 링크 글자는 Map `attribution` 그대로다 — `위키백과 '<제목>'
   문서 도입부 발췌(평문) · CC BY-SA 4.0`으로 변경 표시(발췌·평문)가 들어 있다. 잘린 본문의 `위키백과에서 전체 읽기`만 문서
   최신판(`source_url`)으로 보낸다. 공공누리 표시를 붙이지 않는다. 위키백과 이미지는 없다(Map 범위 밖, 파일별 라이선스).
5. **클라이언트 스키마** — zod `IntroductionSupplementSchema`의 `description`·`title`·`attribution` 상한은 UTF-16 단위가 아니라
   **코드포인트**로 센다(Map·서버의 Python `len`과 같다 — 보조 평면 문자가 든 정상 8,000자를 버리지 않게).
   `introduction_supplements`는 항목마다 따로 검증해 어긋난 항목만 버린다(목록 상한 3건·기본 `[]`는 그대로).
6. **kill switch** — `PINVI_WIKIPEDIA_ENABLED`(기본 `true` — 내부 테스트 단계 결정값). false면 Map이 보내도 상세 카드에서
   통째로 뺀다(코드 수정 없이 env만). `infra/docker-compose.app.yml`·`.env.example`에는 배선했지만 **운영(Manager compose)의
   pinvi-api `environment`에는 아직 없다 — kor-travel-docker-manager 짝 PR로 배선해야** root `.env`로 끌 수 있다(배선 전에는
   코드 기본값 true로만 돈다). Map 쪽 `KOR_TRAVEL_MAP_WIKIPEDIA_ENABLED`(Map api와 Map Dagster code-server 둘 다)는 Map 응답·
   적재에서 빼는 별도 스위치로, 같은 Manager 배선 대상이다.

### 재검토 조건

- 정식 공개 전: Map 매칭 표본 감사 결과와 라이선스 표시(출처·판 링크·발췌 표시·동일조건)를 다시 본다. 오매칭이 보이면 먼저
  kill switch.
- Map이 `source="provider"` 보조 안내를 채우기 시작하면 표시 위치·출처·공공누리 규칙(ADR-080/081)을 정해 이 ADR을 갱신한다.
- PinVi 상용화는 이 결정을 바꾸지 않는다(CC BY-SA 4.0은 상업 이용 허용) — 단, 위키백과 본문을 고쳐 싣거나 다른 글과
  합치는 기능을 만들면 동일조건(SA) 의무를 다시 본다.

### 결과

- 원천 소개문이 없는 장소에 소개가 생긴다. 원천 소개가 있는 장소는 원천 소개를 그대로 두고 위키백과를 따로 보인다.
- 서버가 위키백과를 직접 부르지 않는다(Map이 받아 둔 판을 읽는다). 이용자 기기도 본문을 받으려고 외부 서버에 요청하지
  않는다 — 링크를 누를 때만 위키백과·Creative Commons로 간다(개인정보처리방침 외부 직접 요청 목록에 더할 것 없음).

## ADR-083: 개인정보 보존기한 파기 — 탈퇴 회원 콘텐츠·기록별 기간·승인 후 예약 실행·로그 가림

- 상태: accepted (2026-11-30 소유자 결정 — "권장대로 진행". 네이버·카카오 로그인은 "지금은 쓰지 않는다". #720 실패
  초대 메일 7통은 재발송하지 않는다). 같은 날 적대 리뷰 2인 반영(안전장치 강화).
- 근거 문서: `docs/compliance/pipa.md` §9.2, 처리방침 draft-0.3, `docs/runbooks/retention-execution.md`

### 배경

처리방침 draft-0.2(#819)는 코드와 운영이 약속을 못 지키는 곳을 `[공개 전 확정]`으로 드러냈다. 파기는 dry-run 점검만 하고
실행은 관리자 수동이었고, 탈퇴 회원이 소유한 여행·첨부가 남았으며, 메일 발송 기록·위치 확인자료 아카이브·동의/권리 요청
기록에는 보존 기한이 없었다. API 로그에는 수신 이메일 원문, 접근 기록에는 클라이언트 IP 원문이 찍혔다.

### 결정

1. **파기는 운영자 승인 뒤 매일 자동**이다. 되돌릴 수 없는 삭제라 배포 기본값은 꺼짐이다.
   - `PINVI_RETENTION_EXECUTE_ENABLED`(관리자·예약 실행 공통 kill switch)·`PINVI_RETENTION_AUTO_EXECUTE_ENABLED`(예약 실행)
     둘 다 기본 false. Manager compose가 env로 배선한다.
   - 예약 worker(`retention_scheduler`, API lifespan)는 KST 04:45 뒤 하루 한 번 돈다. **승인 기록이 없으면 dry-run 영수증만**
     남긴다(후보 건수·처리 범위). 관리자가 가장 최근 예약 dry-run을 승인하면(`POST /admin/retention/runs/{id}/approve`,
     감사 `retention.schedule_approve`) 그 승인 **24시간 뒤부터** 실제로 지운다. 복원·복제 DB라도 승인 행이 없으면 지우지 않는다.
     예약 실행의 감사 행위자는 승인자다.
   - 하루 한 번: `retention_runs.trigger='schedule'` + `schedule_date` 부분 unique. 막힌 날도 실패 영수증을 남긴다.
     `executing`으로 6시간 넘게 굳은 영수증은 다음 실행이 `failed`(`STALE_EXECUTING`)로 정리한다. 파기 트랜잭션은
     `lock_timeout = 5s`.
   - Dagster `pinvi_pii_retention`(KST 05:30)이 마지막 예약 영수증을 감시한다: `failed`면 실패, 예약을 켠 배포에서 영수증이
     없거나 2일 넘게 멈추면 실패(run failure 알림).
   - Dagster에 실행을 두지 않은 이유: 파기 SQL·RustFS 삭제의 정본이 API에 있고, 내부 경계·공유 비밀이 비면 조용히 아무것도
     지우지 않는다.
2. **탈퇴 회원 여행**(유예 30일 뒤, PII 익명화와 같은 트랜잭션):
   - 가입을 마친 동반자가 한 명이라도 있으면 **지우지 않고 넘긴다**. 순위: 활성 계정 → 역할(`co_owner` > `editor` > `viewer`)
     → 먼저 합류. 다시 쓸 수 있는 `disabled`·`pending_profile`·`pending_verification` 계정도 후보(활성 후보가 없을 때만),
     탈퇴 신청 중인 계정은 아니다. 새 소유자의 동반자 행은 지우고, 탈퇴자가 만든 공유 링크는 폐기한다. 새 소유자에게 메일
     (활성·수신 가능일 때, 폐기한 링크·대기 초대 수 안내), 실시간 이벤트(`trip.member_changed`/`owner_transferred`), 이전마다
     감사 기록(`retention.trip_owner_transferred`).
   - 동반자가 없는 진짜 단독 여행만 휴지통(`deleted_at = now`) — 휴지통 30일이 그대로 적용된다(30일 뒤 휴지통 정리가 지움).
   - 남의 여행 기여분: 동반자 행 삭제, 댓글 작성자 NULL, 공유 링크 폐기. 장소·첨부는 그 여행에 남는다.
   - 텔레그램 알림 대상은 **탈퇴 신청 즉시** 비활성·채팅 ID 삭제(표지 값), MCP 토큰은 유예 뒤 폐기.
3. **기간**: 메일 발송 기록은 마지막 발송·전달 시각 + 30일(`updated_at` 아님 — 토큰 제거 UPDATE가 밀지 않게). DSR 결과 통지
   메일은 그 DSR이 있는 동안 보존. 인증·재설정 메일의 토큰 링크는 발송 직후 지운다(그 메일은 재발송 불가 409 — 설정을 고친
   뒤 일괄 재발송할 수 없다). 동의·철회 이력은 그 동의가 다음 이벤트로 끝난 뒤 3년(탈퇴자는 탈퇴 신청 + 3년), DSR은 종결 + 3년.
4. **위치 확인자료**: 6개월에 아카이브로 옮긴 뒤 같은 실행에서 `occurred_at`이 6개월 지난 행**만** 지운다. 체인이 끊기지 않게
   지운 행 중 바로 다음 행이 남는 행과 마지막 행의 `log_id`·`content_hash`만 `location_access_log_purge_anchor`에 남긴다.
   아카이브 DELETE는 GUC `app.retention_location_archive_purge_allowed`가 켜지고 그 행이 6개월 지났을 때만 트리거가 연다.
   GUC는 앱 역할이 켤 수 있어 보호 수준은 앱 역할 DELETE 권한과 같다(실수 방지). SECURITY DEFINER 함수로 좁히는 안은 M05
   봉인 토폴로지(definer 함수 열거)에 영향을 줘 보류했다. bridge precheck는 active head의 **체인상 직전 행**과 비교한다.
   현행 위치정보법 제16조 제2항(2025-10-01 시행본)은 기간 문구가 없다 — 6개월 근거는 시행령·고시 포함 변호사 검토.
5. **로그**: 수신 이메일 `a***@domain`, uvicorn 접근·WebSocket 연결 기록의 IP는 대역(IPv4 /24, IPv6 /48 — 주소로 읽히지 않으면
   고정 값). SQLAlchemy `hide_parameters=True`. 컨테이너 로그는 json-file 50 MB x 5 크기 순환이라 "90일"을 보장하지 못한다 —
   처리방침에 그대로 적고 시간 기준 삭제는 공개 전 과제로 남긴다.
6. **네이버·카카오 로그인은 쓰지 않는다**: `PINVI_{NAVER,KAKAO}_OAUTH_ENABLED`(기본 false)가 켜져야 열린다.
7. **0111 downgrade 금지**: 실제로 파기한 실행(`result.destroyed_total > 0`, 관리자·예약 모두)이나 위치 앵커 행이 생긴 DB에서는
   downgrade가 거부된다(forward-fix만).
8. **재리뷰(삭제 안전·운영 렌즈) 안전 게이트** (`app/services/retention_guard.py`):
   - 스냅샷 = 실제: dry-run 건수가 실제 파기 건수와 같다(위치는 원본+아카이브, 메일 토큰 링크 이중 계산 제거, 휴지통 자동 영구
     삭제 `trash_purge` 포함 — 이용자가 직접 버린 여행도). 스냅샷에 기간 파라미터(`params`)와 승인 지문(`app`)을 넣는다.
   - 기간 파라미터(`retention_params`): 각 기한 + 신고 증거 보존일(`pinvi_moderation_evidence_retention_days`, 휴지통 영구 삭제가
     이 기간 지난 신고 첨부만 지운다) + 토큰 링크 정리 지연(`EMAIL_TOKEN_LINK_GRACE`)(#826 운영 최종 재리뷰 후속).
   - 승인 지문(`app_fingerprint`): 이미지 revision이 아니라 **파기 코드 해시**(`logic_digest`) + **schema head**(이미지에 든
     Alembic head — 마이그레이션이 든 배포는 트리거·제약이 파기 동작을 바꿀 수 있어 승인을 푼다) + 수동 버전
     (`RETENTION_LOGIC_VERSION`) + 범주. 기동 때 한 번 미리 계산하고, 실패하면 로그만 남기고 기동은 계속한다(파기 경로는 다시
     계산하다 실패해 멈춘다). 해시 범위 `RETENTION_LOGIC_SOURCES`는 `record_retention`·`attachment_retention`(휴지통
     영구 삭제·RustFS 객체·신고 증거) 모듈 전체와 `execute_retention`(범위별 단계 순서)·`_collect_candidates`·PII/위치 SQL·
     `finalize_avatar_purge`, 예약 실행의 범위 목록·순서와 단계(`run_scheduled_retention`·`_execute`·첨부 정리), 파기 기준 시각
     계산(`build_pii_retention_summary`·`build_location_log_archive_summary`·요약 SQL·`_subtract_months`)과 그 상수
     (`PII_RETENTION_*_GRACE_DAYS`·`AUDIT_RETENTION_DAYS`·`LOCATION_LOG_ARCHIVE_RETENTION_MONTHS` — 대입문이라 값이 AST에 들어간다),
     `TOKEN_LINK_PAYLOAD_KEYS`·`TRASH_RETENTION_DAYS`다.
     - **방법**: 실행 중인 이미지가 그 소스를 `inspect.getsource`로 읽어 AST로 정규화(주석·docstring·서식·줄 위치·import 제거)한
       덤프를 SHA-256한다. 정규화 덕에 주석·문서만 고친 배포는 승인을 유지한다(오탐 줄이기). SQL 문자열 안의 `--` 주석은 SQL
       본문이라 남는다(보수적). 지울 대상·조건·순서를 바꾸는 코드 변경은 사람이 버전을 올리지 않아도 자동으로 승인을 푼다 —
       고정 해시 시험 + 수동 버전(이전 방식)은 "해시만 갱신"으로 동작 변경이 새는 길이 있었다.
     - **import와 같은 모듈 안 참조**: 모듈 전체 항목은 import를 정렬해 넣고, 이름 항목은 그 코드가 쓰는 import와 그 코드가 부르는
       같은 모듈의 최상위 함수·상수(전이 폐포)를 따라 넣는다 — import 출처·별칭 재지정, 범위에 적지 않은 도우미·상수(묶음 상한,
       유예일) 변경도 해시를 바꾼다(삭제 안전·운영 재리뷰, 실측 프로브로 확인). `rustfs_admin.delete_object`도 범위다.
     - 범위의 이름이 사라지면 `LookupError`, 소스를 읽지 못하면 예외 — dry-run·승인·실행이 멈춘다(fail-closed). Python 버전이
       바뀌면 AST 덤프가 달라질 수 있어 그 배포는 재승인이 필요하다(드물고 보수적).
     - `RETENTION_LOGIC_VERSION`은 범위 **밖**(모델 정의, 설정 기본값 등)에서 파기 동작이 바뀔 때 손으로 올린다.
   - 승인: KST 어제 이후의 가장 최근 예약 dry-run만, 기간·앱이 지금과 같고 두 스위치가 켜져 있을 때만. 무효화(`revoked`):
     스위치를 내린 채 기동, 예약 영수증 하루 넘게 공백, 기간·파기 코드·범주 변경, 범위 급증, 승인자 권한 상실, 관리자 해제
     (`POST /admin/retention/runs/{id}/revoke`, 감사 `retention.schedule_revoke`).
   - 범위 급증: 항목별 실행 시점 후보가 `max(2 x 승인 건수, 승인 건수 + 100)`을 넘으면 실행하지 않고 dry-run을 남겨 재승인을
     요구한다. 두 배는 승인한 백로그 대비 이상 증가를, +100은 하루 자연 유입(내부 테스트 규모 수십 건 이하)이 매일 재승인을
     부르지 않게 한다 — 둘 다 넘을 때만 급증이다.
   - 수동 실행: 24시간 안 같은 범위 관리자 dry-run `dry_run_id`와 `<확인 문구> <id 앞 8자리>`가 필요하고 같은 급증 비교를 한다.
   - 예약 실행은 `pii`·`location` 두 행으로 나눈다(위치 precheck가 막혀도 PII 법정 파기는 진행). unique는 `(schedule_date, scope)`.
   - 상속 후보가 탈퇴 유예 중이라 남은 동반자가 없는 여행은 보류(유예가 끝나 처리가 확정된 뒤 판단). 휴지통 이동은 status를
     바꾸지 않는다(runbook §4.4 복구 SQL).
   - stale `executing` 정리는 `pg_stat_activity`에 그 실행 세션이 없을 때만. 위치 앵커는 append-only 트리거.
   - Dagster(`pinvi.etl.retention_watch`)는 두 스위치가 켜져 있을 때만 판정한다. 승인이 유효하면 가장 최근 예약 날짜의 영수증을
     **범위마다** 보고(재리뷰 B1 — PII 실패가 같은 날 위치 성공에 가려지지 않게) 최근 `failed`에 그 뒤 같은 범위의 성공(관리자
     포함)이 없으면 실패. 승인과 상관없이 마지막 예약 영수증이 2일 넘게 없거나 하나도 없으면 실패(worker 멈춤 — 승인 전에도
     매일 dry-run을 남긴다). 승인이 없으면 dry-run만 3일 연속 쌓였을 때 실패(자동 무효화 뒤 방치). 최근 7일 자동
     무효화는 영수증마다 한 번 관리자 정보성 알림(system outbox). 실패는 `Failure(allow_retries=False)`로 재시도하지 않는다.
   - 접근 로그의 요청 경로·쿼리 이메일도 가린다. 보존기간 env는 의도적으로 배선하지 않는다(코드 기본값이 정본).

### 재검토 조건

- 변호사 검토에서 동의·DSR 3년, 확인자료 6개월의 근거가 달라지면 기본값을 바꾼다(설정값).
- 컨테이너 로그를 시간 기준으로 잘라야 하면 Manager 쪽 수단(journald + `MaxRetentionSec` 등)을 따로 결정한다.
- 비회원 초대 이메일(`trip_companions.invited_email`) 보존기한, off-box 백업 사본 30일 정리(Manager), `email_suppressions` 보존기한·
  처리방침 서술은 후속.
- 탈퇴 회원 여행을 편집자·보기 동행이 넘겨받는 처리는 변호사 검토와 §15 30일 사전 고지 대상이다(처리방침 표시).

### 결과

- 0111: `retention_runs.trigger`·`schedule_date`·`approved_by_user_id`·`approved_at`·`approval_revoked_*`(status `revoked`,
  CHECK·`(schedule_date, scope)` 부분 unique), `location_access_log_purge_anchor`(log_id PK, append-only),
  `audit_log_append_only()` 아카이브 파기 예외(GUC + 6개월 하한).
- 처리방침 draft-0.3.

## ADR-084: 데이터 출처·라이선스 고지 페이지와 이용약관 제3자 콘텐츠 조항

- 상태: accepted (2026-11-30, 적대 리뷰 권고 — ① 위키백과 CC BY-SA 4.0·공공누리 0~4유형 출처를 한곳에 모은 고지 ② 이용약관에
  "누구나 편집하는 위키백과 발췌이며 정확성을 보증하지 않음"). 법률 자문이 아니며 변호사 검토 마커를 남긴다. 2026-12-01 #829
  적대 리뷰 2건(라이선스·데이터 정확성 / 화면·접근성·시험) 반영 — 아래 "개정 2026-12-01".
- 관계: ADR-054(카카오·네이버 display-only·출처 표시), ADR-080(공공누리 0·2·4유형), ADR-081(국가유산 유형 미확인 사진),
  ADR-082(위키백과 보조 소개, PinVi #823), 처리방침 §8(이용자 기기가 외부 서버에 직접 요청).

### 배경

PinVi는 화면마다 출처를 붙인다 — 소개·이용 안내 아래 출처 줄, 사진마다 공공누리 유형 링크, 카카오·네이버 결과의 출처 배지,
날씨 값의 제공자, 지도 구석의 브이월드 표시. 그러나 화면에 장소마다 출처를 적지 않는 장소 기본 정보(인허가·표준데이터·
산림청·국립공원공단 등 Map이 모은 원천)는 출처를 밝히는 곳이 없었고, 원 라이선스의 조건(공공누리 유형별 금지 조건, CC
BY-SA의 동일조건)과 아직 확인되지 않은 이용 조건을 한곳에서 볼 수 없었다. 이용약관은 정확성 비보증 한 줄(정본 제5조 3항)만
있었고, 웹 게시본은 정본 10개 조를 5개로 줄인 요약본이라 조 번호부터 정본과 달랐다(리뷰가 말한 "제2조"는 그 요약본의 제2조 =
정본 제5조다).

### 결정

1. **고지 문서**: 정본 `docs/legal/data-sources.md`, 웹 `/legal/data-sources`(`LEGAL_DOCS`의 다섯째 문서 — 공개 colophon 링크와
   정적 경로가 목록에서 자동으로 따라온다). 동의를 받지 않는 게시 문서다(동의 type 없음).
2. **출처 항목 형식 고정**: `### 이름` 아래 여섯 줄 — 상태·제공기관·표시하는 정보·라이선스(유형과 조건)·표기 방법·원문(링크). 정본과
   웹(`apps/web/lib/legalDataSources.ts`)은 같은 존댓말 본문이라 요약·절·문단·참고 링크·출처 항목을 **글자까지** 대조한다
   (`apps/web/tests/legalDocsSync.test.ts` + 파서 `tests/legalMarkdown.ts`). 처리방침처럼 "절 제목만" 대조하면 출처 하나가 웹에서
   빠지거나 라이선스 문구가 갈라져도 잡지 못한다.
3. **고지는 화면 표시를 대신하지 않는다**: 사진별 공공누리 링크·소개별 출처 줄·위키백과 CC BY-SA 표시는 그대로 둔다. 고지는
   (a) 화면에 장소마다 적지 않는 원천의 출처, (b) 원 라이선스 조건, (c) 미확인 조건을 맡는다. 공공누리 제1유형의 "온라인에서
   가능하면 출처 웹사이트 링크"는 고지의 원문 링크로 보완한다.
4. **미확인은 숨기지 않고 표시한다**: 원 제공자 약관에서 확인하지 못한 이용 조건은 `[공개 전 확정: …]`으로 적는다(국가유산 설명문·
   사진, 표준데이터·인허가·산림청·국립공원공단·국립해양조사원·도로공사·오피넷·브이월드·국외 날씨 제공자·카카오/네이버 약관 원문,
   Map 전화번호 보강). 정식 공개 전에 확인하고, 확인되지 않은 출처는 공개 때 끈다(T-DATA-SOURCES). 공공데이터포털에서 확인한
   것만 단정한다 — TourAPI "이용허락범위 제한 없음"(사진은 유형별·기업 CI·BI 금지), 기상청 단기예보 제1유형, 에어코리아 제3유형.
5. **이용약관 draft-0.2**: 제2조에 "제3자 콘텐츠" 정의, **제6조 (제3자 콘텐츠)** 신설(① 무엇이 제3자 콘텐츠인지와 고지 위치
   ② 정확성·완전성·최신성 비보증 — 위키백과 발췌는 누구나 편집할 수 있는 문서라 사실과 다르거나 바뀌었을 수 있음, 날씨·교통·
   유가·영업시간은 현장 확인 ③ 권리는 원 권리자, 원 라이선스를 따르며 서비스 밖 재사용 시 그 조건을 지킴 ④ 출처 오류·권리 침해
   알림 시 수정·게시 중단). 그 뒤 조는 번호를 하나씩 미뤘다(제4조를 가리키는 코드·문서 참조는 그대로 유효). 제2항에
   「약관의 규제에 관한 법률」 제7조(면책조항의 금지) 검토 마커. 웹 게시본은 정본 11개 조 + 부칙 전부로 교체하고 조 제목·순서·버전·
   시행일을 시험으로 대조한다.
6. **재동의 판단 — 필요 없다**(#819·#826과 같은 방식): 문서 표시 버전(draft-0.2)은 동의 기록 버전(`ACCEPTED_CONSENT_VERSIONS =
   ("v1.0",)`, 프런트 `CONSENT_VERSION`)과 별개이고, 동의 게이트(`app/core/consent_deps.py`)는 버전을 거르지 않는다. 근거는 내부 테스트
   단계(정식 공개·시행일 전)라는 점이다 — 바뀐 내용이 모두 이용자에게 유리한 것은 아니다. 제6조 제2항의 면책과 제3항의 재사용
   조건은 이용자에게 불리하게 읽힐 수 있으므로, 시행일을 정한 뒤 이 조항을 바꾸면 제3조의 30일 사전 공지 대상이다. 정식 공개 때
   확정본으로 동의를 받는 일(동의 버전 상향)은 T-274다.
7. **목록 동기**: `docs/legal/README.md` 표의 웹 경로 목록 = `LEGAL_SLUGS`, 모든 웹 문서에 정본 파일이 있고 버전·시행일이 같다(시험).
   web CI 경로 필터를 `docs/legal/**`로 넓히고 aggregate 게이트에도 같은 접두를 넣었다(web.yml과 같은 집합 — 종전에는
   `privacy-policy.md`만 web.yml에 있고 게이트에는 없었다).
8. **새 출처를 화면에 붙이는 PR은 고지 정본과 웹 게시본에 항목을 함께 더한다**(위키백과 #823이 머지되면 상태를 "보여 주는 중"으로).

### 재검토 조건

- 원 제공자 약관·회신으로 `[공개 전 확정]`이 풀리면 항목을 고친다. 상용화하면(ADR-080) 공공누리 제2·4유형과 비상업 조건 출처(국외
  날씨 제공자 등)를 다시 본다.
- 출처가 많아져 고지가 길어지면 표시 지점별 묶음·목차나 접기를 검토한다(지금 28개 — 리뷰 A6).

### 개정 2026-12-01 — #829 적대 리뷰 반영

1. **상태의 기준은 Map 배포다**(결정 8 보강): 고지의 "보여 주는 중"은 PinVi 머지가 아니라 그 원천을 내보내는 Map 배포 시점을
   따른다. 2차 원천(관광사진 Map #1584, 고캠핑 #1585, 두루누비 #1586, 해수욕장 #1583, 도시공원·농어촌체험휴양마을 표준데이터 #1588)은
   PinVi(#829·#830)와 같은 2차 쌍 배포로 함께 나가므로 "보여 주는 중 — 2차 원천 배포(Map #…)부터"로 적는다. "보여 줄 예정" 절은
   없앴다(위키백과도 #823 머지·기본 켬으로 3절 — 리뷰 H-1/A2 차단).
2. **고지 ↔ 화면 대조 시험**(`apps/web/tests/dataSourcesCoverage.test.ts`): 화면이 실제로 붙이는 출처 문구 — 장소 정보 출처 이름표
   (`@pinvi/domain` `PLACE_DETAIL_SOURCE_LABELS`), 날씨 제공자(`lib/weatherProviderLabels`), 카카오·네이버 출처 표시와 교통 상세 출처
   줄(`lib/sourceAttributionLabels`), 지도 출처(`vworld-map-core` style attribution), 위키백과 제목(`WIKIPEDIA_EXCERPT_LABEL`) — 이 모두
   3절 어느 항목의 표기 방법에 따옴표로 적혀 있어야 한다. 정본과 웹이 **함께** 틀리면 통과하던 빈틈(위키백과 상태)을 막는다.
   그 밖의 절에는 출처 항목이 없어야 한다.
3. **빠진 원천을 넣었다**(리뷰 M-1): 철도역(KRIC, 교통 데이터 시스템 경유), 여객선 항구(공공데이터포털 국내선박운항정보), 공항(한국공항
   공사·인천국제공항공사 — 교통 상세 출처 줄의 "한국공항공사" 포함), kor-travel-concierge YouTube 장소 후보(이름·위치·분류만 — 영상
   정보는 PinVi 화면에 없음). 모두 Map place feature라 지도·검색에 보인다(PinVi in-bounds·검색은 원천으로 거르지 않는다).
4. **전화번호 보강을 사실대로**(리뷰 M-2/A4): Map `enrichment.apply_place_phone_enrichment`가 카카오·네이버·Google Places 결과로
   인허가 장소의 `detail.phones`를 갱신·저장하고, PinVi는 그 값을 출처 `kor_travel_map`("공공데이터(한국 여행 지도)")으로 장소 상세에
   보이고 여행 장소 영업 정보(`trip_poi_place_details`)에 저장한다. 고지에 "Google Places·카카오·네이버 전화번호 보강" 항목을 두고
   카카오·네이버 항목의 "저장하지 않는다"는 PinVi가 직접 조회한 결과로 좁혔다. 운영에서 보강이 도는지, 약관에 맞는지, 출처 오표기는
   `[공개 전 확정]` + 후속(T-DATA-SOURCES).
5. **이용약관 제10조 제2항**에 고의·중대한 과실 단서와 「약관의 규제에 관한 법률」 제7조 제1호 검토 마커(draft-0.2가 면책 대상을
   제3자 콘텐츠 전체로 넓혔다 — 리뷰 L-4). 동의 기록 버전이 늘 `v1.0`이라 어느 본문에 동의했는지 남지 않는 기존 결함(리뷰 L-5)은
   후속(T-DATA-SOURCES — T-274 때 버전과 본문 해시 대응).
6. **앱 안에서도 닿는다**(리뷰 A3): 로그인한 웹 앱의 설정 화면 아래에 "약관·정책" 목록(5문서, `lib/legalDocLinks.ts` — 본문 묶음을
   클라이언트로 끌어오지 않는 가벼운 목록)을 둔다. 모바일 앱은 법률 메뉴가 없고 웹 주소 설정도 없어 이번에 두지 않는다(후속).
7. 문구: "원문 그대로"를 "소개문·설명문은 요약·재작성하지 않음, 이름표·형식 정리 문구는 지도 데이터 시스템·PinVi가 만든 것"으로
   좁혔다(L-1). 기상청 라이선스에 포털 표기 "제3자 권리 포함 : 저작권 표시"(L-2). 링크 목록 `ul.list-none`에 `role="list"`(A5 —
   WebKit·VoiceOver가 목록 역할을 떨어뜨린다).
8. 리뷰 L-3(공공누리 제1유형 "가능하면 출처 웹사이트 링크"를 고지로 대신하는 것은 약하다)은 사진 곁 링크로 #830(ADR-085)이 맡았다.
   #830 머지(`52e2fcb5`) 뒤 rebase하며 고지의 표기 방법을 그 실제 문구로 확정했다 — 사진마다 `'저작물명'(작성자: …) · 출처:
   한국관광공사, 누리집↗ · 공공누리 유형↗`(누리집: 관광사진 = 포토코리아(콘텐츠랩으로 넘어감), TourAPI = 대한민국 구석구석), 마커
   팝업만 압축(기관명이 누리집 링크), 고캠핑 휴장 배지의 기준일("… 기준"), 해수욕장 "해수욕장 안내" 칸. 대조 시험이 `KTO_SOURCE_SITES`
   (표기 방법 문구 + 원문 링크)·`TEMPORARILY_CLOSED_LABEL`·`BEACH_GUIDE_TITLE`과 2차 원천 출처 이름표까지 본다. 2차 원천의 "보여 주는
   중" 근거는 2차 쌍 배포 하나다(Map #1583~#1588과 이 PinVi를 함께 배포).

### 결과

- 웹 `/legal/data-sources`(h1 > h2 절 > h3 출처, 외부 링크 새 창 `rel="noopener noreferrer"` + 낭독용 "(새 창)"), 공개 colophon과
  로그인한 앱의 설정 화면 "약관·정책"에 "데이터 출처·라이선스" 링크.
- 모바일 앱에는 법률 메뉴가 없어 링크를 두지 않았다(후속 T-DATA-SOURCES).
- 이용약관 draft-0.2(웹 게시본이 정본과 같은 조 구성).
## ADR-085: Map 2차 원천의 장소 안내 표시 — 관광사진(이미지마다 공공누리 출처표시)·고캠핑(휴장 배지)·해양수산부 해수욕장(안내 칸)

- 상태: proposed (2026-12-01, 내부 테스트 단계·비상업. Map #1583·#1584·#1585가 머지되고 PinVi가 Map 계약을 재vendor하면
  accepted. 번호는 출처·라이선스 고지 PR #829가 ADR-084를 예약해 085). 같은 날 적대 리뷰 2인 반영(결정 2·3·4·9·10).
- 관계: Map ADR-129(해수욕장 `visitor_info.beach`, #1583)·ADR-130(관광사진 결정 8·고캠핑 결정 10·11, #1584·#1585)의 소비.
  ADR-080(공공누리 0·2·4유형)·ADR-081(국가유산 유형 미확인 사진)·ADR-082(위키백과)를 바꾸지 않는다. 출처 고지(ADR-084)는
  #829가 맡는다 — 머지 순서는 이 PR(#830) 먼저, #829를 그 위로 rebase하며 고지 문서를 고친다(코디네이터 결정 2026-12-01).

### 배경

PinVi는 Map 상세 `visitor_info.source`가 모르는 값이면 안내 전체를 버리고(`IntroductionProvider` 4종), 유형 확인 이미지는
**원천별** 허용 호스트(TourAPI만 `*.visitkorea.or.kr`)로 걸렀다. Map 2차 원천을 배포해도 화면에 나오지 않는다:

- 관광사진(Map ADR-130 결정 8): 원천 안내가 없는 place는 `source="tourapi_photo_gallery"`(출처 "한국관광공사 관광사진 갤러리")로
  사진만 담고, 원천 안내가 있으면 그 원천 이미지 **뒤에** 사진을 잇는다 — 국가유산·박물관·휴양림 place에도 붙는다. 사진마다
  `license` = 공공누리 제1유형, `attribution` = "한국관광공사 (촬영자)", `caption` = 갤러리 제목, 호스트 `tong.visitkorea.or.kr`
  (갤러리 https `cms2/website/…`, TourAPI http `cms/resource/…`). PinVi는 이미지 출처를 소개 출처 "한국관광공사"로 고정해
  촬영자를 버렸고, 국가유산 등 place 뒤의 사진은 원천별 허용 호스트가 없어 버렸다.
- 고캠핑(Map ADR-130 결정 10·11): `source="gocamping"`(출처 "한국관광공사 고캠핑"), 이미지 없음, 휴장이면 `rest_days`가
  "현재 휴장"으로 시작하고 영업 상태는 `detail.facility_info.manage_status`("운영"·"휴장")다.
- 해양수산부 해수욕장(Map ADR-129): `source="mof_beach"`(출처 "해양수산부"), `visitor_info.beach` = `BeachProfile`(특징·폭 m·
  총연장 m·관련 사이트 이름/URL·비상연락처). Map이 "없음"·"미상"·"해당없음"·"해당 없음"과 0 이하·100 km 초과 폭/길이를 거르고,
  URL이 http(s)가 아니면 이름과 함께 뺀다.

**공공누리 제1유형 출처표시 근거(원문 확인 2026-12-01).**

- 공공데이터포털 15101914(관광사진 정보 서비스) 본문: 사진을 "공공누리 1유형의 콘텐츠"라 밝히고 촬영자를 응답 항목으로 줄 뿐,
  촬영자 표기를 따로 요구하는 문장은 없다. 사진 출처 누리집은 "포토코리아(phoko.visitkorea.or.kr)"라 적는다(지금은
  한국관광콘텐츠랩 `conlab.visitkorea.or.kr`로 넘겨준다).
- 공공누리 제1유형 약관(kogl.or.kr `licenseType1.do`): "출처 또는 저작권자를 표시", "온라인에서 출처 웹사이트에 대한
  하이퍼링크를 제공하는 것이 가능한 경우에는 링크를 제공하여야 합니다", 표시 예시 `'저작물명(작성자:OOO)'` + 기관명·홈페이지 주소.
- 문화체육관광부 저작권 안내(mcst.go.kr `copyrightGuide.jsp`): "모든 출처표시 유형은 출처(해당 공공기관명과 누리집(홈페이지)
  URL, **저작물 작성자의 성명이 표시된 경우에는 그 성명도 포함**)는 반드시 표시".
- 그래서 사진마다 저작물명·작성자·기관명·출처 누리집 링크를 함께 보인다(결정 2). 포토코리아 이용 안내 화면은 자바스크립트라
  읽지 못했다 — 정식 공개 전 확인 항목(T-NEW-SOURCES ③).

### 결정

1. **원천 3종을 아는 원천으로** — `IntroductionProvider`(Pydantic)·`IntroductionProviderSchema`(zod)·`@pinvi/domain`
   `KNOWN_PROVIDERS`에 `tourapi_photo_gallery`·`gocamping`·`mof_beach`. 출처 문구는 PinVi가 고정한다(`SOURCE_ATTRIBUTION`:
   "한국관광공사 관광사진 갤러리"·"한국관광공사 고캠핑"·"해양수산부", 장소 영업 정보 출처 라벨도 같다). 두루누비 등 아직 모르는
   원천은 종전대로 버린다.
2. **이미지마다 공공누리 출처표시** — `SourceImage`에 `title`(저작물명 = 원천 이미지 이름, 관광사진은 갤러리 제목)·`author`(작성자 =
   촬영자)·`attribution`(출처 기관, 지금은 "한국관광공사"뿐). 서버는 Map `license.attribution`이 "한국관광공사" 또는
   "한국관광공사 (촬영자)"(공백 없는 꼴 포함)일 때만 받아 기관명을 고정하고 촬영자만 원문(제어·서식 문자 제거·공백 접기, 200자
   상한 = 필드 상한)으로 살린다. 꼴이 다르거나 없으면 그 이미지를 뺀다(fail-closed). 원천이 이름을 주지 않으면 저작물명을 지어내지
   않는다(대체 텍스트만 장소명).
   - 화면(`@pinvi/domain` `imageCredit`)은 약관 예시와 문체부 안내 꼴로 사진 밖에 붙인다:
     `'근정전'(작성자: 김지호) · 출처: 한국관광공사, 포토코리아↗ · 공공누리 제1유형: 출처표시↗`. 누리집 링크는 원본 파일이 아니라
     원 출처 페이지(관광사진 `cms2/website` → 포토코리아 `https://phoko.visitkorea.or.kr/`, 그 밖의 TourAPI 사진 → 대한민국
     구석구석 `https://korean.visitkorea.or.kr/`, 한국관광공사 누리집)이고 새 창 `noopener noreferrer`다. 기존 TourAPI 사진에도
     같은 규칙이다(#809부터 빠져 있던 누리집 링크·저작물명 — 리뷰 M-1).
   - 화면도 서버와 같은 꼴만 받는다(리뷰 B3): 출처 기관이 "한국관광공사"가 아니면 그리지 않는다. 이 필드들이 없던 서버·캐시
     응답이면 TourAPI 장소만 한국관광공사로 보고, 다른 원천의 출처 없는 사진은 그리지 않는다.
   - 소개 블록 아래 출처 줄(`출처: {소개 출처} · 기준일`)은 **소개문의 출처**라 소개문이 있을 때만 붙인다 — 관광사진만 보일 때
     "국가유산청"이 사진의 출처로 읽히지 않게.
   - 마커 팝업은 사진 곁에 그 사진의 출처표시, 소개문 아래에는 소개 출처가 사진 출처와 다르거나 기준일이 있을 때만 소개 출처를
     따로 붙인다(같고 기준일도 없으면 한 줄). 팝업은 좁아(옛 팝업 크기대 유지) 기관명 자체를 누리집 링크로 건다 — 누리집 이름은
     링크의 툴팁·낭독 이름(`한국관광공사(포토코리아, 새 창)`)이고, 저작물명·작성자·공공누리 유형 링크는 그대로다(`ImageCredit compact`).
3. **유형 확인 이미지 호스트는 원천이 아니라 이미지 출처로, 정확 일치·엄격한 파싱** — 허용 호스트는 실측 이미지 호스트
   `tong.visitkorea.or.kr` **하나**(정확 일치, 리뷰 L-4 — Map `gallery_match._TOURAPI_IMAGE_HOSTS`와 같고 `python-visitkorea-api`
   fixture의 이미지 URL도 모두 이 호스트다). 아는 원천이면 원천과 상관없이 받는다. 파싱 규칙(서버 `_https_image_url`, 화면
   `isStrictHttpsImageUrl` — 리뷰 B1·B2):
   - URL 전체가 출력 가능한 ASCII이고 백슬래시가 없어야 한다 — Python `urlsplit`과 브라우저 WHATWG가 다른 호스트를 보는 입력
     (`https://evil.com\.visitkorea.or.kr/`·탭·제어 문자·전각/비 ASCII·폭 없는 공백)을 파싱하기 전에 거부한다.
   - 권한부는 `호스트[:포트]`뿐 — 계정·퍼센트 인코딩(`%5c`·`%2f`)·IPv6 괄호를 거부하고 호스트를 소문자로 정규화해 비교한다.
   - 서버는 scheme 기본 포트(http 80·https 443)만 받고 돌려주는 URL에는 포트를 쓰지 않는다. http는 종전 정책대로 같은 주소
     https로 올린다(TourAPI `cms/resource`). 화면은 https·포트 없는 꼴만 받는다(서버가 그렇게 보낸다).
   - 리뷰 재현 사례(`probe_url.py`·`probe_url.mjs`)를 서버(`test_image_host_is_kto_image_server_only`)·화면
     (`sourceIntroduction.test.ts`) 단위 시험과 e2e로 고정했다. 국가유산 유형 미확인 이미지(`www.khs.go.kr`)도 같은 파서를 쓴다.
   - 개인정보처리방침 §8은 이미 `*.visitkorea.or.kr`(예: `tong.visitkorea.or.kr`)을 적어 고칠 것이 없다(허용 범위가 좁아졌다).
   - 공공누리 유형 스위치와 일관: 관광사진은 제1유형이라 `PINVI_KOGL_NONCOMMERCIAL_IMAGES_ENABLED`(제2·4유형만 거름)와 상관없이
     보인다. 같은 장소의 제2·4유형 TourAPI 사진은 스위치를 따른다(유형 판정 `image_license_type` 하나).
4. **고캠핑 휴장 배지** — `PlaceDetailCard.operating_status: "operating" | "temporarily_closed" | null`과 기준일
   `operating_status_as_of`(Map 상세 `updated_at`의 KST 날짜 — Map이 그 상태를 기록한 날). 고캠핑 place(`facility_info.
   gocamping_content_id` 또는 고캠핑 방문 안내)일 때만 읽는다(리뷰 B5 — 다른 원천이 같은 키를 써도 해석하지 않는다):
   `manage_status`가 "운영"·"휴장"이면 그것(정본), 없으면 휴무 줄이 "현재 휴장"으로 시작할 때 휴장. 화면은
   `temporarily_closed`일 때만 "현재 휴장 · 2026-11-21 기준" 배지(아이콘+글자 — 색만으로 전하지 않는다)를 **지도 마커 팝업**(리뷰
   C1)·지도 상세 카드 분류 옆·여행 장소 정보 패널 요약·모바일 장소 시트 요약에 붙인다. 기간·사유는 이용 안내 휴무 줄 원문이다.
   - "현재"는 Map 수집 시점의 원천 값이라 기준일을 곁에 둔다(리뷰 C3). Map 적재는 값이 바뀐 행만 다시 쓰므로 이 날은 실제보다
     이를 수는 있어도 늦지는 않다.
   - **저장값에는 "현재 휴장"을 두지 않는다**(리뷰 M-3): 여행 장소 영업 정보(`trip_poi_place_details`, 만료 없음)에 저장하는
     고캠핑 휴무 줄에서 "현재 휴장" 시점 문장을 떼고 휴장기간 같은 날짜 원문만 남긴다(`strip_temporarily_closed`). 지금 휴장인지는
     실시간 상세 카드 배지가 맡는다.
   - 고캠핑 홈페이지(`facility_info.homepage_url`)도 상세 카드 홈페이지로 읽는다.
5. **해수욕장 안내 칸** — `VisitGuide.beach: BeachGuide | null`(`source == "mof_beach"`일 때만 읽는다 — 다른 원천이 실으면 출처가
   틀린다). PinVi도 한 번 더 거른다:
   - 자리표시는 서버·화면 같은 규칙(`_PLACEHOLDER_RE`·`PLACEHOLDER_RE`)으로 넓게 — "없음"·"미상"·"미정"·"해당(사항) 없음"·
     "정보/자료/내용 없음"·"확인 불가"·"-"·"..."·"N/A"·"null" 등과 그 뒤 괄호 덧붙임("없음(문의 바람)")까지(리뷰 L-3).
   - 0 이하·100 km 초과·숫자가 아닌 폭/길이는 "모름". 0.05 m 미만은 "0m"로 반올림하지 않고 "0.1m 미만"으로 적는다.
   - 링크는 `http://`·`https://`로 시작하고 계정·공백·백슬래시·제어 문자·잘못된 포트·호스트 없음이 아닐 때만(이름도 함께 뺀다,
     https로 올리지 않음 — 원천 사이트 상당수가 http). 링크 글자는 원천 이름(없으면 호스트)이고 이름과 목적지가 다를 수 있어
     목적지 호스트를 곁에 함께 보인다.
   - 비상연락처는 원문 그대로, 국내 전화번호 꼴만 `tel:` 링크 — 지역번호(02·0[3-6][1-5])·이동통신(01[016-9])·070·050·080으로
     시작하는 9~11자리와 하이픈이 있는 대표번호(15xx·16xx·18xx). "1999 2000" 같은 우연한 숫자열은 링크가 아니다(리뷰 L-3).
   - 칸마다 따로 거르고 남는 것이 없으면 칸(과 그것뿐인 이용 안내)이 없다.
6. **관용 파싱(#823 패턴)** — 모르는 필드는 버리고(zod object 기본), 블록 안 목록(이미지·유형 미확인 이미지·요금·무장애)은 **항목마다**
   검증해 어긋난 항목만 버린다(목록이 배열이 아니면 그 블록만 null). 해수욕장 칸은 칸마다 `.catch(null)`, 칸 모양이 깨지면 칸만
   null. `operating_status`는 문자열로 받고 화면이 아는 값만 쓴다. 새 필드(`title`·`author`·`images_omitted`·
   `operating_status_as_of`)는 선택 필드다(없던 서버·캐시 응답).
7. **Map 계약 재vendor는 이 PR에서 하지 않는다** — Map 2차 PR이 모두 머지된 뒤 따로(T-NEW-SOURCES ①). 그때까지 PinVi는
   `visitor_info` dict를 관용 있게 읽는다. 지금 vendored 스냅샷에 있는 `ContentLicense.attribution`만 소비 필드 계약에 더했다.
8. **표준데이터 공원·마을(Map #1588)은 PinVi 처리가 없다** — 방문 안내를 만들지 않고(Map ADR-132 결정 6), 홈페이지는 typed
   `urls.homepage`(이미 읽는다), 공원구분·면적·시설·체험 프로그램은 `detail.facility_info` 평면 키라 상세 카드가 싣지 않는다(원본
   detail dict를 노출하지 않는다). Map이 typed로 옮기면(`T-STD-TYPED-DETAIL`) 그때 본다.
9. **10장 상한 안에서 관광사진 몫 3장 보장 + "사진 N장 더 있음"** — Map은 원천 사진(TourAPI 최대 20장) 뒤에 관광사진(장소당 최대
   5장)을 잇는다. 앞에서 10장을 자르면 TourAPI 사진이 많은 대표 관광지에서 촬영자 표기가 붙은 관광사진이 한 장도 남지 않았다.
   - 서버(`_select_images`)가 관광사진(`cms2/website`)을 최대 3장 먼저 떼어 두고, 나머지 7자리를 원천 사진이 원천 순서대로 채운다
     (원천 사진이 적으면 관광사진이 그 자리도 쓴다). 순서는 원천 사진 → 관광사진 그대로다(대표 사진이 맨 앞).
   - 3장인 까닭: 원천 대표 사진이 장소 안내의 중심이라 다수(7)를 지키고, 관광사진은 Map이 붙이는 5장 중 촬영월 최신 3장이면
     "다른 각도의 공식 사진"이라는 목적에 충분하다. 상한(10) 자체는 그대로 둔다 — 옛 #809 빌드·스키마 상한과 맞고, 늘려도 사용자
     가치보다 낭독 목록·스크롤이 길어진다.
   - 싣지 못한 유형 확인 사진 수를 `SourceIntroduction.images_omitted`로 내고, 화면은 갤러리 아래에 "사진 N장 더 있음"을 보인다.
   - 유형 미확인 국가유산 사진(ADR-081)의 상한(10)은 따로다 — 이 PR 범위 밖이다.
10. **제목 단계·영역 이름(리뷰 D1)** — 이용 안내 안의 제목(해수욕장 안내·무장애 분류)은 놓인 자리 바로 아래 단계다: 지도 상세
    카드는 h3 "이용 안내" 아래 h4, 여행 장소 정보 패널은 h2(장소 이름) 아래 h3(`VisitGuide headingLevel`). 해수욕장 칸은 이름 붙은
    영역(`section aria-label`)을 따로 두지 않고 제목 하나로 묶는다 — 같은 이름의 영역과 제목이 겹쳐 낭독되지 않게.

### 재검토 조건

- Map PR 머지 뒤 재vendor에서 `source` enum·`BeachProfile` 필드가 이 PR이 읽는 이름과 다르면 고친다(해수욕장 PR #1583은 아직 수정 중).
- 포토코리아·한국관광공사가 다른 출처 표기 양식(예: "ⓒ한국관광공사 포토코리아-촬영자")이나 다른 누리집을 요구하면 출처표시 문구·
  링크를 그 양식으로 바꾼다.
- 한국관광공사 이미지가 `tong.visitkorea.or.kr` 밖의 호스트로 오기 시작하면(실측으로 확인) 허용 목록에 그 호스트만 더한다.
- 고캠핑 사진 이용 조건이 확인되면(Map ADR-130 후속) 고캠핑 사진 표시를 정한다.

### 결과

- 관광사진이 원천 안내 없는 장소·국가유산·박물관·휴양림 장소에 공공누리 출처표시(저작물명·작성자·기관·누리집 링크)와 함께
  보이고(TourAPI 사진도 누리집 링크가 생겼다), 고캠핑 캠핑장의 소개·이용 안내·휴장 배지(기준일), 해수욕장의 폭·길이·관련 사이트·
  비상연락처가 보인다(웹 지도 마커 팝업·지도 상세 카드·여행 장소 정보 패널, 모바일 장소 시트).
- 한계: #809 내부 모바일 빌드는 새 원천을 모르는 원천으로 보고 블록을 그리지 않는다(공개 출시본 없음). 같은 사진이 TourAPI와
  관광사진 양쪽에 실리면 Map이 TourAPI 사본을 남겨 촬영자 표기가 붙지 않는다(Map `image_identity_key` — Map 쪽 후속 판단).
- 출처 고지(ADR-084)는 #829가 이 PR 위로 rebase하면서 관광사진·고캠핑·해수욕장 항목과 TourAPI 표기 방법(사진마다 출처표시·누리집
  링크)을 고친다. 상태("보여 주는 중")의 근거는 PinVi 머지가 아니라 Map #1583~#1585 배포라는 점도 그쪽이 적는다.
