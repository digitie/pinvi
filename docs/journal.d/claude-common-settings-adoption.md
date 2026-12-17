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
- 미검증: Common 1.5.0·1.7.0이 아직 발행 전이라 로컬에서 만든 미서명 tarball을 node_modules에만 풀어 type-check·단위 시험을
  돌렸다. vendor·lock·`common-artifacts.json`은 1.4.0 그대로이므로 CI는 교체 전까지 실패한다. 브라우저 e2e는 교체 뒤 실행한다.
- 다음: Common 1.5.0 발행 뒤 `update_frontend_artifacts.py --consumer pinvi --workspace apps/web --shared-workspace apps/mobile`로
  ui·tokens·toast 1.5.0 핀(vendor tgz·lock integrity·common-artifacts.json 3곳·워크플로 common ref)을 교체하고 e2e(admin-common-shell 등)를 돌린다.
