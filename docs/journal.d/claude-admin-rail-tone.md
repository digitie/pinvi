## 2026-12-19 (claude) — 관리자 rail 색 톤을 PinVi 팔레트로 되돌림

80718c94 배포 뒤 소유자 보고: PinVi 관리자 화면이 Docker Manager 관리자와 같은 색 톤으로 보인다.

- 원인: #916(`a56c28a6`)이 공통 AC-7대로 `AdminShell railTone="brand"`를 켰다. 공통 `ADMIN_RAIL_TONE_CLASS`는
  `--kt-rail-*`가 비면 `--kt-brand` 색상(hue)만 받아 밝기 0.29·채도 0.6배의 어두운 rail을 만든다
  (`oklch(from var(--kt-brand) 0.29 calc(c*0.6) h)`, 선택 항목은 0.95 옅은 알약). PinVi cta `#e00b41`(hue≈18)와
  Manager Ember `oklch(64.6% 0.222 41.1)`은 이 식에서 둘 다 어두운 적갈색 rail + 옅은 살구색 선택으로 수렴한다.
  본문(상단 바·표·배지)은 이미 PinVi 팔레트 매핑이라 바뀌지 않았고, 화면 왼쪽 전체를 차지하는 rail이 톤을 결정했다.
  tokens 1.4.0→1.6.1은 버전 문자열 외 값 변화가 없다.
- 고침: AC-7이 허용한 조정 경로 `--kt-rail-*`로 d64c3fe1(common 1.4.0 `surface`) 모습을 지정했다 — 흰 면(canvas)·ink 글자·
  muted 보조 글자·admin-subtle/muted hover·press·admin-line 경계·cta 포커스·**cta 단색 선택 + 흰 글자**(`selection="solid"`와
  같은 값). `railTone="brand"`는 유지한다. drawer는 Portal이라 같은 입력을 drawer 선택자에도 건다.
- 가드: `apps/web/tests/adminRailTone.test.ts` — rail 입력 10개가 PinVi 팔레트 hex로 풀리는지, 글자 쌍 AA(4.5)·포커스 3:1,
  `railTone="brand"` 유지, drawer 선택자 포함을 globals.css·design-tokens theme.css에서 직접 계산해 잠근다.
- common 쪽 남은 점(이 PR에서 고치지 않음): ① 기본 식이 hue만 다르게 해 따뜻한 hue의 앱끼리 구분이 사라진다(PinVi·Manager).
  ② `ADMIN_RAIL_TONE_CLASS`가 `--kt-destructive`(0.82)·`--kt-destructive-tint`(0.4)를 어두운 면 전제로 고정해 `--kt-rail-*`로
  밝은 rail을 만든 앱은 메뉴 경보 숫자(`alertCount`) 알약이 어두운 알약이 된다(알약 안 대비는 유지). PinVi는 `alertCount`를 쓰지 않는다.
  ③ AC-7 문구는 "어두운 면"을 MUST로 적었지만 조정 경로가 밝은 값을 막지 않는다 — 앱 고유 톤 허용 범위를 standard에 명시할 필요.
