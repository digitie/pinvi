# AGENTS.md

<!-- kor-travel-common AGENTS 공통 절 시작 · 판 2026-09 · 정본 templates/AGENTS.common.md · 규약 docs/standards/agent-conventions.md §2 -->
<!-- 이 마커와 "공통 절 끝" 마커 사이는 common이 배포하는 문구이며 저장소는 바꾸지 않는다. 저장소 고유 규칙(목표·식별자·환경·도메인 DO NOT·포트·검증 명령)은 끝 마커 뒤 로컬 절에 둔다. -->

## A. 작업 원칙

### Think Before Coding

- 요청이 모호할 때는 해석을 조용히 정하지 말 것
- 중요한 가정은 숨기지 말고 드러낼 것
- 해석에 따라 구현 방향이 크게 달라지면 그 차이를 먼저 표면화할 것
- 안전하게 진행하기 어려울 정도로 혼란스러우면 추측하지 말고 확인할 것

### Simplicity First

- 요청을 완전히 해결하는 최소한의 코드만 작성할 것
- 요청되지 않은 기능을 추가하지 말 것
- 일회성 용도를 위해 추상화를 만들지 말 것
- 구체적인 필요 없이 설정 가능성이나 유연성을 늘리지 말 것
- 구현이 문제에 비해 커졌다고 느껴지면 줄일 것

### Surgical Changes

- 요청을 처리하는 데 필요한 코드만 변경할 것
- 작업이 요구하지 않으면 주변 로직까지 다시 쓰지 말 것
- 관련 없는 코드의 포맷, 이름, 스타일을 건드리지 말 것
- 사용자가 더 넓은 변경을 원한 것이 아니라면 기존 패턴을 맞출 것
- 관련 없는 문제를 발견하면 패치에 섞지 말고 따로 언급할 것

### Goal-Driven Execution

- 모호한 요청을 구체적이고 검증 가능한 결과로 바꿀 것
- 버그 수정은 재현 없이 바로 신뢰하지 말 것
- 리팩터링은 동작 보존을 전제로 전후 기대를 확인할 것
- 넓고 막연한 점검보다 목적이 분명한 검증을 선호할 것
- 완전한 검증이 불가능하면 무엇이 아직 미검증인지 밝힐 것

### Practical Bias

- 비단순 작업에서는 성급함보다 신중함을 우선할 것
- 변경 내역은 리뷰 가능한 범위와 요청 범위에 가깝게 유지할 것
- 아주 단순하고 명백한 한 줄 작업은 과하게 무겁게 다루지 말 것

## B. Ruthless Review

- 코드가 동작한다는 이유만으로 검증이 끝났다고 여기지 말 것
- 적대적 리뷰어로 세워 숨겨진 취약점과 부작용을 집요하게 찾아낼 것
- 당연하다고 믿은 가정을 의심하고 코드가 실패하는 시나리오를 찾을 것
- 숨겨진 부작용과 취약점이 소명되기 전까지는 완료로 보지 말 것

## C. 문서 언어 정책

모든 Markdown 문서, 코드 주석, docstring, 사용자에게 보이는 문자열은 한국어로 쓴다. 공식 API 필드명, 코드 식별자, 명령어, URL, 패키지명, 라이브러리·제공자 원문, 환경변수, 표준 키워드(ADR·CHANGELOG 절 제목·SemVer 라벨)처럼 그대로 보존해야 하는 값만 영어를 유지한다. 커밋 제목은 Conventional Commits 영어 type 뒤에 한국어 문장을 쓴다.

예외는 세 가지뿐이다.

1. `.claude/`, `.agents/`, `.codex/`, `.opencode/` 아래의 벤더링된 upstream agent/skill 원문(동기화 충실성을 위해 원문 유지).
2. 원 프로젝트에서 가져온 원칙 소제목(Think Before Coding 등).
3. 인용한 reference 원문 — 원문을 유지할 때는 한국어 적용 메모를 반드시 함께 둔다. `design.md`/`DESIGN.md` 본문은 한국어다.

## D. 문서 정본과 우선순위

지시가 충돌하면 다음 순서를 따른다.

1. 사용자 요청
2. 이 `AGENTS.md`(공통 절 + 로컬 절)
3. accepted ADR
4. `SKILL.md`와 `docs/architecture/` 정본
5. 선택한 상세 task(`docs/tasks/T-NNN-*.md`)
6. 그 밖의 `docs/` 문서(공통 규칙은 kor-travel-common `docs/standards/`, 환경은 `docs/dev-environment.md`)
7. 코드와 테스트
8. review·journal 등 역사 기록
9. 최소한의 되돌릴 수 있는 가정

구조적 결정은 ADR, 현재 설계는 architecture, 저장소 간 공통 규칙은 kor-travel-common의 standards, 실행 범위와 수용 기준은 task, 반복 절차는 runbook에 둔다. 같은 규범을 두 문서에 복제하지 않는다. `SKILL.md`는 작업별 문서 라우터이며 도메인 DO NOT 목록만 추가로 가질 수 있다. `CLAUDE.md`는 이 파일을 가리키는 포인터이며 이 파일과 상충하면 `CLAUDE.md`를 고친다.

## E. 문서 읽기 정책

`AGENTS.md`는 모든 작업에 적용되는 짧은 규칙의 정본이고 `docs/README.md`는 상세 문서 라우터다. 문서 전체를 선제적으로 읽지 말고 아래 단계만 따른다.

### 반드시 참조

1. 이 `AGENTS.md`
2. `docs/README.md` — 문서 분류와 정본 위치
3. `docs/resume.md` — 현재 상태, 다음 작업, 차단 조건
4. 구현 task가 정해졌다면 해당 상세 task 한 파일

task를 고르는 작업일 때만 `docs/tasks.md`를 읽는다. 이미 task가 지정됐다면 전체 backlog를 다시 읽지 않는다.

### 필요할 때만 참조

| 상황 | 먼저 읽을 문서 | 다음 문서 |
|---|---|---|
| 구조·책임·데이터 흐름 변경 | `docs/architecture/README.md` | 그 문서가 가리키는 상세 설계 한두 개 |
| branch·검증·PR·merge | `docs/runbooks/agent-workflow.md` | 실패했을 때만 `agent-failure-patterns.md` |
| 개발 환경·worktree·빌드 | `docs/dev-environment.md` | 해당 패키지의 README |
| 공통 토큰·UI·OpenAPI·버전 규칙 | kor-travel-common `docs/standards/README.md` | 해당 규칙 문서 하나 |
| 기존 결정을 변경 | `docs/adr/README.md` | 관련 ADR 본문만 |
| 문서·task·journal 유지 | `docs/runbooks/documentation-maintenance.md` | 필요한 기록 문서만 |

### 특수한 경우에만 참조

- `docs/reviews/`: 적대적 리뷰를 수행하거나 과거 finding을 추적할 때만 읽는다.
- `docs/journal.md`·`docs/archive/`: 과거 작업의 원인·명령·결과를 추적할 때만 `rg`로 검색한다.
- `docs/adr/` 전체: 구조적 결정의 이력을 감사할 때만 읽는다. 보통은 색인에서 관련 ADR 하나만 고른다.
- `docs/tasks/` 전체와 `docs/tasks-done.md`: backlog 감사나 의존성 재설계 때만 읽는다.
- 형제 저장소 원본과 kor-travel-common `docs/survey/`: 계약·근거를 검증할 때만 연다.

### 토큰 절약 규칙

- 인덱스 → 관련 상세 문서 → 필요한 절의 순서로 점진적으로 읽는다.
- `rg`로 제목·식별자·링크를 먼저 찾고, 관련 없는 긴 문서나 과거 로그를 통째로 읽지 않는다.
- 한 문서에서 답이 확인되면 단순 배경 링크를 연쇄적으로 따라가지 않는다.
- review·journal·ADR는 역사 기록이다. 현재 요구사항은 accepted ADR, architecture 정본과 열린 task에서 확인한다.
- 문서가 충돌하면 조용히 선택하지 말고 정본 우선순위와 충돌 위치를 밝힌다.

## F. 절대 하지 말 것 (공통)

1. `main`(trunk)에 직접 push하지 않는다. 모든 변경은 branch와 PR을 거친다.
2. 비밀·자격증명·`.env`·`*.local.md`·운영 호스트 주소·내부 접속정보를 커밋하지 않는다.
3. `git add -A`와 `git add .`을 사용하지 않는다. 파일을 경로별로 명시해 stage한다.
4. 실행하지 못한 gate를 통과로 표시하지 않는다. 0 test·skip을 pass로 집계하지 않으며, 명령을 적었다는 사실은 실행·성공의 증거가 아니다. 미실행은 `NOT_RUN(사유)`로 남긴다.
5. 한 사실을 두 곳에서 독립적으로 선언하지 않는다. 정본 하나를 정하고 나머지는 링크한다.

kor-travel-common 소비자 권고(SHOULD): `@main`·branch 참조로 패키지·워크플로를 설치하지 않는다(태그 또는 SHA). 패키지에서 온 `tokens.css`·컴포넌트 사본을 앱에서 고치지 않고 오버라이드 파일 또는 common PR로 해결한다. 도메인 DO NOT은 `SKILL.md` §4 로컬 목록에 둔다.

## G. 완료와 push

1. 변경 범위에 맞는 검증 계층(문서 검증 → 단위 → 빌드·타입 → e2e → 배포 스모크)만 실행하고 결과·명령·exit code를 남긴다.
2. 비단순 변경은 전문 영역이 다른 리뷰어 서브에이전트 2인의 독립 적대적 리뷰(full 또는 light)를 거치고 finding을 `FIXED`/`REJECTED_WITH_EVIDENCE`/`DEFERRED`로 disposition한 뒤 영향받은 검증을 다시 실행한다.
3. 화면, 창, 메뉴, 지도를 옮기는 단추를 더하거나 바꿨으면 [뒤로 가기 표](docs/design/back-navigation.md)와 뒤로 가기 시험(웹은 e2e, 앱은 화면 시험)을 같은 PR에서 고친다.
4. H의 기록 갱신 규칙에 따라 직접 관련된 기록만 갱신한다.
5. push 전 보안 감사: `git status`로 사용자·로컬 파일 혼입 확인 → `git diff --staged` 전체를 직접 읽기 → `api[_-]?key|secret|password|passwd|token|pbkdf2_sha256|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY` grep → `.env.example`은 placeholder만인지 확인 → 신규 파일이 비밀 운반체가 아닌지 점검 → 인증·세션·권한을 바꿨다면 보안 리뷰를 추가로 요청.
6. PR 본문에는 task와 목적 / 통과한 gate와 정확한 명령 / 리뷰어 2인의 영역·report·disposition / 실패·미실행 검증과 남은 위험 / evidence 위치와 digest / rollback 방법을 적는다.
7. 필수 check가 있는 저장소는 CI green, 리뷰 gate, 미해결 `P0`/`P1` 없음이 확인되기 전 merge하지 않는다. CI가 없는 저장소는 로컬 gate 결과를 PR 본문에 기록하고 `docs/runbooks/branch-protection.md`에 required check가 등록될 때까지 "미적용"을 명시한다.

## H. 기록 갱신

변경과 직접 관련된 기록만 갱신한다.

- 구조적 결정이 생기면 새 ADR과 `docs/adr/README.md` 색인(다음 후보 번호 갱신).
- 현재 상태나 다음 한 작업이 바뀌면 `docs/resume.md`.
- 작업 재현 정보(명령·결과·도구 fallback·미실행 검증·소비 저장소 상태)가 필요하면 `docs/journal.md` 최상단. 기존 항목은 사실 오류 correction 외에 고치지 않는다.
- task 상태·acceptance·evidence가 바뀌면 `docs/tasks.md`와 상세 task, 완료는 `docs/tasks-done.md`.
- 사용자 가시 변경이면 `CHANGELOG.md`.

journal·resume가 220 KiB에 근접하면 `docs/archive/` 분리 규약(kor-travel-common `docs/standards/agent-conventions.md` §9)을 따른다.

## I. 개발 환경·worktree·CodeGraph 진입점

- 정본 OS·셸·경로·worktree 프로필(고정 또는 임시)은 이 저장소의 `docs/dev-environment.md`와 ADR이 선언한다. 이 절은 OS를 규정하지 않는다.
- 불변 조건: 같은 branch를 두 worktree에서 checkout하지 않는다 · trunk는 사람 전용이며 branch 이름은 `agent/<agent>-<task>`(저장소가 다른 접두를 쓰면 로컬 절이 정본) · worktree마다 CodeGraph 수명주기를 따른다(최초 `codegraph init -i`, 전환·pull·merge 뒤 `sync`, 분석 전후 `status`; 없으면 `rg`·compiler·test로 대체하고 한계를 기록) · 임시 worktree는 merge 또는 abandon 뒤 활성 프로세스·미커밋 변경을 확인하고 `git worktree remove`·`git worktree prune`으로 제거한다.
- 리뷰 기준선은 이동 가능한 branch가 아니라 commit object-only(`git show`/`git diff`) 또는 `git worktree add --detach`로 만든다.

<!-- kor-travel-common AGENTS 공통 절 끝 · 아래부터 로컬 절 -->

## 프로젝트별 적용 범위

연동 경계와 검증 위치는 [연동 문서](docs/integration-map.md)에 둔다. 작업 이력과 재개 정보는 아래 저장소별 파일과 갱신 절차를 따른다.

## AI 에이전트 도구 지원 — `AGENTS.md` 단일 진실

본 저장소는 **여러 AI 코딩 도구를 모두 지원**한다:

| 도구                               | 1차 진입 파일                          |
| ---------------------------------- | -------------------------------------- |
| **Claude Code / Claude Agent SDK** | `CLAUDE.md` → `AGENTS.md` → `SKILL.md` |
| **OpenAI Codex (CLI)**             | `AGENTS.md`                            |
| **Google Antigravity (Gemini)**    | `AGENTS.md`                            |
| **Cursor / Copilot (도메인 작업)** | `AGENTS.md` + `SKILL.md`               |

도구별 진입 순서는 위 표를 따른다. `CLAUDE.md`는 정본 경로만 안내하며 경로 변경 시 같은 PR에서 링크를 검증한다. 작업 원칙은 이 문서, 도메인 정책은 `SKILL.md`에서 관리한다. 이전 양방향 복제 정책의 이력은 `docs/runbooks/agent-entry-docs-sync.md`에 남긴다.

## 문서 언어 정책

본 저장소의 모든 Markdown 문서는 한국어로 작성한다. 공식 API 필드명, 코드 식별자,
명령, URL, 라이브러리·제공자 영어, 환경변수처럼 그대로 보존해야 하는 값만 영어를
유지한다. 신규 문서는 기존 문서 모두 동일 규칙을 우선한다.

## 정체성

공개 저장소의 자체 코드에는 `GPL-3.0-or-later`를 적용한다. [LICENSE](LICENSE)와
[NOTICE](NOTICE)를 따르고 이식 코드·외부 자료의 원래 허가와 출처 고지를 보존한다.

본 저장소(GitHub 이름 `pinvi`)는 **한국 여행 계획·기록·공유 애플리케이션**의
모노레포다. 백엔드(FastAPI) / 프론트엔드(Next.js) / 모바일 Expo Dev Client
앱(`apps/mobile`, 활성 — Sprint M-1, SDK 58 / minSdk 24) / ETL(Dagster) /
인프라 manifest / 문서가 들어 있다.

본 앱은 지도 feature 도메인을 직접 소유하지 않는다. 지도 feature(place /
event / notice / price / weather / route / area) 정규화·저장은 별 저장소
`kor-travel-map`이 소유하고, Pinvi는 최신 `kor-travel-map` **OpenAPI HTTP
계약**으로 조회·갱신 요청을 보낸다(ADR-026/ADR-027).

> **현황 (2026-06-06 감사, ADR-027)**: 이 HTTP 계약은 kor-travel-map이 **신규로 구축해야
> 할 목표**다(현재 kor-travel-map은 in-process 함수 라이브러리 + 인증 없는 debug-UI만 보유,
> 포트 12701/`openapi.user.json` 미존재). Pinvi 요구사항은
> `docs/kor-travel-map-requirements.md`, 종합 감사는 `docs/audit/2026-06-06-doc-impl-audit.md`.

이전(v1) 구현은 `v1` 브랜치에 보존되어 있다. master(main)는 v2 사양으로 처음부터
다시 구현한다(ADR-001).

## 식별자 (일동 방지)

| 항목                                    | 값                                                                |
| --------------------------------------- | ----------------------------------------------------------------- |
| GitHub 저장소 이름                      | `pinvi`                                                           |
| 백엔드 import (계획)                    | `from pinvi.api import ...`, `from pinvi.etl import ...`          |
| 프론트 패키지 (계획)                    | `apps/web` (Next.js App Router)                                   |
| 환경변수 prefix                         | `PINVI_*` (외부 서비스 소유 계약 토큰은 해당 정본 이름)           |
| PostgreSQL DB 이름 (개발)               | `pinvi`                                                           |
| Postgres schema (자체)                  | `app`, `ops` (Pinvi 소유)                                         |
| Postgres schema (`kor-travel-map` 소유) | `feature`, `provider_sync`                                        |
| 객체 저장소                             | RustFS (S3 호환) — `app` 도메인 첨부 + `feature` 미디어 분리 버킷 |
| Dagster code location                   | `apps/etl`                                                        |
| Admin 콘솔                              | `apps/web/app/admin/`                                             |
| 운영 노드                               | N150 16GB 단일 운영 (ADR-067, Docker Compose)                     |

## 의존 라이브러리 (별 저장소)

| 저장소                  | 역할                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kor-travel-map`        | 지도 feature 정규화·저장 + OpenAPI API/Admin                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `python-kraddr-base`    | 한국 행정구역 / 카테고리 base                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `kor-travel-geo`        | 주소 · 법정동 · 지오코딩                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `python-visitkorea-api` | 한국관광공사 API (축제·관광지·국가유산 후보)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `python-kma-api`        | 기상청 단기/중기/실황/특보                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `python-airkorea-api`   | 환경공단 대기질                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `python-opinet-api`     | 한국석유공사 유가                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `python-krex-api`       | 한국도로공사 휴게소·고속도로                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `python-khoa-api`       | 국립해양조사원 해양 지수 / 해수욕장                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `python-knps-api`       | 국립공원공단 트래킹 / 안전                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `python-krmois-api`     | 행정안전부 지방행정 / 인허가 LOCALDATA                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `python-krforest-api`   | 산림청 휴양림 / 수목원                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `python-krheritage-api` | 국가유산청 문화재                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `python-kasi-api`       | 한국천문연구원 일출·일몰·달                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `python-krbluelink-api` | 블루링크 (차량)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `python-mcst-api`       | 문화체육관광부                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `python-mois-api`       | 행정안전부 base                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `python-datagokr-api`   | data.go.kr generic                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `python-vworld-api`     | VWorld geocoder / 경계                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `python-krairport-api`  | 한국공항공사 공항 / 항공편                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `python-kraddr-gop`     | 우편번호 / 도로명 base                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `maplibre-vworld-react` | **Pinvi 지도 클라이언트** — VWorld + MapLibre 선언형 React 계열. Web은 `vworld-map-web`을 `apps/web/vendor/*.tgz` `file:` 핀으로 소비하고, 공통 `vworld-map-core`도 같은 `apps/web/vendor/*.tgz` pin을 공유한다(ADR-046). Mobile은 `vworld-map-rn` + `vworld-map-core`를 `apps/web/vendor/*.tgz` `file:` 핀으로 소비한다(ADR-044). Place/Price/Weather 마커 + `PolygonArea` + `RouteLine` + `ClusterLayer` + `Popup` generic primitive 제공 (Pinvi 도메인 wrapper / 16색 팔레트 상수는 라이브러리에 없음 — `apps/web/lib`에서 직접 구현). wrapper 금지 — 부족 기능은 라이브러리 PR (ADR-005 mirror) |

모바일 앱 기준선은 ADR-043: `apps/mobile`은 Expo SDK 58 + Expo Router + **Expo Dev
Client** + EAS Build + React Native New Architecture를 사용한다. Expo Go는 사용하지
않고, Android `minSdkVersion`은 24 이상이며(SDK 56+ 요구), VWorld API key는 앱에 번들하지 않고
`GET /mobile/vworld/token`으로 server-issued 발급한다. 이 발급은
`docs/architecture/mobile-vworld-key-runtime-policy.md`(종전 ADR-045)의 인터림 정책을 따른다
— 현 단계는 인증 게이트 + 감사 로깅(키 원본 미로깅)의 "문서화된 운영 제한"이며, 공개 배포 전에는
opaque 단기 token 또는 tile proxy로 대체한다. 모바일 지도 엔진은 ADR-044: 별 저장소
`maplibre-vworld-react`의 `vworld-map-rn`을 **vendored tarball**(`apps/web/vendor/*.tgz`
`file:` 핀)로 소비하고, `@maplibre/maplibre-react-native` config plugin이 필요해 EAS Dev Client
네이티브 빌드에서 동작한다. Expo 웹 경로는 플랫폼 분리한 public `vworld-map-web` 어댑터를 SSR 이후 로드한다.

상세 사용 정책은 `kor-travel-map`의 `docs/external-apis.md`와 본 저장소의
`docs/kor-travel-map-integration.md`.

## 개발 환경 정책 (Linux / WSL / N150)

### Worktree + CodeGraph

본 저장소는 AI 도구마다 **고정 worktree**를 둔다. trunk(`/mnt/f/dev/pinvi` 또는
`~/pinvi-workspaces/pinvi`)는 사람이 직접 만지는 checkout이며, AI 도구는 trunk를
절대 편집하지 않는다.

| AI 도구                      | worktree 이름       | 예시 경로                      | idle branch              |
| ---------------------------- | ------------------- | ------------------------------ | ------------------------ |
| Claude Code                  | `pinvi-claude`      | `/mnt/f/dev/pinvi-claude`      | `agent/claude-idle`      |
| OpenAI Codex (CLI / VS Code) | `pinvi-codex`       | `/mnt/f/dev/pinvi-codex`       | `agent/codex-idle`       |
| Google Antigravity 2.0       | `pinvi-antigravity` | `/mnt/f/dev/pinvi-antigravity` | `agent/antigravity-idle` |

- **worktree는 영속** — 작업마다 새로 만들지 않는다.
- **작업마다 브랜치만 새로**: `git fetch && git switch -c agent/<agent>-<task> origin/main`
  (로컬 `main` ref는 trunk가 점유하므로 worktree에서는 `origin/main`을 직접 사용 —
  `docs/runbooks/codegraph-worktrees.md` §3.3).
- **CodeGraph** (`colbymchenry/codegraph`) 인덱스는 worktree마다 1회
  `codegraph init -i`, 이후 task 시작 시 `codegraph sync`.
- `.codegraph/` 디렉터리는 `.gitignore` 박힘 (로컬 SQLite, 머신/worktree마다 별개).
- **Git 실행**: git / branch / commit / push / PR은 **Linux git**으로 실행한다
  (종전 ADR-051 — 아래 "Linux-only 개발 환경"). 기존 `/mnt/f/...` worktree에 Windows
  `F:/...` 포인터가 남아 있으면 Linux에서 `git worktree repair <path>`로 고친 뒤 사용한다.
  같은 worktree를
  Windows `git.exe`로 다시 조작하지 않는다.
- **Frontend 실행**: `apps/web` dev server, lint, typecheck, build, Vitest는
  Linux에서 실행한다. Playwright는 N150에서만 실행하며, 기본은
  `scripts/n150-playwright-runner.sh` Docker runner다. N150 Docker runner와 host browser 실행이
  모두 runtime/권한 문제로 불가능하면 gate를 중단한다.
- **dev/prod 분리 + 고정 12xxx 포트** (`docs/runbooks/ops-domain-env-injection.md`, 종전 ADR-047):
  별도 지시가 없으면 대상은 **dev**다.
  dev는 이 worktree에서 직접 띄우고 **내부 주소 `127.0.0.1`의 12xxx 고정 포트**만 쓴다:
  PostgreSQL `5432`, API `12801`, 웹 `12805`, Dagster webserver `12802`,
  Dagster code-server(gRPC, ADR-069) `12803`,
  kor-travel-map API/Admin API `12701`, RustFS API `12101`, RustFS console `12105`.
  prod는 `kor-travel-docker-manager`(`ktdctl`)로 컨테이너를 올리고 **공식 도메인**
  (gitignore `infra/.env.prod`)을 적용한다. **포트 충돌 시 새 포트로 바꾸지 않고**,
  prod/dev 무관하게 **강제종료 여부를 사용자에게 묻는다**. 거부하면(또는 비대화형 기본)
  `scripts/dev-up.sh`는 **중지**한다(`PINVI_DEV_FORCE_KILL=1`로만 비대화형 강제종료).
  `scripts/dev-down.sh`는 명시적 종료다. Docker 빌드/실행은 `ktdctl` 1차 + 불가 시
  `scripts/docker-app.sh` 폴백 (Docker 진입 경로·포트 정책의 현행 정본은 `docs/runbooks/docker-app.md` §0·
  `docs/runbooks/local-dev.md` §4.1 — 결정 원문은 종전 ADR-040·ADR-042).
- 절차 상세는 `docs/runbooks/codegraph-worktrees.md`, 정책 원문은
  `docs/runbooks/codegraph-agent-worktrees-policy.md`(종전 ADR-017).

#### CodeGraph Commands

| 명령                     | 용도                                | 주기             |
| ------------------------ | ----------------------------------- | ---------------- |
| `codegraph init -i`      | 인덱싱 초기화 (interactive)         | worktree마다 1회 |
| `codegraph sync`         | 변경 incremental 반영               | 새 task 시작 시  |
| `codegraph status`       | 동기화 상태 확인 (last_sync, count) | 의심될 때        |
| `codegraph query <name>` | 심볼 빠른 lookup                    | 수시             |

#### Code Style & Rules — 영향도 먼저, 수정은 나중에

**컴포넌트 / 함수 / 서비스를 수정하기 전 반드시 CodeGraph의 `codegraph_explore`
도구로 영향도를 먼저 평가**한다. grep / Read fan-out 대신 한 번의 MCP 호출로
관련 심볼 source + 호출 관계를 가져온다.

| 의도                           | 1차 도구            |
| ------------------------------ | ------------------- |
| 컴포넌트를 만지기 전 주변 파악 | `codegraph_explore` |
| 이 함수 바꾸면 무엇이 깨지나   | `codegraph_impact`  |
| X가 Y에 어떻게 도달하나        | `codegraph_trace`   |
| 단일 심볼 정의 / 호출자        | `codegraph_context` |
| 심볼 이름 lookup               | `codegraph_search`  |

답이 인덱스에서 나오면 파일을 다시 Read 하지 않는다 (반환된 소스가 권위).
세부 표·트러블슈팅은 `docs/runbooks/codegraph-worktrees.md` §1.6.

### Linux-only 개발 환경

환경 모델은 **Linux worktree = source of truth**다. 정책 원문은
`docs/runbooks/linux-only-dev-environment.md`(종전 ADR-051, 현행 정본 `docs/dev-environment.md`)이고, 그 결정이 종전 ADR-024의 NTFS
source / WSL 테스트 미러 모델과 종전 ADR-017의 Windows `git.exe` amendment를 supersede했다.

- **git / 편집 / commit / push / PR**: Linux git으로만 수행한다. 기존 worktree가
  `F:/...` 포인터를 들고 있으면 Linux에서 `git worktree repair <path>`를 먼저 실행한다.
- **CodeGraph**: Linux native `codegraph`만 사용한다. `command -v codegraph`가
  `/mnt/c/...`, `.exe`, `.cmd`를 가리키면 중지하고 PATH/설치를 고친다.
- **의존성 설치·`pytest`·`docker`·장기 실행·프론트 dev/lint/typecheck/build/Vitest**:
  모두 Linux worktree에서 실행한다. 별도 rsync 미러를 source of truth로 쓰지 않는다.
- **Playwright**: N150에서만 실행한다. 기본은 `scripts/n150-playwright-runner.sh`
  Docker runner다. N150 Docker runner와 host browser 실행이 모두 브라우저 runtime/권한/네트워크
  문제로 불가능하면 Windows로 우회하지 않고 gate를 중단하며, 사유와 명령을 journal/PR에
  남긴다.
- **데이터(`dataset/`, `refdocs/`)**: 변경 금지 원본은 절대경로 또는 심볼릭 링크로
  참조하고 git에 커밋하지 않는다.
- **Linux PATH 오염 금지**: `npm`/`node`/`git`/`rg`/`codegraph`가 `/mnt/c/...`
  Windows shim으로 잡히면 안 된다(`command -v`로 확인).
- **Frontend 실행**: `apps/web` dev server / lint / typecheck / build / Vitest는
  Linux에서 실행한다.
- **고정 dev 포트**: PostgreSQL `5432`, API `12801`, 웹 `12805`, Dagster webserver
  `12802`, Dagster code-server(gRPC, ADR-069) `12803`,
  kor-travel-map API/Admin API `12701`, RustFS API `12101`, RustFS console `12105`.
  포트가 점유돼 있으면 기존 프로세스를 종료하고 같은 포트로 재기동한다
  (`npm run dev:up` / `npm run dev:down`, Linux worktree). Docker 빌드/실행은
  `kor-travel-docker-manager`(`ktdctl`) 1차 + `scripts/docker-app.sh` 폴백
  (Docker 진입 경로·포트 정책의 현행 정본은 `docs/runbooks/docker-app.md` §0·`docs/runbooks/local-dev.md` §4.1
  — 결정 원문은 종전 ADR-040·ADR-042).

절차·명령·함정 전체는 `docs/dev-environment.md`, worktree 생성·CodeGraph·
git 포인터 복구는 `docs/runbooks/codegraph-worktrees.md`가 1차 reference이자 현행 정본이다(정책 원문 기록은
종전 ADR-051 `docs/runbooks/linux-only-dev-environment.md`, 종전 ADR-017
`docs/runbooks/codegraph-agent-worktrees-policy.md`).

## 지시 우선순위

공통 절 D를 따른다. 새 아키텍처 결정과 승인된 결정의 변경은 결정 기록과 PR에 남긴다. 기존 결정의 번호와 현재 정본 경로를 함께 확인한다. 이 저장소의 관련 문서는 `docs/decisions.md`, `docs/agent-guide.md`, `docs/architecture.md`, `docs/data-model.md`, `docs/journal.md`, `docs/journal.d/`이다.

## 릴리즈 로드맵

| 버전      | Sprint        | 핵심                                                                                                                   |
| --------- | ------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `v0.1.0`  | Sprint 4      | 지도 + `vworld-map-web` 전환 + CI/CD 재활성 (ADR-021/046)                                                              |
| `v0.2.0`  | Sprint 5      | 실시간 + ETL + Grafana embed + Backup 1차 (ADR-022)                                                                    |
| `v1.0.0`  | Sprint 6      | MCP 외부 인터페이스 (ADR-019) + Backup UI 핫스왑 + Korean geofencing (ADR-018) + T108 N150 병행 (ADR-023) + LBS + 법무 |
| `v1.1.0+` | post-Sprint 6 | PWA / 푸시 / `kor-travel-concierge` (ADR-020)                                                                          |

자세히는 `docs/sprints/README.md`.

## AI Agent 작업 진입 절차

새 세션 시작 시 정확히 이 순서로:

1. **`CLAUDE.md`** — 정본 위치 안내
2. **본 파일 `AGENTS.md`** — 작업 룰, DO NOT, 책임 경계
3. **`SKILL.md`** — 도메인 어휘 + 자주 묻는 작업 표
4. **`docs/agent-guide.md`** — 결정·기록 5종 + ADR 규약 + PR 워크플로
5. **`docs/sprints/README.md`** — 현재 Sprint 위치 확인
6. **`docs/resume.md`** — "다음 한 작업" + 진척도
7. **최신 journal 3건** — 직전 컨텍스트. 아직 접히지 않은 조각
   (`python3 ../kor-travel-common/tools/fragments.py --root . print journal`, 머지 순서) → `docs/journal.md` 상단 순
   (`docs/tasks-rule.md` §11.4)

작업 종류별 다음 진입 문서:

| 작업 종류                                                    | 추가 진입 문서                                                                                                                                                                                                                                                                                                                |
| ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API endpoint 신규/수정                                       | `docs/api/<domain>.md` → `docs/api/common.md` → `docs/data-model.md` + rate limit: `docs/architecture/http-rate-limit-postgres-bucket.md`                                                                                                                                                                                     |
| DB schema 변경                                               | ADR-071(migration forward-only, 운영 DB 재기준화 없음) → `docs/postgres-schema.md` → `docs/conventions/database.md` → `docs/data-model.md` + 파기 migration: `docs/architecture/pii-retention-destruction.md` 결정 7, 이력: `docs/architecture/alembic-rebaseline-0100-0101.md`(종전 ADR-065)                                 |
| `kor-travel-map` OpenAPI 호출 — feature 데이터               | `docs/kor-travel-map-integration.md` → 라이브러리 저장소 `docs/pinvi-rest-api.md` + feature 상태 표시: `docs/architecture/trip-poi-feature-resolution-states.md`, 계약 재vendor: `docs/architecture/map-service-provenance-artifact.md`, cache target token: `docs/architecture/cache-target-command-consumer-scope-split.md` |
| Geocoding (주소/좌표/행정구역) — kor-travel-geo v2 REST 직접 | `docs/integrations/kor-travel-geo.md` (ADR-025) → `docs/architecture/geocoding-open-decisions.md` + 좌표 범위: `docs/architecture/coordinate-range-rectangles.md`                                                                                                                                                             |
| 외부 통합 (Resend/OAuth/Telegram/AI companion 호출 계약)     | `docs/integrations/<service>.md` → `docs/compliance/data-policy.md` + Kakao/Naver: `docs/architecture/external-place-providers-display-only.md`, 상세 외부 보강: `docs/architecture/feature-detail-card-projection.md`, 날씨: `docs/architecture/weather-source-kor-travel-weather.md`                                        |
| Frontend UI                                                  | `docs/architecture/frontend.md` → `docs/design/marker-palette.md` → 루트 `DESIGN.md` + trip 지도 마커 색·일자 값: `docs/architecture/trip-day-display-model.md`, 지도 라이브러리 갱신: `docs/architecture/web-map-client-vworld-map-web.md`, 프로덕션 빌드: `docs/architecture/nextjs-production-build-webpack.md`            |
| 모바일 앱 (`apps/mobile`)                                    | `docs/architecture/expo-implementation-plan.md` → `docs/architecture/mobile-dev-client-eas-baseline.md` (ADR-043) → `docs/architecture/mobile-map-engine-vworld-map-rn.md` (ADR-044) + 키 발급: `docs/architecture/mobile-vworld-key-runtime-policy.md`                                                                       |
| 장소 상세 출처·라이선스 표시                                 | `docs/compliance/data-sources-license-notice.md` → `docs/compliance/place-source-image-license-display.md` → `docs/compliance/unverified-heritage-images.md` → `docs/architecture/place-wikipedia-introduction.md` → `docs/architecture/map-secondary-sources-display.md`                                                     |
| Admin 콘솔                                                   | `docs/api/admin.md` → `docs/runbooks/admin.md` → `docs/spec/v8/04-admin.md` + 카테고리 표시 보정: `docs/architecture/category-mapping-presentation-override.md`                                                                                                                                                               |
| 추천 여행 (curated trip plan / Notice plan)                  | `docs/architecture/notice-plans.md` → `docs/architecture/curated-trip-plan-sources.md` → `docs/architecture/curated-trip-plans-naming.md` → `docs/architecture/notice-plan-domain-migration.md`                                                                                                                               |
| ETL asset                                                    | `docs/runbooks/etl.md` → `docs/architecture/dagster-etl-bridge.md` + app-owned job 표준: `docs/architecture/app-owned-dagster-job-standard.md`                                                                                                                                                                                |
| 인프라 / 배포                                                | `docs/runbooks/{local-dev,docker-app,deploy}.md` + 운영 도메인·시크릿: `docs/runbooks/ops-domain-env-injection.md`, 포트: `docs/runbooks/local-port-policy.md`, DB bootstrap 접속 대상: `docs/architecture/shared-postgres-bootstrap-endpoint.md`                                                                             |
| 개발 환경 셋업 / 검증 실행 (Linux git + CodeGraph)           | `docs/agent-workflow.md` (런북) → `docs/dev-environment.md` → `docs/runbooks/codegraph-worktrees.md` (정책 원문: `docs/runbooks/linux-only-dev-environment.md` 종전 ADR-051, `docs/runbooks/codegraph-agent-worktrees-policy.md` 종전 ADR-017)                                                                                |
| 환경/도구 실패가 의심될 때                                   | `docs/agent-failure-patterns.md` (git 포인터·PATH shim·런처·escape·통합테스트 함정)                                                                                                                                                                                                                                           |
| 컴플라이언스 (PII/위치)                                      | `docs/compliance/{lbs-act,pipa}.md` → `docs/architecture/user-location.md` + 위치 획득: `docs/architecture/user-location-acquisition.md`, 좌표 출처·동의 게이트: `docs/architecture/location-coord-source-consent-gate.md`, 보존기한 파기: `docs/architecture/pii-retention-destruction.md`                                   |
| 테스트 작성                                                  | `docs/conventions/testing.md` → 해당 도메인 문서                                                                                                                                                                                                                                                                              |

## 작업 단위 / 커밋 / PR

`docs/agent-guide.md` §7 (변경 분류별 체크리스트)과 §7.5 (PR 워크플로) 따른다.
**main 직접 push 금지** (`docs/runbooks/pr-only-workflow.md`, 종전 ADR-007). 모든 변경은
feature branch + PR.

브랜치 명명: `feat/<topic>` / `fix/<topic>` / `chore/<topic>` / `docs/<topic>` /
`refactor/<topic>` / `adr/<short>` / `agent/<agent>-<topic>` (종전 ADR-017 worktree
정책 — `agent` = `claude` / `codex` / `antigravity`).

### Sprint 4까지 PR 리뷰·수정·머지 운영

Sprint 4 완료 전까지 새 PR이 올라오거나 draft가 `ready_for_review`로 전환되면
`docs/runbooks/pr-review-sprint4.md`를 따른다. `.github/workflows/codex-pr-monitor.yml`은
외부 API key 없이 5분마다 열린 PR을 감시하고, 최신 head SHA review reminder 마커가
없는 PR에 리뷰 필요 알림을 남긴다. 실제 리뷰는 에이전트 또는 사람이 수행한다.

- 리뷰 후 상세 코멘트를 남기고, 필요한 코드 수정까지 직접 수행한다.
- 변경량 최소화보다 Sprint 1~4를 버틸 장기 설계 정합성을 우선한다.
- 올바른 수정 위치가 `kor-travel-map`, `maplibre-vworld-react`, `python-kraddr-base / kor-travel-geo / python-kraddr-gop`,
  provider 라이브러리라면 해당 저장소 PR을 먼저 만들고 머지한 뒤 Pinvi를 sync한다.
- Pinvi PR merge는 차단 코멘트, 검증, 문서/journal 조각, 기반 라이브러리 sync가
  끝난 뒤 수행한다.

### 운영 도메인 / 시크릿 비노출

정책 원문은 `docs/runbooks/ops-domain-env-injection.md`(종전 ADR-047)다.
이 repo는 **공개**다. 운영 도메인(개인 dynamic-DNS)·시크릿·운영 노드 접근(IP/SSH/hostname)을
추적 파일에 커밋하지 않는다. 실제 값은 gitignore된 `infra/.env.prod`(템플릿
`infra/.env.prod.example`)와 운영 노드의 `kor-travel-docker-manager/.env`에만 둔다. 추적 문서/예시는
`*.example.com` placeholder로만 쓴다. CI 빌드의 `NEXT_PUBLIC_PINVI_API_URL`은
`secrets.NEXT_PUBLIC_PINVI_API_URL`에서 받는다. Dagster webserver는 12802 고정(`apps/etl/Dockerfile`,
compose profile `etl`). 운영 배포는 GHCR 없이 운영 노드에서 `ktdctl pinvi --build`(로컬 빌드)로
한다(`docs/runbooks/deploy.md`).

#### prod 배포 & 민감 운영 노트 (LOCAL ONLY)

**prod(n150) 배포 절차·접속·반복 함정의 정본은 `docs/deploy-runbook.local.md`**(gitignore된 로컬
전용, 민감정보 포함)에 있다. 운영 노드 접근(IP/SSH/hostname)·실 도메인·반복된 배포 실수를 상세
기록한다. 배포/운영 작업 전 반드시 먼저 읽고, 새 배포 실수는 그 incident log에 append한다. 이 런북은
커밋되지 않으므로 **각 git worktree에도 같은 경로로 복사**해 둔다(`.env.mcp-telegram`과 같은
per-worktree 로컬 파일 운영). kor-travel-concierge `docs/deploy-runbook.local.md`와 동일 패턴.

#### remote 푸시 전 보안 감사 (필수 절차)

`git push` / PR 생성 **직전 반드시** 아래를 수행한다(WSL bash). **하나라도 걸리면 푸시 중지** 후 원인 제거.

1. **스테이징 파일 점검**: `git diff --cached --name-only`에 `*.local.md`, `.env`(`.env.example` 제외),
   `.env.prod`/`.env.production`, `.env.mcp-telegram`, 키/시크릿/덤프 파일이 **없어야** 한다.
2. **diff 비밀 스캔**(이 파일은 커밋되므로 **실제 호스트/도메인/IP/비밀번호 같은 구체 값을 여기 적지 않는다**):

   ```bash
   git diff --cached -U0 | grep -nEi '(api[_-]?key|secret|password|passwd|token|pbkdf2_sha256|AKIA[0-9A-Z]{16}|BEGIN [A-Z ]*PRIVATE KEY)' && echo '⛔ 의심 항목 — 푸시 중지' || echo '✅ 일반 비밀 패턴 없음'
   ```

   - 매칭이 나오면 placeholder인지 실제 값인지 확인하고, 실제 값이면 제거하거나 `*.local.md`/`.env`로 옮긴다.
   - **프로젝트별 민감 문자열**(prod 호스트 IP·라우터·도메인·SSH 사용자 등)은 `docs/deploy-runbook.local.md`의
     "푸시 전 추가 스캔" 패턴으로 함께 검색한다(그 값들은 런북에만 두고 커밋 파일엔 절대 적지 않는다).

3. **`*.example`은 placeholder만**, 신규 파일이 로그/덤프/백업 같은 비밀 운반체가 아닌지 확인.
4. 통과하면 푸시. 이 절차는 매 푸시 전 실행하며 자동화/생략하지 않는다(kor-travel-concierge AGENTS.md 동일 패턴).

### Telegram 작업 완료 알림 MCP

각 에이전트 worktree의 MCP 설정(`claude.json` / `.codex/config.toml` /
`.gemini/mcp.json` / `antigravity.json`)에는 `mcp-telegram` 서버를 등록한다. Telegram
credential은 각 worktree 루트의 로컬 파일 `.env.mcp-telegram`(`API_ID` / `API_HASH`)
에만 저장하고, 이 파일은 `.gitignore`로 커밋하지 않는다(형식은 `.env.mcp-telegram.example`).
tracked 설정은 `scripts/mcp_telegram_start.py` wrapper를 통해 로컬 env 파일을 읽는다.
GitHub Actions secret/워크플로는 쓰지 않는다(T-062 0-secret 정책 유지).

단위 작업이 완료되어 PR을 만들면, 최종 응답 전 `mcp-telegram` MCP의 `send_message`로
Telegram에 간단한 완료 요약과 PR 링크를 보낸다. PR이 없는 문서/로컬 셋업 작업이면 PR
링크 대신 브랜치/커밋 또는 "PR 없음"을 명시한다. 설치·로그인 절차는
`docs/runbooks/codegraph-worktrees.md`, 발송 시점은 `docs/agent-workflow.md` §6.
(kor-travel-map PR #229 동일 패턴.)

## 현재 단계 정책

초기 v2 bootstrap 시기의 "코드 작성 금지" 규칙은 Sprint 1 진입 전까지의 임시
제약이었다. 현재 기준선은 **Sprint 1~4 완료 및 `v0.1.0` 릴리즈 완료
(2026-06-13 tag/GitHub Release), 이후 post-v0.1.0 `Unreleased` 보강 진행 단계**다.

- `apps/`, `packages/`, `infra/`, `docs/` 변경이 모두 가능하다.
- 다만 변경 범위는 accepted ADR(번호 색인에 accepted로 적힌 옮긴 결정 포함), 현재 Sprint
  목표, 책임 경계(Pinvi vs `kor-travel-map`)를 넘지 않아야 한다.
- 문서만 바꾸는 PR이라도 journal 조각(`docs/journal.d/`), `docs/tasks.md` 중 관련 추적 문서를
  함께 갱신한다.
- **journal·CHANGELOG 조각** (`docs/tasks-rule.md` §11): PR은 `docs/journal.md`·`CHANGELOG.md`를
  직접 고치지 않고 `docs/journal.d/<브랜치의 / 를 - 로>.md`(첫 줄 `## YYYY-MM-DD (agent) — 제목`,
  후속 단계는 `- 다음:` 줄)와, 사용자 가시 변경이면 `changelog.d/<같은 이름>.md`(`- ` 불릿만)를 더한다.
  `docs/resume.md`는 PR마다 고치지 않는다(접기 PR·소유자 우선순위 변경 때만). 조각은 Claude가
  docs 전용 접기 PR에서 `python3 ../kor-travel-common/tools/fragments.py --root . apply`로 머지 순서대로 정본에 접는다.
  CI `doc-fragments`가 정본 직접 추가·main에 있는 조각 수정을 거절한다.

코드 작성 요청이 들어오면:

1. 사용자 의도와 대상 계층 확인
2. 관련 ADR·설계 문서 / Sprint 문서 / 도메인 문서 확인
3. 영향 범위 평가 (`codegraph_explore` 우선)
4. 테스트 추가 또는 기존 테스트 보강
5. 구현
6. 검증 + journal 조각/tasks/decisions/`changelog.d/` 조각 해당 항목 갱신

## 작업 흐름 룰 요약

- 명확한 의도가 없으면 추측하지 말고 `AskUserQuestion`(4지선다 + Other) 사용.
- 여러 파일·DB schema·서비스 경계를 건드리면 `docs/execplan/<task-name>.md`를
  작성/갱신한다.
- 의미 있는 변경은 테스트와 문서 갱신을 포함하고, 실행한 검사 명령과 환경
  (Linux / N150)을 보고한다.
- 유사한 실수가 반복되면 원인과 재발방지 기준을 관련 문서/runbook/skill에 남긴다.
- Docker, Compose, PostgreSQL/PostGIS, Dagster, backend test, Alembic 검증은
  Linux에서 실행한다.
- 보안/인증/DB/공간/Dagster/Telegram/외부 API/PWA/AI companion/소셜 로그인 변경은
  관련 문서와 모듈 경계를 먼저 읽는다.
- 제품 의사결정이 저장소에서 추론 불가능할 때만 멈추고 묻고, 그 외에는 안전한
  가정을 문서에 남긴다.
- 정합성 게이트(Coverage, OpenAPI drift, lint, mypy, lint-imports)는 코드 작성
  단계 진입 후 CI에 박는다.

## 책임 경계 (Pinvi vs `kor-travel-map`)

### Pinvi 책임 (본 저장소)

- 사용자/세션/인증 (이메일·소셜·OAuth)
- 여행 계획 도메인 (Trip, Day, POI 첨부, curated trip plan/Notice plan 호환 API,
  Pinvi-native 큐레이션, kor_travel_map `curated_features` 1:1 import 소비, 공유)
- Admin 콘솔 (사용자/엔티티/콘텐츠/파일)
- 사용자 대면 UI (Next.js + `vworld-map-web` 기반 지도)
- Dagster orchestration (Pinvi 자체 `app` schema job + 외부 서비스 갱신 트리거, app-owned job
  표준은 `docs/architecture/app-owned-dagster-job-standard.md`(종전 ADR-050))
- 파일 스토리지(RustFS) 운영 API
- 외부 통합 (Telegram, Resend, 소셜 로그인 provider, AI companion 호출 계약)

### `kor-travel-map` 책임 (별 저장소, OpenAPI API/Admin)

- Feature 정규화 / `feature_id` 생성 / SourceRecord 관리
- Postgres schema `feature` / `provider_sync` 의 DDL과 raw SQL
- Provider 원천 → DTO 변환 (VisitKorea, OpiNet, MOIS, ... / 날씨는 이관 예정 — 아래)
- Record Linkage / dedup queue
- 지도 좌표·CRS 정책 (`coord_5179` 반경 검색 등)
- Coverage / 정합성 / OpenAPI gate (자체 CI)

### `kor-travel-weather` 책임 (별 저장소, 공개 REST — 유일한 날씨 소스, ADR-068)

- 날씨 provider 원천 → DTO 변환 (KMA, AirKorea, KHOA, 산림청, 도로공사, 상용 provider)
- 날씨 사실 저장·보존, location 카탈로그와 `location_id` 안정성
- 좌표 → 관측/예보 지점 해석(`/v1/weather/resolve`)

Pinvi는 이 서비스의 공개 REST를 **소비만** 한다. 날씨 원천 파싱을 Pinvi에 작성하지
않는 원칙은 `kor-travel-map`과 동일하며, 위임처만 바뀐다. **이관 완료(T-365,
2026-09-18)** — `kor-travel-map`에는 날씨 관련 코드가 남아있지 않다. 기상청
커버리지 게이트(G-1)는 원래 기준 미달(~9%)인 채로 사용자 결정에 따라 영구
수용했다 — `docs/integrations/kor-travel-weather.md` §7-4.

본 저장소의 코드가 위 책임을 침범하지 않는지 모든 PR에서 자가 검토한다.

ADR-077의 Map weather 플래그가 켜지면 관리자 weather-values도 사용자와 같은 Map 관측·예보를 읽고 특보만 직접 조회한다(#675). Map에 없는 원천 dataset_key는 null이며 false 지연 신호를 fresh로 단정하지 않는다.

## 신규 ADR 작성 시

먼저 ADR 대상인지 `docs/decisions.md` 머리의 축 규칙·세 질문으로 확인한다. 아키텍처 결정만
ADR로 쓰고, 기능·원천·화면 단위의 설계와 구현 세부는 설계 문서(`docs/architecture/`)·PR 본문에
쓴다. ADR이면 `docs/decisions.md`의 번호 색인 절 바로 위에 ADR-NNN을 추가한다. 다음 번호는 그
파일의 "다음 ADR 번호" 절이 정본이고 같은 PR에서 그 절도 갱신한다. `kor-travel-map`의 ADR과
충돌·연계가 있으면 양쪽 ADR이 서로 참조한다 (예: `관련: kor-travel-map ADR-022`).

## 참고

- Skill 라우팅, 커밋 규약, PR 본문, 핸드오프 프로토콜은 `docs/agent-guide.md`.
- 자주 묻는 작업, 도메인 어휘, DO NOT 목록(§4)은 `SKILL.md`.
- 진입 안내는 `CLAUDE.md`.

ADR-078은 여행 휴지통30일·보존 첨부 과금·영속 업로드/GC를 정의하고, 영구 정리의 실행은 ADR-083(운영자 승인 뒤 예약 실행)을 따른다(#667). 운영 최종 검증은 Claude Code가 담당한다.

## 2026-11-11 공통 UI·모바일 스타일 이관

사용자 승인으로 관리자 표/Radix 프리미티브는 @kor-travel/ui0.2.0을 소비한다. 모바일은 NativeWind5.0.0-rc.1/react-native-css3.1.0-rc.1 및 웹과 동일 Tailwind/PostCSS4.3.5로 이관한다(ADR-079). 실제 검증과 한계는 docs/reports/mobile-nativewind5-20261111.md에 기록한다.

지도3종은 core1.0.1/web1.0.3/RN1.0.1, immutable source9a7a348b02d61969b394c681b024d5851eef836b이며 GPL-3.0-only LICENSE/NOTICE/src를 포함한 동일 tarball을 공유한다. root/web/mobile 상대 file 경로와 SHA512는 각 common-artifacts.json 및 root lock으로 검증한다.

2026-11-12 공개 Dialog/ConfirmDialog와 AppShell 더보기도 common Radix 어댑터로 이관했다. 별도 portal/trap/inert/scroll/전역dismiss 엔진은 사용하지 않는다. 실제 c8 단일pack·잔여gate는 docs/reports/common-unification-20261111.md가 정본이다.
