## 2026-12-18 (claude) — #915 후속: 역할 형식 오류 지표 · 백업 상태 표기 규칙 (#919)

#915(`d4865ba0`, common 1.8.1 · ui 1.6.1 채택)에서 남긴 두 가지를 구현했다.

### 1. T-ADMIN-ROLES-ISSUE-METRIC — 역할 형식 오류를 지표로

- 설계는 kor-travel-geo #707(`f70a91bd`)을 그대로 따랐다: 닫힌 `issue` 라벨 5값(`missing`·`not-array`·`invalid-entry`·
  `unknown-role`·`too-many`) + dropped counter, 로그인 필요, Origin 필수, 512B 본문 상한, 사용자당 5/60s·전체 30/60s,
  beacon → fetch 대체, 페이지 적재당 같은 묶음 1회.
- PinVi 차이: web(Next)에는 Prometheus scrape 경로가 없고 API가 다른 origin(cookie `samesite=lax` + CORS)이다. 그래서
  수집 경로는 이미 중앙 Prometheus가 긁는 API `/metrics`(job `pinvi-api`)다 — `POST /auth/me/roles-issues`
  (`apps/api/app/api/v1/admin_roles_issues.py`, 지표 `apps/api/app/core/admin_roles_issue_metrics.py`).
  - Origin은 `PINVI_CORS_ALLOWED_ORIGINS` 대조. beacon이 CORS 사전 요청 없이 cookie와 나가도록 본문을 `text/plain`으로
    보내고 서버는 content-type과 무관하게 JSON을 읽는다(그 경로의 위조는 Origin 검사가 막는다).
  - 상한은 worker 메모리(다중 worker면 worker마다 30/60s). 사용자 키는 user id 해시 앞부분만 창 동안.
  - web 보고기 `apps/web/lib/admin-roles-issue-report.ts`는 `ApiClient`를 거치지 않는다(401 → 로그인 이동이 관측 실패에
    붙지 않게).
- 지표: `pinvi_web_admin_roles_issues_total{issue}`(다섯 child 0부터) · `pinvi_web_admin_roles_issue_reports_dropped_total`.
- `onIssue`는 layout 한 곳(`useAdminIdentity(..., { onIssue: reportAdminRolesIssue })`)이고, `/auth/me`가 **성공한 본문**일
  때만 연결한다 — 요청 실패(5xx·연결 실패)면 `query.data`가 없고 `pending`이 false라 공용 parser가 `missing`으로 읽는데,
  그건 형식 결함이 아니다(geo의 "`sessionRoles: null`은 세지 않는다"와 같은 자리). 화면 처리는 그대로.
- 경보 정본 `infra/prometheus/alerts.yml` `PinviWebAdminRolesIssue` — geo `GeoUiAdminRolesIssue`와 같은 식
  `sum by (issue) (increase(pinvi_web_admin_roles_issues_total{job="pinvi-api"}[1h])) > 0`, `for:` 없음, `warning`.
  지표·job 이름은 `apps/api/tests/unit/test_prometheus_alert_rules.py`가 코드와 대조한다. 평가는 n150 중앙 Prometheus라
  운영 반영은 PinVi 배포 뒤 Manager 사본 `config/prometheus/rules/pinvi.yml`(머리 `# source: pinvi@<배포 sha>`) + prometheus
  재생성이다.
- 공용화: reporter·route·limiter가 geo와 PinVi에 둘로 복제됐다 — common 승격 할 일은 kor-travel-common draft [#268](https://github.com/digitie/kor-travel-common/pull/268)(T-225)에 기록했다.

### 2. T-BACKUP-STATE-LABELS — 백업 상태 표기 규칙 하나로

- **소유자 결정 2026-12-18**: 화면 표시는 한국어(검증됨·사용 가능·읽을 수 없음), 데이터·필터 value·testid·e2e
  `selectOption`은 영어 엔진 값.
- PinVi 표 `apps/web/lib/admin/backupStateLabels.ts`(`PINVI_BACKUP_STATE_LABELS`, schema enum과 `satisfies`로 1:1)를 상태 필터
  option과 `BackupHistoryTable stateLabels`가 함께 쓴다 — common 기본 `BACKUP_STATE_LABELS` 문구가 바뀌어도 화면·e2e는 그대로다.
- e2e 4개: mocked `admin-backup.e2e.ts`는 표시 글자를 PinVi 표에서 읽고(option 글자·두 상태 배지) value로 고른다. live 3개는
  value 그대로 두고 규칙 주석, `admin-live-backup.live.ts`의 낡은 "열 정렬 없음" 주석을 고쳤다.
- `docs/architecture/backup-restore.md` §5.2의 "서버 최신순, 열 정렬 없음"을 `sortable` 현실과 표기 규칙으로 고쳤다.
- common `docs/architecture/consumers.md` §13 PinVi 행 문구 갱신은 common draft #268의 할 일로 기록만 했다.

### 검증

- 소유자 지시로 로컬 시험은 돌리지 않았다(CI가 게이트). push 전 정적 검사만: web lint·typecheck·doctor, API ruff check·
  ruff format --check·mypy --strict.
