# Pinvi

`Pinvi`는 한국 여행 계획·기록·공유 애플리케이션이다. 한국 공공 API에서 모은
지도/날씨/이벤트/가격/공지/경로/구역 데이터를 사용해 사용자가 여행 계획을 세우고,
이동 중 컨텍스트(날씨/혼잡/이벤트)를 확인하고, 결과를 기록·공유하도록 돕는다.

> **현재 상태 (Sprint 4 릴리즈 게이트 충족)**: Sprint 1~3는 머지 완료, Sprint 4의
> 지도 UI + `vworld-map-web` 통합 + kor_travel_map HTTP feature read + CI/CD 게이트도
> 머지됐다. 현재 기준선은 `v0.1.0` tag/릴리즈 노트 정리 단계다.
> 이전(v1) 구현은 `v1` 브랜치에 보존되어 있다. 상태 추적은 `docs/resume.md`,
> `docs/tasks.md`, `docs/sprints/README.md`를 우선한다.

## 정체성

- **GitHub 저장소**: `pinvi`
- **백엔드 import (계획)**: `from pinvi.api import ...`, `from pinvi.etl import ...`
- **프론트엔드 패키지**: `apps/web` (Next.js App Router)
- **모바일 패키지 (활성, Sprint M-1)**: `apps/mobile` (Expo SDK 56 + Expo Dev Client +
  EAS Build, Expo Go 미사용, Android minSdk 24 — ADR-043/044, 키 런타임 정책
  `docs/architecture/mobile-vworld-key-runtime-policy.md` 종전 ADR-045)
- **환경변수 prefix**: Pinvi 소유 값은 `PINVI_*`; 외부 서비스 소유 계약 토큰은 해당
  서비스의 정본 이름(예: `KOR_TRAVEL_MAP_FEATURE_REQUEST_TOKEN`)
- **PostgreSQL DB 이름 (개발)**: `pinvi`
- **Postgres schema (계획)**: `app`, `feature`, `provider_sync`, `ops`, `x_extension`
  (`feature`/`provider_sync` 영역은 `kor-travel-map`이 소유. `app`은 Pinvi
  도메인 — 사용자/여행 계획/POI 첨부/공유 등)

## 구성

Pinvi는 **monorepo**다. 현재 저장소는 아래 구조를 이미 사용 중이며 Sprint별로
구현을 확장한다.

```
apps/
  api/      — FastAPI 백엔드 (인증, 여행 계획, 관리자, Storage, Dagster bridge)
  web/      — Next.js 사용자 UI + Admin
  mobile/   — Expo Dev Client 모바일 앱 (활성, Sprint M-1 — SDK 56, minSdk 24)
  etl/      — Dagster definitions/jobs/schedules (provider 적재 orchestration)
packages/   — 공유 TS 패키지 (UI/마커/타입)
infra/      — docker-compose, deployment manifests
docs/       — 본 저장소의 결정·기록·계약
```

핵심 의존:

- **`kor-travel-map`** (별 저장소 `F:\dev\kor-travel-map`):
  지도 feature 정규화·저장 + OpenAPI API/Admin API. Pinvi는 최신 OpenAPI HTTP
  계약으로 사용한다(ADR-026, API/Admin API `12701`).
- **`python-*-api`** (별 저장소들): KMA, VisitKorea, OpiNet, MOIS, KREX, KHOA,
  국가유산, 산림청 등 한국 공공 API 클라이언트.
- **`kor-travel-geo`**: 주소·법정동·시군구 정규화/지오코딩.
- 인프라: PostgreSQL 16 + PostGIS 3.5 / SQLAlchemy 2 async / asyncpg / Pydantic
  v2 / FastAPI + Uvicorn / httpx + tenacity / Alembic / Dagster / Next.js +
  TanStack Query + zustand / Expo Dev Client + EAS Build / RustFS (S3 호환 객체 저장소).

## Pinvi ↔ `kor-travel-map`

Pinvi는 `kor-travel-map` 최신 `main`의 `openapi.user.json` 계약을 기준으로
HTTP 호출한다. 대표 경로는 `GET /features/in-bounds`, `GET /features/search`,
`GET /features/{feature_id}`, `POST /v1/features/batch`다.

Pinvi는 `feature` / `provider_sync` schema를 직접 읽거나 `kor-travel-map`을
import하지 않는다. 자세히는 `docs/kor-travel-map-integration.md`.

## 책임 / 비책임 요약

### 책임

- 사용자/세션/인증 (이메일·소셜·OAuth)
- 여행 계획 도메인 (Trip, Day, POI 첨부, curated trip plan, Pinvi-native 큐레이션,
  kor_travel_map `curated_features` 1:1 import 소비, 공유)
- Admin 콘솔 (사용자/엔티티/콘텐츠/파일)
- 사용자 대면 UI (Next.js + `vworld-map-web` 기반 지도)
- Dagster orchestration (Pinvi 자체 job + 외부 서비스 갱신 trigger)
- 파일 스토리지(RustFS) 운영 API
- 외부 통합 (Telegram, Resend, 소셜 로그인 provider, AI companion 호출 계약)

### 비책임 (`kor-travel-map`이 소유)

- Feature 정규화 / `feature_id` 생성 / SourceRecord 관리
- Postgres schema `feature` / `provider_sync` 의 DDL과 raw SQL
- Provider 원천 → DTO 변환 (KMA, VisitKorea, OpiNet, MOIS, ...)
- Record Linkage / dedup queue
- 지도 좌표·CRS 정책 (`coord_5179` 반경 검색 등)

자세한 책임 경계는 `docs/architecture.md`, `docs/kor-travel-map-integration.md`.

## 운영 URL

| 서비스                       | 로컬 고정 포트    | Production URL                  |
| ---------------------------- | ----------------- | ------------------------------- |
| API                          | `12801`           | `https://pinvi-api.example.com` |
| Web                          | `12805`           | `https://pinvi.example.com`     |
| PostgreSQL                   | `5432`            | 내부망                          |
| RustFS API / console         | `12101` / `12105` | 내부망                          |
| kor-travel-map API/Admin API | `12701`           | 별도 저장소                     |

운영 OAuth callback은 API 도메인 기준
`https://pinvi-api.example.com/auth/oauth/{provider}/callback`이며, Google
승인된 JavaScript 원본은 `https://pinvi.example.com`다.

## 빠른 시작

```bash
# Linux worktree (개발·git·검증 source of truth)
cd /mnt/f/dev/pinvi-codex

# 시스템 의존성
sudo apt install -y libgdal-dev gdal-bin libpq-dev libgeos-dev libproj-dev

# 백엔드 — uv 0.11.21로 uv.lock에서만 설치 (CI·이미지와 같은 버전)
(cd apps/api && uv sync --locked --extra dev)
# kor-travel-map은 별도 프로그램으로 실행 (API/Admin API 12701)

# 프론트엔드 / API / Dagster dev server
npm install
scripts/dev-up.sh                     # API 12801 / Web 12805 / Dagster 12802

# 인프라 (RustFS API 12101 / console 12105)
docker compose -f infra/docker-compose.yml up -d postgres rustfs

# Docker app build/run/smoke
npm run docker:app:smoke

# kor-travel-map 독립 프로그램은 별 저장소에서 실행 (API/Admin API 12701)

# Alembic (앱 도메인)
uv run --package apps/api alembic upgrade head

# kor-travel-map alembic은 그 저장소에서 실행 (feature schema 소유)

# 테스트
pytest apps/api/tests -q
npm --workspace apps/web run lint && npm --workspace apps/web run typecheck
```

현재는 Sprint 4 산출물과 릴리즈 정리 문서가 함께 존재한다. 정확한 실행 전제와
진척도는 `docs/agent-workflow.md`, `docs/dev-environment.md`,
`docs/runbooks/local-dev.md`, `docs/resume.md`, 각 Sprint 문서를 함께 본다.

## 문서 지도

진입 순서 (5~10분):

1. 도구별 1차 진입 파일 확인
   - Claude: `CLAUDE.md`
   - Codex / Antigravity / Cursor / Copilot: `AGENTS.md`
2. `AGENTS.md` — 지시 우선순위, DO NOT
3. `SKILL.md` — 도메인 어휘, 자주 묻는 작업
4. `docs/agent-guide.md` — 기록·ADR·PR 워크플로
5. `docs/sprints/README.md` — Sprint 1~N 계획
6. `docs/resume.md` — 현재 상태와 다음 한 작업
7. 최신 journal 3건 — 직전 컨텍스트(접히지 않은 `docs/journal.d/` 조각 → `docs/journal.md` 상단)
8. 관련 ADR (`docs/decisions.md`)

상세 문서 (역할별):

**진입 / 작업 가이드**

- 작업·문서화 가이드: [`docs/agent-guide.md`](docs/agent-guide.md)
- 개발 환경: [`docs/agent-workflow.md`](docs/agent-workflow.md) /
  [`docs/dev-environment.md`](docs/dev-environment.md) /
  [`docs/agent-failure-patterns.md`](docs/agent-failure-patterns.md)
- v1 → v2 자산 매핑: [`docs/v1-to-v2-mapping.md`](docs/v1-to-v2-mapping.md)
- 현재 상태 추적: [`docs/resume.md`](docs/resume.md) / [`docs/tasks.md`](docs/tasks.md)

**아키텍처**

- 큰 그림: [`docs/architecture.md`](docs/architecture.md)
- Frontend (Next.js + Expo Dev Client 공용 monorepo): [`docs/architecture/frontend.md`](docs/architecture/frontend.md)
- 사용자 위치 정보: [`docs/architecture/user-location.md`](docs/architecture/user-location.md)
- Notice plan 도메인: [`docs/architecture/notice-plans.md`](docs/architecture/notice-plans.md)
- 지도 마커 / 로그인 디자인: [`docs/architecture/map-marker-design.md`](docs/architecture/map-marker-design.md)
- Dagster ETL bridge: [`docs/architecture/dagster-etl-bridge.md`](docs/architecture/dagster-etl-bridge.md)
- API 계약 표준: [`docs/architecture/api-contract.md`](docs/architecture/api-contract.md)
- MCP tools: [`docs/architecture/mcp-tools.md`](docs/architecture/mcp-tools.md)
- YouTube intelligence (v2): [`docs/architecture/youtube-travel-intelligence.md`](docs/architecture/youtube-travel-intelligence.md)

**데이터**

- Pinvi `app` 도메인: [`docs/data-model.md`](docs/data-model.md)
- Postgres schema 골격: [`docs/postgres-schema.md`](docs/postgres-schema.md)
- 데이터 소스 인덱스: [`docs/data-sources/README.md`](docs/data-sources/README.md)

**API**

- 인덱스 + 공통 규약: [`docs/api/README.md`](docs/api/README.md) / [`docs/api/common.md`](docs/api/common.md)
- 도메인별: [`auth`](docs/api/auth.md) / [`users`](docs/api/users.md) / [`trips`](docs/api/trips.md) / [`pois`](docs/api/pois.md) / [`features`](docs/api/features.md) / [`notice-plans`](docs/api/notice-plans.md) / [`storage`](docs/api/storage.md) / [`admin`](docs/api/admin.md) / [`public`](docs/api/public.md) / [`regions`](docs/api/regions.md) / [`health`](docs/api/health.md) / [`websocket`](docs/api/websocket.md)
- 교차 검색 / 외부 상태: [`GET /search`](docs/api/features.md#27-get-search),
  [`GET /health/external`](docs/api/health.md#13-get-healthexternal)

**외부 통합**

- 인덱스: [`docs/integrations/README.md`](docs/integrations/README.md)
- Resend / 소셜 로그인 (현재 Google만 활성, Naver/Kakao는 future provider) /
  AI companion 호출 계약(ADR-020, provider 구현은 별도 repo) / Telegram /
  [vworld-map-web](docs/integrations/maplibre-vworld.md) / Sentry / Loki

**규약 (코딩 / DB / 테스트)**

- 인덱스: [`docs/conventions/README.md`](docs/conventions/README.md)
- [`coding-style`](docs/conventions/coding-style.md) / [`database`](docs/conventions/database.md) / [`testing`](docs/conventions/testing.md) / [`geospatial`](docs/conventions/geospatial.md) / [`normalization`](docs/conventions/normalization.md)

**운영 Runbook**

- 인덱스: [`docs/runbooks/README.md`](docs/runbooks/README.md)
- [`local-dev`](docs/runbooks/local-dev.md) / [`docker-app`](docs/runbooks/docker-app.md) / [`etl`](docs/runbooks/etl.md) / [`admin`](docs/runbooks/admin.md) / [`file-storage`](docs/runbooks/file-storage.md) / [`deploy`](docs/runbooks/deploy.md)

**컴플라이언스 / 법무**

- 인덱스: [`docs/compliance/README.md`](docs/compliance/README.md)
- 위치정보법: [`docs/compliance/lbs-act.md`](docs/compliance/lbs-act.md)
- PIPA 2024: [`docs/compliance/pipa.md`](docs/compliance/pipa.md)
- Provider 데이터 정책: [`docs/compliance/data-policy.md`](docs/compliance/data-policy.md)

**Sprint / 결정**

- Sprint 계획: [`docs/sprints/README.md`](docs/sprints/README.md)
- 의사결정 (ADR): [`docs/decisions.md`](docs/decisions.md) — 아키텍처 결정만 두고, ADR 목록에서
  옮긴 결정은 그 파일 끝 번호 색인이 설계·정책 문서를 가리킨다
- 작업 일지: [`docs/journal.md`](docs/journal.md) — 아직 접히지 않은 최신 기록은
  [`docs/journal.d/`](docs/journal.d/) 조각(`docs/tasks-rule.md` §11)
- 진척도 / 다음 작업: [`docs/resume.md`](docs/resume.md)
- 백로그: [`docs/tasks.md`](docs/tasks.md)

**라이브러리 연계**

- [`docs/kor-travel-map-integration.md`](docs/kor-travel-map-integration.md)

**SPEC V8 적용 노트** (외부 문서 기반)

- [`docs/spec/v8/`](docs/spec/v8/README.md)

**디자인**

- 마커 팔레트 (16색 + maki): [`docs/design/marker-palette.md`](docs/design/marker-palette.md)
- 루트 `DESIGN.md` — Airbnb 디자인 톤 reference
- 루트 `airbnb-marker-palette.html` — 16색 시각 미리보기

루트 디자인 reference:

- `DESIGN.md` — Airbnb 디자인 시스템 톤 (v2 v1.0 임시 기준)
- `airbnb-marker-palette.html` — 16색 마커 시각 미리보기 (브라우저에서 직접 열기)

## 라이선스

Pinvi는 공개 저장소다. 직접 작성한 코드는 [GNU GPL 버전 3](LICENSE) 또는
이후 버전(`GPL-3.0-or-later`)에 따라 수정·재배포할 수 있다.
기존 API의 MIT 허가 범위, 이식 코드와 외부 자료의 조건, 연락처는 [NOTICE](NOTICE)에 있다.
