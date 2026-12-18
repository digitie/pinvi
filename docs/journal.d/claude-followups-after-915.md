## 2026-12-18 (claude) — #915 후속 두 건 기록(코드 변경 없음)

#915(`d4865ba0`, common 1.8.1 · ui 1.6.1 채택)에서 남긴 두 가지를 `docs/tasks.md`에 열린 항목으로 올리고 계획을 적는다.
이 PR은 기록만 한다.

### 1. T-ADMIN-ROLES-ISSUE-METRIC — 역할 형식 오류를 지표로

- 지금: 관리자 셸은 `useAdminIdentity`(`apps/web/lib/admin-identity.ts`) → common `useAdminRoles`/`AdminRolesNotice`/`hasAdminRole`
  (`@kor-travel/ui/admin-roles-notice`, AC-17)로 역할을 읽는다. 형식 오류는 "최소 권한 + 안내"로 처리되지만 집계는
  common의 `console.warn` 한 번뿐이다 — PinVi web에 client 이벤트 지표 경로가 없어 `onIssue`를 넘기지 않았다.
- 계획:
  - 최소 client-issue 지표 경로를 만든다 — 작은 API endpoint(관리자 세션 필요) 또는 이미 있는 수집 경로가 있으면 그것 →
    `apps/api/app/middleware/prometheus.py`와 같은 registry의 Prometheus counter.
  - label은 **issue 종류(닫힌 집합)만**. 응답 본문·역할 값·user id·토큰·URL은 보내지도 label로 쓰지도 않는다. 모르는 종류는
    `other` 하나로 접는다(카디널리티 고정).
  - 남용 방지: 서버 속도 제한(common rate_limit 프리미티브) + client 쪽 페이지당 종류별 1회 중복 제거.
  - `onIssue`는 관리자 layout 한 곳에서만 연결한다(여러 화면이 같은 응답을 해석하므로 각자 넘기면 중복 집계 — 파일 주석 그대로).
  - 참고: digitie/kor-travel-geo PR #707이 geo에 같은 것을 구현 중이다. 머지되면 그 endpoint 모양·label 집합·제한 방식을
    그대로 따르고, 공용화할 만하면 common으로 올리는 것을 먼저 본다.
  - 시험: API 단위(label 집합 밖 값 거절·본문 필드 무시·속도 제한), web 단위(`onIssue`가 한 번만 호출).

### 2. T-BACKUP-STATE-LABELS — 백업 상태 표기 규칙 하나로

- 지금: `/admin/backup`(`apps/web/app/(admin)/admin/backup/page.tsx`)의 상태 필터 option 글자는 common 기본
  `BACKUP_STATE_LABELS`(`검증됨`·`사용 가능`·`읽을 수 없음`)를 직접 읽고, `BackupHistoryTable`은 `stateLabels` 없이 같은 기본값을
  쓴다. common `docs/architecture/consumers.md` §13 PinVi 행은 "필터가 영어 값을 보이므로 `stateLabels`에 같은 값"을 권했고,
  #915 프런트 리뷰가 이를 지적했으나 필터 문구와 맞추려고 한국어로 두었다. 두 화면 요소가 우연히(common 기본값에 기대어)
  맞을 뿐 PinVi가 정한 표가 없다 — common 기본 문구가 바뀌면 e2e(`검증됨`)가 깨진다.
- 규칙(제안): 데이터·필터 `value`·testid·e2e `selectOption`은 영어 엔진 값(`verified`·`available`·`unreadable`)을 유지하고,
  표시는 PinVi가 정의한 `stateLabels` **하나**로만 바꾼다. 필터 option과 `BackupHistoryTable stateLabels`가 같은 상수를 쓴다.
  표시 언어(영어 그대로 vs 한국어)는 착수 때 정하고, 한국어로 가면 common consumers §13 PinVi 행 문구를 함께 고치는 PR을 낸다.
- 영향 범위:
  - `apps/web/app/(admin)/admin/backup/page.tsx` — `stateFilterOptions`, `<BackupHistoryTable stateLabels=…>`
  - `apps/web/e2e/admin-backup.e2e.ts` — `toContainText('검증됨')`(표시 문구), `selectOption('available'|'all')`(value — 유지)
  - `apps/web/e2e/admin-live-backup.live.ts`·`apps/web/e2e/admin-live-matrix.live.ts` — `selectOption('verified')`(value — 유지)
  - `apps/web/e2e/admin-backup-live-mutating.live.ts` — 상태 형 `'available' | 'verified'`(value — 유지)
  - `docs/architecture/backup-restore.md` §149 줄 "서버 최신순, 열 정렬 없음"은 #915 뒤 `sortable`과 어긋난다 — 같은 PR에서 고친다.
  - common `docs/architecture/consumers.md` §13 PinVi 행(표시 언어를 한국어로 정하면)
- 다음: 두 항목 모두 착수 전. 1은 geo #707 머지 여부를 먼저 본다.
