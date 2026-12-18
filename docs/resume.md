## 2026-12-12 (claude) — 여행 상세 패널 정보 밀도 개편 + 여행 기간 7일(T-TRIP-DETAIL-COMPACT) — 다음 한 작업

- 브랜치 `agent/claude-trip-detail-compact`. 세부는 journal 같은 날짜 항목.
- 다음 한 작업: CI(통합 테스트 포함) green → N150 mocked e2e(trip-detail·collab·mutations·actions) → 리뷰 → 머지 → API·web 배포.

## 2026-12-12 (claude) — kor-travel-common 핀 088fa94(py 0.1.0.dev7, heartbeat H1 B) — 다음 한 작업

- 브랜치 `claude/h1-common-heartbeat-pin`. 세부는 journal 같은 날짜 항목.
- 다음 한 작업: 머지 → Manager `pinvi-dagster-code-server` heartbeat 전환과 함께 배포.

## 2026-12-12 (claude) — HTTP healthcheck curl exec 형식(H1 A) — 다음 한 작업

- 브랜치 `claude/h1-healthcheck-curl`. 세부는 journal 같은 날짜 항목.
- 다음 한 작업: CI green → 리뷰 → 머지. 배포 전 Manager compose `pinvi-web`에 `healthcheck.test`(같은 argv, URL
  `http://127.0.0.1:${PINVI_WEB_PORT:-12805}/`)와 `init: true`가 있어야 한다 — 없으면 이미지 기본(3000)을 물어 unhealthy.

## 2026-12-12 (claude) — n150 PinVi 개선 회차(T-N3-PINVI) — 다음 한 작업

- 브랜치 `claude/n3-pinvi-perf`. delta 창(05:34→06:35Z)·py-spy 결과와 바꾼 것(위치 감사 outbox drain 깨우기 + 안전망 30초,
  Prometheus multiprocess 파일 `/dev/shm`)은 journal 같은 날짜 항목.
- 다음 한 작업: CI green → 리뷰 → 머지 → pinvi-api 배포 → (1) 1시간 delta에서 `pg_try_advisory_xact_lock` 약 3,600 → 약 120/시간,
  (2) API 주 thread D 상태 표본(`file_update_time`·jbd2)이 0인지, (3) 컨테이너 env `PROMETHEUS_MULTIPROC_DIR=/dev/shm/pinvi-prometheus`이고
  `stat -f -c %T $PROMETHEUS_MULTIPROC_DIR` = `tmpfs`, `/metrics`가 그대로 나오는지 확인.

## 2026-12-12 (claude) — Expo SDK 58 patch 정렬(mobile-doctor 외부 drift) — 다음 한 작업

- 브랜치 `claude/mobile-expo-sdk58-align`: expo 58.1.3·expo-router 58.1.0 등 6개 정확 핀 + lockfile, `react-native`는 Common 고정(0.88.1)
  때문에 `expo.install.exclude`로 뺐다. expo-doctor 20/20. 다음 한 작업: 이 PR 병합 뒤 H1 B #865를 main에 맞춘다.

## 2026-12-12 (claude) — Dagster run 비용 절감·pinvi-api Prometheus 정리 복원(T-DAGSTER-RUN-COST) — 다음 한 작업

- 브랜치 `claude/cp-dagster-cost`. Common py dev5(`8216eeb4`) 채택, outbox 점검 job 통합·in-process, planner 5분, run failure
  sensor 120초, 인프라 재시도 sensor 하나(Common T-484a), pinvi-api 진입점 정리. 세부는 journal 같은 날짜 항목.
- 다음 한 작업: CI green → 리뷰 → 머지 → API 이미지 먼저, ETL code server 다음 배포 → 은퇴 instigator 멈춤(runbook etl §4.9) → 24시간 뒤 `job_ticks`·`runs`로 tick/run
  감소와 `pinvi_infra_retry` RUNNING, `PROMETHEUS_MULTIPROC_DIR`(T-N3-PINVI 뒤 `/dev/shm/pinvi-prometheus`)가 재시작 뒤 비는지 확인.

## 2026-12-05 (claude) — Map `3799e0d2` user·admin/full 재vendor(T-FUEL-STATION-REF ②) — 다음 한 작업

- 브랜치 `claude/map-openapi-3799e0d2`. 회전 짝(Map 3799e0d2 + PinVi ef4794c0)이 preflight "rotation pair contract admin digest
  differs"(537ac006… ≠ b6bfe00e…)로 거절돼 맞췄다. 세부는 journal 같은 날짜 항목.
- 다음 한 작업: 머지 뒤 이 머지 커밋을 PinVi 회전 짝으로 다시 preflight → 회전 → T-FUEL-STATION-REF ③(prod 검색 → 주유소 유가 확인).

## 2026-12-05 (claude) — 주유소 장소 상세 유가 칸(T-FUEL-STATION-REF ①) — 다음 한 작업

- 브랜치 `claude/fuel-station-transport-ref`(origin/main 위), PR #863(draft, CI green — 신규 mocked e2e 4건 map-canvas에서 통과). 세부는 journal 같은 날짜 항목.
- Map #1639(`transport_ref.kind="fuel_station"`, #1635 위)에 의존하지만 Map보다 먼저 배포해도 안전하다(모르는 kind → null, 칸은 잠든다).
- 다음 한 작업: PR CI green → 리뷰 → 머지 → Map #1639 머지 뒤 user·admin 재vendor(T-FUEL-STATION-REF ②, "vendored 밖" 단언 제거)
  → Map 배포·PG 주유소 적재 뒤 prod에서 검색 → 주유소 상세 유가 확인.

## 2026-12-05 (claude) — Map `daily_summaries` 퇴역 1단계(trip 요약 weather 직결) — 다음 한 작업

- 브랜치 `claude/weather-daily-direct`, PR #862(draft). 세부는 journal 같은 날짜 항목, 정본 `docs/integrations/kor-travel-weather.md` §10.6.
- 다음 한 작업: CI green(integration `test_weather_via_map.py`는 로컬 미실행) → 리뷰 → 머지 → PinVi 배포 → §10.6 확인(Map 접근 로그
  `sections=daily_summaries` 0건, `sections` 없는 `/nearest`·`/locations/{id}` 0건) → Map에 2단계(`T-STATE-WEATHER-DAILY-RETIRE`) 통보.

## 2026-12-04 (claude) — kor-travel-common ui 0.2.9·tokens 0.1.10 채택 + 눌림 버튼 대비 보정

- web: ui 0.2.8→0.2.9·tokens 0.1.9→0.1.10(mobile은 tokens만), guard common-ref b1367d7(common #106 catalog), pack 6aacddb
  (artifact 15787600427, ZIP digest·SHA256SUMS·SRI 대조 일치). toast는 받지 않는다. Python 핀·정책 checkout ref는 그대로.
- 0.2.9: 공통 `Button` outline·ghost `aria-pressed` 눌림 표시(테두리 primary·배경 accent·글자 accent-foreground·inset 1px
  굵기 단서·hover brand-hover·forced-colors), 지도 칩 해제 coarse 44px(PinVi 미사용).
- 대비(Common CHANGELOG 0.2.9 이관 항목): PinVi는 `--color-accent-foreground`를 Rausch #ff385c로 묶어 tint #ffeef1 위 3.14로
  AA 미달이었다 → `admin-brand-ink` #c8093a(5.27, hover 글자 `--kt-brand-hover` = cta-hover #c8093a도 5.27). 눌림 테두리는
  `border-primary` Rausch 그대로(페이지 #fff 위 3.52). accent 쌍은 공통 Button 눌림·Select·DropdownMenu 항목 강조에서만
  쓰이고 사용자 화면 primary 유틸은 건드리지 않는다.
- 함께 찾은 결함: tokens `shadcn.css`가 `:root`에서 `--primary: var(--kt-brand)`로 정해 root 기본 brand(녹색)로 풀린 값이
  상속돼, 관리자 `--kt-brand` 재정의가 닿지 않았다 — 굵기 단서(`inset … var(--primary)`)가 Rausch 테두리 안쪽에 녹색으로
  그려질 뻔했다. 관리자 범위에서 `--primary: var(--color-primary)`로 다시 묶었다.
- PinVi에는 dark 테마(.dark class·dark-media.css)가 없어 `dark:` 눌림 경로는 켜지지 않는다 — dark 대비는 해당 없음.
- 시험: `e2e/admin-button-pressed.e2e.ts` — 관리자 `<main>`에 실제 `buttonVariants` outline·ghost 켜짐/꺼짐을 심어 계산 색을
  canvas sRGB로 읽고 글자/배경 ≥4.5(쉬는 상태·hover), 테두리/페이지 ≥3, 굵기 단서 색 = 테두리 색, 켜짐≠꺼짐을 잰다.

## 2026-12-04 (claude) — 지도 묶음 후속(키보드·장소 묶음 확대·거품 모양·쌓임, #859 후속) — 다음 한 작업

- 브랜치 `feat/map-cluster-a11y-followups`(origin/main `ddc32d60` = #859 squash 위). 세부는 journal 같은 날짜 항목.
- #859(서버 묶음 거품 층 공용화)는 머지됨. 그 후속 ①~④를 이 PR이 닫는다.
- 다음 한 작업: PR CI green → 리뷰 → 머지 → web 배포 → live NEAR-048·049·050·051
  (`--area nearby --project desktop --project mobile --grep 'NEAR-04[89]|NEAR-05[01]'`).
- 남은 것: 따라가기(위치 동의) 중 장소 묶음 클릭이 시점을 되돌리지 않는지는 live로 보지 못했다(동의·측위가 필요) — Vitest가 본다.

## 2026-12-03 (claude) — 모바일 설치용 APK EAS 빌드 — 다음 한 작업

- 브랜치 `chore/mobile-eas-apk-build`(origin/main `bc62c5a6` 위). 절차 `docs/runbooks/mobile-eas-build.md`.
- 다음 한 작업: 소유자가 EAS `preview`·`production` 환경에 `EXPO_PUBLIC_PINVI_API_URL`(운영 API 주소) 등록 → PR CI green → 머지 →
  `eas build --platform android --profile preview`로 main에서 APK 재빌드 확인 → 실기기 smoke.

## 2026-12-03 (claude) — 여행 지도 줄인 화면 '휴게소' 칩 빈 결과(prod 회귀) — 다음 한 작업

- 브랜치 `fix/trip-view-rest-area-chip`(origin/main `bc62c5a6` 위). 원인·재현은 journal 같은 날짜 항목.
- 다음 한 작업: PR CI green → 적대 리뷰 2인 → 머지 → web 배포 → live NEAR-048(`--area nearby --grep NEAR-048`, desktop·mobile).

## 2026-12-02 (claude) — live NEAR-046·047 휴게소 유가 — 다음 한 작업

- `specs/nearby/rest-area-fuel.live.spec.ts`(#847 머지).
- 2026-12-03 prod N150 실행 2/2 통과(연결률 97.5% = 39/40, 기흥휴게소 상세 방향별 유가 표시) → #847 머지(e5d40b86).
- 2026-12-03 소유자 승인으로 NEAR-046 `MIN_FUEL_PRICE_RATIO_PCT` 50 → 90(브랜치 `test/near046-ratio-90`). 다음 한 작업:
  없음 — 이 묶음(T-REST-AREA-FUEL)은 종결. 연결률이 90% 밑으로 떨어지면 상위(transport 휴게소 0615 연결·Map 적재)부터 본다.
## 2026-12-03 (claude) — T-REST-AREA-REF ② 폴백 걷기 — 다음 한 작업

- 브랜치 `claude/restarea-fallback-removal`(origin/main `df270b79` 위). 세부 `docs/api/transport.md` "휴게소 장소 상세".
- 다음 한 작업: PR CI green → 리뷰 → **transport 휴게소 re-key 배포가 살아 있을 때만** 머지(회전 시점은 coordinator) → 회전 뒤 Map
  상태 job → PG 휴게소 적재(`feature_place_transport_rest_areas_job`) → 휴게소 feature 215건 모두 `transport_ref kind=rest_area`
  확인 → N150 mocked `test:e2e:map-canvas`
  ('휴게소 장소 상세 시트').

## 2026-12-03 (claude) — Expo 58.1.1 정렬(expo-doctor 외부 drift 재발)

- 출처: Expo가 SDK 58 patch를 내 기대 버전이 다시 올랐다(`expo` ~58.1.1, `expo-location` ~58.0.24, `expo-router` ~58.0.34).
  코드 변경 없이 required `mobile-doctor`가 실패해 Aggregate CI를 막았다(#854 등). 2026-11-27 #808과 같은 종류.
- root·mobile `package.json` 정확 핀과 `scripts/check-mobile-styling.mjs` 고정값을 같은 값으로 올리고 lockfile을 갱신했다. lock 변경은
  expo 계열과 그 전이 의존성뿐(`@expo/cli`·`@expo/metro`(중첩 metro 0.88.1)·`@expo/metro-config`·`babel-preset-expo`·`expo-modules-core`·
  `expo-server`·`expo-file-system`·`noxcturnal` 0.2.2 등). npm이 덤으로 올린 `@babel/*`·`react-native-gesture-handler`·`ws`는 요구 범위가
  바뀌지 않아 원래 버전으로 되돌렸다(`npm install --package-lock-only` 재실행해도 lock 불변). 앱 코드 변경 없음.
- 시험(WSL Docker, node 26.13.1·npm 12.0.1): `npm ci`, expo-doctor 20/20, lockfile 무결성·styling guard, mobile check:dependencies·doctor·
  typecheck·lint·test(66)·export:web, `npm ls`, 전체 typecheck·web test.
- 배포: 모바일 다음 앱 빌드. 서버 이미지 영향 없음.

## 2026-12-03 (claude) — 휴게소 정체 변화 PinVi POI 재매핑 도구 — 다음 한 작업

- 브랜치 `claude/poi-remap-restarea`(origin/main `df270b79` 위). 절차 `docs/runbooks/rest-area-identity-remap.md`.
- 다음 한 작업: PR CI green(통합 시험 포함) → 리뷰 → 머지·배포. 실행은 transport re-key 배포 + Map §5 4·4a 뒤 운영자가 Map 짝
  파일을 받아 dry-run → `--apply` → dry-run(remappable 0). Map에 짝 export(`--export-pairs`)를 요청하면 SQL 단계가 빠진다.

## 2026-12-03 (claude) — ETL provider drift 재시도 생략 — 다음 한 작업

- 브랜치 `claude/etl-drift-retry`(origin/main `df270b79` 위). 세부 `docs/runbooks/etl.md` §2.1.
- 다음 한 작업: PR CI green → 리뷰 → 머지 → ETL 이미지 회전. 새 `python-*-api` resource를 ETL에 들이면 helper로 감싸고
  `tests/test_provider_errors.py`의 provider resource 목록에 더한다.

## 2026-12-03 (claude) — Map acf20df8 재vendor — 다음 한 작업

- 브랜치 `chore/revendor-map-acf20df8`(origin/main `d769ede1` 위). 세부 `docs/integrations/kor-travel-map-rest-api.md` 맨 위.
- 다음 한 작업: PR CI green → 머지 → n150 회전(Map acf20df8 + 이 PR 머지 커밋) preflight 재시도 → Map 휴게소 상태 재적재 뒤
  `transport.rest_area_name_fallback` 로그가 0인지 보고 T-REST-AREA-REF ②(폴백 끄고 걷기).

## 2026-12-02 (claude) — 지도 '휴게소' 칩 + 휴게소 장소 상세 — 다음 한 작업

- 브랜치 `feat/rest-area-chip`(origin/main `5df63974` 위 — #848 squash 머지·배포 뒤 rebase). 정상 경로 = Map #1604 `transport_ref`(rest_area) 상태 id, 이름 매칭은 임시 폴백(T-REST-AREA-REF). 설계 `docs/architecture/explore-map-category-chips.md` §9, API
  `docs/api/transport.md` "휴게소 장소 상세". '휴게소 유가' kind 칩·서버 기본 `price` 제거 포함.
- 다음 한 작업: PR CI green → 적대 리뷰 2인 → N150 mocked `test:e2e:map-canvas`('휴게소 장소 상세 시트' 5건 + '탐색 지도 분류
  칩은 휴게소 하나로…') → Map #1604 배포(유가 연결) 뒤 이 PR 배포 → live NEAR-046·047(#847 브랜치, NEAR-047은 '휴게소' 칩 흐름).
  #848은 main에 머지·배포됨(`5df63974`). 모바일 지도 칩은 범위 밖.
## 2026-12-02 (claude) — 휴게소 `fuel_prices` 목록 관용(Map #1604 선행) — 다음 한 작업

- 브랜치 `fix/rest-area-fuel-prices-list`(origin/main `7193cd1b` 위, PR #848 — 해석·정규화만). API·zod가 목록·옛 객체·null 모두 받고 안에서는 목록, 절반 넘는 항목
  계약 위반은 레이어 `UPSTREAM_CONTRACT` 강등. 세부 `docs/api/transport.md`.
- 다음 한 작업: PR #848 CI green → 머지·배포(**Map #1604보다 먼저**) → Map #1604 배포 뒤 vendored service 스냅샷 재vendor(그때 목록
  모양이 계약 게이트에 들어온다). 휴게소 주유소별 표시는 #849(`restAreaFuelStationLabel` 사용). #847 NEAR-046은 이미 목록을 센다.

## 2026-12-02 (claude) — 장소 날씨 상세 weather 직접(ADR-086) — 다음 한 작업

- 브랜치 `feat/weather-detail-direct`(origin/main `198b5ba8` 위). 세부 `docs/integrations/kor-travel-weather.md` §10.
- 다음 한 작업: PR CI green → 적대 리뷰 2인 → N150 mocked e2e(예보 팝업·날짜 칩 팝업은 꺼짐이면 요청 0건) → weather 운영
  `KOR_TRAVEL_WEATHER_SERVICE_READ_TOKEN` + Manager #672 배선 뒤 켜서 확인. 모바일 앱 상세는 후속.

## 2026-12-02 (claude) — 공항·지하철역 장소 상세 transport 직접(ADR-086) — 다음 한 작업

- 브랜치 `feat/airport-station-detail-transport`(origin/main `90ae97cc` 위, 로컬 커밋 2개 — push·PR 전): Map 31292c6f 재vendor +
  공항 운항·주차·통계 / 지하철역 시간표. 세부 `docs/integrations/kor-travel-transport.md` §3.2·§3.3·§4.2.
- 다음 한 작업: 적대 리뷰 2인 → PR → N150 mocked `test:e2e:map-canvas`('교통 장소 상세 시트' 4건) → transport `158e9ad3` 배포 +
  Map #1602 배포·적재(공항 월 1회·역 주 1회 — 필요하면 Map job 수동 1회) + Manager 배선 뒤 live SRCH-057·058. 모바일 앱 장소 상세는 후속.

## 2026-12-02 (claude) — 주유소 상세 transport 직접(ADR-086) — 다음 한 작업

- 브랜치 `feat/fuel-detail-transport-direct`(로컬 커밋만 — push·PR 전). 세부 `docs/integrations/kor-travel-transport.md`.
- 다음 한 작업: 적대 리뷰 2인 → PR → transport PR #322 배포 + Manager #670 운영 배선 + gateway allowlist(PinVi 호스트) → N150 mocked
  `test:e2e:map-canvas`('주유소 마커는 transport식') → 배포 뒤 live NEAR-005·NEAR-045. 켜진 배포에서 확인되면 Map 경유 가격 추이
  (꺼짐 폴백)를 끊고, 공항 운항·주차·지하철 시간표 export를 같은 client에 붙인다.
## 2026-12-02 (claude) — 지도 분류 칩 역·공항 — 다음 한 작업

- 브랜치 `feat/explore-chips-station-airport`(origin/main `041d68cf` 위, 로컬 커밋만 — push·PR 전). 칩 하나 = 분류 코드 여럿
  (`categories`), 역 = `06030300`+`06030200`, 공항 = `06050000`. API 변경 없음. 설계 `docs/architecture/explore-map-category-chips.md` §5.
- 다음 한 작업: PR → N150에서 mocked `map-explore.e2e.ts`·`trip-detail.e2e.ts`·`test:e2e:map-canvas`('탐색 지도 분류 칩은 역 하나로…'
  포함) 실행 → 배포 뒤 live SRCH-056(운영 Map이 자식 코드 두 개를 422 없이 받는지).

## 2026-12-01 (claude) — 여행 지도 둥근 검색창 + 분류·교통 칩 줄 — 다음 한 작업

- 브랜치 `feat/trip-map-floating-search-chips`(origin/main `40653f59` 위, 로컬 커밋만 — push·PR 전). 공용 훅
  `lib/useExploreFilterChips.ts`, `MapLayerStatusCard`, 체크박스 패널 `MapLayerControls` 삭제.
- 2026-12-02: 적대 리뷰 2건(APPROVE_WITH_CHANGES) 반영 커밋 — 맞춤 고리·높이 상한·칩 변경 즉시 거르기·조회 상태 줄·좁은 데스크톱
  카드 폭·일자 미선택 자리표시(journal 2026-12-02).
- 다음 한 작업: PR → N150에서 mocked `trip-detail.e2e.ts`·`test:e2e:map-canvas`('여행 지도 분류 칩은' 포함) 실행 → 배포 뒤
  live NEAR-022·023·024·028·029·CORE-012.

## 2026-12-01 (claude) — 탐색 지도 분류 칩 OR PR-2b(기능) — 다음 한 작업

- 브랜치 `feat/explore-category-chips`(이 PR, PR-2a #833 `af367291` 위로 rebase — 계약 시험 green). 설계
  `docs/architecture/explore-map-category-chips.md`. 적대 리뷰 2인 승인(경미 수정 반영). 배포: Map ff54ea04 + PinVi af367291 쌍
  교체 뒤 이 PR 머지·쌍 교체 → live spec(설계 §7.1). Map echo가 없으면 503 `FEATURE_FILTER_UNVERIFIED`로 닫힌다.
- 남은 것: canvas e2e 실행 건수를 PR 본문에, tombstone(`category`) 14일 0건 판정 후 선언 제거(후속), nearby·search 선택자 이전(PR-4b).

## 2026-12-01 (claude) — Map ff54ea04 재vendor(PR-2a, 선택자 필터 짝)

- 상태: `chore/revendor-map-ff54ea04` PR — Map #1593(ADR-134) user·admin/full·service 스냅샷·핀·M05 pair 재유도, 계약 시험에
  in-bounds `match`·`exclude`와 `FeatureMatchMeta` 고정. 앱 코드 변경 없음.
- 다음 한 작업: PR-2b — client `features_in_bounds`가 `match`·`exclude`를 보내고 `meta.feature_match`를 보낸 선택자와 집합으로
  대조해 다르면 결과를 버린다(fail-closed). 그때 `_CLIENT_QUERY_PARAMETERS` 주석의 "아직 보내지 않는다"를 걷는다.

## 2026-12-01 (claude) — ADR 범위 재정리: ADR 85건 → 44건 + 번호 색인 41행 (소유자 리뷰 대기)

- 상태: 통합 브랜치 `docs/adr-scope`(base `8648363c`) — push·PR 전, 소유자 리뷰 대기. 적대 리뷰 2인을 거친 규칙서 2판으로 판정했고
  Map 쪽 짝 판정과 맞췄다(ADR-008은 Map처럼 KEEP).
- `docs/decisions.md` = 머리 규약 + ADR 44건(KEEP 12는 원문 그대로, SLIM 32는 결정만) + 끝의 "번호 색인(이관)" 41행. 다음 번호는
  그 파일의 "다음 ADR 번호" 절(ADR-086). 세부·옮긴 결정은 `docs/architecture/`·`docs/runbooks/`·`docs/compliance/`·`docs/archive/`.
  번호와 절 제목은 그대로다 — 번호 인용은 ADR 또는 번호 색인이 가리키는 문서에서 찾는다.
- 다음 한 작업: 소유자 리뷰 → PR(squash — 본문에 "이력은 squash 이전 `docs/decisions.md`의 `git blame -C`") → 머지 직전 origin/main
  이동 확인(`docs/decisions.md`가 바뀌었으면 줄 범위를 다시 만들고 바뀐 절을 다시 한다). 이 PR이 머지될 때까지 새 ADR PR은 미룬다.
- 후속(소유자 판단): ADR-022는 원문 상태가 superseded인데 현행 문서·코드가 유효한 정책으로 인용한다. 코드 주석의
  잘못된 번호(`infra/postgres/bootstrap-pinvi-runtime-role.sh:966`·`scripts/alembic_rebaseline.py:2`의 "ADR-063" — 재기준화는
  ADR-065, `apps/api/app/core/config.py:767`의 "ADR-044/032"). `docs/legal/` 두 줄과 `apps/mobile/README.md` 링크는 다음 법무·모바일
  PR에서 옮긴 문서로.
- 2차 적대 리뷰 반영 완료(KEEP 16건 재판정, 효력 문구, 지침 정리) — 상세는 journal.

## 2026-12-01 (claude) — 데이터 출처 고지 #829 적대 리뷰 2건 반영(ADR-084 개정)

- 리뷰(라이선스·데이터 정확성 / 화면·접근성·시험) 판정 둘 다 "머지 보류". main(#823 머지)으로 rebase — CHANGELOG·journal·
  resume 머리 충돌은 이 PR 항목을 위에 두고 합쳤다.
- #830(ADR-085) 머지(`52e2fcb5`) 뒤 다시 rebase — decisions(ADR-084 → ADR-085 순)·journal·resume·CHANGELOG 충돌은 양쪽을 모두
  남겼다. 고지의 사진 표기 방법을 #830 실제 문구로 확정: 사진마다 `'저작물명'(작성자: …) · 출처: 한국관광공사, 누리집↗ · 공공누리
  유형↗`(관광사진 = 포토코리아 — 열면 콘텐츠랩으로 넘어감, TourAPI = 대한민국 구석구석), 마커 팝업만 압축(기관명이 누리집 링크),
  관광사진 몫 3장·"사진 N장 더 있음", 고캠핑 휴장 배지 "현재 휴장 · YYYY-MM-DD 기준", 해수욕장 "해수욕장 안내" 칸(특징·폭·총연장·
  관련 사이트·비상연락처). 2차 원천 "보여 주는 중"의 근거는 2차 쌍 배포 하나(Map #1583~#1588 + 이 PinVi). 대조 시험에
  `KTO_SOURCE_SITES`(표기 방법 "출처: 한국관광공사, 포토코리아"·"…, 대한민국 구석구석" + 원문 링크)·`TEMPORARILY_CLOSED_LABEL`·
  `BEACH_GUIDE_TITLE`과 2차 원천 출처 이름표(관광사진 갤러리·고캠핑·해양수산부)를 더했다.
- [H-1/A2 차단] 위키백과를 3절 "보여 주는 중"으로(#823 머지·`pinvi_wikipedia_enabled` 기본 true). 표기 방법을 실제 UI로 — 제목
  "위키백과 · 도입부 발췌", 출처 링크는 보여 준 판(`?oldid=`), 링크 글자 "위키백과 '제목' 문서 도입부 발췌(평문) · CC BY-SA 4.0".
- 2차 원천(관광사진 Map #1584·고캠핑 #1585·두루누비 #1586·해수욕장 #1583·도시공원/농어촌체험휴양마을 #1588)을 "보여 주는 중 —
  2차 원천 배포부터"로(코디네이터 지시: 상태 기준은 PinVi 머지가 아니라 Map 배포, 이 PR과 Map 2차 PR이 같은 2차 쌍 배포). "보여 줄
  예정" 절은 없앴다. 관광사진은 공공누리 제1유형(포털 15101914 "제한 없음" + "공공누리 1유형의 콘텐츠"), 고캠핑은 15101933 "제한
  없음". 두루누비 길은 PinVi 검색·여행 일정에 route로 보인다(`MapSearchBox`·`TripPoiList` route 줄). 관광사진·TourAPI 사진 표기
  문구는 #830(ADR-085) 리뷰 반영본이 머지되면 그 실제 문구로 맞춘다.
- [M-1] 빠진 원천: 철도역(KRIC 1294 — Map `transport_reference_places`, 2026-11-10 prod 적재), 여객선 항구(국내선박운항정보), 공항(Map
  `krairport` — 한국공항공사·인천국제공항공사, 교통 상세 출처 줄 "한국공항공사" 포함), kor-travel-concierge YouTube 장소 후보(Map
  월간 적재, PinVi는 이름·위치·분류만 — `youtube_*` 필드를 보이는 화면 없음). PinVi in-bounds·검색은 원천으로 거르지 않으므로 다
  지도·검색에 나온다.
- [M-2/A4] 카카오·네이버 "저장하지 않음"을 PinVi 직접 조회로 좁히고, "Google Places·카카오·네이버 전화번호 보강" 항목을 새로 뒀다
  — Map `apply_place_phone_enrichment`가 저장한 `detail.phones`를 PinVi가 "공공데이터(한국 여행 지도)" 출처로 보이고
  `trip_poi_place_details`에 저장한다. 오표기·약관 적합성은 `[공개 전 확정]` + T-DATA-SOURCES ⑧.
- 이용약관 제10조 제2항: 고의·중대한 과실 단서 + 약관규제법 제7조 제1호 검토 마커(웹도 단서). 동의 기록 버전 `v1.0` 고정 결함은
  T-DATA-SOURCES ⑨.
- [A3] 로그인한 웹 앱의 설정 화면 아래 "약관·정책"(`nav`, 5문서). `lib/legalDocLinks.ts`(본문 없는 가벼운 목록 — 클라이언트 설정
  화면이 문서 본문 묶음을 끌어오지 않게), colophon 라벨도 여기서 만든다. 모바일은 법률 메뉴·웹 주소 설정이 없어 두지 않았다.
- [A5] 링크 목록 `ul.list-none`에 `role="list"`. [L-1] "원문 그대로"를 소개문·설명문으로 좁히고 이름표·형식 정리 문구는 시스템이
  만든다고 밝혔다. [L-2] 기상청 "제3자 권리 포함 : 저작권 표시".
- 시험: `dataSourcesCoverage.test.ts`(신규) — 화면 출처 문구(`@pinvi/domain` `PLACE_DETAIL_SOURCE_LABELS`, 날씨 `PROVIDER_LABELS`,
  `lib/sourceAttributionLabels`의 카카오·네이버·교통 출처 줄, `vworld-map-core` style attribution, `WIKIPEDIA_EXCERPT_LABEL`)가
  3절 표기 방법에 있어야 하고 다른 절에 출처 항목이 없어야 한다. 변이 확인: 정본·웹 양쪽에서 "출처: wttr.in"·브이월드 문구를
  지우면 legalDocsSync는 통과하고 이 시험만 실패한다. 컴포넌트 안 상수는 React Doctor `only-export-components` 때문에
  `lib/sourceAttributionLabels.ts`로 옮겼다. legalDocsSync에 링크 목록 = `LEGAL_SLUGS`, 제10조 단서. e2e `legal.e2e.ts`에 설정
  화면(1280·390px) → 약관·정책 → 고지 2건.
- 검증(WSL Docker, 메모리 상한): 전 워크스페이스 typecheck·lint, web doctor 0, web vitest 126 files/792, domain 30 files/223,
  Playwright 빌드 후 `legal`·`settings-mcp-tokens` 8 passed, `settings-*`·`map-transport*`·`trip-detail`·`admin-feature-detail-subpages`
  45 passed(10 skipped — 기존 조건부).

## 2026-12-01 (claude) — #830 적대 리뷰 2인 반영: 이미지 URL 엄격 파싱·공공누리 출처표시·휴장 배지 기준일·관광사진 몫 (ADR-085 개정)

- 판정 둘 다 "조건부 머지 가능". 머지 순서는 코디네이터 결정으로 **#830 먼저, #829를 그 위로 rebase** — 출처 고지 문서
  (`docs/legal/data-sources.md`·`legalDataSources.ts`)는 #829가 맡고 이 PR은 건드리지 않는다.
- **B1(보안)**: 서버 `_https_image_url`이 `https://evil.com\.visitkorea.or.kr/`·`%5c`·`%2f`·`\x00`·폭 없는 공백 host를 통과시켰다
  (Python `urlsplit` ≠ WHATWG). URL 전체 출력 가능 ASCII·백슬래시 없음·권한부 `호스트[:기본 포트]`(계정·퍼센트·괄호 거부)·소문자
  정규화 뒤 **정확 일치**(`KTO_IMAGE_HOSTS = {tong.visitkorea.or.kr}` — Map `gallery_match`·`python-visitkorea-api` fixture 실측)로 바꿨다.
  국가유산 유형 미확인 이미지도 같은 파서. 리뷰 재현표(`probe_url.py`·`.mjs`)를 서버 단위 시험 42건·화면 단위 시험·e2e로 고정.
- **B2·B3**: 화면 `isTourapiImageUrl`도 같은 규칙(포트·백슬래시·비 ASCII 거부, 정확 일치), 이미지 출처 기관도 서버와 같은 꼴
  ("한국관광공사")만 받는다.
- **M-1(공공누리 제1유형 출처표시)**: `SourceImage`에 `title`(저작물명)·`author`(작성자)·`attribution`(기관)으로 나누고, 화면이 사진마다
  `'근정전'(작성자: 김지호) · 출처: 한국관광공사, 포토코리아↗ · 공공누리 제1유형↗`(약관 예시 + 문체부 "기관명과 누리집 URL" + 약관
  "출처 웹사이트 하이퍼링크")을 붙인다. 누리집은 원본 파일이 아니라 관광사진 → 포토코리아, TourAPI → 대한민국 구석구석. 기존 TourAPI
  사진에도 같은 규칙. 공용 `@pinvi/domain` `imageCredit`, 웹 `ImageCredit`(상세 카드·여행 패널·마커 팝업), 모바일 캡션.
- **C1·C2·C3·M-3(휴장)**: 마커 팝업에도 "현재 휴장" 배지, 모든 배지에 기준일(`operating_status_as_of` = Map `updated_at` KST 날,
  "· 2026-11-21 기준"). `manage_status`는 고캠핑 place일 때만(B5). 여행 장소 영업 정보 저장값(만료 없음)에는 "현재 휴장"을 떼고
  휴장기간 원문만 둔다(`strip_temporarily_closed`) — 지금 상태는 실시간 배지가 맡는다. 모바일 시트 배지 시험 추가.
- 마커 팝업은 "출처: 한국관광공사, 대한민국 구석구석"이 한 줄을 더 먹어 옛 팝업 크기대(높이 ≤190px, CI canvas e2e)를 넘었다 —
  팝업만 기관명 자체를 누리집 링크로 걸고 누리집 이름은 툴팁·낭독 이름으로(`ImageCredit compact`). 상세 카드·여행 패널은 전체 꼴.
- **10장 상한**: 서버 `_select_images`가 관광사진 몫 3장을 보장하고(원천 사진 7장 + 관광사진 3장, 원천 사진이 적으면 관광사진이 채움)
  싣지 못한 수를 `images_omitted`로 — 화면 "사진 N장 더 있음".
- **D1(접근성)**: 여행 패널의 해수욕장·무장애 제목을 h3로(`VisitGuide headingLevel`, 상세 카드는 h4), 해수욕장 칸의 이름 붙은 영역 제거.
- **Low**: 출처 상한 120 → 200(필드 상한과 같게), 0.05 m 미만은 "0.1m 미만", 자리표시를 "해당사항 없음"·"정보 없음"·"미정"·
  "없음(…)" 등까지(서버·화면 같은 정규식), 전화번호 꼴을 지역·이동·070·050·080·하이픈 있는 15xx/16xx/18xx로 좁힘("1999 2000" 거부),
  관련 사이트 목적지 호스트를 곁에, 링크는 `http(s)://`로 시작·백슬래시 거부(서버·화면 같게).
- e2e(`place-new-sources.e2e.ts`): 여행 패널 6 + 320·390px 2 + **지도 마커 팝업·지도 상세 카드 3**(canvas 전용 — `test:e2e:map-canvas`
  grep에 "2차 원천 지도" 추가). 백슬래시·포트·다른 기관 사진은 요청조차 하지 않음(network fence), 해수욕장 칸 모두 빔 → 이용 안내 없음,
  휴장 팝업·상세 카드, TourAPI 사진 누리집.
- 검증(WSL Docker): api ruff·format·mypy 0, unit 2,776 passed(phase2 156 — 13건은 앞 항목과 같은 컨테이너 환경 실패), web/mobile/packages typecheck·eslint·React Doctor 0, vitest
  web 785·mobile 66·domain 267·schemas 41, Playwright `place-new-sources`·`place-wikipedia`·`trip-detail`·`map-popup-weather-compact`
  51 passed(canvas 전용 skip) + canvas 실행(`PINVI_E2E_EXPECT_VWORLD_CANVAS=1`) `2차 원천 지도` 3·위키백과 상세 시트 2 passed.

## 2026-12-01 (claude) — Map 2차 원천의 장소 안내 표시: 관광사진(촬영자 출처)·고캠핑(휴장 배지)·해양수산부 해수욕장 (ADR-085)

- 요청: Map 2차 원천(관광사진 #1584·고캠핑 #1585·해양수산부 해수욕장 #1583)을 배포해도 PinVi 화면에 아무것도 나오지 않는다 —
  모르는 `visitor_info.source`면 안내 전체를 버리고(`IntroductionProvider` 4종), 유형 확인 이미지는 원천별 허용 호스트(TourAPI만)로
  거르며 이미지 출처를 "한국관광공사" 고정으로 바꿔 촬영자를 버렸다. Map 브랜치(`feat/tourapi-extra-services`·
  `feat/tourapi-gocamping`·`feat/mof-beaches`)의 `dto/visitor_info.py`·provider 변환·openapi를 읽어 모양을 맞췄다(재vendor 없음).
- 서버(`source_introduction.py`): 원천 3종(`tourapi_photo_gallery`·`gocamping`·`mof_beach`)과 고정 출처 문구. `SourceImage.attribution`
  (이미지마다) — Map `license.attribution`이 "한국관광공사" 또는 "한국관광공사 (촬영자)"일 때만(기관명 고정·촬영자 원문만), 아니면 그
  이미지를 뺀다. 유형 확인 이미지 호스트를 원천이 아니라 이미지 출처로(`KTO_IMAGE_HOST_SUFFIX` `.visitkorea.or.kr`, https·http는 올림)
  — 국가유산·박물관·휴양림 장소 뒤 관광사진이 보인다. `VisitGuide.beach`(`BeachGuide`, `mof_beach`일 때만 — 자리표시·0·100 km 초과·
  위험한 링크를 한 번 더 거름, 링크 없는 사이트 이름은 뺌). `PlaceDetailCard.operating_status`(고캠핑 `manage_status` "운영"·"휴장" 정본,
  없으면 고캠핑 휴무 줄 "현재 휴장" 접두). 고캠핑 홈페이지(`facility_info.homepage_url`)도 읽는다.
- 촬영자 표기 근거(원문): 공공데이터포털 15101914 본문은 "공공누리 1유형의 콘텐츠"라고만 하고 촬영자 표기를 따로 요구하지 않는다.
  공공누리 제1유형 약관은 출처 표시 예시를 `'저작물명(작성자:OOO)'`로, 문체부 저작권 안내는 "저작물 작성자의 성명이 표시된 경우에는
  그 성명도 포함"을 반드시 표시하라고 적는다 — 관광사진은 촬영자를 주므로 함께 적는다. 포토코리아 이용 안내는 JS 화면이라 미확인
  (T-NEW-SOURCES ④).
- 클라이언트: zod 원천 3종·`attribution`(선택)·`BeachGuideSchema`(칸마다 `.catch(null)`)·`operating_status`(문자열 관용), 이미지·유형 미확인
  이미지·요금·무장애 목록은 항목마다 검증(`z.preprocess` — 어긋난 항목만 버림, #823 패턴). `@pinvi/domain`: `imageAttribution`(옛 응답은
  TourAPI 장소만 소개 출처, 다른 원천의 출처 없는 사진은 그리지 않음)·`introductionOverviewAttribution`(블록 아래 출처 줄은 소개문이 있을
  때만)·`cardTemporarilyClosed`·`beachGuideView`(폭·길이 `60m`·`1,800m`, 링크 http(s)만, 비상연락처 원문 + 국내 전화번호만 `tel:`)·출처
  라벨 3종. 웹: 사진마다 `출처 · 공공누리` 캡션, 마커 팝업은 사진 출처와 소개 출처가 다르면 따로, `TemporarilyClosedBadge`(지도 상세
  카드 분류 옆·여행 패널 요약), `VisitGuide` 해수욕장 칸(`h4`). 모바일: 같은 캡션·해수욕장 칸(header, `Linking` 이중 검증)·시트 요약 배지.
- Map #1588(표준데이터 공원·마을): 방문 안내 없음·홈페이지는 `urls.homepage`(이미 읽음)·나머지는 평면 `facility_info`라 PinVi 처리 없음.
- 시험: api unit `test_phase2_source_display.py`(관광사진 3종 장소·출처 꼴 17·호스트 13·공공누리 스위치·고캠핑 상태 10·해수욕장 자리표시/길이/
  링크/원천 제한) + golden 3장 추가 + 계약(`ContentLicense.attribution` 소비 필드), schemas `feature.test`(+7), domain(`sourceIntroduction`·
  `visitGuide`·`placeDetails`), web(`SourceIntroduction`·`VisitGuide`·`FeaturePopupCard`·`PlaceInfoPanel`·golden), mobile
  `PlaceSourceDisplay.test.tsx`(6), e2e `apps/web/e2e/place-new-sources.e2e.ts`(6 — 관광사진·국가유산+관광사진·다른 호스트/http 무요청·
  고캠핑 배지·해수욕장 칸·자리표시/위험 링크·모르는 원천·390px 넘침 없음).
- 검증(WSL Docker): api `uv sync --locked`(python 3.12) ruff·ruff format·mypy --strict 0, unit 2,706 passed(13건은 컨테이너 환경 —
  `pg_dump` 없음·GIT_DIR 고정으로 임시 `git init` 실패 — 변경과 무관), web/mobile/packages(node 26.13.1·npm 12.0.1 `npm ci`) typecheck·
  eslint 0, vitest web 124 files/782·mobile 15/64·domain 30/233·schemas 10/41, Playwright(`pinvi-pw-node26:1.65.0`, 빌드 후)
  `place-new-sources.e2e.ts` 6 + `place-wikipedia.e2e.ts` 통과.
- 겹침: 출처·라이선스 고지 PR #829(ADR-084)가 같은 추적 문서(decisions·journal·resume·tasks·CHANGELOG)를 고친다 — ADR 번호를 085로
  피했고 법무 문서·워크플로는 건드리지 않았다. 고지의 관광사진·고캠핑·해수욕장 상태 갱신은 나중에 머지되는 쪽(T-NEW-SOURCES ②).
- Map 계약 재vendor는 Map 2차 PR 머지 뒤 따로(T-NEW-SOURCES ①) — 해수욕장 #1583이 수정 중이라 그때 `BeachProfile` 필드를 다시 대조한다.

## 2026-11-30 (claude) — 데이터 출처·라이선스 고지(`/legal/data-sources`)·이용약관 제3자 콘텐츠 조항(draft-0.2, ADR-084)

- 요청(적대 리뷰 권고 2건): ① 위키백과(CC BY-SA 4.0)·공공누리(0~4유형) 출처를 한곳에 모은 페이지 ② 이용약관에 "누구나
  편집하는 위키백과 발췌이며 정확성을 보증하지 않음". 법률 자문이 아니며 변호사 검토 마커를 남겼다.
- 출처 조사(코드 기준): 장소 소개·이용 안내 원천 `SOURCE_ATTRIBUTION`(TourAPI·국가유산청·박물관미술관/휴양림 표준데이터),
  날씨 제공자 라벨(`weatherProviderLabels.ts` — 기상청·환경공단·국립해양조사원·산림청·한국도로공사·국외 4곳), 교통(오피넷·
  도로공사, 상표 GIF는 `public/fuel-brands/README.md`), 카카오·네이버 display-only(ADR-054), 지도 타일 브이월드(vendored
  `vworld-map-core` style `attribution: '공간정보 오픈플랫폼 브이월드'` — 웹 MapLibre 기본 출처 컨트롤·RN `attributionPosition`으로
  이미 화면에 보인다), Maki 아이콘(unpkg), Map provider 카탈로그(인허가·표준데이터·산림청·국립공원공단·파일데이터·KHOA).
  예정: 위키백과(#823)·관광사진·고캠핑·두루누비·해수욕장·도시공원/농어촌체험휴양마을.
- 웹 확인(공공데이터포털): TourAPI "이용허락범위 제한 없음"(사진은 공공누리 유형별, 기업 CI·BI 금지), 기상청 단기예보 제1유형,
  **에어코리아 제3유형(변경금지)** — 화면 표기 '환경공단'과 metric 변환 문제를 T-DATA-SOURCES ②로. 브이월드·오피넷·국가유산청
  저작권정책, Open-Meteo 라이선스는 페이지를 읽지 못해 `[공개 전 확정]`. 근거 URL은 `docs/legal/README.md`.
- `docs/legal/data-sources.md` draft-0.1: 7절(고지·공공누리 유형·보여 주는 출처 17·보여 줄 출처 6·재사용·확인 남은 항목·변경),
  출처마다 상태·제공기관·표시하는 정보·라이선스·표기 방법·원문 여섯 줄. 웹 `apps/web/lib/legalDataSources.ts`(`LEGAL_DOCS`
  다섯째 문서 → colophon "데이터 출처·라이선스" 링크·정적 경로 자동). `components/legal/LegalSectionContent.tsx`: h2 절 > h3 출처,
  `dl` 여섯 칸, 외부 링크는 새 창 `rel="noopener noreferrer"` + 아이콘 `aria-hidden` + sr-only "(새 창)", 링크 글자는 목적지 이름.
  이름 붙은 `section`은 region 랜드마크가 되어 23개가 랜드마크 목록을 덮으므로 이름을 붙이지 않았다.
- 이용약관 draft-0.2: 제2조 "제3자 콘텐츠" 정의, 제6조 (제3자 콘텐츠) 신설(비보증·위키백과 편집 가능성·현장 확인·원 라이선스·
  출처 오류 알림 처리), 뒤 조 번호 하나씩 미룸(제4조 참조는 그대로). 리뷰가 말한 "제2조"는 웹 요약본의 제2조(= 정본 제5조)였다.
  웹 게시본을 정본 11개 조 + 부칙 전부로 교체(종전 5개 조 요약본).
- 재동의 없음(#819·#826 판단과 같음): 표시 버전 draft-0.2 ≠ 동의 기록 버전 `v1.0`, 동의 게이트는 버전을 거르지 않음, 근거는
  내부 테스트 단계. 제6조 면책·재사용 조건은 이용자에게 불리하게 읽힐 수 있어 시행 뒤 바꾸면 30일 사전 공지 대상, 약관규제법
  제7조 검토 마커.
- 시험: `legalDocsSync.test.ts` 확장 — 모든 웹 문서 정본 파일·버전·시행일, README 표 경로 = `LEGAL_SLUGS`, 이용약관 조 제목·순서·
  제6조 핵심 문구, 데이터 출처 고지는 요약·문단·참고 링크·출처 항목 글자 대조, 이름 중복 없음·https 원문 링크, `[공개 전 확정]`
  수 일치. 변이 확인(정본 한 글자·링크·README 경로·조 제목을 바꾸면 실패). `LegalSectionContent.test.tsx` 3, e2e `legal.e2e.ts`
  4건 추가(colophon → 고지, 제목 단계 h1→h2→h3, 외부 링크 42개 전부 새 창·noopener noreferrer, 제6조, 320·390px에서
  가로 넘침 0·외부 링크 화면 안·44px 표적·바닥글 링크가 화면 안 — 코디네이터 지시로 모바일 너비 추가). web CI 경로를
  `docs/legal/**`로, aggregate 게이트에 `docs/legal/` 접두(web.yml과 같은 집합).
- 검증(WSL Docker node 26.13.1·npm 12.0.1 `npm ci`, 메모리 상한): web typecheck·eslint·doctor 0, vitest 124 files/771 passed,
  Playwright(`pinvi-pw-node26:1.65.0`, 빌드 후) `legal.e2e.ts`(5)·`maplibre-worker.e2e.ts`(3) 통과, CI e2e green.
- 모바일 앱에는 법률 메뉴가 없어 링크를 두지 않았다(T-DATA-SOURCES ④).

## 2026-11-30 (claude) — 장소 상세 위키백과 소개(보조 칸, CC BY-SA 4.0) — ADR-082, Map ADR-131·133 소비 (#823 리뷰 반영·리베이스)

- 요청(소유자, 내부 테스트 단계·비상업): 장소 상세 정보 원천에 위키백과 추가. Map이 `GET /v1/features/{id}`에
  `visitor_info_supplements`(Map ADR-131·ADR-133, Map PR #1587 머지 전 — `source` 판별 union `wikipedia`|`provider`)를 더한다.
- 서버: `source_introduction.introduction_supplements()`가 Map 항목을 하나씩 dict로 관용 있게 읽어 `PlaceDetailCard.
  introduction_supplements`(최대 1건, place만)로 투영. fail-closed — `source=wikipedia`·`language=ko`·`license.kind=cc_by_sa_4_0`
  +조건 값 4개 true·`https://ko.wikipedia.org` 문서 링크·`oldid` 영구 판 링크(`revision_id`와 같은 값)·비지 않은 제목/출처/본문일
  때만, 8,000자(코드포인트) 넘는 본문은 자르지 않고 뺀다. `source="provider"`(대표가 아닌 공공누리 원천 방문 안내 — Map 후속
  T-SECONDARY-VISITOR-INFO)는 알아보고 건너뛰고, 모르는 원천도 건너뛴다(그 항목만). 라이선스 이름·링크는 PinVi 고정.
- 화면: 웹 `WikipediaIntroduction`(지도 상세 카드·여행 `PlaceInfoPanel`), 모바일 `WikipediaIntroduction`(`PlaceSheet`). 표시
  규칙(`@pinvi/domain` `wikipediaPlacement`): 원천 소개문이 있으면 별도 `위키백과` 칸, 없으면 소개 자리. 제목 `위키백과 · 도입부
  발췌`(웹 `h3`, 모바일 `accessibilityRole="header"`) + `출처: {Map attribution 그대로}` 링크는 **보여 준 판**(`revision_url`,
  `?oldid=`) + `CC BY-SA 4.0 라이선스` 링크. 잘린 본문의 `위키백과에서 전체 읽기`만 문서 최신판(`source_url`). 공공누리 표시 없음.
- 리뷰 반영(적대 리뷰 2인): ① 패널 `위키백과` 항목 버튼을 #820 아이콘 전용 규칙(아이콘 `h-5 w-5`, aria-label·title)에 맞춤,
  ② 출처 링크 = 보여 준 판 + 발췌 표시(Map attribution 새 문구 `위키백과 '<제목>' 문서 도입부 발췌(평문) · CC BY-SA 4.0`),
  ③ zod 상한을 코드포인트로(보조 평면 문자 8,000자가 거부되던 문제) + `introduction_supplements`는 항목마다 검증해 어긋난
  항목만 버림(종전 `.catch([])`는 한 건 때문에 목록 전체를 버렸다), ④ 제목을 실제 heading으로, ⑤ Map 판별 union(`provider`
  항목 건너뛰기), ⑥ 운영 배선 문서화.
- **운영 배선 필요(이 PR 밖)**: `PINVI_WIKIPEDIA_ENABLED`는 `infra/docker-compose.app.yml`·`.env.example`에만 있다 —
  kor-travel-docker-manager compose의 pinvi-api `environment`에 배선해야 root `.env`로 끌 수 있다. Map 쪽
  `KOR_TRAVEL_MAP_WIKIPEDIA_ENABLED`(Map api + Map Dagster code-server)도 같은 Manager 배선 대상.
- Map OpenAPI 스냅샷(`apps/api/tests/contract/`) 재vendor는 Map 머지 뒤 후속(T-WIKIPEDIA). golden `detail-card-golden.json`에
  위키백과 1건을 더해 서버 투영 ↔ 클라이언트 스키마 정합을 지킨다.
- 리베이스: main #820(아이콘 항목)·#822(유형 미확인 국가유산 사진)·#825(pet_policy 제거)·#826/#828 위로. 충돌은
  `PlaceInfoPanel`(main 아이콘 항목 + 위키백과 항목), golden(pet_policy 제거 + 위키백과), 추적 문서.
- 시험: api unit `test_wikipedia_supplement`(투영·kill switch·fail-closed·판 링크·`provider`/모르는 원천 건너뛰기·URL 판정·
  기본값) + golden, schemas `feature.test`(코드포인트 상한·항목별 버림), domain `sourceIntroduction.test`, web
  `WikipediaIntroduction.test`(판 링크·발췌 제목 heading·텍스트로만·접기·전체 읽기·배치·fail-closed)·`PlaceInfoPanel.test`(아이콘
  전용 항목·순서), mobile `WikipediaIntroduction.test`(header 역할·판 링크).
- e2e(소유자 지시 — 위키백과 칸 e2e 완주): 웹 Playwright `apps/web/e2e/place-wikipedia.e2e.ts` — 여행 `PlaceInfoPanel`
  ① 원천 소개문 있음 → 별도 아이콘 항목(순서·aria-label/title·44px·펼침/닫힘), 소개와 합치지 않음, 긴 글 `소개 더 보기`/`소개 접기`
  (aria-expanded·aria-controls·4줄 clamp), 출처 = 보여 준 판(`?oldid=`)·Map attribution 그대로·라이선스·`전체 읽기`(새 창
  `noopener noreferrer`) ② 원천 소개문 없음 → `소개` 항목 안 ③ 꺼짐(`introduction_supplements: []` — 서버 kill switch 결과)·옛
  서버(필드 없음)·판 링크 아님 → 항목·칸 없음. 지도 상세 시트(실지도 canvas, `test:e2e:map-canvas` grep `위키백과 상세 시트`)
  ④ 별도 `위키백과` 구역 ⑤ 소개 자리(주소 앞). kill switch의 실제 env 경로는 서버 시험이 맡는다 — unit
  `test_kill_switch_env_var_is_read`, integration `test_detail_card_wikipedia_follows_env_kill_switch`(env → 공개 응답).
  모바일은 Expo Web 산출물이 로그인 화면까지만 돈다(웹에 SecureStore가 없어 로그인 뒤 화면에 못 닿음) — 장소 시트 흐름은
  화면 단위 `TripDetailScreen.test.tsx` 3건(별도 항목·소개 자리·꺼짐/판 링크 아님)으로 고정. 이 과정에서 모바일 testID 충돌
  (시트 항목 `place-sheet-wikipedia(-toggle)` ↔ 컴포넌트 `place-sheet-wikipedia(-toggle)`)을 찾아 컴포넌트를 `place-sheet-wiki-*`로
  바꿨다(웹 패널도 `place-info-wiki-*`).

## 2026-11-30 (claude) — 예약 파기 승인 지문의 범위 확대·멈춤 경보(ADR-083 후속)

- #826 운영 최종 재리뷰의 비차단 지적(자동 파기를 켜기 전 수정): 승인 지문이 파기 SQL 7개만 덮어 휴지통 영구 삭제·RustFS 객체·
  신고 증거(`attachment_retention`), `finalize_avatar_purge`, `execute_retention` 단계 순서, `execute_withdrawn_content`,
  `record_retention_params`·`_subtract_months`, `TOKEN_LINK_PAYLOAD_KEYS`가 바뀌어도 승인이 유지됐다.
- 결정: 고정 해시 시험 + 수동 버전 대신 **실행 중인 이미지가 파기 코드 소스를 AST로 정규화해 해시**한다
  (`retention_guard.RETENTION_LOGIC_SOURCES`·`retention_logic_digest`). 주석·docstring·서식·import는 빼서 문서만 고친 배포는
  승인을 유지하고, 동작을 바꾼 배포는 사람이 버전을 올리지 않아도 승인이 풀린다(이전 방식은 "해시만 갱신"으로 새는 길이 있었다).
  이름이 사라지거나 소스를 못 읽으면 실패(fail-closed). `RETENTION_LOGIC_VERSION`은 범위 밖(마이그레이션 등) 변경용으로 남긴다.
- 운영 리뷰 R1(같은 PR): 파기 기준 시각 계산(`build_pii_retention_summary`·`build_location_log_archive_summary`·
  `_collect_candidates`)과 유예일·아카이브 개월 상수, 예약 실행의 범위 목록·순서(`run_scheduled_retention`)도 해시 범위에 넣었다.
- 삭제 안전 재리뷰(같은 PR, 실측 프로브): 이름 항목은 그 코드가 쓰는 import와 같은 모듈 안에서 부르는 최상위 함수·상수까지
  따라가고(전이 폐포 — 묶음 상한 `ATTACHMENT_RETENTION_MAX_BATCHES` 등), 모듈 전체 항목은 정렬한 import를 넣는다(출처·별칭
  재지정). `rustfs_admin.delete_object`, 지문에 Alembic head(마이그레이션이 든 배포는 승인을 푼다), 기동 때 지문 미리 계산.
  시험: 수동 execute·승인 엔드포인트가 지문이 다른 dry-run을 409로 거부.
- `retention_params`에 신고 증거 보존일·토큰 링크 정리 지연을 넣었다.
- Dagster 감시: 승인이 없어도 마지막 예약 영수증 뒤 2일이거나 영수증이 하나도 없으면 경보(worker 멈춤).
- 시험: 리뷰가 짚은 동작 21가지(유예일 0·기준 시각·import 재지정 포함)를 하나씩 바꾸면 해시가 바뀌고(이름을 지우면 `LookupError`), 주석·docstring·범위 밖 코드는
  그대로인지(unit), 해시가 바뀐 배포 뒤 첫 예약 실행이 `app_changed`로 승인을 푸는지, 승인 없는 멈춤 경보(실제 DB).

## 2026-11-30 (claude) — 개인정보 보존기한 자동 파기·탈퇴 회원 콘텐츠·로그 가림(ADR-083, 처리방침 draft-0.3)

- 소유자 결정(2026-11-30 "권장대로 진행"): 메일 발송 기록 30일, 서버 로그 90일·이메일/IP 가림, 동의 이력·DSR 3년,
  위치 확인자료 6개월 뒤 파기, 백업 30일, 탈퇴 유예 뒤 단독 소유 여행 파기·공동 여행 이전, 매일 자동 파기(첫날 dry-run).
  추가 결정: 네이버·카카오 로그인은 지금 쓰지 않는다.
- 0111: `retention_runs.trigger`·`schedule_date`(예약 행은 actor 없음, CHECK, `(schedule_date, scope)` 부분 unique),
  `location_access_log_purge_anchor`(파기한 마지막 행의 해시만), `audit_log_append_only()`에 아카이브 파기 GUC.
- `retention_scheduler`(API lifespan worker): KST 04:45 뒤 하루 한 번 `scope=all` → 프로필 사진 → 휴지통 정리(최대 50묶음).
  `record_retention`: 탈퇴 회원 콘텐츠(공동 소유자 이전·휴지통·기여분 익명화·텔레그램/MCP 끊기), 메일·동의·DSR 기록 파기,
  아카이브 파기. Dagster `pinvi_pii_retention`이 마지막 예약 영수증이 `failed`면 실패(알림).
- 메일 worker가 발송 끝난 인증·재설정 메일 payload에서 토큰 링크를 지운다(재발송 409 `EMAIL_TOKEN_LINK_REMOVED`).
  로그의 수신 이메일 `a***@domain`, uvicorn 접근 기록 IP `/24`·`/48`(common `kortravelcommon.pii_masking`, 옛 `app/core/pii_masking.py`).
- 네이버·카카오 OAuth는 `PINVI_{NAVER,KAKAO}_OAUTH_ENABLED`(기본 false)가 켜져야 열린다 — 카카오 로그인 키를 Kakao Local
  검색이 공유해 검색용 키만으로 로그인이 열리던 구조를 막았다(운영 Manager compose는 두 키 모두 넘기지 않아 지금도 꺼짐).
- 조사: 현행 위치정보법 제16조 제2항(2025-10-01 시행본)에는 확인자료 보존 기간 문구가 없다 — 처리방침에 변호사 검토로 남김.
  Manager compose는 2026-11-03부터 PinVi 서비스에 json-file 50 MB x 5 회전이 있다(pipa §9.2의 "회전 없음"은 낡은 기록).
  백업은 Manager `run-standalone-backup.sh pinvi 7`(7개 순환), off-box rsync는 삭제가 없어 원격 누적 — Manager 후속.
- 재동의: 문서 표시 버전 draft-0.3은 동의 기록 버전(`v1.0`)과 별개라 재동의를 일으키지 않는다(#819 판단과 같음). 근거는
  내부 테스트 단계(정식 공개·시행일 전)라는 점이다 — 바뀐 내용이 모두 이용자에게 유리한 것은 아니다. 탈퇴 회원의 여행을
  동행(편집자·보기 포함)이 넘겨받는 조항은 이용자에게 중요한 변경일 수 있어 처리방침에 변호사 검토와 §15 30일 사전 고지
  대상으로 표시했다.
- 재리뷰(삭제 안전·운영 렌즈) 반영: dry-run 건수 = 실제 파기 건수(위치는 원본+아카이브, 메일 토큰 이중 계산 제거, 휴지통
  자동 영구 삭제 건수 포함), 승인 신선도(KST 어제 이후)·무효화(스위치 내림·영수증 하루 공백·기간/파기 로직 버전/범주 변경·범위
  급증 `max(2×기준, 기준+100)`·승인자 권한 상실)·해제 API·화면, 수동 실행은 24시간 안 dry-run id와 그 id가 든 확인 문구 +
  같은 범위 비교, 유예 중 동반자가 있는 여행은 보류·휴지통 status 보존, stale 정리 전 `pg_stat_activity` 확인, 앵커 append-only,
  예약 실행 pii·location 분리, Dagster 판정은 두 스위치·유효 승인일 때만·`Failure(allow_retries=False)`, 접근 로그 경로의
  이메일 가림, downgrade는 실제 파기(`destroyed_total > 0`)만 센다.
- 운영 최종 재리뷰 반영: Dagster 감시를 가장 최근 예약 날짜의 **범위별**로(PII 실패가 같은 날 위치 성공에 가려지던 차단
  결함 B1 — 해소도 같은 범위 성공만), 승인 없이 dry-run만 3일이면 경보·자동 무효화는 관리자 정보성 알림(M-a), 승인 지문을
  이미지 revision에서 `RETENTION_LOGIC_VERSION`(파기 SQL 해시와 한 쌍으로 시험 고정)으로 좁혀 파기와 무관한 배포에서 승인이
  풀리지 않게 했다. 실제 DB 시험 `test_retention_watch_sql.py`.
- 적대 리뷰 2인 반영(같은 날): 되돌릴 수 없는 삭제라 kill switch·예약 실행 **기본 off**(Manager compose 배선), 예약 파기는
  관리자가 예약 dry-run 영수증을 **승인**(API·관리 화면·감사)하고 24시간 뒤부터(복원 DB도 승인 없으면 안 지움). 탈퇴자 여행은
  가입한 동반자가 있으면 최선순위(활성 → co_owner > editor > viewer → 먼저 합류)에게 이전(메일·실시간·감사, 공유 링크 폐기),
  단독만 휴지통 `deleted_at=now`(30일 유예). dry-run 영수증에 처리 범위(탈퇴자 수·남는 공유 콘텐츠 등). `executing` 6시간
  고착 정리, `lock_timeout` 5s, DSR 결과 통지 메일 보존, 메일 기준 시각 = 마지막 발송·전달(updated_at 아님), 위치 파기는
  `occurred_at` 정확 + 다중 앵커 + 트리거 6개월 하한, bridge precheck는 체인상 직전 행, WebSocket 로그 IP 가림·
  `hide_parameters`, 텔레그램 채팅 ID 탈퇴 즉시 삭제, Dagster 감시 05:30·2일 멈춤 알림, 0111 downgrade 금지, 처리방침 정본↔웹
  단서·기간 일치 시험. #720 실패 초대 7통은 재발송하지 않는다(소유자 결정).

## 2026-11-30 (claude) — 이용 안내 반려동물 상세·배지 제거(Map ADR-126 개정 짝)

- `pet_policy`·`VisitPetPolicy`·`hasPetBadge`/`petPolicyLines`·웹/모바일 반려동물 배지·소비 필드 핀
  (`_CONSUMED_FIELD_CONTRACTS`) 제거, `pet_note` 유지. M05 pair 계약은 그대로다. 다음: Map #1590 머지 → user·admin exact
  재vendor PR(`scripts/generate_m05_pair_contract.py --write`)을 회전보다 먼저 머지 — #1590 이후 Map과 재vendor 전 PinVi
  조합은 rotation-preflight에서 실패한다(런타임은 순서 무관).

## 2026-11-29 (claude) — 국가유산 사진(유형 미확인) 표시, 내부 테스트 단계(ADR-081)

- 상세 카드 `introduction.unverified_images` — Map `visitor_info.unverified_images`(Map ADR-126 개정)를 `www.khs.go.kr` https(정확 일치)·
  출처·"유형 확인 중" 안내와 함께, 크롭 없이 보인다. `PINVI_UNVERIFIED_HERITAGE_IMAGES_ENABLED`(기본 true).
- 다음: Map PR 머지·배포·국가유산 재적재 뒤 상세에서 사진 확인 → Map user OpenAPI 재vendor(T-VISITOR-INFO ⑤). 정식 공개 전
  국가유산청 회신이 없으면 설정 off(Map 쪽도).

## 2026-11-29 (claude) — 탐색 지도 상단 검색창·분류 칩 줄(국내 지도 앱 UX 참고)

- 요청(소유자): "상부 검색창과 분류 선택 ux를 참고해서 ui 업데이트"(국내 지도 앱 스크린샷 — UX 패턴만 참고, 브랜드·아이콘
  디자인은 가져오지 않음).
- `MapSearchBox`에 `variant="floating"`: 둥근 큰 검색창(48px, `rounded-full`, 16px 입력), `role=search`("지도 검색"),
  오른쪽 보조 액션 자리(불러오는 중 스피너 / 검색어 지우기 44px). 기본 `card`는 여행 지도 그대로.
- 새 `MapFilterChips`: 검색창 바로 아래 가로 스크롤 칩 줄. 분류 칩(장소·축제·행사·공지 = feature kind
  `place·event·notice`, `lib/exploreKindFilters.ts`)은 in-bounds `kinds`를 바꿔 다시 조회한다(서버 묶음까지 같은 기준,
  다중 선택, 모두 끄면 서버 기본 kind). 교통 칩(주유소·교통 돌발)은 기존 `TransportLayersState.toggle` 그대로.
  모두 `aria-pressed` 토글 버튼·44px, 눌림 = ink 채움(DESIGN.md 필터 칩과 같음), 토큰만 사용.
- 2026-11-30 소유자 결정 B안: 칩 아이콘을 지도 마커 팔레트 색으로(`--color-marker-p-NN` 토큰, 새 hex 없음 — Common
  tokens 0.1.9에는 분류 색이 없다). kind 칩 = kind 대표색 `KIND_MARKER`(장소 P-08·축제·행사 P-11·공지 P-14 — 장소 마커 자체는 카테고리 색이 우선), 교통 돌발 = Map 돌발 마커
  P-13, 주유소 = P-15(마커는 상표 로고라 범주 색이 없고 도메인 주유소 색 P-02는 흰 칩 위 2.4:1이라 3:1 미달). 눌린 칩은
  ink 채움 + 흰 원 위 아이콘이라 색이 그대로 남고 대비도 같다 — 상태는 채움·aria-pressed로 구분. 카테고리 칩은 2차
  C안(`docs/tasks.md` T-MAP-CATEGORY-CHIPS).
- 2026-11-30 적대 리뷰 2인 반영: ① [차단] 390px에서 칩 줄이 확대/축소 버튼 자리(`right-[3.75rem]`)에서 잘려 주유소 칩
  가운데가 지도 빈 곳에 놓였다(live CORE-049·050 모바일) → 모바일은 검색창·칩 줄이 화면 끝까지, 확대/축소 버튼
  (`maplibregl-ctrl-top-right`)은 칩 줄 아래(`top-[6.75rem]!` — MapLibre CSS가 layer 밖이라 important 필요)로 내리고
  popup 비키기 오버레이로 등록. 잘린 끝 흐림 마스크 + 화면 밖 눌린 칩 점(`lib/useScrollCue.ts`). mocked canvas e2e
  '탐색 지도 390px 칩 줄은'이 모든 칩의 `elementFromPoint` 최상단·버튼 겹침 없음을 고정. ② 교통 돌발 목록 접기
  (`collapseIncidents`, 여행 지도와 같음). ③ `data-map-overlay`를 묶음 대신 검색 줄·칩 줄·상태·카드마다. ④ `price`
  kind는 Map 휴게소 유가(`krex` "○○휴게소 유가")로 지도에 실제 보인다 → '휴게소 유가' 칩 추가, 칩 목록 = 서버 기본
  kind라 전부 고름 = 미선택(빈 쿼리로 접힘). ⑤ '전체' 칩, 상황별 빈 결과 문구, 걸러진 장소 popup 닫기. ⑥ `scroll-px`,
  "칩 색 = kind 대표색"(장소 마커는 카테고리 색 우선) 문구 정정, 칩 상태 URL 미동기화는 의도(문서화).
- 카테고리(음식·숙박 등) 칩은 넣지 않았다 — Map in-bounds `category`는 leaf 코드 정확 일치이고 PinVi API는 단일 값만
  받아 상위 분류를 표현할 수 없다. 날씨 칩도 뺐다 — weather marker는 서버 플래그가 꺼져 있으면 늘 빈 목록이라 눌러도
  아무 일이 없는 칩이 된다. 길찾기 같은 별도 주요 액션 버튼도 두지 않았다(여행·홈은 하단 탭바/상단 바에 이미 있음).
- 탐색 지도 레이어 패널(`MapLayerControls collapsible`)은 칩 줄로 대체 — 켠 레이어의 상태 줄·돌발 목록은 칩 줄 아래
  카드(`map-layer-status`). `MapLayerControls`의 접기 기능은 쓰는 곳이 없어 지웠다(여행 지도 체크박스 패널은 그대로).
- 검증(WSL Docker `pinvi-pw-node26:1.65.0`, node 26.13.1·npm 12.0.1): tsc·eslint --max-warnings 0·vitest 120 files/726·
  `npm run doctor` 0 issue, mocked e2e(지도·여행 지도 9파일) 50 passed, `test:e2e:map-canvas` 범위 + 새 '탐색 지도 분류
  칩은' 19 passed. live e2e 헬퍼(`setLayer`·`expectLayerOn`)·NEAR/CORE spec·카탈로그는 칩 의미로 고쳤으나 로그인·운영
  호출 금지라 실행하지 않았다.

## 2026-11-29 (claude) — 공공누리 제0유형 표시, 제2·4유형은 비상업 동안 표시(설정) — 소유자 결정, ADR-080

- 결정(소유자, 2026-11-29 원문 "상용서비스 예정없고, 0유형 허용"): PinVi는 상업 서비스가 아니다 → 제2·4유형(상업적
  이용금지) 이미지를 보인다. 제0유형(2026-01-28 신설 자유이용)도 보인다. **재검토 조건: 상용화하면 제2·4유형을 다시
  숨긴다** — `PINVI_KOGL_NONCOMMERCIAL_IMAGES_ENABLED=false`(코드 수정 없이). 기록은 `docs/decisions.md` ADR-080.
- 서버: `source_introduction._SHOW_KOGL_TYPE0_IMAGES`·`_SHOW_NONCOMMERCIAL_ONLY_IMAGES` 상수를 지우고 판정을
  `kogl_type_shown()` 하나로 — 제0·1·3유형은 늘, 제2·4유형은 설정 `pinvi_kogl_noncommercial_images_enabled`(기본 true)일
  때만. 옛 평면 키 경로(`facility_info.license`)도 Map이 원천 코드로 싣는 `Type0`·`Type2`·`Type4`를 읽고 같은 판정을 거친다.
  `infra/docker-compose.app.yml`·`.env.example`에 env 배선(기본 true). 운영에서 끄려면 Manager compose의 PinVi API
  environment에도 같은 줄이 필요하다(기본값이 결정값이라 지금은 배선 없이도 동작).
- 표시 규칙(제4유형 변경금지 점검): 화면은 이미 유형과 상관없이 `object-contain`/`resizeMode="contain"`이고 크롭·필터·
  오버레이가 없었다. 이를 `@pinvi/domain` `SOURCE_IMAGE_FIT='contain'`으로 공용화하고(웹 `style.objectFit`·모바일
  `resizeMode`가 이 값), 마커 팝업·목록 썸네일 같은 작은 표시 지점용 `introductionThumbnail()`(대표 이미지 + 출처 줄 + 그
  이미지의 공공누리 유형 링크)을 더했다. 근거: 제4유형 약관 "저작물을 변경하거나 2차적 저작물 등으로 작성할 수 없습니다",
  제0유형 약관도 "일부를 잘라 이용한 사진저작물"을 저작인격권 침해 예로 든다 — `cover` 크롭은 '변경' 소지라 모든 유형
  `contain`. 표시 지점 점검: main에 출처 이미지를 그리는 곳은 장소 상세(웹 `SourceIntroduction` — 지도 상세 카드·여행
  `PlaceInfoPanel`, 모바일 `SourceIntroduction` — `PlaceSheet`)뿐이고 둘 다 이미지마다 유형 링크·블록마다 출처 줄이 붙는다.
  마커 팝업 사진 썸네일은 병행 작업(pinvi-wt-ui-popup)이 `introductionThumbnail()`을 쓰면 같은 규칙을 따른다.
- Map 짝 PR: 축제 이미지 `Type2`·`Type4`·`Type0`과 관광지 `Type0`을 Map이 버리고 있었다(관광지 1~4는 이미 담음) —
  Map `tourapi_kogl_type()`로 고친다(digitie/kor-travel-map#1578).
- 한계: #809 내부 모바일 빌드는 이미지 `kogl_type`이 1·3 밖이면 상세 카드 검증이 실패한다(공개 출시본 없음 — 받아들임).
- 시험: api unit `test_visitor_info_projection`(제0유형 표시, 제2·4유형 설정 on/off, 기본값 true), `test_source_introduction`
  (평면 키 `Type0`·`Type2`·`Type4` 읽기와 설정 on/off). domain `SOURCE_IMAGE_FIT`·`introductionThumbnail`. web
  `SourceIntroduction`(objectFit contain, 제0·2·4유형 이미지별 링크). T-VISITOR-INFO ②④ 닫음(③ 개인정보처리방침 검토는 남음).

## 2026-11-29 (claude) — 개인정보 처리방침 구체화(draft-0.2) — 코드 전수 조사 + 웹 게시본 15절 동기

- 요청(소유자): "개인정보처리방침도 최대한 구체화 해". 내부 테스트 단계라 CPO·시행일은 '미정'으로 두고 문서 상단에
  "정식 공개 전 확정 필요"를 적었다(소유자 지시). 서비스 성격은 비상업·상용화 계획 없음.
- `docs/legal/privacy-policy.md` draft-0.1 → draft-0.2: 작성지침 기재항목 순서로 15절(목적·항목·보유·파기·제3자 제공·
  위탁·국외 이전·외부 서버 직접 요청·위치·쿠키·권리·안전성·CPO·구제·변경). 모든 문장을 코드에서 확인한 사실로 썼다
  (근거 file:line은 `docs/compliance/pipa.md` §9.1).
- 바로잡은 사실: ① 해외 날씨 provider 국외 이전은 없다(kor-travel-weather `/resolve`는 자체 DB만 읽음) ② Resend는
  도쿄 발송 리전이어도 데이터는 미국 저장 → 국외 이전 8항목 표 ③ 텔레그램 알림(opt-in)은 국외 이전 ④ Google 로그인은
  이전이 아니라 수신 ⑤ 브라우저가 unpkg.com에서 지도 아이콘을 직접 받는다(새로 고지) ⑥ 기기 위치는 화면에서만 쓰고
  서버로 보내지 않는다 ⑦ geofencing 기본 꺼짐이라 안전성 조치에서 뺐다 ⑧ `support@pinvi.kr` 주소 근거가 없어 뺐다.
- 코드와 약속이 어긋나는 곳은 처리방침에 `[공개 전 확정: …]`으로 그대로 드러내고 `docs/tasks.md` T-PRIVACY-GAPS로
  올렸다(파기 수동 실행, 탈퇴 뒤 여행 잔존, email_queue·위치 archive·백업 무기한, API 로그 이메일 원문·로그 회전 없음,
  만 14세 확인 없음).
- 웹 게시본 `apps/web/lib/legalDocs.ts` PRIVACY를 15절 전부로 교체(종전에는 외부 전송 절이 통째로 없었다).
  `apps/web/tests/legalDocsSync.test.ts`가 정본과 절 제목·버전·시행일·CPO 미정 표기를 대조하고, web CI가
  `docs/legal/privacy-policy.md` 변경에도 돌도록 경로 필터에 추가했다.
- 재동의 영향 없음: 문서 표시 버전(draft-0.2)과 동의 기록 버전(`ACCEPTED_CONSENT_VERSIONS=("v1.0",)`)은 별개이고,
  동의 게이트는 버전을 거르지 않는다(`apps/api/app/core/consent_deps.py`). 강제 재동의 로직은 바꾸지 않았다.
- 법령·외부 근거 URL은 `docs/legal/README.md` "처리방침 작성 근거". 법률 자문이 아니며 변호사 검토 마커는 남겼다.

## 2026-11-29 (claude) — 장소 정보 아이콘 항목·날짜 옆 날씨·예보 축약·지도 팝업 미리보기(화면 개선 4건)

- 요청(소유자, 스크린샷 3장): ① 장소 상세 항목 칩(날씨·예보/영업 정보/메모/링크…)을 글자 없이 아이콘만 ② "날짜 날씨"도 장소별
  예보처럼 날짜 옆에 날씨(아이콘+최고/최저), 누르면 팝업 상세 ③ 장소·날짜 예보 표시 축약 — 핵심(하늘·기온·최저/최고·강수확률)만
  한두 줄, 출처는 본문에서 빼고 "예보" 옆 작은 아이콘 팝업(출처·갱신 시각·오래된 정보) ④ 지도 마커 팝업을 더 작게, 더 많은 정보로 —
  "상세보기"가 열던 정보를 팝업에서 바로 축약해 보이고 "상세보기"는 전체 상세로, "일정에 추가"는 아이콘+짧은 라벨.
- ① `PlaceInfoPanel` `SectionToggles`: 44px 정사각 아이콘 버튼. 이름은 `aria-label`·`title`(툴팁), 특보 배지는 장식 + 이름에 "(특보 있음)",
  펼친 항목은 반전 색(ink 바탕) + 아래 표지 막대(색만으로 전하지 않음), `focus-ring`. testid는 그대로.
- ② `TripDayWeatherChip`(신규): 일자 탭 버튼 옆에 아이콘 + 최고/최저. 값은 domain `dailyForecast`(기상청 TMX/TMN 우선, 대표 상태·최대
  강수확률)를 "그 날짜 0시"를 기준으로 불러 고른다 — 오늘이 아닌 일자도 같은 규칙. 공통 `@kor-travel/ui/popover`로 그 날짜의
  `TripWeatherSummary`를 띄운다(첫 장소 기준 — 아래 "날짜 날씨"와 같은 값·같은 새로고침). 그 날짜 예보가 없으면 그리지 않는다.
  domain `weatherNow` 계산 함수의 카드 타입을 `Pick<FeatureWeatherCard,'metrics'>`(`WeatherMetricsSource`)로 넓혀 일자 카드도 쓴다(호환).
- ③ `TripWeatherSummary`: 그룹(현재·예보·미세먼지·시간대별)마다 한 줄 — 상태 아이콘(대표 하늘·강수형태) + 이름 + 출처 아이콘 +
  핵심 지표만. 나머지(체감온도·습도·바람·운량·강수량·"강수형태 없음")는 "+N" 펼침(`aria-expanded`/`aria-controls`, 접힘은 `hidden`).
  핵심이 하나도 없으면 있는 값을 그대로 보인다(지어내거나 숨기지 않음). 출처 괄호 줄과 "오래된 정보 포함" 배지는 본문에서 빼고
  `WeatherSourceInfo`(신규, 공통 Popover) 팝업으로 — 출처·갱신 시각(KST)·오래된 정보. 오래된 정보면 아이콘이 경고 색·경고 모양으로
  바뀌고 이름·툴팁에도 적는다. 장소 날씨(`TripPoiList`)·날짜 날씨·날짜 칩 팝업이 모두 이 컴포넌트다.
- ④ `FeaturePopupCard`(신규): 탐색 지도(`FeatureMapView`)·여행 지도(`TripMapView`) 마커 팝업 공용. 썸네일(원본 `object-contain`, 크롭·필터
  없음)·이름·분류·닫기(X) / 주소 / 오늘 영업시간(행사·공지는 기간) / 날씨 한 줄(domain `currentWeather`·`todayRange` — "현재 기온 N°C ·
  상태 · 최고/최저", 오래된 정보 표시) / 소개 두 줄(line-clamp) / 출처·공공누리 한 줄 — 값이 있는 것만. "상세보기"(기존 전체 상세 시트:
  소개 전문·영업시간·사진 갤러리·공공누리·이용 안내·홈페이지·카카오/네이버)와 "+ 추가"(이름 "일정에 추가")를 한 줄 44px 버튼으로.
  여행 지도 팝업은 상세·날씨를 팝업이 뜰 때 따로 읽는다(`useFeatureDetailCard`·신규 `useFeatureWeather`, weather feature는 읽지 않음).
  탐색 지도의 옛 `currentTempC`(첫 기온성 metric — 최저/최고를 집을 수 있었다)는 domain `currentWeather`로 대체. popup 비키기
  (`usePopupClearOfOverlays`, `feature-map-popup` 루트 ref)·내 위치 따라가기(#816)는 손대지 않았다. 모바일 탐색 지도 탭 → 상세 시트
  직행(ADR-056)은 유지 — 시트를 닫으면 이 미리보기 팝업이 남는다.
- 디자인: 새 색·폰트 없음(토큰 `ink/canvas/surface-soft/hairline/muted/warning-*`), 공개 웹은 다크 모드 없음(DESIGN.md). 작은 아이콘
  버튼(출처 i·"+N"·닫기 X·날짜 칩)은 시각 크기는 작게 두고 `before:` 투명 표적으로 44px를 채운다.
- 시험: vitest — `FeaturePopupCard`(5)·`TripDayWeatherChip`(3)·`TripWeatherSummary`(핵심/펼침·출처 팝업·오래된 정보로 갱신)·
  `PlaceInfoPanel`(아이콘만·이름·툴팁·펼침 색). e2e `map-popup-weather-compact.e2e.ts`(이름 접두어 "컴팩트 팝업·날씨", `test:e2e:map-canvas`
  grep·파일 목록에 추가): 날짜 칩 팝업, 출처 팝업(출처·갱신·오래된 정보, 핵심만 두 줄 이하), 아이콘 항목(이름·툴팁·44px·펼침 색·focus
  outline), 탐색 지도 팝업 미리보기 → 상세보기 전체 시트, 여행 지도 팝업 컴팩트 "일정에 추가", 390px 팝업 화면 안. live 카탈로그
  WX-009 출처 셀렉터를 `[title^="출처: "]`로(출처가 span 괄호에서 아이콘 버튼 툴팁으로 옮겼다).
- 전/후 스크린샷: mocked canvas(`PINVI_E2E_EXPECT_VWORLD_CANVAS=1`, Docker `pinvi-pw-node26:1.65.0`) 데스크톱 1440·모바일 390.
- #818(ADR-080) rebase 후속: 팝업 사진은 domain `introductionThumbnail`(`SOURCE_IMAGE_FIT` contain)로 고르고, 사진 바로 아래 출처 줄(기준일 포함)과
  공공누리 유형 링크(`license_url`, 새 창)를 말줄임 없이 붙인다(`truncate` 제거, 줄바꿈). 팝업의 사진·소개·출처 선택은
  `apps/web/lib/featurePopupMedia.ts` 한 곳 — 국가유산 `unverified_images`(#822) 같은 다른 이미지 묶음은 여기서 이어 붙인다.
- 적대 리뷰 반영(2026-11-30, v3):
  - A1 팝업 축소 — 옛 팝업(이름·분류 + 전폭 버튼 두 줄) 크기대로: 폭 240px 상한(카드 200px + 안쪽 여백 8·10px,
    `.pinvi-compact-popup`), 48px 사진 옆에 이름·분류 / 날씨(아이콘·현재·최고/최저 + 출처 아이콘) / 주소 / 오늘 영업시간을
    아이콘 + 짧은 한 줄씩(말줄임), 소개 한 줄 말줄임, 출처·공공누리 줄은 말줄임 없이 줄바꿈, 버튼 데스크톱 36px·coarse
    pointer 44px(`pointer-coarse:min-h-11`). 날씨 뜻("현재 기온 N°C, 상태, 최고·최저")은 `role=img` 이름·툴팁에 온전히.
  - A2 출처 팝업의 갱신 시각은 그룹(현재·예보·미세먼지·시간대별)별 — 보인 값의 `observed_at`·`issued_at` 중 가장 늦은
    것, 없으면 줄을 만들지 않는다(카드 `latest_at`으로 대신하지 않음). "오래된 정보"는 공개 계약에 지표별 신호가 없어
    (`is_stale`는 카드 하나 — 서버 `any(source_stale)`) 카드 단위로 두고 문구에 그 한계를 적었다.
  - A3 날짜 칩·출처 팝업의 `onOpenAutoFocus` 막기를 없앴다 — 열면 첫 컨트롤(없으면 팝업 자체, `aria-describedby`로
    내용 낭독)로 초점이 들어가고 Escape로 트리거에 돌아온다. A4 `useFeatureDetailCard` 첫 렌더부터 로딩. A5 두 팝업
    `collisionPadding={16}`.
  - A7 여행 지도 팝업에도 `usePopupClearOfOverlays`(지도 화면 상자 기준), 팝업 날씨 줄도 출처 아이콘, 최고=최저면 하나,
    닫기 X는 `focus-visible:outline-offset-0`.
  - B3 선택한 일자의 날짜 칩은 팝업 없이 표시만(아래 "날짜 날씨"와 중복 제거), 핵심 지표는 하늘·강수형태·기온 라벨을
    sr-only로, 강수확률은 물방울 아이콘으로 바꿔 데스크톱 패널에서 한 줄(뜻 텍스트는 그대로 — 시험·낭독 정본).
  - B2 여행 지도 팝업 날씨는 place만 읽고, 팝업 상세·날씨는 5분 메모리 캐시(`lib/ttlCache.ts`).
  - 소유자 결정(2026-11-30): 모바일도 마커 탭 → 작은 팝업 먼저, "상세보기"로 시트(ADR-056 개정). 시트가 열리면 팝업을
    내리고 시트를 닫으면 선택을 끝낸다(다시 띄우거나 읽지 않음). 모바일 팝업은 바깥 탭·지도 드래그(`useCloseOnMapDrag`)로
    닫힌다. live 카탈로그 CORE-013·CORE-019·SRCH-045·WX-016을 새 흐름에 맞췄다.

## 2026-11-28 (claude) — 내 위치 따라가기가 검색 선택 이동을 되돌리던 문제(탐색·여행 지도, PR #816)

- 보고(소유자): "dmz 자생"으로 검색해 DMZ 자생식물원을 고른 뒤 지도에서 누르려 하면 지도가 리셋되는 듯 검색 결과가 사라진다.
- 원인(코드 분석 기반, 소유자 확인 대기): `apps/web/lib/useLocationFollow.ts` 따라가기(follow) 모드는 손으로 끈 이동(`dragstart`·
  마우스/터치 move)만 해제 신호로 봤다. 검색 선택(`FeatureMapView.handleSearchSelect`의 `flyTo`)·묶음 펼치기·여행 지도 장소 선택처럼
  사용자가 고른 카메라 이동은 원본 이벤트가 없어 해제되지 않았고, 다음 `watchPosition` 갱신이 `easeTo`로 지도를 내 위치로
  되돌렸다(진행 중인 `flyTo`도 끊는다). 고른 장소의 popup이 화면 밖으로 밀려 "리셋·결과 사라짐"으로 보인다. 따라가기를 켠 적이
  없으면 나지 않는다 — 소유자 화면의 따라가기 상태는 확인하지 못했고(배포 PinVi는 공개 URL이 없어 실기 재현 못 함), 검색 선택 뒤
  카메라를 되돌리는 다른 경로는 코드에서 찾지 못했다.
- 수정(적대 리뷰 2인 반영 후 최종): 이동을 둘로 나눴다.
  - **사용자가 고른 이동**은 호출부가 옮기기 직전에 `notifyUserMove()`로 알리고, 따라가는 중이면 `tracking`(따라가기 해제, 점은 계속
    갱신, 버튼으로 복귀)으로 바꾼다 — 탐색 지도 검색 선택·서버 묶음 마커·"여기서 주변 보기", 여행 지도 목록/마커 장소 선택(고른
    장소·포커스 요청이 바뀐 경우만). 라이브러리 기본 묶음 거품(`ClusterLayer`)은 직접 `flyTo`하므로 훅이 지도 컨테이너 캡처 click에서
    `[data-is-cluster="true"]`를 보고 같은 처리를 한다.
  - **화면이 알아서 하는 이동**(여행 장소 재맞춤, popup 비키기, resize, 자동 센터링)은 따라가기를 끄지 않는다. 여행 지도는 따라가는
    동안 자동 재맞춤(`fitToPoints` — 장소 목록 참조 변경·패널 크기 변경)과, 같은 선택의 재실행 `flyTo`를 하지 않는다(`isFollowing()`).
  - 첫 측위 전(`locating`)에 고른 이동이 있었으면 첫 위치에서 카메라를 옮기지 않고 `tracking`으로 점만 찍는다(지도 늦게 붙는 경로 포함).
  - 따라가는 중에 버튼을 다시 누르면 카메라를 다시 잡는다(복구 경로).
  - 1차 안(원본 이벤트 없는 `movestart`를 화면 이동으로 추론 + 거리 문턱)은 버렸다 — 사용자 선택 이동과 화면 자동 이동이 MapLibre
    이벤트로는 구별되지 않아 재맞춤·popup 비키기가 따라가기를 끄고, 표시 ref가 moveend 유실 시 묶일 수 있었다.
- 시험: `useLocationFollow.test.ts` 가짜 지도를 MapLibre 6.17처럼(카메라 호출 안 동기 `movestart`, 진행 중 이동을 끊으면 `moveend` 먼저)
  보강하고 6건 — 우리 ease 진행 중 검색 flyTo 끼어듦, 재맞춤 `fitBounds`·popup `panBy`는 유지, 기본 묶음 거품 클릭은 해제, 첫 측위 전
  선택 뒤 첫 위치가 카메라를 뺏지 않음(즉시·지도 늦게 붙는 경로), 따라가는 중 버튼 재클릭 복구. `tripMapViewFit.test.tsx` 2건 — 따라가는
  동안 목록 변경·패널 크기 변경에 재맞춤 없음(끄면 다음 계기부터 맞춤), 목록 선택은 알린 뒤 이동·같은 선택 재실행은 이동 안 함·포커스
  요청은 다시 이동. web lint·typecheck·vitest 전체 707(Docker node 26.13.1). Playwright는 돌리지 않았다.
- 재리뷰 2인 후속(결함 없음·머지 가능 판정 뒤 경미 사항): ① 기본 묶음 거품 캡처 click 감지를 첫 위치 뒤가 아니라 측위를
  시작하는 즉시 문서 캡처 단계에 붙이고(클릭 순간 이 훅의 지도 컨테이너 안 거품인지 확인 — react-doctor effect 정리 규칙도
  만족), 첫 위치 대기 중 거품 클릭도 `notifyUserMove`로 처리(첫 위치가 카메라를 뺏지 않음).
  ② 여행 지도 `lastFocusRef`는 `selectedPoiId`가 null이 될 때만 잊는다 — 일자 숨김/재표시로 고른 장소가 지도 목록에서 잠깐
  빠졌다 돌아오는 것을 고른 이동으로 오인하지 않는다. ③ 탐색 지도 배선 컴포넌트 시험(`FeatureMapView.followIntent.test.tsx`:
  검색 선택·서버 묶음 마커·"여기서 주변 보기"가 flyTo 직전에 알림, 좌표 없는 결과는 알리지 않음). ④ 실제 브라우저 회귀를
  `apps/web/e2e/map-location-follow.e2e.ts`에 추가(가짜 GPS — `addInitScript`로 `navigator.geolocation` 제어, 재리뷰 하네스
  R1·R6에서 옮김): 따라가기 중 검색 선택 → 위치 갱신 → popup 화면 안·`tracking`, 측위 대기 중 선택 → 첫 위치가 카메라를
  뺏지 않음. `test:e2e:map-canvas` grep에 추가(CI web.yml이 실행). **실제 브라우저 재현: PR 전 R1·R2·R5·R6 실패, PR 후 통과**
  (재리뷰어 하네스, Docker `pinvi-pw-node26:1.65.0` canvas 모드). 로컬 검증: web `npm run doctor`(No issues)·lint·typecheck·vitest 715, 같은 이미지에서
  `map-location-follow.e2e.ts` canvas 3건 통과.

## 2026-11-28 (claude) — kor-travel-common 최신 채택(py 0.1.0.dev3·ui 0.2.8·tokens 0.1.9)

- Python(api·etl) 핀 f1faf56(dev2) → aefdc86(tag `py-v0.1.0.dev3`, common registry canonical ref), 정책 checkout ref 120c749 → 73761c5(common #98).
  dev2 대비 추가분은 `kortravelcommon.dagster_ops`(공용 Dagster 실행 상태·제어 계약)뿐이라 앱 코드 변경 없음.
- web: ui 0.2.6→0.2.8·tokens 0.1.7→0.1.9(mobile은 tokens만), guard common-ref 73761c5, pack e131a1e(artifact 15246325203, SHA256 대조 일치).
  0.2.8은 수집 파이프라인·Dagster workbench export 추가(additive). toast는 받지 않는다. OpenAPI·마이그레이션 변경 없음.

## 2026-11-27 (claude) — 장소 상세 출처 소개 일반화 + 이용 안내(Map visitor_info, ADR-126)

- 목표: Map ADR-126(PR #1564·#1565)가 공개 `GET /v1/features/{id}`에 최상위 `visitor_info`(`PlaceVisitorInfo`)를 더했다 —
  TourAPI(관광지·문화시설·레포츠·축제)·국가유산 설명문·박물관/미술관·휴양림 표준데이터의 이용시간·휴무·주차·요금·소개·이미지
  (이미지마다 공공누리 유형)·무장애·반려동물. #809의 TourAPI 전용 소개를 이 계약으로 일반화하고 이용 안내를 새로 보인다.
- API: `PlaceDetailCard`·`EventDetailCard`에 `introduction`(일반화)·`visit_guide`(신규). `SourceIntroduction`은 원천 4종
  (`provider`)·`reference_date`·이미지 최대 10장이고, 공공누리 표시는 이미지마다(`kogl_type` 0~4·`license_label`·
  `license_url`) — 최상위 `kogl_type`/`license_*`는 없앴다. 출처 문구는 원천별 PinVi 고정값, 모르는 원천은 통째로 뺀다.
  이미지 라이선스는 fail-closed(유형·변경/상업 허용 값 모순·미상이면 뺌), 상업적 이용금지(제2·4유형)는 상업성 판단 전까지
  뺀다. 이미지 허용 호스트는 TourAPI `*.visitkorea.or.kr`뿐(국가유산 이미지·옛 `image_url` 안 보임). `visitor_info`가 없는
  옛 Map 응답이면 #809 평면 키로 대신한다.
- 영업 정보: `poi_place_details.extract_place_details`가 구조화 영업시간이 없을 때 `visitor_info.usage_hours`·`rest_days`를
  옛 평면 키보다 먼저 읽는다. 저장 행은 캐시라 "다시 읽어오기" 전에는 예전 값이다.
- 화면: 웹 `SourceIntroduction`(1장 = 전체 폭, 여러 장 = 가로 갤러리, 이미지마다 공공누리 링크, 출처 + 기준일)·새
  `VisitGuide`(원천 문장 표, 요금 `성인 2,000원 · 청소년 1,000원 · 어린이 무료` + 원문, 무장애·반려동물 펼침 배지 —
  아이콘·글자·`aria-expanded`). 지도 상세 카드(place·축제)와 여행 `PlaceInfoPanel`(`소개`·`이용 안내` 항목), 모바일
  `PlaceSheet`(같은 두 항목). 판정·문구는 `@pinvi/domain` `sourceIntroduction.ts`·`visitGuide.ts`.
- 계약: Map user OpenAPI를 Map main `622dc703`(#1564 `aa5f0eb5` + #1565 머지, sha256 `bcc05c77…`)으로 재vendor — PinVi main
  핀 `3010d7ed`(#811) 대비 `visitor_info`(축제 kind=event 포함)와 그 schema 6개, 함께 들어온 Map #1569의 route 요약
  (`RouteSummaryOut`·`RouteEndpointOut`, `FeatureSummary`·`NearbyFeatureSummary`·`FeatureDetailResponse.route`)이 더해진 것뿐이다
  (삭제·경로 변경 없음 — #811·#812·#813이 쓰는 필드는 그대로, 계약 게이트로 확인). 게이트에 `visitor_info`·`PlaceVisitorInfo`·
  `PlaceImage`·`ContentLicense`·`PlaceFee`·`AccessibilityNote`·`PetPolicy` 소비 필드를 고정, M05 pair 계약 user digest 재생성.
  service·admin 스냅샷은 main(#813 등)의 것을 그대로 둔다.
- 시험(Docker, CI와 같은 명령): api `ruff check`·`ruff format --check`·`mypy --strict app`·unit 2,492 통과(새
  `test_visitor_info_projection.py` — 원천 4종·축제·라이선스 fail-closed·평면 키 대체·영업 정보), 실패 3건
  (`test_api_image_provenance`·`test_m05_legacy_rebaseline_receipt`·`test_m05_restore_drill`)은 같은 base에서도 나는 컨테이너
  환경 문제(root·git 미가용)이고 `test_m05_activation_receipt`는 worktree git 포인터 때문에 수집 불가로 뺐다. schemas·domain
  typecheck·vitest(새 `visitGuide.test.ts`), web lint·typecheck·vitest 670(새 `VisitGuide.test.tsx`, 갤러리·이미지별 공공누리·
  배지), mobile lint·typecheck·vitest 49(`TripDetailScreen` 이용 안내 항목). Playwright는 돌리지 않았다(mocked e2e
  `trip-detail`의 detail-card mock에 `visit_guide: null`만 더함).
- 후속: `docs/tasks.md` T-VISITOR-INFO(Map main 재vendor, 제2·4유형 표시 판단, 개인정보처리방침 문구).

- 적대 리뷰 2인 반영(후속 커밋): 영업 정보 `sources`에 visitor_info 필드의 실제 원천을 남기고 화면 `SOURCE_LABELS`에 원천
  4종 추가(모르는 원천은 읽지 않음, 구조화 영업시간을 쓰면 휴무도 구조화 값 우선) · 패널/시트의 이용 안내에서 영업 정보
  항목이 이미 보이는 이용시간·휴무를 뺌(`omitShownHours`) · Map 결정 번호를 ADR-126으로 정정 · 클라이언트 zod를 관용으로
  (`provider`·분류·요금 대상은 문자열, 공공누리 유형은 정수, 블록 `.catch(null)`, 반려동물 2,000자·시설 코드 정규식) +
  서버↔클라이언트 golden(`apps/web/tests/fixtures/detail-card-golden.json`) · #809 호환 최상위 `kogl_type`/`license_*`(첫 이미지,
  deprecated) 복원 · 개인정보처리방침 §4에 장소 사진 외부 직접 로딩 고지(변호사 검토 표시) · 모바일 갤러리 `FlatList`
  가상화 · 제0유형 fail-closed · `fee_text`가 있으면 0원을 "0원"으로 · `<script>`/`<style>` 내용째 제거 · 펼쳤을 때만
  `aria-controls`, 모바일 배지 라벨에서 기호 제외, 무장애 줄 `break-words`, 갤러리 틀 고정 · 360px mocked e2e(사진 3장
  갤러리·이미지별 공공누리·배지 `aria-expanded`·페이지 가로 스크롤 없음) 추가.

- 리뷰 후속(2026-11-28): TourAPI 행의 옛 평면 키 이용시간·휴무도 출처 `tourapi`, `SOURCE_LABELS.krheritage`를
  `국가유산청, www.khs.go.kr`로, `omitShownHours`는 저장된 그 필드 출처가 이용 안내 원천과 같을 때만 뺀다. pois.md에 #809
  호환 한계(원천≠tourapi·이미지 3장 초과·유형∉{1,3}이면 #809 앱의 카드 전체가 `RESPONSE_SHAPE_INVALID`, 모든 사진 아래 첫
  이미지 표시만) + 모바일 0.1.0 미출시(eas `internal`, submit 없음) 확인을 적었다. react-doctor(`--blocking warning`) 지적
  (index key, 모바일 소개 복잡도·inline renderItem) 정리, `removeClippedSubviews` 제거, 표시 전용 enum 주석.
- 검증(CI와 같은 명령, 로컬 Docker): api ruff·format·mypy·관련 unit, 프런트 lockfile·styling·check:dependencies·web/mobile
  `npm run doctor`(No issues)·lint·typecheck·vitest(web 699·mobile 51·domain 206·schemas 27)·web build. **Playwright는 N150에서
  실행**: 커밋 `8b40d3db`(이 기록을 더하기 전, 코드는 같다)의 `git archive`를 N150(`digitie-at-n150`, x86_64, Ubuntu 26.04) 임시 디렉터리에 풀고
  `scripts/n150-playwright-runner.sh -- npm -w @pinvi/web exec -- playwright test trip-detail.e2e.ts --workers=2`
  (공식 이미지 `mcr.microsoft.com/playwright:v1.65.0-noble`, 전용 볼륨 접두사, mocked origin 13805) → **32 passed, 4 skipped**
  (VWorld canvas 전용 시험은 `PINVI_E2E_EXPECT_VWORLD_CANVAS` 없이 skip), 새 360px 갤러리·이용 안내 시험 통과(5.1분). 실행 뒤
  임시 디렉터리·볼륨은 지웠다.

## 2026-11-27 (claude) — 장소 상세 "○○국립공원 안" (플래그 기본 꺼짐)

- detail-card에 Map containing-areas를 싣고 칩으로 보인다(위험지역만 경고). `PINVI_MAP_CONTAINING_AREAS_ENABLED=false` 기본.
- 다음: Map #1566 재적재 배포·확인(active 국립공원 23·면적비 0.9~1.1) **뒤에** prod env에서 플래그를 켠다. 순서가 바뀌면
  버퍼 경계(공식의 2~4.8배)로 틀린 "○○국립공원 안"이 보인다.

## 2026-11-27 (claude) — 등산 코스를 일정에 추가(Map ADR-128 `route` 요약)

- 출처: 소유자 결정 — 숲길 구간을 코스로 묶은 Map(ADR-128)의 등산 코스를 PinVi에서 일정에 넣는다. 기본값: 코스
  **출발점**에 POI 하나(도착 POI는 만들지 않는다), `feature_id` = 코스 feature, 거리·소요시간은 기존 `feature_snapshot`에.
- Map은 등산 코스 feature의 좌표(`lon`/`lat`)를 출발점으로 두고, 목록·상세·batch trip card에 `route` 요약
  (`route_type`·`length_m`·`duration_minutes`·`duration_basis`·`difficulty`·`shape`·`start`/`end`)을 싣는다.
- API: `RouteSummary` 스키마(`FeatureSummary`·`FeatureDetail`·검색 `PlaceSearchResult`에 `route`, 검색에 `kind`), batch
  trip card의 additive `route`를 읽어 trip view snapshot에 싣는다(계약 위반 요약은 요약만 버림). 스키마 변경·migration 없음.
- web: 지도 feature·검색 결과로 코스를 추가하면 snapshot에 `kind`·`route`가 남고, 일정 항목에
  `등산 코스 · 4.2 km · 약 2시간 30분(추정) · 보통` 줄(`@pinvi/domain` `routeSummaryLine`)이 보인다. 검색 목록·여행 지도
  팝업도 같은 줄을 보인다. 날씨·일출몰은 POI 좌표(= 출발점)를 그대로 쓴다.
- 미구현(선택): 여행 지도에 코스 선 그리기 — in-bounds `include_geometry`·`kinds` 계약은 남아 있으나 레이어 코드는 #805가
  지웠다. 비용 대비 후속.
- 배포: Map API 회전(ADR-128 공개 `route`) 뒤에야 값이 채워진다. 그 전에는 `route`가 없어 종전과 같다.
- 다음(후속 필수): Map #1569 머지 뒤 다음 정식 Map OpenAPI 재vendor(user·service — 서비스 런타임 핀·provenance 포함, Map consumer-rollout pending receipt와 한 pair)에서 `RouteSummaryOut`·`RouteEndpointOut`과 `FeatureSummary`·`NearbyFeatureSummary`·`FeatureDetailResponse`·`FeatureTripCard`의 `route`를 `_CONSUMED_FIELD_CONTRACTS`에 고정한다. 배포 순서는 Map 먼저(아니면 PinVi 재시작 — 프로세스 캐시의 route 없는 카드).

## 2026-11-27 (claude) — 로그인 유지(1년) — refresh 회전 계열·절대 만료·재사용 감지

- 출처: 소유자 요청 "로그인 시 로그인 유지기능 추가. 유지 기간은 1년."
- 변경 전: access JWT 10분(cookie Max-Age 10분), refresh opaque 7일(cookie Max-Age 7일 — 브라우저 세션 cookie가 아님),
  회전마다 새 row가 now + 7일을 받아 **절대 상한 없는 미끄럼**이었다. 회전된 토큰 재사용은 401만(계열 폐기 없음).
- 0110: `user_sessions.family_id`(로그인 1회의 회전 계열)·`remember_me`·`absolute_expires_at`(로그인 + 365일,
  CHECK `expires_at <= absolute_expires_at`)·`rotated_at`, `oauth_login_states.remember_me`·
  `oauth_mobile_exchanges.remember_me`. 기존 row는 remember=false, absolute = 그 row `created_at` + 365일
  (1년 뒤 한꺼번에 재로그인하지 않게). `lock_timeout` 5초.
- 세션: 유지 안 함 = 7일 미끄럼(종전과 같음) + 새 절대 상한 365일. 유지 = refresh 만료가 절대 만료(로그인 + 365일)로
  고정. access 10분은 그대로. `pinvi_refresh` Max-Age는 서버 세션 만료까지(유지 365일/유지 안 함 7일), cookie 속성
  (HttpOnly·SameSite=Lax·prod Secure) 불변. 설정 `PINVI_REMEMBER_ME_DAYS`(기본 365, 1~365) — 기본값으로 충분해
  Manager compose 배선이 필요 없다.
- 운영 권한 역할(admin/operator/cpo)은 `remember_me`를 무시한다(pipa §6 Admin 세션 정책). 역할 부여는 이미 세션을
  모두 폐기한다. `PRIVILEGED_ROLES`를 `app/core/rbac.py`로 올려 lifecycle 서비스와 같이 쓴다.
- 재사용 감지(신규): 회전으로 폐기된 토큰이 15초 유예 뒤(또는 계열이 그 뒤 다시 회전한 뒤) 다시 오면 계열 전체
  폐기 + `access_token_version` +1 + `auth.refresh_reuse_detected` 경고. 회전·폐기는 `app.users` row lock으로 직렬화.
- OAuth: start 본문 `remember_me` → state row → callback은 소비한 state 값만 사용(callback 쿼리 무시). 계정 연결
  callback은 새 세션을 발급하지 않는다. 모바일 Google start는 선택 본문 `{remember_me}` → state → 교환 코드 row.
- UI: 웹 `/login` 체크박스 "로그인 유지"(라벨·설명 `aria-describedby`, 44px 행, 기본 해제, 소셜 버튼도 같은 값),
  모바일 로그인 `Checkbox`. 관리자 사용자 상세 세션 표 상태에 "· 로그인 유지". 관리자 로그인 폼은 보내지 않는다.
- 보존: PII 보존 job은 폐기/만료 + 30일 row만 지워 유지 중인 row와 충돌하지 않는다. pipa §2·개인정보 처리방침 §7에
  최대 365일 + 30일을 적었다.
- 시험: integration `test_auth_remember_me.py`(수명·cookie Max-Age·회전 승계·절대 상한·권한 역할·재사용 감지/유예·
  로그아웃·비활성화·비밀번호 재설정 폐기·직렬화·OAuth state 저장/쿼리 위조 무시·link 무세션·모바일 로그인/OAuth 교환),
  기존 auth/oauth/mobile/admin/retention 시험, web `loginRememberMe.test.tsx`.
- 배포: API(0110 마이그레이션 — `api-entrypoint`가 기동 시 적용)·web 이미지. 모바일은 다음 앱 빌드부터 체크박스가
  보인다(이전 빌드는 본문 없이 호출 → 유지 안 함).

## 2026-11-27 (claude) — 주유소·교통 돌발: transport 공개 유가 화면과 같은 표시, 장소 layer와 겹침 제거

- 출처: 소유자 요청 "주유소 정보는 transport의 fuel 참고해서 동일한 스타일, 취급하지 않는 유종은 표시하지 말 것" + 후속 "주유소 마커가
  너무 크고 모양이 별로", "토글을 끄면 주유소가 일반 장소로도 보이지 않게, 켜면 중복 없이", "도로 돌발도 마찬가지".
- 기준: kor-travel-transport origin/main `/public/fuel`(`journey-controls.tsx` PlaceDetails·`transport-map.tsx` MapMarker·
  `fuel-brand-icon`·`lib/fuel-brands`·`lib/place-marker-style`). 규칙은 `@pinvi/domain` `fuelStation.ts`(웹·모바일 공용).
- 상세(웹 `TransportDetailDialog` → 공용 `FuelStationInfo`, 모바일 `TransportItemCard`): 판매 유종만(가격 null·0·음수·NaN 행 없음 —
  "판매 안 함"·"-" 없음), transport 이름·순서(휘발유·고급유·등유·경유·LPG), `1,689원/L`, 7일 넘은 값 "오래됨", 상표 로고(오피넷
  원본 GIF를 transport에서 바이트 그대로 복사, `public/fuel-brands/README.md`), 편의시설(셀프·24시간·세차·정비·편의점), 데이터 출처
  (기준정보 반영·제공기관 공시). 휴게소 주유소·가격 추이도 같은 판매 규칙. 교통 돌발 상세는 노선 배지("0010 · 경부선") → 유형·처리
  상태 → 내용 순서.
- 마커: 주유소 = 로고 칩(46×30) + 흰 가격 라벨("휘 1,650", 판매 유종만), 교통 돌발 = 24px 원 배지(예전 MakiMarker 핀 대체).
  화면 22,000px²당 1곳(6~60) 예산을 넘을 때만 묶는다(transport `clusterAtScale`).
- 계약: PinVi `FuelStationItem`에 Map이 이미 주던 `brand_code`·`source_last_seen_at`, `HighwayIncidentItem`에 `route_no`를 더했다
  (additive, nullable — 계약 게이트가 vendored Map OpenAPI와 대조). 디자인 토큰 `warning-text`·`warning-bg` 추가(admin-warning과 같은 값).
- 장소 layer 제외(ADR-076 보강 D6): `/features/in-bounds`·`/features/nearby`가 주유소 장소(카테고리 `0602` 계층)와 krex 교통
  notice(`99000000`+`roadblock`)를 서버에서 뺀다. 주유소 계층을 `category`로 명시한 요청·통합 검색·여행 POI는 그대로. Map 서버 클러스터
  개수는 포함(Map에 제외 필터 없음 — 후속 후보).
- 보이지 않는 것(Map이 싣지 않음, 지어내지 않음): 품질인증·전산보고, 시군구 등급·평균 대비, 30일 그래프. 모바일 지도 마커 모양은 그대로.
- 배포: API·web 이미지(같은 회전, 순서 무관 — 새 필드는 nullable). 모바일은 다음 앱 빌드. 마이그레이션 없음.
- 다음 후보: Map in-bounds에 제외 필터(클러스터 개수 정확도), Map 상태 표면에 `is_kpetro`·`is_electronic` 추가(transport export에는 있다) → PinVi 품질인증 배지.

## 2026-11-27 (claude) — 일정 장소를 날짜끼리도 끌어 옮기기

- 출처: 소유자 요청 "pinvi 에서 같은 날짜안에서만 위치가 DND 가능한데 날짜끼리도 이동가능하도록". 웹 일정 패널은
  펼친 일자 하나의 목록에서만 HTML5 DnD(라이브러리 없음)로 순서를 바꿨고(`/pois/reorder`, 클라이언트가 그 일자 전체의
  새 키를 보냄), 다른 일자로는 장소 편집기의 일자 선택(`PATCH day_index` → 맨 끝)으로만 갔다.
- API `POST /trips/{id}/pois/{poi_id}/move` `{day_index, before_poi_id|null}` + `If-Match`(옮길 장소 version). 같은
  일자 안 이동과 다른 일자로의 이동이 한 요청·한 트랜잭션이다: Trip 잠금 → (장소 + 도착 일자) id 순 잠금·version 확인
  → 서버가 최신 순서에 기준 장소로 자리를 정하고 보통은 이웃 키 중간값으로 옮긴 한 행만 쓴다(자리가 없을 때만 도착 일자를
  균등 키로 다시 매김). 출발 일자는 쓰지 않는다(빠진 자리뿐). 제자리 이동은 쓰기·version·broadcast 없음. 기준 장소가 그 일자에 없으면 409
  `SORT_ORDER_CONFLICT`, 자기 자신이면 422, 일자 없음 404, viewer 403. 실시간 `poi.moved`(metrics·web 무효화 목록 등록).
  일자별 경로·거리는 저장하지 않고 요청 때 계산하므로 지울 캐시가 없고, cache target 투영은 기존 행 trigger가 받는다.
- 웹: `usePoiDrag`(패널 하나가 끌기 상태를 공유) — 펼친 일자 행(위/아래 절반으로 앞/뒤), 접힌 일자 줄·빈 일자(맨 끝),
  접힌 일자 미리보기 줄(앞/뒤)이 모두 놓을 자리다. 받을 일자는 primary 테두리·"N일차 맨 끝에 놓기" 안내, 행 사이는 2px 선.
  장소 끌기가 아닌 끌기(파일)는 막지 않는다. Firefox용 `setData`. 같은 일자 순서 변경도 move로 바꿨다(클라이언트 키 계산
  제거, version 충돌을 409로 드러냄). 접힌 일자로 옮기면 "…N일차로 옮겼어요" 안내(role=status).
- 키보드: 장소 줄 버튼의 Alt+↑/↓로 한 칸, 첫·마지막 장소는 이전 일자 맨 끝·다음 일자 맨 앞. 옮긴 뒤 그 일자를
  펼치고 초점을 그 줄로 돌려준다(초점이 body일 때만, 실패해도). 결과는 패널의 상시 live region에 "'X' — N일차 M번째로
  옮겼습니다"/"옮기지 못했습니다"로 알린다. 줄마다 "N일차 M번째." + 사용법을 `aria-describedby`로 붙인다. 손잡이는
  마우스 전용 표시(`aria-hidden`)로 남겼다 — 별도 초점 버튼은 줄마다 탭을 늘리고, Firefox는 `<button>` 위에서 끌기를
  시작하지 못한다.
- 적대 리뷰 2인 반영: (프론트) 행 사이 여백에서 놓으면 일자 맨 끝으로 가던 회귀 → 목록·미리보기 컨테이너가 dragover를
  받아 포인터에 가장 가까운 틈으로 정한다. 전용 MIME `application/x-pinvi-poi`(입력란에 id가 글자로 들어가지 않음,
  장소 끌기 아닌 끌기 무시) + window drop/dragend로 끌기 상태 정리, Safari `relatedTarget` 없음은 지우지 않음, 줄 표시는
  그림자 대신 의사 요소. (백엔드) 매 이동이 뒤쪽 장소 version을 모두 올려 동행 편집에 엉뚱한 409를 내던 것 →
  이웃 키 중간값으로 한 행만 쓰고 자리가 없을 때만 다시 매김. 다른 일자로 옮길 때 장소 댓글 `day_index`도 따라감
  (`PATCH day_index`도). 잠금은 옮길 장소와 도착 일자를 한 문장에서 id 순으로. `optimize_trip_day`(persist)에 잠금·version
  검사가 없는 것은 이번 변경 전부터의 문제라 후속 이슈로 남겼다.
- 모바일(`trips/[tripId]/edit.tsx`): 기존 ↑/↓가 같은 규칙으로 일자를 넘는다(`poiApi.move`, 두 일자 낙관 순서). 모바일 앱에
  끌어 놓기는 원래 없어 추가하지 않았다.
- 시험: API 통합 `test_pois_move.py` 9건(한 행만 쓰기·자리 없을 때 다시 매김·댓글 일자·다른 여행 장소 포함, 다른 일자 기준 앞·빈 일자·맨 끝·같은 일자·제자리 무변경·version/기준/자기/일자
  없음/지워진 장소·viewer 403/editor 200/외부인·동시 같은 version 하나만 성공·동시 같은 일자 둘 다 보존)과 기존 POI 통합
  19건, unit `test_poi_even_ranks.py`, 전체 unit 2420(m05 두 건은 WSL에서 Windows worktree git 포인터를 못 읽는 환경 실패),
  ruff·format·mypy strict. 웹 vitest 682(새 `tripPoiCrossDayDrag` 7, 행 사이 여백·MIME 포함), domain `poiMove.test.ts`, typecheck·lint·React Doctor
  web/mobile 0. mocked Playwright `trip-detail.e2e.ts` 5건(접힌 일자·빈 일자·미리보기 줄 앞·키보드 초점·실제 마우스로 행 사이 여백·409 실패 초점)은 CI에서 돈다.
  live 카탈로그 TRIP-072~074(쓰기 포함, 배포 뒤에만 통과)를 작성만 했고 돌리지 않았다. 기존 TRIP-030·시나리오 reorder
  단언은 move 요청으로 바꿨다.
- 배포: API·web 이미지(마이그레이션 없음). 모바일은 다음 앱 빌드. 구 web은 새 API에서도 `/reorder`로 그대로 동작한다.
- 2026-11-29 main(#806~#817) 위로 다시 리베이스: 충돌은 `TripPoiList` import(#812 `routeSummaryLine`과 합침)·
  `trip-detail.e2e.ts` 끝 describe 두 개 병치·CHANGELOG/journal/resume 줄뿐이고 동작 변경 없음. node 26.13.1에서 lint·
  typecheck·vitest(web 722) 통과. 2026-11-30 #818·#819 위로 한 번 더(충돌: CHANGELOG·tasks-done 줄). 적대 리뷰 2인 막는 결함
  없음 — 반영: live helper 주석 `dropPlacement`→`rowInsertIndex`, decisions·spec v8 이벤트 목록에 `poi.moved`; 나머지 지적은
  `docs/tasks.md` T-POI-MOVE-FOLLOWUP으로 등록.
  같은 날 #820·#821 위로 다시(충돌: `TripDetail` 일자 루프 지역 변수 — #820 날짜 날씨와 끌기 놓을 자리 둘 다 유지, 문서 줄).

## 2026-11-27 (claude) — web e2e 두 건 흔들림 원인 수정(main red 복구)

- 출처: `web` workflow가 main `929b4243`(#805)에서 빨강. 실패는 두 시험이고 둘 다 앱 회귀가 아니라 시험의 측정 경쟁이다.
- `admin-button-states.e2e.ts` "관리자 포커스 규칙은 … 사용자 화면 버튼에는 걸리지 않는다": 버튼 recipe의
  `transition-colors`(Tailwind v4)가 `outline-color`도 전환한다. reduced-motion(0.01ms)이어도 전환은 다음 animation
  frame에야 끝나서, Tab 직후 같은 task에서 읽으면 시작값(currentColor = 흰색)이 나온다(probe: 포커스 직후 동기 읽기
  `rgb(255,255,255)` + `outline-color:running`, 2 rAF 뒤 `rgb(255,56,92)`). CI에서 규칙 제거 전후 한쪽만 frame 전에
  읽혀 "규칙이 사용자 버튼을 바꾼다"로 오판했다(main push·#806 PR·#805 첫 PR run 3회 모두 같은 패턴). `tabFocusOutline`이 요소의
  전환(`getAnimations()`)이 모두 끝난 뒤 최종값을 읽게 했다. 규칙·CSS는 그대로다.
- `trip-detail.e2e.ts` "여행 장소 마커는 원형 + 상자 없는 이름 라벨 …"(VWorld canvas step): 핀 하나 여행은
  `TripMapView.fitToPoints`가 `flyTo`(애니메이션, #619부터)로 맞추는데, 시험이 원과 라벨을 따로 `boundingBox`로 재
  그 사이(~0.6 s) 카메라가 옮긴 거리(수십 px)가 섞였다(trace: 같은 시험 안에서 마커 translate 459→404 px 이동).
  원·라벨을 한 `evaluate`에서 같은 layout으로 함께 재 간격(≥ 3 px, 설계 4 px)과 세로 가운데 정렬을 본다.
  #805와의 관계: #805는 카메라·`mapFitPadding`을 바꾸지 않았고 마커 최종 위치도 같다(전후 모두 `translate(399px, 281px)`).
  다만 geometry 레이어가 빠져 페이지가 가벼워지면서 마커가 ~2 s 일찍 보이게 돼(flyTo 끝나기 ~1.3 s 전) 원래부터 있던
  측정 경쟁이 드러났다(#805 직전 `b83644db` 15/15 통과, main 15회 중 6회 실패).
- 시험: WSL Docker `mcr.microsoft.com/playwright:v1.65.0-noble` + node 26.13.1, CI와 같은 config. 수정 전 main에서
  trip-detail 15회 중 6회 실패 재현, 수정 뒤 `admin-button-states.e2e.ts` 전체 + 마커 시험 `--repeat-each 15` 90/90 통과.

## 2026-11-27 (claude) — 장소 상세에 TourAPI 소개문·대표 사진·출처/공공누리 표시

- 목표: 한국관광공사 국문 관광정보 서비스(KorService2, data.go.kr 15101578) 운영계정 트래픽 증설을 위해 활용사례를
  등록해야 하는데, PinVi 화면은 Map이 이미 적재한 TourAPI 소개문·이미지를 전혀 보이지 않았다(상세 카드는 이름·주소·
  전화·영업시간뿐).
- Map 변경 없음: Map 공개 `GET /v1/features/{id}`의 `detail.facility_info`가 이미 `tourapi_content_id`·`overview`·
  `image_url`·`license`(공공누리 유형 이름)·`attribution`을 준다(공개 projection은 `payload`만 벗긴다 — prod 산막이옛길·
  부산타워·남산서울타워로 확인).
- API: `PlaceDetailCard.introduction`(`SourceIntroduction` — `attribution`·`overview`·`images[]`·`kogl_type`·
  `license_label`·`license_url`). `app/services/source_introduction.py`가 `tourapi_content_id`가 있는 행만 투영한다.
  소개문은 알려진 HTML 태그·제어 문자(Cc/Cf)를 걷어 낸 평문(줄바꿈 보존, `<A코스>` 같은 본문 꺾쇠는 원문 그대로), 20,000자를 넘으면 자르지 않고 뺀다(제3유형 변경금지).
  이미지는 원본 `firstimage`만(원천 썸네일·서버 사본 없음), `*.visitkorea.or.kr` https만(http는 같은 주소 https로),
  공공누리 유형(1·3)을 모르면 싣지 않는다. 제3유형은 `no_derivatives=true`.
- 화면: 웹 `components/map/SourceIntroduction.tsx`(지도 상세 카드 주소 위 + 여행 `PlaceInfoPanel` `소개` 항목),
  모바일 `components/SourceIntroduction.tsx`(`PlaceSheet` `소개` 항목 — 둘 다 고정 항목 뒤·지도 앱 앞, 늦게 생겨도 앞 버튼이 밀리지 않게). 이미지는 크롭·필터 없이 `object-contain`
  (RN `resizeMode="contain"`)으로 그리고 원본을 새 창으로 연다. 소개문은 텍스트로만(4줄·140자 넘으면 `소개 더 보기`,
  `aria-expanded`·`aria-controls`). 출처 줄 `출처: 한국관광공사`와, 이미지가 보일 때 공공누리 유형 링크(kogl.or.kr).
  값이 없거나 이미지가 깨지면 빈 블록·항목·표시를 남기지 않는다. 여행 장소 쪽은 저장하지 않고 같은 detail-card를 읽는다
  (`trip_poi_place_details`·마이그레이션 변경 없음).
- 채움률: prod TourAPI place 18,227건 중 소개문 약 11%. 원인은 상세 예산(run당 600, `detailCommon2` 일 1,000 한도)과
  schedule을 2026-11-24에야 켠 것(그 전에는 11-10 수동 1회) — 하루 순증 약 560건이라 약 한 달 뒤 다 찬다. Map 쪽 조정은
  Map 저장소 몫(이 PR 범위 밖).
- 적대 리뷰 2인(라이선스·XSS / UI·접근성) 반영: 태그 제거를 알려진 HTML 태그 이름으로 좁혀 `<A코스>`·`<Tip: 주차>` 같은
  본문을 지우지 않는다. 공공누리 유형은 Map 라벨·`Type1/3` 정확히 일치만, 출처는 TourAPI 행이면 늘 `한국관광공사`(Map 값으로
  바꾸지 않음), alt도 제어 문자 제거. 화면은 `@pinvi/domain` `sourceIntroduction.ts`로 이미지 호스트·kogl 링크를 한 번 더
  거르고, 깨진 이미지 기록을 패널·시트가 가져 항목 존재와 내용을 같은 기준으로 정한다(이미지만 있는 소개가 깨지면 항목째
  사라짐). 소개 항목은 늦게 생겨도 앞 버튼이 밀리지 않게 고정 항목 뒤·지도 앱 앞. 이미지 틀은 고정 높이·모서리 깎기 없음,
  링크·토글 글자는 `text-ink` 밑줄(대비), 모바일 공공누리 링크는 44px 터치 영역.
- 시험: api ruff·format·mypy --strict·unit(`test_source_introduction.py` 신규), web·mobile lint·typecheck·vitest
  (`SourceIntroduction.test.tsx`·domain `sourceIntroduction.test.ts` 신규, `PlaceInfoPanel`·`TripDetailScreen` 확장) — Docker,
  CI와 같은 명령. mocked e2e `trip-detail.e2e.ts`에 detail-card 경로 mock 추가(패널이 소개를 읽으므로 network fence).
  모바일 RN Image 실패 이벤트는 jsdom에서 일으킬 수 없어 웹 시험과 domain 판정 시험으로 대신한다.

## 2026-11-27 (claude) — Expo 58.1.0 정렬(expo-doctor 외부 drift)

- 출처: 2026-11-26 Expo가 SDK 58 기대 버전을 올려(`expo` ~58.1.0, `expo-dev-client` ~58.0.22, `expo-location` ~58.0.23,
  `expo-router` ~58.0.33) 코드 변경 없이 모든 PR의 required `mobile-doctor`가 실패했다(#803·#806·#807).
- root·mobile `package.json` 정확 핀과 `scripts/check-mobile-styling.mjs` 고정값을 같은 값으로 올리고 lockfile을 다시 만들었다(expo 계열
  전이 의존성만 바뀜, 쓰지 않게 된 6개 패키지 제거). 앱 코드 변경 없음.
- 시험(WSL Docker): `npm ci`, expo-doctor 20/20, mobile typecheck·lint·test·check:dependencies·doctor·export:web, 전체 typecheck.
- 배포: 모바일 다음 앱 빌드. 서버 이미지 영향 없음.

## 2026-11-27 (claude) — 지도 경로·영역 체크박스 제거

- 소유자 결정: 지도 레이어 패널의 '경로'·'영역'(route·area 선·면 레이어, zoom 14 이상)은 쓰임이 적어 뺀다.
  탐색 지도·여행 지도 둘 다. 모바일 앱에는 이 토글이 없었다.
- 화면 진입점이 사라지면 레이어 코드 전체가 죽은 코드라 지웠다: `FeatureGeometryLayer.tsx`·`useFeatureGeometry.ts`·
  `lib/featureGeometry.ts`와 그 시험. 지도 레이어 패널은 이제 교통 레이어(주유소·교통 돌발)만 담고, 교통 기능이 꺼져
  있으면 패널 자체를 그리지 않는다. 여행 장소를 고르면 지도 feature 팝업을 닫는 동작은 그대로 두었다.
- API·schemas·api-client의 in-bounds geometry 계약(`include_geometry`·`kinds`)은 그대로다(계약 시험 유지) — 뒤에
  경로를 일정에 넣는 기능을 만들면 다시 쓸 수 있다.
- live e2e: SRCH-023/024/028 blocked(`search-geometry.live.spec.ts` 삭제), NEAR-001/029 패널 라벨 [주유소, 교통 돌발],
  `helpers/geometry.ts` → `helpers/mapCamera.ts`(카메라 helper만). runner의 `PINVI_E2E_GEOMETRY_*_ANCHOR_QUERY` 전달을
  지우고 전달 시험을 일반 허용 목록 기준으로 바꿨다.
- 시험: web lint·typecheck·react-doctor·vitest(Docker, CI와 같은 명령), runner env 단위 시험. Playwright e2e는 CI에서.

## 2026-11-25 (claude) — admin live 카탈로그 검사: 정확한 case 수 상수 대신 불변식

- 출처: 2026-11-25 n150 운영 최종 e2e(admin live, 읽기 전용 구간)에서 `UI live case catalog` 검사만 실패 — 상수
  `EXPECTED_LIVE_UI_CASE_COUNT = 6336`(#288, 2026-06)인데 실제 카탈로그는 5162건. 화면·필터 정리로 카탈로그가 줄었는데
  상수를 따라 고치지 않은 drift이고, 회귀가 아니다.
- 상수를 새 값으로 바꾸면 다음 표면 변경에서 같은 실패가 되풀이된다(곱으로 늘고 준다). 그래서 `admin-live-matrix.live.ts`가
  family 표(`uiCaseFamilies`, 순서 = case 번호 순서 — `PINVI_ADMIN_LIVE_CASE_START/END` 의미 불변)로 카탈로그를 만들고,
  검사는 지켜야 할 성질만 본다: 하한 2000건, 모든 family가 비지 않음(한 family가 조용히 사라지는 회귀 — 입력 목록이
  빈 family만 예외: placeholder route는 gap plan에서 모두 실제 화면이 돼 지금 0개), case 이름 유일(실패 보고에서 case를
  가리키는 키), `run`이 함수.
- 시험: n150에서 카탈로그 검사만 최소 설정(globalSetup·live env·브라우저 없음, 쓰기 없음)으로 돌려 `1 passed`(현재
  5162건, 이름 중복 0). 첫 시도에서 빈 placeholder family를 잡아 예외 규칙을 넣었다.
  live 카탈로그 쓰기 단계([e2e] 여행 생성)는 돌리지 않았다. 앱 코드·OpenAPI·마이그레이션 변경 없음.
- 근본 원인은 이 검사가 PR CI에서 돌지 않았던 것이라(적대 리뷰), `web` e2e job에 브라우저·live env 없는 카탈로그 검사
  step을 더했다(`-g "UI live case catalog"`). runbook(`admin-live-e2e.md`·`v100-live-gate.md`)의 6,336건 표기도 고쳤다.

## 2026-11-25 (claude) — Resend 거절 영구 실패 분류·발신 설정 경고(#720)

- 출처: #720. prod `trip_invite` 7통이 Resend 403으로 5회씩(35건) 실패했다. 발신 주소가 코드 기본값 `Pinvi <noreply@send.pinvi.local>`이고(컨테이너 env에 `PINVI_RESEND_FROM_EMAIL` 없음, 읽기 전용 확인) `.local`은 Resend가 검증할 수 없는 도메인이다. 같은 읽기 전용 확인에서 `PINVI_WEB_BASE_URL`도 컨테이너에 없어 메일 링크(인증·재설정·초대)가 `http://localhost:12805`로 나간다는 것을 찾았다.
- `ResendClient.send_email`: 4xx 중 408·409·429를 뺀 응답(400·401·403·404·422 …)은 `ResendPermanentError`. worker는 첫 시도에 `status='failed'`로 닫고 `last_error='resend_permanent:<code>:<name>:<message>'`(이메일 주소·`re_` key 모양 가림, 200자)를 남기며 `email.worker_permanent_failure`를 error로 찍는다. 5xx·429·408·409·네트워크 오류는 종전 backoff 5회 그대로.
- 설정: `DEFAULT_RESEND_FROM_EMAIL` 상수, 빈 `PINVI_RESEND_FROM_EMAIL`은 기본값으로(Manager compose의 `${VAR:-}` 대비). staging/production 기동 시 발신 주소가 기본값·주소 아님·예약/사설 도메인(`.local`·`.test`·`example.com` 등)이거나 `PINVI_WEB_BASE_URL`이 loopback이면 `pinvi.email.config_warning` 경고. 관리자 `/admin/emails/deliverability`의 `from_domain` 점검도 같은 판정으로 error를 낸다.
- 기동 거부는 하지 않았다: 메일은 부가 경로라 발신 주소 하나로 인증·여행 API 전체를 내리면 장애가 커진다. 이미지 회전과 `.env` 설정이 따로 움직이므로(값은 소유자가 Manager root `.env`에 넣는다) 거부는 회전 순서에 따라 API 전체 중단이 된다. 선례: geofence 설정의 비치명 문제는 기동 경고(`validate_geofence_configuration`).
- 시험: unit `test_resend_failure_classification.py`(403·422 영구·요약 가림/길이·비JSON·5xx/429/408/409 재시도 대상·상태표·발신 주소 판정 10종·빈 env 기본값·production 경고 2종·비운영 무경고·관리자 점검), integration `test_email_queue_worker.py`(403·422 첫 시도 failed·재집계 없음, 503 backoff).
- 적대 리뷰 반영: 링크가 적재 시점 origin으로 payload에 고정돼 있어 "설정 뒤 재발송"이 localhost 링크를 다시 보냈다 → 발송 때 현재 origin으로 다시 만든다(초대 `trip_id`·`companion_id`, 인증·재설정 `token`). production 콘솔 모드는 발신 주소 경고 대신 콘솔 모드 경고, web origin 판정은 `ipaddress` loopback·unspecified, `PINVI_WEB_BASE_URL` 끝 `/` 제거. `/admin/system` `pinvi_web` 점검이 같은 값을 쓴다는 점과 env·이미지 동시 적용 순서를 문서화.
- 적대 리뷰 2인째 반영: 401·403·404·405(계정·설정 수준)는 맞은 row만 failed로 닫고 batch를 멈춘 뒤 900초 프로세스 단위 정지(`email.worker_paused`) — 남은 메일은 pending·attempts 그대로, 재기동하면 풀린다. 400·422(그 메일만의 문제)는 정지 없음. 깨진 `PINVI_WEB_BASE_URL`(urlsplit ValueError)도 기동을 막지 않고 경고, `resend.dev` 시험 발신자 판정 추가. `retry_exhausted` 지표가 영구 실패를 포함한다는 점 문서화. 429 quota(`daily_quota_exceeded`) 구분은 기존 동작이라 범위 밖.
- 배포: API 이미지. 값(`PINVI_RESEND_FROM_EMAIL`·`PINVI_WEB_BASE_URL`, webhook을 쓰면 `PINVI_RESEND_WEBHOOK_SECRET`)은 Manager compose 배선(별도 Manager PR) 뒤 소유자가 root `.env`에 넣는다. env와 새 이미지는 한 번의 재생성으로 함께 적용한다(401·403도 바로 닫히므로). 이미 failed로 닫힌 옛 초대 메일은 소유자 결정으로 재발송하지 않는다(2026-11-30) — 30일 보존 뒤 정상 파기된다.

## 2026-11-24 (claude) — @kor-travel/ui 0.2.6 채택(터치 영역·아코디언 outline·Dialog 긴 제목)

- ui 0.2.5→0.2.6·tokens 0.1.6→0.1.7(mobile은 tokens만), common-ref `309b881`(catalog #84), pack `05d7f91`(common #83, main CI artifact 14803131043). toast 0.1.6은 PinVi가 쓰지 않아 받지 않았다. 의존 목록 불변, ui peer만 tokens 0.1.7. tokens CSS는 0.1.6과 같다(내장 정책 bytes만 바뀐 patch).
- 0.2.6 변경 셋 중 PinVi에 닿는 것은 DialogTitle 하나다: 제목이 항상 `wrap-anywhere`로 줄바꿈하고, 공통 닫기 버튼을 그릴 때만 `pr-7`을 비운다. PinVi 관리자·사용자 Dialog는 모두 `showCloseButton={false}`라 제목 여백은 그대로이고, 띄어쓰기 없는 긴 관리자 Dialog 제목이 가로로 넘치지 않고 줄바꿈한다. VirtualTable 선택 칸(PinVi는 행 선택 미사용)·AccordionContent(미사용)는 영향 없음.
- e2e `admin-pois`: POI 생성 Dialog 제목 `overflow-wrap:anywhere`·오른쪽 여백 0·공통 닫기 없음, 긴 제목이 넘치지 않고 여러 줄로 접혀 "닫기" 버튼과 겹치지 않음(PC 1280·모바일 390). OpenAPI·마이그레이션 변경 없음. 배포는 web 이미지만.

## 2026-11-24 (claude) — 날씨 보존 지평 가드: `/resolve` 대신 고정 기준 location

- 출처: Map 저장소 수집 실패 감사(2026-11-23) §1.3 P1·§1.2 #6. `pinvi_weather_retention_horizon_job` 14일 15회 중 14회 실패 — 10회는 매 시도 정확히 10초 뒤 `httpx.ReadTimeout`(첫 호출 `/v1/weather/resolve`), 3회(11-13~15)는 code-server launch 실패. n150 PinVi code-server에서 실측한 weather 응답은 `/resolve` 15~19초·가끔 503, forecast 2.4~6.8초, 기준 location 7.3일 보존(임계 6일 통과).
- 대표 anchor id(`airkorea-station-5852754068ed`)의 forecast를 바로 읽고 404·빈 응답일 때만 `/resolve`(timeout 60초)로 찾는다. resource timeout 10→30초. 재시도는 일시 오류만 지수 backoff+`Jitter.PLUS_MINUS`로 3회, `WeatherRetentionGuardError`는 `Failure(allow_retries=False)`라 임계 미달·4xx·계약 위반은 바로 실패한다.
- 시험: `apps/etl/tests/test_weather_retention_horizon.py`에 고정 id·404/빈 응답 fallback·`/resolve` 긴 timeout·빈 id·5xx 재시도 대상·4xx 즉시 실패·retry policy jitter·resource timeout·asset 직접 실행 9건 추가. ETL 92건 통과.
- 배포: ETL 이미지(code-server)만. 배포 다음 KST 05:00 run이 SUCCESS인지, metadata `location_id`가 위 id인지 확인.

## 2026-11-24 (claude) — 예약 알림 planner: 할 일이 있을 때만 run

- 출처: Map 저장소 `docs/reports/2026-11-23-collection-failure-audit.md` §1.2·§4 #12. n150 14일 PinVi run 19,006 중 16,451이 매분 planner run이었고, prod 동의 사용자는 0명(읽기 전용 조회)이라 전부 빈 run이었다. run launch는 그 기간 code-server fd 고갈·gRPC timeout 실패의 표면이기도 했다.
- API `GET /internal/telegram/plan/pending`(planner 키 전용, 읽기 전용, 외부 HTTP 없음)이 이번 분에 적재 가능성이 있는지 센다 — 특보(동의 + 오늘이 기간 안인 여행), 일간(`send_time` 경과 + 발생키 없는 오늘·내일 일자 + 연결 대상), 주간(요일·`send_time` + 7일 안 출발 + 검증 대상 + 오늘 키 없음). planner 조건의 상위집합이다.
- ETL schedule은 매분 tick 그대로(`send_time` 분 단위·특보 30분 창), `coalescing_schedule(should_execute=...)`로 `due`일 때만 run. 점검 실패·옛 API 404는 run을 띄운다(fail-open). 키 미설정은 run 없음.
- 시험: API 통합 `test_telegram_planner_pending.py`(send_time 전후·적재 뒤 해제·연결 대상 없음·특보 기간·비활성 사용자·키 경계), ETL `test_notification_planner_gate.py`(정의된 schedule로 tick 평가: skip·run·fail-open 6종·키 없음·coalescing 우선). 기존 telegram 통합 55건 통과.
- 배포: API·ETL 이미지 둘 다(release export). 순서 무관 — 옛 API에 새 ETL이 붙으면 404로 이전처럼 매분 run.

## 2026-11-23 (claude) — 공통 입력·선택 포커스(@kor-travel/ui 0.2.5) 채택

- ui 0.2.3→0.2.5·tokens 0.1.4→0.1.6(mobile은 tokens만), common-ref `ade7b3e`(catalog #82), pack `fe14114`(common #81, main CI artifact 14782962353). toast 0.1.5는 PinVi가 쓰지 않아 받지 않았다. 의존 목록 불변, ui peer만 tokens 0.1.6.
- 공통 Input·NativeSelect·SelectTrigger·Textarea·Checkbox·Switch·Badge 등이 FS-7.8 단일 outline 2px·offset 2px(`--kt-focus`)를 직접 낸다(0.2.4 TabsTrigger 포함). admin 범위 `@layer base` 포커스 규칙에 `input`·`select`·`textarea`를 더해 손으로 만든 입력·체크박스도 같은 outline이 되게 하고, 충돌하던 `outline-hidden focus:border-primary`(backup 3·moderation 1·RestoreHotswapDialog 2)와 여행 검색 입력 2곳의 `outline-hidden`을 지웠다.
- e2e `admin-button-states`: `/admin/users` 검색 입력·상태 선택의 Tab 포커스 2px outline 하나, ring·테두리 변화 없음(PC 1280·모바일 390). OpenAPI·마이그레이션 변경 없음. 배포는 Map과 한 pair 회전으로 한다.

## 2026-11-20 — API·ETL 공통 백엔드 선택 버전 정렬 후보

- API·ETL 직접 사용 축과 기존 전이 축을 각 uv.lock에서 정렬하고, Common Python은 같은 package tree의 실제 병합 67efe로 고정한다.
- SQLAlchemy 2.1의 기본 driver 변경에는 독립 compose의 기존 psycopg2를 명시해 대응한다. UI·mobile·vendor·schema와 공유 host는 유지한다.
- 세부 범위·검증·producer 병합 조건은 [작업 계획](execplan/shared-backend-application-alignment.md)에 기록한다. 실제 runtime 수용은 후속 정상 작업이다.

## 2026-11-19 — 공통 관리자 셸(@kor-travel/ui 0.2.3) 채택

- admin(`app/(admin)/admin/`)만 공통 `AdminShell`로 교체: lg 이상 좌측 rail(접힘 키 `pinvi.admin.sidebar.collapsed`, 기존 "1"/"0" 그대로 읽고 씀), 미만은 상단 바 메뉴 버튼 → 좌측 drawer(최대 280px). 사용자 화면은 그대로다.
- 맨 위 한 줄은 "영역 - 페이지" h1(영역 = 메뉴 그룹)과 작은 페이지 설명뿐이다. `AdminPage`가 `AdminPageTitle`로 상단 바를 덮어쓰고, 동작 버튼은 본문 첫 줄, 상세 식별자(`trip_id` 등)는 본문 `identifier`로 둔다.
- 버튼 테두리: ui 0.2.2 Button의 ring 3px+border-ring, 그리고 포커스 유틸 없는 손 `<button>`의 브라우저 기본 `outline:auto`(이중 링)가 원인. 0.2.3 Button(2px outline)과 admin 범위 `@layer base` 2px 단일 outline으로 맞췄다. drawer는 Portal이라 admin 토큰을 `[data-slot='admin-shell-drawer']`에도 건다.
- ui 0.2.3·tokens 0.1.4(mobile은 tokens만), common-ref `d644632`. e2e: `admin-common-shell`·`admin-button-states`(PC 1280·모바일 390 상태별 측정·스크린샷), live ADM-001/008/040 셀렉터 갱신·ADM-045 추가, `admin-live-matrix` 430px drawer 대응. 배포는 별도다.

## 2026-11-19 — 호환 lock 정렬 후보

- MapLibre GL6.17의 geojson-vt를 호환 범위 안의 6.3.1로 고정하고 기존 Concierge와 registry SRI를 맞췄다. Common/RN exact pin은 유지하며 canonical guard 통과, 실제 빌드·운영 수용은 후속 PR CI/소유자 단계다.

## 2026-11-19 — Common workspace 설치 경로 회귀 수정

- UI0.2.2/tokens0.1.3의 npm12 workspace 중첩 설치를 실제 Node package resolution으로 찾는다. 모바일은 tokens-only를 유지한다.
- Tailwind가 root 및 web workspace의 Common dist를 탐색한다. Docker runtime은 root와 web node_modules 및 내부 workspace packages를 원래 계층으로 보존해 패키지 버전을 덮어쓰지 않는다.
- 고정 R pack을 실제 npm fresh install한 root/nested 두 배치에서 checker·Tailwind 출력·runtime VirtualTable import PASS. 이전 root 고정 checker와 root-only runtime 복사는 nested 배치에서 실패하는 negative control로 확인했다. 기존 이미지 부팅 CI step도 실제 Common 로딩을 검증한다. job 구조/순서 변경 없음.
- full app fresh install/build/image 수용은 새 exact-head CI로 확인한다. 원본 독립 리뷰는 보존하고 수정 head와 별도 closure 증거로 재확인을 받는다. 운영 적용 없음.

## 2026-11-18 — 공통 표 수정 산출물과 고정 catalog C 채택 준비

- 실제 main pack R(`706aaa7821588dfca72f660c9161f56be2d0445f`)의 UI0.2.2·tokens0.1.3를 소비한다. VirtualTable의 좁은 grid 가로 접근 수정은 공통 라이브러리에서 받는다.
- 원장·vendor·lock·출처와 정책 `uses/common-ref`를 실제 고정 catalog C(`5c1b3857e9af060d30ec776157760fb9e9c13ded`)에 맞춘다. C의 main 포함 관계와 실제 R/P pack bytes 동일성이 확인됐다. 이 변경은 소스·CI 준비이며 운영 적용은 별도다.
- 현재 미사용 toast는 도입하지 않는다. Node26.13.1/npm12.0.1 lock-only·정본 dependency/artifact guard 결과와 미실행 build/runtime 범위는 이 PR에 기록한다.

## 탐색 지도 전체 화면 + 여행 지도 마커 (2026-11-17)

PR claude feat/explore-map-trip-markers-fullscreen: `/map` 전체 화면(셸 분기, 오버레이·접는 레이어 패널) + 장소 마커 = 여행 지도 마커(원+이름 라벨),
popup이 오버레이를 덮으면 지도를 비킨다(NEAR-005 원인 수정).
다음: 배포 뒤 live CORE-048~050 실행, NEAR-005의 popup 닫기 우회는 CORE-050 통과 확인 후 걷어낼지 결정.

## 공통화 재조사 포인터 (2026-11-17)

문서 전용(브랜치 `docs/commonization-plan-20261117`). Common 공통화 재조사 계획의 PinVi 소유 task는 `T-383`이 추적한다(→ Common `T-424` guard 호출 SHA 갱신, `T-484a` ETL 재시도 sensor 5→1).
다음 한 작업은 바뀌지 않는다.

## 모바일 읽기 전용 장소 시트 (2026-11-17)

PR claude feat/mobile-place-sheet(후속 3/3): 마커·'정보' 버튼 → 장소 시트(날씨·영업 정보+카카오 전화·메모·링크·지도 앱, 편집자에게 편집 연결).
다음: EAS dev client 재빌드 뒤 실기기 확인(아이콘·시트·지도 앱 열기), react-native-svg·lucide-react-native는 다음 common 릴리스 중앙 기록 후보.

## 모바일 공유 화면 지도 (2026-11-17)

PR claude feat/mobile-shared-trip-map(후속 2/3): 공유 토큰 범위 지도 키 endpoint + 공유 화면 지도(교통 없음).
다음: 후속 3/3 읽기 전용 장소 시트.

## 모바일 마커 아이콘·날씨 (2026-11-17)

PR claude feat/mobile-place-detail(후속 1/3): 마커 maki/lucide 아이콘 + 현재 날씨, 목록 날씨 배지, weatherNow·markerIcons·날씨 캐시 공용화.
다음: 후속 2/3 공유 화면 지도, 3/3 읽기 전용 장소 시트. EAS dev client 재빌드(react-native-svg).

## 모바일 여행 지도 (2026-11-17)

PR claude feat/mobile-trip-map: 여행 상세 위 지도(장소 원+이름, 목록 연동, 접기) + 여행 장소 반경 주유소·교통 돌발 칩.
다음: 실기기(EAS dev client)에서 이름 핀 anchor·fitBounds 여백 확인, 마커 옆 날씨 아이콘(모바일 아이콘 렌더러)은 소유자 결정.

## 2026-11-17 (claude) — 추천 여행 주변 축제 bbox·페이징 + Map 재vendor(f1788da9) (브랜치 `feat/recommend-festival-bbox`)

소유자 승인 후속(#756 결정 2). Map #1503(`f1788da9`)이 `GET /v1/public/festivals/monthly`에 선택 bbox
(`min_lon`/`min_lat`/`max_lon`/`max_lat`)를 더했다. `/notice-plans/{id}/highlights`는 plan 장소 bbox ±0.3°를 시도와 함께
보내고 (월, 시도)마다 `next_cursor`를 최대 3페이지 따라간다 — 바쁜 달에도 근처 축제가 첫 50건 밖으로 밀리지 않는다.
옛 Map은 bbox query를 조용히 버리므로 응답 좌표로 다시 거른다(배포 순서 무관, 함께 배포 예정).
user·admin 스냅샷을 `f1788da9`로 재vendor(d8253e85 대비 변경은 이 bbox query뿐, service 불변), 핀 3곳·M05 pair 계약 재생성,
계약 게이트 query 표·probe에 bbox 4값 추가. REC-001에 축제 최대 거리 annotation(게이트 아님).

## 모바일 시험 러너 (2026-11-17)

PR claude feat/mobile-test-runner: `apps/mobile` vitest + jsdom + RTL(react-native → react-native-web), CI는 mobile-typecheck 단계.
다음: 모바일 여행 지도(장소 마커·목록 연동·여행 장소 반경 교통 칩) PR.

## 2026-11-16 (claude) — 추천 여행에 주변 축제·큐레이션 표시 (브랜치 `feat/recommend-curated-events`)

소유자 지시 "추천 여행에 curated feature 및 축제 등 정보 읽어서 보여주도록". 이전의 `/notice-plans`는
공개 plan 카드(제목·목적지·기간·출처)와 '내 여행으로 가져오기' 복사만 있었고 Map 정보는 읽지 않았다.
새 `GET /notice-plans/{id}/highlights`가 Map 공개 표면 두 개(`/v1/curations` bbox, `/v1/public/festivals/monthly`
시도·월)를 요청마다 읽어 기간 중 축제·행사(≤10)와 주변 큐레이션(≤8, plan에 있는 Feature 제외)을 plan 장소까지
거리 순으로 돌려준다. 구역 실패는 `unavailable`로 격리(200 유지). 웹은 카드 토글로 펼칠 때만 조회하고 구역당
3건 + '더 보기', 좌표 있는 항목은 '추가' → 여행·일자 선택 → 일자 끝 append(`source=feature`).
Map 변경 없음(두 경로 모두 vendored user 스냅샷 d8253e85에 있음). Map 계약 게이트(`test_kor_travel_map_contract.py`)에
`/v1/curations` 경로·query exact 핀·소비 필드 계약을 추가했다. live e2e는 새 영역 `recommend`(REC-001~003, pending deploy).

## 예보 범위 밖 안내 (2026-11-17)

PR claude/weather-forecast-horizon-message: no_data.forecast_until + 전용 문구(결정 3).
다음: 배포 뒤 live WX-003·WX-028·WX-045.

## 달 출몰 astral·KASI 출몰 은퇴 (2026-11-17)

PR claude/astral-moon-retire-kasi-riseset: 0109(두 표 삭제), Dagster job 둘 은퇴.
다음: 배포 때 0109 적용 후 Dagster code location 재적재(옛 schedule 상태는 Dagster가 고아로 둔다), live WX-040·WX-010.

## causal canary 시험 결정화 (2026-11-17)

PR claude/fix-causal-canary-flake: 시간 창 대신 pg_blocking_pids 상태 판정.
다음: 없음(CI 통합 shard 2 재실행 필요가 사라지는지 관찰).

## 날씨 새로고침 (2026-11-16)

PR claude/trip-weather-refresh: 날씨 없음 문구 옆 새로고침 버튼 + 일자 날씨 새로고침 API(요청 15).
다음: 배포 뒤 live WX-045. 예보 범위 밖 날짜 안내 문구 개선은 소유자 결정.

## 일출·일몰 astral·요일 (2026-11-16)

PR claude/trip-sun-holiday: 일출·일몰 응답 시 astral 계산(ETL 대기 없음), 일자 요일·공휴일 강조(요청 17·18), 의존성 astral 3.2.
다음: 배포 뒤 live WX-040·TRIP-071·WX-010. KASI 출몰 ETL(`pinvi_trip_day_rise_sets`)·`trip_poi_rise_sets` 정리 여부는 소유자 결정.

## 일정 목록 레이아웃 (2026-11-16)

PR claude/trip-list-layout: 장소 편집기 접힘 항목·예산 위치, 일자·장소 파일 버튼 이동, 일자 버튼 축소(요청 11·12·13).
다음: 배포 뒤 live TRIP-070·POI-040·POI-041과 POI-011·013·021·022·028 재실행.

## 2026-11-16 — 지도 레이어 패널·여행 장소 반경 교통 정보·PC 바탕지도 (feat/map-overlays-pc-tiles)

공항·휴게소를 지도에서 빼고 주유소·교통 돌발을 경로·영역과 같은 체크박스 줄로 합쳤다. 여행 지도는 `/transport/markers-near`(여행 장소 주유소 10 km·교통 돌발 20 km)로 조회한다. Firefox·Safari 바탕지도 누락은 upstream maplibre-vworld-react #33을 vworld-map-web 1.0.4로 vendor해 고쳤다(2026-11-17, #749의 임시 override 삭제). 다음: 배포 뒤 live `--project desktop-firefox --area core`(CORE-016)와 NEAR 재작성 케이스 확인.

## 개인 홈 /home (2026-11-16)

PR feat/personal-home: 로고·'홈' → 개인 홈, `GET /users/me/home` 통계.
다음: 회전 배포 뒤 live CORE-032~035 실행. 소유자 결정 대기 — 동행(companion) 여행 포함 여부, 로그인 직후 기본 목적지를 /trips→/home으로 바꿀지.

## 2026-11-13 — 규칙 예외 없는 같은 origin의401 문서 복귀

c412의 인라인 ESLint 예외는 preserve-ignores 요구와 맞지 않아 후속 commit으로 제거한다. 표준 URL로 현재 origin·포트를 보존한 절대 로그인 주소를 만들고 기존 location.href 문서 reload와 safeLoginReturnTo 정리를 유지한다. config·ignore·규칙 예외 추가0이며 실제 전체 web lint 경고0, 경고1개 대조 old exit0→new exit1, 기존 인증·복귀 경로와 새 origin/포트 회귀를 확인했다. c412의 CI 성공·부적합 소스와9fdb Doctor 실패 이력은 별도 보존한다. Expo3patch/launcher·Common36/C11은 동일하며 최종 새 정확 CI와 원2 검토·이미지 runtime 수용은 대기다. 운영·native 실기기/EAS/store는 NOT_RUN이다.

이하 앞선 후보·실행 당시 기록:

## 2026-11-13 — web 경고0 gate와 Expo 패치 후보

원 B의9fdb 조건부 지적에 따라 web lint에 --max-warnings 0을 추가하고 설정 규칙·ignore는 유지한다. 실제 ESLint10.14.0의 경고1개/오류0개 대조는 old exit0→new exit1이다. 첫 정상 lint는401 로그인 복귀 경고1건으로 실패해 원문을 보존했다. 갱신 실패 뒤에는 인증된 JS 상태·캐시를 폐기해야 하므로 해당 href 한 줄에 근거 있는 규칙 예외만 두고 문서 reload 동작은 바꾸지 않았다. 새 정상 web 전체 lint와 기존 인증 복귀·갱신 회귀는 통과했다. Expo 패치cd6618a5의 실제 Expo Doctor20/20은 별도 보존한다. 최종 새 head의 원2 검토·전체 CI·이미지 runtime 수용은 대기이며 Common36/C11과 운영 미실행 상태는 유지한다.

이하 앞선 후보·실행 당시 기록:

## 2026-11-13 — Expo SDK 패치 CI 실패 후속 후보

9fdb의 Expo Doctor19/20·1FAIL 원문과 web/API/공통정책 성공을 보존한다. 공식 registry와 Expo58.0.25의 bundledNativeModules 기준으로 root/mobile Expo58.0.25·Dev Client58.0.20·Location58.0.22를 exact 적용하고 Dev Launcher58.0.20 전이만 함께 갱신한다. 제외·재시도로 실패를 성공화하지 않는다. lock의 그 외 항목과 Common36/C11/NativeWind5RC/Tailwind4·앱 코드는 동일하다. 새 정확 소스 검토와 cloud CI는 대기이며 native 실기기/EAS/store 및 운영은 NOT_RUN이다.

이하 앞선 후보·실행 당시 기록:

## 2026-11-13 — Common 실제 merge36 guard 연결 후 최종 검토 대기

실제 merged Common36e4d285의 code/data ref를 연결하고 web/mobile functional 필터에 guard·도구 selector 경로를 포함한 최종 소스를 동결한다. private root Node22.23.1/npm12.0.1과 USER node/cache 후보의 코드·graph 범위는 b771 그대로다.
다음 gate는 동일 최종 source의 원2 검토·정확 cloud CI·새 image의 non-root/cache/native runtime 확인이다. 앞선 cloud CI나 정적 guard를 실제 이미지 수용으로 바꾸지 않는다. 운영·native 실기기/EAS/store는 NOT_RUN이다. 아래 b771 단락은 작성 당시의 pending 기록으로 보존한다.

## 2026-11-13 — build/test Node/npm root anchor 후보

최신 main `b9dcf3c3` 기반 `agent/build-rules-pinvi-20261113`에서 Node22.23.1/npm12.0.1 선택을 root private anchor·engine-strict와 CLI 호출에 결박한다. lock은 root engines metadata만 변경하며 C11·NativeWind5RC/Tailwind4·앱 코드는 보존한다. fresh runtime의 `CMD npx next`도 ambient npm에 의존하지 않도록 global npm12.0.1 pin을 추가했다. 후보3은 CI-33의 `USER node`와 image 내부 Next/npm cache 소유권만 추가하며 실제 새 이미지의 non-root 시작·쓰기/읽기·native module 검증은 아직 NOT_RUN이다. Common 새 guard의 실제 ref/input 연결과 설치·build 검증은 대기 중이며 push/PR·운영 적용은 하지 않았다. CI 순서/needs/fail-fast 정비와 physical/EAS/store는 이 후보의 완료 범위가 아니다.

## #621 markers 캐시·view weather 예산 (2026-11-12)

PR feat/621-weather-markers-cache: weather `/markers` 90 s 캐시(single-flight)와 trip view weather 예산 1.5 s.
다음: 회전 배포 뒤 trip view 30회를 재측정한다. p95 ≤3 s이고 bulkhead 거부가 0이면 #621을 닫는다.

## #733 장소 추가 직후 목록 행 (2026-11-12)

PR fix/733-add-poi-immediate: POST 응답으로 임시 POI 행을 곧바로 그리고, 재조회가 덮어쓴다(NEAR beforeAll flake 원인).
다음: 회전 배포 뒤 live NEAR 재실행. #621은 weather markers 캐시·view 예산이 남았다.

## 2026-11-12 — 이미지 source provenance 동등성 수정

원 A의328 image OCI/ENV가 synthetic2ce였던 오류를 재현했다. 실제 HEAD 단일 output·예상PRhead 대조·실제 built inspect 비교·서로 다른 유효40hex negative control을 연결했다.6 contract/clean CI trigger4검사 PASS. 원 B obsolete vendor CI 경로는 이미 수정됐고5cb full required API CI도 SUCCESS다. SDK4·main476·C11은 보존하고 새 immutable input의 실제 CI와 원 A/B closure를 확인한다. [기록](reports/pinvi-image-provenance-20261112.json).

## 2026-11-12 — SDK patch 후 hosted 검증

SDK4 latest exact patch를 strict 설치하고 물리 Expo Doctor20/20·React Doctor0·type/lint/guard를 확인했다. main476의5파일을 먼저 병합해 기존 synthetic CI tree와 같음을 확인하고 SDK WIP를 복원했다. 깨끗한 CI 경로 회귀1FAIL/3PASS→4PASS이며 SDK 진단을 aggregate 필수로 연결했다. C11 bytes/원장·328 baseline/batch2는 보존한다. 새SDK exports/smoke 및 새main web 전체는 hosted CI 확인 대상이다. N150·운영 변경은 없다. [기록](reports/pinvi-expo-sdk-patches-20261112.json).

## 2026-11-12 — C11 격리 최종 검증 완료

C10 f3d4ddd8을 보존하고 소유권을 인계받았다. C11 사용7종297파일·3원장·lock·canonical 웹/모바일 검사를 통과했다. 기존521+새 경계6건=unit527·양쪽 타입/Doctor0·mobile lint0을 확인했다. 웹 lint는 기존 인증 경고1이다. 새 production 전체browser209PASS/0FAIL/기존flagSKIP4와 각 flag의 별도build canvas3PASS/restore2PASS를 완료했다. 이전 C9/C10 실패 기록·native fix4 승인 증거는 보존했다. 최종 소비자2리뷰·정확 HEAD CI·merge·부모 go 전에는 배포하지 않는다. [최신 보고서](reports/common-unification-20261111.md)를 따른다.

## 2026-11-11 — 공통 UI·모바일 통합 후보 진행

2026-11-12 공개 UI 공통화 후속: Dialog/ConfirmDialog 자체 모달 엔진을 공통 Radix 어댑터로 이관하고 useModalDialog를 정리했다. 기존14행동cases와 추가회귀 유지, AppShell 더보기 common Popover6casesPASS. 새공통overlayProps/unstyled pack 대기 및 실제브라우저 initial-panel ShiftTab 회귀1건이 남는다. 과거전체493/1·203/6/4는 최종PASS가 아니며 새pack후전체재검증필수. 상세 docs/reports/common-unification-20261111.md.

2026-11-11 공통 이관 checkpoint: 지도 source9a의 core1.0.1/web1.0.3/RN1.0.1과 Lightning CSS1.33.0+nativecss.fix.3 동일 tgz 실제 설치·lock/원장 SHA512 일치. 웹/모바일 타입·lint 및 Doctor482/45files 진단0. Android/iOS/Web export와 SDK58 N150375/1280px 로그인·글꼴 스모크PASS. 웹 unit493PASS/1FAIL은 최종 common LoginForm 자동완성 수정 pack 대기. 최종 common 정책·clean ci/build/e2e·독립2리뷰 미완료이며 push/배포 대기. 후속 N150 production buildPASS/E2E203PASS6FAIL(긴 공통Dialog)4SKIP, 별도 실제 canvas3casesPASS. ESLint도 전이까지10.14.0 하나로 정리했다. 상세는 docs/reports/common-unification-20261111.md.

Pinvi 소유 branch는 agent/codex-common-unification-20261111, 기준선 d42ac953이다. Concierge는 별도 전담이며 수정하지 않는다. 관리자 VirtualTable/Radix, 공통 로그인과 직접 RHF/Zod 폼, Zustand/Pretendard 실제 사용, NativeWind5RC/Tailwind4·Expo58/RN0.88 이관을 구현했다. 현재 후보는 완료/배포 상태가 아니다.

다음 작업은 부모의 최종 common UI/tokens와 GPL LICENSE/NOTICE/실제 소스를 포함한 vworld core/RN1.0.1·web1.0.3, 별도 worker의 Lightning CSS1.33 원본 fix를 같은 artifact 원장으로 통합하는 것이다. common Dialog overlay props API가 앱 타입3건·단위1건·build를 막는다. 모바일 Web SSR은 RN 지도 정적 native import 문제를 부모에게 전달했다. 마지막 전체 검사·두 독립 적대 리뷰·CI·merge·부모 go를 거쳐 [이미지 배포 계획](reports/common-unification-deploy-plan-20261111.md)을 실행한다. DB/RustFS 수명주기는 변경하지 않는다.

## #621 잔여 복원력 (2026-11-09)

PR claude/621-dependency-resilience: Map 표면별 bulkhead·geo/weather/Telegram 상한 settings화, 외부 호출 전 읽기 트랜잭션 해제(위치 동의·내 POI·require_role), pool overflow 기본 5, edge HTTP/2 확인(h2).
다음: 운영 배포 뒤 `pinvi_api_db_pool_wait_seconds`·`pinvi_outbound_bulkhead_rejections_total` 관찰, worker 증설 판단.

## 2026-11-11 — Admin 공통 UI 정렬·N150 검증 완료

사용자 요청에 따라 PinVi 색상을 유지하면서 map 기준 관리자 셸을 정리한다. 공통 로그인/메뉴 패키지는 기존 vendored 의존을 유지한다. [실행 계획](execplan/pinvi-admin-common-map-shell.md)에 검증·스크린샷·미실행 gate를 기록한다. Linux typecheck/lint/build·관련13개 단위·N150 최종 브라우저 검증·두 독립 리뷰를 완료했다. 다른 도메인 후속 작업을 자동 진행하지 않는다.

## #702·#699·#700·#686·WX-004 묶음 (2026-11-07)

PR claude/bundle-699-700-686-702: Map 회로 표면별 분리·ReadTimeout 재전송 중단, 내보내기 최신 view, popup 쌓임, 여행 지도 맞춤 resize, live helper 보정.
다음: 소유자 배포 뒤 live e2e(CORE-010/012/023/024/025/031·SRCH-044·SHR-032·NEAR-006/024·WX-004). Map 전국 zoom 7 in-bounds 지연은 Map 쪽.

## 확정 takedown 증거 보존 (2026-11-07)

PR claude/takedown-evidence-retention-20261107: 0107 `evidence_hold_started_at`, 180일 보존·용량 제외·만료 뒤 자동 삭제.
다음: #698(a282e275)과 함께 PinVi 단독 rotation.

## #697 리뷰 잔여 7건 반영 (2026-11-06)

PR claude/telegram-gc-improvements-20261106: planner 단일 실행·60초 예산·순환, 사용자 공정 drain, 전송 중 잠금 해제(lease),
알림 본문 30일 보존, 특보 초 단위 비교, 늦게 켠 브리프 당일 발송 유지(고정), moderation hold가 부모 삭제·만료보다 우선.
migration 0106(nullable 열 3·부분 index 1). 다음: 머지 SHA로 다음 rotation(현재 n150 91eaccd2 rotation 진행 중), 배포 뒤 NTF-031/032·ADM-044 수동 확인.

## Codex 묶음 리뷰 보완·live 카탈로그 (2026-11-06)

PR claude/codex-review3-20261106: 18aba131..a7f1b730 적대 리뷰 2인 → 검증 Medium 3·Low 2 수정(failing-first),
NTF-018/019/020/027/028·SHR-032·TRIP-058 scripted, NTF-029/030 manual, INDEX 354건. Map admin 스냅샷 핀 70b86c52.
다음: 소유자 운영 배포 뒤 live 카탈로그(notify·share·trip) 실행 — chat 필요한 NTF-020/028은 PINVI_E2E_TELEGRAM_CHAT_ID.
남은 설계 항목: planner 단일 실행·시간 예산, drain 사용자 공정성, 알림 본문 보존 기한.

## #616·#621 Hume P2 보완·새후보 검증 (2026-11-06)

PR695의cleanup연결오류격리와단일batch처리량P2두건을수정했다. 부모가수용한범위다.
최종검증고정 ed6de9d4db1cec78e990b98652886df9a8e7ff05(기존연결반환CI검사동기화포함):
전체unit2192PASS/기존9SKIP(92.73초)·관련실제PG23PASS(23.46초)·540입력hash전후동일,
Ruff/format528·mypy275·공개OpenAPI a5a2154와동일이다.
60초주기·tx1000·주기전체5초예산내fullbatch추가drain·연결거부뒤다음tick복구·외부취소를검증했다.
a5a2154의main원본8파일·journal·봉인migration·보호stash를보존한다.
이전전체PG198/#658잠금9·카탈로그검증은8a259b4단계의동일원본구성요소증거로구분한다.
증거는 docs/reviews/pinvi-616-621-wsl-resilience.json과source.sha256.
새head Hubble/Hume 두독립리뷰·원격CI를재확인해야하며이전승인을재사용하지않는다.
신규testcommit의첫push는remote commit_refs 오류로거절됐다. 로컬commit보존·강제push없음이며게시여부는PRhead로별도확인한다.
Draft/Closes616/Refs621/Refs643유지, ready/merge는메인담당이다.
운영flag/edgeHTTP2/실제운영latency·worker판단은Claude담당이며prod/SSH/실제provider/Telegram접근은없다.

## 2026-11-06 — 원격 통합 검사의 고정 시계 혼용 보완

- PR691 d8 후보의 원격integration4가 특보12검사 실패를 포착했다. 고정worker NOW는11/5 12UTC인데 DB scheduled_at default는실제21UTC라선택대상이없었다. WSL에서같은1FAIL을재현했다. 제품큐/worker/guard는바꾸지않는다.
- 해당특보테스트모듈의함수범위fixture에서신규ORM delivery의미지정scheduled_at만고정NOW로맞추고finally listener를제거한다. 명시예약·후속retry/chunk UPDATE와기존동의/취소/만료/버전단언은보존한다. 이fixture는DB실시간default자체의검증이아니다.
- 보완뒤실제PG 특보/기존알림46PASS(61.71초), Ruff/format통과. 두독립전문리뷰는해당test-only변경무차단이다. 이전WSL단위2024/9skip와러너26의source는동일하다. 새정확후보리뷰/CI뒤일반병합하며실패를성공으로덮어기록하지않는다.

## 2026-11-06 — 운영 인계·열린 이슈 병행 감사와 러너 보완

- 사용자 확인대로 Codex는WSL작업/머지, prod는Claude Code담당이다. 초안PR691을먼저열고 ecdcaa8로 geometry anchor3개의Docker전달누락을보완했다. 원본Bashargv구성에서수정전3FAIL1PASS,수정후신규4/관련26PASS·Bash문법/Ruff/format을확인했다. 전체API단위2024PASS/기존9skip(91.21초)이다. N150/Docker/prod UI실행이아니다.
- 두서브에이전트가Map과Pinvi/Geo의source·열린이슈/PR을독립병행감사했다. Pinvi열린7건616/618/621/623/650/658/686,Map열린2건1440/1450이다. #643의기존미체크650/Map1450외에Map1440이재오픈상태임을확인했고1438은CLOSED이나운영재적재대기가남는다. 번호가같은Pinvi623와Geo623PR을혼동하지않는다.
- docs/runbooks/claude-prod-e2e-handoff.md에핵심머지16건·실행revision·650원래40입력/worker/DB/MV대조·1450국립공원경계dataset과pipeline scope·Map1440/1438후속·운영완료조건을모았다. zoom7 cluster0은전체DBarea0증거가아니며Map정본public_features는일반VIEW다.
- SRCH-004의오래된종료메모와Map1440재오픈기록을정정하되제품단언/test.fail/blocked는실제운영검증전뒤집지않는다. 운영origin·checkout·고정image·새npm ci guard와671/672보호stash는유지한다.
- 정확문서후보의두전문적대리뷰와적용CI성공뒤일반squashmerge한다. 운영접근/배포/적재/시험·실제제공자호출·Telegram전송은없다.

## 2026-11-05 — #641 여행 내보내기 최종 WSL 검증

- draft PR690을 먼저 열고 기능·리뷰 보완을 원격 커밋했다. 제품 dffec531은 현재 조회 전체 일정의 고정 미리보기·브라우저 인쇄/PDF 저장·ICS 실제 다운로드·기존 좌표/색상의 정적 방문 위치도와 공유 화면을 연결한다. PDF 자동 다운로드나 배경/도로지도는 아니다.
- 소유 WSL PG/API·프로덕션 웹·Chromium(미국 기기 시간대) 실제7흐름과 pageerror0, ICS2개 각5이벤트 독립 파서, PDF2/2/5페이지가 통과했다. 총9페이지 중 같은 private/shared PNG2쌍의 byte동일성을 확인하고7페이지 파일을 직접 열었다(long 첫 페이지도 동일하여 고유 이미지 내용은6개). 긴 메모80줄과 마지막 종결 표식을 보존하며 제목 단독·본문 잘림/겹침이 없다.
- 실제 발급 공유 URL이 구형 웹 경로를 반환하던 문제는 PG1FAIL→보완1PASS와 공유권한 합계8PASS로 고정했다. API단위2020/9skip·mypy271·Ruff/format은 d31이며 이후 API는 동일하다. 최신 dff 웹421PASS·관련25PASS·실제 프로덕션 빌드를 확인했다.
- 두 전문 독립 적대 리뷰는 dff 정확 후보에서 잔여P0/P1/P2 없음이다. 리뷰어는 코드/기존 로그를 읽었고 테스트를 실행하지 않았다. 전체 일자 안내·같은 좌표 겹침·긴 메모 페이지 나눔/제목 단독 문제는 각각 실제 실패를 먼저 확인한 뒤 보완했다.
- docs/trip-export.md·SHR-032·docs/reviews/pinvi-641-trip-export-wsl-live.json을 갱신했다. 브라우저 강제 기본 머리말/바닥글 잘림은 해결했다고 주장하지 않으며 본문 검증 PDF는 header/footer off다. 정확 최종 문서 후보의 두 재확인·모든 적용 CI 성공 후 일반 squash merge한다. 아직 병합 완료 기록은 아니다.
- #643을 새로 읽었고 남은 운영 #650/Map1450은 Claude Code 담당이다. 운영 접근/배포/시험·실제 외부 제공자 호출·Telegram 전송은 없고671/672·보호 stash는 건드리지 않는다.

### 원격 기존 공유 URL 회귀 기대값 동기화

dff 원격 integration4가 기존 test_share_link_uses_web_base_url의 구형 웹 경로 기대값1건을 포착했다(255통과/1실패). API 공개 read/comment/edit 경로와 혼동하지 않고 기존 검사의 발급 웹 URL 기대값만 실제 정본 /shared/{trip_id}/{token}에 맞춰 전체 URL로 강화했다. 제품 source는 dff 그대로다. 보완 후 WSL 실제 PG의 해당 검사·신규 링크 회귀·기존 공유권한 합계9검사가18.70초에 통과했다. 최신 workspace타입/lint(기존5warning)·Ruff/format도 통과했다. 정확 최종 문서/테스트 후보의 원격 CI는 별도 확인한다.

## 2026-11-05 — #641 여행 내보내기 초안 착수

- #637은 PR689/22d3577로 일반 squash 병합했다. 정확97b 후보의 필수CI13성공·두 최종 적대리뷰·실제UI/Prom8검증·tree동일성을 확인했다.643 최신본문에서637을 완료로 반영했다.
- 후속641은 인쇄/PDF 저장 미리보기·ICS 파일 다운로드·일자/장소/시간/메모/정적위치도와 공유 화면의 같은 내보내기다. 계획 docs/execplan/issue-641-trip-export.md.
- 기존 조회 권한으로 받은 일정만 사용하며 공유 token을 URL·파일명·내용에 유출하지 않는다. 초안·자주push·WSL실제UI/PDF시각검증·두리뷰·정확CI 뒤 머지한다. 운영은Claude 담당이다.

## 2026-11-05 — #637 최종 제품 WSL UI·telemetry·두 리뷰

- c1fad75의 실제 소유 PG/API·공개 Weather REST와 Telegram TCP fixture·프로덕션 웹 Chromium7흐름이 통과했고 pageerror0이다. 같은 API worker의 전송3·계획 실패3을 실제 Prometheus Docker가 scrape해 총8검증이 통과했다. 실제 수신자·원천·운영 접근은 없다.
- c1fad75의 독립 전문 적대 코드 리뷰2인은 잔여P0/P1/P2가 없었다. 이전4FAIL→보완PG46PASS를 확인했다. 리뷰어가 테스트를 실행한 것으로 표시하지 않는다.
- 같은 후보 API단위2020/9skip(92.50초), mypy271·전체Ruff/format·ETL81을 확인했다. 웹396/schema24·workspace타입/lint는 동일 웹 source의e710이며 프로덕션 빌드/실제 UI는c1fad75다. 0105 권한 복구/봉인1과anchor31의 실행 범위도 증거에 구분했다.
- 증거 docs/reviews/pinvi-637-weather-alerts-wsl-live.json. Expo6개patch 진단은 mobile manifest/lock 미변경의 informational 검사이며 필수mobile타입/lint와 구분한다. 최종 문서 후보의 두 재확인과 정확 HEAD 적용 CI를 확인한 뒤 일반 squash merge한다. 아직 병합 완료 기록이 아니다.
- 다음은641, 운영650/Map1450은Claude Code 담당이다.671/672와 보호stash는 건드리지 않는다.

## 2026-11-05 — #637 두 적대 코드 리뷰 보완·실제 PG 검증

- Weather201은d8534ae로 병합됐고 실제 OpenAPI bytes를 동기화했다. Pinvi689 제품은 기본 off 특보 동의·기간/대표 지역·안전한 상세 오류 이력·취소/상충 영속 fence를 연결한다. 원천 수집/회차 추정은 하지 않는다.
- e710의 두 전문 리뷰가 수집 실패 응답의 긍정적 취소 누락과 무효 주간 대상의 특보 해제 차단을 지적했다. 실제 PG4실패를 먼저 기록한 뒤 보완했고, 신규22/기존24 합계46검사가 통과했다.
- API 단위2020통과/기존9skip, mypy271·Ruff/format, workspace타입·웹396/스키마24·lint/프로덕션 빌드가 통과했다. 0105 실제 Docker 권한 복구/로그인 봉인1건125.08초, anchor/SELECT-only6표31건128.64초도 통과했다.
- NTF-018의 기능 부재 기대값을 실제 동의·공식 발령/명시 해제·취소·오류·해제 경계로 갱신했다. 운영 실행은manual/Claude Code 담당으로 명시하며 미실행 운영 테스트를 통과로 표시하지 않는다.
- 실제 소유 WSL API/PG·공개 Weather REST/Telegram TCP fixture·프로덕션 웹 Chromium·Prometheus와 정확 후보의 두 코드 재리뷰/전체 CI는 진행 중이다. 운영 접근·배포·실제 수신자 전송은 없다.

## 2026-11-05 — #637 기상특보 소비자 초안

-636/638 PR688은5602cf3으로 병합했다. #643 최신 본문을 다시 확인했고 남은 Code 범위는637과641이다. Weather201의 공식 발표·부분 지역 매핑 계약이 선행한다.
-계획은 docs/execplan/issue-637-weather-alerts.md. owner 일반 병합 후 실제 OpenAPI 동기화→기본 off 설정·기존 발송 이력 연결을 진행한다. 두 전문 적대 리뷰·WSL 실제 UI·정확 HEAD CI 뒤 일반 squash merge한다.
-운영 접근/배포/시험은 없으며650/Map1450은 Claude Code 담당이다.671/672와 보호 stash는 건드리지 않는다.

## 2026-11-05 — Telegram636/638 최종 제품 검증·0104 권한 복구

- 제품 f1fc24f의 실제 WSL API·Postgres·프로덕션 웹 빌드·Chromium UI 8흐름이 통과했다. 수신자 없는 계획 실패의 상세 원인 UI까지 확인했고 pageerror는 0이다. Telegram은 소유 HTTP fixture이며 실제 수신자·운영 접근은 없다.
- 두 독립 전문 리뷰어의 f1 제품 검토에서 잔여 P0/P1/P2는 없었다. API 단위 2009통과/기존9skip, 관련 PG44, ETL81, web395/schema24, mypy269와 전체 workspace 타입 검증을 완료했다.
- f1 원격 CI의 이전 작업 목록·0103 head 기대값 4건을 갱신했다. 확장한 실제 Docker 권한 검사가 0104 ACL 복구 호출 누락을 포착해 exact0104 분기를 추가했고, 재실행에서 기존2/신규3테이블 CRUD·권한 복구·로그인 봉인이 통과했다.
- 558 최종 두 리뷰는 무차단이었다. 원격 CI가 다른 테스트의 이전 ACL helper import 1건을 포착해 호출부를 동기화하고 5개 SELECT-only 반례를 실제 PG에서 재검증했다(1통과). runtime source는558과 같다. 새 정확 HEAD 전체 CI를 확인한다.
- 증거는 docs/reviews/pinvi-636-638-telegram-wsl-live.json. API·웹·ETL은 f1과 같고 별도 bootstrap 변경만 실제 lifecycle로 재검증했다. 최종 후보의 두 리뷰와 정확 HEAD CI를 확인한 뒤 일반 squash merge한다. 아직 병합 완료 기록은 아니다.
- 후속은 Weather201 선행의 #637 → #641이다. #650/Map1450 운영 최종 시험은 Claude Code 담당이며 #671/#672 다른 Code 작업과 보호 stash를 건드리지 않는다.

## 2026-11-05 — Telegram636/638 리뷰 경계 보완

- draft688은636/638만 먼저 완료한다.637은공식getPwnCd/특보구역매핑이필요해Weather201선행후분리하며미구현특보설정은노출하지않는다.
- 57f의 실제PG/API/프로덕션웹/Chromium·소유Telegram HTTP fixture UI7흐름이통과했고pageerror0이다. 실제수신자·운영·외부Map/weather/타일검증은아니다.
- Hubble/Hume의57f리뷰P2네건을실제실패로재현했다:계정철회대기경합·과대입력사용자간전파·예약날짜/자정변경·단일풀날씨보강.현재User최신잠금·사용자별안전한실패UI·날짜snapshot/만료·동일읽기세션으로보완했다.
- 추가futureRetryAt만료대기와잠금대기중자정경과도실패우선회귀로막았다.현재관련PG/API44,mypy269,web395/schema24,전체workspace타입,lint0error/기존5warning이다.ETL81은새failed집계전파까지확인했다.
- 아직정확최신제품재리뷰·새실패UI를포함한최종실제UI·정확HEAD전체CI가남아있다.초안상태이며승인·병합완료로간주하지않는다.후속은637→641이고운영최종시험은Claude Code담당이다.

## 2026-11-05 — Telegram636/637/638 묶음 착수

- Pinvi684/PR687을6f47dad로, Geo공식주소검증623을305777d로 일반squash병합했다. 각 두최종리뷰와정확HEAD CI9/5SUCCESS·후보/병합tree동일성을확인했다.
- 운영650은보존202605자료/최신코드에서재현되지않아열어둔다. 원래40/약칭/정식·실제COPY/MV/HTTP·Chromium/Firefox각5검색 증거와운영담당Claude의읽기전용코드/DB/MV대조가이드를남겼다.
- 다음은수동일정·특보발령/해제·사용자opt-in일간/주간을기존대상/outbox와한PR로묶는다. 계획 docs/execplan/telegram-notification-bundle-636-638.md. 초안/자주push·WSL/소유provider fixture UI·두적대리뷰·정확CI후merge한다.
- 실제Telegram수신자에게메시지를보내지않으며운영접근/배포/시험도없다. 최종prod는Claude담당이다. 이후641을진행한다.

## 2026-11-05 — #684 한도 오류 격리·출몰 캐시/권한 경합 수정

- draft#687부터 단계별 push했다. storage-only 예외 경계·handler최대1회, 독립 cache transaction·조건부upsert·Trip 선행 fence를 구현했다. 두 전문 리뷰의 snapshot역전P2와 관리자이동뒤지연DELETE/PATCH 권한P1을 실제 실패 우선으로 재현해 보완했다.
- 제품ef69f74에서 단위1988pass9skip·관련Postgres/API88·mypy261·Ruff/format493, 실제API/DB/브라우저UI5·GET7회200·pageerror0을 확인했다. 두 독립 제품 리뷰 잔여P0/P1/P2 없음. 외부 Map/weather·타일·운영 테스트 범위는 아니다.
- 증거 docs/reviews/pinvi-684-rate-limit-rise-set-wsl-live.json. 최종 문서 후보의 두 리뷰·정확HEAD CI 확인 뒤 일반 squash merge한다. 운영은 Claude Code 담당이며 접근/배포/시험하지 않는다.
- 다음은650(재오픈원주소40유지) → Telegram636/637/638묶음 →641이다. Map1450실제prod적재/확인은Claude담당이고671/672는다른Code작업을보존한다.

## 2026-11-05 — #668 병합 완료·#684 실패 경계 수정 착수

- Map1451을27033b1, Pinvi683을a1b2f53로 일반 squash merge했다. 각 정확 최종 두 전문 리뷰 무차단·Map CI9/Pinvi CI15 성공, 실제병합본 sync·Git tree/계약 bytes 동등성을 확인했다. #668은 닫혔고 최신#643 체크/후속도 갱신했다.
- 새684는 allowed override의 handler가 저장소 예외 try 안에 있고, 일자 rise/set의 조회 뒤 INSERT/전체rollback이 동시GET을 깨는 문제다. 초안·실패 우선 회귀부터 진행한다.
- 계획: docs/execplan/issue-684-rate-limit-rise-set.md. WSL·실제UI·두 적대리뷰·정확HEAD CI 후 머지한다. 운영 접근/배포/시험은 없고 최종prod는 Claude Code 담당이다.

## 2026-11-05 — #668 최신 main의 live E2E 보완 보존

- main07f90f9(PR685)의 geometry 클릭·여행 지도 검색 scope·ADM-038 redirect 검증과 두 후속 이슈 표를 충돌 없이 통합했다. 외부 TS3개와 ADM-038 stanza가 원본과 같고 runbook 추가2행도 보존했다.
- 기존 제품·회귀 source14지문은 모두 같으므로 Pinvi7707628의 API1976/관련50·실제UI10 증거는 같은 구성요소 증거로 유지한다. 통합 d80eb4d에서 전체 웹 타입·INDEX349/자동298·live catalog592개/54파일 수집을 통과했다. 운영 테스트는 실행하지 않았다.
- 최종 증거 커밋을 두 독립 리뷰·전체CI로 다시 확인한다. Map 선병합·실제병합본 sync/바이트 대조 뒤 Pinvi를 병합한다. 새 umbrella 후속#684(요청 한도 예외 경계·rise/set 경합)와 Map#1450(area 실데이터 부재)도 확인했다.
- 현재 운영 접근/배포/시험은 없고 최종 prod는 Claude Code 담당이다.

## 2026-11-05 — #668 최종 계약·WSL 검증 완료

- owner Map PR1451 candidate0afad07의 admin 계약을 vendor했다. user/service bytes는 불변이며 byte pin·pair v2 파생 계약을 정합화했다.
- 미확정 명령의 원래 actor/input/key·감사 선commit/relock·완료/대기/미실행 분기·새 nonce·expected key·확인창 snapshot을 구현했다. 두 전문 리뷰의 P1/P2/추가 확인창P2를 negative 재현 후 수정했다.
- Pinvi7707628: 단위1976pass9skip·관련DB/API50·웹393·schema24·SDK/확인창4·모킹E2E19·mypy261·Ruff/format·타입/lint(기존5warning)·OpenAPI export 확인. 실제 Map0afad07/Pinvi7707628 UI10와 owner DB 수정2/폐쇄1/보존4/봉인2 대조를 통과했다. 소유 스택은 종료했다.
- 두 최종 리뷰·정확 HEAD CI 뒤 Map 먼저 병합하고, 실제 병합본 sync·vendor bytes/제품 tree 일치를 PR 댓글에 기록한 뒤 Pinvi를 병합한다. 증거: docs/reviews/pinvi-668-command-reconciliation-wsl-live.json.
- 과거 actor 누락·PATCHv1은 운영 검토를 안내하며 자동 해제하지 않는다. 운영 접근/배포/시험은 없다. 최종 prod는 Claude Code 담당이다.

## 2026-11-05 — #667 완료·#668 Map 명령 조정 착수

- #667/PR681을 최종35f84c8 두 독립 리뷰 무차단·CI15성공 뒤 squash cb3b2f6로 병합했다. #643 체크를 갱신했다. 운영 접근/배포/시험은 없다.
- 다음#668의 owner는 Map draft1451이다. 같은 actor/op/key의 기록 없음은 영구 중단으로 확인해야 늦은 요청을 막을 수 있다.
- Pinvi는 typed 조정/감사·원래 actor/입력/attempt 보존·해제 후 새 키·admin UI를 추가한다. 정보 없는 과거actor와v1 PATCH는 추측해 해제하지 않는다.
- 계획은 docs/execplan/issue-668-map-command-reconciliation.md. 로컬 paired UI 뒤 Map 먼저, exact merge vendor/소비자 검증 뒤 Pinvi를 머지한다. 운영 최종 적용/시험은 Claude Code 담당이다.

## 2026-11-05 — #667 최신main 통합 검증 완료

- 통합 SHA72e5375(base18aba13)을 두 독립 전문 리뷰어가 검토했고 잔여P0/P1/P2가 없다. 외부#682 제품 변경과#667 변경을 모두 보존했다.
- 통합 HEAD 고정 재실행: API 단위1975통과9건너뜀(103.49초), 관련API+features155(164.25초), 웹389·스키마24·mypy261·Ruff/format·타입/lint(기존5경고), 실제UI7/RustFS물리3대조 통과. 카탈로그347/자동298·목록592다. main의 SRCH-028 blocked를 보존했다.
- 강화된M052건은3aa504b에서 실행한 동일 구성요소 증거로 구분했다. 통합에서0103/권한bootstrap/AND검사 코드는 바뀌지 않았다. 증거JSON에 각 범위·source지문을 갱신했다.
- 최종 증거 커밋의 두 리뷰·전체CI 뒤 일반 squash merge한다. 운영 접근은 없고 최종prod는Claude Code 담당이다.

## 2026-11-05 — #667 최종 통합 중 외부 #682 보존

- 최신main18aba13(#682)의 도형 요청/경로 escaping·날씨·요청 상한·카탈로그 보완을 통합했다. 충돌4개는 CHANGELOG·journal·resume의 양쪽 기록 보존과 INDEX 재생성으로 해결했다. #667 저장소 구현의 제품 코드 충돌은 없다.
- 이전3aa504b의 단위1969/관련API137/M05·UI 기록은 역사 증거다. 통합 HEAD를 고정해 검증·증거·두 리뷰를 다시 확인하며, 운영 접근은 하지 않는다.

## 2026-11-05 — #667 최종 WSL 검증·소스 리뷰 완료

- product SHA3aa504b를 두 전문 리뷰어가 독립적으로 전체 검토했고 남은P0/P1/P2가 없다. 최종 증거 커밋의 정확 SHA 확인과CI는 별도 게이트다.
- 최종 관련API137(128.91초), API 단위1969통과9건너뜀(86.76초), 강화된M05/실제migration2(150.59초), mypy261·Ruff/format, 웹381·스키마24·웹 타입/lint(기존5경고)를 통과했다. OpenAPI3경로/4스키마를 export·검사했고 카탈로그347/자동299·목록592를 확인했다.
- 실제 WSL Map/PostGIS·Pinvi API·Next/Chromium·RustFS7흐름과 물리 객체3건 대조를 다시 통과했다. 실제 RustFS의 과거 버전2개 삭제/인접 prefix 보존도 확인했다. 소유 스택 종료와 화면3장 확인을 마쳤다. 증거는 docs/reviews/pinvi-667-retention-wsl-live.json이다.
- HEAD 고정형 서명 검증 중 커밋을 바꿔 발생한1실패는 숨기지 않고 기록했다.3aa504b 고정 재실행에서 단위1969통과9건너뜀을 확인했다.
- 운영 접근·배포·시험은 없다. 최종 prod 적용·시험은 Claude Code가 담당한다. 정확최종SHA 리뷰·CI 후 일반 squash merge하고#668로 진행한다.

## 2026-11-05 — #667 추가 적대 리뷰의 설정 잠금·ACL 검증 보완

- 두 리뷰어의 재검토에서 빈 singleton 설정 생성의 Settings→User / User→Settings 잠금 역전과 다중 privilege 목록이 OR로 평가되는 ACL 검사 빈틈을 찾았다. 실제 PostgreSQL Event 교차 요청1개와 SELECT-only 역할1개를 각각 실패로 먼저 확인했다.
- 조회는 설정 행을 생성하지 않고 기본값을 반환하며 명시적인 설정 변경만 create=True·원자 INSERT를 사용한다. M05의 신규 두 테이블 검사는 네 권한을 각각 AND로 결합하고 SELECT-only 음성 대조와 같은 SQL을 사용한다.
- 모든 복사/추천/등록 경로의 영구 객체 표식을 추가 검증한다. 관리자 부분 복사는 기존 도메인 conflict, 추천 복사는 기존409 계약임을 테스트에 맞췄다. 초기5실패는 제품 결함이 아니라 테스트의 오류 계약 가정이었다.
- 관련API 확장·API 단위·보완된M05·최종UI·정확최종SHA 리뷰/CI를 계속 진행한다. 운영 접근은 없다.

## 2026-11-05 — #667 두 전문 리뷰 보완

- a1017af 전체 검토에서 A는 신고 이력 timestamp 역전의 잘못된 보존 해제(P1), 일자 삭제 후 hold 잔존(P2), 누적 attempts에 밀리는 재검증(P2)을 발견했다. B는 실제 폐기 파일의 관리자 목록/다운로드 노출(P2), 부모 CASCADE 뒤 신고 복원으로 여행 첨부가 되살아나는 문제(P2)를 발견했다.
- A 회귀11개·B 회귀2개를 기존 코드에서 실제 PostgreSQL 실패로 먼저 확인했다. 현재 삭제/미복원 신고의 hide 이력은 시각으로 제외하지 않고 보존한다. 일자 분리 시 hold를 해제하고 restore_blocked를 영속화한다. 폐기 파일의 관리자 접근을 막으며 마지막 재검증 시도 시각으로 실패도 순환시킨다.
- 추가 경합 회귀에서 최초 전역 storage_settings 생성의 실제 PK 충돌도 확인했다. INSERT ON CONFLICT DO NOTHING으로 초기화를 원자화하고 같은 동시 복사 대조를 통과했다.
- 보완 뒤 관련API95개(110.27초)·웹381개·공유 스키마24개·웹 타입/lint(기존5경고)를 통과했다. 카탈로그347/자동299, 목록592건을 확인했다. 전체 API 단위·M05·최종 실제 UI/리뷰/CI는 계속 진행한다.
- ADR-078·API/스키마/런북·AGENTS/CLAUDE를 동기화했다. 운영 접근·배포·시험은 없고 최종 prod 검증은 Claude Code 담당이다.

## 2026-11-05 — #667 영속 업로드·정리 경합과 실제 UI 검증 checkpoint

- 업로드 시작 표식을 네트워크 호출 전에 커밋하고 같은 키의 재사용을 거부한다. 완료 기록이 유실된 업로드는 등록하지 않으며, 결과 불확실성 보호 기간과 영구 tombstone 재확인으로 늦게 남은 객체를 다시 정리한다. 이를 정확히 한 번 처리나 순간 물리 저장량의 보장으로 주장하지 않는다.
- RustFS versioning의 과거 버전·삭제 표식을 실제로 제거하고 인접 키를 보존한다. 실제 로컬 RustFS 버전 2개 삭제 대조를 통과했다. 자동 GC와 별개인 기존 관리자 force 삭제의 특권 우회 의미는 유지한다.
- 신고 처리 이력에서 복원 대기 보존을 구분하고, 최상위 부모가 만료된 경우 정리한다. 신고 FK와 여행 정리의 잠금 충돌은 제한 시간·재시도 코드로 처리한다. 복사의 전체 객체 잠금 순서를 통일하고 사라진 원본 참조를 다시 검사한다.
- 강화한 PostgreSQL/API55개와 mypy261개 파일, 웹381개·타입 검사를 통과했다. 웹 lint의 관리자 모달 경계 위반을 기존 admin alert-dialog로 교체한 뒤 관련9개·타입·lint(기존5경고)를 통과했다.
- WSL 실제 Map/PostGIS·Pinvi API·Next/Chromium·RustFS UI7흐름과 물리 객체3건 대조를 통과했다. 업로드·복원 기한/API410·보존 쿼터/UI 오류·사유/문구/확인·정리·다른 사용자 복사본 다운로드·용량 회복을 포함한다. 소유 테스트 스택은 종료했다. 모달 교체 뒤 실제 UI는 다시 확인해야 한다.
- #643 최신 본문과 개별 상태를 다시 확인했다. 남은 이슈는 #667/#668/#650/#636/#637/#638/#641이며 Telegram3건은 묶을 수 있다. #671/#672는 다른 Code가 처리했다.
- 현재는 draft681이다. 마이그레이션 보존 이력/런타임 ACL·새 관리자 API 추가 검증, 전체 정본 문서·최종 독립 리뷰2인·최종 HEAD CI·머지가 남아 있다. 운영 접근·배포·테스트는 없으며 최종 prod 검증은 Claude Code가 담당한다.

## 2026-11-05 — #667 30일 보존·파일 GC 구현 checkpoint

- 사용자가 휴지통 30일 후 영구 삭제·파일 GC까지 확정했다. 0103 migration과 M05 head/ACL repair 정본을 함께 확장했다.
- 업로드 예약/영속 GC 큐·객체별 잠금·실제 PUT 완료까지 취소 지연·삭제 확인 후 과금 해제·공유 참조 보호·신고 복원 fence·여섯 생성 경로를 연결했다. DB tombstone 커밋 전 물리 삭제는 하지 않는다.
- 관련 PostgreSQL/API105개(140.75초)와 mypy261개 파일을 통과했다. 만료/복원 경계, 실패·재시도·예약 전환/rollback, 취소된 실제 PUT thread와 GC 경합, 다른 여행 복사본 보존을 포함한다. S3 호출은 이 통합 회귀에서만 외부 경계 대역이며 실제 RustFS/UI 검증은 남아 있다.
- 관리자 정리 상태/실행 UI·사용자 휴지통 복원 기한을 추가 중이다. 최종 두 리뷰·실제 UI·CI·머지는 아직 하지 않았다. 운영 접근·배포·테스트는 없으며 Claude Code가 최종 prod 검증을 담당한다.

## 2026-11-05 — #653 완료·#667 보존 첨부 쿼터 공통 수정

- #653은 Manager582(20868ab3) → Pinvi680(bbabe45a)로 병합했다. 최종 두 리뷰·CI를 통과했고 WSL API48·웹376·UI9, Manager43·daemonless3610통과40건너뜀을 확인했다. 추가 Docker 탐색의 기존 Dagster 전제 실패와919통과 중단은 별도 기록했다.
- #667 draft681을 먼저 만들었다. 삭제 부모·직접 삭제 첨부의 쿼터 우회4실패를 먼저 확인하고 공통 수정 뒤 관련19개를 통과했다. 목록/다운로드 비공개는 유지하며 복원은 이미 반영된 사용량을 늘리지 않는다.
- 초기 전문 리뷰2인이 찾은 일자 CASCADE 과금 소실과 복사/합치기 상한 미검사를 보완했다. 공개·관리자 삭제/이동 전에 비공개 보존 참조를 여행에 남기고, 복사 대상 여행→업로더 잠금과 추가 총량 검사·409 매핑을 적용했다.
- 최초 일자 회귀의 빈 일자 fixture를 고친 뒤 실제 과금 소실2실패를 재확인했다. 복사2실패와 초기4실패도 기록했다. 보완 뒤 관련API72·mypy256, 웹376·타입/lint(기존5경고)가 통과했다. 두 리뷰어가 공통 수정 재검토 중이다.
- 추가 리뷰의 관리자 부분 복사와 POI 이동/업로드 경합도 실패 우선으로 확인했다(관리자 초과4실패/허용2대조, Event로 고정한 이동2실패). 실제 업로더 capacity 검사와 대상 여행→POI 잠금 아래 쓰기 권한·활성 소속 재검증을 적용했다. 관리자 이동/삭제도 같은 잠금 순서를 따른다.
- 보완 뒤 관련API85(79.71초)·mypy256을 통과했다. 실제 이동/move 정책의 활성 목적지 파일·기존 삭제 시각/과금·다운로드 차단, 삭제 POI를 포함한 일자 CASCADE, 관리자 부분 복사 양성·상한·rollback을 포함한다. 공통 수정 최종 재검토 중이며 이슈 전체의 UI/정책/CI/머지는 남아 있다.
- 30일 휴지통·영구 삭제/GC까지 구현할지, 우선 보존 기간의 쿼터 우회만 막을지는 사용자 답변을 기다린다. 공통 코드만 먼저 검증하고 파괴 정책은 추가하지 않았다. 최종 UI·두 리뷰·CI·머지는 남아 있다.
- 운영 접근·배포·테스트는 없으며 Claude Code가 최종 prod 검증을 담당한다. #671/#672는 계속 제외한다.

## 2026-11-05 — Claude 리뷰 보완(#665·#677·#679·#680)

- 두 독립 적대 리뷰(A 보안·데이터·성능, B 정합성·UX·계약)에서 High 0. 검증 후 고친 것: 도형 요청 bbox·limit 서버 상한(A), 설정 상한 최대 6000(A), feature_id 경로 escape(A), 잘못된 도형 하나가 응답 전체를 거부(A·B), 날짜 날씨 기상청 우선·PTY 코드표·라벨/단위 통일(B). 실패 우선 테스트를 먼저 커밋했다.
- 보고만: 로그아웃된 access token도 설정 상한 bucket을 쓴다(인증 전 단계, DB 조회 비용), 큰 area의 목록 포커스 popup이 면 밖일 수 있음, 지오메트리 bbox 캐시 키가 세밀해 재사용이 거의 없음, NEAR-024 모바일 원인 미재현.
- live e2e: SRCH-023/024 근처 point 기본값을 운영 Map 데이터로 확인(줌 15 화면에 대상 route 여럿). 운영 Map area kind 0건이라 SRCH-028은 데이터 blocked.
- 운영 Manager compose가 `PINVI_RATE_LIMIT_USER_LIMIT_OVERRIDES`를 pinvi-api에 전달하지 않는다 — Manager 변경 전까지 #653 DB override 6건 유지.

## 2026-11-05 — #653 구현·실패 우선/실제 DB 검증

- 초기 설정·상한·Compose 전달19실패/7대조와 PostgreSQL4실패/4대조를 확인했다. canonical UUID→양의 StrictInt 설정은 기본 빈 객체이며 네 사용자 정책의 요청별 유효 limit만 바꾼다.
- 설정 대상만 blocked를 생성 순서와 무관하게 우선하고 allowed도 counter를 통과한다. 비대상의 최신 활성 override 선택 의미는 유지한다. 관리자 한도·remaining·초과 집계·선택 상태와 ignored allowed 안내도 일치시켰다.
- 확장 관련48개와 mypy256·웹 타입/lint(기존5경고)를 확인했다. PG의 두 backend 원자성, 동시12요청 중4성공/8거절, revoke 뒤 잔여 상한·revoked 인증 거절, 일반60/로그인5·기타 정책 보존을 포함한다. Compose 실제unset/empty/JSON3경우도 대조했다.
- 실제 WSL UI9흐름에서80상한 계정의 인증78·feature74추가 성공 후429, 대조 기본60(초기 사용 제외58추가 성공), 실제 검색 오류·관리자80상한과ignored allowed·block/revoke·다음window복구를 확인했다. 상세 증거/화면 확인은 최종 기록에서 정리한다.
- 운영 Manager 전달선도 별도 소유자 PR로 보완한다. 운영 접근·배포·기존6건 변경은 없으며 실제 UUID 구성과 최종 운영 확인은 Claude Code 담당이다.

## 2026-11-05 — #679 완료·#653 상한 지정형 영구 예외 시작

- PR679를 최종860d5fb 두 독립 리뷰 무차단·전체 CI 후 squash merge했다(1283736). 관련API53·웹376·스키마24·실제 WSL UI8흐름을 통과했다.
- 최신 #643을 다시 읽고 #673/#675 완료를 반영했다. 남은8개 중 다음은 #653의 UUID 설정 기반 양의 상한이다. 계획은 docs/execplan/issue-653-bounded-user-rate-limits.md다.
- 운영 임시 allowed6건과 실제 UUID 구성은 여기서 건드리지 않는다. WSL 구현·2인 적대 리뷰·CI·머지 후 다음 범위로 진행하며 최종 운영 확인은 Claude Code가 담당한다.

## 2026-11-05 — #679 최종 리뷰의 문자열 코드·행 식별 보완

- A는 계약상 유효한 문자열 SKY 코드가 숫자로 남는 P2를, B는 null dataset의 TMP/TEMP 정규화 후 provider 없는 관리자 행 식별 충돌 P2를 발견했다. 각각 실패 우선 회귀로 확인했다.
- 기상청의 알려진 숫자·문자열 SKY만 설명으로 바꾸며 실제 설명·미지 값·다른 provider 코드를 보존한다. 관리자 row key/test ID는 provider·단위를 포함한 공통 식별자를 쓰고 제공자를 표시한다.
- 실제 WSL fixture도 SKY 문자열과 같은 시각·known_at의 KMA TMP/외부 TEMP를 공급했다. 두 alias 사실이 API에 남고 관리자 ID가 유일하며 정렬·세대 갱신 뒤 두 값이 유지되는8흐름을 확인했다.
- 웹376·화면34·최종 관리자API12·타입·lint(기존5경고)를 통과했다. 관리자 alias 시각 비교는 Z/+00:00 표현을 같은 datetime으로 비교한다. 최종 증거·소스 지문은 docs/reviews/pinvi-673-675-weather-wsl-live.json에 갱신했다.
- 운영 접근은 없고 스택은 종료했다. 새 최종 커밋의 전문 리뷰2인·전체 CI 뒤 일반 squash merge한다.

## 2026-11-05 — #673/#675 최종 WSL 화면 검증

- 실제 Map/PostGIS·Valkey→Pinvi API→Next/Chromium8흐름을 통과했다. 중기 핵심 사실·사람용 단위/기상청 하늘 설명·390px 강수 항목 가시성, 관리자 실제 행/null provenance/선택 사실 stale, 새 정상 세대의 신호 해제, 좌표 없는 feature의 판정 불가를 확인했다.
- 화면4장을 직접 확인했다. 이번 날씨 시험은 Map canvas 키를 두지 않았으며 지도 렌더링 검증으로 주장하지 않는다. 외부 export 적재 transport만 소유한 fixture이고 제품 API 응답을 대체하지 않았다. 시험 관리자 read principal은 별도로 설정했고 스택은 종료했다.
- 관련 API51과 최종 관리자12(새 설정/권한2건 포함, 서로 다른 관련 회귀53), 웹369·공유 스키마24·mypy256·타입·Ruff·lint(기존5경고), 카탈로그346/자동298·목록590을 확인했다.
- 관리자 비공개 좌표·일반 사용자404·Map client 부재 때 direct fallback 없음, cleanup 취소 회수도 검증했다. 기상청 SKY만 공식 코드표로 설명하고 다른 provider 코드는 그대로 보존한다.
- 운영 원천에 핵심 사실이 있었는지는 미검증이다. 원천 부족을 체감온도→기온 변환으로 가리지 않으며 관리자 빈 결과의 장애/무자료도 추측하지 않는다. 안전한 증거: docs/reviews/pinvi-673-675-weather-wsl-live.json.
- 최종 전문 적대 리뷰2인·최종 SHA CI 후 일반 squash merge한다. 운영 접근·배포·테스트는 없고 최종 prod 검증은 Claude Code가 담당한다.

## 2026-11-05 — #679 초기 적대 리뷰 보완

- 두 리뷰어가 발견한 미세먼지 관측/예보 비교 비대칭과 표시 기호로 단위를 합치는 문제, 이름 없는 현재 RN1 누락을 회귀4건 실패·기존15건 통과로 확인했다.
- 관측/예보 분류를 먼저 정렬하고 같은 분류에서만 대표 시각을 고른다. 단위 식별은 표시와 분리하며 code/index/미확인을 보존한다. 알려진 지표는 이름 정규식 대신 key로도 분류한다.
- 관련 API51·웹360·공유 스키마24·mypy256·lint(기존5경고)를 통과했다. 리뷰 보완 화면22건과 새 빌드의 실제 WSL UI를 추가 검증 중이다. 운영 접근·배포·검증은 없다.

## 2026-11-05 — #673/#675 초기 구현·실패 우선 검증

- 날짜 요약2건과 관리자 Map 모드·stale3건의 제품 회귀 실패를 확인했다. 직접 수집의 형제 cleanup 회수는 잘못된 대역 생성자를 수정해 원 구현1실패·1대조 통과를 다시 확인한 뒤 TaskGroup으로2개 통과했다.
- 사용자·관리자는 collect_weather_values의 동일 소스 설정·예산을 공유한다. 관리자 좌표·권한은 admin 상세에 유지하고 원천 dataset_key는 Map 미제공이면 null, 선택 사실의 source_stale를 보존한다. 빈 값·실패·메타 부재는 판정 불가다.
- 날짜 요약은 핵심 물리량 우선·대표 시각·같은 시각 provider 우선·다른 단위 보존·0값·표시 단위·모바일 줄바꿈을 구현했다. 시간대 요약과 카드 전체 stale 배지는 유지한다.
- 관련 API10·화면18·mypy256·타입은 통과했다. 전체 관련 검사·WSL 실제 UI와 초기 독립 리뷰는 진행 중이다. 운영 접근은 없다.

## 2026-11-05 — #677 완료·#673/#675 날씨 묶음 시작

- PR677을 최종2605a6c의 독립 리뷰2인·전체 CI 후 일반 squash merge했다(0b8bb6a). WSL 실제 UI12·웹352·관련 API20을 통과했고 운영 검증은 하지 않았다.
- 최신 #643 본문·댓글을 다시 읽고 #669/#674 완료와 다른 Code가 완료한 #671/#672를 반영했다.
- 다음은 날짜 요약의 원시 키·두 지표 절단(#673), 관리자 날씨의 direct 고정·빈 표 fresh(#675)를 묶는다. 계획은 docs/execplan/issues-673-675-weather-summary-admin.md다. draft 우선·WSL·독립 적대 리뷰2인·CI·순차 머지 규칙을 유지한다.

## 2026-11-05 — #677 최종 적대 리뷰의 검색 capability 보완

- 두 번째 리뷰에서 여행의 POI 추가 검색도 좌표 없는 feature에 상세 보기를 안내하는 P2를 발견했다. MapSearchBox의 명시적 상세 capability는 기본 비활성이며 탐색 지도만 활성화한다. 여행의 두 호출부는 위치 정보 없음·비활성 행을 보이고 정상 좌표의 추가는 유지한다.
- 수정 전 회귀1실패·8대조 통과를 확인한 뒤 전체 웹352·타입·lint(기존5경고)를 통과했다. 새 빌드의 실제 UI12흐름에서 여행의 null 좌표 행 비활성과 정상 행 POST201·목록5개를 함께 검증했다.
- 최종 소스 지문과 관측 시간은 docs/reviews/pinvi-669-674-map-detail-wsl-live.json에 갱신했다. 운영 접근은 없고 시험 스택은 종료했다.

## 2026-11-05 — #669/#674 WSL 실제 UI·네이티브 popup 소유권 검증

- 외부 보강은 TaskGroup으로 병렬 실행하고 부분 결과·순서·취소를 보존한다. 관련 API20·mypy256·Ruff, 웹351·타입·lint(기존5경고)를 통과했다.
- 새 빌드의 실제 Map/PostGIS→Pinvi HTTP→Chromium11흐름을 통과했다. Kakao3초/Naver즉시 결과 보존은2643ms, Map4초 지연 popup의 typed503·오류 안내는2589ms, 외부 날씨4초 지연 중 정본 상세는1315ms였다. 2.5초는 서버 처리 예산이며 브라우저 전체 시간 보장은 아니다.
- 리뷰에서 발견한 네이티브 배경 닫기 뒤 재선택 실패를 실제 UI로 재현·수정했다. 점·날씨·여행 POI·주변 feature는 소유 상태를 닫고, 경로 선택은 revision으로 늦은 이전 close가 새 선택을 지우지 않게 한다. 같은 경로 연속 클릭과 모바일 POI→경로 전환도 검증했다.
- popup 계층20에서 패널과 겹친 닫기를 일반 클릭했다. 초기844px·390px 맞춤은 수정 전에도 실제4좌표를 포함했으므로 resize 제품 코드를 바꾸지 않았다. 카탈로그는 현재 HTTP의 좌표 있는 정확 일치 행·native camera·실제4좌표·응답/본문 ID를 확인한다.
- 실제 검색 첫 행은 좌표가 있었다. null-first/wrong-name은 순수 helper 회귀로만 검증했다. 운영 접근·배포·테스트는 없고 소유한 시험 스택은 종료했다. 증거: docs/reviews/pinvi-669-674-map-detail-wsl-live.json.
- 다른 Code의 #671/#672(PR678)를 main에서 통합하며 해당 보안 구현을 보존했다. 최종 두 독립 리뷰·CI 후 일반 squash merge한다.

## 2026-11-04 (claude) — #643 수정 묶음 리뷰 보완 PR

## 2026-11-04 — #674 실제 클릭 재현·제한된 popup 상세 연결

- 실제 WSL worker/WebGL에서 첫 popup의 inline z-index2가 교통 패널z10 아래라 닫기 클릭이 막히는 것을 재현했다. 앱 전용 popup class의 계층만20으로 올린 뒤 겹친 닫기를 force/dispatch 없이 클릭했다.
- 실제4개 POI의 초기/390px 맞춤은 모두 포함됐다. 재현하지 못한 초기 맞춤 결함을 임의 수정하지 않고, 카탈로그 fixture를 좌표 있는 해당 Map 행으로 제한하며 API/native bbox를 실제4좌표와 비교한다.
- 기존 원시 popup 상세가 Map4초 지연 때3초 뒤에도 loading인 것을 재현했다. 동일한 detail-card 예산·취소·오류/부분 상태를 popup에 연결하며 modal과 동시 중복 조회하지 않는다. 새 빌드의 제한된 popup 검증은 진행 중이다.
- 검색·본문·팝업의 실제 feature ID를 회귀 단언에 연결했다. 웹 전체339·타입·lint(기존5경고)를 확인했다.

## 2026-11-04 — #669 병렬 보강·검색 선택 경계 구현

- 수정 전 동시 시작/빠른 두 번째 결과/취소 회귀3개와 잘못된 provider 응답3개 실패를 확인했다.
- 단일 전체 예산 안에서 TaskGroup으로 병렬 실행하며 완료 결과는 보존하고 요청 순서로 정렬한다. 선택 provider의 호출·JSON/collection·매칭 실패만 저하로 격리하고 취소는 전파한다.
- ASGI 취소의 중복 취소가 비동기 cleanup을 끊던 초기 구현을 TaskGroup으로 보완했다. API 관련20개와 mypy256을 통과했다.
- 검색어 변경 즉시 이전 결과를 제거·취소하고 취소를 무시하는 응답도 버린다. 좌표 없는 feature는 정본 상세로 연결하고 실행할 위치·상세가 없는 행은 비활성화한다. 검색 회귀8개·웹 타입·lint를 확인했다.
- 근처 교통 E2E는 현재 응답의 좌표 있는 정확 일치 결과를 고르고 실제 카메라 zoom/중심 완료를 기다린다. 모바일 맞춤·popup 가림 실제 UI는 진행 중이다.

## 2026-11-04 — #635 완료·#669/#674 지도 회귀 시작

- #635는 PR665(613a055)로 완료했다. 독립 리뷰2인·최종 CI16상태와 WSL API2765/12skip·웹333·실제 UI14흐름을 확인했다.
- 사용자 지시로 다른 Code가 담당하는671/672를 건너뛰고 중복 draft676을 닫았다. 로컬 미완 수정은 stash로 보관했으며 구현을 머지하지 않았다.
- 다음은669/674의 병렬 상세 보강과 지도 이동·모바일 맞춤·popup 가림 재현이다. 계획은 docs/execplan/issues-669-674-map-detail-regressions.md에 둔다.
- #643 최신 후속8개와650재오픈은 반영하되671/672는 외부 담당으로 추적한다. 운영 접근·배포·검증은 수행하지 않는다.

## 2026-11-04 — #635 실제 선·면 UI와 카탈로그 보강

- 최신 main8196e21을 통합했다. Map ad75031의 기존 계약·provenance를 보존하고 M05 pair를 재생성했다.
- 격리 WSL의 실제 Map/PostGIS→Pinvi HTTP→Chromium WebGL 14개 흐름을 통과했다. 배경 raster만 고정했고 제품 HTTP를 mock하지 않았다. 선·면·구멍 hit·null coord·목록 키보드·큰 bounds·공유 차단·390px 모바일 상세를 확인했다.
- 추적된 catalogue helper를 직접 실행했다. 목록 DOM을 남기고 native layer를 지우면 canvas 단언이 실패한다. 상세는 fallback 제목 대신 정확한 HTTP200·ID/kind·렌더된 본문을 검증한다.
- 웹 전체333·타입·lint(기존 경고5개)를 통과했다. API 전체2765 통과·12 제외와 공용 스키마23개를 확인했다. 최종 두 리뷰·CI·머지는 별도다.
- 운영 검증은 하지 않았다. 안전한 증거는 docs/reviews/pinvi-635-geometry-local-live.json에 둔다.

- #654~#662 리뷰 지적 수정 + live e2e 카탈로그(TRIP-043 휴지통 복원, 수정 이슈 test.fail 해제) 를 한 PR 로 묶었다.
- Map admin OpenAPI 재vendor 는 Map 리뷰 PR 머지 뒤 최종 Map SHA 로 같은 PR 에 넣는다(회전 preflight digest 일치).
- 다음: 배포 뒤 소유자가 live 카탈로그 전체를 실행한다. 남은 expected-fail 은 Map #1438~#1440 뿐이다.

## 2026-11-04 — Map #1447 병합·소비자 provenance 동기화

## 2026-11-04 — #635 지도 UI와 비동기·선택 경계 보완

- 탐색·소유자 여행 지도에 공통 경로·영역 토글/레이어/목록/상세 popup을 연결했다. 공유 지도에서는 비활성 정책을 유지한다.
- 늦은 응답·같은 범위 캐시·OFF/낮은 zoom/category/숨김 경계를 검증했다. 원래 coord와 모든 part/ring을 보존한다.
- 초기 독립 리뷰의 겹침 클릭 중복 선택, 큰 bounds focus 후 popup 소실, popup 롱프레스의 장소 추가 문제를 수정하고 회귀 테스트를 추가했다.
- WSL 웹 관련 43개와 타입·lint를 통과했다(lint 기존 경고 5개). 실제 HTTP/WebGL UI와 최종 2인 리뷰·CI는 아직 진행 전이다.

- Map #1447을 7ee94fb로 일반 병합했다. exact b778c097의 독립 리뷰 두 명과 최종 CI 전체를 확인했다. CI 단위/lint 3,643개·API 1,600개·Dagster 920개, PG 1,622개를 통과했다.
- 세 OpenAPI profile은 검토된 바이트와 동일하다. Pinvi의 service/admin 실행 revision을 실제 Map 병합 커밋으로 맞췄고 capability generation과 M05 기존 attestation/체크섬은 보존했다.
- 소비자 계약 318개 통과·조건부 9개 skip, 독립 설치 wheel의 packaged JSON·SHA·runtime revision·capability 대조를 통과했다.
- 이 커밋은 provenance/테스트 핀/문서만 바꾸며 제품은 679ca7a와 같다. 그 제품의 전체 WSL API 2,740개·웹 282개·실제 지연 UI 10항목 및 두 독립 리뷰를 완료했다.
- 최종 Docker 설치 검증·두 exact HEAD 리뷰·CI를 마친 뒤 #662를 병합하고 최신 #643/#1444를 갱신한다. 운영 접속·배포·검증은 하지 않는다.

- Map #1447을 7ee94fb로 일반 병합했다. exact b778c097의 독립 리뷰 두 명과 최종 CI 전체를 확인했다. CI 단위/lint 3,643개·API 1,600개·Dagster 920개, PG 1,622개를 통과했다.
- 세 OpenAPI profile은 검토된 바이트와 동일하다. Pinvi의 service/admin 실행 revision을 실제 Map 병합 커밋으로 맞췄고 capability generation과 M05 기존 attestation/체크섬은 보존했다.
- 소비자 계약 318개 통과·조건부 9개 skip, 독립 설치 wheel의 packaged JSON·SHA·runtime revision·capability 대조를 통과했다.
- 이 커밋은 provenance/테스트 핀/문서만 바꾸며 제품은 679ca7a와 같다. 그 제품의 전체 WSL API 2,740개·웹 282개·실제 지연 UI 10항목 및 두 독립 리뷰를 완료했다.
- 최종 Docker 설치 검증·두 exact HEAD 리뷰·CI를 마친 뒤 #662를 병합하고 최신 #643/#1444를 갱신한다. 운영 접속·배포·검증은 하지 않는다.

## 2026-11-04 — #635 HTTP 계약 구현 완료·지도 UI 진행

- 네 종류 geometry와 truncated를 보존하고 zoom14 이상 opt-in 요청을 전달한다. 수정 전 API6·웹6 실패를 확인했고 관련 API104·웹14·기반 계약33·mypy256을 통과했다.
- Map dd0238c의 immutable 계약/provenance를 동기화했고 service/user bytes 및 M05 envelope·조건부 키를 유지했다.
- 초안 #665에서 두 지도 레이어·선택·토글·stale 응답 경계·새 카탈로그를 이어 구현한다. 운영 접근 없음.

## 2026-11-04 — #635 경로·영역 지도 레이어 초안

- #643 본문·댓글과 Map #1444를 다시 읽었다. Map #1448(dd0238c) 및 SDK #20이 머지됐으며 Map 묶음은 완료됐다.
- 최신 main7479bbe의 새 live E2E 카탈로그 #664(346건)를 기준으로 작업한다. 완료된 #643 항목의 카탈로그 기대값도 실제 동작 근거에 맞춰 확인한다.
- 탐색·소유자 여행 지도에 경로/영역 토글을 추가하고 기존 vworld-map-web 선·면 컴포넌트로 LineString/MultiLineString/Polygon/MultiPolygon과 내부 구멍을 보존한다. 기존 팔레트·마커 톤은 유지한다.
- 원래 map zoom14 이상에서 별도 in-bounds geometry 조회를 사용한다. nullable coord는 유지하며 popup 클릭 위치와 장소 좌표를 구분한다. 숨긴 feature·공유 지도 정책·오래된 비동기 응답 경계를 검증한다.
- Map dd0238c의 OpenAPI/provenance를 동기화하고 geometry/truncated 계약을 HTTP→API→Zod→UI까지 전달한다. 검색·단건 상세에 없는 geometry 파라미터를 만들지 않는다.
- 초안 PR 먼저 작성하고 구현 단위로 원격 커밋한다. WSL 실제 API/UI·관련 회귀·전문 적대 리뷰 2인·최종 CI 후 일반 머지한다. prod 접근·배포·검증은 하지 않는다.

## 2026-11-04 — 상세 카드 최종 WSL 전체 검사·실제 클릭 시간 검증

- 제품 679ca7a의 WSL 전체 API 2,740개 통과·조건부 12개 skip(956.99초), 웹 전체 282개, workspace 타입 검사·API mypy 256파일·Ruff·포맷 481파일을 통과했다.
- 두 독립 전문 적대적 리뷰어가 exact 679ca7a에서 P0/P1/P2 없음으로 판정했고 해당 HEAD의 CI도 전체 통과했다.
- 실제 HTTP 지연 주입 UI 10항목을 통과했다. cold 상세 HTTP 2.651초, 상세보기 클릭→부분 카드 2.301초·오류 안내 2.849초였다. 행사 기간·장소·저하 안내 및 오류 화면을 직접 확인했다. 소유 Map 테스트 middleware의 응답 전 지연 외에는 정본 route·DB·인증·HTTP를 사용하며 응답 대체는 없다. 운영 수치가 아니다.
- 안전 결과는 docs/reviews/pinvi-663-detail-budget-local-live.json에 보존했고 모든 소유 서버·컨테이너를 종료했다.
- 이 기록에는 제품 소스 변경이 없다. Map 최종 PostgreSQL CI·병합 이후 provenance 핀과 설치 wheel/Docker·계약 검증·최종 두 리뷰/CI를 마치고 병합한다. 운영 접근·배포·검증은 하지 않는다.

## 2026-11-04 — #663 상세 카드 전체 대기 예산·초기 저하 표시

- 같은 상세 카드 경로인 #663을 기존 초안 #662에 묶었다. Map 상세·카탈로그·선택 보강이 2.5초 handler 대기 예산을 공유하며 정본 미확보는 기존 typed 503, 확보 뒤 선택 정보 지연은 받은 값을 보존한 부분 카드로 종료한다.
- 기존 degraded_providers에 category_labels를 사용하고 초기 모달·모든 kind에 공통 안내를 표시한다. 정상 카탈로그의 미지 코드와 카탈로그 실패를 구분하며 색상·wire shape는 유지한다.
- 사용자 취소를 삼키지 않고 공유 카탈로그 shield를 보존한다. API 호출 시작 시각을 request 수명에 귀속해 전송 실패·취소 시 tracker의 장기 dict 잔류를 없애며 DB 로그 저장 시간을 별도 기록한다.
- 수정 전 API 4개·UI 2개 실패를 확인했다. 수정 후 관련 API/로깅/카탈로그/상세 단위 53개·UI 9개를 통과했다. 실제 PG INSERT 잠금 대기 취소 후 세션·pool의 후속 호출 성공과 공유 cold 갱신의 다른 대기자 생존을 확인했다.
- 운영 8.5초의 직접 원인을 확정하지 않는다. 두 전문 적대적 재리뷰·전체 WSL 관련 검사·실제 UI·최종 CI 후 순차 병합한다. prod 접근·배포·검증은 하지 않는다.

## 2026-11-04 — 최신 #643 범위·실제 MCST 형식 UI 재검증

- #643 본문·댓글과 Map #1444를 다시 읽었다. 새 #663 상세 카드 3초 예산 초과를 후속 범위에 포함했다.
- Map 5fcb015 → Pinvi 5048156의 실제 HTTP·정상 앱 lifespan·Chromium UI 13항목을 통과했다. 실제 MCST 열·분류 tuple의 호텔·카페·펜션·박물관, 물리 업종이 빈 촬영지의 미분류와 공백이 다른 국가유산 우선 표시를 검증했다. 이름·주소·좌표는 fixture이며 원본 CSV는 커밋하지 않는다.
- 행사 기간·장소 모달 스크린샷을 직접 확인했고 모든 소유 서버·컨테이너를 종료했다. 배경 raster 타일만 고정했으며 제품 API mock·dependency override는 없다.
- 기존 제품 80593b4·정본 필드 투영은 바꾸지 않았다. Map 최종 하네스/전체 검사·CI 뒤 순차 병합하고 revision provenance를 갱신한다. 운영 검증은 Claude Code 담당이다.

## 2026-11-04 — 행사 정본 실제 연결 UI 검증 완료

- 관련 단위·HTTP API 41개를 WSL 테스트 DB에서 통과했다. CI에서 빠뜨린 포맷 적용 3개 파일을 보완하고 Python AST 동일성을 확인했다.
- Map 정본 15b75fe와 Pinvi 제품 80593b4의 정상 lifespan·실제 HTTP·별도 DB·Chromium으로 11항목을 통과했다. 배경 raster 타일만 고정했으며 제품 API mock·dependency override는 없다.
- 호텔/카페/마트/캠핑장/주차장 라벨, 행사 상세 모달 기간·장소, 격리 행 공개 검색 제외, 브라우저의 Pinvi API 경유를 확인했다. 안전한 결과는 `docs/reviews/pinvi-1439-event-local-live.json`에 보존한다. 생성한 서버·컨테이너는 모두 종료했다.
- 두 독립 전문 리뷰어는 제품 80593b4에서 P0/P1/P2 없음을 확인했다. Map 전체 PG·CI 후 병합과 소비자 revision provenance 갱신·최종 exact HEAD 리뷰/CI를 이어간다. 운영 배포·검증은 하지 않는다.

## 2026-11-04 — 행사 정본 상세 필드 회귀

- Map 정본 `starts_on/ends_on/venue_name`을 구 alias보다 먼저 선택한다. 기존 상세 카드 shape·색상·빈 값 처리와 구 snapshot fallback은 유지한다.
- 수정 전 canonical-only/구 alias 충돌 2개 단언 실패를 확인했다. 수정 후 관련 단위 35개·소스 mypy·Ruff를 통과했다.
- 초안 #662에서 HTTP 회귀와 실제 Map→Pinvi→Chromium 연결을 검증하고, Map #1447 병합 뒤 정본 revision 핀을 맞춘 후 두 리뷰·CI로 병합한다. 운영 검증은 Claude Code 담당이다.

## 2026-11-04 — #643 Map #1439 행사 정본 상세 필드 연결

- 최신 #643 본문·댓글과 연결된 Map #1444 범위를 다시 확인했다.
- Map 초안 #1447의 원천 분류·행사 정합성 변경과 함께 Pinvi가 정본 `starts_on`,
  `ends_on`, `venue_name`을 기존 상세 카드 필드에 투영한다. 사용자 표시·색상은 유지한다.
- 초안 PR을 먼저 만들고 실패 우선 회귀·실제 WSL 연결 UI 검증과 두 독립 전문 적대적 리뷰,
  CI 후 Map → Pinvi 순으로 병합한다. 운영 접속·배포·테스트는 Claude Code 최종 담당이다.

## 2026-11-04 — #642·Map #1440 날씨 품질 소비자

- 초안 #661에서 Map 부분별 source freshness를 내부 fact에 보존해 선택된 값만 카드에 집계하고 여행·공유·장소에 카드 범위 경고를 표시한다. 구 후보 목록은 selection_version=2로 해석 성공 후 재사용한다.
- 실패 우선 단위 10개 단언 실패와 web 배지 1개 실패를 확인했다. 보완 후 관련 단위 36개·web 10개, 실제 DB 관련 50개와 엄격 mypy 256파일을 통과했다. 이후 전체 backend 2,728개 통과·12개 조건부 생략, web 280개·전체 타입·정적 검사와 실제 연결 UI 8항목을 통과했다. 두 독립 1차 리뷰는 차단 없음이다. Map a69d188 병합 후 동일 wire bytes·release pin·과거 pair envelope를 대조했고 계약 274개·wheel·Docker 패키징을 통과했다. 최종 SHA 리뷰·CI를 진행한다.
- Map 기반 PR #1446부터 순서대로 병합한다. 운영 설정/배포/운영 검증은 하지 않으며 최종 운영 확인은 Claude Code 담당이다.

## 2026-11-04 (codex) — #643 관리자 읽기 연결 (#648/#651)

**작업**: 관리자 Feature 검색에 이름·주소·ID 범위를 명시하고 중복 검토를 ops 읽기 전용 경계로 연결한다.
오류·필터 대기 중 이전 후보·판정 UI와 거짓 0행 표시를 숨기며 재시도를 제공한다. 전체 상태는 다섯 상태를 명시한다.
판정은 현재 관리자 경로와 UUID 명령 키를 사용한다. 같은 관리자·후보·검증 입력의 재시도는 같은 키를 재생하고,
감사에는 명령 키를 남긴다. Map actor는 인증 principal에서 결정하며 deprecated reviewed_by는 보내지 않는다.
**검증**: 초기 WSL API 단위·관련 PG 1,924개(9개 건너뜀), 웹 279개·전체 타입·ruff/mypy 통과.
리뷰 보완 뒤 관련 API·PG 135개·Chromium 6개 통과. Map
[PR #1445](https://github.com/digitie/kor-travel-map/pull/1445)는 b8f88c5로 머지됐으며 전체 WSL PG 1,590개(조건부 14개 건너뜀)와 CI를 통과했다.
같은 머지 커밋의 full/service 원본 bytes·현재 런타임 핀·M05 pair 계약을 갱신했다.
소비 계약 108개 통과(운영 opt-in 1개 건너뜀), 최종 WSL API 단위·관련 PG 1,929개 통과(기존 조건부 9개 건너뜀).
실제 Chromium→PinVi API→Map API와 별도 테스트 DB로 로그인·한국어 검색·인증 오류/재시도·판정/재생 등 9개 흐름을 통과했다.
[로컬 연결 검증](reviews/pinvi-643-admin-local-live.json)은 WSL fixture 증거이며 운영 receipt가 아니다.
두 독립 리뷰어가 vendor 최종 소스의 차단 없음을 확인했다. CI가 찾은 wheel/Docker 지문의 누락 두 곳을 갱신하고
독립 설치 wheel과 Docker 이미지의 실제 패키지 파일·지문 일치를 WSL에서 통과했다. 최종 CI를 확인한다.
기존 운영 receipt와 Map의 pending rollout 상태는 완료로 승격하지 않는다.
**이전**: 관리자 제안 큐 PR #659(d6e0ddc) 머지. PinVi 19개 항목 완료.
**다음**: 이 묶음 머지 후 지도·날씨·알림·내보내기·주소 검색을 진행한다.
운영 배포·테스트는 사용자 지시대로 Claude Code가 담당한다.

## 2026-11-03 (codex) — #643 관리자 제안 큐 (#631/#632/#634)

**작업**: 폐기된 Map 변경 요청 큐 호출·메뉴를 정리하고 현재 직접 수정·감사 모델로 연결한다.
승인 dry-run은 외부 호출·상태 변경 없이 저장된 제안을 검증한다. 삭제는 처리 완료된 제안만 허용하며 감사 기록을 보존한다.
Map 검토 대기인 approved는 처리 완료로 간주하지 않는다. 비관리자 admin 접근의 404 은닉과 UI 안내는 #632 최종 결정대로 유지한다.
**검증**: 초기 전체 API 단위·관련 통합 1,929개 통과(9개 건너뜀). 리뷰 지적 두 건을 고친 뒤 관련 API/client 146개, WSL Chromium UI 25개, 웹 279개·schema 23개, 전체 타입·ruff·format·mypy 통과. 인증 실패 뒤 intent 보존과 A/B/C 요청 경합을 실제 PG로 재현했다. UI 타임아웃·응답 파싱 실패의 잠금/재열기와 종료 Feature 직접 링크도 보강했다. 두 독립 리뷰의 지적을 모두 보완했다. 로컬 입력 오류는 전송 전에 수정하게 유지하며 최종 SHA·CI를 확인한다. prod 검증은 Claude Code 담당이다.
**이전**: 일자·휴지통·셸 여섯 항목은 PR #657(5070f5c) 머지. #643의 PinVi 16개 항목 완료.
**다음**: 이 묶음 머지 뒤 Map 연계 관리자 검색·중복 검토와 데이터 항목을 진행한다.

## 2026-11-03 (codex) — #643 일자·휴지통·앱 셸 (#633/#640/#645/#646/#647/#649)

**작업**: 휴지통 복원, 일자 메모·날짜·시각, 로그아웃·본문 이동을 연결한다.
**변경**: 소유자 휴지통 목록과 초안 복원, 파일·공유 설정 보존 및 업로더별 저장 한도 검증을 추가한다.
복원은 기존 공개 범위와 유효한 공유 링크를 유지하는 가정을 고지했다. 사용자의 추가 선호가 오면 반영한다.
복원·업로드는 여행→정렬된 사용자 잠금 순서로 사용자 총량을 직렬화하며 실패 시 휴지통 상태를 롤백한다.
일자 메모는 소유·공유 뷰에 표시하고 KST 24시간 표시를 통일한다. 날짜 중복은 파생 날짜·override 제거·동시 수정 및 POI 자동 생성까지 검사한다.
프로필·설정에서 로그아웃하고 앱·공개 화면의 본문 건너뛰기를 제공한다.
**검증**: WSL API 단위·관련 PostGIS 1,953개 통과(9개 건너뜀), 웹 전체 279개·도메인 138개, 전체 워크스페이스 타입 검사와 production build 통과. 독립 적대적 리뷰 2인의 기존 지적을 모두 반영하고 최종 소스 차단 없음을 확인했다. CI에서 드러난 메모 필드 및 계산 날짜 테스트 fixture 누락도 보완한다.
**이전**: POI 보존·정렬·이동은 PR #656(b9dce76)으로 머지했고 #643의 10개 항목을 완료 처리했다.
**다음**: 이 묶음의 WSL 검증·리뷰·CI 후 머지하고 관리자·검색과 Map 데이터 항목을 진행한다. prod 검증은 Claude Code 담당이다.

## 2026-11-03 (codex) — #643 POI 보존·편집 묶음 (#629/#630/#639/#652)

**작업**: 삭제 부모의 첨부 노출·쿼터를 정합하고 POI 출처·일자 이동·순서 변경을 보강한다.
**변경**: 활성 부모 필터를 사용자 파일 목록·다운로드·쿼터에 공통 적용한다. 첨부 메타데이터·RustFS 객체는 보존하여 여행 복원 시 다시 집계한다.
수동 입력은 서버와 다이얼로그에서 manual 출처를 채운다. 기존 NULL 행은 원천 근거 없는 운영 일괄 보정을 하지 않고 보존한다.
POI를 기존 일자의 끝으로 이동하며 동일 ID·메모·비용·첨부를 유지하고 일출/일몰을 새 날짜로 재계산한다.
재정렬은 잠금과 트랜잭션 내 두 단계 순위 갱신으로 중간 UNIQUE 충돌을 없애고 DB 오류 원문은 고정 안내로 대체한다.
리뷰에서 발견한 viewer 쓰기 및 이동·일자 삭제 경합도 쓰기 가드·공통 여행 잠금으로 보강한다.
**검증**: WSL API 전체 단위+관련 PostGIS 1,935개 통과(9개 건너뜀), 추가 실제 UNIQUE 롤백 포함 보존·권한·삭제 경합 6개, 이동·충돌 UI 3개 통과. Web·모바일 타입 검사, backend 전체 ruff/format/mypy, 웹 전체 테스트·빌드 통과. 두 독립 적대적 리뷰의 차단을 반영하고 최종 SHA를 확인한다.
**이전**: #624는 PR #654(688004c), #625–#628/#644는 PR #655(d607a55)로 머지하고 #643 체크박스를 갱신했다.
**다음**: 이 묶음의 최종 검증·리뷰·CI 후 머지. 이어 일자 날짜·메모·시각·휴지통 복원을 처리한다. prod 배포·테스트는 Claude Code 담당이다.

## 2026-11-03 (codex) — #643 공유·댓글 묶음 (#625–#628, #644)

**작업**: 공유 권한을 실제 댓글·여행 정보 편집에 적용하고, 댓글 갱신·소유자 삭제·만료 검증·로그인 복귀를 연결한다.
**변경**: 공유 쓰기는 로그인 사용자와 유효한 해당 여행 토큰을 함께 요구한다. 영구 동반자 권한은 부여하지 않는다.
공유 편집 UI는 제목·설명·지역을 제공하며 공유 발급·여행 공개 범위 등 관리 필드는 수정할 수 없다.
**검증**: WSL PostGIS 권한·만료 및 여행 API 36개, 백엔드 단위 1,884개(9개 건너뜀), 공용 도메인 138개, 프론트 전체·빌드 통과. 추가 보안·경합·초안 회귀 20개 통과. 독립 적대적 리뷰의 URL 정규화·늦은 댓글 응답·편집 충돌 복구·로그인 초안 보존 지적을 반영하고 재검토한다.
#624는 PR #654로 머지(688004c)했고 WSL API 단위 1,884개·PostGIS 29개 및 전체 린트·타입 검사를 통과했다.
**다음**: 공유 묶음의 WSL 검증·리뷰·CI 뒤 머지. 이후 POI·일정·관리자·Map 항목을 관련 범위로 묶어 순차 처리한다.
#633은 휴지통 복원으로 구현한다. prod 검증은 Claude Code가 최종 수행한다.

## 2026-11-03 (codex) — #643 순차 개선: #624 여행 날짜 PATCH 검증

**작업**: 부분 수정 날짜를 저장된 여행 기간과 병합하여 생성과 같은 날짜 쌍·순서 검증을 적용한다.
**변경**: 잘못된 기간은 다른 필드·버전 변경 전에 거부하고 API는 날짜 안내와 422를 반환한다.
날짜 null은 기존 PATCH 동작대로 무시하고 버전 충돌은 409를 유지한다. 역전·편도 입력·같은 날·미정 기간 회귀를 PostGIS 통합 테스트로 확인한다.
**검증**: WSL 테스트 및 독립 적대적 리뷰 2인 후 머지한다. prod 배포·테스트는 사용자 지시에 따라 Claude Code가 최종 수행한다.
**다음**: #624 머지 후 #625를 진행한다. #643의 나머지 항목과 Map #1438~#1440도 항목별로 순차 처리한다.

## 2026-11-02 (claude) — prod live e2e 결함 수정 #611–#615

- 바뀐 것: Map·weather additive 필드 허용(#611), 웹 세션 401 자동 갱신(#612), trip 지도 첫 마커·교통 패널 겹침·maplibre worker(#613),
  검색·상세 카테고리 이름·geo v2 주소·검색 예산·상세 카드 필드(#614), 장소 검색 지역 편향·일출 안내(#615). 상세는 [journal](journal.md).
- 다음 한 작업: #611–#614는 Map 644941ed + PinVi 78e86ee3 pair 회전으로 배포 중, #615는 `PINVI_KOR_TRAVEL_MAP_WEATHER_ENABLED`를 켜는 다음
  회전에 실린다. 켜진 뒤 같은 trip으로 날씨 패널(단기 D+3·중기 D+4~6)을 다시 확인하고 테스트 trip을 지운다. #616(envelope 정확-집합 3곳).

## 2026-10-28 (claude) — API Python 의존성 uv.lock 전용 설치 (브랜치 `ci/uv-locked`)

- 바뀐 것: `api.yml`이 `uv sync --locked --extra dev`(uv 0.11.21)로, API 이미지가 ETL과 같은 `uv export --locked` → `pip --no-deps` 경로로 설치한다.
  `apps/api/uv.lock`은 배포 컨테이너 수준으로 한 번 `uv lock --upgrade`했다. 주간 `uv-lock-refresh` workflow가 갱신 브랜치를 민다(PR은 사람이).
- 다음 한 작업: 머지 뒤 첫 주간 갱신 브랜치를 PR로 열어 CI로 확인. 운영 이미지는 다음 핀 회전에서 같은 버전으로 다시 빌드된다(배포는 이 작업 범위 밖).

## 2026-10-27 (claude) — Common 최신 main 채택 (브랜치 `chore/common-latest-pinvi`, PR #606)

- 바뀐 것: API·ETL Common Python 핀 → `c289b4624c8640eb918cc915803e72ae754e58fb`(두 uv.lock은 그 source만), Web `@kor-travel/ui` dev.6 → 정규 dev.9
  (SHA256 `b738d882…`, N150 pack 재현 일치), 미사용 dev.4·5·6 tarball 제거. 앱 코드 변경 없음, Admin 로그인은 hydration 전 잠깐 비활성.
  변경점·미채택 opt-in 기능은 [채택 판단](runbooks/common-dagster.md#common-최신-main-채택-2026-10-27), 산출물 출처는 [PROVENANCE](../apps/web/vendor/kor-travel-common-PROVENANCE.md).
- 다음 한 작업: PR #606 CI·적대 리뷰 뒤 머지. 운영 반영은 다음 PinVi 핀 회전(chain)에서 하며 이 PR은 배포하지 않는다.
  다중 job 재시도 센서(`infrastructure_retry_sensor_for_jobs`) 채택은 Common 가이드의 센서 전이 절차와 Admin 정적 sensor 목록 변경을 묶는 별도 작업이다.
- CI: `ubuntu-latest`가 26.04(PostgreSQL 18 클라이언트)로 바뀌어 restore-hotswap 통합 테스트가 PG16 서버에서 결정적으로 실패했다. `integration-test`만
  `ubuntu-24.04`로 고정했고([패턴 G](agent-failure-patterns.md#10-패턴-g--ci-runner-이미지-교체로-postgresql-클라이언트-major가-서버보다-앞섬)),
  운영 API 이미지의 같은 종류 불일치(`pg_restore` 17.11 ↔ PG 16.9)로 운영 restore도 실패할 것으로 보여 **T-382(P1)** 로 남기고
  backup-restore 런북에 경고를 달았다. 다음 작업 후보로 T-382를 먼저 본다.

## 2026-10-26 — Geo 가이드 머지·원 draft 종결 정산

PR #604를 두 문서 리뷰·정확 head Aggregate docs-path gate 뒤 e13d95c9로 일반 머지했다.
원 #588은 별도 두 독립 흡수 검토 후 닫았고 원 b711ac8a 브랜치를 보존했다.
완료된 활성 한 줄을 [완료 기록](tasks-done.md)으로 옮기며 아래 이전 체크포인트는 원문으로 남긴다.
이 정산은 문서 네 파일만 다룬다. 가이드·제품·운영 자격·Weather 활성화는 변경하지 않으며 제품 테스트·빌드를 실행하지 않는다.
다음은 이 정산의 두 문서 리뷰와 Aggregate docs-path gate 뒤 일반 머지다.

## 2026-10-26 — Geo 전용 키 가이드의 현재 구현 정합

**작업**: 원 draft #588은 main62e2의 가이드에 흡수되지 않아 원 브랜치를 보존하고 별도 문서 작업으로 이어간다.
**변경**: ADR-075의 전용 Geo `SecretStr`/VWorld fallback 금지·실제 factory/lifespan/DI·503 오류를 정합했다.
PinVi의 실제 `key` query와 Geo 서버의 지원 header/별도 관리자 인증을 구분하고 미지원 ENABLED 예시를 제거했다.
**검증**: PinVi62e2와 Geo5dec2981 고정 소스·상대 링크·문서 범위/비밀 스캔을 확인한다. 제품 테스트·빌드·PG/브라우저는 실행하지 않는다.
**다음**: 두 독립 문서 리뷰와 기존 Aggregate docs-path gate 뒤 일반 머지한다. 그 뒤 #588 흡수 증명/두 리뷰 후 닫으며 원 브랜치는 보존한다.
키 발급/주입·운영 설정·Weather 활성화는 변경하지 않는다.

## 2026-10-26 — 관리자 Feature 읽기 배포·공개 인수·일정 복원 정산

PR #602의8f1b998f와 Map5f3506a를 공식2단계로 배포했고 Map430·PinVi0102·7 healthy를
새 readback했다. 새 양쪽 백업·격리 복원 리허설 verified와 Map의 비차단 catalog drift 경고는
별개로 보존한다. 후보 HTTP6단계와 구분하여 최종 공개 TLS R7의 Map7+PinVi6을 통과했다.
PinVi 로그인·로그아웃은 각1회·보호401, 실제 tile21·오류0·목록4/상세2와 같은 source lineage를
확인했고 이번 두 세션의 미철회 가능성False·소유 브라우저/profile 제거·원 env/runtime 불변이다.

원 공개3 FAIL과 R4의 미확정 세션은 영구 보존하며 후속 성공으로 합산·대체하지 않는다.
원 일정은47/RUNNING38→최종51/RUNNING37·STOPPED14로 복원했고 새 항목은 모두OFF다.
퇴역한 highway incidents ten-minute schedule은 되살리지 않았다. 전용 읽기 자격 분리와
PinViWeatherOFF는 유지한다. 현재 읽기 연동 task만 종결하며 수집·운영 opt-in은 추가하지 않는다.
[세대·캐시 예외·한계](map-admin-feature-read.md). 물리 두writer/Rest 영속/전체1commit은 별도다.

## 2026-10-25 — 관리자 Feature 읽기 코드 CI 수용

정확bbf3 코드의 API7/Web3 총10 CI SUCCESS를 확인했다(SKIP3은 제외). formatter·계약 hash delta도 Root/T 검토를 마쳤다. 후속 문서만 정산하며 실제 새pair/UI·provision·머지·배포는 계속 대기한다. [검증 세대](map-admin-feature-read.md).

## 2026-10-25 — 관리자 Feature 읽기 계약·검증 정산

Map8555 스펙을 exact bytes로 재vendor하고 빈 env P2를 정정했다. 고정6715의 API unit 전체1809 PASS/9 SKIP, 관련121 PASS다. 원17/174 및 CI 포맷·구 provenance hash 실패를 보존했다. 제품 두 FULL 승계와 문서/CI·Map P2·Manager557·실제 pair/UI/provision은 구분한다. [현재 범위](map-admin-feature-read.md).

## 2026-10-25 — 관리자 Feature 전용 읽기 자격 초기 기록

관리자 목록·상세만 Map의 전용 service GET과 별도 `SecretStr` token을 사용하도록 변경했다. 일반 service/admin proxy/ops fallback 없이, 자격 오류는 안전한503으로 분리한다. 초기 d3c5의 신규17개와 기존 회귀 포함174개 통과를 확인했다(빈 env P2와 재vendor 이전 결과). Map 스펙 재vendor·두 리뷰·CI·실제 UI·운영 적용은 아직 미완이다. [경계와 검증](map-admin-feature-read.md).

## 2026-10-25 (claude) — 가격 추이 `product_code`·`limit=1000` (브랜치 `fix/price-history-limit-product`)

- 다음 한 작업: PR CI green → 리뷰·머지(머지·배포는 소유자) → 다음 PinVi 핀 회전으로 배포(OpenAPI 재vendor 불필요 — #599 스냅샷 그대로).
- 바뀐 것: API 가격 추이 upstream query(`product_code`·`limit=1000`), web 일시 장애 문구. 공개 응답 셰입 불변.

## 2026-10-24 (claude) — weather 읽기를 Map service REST로 (T-381, ADR-077, 브랜치 `feat/weather-via-map-rest`)

- 다음 한 작업: draft PR CI green → 리뷰·머지(머지·배포는 소유자). 운영에서 켜려면 ① Map `weather_state_*` job·schedule 7개 활성화와
  `GET /v1/service/weather/status` 일곱 데이터셋 `loaded` 확인 ② Manager pinvi-api 블록에
  `PINVI_KOR_TRAVEL_MAP_WEATHER_ENABLED: ${PINVI_KOR_TRAVEL_MAP_WEATHER_ENABLED:-false}`와 선택 조정값 `..._WEATHER_TIMEOUT_SECONDS:-3`·
  `..._WEATHER_CONNECT_TIMEOUT_SECONDS:-1`·`..._WEATHER_REQUEST_BUDGET_SECONDS:-5`(+ `.env.example`, `backend/tests/test_docker_service_config.py`
  의 transport 단언 옆) — Map service token은 이미 배선돼 있다 ③ 플래그 on(`kor-travel-weather.md` §9.4).
- 바뀐 것: API만(web·mobile 변경 없음, 공개 응답 셰입 불변). 플래그 off면 Map weather 표면을 부르지 않는다.

## 2026-10-24 (claude) — Map 계약 재vendor 4: e0131ec1 (브랜치 `chore/revendor-map-e0131ec1`)

- 다음 한 작업: draft PR CI green → 리뷰·머지(머지·배포는 소유자) → Manager pair를 Map `e0131ec1` + 이 PR 머지 commit으로 회전
  (preflight가 digest를 대조). 그 뒤 weather를 Map `/v1/service/weather/*`로 전환하는 PR(별도).
- 바뀐 것: Map service·admin 스냅샷과 그 핀 전부, 가격 추이 이유 enum 4개 추가, transport fixture·계약 테스트. API 동작 변화 없음.

## 2026-10-24 — 여섯 프로젝트 npm 보안·버전 정합

- 현재 상태: npm 보안·공통 버전 소스 정합 및 WSL 검증 완료. [버전과 예외](npm-security-alignment-2026-10-24.md). 최종 CI·UI·머지 상태의 정본은 [PR](https://github.com/digitie/pinvi/pull/598)이다.
- 다음 한 작업: 운영 반영을 요청받으면 Manager 정본과 현재 배포 런북에 따라 릴리스를 적용한다. 소스 머지와 운영 배포는 구분한다.

## 2026-10-24 (claude) — `shell-quote` override 보안 수정 (브랜치 `fix/shell-quote-override`)

- 다음 한 작업: draft PR CI green → 리뷰·머지(머지·배포는 소유자). #596(next bump)과 `package-lock.json`·docs가 겹치므로
  나중에 머지되는 쪽을 리베이스하고 lock을 재생성한다.

## 2026-10-24 (claude) — web `next` 16.4.3 보안 bump (브랜치 `fix/next-16-4-security`)

- 다음 한 작업: draft PR CI green → 리뷰·머지(머지·배포는 소유자) → 다음 PinVi 핀 회전으로 배포.
- 바뀐 것: `apps/web/package.json`(`next`·`eslint-config-next` 16.4.3), `package-lock.json`(Next family + sharp 0.35.5). 코드·설정 변화 없음.
- 남은 것: `npm audit --omit=dev` 기존 19건(`shell-quote` critical·expo 체인 등)은 별도 작업.

## 2026-10-23 (claude) — 지도 교통 정보 레이어 (T-380, ADR-076, 브랜치 `feat/map-transport-integration`)

- 다음 한 작업: PR CI green → 리뷰·머지(머지·배포는 소유자). 운영 활성화는 Manager PR(pinvi-api에
  `PINVI_KOR_TRAVEL_MAP_SERVICE_TOKEN: ${KOR_TRAVEL_MAP_API_SERVICE_TOKEN:-}` + `PINVI_KOR_TRAVEL_MAP_TRANSPORT_ENABLED`) 뒤 플래그 on →
  로그인 후 `GET /transport/status`로 레이어별 `reason` 확인(execplan §4 순서). 주유소는 Map에서 아직 `NOT_LOADED`(transport fuel export 503).
- 바뀐 것: API `/transport/*`, packages(schemas·api-client·domain), web(탐색·여행 상세 지도), mobile(지도), 문서 ADR-076·`docs/api/transport.md`.

## 2026-10-20 (claude) — Admin ETL 정적 schedule·sensor 목록을 정의에 묶음 (T-377, 브랜치 `fix/t377-admin-etl-schedules-from-definitions`)

- 다음 한 작업: draft PR CI green → coordinator 리뷰·머지(머지 뒤 T-377을 `tasks-done.md`로). T-379 PR과 `docs/` 세 파일이 겹치므로 나중에
  머지되는 쪽을 리베이스한다.
- 바뀐 것: `apps/api/app/services/admin_etl.py`의 `PINVI_ETL_SCHEDULES` 5 → 7, `PINVI_ETL_SENSORS` 0 → 6, ETL 테스트
  `apps/etl/tests/test_admin_etl_definition_lists.py`(정의와 집합 비교). 응답 스키마·API 변화 없음.
- 리뷰 반영(#591): 같은 payload의 정적 `assets` 5 → 7·`jobs` 6 → 8도 같은 테스트 방식(asset key·group, job 이름·asset key 대조; description·trigger 미대조)으로 묶었다. e2e mock의 KASI schedule 이름도 맞췄다.

## 2026-10-20 (claude) — weather host 회로 (T-379, 브랜치 `feat/t379-weather-host-breaker`)

- 다음 한 작업: draft PR CI green → coordinator 리뷰·머지 → 다음 chain에서 배포(머지 뒤 T-379를 `tasks-done.md`로).
- 바뀐 것: `apps/api/app/clients/kor_travel_weather.py`(connect 단계 실패 전용 host 회로 + `KorTravelWeatherConnectFailed`),
  단위 7건 신규, SYN-drop 통합 테스트 기대 view 수 3~6 → 3, `kor-travel-weather.md` §8.3. 설정·env·API 변화 없음.
- 동작: 연결 거부·SYN drop 전면 장애에서 view 3개째에 모든 엔드포인트가 함께 막힌다. read timeout·5xx는 종전처럼 엔드포인트별.

## 2026-10-17 (claude) — weather 회로차단 엔드포인트별 집계 (T-378, 브랜치 `fix/t-378-weather-breaker-per-endpoint`)

- 다음 한 작업: draft PR CI green → coordinator 리뷰·머지 → 다음 chain에서 배포.
- 바뀐 것: `apps/api/app/clients/kor_travel_weather.py`(성공 관측·실패 집계·회로 모두 엔드포인트별), 단위 테스트 3건 + 기존 1건
  수정, 통합 테스트 1건 재작성, `kor-travel-weather.md` §8.3. 설정·env·API 변화 없음.
- 대가(문서화): 예산(≈9.9 s)보다 느린 forecast는 실패로 집계된다(3 view 연속이면 forecast 회로만 30 s open).

## 2026-10-15 (claude) — Track 2 weather: connect 분리·resolver 투영·회로차단 + 설정 정리 + e2e upstream 호스트 (T-373·T-374·T-375, 브랜치 `feat/track2-weather-odroid`)

현실이 계획을 앞질렀다: `kor-travel-weather`는 이미 odroid `192.168.1.13:12201`(포트도 14101 → 12201, 소유자 통일)로
옮겼고, Manager #476이 `PINVI_KOR_TRAVEL_WEATHER_BASE_URL`을 ETL·pinvi-api 두 블록에, geo base URL·키를 pinvi-api에
주입한다. 핀 PinVi `44d8ecc8` 배포가 D1/D2를 통과했다. 그 배포에는 T-374가 없어 odroid 전원·링크 장애 시 캐시 미스
trip view·단건 카드가 ≈30.6 s 뒤 500이 되는 경로가 운영에 열려 있다 — 이 PR이 닫는다. ADR-074는 "부분 구현"으로
사실만 갱신했고(본문 보존), `kor-travel-weather.md` §8에 현황 블록을 붙였다. 같은 PR에서 `tasks.md` ID 중복을 정리했다
(admin-etl 쪽 T-373 → T-376, T-374 → T-377 — weather 항목이 #580에서 먼저 받은 번호라 나중 것(#581)을 옮겼다).

- 다음 한 작업: draft PR 리뷰(적대 리뷰 2인)·CI green 뒤 머지 → PinVi 핀 회전으로 배포 → §8.2-2 게이트(trip view
  card `found` ≥ 1, odroid access log peer `.14`)와 §8.2-3 전원 off drill(n150에서 `.13:12201`행 SYN drop nft 규칙이
  덜 파괴적) 기록.
- 소유자 결정 대기: ADR-074 열린 결정 2의 geo client connect 분리(이 PR은 weather만), 회로 기본값(3회·30 s) 유지 여부.
- live e2e: T-375는 `PINVI_LIVE_WEATHER_TRIP_VIEW_E2E=1` 별도 run에서만 도는 sub-test라 이 PR에서 live로 돌리지 않았다
  (runbook `live-mutating-e2e.md` "T-363/T-365 weather 호출 모양 게이트 단건"에 n150 값 `192.168.1.13`·`12201` 반영).
  **격리 13801/13805 stack이 필요하다**(feature cache·rate limit off·Map/weather proxy·Map service token·Map DB fixture
  ID·live 자격증명 — runbook "Feature resolution 단건") — 배포된 운영 stack에 대고 돌리지 않는다. runner env 허용 목록에는
  weather 변수 4개를 넣었다.

## 2026-10-13 (claude) — Track 2: `kor-travel-weather` odroid 전환 대응 문서 (ADR-074 proposed, 브랜치 `docs/weather-on-odroid-api-runtime`)

`kor-travel-weather`가 odroid(192.168.1.13, 포트·이름 동일)로 옮기는 Track 2에서 Pinvi는 소비자로서만 영향받는다.
ADR-074(proposed)와 `docs/integrations/kor-travel-weather.md` §8에 호출 경로 둘(ETL = Manager compose 리터럴, pinvi-api =
코드 기본 `localhost:14101` — Manager `pinvi-api` 블록에 변수 없음), 값의 정본(Manager registry `hosts:`+`host:` → 파생 compose
기본값; root `.env` 불일치의 validate 거부는 Manager T-MGR-01c **예정·미구현**; Pinvi에 리터럴 금지), 전환 게이트(n150 weather-api stop 상태에서 ETL 가드 1 run + trip view card `found` ≥ 1 + odroid access log peer
`.14`; live 수용은 odroid **전원 off** drill — weather-api stop은 RST라 검사 아님), 장애 의미 변화(RST → 타임아웃; location 캐시 적중이면 trip view ≈10 s 뒤 `unavailable`·단건 ≈30.6 s 뒤 빈 카드,
캐시 미스면 resolver가 예산 밖이라 POI당 ≈30.6 s 뒤 **500** — T-374가 투영으로 고친다, 그래서 T-374는 플립 **전에** 선행)를 적었다. 문서만 바꿨고 코드·
`.env.example`은 T-373·T-374로 백로그에 올렸다. 설계에 없던 공백 둘: Pinvi → geo base URL도 pinvi-api 블록에 주입되지 않는다
(ADR-074 열린 결정 1); live-mutating e2e weather 프록시의 upstream 호스트가 `127.0.0.1` 리터럴이라 플립 뒤 ECONNREFUSED(T-375).
ADR 포인터(`agent-guide.md`·`CLAUDE.md`)를 074/다음 075로 동기화했다. 상세는 `docs/journal.md`.

- 다음 한 작업: doc-only PR을 열어 머지(파일 목록 확인, CI 대기 없음). 그 뒤 Pinvi 쪽은 **T-374(connect 분리 + resolver 투영 +
  회로차단; 의존 없음, 수용은 mock) 머지·배포** → Manager T-MGR-01c(pinvi-api 블록 weather 변수 — geo 변수 포함 여부는 소유자
  결정) → weather 플립 PR → odroid `ensure weather` → n150 `ensure pinvi` 게이트(§8.2-2) → 전원 off drill(§8.2-3). 설계 §13
  "(PNV) → OPS". T-373(`.env.example`·`runbooks/etl.md` 주석)·T-375는 선행 조건 없음.
- 소유자 결정 대기: ADR-074 열린 결정 1(geo base URL 주입을 T-MGR-01c에 포함), 2(회로차단 기본값 3회·30 s 변경 여부, geo
  client 포함), 3(weather 장애 알람은 Manager federate에 맡김).
- 선행 권장(이 PR 범위 밖): `docs/decisions.md`가 약 263 KB다 — 읽기 도구·검토 부담을 줄이기 위해 다음 ADR(075)을 쓰기 전에 Manager와 같은 모양으로 ADR-001~040을 `docs/decisions-archive-01.md`로 분리하고 상단에 인덱스를
  둔다(doc-only). `journal.md`(약 0.93 MB)·`resume.md`(약 0.47 MB)도 2026-07 이전 분리 대상.

## 2026-10-13 (claude) — `/admin/etl/summary` 상시 degraded 수정: tick 조회 창 (브랜치 `fix/admin-etl-dagster-ticks-window`, T-376 — 구 T-373, 2026-10-15 ID 중복 정리로 재번호)

C6c `pinvi_etl_summary` 스모크가 서던 원인은 공유 `job_ticks`(404k행) 위의 무경계 `ticks(limit: 3)` 조회가
webserver statement timeout(15초)과 PinVi probe timeout(2초)을 넘긴 것이다. 두 `ticks` 선택에 `afterTimestamp`
창(schedule 2일·sensor 1시간, ETL 정의에 테스트로 결박)을 싣고, 시간 초과를 "시간 초과"/"전체 예산 초과"로
이름 붙였으며, 첫 시도가 시간 초과면 남은 예산(10초)으로 한 번 재시도한다. n150 warm 0.12–0.19초(이전
15–37초/500), cold + iowait 61–65 %에서는 첫 호출 7.96초. 상세는 `docs/journal.md`.

- 다음 한 작업: 커밋·푸시는 됐고 PR은 머지 직전에만 연다(CI green 후 squash 머지, 소유자 지시 시).
  **이 PR만으로 pair를 회전·재구축하지 않는다** — C6c는 같은 루프의 `pinvi_provider_sync`(`/admin/provider-sync`
  502 `FEATURE_SERVICE_BAD_GATEWAY`, Map dataset grid 투영 `provider_sync.py:74-84`)에서 선다. 순서:
  1. 502는 형제 브랜치 `fix/ops-grid-refresh-policy-provider-dataset-id`(worktree `pinvi-fix-2`, PinVi 투영
     `kor_travel_map_ops_projection.py`)가 고친다 — Map 변경·재vendor 없음. 둘 다 머지한 PinVi sha 하나를 쓴다.
     `kor_travel_map.dagster_status=unavailable`은 Map `c4d17343` `dagster_query_service.py:56,73`의 같은 무경계
     `ticks(limit: 3, statuses: [...])`가 원인으로 보인다 — Map 측 창 수정은 `openapi.json`을 건드리지 않으므로
     PinVi 재vendor 없이 Map sha만 바뀐다(C6c 검증기는 Map Dagster 상태를 요구하지 않으니 pair 회전을 막지는 않는다).
  2. Manager `_retry_safe_smoke_get`의 not-ready 판정을 200/`pinvi.status != ok`(repository 조회 실패·시간 초과
     메시지)까지 180초 readiness 예산 안에서 넓힌다 — t1013d에서 location이 LOADED → ERROR → LOADED로 흔들린
     03:13:39–03:14:44 사이에 스모크가 들어갔고, cold cache 첫 호출(7.96초/16.3초 실측)도 같은 모양으로 떨어진다.
     `~/install-mgr.sh <sha>` → rebind.
  3. 그 뒤 pair 하나를 회전해 재구축 한 번 — C6c 세 검사(`pinvi_etl_summary`·`pinvi_provider_sync`·나머지)가
     모두 green이어야 수용이고, 이 PR의 몫은 그 중 `pinvi_etl_summary`의 `pinvi.status=ok`·정수 count다.
     회전 전에 n150에서 재시도 경로(첫 시도 2초 → 남은 예산 재시도)를 **부하가 있는 cold 상태에서 세 번 이상**
     읽기 전용으로 측정한다(`docker exec pinvi-api-latest python -`, 운영 상수 그대로). 재시도가 cold에서도 10초
     안에 못 들면 2번(Manager 판정)이 필수가 된다. 커밋 시점 측정: 08:16Z(swap 4.3 GB 사용, iowait 55–69 %) 첫 시도의 2초 ReadTimeout이 호스트 정지로 10초 예산이 다 지난 뒤에야 올라와 재시도 예산이 0이었다(운영 코드의 `remaining <= 0` 가드가 그대로 "시간 초과"로 보고하는 경우) — 즉 cold + 정지 상태에서 재시도가 구해 주는 것은 아직 실측되지 않았고, 2번이 필수일 가능성이 높다. 08:17:49Z(load 11.2, iowait 33 %, warm) server_info 0.04초 + 새 문서 0.282/0.128/0.103초, 모두 200·errors 없음·sensor tick 18건.

## 2026-10-13 (claude) — `/admin/provider-sync` 502 수정 (브랜치 `fix/ops-grid-refresh-policy-provider-dataset-id`)

Map #1312 migration 405가 첫 refresh policy 행을 심자 PinVi `_RefreshPolicy`(`extra="forbid"`)가 Map #966(`9bbb74d99`,
2026-08-11, ADR-088)이 required로 추가한 `provider_dataset_id`를 거부해 grid 75행 전체가 502였고 Manager C6c 스모크가
빨갰다 — 모델은 #387 시점 Map과 같았고 그 뒤 재vendor(#443/#574/#579)가 모델을 따라가지 않은 것이다(게이트가 producer
방향만 검사). 필드를 스냅샷대로 추가하고(optional·nullable provider/dataset_key 포함), 계약 오류를 만들어지는 자리에서
loc·규칙 문구와 함께 로그하며, 소비 스키마 34쌍의 property/enum/nullability 반대 방향 게이트와 prod 실응답 픽스처
(provider-sync·etl summary)를 넣었다. Map 변경·재vendor 없음. 상세는 `docs/journal.md`.

- 다음 한 작업(의존 순서 — 적대 리뷰 B HIGH1 반영):
  1. 이 브랜치 CI green → squash 머지(소유자 지시 시). CI unit job이 빨가면 main의 기지 환경 실패 4건
     (`test_api_image_provenance`·`test_backup_service` hotswap·`test_m05_legacy_rebaseline_receipt`·
     `test_m05_restore_drill`)과 대조한다.
  2. 머지 sha의 prod 효과는 **chain17 없이** 확인한다 — 격리 스택(live301 레시피) 또는 수동
     `curl 127.0.0.1:12801/admin/provider-sync`(로그인 쿠키) 200·total=75.
  3. 과제 1(`/admin/etl/summary` pinvi.status=degraded, "Dagster live query 연결 실패", 카운트 None이 200으로 와서
     Manager `_validate_pinvi_etl_summary`가 거부 — 재시도 없음)을 PinVi에서 고친다. **그 전의 chain17 pair 재구축은
     known-red**: 설치된 Manager ba35401a 스모크는 etl_summary → provider-sync 순이라 첫 단계에서 멈추고, `_deploy_forward`는
     스모크 뒤에야 pinvi-web/pinvi-dagster를 재생성하므로 pinvi-web이 0058369c에 남는다.
  4. 과제 1 fix 포함 PinVi sha + Map `c4d17343` pair를 chain17로 전진 → C6c `pinvi_etl_summary`·`pinvi_provider_sync` 통과와
     pinvi-web 재생성을 확인한다.
     그 전까지 prod `/admin/provider-sync`는 모든 요청이 502다(policy 행 삭제로 우회하지 말 것 — ADR-108 SLA 무력화).
     열린 소유자 결정: `_CanonicalModel.extra` forbid 유지 vs ignore 전환(journal 결정 기록).

## 2026-10-13 (claude) — Map admin OpenAPI 재vendor `c4d17343` (브랜치 `chore/revendor-map-admin-c4d17343`)

Map #1312(ADR-108)의 admin description 3건 변경으로 M05 pair 회전 preflight가 거부됐다. admin 스냅샷·단일 핀·
이중 핀 리터럴·M05 pair 계약(생성기)을 Map `c4d17343`으로 맞췄다. user·service는 무변경. 상세는 `docs/journal.md`.

- 다음 한 작업: PR을 열고 CI green 후 squash 머지(소유자 지시 시). 회전은 그 squash 커밋과 Map `c4d17343`으로
  `rotate-pinned-pair`를 돌린다. 그 뒤 재구축과 paired live acceptance를 거쳐 Map T-VN-40 receipt를 승격한다.

## 2026-10-13 (claude) — T-372 weather 보존 요구 7일 (브랜치 `chore/weather-retention-7-days`)

ADR-073: `kor-travel-weather` 보존 16일 → 7일(소유자 결정)에 맞춰 PinVi 요구·G-3을 15일 → 7일로,
T-367 가드 임계를 15일 → 6일(하루 여유)로 낮췄다. 7일보다 오래된 여행 일자 날씨는 `no_data`다. 상세는 `docs/journal.md`.

- 다음 한 작업: PR을 열고 CI green 후 머지(소유자 지시 시). 배포는 다음 PinVi ETL 배포에 실린다. 그 전까지 운영
  가드는 15일 임계로 돌므로 `kor-travel-weather` 보존이 7일로 줄면 매일 실패한다.

## 2026-10-06 — Map·PinVi 공통 Dagster 구현·재구축·live·머지 완료

[Common #28](https://github.com/digitie/kor-travel-common/pull/28) → [Map #1303](https://github.com/digitie/kor-travel-map/pull/1303) → [PinVi #576](https://github.com/digitie/pinvi/pull/576) 순서로 병합했다. Common·Map은 merge commit, PinVi는 main ruleset의 squash-only·linear history 정책에 따라 squash로 병합했다. PinVi 재구축 원본0058369와 검증 HEAD92d0f40는 remote tags codex/pinvi-map-runtime-20261006·codex/pinvi-map-reviewed-20261006 및 유지한 feature branch에 원본 이력을 보존했다. 저장소 설정은 변경하지 않았다. 최종 문서 포함 HEAD의 필수 CI, Common·Map main ancestry와 PinVi 보존 참조, 병합 tree 일치를 확인했다. 실제 paired 재구축, 두 독립 FULL 제품 리뷰·가이드 리뷰·최종 문서 리뷰, Chromium/Firefox×Map/PinVi live UI4건·8캡처, ACL40·D1 11건·D2 normal/attempt0·소유 fixture 정리·잔존0 검증을 완료했다.

머지 후 운영 API/UI/Dagster 여섯 이미지의 healthy 상태·설치 코드·배포 source·committed transaction이 기존 성공 증거와 같음을 실제 read-only 재확인했다. 최종 제품 Common a960bdb/Map1a3c467/PinVi0058369에 문서만 추가됐으며 재구축·장애 주입을 머지 HEAD에서 새로 실행한 것으로 집계하지 않는다. 격리 Map native raise/crash/stall·동시 정상 run·수동 복구는 관련 설치 코드/버전 불변 범위에 한정한다. 공유 운영 worker 장애 주입·운영 RSS 감소율은 미실측이다.

이 요청의 T-371는 완료 원장으로 이동한다. 기존 외부 transport/HAProxy 및 다른 미완료 task는 유지한다. 다음 작업은 기존 열린 backlog의 우선순위를 따른다.

[머지 후 실제 상태 증거](reviews/common-map-rebuild-2026-10-05/evidence/final-postmerge-runtime-attestation.json), [가이드·실패·리뷰·수용 이력](reviews/common-map-rebuild-2026-10-05/README.md). 아래 문단은 각 작성 시점의 이력이며 이 절이 최신 상태다.

## 2026-10-06 — Map·PinVi 공통 Dagster 실제 재구축·live 수용 완료

Common a960bdb, Map 1a3c467, PinVi 0058369의 제품113파일 두 독립 FULL 리뷰와 가이드 리뷰를 통과했다. 공용 Python은 bounded HTTP·경량 child health·실행 복구 정책을 제공하며 앱의 operation/lease/claim·비멱등 쓰기 계약을 유지한다. 요청별 응답4MiB/10초와 정리50ms, DB pool/step 제한·100개 batch를 적용했다. Map tick 조회의 오래된 batch history 정렬 지연은 상태 조건을 명시하여 native indexed LIMIT 경로로 줄였고 실제 summary/UI 복구를 확인했다.

운영 paired 재구축과 설치 source·관련 Common bytes·실제 이미지 identity·여섯 서비스 healthy를 검증했다. Chromium/Firefox×Map/PinVi 실제 UI4건과 캡처8개를 직접 확인했다. ACL40·D1 11건·D2 정상 수용/validator·소유 fixture purge1/7·잔존0/ACTIVE없음/BLOCKED없음까지 통과했다. Common의 ESM export를 읽기 위한 type=module은 별도 테스트 이미지 package.json에만 추가하고 실제 마지막 layer/semantic delta를 증명했다. 앞선 모든 실패·초기 BLOCK와 수정 후 PASS 원문은 보존한다.

격리 native Dagster에서 실제 raise·worker crash·stall/timeout 뒤 수동 재시도와 동시 정상 job을 확인했다. 최종 Map 운영 Dagster 이미지의 관련 설치 코드와 버전이 이전 격리 이미지와 같은지, 실제 최종 이미지 ID가 배포 기록과 맞는지 독립 검증했다. 이 결과는 해당 불변 코드 범위에 한정해 이어받는다. 공유 운영 DB의 worker 장애 주입이나 운영 RSS 감소율 실측으로 설명하지 않는다. 유한 응답·batch·동시성 구조와 합성 메모리 측정은 운영 RSS와 구분한다. 기존 인간 dirty checkout·외부 transport/HAProxy 후속은 보존한다.

다음 한 작업은 문서 포함 exact HEAD CI 통과 후 Common #28 → Map #1303 → PinVi #576 순서로 merge commit 병합하는 것이다. 제품 Git pin의 ancestry를 보존한다. 이 절이 현재 상태이며 아래의 진행 중/NOT_RUN 문단은 이전 시점의 이력이다.

[실제 검증·리뷰 원문과 실패 이력](reviews/common-map-rebuild-2026-10-05/README.md), [공통 적용 가이드](runbooks/common-dagster.md).

# resume.md

## 2026-10-05 — T-371 Map paired 재구축·공통 HTTP (진행 중)

[공통 Dagster 가이드](runbooks/common-dagster.md)에 따라 Common bounded HTTP를 PinVi API에 적용했다. JSON 객체 계약과 기존 공통 UI·ETL을 유지한다. Map 신규 관리자 snapshot 재vendor·M05 pair 갱신 후 2인 독립 리뷰·실제 paired 재구축·live·CI·PR merge를 수행한다. [검증 기록](reviews/common-map-rebuild-2026-10-05/README.md)에 실패와 성공을 분리한다.

## 2026-10-05 — T-370 Common Dagster 채택

제품 46305d44의 두 독립 post-fix 리뷰와 N150 실제 UI 4건 PASS. bounded batch/response/동시성, 안전한 retry/coalescing, 공통 로그인·메뉴·대시보드를 적용했다. [검증 기록](reviews/common-dagster-2026-10-05/README.md)과 [가이드](runbooks/common-dagster.md)를 따른다. [Common #27](https://github.com/digitie/kor-travel-common/pull/27)과 [PinVi #575](https://github.com/digitie/pinvi/pull/575)에 최종 CI/ready Aggregate 머지 게이트를 결박했다. 이후 운영 검증은 별도 배포 요청에서 진행한다. 운영 shared daemon 배포·worker kill·RSS는 NOT_RUN이며 다른 기존 task는 보존한다.

## 2026-10-02 (claude) — Map weather 삭제 OpenAPI 수용 (브랜치 `chore/map-drop-weather`)

Map ADR-105(Map의 weather 표면 전부 삭제)를 받는 Pinvi 쪽 준비. user/service/full 스냅샷을 Map
`11b811d9`에서 재vendor하고 핀·M05 pair 계약을 갱신했으며 `PublicBeachView.latest_weather`를 공개 계약에서
뺐다. 상세는 `docs/journal.md`.

- 다음 한 작업: Map PR merge 후 merge commit으로 재핀 → PR 열고 CI green 후 머지. 배포는 weather 삭제 Map과
  같은 pair로(M05 pair digest 변경). sync/reconciliation을 켠 환경이면 env의
  `..._EXPECTED_OPENAPI_SHA256`/`..._EXPECTED_SOURCE_REVISION`도 함께 바꾼다.

## 2026-09-28 (claude) — app compose `app-dagster` Dagster storage (브랜치 `fix/app-dagster-instance-storage`)

Manager M05 격리 실행이 `--profile etl up --wait app-dagster`에서 unhealthy로 멈추던 원인을 고쳤다 —
#558 이후 이미지의 `dagster.yaml`이 `PINVI_DAGSTER_PG_URL`을 요구하는데 PinVi app compose가 그 env도
database도 주지 않았다(webserver가 `DagsterInvalidConfigError`로 죽는다, n150 재현). 새 `etl` one-shot
`app-dagster-db-init`이 `pinvi_dagster`와 그것만 소유하는 login을 만들고 검증하며, `app-dagster`가 그
성공을 기다려 `PINVI_DAGSTER_PG_URL`을 받는다. dev compose의 조용한 SQLite fallback과 `DAGSTER_HOME`
볼륨 가림도 같이 고쳤다. 상세·실측은 `docs/journal.md`.

- live(n150 일회용 project): origin/main compose는 105초에 unhealthy, 이 브랜치는 healthy·
  `RepositoryConnection`·Postgres storage(2차: `up --wait` exit 0, 40초). M05 sealed verifier `canonical`.
- Manager 변경 불필요: Dagster 비밀번호는 없으면 `PINVI_APP_DB_PASSWORD`(M05 driver가 무작위로 준다)를
  쓴다 — 그때 Dagster login은 app login과 권한으로만 갈린다(자격증명은 같다, 운영은 app role 자체가
  소유자). 자격증명까지 가르려면 `PINVI_DAGSTER_DB_PASSWORD`를 따로 준다(Manager라면 `_random_secret()`).
- 리뷰 반영: deploy-node 실패 경로가 exited `app-dagster-db-init`을 남겨 재시도를 막던 두 MED(profile 0
  재사용 거부, profile 없는 실패 정리 `down`)와 bootstrap의 기존 role 변경 전 검사, 문구 정정.
- 다음 한 작업: PR을 열고 CI green 후 머지 → 이 fix를 포함한 PinVi pin으로 Manager M05 격리 실행 재시도
  (그것이 인수 증거다).
- 남은 것: dev compose는 host network·고정 포트라 live로 띄우지 않았다(테스트·compose 해석까지).
  `apps/etl/dagster.yaml` 머리말의 `alembic_version` 충돌 이유는 사실이 아니다(PinVi 표는
  `app.alembic_version`) — 이미지 입력이라 이 브랜치에서 고치지 않았다. `docker-app.sh down`/`reset`도
  profile 없이 내려 etl 컨테이너를 남긴다(이 브랜치 전부터, 리뷰 범위 밖).

## 2026-09-28 (claude) — fresh deploy 의존성 image 증명 수정 (브랜치 `fix/fresh-stack-dependency-proof`)

`api_image_provenance.py compose-image-reference`가 `--service`를 app-api/app-web/app-dagster로만
받아 `deploy-node.sh`의 fresh 의존성 증명(app-postgres/app-rustfs/app-rustfs-init)이 exit 2로
죽던 것을 고쳤다 — 받는 service는 resolved compose 문서가 정하고, 없는 service는 여전히 거부한다.
회귀 테스트는 origin/main 스크립트로 빨갛고 이 브랜치로 초록이다(n150). 상세는 `docs/journal.md`.

- 리뷰 반영: 이 수정으로 열린 `migrate` 뒤 standalone `up`/`dagster` 재사용 검사의 두 결함(결박 전
  effective compose digest, 남는 `app-db-runtime-role` one-shot)을 고치고 두 프로세스 테스트로
  확인했다. `scripts/api_image_provenance.py`를 api CI 트리거 세 목록에 넣었다.
- 2차 리뷰 반영: 남은 `app-db-runtime-role`은 one-off 아님·exited·핀 image여야 받는다.
  `pinvi_verify_runtime_image_provenance`가 `if !` 아래에서도 label 불일치를 전파한다(전엔 삼켜져
  봉인됐다). 두 프로세스 테스트에 config-drift·runtime-role 3종·label-mismatch를 더하고 image-rebuilt가
  결박 뒤 비교임을 확인하게 했다. attestation guard 테스트와 root ruff lint를 더했다.
- 3차 리뷰 반영: 2차의 `pinvi_prepare_api_image_provenance || return $?`가 bare 호출부
  (`docker-app.sh up`)에서도 prepare·materialize의 errexit을 꺼, mktemp 실패가 immutable archive
  없이 PREPARED=1로 통과했다 — prepare·materialize가 단계마다 스스로 전파한다. 끊긴 `compose up`이
  남기는 `created` runtime-role one-shot도 받는다.
- 다음 한 작업: PR을 열고 CI green 후 머지. 실제 n150 fresh deploy·`migrate`+`up`은 실행하지 않았다.
- 남은 것: fallback 스택의 재부팅 복구(restart policy 부재)는 `T-369`.

## 2026-09-20 (claude) — DB를 공용 제어 평면 instance로 이전 완료 (ADR-070, 2-저장소)

사용자 지시: "kor-travel-shared-postgres로 db를 옮겨놔" → (중간 인터럽트)
"데이터 보존 불필요" → (AskUserQuestion) "둘 다(pinvi + pinvi_dagster)". **완료** —
Pinvi PR #561, kor-travel-docker-manager PR #366(ADR-46, 원래 ADR-45로 작성했으나
같은 시점에 착지한 geo의 병행 PR #365가 ADR-45를 먼저 가져가 rebase 중 재조정)
전부 머지, CI green.

- `pinvi`/`pinvi_dagster` 둘 다 `kor-travel-shared-postgres`(`:11000`)로 옮겼다 —
  **데이터는 보존하지 않았다**. 옛 전용 instance(`pinvi-postgres:12800`)는 데이터를
  그 시점에 멈춘 채 롤백 안전망으로 그대로 둔다.
- Pinvi 쪽 변경은 `infra/postgres/bootstrap-pinvi-runtime-role.sh`의 endpoint
  allowlist에 `127.0.0.1:11000` 한 줄 추가뿐이다 — M05 role topology(app/
  schema-owner/migration-owner/migrator 4-role 분리) 로직 자체는 손대지 않았다.
  이 스크립트는 fresh database에서 처음부터 role topology를 세우도록 이미 설계돼
  있어 "데이터 보존 불필요" 요구와 정확히 맞았다.
- Manager 쪽은 새 `kor-travel-shared-db-init-pinvi` + `pinvi-shared-db-runtime-role`
  (profile bootstrap) one-shot, `pinvi-api`/`pinvi-dagster*`/`pinvi-admin-bootstrap`의
  DSN 포트를 `KOR_TRAVEL_SHARED_DB_PORT`(11000)로 전환, `ktdctl pinvi-pair
rebuild-pinned`의 C6c 계약(`c6c_deployment.py`) 확장까지 포함했다.
- **N150 실제 fresh bootstrap 실행은 아직 안 했다** — 다음에 이 영역을 만질
  사람이 할 일: (1) `kor-travel-shared-db-init-pinvi` 최초 실행(pinvi db만
  생성됨), (2) `pinvi-shared-db-runtime-role` 수동 실행(`--profile bootstrap`,
  M05 role topology를 공용 instance에 세움), (3) `kor-travel-shared-db-init-pinvi`
  재실행(멱등, 이제 role이 있으니 pinvi_dagster까지 생성), (4) 재기동·live 검증.
  순서를 지키지 않으면 (1)의 `pinvi_dagster` 생성은 조용히 건너뛴다(의도된 동작,
  로그에 이유가 남는다).
- 다음에 이 영역을 만질 사람이 알아야 할 것: 이 세션 진행 중 사용자가 **geo에도
  같은 지시("kor-travel-shared-postgres로 db를 옮겨놔")를 병행 세션에 내렸다** —
  geo는 ADR-45로 role/database만 만들고 실 데이터 cutover는 아직이다(PinVi와 달리
  geo는 데이터 보존이 필요해 hard cutover 방식). Manager의 `docs/decisions.md`
  ADR 번호가 44(concierge)→45(geo)→46(PinVi) 순으로 이미 소비됐다 — 다음 신규는
  ADR-47.

## 2026-09-19 (claude) — Dagster code-server(gRPC) 분리 완료 (ADR-069, 3-저장소)

사용자 지시: "pinvi의 dagster 구조를 weather와 같이 변경. 공용 db 및
기타구조와 원칙은 manager 레포 참조." **완료** — Pinvi PR #559, manager PR
#358(+ 동시성 doc 정정 #359) 전부 머지, CI green. 상세 근거는
`docs/journal.md` 최신 항목.

- PinVi Dagster는 이제 code-server(gRPC, `12803`)/webserver/daemon 3-프로세스
  분리다 — webserver/daemon은 더 이상 유저 코드를 직접 import하지 않는다.
- 이 작업 착수 전, `/mnt/f/dev/pinvi-dagster-pg`(다른 세션이 남긴 worktree,
  Windows 경로 깨짐을 `git worktree repair`로 복구)에서 PinVi Dagster가
  "한 번도 job을 실행한 적이 없었다"는 더 급한 선행 회귀를 발견 — 이미 PR
  #558/#356으로 고쳐져 있었다(instance storage SQLite→Postgres, daemon
  신설).
- N150 배포는 아직 안 했다 — 다음에 이 영역을 만질 사람이 할 일:
  ktdctl로 두 이미지(pinvi-dagster, 그대로 재사용) 재빌드 + Manager compose
  재기동 후, code-server 강제 종료(`docker kill -s KILL`)로 webserver/daemon이
  살아남는지 실측 확인(weather PR #61과 같은 절차, Manager PR #358 test
  plan의 마지막 미체크 항목).

다음에 이 영역을 만질 사람이 알아야 할 것:

- `docs/platform-topology.md` §5에 `pinvi`·`geo` 둘 다 code-server 분리를
  마친 것으로 기록돼 있다 — `map`/`conc`는 아직이다. 같은 패턴을 다른
  프로젝트에 적용할 때는 그 프로젝트의 network 모델(host vs bridge)을 먼저
  확인할 것 — PinVi는 `host: 127.0.0.1`을 썼지만 weather는 서비스명 DNS를
  쓴다(둘 다 맞다, 배포 모델이 다를 뿐).
- kor-travel-docker-manager에서 PR 머지 후 `gh pr merge --delete-branch`가
  로컬 checkout 단계에서 실패할 수 있다(다른 worktree가 `main`을 쥐고 있어서)
  — GitHub 쪽 머지 자체는 성공하므로 `gh pr view --json state`로 확인 후
  `git push origin --delete <branch>` + `git switch --detach origin/main`로
  수동 정리하면 된다.

## 2026-09-18 (claude) — M05/T-VN-41 저장소간 모순 정리 (문서만, 코드 변경 없음)

사용자 지시: "m05 완료되었는지 kor travel map까지 확인해서 조사" → "저장소간
모순부터 정리". pinvi/kor-travel-map/kor-travel-docker-manager 세 저장소를
조사(workflow 병렬 조사 + 직접 재검증)해 `docs/tasks.md`/`docs/tasks-done.md`를
갱신했다. **어느 저장소도 코드/설정을 편집하지 않았다** — 순수 문서 정리다.
상세 근거는 `docs/journal.md` 최신 항목.

- Pinvi `docs/tasks.md`에서 18일간 갱신 누락됐던 완료 4건
  (`T-VN-41F1D-D1/E/D2`, `T-VN-M05-MAP-HEALTH-TRANSPORT`)을 `tasks-done.md`로
  이관 — `kor-travel-map`의 명확한 날짜·근거 기록 근거.
- `T-VN-41C`는 기술 blocker가 아니라 2026-09-07 owner timing 결정(보류)임을
  명시.
- **미해소 진짜 모순 2건은 임의로 닫지 않고 `docs/tasks.md`에 양쪽 근거를
  병기**: `T-VN-M05-EXECUTION-IDENTITY-V6`(Map `[x]` 8/31 vs
  kor-travel-docker-manager `[/]`), `T-VN-M05-ACTIVATION`(Map `[x]` 9/8 vs
  kor-travel-docker-manager `[ ]`, "남은 판정은 소유자 몫"). 다음 단계는
  ktdctl 쪽 실행 트리거 재가동 + 사람 오너 sign-off — **Pinvi 세션이
  단독으로 트리거할 일이 아니다**(이 M05 클러스터는 역사적으로 거의 전부
  "(codex)" 저자, 별도 `kor-travel-docker-manager-e8` peer 세션도 존재).
- 부수 발견: `kor-travel-map`의 `docs/tasks-done.md` line 577에 미해결 git
  merge conflict marker가 origin/main에 커밋돼 있음(commit `ae547dead7`,
  2026-08-31, 작성자 digitie 본인) — Pinvi 소관 밖이라 기록만 남기고 그
  저장소는 건드리지 않았다.

다음에 이 영역을 만질 사람이 알아야 할 것:

- 이번 변경은 문서 전용이다 — 커밋 전 별도 테스트 불필요, 다만 pre-push
  보안 스캔은 여전히 표준 절차대로 수행할 것.
- M05 activation을 실제로 트리거할지는 여전히 사용자 판단 대기 중이다.
- 남은 백로그: T-VN-H49(설계 미착수), T-320(모바일, VWorld 키+디바이스 필요).

## 2026-09-18 (claude) — T-365 완료. 날씨 소스 이관(T-359~T-368) 전체 완료

사용자가 "진행. g1은 더 개선 불가"로 명시 승인해, G-1(KMA 전국 커버리지)이
원래 기준(~9%, 수도권·강원 위주)을 채우지 못한 상태를 영구 수용하고 T-365를
진행·완료했다. G-2(T-366)는 이미 해소, G-3(T-367 guard)은 실효 보존 약
9.6일로 15일 목표를 향해 자연 증가 중이라 두 게이트는 이 결정을 막지
않았다.

- 세 flag(`pinvi_kor_travel_weather_{single_feature,trip_view,admin}_enabled`)를
  기본값 전환이 아니라 **완전히 삭제**하고, `kor_travel_map.py`/
  `kor_travel_map_admin.py`의 구 날씨 client 메서드·dataclass·decode 헬퍼를
  전량 삭제했다. `features.py`/`admin/features.py`의 weather 엔드포인트는
  `OptionalKorTravelWeatherClientDep` + 명시적 503 체크를 유지해 기존 test
  override 계약(`get_optional_kor_travel_weather_client`)을 보존했다.
- `build_trip_view`의 `weather_client`는 계속 Optional — MCP tool registry가
  weather client를 주입하지 않으므로, 미주입 시 POI마다 균일하게
  `unavailable`로 표시하는 fallback을 신설했다(feature 해석 상태와 무관).
- 테스트 13개 파일에서 구 flag/kor_travel_map weather 경로 관련 코드를
  정리했다 — 전체 `mypy --strict .` 스윕에서 `test_feature_mapping.py`가
  삭제된 `_weather_from_kor_travel_map`을 여전히 import하던 실제 누락을
  찾아 수정했다(개별 파일 검증만으로는 놓쳤을 회귀).
- 문서: `docs/decisions.md`(ADR-068 결정 13), `docs/integrations/kor-travel-weather.md`
  (전면 갱신 — 상태 배너, §7-4 신설), `docs/api/features.md`/`docs/api/admin.md`
  (flag/이관-진행-중 프레이밍 제거), `docs/tasks.md`(날씨 이관 섹션 제거),
  `docs/tasks-done.md`(T-365 항목 추가).

다음에 이 영역을 만질 사람이 알아야 할 것:

- **G-1은 앞으로도 부분 상태(~9%)로 남을 수 있다** — `kor-travel-weather`
  저장소 쪽에서 KMA anchor를 확장하면 Pinvi 쪽 추가 작업 없이 자동으로
  개선된다(Pinvi는 이 이상 밀어붙이지 않기로 했다).
- **T-368의 `pinvi_kor_travel_weather_map_markers_enabled` flag는 별도**이고
  T-365가 건드리지 않았다 — 기본 `false`인 채로 남아 있다.
- 브랜치 `agent/claude-t365-scoping`가 아직 PR로 올라가지 않았다면, 커밋 전
  `apps/api` 전체 `ruff check`/`ruff format --check`/`mypy --strict`와 전체
  `pytest` 스위트가 green인지 재확인할 것 — T-365 세션에서 이미 확인했지만
  후속 세션이 이어받을 경우 재검증이 안전하다.
- **적대적 리뷰(fork agent)가 실제 버그 하나를 더 찾았다** —
  `weather_client is None` fallback이 effective_date 없는 day를
  `trip_weather_batch.py`의 live 경로와 다르게(누락 없이 전부 포함) 처리하던
  문제. 수정 + 회귀 테스트(`test_build_trip_view_weather_client_none_omits_undated_day`)
  추가 완료 — `docs/journal.md` 최신 항목 참조.

**전체 `pytest -q` green 확인 완료(2142 passed, 3 skipped, 0 failed)**.
**다음 한 작업**: pre-push 보안 스캔(`git diff --cached` 비밀값 grep) → 커밋 →
`agent/claude-t365-scoping` push → `gh pr create` → CI green 확인 → squash
merge.

## 2026-09-18 (claude) — mobile-doctor 해소 + G-1·G-3 재실측(부분 진행, T-365 보류)

mobile-doctor CI 경고(expo SDK 57 패키지 버전 드리프트)를 `npx expo install
--fix`로 해소했다(typecheck/lint clean).

사용자가 "g1 g3은 해소되었어"라고 알려줘서, 넘겨짚지 않고 N150
`kor-travel-weather-db-1`을 직접 조회해 검증했다. 결과: **방향은 맞지만
아직 원 기준 미달**이다.

- **G-1**: KMA 앵커 location이 1→128(전체 1,432개 중)로 늘었다 — 수도권·강원
  위주. 서울은 KMA 데이터가 잡히지만 부산·제주 등은 여전히 0건. "임의
  좌표"라는 원 기준에는 미달(약 9%).
- **G-3**: 실효 보존이 2일→약 9.6일로 늘었다(전역 `min(known_at)` =
  2026-09-08). 매일 하루씩 늘어나는 추세라 2026-09-23 무렵 15일 도달
  예상이나 아직 미달.

**T-365(flag 기본값 on + 구 경로 제거) 착수는 보류했다** — 데이터 복원 없이
되돌리기 어려운 작업이라 실측 없이 넘겨짚어 진행하지 않았다. 상세 근거는
`docs/journal.md` 최신 항목, `docs/integrations/kor-travel-weather.md`
§1.2/§4.2.

다음에 이 영역을 만질 사람이 알아야 할 것:

- G-1/G-3 재실측 방법은 N150 SSH → `docker exec -u postgres
kor-travel-weather-db-1 psql -U weather -d weather`로 직접 쿼리하는
  것이다(자세한 명령은 journal.md 참조). WSL2에서 SSH 연결이 간헐적으로
  끊긴다("No route to host") — 재시도하면 대개 붙는다.
- T-367 가드가 실제 스케줄대로 돌기 시작하면(배포 확인 필요) G-3 재실측을
  수동으로 반복할 필요가 없어진다 — 그 asset의 최신 run 결과를 보면 된다.
- **다음 한 작업**: 사용자에게 이 재실측 결과를 보고하고, T-365를 지금
  (부분 커버리지 수용) 진행할지 G-1/G-3가 원 기준을 채울 때까지 기다릴지
  확인 대기 중.

## 2026-09-18 (claude) — T-368 완료. T-359~T-368 중 Pinvi가 진행할 수 있는 항목 모두 끝

T-368(지도 weather marker 재구축)을 완료했다. 조사 중 `FeatureMapView.tsx`의
weather marker가 운영에서 이미 하나도 안 보이고 있었다는 사실을 발견해
사용자에게 공유했고, "이번 기회에 제대로 완성"을 선택받아 `kor-travel-map`을
전혀 참조하지 않는 새 endpoint(`GET /weather/markers-in-bounds`)로 재구축했다.
상세는 `docs/journal.md` 최신 항목.

다음에 이 영역을 만질 사람이 알아야 할 것:

- **weather marker 표시는 flag `pinvi_kor_travel_weather_map_markers_enabled`
  (기본 off)에 달려 있다** — 지금 켜도 관측상 아무 변화가 없다(이전에도 아무도
  못 보고 있었으므로). 검증 후 켜는 결정은 아직 안 내려졌다.
- **rate limit 버킷을 반드시 확인할 것** — viewport 이벤트로 병렬 호출되는
  새 endpoint를 추가할 때는 `/features/in-bounds`가 속한 `feature_search`
  버킷에 합류시켜야 한다. 이번에 이 정합을 놓칠 뻔했다가 적대적 리뷰 과정에서
  발견해 고쳤다(`app/middleware/rate_limit.py`).
- **`app/core/bbox.py`가 신설**돼 `features.py`와 `weather_markers.py`가 bbox
  파싱/줌 범위를 공유한다 — 향후 세 번째 viewport 기반 endpoint가 생기면 여기를
  먼저 본다.
- T-365는 여전히 외부 게이트(G-1 KMA 커버리지·G-3 보존 연장)에 막혀 있다 —
  Pinvi 쪽에서 더 진행할 코드 작업이 없다. 게이트가 풀리면 flag 기본값 on +
  구 경로 제거로 이어간다.
- `hourlyForecast`(primitive 지원 prop)는 이번에 안 건드렸다 — 마커당
  `/forecast` 추가 호출이 필요해 N+1 확산이라는 이유였다. 후속 개선 후보.

**다음 한 작업**: T-359~T-368 실행 계획에서 Pinvi가 지금 진행할 수 있는 항목은
모두 끝났다. T-365는 외부 게이트 대기 — 사용자에게 다음 방향(다른 작업 시작,
또는 여기서 대기)을 확인한다.

## 2026-09-18 (claude) — "T-363 e2e" 정리 완료, 다음은 T-368 착수 여부 확인 중

`docs/tasks.md`의 "T-363 e2e 실행 검증" 독립 항목을 제거하고 T-365의 운영
관측 선행 조건으로 흡수했다(사용자 결정, "고치고 진행"). 근거: flag off인
동안은 mock 기반 integration test가 이미 같은 시나리오를 커버하고, live e2e가
실제로 의미 있어지는 시점은 T-365가 flag를 켜는 순간인데 그 자체가 외부
게이트(G-1·G-3)에 막혀 있다.

다음에 이 영역을 만질 사람이 알아야 할 것:

- T-363의 **코드**(startWeatherProxy, flag-on sub-test, 런북 절)는 전부
  완성돼 있다 — 실행만 T-365 flag-on 직전으로 미뤘을 뿐, 아무것도 되돌리지
  않았다.
- T-368(미정) 투자 착수 여부는 아직 사용자 확인 대기 중이다. 투자 착수 시
  참고할 단서: `kor-travel-weather`의 vendored OpenAPI 스펙에 `GET
/v1/weather/nearby?lat=&lon=&radius_km=&limit=`(반경 기반, bbox 아님,
  limit≤100, `NearbyOut`에 위치+현재값 포함)가 이미 존재한다 —
  `FeatureMapView.tsx`의 `WeatherMarker` 위치 공급원 대체 후보로 유력하지만
  아직 정식 설계는 없다.

**다음 한 작업**: 사용자가 T-368 착수를 확인하면, `/v1/weather/nearby`
기반 설계(viewport → center+radius 변환, 줌아웃 시 limit 100 초과 처리)부터
시작한다. 확인 전까지는 대기.

## 2026-09-17 (claude) — T-367(보존 지평 가드) 완료, 남은 건 외부 게이트뿐

T-366(#551) 머지 후 T-367(보존 지평 가드, ADR-068 게이트 G-3 상시 감시)을
완료했다 — `pinvi_weather_retention_horizon_guard` Dagster asset(매일 KST
05:00)이 `kor-travel-weather`의 실효 보존을 직접 측정해 15일 미만이면 실패한다.
T-359~T-367 실행 계획(`docs/execplan/t-359-weather-source-cutover.md`)의
Pinvi 소관 항목은 이것으로 전부 끝났다.

다음에 이 영역을 만질 사람이 알아야 할 것:

- **T-367은 게이트 G-3을 해소하지 않는다** — `kor-travel-weather` 실효 보존이
  실제로 15일 이상이 되기 전까지는 이 가드가 **항상 실패한다**(현재 2일).
  이건 버그가 아니라 설계 의도다. G-3 자체(15일 연장)는 그 서비스 소관의
  외부 선행 조건으로 여전히 열려 있다.
- **T-365는 이제 외부 게이트 G-1(KMA 커버리지)·G-3(보존 연장)만 남았다** —
  둘 다 `kor-travel-weather` 저장소 소관이라 Pinvi 쪽에서 더 진행할 코드
  작업이 없다. G-1/G-3이 풀리면 T-365(flag 기본값 on + 구 경로 제거)로
  이어간다.
- **apps/etl은 apps/api와 별도 Python 패키지**라 `app.clients.kor_travel_weather`를
  import할 수 없다 — 향후 apps/etl에서 외부 서비스를 호출해야 하면
  `KorTravelWeatherResource`처럼 진단 목적에 필요한 최소 client를 새로
  만드는 패턴을 따를 것(`KasiResource`와 동일 원칙).
- **`mypy --strict`는 개별 파일 지정 실행보다 패키지 전체 실행이 더
  엄격하다** — 개별 파일만 돌려 통과했다고 끝내지 말고, `mypy --strict
pinvi/`(apps/etl) 또는 대응 전체 경로로 한 번 더 돌려 새로 만든 코드가
  아니라 사전 존재 오류인지 확인할 것(이번에 `sensors.py`/`pinvi_pii_retention.py`
  등에서 이 작업과 무관한 사전 존재 오류 9건을 발견 — `git stash`로
  baseline 재현 후 손대지 않고 넘어갔다).
- T-368(미정)은 여전히 착수 전이다 — `FeatureMapView.tsx`의 `WeatherMarker`
  위치 공급원 대체 설계, kor-travel-map이 weather feature를 완전히 제거할
  예정이라는 2026-09-17 사용자 결정 때문에 열린 항목.

**다음 한 작업**: Pinvi 소관으로 즉시 진행 가능한 T-359~T-367 항목은 모두
끝났다. 다음 후보는 (1) T-368 설계 착수(`kor-travel-weather`에 viewport 기준
location 목록 API가 있는지부터 확인) 또는 (2) 외부 게이트 G-1/G-3 해소 대기
— 둘 다 사용자 판단이 필요하다.

## 2026-09-17 (claude) — T-366(게이트 G-2) 완료, 다음은 T-367

T-366(P7)을 완료했다 — 컴플라이언스 문서(`data-policy.md` §3-1,
`pipa.md` §4.3, `privacy-policy.md` §4) 재작성 + `TripWeatherSummary.tsx`
출처(provider) 표시 배지. `docs/tasks.md` 게이트 G-2가 "✅ 해소됨"으로
갱신됐다 — **T-365는 이제 G-1(KMA 커버리지)·G-3(보존 연장) 두 외부 게이트만
남는다.**

다음에 이 영역을 만질 사람이 알아야 할 것:

- 국외 상용 provider(OpenWeatherMap/WeatherAPI.com/Open-Meteo/wttr.in)의
  정확한 소재국은 확인하지 않고 **[변호사 검토 필요]**로 남겨 뒀다 — 프로젝트의
  기존 관례(단정하지 않기)를 그대로 따른 것이며, 실제 국외 이전 고지 문구
  확정 전 반드시 법무 검토가 필요하다.
- T-365/T-367은 여전히 외부 게이트(G-1 KMA 커버리지, G-3 보존 연장) 대기 —
  지금 코드로 진행할 수 없다. **단, T-367(보존 지평 가드)은 Pinvi 소관이고
  게이트와 무관하게 지금 바로 구현 가능하다** — `kor-travel-weather` 실효
  보존이 15일 미만이면 실패하는 점검이며, 배포 전(현재 실효 2일)에는 항상
  실패하는 게 의도된 동작이다.
- T-368(미정)은 kor-travel-map이 weather 기능을 완전히 제거할 예정이라는
  2026-09-17 사용자 결정 때문에 새로 열린 항목이다 — `FeatureMapView.tsx`
  weather marker의 위치 공급원 대체 설계. 아직 착수 전.

**다음 한 작업**: T-367(보존 지평 가드) — `kor-travel-weather` 실효 보존
horizon을 조회/점검해 15일 미만이면 실패하는 체크를 추가한다. 순수 Pinvi
소관, 게이트 무관, 지금 바로 착수 가능.

## 2026-09-17 (claude) — T-363·T-364 머지 완료, 다음은 T-366

T-363(#547)·T-364(#549) 둘 다 main에 머지됐다. T-363의 e2e 실제 실행만
kor-travel-map fixture 부재로 남아 있다(`docs/tasks.md` "T-363 e2e 실행
검증" 항목).

다음에 이 영역을 만질 사람이 알아야 할 것:

- **squash-merge 예정 브랜치 위에 스택 PR을 쌓지 말 것 — 부득이하면 머지 직후
  즉시 cherry-pick으로 재배치할 준비를 해 둘 것.** GitHub는 base 브랜치가
  삭제되면 스택 PR을 자동 closed시키고, closed PR은 base를 바꿀 수 없으며,
  rebase는 이미 squash된 커밋과 충돌한다. 안전한 복구법은: 새 브랜치를
  `origin/main`에서 따고 그 위 PR의 커밋 SHA를 `git cherry-pick`(내용이 이미
  main에 들어간 하위 PR 위에 순수 추가였다면 충돌 없이 적용된다).
- T-365/T-367은 여전히 외부 게이트(G-1 KMA 커버리지, G-3 보존 연장) 대기 —
  지금 코드로 진행할 수 없다.
- T-368(미정)은 kor-travel-map이 weather 기능을 완전히 제거할 예정이라는
  2026-09-17 사용자 결정 때문에 새로 열린 항목이다 — `FeatureMapView.tsx`
  weather marker의 위치 공급원 대체 설계. 아직 착수 전.

**다음 한 작업**: T-366(P7, 게이트 G-2 해소 — T-365보다 먼저 끝나야 함).
`docs/compliance/data-policy.md`의 "날씨: 기상청" 위탁 기재와 "국외 이전 의무
발생 안 함" 선언을 실제 provider 구성(KMA/AirKorea/KHOA/KRForest는 국내
공공기관, OpenWeatherMap/WeatherAPI/Open-Meteo/wttr.in은 국외 상용 사업자)에
맞게 재작성하고, weather 카드에 출처(provider) 표시 UI를 추가한다. 순서
고정: 처리방침 갱신 → 출처 표기 구현 → (T-365에서) 비KMA provider 값 표시
허용. 순수 Pinvi 소관이라 외부 게이트 없이 바로 진행 가능.

## 2026-09-17 (claude) — T-363 e2e 코드 완료, 실행은 kor-travel-map fixture 대기

T-363의 e2e 코드(live-mutating weather proxy + flag-on sub-test + 런북)를 완성했다.
실제 N150 실행은 **kor-travel-map 운영 DB에 `retired`/`suppressed` feature가 0개라
막혔다** — Admin UI에서 더미 feature 2개를 만들어야 하는데 그 생성 토큰이 서버엔
SHA-256 해시로만 있어(원문은 admin BFF만 앎) 관리자가 직접 만들어야 한다.

다음에 이 영역을 만질 사람이 알아야 할 것:

- **N150(`digitie@192.168.1.14`)은 SSH로 접근 가능하고 완전한 운영 스택이다** —
  pinvi/kor-travel-map/kor-travel-weather/kor-travel-geo/kor-travel-concierge/
  kor-travel-airport가 전부 실제로 떠 있다. `kor-travel-map-postgres`는 포트
  `12700`(기본 5432 아님)에서 리슨하며 `docker exec kor-travel-map-postgres psql -p
12700 -U kor_travel_map -d kor_travel_map`으로 trust auth 조회가 된다(비밀번호
  불필요) — 읽기 전용 조회 용도로 유용하다.
- **kor-travel-map 운영 DB는 `place` feature 1047개뿐이고 weather 데이터가
  0행이다.** 즉 이 환경에서 실 weather 값을 요구하는 어떤 검증(flag off든 on이든)도
  지금은 "값이 있어야 하는" 케이스를 만족 못 한다 — Map 자체의 weather 생성 파이프라인
  상태를 별도로 확인할 필요가 있어 보인다(T-363 범위 밖).
- **kor-travel-map의 manual feature 생성/상태 전환 API는 의도적으로 프로그램적
  우회를 막아 뒀다** — `POST /v1/admin/features`는 `X-Kor-Travel-Map-Admin-Proxy-Secret`
  - `X-Kor-Travel-Map-Admin-Feature-Create-Token`(서버는 SHA-256 해시만 보관) +
    trusted proxy CIDR 3중 검증이다. 이런 건 시크릿을 캐내서 우회하지 말고 관리자에게
    직접 요청할 것.
- e2e 코드 자체(`startWeatherProxy`, flag-on sub-test)는 `PINVI_LIVE_WEATHER_TRIP_VIEW_E2E=1`
  로 게이트돼 있고 기존 fixture(found/retired/suppressed/missing/weatherFeature)를
  그대로 재사용하므로, fixture 2개(retired 1·suppressed 1)만 Admin UI에서 만들어
  ID를 넘겨받으면 바로 실행 가능하다.

**다음 한 작업**: T-364(P5) — Admin weather-values 전환. `kor_travel_map_admin.py`
(별도 client 파일)의 `get_feature_weather` 경로를 새 소스로 옮기고,
`provider_dataset_id`·`dataset_display_name`·`known_at`을 nullable로 넓혀 Pydantic·
Zod·Admin 렌더러를 동반 수정한다 — 새 소스에 대응물이 없는 필드라 값을 지어내
채우지 않는다. `asof` 422 사유도 다시 세운다(ADR-068 결정 2의 두 번째 예외).
T-363의 "feature batch와 완전 분리" 원칙이 T-364에도 적용되는지(Admin은 POI가
아니라 feature 단건 조회라 T-362와 같은 제약— 분리 불가)를 먼저 판단하고 시작한다.

## 2026-09-17 (claude) — T-363(P4) 백엔드 완료, e2e 남음

trip view weather를 `pinvi_kor_travel_weather_trip_view_enabled` flag(기본
`false`)로 전환할 수 있게 했다. **구현 도중 사용자가 방향을 바꿨다** — 당초
T-361/T-362 패턴대로 feature batch(`resolved_features`/`resolution_states`)를
weather 함수에 넘기려 했으나, "기존 map feature과 완전히 분리된 형태로
kor-travel-weather를 활용할 것"이라는 지시로 `trip_weather_batch.py`를
feature batch와 아무 것도 주고받지 않는 완전 독립 함수로 다시 썼다 — POI 자신의
`feature_snapshot.coord`만 보고, feature의 `retired`/`suppressed`/`missing`
상태를 아예 참조하지 않는다.

다음에 이 영역을 만질 사람이 알아야 할 것:

- **trip view weather는 feature batch와 완전히 독립이다(T-363부터).** T-362
  (단건)와 다르다 — 단건은 POI 문맥이 없어 `kor_travel_map.get_feature`로 좌표를
  얻을 수밖에 없지만, trip view는 POI가 이미 `feature_snapshot.coord`를 들고
  있으므로 그것만 쓴다. 새 weather 관련 코드를 trip view에 추가할 때 feature
  batch 결과(`resolved_features` 등)를 다시 끌어오려는 유혹을 주의할 것 —
  ADR-068 결정 9b, `docs/integrations/kor-travel-weather.md` §3.4/§3.5가 이
  분리를 명문화했다.
- **부분 실패 규칙이 T-362와 다르다.** T-362는 location 하나 실패하면 조용히
  빈 값으로 넘어가지만(단일 카드라 실패/무데이터 구분이 덜 중요), T-363은
  "실패"와 "확인된 없음"을 구분한다 — bundle이 일부라도 실패했는데 그 날짜 값이
  0행이면 `unavailable`(모른다), 전부 성공했는데 0행이면 `no_data`(확인된 없음).
  이 구분을 없애는 리팩터는 규레션이다.
- **card_key는 대표 location_id이고 day마다 다른 카드를 가질 수 있다.** 같은
  location을 여러 날짜에 참조해도 forecast 호출은 location당 1회(날짜 fanout
  없음) — day별로 그 날짜에 맞게 슬라이스해서 카드를 구성한다.
- `weather_metrics.py`(신설)가 metric 정규화·provider 우선순위·dedupe를 T-362/
  T-363 공용으로 갖고 있다 — 이 규칙을 한쪽만 고치면 같은 사실이 화면마다 다르게
  보이는 정합성 버그가 된다.

**다음 한 작업**: T-363 e2e 마무리 — `apps/web/e2e/trip-detail.e2e.ts`의 "단건
weather 요청 0회" 단언, `trip-feature-resolution-live-mutating.live.ts`의
"weather batch POST 정확히 1회" 게이트를 새 호출 모양(`/v1/weather/markers` +
`/v1/weather/locations/{id}/forecast`)으로 재정의, `live-mutating-e2e.md`
게이트 문서 갱신. **Playwright는 N150 전용**(ADR-051)이라 N150 환경(Docker
runner 또는 host browser)을 확보한 세션에서 이어간다 — 이 WSL 개발 세션에서는
실행·검증이 불가능해 착수하지 않았다. e2e 완료 후 PR을 만들고 CI green 확인 →
머지 → T-364(P5, Admin weather-values 전환)로 진행.

## 2026-09-17 (claude) — T-362(P3) 완료, T-363(P4) 대기

단건 `GET /features/{id}/weather`를 `pinvi_kor_travel_weather_single_feature_enabled`
flag(기본 `false`)로 전환할 수 있게 했다. `apps/api/app/services/weather_card.py`가
핵심 — feature 좌표 → location 해석(T-361 재사용) → 여러 location의 latest+forecast
→ provider 우선순위 dedupe → metric key 안전 정규화 → alert→advisory 투영.

다음에 이 영역을 만질 사람이 알아야 할 것:

- **weather 관련 새 dependency는 반드시 optional로 선언할 것.** 필수로 선언하면
  flag off인 기존 테스트까지 dependency resolution 단계에서 503을 맞는다(이 테스트
  스위트는 `ASGITransport`로 lifespan을 안 태우고 명시 override에만 의존한다) —
  `get_optional_kor_travel_weather_client` 패턴을 그대로 따를 것.
- **`?asof=` 과거 체크는 location 해석보다 먼저 해야 한다** — 순서를 반대로 하면
  no_data로 버릴 조회에도 3.1 MB `/resolve`와 DB 캐시 upsert를 낭비한다.
- **web/mobile 코드는 무변경으로 확인됐다** — `TripWeatherSummary.tsx`,
  `FeatureMapView.tsx` 둘 다 경로·셰입이 그대로라 자동으로 새 소스를 탄다. 단
  metric key 정규화(서버 측)를 빠뜨리면 `TripWeatherSummary.tsx`가 상용 어휘를
  조용히 버린다 — 이미 처리했지만 후속 작업에서 새 metric key를 추가할 땐 이 함수
  (`_normalize_metric`)도 같이 볼 것.
- metric key 정규화는 **안전한 것만** 한다 — `CLOUD_COVER` 등 척도가 다른 건 일부러
  원본 그대로 둔다(틀린 값보다 미인식이 안전). 이 잔여 한계는 문서에 정직하게 남겼다.

**다음 한 작업**: T-363(P4) — Trip view 전환. batch 1회 → `/markers` 1회 + location별
`/forecast` fanout, `card_key := location_id`, 10초 예산·취소 전파, `retired` 판정을
선행 feature batch로 이관. e2e 단언(`trip-detail.e2e.ts` 단건 0회,
`PINVI_LIVE_WEATHER_*` 픽스처)과 `live-mutating-e2e.md` 게이트를 새 호출 모양으로
재정의해야 한다(설계 §3.4).

## 2026-09-17 (claude) — T-361(P2) 완료, T-362(P3) 대기

`app.weather_location_links` + `resolve_weather_location`을 만들었다. 반경 20→50→100km
확대, `source_location_ids` 전체 dedupe 저장, 좌표 변경 시 stale 먼저 커밋 후 재해석.
**아직 어떤 라우터도 안 쓴다.**

다음에 이 영역을 만질 사람이 알아야 할 것:

- `kor-travel-weather`의 `/resolve`는 반경 내 매치가 없으면 **404**를 준다 —
  OpenAPI 스펙에는 선언 안 돼 있는 실제 동작이다(재vendor해도 이 사실은 스펙에 안
  나온다). `KorTravelWeatherNotFound`로 이미 매핑돼 있으니 그대로 잡아 쓰면 된다.
- `WeatherLocationNoData`(반경 100km까지도 매치 없음)는 캐시 행을 **만들지 않는다** —
  같은 feature_id를 또 조회하면 3개 반경을 처음부터 다시 시도한다. 부정 캐싱은
  일부러 안 넣었다(요청받지 않았고, 실측상 커버리지 자체는 충분해 자주 발생할 상황이
  아니다).
- `tests/integration`을 이 worktree에서 돌릴 땐
  `PATH="<repo>/apps/api/.venv/bin:$PATH"`를 앞에 붙여야 한다 — 안 그러면 `alembic`
  실행 파일을 못 찾고 **전부** 즉시 실패한다(내가 만들기 전부터 있던 문제, CI는
  영향 없음).

**매우 중요 — 0101 뒤에 새 Alembic migration을 추가하려면 반드시 함께 고칠 파일이
"5곳" 있다.** M05 activation contract의 "canonical exact head"가 다음 5곳에
하드코딩돼 있고, 하나라도 빠뜨리면 운영 배포/복구 경로 또는 cache-target finalize가
조용히(또는 시끄럽게) 죽는다:

1. `infra/postgres/bootstrap-pinvi-runtime-role.sh` — `apply_runtime_acl_repair()`
   호출부에 새 `if` 블록 추가
2. `apps/api/app/services/cache_target_final_boundary.py` —
   `FINALIZE_SCHEMA_REVISIONS` 튜플에 추가
3. `apps/api/app/models/cache_target_sync.py` — `ck_ktm_ct_boundary_contract`
   CheckConstraint 문자열(모델 선언)
4. `scripts/deploy-node.sh` — N150 fresh 배포 판정 2곳(fresh 확인 + idempotent 재사용
   확인)
5. `scripts/restore-hotswap.sh` — 원칙적으로 **손댈 필요 없음**(아래 참조), 단 설명
   주석은 갱신

**DB CHECK를 넓힐 땐 반드시 `IN (...)`이 아니라 `(a = x OR a = y)` 형태로 쓸 것.**
PostgreSQL이 `IN`을 `= ANY (ARRAY[...])`로 정규화해 `restore-hotswap.sh`의
`pg_get_constraintdef()` 리터럴 LIKE 검증이 조용히 깨진다 — 실측으로 확인했다
(`docs/journal.md` 2026-09-17 후속 항목). 새 migration에 이 CHECK 갱신 DDL도
포함해야 한다(`op.drop_constraint` + `op.create_check_constraint`,
`20260917_0102_weather_location_links.py`의 `_set_boundary_contract()` 참조).

여러 곳이 `tests/unit/test_m05_migration_role_wiring.py`·
`tests/unit/test_migrator_lifecycle_lock.py`같은 golden 테스트로 **정확한 shell
구문·주석 문자열**까지 고정한다 — 구조를 바꿀 땐(`if`→`case` 등) 그 테스트부터
먼저 돌려볼 것. 반대로 `tests/unit/test_tvn40_migration_immutability.py`는 "봉인된
기준선은 바이트 불변, 새 migration 추가는 명시 허용"을 검증하므로 **새 migration
자체는 안심하고 추가해도 된다.**

**다음 한 작업**: T-362(P3) — 단건 `GET /features/{id}/weather`를 flag로 전환. 이번
task에서 처음으로 `kor_travel_weather_client_lifespan`을 `main.py`에 배선하고
`resolve_weather_location`을 실제로 호출하게 된다. provider 우선순위 상수 + `unit`
무가정 매핑 + `?asof=` 축소 반영 + `kind='weather'` feature 마커 분기까지 함께
결정해야 한다(설계 §3.1/§4.6).

## 2026-09-17 (claude) — T-360(P1) 완료, T-361(P2) 대기

`kor-travel-weather` client(`apps/api/app/clients/kor_travel_weather.py`)를 만들었다.
`resolve`/`markers`/`latest`/`forecast` 4개, 인증 없음, strict-decode dataclass DTO,
vendored OpenAPI 스냅샷 SHA-256 드리프트 게이트. **어디에도 배선되지 않았다** —
`main.py` lifespan 등록도 안 했다. 운영 날씨는 여전히 100% `kor-travel-map`에서 온다.

다음에 이 영역을 만질 사람이 알아야 할 것:

- client 메서드는 설계 문서 §2.1의 4개뿐이다. `nearby`/`get_location`/`list_locations`/
  admin 표면은 **의도적으로 안 만들었다** — Pinvi가 쓸 계획이 없다.
- `markers`의 500개 상한은 OpenAPI 스키마에 없다(서버 코드 전용 422). 재vendor해도
  이 숫자는 계약 테스트로 못 잡는다 — `docs/weather-api.md` 서술을 믿고 옮긴 값이다.
- 계약 게이트는 `kor-travel-map` 것보다 훨씬 작다(필드 이름 집합 + query 상한만).
  T-362에서 실제로 배선할 때, 필요하면 타입/format까지 정밀화한다.

**다음 한 작업**: T-361(P2) — `app.weather_location_links` Alembic migration + 좌표→
location 해석기. **`source_location_ids` 전체를 저장·합산해야 한다** — 대표 location만
쓰면 기상청 예보가 조용히 누락된다(설계 §3.3, 실측으로 이미 확인된 함정).

## 2026-09-17 (claude) — 날씨 소스 이관 설계 완료, 구현 대기 (T-359 ✅ / T-360~366 열림)

날씨를 `kor-travel-map` → `kor-travel-weather`로 옮기는 **설계·문서·task를 확정**했다.
코드는 아직 한 줄도 바뀌지 않았고 운영 날씨는 여전히 `kor-travel-map`에서 온다.

정본: ADR-068, `docs/integrations/kor-travel-weather.md`,
`docs/execplan/t-359-weather-source-cutover.md`.

다음에 이 영역을 만질 사람이 **반드시** 알아야 할 것:

- **cutover는 게이트 G-1에 막혀 있다.** `kor-travel-weather`의 전국 KMA 격자 앵커가
  현재 1개(`e2e-seoul`, 테스트 픽스처)뿐이라, 지금 전환하면 대부분 지점에서 기상청이
  아니라 상용 API 예보를 표시하게 된다. **P1~P5는 G-1과 무관하게 진행 가능**하고
  P6(기본값 on)만 막힌다. G-1 해소는 `kor-travel-weather` 저장소 소관이다.
- **대표 `location` 하나만 캐시하면 기상청 예보가 조용히 누락된다.** 실측으로 확인했다.
  `source_location_ids` 전체를 저장·합산해야 하며 회귀 테스트(게이트 B)로 고정한다.
- **`/resolve`는 3.1 MB / 1.9초다.** 좌표 해석 1회용이며 조회 경로에 두면 안 된다.
- 대상 서비스는 **ETag/Cache-Control/rate limit이 없다** — 캐시는 전적으로 Pinvi 책임.
- 일출/일몰(KASI)과 `apps/mobile`은 이관 대상이 **아니다**(모바일엔 날씨 코드 자체가 없다).

**사용자 결정 완료(2026-09-17)** (설계 §7):

1. 과거 날씨 = **C(대상 서비스 보존 연장)**. Pinvi 스냅샷 테이블은 만들지 않는다 →
   게이트 **G-3**. 보존은 **소급되지 않으므로** G-1을 기다리지 말고 지금 요청해 두는
   편이 낫다 — 늦을수록 영구히 잃는 과거 구간이 길어진다.
2. 상용 provider = **처리방침 갱신 후 표시 + 카드에 출처 명시**. 순서 고정 →
   게이트 **G-2**, 작업은 T-366(cutover보다 먼저).

게이트 셋: **G-1**(KMA 커버리지, 외부) · **G-2**(처리방침, Pinvi/T-366) ·
**G-3**(보존 연장 15일 목표, 외부, 반영 예정). Pinvi 측 강제 수단은 T-367 보존 지평
가드(임계 15일). 15일 도달 후에도 그보다 늦게 열람하는 과거 여행은 여전히 `no_data`다.

**다음 한 작업**: T-360(P1) — `kor-travel-weather` client + OpenAPI 생성 DTO + vendored
스냅샷 드리프트 게이트. 배선 없이 머지 가능하다.

## 2026-09-15 (claude) — apps/etl: python-kasi-api async-only 통합 (PR 대기)

`python-kasi-api`가 `AsyncKasiClient`를 없애고 `KasiClient`(async-only)로
통합해, `apps/etl`의 `KasiResource.create_client()`가 Dagster 실행 시
`ImportError`로 죽는 상태였다. import를 고치고 의존성을 floating `@main`에서
정확한 SHA(`bc8fd49...`)로 고정했다. 상세는 `docs/journal.md` 같은 날 엔트리.

다음에 이 영역을 만질 사람이 알아야 할 것:

- **pinvi가 직접 소비하는 `python-*-api`는 `python-kasi-api` 하나뿐이다.**
  나머지(`python-krforest-api`, `python-visitkorea-api` 등)는 전부
  `kor-travel-map`이 provider 통합으로 소유한다 — pinvi에서 건드리지 않는다.
- **`apps/etl`엔 lock file이 없다.** `pyproject.toml`의 git dependency 문자열
  자체(`@<sha>`)가 유일한 재현성 고정점이다. Dockerfile도 `pip install -e .`만
  쓴다.
- **`test_definitions.py`는 resource의 `create_client()`를 실제로 호출하지
  않는다** — 새 `test_resources.py`가 그 사각지대를 메운다.

**다음 한 작업**: PR 머지 후 N150 prod 배포. 배포는 `pinvi-pair rebuild-pinned`
경로를 쓴다(T-VN-...-쪽 pin registry 작업은 별도 세션 기록 참고 — pin 시스템
사용법은 이미 확인됨).

## 2026-09-11 (claude) — maplibre-vworld-react 최신화 완료 (PR #540 머지)

`maplibre-vworld-react` vendored tarball을 최신 `origin/main`으로 갱신했다(maplibre-gl
v5 → v6). CI가 로컬에서 안 보이던 lockfile 불일치 2건을 잡아 함께 고쳤다. 상세는
`docs/journal.md` 2026-09-11 엔트리.

다음에 이 영역을 만질 사람이 알아야 할 것:

- **vendored tarball 갱신 절차는 `docs/integrations/maplibre-vworld.md` §1.1에 문서화돼 있다.**
  트렁크(`F:\dev\maplibre-vworld-react`)가 dirty해도 건드리지 않고 clean clone으로 빌드한다.
- **lockfile을 크게 바꿀 땐 `npm ci`(npm 11)만으로 안심하지 않는다.** Docker build(npm 10,
  `apps/web/Dockerfile`)가 더 엄격하게 self-consistency를 검증한다 — 로컬에서
  `docker build --file apps/web/Dockerfile --target deps ...`로 값싸게 먼저 걸러낼 수 있다.
- **N150에 prod pinvi 스택이 host network mode로 떠 있다.** 격리 e2e를 돌릴 때 기본
  `PLAYWRIGHT_BASE_URL`(12805)이 prod와 충돌한다 — 다른 포트(예: 19805)로 override한다.

**다음 한 작업**: N150 prod 배포(`ktdctl pinvi-pair rebuild-pinned --confirm`) — 진행 중.
그 밖의 열린 작업은 T-320과 M05 계열.

## 2026-09-05 (claude) — T-358 완료: npm 11 상시 + lockfile 무결성 가드 (PR #530 머지)

npm 11을 상시 버전으로 고정하고, T-352가 넣었던 lockfile 무결성 회귀를 복구했다
(100% → 4.8% → **99.5%**). 상세는 `docs/tasks-done.md` 2026-09-05와 `docs/journal.md` 같은 날.

다음에 이 영역을 만질 사람이 알아야 할 것:

- **npm은 11 이상이어야 한다.** `engines.npm >= 11`이고 CI도 `npm@11.19.1`로 고정한다.
  npm 10.9.7은 lockfile 없는 설치에서 arborist 버그로 죽는다.
- **`package-lock.json`을 재생성할 땐 `node_modules`를 먼저 치운다.** 남아 있으면 npm이 디스크에서
  트리를 읽어 `integrity`를 적지 않는다. 전체 `npm install`을 써도 마찬가지다 — 플래그가 아니라
  순서 문제다. 절차는 `docs/dev-environment.md`.
- **`npm run check:lockfile`이 이걸 지킨다**(하한 99%). CI `lint-typecheck-build`에서 `npm ci`
  **전에** 돈다. 실패하면 재생성 절차를 밟으라는 뜻이지 하한을 낮추라는 뜻이 아니다.

**다음 한 작업**: T-320 — SDK 57 development APK(EAS `b3a52da4`)를 VWorld 키가 있는 환경에
설치해 "현재 위치로"가 OS 권한 요청 **전에** 동의를 받는지 확인한다. 실기기/키가 필요해 사람이
해야 하는 부분이 있다. 그 밖의 열린 작업은 M05 계열.

## 2026-09-05 (claude) — T-352/T-353 완료: 모바일 SDK 57 (PR #528 머지)

모바일을 **Expo SDK 57 + RN 0.86.3**으로 올리고 **EAS Android development 빌드 성공**으로
실증했다(`b3a52da4`, 19분, APK). 8월부터 동결돼 있던 PR #486은 대체되어 닫았다.
상세는 `docs/tasks-done.md` 2026-09-05와 `docs/journal.md` 같은 날 엔트리.

다음에 이 영역을 만질 사람이 알아야 할 것:

- **`apps/mobile`의 reanimated/worklets는 이제 명시 선언이다.** 전에는 전이 의존으로만 떠 있어
  npm이 늘 최신을 골랐고 그게 T-353의 1차 원인이었다. 버전을 바꿀 땐 root `overrides`의
  `react-native` / `react-native-reanimated` / `react-native-worklets`도 **같이** 움직여야 한다 —
  한쪽만 바꾸면 root와 `apps/mobile`이 갈려 네이티브 모듈이 두 벌이 된다.
- **root `package.json`이 `expo`를 의존한다.** 이상해 보이지만 의도적이다. 없으면 npm이 expo를
  `apps/mobile`에만 중첩시키고, root로 hoist된 `@maplibre/maplibre-react-native`의 config plugin이
  `require('expo/config-plugins')`에 실패해 **`expo config`/`expo prebuild`가 죽는다.**
- **`expo-doctor`의 버전 편차는 `expo.install.exclude`로 명시된 의도적 편차다**(react/react-dom은
  웹과 공유, reanimated/worklets는 hoisting 사유, typescript는 TS 6이 별개 결정). 지우면 21/21이
  깨진다.
- **lockfile을 다시 만들어야 하면 `npx npm@11`을 쓴다.** npm 10.9.7은 lockfile 없는 설치에서
  arborist 버그로 죽는다(T-358). 산출물은 `lockfileVersion: 3`이라 npm 10의 `npm ci`와 호환된다.

**다음 한 작업**: T-320 — SDK 57 development APK가 나왔으므로 VWorld 키가 있는 환경에서
설치해 "현재 위치로"가 OS 권한 요청 **전에** 동의를 받는지 확인한다. 그 밖의 열린 작업은
T-358(npm 설치 경로)과 M05 계열.

## 2026-09-02 (claude) — T-357 admin 후속 완료 (PR #516 머지)

T-356 후속 3건을 PR #516으로 머지했다(squash `301aafe4`): 모달 경계 eslint 가드,
`features` 표 헤더 정렬의 서버 정렬 연동, 수요 없는 admin 모듈 3개 정리 +
`Section`의 `SectionCard` 위임.

검증: CI 블로킹 4종 pass, 로컬 4종(tsc / lint 0 error / vitest 165 / build 57쪽),
**N150 격리 e2e 169 passed / 0 failed**(체크아웃 SHA 가드 통과, 운영 스택 무영향).

적대적 리뷰 2회차가 P0 1건을 잡았다 — **`serverSort` 헤더가 두 번째 클릭부터 죽었다.**
TanStack Table은 `sortDescFirst:false` + `enableSortingRemoval` 기본값(true)에서 desc 다음
상태로 "제거"(빈 배열)를 돌려주는데, 어댑터가 `if (!first) return;`으로 그걸 삼켰다.
서버 정렬 모드에서는 `enableSortingRemoval={false}`를 넘겨 3-state 순환 자체를 끈다.
회귀 테스트는 **수정을 되돌려 실제로 실패하는 것을 확인**하고 넣었다.

다음에 이 영역을 만질 사람이 알아야 할 것:

- **`Section`은 이제 `SectionCard`(KTM 카드 언어)다.** 자식 간격은 `CardContent`의
  `space-y-4`가 소유한다 — 자식에 `mb-3`/`mt-3`을 직접 달면 28px로 겹친다(T-357에서 4곳 제거).
- **헤더에 버튼이 필요한 패널은 `Section`의 `actions`를 쓴다.** 이 슬롯이 막혀 있어서
  `integrity`·`provider-sync`가 손으로 박스를 만들었고, 그래서 한 화면에 패널 언어가 두 벌
  남아 있었다. `SectionCard`는 원래 이 슬롯을 갖고 있었고 어댑터만 막고 있었다.
- **`tests/AdminSectionContract.test.tsx`가 렌더 계약을 잠근다.** 소비처가 60곳이라 위임 대상이
  바뀌면 전부가 한 번에 움직인다. 표 flush(일반)와 프레임 유지(높이 제한)가 서로 반대인 점에
  주의.

## 2026-09-02 (claude) — T-356 admin UI 정렬 완료 (PR #515 머지)

admin 화면을 kor-travel-map admin과 색상톤만 빼고 일치시킨 작업을 PR #515로 머지했다
(`agent/claude-admin-ui-parity`, 커밋 12건). 상세는 `docs/tasks-done.md` 2026-09-02와
`docs/journal.md` 2026-09-01 엔트리.

검증: CI 블로킹 체크 13종 pass, 로컬 4종(tsc / lint 0 error / vitest 152 / build 57쪽),
API pytest unit 1333, 모바일 tsc clean, **N150 격리 컨테이너 e2e 169 passed / 0 failed**
(운영 스택 무영향 — 운영 repo 브랜치 전환 없음, 운영 컨테이너 9개 그대로).
전문 리뷰어 2명 적대적 리뷰 + 교차검증 2회(2차 NO-GO → P0/P1 수정 후 해소).

다음에 이 영역을 만질 사람이 알아야 할 것:

- **모달 스택이 둘이다.** admin은 base-ui(`components/admin/ui/dialog` 등), 사용자 표면은
  `lib/useModalDialog`. 한 화면에서 섞으면 focus trap과 `inert` 스냅샷이 서로를 덮는다.
  DESIGN.md에 명문화했고 현재 혼용 0건이며, T-357에서 `eslint.config.mjs`의
  `no-restricted-imports` 양방향 가드로 강제한다. **가드는 전이 도달 집합을 손으로 적은
  목록**(`MODAL_STACK_MODULES` 17개)이라 사용자 표면에 새 모달 컴포넌트를 만들면 여기에도
  넣어야 한다 — `components/ui/Dialog` 하나만 막으면 `trips/ConflictDialog` 경유로 우회된다.
- **폼 모달의 `hasUnsavedInput`은 "전환 전에 없던 닫기 경로가 새로 생긴 곳"에만 건다.**
  "폼이면 보호"로 잡았다가 전에도 Escape로 닫히던 모달까지 막아 새 회귀를 만들었고 N150 e2e가
  잡았다. 지금 걸린 4곳(pois 생성, trips 생성, trips/[id] POI, pois/[id] 운영작업)이 그 기준이다.
- **Tailwind v4의 `@layer`는 네이티브 캐스케이드 레이어다.** 유틸을 이겨야 하는 앱 레벨
  오버라이드는 레이어 밖(unlayered)에 둬야 한다 — specificity로는 안 된다.

남은 후속: 상세 페이지의 `detail-list`/`json-viewer` 확대 적용, 아직 소비처가 적은
`stat-strip`·`multi-filter-combobox`. (서버 정렬·헤더 정렬 통합과 eslint 모달 가드는
T-357에서 끝났다. `tabs`는 T-356 모달 수렴에서 이미 소비처가 생겼다.)

## 2026-09-01 (claude) — M05 재개: pair 재핀 후 rotate→rebuild→one-shot 순서

Map 쪽 두 수리(#1128 packaging, #1129 permit head-인지)로 pinned rebuild가
generation 2a246fbf로 완주했다. 이 브랜치가 pair를 Map 2845e142로 재핀한다.
다음 한 작업: 머지 → Manager `pin rotate-pair`(Map 2845e142 / PinVi 새 커밋,
pinset 변경) → `run-pinned-rebuild-once`(Map 이미지는 캐시 재현) → committed
generation 갱신 → `run-m05-isolated-e2e-once` 정확히 1회.

## 2026-08-29 (codex) — M05 execution identity v6로 terminal 반복 제거

같은 Map·PinVi pair에서 Docker Manager 코드만 고쳤을 때도 v5 `pinset_sha256` terminal block이 그대로 남아
문서 전용 source revision을 바꿔 새 후보를 만드는 반복을 확인했다. 이를 우회하지 않는다. Map·PinVi source
materialization identity인 v5 pinset은 과거 registry/history/block 증거와 함께 보존하고, trusted Manager release
revision을 추가로 결박한 v6 execution identity를 새 execution ledger·terminal block·generation binding의 정본으로
도입한다.

Manager revision은 operator CLI·환경 입력이 아니라 trusted installer의 `.ktdm-source-revision`과
`.ktdm-release-manifest.json`이 exact match할 때만 인정한다. PinVi isolated admission과 activation attestation은
Map/PinVi source SHA·v5 pinset·Manager revision·v6 execution digest를 모두 exact 대조한다. 따라서 Manager-only
fix는 새 immutable execution candidate가 되지만, 동일 v6 execution은 계속 한 번만 실행할 수 있다. terminal raw
output은 완주 전까지 gitignored local forensic 문서에만 상세 기록한다.

## 2026-08-29 (codex) — M05 terminal 반복의 다음 입력

PinVi runtime source `3b9d60261ea69318270392291103b88ff9ed0a6e`는 Map `86d38d46…`과 결박한
`9b6eab1e…` candidate에서 PinVi 기동 전 Map host-loopback health transport terminal을 만났다. 서로 다른
세 이전 candidate도 같은 위치에서 종료했으므로 PinVi의 admission, provenance, consumer 동작은 아직 실행되지
않았으며 원인으로 단정하지 않는다. 다음 source는 Manager `bc99ce1…`의 bounded transport retry와 exact-head
CI·전문 적대 리뷰가 충족된 뒤 `ktdctl pin rotate-pair`로만 다시 결박한다.

## 2026-08-28 (codex) — M05 attestation provenance를 committed Map runtime에 재결박

PinVi M05 attestation은 Map source revision과 image identity를 exact pair로 검사한다. committed generation의
Map source는 `9c64e862…`, API image는 `2260ec…`, UI image는 `5dc547…`인데 기존 pair는 이전 source/image를
고정해 fail-closed하므로, 이 generation을 provenance source로 재결박했다. 이후 main rebase로 PinVi source
identity가 바뀌었으므로, rebase된 exact PinVi source와 Map `9c64e862…`의 새 Manager pinset에서만 다음 trusted
candidate를 정확히 한 번 실행하고 M04/M05 activation을 진행한다. 기존 `030b12fc…`은 재실행하지 않는다.

`6269138f…`은 구조화된 journal/manifest를 남기지 못한 pre-journal 단회 시도로 보존하며, 원문 stderr는 읽지 않는다.
동일 pinset을 재실행하지 않고, 다음 PinVi source와 Manager pinset에서 root-owned structured result launcher를 통해서만
후보 상태를 판정한다.

`53d4639f…`도 재실행하지 않는다. 이 후보는 trusted release가 launcher execute bit을 보존하지 않아 admission 이전에
끝났고 durable output·ledger·raw stderr가 없다. installer 보정 뒤 다음 PinVi source와 새 pinset만 허용한다.

## 2026-08-28 (codex) — v2 permit candidate committed generation 확인

Manager `519edd9…`, PinVi `69a5ac65…`, Map `9c64e862…`의 pinset `030b12fc…`은 trusted n150
release에서 `rebuild-pinned --confirm --json`을 정확히 한 번 실행해 committed generation이 됐다. Map
application head는 `300`, Map Dagster head는 `29b539ebc72a`, PinVi head는 `20260824_0101`이며, 이
pinset은 재실행하지 않는다. 다음 한 작업은 같은 committed candidate에서 root-owned isolated M04 승인 →
Map rebind → PinVi terminal receipt/Map ACK → M05 read-only browser E2E와 signed activation attestation을
완료하는 것이다. 이 기록은 새 provenance 재결박 전 generation의 결과이며, `030b12fc…` 재실행 근거가 아니다.

## 2026-08-28 (codex) — scoped v2 permit으로 external membership cleanup 승인

사용자의 완주 지시에 따라 target 밖 stale membership 철회는 Manager root-owned v2 permit에
`revoke_external_memberships` scope가 있을 때만 수행한다. permit은 transaction·pinset·PinVi DB identity와 함께
결박되며, PinVi는 version·필드 수·scope가 정확히 일치하지 않으면 reset을 거부한다. 실제 PostGIS 회귀는 target이
external role에 주어진 경우와 external role이 target에 주어진 경우 모두에서 target membership만 사라지고 두 external
role이 남음을 확인한다.

## 2026-08-27 (codex) — target 내부 membership grantor 과잉 차단 보정

`b22bfb8c…` candidate는 정확히 한 번 실행되어 `map_runtime_ready` reset intent 뒤
`role_catalog_reset_failed/foreign_membership` terminal로 보존됐다. receipt는 raw catalog를 열지 않고 fixed enum만
기록했다. 이는 target 네 role 내부 membership의 `grantor` provenance까지 외부 dependency로 취급한 과잉 차단이다.
reset은 roleid/member가 모두 target four-role이면 grantor와 무관하게 수용하고, 어느 한쪽이라도 target 밖에
닿으면 계속 `foreign_membership`으로 fail-close한다. target 내부 edge는 같은 transaction의 `DROP ROLE`과 함께
제거된다. PinVi unit 19건과 PostGIS integration 1건, 두 전문 적대 리뷰 GO를 확인했다. 다음 한 작업은 새
PinVi revision을 Manager pinset에 결박하고 n150 official rebuild를 정확히 한 번 실행하는 것이다.

## 2026-08-27 (codex) — reset isolation refusal의 안전한 원인 분류

`31fe73ad…` candidate는 정확히 한 번 실행되어 `map_runtime_ready`의 reset intent 뒤
`role_catalog_reset_failed/target_not_isolated` terminal로 보존됐다. raw psql 출력·stderr·catalog 값은
읽지 않았다. PinVi reset transaction은 이제 같은 ACCESS EXCLUSIVE proof-to-mutation 경계 안에서
identity·namespace·extension·object·role dependency를 고정 enum 하나로만 분류해 root-owned result
receipt에 쓴다. Manager는 그 enum만 strict parse해 terminal journal에 기록한다. PinVi unit 19건,
PostGIS integration 1건, Manager focused 회귀 170건을 통과했다. 다음 한 작업은 두 전문 적대 리뷰와
CI 뒤 새 PinVi revision을 pinset으로 결박하고 n150에서 새 후보를 단 한 번 실행하는 것이다.

## 2026-08-27 (codex) — identity DTO 경계 보정 뒤 새 candidate 준비

`37932169…` candidate는 reset one-shot 전 identity admission에서 terminal 처리됐고 재시도하지 않는다.
Manager가 live database identity를 journal DTO로 정규화한 뒤 비교하도록 보정했으며, PinVi source는 이 terminal
기록을 포함하는 새 immutable revision으로 회전한다. 다음 한 작업은 새 PinVi revision으로 Manager pinset을
회전하고 재리뷰·CI를 확인한 뒤 n150에서 새 pinset을 정확히 한 번 실행하는 것이다.

## 2026-08-27 (codex) — reset 결과 영수증 회귀 추가

fresh role-catalog reset은 Manager-owned `0600` result file에만 transaction/pinset-bound fixed JSON을 쓴다.
실제 Compose 회귀는 strict target isolation 거부와 성공을 각각 그 영수증으로 확인했으며, raw stdout/stderr는
판정 계약 밖에 둔다. 다음 한 작업은 이 새 immutable PinVi revision의 전문 재리뷰·CI 완료를 확인하고,
Manager가 source pin을 회전한 뒤 새 candidate에서만 n150 official rebuild를 한 번 실행하는 것이다.

## 2026-08-27 (codex) — template0 fresh reset candidate 재결박

`68d99705…` n150 candidate는 `map_runtime_ready` 뒤 role-catalog reset terminal로 끝났으며 재시도하지 않는다.
두 전문 리뷰가 Manager default `template1`과 PinVi strict empty-catalog reset의 불일치를 P1으로 판정했다.
Manager는 PinVi create에만 `--template template0`을 추가했고, PinVi source에도 같은 precondition을 명시했다.
두 새 source revision의 검증·리뷰·trusted deployment 뒤에만 새 pinset official candidate를 한 번 실행한다.

## 2026-08-27 (codex) — fresh role catalog reset의 type-only residue P1 보정

전문 데이터 계약 리뷰에서 기존 target-empty 검사가 relation/procedure만 보므로 `public` enum·domain·type
같은 namespace object가 남아도 reset이 진행될 수 있는 P1을 확인했다. reset transaction은 이제
`pg_namespace`와 `pg_depend`도 ACCESS EXCLUSIVE로 잠그고, system/temp namespace 밖을 참조하는
dependency가 하나라도 있으면 role mutation 전에 거부한다.

실제 PostGIS 16 Compose 회귀는 Manager application-300과 같이 target DB를 `template0`에서 다시 만든 뒤,
stale generated four-role membership/`SET ROLE`과 public enum을 넣었다. enum이 있는 reset은 generic failure로
끝나고 네 role은 변하지 않았으며, enum 제거 뒤 reset은 네 role만 제거했다. normal open→seal 뒤
sealed verifier는 canonical을 반환했다. 다음 한 작업은 두 전문 리뷰의 재승인 뒤 이 immutable revision을
PinVi draft PR에 push하고 Manager pinset을 새 SHA로 회전하는 것이다.

## 2026-08-27 (codex) — M05 sealed verifier의 fresh target-state 순서 정합화

n150의 새 `06045da…` candidate는 PinVi DB drop/create 뒤에도 `pinvi_role_open`에서
`role_topology_noncanonical`로 terminal 처리됐다. DB reset은 cluster-global PostgreSQL role catalog의
membership·role setting을 제거하지 않고 normal bootstrap은 expected edge만 GRANT하므로, 과거 terminal
candidate residue가 fresh database에서도 strict gate를 막는다. 해당 candidate는 재실행하지 않는다.

다음 한 작업은 새 PinVi source에 target-empty/foreign dependency preflight를 가진 fresh-only exact four-role
catalog reset one-shot을 두고, Manager가 durable intent 뒤 이를 role open 직전에만 호출하도록 별도 pinset으로
회전하는 것이다. `DROP OWNED`/전역 role reset/old journal 재개는 금지한다.

n150의 `52c6e538…` candidate는 historical/partial catalog에 sealed 후조건을 적용해 v8 journal 전
fail-close했다. `app_ownership`은 fresh role bootstrap이 만든 뒤 migration이 채우는 target-state predicate라
기존 DB admission에 적용하면 안 된다. PinVi source 계약은 sealed verifier의 불변식·read-only 보장은 유지하되,
Manager가 DB reset 뒤 role open → admin/migration bootstrap → seal 및 PinVi head 확인 뒤, runtime start와
manifest commit 전에만 호출하도록 명시했다. verifier 원문·reason enum은 receipt/CLI에 저장하지 않고 terminal
class만 owner-only journal에 남겨 같은 pinset 재시도를 막는다.

다음 한 작업은 이 문서 revision과 Manager의 순서 보정 PR을 각각 두 전문 리뷰·검증·draft PR로 고정하고,
새 PinVi revision으로 계산한 immutable pinset에서만 trusted n150 official rebuild를 한 번 실행하는 것이다.

## 2026-08-27 (claude) — T-355 배포 게이트 P0 완료, M05 activation은 codex 진행 중

PR #487(codex/pr477-followup)이 merge된 직후 확인해보니, PR #487 이전에 별도로 발견해 뒀던
배포 게이트 bare-call errexit P0 3건(`scripts/deploy-node.sh`/`scripts/docker-app.sh`)이 codex의
재작성에도 고쳐지지 않은 채 `main`에 남아 있었다. T-355로 등록하고 별도 PR #498로 분리 수정·
검증(sed 재현 + unit 139건)·merge까지 완료했다(자세한 내용은 `docs/tasks-done.md` 2026-08-27,
`docs/journal.md` 동일 날짜 참고).

M05 activation의 다음 코드 작업(Map provenance consumer·vendor 정합화, n150 live E2E 전 단계)은
codex가 계속 진행 중이다(아래 codex 엔트리, `docs/tasks.md`의 `T-VN-M05-ACTIVATION` 선점 참고).
이 흐름과 겹치는 파일은 건드리지 않는다 — 다음에 이어받을 사람은 먼저 codex의 진행 상태(열린 PR,
살아있는 프로세스)를 확인하고, 별도로 분리 가능한 gap이 있는지부터 찾는다.

## 2026-08-27 (codex) — M05 provenance consumer·vendor 정합화 진행

Map `main` merge `cf65e97345b5792420cfbc994e49ce6a7e3cd650`의 Admin/full OpenAPI를 PinVi vendor와
M05 pair에 `0a1548a94c80bab1af6ab79c10b6f07eba32450adccd8ec2751a8c5256144c1d`로 다시 고정했다.
attestation은 opaque `feature_id`와 canonical `feature_uuid`를 다른 축으로 다루며, 후자는 M05
manual/old UUID 양쪽과 대조하고 검증된 값을 receipt에 기록한다. service/user artifact와 service
release pin은 바이트가 불변이므로 유지했다.

다음 한 작업은 대상 unit·contract/format gate와 source artifact byte equality를 통과시키고, 문서·pair
정합성을 재검토한 뒤 PinVi draft PR을 원격 checkpoint로 push하는 것이다. 새 Map/PinVi source를 묶는
runtime image digest와 n150 M05 live E2E는 Docker Manager의 immutable candidate build 뒤에만 실행한다.

## 2026-08-26 (codex) — M05 sealed role topology verifier P1/P2 보정 완료

`PINVI_ROLE_TOPOLOGY_VERIFY_ONLY=1` verifier와 normal bootstrap final gate가 예전처럼 서로
독립된 aggregate predicate 사본을 갖지 않도록 `evaluate_role_topology` 하나로 결박했다. common
evaluator는 mode별로 normal `t`/`f` 또는 sealed diagnostic의 ordered record를 내고, 모두
`BEGIN READ ONLY` catalog query 뒤 `ROLLBACK`으로 끝난다. 즉 verifier 추가는 normal role
reconciliation·open→admin→seal lifecycle과 policy source of truth를 분리하지 않는다.

shell parser는 exact `canonical|` 또는 fixed 10-enum의 strictly increasing
`noncanonical|…`만 JSON으로 재구성한다. empty·unknown·duplicate·역순·multiple record와
unexpected status는 raw output을 전달하지 않고 `verification_unavailable`으로 닫힌다. disposable
PostGIS 16 lifecycle proof는 canonical 및 fixed 10-enum 전체를 실제 catalog mutation으로
falsify하고, 각 verifier 실행 전후 확장 fingerprint가 같은 것을 확인했다. focused unit 13건과
integration 1건이 통과했고 두 전문 적대 리뷰는 P0/P1 없음으로 GO를 냈다.

다음 작업은 PinVi draft PR을 rebase·보안 점검·push·CI 완료 뒤 병합하는 것이다. 그 뒤 별도
Manager PR에서 새 PinVi revision을 immutable pinset으로 회전하고 host-network sealed verifier를
failure attribution으로만 실행한다. 기존 d9 journal은 재개하거나 source를 끼워 넣지 않으며, 새
candidate로만 final rebuild를 재개한다.

## 2026-08-26 (codex) — M05 sealed role topology 읽기 전용 진단 착수

Manager의 exact d9 후보는 `map_runtime_ready` 뒤 `pinvi_role_open` 및 failure cleanup
`pinvi_role_seal`에서 같은 `role_topology_noncanonical`로 중단됐다. 이는 Manager
endpoint/credential 결선이 아니라 PinVi bootstrap script가 role·membership·schema·ACL을
변경한 뒤 하나의 aggregate predicate를 false로 평가한 경우다. 현재 후보를 재실행하면
원인을 좁히지 못한 채 cluster-global PostgreSQL catalog를 다시 root 권한으로 바꾸므로
금지한다. admin one-shot은 실행되지 않았고, d9는 M05 activation이나 Map acceptance의 증거가
아니다.

다음 작업은 PinVi source에 sealed-only, `BEGIN READ ONLY`의 typed topology verifier를
추가하는 것이다. 결과는 role/database 이름·OID·ACL 값·DSN·password·raw stderr 없이 fixed JSON
reason enum만 낸다. strict topology 정책을 낮추거나 stale membership을 자동 삭제하지 않는다.
source가 바뀌면 Manager pinset과 candidate identity도 바뀌므로, old d9 journal을 이어 쓰지 않고
별도 Manager PR과 새 candidate를 사용한다. 설계는
[`t-vn-m05-role-topology-verifier.md`](execplan/t-vn-m05-role-topology-verifier.md)다.

## 2026-08-26 (codex) — PR487 N150 fixed-name 충돌 해소 중

새 `0dcaba0a` N150 fresh 시도에서 기존 manager의 stopped `pinvi-app-dagster`가 발견되어
fail-closed로 중단됐다. 운영/manager 컨테이너와 운영 DB는 건드리지 않았다. Compose의
Dagster/observability `container_name`을 `PINVI_DOCKER_PROJECT` 기반으로 바꾸고 wrapper가
interpolation 값을 전달하도록 보완했다.

**다음 한 작업**: 이 보완을 commit/push하고 새 exact head로 N150 fresh `0100→0101` 및 Admin
live UI를 통과시킨 뒤 두 전문 리뷰·CI green을 확인하고 PR #487을 머지한다.

## 2026-08-26 (codex) — PR487 2차 리뷰 지적 반영 중

두 전문 리뷰가 정확한 `90e958885..5316b807`에서 P1을 추가로 찾았다. 직접 migration/runtime
entrypoint의 N150·fresh-stack 우회와 accepted ADR-022의 Odroid 복구 지시를 닫고, direct Compose의
legacy 외부 DB·host port·원격 Docker target 및 fixed-name 충돌도 fail-closed로 보강했다. 로컬
targeted suite는 `112 passed, 2 warnings`다.

**다음 한 작업**: 변경을 commit/push한 새 exact head에서 N150 fresh `0100→0101` deploy/smoke와
실제 Admin UI 2건을 재실행하고, 두 전문 리뷰의 P1=0·GitHub CI green을 확인한 뒤 PR #487을 머지한다.

## 2026-08-26 (claude) — T-351 머지 완료 (통합 테스트 CI 4-shard 분리)

`pytest tests/integration`(684건, 91개 파일)이 계속 자라 T-348로 job timeout을 올려도
(15→35분) 구조적으로 재발하던 문제를 `pytest-split`으로 해결했다. `lint-typecheck-test`의
`pytest (integration)` 스텝을 떼어내 독립된 `integration-test` matrix job(`group: [1,2,3,4]`)
으로 병렬 실행하고, `aggregate-ci.yml`의 `requiredChecks`에 `integration-test (1)`~`(4)`를
추가해 게이트가 4개 shard를 모두 기다리게 했다(안 하면 이 파일이 이미 여러 번 겪은 "게이트가
실제로 안 기다려서 항상 green" 맹점 재발). `.test_durations` 캐시가 없어 테스트 개수 기준
균등 분할(그룹당 171개)이다. PR #495 CI에서 4개 shard가 2m53s~5m28s로 병렬 green, Aggregate
CI gate가 가장 느린 shard까지 정확히 기다려 통과 확인 후 머지(`0b94cfd9`).

**다음 한 작업**: `docs/tasks.md`에 남은 T-3xx가 없다(T-320/T-352/T-353은 Expo 업스트림
대기, T-349는 T-VN-M05-ACTIVATION 완료 대기). 다음에 착수할 만한 것은 (a) 업스트림 확인 —
`expo-modules-core@latest`의 `react-native-worklets` peer 범위가 `react-native-reanimated`
요구치(`0.12.x`)를 포함하는지, `T-VN-M05-ACTIVATION`(codex 선점)이 끝났는지 재확인, (b) 새
`.test_durations` 캐시를 만들어(`pytest --store-durations`) T-351의 count 기반 분할을
duration 기반으로 재분배(현재도 정상 동작하지만 shard 3가 유독 오래 걸림 — 5m24s~5m28s,
1번은 2m36s~2m53s로 편차가 큼).

## 2026-08-26 (codex) — PR487 리뷰 차단 해소 진행

exact head `e442cc63`에 대한 두 전문 리뷰에서 외부 DB 주입, fresh-stack 재사용, 포트 검증,
N150-only 실행, ADR-039 충돌이 P1으로 판정되어 코드를 fail-closed로 보강하고 현재 문서를
ADR-067 기준으로 정리했다. 신규 회귀 포함 운영 unit 53건과 shell/Compose/diff 검증은 통과했다.

**다음 한 작업**: 변경을 커밋·push한 뒤 N150 fresh deploy/migration/smoke와 authenticated Admin
live UI를 exact head로 통과시키고, 두 전문 리뷰와 CI green을 확인한 뒤 PR #487을 머지한다.

## 2026-08-26 (claude) — T-350 머지 완료 (기존 PR #485의 main 이탈 충돌 해소)

이전 세션(다른 Claude 세션, PR #485)이 이미 구현·CI green 상태로 올려둔 T-350(retention
`executing` 배지 경과시간 실시간 갱신, `apps/web/app/(admin)/admin/retention/page.tsx`에
`executing` run이 있을 때만 도는 1초 `setInterval`)을 머지했다. 그 사이 T-354/T-349 관련
PR 4건(#489·#490·#492·#493)이 먼저 merge돼 PR #485가 `main`과 충돌(`docs/tasks-done.md`)
상태가 됐다 — `origin/main`을 브랜치에 merge해 두 항목을 정확한 시간순(T-354 "(2)" 위,
T-350 원본 무접미사 아래)으로 정리하고, 나머지 대량 파일(T-354의 44개 컴포넌트 리팩터 등)은
git이 자동 병합했다. 병합 뒤 `apps/web` typecheck·lint(경고 4건, 기존/무관)·build(webpack)
전부 재검증 통과, CI(e2e 2m58s, lint-typecheck-build 2m55s, Aggregate CI gate) green 확인 후
머지(`d8d9db07`).

**다음 한 작업**: T-320/T-352/T-353(Expo 업스트림 대기)과 T-349(M05 activation 대기)가 모두
막혀 있고 T-350도 끝났다. 남은 열린 T-3xx는 `T-351`(통합 테스트 스위트 CI job 샤딩 — 스코프가
커서 별도 설계 필요)뿐이다. `T-VN-M05-ACTIVATION`(codex 선점) 또는 `T-353`(Expo 업스트림)이
풀리면 그쪽을 우선 재개한다.

## 2026-08-26 (codex) — PR487 운영 게이트 보완 및 Odroid 퇴역 결정

PR #477의 후속 운영 게이트 PR #487을 최신 `origin/main`에 리베이스했다. exported Compose
dotenv 값이 외부 DB URL/host port guard를 우회하지 않도록 parser를 보완했고, Web/Dagster
runtime에도 `PINVI_ENVIRONMENT`를 주입해 `down/reset` identity 검증이 정상 동작하도록 했다.
사용자 결정에 따라 ADR-067을 추가해 Odroid 실행·배포·복구·UPS 경로를 영구 퇴역시키고 N150
단일 운영 문서·doctor·live gate로 정리했다.

**다음 한 작업**: 변경을 커밋·push한 뒤 exact head에 대한 전문 적대 리뷰 2건, N150 격리
fresh deploy/migration/smoke, authenticated Admin live UI를 재실행하고 CI green 후 PR #487을
머지한다. PR #477 자체는 이미 머지 완료다.

## 2026-08-26 (claude) — T-349 시도, T-VN-M05-ACTIVATION 가드로 블록 확인

T-349(`app.retention_runs` single-executing 불변식 DB defense-in-depth)를 새 Alembic
마이그레이션(`uq_retention_runs_single_executing` partial unique index)으로 구현하고
PR #491을 올렸으나, `tests/unit/test_tvn40_migration_immutability.py`의
`test_active_migration_artifacts_are_complete_and_digest_guarded`(PR #466)가
`alembic/versions/`에 `20260824_0100`/`20260824_0101` 두 파일만 있어야 한다고 고정해 둬서
CI가 실패했다. `docs/tasks.md` 상단의 "현재 선점: T-VN-M05-ACTIVATION" 공지와 같은 맥락의
의도적 가드로 판단 — M05 activation이 끝나 그 가드가 풀리기 전에는 새 마이그레이션을 병합할
수 없다. PR #491은 닫았고, 마이그레이션·회귀 테스트 코드는
`agent/claude-t349-retention-unique-index` 브랜치에 보존했다. `docs/tasks.md`의 T-349 항목에
이 블로커를 기록했다(PR #492 머지 완료).

**다음 한 작업**: T-320/T-352/T-353(Expo 업스트림 대기)과 T-349(M05 activation 대기)가 모두
막혀 있으므로 `T-350`(retention 배지 경과시간 미갱신 — 브라우저로 먼저 재현 확인 후 착수)을
집어 든다. `T-351`은 CI job 구조 변경이 필요해 스코프가 더 크다. `T-VN-M05-ACTIVATION`
(codex 선점) 또는 `T-353`(Expo 업스트림)이 먼저 풀리면 그쪽을 재개해도 된다.

## 2026-08-26 (claude) — T-354 Next.js 16 업그레이드 머지 완료

`apps/web`을 Next.js 15 → 16(Turbopack)으로 올리고 PR #489를 머지했다(`c4656dc8`).
첫 push의 CI e2e 49건 실패는 Next 16 Turbopack 프로덕션 번들러가 `vworld-map-web`
(vendored `maplibre-vworld-react`, ADR-046)의 모듈 그래프를 청크로 나누는 과정에서 생기는
런타임 버그(`Module ... was instantiated ... but the module factory is not available`)
때문이었다 — 지도를 렌더링하는 모든 페이지가 크래시했고, 지도가 없는 페이지는 전부
정상이었다. 로컬 재현 3회 결정적이었고 `next build --webpack`으로는 크래시가 사라졌다.
`apps/web/package.json`의 `build` 스크립트를 `next build --webpack`으로 고정해
CI·`apps/web/Dockerfile` 양쪽을 커버했다(**ADR-066**). 재push 후 CI 전체(e2e 3m51s 포함)
통과, 사용자 승인 후 머지 완료.

**다음 한 작업**: `docs/tasks.md`의 열린 T-3xx를 이어 진행한다. `T-320`/`T-352`는 별도
브랜치(`agent/claude-t352-expo-sdk57`, draft PR #486)의 `T-353`(Expo SDK 57 업그레이드가
`expo-modules-core`/`react-native-worklets` 버전 스큐로 네이티브 빌드 불가)이 업스트림에서
풀릴 때까지 진행 불가 — 재개 전 `expo-modules-core@latest`의 `react-native-worklets` peer
범위가 `react-native-reanimated`가 요구하는 `0.12.x`를 포함하는지 먼저 확인한다. 아직 안
풀렸으면 `T-349`(retention advisory-lock defense-in-depth 마이그레이션, 작음, 안 막힘)나
`T-350`(retention 배지 경과시간 미갱신 — 브라우저 재현부터)을 집어 든다. `T-351`은 CI job
구조 변경이 필요해 스코프가 더 크다.

## 2026-08-26 (codex) — Manager host-network role bootstrap endpoint 결선

Manager의 fresh pinned rebuild는 host network에서 PinVi runtime-role one-shot을 실행해야 하지만,
병합된 M05 script는 Compose 내부 `app-postgres:5432`만 사용할 수 있었다. script에
`PINVI_DB_HOST`/`PINVI_DB_PORT`를 추가하되 기본값은 기존 `app-postgres:5432`로 유지하고,
허용 endpoint 쌍을 `app-postgres:5432`와 dedicated loopback `127.0.0.1:12800`으로만 제한했다.
host·port 값은 PostgreSQL 연결 전에 함께 검증하고, caller가 준 `PGHOSTADDR` 등 libpq 접속 변수도
비우므로 임의 DB endpoint로 root bootstrap credential을 보내지 않는다.

**검증**: Linux에서 endpoint 허용/거절과 `PGHOSTADDR` 무력화를 포함한 M05 role-wiring 회귀 및
API unit 전체 `1291 passed, 1 skipped`, Ruff/format, shell syntax, `git diff --check`를 통과했다.
pytest의 Windows TEMP mount capture 오류는 Linux `/tmp`를 명시해 정상 test capture 경로로
검증했다.

**다음 한 작업**: 이 upstream PR의 전문 적대 리뷰·CI를 마친 뒤 Manager가 separate runtime/migrator
credential과 `127.0.0.1:12800` endpoint를 frozen Compose에 결선하는 후속 PR을 작성한다. 그 두 PR이
병합·재핀되기 전에는 n150 rebuild를 재시도하지 않는다.

## 2026-08-26 (codex) — PR #477 rebase 후 최종 검증 진행

최신 `origin/main`으로 rebase한 PR #477의 fresh `0100`/`0101` 경계를 보강했다. 공통 catalog
fingerprint가 특수 schema object와 ACL 표현 drift를 검증하고, managed topology는 admission fence와
함수 owner·operator까지 포함한다. managed bootstrap은 role topology 검사 전에 `ops` schema를
`migration_owner` 소유로 확보한다. deploy fallback은 원래 API/Dagster container/image를 이름까지
보존하고 새 rollout의 readiness·Docker healthcheck·smoke 통과 뒤에만 폐기하며, one-shot migrator
seal 재시도를 fail-close로 보장하고, Web도 같은 snapshot/복구 대상에 포함한다. runtime
container 탐색은 Compose project/service label과 pre-deploy 이름 제외를 사용한다.

Compose 통합 검증은 실제 `app-db-runtime-role` → API image build → `app-migrator alembic upgrade head`
→ role seal 순서를 실행해 fresh `0100/0101` version row·schema owner·권한 경계를 확인한다. managed/fresh
경로에서는 DB owner와 `app`/`ops` owner의 분리를 bootstrap·0101·통합 회귀에 결박하고, verified legacy
handoff의 pre-convergence `app_owner = database_owner` 상태는 별도 조건으로 허용한다. API Docker
healthcheck와 readiness에는 `/health/db`를 포함하고, reset의 운영 환경 판정은 env-file 값을 우선한다.

운영 fallback은 migration 전 실행 중인 writer의 snapshot 이름을 먼저 예약 검사해 stale snapshot
충돌이면 기존 writer를 중지하지 않는다. 새 API/Web/Dagster가 부분 기동한 뒤 실패하면 pre-deploy
snapshot이 아닌 새 writer만 제거하고, 기존 Dagster가 실행 중이었다면 `PINVI_ENABLE_DAGSTER=0`이어도
복구 기동한다. 기존 Dagster가 있는 상태의 build/pull과 rollout은 flag가 꺼져 있어도 Dagster image를
함께 준비·검증하고 최종 `/server_info`·Docker health를 다시 확인한다. provenance 검증 함수는
label이 같은 stopped container를 임의 삭제하지 않으며, invocation 시작 시 보관한 ID와 비교해
이번 실행의 새 writer만 rollback한다. N150 문서와 migration 예시는 manager의 pinned pair
lifecycle 경로로 정렬했다. ADR-065의 migration owner database CREATE 문구도 실제 ACL 정책과
일치하도록 정정했다.

**검증**: M05 PostgreSQL 통합 `32 passed, 1 warning`, Compose migrator lifecycle `1 passed`,
API unit 기준선 `1287 passed, 3 warnings`, 관련 정적·provenance·lifecycle·설정 테스트 `91 passed`,
strict mypy `236 source files`, Ruff/format, Python compile, shell syntax, `git diff --check` 통과. 두
DB 전문 적대 리뷰는 GO였고 운영 리뷰의 P1 지적을 현재 작업 트리에 반영했다. 새 커밋 기준 두
전문 적대 재리뷰와 GitHub API/Web CI, N150 live admin 인증을 다시 확인해야 하며, live E2E gate는
아직 통과하지 않았다. `apps/api/uv.lock` 사용자 변경과 N150 운영 DB는 계속 보존한다.

**다음 한 작업**: `uv.lock`을 제외한 운영 복구 보강을 검증·commit/push하고 최신 HEAD 기준 두
전문 적대 리뷰, GitHub API/Web CI, N150 live E2E를 재확인한다. 모든 gate가 green일 때만 PR #477을
merge한다.

## 2026-08-25 (codex) — M05 P1 fence·one-shot·legacy ACL 재보강

적대 재심이 발견한 네 P1을 반영했다. `pg_database` authority proof보다 먼저 5초
`lock_timeout`을 설정하고, legacy handoff는 advisory serialization lock → timeout →
database identity proof → connection fence 순서로 고정했다. 일반 `app-migrator`는
`PINVI_MIGRATOR_DATABASE_URL`을 더 이상 받아들이지 않으며 wrapper가 이를 fail-close하고
one-shot user/password만 사용한다. role bootstrap은 새 password를 열기 전에 기존 migrator
LOGIN/CONNECT와 backend를 항상 회수·검증한다. legacy profile은 receipt fingerprint 재검증
전 `app` ACL/default ACL을 바꾸지 않고, canonical owner 수렴 후 `0101` 안에서만 runtime grant를
복원한다.

**검증**: 정적 테스트 35건, PostgreSQL fence·legacy ownership integration 3건, Docker migrator
lifecycle 1건, `0101` 통합 PostgreSQL 24건, API unit 1,271건, Ruff/format, strict mypy
235 source files, shell/Compose 검증을 통과했다. Windows mount 임시 디렉터리의 mode 보존 한계는
`TMPDIR=/tmp` Linux 재실행으로 분리 확인했다.

**다음 한 작업**: 이 보강을 최신 `main`에 rebase·push한 뒤 두 전문 적대 재심과 GitHub CI를
통과시키고, 격리 N150 paired live browser E2E를 실행한다. 모두 green이 되기 전에는 PR #466
merge나 production DB mutation/M05 activation을 하지 않는다.

## 2026-08-24 (codex) — M05 Alembic `0100/0101` rebaseline 최신 main 통합

사용자가 과거 Alembic 이력 호환을 종료하기로 결정했다. N150 운영 DB를 읽기 전용으로
확인한 결과 PostgreSQL 16의 `20260821_0061`이며 실제 app 데이터가 있고, M05 객체는 아직
없다. 최신 `main` 리베이스에서 post-`0061` location-audit·동의 이력·좌표 출처 migration을
M05의 옛 `0062~0064` 번호와 함께 하나의 final head로 접었다. ADR-065에 따라 active graph는
새 설치용 `0100` 기준선과 이 upstream 변경·M05를 함께 적용하는 `0101` 하나만 남긴다.
`20260824_0065`의 좌표 출처 계약도 `0101`에 통합했고, final-boundary pin과
`ck_ktm_ct_boundary_contract`는 최종 `0101`에서만 재결박한다. N150의 read-only `0061`
catalog fingerprint preflight, 통합 `0101` fresh bootstrap·`0061` rebaseline rehearsal,
focused PostgreSQL 회귀 147건과 fresh migration·artifact immutability 회귀 17건을 통과했다.

**다음 한 작업**: 두 전문 적대 리뷰와 N150 paired browser E2E, GitHub CI를 확인한 뒤 draft
PR #466을 병합한다. production DB mutation과 M05 activation은 별도 승인 전까지 하지 않는다.

## 2026-08-24 (codex) — M05 root-only hotswap 실행 경계

M05 staging/production hotswap은 draft PR #466에서 root-only launcher와 static JSON config로
입력을 봉인했다. caller 환경 변수·caller PATH·Python site 설정은 trusted DB URL, role, source
identity, backup 경로를 바꿀 수 없고, drain proof도 exact operation UUID·snapshot digest·target
identity·15분 TTL로 한 번만 소비된다. root wrapper 이전의 bare command PATH lookup도 제거했다.

**상태**: 자동 rollback·candidate 삭제를 제거하고 forensic lifecycle을 실제 mutation 경계에
결박했다. 현재 `0101`은 CONNECT release와 같은 DB transaction에 append-only release receipt를 남기며,
root recovery는 `fence_release_intent`의 raw marker/history binding·receipt·catalog topology가 모두
일치할 때만 acknowledgement를 기록한다. M05 activation은 계속 `false`다.

**검증**: M05 관련 unit 96건, 실제 PostgreSQL schema-swap preflight 8건, Alembic receipt
migration/ACL/append-only integration 5건, PostgreSQL 16 recovery authority proof를 통과했다.

**다음 한 작업**: 최종 적대 재리뷰 결과를 반영해 최신 `main`으로 rebase·push한 뒤, N150 live UI
E2E와 GitHub CI가 모두 green인 것을 확인하고 draft PR #466을 병합한다. 운영 DB의 실제 schema-swap은
별도 운영 변경 승인 없이는 실행하지 않는다.

## 2026-08-22 (codex) — Map #1051 service 계약 재vendor 준비

Map PR #1051에서 갱신된 service OpenAPI가 PinVi vendor와 달라졌음을 byte 단위로 확인했다.
현재 Map service artifact는 `db319a4798229098d04e68e3ac64338183ad547f` 기준이며 SHA-256은
`99ba6c178bf55401d3e1bb638a01b96f66bbac38d604534aa126a70f4be53d3d`다. 기존 PinVi
`e1152a…` vendor는 1,000,000 item/512 MiB와 typed `410`이 없는 이전 계약이었다.

이번 branch에서는 service 스냅샷·일반 provenance·runtime/CI hash pin·M05/cache-target/feature
request 계약 테스트와 현재 문서를 함께 재고정한다. Map #1054의 full/admin artifact도
`fadc029c`/`2c02ecfe…`로 재vendor했지만 service provenance revision은 #1051을 가리킨다.
새 exact pair의 CI·두 전문 적대 리뷰·격리 live proof 전에는 receipt를 `complete`로 올리거나
production sync를 켜지 않는다.

**다음 한 작업**: draft PR의 CI와 두 전문 리뷰를 통과시킨 뒤, Map #1054 admin 및 #1051
service vendor를 함께 반영한 T-VN-41C paired acceptance 전제와 남은 M05 activation 조건을 대조한다.

## 2026-08-22 (codex) — M04 Feature request 이름 정리

범용 Feature request queue의 설정·상관관계 식별자에서 Pinvi 제품 접두사를 제거했다.
`KOR_TRAVEL_MAP_FEATURE_REQUEST_TOKEN`과 `request_id`를 `.env`/compose·서비스 client·검증
테스트에 일관되게 적용했으며, Map HTTP body/header 계약은 그대로 유지했다.

**다음 한 작업**: 이 consumer 중립화 PR의 두 전문 적대 리뷰와 CI를 통과시킨 뒤, T-VN-41-F1J-D
격리 compatible-pair rehearsal을 재개한다.

## 2026-08-22 (codex) — T-273 보류 및 작업 원장 정합성 정리

T-VN-40과 T-VN-M04는 양 저장소 merge·paired acceptance·격리 browser evidence를 확인해
`docs/tasks-done.md`로 옮겼다. 이미 완료된 T-321도 열린 원장에서 제거했다. T-273은 geofence
운영 설정과 전용 staging Web/API가 준비될 때까지 보류로 이동했으며, T-274 릴리즈는 그 뒤에
진행한다. T-323은 E2E required check 승격 여부를 결정하는 별도 열린 작업으로 유지한다.

**다음 한 작업**: geofence 운영 적용 조건을 충족한 뒤 T-273 live gate를 N150/staging에서 재실행한다.
그 전까지 M05 activation은 `false`로 유지한다.

## 2026-08-21 (codex) — Hallmark Admin M04/M05 반응형·접근성 정비

M04 제안 검토와 M05 참조 조정 증거 dialog가 재렌더·breakpoint 변경 뒤 현재 보이는 trigger에도
focus를 되돌리고, background inert와 root scroll lock을 안전하게 정리한다. 모바일 Admin nav는
독립 가로 scroll rail로 남기면서 dialog open 때 root width에 전파하지 않는다. N150 격리
Playwright 전체 M04/M05 browser E2E 19건과 두 전문 적대 리뷰 P0/P1=0은 통과했다.

**상태**: 전문 적대 리뷰 P0/P1=0과 GitHub CI green이 확인됐고, PR #462가 2026-08-21
merge됐다.

## 2026-08-21 (codex) — T-VN-M05 fresh paired 브라우저 증거 완료

최신 M05 draft head의 fresh isolated PinVi DB에서 runtime role의 x_extension 권한을
USAGE만으로 확인하고, 일반 POI 생성과 alias-map UUID shadow 이관을 성공시켰다. 이어 같은
격리 Map/PinVi pair에서 M04 관리자 브라우저 승인 → Map manual_request final 승인 → Dagster
candidate → Map rebind decision → PinVi applied receipt/영향 행 1건 → Map ACK → M05 관리자
브라우저 receipt 검증을 끝냈다. 두 브라우저 E2E는 모두 통과했다.

**다음 한 작업**: 현재 draft PR의 CI와 두 전문 적대 리뷰를 최종 확인한다. green/GO 상태가
확정되면 M05는 merge 대기 상태로 두고 Hallmark audit/redesign을 별도 작업으로 시작한다.

## 2026-08-21 (codex) — M05 final-boundary head 재결박

M05 `0061` head의 append-only trigger enforcement를 final boundary의 service pin과 DB CHECK에도
같이 반영했다. 이로써 head 전진 뒤 finalization이 fail-closed로 영구 중단하던 CI 회귀를 닫는다.
표적 Postgres 테스트 5건은 통과했다.

**다음 한 작업**: 이 보정을 최신 main에 rebase·push하고 PinVi CI를 확인한다. 이어 Map CI와
N150의 격리 paired browser E2E가 모두 성공하기 전에는 M05 activation이나 Hallmark 재설계를
시작하지 않는다.

## 2026-08-21 (codex) — T-VN-M04/M05 paired live browser evidence

M04 관리자 승인부터 Map rebind, PinVi applied receipt, Map ACK와 M05 관리자 읽기 전용 화면까지
같은 N150 격리 stack에서 실제 browser E2E로 확인했다. receipt action·Feature 쌍·영향 행 수는
definition list의 정확한 label/value DOM 쌍으로 검증한다.

**다음 한 작업**: fresh runtime role이 app.trip_day_pois를 정상 변경하도록 x_extension schema
USAGE를 bootstrap/migration에 영구 부여하고 fresh DB paired E2E를 재확인한다. 그 전에는 M05
activation과 Hallmark 재설계를 시작하지 않는다.

## 2026-08-21 (claude) — T-321 완료(전제 정정 + CI 실행 범위 교정)

**방금**: "vitest가 워커 실패 파일을 조용히 건너뛰고 exit 0"이라는 T-321의 전제가 틀렸음을 적대적
리뷰가 밝혔다 — vitest는 unhandled error로 실패시키고, 실제 문제는 요약 줄의 과소 집계다. 오인의
원인은 `bash -lc "...; echo $?"` 하네스가 바깥 셸의 `$?`를 치환해 항상 0을 보고한 것이었다. 리포터
가드는 철회하고, 조사 중 드러난 진짜 구멍만 고쳤다: `packages/{domain,schemas}`의 104테스트가 CI에서
한 번도 실행되지 않던 것을 루트 `npm test`로 교체해 보호 범위에 넣었다.

**다음 한 작업**: T-273(v1.0.0 E2E/Live gate) — 남은 hard blocker는 geofence 운영 설정이다.
모바일 후속(T-311/318/319/320)과 T-323(e2e를 required로 올릴지)은 별도 PR로 분리해 뒀다.

## 2026-08-21 (claude) — T-VN-42 종결(공개 `status` 제거)

**방금**: Map 3축 cutover로 의미를 잃고 항상 None으로만 남아 있던 공개 `status`를 서버 스키마 3곳과
Zod 미러 3곳(detail-card는 각각 5·7 arm 동시)에서 제거했다. 저장소 안 소비처는 DOM 속성 1곳뿐이라
표시 동작 변화는 없고, 재도입은 선언 등호·OpenAPI 부재·Zod shape 3중 게이트가 막는다. admin 축
3건은 #443·#456이 이미 흡수했으므로 이걸로 T-VN-42가 닫힌다.

**다음 한 작업**: T-273(v1.0.0 E2E/Live gate) — 남은 hard blocker는 geofence 운영 설정이다.
모바일 후속(T-311/T-318/T-319/T-320)과 T-321(vitest 조용한 누락)은 별도 PR로 분리해 뒀다.

## 2026-08-21 (codex) — T-VN-M05 runtime DB owner 분리

M05 evidence는 runtime non-owner/non-superuser login에서만 API/Dagster가 접근한다. owner URL은
`app-migrator` migration/restore one-shot에만 두며, runtime이 trigger disable·owner `SET ROLE`·replica
bypass를 할 수 없다는 실제 PostgreSQL integration test를 추가했다. Map permanent pairing fault는
external code를 노출하지 않는 fixed health enum으로 기록되고, enabled state에서는 dedicated readiness가
503으로 전환된다. disposable source→fresh target의 actual no-owner restore에서도 evidence row 1건,
runtime query, trigger disable/direct update 거부를 확인했다. mock E2E는 configured isolated port에서
자체 Next server를 띄운다.

**다음 한 작업**: 이 DB role/restore 보강을 전문 적대 리뷰로 재검증하고, exact Map/PinVi draft pair를
N150 isolated stack에 올려 M04 request → M05 decision → PinVi receipt/UI → Map ACK browser E2E와
실제 `pg_dump → pg_restore --no-owner --no-privileges` runtime-role drill을 완료한다. 그 전 activation은
계속 `false`다.

## 2026-08-21 (codex) — T-VN-M05 적대 재심 보정

M05 local evidence는 동일 blocked observation을 중복 append하지 않고, `ENABLE ALWAYS`
append-only trigger와 strict ACK cursor를 사용한다. Map 401/403/422/503 pairing fault는 worker를
정지하고 health에만 비밀 없는 fault를 표시한다. admin evidence page는 DB pagination과
applied/blocked terminal shape validation을 쓴다. single-role fresh restore는 schema ownership을
확인하고, 분리 role은 `PINVI_RESTORE_APP_ROLE` grant를 다시 적용한다.

**다음 한 작업**: 전문 적대 재심 결과를 반영하고 exact Map/PinVi draft pair의 N150 격리 stack에서
M04 request → M05 Map decision → PinVi receipt/UI → Map ACK 실제 browser E2E를 실행한다. 이 전에는
activation을 계속 `false`로 둔다.

## 2026-08-21 (codex) — T-VN-M05 reconciliation evidence admin 읽기 경계

admin/operator가 terminal receipt, blocked observation, row-level impact를 읽는 전용 API/UI를
추가했다. 이 화면은 Map subscription/lease/ACK를 바꾸지 않으며, blocked event를 applied로
표시하지 않는다.

**다음 한 작업**: curation receipt-bound·미종결 suggestion·동시 consumer race를 실제 PostGIS
통합 검증으로 보강하고, 13805/N150 격리 UI E2E의 서버 응답 문제를 해결한다. PostGIS 7건과
fresh destination no-owner restore drill은 통과했다. activation은 전문 적대 리뷰와 paired live
E2E가 끝날 때까지 `false`다.

## 2026-08-21 (codex) — T-VN-M05 PinVi local receipt·worker 구현

Map `037e24698f74e2067ea7c8572b044076dc0ac89c` exact service vendor를 기준으로
`20260821_0060` append-only migration, strict read/ACK transport, event UUID advisory lock local
projection과 default-off paired worker를 구현했다. final local receipt commit 전에는 Map ACK을
호출하지 않으며 partial pair 등 unsafe row는 immutable blocked attempt로만 남긴다.

**다음 한 작업**: admin evidence read UI와 curation receipt-bound/nonterminal target/race/restore
검증을 보강한다. M05 activation은 PinVi consumer/UI, N150 격리 paired live E2E, no-owner restore
drill, 전문 적대 리뷰가 모두 끝날 때까지 `false`다.

## 2026-08-21 (codex) — T-VN-M05 Map delivery 계약 재vendor

Map PR #1029 head `037e24698f74e2067ea7c8572b044076dc0ac89c`의 full/service/user OpenAPI를
Pinvi vendor와 byte 단위로 대조했다. SHA-256은 각각
`697a08c475fc28ba730af1dd14da89998a3a56cafbfb7676bfb3fa4a0b9ef6fd` /
`e1152a058e176f4f3aaeb4bb0965434f657601639786463f873ac82c6f3018eb` /
`489b05d3e62e3531233e3e7eb8c97f9ddf92aa1ecf1573b7557a5951e7f6a61b`다. M05 delivery 표면이
포함된 full/service vendor와 release/provenance/CI digest를 정확히 갱신했다.

**다음 한 작업**: vendored service 계약으로 Pinvi M05 reconciliation consumer와 admin UI를 구현한다.
그 뒤 exact draft pair의 isolated mutating UI E2E와 실제 `pg_restore --no-owner --no-privileges`
drill을 모두 통과하기 전에는 activation receipt를 계속 만들지 않는다.

## 2026-08-20 (codex) — T-VN-M04 범용 Feature 요청 큐 소비자 전환

Map draft PR #1029 rebased head `fa6d0d3d10456401993e12bb5f726abad4bce413`의 full/service/user
OpenAPI가 Pinvi vendor와 byte-exact함을 다시 확인했다. SHA-256은 각각
`590f49d1c4abe6558cf46da5a4a4b6b787bb007c3194c07f343f97a3b6b8d9be` /
`c878531af2acdea0a25861d81f2e87f4768244d8ff37b94cb610194e3db85c96` /
`489b05d3e62e3531233e3e7eb8c97f9ddf92aa1ecf1573b7557a5951e7f6a61b`로 바뀌지 않았다.
vendor bytes는 수정하지 않고 Admin/ops/user/service/feature-request의 source/release pin과 packaged
service provenance만 새 head로 옮겼다. 관련 contract test `67 passed`, 변경 Python Ruff check/format,
provenance JSON/hash와 세 profile `cmp` 검증을 통과했다.
`new_place` 승인은 별도 `KOR_TRAVEL_MAP_FEATURE_REQUEST_TOKEN`으로
`POST /v1/service/feature-requests`에 suggestion UUID를 body `request_id`와 `Idempotency-Key`에 함께
제출한다. `pending` receipt는 Pinvi `approved`, verified `exact_conflict`는 `duplicate`로만 전이한다.
전달한 `X-Request-Id`는 HTTP call log와 Map `meta.request_id`에 정확히 일치해야 한다. 헤더가 없으면
middleware가 생성한 응답 request ID를 audit·Map 호출에 재사용한다. 409·422·전송/5xx·응답 계약 오류는 Pinvi row/ref/audit를 보존해 재시도할 수 있다. correction/closure는
기존 admin PATCH/DELETE 자격과 경로를 유지하며, 두 client는 유형별로만 지연 해석한다.
Map success envelope의 좌표는 JSON number만 허용하고 correction marker palette는 `P-01`~`P-16`으로
동기화했다.

Map의 요청 큐 좌표 상한 39.5를 Pinvi `new_place` 입력(Pydantic/Zod)에 맞춰, 나중에 승인 불가능한
제안이 쌓이지 않게 했다. 기존 범위 밖 row는 Map 호출 없이 명시 422로 남겨 관리자가 거절/재접수할 수
있고, 신규 장소 재시도는 저장된 immutable payload만 사용한다. Map #1029와 Pinvi #458은 draft이므로
production completion receipt는 만들지 않는다. queue 전용 live-mutating spec/runbook은 추가했지만,
Map API가 떠 있는 compatible draft pair가 없으므로 N150 UI E2E는 아직 실행하지 않았다.
현재 PinVi worktree의 격리 `127.0.0.1:13805` mock UI E2E는 3건 통과했으나 Map live 증거로
대체하지 않는다.

**다음 한 작업**: draft PR #458의 rebased-head provenance CI와 전문 적대 재심을 통과시킨다. 그 뒤
compatible draft pair로 N150 격리 UI E2E를 실행한다.

## 2026-08-19 (codex) — T-VN-42 Admin 계약 소비 폐쇄

PR #451이 user OpenAPI 재vendor뿐 아니라 3축·bitemporal consumer 수정까지 이미 병합했음을 확인해
중복 cherry-pick을 중단했다. 남은 Admin 3건을 후속 변경으로 닫았다. Map
`da2c740aa4b4239821075519959c38534cc65d2f`의 Admin OpenAPI 전체 파일(SHA-256
`22e3f2f0…746d32`)을 vendor하고, feature 목록/상세/weather path·security·query·응답 shape를 CI에
고정했다. weather-values는 비공개 feature도 읽는 Admin 전용 최신 카드 경로로 전환했으며, upstream에
없는 `asof`는 최신값으로 가장하지 않고 422로 거부한다. 상세의 `state_transitions`/`curations`는
Python/Zod를 거쳐 실제로 투영하고 Web에 실제 개수를 표시한다. stack 재리뷰에서 발견한 weather metric
provenance 손실을 닫아 dataset ID/key/display name과 `known_at`을 BFF·Zod·Admin 표에서 보존한다.
같은 metric/time이지만 dataset 또는 forecast style이 다른 행은 전체 identity의 React key/test id로
분리하고 3행 E2E로 고정했다. `curations`는 producer 전체 내부 view가 아니라 상세 표시용 안정 subset임을
schema·계약 테스트·문서에 고정했다.

작업 전 `/mnt/f`의 Pinvi 미사용 생성물과 병합 완료 worktree를 정리해 약 3.4 GB를 확보했고,
깨진 Codex worktree를 최신 `origin/main` 기준으로 재생성했다. 비밀 설정·세션·backup이 있는 기존
내용은 `/mnt/f/dev/pinvi-codex-orphan-20260819`에 보존했으며 자동 삭제하지 않는다.

**현재**: 전문 적대 리뷰와 필수 원격 CI를 통과한 draft PR #443 head `cbdf2815`를 T-VN-42 브랜치에
stack 병합했다. 하나의 Admin OpenAPI byte snapshot 위에서 #443의 ops gate와 #456의 feature gate를 함께
유지하며, PR #456 base를 #443 브랜치로 바꿔 선행 순서를 명시한다.

**검증**: 결합 API unit 365 passed, feature/provider-sync integration 48 passed, feature integration 재검증
16 passed, API Ruff/format/mypy(222 files), schemas Vitest 16 passed, schemas/Web typecheck와 Web
lint/Prettier 통과. API 전문 리뷰의 weather provenance·curation subset P2를 닫고 재검증했으며, 프론트
전문 리뷰의 provenance 표시·행 identity P2를 전체축 key/test id와 3행 E2E로 닫았다.

**다음 한 작업**: draft PR #456 exact head의 프론트 재리뷰와 필수 원격 CI를 통과시킨다. 공개 응답의
항상-null `status` 제거는 web/mobile 소비자를 함께 옮겨야 하는 breaking cutover이므로 별도 PR로
진행한다.

## 2026-08-19 (codex) — PR #443 Map ops 삼중항 계약 복구·게이트 추가

**방금**: draft PR #443을 최신 main에 올리고 Map Admin OpenAPI의 실제 생성 계약에 맞춰 dataset grid,
pipeline list/detail, update request frozen membership을
`provider_dataset_id × sync_scope × operation_key`로 정렬했다. null `operation_key` scope-rollup 실행,
`is_active`, schedule `dagster_operation_key_tag`, refresh `effect=none`, 폐기 vector 제거를 반영했다.
Web Zod와 provider 행 key/test id도 같은 삼중항을 사용한다. Map
`da2c740aa4b4239821075519959c38534cc65d2f`의 전체 Admin OpenAPI(SHA-256 `22e3f2f…`)를 vendor하고
ops 소비 경로·인증·query·schema·폐기 필드 부재를 31개 계약 테스트로 고정했다.

**적대 리뷰 반영**: 1차 API 리뷰에서 `operation_member_id`가 job UUID가 아니라
dataset-membership UUID라는 P1을 찾아 update root/request member와 import-job member/cancellation job
topology를 분리했다. 대체 API 전문 리뷰의 P2에 따라 test fixture도 membership/job UUID를 분리하고,
projected job UUID와 membership UUID를 비교하던 거짓 불변식을 제거했다. 프론트 전문 리뷰 P2는 형제
operation 행을 화면에 표시하고, null과 문자열 `none`이 충돌하지 않는 typed row key/test id 및 E2E로
닫았다.

**검증**: ops projection unit 216 passed, API unit 1,013 passed(로컬 최신 Map user spec 신선도 1건은
T-VN-42 범위라 별도 확인), Admin OpenAPI gate 31 passed, provider-sync integration 32 passed, schemas
Vitest 3 passed, schemas/web typecheck와 Ruff/Prettier 통과. 배포 선행조건은 Map 삼중항 release와
docker-manager draft PR #170 merge·배포다.

**다음 한 작업**: 최종 필수 CI를 통과한 뒤 `agent/codex-tvn42`/draft PR #456으로 돌아가 stack한다.

## 2026-08-19 (claude) — T-310 Dev Client smoke(에뮬레이터) 완료

**방금**: PR #446의 남은 완료 조건인 Dev Client smoke를 Android 에뮬레이터(API 35)에서 돌렸다.
날짜 검증·POI 재정렬 롤백·파괴적 삭제 확인·예산 검증 네 항목이 통과했고, 위치 동의 gate만 로컬
VWorld 키 부재로 런타임 확인을 못 해 코드 경로 확인으로 대체했다. smoke를 막던 react 핀 불일치
(RN 0.85.3 렌더러는 19.2.3 정확 일치 요구, 저장소는 19.2.6 + `expo.install.exclude`가 검증을 가림)를
같은 브랜치에서 고쳤다. WSL Metro ↔ Windows 에뮬레이터 절차는 `apps/mobile/README.md`에 고정.

**다음 한 작업**: T-273(v1.0.0 E2E/Live gate) — 남은 hard blocker는 geofence 운영 설정이다.
모바일 후속(T-311 expo-doctor 3신호 · T-318 `expo start` hoisting · T-319 실패 문구 · T-320 위치 동의
gate 런타임 확인)은 별도 PR로 분리해 뒀다.

## 2026-08-19 (claude) — T-316 Hallmark 종결(PR #455 머지)

**방금**: Hallmark 감사(13 critical · 26 major · 19 minor, 7표면)의 마지막 조각을 닫았다. ① `@pinvi/api-client`
요청 수명 계약 — 타이머가 body 소비 완료까지 유지, abort가 전 생애주기 전파, 타임아웃을 `status: 0`으로
서버 확정 4xx와 구분(408이면 Idempotency-Key가 폐기돼 큐레이션 import가 중복 실행), 장시간 admin 호출은
클라이언트 예산 해제, `Dialog.onCancelBusy`로 취소와 함께 탈출구 제공. ② 모달 격리 — body portal + 스택
인지형 배경 inert, `RestoreHotswapDialog` 수렴(407→265줄)으로 손복사 셸 0건. ③ 파괴적 액션 —
`window.confirm`/`prompt` 7곳 제거(저장소 전역 0건). ④ 표면 — 여행 상세 4겹 컨테인먼트 해체(320px에서
유효 폭 −35.3%), 지도 상시 dl 삭제, **nav '지도'가 데모 셸을 가리켜 실제 탐색 지도가 도달 불가였던 IA
결함** 교정, DSR/신고 raw JSON → 폼 필드, 법무 65ch·공개 chrome, 설정 4쪽 admin chrome 분리, 파일 상태 UI.
⑤ 44px 미달 컨트롤 53곳 정리 + DESIGN.md 규칙을 lint(`no-restricted-syntax`)가 집행하게 해 재발을 막았다
(T-317 흡수). 적대적 리뷰 3인 반영, 프로덕션 빌드 Playwright 150 passed/1 skipped.

**다음 한 작업**: T-310(PR #446) — `apps/mobile` 실기기 Dev Client smoke를 돌려 issue #215를 종결한다.
그 다음은 T-273(v1.0.0 E2E/Live gate)이며, 남은 hard blocker는 geofence 운영 설정이다.

## 2026-08-19 (codex) — T-VN-41S typed snapshot error 소비

선행 #453이 Map merge `f637f3ad4efa8e601c1aa922ec0aecf624f7bcaf`의 service artifact
(SHA-256 `8019e36f…96431`)를 재vendor·재핀했다. #454는 PinVi transport가 item/byte typed `413`과
request-bound compacted-material typed `410`을 자동 재시도하지 않고 fail-close하도록 회귀 테스트를
보강하고, root `.env.example`의 hash/revision/generation을 같은 final release와 exact 결박한다.

**다음 한 작업**: #454의 원격 CI와 리뷰를 통과한 뒤 새 exact Map/PinVi pair로만 n150 격리 live proof를
만든다. 이전 pair의 live 증거는 이 계약의 증거로 재사용하지 않으며, 새 proof 전 completion receipt와
production sync enable은 금지한다.

## 2026-08-18 (claude) — T-VN-42 라운드 2: 재리뷰 P1 4건 해소

**방금**: `chore/revendor-map-user-spec`(87c3a574 위 미커밋)에서 2라운드 재리뷰 P1을 전부 고쳤다.
① CI red였던 `test_feature_weather_…_naive_asof`를 현재 정책(transport는 naive 거절)에 맞춰 둘로 분리
(naive는 `ValueError` + **요청 미발생**까지 단언 / `known_at` 기본값은 aware asof로 분리). ② admin
weather-values가 `normalize_asof_query()`를 건너뛰어 naive `?asof=`에서 500이던 것을 user 라우터와 같은
helper로 보정(+ 통합 테스트, fake도 transport 정책을 흉내내게). ③ `docs/api/admin.md` §8.1/§8.2를 3축 +
`provider_dataset_id`로 갱신하고 `sort` enum에서 `status` 제거, `versions`/`change_requests`가 항상 빈
배열임을 명시. ④ `/v1/categories` 유령 query — 계약 게이트에 **폐쇄 단언**을 넣고 빠진 10경로를 채웠으며,
"client가 선언되지 않은 query를 보내는지"를 MockTransport로 보는 **반대 방향 게이트**를 신설하고 client에서
`active_only` 전송을 제거했다. 공개 `active_only`는 **유지하되 Pinvi가 `is_active`로 직접 필터**한다
(조사 결과 삭제 전 upstream도 목록을 거른 적이 없다 — 집계 기준만 바꿨다). P2(query-keys 3축 타입 재사용,
e2e fixture 정리, 거짓 0 카운트 칩 제거)도 함께.

**다음 한 작업**: **n150 CI-parity 게이트로 통합 묶음(testcontainers)과 web e2e를 돌린다** — 이 호스트에는
Docker/브라우저가 없어 unit + scratch harness + scratch tsc까지만 실측했다. green이면 PR을 연다(PR은 머지
직전에만). 후속(별건)은 `docs/tasks.md` T-VN-42의 남은 항목: admin weather 경로 전환(비공개 feature 404),
admin OpenAPI 스냅샷 vendoring(= 이번 admin 드리프트가 CI에 안 잡힌 근본 원인), `state_transitions`/
`curations` 투영, 공개 `status` 필드 제거.

## 2026-08-18 (claude) — T-VN-42 Map user spec 재vendor 후속 라운드 2 (적대적 P1 해소)

**방금**: `chore/revendor-map-user-spec`(87c3a574 위 미커밋)에서 리뷰 P1/P2를 고쳤다. ① `status` 절단
회귀방어 — 기본 fixture에서 `status` 키를 빼고 "dto에 남아 있어도 새어 나오지 않음"을 단위+통합에서
따로 단언(투영을 되돌리면 red임을 실측). ② `docs/api/features.md`의 `"status": "active"` 예시 3곳을
`null`로 정정 + §1.1 근거 절 신설 + §2.3에 `asof` ← Map `selected_at`·snapshot 라우팅 명시.
③ **시간대 정책 통일** — transport는 aware만 받고(`_as_aware_utc` 제거), naive 보정은 라우터
`normalize_asof_query()`가 KST로 한다(예전 UTC 해석은 9시간 드리프트). ④ `known_at` kwarg 유지 근거를
docstring에 명시 + 통합 fake 시그니처 정렬, ⑤ `schemas/feature.py` stale 주석 정정, ⑥ query 빈 집합
핀 근거 주석.

**다음 한 작업**: 두 레인을 합친 뒤 **n150 CI-parity 게이트로 통합 묶음(testcontainers)을 돌린다**. 합치기
전 잔여 2건: ① `tests/unit/test_kor_travel_map_client.py`의
`test_feature_weather_defaults_known_at_to_now_and_normalises_naive_asof`가 naive `asof`=UTC라는 옛 동작을
고정하므로 시간대 정책 통일과 함께 교체해야 한다(검증 완료된 교체본 인수인계됨 — naive는
`pytest.raises(ValueError, match="UTC offset")`), ② `api/v1/admin/features.py` weather-values가 `asof`를
`features.py normalize_asof_query()`에 통과시키도록 한다(지금은 naive 입력에서 transport ValueError).
그 뒤 PR을 연다(PR은 머지 직전에만 연다). admin 표면 3축 정렬·유령 query 제거는 병렬 레인이 이미 진행했고,
admin weather 경로 전환·admin OpenAPI vendoring·공개 `status` 필드 제거는 후속 과제로 `docs/tasks.md` T-VN-42에 있다.

## 2026-08-18 (claude) — #444 service provenance 재핀(Map #975 머지 SHA) + Hallmark T-313

**방금**: #444 리뷰 P1(핀이 dangling 커밋) 해소 — Map #975가 `4672aa966cd473f17fd4f69ee8066276f7be900d`로 squash
머지됐고 그 커밋의 `openapi.service.json`이 vendored 스냅샷과 바이트 동일(SHA-256 `c6f9aba6…`)임을 확인해
provenance·runtime contract test·`.env.example` EXPECTED\_\*(stale 값 정정)·CI packaged-provenance digest
(`a6d501b4…`→`a2d3db8e…`)를 함께 재핀했다(PR #449). 병행: Hallmark T-313 토큰 코드모드 89파일(PR #448).

**다음 한 작업**: #449/#448 CI green 후 머지 → **docker-manager pair 재핀**(`MAP_PINNED_RUNTIME_SOURCE`=4672aa96…,
`PINVI_PINNED_RUNTIME_SOURCE`=#449 머지 SHA, `pinset_sha256` 재계산 + trusted release 배포)이 F1J-D n150 격리
rehearsal 재개 전제다. prod 배포는 `~/kor-travel-docker-manager/.env` 소유권(uid 1000, 0600) 복구 대기 →
스냅샷 → `alembic upgrade head`(0050~0059) → `ktdctl pinvi --build` → smoke.

## 2026-08-18 (codex) — T-VN-41 ABC rebase pair 재결박

(**대체됨**: 아래 후보 SHA는 dangling — 현행 핀은 Map #975 머지 SHA `4672aa96…`, 위 항목 참조.)
Map #975 rebase head `e093e5555329234a539a3802566eb5666411b06f`를 PinVi #444 service
provenance·runtime contract·Docker packaged provenance에 함께 반영했다. service OpenAPI SHA-256은
`c6f9aba6ab4b815c394e5e1cb5fb4a2c3488d147d5bb1a7e21b92c1796f4aebd`로 byte-identical하다.

**다음 한 작업**: paired Map/PinVi 원격 CI와 새 exact pair의 적대적 재리뷰를 통과한 뒤 n150
isolated Live UI E2E를 다시 실행한다. 이 후보 증거는 production sync enable·complete receipt 또는
PR 병합 권한이 아니다.

## 2026-08-17 (codex) — T-VN-41 ABC current-main Map artifact 재결박

PinVi #444의 service vendor bytes가 Map PR #975의 현행 service OpenAPI와 이미 같음을
재검증하고, service provenance의 Map release revision을 candidate
`b6685ceb558f41420028e9f1f2488117a73b3e00`로 재고정했다. artifact SHA-256은
`c6f9aba6ab4b815c394e5e1cb5fb4a2c3488d147d5bb1a7e21b92c1796f4aebd`다.

production cache-target sync는 final C7 root enable boundary 전까지 fail-close한다. 후보 live
proof는 `PINVI_ENVIRONMENT=smoke` 격리 stack에서만 실행한다.

**다음 한 작업**: PinVi #444와 Map #975의 paired contract CI 및 적대적 재리뷰를 통과한
candidate만 n150 isolated Live UI E2E에 올린다. 성공 전에는 sync enable·완료 receipt·PR
병합을 하지 않으며, #967은 #975 병합 뒤 재배치한다.

## 2026-08-15 (codex) — PinVi 0053 synthetic catalog forward-upgrade CI 복구

historical 0053 catalog regression은 현재 head를 단순 stamp하지 않고, 0054가 실제로 제거할
당시 physical CHECK 이름·0053 boundary revision과 0057·0059 이전 mapping/backfill guard function을
함께 복원한다. 이로써 0053→0059 forward path가 historical catalog에 없는 후속 object를 남겨
중단하지 않으며, runtime migration 자체가 아니라 CI synthetic fixture만 변경한다.

**현재 상태**: `test_existing_0053_database_receives_0054_undelete_lock`과 canonical importer/receipt
통합 묶음 14개가 통과했다. PinVi API 원격 CI의 integration 재실행 결과를 확인한 뒤 PR의 남은
check를 정리한다.

**다음 한 작업**: PinVi와 Map PR의 원격 CI 완료를 확인한다. 두 PR과 Manager principal 결선이
병합되기 전에는 n150 receipt를 complete로 바꾸거나 legacy source column·route의 물리 삭제를
시작하지 않는다.

## 2026-08-15 (codex) — T-VN-40C notice-plan Web E2E locator 안정화

목록 화면의 canonical backfill 보조 제목이 주 제목과 같은 텍스트를 가져 Web E2E의 role locator가
두 요소를 찾던 문제를 수정했다. 최상위 `h1`의 정확한 이름만 선택하므로 목록·필터·편집 링크
수용 검사가 보조 설명의 문구와 독립적으로 실행된다.

**현재 상태**: PinVi CI의 provenance·formatter gate는 현재 artifact 기준으로 정렬됐고, Web
Playwright 목록 시나리오도 수정 후 통과했다. historical Alembic integration은 forward-only
revision을 downgrade하지 않고 disposable schema를 해당 revision으로 올려 검증한다. Manager PR
#174는 계속 draft·미병합이다.

**다음 한 작업**: PinVi와 Map PR의 원격 CI 완료를 확인한다. 두 PR과 Manager principal 결선이
병합되기 전에는 n150 receipt를 complete로 바꾸거나 legacy source column·route의 물리 삭제를
시작하지 않는다.

## 2026-08-15 (codex) — T-VN-40C canonical curation token scope 결선

PinVi API compose와 sample env가 canonical collection snapshot·cutover mapping의 서로 다른
두 service token을 명시적으로 받도록 했다. 두 원문 token은 API runtime에만 전달하며 web·Dagster와
공유하지 않는다. isolated n150 runner의 Map digest-only 경계와 같은 네 값 결선을 이룬다.

**현재 상태**: Docker Manager PR #174가 Map API digest 두 개와 PinVi API 원문 token 두 개를
같은 immutable release transaction에 주입하도록 구현했지만 아직 draft·미병합이다. PinVi API CI의
service provenance digest도 현재 vendored artifact로 재고정했고, 적용 이력이 있는 Alembic revision은
formatter 대상에서 제외해 byte 불변 경계를 유지한다.

**다음 한 작업**: PR #174 병합 뒤 n150에서 canonical import/backfill live acceptance와 exact paired
receipt를 검증한다. 이 운영 증거 전에는 receipt를 complete로 바꾸거나 legacy source column·route의
물리 삭제를 시작하지 않는다.

## 2026-08-15 (codex) — T-VN-40C legacy admin snapshot runtime 제거

`POST /admin/notice-plans/imports/kor-travel-map-curated-features`와 그 service/client,
vendored admin detail-snapshot 계약·CI 재추출 gate를 제거했다. 신규 Map 큐레이션 입력은
canonical collection import와 sealed mapping 기반 typed backfill뿐이다. 다만
`source_curated_feature_*` 데이터와 legacy integrity 검사는 기존 plan의 backfill을 완료하기 전
제거하지 않는다.

**다음 한 작업**: Map paired receipt를 complete로 결선하고, Manager의 전용 service token/vendor
hash를 배포 이미지에 고정한 뒤 n150에서 legacy plan 전체 backfill→canonical refresh를 검증한다.
이 운영 증거가 없으면 source column·legacy provenance·Map legacy route의 물리 삭제를 시작하지
않는다.

## 2026-08-15 (codex) — T-VN-40C canonical backfill admin UI

notice-plan admin 화면은 `legacy-preflight`를 읽어 ready 여부와 provenance issue를 보여 주고, ready일
때만 legacy plan UUID로 typed backfill을 실행한다. sealed candidate set은 read surface에 노출하지 않으며
server가 command transaction에서 다시 판정한다. UI는 terminal success 및 4xx에서 key를 버리고 다음
explicit action만 새 command로 보내며, transport/5xx에만 same-key replay button을 남긴다. 409은
자동 stale retry 없이 운영자가 preflight를 다시 실행하게 한다.

**다음 한 작업**: legacy curated-feature import route/client/UI를 삭제하고 canonical collection+cutover
backfill만 남긴다. 이 제거는 Map receipt state complete, PinVi production importer routing, Manager
secret/vendor hash 결선 및 n150 live backfill→canonical refresh verification과 한 release choreography로
묶어야 한다. UI browser E2E는 cold Next server 대신 warm CI/n150에서 재실행해 새 preflight/backfill
scenario까지 green을 확인한다.

## 2026-08-15 (codex) — T-VN-40C canonical backfill admin command

admin은 `POST /admin/notice-plans/curation-cutover/backfills`로 sealed legacy plan 하나를 canonical
collection으로 전환한다. request는 plan UUID와 actor-scoped `Idempotency-Key`뿐이며, terminal key는
remote call 없이 `200` exact replay한다. 새 command만 sealed mapping의 collection snapshot을 complete
fetch하고, transaction 첫 SQL의 `SERIALIZABLE` 범위에서 legacy preflight 재검증·backfill/generic
receipt·canonical POI proof·audit을 원자 commit한다. backfill response는 dedicated receipt IDs와 nested
canonical import tuple을 반환하며 HTTP/OpenAPI `201→200`, `404/409/413/502/503`을 고정했다.

**다음 한 작업**: admin UI를 이 typed endpoint로 전환한다. cutover preflight 목록에서 ready plan을
선택하고, terminal 성공 뒤 새 key를 생성하며 `409/413/502/503`에는 stale retry 없이 명시적 재검증을
요구해야 한다. 모든 legacy curated-feature import UI/API caller를 제거하기 전 mocked/live E2E로
legacy source POI 제거·manual POI 보존·canonical refresh를 검증한다.

## 2026-08-14 (codex) — T-VN-40C sealed legacy plan canonical backfill service

`apply_curation_cutover_backfill()`은 remote complete collection snapshot을 받은 다음 새
`SERIALIZABLE` transaction에서 sealed legacy provenance preflight를 다시 실행한다. actor/key와
canonical collection·기존 legacy plan을 advisory/row lock으로 닫고, mapping member와 snapshot
collection UUID를 exact 대조한다. active legacy source POI만 soft-delete한 뒤 manual POI는 보존하고,
generic `cutover-backfill` receipt 및 canonical POI proof와 전용 backfill receipt를 같은 transaction에서
완료시킨다. 재호출은 terminal receipt의 exact generic response만 replay하며, mapping 밖 snapshot이나
중복 canonical plan은 mutation 전에 fail-close한다.

**다음 한 작업**: 이 service를 admin maintenance endpoint로 노출한다. endpoint는 remote fetch 전
terminal idempotency replay를 판정하고, 새 command에서는 snapshot fetch 뒤 transaction 첫 SQL로
`SERIALIZABLE`을 설정해 backfill·admin audit을 원자 commit해야 한다. 새 backfill response/OpenAPI와
HTTP `201→200` replay·`404/409/413/502/503` 오류를 고정한 뒤 legacy importer 제거 단계로 진행한다.

## 2026-08-14 (codex) — T-VN-40C typed backfill receipt boundary

`20260814_0059`은 generic canonical import receipt의 mode에 `cutover-backfill`을 명시적으로
추가하고, 별도 immutable `ktm_curation_cutover_backfill_receipts` relation으로 actor/key,
sealed mapping receipt/member, legacy feature UUID, 기존 plan, terminal generic import receipt를
한 command evidence로 결박한다. terminal trigger는 completed mapping·동일 actor의 completed
generic receipt·legacy UUID→collection mapping·plan provenance를 대조하고 active legacy source
POI가 남아 있으면 rollback한다. manual POI는 provenance 두 값이 모두 `NULL`이므로 이 guard의
삭제 대상이 아니다. cache-target final boundary schema pin도 `0059`로 forward re-pin했으며
downgrade는 fail-close한다.

**다음 한 작업**: remote canonical collection snapshot을 먼저 검증한 뒤, 같은 `SERIALIZABLE`
transaction에서 legacy preflight 재실행→backfill receipt claim→기존 plan/모든 POI lock→legacy
source POI soft delete→canonical POI/import receipt 재생성→backfill terminal seal→audit을 수행하는
typed command를 구현한다. generic import service를 caller payload로 우회하지 않고 sealed mapping
member의 collection ID와 snapshot tuple을 exact 대조해야 한다.

## 2026-08-14 (codex) — T-VN-40C legacy provenance preflight

`inspect_curation_cutover_legacy_provenance()`는 현재 vendored Map release의 completed mapping
receipt와 active legacy Map plan/POI를 읽기 전용으로 대조한다. legacy plan의 UUID 아닌
identity·receipt orphan·UUID 정규화 뒤 duplicate·같은 canonical collection으로 수렴하는 다중
legacy plan과 POI의 partial·blank·parent mismatch provenance를 모두 report하고, 한 건이라도
있으면 `require_ready()`가 fail-close한다. manual POI는 provenance가 둘 다 `NULL`일 때만 보존
대상으로 분리한다. admin은 `GET /admin/notice-plans/curation-cutover/legacy-preflight`로 mutation
없이 이 report를 읽는다. 결과는 ready 여부·sealed receipt/root/count·legacy plan/source/manual POI
count와 각 차단 사유를 함께 반환하며, backfillable candidate identity 자체는 이후 typed command
내부에서만 사용한다.

**다음 한 작업**: typed canonical backfill command를 설계·구현한다. 이 command는 같은
`SERIALIZABLE` transaction에서 preflight를 재실행하고 sealed mapping의 collection별 canonical
snapshot/import receipt를 exact 대조해야 한다. source POI를 legacy item 문자열로 추정하지 않고
canonical collection snapshot에서 재생성하며, manual POI만 보존한다. snapshot·mapping·local
write 중 어느 하나가 drift하면 전체 rollback해야 하며, 이 경계를 통과하기 전 legacy route/column
제거는 금지한다.

## 2026-08-14 (codex) — T-VN-40C Map mapping root capture command

관리자 maintenance endpoint는 전용 `pinvi:curation-cutover:read` client가 읽은 Map mapping
keyset을 `SERIALIZABLE` transaction에서 local receipt로 봉인한다. vendored Map release마다 DB
unique constraint가 sealed root를 정확히 하나만 허용하며, 같은 root/member set의 재호출은 audit나
추가 receipt 없이 `200` replay가 된다. 다른 root·pending row·member drift는 `409`로 fail-close한다.
receipt member insert, terminal completion, admin audit는 같은 transaction이고, cache-target final
boundary schema pin도 `20260814_0058`로 함께 전진했다.

**다음 한 작업**: sealed receipt를 읽는 legacy provenance preflight/backfill command를 구현한다.
기존 `source_curated_feature_id`는 먼저 UUID로 엄격히 해석하고, live plan/POI의 orphan·중복·non-UUID
identity, 동일 canonical collection 다중 plan, receipt root/count 불일치를 모두 보고·fail-close해야
한다. 이 검증을 통과하기 전에는 old admin snapshot route·column·runtime caller를 삭제하거나 canonical
identity로 추정 변환하지 않는다.

## 2026-08-14 (codex) — T-VN-40C local identity mapping receipt seal

Map cutover mapping export는 PinVi DB의 `20260814_0057` immutable receipt로 먼저 봉인한다.
receipt는 Map release revision, root version/root/count를, member relation은 legacy curated-feature
UUID→canonical collection/item UUID와 row hash를 보관한다. pending receipt에만 member를 쓸 수 있고,
completion은 parent/member 행을 함께 잠가 exact count를 검증한다. completed receipt에는 late insert,
update/delete/truncate가 모두 fail-close한다.

**다음 한 작업**: sealed receipt를 유일한 cross-DB evidence로 사용해 기존
`source_curated_feature_*` plan/POI provenance를 exact mapping에 backfill한다. canonical source POI는
collection snapshot에서 재생성하고, manual POI는 유지하며, orphan·duplicate·root/count 불일치는
legacy route/column 삭제 전에 fail-close한다.

## 2026-08-14 (codex) — T-VN-40C Map identity mapping service artifact vendor

Map `e31c1c7374c23f72e32480a4a6412810ceaaccef`가 maintenance fence 전용
`/v1/service/curation-cutover/identity-mappings`를 service contract에 추가했다. legacy
`curated_feature_id`와 canonical collection/item UUID의 immutable mapping을 signed keyset과
closed root/count로 내보내므로 PinVi는 Map DB나 폐기할 admin route에 직접 접근하지 않는다.
service OpenAPI bytes는 `c6f9aba6…aebd`로 재vendor했다.

전용 `pinvi:curation-cutover:read` token client도 snapshot token과 분리했다. 모든 page의
root/count/version, UUID keyset 순서, legacy/item identity의 양쪽 중복을 검증하고, `409`은 전체
재시작한다. token은 다른 Map credential이나 snapshot token을 재사용할 수 없다.

**다음 한 작업**: local immutable mapping receipt를 구현하고, 기존
`source_curated_feature_*` provenance의 정확한 1:1 backfill을 mapping root/count에 결박한다.
누락·중복·checksum 불일치는 legacy 제거 전 반드시 fail-close한다.

## 2026-08-14 (codex) — T-VN-40 authoritative 304 proof·관리 UI 수렴

`20260814_0056`은 `304` fresh-key receipt가 같은 tuple의 이전 authoritative
(`not_modified=false`) proof만 계승하게 하고, legacy terminal response가 현재 DTO에 맞지 않을 때는
raw `500` 대신 typed conflict로 fail-close하게 했다. 0051에서 온 최소 terminal body도 dataful
upgrade 뒤 same-key replay에서 명시적 conflict로 수렴한다. cache-target final boundary pin은 0056으로
함께 전진했으며 downgrade는 계속 fail-close한다.

관리 UI는 Map canonical plan의 source-derived 필드를 비활성화하고 `is_published`만 exact PATCH하며,
source POI의 edit/delete를 숨긴다. 수동 POI 추가·편집·삭제는 유지한다. canonical import는 terminal
성공 및 terminal 4xx 후 command key를 폐기하므로 같은 refresh를 다시 누르면 현재 Map snapshot을 읽는
새 요청이 되고, transport/5xx만 같은 key의 수동 재시도를 허용한다.

**다음 한 작업**: legacy curated-feature importer/UI/API를 canonical collection importer로 완전히 전환·제거하고,
paired deploy receipt·Manager secret wiring·n150 live import/refresh를 완료한다.

## 2026-08-14 (codex) — T-VN-40 canonical importer·관리 UI 보호 경계

관리자 UI와 typed web client를 canonical collection import endpoint에 연결했다. 입력이 바뀌면 새
`Idempotency-Key`를 만들고, `304`·`409`·`413`·Map service 오류를 자동 재시도하지 않는다. 같은 입력의
명시적 재시도만 동일 key를 보존하며 mocked Playwright E2E가 이 흐름을 검증한다.

`20260814_0055`는 terminal response의 plan/source revision·ETag·item-set hash/count를 immutable receipt
tuple과 DB trigger에서 정확히 결박하고, downgrade를 fail-close한다. fresh-key `304`는 현재 POI를 새
정본으로 삼지 않고 같은 Map tuple의 이전 completed receipt proof를 복제한 뒤 현재 canonical POI set과
대조한다. Map provenance plan·POI는 generic admin 수정·삭제·재정렬로 바꿀 수 없고, 수동 POI 및 publish
state만 별도 관리한다. paired service provenance는 Map `a345ae7549aa272d5d40ccaa0898cb6d3967add2`로 재고정했다.

**다음 한 작업**: legacy curated-feature importer/UI/API를 canonical collection importer로 완전히 전환·제거하고,
paired deploy receipt·Manager secret wiring·n150 live import/refresh를 완료한다.

## 2026-08-14 (codex) — T-VN-40 기적용 receipt guard forward 수렴

이전 원격 체크포인트에서 `20260814_0053`을 적용한 개발 DB도 canonical POI undelete lock을
받도록 forward-only `20260814_0054`를 추가했다. 새 revision은 receipt guard와 member guard를
재설치하고 cache-target boundary schema pin을 함께 전진시킨다. 따라서 같은 revision 파일 변경을
Alembic이 0-step으로 건너뛰는 경로 없이 기존 0053 DB와 fresh DB가 같은 terminal seal로 수렴한다.

**다음 한 작업**: canonical collection importer의 plan/POI·receipt·admin audit 단일 transaction과
actor-scoped Idempotency-Key replay/409/304 local tuple 재검증을 구현한다.

## 2026-08-14 (codex) — T-VN-40 paired 문자열·receipt 경합 폐쇄

Map `a345ae7549aa272d5d40ccaa0898cb6d3967add2`의 service OpenAPI를 byte-exact로
재vendor하고 snapshot client에 `theme_slug 128`, `theme_name 200`, `title 300`,
`edition_key 100`을 동일하게 강제했다. 초과 값은 저장 단계에서 자르지 않고 transport validation에서
거부한다. 0052 preflight는 completed receipt의 canonical POI만 검사해 기존 수동 POI를 보존하며,
0053 terminal seal은 soft-deleted canonical POI까지 잠가 undelete가 검증과 commit 사이에 끼어들지
못하게 한다. dataful 0051→0053 수동 POI 보존과 양방향 2-session undelete 경합을 실제 PostgreSQL에서
검증했다.

**다음 한 작업**: canonical collection importer의 plan/POI·receipt·admin audit 단일 transaction과
actor-scoped Idempotency-Key replay/409/304 local tuple 재검증을 구현한다.

## 2026-08-14 (codex) — T-VN-40 receipt terminal set 원자 봉인

배포 가능한 `0052`는 byte 불변으로 고정하고 forward-only `20260814_0053`을 추가했다. receipt
member INSERT와 terminal UPDATE가 같은 parent receipt 배타 락을 사용하며, completion은 result plan과
canonical POI set을 잠근 뒤 exact proof를 검증한다. exact set은 Map provenance가 있는 POI만 포함해
수동 PO이를 보존한다. 새 idempotency key의 Map `304`는 기존 POI의 originating receipt를 바꾸지 않고
동일 natural proof를 새 immutable receipt에 저장해 terminal replay가 가능하다. dataful
`0051→0053`, 수동+canonical 혼합, 304 no-op, 2-session late-member 경쟁을 실제 PostgreSQL에서 검증했다.

Map snapshot 문자열 상한은 아직 producer DB/OpenAPI와 PinVi client 사이에 고정되지 않았으므로 importer
연결 전에 `theme_slug 128`, `theme_name 200`, `title 300`, `edition_key 100` 경계를 먼저 닫는다.

**다음 한 작업**: Map producer 문자열 상한과 vendored OpenAPI를 재고정한 뒤 canonical importer의
plan/POI·receipt·admin audit 단일 transaction을 구현한다.

## 2026-08-14 (codex) — T-VN-40 canonical import 인과성 경계 보강

Map `98489eb4e81fc736c4bb6d16deec0d2033d2e990`의 service OpenAPI를 byte-exact로
재vendor하고, collection snapshot client는 2,000 item·10 page 상한과 continuation 진행성을
fail-close한다. 배포 가능한 `0050/0051`은 byte 불변으로 복원·고정했고, 새 forward-only
`20260814_0052`가 receipt별 exact item proof를 immutable relation으로 저장하고,
POI provenance가 같은 canonical collection plan과 그 receipt item에 모두 결박되도록 composite FK를
추가했다. terminal receipt는 source collection과 실제 result plan/response body가 일치하고 item proof
수가 snapshot count와 같으며 plan의 revision/ETag/hash와 실제 active POI set까지 일치할 때만 완료된다.
구 c614 bytes의 dataful `0051→0052` 실제 upgrade와 ORM 조회, direct-completed INSERT,
고아/mismatch/proof-without-POI 음성 검증을 통과했다.

Map snapshot의 무제한 문자열과 PinVi 저장 상한은 아직 paired contract로 수렴하지 않았으므로,
canonical importer를 연결하기 전에 producer bound 또는 무손실 consumer 저장 정책을 확정한다.

**다음 한 작업**: canonical service snapshot importer가 새 provenance와 receipt를 사용해 plan/POI
mutation·admin audit·terminal response를 한 transaction으로 commit하도록 바꾸고, legacy admin snapshot
route/client/import 계약을 제거한다.

## 2026-08-14 (codex) — T-VN-40 canonical curation import DB 경계 진행

Map collection/item UUID snapshot을 PinVi plan/POI에 보존하기 위한 expand migration
`20260814_0051`을 추가했다. collection/item revision은 `bigint`, strong ETag와 item-set hash는
형식·2,000건 상한을 DB CHECK로 고정하고, active collection→plan 및 item→POI identity는 unique
constraint로 보장한다. actor-scoped `Idempotency-Key` import receipt는 pending→completed 한 번만
허용하며 입력 tuple과 terminal 응답은 append-only다. 기존 legacy 열은 canonical importer가 완전히
전환될 때까지 이 expand checkpoint에서만 유지한다.

**다음 한 작업**: canonical service snapshot importer가 새 provenance와 receipt를 사용해 plan/POI
mutation·admin audit·terminal response를 한 transaction으로 commit하도록 바꾸고, legacy admin snapshot
route/client/import 계약을 제거한다.

## 2026-08-11 (codex) — T-VN-41 ABC compatible pair draft 준비

Map `9c5332bb7ede81ed199f7ad29bb0976a13eb8e5a`의 service OpenAPI SHA-256
`53da6a3a1194b9de715e80ed69e016ae15885b81d2909bf2d128773d64f8b2f7`를 PinVi provenance와 vendored
snapshot에 재결박했다. restore clone에는 `pinvi-cache-target-restore-fence`가 sync disabled 상태에서
expected epoch/ETag/Idempotency-Key CAS와 post-fence stream tuple을 검증하는 전용 one-shot 경로다.
Map commit 뒤 응답이 유실된 경우에도 PinVi DB의 immutable pre-CAS receipt가 original ETag/control tuple을
보존하여 같은 key로 `200` exact replay를 완료한다. 같은 key를 병렬 실행해 Map의 `201`/`200`을 동시에
받는 경우도 terminal payload와 ETag를 대조해 최초 durable receipt로 수렴한다. 이 경로는 writer를 열지 않는다.

**다음 한 작업**: PinVi format-fix commit SHA를 Map paired receipt에 다시 결박하고, 두 적대적 리뷰어의
고정 SHA 재검토를 통과한다. n150 final isolated rehearsal은 이 코드/계약 gate 뒤에만 별도 실행한다.

## 2026-08-18 (claude) — T-312 Hallmark 감사 → 시스템 잠금 + 공개 표면 재설계

**방금**: `hallmark audit`(웹 7표면 + prod 실렌더) 13C/26M/19m → `DESIGN.md`에 "Hallmark 잠금 시스템" 추가(genre
modern-minimal, family Narrative Workflow/Workbench/Long Document, `cta` 토큰으로 CTA 대비 4.9:1, Pretendard
self-host, focus outline) + `components/ui/Button.tsx`·입력 프리미티브 + 랜딩(Narrative Workflow)·인증·공유 뷰·404
재설계 + 브랜드 자산(Rausch 핀 마크). PR #447. 검증: typecheck/lint/vitest 100/build/e2e 12 + 375/1280 렌더.

**다음 한 작업**: PR #447 적대적 리뷰 2인 → CI → N150 prod 배포(`ktdctl pinvi --build`, web 변경만) → prod 공개
페이지 live UI e2e(375/1280 스크린샷 + not-found/shared/legal/login) → 머지 → T-313(코드모드) → T-314(앱 셸).
#444는 P0 수정 후 머지됐고(`dc8a683f`), Map #975 머지 SHA `4672aa96…`로 provenance 재핀 PR을 올렸다(P1 해소).
남은 #444 후속: P2 legacy 플랜 편집 잠금 건수 확인, prod 배포 시 `alembic upgrade head`(0050~0059) 선행.

## 2026-08-06 (codex) — T-VN-41-F1D-C1b PinVi seven-image provenance PR 준비

n150 F1D candidate는 PinVi API의 OCI revision/environment label만 검증 가능했고 Web·Dagster에는
동일 provenance가 없어 DB reset 전에 fail-close했다. 세 final Docker image가 shared validator로
production/staging exact commit을 확인하고 동일 label을 기록하도록 정렬했다. PinVi app Compose와
immutable archive build context도 세 runtime service에 같은 revision/environment를 전달하고, deploy
wrapper가 build/pull/up 전에 해당 image label을 대조하게 했다. 검증한 세 image ID를 Compose image
override로 고정하고 기동 뒤 container ID까지 대조하므로, tag 재지정이 label 검사와 `up` 사이에
끼어들 수 없다.

focused provenance unit·resolved Compose·Dockerfile syntax check는 통과했다. 다음은 단일 적대적
리뷰 후 PinVi merge SHA를 Manager release pinset에 원자 반영하고 n150 F1D rebuild를 재개하는 일이다.

## 2026-08-06 (codex) — T-VN-41-F1D-C1a 후보 PinVi migration head 검사 진행

Manager C2가 source checkout이나 live DB를 신뢰하지 않고 후보 이미지 자신이 가진 Alembic graph를
attest할 수 있도록 `pinvi-admin-bootstrap head`를 추가 중이다. 이 subcommand는 DB/DSN/credential
file/bootstrap transaction을 전혀 읽지 않으며, `__file__`로 고정한 후보 이미지 루트의 revision file을
AST로만 파싱한다. module import·실행이나 현재 작업 디렉터리 탐색 없이 exact 하나의 candidate head만
`pinvi.candidate-head.v1` JSON으로 반환한다. graph가 동적·비어 있음·순환·0개/복수 head이면 typed JSON으로
fail-closed한다.

현재 브랜치 `feat/tvn41-pinvi-candidate-head`에서 CLI unit·static graph negative test·runbook 보강을
마쳤다. focused unit 17건, bootstrap integration 12건, `ruff check .`, `mypy --strict app`을 통과했다.
PR #441의 적대적 재리뷰가 끝나면 Manager C2가 이 출력값을 PinVi bootstrap one-shot의 expected head로
사용한다.

## 2026-08-06 (codex) — T-VN-41-F1D-C PinVi admin bootstrap one-shot

API startup password env bootstrap을 제거하고 `pinvi-admin-bootstrap`을 PinVi migration + 초기 admin
보장의 유일한 runtime/deploy one-shot 경로로 추가했다. ordinary API/Web/Dagster에는 더 이상
`PINVI_BOOTSTRAP_ADMIN_EMAIL/PASSWORD`나 bootstrap credential mount가 들어가지 않는다.

one-shot은 `PINVI_BOOTSTRAP_ADMIN_CREDENTIAL_FILE` absolute path만 받는다. 파일은 regular file,
owner=euid, mode `0600`, hardlink count 1, bounded size, `O_NOFOLLOW`, duplicate JSON key rejection을
통과해야 하며, 성공 출력은 `action`, `pinvi_head`, `admin_email_sha256`만 포함한다. Docker/deploy fallback
scripts의 `migrate`도 same-path one-shot 실행으로 바뀌었다.

검증은 codegraph impact/sync, `ruff check .`, `ruff format --check .`, `mypy --strict app`, CLI unit 5건,
bootstrap integration 12건을 통과했다. 전체 unit은 927 passed 뒤 기존 로컬 kor-travel-map live user
snapshot drift 1건에서만 실패했다. 다음 Manager C2는 owner=euid `0600` credential file을 read-only로
one-shot container에만 mount하고, 성공 exit 후 ordinary runtime을 credential 없이 기동해야 한다.

## 2026-08-06 (codex) — T-VN-41-F1J-D Docker wheel source 경로 보정 후 rehearsal 재개

n150의 완전히 별도 Compose project·DB·volume에서 Map API/UI는 정상 기동했지만, PinVi API Docker build의
첫 editable install이 Hatch `force-include`가 가리키는 canonical `../../contracts/...` source를 컨테이너
`/contracts`에서 찾지 못해 중단됐다. source/wheel/Docker 경계의 결함이므로 existing DB·backup/restore는
전혀 사용하지 않았고, 격리 자원은 폐기했다.

Dockerfile은 두 `pip install -e .` 전 canonical provenance를 source-relative `/contracts` 경로에 제공한 뒤
runtime image에서 제거한다. API CI는 실제 Docker build·image package resource·exact bytes/SHA를 함께
검증한다. 이 fix PR merge 뒤 Map `1df45b57…`/PinVi `2d59855…`/Manager `0ff7f8d…` exact pinset을 새 PinVi
merge revision으로 재결박한 다음, 격리 destructive cancel rehearsal과 관리자·mutating Playwright E2E를 다시
실행한다.

## 2026-08-06 (codex) — T-VN-41-F1J-C 완료, F1J-D isolated rehearsal 준비

Map PR #960의 C6c dynamic cancel-probe lifecycle(Map release
`1df45b57f55b8d517bb1f2c12a869d032d70453e`)와 Manager PR #159 orchestration이 병합됐다.
다음은 Map service OpenAPI exact bytes SHA-256
`6ad8c1c9c1d391c54e7592b64ed9f0225164b613a5c2824d8eafd3da9bd36f1e`와
`cache_target=7`·`c6c_cancel_probe=2`를 단일 일반 provenance로 재vendor한 F1J-C가 PinVi PR #435와
docker-manager PR #160 merge로 완료됐다.

1. `contracts/cache-target-upstream-map-v1.json`을 제거하고 일반 service provenance에서 cache-target
   runtime pin을 파생한다. service snapshot·CI checkout·runtime config·unit test·non-editable wheel이 one
   source bytes를 exact 대조해야 하며, provenance 단독 변경도 API/aggregate gate를 반드시 통과해야 한다.
2. PinVi ordinary runtime은 fixture principal/endpoint/token을 전혀 받지 않는다. existing admin cancel
   client가 canonical unsafe `409`을 typed conflict로 보존하는 regression만 강화한다.
3. Manager가 trusted PinVi provenance를 preflight input으로 쓰도록 바꿨다. 다음은 두 main head에서 n150
   별도 Compose stack의 destructive rehearsal 및 live UI E2E(F1J-D)를 실행하는 일이다. production stack,
   중간 DB backup/restore, 기존 데이터 보존은 하지 않는다.

설계·작업 단위 정본은
[`docs/execplan/t-vn-41-f1j-contract-provenance.md`](execplan/t-vn-41-f1j-contract-provenance.md),
결정은 ADR-061, 열린 체크는 `docs/tasks.md`다.

## 2026-08-05 (codex) — T-VN-41-F1F-A: Map service artifact 재결박 구현·검증 완료, PR 대기

F1D의 candidate static head가 live Map DB `0083_nonderived_uuid_generator`와 old Map release
`c0af…`의 `0082_legacy_write_fence` 불일치를 mutation 전에 차단했다. manager F1F-B가
Map/PinVi exact release·runtime contract·Map expected head를 하나의 pinset으로 원자 설치하려면,
PinVi도 Map `8c5bdcf8ce892439a8bb8e0013edf74127bf076a`(#952, prod 배포)의 service artifact를
독립적으로 증명해야 한다.

1. **service 스냅샷 재vendor**: Map `8c5bdcf8`의
   `packages/kor-travel-map-api/openapi.service.json` → vendored
   `apps/api/tests/contract/kor-travel-map-openapi-service.json` byte-exact.
   SHA-256은 `c7838b20bd70bf333590cb440a705dd7e893f9e366078d6c11200d701d40bdcd`다.
   `FeatureAliasMapChecksumData.derivation_enforced` required bool와 무파생 계약 문구만 추가됐고,
   cache-target operation 표면과 generation은 `7`로 유지된다.
2. **단일 Map release 정본화**: cache-target control-plane에서는 artifact/functional owner 이중 ref를
   제거하고 exact Map release 하나를 source provenance로 쓴다. PinVi config, command gate,
   `.env.example`, contract test가 같은 `8c5bdcf8`을 요구한다.
3. **Manager가 읽을 메타데이터**: 버전 관리되는 비밀값 없는
   `contracts/cache-target-upstream-map-v1.json`에 exact Map release, service SHA, generation을 기록하고
   vendored bytes·runtime constants와 단위 테스트로 결박한다. Manager는 trusted exact PinVi worktree에서
   이 file과 vendor artifact를 read-only로 검사한다.
4. **배포 동반 회전**: PinVi exact release는 이 PR merge SHA 이상이어야 하며, Manager F1F-B가
   source root/revision·Map expected head·PinVi expected SHA/source/generation을 one-shot canonical env
   replace로 설치한다. ordinary runtime env 수동 편집은 허용하지 않는다.
5. 검증: `ruff check`·`ruff format --check`·`mypy --strict app`·대상 unit 56건·metadata/runtime/vendor
   gate가 통과했다. 전체 unit의 유일한 실패는 이 변경과 무관한 local Map user snapshot live-drift 1건이며,
   이를 제외한 전체 unit은 통과했다. 다음은 이 release를 PR로 merge하고, 그 merge SHA를 Manager F1F-B
   pinset의 exact PinVi release로 반영하는 일이다.

## 2026-08-05 (claude) — 32C 후속: 스냅샷 재핀+NEW-2/NEW-3 PR(#432, 리뷰 반영)

user/admin 재핀(8c5bdcf8)·CLI --accept-uuid-literals·derivation_enforced
양성 증명 게이트(적대 리뷰 F1: is not False — None(표식 이전 구 Map)도 거부).

**즉시 후행(리뷰 F2 조건)**: service 스냅샷 재핀 — 위 T-VN-41-F 합류
패키지로 이행(codex 인수). NEW-3 근거 필드의 계약 게이트 공백을 닫는
선결 항목.

## 2026-08-05 (claude) — 32C 값 전환 수용 branch 준비 (파생 등식 폐기)

`feat/tvn32c-nonderived-accept` — verify 파생 등식 제거·cutover 자기-정본화
opt-in(기본 off, 분리 집계). Map PR-1(#950, `2a8642bd…`) 머지 후 golden
재vendor(`dc0a6595…`)+핀·nonderived_v1 독립 재계산 테스트·staleness golden
감시(유예 ①③) 결선. 잔여 유예 ②(CLI 플래그, PR-2 동봉)는 journal 참조.

쌍 PR #430 머지(`6325d814`) + prod 배포 완료, Map 0083 배포 게이트 완주
(2026-08-05, Map journal (7)·dm#128).

**다음 한 작업**: Map PR-2(응답 값 전환) 동봉 유예 — CLI 플래그·
`derivation_enforced` 배선·스냅샷 3종 재추출+핀 회전.

## 2026-08-05 (codex) — T-VN-41-F1 완료, default-off bootstrap 설계 선행

H42와 n150 격리 paired proof는 완료됐고 Docker-manager durable writer-drain의 최신 재검토도
P0/P1 없이 통과했다. F1은 Manager PR #130으로 merge되어 trusted production release에도 배포됐다.
installed manifest는 deployed Map/PinVi generation 7 pair와 OpenAPI artifact를 정확히 가리킨다.

그 뒤 최초 n150 diagnostic은 production canonical `.env`에 4-role cache-target binding, exact
contract pin, `sync=false` line이 전혀 없음을 fail-close로 확인했다. raw Compose/직접 DB 조작/직접
`.env` 수정은 금지한다. 실행 정본에 F1A(Manager-owned atomic bootstrap)를 추가했고 F2는 F1A
merge·production deploy·default-off runtime attestation 뒤에만 시작한다.

**다음 한 작업**: `T-VN-41-F1A` — cache-target 4-role binding과 exact generation 7 default-off
contract를 Manager-owned atomic bootstrap으로 제품화한다.

## 2026-08-04 (claude) — T-VN-32C 쌍 PR 마무리 (Map merge SHA 핀)

Map #940(T-VN-32A/B/C)이 `e12494bd…`로 머지되어 유예분을 실행했다: alias-map golden 핀 고정 +
contract-pin-consistency byte-diff 단계, service snapshot 재추출(sha `144b4335…`, cache-target 표면
무변경 실측), artifact/functional owner·config·`.env.example` 동반 회전. sync enable 배포 env 2종도
같은 값으로 회전 필요(T-VN-41-F 재핀과 같은 타이밍 권장).

**다음 한 작업**: 이 branch PR 머지 후 PinVi deploy + `pinvi-feature-uuid-cutover`(dry-run 선행) →
양 저장소 checksum 일치 보고. Map UUID 값 전환 tail PR 때 user/admin 스냅샷 재추출.

## 2026-08-04 (codex) — T-VN-41-P n150 격리 paired live 증명 완료

Map `96efac…` / PinVi `20b225…` generation 7 pair의 full-ancestry·OpenAPI preflight, command/consumer
token 교차 `403`, initial cutover(`published=1`, count=1), causal canary의 cursor/count/Merkle 수렴을
별도 n150 Docker network/DB에서 통과했다. 실제 Map admin UI recovery Playwright는 admin 로그인과
BFF-only 경계를 포함해 **1 passed (53.9s)**였고, dead-letter replay/reconciliation 뒤 ready/backlog·dead=0을
확인했다. 실제 claim duplicate는 cache generation `3→4→4`로 side effect 1회를 보였으며, restore fence의
epoch `1→2`와 pre-fence ACK `409` 거부 뒤 새 snapshot/cursor ready 수렴도 확인했다.

**다음 한 작업**: `T-VN-41-F` — `T-VN-H42`와 docker-manager 재pin이 완료될 때까지 production final
boundary 및 consumer enable은 열지 않는다.

## 2026-08-04 (claude) — T-VN-SEC-03 완료 (npm audit high 0)

**방금**: **T-VN-SEC-03** — npm audit **high 7→0**(PR #426). 표적 update 4종(brace-expansion/form-data/
js-yaml/shell-quote) + next-전파분(postcss 8.4.31→8.5.23 dedupe, 미사용 sharp/@img 제거)을 lockfile
수술로 처리(overrides는 stale lock 재해석에만 미반영, 재생성 시 정상 적용 — 가드로 유지). fresh `npm ci` + web
build/lint/vitest 100 + domain 79 + schemas 13 + 전 typecheck 통과. 잔여 13 moderate = Expo/maplibre
major graph(Sprint M-1 이관). 적대적 리뷰 2명.

**병행 조사(T-273)**: repo 측 geofence 코드/템플릿/스크립트는 완료 — 잔여는 전부 운영 적용(Cloudflare
WAF KR-only rule, edge secret header, kor-travel-docker-manager compose `PINVI_GEOFENCE_*` 주입,
`BLOCK_UNKNOWN=true` 전환, US 451 증적). map #868은 T-273 blocker 아님(T-VN/C7 트랙). **다음 한 작업**:
T-273 운영 적용은 사용자 결정 필요(Cloudflare/N150/secret) — Claude 단독 가능분은 runbook 체크리스트
보강 + docker-manager env 블록 초안 + 법무 placeholder 인덱싱.

## 2026-08-04 (claude) — TDR-mobile 완료 (day 표시 mobile mirror)

**방금**: **TDR-mobile** — 웹 TDR day 표시(day-color/공휴일/일출·일몰)를 `apps/mobile`에 mirror(PR #425).
날짜/공휴일/시각 포맷터 6종을 `apps/web/lib/tripDateLabels.ts` → `@pinvi/domain`으로 이관(웹은 re-export,
호출부 무변경), 신규 `apps/mobile/components/TripDayHeader.tsx`(색 swatch + effective_date + 기간 벗어남 +
공휴일 뱃지 + 일출/일몰 KST)를 여행 상세·공유 화면에 소비. domain 72/web 97 vitest + 전 workspace
typecheck + mobile typecheck + prettier clean. 적대적 리뷰 2명. TDR 에픽은 이로써 mobile까지 종료.

**다음 한 작업**: **T-VN-SEC-03**(next-전파 transitive postcss@8.4.31·미사용 sharp + Expo SDK-56
build-tooling transitive — next 상위 릴리스 pin 갱신 추적/정리). 그 외: T-VN-11-P(map 5-state),
blocker **map issue #868** 해제 시 c6c 마이그레이션 → prod live e2e.

## 2026-08-02 (codex) — T-VN-41 canary absolute deadline·오류 분류 보강

최종 적대 리뷰가 발견한 writer-fence 장기 점유를 수정했다. canary의 남은 monotonic deadline으로
`get_stream → get_snapshot → get_stream` 전체를 감싸 transport의 70초 request와 최대 7,200초
`Retry-After`도 실제 취소한다. network/timeout과 pinned `429/503 SNAPSHOT_*`만 `running` 재개 대상으로
유지하고 `401/403`, `413`, other 4xx, contract/schema/checksum은 secret-free terminal code로 분리했다.
실제 PostgreSQL에서 slow snapshot 중 writer가 막힌 뒤 0.3초 deadline 직후 commit되는 회귀와 terminal/
resumable durable status를 검증했다.

**다음 한 작업**: Pin #424 새 exact HEAD의 동일 독립 리뷰어 1인 GO를 받은 뒤 Map #924와 함께 병합하고
Docker-manager release SHA pin 및 n150 paired live proof를 진행한다.

## 2026-08-02 (codex) — T-VN-41 stopped-Map final boundary와 append-only audit

generation 7 forward 경계를 `csv5 → Map H35 gc → final all-writer fence → Map typed evidence → Pin finalize`로
고정했다. strict final request는 initial/final fence, prior receipt, canary run과
`ktm-cache-target-final-evidence/v1` object/SHA-256을 결박한다. Pin finalize는 HTTP를 호출하지 않고 fresh
initial/canary command→event→terminal ACK, local cursor/count/Merkle와 stopped-Map evidence를 하나의
repeatable-read transaction에서 대조한다. 성공은 canonical 13-field request SHA-256과 전체 evidence를
UPDATE/DELETE/TRUNCATE 불가 audit 한 행에 저장하며 concurrent/replay는 동일 행으로만 수렴한다. strict mypy
210 source, 관련 unit 142건, PostgreSQL causal/schema 37건과 0047→0048→0047→0048 migration cycle이 통과했다.

**다음 한 작업**: final exact HEAD 독립 적대적 리뷰 1건을 통과한 뒤 n150 paired live proof를 수행한다.

## 2026-08-02 (codex) — T-VN-41 atomic remote-attested causal receipt 보강

적대적 리뷰 A/B의 추가 NO-GO를 반영했다. 성공/replay는 bounded final transaction에서 mutable local
consumer/command/head/event/claim tables를 writer-fence하고 command→event→ACK provenance를 fresh
재검증한다. 그 안에서 consumer-role HTTP `stream→snapshot→stream` control을 bracket해 restore
epoch/control version/ETag와 실제 snapshot high-watermark를 local mirror와 독립 저장한다. 일반 snapshot
lower-bound 계약과 달리 isolated canary 성공은 local applied/local ACK mirror/remote high-watermark cursor
3종 exact 수렴을 요구한다. migration `0048`은 event source command/fingerprint와 claim item/claim terminal
tuple composite FK, explicit phase/final NULL all-or-none CHECK로 강화했다. malformed argparse와
timeout NaN/±Inf도 advisory lock 전에 secret-free fail-close한다.

**다음 한 작업**: full gate와 새 exact head A/B 적대적 재리뷰 뒤 n150 paired live proof를 수행한다.

## 2026-08-02 (codex) — T-VN-41 리뷰 NO-GO 보강 완료

적대적 리뷰 A/B의 NO-GO를 반영했다. migration `0048`은 final local/remote 관측값과 backlog 3종을 각각
저장하고 command/event/claim ACK provenance를 composite FK로 결박한다. 동일 성공 run도 fresh current
head/consumer/backlog/snapshot을 저장 관측값에 다시 증명한다. 네 역할과 service/admin/ops/public/VWorld
credential 충돌은 sync off에서도 startup fail-close하며 CLI unexpected error는 raw traceback 없이 단일 JSON으로
닫는다. strict mypy 207 source, focused unit 50건, PostgreSQL focused 23건이 통과했다.

**다음 한 작업**: functional exact head를 push하고 두 독립 적대적 재리뷰를 받는다.

## 2026-08-02 (codex) — T-VN-41 generation 7 exact pair pin

Map exact head `11d678167e2739b517b8c675f9a43304c985b6d9`의 두 독립 적대적 리뷰가 GO했다. OpenAPI
artifact owner `1285ff4974a2fa8d4b71f810dc9fca249397e8fc`, 보안 경계 functional owner
`9b945ce832ecc3ed037d66c9d4e7bda9a1a69ae0`, service SHA-256
`622ea54c98e9b0c09592cf84aced36227992c6bdf256742a3532b892f0efccf2`, contract generation `7`을 runtime,
vendored bytes와 `.env.example`에 함께 pin했다. generation 6 manifest, 17-route scope/caller drift와
command/consumer token swap을 음성 gate로 고정했다.

**다음 한 작업**: full gate를 끝낸 뒤 n150에서 generation 7 token-swap 음성과 causal canary를 실행한다.

## 2026-08-02 (codex) — T-VN-41 command/consumer 전환 transport 완결

generation 7의 endpoint 소유권을 PinVi role-bound client 전체에 적용했다. command token은 target
PUT/DELETE와 refresh 생성만, consumer token은 target source GET과 refresh status GET 및 기존
claim/ACK/NACK/snapshot만 호출한다. target GET의 nullable incarnation/strong ETag와 refresh
ID/status URL/Location/Retry-After를 strict 검증하고 token swap은 HTTP 전에 실패한다. active CAS와 live
incarnation이 없는 tombstone GET을 포함한 focused transport 40개, Ruff, strict mypy가 통과했다.

**다음 한 작업**: full API 및 실제 PostgreSQL causal gate를 재실행하고 Map PR #923 수정본의 exact-head
적대적 재리뷰가 GO일 때만 generation 7 provenance/OpenAPI bytes를 pin한다.

## 2026-08-02 (codex) — T-VN-41 durable causal production canary 설계

running ordinary API container에서 실행하는 `pinvi-cache-target-causal-canary`를 구현했다. supplied run
UUID와 모든 실행이 공유하는 deterministic synthetic head를 분리해 PUT→matching state-applied apply→claim ACK→cache generation 증가→DELETE를
검증하고, 마지막에 local/Map count·Merkle와 applied/ACK cursor, pending/dead 0을 exact 대조한다. migration
0048의 typed audit row가 phase와 command/event identity를 보존해 같은 run ID crash 재개를 command row
추측 없이 수행한다. ordinary command/consumer token만 사용하고 user POI와 restore/recovery credential은
건드리지 않는다. bounded timeout/ACK gap/일시적 final 수렴 실패는 `running`을 보존하며, 성공 JSON은
local/remote cursor·count·Merkle와 pending/leased/dead-letter 수를 각각 노출한다. 실제 PostgreSQL focused
schema 3건과 causal 상태기계 4건이 통과했다.

**다음 한 작업**: Map generation 7 exact artifact 확정 뒤 pin/OpenAPI fixture와 negative gate를 완성하고 두
독립 적대적 exact-head 리뷰를 받는다.

## 2026-08-02 (codex) — T-VN-41 generation 7 command scope clean-cut

Map generation 7은 target mutation/refresh command를 exact `cache-target:command` scope로 분리하고,
legacy `cache-target:consumer` scope 자체를 삭제한다. consumer 역할은
`cache-target:read/claim/ack/nack/snapshot` exact 5개 배열만 받는다. PinVi는 기존 role-bound
command/consumer transport와 서로 다른 token을 유지하며 generation 6 manifest/source 조합과 token swap을
fail-close한다. paired Map final functional owner와 service OpenAPI bytes가 아직 확정되지 않았으므로 임시
SHA나 placeholder는 runtime pin에 넣지 않는다.

**다음 한 작업**: Map final artifact가 확정되면 OpenAPI bytes/provenance/generation 7을 한 번에 재핀하고
config·contract·transport negative gate와 두 독립 적대적 exact-head 리뷰를 완료한다.

## 2026-08-02 (codex) — T-VN-41 snapshot replay/backpressure 소비자 게이트

Map snapshot의 `high_watermark_cursor`를 `external_system`-scoped commit-safe replay lower-bound로
해석한다. cursor 뒤 claim이 snapshot/local inbox와 겹칠 수 있으므로 immutable event ID와 payload
fingerprint로 ACK를 재구성하고 side effect/cache generation은 한 번만 반영한다. generic/request-bound
snapshot traversal은 PinVi DB session advisory lock으로 process/event loop 전체에서 직렬화하고 local
system lock을 이중 방어로 둔다. snapshot 전용 70초 timeout은 Map 5초 barrier/30초 build budget을
포괄한다. typed `429/503`만 canonical `Retry-After`를 지켜 최대 3회 재시도하고 `413
SNAPSHOT_ITEM_LIMIT_EXCEEDED`는 즉시 fail-close한다. n150에서는 exact 100,000 성공의 latency/RSS와
100,001 non-retry를 모두 측정한다. lock connection은 acquire 직후 commit해 idle transaction을 닫고,
acquire/commit/body cancellation에도 physical session을 invalidate/close해 pool에 stale lock을 남기지 않는다.

Map final service OpenAPI를 commit `5d9c42dfc7d908ace1129c7ca2682bac54d572d7`, SHA-256
`aff24f12e4129c81cd58c96c696e6f900cc031df68e2858c3e4a63963e13baf3`, contract generation `6`으로
exact 재핀했다. generation 6은 trim/NFC identity, 512자 key, refresh key uniqueness와 typed snapshot
backpressure를 함께 고정한다.

**다음 한 작업**: 양쪽 exact head 리뷰·CI와 n150 production-enable live gate를 완료한다.

## 2026-08-01 (codex) — T-VN-41 Map generation 5 snapshot lifetime 계약

Map PR #917의 generic snapshot 내구성 보강에 맞춰 service OpenAPI artifact owner를
`2f7d5911eb7a377d02e71c4ef06b0003a748f301`, SHA-256을
`12622362c46491d43a4639c7193c7dc959efdf5592e447c4f6558f443602eb73`로 갱신하고 contract
generation을 `5`로 올렸다. PinVi는 모든 snapshot page에서 timezone-aware `created_at`/`expires_at`을
요구하고 동일 snapshot의 page header가 바뀌면 거부한다. generic snapshot 첫 페이지는 최소 1시간의
잔여 traversal window가 필요하지만 request-bound snapshot은 running reconciliation의 durable receipt이므로
만료시각이 지나도 읽을 수 있다. artifact owner와 후속 functional owner는 분리해 CI ancestry로 결박한다.

**다음 한 작업**: Map background snapshot GC의 exact final commit을 functional owner로 재핀하고 focused
PostGIS/transport gate와 두 독립 적대적 리뷰를 마친 뒤 n150 isolated destructive Live UI E2E를 실행한다.

## 2026-08-01 (codex) — T-VN-41 Map generation 4 exact pin

Map PR #917의 immutable mutation receipt 보강을 commit
`8af695efc69dffb8778be16a574c6e5c4828c169`로 확정했다. PinVi는 이 commit의 service OpenAPI
SHA-256 `9b3986d84a1beab95ac11137d9f66c0aa993779fdfdf14c0dcf00497d2384985`를 vendor하고
contract generation `4`를 요구한다. PUT/DELETE response는 commit된 target incarnation의 UUID와
strong ETag, positive `target_sequence`가 항상 존재하고, GET tombstone projection만 nullable
identity를 허용한다. If-Match PUT/DELETE는 응답 UUID를 요청 ETag의 target incarnation과 exact
결박하고, 다른 UUID의 자기 일관적인 receipt도 fail-close한다. 집중 테스트 **74 passed**, Ruff,
strict mypy, exact artifact 검사가 통과했고 두 독립 적대적 리뷰 모두 P0–P2 0으로 종료됐다.

**다음 한 작업**: PR #423에 latest exact pin을 push한 뒤, Map/PinVi exact image로 n150 isolated
destructive Live UI recovery E2E를 완료한다.

## 2026-08-01 (codex) — T-VN-41 delete→put precondition lifecycle 정정

n150 exact-image fixture에서 실제 DB trigger가 만든 DELETE→PUT을 publisher로 보낸 결과, DELETE 뒤
PUT이 412로 멈추는 lifecycle 결함을 확인했다. tombstone 응답의 target ID/ETag는 더 이상 active
resource precondition이 아니므로 DELETE completion은 remote generation/status/sequence만 보존하고
`remote_target_id/remote_etag`를 비운다. 다음 PUT은 stale historical `If-Match` 대신
`If-None-Match: *`로 재생성된다. event-first crash 경계는 strict `state_applied` receipt의
`source_event_id`를 local command identity와 결박해 causal success로 종결하며, active/deleted
identity와 ETag를 wire state에 맞게 원자적으로 반영한다. publisher/event consumer의 lock 순서는
consumer→command→head로 통일했다. restore epoch 전환 뒤 돌아온 구 epoch HTTP 성공/실패는 command를
terminal `superseded`로 닫고 publisher를 halt하며 old tuple이나 failure disposition을 새 epoch
head/consumer에 적용하지 않는다. `state_applied`의 numeric/bool material과 ETag version은 coercion
없이 exact 검증하며 direct HTTP mutation receipt도 strict int, lowercase canonical target UUID,
positive canonical-decimal ETag version을 동일하게 강제한다. event envelope의 epoch/generation/sequence/
relay order와 event/target UUID도 같은 exact wire 원칙으로 검증한다.

실제 PostGIS 회귀 테스트가 direct completion과 event-first/late-completion 양쪽의 causal tuple 보존,
active identity 제거, 다음 PUT lease의 `expected_etag=NULL`을 함께 검증한다. publisher/event
consumer/sync worker **39 passed**, strict transport unit **19 passed**, Ruff, strict mypy가 통과했다.

**다음 한 작업**: Map의 exact DELETE replay receipt 보강과 두 독립 적대적 재리뷰를 완료해 PR
#917/#423에 incremental commit/push하고 exact image를 재빌드한 뒤, n150의 중단된 PUT command를 새
semantics로 복구해 blocked fixture와 Live UI E2E를 완료한다.

## 2026-08-01 (codex) — T-VN-41 Map rebase provenance 재핀

Map PR #917을 최신 main에 rebase하고 cache-target migration을 단일 Alembic head `0075`로
선형화했다. 서비스 OpenAPI exact bytes와 generation `3` 의미 계약은 변하지 않았지만 pre-rebase
commit은 더 이상 release ancestry가 아니므로, export artifact를
`42c7dbc2dd67fa59d4128b1f1c304ebd78f95ed7`, functional owner를
`1f14bede3622615634bb3273fd6c6d2acd72fdae`, source golden을
`2aa4e4bb121995612f7df9396b1639a52496a145`로 재핀한다. CI는 세 commit을 실제 checkout하고
service artifact→functional owner ancestry와 두 vendored artifact의 exact bytes를 검증한다.

**다음 한 작업**: 독립 적대적 리뷰어 2명의 provenance 계약 검토와 양쪽 exact-head CI를
통과한 뒤 n150 isolated Live UI recovery E2E를 재실행한다.

## 2026-08-01 (codex) — T-VN-41 blocked recovery crash-safe drain

n150 destructive Live UI 회복에서 admin replay가 blocked delivery를 `retry`로 되돌린 뒤
reconciliation을 `running`으로 열어도, PinVi bootstrap이 blocked stream을 무조건 거부해
completion과 replay가 서로를 기다리는 교착을 확인했다. active running reconciliation과 exact하게
결박된 blocked 상태만 회복 경로로 허용하고, request-bound snapshot 일치·completion·remote
ready 확인 뒤 command publisher를 열지 않은 consumer-only drain으로 replay를 먼저 적용한다.

Map completion 직후 drain 전 crash는 same-epoch `pending` reconciliation expectation을 durable 재개
표식으로 삼아 `active_reconciliation=null` 재시작에서도 같은 drain을 강제한다. drain 후
current-epoch expectation이 하나라도 `pending`이면, 예를 들어 transient NACK backoff로 receipt가
아직 claim되지 않은 경우, local ready를 열지 않고 startup을 fail-close한다. local receipt
apply commit 뒤 remote ACK 전 crash은 `received` expectation과 durable active claim을 유지하며,
ordinary consumer가 command claim 없이 exact ACK를 먼저 재전송한다.

**검증**: cache-target sync worker·initial cutover 실제 PostGIS **28 passed**, Ruff, strict mypy,
`git diff --check`가 통과했다. 두 독립 적대적 리뷰의 런타임·설계·DB durable
state·event receipt 계약 재검토에서 잔여 P0–P2는 없다.

**다음 한 작업**: PinVi exact head를 PR #423에 push하고 CI green 후 n150 isolated blocked
fixture를 재구성해 최종 Live UI replay·reconciliation·drain을 재검증한다.

## 2026-08-01 (codex) — T-VN-41 restore epoch generation 3 pin

두 독립 적대적 리뷰가 같은 P1을 발견했다. Map restore fence 뒤에도 이전 epoch의
`pending/retry/leased/dead` delivery가 남아 새 epoch claim과 dead 판정을 오염시키므로, Map은 이를 terminal
`superseded`로 원자적으로 종결하고 현재 epoch만 운영 집계에 포함하도록 수정했다.

추가 적대적 리뷰에서 active reconciliation도 restore fence 뒤 남아 old completion과 new begin을 동시에
막는 P1을 발견했다. Map은 preparing/running request를 terminal `superseded`로 원자 종결하고 fence receipt에
영향 count와 request ID를 영속화한다. PinVi는 당시 Map functional owner
`96ce969cea2560972d0f6125a4b56dcbd75ba7c2`, artifact
`7451df426ce50efb0c6d753a9353f9bd74a08f0a`, generation `3`, service OpenAPI SHA-256
`4bca03b2f67a24a9e36b628561a6e598955a208420eb8e9f30e7a0c16a701066`을 exact pin한다.
최신 main rebase 뒤 현행 provenance는 이 문서 상단의 재핀 항목이 정본이다.
strict recovery DTO에는 nullable snapshot ID와 terminal `superseded`를 추가하고 seal/completion receipt의
snapshot identity 및 operation ID를 요청과 exact 대조한다. restore fence receipt의 superseded
reconciliation count와 nullable request ID도 machine-readable `oneOf`에서 `0/null` 또는
`1/UUID`로만 허용하며 recovery operation ID 자체도 UUID다.
Map의 immutable fence audit와 superseded reconciliation은 `(external_system, request_id)` composite
FK로 같은 stream에 결박된다.

첫 재리뷰의 추가 P1에 따라 remote-completed initial cutover 재개도 request-bound durable expectation을
필수화했다. `0047` 이전 upgrade 상태처럼 row가 없으면 durable consumer의 canonical
request/snapshot/epoch/count/root/high-watermark를 검증해 같은 transaction에서 `pending` row를 복원한다.
기존 row는 exact material을, `received` row는 applied inbox receipt 결박까지 확인한 뒤 ready와 완료 시각을
원자적으로 확정한다. 불일치·invalidated 상태는 원격 ready 상태에서도 fail-close한다.
expectation이 없더라도 동일 request의 exact applied inbox receipt가 이미 있으면 `received`와 receipt
event ID를 복원하며, exact 후보가 없을 때만 `pending`을 만든다. 다중·불일치·미적용 후보는 fail-close한다.

**다음 한 작업**: 양쪽 exact head를 두 독립 리뷰어가 재검토해 P1 종결을 확인한 뒤 n150 isolated
cutover·crash/reclaim·destructive Live UI recovery를 실행한다.

## 2026-08-01 (codex) — T-VN-41 request-bound receipt expectation 보강

n150 crash/reclaim에서 relay 201~250 claim이 만료된 채 멈춘 원인을 확인했다. Map ADR-081과 pinned
service OpenAPI는 stream-scoped `cache_target.reconciled.source_payload_fingerprint`에 fixed snapshot
Merkle root를 필수로 보내지만, PinVi DTO/DB/execplan이 이 필드를 target tuple로 잘못 분류해 `null`만
허용했다. claim response Pydantic 검증 예외가 consumer task를 종료하면서 durable health는 계속
`ready=true`였으므로 false-green도 함께 있었다.

DTO와 inbox를 producer 정본에 맞추고 `20260801_0046`에서 stream fingerprint를 `NOT NULL` 32-byte로
강제했다. 이어 n150에서 request-bound snapshot ID가 ordinary startup의 generic snapshot ID로
덮어써지는 두 번째 결함을 실증했다. `20260801_0047`의 durable reconciliation expectation 테이블에
`request_id/snapshot_id/epoch/count/root/high-watermark`를 별도로 고정하고, Map terminal receipt가 exact
expectation을 원자적으로 소비하게 바꿨다. 예상하지 못한 consumer 예외도 durable consumer를
`blocked`로 닫아 health false-green을 차단한다.

Map functional owner `c999a82c0e889806613e1af0e251337873e41fcc`와 export artifact
`e315bfc4dcc58e466b11f93b3991d91e7b446cdf`의 exact service OpenAPI를 generation `2`, SHA-256
`af1f15d68b7c503e7fadfbf0bd4dd8903e0fb6b7d7738479d6b0a75568b3ffab`로 재핀했다.

**검증**: generic snapshot overwrite 회귀와 lease-expiry/new-claim 중복 side effect 방지를 포함한
cache-target consumer/schema/worker PostGIS 집중 23건, Ruff, strict mypy가 통과했다. `0046`까지의 기존
fingerprint migration은 actual/legacy backfill, invalid NULL fail-close, downgrade CHECK 복원과 재upgrade를
커밋된 PostGIS 회귀 테스트로 고정했다.

**다음 한 작업**: Map `request_id` producer 계약과 PinVi `0047` exact image를 n150 isolated 환경에 올려
relay 250 receipt까지 ACK되는지 재확인한 뒤 destructive Live UI recovery gate를 실행한다.

## 2026-08-01 (codex) — T-VN-41 n150 image command packaging

n150 exact candidate image에서 `pinvi-cache-target-initial-cutover`가 `app`을 import하지 못하는 결함을
재현했다. Docker dependency cache layer의 조기 editable install은 source가 없는 상태라 console script만
만들고 package mapping을 등록하지 못했다. source copy 뒤 `pip install --no-deps -e .`로 project mapping을
다시 등록하고 Dockerfile 순서 회귀 테스트를 추가했다.

**다음 한 작업**: unit/Ruff와 exact production image의 console command `--help`를 확인한 뒤 n150
initial cutover·crash/replay·Live UI gate를 계속한다. sync 기본값은 계속 off다.

## 2026-07-31 (codex) — T-VN-41-P final service contract/recovery

Map export commit `b54ea8aa450800e1ad5db1a71d14310a24cceb5b`의 service OpenAPI exact bytes를
SHA-256 `11138dd42c6454d7dcb2e86e50a2286cd9bccc5471e9d4cbe2e60dfda62e402a`로 고정했다. enable은
이 SHA, functional artifact owner `686a9b05beed384a8a9b202a515790c7770dd834`, contract generation `1`만
허용하고 기본값은 계속 off다. owner revision은 export commit이나 배포 Map 이미지, `/version`의 git
SHA와 비교하지 않는다.

active reconciliation descriptor가 있으면 request-bound snapshot을 끝까지 page하고 descriptor와 exact
검증한다. local commit 뒤 completion을 보내고 Map stream의 ready 전환과 descriptor 제거를 다시 확인해야
local consumer가 ready가 된다. mid-claim semantic poison은 성공 prefix만 commit·ACK한 뒤 첫 미ACK event를
NACK하며, prefix guard `409`는 local blocked 상태로 fail-close한다.

최초 Map 0건·PinVi N건에서 ordinary bootstrap과 publisher가 서로 기다리던 교착은 `0045` DB
source-writer advisory fence와 전용 initial-cutover runner로 닫았다. runner만 checking/unready 상태에서
PUT을 generation 순서로 drain하고, recovery begin의 stream ETag와 seal의 reconciliation ETag를 분리한다.
cutover/request/source identity와 precondition ETag는 durable하며 같은 UUID ledger로 crash resume한다.
원격 completion 뒤 마지막 local ready commit이 유실돼도 durable snapshot identity를 검증해 재개한다.
ordinary worker gate와 sync default-off, ordinary 컨테이너 recovery-token 금지는 유지한다.

**검증**: cache-target 전체 61건, 전체 unit 778건, 전체 PostGIS integration 431건(환경 의존 3건 skip),
Ruff, strict mypy(205개 source), Prettier가 통과했다. fresh DB `0045 → 0044 → 0045` 왕복과 package
command `--help`, default-off, Map export commit blob과 vendored service artifact의 byte equality 및
SHA-256도 확인했다.

**다음 한 작업**: paired PR CI를 확인한다. n150 isolated proof는 별도 후속 단계이며 현재 실행하지 않는다.

## 2026-07-31 (codex) — T-VN-41-P cache generation observer/health

각 API process는 Trip feature cache를 읽기 전에 DB의 `(restore_epoch, feature_cache_generation)`을
독립 관찰하고 값이 바뀌면 자기 process-local cache를 전부 비운다. `/health/cache-target-sync`는
default-off/disabled reason, epoch, local/remote cursor, 실제 미ACK applied gap, pending/DLQ command,
snapshot checksum과 reconcile/error code를 credential/host/detail 없이 보여 준다.

Map correction에 따라 `cache_target.reconciled`는 target tuple이 없는 stream receipt로 검증·저장하고,
fixed snapshot checksum/high-watermark만 적용한다. target event만 POI head와 cache generation을
변경한다.

cache-target 집중 33건, 전체 unit 772건, 전체 PostGIS integration 423건(환경 의존 3건 skip), 0044
빈 스키마 downgrade/upgrade 왕복, Ruff format/check, Prettier, strict mypy(202개 source)가 통과했다.

**다음 한 작업**: 전체 local gate 뒤 final Map OpenAPI fixture/SHA와 source revision을 pin한다.

## 2026-07-31 (codex) — T-VN-41-P startup bootstrap/worker 연결

FastAPI lifespan에 default-off cache target paired worker를 연결했다. enable startup은 stream
principal/active state/epoch와 fixed snapshot을 먼저 읽고 remote snapshot 자체 Merkle와 PinVi
active+tombstone desired Merkle가 모두 맞아야 `ready=true`로 채택한다. epoch 전환은 old cursor,
snapshot marker, remote head tuple을 격리하고 cache generation을 증가시킨다.

consumer는 restart durable ACK를 claim보다 먼저 재전송한다. 새 claim은 inbox/local checkpoint commit
뒤 ACK하며 invariant는 permanent NACK+block, DB transient는 transient NACK한다. command/consumer task는
각 하나이고 shutdown은 cancel 후 5초 bounded drain과 client close를 보장한다. focused transport+
PostGIS **16 passed**, Ruff/strict mypy가 통과했다.

**다음 한 작업**: final Map OpenAPI fixture/SHA를 pin하고 cache generation multi-worker 관찰,
전체 gate와 n150 isolated proof를 완료한다.

## 2026-07-31 (codex) — T-VN-41-P desired command publisher core

outbox command는 snapshot `matched+ready`와 active epoch가 있을 때만 target별 generation 순서로 short
lease된다. attempt/lease를 먼저 commit하고 HTTP는 lock/transaction 밖에서 실행하며 성공 또는
retry/DLQ/halt 결과를 별도 CAS transaction에 기록한다. transient status와 network outcome만 bounded
retry하고 401/403·409 generation/epoch·412·422·idempotency conflict는 각각 halt/reconcile/DLQ로
고정해 blind retry를 막는다.

성공 Map response와 ETag/target tuple은 command receipt와 head에 함께 반영한다. Ruff/strict mypy와
실제 PostGIS publisher integration **5 passed**다.

**다음 한 작업**: startup snapshot bootstrap과 command/claim/ACK-NACK lifespan loop를 연결한다.

## 2026-07-31 (codex) — T-VN-41-P role-bound transport와 durable ACK 복구

command/consumer role에 고정된 direct Map service transport를 추가했다. target mutation은 UUID
idempotency key와 create/update/delete별 exact precondition만 보내며 source 정수를 float 없이 decimal
string wire DTO로 바꾼다. response target identity, epoch/generation, canonical source fingerprint,
ETag header/body가 모두 맞아야 성공이다. 인증·충돌·precondition·validation·transient status는
halt/DLQ/reconcile/retry로 명시 분류한다.

local commit 뒤 ACK 전에 재시작해도 durable claim/item/inbox receipt로 exact ACK applied list를 복원한다.
원격 ACK 성공 전에는 remote cursor나 acked marker를 갱신하지 않는다. transport unit **10 passed**,
restart ACK를 포함한 실제 PostGIS consumer **5 passed**, Ruff/strict mypy가 통과했다.

**다음 한 작업**: command short lease/retry/DLQ publisher와 claim/apply/ACK-NACK worker loop를 연결한다.

## 2026-07-31 (codex) — T-VN-41-P default-off principal gate 구현

cache target HTTP worker는 기본 `false`이고 command/consumer credential과 exact OpenAPI SHA-256,
full Map source revision, 양수 contract generation이 모두 없으면 enable 자체가 설정 검증에서 실패한다.
command/consumer/restore/recovery token은 약한 값·whitespace·역할 간 재사용·기존 shared
service/admin/ops token 재사용을 거부한다. ordinary API compose에는 command/consumer만 전달하며
restore/recovery credential은 전용 job 경계에 남겼다.

Ruff/strict mypy와 기존 ops 설정 회귀를 포함한 unit **44 passed**다. network worker는 아직 연결하지
않았으므로 runtime outbound call은 없다.

**다음 한 작업**: role-bound strict HTTP transport와 command publisher/claim ACK-NACK worker를
연결한다.

## 2026-07-31 (codex) — T-VN-41-P commit-before-ACK inbox 구현

Map claim의 exact event type, canonical target key, 양수 epoch/generation/sequence/order, lowercase
SHA-256 receipt를 strict decode한다. event inbox·target remote tuple·cache generation·local applied
cursor와 reclaim별 claim/item receipt를 한 DB transaction에 반영한 뒤에만 ACK body를 만든다.
따라서 local commit 후 ACK 전 process crash가 나도 새 claim은 inbox side effect를 반복하지 않는다.

event payload fingerprint는 아직 공개 canonicalizer가 없으므로 Map이 생성한 opaque receipt로만
`event_id`/delivery/ACK에 결박한다. 동일 ID의 material 충돌, relay gap, stale epoch는 전체 claim을
rollback한다. fixed snapshot은 remote item 자체 Merkle와 PinVi desired head Merkle가 선언 count/root에
동시에 일치할 때만 `ready=true`가 된다.

Ruff/strict mypy와 실제 PostGIS crash-window·duplicate·gap·stale epoch·checksum 통합 **4 passed**다.
network worker는 여전히 default-off이며 exact OpenAPI fixture는 Map API lane 완료 뒤 pin한다.

**다음 한 작업**: 역할별 ServiceToken transport와 command lease/retry/DLQ publisher, ACK/NACK worker를
연결한다.

## 2026-07-31 (codex) — T-VN-41-P source generation/outbox 구현 완료

당시 Map `5222536e55720103514852a0bb139fd2b4d488da`의 shared golden fixture를 exact bytes로 vendor했고,
최신 main rebase 뒤 현행 source pin은 이 문서 상단의 재핀 항목이 정본이다. fixture의
SHA-256 `4408ea19ab4853e91ff2c3e2d62920369f01f35e5b262955ab354909702b94a5`로 고정했다. PinVi 독립
Python/SQL serializer가 source canonical UTF-8, fingerprint, NFC leaf order, empty/odd-promotion
Merkle root 전체 vector를 통과한다.

`20260731_0042` DB trigger는 user/admin/notice/copy/direct SQL을 포함한 모든 POI write에서 canonical
fingerprint가 바뀔 때만 source generation을 증가시키고 같은 transaction에 PUT/DELETE command를
남긴다. unrelated update는 no-op이며 hard-delete 뒤 tombstone도 남는다. 기존 active coordinate POI는
generation 1 + PUT으로 idempotent backfill한다. source decimal을 column scale로 먼저 반올림하지 않고
serializer에서만 `ROUND_HALF_EVEN`한다.

Ruff/strict mypy, shared vector와 5개 direct-writer inventory, 실제 PostGIS trigger integration
**14 passed**다. fresh PostGIS의 exact golden backfill과 `0041→0042→0041→0042`, 전체
`0042→0040` cleanup catalog, 최종 head 복귀도 통과했다. network worker는 아직 default-off다.

**다음 한 작업**: Map service OpenAPI/event fixture를 exact pin하고 strict command transport의
lease/retry/DLQ/replay를 구현한다.

## 2026-07-31 (codex) — T-VN-41-P durable schema 검증 완료

PinVi desired source를 모든 `TripDayPoi` writer에서 동일하게 얻도록 snapshot 좌표를 DB
generated column으로 정규화했다. nested/top-level 형태가 충돌하거나 좌표 pair·숫자·대한민국
경계 계약을 어기면 write 자체가 실패한다. POI별 active/tombstone head, command outbox,
at-least-once immutable inbox, local applied/remote ACK cursor를 분리한 consumer checkpoint도
`20260731_0041` migration에 추가했다. head는 일자 cascade hard-delete 뒤 tombstone/outbox를
보존하도록 POI UUID를 논리 참조하며 물리 FK를 두지 않는다. reclaim의 새 claim/lease는
immutable event를 덮지 않고 claim/item receipt로 별도 보존한다.

Ruff와 strict mypy, 실제 PostGIS integration **6 passed**, fresh DB의
`upgrade head → downgrade 20260721_0040 → upgrade head` 왕복이 통과했다. network worker와
projection trigger는 아직 활성화하지 않았으며 `ready=false`가 기본이다.

**다음 한 작업**: Map 공유 `cache-target-source-v1` golden fixture의 commit SHA와 hash를
고정한 뒤 PinVi 독립 serializer, source generation trigger/backfill, 78-symbol writer inventory
gate를 구현한다.

## 2026-07-31 (codex) — T-VN-41-P paired consumer docs-first 진입

Map `T-VN-41A/B/C`의 source generation, restore epoch, transaction-coupled result outbox를
소비하는 PinVi paired PR에 진입했다. CodeGraph로 `TripDayPoi` 영향 78 symbols와 user 함수 밖의
admin/notice/copy direct writer를 확인했으며 application hook만으로는 누락을 막을 수 없어 DB canonical
source projection과 command outbox를 같은 transaction 경계로 고정했다.

ADR-058과 execplan은 exact service path, 네 event type, global relay prefix와 target semantic tuple,
ACK crash window, poison/DLQ/replay, old epoch inbox/checkpoint/cache 격리, 역할별 principal, Merkle v1
공동 fixture CI와 default-off fail-closed gate를 정본화한다.

**다음 한 작업**: Map paired OpenAPI·Merkle golden fixture를 pin한 뒤 PinVi DDL/source projection과
78-symbol write-path fail-hard integration gate를 구현한다.

## 2026-07-31 (codex agent B) — C6c/T-VN 운영 완료 항목 아카이브

`docs/tasks.md`에 구현·머지·운영 검증이 끝난 뒤에도 열린 채 남아 있던
T-VN-20/#394, T-VN-03-P/#392, T-ADM-C6c를 제거하고 `docs/tasks-done.md`로 이관했다.
T-VN-20은 PR #395의 header-only public API key 소비, exact OpenAPI vendor 및 green
CI를 근거로 닫혔다. T-VN-03-P와 C6c는 PR #387/#393/#408의 canonical caller/principal
계약에 더해 n150 production exact pair의 PinVi-origin 관측 read
`ops:read` **200** / token 없음 **401**과 전체 principal 경계 **14/14** 통과를 최종
증거로 삼았다. issue #394와 #392는 모두 닫힌 상태다.

이번 변경은 추적 문서만 정리하며 코드·runtime·OpenAPI·DB schema를 바꾸지 않는다.

**다음 한 작업**: 이 문서 전용 PR을 CI green으로 병합한 뒤, 열린 백로그 정본
`docs/tasks.md`의 T-VN-SEC-03을 독립 PR로 진행한다.

## 2026-07-30 (codex) — T-VN-16C PinVi 다중 날짜 weather batch 소비 완료

kor-travel-map producer PR #902의 sparse `targets[{target_at, feature_ids}]` 요청과
target-local `cards[]`/`card_key` 응답을 소비한다. 날짜별 outbound worker를 없애고 한 Trip
view의 모든 날짜를 `POST /v1/features/weather/batch` 한 번에 보낸다. 전송 전에 target
366개, target당 ID 200개, 전체 pair 2,000개, `pair + 5 × unique feature` planning work
2,500, ID 256자 상한을 검증한다. 응답의 `known_at`, target 순서·시각·1일 horizon,
item ID·순서, card 참조·고아/누락/중복, metric 타입·aware datetime을 모두 decode한 뒤에만
투영한다.

Trip 응답은 일자별 `weather_cards`와 feature별 `found(card_key)`로 정규화한다. 같은
일자·기상 격자의 metric payload는 한 번만 직렬화하며 Python/Zod가 참조 card의 누락과
고아 card를 함께 거부한다. DST 전환일의 timeline horizon은 요청 `ZoneInfo`의 다음 날
offset이 아니라 응답으로 왕복한 고정 offset 기준 24시간으로 검증한다. found card에 해당
날짜 metric이 없어도 UI가 사라지지 않고 명시적인 날씨 없음 상태를 표시한다. 소유자와
공유 여행 화면이 같은 계약을 사용하며, `card_key`는 producer OpenAPI처럼 길이 제약 없는
문자열로 보존한다.

Trip view의 10초 budget과 부모 cancellation 전파는 유지한다. transport·timeout·입력·계약
실패는 부분 결과를 노출하지 않고 미결 weather 전체를 `unavailable`로 둔다. 31일 cap과
`not_requested`는 Python/Zod/Web에서 제거했다. vendored OpenAPI는 Map main
`94ace1a9a27d204fabb9645d1ffd43c47ea60079`, SHA-256
`0a7cabb3c10fedc55ff306fb3c0d856122108fe74da63877a02c8c8092209990`에 고정했다.

n150 재사용 `ktm-tvn45-db`는 migration head `0069_weather_series_catalog`와 fixture 범위가
맞아 새 clone·checkpoint·downgrade 없이 사용했다. 40일·45 POI 파괴적 Live UI는 한 직접
Trip read당 weather POST 정확히 1회, 다섯 parent 상태, weather found/no_data,
weather-only 503→복구, 단건 weather 0회, 40일차의 31일 생략 문구 부재와 활성 Trip 잔존
0건을 확인했다. 리뷰 수정 head의 최종 실행은 40일차 API 상태·card metric과 UI
summary/no-data arm을 직접 결합해 **1 passed (11.9s)**다. 첫 재실행은 fixture 이름에 좌표까지 붙인 실행 설정,
두 번째는 격리 API 기본 분당 60회 제한 때문에 cleanup만 실패했다. DB/build를 반복하지 않고
이름을 정정하고 rate limit을 끈 격리 API에서 실패 단계부터 재개했다.

적대 리뷰 2인은 중복 card metric의 feature별 재변환, DST offset 오류, 공유 UI 미배선,
producer보다 좁은 `card_key`, 40일차 false-green과 문서 drift를 확인했다. 회귀를 반영한
최종 재검토는 두 리뷰어 모두 P0~P3 0건이다.

**다음 한 작업**: PR #421 CI green 후 셀프 머지한다.

## 2026-07-30 (codex) — T-VN-16B weather batch 소비 구현·격리 검증 완료

Trip 상세/공유 view의 POI별 단건 weather 요청을 서버 batch projection으로 전환했다.
`KorTravelMapClient.get_weather_batch`는 Map의 200개 cap으로 dedupe/chunk하고 bitemporal
cutoff, 1일 timeline, 요청 순서/ID, 세 arm과 `WeatherMetricOut` 필드·aware datetime·유한수를
엄격히 검증한다. 여행 날짜의 한국 시각 자정을 `target_at`으로 사용해 그 날짜 24시간
timeline을 받고, 한 view의 모든 날짜는 같은 `known_at`을 사용한다.

`TripViewDay.weather_by_feature_id`는 같은 feature가 다른 날짜에 있을 때 값을 섞지 않으며
`found(card)|no_data|retired|suppressed|missing|unavailable|not_requested` 조합을 강제한다.
고유 날짜 최대 31개, worker 4개, view 전체 10초 budget으로 outbound를 제한하며 상한 초과는
서비스 장애와 다른 `not_requested`다. 부모 request cancellation은 worker에 전파한다. Web은 이
view만 렌더해 단건 `/features/{id}/weather` 호출을 하지 않고 weather 없음·parent lifecycle·
서비스 실패·날짜 상한 미조회를 구분한다.
Map OpenAPI는 생산자 main `6650aa71dbe2d6f940789f91e562ac3eec4702a6`, SHA-256
`87780f6642e7eb258c88ba62aa0d81fcd046b24917b21b1d03e22be14819436d`에 갱신했다.

현재 n150에서 최종 API unit **734 passed, 1 skipped**, Ruff **303 files**, strict mypy
**196 files**, Web **100**, schemas **8**, domain **71**, 전체 workspace lint/typecheck와
production build가 통과했다. 사전 전체 integration **397 passed, 3 skipped** 뒤 리뷰 수정
표적 trip-view integration **25**, Web weather UI **7**, 격리 mocked Playwright **1**도
통과했다. 보존 중인 Map 실데이터 clone은 schema head가 맞아 재사용하며 새 clone, checkpoint,
Alembic downgrade를 만들지 않는다.

리뷰 수정 head의 파괴적 Live UI는 재사용 clone과 격리 Map/PinVi stack에서 **1 passed
(8.1s)**다. 실제 여섯 parent 상태, weather found/no_data/retired, weather-only 503→복구,
단건 weather 요청 0회와 활성 Trip 잔존 0건을 확인했다.

**다음 한 작업**: 최종 정적·단위 gate와 main rebase를 마치고 PR CI green 후 셀프 머지한다.

## 2026-07-30 (codex) — T-VN-11-P 5상태 batch 소비자 완료

kor-travel-map의 `found|retired|suppressed|missing|unchanged` batch와 revision을 typed
consumer로 전환했다. `KorTravelMapClient`는 `1..200` 설정을 fail-fast하고 요청을 최대
200개씩 나눈다. 응답 ID·순서·arm·`trip_card`·PostgreSQL `bigint` revision을 엄격히
검증한다. process-local bounded LRU cache는 refresh generation과 revision fence를 함께
사용해 늦게 도착한 응답이 최신 card나 tombstone을 되돌리지 못하게 한다. transport 실패만
만료 snapshot을 `unverified`로 재사용하며, Web·Map·Mobile은 공용 resolver를 쓴다.

적대 리뷰에서 복원 snapshot의 flat `lon/lat` 때문에 지도 포인트가 전부 사라지는 결함,
out-of-order cache rollback, 동일 revision의 비공개→공개 복구를 막는 negative fence,
200개 초과 chunk 설정, stale API 문서를 찾았다. snapshot을 canonical `coord`로 고치고,
최신 refresh의 동일 revision·missing 뒤 낮은 revision 재생성을 허용하는 상태 전이와 설정
경계 회귀를 추가했다. vendored Map OpenAPI는
생산자 main commit `a738cd5529e5a301d3176cffddad2d3824f23d48`,
SHA-256 `84a23c59032e96d9aafb5ca13ddd4a285c7312457b5121f25618c5f1cae77924`에
고정했다. 생산자 최종 리뷰에서 DB 장애가 generic 500으로 새고 200개 planner-default
gate가 작은 seed에서 실제 실패한 점도 고쳐, 소비자가 의존하는 503 unavailable 계약과
운영 규모 PK-index plan을 함께 확정했다.

n150에서는 재사용 `ktm-tvn45-db`를 새 clone·migration·downgrade 없이 사용했다. 실제
`found|retired|suppressed|missing|unchanged`, 강제 503 `unverified`, 복구와 지도 포인트
4곳을 파괴적 Live UI로 검증했다. 여행은 매 실행 soft-delete하고 Map fixture는 원복했으며
격리 API/Web/proxy와 listener는 모두 제거했다.

**다음 한 작업**: Map 생산자 PR이 CI green으로 머지된 뒤 이 소비자 PR을 CI green·셀프
머지한다. 그 뒤 사용자 규칙대로 별도 Claude Code PR 사후 감사를 수행하고 Map Lane B
`T-VN-H37`로 이동한다.

## 2026-07-29 (codex) — curated detail snapshot canonical 경로 전환

**방금**: kor-travel-map Claude PR 사후 감사 issue #881에서 발견한 runtime/OpenAPI 분기를
소비자 우선으로 해소했다. `KorTravelMapAdminClient.get_curated_detail_snapshot()`은 이제
문서화된 `/v1/admin/features/curated/{id}/detail-snapshot`을 호출한다. 적대 리뷰 P2 3건을
반영해 exact path·AdminBFF proxy secret + actor·별도 service token을 함께 검증하고,
ADR-049와 active 통합 문서를 운영 gate/local-dev opt-out 경계로 정렬했다. n150 관련 테스트
**123 passed, 1 skipped**, strict mypy와 Ruff check/format을 통과했다.

**다음 한 작업**: 이 작은 소비자 PR을 CI green 후 머지하고, kor-travel-map 작업 브랜치에서
hidden alias를 제거한다. 이후 기존 정본의 다음 작업인 **TDR-mobile**로 복귀한다.

## 2026-07-28 (claude) — T-VN-SEC-02 next 15.5.22 보안 패치 완료

**방금**: **T-VN-SEC-02** — `next` 15.5.18→15.5.22로 web CVE 8건(Server Actions DoS·SSRF·cache confusion·
Server Function 노출 등, 전부 `<15.5.21` fixed) 제거(PR #414). **SEC-01의 "Next 16 major" 전제는 npm audit
union range 오독**이었고 실제 fix는 in-range 15.x 패치였다. next build/typecheck/lint/vitest 통과. 잔여
`next high`는 next가 exact-pin한 build-time postcss@8.4.31 + 미사용 optional sharp(앱 `next/image` 미사용)
전파분(exploit 불가) → T-VN-SEC-03로 이관. 적대적 리뷰 2명 approve.

이전 완료: **T-VN-SEC-01**(vitest v4, critical 제거, PR #412), **T-VN-STYLE-01**(Prettier baseline 207개 +
vendored 12개 `.prettierignore`, PR #413).

**다음 한 작업**: 사용자 지시 순서상 **TDR-mobile**(TDR web 완료 → day-color/공휴일/일출·일몰을 apps/mobile에
mirror, Sprint M-1 train). 그 외 blocker: **map issue #868**(canonical admin-proxy env 채택 후 rebuild) 해제
시 c6c 마이그레이션 → prod domain live e2e(TDR + WebSocket C7 edge) → 머지. 열린 task: T-VN-SEC-03(next-전파
transitive + Expo SDK-56), T-VN-11-P(map 5-state).

## 2026-07-26 (codex agent B) — T-VN-08 실데이터 live 통과·최종 재리뷰

PinVi trip view가 kor-travel-map batch 실패를 public projection unavailable로 오인하던 false-broken을
clean-cut했다. POI 계약은 중복 boolean 대신
`feature_resolution_state=not_linked|found|missing|unverified`를 정본으로 쓰며, UI도 missing의 “장소 정보
사용 불가”와 transport/contract 실패의 “저장된 정보 · 최신 상태 확인 실패”를 구분한다. 현재 2-state
decoder는 exact `found|missing` key, 완전·배타 partition, detail exact ID/표시 필드 타입, 중복 JSON key를
fail-closed로 검증한다. `feature_id.split("@")`를 제거해 opaque ID를 exact 왕복하며, prod DB linked POI
1행 중 legacy `@` ID는 0행임을 감사했다.

독립 적대 리뷰 2인의 P1/P2를 모두 반영했다. builder는 typed `KorTravelMapError`만 snapshot으로
degrade해 batch 인증/4xx/404/transport/contract 실패를 `unverified`로 두고 Python 코딩 오류는 숨기지 않는다.
비유한 JSON 수는 decode 경계에서 거부해 cache poison을 막는다. cache hit+uncached outage, future 5-state key,
내부 ID 불일치/invalid field, duplicate JSON member, multi-chunk all-or-nothing, 동일 feature 중복 POI count,
실제 HTTP client→typed TripView fallback을 회귀로 고정했다. 최종 n150 gate는 API **1,070 passed,
4 skipped**, Ruff check/format 301 files, strict mypy 196 files, Web unit 97, schemas 8, domain 65,
전체 TS workspace typecheck, 새 Web image mocked Trip Playwright **14 passed/1 VWorld-canvas skip**다.
5-state typed consumer는 `T-VN-11-P`, 발견한 `vitest` critical major 갱신은 `T-VN-SEC-01`로 추적한다.

n150 격리 branch API/Web image를 실제 PinVi DB와 kor-travel-map API에 연결했다. DB가 Alembic
0037에 머문 drift를 발견해 정식 0038→0039→0040 migration을 적용했고, UI로 실제 여행을 만들고 API로 실데이터 POI를 붙인 뒤
실 feature `found` + opaque ID `missing` → 강제 503에서 둘 다 `unverified`/snapshot 유지/broken 0 →
복구 후 `found|missing`/broken 1을 확인했다. test trip은 soft-delete해 활성 데이터에서 제거했고
row/POI는 retention 대상이다. cache-disabled sentinel, 고유 prefix, batch 재호출 증가, 지도 popup/집계까지
보강했다. CI 후속 Web image 재빌드 뒤 새 prefix 실행도 **Live Playwright 1 passed (17.4s)**다.

PR #409 첫 Web E2E는 VWorld key 없는 fallback에서 MapLibre popup이 마운트되지 않아 환경 의존 assertion이
실패했다. 상태→문구를 공유 순수 함수와 4-state Vitest로 고정하고 Web Actions에
`npm test --workspace @pinvi/web` 정규 gate를 추가했다. mocked 상태 E2E 5회 반복도 통과했다.

**다음 한 작업**: PR #409 후속 CI green을 확인해 머지하고 T-VN-11로 이동한다.

## 2026-07-21 (claude) — TDR T-309a+T-309b(통합 검색 autocomplete + 외부 pick add-POI) — web UI 마지막

**TDR Claude 단독 진행.** web UI DAG 전부 구현 완료: T-306(#404), T-307(#405), T-308(#406),
T-309c(#402), 그리고 **T-309a+T-309b(1 PR, `MapSearchBox`/`TripDetail` 커플링)** 구현·검증·리뷰 완료.
`MapSearchBox`를 `PlaceSearchResult` union autocomplete로 재작성(디바운스 2자·250ms + in-flight 취소 +
source 아이콘/배지 + address + kakao/naver attribution **및 provider_url back-link**), 소비자 2곳
(`TripDetail` add-POI, `FeatureMapView` fly-to) 갱신. `handleAddPlace`가 feature/external/manual 분기 —
**kakao/naver는 name+coord+external_ref만 저장(provider 파생 콘텐츠 미저장, §5.1)**, 서버 auto-fire용
source+external_ref, 외부 pick 성공 시 auto-request 안내. 단일 적대적 리뷰 P1(§5.1 category 영속화)/
P2(orphan external POI)/P3(§5.2 back-link 누락) 전부 반영. WSL 검증: web tsc 0 + lint 0 + vitest 93.

**다음 한 작업**: 이 PR CI green → 머지 후 **N150 live UI e2e**(파괴적 허용, WSL→SSH). trip detail의
day-delete/색 picker/일자 헤더/통합 검색/외부 pick add-POI/상세 모달 전 흐름을 실제 UI로 확인,
이어 N150 prod 최종 테스트. (TDR web UI 구현은 이로써 종료 — 남은 것은 라이브 검증뿐.)

## 2026-07-21 (claude) — TDR T-305(일자 rise/set backend) + T-309c(상세 모달) — backend 완료

**TDR Claude 단독 진행, 병행 착수.** 머지: T-306a(#396), T-301(#397), T-302(#398), T-303(#399),
T-304(#400), **T-309c(#402 상세 모달 본문)**. **T-305(PR #401, backend 마지막)** 구현·검증·리뷰 완료
(ETL lost-update 경합 P2 반영: fill UPDATE snapshot guard) — CI green, 머지 대기.
전용 `app.trip_day_rise_sets`(centroid 기준좌표) + `sync_trip_day_rise_sets`(get_trip 유지) +
build_trip_view emit + Dagster asset(KASI 배치 fill, 20분) + py/zod 계약. 부수: latent domain vitest
회귀(featureRequest source/external_ref) 수정.
**TDR backend(T-301~305) 전부 완료. 남은 것 = web UI + N150 live e2e.**
**다음 한 작업**: #401 머지 확인 후 남은 web UI 착수 —

- **T-306**(dep T-301,T-306a): day-delete confirm(F2, `ConfirmDialog` 소비) + out-of-range actionable
  배너/아이콘(F1). `TripDayControls`/`TripDetail`.
- **T-307**(dep T-301): per-day 색 picker(`TripDayControls`) + `display_marker_color` 렌더(지도+리스트
  뱃지 parity) + PoiEditor F7 + fit-bounds(F6/F7).
- **T-308**(dep T-301,T-305): 신규 `TripDayHeader.tsx`(effective date + 공휴일 뱃지 + 일출/일몰
  (`rise_set`/`rise_set_reference`)) + SharedTripView 렌더.
- **T-309a**(dep T-302): `MapSearchBox` onSelect union + address + source 아이콘 + 정렬 + attribution.
- **T-309b**(dep T-303): 외부 pick add-POI + best-effort auto-request UX + snapshot POI 렌더(+ T-309c의
  feature-less POI 모달 통합).
  T-306/307/308은 trip-detail 파일(TripDetail/TripDayControls/TripDayHeader)에서 겹치므로 순차, T-309a/b는
  분리 가능. 검증 [[wsl-verify-gate]], live e2e는 N150.

## 2026-07-21 (claude) — TDR T-304 feature detail-card + 외부 enrichment (PR 대기)

**TDR Claude 단독 진행.** 머지: T-306a(#396), T-301(#397), T-302(#398), T-303(#399).
T-304(ADR-056) 구현·검증 완료: `GET /features/{id}/detail-card` kind별 discriminated union 투영
(place/event/notice/price + generic fallback, 원본 detail/urls 미노출), match-confidence 가드
(정규화 포함/문자 bigram + haversine ≤300m, 오귀속 차단), 옵트인 `?providers=kakao,naver`(place만,
display-only, degraded_providers), `price` in-bounds 추가, py+zod+api-client 계약. WSL: ruff/mypy
--strict(195)/detail-card 13 pytest + web typecheck/lint/build/vitest 통과. 단일 적대적 리뷰 진행 중.
브랜치 `agent/claude-tdr-detail-card`.
**T-304는 PR #400로 머지 완료**(main 77aedbd). **다음 한 작업 = T-305**(ADR-055 §6, backend 마지막).
스코프(그라운딩 완료, 브랜치 `agent/claude-tdr-day-rise-set`):

1. 마이그레이션 신규 `app.trip_day_rise_sets` key `(trip_id, day_index)` — `TripPoiRiseSet`
   (`app/models/kasi.py`) 미러하되 day-keyed + reference_poi_id/reference_label 추가.
2. **결정적 기준 좌표**: 그 일자 POI centroid → 없으면 created_at-earliest(first-added) POI →
   없으면 pending_coord. locdate = effective_date(파생).
3. 서비스: day 생성 시 seed + effective_date 변경 시 **파생-date 일자에만 scope된 단일 batched
   UPDATE로 re-seed**(ADR-055). `build_initial_poi_rise_set`(`services/kasi.py`) 패턴 참고.
4. **Dagster asset** `pinvi_trip_day_rise_sets` — `apps/etl/pinvi/etl/assets/pinvi_kasi_special_days.py`
   미러(KasiResource + RetryPolicy + PinviDatabaseResource), pending 행을 KASI 출몰시각으로 fill.
   `assets/__init__.py`·`definitions.py`·`jobs.py`·`schedules.py`에 등록. (현재 poi rise/set fill
   asset은 없음 — day asset 신설.) 완료 시그널.
5. 읽기: `build_trip_view`가 `TripViewDay.rise_set` + `rise_set_reference`("XX 장소 기준") emit.
   py+zod 계약(`schemas/trip.py` + `packages/schemas/src/trip.ts`).
6. 테스트: 기준좌표 해석 단위 + reseed + build_trip_view day rise/set + ETL asset(KASI provider mock).
   이후 **web UI: T-306/307/308/309a-c** → N150 live e2e. 검증 [[wsl-verify-gate]] + apps/api pytest/ruff/mypy.

## 2026-07-21 (claude) — TDR T-303 외부 pick feature-request 파이프라인 (PR 대기)

**TDR Claude 단독 진행.** 머지: T-306a(#396), T-301(#397), T-302(#398). T-303(ADR-054 §7, F4)
구현·검증 완료: `source`+`external_ref`(POI+suggestion, 마이그레이션 0039), 전역 dedup(partial
unique index), best-effort decoupled auto-fire(분리 세션·예외 미전파), post-approval reconciliation
(external_ref→feature_id, added만), 이미 added면 즉시 연결, 수동 request_feature 전역 dedup,
py+zod 계약. WSL: ruff/mypy --strict(194)/pipeline 5+blast 41 pytest + web typecheck/lint/build/vitest 통과.
단일 적대적 리뷰 진행 중. 브랜치 `agent/claude-tdr-feature-request`.
**다음 한 작업**: 리뷰 반영 → T-303 PR·CI·머지 → **T-304**(detail-card: `GET /features/{id}/detail-card`
kind별 투영 + generic fallback + opt-in 외부 enrichment(display-only) + in-bounds price kind, ADR-056).

## 2026-07-21 (claude) — TDR T-302 Kakao/Naver Local + 통합 검색 (PR 대기)

**TDR Claude 단독 진행.** 머지: T-306a(#396), T-301(#397). T-302(ADR-054) 구현·검증 완료:
Kakao/Naver Local **표시 전용** client 2종(`kor_travel_geo` 미러, 부재/키 미설정=degrade),
`GET /search` source-tagged 재작성(`PlaceSearchResult[]` + internal-first short-circuit +
internal→kakao→naver + 소스별 degrade), "내 주변 검색" 좌표 Kakao-only + `location_audit`
`third_party_place_search`, `/features/search` 삭제, 순수 매핑 `services/place_search.py`,
py+zod+api-client 계약, `MapSearchBox` feature-source 브리지, `docs/api/search.md`. WSL:
API ruff/mypy --strict(193)/29+44 pytest + web typecheck/vitest 76/build 통과. 단일 적대적 리뷰 진행 중.
브랜치 `agent/claude-tdr-search`.
**다음 한 작업**: 적대적 리뷰 반영 → T-302 PR 생성·CI·머지 → **T-303**(feature-request 파이프라인:
`source`/`external_ref` first-class(POI+suggestion), best-effort decoupled auto-fire, GLOBAL dedup,
post-approval reconciliation, ADR-054).

## 2026-07-20 (claude) — TDR T-301 day 표시 모델 backend (PR 대기)

**TDR는 Claude 단독 진행**(레인 분리 폐지). #396(T-306a 모달 기반) 머지 완료. T-301(ADR-055
day presentation backend) 구현·검증 완료: `trip_days.date` override-only + effective_date 파생
(materialize 3경로 폐지 + 마이그레이션 0038), `core/markers.py`(일자 기본색+display 색), 일자
`marker_color` + POI `display_marker_color`, 공휴일 effective_date 기준, DELETE day 409
`DAY_HAS_POIS`+`?force`, rise/set seed 공용 `trip_day_effective_locdate`(admin 경로 포함), copy 색
보존, py+zod 계약. 단일 적대적 리뷰 P3 3건 반영. WSL: ruff/mypy --strict/blast-radius 63 passed
(전체 suite 최종 확인 중). 브랜치 `agent/claude-tdr-day-presentation`.
**다음 한 작업**: 전체 pytest 그린 확인 → T-301 PR 생성·머지 → **T-302**(Kakao/Naver Local
display-only client + config + `GET /search` typed source-tagged + location_audit + quota/cache +
api-client + `docs/api/search.md`, ADR-054).

## 2026-07-20 (claude) — TDR T-306a 웹 모달 기반 (레인 A 착수)

TDR 문서 PR #386이 main에 머지된 뒤, 레인 A(Claude)의 **백엔드 무의존 선행 작업**을
시작했다. 공용 `apps/web/lib/useModalDialog.ts`(focus-in/restore + Escape +
body scroll-lock(중첩 참조 카운트) + Tab focus-trap + backdrop pointer-safe close +
`role/aria-modal/aria-label(ledby)` 배선)와 제네릭 `components/ui/ConfirmDialog.tsx`
(danger tone = 경고 아이콘 + 빨간 버튼 + 취소 기본 포커스), Feature 상세 `components/map/
FeatureDetailModal.tsx` shell(데스크톱 중앙 / 모바일 bottom-sheet 반응형, loading/error/
children/footer 슬롯, 데이터 계약 무의존)을 신설했다. 기존에 `ConflictDialog` 등이
focus/Escape를 제각기 inline 재구현하던 것을 한 훅으로 수렴한다. 후속 T-306(F2 day-delete
confirm), T-309c(detail-card 본문)가 이 위에 올라간다.
WSL ext4 mirror 게이트 통과: 신규 vitest 22 + 전체 web unit `72 passed`, `tsc --noEmit`
클린, `next lint` 무경고, `next build` 성공. Codex는 아직 레인 B(T-301~) PR 미착수.
**다음 한 작업**은 T-306a PR을 열고, Codex가 T-301(day presentation backend, `out_of_range`/
`display_marker_color` 계약)을 랜딩하면 그 위에서 T-306(F2 confirm + F1 out-of-range 배너)을
잇는 것. 그 전까지 레인 A는 이 shell 소비처(T-309c 본문) 설계로 대기.

## 2026-07-20 (codex) — T-VN-20 public API key header-only docs-first

kor-travel-map PR #794가 public API key의 `?key=` query를 제거하고
`X-Kor-Travel-Map-Api-Key` header-only로 clean-cut했다. Pinvi issue #394에서 public client의 query
주입을 제거하고, service token이 없을 때만 public API key 헤더를 보내도록 소비 계약을 정렬한다.
vendored `openapi.user.json`과 contract gate도 security scheme/header 및 query 비노출을 검증한다.
첫 단일 리뷰의 P1 2건/P2 2건에 따라 batch ServiceToken-only allowlist, Map #794 전체 exact snapshot과
pinned hash/full equality gate, 세 env example·app-api Compose 배선, opt-in 실제 HTTP 인증 smoke까지
보강했다.
2차 리뷰의 P2 두 건에 따라 sibling 탐색 root off-by-one과 탐색 unit을 보정했고, VWorld Geo query와
Map header fallback, 실제 contract/live test 경로·opt-in 조건도 분리해 문서 drift를 제거했다.
3차 단일 적대적 리뷰에서 P0~P2 없이 승인받은 뒤 focused `32 passed, 4 skipped`, 전체 unit
`616 passed, 1 skipped`, Ruff lint/format, mypy, Compose config, exact snapshot hash/byte equality를
통과했다. live HTTP는 실제 credential과 feature id가 필요한 명시적 opt-in으로 남겼다.
**다음 한 작업**은 최신 main에 정렬한 커밋으로 draft PR을 열고 CI·리뷰 코멘트를 추적하는 것이다.

## 2026-07-19 (codex) — T-VN-03 관측 read principal docs-first

PR #387의 canonical ops principal이 consistency/log client 네 메서드에는 연결되지 않은
cross-repo blocker를 확인해 issue #392를 만들었다. exact route inventory상 PinVi runtime의
`/v1/ops/metrics`·`health-deep` direct caller는 없다. 설계 정본은
`docs/execplan/t-vn-03-ops-observability-principal.md`이며, 네 메서드는 `ops:read`만 전송하고
BFF/service fallback은 두지 않는다. 네 direct caller는 exact 관측 registry를 거쳐
`OpsToken`/`ops:read`만 전송하도록 구현했고, 외부 route·DTO가 그대로라 생성 artifact 변경은 없다.
**다음 한 작업**은 PinVi [PR #393](https://github.com/digitie/pinvi/pull/393)와 Map
[PR #782](https://github.com/digitie/kor-travel-map/pull/782)의 exact head를 동일 전문 리뷰어에게
교차 제출하는 것이다. 승인 전 테스트·lint·build는 실행하지 않는다.

## 2026-07-19 (codex) — kor-travel-map T-VN-13 ETag 소비자 결선

PR #772의 단일 전문 리뷰 결과에 따라 Admin feature PATCH/DELETE가 먼저
`/v1/admin/features/{feature_id}/revision`을 조회하고 raw ETag를 exact `If-Match`로 전달하도록
수정했다. upstream 412는 PinVi API에서도 412 `PRECONDITION_FAILED`로 보존하며 자동 재시도하지
않는다. **다음 한 작업**은 API gate·보안 감사를 통과시킨 소비자 PR을 main에 먼저 머지하고,
kor-travel-map PR #772를 `integration/t-vn`에 머지하는 것이다.

## 2026-07-19 (codex) — T-ADM-C7P API image provenance 머지 완료

C7 적대적 리뷰에서 PinVi API immutable image ID와 실제 source commit 사이에 검증 가능한 결박이
없음을 확인했다. Dockerfile의 OCI revision label, PinVi Compose build arg, clean `HEAD`/요청 revision,
build·deploy image label을 하나의 fail-closed 계약으로 구현했다. production wrapper는 clean `HEAD`를
자동 주입한다. 리뷰에서 확인한 live context TOCTOU/ignored 파일 혼입을 막기 위해 exact commit
`git archive` 임시 context만 사용하고, 검증한 image ID를 pin한 뒤 container 실제 image와 재대조한다.
archive 내부 canonical control file·고정된 환경/revision만 허용하며, image ID 불일치 시 API/Web을
제거한다. 운영 node mutation은 누락/smoke 환경을 거부하고, 직접 Compose build도
누락/`development`/비정상 commit을 거부한다.

운영 1차 경로인 `kor-travel-docker-manager` compose/service가 같은 build arg를 전달하고 label을 C6c
compatible-pair 증거에 결박해야 cross-repo gate가 완결된다. 단일 적대적 리뷰는 P0-P2 없이
`ACCEPT FOR TESTS`를 판정했다. provenance focused unit 39개와 API 전체 unit 605개(1 skipped)가 통과했고,
Ruff lint/format, API mypy strict 188개 source, Bash syntax, Docker Compose v5 mapping, 실제 Docker
production 음성/smoke 양성 label 검증과 PR CI도 통과했다. PR #389는 squash merge commit
`1c5c89c`로 main에 반영됐다. **다음 한 작업**은 manager 연동 및 N150 prod image
provenance/live UI E2E를 확인하는 것이다.

## 2026-07-19 (codex) — kor-travel-map T-VN-07 소비자 clean-cut 보완

PR #748의 단일 전문 리뷰에서 제거된 beach no-op query가 PinVi 공개 route·Python/TS
client·vendored OpenAPI에 남은 S2를 확인했다. 두 query를 소비자 전 계층에서 제거하고,
contract gate가 path뿐 아니라 query parameter shape도 검증하도록 강화했다.

같은 리뷰어가 scoped snapshot freshness와 상세 wire assertion까지 보완한 최종 diff를
승인했다. 관련 Python 테스트 31개, Ruff lint/format, mypy 188개 소스, API client
typecheck, JSON 검증을 통과했다.

**다음 한 작업**: PinVi PR과 kor-travel-map 문서 후속 PR을 열고 CI green으로 머지한다.

## 2026-07-18 (codex) — T-ADM-C6c 단일 적대적 리뷰 승인·WSL gate 통과

사용자 지시에 따라 최종 리뷰어 수를 1명으로 전환했다. 리뷰어는 exact 5초 preview timeout,
cancellation attempt/member/run fail-close projection, terminal status narrowing, TanStack Query generic과
Zod `partialRecord` 계약까지 최종 diff를 승인했다. 승인 뒤에만 WSL gate를 실행했다.

- API: Ruff·format·strict mypy 통과, unit `565 passed, 1 skipped`, integration `354 passed`, 마지막
  cancellation/config/client 회귀 `361 passed`.
- Web/workspace: lint·typecheck 통과, Vitest `120 passed`, Next production build 57 routes 통과.
- 보안 감사에서 테스트 이메일의 운영 도메인 28곳을 `example.com`으로 redaction했고, 해당 API 통합
  파일을 최종 상태로 다시 실행해 `32 passed`를 확인했다. 금지 파일·비밀 재료·운영 식별자 추가는 0건이다.
- PR #387 첫 Web E2E는 cross-origin mock이 실제 API의 `Access-Control-Expose-Headers: Retry-After`
  계약을 누락해 127 pass/1 fail이었다. fixture를 실제 CORS 계약과 맞추고 CI 재실행을 대기한다.
- 남은 완료 gate: PR CI/merge, map·Pinvi 동일 image 조합, N150 prod live UI E2E와 rollback smoke.

T-ADM-C6c는 운영 증거가 생기기 전까지 열린 상태로 유지한다. **다음 한 작업**은 보안 감사를 통과한
변경을 PR로 올리고 CI green 뒤 병합하는 것이다.

## 2026-07-18 (codex) — T-ADM-C6c pass13 exact 404 분류

취소 404는 `code=PIPELINE_EXECUTION_NOT_FOUND`가 정확히 결합된 경우에만 결과가 확정된 거절로
분류해 polling·행 잠금을 해제하고 form·입력·재시도를 보존한다. code가 없거나 다른 일반 404와 route
drift는 결과 미확정으로 남겨 job별 reconciliation을 계속한다. exact/wrong-code 404 UI E2E fixture와
계약 문서를 갱신했으며 테스트/lint/build 없이 `git diff --check`만 확인한다.

## 2026-07-18 (codex) — T-ADM-C6c pass12 결정적 취소 거절 복구

Provider sync 취소 UI는 400/401/403/422/429처럼 결과가 확정된 요청 거절을 reconciliation 집합에서
제거하고 form·입력을 유지해 수정 후 즉시 재시도할 수 있게 했다. 409·5xx·전송 오류처럼 dispatch 결과가
불확실한 경우에만 job별 상세 polling과 blind-retry 잠금을 유지한다. 두 사유 입력은 backend 계약과 같은
500자 `maxLength`·submit 검증·카운터를 제공한다. 422 뒤 상세 GET 0회·잠금 해제·재시도를 고정한 UI E2E를
추가했으며 테스트/lint/build 없이 `git diff --check`만 확인한다.

## 2026-07-18 (codex) — T-ADM-C6c pass11 retry header/CAS snapshot 고정

409 in-progress와 typed 502/503의 raw `Retry-After`를 ASCII digit-only 1..300으로 고정하고 누락·0·음수·
범위 초과·garbage/whitespace를 uncertainty로 수렴시켰다. definitive 409 unsafe는 header 존재 자체를
거부하며 Python proxy와 공용 TS API client도 같은 parser 범위를 사용한다. attempt finish 전
`in_progress/error=null`에서 member `cancel_failed`와 terminal run이 공존하는 CAS snapshot만 허용하고
impossible 조합은 거부했다. structured error code/message trim non-empty와 member operation kind exact DB
constraint를 추가했다. 회귀 fixture와 한국어 계약을 갱신했으며 테스트/lint/build 없이
`git diff --check`만 확인한다.

## 2026-07-18 (codex) — T-ADM-C6c pass10 retry/failed lifecycle 정합화

retry attempt가 이전 unresolved `cancel_failed` subset만 복사해 resolved root/requested member를 생략하는
Map lineage를 허용하되 최초 attempt의 full root topology 검증은 유지했다. failed attempt에는 definitive
attempt error 아래 exact-base retryable member/run evidence와 hidden-base definitive evidence가 섞일 수
있도록 실제 Map invariant 1423/1483 행렬로 교정했다. attempt/run timestamp, exact
`requires_run_termination`, resolved member/Dagster terminal mapping과 typed 502/503 outer-detail evidence
결박을 추가했다. 회귀 fixture와 한국어 계약을 갱신했으며 테스트/lint/build 없이 `git diff --check`만
확인한다.

## 2026-07-18 (codex) — T-ADM-C6c pass9 failed 오류 정책 고정

attempt `failed`의 attempt error와 definitive `cancel_failed` member error를 Map의 failed canonical code로
고정하고, `cancel_failed` run error는 retryable/failed canonical code 합집합으로 제한했다. hidden
frozen-base mismatch의 run 결과 완화는 유지하되 definitive 오류 근거에는 적용하지 않는다. allowed
failed code 양성, retryable attempt/member error와 비계약 run error 음성 fixture 및 한국어 계약을
갱신했으며 테스트/lint/build 없이 `git diff --check`만 확인한다.

## 2026-07-18 (codex) — T-ADM-C6c pass8 attempt 분기 교정

모든 canonical run 결과를 허용하는 범위를 definitive attempt `failed`의 hidden frozen-base mismatch로
한정했다. `retryable`은 termination-required run-backed failed member와 matching run이 모두
`cancel_failed`이고 attempt/member/run 오류가 Dagster retry-capable code인 exact 조합만 허용한다.
failed 양성과 retryable 양·음성 fixture 및 한국어 계약을 갱신했으며 테스트/lint/build 없이
`git diff --check`만 확인한다.

## 2026-07-18 (codex) — T-ADM-C6c pass7 cancellation transition 보정

definitive failed의 `cancel_failed` member는 frozen base mismatch가 독립 근거이므로 특정 run 결과로
제한하지 않는다. `pending`, `cancelled`, `already_terminal`, `cancel_failed` canonical run을 모두
허용하되 각 run shape, resolved member 불가능 전이와 noncanonical enum 거부는 유지했다. 관련 양성·
음성 fixture와 계약 문서를 갱신했으며 테스트/lint/build 없이 `git diff --check`만 확인한다.

## 2026-07-18 (codex) — T-ADM-C6c pass6 적대적 리뷰 보강

Map SQL의 effective vector를 request filter와 representative pair의 exact 합집합으로 검증하고,
standalone 임의 깊이 descendant를 recursive root projection으로 인정했다. typed 409는 code별 full
detail/root-only/empty shape와 workflow status를 구분하며, definitive failed의 terminal run/member
tracking drift를 실제 transition matrix대로 보존한다. grid canonical scope·POI allowed scope와 선택된
projected member status를 고정했다.

Web은 pagination/status placeholder 동안 stale 행 mutation을 전부 잠근다. 여러 reconciliation의
경고·notice·retryable 문구는 job ID별 query/message map으로 결합한다. 회귀 fixture와 계약 문서를
갱신했으며, 지시대로 테스트/lint/build는 실행하지 않고 `git diff --check`만 수행한다.

## 2026-07-18 (codex) — T-ADM-C6c pass5 계약 완결성 보강

실제 Map 응답을 다시 대조해 non-exact update filter와 빈 대표 pair, update/standalone의 비대표 child
상세를 허용했다. frozen cancellation은 anchor와 노출된 모든 member를 포함해야 하며 full typed detail,
member/run 결과·terminal/error 불변식을 공통 검증한다. 모든 ops 성공의 `meta.duration_ms/request_id`와
전달 request ID 상관관계, grid detail URL·preview/scope-refresh·canonical/orphan·pair 기준 active/latest를
fail-close한다. UI cursor 전환 중 stale 이동을 잠그고, 여러 취소 reconciliation을 job별 집합으로 유지한다.

회귀 fixture와 계약 문서를 갱신했다. 사용자 지시대로 테스트/lint/build는 실행하지 않았으며 최종
`git diff --check`만 확인한 뒤 리뷰 단계로 넘긴다.

## 2026-07-18 (codex) — T-ADM-C6c 최종 적대적 리뷰 blocker 반영

목록의 canonical URL과 필수 page metadata를 요청 filter/page size와 대조하고, 상세 요청 job id를
execution/import job/standalone 또는 update-request root/frozen cancellation member까지 reciprocal하게
검증한다. import/update provider/dataset topology와 mirrored lifecycle을 대조한다. provider_dataset의
optional 원 scope는 있으면 canonical effective 값과 같고, selector-none은 null requested scope와
`dataset_wide` effective/direct-member scope를 쓴다. root의 다른 child pair와 child 상세 요청은
허용하되 provider/dataset pair 중복은 거부한다. cancellation POST와 상세는 frozen member의 모든
non-null Dagster run exact 집합과 run 목록, termination-required non-null을 같은 검증기로 대조한다.
목록 UUID filter는 HTTP 경계에서 parse해 소문자 hyphen 정규형으로 upstream/provenance에
사용한다. 취소 감사는 upstream POST 전 `cancel.started` commit과 같은 `request_id`의 성공/typed 실패/
불확실 결과 기록으로 나눠 응답 유실에도 운영자와 `access_reason`을 보존한다.

transport loss 외에도 dispatch 뒤 2xx invalid JSON·누락 envelope·예상 밖 5xx·projection drift는 모두
503 `PIPELINE_CANCELLATION_OUTCOME_UNCERTAIN`과 canonical detail GET 경로를 반환한다. 명시적인 typed
409 problem과 502 `DAGSTER_TERMINATE_FAILED`, 503
`DAGSTER_UNAVAILABLE|DAGSTER_TERMINATION_TIMEOUT` 쌍만 status/code/details/`Retry-After`를 그대로
보존한다. 그 밖의 502/503 code는 결과 불확실이다.

취소 typed 409는 cancellation in-progress/unsafe만 보존하고 404 execution-not-found의 code/details를
유지한다. UI는 성공 뒤 stale `keepPreviousData`와 network/500을 포함한 모든 오류에서 detail/list/grid를
재조회하며 fresh 상세가 terminal 또는 retryable을 확인하기 전 해당 job 행의 blind retry만 막는다.
cursor 다음/이전 이동으로 50개 이후 job도 조회·취소한다. operator는 provider read만 가능하고 취소
button/form은 보지 못한다.

**검증 상태**: 사용자 지시대로 두 적대적 리뷰 승인 전에는 테스트/lint/build를 실행하지 않았다.
추가한 음성 fixture와 gate는 리뷰 승인 뒤 실행한다.

**다음 한 작업**: 두 리뷰어가 최종 diff를 승인하면 API unit/integration, Web type/lint/E2E와 전체 gate를
실행한다.

## 2026-07-18 (codex) — T-ADM-C6c Alpha 적대적 리뷰 5건 반영

공용 `Settings`의 codegraph 영향도(94 symbols/49 files)를 먼저 확인하고 Alpha 리뷰 5건을 코드·계약·
테스트에 반영했다. 운영 map admin URL은 HTTP(S) + 허용 host 2개 + `:12701` + root로 한정했고,
`PINVI_ENVIRONMENT`는 다섯 canonical 값만 받는다. 비운영 token도 둘 다 비었을 때만 opt-out하며,
부분 설정·32자 미만·Unicode whitespace·동일 token은 시작 실패다.

취소 409/502/503은 status/code/details/`Retry-After`를 보존한다. Pinvi에 import-job 상세 GET을
추가하고 UI는 canonical cancellation overlay가 확인될 때까지 재시도를 잠근다. E2E fixture의 두 번째
blind POST는 제거했다. Provider 응답/schema/UI는 `schedule_source_status/errors`를 보존하고 Dagster
schedule 출처 장애 배너를 표시한다.

**검증 상태**: 이번 변경 레인의 지시에 따라 테스트/lint/build는 실행하지 않았고 최종
`git diff --check`만 실행 대상으로 남겼다. T-ADM-C6c와 관련 이슈는 WSL gate와 N150 prod live UI
E2E 증거가 생긴 뒤 닫는다.

**다음 한 작업**: 변경을 독립 리뷰한 뒤 허용된 gate를 실행하고 map → Pinvi 순서로 배포해 N150
상세/list reconciliation과 degraded schedule 배너를 검증한다.

## 2026-07-18 (codex) — T-ADM-C6c canonical admin ops 계약 확정

kor-travel-map PR #724가 legacy admin ops API를 clean-cut했지만 Pinvi `origin/main@48085afb`의
admin client가 삭제된 경로를 계속 호출하는 배포 차단을 확인했다. 경로 alias나 frontend BFF
secret 공유로 되돌리지 않고 다음 두 PR로 복구한다.

- kor-travel-map: `/v1/ops/datasets*`와 `/v1/ops/pipeline*`에만 적용되는 고정 actor 기반
  service/operator principal을 추가한다. `X-Kor-Travel-Map-Ops-Token`은 서버 전용이고,
  `X-Kor-Travel-Map-Ops-Scope`는 GET의 `ops:read`, cancellation POST의 `ops:cancel`을 명시한다.
  token 누락은 401, 유효하지만 method와 맞지 않는 scope는 403, 알 수 없는 scope는 422로
  RFC7807 응답한다. 기존 admin frontend proxy 인증과 CIDR 정책은 그대로 유지한다.
- Pinvi: provider grid는 `GET /v1/ops/datasets`, ETL 상태는
  `GET /v1/ops/pipeline/overview`, import job 목록은
  `GET /v1/ops/pipeline/executions?kind=import_job`, 취소는
  `POST /v1/ops/pipeline/executions/import_job/{id}/cancel`만 호출한다. 삭제 경로 문자열은
  production·test에서 모두 제거하고 upstream canonical DTO를 Pinvi admin 표시 DTO로 한 곳에서
  투영한다. ops 호출에는 BFF secret/actor header를 보내지 않는다.

**다음 한 작업**: 문서 계약대로 map principal PR을 먼저 완료한 뒤 Pinvi caller PR을 rebase하고,
양 저장소 contract test와 동일 image 조합 smoke를 거쳐 map → Pinvi 순으로 배포한다.

## 2026-07-15 (claude) — TDR(Trip Detail Rewrite) 계획 + 문서화 (ADR-054/055/056)

여행 상세 페이지 8개 feature 재작성을 **계획→문서화**했다(구현은 후속). 7개 서브시스템 이해 패스 →
플랜 초안 → **6차원 적대적 리뷰**(아키텍처/데이터모델/외부-ToS/UX-모바일/task분할/완결성) + 합의
directive → 문서 작성 워크플로로 진행했다. 적대적 리뷰가 잡은 실제 blocker를 설계에 반영: (1)
`ensure_trip_day`가 day.date를 materialize해 `date ?? derived`가 깨짐 → effective_date는 항상 파생,
`trip_days.date`는 override 전용; (2) Kakao/Naver ToS는 provider 콘텐츠 영속·제3자 전달 금지 →
display-only, user-authored 필드 + opaque external_ref만 저장; (3) auto-fire는 POI 생성과 decouple +
global dedup + 승인 후 reconciliation; (4) day 일출/일몰은 sort_order 불안정 → 전용
`trip_day_rise_sets`(결정적 기준 좌표); (5) 지도/리스트 색 divergence → 서버 `display_marker_color`
단일화; (6) 검색 3중 엔드포인트 → `GET /search` 단일 typed 계약(`/features/search` 삭제); (7) A 레인
intra-collision → `TripDayHeader.tsx` 추출 + 파일 소유 규칙.

**산출물(docs PR)**: ADR-054(외부 provider Kakao/Naver Local + `/search` 통합 + feature-request 확장,
ADR-015 supersede), ADR-055(trip-day 표시 모델 — effective_date/out_of_range/일자 색/display_marker_color/
전용 rise_set), ADR-056(feature `detail-card` kind별 투영 + 옵트인 enrichment + 공용 `useModalDialog`);
`docs/execplan/trip-detail-rewrite.md`(마스터 계획 + task DAG); `docs/integrations/kakao-naver-local.md`;
`docs/tasks.md` TDR 백로그(T-301~T-309c, 레인 A=Claude / B=Codex); `docs/design/marker-palette.md`
일자 색 tier; CLAUDE.md ADR 현황(→ADR-056, 다음=057). **T-300(공휴일 read-path)은 PR #383로 이미 머지됨.**

**다음 한 작업**: 이 docs PR 머지 후 — Codex(B)는 T-301(day presentation backend)부터, Claude(A)는
shared 파일을 안 건드리는 **unblocked 스타터**(`useModalDialog` 훅 + `ConfirmDialog` +
`FeatureDetailModal` shell)를 T-301 계약 window 동안 착수. A UI task(T-306~)는 T-301 스키마 확정 후 진입,
자주 rebase. 각 task 완료 시 tasks-rule §7 + 교차 에이전트 PR 리뷰(execplan §5).

## 2026-07-10 (codex) — Admin 메뉴 정렬 + 여행 날짜 공휴일 표시

Admin UI 좌측 메뉴의 선택 항목에서 아이콘/글자 세로 정렬이 흔들리지 않도록 nav link 정렬을 보정했다.
사용자 여행 날짜 UI는 TripView day의 `holidays` 배열을 통해 KASI 공휴일이면 `공휴일 · <이름>`을 함께
표시한다. API는 `app.kasi_special_days` 중 `is_holiday=true` 항목만 날짜별로 묶어 TripView day에 포함한다.

변경:

- `apps/web/app/(admin)/admin/layout.tsx` nav link class에 `items-center`를 추가했다.
- `apps/api/app/schemas/trip.py`, `apps/api/app/services/trip_view_builder.py`에 TripView day 공휴일
  응답을 추가했다.
- `packages/schemas/src/trip.ts`와 `packages/schemas/src/index.ts`에 `TripDayHoliday` schema/type을
  추가했다.
- `apps/web/lib/tripDateLabels.ts`를 추가하고 여행 상세/공유/목록 날짜 표시가 같은 helper를 쓰게 했다.
- `apps/web/components/trips/TripDetail.tsx` day 목록에 공휴일 badge를 추가했다.
- API 통합 테스트, Web 단위 테스트, 여행 상세 E2E에 공휴일 표시 검증을 추가했다.

검증:

- 로컬: `git diff --check`
- 로컬:
  `PATH="$PWD/apps/api/.venv/bin:$PATH" apps/api/.venv/bin/python -m py_compile apps/api/app/schemas/trip.py apps/api/app/services/trip_view_builder.py apps/api/tests/integration/test_trip_view_builder.py`
- 로컬:
  `PATH="$PWD/apps/api/.venv/bin:$PATH" apps/api/.venv/bin/python -m pytest -s apps/api/tests/integration/test_trip_view_builder.py -q`
  → 4 passed
- N150 Docker runner: `npm -w @pinvi/web run typecheck`
- N150 Docker runner: `npm -w @pinvi/web run test -- tripDateLabels.test.ts` → 2 passed
- N150 Docker runner: `npm -w @pinvi/web run build`
- N150 Docker runner:
  `PLAYWRIGHT_BASE_URL=http://127.0.0.1:12855 npx playwright test -c .codex-playwright.no-webserver.config.ts trip-detail.e2e.ts --grep 공휴일 --workers=1`
  → 1 passed

주의:

- N150 `12805`는 운영 Web 컨테이너가 점유 중이다. branch code mock E2E는 임시 Next 서버 `12855`에서
  실행했다.

**다음 한 작업**: PR을 생성해 머지하고 N150 라이브 UI E2E와 스크린샷 확인을 진행한다.

## 2026-07-10 (codex) — 여행 상세 지도 feature 표시 + 수동 POI 생성

여행 상세 지도에서 `features/in-bounds`를 조회해 현재 viewport의 `kor-travel-map` feature marker를
함께 표시한다. 이미 여행에 담긴 feature id는 보조 feature layer에서 숨기고, feature marker popup에서
선택 일자에 추가할 수 있다. feature가 없는 지점은 PC 우클릭 또는 모바일 long-touch로 POI 생성
다이얼로그를 열며, 다이얼로그는 `/geo/reverse` 주소 후보를 보여주고 POI snapshot에 주소/행정구역을
저장한다.

변경:

- `geoApi.reverse({ lon, lat })` endpoint를 api-client에 추가했다.
- `TripMapView`가 선택적으로 feature layer를 조회·렌더링하고, 우클릭/long-touch 좌표를 부모로 전달한다.
- `TripManualPoiDialog`를 추가해 reverse geocode 주소를 표시하고 이름 기본값으로 사용한다.
- 수동 POI는 `feature_id: null`, `feature_snapshot.coord/address_label/address/region`, 기본
  `P-08/marker`로 저장한다.
- `trip-detail.e2e.ts`에 feature marker 표시와 빈 좌표 POI 생성 payload 검증을 추가했다.
- `NEXT_PUBLIC_VWORLD_API_KEY`는 root `.env`에서 `apps/web/.env.local`로 로컬 복사해 N150 web build가
  실제 VWorld canvas를 띄우도록 했다(값 미출력, ignore 대상).

검증:

- N150 Docker runner: `npm -w @pinvi/web run build` 통과.
- N150 Docker runner:
  `PINVI_E2E_EXPECT_VWORLD_CANVAS=1 npm -w @pinvi/web run test:e2e -- trip-detail.e2e.ts --workers=1`
  → 11 passed.
- N150 Docker runner:
  `PINVI_E2E_EXPECT_VWORLD_CANVAS=1 npm -w @pinvi/web run test:e2e -- trip-detail.e2e.ts trip-mutations.e2e.ts trip-attachment.e2e.ts --workers=1`
  → 15 passed.
- 스크린샷 3장 생성: `01-desktop-feature-map.png`, `02-desktop-poi-dialog.png`,
  `03-mobile-longpress-poi-dialog.png`.
- 로컬: `git diff --check`.

**다음 한 작업**: PR을 생성해 머지한다.

## 2026-07-10 (codex) — 여행 상세 Day Plan 문구·날씨 API 정합성 정리

여행 상세 Day Plan의 weather 조회를 `kor-travel-map` 최신 weather 계약의 `asof` query 기준으로 맞췄다.
Day Plan 안의 중복 `레이어` 문구와 빈 장소 안내 문장을 제거하고, 일자 이름 변경은 별도 팝업으로
분리했다. 모바일 상세 상단 버튼/상태 배지 겹침을 줄이고, 여행 기간이 잘못된 상태에서는 일자 추가를
막도록 검증을 추가했다. 모바일 드로워의 `일자 추가`는 `편집`/복사/삭제 액션 줄로 올렸고, 일자별
이름 변경·삭제와 파일 업로드는 제목 오른쪽 아이콘 버튼으로 정리했다. 파일 목록은 기본 닫힘 상태로
접히며, 여행 상세 지도 마커는 27px 크기에서도 maki 아이콘이 실제 표시되도록 보정했다.

변경:

- `featureApi.weather(featureId, { asof })`를 추가하고, 여행 일자 끝 시각
  `YYYY-MM-DDT23:59:59+09:00`로 날씨를 조회한다.
- Day Plan에서 `일정 레이어`, `지도 레이어`, `등록된 장소가 없습니다` 같은 자리만 차지하는 안내
  문구를 제거했다.
- 일자 이름 변경 input을 Day Plan 본문에서 빼고 `이름 변경` 팝업으로 옮겼다.
- 모바일 상세 드로어에서 `편집`/`일자 추가`/`TripActions`를 최상단으로 올리고, 상단 overlay 겹침을
  줄였다.
- 일자 추가 전 start/end date 형식, 종료일 역전, 기간 초과, 중복 day index를 검증한다.
- `TripAttachments`의 업로드 버튼을 아이콘으로 줄이고, 목록 토글을 추가해 기본 닫힘 상태로 렌더링한다.
- 여행 상세 지도 마커는 `PinMarker` 위에 maki SVG 이미지를 올려 CSS mask 로딩 문제 없이 아이콘을
  표시하고, `alert`/`camera`/`walking`은 Maki 8.0.0에 존재하는 아이콘으로 alias 처리한다.

검증:

- 로컬: `git diff --check`
- 로컬: `apps/api/.venv/bin/ruff check apps/api/tests/integration/test_features_api.py`
- 로컬: `apps/api/.venv/bin/python -m py_compile apps/api/tests/integration/test_features_api.py`
- 로컬:
  `PATH="$PWD/apps/api/.venv/bin:$PATH" apps/api/.venv/bin/python -m pytest -s apps/api/tests/integration/test_features_api.py::test_weather_maps_flat_metrics -q`
  → 1 passed
- N150 Docker runner: 임시 worktree + `PLAYWRIGHT_BASE_URL=http://127.0.0.1:12855`에서
  `npm -w @pinvi/web run build` 통과.
- N150 Docker runner:
  `npm -w @pinvi/web run test:e2e -- trip-detail.e2e.ts trip-mutations.e2e.ts trip-attachment.e2e.ts --workers=1`
  → 14 passed
- N150 모바일 스크린샷 4장 생성:
  `01-mobile-map.png`, `02-mobile-drawer.png`, `03-mobile-day-title-dialog.png`,
  `04-mobile-files-collapsed.png`. 스크린샷 summary에서 marker `27 x 40.5`, maki `swimming`
  `naturalWidth=15`, 하단 chip/attribution 비겹침, 파일 목록 기본 접힘을 확인했다.

주의:

- 로컬 Web/API client standalone typecheck는 `node_modules` 부재 상태에서 `/mnt/f` 여유 공간 부족으로
  `npm ci`가 `ENOSPC`/`EIO`를 내 실행하지 못했다. 생성된 partial `node_modules`는 삭제했다.
- N150 검증은 운영 checkout을 더럽히지 않도록 임시 detached worktree에서 수행했고, 실행 후 임시 worktree,
  patch, 임시 VWorld key 파일을 삭제했다.

**다음 한 작업**: PR을 생성해 머지한다.

## 2026-07-09 (codex) — Day Plan inline 파일·날씨·모바일 선택 개선

여행 상세 Day Plan에서 날짜가 없는 여행도 패널 내부의 `일자 추가` 버튼으로 새 일자를 만들 수 있게
했다. 각 일자/장소 카드 안에서 파일 업로드와 목록 확인을 바로 할 수 있고, 날짜에 맞는 weather
metric이 있을 때만 현재 날씨·예보·미세먼지를 표시한다.

변경:

- Day Plan 헤더와 빈 상태에 `일자 추가` 버튼을 추가했다.
- 날짜별/장소별 첨부를 Day Plan 안에 compact 모드로 노출했다.
- 날짜에 맞는 feature weather metric만 골라 표시하는 `TripWeatherSummary`를 추가했다.
- 모바일 상세 드로어에서 장소를 선택하면 패널을 닫아 지도 선택 위치를 바로 보게 했다.
- Day Plan 통계 카드와 일자/장소 카드의 테두리·여백을 줄였다.

검증:

- 로컬: `git diff --check`
- N150: `npm -w @pinvi/web run typecheck`
- N150: `npm -w @pinvi/web run build`
- N150 Playwright: `trip-detail.e2e.ts` 9 passed (`PLAYWRIGHT_BASE_URL=http://127.0.0.1:12855`)

**다음 한 작업**: PR을 생성해 머지하고 N150에 배포한다.

## 2026-07-09 (codex) — 여행 목록 예정/지난 탭 정렬

여행 목록의 기본 표시를 예정 여행 중심으로 바꿨다. 지난 여행은 별도 탭에서 관리하고, 각 탭의 목록은
여행 시작일 오름차순으로 정렬하며 같은 날짜는 여행명 오름차순으로 정렬한다. 날짜가 없는 초안은 예정
탭의 날짜 있는 여행 뒤에 제목순으로 표시한다.

변경:

- `/trips` 기본 탭을 `예정`으로 바꾸고 `전체` 탭을 제거했다.
- `TripDashboard` 목록 정렬을 `start_date`/`end_date` 기준 오름차순 + 한국어 제목 오름차순으로 명시했다.
- 새로 저장한 날짜 미정 초안은 예정 탭에 남도록 유지했다.
- `trips-dashboard.e2e.ts`에 예정/지난 분리와 동일 날짜 제목순 회귀 테스트를 추가했다.

검증:

- 로컬: `git diff --check`
- N150: `npm -w @pinvi/web run typecheck`
- N150: `npm -w @pinvi/web run build`
- N150 Playwright: `trips-dashboard.e2e.ts` 4 passed

**다음 한 작업**: PR을 생성해 머지하고 N150에 배포한다.

## 2026-07-08 (codex) — 모바일 여행 상세 지도 우선 레이아웃 압축

Samsung Internet 모바일 상세 화면 캡처에서 전역 앱 헤더와 상세 상단 정보가 지도 화면을 과하게
밀어내는 것을 확인했다. 모바일 상세는 지도 화면을 우선하고, 메뉴는 필요할 때 드로어로 꺼내 쓰는
방향으로 한 번 더 압축한다.

변경:

- `AppShell`은 모바일 웹 + `/trips/{uuid}` 상세 경로에서만 전역 사용자 메뉴와 main padding을 제거한다.
- 모바일 웹 판정은 폭/모바일 UA에 더해 touch + coarse pointer 조건도 반영한다.
- `TripDetail`은 모바일에서 `100svh` 지도 surface를 기본으로 잡고, 뒤로가기·패널 열기·레이어 추가만
  담은 얇은 지도 오버레이를 사용한다.
- 상세 탭, 실시간 상태, 편집/복사/삭제 액션은 모바일 드로어 내부로 이동한다.
- Samsung Internet 상세 e2e는 전역 메뉴 제거, compact top panel 높이, 지도 상단 배치를 검증한다.

검증 예정:

- N150: Web typecheck/build
- N150 Playwright: `trip-detail.e2e.ts`
- PR/GitHub Actions

**다음 한 작업**: PR을 생성해 머지하고 N150에 배포한다.

## 2026-07-08 (codex) — Samsung Internet 모바일 웹 레이아웃 판정 보강

Samsung Internet에서 `/trips`와 `/trips/[tripId]`가 PC 레이아웃처럼 보이는 문제를 재점검했다.
서브에이전트 검토 결과 `/m/...` 별도 URI는 만들지 않고 canonical URI를 유지하되, 내부 모바일/PC
레이아웃을 명시적으로 분리하는 방향이 맞다는 결론이다.

변경:

- `useMobileWebLayout` hook 추가: `max-width: 1023px` 또는 모바일 브라우저 UA를 모바일 웹 레이아웃으로
  판정한다.
- `/trips`는 모바일 판정 시 지도 섹션을 숨기고 목록/관리 폼 토글 레이아웃을 유지한다.
- `/trips/[tripId]`는 모바일 판정 시 `lg:grid`/`lg:flex` 데스크톱 class를 넣지 않아 상세 패널을
  기본 숨김 + 왼쪽 드로어로 유지한다.
- Samsung Internet Android UA + 큰 layout viewport 조건의 e2e 회귀를 목록/상세에 추가했다.

검증 예정:

- `git diff --check`
- PR/GitHub Actions

**다음 한 작업**: PR을 생성해 머지한다.

## 2026-07-08 (codex) — `/trips` 모바일 목록 우선 레이아웃

모바일 웹의 여행 목록 페이지에서 지도를 숨기고 목록을 기본 화면으로 보여주도록 조정했다. PC 웹은
기존처럼 지도와 관리 패널을 함께 보여준다. Samsung Internet에서 모바일 viewport가 확실히 적용되도록
root viewport metadata도 명시했다.

변경:

- `/trips` 지도 섹션을 `lg` 이상에서만 노출한다.
- 모바일에서는 여행 목록을 기본 노출하고, 새 여행 생성 폼은 `관리 열기`로 필요할 때 연다.
- Samsung Internet Android UA + 412px viewport e2e 케이스를 추가했다.

검증 예정:

- `git diff --check`
- PR/GitHub Actions
- N150 배포 smoke

**다음 한 작업**: PR을 생성해 머지하고 N150에 배포한다.

## 2026-07-08 (codex) — 여행 상세 모바일 웹 드로어 레이아웃 보강

여행 상세 페이지를 모바일 웹에서 지도 중심으로 쓰도록 조정했다. PC 웹은 기존 좌측 상세 패널 +
우측 지도 grid를 유지하고, 모바일 웹은 기본적으로 상세 패널을 숨긴다. 사용자가 `패널 열기`를 누르면
상세 메뉴가 지도 영역을 밀지 않고 왼쪽 드로어로 겹쳐 열린다. 상단 버튼 메뉴는 모바일에서 한 줄
가로 스크롤로 유지해 닫힌 상태의 지도 높이를 확보했다.

변경:

- `TripDetail` 모바일 상세 패널을 `absolute` drawer로 바꾸고 `lg` 이상에서는 기존 static grid
  패널로 유지했다.
- 모바일 상단 작업 버튼은 wrap 대신 horizontal scroll 메뉴로 바꿔 여러 줄 점유를 줄였다.
- `trip-detail.e2e.ts`에 모바일 viewport에서 기본 패널 숨김과 드로어 overlay 위치를 검증하는 mock
  테스트를 추가했다.

검증:

- `npm -w @pinvi/web run typecheck`
- `git diff --check`

주의:

- `/mnt/f` 용량 0 상태로 `codegraph`가 `disk I/O error`를 냈고, 캐시 삭제 후에는 `Not initialized`
  상태다.
- `npm -w @pinvi/web run test:e2e -- trip-detail.e2e.ts --workers=1`은 Playwright `webServer` 준비
  180초 timeout으로 테스트 본문 전 실패했다. 이후 사용자 지시에 따라 로컬 `next build`는 중단했다.

**다음 한 작업**: N150 기준 빌드/평가 정책에 맞춰 여행 상세 모바일 웹 드로어 e2e를 다시 검증하고
PR을 정리한다.

## 2026-07-07 (codex) — 모바일 업로드/지도 레이아웃 수정

`agent/codex-mobile-map-upload-fixes`에서 모바일 Samsung Internet 업로드 실패, RustFS `127.0.0.1`
다운로드 URL 노출, 지도/패널 모바일 레이아웃 문제를 함께 수정했다.

변경:

- `/storage/upload-urls`와 다운로드 URL 발급 endpoint가 브라우저용 API 프록시 URL
  `/storage/uploads/{token}`, `/storage/downloads/{token}`을 반환한다. RustFS 내부/public endpoint는
  서버 내부 저장소 접근과 레거시 presign fallback에만 남긴다.
- API 프록시 URL은 reverse proxy의 `X-Forwarded-Proto`/`X-Forwarded-Host`를 반영해 공개 HTTPS
  화면에서 mixed content로 차단되지 않게 했다.
- 업로드 token은 method/bucket/key/content-type/content-length/expiry를 HMAC으로 검증하고,
  API가 RustFS 내부 endpoint로 PUT/GET을 중계한다.
- 허용되지 않는 MIME 오류는 Python list/JSON 느낌의 메시지 대신 `업로드 가능한 파일 형식은 ...입니다.`
  문장으로 반환한다.
- Web 업로드 헬퍼가 브라우저가 비운 `File.type`을 확장자로 보정한다. 여행 첨부, 추천 여행 첨부,
  사용자/관리자 아바타 업로드에 적용했다.
- 여행 상세 왼쪽 패널은 접을 수 있고, 모바일에서는 기본 숨김으로 지도 화면을 먼저 크게 보여준다.
  `/trips` 대시보드도 모바일에서 관리 폼/목록을 기본 숨김으로 두고 지도 높이를 키웠다.
- `TripMapView` flush 모드의 데스크톱 최소 높이 fallback을 유지해 부모 높이 계산이 깨져도 지도가
  0px로 접히지 않게 했다.

검증:

- `python3 -m py_compile ...` (수정한 API 파일)
- `apps/api/.venv/bin/python -m ruff check ...`
- `cd apps/api && .venv/bin/python -m pytest tests/unit/test_request_url.py tests/unit/test_storage_keys.py -q -s`
  → 13 passed
- `cd apps/api && PATH="$PWD/.venv/bin:$PATH" .venv/bin/python -m pytest ...` 관련 통합 테스트 3개
  → 3 passed
- `npx tsc --noEmit --pretty false --project packages/domain/tsconfig.json`
- `npx tsc --noEmit --pretty false --project packages/api-client/tsconfig.json`
- `npm --workspace @pinvi/web run typecheck`
- `npm --workspace @pinvi/web run test:e2e:live-mutating:list -- trip-upload-layout-live-mutating.live.ts`
  → 1 test listed
- N150 배포 smoke: API `/health`, `/health/db`, Web `/` 200
- N150 Docker Playwright runner:
  `PINVI_LIVE_ATTACHMENT_E2E=1 npm -w @pinvi/web run test:e2e:live-mutating -- trip-upload-layout-live-mutating.live.ts --workers=1`
  → 1 passed
- `git diff --check`

주의:

- `npm --workspace @pinvi/domain test -- upload.test.ts`는 Rollup optional native package
  `@rollup/rollup-linux-x64-gnu` 누락으로 Vitest 시작 전에 실패했다. TypeScript 검사와 백엔드 테스트는
  통과했다.

**다음 한 작업**: PR을 생성하고 머지한다.

## 2026-07-03 (codex) — `/trips` 지도 중심 레이아웃 + N150 배포 검증

`agent/codex-trips-map-save`에서 `/trips` 사용자 화면을 지도 중심으로 재구성하고, draft 저장과 여행
일자 제한 문제를 함께 수정했다.

변경:

- `@pinvi/schemas` / `@pinvi/api-client`의 envelope meta에서 `total`, `page`, `limit`,
  `version`, `has_more`가 `null`일 수 있게 허용해 `/trips` 목록 response shape mismatch를 수정했다.
- `/trips`는 전체 여행을 먼저 조회하고 각 trip detail의 POI를 모아 `TripMapView`에 표시한다. 우측에는
  새 여행 저장 form, 전체/예정/지난 여행 필터, 여행 목록을 둔다.
- 날짜 없는 draft 여행 저장을 허용하고, 버튼/성공 문구를 `초안 저장` / `초안 여행을 저장했습니다.`로
  바꿨다.
- trip 기간이 있는 경우 API `POST /trips/{trip_id}/days`와 Web `일자 추가` 버튼 모두 기간보다 많은
  day 추가를 막는다. 날짜 없는 draft trip은 제한하지 않는다.
- Pinvi web Dockerfile과 compose/runbook에 `NEXT_PUBLIC_VWORLD_API_KEY` build/runtime 전달을 추가했다.
  N150에서는 운영 정본 compose에도 `pinvi-web` build args/runtime env를 반영했고, web/api 컨테이너
  env 길이만 확인했다.

검증:

- `npm -w @pinvi/web run typecheck`
- `npm -w @pinvi/api-client run typecheck`
- `npm -w @pinvi/schemas run typecheck`
- `cd apps/api && ./.venv/bin/ruff format --check app/api/v1/trips.py tests/integration/test_trips_api.py`
- `cd apps/api && ./.venv/bin/ruff check app/api/v1/trips.py tests/integration/test_trips_api.py`
- `cd apps/api && PATH="$PWD/.venv/bin:$PATH" ./.venv/bin/python -m pytest -q -s tests/integration/test_trips_api.py -rA` → 22 passed
- `NEXT_PUBLIC_VWORLD_API_KEY=<dummy> npm -w @pinvi/web run build`
- 로컬 Playwright 직접 실행은 browser binary 미설치로 실패했으나, N150 Docker runner로 `/trips`
  dashboard e2e를 실행했다.
- N150 deploy smoke: API `/health`, `/health/db`, Web `/trips`, Dagster `/server_info` 200.
- N150 web/api VWorld env length 확인: web 36, api 36.
- N150 Docker runner: `trips-dashboard.e2e.ts` → 2 passed.

주의:

- `ktdctl pinvi --build`는 Pinvi 컨테이너를 healthy로 재생성했지만 마지막 geo data check가 빈
  `/data/juso`로 exit 1을 반환했다. Pinvi 자체 smoke와 `/trips` e2e는 이후 통과했다.
- `trip-detail.e2e.ts`를 배포 web에 함께 실행하면 live auth middleware가 `/login`으로 redirect하여
  기존 mock detail tests가 실패한다. 이번 `/trips` 회귀는 `trips-dashboard.e2e.ts`로 닫고,
  일자 제한은 API 통합 테스트로 확인했다.

**다음 한 작업**: PR 리뷰/머지 후 N150 운영 정본 compose의 `pinvi-web` VWorld build/runtime env 전달이
배포 관리 저장소에도 반영되어 있는지 별도 확인한다.

## 2026-07-01 (codex) — T-273 local mutating smoke + backup root fix

`agent/codex-t273-blocker-audit`에서 T-273의 mutating blocker를 local dev 대상으로 검증했다. API/Web
local dev를 띄우고 N150 Docker Playwright runner로 `live-mutating` suite를 실행했다.

결과:

- `trip-realtime-mutating`: 1 passed.
- `backup-mutating`: 최초 503 실패 후 원인 수정, 재실행 1 passed.

원인은 `apps/api/app/services/backup_service.py`의 `repo_root()`가 monorepo root가 아니라
`apps/api` package root를 먼저 잡아 local dev에서 `apps/api/scripts/backup-db.sh`를 찾던 문제였다.
monorepo root(`package.json` + `scripts/backup-db.sh`)를 우선하고, Docker image 배치에서는 기존
`pyproject.toml` + `app/` fallback을 유지하도록 수정했다.

검증:

- `cd apps/api && UV_LINK_MODE=copy uv run --extra dev ruff format --check app/services/backup_service.py tests/unit/test_backup_service.py`
- `cd apps/api && UV_LINK_MODE=copy uv run --extra dev ruff check app/services/backup_service.py tests/unit/test_backup_service.py`
- `cd apps/api && UV_LINK_MODE=copy PYTHONPATH=. uv run --extra dev python -m pytest -q -s tests/unit/test_backup_service.py -rA` → 11 passed
- `scripts/n150-playwright-runner.sh -- npm -w @pinvi/web run test:e2e:live-mutating:list` → `Total: 2 tests in 2 files`
- N150 Docker runner local dev `trip-realtime-live-mutating.live.ts` → 1 passed
- N150 Docker runner local dev `admin-backup-live-mutating.live.ts` → 1 passed
- `npm run dev:down` 후 `12801/12802/12805` free 확인

**다음 한 작업**: 이 PR을 머지한 뒤 T-273 hard blocker인 geofence 운영 설정 준비 여부를 확인한다.
전용 staging Web/API는 release evidence 재실행 조건으로 남긴다. 준비 전에는 full live e2e를 반복하지
않는다.

## 2026-07-01 (codex) — T-273 release gate blocker 정리 / full live defer

`agent/codex-t273-release-gate-followup`에서 T-273의 현재 판단을 runbook과 Sprint 6 execplan에
반영했다. 지금 full live e2e를 반복 실행하지 않는다. Admin read-only full catalog, local/fallback smoke,
MCP live, perf/security smoke, restore staging drill은 이미 통과 근거가 있으며, 현재 남은 blocker는 repo
코드가 아니라 외부 운영 상태다.

남은 blocker:

- geofence: `kor-travel-docker-manager` compose와 edge proxy header 주입에 ADR-018 운영 설정을 적용한 뒤
  KR health 200 / non-KR root 451을 확인해야 한다.
- mutating staging Playwright: 운영 public DB 대상 실행은 금지한다. 전용 staging Web/API가 준비된 뒤
  `trip-realtime-mutating`, `backup-mutating` phase를 실행한다.

검증:

- `npx prettier --check docs/tasks.md docs/runbooks/v100-live-gate.md docs/execplan/sprint6-v1.0-plan.md`
- `git diff --check`
- `PINVI_V100_LIVE_GATE=1 scripts/verify-v100-live-gate.sh plan admin-live-list live-mutating-list geofence mcp restore-staging perf security`

**다음 한 작업**: 이 문서 PR을 머지한 뒤 T-273 외부 blocker 준비 여부를 확인한다. 준비 전에는 full
live e2e를 반복 실행하지 않고, T-274 릴리즈도 T-273 blocker 해소 이후에 진행한다.

## 2026-07-01 (codex) — T-122 Naver/Kakao OAuth provider 구현

`agent/codex-t122-naver-kakao-oauth`에서 기존 Google OAuth 흐름을 유지하면서 Naver/Kakao provider를
추가했다. `oauth_google.py`는 기존 import 호환 wrapper를 남기고 provider 공통 service로 일반화했다.
`/auth/oauth/{provider}/start`, `/link`, `/callback`, `DELETE /auth/oauth/{provider}`가 Google/Naver/Kakao를
같은 패턴으로 처리한다.

정책:

- Google/Kakao는 provider verified email 신호가 있어야 신규 provider-only user를 active로 만든다.
- Naver는 verified email 신호가 없으므로 신규 user를 `pending_verification`으로 만들고 Pinvi 자체
  인증 메일을 발송한다.
- 같은 이메일의 기존 Pinvi 계정은 provider가 달라도 자동 연결하지 않고 명시 연결을 요구한다.
- Web 로그인/프로필 UI는 provider 목록 응답 기반으로 Google/Naver/Kakao 버튼과 연결/해제를 렌더링한다.

검증:

- `cd apps/api && UV_LINK_MODE=copy uv run --extra dev ruff format --check app/api/v1/oauth.py app/services/oauth_google.py tests/integration/test_oauth_google.py`
- `cd apps/api && UV_LINK_MODE=copy uv run --extra dev ruff check app/api/v1/oauth.py app/services/oauth_google.py tests/integration/test_oauth_google.py`
- `cd apps/api && UV_LINK_MODE=copy uv run --extra dev python -m mypy --strict app` → no issues found
- `cd apps/api && UV_LINK_MODE=copy PYTHONPATH=. uv run --extra dev python -m pytest -q -s tests/integration/test_oauth_google.py -rA` → 25 passed
- `cd apps/api && UV_LINK_MODE=copy PYTHONPATH=. uv run --extra dev python -m pytest -q -s tests/integration/test_mobile_oauth_api.py -rA` → 11 passed
- `npm -w @pinvi/web run typecheck`
- `npm -w @pinvi/api-client run typecheck`
- `npx prettier --check ...` (OAuth Web/API docs 및 client files)
- `PINVI_PLAYWRIGHT_RUNNER_SKIP_NPM_CI=1 scripts/n150-playwright-runner.sh -- npm -w @pinvi/web run test:e2e -- e2e/oauth-account-match.e2e.ts --workers=1` → 2 passed
- `npm -w @pinvi/web run lint`는 `next lint` deprecation 경고 후 90초 이상 무출력 상태라 중단했다.

**결과**: PR #370을 squash merge했다. merge commit은 `55040865`다.

**다음 한 작업**: `tasks.md` cleanup PR을 머지한 뒤 T-273/T-274 release gate backlog로 복귀한다. full
live e2e는 release gate 또는 N150/live env 준비 시점에 실행한다.

## 2026-07-01 (codex) — T-273 local fallback smoke 확인 / full live defer

`agent/codex-t273-local-smoke-record`에서 T-273의 현재 실행 판단과 smoke 근거를 정리한다.
full live e2e는 지금 필요하지 않다. 현재 목적은 repo-side 실행 가능성 회복과 local/fallback smoke
근거 확보이며, full catalog는 release gate 또는 N150/live env가 준비된 시점에 다시 실행한다.

local dev DB는 Alembic `20260613_0023`에서 head `20260629_0037`까지 migration을 적용했다
(local dev DB 한정). bootstrap admin env를 shell history와 문서에 노출하지 않는 방식으로 주입해
`npm run dev:up`을 실행했고, API `http://127.0.0.1:12801/health`와 Web
`http://127.0.0.1:12805/admin/login` 응답을 확인했다.

N150 alias/config가 현재 Linux와 Windows SSH 설정에 없어 Playwright는 Windows fallback으로만 확인했다.
fallback에서는 local Web `127.0.0.1:12805` 대상으로 Admin login smoke 1건이 통과했고,
`PINVI_ADMIN_LIVE_CASE_LIMIT=1` catalog slice는 `8 passed`로 통과했다. 이후
`PINVI_ADMIN_LIVE_CASE_LIMIT=200` 장시간 smoke를 시작했지만, full live e2e가 지금 필요하지 않다는
판단에 따라 의도적으로 중단했다. 중단 전에는 33/207 tests가 통과했다.

검증:

- local DB `uv run python -m alembic upgrade head`
- `npm run dev:up` 후 API `/health`와 Web `/admin/login` 응답 확인
- Windows fallback Admin live login smoke: 1 passed
- Windows fallback `PINVI_ADMIN_LIVE_CASE_LIMIT=1`: 8 passed
- `PINVI_ADMIN_LIVE_CASE_LIMIT=200`: 사용자 확인 후 의도 중단, 중단 전 33/207 tests 통과
- `npm run dev:down` 후 `12801/12802/12805` free 확인

**다음 한 작업**: 이 기록 PR을 머지한 뒤 T-122 Naver/Kakao OAuth provider 구현으로 이동한다.
T-273 full catalog는 N150/live env가 준비된 release gate에서 재개한다.

## 2026-07-01 (codex) — T-273 local dev API 기동 경로 수정

`agent/codex-t273-dev-up-uvicorn-module`에서 local dev fallback blocker 중 하나를 닫았다.
기존 `scripts/dev-up.sh`는 API를 `uv run uvicorn ...`으로 시작했는데, 현재 Linux uv 환경에서는
`uvicorn` console script spawn이 `No such file or directory`로 실패했다. 같은 환경에서
`uv run python -m uvicorn --version`은 성공하므로 API 시작 명령을 module 실행으로 바꿨고,
`docs/runbooks/local-dev.md`의 수동 실행 예시도 같은 방식으로 맞췄다.

검증:

- `bash -n scripts/dev-up.sh scripts/dev-down.sh`
- `npx prettier --check docs/runbooks/local-dev.md`
- `UV_LINK_MODE=copy npm run dev:up` 후 `curl http://127.0.0.1:12801/health`와
  `curl http://127.0.0.1:12805/admin/login` 모두 성공
- `npm run dev:down` 후 `12801/12802/12805` free 확인

남은 local fallback 제약은 DB schema/env다. API health는 열렸지만 local DB에는 최신
`email_queue.last_provider_event_id` 컬럼이 없어 outbox worker warning이 발생했고,
bootstrap admin password도 현재 API 실행 env에는 주입되지 않았다.

**다음 한 작업**: PR 머지 후 local DB migration/env 또는 N150/fallback live env가 준비되면
`admin-live-full`을 재개한다.

## 2026-07-01 (codex) — T-273 Admin full matrix storage state 경로 보강

`agent/codex-t273-admin-live-storage-state`에서 Admin live full matrix가
`PINVI_ADMIN_LIVE_STORAGE_STATE`를 인증 입력으로 사용할 수 있게 보강했다. 기존
`PINVI_ADMIN_LIVE_EMAIL` / `PINVI_ADMIN_LIVE_PASSWORD` 방식은 그대로 유지하며, credential이 있으면
기존처럼 주기적으로 UI login storage state를 갱신한다. storage state만 제공된 경우에는 자동 갱신하지
않고, 세션이 만료돼 login 화면으로 떨어지면 갱신 가능한 credential이 필요하다는 오류를 낸다.

runbook에는 storage state 방식의 한계를 추가했다. 장시간 full catalog에서는 session TTL을 넘을 수
있으므로 release evidence에는 storage state 생성 시각과 만료 가능성을 같이 남긴다.

검증:

- `npm -w @pinvi/web run typecheck`
- `npm -w @pinvi/web run test:e2e:admin-live:list` → `Total: 6343 tests in 5 files`
- `PINVI_ADMIN_LIVE_E2E=1 PINVI_ADMIN_LIVE_STORAGE_STATE=/tmp/pinvi-nonexistent-storage-state.json PINVI_ADMIN_LIVE_CASE_LIMIT=1 npm -w @pinvi/web run test:e2e:admin-live:list` → `Total: 8 tests in 5 files`
- `PINVI_ADMIN_LIVE_E2E=1 PINVI_ADMIN_LIVE_STORAGE_STATE=/tmp/pinvi-nonexistent-storage-state.json npm -w @pinvi/web run test:e2e:admin-live -- --grep "UI live case catalog" --workers=1` → 1 passed
- `npx prettier --check apps/web/e2e/admin-live-matrix.live.ts docs/tasks.md docs/runbooks/admin-live-e2e.md docs/runbooks/v100-live-gate.md`
- `git diff --check`

**다음 한 작업**: PR 머지 후 N150 실행 env 또는 fallback storage state가 준비되면 T-273
`admin-live-full`을 재개한다. 전용 staging Web/API가 준비되기 전까지 mutating Playwright는 운영
public DB 대상으로 실행하지 않는다.

## 2026-07-01 (codex) — T-273 full catalog 재개 시도 / 실행 env 차단

사용자 지시에 따라 T-122로 넘어가지 않고 T-273 Admin full catalog를 계속 진행하는 방향으로 되돌렸다.
최신 main 기준 `agent/codex-t273-infra-blockers`에서 충돌 상태를 확인했고, 열린 PR은 문서 PR #212뿐이다.

full catalog list는 Windows fallback에서 다시 확인했다. 결과는 `6343 tests in 5 files`로 유지된다.
다만 실 browser run은 현재 환경에서 실행 조건을 충족하지 못했다. Linux 세션에는 N150 SSH alias/config가
없어 N150 Docker runner와 host browser 경로를 사용할 수 없고, Windows/WSL 모두 `PINVI_ADMIN_LIVE_E2E`,
`PINVI_ADMIN_LIVE_WEB_URL`, `PINVI_ADMIN_LIVE_EMAIL`, `PINVI_ADMIN_LIVE_PASSWORD`가 설정되어 있지 않다.

local dev fallback도 재확인했다. `npm run dev:up`은 Web/Dagster를 열었지만 API는 2분 이상 `12801`에
응답하지 않았다. `npm run dev:down`으로 `12801/12802/12805`를 정리했고 포트는 모두 free 상태다.

**다음 한 작업**: T-273 full catalog 실실행 unblock — N150 SSH/env 또는 Windows fallback
`PINVI_ADMIN_LIVE_*` 실행 env가 준비되면 `admin-live-full`을 재개한다. 전용 staging Web/API가 준비되기
전까지 mutating Playwright는 운영 public DB 대상으로 실행하지 않는다.

## 2026-07-01 (codex) — T-273 geofence repo 템플릿 보강 완료 / staging blocker 확인

`agent/codex-t273-geofence`에서 Pinvi repo 쪽 geofence 운영 템플릿 누락을 보강했고 PR #364로
main에 머지했다.
`infra/docker-compose.app.yml`의 `app-api`에 `PINVI_GEOFENCE_*` passthrough를 추가했고,
`infra/.env.prod.example`와 `docs/runbooks/docker-app.md`에 ADR-018 placeholder와
`PINVI_GEOFENCE_BLOCK_UNKNOWN` 주의사항을 넣었다.

N150 실제 운영은 `kor-travel-docker-manager` compose가 별도 정본이므로, 이 PR만으로 운영 API
container env가 바뀌지는 않는다. edge proxy가 `CF-IPCountry`와 trusted signal을 API로 전달하는지
확인한 뒤에만 `PINVI_GEOFENCE_BLOCK_UNKNOWN=true`로 전환한다.

mutating Playwright를 local dev/staging으로 닫을 수 있는지도 확인했다. 고정 dev 포트
`12801/12805/12802`는 비어 있었고 `npm run dev:up`은 Web/Dagster까지 기동했지만, API는 2분 동안
`uv run`/import 단계에서 `12801`을 열지 못했다. 서버는 `npm run dev:down`으로 정리했고 포트는
모두 free 상태로 복구했다.

**다음 한 작업**: T-273 잔여 blocker 해소 — docker-manager/edge proxy geofence 설정을 적용할 수
있으면 N150 geofence smoke를 실행한다. 별도 staging Web/API가 준비되기 전까지 mutating Playwright는
운영 public DB 대상으로 실행하지 않는다.

## 2026-07-01 (codex) — T-273 restore staging drill 완료

`agent/codex-t273-gate-blockers`에서 T-273 잔여 gate 중 restore staging drill을 완료했다. N150의
restore staging Postgres는 떠 있었지만 host에는 `pg_restore` / `psql`이 없어,
`scripts/verify-v100-live-gate.sh`에 `PINVI_V100_RESTORE_DOCKER_RUNNER=1` Docker runner 옵션을
추가했다.

검증은 N150 최신 checkout `4942ec3` 기준으로 `verify-v100-live-gate` restore Docker runner를
실행했다. 최신 snapshot basename에 대해 checksum, `pg_restore --list`, schema restore,
users/trips/admin audit count, admin audit chain `valid`, rollback precheck guard `schema_unchanged`가
모두 통과했고 `complete:success`로 종료됐다.

**다음 한 작업**: T-273 잔여 blocker 해소 — 운영 geofence 설정 적용 후 US root 451 확인,
전용 staging Web/API 준비 후 mutating Playwright phase 실행.

## 2026-06-30 (codex) — T-273 live gate 부분 완료 / geofence 차단

`agent/codex-t273-v100-gate-run`에서 T-273 실제 gate를 이어서 실행했다.
Admin live full catalog는 N150 Playwright Docker runner와 N150 host browser가 각각 runtime 문제로
차단되어 Windows fallback을 사용했다. `CASE_LIMIT=200` smoke `207 passed`, `[0201]` 단일 재개
`8 passed`, `[0202]..[6336]` 장시간 구간 `6141 passed` 후 transient `[1755]` focused rerun
`8 passed`로 matrix `[0001]..[6336]`을 닫았다.

MCP live phase는 운영 내부 API에서 일회성 token 발급 → `scripts/verify-mcp.sh` →
token 회수까지 통과했다. 이 과정에서 `verify-mcp.sh`의 `${3:-{}}` expansion이 POST JSON 뒤에
`}`를 덧붙이던 422 원인을 수정했다. `verify-geofence.sh`는 `/health` 기준으로 보정했지만 운영
API에 `PINVI_GEOFENCE*` env가 없어 KR health 200 / US root 404 / health bypass 200으로 차단됐다.

**다음 한 작업**: T-273 잔여 blocker 해소 — ADR-018 운영 geofence 설정 적용 후 US root 451 확인,
전용 staging env 준비 후 mutating/restore phase 실행.

## 2026-06-30 (codex) — T-273 v1.0 live gate 실행 자산 1차

`agent/codex-t273-v100-e2e-live-gate`에서 T-273을 선점했다. `tasks.md`에 충돌 회피 기록을 남겼고,
T-271 제거 기준에 맞춰 Sprint 6 문서의 Odroid 병행 운영 smoke 요구를 v1.0 blocker에서 제외했다.

이번 1차 범위는 실제 장시간 gate 실행 전에 공통 wrapper와 runbook을 추가하는 것이다.
`scripts/verify-v100-live-gate.sh`는 read-only/list phase와 mutating/staging phase를 분리하고,
`PINVI_V100_LIVE_GATE=1` guard 없이는 실행하지 않는다. runbook은
`docs/runbooks/v100-live-gate.md`에 추가했다.

검증: `bash -n scripts/verify-v100-live-gate.sh`, `scripts/verify-v100-live-gate.sh plan`,
guard 실패(exit 2), `PINVI_V100_LIVE_GATE=1 scripts/verify-v100-live-gate.sh run admin-live-list live-mutating-list`
통과. list 결과는 Admin live `Total: 6343 tests in 5 files`, live mutating `Total: 2 tests in 2 files`다.
`git diff --check`도 통과했다. `shellcheck`는 현재 Linux 환경에 설치되어 있지 않다.

**다음 한 작업**: 이 1차 PR을 머지한 뒤 T-273 실제 N150 gate phase를 순서대로 실행하고 결과를
release gate 문서에 기록한다.

## 2026-06-30 (codex) — T-259 v0.2.0 release 완료

T-259 release gate를 닫았다. PR #359로 Admin live full catalog evidence와 retry harness 보강을
main에 머지했고, 이어 `CHANGELOG.md`를 `v0.2.0` release 상태로 전환했다. `v0.2.0` tag와 GitHub
Release는 이 release 문서 merge commit 기준으로 생성한다.

검증 기준은 `docs/execplan/v020-release-candidate-gate.md`에 정리했다. 핵심 gate는 N150 smoke,
backup snapshot, 최신 main API/Web evidence, N150 Playwright Docker runner, Admin live 200/2000,
restore staging drill, Admin live full catalog(`6343 tests in 5 files`) 통과다.

**다음 한 작업**: T-273 — `v1.0.0` E2E / Live Gate.

## 2026-06-30 (codex) — T-259 Admin live full catalog 완료

`agent/codex-t259-v020-release-gate`에서 보정된 Admin live full catalog를 완료했다.
catalog count는 `6343 tests in 5 files`로 유지됐다. N150 Docker runner를 먼저 사용했으나
장시간 full run은 `[3672]` 이후 외부 `SIGKILL` exit 137로 중단됐고, N150 host browser는 Chromium
shared library 누락과 비대화형 sudo 불가로 실행하지 않았다. 이후 Windows fallback으로 잔여 구간
`[3675]..[6335]`를 분할 검증하고 transient 실패를 focused rerun으로 닫았다.

초기 N150 transient 실패 `[1615|3412|3413]`와 마지막 잔여 `[6232]`는 최종 focused rerun에서
4 passed로 재검증했다. `npm -w @pinvi/web run test:e2e:admin-live:list | tail -n 1`은
`Total: 6343 tests in 5 files`, `npm -w @pinvi/web run lint`는 통과했다. release gate 문서와
`CHANGELOG.md`는 full catalog 완료 기준으로 갱신 중이다.

**다음 한 작업**: `CHANGELOG.md`를 release 상태로 전환하고 `v0.2.0` tag/GitHub Release를 만든다.

## 2026-06-29 (claude) — codex PR 사후 리뷰 21건 수정 (#331-351 → PR #352-357)

codex 6개 머지 PR(#325/#316/#330/#314/#327/#319) 사후 상세 리뷰에서 만든 이슈 21건(#331-351)을
ultracode 워크플로(6 worktree 에이전트 구현 + 적대적 verify)로 전부 수정해 6개 PR(#352-357)로
머지하고 이슈를 모두 close했다. CI 게이트만 사용(N150/Playwright 라이브 미실행 — 다른 에이전트 롱런 중).
주요: notice-plan reorder 2단계 업데이트 + IntegrityError→409, RBAC read/write 분리, FOR UPDATE 잠금
(#352); category 트리거 마이그레이션 0037 + zod refine + 무수정 override 방지(#353); 보안 헤더는
500 exception handler로 적용(미들웨어 catch가 rollback 테스트를 깨뜨린 CI 회귀를 직접 수정)(#354);
integrity dedupe-before-limit + 안정 tiebreaker(#355); ETL SQL 실행 테스트 강화 + email-template 수렴
(#356); backup 다이얼로그 a11y + re-entry guard(#357).

**다음 한 작업**: 열린 backlog — T-270은 codex 완료, 남은 것은 T-259(release) / T-273·T-274(v1.0 게이트).

## 2026-06-29 (codex) — T-259 v0.2.0 release gate 재개

`agent/codex-t259-v020-release-gate`에서 T-259를 재개했다. 최신 main은 T-270까지 반영된
`bb51885`이며, 열린 PR은 AGENTS 전용 #212뿐이라 release gate 문서/태그 작업과 직접 충돌하지 않는다.
최근 2일 inline review comments는 없고, top-level PR comments는 GitHub Actions review reminder와
기존 작업자 검증 기록뿐이었다.

N150 Docker runner full catalog 1차 실행은 14.2h 후 `6370 tests in 5 files` 중 6322 passed /
48 failed였다. 결정적 실패는 `/admin/category-mapping` sort test id가 header label을 사용한 문제와,
production에서 비활성화된 `/admin/seed`를 table/sort route로 분류한 문제였다. live catalog는
`6343 tests in 5 files`로 보정했고, N150 targeted 재검증은 seed route/nav + category sort key +
debug logs cascade 17건, 기존 features timeout grep 2건이 통과했다.

잔여 범위는 `docs/execplan/v020-release-candidate-gate.md` 기준이다. N150 smoke, backup snapshot,
Admin live 200/2000, restore staging drill은 이미 통과했고, 남은 항목은 보정된 Admin live full
catalog N150 Docker runner 재실행, `CHANGELOG.md` release 전환, `v0.2.0` tag/GitHub Release 생성,
T-259 문서 마감이다.

**다음 한 작업**: N150 Docker runner로 보정된 Admin live full catalog(`6343 tests in 5 files`)를
재실행하고 결과를 release gate 문서에 기록한다.

## 2026-06-29 (codex) — T-270 성능 / 부하 / 보안 점검 완료

`agent/codex-t270-perf-security-check`에서 T-270을 완료했다. API 응답에 기본 보안 헤더와 API CSP를
적용하는 `SecurityHeadersMiddleware`를 추가했고, HSTS는 production/HTTPS에서만 붙도록 했다.
`/docs`/`/redoc`/`/openapi.json`은 API CSP 예외로 둬 FastAPI 문서 UI를 막지 않는다.

`tests/load/api_p95_latency.py`와 `tests/security/csp_cors_rate_limit.py`를 추가해 N150/Odroid에서 같은
명령으로 p95/error-rate, CSP/CORS/security header, 선택 rate-limit probe를 확인할 수 있게 했다.
runbook은 `docs/runbooks/performance-security-gate.md`에 정리했다.

검증: ruff, strict mypy(`security_headers.py`, 두 gate script), API unit/integration security targeted
27건, script `--help`, `py_compile`, `git diff --check`.

**다음 한 작업**: PR 머지 후 최신 main에서 T-273(v1.0.0 E2E / Live Gate) 또는 T-259 release gate로
이동한다.

## 2026-06-29 (claude/codex) — T-266/T-286 완료처리 + T-291 잔여 종료

T-266 MCP 운영 실증은 PR #326으로 머지됐다. read-only tool 5종 + 토큰 회수까지의 운영 실증을
통합 테스트(`test_mcp_read_only_tool_scenario`), 라이브 스크립트(`scripts/verify-mcp.sh`), runbook
§8로 보강했다.

T-286 cross-track review gap closure는 PR #328로 머지됐다. T-291-etl-sql-tests도 PR #327로 머지되어
R-005 잔여가 닫혔으므로, 열린 구현 backlog는 T-270/T-273/T-274와 release gate T-259 중심으로 남는다.

**다음 한 작업**: 최신 main에서 `docs/tasks.md`와 열린 PR을 확인하고, T-270(성능·부하·보안 점검)
또는 T-273/T-274(릴리즈 게이트) 중 충돌 없는 항목을 선점한다.

## 2026-06-29 (codex) — T-291 ETL SQL 실행 테스트 완료

`agent/codex-t291-etl-sql-tests`에서 T-291 잔여 범위를 완료했다. ETL 원시 SQL은 asset 밖의
`pinvi.etl.sql` 모듈로 분리했고, ETL PostgreSQL dialect compile smoke와 API 통합 테스트의 Alembic
schema 실행 smoke를 추가했다. Admin ETL/Retention API는 `admin_audit_log` PII 후보를 PII 삭제 후보에서
분리해 `audit_retention` summary로 노출한다. `location_access_log` 후보는 location archive summary가
단독 소유한다.

검증: API/ETL ruff, API strict mypy targeted, ETL 전체 pytest 13건, API 통합 테스트 12건,
`packages/schemas`/`packages/api-client`/`apps/web` typecheck, `apps/web` lint, N150 Playwright
`admin-etl-provider-sync.e2e.ts`/`admin-retention.e2e.ts` 통과.

**다음 한 작업**: T-291 PR 머지 후 최신 main에서 `docs/tasks.md`와 열린 PR을 확인하고, 남은 Sprint 6
task 중 충돌이 없는 항목으로 이동한다.

## 2026-06-29 (claude) — PR #227 지도 마커 튜닝 마무리 + T-268/T-269 완료처리

codex PR #227(map marker tuning / viewport caching)을 98커밋 뒤처진 상태에서 main에 동기화·충돌
해소(FeatureMapView: resolveMarkerStyle + featureKind 병합, isSelected; docs는 main 기준)하고
typecheck/lint/vitest/CI 통과 후 머지했다. 같은 흐름에서 T-268(geofencing 3중 안전망, #323)·
T-269(법무 4문서+동의 UX, #324) 완료를 tasks/done/resume/journal에 반영(완료처리)했다.

**당시 다음 후보**: T-266(MCP 운영 실증) / T-270(성능·보안 점검) / T-286(cross-track gap). 이후
T-266, T-286, T-291-etl-sql-tests는 완료됐다.

## 2026-06-29 (codex) — T-265 Admin notice plan 작성기 완료

`/admin/notice-plans` Admin CRUD를 구현했다. 백엔드는 plan 목록/생성/상세/수정/삭제,
`If-Match` version conflict, POI 생성/수정/삭제/reorder, plan/POI 첨부 관리를 제공한다. Web Admin은
목록/필터, 신규 생성, 편집, `NoticePoiEditor`, 첨부 업로드 패널을 제공한다.

검증: `ruff check`/`ruff format --check`, API strict mypy, `packages/schemas`/`packages/api-client`/
`apps/web` typecheck, `apps/web` lint, API 통합 테스트 8건, N150 Playwright Docker runner
`admin-notice-plans.e2e.ts` 2건 통과. 로컬 `.env`의 RustFS bucket도 사용자 지시에 맞춰
`pinvi-media`로 정렬했다.

**다음 한 작업**: T-265 PR 머지 후 최신 main에서 `T-291-etl-sql-tests`를 진행한다. 작업 범위는
`apps/etl/**` 원시 SQL 실행 테스트와 audit retention 정책 분리이며, 열린 PR #227(map marker/tracking
문서)와 충돌하지 않도록 진입 전 다시 확인한다.

## 2026-06-29 (claude) — T-287 Trip Day optimistic lock

day rename/delete에 trip/POI와 동일한 정수 version optimistic lock(`If-Match` 헤더)을 도입했다.
Migration 0036(`app.trip_days.version`), 서비스 version 검증/bump, `PATCH/DELETE /days/{index}`
409 `VERSION_CONFLICT`, TripDay/TripView/CRUD + zod/api-client version 노출, TripDetail rename/delete
version 전달 + 충돌 reload 안내, mobile deleteDay version 전달, 통합 테스트 추가. 검증: api
ruff/format clean(py_compile OK; pytest/mypy는 CI), web typecheck 신규 0 + mobile typecheck pass +
vitest(web 46 / domain 61) pass. live e2e는 T-259 게이트.

**다음 한 작업**: backlog non-overlap task 선택(예 T-291-etl-sql-tests). 신규 task 전 최근 PR 리뷰
코멘트 + 선점 확인(tasks-rule §6/§8).

## 2026-06-29 (codex) — T-265 Admin notice plan 작성기 착수

PR #322 문서 정리 머지 후 최신 main에서 `agent/codex-t265-notice-plan-writer` 브랜치를 만들었다.
열린 PR #321은 T-287 trip day optimistic lock 영역, #227은 map marker/tracking 문서 영역,
T-291-etl-sql-tests는 `apps/etl/**`/audit retention 영역이므로 T-265는 `/admin/notice-plans`,
curated plan/POI, 관련 schema/api-client/web admin으로 범위를 제한한다.

**다음 한 작업**: CodeGraph로 기존 notice plan API/Web 흐름 영향도를 확인한 뒤, Admin 목록/생성/편집과
POI editor/첨부 흐름 중 현재 코드에 없는 최소 완성 단위를 구현한다.

## 2026-06-29 (codex) — T-113 / T-271 / T-272 / T-285 제거

사용자 지시에 따라 T-113(`kor-travel-concierge` 별 repo 신설), T-271(Odroid+N150 병행 운영),
T-272(AI companion 별도 서비스 분리), T-285(AI companion v1.0 scope gate)를 열린 backlog에서
제거했다. 구현하지 않고 `tasks-done.md`에 scope 제거 아카이브로 남겼으며,
`docs/execplan/sprint6-v1.0-plan.md`의 남은 task 그룹과 DoD 매핑도 같은 기준으로 정리했다.
향후 AI companion 연동은 신규 repo 신설 대신 이미 존재하는 `kor-travel-concierge` API를 활용한다.

**다음 한 작업**: 이 문서 정리 PR 머지 후 열린 PR #321(T-287), #227, T-291-etl-sql-tests 충돌 영역을
다시 확인하고, 겹치지 않는 다음 task를 선점한다.

## 2026-06-29 (codex) — T-267 Backup/Restore UI hot-swap 완료

신규 개발 task 진입 전 `tasks.md`를 다시 정리했다. 완료·머지·검증 이력은 계속
`tasks-done.md`에만 두고, 반복 계획·체크리스트는 `tasks-rule.md`로 올렸다. `tasks.md`에는 현재
충돌 회피(PR #227 map marker/tracking, T-291-etl-sql-tests)와 열린 backlog만 남겼다.

Web Admin restore dialog에 snapshot 파일명 직접 입력 확인, Escape/backdrop/focus trap, 실행 중 닫기
잠금, 성공 후 재제출 방지, 요청 중 pending phase와 완료 후 API phase/result 표시를 추가했다.
`admin-backup.e2e.ts`는 기본 잠금 경로와 `NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED=1` enabled
경로를 모두 검증한다. Admin API 계약은 변경하지 않았다.

검증: `npm run typecheck --workspace apps/web`, `npm run lint --workspace apps/web`, `git diff --check`,
N150 Playwright Docker runner 기본 `admin-backup.e2e.ts`(2 passed, 1 skipped), enabled flag
`admin-backup.e2e.ts`(3 passed), PR #319 CI를 통과했다. CodeGraph sync/status도 up to date다.

PR #319는 squash merge됐고 merge commit은 `40a781a`다. 완료 이관 docs PR도 머지됐다.

## 2026-06-29 (claude) — T-260 Sprint 6 실행 계획 + ADR-053

`docs/execplan/sprint6-v1.0-plan.md`(남은 Sprint 6 task 그룹·의존성·DoD 매핑·병행 회피)를 작성하고,
#315(T-261~263)에서 보류했던 경로 최적화 정책을 **ADR-053**(nearest-neighbor + 2-opt, haversine,
OR-Tools/실도로 거리 보류)으로 박았다. SPRINT-6.md ADR 후보 노트를 확정 ADR-053/ADR-052 +
execplan 참조로 정정하고 optimize DoD/산출물을 실제 구현에 맞췄다. 다음 신규 ADR = ADR-054.

**다음 한 작업**: T-287 — Trip Day optimistic lock(`PATCH/DELETE /days/{day_index}` If-Match 도입 여부
결정 → 409 회귀 + day rename/delete 충돌 다이얼로그 + e2e).

## 2026-06-29 (codex) — T-264 Admin category mapping DB override 완료

upstream `kor-travel-map` category taxonomy를 계속 정본으로 두고, Pinvi 표시명/마커 색/마커 아이콘
override만 `app.category_mappings`에 저장하도록 ADR-052, migration/model, Admin API
조회/PATCH/DELETE rollback/audit, Web editor, schema/api-client/e2e/integration test를 추가했다.

사용자 지시에 따라 `tasks.md`도 더 공격적으로 정리했다. 완료/머지/검증 이력은 `tasks-done.md`로,
반복 계획·체크리스트는 `tasks-rule.md`로 옮기고 `tasks.md`에는 열린 항목과 현재 선점만 남겼다.

검증: py_compile, targeted ruff check/format, API mypy, API integration pytest(5 passed),
`packages/schemas`/`packages/api-client`/`apps/web` typecheck, `apps/web` lint, `git diff --check`,
N150 Playwright Docker runner `admin-category-mapping.e2e.ts`(2 passed)를 통과했다.

**다음 한 작업**: PR 머지 후 최신 PR/브랜치와 `docs/tasks.md` 선점 상태를 다시 확인하고,
T-291-etl-sql-tests와 열린 PR #227 map marker tuning 파일을 피하는 unclaimed Sprint 6 구현 task로
이동한다. T-285는 사용자 지시에 따라 진행하지 않는다.

## 2026-06-29 (claude) — 병행 트랙 3건 머지 + tasks 위생

codex 병행 트랙 3개 그룹을 모두 main에 머지했다: **#310**(T-289/T-290 WebSocket reconnect +
Trip conflict UX), **#312**(T-291 ADR-050 ETL run-failure sensor), **#315**(T-261~263 스마트 정렬
2-opt). 사용자 지시로 신규 task 진입 전 `tasks.md`를 정리했다 — 완료된 T-261/262/263·T-291을
`tasks-done.md`로 옮기고, 스테일 병행 노트를 제거했다. T-291 잔여(ETL SQL 실행 테스트 + audit
retention 분리)는 `T-291-etl-sql-tests`로 분리했다.

**다음 한 작업**: 다음 task 진입 전 최근 PR 리뷰 코멘트 확인 후 backlog에서 non-overlap task 선택
(Admin 핫존 task는 `tasks.md` 선점 상태와 열린 PR을 먼저 확인).
앞으로 task는 번호 부여→todo→완료 시 `tasks-done.md` 이관 규칙을 따른다(tasks-rule §7/§8).

## 2026-06-29 (codex) — T-292 App integrity pagination / producer follow-up 완료

PR #313(T-288 legacy task archive)와 PR #312(T-291 failure sensor)가 main에 머지된 뒤 최신
`origin/main`에서 `agent/codex-t292-integrity-pagination` 브랜치를 만들었다.

T-292 범위인 PR #283 사후 리뷰 세 항목을 닫았다. `/admin/integrity/issues?source=all`은 Pinvi app
issue가 page를 채워도 `kor-travel-map` upstream issue가 굶지 않도록 composite cursor를 사용한다.
Pinvi app integrity producer/upsert helper와 active partial unique 회귀 테스트를 추가했고, Web Admin
integrity action modal은 Escape/overlay close, 초기 포커스, Tab focus trap을 지원한다.

열린 PR #227은 map marker tuning과 tracking 문서를 건드리는 오래된 PR이다. 이번 작업은 map 파일을
건드리지 않고, tracking 문서는 최신 main 기준으로 필요한 T-292 상태만 갱신한다. T-285는 사용자
지시가 바뀌기 전까지 진행하지 않는다.

검증: API targeted ruff/mypy/pytest, `packages/schemas` typecheck, `packages/api-client` typecheck,
`apps/web` typecheck/lint, N150 Playwright Docker runner Admin integrity e2e를 통과했다.

다음 구현 후보는 T-286 Cross-track review gap closure다. 신규 task 진입 전 열린 PR/브랜치와
`docs/tasks.md` 병행 상태를 다시 확인한다.

## 2026-06-29 (codex) — T-288-legacy-task-archive / task 문서 정리

사용자 지시에 따라 T-285 AI companion v1.0 scope gate는 현재 진행하지 않는다. T-285 착수 중
작성했던 미커밋 문서 변경은 제거했고, 새 문서 정리 브랜치에서 `tasks.md`를 열린 backlog 중심으로
정리했다.

`docs/tasks.md`에는 진행/예정/보류 `[ ]` 항목만 남겼다. 완료된 T-281~~T-284, T-289~~T-290,
Admin 콘솔 보강 legacy, 기존 완료/보류 혼재 섹션, 머지 히스토리는 `docs/tasks-done.md`로 옮겼다.
병행 작업 기록과 충돌 회피 규칙은 `docs/tasks-rule.md` §8로 이동했다.

현재 열린 병행 PR은 #312(T-291 ETL failure sensor)이며 변경 파일은 `apps/etl/**`,
`docs/architecture/dagster-etl-bridge.md`, `docs/runbooks/etl.md`다. codex는 다음 task 진입 전 해당
도메인을 피하고, 열린 PR/브랜치와 `tasks.md`를 다시 확인한다.

다음 작업은 이 문서 정리 PR·CI·머지 후 T-292 App integrity pagination / producer follow-up 또는
T-286 Cross-track review gap closure다. T-285는 사용자 지시가 바뀌기 전까지 진행하지 않는다.

## 2026-06-29 (codex) — T-284 Mobile v1.0 scope gate

`apps/mobile`을 활성 Expo SDK 56 / Dev Client Sprint M-1 track으로 유지하되, `v1.0.0` Web/API/Admin
운영 출시의 필수 release blocker에서는 제외하는 scope gate를 문서화했다. EAS build, 실기기 smoke,
store 제출, mobile live e2e는 모바일 release train에서 검증하며, `apps/mobile/**` 또는 공용
`packages/**` 변경 시 `mobile-typecheck` CI gate는 유지한다.

정합성 drift도 함께 정리했다. `docs/architecture/frontend.md`의 비활성/후속 표현을 현재 활성
상태와 T-284 scope로 갱신했고, `apps/mobile/README.md`와
`docs/architecture/expo-implementation-plan.md`의 ADR-024 WSL/NTFS 문구를 ADR-051 Linux-only 기준으로
교체했다. Sprint 6 release checklist는 mobile 제외 항목을 완료로 분리하고, user-facing AI companion
제외 항목은 T-285로 남겼다.

검증은 Linux에서 `git diff --check`와 `npm --workspace @pinvi/mobile run typecheck`를 통과했다.
당시 다음 후보는 T-285 또는 T-292였으나, 2026-06-29 사용자 지시에 따라 T-285는 현재 진행하지
않는다. T-289/T-290은 PR #310으로 main에 머지됐으므로, 같은 영역을 건드릴 때는 최신 main
기준으로 영향도를 다시 확인한다.

## 2026-06-29 (codex) — T-283 Security review / threat model / penetration pass

Sprint 6 보안 threat model / penetration 1차 점검을 수행했다. 범위는 auth/session, MCP token,
share token, rate-limit/abuse, storage presigned URL, Admin RBAC, security incident workflow다.
최근 2일 PR review를 확인했으며 2026-06-27 이후 inline review comment는 없었다.

신규 문서 `docs/audit/2026-06-29-security-threat-model.md`에 자산/신뢰 경계, threat matrix,
기존 테스트 증거, 신규 회귀 테스트, 잔여 운영 리스크를 정리했다. 신규 integration test
`apps/api/tests/integration/test_security_boundaries_api.py`는 MCP token과 Web access token 상호
재사용 차단, share token raw 값 비노출/route scope/revoke, admin-only storage presign 권한,
incident console operator 은닉을 검증한다.

검증은 Linux에서 `PATH="$PWD/.venv/bin:$PATH" .venv/bin/python -m pytest
tests/integration/test_security_boundaries_api.py -q --capture=no` 4건을 통과했다. 다음 작업은
PR·CI·머지 후 T-284 Mobile v1.0 scope gate다.

## 2026-06-29 (claude) — codex 병행 트랙 착수 (T-289/290 · T-291 · T-261~263)

codex가 T-283(보안 리뷰, PR #308 open)을 진행하는 동안, Sprint 5 잔여 + Sprint 6에서 codex의
admin-backend 핫존과 충돌이 적은 콜드존 작업을 병행한다. 사용자 요청(2026-06-29)으로 본 문서
갱신을 docs-only PR로 먼저 머지(CI 생략 admin-merge)한 뒤 구현에 들어간다.

**병행 묶음(서로 및 codex와 파일 비충돌)**:

1. **T-289 + T-290** — WebSocket reconnect/invalidation + Trip conflict UX 후속. PR #265/#266 사후
   리뷰 발견(4401 0ms refresh 루프, reconnect jitter, `trip.copied` invalidation 누락, conflict field
   whitelist drift, `ConflictDialog` Esc/focus). 영역: `packages/api-client/src/{websocket,query-keys}.ts`,
   `apps/web/components/trips/{TripDetail,ConflictDialog}.tsx`. 한 PR로 묶는다.
2. **T-291** — ETL failure sensor + compliance SQL 테스트. PR #271/#273(+#276) 사후 리뷰 발견
   (ADR-050 `run_failure_sensor` 미연결 = `sensors=[]`, asset 원시 SQL 실행 테스트 부재). 영역: `apps/etl`.
3. **T-261~T-263** — 경로 최적화(OR-Tools) + 스마트 정렬 API/UI. 신규 `optimize` 모듈/엔드포인트/
   다이얼로그라 기존 코드 비접촉. T-132 nearest-neighbor 위에 확장.

**충돌 회피 근거**: codex 핫존은 `apps/api/app/api/v1/admin/*`·`app/services/*`(보안 리뷰 T-283).
위 묶음은 프론트/packages, `apps/etl`, 신규 optimize 모듈로 분리됨. 공통 추적 문서
(`tasks.md`/`resume.md`/`journal.md`)는 머지 충돌 가능성이 있어 docs PR을 먼저 빠르게 머지한다.

**다음 한 작업**: T-289+T-290 구현 착수(프론트/packages).

## 2026-06-29 (codex) — T-282 Rate-limit / abuse admin surface

Sprint 6 rate-limit/abuse 운영 표면을 구현했다. DB에는 `app.rate_limit_overrides`를 추가하고,
기존 `app.rate_limit_buckets`에 admin 조회용 `limit_name, updated_at` index를 보강했다.
`RateLimitMiddleware`는 Postgres backend에서 active `blocked` override를 `429 RATE_LIMIT_BLOCKED`로
차단하고, active `allowed` override는 TTL 동안 counter hit를 우회한다. 원문 IP/email/share token은
저장하지 않고 HMAC bucket hash와 표시용 hash label만 보존한다.

Admin API는 `/admin/abuse` 조회와 `/admin/abuse/overrides`, `/rollback` mutation을 제공한다.
조회는 `admin`/`operator`/`cpo`, mutation은 `admin` 전용이며 모든 override mutation은
`admin_audit_log`에 `rate_limit_override.*` action으로 기록된다. Web Admin에는 `/admin/abuse`
페이지와 sidebar 메뉴를 추가해 backend store 상태, fail-closed 여부, 429 bucket 수, suspicious
auth/share/storage bucket, override 생성/rollback을 처리한다.

문서는 `docs/api/admin.md`, `docs/postgres-schema.md`, `docs/data-model.md`, `docs/runbooks/admin.md`,
`CHANGELOG.md`, `docs/tasks.md`를 갱신했다. 다음 작업은 PR·CI·머지 후 T-283 Security review /
threat model / penetration pass다.

검증은 Linux에서 API ruff, strict mypy, API integration/unit targeted 테스트 9건,
`packages/schemas`, `packages/api-client`, `apps/web` typecheck, Web lint를 통과했다. Playwright는
N150 Docker runner `scripts/n150-playwright-runner.sh`로 `admin-abuse.e2e.ts` 1건을 통과했다.

## 2026-06-29 (codex) — T-281 User lifecycle admin actions

Sprint 6 사용자 lifecycle Admin workflow를 구현했다. DB status vocabulary에 `pending_delete`를
추가했고, auth/session/MCP/password reset/verify 경계에서 `pending_delete`와 `deleted`를 차단한다.
Admin `/admin/users/{user_id}`는 lifecycle 패널을 제공해 인증 메일 재발송, 세션 목록, 세션 단건/전체
강제 로그아웃, 강제 비밀번호 재설정, disable/reactivate, 삭제 대기, 즉시 익명화를 처리한다.

Admin lifecycle mutation은 모두 `access_reason`을 요구하고 `admin_audit_log`에
`user.verification_resend`, `user.session_revoke`, `user.session_revoke_all`,
`user.password_reset_force`, `user.reactivate`, `user.delete_schedule`, `user.anonymize` action을
남긴다. 세션 목록은 IP 원문 대신 `ip_hash`만 응답한다. 세션 강제 로그아웃, role 변경,
force-password-reset, disable/delete/reactivate는 `users.access_token_version`을 증가시켜 기존
access token을 즉시 무효화한다.

사용자 self-service `DELETE /users/me`는 `status='pending_delete'`, `is_active=false`,
`deleted_at=now()`로 전환하고 active session revoke + cookie clear를 수행한다. retention 실행은
`pending_delete` / `deleted` cutoff 후보를 익명화하고 최종 상태를 `deleted`로 고정한다.

검증은 Linux에서 ruff, strict mypy, API integration `test_admin_users_api.py` 10건,
`packages/schemas`, `packages/api-client`, `apps/web` typecheck, Web lint를 통과했다. Playwright는
N150 Docker runner `scripts/n150-playwright-runner.sh`로 `admin-users.e2e.ts` 6건을 통과했다.
다음 작업은 PR·CI·머지 후 T-282 Rate-limit / abuse admin surface다.

## 2026-06-29 (codex) — T-280 RBAC role grant/revoke / permission matrix

Sprint 6 Admin RBAC role grant/revoke와 permission matrix를 구현했다. `/admin/rbac/permission-matrix`
API는 `admin` / `operator` / `cpo`가 조회할 수 있는 role 설명과 endpoint 권한 matrix를 제공한다.
`/admin/rbac` 화면은 같은 matrix를 표시하고, Admin sidebar에 RBAC 메뉴를 추가했다.

사용자 상세 `/admin/users/{user_id}`에는 역할 관리 섹션을 추가했다. `admin` 권한자는
`admin` / `operator` / `cpo` role을 사유와 함께 부여·회수할 수 있고, 모든 mutation은
`admin_audit_log`에 `user.role_grant` / `user.role_revoke` action, before/after roles, request id를
남긴다. role 배열은 `user`, `admin`, `operator`, `cpo` 순서로 정규화한다. 중복 부여, 미보유 role
회수, 자기 admin 회수, 마지막 admin 회수는 각각 `409 INVALID_STATE` 또는
`403 PERMISSION_DENIED`로 차단한다.

검증은 Linux에서 API ruff, targeted mypy, `packages/schemas`, `packages/api-client`, `apps/web`
typecheck, Web lint, API integration `test_admin_users_api.py` 7건을 통과했다. Playwright는 N150
alias `n150`, `pinvi-n150`이 현재 Linux 세션에서 해석되지 않아 Windows fallback으로
`admin-users.e2e.ts` 5건을 통과했다. `docs/architecture/admin-rbac.md`, `docs/api/admin.md`,
`docs/runbooks/admin.md`, task/resume/journal, `CHANGELOG.md`를 함께 갱신했다. 다음 작업은
PR·CI·머지 후 T-281 User lifecycle admin actions다.

## 2026-06-29 (codex) — T-279 Content moderation / takedown workflow

Sprint 6 콘텐츠 신고/게시중단 workflow를 구현했다. DB에는 `app.content_reports`와
`app.content_moderation_actions`를 추가해 trip/comment/attachment/share link 신고, target snapshot,
증거 metadata, 접수/검토/숨김/게시중단/복원/반려/이의제기 상태, reviewer/resolution/appeal 시각,
조치 전후 상태를 저장한다.

사용자 self-service는 `/users/me/content-reports` API와 `/settings/moderation` 화면으로 신고
접수/조회/이의제기를 제공한다. 운영 처리는 `/admin/moderation` API/화면으로 검토, 숨김,
게시중단, 복원, 반려를 수행하며 모든 mutation은 `admin_audit_log`에
`content_moderation.*` action과 운영 사유를 남긴다. 숨김/게시중단/복원 조치는 여행 공개 상태,
soft-delete 댓글/첨부, 공유 링크 revoke 상태에 실제 반영된다. API client/schema/query key,
Admin/user mock Playwright, `docs/runbooks/content-moderation.md`, API/Admin/users/PIPA/schema/data-model
문서를 함께 갱신했다.

검증은 Linux/WSL에서 API ruff, targeted mypy, `packages/schemas`, `packages/api-client`, `apps/web`
typecheck, Web lint, API integration `test_content_moderation_api.py` 3건을 통과했다. Playwright는 N150
alias가 현재 Linux 세션에서 해석되지 않아 Windows fallback으로 `admin-moderation.e2e.ts`와
`settings-moderation.e2e.ts` 2건을 통과했다. 다음 작업은 PR·CI·머지 후 T-280 RBAC role
grant/revoke / permission matrix다.

## 2026-06-28 (codex) — T-278 DSR intake workflow

Sprint 6 개인정보 권리행사 DSR workflow를 구현했다. DB에는 `app.dsr_requests`를 추가해
`access` / `correction` / `delete` / `suspend` 요청, `received` → `identity_check` →
`processing` → `completed` / `rejected` / `withdrawn` 상태, 접수 + 10일 `due_at`, 본인 확인
metadata, result notice hash, export manifest, partial response, evidence attachment id를 저장한다.
DSR 행은 원문 이메일을 저장하지 않고 `requester_email_hash`와 `requester_email_masked`만 보존한다.

사용자 self-service는 `/users/me/dsr-requests` API와 `/settings/dsr` 화면으로 접수/조회/철회를
제공한다. CPO 처리는 `/admin/dsr` API/화면으로 본인 확인, 처리 시작, 완료/거절 통지를 수행하며
모든 mutation은 `admin_audit_log`에 `dsr.*` action과 `access_reason`을 남긴다. 완료/거절은
`email_queue.template='dsr_result_notice'` row를 만들고 `result_notice_email_id`와
`result_notice_hash`로 연결한다. API client/schema/query key, Admin/user mock Playwright,
`docs/runbooks/dsr.md`, API/Admin/users/PIPA/schema/data-model 문서를 함께 갱신했다.

검증은 Linux/WSL에서 API ruff, targeted mypy, `packages/schemas`, `packages/api-client`, `apps/web`
typecheck, Web lint, API integration `test_dsr_requests_api.py` 3건을 통과했다. Playwright는 N150
alias가 현재 Linux 세션에서 해석되지 않아 Windows fallback으로 `admin-dsr.e2e.ts`와
`settings-dsr.e2e.ts` 2건을 통과했다. 다음 작업은 PR·CI·머지 후 T-279 Content moderation /
takedown workflow다.

## 2026-06-28 (codex) — T-277 Email deliverability / suppression enforcement

Sprint 6 이메일 deliverability/suppression enforcement를 구현했다. DB에는
`app.email_suppressions`와 `app.resend_webhook_events`를 추가했고, `app.email_queue`는
`delivery_delayed`, `suppressed`, `last_provider_event_id`, `last_provider_event_at`을 가진다.
worker는 발송 전 `users.email_status`, active suppression source, `marketing*` template의
`marketing` consent를 확인해 차단 대상이면 Resend 호출 없이 terminal 상태와
`last_error='suppressed:<reason>'`을 남긴다.

Resend 발송은 Python SDK 직접 호출에서 `httpx` 기반 `ResendClient`로 전환했다.
`api_call_event_hooks(..., provider='resend')`를 사용하므로 `app.api_call_log`에 canonical endpoint와
status가 남고, API key는 endpoint에 저장되지 않는다. `/webhooks/resend`는 event id/`svix-id`
중복을 no-op으로 처리하고, `email.bounced` / `email.complained` / `email.suppressed` terminal
event가 `delivered`보다 우선하도록 했다. hard bounce/complaint/provider suppression은
suppression source와 연결 사용자 `email_status`를 갱신한다.

Admin에는 `GET /admin/emails/deliverability`와 `/admin/emails` 상태판을 추가했다. 상태판은 Resend
API configured/console mode, FROM domain/domain status/sending capability, webhook signature/최근 event,
queue health, suppression/user status count, SPF/DKIM/DMARC manual checklist를 raw secret 없이 표시한다.
검증은 WSL에서 ruff, strict mypy, schemas/api-client/web typecheck, Web lint, API integration 24건을
통과했다. Playwright는 N150 alias가 현재 Linux 세션에서 해석되지 않아 Windows fallback으로
`admin-emails.e2e.ts` 1건을 통과했다. 다음 작업은 PR·CI·머지 후 T-278 DSR intake workflow다.

## 2026-06-28 (codex) — T-276 Retention execution / dashboard

Sprint 6 보존기간 실행 콘솔을 추가했다. DB에는 `app.retention_runs`와
`app.location_access_log_archive`를 추가했고, `location_access_log` append-only trigger는 retention
transaction의 `app.retention_location_delete_allowed=on` 설정에서만 DELETE를 허용하도록 좁혔다.
`/admin/retention` API는 summary, runs, dry-run, execute를 제공하며 execute는 기본 비활성
`PINVI_RETENTION_EXECUTE_ENABLED`, confirm phrase, cutoff 이전 pending outbox, hash-chain bridge
precheck를 통과해야 한다.

실행은 삭제 후 grace가 지난 일반 사용자 PII anonymize, OAuth identity 삭제, 만료
verification/session/OAuth transient row 삭제, 6개월 초과 위치 로그 archive 후 active row 삭제를 수행한다.
`admin_audit_log` PII 후보는 append-only 원장이라 삭제하지 않고 run result의
`skipped_admin_audit_pii_over_retention`으로 기록한다. Web Admin `/admin/retention`은 kill-switch 상태,
bounded 후보 수, dry-run/execute form, 최근 run evidence를 표시한다. API client/schema/query key,
API integration, mock Playwright, Admin/LBS/schema/runbook 문서를 함께 갱신했다.

검증은 WSL ext4 미러에서 API retention integration 3건, ruff/format, strict mypy, schemas/api-client/web
typecheck, Web lint를 통과했다. Playwright는 N150 SSH alias가 이 세션에서 연결되지 않아 Windows
fallback으로 `admin-retention.e2e.ts` 1건을 통과시켰다. 다음 작업은 PR·CI·머지 후 T-277 Email
deliverability / suppression enforcement다.

## 2026-06-28 (codex) — T-275 PIPA security incident console

Sprint 6 첫 실제 구현 태스크로 PIPA security incident workflow를 추가했다. `app.security_incidents`
상태는 `detected` → `triage` → `notification_decision` → `reported` → `closed`로 정리했고,
CPO 30분 review due, 정보주체 통지 payload hash, 개인정보보호위원회/KISA 72시간 신고 due와
접수번호, evidence attachment id를 migration/model/schema/API에 반영했다. 신규
`/admin/incidents` API는 CPO 전용 상태 전이를 `admin_audit_log`와 함께 기록하고, incident 생성 시
Admin Telegram outbox를 생성한다. 통지 조치는 `security_incident_notice` email queue row와
payload hash를 남긴다.

Web Admin에는 `/admin/incidents` 화면을 추가했다. 목록 필터(status/severity/SLA), 신규 incident
등록, triage/notification decision/notify/report/close 조치 패널을 제공하고, API client/schema/query
key와 mock Playwright 회귀 테스트를 연결했다. `docs/api/admin.md`, `docs/compliance/pipa.md`,
`docs/postgres-schema.md`, `docs/data-model.md`, `docs/runbooks/security-incidents.md`,
`CHANGELOG.md`도 같은 계약을 가리킨다.

검증은 WSL/NTFS에서 Python compileall, Prettier를 확인했고, WSL ext4 미러에서 API targeted pytest
5건, ruff check/format, strict mypy, Web typecheck/lint를 통과했다. mock Playwright는 ext4 미러의
브라우저 캐시 부재로 실행 전 실패했고, 이 세션에서 N150 SSH alias가 잡히지 않아 Windows fallback으로
`admin-incidents.e2e.ts` 1건을 통과시켰다. live 운영 데이터 조치가 아니므로 N150 live Playwright는
이 PR에서 별도 실행 대상이 아니다. 다음 작업은 PR 생성·CI·머지 후 T-276 Retention execution /
dashboard다.

## 2026-06-28 (codex) — T-259 Admin live credential / restore staging drill

N150 local-only Admin live credential을 준비하고 production Web image의 빌드타임 API origin에 맞춰
public HTTPS Web origin으로 UI login을 검증했다. API login smoke 1건과 UI login smoke 1건이
통과했고, N150 Playwright Docker runner(`mcr.microsoft.com/playwright:v1.60.0-noble`)에서
`PINVI_ADMIN_LIVE_CASE_LIMIT=200`은 207 passed (18.4m), `PINVI_ADMIN_LIVE_CASE_LIMIT=2000`은
2007 passed (3.5h)로 통과했다. full catalog는 최종 tag/Release 직전 별도 장시간 gate로
남긴다.

운영 DB role에는 `CREATEDB` 권한이 없어 N150에 disposable PostgreSQL/PostGIS staging target을
만들고 latest snapshot `backup://pinvi-app-20260628-101426.dump`로 restore staging drill을 수행했다.
checksum과 `pg_restore --list`가 통과했고, restore 후 `users_count=7`, `trips_count=5`,
`admin_audit_log_count=1`, audit chain link valid, rollback precheck guard schema unchanged를
확인했다. DB URL/password/container 세부 값은 local-only 파일에만 둔다.

이번 보강에서 Admin live e2e는 login rate-limit 알림을 만나면 동일 case 안에서 backoff 후
재시도하도록 고쳤고, request timeline live e2e는 loading 종료와 empty-state 문구 변형을 안정적으로
처리한다. 다음 작업은 이 증적 PR을 머지한 뒤 Sprint 6 실제 구현 태스크인 T-275 PIPA security
incident console로 진입하는 것이다.

## 2026-06-28 (codex) — T-259 v0.2.0 release candidate gate 부분 실행

T-259 release candidate gate 결과를 `docs/execplan/v020-release-candidate-gate.md`에
고정했다. 후보 SHA는 `98fb3c2c0d7b7e557dc7a5598f0340d530c4def2`다. N150 checkout을 최신 main으로
갱신했고, `pinvi-api`, `pinvi-web`, `pinvi-dagster` 이미지를 생성해 healthy 상태로 기동했다.
N150 내부 smoke는 API `/health`, `/health/db`, Web `/`, `/admin/login`, Dagster `/server_info`,
`kor-travel-map` `/health`/OpenAPI 모두 200을 확인했다.

backup snapshot은 `postgis/postgis:16-3.5` 일회성 컨테이너로 생성했고,
`pinvi-app-20260628-094253.dump`(126826 bytes), `.sha256`, `pg_restore --list` 검증이 통과했다.
당시 host의 `scripts/backup-db.sh`는 `pg_dump not found`로 직접 실행되지 않았다. 후속으로
`scripts/backup-db.sh`에 Docker fallback을 추가했고 API image에는 `backup-db.sh`와
`postgresql-client`를 포함했다. N150 checkout `4a1b71e`에서 보강된 script를 재실행해
`pinvi-app-20260628-101426.dump`(126826 bytes), `.sha256`, `pg_restore --list` 검증이 통과했다.

릴리스는 보류한다. PR #295 merge 후 최신 main `4a1b71e`의 API push CI가 통과했고, PR #296 merge
후 최신 main `5c0a39b` 기준 WSL ext4 clean install에서 Web lint/typecheck/build도 통과했다.
N150 host Chromium은 `libatk`/`libatspi`/`libXdamage`/`libasound` 계열 누락으로 실패했고,
Playwright 1.60.0 `install-deps --dry-run chromium`은 Ubuntu 26.04를 지원하지 않았지만,
`scripts/n150-playwright-runner.sh` Docker runner가 `mcr.microsoft.com/playwright:v1.60.0-noble`에서
malformed login smoke 1건을 통과했다. Admin live 2000/full은 credential 부재, restore staging
drill은 staging DB URL 부재로 미실행이다. 다음 작업은 N150 local-only Admin live credential과
restore staging DB를 확보한 뒤 `v0.2.0` tag/GitHub Release 생성이다. 이 차단 중 Admin live
200/2000과 restore staging drill은 같은 날짜 상단 엔트리에서 해소됐고, full catalog와 tag/Release만
남아 있다.

## 2026-06-28 (codex) — T-258 Sprint 6 legal/ops implementation prep gate

Sprint 6 legal/ops 구현 준비 gate를 `docs/execplan/legal-ops-implementation-prep-gate.md`로
고정했다. T-275~T-286은 각각 API/UI, 상태 모델, due date, evidence/audit, runbook,
test gate, sign-off 기준을 가진다. 기존 문서의 `KISA 60일 report` 표현은 폐기하고,
개인정보보호위원회/KISA 72시간 신고 기준으로 정정했다. CPO 30분 review는 법정 기한이 아니라
Pinvi 내부 운영 SLA로 분리했다.

Sprint 6 문서와 compliance index는 새 gate 문서를 참조한다. v1.0 기본 범위는 Web/API/Admin
운영 출시이며, `apps/mobile`과 user-facing AI companion은 v1.0 필수 gate에서 제외된다.
다음 작업은 T-259 Release candidate gate / `v0.2.0`이다.

## 2026-06-28 (codex) — T-257 Email deliverability / provider tracking preflight

Resend domain/webhook 공식 기준과 현재 repo 구현을 대조해
`docs/execplan/email-deliverability-provider-preflight.md`에 T-277 구현 계약을 고정했다. 현재
구현은 `app.email_queue` worker, Resend/Svix 서명 검증, queue 상태 갱신,
`/admin/emails` queue 화면까지 닫혀 있다. 반면 발송 전 suppression enforcement,
`users.email_status` 또는 별도 suppression source 갱신, webhook event dedupe/out-of-order
precedence, deliverability 상태판, `api_call_log.provider='resend'` 기록은 T-277 잔여다.

`docs/integrations/resend.md`는 stale React Email/checklist 내용을 현재 inline HTML renderer와
구현 완료/잔여 상태로 분리했다. 다음 작업은 T-258 Sprint 6 legal/ops implementation prep
gate다.

## 2026-06-28 (codex) — T-256 Review gap crosswalk / legal-ops preflight

PR #238/#264 리뷰에서 나온 legal/ops gap을
`docs/execplan/legal-ops-review-gap-crosswalk.md`에 44개 항목(G-001~~G-044)으로 고정했다.
각 gap은 T-257/T-258/T-275~~T-286 등 하나 이상의 Task로 연결했고, 이미 T-244~T-253에서
닫힌 항목은 완료 Task와 Sprint 6 재감사(T-286)를 함께 표기했다.

최근 2일 PR #265~#289의 사람 리뷰 코멘트도 확인했다. WebSocket reconnect/invalidation,
Trip conflict UX, ETL compliance SQL/failure sensor, app integrity pagination/producer 후속은
T-289~T-292로 새로 남겼다. 다음 작업은 T-257 Email deliverability / provider tracking
preflight다.

## 2026-06-28 (codex) — T-255 지도 마커 / 색상 적용 parity

지도 marker resolver를 공용 도메인 로직으로 정리했다. `@pinvi/domain`의
`resolveMarkerStyle`은 custom → server-resolved → upstream feature → feature snapshot →
category/kind fallback → `P-13` fallback 순서로 색/아이콘/source를 계산한다. 사용자 Trip 지도,
탐색 지도, Admin Trip POI preview가 같은 resolver를 사용하고, selected/broken/cluster 상태는
marker metadata와 `MakiMarker` selected/highlighted 상태로 확인한다.

mock e2e는 Trip detail/Admin trip dialog marker parity를 검증한다. live read-only spec은
`PINVI_ADMIN_LIVE_E2E=1` gate에서 `/map` marker metadata를 데이터 유무와 독립적으로 확인한다.
Linux에서 domain tests, Web typecheck/lint가 통과했고, N150 SSH alias는 현재 환경에서 해석되지
않아 Windows fallback Playwright로 mock e2e 8건 pass와 live spec 1건 skip을 확인했다.
다음 작업은 T-256 Review gap crosswalk / legal-ops preflight다.

## 2026-06-28 (codex) — T-254 Admin live e2e matrix v0.2.0 확장

Admin live read-only matrix를 v0.2.0 release gate용으로 확장했다. `admin-live-matrix.live.ts`
catalog는 exact count로 고정해 drift를 감지한다. 신규 case는
`/admin/debug/request/{id}` captured request timeline, feature detail subpage tabs,
backup restore-lock/mutation guard, ETL app-owned job rows, Grafana dashboard selector와
WebSocket dashboard, raw secret pattern 미노출을 포함한다.

runbook은 N150 우선 실행과 `PINVI_ADMIN_LIVE_CASE_LIMIT=200` smoke, `2000` gate, full catalog
순서를 고정했다. Linux에서 Web typecheck/lint와 catalog drift 테스트가 통과했고, N150 SSH
alias는 현재 환경에서 해석되지 않아 실제 N150 live run은 미실행이다. Windows fallback runner로
catalog 테스트 1건이 통과했다. 다음 작업은 T-255 지도 마커 / 색상 적용 parity다.

## 2026-06-28 (codex) — T-253 Prometheus/Grafana 운영 가시화 게이트

Prometheus/Grafana 운영 가시화 게이트를 보강했다. observability compose profile에
blackbox exporter를 추가했고, Prometheus scrape target은 API `/metrics`, cAdvisor,
blackbox 자체, Web health, Dagster health를 분리한다. API `/metrics`는
`pinvi_api_db_pool_connections{state=...}` SQLAlchemy pool gauge를 함께 노출한다.

Grafana provisioning은 기존 Overview에 API p95/error, DB pool, WebSocket, ETL/backup
dashboard 4종을 추가했다. Admin `/admin/grafana`는 dashboard selector와
`GET /admin/grafana/health` 서버사이드 probe 기반 `정상`/`강등` 표시를 제공한다.
health probe는 `PINVI_GRAFANA_HEALTH_URL`을 우선 사용해 app compose 내부 Grafana origin을
찌를 수 있다.
mock e2e는 iframe, dashboard path, degraded 상태를 검증하고, live e2e는
`PINVI_ADMIN_LIVE_E2E=1`에서 iframe/health 상태와 secret pattern 미노출을 확인한다.

provider-health `unknown` 방지를 위해 production httpx client factory에 `ApiCallTracker`
provider tag를 연결했다. 대상은 `kor_travel_map`, `kor_travel_map_admin`,
`kor_travel_geo`, `telegram`, `google_oauth`다. `api_call_log.endpoint`는 query secret과
Telegram bot token path를 저장 전에 mask한다. Resend는 T-257 감사에서 SDK 직접 호출로 인해
provider tracking이 누락됨을 확인했고, T-277에서 `provider='resend'` 기록을 구현한다.

검증은 Linux에서 API ruff/pytest/mypy, Web typecheck/lint/Vitest, observability compose
config, Grafana dashboard JSON parse, `git diff --check`를 통과했다. Playwright는 N150 SSH
alias가 현재 환경에서 해석되지 않아 Windows fallback runner로 `admin-grafana.e2e.ts` 2건
통과와 `admin-live-grafana.live.ts` env-gated skip 1건을 확인했다. 다음 작업은 T-254 Admin
live e2e matrix v0.2.0 확장이다.

## 2026-06-28 (codex) — T-252 Backup/restore live UI e2e

`/admin/backup` snapshot 목록에 filename/snapshot id/checksum 검색, `verified`/`available`
status filter, visible count를 추가했다. production live에서 restore-hotswap을 실수로 누르지
않도록 Web 빌드타임 `NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED=1`이 없으면 Restore 버튼이
비활성화된다. 서버 측 `PINVI_RESTORE_HOTSWAP_EXECUTE` 가드는 그대로 유지한다.

Playwright는 세 층으로 분리했다. 기존 mock e2e는 list/filter/sort/manual trigger/empty/error와
restore disabled를 확인한다. `admin-live-backup.live.ts`는 N150/live read-only에서 snapshot 목록,
sort/filter, empty state, restore 잠금, raw backup path/secret pattern 미노출을 검증하고
backup POST가 발생하면 실패한다. `admin-backup-live-mutating.live.ts`는
`PINVI_BACKUP_LIVE_MUTATING_E2E=1` + `PINVI_BACKUP_LIVE_STAGING=1`에서만 staging snapshot 1회 생성,
`backup.snapshot` audit, `backup://<filename>` masking, 목록 limit cap을 확인한다.

Linux에서 Web typecheck/lint, live catalog/skip, compose/shell 검증을 수행했다. N150 SSH alias는
현재 Linux 환경에서 해석되지 않아 실제 N150 live read-only/staging mutating run은 수행하지
못했고, mock Playwright는 Windows fallback runner에서 통과했다. 다음 작업은 T-253
Prometheus/Grafana 운영 가시화 게이트다.

## 2026-06-28 (codex) — T-251 Restore staging drill

Restore staging drill 진입점으로 `scripts/restore-staging-drill.sh`를 추가했다. 스크립트는
`PINVI_RESTORE_STAGING_DATABASE_URL`이 없으면 복구를 시작하지 않고, snapshot checksum,
`pg_restore --list`, `scripts/restore-db.sh`, staging DB health row count(`users`, `trips`,
`admin_audit_log`), admin audit chain link, rollback rehearsal 결과를
`DRILL_PHASE`/`DRILL_EVIDENCE`로 출력한다. host 절대경로는 `backup://<filename>`으로만 기록한다.

Rollback rehearsal은 기본 `precheck` guard와 선택 `drain` 모드를 지원한다. `drain`은 임시
restore schema까지 복구한 뒤 drain 미설정 실패를 유도하고 기존 `app` schema OID가 유지되는지
확인한 다음 임시 schema를 drop한다. `scripts/backup-db.sh`, `restore-db.sh`,
`restore-hotswap.sh`, `restore-staging-drill.sh`는 `.sha256` sidecar checksum 값을 실제 dump
hash와 직접 비교하도록 맞춰 snapshot을 staging 경로로 옮겨도 검증 가능하게 했다.

Linux에서 shell syntax, ruff, restore drill script unit, backup service unit을 검증했다.
N150 SSH alias는 현재 Linux 환경에서 해석되지 않아 실제 N150 staging DB restore는 수행하지 못했다.
UI 변경은 없어서 Playwright는 실행하지 않았다. 다음 작업은 T-252 Backup/restore live UI e2e다.

## 2026-06-28 (codex) — T-250 Backup script / snapshot endpoint hardening

Backup script와 Admin snapshot endpoint를 보강했다. `scripts/backup-db.sh`는 schema name guard,
`PINVI_BACKUP_MIN_FREE_BYTES` disk free guard, 임시 dump 생성, sha256 sidecar 생성/검증을 수행한다.
`scripts/restore-db.sh`는 `.sha256` sidecar가 있으면 restore 전에 반드시 검증한다.

API/service는 `.sha256`이 실제 dump checksum과 일치할 때만 `status="verified"`로 표시하고,
불일치하면 `available`로 낮춘다. Admin backup/restore 응답과 audit/error message의 host 절대경로는
`backup://<filename>`으로 mask하고, DB URL credential도 mask한다. snapshot 생성 실패도
`backup.snapshot_failed` audit으로 남긴다.

Linux/WSL에서 ruff, backup service unit/API integration, strict mypy, shell syntax check를 검증했다.
UI 변경은 없어서 Playwright는 실행하지 않았다. 다음 작업은 T-251 Restore staging drill이다.

## 2026-06-28 (codex) — T-249 App-owned integrity source / known orphan fix

Pinvi app-owned integrity source를 추가했다. `app.data_integrity_violations` migration/model을
추가하고, `/admin/integrity/issues`에 `source=all|kor_travel_map|pinvi_app` filter를 붙였다.
`source=pinvi_app`는 persisted row와 Pinvi 계산 rule을 반환하고, `source=kor_travel_map`은 기존
upstream consistency issue proxy를 유지한다. `provider`/`dataset_key` filter는 upstream 전용이므로
지정 시 Pinvi app row를 제외한다.

known app issue는 broken POI feature link, invalid POI marker color, curated import source drift,
active attachment deleted target을 우선 계산한다. 기존 sort 중복 rule도 service에 포함했지만 DB
unique index가 정상 동작하는 한 일반 데이터에서는 나타나지 않는다. Pinvi app issue는 read-only로
두고, `pinvi_app:` issue action은 409 `PINVI_APP_INTEGRITY_ACTION_UNSUPPORTED`를 반환한다.

Web `/admin/integrity`는 source filter와 source column/badge를 추가했고, Pinvi app issue row는
조치 버튼 대신 read-only로 표시한다. API/admin/data-model/postgres schema 문서와 Sprint 5 추적
문서를 갱신했다.

Linux/WSL에서 ruff, API integration, strict mypy, Web/API-client/schema typecheck, Web lint,
Prettier를 검증했다. Playwright는 N150 SSH alias가 이 세션에 없어 직접 실행할 수 없었고, Windows
fallback runner에서 `admin-dedup-integrity-debug.e2e.ts` 3건이 통과했다.

다음 작업은 T-250 Backup script / snapshot endpoint hardening이다.

## 2026-06-28 (codex) — T-248 Feature detail subpages

Admin feature detail subpage를 read-only deep link로 추가했다. `GET /admin/features/{feature_id}/sources`
와 `/overrides`는 `kor-travel-map` admin detail payload에서 list만 투영하고,
`/weather-values`는 기존 feature weather card의 metrics를 Admin tab용 `items`로 반환한다. Pinvi는
`feature.*`/`provider_sync.*` 테이블을 직접 조회하지 않고, override mutation도 추가하지 않았다.

Web은 `/admin/features/{feature_id}/sources`, `/overrides`, `/weather-values` route를 추가했고,
기존 `/admin/features` detail inspector에서 세 tab으로 이동할 수 있다. mock Playwright는 direct deep
link, tab navigation, empty state, upstream error state를 확인한다. Admin live matrix에는 live weather
feature가 있을 때만 세 read-only tab route를 순회하는 guarded case를 추가했다.

Linux/WSL에서 API integration, strict mypy, Web typecheck/lint/build를 검증했다. N150 Playwright
runner는 현재 도구 컨텍스트에서 직접 사용할 수 없고 WSL Ubuntu 26.04 Chromium도 미지원이라,
mock e2e는 Windows fallback runner에서 `admin-feature-detail-subpages.e2e.ts` 1건이 통과했다.
Admin live list는 dedicated config로 6178 tests를 생성한다.

다음 작업은 T-249 App-owned integrity source / known orphan fix다.

## 2026-06-28 (codex) — T-247 Provider sync 운영 mutation 계약 정리

upstream `kor-travel-map` `openapi.json`과 router를 확인했다. provider 자체 run-now/pause/resume/reset
cursor mutation은 없고, 존재하는 운영 mutation은 import job cancel과 feature-update-request
cancel/run-now, provider refresh policy upsert다. Pinvi는 provider sync 일반 mutation을 임의로 만들지
않고, v0.2.0 범위를 import job cancel relay로 닫았다.

`POST /admin/provider-sync/import-jobs/{job_id}/cancel`을 추가했다. 권한은 `admin` 전용이고
`access_reason`은 필수다. Pinvi audit에는 `provider_import_job.cancel`을 남기며,
`kor_travel_map_reason`이 없으면 upstream reason은 `access_reason`으로 대체한다. Web
`/admin/provider-sync`는 queued/running import job에만 취소 버튼과 사유 입력 패널을 표시하고, 실패
시 row를 낙관적으로 바꾸지 않는다.

Linux/WSL에서 API unit/integration, strict mypy, Web typecheck/lint/build를 검증했다. WSL Ubuntu
26.04에서는 Playwright Chromium 설치가 미지원이라 mock e2e는 Windows fallback runner에서
`admin-etl-provider-sync.e2e.ts` 2건이 통과했다.

다음 작업은 T-248 Feature detail subpages다.

## 2026-06-28 (codex) — T-246 Debug live UI e2e 확장

`apps/web/e2e/admin-debug-live.live.ts`를 추가해 Admin debug live read-only 경로를 별도 live
suite로 고정했다. 테스트는 `/admin/debug/logs` render, sanitized polling fallback 상태,
filter query 유지, live toggle/pause, request timeline 이동, raw secret pattern 미노출을 확인한다.
운영 데이터에 matching timeline event가 없을 수 있어 summary 또는 "event 없음" alert 둘 다 정상
route render로 인정한다.

Pinvi admin client는 현재 요청의 `X-Request-Id`를 `kor-travel-map` admin/ops 호출에 전달한다.
Debug live test는 UI credential 대신 `PINVI_ADMIN_LIVE_STORAGE_STATE`도 받을 수 있어 N150에서
짧은 수명 storage state를 만들어 비밀번호 없이 실행할 수 있다.

N150에서는 브랜치 checkout을 배포해 API/Web을 재빌드·재기동하고 health를 확인했다. N150 자체
Playwright는 Ubuntu 26.04에서 Chromium 설치가 미지원이라 실행 불가했고, Windows fallback runner에서
N150 Web/API 대상 `admin-debug-live.live.ts` 1건이 통과했다.

다음 작업은 T-247 Provider sync 운영 mutation 계약 정리다.

## 2026-06-28 (codex) — T-245 Debug log polling fallback

v0.2.0 Admin debug live mode는 Loki/Promtail LogQL WebSocket 대신 sanitized polling fallback으로
닫았다. `GET /admin/debug/logs/stream/status`가 `mode="polling"`, `poll_interval_ms=5000`,
`sources=["kor_travel_map_system_logs", "kor_travel_map_api_call_logs"]`, `loki_enabled=false`,
`sse_enabled=false`를 반환한다.

Web `/admin/debug/logs`는 live toggle과 pause/resume을 제공한다. live 상태에서는 기존
`/admin/debug/logs/system`과 `/admin/debug/logs/api-calls`를 현재 filter 그대로 interval 재조회하고,
pause는 interval만 멈춘다. raw stdout/stderr, 운영 도메인/IP, secret value를 새로 노출하지 않는다.

N150 live read-only / Playwright는 T-246에서 `/admin/debug/logs`, request timeline, masking assertion과
함께 수행한다.

다음 작업은 T-246 Debug live UI e2e 확장이다.

## 2026-06-28 (codex) — T-244 Request timeline API

`GET /admin/debug/request/{request_id}`가 Pinvi request id 중심 timeline을 반환한다. 로컬 source는
`app.api_call_log`, `app.admin_audit_log`, `app.location_access_log`/outbox, `payload.request_id`가
있는 `app.email_queue`이며, upstream `kor-travel-map` sanitized system/API logs는 보조 source로만
붙는다.

응답은 source별 `ok`/`degraded`, 시간순 event, duration/status/error code/sanitized detail을
포함한다. admin audit `access_reason`/state payload, email 수신자·제목·payload·`last_error`,
위치 user id·좌표·IP hash는 노출하지 않는다. upstream 보조 source 실패는 HTTP 200
`status="partial"`로 접고, all-source not found는 404다.

Web `/admin/debug/logs`에는 request id 검색을 추가했고, `/admin/debug/request/{request_id}`는
source/event table로 timeline을 표시한다.

N150 live read-only / Playwright는 현재 브랜치가 아직 운영 배포되지 않아 수행하지 않았다.

다음 작업은 T-245 Loki/Promtail 또는 대체 log stream이다. N150 용량을 보고 Loki/Promtail과
sanitized polling/SSE 대안을 선택한다.

## 2026-06-28 (codex) — T-243 ETL live / Dagster 운영 게이트

`/admin/etl/summary`가 Pinvi Dagster `/server_info`와 `/graphql`을 읽어 live snapshot을 반환한다.
응답에는 Dagster version, repository/job/asset/schedule count, code location repository 목록,
최근 run 상태가 들어간다. GraphQL 조회 실패는 `pinvi.status=degraded`로 강등하고 static
app-owned registry와 email/Telegram/PII/location summary는 계속 반환한다. run tag 값은
Admin 응답에 싣지 않는다.

Web `/admin/etl`은 Pinvi app-owned job row마다 live/registry 상태, schedule cron/timezone,
최신 run status를 표시하고, live code location과 recent Pinvi runs 영역을 추가했다.

N150 API smoke / Playwright live는 현재 브랜치가 아직 운영 배포되지 않아 수행하지 않았다.

다음 작업은 T-244 Request timeline API다. Pinvi request id 중심 timeline과 upstream
`kor-travel-map` sanitized logs를 보조 event source로만 붙이는 경계를 유지한다.

## 2026-06-28 (codex) — T-242 Telegram system summary/outbox ETL

`pinvi_telegram_system_outbox` asset/job/schedule을 추가했다. Dagster는 15분마다
`app.telegram_system_notification_outbox`의 pending due/backoff/stuck, sent, skipped, failed,
retry exhausted, 최근 24시간 category별 retry exhausted 비율을 payload 없이 bounded metadata로
집계한다.

`/admin/etl/summary`는 같은 Telegram outbox summary를 `pinvi.telegram_outbox`로 반환하고,
Web `/admin/etl`은 due/backoff/stuck/retry exhausted, sent/skipped/failed, category별 이상률을
표시한다. 응답과 metadata에는 payload, message text, user id, chat id, token, last_error 원문을
넣지 않는다. weekly/daily 사용자 브리프 생성은 후속 `pinvi_telegram_weekly` 범위로 남겼다.

후속으로 T-243 ETL live / Dagster 운영 게이트에서 N150 Dagster code location과 app-owned job
rows, Admin ETL live UI 검증을 확장했다.

## 2026-06-28 (codex) — T-289 Linux-only 개발 환경 / ADR-051

ADR-051로 개발·git·CodeGraph는 Linux 기준, Playwright는 N150 우선 실행으로 고정했다.
ADR-024의 NTFS worktree + WSL ext4 테스트 미러 모델과 ADR-017의 Windows `git.exe`
amendment를 supersede했다.

`AGENTS.md`, `CLAUDE.md`, `SKILL.md`, `docs/dev-environment.md`,
`docs/agent-workflow.md`, `docs/runbooks/codegraph-worktrees.md`,
`docs/agent-failure-patterns.md`, README/Sprint/task 추적 문서를 같은 기준으로 맞췄다.
현재 Codex worktree의 `.git` 포인터는 Linux `git worktree repair`로 복구했다.
`codegraph`가 처음에는 `/mnt/c/...` Windows shim으로 잡혔지만, `npm install -g --prefix
$HOME/.local @colbymchenry/codegraph`로 Linux native `~/.local/bin/codegraph`를 설치하고
`codegraph status && codegraph sync`를 통과시켰다.

PR #274(T-241)는 CI success와 inline review thread 0건을 확인한 뒤 squash merge했다.
다음 작업은 T-242 Telegram system summary/outbox ETL이다. 신규 Task 진입 전 최근 2일 PR 리뷰
코멘트를 다시 확인한다.

## 2026-06-28 (codex) — T-241 `pinvi_location_log_archive` Dagster job

`pinvi_location_log_archive` asset/job/schedule을 추가했다. Dagster는 매일 KST 04:30
`app.location_access_log`의 6개월 초과 archive 후보, archive tail과 active head 사이의
hash-chain bridge 상태, 미처리 `location_audit_outbox` blocker, purpose별 후보 수를 dry-run
metadata로 집계한다.

`/admin/etl/summary`는 같은 archive dry-run summary를 `pinvi.location_log_archive`로 반환하고,
Web `/admin/etl`은 후보 수, active row 수, pending outbox, chain bridge 일치 여부를 표시한다.
응답과 metadata에는 user id, raw coordinate, IP 원문을 넣지 않는다. 실제 archive/delete/anonymize
실행은 T-276 kill-switch/dashboard/evidence log 범위로 남겼다.

다음 작업은 T-242 Telegram system summary/outbox ETL이다. 신규 Task 진입 전 최근 2일 PR 리뷰
코멘트를 다시 확인한다.

## 2026-06-28 (codex) — T-240 `pinvi_pii_retention` Dagster job

`pinvi_pii_retention` asset/job/schedule을 추가했다. Dagster는 매일 KST 04:15 `app` schema의
삭제 계정 PII, OAuth identity, 만료 verification/reset token, 오래된 session, 만료 OAuth transient
row, 6개월 초과 location/admin audit PII 후보를 dry-run metadata로 집계한다.

`/admin/etl/summary`는 같은 retention dry-run summary를 `pinvi.pii_retention`으로 반환하고,
Web `/admin/etl`은 전체 후보, 삭제 계정, session, token, location log, 권한 계정 제외 수를 표시한다.
응답과 metadata에는 user id, email, token hash, raw coordinate를 넣지 않는다. 실제
delete/anonymize/archive 실행은 T-276 kill-switch/dashboard/evidence log 범위로 남겼다.

다음 작업은 T-241 `pinvi_location_log_archive` Dagster job이다. 신규 Task 진입 전 최근 2일 PR 리뷰
코멘트를 다시 확인한다.

## 2026-06-28 (codex) — T-239 `pinvi_email_outbox` Dagster job

`pinvi_email_outbox` asset/job/schedule을 추가했다. Dagster는 15분마다 `app.email_queue`의
pending due/backoff/stuck, failed/bounced/complained, retry exhausted, 최근 24시간 template별
실패율을 PII 없이 bounded metadata로 집계한다. 실제 발송 source of truth는 기존 FastAPI lifespan
`email_outbox_worker_lifespan`으로 유지한다.

`/admin/etl/summary`는 같은 email outbox summary를 `pinvi.email_outbox`로 반환하고, Web
`/admin/etl`은 due/backoff/stuck/retry exhausted와 template 실패율을 표시한다. hard-bounce/complaint
suppression 집행과 domain verification 운영 체크는 T-257/T-277 범위로 남겼다.

다음 작업은 T-240 `pinvi_pii_retention` Dagster job이다. 신규 Task 진입 전 최근 2일 PR 리뷰
코멘트를 다시 확인한다.

## 2026-06-28 (codex) — T-238 Pinvi app-owned ETL 표준 / ADR

ADR-050으로 Pinvi `apps/etl` app-owned Dagster job 표준을 고정했다. Pinvi ETL은 `app`
schema 소유 job만 담고, feature/provider 적재와 `feature` / `provider_sync` schema 작업은
`kor-travel-map` 책임으로 유지한다.

신규 job 표준은 import-time side effect 금지, `Asia/Seoul` schedule, transient failure
기본 retry/backoff, idempotency key 또는 queue claim, bounded run metadata/log, retry exhausted
failure의 `run_failure_sensor` 기반 Sentry/Telegram outbox 알림, destructive job dry-run gate다.
ETL runbook과 Dagster bridge 문서, Sprint 5 DoD, AGENTS/CLAUDE 진입 요약을 같은 기준으로 맞췄다.

검증은 Windows worktree에서 `git diff --check`로 수행했다. PR 생성 후 사용자 지시대로 Windows
Playwright e2e와 GitHub checks를 확인하고 merge한다.

다음 작업은 T-239 `pinvi_email_outbox` Dagster job이다. 신규 Task 진입 전 최근 2일 PR 리뷰
코멘트를 다시 확인한다.

## 2026-06-28 (codex) — T-237 WebSocket backend hardening / metrics

Trip WebSocket backend에 close code 구조화 로그와 Prometheus gauge/counter를 추가했다.
`pinvi_api_ws_active_connections`, connection accept/reject, close code/reason, client message,
broadcast result, send timeout/error metric을 bounded label로 기록한다. `trip_id`/`user_id`는
metric label에는 넣지 않고 close 구조화 로그에만 남긴다.

회귀 테스트는 broker 단위 metric/stale-removal/cap rejection, WebSocket permission/rate-limit/
connection-cap/heartbeat-timeout close metric까지 보강했다. 문서의 rate-limit slot 반환 설명도
T-185/T-236a 구현과 맞게 close grace 동안 slot을 유지하는 것으로 정정했다.

검증은 WSL ext4 미러에서 수행했다. `ruff check` targeted, `ruff format --check` targeted,
`mypy --strict app`, `pytest -q tests/unit/test_realtime_broker.py`, `pytest -q
tests/integration/test_ws_trip_channel.py`가 통과했다.

다음 작업은 T-238 Pinvi app-owned ETL 표준 / ADR이다. 신규 Task 진입 전 최근 2일 PR 리뷰
코멘트를 다시 확인한다.

## 2026-06-28 (codex) — T-236a WebSocket multi-client N150 live e2e drill

N150 live mutating Playwright로 실제 WebSocket broadcast와 reconnect 뒤 Trip snapshot reload를
검증했다. 테스트는 public Web/API를 대상으로 임시 verified 사용자를 만들고, 두 브라우저 컨텍스트가
같은 Trip을 연 상태에서 API mutation broadcast와 reconnect 이후 추가 mutation reload를 확인한다.

드릴 중 운영 drift 2건을 발견해 함께 고쳤다. 먼저 `pinvi-api`가 `uvicorn --workers 2`로 떠 있어
process-local realtime broker가 worker 간 broadcast를 전달하지 못했다. Pinvi Docker/compose 기본값을
`PINVI_API_WORKERS=1`로 맞추고, `kor-travel-docker-manager` PR #44도 같은 운영 compose 계약으로
머지했다. 다음으로 public Web origin의 CORS preflight가 로컬 origin 고정값 때문에 400으로 떨어져,
docker-manager PR #45에서 `PINVI_PUBLIC_API_URL`과 `PINVI_CORS_ALLOWED_ORIGINS`를 gitignore `.env`
주입값으로 분리했다.

검증은 WSL ext4 미러와 Windows Playwright runner에서 수행했다. `npm -w @pinvi/web run typecheck`,
`npm -w @pinvi/web run lint`, Windows `npm -w @pinvi/web run test:e2e:live-mutating -- --workers=1`
1건이 통과했다. 운영 `ktdctl pinvi --build`는 알려진 geo source empty check 때문에 exit code 1로
끝나지만, Pinvi API/Web 컨테이너는 재생성 후 healthy이며 live e2e가 통과했다.

다음 작업은 T-237 WebSocket backend hardening / metrics다. 신규 Task 진입 전 최근 2일 PR 리뷰
코멘트를 다시 확인한다.

## 2026-06-28 (codex) — T-236 WebSocket multi-client collaboration e2e

Trip 상세 협업 mock e2e를 2~5 브라우저 컨텍스트 기준으로 확장했다. 같은 여행을 보는 두 컨텍스트가
`presence.update`와 `trip.updated` broadcast를 반영하는지, WebSocket 재연결 뒤 `poi.updated`
broadcast가 최신 HTTP snapshot reload로 이어지는지, 5개 컨텍스트 presence fan-out와 offline cleanup이
상태 문구에 반영되는지 검증한다.

테스트 Fake WebSocket은 React Strict Mode 재마운트와 재연결에서 닫힌 이전 socket이 배열에 남아도
마지막 active socket을 기준으로 서버 이벤트를 넣도록 정리했다. 이로써 dev server와 실제 브라우저
runner 조합에서 재연결 케이스가 flake 없이 통과했다.

검증은 WSL ext4 미러와 Windows Playwright runner에서 수행했다. `npm -w @pinvi/web run typecheck`,
`npm -w @pinvi/web run lint`, Windows `PLAYWRIGHT_BASE_URL=http://localhost:12805 npm -w @pinvi/web run test:e2e -- trip-collab.e2e.ts --workers=1`
5건이 통과했다.

기존 T-236 설명의 N150 staging live 검증은 별도 운영 drill 성격이 커서 T-236a로 분리했다. 다음
작업은 T-236a WebSocket multi-client N150 live e2e drill이다. 신규 Task 진입 전 최근 2일 PR 리뷰
코멘트를 다시 확인한다.

## 2026-06-28 (codex) — T-288 Task 문서 분리 정책 반영

`kor-travel-map`의 task 문서화 정책을 확인했다. 해당 저장소는 열린 task를 `docs/tasks.md`,
완료·아카이브를 `docs/tasks-done.md`, 현재 진척과 "다음 한 작업"을 `docs/resume.md`로 분리한다.
Pinvi도 같은 방식으로 `docs/tasks-rule.md`와 `docs/tasks-done.md`를 추가하고, 신규 task 진입 전
최근 2일 PR 리뷰 코멘트 확인과 task 분리 기준을 문서화했다.

최근 2일 PR 확인 결과 inline review comment는 0건이었다. 사람 top-level 리뷰 코멘트는 #238과
#264의 운영·법무 gap 리뷰 2건이며, #264에서 T-256~T-286으로 이미 반영하고 답변했다. 신규 차단
코멘트는 없다.

기존 `tasks.md`의 legacy 완료 이력 전체 이관은 `T-288-legacy-task-archive`로 분리했고,
2026-06-29 해당 이관을 완료했다. 당시 다음 작업은 T-236 WebSocket multi-client collaboration e2e였다.

## 2026-06-27 (codex) — T-235 Optimistic lock / conflict dialog

Trip 상세 화면의 Trip/POI 편집 mutation이 `409 VERSION_CONFLICT`를 단순 오류로 표시하지 않고,
최신 TripView를 다시 불러온 뒤 conflict dialog를 연다. 다이얼로그는 변경 필드별 서버 값/내 값을
비교하고, 선택한 내 값만 최신 version으로 재시도하거나 내 값 전체 LWW 덮어쓰기를 수행한다.

POI 편집기는 저장 요청 결과를 기다린 뒤 성공 시에만 닫도록 바꿔 충돌 시 사용자의 입력 draft를
유지한다. 서버 409 응답은 현재 row를 아직 details로 내려주지 않으므로, 이번 UI는 충돌 직후 상세
재조회 결과를 server value로 사용한다. Day rename/delete API에는 `If-Match`가 없어 T-287
follow-up으로 분리했다.

검증은 WSL ext4 미러와 Windows Playwright runner에서 수행했다. api-client/web/mobile typecheck,
Web lint/build, `conflictResolution.test.ts`, API 409 회귀 2건, Windows Playwright
`trip-conflict.e2e.ts` 2건이 통과했다.

다음 작업은 T-236 WebSocket multi-client collaboration e2e다.

## 2026-06-27 (codex) — T-234 WebSocket client invalidation / auth close handling

`TripRealtimeClient`가 WebSocket close code/reason을 분류하고 상태로 노출한다. `4401`은
`authApi.refresh()` 성공 후 즉시 재연결하고, `4403`은 재연결 없이 권한 상실 안내와 여행 목록 CTA를
표시한다. `4408`/`4429`는 연결 제한/rate-limit 상태와 backoff 안내를 표시한다.

`queryKeys`에 realtime domain event → TanStack Query invalidation key helper를 추가했다.
POI/day/trip 계열은 trip detail/list prefix, comment 계열은 comments key로 매핑된다. 현재 사용자
Trip 상세는 raw fetch 기반이므로 helper로 reload 대상 event를 판정하고, in-flight reload promise를
공유해 HTTP mutation reload와 WebSocket event reload가 같은 tick에 겹쳐도 1회만 요청한다.

검증은 WSL ext4 미러와 Windows Playwright runner에서 수행했다. api-client/web/mobile typecheck,
Web lint, Web build, `tripRealtimeClient.test.ts` Vitest 8건이 통과했다. Windows Playwright는 WSL
Next dev server를 대상으로 `trip-detail.e2e.ts` 3건(기본 렌더, 4403 권한 상실, 4429 backoff)을
통과했다.

다음 작업은 T-235 Optimistic lock / conflict dialog다.

## 2026-06-27 (codex) — T-233 리뷰 코멘트 반영 / legal-ops Task 보강

PR #264 리뷰 코멘트를 반영해 Sprint 5/6 상세 계획을 보강했다. Sprint 5에는 review gap
crosswalk(T-256), email deliverability/provider tracking preflight(T-257), Sprint 6 legal/ops
prep gate(T-258)를 추가하고 release candidate gate를 T-259로 조정했다.

Sprint 6에는 PIPA incident console, retention 실행/dashboard, email deliverability/suppression,
DSR intake, content moderation, RBAC grant/revoke, user lifecycle admin action, rate-limit/abuse
surface, security threat model/penetration pass, mobile v1.0 scope gate, AI companion v1.0 scope gate,
cross-track #238/#264 gap closure를 T-275~T-286으로 추가했다. `apps/mobile`은 v1.0 Web/API/Admin
출시 필수 범위에서 제외하고 Sprint M-1 별도 gate로 관리하며, user-facing AI companion은 v1.0에
포함하지 않는다고 명시했다.

PR #264 merge 후 T-234를 완료했다. 다음은 T-235 Optimistic lock / conflict dialog다.

## 2026-06-27 (codex) — T-233 Sprint 5/6 상세 Task 계획

`docs/execplan/sprint5-v020-release-plan.md`를 새로 작성해 Sprint 5 `v0.2.0` 잔여 작업을
T-234~T-259로 쪼갰다. WebSocket 후속, app-owned ETL job, request timeline/log stream,
provider sync 계약, feature detail, app integrity, backup/restore, Grafana, Admin live e2e,
사용자/Admin 지도뷰 marker palette·색상 parity, release gate를 포함한다. API 테스트 케이스와
mock/live UI e2e 카탈로그도 함께 정리했다.

Sprint 6 `v1.0.0` 후속 초안은 T-260~T-286으로 넣었다. OR-Tools 스마트 정렬, category mapping
override, Admin notice plan, MCP 운영 실증, backup hot-swap, geofencing, LBS/법무, 성능/보안,
Odroid+N150 병행 운영, AI companion 분리, v1.0 live gate와 release가 포함된다. ARM image와
GHCR 배포는 제외하고 노드 로컬 checkout/build/smoke 기준으로 정리했다.

리뷰 반영 후 PR merge를 진행하고 T-234부터 시작한다.

## 2026-06-27 (codex) — T-232 Trip WebSocket frontend client / presence 첫 연결

Trip 상세 사용자 화면에 Sprint 5 WebSocket 첫 수직 슬라이스를 연결했다. `@pinvi/api-client`는
`TripRealtimeClient`와 `tripWebSocketUrl`을 export하며, heartbeat, `ping`→`pong`, exponential
backoff reconnect, 테스트용 WebSocket constructor 주입을 지원한다. `TripDetail`은
`WS /ws/trips/{trip_id}`에 접속해 presence summary를 표시하고, POI/day/trip domain event를 짧게
debounce한 뒤 상세 데이터를 reload한다.

검증은 로컬 WSL ext4 미러에서 수행했다. `npm -w @pinvi/api-client run typecheck`,
`npm -w @pinvi/web run typecheck`, `npm -w @pinvi/web run test -- tripRealtimeClient.test.ts`,
`npm -w @pinvi/web run lint`, `npm -w @pinvi/mobile run typecheck`가 통과했다. 다음
WebSocket 후속은 TanStack Query invalidation, 공유 presence store, 401 close token refresh,
conflict dialog 구현이다.

## 2026-06-27 (codex) — T-231 v0.2.0 후보 범위 정리

`Unreleased`에 쌓인 post-v0.1.0 Admin/운영 보강을 Sprint 5 / `v0.2.0` 후보 범위로 정리했다.
이미 main에 들어온 것은 Admin 운영 화면, ETL/provider sync read view, Grafana prod URL,
dashboard/system 운영 지표, dedup/integrity action 일부, 파일/아바타/quota/operation 기능이다.

남은 `v0.2.0` 후보 gate는 WebSocket 협업, Pinvi `app` schema 소유 ETL 추가 job,
Loki/request timeline, backup/restore 1차 스테이징 훈련, release notes로 분리했다.
`CHANGELOG.md`의 `Unreleased` 제목을 `v0.2.0` 후보로 바꾸고, Sprint 5 문서와 tasks를 같은 기준으로
맞췄다. sidebar 설명도 기본 expanded + 선택적 compact icon-only 기준으로 정정했다.

## 2026-06-27 (codex) — T-230 v0.1.0 릴리즈 상태 정합화

`v0.1.0` tag와 GitHub Release가 이미 존재함을 확인했다. Release는 2026-06-13에 게시됐고,
tag는 `2f8da02345581fd3065e9d818352bc187f65b3a9`를 가리킨다. 현재 main
`d35f49e1faafa61380d9c2c0e2d6a1cb36d29108`은 post-v0.1.0 변경이므로 같은 tag를 다시 만들지
않는다.

`CHANGELOG.md`, `docs/tasks.md`, `docs/sprints/README.md`, `docs/sprints/SPRINT-4.md`,
`AGENTS.md`, `CLAUDE.md`를 실제 상태에 맞춰 정리했다. `Unreleased` 절은 v0.1.0 이후 변경으로
남기고, 다음 제품 작업은 v0.2.0 범위 정리로 둔다.

검증은 GitHub Release/tag 조회, main 최근 CI 조회, N150 smoke로 수행했다. 최신 N150 checkout은
`d35f49e`이며 API `/health`, DB health, Web `/admin/login`, Dagster `/server_info`,
`kor-travel-map` `/health`가 모두 200을 반환했다. Odroid 실제 smoke와 backup/restore 복구 훈련은
T-108 설명대로 Sprint 6 운영 게이트로 남긴다.

## 2026-06-27 (codex) — T-229 Admin 완료 감사 / 추적 문서 최신화

Admin 보강 프로그램의 코드 구현 상태를 다시 감사했다. 사용자 명시 요구사항 1~~14번은
T-216~~T-225, T-218, T-220~T-222, T-228로 해소됐고, T-227 integrity issue action까지 PR
merge와 N150 배포를 완료했다.

이번 Task는 기능 추가가 아니라 추적 문서 정합화다. `docs/execplan/admin-console-gap-plan.md`의
초기 placeholder/gap 표현을 현재 완료 상태로 갱신하고, 명시 요구사항별 완료 Task와 API/UI/e2e
증거를 표로 남겼다. `docs/tasks.md`에서는 Admin 후속 항목을 T-207~T-229 완료 상태로 정리하고,
T-216/T-228 sidebar 표현을 기본 expanded + 선택적 compact icon-only 토글로 통일했다.

검증은 문서 diff 중심으로 수행했다. 후속 T-230에서 기존 `v0.1.0` tag/Release 존재를 확인하고
릴리즈 상태 문서를 실제 상태로 정리했다.

## 2026-06-27 (codex) — T-227 Integrity issue status mutation

`kor-travel-map` 최신 main을 확인한 결과 `/v1/ops/consistency/*`는 read-only지만, 상태 조치
계약은 이미 `PATCH /v1/admin/issues/{issue_id}`로 제공되고 있었다. 따라서 upstream 신규 PR 없이
Pinvi가 기존 admin issue 계약의 `resolve` / `ignore` / `reopen`만 relay하도록 구현했다.

Pinvi API는 `POST /admin/integrity/issues/{issue_id}/action`을 추가했다. admin 전용 endpoint가
`access_reason`과 optional `kor_travel_map_reason`을 검증하고, upstream 성공 후
`integrity_issue.action` audit을 기록한다. Web `/admin/integrity`는 issue table에 해결/무시/재오픈
버튼과 reason dialog, 성공 notice, 목록 invalidate/refetch를 제공한다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. WSL에서 admin client unit
21건, admin dedup/integrity/debug integration 7건, ruff, mypy, Web/type package typecheck, 표준
Web lint가 통과했다. Windows Playwright는 WSL Next server(12805)를 대상으로
`admin-dedup-integrity-debug.e2e.ts --grep "정합성 페이지"` 1건이 통과했다.

후속: PR #259를 merge했고 N150 배포와 API/Web/Dagster/upstream smoke를 완료했다.

## 2026-06-27 (codex) — T-228 Admin sidebar 확장/축소 토글 정정

사용자 정정에 맞춰 Admin 좌측 메뉴를 아이콘 전용으로 고정하지 않고, 기본 expanded 상태에서
아이콘과 메뉴 라벨을 함께 표시하도록 되돌렸다. 데스크톱에서는 sidebar toggle button으로 compact
icon-only 상태와 expanded 상태를 전환할 수 있고, 선호 상태는 browser localStorage에 저장한다.

기존 active route 판정과 `admin-nav-*` test id는 유지했다. `/admin/trips/{trip_id}` 상세 e2e에는
sidebar 기본 expanded, toggle 후 collapsed, 다시 expanded 상태를 확인하는 assertion을 추가했다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. WSL에서 Web typecheck와 lint가
통과했고, Windows Playwright는 WSL dev server를 대상으로 `admin-trips.e2e.ts`의 여행 상세 케이스
1건이 통과했다.

후속: PR merge와 N150 배포를 완료했다. 이후 T-229 완료 감사로 추적 문서를 정리했다.

## 2026-06-27 (codex) — T-215 Admin live e2e 확장 + N150 묶음 게이트

Admin live Playwright gate를 최신 구현 상태에 맞게 보강하고 N150에서 묶음 검증을 완료했다.
전체 catalog는 6176건이며, 실제 UI matrix 6173건과 로그인 검증 2건, catalog sanity 1건으로
구성된다. 이번 gate는 운영 부하를 낮추기 위해 worker 1개와 throttle을 유지하고,
`PINVI_ADMIN_LIVE_CASE_LIMIT=2000`으로 로그인 2건 + catalog 1건 + matrix 2000건, 총 2003건을
실행해 모두 통과했다(3.1h).

테스트 하네스는 운영 환경에서 드러난 세 가지 정책을 반영했다. `provider-sync`, `integrity`,
`debug/logs`처럼 한 route에 여러 AdminTable이 있는 화면은 첫 `admin-table-scroll`을 ready 기준으로
삼는다. `/admin/system`은 AdminTable route가 아니라 `admin-system-containers` ready marker로
검증하고 정렬 matrix에서 제외한다. 긴 run 도중 admin 세션이 만료되면 5분 기본 auth refresh와
route/navigation 직후 재로그인 복귀로 원래 route를 다시 검증한다.

검증은 Windows Playwright runner와 WSL ext4 미러에서 수행했다. N150 실행 전후 smoke에서 API
`/health`, `/health/db`, Web `/admin/login`, Dagster, upstream `kor-travel-map` health, Pinvi
컨테이너 healthy 상태를 확인했다. Windows에서 `npm run test:e2e:admin-live:list`는
`6176 tests in 1 file`을 반환했다. WSL ext4 미러에서 Web Prettier check, Web typecheck,
Web lint가 통과했다.

다음: T-215 PR을 만들고 merge한 뒤 N150에 한 번 더 배포한다. 그 후 v0.1.0 릴리즈 정리로
진행한다. T-227 integrity issue status/fix mutation은 upstream `kor-travel-map` mutation 계약이
추가될 때까지 보류한다.

## 2026-06-27 (codex) — T-222 System view Docker / 의존 API 상태

Admin 시스템 운영 화면을 추가했다. Pinvi API는 기존 `/admin/system/summary`를 유지하고,
신규 `GET /admin/system/detail`에서 의존 API health와 Docker collector 상태, container 목록을
함께 반환한다. Docker container 응답은 `container_id`, `name`, `image`, `state`, `status`,
`health`, compose project/service만 포함하고 raw Docker labels/env, 운영 도메인, secret은 노출하지
않는다.

Docker socket은 compose에 기본 mount하지 않는다. `PINVI_DOCKER_SOCKET_PATH`가 존재하지 않거나
권한이 없으면 `/admin/system/detail`은 실패하지 않고 `docker.status=unknown|down`과 빈
`containers`로 강등한다. 운영에서 실제 container 수집을 켜려면 별도 안전 검토 후 host-local
override로 socket 접근을 부여해야 한다.

Web `/admin/system`은 의존 API 상태 카드와 Docker collector 상태, container table을 표시한다.
Admin sidebar의 시스템 운영 그룹에 새 메뉴를 추가했고, live matrix route 목록에도 포함했다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. API ruff format/check,
앱 코드 mypy, `test_admin_system_summary_api.py` 3건, Web Prettier check, typecheck, lint,
Vitest 27건, Web production build가 통과했다. Playwright는 Windows에서 실행했고, WSL Next
서버(12805)를 띄워 `admin-priority3.e2e.ts` 시스템 화면 케이스 1건이 통과했다.

다음: T-222 PR을 만들고 merge한 뒤 T-215 Admin live e2e 확장 + N150 묶음 게이트로 진행한다.

## 2026-06-27 (codex) — T-221 Dashboard 운영 현황 그래프 / 부하 / 용량

Admin `/admin` 대시보드의 운영 현황을 실제 지표 기반으로 확장했다. Pinvi API
`GET /admin/stats/overview`는 생성 시각, API 실패율, API latency P95, 최근 24시간 hourly
series, 서버 load average, 첨부 저장소 사용량, 전역/사용자 quota, 백업 경로 기준 디스크 사용량을
반환한다. 응답에는 raw 운영 경로, 운영 도메인, secret을 넣지 않는다.

Web 대시보드는 기존 system status와 통계 카드 위에 API 호출/실패, 가입/여행 생성 막대 그래프,
서버 부하, 디스크 사용률, 첨부 저장소 사용량/한도 요약을 표시한다. Docker/container 상세 상태는
T-222 System view에서 별도 화면으로 다룬다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. API ruff check,
앱 코드 mypy, `test_admin_priority3_api.py` 3건, Web Prettier check, typecheck, lint, Vitest 27건,
Web production build가 통과했다. 테스트 파일까지 포함한 mypy는 기존 fixture 인자 타입 미기재
패턴에서 실패해 앱 코드 대상으로 범위를 좁혀 확인했다. Playwright는 Windows에서 실행했고,
WSL Next 서버(12805)를 띄워 `admin-priority3.e2e.ts` 대시보드 케이스 1건이 통과했다.

다음: T-221 PR을 만들고 merge한 뒤 T-222 System view Docker / 의존 API 상태로 진행한다.

## 2026-06-27 (codex) — T-218 prod Grafana 주소 반영

Admin `/admin/grafana`의 prod public URL 주입 경로를 정리했다. Web Docker build/runtime stage가
`NEXT_PUBLIC_GRAFANA_URL`, `NEXT_PUBLIC_GRAFANA_DASHBOARD_PATH`를 받도록 했고,
`infra/docker-compose.app.yml`의 app-web build args도 같은 값을 전달한다. Grafana 컨테이너는
`GF_SERVER_ROOT_URL`을 `NEXT_PUBLIC_GRAFANA_URL`과 맞춰 reverse proxy 뒤 embed/redirect origin이
같아지도록 했다.

실제 운영 도메인은 tracked 파일에 넣지 않았다. `infra/.env.prod.example`과 runbook에는
`grafana.example.com` placeholder만 추가했고, 실제 값은 gitignore된 `infra/.env.prod`에서만
다루도록 문서화했다. `/admin/grafana` URL 조합 로직은 `apps/web/lib/admin/grafana.ts`로 분리하고
prod origin/path 조합과 fallback 단위 테스트를 추가했다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. Web Vitest 27건,
Web typecheck, Web lint, Web production build, compose config parse, Prettier check가 통과했다.
Playwright는 Windows에서 실행했고, WSL Next 서버(12805)를 띄워 `admin-grafana.e2e.ts` 1건과
admin-live catalog assertion 1건이 통과했다. PR merge 후 N150에 배포해 API/Web/Dagster/Grafana
smoke를 완료했다.

후속: T-218 PR은 merge됐고, T-221 Dashboard 운영 현황 그래프/부하/용량 상세보기를 완료했다.

## 2026-06-27 (codex) — T-214 Seed / reset dev-only 안전장치

Admin `/admin/seed`와 `/admin/reset`을 placeholder에서 dev/staging 전용 dry-run 화면으로 교체했다.
Pinvi API는 `GET /admin/seed/scenarios`, `POST /admin/seed/scenarios/{scenario_key}`,
`GET /admin/reset/status`, `POST /admin/reset`를 제공한다. production에서는 router include를 하지 않고,
endpoint guard도 404를 반환한다.

실제 DB reset/seed 실행은 노출하지 않았다. dev/staging route는 `dry_run=true`만 지원하고,
`false`는 `422 DRY_RUN_ONLY`로 거절한다. seed는 scenario별 `RUN <scenario_key>`, reset은 `RESET`
확인 문구와 `access_reason`을 요구한다. 성공한 dry-run은 `dev_seed.dry_run` 또는
`dev_reset.dry_run` audit을 남긴다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. API ruff format check,
ruff check, mypy, `test_admin_seed_reset_api.py` 4건, schemas/api-client typecheck, Web typecheck,
Web lint, schemas Vitest, Web production build가 통과했다. Playwright는 Windows에서 실행했고,
WSL Next 서버(12805)를 띄워 `admin-seed-reset.e2e.ts` 3건과 admin-live catalog assertion 1건이
통과했다. N150 live는 T-215 묶음 게이트에서 수행한다.

다음: T-214 PR을 만들고 merge한 뒤 T-218 prod Grafana 주소 반영으로 진행한다.

## 2026-06-27 (codex) — T-213 Category mapping 운영 뷰

Category mapping source of truth를 `kor-travel-map` `/v1/categories`로 결정했다. Pinvi는 category
taxonomy/`maki_icon`을 자체 DB에 저장하지 않고, 16색 마커 팔레트 fallback과 drift만 운영 화면에서
확인한다.

Pinvi API는 `GET /admin/category-mappings`를 추가했다. `include_counts`, `active_only`를 upstream에
전달하고, `q`는 code/label/path/tier/icon 로컬 필터로 적용한다. 응답은
`source_of_truth`, `mode=read_only`, active/inactive/filtered count, `db_feature_total`,
category item의 tier/db count 필드를 포함한다.

Web `/admin/category-mapping`은 placeholder에서 실제 table route로 바뀌었다. summary, 검색,
active/count filter, marker swatch preview, fallback/icon drift 표시, JSON export 초안을 제공한다.
PUT/import와 Pinvi-owned override table은 별도 ADR/migration이 필요한 후속으로 남겼다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. API ruff format check,
mypy, `test_admin_category_mappings_api.py` 2건, schemas/api-client/web typecheck, Web lint,
schemas Vitest, Web production build가 통과했다. Playwright는 Windows에서 실행했고, WSL Next
서버(12805)를 띄워 `admin-category-mapping.e2e.ts` 1건과 admin-live catalog assertion 1건이
통과했다. N150 live는 T-215 묶음 게이트에서 수행한다.

다음: T-213 PR을 만들고 merge한 뒤 T-214 Seed / reset dev-only 안전장치와 운영 비활성화로
진행한다.

## 2026-06-27 (codex) — T-226 Dedup verdict mutation

Admin `/admin/dedup-review` detail panel에서 pending dedup 후보를 직접 판정할 수 있게 했다.
Pinvi API는 `POST /admin/dedup-review/{review_id}/verdict`를 제공하고, `kor-travel-map`
`PATCH /v1/admin/dedup-reviews/{review_id}`로 relay한다. 요청은 `decision`, `access_reason`,
선택 `kor_travel_map_reason`, `decision=merged`일 때 필수 `master_feature_id`를 검증한다.
성공 시 `dedup_review.decide` audit을 같은 transaction에서 남기고, `X-Request-Id` UUID를 보존한다.

`kor-travel-map` 최신 OpenAPI를 확인했을 때 consistency issue/report 경로는 GET-only라,
integrity status/fix mutation은 Pinvi 단독 상태로 만들지 않고 T-227로 분리했다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. API ruff format check,
mypy, focused pytest 26건, schemas/api-client/web typecheck, Web lint, schemas Vitest,
Web production build가 통과했다. Playwright는 Windows에서 실행했고, WSL Next 서버(12805)를 띄워
`admin-dedup-integrity-debug.e2e.ts` 3건과 admin-live catalog assertion 1건이 통과했다.
N150 live는 기능 묶음 게이트(T-215)에서 수행한다.

후속: T-226 PR은 merge됐고, T-213에서 category mapping 운영 뷰를 진행했다. T-227은 upstream
integrity mutation 계약이 추가되면 착수한다.

## 2026-06-27 (codex) — T-212 Dedup review / integrity / debug logs 운영 화면

Admin `/admin/dedup-review`, `/admin/integrity`, `/admin/debug/logs`를 placeholder에서 실제
read-only 운영 조회 화면으로 교체했다. Pinvi API는 `GET /admin/dedup-review`,
`GET /admin/integrity/issues`, `GET /admin/integrity/reports`,
`GET /admin/debug/logs/system`, `GET /admin/debug/logs/api-calls`를 제공하고,
`kor-travel-map` `/v1/admin/dedup-reviews`, `/v1/ops/consistency/*`,
`/v1/ops/system-logs`, `/v1/ops/api-call-logs`를 서비스 토큰으로 proxy한다.

Web은 dedup 후보 status/search/min score 필터와 feature A/B detail panel, 정합성 issue/report
필터 table, sanitized system/API log 필터 table을 제공한다. provider sync와 새 ops route의 upstream
error mapping은 공통 helper로 합쳤다. dedup verdict와 integrity status/fix mutation은
reason/audit/idempotency/kill-switch 기준이 필요해 T-226으로 분리했다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. API ruff, mypy,
admin ops focused pytest 28건, schemas/api-client/web typecheck, Web lint, schemas Vitest,
Web production build가 통과했다. Playwright는 Windows에서 실행했고, WSL Next 서버(12805)를 띄워
`admin-dedup-integrity-debug.e2e.ts` 3건과 admin-live catalog assertion 1건이 통과했다.
N150 live는 기능 묶음 게이트(T-215)에서 수행한다.

후속: T-212 PR은 merge됐고, T-226에서 dedup verdict mutation을 완료했다.

## 2026-06-27 (codex) — T-220 ETL / provider sync / Dagster 운영 화면

Admin `/admin/etl`과 `/admin/provider-sync`를 placeholder에서 실제 운영 조회 화면으로 교체했다.
Pinvi API는 `GET /admin/etl/summary`, `GET /admin/provider-sync`,
`GET /admin/provider-sync/import-jobs`를 제공한다. Pinvi app-owned ETL registry는 현재 실제 Dagster
정의에 맞춰 `pinvi_kasi_special_days`, `kasi_special_days_job`,
`kasi_poi_rise_set_job`, `kasi_special_days_schedule`을 노출하고, feature/provider ETL 상태는
`kor-travel-map` `/v1/ops/dagster/summary`, `/v1/ops/metrics`, `/v1/ops/providers`,
`/v1/ops/import-jobs`를 proxy한다.

Web `/admin/etl`은 Pinvi Dagster 상태, asset/job/schedule 목록, `kor-travel-map` Dagster counts,
recent runs, provider import job status filter/table을 표시한다. Web `/admin/provider-sync`는
provider/dataset key 검색과 import job status filter/table을 제공한다. upstream 일부 장애는
ETL summary 전체를 실패시키지 않고 `kor_travel_map.status=degraded|down`과 `errors[]`로 강등한다.
run-now/cancel mutation은 reason/audit/idempotency/kill-switch 기준이 필요해 후속 Task로 유지했다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. API `ruff check`, mypy,
admin ops focused pytest 22건, schemas/api-client/web typecheck, Web lint, schemas Vitest,
Web production build가 통과했다. Playwright는 Windows에서 실행했고, WSL Next 서버(12805)를 띄워
`admin-etl-provider-sync.e2e.ts` 2건과 admin-live catalog assertion 1건이 통과했다.
N150 live는 기능 묶음 게이트(T-215)에서 수행한다.

다음: T-220 PR을 만들고 merge한 뒤 T-212 Dedup review / integrity / debug logs 운영 화면으로
진행한다.

## 2026-06-27 (codex) — T-210 Pinvi feature request / upstream change request 운영 통합

Admin `/admin/features/change-requests`를 placeholder에서 실제 운영 화면으로 교체했다. Pinvi API는
`kor-travel-map` `GET /v1/admin/features/change-requests`와 `POST .../{request_id}/approve|reject`
를 proxy하고, mutation 성공 후 `feature_change_request.approve|reject` audit을 남긴다.
상태 충돌 409는 `INVALID_STATE`로 보존하고, `LOCK_BUSY` 계열 409만 retry/rate-limit로 다룬다.

Web은 변경 요청 큐를 상태/액션/검색 필터, table, detail payload inspector, reason 입력,
approve/reject action으로 운영할 수 있게 했다. mutation은 optimistic update를 적용하고 실패 시
이전 list 상태로 rollback한다. 기존 `/admin/feature-requests` 화면은 upstream `request_id`가
저장된 제안에서 변경 요청 큐로 이동하는 링크를 제공한다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. API `ruff`, mypy,
admin client/feature/feature-request focused pytest 28건, schemas/api-client/web typecheck,
Web lint, Web production build가 통과했다. Playwright는 Windows에서 실행했고, WSL Next 서버
(12805)를 띄워 `admin-feature-change-requests.e2e.ts` + `admin-feature-requests.e2e.ts` 5건이
통과했다. N150 live API/UI/e2e는 사용자 지시에 따라 기능 묶음이 더 모인 뒤 T-215 게이트에서
진행한다.

다음: T-210 PR을 만들고 merge한 뒤 T-220(`/admin/etl` + provider sync + Dagster 운영 화면)에
진입한다.

## 2026-06-27 (codex) — T-225 여행계획/날짜/POI 복사·이동·삭제 오케스트레이션

Admin이 여행계획, 날짜, POI를 복사·이동·삭제할 수 있는 운영 작업을 추가했다.
`/admin/trips/{trip_id}/operation-impact`, `/copy`, `/move`, `DELETE /admin/trips/{trip_id}`,
날짜 단위 `/admin/trips/{trip_id}/days/{day_index}/*`, POI 단위 `/admin/pois/{poi_id}/*`
operation endpoint가 추가됐고, 모든 mutation은 `access_reason`을 감사 로그에 남긴다.

여행계획 copy는 기존 사용자 복사 흐름을 commit 옵션으로 재사용하되 admin audit과 같은
transaction에 묶었다. 날짜/POI 이동은 대상 여행/day를 선택해 하위 POI, 첨부, 댓글을 move 또는
delete 정책으로 처리한다. 현 FK 구조상 day/POI/첨부 orphan은 허용하지 않고, impact API와 Web
dialog가 `allowed=false`와 사유를 표시한다.

Web `/admin/trips/{trip_id}`와 `/admin/pois/{poi_id}` 상세에 운영 작업 dialog를 추가했다. dialog는
대상 여행 검색, 대상 day 입력, 하위 항목 정책, 영향도 요약, reason 입력, 실행 결과, audit refresh를
포함한다. 공유 Zod schema와 `@pinvi/api-client` operation 함수도 추가했다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. API ruff, mypy,
`test_admin_trips_api.py` + `test_admin_pois_api.py` 18건, schemas/api-client/web typecheck,
Web lint, Web production build가 통과했다. Playwright는 Windows에서 실행했고, WSL Next 서버
(12805)를 재사용해 `admin-trips.e2e.ts` + `admin-pois.e2e.ts` 8건이 통과했다.

다음: PR을 만들고 merge한 뒤 T-210(Pinvi feature request와 upstream change request 운영 통합)에
복귀한다. T-210 WIP stash는 `wip-t210-change-requests-before-admin-addendum` 이름으로 보존되어
있다.

## 2026-06-27 (codex) — T-224 여행/날짜/POI 파일 업로드와 용량 정책

여행계획, 날짜, POI에 파일 첨부 metadata를 등록/조회/삭제할 수 있게 했다. 파일 본문은 기존
RustFS presigned PUT 흐름을 쓰고, DB에는 `app.curated_plan_attachments` metadata만 저장한다.
T-224에서 `trip_day_index`를 추가해 day target을 표현하고, 파일 용량 정책은
`app.storage_settings` 전역값과 `app.users` 사용자별 override를 함께 사용한다.

API는 `/trips/{trip_id}/days/{day_index}/attachments*`, `/trips/{trip_id}/files`,
`/users/me/files`, `/admin/files`, `/admin/settings/files`, `/admin/users/{user_id}/file-quota`를
추가했다. quota는 upload-url 발급 시 개별 파일 크기를 조기 차단하고, metadata 등록 시
개별 파일/여행계획 총량/사용자 총량을 DB attachment metadata 기준으로 검사한다. Admin 변경은
`settings.files_update`, `user.file_quota_update`, `attachment.delete` audit으로 남긴다.

Web은 사용자 `/files` 파일함, Admin `/admin/files` 파일 관리, Admin 사용자 상세의 파일 quota
override, Trip detail의 day/POI 첨부 패널을 추가했다. `/admin/trips/{trip_id}` 상세에도 해당 여행의
파일 목록과 다운로드 동선을 붙였다. 삭제는 metadata soft delete이며 RustFS orphan cleanup/reconcile은
후속 후보로 남아 있다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. API `ruff`, mypy,
관련 integration 27건, schemas/api-client/web typecheck, Web lint, Web production build가 통과했다.
Playwright는 Windows에서 실행했고, WSL Next 서버(12805)를 재사용해 신규 `admin-files.e2e.ts` /
`my-files.e2e.ts` 2건과 기존 admin/trip 관련 8건이 통과했다.

다음: PR을 만들고 merge한 뒤 T-225(여행계획/날짜/POI 복사·이동·삭제 오케스트레이션)에 진입한다.
T-210 WIP stash는 `wip-t210-change-requests-before-admin-addendum` 이름으로 보존되어 있다.

## 2026-06-27 (codex) — T-223 사용자 아바타 / RustFS 이미지 관리

사용자와 Admin이 RustFS 기반 아바타 이미지를 볼 수 있고 업로드/교체/삭제할 수 있게 했다.
`app.users`에는 `avatar_bucket`, `avatar_storage_key`, MIME, byte size, 갱신 시각을 추가했고,
`app.storage_settings` 단일 행으로 전역 아바타 최대 업로드 크기(기본 2MiB)를 관리한다.

API는 `/users/me/avatar/upload-url`, `PUT/DELETE /users/me/avatar`,
`GET /users/me/avatar/download-url`을 제공한다. Admin은 `/admin/users/{user_id}/avatar/*`로
대상 사용자 아바타를 관리하고, `/admin/settings/avatar`에서 전역 크기 제한을 조회/변경한다.
Admin 변경은 `user.avatar_replace`, `user.avatar_delete`, `settings.avatar_update` audit으로 기록한다.

Web `/profile`에는 아바타 섹션을 추가했고, `/admin/users/{user_id}`에는 사용자 아바타 관리와
전역 제한 설정을 추가했다. presigned PUT은 기존 RustFS 흐름을 재사용하되, 아바타 endpoint는
image MIME과 전역 크기 제한을 별도로 강제한다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. API `ruff`, mypy,
storage unit 9건, avatar/admin focused integration 7건, schemas/api-client/web typecheck,
Web lint, Web production build가 통과했다. Windows Playwright는 WSL Next 서버(12805)를 재사용해
`admin-users.e2e.ts` + `profile-avatar.e2e.ts` 4건이 통과했다.

다음: PR을 만들고 merge한 뒤 T-224(여행/날짜/POI 파일 업로드와 용량 정책)에 진입한다. T-210 WIP
stash는 `wip-t210-change-requests-before-admin-addendum` 이름으로 보존되어 있다.

## 2026-06-27 (codex) — T-219 POI Admin 직접 생성

Admin POI 목록에 생성 dialog를 추가했다. 운영자는 `/admin/trips` 검색 결과에서 여행계획을
선택하고, day/sort_order, feature_id 또는 POI 이름, 좌표/주소, 마커 override, 예정 시각,
메모, 예산/실사용 금액, URL, 작업 사유를 입력해 POI를 직접 만들 수 있다. UI는 이름/좌표/주소를
`feature_snapshot`으로 조립하고, 생성 성공 시 `/admin/pois/{poi_id}` 상세 화면으로 이동한다.

백엔드는 `POST /admin/pois`를 추가했다. admin 전용이며 삭제된 trip에는 생성하지 않는다.
없는 `trip_day`는 사용자 POI 생성 흐름과 동일하게 자동 생성하고, KASI rise/set 초기 row도 생성한다.
snapshot에 지역 코드가 있고 trip primary region이 비어 있으면 `poi_snapshot` source로 보정한다.
`poi.create` audit은 POI row와 같은 transaction에 기록하며, audit 실패 시 POI 생성도 rollback된다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. API focused pytest 8건,
API ruff, focused mypy, schemas/api-client/web typecheck, Web lint, Web production build가 통과했다.
Web mock e2e는 WSL Next 서버(12805)를 Windows Playwright runner가 재사용하는 방식으로
`admin-pois.e2e.ts` 3건 모두 통과했다.

다음: PR을 만들고 merge한 뒤 T-223(사용자 아바타/RustFS 이미지 관리)에 진입한다. T-210 WIP
stash는 `wip-t210-change-requests-before-admin-addendum` 이름으로 보존되어 있다.

## 2026-06-27 (codex) — T-217 Trip Admin 직접 생성

Admin 여행 목록에 생성 dialog를 추가했다. 운영자는 `/admin/users` 검색 결과에서 owner를
마스킹 이메일/닉네임 기준으로 선택하고, 여행계획명, 날짜, 공개 범위, 상태, 지역 힌트,
행정구역 코드, 설명, 작업 사유를 입력해 여행계획을 직접 만들 수 있다. 생성 성공 시 방금 만든
`/admin/trips/{trip_id}` 상세 화면으로 이동한다.

백엔드는 `POST /admin/trips`를 추가했다. admin 전용이며 삭제/비활성 owner에는 생성하지 않는다.
`trip.create` audit은 trip row와 같은 transaction에 기록하고, owner email 원문은 응답/감사 로그에
남기지 않는다. audit append 실패 시 trip 생성도 rollback된다.

검증은 로컬 WSL ext4 미러와 Windows Playwright runner에서 수행했다. API focused pytest 7건,
API ruff, focused mypy, schemas/api-client/web typecheck, Web lint, Web production build가 통과했다.
WSL Playwright mock e2e는 Chromium 바이너리 부재로 실행 전 실패했지만, 같은 spec은 WSL Next
서버(12805)를 Windows Playwright runner가 재사용하는 방식으로 3건 모두 통과했다.

다음: PR을 만들고 merge한 뒤 T-219(POI Admin 직접 생성)에 진입한다. T-210 WIP stash는
`wip-t210-change-requests-before-admin-addendum` 이름으로 보존되어 있다.

## 2026-06-27 (codex) — T-216 Trip Admin 상세 운영성 보강

Admin 좌측 메뉴가 현재 route와 무관하게 dashboard 선택 상태로 보일 수 있는 문제를
가장 긴 href prefix active 판정으로 고쳤고, sidebar를 icon-only compact view로 줄여 본문
공간을 확보했다. 각 메뉴 아이콘은 title/aria-label/`aria-current`를 갖는다.

`/admin/trips/{trip_id}` 상세 응답에는 이제 `days`와 `pois`가 포함된다. `days`는 날짜별
`poi_count`를 제공하고, `pois`는 `trip_day_pois` attachment의 snapshot 기반 label/주소/좌표,
일정/메모/비용/URL/추가자 정보를 제공한다. Web 상세 화면은 owner/가입 동반자/POI 추가자를
`/admin/users/{user_id}`로 연결하고, 미가입 초대자는 별도 상태로 표시한다. 상세 계획 섹션에는
day/POI 목록을 추가했으며, POI row 클릭 시 지도 preview, snapshot, 상세 metadata,
`/admin/pois/{poi_id}` 링크를 포함한 dialog를 띄운다.

추가 요청 12~14번은 범위가 커서 T-223(사용자 아바타/RustFS 이미지 관리), T-224(여행/날짜/POI
파일 업로드와 용량 정책), T-225(여행계획/날짜/POI 복사·이동·삭제 오케스트레이션)로 분리해
`docs/execplan/admin-console-gap-plan.md`와 `docs/tasks.md`에 추가했다.

검증은 로컬 WSL ext4 미러에서 수행했다. API focused pytest 4건, API ruff, focused mypy,
schemas/api-client/web typecheck, Web lint, Web production build가 통과했다. local Playwright
mock e2e는 WSL Chromium 바이너리 부재로 실행 전 실패했으며, 추가 e2e는 CI 또는 T-215 N150
묶음 게이트에서 확인한다.

T-216은 PR #242로 merge 완료했다. T-210 WIP stash는
`wip-t210-change-requests-before-admin-addendum` 이름으로 보존되어 있으며, T-223~T-225 이후
또는 우선순위 재조정 시 복원한다.

## 2026-06-27 (codex) — T-209 Admin Features read proxy / 화면 구현

`kor-travel-map` Admin 최신 계약을 확인해 Pinvi `/admin/features` read-only proxy와 Web 화면을
구현했다. upstream 계약은 `GET /v1/admin/features`(`data.items[]`,
`meta.page.next_cursor`, `meta.duration_ms`)와 `GET /v1/admin/features/{feature_id}`
(`feature/sources/issues/overrides/versions/change_requests/files`)를 사용한다.

백엔드는 `KorTravelMapAdminClient.list_features()` / `get_feature_detail()`와 FastAPI
`/admin/features`, `/admin/features/{feature_id}` router를 추가했다. 이 경로는 admin/operator
전용이며 Pinvi DB의 `feature.*` table을 직접 조회하지 않는다. Web은 기존 placeholder를 검색어,
kind/status/provider/category/issue 필터, sort/order, page_size, cursor pagination, detail inspector로
교체했다. shared Zod schema, API client, query key, live matrix, mock e2e fixture도 함께 보강했다.

검증은 로컬 WSL ext4 미러에서 수행했다. API focused pytest 15건, API ruff, schemas/api-client/web
typecheck, Web lint, schemas Vitest, admin live catalog/list(5966 cases), catalog assertion, Web
production build가 통과했다. local Playwright mock e2e는 WSL Chromium 바이너리 부재로 실행 전
실패했으며, 추가한 e2e는 CI 또는 T-215 N150 묶음 게이트에서 확인한다.

다음: PR을 만들고 merge한 뒤 T-210에서 Pinvi feature request와 upstream change request 운영 화면을
연결한다.

## 2026-06-27 (codex) — T-208 Admin IA / 상태판 보강

Admin 구현 프로그램의 첫 코드 Task인 T-208을 완료했다. sidebar를 Pinvi 운영 / 지도 데이터 /
시스템 운영 그룹으로 재정렬하고, `kor-travel-map` Admin 참고 영역인 변경 요청, dedup review,
provider sync, integrity, debug logs route를 placeholder로 추가했다. placeholder는 더 이상 단순
skeleton이 아니라 기능 gap, Task ID, 구현 범위를 표시한다.

백엔드에는 read-only `/admin/system/summary`를 추가했다. 이 endpoint는 admin/operator만
조회 가능하며 Pinvi API, DB, Web, Dagster, `kor-travel-map` API, RustFS 상태를 `ok/degraded/down/unknown`
카드 데이터로 반환한다. 응답에는 raw URL, 운영 도메인, secret을 넣지 않는다. Web 대시보드는 기존
통계 카드 위에 이 상태 보드를 표시하고, live matrix는 새 route와 대시보드 상태 카드를 검사하도록
확장했다.

검증은 로컬 WSL ext4 미러에서 수행했다. API focused pytest 9건, API ruff, schemas/api-client/web
typecheck, Web lint, admin live catalog/list, schemas Vitest, Web production build가 통과했다. N150 live
browser 실행은 사용자 지시에 따라 여러 기능이 더 모인 뒤 T-215 묶음 게이트에서 진행한다.

다음: PR을 만들고 merge한 뒤 T-209(`kor-travel-map` Admin proxy foundation + `/admin/features` 실제 화면)에
진입한다.

## 2026-06-27 (codex) — Admin 계획 리뷰 차단 이슈 반영

다른 에이전트 리뷰에서 Admin 계획 PR의 차단 이슈 2건이 확인됐다. 공개 추적 문서에 남아 있던
N150 bootstrap admin 이메일/비밀번호 조합 표현을 익명화하고, seed/reset production 정책은
`disabled 응답` 선택지를 제거해 router 미등록/404로 고정한다. 보완 권고도 반영해 dedup route는
기존 SPEC/API의 `/admin/dedup-review` 단수로 맞추고, T-209/T-211/T-212의 최신
`kor-travel-map` OpenAPI 확인 게이트와 mutation reason/audit/idempotency/kill-switch 기준을
계획에 추가했다.

다음: 이 리뷰 반영 PR을 merge한 뒤 T-208(Admin IA / 메뉴 / 대시보드 상태판 보강) 구현에
진입한다.

## 2026-06-27 (codex) — Admin 기능 보강 계획 PR

Admin 콘솔은 메뉴만 있고 기능이 비어 있는 route가 많아, 구현을 더 진행하기 전에
`docs/execplan/admin-console-gap-plan.md`로 상세 실행 계획을 먼저 정리했다. `kor-travel-map`
Admin의 feature, change request, dedup, provider sync, integrity, debug/log 화면을 참고하되,
Pinvi가 `feature` / `provider_sync` schema를 직접 소유하지 않는 책임 경계를 계획에 명시했다.

다음 순서는 이 계획 PR을 merge하고, 다른 에이전트 리뷰를 받은 뒤 T-208부터 Task 단위 PR로
진행한다. 단위 기능 테스트는 로컬 WSL ext4 미러에서 수행하고, N150은 여러 기능이 모인 뒤
묶음 live API/UI/e2e 게이트로 사용한다.

## 2026-06-27 (codex) — N150 bootstrap admin 복구

N150 운영 DB에 bootstrap 대상 계정과 admin role 사용자가 없어 Admin 로그인이 실패했다.
현재 N150에는 local-only 운영 런북의 임시 credential로 복구 검증을 완료했다.

재발 방지를 위해 API startup bootstrap admin 서비스를 추가했다. `PINVI_BOOTSTRAP_ADMIN_PASSWORD`가
설정된 환경에서만 `PINVI_BOOTSTRAP_ADMIN_EMAIL` 계정을 생성/복구하고, password hash가 바뀌면
기존 세션을 폐기한다. 운영 compose가 해당 env를 컨테이너에 전달하도록 보강했고, admin/deploy
런북과 실패 패턴 문서에 N150 확인 절차 및 PowerShell→WSL→SSH→Docker→Python 중첩 quote 금지
규칙을 남겼다.

## 2026-06-26 (claude) — 민감 배포 노트(LOCAL) + 푸시 전 보안 감사 절차

반복 배포 실수를 민감정보 포함해 gitignore된 `docs/deploy-runbook.local.md`(LOCAL ONLY)에 상세
기록하고, remote push 전 보안 감사를 AGENTS.md에 절차화했다 — **kor-travel-concierge 패턴에 정렬**
(동일 파일명/구조 + `git diff --cached` 비밀 스캔 + 런북의 "푸시 전 추가 스캔"). 이 과정에서 직전
#235가 노드 IP를 public main(deploy.md/journal.md)에 유출한 것을 발견·redact했다. `.gitignore`에
`*.local.md`/명시 항목/`.local/` 추가, `CLAUDE.md` 동기, 런북을 각 worktree에 복사. 다음: 신규 worktree
셋업 시 이 런북 복사를 기본 절차에 포함(`docs/runbooks/codegraph-worktrees.md`).

## 2026-06-26 (claude) — Pinvi 이미지 GHCR 폐지 → 로컬 빌드 전환

사용자 지시로 Pinvi 이미지를 GHCR에서 내리고 향후 push를 중단했다. N150에서 운영 중인
`ghcr.io/digitie/pinvi-{api,web}:deploy-836a18f`를 로컬 `pinvi-*:latest-main`으로 retag하고
`~/kor-travel-docker-manager/.env`를 로컬 태그로 바꿔 GHCR 의존을 제거했다(컨테이너 재생성
없이 동일 콘텐츠 유지). `~/pinvi` 빌드 소스를 `origin/main`(836a18f)으로 동기. repo에서는
`.github/workflows/docker-images.yml`(GHCR push)을 삭제하고 `docs/runbooks/deploy.md`를 실제
`ktdctl pinvi --build` 로컬 빌드 흐름으로 재작성, `infra/.env.prod.example` 이미지 태그를
로컬로 변경했다. **남은 일**: GHCR 패키지 실제 삭제는 `gh` 토큰 scope(`delete:packages`) 부족으로
보류 — 사용자가 `gh auth refresh -s delete:packages,read:packages` 후 삭제하거나 웹 UI로 내린다.
앞으로 운영 배포는 GHCR 없이 `cd ~/pinvi && git pull` → `ktdctl pinvi --build`.

## 2026-06-26 (claude) — 미인증 로그인 시 재인증 메일 재발송

이메일 인증이 안 된 계정으로 로그인하면 가입 인증(재인증) 메일을 자동 재발송하도록 구현했다
(`docs/api/auth.md` §2.3/§3.1의 기존 계약을 채움). `resend_verification_email` 서비스(cooldown
`pinvi_email_verification_resend_cooldown_seconds` 기본 60초, 직전 미사용 signup 토큰 폐기 후 신규
24h 토큰 + 메일 enqueue)를 추가하고, 로그인이 `EmailNotVerifiedError`를 잡으면 자동 호출 +
`details.verification_email_dispatched` 노출. enumeration-safe `POST /auth/verify-email/resend` 추가.
프론트 로그인 화면에 "인증 메일 다시 보내기" 버튼 + 안내. zod/api-client 스키마 동기. WSL 게이트
(ruff/format/mypy + 통합 12 pass, web typecheck/lint/build) 통과. 다음: rate-limit를 cooldown 외에
SlowAPI 한도로도 묶을지 검토(현재는 per-user cooldown만).

## 2026-06-25 (codex) — N150 Web healthcheck 포트 보정

PR #231 merge 후 N150의 Pinvi checkout을 `3c16b75`로 fast-forward하고, docker-manager
`.env`의 API/Web image tag를 `deploy-3c16b75`로 갱신해 재빌드·재기동했다. 1차 Web build는
`esbuild` `ETXTBSY`로 실패했지만 Web 단독 재시도에서 통과했다.

운영 Web/Admin/Signup route는 `12805`에서 200으로 응답했으나 Docker healthcheck가
`localhost:3000`만 확인해 Web container가 `unhealthy`로 남는 문제가 있어,
`apps/web/Dockerfile` healthcheck가 `PINVI_WEB_PORT`, `PORT`, `12805`, `3000` 후보를
검사하도록 수정했다.

## 2026-06-25 (codex) — 로컬 env / 인증 시간 / OAuth 상태

로컬 `.env`가 legacy `TRIPMATE_*` 키만 갖고 있어 현재 앱 설정(`PINVI_*`)에 Resend와
Google OAuth 값이 반영되지 않던 상태를 정리했다. 비밀값은 출력하지 않고 legacy 값을
현재 키로 복사했고, dev URL은 ADR-047 기준 Web `12805`, API `12801`, Dagster `12802`로
보정했다. Resend API key는 현재 `PINVI_RESEND_API_KEY`로 반영됐다.

access token 기본 만료 시간은 10분으로 낮췄다. Google OAuth는 client id는 있으나
client secret이 비어 있어 현 로컬 기준 비활성 상태가 맞다. provider enabled/start 판정도
client id와 secret이 모두 있을 때만 통과하도록 API/Web/mobile 계약 문서와 테스트를 맞췄다.
Admin 접근 URL은 `http://localhost:12805/admin`이다.

## 2026-06-25 (codex) — 회원가입 이메일 발송 worker 복구

회원가입 인증 메일이 `app.email_queue`에만 쌓이고 실제 발송되지 않는 문제를 수정했다.
`process_pending_email_batch` 호출자가 없던 것이 원인이며, `email_outbox_worker_lifespan`을
추가해 FastAPI startup에서 email queue drain worker가 실행되도록 `main.py`에 연결했다.
worker 설정(`PINVI_EMAIL_OUTBOX_WORKER_ENABLED`, interval, batch size)을 추가하고,
lifespan task 시작/취소 테스트와 Resend 문서/CHANGELOG/tasks/journal을 갱신했다.
WSL ext4 미러에서 email worker focused pytest, 가입/비밀번호 재설정 관련 통합 pytest
10건, 변경 API 파일 `ruff check`, 변경 app 파일 `mypy`를 통과했다.

다음 작업은 이 변경을 기존 브랜치의 `kor-travel-map` 계약 미커밋 변경과 분리해 PR 범위를
정리하는 것이다.

## 2026-06-24 (codex) — Admin live UI e2e / N150 재배포

Admin UI live e2e 전용 Playwright config와 3233개 케이스 매트릭스를 추가했다. N150에서는
`ktdctl`로 Pinvi API/Web/Dagster를 재빌드·재기동했고, 운영 Web 번들 API URL을
운영 API 도메인으로 보정했다. live 검증 중 발견한 `/auth/login` 응답 계약, backup container
path, rate-limit, 장시간 access cookie 만료 문제를 수정했고 각 수정 단위는 커밋했다.
최종 검증은 `PINVI_ADMIN_LIVE_CASE_LIMIT=2001`, worker 1, throttle 2100ms, auth refresh 600000ms
기준 N150 live authenticated run `2004 passed`(2.8h)로 완료했다. 임시 admin/session과
Playwright 결과 디렉터리 정리도 확인했다.

다음 작업은 이 브랜치를 push하고 PR을 한 번 생성한 뒤, PR CI/리뷰 결과에 따라 v0.1.0 릴리즈
직전 smoke/tag 절차로 이어가는 것이다.

## 2026-06-25 (claude) — map/geo/concierge 최신 API 계약 동기화 (ADR-049)

`kor-travel-map`/`kor-travel-geo`/`kor-travel-concierge` origin/main 최신 계약을 점검해 Pinvi를
맞췄다. (1) map: PR #533이 public `pinvi-copy`를 폐지하고 admin `detail-snapshot`(`plan`→`content`)로
옮겨, 큐레이션 import를 `KorTravelMapAdminClient.get_curated_detail_snapshot`(admin 서비스 토큰)로
이관했다. (2) geo: `/v2/regions/within-radius`가 `radius_km`+`levels[]` 요청과 level별 그룹 응답
(`sido`/`sigungu`/`emd`, `relation` contains|overlaps, `legal_dong`→`emd`)으로 바뀌어 client/router/schema를
맞췄다(consumer 없어 라우터 표면 직접 변경). (3) concierge: 직접 통합 없이 doc-only 유지가 정답
(그쪽 contract도 PinVi 직접 연결 배제) — 부정확한 doc 표현만 정정, net-new는 Sprint 6 MCP로 보류.
ADR-049 + 계약 문서 동기화. WSL 게이트(ruff/mypy/unit 169/영향 통합 10) 통과. 다음: within-radius
`relation`을 UI에서 쓸지 판단되면 표시 규칙을 정한다.

## 2026-06-24 (codex) — Web Docker image vendor/domain workspace build 복구

운영 배포용 Docker Images workflow 수동 실행에서 API image는 push됐지만 Web image가
`npm install` 중 vendored `file:` tarball을 찾지 못해 실패했다. tarball 복사 후에는 build 단계에서
`@pinvi/domain` workspace 해석이 빠진 문제가 드러났다. install 전
`apps/web/vendor/vworld-map-web-1.0.0.tgz` / `apps/mobile/vendor/vworld-map-core-1.0.0.tgz`와
`packages/domain/package.json`을 복사하도록 보강하고, `apps/web/package.json` dependency와
`next.config.mjs` transpile 대상에도 `@pinvi/domain`을 추가한다. PR merge 후 Docker Images
workflow를 다시 실행하고 운영 노드 배포를 계속한다.

## 2026-06-24 (codex) — kor-travel-geo 신규 v2 API key 계약 대응

`kor-travel-geo` 최신 v2 REST가 공개 API `key` query를 검증하므로 Pinvi geocoding client가
모든 v2 POST(`/v2/geocode`, `/v2/reverse`, `/v2/search`, `/v2/regions/within-radius`)에
`key=<PINVI_VWORLD_API_KEY>`를 붙이도록 변경했다. 별도 `PINVI_KOR_TRAVEL_GEO_API_KEY`는
두지 않고, 같은 raw key를 `kor-travel-geo`의 `KTG_VWORLD_API_KEY`로 설정해 그쪽이
공개 API key hash 저장/검증을 소유한다(ADR-048). key 미설정 시 upstream 호출 전에
geocoding unavailable로 degrade하며, Pinvi 로그에는 key 원본이나 query 포함 URL을 남기지 않는다.

## 2026-06-23 (codex) — kor-travel-map #508 계열 prod endpoint redaction 점검

`kor-travel-map` issue #508의 공개 문서 prod endpoint redaction 문제를 Pinvi에도 대입해
tracked 파일을 점검했다. #508에 기록된 실제 운영 도메인/IP 패턴 잔여는 없었고, 같은 성격의 잔여로
`docs/journal.md`의 WSL private IP와 legacy API host literal, Grafana runbook의 실제처럼
보이는 도메인 예시를 placeholder로 치환했다. 문서 변경만이라 빌드/테스트는 생략하고
tracked 검색과 `git diff --check`로 재검증했다.

## 2026-06-22 (claude) — 지도 feature 검색 abort 전파 (kor-travel-concierge #111 유사 패턴)

kor-travel-concierge #111(BFF abort 미전파)과 비슷한 패턴을 pinvi에서 점검했다. pinvi는 BFF가
없지만 apps/web·packages에 AbortSignal 사용이 0건이라, 지도 feature 검색이 빠른 pan/재검색에서
직전 요청을 취소하지 못했다. `@pinvi/api-client` feature endpoint(`inBounds`/`search`/`nearby`)에
`signal` 옵션을 추가하고(`client.request`가 upstream fetch로 전달), `FeatureMapView`·`MapSearchBox`가
`AbortController`로 직전 요청을 abort하도록 했다. `lib/abort.ts`(`isAbortError`) +
`tests/apiClientSignal.test.ts` 추가. WSL typecheck/lint/unit/test/build 통과. 다른 fetch는 폼/
react-query라 #111 패턴 아님(api-client는 이제 signal 수용).

## 2026-06-20 (codex) — Claude PR #221~#223 사후 리뷰 + 오류 복구 storage 방어

2026-06-19 이후 Claude Code PR #221~#223을 closed 포함으로 사후 리뷰했다. #221은 현재 main
기준 차단 이슈 없음, #222는 #221과 중복이면서 과거 `tripmate.etl.definitions`/3000 포트 기준이라
리뷰 코멘트 후 닫음, #223은 storage 예외 방어 누락을 후속 수정으로 확정. `error-recovery.ts`에
storage-safe `claimErrorReloadAttempt`/`clearErrorReloadAttempt`를 추가하고 `RouteError`/
`global-error`가 직접 `sessionStorage`를 만지지 않게 했다. 테스트는 reload 1회 guard와 storage
예외 방어를 보강했다.

## 2026-06-20 (claude) — Admin UI Next 기본 오류 화면 복구 보강 (kor-travel-geo T-278 #391 이식)

kor-travel-geo PR #391(T-278)을 pinvi `apps/web`에 이식했다. Admin UI가 Next 기본 전역 오류
화면으로 떨어지거나 좌측 메뉴 이동 중 RSC 실패하던 공백을 닫았다. `lib/error-recovery.ts`
신설(chunk/RSC/network 분류 + `pinvi.web.error-reload:<path>` 키), `RouteError`/`global-error`가
recoverable 오류를 같은 pathname에서 1회 hard reload로 복구. `components/navigation/
DocumentNavLink.tsx` 신설 + admin 좌측 메뉴를 document navigation으로 교체해 `_rsc` client
routing 실패를 예방. `tests/errorRecovery.test.ts` 신설. pinvi는 기존 error/global-error
boundary와 디자인 토큰을 재사용했다(kor-travel-geo raw CSS 미이식). 검증: WSL
typecheck/lint/unit/test/build, admin e2e는 goto 기반이라 영향 없음.

## 2026-06-20 (claude) — prod=ktdctl+공식도메인 / dev=127.0.0.1:12xxx host-mode + 포트 ask-before-kill + Dagster 12802 (ADR-047)

**dev/prod 분리**: 별도 지시 없으면 대상은 dev. prod는 ktdctl로 컨테이너를 올리고 공식
도메인을 적용하며, dev는 이 worktree에서 직접 `127.0.0.1`의 12xxx 포트로 띄운다(dev Docker는
host 네트워크 기본). 운영 주소(web/api/dagster/RustFS S3·콘솔)는 공개 repo에 노출하지 않고
gitignore된 `infra/.env.prod`(템플릿 `infra/.env.prod.example`)에만 둔다 — 추적 파일 23곳은
`*.example.com` placeholder로 치환. `infra/docker-compose.app.yml`을 `${VAR:-smoke기본값}`으로
parameterize + `app-dagster`(profile etl, 12802) + `apps/etl/Dockerfile`(`dagster-webserver
-p 12802`) 신설. `infra/docker-compose.yml`은 dev 기본 host 모드(RustFS 12101/12105 직접
bind). `scripts/dev-up.sh`는 127.0.0.1 bind + **포트 점유 시 새 포트로 바꾸지 않고 강제종료
여부를 사용자에게 물어 거부 시 중지**. `scripts/{deploy-node,docker-app}.sh`에 `PINVI_ENV_FILE`/
`PINVI_ENABLE_DAGSTER`. 검증: `docker compose config`(smoke/prod/dev host-mode) + dagster
컨테이너 `:12802 /server_info` 응답 + `bash -n` OK + 추적 파일 실도메인 0건.

**다음 한 작업(운영자 수동)**: ① `infra/.env.prod`의 시크릿(`change-me`)을 실제 값으로
채운다. ② GitHub repo secret `NEXT_PUBLIC_PINVI_API_URL`을 운영 API 도메인으로 설정한다.
③ reverse proxy(도메인→로컬 포트 12805/12801/12802/12101/12105)를 구성하고
`PINVI_ENV_FILE=infra/.env.prod PINVI_ENABLE_DAGSTER=1 scripts/deploy-node.sh deploy`로 기동한다.

## 2026-06-18 (codex) — Web 지도 `vworld-map-web` 전환 (T-201)

사용자 지시에 따라 `apps/web` 지도 클라이언트를 기존 `maplibre-vworld` /
`maplibre-vworld-js` tarball 의존성에서 `maplibre-vworld-react`의 Web 패키지
`vworld-map-web` + 공통 `vworld-map-core`로 전환했다(branch
`agent/codex-web-vworld-map-web`). `apps/web/vendor/vworld-map-web-1.0.0.tgz`를 추가하고,
`vworld-map-core`는 기존 `apps/mobile/vendor/vworld-map-core-1.0.0.tgz` file spec을 공유하도록
`package.json`/`package-lock.json`/`next.config.mjs`를 갱신했다.

`components/map/vworldPrimitives.tsx`가 `vworld-map-web`의 `VWorldMapView`,
`ClusterLayer`, `MakiMarker`, `Popup`, `UserLocationMarker`, `MapContextMenu`를 lazy
import하도록 바꿨고, `MapView`/`FeatureMapView`/`TripMapView`는 이 facade의 타입과
primitive만 사용한다. 기존 `maplibre-vworld/style.css`와 T-074 dev React `require` shim은
제거했다.

ADR-046을 추가하고 ADR-015를 superseded 처리했다. `AGENTS.md`/`CLAUDE.md`,
`docs/integrations/maplibre-vworld.md`, frontend architecture, compliance, sprint/runbook,
CHANGELOG, tasks를 새 기준으로 동기화했다. T-201은 완료 처리.

**검증(WSL ext4 미러)**: `npm --workspace apps/web run typecheck`,
`npm --workspace apps/web run lint`, `npm --workspace apps/web run build`,
`npm --workspace apps/web run test` 통과. `npm ls maplibre-vworld`는 empty,
`npm ls vworld-map-web vworld-map-core --workspace apps/web --depth=0` 정상. NTFS→ext4
rsync 중 기존 미러의 `.venv`/`.venv-wsl` 삭제 경고가 있었지만 Web 검증 경로에는 영향 없음.

**다음 한 작업**: PR 리뷰/머지 후 v0.1.0 릴리즈 직전 최종 smoke와 tag/GitHub Release notes를
이어간다.

## 2026-06-18 (codex) — StyleSeed 디자인 규칙 적용 + 문서화

StyleSeed `llms.txt`와 full context의 핵심 규칙을 Pinvi 디자인 기준에 맞춰 적용했다(branch
`agent/codex-styleseed-design-rules`). 새 정본 문서 `docs/design/styleseed-rules.md`를 추가했고,
`docs/architecture/frontend.md` / `DESIGN.md` / `docs/design/marker-palette.md`에 단일 accent,
semantic token, shadow 8% cap, 44px touch target, 상태 UI, reduced-motion, 마커 16색 예외를
반영했다. `packages/design-tokens`에는 motion/touch/focus용 Tailwind token과 8% shadow cap을
추가했다. Web 홈/피드백 상태 컴포넌트와 모바일 공용 UI는 surface, focus ring, semantic color,
touch target 기준으로 정리했다.

**검증**: WSL ext4 미러에서 `npm install` 후 `npm run typecheck`, `npm run lint`,
`npm --workspace apps/web run build`, `npm run test` 통과. 최초 typecheck는 미러 의존성
미설치로 실패했으며, 설치 후 재실행해 통과했다.

**다음 한 작업**: PR 리뷰/머지 후 v0.1.0 릴리즈 직전 최종 smoke와 tag/GitHub Release notes를
이어간다.

## 2026-06-17 (claude) — Admin UI 전체 테이블 TanStack Table + Virtual + Query 전환

Admin UI 테이블 15개를 `@tanstack/react-table` + `@tanstack/react-virtual` 기반 공유
`AdminTable`(정렬·sticky 헤더·가상화)로 교체하고, admin 데이터 패칭을 TanStack Query로
전환했다(branch `agent/claude-admin-tanstack-tables`). 리스트 10개 + 상세 nested 5개 전부.
헤더 클릭 정렬(클라이언트)·sticky 헤더 신규, 기존 필터/검색/페이지네이션/액션/testid는 패리티
유지. Query provider는 admin 레이아웃에만, `query-keys.ts`에 `admin` 네임스페이스. 목록 리로드
mutation은 invalidate, backup 생성은 낙관적 prepend. 단위(vitest jsdom RTL) + 신규 e2e
`admin-table.e2e.ts`(정렬/aria-sort/empty/loading/sticky/가상화) 추가.

**검증**: WSL typecheck+lint+build+vitest(15) ✅, Windows e2e `-- admin` 23 passed ✅.

**다음 한 작업**: PR 리뷰/머지 후, 필요 시 행 선택 활성화 또는 서버측 정렬 검토(현재 정렬은
클라이언트·현재 페이지 한정). 다른 route group(공개/앱)으로의 Query 도입은 별도.

## 2026-06-17 (claude) — 이슈 #215 Expo/mobile 사후 리뷰 후속 정리

이슈 #215 완료 조건의 P0 + 정책 + 문서 항목을 한 묶음으로 처리했다(branch
`agent/claude-issue-215`). 백엔드/모바일을 전문 에이전트로 병렬, 문서/ADR은 직접.

- **#209(P0)**: provider `error`도 state를 보고 모바일 딥링크(`pinvi://oauth?error=`)로 라우팅 +
  exchange code/login state를 원자적 조건부 UPDATE로 1회 소비. 통합 테스트 4건 추가.
- **#207(P0/P1)**: 1회용 share URL을 화면에 보존(selectable Text + 경고) + 해제 확인 다이얼로그.
- **#202(P1)**: 부팅 시 네트워크 실패 vs 확정 401 분리 — 네트워크면 토큰 보존 + 캐시 프로필 부팅
  (`lib/user-cache.ts`) + offline 배너.
- **VWorld 키 정책(P1)**: ADR-045(인터림 운영 제한 + 공개 배포 전 opaque token/proxy 게이트) +
  토큰 발급 감사 로그(키 미로깅).
- **문서 drift**: SDK 56 / 활성 / minSdk 24 / 설치 완료로 동기화(README/SKILL/AGENTS/CLAUDE/mobile).

**검증(WSL 미러)**: API ruff/mypy --strict(변경 파일) + pytest 30 passed(oauth 통합). 모바일/웹
typecheck(전 workspace) + web lint 모두 ✅.

**다음 한 작업**: #211 실기기 smoke(Android Dev Client APK 설치 → 로그인/지도/Google OAuth/공유
URL 복사/오프라인 부팅 확인). 이후 P2(#204/205/206 mutation rollback·클라 검증, #203 동의 gate/
파괴적 확인, mobile CI lint/expo-doctor/build gate)를 후속 묶음으로.

## 2026-06-16 (claude) — 모바일 RN 앱 인증 흐름 + 핵심 화면 구현

`apps/mobile` RN 기반(`lib/tokens.ts`·`lib/api.ts` 401 자동 refresh·`lib/auth.tsx`
`AuthProvider`·`components/ui.tsx` NativeWind 키트·네비 가드)과 화면을 구현했다:
`(auth)/login`·`signup`·`verify-email`, `(app)/profile`·`index`(home)·`map`(placeholder)·
`trips` 목록/상세·`notice-plans`·`settings`, `shared/[tripId]/[token]`. 공용
`@pinvi/api-client`에 `mobileAuthApi` 추가. (expo-implementation-plan §7 Step 2·5 완료.)

**검증**: mobile typecheck ✅, root typecheck ✅, web lint ✅, web build ✅(라우트 회귀 없음).

**모바일 앱 빌드 라운드 완료(2026-06-16)**: 인증 흐름 + 핵심 화면(home/trips 목록·상세·생성·편집·
**삭제**/notice-plans/settings 세부/shared) + trip 편집(메타·POI 재정렬·삭제·일자 추가/삭제) +
POI 필드 편집(메모/예산) + **공유 링크 생성/해제** + 모바일 CI 게이트(`mobile.yml` + aggregate
`mobile-typecheck`)까지 구현·머지. PR #202/#203/#204/#205/#206 및 trip-lifecycle PR.
trip CRUD(생성·읽기·수정·삭제)가 모바일에서 완결됐다.

**2026-06-16 추가 — 지도 통합 완료(ADR-044)**: `maplibre-vworld-react` 선결 이슈는 이미 해소돼
있었고(이전 세션), 소비 중 발견한 markers color parity gap을 라이브러리 #21(PR #22)로 수정·머지.
Pinvi는 `vworld-map-{core,rn}` vendored tarball을 `apps/mobile/vendor/`에 `file:` 핀하고
`@maplibre/maplibre-react-native` config plugin을 추가했다. `(app)/map.tsx`가 server-issued 키로
실제 `VWorldMapView`(내 위치 마커 + `flyTo`)를 렌더한다. mobile typecheck 그린.

**2026-06-16 추가 — Google OAuth 완료(모바일)**: 백엔드(딥링크 1회용 code: `/mobile/auth/oauth/
google/start` + 공통 callback `pinvi://oauth?code=` + `/mobile/auth/oauth/exchange`,
`app.oauth_mobile_exchanges` 0024) + 앱(`expo-web-browser` `loginWithGoogle` + login 화면 버튼)을
머지했다. PR #209(backend)/#210(client). maplibre `markers` color parity는 라이브러리 #21(PR #22).

**EAS Dev Client 빌드**: 지도(maplibre) 단독 빌드 `2DV8...apk`(FINISHED) 확인. 지도+OAuth
(expo-web-browser) **결합 빌드** `54e933ef`를 main에서 트리거(진행 중) — 실기기 검증용 dev-client APK.

**남은 것(외부/운영 선결)**:

- **결합 EAS 빌드 완료 확인** + Android 기기 설치 후 `expo start --dev-client`로 지도/OAuth 실동작 smoke.
- **Google Console**: 모바일 OAuth가 실제로 동작하려면 운영 callback(`pinvi-api.example.com/auth/oauth/google/callback`)이
  승인된 redirect_uri에 있어야 하고, dev에선 공개 터널이 필요하다(코드는 완성).
- **POI 추가** — feature 검색 UI(지도/feature 흐름 종속). **push/offline** — `expo-notifications` +
  백엔드 푸시 토큰 endpoint(미구현). naver/kakao OAuth.

**다음 한 작업**: `54e933ef` 결합 빌드가 끝나면 APK로 지도/Google 로그인을 실기기 smoke한다.

## 2026-06-15 Codex 작업 메모 — 모바일 Expo Dev Client 기준선

사용자 지시에 따라 `apps/mobile`의 모바일 기준을 Expo Dev Client + EAS Build로
명확히 고정했다.

- ADR-043을 추가했다. 모바일은 Expo Go를 사용하지 않고, Expo Dev Client development build와
  EAS Build profile을 기준으로 둔다.
- `apps/mobile/package.json`, `app.json`, `eas.json`, `lib/config.ts`를 정렬했다.
- React Native New Architecture는 `newArchEnabled: true`로 유지하고, Android 최소 SDK는
  `expo-build-properties`의 `minSdkVersion: 23`으로 박았다.
- 모바일 VWorld key는 앱에 번들하지 않고, 앱 설정에는 Pinvi API의 server-issued token endpoint만
  두도록 문서화했다.
- `CLAUDE.md` / `AGENTS.md` / `SKILL.md`, 루트 README, frontend 아키텍처, VWorld 통합 문서,
  data-policy, `apps/mobile/README.md`, `CHANGELOG.md`, `docs/journal.md`를 동기화했다.

**검증**: Windows에서 `apps/mobile/package.json`, `apps/mobile/app.json`,
`apps/mobile/eas.json` JSON parse, 모바일 변경 TS 파일 syntax transpile, `git diff --check`
통과. 수정 파일 대상 검색에서 Expo Go용 기본 실행 스크립트와 모바일 public VWorld key 값
잔여가 없음을 확인했다. `apps/mobile`은 아직 root workspace 밖의 비활성 스캐폴드라 전체
`tsc -p apps/mobile`은 Expo/RN/@pinvi 의존성 미설치로 모듈 해석 단계에서 실패하며,
`npm install`/Expo 실행은 Sprint M-1 활성화 때 수행한다.

**다음 한 작업**: v0.1.0 릴리즈 직전 main 기준 최종 CI/수동 smoke와 tag/GitHub
Release notes 생성을 이어간다.

## 2026-06-15 Codex 작업 메모 — Pinvi 웹 favicon/app icon 설정

사용자가 제공한 Pinvi favicon/app icon SVG를 기준으로 웹 정적 아이콘 자산과 Next.js
metadata를 설정했다.

- `apps/web/public/favicon.svg`, generated `favicon.ico`, `apple-touch-icon.png`,
  `icons/pinvi-app-icon.svg`, 192px/512px PNG, `site.webmanifest`를 추가했다.
- `apps/web/app/layout.tsx`에서 favicon SVG/ICO, Apple touch icon, manifest,
  Apple web app metadata, `theme-color`를 내보내도록 연결했다.
- `CHANGELOG.md`와 `docs/journal.md`에 v0.1.0 polish 변경으로 기록했다.

**검증**: Windows에서 PNG/ICO 크기와 512px/180px 아이콘 시각 확인. WSL ext4 mirror에서
`npm --workspace apps/web run lint`, `npm --workspace apps/web run typecheck`,
`npm --workspace apps/web run build`, `npm --workspace apps/web run test`(62 passed) 통과.
Next build 산출물 head에 favicon/manifest/Apple touch icon/theme-color 링크가 포함되는 것도
확인했다.

**다음 한 작업**: v0.1.0 릴리즈 직전 main 기준 최종 CI/수동 smoke와 tag/GitHub
Release notes 생성을 이어간다.

## 2026-06-13 Codex 작업 메모 — docker-manager 포트 대역 정렬

`kor-travel-docker-manager`의 target registry를 정본으로 Pinvi 로컬 포트와 참조 서비스 포트를
재배정했다.

- 새 ADR-042를 추가하고 ADR-037 포트값은 superseded로 표시했다.
- Pinvi API/Web/Dagster는 `12801` / `12805` / `12802`다.
- `kor-travel-map` API/Admin API는 `12701`, `kor-travel-geo` API는 `12501`을 기본값으로 둔다.
- Grafana/cAdvisor/Prometheus는 `12205` / `12301` / `12401`이고, RustFS는 host
  `12101`/`12105`에서 container `9000`/`9001`로 매핑한다.
- `CLAUDE.md` / `AGENTS.md`, env example, API settings, Web defaults, Playwright e2e,
  compose, dev/smoke/deploy scripts, runbook/API/integration 문서를 같은 정책으로 정렬했다.
- Docker 1차 실행 경로는 `ktdctl srv --build`, Pinvi repo의 `scripts/docker-app.sh`는
  폴백/smoke 경로다.

**검증**: WSL ext4 mirror에서 compose config 2종, shell `bash -n`, API focused pytest
26 passed, web lint/typecheck/build/Vitest 62 passed 통과. Windows Playwright 포트 표면 e2e
20 passed. 전체 e2e는 기존 auth mock 한계로 43 passed / 9 failed(`/login` redirect).
`scripts/dev-up.sh`로 API `12801`, Web `12805`, Dagster `12802` 기동 및 health/Web 200 확인.
Windows `git diff --check` 통과.

**다음 한 작업**: PR merge 후 main 기준 서비스가 계속 `12801` / `12805` / `12802`에서
떠 있는지 재확인하고, 필요하면 `kor-travel-docker-manager` 쪽 `PINVI_*` env cutover 후
`ktdctl srv --build`로 통합 기동을 재검증한다.

## 2026-06-13 Codex 작업 메모 — v0.1.0 릴리즈 준비 + T-195/T-108

사용자 요청 순서대로 v0.1.0 릴리즈 준비, public/API 공통 rate-limit, 운영 배포 자동화
foundation을 진행했다.

- `CHANGELOG.md`를 추가해 `v0.1.0` GitHub Release notes 초안을 준비했다. tag/GitHub
  Release 생성은 PR merge 후 main commit에서 수행해야 하므로 아직 만들지 않았다.
- ADR-038을 추가했다. production/staging rate-limit는 Postgres
  `app.rate_limit_buckets` fixed-window bucket, dev/test/smoke는 memory backend를 쓴다.
- `RateLimitMiddleware`를 전역 적용했다. `/public/*` IP 60/min, 인증 사용자
  user/token 60/min, auth low 5/min, OAuth 10/min, storage upload 30/min,
  shared-token 60/min 정책을 적용한다.
- T-108 foundation으로 당시 API/Web image workflow, compose image override,
  `scripts/deploy-node.sh`, N150/Odroid doctor scripts, 노드별 배포 runbook을 추가했다.
  이후 2026-06-26 운영 결정으로 GHCR/multi-arch image 배포는 폐기하고 노드 로컬
  checkout + 로컬 Docker build 기준으로 전환했다.
- ADR-039를 추가해 운영 노드 간 DB live sync를 사용하지 않기로 확정하고, 관련
  runbook/doctor 점검 코드를 제거했다.

**검증**: WSL ext4 mirror에서 API 전체 pytest 342 passed/1 skipped, API
ruff/format/mypy, web lint/typecheck/build/Vitest 62 passed + schemas 6 passed, ETL 3 passed

- ruff/format/mypy, shell `bash -n`, dev/app compose config 통과. Windows git에서
  `git diff --check` 통과.

**다음 한 작업**: PR 생성 후 리뷰/merge. PR merge 뒤 main에서 `v0.1.0` tag와
GitHub Release를 생성한다.

## 2026-06-13 Codex 작업 메모 — T-199 런타임 계약/외부 서비스명 hard cutover

호환 별칭 없이 런타임 계약을 `Pinvi` / `pinvi`와 새 외부 서비스명으로 정리했다.

- env/settings/cookie/패키지/문서의 런타임 prefix는 `PINVI_*` / `pinvi_*`만 남겼다.
- 개발 DB명·사용자·compose 이름은 `pinvi` / `pinvi-*`, RustFS bucket은 `pinvi-media`로
  맞췄다. `kor-travel-geo` 로컬 디렉터리는 `data/juso`만 있어 별도 DB/RustFS 설정 원본은 없었다.
- `kor-travel-map` / `kor_travel_map`, `kor-travel-geo` / `kor_travel_geo`,
  `kor-travel-concierge` 이름을 코드·테스트·문서에 반영했다.
- Admin import route는 `/admin/notice-plans/imports/kor-travel-map-curated-features`,
  Kor Travel Map service token header는 `X-Kor-Travel-Map-Service-Token`만 사용한다.

**검증**: API 전체 pytest 336 passed/1 skipped, API ruff+mypy, ETL 3 passed+ruff+mypy,
web lint/typecheck/Vitest 62 passed, Playwright e2e 52 passed, observability compose config 2종,
`git diff --check` 통과.

**다음 한 작업**: v0.1.0 릴리즈 전 최종 CI/수동 smoke와 Release notes 정리.

## 2026-06-13 Codex 작업 메모 — T-198 프로젝트명/GitHub repo Pinvi 변경

프로젝트 표시명과 GitHub repo 식별자를 `Pinvi` / `pinvi`로 정렬했다.

- README/AGENTS/CLAUDE/SKILL 정체성 표와 GitHub 저장소 값을 `pinvi`로 변경했다.
- npm root/workspace package는 `pinvi`, `@pinvi/*`로 변경하고 lockfile을 정규화했다.
- API/ETL pyproject 이름은 `pinvi-api`, `pinvi-etl`로 바꿨다.
- ETL 패키지는 `apps/etl/pinvi` / `pinvi.etl`로 이전하고 Dagster asset/resource도
  `pinvi_kasi_special_days`, `PinviDatabaseResource`로 정리했다.
- 런타임 계약 rename은 후속 T-199에서 호환 별칭 없이 `PINVI_*` / `pinvi_*` 기준으로 hard cutover했다.

**검증**: API unit 162 passed/1 skipped, ETL 3 passed, API/ETL ruff+mypy,
web lint/typecheck/Vitest, observability compose config, `git diff --check` 통과.

**다음 한 작업**: T-199 런타임 계약 hard cutover까지 같은 브랜치에서 완료했다.

## 2026-06-13 Codex 작업 메모 — T-197 Prometheus 성능 모니터링

Prometheus 기반 API 성능 계측과 관측 스택 profile을 Pinvi에 추가했다.

- FastAPI에 `GET /metrics`와 `PrometheusMetricsMiddleware`를 연결했다.
  `pinvi_api_http_requests_total`, `pinvi_api_http_request_duration_seconds`,
  `pinvi_api_http_requests_in_progress`를 노출한다.
- metric label은 raw URL 대신 FastAPI route template을 사용해 cardinality를 제한한다.
- Docker API 이미지는 Uvicorn worker 2개 기준 `PROMETHEUS_MULTIPROC_DIR`를 사용한다.
- `infra/docker-compose*.yml`에 `observability` profile로 Prometheus `12401`,
  cAdvisor `12301`, Grafana `12205`를 추가했다(ADR-042 기준).
- Grafana datasource/dashboard provisioning과 `/admin/grafana` 기본 URL `12205` 정렬을 완료했다.

**검증**: 단위 테스트 162 passed, ruff, mypy, web lint/typecheck, compose config 통과.

**다음 한 작업**: 필요 시 실제 `observability` profile을 올려 Prometheus target `UP`과
Grafana dashboard 렌더링을 수동 smoke한다.

## 2026-06-12 Codex 작업 메모 — T-211/T-223d kor_travel_map curated import 연결

kor-travel-map T-223c copy snapshot 계약을 Pinvi가 소비하도록 연결했다.

- `KorTravelMapAdminClient.get_curated_detail_snapshot()`가
  `GET /v1/admin/curated-features/{curated_feature_id}/detail-snapshot`을
  (admin base :12701, 헤더 `X-Kor-Travel-Map-Service-Token`) 호출한다 (ADR-049).
- `POST /admin/notice-plans/imports/kor-travel-map-curated-features`를 추가했다. `mode`는
  `create` / `upsert` / `refresh`를 지원하고, 응답에는 `source_version` / `source_etag` /
  복사·재사용 POI 수를 포함한다.
- `curated_trip_plans`에 `source_system`, `source_curated_feature_id`,
  `source_curated_feature_version`, `source_etag`, `source_imported_at`을 추가하고,
  `curated_plan_pois`에 source item 추적 컬럼을 추가했다.
- kor-travel-map import는 feature-backed POI를 재사용하고, 없는 item만 새 LexoRank 뒤에 append한다.
- `kor-travel-concierge` 잔여 설정(`PINVI_AGENT_API_BASE_URL`, 12401 예약)을 제거했다.
  `kor-travel-concierge`는 Pinvi curated trip plan 생성 흐름에 관여하지 않는다.

**다음 한 작업**: kor-travel-map 작업 순서로 돌아가 T-223의 남은 항목을 계속 진행한다.

## 2026-06-12 Codex 작업 메모 — T-130 `/public/*` kor_travel_map public view 소비

kor-travel-map T-222b가 `/v1/public/beaches*`, `/v1/public/festivals*` user OpenAPI 표면을
제공하게 되어, Pinvi T-130을 소비 측에서 연결했다.

- `apps/api/tests/contract/kor-travel-map-openapi-user.json`을 최신 kor_travel_map `openapi.user.json`으로
  교체하고, drift gate가 public 6개 경로와 beach/festival/marker schema 필드를 확인하게 했다.
- `KorTravelMapClient`에 public beaches/festivals 목록·상세·marker 호출을 추가했다. 목록형 응답은
  kor_travel_map `meta.page.next_cursor/total`을 Pinvi `meta.cursor/total`로 투영한다.
- `apps/api/app/api/v1/public.py`와 `apps/api/app/schemas/public.py`를 추가해 인증 없는
  `/public/beaches*`, `/public/festivals*`를 열었다. 응답에는
  `Cache-Control: public, max-age=300`을 붙인다.
- `packages/schemas/src/public.ts`와 `@pinvi/api-client` `publicApi`를 추가했다.
- 앱 내부 공통 rate-limit 미들웨어는 아직 없으므로 T-195로 분리했다. 현재 public API는 kor_travel_map
  upstream 한도와 edge/CDN 제한을 전제로 먼저 연다.

**다음 한 작업(당시)**: kor-travel-map 쪽 순서로 돌아가 **T-223b** provider 보강을 진행한다.
Pinvi T-211(`curated_features` import)은 2026-06-12 T-223d로 완료했다.

## 다음 한 작업 (2026-06-06 감사 후)

문서·구현 정합성 전수 감사 완료 — `docs/audit/2026-06-06-doc-impl-audit.md`.
사용자 결정 DEC-01~10 확정(`docs/decisions-needed-2026-06-06.md`). kor-travel-map
연동 cutover와 §7 합의 반영까지 PR/머지 완료해 **v0.1.0 기능 게이트(라이브 feature
read + 지도 UI + CI/CD + drift gate)는 충족**했다. 남은 릴리즈 작업은 최종 CI/수동
smoke 확인, `v0.1.0` tag, GitHub Release notes다. 다음 구현 후보는 **T-108 운영 배포
자동화**이며, T-129/T-146은 이미 머지 완료했다.

**2026-06-12 상태 정합 + ADR-036 반영 (codex)**: `trip_day_pois.feature_id`는
ADR-031대로 nullable로 정렬하고, `curated_plan_pois.feature_id`도 nullable 유지한다.
curated trip plan은 POI 묶음이며, kor-travel-map import가 feature를 제공할 때만 같은 plan의
feature-backed POI를 찾아 재사용하고 없으면 새 POI를 생성한다(ADR-036).
가짜 `curated:<id>` feature id fallback은 제거한다. 생성 소스는 Pinvi-native
큐레이션과 kor-travel-map `curated_features` 1:1 import가 모두 정식이며, kor_travel_map import는
2026-06-12 T-223d로 구현했다.

**Claude 세션: 프론트 폼 a11y 스윕 + T-106 Telegram 백엔드 완성** (2026-06-10, `agent/claude-*`, PR #151~#166):

- **폼 접근성 스윕 #151~#159** — 재사용 컴포넌트 `FormField`/`FormTextArea`/`FormSelect` +
  `validateForm`(Zod→필드별 한국어 메시지 + firstField) + `useDialogAutoFocus`(모달 포커스 이동/복원)를
  앱 전반에 적용: 공개 인증(login/signup), trip 생성·profile-complete, 모달 3종(TripEdit/NoticePlanCopy/
  FeatureRequest), PoiEditor inline, admin 로그인·액션모달·mcp-tokens, list filter select(`for` 연결)+
  error `role=alert`, settings/mcp-tokens. App Router 방어선(#151 error/global-error/not-found/loading).
- **T-106 Telegram 통합 (백엔드 완성, #160·161·163·164·165·166)**:
  - #160 client `TelegramClient`(verify/send) + §5 실패 분류 + §9 token 마스킹.
  - #161 `/users/me/telegram-targets` CRUD + `app.telegram_targets`(0018, soft delete). **단일 시스템 봇** 모델
    (원시 토큰 DB 저장 X, §1).
  - #163 신규 trip / 동반자 초대 알림 hook(메시지 빌더 + send, 응답 비차단).
  - #164 `/settings/telegram` target 관리 UI(`telegramApi` + 등록/검증/삭제) + settings 서브내비.
  - #165 outbox 재시도(§8) — `app.telegram_system_notification_outbox`(0019) + SKIP LOCKED drain worker
    (backoff 30s/5m/30m/1h/4h, lifespan). hook을 enqueue로 전환.
  - #166 trip↔target 링킹(§6.5/6.6) — `app.trip_telegram_targets`(0020, ≤3) + `/trips/{id}/telegram-targets`.
- **T-106 남은 후속**: weekly/daily summary Dagster 스케줄(§7.1/7.2, Sprint 5 ETL), 프론트 trip-link UI,
  per-user 봇 토큰(vault), PIPA 위탁자 명시(§10 체크리스트).

**kor_travel_map 연동 작업 unblock** (2026-06-10, `docs/reviews/2026-06-10-kor_travel_map-cross-repo-decisions.md`):
kor_travel_map `origin/main 0e45bd7`에서 ADR-048/T-216a~g 머지 확인 — **T-181 잔여(problem+json·
`meta.page`·batch `found`·`max_items`)가 대기 해제, 즉시 실행 가능**. T-179/T-180도
actionable (kor_travel_map ADR-051이 `/v1/admin/features*` change API를 전송 구간 정본으로 승인,
합의 5건은 kor_travel_map T-217c 회신 대기). 주의: **kor_travel_map admin API base는 ADR-042 이후
12701 `/v1/admin/*`**이며, `pinvi_kor_travel_map_admin_base_url`도 12701을 기본값으로 둔다.

**Claude PR 사후 리뷰 후속 완료** (2026-06-10): 2026-06-08 00:00 KST 이후 Claude가 올린
PR #84/#88/#95/#97/#98/#102~#106/#109/#110/#113~#123 총 23건을 closed 포함 재검토했다
(`docs/reviews/2026-06-10-claude-pr-review.md`). 기존 PR에는 GitHub Actions MCP 리뷰 알림만
있고 상세 리뷰 코멘트는 없어 각 PR에 Codex 사후 리뷰 코멘트를 게시했다. 코드 후속은
T-190~T-194로 반영: location-audit이 인증된 `request.state.user_id`/request id를 쓰게 하고
`X-User-Id` spoof를 버렸으며 `/features/requests` body 좌표도 outbox에 보존한다.
trip/POI/admin curated 첨부 metadata는 서버가 발급한
RustFS bucket + `user-uploads/{purpose}/{user_id}/` prefix만 허용한다. `/storage/upload-urls`
의 `curated_*` purpose는 admin 전용으로 막고, `/features/nearby` query를 `lon`/`lat`로
정렬했다.

**T-183 Backup hotswap 잔여 보강 완료** (2026-06-09): API-triggered
`restore-hotswap`이 자기 API/Web 프로세스를 멈추는 drain command를 실행하지 못하도록
`PINVI_RESTORE_API_TRIGGER` guard를 추가했다. `restore_backup_hotswap()`은 프로세스 내부
`asyncio.Lock`에 더해 Postgres `pg_try_advisory_lock`을 잡아 다중 워커/프로세스 동시
schema-swap을 차단한다. API restore는 swap 전 `backup.restore_hotswap_started`를 현재
canonical audit chain에 먼저 commit하고, swap 성공 reflection은
`app_previous_<restore_id>.admin_audit_log`에 append해 오래된 snapshot에 현재 admin이 없어도
success audit가 FK로 깨지지 않게 했다. `.env.example`/Settings/runbook도
`PINVI_RESTORE_*` 실행 설정과 `PINVI_RESTORE_APP_ROLE`을 정렬했다.

**T-112 Pinvi MCP 외부 인터페이스 서빙 완료** (2026-06-09): `app.mcp_tokens` 테이블과
Argon2id-hashed `mcp_<JWT>` 토큰 발급/회수 API를 추가했다. 사용자 `/settings/mcp-tokens`와
admin `/admin/mcp-tokens`에서 원문 1회 표시, 목록 마스킹, 회수가 가능하다. `/mcp/sse`는
Bearer MCP 토큰으로 5개 read-only tool descriptor를 제공하고, `/mcp/tools/{tool_name}`은
`list_trips`, `get_trip`, `list_pois`, `search_features`, `get_user_profile`을 호출한다.
`search_features`는 kor-travel-map OpenAPI HTTP client 경계만 사용하며, stdio bridge/full MCP
session proxy는 후속 작업으로 분리한다.

**T-177 사용자 feature 제안 큐 완료** (2026-06-09): `app.feature_suggestions` 테이블을
추가하고 `POST /features/requests`, `GET /features/requests/{request_id}`를 Pinvi
DB 큐 기반으로 실구현했다. POST는 kor-travel-map을 직접 호출하지 않고 즉시 201을 반환하며,
사용자별 24시간 20건 rate-limit와 pending 중복 dedup을 적용한다. 응답은
`pending/approved/rejected/added/duplicate` 상태 enum과 제안 입력값을 함께 내려준다.

**T-133 Admin priority-3 엔드포인트·페이지 완료** (2026-06-09): Pinvi app DB만 읽는
`GET /admin/stats/overview`, `GET /admin/api-calls`, CPO 전용
`GET /admin/audit/location`을 추가하고 `/admin`, `/admin/api-calls`,
`/admin/audit/location` 화면을 실제 데이터 테이블로 결선했다. 위치 감사 로그는 좌표를
4자리로 마스킹하고 chain 깨짐 시 `X-Chain-Broken: true` 헤더를 반환한다. `/admin/features`
상세 편집, `/admin/etl`, seed/reset은 kor-travel-map 또는 운영 안전장치 결선 전 상태로
명시적으로 남긴다.

**T-132 trip 하위 리소스 분할 완료** (2026-06-09): `/trips/{trip_id}` delete/owner
transfer, `/copy`, day CRUD, anonymous shared view, trip/POI attachment metadata CRUD,
day distance matrix, nearest-neighbor optimize API를 추가했다. Pydantic/Zod schema와
`@pinvi/api-client` endpoint를 확장했고, 통합 테스트는 day 삭제 cascade, copy +
attachment 복제, shared view, distance matrix/optimize persist 흐름을 검증한다.

**T-111 Backup/Restore UI 핫스왑 완료** (2026-06-08): `/admin/backup` snapshot 목록에
Restore schema-swap 다이얼로그를 연결하고 `POST /admin/backup/restore-hotswap` API를
추가했다. API는 `PINVI_RESTORE_HOTSWAP_SCRIPT_PATH`를 실행해 `preparing` /
`restoring` / `validating` / `draining` / `switching` phase를 반환하고 성공/실패 모두
admin audit에 남긴다. 기본 `scripts/restore-hotswap.sh`는 custom dump를 임시 restore
schema로 remap한 뒤 `PINVI_RESTORE_HOTSWAP_EXECUTE=1` 가드 뒤에서 schema rename을
수행한다.

**T-135 POI `rise_set` 응답 노출 완료** (2026-06-08): POI 생성/수정/정렬 응답과
`GET /trips/{trip_id}` 상세 POI에 `rise_set`을 노출한다. `app.trip_poi_rise_sets` row가
있으면 `pending_date` / `pending_coord` / `pending_fetch` / `success` / `failed` 상태와
출몰시각 필드를 내려주고, row가 없으면 `null`이다. Trip 상세 builder는 POI ID 목록으로
`trip_poi_rise_sets`를 batch 조회해 N+1을 피한다.

**T-169 MCP list_trips/search_features parity 완료** (2026-06-08): 사용자 `GET /trips`가
bucket/q/status/visibility/date range/sort/opaque cursor를 받도록 보강하고 `meta.cursor` /
`meta.has_more`를 반환한다. API client는 기존 `list()` 배열 반환을 유지하면서 `listPage()`로
cursor meta를 노출한다. MCP `list_trips` 문서는 같은 query 계약을 따르도록 정리했고,
`search_features`는 kor-travel-map Python 함수/DB 직접 호출이 아니라 OpenAPI HTTP
`GET /features/search` 경유임을 명시했다.

**T-168 storage AttachmentResponse 호환 정책 완료** (2026-06-08): storage
`AttachmentResponse`가 신규 `curated_plan_id` / `curated_poi_id`와 `/notice-plans` 호환
alias `notice_plan_id` / `notice_poi_id`를 함께 제공하도록 Pydantic/Zod schema를 맞췄다.
한쪽만 들어오면 같은 값으로 정규화하고, 두 값이 불일치하면 reject한다.

**T-167 money 표현 통일 완료** (2026-06-08): admin POI detail Zod money 필드를
`string | number` union에서 `NonNegativeDecimalStringSchema`로 통일했다. `packages/schemas`
Vitest round-trip 테스트를 추가해 admin/POI/trip-view/notice-plan 응답 money가 decimal string으로
유지되고 number/exponential/negative 표현은 거부되는지 검증한다.

**T-166 admin 감사 hash-chain head 직렬화 완료** (2026-06-08):
`app.admin_audit_log.prev_hash`에 unique constraint를 추가하고, `append_admin_audit()`가
마지막 row 조회 전 PostgreSQL transaction-level advisory lock을 획득해 병렬 admin action도
하나의 chain head로 직렬화한다. 동시 append 회귀와 fork insert 거부 테스트를 추가했다.

**T-165 WebSocket cap/grace + broadcast 비동기 분리 완료** (2026-06-08):
client message rate 초과 connection은 `RATE_LIMITED` error 전송 직후 broker에서 제거해
close grace 동안 trip/process cap slot을 점유하지 않는다. Trip/POI HTTP mutation route는
`publish_event_nowait`로 broadcast task만 예약하고 fan-out 완료를 응답 경로에서 기다리지 않는다.

**T-164 geofence outage guard + defense-in-depth 완료** (2026-06-08): strict geofence
(`enabled && block_unknown`)에서 trusted country-header signal이 하나도 없으면 API startup이
실패한다. shared secret 단독 strict 모드는 warning을 남기고, country header 신뢰에는 선택적
proxy CIDR allowlist 또는 mTLS verified header를 함께 요구할 수 있게 했다.

**T-163 비밀번호 재설정 access JWT 무효화 + refresh race 보강 완료** (2026-06-08):
`users.access_token_version`을 access JWT `token_version` claim과 대조해 reset 전 access
JWT를 즉시 거부한다. password reset 성공 시 token version 증가 + refresh session 일괄
revoke + 새 session 발급으로 정렬했고, refresh rotation은 기존 row lock으로 같은 refresh
token 동시 재사용이 새 session을 둘 이상 만들지 못하게 했다.

**T-125 feature_id 문자열화 완료** (2026-06-08): feature read 응답 schema,
`/features/{feature_id}` 라우터, kor-travel-map client Protocol, trip 상세 view builder가
더 이상 `feature_id`를 UUID로 파싱하지 않는다. `feature_id`는 ADR-028에 따라
kor-travel-map `make_feature_id` 출력을 불투명 문자열로 저장·전달한다.

**T-162 Resend webhook fail-open 잔존 완료** (2026-06-08): secret이 비어 있을 때
`PINVI_ENVIRONMENT` 기본값 `development`만으로 unsigned webhook이 열리지 않도록
`PINVI_RESEND_WEBHOOK_ALLOW_UNSIGNED` 명시 opt-in을 추가했다. production에서는 opt-in이
켜져도 secret 미설정 시 `503 WEBHOOK_SIGNATURE_NOT_CONFIGURED`로 fail-closed한다.

**T-131 Trip 상세 view 연결 완료** (2026-06-07): `GET /trips/{trip_id}`가 더 이상
trip 메타만 반환하지 않고 `trip_view_builder.build_trip_view`를 통해 trip/day/POI tree,
companions, share link metadata, `broken_feature_count`를 반환한다. kor-travel-map client가
미주입된 환경에서는 503 대신 저장된 `feature_snapshot`으로 fallback한다.

**T-127 MCP 외부 인터페이스 정본화 완료** (2026-06-07): ADR-019 외부 MCP 계약은
`docs/architecture/mcp-server.md`가 단일 진실이며, 1차 tool은 read-only 5개로 고정했다.
`list_trips.status` enum을 실제 trip status와 맞추고, 사용자/admin MCP 토큰 발급·회수
HTTP endpoint를 `docs/api/users.md` / `docs/api/admin.md` / runbook에 명시했다.

**T-161 README `/search` 앵커 정합 완료** (2026-06-07): `docs/api/features.md`의
통합 검색 heading을 `2.7 GET /search`로 안정화하고, README 링크를
`#27-get-search`로 교정했다. kor-travel-map 요구사항 문서의 잘못된 features.md 절 번호도
§2.7로 맞췄다.

**T-126 POI 생성 경로 단일화 완료** (2026-06-07): v2 정본 POI 생성/수정/삭제/정렬
경로는 `/trips/{trip_id}/pois` 계열로 고정했다. `docs/api/trips.md`의 오래된
`/days/{day_index}/items` 문서 블록을 정본 경로 설명으로 교체하고, 공용
`packages/api-client`에 `poiApi` wrapper를 추가했다.

**T-154 Resend webhook C-22 완결 완료** (2026-06-07): 운영성 환경에서
`PINVI_RESEND_WEBHOOK_SECRET`이 비어 있거나 `whsec_` 표준 base64 형식이 아니면
`503 WEBHOOK_SIGNATURE_NOT_CONFIGURED`로 fail-closed한다. dev/test/local만 unsigned
webhook을 허용한다.

**T-155 Admin access reason URL 로깅 제거 완료** (2026-06-07): PII 원본 이메일 reveal은
더 이상 `access_reason` query를 받지 않는다. 한국어 자유 텍스트 사유가 header 제약에
걸리지 않도록 `POST /admin/users/{user_id}/reveal-pii` + JSON body로만 audit 사유를
허용한다.

**T-156 비밀번호 재설정 session 폐기 완료** (2026-06-07): reset password 성공 시
기존 active refresh session을 모두 revoke하고, reset 완료 응답으로 발급되는 새 session만
active로 남도록 `revoke_active_user_sessions` helper와 다중 session 회귀 테스트를 정렬했다.

**T-157 geofence fallback 발신 검증 완료** (2026-06-07): FastAPI geofence strict 모드는
`CF-IPCountry`만 믿지 않고 `X-Pinvi-Geofence-Proxy` shared secret이 맞을 때만 country
header를 신뢰한다. 직접 접근 spoof는 `UNKNOWN`으로 처리되어 `block_unknown=true`에서
451로 차단된다.

**T-158 Trip WebSocket guard 완료** (2026-06-07): `WS /ws/trips/{trip_id}`에
per-connection message rate limit(초당 5/분당 60), `presence.cursor` 좌표 검증/정본
`longitude`/`latitude` broadcast, trip/process 연결 수 cap, broker send timeout 기반 stale
connection 제거를 추가했다.

**T-159 money 응답 Zod 타입 정합 완료** (2026-06-07): `packages/schemas`의 POI /
추천 plan POI 응답 money 필드를 Pydantic `Decimal` JSON 직렬화와 맞춰 nonnegative decimal
string으로 받도록 바꿨다. 요청 schema의 number 입력은 유지했다.

**T-160 admin 상태+audit 원자성 완료** (2026-06-07): 사용자 force verify/disable,
여행 상태 변경, POI link-status 변경은 업무 상태 변경과 `admin_audit_log` append를 같은
DB 트랜잭션에서 commit한다. audit append 실패 시 상태, 버전, session revoke가 함께
rollback되는 회귀 테스트를 추가했다.

**T-210c(ADR-045 Phase 6) Pinvi 부분 완료** (2026-06-06): `apps/etl`은 `app`
schema 소유 job만 보유해 이관할 feature provider Dagster 스켈레톤이 없음 확인 +
`dagster-etl-bridge.md`/`runbooks/etl.md` phantom 스켈레톤 정합 + asset `__init__`
경계 가드. 남은 T-210d=T-066, T-210e는 kor_travel_map HTTP/OpenAPI 확정 후.

**T-152 Telegram 완료 알림 MCP 완료** (2026-06-07): 모든 agent worktree에
`mcp-telegram` 등록 + `scripts/mcp_telegram_start.py` + 로컬 `.env.mcp-telegram`
(gitignore). PR 후 `send_message`로 요약+링크 발송. GitHub secret 미사용. 실제 전송 검증.

**T-153 PR 리뷰 모니터 MCP 알림 보강** (2026-06-07): `kor-travel-map`식 MCP
진입(CodeGraph / Playwright / Sequential Thinking / Telegram)을 PR review reminder
본문과 공용 모니터 스크립트에 반영했다. PR 이벤트는 `opened` / `ready_for_review` /
`reopened` / `synchronize`에서 즉시 실행하고, 5분 schedule은 지연 가능한 보정 신호로
운영한다.

**T-136 Resend webhook Svix 서명 검증 완료** (2026-06-07): `/webhooks/resend`가
raw body 기준 Svix HMAC-SHA256 서명을 검증한다. `PINVI_RESEND_WEBHOOK_SECRET`이
있으면 `svix-id`/`svix-timestamp`/`svix-signature` 누락, v1 signature 불일치,
timestamp 300초 허용 오차 초과를 `401 WEBHOOK_SIGNATURE_INVALID`로 거부한다.

**T-134 auth refresh/session 영속화 완료** (2026-06-07): 로그인/이메일 verify/
비밀번호 재설정/OAuth callback이 `app.user_sessions`에 refresh token SHA-256 hash를
저장한다. `POST /auth/refresh`는 기존 refresh session을 revoke하고 새 access/refresh
cookie와 새 session row를 발급한다. `POST /auth/logout`은 현재 refresh session을
revoke하고 cookie를 삭제한다.

**T-137 notice/curated-plan 스키마 정본화 완료** (2026-06-07): 추천 여행 템플릿
DB/ORM을 `app.curated_trip_plans` / `app.curated_plan_pois` /
`app.curated_plan_attachments`로 정본화했다. `/notice-plans` API 경로와
`notice_plan_id` / `notice_poi_id` 응답 필드는 Sprint 4 호환 alias로 유지한다.

## 현재 상태

**Sprint 2 핵심 DoD 마감 완료** (2026-06-01). OAuth G-4 + Notice copy + 통합
테스트 27개 green. Sprint 1~~3 + Sprint 4 PR-A(#15 CI 복원) / PR-B(#16 features
API scaffolding) 머지 완료. 통합 테스트 harness(PostGIS testcontainer)가
`apps/api/tests/integration` 에 박힘 — 이후 백엔드 검증의 기반. async alembic 의
DDL 미커밋 잠재 버그도 함께 수정(`alembic/env.py`). 진행 추적 문서 정합성은
`resume.md` + `tasks.md` + `journal.md` 교차 확인이 기준(codex 2026-06-01 정리).
**개발 환경 모델 ADR-024로 확정** — NTFS worktree=git source of truth(Windows
git.exe) / WSL ext4=일회용 테스트 미러. 셋업·검증·함정 절차는
`docs/dev-environment.md`(에이전트 공통).
**Geocoding ADR-025로 확정** — 사용자 대면 geocoding(주소/좌표/행정구역)은
`kor-travel-geo` v2 REST API 직접 호출(`docs/integrations/kor-travel-geo.md`), feature
데이터는 kor-travel-map OpenAPI HTTP 계약(ADR-026). 열린 결정 8건은
`docs/architecture/geocoding-open-decisions.md`(잠정값으로 진행).
**문서 충돌 정정** (2026-06-02 codex) — `agent-guide`, `local-dev`, `architecture`
등에 남아 있던 ADR-024 이전 WSL git 모델, ADR-015 이전 Kakao/marker-wrapper 표현,
ADR-025 이전 `kor_travel_geo` in-process 검색 표현을 정정.
**T-062 운영 게이트 확인/적용** (2026-06-02 codex) — GitHub Actions secret은
`0`개가 의도된 상태다. `OPENAI_API_KEY`는 쓰지 않는다. `codex-pr-review` /
`codex-pr-monitor`는 외부 API 호출 없이 review reminder만 남기도록 변경. `main`에는
repository ruleset `main-pr-only`(id `17146781`)를 적용했다(PR 필수, squash-only,
linear history, force push/deletion 차단, bypass 없음). Classic branch protection은
없다. required status check는 path-filtered workflow가 docs-only PR을 막을 수 있어
aggregate gate 설계 뒤 적용한다.
**로컬 dev 포트 고정** (2026-06-02 codex) — API `12501`, Web `12505`, Dagster `9023`.
`scripts/dev-up.sh`가 해당 포트를 점유한 프로세스를 종료하고 같은 포트로 다시 올린다.
프론트 실행은 계속 WSL ext4 미러 기준이며, Playwright e2e만 Windows에서 실행한다.
**RustFS / Docker app 포트 고정** (2026-06-03 codex) — RustFS API `12101`, console
`12105`. `scripts/docker-app.sh`가 Docker app build/up/down/status/logs/smoke를
제공하고, 시작 전 API `12501`, Web `12505`, RustFS `12101`/`12105` 점유 항목을
정리한다. `scripts/docker-app-smoke-test.sh`는 호환 wrapper다.
**kor-travel-map 연동 포트 고정** (2026-06-03 codex, 2026-06-12 갱신) —
`kor-travel-map` 독립 프로그램의 API/Admin API는 `12301`을 기준으로 문서화한다.
Pinvi가 직접 소유하지 않는 서비스이므로 실행/검증은 그쪽 저장소 런북이 권위다.
**kor-travel-map 최신 main 계약 반영** (2026-06-04 codex) — 최신 `kor-travel-map`
`main`의 `openapi.user.json` / `openapi.json`을 확인해 ADR-026을 추가했다.
Pinvi ↔ kor-travel-map은 더 이상 함수 직접 호출이 아니라 OpenAPI HTTP 계약(API/Admin API
`12301`)이다. `feature` / `provider_sync` schema 소유권은 그대로
kor-travel-map에 있고, Pinvi는 `feature_id` + snapshot만 저장한다.
**KASI 특일/출몰시각 계약 추가** (2026-06-04 codex) — `python-kasi-api`를 통해
특일 계열 5개 dataset을 하루 1회, 과거 6개월~~미래 18개월 범위로 upsert한다.
삭제는 없다. POI 생성 시에는 좌표와 방문일로 "위치별 해달 출몰시각 정보조회"를
1회 호출해 `app.trip_poi_rise_sets`에 저장한다.
**T-067 KASI 구현 완료** (2026-06-05 codex) — `apps/etl`에
`pinvi_kasi_special_days` asset과 `kasi_poi_rise_set_job`을 추가했고, API는 POI
생성 시 `app.trip_poi_rise_sets` 초기 row를 만든다. kor-travel-map 연계 없이
`python-kasi-api` + `DATA_GO_KR_SERVICE_KEY`만 사용한다.
**Production URL 확정** (2026-06-05 codex) — 운영 API는
`https://pinvi-api.example.com`, 운영 Web은
`https://pinvi.example.com`다. Google 승인된 JavaScript 원본은 Web origin,
OAuth redirect URI는 API origin의 `/auth/oauth/google/callback`이다. CORS는 Web
origin만 허용하고, 운영 cookie는 `PINVI_ENVIRONMENT=production`으로 Secure를
강제한다.
**T-070 Sprint 2 잔여 마감** (2026-06-05 codex) — `email_queue` SKIP LOCKED
worker batch, 비밀번호 재설정 요청/확정 API, `api_call_log` httpx event hook
통합 테스트를 추가했다. `.github/workflows/api.yml`은 PR에서 `pytest
tests/integration -q`를 실행한다. Google OAuth client id는 네 Pinvi worktree의
로컬 `.env`에 반영했다.
**T-063 maplibre consumer sync 완료** (2026-06-05 codex) — `maplibre-vworld-js`
PR #46(`docs/consumer-feature-catalog.md` 정합화, `build-and-test` green, merge
`f1dd74b9`)를 머지했고, Pinvi §6/§11.1 snapshot과 Sprint 4 라이브러리 선행
조건을 완료 처리했다. 실제 `maplibre-vworld` dependency pin/import/e2e는 PR-C
frontend 구현에서 처리한다.
**T-065 aggregate CI gate 적용** (2026-06-05 codex) — 모든 PR에서 실행되는
`Aggregate CI gate` workflow를 추가했다. `api` / `web` / `etl`은 path filter를
유지하고, aggregate gate가 변경 파일 기준으로 필요한 check만 기다린다. `main-pr-only`
ruleset required status check는 `Aggregate CI gate`로 적용한다.
**T-071 Google OAuth 로그인 UI 연결** (2026-06-05 codex) — 로컬
`PINVI_GOOGLE_OAUTH_CLIENT_ID` 반영 후 로그인 화면에서 `/auth/oauth/providers`를
조회해 Google 버튼을 활성화한다. `/auth/oauth/google/start`는 envelope 응답으로
authorize URL을 반환하고, PKCE verifier는 DB 평문 저장 없이 `state` + 서버 secret으로
재생성한다.
**T-072 Google OAuth 실패 UX** (2026-06-05 codex) — Google callback 실패는 API JSON
오류 대신 Web `/login?error=...`로 303 redirect한다. 로그인 화면은 `error` code를
고정 한국어 메시지로 매핑하고, 임의 `error_description`은 화면에 그대로 노출하지 않는다.
**T-073 Google OAuth profile 연결/해제 UI** (2026-06-05 codex) — `/auth/me`가
`has_password`와 `oauth_identities`를 반환하고, `/profile`에서 Google 연결 상태 확인,
연결 시작, 해제를 수행한다. 소셜-only 계정은 비밀번호 설정 전 Google 해제를 409로
차단한다.
**T-074 PR-C frontend 지도 shell** (2026-06-05 codex) —
`maplibre-vworld`를 `digitie/maplibre-vworld-js` commit `f1dd74b9...`의 GitHub
archive tarball로 pin하고
`/trips/map-shell`에서 `VWorldMap` / `ClusterLayer` / `MakiMarker` / `Popup`을
실제 import한다. feature 조회는 연결하지 않았고, Windows Playwright smoke에서
`/features/in-bounds`와 kor-travel-map API `12301` 미호출을 확인했다.
**T-075 Trip / notice plan 사용자 shell** (2026-06-05 codex) — kor-travel-map feature
조회 없이 공용 API client에 `/trips` / `/notice-plans` 사용자 endpoint를 추가하고,
Web `/trips`와 `/notice-plans` route, 사용자 navigation shell, 빈 상태, Trip 생성,
notice plan copy action을 연결했다. Windows Playwright smoke에서 `/features/*`와
kor-travel-map API `12301` 미호출을 확인했다.
**T-110 Admin Grafana iframe embed** (2026-06-05 codex) — `/admin/grafana`에
anonymous viewer용 Grafana iframe shell을 추가하고 `NEXT_PUBLIC_GRAFANA_URL`,
`NEXT_PUBLIC_GRAFANA_DASHBOARD_PATH`, Web `frame-src` CSP를 문서/환경변수와 맞췄다.
Grafana 컨테이너/provisioning 본체는 Sprint 5 인프라 작업으로 남겼다.
**T-109 한국 전용 geofencing FastAPI fallback** (2026-06-05 codex) —
`PINVI_GEOFENCE_*` 환경변수와 `GeofenceMiddleware`를 추가했다. 기본 비활성이고,
활성 시 `CF-IPCountry` 기반으로 KR 외 요청을 451로 차단한다. health/docs 우회와
access token `sub` → `app.users.roles` DB 조회 기반 운영자 우회를 포함한다.
**T-115 Backup snapshot foundation** (2026-06-06 codex) — `scripts/backup-db.sh` /
`scripts/restore-db.sh`, `GET /admin/backup/snapshots`,
`POST /admin/backup/snapshot`, Web `/admin/backup` snapshot 목록/수동 trigger를
추가했다. Sprint 5 1차 snapshot foundation이며, 핫스왑 schema-swap cut-over와
`RestoreHotswapDialog`는 T-111에서 완료했다.
**T-116 OAuth provider 범위 정리** (2026-06-06 codex) — 현재 OAuth provider는
Google만 활성이다. `/auth/oauth/providers`는 Google만 반환하고, Naver/Kakao는 미래
작업(T-122)으로 보류한다.
**T-117 회원가입 약관 동의** (2026-06-06 codex) — `POST /auth/register`가 필수
4종 동의(`tos`, `privacy`, `lbs_tos`, `location_collection`)를 요구하고,
가입 트랜잭션 안에서 `app.user_consents`에 저장한다. `/signup` 화면은 필수 전체
동의와 선택 `marketing` 동의를 제공하고, 필수 동의 전 제출을 막는다.
**T-118 Google OAuth 계정 매칭 UX** (2026-06-06 codex) — Google OAuth login은
같은 이메일의 로컬 계정을 자동 연결하지 않고 `OAUTH_ACCOUNT_LINK_REQUIRED`로
안내한다. profile link-mode 충돌은 `/profile`로 돌아와 사용자 메시지를 표시한다.
Naver/Kakao는 계속 T-122 미래 작업이다.
**T-119 회원 관리 Admin 보강** (2026-06-06 codex) — `/admin/users` 목록은 `q`
검색과 상태 필터를 함께 적용하고, 상세는 기본 이메일 마스킹 상태로 응답한다.
`reveal=true` + 사유가 있을 때만 원본 이메일을 반환하며 `user.reveal_pii` audit과
최근 audit 목록을 상세 UI에 표시한다.
**T-120 여행계획 Admin 목록/상세/상태 관리** (2026-06-06 codex) —
`/admin/trips` 목록은 `q` 검색, 상태/공개범위/owner 필터와 day/POI/companion/share
count를 제공한다. 상세는 companion/share metadata와 최근 audit을 표시하고, 상태
변경은 `access_reason` 필수 + `trip.update_status` audit으로 기록한다.
**T-121 POI Admin 목록/상세/연결 상태 관리** (2026-06-06 codex) —
`/admin/pois` 목록은 `q` 검색, `trip_id`, `has_broken_link` 필터와 owner 이메일
마스킹을 제공한다. 상세는 `feature_snapshot`, 일정/비용/메모/URL, 추가자 마스킹,
최근 audit을 표시한다. 연결 상태 변경은 Pinvi 로컬 `feature_link_broken_at`만
수정하고 `poi.update_link_status` audit으로 기록한다. feature re-link는 kor-travel-map
client 준비 후로 유지한다.
**T-123 문서 정합 일괄 정정** (2026-06-06 codex) — README/API index의
`GET /search`·`/health/external` 누락을 보강하고, OAuth는 Google-only + Naver/Kakao
future provider 표현으로 맞췄다. share link URL은 `PINVI_WEB_BASE_URL` 기반으로
수정했고, zoom 하한 5, dangling `release-plan.md` 링크, `kor-travel-geo` 오타,
agent-guide 잔여 bullet/trailer를 정리했다.
**T-149 Gemini 책임 목록 정정** (2026-06-06 codex) — README/AGENTS/CLAUDE/SKILL과
`docs/integrations/README.md`에서 본 저장소의 현재 책임을 `AI companion 호출 계약`으로
표현했다. Gemini/Claude/Codex provider 구현은 ADR-020에 따라 별도
`kor-travel-concierge` repo 책임이다.
**T-150 계획/추적 문서 정합화** (2026-06-06 codex) — Sprint 1/3/4/5 status를 최신
main 기준으로 맞추고, Sprint 5 ETL provider asset 계획을 kor-travel-map 책임으로 정정했다.
`resume.md`의 박힌 ADR 목록은 ADR-031까지 갱신했고, stale ADR 후보는 T-151/T-148
후속으로 재분류했다.
**T-151 미기록 ADR 백필** (2026-06-06 codex) — 인증 토큰(ADR-032), Admin
RBAC(ADR-033), Admin audit hash chain(ADR-034)을 구현 기준으로 박고, Sprint 문서의
남은 번호 미배정 placeholder를 번호 없는 후속 후보/구현 기준으로 정리했다.
**T-143 지도/소셜 문서 정정** (2026-06-06 codex) — `frontend.md`의 폐기된 지도
어댑터 표현, 로그인 디자인 문서의 Naver/Kakao 버튼 예시, 통합/data-source 인덱스의
OAuth provider 범위, MCP 문서의 in-process geocoding 호출 표현을 최신 기준으로 정리했다.
**T-147 잔여 문서 정정** (2026-06-06 codex) — KASI rise/set은 POI 생성 당시
snapshot 기준으로 1회 저장하고 날짜/좌표 변경 시 자동 재조회하지 않는다고 명시했다.
`docs/integrations/gemini.md`의 partial unique index는 PostgreSQL `CREATE UNIQUE INDEX
... WHERE deleted_at IS NULL` 문법으로 고쳤다.
**T-142 geofence/admin 정합** (2026-06-06 codex) — FastAPI geofence admin 우회를
토큰 `roles` claim이 아니라 access token `sub` → `app.users.roles` DB 조회 기준으로
바꾸고, Cloudflare Tunnel 기본 운영에서 nginx GeoIP2는 선택 계층임을 문서화했다.
**T-144 여행/장소 검색 UX + 내보내기 설계** (2026-06-06 codex) — `GET /trips` 검색
파라미터, `/features/search` 장소 검색 경계, future `/search` bucket 설계,
print/PDF/GPX 내보내기 계약과 Web 컴포넌트 책임을 문서화했다.
**T-145 backup schema-swap 확정** (2026-06-06 codex) — ADR-022 핫스왑 restore에서
신규 DB instance 방식을 폐기하고, 동일 Postgres database의 `app_restore_<ts>` →
`app` schema-swap 정책으로 확정했다. cut-over는 near-zero downtime(30~90초 목표)
write drain + schema rename + API/Web restart다.
**T-128 실시간 협업 백엔드 설계 + WS 계층** (2026-06-06 codex) — ADR-035로 단일
프로세스 in-memory WebSocket broker 모델을 확정하고, `WS /ws/trips/{trip_id}` 인증/
권한/presence 및 Trip/POI mutation broadcast를 구현했다. 수평 확장 broker는 후속 ADR
대상이다.
**T-138 사용자/보안 스키마 보강** (2026-06-06 codex) — 실제 코드에는 이미 반영된
`users.password_hash/nickname/gender/birth_year_month/residence_sigungu_code/email_status`
문서 drift를 고치고, PIPA 침해 대응 foundation인 `app.security_incidents` 모델,
Alembic 0007, 통합 테스트를 추가했다.
**T-139 동반자/댓글 정합 보강** (2026-06-06 codex) — owner-only 동반자 초대/삭제,
기존 user 이메일 매칭, `trip_invite` email_queue 적재, `app.trip_comments` 모델/
Alembic 0008, 로그인 사용자 댓글 API, 공유 토큰 owner-only 경계와 `comment`
visibility 의미를 구현했다.
**T-140 여행 예산 정합 보강** (2026-06-06 codex) — `trip_day_pois`/`notice_pois`
예산 금액 nonnegative와 currency 대문자 3글자 제약을 추가하고, POI create/update가
`budget_amount`/`actual_amount`/`currency`/`user_url`을 실제 저장하도록 연결했다.
추천 plan copy는 `budget_amount`/`currency`를 보존한다.
**T-141 trip↔지역 구조적 연결** (2026-06-07 codex) — `app.trips`에
`primary_region_code`/`primary_region_source`를 추가하고, Trip API/Admin/Zod schema가
구조화 지역 키를 반환하도록 맞췄다. POI `feature_snapshot`의 region code는 비어 있는
trip primary region을 `poi_snapshot` source로 보강한다.

## 다음 한 작업

> **갱신 (2026-06-28, codex)**: T-240 `pinvi_pii_retention` Dagster job을 완료했다.
> 다음 작업은 **T-241 `pinvi_location_log_archive` Dagster job**이다. 기능 구현 Task는 단위
> 검증을 로컬 WSL ext4 미러에서 수행하고, PR 생성 후 사용자 지시대로 e2e/CI 확인과 merge까지
> 진행한다. 신규 Task 진입 전 최근 2일 PR 리뷰 코멘트를 다시 확인한다.

> **갱신 (2026-06-16, claude)**: Expo/web 공용 코드 정리 — `apps/web/lib` 순수 로직 16개 +
> 마커 스타일을 `@pinvi/domain`(신설)으로 모음, markerPalette↔design-tokens 중복 통합. 검증
> typecheck/Vitest 68/build/lint/e2e 52 전부 green. maplibre-vworld-react 이슈 9건 등록
> (digitie/maplibre-vworld-react #2~#10). Expo 앱 추가구현 계획은
> `docs/architecture/expo-implementation-plan.md`로 정리했다. maplibre 이슈 #3(키 주입 훅)
> 해소에 맞춰 **백엔드 `GET /mobile/vworld/token`(server-issued VWorld 키) + 인증 dep Bearer
> 수용을 구현**했다. **모바일 기준 Expo SDK를 53 → 56으로 상향**(ADR-043 갱신). **Sprint M-1
> 활성화 완료(2026-06-16)**: `apps/mobile`을 root workspaces 등록 + Expo SDK 56 의존성 설치
> (`package-lock.json` 갱신, 535 packages), `apps/mobile` typecheck 통과, 전 workspace
> typecheck/lint/web build/Vitest 68 green. (web CI `npm ci`가 이제 Expo 트리 설치 — ADR-041
> 활성화.) **EAS 빌드 준비 완료**: `expo-doctor` 21/21(newArchEnabled 제거/metro/react 단일화).
> **EAS Android development build 성공(2026-06-16)**: EXPO_TOKEN으로 EAS 프로젝트
> `@digitie/pinvi` 생성(projectId app.json 기록), 1차 빌드는 minSdk 23<24(SDK 56 요구)로 실패 →
> **minSdk 24 수정 후 재빌드 성공**(build `c195bd46`, APK 산출
> `expo.dev/artifacts/eas/gGm7b6xYaS3aKLxTn0YIhA-KqHW46HNQZUBensU4gl8.apk`).
> **다음 단계**: dev client(APK) 설치 → 인증 화면 → 지도(maplibre `tileUrlTransform` +
> `/mobile/vworld/token` 결선) → 핵심 화면.

> **갱신 (2026-06-13, claude)**: Expo `apps/mobile` 구조 스캐폴드(ADR-041) + Docker
> 진입 경로 docker-manager화(ADR-040)를 한 PR로 머지했다. Expo 다음 단계는 **Sprint M-1
> 활성화** — `apps/mobile`을 root workspaces에 등록 + `npm install`/`expo install` + 화면
> 구현 + EAS (`apps/mobile/README.md`). Docker는 `kor-travel-docker-manager` 기동이 1차,
> `scripts/docker-app.sh`가 폴백(`docs/runbooks/docker-app.md` §0).

> **갱신 (2026-06-10)**: 기존에 여기 있던 "Sprint 4 PR-B2 / PR-C / PR-D" 후보는
> 모두 완료됐다(지도 UI·trip 상세·POI·협업·E2E·CI 전부 머지). 현재 비의존 후보:

우선순위 후보(kor-travel-map 비의존 작업 우선):

1. ~~**T-106 Telegram 알림 채널**~~ — **Sprint-4 스코프 완료** (#160~#168: client·target CRUD·알림 hook·
   관리 UI·outbox·trip 링킹·trip-link UI). **남은 후속(별 스코프)**: weekly/daily summary Dagster(§7,
   Sprint 5 ETL — 날씨/유가 kor_travel_map 의존), per-user 봇 토큰 vault(현재 단일 시스템 봇).
2. **T-108 운영 배포 자동화** (Sprint 6, ADR-023/ADR-039) — Odroid M1S + N150
   노드 로컬 checkout/build + backup/restore 기반 수동 대체 운영.
3. **kor_travel_map 연동 cutover — ✅ 완료** — T-181(client, #170) + **T-173/174/176/178**(feature read
   라우터 cutover, #171) + **T-175**(trip view batch + `etl_bridge` 제거, #172) + **T-180**(admin
   HTTP client + admin base 12301 정정, #173) + **T-179 백엔드**(`/admin/feature-requests`
   검토→승인/거절 + kor_travel_map change API 릴레이 + audit, #174) + **T-179 web UI**(검토 큐 화면 + 승인/거절,
   2026-06-11). **남은 cross-repo 의존**: §7 합의 5건(review_mode/idempotency/출처태깅/admin인증/
   closure)은 kor_travel_map T-217c 회신 대기 — Pinvi는 문서화된 기본값으로 동작, 확정 시 호출부 조정.
4. **보류: future provider** — T-122 Naver/Kakao OAuth (현재 런타임 provider는 Google만).
5. **T-211 kor_travel_map `curated_features` import — 계약 대기**: Pinvi-native 큐레이션은
   유지하면서, kor_travel_map curated feature 1건을 Pinvi curated plan 1건으로 1:1 복사하는
   후속 흐름. 상세 REST path/schema/idempotency/refresh 정책 확정 후 구현.

## 릴리즈 로드맵

| 버전      | Sprint        | ETA                   | 핵심                                                                     |
| --------- | ------------- | --------------------- | ------------------------------------------------------------------------ |
| `v0.1.0`  | Sprint 4      | released (2026-06-13) | 지도 + `vworld-map-web` + live feature read + CI/CD 재활성               |
| `v0.2.0`  | Sprint 5      | +1                    | 실시간 + ETL + Grafana embed + Backup 1차                                |
| `v1.0.0`  | Sprint 6      | +2                    | MCP 외부 인터페이스 + Backup 핫스왑 UI + Korean geofencing + Odroid+N150 |
| `v1.1.0+` | post-Sprint 6 | 후속                  | PWA / 푸시 / kor-travel-concierge (별 repo)                              |

## 진척도

- [x] git 흐름 정리 (v1 보존 / main 골격 재시작) — T-000
- [x] README / CLAUDE / AGENTS / SKILL — T-001
- [x] docs/architecture / agent-guide / dev-environment — T-002
- [x] docs/decisions (ADR-001 ~ ADR-010) — T-003
- [x] docs/journal / resume / tasks — T-004
- [x] docs/data-model / postgres-schema / test-strategy — T-005
- [x] docs/kor-travel-map-integration — T-006
- [x] docs/sprints/README + SPRINT-1 ~ SPRINT-6 — T-007
- [x] docs/spec/v8/ 6편 적용 노트 — T-008
- [x] docs/design/marker-palette + 루트 DESIGN.md / airbnb-marker-palette.html 복원 — T-009
- [x] docs/architecture/frontend.md (Next.js + Expo 공용 monorepo) — T-010
- [x] docs/architecture/user-location.md (Geolocation + expo-location) — T-011
- [x] docs/architecture/notice-plans.md (v1 추천 plan 도메인 이전) — T-012
- [x] v1 자산 전수 조사 + 매핑 매트릭스 (`docs/v1-to-v2-mapping.md`) — T-013
- [x] docs/api/ 11개 신규 (auth/users/trips/pois/features/notice-plans/storage/admin/public/regions/health/websocket + README + common) — T-014
- [x] docs/integrations/ 9개 신규 (resend/social-login/gemini/telegram/kakao-map/sentry/loki + README) — T-015
- [x] docs/runbooks/ 7개 신규 (local-dev/docker-app/etl/admin/file-storage/odroid-docker + README) — T-016
- [x] docs/compliance/ 4개 신규 (lbs-act/pipa/data-policy + README) — T-017
- [x] docs/conventions/ 6개 신규 (coding-style/database/testing/geospatial/normalization + README) — T-018
- [x] docs/architecture/ 5개 추가 (map-marker-design/youtube-travel-intelligence/mcp-tools/dagster-etl-bridge/api-contract) — T-019
- [x] AI agent 진입 절차 강화 (README/AGENTS/CLAUDE) — T-020
- [x] Sprint 4까지 PR 리뷰·수정·머지 운영 runbook + 5분 주기 PR 감시 — T-023
- [x] Sprint 1 진입 PR (apps + packages scaffolding) — T-030
- [x] GitHub Actions secret / branch protection 적용 상태 확인 — T-062
- [x] 최신 main 기준 문서 충돌 정정 — T-064
- [x] 최신 kor-travel-map/kor-travel-geo/KASI 계약 문서 반영 — T-068
- [x] production API/Web URL + OAuth/CORS 보안 문서화 — T-069
- [x] KASI 특일/POI 출몰시각 Dagster 구현 — T-067
- [x] Sprint 2 잔여 마감(email queue/reset/api_call_log/integration CI) — T-070
- [x] Google OAuth profile 연결/해제 UI — T-073
- [x] PR-C frontend 지도 shell dependency pin/import/e2e — T-074
- [x] Trip / notice plan 사용자 shell — T-075
- [x] Admin Grafana iframe embed — T-110
- [x] 한국 전용 geofencing FastAPI fallback — T-109
- [x] Backup snapshot foundation + `/admin/backup` 1차 UI — T-115
- [x] OAuth provider 범위 Google-only 정리 — T-116
- [x] 회원가입 약관 동의 화면 + `user_consents` 저장 보강 — T-117
- [x] Google OAuth 계정 매칭 / profile 연결 UX 보강 — T-118
- [x] 회원 관리 Admin 검색/상세 audit UX 보강 — T-119
- [x] 여행계획 Admin 목록/상세/상태 관리 — T-120
- [x] POI Admin 목록/상세/연결 상태 관리 — T-121
- [x] 문서 정합 일괄 정정 — T-123
- [x] Gemini 책임 목록 정정 — T-149
- [x] 계획/추적 문서 정합화 — T-150
- [x] 미기록 ADR 백필(auth-token/RBAC/audit-chain) — T-151
- [x] 지도/소셜 문서 정정(Google-only, kor-travel-geo stack) — T-143
- [x] 잔여 문서 정정(rise/set, Gemini partial unique index) — T-147
- [x] geofence admin 우회 RBAC 소스 정정 + nginx 티어 정리 — T-142
- [x] 여행/장소 검색 UX + 내보내기(PDF/GPX/print) 설계 — T-144
- [x] backup 핫스왑 동일호스트 schema-swap 확정 — T-145
- [x] 실시간 협업 백엔드 설계 + WS 계층 — T-128
- [x] `users` 누락 컬럼 문서 정합 + `security_incidents` 테이블 추가 — T-138

## 다음 ADR 후보

- Sprint 5 진입 시 — optimistic lock 세부 분리, Pinvi Dagster `app` job,
  Loki/Grafana embed 정책이 구현 결정으로 필요하면 ADR-037부터 배정

## 박힌 ADR

- ADR-001 ~ ADR-009: v2 시작 결정
- ADR-010: SPEC V8 채택
- ADR-011: Frontend 스택 + Next.js / Expo 공용 패키지 구조
- ADR-012: 사용자 위치 정보 획득 (Geolocation + expo-location)
- ADR-013: Notice plan 도메인 v1 → v2 이전 + 명명 분리
- ADR-014: v1 자산 전수 조사 + 누락 항목 일괄 반영 + 문서 일관성 정리
- ADR-015: 지도 클라이언트 변경 (Kakao Maps SDK → `maplibre-vworld-js`)
- ADR-016: AI 에이전트 도구 다중 지원 — `AGENTS.md` ↔ `CLAUDE.md` 동기 정책
- ADR-017: CodeGraph 인덱스 + agent별 고정 worktree 운영
- ADR-018: 한국 전용 서비스 — geofencing 안전망
- ADR-019: Pinvi MCP 외부 인터페이스 서빙(read-only)
- ADR-020: T-107 Gemini AI Companion 별도 서비스 분리
- ADR-021: GitHub Actions CI/CD 재활성화
- ADR-022: Backup / Restore 핫스왑 정책
- ADR-023: 운영 하드웨어 확장 — Odroid M1S + N150 16GB 병행
- ADR-024: NTFS worktree = git source of truth + WSL ext4 일회용 테스트 미러
- ADR-025: 사용자 대면 geocoding은 `kor-travel-geo` v2 REST API 직접 호출
- ADR-026: Pinvi ↔ `kor-travel-map`은 최신 OpenAPI HTTP 계약으로 전환
- ADR-027: kor-travel-map 통합은 운영급 HTTP 서비스로 확정
- ADR-028: 정규 `feature_id` 포맷은 kor-travel-map `make_feature_id` 출력
- ADR-029: `notice_plans` 명칭 충돌 해소 — 큐레이션은 `curated_trip_plans`
- ADR-030: 외부 API 규약 정본
- ADR-031: POI delete 정책(soft) + `trip_day_pois.feature_id` nullable
- ADR-032: 인증 토큰 기준(access JWT + httpOnly cookie)
- ADR-033: Admin 권한은 `users.roles[]` + 서버 dependency
- ADR-034: Admin 감사 로그 append-only hash chain
- ADR-035: Trip WebSocket in-memory broker
- ADR-036: Curated trip plan 자체 큐레이션 + kor_travel_map `curated_features` import + nullable feature link
- ADR-037: 로컬 고정 포트 재배정 (5432/12101/12105/12301/12501/12505)
- ADR-038: HTTP rate limit은 운영에서 Postgres 고정-window 버킷 사용
- ADR-039: 운영 노드 간 Postgres streaming replication 미사용
- ADR-040: Docker 빌드/실행은 kor-travel-docker-manager 1차 + `scripts/docker-app.sh` 폴백
- ADR-041: Expo `apps/mobile` 구조 스캐폴드 — 활성화는 Sprint M-1
- ADR-042 ~ ADR-048: 로컬 포트 재정렬, Expo/mobile 지도 기준, Web `vworld-map-web`,
  운영 도메인 비노출, `kor-travel-geo` v2 공개 API key 재사용 계약

## 운영 지시

- Sprint 4 완료 전까지 새 PR은 `docs/runbooks/pr-review-sprint4.md` 기준으로
  리뷰 → 상세 코멘트 → 코드 수정 → 기반 라이브러리 sync → 검증 → 머지를 반복한다.
- `.github/workflows/codex-pr-review.yml`이 PR 생성·전환·새 commit 이벤트에서,
  `.github/workflows/codex-pr-monitor.yml`이 예약/수동 보정 감시에서 외부 API key 없이
  최신 head SHA review reminder 마커를 확인한다. 실제 리뷰는 에이전트 또는 사람이
  MCP 설정(CodeGraph / Playwright / Sequential Thinking / Telegram)으로 수행한다.

## 차단 사유 / 결정 대기

- required status check는 `Aggregate CI gate`로 적용
- T-130 `/public/*`은 완료. 앱 내부 공통 rate-limit 미들웨어만 T-195 후속.

## 2026-11-20 — API·ETL 전체 사용 shared Python graph 정렬

- API/ETL은 `uv lock --upgrade`로 전체 graph를 갱신하되 실제 사용하는 Common76 catalog 교집합을 exact 선택했다. guard는 immutable `694b814ce625778d31b6aa57b8ae2c8c4f22a752`의 `--strict-python-application --constraints build-constraints.txt --python-build-tools --python-version 3.12`를 소비한다. consumer merge 전에 이 head의 canonical main ancestry를 확인한다.
- AWS SDK/core는 이번 batch의 `1.44.7`로 고정했다. 이후 릴리스를 추적하지 않는다. 미사용 psycopg3를 추가하지 않았고 ETL Dagster `1.13.24`/postgres `0.29.24` 및 psycopg2-binary `2.9.13`은 유지한다. Common Python ref `67efe2e546ecef41e54a866bf4862d608ace343d`도 유지하고, KASI Git 입력은 canonical `4259e574468435355be79d3fe85b394249ab1989`로 맞춘다.
- build isolation의 pluggy/tomlkit, ETL setuptools를 catalog에 맞췄다. Docker API/ETL과 ETL CI의 pip bootstrap은 `pip==26.3`과 **실제 `--constraint` 입력**을 함께 소비한다. 앱 lock에 installer 전용 package를 추가하지 않는다. `--build-constraint`만으로 bootstrap pip가 설치된다고 주장하지 않는다. 기존 installer/lock 계약 테스트가 bootstrap과 guard 입력도 결박한다.
- 로컬 독립 Python3.12.13 환경에서 초기 API unit 2,365 PASS/기존 9 skip, ETL 82 PASS, Mypy 292 files, 양쪽 Ruff/pip check가 통과했다. 최종 AWS patch/tooling delta 후 API lock·provenance·storage 105 PASS, ETL lock 11 PASS, 양쪽 constrained wheel build와 실제 설치본 교집합 Common76 guard failing=0이다. 초기 ETL focused 실패는 새 `--constraint`가 포함된 실제 명령의 기존 literal 기대를 누락한 한 곳으로, 기대를 실제 계약에 맞춘 뒤 11 PASS를 확인했다.
- API app/ETL 구현, DB schema/Alembic, contracts, web/mobile/Map 및 Common frontend tgz bytes는 a041 기준과 동일하다. 이 기록은 source/로컬 설치 검증이다. 실제 accepted 런타임은 a041/SDK625이며 UI는 a049를 유지한다. 새 source normal/native/public SDK QA는 CI·merge 이후 별도로 수행하고, mobile EAS는 NOT_RUN이다.
