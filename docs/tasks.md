# tasks.md — 활성 작업

- [/] T-FOREST-DIRECT — 숲·산 장소를 kor-travel-forest에서 직접 읽는다(ADR-088). 남은 것: forest #50과 이 변경 배포 → 서비스 토큰 설정 → 휴양림·탐방로
  상세, 저장된 여행, 검색, 지도 확인. Map에서 숲·산을 지우는 일은 그 뒤이고 앞 조건은 [연동 문서](integrations/kor-travel-forest.md) 5절에 있다.

- [/] T-FOREST-SAVED-SITES — 휴양림의 저장된 번호와 지도의 대표를 같은 곳으로 알아본다(forest #58과 짝, 배포 순서는 무관). 다른 자료의 이름으로 찾아도 대표가 앞에
  온다. 모바일 앱의 여행 정보와 장소 편집은 고치기 시작한 때의 version으로 저장한다. 운영자 화면의 계정 표시를 작업 기록과 같은 기준으로 맞춘다. 남은 것: 병합 → 배포.

- [/] T-ADMIN-LOGIN-COLOR — 관리자 로그인과 첫 비밀번호 화면에 메뉴 색을 쓴다([설계](execplan/pinvi-admin-menu.md#로그인-색)). T-COMMON-114와 함께 낸다. 남은 것: 병합 → 배포.

- [ ] T-FOREST-SAME-PLACE-FEE — 관광공사나 고캠핑 번호로 연 상세에도 같은 곳인 휴양림의 이용료를 보인다. 지금은 숲·산 번호로 열 때만 양쪽 정보가 함께 보인다.

- [x] T-FOREST-MAP-NOTICE — forest가 답하지 않은 지도 응답(`degraded_sources`)에 "일부 장소를 불러오지 못했습니다."와 "다시 시도"를 기존 오류 자리에 보인다. 전부
  실패했을 때의 문구는 그대로 두고, `truncated`만 참일 때는 쓰지 않는다. 화면 캡처를 남긴다.

- [x] T-FOREST-CURATION-IMPORT — 추천 여행 가져오기와 새로고침이 forest의 추천 명단도 읽는다. 명단 조회가 있는 forest를 먼저 배포한다.

- [x] #946 — Pinvi 좌표로 Weather에 직접 연결하고 Map 날씨 경유와 전용 작업을 종료했다(ADR-087).

- [x] Map #1678(`61ee6a9d`) 서비스·전체 명세와 지문을 동기화하고 휴게소·연결 주유소의 공식 메뉴 일치 여부를 검증했다.

- [x] T-REST-AREA-AI-PICKS — 상세 추천과 미확인 목록 분리, 여행 지도 사진 크기 조정 및 모바일 패치 버전 정렬.

- [x] T-REST-MENU-FORWARD — 휴게소·연결 주유소의 방향별 추천명 전달과 Map #1677(`9568b601`) 계약 동기화 완료. 운영 반영은 별도다.

2026-11-12 공개 UI 공통화 후속: Dialog/ConfirmDialog 자체 모달 엔진을 공통 Radix 어댑터로 이관하고 useModalDialog를 정리했다. 기존14행동cases와 추가회귀 유지, AppShell 더보기 common Popover6casesPASS. 새공통overlayProps/unstyled pack 대기 및 실제브라우저 initial-panel ShiftTab 회귀1건이 남는다. 과거전체493/1·203/6/4는 최종PASS가 아니며 새pack후전체재검증필수. 상세 docs/reports/common-unification-20261111.md.

2026-11-11 공통 이관 checkpoint: 지도 source9a의 core1.0.1/web1.0.3/RN1.0.1과 Lightning CSS1.33.0+nativecss.fix.3 동일 tgz 실제 설치·lock/원장 SHA512 일치. 웹/모바일 타입·lint 및 Doctor482/45files 진단0. Android/iOS/Web export와 SDK58 N150375/1280px 로그인·글꼴 스모크PASS. 웹 unit493PASS/1FAIL은 최종 common LoginForm 자동완성 수정 pack 대기. 최종 common 정책·clean ci/build/e2e·독립2리뷰 미완료이며 push/배포 대기. 후속 N150 production buildPASS/E2E203PASS6FAIL(긴 공통Dialog)4SKIP, 별도 실제 canvas3casesPASS. ESLint도 전이까지10.14.0 하나로 정리했다. 상세는 docs/reports/common-unification-20261111.md.

- [/] T-COMMON-20261111 — 원 A OCI/ENV source 동등성+validSHA 음성검사 수정, 원 B CI경로 green. 같은 final head 원 A/B closure·actual image CI 확인. SDK4 latest/필수Doctor20·main476 bounded merge 뒤 fresh hosted export/smoke·web CI 확인. C11 actual7종297파일·원장/lock/guard·unit527·type/Doctor0 검증. N150 새 production 전체browser209/0/기존flagSKIP4·canvas3·restore2 PASS. 소비자 독립2리뷰·정확 HEAD CI·merge·부모 go 및 이미지 배포. 근거: docs/reports/common-unification-20261111.md.

- [/] T-H1-HEARTBEAT-PIN — kor-travel-common `088fa94`(py-v0.1.0.dev7 — 재시작 고리 수정 포함) 핀으로 Dagster 이미지에 `kortravelcommon.heartbeat`·`dagster_heartbeat`를 싣는다. 남은 것: 머지 → Manager code-server heartbeat 전환과 함께 배포.

- [x] T-COMMON-UI-0210 — 공용 화면 0.2.12·토큰 0.1.13과 Python dev10으로 웹·모바일·ETL 검사 기준을 맞췄다.

- [/] T-H1-HEALTHCHECK-CURL — Web·API 이미지와 repo compose의 HTTP healthcheck를 curl exec 형식(인터프리터·셸 없음)으로, 30초 이상 주기, 포크하는 서비스에 `init: true`. 남은 것: 머지 → Manager `pinvi-web`·`pinvi-api` healthcheck(포트 12805·12801)·`init: true` 짝 반영과 함께 배포.

- [/] T-E2E-NPM-CACHE — n150 live E2E 러너의 매 실행 fresh `npm ci`(PSI io 80–90% 2분)를 lockfile 설치 키 + 트리 검사로 재사용하고, 설치는 nice/ionice·--prefer-offline, 시작은 `~/io-guard.sh --wait`. 남은 것: 머지 → n150 live catalog 첫 실행이 stamp를 쓰고 다음 실행부터 `playwright_runner_npm=reuse` 확인(journal 조각 `claude-e2e-npm-cache`).
- [/] T-N3-PINVI — n150 개선 회차(odroid 방식): delta 창 hot query·API/code-server py-spy. 위치 감사 outbox drain을 enqueue 깨우기 + 30초 안전망으로, Prometheus multiprocess 파일을 `/dev/shm`(tmpfs)으로. 남은 것: 머지 → pinvi-api 배포 → 1시간 delta·D 상태 표본으로 확인(journal 2026-12-12). 후속 후보: `rate_limit_buckets`의 미사용 `ix_rate_limit_buckets_limit_updated` 제거(HOT 0.1%), Dagster run status sensor tick의 instance 재생성 비용(공용).
- [/] T-DAGSTER-RUN-COST — Common py dev5 채택과 공유 Dagster tick·run 줄이기(outbox 점검 job 통합·in-process, planner 5분, run failure sensor 120초, 인프라 재시도 sensor 하나 = Common T-484a) + pinvi-api Prometheus 정리 진입점 이동. 남은 것: 머지 → API→ETL 배포 → 24시간 뒤 tick/run·sensor 상태 확인(journal 2026-12-12).
- [/] #636/#638 — PR688 일정 수동 전송·사용자 opt-in 일간/주간 예약의 최종 WSL UI·두 전문 적대리뷰·정확HEAD CI 후 일반 merge. 운영·실수신자 전송 없음.
- [/] T-WEATHER-DAILY-DIRECT — Map `daily_summaries` 퇴역 1단계(weather `docs/design/weather-detail-state-cache.md` §9): trip view·해석기의 세 구간 요약을 weather service 표면 직결로(PR #862). 남은 것: 머지 → PinVi 배포(pinvi-api `PINVI_KOR_TRAVEL_WEATHER_SERVICE_TOKEN` 전제) → Map 접근 로그 `sections=daily_summaries` 0건·`sections` 없는 `/nearest` 0건 확인(`docs/integrations/kor-travel-weather.md` §10.6) → Map에 2단계(`T-STATE-WEATHER-DAILY-RETIRE`) 착수 가능 통보.
- [/] T-PLANNER-CONNECT-RETRY — 예약 알림 planner가 API에 연결하지 못했을 때(`httpx.ConnectError`)만 op 안에서 다섯 번까지 다시 시도한다(기다리는 시간은 모두 225초, 다음 tick은 5분 뒤). 끝까지 연결되지 않으면 지금처럼 실패로 남는다. 남은 것: #971 병합 → 배포 → 다음 API 교체 때 경보가 나지 않는지 확인.
- [/] T-ROLLBACK-LABEL — API 이미지의 `io.kor-travel-pinvi.rollback-revision`을 `e7278b467a6063ace093a497135523c968035cc8`로 바꾼다(#982). **병합 직전에 운영 중인 커밋과 같은지 다시 본다.** CI로는 잡지 못한다. 다르면 Manager가 이미지를 바꾸기 전에 멈춘다.
- [/] T-PYTHON-314 — API와 ETL을 Python 3.14로 옮긴다(kor-travel-common T-519). 공용 Dagster host는 3.12 그대로다. 남은 것: #971 병합 → 배포.
- [/] T-COMMON-115 — kor-travel-common Python 1.15.0(제작 커밋 `7f6f163744504348d6eaf96652534814764de77f`)과 UI·tokens 1.13.1(제작 커밋 `3ebe99638ecfca3b2d9dda613569290ab9c6c1dd`)을 채택한다. PR #976 병합(`34a05598`). 남은 것: 배포 → 아이폰 Safari에서 시트를 미는 동작 확인.
- [/] T-COMMON-116 — kor-travel-common Python 1.16.0과 UI·tokens 1.14.0(제작 커밋 `5c0c9b51655e06290fd283132fae2468b701a2de`)을 채택한다. 화면 규칙 위반과 OpenAPI 규약 차이를 함께 정리한다. PR #978 병합(`da35d493`). 남은 것: Map 배포 → PinVi 배포 → 화면 확인.
- [/] T-COMMON-118 — Codex, `agent/common-adoption-1230`. Common #371의 공개 장소 정보 송신 규칙을 Map과 대조하고 웹 지도 상세의 밀기 동작과 첨부 파일 크기 표시를 확인한다.

- [/] T-COMMON-117 — kor-travel-common Python 1.17.0(제작 커밋 `0f6a57c7c04ab7e2afd30380aafa5a2bf91f8ddf`)과 UI·tokens 1.15.1(제작 커밋 `7e2c07a3f4ba627e61fadcf81a8940600516032a`)을 채택한다. 복원 창의 오류 문구, 둘러보기 지도 상세의 "닫기" 글자를 함께 바꾼다. 남은 것: #982 병합 → 배포 → 아이폰에서 상세의 닫기 단추 확인(손가락이 살짝 흔들려도 닫히는지, 길게 밀면 시트만 움직이는지).
- [ ] T-VIEWPORT-FOUR-VALUES — 웹과 모바일이 지도 범위를 `bbox` 대신 `min_lon`, `min_lat`, `max_lon`, `max_lat`로 보내게 한다(`packages/api-client/src/viewport.ts` 한 곳). API는 #978부터 둘 다 받는다. #978이 배포되어 되돌릴 이미지도 네 값을 받게 된 다음 릴리스에서 한다.
- [x] T-ADMIN-LIST-POLISH — PR #978 화면 리뷰에서 남긴 것 셋을 고친다. (1) 모바일 카드로 보이는 목록에서도 "새 목록을 받는 중…"을 보인다(`AdminTable.tsx`). (2) 사용량 제한 화면(`admin/abuse`)은 조회 하나가 실패하면 표 세 곳에 같은 오류가 나온다. 한 번만 보인다. (3) 관리자의 여행·날짜·장소 삭제 창에서 닫기 단추를 제목 오른쪽에 두고, 영향도의 영어 표기를 한국어로 바꾼다. `pois`, `attachments`, `comments`, `poi_policy`, `attachment_policy`와 API가 주는 까닭 문구의 "orphan", "day FK", "POI 문맥"이다. **PR #982에서 고침**.
- [x] T-TIGHT-TIMEOUT-TESTS — 제한 시간이 짧아 부하가 큰 PC에서 실패하는 통합 시험 셋을 고친다. 느린 PC에서도 같은 것을 확인하게 하되 검사를 줄이지 않는다. `test_cache_target_causal_canary.py`의 `test_retryable_remote_failure_preserves_running_run_until_deadline`(1초), `test_api_call_logging.py`의 `test_real_loopback_http_failures_are_batched_in_owned_postgres`(0.05초), `test_dependency_pool_isolation.py`의 `test_slow_geo_with_device_consent_does_not_hold_pool_connections`. 부하 때문이라는 것은 추정이고 재현하지는 않았다. 부하가 낮을 때는 세 번 모두 통과했다. **PR #982에서 고침**: 기다리는 상한을 늘리고, 멈춘 응답을 보는 요청만 짧은 제한을 쓴다.
- [x] T-ADMIN-SERVER-SORT — 관리 목록 20개를 서버가 전체 기준으로 정렬한다([칸과 기본 차례](api/admin.md)). 16개는 PinVi가, 4개(중복 검토, 정합성 문제와 보고서, 수집 작업)는 Map API가 정렬한다. **PR #978에서 고침(병합)**. Map #1738의 API와 이어 네 목록을 확인했다.
- [x] T-ADMIN-POI-MAP-POPUP — 관리자 장소 지도의 휴대폰 폭에서 장소 이름 창이 "일반 지도" 선택 단추를 일부 가린다. 겹치지 않게 한다. **PR #978에서 고침(병합)**: 이름 창이 핀을 피해 지도 안에 선다.
- [x] T-SHEET-SWIPE-TEST — `trip-list-sheet.e2e.ts`의 "상세를 미는 도중 화면이 넓어져도 X로 닫힌다"가 UI 1.13.0에서 실패하는지 확인한다. 화면을 넓히기 전에 상세의 `style.transform`이 `translateY(...)`인지도 본다. **PR #978에서 고침(병합)**: UI 1.13.0에서 실패, 1.13.1에서 통과.
- [x] T-NOTICE-TEST-SCROLL — `expectNoticeClear`가 안내까지 화면을 내린 뒤 재는 것을 관리자 장소 창에서만 하게 한다. 다른 지도에서는 안내가 첫 화면에 있는지도 함께 확인한다. **PR #978에서 고침(병합)**: 관리자 장소 창에서만 화면을 내린다.
- [x] T-TELEGRAM-STOP-DUPLICATE — 텔레그램이 메시지를 받은 뒤 결과를 DB에 적기 전에 API가 멈추면, 보내던 한 조각이 다시 간다(`telegram_notifications.py`의 `process_one`). 고칠 방향의 예: 멈출 때 새 조각을 집지 않고, 보내던 조각의 결과까지 적은 뒤 끝낸다. 코드로만 확인했고 재현은 하지 않았다. **PR #978에서 고침(병합)**: 멈출 때 보내던 조각의 결과까지 적는다. 강제 종료나 DB 장애는 여전히 한 조각이 다시 갈 수 있다.
- [x] T-OPS-LEASE-DISPLAY — 결과를 적지 못하고 시한이 지난 운영 동작을 개요의 최근 동작(`ops_console_pipeline.py`)과 감사 로그(`ops_console_read.py`)에서도 동작 이력처럼 "결과 모름"으로 보인다. 지금은 개요에 나오지 않고 감사 로그에는 진행 중으로 나온다. **PR #978에서 고침(병합)**: 개요, 감사 로그, 요청 흐름이 "결과 모름"으로 보인다.
- [ ] T-MAP-OUT-OF-AREA-HINT — 탐색 지도를 국내 밖에서 열면 나오는 "국내 서비스 범위 밖" 안내가 가끔 바로 사라진다. 원인은 아직 모른다. 지도가 자리를 잡는 움직임이 안내를 지우는지(`useExploreFilterChips`의 `dismissChipHint`)부터 본다. 채택 전 코드에서도 같다.
- [ ] T-ADMIN-LOGIN — 관리자 로그인 분리(ADR-089, [설계](architecture/admin-login.md)). ① 공용 여러 계정 로그인 적용과 전환 ② 관리 화면을 별도 주소로: 코드는 끝났고(설계 §8) Manager 지원과 소유자의 도메인 준비가 끝나면 전환한다([runbook](runbooks/admin-login.md) §6). Claude, `claude/admin-login`.
- [ ] **T-EXPO-RN-0882**: Expo SDK 58 patch가 `react-native` 0.88.2를 기대한다. Common `frontend-dependencies.json`이 0.88.2를 승격하면 `apps/mobile/package.json`의 `expo.install.exclude`에서 `react-native`를 빼고 root·mobile 핀·`scripts/check-mobile-styling.mjs`를 올린다(2026-12-12 Expo 정렬 PR).
- [ ] #720 — Resend 발송 복구(소유자): Manager root `.env`에 `PINVI_RESEND_FROM_EMAIL`(Resend verified 도메인)·`PINVI_WEB_BASE_URL`(공개 origin)·(webhook을 쓰면) `PINVI_RESEND_WEBHOOK_SECRET` → Manager #648 설치 + PinVi #801 이미지를 한 번의 compose 재생성으로 적용 → 기동 로그 `pinvi.email.config_warning` 없음 → 새 메일 1통 수신 확인 뒤 #720 닫기. 실패한 초대 7통은 소유자 결정으로 재발송하지 않는다(2026-11-30, 30일 보존 뒤 정상 파기).
- [ ] 로그인 유지(1년) 배포(소유자) — PinVi API 이미지(0110 마이그레이션은 `pinvi-admin-bootstrap` one-shot이 적용 — normal API는 schema를 바꾸지 않는다)·web 이미지를 release export로 배포 → `/login`에서 '로그인 유지' 로그인 후 `pinvi_refresh` Max-Age≈1년·관리자 세션 표 '· 로그인 유지' 확인. 새 env 없음. 모바일은 다음 앱 빌드.
- [ ] OAuth login state 브라우저 묶기(보안 리뷰 #807 minor, 기존 문제) — 웹 start가 state nonce를 HttpOnly·SameSite=Lax 단기 cookie로 내리고 callback이 대조(모바일 딥링크 흐름 제외). 로그인 유지로 login CSRF 피해가 7일 미끄럼 → 1년 고정으로 커졌다.
- [ ] (소유자 결정) '로그인 유지'를 끈 웹 로그인의 `pinvi_refresh`를 브라우저 세션 cookie(Max-Age 없음)로 바꿀지 — 지금은 종전대로 7일 persistent cookie이고 안내 문구가 그렇게 말한다(#807 리뷰).
- [ ] T-TOURAPI-USECASE — #809 배포 뒤 소유자가 data.go.kr 15101578 활용사례 등록 + 운영계정 트래픽 증설 신청(화면 캡처: 지도 상세 카드 소개·출처·공공누리). 후속: ① 개인정보처리방침 외부 전송 목록에 "장소 대표 사진은 이용자 기기가 한국관광공사 이미지 서버(`tong.visitkorea.or.kr`)에서 직접 받는다(IP·User-Agent 전달, Referer 없음)" 추가(법무 검토), ② 웹 `useFeatureDetailCard`에 캐시(패널을 열 때마다 detail-card 재요청), ③ 웹 `PlaceInfoPanel` 기존 `LINK_CLASS`(`text-primary`) 대비 4.5:1 미달.
- [ ] T-FUEL-UNOBSERVED — 90일 넘게 유가 자료에 없는 주유소 숨김과 표시(PR #955). **배포 기한 2027-01-17**. Transport #465 배포 뒤 라이브 NEAR-053을 확인하고, **2027-01-24 이후 다시 확인**한다: 서버 로그 `fuel_unobserved.refreshed`의 `status`·`reason`·`count`·`undetermined_count`, 숨긴 주유소가 지도·검색에서 빠졌는지, 저장한 주유소가 일정·상세·내 장소·공유에 표시와 함께 남는지.
- [/] T-FERRY-PORTS — 여객선 항구와 배 시간표. 서버(항구 목록, 시간표), 지도 칩, 상세 시간표를 구현했다(`claude/ferry-ports`). 남은 것: ① transport #476이 병합되면 계약 사본을 최종 커밋과 다시 대조, ② 첫 화면의 배편 문구를 "배편 시간표"로 바꾸기, ③ 배포 뒤 라이브 시험 SRCH-059, ④ 모바일 앱 상세의 배 시간표, ⑤ transport 배포 뒤 결항이 있는 날 화면 확인.
- [ ] T-FUEL-STATION-REF — 검색·PG 장소 카드로 연 주유소(06020000)에 교통 레이어 시트와 같은 유가 칸: Map #1639(`transport_ref.kind="fuel_station"`, `natural_key`·`state_feature_id`, #1635 위)를 PinVi가 선택으로 먼저 받는다(카드 `fuel_station_insights_available`, 웹 `FuelStationPlaceInsights` → 시트 `FuelStationBody` 재사용). ① PinVi PR #863(브랜치 `claude/fuel-station-transport-ref`) — Map보다 먼저 배포해도 안전(모르는 kind → null). ② ✅ Map `3799e0d2` user·admin/full 재vendor(브랜치 `claude/map-openapi-3799e0d2`) — 판별 union·소비 필드 표에 `fuel_station`, "vendored 밖" 단언 제거(회전 preflight admin digest 거절 해소). ③ Map 배포·PG 주유소 적재 뒤 prod에서 검색 → 주유소 상세 유가 확인.
- [ ] T-REST-AREA-REF — 휴게소 장소 상세(#849)의 이름 매칭 폴백 걷기: Map이 휴게소 `transport_ref`(`kind="rest_area"`, `state_feature_id`)를 낸다(Map #1604에 요청·구현). ① ~~#1604 머지 뒤 Map user·admin 계약 재vendor — 판별 union·소비 필드 표에 `rest_area`~~ — 완료(Map `acf20df8` user·admin/full·service 재vendor, 2026-12-03) ② 폴백 걷기 — PR(브랜치 `claude/restarea-fallback-removal`): `/transport/rest-areas/by-place`·`rest_area_for_place`·이름 정규화·`PINVI_REST_AREA_NAME_MATCH_FALLBACK_ENABLED`·폴백 시험 제거, 키 없는 카드는 칸 없음. 머지 조건: transport 휴게소 re-key 배포가 살아 있음. 회전 뒤 Map 상태 job → PG 휴게소 적재(`feature_place_transport_rest_areas_job`, `transport_ref`를 쓰는 것은 이 PG job이다) → 휴게소 feature 215건 모두 `transport_ref kind=rest_area` 확인.
- [ ] T-FEATURE-MATCH — Map ADR-134 선택자 필터 소비: ① ~~Map #1593 재vendor(PR-2a) — 스냅샷·핀·M05 pair, in-bounds `match`·`exclude`·`FeatureMatchMeta` 계약 고정~~ — 완료(Map `ff54ea04`, 2026-12-01) ② PR-2b — client `features_in_bounds`가 선택자를 보내고 `meta.feature_match` echo를 보낸 집합과 대조(다르면 결과를 버림, fail-closed), 옛 `kind`·`category`와 섞지 않는다(Map 422).
- [ ] T-WIKIPEDIA — 위키백과 소개(ADR-082) 후속: ① ~~Map PR #1587 머지 뒤 재vendor + `visitor_info_supplements`·`WikipediaVisitorSupplement`·`ProviderVisitorSupplement` 고정~~ — 완료(Map `e80639d5` 재vendor, 2026-12-01: `_CONSUMED_FIELD_CONTRACTS`에 판별 union·`TextContentLicense`까지), ② **Manager 배선(소유자·Manager PR)** — kor-travel-docker-manager compose의 pinvi-api `environment`에 `PINVI_WIKIPEDIA_ENABLED`(기본 true), Map api·Map Dagster code-server에 `KOR_TRAVEL_MAP_WIKIPEDIA_ENABLED`. 배선 전에는 PinVi 코드 기본값(true)으로만 돌고 root `.env`로 끌 수 없다, ③ Map·PinVi 배포 뒤 실제 장소 표본으로 표시·판 링크(`?oldid=`) 확인(N150 live e2e — mocked e2e `apps/web/e2e/place-wikipedia.e2e.ts`·모바일 화면 시험은 #823에 있음), ④ 정식 공개 전 매칭 정확도 감사·라이선스 표시 재검토(ADR-082 proposed → accepted/철회), ⑤ Map `source="provider"` 보조 안내(Map 후속 T-SECONDARY-VISITOR-INFO, 공공누리 원천)가 채워지면 PinVi 표시 설계 — 지금은 알아보고 건너뛴다.
- [ ] T-VISITOR-INFO — Map ADR-126 visitor_info 소비 후속: ③ 개인정보처리방침 §8(외부 서버 직접 요청 — 장소 사진·VWorld·unpkg, 2026-11-29 draft-0.2로 문안 확정) 변호사 검토 — T-TOURAPI-USECASE ①을 대신한다. (②④는 2026-11-29 소유자 결정으로 닫음 — ADR-080: 제0유형 표시, 제2·4유형은 `PINVI_KOGL_NONCOMMERCIAL_IMAGES_ENABLED` 기본 true로 표시, **상용화하면 false로 내려 다시 숨긴다**. 남은 것: Manager compose에 그 env 배선, Map 축제 Type2·4·0 매핑(kor-travel-map#1578).) ⑤ 국가유산 사진(공공누리 유형 미확인, ADR-081 — 내부 테스트 단계): ~~Map user OpenAPI 재vendor + `PlaceVisitorInfo.unverified_images`·`UnverifiedPlaceImage` 소비 필드 계약~~(완료 — Map `e80639d5` 재vendor, 2026-12-01). 남은 것: 정식 공개 전 국가유산청 회신(`imageNuri` 코드표·원본 URL 직접 표시 허용)이 없으면 `PINVI_UNVERIFIED_HERITAGE_IMAGES_ENABLED=false`(Map `KOR_TRAVEL_MAP_ALLOW_UNVERIFIED_HERITAGE_IMAGES`도).
- [ ] T-NEW-SOURCES — Map 2차 원천 표시(ADR-085: 관광사진 이미지마다 공공누리 출처표시 — 저작물명·작성자·기관·누리집 링크, 이미지 호스트는 `tong.visitkorea.or.kr` 정확 일치·엄격 파싱, 10장 중 관광사진 몫 3장, 고캠핑 휴장 배지+기준일, 해양수산부 해수욕장 안내 칸) 후속: ① ~~Map #1583·#1584·#1585(+#1588) 머지 뒤 Map user·admin OpenAPI 재vendor — `PlaceVisitorInfo.source` enum·`beach`·`BeachProfile` 소비 필드 계약~~ — 완료(Map `e80639d5` 재vendor, 2026-12-01: enum 3값·`beach`·`BeachProfile` 6칸 고정, 필드 이름은 `beach_guide`와 일치) ② ~~출처 고지(ADR-084)는 #829가 이 PR(#830) 위로 rebase하며 관광사진·고캠핑·해수욕장 항목과 TourAPI 표기 방법(사진마다 출처표시·누리집 링크)을 고친다~~ — 완료(#829 머지 `aaa5e878`, 2026-12-01). 상태 근거(Map #1583~#1585 배포)는 T-DATA-SOURCES ③이 추적한다 ③ 포토코리아(한국관광콘텐츠랩) 이용 안내의 출처 표기 양식·누리집 확인(자바스크립트 화면이라 읽지 못함 — 다른 양식을 요구하면 `imageCredit` 문구·`KTO_SOURCE_SITES` 교체) ④ 같은 사진이 TourAPI·관광사진 양쪽에 실리면 Map `image_identity_key`가 TourAPI 사본을 남겨 촬영자 표기가 빠진다 — Map 쪽 판단 ⑤ 표준데이터 공원·마을(Map #1588)은 평면 `facility_info`라 PinVi 처리 없음 — Map `T-STD-TYPED-DETAIL` 뒤 다시 본다 ⑥ 고캠핑 사진 이용 조건 확인(Map ADR-130 후속) 뒤 표시 여부 ⑦ 유형 미확인 국가유산 사진(ADR-081) 상한(10)은 유형 확인 사진과 따로라 합계가 20장까지 — 정할지.
- [/] T-PRIVACY-GAPS — 2026-11-30 소유자 결정(ADR-083)으로 파기(승인 후 예약 실행)·탈퇴 콘텐츠(동반자 이전·단독만 휴지통)·메일/동의/DSR/위치 기한·로그 가림을 구현했고(처리방침 draft-0.3, #826 — 2차 배포), 네이버·카카오 로그인은 "지금은 쓰지 않는다"(같은 날 결정 — 처리방침에서 빼고 코드는 명시 플래그 기본 false). **배포**: 0111은 `pinvi-admin-bootstrap`이 적용한다. 파기 kill switch·예약 실행은 기본 꺼짐 — Manager root `.env`에서 켜고 첫 예약 dry-run 영수증을 `/admin/retention`에서 승인하면 24시간 뒤부터 지운다(runbook `retention-execution.md` §4.1). **남은 것**: ① 서버 로그 90일 시간 기준 삭제(json-file은 크기 순환뿐) ② 백업 — n150 crontab `pinvi 7` 실측 확인·off-box 사본 30일 정리(Manager 후속) ③ 비회원 초대 이메일(`trip_companions.invited_email`) 보존기한 ④ 위치 확인자료 6개월의 법적 근거(현행 법률 본문에 기간 문구 없음 — 시행령·고시 포함 변호사 검토) ⑤ 만 14세 확인 ⑥ unpkg 아이콘 자체 호스팅 ⑦ 가입 시 위치 동의 필수 구조 검토 ⑧ 공개 전 CPO·시행일 확정(소유자) ⑨ `email_suppressions`(반송·수신거부 주소) 보존기한과 처리방침 서술 ⑩ 보존기간 env는 의도적으로 배선하지 않는다(코드 기본값 30일·3년·6개월이 정본 — 바꾸려면 코드·처리방침·시험을 함께 고친다). ⑪ (후속) API worker가 여럿일 때 예약 실행 경합 — 지금은 `(schedule_date, scope)` 부분 unique와 `executing` 동시 실행 방지가 막지만, 두 worker가 같은 승인을 동시에 무효화·재dry-run하는 순서를 실측·시험으로 확인한다 ⑫ (후속) 범위 급증 기준 `max(2×기준, 기준+100)` 재평가 — 켠 뒤 실제 하루 유입·백로그로 +100과 두 배가 맞는지 본다. ⑬ ~~승인 지문 범위~~ → 파기 코드 AST 해시·신고 증거 보존일·토큰 링크 정리 지연·승인 없는 멈춤 경보(2026-11-30 후속 PR — 자동 파기를 켜기 전에 머지). ⑭ (후속) 승인 지문의 fail-closed 보강 — `retention_guard._top_level_name`이 이름을 붙이지 못하는 최상위 문장(증분 대입 `X += …`, 튜플 언패킹 `A, B = …`, `if`/`try` 블록 안의 정의, 정의 뒤 사후 변경)을 해시 대상 모듈에서 만나면 조용히 빼지 말고 실패하게 한다(지금 해당 문장 0건이라 #828에서는 구현하지 않음). 근거 `docs/compliance/pipa.md` §9.2.
- [ ] T-DATA-SOURCES — 데이터 출처·라이선스 고지(ADR-084, `docs/legal/data-sources.md` ↔ `/legal/data-sources`, 이용약관 draft-0.2 제6조) 후속: ① `[공개 전 확정]` 해소 — 국가유산청(설명문 공공누리 유형, 사진 `imageNuri` 코드표·원본 URL 직접 표시 허용 — ADR-081과 같은 회신), 공공데이터포털 표준데이터·지방행정 인허가정보·산림청·국립공원공단·국립해양조사원·한국도로공사·오피넷(가격·상표 이미지)·브이월드의 이용 조건, 기상청 초단기실황·중기예보·특보 데이터셋, 국외 날씨 제공자(OpenWeatherMap·WeatherAPI·Open-Meteo·wttr.in)의 라이선스·비상업 조건, 카카오·네이버 약관 원문, 철도역(KRIC)·여객선 항구(국내선박운항정보 — 제공기관명도)·공항 메타데이터의 이용 조건, kor-travel-concierge YouTube 장소 후보의 YouTube API 서비스 약관 적합성, 2차 원천(고캠핑 공공누리·두루누비·해수욕장·도시공원/농어촌체험휴양마을) — 확인되지 않으면 정식 공개 때 그 출처를 끈다 ② 에어코리아(공공데이터포털 표기 공공누리 제3유형 = 출처표시 + 변경금지): 화면 출처 표기 '환경공단'을 '한국환경공단 에어코리아'로 바꿀지, metric 이름·단위·등급으로 바꿔 보이는 것이 변경금지에 걸리는지 ③ ~~위키백과 상태~~(2026-12-01 리뷰 반영으로 '보여 주는 중', 2차 원천도 같은 2차 쌍 배포 기준) — 남은 것: Map 2차 PR(#1583~#1586·#1588)이 2차 배포에서 빠지면 그 항목 상태를 되돌린다 ④ 모바일 앱에는 법률 메뉴도 웹 주소 설정도 없다 — 설정 '앱 정보'에 약관·처리방침·출처 고지 웹 링크(웹 base URL 설정 포함)를 둘지(웹은 설정 '약관·정책'으로 해결) ⑤ 교통 상세 출처 줄의 '한국공항공사'는 공항 레이어를 지도에서 뺀 뒤 남은 표기 — 공항 장소(한국공항공사·인천국제공항공사)는 지도에 있으니 줄을 지울지 '인천국제공항공사'를 더할지 정한다 ⑥ 위치기반서비스 이용약관·개인위치정보 동의 웹 게시본을 정본 조 구성으로 동기(지금은 요약본이라 버전·시행일만 시험) ⑦ 오픈소스 소프트웨어 라이선스 고지(lucide 등)는 이 고지 범위 밖 — 따로 정한다 ⑧ **Map 전화번호 보강 출처 오표기**: Map `apply_place_phone_enrichment`(카카오·네이버·Google Places)로 채운 `detail.phones`를 PinVi가 출처 `kor_travel_map`("공공데이터(한국 여행 지도)")으로 보이고 `trip_poi_place_details`에 저장한다 — 운영에서 보강이 도는지 확인하고, 돌면 Map이 보강 출처(`source_links role='enrichment'`)를 내고 PinVi가 그 출처로 표시·저장하지 않거나(약관상 저장 금지면) 보강을 끈다 ⑨ **동의 기록 버전 결함**: 동의 이력은 늘 `v1.0`(`ACCEPTED_CONSENT_VERSIONS`)으로 기록돼 draft-0.1과 0.2(또는 확정본) 중 어느 본문에 동의했는지 남지 않는다(이용약관 제4조 "시점·버전과 함께 기록"과 어긋남) — T-274 확정본 동의 때 동의 버전과 문서 본문 해시를 대응시킨다.
- [/] T-MAP-CATEGORY-CHIPS(C안, 소유자 결정 2026-11-30, 조합은 OR — 2026-12-01) — 탐색 지도 2차 분류 칩. 설계 `docs/architecture/explore-map-category-chips.md`(PinVi)·Map ADR-134. ① Map PR-1 #1593(in-bounds 선택자 `match`/`exclude` + `meta.feature_match` echo) ② PinVi PR-2a(Map 머지 커밋 기계적 재vendor — 스냅샷·핀·M05 쌍·`_CLIENT_QUERY_PARAMETERS`에 `match`·`exclude`) ③ PinVi PR-2b(기능 — `category_groups`·주유소 서버 제외·echo fail closed·웹 칩 4개, `feat/explore-category-chips`, PR-2a 위로 rebase) ④ 쌍 교체 뒤 live spec(설계 §7.1) ⑤ 후속: PinVi 옛 `category` tombstone 14일 0건 뒤 선언 제거, nearby·search 선택자 이전(PR-4b), Map PR-3·5·7.
- [ ] T-POI-MOVE-FOLLOWUP — #803(장소 날짜 간 이동) 적대 리뷰 후속(막는 결함 아님): ① 터치 기기 대안(웹 터치에서는 HTML5 DnD가 없어 같은 날 재정렬도 불가 — 손잡이 버튼 ↑/↓ 노출 등) ② Alt+↑/↓ 단축키를 화면에 보이게 안내 ③ 지도에서 숨긴 일자로 끌어 옮기면 그 일자를 다시 표시 ④ 다른 일자로 옮길 때 낭독(role=status·초점 이동) 중복 정리 ⑤ `POST /pois/reorder` 은퇴 여부(구 web 호환 기간 뒤) ⑥ `packages/api-client` `query-keys`의 `poi.moved` 무효화 매핑·`PATCH day_index` 경로의 댓글 일자 이동을 직접 시험.
- [/] T-OPS-CONSOLE — **P1 — 진행 중**. 진행: P1-1 #873(migration 0112 원장·관측 기록), P1-2 #874(로그·호출·타임라인 REST·WS live), P1-3 `claude/ops-console-p1-dagster`(Dagster 브리지·run 요약·실패 서명·경보 전달·파이프라인 REST·동작, migration 0113 — 현황·편차는 `docs/integrations/kor-travel-common-ops-console.md` "채택 현황"). 다음: 화면 PR(공용 운영 화면 채택 뒤 `/admin/etl/summary` 퇴역). kor-travel-common 공용 운영 콘솔(common `docs/architecture/ops-console.md`, ADR-022·023) 채택. 요약 `docs/integrations/kor-travel-common-ops-console.md`. 앱 채택 체크리스트(설계 §13.1): ① common py 핀 `ops` extra·ui/tokens tarball ② migration(common DDL 생성기 — `ops_event`·pending·txmark·seq CACHE 1·watermark·deferred trigger·`ops_live_ticket_claim`·`ops_bridge_state`·`ops_run_summary`·`ops_failure_*`·`ops_alert_delivery`·`ops_action`·`ops_log`·`ops_request_log`·`ops_call_log`, runtime 역할은 `emit_event` EXECUTE만·같은 migration에서 권한, CI `SET CONSTRAINTS ALL` grep) ③ `{ops}` 접두(관리자 접두 아래)·인증 의존성·`GET {ops}/capabilities` ④ ticket 발급은 API `POST {ops}/live/ticket`·32바이트 비밀·`Origin` 허용 목록 ⑤ 브라우저가 API origin `{ops}/live` 직결(앞단 proxy upgrade·idle ≥ 60초) ⑥ Dagster 명명 operation 레지스트리에 PinVi instance 등록 ⑦ 도메인 이벤트 `emit_event`(한 사실 한 지점)·`x.pinvi.*` topic ⑧ Dagster `application_name = dagster-run:<id8>`·run tag `kortravel/action_id`·`kortravel/request_id`·contextvar ⑨ httpx `calllog.instrument`(현행 `api_call_logging` 대체)·quota 원천 ⑩ `RequestIdMiddleware`·`OpsLogHandler`·요청 로그 미들웨어, 로컬 구현 삭제 ⑪ (외부 선행) Manager가 PinVi DB에 `ops_monitor` `SECURITY DEFINER` 함수 — 앱 migration은 존재만 확인, 브리지 세션은 pooler 우회 ⑫ 공용 운영 Telegram 비밀 주입·실패 서명 경보 ⑬ `purge_older_than` 보존 job ⑭ 공용 화면·확장 칸, `ops-status` 밖 enum 렌더 없음 시험 ⑮ 라이브 e2e(연결·재연결·since 재개·reset·polling 대체·tier 3 동작·`unknown` 복구). PinVi 고유(§13 P1): 요청 타임라인(`/admin/debug/request/{id}`)·debug logs·`api_call_logging`을 §9 레코드로 옮기고 타임라인이 PinVi → Map 호출을 잇는다. trip WS는 범위 밖.
- [ ] #637 — Weather201의 공식 지역별 발령/해제·행정구역 매핑 계약을 선병합하고 Pinvi 대표지역 특보 알림을 후속 구현한다.

이 문서는 완료되지 않은 작업만 의존 순서대로 한 줄씩 나열한다. lane, 담당자 구분,
계층형 하위 작업은 사용하지 않는다. 완료·퇴역 이력은
[`docs/tasks-done.md`](tasks-done.md), 현재 근거와 다음 한 작업은
[`docs/resume.md`](resume.md)가 정본이다.

> **M05/T-VN-41 교차 저장소 감사(2026-09-18)**: 이 클러스터는 `kor-travel-map`·
> `kor-travel-docker-manager`(`ktdctl`)와 공유하는 task ID를 쓴다. 같은 "M05" 라벨이
> 저장소마다 다른 범위(ktdctl/PinVi = execution-identity v6 cross-repo activation
> 게이트, Map = 그 게이트에 대한 Map 측 attestation **+** 별도의 Map 전용
> provider-dedup 프로토콜 ADR-097)를 가리켜 혼선이 있다 — 아래 개별 항목에 정확한
> 근거를 남긴다. `kor-travel-map` 저장소 `docs/tasks-done.md`에도 별도로
> **line 577에 미해결 git merge conflict marker(`|||||||`, commit `ae547dead7`,
> 2026-08-31)가 그대로 커밋돼 있다** — Pinvi가 고칠 파일이 아니라 여기 기록만 남긴다.

- [/] T-VN-OPS-GRID-REFRESH-POLICY — `/admin/provider-sync` 502(Map `ProviderRefreshPolicyRecord.provider_dataset_id`
  미수용) 수정. 소유자 claude, 브랜치 `fix/ops-grid-refresh-policy-provider-dataset-id`, 충돌 회피 범위
  `apps/api/app/services/kor_travel_map_ops_projection.py`·`apps/api/tests/unit/test_kor_travel_map_ops_{projection,contract}.py`·
  `apps/api/tests/integration/test_admin_etl_provider_sync_api.py`. chain17 pair 전진은 과제 1(`/admin/etl/summary`
  degraded) 뒤 — 그 전 재구축은 Manager C6c `pinvi_etl_summary`에서 known-red(`docs/resume.md`).
- [/] T-VN-M05-EXECUTION-IDENTITY-V6 — 반복 terminal을 문서 revision/Map·PinVi source 변경으로 우회하지 않도록 Docker Manager `ktdctl`의 v5 source pinset(Map·PinVi materialization identity)은 보존하고, trusted Manager installer revision까지 포함한 v6 execution identity를 execution ledger·terminal block·public generation binding·PinVi isolated admission·activation attestation에 도입한다. Manager revision은 CLI/환경이 아니라 `.ktdm-source-revision`과 `.ktdm-release-manifest.json`의 root no-follow 대조 결과만 수용한다. v5 history/block과 v6/v8 evidence는 immutable legacy audit으로 남기고, 새 v6 execution history/block을 별도 namespace로 관리한다. 기계적 문서는 즉시 병합하며 runtime source tuple을 재결박하지 않는다. terminal raw E2E output은 M05 완주 전까지 gitignored `m05-e2e-analysis.local.md`에만 상세 forensic으로 기록하고 stage·commit·push하지 않는다.
  **⚠️ 미해소 교차 저장소 모순**: `kor-travel-map`은 `docs/tasks-done.md`에 이 정확한 ID를
  `[x]` 완료(2026-08-31, 근거: 2026-08-29~30 같은 pair `3916ebfd`/`b6af59f2` 위에서
  Map 커밋 0개로 9개 candidate 실행·phase 단조 전진 — A1~A4 전부 충족)로 기록했다.
  반면 `kor-travel-docker-manager`(실 구현 저장소)의 `docs/tasks.md`는 같은 ID를
  여전히 `[/]`로 남겨 두고("registry/ktdctl/ledger/terminal-block/public-binding 배선
  잔여") `tasks-done.md`에 종결 항목이 없다(2026-09-18 확인). Map의 "완료"는 Map
  자신이 관측 가능한 기준만 충족했다는 뜻일 수 있다 — **ktdctl 쪽 종결 없이는 이
  항목을 닫지 않는다.**
- [/] T-VN-M05-TEMPLATE0-PINSET — `68d99705…`·`285618c0…`·`37932169…`·`31fe73ad…`·`b22bfb8c…`·`89330403…`·`c6c73cdf…` n150 candidate는 terminal로 보존하며 재시도하지 않는다. `c6c73cdf…`은 `foreign_membership` terminal이며 원문 builder 출력·stderr·catalog row는 읽지 않았다. (교차 저장소 감사: Map·Manager 어느 쪽에도 이 ID는 없다 — PinVi 전용 잠긴 이력 기록.)
- [/] T-VN-M05-NEW-CANDIDATE — PinVi `69a5ac65…`·Map `9c64e862…`의 pinset `030b12fc…`은 `committed` generation(Map application `300`, Map Dagster `29b539ebc72a`, PinVi `20260824_0101`)으로 보존하며 재실행하지 않는다. committed Map runtime provenance를 반영한 PinVi `a90b1f06…`·Map `9c64e862…`의 pinset `87fe2abc…`만 다음 trusted release candidate다. 이 새 pinset에서만 `rebuild-pinned --confirm --json`을 정확히 한 번 실행한다. (교차 저장소 감사: Map·Manager 어느 쪽에도 이 ID는 없다 — PinVi 전용 잠긴 이력 기록.)

- [ ] T-VN-M05-ACTIVATION — provenance가 재결박된 committed candidate에서만 isolated M04/M05 live mutating E2E와 activation attestation을 통과한다.
      **⚠️ 미해소 교차 저장소 모순**: `kor-travel-map`은 같은 ID를 `[x]` 완료(2026-09-08,
      "M04/M05 live acceptance attestation 승격")로 기록했다. `kor-travel-docker-manager`는
      "M05 activation"을 여전히 `[ ]`(미착수)로 두고, 2026-09-03 측정 기록에 "**남은
      판정은 소유자 몫**"이라고 명시했다 — 그 직후 pair 계약이 v1→v2로 승격(9/7~9/8,
      PinVi PR #538/539)했으므로 9/3 측정은 "fresh candidate" 요건상 무효화됐을 가능성이
      높다. v2 계약 위에서 `pin rotate-pair → run-pinned-rebuild-once →
run-m05-isolated-e2e-once → activation attestation`이 재실행된 기록이 세 저장소
      어디에도 없다 — **다음 단계는 여기서 막혀 있다.**
      2026-09-28: Manager M05 격리 실행 p3·p4·p8이 멈춘 `app-dagster` unhealthy는 PinVi app compose가
      #558 이후 Dagster instance storage(`PINVI_DAGSTER_PG_URL`/`pinvi_dagster`)를 주지 않던 결함이었다 —
      `fix/app-dagster-instance-storage`가 고친다. 다음 격리 실행은 그 fix를 포함한 PinVi pin에서 한다.
- [ ] T-VN-41C — relay, reconciliation, consumer enable paired acceptance를 완료한다.
      **교차 저장소 확인(2026-09-18)**: `kor-travel-map`은 이 ID를 `[ ]`로 유지하되
      "**보류**(오너 지시 2026-09-07)"로 명시한다 — relay/reconciliation 구현은 끝났고,
      남은 것은 런타임 결선·enable뿐인데 현재 lifecycle에서 enable과 pinned rebuild가
      **상호배타**라 실 production 전환 시점까지 의도적으로 미룬 것이다("실 production
      전환이 결정되면 이 절을 그대로 다시 세운다"). 기술적 blocker가 아니라 owner
      timing 결정이므로 여기서도 같은 상태로 둔다.
- [ ] T-VN-H49 — standalone backup의 주기 실행, bounded retention, off-box 증거를 완료한다.
- [ ] T-369 — `deploy-node.sh` fresh fallback 스택(Manager 부재 시)의 호스트 재부팅 복구. `app-postgres`·`app-api`·`app-web`에 restart policy가 없어 재부팅 뒤 내려간 채 남고, `up`의 재사용 검사는 PostgreSQL이 running이어야 해서 어떤 wrapper 명령도 되살리지 못한다(2026-09-28 리뷰). compose restart policy는 Manager 배포와 공유하므로 따로 판단한다.

- [/] T-381 — weather 관측·예보를 Map `/v1/service/weather/*`로 읽는 전환(ADR-077, 플래그 기본 off). 브랜치 `feat/weather-via-map-rest`(claude),
  충돌 회피 범위 `apps/api/app/{clients/kor_travel_map_weather.py,services/weather_map_state.py,services/weather_*.py,services/trip_weather_batch.py}`.
  PR·머지 남음, 운영 활성화는 Map weather schedule 활성화·Manager pinvi-api 플래그 배선 뒤.
- [/] T-380 — 지도 교통 정보 레이어(Map `/v1/service/transport/*` 연동, ADR-076). 브랜치 `feat/map-transport-integration`(claude),
  충돌 회피 범위 `apps/api/app/{clients/kor_travel_map_transport.py,services/transport_layers.py,api/v1/transport.py}`·
  `apps/web/components/map/Transport*`·`apps/web/lib/useTransportLayers.ts`·`apps/mobile/components/TransportLayers.tsx`. PR·머지 남음,
  운영 활성화는 Manager pinvi-api 블록에 Map service token·플래그 배선 뒤.
- [/] T-READ-PLAN-20261117 — Map 저장소의 [읽기 성능 계획](https://github.com/digitie/kor-travel-map/blob/main/docs/reports/2026-11-17-read-performance-plan.md) §8(단계 순)이 PinVi 쪽 작업 `T-READ-PIN-01`~`07`의
  정본이다. 0단계(지금 시작): `06` 이미 쌓인 `app.api_call_log` 읽기 전용 집계(집계만 출력), `05` 요청마다 하는
  rate-limit COMMIT·사용자 조회·위치 감사 쓰기의 시간 재기(위치 감사 outbox의 COMMIT은 느슨하게 하지 않는다), `04` Map의
  시간 초과 503(`READ_TIMEOUT`·`POOL_BUSY`)을 다시 보내지 않기(**Map `T-READ-03`보다 먼저 운영에**), `01` 교통·날씨
  조회가 동시 호출 상한(각 2)을 넘는 문제. 1단계: `01` ③ `near-batch` 전환은 Map `T-READ-04` **머지** 뒤 재vendor와
  함께 한 PR로 내고 **한 pair 회전**으로 배포한다, `02` in-bounds 집계 캐시, `03` 여행 보기 단계별 시간, `07` 통합 검색의
  Kakao·Naver 함께 기다리기. 착수할 때 항목마다 `T-NNN`을 받아 옮긴다.
  Map PR이 머지되기 전에는 Map 브랜치 `docs/read-performance-plan-20261117`에서 읽는다.
  - 소유자 결정(2026-11-18): 코드만으로 이득이 분명한 것만 지금 한다. 새 측정에 기대는 것은 조용한 측정 창 뒤로 미룬다.
  - [x] `04` — 503 `READ_TIMEOUT`·`POOL_BUSY`는 한 번만 보내고 회로에 실패 한 번(#777, `c0090296`).
        운영 반영(PinVi 회전) 뒤에야 Map `T-READ-03`을 낸다.
  - [x] `01` ②(가) — transport·weather 상한 기본값 2 → 16을 **코드 기본값**으로 바꿨다(#777). 운영 Manager compose에는
        이 두 env가 없어 코드 기본값이 그대로 쓰인다 — `T-READ-MGR-07`(Manager env 배선)은 필요 없다. `01` ③은 Map `T-READ-04` 뒤.
  - [x] `05`의 분명한 낭비만 — rate-limit 판정 문장에 transaction-local `synchronous_commit = off`(문장 하나 유지).
        사용자 조회(요청당 PK 한 번)·위치 감사 outbox(법정 확인자료, 좌표 선언 route만)는 낭비가 아니라 그대로. ①의 구간 histogram은 측정 창 뒤.
  - [x] `07` — 통합 검색의 Kakao·Naver를 함께 기다린다.
  - [ ] `03`(여행 보기 날씨 병렬) — 미룸: 이득 상한 약 1.5초가 운영 수치에 달려 있고 세션 분리 위험이 중간이다(계획 ②의 문턱).
  - [ ] `02`(in-bounds 캐시) — 미룸: zoom 분포(`06`)가 채택을 정한다. `06`은 측정·분석이라 코드 작업이 아니다.
- [/] T-372 — `kor-travel-weather` 보존 16일 → 7일(소유자 결정 2026-10-13)에 맞춰 PinVi 요구·게이트 G-3을 15일 → 7일, T-367 가드 임계를 15일 → 6일(하루 여유)로 낮춘다(ADR-073). 브랜치 `chore/weather-retention-7-days`에 코드·문서·테스트 완료, PR·머지·배포 남음.
- [/] T-373 — (브랜치 `feat/track2-weather-odroid`, T-374·T-375와 한 PR) (Track 2 설계 T-PNV-01 잔여) `kor-travel-weather` odroid(192.168.1.13) 전환의 Pinvi 쪽 설정 정리: [2026-10-15 대체: 포트는 `12201`이고 connect 키 줄은 같은 PR의 T-374가 넣었다 — 아래 원문의 "포트 14101 불변"·"새 키 줄도 여기서 넣지 않는다"는 이 현황으로 읽는다] `.env.example:201-203` 주석을 "포트 14101 불변·호스트는 Manager registry, 값은 Manager compose가 ETL **과 pinvi-api** 두 블록에 주입, 코드 기본 `localhost:14101`은 개발용; 피호출자 다운은 RST가 아니라 timeout — connect 분리 키는 T-374가 추가"로 고친다(ADR-074 결정 1; 코드 기본값·`:204` 값 줄은 바꾸지 않고 새 키 줄도 여기서 넣지 않는다). 같은 PR에서 `docs/runbooks/etl.md:328`의 ETL env 표 `PINVI_KOR_TRAVEL_WEATHER_BASE_URL` 행을 "값은 Manager compose 파생 기본값(registry), `localhost:14101`은 개발 예시"로 고친다(플립 뒤 loopback 서술이 남지 않게). 의존: ADR-074 문서 PR 머지.
- [/] T-374 — (브랜치 `feat/track2-weather-odroid`, 충돌 회피 범위 `apps/api/app/clients/kor_travel_weather.py`·`services/trip_weather_batch.py`·`services/weather_card.py`) (Track 2 설계 T-PNV-02; ADR-074 결정 4) pinvi-api weather client connect 분리 + resolver 예외 투영 + 회로차단. **사양 정본 = `docs/integrations/kor-travel-weather.md` §8.3 "대응"**(수치·키 이름·전제·테스트 자리 모두 거기). 수용: §8.3 "대응"의 수용 기준 (A)(B) 그대로(trip view 200·해당 POI `unavailable`·단건 빈 카드, 500 없음). 수정 파일: `apps/api/app/core/config.py:903-905`, `apps/api/app/clients/kor_travel_weather.py`, `apps/api/app/services/trip_weather_batch.py`, `apps/api/app/services/weather_card.py`, `.env.example`(새 키 줄), 테스트 `apps/api/tests/unit/test_kor_travel_weather_client.py`·`apps/api/tests/integration/test_trip_view_weather_cutover.py`·`test_features_weather_cutover.py`. 의존: **없음**(수용은 mock) — weather 플립 **전에** 머지·배포한다(설계 §13 "(PNV) → OPS", §8.2-1); live drill만 플립 뒤. geo client·ETL resource 포함 여부는 ADR-074 열린 결정 2. 규모 S.
- [/] T-375 — (브랜치 `feat/track2-weather-odroid`) (Track 2 파생) live-mutating e2e weather 프록시의 upstream 호스트가 `127.0.0.1` 리터럴(`apps/web/e2e/trip-feature-resolution-live-mutating.live.ts:509-513`, 포트 변수만 있음)이라 weather 플립 뒤 n150에서 ECONNREFUSED가 된다 — `PINVI_LIVE_WEATHER_UPSTREAM_HOST`(기본 `127.0.0.1`) 도입 + `docs/runbooks/live-mutating-e2e.md:214-225` 갱신(ADR-074, `kor-travel-weather.md` §8.1 테스트 하네스). 수용: 변수에 `192.168.1.13`을 주면 프록시가 그 호스트로 포워딩(단위: 요청 옵션 hostname 단언). 의존: 없음(플립 전에 해도 기본값이 같아 무해). 규모 S.

- [/] T-376 — (구 ID T-373 — 2026-10-13 weather Track 2 항목과 ID가 겹쳐 2026-10-15 재번호; PR #581 제목·커밋에는 T-373으로 남음) `/admin/etl/summary` 상시 degraded(C6c `pinvi_etl_summary`, 2026-10-13 t1013d): Dagster live query의 두 `ticks(limit: 3)` 선택에 `afterTimestamp` 창(schedule 2일·sensor 1시간)을 싣고 첫 시간 초과를 남은 예산으로 한 번 재시도한다. 브랜치 `fix/admin-etl-dagster-ticks-window`(claude), 충돌 회피 범위 `apps/api/app/services/admin_etl.py`·`apps/api/tests/unit/test_admin_etl_dagster_probe.py`·`apps/etl/tests/test_admin_probe_graphql_schema.py`·`docs/runbooks/common-dagster.md`. 이 PR만으로 pair 회전 금지 — 순서는 `docs/resume.md`.

- [ ] **T-382 (P1, 운영 복원 경로 결함)** — 운영 API 이미지(Debian 13)의 `pg_dump`/`pg_restore`는 17.11, 공용 PG는 16.9다. PG17+ `pg_restore`는
      출력 머리에 항상 `SET transaction_timeout = 0;`을 쓰고(`pg_backup_archiver.c` `_doSetFixedOutputState`) PG16은 이를 거부한다. 따라서
      `scripts/restore-hotswap.sh`(SQL 생성 → 보호 세션 재생)는 schema-swap에서 실패하고 write fence가 남으며, `scripts/restore-db.sh`
      (`pg_restore --exit-on-error --dbname`)도 같은 SET에서 중단될 것으로 본다(소스 근거, 운영 drill 미실행). 2026-10-27 CI(ubuntu-26.04, PG18 클라이언트)가
      같은 실패를 재현했다([패턴 G](agent-failure-patterns.md#10-패턴-g--ci-runner-이미지-교체로-postgresql-클라이언트-major가-서버보다-앞섬), PR #606).
      제약: 운영 스냅샷은 `pg_dump` 17이 만든 archive 1.16이라 16 클라이언트로는 읽지 못한다 — 클라이언트를 16으로 내리는 해법은 쓸 수 없다.
      방향은 서버 측 거부를 피하는 것(생성 SQL의 해당 SET 처리 또는 서버 17+ 이전)이며, 정해지면 `api.yml` `integration-test`의 `ubuntu-24.04` 고정을
      운영과 같은 클라이언트 조합으로 바꾼다. 그 전까지 운영 복원은 [backup-restore 런북](runbooks/backup-restore.md)의 경고를 따른다.

## 모바일

- [ ] **T-320** — 모바일 위치 동의 gate 런타임 확인. VWorld 키가 있는 환경에서 지도 표면을
      띄우고 "현재 위치로"가 OS 권한 요청 전 동의를 받는지 확인한다(T-310 smoke에서 키 부재로
      미확인). T-353이 풀려 SDK 57 development APK가 나왔으므로(EAS `b3a52da4`, 2026-09-05) 이제 진행 가능하다. VWorld 키가 있는 환경에서 그 APK를 설치해 확인한다.

## 사용자 요청: PinVi Admin 공통 UI 정렬 (2026-11-11)

- [x] common LoginForm/AppMenu 적용 확인·PinVi 토큰 매핑·map rail 정렬, 메뉴/권한 회귀 및 N150 시각 검증. [실행 계획](execplan/pinvi-admin-common-map-shell.md).

## 사용자 요청: 공통화 재조사 (2026-11-17)

- [ ] T-383 — kor-travel-common 공통화 재조사 계획의 PinVi 소유 task 추적. Common `T-424`(guard 호출 SHA를 Common이 지정한 채택 커밋으로 갱신, Common `T-024` 뒤)와
      `T-484a`(ETL의 job별 인프라 재시도 sensor 5개를 1개로 — T-DAGSTER-RUN-COST PR에서 구현, 배포 확인 남음) 둘이다.
      범위·수용 기준·되돌리기는 Common 저장소 `docs/tasks/`의 두 상세 파일과 `docs/plan/commonization-plan-2026-11-17.md`이 정본이며 여기 복제하지 않는다.
      Common `T-025`(ui·tokens patch 릴리스) 전에 `T-424`가 병합되지 않으면 그날 ui·tokens를 재vendor해야 한다. Common은 `T-424` 병합을 그 릴리스의 외부 선행으로 뒀다.
      관리자 부품 묶음은 선택형 패키지(`@kor-travel/admin-kit`)로 나오므로 그 묶음 때문에 PinVi가 할 일은 없다. Manager compose의 pinvi-api healthcheck 교체(Common `T-486a`)는 Manager 저장소 작업이다.
- [ ] T-384 — API 설정 검사 추가.
- [ ] T-CIRCUIT-REJECT-METRIC — 회로가 열려 호출하지 않고 거절한 수를 지표로 센다(동시 호출 자리의 거절 지표와 같은 모양, 외부 호출 client 공통).
