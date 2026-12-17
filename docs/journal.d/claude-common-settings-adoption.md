## 2026-12-17 (claude) — 관리자 메뉴·rail·권한 표시를 Common 1.5.0 공통 규칙으로 정렬(T-223 채택)

- 배경: 소유자 지시 "pinvi는 다른 프로젝트와 메뉴명과 구성이 달라". Common T-223(PR #248)이 관리자 주 메뉴 순서·이름
  (`@kor-travel/ui/admin-menu` `buildAdminMenu`, AC-1~AC-5), rail 하단 계정·권한(`./admin-identity` `AdminIdentity`, AC-6),
  브랜드 색 어두운 rail(`AdminShell railTone="brand"`, AC-7)을 정했다.
- 메뉴: 홈(대시보드) → 사용자·권한(사용자, 역할, MCP 토큰) → 여행·콘텐츠(여행, POI, 추천 여행, Feature 제안) →
  신뢰·안전(보안 사고, 어뷰징, 모더레이션, 정보주체 요청, 감사 로그) → 지도 데이터(Feature 목록, 중복 검토, 공급원 동기화,
  정합성 점검, 카테고리 매핑, 참조 조정 증거) → 수집 파이프라인 → 모니터링 → 앱 확장 칸(ETL) → 시스템(파일 관리, 백업,
  보존 정책, 이메일 큐, 시스템 상태, Grafana, 시드·리셋(개발용)). href·`admin-nav-*` testid·링크 수(35)는 그대로다.
  `/admin/incidents`는 PIPA 보안 사고 대응 화면이라 "신고"가 아니라 "보안 사고"로 했다. 같은 영어 제목을 쓰던 페이지 제목도
  한국어로 바꿨다(상단 바 "영역 - 페이지"가 그룹 이름을 따른다).
- rail: `railTone="brand"`를 켜고 rail 안 brand의 앱 토큰(`text-ink`·`text-muted`)과 로그아웃 class를 `kt-` 토큰으로 옮겼다.
  `globals.css`의 drawer 선택자는 브랜드 입력값(`--kt-brand*`, font, `--primary`)만 건다 — 비계층 규칙이 표면·글자 토큰
  (`--kt-surface-card: #ffffff` 등)을 drawer에 걸면 공통 rail 톤(utilities 계층)을 이기기 때문이다.
- 계정 표시: `AdminRailFooter`의 역할 키 원문·이메일 tooltip을 `AdminIdentity`(이메일 표시 + 권한 라벨)로 바꿨다.
  `adminIdentityRoles`가 admin 관리자, operator 운영자를 주고 cpo는 "개인정보 보호책임자", `user`는 관리자 역할이 아니라 뺀다(AC-11).
  `data-testid="admin-me"`는 유지하고 e2e는 `aria-label` 대신 보이는 이메일·라벨을 확인한다.
- 설정: PinVi 관리 화면에는 공용 설정 구역(공개 API 키, 로그인 기록, 비밀값 입력)에 대응하는 화면이 없어 넣지 않았다.
  역할은 이미 있으므로 백엔드 변경도 없다.
- 산출물: Common 발행본(제작 ddee232, 카탈로그 36d305b)을 `update_frontend_artifacts.py --workspace apps/web
  --shared-workspace apps/mobile`로 반영했다. ui·tokens·toast 1.5.0 vendor tgz·lock integrity·`common-artifacts.json` 3곳·
  공통 정책 워크플로 ref(web·mobile guard, api·etl checkout)를 바꾸고 `apps/web/vendor/kor-travel-common-PROVENANCE.md`에 기록했다.
  Python `kor-travel-common`은 `py-v1.7.0` 제작 커밋 SHA(ddee232, `check_versions` immutable tree 규칙)로 api·etl 핀과 `uv.lock`을 올렸다. 원장 상태 값은 카탈로그와 같은
  `CANDIDATE_NOT_RELEASED`다.
- migration `20261218_0116`: Common py 1.7.0 CHANGELOG가 배포 전 `store_patch_sql` 적용을 요구해(운영자 확정
  열·제약·대상 이력 색인·감사 보호 함수) 그 문장을 동결했다(Weather 0064·Geo 0039와 같은 내용). runtime 역할에는 새 두 열의
  UPDATE를 더하고 bootstrap ACL 복구·배포 head 목록·경계 계약 revision 목록·ORM 표 정의를 함께 맞췄다. 0113의 동결 문장이
  설치된 common과 같은지 보던 시험은 0116 대조로 옮기고, 0116 내림이 0113 보호 함수를 되돌리는지 확인한다.
- 0112 동결: 0112는 실행 시점에 설치된 common 생성기(`ledger_upgrade_sql`·`store_upgrade_sql`)를 불러, common 1.7.0에서는
  새 DB만 1.7.0 모양으로 만들어져 운영 DB(1.6.0 모양)와 갈라지고 0116이 두 경로에서 다르게 동작한다(지문 시험
  `test_0112_ddl_fingerprint_is_pinned`가 잡았다). py 1.6.0 출력을 runtime 역할 자리표시자와 함께 `_FROZEN_DDL`로 동결해
  지문은 그대로(`7aac1585…`) 두고, 0112가 common을 import하지 않는지 시험한다. 실제 PG에서 새 DB→head와
  main 코드(common 1.6.0)로 0115까지 올린 DB→새 코드로 0116의 `pg_dump --schema-only`가 같았다(덤프의 `\restrict` 토큰만 다름).
  0116→0115 내림은 원래 0115와 비교해 `resolved_by` 검사가 열 안 검사가 아닌 별도 `NOT VALID` 제약이 되는 차이만 있다(의도).
- 다음: 배포 시 API migration(0116)을 앱보다 먼저 적용하고 웹·API·ETL 이미지를 다시 만든다. 환경 변수·헤더 변경은 없다.
