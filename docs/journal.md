## 2026-12-12 (claude) — 여행 상세 패널 정보 밀도 개편 + 여행 기간 상한 7일(T-TRIP-DETAIL-COMPACT)

- 소유자 요청(필수 정보만 겉에, 우선순위 낮은 정보는 한 단계 안으로, 빈 공간 축소). 초안 캔버스에서 합의한 뒤 구현.
- 일자 머리글(`TripDetail` 일자 행): 한 줄 — 큰 날짜 `12월 25일 (금)`(연도 없음, `TripDayDateLabel heading`) 옆에 `n일차`.
  특일(공휴일) 이름은 일자 ⓘ 팝업 맨 위(`trip-day-holiday`).
  `n곳` 칩·`표시/숨김` 글자 제거. 공휴일·토·일은 날짜 전체 빨강(토요일 파랑 → 빨강, `data-day-tone`은 그대로).
- 날짜 날씨 칩(`TripDayWeatherChip`)과 펼친 일자의 `날짜 날씨` 요약·일출일몰 줄을 일자 ⓘ(`TripDayInfoButton`) 팝업으로 옮겼다 —
  그 날짜 예보가 없으면 ⓘ가 주황. 장소 줄은 날씨 배지와 `장소 날씨` 요약 한 줄(제목 숨김, `showWeatherLabel={false}`)을 유지하고,
  장소별 일출·일몰(`showRiseSet={false}`)과 장소마다 반복되던 '예보는 N일 앞…' 안내(`showBeyondForecastNotice={false}`)는 일자 ⓘ로 모았다.
- 일자 편집·삭제는 `TripDayControls menu`(⋯), 여행 편집·복사·삭제는 `TripActions menuOnEdit`(⋯, 공용 `OverflowMenu`).
- 실시간 연결·접속 인원·다시 연결과 기간·일수(n/7)·지역·상태·업데이트는 여행 ⓘ(`TripInfoButton`) 팝업. ⓘ 위 점이 연결 상태
  (초록/주황/빨강). 모바일 시트는 탭(글자만, 밑줄) + ⓘ + ⋯ + 펼치기 한 줄. 시트의 기간 줄·닫기(X)는 뺐다(위 작업 헤더 패널 버튼과 중복).
  모바일 위 작업 헤더 둘째 줄은 `12.23 (수) – 12.27 (일) · N곳`.
- 일자 추가는 일자 목록 끝 `+ N일차 추가 · n/7일` 한 줄(`trip-add-day`). 상한이면 aria-disabled로 회색, 누르면 이유를 3초 보인다.
- 모바일 첫 화면은 지도가 아니라 펼친 목록(`mobilePanelOpen`·`mobilePanelExpanded` 초기 true).
- 글자 키움: 장소 이름 text-base·순번 뱃지 28px, 접힌 일자 장소 미리보기 text-base.
- API: 여행 기간 상한 `MAX_TRIP_DAYS = 7`(`app/schemas/trip.py`). 생성·날짜 PATCH가 7일을 넘으면 422(날짜를 바꿀 때만 — 상한 전 긴
  여행도 제목 등은 고칠 수 있다). `POST /trips/{id}/days`는 기간이 다 찼으면 다음 일자를 만들며 상한 안에서 `end_date`를 늘린다
  (`validate_trip_day_payload(extend_end_date=True)`), 8일차는 422 `여행은 최대 7일까지 만들 수 있습니다.`.
- 검증: api ruff·format·mypy --strict(변경 3파일) 통과. 통합 테스트(`test_trips_api.py` 갱신·추가 2건)는 이 WSL의 Docker bridge
  고장(`docker0` 없음)으로 testcontainers가 못 떠 **미실행** — CI에서 확인. web typecheck·eslint 통과, Vitest 979/980 통과(실패 1건
  `liveCatalogRunner` 부하 시간초과, 단독 재실행 통과). Playwright mocked e2e 갱신은 N150 실행 필요.
- 적대 리뷰 2인 반영: 통합 테스트가 `GET /trips/{id}`의 `data.trip.end_date`를 읽도록 수정(BLOCKER). 상한은 종료일을 늘려야 할
  때만 검사(상한 전 긴 여행의 기간 안 빈 일자는 채운다, 웹 동일), 명시 `date`가 연장 기준. 추천 일정 복사·관리자 생성 스키마에도
  7일 상한, 웹 생성 폼·`validateTripDateRange`(웹 편집·모바일 공용)에 상한 검사. ⋯ 메뉴에서 연 대화상자는 닫힌 뒤 "⋯"로
  포커스가 돌아가게(`OverflowMenu.closeThen`), 메뉴를 닫으면 여행 삭제 확인을 지운다, 확인 줄은 취소에 포커스. 일자 ⓘ 주황은
  다가올 날 + 예보 없음일 때만(지난 날·장소 없는 날 제외), 팝업에서 메모 중복 제거. 장소를 골라 시트를 닫으면 다시 열 때 반 높이.
  쓰지 않게 된 `TripDayWeatherChip`과 그 시험 삭제.
- 복사(같은 기간 유지)·기존 여행으로 복사는 7일 상한을 검사하지 않는다(기존 데이터 호환) — 필요하면 후속.

## 2026-12-12 — Common 핀 py 0.1.0.dev7로 재핀(H1 B)

- kor-travel-common 핀 `cda3c1a`(dev6) → `088fa9450471b5317580f0c23139633115a1728e`(py-v0.1.0.dev7, Common PR115 병합 — PR114 포함). dev7의 `heartbeat check`는 파일 BOOTTIME이 PID 1 시작보다 앞서거나(앞 컨테이너 실행 — `/tmp`가 재시작을 넘어 남고 `init: true` 아래 writer PID가 매번 같다) 지금보다 앞서면(앞 부팅) escalation하지 않는다(H1 적대 리뷰 P1 재시작 고리). policy ref는 dev7 릴리스 기록 병합 커밋. `apps/api`·`apps/etl` `uv.lock` 재생성.

## 2026-12-12 (claude) — kor-travel-common 핀 `cda3c1a`(0.1.0.dev6, heartbeat 모듈) — H1 B

- 목적: Dagster code-server healthcheck가 30초마다 새 Python을 띄워 grpc를 import하던 inline probe를 heartbeat 파일
  (`python -m kortravelcommon.heartbeat run --file /tmp/kt-heartbeat --probe kortravelcommon.dagster_heartbeat:code_server_probe
  -- dagster code-server start ...` + `["CMD","find","/tmp/kt-heartbeat","-mmin","+2","-exec","false","{}","+"]`)로 바꾸려면
  PinVi Dagster 이미지(= code-server 이미지)에 그 모듈이 있어야 한다.
- `apps/api`·`apps/etl` pyproject 핀 `aefdc86`(dev3) → `cda3c1a`(dev6, Common PR #111 head, **미머지**), `uv lock`은
  kor-travel-common 한 줄만 바뀐다(새 필수 의존성 없음 — dev6의 새 extra `prometheus`는 쓰지 않는다).
- PinVi 저장소에는 code-server 정의가 없다(운영 정의는 Manager compose `pinvi-dagster-code-server`). command·healthcheck 전환은
  Manager 짝 PR이 한다. 이 PR은 핀만.
- 머지 전 Common #111 머지 커밋으로 다시 핀해야 한다.
- 시험: ETL `pytest tests` 131 통과, 이미지 venv에서 `kortravelcommon.heartbeat`·`dagster_heartbeat.code_server_probe` import 확인.

## 2026-12-12 (claude) — HTTP healthcheck를 curl exec 형식으로(H1 A)

- 1 MiB 상한은 curl ≥ 8.4이거나 응답에 Content-Length가 있을 때만 걸린다 — Debian bookworm curl 7.88은 chunked 본문에 --max-filesize를 적용하지 않아 그때 상한은 --max-time뿐이다(H1 리뷰).
- 문제: Web 이미지 HEALTHCHECK가 `node -e "...fetch..."`라 30초마다 Node 인터프리터를 새로 띄웠다(x86 getrusage 자식 CPU 30회
  평균 29.5 ms/회, curl 5.9 ms). n150·odroid처럼 부하가 걸린 호스트에서 probe 자신이 timeout을 내 멀쩡한 컨테이너를
  unhealthy로 만든다. n150 실측 좀비 pinvi-web 4·pinvi-api 1(`npx next start`·uvicorn이 고아를 거두지 않는다).
- Web: runtime 스테이지에 curl(`apps/web/docker/install-healthcheck-curl.sh`, 정적 sh script — 공통 프론트엔드 guard가
  Node Dockerfile RUN에서 apt-get을 받지 않는다. guard `b1367d7` 로컬 PASS). HEALTHCHECK = 정본 curl argv
  `http://127.0.0.1:3000/`(2xx만, redirect는 exit 47, 1 MiB 상한, 4초, 프록시 무시, 출력 없음).
  exec 형식은 env를 펼치지 않아 옛 다중 포트(`PINVI_WEB_PORT`·`PORT`·12805·3000) 탐색은 없다 — 다른 포트로 띄우는 배포
  (Manager `-p ${PINVI_WEB_PORT:-12805}`)는 compose `healthcheck.test`로 URL만 바꿔 덮어써야 한다.
- API: 셸 + curl 셋 → curl 하나(`--fail-early` + URL 셋 + URL마다 `--output /dev/null`). 판정은 같다(첫 실패에서 그 exit code).
- repo compose(app·dev): rustfs probe를 curl exec 형식으로, postgres·rustfs 5·10초 주기 → 30초 + `start_period 60s`·
  `start_interval 2s`(기동 대기 유지), `init: true`를 app-api·app-web·app-dagster·dagster에.
- Dagster webserver HEALTHCHECK(`curl | grep`, GraphQL `repositoriesOrError`)는 인터프리터가 아니라 그대로 둔다.
- 시험: `test_http_healthcheck_probes.py` — 계약(정본 argv·30초 이상·init·curl 설치 script 내용) + 선언 argv를 host curl로
  fixture에 실행(200/204/299/1 MiB 정확히 → 0, 302 → 47, 503 → 22, 잘린 본문 → 18, 1 MiB 초과 → 63, 멈춤 → 28(3.5~5초),
  닫힌 포트 → 7, 출력 없음, API는 실패한 endpoint 뒤를 묻지 않음). API unit 전체 통과.

## 2026-12-12 (claude) — live E2E 4건 모바일 popup 흐름 정렬(`claude/e2e-mobile-popup-flow`, 테스트 전용)

- 출처: 2026-11-30 #820 / ADR-056 개정(모바일 마커 탭도 미리보기 popup 먼저, '상세보기'로 시트, 모바일 시트 닫기 = 선택 종료) 뒤
  live catalog의 모바일 가정이 남은 4건이 실패했다 — CORE-048·CORE-023·CORE-025·SRCH-038.
- CORE-048: 두 화면 모두 탭 → `feature-map-popup`, 모바일은 `openFeatureDetailFromPopup` 뒤 시트가 열린 동안 `.maplibregl-popup` 0개.
  낡은 주석("모바일은 상세 시트만(CORE-045)")을 고쳤다.
- CORE-023: 모바일 분기 제거 — 두 project 모두 탭 → popup detail-card 요청 → `feature-map-detail-open` → 상세 detail-card 요청 + 본문.
- CORE-025: 모바일 A 탭 → `openFeatureDetailFromPopup` → Escape → 시트 0개·`feature-map-popup` 0개(남은 popup 닫기 단계 제거).
  B 탭도 모바일에서 popup이 먼저라 마지막 단언을 두 화면 공통 `feature-map-popup[data-detail-feature-id=B]`로 맞췄다(첫 live run에서 발견).
- SRCH-038: 모바일은 × 뒤 popup이 없음을 확인하고 `searchPickOpenDetail`로 다시 연 뒤 Escape. 데스크톱은 남은 popup의 상세보기로 재열기 그대로.
- catalog `core.yaml`·`search.yaml` 단계/기대값 갱신(INDEX 제목 변화 없음). 제품 코드 변경 없음.
- CORE-045(모바일 "상세 시트만")도 같은 개정에 맞췄다 — 탭 → popup(시트 0개) → 상세보기 → 시트(`.maplibregl-popup` 0개) → Escape → 시트·popup 0개. 제목·catalog 갱신.

## 2026-12-12 (claude) — n150 PinVi 개선 회차: delta 창 hot query·API/code-server 프로파일(T-N3-PINVI)

- 방법(odroid 회차와 같다): #867 배포(7eb86f46, 05:16Z) 뒤 공유 PG `pg_stat_statements`(db `postgres`) 스냅샷 A(05:34Z)·B(06:35Z, 1.02시간)의
  차이로 순위를 매겼다(누적 아님, reset 없음). 호스트에서 py-spy(`~/pyspy-venv`, `--nonblocking`, 20분 50Hz)로 pinvi-api·code server를
  떴다. 컨테이너는 건드리지 않았다.
- DB: PinVi 문장 56,614건/시간, 실행 11.9초/시간(한 코어의 0.33%), WAL 1.6MiB/시간 — 작다. 실행 시간 1위는 `user_sessions` INSERT
  (34건 평균 192ms, 누적 max 6.3초)인데 시간 거의 전부가 `shared_blk_read_time` — 호스트 IO 압박·swap 읽기 대기라 쿼리 설계
  문제가 아니다(같은 창 클러스터 WAL 563MiB/시간은 visitkorea 관광지 job 05:19~05:54 한 번의 약 556MB였고, 평상시는 약 17MiB/시간·
  그중 95%가 `dagster_shared` job_ticks — 리뷰 확인). 문장 수로는 위치 감사 outbox drain이 1초마다 `BEGIN`·`pg_try_advisory_xact_lock`·`SELECT`·
  `COMMIT/ROLLBACK`을 돌아 3,601회 × 4 = 약 14,400건(창의 25%, 조용한 앞 34분은 43%)이었다. 문장마다 0.01~0.1ms라 PG 부하는 아니지만 API 쪽 pool checkout·event loop 일이다.
  telegram 일정 알림 `fair_batch`의 `row_number()`는 pending 행(48행)만 순위를 매겨 0.1ms — odroid의 "전 이력 순위" 패턴이 아니라 그대로 둔다.
  `rate_limit_buckets`는 update 1,279건/시간 중 HOT 1건(0.1%) — 쓰지 않는 `ix_rate_limit_buckets_limit_updated`(idx_scan 0)가
  매번 바뀌는 `updated_at`을 색인한다. 다만 한도 확인 문장 전체가 WAL 0.6MiB/시간·0.8초/시간이고, 색인 하나를 지우는 migration이
  head 목록 6곳(boundary CHECK·FINALIZE·ACL·deploy-node·m05 시험)을 함께 바꿔야 해서 이 회차에서는 후속 후보로만 둔다.
- pinvi-api(py-spy): 활성 CPU는 한 코어의 약 1.2%로 작다. 활성 sample 가운데 눈에 띄는 몫이 DB pool checkout마다 도는
  `pinvi_api_db_pool_wait_seconds` histogram의 mmap 쓰기(`_pack_two_doubles`)였다(간헐 stall — 평균이 아니다). `PROMETHEUS_MULTIPROC_DIR=/tmp/pinvi-prometheus`가 overlayfs(→ ext4) 위라 mmap 쓰기의
  mtime 갱신이 ext4 journal을 기다린다 — `/proc/<pid>/stat`·`/proc/<pid>/stack` 60초 표본에서 주 thread가 시간의 0.21%를 D 상태
  (`file_update_time → __mark_inode_dirty → jbd2_journal_get_write_access`)로 보냈다. uvicorn worker 하나라 그동안 모든 요청이 멈춘다.
- code server(py-spy): 활성 CPU 한 코어의 약 3%(#867 뒤). sensor tick 21%(run status sensor가 tick마다 instance를 새로 열어
  `has_run_stats_index_cols` reflection·psycopg2 connect), `ExternalRepository` 직렬화 13%, planner gate 7%, 인프라 재시도 sensor 5%.
  모두 Dagster/공용 계층이고 절대량이 작아 이 회차에서는 고치지 않는다.
- #867 효과(측정만): PinVi instigator tick 24시간 약 11,500 → 배포 뒤 37분 59(하루 약 2,300, 약 1/5). outbox 점검 run 하루 190(두 job) →
  `pinvi_outbox_watch_job` 15분마다 하나, run 시간 p50 2.5 → 0.4초, enqueue→start p50 16 → 12초. 은퇴 sensor 5·schedule 2 STOPPED.
- 바꾼 것:
  1. 위치 감사 outbox drain을 깨우기 방식으로 — `enqueue_location_audit_outbox`가 commit 뒤 같은 프로세스 worker의 `asyncio.Event`를
     set한다. 주기(`PINVI_LOCATION_AUDIT_OUTBOX_DRAIN_INTERVAL_SECONDS`) 기본 1 → 30초는 깨우기를 놓친 행(commit 직후 종료·실패 행
     재시도·다른 프로세스)을 줍는 안전망. 실패 뒤에는 깨우기가 와도 `min(interval, 5)`초 쉰다(DB 장애 중 요청마다 돌지 않게).
     outbox에 쓰는 곳은 API 요청 경로뿐이다(ETL은 읽기만).
  2. `PROMETHEUS_MULTIPROC_DIR=/dev/shm/pinvi-prometheus`(컨테이너 tmpfs). 진입점이 디렉터리를 만들고 비운다(변경 없음).
     진입점을 거치지 않은 실행을 위해 `app` import가 디렉터리를 만들고, 만들 수 없으면 임시 디렉터리로 바꾼다(`app/core/prometheus_dir.py`).
  3. 적대 리뷰 반영(같은 날): 깨운 뒤 0.2초 모아 한 바퀴(이어지는 요청이 enqueue마다 돌지 않게), advisory lock을 다른 drain이
     쥐었으면 30초 안전망 대신 1초 뒤 재시도(배포 겹침), 같은 실패 행의 traceback은 10분에 한 번(사이는 debug).
- 로컬 측정(postgis 18 tmpfs, 60초·enqueue 20건, 2회): drain 회차 60/분 → 21/분(시작 1 + enqueue 20, 빈 회차 0),
  enqueue→체인 반영 p50 640 → 19ms, p95 1,013 → 35ms. 운영 환산: 빈 drain 약 86,000/일(문장 약 345,000) → 안전망 2,880/일.
  mmap 쓰기는 로컬(부하 없는 ext4)에서는 tmpfs와 차이가 없었다(p50 1.6~1.8µs) — journal이 밀리는 n150에서만 드러나므로 운영
  확인은 배포 뒤 같은 D 상태 표본으로 한다.
- 남긴 것: rate_limit_buckets 색인 정리(HOT), Dagster run status sensor tick 비용(공용/Dagster), email·telegram outbox 5초 poll
  (Dagster planner·재시도 예약이 다른 프로세스라 깨우기로 대신할 수 없다).

## 2026-12-12 (claude) — Expo SDK 58 patch 정렬(expo-doctor 외부 drift 재발, `claude/mobile-expo-sdk58-align`)

- 출처: Expo가 SDK 58 patch를 다시 내 required `mobile-doctor`(expo-doctor 1.20.2)가 코드 변경 없이 실패했다(H1 B #865 —
  workflow 파일을 건드려 mobile 묶음이 Aggregate gate에 들어감). 기대값: `expo` ~58.1.3, `expo-dev-client` ~58.0.23,
  `expo-router` ~58.1.0, `expo-secure-store` ~58.0.4, `expo-status-bar` ~58.0.6, `react-native-screens` ~4.31.0, `react-native` 0.88.2.
  2026-12-03 #855와 같은 종류.
- root·mobile `package.json` 정확 핀과 `scripts/check-mobile-styling.mjs` 고정값(expo·expo-router)을 올리고 lockfile을 갱신했다(node
  26.13.1·npm 12.0.1 `npm install --package-lock-only`). **`react-native`는 올리지 않는다** — Common `frontend-dependencies.json`이
  `react-native` 0.88.1을 권장값으로 고정하고(`check:dependencies`·styling guard가 0.88.1을 요구) Common 승격 전에는 바꿀 수 없어,
  `apps/mobile/package.json`의 `expo.install.exclude`에 `react-native`를 더해 expo-doctor 버전 검사에서 뺐다(react·reanimated·worklets와
  같은 방식). 그래서 새 expo 계열이 요구하는 `@react-native/*` 0.88.2 JS 도구 몇 개(`@expo/cli`·`@expo/metro-config`·
  `babel-preset-expo`·`expo-router` 아래)가 중첩 설치된다 — native 모듈이 아니라 expo-doctor 중복 검사 대상이 아니다.
- 시험(WSL Docker node 26.13.1·npm 12.0.1): lockfile 무결성, styling guard, `npm ci --engine-strict`, mobile check:dependencies·
  typecheck·lint·test·react-doctor·export:web, expo-doctor **20/20**. 앱 코드 변경 없음.
- `react-native-gesture-handler`는 root `overrides`로 3.5.0(main 해석값)에 고정했다 — `react-native-drawer-layout`의 범위 없는
  peer(`>= 2.0.0`)라 lock 재생성 때 3.5.1로 떠밀렸다. 직접 의존이 아니라 expo-doctor 버전 검사 대상이 아니다(SDK 58 번들 권장 ~3.3.0과
  달라도 main이 이미 3.5.0으로 doctor를 통과). 나머지 전이 변경(@babel/* 7.29.x 패치, `ws` 8.23.2·7.5.15, drawer-layout 4.2.14,
  `@expo/metro` 아래 metro 0.88.2 등)은 PR 본문에 전부 적었다.
- 후속: Common이 `react-native` 0.88.2를 승격하면 exclude에서 빼고 올린다(`docs/tasks.md` T-EXPO-RN-0882).

## 2026-12-12 (claude) — Dagster run 비용 절감 + pinvi-api Prometheus 정리 복원(T-DAGSTER-RUN-COST, Common T-484a)

- 배경(2026-12-11 n150 공유 Dagster 실측, `dagster_shared`): PinVi location 24시간 tick — planner schedule(`* * * * *`) 1,440
  전부 SKIPPED, run failure sensor(30초) 2,835 전부 SKIPPED, 인프라 재시도 sensor 5개(60초) 각 1,434~1,437 전부 SKIPPED. run은
  `pinvi_email_outbox_job`·`pinvi_telegram_system_outbox_job` 각 96/일(둘 다 `*/15`, enqueue→종료 p50 약 19~20초, step 0.1초)
  나머지는 하루 1회. executor는 전부 `multiprocess_executor(max_concurrent=1)`(run event: STEP_WORKER_STARTING→STARTED 1.3초).
  pinvi-api 컨테이너: Manager compose가 command를 `uvicorn … --port 12801`로 덮어써 Dockerfile CMD의 `rm -rf
  $PROMETHEUS_MULTIPROC_DIR/*`가 빠졌고 `/tmp/pinvi-prometheus`에 죽은 PID 파일 16개가 남아 있었다(17개 중 PID 1 하나만 live).
- Common py 0.1.0.dev5 채택: 핀 `aefdc86`(dev3) → `8216eeb4`(태그 `py-v0.1.0.dev5` 병합 커밋), api·etl `uv.lock` 동반.
- outbox 점검 두 job을 asset job 하나 `pinvi_outbox_watch_job`(schedule `pinvi_outbox_watch_schedule`, `*/15`)으로 합쳤다 —
  두 asset은 독립이라 한쪽 실패가 다른 쪽을 막지 않는다. asset 이름·metadata·관리자 summary는 그대로.
- executor: job마다 `executor_for`. outbox 점검·planner는 in-process(run 하나 = 프로세스 하나), RetryPolicy 대기가 있는 하루 1회
  job 넷은 `RETRY_WAIT_EXECUTOR`(예전과 같은 multiprocess max_concurrent=1). outbox 점검 asset 둘은 `RetryPolicy(delay=60, EXPONENTIAL)`
  대신 `pinvi.etl.retry.watch_retry`(`retry_in_op`, op 안 60·120·240초 대기 + `seconds_to_wait=0`, 최대 3회)로 바꾸고 동기 함수 +
  `asyncio.run`이 됐다. 암묵 `__ASSET_JOB` 기본 executor도 `RETRY_WAIT_EXECUTOR`.
- planner schedule `* * * * *` → `2-59/5,59 * * * *`(59분은 리뷰 반영, 아래): 일간·주간은 `send_time`이 지난 첫 tick에 적재(최대 4분 59초 늦음), 특보는
  kor-travel-weather 특보 수집(`*/5`) 2분 뒤. run failure sensor 30 → 120초.
- 인프라 재시도 sensor 5개 → `infrastructure_retry_sensor_for_jobs` 하나 `pinvi_infra_retry`(대상 4 job — outbox 점검 job이 둘을
  대신한다, 정책 그대로). API 정적 목록 `PINVI_ETL_JOBS`·`PINVI_ETL_SCHEDULES`·`PINVI_ETL_SENSORS`를 맞췄다(다중 job sensor는
  `job_name` 없음 — 스키마 변경 없음). live 매트릭스 e2e 대상 job 이름도 갱신.
- pinvi-api: 정리를 이미지 진입점(`apps/api/docker-entrypoint.sh`, `find -mindepth 1 -delete`)으로 옮겼다 — command override와
  무관하게 돈다. CMD는 `exec uvicorn …`만. Common `prometheus_multiprocess` 압축은 쓰지 않았다(uvicorn worker 1개라 죽은 파일은
  재시작·exec 프로세스 몫뿐이고, 시작 때 비우면 된다).
- 배포 순서: API(정적 목록) → ETL(code server). 사이 구간에는 관리자 정적 목록과 live Definitions가 잠시 다르다(화면은 live를
  그린다). 새 sensor·schedule 이름이라 옛 instigator 상태는 넘어오지 않는다 — 코드 기본 RUNNING으로 뜬다.
- 적대 리뷰 반영(같은 날): (1) planner cron을 `2-59/5,59`로 — 23:58·23:59 예약이 같은 날 tick이 없어 영원히 오지 않던 것(재현), 하루 1,440개 `send_time`을 모두 대조하는 시험. (2) tick이 5배 드물어진 만큼 API tick 예산 60 → 240초(상한 110 → 280), Dagster 호출 timeout 120 → 300초 — 특보 30분 창 안 순환 속도 유지. (3) outbox 점검 시도마다 90초 상한(`run_watch`) — 한쪽이 멈춰도 다른 쪽이 돈다, 최악 780초 < 15분. (4) 은퇴 instigator 7개를 배포 뒤 멈추는 `python -m pinvi.etl.retired_instigators [--apply]`(runbook etl §4.9). (5) mocked fixture·live 시험의 옛 job 이름, gate·catalog 문구. (6) Prometheus 정리는 시작 때만 — exec 프로세스 파일은 남는다(observability에 기록).
- 로컬 측정·시험은 PR 본문. 운영 after 수치는 NOT_RUN(배포).

## 2026-12-12 (claude) — 공용 운영 콘솔(common ops console) 채택 포인터·T-OPS-CONSOLE 등록(문서만)

- kor-travel-common이 운영 콘솔 설계를 accepted로 머지했다(common PR #112 — `docs/architecture/ops-console.md`, ADR-022 WS 실시간
  채널·이벤트 원장·fan-out, ADR-023 운영 telemetry 공통화). PinVi 관점 요약을 `docs/integrations/kor-travel-common-ops-console.md`에
  두고(채택 화면, `{ops}` 계약, WS API origin 직결 + `Origin` 허용 목록 + 30초 1회용 ticket, 같은 transaction 원장·commit 순서 seq·
  두 번 미루는 deferred trigger, PinVi 자체 Dagster instance 브리지 leader, Prometheus 지표, 공용 Telegram 운영 그룹, 가림·보존),
  통합 인덱스에 행을 더했다. 계약은 링크만 — 복사하지 않는다.
- `T-OPS-CONSOLE`(P1 — 진행 중, common P0 먼저)을 `tasks.md`에 열었다: 설계 §13.1 체크리스트 15항 + PinVi 고유(요청 타임라인·
  debug logs·`api_call_logging`을 공용 레코드로, 타임라인이 PinVi → Map 호출을 잇는다).
- 같은 날 Map·geo·transport·weather·Manager에도 포인터 PR(Map P1, geo·transport·weather P2 다른 에이전트, Manager는 외부 선행 소유).
- 다음: common P0 릴리스 뒤 체크리스트 ①~③.

## 2026-12-05 (claude) — Map `3799e0d2` user·admin/full 재vendor — 주유소 transport_ref 짝(T-FUEL-STATION-REF ②)

- n150 회전(Map 3799e0d2 + PinVi ef4794c0)이 preflight "rotation pair contract admin digest differs"(계약 537ac006… ≠ Map
  b6bfe00e…)로 거절됐다. Map #1639가 OpenAPI를 바꿨는데 PinVi vendored 계약은 acf20df8이었다.
- `openapi.json`·`openapi.user.json`을 Map `3799e0d2`에서 byte-exact로 vendor(git blob id 일치 확인). admin(full) b6bfe00e…(= Manager
  preflight가 `git show <rev>:packages/kor-travel-map-api/openapi.json`의 sha256으로 계산하는 값), user 1210f2af…, service
  1da81cc1… 불변 — service 핀·revision은 `acf20df8` 그대로(#824 선례). 핀(`_kor_travel_map_snapshot_pin`·admin 리터럴·user 계약
  시험) + `generate_m05_pair_contract.py --write`.
- 계약 시험: transport_ref 판별 union 다섯 갈래 + `FuelStationTransportRef` 소비 필드 표, "vendored 밖" 단언을 "상태 id에 Map 패턴
  없음"으로 뒤집었다(휴게소와 같은 모양). 그 밖 변경은 설명문과 admin dedup `match_rule` enum(`score_or_proximity`, PinVi 미소비).
- 시험: 계약·M05·feature_detail·transport 계약 단위 246 통과(로컬 전용 live-sibling 비교는 Map 3799e0d2 user 파일을 env로 주어 통과).

## 2026-12-05 (claude) — 주유소 장소 상세 유가 칸(Map #1639 `transport_ref.kind="fuel_station"`, T-FUEL-STATION-REF ①)

- 문제: 검색 결과(또는 PG 장소 카드)로 주유소를 열면 유가가 없는 기본 카드였다 — 유가 시트(`TransportDetailDialog`)는 교통 레이어
  마커에서만 열렸다. PG place id(UUID)와 Map 주유소 상태 id(`f_global_p_…`)는 이름공간이 달라 카드에서 시트 경로를 부를 키가 없었다.
- Map #1639(#1635 위, open)가 주유소 place 상세에 `transport_ref = {kind:"fuel_station", natural_key:<uni_id>, state_feature_id}`
  (extra=forbid)를 싣는다. 휴게소(#849) 모양을 그대로 따랐다.
- API: `FuelStationTransportRef`(natural_key 1..400, state_feature_id는 휴게소와 같은 경로 패턴·128자)를 `TransportRef` union에,
  카드 `fuel_station_insights_available`(Map transport 호출 가능 = 플래그 + service token, 분류 `06020000` — `feature_selection
  .FUEL_STATION_CATEGORY` 재사용, ref kind fuel_station). 기존 `fuel_insights_available`(주유소 상세 응답, transport 직결 가격
  비교·추이)은 뜻이 달라 재사용하지 않았다 — 카드 플래그는 "칸을 열 수 있나", 응답 플래그는 "칸 안에서 직결을 부를 수 있나".
- 웹: `TransportPlaceInsights`에 fuel_station 갈래 → 새 `FuelStationPlaceInsights`(`InsightSection` "주유소 유가") →
  `useFuelStationPlaceInsights`(`/transport/fuel-stations/{state_feature_id}`) → 시트의 `FuelStationBody`를 export해 그대로 그린다
  (가격 비교·추이 요청·예전 본문 폴백 로직을 복제하지 않는다) + 고속도로 주유소면 짝 휴게소 먹거리. zod `FuelStationTransportRefSchema`
  (손으로 쓴 `@pinvi/schemas`), golden 재생성(필드 하나 추가).
- 검색 흐름: 검색 결과 클릭 → popup "상세보기" → `/features/{uuid}/detail-card` → `FeatureDetailCardBody` → 이 칸. 통합 검색
  (`GET /search`)과 여행 장소는 주유소를 거르지 않는다(`transport_place_overlap`은 nearby만, `exclude=place:06020000`은 in-bounds
  지도 선택자만) — 막는 곳 없음, 바꾸지 않았다.
- 재vendor 전: 계약 시험에 `FuelStationTransportRef not in schemas` 단언(#1639 머지 뒤 재vendor하면 깨진다 — T-FUEL-STATION-REF ②).
- 시험: pytest 단위(유효 ref·어긋난 키 7종 → null·플래그 행렬: 꺼짐·분류 불일치·휴게소 분류×주유소 키·주유소 분류×휴게소 키),
  vitest `FuelStationPlaceInsights.test.tsx` 10(플래그·키 없음 → 요청 0, 상태 id로 1회·상표·원/L, 응답 플래그 true면 uni_id로 비교 요청,
  404 숨김, 503 다시 시도), mocked e2e `place-fuel-station-detail.e2e.ts`(검색 → 상세, map-canvas 묶음 '주유소 장소 상세 시트').
  로컬(Docker python:3.12·node:26.13.1): API 단위 전체 통과(환경 의존 4건 제외 — compose·git·apps/mobile 없음), ruff·format·mypy
  --strict, web tsc·eslint·대상 vitest 4파일 49건. Playwright는 CI(map-canvas)에 맡겼다.

## 2026-12-05 (claude) — trip view 세 구간 요약을 kor-travel-weather에서 직접(Map `daily_summaries` 퇴역 1단계)

- 출처: weather `docs/design/weather-detail-state-cache.md` §9(digitie/kor-travel-weather#341) 1단계. PinVi `trip_weather_batch.py`(지난
  일자·오늘 끝난 구간)와 `weather_map_resolver.RESOLVER_SECTIONS`가 Map에 `sections=daily_summaries`를 묻던 것을 끊었다.
- 새 `app/services/trip_weather_summaries.py`: 좌표마다 weather `/resolve`(상세와 같은 `weather_detail.resolve_sources` — 이름만 공개로)의
  `daily_summaries` 선택 하나 → `POST /v1/service/weather/locations/batch`(`sections=["daily_summaries"]`, `daily_days` = 가장 이른 지난
  일자 + 오늘 + 여유 1, 상한 14). Map 해석과 동시에 분리 task로 시작, view는 예산만큼만 기다림(상한 25초 — 늦으면 뒤에서 끝나 resolve
  캐시를 채움). "모른다"(client 없음·resolve/청크 실패·`not_loaded`/`unavailable`·`missing`)는 그 날 다른 값이 없으면 `unavailable`,
  앞날은 영향 없음. Map fallback 없음.
- `_project`에 card_key별 요약 행·요약 모름 card_key·요약 날짜를 더했다(요약 실패가 앞날의 `no_data`를 `unavailable`로 바꾸지 않게 —
  종전 Map 경로는 위치 단위 실패라 날짜를 가리지 않았다).
- 지난 여행(오늘 이후 일자 없음)은 Map 배치·`/markers`를 부르지 않는다(관측·예보·특보는 어느 날짜에도 들지 않는다).
- Map client: `WeatherSection = current|forecasts`, `sections`를 늘 명시(생략 = 둘 다; Map은 생략을 "전부"로 읽는다), 빈 목록·요약은
  `ValueError`. 계약 시험은 PinVi 부분 ⊂ Map 계약 + `{current, forecasts}`를 핀. 해석 `selection_version`은 올리지 않았다(넓을 뿐 틀리지 않은
  옛 집합 — 올리면 배포 직후 전 행 재해석이 1.5초 예산에 몰린다).
- 배선: `build_trip_view(weather_detail_client=)` — 소유자 view·공유 view 둘 다. Telegram 일일 안내는 `summary_client=None`(리뷰 N6).
- #862 리뷰 반영: B1 `MapWeatherBundle.current`·`daily_summaries`에 `= None`(Map 2단계가 키를 지워도 해석 유지, 계약 시험
  `_MAP_OPTIONAL_FIELDS` + 키 없는 묶음 해석 시험). N1 요약 semaphore를 client(worker)당 하나·2자리로(상세 몫 2자리 남김). N2 고른 요약
  위치를 Map 해석 행 `measurement_point["daily_summary"]`(7일)에 남겨 차가운 worker도 resolve 없이 배치만 — 다른 resolve 부분이
  "모른다"여도 요약 선택은 남김, Map 해석이 행을 쓴 뒤(`rows_ready`)에 SQL `||`로 병합; 지표 `pinvi_trip_weather_summary_features_total
  {outcome}`, 예산 초과 integration 시험. N3 `missing`이면 그 좌표 resolve 캐시(`forget_resolve`)와 남긴 선택 삭제. N8 §10.6에
  `/nearest`·`/locations/{id}`만 가르는 읽기 전용 명령.
- #862 델타 리뷰 B2: 남긴 선택의 요약 부분이 `ok`가 아니면(`no_data` 포함 — 같은 id가 남았지만 요약이 사라진 세대) `missing`과
  같이 "선택이 틀림"으로 — 그 view는 "모른다", resolve 캐시·남긴 선택 삭제(확인된 "없음"이 7일 남지 않게). 지우는 UPDATE는 그 틀린
  location_id를 가리킬 때만(더 새 선택 보존). `STALE_RETRY` 재해석이 남긴 선택을 지우는 것을 문서화, §10.6 `grep -c … || true`.
- vendored weather OpenAPI는 그대로(상세가 이미 `daily_summaries`·`daily_days` 사용).
- 시험: unit `test_trip_weather_summaries.py`(창·선택 하나·같은 좌표 한 번·없음/모름 구분·청크/세대/부분 실패·상한), Map client sections
  명시·거절, 계약 핀; integration `test_weather_via_map.py` trip view(Map 배치 `current,forecasts`만·요약 값은 weather 직결 값·client 없음/
  weather 실패 `unavailable`·빈 요약 `no_data`·지난 여행 Map 배치 0). 로컬은 unit 155건(scratch 의존성)만, integration은 CI.
- 배포 확인 절차: `docs/integrations/kor-travel-weather.md` §10.6(Map 접근 로그 `sections=daily_summaries` 0건 — POST 배치 본문은 로그에
  없어 PinVi revision으로 판정).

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

## 2026-12-04 (claude) — 지도 묶음 후속: 키보드·장소 묶음 확대·거품 모양·쌓임(#859 후속)

- 출처: #859 리뷰가 남긴 후속 넷(소유자: 지금 처리).
- ① 키보드: `components/map/MapMarkerKeyboard.tsx` — `MapMarkerSkipLink`("지도 표식 건너뛰기", 평소 sr-only, 포커스 시 지도
  왼쪽 아래 카드)를 표식 층 바로 앞, `MapMarkerSkipTarget`(tabIndex -1)을 바로 뒤에 탐색·여행 지도 둘 다. 해시를 바꾸지 않고
  도착점으로 포커스만. 묶음 확대(`lib/useClusterZoomAnnouncement.ts`): 누른 거품은 사라지므로 `map.getCanvas()`로 포커스,
  다음 새 데이터(탐색: in-bounds·캐시, 여행: 지도 장소 조회)에서 polite `MapZoomAnnouncement` "확대됨 — N곳 표시"(N = 장소 +
  서버 묶음 장소 수; 장소 층 없는 여행 지도는 이동 끝에 일정 장소 수). 기존 앱에 공용 알림 유틸이 없어 지도 전용으로 두었다.
- ② 장소 묶음: 탐색 지도 장소·날씨 `ClusterLayer`, 여행 지도 일정 핀·지도 장소 `ClusterLayer`에 `renderCluster` =
  `ClientClusterBubble`(라이브러리 `ClusterMarker` 모양 그대로) → 서버 묶음과 같은 `zoomIntoCluster`(notifyUserMove →
  clusterFlyZoom(z, getClusterExpansionZoom)). `useLocationFollow`의 문서 캡처 리스너(기본 거품 클릭 감지)는 안전망으로 둔다
  (`data-is-cluster` 그대로라 두 번 알려도 무해).
- ③ 세로 겹침: 거품을 핀(40×60, 끝이 좌표)+아래 라벨(~20px) — 세로 ~84px·가로 40px — 에서 좌표 가운데 원(지름 44px, 개수 글자는
  원 안)으로. 합치기는 원형 반경이라 차지하는 자리가 등방이어야 한다: 반경(44) ≥ 지름(44)이면 겹침을 크게 줄인다(완전히 없애지는 못한다 —
  supercluster가 합친 거품을 가중 중심으로 옮겨 A@0·B@40 → 20, C@50이면 30px로 겹친다). 반경 60은 세로 60~84px 겹침이 남고 가로로 떨어진 거품까지 합친다. 32px 핀은 48+20=68px로 겹치고
  터치 목표 44px 미만. 원 안 글자는 `clusterBubbleText`(1만 미만 그대로, 1만~10만 "1.2만곳", 10만 이상 "23만곳" — 5자 이하)·
  `clusterBubbleFontSize`(굵은 폭 어림 ≤ 42px, 11~13px). 정확한 개수는 화면 읽기 이름·`data-feature-count`. live helper는
  이제 aria-label에서 개수를 읽는다.
- ④ 쌓임: 클라이언트 묶음 거품 `MARKER_Z_CLIENT_CLUSTER` = `MARKER_Z_BASE`(보통 층 — 모은 마커와 같은 층, 서버 묶음 거품 0~99 위).
  이제 지도에 그리는 마커는 모두 z 값을 준다.
- 리뷰 반영(#860): UX — 클라이언트 묶음 거품도 같은 원(44px·`CLUSTER_COLOR` 흰 글자 ≈10.5:1·"N곳 묶음 — 눌러 확대"; 라이브러리
  기본 30px #51bbd6 흰 글자 ≈2.2:1을 버림), 서버 거품은 `pinvi-server-cluster-bubble` 클래스로 구별, 도착점도 포커스 시 보임,
  실패 조회는 `cancel`. 정확성 — 알림 세대(`requestToken`): 누르기 전에 떠난 조회가 비행 중 도착해 확대 전 N을 알리던 문제,
  빠른 두 번째 누름의 `moveend` 구독 중복(앞 구독 off). N = 이 화면에 그리는 것(탐색: 항목 + 서버 묶음 합, 여행: 지도 장소(숨김
  제외) + 칩 묶음 합 + 화면 안 일정 장소), 0이면 "확대됨"만. live는 확대 뒤 응답으로 기대 문구를 만들어 정확히 비교.
- 시험: Vitest — `ServerClusterBubbleLayer.test`(가운데 원·지름 ≥ 44·반경 ≥ 지름 방향 무관, 글자 줄임·폭, `ClientClusterBubble` z·풀림 줌),
  `useClusterZoomAnnouncement.test`(캔버스 포커스·다음 데이터에서 한 번·이동 끝 셈·polite), `markerStacking.test`(클라이언트 묶음 층),
  `FeatureMapView.followIntent`(장소 묶음 → notify 뒤 z13·캔버스 포커스, 건너뛰기 링크 순서·포커스), `TripMapView.categoryChips`
  (일정 핀 묶음 → z15, 건너뛰기). live: NEAR-048·050에 확대 뒤 캔버스 포커스·알림, 거품 글자 `BUBBLE_TEXT_RE`; 새 NEAR-051(탐색 지도
  건너뛰기 링크, desktop, read-only).

## 2026-12-04 (claude) — 서버 묶음 거품 층 공용화(#857 후속, #859)

- 출처: #857 journal "탐색 지도는 묶음·장소를 한 `ClusterLayer`에 섞어 다시 묶는 구조가 그대로다 — 후속".
- 문제: `FeatureMapView`가 `toExplorePoints`의 서버 묶음과 장소를 한 `ClusterLayer`(반경 48px)에 넣었다. 합친 거품 숫자가 장소
  수가 아니라 점 개수(묶음 수)였고, 그 거품은 라이브러리가 직접 확대해 공용 확대(`notifyUserMove` + `clusterFlyZoom`)를 건너뛰었다.
- 첫 수정(묶음을 전혀 합치지 않고 그대로)은 리뷰 2인이 막았다: '전체' z8 수도권에서 서울 25개 구가 150×120px 안에 겹쳐 읽을 수
  없고, z12 동 묶음이 맞닿고, 휴대폰에 DOM 마커가 최대 500개(화면 밖 생략도 사라짐).
- 최종: 공용 `ServerClusterBubbleLayer`(`components/map/ServerClusterBubble.tsx`) — 탐색 지도·여행 지도(#857 자체 렌더 대체)의 유일한
  서버 묶음 그리기. 서버 묶음끼리만 `ClusterLayer`(반경 44px, z13까지)로 화면 충돌을 합치고, 합친 거품 라벨은
  `getLeaves(id, Infinity)` 장소 수 합(`sumServerClusterLeaves`), 누르면 `notifyUserMove` 뒤 `clusterFlyZoom(z, getClusterExpansionZoom)`
  = max(+2, 풀림 줌), 상한 17. 합쳐지지 않은 묶음은 그 거품 그대로. 화면 밖은 그리지 않는다. 겹치면 큰 묶음이 위 —
  `serverClusterZIndex`(log2 비례, 0~99). 거품 층은 모든 보통 마커 아래(UX 재리뷰: 4~99가 일정 핀·날씨·내 위치(0/auto)를 덮었다) —
  `MARKER_Z_BASE` 0 → 100, `MARKER_Z_SELECTED` 1 → 200(클릭 승격 1001+ 아래), 내 위치(탐색·여행)도 `zIndex={MARKER_Z_BASE}`.
  탐색 지도 장소/묶음 나누기는 `splitServerClusters`(여행 지도는 응답 `clusters`를 바로 쓴다 — 나눌 것이 없다). 화면 읽기 이름은
  "N곳 묶음 — 눌러 확대"로 통일. 숨은 범례(응답 묶음마다 하나)·빈 결과 판단·탐색 지도 '전체' 묶음 정책은 그대로.
- 시험: Vitest `ServerClusterBubbleLayer.test.tsx`(합 45곳·`getLeaves(id, Infinity)`·풀림 줌 전달·반경/줌·z 순서·`clusterFlyZoom`),
  `FeatureMapView.followIntent.test.tsx`(서버 묶음은 반경 44 층으로만, 합친 거품 7곳 → notify 뒤 flyTo z12), `exploreMapPoints`,
  `TripMapView.categoryChips` 갱신. live NEAR-048·049·050 불변식을 "안쪽(화면 − 2×반경 88px) 응답 묶음 feature_count 합 ≤ 그린 거품
  라벨 합 ≤ 바깥쪽(화면 + 88px) 합, 거품 수 ≤ 바깥쪽 묶음 수"(합친 거품은 가중 중심이 화면 안일 때만 그려져 가장자리에서 정확한 합이
  깨진다 — 정확한 합은 단위 시험)(`helpers/serverClusters.ts`, 수·라벨 함께 poll)로, 누를 거품은 `elementFromPoint`로 가려지지 않은 가운데 것,
  확대는 zoom ≥ +2. `readInBounds`에 `clusterPoints`(개수·자리).

## 2026-12-03 (claude) — 모바일 설치용 APK EAS 빌드 경로 복구

- 계기: 소유자 요청으로 `preview` APK를 EAS로 빌드했는데 main 그대로는 두 가지로 막혔다. ① EAS 이미지 node 26.13.1의 npm은
  11.20.0이라 `.npmrc` `engine-strict`가 `npm ci`를 `EBADENGINE`으로 멈춘다(빌드 37fc29c2, Install dependencies 실패). ②
  `EXPO_PUBLIC_PINVI_API_URL`이 `eas.json`에도 EAS 환경 변수(preview·production 모두 0건)에도 없어 번들이 `localhost:12801`을 본다.
- 수정: `apps/mobile` `eas-build-pre-install` → `scripts/mobile-eas-pre-install.sh` — root `engines.npm`을 설치하고, `development`
  밖 profile에서 API 주소가 비었거나 로컬이면 의존성 설치 전에 빌드를 멈춘다. 운영 도메인은 커밋하지 않고(AGENTS.md 보안 감사)
  EAS 프로젝트 환경 변수로 둔다 — 절차 `docs/runbooks/mobile-eas-build.md`(새 runbook, 인덱스·mobile README 연결).
- 검증: 같은 두 수정(API 주소는 로컬 전용 커밋으로 주입)을 얹은 로컬 사본으로 EAS `preview` 빌드 c0eefc7c FINISHED(APK, 0.1.0/1,
  package id는 `app.json` 그대로). 이 PR의 훅은 그 위에 버전 하드코딩 제거·API 주소 가드를 더한 형태다. 실기기 smoke는 미실행.
- 남은 것: 소유자가 EAS preview·production 환경에 `EXPO_PUBLIC_PINVI_API_URL`을 등록해야 이 PR 뒤 빌드가 통과한다.
- 후속(같은 날): 소유자 기기에서 c0eefc7c APK가 실행 직후 흰 화면에 멈췄다(logcat 없음). 정적 조사 — 앱이 시작 때 읽는 환경 값은
  `EXPO_PUBLIC_PINVI_API_URL` 하나뿐이고 없어도 던지지 않는다. `expo-updates` 없음, splash는 Expo Router가 첫 마운트에 숨긴다. 그
  뒤 루트 레이아웃은 글꼴(`useFonts`)이 끝날 때까지 `null`을 그리고, 오류 경계가 없어 release 렌더 오류는 화면에 아무것도 남기지
  않는다. 로컬 `expo export:embed --platform android --dev false`는 성공(4315 모듈, 자산 35개 — Pretendard 4종 raw 포함), EAS 로그에도
  번들·자산 경고가 없다. 원인 확정은 logcat이 필요하다. 그래서 흰 화면을 없애고 원인을 화면에 남기도록 루트 `_layout`에
  `ErrorBoundary`(오류 이름·메시지·스택·API 주소·다시 시도, NativeWind·커스텀 글꼴 없이 그림)와 글꼴 대기 4초 상한 + 보이는 부팅
  스피너를 넣었다. 검증: mobile typecheck·lint·test(66)·check:styling·doctor.
- 리뷰 반영(두 리뷰 APPROVE 뒤): 훅은 비-development profile에서 `https://`만 허용(release는 평문 http 차단 — http·LAN·
  `10.0.2.2`·`0.0.0.0`도 거부). `ErrorBoundary`는 던진 값을 Error로 정규화하고 원시 스택은 `__DEV__`·비-production
  profile(`EXPO_PUBLIC_PINVI_BUILD_PROFILE`)에서만. `eas.json` `cli.version >= 27.11.0`·`appVersionSource: remote`·preview도
  `autoIncrement`·profile마다 `environment`. CI `mobile.yml` paths에 훅 추가 + `bash -n`. runbook에 keystore 첫 생성(대화형
  `eas credentials`·백업)·preview↔Dev Client 같은 package id·VERSION_DOWNGRADE·흰 화면 분류·오류 경계 한계·logcat 명령.

## 2026-12-03 (claude) — 여행 지도를 줄이면 '휴게소' 칩이 "장소가 없습니다"(prod 회귀)

- 신고: 소유자 모바일(Samsung 브라우저) 여행 지도(레고랜드 여행, 50 km 축척 — 파주~대전~원주)에서 '휴게소' 칩 → "이 범위에 고른
  분류(휴게소)의 장소가 없습니다". 그 범위에 휴게소 수십 곳이 살아 있다.
- 재현(prod read-only, pinvi-api 컨테이너 안에서 PinVi 클라이언트로 Map in-bounds, bbox 126.4,36.3,128.1,37.9, `match=place:06040100`):
  z7 sido items 0·clusters 8, z8~10 sigungu items 0·clusters 39, z11~12 eupmyeondong items 0·clusters 58 — 어느 줌이든 묶음 합 79곳,
  개별 항목은 0. Map은 계약대로 낮은 줌에서 묶음만 준다(Map 변경 불필요).
- 원인: `TripMapView.fetchFeaturesInBounds`가 `data.items`만 담고 `data.clusters`를 버렸다. 탐색 지도(`toExplorePoints`)는 묶음을
  그린다. 빈 결과 문구는 그린 장소(`featurePoints`)만 셌다. NEAR-047은 탐색 지도 z15라 이 길을 지나지 않았다.
- 수정: 여행 지도가 응답 묶음을 담아, 칩으로 분류를 골랐을 때 탐색 지도와 같은 묶음 거품(`CLUSTER_COLOR`, "N곳")으로 그리고 누르면
  그 자리로 두 단계 확대(`notifyUserMove`·`userMovedRef` — 따라가기·늦은 재맞춤이 되돌리지 않게). 빈 결과 문구는 장소·묶음이 모두
  없을 때만. '전체'는 지금처럼 묶음을 그리지 않는다(여행 장소 곁 보조 정보 — 낮은 줌에서 여행 지도를 덮지 않게). 칩을 바꾸면 낡은
  묶음은 바로 내린다. 숨은 범례 `trip-map-feature-cluster`(data-feature-count).
- 시험: Vitest `TripMapView.categoryChips.test.tsx` 4건(묶음만 온 범위 = 거품·빈 문구 없음, '전체'는 묶음 없음, 거품 → flyTo z+2,
  칩 변경 시 낡은 묶음 제거·새 응답이 비면 빈 문구). live NEAR-048(`specs/nearby/trip-map-rest-area.live.spec.ts`, `[e2e]` 빈 여행 →
  127.25,37.1 z8 → '휴게소' → 묶음 수 = 응답 clusters, 빈 문구 없음 → 거품 → 더 큰 zoom 재조회).
- 리뷰 반영(#857, 소유자: '전체'는 묶음 없음 유지): ① 거품 개수를 `title`(hover 전용) 대신 `label`로 — 휴대폰에서도 "N곳"이 보인다.
  공용 `components/map/ServerClusterBubble.tsx` + `lib/exploreMapPoints.ts`의 `clusterFlyZoom`(+2, 상한 17)·`clusterCountLabel`을
  여행 지도·탐색 지도가 같이 쓴다(탐색 지도도 같은 hover 전용 문제였다). ② 여행 지도는 서버 묶음을 `ClusterLayer`로 다시 묶지
  않고 그대로 그린다(재묶음은 이웃 시군구 묶음을 합쳐 개수가 묶음 수로 바뀌고 라이브러리 확대가 `zoomIntoCluster`를 건너뛰었다).
  탐색 지도는 묶음·장소를 한 `ClusterLayer`에 섞어 다시 묶는 구조가 그대로다 — 후속. ③ NEAR-048 거품 locator를 `/곳 묶음 — 눌러
  확대$/`로 좁히고(교통 마커 묶음 제외) 숨은 범례가 아니라 그린 거품 수를 센다. ④ 묶음 개수에는 이미 여행에 넣은 장소가 들 수
  있다(서버 개수라 뺄 수 없다) — 코드 주석·CHANGELOG.
- 2026-12-03 prod NEAR-048(배포 전) 2/2 실패 — 예상대로. 웹 요청 z8 응답 items 0 · clusters 44(desktop)/31(mobile)인데 그린 것 0.

## 2026-12-03 (claude) — live NEAR-046 휴게소 유가 연결률 기준 50 → 90%

- 소유자 승인. #847 prod 실행 실측 97.5%(39/40, 경부선 두 구간·영동선 한 구간)를 보고 `MIN_FUEL_PRICE_RATIO_PCT`를 시작값 50에서 90으로.
  한두 곳 빠지는 것은 견디고 연결이 무너지는 회귀는 잡는다. 카탈로그(nearby.yaml·INDEX.md) 문구, resume, tasks(T-REST-AREA-FUEL →
  tasks-done) 정리.

## 2026-12-02 (claude) — live NEAR-046·047: 휴게소 유가가 실제로 보이는지(prod read-only)

- 계기: prod `GET /transport/markers-in-bounds?layers=rest_area`의 휴게소 200곳 전부가 `fuel_prices: null`(`has_gas_station`·
  `route_name`도 null)이었다. 원인은 상위이고 수정 중이다. 휴게소 유가를 보는 live 검사가 없어 아무것도 잡지 못했다.
- `specs/nearby/rest-area-fuel.live.spec.ts`: NEAR-046(API) — 경부선 두 구간·영동선 한 구간의 rest_area 레이어에서 휘발유·경유 가격
  있는 휴게소 비율 ≥ `MIN_FUEL_PRICE_RATIO_PCT`(50%, 시작값), 표본 ≥ 10곳, 구간마다 `fuel_price_freshness` 있고 stale 아님(soft).
  실패 메시지 "휴게소 유가 연결률 X% < 기준 Y%", 구간별 수·null 필드 수·신선도·전체 연결률을 annotation으로. NEAR-047(UI) — '휴게소
  유가' 칩만 켜고 검색 '기흥휴게소'로 간 뒤 그 유가 마커 → 상세보기 → `feature-detail-card-body-price`에 원 단위 숫자. 데이터가 비어도
  skip하지 않는다 — 상위 수정 배포 전에는 prod에서 실패가 맞다. 새 testid 없음(기존 `map-kind-chip-price`·`data-interaction-id`·
  `feature-detail-card-body-price`).
- 발견: 휴게소 transport 대화상자(`transport-fuel-prices`)는 2026-11-16 지도에서 뺀 뒤 열 길이 없다(NEAR-006 blocked). 사용자가 보는
  휴게소 유가는 Map price feature 상세 카드뿐인데, PinVi `_price_items`는 Map 상세 `detail.items|prices`만 읽고 Map krex 휴게소 유가
  feature는 `detail`이 비어 있다(가격은 목록 응답 `price_summary`에만) — NEAR-047은 상위 수정 뒤에도 "가격 행이 없다"로 실패할 수
  있다. tasks T-REST-AREA-FUEL ②.
- 검증: Linux(WSL, Node 26 container) `tsc --noEmit`·eslint(바꾼 spec)·`test:e2e:live-catalog:index`. Playwright 미실행(N150 전용, 소유자가 실행).
- 개정(같은 날, 소유자 결정 — 휴게소는 장소 칩, 유가·먹거리는 장소 상세): NEAR-047을 '휴게소' 분류 칩(`map-group-chip-06040100`) →
  기흥휴게소 **장소** 마커 → 상세 → `feature-detail-card-body-rest-area-fuel-station`에 원 단위 가격으로 다시 썼다. 옛 전제('휴게소 유가'
  칩·Map price feature)는 Map 419 퇴역으로 없고 PinVi `feat/rest-area-chip`이 그 칩을 뺀다 — 위 "발견"의 `_price_items` 경로는 더 쓰지
  않는다. NEAR-046은 `fuel_prices` 옛 단일 객체와 Map #1604 목록을 모두 센다. 배포 순서: Map #1604 → PinVi feat/rest-area-chip → 실행.
- 2026-12-03 prod 실행(N150, `--head --area nearby --project desktop --grep 'NEAR-04[67]'`, c44609af): **2/2 통과**. 그 전에
  #854(이름 매칭 폴백 걷기)에 맞춰 NEAR-047을 고쳤다 — 카드 `transport_ref.kind=rest_area`가 없으면 명시 실패, 상세 요청 경로는 그
  `state_feature_id` 하나(`/by-place` 단언 제거). 실측: NEAR-046 세 구간 11·17·12곳, 유가 연결률 97.5%(39/40), route_name·
  has_gas_station null 0, freshness age ≈2950s/max 172800s stale=false. NEAR-047 기흥휴게소(부산방향) → `/transport/rest-areas/
  f_global_p_2c6b1b418d0744c4` 200, 주유소 1행(휘발유 1,829·경유 1,824·LPG 1,169원/L), 화면 칸 data-state=ok.
## 2026-12-03 (claude) — T-REST-AREA-REF ②: 휴게소 이름 매칭 폴백 걷기

- Map #1604가 휴게소 place에 `transport_ref.kind="rest_area"`(`state_feature_id`)를 내므로 #849의 임시 폴백을 걷었다: API
  `GET /transport/rest-areas/by-place`·`transport_layers.rest_area_for_place`·`_name_key`·반경/상한 상수·로그
  `transport.rest_area_name_fallback`/`…_match_miss`·설정 `PINVI_REST_AREA_NAME_MATCH_FALLBACK_ENABLED`, 웹 `restAreaForPlace`·
  `RestAreaTarget`(place 갈래). 카드 `rest_area_insights_available`은 이제 `transport_ref` rest_area가 있어야 true다.
- 키 없는 카드: 서버 플래그가 false라 칸·요청이 없고, 웹도 `transport_ref.kind !== 'rest_area'`면 칸을 그리지 않는다(옛 서버가 플래그를
  true로 줘도) — 기본 카드 그대로, 오류도 엉뚱한 휴게소도 없다. 옛 주소 `/rest-areas/by-place`는 상태 id로 해석돼 404.
- 시험: API 통합(`test_rest_area_place_api.py`)을 상태 id 경로로 옮겨 `fuel_prices` 모양 시험을 지키고 "폴백 없음" 시험을 더함, unit
  `test_rest_area_availability` 표 갱신, Vitest·mocked e2e(키 없는 카드 = 칸 없음·요청 0건).
- 머지 조건: transport 휴게소 re-key 배포가 살아 있음. 회전 뒤 Map 상태 job → PG 휴게소 적재
  (`feature_place_transport_rest_areas_job` — `transport_ref`를 쓰는 것은 Valkey 상태 job이 아니라 이 PG job이다) → 휴게소 feature
  215건 모두 `transport_ref kind=rest_area` 확인.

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

## 2026-12-03 (claude) — Map 휴게소 정체 변화(ADR-136) 뒤 PinVi POI 재매핑 도구

- 계기: Map #1604 + transport 휴게소 re-key 뒤 Map PG가 옛 휴게소 215건을 퇴역시키고 새 UUID로 다시 만든다(redirect 없음). PinVi
  여행·추천 POI의 옛 UUID는 batch 해석에서 `retired`가 된다. Map §5는 4a(큐레이션) 뒤 "UUID 짝을 PinVi POI 재매핑에 넘긴다".
- 저장 위치 조사: `trip_day_pois`·`curated_plan_pois`(`feature_id` + UUID shadow `feature_uuid`), `feature_suggestions`(옮기지
  않음 — M05 규칙), `weather_location_links`·process-local feature 캐시(캐시라 옮기지 않음), M05·큐레이션 영수증(append-only).
- `app.services.rest_area_identity_remap` + `python -m app.commands.rest_area_identity_remap`: dry-run 기본, `--apply`는 활성 admin
  행위자·사유 필수, `--expect-pairs`. 분류 `found/remappable/ambiguous/unpaired/conflict/curation_bound/already_new` — M05와 같은
  축 규칙(UUID 정본, shadow는 이동만), 영수증에 묶인 추천 POI는 건드리지 않음. 행마다 `admin_audit_log` 한 줄(같은 `request_id`).
- 입력: Map에 짝 API가 없어 짝 파일(`kor-travel-map.rest-area-identity-pairs.v1`)을 받는다 — 형식·Map SQL·순서는
  `docs/runbooks/rest-area-identity-remap.md`. 파일은 fail-close 검증(짝 옛 UUID ⊆ 퇴역 목록, 새 UUID ∉ 퇴역/옛).
- 검증: unit(파일 검증·분류) 로컬 통과. 통합 시험(실제 PG, dry-run·적용·감사·멱등)은 로컬 Docker bridge 네트워크 장애로 못 돌렸다 — CI.
- 리뷰 반영(prod/data·정확성): 짝 파일에 `active_rest_area_feature_uuids` — 새 UUID는 살아 있는 휴게소여야 하고 옛 둘이 한 새
  UUID로 모이면 거부. `--apply`에 `--expect-pairs`·`--expect-ambiguous`·`--expect-sha256` 필수(dry-run이 sha256 출력, 불일치는 DB
  전에 종료 2). 여행 POI `feature_link_broken_at`을 지우고 감사 before에 남김. runbook: 재-dry-run `remappable>0`이면 한 번 더
  적용, 순서에 PG `feature_place_transport_rest_areas_job` 명시, 남는 사본(`feature_snapshot`·`trip_poi_place_details`) 설명,
  request_id 단위 되돌리기 SQL(수 불일치면 전부 rollback — 통합 시험이 runbook 블록을 그대로 실행).

## 2026-12-03 (claude) — ETL: provider 형식 변경(schema drift)은 Dagster 재시도 없이 바로 실패

- 계기: 모든 `python-*-api`가 검증된 필드가 응답의 모든 행에서 사라지면 `*SchemaDriftError`(`retryable=False`)를 낸다(kasi는
  #851 핀 `132ff7c2`부터). `pinvi_kasi_special_days`의 `RetryPolicy(max_retries=3, 60s 지수)`는 같은 답을 세 번 더 받으려고 약 11분을
  기다리고 할당량을 쓴다.
- `apps/etl/pinvi/etl/provider_errors.py`: `find_provider_drift_error`(cause·context·ExceptionGroup을 순환 안전하게 탐색, 기준 =
  `retryable is False` + 이름 `*SchemaDriftError` 또는 `result_code == "SCHEMA_DRIFT"`), `fail_fast_on_provider_drift(provider)`가
  `Failure(allow_retries=False)`로 바꾼다(metadata = provider·오류 이름·endpoint·빠진 필드 이름, 값 없음). 재시도 가능·판단 불가
  (`retryable=None`) 오류와 이미 `Failure`인 예외는 그대로 둔다.
- 적용: python-*-api client를 부르는 ETL asset은 KASI 특일 하나다(weather horizon·telegram planner는 PinVi/weather HTTP라 대상 밖).
  시험은 실제 `kasi.parser.parse_function_response`가 낸 drift로 asset을 돌려 `allow_retries=False`·client/engine 정리를 확인하고,
  provider resource를 쓰는 asset이 helper를 빠뜨리면 깨지는 구조 시험을 둔다.

## 2026-12-03 (claude) — Map acf20df8 재vendor(user·admin/full·service) — 휴게소 transport_ref·fuel_prices 목록 짝

- 계기: n150 회전(Map acf20df8 + PinVi d769ede1)이 preflight에서 거절 — "rotation pair contract admin digest differs"
  (계약 320d1dff… ≠ Map 537ac006…). Map #1604가 머지됐는데 PinVi vendored 계약은 31292c6f였다.
- 세 스냅샷을 Map `acf20df8`에서 byte-exact로 vendor(admin=`openapi.json` 537ac006, service 1da81cc1, user 96aa1522). 핀:
  `_kor_travel_map_snapshot_pin.py`·admin 계약 시험 리터럴·`test_kor_travel_map_contract.py`, service 쪽(`.env.example` 두 쌍,
  `api.yml` wheel 검증, `kor-travel-map-service-provenance-v1.json`, cache-target·feature-request·reconciliation 계약 시험) revision까지
  acf20df8, `generate_m05_pair_contract.py --write`로 M05 pair 재유도(operation digest 불변 — operation 추가·삭제 없음).
- 계약 시험: `transport_ref` 판별 union 네 갈래 + `RestAreaTransportRef` 소비 필드 표(T-REST-AREA-REF ①), "vendored 밖" 단언을
  "상태 id에 Map 패턴 없음" 단언으로(PinVi 경로 패턴이 더 좁다). transport fixture를 새 모양(`fuel_prices` 목록, `match_key` 없음,
  `std_rest_code`·`route_code`)으로 — 옛 단일 객체는 `REST_AREA_FUEL_PRICE_LEGACY`로 전환기 관용 시험에만.
- `31292c6f`..`acf20df8`에서 OpenAPI를 바꾼 것은 #1604뿐(#1603·#1605 API 불변). 새 필드(`fuel_link`·`join`·검토 목록)는 PinVi가
  읽지 않고 `extra=ignore`라 파서 변경 없음 — 목록 `fuel_prices`는 #848이 이미 받는다.

## 2026-12-02 (claude) — #849 휴게소 장소 상세: #848 위로 rebase, Map transport_ref 경로, 리뷰 2건 반영

- 소유 경계(조정 결정): `fuel_prices` 해석·정규화·표시 이름 함수는 #848이 소유한다. #849는 #848 위로 rebase하고 자체 정규화
  (`rest_area_fuel_stations`)·Python 라벨·`RestAreaStationFuelPrices`·`RestAreaPlaceDetailResponse`·zod 사본을 걷었다. `/by-place`는
  `/rest-areas/{id}`와 같은 `TransportDetailResponse`를 내고 `fuel_prices`를 떼지 않는다 — 계약을 어긴 행은 항목을 무효로 해 503.
- Map #1604가 공개 상세 `transport_ref.kind="rest_area"`(`state_feature_id`)를 낸다 → 정상 경로는 웹이 `/transport/rest-areas/{id}`를
  바로 부른다. vendor 전이라 `RestAreaTransportRef`를 선택으로 받고(#844 방식), 계약 시험에 "아직 vendored 밖" 단언(재vendor 때 깨진다).
  이름 + 500 m는 임시 폴백(`PINVI_REST_AREA_NAME_MATCH_FALLBACK_ENABLED`, 쓰일 때마다 로그) — T-REST-AREA-REF로 걷는다.
- 리뷰 반영: 카드 플래그에 service token 있는 Map client 조건, `/by-place` 공백 이름·국내 범위 밖 좌표 400, 표시 이름은 #848의
  `restAreaFuelStationLabel`만(실제 행 fixture 평택(평택)/제천·처인(포천)/null·밀양영남루(울산)/밀양 — 마지막 괄호가 정본), 주유소마다
  가격 영역 이름 = h4 제목, 먹거리 제목 h4, 관측 시각 한 번만, LPG만 있는 휴게소 빈 문구, 휴게소 마커 전용 키 `rest-area`(Map
  `fast-food`를 분류 `060401*`일 때만 바꿈 — 패스트푸드·분식 음식점은 maki SVG 그대로), `FeatureDetailCardBody` 주석, ADR-086 결과에
  분류(기본 화면 값 + 임시 이름 매칭 예외), 설계 §9, tasks T-REST-AREA-REF.
- 라벨 시험은 #848의 마지막 괄호 규칙(#848 작업 중, 아직 push 전)을 기대한다 — #848이 그 수정을 push하면 다시 rebase한다.

## 2026-12-02 (claude) — 지도 '휴게소' 칩 + 휴게소 장소 상세(방향별 유가·먹거리), '휴게소 유가' 칩 제거 (소유자 결정)

- 소유자 결정: 고속도로 휴게소는 칩 줄의 **장소 칩**('휴게소', #842 역·공항과 같은 방식)으로 보고, 유가(방향별)·먹거리는 그 장소의
  상세 시트에서 본다. 2026-11-16 "교통 레이어에서 공항·휴게소 제거"(#749, NEAR-002)는 그대로 — 레이어 체크박스는 되살리지 않는다.
- Map 확인(origin/main): 분류 `06040101`(부모 `06040100` 고속도로 휴게소). PG place와 Valkey 상태는 같은 자연키 `name::::`로
  `make_feature_id`를 부르지만 **id가 다르다** — PG는 역지오코딩 `bjd_code`가 해시에 들고(PinVi가 보는 id는 rev 309 이후 PG UUID),
  상태는 `bjd_code=None`(`f_global_p_…`). 휴게소에는 `transport_ref`도 없다. → PinVi 서버가 장소 이름·좌표로 찾는다(근처 500 m →
  NFKC 이름 일치 → 가장 가까운 곳 → 상세). ADR-136이 이름을 휴게소 정체로 고정해 매칭이 안정적이다.
- 칩: `EXPLORE_CATEGORY_GROUPS`에 '휴게소' `06040100`(접근 이름 "휴게소(고속도로)", P-06, Hamburger = Map maki `fast-food`를
  `MARKER_ICON_GLYPHS`에 묶음 — 웹·모바일 Glyph 표 함께). '휴게소 유가'(`price`) kind 칩은 뺐다 — Map 419가 PG 유가 price feature를
  모두 퇴역시켜 늘 빈 지도였다. 서버 `DEFAULT_IN_BOUNDS_KINDS`도 `place·event·notice`(칩 집합 = 서버 기본 불변식). 칩 13개 그대로.
- API: 카드 `rest_area_insights_available`(Map transport 표면 켜짐 + `06040101` + 이름·좌표), 새 `GET /transport/rest-areas/by-place`
  (`/rest-areas/{id}`와 같은 `TransportDetailResponse`). `fuel_prices` 해석·정규화·표시 이름 함수는 #848이 소유하고(조정 결정)
  이 PR은 그 위에 rebase해 그 타입과 `restAreaFuelStationLabel`을 쓴다 — 처음에 둔 자체 정규화·라벨·응답 스키마는 걷었다.
  계약을 어긴 행은 그 항목을 무효로 해 503(#848의 "항목 하나는 건너뛰고 대량이면 강등" 규칙의 단건판).
- 웹: `RestAreaPlaceInsights`(`InsightSection` 틀) — 방향별 휘발유·경유·LPG(판매 중만, 원/L, 7일 넘으면 "오래됨"), 관측 시각,
  데이터셋 stale 안내, 노선·편의시설, `RestAreaFoodSection`. 404·꺼짐 = 칸 없음(기본 카드), 503 = 다시 시도. testid
  `feature-detail-card-body-rest-area-*`.
- 시험: pytest 단위 신규(라벨·목록 정규화·가용성) + 통합 신규 7(`test_rest_area_place_api.py`) — 이 박스는 docker bridge가 깨져
  testcontainers 대신 host-net PostGIS를 가리키는 로컬 플러그인으로 돌렸다(77 passed). vitest 신규 `RestAreaPlaceInsights.test.tsx`,
  칩 시험 갱신. mocked e2e `place-rest-area-detail.e2e.ts`(`test:e2e:map-canvas` '휴게소 장소 상세 시트') + `map-explore.e2e.ts`
  갱신 — Playwright 미실행(N150). live NEAR-047은 #847 브랜치에서 '휴게소' 칩 → 기흥휴게소 → 상세 원 단위 가격으로 바꾼다.
- 운영에서 값이 보이려면 Map #1604 배포가 먼저다(2026-12-02 prod 휴게소 유가 연결 0건).
## 2026-12-02 (claude) — 휴게소 `fuel_prices` 객체 → 목록 전환 관용 + 대량 계약 위반 강등 (Map #1604 선행)
## 2026-12-02 (claude) — 휴게소 `fuel_prices` 객체 → 목록 전환 관용 + 대량 계약 위반 강등 (Map #1604 선행, #848)

- Map #1604(ADR-136)가 service transport 휴게소 `fuel_prices`를 단일 객체에서 **목록**(양방향 휴게소는 방향마다 주유소 한 행,
  없으면 빈 목록)으로 바꾼다. PinVi는 Map 배포 전에 나가야 한다 — 옛 PinVi는 새 모양을 항목 검증 실패로 보고 휴게소를 전부
  건너뛴 채 `ok`를 답했다.
- 범위(리뷰 결정): #848은 **해석·정규화만**, 휴게소 표시는 #849(휴게소 칩). 교통 상세 대화상자·모바일 카드의 휴게소 분기는
  #749 이후 닿지 않으므로 컴파일만 맞췄다(첫 주유소).
- API `RestAreaItem.fuel_prices`: 입력은 목록·옛 객체·null 셋 다(`BeforeValidator`, 입력 JSON schema도 세 모양 — 계약 게이트가 옛·새
  vendored 스냅샷 모두 통과), PinVi 안·응답은 늘 목록. `RestAreaFuelPrices`에 `service_area_name`·`direction`.
- 강등 규칙(모든 레이어): 계약 위반 항목이 **전부**이거나 **3개 이상 + 절반 초과**면 레이어 `unavailable`·`UPSTREAM_CONTRACT`. 반경
  경로는 조회를 합쳐 한 번 판단. `transport.layer_unavailable`은 `UPSTREAM_CONTRACT`일 때 ERROR(경보 훅), 그 밖은 WARNING.
- 방향 이름 `packages/domain` `restAreaFuelStationLabel`(단일 정본, #849가 쓴다): 이름의 **마지막** 괄호("서울만남(부산)주유소" →
  "부산 방향", "마장복합(상)주유소" → "상행") → 원천 `direction` → "주유소 N". 원천 이름은 괄호가 가운데에 와서 끝 괄호 규칙은
  골든 21행 중 0행이 맞았다. `direction`은 괄호와 어긋나는 행이 있다("매송(서울)"/시흥, "밀양영남루(울산)"/밀양) — 괄호가 이긴다.
  시험은 Map 골든 `rest-area-fuel-link-20261202.json`의 실제 이름.
- 남는 위험(수용): 옛 모바일 빌드가 `rest_area`를 요청하면 응답 전체 해석이 실패한다 — 모바일은 미출시, 웹 탭은 새로고침으로 회복.
- #847 NEAR-046은 이미 목록을 센다(c5d86cba). Playwright 미실행(N150 전용).

## 2026-12-02 (claude) — 장소 날씨 상세 weather 직접: 적대 리뷰 2건(차단 없음) 반영 (#845)

- "모른다" ≠ "없다": 청크 하나라도 실패, 요청한 비특보 부분을 맡은 위치(resolve 부분별 선택)에서 `not_loaded`·`unavailable`·`missing`,
  위치 전부 `missing`이면 확신 있는 카드를 내지 않고 503(웹은 기본 카드). 다른 위치의 실패는 무관. 특보 unavailable은 특보만 뺌(기존 결정).
- resolve는 위치 집합 + 부분별 선택만 캐시하고, 어느 부분이든 "모른다"인 해석은 캐시하지 않는다. 지난 날 `daily_days`에 하루 여유(상한 14).
- 웹은 trip view `weather_detail_available`(새 필드, zod optional)로 기능 유무를 안다 — 꺼진 배포는 상세 요청 0건. mocked e2e 공통 404
  mock 제거. 값 없는 상세는 기본 카드를 이기지 않는다(`useOpenedPoiWeather`).
- client: 401·표면 꺼짐 60초 기억(`Retry-After` = 남은 초), 회로 열림도 남은 초. 503 화면 이유는 `temporarily_unavailable` 하나 +
  `Retry-After` 늘. 관리자 weather-values는 인증 거절·표면 꺼짐이면 기존 경로로.
- 지난 날 시간대별은 상세(소유자) — 지난 날을 고르면 바로 읽고, 들어간 뒤 Map `daily_summaries`를 걷어 낸다(ADR-086 결과에 적음).

## 2026-12-02 (claude) — 장소 날씨 상세: kor-travel-weather service 표면 직접(ADR-086 weather 후속)

- 계약: weather `46e67fcd`(배포) "소비자 상세 읽기 (ADR-107)" — `GET /v1/service/weather/resolve`·`POST /locations/batch`, 헤더
  `x-kor-travel-weather-service-token`. 전체 OpenAPI를 `tests/contract/kor-travel-weather-detail-openapi.json`으로 따로 vendor(SHA 핀) —
  기존 공개 스냅샷 게이트는 옛 커밋 필드 집합을 등호로 묶어 재vendor하면 무관한 시험이 흔들린다.
- API: client `app/clients/kor_travel_weather_detail.py`(transport client 관례 — 재시도 0, connect 2초·read 20초, worker당 동시 4 +
  1.5초 대기, code 없는 5xx·전송 실패 3회 → 120초 회로, code 있는 503은 회로 미집계, `retry-after` 전달, resolve만 10분 캐시).
  서비스 `app/services/weather_detail.py` — resolve 20→50→100 km → `source_location_ids` → batch 50곳 청크(청크 실패 = 그 청크만), Map
  묶음 parser 재사용(`MapWeatherLocation`·`MapWeatherSource.feature_id` 선택으로), 특보는 묶음 `alerts`. 값이 없는데 모르는 부분이 있으면
  503(빈 카드 아님). 라우트 `GET /trips/{t}/pois/{p}/weather/detail?date=` — 꺼짐 404 `WEATHER_DETAIL_DISABLED`, 장애 503
  `WEATHER_DETAIL_UNAVAILABLE`(`reason`, `Retry-After`). 관리자 weather-values는 token이 있으면 직접(실패 = 빈 결과, 숨은 fallback 없음).
  설정 `PINVI_KOR_TRAVEL_WEATHER_SERVICE_TOKEN`(Manager #672와 같은 이름, 비면 꺼짐 = 지금과 같음).
- 웹: `lib/usePoiWeatherDetail.ts` — 연 뒤에만 부르고 `detail ?? 기본 카드`로 그린다(꺼짐을 한 번 보면 그 탭에서 다시 묻지 않음, 성공 5분
  캐시, 새로고침은 상세도 다시). 예보 팝업·장소 정보 패널 "날씨·예보"·날짜 칩 팝업·"+N" 펼침·지난 날 시간대별이 쓴다. 배지·날짜 칩
  얼굴·지도 마커·지도 팝업 한 줄은 그대로. 공개 응답 셰입 변경 없음(새 경로만 더함).
- 시험: pytest 단위 새 81(client 33·서비스 17·계약 31), 통합 새 10(실행은 CI — 이 박스의 docker bridge가 깨져 testcontainers 불가),
  vitest 새 6. Playwright 미실행(N150 전용).

## 2026-12-02 (claude) — 공항·지하철역 상세: 적대 리뷰 2건(차단 없음) 반영 (#844)

- 웹 시계: 열 때 굳던 "지금"을 분 단위 시계(`lib/useNowTick.ts`, 탭 숨김 동안 멈춤)로 — 지난 편 접기·지금 시각 칸이 따라가고 출도착
  키에 한국 날짜를 넣어 자정을 넘기면 다시 부른다. 역 시간표는 1분마다·탭 복귀 때 다시 부르고 새 응답까지 앞 응답 유지, 다음 열차
  옆 "HH:MM 기준". 키가 바뀐 뒤 늦게 온 응답은 버린다(`useRemote`에도 — 늦은 A가 B를 덮어 "불러오는 중"에 묶이던 경합).
- 화면: 남은 열차 0이면 "오늘 운행이 끝났습니다", "지난 편 보기" 펼침 + 방향 숫자 = 남은 편, 변경 여부는 전체 시각 비교·"+1일",
  편 행 key `withOccurrenceKeys`, 변경 시각 화면 읽기 한 번만, 행선지 h4, 노선 칸 test id 순번, 전체 시간표 "출발" 칸에 도착 시각을
  대신 넣지 않음, "실시간 아님" 안내는 시간표를 보인 노선 칸 안에만, 400·422는 칸 숨김(끝없는 다시 시도 없음), 숫자 IATA는 화면도
  막음(카드 스키마가 Map 계약대로 더 넓은 이유를 양쪽 주석으로).
- API: 점으로만 된 역 키(`.`·`..`) 422 + client가 `.`도 `%2E` 인코딩(httpx dot segment 접기 → 거짓 upstream_auth 경보), 출도착
  worker 안 같은 공항·날짜 요청 합치기, `BULKHEAD_FULL` 503에 `Retry-After: 5`, 출도착은 transport가 답한 `local_date`가 오늘일 때만
  캐시. zod `RailStationLineRef`에 operator/line/station code.
- 시험: pytest 단위 +7(합치기·실패 공유·날짜 다른 응답 미캐시·점 키·`%2E`), 통합 +4(점 키 422·busy Retry-After), vitest +8(운행 끝·
  역/공항 A→B 늦은 응답·숫자 IATA·422 숨김·+1일·자정 재요청·1분 재요청 유지)·계산 +2, mocked e2e 4 → 8(503 다시 시도·404 칸 없음·
  공항/역 A→B 붙잡은 응답·역 390px, 꺼짐 0건 단언은 poll + 대기).

## 2026-12-02 (claude) — 공항·지하철역 장소 상세: transport service export 직접(ADR-086) + Map 31292c6f 재vendor

- 계약: Map `31292c6f`(#1602) user·admin/full 재vendor(별도 커밋, service 불변 — #827 선례) — `FeatureDetailResponse.transport_ref`
  (`kind` 판별 union). 소비 필드 핀(`AirportTransportRef`·`RailStationTransportRef`·`RailStationLineRef`·`FerryPortTransportRef`)과
  union 모양 시험을 `test_kor_travel_map_contract.py`에 더했다. transport 계약은 main `158e9ad3` `docs/service-airport-detail.md`·
  `docs/service-rail-station-detail.md`.
- API: 장소 상세 카드(place)에 `transport_ref`(역 노선마다 서버 계산 `timetable_supported` — `kric_general_portal`이면 false)와
  `airport_insights_available`·`station_timetable_available`(설정 + 쓸 키, 카드 경로는 transport를 부르지 않는다). 라우트
  `GET /transport/airports/iata/{iata}/flights`·`/parking`, `GET /transport/rail-stations/timetable?identity_key=`(키는 query — `/`·한글이
  든 원문이라 경로로 받지 않는다, client가 transport 경로 한 마디로 전부 인코딩). 오늘만, 날짜·방향을 보내지 않는다. 일반철도 키는
  부르지 않고 404. 404 code → 안정된 reason, code 없는 404 → 503 `upstream_auth`, 출도착 503 `EXPORT_DISABLED` → 404 `flights_disabled`,
  나머지 503은 `Retry-After` 전달. client는 lane(주유소 4·출도착 2·주차 2·시간표 2)마다 동시 상한·회로를 따로 둬 느린 출도착이 주유소
  시트를 굶기지 않는다. 캐시 TTL 출도착 60초·주차 120초·시간표 60초(근거 `docs/integrations/kor-travel-transport.md` §2).
- 웹: `FeatureDetailCardBody`에 `TransportPlaceInsights` — 공항 "오늘 운항"(출발/도착 `aria-pressed`, 지난 편 접기, 10편 + 더 보기,
  변경 시각), "주차장 현황"(합계·평소 대비·주차장별 여유/전체 면·점유 막대·관측 시각) + "주차 통계"(요일 버튼·24칸 띠·숫자 표 =
  공통 VirtualTable, `weekday_hour_available=false`면 없음), 지하철역 노선별 다음 열차 3개·첫차·막차·접은 전체 시간표(VirtualTable).
  플래그 false·옛 서버면 칸·요청 0건. 칸마다 따로 강등(404 = 칸 없음, 503 = 다시 시도).
- 시험: pytest 단위 새 15(client) + 카드 4 + 계약 1(+ golden 공항·역 카드), 통합 새 30(라우트) + 카드 8, vitest 새 25(14 섹션 + 11 계산) + golden 1,
  mocked e2e `place-transport-detail.e2e.ts`(4, `test:e2e:map-canvas`에 등록), live SRCH-057·058(실행 안 함). Playwright 미실행(N150 전용).

## 2026-12-02 (claude) — 주유소 상세 transport 직접: 적대 리뷰 2건(APPROVE_WITH_CHANGES) 반영

- 꺼짐 깜빡임: 주유소 상세 응답에 `fuel_insights_available`(서버 client 있음 + `natural_key`). false면 첫 화면부터 예전 시트이고
  가격 비교 요청 0건. true인데 404 `TRANSPORT_EXPORT_DISABLED`면 예전 시트로(설정 직후 경합).
- 화면: 30일 그래프 선 끊기를 "관측 없는 한국 날짜"로(48 h 아님), 가로축 = 받은 시각까지의 30일 창, 최저 라벨. 싼 등급·품질인증
  배지를 채운 초록(AA). "평균 평균과 같음" → "평균과 같음"(링·화면 읽기 문장, 도메인 `fuelAverageDiffText/Speech`). 다시 시도 뒤
  초점 = 구역 제목("주변 대비 가격"·"최근 30일 유가"). 유종을 바꾸는 동안 이전 링을 `aria-busy`로 유지. 분포 대화상자에 통계 시각·
  반영 대기·미판매 안내, 막대 `fill-muted`. 시군구 이름은 링 아래 두 줄 + title.
- API: 이력 code 없는 404 경고 로그, 동시 상한이 차면 1.5초 대기 후 `BULKHEAD_FULL`, 캐시는 넣고 꺼낼 때 사본, base URL
  http(s) 강제·scheme 로그, URL/token 한쪽만이면 기동 경고, 공백뿐인 token = 꺼짐, token은 geo key와도 달라야 한다. 문서에 n150→odroid
  평문 http(신뢰 LAN + gateway allowlist) 명시, PinVi 그래프는 고른 유종 한 줄(transport와 다른 점) 명시.

## 2026-12-02 (claude) — 주유소 상세: transport service export 직접(ADR-086) — 등급 배지·링·분포·30일 그래프

- API: `app/clients/kor_travel_transport.py`(새로) — 재사용 transport export client(httpx 1개, token 헤더, 재시도 0, connect 2 s,
  read 분포 30 s/이력 10 s, worker당 동시 4·회로·성공만 5분 TTL 캐시, 오류 → NotFound(code)/Unavailable(code, retry_after)).
  설정 `PINVI_KOR_TRAVEL_TRANSPORT_BASE_URL`·`…_SERVICE_TOKEN`(Manager #670 이름 그대로, 빈 값 = 꺼짐, 토큰 공백 금지·Map/VWorld와
  달라야 함). 라우트 `GET /transport/fuel-stations/opinet/{station_id}/price-distribution?product_code=`·`…/price-history`,
  꺼짐 404 `TRANSPORT_EXPORT_DISABLED`, 404 code → `FUEL_STATION_COMPARISON_UNAVAILABLE`(reason), 분포의 code 없는 404 = 인증
  실패(503 upstream_auth), 503 → `TRANSPORT_EXPORT_UNAVAILABLE`(reason) + Retry-After 전달. `FuelStationItem.natural_key`(오피넷 uni_id)
  통과.
- 웹: 시트 틀은 그대로, 주유소 본문을 transport 공개 유가 상세 순서로 — 인증 배지(true만), 유종별 등급 배지, 비교 유종 선택 + 링 넷
  (링 aria-hidden + 문장), "<시군구> 가격 분포" 대화상자(막대·이 주유소 구간·요약·표), "최근 30일 유가" SVG 그래프(요약·관측값 표)가
  7행 목록을 대신한다. 꺼짐·natural_key 없음이면 예전 시트(Map 경유 "가격 추이 보기"). 새 차트 의존성 없음(SVG + 토큰 색).
- 시험: pytest 단위 21(client) + 통합 16(라우트), vitest 9(시트) + domain 2, mocked e2e(`map-transport-markers.e2e.ts`)에 링·분포
  대화상자·그래프 단언, live NEAR-005 분기 갱신·NEAR-045 추가(실행 안 함). Playwright 미실행(N150 전용).
- 설계 세부: `docs/integrations/kor-travel-transport.md`. ADR은 새로 쓰지 않았다(ADR-086 #840 인용).
## 2026-12-02 (claude) — 지도 분류 칩에 역·공항 추가(칩 하나 = 분류 코드 여럿)

- 소유자 요청: 탐색 지도·여행 지도 공용 칩 줄에 '역'·'공항'. 순서 [관광지][음식점][카페][숙박][역][공항] — 칩 13개.
- '역' = 기차역 `06030300` + 지하철역 `06030200`. 부모 `06030000`은 버스 정류장(`06030100`)·택시 승강장(`06030400`)까지 끌어와
  쓰지 않는다. '공항' = `06050000`. 그래서 `EXPLORE_CATEGORY_GROUPS` 칩마다 `categories: [{code, prefix}]`를 두고, 칩 키 `code`는
  대표 코드(`categories[0].code`)다 — 기존 네 칩은 키·test id·쿼리가 그대로다. `exploreFilterQuery`는 고른 칩의 코드를 칩 순서·칩
  안 순서로 펼치고(`ExploreFilterQuery.categoryGroups: ExploreCategoryCode[]`), `explorePointMatchesQuery`는 코드별 prefix로 본다.
  펼친 최대 개수 `MAX_EXPLORE_QUERY_SELECTORS` = 장소를 끈 kind 3 + 코드 7 = 10 ≤ 서버 16.
- 색·아이콘: `CATEGORY_MARKER`에 항목이 없어 Map이 그 마커에 주는 값을 따른다(휴게소 유가 칩 규칙) — P-10(Map
  `_RAIL_MARKER_COLOR`·`AIRPORT_MARKER_COLOR`), TrainFront·Plane(maki `rail`·`airport`의 앱 그림). 숙박과 같은 색이라 아이콘으로
  구분한다. 흰 칩 7.04:1·포함 채움 6.29:1.
- API: 변경 없음 — `category_groups`는 8자리 코드 목록이고 그룹 enum이 없다(Map ADR-134는 자식 코드도 받는다). 번역 표 시험에 역·공항
  행과 웹 최대 선택(10개) 행을 더했다. `docs/api/features.md`에 "칩 하나가 코드 여럿" 한 줄.
- 시험: vitest `MapFilterChips`(13개 칩, 코드 펼침, 칩 키 = 대표 코드, 상한, 역 popup 판정이 버스 정류장 제외, 아이콘 = 마커 그림,
  P-10), `FeatureMapView.categoryChips`(역·공항 요청 순서). mocked e2e 칩 개수 11 → 13, canvas 목 fixture 4개(서울역·시청역·
  정류장·김포공항) + 새 canvas 시험. live SRCH-056(운영 Map이 두 코드를 200으로 받고 그 분류만 주는지), INDEX 재생성.
  Playwright는 실행하지 않았다(N150 전용).
- 리뷰 nit 반영: 지하철역 maki `rail-metro` → TrainFront(`MARKER_ICON_GLYPHS`, 고르기 목록 밖의 유일한 키), '역' 칩 접근 이름
  "역(기차·지하철)"(보이는 라벨은 "역"), 설계 문서에 숙박·역·공항 P-10은 아이콘+라벨로 구분, SRCH-056 빈 결과를 `data-empty` 주석으로.
- n150 Playwright 실패 2건(f5c97a25) — 둘 다 시험 쪽: (1) 390px Tab 순회가 `9` 고정이라 칩 2개만큼 모자랐다 → 칩 줄 DOM 순서에서
  장소~교통 돌발 거리를 세어(=11) 누른다. (2) 컴팩트 팝업 1440·1024: 칩 13개는 데스크톱 46rem 줄에서도 가로 스크롤이라 축제·행사 칩이
  처음에 줄 밖(잘림)이었고, 잘린 칩 가운데 점이 지도라 "가려짐"으로 잡혔다. 팝업 비킴(칩 줄 상자 기준)은 맞다 — 칩을 줄 안에서
  보이게 옮긴 뒤 잰다. 데스크톱 칩 줄은 11개 때(2026-12-01)부터 가로 스크롤 + 흐림·눌린 칩 단서가 설계라 넓히지 않는다.

## 2026-12-02 (claude) — 여행 지도 칩 줄 적대 리뷰 2건(APPROVE_WITH_CHANGES) 반영

- 맞춤 고리: 잠깐 뜨는 줄(칩 안내·조회 상태)을 맞춤 패널(교통 상태 카드) **아래**로 옮겼다 — 줄이 뜨면 카드가 밀려 ResizeObserver
  재맞춤 → moveend → 안내 지움 → 카드 복귀 → 재맞춤이 돌았다. 안내는 `originalEvent`가 있는 사용자 이동에서만 내린다. 지도 feature
  조회는 zoom·bbox·실효 쿼리 키가 같으면 다시 부르지 않는다(맞춤이 낸 moveend·zoomend 중복, 실패하면 키를 비워 다음 이동에서 재시도,
  "다시 불러오기"는 강제).
- 높이: 스택에 max-h(모바일 `calc(100%-5rem)`, 데스크톱 `calc(100%-1.5rem)`)를 되살렸다 — overflow는 두지 않아 칩 줄은 그대로 화면
  끝까지. 검색 슬롯·`trip-map-place-search`·`MapSearchBox`는 flex-col·min-h-0 사슬로 결과 목록이 줄어들고, 상태 카드는 `min-h-0
  shrink`(overflow-y-auto)로 줄어 안에서 스크롤한다. fitPanelRect의 스택 하단 clamp도 다시 뜻이 있다.
- 칩 변경: `featuresSettled=false` + 지금 feature를 `explorePointMatchesQuery`로 바로 거른다(응답 전 낡은 마커·빈 결과 문구 없음).
  빈 결과는 `featurePoints`(일정에 넣은 장소·좌표 없음 제외)로 센다. 칩으로 거를 때만 불러오는 중(`trip-map-features-loading`)·
  오류+다시 불러오기(`trip-map-features-error`) 줄 — '전체'의 지도 장소는 보조 정보라 예전처럼 조용하다.
- 좁은 데스크톱: 장소 정보 패널이 떠 있으면 상태 카드 폭을 `max-w-[calc(100%-21rem)]`로(`overlayStatusCardMaxWidthClassName`).
- 일자 미선택 자리표시: 점선·그림자 없음·흐린 글자 "일자를 선택하면 장소를 검색할 수 있어요"(`trip-map-place-search-disabled`).
- 시험: vitest 새 5건(맞춤 moveend는 안내 유지·재조회 없음, 응답 전 거르기·불러오는 중, 오류·강제 재조회, 숨긴 장소만 → 빈 결과,
  DOM 순서·카드 shrink), mocked e2e 가로 휴대폰(844×390) 카드 높이. Playwright는 실행하지 않았다(N150 전용).

## 2026-12-02 — ADR-086: transport·weather 원천 장소 상세는 PinVi 서버가 원천에서 직접 읽는다(소유자 정책)

- 소유자 정책. ADR-076·077의 "Map을 통해서만"을 장소 상세 정보에 한해 대체한다(두 ADR 결정 문장에 범위를 적었다). 지도 레이어·마커는 Map 그대로.
- Map 쪽 같은 결정은 kor-travel-map ADR-135(#1600). 첫 적용은 주유소 상세(transport #322 export, Manager #670 env 배선), 이어 공항·지하철역.

## 2026-12-01 (claude) — 여행 지도도 탐색 지도 UI로 — 둥근 검색창 + 분류·교통 칩 줄(체크박스 패널 삭제)

- 계기: 소유자가 휴대폰으로 여행 지도를 보고 새 탐색 지도 UI(#821·#834)를 기대했다. #821은 "여행 지도는 그대로"였다.
- 공용화: `lib/useExploreFilterChips.ts`(새로) — 칩 상태 {K, G}·실효 쿼리 ref·상태 줄(죽은 탭 안내 4.5초 자동 내림, 장소 토글
  sr-only 알림, `seq` 재낭독)을 FeatureMapView에서 옮겼다. 토글 함수는 바뀐 실효 쿼리(같으면 `null`)를 돌려주고, 지도가 그 쿼리로
  popup 정리·즉시 재조회를 한다(조회 콜백이 쿼리 ref를 읽어야 해서 콜백 주입 대신 반환값). `MapChipStatusLine`(MapFilterChips.tsx로
  이동)·`MapLayerStatusCard`(새로, 켠 교통 레이어 상태 카드 — 돌발 목록 늘 접힘, `fitPanel`이면 `data-map-fit-panel`). FeatureMapView
  동작·클래스는 그대로다.
- 여행 지도(`TripMapView`): 오버레이 스택 = 호출부 검색창(33rem) → 칩 줄(`data-map-fit-anchor` 래퍼) → 상태 줄 → 고른 분류 빈 결과
  안내(`trip-map-features-empty`, 응답을 받은 뒤만) → 상태 카드(w-80, 맞춤 패널). 칩은 지도 feature 레이어 in-bounds(`limit: 300` +
  `kinds`·`categoryGroups`)만 거르고 여행 장소 핀은 거르지 않는다. 맞지 않게 된 feature popup은 닫는다. `data-map-overlay`는 스택이
  아니라 보이는 상자마다(popup이 빈 열까지 피하지 않게). `showFeatures`가 꺼진 지도는 교통 칩만(`MapFilterChips categories=false`).
- 맞춤: `fitOverlayRect`가 모든 `[data-map-fit-anchor]`(검색 입력 줄 + 칩 줄)를 덮는 범위를 쓴다(0 크기 앵커 제외). 교통 상태
  카드만 "밑에 핀이 들 때만" 피하는 패널이다 — 옛 체크박스 패널 자리.
- TripDetail: `MapSearchBox variant="floating"`, "선택된 일자가 없습니다."도 같은 둥근 줄(앵커). 스택 모바일 `left-2 right-2 top-16`
  (overflow 없음 — 칩 줄이 화면 끝까지 닿게), 데스크톱 `left-3 top-3 w-[46rem] max-w-[calc(100%-4.5rem)]`. 데스크톱 장소 정보
  패널은 칩 줄 아래 끝(112px)과 맞닿지 않게 `top-28` → `top-32`.
- 삭제: `MapLayerControls`(체크박스 패널)·`TransportLayerToggles`(체크박스 줄) — 다른 사용처 없음.
- 시험: vitest `TripMapView.categoryChips.test.tsx`(새로 7), `mapFitPadding` 앵커 합집합, `MapFilterChips`(categories=false·상태 카드·
  상태 줄), `TransportLayerControls`(체크박스 시험 → 상태 줄·카드), `tripMapViewFit` mock 교체. mocked e2e `trip-detail.e2e.ts`
  (칩 줄로 교체 + 모바일 칩 줄 끝까지·검색창 top 64px 새 시험 + canvas 칩 거르기 새 시험 — map-canvas allowlist에 '여행 지도 분류 칩은'
  추가). live: helpers `controls`=칩 줄·`setLayer`/`expectLayerOn`은 aria-pressed만, NEAR-022·023·024·028·029·CORE-012 갱신, 카탈로그·
  INDEX 재생성.
- 검증(WSL Docker node 26.13.1, npm ci): web typecheck·eslint(--max-warnings 0)·React Doctor 0·check:dependencies·catalog --check,
  vitest 129파일 846 passed. Playwright(mocked·canvas·live)는 실행하지 않았다(N150 전용).

## 2026-12-01 (claude) — 탐색 지도 분류 칩 OR(PR-2b 기능) — category_groups·주유소 서버 제외·Map echo fail closed

- 설계: `docs/architecture/explore-map-category-chips.md`(새로). Map 짝은 #1593(ADR-134 선택자 `match`/`exclude`). PinVi ADR은
  만들지 않았다(소유자 지시 — 설계 문서 + Map ADR 링크). PR-2a(#833, Map ff54ea04 재vendor) 위로 rebase했다 — vendored
  스냅샷·계약 핀은 #833 것 그대로이고, 계약 시험은 PR-2b 몫(소비 필드 주석·Meta 결합·client probe)만 더했다.
- API `GET /features/in-bounds`: `kinds` + 새 `category_groups`(반복) → `services/feature_selection.py`가 Map `match`
  (`kinds + place:<g>`, 둘 다 비면 기본 4 kind)와 실효 kind마다 `exclude=<kind>:06020000`으로 번역. 형식(8자리)·개수(≤16,
  중복 제거 뒤)는 PinVi 422, 카탈로그 판정은 Map 422 `details`를 그대로 전달(`KorTravelMapBadRequest.details`,
  `_map_kor_travel_map_errors(forward_details=True)`). 옛 `category`는 선언을 남긴 tombstone — 422 `PARAMETER_REMOVED` +
  `pinvi_api_removed_parameter_hits_total{route,parameter}` + WARNING(`app/core/removed_parameters.py`). in-bounds의 후거르기·
  overfetch·교통 돌발 방어 필터를 없앴다(`max_items == limit`, truncated는 Map 값). nearby는 PR-4b까지 그대로.
- client: `features_in_bounds(match=, exclude=)`(옛 `kind`·`category` 인자 삭제). 선택자를 보낸 응답의 `meta.feature_match`를
  집합으로 대조 — 없음·null·타입 오류·집합 불일치면 `KorTravelMapFilterEchoMismatch`(ContractError 하위) + ERROR 로그 → 라우터
  503 `FEATURE_FILTER_UNVERIFIED`. `_send` 뒤라 회로 실패로 세지 않는다. echo 모양은 스냅샷 `FeatureMatchMeta`(계약 시험이 고정).
- 계약 시험(PR-2b 몫): `_CONSUMED_FIELD_CONTRACTS`의 `FeatureMatchMeta`, Meta 결합 목록의 `feature_match`, client 전송 probe를
  `match`/`exclude`로. rebase 전 스냅샷에서는 이 네 시험이 red였고 #833 위에서 green이다.
- 웹: `EXPLORE_CATEGORY_GROUPS`(관광지 `01000000`·음식점 `02010000`·카페 `02020000`·숙박 `03000000`, `CATEGORY_MARKER`
  팔레트), 상태 `{kinds, groups}`, `exploreFilterQuery`(장소가 켜지면 groups 생략, kind 4개면 기본으로 정규화 — 칩은 접지 않는다),
  "장소에 포함"(`aria-disabled`·설명·체크, 고른 분류는 `aria-pressed` 유지, 안 고른 칩은 `surface-strong`), 죽은 탭 안내
  (`role="status"`, `seq`로 노드를 다시 붙여 재낭독), 장소 토글 sr-only 알림, 중첩 `role="group"`("장소 세부 분류"), 변화 감지는
  상태·요청은 쿼리(같은 쿼리면 0건), 캐시 키 `k=…|g=…`, popup은 `source: 'layer'` 선택만 닫는다. api-client
  `inBounds({categoryGroups})`(반복), query key `categoryGroups`.
- 다시 쓴 1차 고정 시험: "전부 고름 = 미선택" 접힘(vitest·e2e), 칩 개수 7 → 11, 데스크톱 "가로 스크롤 없음" → "모든 칩 도달 + 단서",
  390px Tab 5 → 9, popup 칩 줄 시험의 주유소 칩은 보이게 스크롤한 뒤 잰다. 통합 시험 `:522`(명시 0602 반환)·`:565`(overfetch 21)는
  "주유소는 어떤 요청에도 없다"·"`max_items == limit`"으로.
- canvas e2e 새 제목 7개는 모두 allowlist의 '탐색 지도 분류 칩은'으로 시작한다(package.json 변경 없음).
- 검증(WSL Docker, 메모리 상한): API ruff check·ruff format --check·mypy --strict app, unit 대상 9파일 168 passed, 계약 시험(위 참고),
  integration `test_features_api.py` 29 passed + `test_location_audit_middleware`·`test_outbound_resilience_http` 20 passed.
  web typecheck(전 워크스페이스)·eslint(바뀐 파일)·React Doctor 0·vitest 대상 7파일 62 passed. Playwright(빌드 후) mocked
  `map-explore.e2e.ts` 4 passed(canvas 11 skip), canvas(`test:e2e:map-canvas` allowlist ∩ `map-explore.e2e.ts`) 11 passed + 칩 줄
  두 시험 = 13 passed. 첫 canvas 실행에서 ①이 `aria-disabled` 칩을 click으로 눌러 actionability에 멈췄다 — 포커스 + Enter로 바꿨다.
- React Doctor: 상태 줄을 `ChipStatusLine`으로 떼고(복잡도), 기본 쿼리 ref 초기값을 모듈 상수로(`rerender-lazy-ref-init`),
  설명 상수를 `lib/exploreKindFilters.ts`로(컴포넌트 파일은 컴포넌트만 export).

## 2026-12-01 (claude) — Map main(ff54ea04) user·admin/full·service 재vendor — 선택자 필터 짝(PR-2a)

- Map `ff54ea04abae0b768e646e47be8b44d3ef86730d`(#1593 머지, ADR-134)의 `openapi.user.json`(`469b6476…`)·`openapi.json`
  (admin/full `13b4231b…`)·`openapi.service.json`(`a96d7e4f…`, 공유 `Meta`만)을 그 커밋에서 byte-exact vendor. user·admin
  스냅샷 핀, service 핀(provenance — 새 파일 sha `cd483a8e…`·`.env.example`·api.yml·계약 시험 3곳) 갱신,
  `scripts/generate_m05_pair_contract.py --write`로 M05 pair 계약 재유도.
- 바뀐 것은 additive: `GET /v1/features/in-bounds` query `match`·`exclude`(포함·제외 선택자 반복 필터)와 `Meta.feature_match`
  (`FeatureMatchMeta`, 중복 제거·코드포인트 순 원문 echo). `_CLIENT_QUERY_PARAMETERS["/v1/features/in-bounds"]`는 스냅샷이
  선언한 query의 exact 집합이라 두 값을 더했다. `FeatureMatchMeta` 필드 계약과 `Meta.feature_match` link도 미리 고정했다 —
  client가 선택자를 보내고 echo를 대조하는 소비는 PR-2b다.
- 앱 코드 변경 없음.

## 2026-12-01 (claude) — ADR 범위 재정리: 중요한 설계 결정만 남긴 ADR 44건 + 번호 색인 41행

- 소유자 지시(2026-12-01): ADR에는 시스템 전반에 영향을 주고 되돌리기 어려운 굵직한 아키텍처 결정만 기록하고, 세부 구현은 설계
  문서·API 명세·runbook·PR 본문에 둔다("위 규칙에 맞게 pinvi, map 문서 수정. 적대리뷰 2번 거칠 것"), 이어서 "adr 자체를 중요한 설계
  결정만 남겨." Map과 같은 규칙서(2판 — 축 규칙 → 세 질문 → 거울 ADR, 선례 표)로 85건을 판정했다. 시범 묶음(069~085)과 p1(001~030)·
  p2(031~054)·p3(055~068) 묶음을 `docs/adr-scope` 브랜치에 모아 조립했다.
- 결과: ADR 85건 → 44건(KEEP 12 · SLIM 29 · SLIM-SUPERSEDED 3). `docs/decisions.md` 342,355 B(4,560줄) → 105,045 B.
  - KEEP 28건은 base `8648363c`의 원문 줄 범위와 바이트 동일하다(본문의 옮긴 번호 인용·낡은 문장도 고치지 않았다).
  - SLIM 32건은 원문 절을 통째로 설계 문서로 옮기고(`docs/architecture/` 29, 대체된 015·023·048은 `docs/archive/`) ADR에는
    컨텍스트·결정·대안과 트레이드오프·결과만 새로 썼다. 각 ADR의 "설계 문서" 항목이 세부 정본을 가리킨다. 제목을 줄인 것은
    056·068·083뿐이고 원 제목은 설계 문서 머리 안내에 있다.
  - RELOCATE 41건은 원문 절을 그대로 `docs/architecture/` 25·`docs/runbooks/` 9·`docs/compliance/` 3·`docs/archive/` 4로 옮겼다.
    문서마다 머리에 "종전 ADR-NNN" 안내가 있고, `docs/decisions.md` 끝 "번호 색인(이관)" 41행이 번호 → 문서를 안내한다.
  - 번호·`결정 N`·`§N`·절 제목은 바꾸지 않았다 — 번호 인용은 ADR 또는 번호 색인이 가리키는 문서에서 찾는다(번호 체계가 다른 문서를 가리키는 드문 경우는 그 ADR의
    설계 문서 줄에 적었다). 옮긴 결정의 효력도 그대로다.
  - 머리에 새 규약(축 규칙·세 질문, 세부의 자리, 번호 재사용 금지, 번호 인용, 옮긴 결정의 효력, 이 규약이 앞선다)과 새 ADR 틀,
    "다음 ADR 번호"(ADR-086 — 낡은 "다음 후보 ADR-076"을 바로잡음).
- 통합 단계에서 바꾼 것: ADR-008(Postgres extension `x_extension` 격리)은 p1의 RELOCATE를 KEEP으로 되돌렸다 — 짝인 Map ADR-008도
  ADR로 남고, 되돌리려면 그 extension이 타입을 정한 컬럼을 모두 옮겨야 한다. 번호 색인의 ADR-004 상태 칸은 "superseded by ADR-024·ADR-051"이다(원문 상태 줄은 갱신되지 않은 accepted).
  ADR-069의 관련 항목·본문에서 옮긴 ADR-047을 뺐다. 거울 짝(Map 102·103·107·110·114·123 ↔ PinVi 071·070·072·074·076/077·079)은
  양쪽 판정이 맞는다.
- 지침: AGENTS.md 지시 우선순위 1번(번호 색인에 accepted로 적힌 옮긴 결정 포함 — 옮긴 결정은 그 문서 개정을 승인받는다)·"새
  **아키텍처** 결정은 ADR"·"신규 ADR 작성 시", CLAUDE.md의 낡은 "ADR 현황" 목록(ADR-001~078, 다음 ADR-078)을 `docs/decisions.md`
  안내로, SKILL.md 체크리스트, `docs/agent-guide.md` §3(축 규칙·세 질문·새 틀)·§5 "다음 ADR 후보"·§7, `docs/conventions/README.md`·
  `coding-style.md`(TODO → issue·`docs/tasks.md`), `docs/architecture.md`·`docs/api/trips.md`·`docs/design/styleseed-rules.md`·
  `docs/integrations/README.md`·`docs/postgres-schema.md`의 "ADR로 박는다". 진입 문서의 종전 ADR 인용(007·016·017·042·045·047·050·
  051)에 옮긴 문서 경로를 붙였고, main push 금지의 근거를 "ADR-001 후속"에서 종전 ADR-007로 바로잡았다. `docs/decisions.md`에 있다고
  적은 포인터(kor-travel-weather.md의 ADR-074, maplibre-vworld.md의 ADR-045, local-dev.md의 ADR-051, spec/v8 노트의 ADR-010·024·007,
  expo-implementation-plan.md의 ADR-041 링크, data-policy.md의 ADR-068 결정 10)를 옮긴 문서로 고쳤다.
- 색인: `docs/runbooks/README.md`(옮긴 runbook 8), `docs/compliance/README.md` §1(3), `docs/conventions/README.md` §4(모든 PR을
  구속하는 옮긴 규칙의 정본 위치 — AGENTS.md에는 DO NOT 절이 없다), AGENTS.md·CLAUDE.md 작업별 진입 표(보고서의 "개발 규칙 후보"
  문서와 SLIM 설계 문서).
- 일부러 둔 것: `docs/legal/data-sources.md:6`·`docs/legal/terms-of-service.md:5`의 "`docs/decisions.md` ADR-084"(웹 CI 경로 필터·
  법무 문서 동기 시험 — 번호 색인이 안내), `apps/mobile/README.md:8·10`의 ADR-041·045 링크(모바일 CI 경로 필터), KEEP ADR 본문의 옮긴
  번호, 이력 문서(journal·resume·tasks-done·sprints·execplan·audit), 코드 주석.
- 이 재정리 전의 파일은 `git show 8648363c:docs/decisions.md`다. squash 머지 뒤 절별 이력은 squash 이전 `docs/decisions.md`의
  `git blame -C`로 본다.
- 검증: `verify_pinvi.py` VERIFY OK(85건, 조립 전), `assemble_pinvi.py` ASSEMBLE OK(kept 44, relocated 41), `linkcheck.py --anchors`
  깨진 링크 22건 = 작업 전 기준선(Windows와 WSL ext4 대소문자 구분 둘 다 — 새로 깨진 것 없음). 문서만 바꿔 시험·빌드는 돌리지 않았다.
- 2차 적대 리뷰 반영(판정 REQUEST_CHANGES·무결성 APPROVE_WITH_CHANGES, 결정 목록대로): 효력 문구를 고쳤다 — 규약의 "옮긴
  결정의 효력"(SLIM 설계 문서의 번호 붙은 결정은 그 ADR과 같은 효력, 옮긴 결정의 구속력은 옮긴 문서 머리 안내가 가리키는 현행
  정본에, 나중에 accepted가 되면 색인 상태 칸에 `→ accepted(날짜)`), AGENTS.md 지시 우선순위 1번, SLIM 설계 문서 안내 첫 줄,
  conventions §4 표(결정 원문(기록)·현행 정본 두 열, ADR-074 근거 행을 종전 ADR-047로, 로그의 좌표·키·인증 헤더와 출처 고지 세 줄 —
  SKILL.md DO NOT 22~24에도). KEEP으로 두었던 16건을 다시 판정했다 — 001·011·018·019·020·025·026·028·030·035·072·075·079는 SLIM
  (지금 유효한 결정으로: 028은 kor-travel-map ADR-068의 UUID 정본 식별, 018은 nginx 선택 계층, 035는 worker 하나), 015·023은
  SLIM-SUPERSEDED(`docs/archive/`), 040은 RELOCATE(현행 정본 `docs/runbooks/docker-app.md` §0). SLIM 038(운영 노드 하나·
  저장소 장애 시 fail-closed)·077(관리자 날씨 값도 같은 플래그)·078(migration 메모 삭제)·083(탈퇴 회원 여행 이전은 정책이라
  결정에서 빼고 제목을 "승인 후 예약 실행"으로 줄임) 소수정, ADR-054의 `§5.1`·`§9`·`§7` 인용 대응을 설계 문서 줄·안내에 적었다
  (`§7`을 인용하는 코드 7곳과 `docs/api/search.md:54`는 후속), DB schema 진입 줄은 ADR-071 먼저, 색인 065 행에 "운영 DB
  재기준화는 ADR-071이 제약", 남은 "→ ADR" 문구 8곳 정리, 색인 074 제목에서 사설 주소를 뺐다(조립 뒤 한 칸 수정 — 조각 표시는
  원 제목이어야 검증 도구가 통과한다).

## 2026-12-01 (claude) — Map main(e80639d5) user·admin/full·service 재vendor — 2차 회전 짝

- Map `e80639d5935c9468499dc6d74fd8e65788084f10`(#1591 머지, #1583~#1589 포함, migration head `468_dedup_review_rescore`)의
  `openapi.user.json`(`08ed021d…`)·`openapi.json`(admin/full `1dc759ad…`)·`openapi.service.json`(`75ff85c1…`, 설명문만 — 두루누비
  route)을 byte-exact vendor. user·admin 스냅샷 핀, service 핀(provenance·`.env.example`·api.yml·계약 시험 3곳) 갱신,
  `scripts/generate_m05_pair_contract.py --write`로 M05 pair 계약 재유도.
- `test_kor_travel_map_ops_contract._CONSUMED_ENDPOINTS`의 `GET /v1/ops/dedup-reviews` query 집합에 `eligibility`(Map #1591
  마지막 채점 판정 필터) 추가 — 이 표는 스냅샷 operation이 선언한 query의 exact 집합이라 추가 전 시험이 정확히 그 한 값으로
  실패했다. PinVi client는 아직 넘기지 않는다(응답 새 필드 `eligibility`·`match_rule`·`scored_at`은 `AdminDedupReviewRecord`가
  extra 무시라 무해).
- 소비 필드 계약(`_CONSUMED_FIELD_CONTRACTS`): `PlaceVisitorInfo.source` enum 3값(`tourapi_photo_gallery`·`gocamping`·
  `mof_beach` — 이게 없으면 계약 시험이 실패), PinVi가 이미 읽는 `beach`/`BeachProfile`, `unverified_images`/
  `UnverifiedPlaceImage`, `visitor_info_supplements`(source 판별 union)/`WikipediaVisitorSupplement`/`TextContentLicense`/
  `ProviderVisitorSupplement` 고정. 판별 union 검사는 `items_discriminator_property`로 판별 필드 이름을 받게 넓혔다.
  T-NEW-SOURCES ①·T-WIKIPEDIA ①·T-VISITOR-INFO ⑤(계약 부분) 닫음.
- #829 리뷰 문서 Low 3건: T-NEW-SOURCES ② 닫음, T-DATA-SOURCES 하위 항목을 ①~⑨ 순서로 재배열(번호는 그대로라 다른
  문서 참조 불변), resume·journal 항목 사이 빈 줄.
- 앱 코드 변경 없음.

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

## 2026-11-30 (claude) — Map #1590(770cef68) user·admin/full 재vendor — 반려동물 필드 제거 짝

- Map `770cef68fef7b1bbcbe6c34af6e72a4f67f34970`(#1590 머지 커밋, 재vendor 시점 Map main과 같음)의 `openapi.user.json`·
  `openapi.json`을 byte-exact vendor(user `00dbddd8…`, admin/full `a4ffdd19…`; service `c75e0c54…` 불변 확인), 스냅샷 핀
  (`_kor_travel_map_snapshot_pin.py`·admin 계약 시험 리터럴·`test_kor_travel_map_contract.py` `_UPSTREAM_COMMIT`/`_SNAPSHOT_SHA256`
  — CI user-surface pin) 갱신, `scripts/generate_m05_pair_contract.py --write`로 M05 pair 계약 재유도.
- 바뀐 것: `PlaceVisitorInfo.pet_policy`·`PetPolicy`·enum `pet_policy`/`pet` 제거(파괴적). 소비 코드·소비 필드 핀은 #825가
  먼저 지웠으므로 앱 코드 변경 없음.
- 회전 preflight 대응 검사(Manager `m05_isolated_e2e.py --rotation-preflight`의 digest 대조)를 로컬 read-only로 재현했다 —
  PR 본문 참조.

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
  로그의 수신 이메일 `a***@domain`, uvicorn 접근 기록 IP `/24`·`/48`(`app/core/pii_masking.py`).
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

## 2026-11-30 (claude) — 이용 안내 반려동물 상세(`pet_policy`)·배지 제거 — Map ADR-126 개정 짝

- 소유자 결정(Map 쪽): TourAPI 반려동물 동반여행 서비스(`KorPetTourService2`/`detailPetTour2`)를 쓰지 않는다(활용신청 안 함).
  Map은 값을 한 번도 받지 못했고(prod 매 run 403), 짝 Map PR(#1590)이 공개 `PlaceVisitorInfo.pet_policy`·스키마 `PetPolicy`를
  지운다.
- PinVi: `VisitGuide.pet_policy`(`VisitPetPolicy`, API·zod), `_pet_policy` 투영, `@pinvi/domain` `petPolicyLines`·
  `hasPetBadge`, 웹·모바일 `VisitGuide`의 `반려동물 동반` 배지·펼침 패널, 소비 필드 핀(`_CONSUMED_FIELD_CONTRACTS`의
  `PlaceVisitorInfo.pet_policy`·`PetPolicy`)을 지웠다. M05 pair 계약은 그대로다. 반려동물 동반 여부 원문 한 줄
  `pet_note`(표 줄 `반려동물`)는 그대로다. 배지가 무장애 하나라 펼침 상태를 boolean으로 줄였다.
- 런타임 안전: 옛 Map 응답에 `pet_policy`가 남아 있어도 투영이 읽지 않고(시험 고정), zod는 모르는 키를 버린다 — **런타임은**
  Map 머지 전후 어느 순서로 배포해도 깨지지 않는다. 단 pinned pair 회전은 다르다: PinVi 재vendor PR이 먼저 머지돼야 하고,
  #1590 이후 Map과 재vendor 전 PinVi 조합은 rotation-preflight에서 실패한다. vendored Map 스냅샷은 이 PR에서 바꾸지
  않는다 — Map 머지 뒤 user·admin exact 재vendor(다른 Map PR과 한 회차)에 포함한다.
- detail-card golden에서 `pet_policy`를 뺐다(서버 투영 결과와 같게).

## 2026-11-29 (claude) — 국가유산 사진(공공누리 유형 미확인) 표시 — 내부 테스트 단계(ADR-081)

- 소유자 결정(원문 "테스트용이니 이미지까지 담아"): Map이 국가유산 장소 이미지를 `visitor_info.unverified_images`
  (Map ADR-126 개정, `imageNuri` 원값 보존)로 담고 PinVi가 보인다. 내부 테스트 단계 한정 — 정식 공개 전 국가유산청 회신
  (`imageNuri` 코드표·원본 URL 직접 표시 허용)으로 재검토, 그 전 공개 시 PinVi·Map 설정 둘 다 off.
- 서버: 상세 카드 `introduction.unverified_images[]`(`UnverifiedSourceImage`). `images`와 섞지 않는다(옛 화면은 무시).
  `krheritage`만, `www.khs.go.kr` https(정확 일치)(원천 `http` → 같은 경로 https), 출처는 PinVi 고정 문구, 안내 "공공누리 유형 확인
  중(내부 테스트용)", Map이 변경·상업 허용을 주장하면 뺀다, 최대 10장·중복 URL 한 번. 설정
  `PINVI_UNVERIFIED_HERITAGE_IMAGES_ENABLED`(기본 true, compose·.env.example).
- 화면: 웹·모바일 `SourceIntroduction`이 확인된 이미지 뒤에 이어 그린다(같은 갤러리). 이미지마다 캡션 `출처: … · 공공누리
유형 확인 중(내부 테스트용)`, 크롭·필터·오버레이 없음(contain), 공공누리 링크 없음. `@pinvi/domain`
  `visibleUnverifiedImages`·`isUnverifiedIntroductionImageUrl`·`unverifiedImageCaption`, `introductionHasContent`가 미확인
  이미지도 센다. zod `unverified_images`는 선택 필드(없으면 없음).
- 지도 마커 팝업(#820 `featurePopupMedia`): 공공누리 유형 확인 사진이 없을 때만 유형 미확인 첫 장
  (`unverifiedIntroductionThumbnail`) — 출처 줄 + "유형 확인 중" 안내(말줄임 없음), 공공누리 링크 없음, contain. 설정 off면 없음.
- 개인정보 처리방침 §8·웹 게시본·pipa.md에 국가유산청 이미지 서버(`www.khs.go.kr`, 기기 직접 요청)를 더했다.
- 계약: Map user OpenAPI 재vendor는 이 PR에서 하지 않았다 — Map PR 머지 뒤(다른 Map PR #1580도 user 표면을 바꾼다) 한 번에
  재vendor하고 `PlaceVisitorInfo.unverified_images`·`UnverifiedPlaceImage`를 소비 필드 계약에 더한다(T-VISITOR-INFO ⑤).
  그 전에는 Map 응답에 필드가 없어도(옛 Map) 아무것도 그리지 않을 뿐이다.
- 시험: api unit(보임·설정 off·기본값·fail-closed 6종·원천 제한·10장/중복), golden에 국가유산 카드 추가(서버↔zod),
  domain·웹 컴포넌트 vitest.

## 2026-11-30 (claude) — Map main(5a2d4fdd) user·admin/full 재vendor — 회전 짝 맞춤

- Map `5a2d4fdd8c1b0ed876e30db2d1977012244e3835`(#1582)의 `openapi.user.json`·`openapi.json`을 byte-exact vendor(service 불변),
  계약 테스트 핀 갱신, `scripts/generate_m05_pair_contract.py --write`로 M05 pair 계약 재유도. 앱 코드 변경 없음 —
  additive(`PlaceVisitorInfo.truncated_fields`·`freshness`·`unverified_images`, Map #1580·#1582).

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

## 2026-11-28 (claude) — Map main(c82af3a1) service·admin/full 재vendor — 회전 짝 맞춤

- 원인: Manager `m05_isolated_e2e.py --rotation-preflight`가 Map main·PinVi main 짝을 거절했다 — PinVi 계약 admin digest
  (`0440a3f6…`, Map #1568)와 Map revision의 admin digest(`324e1e74…`)가 다르다. Map #1564(visitor_info)·containing-areas·#1569(courses)가
  OpenAPI를 바꿨다.
- Map `c82af3a1b9a8e2329793c02d46f898549a9038e3`의 `openapi.json`·`openapi.service.json`을 byte-exact vendor(user는 이미 같음),
  `scripts/generate_m05_pair_contract.py --write`로 M05 pair 계약 재유도, service provenance·`.env.example`·api.yml 핀·계약 테스트 핀 갱신.
- 앱 코드 변경 없음 — 바뀐 것은 additive(`FeatureTripCard.route` nullable, admin containing-areas 경로, visitor_info 스키마).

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

## 2026-11-27 (claude) — 장소 상세 "○○국립공원 안 / ○○ 보호지역 안"(플래그, 기본 꺼짐)

- Map 새 공개 API `GET /v1/features/{id}/containing-areas`(Map PR #1567, 대표점 한 점을 덮는 공개 area, 작은 면 먼저)를
  client `get_feature_containing_areas`로 부르고 detail-card에 `containing_areas[{feature_id,name,area_kind}]`를 싣는다.
  단계 `containing_areas`는 카드 예산 안의 자기 예산 0.8초이고, 실패·예산 만료·404(Map에 경로 없음 — 배포 순서 실수)는
  `degraded_providers=["containing_areas"]`로 남는다(카드 유지). 자기 회로·자리(`areas`)를 써서 연속 실패가 상세(`features`)
  회로를 열지 않는다. 계약 밖 행은 그 행만 버린다. place·event 카드에만 붙인다(route·area 대표점은 무게중심이라 "선·면이 공원
  안"이 아니다). 지정 종류는 Map category를 라벨 카탈로그로 이름만 싣는다(코드는 안 싣는다).
- 화면(`FeatureDetailCardBody`): 주소 아래 칩 목록(`aria-label="이 장소가 속한 구역"`) — 국립공원은 "○○ 국립공원 안", 보호지역은
  "○○(지정 종류) 안"(종류를 모르면 이름만 — 일괄 "보호지역"을 지어 붙이지 않는다), `hazard_zone`만 경고 스타일(error 토큰,
  sr-only "경고:" — 정적 속성이라 live region을 쓰지 않는다). hazard_zone 데이터는 아직 0건이다.
- **플래그 `PINVI_MAP_CONTAINING_AREAS_ENABLED`(기본 false, compose 전달)**: Map 국립공원 경계 재적재(Map PR #1566 — 원천
  15017313이 공원경계 3 km 버퍼였다) **배포 뒤에만** 켠다. 그 전엔 버퍼 면이 은평·도봉 시가지까지 "북한산 안"이라 답한다.
- Map user OpenAPI 재vendor(`17ac805d…`), M05 pair 계약 재생성. 시험: unit(client·플래그·저하·계약 밖 행·route/area 제외),
  통합(detail-card 플래그 on/off), 계약 게이트(경로·query·필드), web vitest(칩·경고·옛 카드).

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

## 2026-11-27 (claude) — 휴게소·고속도로 주유소 상세에 한국도로공사 메뉴(먹거리) 표시

- 소유자 승인 계획(조사 보고서 2순위, LLM 없음): Map(ADR-127, kor-travel-map #1568)이 transport가 모은 한국도로공사
  0502 휴게소 푸드메뉴를 휴게소에 잇고 요약해 `/v1/service/transport/{rest-areas,fuel-stations}/{id}` 상세에 싣는다.
- API: `TransportDetailResponse.food`(`RestAreaFood`) — 휴게소는 Map `food`, 주유소는 Map `rest_area_food.rest_area` +
  `paired_distance_m`. Map 블록이 계약과 다르면 `null`로 버리고 상세는 그대로(경고 로그 `map_transport_food_contract`).
- web: `RestAreaFoodSection`(별도 컴포넌트) — 대표·추천 메뉴(6개 뒤 접기), 가격대(최저~최고·중앙), 계절 메뉴, "출처: 한국도로공사 ·
  기준일 YYYY-MM-DD(KST)". 주유소에서는 "○○휴게소(△방향) 먹거리 · 이 주유소가 있는 휴게소 · N m". `TransportDetailDialog`에는
  한 줄만 더했다(주유소 표시 작업 #806과 겹치지 않게).
- Map service·admin OpenAPI 재vendor(Map #1568 머지 커밋 핀).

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
  폐기 + `access_token_version` +1 + `auth.refresh_reuse_detected` 경고. 이미 폐기된 계열이면 아무것도 바꾸지 않는다.
  유예 안의 단순 재사용(두 탭 동시 갱신)은 종전처럼 401만.
- 직렬화(보안 리뷰 major): 회전·로그아웃·재사용 계열 폐기·전체 폐기·관리자 세션 폐기가 `app.users` row
  `FOR NO KEY UPDATE`를 먼저 잡는다(`lock_user_sessions`, 락 순서 users → user_sessions). 폐기 UPDATE가 진행 중인
  회전의 새 row를 놓쳐 1년 세션이 살아남는 경합을 없앴다. 로그아웃·관리자 개별 폐기는 그 계열 전체를 끊는다.
- OAuth: start 본문 `remember_me` → state row → callback은 소비한 state 값만 사용(callback 쿼리 무시). 계정 연결
  callback은 새 세션을 발급하지 않는다(절대 만료 재시작·브라우저에 묶이지 않은 state의 login CSRF 차단). 모바일
  Google start는 선택 본문 `{remember_me}`(이전 앱은 본문 없음 → false) → state → 교환 코드 row → 교환 시점 발급.
- UI: 웹 `/login` 체크박스 "로그인 유지"(라벨·설명 `aria-describedby`, 44px 행, 기본 해제, 소셜 버튼도 같은 값),
  모바일 로그인 `Checkbox`. 관리자 사용자 상세 세션 표 상태에 "· 로그인 유지". 관리자 로그인 폼은 보내지 않는다.
- 보존: PII 보존 job은 폐기/만료 + 30일 row만 지워 유지 중인 row와 충돌하지 않는다. pipa §2·개인정보 처리방침 §7에
  최대 365일 + 30일을 적었다.
- 시험: integration `test_auth_remember_me.py`(수명·cookie Max-Age·회전 승계·절대 상한·권한 역할·재사용 감지/유예·
  로그아웃(방금 회전된 토큰 포함)·비활성화·비밀번호 재설정 폐기·폐기 계열 재생 무변경·전체 폐기/진행 중 회전 직렬화·
  OAuth state 저장/승계/쿼리 위조 무시·link가 세션을 열지 않음·모바일 로그인/OAuth 교환(빈 JSON 본문 포함)),
  기존 auth/oauth/mobile/admin/retention 시험, web `loginRememberMe.test.tsx`.
- 배포: API(0110 마이그레이션 — `api-entrypoint`가 기동 시 적용, `lock_timeout` 5초를 넘기면 그 기동이 실패하므로 컨테이너가 다시 뜨지 않으면 운영자가 API를 재기동)·web 이미지. 모바일은 다음 앱 빌드부터 체크박스가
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
- 적대 리뷰 2인(데이터·계약 / UI·a11y) 반영: "오래됨"을 transport `observed_at` 규칙(`provider_updated_at ?? collected_at`)으로,
  in-bounds·nearby는 거를 몫만큼 Map에 더 청하고 `limit`으로 자름, 주유소 계층은 kind 무관 제외, 줌 10 이하 항상·예산 초과 시 줌 14까지 묶음,
  판매 기록 없는 추이 문구 분리, live NEAR-005·008 갱신, 마커 칩·라벨을 globals.css 마커 예외 클래스로(토큰 색), 굵은 44px 표적·
  focus-visible·선택 상태, `<details>` 펼침 아이콘, dl 이름은 section으로, 모바일 굵기는 정적 글꼴 family·"오래됨" View pill·행 접근 이름,
  admin warning 토큰을 사용자 warning 토큰 별칭으로, DESIGN.md 표에 warning 추가, e2e 320px·묶음 거품·선택 확인.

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

## 2026-11-20 (claude) — admin-live-matrix [0072] 430px 표 숨김은 설계, 단언을 고침

- t1120b 뒤 live matrix [0072](`mobile-wide` 430, `/admin/feature-requests` 첫 route 시험)에서 `admin-table-scroll`이 숨김으로 실패.
- 회귀 아님: `AdminTable`은 `mobileCard`를 받은 화면에서 md(768) 미만·행 있음이면 표를 `hidden md:block`으로 숨기고
  `admin-mobile-cards`를 그린다(#462, 2026-08). #789 셸 변경과 무관하다(브레이크포인트·AdminTable 불변).
- `waitForAdminTable`이 표 또는 모바일 카드 중 **보이는 쪽**을 기다리게 했다(`or` + `filter({ visible: true })`).

## 2026-11-20 — API·ETL 공통 백엔드 선택 버전 정렬 후보

- API·ETL 직접 사용 축과 기존 전이 축을 각 uv.lock에서 정렬하고, Common Python은 같은 package tree의 실제 병합 67efe로 고정한다.
- SQLAlchemy 2.1의 기본 driver 변경에는 독립 compose의 기존 psycopg2를 명시해 대응한다. UI·mobile·vendor·schema와 공유 host는 유지한다.
- 세부 범위·검증·producer 병합 조건은 [작업 계획](execplan/shared-backend-application-alignment.md)에 기록한다. 실제 runtime 수용은 후속 정상 작업이다.

## 2026-11-19 — 호환 전이 의존성 정렬

- MapLibre GL6.17의 geojson-vt를 호환 범위 안의 6.3.1로 고정하고 기존 Concierge와 registry SRI를 맞췄다. 직접 라이브러리 버전·Common 산출물·RN exact style-spec은 유지한다.
- Node26.13.1/npm12.0.1 lock-only와 고정 Common canonical/toolchain guard를 확인했다. 전체 설치·빌드·운영 적용은 하지 않았고 정확 PR CI는 별도다.

## 2026-11-18 (claude) — 교통 근처 조회 묶음 전환 + Map service·admin 재vendor (브랜치 `perf/t-read-pin-01-near-batch`)

- 출처: Map 읽기 성능 계획 `T-READ-PIN-01` ③ — Map `T-READ-04`(`POST /v1/service/transport/{dataset}/near-batch`)와
  **한 pair 회전**으로 낸다. Map PR이 먼저 머지되고 이 PR이 뒤따른다.
- 재vendor: Map `8e90e56e21d9170e1dee962a359bc733d1da4461`의 service·full OpenAPI를 byte-exact로(user 불변). service provenance(`map_release_revision`·sha),
  `.env.example` 기대값 넷, 계약 시험 핀 넷, admin 스냅샷 핀, `api.yml`의 wheel·이미지 provenance sha 둘, M05 pair 계약
  (`scripts/generate_m05_pair_contract.py --write`)을 같이 옮겼다.
- client: `KorTravelMapTransportClient.near_batch`(POST, 재시도 0·`transport` 회로 그대로). 405는 새
  `KorTravelMapTransportRouteMissing`(`KorTravelMapBadRequest` 하위 — 따로 잡지 않는 호출자에겐 종전 4xx 그대로).
- `markers_near_points`: 레이어마다 묶음 한 번, 기준 장소 전부(최대 60, Map 상한과 같다), 반경 +50 m 여유(Valkey와 PinVi의
  지구 반경 차 약 0.03%) 뒤 PinVi 거리로 다시 거른다. 405면 종전 경로(2 km 묶음·중심마다 조회 동시 6)로 떨어진다 — 계획이
  요구한 fallback이다(해제 조건 ⑤). 그 밖 오류(503 등)는 fallback 없이 레이어 강등.
- 시험: 레이어당 Map 한 번(계수), 묶음·fallback 결과 동일, 정확 반경 재거르기, 503 강등, 30 ms 지연 60곳 x 2레이어가 묶음(2회)·
  fallback(405 2회 + 120회) 모두 5초 안 `ok`, 실제 보낸 본문이 vendored `NearBatchRequest`를 통과하고 상한이 맞는다.
  기존 반경 시험은 옛 Map 경로로 유지.

## 2026-11-18 (claude) — Node 26.13.1 전환 (브랜치 `chore/node-26.13.1`)

- 출처: 소유자 결정(2026-11-17) — 모든 저장소 Node 26.13.1(최신 LTS), npm은 12.0.1 유지. common T-029 채택 커밋
  `0dec9543`(kor-travel-common PR #65)을 guard `uses`·`common-ref` 둘 다로 올렸다.
- 바꾼 것: `.nvmrc`, root `package.json` `engines.node`(lock root 메타데이터만 같이 바뀜), web·mobile workflow의 `setup-node` 8곳,
  `apps/web/Dockerfile` 세 stage(`node:26.13.1-bookworm-slim` 공식 multi-arch digest, 각 stage의 npm 12.0.1 선택은 그대로),
  n150 Playwright runner의 Node 버전과 nodejs.org SHASUMS256 값(x64·arm64), `apps/mobile/eas.json` 세 profile에 `node: 26.13.1`
  (root `engine-strict`라 EAS 기본 Node로는 설치가 거부된다), `docs/dev-environment.md`·`apps/mobile/README.md`의 현재 toolchain 서술.
- lock은 `npx -p npm@12.0.1 -p node@26.13.1 -- npm install --package-lock-only --ignore-scripts`로 재생성 — root engines 한 줄 외 변화 없음.
  lock 안의 engines 범위 중 Node 26을 배제하는 것은 optional `@img/sharp-win32-ia32`(Linux에서 설치 안 됨) 하나뿐이다.
- Expo SDK 58(root·mobile 모두 `expo` 58.0.26)과 `check-mobile-styling.mjs`의 고정값은 그대로다. 검증은 CI(web·mobile·expo-doctor·common guard).
- 과거 기록(journal·reports·reviews·resume 이력 줄)의 22.x 표기는 그대로 둔다.

## 2026-11-18 (claude) — rate-limit COMMIT 비동기 + 통합 검색 Kakao·Naver 동시 대기 (브랜치 `perf/read-pin-05-07-request-cost`)

- 출처: Map 읽기 성능 계획 `T-READ-PIN-05`(분명히 낭비인 부분만)·`T-READ-PIN-07`. 소유자 결정(2026-11-18): 측정에 기대는 것은 미룬다.
- `05`: 모든 요청이 handler 앞에서 rate-limit 판정 문장을 COMMIT하며 WAL flush(fsync)를 기다렸다 — 디스크가 밀리는 n150에서 상류 없는
  route가 초 단위였던 바닥의 한 몫(F-13). 판정 문장의 한 행 자리에 `set_config('synchronous_commit', 'off', true)`를 넣어 그
  transaction에만 비동기 COMMIT을 건다. 문장은 여전히 하나(왕복 증가 없음, 기존 "한 문장" 시험 유지), 설정은 transaction-local이라 pool
  연결에 남지 않는다. 잃는 것은 crash 직전 몇백 ms의 개수뿐이다. **위치 감사 outbox는 동기 COMMIT 그대로**(시험). 사용자 조회는 요청당 PK
  한 번이고 위치 감사 쓰기는 좌표를 선언한 route만이라 낭비가 아니어서 손대지 않았다. 구간 histogram(①)은 측정 창과 함께 한다.
- `07`: Kakao와 Naver를 `asyncio.gather`로 함께 기다린다 — 그 구간이 합에서 느린 쪽 하나로. 결과·`degraded_sources` 순서, 위치 감사 선언
  지점(Kakao 호출 직전), 호출 수는 같다. 예상 밖 예외는 종전처럼 500이다(위 feature·address gather와 같은 방식).
- 미룸: `03`(이득 상한 1.5초가 운영 수치에 달림, 세션 분리 위험 중간), `02`(zoom 분포 `06` 필요). `06`은 n150 io-guard 75라 실행하지 않았다.
- 시험(통합, 실제 PG): COMMIT 직전 `synchronous_commit`이 rate-limit에서 off·outbox에서 연결 기본값, 같은 연결에서 off → COMMIT 뒤 on(누수
  없음, 비내구 시험 PG에서도 뜻이 있게 연결 기본값을 on으로 둔다), Kakao가 Naver 출발을 기다리는 Event 시험(차례로면 timeout), 한쪽 실패 시
  다른 쪽 결과 유지(양방향). 적대 리뷰 1회(must-fix 없음, 시간 상한 시험은 n150 부하에서 흔들릴 수 있어 뺐다).

## 2026-11-18 (claude) — Map 예산 초과 503 재시도 중단 + 교통·날씨 동시 호출 상한 16 (브랜치 `perf/read-pin-04-01-map-client`)

- 출처: Map [읽기 성능 계획](https://github.com/digitie/kor-travel-map/blob/main/docs/reports/2026-11-17-read-performance-plan.md)
  `T-READ-PIN-04`·`T-READ-PIN-01` ②(가). 소유자 결정(2026-11-18): 코드만으로 이득이 분명한 것만 지금 한다.
- `T-READ-PIN-04`: `_send_with_retries`의 5xx 재시도 분기가 problem `code`를 읽는다. `READ_TIMEOUT`·`POOL_BUSY`(Map이 "이 요청의
  예산을 이미 썼다")면 한 번만 보내고 `KorTravelMapUnavailable(code=…)`로 끝낸다 — 회로에는 실패 한 번(`ReadTimeout`과 같은 취급).
  `LOCK_TIMEOUT`·code 없는 5xx·JSON 아닌 5xx는 종전대로 세 번. `retry=False` 호출자(transport·weather)는 종전처럼 응답을 그대로 받는다.
  Map에 아직 이 code가 없어도 해가 없다. **Map `T-READ-03`(공개 읽기 마감)은 이 변경이 운영 PinVi에 반영된 뒤에 낸다** — 그 전에는
  멈춘 요청 하나가 무거운 질의 세 번이 된다.
- `T-READ-PIN-01` ②(가): transport·weather 표면 상한 기본값 2 → 16. 한 요청의 내부 팬아웃(교통 근처 조회 레이어당 6 x 2 = 12,
  날씨 해석 4 + 값 묶음 4 = 8)이 대기열 없는 상한 2를 넘어, 여행 지도 교통 레이어·여행 날씨 카드가 다른 사용자 없이도
  `BULKHEAD_FULL`로 `unavailable`이 됐다(재현 시험이 수정 전 빨강). 두 표면은 Map에서 Valkey 읽기라 자리를 오래 쥐지 않는다.
  DB를 읽는 features·viewport·축제 상한(합 18)은 그대로다. 운영 Manager compose에는 두 env가 없어 **코드 기본값이 그대로 운영값**이다
  — `T-READ-MGR-07`은 필요 없다. 상한을 낮추려면 env로 덮는다.
  - 남은 한계(적대 리뷰): 16은 worker당 무거운 교통 요청 **하나** 분량이다(장소 6곳 이상·두 레이어면 12). 같은 worker에서 둘이
    겹치면 여전히 거부될 수 있다 — 근본 수정은 `near-batch`(①③, Map `T-READ-04` 뒤)다. 또 `retry=False` 교통 호출의 5xx 응답은
    예외가 아니라 응답으로 돌아와 회로에 성공으로 세어진다(이 변경 전부터) — 상한이 커진 만큼 Map 장애 때 동시 호출이 늘 수 있다.
- 시험: `test_kor_travel_map_circuit_scope.py`(code별 전송 횟수·회로 계수·`retry=False` 응답), `test_dependency_bulkheads.py`
  (기본값 ≥ 팬아웃, 진짜 client + 30 ms 지연 가짜 transport로 점 60개 x 레이어 2 = 120 호출이 두 레이어 모두 `ok`·거부 0,
  날씨 팬아웃 8 동시 거부 0). 새 시험 7건은 수정 전 코드에서 빨강임을 확인했다. n150은 io-guard 75(디스크 압력)라 쓰지 않고
  로컬 WSL에서 해당 파일만 돌렸다 — 전체 게이트는 CI.

## 2026-11-17 (claude) — 탐색 지도 전체 화면 + 여행 지도와 같은 장소 마커 (브랜치 `feat/explore-map-trip-markers-fullscreen`)

- 소유자 요청: "탐색지도의 마커도 여행과 동일하게. 지도도 전체화면으로."
- 마커: 탐색 지도는 #755부터 이미 `CirclePlaceMarker`(22px 원)를 썼지만 이름 라벨을 붙이지 않았다. `ExploreFeatureMarker`가 같은 컴포넌트를
  여행 지도와 같은 크기(22/13)·같은 라벨로 감싼다(복사본 아님). 원 색·아이콘은 여행 지도 feature 마커와 같은 `resolveMarkerStyle`
  (Map marker_color/marker_icon → `CATEGORY_MARKER` → `KIND_MARKER` → 회색) — 새 매핑을 만들지 않았다. 탐색 지도는 장소별 날씨를 받지
  않으므로 날씨 아이콘은 없다(마커마다 날씨를 부르지 않는다). 변환은 `lib/exploreMapPoints.ts`로 빼 단위 검사한다.
  마커 루트(role=button·aria-label·`data-interaction-id="feature:<id>"`)는 그대로라 live helper(`featureMarkerButtons` 등)는 바꾸지 않았고,
  `exploreMarkers`(class `explore-map-marker`)만 더했다. hover 상자(title)는 여행 지도처럼 뺐다.
- 전체 화면: `AppShell`의 `/map` 분기 — 셸 `h-dvh overflow-hidden`, 본문 여백 없음(`.app-shell-main-map`은 모바일 탭바 높이만 비운다),
  상단 바는 데스크톱만 `py-1`(≈53px), 모바일은 숨긴다(CSS 1차라 SSR 첫 페인트도 같다). 페이지 제목·설명은 `sr-only`(h1 1개 유지).
  지도 상자의 테두리·둥근 모서리·`min-h-[360px]`를 없앴다. 왼쪽 위 오버레이 스택(검색·상태·레이어)은 폭 `w-80 max-w-[calc(100%-3.75rem)]`
  (390px에서 오른쪽 위 확대/축소 버튼과 겹치지 않는다), 레이어 패널은 접을 수 있고(`collapsible`, 기본 펼침) 높이 50dvh에서 안쪽 스크롤.
  내 위치 버튼은 여행 지도와 같은 자리(`bottom-24`, 축척 막대·출처 표기 위 — 전체 화면에서 bottom-4면 축척 막대와 겹쳤다).
- popup이 레이어 체크박스를 덮던 문제(2026-11-17 mobile NEAR-005): popup(z20)이 패널(z10)보다 위인 것은 #700의 의도라 쌓임을 뒤집지 않고,
  `lib/popupClearance.ts`가 popup이 `[data-map-overlay]`(스택·내 위치·확대/축소)와 겹치면 지도를 가장 짧게 밀어 비킨다(구글 InfoWindow autoPan).
  열릴 때·크기가 바뀔 때(날씨 줄)·프로그램 카메라 이동이 끝났을 때만 보고, 움직이는 중에는 기다리며, 사용자가 끌면 그 popup에는 다시 하지 않는다.
- 동작 변화: 데스크톱에서 패널 근처 장소를 누르면 지도가 200ms 비켜 선다. 모바일 탭 = 상세 시트만(CORE-045), 묶음·한도, 내 위치·따라가기는 그대로.
- 검사: 단위 `popupClearance`·`exploreMapPoints`·`ExploreFeatureMarker`·`AppShellExploreMap`·`MapLayerControlsCollapse`; CI e2e
  `map-explore.e2e.ts` 4건(데스크톱·390 전체 화면, canvas 모드 마커 모양·popup 비킴 — `test:e2e:map-canvas` grep에 추가);
  live CORE-048~050(`core-map-fullscreen.live.spec.ts`, 배포 뒤 실행). n150은 다른 live 실행 중이라 쓰지 않았다(로컬 WSL에서 빌드·실행).

## 2026-11-17 (claude) — 운영 live e2e 최종 실행의 실패 정리 (브랜치 `fix/live-e2e-1117`, 검사 코드만)

- 대상: prod `b1605949` 최종 실행(desktop 283/5, mobile 143/6, firefox core 1, TRS 4묶음). 제품 코드는 바꾸지 않았다.
- TRS `weather status text is one of the known states`(약 75건): `checkWeather`가 #761의 예보 범위 밖 상태를 몰랐다.
  `data-weather-reason="beyond_forecast"` + `BEYOND_FORECAST_RE` + 새로고침 버튼 없음으로 받는다(`expectWeatherConsistent`와 같은 표식).
- CORE-044·046: 실패 시점 화면에 '위치정보 이용 동의' 다이얼로그가 열려 있었다(error-context). prod `user_consents`는 0행 —
  테스트 계정에 위치 동의가 없어 매번 다이얼로그가 뜨는데, `isVisible({ timeout })`은 기다리지 않아(Playwright가 timeout을 무시)
  서버 동의 조회 뒤에 열리는 다이얼로그를 놓쳤다. 다이얼로그·측위 시작·위치 오류 중 하나가 될 때까지 기다린다.
  같은 패턴의 WX-041/042(`weather-poi-badge`)도 `waitFor`로 바꿨다.
- NEAR-010: 응답이 막 도착했을 때(상태 줄 "주유소 불러오는 중") 마커 수를 세어 0이었다. 같은 bbox의 직전 요청(NEAR-003)과
  30초 뒤 상세(NEAR-004)는 주유소를 받았다 — 경주다. 결과 문구와 마커를 기다리고, 레이어가 `ok`가 아니면 skip한다.
- NEAR-005(mobile): '서울역' 검색 선택 popup이 날씨 줄만큼 자라 폭 390 화면의 '주유소' 체크박스를 덮었다. 같은 순서의
  NEAR-004는 통과 — 시점 차이. 검색 뒤 popup을 닫는다(`openTransportNear`와 같은 처리).
- REC-001~003: prod `curated_trip_plans`가 **0행**이라 `/notice-plans`가 빈 상태 문구를 그린다. 목록을 먼저 단언해 데이터 전제
  skip에 닿지 못했다 — 빈 상태면 skip한다(오류 안내는 실패). **추천 여행 주변 축제·큐레이션은 prod에서 검증되지 않았다.**
- Firefox CORE-016 `NS_BINDING_ABORTED`: 로그인 → `/home` 소프트 내비게이션의 RSC 요청이 진행 중일 때 `page.goto('/trips')`를
  불렀다. Firefox는 떠나는 문서의 fetch를 바로 실패시키고 Next는 RSC fetch 실패를 브라우저 내비게이션으로 대체해 그 이동이
  goto를 끊는다(로컬 Firefox에서 같은 구조로 재현, Chromium은 통과). `watchRouterRequests`로 RSC 요청이 끝난 뒤 이동한다.
- TRS-CG-001 '북촌한옥마을'·TRS-CJ-001 '공주 공산성': Map 데이터·순위 문제가 아니다. 지금 Map 검색은 두 곳 모두 1순위로 준다.
  그 순간 API 로그에 `kor_travel_map.unavailable path=/v1/features/search error=ReadTimeout`이 있고 `/search`는 200(features
  degraded)이었다 — 화면은 그때도 '검색 결과가 없습니다.'다. 검사에는 재시도를 넣지 않고, `searchAndAddPlace` 오류에 비운
  소스(`degraded_sources`)를 적게 했다. 웹 검색창이 `degraded_sources`를 쓰지 않는 것은 제품 쪽 후속 후보다.
- 검증: e2e-live `tsc --noEmit`(85파일), 카탈로그 INDEX `--check`, `watchRouterRequests`는 로컬 Firefox·Chromium 재현 검사.

## 2026-11-17 (claude) — 공통화 재조사 계획의 PinVi 포인터 (브랜치 `docs/commonization-plan-20261117`, 문서 전용)

- 소유자 요청으로 kor-travel-common이 다섯 저장소(pinvi·map·weather·transport·docker-manager)를 다시 조사해 계획을 냈다(Common `docs/plan/commonization-plan-2026-11-17.md`, 적대 리뷰 2회 반영). PinVi 조사 기준은 `b1605949`.
- PinVi가 실행할 것은 둘이다. Common `T-424` — guard workflow 호출 SHA를 Common이 지정한 채택 커밋으로 올린다(Common의 guard 모델 구현 `T-024` 뒤).
  Common `T-484a` — ETL의 job별 `infrastructure_retry_sensor` 5개를 `infrastructure_retry_sensor_for_jobs` 1개로. `apps/api/app/services/admin_etl.py`의 정적 sensor 목록과
  관리자 화면, api→etl 배포 순서가 함께 바뀌고 `with_updated_jobs([...])`로 asset job을 다시 주입해야 한다. 계획은 이것을 '나중에 공유'로 두었다.
- `docs/tasks.md`에 `T-383`으로 포인터만 뒀다. 수용 기준은 Common 상세 task가 소유한다.
- 계획이 PinVi 코드에 대해 "공유하지 않음"으로 적은 것: 오류 envelope(K-19), rate limit(K-21), 보안 헤더(K-25), geo client(K-30), redaction(K-24),
  사용자·모바일 UI와 관리자 재도색 이식본의 강제 통합(K-50). 저장소 안 중복(haversine 5벌, KST 상수, client 재시도 루프)은 PinVi 자체 정리 대상으로만 적혀 있다.
- 코드 변경 없음.

## 2026-11-17 (claude) — 읽기 성능 계획 포인터 (브랜치 `docs/read-performance-plan-20261117`)

- Map 저장소가 Map·weather·transport의 읽기 경로 검토와 작업 목록을 한 문서로 정리했다([계획](https://github.com/digitie/kor-travel-map/blob/main/docs/reports/2026-11-17-read-performance-plan.md)). PinVi 쪽 작업
  일곱(`T-READ-PIN-01`~`07`)을 `docs/tasks.md`의 `T-READ-PLAN-20261117`로 가리킨다. 문서만 바꿨다.
- 코드는 main `b1605949`를 읽기만 했다. 운영 `/metrics`를 한 번 읽었다(2026-11-17 03:44Z, 배포·e2e 중이라 표본이 적다):
  `/features/in-bounds` 38건 중 503이 15건, `/trips/{trip_id}` 200 평균 8.98초, handler 본문이 설정만 읽는
  `/auth/oauth/providers`가 평균 1.63초(이 route도 rate-limit upsert와 COMMIT을 한다).
- 순서 주의: Map이 공개 읽기에 요청 마감을 넣기(`T-READ-03`) 전에 `T-READ-PIN-04`가 운영에 있어야 한다 — 지금 client는
  5xx를 세 번까지 다시 보낸다(`apps/api/app/clients/kor_travel_map.py:590-599`). Map의 spec이 바뀌는 `T-READ-04`는
  이 저장소의 재vendor PR이 머지된 뒤 한 pair 회전으로만 나간다(pair gate가 OpenAPI hash 차이를 거부한다).
- 운영에서 `/weather/markers-in-bounds`는 상류를 부르지 않는데(마커 flag 미설정) 200 응답 6건이 평균 6.53초였다 —
  요청마다 붙는 비용(rate-limit COMMIT·사용자 조회·위치 감사 쓰기)을 먼저 재야 한다(`T-READ-PIN-05`).

## 2026-11-17 (claude) — 모바일 읽기 전용 장소 시트 (브랜치 `feat/mobile-place-sheet`, 후속 3/3)

- 소유자 결정(11-17): 마커나 목록 줄의 '정보' 버튼으로 읽기 전용 장소 정보 아래 시트를 연다(웹 `PlaceInfoPanel` #754 대응).
  요약(이름·현재 날씨 배지·오늘 영업시간·연결 안내·특보)만 늘 보이고, 영업 정보(저장된 정보 + 저장된 전화가 없을 때만
  카카오 전화 #758, '다시 읽어오기')·메모·링크·지도 앱(네이버·카카오·구글)은 접힌 항목(한 번에 하나). 편집은 기존
  `poi/[poiId]`로 — 소유자·편집자·공동 소유자에게만 '장소 편집' 연결(`canEditTrip`, 화면 표시용 판정).
- 지도 앱: 앱 스킴을 먼저 `Linking.openURL`로 열고 거부되면 웹 주소(iOS `canOpenURL` 스킴 등록 불필요). 네이버 `appname`은 앱 번들 id.
- 공용화: 링크 규약 `buildMapLinks(target, { appName })`, 영업 정보 문구(`todayHoursLine`·`hasAnyPlaceDetail`·`placeDetailsSourceLine`·
  `telHref`·`placeDetailsRefreshErrorMessage`)를 `@pinvi/domain`으로 올리고 웹 `PlaceInfoPanel`·`lib/mapLinks`·`usePlaceDetails`도 쓴다.
- 공유(비로그인) 화면은 시트를 열지 않는다 — 장소 정보·날씨·카카오 전화 API가 로그인을 요구한다(마커는 줄 강조만).

## 2026-11-17 (claude) — 모바일 공유 화면 지도 (브랜치 `feat/mobile-shared-trip-map`, 후속 2/3)

- 소유자 결정(11-17): 로그인 없는 공유 화면에도 지도. 웹 공유 화면(`SharedTripView`)은 `TripMapView`에 빌드타임 공개 설정
  `NEXT_PUBLIC_VWORLD_API_KEY`를 넘기고 교통 레이어는 켜지 않는다(NEAR-027). 모바일은 키를 번들하지 않으므로(ADR-043)
  **공유 토큰 범위 endpoint** `GET /mobile/shared/{trip_id}/{token}/vworld/token`을 더했다 — 공유 본문과 같은 검증
  (`get_trip_for_share_token`: 해제·만료·삭제 여행 404), 키 미설정 503, 감사 로그는 trip_id·ttl만. 교통 등 다른 endpoint 인증은 그대로.
- 모바일 공유 화면: 여행 상세와 같은 지도 패널(장소 원 + 아이콘 + 이름, 일자 카드 날씨, 접기·전체 보기, 목록 ↔ 지도)에서 교통 칩·
  장소별 날씨 요청만 뺐다. 연동 상태는 `useTripMapLinking`, 목록 줄은 `TripPoiRow`로 두 화면이 공유한다. `TripMapPanel`은
  `transport`가 선택이고 지도 키 query를 받는다.
- 검증: API 통합(유효 토큰 200·다른 여행/틀린 토큰/해제 404·미설정 503·교통은 여전히 401), 모바일 vitest(공유 화면 키 경로·요청 목록·
  연동·키 실패 안내).

## 2026-11-17 (claude) — 모바일 지도 마커 아이콘·현재 날씨 (브랜치 `feat/mobile-place-detail`, 후속 1/3)

- 소유자 결정(11-17): 모바일 마커도 웹 #755처럼 원 안 마커 아이콘(아이콘 고르기·카테고리 maki)과 이름 옆 현재 날씨를 보인다.
- 공용화: 웹 `lib/weatherNow`·`placeWeather`·`makiIcons`를 `@pinvi/domain`(`weatherNow.ts`·`placeWeather.ts`·`markerIcons.ts`)으로
  옮기고, 그림은 **lucide 이름**(`MARKER_ICON_GLYPHS`·`weatherGlyphName`·`WEATHER_TONES`)으로 공유한다 — 웹은 lucide-react,
  모바일은 lucide-react-native로 같은 이름을 그린다(빠지면 타입 오류). 장소별 날씨 공유 캐시(동시 2건, 10분 신선·1분 재시도,
  구독자 없으면 큐에서 뺌)는 `@pinvi/hooks` `createPoiWeatherStore`로 올리고 웹 `usePoiWeather`는 그 인스턴스다(동작 불변).
- 모바일: 목록 줄은 좌표를 아는 장소만 `GET /trips/{id}/pois/{poi}/weather`를 묻고(배지: 아이콘·기온·최고/최저), 마커는 요청 없이
  공유 캐시 + 여행 응답의 일자 카드에서 읽는다. 날씨를 모르면 아이콘이 없다. 목록 밖 maki 이름은 unpkg maki SVG(`SvgUri`), 실패 시 기본 핀.
- 새 의존성 `react-native-svg` 15.16.0(SDK58 번들)·`lucide-react-native` 1.72.0 — 네이티브 모듈이라 **EAS dev client 재빌드 필요**.
  공통 정책 `versions`에 없어 검사기는 통과, 중앙 기록은 다음 common 릴리스 후보(소유자 지시: 지금 중앙 변경 금지).

## 2026-11-17 (claude) — 모바일 여행 지도 + 여행 장소 반경 교통 칩 (브랜치 `feat/mobile-trip-map`)

- 소유자 승인(11-17 옵션 a). 모바일 여행 상세(`trips/[tripId]`)는 목록뿐이었다. 위에 지도(화면 높이 50%, 240~560dp)를
  스크롤 밖에 고정하고 아래 목록을 스크롤한다 — 지도 끌기와 목록 스크롤이 겹치지 않는다. '지도 접기'로 지도를 내린다(unmount).
- 지도: 네이티브는 기존 `VWorldMapView`(`vworld-map-rn` MapLibre Native, WebView 아님), Expo Web은 같은 계약의 웹 어댑터.
  여행 장소 = 일자·마커 색(서버 `display_marker_color`, 목록 점과 같은 값) 원 + 상자 없는 이름 라벨(`MapPin`), 교통 항목 = 작은 원.
  첫 시점은 장소를 모두 담는 중심·줌을 화면이 계산한다(`tripMapCamera.ts`) — rn은 mount 때 `initialCenter`만 읽고 ready 콜백이 없다.
  뜬 뒤의 맞춤('전체 보기'·장소 변경)은 rn 1.0.2(#763 vendor)의 `fitBounds({ paddingPx })`, 이름 핀은 Marker `anchor: 'top'` +
  `offset [0, -반지름]`으로 원 중심을 좌표에 둔다(웹 어댑터도 같은 값, `mapPinLayout.ts`). 1.0.1 우회(대칭 빈칸·flyTo 맞춤)는 넣지 않았다.
- 목록 ↔ 지도: 줄을 누르면 그 장소로 `flyTo`(같은 장소 다시 눌러도, 접혀 있으면 그 장소로 펼침), 마커를 누르면 줄 강조 + 스크롤.
  모바일에는 읽기 전용 장소 상세 화면이 없어(`poi/[poiId]`는 편집) 마커는 줄 강조로 연결했다.
- 교통: `useTripTransport`가 웹 `useTransportLayers` 반경 모드 규칙(5자리 좌표 키, 칩 250 ms 디바운스, 60초 캐시, 최소 줌 없음,
  빠진 레이어·실패 = 불러올 수 없음, `radius_m` → '여행 장소 10km 이내')을 react-query로 따른다. 공용 순수 규칙은 `@pinvi/domain`으로
  올리고 웹도 같은 함수를 쓰게 했다(`transportNearPointsKey`·`dedupeTransportNearPoints`·`withUnavailableTransportLayers`·
  `transportLayerStatusText`·`TRANSPORT_NEAR_MAX_POINTS`) — 웹 동작은 그대로(웹 vitest 651건 통과).
- 날씨 아이콘·maki 아이콘은 이번에 넣지 않았다(모바일에 아이콘 렌더러가 없고 날씨 카드 조회를 늘린다).
- 검증: 모바일 vitest(hook 재조회·캐시·불러올 수 없음, 화면 마커·칩·목록 연동·접기·fitBounds 여백, rn 어댑터 anchor), domain 150건, 웹 651건, lint·typecheck·
  React Doctor(mobile·web)·check:dependencies·check:styling, Expo Web export + 로컬 Chromium 스크린샷(임시 미리보기 라우트, 커밋 안 함).

## 2026-11-17 (claude) — 추천 여행 주변 축제 bbox·페이징 + Map 재vendor(f1788da9) (브랜치 `feat/recommend-festival-bbox`)

소유자 승인 후속(#756 결정 2). Map #1503(`f1788da9`)이 `GET /v1/public/festivals/monthly`에 선택 bbox
(`min_lon`/`min_lat`/`max_lon`/`max_lat`)를 더했다. `/notice-plans/{id}/highlights`는 plan 장소 bbox ±0.3°를 시도와 함께
보내고 (월, 시도)마다 `next_cursor`를 최대 3페이지 따라간다 — 바쁜 달에도 근처 축제가 첫 50건 밖으로 밀리지 않는다.
옛 Map은 bbox query를 조용히 버리므로 응답 좌표로 다시 거른다(배포 순서 무관, 함께 배포 예정).
user·admin 스냅샷을 `f1788da9`로 재vendor(d8253e85 대비 변경은 이 bbox query뿐, service 불변), 핀 3곳·M05 pair 계약 재생성,
계약 게이트 query 표·probe에 bbox 4값 추가. REC-001에 축제 최대 거리 annotation(게이트 아님).

## 2026-11-17 — vworld-map-web 1.0.4 vendor(PC 바탕지도 수정의 정본화)

maplibre-vworld-react #33(main `38efb4b5`)이 `vworld://` 타일 스킴을 문자열로 https로 바꾼다(수정 전 산출물에서 실패하는
node 시험 포함, CI에서 3건 통과). main push Marker CI artifact의 web 1.0.4 tarball을 `apps/web/vendor`에 넣고 세 원장·
PROVENANCE·manifest·lock을 맞췄다(core tgz는 같은 실행의 pack과 byte 동일, RN 소스 불변). #749의 임시 override
`lib/vworldTileProtocol.ts`와 그 시험을 지우고 `tests/vworldTileScheme.test.ts`가 vendored 판을 지킨다. CORE-016 `@firefox`는
그대로 `vworld://` 콘솔 오류 0건을 단언한다(배포 뒤 `--project desktop-firefox --area core`).

## 2026-11-17 — 장소 시도 역지오코딩(소유자 결정 4)

- 지도 검색 장소의 snapshot은 좌표뿐이라 홈 '다녀온 지역'이 여행 지역 메모에 기댔다. 장소 추가·좌표 변경 뒤 응답 다음에 kor-travel-geo `/v2/reverse`를 1회(3 s, 재시도 없음) 불러 `feature_snapshot.geo_region`에 시도·시군구를 남긴다(`services/poi_region.py`). 장소 좌표라 위치 동의·확인자료 경로가 아니다(소유자 결정).
- 마이그레이션 없음: 새 키 하나만 쓰고 기존 snapshot 키는 건드리지 않는다. 쓰기는 좌표가 그대로이고 `geo_region`이 없을 때만(경주 방지), 버전은 올리지 않는다. 좌표가 바뀌면 PATCH가 옛 `geo_region`을 지우고 다시 묻는다.
- 장애·4xx면 비워 둔다. 백필 `python -m app.commands.poi_region_backfill [--dry-run] [--rate 5] [--batch-size 200] [--limit N] [--after <poi_id>]` — 운영 실행은 배포 뒤 소유자가 한다.

## 2026-11-17 (claude) — 모바일 단위·컴포넌트 시험 러너 (브랜치 `feat/mobile-test-runner`)

- 소유자 승인(11-17, 모바일 여행 지도 작업의 선행). `apps/mobile`에 시험 러너가 없었다(웹 vitest가 모바일 컴포넌트 몇 개를
  mock으로 검증할 뿐). 러너는 **vitest 5.1.0 + jsdom 31.0.0 + @testing-library/react 16.3.3** — 공통 의존성 정책
  `versions`에 이미 고정된 값이라 common 릴리스가 필요 없다(번들 검사기·중앙 검사기 @9e163936 + 현재 정책으로 로컬 통과,
  lock 변경은 `apps/mobile` devDependencies 세 줄뿐). jest-expo는 Babel·Flow 체인과 정책 밖 패키지를 늘려 택하지 않았다.
- `react-native` 본체는 Flow 소스라 시험에서 `react-native-web`으로 alias한다(정확히 `react-native`만). node_modules
  패키지는 alias를 거치지 않으므로 `react-native-safe-area-context`는 setup에서 mock, 네이티브 지도·expo 모듈은 시험별 mock.
- `typecheck`가 `tests/tsconfig.json`(DOM lib)도 본다. CI는 `mobile-typecheck` job(Aggregate 필수)에 `test` 단계를 더했다 —
  새 job을 만들면 aggregate-ci.yml을 고쳐야 하고 그러면 API·ETL 전 suite가 함께 돈다.
- 첫 시험: `cameraBbox`(순수), 탐색 지도 교통 칩(상태 조회 → 칩 → 켠 레이어만 markers-in-bounds).

## 2026-11-17 — 개인 홈 후속(소유자 결정 1~3)

- 동행 여행: 홈 범위 = 소유 + `trip_companions.user_id`가 나인 여행(여행 접근 권한과 같은 기준), IN 하위 질의라 중복 없음. 카드 `joined` → '동행' 표시.
- 로그인 기본 목적지 `/trips` → `/home`(`DEFAULT_LOGIN_LANDING`). 명시한 `next=`가 이긴다. profile-complete도 `/home`.
- 모바일 하단 탭: 홈·여행·추천·지도·더보기 5칸(320px에서 칸당 64px·높이 56px), 파일은 더보기.
- live 헬퍼 `loginWithUserForm`은 /home·/trips 둘 다 받고 /trips로 옮겨 이후 케이스의 출발점을 유지한다. CORE-001 기대값은 /home. CORE-036(탭바)·CORE-037(동행) 추가, 배포 뒤 실행.

## 2026-11-16 (claude) — 추천 여행에 주변 축제·큐레이션 표시 (브랜치 `feat/recommend-curated-events`)

소유자 지시 "추천 여행에 curated feature 및 축제 등 정보 읽어서 보여주도록". 이전의 `/notice-plans`는
공개 plan 카드(제목·목적지·기간·출처)와 '내 여행으로 가져오기' 복사만 있었고 Map 정보는 읽지 않았다.
새 `GET /notice-plans/{id}/highlights`가 Map 공개 표면 두 개(`/v1/curations` bbox, `/v1/public/festivals/monthly`
시도·월)를 요청마다 읽어 기간 중 축제·행사(≤10)와 주변 큐레이션(≤8, plan에 있는 Feature 제외)을 plan 장소까지
거리 순으로 돌려준다. 구역 실패는 `unavailable`로 격리(200 유지). 웹은 카드 토글로 펼칠 때만 조회하고 구역당
3건 + '더 보기', 좌표 있는 항목은 '추가' → 여행·일자 선택 → 일자 끝 append(`source=feature`).
Map 변경 없음(두 경로 모두 vendored user 스냅샷 d8253e85에 있음). Map 계약 게이트(`test_kor_travel_map_contract.py`)에
`/v1/curations` 경로·query exact 핀·소비 필드 계약을 추가했다. live e2e는 새 영역 `recommend`(REC-001~003, pending deploy).

## 2026-11-17 — 예보 범위 밖 날짜 전용 안내(결정 3)

- 범위는 고정 일수가 아니라 받은 예보에서 낸다: Map 경로가 예보 창을 오늘부터 열고(카드는 날짜별로 잘라 써서 내용 불변, 상한은 Map 예보 범위 약 열흘), `forecast_horizon`이 `ok` 예보 부분의 마지막 대상 시각을 KST 날짜로 낸다. 그 뒤 날짜의 `no_data`에 `forecast_until`을 싣는다. 예보가 하나도 없으면(적재 전·직접 경로) null이라 기존 문구가 남는다.
- 웹: `forecast_until`보다 뒤 날짜는 '예보는 N일 앞(M월 D일)까지만 제공됩니다.'(N = forecast_until − KST 오늘), 새로고침 버튼 없음(`data-weather-reason=beyond_forecast`).
- 검증: 단위 `test_trip_weather_horizon`·`forecastHorizon`, 통합 `test_weather_via_map`(D+20 → forecast_until, forecast_from ≤ 오늘) 포함 weather 통합 69건 로컬 통과. live WX-003·WX-028·WX-045·share 문구 허용 갱신(배포 뒤).

## 2026-11-17 — 달 출몰도 astral, KASI 해·달 출몰 job·표 은퇴(0109)

- 소유자 승인(11-17): 월출·월몰도 응답 때 `astral`로 계산하고 KASI 출몰 job(`pinvi_trip_day_rise_sets`, `kasi_poi_rise_set_job`)과 저장 표를 은퇴한다. 두 표(`trip_day_rise_sets`·`trip_poi_rise_sets`)는 job이 유일한 채움이었고, 달까지 계산으로 옮기면 남는 읽는 곳이 없어 0109에서 함께 지웠다. `sync_trip_day_rise_sets`(GET 여행·POI 이동 때 쓰던 유지 쓰기)도 없앴다.
- astral `moonrise/moonset(tzinfo=KST)`은 UTC 날짜의 사건만 구해 KST 오전 9시 전 사건(예: 서울 2026-05-06 월몰 08:08)을 "그날 지지 않는다"로 놓친다 — `riseset`으로 UTC 사흘 사건을 모아 KST 날짜로 고른다.
- 검증: 운영 KASI 성공 행 표본 25건(읽기 전용)과 astral 값이 해·달 모두 ±1분. 단위 `test_sun_times`(KASI 대조·08시대 월몰·월몰 없는 날), 통합 rise_set·POI·관리자 POI·trip view, ETL 정의·목록 시험, live WX-040 달 단언 추가.
- 허용 목록: cache-target boundary 0109, runtime-role 0109 ACL 복구, deploy-node fresh head 0109, head 기대값 시험.

## 2026-11-17 — causal canary 시험 흔들림 원인과 결정적 판정

- `test_remote_bracket_obeys_global_deadline_and_releases_writer_lock`이 11-16 CI 통합 shard 2에서 세 번 실패했다(`assert not writer.done()` 두 번, `snapshot_started` 대기 TimeoutError 한 번). 원인은 실시간 창 두 개: 전체 예산 0.3초 안에 canary가 잠금을 잡고 원격 snapshot까지 가야 했고, writer가 20 ms 동안 끝나지 않는지를 봤다. 느린 러너에서는 deadline이 snapshot 전에 지나거나, snapshot 시작이 deadline 직전이라 20 ms 안에 잠금이 풀려 writer가 끝났다. 코드 결함이 아니라 시험의 시간 가정이다.
- 고침: writer가 **실제로 canary 잠금에 막혀 기다리는지**를 `pg_blocking_pids(writer_pid)`로 확인하고(상태 판정), 예산은 3초로 두되 60초 snapshot을 deadline에서 끊는지(경과 < 예산 + 1초)와 잠금 해제 뒤 writer 완료는 그대로 단언한다.
- 재현: WSL 16코어에 busy loop 32개 부하에서 옛 시험 4회 중 3회 실패, 새 시험 4회 모두 통과(부하 없이 5회 통과).

## 2026-11-17 — 내 위치 버튼 후속(소유자 승인: #755 미결 3건)

- 모바일 장소 정보 패널(#754)이 열리면 내 위치 버튼을 패널 위로 올린다: `useLiftAboveObstacle`가 같은 지도 경계의 `[data-map-location-avoid]`(TripDetail 모바일 패널 래퍼)를 ResizeObserver·MutationObserver로 따라가 `bottom`을 패널 위 끝+8px로 둔다.
- 탐색 지도(/map) 버튼을 1회 측위(`useUserLocation`)에서 `useMyLocationControl`/`MyLocationControl` 따라가기로 교체. 자동 센터링(T-325) 경로는 그대로, 동의 다이얼로그는 버튼 쪽 하나만.
- 탐색 지도 마커는 이름 라벨 없이 유지(변경 없음).
- 검증: vitest `useLiftAboveObstacle`, mocked e2e(패널 위로 올라감, /map 따라가기 — 끌기는 canvas grep), live CORE-046·047 추가.

## 2026-11-16 — 지도 마커·라벨·모바일 지도 동작(소유자 요청 1·2·4·8·9·10·16)

- 마커: 물방울 핀(27×40) → 흰 테두리 원(여행 22px·주변 feature 18px), 원 중심=좌표(`anchor:left` + 반지름 offset). 이름은 상자 없는 halo 글자, 옆에 일자 날씨 카드(`weather_by_feature_id`)에서 뽑은 날씨 아이콘(`lib/placeWeather.ts`, 새 조회 없음). 맞춤 여백의 핀 높이 48→21.
- 아이콘 고르기: PoiEditor의 `maki 아이콘` 텍스트 입력 → maki 아이콘 칩(36종, `lib/makiIcons.ts`). 저장 필드는 기존 `custom_marker_icon`(마이그레이션 없음). 목록 밖 지금 아이콘은 맨 앞 칩으로 보존.
- 내 위치: `useLocationFollow`(watchPosition, follow/tracking, `dragstart`로만 해제) + `MyLocationControl`(LBS 동의 확인). 여행 상세 지도에 켬. 탐색 지도의 기존 1회성 버튼은 그대로.
- 모바일: 상세 패널을 왼쪽 서랍(86vw·전체 높이) → 아래 시트(44svh, 펼치기). 목록 탭은 `focusRequest`로 같은 장소도 다시 가운데로.
- 이중 표시(#4) 원인: 모바일 마커 탭이 `setSelected`(팝업)와 상세 시트를 함께 열었다(ADR-056 주석은 "팝업 없이"). 시트가 열려 있으면 feature·geometry·POI 이름 팝업을 그리지 않는다(탐색·여행 지도).
- 검증: vitest(placeWeather·CirclePlaceMarker·PoiEditorIconPicker·useLocationFollow·tripMapViewFit), mocked e2e(trip-detail 새 5건, canvas 2건은 map-canvas grep에 추가), live CORE-040~045 추가(전체 live 카탈로그는 배포 뒤 소유자 실행).

## 2026-11-16 — 날씨 없음 옆 새로고침(소유자 요청 15)

- `POST /trips/{id}/days/{n}/weather/refresh`(body `poi_id` 선택). PinVi 쪽 캐시는 날씨 위치 해석(`weather_location_links`, TTL 7일)뿐이고 날씨 값은 Map Valkey 상태(Map Dagster 적재)라 상류 수집을 당기는 API가 없다. 그래서 새로고침은 그 장소의 위치 집합을 Map `/nearest`·`/locations?near=`로 즉시 다시 해석해 저장한다(해석 당시 적재 전이던 예보 격자가 7일간 빠지는 경우를 고친다). 직접 경로(플래그 off)는 stale 표시.
- 속도 제한: feature별 60초 쿨다운(행 `resolved_at` — worker·노드 공유, 방금 화면이 해석한 행도 쉰다), 요청당 30곳, Map 동시성 4, 사용자 일반 한도는 미들웨어. 구성원(읽기 권한)이면 누구나.
- 웹: 상태 문구 옆 버튼(날짜·장소 날씨), 갱신되면 trip 재조회, 쿨다운 초·지점 없음·연결 실패 안내.
- 검증: 통합 `test_trip_weather_refresh`, 단위 `test_weather_refresh`·`tripWeatherRefresh`, live WX-045(배포 뒤).

## 2026-11-16 — 일출·일몰 astral 즉시 계산, 일자 요일·공휴일 강조(소유자 요청 17·18)

- prod 실측(읽기 전용): `trip_poi_rise_sets` 8,966행이 전부 `pending_fetch`(채우는 job 없음 — `kasi_poi_rise_set_job`은 asset 0개), `trip_day_rise_sets`도 첫 ETL(20분 주기)까지 '준비 중'. 일출·일몰은 좌표·날짜로 결정적이라 응답을 만들 때 `astral` 3.2로 계산한다(`services/sun_times.py`, 분 반올림 — KASI 고시값과 서울·부산 하지·동지 분 단위 일치). 일자 = 일자 POI centroid(대표 라벨은 그대로), 장소 = 그 좌표, POI 단건 응답·텔레그램 일간 일출도 같은 계산. 달 출몰은 KASI 행이 같은 날짜로 성공했을 때만 싣는다. ETL·테이블은 그대로 두었다(정리는 소유자 결정).
- 공휴일 출처: Map·weather는 KASI 특일을 API로 내지 않는다(Map은 provider 등록뿐, weather 없음). PinVi `kasi_special_days_job`(data.go.kr 키, 매일 03:30)이 이미 `kasi_special_days`를 채우고 있어(prod 2026-03 ~ 2028-05, 11-13 갱신) 그대로 쓴다. 웹은 일자 목록·공유 머리글 날짜에 요일을 붙이고 토요일 파랑, 일요일·공휴일 빨강(`tripDayTone`).
- 장소 날씨 아래에 장소 일출·일몰 한 줄(`PoiRiseSetLine`).
- 검증: `test_sun_times`, 통합 `test_trip_day_rise_set`·`test_kasi_poi_rise_set`·`test_telegram_notifications` 기대값 갱신, 웹 `tripDayWeekdaySun`·domain `tripDateLabels`, live WX-040·TRIP-071(배포 뒤).

## 2026-11-16 — 일정 목록 장소·일자 행 정리(소유자 요청 11·12·13)

- 장소 편집기: 마커 색·아이콘·도착·출발·예산·실제 비용을 접는 항목(기본 접힘, 머리글 옆 현재 값 요약)으로 바꾸고 예산은 링크 아래로 옮겼다. 요약은 버튼 이름 밖에 둬 색 버튼('노랑' 등)과 접근 이름이 겹치지 않는다. 장소 행도 예산·실제 비용을 메모 아래 마지막 줄에 보인다.
- 파일: `TripAttachmentsDisclosure`가 버튼(파일 수 + `>`)과 펼침 영역을 나눠 준다. 일자는 날짜 편집 아이콘 바로 앞 버튼 → 날짜 아래 펼침, 장소는 마커 편집 버튼 바로 앞 → 행 아래 펼침. 일정 본문의 'N일차 파일' 섹션은 없앴다(파일 탭은 그대로).
- 일자 편집·삭제 버튼 44px → 28px(접근 이름 유지, WCAG 2.5.8 24px 이상).
- 검증: 단위 `tripListPanelLayout`, mocked e2e `trip-mutations`·`trip-detail`, live TRIP-070·POI-040·POI-041 추가(배포 뒤 통과), 기존 live POI-011·013·021·022·028 갱신.

## 2026-11-16 — 지도 레이어 패널 통합·여행 장소 반경 교통 정보·PC 바탕지도

- 소유자 요청: 교통 정보에서 공항·휴게소 제거, 남은 주유소·교통 돌발을 '경로'·'영역'(옛 '경로 표시'/'영역 표시')과
  같은 체크박스 줄로(`MapLayerControls`), 여행 지도의 주유소는 여행 장소 10 km·교통 돌발 20 km 안만.
- 반경 거르기는 서버다: 새 `GET /transport/markers-near`(docs/api/transport.md)가 Map 근처 검색(`lon`·`lat`·`radius_m`,
  Valkey GEOSEARCH — Map에 이미 있어 Map PR 불필요)을 2 km 안 장소 묶음마다 반경+2 km로 부르고, 대원 거리로
  다시 걸러 합친다. 반경은 서버 정책이다. 여행 지도는 지도 이동·핀 선택으로 다시 조회하지 않는다. 탐색 지도는
  viewport 그대로. API 계약의 `rest_area`·`airport`(상세 경로 포함)는 남겼다 — 화면만 뺐다.
- PC 바탕지도: vworld-map-web 1.0.3 handler가 `new URL('vworld://…').protocol = 'https:'`로 스킴을 바꾸는데 WHATWG
  URL은 비특수→특수 스킴 전환을 무시한다. Firefox(Safari도 표준)는 `vworld://`를 그대로 fetch해 "CORS request not
  http"로 타일 0건, Chromium은 비표준으로 바꿔 줘 가려졌다(live e2e는 Chromium뿐). 운영 Firefox 1440x900 실측:
  수정 전 api.vworld.kr 0건, 같은 스킴 처리를 넣으면 200 35건. `lib/vworldTileProtocol.ts`로 덮고, live e2e에
  opt-in `desktop-firefox` 프로젝트(`@firefox` — CORE-016)를 더했다. 정본 수정은 maplibre-vworld-react
  `packages/vworld-map-web/src/vworld.ts`(고친 판 vendor 후 이 파일을 지운다).
- live 카탈로그: NEAR-001/002/024/025/026/029/041 재작성(041은 blocked→scripted), NEAR-006·009 blocked,
  NEAR-036에 markers-near 검증. 배포 전이라 live는 배포 뒤 소유자 전체 실행에서 확인한다.

## 2026-11-16 — 로고·홈 → 개인 홈(/home)

- 원인: 앱 셸 워드마크와 '홈' 탭이 `/`(마케팅 랜딩, 로그인·시작하기 CTA)를 가리켰다. 로그인 사용자도 로그인 화면처럼 보이는 랜딩으로 갔다(prod `/` 200 + home-hero 확인).
- 변경: `GET /users/me/home`(services/user_home.py, 정의는 docs/api/users.md §9a) + web `/home`(PersonalHome). 로고·홈 탭 → `/home`, 랜딩 masthead는 `GET /auth/me` 200이면 로그인·시작하기 대신 '내 홈'(react-doctor `nextjs-no-client-side-redirect` 때문에 클라이언트 redirect는 쓰지 않는다 — 세션 쿠키가 API host 전용이라 서버 redirect도 불가). 익명 `/home`은 401 → `/login?next=%2Fhome`.
- 지역(시도)은 저장된 코드·주소·여행 지역 메모로만 판정한다(좌표 역지오코딩 없음 — 위치정보 경로와 호출 비용). 판정 못 한 장소는 지역에서 빠진다.
- live e2e CORE-032~035는 배포 뒤 실행(pending deploy).

## 2026-11-13 — 규칙 예외 없는 같은 origin의401 문서 복귀

c412의 인라인 ESLint 예외는 preserve-ignores 요구와 맞지 않아 후속 commit으로 제거한다. 표준 URL로 현재 origin·포트를 보존한 절대 로그인 주소를 만들고 기존 location.href 문서 reload와 safeLoginReturnTo 정리를 유지한다. config·ignore·규칙 예외 추가0이며 실제 전체 web lint 경고0, 경고1개 대조 old exit0→new exit1, 기존 인증·복귀 경로와 새 origin/포트 회귀를 확인했다. c412의 CI 성공·부적합 소스와9fdb Doctor 실패 이력은 별도 보존한다. Expo3patch/launcher·Common36/C11은 동일하며 최종 새 정확 CI와 원2 검토·이미지 runtime 수용은 대기다. 운영·native 실기기/EAS/store는 NOT_RUN이다.

이하 앞선 후보·실행 당시 기록:

## 2026-11-13 — web 경고0 gate와 Expo 패치 후보

원 B의9fdb 조건부 지적에 따라 web lint에 --max-warnings 0을 추가하고 설정 규칙·ignore는 유지한다. 실제 ESLint10.14.0의 경고1개/오류0개 대조는 old exit0→new exit1이다. 첫 정상 lint는401 로그인 복귀 경고1건으로 실패해 원문을 보존했다. 갱신 실패 뒤에는 인증된 JS 상태·캐시를 폐기해야 하므로 해당 href 한 줄에 근거 있는 규칙 예외만 두고 문서 reload 동작은 바꾸지 않았다. 새 정상 web 전체 lint와 기존 인증 복귀·갱신 회귀는 통과했다. Expo 패치cd6618a5의 실제 Expo Doctor20/20은 별도 보존한다. 최종 새 head의 원2 검토·전체 CI·이미지 runtime 수용은 대기이며 Common36/C11과 운영 미실행 상태는 유지한다.

이하 앞선 후보·실행 당시 기록:

## 2026-11-13 — Expo SDK 패치 CI 실패 후속 후보

9fdb의 Expo Doctor19/20·1FAIL 원문과 web/API/공통정책 성공을 보존한다. 공식 registry와 Expo58.0.25의 bundledNativeModules 기준으로 root/mobile Expo58.0.25·Dev Client58.0.20·Location58.0.22를 exact 적용하고 Dev Launcher58.0.20 전이만 함께 갱신한다. 제외·재시도로 실패를 성공화하지 않는다. lock의 그 외 항목과 Common36/C11/NativeWind5RC/Tailwind4·앱 코드는 동일하다. 새 정확 소스 검토와 cloud CI는 대기이며 native 실기기/EAS/store 및 운영은 NOT_RUN이다.

이하 앞선 후보·실행 당시 기록:

## 2026-11-13 — 실제 merged Common guard 연결 후보

Common PR51의 실제 merge36e4d285를 reusable uses/common-ref 양쪽에 고정하고 root anchor와 생산 Node Dockerfile 목록을 전달한다. web/mobile functional PR·main push 필터는 guard 파일과 Node/npm selector·설정 변경도 감지한다. 기존 step 순서나 needs/fail-fast는 바꾸지 않는다.
이하 b771은 초기 후보 작성 당시 기록이다. 최종 원2 검토·정확 cloud CI와 새 image의 non-root/cache/native runtime 수용은 별도 gate이며 운영 적용·native 실기기/EAS/store는 하지 않는다.

## 2026-11-13 — build/test Node/npm root anchor 후보

최신 main `b9dcf3c3` 기반 `agent/build-rules-pinvi-20261113`에서 Node22.23.1/npm12.0.1 선택을 root private anchor·engine-strict와 CLI 호출에 결박한다. lock은 root engines metadata만 변경하며 C11·NativeWind5RC/Tailwind4·앱 코드는 보존한다. fresh runtime의 `CMD npx next`도 ambient npm에 의존하지 않도록 global npm12.0.1 pin을 추가했다. 후보3은 CI-33의 `USER node`와 image 내부 Next/npm cache 소유권만 추가하며 실제 새 이미지의 non-root 시작·쓰기/읽기·native module 검증은 아직 NOT_RUN이다. Common 새 guard의 실제 ref/input 연결과 설치·build 검증은 대기 중이며 push/PR·운영 적용은 하지 않았다. CI 순서/needs/fail-fast 정비와 physical/EAS/store는 이 후보의 완료 범위가 아니다.

## 2026-11-12 — #621 weather markers 캐시·trip view weather 예산 1.5 s

- 11-11 재측정에서 trip view p95가 3.58 s였다. 시간의 대부분이 weather `/markers`였고, 같은 trip을 반복 조회해도 매번 다시 불렀다.
- 소유자 승인으로 두 가지를 넣었다.
  1. **markers 캐시**(`app/services/weather_markers_cache.py`)
     - 키는 정규화한 location 집합, TTL 90 s다. 성공만 담는다.
     - 메모리는 LRU로 묶는다(항목 512개·location 20,000개).
     - 같은 키의 동시 요청은 공유 조회 하나를 기다린다(single-flight).
     - 공유 조회는 호출자 deadline과 분리된 8 s 예산으로 끝까지 가서 캐시를 채운다.
     - 값은 공개 weather 필드뿐이다. 단위 테스트가 필드 목록을 고정한다.
     - 지표: `pinvi_api_weather_markers_cache_requests_total{outcome}`, `..._entries`.
  2. **trip view weather 예산** 10 s → `PINVI_TRIP_VIEW_WEATHER_BUDGET_SECONDS`=1.5.
     - 예산을 넘기면 weather만 `unavailable`이고 view의 나머지는 그대로 응답한다.
     - Map 경로에서 특보만 늦으면 특보 없이 Map 값으로 응답한다. 늦은 조회는 뒤에서 캐시를 채운다.
- 적대 리뷰를 반영했다.
  - 짧은 예산이 #703/#717 회로 집계를 무력화하지 않게, Map 값 조회와 특보 조회는 요청과 분리된 task로 끝까지 간다. 회로가 결과를 세고, view는 1.5 s만 기다린다.
  - 직접 경로(플래그 off)는 회로 집계가 긴 예산에 기대므로 10 s를 유지하고 캐시도 쓰지 않는다.
  - 관리자 진단은 캐시를 거치지 않는다.
  - 공유 조회는 요청 문맥을 물려받지 않는다. client별로 키를 나누고, 종료할 때 캐시를 비운다.
- 실패 먼저: 단위 12건, 통합 3건. 배포 뒤 같은 방식으로 재측정한다.

## 2026-11-12 — #733 장소 추가 직후 목록 행·#621 재측정

- **#733**: 2026-11-11 live e2e `trip-map.live.spec.ts:95` beforeAll 실패 3건(03:46·04:00·12:04 run)을 조사했다. 세 번 모두 POI는 DB에 저장됐다. UI만 15 s 안에 행을 그리지 못했다.
  - 원인: 행이 `GET /trips/{id}` 재조회 뒤에야 보인다. 이 재조회는 weather markers를 기다리고, `createLatestReload` 때문에 진행 중 조회 뒤에 한 번 더 읽는다.
  - API 재현(e2e 사용자, 4곳 ×2): POST 58~135 ms, 이어지는 GET 2.4~7.6 s(markers 2.3~7.5 s).
  - 수정: POST 응답으로 임시 행을 곧바로 끼운다(`lib/tripViewCreatedPoi.ts`). 뒤따르는 재조회가 서버 계산값으로 덮어쓴다. 확정 전에는 pending에 둬서, 먼저 출발한 조회 결과가 행을 지우지 않게 한다. 검색·지도 feature·수동 POI 생성 모두 적용된다.
  - 실패 먼저: vitest 5건과 mocked e2e 1건(재조회를 붙잡아 둔 채 5 s 안에 행 표시).
  - 실패 run 사이의 7.5~17 s 공백은 inbound 로그가 컨테이너 재생성(11-11 21:59Z)으로 사라져 끝까지 확정하지 못했다.
- **#621 재측정**(Weather #219~#223 배포 뒤): weather markers 5,093건 p95 4,478 ms. 생성 부하로 잰 trip view 30회는 p50 2,243 ms·p95 3,577 ms다. bulkhead 거부는 0이다. p95가 3 s를 넘어 열어 둔다. 가장 느린 의존성은 weather `/v1/weather/markers`다. PinVi markers 짧은 TTL 캐시와 view weather 예산 축소를 제안했다(이슈 코멘트).

## 2026-11-12 — 이미지 source provenance 동등성 수정

원 A의328 image OCI/ENV가 synthetic2ce였던 오류를 재현했다. 실제 HEAD 단일 output·예상PRhead 대조·실제 built inspect 비교·서로 다른 유효40hex negative control을 연결했다.6 contract/clean CI trigger4검사 PASS. 원 B obsolete vendor CI 경로는 이미 수정됐고5cb full required API CI도 SUCCESS다. SDK4·main476·C11은 보존하고 새 immutable input의 실제 CI와 원 A/B closure를 확인한다. [기록](reports/pinvi-image-provenance-20261112.json).

## 2026-11-12 — SDK styling guard 기대값 정렬

새 hosted 필수 Expo Doctor20/20은 통과했으나 styling guard의 이전Expo58.0.23 기대값이 type/macOS job을 막았다. 로컬 별도 guard 누락을 확인하고 SDK4 exact를 모두 명시 검사하도록 갱신했다. 수정 전 실패/수정 후 PASS를 보존했고 검사 완화·C11 변경·runtime source 변경은 없다. 새 hosted validation을 이어간다.

## 2026-11-12 — SDK4 latest patch·필수 진단·main 병합

SDK4 latest exact patch를 strict 설치하고 물리 Expo Doctor20/20·React Doctor0·type/lint/guard를 확인했다. main476의5파일을 먼저 병합해 기존 synthetic CI tree와 같음을 확인하고 SDK WIP를 복원했다. 깨끗한 CI 경로 회귀1FAIL/3PASS→4PASS이며 SDK 진단을 aggregate 필수로 연결했다. C11 bytes/원장·328 baseline/batch2는 보존한다. 새SDK exports/smoke 및 새main web 전체는 hosted CI 확인 대상이다. N150·운영 변경은 없다. [기록](reports/pinvi-expo-sdk-patches-20261112.json).

## 2026-11-12 — C11 실제 설치·모달·종료 경계 검증

C10 f3d4ddd8을 보존하고 소유권을 인계받았다. C11 사용7종297파일·3원장·lock·canonical 웹/모바일 검사를 통과했다. 기존521+새 경계6건=unit527·양쪽 타입/Doctor0·mobile lint0을 확인했다. 웹 lint는 기존 인증 경고1이다. 새 production 전체browser209PASS/0FAIL/기존flagSKIP4와 각 flag의 별도build canvas3PASS/restore2PASS를 완료했다. 이전 C9/C10 실패 기록·native fix4 승인 증거는 보존했다. 최종 소비자2리뷰·정확 HEAD CI·merge·부모 go 전에는 배포하지 않는다. [최신 보고서](reports/common-unification-20261111.md)를 따른다.

## 2026-11-11 — 공통 VirtualTable/Radix·NativeWind5RC·Expo58 통합 후보

2026-11-12 공개 UI 공통화 후속: Dialog/ConfirmDialog 자체 모달 엔진을 공통 Radix 어댑터로 이관하고 useModalDialog를 정리했다. 기존14행동cases와 추가회귀 유지, AppShell 더보기 common Popover6casesPASS. 새공통overlayProps/unstyled pack 대기 및 실제브라우저 initial-panel ShiftTab 회귀1건이 남는다. 과거전체493/1·203/6/4는 최종PASS가 아니며 새pack후전체재검증필수. 상세 docs/reports/common-unification-20261111.md.

2026-11-11 공통 이관 checkpoint: 지도 source9a의 core1.0.1/web1.0.3/RN1.0.1과 Lightning CSS1.33.0+nativecss.fix.3 동일 tgz 실제 설치·lock/원장 SHA512 일치. 웹/모바일 타입·lint 및 Doctor482/45files 진단0. Android/iOS/Web export와 SDK58 N150375/1280px 로그인·글꼴 스모크PASS. 웹 unit493PASS/1FAIL은 최종 common LoginForm 자동완성 수정 pack 대기. 최종 common 정책·clean ci/build/e2e·독립2리뷰 미완료이며 push/배포 대기. 후속 N150 production buildPASS/E2E203PASS6FAIL(긴 공통Dialog)4SKIP, 별도 실제 canvas3casesPASS. ESLint도 전이까지10.14.0 하나로 정리했다. 상세는 docs/reports/common-unification-20261111.md.

관리자 표를 common VirtualTable로 연결하고 Radix 프리미티브·LoginForm/RHF/Zod·인스턴스별 Zustand 상태·Pretendard를 실제 사용한다. 모바일은 사용자 추가 승인에 따라 NativeWind5RC1/engine3.1RC1/Tailwind4.3.5와 Expo58.0.23/RN0.88.1로 이동한다. 기존 보안/세션/위치 동의 순서와 사용자 화면 토큰을 유지한다.

검증 기준선은 웹 unit488PASS/공통overlay·DOM자동완성2FAIL, 앱 타입 오류는 Dialog overlay 전달 API3건, webpack 컴파일PASS 뒤 같은 타입 오류로 buildFAIL이다. 웹 lint는 기존 auth hard-navigation warning1건과 오류0, Doctor full gate0(문자열 검색 정적 오탐3줄은 명시 예외)이다. 모바일 Expo58 lint/타입/스타일/Doctor0를 통과했으며 Android/iOS export는 임시 Lightning CSS1.30.1로PASS, OTF4종 포함을 확인했다. 실기기 검증은 미실행이다.

최종 공통/GPL 포함 지도pack과 Lightning CSS1.33 원본 fix를 대기한다. 최신 compiler 실패의 최소 재현을 원본 전담에게 전달했다. [통합 보고서](reports/common-unification-20261111.md)·[모바일 보고서](reports/mobile-nativewind5-20261111.md)·[배포 계획](reports/common-unification-deploy-plan-20261111.md)에 상세 근거를 남긴다. push/PR/merge/배포는 하지 않았다.

## 2026-11-11 — #719 WS 중복 close·#721 call-log flush 재시도·context 분리

- #719: rate limit(4429) grace 중 클라이언트가 먼저 끊으면 그 사이 broadcast 전송이 `ClientDisconnected`(OSError)로 실패해 starlette가 소켓을 `DISCONNECTED`로 만들고, grace 끝의 `websocket.close()`가 `WebSocketDisconnected`("Cannot call "send" once a close message has been sent.")를 올렸다. `_close_websocket`을 멱등으로(application/client state가 `DISCONNECTED`면 생략, 전송 실패는 `WebSocketDisconnect`·`WebSocketDisconnected`만 잡는다), reject·4408 사유 payload도 끊긴 소켓엔 보내지 않는다. close metric은 서버 결정으로 한 번만 센다. 적대 리뷰 P1: 처리 중 응답 send가 끊긴 전송에서 실패하면 다음 `receive_json()`이 `WebSocketDisconnected`(RuntimeError)를 올려 `except WebSocketDisconnect`를 빠져나갔다 — 루프도 둘 다 잡아 `client_disconnect`로 기록한다.
- #721: flush가 2s timeout 한 번에 batch 전체를 버렸다. commit 전 실패는 backoff(0.5s) 뒤 1회 재시도(`pinvi_api_call_log_flush_retries_total`), commit 도중 실패는 서버가 이미 commit했을 수 있어 중복을 피하려고 재시도하지 않는다. 리뷰 반영: 재시도는 일시 오류(timeout·OSError·OperationalError·InterfaceError·연결 무효화)만, 종료 drain 중엔 재시도하지 않고(shutdown_timeout 3s 보호), commit 뒤 session 정리 실패는 persisted로 센다. 메모리는 capacity + batch_size 그대로다. 실패 로그에 `attempts`·`during_commit`·`elapsed_ms`. worker task를 빈 `contextvars.Context()`로 만들어 처음 submit한 요청의 path(`/admin/etl/summary`)·request_id를 물려받지 않게 했다.
- 실패 먼저: 실제 starlette `WebSocket` 위에서 prod 순서(RATE_LIMITED → 이탈 → broadcast 실패 → grace 끝 close)를 재현, outbox는 timeout 재시도·이중 실패 로그·commit timeout 비재시도·빈 context. OpenAPI 변경 없음. 배포 없음(6번째 회전에 탄다).

## 2026-11-11 — PinVi Admin 공통 UI·map 셸 정렬

최신 PinVi는 common LoginForm/AppMenu dev.9를 이미 소비한다. 관리자 의미 색상 매핑 누락을 보완하고 map 기준 rail·밀도·접힘·사용자/로그아웃 footer를 정리했다. 메뉴30개·권한·document navigation을 보존한다. 검증과 범위는 [실행 계획](execplan/pinvi-admin-common-map-shell.md)을 따른다. 원 trunk·기존 dirty worktree는 수정하지 않았다. 모바일 로그아웃44px finding을 수정하고 두 독립 재리뷰·Linux 검사·N150 최종 시나리오(키보드/반응형/로그아웃 오류 재시도)를 통과했다. 동기화 권한 실패와 테스트의 Next alert 충돌은 실행 계획에 남겼다.

## 2026-11-10 — Map ADR-121 user·admin 스펙 재vendor(d8253e85)

- Map #1480(ADR-121 장소 속성)이 user·admin 스펙에 `attribute` query(feature 목록·검색·in-bounds·nearby)·`attribute_codes`·상세 `attributes`·`/v1/place-attributes`·`/v1/admin/theme-attach-decisions`를 더했다. service 스펙은 바이트 그대로다.
- user·admin 스냅샷을 Map `d8253e85` 원본으로 교체하고 핀(user `_UPSTREAM_COMMIT`/`_SNAPSHOT_SHA256`, admin `_kor_travel_map_snapshot_pin.py`+이중 핀)과 M05 pair 계약(`generate_m05_pair_contract.py --write`)을 갱신했다. `_CLIENT_QUERY_PARAMETERS`에 `attribute`를 더했다(client는 아직 보내지 않는다). 런타임 코드 변경 없음 — 상세 ETag가 속성이 있으면 `"<rev>-<sha16>"`가 되지만 PinVi는 상세 ETag를 쓰지 않는다.

## 2026-11-09 — #621 잔여: 표면별 bulkhead·외부 호출 전 트랜잭션 해제·pool overflow

- #695가 outbox·rate limit·풀 metric을 이미 넣었다. main을 다시 대조하니 남은 구멍은 셋이었다. (1) Map client는 회로만 표면별(#702)이고 동시 호출 자리는 하나(16)라 느린 viewport·weather가 상세·trip view 자리까지 썼다. (2) 위치 동의(`/geo/reverse`·`/regions/*` device, 통합 검색 near-me)·내 POI 조회·`require_role` 뒤 읽기 트랜잭션을 연 채 geo·Map·Kakao·Map admin을 불러 요청 수만큼 풀을 묶었다. (3) Telegram은 상한이 없었다.
- 수정: Map bulkhead를 features 10·viewport 4·transport 2·weather 2(축제 4 그대로, 합계 22)로 나누고 settings·compose로 뺐다. geo·직접 weather 16→8, Telegram은 요청 경로만 worker 전체 4(알림 drain은 상한 밖 — 로컬 거부가 재시도를 태우지 않게). 거부 counter `pinvi_api_outbound_bulkhead_rejections_total`. `assert_location_consent`(→ `/features/nearby` dependency 포함)·내 POI 조회·`require_role` 뒤 `release_read_connection`. `PINVI_DATABASE_MAX_OVERFLOW` 기본 0→5.
- 적대 리뷰 2명: `/features/nearby` 누락(P1)·Telegram 로컬 거부가 drain 재시도 소진(P1)·합계 32·축제 이중 상한·metric 접두·compose 미매핑을 반영. 후속(Codex 영역): 레거시 `telegram_outbox` drain이 `FOR UPDATE` 잠금을 쥔 채 순차 전송 — lease 패턴으로 바꿀 것.
- 실패 먼저: 실제 queue pool(2/0) 통합 테스트에서 느린 geo·Map·Kakao 요청 6건이 기다리는 동안 풀 checkout 0·DB 전용 엔드포인트 즉시 200, unit에서 느린 표면이 features 자리를 못 가져감·Telegram 상한.
- edge: 웹·API 호스트 모두 ALPN h2(HTTP/2) — 6연결 큐잉은 원인 아님. HAProxy backend 상한·timeout은 소유자 확인. 배포 없음.

## 2026-11-07 — 통합 테스트 PG 비내구·tmpfs(n150 sda I/O)

- n150 디스크 flush 포화의 최상위 기록자가 test gate PG(fsync on)였다. 모든 testcontainers PostgresContainer를 `tests/integration/_disposable_pg.make_nondurable`로 감싸 fsync·synchronous_commit·full_page_writes off + 이미지 major에 맞는 데이터 VOLUME tmpfs(기본 2g, `PINVI_TEST_PG_TMPFS_SIZE`). unit 가드·서버 효과 검사.

## 2026-11-07 — #702·#699·#700·#686 잔여·WX-004 묶음

- #702: 운영 `app.api_call_log`(11-06) 실패는 stale keep-alive가 아니라 전부 전국 bbox(zoom 6~8) `in-bounds` 5초 `ReadTimeout`이었고 같은 요청을 3번 다시 보냈다. Map 직접 호출도 같은 질의가 유휴 1.3~4.0초(zoom 10은 0.04초) — Map 쪽 성능은 상류 보고. PinVi: 회로를 viewport·feature·transport로 나누고 weather는 자체 회로만, `ReadTimeout`·`ReadError` 재전송 중단, 멱등 GET의 `RemoteProtocolError`는 새 연결로 1회, keep-alive 3초, 실패·회로 열림 로그에 예외 클래스. 실제 소켓 테스트로 끊긴 keep-alive 재사용을 main에서 재현(red)했다.
- #699: `reload()`가 저장 전 출발한 진행 중 재조회에 합류해 낡은 view로 끝났다(`createLatestReload`로 끝난 뒤 한 번 더). 편집기 닫기는 부모가 이 장소일 때만.
- #700: 클릭한 마커의 inline z-index(1001+)가 형제 popup(z20)을 덮었다 — `.maplibregl-canvas-container { isolation: isolate }`.
- #686: NEAR-024는 fitBounds 전 maplibre 크기 미동기(cannot fit으로 기본 시점) — `syncMapSize`. NEAR-006(휴게소 cluster 미펼침)·CORE-025(핀 선택 전 재조회 경합)는 helper 보정. WX-004는 test.fail(#1440) 제거, D-3, 표본 없음만 skip.
- 적대 리뷰 2명(회복력·보안 / UI·정확성) 지적 반영: ReadError 재전송·4회 전송 가능성, 공개 marker 층 회로, WX-004 skip 범위, 제어 편집기 닫기, settle timeout 기록. 배포 없음.

## 2026-11-07 — 확정 takedown 증거 보존 기간(0107)

- 소유자 결정: 확정 takedown 첨부는 180일(`PINVI_MODERATION_EVIDENCE_RETENTION_DAYS`) 증거 보존, 그동안 업로더·여행 용량 제외, 지나면 자동 삭제 뒤 휴지통 여행 정상 정리. 실패 테스트 먼저(6a915089).
- `evidence_hold_started_at`을 takedown에서 설정·restore에서 해제. 정리 자격은 기간 경과 + 열린 신고(접수·검토·숨김·이의제기) 없음. hide만 된 첨부는 기한 없이 유지·계산. 0107은 nullable 열과 기존 takedown hold backfill.

## 2026-11-06 — #697 리뷰 잔여 7건 소유자 결정 반영(0106)

- 소유자가 #697에서 보고만 한 7건을 결정했다. 각 건은 실패 테스트를 먼저 커밋하고(n150 red) 고쳤다. migration 0106은 nullable 열 셋과 부분 index 하나라 forward-safe다.
- planner: session advisory lock으로 단일 실행(겹친 tick은 `skipped`), 60초 예산 뒤 남은 사용자는 `deferred`, `last_planned_at` 순환으로 뒤 사용자가 굶지 않는다. 중복 방지는 기존 발생키 그대로.
- drain: 사용자별 순번(window) 한 바퀴, 건별 오류 격리. 전송: 정책 확인 뒤 60초 lease(`claim_token`)를 commit해 Trip·User·대상 잠금을 풀고 Telegram을 부른 뒤 새 transaction에 같은 token일 때만 기록한다. 취소는 lease를 즉시 돌려준다.
- 보존: 대기 없는 알림은 30일(`PINVI_TELEGRAM_NOTIFICATION_RETENTION_DAYS`) 뒤 API worker가 1시간마다 본문을 같은 개수의 빈 문자열로, 스냅샷·전송 오류 상세를 지운다. 발생키·상태·시각·코드는 남는다.
- 특보: `since`·응답 범위·발표·동의·관측 시각을 초 단위 UTC instant로 맞춰 비교한다(KST 표기 응답도 통과).
- 브리프: 저장 시각 뒤에 켜면 당일 즉시 발송 — 유지, 테스트로 고정·카탈로그 NTF-019/029 메모.
- moderation hold: 장소·일자·여행 삭제와 휴지통 만료가 hold 파일을 지우지 않는다(일자 삭제가 hold를 풀던 줄도 제거). 복원 자리가 영구히 없으면 신고 restore가 hold만 푼다(영구 보존 누수 방지). 기존 `test_expired_parent_overrides_moderation_hold`는 결정에 따라 반대로 바꿨다.
- 카탈로그: NTF-031/032·ADM-044 manual 신규, 357건(306 scripted/28 manual/23 blocked). 배포 없음.

## 2026-11-06 — Codex 묶음(#681~#696) 적대 리뷰 보완·live 카탈로그 갱신·Map admin 핀 정정

- 18aba131..a7f1b730(13커밋)을 보안·데이터, 정확성·계약 두 독립 리뷰로 읽었다. Critical/High 없음. 검증된 Medium 3건·Low 2건을 failing-first 테스트로 고쳤다.
- 고침: 만료된 미시작 업로드 예약이 수동 GC 전까지 사용자 총량을 잠금, planner 한 사용자의 예상 밖 오류가 뒤 사용자 전체 예약을 매분 멈춤, 수동 일정 전송 대기 상한 없음(사용자당 3건, 429 `TELEGRAM_SEND_BACKLOG`), Map reconcile `receipt` 를 필수로 받음, 휴지통 30일 리터럴 중복.
- 남김(보고만): planner 직렬 처리·Dagster 120초 timeout 중첩, drain 사용자 공정성, 전송 중 Trip 잠금, 알림 본문 보존 기한, POI 삭제 시 moderation hold 해제(소유자 판단).
- Map admin OpenAPI: 바이트(0027b8e8…)는 Map main 70b86c52와 같고 #683 핀이 미머지 브랜치 커밋 0afad078이라 핀만 옮겼다. service·user 불변.
- live 카탈로그: NTF-018/019/020 scripted, NTF-027/028 신규 scripted, NTF-029/030 manual(예약 회차·실제 특보), SHR-032 scripted, TRIP-058 신규(30일 보존), TRIP-043 보존 안내. #623/#686 test.fail 은 원래 없었다. 354건(306 scripted/25 manual/23 blocked).

## 2026-11-06 — 원격 CI의 연결반환 구형 기대값 보완·push 서버 거절

- d95c2c6 원격integration3이직접resolve구형기대값2FAIL을포착했다. 새source에서같은실패를재현하고기존6검사를냉미스즉시반환·배경1회·독립45초·종료후slot회복·warm latest/forecast요청connection반환으로보완했다. 제품추가수정없음이다.
- 고정ed6de9d4db1cec78e990b98652886df9a8e7ff05 전체unit2192PASS/기존9SKIP·관련실제PG23PASS·540입력hash전후동일·전체Ruff/format528·mypy275다.
- 첫일반push는부모693과같은remote fatal error in commit_refs로거절됐고원격3a51833을확인했다. 로컬sourcecommit보존·강제push/reset/stash조작없음이다. 실제새head게시·두독립리뷰·CI성공은별도확인전완료로표시하지않는다.
- 운영/SSH/실제provider/Telegram접근은없으며main a5a2154원본을보존한다.

## 2026-11-06 — Hume cleanup P2 두 건 실패 우선 보완

- 부모가d95c2c6의Hume2P2를수용했다. 연결생성오류2종·단일batch단위3FAIL과실제PGbacklog1FAIL을먼저확보했다. 예상DB연결OSError를다음주기에서복구하고,tx1000행·SKIPLOCKED를유지하며전체주기5초예산안fullbatch를추가drain한다.
- 취소중driverclose오류가취소를덮는중간제품1FAIL도추가보완했다. task.cancelling으로외부취소를전파하며정상주기deadline뒤에는다음tick으로복귀한다. 예상오류의자격/DSN문자열을로그에복사하지않는다.
- 수정 dbdac3d9d994f26a3e7c94d266fad8863906bc0f에서전체unit2192PASS/기존9SKIP(92.73초),관련unit63·실제소유PG17(23.12초),540입력hash전후동일·Ruff/format528·mypy275·OpenAPI동일이다. PG는한주기[1000,1000,501]개별COMMIT과locked만료1/유효1보존을확인했다.
- 정확source증거를갱신하며이전PG198/#6589는이전구성요소증거로구분한다. 새SHA에서Hubble/Hume두독립전문리뷰와원격CI를다시확인해야한다. 이전승인재사용·자체승인/ready/merge는없다.
- a5a2154원본8파일·journal양쪽·봉인migration·보호stash를보존했다. 운영/SSH/실제provider/Telegram접근은없다.

## 2026-11-06 — #616·#621 WSL 잔여 완주·a5a2154 보존 통합

- 사용자 후속대로 서비스/라우트/독립CLI까지 같은DraftPR695에서 완성했다. 직접resolve는cache-only요청·별도session/Context·동시2/대기128·feature single-flight·음성30초·read45초와좌표/Map/삭제/commit경합fence를쓴다. plainHTTP/stream오류·취소·종료drain과카드4초/Admin10초예산·느린5xx재시도제한·실전송기준pool판정도연결했다.
- main a5a215470adf47b31ea7fe25e3a9431337e4e4a9(#658·#692)를8a259b4로통합했다. 원본8파일은byte동일이며이파일의충돌도양쪽기록을보존했다. 기존source/body경계와봉인migration·보호stash는불변이다.
- 최종고정 dcddeff0213e9e5e5de615b672978d984b095c93 전체APIunit2187PASS/기존9SKIP(93.18초)·540입력sourcehash전후일치, 관련실제PG/API198(131.67초)·들어온#658소유PG잠금9(58.31초)·mypy275·Ruff/format528·Bash/diff가통과했다. 카탈로그349/자동299정합·공개OpenAPI는a5a2154와byte동일이다.
- 최초통합unit1FAIL은새weathercachewriter정적목록누락으로잡혔고 UUID축없는동일캐시표경로만명시후전체재실행했다. 새로운실패우선재현과초기fixture가정오류는증거JSON에서구분했다. 운영성공으로바꿔기록하지않는다.
- #643최신본문·최근3댓글을새로확인했고 #616/#621관련범위를PR695한묶음으로유지한다. #650/Map1440/1450운영체크와frontend618/623/686소유변경은가져오지않았다.
- 증거 docs/reviews/pinvi-616-621-wsl-resilience.json 및 source.sha256. 운영flag·edgeHTTP2·실제운영latency/worker판단은Claude담당이다. 운영/SSH/실제provider/Telegram접근·자체승인/ready/merge는없다. Closes616/Refs621/Refs643·Draft로메인최종두전문적대리뷰와정확headCI게이트에인계한다.

## 2026-11-06 — #658 cleanup 경합 독립 구현·draft 인계

**작업**: 별도 WSL worktree에서 소유 PG18 backend SIGSTOP으로 psql kill/wait 뒤 서버 lock 잔류와 조기 cleanup 반환을 1실패로 재현했다.
**변경**: fence owner의 bounded 읽기 전용 관측으로 본인 backend와 정확 advisory lock 소멸을 확인한다. DB identity 재검증·정상0→미확인3·기존 실패/signal 상태·자격 출력 억제를 유지한다.
**결정**: 다른 server 세션 terminate/ACL/schema/fence 복구를 추가하지 않는다. guard 조기 정의 결함도 별도 1실패를 먼저 확인해 정의 이동·생성 실패 전파로 보완했다.
**검증**: 최종 PG18 통합18/단위12·Bash/Ruff/format 통과, ShellCheck는 원본과 같은7진단·신규0. 명령·source 지문·한계는 `docs/execplan/issue-658-hotswap-lock-release.md`.
**다음**: draft PR694의 정확 최신 SHA를 메인의 별도 전문적 적대 리뷰2인과 CI 확인에 인계한다. ready/merge·새 main 통합은 하지 않는다. 운영/SSH/prod/Telegram 접근, 봉인 migration 변경, 타 작업자 변경 되돌리기, 보호 stash pop은 없었다.

## 2026-11-06 — #616·#621 WSL 증거 인계

- 최종고정f99e9b3의 전체unit2084PASS/기존9SKIP(104.59초)·sourcehash전후동일·mypy274·Ruff/format519와 제품674602e 관련실제PG/API134PASS를 확인했다. 실제3provider HTTP·공개503계약7PASS는 앞선134중3건과중복이며 임의합산하지않는다.
- 포화/timeout/취소·회복·배치DB기록·한왕복counter·SKIPLOCKED청소·pool대기를 WSL소유fixture로검증했다. 기본pool로교체한negative는1FAIL로관측누락을잡았다. 공개오류초기4FAIL은새검사의잘못된envelope가정이며제품실패증거로계산하지않는다.
- docs/reviews/pinvi-616-621-wsl-resilience.json에명령별sourcehash·증거·한계를남긴다. 직접resolve 서비스재설계와services/routes의plainhttpx OAuth·Telegram 전환·edge/운영flag/worker는잔여다.
- DraftPR695·Closes616/Refs621로메인최종두전문적대리뷰·ready·merge에인계한다. 자체승인/ready/merge·새main통합·운영/SSH/실제provider/Telegram접근은하지않았다.

## 2026-11-06 — #616·#621 WSL 복원력 구현 중간 저장

- Draft PR695에서 세 구현 작업자가 envelope·rate limit·provider를 병행했고 주 작업자가 logging·pool·lifecycle을 연결했다. 최종 전문 리뷰/승인으로 간주하지 않는다.
- 필수키·타입·상태와 signed receipt/증명 exact 검사를 보존하면서 outer additive를 허용했다. rate limit은한 statement·독립청소, 관측은 bounded배치·실패/취소·안전한오류, provider는즉시포화·120초회로·늦은결과격리, pool은명시한도·실제 acquisition대기를 연결했다.
- WSL전체단위2084PASS/기존9SKIP·mypy274·Ruff/format518, 실제소유PG/HTTP로깅·pool7와3provider실HTTP/PG3PASS. 확장공개API계약검사는진행중이다.
- app/db/session.py는core pool구현을실제engine에연결하는최소배선만수정했다. 0105이하/보호stash/다른작업자/frontend는불변이다. 운영·SSH·실제provider·Telegram접근은없다.
- 직접weatherresolve 배경화·느린5xx재시도와edge/운영flag/worker는#621잔여다. #621자동종료없이메인최종두리뷰·ready·merge에인계한다.

## 2026-11-06 — #616·#621 WSL 복원력 묶음 착수

- 사용자 지정 ff5c2386 기준 전용 worktree에서 최신 두 이슈 본문·댓글과 지침을 확인했다. 실행계획은 docs/execplan/issues-616-621-outbound-resilience.md다.
- tracker 시작 시각은 이미 request.extensions로 옮겨져 있어 재구현하지 않는다. inline DB 로깅·실패 누락, rate limit 왕복/청소, provider 포화/회로, pool 관측을 재분류 후 구현한다.
- 계획 commit·push·Draft PR을 구현보다 먼저 만든다. 운영·SSH·실제 provider·Telegram 접근은 없으며 #621 운영 범위는 Claude Code 소유다. 최종 두 전문 리뷰·ready·merge는 메인에 인계한다.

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

## 2026-11-04 (claude) — 보안 회귀 #671(공유 토큰 return-to 누출)·#672(로그아웃 뒤 세션 잔존)

- #671: 공유 화면의 로그인 링크 4곳(마스트헤드·오류 화면·공유 편집·댓글)이 `next=/shared/{tripId}/{token}`을 실어
  Next.js prefetch·접근 로그·OAuth `return_to_path`로 토큰이 퍼졌다. 이제 `next=/shared/{tripId}`만 싣고(`prefetch={false}`),
  공유 화면이 같은 탭 sessionStorage에 토큰을 두어 새 경유지 `app/shared/[tripId]/page.tsx`가 로그인 뒤 되찾는다(새 탭이면 안내).
  `safeLoginReturnTo`·세션 만료 `redirectToLogin`·서버 OAuth `return_to`가 공유·저장소 토큰과 비밀 query를 지우고,
  로그 가리기(#620)가 웹 공유 경로와 그 `%2F` 인코딩(`next=`)까지 덮는다.
- #672: 로그아웃은 refresh session만 폐기해 stateless access JWT가 만료(10분)까지 살아 있었다 — 관리자 로그인 거절 흐름의
  `/auth/me`가 cookie 삭제 반영 전 200. 로그아웃(웹·모바일)이 사용자의 `access_token_version`을 올려(관리자 세션 폐기와 같은
  장치) 같은 access JWT가 즉시 401이 된다. ADM-002 spec은 logout 요청이 아니라 응답을 기다린다.

## 2026-11-04 (claude) — #643 수정 묶음(#654~#662) 리뷰 보완·live e2e 카탈로그 갱신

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

- Codex 가 머지한 #654~#662 를 두 독립 적대 리뷰(보안·권한·데이터 / 정확성·UX·계약)로 다시 보고, 직접 확인한 지적만
  한 PR 로 고쳤다. 여행 PATCH 는 잠금 뒤 휴지통 재확인·기간 이동으로 생기는 일자 날짜 중복 422·한국어 날짜 안내,
  휴지통 목록은 bucket 무관, POI 생성·수정·정렬은 잠금 뒤 여행 삭제 재확인, Map admin 경로 id 는 한 세그먼트로 고정,
  OAuth return_to 는 저장 컬럼(255자)과 점 세그먼트를 거부한다. 웹은 편집 다이얼로그 날짜 필드 검증, 공유 편집의
  바뀐 필드만 전송, 지난 만료일 안내, 일자 메모 2,000자, admin 제안 승인의 저장 명령 입력 동기화.
- 소유자 결정 반영: 비관리자 admin API 404 유지, 휴지통 복원 유지(D8 변경), transport 레이어 유지, 자격 증명 비기록.
- live e2e: TRIP-043 을 삭제 → 휴지통 → 복원(초안·장소 보존)으로 바꾸고, 수정된 #624/#644/#648/#649/#650/#651/#652/#663
  의 test.fail 을 해제, SHR-005/006/024/033 을 고쳐진 동작으로 갱신. INDEX.md 재생성, runbook 이슈 표 갱신.
- 고치지 않은 지적(이유): 삭제 부모 첨부의 객체 GC 부재(직접 첨부 삭제와 같은 기존 경로 — 별도 작업),
  동행 쿼터가 복원을 막는 정책(쿼터 불변식 유지), 복원 시 이전 상태 대신 초안(소유자 결정), Kakao·Naver 순차 보강(성능).
- 운영 배포·live 실행은 하지 않았다(소유자가 배포 뒤 최종 실행).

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

## 2026-11-04 — #635 geometry HTTP 계약 연결

- 수정 전 API6개·웹6개 회귀 실패를 확인했다. geometry와 truncated가 제거되던 투영을 보완하고 include_geometry를 opt-in 전달한다.
- route/area의 nullable coord는 그대로 유지하고 네 도형·다각형 내부 구멍을 보존한다. Zod는 유한 WGS84 좌표·선 길이·닫힌 ring을 검사하며 잘못된 도형은 예외 누출 없이 거부한다.
- 낮은 zoom의 geometry 요청은 상류 I/O 전에 422다. 관련 API104개·웹14개와 schema/api-client 타입 검사를 통과했다.
- 검토·병합된 Map dd0238c의 3 OpenAPI와 provenance를 동기화했다. service/user bytes는 불변이고 admin은 검토된 이벤트 payload 필드만 추가됨을 대조했다. M05 envelope/조건부 키를 유지하며 생성물을 재생성했다.
- 지도 레이어·선택·토글·오래된 응답 경계와 새 카탈로그 정합을 이어간다. 운영 접근·배포·테스트 없음.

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

## 2026-11-04 — 날씨 기반 병합·출처 버전 지문 대조 완료

- Map #1446의 두 독립 리뷰·전체 CI가 통과해 a69d188로 일반 병합했다. 실제 연결 UI에서 실행한 c71df84 제품 객체가 해당 병합본과 같은 것을 대조했다.
- Map admin/service/user OpenAPI bytes가 이전 vendor와 모두 같음을 확인하고 서비스 provenance 및 테스트·예제의 release revision만 실제 병합본으로 갱신했다. capability generation·16개 pair digest와 과거 source/receipt 선언은 보존했다.
- 관련 계약 274개 통과·운영 opt-in 1개 생략, 독립 설치 wheel과 network none Docker의 실제 포함 JSON·지문·release revision 검증을 통과했다. API 이미지 검증의 고정 artifact 지문도 새 provenance와 맞췄다.
- 제품 로직은 앞서 전체 backend 2,728개·web 280개·실제 연결 UI 8항목을 통과한 것과 같다. 최종 SHA 두 리뷰와 CI 후 소비자 #661을 병합한다. 운영 접속·배포·검증은 수행하지 않았다.

## 2026-11-04 — #642·Map #1440 실제 날씨 연결 검증

- WSL에서 전체 backend 2,728개 통과·12개 조건부 생략, Ruff·481파일 포맷·엄격 mypy 256파일, 전체 workspace typecheck와 web 280개를 통과했다. 초기 web fixture 키의 인덱스 타입 오류를 실제 실패 후 한정된 키 타입으로 수정했다.
- 실제 Map·Pinvi 앱 생명주기와 인증, 일회용 PostGIS·Valkey·Chromium으로 8항목을 검증했다. weather export는 fixture 적재이며 서비스 HTTP mock·dependency override는 사용하지 않았다.
- 과거 날짜만 있는 여행의 5일 전 요약 4개, 여행/익명 공유의 카드 범위 경고, fresh 현재기온+원천 지연 예보의 Feature API, 정상 새 세대에서 경고 해제와 과거 값 보존을 확인했다. 구버전 source 캐시에는 빈 위치만 넣고 시작했다. 안전한 제품 객체 지문과 범위는 docs/reviews/pinvi-642-weather-local-live.json에 기록했다.
- 두 독립 리뷰어는 제품 HEAD 0791355에 추가 P0/P1/P2가 없다고 판정했다. 원격 CI의 web build/e2e/Docker 실패도 같은 테스트 키 타입 오류임을 대조했다. 전체 backend 실행 중에는 HEAD를 유지했고 종료 후 이 보완을 커밋한다.
- Map 기반 PR의 최종 CI/병합 후 실제 merge revision과 서비스 provenance·pair pin을 대조하고, 최종 SHA 리뷰·CI 뒤 소비자를 병합한다. 테스트 서버와 소유 fixture 컨테이너는 종료했다. 운영 접속·배포·검증은 하지 않았다.

## 2026-11-04 — #642·Map #1440 날씨 품질 묶음 소비자 착수

- Geo PR #622의 WSL·CI·두 독립 리뷰와 병합으로 #650을 완료했다. 다음 날씨 묶음에서 Map 초안 #1446은 가까운 빈 요약 후보가 유효한 과거 요약을 가리는 경로를 보완하며 검증 중이다.
- Pinvi는 선택된 사실의 상류 freshness를 카드까지 보존하고 여행·공유·장소 표시에서 오래된 정보를 알린다. 과거 대상 날짜, 위치 roster, 위치 캐시의 stale와 수집 freshness를 혼동하지 않는다.
- 기존 Map 위치 선택 캐시의 재해석과 날짜·provider 간 격리를 검증한다. 초안을 먼저 만들고 수시 원격 커밋, 두 독립 적대적 리뷰, WSL·CI 후 Map 기반 변경부터 순서대로 병합한다.
- 사용자 지시에 따라 운영 접속·배포·검증은 하지 않으며 최종 운영 검증은 Claude Code에게 남긴다.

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

## 2026-11-02 (claude) — prod live e2e(봉화·영주·안동 3박4일)와 결함 수정 #611–#615

소유자 요청: 운영 웹에서 실제 계정(test 사용자)으로 trip을 만들고 날씨·일출·POI 상세·동선을 화면으로 검증. N150 Playwright(Chromium)로
로그인→trip 생성(11/05–11/08)→POI 4곳(영월 고씨굴·영주 소수서원·안동 도산서원·안동하회마을)→동선 최적화→일자별 패널→상세 모달→모바일.

- **확인된 정상**: 일출·일몰(일자 ETL 20분 주기 채움)이 NOAA 계산과 ±1분 — 11/05 고씨굴 06:54/17:25 … 11/08 하회마을 06:56/17:23.
  동선 최적화(2-opt, 일자 내)는 하회→도산→소수→고씨굴 89.1km(기존 148.6km, 40% 단축) — 순서는 타당, 방향(출발지)은 지정 수단이 없다.
- **고친 결함**(모두 failing-first + 적대 리뷰 + CI 후 머지):
  - #611 Map batch item `feature_uuid`·weather resolve `alert_scope_unverified`(additive)를 정확-집합 검사가 거부 → 모든 POI `unverified`·날씨 `unavailable`.
  - #612 웹이 401에서 곧바로 /login — access 10분이라 로그인 10분 뒤 튕김. cookie 갱신 single-flight(탭 간 Web Locks) + 1회 재시도.
  - #613 trip 지도 첫 화면 핀 0개(vworld-map-web ClusterLayer가 지나간 `load`를 기다림 → upstream #29로 재vendor), 교통 패널이
    검색창을 덮음, maplibre worker URL이 webpack에서 `file://`로 굳어 "Worker failed to load"(정적 복사 + `setWorkerUrl`).
  - #614 검색·상세가 카테고리 코드(`02010100`)를 그대로 보임 → `category_label`, geo v2 주소 결과 0건(중첩 셰입), 2글자 검색 16초
    (geo 504 × 3회 재시도·순차) → 동시·1회·3초, 상세 카드가 `phones[]`·`facility_info`·`legal`을 못 읽음.
  - #615 장소 검색 지역 편향(여행 범위→지도 화면, 순서만), 장소 없는 날의 일출 안내 문구.
- **운영·데이터(코드 아님)**: VWorld 키 만료로 바탕지도 공백(당일 교체됨), weather 직접 경로 resolve 12–16초(예산 10초) — Map REST 경로
  전환 예정, Map 검색 순위·주차장 이름·하회마을 국가유산 누락·별칭 부재는 Map 쪽 작업으로 넘겼다. 남은 envelope 정확-집합 검사 3곳은 #616.
- **검증 함정**: N150 Playwright로 운영을 칠 때 테스트 계정 비밀번호는 root 0600 파일에서 원격 스크립트 안에서만 읽어 env로 넘겼다(로그·
  스크린샷 무노출). refresh token은 갱신마다 회전되므로 Playwright storageState를 단계 사이에 재사용하면 세션이 끊긴다 — 매 단계 로그인.

## 2026-10-28 (claude) — API Python 의존성을 uv.lock에서만 설치 (브랜치 `ci/uv-locked`)

소유자 요청: CI가 매번 `pip install -e ".[dev]"`로 의존성을 새로 풀어 upstream 릴리스 하나로 코드 변경 없이 빨개진다
(10-27 pytest 9.1.1→9.2.0, #609). CI(그리고 같이 떠 있던 이미지·로컬 문서)를 `uv.lock` 그대로 설치하게 바꿨다.

- **목록**: Python 설치 지점은 `api.yml` 두 job(lint-typecheck-test·integration-test 4 shard), `apps/api/Dockerfile`,
  `etl.yml` sanity, `apps/etl/Dockerfile`, 로컬 문서(README·SKILL·dev-environment·runbooks/local-dev·runbooks/etl)다.
  ETL은 09-29에 이미 `uv export --locked` 경로로 닫혀 있어 그대로 두었다(이미지와 같은 경로를 일부러 택한 설계). 두 lock 모두 dev extra를 담는다.
- **CI**: `astral-sh/setup-uv@v10.3.2`(uv 0.11.21; 떠 있는 major 태그 `v10`은 없다) + `uv sync --locked --extra dev`, uv 캐시는 `apps/api/uv.lock`로 키. pip 캐시 제거.
  venv에 pip가 없으므로 wheel 검증 단계는 `uv build --wheel` + lock 런타임 목록(dev 제외)만 든 검증 venv로 바꿨다.
- **이미지**: ETL과 같은 형태 — 다이제스트 고정 uv 이미지에서 `uv export --locked --no-dev` → `pip==26.2.1` →
  `pip install --no-deps --build-constraint` → 소스 복사 뒤 `-e .` → `pip check`. 새 `apps/api/build-constraints.txt`가 hatchling 계열을 고정한다.
  이미지 인터페이스(system python, `/app`, console script, CMD·HEALTHCHECK)는 같고 uv는 이미지에 남지 않는다.
- **lock 갱신**: lock이 운영 이미지보다 뒤처져 있었다(배포 컨테이너 fastapi 0.162·pydantic 2.14 ↔ lock 0.141·2.13). 그대로 두면 다음 rebuild가
  운영을 내린다. 그래서 이 PR에서 `apps/api/uv.lock`을 `uv lock --upgrade`했다 — 결과는 배포 컨테이너 `pip freeze`와 boto3/botocore patch 하나만 다르다.
- **정기 갱신**: `uv-lock-refresh.yml`(매주 월 06:41 KST + 수동)이 두 lock을 `uv lock --upgrade`하고 ETL Dagster 계열은 현재 버전에 붙잡아
  `deps/uv-lock-refresh` 브랜치를 민다. Actions는 이 저장소에서 PR을 만들 수 없어 PR은 사람이 연다(그래야 CI도 돈다). n150 모의 실행에서 Dagster 고정 확인.
- **결박**: `tests/unit/test_api_dependency_lock.py`(6건) — 이미지 lock 설치·`--no-deps`/build constraint·CI `uv sync --locked` 두 곳·
  uv 버전 단일(API pyproject `required-version`, Dockerfile, api.yml, 갱신 workflow — 갱신 workflow는 api.yml 트리거·aggregate 게이트에 추가).
- **남긴 것**: CI의 `uv sync`가 editable 프로젝트·git 의존성을 빌드하는 hatchling은 고정하지 않았다(이미지·wheel 검증은 `build-constraints.txt`로 고정).
  고정하려면 `[tool.uv] build-constraint-dependencies`인데 lock manifest가 바뀌므로 별도 작업으로 둔다.
- **검증(N150)**: lock `--locked` 신선(api·etl). 테스트 수집 unit 1818→1824(+6 신규)·integration 763→763. 잠긴 환경에서 ruff·format·`mypy --strict` 254 files,
  unit 1814 PASS/9 SKIP·1 FAIL — 그 1건은 호스트에 `pg_dump`가 없는 환경 실패(main floating 환경에서도 같음). 이미지 빌드 후 `pip freeze` = lock export(win32 전용 colorama 제외).

## 2026-10-27 (claude) — Common 최신 main 채택: Python `c289b462`·UI dev.9 (브랜치 `chore/common-latest-pinvi`, PR #606)

소유자 요청 "common 최신코드로 업데이트하고 변경점 반영". API(`[http]`)·ETL(`[dagster]`)의 Common Git 핀을 각각 `1f8e339c`·`73e3ff8b`에서
main `c289b4624c8640eb918cc915803e72ae754e58fb`로 맞췄다. 두 `uv.lock`은 uv 0.11.21 `uv lock --upgrade-package kor-travel-common`으로
그 package의 source 두 줄씩만 바뀌었다(기존 lock은 `uv lock --locked` 신선). Web `@kor-travel/ui`는 dev.6에서 정규 dev.9 tarball로 바꿨다.

- **변경점 대조**: Common `packages/py` 31커밋(ETL 기준 35)과 UI dev.6→dev.9를 PinVi 사용처에 대조했다. 쓰는 API는 시그니처·동작이 같아 앱 코드 변경이 없다.
  multi-job 재시도 센서 등 opt-in 기능은 별도 운영 전환이 필요해 채택하지 않았다 — [채택 판단](runbooks/common-dagster.md#common-최신-main-채택-2026-10-27).
- **UI 무결성**: N150(Node 22.22.2·npm 11.19.1)에서 Common `docs.yml` 절차(`npm ci` → `npm pack --workspace packages/ui`)로 `aa232ad`의 dev.9를
  27파일·SHA256 `b738d882…`(Common T-217 기록값)로, 대조군 `e2855980`의 dev.6을 기존 vendored SHA256 `e4945d01…`로 재현했다.
  새 파일명으로 들여오고 npm 12.0.1 `npm install --package-lock-only`로 lock을 갱신했다(패턴 F 회피). lock integrity는 파일 SHA-512와 같고
  `check-lockfile-integrity` 1220/1220이다. lock diff는 `@kor-travel/ui` 항목과 중첩 `lucide-react` 1.41.0(dev.7부터 runtime dependency)뿐이다.
  쓰지 않는 dev.4·5·6 tarball은 지우고 SHA256을 [PROVENANCE](../apps/web/vendor/kor-travel-common-PROVENANCE.md)에 남겼다.
- **로그인**: dev.9 `LoginForm`은 SSR·hydration 전 입력·제출을 native `disabled`로 둔다. `/admin/login`이 그대로 받고, Playwright `fill`·`click`이
  enabled를 기다리므로 e2e·단위 테스트는 바꾸지 않았다.
- **검증(N150 CI-parity, 후보 `af8d16eb`)**: ETL은 uv.lock export 설치·`pip check`·ruff·pytest 77 PASS(설치 Common `c289b462` 확인).
  API는 ruff·format·`mypy --strict` 254 files·통합 748 PASS/15 SKIP(python:3.12 컨테이너에 PG 클라이언트가 없어 restore-hotswap 12건은 SKIP — GitHub가 대신 실행).
  Web은 lockfile 1220/1220·vendor 5개 SHA-512 대조·lint 오류 0·typecheck·Vitest 186/137/23·build, Playwright e2e 171 PASS/3 SKIP(admin 로그인 2건 포함).
  배포·핀 회전은 하지 않는다. 최종 head의 CI는 PR #606이 정본이다.
- **CI 환경(본 PR과 무관한 선행 장애)**: GitHub `ubuntu-latest`가 10-27부터 ubuntu-26.04로 풀려 `integration-test (3)`의 restore-hotswap 7건(184 PASS)이
  `unrecognized configuration parameter "transaction_timeout"`로 실패했고 재실행도 같았다(PostgreSQL 18 클라이언트 `pg_restore` → PG16 서버).
  10-25 main은 24.04에서 통과했다. `api.yml`의 `integration-test`만 `ubuntu-24.04`로 고정했다([패턴 G](agent-failure-patterns.md#10-패턴-g--ci-runner-이미지-교체로-postgresql-클라이언트-major가-서버보다-앞섬)).
  운영 API 이미지(Debian 13)의 `pg_restore`도 17.11이고 공용 PG는 16.9다. PG17+ `pg_restore`는 그 SET을 항상 쓰므로(PG 소스 확인, 독립 리뷰)
  운영 restore-hotswap·restore-db도 같은 줄에서 실패할 것으로 본다 — P1 후속 T-382로 올리고 backup-restore 런북 머리에 경고를 달았다.
  이 PR은 운영 스크립트를 바꾸지 않는다. 16 클라이언트로 내리는 해법은 운영 스냅샷(archive 1.16)을 못 읽어 쓸 수 없다.
- **독립 적대 리뷰**: dev.9를 별도 clone에서 다시 pack해 vendor bytes·27파일·lock SHA-512 일치, Python 사용 API 불변, 로그인 e2e 영향 없음을 확인했다.
  지적(T-382 과소 서술·PROVENANCE의 무결성 검사 서술·고지 출처 누락)은 문서로 반영했다.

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

Map이 가격 추이 `limit`을 페이지 전체 행 수(유종 합계, 기본 200·최대 1000)로 바꿨고 #599가 그 계약을 vendor했다. PinVi는 `since`만
보내고 받은 뒤 `product_key`로 걸렀기 때문에, 유종이 여럿인 주유소에서 `days=90` + `product_key`면 200행 상한이 그 유종 추이를
약 40일로 잘랐다.

- `services/transport_layers.py`: `PRODUCT_CODE_BY_KEY`(Map `OPINET_PRODUCT_KEY_MAP`의 역)로 아는 `product_key`를 Map `product_code`로
  보내 서버에서 거르게 하고, 항상 `limit=1000`(Map 상한, 90일 × 5유종 수용). 모르는 키는 `product_code` 없이 보내고 사후 필터가 빈
  목록을 만든다(동작 불변). 응답 셰입·`truncated` 노출 불변.
- client `fuel_price_history(product_code=...)` 추가. 계약 테스트가 나가는 query에 `product_code`를 포함하고, 표의 코드 집합이 vendored
  spec `product_code` 설명의 코드 집합과 같은지 검사한다.
- web: `reason`이 `upstream_timeout`·`upstream_unavailable`이면 "잠시 후 다시 시도해 주세요"로 구분(나머지는 그대로).

## 2026-10-24 (claude) — weather 읽기를 Map service REST로 (T-381, ADR-077, 브랜치 `feat/weather-via-map-rest`)

Map #1367(ADR-114 W0~W8, weather 2단계)이 머지됐고 PinVi #599가 `e0131ec1` service OpenAPI를 vendor했다. transport(ADR-076)와 같은
관례로 플래그 `PINVI_KOR_TRAVEL_MAP_WEATHER_ENABLED`(기본 off) 뒤에 전환을 넣었다.

- client `app/clients/kor_travel_map_weather.py`(재시도 0, `KorTravelMapClient` 연결 공유), 해석·평탄화 `services/weather_map_state.py`.
  해석기는 `/nearest`(부분별 source 위치를 `source_location_ids`로 — 캐시 표 공유), 카드·trip은 `POST /locations/batch` 50곳씩,
  marker는 `/locations?include_current=true`. 특보·Admin weather-values는 weather 직접.
- `weather_metrics.py`를 `WeatherFact` 구조 타입으로 일반화해 provider 우선순위·KMA key 정규화를 두 소스가 같은 함수로 탄다. trip
  batch는 단계 함수(대상·해석·bundle·투영)로 나눠 직접/Map 경로가 공유한다(동작 불변 — 기존 cutover 테스트가 그대로 지킨다).
- 직접 경로와 같은 화면을 내기 위한 평탄화 결정: `external`→`short`(weather가 외부 예보를 `short`로 저장), KMA 단위·이름은 weather
  `providers/kma.py` 고정 표, 단위 없는 비-KMA `WIND_SPEED`(km/h·m/s 혼재)는 버림, 지난 trip 일자는 세 구간 요약을 관측 행으로.
- 계약 게이트 `test_kor_travel_map_weather_contract.py`(query exact·배치 본문·소비 필드·닫힌 어휘·fixture). OpenAPI 부분 검증기를
  `tests/openapi_subset.py`로 옮겨 transport 게이트와 공유(`additionalProperties` schema도 검사).
- 적대 리뷰 2회(플래그 on 전 수정) 반영: 해석 재해석 폭주(부분 명시·핵심 부분만 stale·15분 backoff·trip 동시성 4), 위치 집합을 직접
  `/resolve` 규칙(가장 가까운 측정소 + 5 km 둘레의 비측정소, 측정소는 location_id 접두어)의 상위 집합으로, 두 경로가 서로의 캐시 행을
  쓰지 않게 `measurement_point.resolved_via` 표식(migration 없음), 7일 TTL, upsert, 짧은 timeout·요청 예산·회로차단, 지난 일자 요약은
  `daily_summary` style·`SLOT_*` key로 web "시간대별" 묶음(TripWeatherSummary), 오늘은 끝난 구간 요약, 외부 provider 단위 표·풍속
  provider별 단위, marker 관측 적재 전 503·token 없음 503·설정 검사, 배치 id 계약 검사, 이중 로그 제거.

## 2026-10-24 (claude) — Map 계약 재vendor 4: e0131ec1 (브랜치 `chore/revendor-map-e0131ec1`)

Map ADR-114 W8 회전 순서: #1365(transport T4 가격 추이)와 #1367(2단계 weather service REST)이 둘 다 머지된 Map
`e0131ec16547a403e7527e6af369465b5611512b`에서 service·admin(full) 스냅샷을 **한 번** 재vendor한다(1단계 대기분 포함).

- 스냅샷: service `14f56255…` → `3b8503a3…`, admin(full) `996e7c9e…` → `24b02107…`(둘 다 `git show e0131ec1:…`로 byte-exact).
  user `3a847c8a…` 불변(핀 `11b811d9` 유지). 의미 변화: weather 5 path·schema 23 추가, price-history path·`PriceHistoryBlock`·
  `PriceHistoryPoint` 변경뿐(나머지 path·schema 동일).
- 핀: `_kor_travel_map_snapshot_pin.py`·admin 이중 핀, cache-target·feature-request·feature-reference-reconciliation 계약 테스트,
  `.env.example`, service provenance(`map_release_revision`·sha) + `api.yml`의 provenance artifact hash(`d00459ae…` → `af84bce1…`)·
  wheel 상수, M05 pair provenance(`scripts/generate_m05_pair_contract.py --write`).
- ADR-114 D6 체크리스트: (1) vendor, (2) `_EXPECTED_QUERY` price-history에 `cursor`, (3) `PriceHistoryUnavailableReason`에 이유 4개
  (튜플은 `get_args`로 Literal에서 파생 + vendored enum과 exact 대조 테스트 신설), (4) `history_body`에 `source_collected_at`·
  `source_status`·`has_more`·`next_cursor`, 행 `collected_at`/`provider_updated_at` null, `meta.page` 포함, (5) PinVi는 cursor를
  보내지 않아 409를 받을 수 없다 — 첫 페이지만 읽는 동작 유지(`docs/api/transport.md`에 한계 기록).
- 범위 밖: weather를 Map REST로 전환(별도 PR).

## 2026-10-24 — 여섯 프로젝트 npm 보안·버전 정합

- Docker CI가 Node 이미지 digest의 65자리 전사 오류를 검출했다. registry index를 다시 조회해 검증한 64자리 값으로 세 stage를 교정했다. 실제 web 이미지 빌드·기동을 추가 확인한다.
- 이 저장소의 기존 프론트엔드/공용 테스트 344개와 타입·린트·빌드 PASS. [버전·예외·검증 범위](npm-security-alignment-2026-10-24.md).
- Popper 사전 리뷰 P1: 현재 live-mutating 실행 예시가 이전 Playwright digest를 기본값으로 사용하던 문제를 수정했다. 과거 attestation과 수용 증적은 보존했다. James 사전 리뷰의 추가 결함은 없었다.
- 직접/전이 npm 의존성과 잠금 파일을 갱신하고 여섯 프로젝트의 공통 버전을 맞췄다.
- 호환성 예외·미수정 상류 권고·검증 범위는 [정합 기록](npm-security-alignment-2026-10-24.md)을 따른다.
- 소스·잠금 파일 정합과 WSL 검증을 완료했다. 최종 CI·두 독립 확인·N150 후보 UI 게이트와 머지 상태는 [PR](https://github.com/digitie/pinvi/pull/598)에서 정산하며 통과 확인 전 머지하지 않는다.

## 2026-10-24 (claude) — `shell-quote` critical 권고 해소: 루트 override (브랜치 `fix/shell-quote-override`)

`apps/mobile`의 `react-native@0.86.3` → `react-devtools-core@6.1.5` → `shell-quote@1.10.0`이 GHSA-pqg4-j6r4-53mv(critical,
`>=1.8.4 <1.11.0`, 수정 1.11.0) 범위였다. `react-devtools-core`가 `^1.6.1`을 요구하므로 상위 bump 없이 루트 `overrides`에
`"shell-quote": "^1.11.0"`을 더했다(기존 `postcss`·`sharp` override와 같은 방식).

- lockfile은 Node 22 + npm 11.19.1(CI 동일)로 node_modules 없이 `npm install --package-lock-only` 재생성. diff는
  `node_modules/shell-quote` 한 항목(1.10.0 → 1.12.0)뿐이고 integrity 게이트 100%.
- `npm audit --omit=dev`: 21건(critical 2 = `next`·`shell-quote`) → 20건(critical 1 = `next`, #596이 처리).

## 2026-10-24 (claude) — web `next` 16.3.3 → 16.4.3 보안 bump (브랜치 `fix/next-16-4-security`)

`apps/web`의 `next` 16.3.3이 GHSA-2464-fhr4-w9xw(critical, SVG 사용 시 Image Optimization API RCE)·GHSA-673q-mjm6-r5xr
(critical, typed array를 반환하는 `use cache` RCE)·GHSA-p3m5-59mp-jv5r(high, Server Actions DoS) 범위(16.0.0–16.4.0)였다.
첫 패치 16.4.1, 16.4 라인 최신 16.4.3으로 올렸다(kor-travel-map #1363과 같은 버전).

- `apps/web/package.json`: `next`·`eslint-config-next` 16.3.3 → 16.4.3(짝 유지). `package-lock.json`은 CI와 같은 Node 22 +
  npm 11.19.1에서 `npm install --package-lock-only`로 갱신 — 바뀐 것은 Next family(`next`·`@next/env`·`@next/eslint-plugin-next`·
  `@next/swc-*`)와 next가 끌어오는 `sharp` 0.35.4 → 0.35.5(`@img/*` 동반)뿐이다. integrity 게이트 통과.
- PinVi 코드에는 `use cache`·Server Actions·`next/image`·`next/dist` 내부 경로 참조가 없다. 16.4.0 릴리스 노트의 제거 항목은
  실험 옵션·내부 경로라 `next.config.mjs`(webpack alias·headers·transpilePackages)에 영향 없다. Map이 밟은
  image-optimizer 내부 경로 이동(sharp 검증 스크립트)도 PinVi에는 해당 스크립트가 없다.
- 새 lint 규칙 `@next/next/no-location-assign-relative-destination`(warn)이 `apps/web/lib/api.ts`에 경고 1건을 낸다. web lint는
  `--max-warnings`가 없어 실패하지 않는다 — 별도 정리 대상.
- `npm audit --omit=dev`: main 21건(critical 2 = `next`·`shell-quote`) → 19건. `next`·`sharp`가 사라졌고 남은 것은 모두 기존
  항목(대부분 mobile expo 체인, `shell-quote` critical 포함) — 이 PR 범위 밖.

## 2026-10-23 (claude) — 지도 교통 정보 레이어: Map transport 연동 (T-380, ADR-076, 브랜치 `feat/map-transport-integration`)

소유자 결정(Map ADR-114): PinVi는 transport(나중에 weather)를 Map REST로만 읽는다. 범위 "화면까지". weather는 Map 2단계 뒤.

- API: `app/clients/kor_travel_map_transport.py`(Map `/v1/service/transport/*`, 재시도 0, 409=cursor 만료, 401/403=`UPSTREAM_AUTH`),
  `services/transport_layers.py`(레이어별 강등·3초 기한·국내 bbox 교차), `/transport/{status,markers-in-bounds,…상세 4종,price-history}`.
  `KorTravelMapClient._send`에 `retry` 인자 하나(기존 호출 동작 불변).
- 기존 Map 계약 게이트가 client 모듈의 경로 리터럴을 양방향으로 묶어서(경로 폐쇄 단언) transport를 별도 모듈·별도 게이트로 뒀다.
- web: `useTransportLayers` 훅 + 컨트롤·마커·상세 대화상자, `/map`과 여행 상세 지도. 공유 여행 화면은 비로그인이라 끈다(설계 리뷰 P0).
  mobile: 칩·마커·하단 카드(현재가·신선도).
- 설계 적대 리뷰 1회(P0 2: 공유 화면 401 → 로그인 이동, 배포 순서) 반영 — execplan §7.
- 배포 전제: 운영 pinvi-api에 Map service token이 없다(Manager compose pinvi-api 블록). 켜기 전 Manager PR 필요.

## 2026-10-22 (claude) — 고정 관리자·테스트 사용자를 배포마다 재적용 (브랜치 `feat/fixed-admin-and-test-account`)

소유자 요청: Admin 기본 로그인을 고정 ID·비밀번호로, 테스트용 일반 사용자 1명을 두고 둘 다 1회성이 아니라 앞으로도 유지.
저장소가 공개이므로 값은 커밋하지 않고 운영 호스트 파일에만 둔다.

- `pinvi-admin-bootstrap`(Manager가 매 pinned rebuild에서 실행)에 선택 env `PINVI_BOOTSTRAP_FIXED_ACCOUNTS_FILE`을 더했다.
  owner-only JSON(`admin.login/password`, `test_user.email/password`)을 bootstrap credential file과 같은 파일 검사로 migration
  전에 한 번 읽고, 같은 transaction에서 고정 관리자(기존 `ensure_bootstrap_admin` 재사용)와 테스트 사용자(활성·인증, roles 정확히
  `['user']`, 비밀번호·권한이 바뀌면 token version 증가·세션 폐기)를 다시 맞춘다. 식별자 충돌(대소문자 무시)은
  `fixed_accounts_conflict`, 파일 오류는 `fixed_accounts_file_*`.
- 비밀번호 최소 길이 예외는 이 파일 모델 두 개에만 있다. bootstrap admin credential·가입·재설정은 8자 유지(테스트로 고정).
- 로그인 ID: DB의 `users.email`에는 형식 제약이 없고 막던 것은 `LoginRequest`의 `EmailStr`뿐이었다. `email` 필드 이름은 그대로 두고
  이메일 또는 `^[a-z][a-z0-9]{2,31}$`를 받게 했다(zod 동기, Admin 로그인 라벨 "이메일 또는 아이디"). 가입은 이메일만이라 이런
  계정은 고정 계정 파일로만 생긴다.
- Manager 짝 PR: `KTDM_PINVI_FIXED_ACCOUNTS_FILE`(호스트 경로)이 있으면 bootstrap one-shot에 read-only mount + env, 파일 조건은
  `state_initialization`에서 미리 검사.
- 적대 리뷰(독립 1인) 반영: Manager 사전 검사 강화(owner/0600/link 1/크기, rebuild 초반), 오류 코드 분리, zod `.max(320)`, runbook에
  기존 행 인수·테스트 메일 도메인 통제·옛 이미지 무시 주의. 수용한 위험: 고정 관리자 ID가 추측 가능하고 비밀번호가 짧다(테스트
  배포라 소유자 의도), 옛 PinVi 이미지는 env를 조용히 무시한다(핀 이동 뒤 설정).

## 2026-10-20 (claude) — Admin ETL 정적 schedule·sensor 목록을 정의에 묶음 (T-377, 브랜치 `fix/t377-admin-etl-schedules-from-definitions`)

`/admin/etl/summary`의 `pinvi.schedules`(정적 5)·`pinvi.sensors`(빈 목록)가 같은 payload의 live `schedule_count`(7)·`sensor_count`(6)와
어긋났다. 정의에는 `pinvi_trip_day_rise_sets_schedule`·`pinvi_weather_retention_horizon_schedule`과 sensor
`pinvi_run_failure_sensor`·`pinvi_infra_retry_*` 5건이 있다.

- 방법 선택: (가) live GraphQL에서 읽기 vs (나) 정적 목록 + 정의 대조 테스트. **(나)**를 골랐다. live 쿼리는 이미
  `repositories[].schedules/sensors`로 같은 정보를 싣고 있어 (가)는 그 중복이 되고, Dagster가 죽었을 때 "무엇이 구성돼 있나"가
  비게 된다(정적 목록의 존재 이유). (나)는 상수 두 개를 고치고 테스트 하나를 더할 뿐이며, 원장 본문도 "정의에 묶는 테스트와 함께"였다.
- 테스트는 ETL 환경(dagster 있음)에서 돈다 — API 패키지가 없으므로 `test_admin_probe_graphql_schema.py`처럼 `admin_etl.py`를 AST로
  읽어 `(name, job_name, cron, tz)`·`(name, job_name)` 집합을 `defs.get_repository_def()`와 비교한다. 하한(schedule ≥ 7, sensor ≥ 6)은
  본 것에 건다. `etl.yml` 경로 필터가 이미 `admin_etl.py`를 포함한다.
- 테스트가 숨은 어긋남 하나를 더 잡았다: 정적 `kasi_special_days_schedule`의 실제 이름은 `coalescing_schedule`가 job 이름에서 만든
  `kasi_special_days_job_schedule`이다(첫 n150 실행에서 빨강). 정적 항목과 `docs/api/admin.md` 예시를 고쳤다(e2e mock 픽스처·과거 기록은 그대로).
- 검증: n150 CI-parity — ETL `ruff check`·`pytest tests` 75건, API `ruff check`·`ruff format --check`·`mypy --strict app`·unit
  `-k admin_etl` 42건·integration `-k admin_etl` 33건 green. red-check: main의 `admin_etl.py`로 새 테스트 2건 모두 빨강.
- 리뷰 반영(#591, blocker 없음): 같은 payload의 정적 `assets`(5 → 7: `pinvi_trip_day_rise_sets`·`pinvi_weather_retention_horizon_guard`)·
  `jobs`(6 → 8: `pinvi_trip_day_rise_sets_job`·`pinvi_weather_retention_horizon_job`)도 정의에 맞추고 테스트 2건을 더했다 — asset은
  (key, group), job은 (name, 고르는 asset key 집합; Dagster 암묵 `__ASSET_JOB` 제외)만 대조하고 description·trigger는 사람이 쓴 요약이라
  대조하지 않는다. `_static_entries`는 `ast.literal_eval`로 리스트 인자(`asset_keys`)까지 읽는다. e2e mock
  (`apps/web/e2e/admin-etl-provider-sync.e2e.ts`)의 KASI schedule 이름도 `kasi_special_days_job_schedule`로 맞췄다.
  통합 `test_admin_etl_summary_combines_pinvi_registry_and_upstream_ops`의 정적 job 이름 집합도 8개로 고쳤다(n150에서 빨강으로 발견).

## 2026-10-20 (claude) — weather host 회로: connect 단계 실패는 서비스 전체 장애 (T-379, 브랜치 `feat/t379-weather-host-breaker`)

T-378(#587)은 회로를 엔드포인트별로 나눴는데, 그 대가로 blackhole(SYN drop) 전면 장애에서 캐시 미스가 섞인 trip view가 resolve·markers
각자 3회씩 실패할 때까지 view 3~6개 동안 예산(≈9.9 s)을 썼다(#587 리뷰). 연결조차 안 되는 것은 엔드포인트가 아니라 서비스 전체의
증거이므로 host 단위로 센다.

- `clients/kor_travel_weather.py`: `KorTravelWeatherClient._host_circuit`(같은 `_CircuitBreaker`, 임계 3·open 30 s). `_send`는 host →
  엔드포인트 순으로 acquire하고, 엔드포인트 acquire가 거부되면 host 시험 자리를 돌려준다. `_send_with_retries`는 마지막 attempt가
  `ConnectError`이거나 deadline이 깎지 않은 상한의 `ConnectTimeout`이면 `KorTravelWeatherConnectFailed`(`Unavailable` 하위)를 올린다.
  host는 그것만 실패로 세고(범위당 1회, `_ScopeState.host_counted`), `_send` 성공(4xx 포함)이 되돌리며, 그 밖의 실패·소진·취소는
  release만 한다. 엔드포인트 회로 동작은 그대로다.
- 단순성(소유자 지시): 새 설정·임계·클래스 없이 기존 `_CircuitBreaker` 인스턴스 하나와 예외 하위 클래스 하나로 끝냈다.
- 테스트: 단위 7건(엔드포인트 셋의 연결 거부 → host 열림·처음 보는 엔드포인트 transport 0회; SYN-drop `ConnectTimeout`도 같음;
  read timeout·5xx는 host 미집계; deadline이 깎은 connect timeout 미집계; 응답이 host 수를 되돌림; host half-open 시험 실패 재개방·
  응답 시 닫힘; 한 범위의 여러 연결 실패는 host 1회). 통합 `test_syn_drop_with_cache_misses_returns_unavailable_within_budget`의
  기대를 `3 <= views <= 6` → `views == 3`으로 조였다.
- 검증: n150 CI-parity — `ruff check`·`ruff format --check`·`mypy --strict app`·unit `-k weather` 79건·integration `-k weather` 51건
  green. red-check(main의 client로 교체): 새 단위 5건 빨강(host 열림·SYN drop·응답 리셋·host half-open·범위당 1회), 나머지 2건(read
  timeout·5xx 미집계, deadline이 깎은 connect 미집계)은 회귀 방지용이라 main에서도 초록. 통합 SYN-drop은 `assert 4 == 3`으로 빨강 —
  이 축척에서 T-378은 view 4개였다.
- 리뷰 반영(#590, blocker 없음): (1) host half-open 시험이 연결은 됐는데 5xx·read timeout이면 종전에는 슬롯만 돌려줘 host가
  half-open에 머물렀다(연결은 되지만 오류를 내는 서비스에서 호출이 하나씩 줄 섬) — 이제 `host.record_success()`로 닫는다. (2) 앞
  attempt의 `ConnectFailed`를 deadline에 잘린 마지막 attempt(남은 시간 ≥ 하한)가 plain `Unavailable`로 덮어쓰지 않는다. (3) §8.3에
  한계 한 줄: 프록시 뒤 dead backend는 503이라 엔드포인트 회로만 동작한다(view 3~6개). 단위 2건 추가.

## 2026-10-18 (claude) — T-378 머지·배포 완료 (PR #587)

PR #587(엔드포인트별 weather 회로차단, T-378)이 `907c86f7`로 머지됐다. prod 배포는 chain `t1018a`로 전진 — D1
11/11, D2 exit 0. `docs/tasks.md`에서 T-378을 제거하고 `docs/tasks-done.md`에 완료로 이관(T-379는 열린 후속으로 유지).

## 2026-10-17 (claude) — weather 회로차단 엔드포인트별 집계 (T-378, 브랜치 `fix/t-378-weather-breaker-per-endpoint`)

#584 최종 리뷰가 남긴 공백: 한 view에서 markers·resolve는 응답하고 forecast만 멈추면 회로가 열리지 않았다. 원인은 둘이었다 —
(1) deadline 범위의 `saw_success`가 범위 전체 하나라 다른 엔드포인트의 성공이 forecast의 deadline timeout을 "소진"(미집계)으로
바꿨고, (2) 그것을 고쳐도 markers 성공이 회로의 연속 실패 수를 매 view 0으로 되돌려 forecast 실패가 3에 닿지 못했다.

- `clients/kor_travel_weather.py`: `_ScopeState.saw_success` → `succeeded_endpoints: set[str]`(엔드포인트 = 호출부가 넘기는
  리터럴 이름 `resolve`·`markers`·`nearby`·`latest`·`forecast`; 경로 regex 없음, `location_id`는 `quote(..., safe="")`로 감싼다 —
  `/`가 든 id마다 회로가 새로 생기지 않게). `_ScopeState.failure_counted` → `counted_endpoints`(범위당 실패 1회도 엔드포인트마다).
  회로 자체도 엔드포인트마다 하나(`KorTravelWeatherClient._circuits`, `_circuit_for`) — forecast만 멈추면 forecast 회로만
  열리고 markers·resolve·latest는 산다. coordinator가 옵션 1(T-378 채택)과 엔드포인트별 open을 골랐다.
- **대가**: view 예산(≈9.9 s) 안에 한 번도 응답하지 않는 엔드포인트는 느릴 뿐이어도 실패로 센다 — 예산보다 느린 forecast는
  실패로 집계되고 3 view 연속이면 forecast 회로가 30 s 열린다(같은 view에서 그 엔드포인트가 응답했으면 보호). 전면 장애에서는
  엔드포인트마다 3회씩 실패해야 각자 열린다 — 캐시 미스가 섞인 trip view는 view 3~6개(최악 resolve 3 + markers 3) 뒤에야 다
  막힌다(공유 회로는 3개). GitHub CI 첫 런에서
  `test_syn_drop_with_cache_misses_returns_unavailable_within_budget`가 이것으로 빨강(마지막 view 0.60 s > 0.5 s, markers 미개방) —
  view 2개 고정 대신 "transport 호출이 없는 view가 나올 때까지(상한 8)"로 바꿨다.
- 테스트: 단위 3건 신규(forecast hang + latest 응답 view 3회 → forecast만 열림; 같은 엔드포인트 성공 뒤 deadline timeout은
  소진; 다른 엔드포인트 성공이 forecast 수를 되돌리지 않고 forecast 시험 실패는 forecast만 다시 연다), 기존
  `test_circuit_opens_after_three_failed_logical_calls`를 엔드포인트별 회로로 수정. 통합
  `test_concurrent_views_with_live_upstream_keep_breaker_closed` → `test_concurrent_views_breaker_counts_per_endpoint`(같은
  엔드포인트가 view 안에서 응답하면 미집계, 한 번도 응답 안 하면 3 view 뒤 forecast만 열림·markers 생존). 종전 테스트는 "markers
  성공이면 forecast 끊김은 미집계"를 단언해 새 의도와 충돌했다.
- 문서: `kor-travel-weather.md` §8.3 알려진 공백 → 구현 기록 + 대가.
- 리뷰 반영(#587, blocker 없음): §8.3 (a)·코드 주석의 옛 서술("markers 성공 뒤 forecast timeout 미집계")을 "같은 엔드포인트의
  성공만 보호, 예: forecast(loc A) → forecast(loc B)"로 고침. 엔드포인트 key를 경로 regex 대신 호출부 리터럴(`endpoint="forecast"`)로
  — `re`·`_LOCATION_SEGMENT`·`endpoint=None` 기본값 제거. `location_id`를 `quote(..., safe="")`로 감싸 `/`가 든 id마다 회로가
  늘던 문제도 닫음(단위 2건: id가 달라도 같은 회로, quote 확인). SYN-drop 테스트는 매 view 예산 단언 + `3 <= views <= 6`(리뷰 제안 `(6, 7)`은 n150에서 4로 빨강 — SYN drop의
  ConnectTimeout은 connect 상한이 deadline에 깎이지 않은 값이라 resolve 뒤 짧은 남은 예산에서도 markers가 세진다. 최소 3·최악 6).
  후속 T-379(host-level breaker — connect 실패는 서비스 전체 장애 증거, blackhole을 ≈3 view 안에)를 tasks에 기록.

## 2026-10-15 (claude) — Track 2 weather 코드: connect 분리·resolver 투영·회로차단, 설정 정리, e2e upstream 호스트, task ID 중복 정리 (브랜치 `feat/track2-weather-odroid`, T-373·T-374·T-375)

전제 사실(2026-10-15 운영자 확인): weather는 odroid `192.168.1.13:12201`(14101 아님), Manager #476(merged)이
`PINVI_KOR_TRAVEL_WEATHER_BASE_URL` 기본값을 `pinvi-dagster-code-server`·`pinvi-api` 두 블록에, `PINVI_KOR_TRAVEL_GEO_BASE_URL`
(`:12501`)·`PINVI_KOR_TRAVEL_GEO_API_KEY`를 `pinvi-api`에 주입(PinVi #583/ADR-075). 핀 `44d8ecc8` 배포 D1/D2 통과,
pinvi-api → weather `/health` 200, geo reverse 정상. 계획 순서(T-374 → 플립)는 뒤집혔다 — 플립이 먼저였다.

- **T-374** (`kor-travel-weather.md` §8.3 "대응" 그대로): (a) settings `pinvi_kor_travel_weather_connect_timeout_seconds`
  (기본 2.0, `gt=0`) → `kor_travel_weather_timeout()` = `httpx.Timeout(10.0, connect=2.0)`. (b) `trip_weather_batch.py`
  2단계 resolve를 feature마다 `(KorTravelWeatherError, TimeoutError)` 개별 try(그 feature만 `unavailable`, 순차 유지)
  - 2·4단계가 하나의 deadline(`asyncio.timeout_at`)을 공유; 2단계에서 예산이 끊기면 pending 전체 `unavailable`.
    `weather_card.py`는 resolver `KorTravelWeatherUnavailable` → `([], None)`(빈 카드; Admin weather-values도 같은 pipeline).
    (c) `_CircuitBreaker`를 `_send`에 씌웠다 — 논리 호출 단위, 연속 3회 실패 → 30 s open(transport 0회·즉시 `Unavailable`),
    half-open 시험 1회(동시 호출은 거부), 4xx·계약 오류는 실패로 안 셈, 취소된 호출은 상태 불변·시험 자리만 반환.
    모듈 상수(`_CIRCUIT_FAILURE_THRESHOLD`/`_CIRCUIT_OPEN_SECONDS`), env 노출 없음, ETL resource 제외. `.env.example`에
    `PINVI_KOR_TRAVEL_WEATHER_CONNECT_TIMEOUT_SECONDS=2` 줄 추가.
- **T-373**: `.env.example` 6-2 주석을 "운영 값은 Manager compose 기본값(ETL·pinvi-api 두 블록, 2026-10-15 `192.168.1.13:12201`),
  `localhost:14101`은 개발용(weather standalone compose가 여전히 14101), 피호출자 다운은 timeout"으로, `runbooks/etl.md` env 표
  행도 같은 취지로. 코드 기본값은 그대로(task 지시 + weather 저장소 개발 포트가 14101).
- **T-375**: `apps/web/e2e/weather-proxy-upstream.ts`(`weatherUpstreamFromEnv`·`weatherUpstreamRequestOptions`)로
  `PINVI_LIVE_WEATHER_UPSTREAM_HOST`(기본 `127.0.0.1`)·`_PORT`(기본 14101, 정수 검증)를 읽어 live-mutating 스펙의 리터럴을
  대체. vitest `tests/weatherProxyUpstream.test.ts`가 hostname·port·host 헤더를 단언. runbook은 n150 값 `192.168.1.13`·`12201`.
- **ID 중복 정리**: T-373·T-374가 각각 두 항목에 쓰였다(#580 weather 17:51 KST, #581 admin-etl 18:01 KST). 나중 것을
  T-376(admin-etl tick 창, PR #581 제목·커밋에는 T-373으로 남음)·T-377(정적 schedule/sensor 목록)로 옮기고
  `tasks.md`·`journal.md`·`resume.md` 참조를 고쳤다. `tasks-rule.md` §3 "참조된 ID는 재번호하지 않는다"의 예외다 —
  같은 ID가 둘이면 어느 쪽 참조도 모호하다. T-376은 #581 머지로 사실상 완료지만 상태 정리는 이 PR 범위 밖으로 남겼다.
- 문서: ADR-074 상태 "부분 구현" + "구현 현황(2026-10-15)" 절(본문 보존), `kor-travel-weather.md` 상단·§8 현황 블록·
  §8.1·§8.3 구현 자리, `CLAUDE.md` ADR-074 한 줄, `agent-guide.md` 다음 ADR 후보 076(075가 이미 accepted로 존재).
- 검증(n150 `~/pinvi-track2-test`, py3.12 venv, CI와 같은 명령): ruff check·ruff format --check·mypy --strict app 통과;
  `tests/unit/test_kor_travel_weather_client.py` 통과; `tests/integration -k weather` 47 passed. red 확인(변이):
  서비스 두 파일을 origin/main으로 되돌리면 새 통합 3건(A·B·단건 A) 실패; 결과는 PR 본문.
- 수치는 테스트에서 줄였다(connect 0.2 s, view 예산 1.0 s). **처음 판의 "비율이 운영값과 같다"는 틀렸다** — backoff를
  0.02 s로 줄여 운영의 "backoff 0.2 s > client deadline 여유 0.1 s" 관계가 뒤집혀 있었고 그 결함(F3)을 테스트가 가렸다.
  리뷰 뒤 통합 테스트 backoff는 운영값 0.2 s 그대로다. SYN drop은 transport가 요청의 connect timeout만큼 잔 뒤
  `ConnectTimeout`을 내는 모양으로 흉내 냈다.
- **리뷰 후속(같은 날, 두 차례)**: (1) `weather_card`는 resolve의 `KorTravelWeatherError` 전체를 빈 카드로 투영하고
  `weather_card.resolve_failed`/`location_fetch_failed` 경고 로그로 장애와 데이터 없음을 가른다(단건·Admin 공통, 스키마
  불변). (2) trip view는 2·4단계를 `kor_travel_weather_call_deadline` 범위 하나에서 부른다 — attempt timeout을 남은
  시간으로 깎고 attempt 전체를 `asyncio.timeout`으로 묶어, 응답 없는 피호출자도 예산 안에서 실패로 끝나 회로가 열린다.
  (3) 집계 규칙: deadline이 깎은 timeout은 attempt 예산 ≥ 정상 read의 50%일 때만 실패(아니면
  `KorTravelWeatherDeadlineExhausted`, 미집계) — 같은 범위에서 성공을 이미 봤으면 예산 길이와 무관하게 소진, 범위당
  실패 최대 1회, backoff ≥ 남은 시간이면 멈추고 올림, 중첩 deadline은 더 이른 쪽이고 집계 상태는 바깥과 공유. 한때 둔
  "짧은 예산이면 재시도 안 함" 절은 하한 분류·backoff 정지에 가려 따로 검증할 수 없어 3차 리뷰에서 뺐다. (4) half-open 시험 자리는 시험 호출 자신만 비운다; 회로는 worker 프로세스마다.
  (5) `scripts/n150-playwright-runner.sh` env 허용 목록에 weather live 변수 4개. (6) 14101 서술 대체 표기, drill에
  꾸준한 부하. 새 테스트(느리지만 건강한 피호출자에서 회로 닫힘, 응답 없는 피호출자에서 view 3회 뒤 열림, 찔끔 본문,
  backoff, 범위당 1회, 중첩 deadline·중첩 집계 공유, 동시 view의 성공 관측, 늦은 실패, 예산 소진, resolve 계약 오류)는
  n150에서 해당 구현을 되돌리거나 변이시켜 빨갛게 됨을 확인했다(뺀 재시도 절은 대상 아님).

## 2026-10-13 (claude) — Track 2: `kor-travel-weather` odroid 전환 대응 문서 (ADR-074 proposed, 브랜치 `docs/weather-on-odroid-api-runtime`)

소유자 지시 "설계와 각 프로젝트 문서 수정해서 코딩을 할 수 있게 준비"의 Pinvi 몫. Track 2(geo·weather·transport를
n150에서 odroid 192.168.1.13으로 — 포트·URL·이름 동일, 호스트만 `.14 → .13`; 저장소 안 정본은 Manager ADR-58 proposed와
그 배포 절차 문서)에서 Pinvi는 옮기지 않고 `kor-travel-weather`의 REST 소비자로서 영향만 받는다. **문서만** 바꿨다
(`docs/decisions.md` ADR-074, `docs/integrations/kor-travel-weather.md` §8 신설·§9 참고 갱신·현재 상태 블록 한 줄,
`docs/tasks.md` T-373·T-374·T-375, 본 항목, `docs/resume.md`, ADR 포인터 동기 `docs/agent-guide.md:132`·`CLAUDE.md` ADR 현황).
코드·`.env.example`·contracts·CHANGELOG·scripts는 건드리지 않았다.

- 확인한 사실(worktree head `97f2baf2`; Manager는 로컬 `origin/main@094d397` compose를 읽기 전용으로 대조): weather base URL은
  ETL code-server에만 Manager compose 리터럴(`:2134`)로 주입되고 **pinvi-api 블록(`:1935-2010`)에는 변수가 없다** — 런타임은 코드
  기본 `localhost:14101`(`apps/api/app/core/config.py:903`)이다(설계가 인용한 `config.py:896-898`·`definitions.py:63-65`·
  compose `:2128`/`:1929-2005`는 head에서 `:903-905`·`:66-68`·`:2134`/`:1935-2010`으로 밀렸다 — 문서는 head 번호로 썼다).
  4단계 조회의 `KorTravelWeatherError`는 삼켜져 빈 날씨가 된다(`trip_weather_batch.py:206`, `weather_card.py:89`)라 변수 누락은
  플립 뒤 조용한 회귀가 된다.
- 설계와 다르게 쓴 점: (1) 설계의 "trip 화면 weather card가 ≈30.6 s 블록"은 **location 캐시 적중·미스로 갈린다** — 적중이면
  view 예산 10 s(`trip_view_builder.py:46,280`, `asyncio.timeout` `trip_weather_batch.py:191`)에 잘려 ≈10 s 뒤 `unavailable`;
  미스(새 POI·좌표 변경)면 resolver 호출이 예산·try 밖(`trip_weather_batch.py:151-157`, `weather_card.py:119-121`,
  `weather_location_resolver.py:74-82`는 `NotFound`만 잡음)이라 POI당 ≈30.6 s 순차 블록 뒤 `KorTravelWeatherUnavailable`이
  catch-all 500(`main.py:117`)으로 끝난다 — 설계의 30.6 s는 이 경로에 맞고, 500은 오늘 RST에서도 나는 기존 결함이다(1차 리뷰
  HIGH 반영; §8.3 표를 적중/미스로 나눴고 T-374에 resolver 예외 투영을 넣었다). (2) ADR 번호는 plan의 071이 아니라
  **074**(head의 마지막이 ADR-073). (3) 설계·plan에 없는 공백 하나를 찾았다: **Pinvi → `kor-travel-geo` base URL**(`config.py:894`,
  기본 `localhost:12501`)도 Manager `pinvi-api` 블록에 주입되지 않는다(compose에 `PINVI_KOR_TRAVEL_GEO_*` 0건) — geo 플립 전에
  같은 주입이 없으면 사용자 geocoding(`api/v1/search.py:110` 등)이 조용히 깨진다. ADR-074 열린 결정 1·§8.5로 올렸다(Manager
  ADR-58 consumer origin 목록(B-6)에 행 추가가 필요 — Manager 쪽 후속). (4) 1차 리뷰 반영: 설계 세션 파일·리뷰 식별자(S17·C-6
  등) 대신 저장소 안 정본(Manager ADR-58·`prod-deployment.md`·`bindings.md` B-6, geo ADR-070)만 가리킨다; T-374는 settings
  키 `pinvi_kor_travel_weather_connect_timeout_seconds`·SYN-drop 전제·회로차단 기본값(논리 호출 3회 → 30 s, client 공유, ETL
  제외)·ETL `RetryPolicy`(지수 백오프 3회, FAILURE까지 ≈7~14분 — Dagster `calculate_delay` 인자 기준은 로컬에 dagster가 없어 미확정;
  odroid 차이는 attempt당 대기 ≤10 s뿐)를 명시; §8.4 방화벽은 "계획·소유자
  결정 대기·현재 호스트 정책 규칙 없음(Docker 규칙만)"으로. (5) ETL `KorTravelWeatherResource`의 `connect_timeout` 필드는 설계
  T-PNV-02 범위 밖이라 결정에서 빼고 ADR-074 열린 결정 2(선택)로 내렸다. (6) 설계·plan에 없는 두 번째 공백: live-mutating e2e
  weather 프록시가 upstream 호스트를 `127.0.0.1` 리터럴로 고정(`apps/web/e2e/trip-feature-resolution-live-mutating.live.ts:509-513`,
  runbook `docs/runbooks/live-mutating-e2e.md:218,225`) — 플립 뒤 ECONNREFUSED. 운영 경로가 아니라 T-375로 분리, §8.1 테스트
  하네스 불릿·ADR-074 컨텍스트 1. (7) 적대 리뷰 2명(2차 라운드) 반영: ADR-074 결정 1·§8.1 불릿·resume의 "정본 = compose 기본값 +
  root `.env` 재정의"를 설계 §7.2 R2·B-6대로 "정본 = Manager registry `hosts:`+`host:`, compose 기본값은 파생물, `.env` 불일치는
  validate 거부"로 고쳤다; T-374 사양의 삼중 복제(§8.3·ADR 결정 4·tasks.md)를 §8.3 단일 정본 + 포인터로 줄였다(`tasks-rule.md`
  §2); §8.3에 회로차단 값의 자리(모듈 상수, env 없음)·단위 수용("회로 열림 = transport 호출 0회")·테스트 모듈 이름을 적고
  "p95 < 3 s"는 live 기준이라 §8.2 게이트로 옮겼다; ADR '관계' 절의 Track 1 한 줄에 두 상호작용(전량 재지오코딩·센서 LAN 폴링)을
  이름으로 적었다; ADR 다음 후보 포인터(`agent-guide.md:132` 074 → 075, `CLAUDE.md` ADR 현황 071~074 추가·다음 075, AGENTS.md
  §신규 ADR 작성 시 규약)를 동기화했다. (8) 2차 리뷰(2명, HIGH 1·MED 4·LOW 5) 반영: **순서 뒤집힘(HIGH)** — T-374를
  T-MGR-01c·플립·게이트 **뒤**에 두었던 것을 설계 §13 "(PNV) → OPS"·§11.3 전원 off drill대로 **플립 전 선행**(의존 없음, 수용은
  mock)으로 ADR '상태'·결정 4·'결과'·'후속', tasks T-374, §8.2-1, resume 전부 동기화; §8.2 live 수용을 "weather-api stop"(RST라
  검사 아님)에서 **odroid 전원 off(또는 n150 nft SYN drop)**로(MED); T-374 resolver 투영을 두 층(resolve 호출마다 개별 try →
  그 feature만 `unavailable` + 바깥 공유 예산의 except는 `pending_feature_days` 전체에 찍기; resolve는 한 `AsyncSession`이라
  순차 유지)으로 명시하고 수용 (A) 피호출자 off: 미스 2 + 적중 1 → 전부 `unavailable`·200·≤10 s·키 누락 없음, (B) up + 한
  feature 5xx: 그 feature만 `unavailable`로 확정(MED — 리뷰가 제안한 "off에서 적중 POI `found`"는 4단계가 같은 피호출자라
  성립하지 않아 (A)(B)로 나눴다); `resources.py:58-73`/`:73`은 유령 줄(파일 72줄) — `:58-72`·필드 `:69`·생성 `:72`로 복구(MED,
  1차 "드리프트 수정"이 거꾸로였다); Manager `targets validate`의 `.env` 재정의 거부·registry `hosts:`·B-6을 현재 사실처럼 쓴
  3곳(ADR 결정 1·§8.1·resume)을 "예정(T-MGR-01c, 계획·미구현)"으로(MED); §8 상태 블록·ADR '참조'에 "Manager 쪽 식별자(ADR-58·
  `hosts:`·플립 절·B-6·T-MGR-01c/06·federate)는 설계 항목, Manager main 094d397에 없음" 주의 한 줄(LOW); ETL FAILURE 시각을
  산식 미확정으로 완화(LOW); ADR '후속' 순서에 odroid 초기화(T-OPS-01, 미완 항목)·`ensure weather`(6b) 포인터(LOW); tasks T-374
  수치 재복제 제거·T-373에 `docs/runbooks/etl.md:328` 추가(LOW); resume 크기 수치 갱신(LOW). 기각 없음.
- ADR-067(odroid 실행 환경 퇴역)은 유지 — supersede가 아니라 "피호출자의 호스트"로 범위를 적었다. 공개 read 무인증·보존 7일·
  가드 6일(ADR-073)은 불변. Map 핀 bump·M05 pair 회전과 무관(contracts 불변).
- 검증: 인용 file:line을 head에서 `sed -n`으로 전부 재확인(`config.py:894,898-899,903-905`, `clients/kor_travel_weather.py:
480-501,649-660,663-682`, `trip_weather_batch.py:151-157,190-191,206,214-222`, `weather_card.py:84-93,119-121`,
  `features.py:609-655`, `trip_view_builder.py:46,271-281`, `weather_location_resolver.py:74-82`, `resources.py:58-72`(파일 72줄),
  `definitions.py:56,66-68,74-84`, `pinvi_weather_retention_horizon.py:145-157,186`, `api/v1/weather_markers.py:61`,
  `.env.example:201-204`, `main.py:71,75,117`, e2e `…live-mutating.live.ts:42,509-513`, runbook `live-mutating-e2e.md:218,225`,
  `agent-guide.md:132`, `CLAUDE.md:84,146`, `AGENTS.md:448-453`; 1차 리뷰가 잡은 드리프트 `weather_card.py:116-118`·
  `features.py:609-657`은 고쳤고, `resources.py:58-72`는 처음부터 맞았는데 1차 반영에서 `:58-73`으로 잘못 "고친" 것을 2차에서
  되돌렸다). `git status --short`로 문서 7개만 변경 확인. `docs/decisions.md`는
  약 263 KB — 읽기 도구·검토 부담을 줄이기 위해 다음 ADR 전 아카이브 분리 권장(`resume.md`). n150·odroid 접속 없음, 커밋·푸시 없음.
- 다음 한 작업: 이 브랜치를 doc-only PR로 열어 머지(파일 목록으로 doc-only 확인, CI 대기 없이 — 메모리 규칙). 그 뒤 Pinvi
  순서는 **T-374(코드, 의존 없음) 머지·배포** → Manager T-MGR-01c(pinvi-api 블록 변수 + geo 변수 여부 결정) → weather 플립
  PR → odroid `ensure weather` → n150 `ensure pinvi` 게이트(§8.2-2) → 전원 off drill(§8.2-3). T-373(`.env.example`·
  `runbooks/etl.md` 주석)·T-375(e2e 프록시 호스트 변수)는 언제든.

## 2026-10-13 (claude) — `/admin/etl/summary` 상시 degraded: Dagster tick 조회에 최근 창을 둔다 (브랜치 `fix/admin-etl-dagster-ticks-window`, T-376 — 구 T-373, 2026-10-15 ID 중복 정리로 재번호)

03:13Z `ktdm-rebuild-t1013d`(Map `c4d17343` + PinVi `97f2baf2`) `_deploy_forward`의 C6c
`run_pinvi_canonical_smoke`가 `C6c pinvi_etl_summary canonical envelope smoke failed`로 섰다. 로그인·`GET
/admin/etl/summary` 모두 200이었지만 본문이 `pinvi.status=degraded`, `message="Dagster live query 연결 실패"`,
다섯 count가 `null`이라 Manager `_validate_pinvi_etl_summary`(count는 상태와 무관하게 정수 요구)가 거부했다.
모든 컨테이너가 healthy인 03:3xZ 이후에도 같았다.

- 원인 1(코드 동일, 데이터 성장 — 지속): `_PINVI_DAGSTER_LIVE_QUERY`의 `scheduleState/sensorState { ticks(limit: 3,
statuses: [...]) }`에 시간 경계가 없다. Dagster 1.13.24는 이를 instigator마다
  `SELECT … FROM job_ticks WHERE (selector_id = X OR selector_id IS NULL AND job_origin_id = Y) AND status IN (…)
ORDER BY timestamp DESC LIMIT 3`으로 풀고, PostgreSQL은 OR 때문에 인덱스 순서 탐색 대신 그 instigator의
  **전체** tick을 Bitmap Heap Scan으로 읽고 top-N 정렬한다(리뷰 EXPLAIN: `job_ticks` 406,018행, 가장 큰
  instigator 33,990 tick, 추정 33,601행 읽기). 공유 `dagster_shared`의 `job_ticks`는 10-06 03:00Z(공통 Dagster
  live)부터 하루 1.2k → 58k건(Map 29.5k·PinVi 10.1k·ktc 9.3k·transport 6.3k; 387k건이 sensor SKIPPED, 7일 보존이라
  404k행/480 MB 정상 상태)으로 늘었다. 같은 문서를 n150에서 직접 보내면 15–37초 뒤 HTTP 500
  `psycopg2.errors.QueryCanceled … statement timeout`(webserver `--db-statement-timeout` 기본 15초)이고, PinVi의
  2초 probe timeout은 그보다 먼저 `httpx.ReadTimeout`을 받아 `except (httpx.HTTPError, ValueError)` → "연결 실패"로
  보고했다. 10-05 pair가 통과한 것은 `job_ticks`가 ~5k행이었을 때다(`git diff 0058369c origin/main --
apps/api/app/services/admin_etl.py` 비어 있음). `timestamp > after`를 주면 planner가 `(selector_id, timestamp)`
  인덱스 범위를 쓴다: 1시간 창 heap 블록 190개/1.3 ms, 34k-tick instigator의 2일 창 8,199개/146 ms.
- 원인 2(시점 — t1013d 스모크 시각에 겹침): webserver 로그에서 PinVi location이 03:12:15 LOCATION_ERROR →
  03:13:39 UPDATED → 03:13:57 ERROR(`127.0.0.1:12803 Connection refused`) → 03:14:44 UPDATED로 흔들렸다.
  `pinvi-dagster-code-server-latest`는 03:13:33 created / 03:14:36 started, `pinvi-api-latest`는 03:13:21 created /
  03:14:35 started — 둘 다 두 번 기동됐고, 스모크 GET 03:13:47은 그 사이였다. Manager는
  `_wait_shared_plane_locations`로 location이 `RepositoryLocation`이 될 때까지 기다리지만(300초 cap) 그 뒤의
  흔들림은 보지 않는다. 흔들리는 동안 `repositoryOrError`는 `RepositoryLocationNotFound`/`PythonError`라
  "Dagster repository 조회 실패"(count null)가 되어 C6c에 똑같이 terminal이다. 이 PR은 이 모드를 닫지 않는다 —
  Manager `_retry_safe_smoke_get`의 not-ready 판정(현재 503 `FEATURE_SERVICE_UNAVAILABLE` envelope만)을
  200/`pinvi.status != ok`(repository·시간 초과 메시지)로 넓히는 것이 그쪽 후속이다(`docs/resume.md`).
- 수정(`apps/api/app/services/admin_etl.py`): query 변수 `$scheduleTicksAfter`·`$sensorTicksAfter`(`Float!`)를
  두 `ticks` 선택의 `afterTimestamp`로 실어 읽는 양을 테이블 크기가 아니라 창 안의 tick 수에 비례시킨다. 창은
  `PINVI_DAGSTER_SCHEDULE_TICK_WINDOW_SECONDS = 172_800`(가장 긴 cron 주기 일 1회의 2배)·
  `PINVI_DAGSTER_SENSOR_TICK_WINDOW_SECONDS = 3_600`(최소 간격 30/60초의 60배)이고
  `_pinvi_dagster_live_variables()`가 호출 시각에서 뺀다. `last_tick`의 뜻은 "창 안의 최신 tick"이 된다 — 창보다
  오래 멈춘 schedule/sensor는 `null`(`AdminDagster{Schedule,Sensor}Summary.last_tick`은 이미 nullable, 공통 UI는
  `?? null`, Manager 검증기는 `last_tick`을 보지 않는다; 스키마 description은 일부러 손대지 않아 PinVi OpenAPI
  바이트가 그대로다 — 계약 문구가 낡은 것은 의도). `httpx.TimeoutException`은 "Dagster live query 시간 초과"로,
  바깥 전체 예산의 `TimeoutError`는 "Dagster probe 전체 예산 초과"(down)로 따로 이름 붙였다(이번 장애가 "연결
  실패"로 보여 원인 추적이 돌았다; common `bounded_request`는 자기 전체 상한을 `httpx.ReadTimeout`으로 바꿔
  올리므로 바깥 예산만 builtin `TimeoutError`다). **첫 시도가 시간 초과면 남은 예산으로 한 번 재시도한다**
  (`_post_pinvi_dagster_live_query`): 끊긴 첫 시도도 webserver·PostgreSQL은 끝까지 실행해 storage 페이지를
  데우므로 두 번째는 남은 예산 안에 끝날 수 있다(아래 실측 7.96초 → 0.21초). `PINVI_DAGSTER_PROBE_TIMEOUT_SECONDS`
  는 2.0 그대로다(한때 5.0으로 올렸다가 리뷰에서 되돌림 — 표본 하나로 올린 상수였고, server_info + 재시도까지가
  전체 예산 10초 = Manager 스모크 GET timeout 10초를 다 쓸 수 있다). PinVi OpenAPI 모양·Map API·Manager는 바꾸지
  않는다(재vendor 불필요).
- 테스트(수정 전 빨강 → 후 초록을 실제 확인, `afterTimestamp`만 빼는 변이에서도 빨강):
  `apps/api/tests/unit/test_admin_etl_dagster_probe.py` — MockTransport로 잡은 `/graphql` 본문에서 모든 `ticks(`
  선택이 `afterTimestamp: $변수`를 싣고 그 값이 호출 전후 시각 − 창 안에 드는지(`test_every_tick_selection_is_
bounded_to_a_recent_window`), 두 번 모두 시간 초과면 "시간 초과"(`/server_info`, `/graphql`, `/graphql` 순),
  첫 시도만 시간 초과면 같은 본문으로 한 번 더 보내 ok가 되고 재시도의 read timeout이 남은 예산 이하인지, 예산이
  없으면 재시도하지 않는지, 바깥 예산 초과가 "전체 예산 초과"인지. `apps/etl/tests/test_admin_probe_graphql_
schema.py`(dagster 1.13.24 lock 환경) — 창을 이 location의 정의에 묶는다(schedule: cron 연속 실행 간격 최대값
  × 2 ≤ 창, `dagster._utils.schedules.cron_string_iterator`; sensor: `minimum_interval_seconds` 최대값 × 10 ≤ 창),
  그리고 `pinvi.etl.definitions`를 in-process code location으로 실은 ephemeral instance에 문서를 실제 실행해
  storage `get_ticks`가 instigator 13개(schedule 7 + sensor 6)마다 창 안의 `after`를 받는지 단언한다(query
  문자열이 아니라 SQL 효과에 결박; 약 20초, dagster 비공개 경로 import는 docstring에 적어 두었다). CI `etl`
  워크플로는 이미 `admin_etl.py` 변경에 트리거된다.
- 게이트: api(`~/pinvi-fix-1-api`, Python 3.12, `pip install -e ".[dev]"`) `ruff check`·`ruff format --check`
  (448 files)·`mypy --strict app`(247 files) 통과, `pytest tests/unit` 1534 passed / 1 failed —
  `test_vendored_snapshot_matches_live_kor_travel_map`는 형제 체크아웃 `/mnt/f/dev/kor-travel-map`이 main `c4d17343`
  이 아니라 브랜치 `fix/admin-ui-ops-review-polish`(`0213b02e0`)에 있어 vendored 스냅샷과 어긋난 것이며 CI에는
  형제 체크아웃이 없다. etl(`uv.lock` 동일 venv: dagster 1.13.24·common `73e3ff8b`) `ruff check`·`pytest tests`
  통과(이 파일 5건 ~43초, 그중 storage 효과 테스트 ~20초).
- n150 실측(읽기 전용, `docker exec pinvi-api-latest python -`로 새 문서를 `127.0.0.1:11002/graphql`에 전송):
  04:11Z(iowait 21–28 %) 60초 client 1.921/0.123/0.148초, PinVi 운영 경로(`bounded_request` 2.0/10.0초)
  0.164/0.183/0.191초; 리뷰 재측정 07:47Z(load 11.5–14.7, iowait 61–65 %) tick 절반 첫 호출 7.955초 → 0.214/0.286초,
  07:50Z `runsOrError` 절반(시간 경계 없음) 16.291초 → HTTP 500(statement timeout) → 7.333초, 07:52Z 새 문서 warm
  0.162/0.157/0.118초. 모두 수정 전 같은 자리 15–37초/500. 창은 **읽는 행 수**의 상한이지 벽시계 상한이 아니다 —
  cold cache + iowait에서는 재시도가 있어도 10초 예산 안을 보장하지 못하며, 재구축 스모크는 정확히 그 상태(location
  대기 직후, 4시간 동안 `/admin/etl/summary` 호출 0건)에서 돈다. 재시도 경로 실측은 `docs/resume.md`의 커밋 시점
  기록을 본다.
- 그대로 둔 것(별도 과제): `/admin/provider-sync` 502(`FEATURE_SERVICE_BAD_GATEWAY`, Map dataset grid 투영,
  `provider_sync.py:74-84`)와 `kor_travel_map.status=degraded/dagster_status=unavailable`은 이 원인과 다르다 —
  **이 PR만으로 pair를 회전·재구축하지 않는다**(C6c는 `pinvi_provider_sync`에서 선다). 502는 다른 세션이 형제
  worktree `pinvi-fix-2`(브랜치 `fix/ops-grid-refresh-policy-provider-dataset-id`, `kor_travel_map_ops_projection.py`)
  에서 고치는 중이다. Map `c4d17343`의 `packages/kor-travel-map-api/src/kortravelmap/api/dagster_query_service.py:
56,73`은 같은 `ticks(limit: 3, statuses: [...])`(statuses 있음, afterTimestamp 없음)라 같은 instigator별
  `get_ticks` 무경계 경로다 — Map 측 수정은 `openapi.json`을 건드리지 않으므로 PinVi 재vendor 없이 같은 pair에
  실린다. Manager 검증기가 200/degraded를 실패로 보는 것은 Dagster 건강 게이트 역할이라 유지하되 기록만 남긴다.
  `job_ticks` 자체의 성장(Map 15–30초 sensor가 절반, 보존 `skipped: 7일`)은 Manager `config/dagster-shared/
dagster.yaml`·테넌트 측 조정 사안이고 Dagster UI 자체의 Overview 페이지는 같은 무경계 조회를 한다.
  `PINVI_ETL_SCHEDULES`(정적 5건)·`PINVI_ETL_SENSORS`(빈 목록)는 정의(schedule 7·sensor 6)보다 낡았다 —
  `docs/tasks.md` T-377(구 T-374)로 뺐다. `runsOrError` 절반은 여전히 시간 경계가 없다(`RunsFilter.createdAfter`가 있지만
  이번 범위 밖).

## 2026-10-13 (claude) — `/admin/provider-sync` 502: dataset grid 투영이 Map `ProviderRefreshPolicyRecord.provider_dataset_id`를 거부 (브랜치 `fix/ops-grid-refresh-policy-provider-dataset-id`)

t1013d 재구축(Map `c4d17343` + PinVi `97f2baf2`, Manager `ba35401a`) `_deploy_forward`의 Manager C6c
`run_pinvi_canonical_smoke`가 `/admin/provider-sync` → 502 `FEATURE_SERVICE_BAD_GATEWAY`("kor_travel_map dataset grid
형식이 올바르지 않습니다")로 빨갰다. pinvi-api 로그에는 원문 예외가 없었다.

- 원인(PinVi, persistent — **재vendor가 모델을 따라가지 않았다**): `apps/api/app/services/kor_travel_map_ops_projection.py`
  `_RefreshPolicy`(`_CanonicalModel`, `extra="forbid"`)에 `provider_dataset_id` 필드가 없다. 이 필드는 Map **#966
  `9bbb74d99`(2026-08-11, ADR-088, breaking `!`)**가 `ProviderRefreshPolicyRecord`에 required로 추가하면서
  `provider`/`dataset_key`를 required `str`에서 join 표시용 nullable·optional 필드로 바꾼 것이다 — 파일 생성
  `c30edc90c`(2026-06-13)에는 없었고(`git log c4d17343 -S provider_dataset_id -- provider_refresh_schema.py`는 9bbb74d99
  하나), PinVi `_RefreshPolicy`는 #387(`1b833ce8`, 2026-07-18)에서 그 시점 Map과 정확히 같게 만들어졌다. 이후 재vendor
  #443(2026-08-19, 삼중항 identity)·#574(2026-10-02)·#579(2026-10-13)가 스냅샷 바이트는 갱신했지만 이 모델은 한 번도
  따라가지 않았다 — 계약 게이트 `_REQUIRED_FIELDS`가 producer 방향(스키마 ⊇ PinVi가 읽는 필드)만 검사해서다. prod
  `ops.provider_refresh_policies`에 행이 없어 grid의 `refresh_policy`가 늘 null이라 잠복했고, Map #1312(ADR-108) migration
  `405_mois_freshness_sla`가 2026-10-13T03:12:49Z 배포 중 MOIS bulk(`provider_dataset_id=30`)에 첫 policy 행
  (`stale_after_minutes=57600`)을 INSERT하자 items[68]이 `extra_forbidden loc=('items', 68, 'refresh_policy',
'provider_dataset_id')`로 거부됐다 — 한 행이 75행 grid 전체를 502로 만든다. Map 응답은 자기 OpenAPI와 같으므로 Map
  `c4d17343` 결함·계약 변경이 아니고 재vendor도 필요 없다(스냅샷 핀 `54dbc8b1…` 불변). 교훈: 재vendor 절차에
  consumer 방향 게이트가 있어야 하고, ADR-088류 breaking 변경에는 consumer 체크리스트가 필요하다.
- 수정(코드 1 파일 `kor_travel_map_ops_projection.py`): `_RefreshPolicy`에 `provider_dataset_id: int = Field(ge=1)` 추가,
  `provider`/`dataset_key`는 스냅샷 required 목록대로 `str | None = None`. `_DatasetGridRow`의 기존 policy identity 검사에
  `provider_dataset_id` 일치를 넣고 provider/dataset_key는 값이 있을 때만 비교한다(새 규칙 추가 아님). `_contract_error`는
  ValidationError를 버리지 않고 `type at loc` 요약(`value_error`는 이 모듈의 규칙 문구 포함; 입력값·URL·ctx 제외, 최대
  5건)을 메시지에 싣고 **만들어지는 자리에서 `logger.warning` 한 줄**을 남긴다 — provider-sync·etl summary·pipeline
  detail·cancel 네 호출자가 모두 같은 로그를 얻는다(라우터별 로그는 두지 않았다). 502 응답 본문·
  `AdminProviderDatasetSummary.refresh_policy` passthrough(web 미소비)·PinVi OpenAPI는 그대로. etl summary의
  `_safe_error_message`는 120자 cap이라 loc이 둘 이상이면 summary `errors`에서는 잘려 보인다 — 전체는 로그에 있다.
- 테스트(효과 결박, 수정 전 빨강 확인): prod `/v1/ops/datasets` items[68] 실응답(비밀 없음)을
  `test_kor_travel_map_ops_projection.py` `_dataset_row_with_refresh_policy()`와
  `test_admin_etl_provider_sync_api.py` `_provider_item_with_refresh_policy()`/`_PolicyOpsClient`로 그대로 넣었다 — 기존
  픽스처는 둘 다 `refresh_policy: None`뿐이라 이 경로를 한 번도 밟지 않았다. 투영 성공·`provider_dataset_id==30` 보존,
  nullable provider/dataset_key 수용, identity drift 3종을 **규칙 문구**(`value_error at items.0 (refresh policy identity
must match the dataset row)`)로 거부(label만 보면 다른 계약 오류와 구분이 안 된다), 오류 메시지에 loc은 있고 입력값은
  없음, `/admin/provider-sync` 200에 policy 포함, `/admin/etl/summary`도 같은 픽스처로 `provider_dataset_count==2`·
  `kor_travel_map.errors`에 contract mismatch 없음. `test_kor_travel_map_ops_contract.py`에 **반대 방향 게이트**
  `test_consumed_model_accepts_every_snapshot_property`: `_CanonicalModel`을 쓰는 소비 스키마 **34쌍 전부**(dataset grid·
  pipeline overview/executions/detail·cancellation·Dagster 요약·PageMeta)에 대해 스냅샷 property ⊆ 모델 필드, 스냅샷
  enum/const ⊆ 모델 Literal, 스냅샷 nullable ⇒ 모델 nullable을 고정한다 — 이름만 같고 enum member나 nullability가 바뀐
  드리프트(9bbb74d99가 provider/dataset_key에 한 것이 정확히 이것)도 다음 재vendor 때 CI에서 먼저 빨개진다. `extra`
  단언은 두지 않았다(아래 결정 기록).
- 검증(n150 격리 스크래치 `~/ci-scratch/pinvi-fix-2`, 97f2baf2 fresh clone + 패치, 일회용 `python:3.12`,
  `--cpus 1 --memory 3g`, prod 컨테이너·핀·DB 무접촉; **GitHub CI가 머지 게이트**):
  - 수정 전(97f2baf2 + 첫 cut 테스트 패치만): unit `4 failed, 262 passed` — 새 투영 테스트 3건 + 반대 방향 게이트는
    `ProviderRefreshPolicyRecord-_RefreshPolicy` 1건만 빨강(나머지 12개 스키마 초록); integration
    `test_admin_provider_sync_projects_refresh_policy_record`가 prod와 같은 502 `FEATURE_SERVICE_BAD_GATEWAY` 본문으로
    빨강(`1 failed, 32 passed`).
  - 수정 후(리뷰 반영본, 2026-10-13 08:09~08:46Z): `ruff check .` 통과, `ruff format --check .` 통과, `mypy --strict app`
    247 files 통과; unit `test_kor_travel_map_ops_{projection,contract}.py` **287 passed**(반대 방향 게이트 34쌍 전부
    enum/nullability 포함 초록); integration `test_admin_etl_provider_sync_api.py` **33 passed**(9분 35초, testcontainers
    잔존 0); **full `pytest tests/unit`** `5 failed, 1557 passed, 9 skipped` — 실패 5건은 기지 환경 4건(아래) +
    `test_m05_activation_receipt::test_m05_signer_seals_checked_evidence_and_settings_accepts_it`. 다섯째는 main
    기록의 "1 error" 모듈(import 시 `git rev-parse`가 root 컨테이너의 dubious ownership으로 죽음)이 `safe.directory`로
    수집된 것이고, **패치 없는 97f2baf2에서도 같은 1건이 같은 사유로 실패**(`1 failed, 4 passed`)한다 — 환경이지
    회귀가 아니다. 이 변경이 닿는 모듈의 실패는 0.
  - CI 전체(unit·integration 4-shard·web/mobile/etl·contract-pin-consistency)는 CI만이 돌린다. main의 기지 환경 실패 4건
    = `test_api_image_provenance` 1, `test_backup_service` hotswap 1, `test_m05_legacy_rebaseline_receipt` 1,
    `test_m05_restore_drill` 1(2026-10 journal 기록) — CI unit job이 빨가면 이 집합과 대조하고 스크래치 수치만으로
    머지하지 않는다.
  - prod 읽기 전용 사전 검증: `docker exec -i pinvi-api-latest python -c`로 패치된 모듈 소스를 실행(컨테이너 파일
    무변경)해 저장해 둔 prod `/v1/ops/datasets` 응답(75행)을 넣으면 배포본 모듈은 `dataset grid contract mismatch`,
    패치본은 75행 반환·items[provider_dataset_id=30].refresh_policy.provider_dataset_id==30·stale_after_minutes 57600.
- cold-start·운영 수치(n150 읽기 전용 실측): Map code-server `kor-travel-map-dagster-code-server-latest` Created
  03:13:04.843Z → StartedAt 03:14:36.022Z(**92 s**); 웹서버 `127.0.0.1:12703 Connection refused` 창 03:12:10.958Z~
  03:13:58.400Z(**108 s**). Manager readiness 재시도 예산은 최대 6×(10 s timeout + 1 s) ≈ **66 s**이고 refused/timeout/
  503-readiness에만 적용된다 — 창이 예산보다 길다. 그래도 provider-sync 경로는 그 창에서 200이다: Map grid는 Dagster
  실패 시 `schedule_source_status=unavailable/error`로 degrade하고(`ops_dataset_schedule.py`
  `load_dataset_schedule_index`, c4d17343), PinVi `_DatasetsGridData`와 Manager `_validate_pinvi_provider_sync`가 그
  집합을 받는다. grid 지연 1.6 s cold / 0.08 s warm(75행, policy 1행) vs PinVi `pinvi_kor_travel_map_timeout_seconds`
  5 s×3회, Manager 10 s. 이 PR은 timeout·retry 값을 바꾸지 않으며 cold-start에 민감한 단계는 provider-sync가 아니라
  etl_summary다.
- 배포 의존성(적대 리뷰 HIGH): 설치된 Manager ba35401a의 `run_pinvi_canonical_smoke`는 `pinvi_etl_summary` →
  `pinvi_provider_sync` 순으로 돌고 첫 실패에서 raise하며, `_deploy_forward`는 스모크 **뒤에야** `pinvi_web`/`pinvi_dagster`를
  재생성한다. 과제 1(`/admin/etl/summary` pinvi.status=degraded·카운트 None — 200이라 재시도 없음, 검증기 거부)이
  PinVi에서 고쳐지기 전에는 이 PR만으로 chain17 pair 재구축은 같은 `C6c pinvi_etl_summary` 단계에서 다시 빨갛고 pinvi-web은
  0058369c에 남는다(known-red). 이 PR의 prod 효과는 머지 뒤 격리 스택 또는 수동 curl로 확인하고, chain17 전진은 과제 1 뒤다.
- 결정 기록(소유자, 열림): `_CanonicalModel.extra="forbid"`(#387의 canonical exact 설계 — `_DatasetPreviewCapability`가
  `Literal[20]`·`timeout 5.0`까지 값으로 고정)는 이 PR에서 바꾸지 않았다. `docs/integrations/kor-travel-map-rest-api.md`
  "의도적 비대상"(consumer는 exact property 집합·additionalProperties를 고정하지 않는다)과 memory
  consumer-no-contract-pinning은 `extra="ignore"` 쪽이고, 그러면 이번처럼 OpenAPI 바이트 변경 없이 데이터만 non-null이
  되는 경로도 막힌다. 반대로 forbid는 34개 모델 전체의 설계라 바꾸면 cancel typed-failure 판정(`_CancellationError`/
  `_CancellationRoot`)까지 함께 봐야 한다. 그래서 테스트는 `extra`를 단언하지 않는다(어느 쪽으로 정해도 반대 방향 게이트는
  그대로 선다) — 전환은 소유자 결정 뒤 별도 PR.
- 적대 리뷰 반영: A-MED1/B-HIGH2(원인 연대 정정 — journal·resume·테스트 주석), B-HIGH1(배포 의존성·resume 재작성),
  B-MED1(cold-start 수치), B-MED2(enum/nullability 게이트), B-MED3(CI 환경 실패 4건 명명·full unit 실행), A-MED2/B-LOW1
  (`extra=="forbid"` 단언 제거), A-LOW3(provider/dataset_key 기본값), A-LOW4(34쌍), A-LOW5/6/7(규칙 문구·생성 자리 로그·
  drift match), A-LOW8(summary 테스트), B-LOW2(tasks.md), B-LOW3(120자 cap). 기각 없음 — 단 A-MED2 (b) `extra="ignore"`
  전환은 위 결정 기록대로 보류. PR은 열지 않았다(커밋·푸시만).

## 2026-10-13 (claude) — Map admin OpenAPI 재vendor: Map main `c4d17343`(#1314; admin 바이트 변경은 #1312/ADR-108 `f81611dc`) — M05 회전 preflight 거부 해소

브랜치 `chore/revendor-map-admin-c4d17343`. Map `c4d17343e976fec38196438ad45480fc0cbd9e57` + PinVi
`e5c47028`(main) pair 회전이 Manager `rotate-pinned-pair`의 preflight에서 거부됐다:
`rotation pair contract admin digest differs from the Map revision: contract=ccec0fd0… map=54dbc8b1…`.

- 원인: Map #1312(ADR-108, MOIS 청크 적재)가 full/admin `openapi.json`에서 `POST /v1/ops/pipeline/requests`의
  409·502·503 응답 description 문자열 3개만 바꿨다. 경로·schema·query·security는 그대로다. user·service는
  `c4d17343`에서 byte 동일(`3a847c8a…`·`6677d41f…`)이라 기존 `11b811d9` 핀을 유지한다.
- preflight가 대조하는 것(Manager `scripts/m05_isolated_e2e.py` `rotation_preflight` → `_rotation_pair_digests`):
  대상 PinVi revision의 `contracts/kor-travel-map-m05-pair-provenance-v1.json`의
  `map.{admin,full,service,user}.openapi_sha256`을 대상 Map revision의 `packages/kor-travel-map-api/openapi.json`
  (admin·full 공통)·`openapi.service.json`·`openapi.user.json` 원본 blob sha256과 exact 비교한다. 회전 뒤 격리 e2e의
  `_pair`는 같은 blob에 `source_canonical_sha256`도 대조한다.
- 갱신(`docs/integrations/kor-travel-map-rest-api.md` 갱신 절차 5 + 생성기): admin 스냅샷을 Map `c4d17343`의
  `openapi.json`으로 byte-exact 교체(`54dbc8b1…`), `_kor_travel_map_snapshot_pin.py` commit/hash,
  `test_kor_travel_map_admin_contract.py` 이중 핀 리터럴, `scripts/generate_m05_pair_contract.py --write`로 pair 계약
  재생성(admin·full: openapi `54dbc8b1…`, canonical `f608ae6b…`, operation contract `c3a4bca1…`; service·user 무변경).
  description이 operation contract digest에 들어가므로 그 값도 바뀐다 — runtime Map `c4d17343`이 내는 문서와 같다.
- 검증(n150): 설치된 Manager(`ba35401a`, origin/main과 이 경로 diff 없음) driver `--rotation-preflight`를 읽기
  전용으로 직접 실행 — Map `c4d17343` + PinVi `e5c47028`은 같은 문구로 exit 1(재현), + 브랜치 head `3b6ea426`은
  exit 0. `contract-pin-consistency` 에뮬레이션(user·service·cache-target golden·alias golden 핀 커밋 byte 동일,
  service metadata sha)과 CI에 없는 admin byte 대조(`c4d17343`) 모두 PASS. 로컬에서 Manager `_pair` 식으로
  네 표면의 openapi·canonical digest를 Map blob과 다시 계산해 일치를 확인했다. CI api job parity(일회용
  `python:3.12`, `--cpus 1` — 같은 시각 geo `pg_dump`가 돌고 있어 제한했다): `ruff check`·`ruff format --check`·
  `mypy --strict app`(247 files) 통과, Map 계약 관련 9파일 93 passed/9 skipped. `pytest tests/unit`는 브랜치와
  main(`e5c47028`) 모두 4 failed/1513 passed/9 skipped/1 error로 실패 집합이 같다(`test_api_image_provenance` 1,
  `test_backup_service` hotswap 1, `test_m05_legacy_rebaseline_receipt` 1, `test_m05_restore_drill` 1,
  `test_m05_activation_receipt` 수집 오류 — 컨테이너 환경, 기존).
- 회전 순서: 이 PR이 PinVi main에 squash되면 **그 squash 커밋**으로 회전한다(미머지 브랜치 head 핀 금지 —
  squash 뒤 브랜치가 지워지면 이후 materialize가 그 커밋을 못 받는다). 계약 파일 내용이 같으므로 preflight
  결과도 같다. Map T-VN-40 receipt는 `pending`인 동안 `pinvi_commit`을 가질 수 없어(Map
  `tests/unit/test_vnext_contract_artifacts.py`) 이 변경으로 Map에 되쓸 것이 없다. `complete` 승격은 회전·재구축·
  paired live acceptance 뒤 Map 쪽 별도 PR이다.
- 그대로 둔 것: `docs/integrations/kor-travel-map-rest-api.md`의 admin 스냅샷 서술(`2845e142…`/`6419c133…`)은
  이전 재vendor 때부터 낡아 있다 — 핀 정본은 `_kor_travel_map_snapshot_pin.py`다. PR·머지·배포·회전은 하지 않았다.

- 적대 리뷰(2명 + HIGH/MED 반박 검증): HIGH 0, MED 3 — 모두 `docs/integrations/kor-travel-map-rest-api.md`(상단 2026-10-02 메모와 본문 2곳이 낡은 admin 핀 `d2935f46`/`2845e142·6419c133`을 서술, 갱신 절차에 pair contract 재생성 단계 없음) → 같은 브랜치에서 수정: 2026-10-13 메모 추가, 본문 리터럴을 핀 모듈 포인터로 교체, 갱신 절차 6단계 추가. LOW: CI `contract-pin-consistency`가 admin 스냅샷을 핀 커밋과 대조하지 않는 선재 공백(후속 과제), 헤드라인이 `c4d17343`을 ADR-108로 표기(수정).

## 2026-10-13 (claude) — T-372 weather 보존 요구 15일 → 7일 (ADR-073, 브랜치 `chore/weather-retention-7-days`)

소유자가 2026-10-13 `kor-travel-weather` 보존을 16일에서 7일로 줄였다. PinVi 요구도 7일로 낮춘다.
ADR-073을 추가해 ADR-068 결정 8과 게이트 G-3 임계를 개정했다. `pinvi_weather_retention_horizon_guard`의
`DEFAULT_MIN_RETENTION_DAYS`를 15에서 6으로 바꾸고(보존 7일에 하루 여유 — 리뷰 MED-1: KST 05:00 측정값은
보존이 정확히 7일이어도 대략 7일 + 5시간 − today−7 첫 행 시각이라 임계 7은 수집 공백 한 번에 거짓 실패한다)
경계 테스트(정확히 6일 통과, 5일 23시간 실패, 기본값 고정)를 더했다. 새 테스트 3건은 값을 7 또는 15로 바꾸면 실패하는 것을 확인했다. 결과: 7일보다 오래된 여행 일자의 날씨는 볼
수 없고 trip view는 그 날짜를 `no_data`로 조용히 표시한다(값을 KST 날짜로 슬라이스하므로 현재값이 옛 날짜에
섞이지 않는다 — `test_all_success_but_empty_marks_no_data`). 단건 `?asof=`는 동작을 바꾸지 않았다. 어제 이전은
원래부터 `no_data`다. 옛 "보존 2일" 주석과 API 문서의 "보존 15일", "보존 기간 이전" 서술을 실제 동작에 맞게 고쳤다.
UI 문구에는 보존 일수가 없다(일반 `no_data` 문구).

검증(로컬 WSL, n150 미사용): ETL `ruff check` + `pytest tests` 70 passed. API `ruff check`, `ruff format --check`(변경
파일), `mypy --strict app` 247 files clean, weather unit 42 passed, weather integration 5파일 42 passed(testcontainers
PostGIS). API 전체 unit은 돌리지 않았다(`test_m05_activation_receipt.py` 수집 오류는 이 변경과 무관한 subprocess 환경).
PR·머지·배포는 하지 않았다.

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

## 2026-10-06 — T-371 표준 API·ETL의 외부 frontend 의존 제거

Map1ba6/PinVi2a36 실제 paired 재구축에서 API·web은 통과했지만 마지막 ETL은 digest 고정된 `1.7.1-labs` frontend의 gRPC 종료로 다시 실패했다. 기존 여섯 서비스와 이전 generation은 정상 보존됐다. API·ETL은 labs 명령을 전혀 쓰지 않으므로 외부 syntax 지시자를 제거하고 BuildKit 내장 frontend로 빌드한다. [Docker 공식 frontend 설명](https://docs.docker.com/build/buildkit/frontend/)은 내장/외부 frontend의 차이를 설명한다. builder 버전은 실제 빌드 증거에 남기며 버전 독립적인 재현성을 주장하지 않는다. `COPY --parents`가 필요한 web은 기존 digest 고정을 유지한다. 설치·프로젝트 COPY·앱/ETL Python·provenance·Common 계약은 그대로다. 새 고정 후보의 두 FULL 연속 리뷰·제품 CI·실제 재구축/live는 후속 gate다. 앞선 세 실제 실패 원문을 성공으로 승격하지 않는다.

## 2026-10-05 — T-371 API·ETL Docker frontend digest 정렬

실제 paired rebuild 첫 시도는 PinVi API, 동일 pair retry1은 PinVi Dagster 이미지에서 `frontend grpc server closed unexpectedly`로 실패했다. 두 파일의 부동 `1.7-labs` frontend 대신 retry1에서 통과한 web의 `1.7.1-labs@sha256:b99fecfe…`와 같은 digest를 채택한다. 이는 parser 재현성을 보강하는 수정이며 gRPC 종료의 단일 근본 원인을 확정한 것으로 집계하지 않는다. 앱·ETL Python 로직·Common 계약·workspace COPY 규칙은 그대로다. [Docker 공식 syntax 계약](https://docs.docker.com/build/buildkit/frontend/)과 기존 web 지시자의 digest를 따르며, 새 고정 후보의 두 FULL 연속 리뷰·CI·실제 재구축으로 확인한다. 기존 실패와 운영 여섯 서비스 보존은 검증 기록에 분리한다. 운영 전환·live·merge는 아직 미완료다.

## 2026-10-05 — T-371 Map paired 재구축·공통 HTTP (진행 중)

[공통 Dagster 가이드](runbooks/common-dagster.md)에 따라 Common bounded HTTP를 PinVi API에 적용했다. JSON 객체 계약과 기존 공통 UI·ETL을 유지한다. Map 신규 관리자 snapshot 재vendor·M05 pair 갱신 후 2인 독립 리뷰·실제 paired 재구축·live·CI·PR merge를 수행한다. [검증 기록](reviews/common-map-rebuild-2026-10-05/README.md)에 실패와 성공을 분리한다.

적대적 리뷰가 발견한 요청 client 정리 지연에 별도 50ms 예산을 적용했다. 결과·원래 예외·취소를 보존하고 요청별 client를 재사용하지 않는다. 정리 실패 로그에는 연결/인증 값을 남기지 않는다. 정상·시간 초과·연결 오류·취소 회귀를 포함한 probe 31건과 strict mypy 247 PASS. 후속 리뷰가 발견한 손상 repository·필수 collection 누락도 fail-closed한다. 응답 name/location을 selector와 비교하고 다른 서비스의 metadata를 반환하지 않는다. 정상 빈 collection은 허용한다. 후속 immutable 2인 FULL 리뷰·exact CI·paired 실제 재구축·live gate는 아직 미완료다.

## 2026-10-05 — T-370 Common Dagster 복구·메모리·Admin UI

PinVi 46305d44/Common dev.6의 두 독립 post-fix PASS, N150 실제 PostgreSQL16/Alembic0102/API/GraphQL/Chromium·Firefox 4PASS를 [검증 기록](reviews/common-dagster-2026-10-05/README.md)에 보존했다. ETL67/APIfocused28/Web172/CommonUI50 및 strict mypy247·build PASS. API전체의 기존 로컬 Map freshness1실패는 vendor bytes base==candidate로 구분했다. 최초 live 준비 실패와 P1 autodiscovery 수정도 별도 원문으로 보존하며 마지막 성공에 합산하지 않는다.

Linux CodeGraph source impact 조회·최종 sync/status를 실행했다. 별도 namespace로 고정 dev port를 사용하여 host 운영 충돌을 피했다. shared 운영 정책·worker kill·RSS 실측은 NOT_RUN. 인간 trunk 미커밋 파일은 보존했다. 최종 문서/ready gate 이후 Common #27과 PinVi #575를 순서대로 merge한다.

# journal.md — 작업 일지 (역시간순)

가장 위가 가장 최근. 새 엔트리는 위에 append.

## 2026-10-02 (claude) — Map OpenAPI 재vendor: Map의 weather 표면 삭제(Map ADR-105) 수용

브랜치 `chore/map-drop-weather`. Map main(#1293 머지 커밋)
`11b811d91eadf177d2a52319945e6c283b62dbe6`의 `openapi.user.json`/`openapi.service.json`/`openapi.json`을
byte-exact vendor했다(user `3a847c8a…`, service `6677d41f…`, admin `d2935f46…`).

- Map 의미 diff(Map main 대비): user에서 weather 경로 5개·schema 13개, `BeachPublicView.latest_weather`,
  `FeatureSummary.weather_summary` 삭제; service에서 `/v1/features/weather/batch`와 batch schema 10개 삭제;
  full에서 admin weather 경로 2개와 `AdminFeatureMapItem.weather_summary` 추가 삭제. 추가된 것은 없다.
- Pinvi는 T-365에서 Map weather 경로 호출을 이미 지웠다(ADR-068). 남은 소비는 공개
  `PublicBeachView.latest_weather`(pydantic + zod)와 `_CONSUMED_FIELD_CONTRACTS`의 한 줄뿐이라 함께 걷어냈다.
- 핀: user `_UPSTREAM_COMMIT`/`_SNAPSHOT_SHA256`, service provenance(`map_release_revision`·
  `service_openapi_sha256`)와 그것을 리터럴로 들고 있는 세 계약 테스트·`api.yml` wheel 단언·`.env.example`,
  admin `_kor_travel_map_snapshot_pin.py`와 이중 핀 리터럴. M05 pair 계약은
  `scripts/generate_m05_pair_contract.py --write`로 재생성.
- **배포 결합**: cache-target sync 또는 feature-reference reconciliation을 켠 환경에서는 env
  `PINVI_KOR_TRAVEL_MAP_CACHE_TARGET_EXPECTED_OPENAPI_SHA256`/`..._FEATURE_REFERENCE_RECONCILIATION_EXPECTED_OPENAPI_SHA256`
  (+`EXPECTED_SOURCE_REVISION`)이 vendored service 핀과 같아야 기동한다(둘 다 기본 off, cache-target sync는
  production 금지). 그 경우 env도 함께 바꾼다. M05 pair 계약 digest가 바뀌었으므로 Manager pair도 weather 삭제
  Map과 이 Pinvi를 함께 핀해야 한다.
- 핀은 미머지 Map 브랜치 head다. Map PR이 squash merge되면 merge commit으로 다시 핀한다(bytes가 같으면
  revision 문자열만 바뀐다).
- 그대로 둔 것: `apps/web/e2e/trip-feature-resolution-live-mutating.live.ts` 첫 시나리오는 T-365 이후 이미
  구식(Map weather batch 호출을 기대)이다 — live env 게이트 뒤라 CI에 걸리지 않고, 이번 변경과 무관하다.
  두 번째 시나리오의 "Map weather 경로 호출 0회" 단언은 회귀 가드로 유지한다.
- 게이트(n150, 일회용 `python:3.12` 컨테이너, `apps/api` CI api job과 같은 설치·명령, 브랜치 `8b2d33d2` vs
  main `83f00171`): ruff check·ruff format·`mypy --strict app` 둘 다 통과. `pytest tests/unit`는 둘 다
  4 failed / 1492 passed / 9 skipped이고 실패 4건이 같다(`test_api_image_provenance` 1, `test_backup_service`
  hotswap 1, `test_m05_activation_receipt` 1, `test_m05_legacy_rebaseline_receipt` 1 — 컨테이너 환경, 기존).
  계약 테스트(user/service/admin/M05 pair 파생)는 브랜치에서 전부 초록. web typecheck는 돌리지 않았다 —
  `latest_weather` 소비처가 `packages/schemas` 정의 외에 없다(grep).

## 2026-09-30 (claude) — PinVi schedule 7개를 코드에서 RUNNING으로 선언(D4, 소유자 지시)

소유자 지시("pinvi 스케쥴 켜"). 배포 변경 없음 — 코드 정본만 바꿨다.

- `apps/etl/pinvi/etl/schedules.py`: schedule 7개 전부 `default_status=DefaultScheduleStatus.RUNNING`.
  공유 `dagster_shared` instance는 이력을 새로 시작하므로 DB에서만 켠 상태는 옮겨지지 않는다(D4).
- `test_instigator_default_status_is_the_production_state`(schedule 전부 STOPPED 단언)를
  `test_every_instigator_declares_running_in_code`로 교체: 모든 schedule·sensor가 RUNNING을 선언하고,
  개수 하한(schedule 7, sensor 1)으로 빈 repository의 항진명제 통과를 막는다. origin/main의
  `schedules.py`로 돌려 한 번 빨갛게 만든 뒤 초록 확인(n150, CI-parity 설치).
- **운영 준비 상태(n150 읽기 전용 조회, 2026-09-30).** 운영 code-server(`DefaultRunLauncher`라 run이 이
  프로세스 자식으로 돈다)의 env에는 `PINVI_DATABASE_URL`만 있고 `DATA_GO_KR_SERVICE_KEY`와
  `PINVI_KOR_TRAVEL_WEATHER_BASE_URL`이 없다(Manager compose `pinvi-dagster-code-server` environment).
  그래서 `kasi_special_days`·`trip_day_rise_sets`·`weather_retention_horizon`은 켜는 즉시 resource
  EnvVar 해석에서 실패한다. 나머지 4개(email/telegram outbox, PII retention, location-log archive)는
  전부 읽기 전용 집계(dry-run)이며 운영 DB에서 같은 SQL을 READ ONLY로 돌려 통과했다(대상 0건).
  ETL은 메일·텔레그램을 보내지 않는다 — outbox를 세기만 한다. env 보강은 Manager 쪽 작업이다.

## 2026-09-30 (claude) — 공유 Dagster plane 준비 리뷰 반영: CI도 lock에서, 설치 도구 고정, `__ASSET_JOB` 예외 명시

적대 리뷰(같은 브랜치 `feat/dagster-shared-stage0`) 반영. 배포 변경 없음.

- **CI sanity가 lock에서 설치.** `etl.yml`의 sanity job이 `pip install -e ".[dev]"`(하한만 보고 CI 시점 최신)
  대신 이미지와 같은 경로를 탄다 — `uv export --locked --extra dev` → `pip install --no-deps -r` →
  `pip install --no-deps -e .` → `pip check`. ETL 테스트가 API의 GraphQL 조회를 검증하므로
  `apps/api/app/services/admin_etl.py`도 이 workflow의 paths에 넣었다.
- **`__ASSET_JOB`은 instance 기본값을 받는다(알려진 한계).** asset UI Materialize/backfill은 암묵 job
  `__ASSET_JOB`으로 돌고 tag가 없다 — 공유 instance에서는 3600초가 아니라 Manager의 21600초다. 공유
  기본값은 Manager 소유라 바꾸지 않았다. `run_tags.py`·`docs/architecture/dagster-etl-bridge.md` §4.1에
  적고, 테스트는 `__` 이름을 건너뛰던 것을 "tag 없는 job 집합 == {`__ASSET_JOB`}" 단언으로 바꿨다.
- **설치 도구 고정.** Dockerfile의 `pip install --upgrade pip` → `pip==26.2.1`; `-e .`의 build isolation은
  `--build-constraint apps/etl/build-constraints.txt`(hatchling 1.32.4와 그 의존성 `==`). `[tool.uv]
required-version = "==0.11.21"` — 이미지 uv 태그·CI uv와 테스트로 묶었다.
- **location 이름은 설정.** `PINVI_DAGSTER_LOCATION_NAME`(기본 `pinvi.etl.definitions`). 기본값은
  `workspace.yaml`의 `location_name`, `pyproject [tool.dagster].module_name`, 이미지 CMD의 `-m`에 테스트로 묶였다.
- **GraphQL 스키마 검증.** `apps/etl/tests/test_admin_probe_graphql_schema.py`가 API의 live query를 lock의
  `dagster_graphql` 스키마로 `validate(parse(query))`한다(API 환경에는 dagster가 없다).
- **rebuild가 옮기는 전이 패키지(기록).** lock 설치로 바뀐 뒤 다음 rebuild는 dagster 계열 외에 전이 패키지
  약 10개를 **lock 값으로 되돌린다** — 이전 이미지는 빌드 시점 최신을 받았기 때문이다(리뷰 목록):
  starlette 1.7.0→1.6.0, uvicorn 0.54.0→0.53.0, multidict 7.0.0→6.9.0, graphql-core 3.2.13→3.2.12,
  mako 1.4.3→1.4.1, filelock 4.0.4→4.0.1, platformdirs 4.12.0→4.11.11, pytz 2026.4→2026.3.post1,
  watchfiles 1.3.0→1.2.0. 의도한 결과다(이미지 = lock). `uv lock --upgrade`로 따라 올리지 않았다 — 그건
  목표 버전 세트 밖 패키지까지 움직이는 별도 변경이다.

## 2026-09-29 (claude) — 공유 Dagster plane 준비: 이미지가 `uv.lock`의 정확한 버전만 설치, 조회를 PinVi location으로

계획: `F:\dev\handoff\dagster-shared-plan.md`(Stage 0 #0.3, Stage 3 #3.2, D4). 배포 변경 없음.

- **Stage 0 — 버전 고정.** n150 실측으로 `apps/etl/uv.lock`은 dagster 1.13.23인데 운영 이미지는 1.13.24였다
  — Dockerfile의 `pip install -e .`가 pyproject 하한(`dagster>=1.9`)만 보고 빌드 시점 최신을 받았다. 공유
  plane에서 code-server가 host보다 새 dagster를 돌리면 Dagster 호환 정책 밖이다.
  - lock을 목표 세트로 갱신: dagster/-webserver/-graphql/-pipes/-shared 1.13.24, dagster-postgres 0.29.24
    (그 밖의 목표 패키지 — pydantic 2.13.5, psycopg2-binary 2.9.13, asyncpg 0.31.0, grpcio 1.84.0,
    SQLAlchemy 2.0.54 — 는 이미 lock에 있던 값).
  - Dockerfile: 다이제스트 고정 `ghcr.io/astral-sh/uv:0.11.21`에서 `uv` 바이너리만 가져와
    `uv export --locked --no-dev --no-emit-project`로 설치 목록을 만들고, `pip install --no-deps -r` →
    `pip install --no-deps -e .` → `pip check`. pyproject와 lock이 어긋나면 export가 실패해 빌드가 선다.
    hash 모드는 git 의존성(python-kasi-api) 때문에 쓸 수 없다.
  - 테스트 `apps/etl/tests/test_dagster_version_lock.py`: lock COPY, `export --locked`, 모든 앱 pip
    install의 `--no-deps`, `pip check`, lock 안 Dagster 코어 패키지가 한 릴리스인지.
- **Stage 3 #3.2 — 조회 범위.** `apps/api/app/services/admin_etl.py`의 live query가
  `repositoriesOrError`/필터 없는 `runsOrError`에서
  `repositoryOrError(repositorySelector)` + `runsOrError(filter: .dagster/repository=__repository__@pinvi.etl.definitions)`로
  바뀌었다. 지금의 PinVi 전용 webserver에서도 같은 결과(n150 운영 12802에 읽기 전용으로 두 조회를 실행해
  `Repository`/`Runs` 확인). location 상수는 `apps/etl/workspace.yaml`에 테스트로 묶였다.
- **job tag.** 모든 PinVi job이 `dagster/max_runtime=3600`을 싣는다(`pinvi/etl/run_tags.py`). 공유 instance의
  `max_runtime_seconds`는 테넌트 공통값이라 PinVi 상한은 job tag로만 남는다. 자체 instance의
  `dagster.yaml` 값과 테스트로 같게 묶었다.
- **D4 — instigator 상태.** n150 운영 webserver 읽기 전용 조회: `pinvi_run_failure_sensor`만 RUNNING
  (코드 `default_status=RUNNING`), schedule 7개 전부 STOPPED(코드 기본값과 같음). DB에만 있는 override가
  없으므로 코드 변경은 필요 없었다. 그 상태를 `test_instigator_default_status_is_the_production_state`로
  고정했다. **참고:** schedule 7개(email/telegram outbox, PII retention 등)는 운영에서 한 번도 켜진 적이
  없다 — 켤지는 별도 결정이고 이 변경의 범위가 아니다.

## 2026-09-28 (claude) — app compose의 `app-dagster`가 instance storage를 받지 못해 항상 unhealthy였던 것

Manager M05 격리 실행이 `--profile etl up --wait app-dagster`에서 `container … dagster is unhealthy`로
멈췄다(p3·p4·p8). M05가 마지막으로 통과한 것은 2026-09-07, #558 이전이다.

- 원인: #558(839e9984)이 `apps/etl/dagster.yaml`을 이미지 `DAGSTER_HOME`에 구워 instance storage를
  `PINVI_DAGSTER_PG_URL`의 PostgreSQL로 옮겼다. 운영 Manager compose는 그 env(공용 instance의
  `pinvi_dagster`)를 주지만 PinVi 자신의 `infra/docker-compose.app.yml` `app-dagster`는 env도
  database도 없었다.
- 재현(n150 일회용 project `pinvi-dagster-probe-c1b655b6`, 이미지
  `m05i-pinvi-ff2c…-dagster:latest`(rev fd07903f, isolated), origin/main compose, Manager와 같은 모양의
  무작위 owner/app/migrator 비밀번호): webserver가 기동 중
  `dagster._core.errors.DagsterInvalidConfigError: … Error 1: Post processing at path root:postgres_url of
original value {'env': 'PINVI_DAGSTER_PG_URL'} failed: … PostProcessingError: You have attempted to fetch
the environment variable "PINVI_DAGSTER_PG_URL" which is not set.`로 죽고 restart loop에 빠진다.
  compose `--wait`는 105초에 `container … is unhealthy`, exit 1.
- 수정:
  1. `app-dagster-db-init`(profile `etl`, app-postgres와 같은 핀 postgis image, `app-db-runtime-role`
     성공 뒤) — 새 `infra/postgres/bootstrap-pinvi-dagster-db.sh`가 `pinvi_dagster`(template0)와 그것만
     소유하는 login(`PINVI_DAGSTER_DB_USER`, 기본 `pinvi_dagster_app`)을 멱등하게 만들고 검증한다.
     입력 단계에서 bootstrap owner·M05 네 role과 같은 login, `pinvi`/`postgres`/template DB 이름을
     거부한다(exit 2). 다른 role 소유의 기존 database는 **아무것도 바꾸기 전에** 거부한다(exit 3).
     끝에 login 속성(NOSUPERUSER…NOINHERIT), membership 없음, 다른 database 소유 없음, owner 밖의
     권한 없음(PUBLIC 회수), 앱 DB CONNECT 없음을 확인한다(exit 3). psql에 넘기는 변수는 Dagster
     login·password·database와 읽기 전용 CONNECT 검사의 앱 DB 이름뿐이다 — M05 role을 SQL에서
     이름 붙여 바꿀 수 없다.
  2. `app-dagster`가 그 one-shot을 `service_completed_successfully`로 기다리고 `PINVI_DAGSTER_PG_URL`을 받는다.
  3. 비밀번호: `PINVI_DAGSTER_DB_PASSWORD` → 없으면 `PINVI_APP_DB_PASSWORD` → smoke 기본값. 두 값은
     어차피 app-dagster 한 컨테이너에 같이 들어간다. Manager M05 driver는 app DB 비밀번호를
     무작위로 주므로 **Manager 변경 없이** 무작위 비밀번호가 된다(owner·migrator 비밀은 app-dagster에
     풀리지 않는다 — 테스트). 그 기본값에서 두 login은 **권한으로만** 갈리고 자격증명은 같다 — app
     비밀번호를 가진 쪽(app-api)은 Dagster login으로도 붙는다. 운영은 아예 app role이
     `pinvi_dagster`를 소유하므로(Manager `kor-travel-shared-db-init-pinvi`) 운영보다 약해진 것은
     아니다. 자격증명까지 가르려면 `PINVI_DAGSTER_DB_PASSWORD`를 따로 준다.
  4. `app-dagster` 볼륨을 `DAGSTER_HOME` → `DAGSTER_HOME/storage`(compute log·local artifact)로 옮겼다.
     named volume은 처음 만들어질 때만 이미지 내용을 복사하므로, `DAGSTER_HOME`에 붙이면 구운
     `dagster.yaml`의 옛 사본이 남고 #558 이전에 만든 볼륨에서는 instance가 SQLite로 뜬다.
  5. dev compose(`infra/docker-compose.yml`)에도 같은 결함의 다른 모양이 있었다 — `DAGSTER_HOME`이
     `/opt/pinvi/.tmp/dagster`라 구운 `dagster.yaml`을 읽지 않고 **조용히 SQLite**로 떴다(unhealthy가
     아니다). `dagster-db-init`(dev superuser로 `pinvi_dagster` 생성) + `PINVI_DAGSTER_PG_URL` +
     `DAGSTER_HOME=/opt/pinvi/.dagster` + storage 볼륨으로 맞췄다. dev는 host network·고정 포트라
     n150에서 띄우지 않았다(compose 해석·테스트까지만).
  6. `deploy-node.sh`: 재사용 모양 검사가 `app-dagster-db-init`을 `app-db-runtime-role`과 같은 one-shot
     증명(Compose service·exited/created·핀 image)으로 최대 1개 받는다(처음엔 Dagster profile을 봉인한
     stack에서만 받았다 — 아래 리뷰 반영 1). 증명 함수를 service 인자로 일반화했다
     (`fresh_stack_one_shot_container_proof`).
  7. CI: 새 스크립트·dev compose·`apps/etl/dagster.yaml`·`apps/etl/Dockerfile`(새 테스트의 입력)을
     `api.yml` PR/push paths·aggregate api 블록·`bash -n` 목록에 넣었다.
- live(같은 project, 이 브랜치 compose, Dagster 전용 비밀번호 없이): 93초에 healthy.
  `repositoriesOrError` → `RepositoryConnection`(`pinvi.etl.definitions`), instance info의 run/event
  log/schedule storage가 `Postgres*Storage`. `pinvi_dagster` owner `pinvi_dagster_app`, ACL
  `{pinvi_dagster_app=CTc/…}`, Dagster 테이블 22개(`alembic_version` 29b539ebc72a 포함) 전부 그 login
  소유, 앱 DB `pinvi`에는 `public.alembic_version`이 없다. CONNECT 교차(Dagster→pinvi, app→pinvi_dagster)
  모두 `f`이고 실제 접속도 `User does not have CONNECT privilege`로 막힌다. M05 sealed verifier는
  `canonical`. 두 번째 `up`에서 one-shot이 다시 돌아 exit 0(멱등). 거부 case: Dagster login=`pinvi_app` →
  exit 2, 다른 role 소유 database → exit 3(그 database ACL은 그대로), Dagster login에 앱 DB CONNECT를
  주면 → exit 3, 회수 뒤 exit 0. teardown 뒤 컨테이너·볼륨·네트워크·/tmp 0건.
- 테스트: 새 `apps/api/tests/unit/test_compose_dagster_storage.py`(compose를 Compose처럼 보간해 app-dagster
  DSN과 one-shot의 login·password·database가 같은 값으로 풀리는지, env 이름이 구운 dagster.yaml이 읽는
  이름인지, 볼륨이 구운 설정을 가리지 않는지, fake psql로 bootstrap 분기), M05 role wiring(Dagster
  one-shot이 psql에 넘기는 변수 집합), deploy-node 두 프로세스 테스트에 `dagster-storage-*` 6 case.
  실행(n150 일회용 `python:3.13`, `--network none`, 비root): unit 전체 1473 passed / 9 skipped /
  3 failed / 1 collection error — 넷 다 origin/main에서도 같다(docker 바이너리·git checkout 부재 등 환경).
  빨강: 새 파일 26건 전부, `dagster-storage-*` 6건, role wiring 1건이 origin/main compose·스크립트로
  빨갛다(처음엔 입력 거부 3건이 "스크립트를 못 열어도 sh가 2로 끝나는" 우연으로 초록이어서 메시지까지
  보게 고쳤다). `apps/etl/tests/test_dagster_topology.py` 5 passed. ruff 0.16.4 check·format(apps/api) 통과,
  `sh -n`/`bash -n` 통과.
- 리뷰 반영(같은 브랜치). 두 MED는 모두 `deploy-node.sh`의 실패 경로가 exited `app-dagster-db-init`
  (owner 비밀번호를 env에 든다)을 남겨 재시도를 수동 `docker rm` 전까지 막는 것이었다.
  1. 재사용 모양 검사가 profile 0으로 봉인한 stack의 그 one-shot을 거부했다. 그런 stack에서
     `dagster` 명령이 실패하면 app-dagster는 기록한 ID로 지워지지만 one-shot은 남고 재봉인도 되지 않아
     `dagster`·`up`이 둘 다 막혔다. → 봉인된 profile과 상관없이 같은 one-shot 증명으로 받는다
     (`app-db-runtime-role`과 같다). 그 증명의 핀 image는 profile 0의 resolved config에 없으므로
     `fresh_stack_pinned_image_id`가 모델 전체(`compose --profile '*' config`)에서 찾는다 — 봉인하는
     effective digest는 그대로 profile을 따른다.
  2. 실패한 fresh `deploy`의 `cleanup_failed_fresh_stack`이 profile 없이 `down`했다. → `compose
--profile '*' down --volumes --remove-orphans`. n150 실측(Compose v5.2.0): app-dagster를 ID로 지운
     뒤 profile 없는 `down -v --remove-orphans`는 exit 0인데 `app-dagster-db-init`(exited) 컨테이너 1개와
     `app-dagster` 볼륨 1개를 남겼고(볼륨은 이 브랜치 전에도 남았다), `--profile '*'` down 뒤에는
     컨테이너·볼륨·네트워크 0건이었다.
  3. (LOW) bootstrap의 변경 전 검사가 database만 봤다 — 예약 이름 밖의 기존 role(restore·hotswap
     role 등)을 Dagster login으로 주면 ALTER ROLE이 그 role의 비밀번호·속성을 바꾼 **뒤에야** 끝의
     격리 검사가 exit 3을 냈다. → 같은 이름의 role이 이미 있으면 끝의 검사와 같은 role 모양(LOGIN,
     특수 속성·NOINHERIT 위반 없음, membership 없음, 다른 database 소유 없음, 앱 DB CONNECT 없음)일
     때만 받고, 아니면 아무것도 바꾸기 전에 exit 3.
  4. (LOW) 문구: 앱 DB와 가르는 이유는 `alembic_version` 이름 충돌이 아니다(PinVi 것은
     `app.alembic_version` — `version_table_schema="app"`). 실제 이유 — Dagster가 첫 기동에 테이블을
     스스로 만드는데 M05 runtime login은 `pinvi`에 만들 수 없고(n150 PG 16.9 실측: database·public
     schema CREATE 모두 `f`), Dagster 테이블을 M05 소유·백업·복원·hotswap 범위 밖에 두며, 운영도 같은
     `pinvi_dagster`로 가른다 — 로 compose·스크립트·runbook·테스트 문구를 고쳤다. "격리"는 권한
     분리이고 기본값에서 자격증명은 app과 같다는 것도 적었다(위 3). `docker-app.md`의 Dagster 문단은
     마이그레이션 정책의 "이유:" 목록 뒤 §7.1로 옮겼다. `apps/etl/dagster.yaml`(#558) 머리말에도 같은
     `alembic_version` 이유가 남아 있지만, 이미지 입력을 건드리지 않으려고 이 브랜치에서는 고치지 않았다.
  - live 2차(n150 일회용 project `pinvi-dagster-probe-35b219da`, 같은 m05i 이미지 rev fd07903f — 이
    브랜치는 이미지 입력을 바꾸지 않는다, Manager와 같은 무작위 owner/app/migrator 비밀번호,
    Dagster 전용 비밀번호 없음): `--profile etl up --detach --no-build --wait app-dagster` **exit 0**,
    40초. healthy, `RepositoryConnection`, run/event log/schedule storage `Postgres*Storage`, Dagster
    테이블 22개 전부 `pinvi_dagster_app` 소유, CONNECT 교차 `f`, M05 sealed verifier `canonical`,
    두 번째 `up --wait` exit 0. 기존 role 거부: 앱 DB CONNECT를 가진 role·`pinvi_app`의 member·NOLOGIN
    role·CREATEDB role을 Dagster login으로 주면 전부 exit 3이고 그 role의 비밀번호 hash·속성이 그대로,
    Dagster database도 만들어지지 않았다. 새 login + 다른 role 소유 database → exit 3(role 미생성,
    ACL 그대로), 같은 login + 다른 database 이름 → exit 3, 실제 Dagster login에 앱 DB CONNECT →
    exit 3(비밀번호 그대로), 회수 뒤 exit 0. `app-dagster-db-init`의 핀 image는 실제 Compose의
    `--profile '*' config`로 풀리고 profile 없는 config로는 풀리지 않는다(`compose-image-reference` exit 2). teardown 뒤 컨테이너·볼륨·네트워크·/tmp 0건.
    1차 live의 `up --wait` 종료 코드는 기록하지 않았다(healthy 93초만 적었다) — 2차가 그 자리를 채운다.
    Manager driver의 실제 순서(`docker-app.sh build/up` → `--profile etl up --detach --build --wait
app-dagster`)와 deploy-node 경로는 live로 돌리지 않았다(deploy-node는 fake docker 테스트). 인수
    증거는 이 커밋을 포함한 PinVi pin의 다음 M05 격리 실행이다.
  - 테스트: 두 프로세스 재사용 테스트의 `dagster-storage-without-profile`을 거부 → 수용으로 바꾸고
    (profile 0 봉인 + exited one-shot + 남은 `app-dagster` 볼륨), profile 0에서도 증명이 도는지
    `dagster-storage-without-profile-foreign-image`(거부)를 더했다. 새
    `test_failed_fresh_stack_cleanup_removes_profile_one_shots` — fake docker의 `down`이 Compose처럼
    켜진 profile의 service만 걷는다. fake psql로 foreign role 거부(변경 전 멈춤)와 변경 전 probe의
    role 모양 절, role wiring은 `:'app_db'`의 두 쓰임이 모두 CONNECT 조회인지 본다.
- 사용자 질문("dagster code server도 프로젝트간 통합하는거 맞지?")에 대한 사실: Manager
  `docs/platform-topology.md` §7(2026-09-19 결정)의 목표는 **webserver·daemon·instance storage
  (`dagster_shared`)를 공용**으로 하고 **code-server는 프로젝트별로 분리 유지**하는 것이다(프로젝트마다
  Python 의존성이 달라 한 gRPC 프로세스에 올릴 수 없다). 지금은 1단계(프로젝트별 code-server 분리)까지만
  됐고 `dagster_shared`·공용 11001/11002는 없다 — n150에서 PinVi·Map·geo·weather·airport가 각자
  webserver/daemon/code-server를 돌린다(2026-09-28 `docker ps`). 이 수정은 PinVi 자체 격리 stack의
  storage만 다룬다.

## 2026-09-28 (claude) — fresh deploy 의존성 image 증명이 app-postgres에서 죽던 것

2026-09-27 항목의 "별건"을 고쳤다.

- 증상: `deploy-node.sh`의 `fresh_stack_dependency_image_proof`는
  `api_image_provenance.py compose-image-reference --service app-postgres|app-rustfs|app-rustfs-init`을
  부르는데, CLI가 `--service`를 argparse `choices`(`app-api`/`app-web`/`app-dagster`)로 묶어
  exit 2 `invalid choice`로 끝났다. fresh deploy는 migration 뒤 상태 봉인
  (`write_fresh_stack_state` → `capture_fresh_stack_migration_proof`)에서 항상 멈췄다.
  n150에서 origin/main `fd07903f`의 rendered compose로 재현했다.
- 수정: 고정 목록을 없앴다. 받는 service는 stdin의 resolved compose가 정하고, 문서에 없는
  service는 `_compose_service`가 그대로 거부한다(exit 2). runtime attestation은
  `api-image-provenance.sh`의 `app-api|app-web|app-dagster` guard를 그대로 쓴다.
- 핀 image는 digest reference다. n150(Docker 29.6.1, containerd snapshotter)에서
  `docker image inspect --format '{{.Id}}' <repo>@sha256:<d>`는 `sha256:<d>`를 돌려주고, 같은
  image로 도는 컨테이너의 `.Image`와 같다 — 뒤 단계(image ID 동등, rustfs-init `exited 0`)는
  digest reference로 동작한다.
- 테스트: CLI 단위 1건 + checked-in compose의 핀 image와 fake docker로 실제
  `fresh_stack_dependency_image_proof`를 도는 shell 테스트 4 case(sealed/absent/drift/init-failed).
  origin/main 스크립트로는 5건 모두 실패, 이 브랜치로는 통과.
- 리뷰 반영(같은 브랜치). 이 수정으로 한 달 동안 닿지 않던 봉인 뒤 단계가 처음 열린다 —
  `migrate`는 이제 실패 정리(`compose down --volumes`) 대신 봉인된 스택을 남긴다. 그 다음
  standalone `up`/`dagster`를 막던 두 결함을 같이 고쳤다.
  1. `require_reusable_fresh_stack_contract`가 effective compose digest를 runtime image 결박
     (`PINVI_*_IMAGE`/`PINVI_*_IMAGE_DIGEST` export) **전에** 계산했다. 봉인값은 결박 **뒤**에
     계산되므로 새 프로세스의 `up`/`dagster`는 항상 "fresh stack state does not match"로 거부됐다
     (리뷰가 n150에서 같은 compose를 결박 전/후로 render해 hash가 다름을 확인). `deploy`는 한
     프로세스라 가려졌다. → digest 전에 `fresh_stack_runtime_image_proof`로 같은 순서로 결박한다.
  2. runtime을 띄운 `compose up`은 `app-db-runtime-role` one-shot(app-api·app-dagster가
     `service_completed_successfully`로 기다린다)을 exited로 남기는데, 재사용 모양 검사가 그것을
     "unexpected Compose service"로 거부했다. → 그 service를 최대 1개 허용한다. 종료 코드는 보지 않는다 —
     다음 `compose up`이 one-shot을 다시 돌려 성패를 가른다. 다른 모르는 service는 여전히 거부한다.
     (처음엔 label만 봤다 — 2차 리뷰 반영 1 참고.)
  - 테스트: 두 프로세스 테스트 4 case — 프로세스 1이 `write_fresh_stack_state`로 봉인하고, 아무것도
    결박되지 않은 프로세스 2가 `require_reusable_fresh_stack_contract`를 돈다(fake docker의
    `compose config`는 checked-in compose를 그 프로세스 환경으로 치환). migrate 직후·runtime 기동 뒤는
    통과, 다시 빌드된 API image·모르는 service는 거부. 결박 수정만 되돌리면 3건, 모양 수정만
    되돌리면 runtime 기동 뒤 1건이 빨갛다(n150).
  - CI: `scripts/api_image_provenance.py`가 `api.yml` PR/push paths와 aggregate api 블록에 없어,
    그 파일만 바꾼 PR은 이 회귀 테스트를 돌리지 않고 머지될 수 있었다. 세 목록에 넣었다.
  - 남은 것: `app-postgres`·`app-api`·`app-web`에 restart policy가 없어 호스트 재부팅 뒤 fallback
    스택은 내려간 채 남고, `up`의 재사용 검사는 PostgreSQL이 running이어야 해서 되살리지 못한다.
    compose restart policy는 Manager 배포와 공유하므로 여기서 바꾸지 않고 `T-369`로 연다.
    실제 n150 fresh deploy·`migrate`+`up`은 여전히 실행하지 않았다(검증은 fake docker 테스트까지).
- 2차 리뷰 반영(LOW 4건, 같은 브랜치).
  1. `app-db-runtime-role` 허용이 service label만 봤다 — 같은 label의 **도는** 컨테이너, one-off
     (`compose run -d`, owner/migrator env를 든 채), 다른 image가 모두 통과했다(리뷰가 foreign image로
     실측). → `fresh_stack_runtime_role_container_proof`: `com.docker.compose.oneoff=False`, `exited`,
     `.Image`가 compose 핀 image ID와 같아야 받는다. 핀 image 해석은 의존성 증명과 같은
     `fresh_stack_pinned_image_id`로 뽑아 공유한다. (`created`도 받게 됐다 — 3차 리뷰 반영 2.)
  2. `pinvi_verify_runtime_image_provenance`의 단계가 bare였다. 호출부
     (`fresh_stack_runtime_image_proof`)가 `if !` 아래라 errexit이 꺼져 있어, label 불일치는 메시지만
     찍고 삼켜진 채 image ID를 결박하고 0을 반환했다 — `migrate`가 label을 검증하지 않은 web image를
     봉인했다(리뷰 실측; `compose up` 직전의 bare 재검증이 기동은 막았다). → prepare·reference 해석·
     label 읽기·`verify-label`·결박을 각각 `|| return $?`로 전파한다. 여기에 "errexit이 켜진 bare
     호출부(`docker-app.sh` 등)의 동작은 같다"고 적었으나 **틀렸다** — prepare를 `||` 왼쪽에 둔
     것이 bare 호출부에서도 prepare·materialize 전체의 errexit을 껐다(3차 리뷰 반영 1).
  3. 두 프로세스 테스트의 image-rebuilt는 결박 수정을 되돌려도 통과했다(모든 재사용이 같은 문구로
     거부됐으므로). → 프로세스 2가 실패할 때 결박한 API image ID를 찍게 하고, image-rebuilt는 새 ID를,
     새 config-drift(프로세스 2만 `PINVI_API_WORKERS=2`)는 봉인 때와 같은 ID를 결박하고도 거부됨을 본다.
  4. `scripts/api_image_provenance.py`를 api CI의 root script ruff 단계(`--select E4,E7,E9,F,I`)에 넣었다.
     CLI `choices`가 없어진 뒤 attestation을 app-api/app-web/app-dagster로 묶는 층은 bash guard뿐이라
     guard 테스트를 더했다(runtime 셋은 compose render에 닿는 대조군, 의존성 4개는 exit 2).
  - 테스트(n150 일회용 `python:3.13`, `--noconftest`): 이 파일 73 passed / 1 failed — 실패는 실제
    `docker` 바이너리가 필요한 기존 `test_resolved_compose_passes_provenance_to_every_runtime_image`.
    변이: role proof 호출 제거 → runtime-role 3건, `api-image-provenance.sh`를 b59dba7로 → label-mismatch
    1건, 재사용 결박 제거 → 8건(image-rebuilt·config-drift 포함), guard 제거 → 4건이 빨갛다. 같은
    스크립트를 쓰는 다른 테스트 6개 파일은 b59dba7과 결과가 같다(46 passed, 기존 1 failed).
- 3차 리뷰 반영(MED 1·LOW 1, 같은 브랜치).
  1. (MED) 2차 반영 2의 `pinvi_prepare_api_image_provenance || return $?`가 함수를 `||` 왼쪽에 둬,
     errexit이 켜진 bare 호출부에서도 prepare와 그 안의 `pinvi_materialize_api_build_context` 전체가
     errexit 없이 돌았다. `docker-app.sh up`(Manager M05 격리 실행이 build 뒤 따로 띄우는 프로세스)은
     prepare 없이 verify를 먼저 부른다. 리뷰 실측: resolve가 실패해도 `git archive ''`·compose render로
     넘어갔고, isolated에서 mktemp가 실패하면 archive root가 비어 `/context`를 쓰려다 삼켜진 뒤 live
     worktree compose로 drift 검사를 통과해 PREPARED=1로 0을 반환했다 — immutable archive도
     verify-compose-build도 없이 `compose up`으로 갈 수 있었다(fail-open, 2차 반영이 만든 것).
     → `||`는 그대로 두고, prepare(provenance 문서·환경·요청 revision·resolve 캡처, materialize 호출,
     resolved_* 캡처)와 materialize(mktemp·mkdir·compose sha256·chmod)가 단계마다 스스로 전파한다.
     실패 시 materialize는 만든 archive를 지우고 2를 반환한다.
  2. (LOW) runtime-role proof가 `False exited <핀 id>`만 받았다. 끊긴 `up`(app-postgres healthy 대기
     중 중단)은 one-shot을 `created`로 남기고, 그러면 이후 `up`/`dagster` 재시도가 수동 삭제 전까지
     막힌다. 한 번도 돌지 않은 컨테이너는 exited만큼 inert하다 → `created`도 받는다. running·
     restarting·paused, one-off, 다른 image는 여전히 거부한다.
  - 테스트: `test_verify_stops_at_a_failing_prepare_step_without_errexit` 4 case(resolve/mktemp 실패 ×
    bare/`if !` 호출) — 0이 아닌 종료, PREPARED=0·빈 archive root·원래 COMPOSE_FILE, compose render·
    docker 호출 없음. 두 프로세스 테스트에 runtime-role-created(one-shot·app-api·app-web 모두 created)
    받는 case.
  - 실행(n150 일회용 `python:3.13`, `--network none`, 비root, `--noconftest`, wheel은 PyPI에서 받아
    오프라인 설치): 이 파일 78 passed / 1 failed(기존 docker 바이너리 테스트, ec81390과 같은 실패
    집합), 다른 6개 파일은 ec81390과 같다(46 passed, 기존 `test_tvn40` 1 failed). ruff 0.16.4
    check·format(test 파일)·root select(provenance.py), `bash -n` 통과.
  - 빨강: 새 테스트는 ec81390 스크립트로 4/4, b59dba7(bare prepare 호출)로 3/4(`if !` 둘 + bare
    mktemp는 errexit 종료라 메시지 단언만) 빨갛다. runtime-role-created는 ec81390 deploy-node.sh로
    빨갛다. 변이: prepare의 materialize 호출만 bare로 → mktemp 2건이 PREPARED=1로 빨갛다; mktemp
    캡처만 bare로 → 비root에선 뒤의 mkdir 가드가 막아 메시지 단언으로만 빨갛다(root면 `/context`를 만든다).

## 2026-09-27 (claude) — rustfs-init이 minio/mc 없이 버킷을 만든다

Manager의 M05 격리 실행(ADR-51 후속, Map ADR-100/101 포팅 뒤 첫 실제 실행)이 Map 쪽
`rustfs-init`에서 멈췄다: `pull access denied for minio/mc, repository does not exist`.
Docker Hub의 `minio/mc`·`minio/minio` 저장소가 사라졌다(n150에서 Hub API 404 확인).
PinVi의 `app-rustfs-init`은 digest로 핀했지만 저장소가 없으면 digest도 받을 수 없다 —
Map을 고쳐도 M05는 바로 다음 PinVi 단계에서 같은 이유로 멈춘다.

- `app-rustfs-init`(`infra/docker-compose.app.yml`)과 dev `rustfs-init`(`infra/docker-compose.yml`)은
  이제 **rustfs 서비스와 같은 이미지**(app은 같은 digest)에 든 curl 8.21의 `--aws-sigv4`로
  `PUT /pinvi-media`를 보낸다. 이미지를 하나 더 끌어오지 않는다.
- 이미 있는 버킷은 200(RustFS 실측) 또는 409 `BucketAlreadyOwnedByYou`(S3)로 성공이다. 그 밖의
  응답은 HTTP 코드와 S3 오류 본문을 남기고 실패한다 — dev 쪽의 옛 `|| true`도 없앴다.
- 접속 실패·5xx만 재시도한다(2초 간격 60회, 요청마다 connect 5초·전체 30초 상한). 적대 리뷰가 n150에서
  RustFS 기동 중 약 1.7초 동안 health는 200인데 PUT은 `503 waiting for storage_quorum`인 구간을 쟀다 —
  `service_healthy`만으로는 부족하다(옛 mc는 minio-go가 503을 안에서 재시도했다).
- **별건(main에서 이미 깨짐, 이 변경과 무관)**: `deploy-node.sh`의 `fresh_stack_dependency_image_proof`는
  `api_image_provenance.py compose-image-reference --service app-postgres|app-rustfs|app-rustfs-init`을
  부르는데, 그 스크립트는 `app-api`/`app-web`/`app-dagster`만 받는다(리뷰 실측: exit 2 `invalid choice`).
  fresh deploy 경로의 이 증명은 지금 첫 서비스(app-postgres)에서 죽는다 — 따로 고쳐야 한다.
- 실측(n150, 일회용 project): 생성 exit 0, 재실행 exit 0(멱등), 서버와 다른 비밀번호는
  403 `SignatureDoesNotMatch`로 exit 1.

## 2026-09-20 (claude) — DB를 공용 제어 평면 PostgreSQL instance로 이전, ADR-070 (2-저장소 작업)

사용자 지시: "kor-travel-shared-postgres로 db를 옮겨놔." 작업 도중 인터럽트로
"데이터 보존 불필요"를 전달받았다 — concierge(ADR-44)/geo가 밟은 hard cutover
(pg_dump/restore)가 필요 없다는 뜻. 이어진 AskUserQuestion에서 이전 대상을
확인 — "둘 다(pinvi + pinvi_dagster)", 즉 `pinvi-postgres` 전용 instance 전체를
사실상 폐역하는 결정이었다.

조사 단계에서 이 작업이 예상보다 훨씬 깊다는 것을 발견했다:

- Pinvi는 이미 자체 M05 role topology 보안 모델
  (`infra/postgres/bootstrap-pinvi-runtime-role.sh`)을 갖고 있다 — root
  bootstrap 계정과 별개로 4개 role(app/schema-owner/migration-owner/migrator)을
  fresh database에서 처음부터 구성한다. 이 스크립트는 **하드코딩된 endpoint
  allowlist**(`app-postgres:5432`/`127.0.0.1:12800`)로 접속 대상을 제한하고
  있어, 공용 instance(`:11000`)를 쓰려면 그 allowlist부터 넓혀야 했다.
- kor-travel-docker-manager 쪽은 `ktdctl pinvi-pair rebuild-pinned`라는 별도
  pinned-image 재구축 계약(`c6c_deployment.py`)이 `PINVI_DATABASE_URL`/
  `PINVI_DAGSTER_PG_URL`의 포트를 `PINVI_DB_PORT == 12800`으로 하드핀하고
  있었다 — DSN만 공용 instance로 바꿔도 다음 pinned rebuild가 그 compose
  후보를 거부한다는 뜻이었다. 사용자에게 이 계약도 함께 확장할지 물었고(옵션
  A/B 제시), 처음엔 "이번엔 DB만, 검증기는 후속 작업"으로 답했다가 뒤이어
  "A"(전부 포함)로 정정받았다.

**결과**:

- **Pinvi**(PR #561): `bootstrap-pinvi-runtime-role.sh`의 endpoint allowlist에
  `127.0.0.1:11000` 추가(role topology 로직 자체는 불변),
  `test_m05_migration_role_wiring.py` 갱신, ADR-070.
- **kor-travel-docker-manager**(PR #366, ADR-46): 새
  `kor-travel-shared-db-init-pinvi`(pinvi db 생성, pinvi_dagster는 M05 app
  role 존재 조건부로 생성 — 순서 문제를 직접 발견해 방어 로직을 추가했다) +
  `pinvi-shared-db-runtime-role`(profile bootstrap, M05 bootstrap을 공용
  instance 대상으로 재실행) 두 one-shot 신설. `pinvi-api`/`pinvi-dagster*`/
  `pinvi-admin-bootstrap`의 DSN을 `KOR_TRAVEL_SHARED_DB_PORT`(11000)로 전환,
  옛 `pinvi-postgres`/`pinvi-db-init` 의존은 롤백 안전망으로 유지. `c6c_deployment.py`
  확장: `PINVI_DB_PORT == 12800`(전용 instance) 핀과 `KOR_TRAVEL_SHARED_DB_PORT
== 11000`(공용 instance) 핀을 **같은 전역 함수**에 나란히 두어, 분리 과정에서
  실제로 한 번 핀 하나를 놓칠 뻔한 것을 테스트 회귀로 잡았다(아래 참고).
- **ADR 번호 충돌과 rebase**: 같은 세션 안에서 사용자가 geo에도 같은 지시를
  병행 세션에 내렸다는 것을 뒤늦게 발견했다 — geo의 "ADR-45" PR(#365)이 이
  작업 도중 먼저 main에 머지됐다. 원래 이 작업도 ADR-45로 작성했었는데, rebase
  중 `.env.example`/`AGENTS.md`/`docker-compose.yml`/`docs/decisions.md`/
  `docs/ports.md` 5개 파일에서 실제 충돌이 나 하나씩 수동 병합하고 번호를
  ADR-46으로 재조정했다. 여러 세션이 같은 순간 같은 인프라 영역(§7 5단계,
  concierge 이후 애플리케이션 DB 이전)을 동시에 확장하고 있었다는 뜻이다 —
  ADR-069 때의 geo 동시 착지(PR #357/#358/#359)와 같은 패턴이 반복됐다.

**적대적으로 스스로 잡은 회귀 하나**: c6c_deployment.py의 포트 핀을 분리하면서
`PINVI_DB_PORT`(전용 instance)를 `_validate_pinvi_database_url_environment`에서
빼려다, 그 함수가 그동안 "Map 대역(`12700`) 탈취" 공격을 막던 유일한 자리였다는
것을 테스트가 즉시 잡아냈다(`test_pinvi_database_env_invariants_survive_without_
the_services` 실패) — `PINVI_DB_PORT == 12800` 핀을 같은 함수에 그대로 남기고
`KOR_TRAVEL_SHARED_DB_PORT == 11000` 핀을 추가하는 것으로 고쳤다.

N150 실제 fresh bootstrap 실행(순서: db-init → role bootstrap → db-init 재실행 →
DSN 전환 → live 검증)은 다음 배포 단계로 남아 있다 — `docs/resume.md` 참고.

## 2026-09-19 (claude) — Dagster code-server(gRPC) 분리, ADR-069 (3-저장소 작업)

사용자 지시: "pinvi의 dagster 구조를 weather와 같이 변경. 공용 db 및
기타구조와 원칙은 manager 레포 참조." 착수 직전 `kor-travel-weather`의
"dagster 구조 변경" 제안을 Pinvi 세션에서 오인해 되짚었다가, 그 작업은 이미
`kor-travel-weather` PR #61로 완료·배포돼 있음을 N150 SSH로 직접 확인하고
정정했다(별도 세션 작업).

이번 작업의 진짜 출발점은 예상 밖이었다 — 조사 중 `/mnt/f/dev/pinvi-dagster-pg`
worktree(Windows `F:/` 경로가 남아 깨져 있던 것을 `git worktree repair`로
복구, CLAUDE.md 문서화된 절차)에서 다른 세션(Claude Opus 5, 1M context)이
이미 커밋해 둔 훨씬 급한 회귀를 발견했다 — **PinVi Dagster가 한 번도 job을
실행한 적이 없었다**(`QueuedRunCoordinator` + daemon 부재 + instance storage가
볼륨 없는 컨테이너 로컬 SQLite). 그 fix는 Pinvi PR #558 +
kor-travel-docker-manager PR #356으로 이미 머지돼 있었다 — 이번 세션이 한
것은 그 위에 code-server 분리(ADR-069)를 얹는 것이었다.

- **Pinvi**(PR #559): `apps/etl/workspace.yaml` 신설(`host: 127.0.0.1` —
  Manager compose가 강제하는 `network_mode: host` 때문에 weather의 서비스명
  DNS를 그대로 못 씀), Dockerfile에 굽고 `EXPOSE 12803`,
  `test_dagster_topology.py` 신설(이 사각지대를 처음 덮음), ADR-069.
- **kor-travel-docker-manager**(PR #358): `pinvi-dagster-code-server` 서비스
  신설, webserver/daemon command를 `-m` 직접 import에서 `-w workspace.yaml`로
  전환, `config/docker-targets.yml` 등록, `test_dagster_daemon_liveness_
contract.py`에 code-server 섹션 추가(2021 passed, 3 skipped, 회귀 없음).
- **동시성 사고 하나 발견·정정**(PR #359): `docs/platform-topology.md`에
  "pinvi가 code-server 분리 1단계를 밟은 첫 프로젝트"라고 적었는데, 거의
  동시에 머지된 PR #357이 `kor-travel-geo`도 같은 걸 이미 했다는 걸
  발견 — 표를 갱신하고 이제 사실이 아닌 "첫 프로젝트" 단정을 뺐다. 여러
  세션이 같은 순간 같은 아키텍처 문제(§7 1단계)를 동시에 풀고 있었다는
  뜻이다.
- **PR merge 시 로컬 checkout 실패 패턴**: `kor-travel-docker-manager`에서
  `gh pr merge --delete-branch`가 "'main' is already used by worktree
  at .../kor-travel-docker-manager-codex"로 실패했다 — GitHub 쪽 머지는
  이미 성공한 뒤였다(`gh pr view --json state`로 확인). 로컬 정리만
  `git push origin --delete <branch>` + `git switch --detach origin/main`로
  수동 완료했다. Pinvi worktree 관례(로컬 main은 trunk가 점유)와 같은
  패턴이 이 저장소에도 있다 — 여기는 `kor-travel-docker-manager-codex`가
  그 자리를 쥐고 있었다.

## 2026-09-18 (claude) — M05/T-VN-41 저장소간 모순 정리 (사용자 요청)

사용자 지시: "m05 완료되었는지 kor travel map까지 확인해서 조사" → "저장소간
모순부터 정리". Workflow로 pinvi/kor-travel-map/kor-travel-docker-manager 세
저장소를 병렬 조사(read-only, git checkout/edit 없음)한 뒤, 발견한 사실을
직접 재확인하고(agent의 요약을 그대로 신뢰하지 않고 각 저장소의 `docs/tasks-done.md`를
`git show origin/main:...`로 직접 읽어 날짜·근거를 재대조) `docs/tasks.md`/
`docs/tasks-done.md`를 갱신했다.

**발견 1 — Pinvi 쪽 추적 파일이 18일 갱신 누락**: `kor-travel-map`의
`docs/tasks-done.md`가 이미 완료로 기록한 4건(`T-VN-41F1D-D1` 9/4,
`T-VN-41F1D-E`/`T-VN-41F1D-D2` 9/6, `T-VN-M05-MAP-HEALTH-TRANSPORT` 8/31)이
Pinvi `docs/tasks.md`에는 여전히 `[ ]`/`[/]`로 남아 있었다. 다른 저장소의
"아직 열림" 경합 주장이 없어 `tasks-done.md`로 이관했다(Map의 기록을 근거로
신뢰, Pinvi 자체 재검증은 하지 않음).

**발견 2 — `T-VN-41C`는 기술적 blocker가 아니라 owner timing 결정**: Map이
2026-09-07 오너 지시로 "실 production 전환 시점까지" 의도적으로 보류
중이었다 — enable과 pinned rebuild가 현재 lifecycle에서 상호배타이기 때문.
`docs/tasks.md`에 그 근거를 그대로 옮겨 적었다.

**발견 3 — 진짜 미해소 교차 저장소 모순 (해결하지 않고 명시만 함)**:
`T-VN-M05-EXECUTION-IDENTITY-V6`와 `T-VN-M05-ACTIVATION` 둘 다 Map은
`[x]` 완료(각각 8/31, 9/8)로 기록했지만, 실 구현 저장소인
`kor-travel-docker-manager`는 같은 ID를 여전히 열어 두고 있고
(`registry/ktdctl/ledger/terminal-block/public-binding 배선 잔여`,
"M05 activation" `[ ]`) 종결 기록이 없다. 같은 "M05" 라벨이 저장소마다
다른 범위(ktdctl 쪽 execution-identity 게이트 vs Map 자체 attestation +
별도 ADR-097 provider-dedup 프로토콜)를 가리켜 생긴 혼선으로 보인다.
docker-manager의 2026-09-03 측정 기록은 "남은 판정은 소유자 몫"이라고
명시했고, 그 직후 pair 계약이 v1→v2로 승격(9/7~9/8, Pinvi PR #538/539)해
"fresh candidate" 요건상 이전 측정이 무효화됐을 가능성이 있다 — v2 계약
위에서 재실행된 기록이 세 저장소 어디에도 없다. **어느 한쪽 판정을 임의로
택하지 않고 `docs/tasks.md`에 양쪽 근거를 그대로 병기했다** — 다음 단계는
ktdctl 쪽 실행 트리거(`pin rotate-pair → run-pinned-rebuild-once →
run-m05-isolated-e2e-once → activation attestation`)와 사람 오너의
sign-off다.

**발견 4 — 무관하지만 실재하는 결함**: `kor-travel-map` 저장소 자체의
`docs/tasks-done.md` line 577에 **미해결 git merge/rebase conflict marker**
(`|||||||`, "parent of c7360b8e")가 origin/main에 그대로 커밋돼 있다.
`git blame`으로 확인: commit `ae547dead7`(작성자 digitie, 2026-08-31)에서
도입됐다 — 봇 rebase 충돌 해소 중 diff3 조상 마커 줄을 지우지 않고 커밋한
것으로 보인다. Pinvi가 고칠 파일이 아니므로 여기 기록만 남기고 그 저장소는
건드리지 않았다.

**방법론 노트**: 처음 workflow가 낸 synthesis는 "Map이 9/8에 M05를 끝냈다"는
식으로 날짜를 뭉뚱그렸다 — 실제로 직접 `git show`/`grep -n '^## '`로 재대조하니
EXECUTION-IDENTITY-V6는 8/31, MAP-HEALTH-TRANSPORT도 8/31이었고 처음
`docs/tasks.md` 편집 초안에도 9/8로 잘못 옮겨 적었다가 재검증 과정에서 스스로
발견해 고쳤다. **workflow/subagent의 요약을 최종 문서에 그대로 옮기지 않고
원본을 다시 확인하는 습관이 실제 오류를 잡았다.**

## 2026-09-18 (claude) — T-365 완료: flag 3개 삭제 + 구 kor-travel-map 날씨 경로 전량 제거

사용자 지시: "진행. g1은 더 개선 불가" — 직전 재실측(아래 항목)에서 확인한
G-1(KMA 커버리지 ~9%) 부분 상태를 영구 수용하고 T-365를 진행하라는 명시
승인. G-2는 T-366으로 이미 해소, G-3(T-367 guard)은 실효 보존 약 9.6일로
15일 목표를 향해 자연 증가 중이라 두 게이트는 진행을 막지 않았다.

**설계 결정**: flag는 기본값 `on` 전환이 아니라 **완전히 삭제**한다 — 구
`kor-travel-map` fallback 경로를 함께 제거하면 대체 코드 경로가 없는 flag는
의미 없는 dead config라는 이 프로젝트의 anti-backward-compat-shim 원칙을
그대로 적용했다.

**구현**:

- `apps/api/app/core/config.py`/`.env.example`에서 세 flag
  (`pinvi_kor_travel_weather_{single_feature,trip_view,admin}_enabled`) 삭제.
  T-368의 `pinvi_kor_travel_weather_map_markers_enabled`는 별도 범위라 손대지
  않았다.
- `apps/api/app/clients/kor_travel_map.py`에서 `get_weather_batch`/
  `feature_weather`와 관련 dataclass(`WeatherBatchMetric`/`WeatherBatchCard`/
  `Found·NoData·RetiredWeatherBatchItem`)·상수·decode 헬퍼를 전량 삭제 —
  `ruff --fix`가 이제 쓰이지 않는 `datetime`/`UTC`/`timedelta` import까지
  자동 정리했다(모듈 전체에서 datetime 사용이 weather-batch 전용이었다).
  `kor_travel_map_admin.py`의 `get_feature_weather`도 삭제.
- `features.py`/`admin/features.py`의 weather 엔드포인트에서
  `_weather_from_kor_travel_map`/`_weather_values_from_payload`(구
  kor_travel_map dict 매핑) 분기를 삭제. **처음에는** `OptionalKorTravelWeatherClientDep`
  - 수동 `None` 체크를 `KorTravelWeatherClientDep`(required, 자동 503)로
    바꾸려 했으나, 기존 테스트가 `app.dependency_overrides[get_optional_kor_travel_weather_client]`로
    override하는 것을 발견하고 되돌렸다 — FastAPI override는 callable 정체성으로
    매칭되므로 의존성 함수를 바꾸면 override가 조용히 무효화되고 실제 미설정
    client를 resolve하려 든다. `OptionalKorTravelWeatherClientDep` + 명시적
    `if weather_client is None: raise HTTPException(503, ...)`를 양쪽 endpoint에
    유지해 기존 override 계약과 일관성을 보존했다.
- `build_trip_view`의 `weather_client`는 계속 Optional로 남겼다 —
  `apps/api/app/mcp/tools/registry.py`의 `_get_trip`이 weather client를 전혀 주입하지
  않기 때문(kor_travel_map_client=None "저장 snapshot만 사용" 패턴과 동일한
  MCP 설계 의도). 미주입 시 POI마다(day별) 균일하게 `{"state": "unavailable"}`로
  표시하는 fallback을 신설했다 — feature 해석 상태(missing/retired/suppressed)와
  **무관**하다(T-363 "완전 분리" 원칙을 fallback 경로에도 논리적 극한까지
  적용한 결과).
- `trip_view_builder.py`에서 `_weather_target_at()`/`_weather_resolution()`
  함수, `_SEOUL` 상수, `asyncio`/`time`/`ZoneInfo` import를 함께 삭제. 남은
  `feature_batch_failed` 지역 변수가 (구 `_weather_resolution` 호출의 유일한
  소비처였는데) 이제 아무도 읽지 않는 것을 `ruff check`가 잡아내 함께 정리.

**테스트 정리** (13개 파일, 기계적이지만 정확성이 중요한 대규모 삭제):

- `test_features_weather_cutover.py`/`test_admin_features_weather_cutover.py`/
  `test_trip_view_weather_cutover.py`: `_reset_flag` fixture·flag-off 테스트
  삭제, `test_flag_on_*` → `test_*` sed rename, `weather_client=None` fallback
  신규 테스트 3건 추가(각 파일 관점에 맞게).
- `test_features_api.py`/`test_admin_features_api.py`: 구 kor_travel_map
  weather 매핑 mock·테스트 6건 삭제.
- `test_trip_view_builder.py`: `_WeatherFeatureClient`/`_build_weather_date_view`
  헬퍼 + 구 경로 전용 테스트 6건 삭제, `test_build_trip_view_exposes_missing_and_transport_unverified`의
  parametrize에서 `expected_weather_state` 컬럼 제거(이제 4개 케이스 전부
  `unavailable`), `weather_client=None` 신규 테스트 1건 추가.
- `test_kor_travel_map_client.py`: `sed -i '478,942d'`로 구 client 메서드
  테스트 9건 일괄 삭제 — 삭제 전후 문맥을 직접 읽어 빈 줄 수가 유지되는지
  확인한 뒤 실행.
- `test_kor_travel_map_admin_client.py`: `get_feature_weather` 테스트 1건 삭제.
- `test_kor_travel_map_contract.py`/`test_kor_travel_map_admin_contract.py`:
  weather 경로 3개 + schema 11종을 `_CLIENT_PATHS`/`_CONSUMED_FIELD_CONTRACTS`/
  `_ENDPOINT_DATA_SCHEMAS`/probe 목록에서 제거, 독립 테스트 3건 삭제.
  **vendored snapshot(byte-SHA256 핀) 자체는 재추출하지 않았다** — Map은
  여전히 그 경로를 노출하므로 스냅샷은 정확하고, Pinvi 쪽 "소비 범위" 표만
  줄였다.
- `test_normalize_asof_query.py` 신설 — `normalize_asof_query`의 유일한
  간접 커버리지였던 `test_features_api.py`의 구 경로 테스트가 삭제되면서
  생긴 커버리지 공백을 순수 함수 단위 테스트로 메꿨다.
- **적대적 검증에서 실제 회귀 발견**: 개별 파일 단위로는 전부 green이었지만,
  `apps/api` 전체 `mypy --strict .` 스윕에서 `test_feature_mapping.py`가
  삭제된 `_weather_from_kor_travel_map`을 여전히 import하고 있다는 실제
  오류(`attr-defined`)를 잡았다 — T-365 사전 계획에 이 파일이 아예 없었던
  누락이었다. import 제거 + 관련 테스트 3건 삭제로 수정. **교훈**: 개별
  파일 mypy만 돌리고 "5개 core 파일 clean"이라고 넘어갔으면 놓칠 뻔했다 —
  전체 앱 스윕이 없었다면 CI에서만 드러났을 회귀.

**문서**: `docs/decisions.md`(ADR-068 결정 13 추가) · `docs/integrations/kor-travel-weather.md`
(상단 상태 배너를 "설계 단계"에서 "이관 완료"로, §0 요약표, G-1 게이트 문단에
오버라이드 note, §6 게이트 F, §7-4 신설, §4.7 표 갱신) · `docs/api/features.md`
§2.3·`docs/api/admin.md` §8.3(flag/이관-진행-중 프레이밍을 확정 계약 설명으로
재작성) · `docs/tasks.md`(날씨 이관 전체 섹션 제거, T-359~T-368 전부 완료) ·
`docs/tasks-done.md`(T-365 항목 추가) · `app/schemas/feature.py`/
`app/services/trip_weather_batch.py`/`app/services/admin_weather_values.py`의
stale docstring(구 `kor_travel_map`/flag on-off 프레이밍) 정정.

**검증**: `apps/api` 전체 `ruff check`/`ruff format --check`/`mypy --strict`
clean(남은 mypy 오류는 baseline과 동일한 pre-existing 항목만 확인 —
`git stash` 전후 비교로 검증). 개별 수정 파일 pytest 전부 green.

**진짜 적대적 리뷰(fork agent, 별도 컨텍스트)에서 두 번째 실제 회귀 발견**:
`weather_client is None` fallback(`trip_view_builder.py`)과 live 경로
(`trip_weather_batch.py`)가 "effective_date가 없는 day"(날짜 미지정 day +
`trip.start_date`도 없음)를 다르게 처리했다 — live 경로는 그 day의
feature-linked POI를 `weather_by_feature_id`에서 **아예 생략**하는데
(`day_effective_date.get(...) is None`이면 continue), fallback은 그런 필터
없이 전부 `unavailable`로 채워 넣어 같은 입력에 대해 두 경로의 응답 셰입이
달라지는 문제였다. `weather_by_day_index` 딕셔너리 컴프리헨션에
`day_effective_date.get(poi.day_index) is not None` 조건을 추가해 두 경로를
맞추고, 이 케이스(날짜 미지정 trip+day)를 직접 검증하는 회귀 테스트
(`test_build_trip_view_weather_client_none_omits_undated_day`)를 추가했다.
기존 테스트는 전부 날짜가 있는 day만 써서 이 case가 커버되지 않았었다.
리뷰는 사소한 오타(문서 여러 곳의 `apps/mcp/tools/registry.py` → 실제 경로
`apps/api/app/mcp/tools/registry.py`)도 잡아 `sed`로 일괄 수정했다. 이걸로
셋째 라운드째 "개별 검증은 통과했지만 더 넓은 시야에서만 보이는 결함"이
나왔다 — 이 프로젝트에서 적대적 리뷰를 생략하면 안 되는 이유가 계속
누적되고 있다.

**최종 검증**: 위 fix 반영 후 5개 core 파일 mypy --strict 재확인(clean),
`test_trip_view_builder.py`/`test_trip_view_weather_cutover.py`/
`test_features_weather_cutover.py`/`test_admin_features_weather_cutover.py`
49건 전부 green. 전체 `apps/api` `pytest -q` 스위트 — **2142 passed, 3
skipped, 0 failed**(baseline 2177 passed 대비 -35는 flag-off/구경로 테스트
삭제·rename 순감소, WSL2 I/O로 34분 38초 소요).

## 2026-09-18 (claude) — mobile-doctor 경고 해소, G-1·G-3 재실측(부분 진행 확인)

사용자 지시: "mobile doctor 워닝 해소하고 남은 작업 진행. 단, 다른 에이전트가
작업을 많이 해놓았으니 다음 작업 진행 전 현황을 정확하게 파악하고 문서
업데이트부터 할 것."

**mobile-doctor**: `apps/mobile`에서 `npx expo install --fix` 실행 — expo
57.0.21→57.0.23 및 expo-build-properties/dev-client/linking/location/router/
secure-store/web-browser 7개 패키지를 SDK 57 권장 버전으로 정렬. `npx expo
install --check` → "Dependencies are up to date" 확인. mobile typecheck/lint
모두 clean.

**G-1·G-3 재실측**: 사용자가 "g1 g3은 해소되었어"라고 알려줘서, 넘겨짚지 않고
N150 `kor-travel-weather-db-1`을 직접 조회해 검증했다(T-359 최초 조사·T-367
가드와 같은 방법론).

- **G-1(KMA 커버리지)**: `weather_locations`에서 `nx is not null` count가
  **1 → 128**(전체 1,432개 중)로 뛰었다. 새 location이 아니라 기존
  AirKorea/KHOA 측정소에 KMA 격자 좌표를 소급 부여한 것 — 주소를 보면
  경기·강원 지역에 집중. 서울시청 `/resolve`는 이제 KMA 490행을 받지만, 부산
  해운대(`khoa-BCH001`)는 여전히 `source_locations`가 자기 자신뿐이고 KMA
  0행. **뚜렷한 진행(128배)이지만 "임의 좌표"라는 원 기준에는 아직 미달**
  (128/1,432 ≈ 9%, 수도권·강원 위주).
- **G-3(보존)**: `weather_values`가 날짜별 파티션인데 2026-09-02까지 미리
  생성돼 있지만 09-02~09-07은 0행(빈 스캐폴드), 실제 데이터는 09-08부터
  존재. 전역 `min(known_at)` = 2026-09-08 11:18 UTC, 서버 시각 09-18 00:57
  UTC → **실효 보존 약 9.6일**. 매일 자연히 하루씩 늘어나는 추세라
  2026-09-23 무렵 15일에 도달할 것으로 보이나 **아직 미달**이다. T-367
  가드(`pinvi_weather_retention_horizon_guard`)가 이 판정을 매일 자동으로
  대신하게 된다.

**결론**: 사용자의 "해소되었어"는 방향은 맞다 — 양쪽 다 실제로 크게 움직였다.
다만 각 게이트의 원 정의("임의 좌표", "15일 이상")로는 아직 통과가 아니라서,
**T-365(flag 기본값 on + 구 경로 제거) 착수는 보류**하고 이 사실을 문서에
먼저 반영했다(`docs/integrations/kor-travel-weather.md` §1.2/§4.2/§6,
`docs/tasks.md` 게이트 절). 데이터 복원 없이 구 경로를 제거하는 되돌리기
어려운 작업이라, 실측 없이 넘겨짚어 진행하지 않았다.

다음: 사용자에게 이 재실측 결과를 보고하고, T-365를 지금(부분 커버리지
수용) 진행할지, G-1/G-3가 원 기준을 채울 때까지 기다릴지 확인한다.

## 2026-09-18 (claude) — T-368 완료: 지도 weather marker를 kor-travel-weather 직접 조회로 재구축

사용자 확인("이번 기회에 제대로 완성") 후 T-368을 완료했다. 착수 전 `Explore`
에이전트로 `FeatureMapView.tsx`의 현재 weather marker 코드 경로를 조사했는데,
중요한 사실을 발견했다 — 지도 마커를 가져오는 유일한 경로(`GET
/features/in-bounds`)가 `_DEFAULT_INBOUNDS_KINDS = ["place", "event", "notice",
"price"]`로 `weather`를 **이미 기본에서 제외**하고 있었고, 프론트도 `kinds`를
명시적으로 넘기지 않아서 **지금 운영 중인 지도에는 weather marker가 애초에
하나도 표시되지 않고 있었다.** `WeatherMarker` 렌더 분기, `weatherConditionFromIcon`
파서, 모바일 팝업 예외 처리가 전부 죽은 코드였다. 게다가 설계 자체도
미완성이었다 — 값(온도)은 마커 선택 시에만 별도 fetch로 채워졌고 선택 전에는
`temperature={0}`으로 그려졌다.

이 발견을 `AskUserQuestion`으로 공유하고 세 방향(제거/제대로 완성/보류)을
물었다 — "이번 기회에 제대로 완성"을 선택받았다.

**구현**:

- 백엔드: `apps/api/app/clients/kor_travel_weather.py`에 `nearby()`(5번째
  endpoint, `GET /v1/weather/nearby` — 반경 기반, 위치+현재값 동시 제공) 신설.
  `app/schemas/weather_map.py`/`app/services/weather_map_markers.py`/
  `app/api/v1/weather_markers.py` 신설 — `kor-travel-map`을 전혀 참조하지
  않는다(T-363과 같은 "완전 분리" 원칙). `app/core/bbox.py` 신설 —
  `features.py`의 `_parse_bbox`/`MIN_ZOOM`/`MAX_ZOOM`을 추출해 새 라우터와
  공유(두 번째 소비자가 생긴 시점의 정당한 리팩터).
- 줌 하한 8(전국 스케일에서는 bbox 대각선이 `kor-travel-weather` 반경
  상한 500km를 한 원형 쿼리로 못 덮는다). `condition`은 강수 신호가 있을
  때만 rainy/snowy로 판정하고 없으면 항상 cloudy — **sunny는 절대
  반환하지 않는다**(provider마다 하늘상태 코드 체계가 달라 안전하게
  정규화 불가하다는, `weather_metrics.py`가 이미 세운 원칙의 연장). 온도를
  못 구한 location은 목록에서 뺀다.
- flag `pinvi_kor_travel_weather_map_markers_enabled`(기본 off, T-362~364와
  같은 패턴) — 지금 켜도 관측상 변화 없음(이미 아무도 못 보고 있었으므로).
- **적대적 리뷰로 발견한 버그**: `/weather/markers-in-bounds`가
  `/features/in-bounds`와 같은 pan/zoom 이벤트로 병렬 호출되는데, rate limit
  기본 버킷(`authenticated_default`)에 맡기면 빠른 팬 중 weather marker만
  조용히 사라질 수 있었다 — `feature_search` 버킷에 합류시키고
  회귀 테스트를 추가했다(`app/middleware/rate_limit.py`).
- 프론트: `FeatureMapView.tsx`의 죽은 코드를 전부 제거하고 `fetchWeatherMarkers`
  (독립 debounce/abort/cache, 실패해도 장소 마커에 영향 없음) + 별도
  `ClusterLayer`/`weatherPoints`/`selectedWeatherMarker` state로 교체. 선택 시
  별도 fetch가 필요 없다 — 값이 marker 데이터 자체에 이미 있다(이게 "제대로
  완성"의 핵심 개선). `apps/web/lib/weatherProviderLabels.ts` 신설 —
  `TripWeatherSummary.tsx`(T-366)와 provider 라벨을 공유(두 번째 소비자 등장
  시점의 정당한 추출).
- 범위 제외: `hourlyForecast`(primitive가 이미 지원하는 prop)는 마커당
  `/forecast` 추가 호출이 필요해 N+1 확산이라 이번엔 안 건드렸다.

**검증**: 백엔드 unit 14건 + client 4건 + 계약 2건 + integration 6건 +
rate-limit 1건, 프론트 unit 3건. `apps/api`/`apps/web` 전체 테스트,
ruff/mypy --strict(백엔드), lint/typecheck(프론트) 모두 green(전체 suite는
백그라운드로 재확인 중 — 완료 후 PR).

**문서**: `docs/decisions.md` ADR-068 결정 12 추가(결정 11의 "공백" 우려가
조사 결과 이미 현실이었다는 사실 포함), `docs/api/weather.md` 신설,
`docs/integrations/kor-travel-weather.md` §4.6/§7-3/§4.7 갱신, `docs/tasks.md`/
`docs/tasks-done.md` 반영.

이로써 T-359~T-368 실행 계획에서 Pinvi가 지금 진행할 수 있는 항목은 모두
끝났다. 남은 T-365는 외부 게이트(G-1·G-3)에만 막혀 있다.

## 2026-09-18 (claude) — "T-363 e2e 실행 검증" 독립 항목 제거, T-365 선행 조건으로 흡수

사용자 질문("t363은 필요한거야?")에 답하며 재검토했다: flag가 기본값 off인
동안은 이 live e2e를 별도 blocking 항목으로 둘 이유가 약하다 — 같은
시나리오(retired/suppressed 독립성, feature batch 실패 생존, 날짜 fanout
없음)를 mock 기반 integration test 12건(`test_trip_view_weather_cutover.py`)이
이미 커버하고, 막힌 이유도 기능 결함이 아니라 관리자의 수동 fixture 생성
절차다. 이 e2e가 실제로 의미 있어지는 시점은 T-365가 flag를 켜는 순간인데
T-365 자체가 이미 외부 게이트(G-1·G-3)에 막혀 있어 지금 뚫어도 당장 진행되는
게 없다.

사용자 결정: "고치고 진행" — `docs/tasks.md`에서 "T-363 e2e 실행 검증"을
독립 항목에서 제거하고 T-365의 "P3~P5 운영 관측" 선행 조건에 흡수시켰다.
`docs/runbooks/live-mutating-e2e.md`와 `docs/integrations/kor-travel-weather.md`
§4.7 file-impact 표에도 같은 결정을 반영했다. 코드는 이미 전부 완성돼 있으므로
변경 없음 — 문서 정리만.

다음: T-368(미정, 설계 필요) 투자 착수 여부를 사용자에게 확인 중이었다 —
`kor-travel-weather`의 `/v1/weather/nearby`(반경 기반, lat/lon+radius_km,
limit≤100)가 `FeatureMapView.tsx` `WeatherMarker` 위치 공급원 대체 후보로
유력하다는 사실을 발견했으나 아직 정식 설계는 시작하지 않았다.

## 2026-09-17 (claude) — T-366 머지, T-367(보존 지평 가드) 구현 완료

T-366(PR #551)을 CI green 확인 후 squash 머지했다(`4a02b5a8`). 로컬이 자동으로
`main`으로 전환돼 즉시 `agent/claude-t367-retention-guard`로 갈아탔다(worktree
규칙 — trunk가 local main ref를 점유).

이어서 T-367(보존 지평 가드, ADR-068 게이트 G-3 상시 감시)을 구현했다. 설계
핵심: `kor-travel-weather`가 공개하는 설정값(`KOR_TRAVEL_WEATHER_RETENTION_DAYS`)을
신뢰하지 않고 **실효** 보존을 직접 측정한다. `GET /v1/weather/locations/{id}/forecast`가
`from`을 생략하면 가장 오래된 행부터 여는 문서화된 동작(§2)을 진단 목적으로
역이용해, 서울시청 좌표로 얻은 대표 anchor location의 살아남은 가장 오래된
행의 `known_at`(없으면 `collected_at`)과 지금 사이 간격을 실효 보존 일수로
계산한다. 15일 미만이면 asset이 실패해 기존 `run_failure_sensor`(ADR-050)로
통지된다.

- `apps/etl/pinvi/etl/assets/pinvi_weather_retention_horizon.py` 신설 —
  `pinvi_weather_retention_horizon_guard` asset(매일 KST 05:00).
- `apps/etl/pinvi/etl/resources.py`에 `KorTravelWeatherResource`(인증 불필요
  공개 read 전용 최소 httpx client) 추가. `apps/api`의 풍부한
  `KorTravelWeatherClient`는 별도 Python 패키지라 apps/etl에서 import 불가 —
  진단 목적에 필요한 최소 client만 새로 만들었다.
- `apps/etl/pinvi/etl/{schedules,definitions,sensors}.py` 배선, 기존
  `_MONITORED_JOBS`에 추가.
- 순수 함수(`compute_oldest_known_at`, `evaluate_retention_horizon`) +
  `httpx.MockTransport` 기반 fetch 함수 테스트 신규 9건. `apps/etl` 전체 31건
  green, ruff check/format, mypy --strict 모두 clean(개별 파일 대상 첫 mypy
  실행은 통과했지만, 패키지 전체 `mypy --strict pinvi/` 실행에서
  `sensors.py`/`pinvi_pii_retention.py` 등에 **이 변경과 무관한 사전 존재
  오류 9건**을 발견했다 — `git stash`로 baseline에서 재현 확인 후 stash pop으로
  복원, 이 PR 범위에서는 손대지 않는다).
- `docs/integrations/kor-travel-weather.md` §4.2/§6-I, `docs/runbooks/etl.md`
  (파일 트리, §3.5 신설, §4/§5 코드 샘플, §6 env var 표)에 설계·구현 반영.

**교훈**: `apps/etl`은 `apps/api`와 별도 Python 패키지/venv라 client를
재사용할 수 없다 — 향후 apps/etl에서 다른 외부 서비스를 호출할 때도 최소
전용 client를 새로 만드는 패턴(`KasiResource`와 동일 원칙)을 따를 것.
`mypy --strict`는 개별 파일 지정 실행과 패키지 전체 실행의 결과가 다를 수
있다(전체 실행이 더 엄격) — 새 코드 검증 후 반드시 패키지 전체로 한 번 더
돌려 사전 존재 오류와 신규 오류를 구분할 것.

다음: T-368(미정, 설계 필요 — `kor-travel-map`의 weather feature 제거 이후
`WeatherMarker` 위치 공급원 대체) 또는 외부 게이트(G-1/G-3) 해소 대기.

## 2026-09-17 (claude) — T-366(게이트 G-2 해소) 코드·문서 완료, PR 준비

"머지후진행"으로 T-363·T-364를 머지한 직후 이어받은 T-366(P7)을 완료했다.
`docs/compliance/data-policy.md`가 날씨 출처를 "기상청" 단독으로 적고 제공
provider가 전부 국내 공공기관이라 "국외 이전 의무가 발생하지 않는다"고 선언한
부분이, 상용 provider(OpenWeatherMap 등 국외 사업자) 값을 표시하는 순간 거짓
선언이 되는 문제를 해소했다.

- `docs/compliance/data-policy.md` §3-1 신설 — 날씨 provider 9개(국내 공공기관
  5: 기상청/환경공단/국립해양조사원/산림청/한국도로공사 + 국외 상용 4:
  OpenWeatherMap/WeatherAPI.com/Open-Meteo/wttr.in) 우선순위 표, "날씨는 국외
  이전이 발생한다"는 정정된 선언, kor-travel-map이 weather 기능을 완전히
  제거할 예정(ADR-068 결정 11)이라는 사실 반영.
- `docs/compliance/pipa.md` §4.3 국외 이전 표에 국외 상용 provider 4개 행
  추가 — 소재국은 각 서비스 약관 원문 대조가 필요해 **[변호사 검토 필요]**로
  명시(국가명 단정하지 않음 — 이 프로젝트의 기존 관례를 그대로 따름).
- `docs/legal/privacy-policy.md` §4 위탁 목록에 날씨 위탁 항목 추가.
- `apps/web/components/trips/TripWeatherSummary.tsx` — `WeatherMetric.provider`를
  국문 라벨로 매핑해 카드에 출처 표시 배지 신설. 그룹별로 실제 화면에 표시된
  값(슬라이스 이후)의 출처만 뱃지로 노출하도록 `toGroup()` 헬퍼를 새로 추출.
  vitest 신규 1건 포함 8건 green, typecheck/lint 모두 clean(기존 무관 경고
  3건만 잔존).
- `docs/integrations/kor-travel-weather.md` §7-2를 완료로 표시, §7-3을
  "kor-travel-map이 weather를 완전히 제거할 예정"이라는 사용자 결정으로
  재작성(T-368 forward-reference).
- `docs/tasks.md` 게이트 G-2를 "✅ 해소됨"으로 갱신 — T-365는 이제 G-1(KMA
  커버리지)·G-3(보존 연장)만 남는다. `docs/tasks-done.md`에 T-366 완료 기록.

다음: T-367(보존 지평 가드, Pinvi 소관·게이트 무관, 지금 바로 착수 가능).

## 2026-09-17 (claude) — T-363(#547)·T-364(#549) 머지 완료

사용자 지시 "머지후진행"에 따라 PR #547(T-363)을 draft에서 ready로 전환 후 CI
green 확인, squash 머지(`cd39ffbb`). 스택 PR #548(T-364, base=#547 브랜치)이 그
직후 **자동으로 closed**됐다 — GitHub가 base 브랜치 삭제 시 자동 재타겟하지
않는다는 걸 실측으로 확인. 재오픈도 "closed PR의 base는 못 바꾼다"로 막혀,
같은 커밋(`4da2b6d6`)을 `origin/main` 기준 새 브랜치에 cherry-pick(충돌 없이
그대로 적용 — 내용이 이미 main에 들어간 T-363 위에 순수 추가였다는 뜻)한 뒤
PR #549로 다시 열어 머지했다(`f6e86e2a`). **교훈**: squash 머지 예정인 브랜치
위에 스택 PR을 쌓을 땐, 아래 PR이 머지되는 즉시 위 PR의 브랜치를 같은 커밋으로
`origin/main` 기준에 재배치(cherry-pick)할 준비를 해 둘 것 — rebase는 이미
squash된 커밋들과 재생 대상 개별 커밋들이 충돌하므로 쓸 수 없다(실측).

`docs/tasks-done.md`에 T-363·T-364 완료 기록을 남기고, `docs/tasks.md`에서
T-364를 제거·T-363은 "e2e 실행 검증"만 남은 잔여 항목으로 축소했다(기능 자체는
머지 완료).

다음: T-366(P7, G-2 해소) — `docs/compliance/data-policy.md`의 날씨 출처
기재를 실제 provider 구성(국외 상용 사업자 포함)에 맞게 재작성 + 카드에 출처
표시 UI. 순수 Pinvi 소관이라 외부 게이트 없이 지금 진행 가능.

## 2026-09-17 (claude) — T-363(P4) e2e 코드 작성 — N150 운영 DB에 fixture 없음 확인

`agent/claude-weather-t363-trip-view`(백엔드는 이미 머지 대상 PR #547 draft). "e2e
마무리"를 이어받아 N150에 직접 SSH 접속(`digitie@192.168.1.14`, LAN 접근 가능 확인)해
실제 실행을 시도했다.

### N150 조사 — 이 환경 자체가 완전한 운영 스택이었다

`docker ps`로 확인: `pinvi`/`kor-travel-map`/`kor-travel-weather`(전체 스택 —
api/web/db/dagster/prometheus)/`kor-travel-geo`/`kor-travel-concierge`/
`kor-travel-airport`가 전부 실제로 떠서 서비스 중이었다(pinvi는 44시간 전 기동, PR #541
시점 — 아직 T-362/T-363 미반영). `trip-feature-resolution-live-mutating.live.ts`를
실행하려면 격리 PinVi API(13801/13805, Map proxy 13701 경유) + 운영 kor-travel-map
DB의 `found`/`retired`/`suppressed`/`missing` fixture feature ID가 필요하다는 걸
런북에서 재확인했다.

**kor-travel-map-postgres를 직접 조회**(`docker exec ... psql -p 12700`)해 fixture
후보를 찾다가 중요한 사실을 발견했다:

- `feature.features`에 `place` kind 1047개뿐 — event/notice/price/route/area/weather
  kind가 전혀 없다.
- `lifecycle_state='retired'` 또는 `publication_state='suppressed'`인 feature가
  **0개**.
- `feature.feature_weather_values`, `feature.current_weather_summary` 모두
  **0행** — kor-travel-map 자체 weather 데이터가 완전히 비어 있다. 즉 flag off(구
  경로)의 "weather found" 단언은 **이 환경에서 지금 애초에 재현 불가능**하다 — T-363
  변경과 무관한 사전 조건.

**retired/suppressed fixture는 새로 만들어야 한다**는 뜻이었고, `POST
/v1/admin/features` + `PATCH .../state`(스키마는 Pinvi가 이미 벤더링한
`kor-travel-map-openapi-admin.json`에서 확인 — `AdminFeatureCreateRequest`,
discriminated `{action: "retire"|"patch", ...}`)로 더미 feature를 만들 수 있는지
확인했다. 그런데 `KOR_TRAVEL_MAP_API_ADMIN_FEATURE_CREATE_TOKEN_SHA256` 환경변수
이름에서 보듯 **API 컨테이너는 그 토큰의 SHA-256 해시만 갖고 있고 원문은 admin
BFF(실제 Admin UI)만 안다** — 게다가 trusted proxy CIDR 검증까지 있다. 프로그램적
우회를 의도적으로 막아 둔 경로로 판단해 여기서 멈췄다. 사용자에게 두 번
`AskUserQuestion`으로 확인한 뒤(격리 스택 범위 확대 → 운영 DB 상태 발견 → fixture
생성 주체 확인) **"지금은 fixture 생성이 어려우니 코드만 완성"**으로 방향을
확정했다.

### 완성한 코드

- `apps/web/e2e/trip-feature-resolution-live-mutating.live.ts`: `startWeatherProxy()`
  신설(`startMapProxy`와 같은 구조, `/v1/weather/markers`·
  `/v1/weather/locations/{id}/forecast` 호출을 추적하며 실 `kor-travel-weather`
  인스턴스로 포워딩) + `PINVI_LIVE_WEATHER_TRIP_VIEW_E2E=1`로 게이트한 새 sub-test.
  기존 fixture(found/retired/suppressed/missing/weatherFeature)를 그대로 재사용한다
  — weather가 feature batch와 완전히 분리됐다는 것 자체가 핵심 단언이라 새 fixture가
  필요 없다. 40일 여행에 같은 weather feature를 반복 배치해 `forecast()` 호출이
  **location마다 정확히 1회**(날짜 수와 무관)임을, 그리고 `retired`/`suppressed`/
  `missing` feature도 `weather_by_feature_id`가 그 상태를 **절대 내지 않음**(feature
  상태와 무관하게 `found`/`no_data`/`unavailable`)을 검증한다. `mapProxy`의
  `weatherBatchRequests`/`singleWeatherRequestCount`가 0인지도 함께 고정.
- `docs/runbooks/live-mutating-e2e.md`: "T-363 weather flag on 게이트 단건" 절 신설
  — 격리 API를 `PINVI_KOR_TRAVEL_WEATHER_TRIP_VIEW_ENABLED=true`로 띄우고
  `PINVI_KOR_TRAVEL_WEATHER_BASE_URL`을 새 weather proxy로 돌리는 실행 예시,
  fixture 부재로 미착수라는 사실을 정직하게 명시.
- `apps/web/e2e/trip-detail.e2e.ts`는 **코드 검토 결과 무변경 확인**하고 문서에
  남겼다 — 이 파일은 순수 mock(트립 뷰 JSON을 직접 조립해 라우트 인터셉트)이라
  weather 소스가 무엇이든 응답 셰입(`weather_cards`/`weather_by_feature_id`)이
  같으면 프론트 동작은 동일하다. "새 호출 모양으로 재정의"가 필요했던 건 실제
  backend transport를 프록시로 세는 live-mutating 쪽뿐이었다.

검증: `npm run typecheck -w @pinvi/web`, `npm run lint -w @pinvi/web` 모두 0 error
(기존 무관 warning 3건만). Playwright 실행 자체는 fixture 부재로 미수행 —
`docs/integrations/kor-travel-weather.md` §4.7에 정직하게 남겼다.

## 2026-09-17 (claude) — T-363(P4) 백엔드: Trip view weather, feature batch와 완전 독립 (ADR-068)

`agent/claude-weather-t363-trip-view`. `pinvi_kor_travel_weather_trip_view_enabled`
(기본 `false`)로 trip view weather 조회를 `kor-travel-map` 날짜별 batch 대신
`kor-travel-weather`의 location 축 batch(markers+forecast)로 전환할 수 있게 했다.
**e2e/live-mutating 재정의는 미착수**(아래 참조) — 백엔드만 완료.

### 설계 중 방향 전환 — "feature batch와 완전히 분리"(사용자 결정, 구현 도중)

초안은 T-361/T-362와 같은 패턴으로 `trip_view_builder.py`의 feature batch가 만든
`resolved_features`/`resolution_states`를 weather 함수에 그대로 넘겨 좌표를 얻고
`retired`/`suppressed`/`missing`을 그대로 투영했다(원래 ADR-068 결정 9 그대로).
구현 중 사용자가 "기존 map feature과 완전히 분리된 형태로 kor-travel-weather를
활용할 것"을 명시적으로 지시했다 — `AskUserQuestion`으로 정확한 분리 범위를
확인한 결과 "코드 모듈 자체를 완전 독립 경로로"(feature batch와 weather가 서로의
중간 결과를 주고받지 않고, POI가 가진 feature_id/좌표만 입력으로 받음)를 선택했다.

`apps/api/app/services/trip_weather_batch.py`(신설)를 이 원칙대로 다시 썼다 —
`resolved_features`/`resolution_states`/`feature_batch_failed`를 **받지 않는다**.
대신 POI 자신의 `feature_snapshot.coord`(POI 추가 시점에 이미 저장된, Pinvi가
소유하는 좌표 — `apps/api/app/services/poi.py`가 POI 생성 시 `body.feature_snapshot`
을 그대로 저장)만 본다. 그 결과:

- weather 조회는 그 요청의 feature batch(`get_features`) 성공 여부, 그리고 feature가
  `retired`/`suppressed`/`missing`인지와 **완전히 무관**하다 — feature 행정 상태가
  어떻든 POI가 좌표를 들고 있으면 그 물리적 지점의 날씨를 그대로 낸다(날씨는 장소의
  행정 상태를 모른다는 원칙을 극단까지 적용). feature batch가 이번 요청에서
  실패해도(`KorTravelMapUnavailable` 등) weather는 영향받지 않는다 — 통합테스트
  `test_flag_on_weather_survives_feature_batch_failure`로 고정.
- 이 경로가 내는 상태는 `found`/`no_data`/`unavailable` 셋뿐이다.
  `retired`/`suppressed`/`missing`은 flag off인 구 `kor_travel_map` 경로에서만
  나온다 — 통합테스트
  `test_flag_on_weather_ignores_retired_feature_state_when_snapshot_has_coord`로
  고정(map client가 항상 retired를 답해도 weather는 found).
- `docs/decisions.md` ADR-068에 결정 9b로, `docs/integrations/kor-travel-weather.md`
  §3.4/§3.5/§4.3에 개정 blockquote로 남겼다. **T-362(단건)는 이 원칙의 적용 대상이
  아니다** — POI 문맥이 없는 bare `feature_id`만 받으므로 fallback할 Pinvi 소유
  snapshot이 없어 완전 분리가 물리적으로 불가능하다.

### 나머지 설계(변경 없음, §3.4 원안 그대로)

1. weather가 필요한 POI마다 `resolve_weather_location`(T-361 캐시)으로 location
   해석.
2. 해석된 모든 feature의 `source_location_ids` 합집합 `L` 계산(§3.3 — 대표
   location 하나만 쓰면 기상청 예보가 조용히 누락된다).
3. `GET /markers(L)` 1회(현재값+특보, 500개씩 청크) + `GET /forecast(location,
from=필요한 최소 날짜, to=최대 날짜+1일)` location마다 1회·병렬(동시성 상한 10) — 날짜 fanout 없음, location마다 정확히 1회.
4. `card_key := 대표 location_id`. 같은 대표 id를 공유하는 모든 feature의
   `source_location_ids` 합집합에서 나온 값을 merge해 provider 우선순위로
   dedupe(§3.3 회귀 가드 — 대표 location에 KMA 사실이 없어도 번들의 다른 location
   값을 쓴다, 통합테스트로 고정). day마다 그 날짜로 슬라이스해 카드를 만든다(같은
   card_key라도 날짜별 카드 내용은 다르다).
5. **부분 실패 규칙**(§3.4, 신규 명문화) — bundle 안 일부 location만 실패해도
   다른 location이 그 날짜 값을 줬다면 `found`(추측이 아니라 실제 데이터). bundle
   전부 실패했거나 성공한 location들의 그 날짜 값이 0행이면서 하나라도 실패한
   location이 있으면 `unavailable`("모른다"를 `no_data`로 지어내지 않는다). 전부
   성공했는데 0행이면 그때만 `no_data`(확인된 없음). 예산 10초 초과/전체 실패는
   미결 전체 `unavailable`.

- `app/services/weather_metrics.py`(신설) — provider 우선순위·metric key
  정규화·dedupe를 `weather_card.py`(T-362)와 공유하도록 추출(중복 제거, 두
  소비자가 같은 규칙을 따르도록 강제).

검증: 신규 통합테스트 12건(flag off 무영향, 카드 조립+공유, retired 무시, feature
batch 실패 생존, §3.3 번들 merge, no anchor, 좌표 없음, 부분 실패 found, 전체
실패 unavailable, 성공+0행 no_data, 날짜 슬라이싱+fanout 없음, markers latest
반영) + 관련 기존 통합 65건 + `tests/unit` 1428건 전부 green, `mypy --strict app`
242파일 0, `ruff` 0.

**남은 일(다음 세션)**: `trip-detail.e2e.ts`("단건 weather 요청 0회" 단언),
`trip-feature-resolution-live-mutating.live.ts`("weather batch POST 정확히 1회"
→ 새 호출 모양), `docs/runbooks/live-mutating-e2e.md` 게이트 재정의. Playwright는
N150 전용(ADR-051)이라 이 WSL 개발 세션에서는 실행·검증할 수 없어 gate를
중단했다 — 사유를 `docs/integrations/kor-travel-weather.md` §4.7에 남겼다.

## 2026-09-17 (claude) — T-362(P3): 단건 weather를 flag로 전환 (ADR-068)

`agent/claude-weather-t362-single-feature`. `pinvi_kor_travel_weather_single_feature_enabled`
(기본 `false`)로 `GET /features/{id}/weather`를 전환할 수 있게 했다 — 운영은 여전히
`kor-travel-map`에서 온다.

### 핵심 설계 — `apps/api/app/services/weather_card.py`

1. `client.get_feature(feature_id)`로 좌표(lon/lat)를 얻는다(기존 `_coord_from_kor_travel_map`
   재사용).
2. `resolve_weather_location`으로 location 해석(T-361 재사용, 캐시 우선).
3. `source_location_ids` **전체**에 `latest()` + `forecast()`를 부르고 합친다(대표 하나만
   쓰면 안 된다는 T-361의 교훈을 그대로 적용).
4. 같은 `(metric_key, forecast_style, target_at)`에 여러 provider가 값을 주면 우선순위
   (KMA > AirKorea > 상용, 동률 시 `known_at` 최신)로 하나만 남긴다.
5. metric key를 **안전하게 매핑 가능한 것만** KMA 어휘로 정규화한다 — 설계 문서가 권장한
   "서버 정규화" 방향을 그대로 채택했다. `TEMP`(forecast_style로 T1H/TMP 분기),
   `HUMIDITY→REH`, `WIND_SPEED→WSD`(unit이 `km/h`면 `/3.6`으로 `m/s` 변환), `WIND_DIRECTION→VEC`,
   `PRECIP_PROB→POP`, `PRECIP→RN1`(초단기)/`PCP`. `CLOUD_COVER`/`VISIBILITY`/`UV_INDEX`/
   `WEATHER_CODE`, AirKorea `O3`/`NO2`/`SO2`/`CO`처럼 척도가 다르거나 1:1 대응이 없는
   건 **원본 그대로 통과**시켰다 — 틀린 값을 보여주는 것보다 클라이언트가 인식 못해
   카드에서 빠지는 편이 안전하다는 판단.
6. `weather_domain == "weather_alert"`는 `forecast_style="advisory"`로 투영(대상
   서비스엔 `advisory` forecast_style이 없다 — 특보는 별도 도메인으로 온다).

`?asof=` 축소(설계 §3.1-(1))도 여기서 처리한다 — 어제(KST) 이전이면 **location 해석
자체를 생략**하고 빈 카드를 준다(3.1 MB `/resolve` 호출과 DB 캐시 upsert를 아낀다 —
처음엔 이 체크를 resolve **뒤에** 뒀다가 테스트로 낭비를 발견하고 순서를 바꿨다).

### 실측으로 발견한 회귀 — 필수 dependency는 flag off 테스트까지 깬다

`weather_client: KorTravelWeatherClientDep`을 함수 시그니처에 **필수**로 선언했더니,
기존 `test_features_api.py`의 weather 테스트 3건이 flag off(기본값)인데도 503으로
깨졌다. 원인: FastAPI dependency resolution은 라우터 본문 실행 **전에** 일어나므로,
flag 분기와 무관하게 이 dependency가 항상 resolve된다 — 그런데 이 테스트 스위트는
`ASGITransport(app=app)`로 client를 만들어(`conftest.py`) **lifespan을 아예 안 태운다**.
기존 client들이 문제없었던 이유는 각 테스트가 `app.dependency_overrides`로 명시
오버라이드했기 때문이다 — weather 테스트는 새 client를 오버라이드할 이유가 없었으니
그대로 501(관련 dependency 기본 provider가 `app.state`에서 못 찾아 503)을 맞았다.
`get_optional_kor_travel_weather_client`(`kor_travel_map.py`의 optional dependency
선례를 그대로 따름 — None 반환, 503 없음)로 바꾸고 flag on인데 None이면 라우터가
직접 503으로 승격하는 형태로 고쳤다. `Request`를 받아 함수 본문에서 수동으로 client를
꺼내는 방식도 검토했지만, 그러면 `app.dependency_overrides`가 안 먹혀 테스트 자체가
안 되므로 폐기했다.

### `kind='weather'` feature 마커 — 코드 변경 없이 확인만

설계 문서가 우려했던 "지도에 마커는 있는데 값이 안 뜬다" 분기를 확인했다.
`FeatureMapView.tsx`는 `GET /features/{id}/weather`만 호출하고 경로·셰입이 flag
무관하게 같으므로 **프론트 코드는 무변경**이다. 다만 `currentTempC`가
`/temp|기온|T1H|TMP|TMN|TMX/i`로 상용 `TEMP`도 대소문자 무관 매치라 우연히
살아남는다는 걸 재확인했다(설계 문서 실수 정정 — 이 컴포넌트가 아니라
`TripWeatherSummary.tsx`의 `WEATHER_RE`가 실제로 정규화 없이는 죽었을 컴포넌트다).

검증: 새 통합테스트 9건(flag off 무영향, 좌표 조회+카드 조립, 풍속 단위 변환,
미매핑 metric 원본 통과, alert→advisory, 반경 3단계 소진 시 빈 카드+resolve 미호출,
좌표 없음, 과거 asof, feature 404) + 기존 weather 테스트 3건 + 관련 통합 25건 전부
green, `tests/unit` 1428건 회귀 없음, `mypy --strict app` 240파일 0, `ruff` 0.

## 2026-09-17 (claude) — T-361(P2): `weather_location_links` + 해석기 (ADR-068)

`agent/claude-weather-t360-client`(계속). Alembic `20260917_0102_weather_location_links`

- `WeatherLocationLink` 모델 + `resolve_weather_location`.

### 실측으로 확인한 것 — `/resolve`는 반경 내 매치가 없으면 404다

OpenAPI 스펙에는 `/v1/weather/resolve`의 오류 응답이 200/422뿐이고 404가 **선언돼
있지 않다.** 실측(`radius_km=1`로 커버리지 희박 좌표 조회)해 보니 실제로는
`404 {"detail":"요청 좌표 주변에 위치가 없습니다."}`가 온다 — 문서화 누락이다.
`kor_travel_weather.py`의 `_unwrap_data`가 404를 메서드 불문 `KorTravelWeatherNotFound`로
매핑하도록 이미 짜여 있어서 client 쪽 수정은 필요 없었다 — 리졸버가 그 예외를 반경
확대 신호로 그대로 받아 쓴다.

### 설계 그대로 구현한 것

- 반경 20 → 50 → 100km 확대, 세 단계 모두 `KorTravelWeatherNotFound`면
  `WeatherLocationNoData`(장애 아님, 행을 만들지 않음 — 다음 호출이 다시 시도).
- `source_location_ids`는 대표 `location` + `source_locations` 전체를 dedupe하되
  **순서를 보존**해 저장한다(설계 §3.3 — 대표 location 하나만 저장하면 기상청 예보가
  조용히 사라지는 함정을 실측으로 이미 확인했었다).
- 좌표 변경 감지 시 **먼저 `stale=True`를 커밋**하고 그 다음 재해석한다 — 재해석
  도중(네트워크 실패 등) 예외가 나도 `stale=True`만은 남아 다음 호출이 재시도하게
  만든다. `trip_day_rise_set.py`의 stale 마킹과 정신은 같지만, weather는 요청 경로에서
  지금 답이 필요해 동기적으로 즉시 재해석까지 한다는 점이 다르다.

### 환경 문제 하나 발견 겸 해결 — `tests/integration`이 이 worktree에서 전부 막혀 있었다

`tests/integration/conftest.py`가 `subprocess.run(["alembic", ...])`로 migration을
적용하는데, `.venv/bin/python -m pytest`로 실행하면 venv의 `bin/`이 `PATH`에 없어
`alembic` 실행 파일을 못 찾고 **모든** 통합 테스트가 즉시 죽는다(내가 만들기 전부터
그랬다 — `test_admin_abuse_api.py`/`test_trip_day_rise_set.py`로 재현 확인). venv를
activate하지 않고 `.venv/bin/python` 절대경로만 쓰는 이 worktree의 관례가 원인이다.
`PATH="<repo>/apps/api/.venv/bin:$PATH"` 앞에 붙이면 정상 동작한다 — CI는 셸 스텝에서
venv를 activate하므로 이 문제가 없었다(T-360 PR의 `integration-test (1..4)` 전부
green). 문서에는 남기지 않는다(이 worktree 세션의 실행 습관 문제일 뿐, 코드/CI 결함
아님) — 다음에 통합 테스트가 이유 없이 전멸하면 이 PATH 트릭을 먼저 시도할 것.

검증: 새 리졸버 통합테스트 8건(캐시 히트/미스, 반경 확대, 3단계 소진 시 no_data +
행 미생성, 좌표 변경 → stale 커밋 → 재해석, stale 행은 좌표가 같아도 캐시 히트 아님,
measurement_point 없음 → NULL 저장, source_locations 비어도 대표 location 포함) 전부
실제 Postgres(testcontainers)로 green. migration은 `docs/conventions/database.md`
§4.3 절차대로 별도 DB에 upgrade/downgrade 왕복 확인(`\d app.weather_location_links`로
컬럼/인덱스 셰입 눈으로 대조). ruff 0, `mypy --strict app`(239파일) 0, 기존
`tests/unit` 1428건 회귀 없음.

### PR CI에서 발견한 진짜 회귀 — 0101이 운영 스크립트에 하드코딩돼 있었다

PR #545 CI의 `integration-test (2)`가 실패했다. 조사해 보니 **flaky 4건**
(`test_cache_target_causal_canary.py` — origin/main 단독 실행에서도 재현, 내 변경과
무관 확인)과 **결정론적 회귀 3건**이 섞여 있었다.

결정론적 회귀의 진짜 원인: `infra/postgres/bootstrap-pinvi-runtime-role.sh`가

```sh
if [ "${applied_revision}" = "20260824_0101" ]; then
    ...GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app...
fi
```

로 **현재 Alembic head 리터럴을 하드코딩**하고 있었다. 주석: "Alembic은 이미 적용된
0101을 재실행하지 않는다. 따라서 과거 0101 variant가 남긴 runtime ACL 누락은 일반
role bootstrap에서 **exact head일 때만** 정본 app owner로 보정한다." — 즉 0101 뒤에
아무 migration이나 추가하면 `applied_revision`이 새 head로 바뀌어 이 조건이 거짓이
되고, **runtime role의 테이블 권한 부여 전체가 조용히 스킵된다.**
`test_m05_migrator_login_lifecycle.py::test_migrator_login_is_opened_only_for_migration_and_sealed_with_sessions`
(실제 Docker Compose + Postgres로 role topology 전체를 검증하는 보안 경계 통합
테스트)가 이를 결정론적으로 잡아냈다 — 2번 재현 모두 동일하게 실패.

`docs/decisions.md`의 ADR-065를 다시 읽었지만 "0101 뒤에 새 migration을 추가하는
절차"는 어디에도 없었다. `docs/conventions/database.md`의 일반 Alembic 작성
가이드(`YYYYMMDD_NNNN_<slug>.py`로 새 revision 추가)는 이 M05 특수 제약과 정면으로
충돌한다 — 문서 갭이다.

**사용자에게 확인**(AskUserQuestion) — 세 선택지(가드를 0102까지 확장 / T-361 보류
/ 0101 파일에 직접 추가) 중 **"가드를 0102까지 확장(권장)"**을 선택받았다.

### 수정하며 겪은 두 번째 함정 — golden 테스트가 정확한 shell 구문·주석 문자열을 고정한다

처음엔 `if`를 `case "${applied_revision}" in 20260824_0101 | 20260917_0102) ... ;; esac`로
바꾸고 주석도 "0101" → "revision"으로 일반화했다. 그랬더니 이번엔
`tests/unit/test_m05_migration_role_wiring.py`가 깨졌다 — 이 테스트는 스크립트
내용을 **문자 그대로** 여러 곳에서 부분일치 검증한다:
`'if [ "${applied_revision}" = "20260824_0101" ]; then'`(정확한 `if` 구문),
`"이미 적용된 0101을 재실행하지 않는다"`(정확한 주석 문구, `bootstrap.index(...)`로
슬라이스 시작점으로도 씀). `case`문으로 바꾸면 그 `if` 리터럴이 사라지고, 주석을
일반화하면 그 문구도 사라진다.

**최종 형태**: `if` 구문과 원래 주석 문구는 **손대지 않고 그대로 둔 채**, GRANT SQL을
`apply_runtime_acl_repair()` 함수로 뽑아내고, `if [ = "20260824_0101" ]; then
apply_runtime_acl_repair; fi` 뒤에 `if [ = "20260917_0102" ]; then
apply_runtime_acl_repair; fi`를 **별개의 `if` 블록으로** 추가했다(하나의 `if`에
`||`로 합치면 다시 그 golden 리터럴이 깨진다). SQL은 한 곳에만 쓰고 두 `if`가
같은 함수를 부른다.

검증: `sh -n` 구문 확인, `shellcheck -s sh` 0 warning,
`test_m05_migration_role_wiring.py` 19건 green, 영향받은 통합 테스트 3파일 40건
green(`test_m05_activation_anchor_migration.py`, `test_m05_migrator_login_lifecycle.py`,
`test_weather_location_resolver.py`), `tests/unit` 1428건 회귀 없음.

### 환경 함정 하나 더 — `git switch --detach`는 uncommitted 변경을 지우지 않는다

원인 격리(내 변경 vs 기존 flaky)를 위해 `git switch --detach origin/main`을 했는데,
**working tree의 uncommitted 수정은 그대로 남아** 비교 실험이 한 번 오염됐다
(stash 없이 switch만 하면 코드는 origin/main인데 테스트 파일은 내 수정본인 채로
돌아간다). `git stash` 후 switch해야 진짜 격리된 비교가 된다. 이후로는
switch 전에 반드시 `git status --short`로 clean을 확인했다.

### 후속 — CI가 또 실패해서 발견한 진짜 규모: canonical head가 5곳에 하드코딩돼 있었다

`bootstrap-pinvi-runtime-role.sh` 수정 후 PR을 다시 올렸는데 `integration-test (2)`가
계속 실패했다. 처음엔 `test_cache_target_causal_canary.py`의 flaky 4건(이미 origin/main
단독에서도 재현 확인)이라고 판단했지만, **3번 재실행 모두 정확히 같은 4건이 같은
`schema_revision_mismatch`로 죽는 게** 우연치고는 일치도가 너무 높았다. 사용자에게
"더 깊이 조사"를 요청받아 다시 팠다.

진짜 원인: `app/services/cache_target_final_boundary.py`의
**`FINALIZE_SCHEMA_REVISION = "20260824_0101"`** — 실제 프로덕션 애플리케이션 코드에
있는 **세 번째** exact-head 하드코딩이었다. 주석: "이 pin과 DB CHECK
(`ck_ktm_ct_boundary_contract`)는 최종 migration에서 함께 갱신해야 finalize가 열린다 —
**fail-close by design**."

전체 저장소를 `grep`해서 `"20260824_0101"`을 참조하는 프로덕션 코드(테스트 제외)를 다
찾았다 — **총 5곳**:

1. `infra/postgres/bootstrap-pinvi-runtime-role.sh` (이미 수정)
2. `app/services/cache_target_final_boundary.py` — 파이썬 런타임 게이트
3. `app/models/cache_target_sync.py` — DB CHECK 제약 SQLAlchemy 선언
4. `scripts/deploy-node.sh` — **N150 실제 fresh 배포 스크립트** (2곳: fresh 판정 +
   idempotent 재사용 판정)
5. `scripts/restore-hotswap.sh` — **N150 실제 DB 복구 스크립트**

이건 "인프라 스크립트 하나 고치기"가 아니라 M05 activation contract의 canonical
exact head를 시스템 전체에 걸쳐 0101→(0101, 0102)로 공식 확장하는 작업이었다.
사용자에게 규모를 명확히 보고하고("나머지 4곳도 확장할지" 확인) 승인받은 뒤 진행했다.

#### 실측이 또 한 번 설계를 뒤집었다 — `IN`이 아니라 `OR`을 써야 한다

`ck_ktm_ct_boundary_contract` CHECK를 처음엔 `schema_revision IN ('20260824_0101',
'20260917_0102')`로 넓혔다. 그런데 `scripts/restore-hotswap.sh`가
`pg_get_constraintdef()`의 반환 텍스트에 `LIKE '%schema_revision = ''20260824_0101''%'`
로 리터럴 매치를 건다. 실제 Postgres에 만들어서 확인해 보니:

- `IN (...)` → `pg_get_constraintdef()`가 `schema_revision = ANY (ARRAY['20260824_0101'::text, '20260917_0102'::text])`로 **정규화** — LIKE가 더 이상 매치 안 됨
- `(schema_revision = '20260824_0101' OR schema_revision = '20260917_0102')` →
  `(schema_revision = '20260824_0101'::text) OR (schema_revision = '20260917_0102'::text)`로
  **원래 리터럴 형태 보존** — LIKE 그대로 매치

`OR` 체인으로 바꾸니 `restore-hotswap.sh`는 **한 글자도 안 고쳐도** 기존 검증이
그대로 통과했다(설명 주석만 추가). 이걸 실측 없이 그냥 "논리적으로 동등하니 `IN`이
낫겠다"고 골랐으면 또 다른 조용한 회귀를 심을 뻔했다.

#### deploy-node.sh — golden 테스트를 또 만났다

`tests/unit/test_migrator_lifecycle_lock.py:227`가
`assert 'state_alembic_version" == "20260824_0101"' in source`로 정확한 셸 비교
리터럴을 고정하고 있었다. `bootstrap-pinvi-runtime-role.sh` 때와 같은 전략 —
그 정확한 부분 문자열은 건드리지 않고, `( "$state_alembic_version" == "20260824_0101" \
  || "$state_alembic_version" == "20260917_0102" )`로 괄호를 씌워 OR를 추가했다.

#### `test_tvn40_migration_immutability.py`를 읽고 안심함

이름 때문에 "새 migration 추가 자체를 막는 테스트인가" 걱정했는데, 오히려 그 반대였다.
주석: "종전의 exact 파일 목록 비교는 그 성질에 더해 **신규 migration 추가까지**
금지하고 있었다 — T-349(신규 migration이 필요한 태스크)가 이 한 줄 때문에 진행
불가로 표시됐다. 목록 동등 대신 digest 불변 + 계보 무결로 바꾼다." 즉 과거에
정확히 같은 문제를 다른 세션이 이미 겪었고, "봉인된 기준선은 바이트 불변, 새
migration 추가는 명시 허용, 계보는 단일 선형"으로 고쳐 뒀다. 내 접근(0101 뒤에
0102를 선형으로 추가)이 정확히 이 테스트가 지원하도록 설계된 패턴이었다.

검증: `pg_get_constraintdef()` 실측(위 참조), migration upgrade/downgrade 왕복 후
CHECK 텍스트가 정확히 기대한 형태로 나오는지 재확인, `shellcheck` 3개 스크립트 전부
새 경고 0(라인 번호만 밀림), `mypy --strict app` 239파일 0, `ruff` 0, `tests/unit`
1428건, `test_cache_target_causal_canary.py` 41건 **전부 통과**(`schema_revision_mismatch`
완전 소멸 — 재실행 3회 결정론적으로 나던 것이 이제 안 남), `test_restore_hotswap_preflight.py`

- `test_tvn40_curation_import_receipts.py` + `test_weather_location_resolver.py` +
  `test_m05_activation_anchor_migration.py` + `test_m05_migrator_login_lifecycle.py`
  58건 전부 통과.

## 2026-09-17 (claude) — T-360(P1): `kor-travel-weather` client 신설 (ADR-068)

`agent/claude-weather-t360-client`.

날씨 이관(T-359/ADR-068) 실행의 첫 코드 작업. `apps/api/app/clients/kor_travel_weather.py`
신설 — 설계 문서 §2.1이 정한 Pinvi 소비 표면 4개(`resolve`/`markers`/`latest`/`forecast`)
만 구현했다(`nearby`/`get_location`/admin 표면은 Pinvi가 쓰지 않으므로 만들지 않았다).

- `kor_travel_geo.py`(공개 read, 인증 없음, GET 위주)를 템플릿으로 삼고
  `kor_travel_map.py`의 dataclass + 명시 field allow-list strict-decode 관례를 따랐다.
  `kor-travel-weather` 공개 read는 인증 헤더가 전혀 없다 — client에 auth 로직 없음을
  테스트로도 고정했다(`test_client_max_attempts_and_no_auth_headers`).
- DTO(`WeatherValueOut`/`LocationOut`/`MeasurementPointOut`/`ResolvedWeatherOut`/
  `WeatherMarkerOut`)는 `kor-travel-weather`의 실제 `openapi.json`(commit `3411ecc`,
  live 서비스와 동일 확인됨)에서 필드를 그대로 옮겼다 — 손으로 추측하지 않았다.
- client-side 사전 검증(서버가 거절하기 전에 먼저 막음): `resolve`의 `lat 33..43`/
  `lon 124..132`/`radius_km ≤500`, `markers`의 location_id 1..500개(500은 OpenAPI
  스키마 밖 서버 코드 상한이라 계약 테스트로 못 박지 못한다는 점을 테스트 주석에
  남겼다), `forecast`의 naive datetime 거부(`kor_travel_map.py`의 단일 시간대 정책과
  동일 원칙 — naive→aware 보정은 라우터가, transport는 추측하지 않는다).
- 계약 드리프트 게이트(`test_kor_travel_weather_contract.py`): vendored
  `tests/contract/kor-travel-weather-openapi.json`을 SHA-256으로 핀하고, decoder의
  required/optional field set이 스냅샷과 정확히 일치하는지, client가 하드코딩한
  query 상한(lat/lon/radius_km/limit)이 스냅샷 파라미터 스키마와 일치하는지 검증한다.
  **`kor-travel-map` 계약 게이트(1600줄, 전체 필드 type/format 정밀 검증)보다 스코프를
  줄였다** — 이 client는 아직 어떤 라우터에도 배선되지 않아 그 정도 정밀도가 아직
  필요 없다고 판단했다. 배선 시점(T-362)에 필요하면 넓힌다.
- **배선 없음 — 의도된 축소.** `main.py`의 lifespan에도 등록하지 않았다. "배선 없음(코드
  미사용 상태로 머지)"을 "라우터 미사용"보다 좁게, "앱 시작 경로에도 안 나타남"으로
  해석했다 — client/lifespan/dependency 함수는 존재하지만 어디서도 import되지 않는다.
  T-362가 처음 `main.py`에 등록한다.

검증: `test_kor_travel_weather_client.py`(MockTransport, 23개 — 요청 구성, 좌표/개수
경계값, 404/422/RFC7807 매핑, 5xx 재시도, transport 오류, 필수/추가 필드 드리프트) +
`test_kor_travel_weather_contract.py`, ruff 0, `mypy --strict app`(237파일) 0,
기존 `tests/unit` 1428건 전부 green(회귀 없음). `tests/integration`은 이 worktree에
`alembic` 실행 파일/Docker testcontainers가 없어 환경 문제로 미실행(내 변경과 무관 —
integration 디렉토리를 건드리지 않았다).

## 2026-09-17 (claude) — 날씨 소스 이관 설계 (`kor-travel-map` → `kor-travel-weather`)

`agent/claude-weather-service-split`. **설계·문서·task만. 코드 변경 없음.**

ADR-068 + `docs/integrations/kor-travel-weather.md` +
`docs/execplan/t-359-weather-source-cutover.md` + `docs/tasks.md` T-359~T-366.

### 조사에서 뒤집힌 것

문서만 읽었으면 틀렸을 판단이 셋 있었다. 전부 운영 인스턴스 **실측**으로 바로잡았다.

1. **"`/resolve`로 대표 `location_id` 하나를 캐시하면 된다" — 틀렸다.**
   서울시청 `/resolve`의 대표 location은 AirKorea 측정소(`airkorea-station-5852754068ed`)였고
   KMA 단기예보 1,415행은 **다른** location(`e2e-seoul`)에 있었다. 대표 location만
   `/locations/{id}/forecast`로 부르면 `openweathermap`만 돌아온다. → `source_locations`
   **전체**를 캐시·합산해야 한다. 놓치면 "이관했더니 기상청 예보가 사라졌다"가 조용히
   발생한다.

2. **"kor-travel-weather는 전국 날씨 서비스다" — 데이터상 아직 아니다.**
   카탈로그 1,430개 중 **KMA 격자 앵커는 `e2e-seoul` 1개뿐**이다(airkorea 673 /
   krforest 520 / krex 187 / khoa 49 / e2e 1). 부산 해운대 최근접 앵커
   (`khoa-BCH001`) `/latest`는 `weatherapi` 149행 + `openweathermap` 48행, **KMA 0행**.
   공간 커버리지는 충분한데(표본 8개 관광지 최근접 0.1~7.7 km) **출처**가 문제다.
   → 게이트 G-1으로 cutover를 기계적으로 막는다. 해소는 `kor-travel-weather` 소관.

3. **"bitemporal 이력을 잃는다" — 절반만 맞다.**
   Pinvi는 `known_at`을 늘 "지금"으로만 보내 왔으므로 knowledge-time replay는 원래
   안 쓰고 있었다. 실제 손실은 `target_at`이 2일 이전인 **과거 구간** 하나다(대상 서비스
   보존 기본 2일). 여행 기록 앱이므로 이건 실제 후퇴이며 → Pinvi 측 스냅샷(T-366)으로
   답한다.

### 설계 요지

- **공개 계약 불변**. `feature_id` ↔ `location_id` 해석을 API 내부에 가둬 web/mobile/
  `packages` 변경을 0에 가깝게 두고, 되돌리기를 서버 flag 하나로 끝낸다.
- `card_key := location_id` — 현재 `weather_cards` 파티션 불변식(Pydantic + Zod)이
  오히려 단순해진다.
- Trip 조회는 batch 1회 → `/markers` 1회 + location별 `/forecast` fanout(날짜 fanout
  아님 — `from`/`to`로 여행 전 구간을 덮는다).
- `retired` 판정처를 선행 feature batch로 옮긴다(날씨 서비스는 feature lifecycle을 모름).
- provider 어휘가 둘(KMA 계열 / 상용 계열)이라 `unit`을 항상 읽고 가정하지 않는다.
  이는 원천 파싱이 아니라 정규화된 DTO 두 벌의 표시 계층 통합이므로 금지룰 3에 저촉되지
  않는다 — 게이트 A로 고정한다.

### 겸사겸사 바로잡은 것

`CLAUDE.md`가 "ADR-001 ~ ADR-056, 다음 신규 = ADR-057"이라고 적고 있었는데 실제
`decisions.md`는 ADR-067까지 있었다. 같은 파일 안에서 ADR-067을 두 번 참조하면서도
범위는 056이라 **자기 모순**이었다. ADR-068까지 반영하고 "다음 신규 = ADR-069"로 고쳤다.

### 사용자 결정 반영 (같은 날)

설계 §7의 미해결 2건이 확정됐다.

1. **과거 날씨 = C(대상 서비스 보존 연장)**. 내가 권장한 B(Pinvi 스냅샷 테이블)가 아니다.
   → `app.trip_day_weather_snapshots`를 **만들지 않는다**. 보존은 사실을 소유한 서비스가
   진다. 결과적으로 `kor-travel-map`의 "PinVi는 별도 weather DB를 만들지 않는다"는
   문장도 계속 유효해진다 — 소스만 바뀌고 원칙은 유지된다. 구조는 이쪽이 더 깨끗하다.
   **다만 대가 둘을 문서에 남겼다**: (a) 보존 연장은 **소급되지 않아** 연장 시점 이전
   여행의 날씨는 영구 소실이고, (b) 외부 설정에 종속되므로 보존이 되돌아가면 과거
   여행 날씨가 조용히 사라진다 → 보존 지평 가드(T-367)를 Pinvi 측 강제 수단으로 뒀다.
   실무 함의 하나: **G-3은 G-1을 기다릴 이유가 없다.** 늦을수록 잃는 구간이 길어지므로
   커버리지와 별개로 지금 요청해 두는 편이 낫다.
2. **상용 provider = 처리방침 갱신 후 표시 + 카드에 출처 명시**. 순서를 고정했다 —
   처리방침 재작성 → 출처 표기 UI → 표시 허용. T-366이 소유하며 cutover(T-365)보다
   먼저 끝나야 한다.

게이트가 셋이 됐다: **G-1**(KMA 커버리지, 외부) · **G-2**(처리방침, Pinvi) ·
**G-3**(보존 연장, 외부). 구 P7(과거 날씨 스냅샷)은 폐기하고 P7을 처리방침 작업으로
재정의했다. T-367(보존 지평 가드)을 신설했다.

### 추가 확정 (같은 날, 후속 메시지)

G-3의 목표치가 **15일**로 확정됐다(반영 예정, 아직 미배포). 그쪽 ADR-062의 3년 목표
중 일부만 먼저 배포하는 것이라 **15일도 잔여 한계로 남긴다** — 여행 종료 15일 이후
열람하면 그 날짜 날씨는 계속 `no_data`다. 보존 지평 가드(T-367)의 임계를 15일로
못박았다.

## 2026-09-15 (claude) — apps/etl: python-kasi-api async-only 통합 반영

`agent/claude-kasi-async-unify`.

`python-kasi-api`(pinvi가 직접 소비하는 유일한 `python-*-api` 패키지 — 나머지는
전부 `kor-travel-map`이 provider 통합으로 소유한다)가 sync/async 클라이언트 두
벌을 `KasiClient` 하나(async-only)로 통합하며 `AsyncKasiClient` export를
없앴다(2026-09-14, "Unify KASI async-only clients" #6, `bc8fd49`). `apps/etl/
pinvi/etl/resources.py`의 `KasiResource.create_client()`가 그 이름을 import해서
Dagster code location이 실제로 실행되면 `ImportError`로 죽는 상태였다.

- import를 `AsyncKasiClient` → `KasiClient`로 교체. 생성자 kwarg
  (`service_key`/`timeout`/`retries`/`max_rps`)는 그대로라 이름만 바뀌면 된다.
- `apps/etl/pyproject.toml`의 의존성을 `@main`(floating) → 정확한 40자 SHA로
  고정 — `kor-travel-map`의 나머지 `python-*-api` pin들과 같은 재현성 관례를
  맞췄다. `apps/etl`엔 lock file이 없어(`pip install -e .`만 씀) 이 문자열
  자체가 유일한 고정점이다.

**`test_definitions.py::test_definitions_load`가 이 회귀를 못 잡는다는 것도
확인했다** — Dagster `Definitions`는 resource를 등록만 하고 `create_client()`를
실제로 호출하지 않는다. 되돌리기 검증을 두 번 했다: 1차는 이 기존 테스트로
"통과"가 나와 회귀 확인을 오인할 뻔했고, `create_client()`를 직접 호출하는
새 테스트(`test_resources.py`)로 다시 검증하자 되돌린 상태에서 실제
`ImportError`가 났다. 그 테스트를 남겨 같은 사각지대를 재발 방지한다.

검증: pytest 20 passed(신규 테스트 포함), ruff 0, mypy — 되돌린 상태와 비교해
내 변경이 관련 에러 1건(`Module "kasi" has no attribute "AsyncKasiClient"`)만
없앴고 나머지 9건은 무관한 기존 에러임을 확인.

## 2026-09-11 (claude) — maplibre-vworld-react 최신화 (maplibre-gl v6), CI가 lockfile 버그 2건을 잡음

`agent/claude-mvr-update`, PR #540(squash `ecf65046`).

`maplibre-vworld-react`(`F:\dev\maplibre-vworld-react`)의 vendored tarball(`vworld-map-core`/
`vworld-map-web`/`vworld-map-rn`)을 최신 `origin/main`으로 갱신했다. 트렁크 자체는 다른 세션의
미커밋 WIP(54개 파일, 5290/5290 삽입·삭제 — line-ending 정규화로 보이는 전체 파일 치환)로
dirty해서 건드리지 않고, 별도 clean clone에서 `origin/main`을 빌드해 tarball을 만들었다.

실제 변화의 핵심은 **`vworld-map-web`이 CJS → ESM으로 전환**되며 peer `maplibre-gl`이
`*` → `^6.0.0`으로 좁혀진 것. Pinvi 소비 코드는 이미 전부 `next/dynamic` + `import()`만 써서
전환 자체의 영향은 없었다(CJS `require()` 사용처 0건). `apps/web/lib/featureBounds.ts`가 v6에서
사라진 `maplibre-gl` default export에 의존하고 있어 named import로 전환.

**첫 커밋은 로컬에서 전부 통과했지만 CI의 `docker-image` job(Docker `node:22-bookworm-slim`이
쓰는 npm 10)이 `npm ci`로 실제 lockfile 일관성을 검증하자 실패했다** — 로컬 npm 11의 `npm ci`는
같은 lockfile을 그냥 통과시켰다. 두 버그 모두 "npm 11은 관대, npm 10/Docker build만 엄격히
거부"하는 유형이었다.

1. `@react-native/metro-config`/`babel-preset`/`metro-babel-transformer`가 react-native
   본체(0.86.3)와 다른 버전(0.87.1)으로 top-level에 떠 있었다. react-native의 중첩
   `community-cli-plugin`이 peer로 정확히 `0.86.3`을 요구하는데 불일치 — T-352에서 이미
   `react-native`/`reanimated`/`worklets`에 적용했던 root override 패턴을 이 3개에도 확장해
   고정.
2. `@types/react`가 apps/web(`^19.0.0`)/apps/mobile(`~19.2.4`) 사이에서 사본 2개(19.2.18 /
   19.3.0)로 갈라져, `@base-ui/react`를 쓰는 admin dialog에서 두 사본의 `Key` 타입이 구조적으로
   달라 `tsc`가 "unique symbol is not assignable to Key"로 깨졌다. root override로
   19.2.18 단일 사본 고정.

두 버그 다 CI 왕복 없이 **로컬 `docker build`로 직접 재현·검증**했다(같은 베이스 이미지, 같은
npm 10) — 최종 프로덕션 이미지가 빌드·기동·200 응답까지 확인됐다.

배운 것: **로컬 npm 11로 통과했다고 lockfile이 실제로 self-consistent인 것은 아니다.**
Docker build(npm 10)가 훨씬 엄격한 검증기 역할을 했고, 이 검증을 로컬에서도 값싸게(같은
Dockerfile로 `--target deps`만 먼저 빌드) 돌릴 수 있다는 것도 확인했다 — 다음에 lockfile을
크게 바꿀 때는 CI에 먼저 올리기 전에 로컬 `docker build`로 한 번 더 걸러낸다.

검증: lockfile integrity 100%, `npm ci`(npm 11) 통과, 로컬 `docker build`(npm 10) 통과 + 이미지
부팅 200 확인, web tsc/lint(0 error)/vitest(165)/build 통과, mobile tsc/lint/
expo-doctor(21/21) 통과, CI 8종 pass, **N150 격리 e2e 169 passed / 3 skipped / 0 failed**
(map-shell.e2e.ts 포함). N150에 prod pinvi 스택(`pinvi-web-latest` 등)이 host network mode로
떠 있어 격리 e2e의 기본 webServer 포트(12805)와 충돌 — `PLAYWRIGHT_BASE_URL`을 19805로 돌려
회피(prod 재시작 없음 확인). 이 충돌은 T-356/357 시점엔 없었다 — 그 사이 N150에 prod pinvi가
실제로 배포됐기 때문이다.

## 2026-09-05 (claude) — T-358: npm 11 상시 + 내가 넣은 lockfile 무결성 회귀 복구

`agent/claude-t358-npm11`, PR #530(squash `b53005b4`).

npm 11 고정은 작은 작업이었는데, 하다가 **바로 앞 작업(T-352, PR #528)이 넣은 공급망 회귀**를
발견했다. lockfile 재생성이 `integrity` 보유율을 **100%(1143/1143) → 4.8%(53/1106)** 로
떨어뜨린 채 머지돼 있었다. `npm ci`가 패키지 95%를 무결성 검증 없이 설치하는 상태였다.

**원인 추정이 한 번 틀렸다.** 처음엔 `--package-lock-only` 플래그 탓이라고 봤는데, 전체
`npm install`로 재생성해도 똑같이 재현됐다. 진짜 원인은 **`node_modules`가 존재하는 상태에서
해석한 것**이다 — npm이 디스크에서 트리를 읽으면(`loadActual`) `resolved`/`integrity`를 적지
않는다. 플래그가 아니라 **순서** 문제였다. `node_modules`를 치우고 다시 풀자 29초 만에
99.5%로 복구됐다.

여기서 배울 것: **트리가 맞다고 lockfile이 맞은 게 아니다.** T-352에서 나는 사본 개수와 버전을
꼼꼼히 검증했고 `npm ci`·`expo config`·`expo-doctor`·EAS 빌드까지 통과시켰지만, lockfile의
*내용 품질*은 한 번도 보지 않았다. 로컬 4개 게이트도 CI 8종도 같은 사각지대에 있었다.
그래서 `scripts/check-lockfile-integrity.mjs`(하한 99%)를 만들어 CI에 `npm ci` **전에** 배선했고,
가드가 실제로 실패를 잡는 것을 확인한 뒤(integrity 400개 제거 → `rc=1`) 넣었다.

npm 11 쪽은 원래 목적대로다. npm 10.9.7이 lockfile 없는 설치에서 arborist 버그로 죽는 문제
(`edgesOut`, `apps/web`의 `vitest` optional peer 체인)를 피하려면 npm 11이 필요하다.
`engines.npm >= 11` + CI 5개 job에 `npm install -g npm@11.19.1`. 로컬 전역 npm 업그레이드는
npm이 자기 자신을 교체하다 `promise-retry`를 잃는 경합이 있어 `npx npm@11 install -g npm@11`로
우회했다. `/mnt/f`에서 `node_modules`를 치울 때 rename 후 `( rm -rf & )`로 돌리면 셸 종료와
함께 끊긴다는 것도 실측으로 확인해(1.1G가 남았다) 문서 명령을 `setsid nohup`으로 고쳤다.

## 2026-09-05 (claude) — T-352/T-353: SDK 57 동결 해제 — 진단이 6주간 틀려 있었다

`agent/claude-t352-sdk57-retry`, PR #528(squash `737b0d7a`). 구 PR #486은 대체되어 닫았다.

**동결 근거가 틀린 진단이었다.** T-353은 "`expo-modules-core`와 SDK 57이 요구하는 reanimated가
근본적으로 양립 불가능"으로 적혀 8월 26일부터 PR을 묶어 뒀는데, SDK 57은 reanimated 4.x 전체가
아니라 `bundledNativeModules.json`에서 4.5.1 / worklets 0.10.1을 핀하며 그 조합엔 충돌이 없다.
SDK 57이 널리 쓰이는데 우리만 깨졌다면 우리 구성 문제라는 사용자의 지적이 정확했다.

실제 원인은 두 겹이었다. (1) `apps/mobile`이 reanimated/worklets를 **선언하지 않아** 전이 의존
(`expo-router` `*`, `react-native-css-interop` `>=3.6.2`, `react-native-drawer-layout` `>= 2.0.0`)이
전부 열린 범위였고 npm이 늘 최신을 골랐다. (2) worklets가 0.10→0.12에서
`WorkletRuntime::executeSync`를 `runSync`로 개명했는데 `expo-modules-core@57.0.13`이 옛 이름을
불렀다 — **업스트림은 `57.0.15`(2026-09-01 게시)에서 이미 고쳤다.** 8/26 실패 당시엔 57.0.13이
최신이라 패치가 존재하지 않았을 뿐이고, 그 뒤 아무도 재확인하지 않아 6주 가까이 묶여 있었다.

여기서 배울 것: **"업스트림 대기"는 만료된다.** 대기 결정을 적을 때 재확인 방법과 주기를 함께
적지 않으면 패치가 나와도 아무도 모른다. 게다가 처음 재확인 때 나는 **peer 범위 메타데이터만
보고 "변화 없음"이라고 잘못 판단**했다 — 그 선언은 지금도 낡은 채로 남아 있고, 정작 고쳐진 것은
C++ 호출부였다. 버전 선언이 아니라 **실제 심볼을 봐야 했다.**

고치는 과정에서 **npm workspace hoisting 분열 3건**이 드러났고 셋 다 EAS 빌드를 깨뜨린다.

- **reanimated 이중 인스턴스.** `nativewind`/`css-interop`이 root로 hoist되면서 npm이 root에
  4.6.0을 peer로 깔았고 `overrides`는 `apps/mobile` 쪽에만 먹었다. 앱은 4.5.1을, NativeWind는
  4.6.0을 해석한다. reanimated는 네이티브 상태를 가져 두 벌이면 깨진다. SDK 정본 조합은
  hoisting상 **도달 불가**여서 최신(4.6.0/0.12.1)으로 통일했다 — `runSync`는 0.10/0.12 양쪽에 있다.
- **`react-native` 이중 사본.** root에 0.85.3이 남았다(`@react-native/virtualized-lists`가 그
  버전을 peer로 못박는다). `overrides`로 0.86.3 고정.
- **`expo`가 `apps/mobile`에만 중첩.** root로 hoist된 `@maplibre/maplibre-react-native`의 config
  plugin이 `require('expo/config-plugins')`에 실패해 **`expo config`가 죽었다** — `expo prebuild`도
  같은 경로라 빌드가 시작조차 못 했다. root에 `expo`를 선언해 hoist시켰다. npm이 모바일의 다른
  네이티브 의존을 이미 전부 root로 올리고 있어 expo만 빠진 것이 오히려 불일치였다.

lockfile은 전면 재생성했다 — 증분 설치로는 SDK 56 그림자 트리가 root에 통째로 남아 가지치기되지
않는다(재생성 후 3320줄 감소). 그 과정에서 **npm 10.9.7이 lockfile 없는 설치에서 arborist 버그로
죽는다**는 것도 드러나 `npx npm@11`로 우회했고 T-358로 등록했다.

검증: 네이티브 모듈 전부 단일 사본, SDK 56 잔재 0, `npm ci`(npm 10 = CI 경로) 통과,
`expo config` rc=0, **expo-doctor 21/21**, mobile tsc/lint 0, web tsc/lint 0 error, web vitest 165,
CI 8종 pass, **EAS Android development 빌드 FINISHED**(`b3a52da4`, 19분, APK 산출).

## 2026-09-02 (claude) — T-357: T-356 후속 3건 + 적대적 리뷰 2회차 P0/P1 반영

`agent/claude-t357-admin-followup`, PR #516.

- **모달 경계를 eslint로 강제.** T-356이 문서로만 두고 온 "admin base-ui / 사용자 표면
  `useModalDialog`" 분리를 `no-restricted-imports` 양방향 가드로 옮겼다. 개별 파일
  (`components/ui/Dialog`) 하나만 막으면 `trips/ConflictDialog` 경유로 우회되고, 디렉터리를
  통째로 막으면 모달과 무관한 `Button`·`FormField`까지 걸린다. `lib/useModalDialog`에서
  역방향 BFS로 **전이 도달 집합 17개 모듈**을 뽑아 그것만 막았다. 포커스 복원 대상 판별은
  `lib/focusTarget`으로 스택 밖에 분리해 admin이 가드를 넘지 않고 쓰게 했다.
- **`features` 표 헤더 정렬을 서버 정렬과 연동.** 헤더가 현재 페이지만 정렬해 화면이 사실과
  달랐다.
- **`Section` → KTM `SectionCard` 위임 + 수요 없는 모듈 3개 삭제**
  (`multi-filter-combobox` 277줄, `ui/tabs` + `tabs-variants` 155줄).

적대적 리뷰 2회차가 **P0 1건**을 잡았다. `serverSort` 헤더가 두 번째 클릭부터 죽었다 —
TanStack Table은 `sortDescFirst:false` + `enableSortingRemoval` 기본값(true)에서 desc 다음
상태로 "정렬 제거"(빈 배열)를 돌려주는데, 어댑터가 `if (!first) return;`으로 그걸 삼켰다.
서버 정렬 모드에서는 `enableSortingRemoval={false}`로 3-state 순환 자체를 끈다.
회귀 테스트는 **수정을 되돌려 실제로 실패하는 것을 확인한 뒤** 넣었다 — 첫 시도에서 되돌리기
스크립트의 문자열이 안 맞아 "수정 없이도 통과"하는 가짜 초록을 봤고, `assert`로 되돌리기
자체를 검증하게 고쳤다.

P1 반영 중 드러난 것:

- **`Section`의 `space-y-4`가 자식의 수동 마진과 겹쳤다.** 4곳에서 `mb-3`/`mt-3`이 16px 위에
  12px을 더해 28px이 됐다. 간격 소유권을 `SectionCard`로 넘기고 자식 마진을 걷었다.
- **헤더에 버튼이 필요한 패널은 `Section`을 쓸 수 없었다.** `SectionCard`는 `actions` 슬롯을
  원래 갖고 있었는데 어댑터가 막고 있었고, 그래서 `integrity`·`provider-sync`가 손으로 박스를
  만들어 한 화면에 패널 언어가 두 벌 남았다. 어댑터를 열고 손수 패널 7개를 흡수했다.
- **`Section` 렌더 계약 테스트가 0건이었다.** 소비처 60곳이 한 번에 움직이는 지점인데 CI가
  침묵했다 — 실제로 위 시각 델타를 어느 게이트도 잡지 못했다.
  `tests/AdminSectionContract.test.tsx`로 잠갔다.

## 2026-09-01 (claude) — T-356: admin UI를 kor-travel-map admin에 정렬 (Tailwind v4 + 프리미티브 이식)

`agent/claude-admin-ui-parity` (커밋 9건, 미머지). admin 화면을 kor-travel-map(KTM) admin과
색상톤만 빼고 일치시켰다. DESIGN.md가 `(admin)`을 사용자 표면 Hallmark 잠금에서 제외하고
`docs/architecture/frontend.md`가 Admin 목표 스택을 "shadcn/ui DataTable / FilterBar"로 적어 둔
것과 방향이 같다.

- **Tailwind v3 → v4 (웹만).** admin만 올리는 것은 불가능하다 — 앱 하나에 PostCSS 파이프라인이
  하나뿐이라 v3/v4가 각각 preflight를 발행하면 충돌한다. 모바일 안전성은 최소 재현 워크스페이스로
  실제 설치해 확인했다: npm이 v3를 root에, v4를 `apps/web`에 중첩시키고 NativeWind가 하드 의존하는
  v3 내부 경로 3개(`lib/util/flattenColorPalette`, `plugin`, `lib/cli/build`)가 온전하다.
  NativeWind 5는 v4를 받지만 아직 preview고 `latest`는 4.2.6이라 모바일은 v3 유지.
  토큰 정본은 `@pinvi/design-tokens` preset 하나를 유지했다 — v4 `@config`로 그대로 읽어
  웹/모바일 토큰이 갈라지지 않게 했다.
- **프리미티브 28종 + DataTable 799줄 이식.** `AdminTable`을 KTM `DataTable` 위의 어댑터로
  재작성해 소비 페이지 36곳을 한 줄도 고치지 않고 skeleton·오류/재시도·키보드 접근성을 얻었다.
- **필터 툴바 23쪽 전환.** `FilterField` 66개. placeholder를 라벨 대용으로 쓰던 것을 가시 라벨 +
  `htmlFor`/`id` 연결로 바꿨다.
- **타이포 7단(12/13.5/15/17/20/24/30px)을 admin scope로만 이식.** `text-xs`/`text-sm` 등은
  사용자 표면도 쓰는 이름이라 전역에서 바꾸면 랜딩·여행·지도 활자가 흔들린다. v4 유틸이
  `font-size: var(--text-sm)`으로 변수를 참조하는 점을 이용해 `[data-pv-surface='admin']`에서
  변수만 가렸다.
- **모달 단일화 규칙 해제(사용자 지시).** DESIGN.md의 모달 계약을 사용자 표면 한정으로 좁히고
  admin은 base-ui 기반 dialog/alert-dialog/popover/tooltip을 쓴다. 수제 `role="dialog"`
  5쪽 7개 모달을 수렴했다. 두 스택 혼용은 0건(양방향 확인).

게이트가 못 잡은 회귀를 여러 건 잡았다. 특히 **런타임 조립 Tailwind 클래스**(`max-h-[${x}]`)는
정적 추출이 불가능해 CSS가 아예 생성되지 않았고, `admin-table-scroll`을 래퍼에 달면 e2e의
`el.scrollTo`가 조용히 no-op이 됐다. 전문 리뷰어 2명 적대적 리뷰 + 교차검증으로 sticky 헤더가
행수 게이트에 묶인 P0, v4가 없앤 `button{cursor:pointer}`, `outline-none`의 forced-colors 폴백
소실, `control-line` 대비 미달(#f7f7f7에서 2.83), brand/danger tint 픽셀 충돌을 확인·수정했다.

**N150 격리 e2e가 로컬 4개 게이트를 전부 통과한 회귀를 잡았다**: v4가 `@layer`를 네이티브
캐스케이드 레이어로 발행하면서 레이어 순서가 specificity를 이기게 됐고, `components`의
`[data-mobile-layout='on'] .app-shell-tabbar`(0,2,0)가 `utilities`의 `.lg\:hidden`(0,1,0)에게
졌다. globals.css 주석이 "레이어 순서와 무관하게 이긴다"고 못박아 둔 전제가 정확히 무효화된
사례다. 앱 레벨 오버라이드 4개를 unlayered로 옮겨 해소했다.

검증: 로컬 4종(tsc/lint 0 error/vitest 145/build 57쪽) + 모바일 tsc + **N150 격리 컨테이너 e2e
169건 전체 통과**. 운영 스택 무영향(운영 repo 브랜치 전환 없음, 운영 컨테이너 9개 그대로).
부수로 runner tmpfs 64m가 trace 기록 중 ENOSPC를 내던 것을 1g 기본 + env 조절로 고쳤다.

## 2026-09-01 (claude) — M05 pair를 Map 2845e142로 재핀 + 스냅샷 핀 단일화

Map pinned rebuild가 generation 2a246fbf(Map `2845e142` / PinVi `e0750505`)로
완주했고, isolated one-shot preflight가 pair의 `full.source_revision`(3916ebfd)
불일치로 설계대로 fail-close했다. pair provenance의 admin/full을 2845e142 기준
(openapi_sha256 `6419c133…` — Map contracts/vnext 핀과 일치, canonical
`a130ad54…`)으로 갱신하고, runtime_image_digests를 generation 2a246fbf 실측
(`docker inspect --format '{{.Id}}'`: api/admin `sha256:e36b9170…`, frontend
`sha256:04790c5e…`)으로 교체했다. operation contract sha(`9a4e058a…`)는 재계산
결과 불변 — 단 이는 projection(operationId/parameters/requestBody/responses/
security) 기준이며 `components.schemas` 델타(`CurationImportManualChildView`
추가 등)는 보지 못한다. breaking 스키마 검출은 openapi_sha256/canonical이 담당.

적대 리뷰 2인이 critical을 적발했다: admin/ops 두 게이트가 같은 스냅샷을 각자
리터럴로 핀(2모듈×2리터럴)해 절반만 갱신되면 CI가 깨지는 구조. 핀을
`tests/unit/_kor_travel_map_snapshot_pin.py` 단일 모듈로 합치고 이중 핀
리터럴(리뷰 강제 장치)은 admin 게이트 한 곳만 남겼다. 런북(§갱신 절차 5)도
단일 핀 기준으로 고쳤다.

**순서 주의(리뷰 지적)**: 이 PR 머지만으로 preflight가 풀리지 않는다 — Manager
드라이버는 pair를 pinned PinVi source에서 읽으므로, 머지 후 `pin rotate-pair`
(Map 2845e142 / PinVi 새 머지 커밋) → `run-pinned-rebuild-once`로 새 generation
커밋 → 그 다음에야 isolated one-shot이 성립한다.

## 2026-08-29 (codex) — Manager isolated lifecycle 소비 상태 동기화

현재 M05 source pair는 trusted Docker Manager v6 execution마다 exact one-shot으로만 소비한다.
Map runtime admission은 rendered Compose publish, bridge gateway admin peer와 subscription까지 통과했고,
PinVi image build도 통과했다. 최신 terminal은 PinVi wrapper가 startup 직전 dynamic host port collision을
fail-close한 경우이며, PinVi source provenance·admission contract·activation receipt는 원인이 아니다.
다음 후보는 새 immutable source pair와 Manager의 port ownership 보정 후에만 실행한다. Docker Manager는
일반 lifecycle tool로 사용하며 이 consumer 기록은 PinVi 운영 문서에서만 유지한다.

## 2026-08-29 (codex) — Manager 실행 ID를 isolated admission에 실제 결박

Docker Manager의 범용 v6 execution identity를 M05의 첫 소비자로 연결했다. direct Compose
admission은 이제 source `pinset_sha256`와 Manager revision 외에 exact
`execution_identity_sha256`도 strict schema·root-owned private file·호출 인자로 모두
대조한다. 따라서 같은 source pair라도 다른 Manager release의 admission을 환경 변수만
바꿔 재사용할 수 없다. POSIX mode가 보존되지 않는 공유 mount의 pytest 임시 경로는 `/tmp`의
명시적 fixture로 한정했고, execution mismatch를 포함한 7개 회귀를 추가했다. isolated live 성공
`live-ui.json`과 서명 `attestation.json`에도 execution ID·Manager revision·pinset·runtime provenance
SHA-256을 남겨 사후 증명이 private runtime file의 cleanup에 의존하지 않게 했다.
`m05_activation_receipt.py`의 strict consumer도 isolated scope에서만 네 field와 version 4를 exact하게
수용·서명 대조하도록 같이 전환했고, 기존 staging/production version 3 receipt는 변경하지 않았다.

## 2026-08-29 (codex) — Manager-aware M05 execution identity 계약 착수

Map/PinVi v5 source pinset이 Manager revision을 digest에 넣지 않아, Manager의 실제 terminal 보정을 배포해도 같은
source pair가 이미 terminal pinset으로 막히는 구조를 확인했다. source revision이나 문서 merge로 이를 우회하면
CI·리뷰·one-shot을 불필요하게 소비하고 historical evidence의 설명도 흔들린다.

후속은 Docker Manager `ktdctl`의 v6 execution identity로 분리한다. canonical execution input은 v5 source
pinset, canonical Manager repository URL, trusted installer Manager revision이며, Manager revision은 user-controlled
CLI/환경값을 받지 않는다. PinVi direct Compose admission과 activation receipt는 이 execution identity를 exact
대조하도록 확장한다. v5 terminal evidence는 legacy audit으로 보존하고 새 v6 identity만 새 one-shot namespace를
갖는다. 문서-only merge는 즉시 병합하지만 runtime tuple/pinset을 바꾸지 않는다. raw E2E forensic은 gitignored
local 파일에서만 보관한다.

## 2026-08-29 (codex) — M05 Map health transport terminal의 PinVi 범위 분리

- Map `86d38d46…`·PinVi runtime source `3b9d6026…`·Manager `1dbd7cc…`의 pinset `9b6eab1e…`은
  trusted `ktdctl pin rotate-pair`, 단발 rebuild/public generation `match` 뒤 isolated M04/M05 E2E에서
  `map_health_transport_failed` terminal로 차단됐다. `41be91fe…`·`5512ce12…`·`b46743ea…`도 같은 Map
  host-loopback health 단계에서 끝났고, PinVi runtime·M04/M05 consumer 단계에는 도달하지 않았다.
- 따라서 PinVi provenance/consumer 코드를 terminal 원인으로 단정하거나 같은 pinset을 재시도하지 않는다.
  Manager `bc99ce1…`은 container health와 host publish socket의 일시 경합만 같은 candidate 안에서 최대 6회
  재시도한다. 새 candidate는 exact-head CI·전문 적대 리뷰와 새 Manager source를 충족할 때만 만든다.

## 2026-08-28 (codex) — M05 pair provenance의 committed Map runtime identity 재결박

- `030b12fc…` committed generation은 Map `9c64e862…`와 API image `2260ec…`, UI image `5dc547…`을 사용한다.
  기존 M05 pair provenance는 이전 Map source/image identity를 고정해 activation attestation이 fail-closed한다.
- pair의 Admin/full source와 Map runtime image identity를 이 committed generation으로 재결박했다. 이후 PinVi
  source가 main rebase로 회전했으므로 Manager도 exact rebase head로 pinset을 다시 계산한다. 기존 `030b12fc…`은
  재실행하지 않으며, 새 candidate committed 뒤에만 M04/M05 signed live attestation을 실행한다.

## 2026-08-28 (codex) — v2 permit candidate committed generation

- Manager `519edd9…`, PinVi `69a5ac65…`, Map `9c64e862…`의 pinset `030b12fc…`을 trusted n150 release에서
  `rebuild-pinned --confirm --json`으로 정확히 한 번 실행해 committed generation을 확인했다. Map application
  head `300`, Map Dagster head `29b539ebc72a`, PinVi head `20260824_0101`이 같은 generation에 결박됐다.
- 이 pinset은 재실행하지 않는다. 다음 activation 증거는 이 committed candidate를 source로 하는 isolated M04/M05
  live mutating E2E와 signed attestation만 수용한다.

## 2026-08-28 (codex) — v2 permit으로 scoped external membership cleanup

- 사용자의 완주 지시에 따라 Manager가 transaction·pinset·PinVi DB identity와 `revoke_external_memberships`를 함께
  결박한 root-owned v2 permit을 발행할 때만 target 밖 membership 자동 철회를 허용한다. legacy v1 permit 또는 다른
  scope는 PinVi가 reset 전에 거부한다.
- PostGIS 회귀는 target→external 및 external→target 두 방향 edge에서 target membership만 제거되고 external role은
  남는 것을 확인한다. database owner·role setting·shared dependency·namespace/object guard는 바꾸지 않았다.

## 2026-08-27 (codex) — external membership terminal의 non-interference 보존

- `c6c73cdf…` n150 candidate는 정확히 한 번 실행돼 `map_runtime_ready` 뒤
  `role_catalog_reset_failed/foreign_membership` terminal로 보존됐다. raw membership row·catalog 값·stderr는 읽지
  않았고 같은 pinset을 재시도하지 않는다.
- PostgreSQL `DROP ROLE`의 자동 membership 철회는 target 밖 role이 얽힌 경우 외부 principal의 권한 관계를
  바꾼다. target 네 role 내부 edge만 허용하고 target 밖 edge를 `foreign_membership`으로 fail-close하는
  isolation contract를 유지한다. 운영 권한 결정 전에는 다음 candidate를 만들지 않는다.

## 2026-08-27 (codex) — journal 이전 builder 실패의 안전 분류를 다음 후보에 결박

- `89330403…` n150 candidate는 정확히 한 번 실행되고 journal을 만들기 전에 끝났다. root-owned expected journal 부재와 종료 코드만 확인했으며, raw builder 출력·stderr·경로는 열지 않았고 같은 pinset을 재시도하지 않는다.
- Manager는 이후 pre-journal `DeploymentContractError`를 stage 고정 enum으로 봉인해 JSON에는 `prejournal_failure`와 허용 단계만 출력하게 보강했다. 이 문서 commit은 그 보강을 소비하는 새 immutable PinVi revision을 만들며, 다음 candidate는 새 source pinset에서만 한 번 실행한다.

## 2026-08-27 (codex) — target 내부 membership의 grantor provenance 분리

- `b22bfb8c…` n150 candidate는 정확히 한 번 실행돼 `map_runtime_ready` 뒤
  `role_catalog_reset_failed/foreign_membership` terminal로 보존됐다. raw membership row·catalog 값·stderr는 읽지
  않았고 같은 candidate를 재실행하지 않는다.
- reset의 기존 `foreign_membership`은 target four-role 내부 edge라도 `grantor`가 bootstrap owner가 아니면
  외부 의존으로 오판했다. `grantor`는 grant 기록 주체일 뿐 membership privilege의 roleid/member 경계가 아니며,
  target 네 role만 잇는 edge는 같은 locked transaction의 `DROP ROLE`로 함께 제거된다. roleid/member 중 하나라도
  target 밖이면 계속 fail-close하고, database owner·role setting·shared dependency·namespace guard는 바꾸지 않았다.

## 2026-08-27 (codex) — reset isolation refusal의 고정 범주 영수증

- `31fe73ad…` n150 candidate는 한 번만 실행돼 `map_runtime_ready` 뒤
  `role_catalog_reset_failed/target_not_isolated` terminal로 보존됐다. result의 고정 범주 외 raw DB 값·psql
  출력·stderr는 열지 않았고, 같은 candidate를 재실행하지 않는다.
- PinVi reset은 ACCESS EXCLUSIVE proof와 role mutation을 한 transaction으로 유지하면서
  `target_identity_invalid`, namespace/extension/object residue, membership/database-owner/role-setting/shared
  dependency를 고정 enum 하나로만 분류한다. Manager는 transaction·pinset·inode 결박을 통과한 enum만
  durable journal에 쓴다. public type residue와 stale generated-role catalog를 분리한 PostGIS integration
  회귀가 각각 거부·이후 정상 reset을 확인한다.

## 2026-08-27 (codex) — identity DTO 경계 terminal과 새 candidate 분리

- `37932169…` n150 candidate는 정확히 한 번 실행되어 `map_runtime_ready` reset intent 뒤
  `role_catalog_reset_failed/unclassified` terminal로 보존됐다. result receipt가 없으므로 PinVi reset one-shot은
  실행되지 않았고, 이 pinset·journal·DB를 재시도하거나 수정하지 않는다.
- Manager는 live `PinnedDatabaseIdentity`를 journal `PinnedRuntimeDatabaseIdentity`와 직접 비교해 항상
  mismatch가 되던 경계를 발견했다. live 값을 journal DTO로 변환한 뒤 비교하도록 보정했다. 이 기록을 포함한
  새 immutable PinVi source와 새 pinset에서만 다음 official rebuild를 한 번 실행한다.

## 2026-08-27 (codex) — fresh reset 결과 영수증의 Compose 회귀 고정

- Manager가 생성한 root-owned `0600` result file만 reset one-shot에 read-write bind mount한다.
  PinVi는 성공과 strict isolation 거부를 각기 fixed JSON schema·status·class와 permit의 transaction/pinset으로
  기록한다. stdout/stderr는 Manager의 판정 입력이 아니다.
- disposable PostGIS 16 Compose 회귀는 `public` type residue의 거부 receipt
  (`failed/foreign_namespace_object`)와 residue 제거 뒤 성공 receipt (`completed/completed`)를 실제 mount에서
  확인했다. 이 추가 증적을 포함한 immutable source만 Manager가 다음 pinset으로 결박할 수 있다.

## 2026-08-27 (codex) — fresh role-catalog reset의 template0 source 계약 고정

- n150의 `68d99705…` official candidate는 정확히 한 번 실행되어 role-catalog reset terminal로 보존됐다.
  원문·DB·permit을 복구하거나 같은 pinset을 재시도하지 않는다.
- 두 전문 적대 리뷰는 Manager가 PinVi target을 기본 `template1`에서 생성한 반면 reset이 `template0` 수준의
  empty catalog만 수용한 P1 계약 불일치를 확인했다. PinVi reset source에도 `template0` 생성 전제를 명시해,
  새 immutable PinVi revision과 새 pinset에서만 Manager의 PinVi-only `--template template0` 보정을 실행하도록
  결박한다. strict isolation predicate와 four-role 삭제 범위는 완화하지 않는다.

## 2026-08-27 (codex) — role catalog reset의 namespace residue fail-closed 보정

- 적대 데이터 계약 리뷰가 `public` enum/domain/type 등 type-only residue가 기존 empty-target query를
  통과하는 P1을 발견했다. reset transaction은 `pg_namespace`·`pg_depend`까지 ACCESS EXCLUSIVE로
  잠그고, system/temp namespace 밖을 ref로 하는 dependency를 complete namespace-scoped inventory로
  거부하도록 보정했다.
- disposable PostGIS 16 Compose에서 Manager와 동일하게 target DB를 `template0`으로 재생성했다.
  stale generated four role·membership·per-DB `SET ROLE`과 public enum을 넣은 reset은 generic
  fail-close로 끝나 role 네 개를 보존했다. enum 제거 후 reset은 role 네 개만 제거했고 normal
  open→seal→sealed verifier는 canonical이었다.
- 검증: `sh -n`, focused static unit **19 passed**, PostGIS 16 integration **1 passed**. 이 증적은
  old candidate 재시도 근거가 아니며, 새 immutable PinVi source와 새 Manager pinset만 다음 공식
  rebuild를 허용한다.

## 2026-08-27 (codex) — fresh DB와 PostgreSQL role catalog의 범위 분리 보정

- 새 `06045da…` candidate는 PinVi target database drop/create 뒤 `pinvi_role_open`에서
  `role_topology_noncanonical`로 terminal 처리됐다. 이는 DB reset이 cluster-global role membership·
  per-role setting을 지우지 않고 normal bootstrap이 expected graph만 GRANT한다는 경계 누락이다.
  raw diagnostic을 열거나 이 candidate를 재실행하지 않는다.
- 새 PinVi source는 `PINVI_ROLE_CATALOG_RESET_ONLY=1` fresh-only one-shot을 추가했다. target database가
  비어 있고 exact generated four-role의 foreign membership/database ownership/role setting/shared dependency가
  없음을 먼저 확인한 뒤에만 그 네 role을 transaction 안에서 제거한다. `DROP OWNED`·`REASSIGN OWNED`·root role
  변경·legacy/general bootstrap 수리는 하지 않으며 stderr도 generic으로 닫는다.
- 적대 리뷰의 fresh-proof/race P1 보정으로 reset은 Manager-issued root-owned `0600` permit의 pinset·transaction·
  system identifier·DB OID/name/owner를 비교하고, `pg_authid`·membership·role-setting·database·shared dependency
  catalog lock 뒤 full empty-target/foreign dependency를 재검증한다.
- 후속 Manager candidate는 durable intent를 기록한 뒤에만 이 one-shot을 DB reset과 normal role open 사이에
  호출한다. old d9·cbb·52·06045 journal은 모두 historical terminal evidence로 남기고 새 immutable source/pinset만
  한 번 실행한다.

## 2026-08-27 (codex) — sealed role topology의 target-state 호출 순서 고정

- n150 `52c6e538…` candidate가 v8 journal 전 종료한 원인은 sealed verifier가 폐기할 기존 catalog에
  `app_ownership`을 포함한 fresh target-state 후조건을 적용한 순서 불일치였다. verifier의 SQL·fixed enum·raw
  비노출 정책은 완화하지 않는다.
- 구현 계약은 Manager가 DB reset 뒤 role open → admin/migration bootstrap → migrator seal·exact PinVi head
  확인 뒤, PinVi runtime start/manifest commit 전에 same verifier를 호출하도록 고정한다. failure는 원문 또는
  reason enum을 보존하지 않는 owner-only terminal receipt로 같은 pinset을 봉인한다.
- `cbb577d3…`와 `52c6e538…` candidate/journal은 역사 증거로 보존하며 재시도·수정하지 않는다. 이 문서
  revision을 포함하는 새 immutable PinVi source와 새 Manager pinset에서만 다음 official rebuild를 실행한다.

## 2026-08-27 (claude) — T-355: 배포 게이트 bare-call errexit P0 3건 수정 (#498)

PR #487(`codex/pr477-followup`)이 codex의 실시간 작업 중이라 완전 대기했다가, codex가 merge를
마친 직후(01:44:42Z) merge된 `main`을 직접 확인했다. 이전에 적대적 리뷰(5개 관점 병렬)가
`scripts/deploy-node.sh`/`scripts/docker-app.sh`에서 찾은 P0 3건 — `if ! FUNC` 호출부 아래에서
bash errexit이 꺼진 채 하위 체크가 bare statement로 실행돼 실패해도 무시되던 문제 — 가 codex의
대규모 재작성에도 그대로 남아 있음을 재확인했다. `require_fresh_stack_identity()`,
`fresh_stack_runtime_image_proof()`, `require_direct_compose_mutation_environment()` 세 곳
모두 하위 체크를 `|| return $?`로 명시 확인하도록 고쳤다(로컬에 보존해 뒀던 커밋을 fresh
`main` 위에 cherry-pick). sed 함수 추출 재현(수정 전/후)과 관련 unit 139건으로 검증하고 T-355로
등록·PR #498·merge까지 완료했다. M05 activation 관련 그 다음 작업(Map provenance consumer·vendor
정합화)은 codex가 계속 진행 중 — 위 최근 엔트리 참고.

## 2026-08-27 (codex) — Map main Admin provenance 재vendor와 M05 UUID 결박

- Map PR #1081 merge `cf65e97345b5792420cfbc994e49ce6a7e3cd650`의 Admin/full `openapi.json`을
  SHA-256 `0a1548a94c80bab1af6ab79c10b6f07eba32450adccd8ec2751a8c5256144c1d`로 byte-exact vendor하고,
  M05 pair의 Admin/full source·canonical·operation pin을 같은 merge에 고정했다. service/user artifact와
  service provenance revision은 바이트 불변이므로 기존 pin을 유지했다.
- M04 server-side chain은 provenance의 opaque `feature_id`를 approved request reference에 대조하고,
  필수 `feature_uuid`를 M05 manual/old UUID와 각각 대조한다. receipt에는 case에서 복사한 UUID가 아닌
  검증된 provenance UUID를 기록한다. non-UUID opaque ID, ID 불일치, UUID 불일치 회귀를 추가했다.
- Map runtime image digest는 source에서 추측하지 않는다. 새 immutable Manager candidate가 Map `main`과
  PinVi exact source를 빌드·검증한 뒤에만 pair/runtime pin을 회전하고 n150 paired live E2E를 시작한다.

## 2026-08-26 (codex) — M05 topology diagnostic common evaluator와 strict transport

- sealed verifier와 normal bootstrap final gate가 약 300행의 aggregate SQL을 별도 보유하던
  drift 위험을 제거했다. `evaluate_role_topology`가 principal/catalog/fence/runtime/schema/
  migration/migrator/app/extension의 같은 10개 불변식을 평가하고, normal은 `t`/`f`, sealed
  verifier는 `status|ordered reasons` record를 받는다. evaluator는 `BEGIN READ ONLY`와 catalog
  `SELECT`, `ROLLBACK`만 사용한다.
- verifier transport는 raw psql JSON/regex/glob 수용을 제거했다. exact `canonical|` 또는
  increasing fixed enum `noncanonical|…`만 locally JSON으로 다시 만들며, empty·unknown·duplicate·
  역순·newline/multiple record·unexpected status는 `verification_unavailable` fixed JSON으로
  fail-close한다. endpoint/input failure도 기존처럼 값 없는 typed JSON이다.
- disposable PostGIS 16 Compose lifecycle proof를 확장했다. canonical 및 fixed 10-enum 전체를
  explicit catalog mutation으로 확인했고, database owner collision은
  `principal_identity`·`fence_acl`·`migrator_sealed`의 ordered multi-reason을 냈다. verifier
  fingerprint에는 role attributes, database/schema ACL, default ACL, fence function owner/ACL,
  extension owner를 포함했고 각 read-only probe 전후 동일함을 확인했다.
- 검증: `sh -n`, `git diff --check`, focused unit **13 passed**, disposable PostGIS 16 integration
  **1 passed**. 두 전문 적대 리뷰가 재검토해 P0/P1 없음, GO를 확인했다. 이 source PR은
  Manager invocation을 포함하지 않으며, merge 뒤 별도 immutable pinset/new candidate만 허용한다.

## 2026-08-26 (codex) — M05 role topology aggregate failure의 안전한 진단 설계

- fixed PinVi source `93296aee…`를 쓰는 Manager d9 candidate가 `map_runtime_ready` 뒤
  `pinvi_role_open`과 failure cleanup `pinvi_role_seal` 모두에서
  `role_topology_noncanonical`으로 끝났다. admin one-shot은 시작되지 않았고 journal phase도
  advance하지 않았다. 이는 Map runtime·admin credential 문제가 아니라 PinVi role script의
  final aggregate topology predicate가 false인 경우다.
- script는 predicate 전 root 권한으로 role attribute, membership, database CONNECT, schema,
  extension, fence function을 변경한다. Manager의 DB reset은 cluster-global role/membership/default
  setting을 제거하지 않으므로, aggregate string만 보고 d9를 재실행하면 관찰이 아니라 catalog
  재변경이 된다. manual SQL, raw Compose, automatic broad revoke로 우회하지 않는다.
- 두 전문 적대 검토는 PinVi source verifier → Docker Manager trusted invocation/pinset rotation의
  두 PR 순서를 권고했다. PinVi는 sealed-only `BEGIN READ ONLY` typed JSON을 소유하고, Manager는
  exact source·frozen Compose·global lock 아래 그 verifier를 실행하는 별 PR을 소유한다. source
  revision이 바뀌면 d9 journal은 재사용하지 않고 새 candidate가 필요하다.
- 이 PR은 첫 단계만 맡는다. canonicality를 낮추거나 stale membership/ACL을 자동 수리하지 않고,
  role/database 이름, OID, endpoint, DSN, password, raw stderr를 내보내지 않는 fixed reason enum과
  disposable PostGIS 16 regression을 추가한다. 설계 정본은
  `docs/execplan/t-vn-m05-role-topology-verifier.md`다.

## 2026-08-26 (codex) — PR487 N150 fixed-name 충돌 해소

- 새 `0dcaba0a`를 N150 격리 `pinvi-pr477-stage`에 올리기 전 fresh gate가 기존 manager의
  stopped `pinvi-app-dagster`(`tvnm05-current-pinvi`)를 발견해 정확히 중단했다. 운영/manager
  컨테이너나 운영 DB는 삭제하지 않았다.
- `infra/docker-compose.app.yml`의 Dagster/observability `container_name`을
  `PINVI_DOCKER_PROJECT` 기반으로 바꾸고 두 wrapper가 Compose interpolation에 실제 project를
  전달하게 했다. 이제 격리 project는 manager의 전역 이름과 충돌하지 않으며 fresh check는
  현재 project의 예상 이름만 검사한다.
- 이 보완 commit 뒤 N150 fresh `0100→0101` deploy/smoke, Admin live UI, 두 exact-head 리뷰와
  CI를 다시 수행해야 한다.

## 2026-08-26 (codex) — PR487 2차 적대 리뷰 P1 보완

- 정확한 `90e958885..5316b807`에 대한 두 전문 리뷰에서 직접 `migrate/up/dagster`의 fresh/N150
  우회, accepted ADR-022의 Odroid 복구 지시, direct Compose legacy 외부 DB·비정상 port·원격
  Docker target, fixed-name container 충돌을 지적했다.
- `deploy-node.sh`는 모든 mutation을 N150 x86_64 Ubuntu 26.04와 로컬
  `unix:///var/run/docker.sock`에 결박하고, `migrate/up/dagster`도 lifecycle lock 안에서
  `PINVI_DOCKER_MANAGER_UNAVAILABLE=1`·`PINVI_DEPLOY_FRESH_STACK=1`·고유 project·빈
  project/volume/network/fixed-name container 계약을 통과해야 실행하도록 보강했다.
- `docker-app.sh`는 일반/legacy DB URL을 모두 `app-postgres`로 결박하고 host port 범위와
  Docker context/endpoint를 검증한다. ADR-022/ADR-051과 활성 운영 문서의 Odroid/Windows
  fallback 모순도 정리했다. M05 문서에는 M04 verification ID를 activation nonce로 의도적으로
  공유하는 계약을 명시했다.
- 로컬 검증: 운영 targeted suite `112 passed, 2 warnings`, Ruff/format, 전체 shell syntax,
  Compose config, diff check 통과. 수정 push 뒤 새 exact head의 N150 fresh deploy/live UI,
  두 재리뷰, CI를 다시 수행한다.

## 2026-08-26 (claude) — T-351 머지 (PR #495, 통합 테스트 CI 4-shard 분리)

- 사용자가 "t351 진행"을 요청해 착수했다. `.github/workflows/api.yml`의 `lint-typecheck-test`
  job이 ruff/mypy/unit(1287+)/alembic sanity/`pytest tests/integration`(684건, 91개 파일)/
  wheel-install 검증을 전부 순차 실행했는데, T-348(PR #481)에서 이미 timeout을 15→35분으로
  올렸음에도(main 관측 최댓값 20분6초) "스위트가 더 자라면 다시 올려야 한다"는 경고가 코드
  주석에 남아 있었다 — 근본 해법은 숫자 상향이 아니라 job 구조 자체를 바꾸는 것.
- `pytest-split`(0.11.0, `pytest<10,>=5` 호환)을 `apps/api/pyproject.toml` dev 의존성에
  추가했다. `lint-typecheck-test`에서 `pytest (integration)` 스텝을 제거하고, 새
  `integration-test` job을 `strategy.matrix.group: [1, 2, 3, 4]`로 추가해 각 shard가
  `pytest tests/integration -q --splits 4 --group N`을 실행하게 했다. 각 shard는 자체
  PostGIS testcontainer를 띄우므로(`conftest.py`의 session-scope fixture, 기존
  `services: postgres`와 무관) 공유 상태 없이 안전하게 나뉜다. `.test_durations` 캐시가
  없어 pytest-split이 테스트 **개수** 기준으로 균등 분할한다(그룹당 정확히 171개).
- `aggregate-ci.yml`의 `requiredChecks`에 `integration-test (1)`~`(4)`를 추가했다 — GitHub
  Actions matrix job의 check 이름은 `"<job id> (<matrix 값>)"` 형식이라 정확히 일치해야
  한다. 이 파일은 이미 `contract-pin-consistency`를 빠뜨렸다가 "게이트가 실제로 안 기다려서
  항상 green"이 됐던 전례(그 자체가 이미 이 파일 코드 주석에 기록돼 있음)가 있어, shard 개수와
  이 배열이 어긋나면 같은 맹점이 재발한다는 경고 주석을 남겼다.
  `lint-typecheck-test`의 기존 `timeout-minutes: 35`는 재측정 근거 없이 낮추지 않고 그대로
  뒀다(T-348에서 이미 "근거 없이 줄이면 다시 걸린다"는 교훈이 있었다).
- 로컬에서 `pytest --collect-only -q --splits 4 --group N`(N=1~4)로 4그룹 분할이 정확히
  684개를 중복 없이 커버함을 확인(4×171=684, 합집합 684, 중복 0)했고, shard 1(171건)을
  실제로 로컬 실행해 168 passed/3 skipped/실패 0을 확인했다(로컬 WSL2/NTFS 환경은 DB
  round-trip이 느려 5분32초 걸렸지만 실패는 없었다).
- PR #495 CI에서 실제 4-shard 병렬 실행을 확인했다: `integration-test (1)` 2m36s→2m53s,
  `(2)` 3m1s~3m3s, `(3)` 5m24s~5m28s(가장 느림, count 기반 분할이라 무거운 파일이 몰린
  것으로 추정), `(4)` 4m3s~4m7s(같은 커밋을 두 번 CI 돌렸을 때의 값 두 개씩). `lint-typecheck-test`는
  35분 timeout이던 job에서 integration을 뗀 뒤 1m59s~2m5s로 대폭 줄었다.
  `Aggregate CI gate`가 가장 느린 shard까지 정확히 기다렸다가 5m31s~5m50s에 통과해
  `requiredChecks` 배열이 올바르게 동작함을 확인했다. 전부 green 확인 후 사용자 승인을 받아
  머지(`0b94cfd9`).
- **작업 중 얻은 새 환경 교훈 2건**(메모리로 저장): (1) Bash tool에 `wsl -- bash -lc '...'`로
  `for i in 1 2 3 4; do ... $i ... done` 같은 루프를 인라인으로 넘기면 `$i`가 매 반복 빈
  문자열로 치환된다(루프 자체는 정상적으로 4번 돈다) — 반드시 `.sh` 파일에 써서 그 파일을
  실행해야 한다. (2) 로컬 shard 분할 검증 시 처음에 이 문제로 group 값이 다 비어 결과가
  깨졌었는데, 파일 기반으로 바꾸자 바로 해결됐다.

## 2026-08-26 (codex) — PR487 적대 리뷰 P1 반영

- exact head `e442cc63`에 대한 전문 리뷰 2건이 외부 DB URL 주입, 기존 Compose project/DB volume
  재사용, 비정상 host port, N150 실행 위치 미강제, ADR-039와 ADR-067 충돌을 각각 P1으로 지적했다.
- `scripts/deploy-node.sh`에 isolated `app-postgres` endpoint, 1~65535 port, N150 x86_64 hostname,
  명시적 `PINVI_DEPLOY_FRESH_STACK=1`·고유 project·기존 container/volume/network 거부를 추가했다.
  RustFS API/console도 loopback으로 결박하고 N150 live runner/gate는 다른 호스트 fallback을 거부한다.
- ADR-039를 ADR-067에 supersede된 역사 결정으로 정리하고, Sprint/ops/geocoding/Sentry/Loki/live gate의
  현재 문서를 N150 단일 운영 기준으로 맞췄다.
- 신규 회귀 포함 Pinvi 운영 unit 53건 통과, shell syntax·Compose 정적 검증·diff check 통과.
  변경 후 exact-head N150 재배포·live UI·새 적대 리뷰·CI는 아직 남아 있다.

## 2026-08-26 (claude) — T-350 머지 (PR #485, main 이탈로 인한 충돌 해소)

- 사용자가 PR #485(T-350, 다른 세션에서 이미 구현·CI green)의 머지를 요청해 `gh pr merge`를
  시도했으나 `mergeable: CONFLICTING`이었다 — PR #485는 2026-08-25 저녁에 만들어졌는데 그
  사이 이번 세션의 T-354/T-349 관련 PR 4건(#489·#490·#492·#493)이 먼저 `main`에 들어가
  뒤처졌다.
- `agent/claude-t350-retention-elapsed` 브랜치에서 `origin/main`을 merge했다.
  `docs/tasks-done.md`에서만 실제 충돌이 났다 — 두 세션이 같은 날짜 헤더
  (`## 2026-08-26`) 아래에 각자 엔트리를 추가해서다. 시간순대로 T-354 "(2)" 섹션을 위에,
  T-350의 원본(무접미사) 섹션을 그 아래에 두는 것으로 정리했다. `docs/tasks.md`와 나머지
  대량 파일(T-354의 `react-hooks/set-state-in-effect` 리팩터가 건드린 44개 컴포넌트 등)은
  git이 자동 병합했고 실제 텍스트 충돌은 없었다 — 두 세션이 건드린 파일이 겹치지 않았다
  (T-350은 `apps/web/app/(admin)/admin/retention/page.tsx` 하나만 수정).
- 병합 뒤 `apps/web` typecheck·lint(0 에러, 경고 4건은 기존/무관)·`build`(webpack, 57
  페이지 전부 생성, `/admin/retention` 포함) 전부 재검증 통과. push 후 CI 재실행 —
  `e2e` 2m58s, `lint-typecheck-build` 2m55s, `Aggregate CI gate` 3m9s 전부 green.
  `gh pr merge --squash`로 머지(`d8d9db07`).

## 2026-08-26 (codex) — PR487 N150 단일 운영·Odroid 퇴역 및 runtime guard 보완

- PR #487을 최신 `origin/main`에 리베이스한 뒤 exported Compose dotenv(`export KEY=value`)도
  `PINVI_ENVIRONMENT`, port, database URL parser가 읽도록 보완했다.
- Compose의 app-web/app-dagster에 `PINVI_ENVIRONMENT`를 명시해 `docker-app.sh down/reset`의
  기존 runtime environment 검증이 실제 container env와 일치하도록 고정했다.
- 사용자 결정(2026-08-26)에 따라 ADR-067을 추가했다. N150을 유일한 운영 실행 노드로 두고
  Odroid의 runtime, fallback, DB/RustFS 복구, public traffic 전환, UPS hook, doctor 실행을
  지원 범위에서 영구 제거했다. 활성 runbook·진입 문서·spec은 N150 기준으로 정리하고, 기존
  ADR/Sprint/journal 기록은 역사 자료로 보존했다.
- **검증 진행 중**: shell syntax, 변경 Python의 Ruff/format, diff check 통과. 다음은 전체
  운영 unit/integration targeted suite, N150 fresh deploy, live Admin UI, exact-head 적대 리뷰
  2건, CI green이다.

## 2026-08-26 (claude) — T-349 시도 → T-VN-M05-ACTIVATION 가드로 블록

- `app.retention_runs`에 `status='executing'`이 최대 1개라는 불변식(T-343)의 DB 차원
  defense-in-depth로 새 Alembic 마이그레이션(`20260826_1352_retention_runs_single_executing_unique_`,
  partial unique index `uq_retention_runs_single_executing`)을 작성하고, advisory lock을
  우회해 직접 두 번째 `executing` 행을 INSERT하면 `IntegrityError`가 나는 회귀 테스트를
  추가했다. 로컬에서는 `pytest tests/integration/test_retention_concurrency.py
tests/integration/test_admin_retention_api.py` 9건 통과, 일회성 컨테이너에서
  upgrade→downgrade -1→upgrade 왕복, ruff/format/mypy --strict 전부 통과해 PR #491을 올렸다.
- CI의 `pytest (unit)`에서 `test_tvn40_migration_immutability.py::test_active_migration_artifacts_are_complete_and_digest_guarded`
  (PR #466, M05 production activation receipt gate)가 실패했다 — 이 테스트는
  `alembic/versions/`에 정확히 `20260824_0100`/`20260824_0101` 두 파일만 있어야 한다고
  고정해 둔 가드다. `docs/tasks.md` 상단 "현재 선점: T-VN-M05-ACTIVATION — codex/m05-activation"
  공지와 같은 맥락으로, M05 activation이 진행 중인 동안 마이그레이션 세트를 의도적으로
  동결한 것으로 판단해 이 가드를 건드리지 않기로 했다.
- PR #491은 원인 설명 코멘트를 남기고 닫았다. 마이그레이션·회귀 테스트 코드는
  `agent/claude-t349-retention-unique-index` 브랜치에 그대로 보존했고(재사용 가능),
  `docs/tasks.md`의 T-349 항목에 M05 activation 완료까지 진행 불가라는 블로커를 기록했다
  (PR #492 머지).
- **작업 중 실수 기록**: 여러 번 `gh pr comment/create --body "..."`에 백틱이 든 문자열을
  WSL 경유 없이(또는 이중 따옴표로) 직접 넘겨 Git Bash가 백틱을 명령 치환으로 해석해 본문이
  깨졌다(예: `` `docs/resume.md` ``가 통째로 사라짐) — 백틱이 든 PR 본문/코멘트는 항상 파일로
  써서 `--body-file`로 넘겨야 한다. 또한 `git checkout main -- <path>`를 워크트리에서 실행해
  로컬 `main` ref가 trunk 전용으로 매우 오래된 커밋(#462)에 머물러 있다는 걸 놓치고 문서
  파일을 옛 상태로 되돌릴 뻔했다 — 바로 `git checkout origin/main -- <path>`로 정정했다.
  worktree에서는 항상 `origin/main`을 기준으로 삼아야 한다(CLAUDE.md에 이미 명시돼 있었음).

## 2026-08-26 (claude) — T-354 Next.js 16 업그레이드 (PR #489 머지)

- `apps/web`을 Next.js 15 → 16(Turbopack)으로 업그레이드했다. 공식 codemod
  (`@next/codemod upgrade latest`, `next-lint-to-eslint-cli`)로 기계적 마이그레이션을 먼저
  돌리고, `next-intl` 버전 스큐(3.26.5 → 4.13.7), `eslint-plugin-react-hooks` v7 채택,
  eslint 9.x 유지 등 의존성 문제 3건을 정리했다.
- `eslint-plugin-react-hooks@7`의 신규 `react-hooks/set-state-in-effect` 규칙 위반 44건을
  eslint-disable 없이 실제 구조 리팩터로 고쳤다(순수 파생값 인라인화, prop 변경 시 렌더 중
  state 리셋, 마운트 fetch 중복 setState 제거). 이 과정에서 `app/(auth)/profile/page.tsx`의
  실제 버그(마운트 URL의 OAuth 에러가 나중에 조용히 지워짐)도 함께 고쳤다.
- **CI e2e 49건 실패 발견 및 원인 규명**: 실패한 스펙은 예외 없이 지도(`vworld-map-web`)를
  렌더링하는 페이지·다이얼로그·폼이었다. 로컬에서 production build(`next build && next start`)로
  재현하니 `/map` 콘솔에 `Module ... was instantiated ... but the module factory is not
available` 런타임 에러가 떴고 앱 에러 바운더리까지 전파돼 지도가 fallback UI조차 그리지
  못했다. `next build --webpack`으로는 콘솔 에러 없이 정상 렌더링됐고 실패했던 19개 대표
  e2e가 전부 통과했다 — Next 16 Turbopack 프로덕션 번들러가 vendored `vworld-map-web`
  (ADR-046)의 모듈 그래프를 청크로 나누는 과정에서 생기는 런타임 버그로 확정, 이번 리팩터와는
  무관함을 확인했다. `apps/web/package.json`의 `build` 스크립트를 `next build --webpack`으로
  고정해 CI(`lint-typecheck-build`, e2e webServer)와 `apps/web/Dockerfile`을 모두 커버했다
  (**ADR-066**, 근거·대안·후속 계획 기록).
- 로컬 전체 e2e 172건 재검증에서 지도/폼/다이얼로그 실패는 전부 해소됐고, `trip-collab`/
  `trip-attachment`/`trip-conflict`/`trip-mutations` 등 20건이 남았다 — 재실행마다 실패
  목록이 달라지는 비결정적 패턴(병렬 실행에서 통과했던 테스트가 직렬 재실행에서는 `/login`
  리다이렉트로 실패)이라 로컬 환경(WSL2 유휴 일시정지, 백그라운드 부하) flake로 판단했다.
  webpack 수정을 push한 뒤 GitHub Actions 클린 러너에서 e2e가 3m51s에 전부 통과해 이 판단을
  확인했다.
- `@next/codemod`의 `cache-components-instant-false` 변환이 15개 라우트에 추가한
  `export const instant = false`는 `cacheComponents` 미채택 프로젝트에서 빌드를 깨서 전부
  제거해 원본과 byte-identical하게 되돌렸다(Cache Components 도입은 별도 결정 필요, 스코프
  밖).
- 검증: `apps/web` typecheck·lint(에러 0)·build(webpack)·vitest(18 files/113 tests) 통과,
  CI 전체(lint-typecheck-build, e2e, Aggregate CI gate) green. PR #489 squash 머지
  (`c4656dc8`).

## 2026-08-26 (codex) — Manager role bootstrap loopback endpoint 제한 추가

- **작업**: `T-VN-41-ABC` Manager pair 재핀의 전제로, PinVi의
  `bootstrap-pinvi-runtime-role.sh`가 Manager host-network one-shot에서도 기존 role lifecycle을
  재사용할 수 있도록 endpoint 입력을 추가했다.
- **변경**: `PINVI_DB_HOST`/`PINVI_DB_PORT`는 기존 `app-postgres:5432`를 기본으로 유지한다.
  허용 endpoint 쌍은 `app-postgres:5432`와 `127.0.0.1:12800`뿐이며 모든 `psql` 호출에 같은 값을
  명시한다. `PGHOSTADDR`를 비롯한 caller libpq 접속 변수는 먼저 비우고, 임의 host·교차 port·긴
  숫자 port는 연결 전에 exit 2로 거부하는 unit 회귀를 추가했다.
- **검토 반영**: 독립 적대 리뷰가 지적한 loopback 임의 port credential 전달과 `PGHOSTADDR` 우회
  가능성을 exact endpoint pair·명시적 libpq 변수 초기화로 해소했다. 이 source PR만으로는 Manager의
  role 분리 결선이 완성되지 않으므로, Manager PR과 pin 갱신이 병합되기 전 n150 rebuild는 재시도하지
  않는다.
- **결정**: M05 role topology script를 Manager에 복제하거나 root 비밀번호를 runtime credential로
  재사용하지 않는다. upstream script의 최소·허용목록 기반 endpoint 결선 뒤 Manager가 별도 역할
  credential을 전달한다.
- **검증**: Linux `/tmp` 환경에서 endpoint 허용/거절과 `PGHOSTADDR` 무력화를 포함한 M05
  role-wiring 회귀 및 API unit 전체 `1291 passed, 1 skipped`, Ruff/format, shell syntax,
  `git diff --check` 통과.
- **다음**: draft PR의 전문 적대 리뷰와 CI를 완료한 뒤 Manager frozen Compose에 역할 분리와 one-shot
  open/seal 순서를 결선한다. 그 전에는 n150 rebuild를 다시 실행하지 않는다.

## 2026-08-26 (codex) — PR #477 rebase 후 fresh catalog·운영 복구 보강

- `origin/main` 최신 상태로 rebase한 뒤 fresh `0100` catalog fingerprint를 공통 모듈로 분리하고,
  정책·collation 같은 특수 schema object drift와 schema ACL의 의미상 동등한 표현을 검증하도록
  보강했다. 함수 owner·operator까지 fingerprint에 포함하고, 0100은 durable origin에
  fingerprint를 저장하며 0101은 이를 재계산해 확인한다.
- managed fresh topology는 bootstrap이 role topology 검사 전에 `ops` schema를
  `migration_owner` 소유로 확보하고 `pinvi_internal` admission fence를 만든다. migration
  owner에는 database CREATE를 주지 않으며, 0101 artifact의 idempotent `ops` schema 문장은
  이미 있는 managed schema에서 건너뛰어 권한 경계를 유지한다.
- deploy fallback은 migration 전 API/Dagster의 정확한 container/image와 원래 이름을 보존하고,
  새 API/Web/Dagster의 readiness·Docker healthcheck·smoke가 모두 통과한 뒤에만 snapshot을
  폐기한다. snapshot 이름은 writer 중지 전에 사전 예약 검사하므로 stale snapshot 충돌 시 기존
  writer를 건드리지 않는다. 부분 기동 실패 시 `.pinvi-predeploy`가 아닌 새 writer만 제거하고
  원래 이름·image의 writer를 복구하며, Web도 같은 rollback 대상이다. runtime container 탐색은
  Compose project/service label을 사용하고 `.pinvi-predeploy` snapshot은 destructive cleanup에서
  제외한다. 기존 Dagster가 실행 중이면 `PINVI_ENABLE_DAGSTER=0`이어도 복구 기동하며, build/pull과
  rollout은 Dagster image를 함께 준비·검증한다. one-shot migrator seal은 최대 3회 재시도하고
  실패 시 fail-close하며, reset은 env-file의 production 설정을 shell override보다 우선해 volume
  삭제를 차단한다.
- 운영 적대 재리뷰에서 확인된 rollback 범위를 보강했다. provenance 검증 함수는 같은
  Compose label의 stopped container를 직접 삭제하지 않고 fail-close하며, 각 wrapper는
  invocation 시작 시 container ID 목록을 보관해 이번 실행에서 새로 생긴 writer만 제거한다.
  기존 Dagster가 복구된 경우 flag가 꺼져도 최종 `/server_info`와 Docker health를 다시 확인하고,
  N150 migration 문서는 manager pinned pair lifecycle 명령을 정본으로 사용한다.
- 실제 Compose lifecycle 통합 테스트에서 `app-db-runtime-role` → API image build →
  `app-migrator alembic upgrade head` → role seal 순서를 실행해 fresh `0100/0101` version row,
  owner, ACL 경계를 검증했다. API Docker healthcheck/readiness에는 `/health/db`를 포함하고,
  aggregate CI API 경로에는 배포·bootstrap·lifecycle 스크립트를 추가했다. managed/fresh 경로의
  DB owner와 `app`/`ops` owner 분리를 bootstrap·0101·Compose 회귀에 결박하고, verified legacy
  handoff의 pre-convergence owner equality는 별도 조건으로 허용했다. ADR-065의 migration owner
  database CREATE 문구도 실제 ACL 정책과 일치하도록 정정했다.
- 검증: M05 PostgreSQL 통합 `32 passed, 1 warning`, Compose migrator lifecycle `1 passed`,
  API unit 기준선 `1287 passed, 3 warnings`, 관련 정적·provenance·lifecycle·설정 테스트 `91 passed`,
  strict mypy `236 source files`, Ruff/format, Python compile, shell syntax, `git diff --check` 통과.
  `apps/api/uv.lock` 사용자 변경과 N150 운영 DB는 건드리지 않았으며, DB 전문 리뷰는 GO,
  운영 전문 리뷰의 P1은 현재 작업 트리에 반영했고 새 HEAD 기준 재리뷰·CI·live admin 인증은
  아직 남아 있다.

## 2026-08-25 (codex) — PR #477 최종 fence·복구 보강

- fresh `0101`이 `0100`→`0101` 전환 전에 advisory lock·app table DML lock·DDL quiescence를
  획득하고, superuser 실행에서는 legacy database/role fence까지 사용하도록 보강했다. legacy
  handoff는 database fence 뒤 schema marker를 재확인하며, migration owner의 직접 `app CREATE`
  ACL도 bootstrap·migration 양쪽에서 거부한다.
- migration wrapper는 조건문 안의 `errexit` 비활성 경로를 제거하고 실패 시 EXIT handler가 writer
  복구와 lifecycle lock 해제를 담당하게 했다. API 복구 readiness는 `/health/db`를 사용하며,
  Dagster는 실행 flag와 무관하게 실제 실행 중이면 drain한다. 공유 개발 포트는 명시적
  `PINVI_DEV_FORCE_KILL=1` 없이는 기존 프로세스를 종료하지 않는다.
- 같은 serialization lock을 기다리는 협력 migrator는 DDL quiescence 위반으로 오인하지 않도록
  producer/helper와 `0101` consumer SQL을 동기화했다. marker TOCTOU·직접 schema ACL·복구 실패
  경로 회귀 테스트를 추가했다.
- 검증: 관련 unit `41 passed`, `0101` PostgreSQL 통합 `28 passed, 1 warning`, Ruff/format,
  Python compile, shell syntax 통과. `apps/api/uv.lock` 사용자 변경과 N150 운영 DB는 건드리지
  않았다.

## 2026-08-25 (codex) — PR #477 재심 P1 추가 보강

- fresh `0100`은 schema comment만 남기지 않고 `pinvi_internal.baseline_origin`에 baseline
  artifact hash·database OID·PostgreSQL system identifier를 기록한다. `0101`은 comment와
  `0100` version row 및 이 durable origin row·owner를 함께 확인하므로 legacy `0061` database가
  comment만 바꿔 fresh 경로로 우회할 수 없다.
- role security fingerprint가 `app`/`x_extension` relation·function·type ACL, default ACL과
  elevated role closure까지 포함하도록 보강했다. rebaseline fence는 `pg_authid`,
  `pg_auth_members`, `pg_db_role_setting`도 transaction-scoped로 잠그고 `CREATEROLE`·
  `x_extension` DDL-capable session을 fail-close한다.
- production fallback `deploy-node.sh`에도 API/Dagster drain 상태 보존·실패/종료 복구·readiness
  확인을 적용했고, fallback Postgres data volume을 named volume으로 고정했다. runbook의
  connection fence 설명도 자동 종료가 아닌 operator cleanup 후 retry로 정정했다.
- 관련 unit `20 passed`, adversarial PostgreSQL targeted `7 passed`, M05 전체 integration
  `28 passed, 1 warning`, Ruff/format/compile/shell syntax 통과. 이 보강은 아직 원격에
  push하지 않았고, `apps/api/uv.lock` 사용자 변경과 N150 운영 DB는 건드리지 않았다.

## 2026-08-25 (codex) — PR #477 적대 재심 P1 반영

- 두 전문 리뷰에서 지적된 rebaseline writer 경합을 반영했다. `0100` helper와 `0101` legacy
  handoff가 `app` 테이블을 `SHARE ROW EXCLUSIVE`로 잠가 preflight·fingerprint·version 전환
  사이의 runtime DML을 막고, 5초 안에 잡히지 않으면 fail-close한다.
- `pg_terminate_backend`로 외부 세션을 남기는 동작은 제거했다. 기존 DDL-capable 세션은 자동
  종료하지 않고 운영자가 정리한 뒤 재시도하도록 runbook과 테스트를 맞췄다.
- fresh `0100` marker와 legacy rebaseline marker를 분리해 0101 legacy handoff가 fresh marker를
  가장하지 못하게 했고, role security fingerprint에 `x_extension` ACL, function ACL, default
  ACL, `rolconfig`, `pg_db_role_setting`을 추가했다.
- `scripts/docker-app.sh migrate`가 migration·seal 실패에도 migration 전에 실행 중이던 API와
  Dagster writer를 복구하도록 lifecycle wrapper와 smoke runbook을 정리했다.
- 최신 검증은 관련 unit `20 passed`, 열린 runtime DML fence PostgreSQL 통합 `1 passed`이며,
  기존 M05 전체 통합 `26 passed, 1 warning`, Ruff/format, Python compile, shell syntax도
  통과했다. `apps/api/uv.lock` 사용자 변경과 N150 운영 DB는 건드리지 않았다.

## 2026-08-25 (codex) — PR #477 rebase 후 fingerprint·receipt 결박 재심 보강

- N150 `apply` receipt의 profile 누락, 0101 환경 profile과 receipt profile 불일치, 완료 시각
  검증 누락을 수정하고, role membership recursive closure·sequence ownership·replica identity·
  trigger deferrable 속성·canonical `search_path`를 producer/consumer 양쪽에 맞췄다.
- fresh `0100`은 `app` schema origin marker를 남기고, `0101`은 marker 또는 명시적 root-only
  legacy receipt 없이는 진행하지 않는다. role/database security fingerprint는 runtime role
  bootstrap 이후 생성하도록 운영 순서를 문서화했다.
- disposable fresh PostgreSQL 16과 보존 N150 `0061` dump probe에서 canonical catalog가 각각
  `1590 / 4f2d69decc34300c597320e8a0dc78d154bd2eb4b6dbc96f0b51ba5b05c75d94`로 재현되는 것을 확인했다.
  N150 profile은 별도 system identity digest로 target을 구분한다.
- 단위 `10 passed`, M05 PostgreSQL 통합 `26 passed, 1 warning`. N150 운영 DB·보존 dump는
  변경하지 않았고, fingerprint 산출용 임시 DB와 로컬 임시 dump는 정리했다.

## 2026-08-25 (codex) — M05 rebaseline P1 재심 보강

**작업**: 적대 재심에서 지적된 `pg_database` fence timeout 순서, legacy handoff lock 순서,
one-shot migrator URL 우회·기존 세션 생존, legacy bootstrap의 receipt fingerprint 전 ACL 변경을
같은 범위에서 보강했다.

**변경**:

- authority/identity query 전에 5초 `lock_timeout`을 적용하고, legacy path의 순서를 advisory
  serialization lock → timeout → identity proof → connection fence로 고정했다.
- `app-migrator`는 one-shot `PINVI_MIGRATOR_DB_USER`/`PINVI_MIGRATOR_DB_PASSWORD`만 사용하고,
  `PINVI_MIGRATOR_DATABASE_URL`은 deploy wrapper가 fail-close한다.
- role bootstrap은 항상 기존 migrator backend를 종료·부재 확인한 뒤에만 새 one-shot password를
  연다. legacy bootstrap은 pre-handoff `app` ACL/default ACL을 보존하며, `0101` canonical owner
  수렴 뒤 runtime grant를 복원한다.

**결정**: active Alembic graph와 final head는 계속 `0100 → 0101`뿐이다. 중간 `0062~0064` 재결박을
되살리지 않으며, M05 activation과 production DB mutation은 수행하지 않았다.

**발견**: 전체 unit test의 권한 검증은 Windows mount 임시 디렉터리에서 mode를 보존하지 않아
실패한다. `TMPDIR=/tmp` Linux 임시 공간에서 재실행하면 코드와 무관한 이 환경 실패 없이 통과한다.

**검증**: 정적 35건, PostgreSQL fence·legacy ownership 3건, Docker migrator lifecycle 1건,
`0101` PostgreSQL integration 24건, API unit 1,271건, Ruff/format, strict mypy 235 source files,
shell/Compose 검증을 통과했다.

**다음**: 최신 `main` rebase·push 후 두 전문 적대 재심과 GitHub CI, 격리 N150 paired browser
E2E를 모두 통과시킨 뒤에만 PR #466 merge를 검토한다.

## 2026-08-24 (codex) — M05 rebaseline 단일 final head 재결박

- 최신 `main` rebase 뒤에 남은 `20260824_0065`·`0066` 좌표 출처 migration을 별도 head로 두지 않고
  `20260824_0101`에 흡수했다. active graph는 다시 `0100 → 0101` 두 revision만 가지며,
  `FINALIZE_SCHEMA_REVISION`과 `ck_ktm_ct_boundary_contract`는 최종 `0101`에서만 재결박된다.
- `0101` fresh install이 `coord_source` 컬럼·허용값 CHECK·`reverse_geocode` purpose까지 설치하는
  PostgreSQL 계약 검증을 추가했다. fresh migration 및 artifact immutability 회귀 17건이 통과했다.
- production DB mutation과 M05 activation은 수행하지 않았다. 남은 merge gate는 최종 적대 리뷰,
  GitHub CI, 안전한 N150 paired live browser E2E다.

## 2026-08-24 (claude) — T-325: 지도 진입 시 단말기 위치로 중심점 (웹·앱)

`docs/architecture/user-location.md` §1이 "지도 초기 중심점(앱 진입 시), 시군구 수준(~1km),
세션당 1회"를 사양으로 두고 §5에 폴백 체인까지 규정해 뒀는데 구현이 없었다. 양쪽 다 서울시청
고정에서 시작했고 사용자가 버튼을 눌러야만 자기 위치로 갔다. 그 사양을 이행했다.

**착수하자마자 선행 블로커가 나왔다** — `packages/api-client`가 `/users/consents`를 호출하는데
서버 라우터는 `APIRouter(prefix="/users/me")`라 실경로는 `/users/me/consents`다. 라이브에서 옛
경로는 404였고, e2e route mock이 그 경로를 가로채 결함을 가려 왔다. 즉 **웹·앱의 동의 조회/기록/
철회가 전부 죽어 있었다**. 화면은 동의를 받은 것처럼 보였지만 서버에는 아무것도 기록되지 않았다.
이걸 고치지 않으면 "동의가 있는 경우에만 자동 센터링"이 영원히 false다.

**게이트 순서를 계약으로 삼았다**(`packages/domain/src/mapCenter.ts`): 권한(프롬프트 없는 조회) →
동의 → 취득 → 국내 범위. 권한을 먼저 보는 이유는 권한 없는 사용자에게 동의 왕복조차 만들지
않기 위해서고, 실제 취득은 동의까지 확인한 뒤에만 일어난다. 자동 경로는 어떤 모달도 띄우지 않는다.

**적대적 리뷰(전문 2인 × 3각도, 제기 30건)가 차단 3건을 잡았고 전부 내가 만든 결함이었다.**
① 세션 캐시 분기가 두 게이트보다 **앞에** 있어 캐시가 잡힌 뒤에는 동의를 철회해도 계속 그 좌표로
센터링했다. ② 자동 경로가 TTL 60초 동의 캐시를 그대로 믿었고 `invalidateLocationConsent()`는
호출자가 0건인데 docblock은 "철회하면 이 함수가 잠근다"고 단언하고 있었다 — 동의→철회→60초 내
재진입이면 철회한 사용자의 좌표를 취득한다(위치정보법 §16). ③ 모바일 3초 타임아웃이 `resolved`를
세우면 effect deps가 바뀌어 cleanup이 돌고, 진행 중이던 측위 결과가 `!alive` 가드에 걸려 버려졌다.

**위생 사고도 있었다** — `git add -A apps docs packages`가 Dagster 임시 홈(`schedules.db` 11MB
포함 6개)과 추적 대상이 아닌 `uv.lock` 2개를 커밋에 넣었다. 히스토리에서 제거하고 `.gitignore`에
`.tmp_dagster_home_*/`를 추가했다. **경로를 넓게 잡은 `git add`는 스테이징 목록을 눈으로 확인한
뒤에만 커밋한다.**

리뷰의 minor 지적도 같은 PR에 반영했다: MapLibre가 프로그램 카메라 이동에서도 zoomstart 계열을
발화한다는 사실에 맞춰 사용자 조작 감지를 `originalEvent` 기준으로 정정, 모바일 버튼을 지도 mount
전까지 잠금, `docs/api/users.md` §3.1~3.3을 실제 서버 계약(PUT/DELETE, 평면 배열)으로 정정,
CHANGELOG 항목 추가. 범위를 넘는 두 건은 T-326(동의 철회 이력이 재동의로 지워짐)·T-327(서버측
동의 강제·버전 대조 부재, 국내 판정 bbox 한계)으로 분리했다.

## 2026-08-24 (codex) — M05 Alembic rebaseline 최신 main 통합

- 최신 `main` 리베이스에서 post-`0061`의 location-audit·동의 이벤트·좌표 출처 `0062~0065`가 M05 branch의
  같은 revision 번호와 충돌함을 확인했다. active graph는 `20260824_0100 → 20260824_0101`로 유지하되,
  `0100`은 PostgreSQL 16 `0061` app catalog 기준선, `0101`은 upstream 변경과 M05
  anchor·append-only audit/receipt·최소 ACL 계약을 함께 적용하도록 재정렬했다.
- root-only rebaseline helper는 정확한 `0061` version row, final-boundary sentinel, M05 object
  부재, `COLLATE "C"` structural catalog fingerprint와 root-owned fresh backup checksum을 모두
  확인한 뒤 version row 한 행만 `0100`으로 바꾼다. PostgreSQL 16 disposable `0061 → 0100 → 0101`
  리허설과 N150 read-only preflight가 통과했다. 통합 `0101`의 fresh bootstrap·rebaseline,
  동의/위치 감사·M05 복구 focused PostgreSQL 회귀 147건도 통과했다.
- `verify_m05_hotswap_release_receipt`를 migration owner 소유 `SECURITY DEFINER` 함수로 추가해,
  fence role에 `x_extension` 권한을 넓히지 않고 receipt hash를 검증한다. 운영 DB mutation과 M05
  activation은 수행하지 않았다.

## 2026-08-24 (codex) — M05 Alembic `0100/0101` rebaseline 정책

- N150 운영 DB를 read-only로 확인했다. PostgreSQL 16, `20260821_0061`, 실제 app 데이터 보유,
  M05 `ops` 객체 없음이다. API mount에서는 backup artifact를 확인할 수 없으므로 production
  전환 전 fresh root-only snapshot을 필수 gate로 둔다.
- ADR-065는 active graph를 `0100` full baseline과 current main·M05 `0101` 통합 revision만으로
  재구성한다.
  과거 revision upgrade는 지원하지 않되, 현재 N150 `0061` DB는 backup proof와 catalog fingerprint가
  모두 맞을 때에만 version row를 `0100`으로 전환하고 `0101`을 적용한다.
- M05 activation은 계속 `false`이며 production DB mutation은 별도 승인 전까지 하지 않는다.

## 2026-08-24 (codex) — M05 durable release receipt·forensic recovery 완결

- release failure에서 schema rename-back·restore candidate 삭제·ACL/CONNECT 자동 복구를 없앴다.
  forensic marker는 최초 mutation 전부터 `prepared → fence_intent → fence_applied → restore_ready
→ switched → fence_release_intent → fence_released`를 append-only로 남기며, latch된 marker는 새
  hotswap을 차단한다.
- 이후 `20260824_0101`로 통합된 M05 receipt 계약은 `ops.m05_hotswap_release_receipts`, `ENABLE ALWAYS` append-only
  trigger, target DB owner에만 한정한 `SELECT`/`EXECUTE` ACL과 canonical topology/receipt 함수를
  설치한다. CONNECT release와 receipt insert는 같은 transaction으로 commit한다.
- root recovery는 `fence_release_intent`도 raw marker/history SHA-256, receipt의 digest/OID/ACL
  binding, target catalog·CONNECT state를 read-only로 대조한 경우에만 archive한다. receipt가 없거나
  recovery latch가 있으면 fail-closed 한다.
- M05 관련 unit 96건, PostgreSQL hotswap preflight 8건, Alembic receipt migration/ACL/불변성 5건,
  PostgreSQL 16 recovery authority proof를 통과했다. activation은 계속 `false`이며 운영 DB mutation은
  별도 변경 승인 범위에 두었다.

## 2026-08-24 (codex) — M05 trusted hotswap root 입력 경계 보강

- staging/production schema-swap의 DB URL·role·source identity·backup 경로를 caller
  environment에서 제거하고 root:root `0600` `/etc/pinvi/trusted-hotswap.json`의 exact field로
  옮겼다. fixed `/usr/bin/python3 -I` entrypoint와 `env -i` root launcher만 이를 읽으며
  `PYTHONPATH`, `PG*`, `PINVI_*`, caller `PATH`를 포함한 추가 환경은 config/DB/runner 실행 전에
  거부한다.
- root launcher의 root 검사도 fixed `/usr/bin/id`와 먼저 고정한 `PATH`만 사용한다. caller
  `PATH`의 가짜 command가 root 권한으로 실행되지 않는 subprocess 회귀를 추가했다.
- `prepare-drain --confirm`은 quiescent writer/empty M05 advisory lock의 read-only proof와
  snapshot SHA-256·target identity를 15분 single-use receipt로 봉인한다. receipt는 archive
  hard link 뒤 unlink하고, unlink 실패는 archive와 pending marker를 함께 남겨 fail-closed 한다.
- 아직 M05 activation은 `false`다. 다음 작업은 release failure 후의 자동 schema rollback 및
  restore candidate 삭제를 제거하고 forensic lifecycle transition을 실제 runner에 결박하는 일이다.

## 2026-08-24 (codex) — T-323 Web E2E required gate 착수

- `web.yml`은 `lint-typecheck-build`와 별도로 Playwright `e2e` job을 실행하지만 aggregate gate가
  build job만 기다리고 있어, E2E 실패가 유일한 required check에 반영되지 않는 경로를 확인했다.
- 변경 파일에 Web/packages가 포함되면 aggregate가 `lint-typecheck-build`와 `e2e`를 모두 기다리도록
  고치고, workflow 인덱스와 열린 작업 원장의 현재 선점을 동기화한다.
- PR CI에서 exact head의 Playwright job과 aggregate gate가 함께 green인지 확인한 뒤 T-323을 완료
  아카이브로 이동한다.

## 2026-08-24 (codex) — T-324 Google OAuth 런타임 설정 복원 착수

- API와 Web의 Google OAuth 구현·버튼은 남아 있었지만 `infra/docker-compose.app.yml`이 Google
  client ID/secret을 API 컨테이너에 전달하지 않아 `/auth/oauth/providers`가 Google을 disabled로
  판정하는 경로를 확인했다.
- Compose의 Google 설정 전달과 `infra/.env.prod.example`의 운영 입력 항목을 복원하고, 두 파일의
  계약을 고정하는 단위 테스트를 추가했다. 실제 client secret은 파일이나 로그에 기록하지 않는다.
- T-324를 열린 작업 원장에 추가했으며, PR CI와 격리 live UI에서 로그인 화면의 Google 버튼 및
  API provider 상태를 확인한 뒤 완료 아카이브로 이동한다.
- 2026-08-24 검증에서 API provider 응답의 Google 항목이 `enabled: true`이고, 실제 브라우저가
  `/login`에서 Google 버튼을 표시한 뒤 Google authorize 요청을 시작했다
  (`LIVE_OAUTH_UI=passed provider=google button=visible authorize=started`). N150 실행 대상이
  확인되지 않아 로컬 Linux 실브라우저를 fallback으로 사용했으며, client secret과 authorize
  URL 값은 기록하지 않았다.

## 2026-08-22 (codex) — Map #1051 service 계약 byte 대조 및 재vendor

- Map `packages/kor-travel-map-api/openapi.service.json`과 PinVi vendor를 대조해 기존
  `e1152a…`가 stale임을 확인했다. Map PR #1051 merge
  `db319a4798229098d04e68e3ac64338183ad547f`의 service SHA-256은
  `99ba6c178bf55401d3e1bb638a01b96f66bbac38d604534aa126a70f4be53d3d`다.
- 차이는 admission 상한(1,000,000 item/512 MiB → 500,000 item/56 MiB)과 request-bound
  material compaction typed `410` 응답이다. service snapshot, provenance, runtime/CI pin,
  M05·feature request 계약 테스트와 관련 문서를 같은 PR에서 갱신했고, Map #1054 full/admin
  artifact도 `fadc029c`/`2c02ecfe…` 기준으로 함께 재vendor했다(user pin은 유지).
- T-VN-41C receipt는 새 exact pair의 CI·두 전문 적대 리뷰·격리 live proof 전까지 `pending`이다.

## 2026-08-22 (codex) — M04 Feature request 식별자 consumer 중립화

- 범용 Feature request queue는 Pinvi 전용 기능이 아니므로 service token 설정을
  `KOR_TRAVEL_MAP_FEATURE_REQUEST_TOKEN`으로 바꾸고 Python 설정 필드에도 `pinvi` 접두사를
  제거했다. `.env` 예시·compose·M04 실행계획·검증 테스트를 함께 갱신했다.
- 외부 API 호출 상관관계 extension key도 `request_id`로 통일해 feature request client와
  공용 middleware/admin client 사이의 이름이 제품에 종속되지 않도록 했다. 기존 HTTP header와
  Map 계약 payload는 변경하지 않았다.

## 2026-08-22 (codex) — T-273 보류 및 작업 원장 정리

- 최신 `origin/main` 기준으로 T-VN-40과 T-VN-M04의 merge·paired acceptance·격리 browser evidence를
  대조하고 완료 아카이브로 옮겼다. 완료된 T-321도 열린 원장에서 제거했다.
- T-273은 geofence 운영 설정과 전용 staging Web/API가 준비될 때까지 `보류`로 이동했고, T-274는
  v1.0.0 릴리즈 후속으로 유지했다. T-323은 E2E required check 결정 작업으로 남겼다.
- 기존 M04/M05 구현 브랜치를 최신 `main`에 그대로 재생하면 이미 머지된 커밋을 중복 적용하며 충돌하므로,
  원장 변경은 `origin/main`에서 새 작업 브랜치로 분리했다. 기존 브랜치와 미추적 `apps/api/uv.lock`은
  변경하지 않았다.

## 2026-08-21 (codex) — Hallmark Admin M04/M05 반응형·접근성 재설계

- 잠긴 PinVi `modern-minimal · Workbench` 디자인 시스템 안에서 M04 제안 검토와 M05
  참조 조정 증거 화면을 정비했다. 다이얼로그가 목록 재렌더·breakpoint 변경 뒤에도
  `data-focus-return-key`의 현재 보이는 trigger를 다시 찾아 키보드·데스크톱·모바일 focus를
  복원하고, 관리하는 배경 inert만 해제하도록 경계를 좁혔다.
- 전문 적대 시각 리뷰가 확인한 모바일 nav scroll rail의 폭 전파는 `[contain:layout_paint]`로
  막되 rail 자체의 가로 스크롤은 유지했다. 모달의 root scroll lock도 중첩 모달 종료 시 원래
  inline 값을 복원한다.
- N150 격리 Playwright에서 M04/M05 전체 browser E2E 19건(포커스·320/375/414/768px root
  overflow 포함)을 통과시켰다. 두 전문 적대 리뷰는 모두 P0/P1 없이 GO를 냈고, 시각 리뷰는
  nav 자체 scrollLeft 이동·4개 폭 dialog 경계·root 비스크롤도 실측했다. GitHub CI의
  lint/typecheck/unit/build와 e2e도 모두 green이며 draft는 그대로 유지한다.

## 2026-08-21 (codex) — T-VN-M04/M05 fresh non-owner paired 브라우저 E2E 재완료

- 새 격리 PinVi DB를 branch head로 다시 올려 runtime login의 x_extension 권한이
  USAGE=true / CREATE=false / direct role membership=false인 상태에서 기동했다. TCP readiness
  retry도 실제 fresh bootstrap에서 통과했다.
- 일반 POI 생성과 검증된 Map alias-map UUID shadow 이관을 non-owner runtime으로 마친 뒤, M04
  feature request의 PinVi 관리자 브라우저 승인과 Map final manual_request 승인을 실행했다.
- Dagster 전용 candidate writer가 만든 새 case는 Map admin decision writer의 rebind event로
  terminal 처리했다. PinVi worker는 impact 1건의 applied receipt를 commit하고 Map ACK까지 남겼으며,
  M05 관리자 브라우저 E2E가 action·이전/대체 Feature·영향 행을 읽기 전용으로 검증했다.
- 이 증거는 N150의 disposable Map/PinVi paired stack에만 남긴다. 운영 activation이나 code PR merge는
  수행하지 않았다.

## 2026-08-21 (codex) — M05 head final-boundary 재결박

- M05 `20260821_0060`/`0061`이 Alembic head를 전진시켰는데 final boundary의 service pin과
  `ck_ktm_ct_boundary_contract`가 `0059`에 남아 CI의 finalization 회귀 4건이
  `schema_revision_mismatch`로 중단했다. `0061`은 append-only `ENABLE ALWAYS` 전제를 포함한
  현재 head를 DB CHECK에 재결박하고, service `FINALIZE_SCHEMA_REVISION`도 같은 값으로 맞췄다.
- 표적 final-boundary/constraint Postgres 회귀는 5 passed다. 테스트 subprocess가 `alembic`을
  찾도록 virtualenv `PATH`를 명시한 실행 환경에서 검증했다.

## 2026-08-21 (codex) — T-VN-M04/M05 격리 paired 실제 browser E2E 완료

- M04 관리자 승인 뒤 Map manual_request queue 승인, M05 rebind event, PinVi applied receipt와 Map ACK를
  같은 격리 paired stack에서 확인했다.
- M05 관리자 화면은 receipt action·이전/대체 Feature·영향 행을 정확한 definition list label/value
  쌍으로 읽기 전용 검증한다. N150 Playwright browser E2E와 web lint·typecheck·production build를 통과했다.
- fresh isolated DB에서는 PinVi runtime role의 x_extension schema USAGE 누락으로 일반 POI 쓰기가
  거부됐다. 대상 stack에만 임시 grant를 적용했으며 M05 activation 전 bootstrap/migration 영구 보정이 남는다.

## 2026-08-21 (claude) — T-321: 전제가 틀렸던 조사와 CI 실행 범위 교정

T-VN-42 검증 중 `vitest run`이 18파일 중 6개를 결과 없이 끝내는 걸 보고 "조용히 건너뛰고 exit 0"이라고
판단해 리포터 가드를 만들었다. **적대적 리뷰가 이 전제를 무너뜨렸고, 리뷰가 옳았다.**

**틀린 전제**: vitest는 워커 기동 실패를 삼키지 않는다. 그 오류들을 unhandled error로 모아
`Unhandled Errors` 블록에 파일명과 함께 출력하고 `process.exitCode = 1`을 설정한다. 실제 문제는
**요약 줄이 실행된 것만 세어 과소 집계**(`Test Files 12 passed (12)` — 계획은 18)하는 것이고,
CI가 거짓 green을 내지는 않는다. CI 이력 132 run 전수 조사에서도 실제 누락은 0건이었다.

**왜 틀렸나 — 검증 하네스 결함**: `wsl -d ... -- bash -lc "cmd; echo exit=$?"` 형태로 종료 코드를
쟀는데, 이 경로에서는 **바깥 셸의 `$?`가 먼저 치환돼 항상 0**이 나온다(`false; echo $?` → 0으로 확인).
같은 세션에서 npm이 직접 `npm error code 1`을 찍은 실행이 있었는데도 그 신호보다 내 계측을 믿었다.
앞으로 종료 코드는 스크립트 파일에 담아 측정한다(`bash /path/script.sh`).

**결정**: 리포터 가드는 vitest가 이미 내는 실패 신호를 중복하고, `reporters`를 명시하는 대가로
기본 주입 블록(`default` + CI `github-actions`)을 수동 유지해야 하는 함정만 남긴다 — 철회했다.

**남긴 것 — 조사 중 드러난 진짜 구멍**: CI 테스트 스텝이 `npm test --workspace @pinvi/web`이라
`packages/domain`(19파일 88테스트)과 `packages/schemas`(5파일 16테스트)가 **한 번도 실행된 적이 없었다**.
루트 `npm test`는 이미 `--workspaces --if-present`라 워크플로 한 줄 교체로 CI 보호 범위에 들어왔고,
세 워크스페이스 43파일 224테스트가 통과한다(CI에서도 확인). 요약 줄 과소 집계와 대응은
`docs/conventions/testing.md` §6.1에 남겼다.

## 2026-08-21 (claude) — T-VN-42 종결: 공개 `status` 필드 제거(breaking)

Map 3축 feature state cutover(`1f2bdc3a`)로 user 표면에서 사라진 뒤 web/mobile 계약 때문에 **항상
None인 키**로만 남아 있던 `status`를 공개 계약에서 걷어냈다. 이걸로 T-VN-42의 마지막 열린 항목이 닫힌다
(admin 축 3건은 #443·#456이 이미 흡수했다).

**제거 범위** — 서버 `FeatureSummary`/`FeatureDetail`/`DetailCardBase`(detail-card 5 arm 동시)와 Zod 미러
`FeatureSummarySchema`/`FeatureDetailSchema`/`detailCardBase`(7 arm 동시). 저장소 안 실제 소비처는
`FeatureMapView`의 `data-feature-status` DOM 속성 하나뿐이었고 그 속성을 읽는 코드·셀렉터가 0건이라
표시 동작은 바뀌지 않는다. 값이 v0.2.0 이후 한 번도 null이 아닌 적이 없었으므로 이 필드로 분기하던
클라이언트는 이미 아무 정보도 못 받고 있었다 — 그래도 공개 `/v1` 응답에서 키를 지우는 계약 축소라
CHANGELOG에 breaking으로 적었다.

**게이트 3중** — 이 필드는 되살아나도 런타임 예외를 만들지 않는다(`schemas/feature.py`에 `model_config`가
없어 pydantic 기본 `extra="ignore"`, `mypy --strict`는 `app`만 검사, `build_detail_card`는
`dict[str, Any]`를 `**common`으로 splat해 kwarg 정적 검사도 통하지 않음). 그래서 ① 선언 필드 집합을
**등호**로 못박고(이름만 바꾼 재도입까지 잡는다) ② `app.openapi()` components에서 부재를 단언하고
③ Zod shape 등호 + strip 결과 키 부재를 웹 vitest에 걸었다. 기존 누출 방지 테스트 3건은 지우지 않고
wire 표현 단언으로 방향만 뒤집었다 — 선언과 값이 함께 되살아난 조합을 응답에서 잡는다. (투영만
되돌리는 경우는 필드가 없으면 pydantic이 값을 버려 새어 나갈 값 자체가 없다. 적대적 리뷰가 초기
서술의 이 부분을 정확히 지적해 문구를 고쳤다.)

**곁다리로 발견** — `vitest run`이 fork 워커 기동에 실패한 파일을 조용히 건너뛰고 **exit 0**으로 끝난다
(로컬에서 18파일 중 3~6개 누락, `Failed to start forks worker` 로그만 남음). CI에서 같은 일이 나면
false-green이라 T-321로 등록했다. 이번 검증은 누락분을 개별 실행해 18파일 전부 통과를 확인했다.

## 2026-08-21 (codex) — T-VN-M05 runtime DB owner 분리 및 readiness 보정

- app schema/table/trigger migration owner와 API/Dagster runtime login을 분리했다.
  `app-db-runtime-role` one-shot은 `PINVI_APP_DB_USER`를 non-superuser, non-owner,
  `NOINHERIT` login으로 만들고 기존·이후 `app` object의 필요한 DML/sequence grant만 부여한다.
  `app-api`/`app-dagster`에는 runtime URL만, `app-migrator` one-shot에는
  `PINVI_MIGRATOR_DATABASE_URL`만 전달한다. M05 evidence trigger를 runtime이
  `ALTER TABLE ... DISABLE TRIGGER`로 끌 수 없게 한 경계다.
- `restore-db.sh`는 `CREATE SCHEMA`/`pg_restore --clean` 전에 runtime login의
  non-superuser/non-owner 조건 또는 single-owner 조건을 확인한다. preflight 실패는 대상
  schema를 바꾸지 않는다.
- Map permanent pairing fault는 external error code를 health에 반사하지 않는 고정 enum으로
  축소하고, `/health/feature-reference-reconciliation`은 enabled+fault에서 503을 반환한다.
  image healthcheck와 deploy/smoke probe도 이 ready route를 함께 검사한다. mock Playwright는
  `PLAYWRIGHT_BASE_URL`의 실제 포트에 전용 Next server를 띄워 다른 worktree artifact 재사용을 막는다.
- disposable source→fresh target 실제 drill에서 `pg_dump → pg_restore --no-owner
--no-privileges` 뒤 M05 delivery attempt 1건을 runtime login으로 읽었다. runtime login의 trigger
  disable와 direct UPDATE는 모두 실패했다. 별도 compose role drill도 runtime role이 owner가 아니며
  superuser/role-creation/database-creation 권한이 없음을 확인했다.
- M05 activation은 계속 `false`다. 실제 non-owner role no-owner restore drill과 N150 isolated
  Map/PinVi browser E2E가 남아 있다.

## 2026-08-21 (codex) — T-VN-M05 적대 재심 보정

- 동일한 blocked observation은 마지막 immutable attempt의 event SHA, block fingerprint,
  observation root가 모두 같을 때 재기록하지 않는다. blocker material이 바뀌면 다음 sequence를
  append하고, 해소되면 final receipt와 applied attempt로 정상 전이한다.
- M05 evidence trigger는 `ENABLE ALWAYS`로 올려 `session_replication_role = replica`에서도
  update/delete/truncate를 거부한다. integration fixture의 schema cleanup은 superuser test-only
  trigger disable/restore를 명시해 runtime 우회로 오인되지 않게 했다. fresh `--no-owner
--no-privileges` restore는 단일-role schema-owner를 대조하거나
  `PINVI_RESTORE_APP_ROLE`의 table/sequence grant를 명시적으로 재적용한다.
- read/ACK worker는 Map의 401/403/422/503 pairing fault에서 poll-rate 재시도하지 않고 멈춰
  `/health/feature-reference-reconciliation`에 비밀 없는 fault를 남긴다. ACK cursor는 해당 event
  sequence 이상이어야 하며, admin evidence API/Zod는 applied/blocked receipt·latest attempt shape를
  fail-close하고 DB-side page로만 목록을 읽는다.
- 검증: focused Python unit 11건, M05 PostGIS integration 8건, Ruff/format, strict mypy,
  schema Vitest 2건, schema/web typecheck를 통과했다. M05 activation과 N150 isolated paired live UI
  E2E는 여전히 미완료라 `false`다.

## 2026-08-21 (codex) — T-VN-M05 local projection safety regression 완료

- `tests/integration/test_feature_reference_reconciliation.py` 7건이 실제 PostGIS migration에서
  통과했다(110.84초). rebind receipt, commit 뒤 ACK, partial-pair block, append-only trigger,
  admin evidence read, curation receipt-bound block, 미종결 suggestion block, 두 consumer의 같은 event
  race(terminal receipt 1건·applied attempt 1건)를 포함한다.
- testcontainers가 만든 ephemeral PostgreSQL/Ryuk 컨테이너는 검증 뒤 제거했다. 13805 mock E2E의
  Next build 응답 문제와 N150 paired live UI E2E는 별도 미완료 상태로 유지한다.

## 2026-08-21 (codex) — T-VN-M05 no-owner restore drill과 fresh schema bootstrap

- 별도 임시 PostGIS source에서 `20260821_0060` head를 올리고 applied receipt 1건, delivery attempt
  2건, impact 1건을 넣어 `pg_dump --no-owner --no-privileges`했다. 빈 별도 destination에서 같은
  옵션의 `pg_restore` 뒤 M05 head와 `2/1/1` relation count가 보존됐고, 복원본의 append-only trigger도
  UPDATE를 거부했다.
- drill 첫 시도는 `pg_dump --schema=app`가 `CREATE SCHEMA`를 담지 않아 빈 destination에서 실패했다.
  `restore-db.sh`가 validated schema 이름으로 `CREATE SCHEMA IF NOT EXISTS`를 먼저 실행하도록 고쳐
  fresh destination에도 no-owner restore가 되게 했다. 이 명령은 기존 schema의 ownership/ACL을
  바꾸지 않는다.
- drill source/destination 컨테이너는 모두 종료·자동 삭제했다. activation은 paired live UI E2E와
  최종 전문 적대 리뷰 전까지 계속 `false`다.

## 2026-08-21 (codex) — T-VN-M05 reconciliation evidence admin 읽기 경계

- admin/operator만 `GET /admin/feature-reference-reconciliations`와 event detail을 통해 PinVi의
  append-only delivery attempt, terminal receipt, row-level impact를 읽는다. 이 경계는 Map
  subscription 생성·lease·ACK·local mutation을 전혀 수행하지 않는다. terminal receipt가 없는
  event는 마지막 `blocked` 관측만 표시하며 receipt로 가장하지 않는다.
- Web에는 receipt/blocked hash와 영향 행을 읽기 전용으로 보는 `Feature 참조 조정 증거` 화면과
  mock Playwright spec을 추가했다. API route OpenAPI smoke, Python Ruff/format, strict mypy와
  schema/api-client/web typecheck는 통과했다.
- 이 worktree의 13805 격리 Next production build/Playwright는 서버가 응답하지 않아 완료 증거를
  만들지 못했다. 따라서 mock UI와 N150 paired live UI E2E는 모두 미완료이며 activation은 계속
  `false`다.

## 2026-08-21 (codex) — T-VN-M05 local receipt·paired worker 첫 tranche

- `20260821_0060` migration으로 Map reconciliation event의 append-only delivery attempt,
  final applied receipt, row-level impact relation을 `app` schema에 추가했다. 모든 세 relation은
  update/delete/truncate trigger가 막으며 event UUID xact advisory lock으로 receipt 부재 경쟁도
  직렬화한다.
- read/ACK 전용 token, exact service vendor pin, 별도 HTTP transport와 default-off lifespan worker를
  추가했다. local transaction이 final receipt를 commit한 뒤에만 ACK하며, partial pair·curation
  receipt-bound POI·미종결 suggestion은 mutation/ACK 없이 blocked attempt로 남긴다.
- 실제 PostGIS migration 통합 검증은 rebind, terminal suggestion nonmutation, local receipt replay,
  partial-pair block, append-only trigger, commit 뒤 ACK 순서를 통과했다. activation은 계속 false다.

## 2026-08-21 (codex) — T-VN-M05 paired consumer 실행계획 고정

- Map draft PR #1029 head `037e24698f74e2067ea7c8572b044076dc0ac89c`의 vendored
  service 계약을 기준으로 PinVi의 durable Feature 참조 재결합 실행계획을 추가했다.
  final applied receipt가 local transaction에 commit되기 전에는 Map ACK을 호출하지 않는다.
- partial pair, curation receipt-bound POI, 미종결 correction/closure target은 자동 수정하지
  않고 append-only blocked attempt로 보존한다. 기본 runtime activation은 계속 `false`이며,
  isolated paired UI E2E와 실제 no-owner restore drill 전에는 Map subscription receipt를 만들지 않는다.

## 2026-08-21 (codex) — T-VN-M05 Map delivery 계약 재vendor

- **정확한 producer pin**: Map draft PR #1029 head
  `037e24698f74e2067ea7c8572b044076dc0ac89c`의 full/service/user OpenAPI를 원본 git blob에서
  다시 대조했다. SHA-256은 full `697a08c475fc28ba730af1dd14da89998a3a56cafbfb7676bfb3fa4a0b9ef6fd`,
  service `e1152a058e176f4f3aaeb4bb0965434f657601639786463f873ac82c6f3018eb`, user
  `489b05d3e62e3531233e3e7eb8c97f9ddf92aa1ecf1573b7557a5951e7f6a61b`다. full/service snapshot만
  새 byte로 교체했고 user는 byte-identical임을 확인했다.
- **결박 범위**: Admin·ops·user·feature-request contract pin, packaged service provenance, cache-target
  example와 CI wheel/image provenance digest를 같은 exact release로 옮겼다. M05 reconciliation
  consumer/UI, isolated live E2E, 실제 no-owner restore drill은 아직 없으므로 activation receipt는
  계속 만들지 않는다.

## 2026-08-20 (codex) — T-VN-M04 Map 범용 Feature 요청 큐 consumer

- **정확한 producer pin**: Map draft PR #1029 rebased head
  `fa6d0d3d10456401993e12bb5f726abad4bce413`에서 `openapi.json`·`openapi.service.json`·
  `openapi.user.json`을 Pinvi vendor와 다시 byte 대조했다. SHA-256은 full
  `590f49d1c4abe6558cf46da5a4a4b6b787bb007c3194c07f343f97a3b6b8d9be`, service
  `c878531af2acdea0a25861d81f2e87f4768244d8ff37b94cb610194e3db85c96`, user
  `489b05d3e62e3531233e3e7eb8c97f9ddf92aa1ecf1573b7557a5951e7f6a61b`로 기존 vendor와 같았다.
  snapshot bytes는 건드리지 않고 source/release provenance와 capability `feature_request=1`만 새
  rebased head에 결박했다.
- **재결박 검증**: `origin` fetch 뒤 PR #458 branch는 최신 `origin/main`을 이미 포함해 rebase가
  no-op이었다. 지정 Map commit blob을 명시한 Admin/ops/feature-request/cache-target/user contract 묶음은
  `67 passed`, 변경 Python Ruff check/format, full/service/user 3개 `cmp`·SHA-256, service provenance
  JSON/hash와 `git diff --check`를 통과했다. 기본 live-spec 자동 탐색을 쓴 최초 묶음은 다른 Map sibling을
  선택해 `66 passed, 1 failed`였고, 지정 `fa6d0d3d…` blob override 재실행으로 provenance 대상을 바로잡았다.
- **승인 경계**: `new_place`만 전용 `FeatureRequestServiceClient`를 지연 해석해
  `POST /v1/service/feature-requests`로 제출한다. suggestion UUID는 body와 `Idempotency-Key`에 동일하게
  넣고, `pending` receipt 뒤에 Pinvi `approved`, verified `exact_conflict` 뒤에만 `duplicate`를 commit한다.
  409·422 및 transport/5xx/contract failure는 pending row와 audit 0을 보존한다. correction/closure의
  Map admin PATCH/DELETE client는 새 장소 path에서 요구하지 않는다.
- **입력 정합**: Map request queue의 lat 상한 39.5를 새 장소 Pydantic/Zod validation으로 동기화했다.
  기존 correction/closure의 공통 지도 좌표 범위는 변경하지 않았다.
- **적대 리뷰 보정**: 저장된 new_place payload만 재전송하고, full receipt/meta와 immutable echo를
  fail-close한다. 전달한 `X-Request-Id`는 HTTP client call-log extension과 Map `meta.request_id`에
  정확히 일치해야 한다. 헤더가 없으면 middleware가 생성한 응답 request ID를 audit·Map 호출에 재사용한다.
  approve/reject는 row lock으로 직렬화하며 malformed `X-Request-Id`와 legacy
  범위 밖 row는 Map write 전에 거부한다. correction marker도 Map `P-01`~`P-16` palette에 맞춘다.
  UI는 신규 장소에 direct-create 분류/마커를 요구하지 않고,
  correction에는 실제 변경 필드를 입력하게 했다. production env template, queue 전용 live-mutating
  spec/runbook도 보강했다.
- **live 증거 경계**: 운영 stack에는 실행하지 않는다. Map/Pinvi draft의 exact pair를 격리 N150
  `smoke` compose project로 기동한 뒤 관리자 UI 승인→Map request receipt만 확인한다.
  현재 PinVi worktree 전용 `127.0.0.1:13805` mock UI E2E는 3건 통과했지만, 이는 Map 동반 live
  실행 증거가 아니다.
- **정본 문서 정렬**: `docs/api/admin.md`의 obsolete direct-create 설명을 제거했다. `new_place`는
  저장된 immutable payload를 service queue로만 제출하며, body category/marker override가 없고,
  correction/closure만 admin change API를 쓴다.

## 2026-08-19 (codex) — T-VN-42 Admin 계약 폐쇄 + Codex worktree 복구

- **중복 방지 감사**: 로컬 `d978eff2`의 consumer 수정은 이미 squash PR #451(`c13ea5d6`)에 전부
  포함돼 있었다. 이를 다시 cherry-pick하지 않고, `docs/tasks.md`에 남은 Admin 3건만 후속 범위로
  확정했다. 공개 `status` 제거는 별도 breaking cutover로 유지한다.
- **저장공간/복구**: 병합 완료·clean worktree와 Pinvi가 재생성할 수 있는 `node_modules`, `.venv`,
  CodeGraph/test cache만 정리해 `/mnt/f` 여유 공간을 약 9.6 GB → 13 GB로 늘렸다. Windows lock 때문에
  상위 디렉터리 rename은 하지 못해 기존 내용을 `pinvi-codex-orphan-20260819`에 보존하고, Codex
  worktree를 최신 `origin/main`에서 `agent/codex-tvn42`로 재생성했다. orphan의 `.env`, Telegram
  session, DB dump는 실제 local state이므로 삭제하지 않았다.
- **Admin weather**: Pinvi `/admin/features/{id}/weather-values`가 user 경로를 호출해 비공개 feature를
  404로 만들던 것을 Map Admin 전용 `/v1/admin/features/{id}/weather`로 전환했다. 이 upstream 경로는
  query가 없으므로 기존 `asof`는 422로 명시 거부한다. 모르는 query를 upstream이 조용히 버려 최신값을
  과거값처럼 반환하는 실패를 차단한다.
- **상세 투영**: Map의 실제 `state_transitions`와 `curations` 중 Pinvi가 소비하는 필드를 Python
  Pydantic과 공유 Zod 계약에 추가하고, Admin Web 상세의 실제 count chip과 API/Web 회귀 fixture를
  연결했다. upstream에 없는 legacy `versions`/`change_requests`는 호환용 빈 배열로만 유지한다.
- **계약 게이트**: Map `da2c740aa4b4239821075519959c38534cc65d2f`의
  `packages/kor-travel-map-api/openapi.json` 전체 1,501,480 bytes를 SHA-256
  `22e3f2f07192706bd06b35d2b9841c4a023047053be03731d5cfbfba8a746d32`로 고정했다. Admin feature
  3경로의 AdminBFF security, exact query 집합, response/container ref, 3축·transition·curation·weather
  소비 shape를 별도 unit gate로 검증한다.
- **stack 정렬**: 전문 적대 리뷰와 필수 원격 CI를 통과한 draft PR #443 head `cbdf2815`를 이 브랜치에
  병합했다. 동일한 Admin OpenAPI byte snapshot은 한 파일로 재사용하고, #443의 ops gate와 T-VN-42의
  feature gate를 함께 검증한다. PR #456 base는 #443 브랜치로 바꿔 순서를 명시한다.
- **stack 적대 리뷰**: API 전문 리뷰의 P2에 따라 Admin weather metric이 Map의 dataset
  ID/key/display name과 `known_at` provenance를 버리지 않도록 전용 Python/Zod schema와 fixture를
  추가했다. `curations`는 producer 전체 내부 view가 아니라 상세 표시용 안정 subset이라는 경계를
  schema·계약 테스트·문서에 명시했다. 프론트 전문 리뷰의 P2는 Admin 날씨 표가 public base type으로
  provenance를 표시하지 않고 서로 다른 dataset 행의 React key를 합치던 문제를 찾았다. 전용 Admin
  type과 dataset/known 표시를 사용하고 metric/style/timeline/time/dataset/known 전체 identity를 React
  key와 test id에 반영했다. 동일 시각·metric에서 dataset 또는 style만 다른 3행 E2E가 DOM 식별자도
  모두 고유한지 검증한다.
- **stack 검증**: 결합 API unit `365 passed`, feature/provider-sync integration `48 passed`, feature
  integration 재검증 `16 passed`, API Ruff/format/mypy(222 files), schemas Vitest `16 passed`,
  schemas/Web typecheck와 Web lint/Prettier 통과.

## 2026-08-19 (codex) — PR #443 Map Admin ops 삼중항 복구

- **충돌 해소**: `fix/tvn41-map-triple-contract`를 최신 main에 merge하고 T-VN-42와 겹치던 feature 파일은
  main 판으로 되돌려 PR #443을 ops 범위로 정리했다.
- **현재 Map 계약**: grid의 `is_active`, schedule basis `dagster_operation_key_tag`, refresh
  `effect=none`, pipeline/update request의 `provider_datasets`/`dataset_memberships`와
  `operation_key`를 반영했다. `operation_key=null` scope-rollup 행은 같은 dataset/scope의 실제
  operation member를 통해 active/latest 실행을 가질 수 있다. 구형 provider/dataset vector와
  `operation_registry_version`, `requested_sync_scope/effective_sync_scope`는 fail-close한다.
- **Web/계약 게이트**: 공용 Zod와 provider-sync 행 identity를 삼중항으로 바꿨다. Map
  `da2c740aa4b4239821075519959c38534cc65d2f`의 전체 Admin OpenAPI 원본
  (SHA-256 `22e3f2f07192706bd06b35d2b9841c4a023047053be03731d5cfbfba8a746d32`)을 vendor하고,
  ops 소비 경로·security·query·응답 schema와 폐기 필드 부재를 CI 계약으로 고정했다.
- **적대 리뷰**: 1차 API 리뷰 P1에서 Map의 `operation_member_id`가 job UUID가 아니라
  `feature_update_request_dataset_id`/`import_job_dataset_id`임을 확인했다. triple 소속 검증은 이 ID를
  섞지 않고, cancellation frozen topology는 요청/anchor/projected **job ID**만 대조하도록 교정했다.
  대체 API 전문 리뷰 P2에 따라 test fixture도 membership/job UUID를 분리하고, projected job UUID와
  membership UUID를 비교하던 거짓 불변식을 제거했다. 프론트 전문 리뷰 P2는 operation이 다른 형제
  행을 시각적으로 구분하고 null과 문자열 `none` row key가 충돌하지 않도록 표시·typed key·E2E를
  보강했다.
- **검증**: projection unit `216 passed`, API unit `1,013 passed`(T-VN-42 소유 local Map user-spec
  신선도 1건 제외), OpenAPI gate `31 passed`, provider-sync integration `32 passed`, schemas Vitest
  `3 passed`, schemas/web typecheck, Ruff/Prettier와 최종 필수 원격 CI 통과.
- **배포 경계**: Map 삼중항 release와 docker-manager draft PR #170 merge·배포 전에는 production-ready가
  아니다. PR #443은 draft로 유지하고 후속 draft PR #456을 그 위에 stack한다.

## 2026-08-19 (claude) — T-310: Android 에뮬레이터 Dev Client smoke

PR #446의 마지막 완료 조건이던 Dev Client smoke를 Android 에뮬레이터(AVD `pinvi_api35`, API 35
google_apis x86_64)에서 실행했다. EAS `development` 빌드(`5a90f90c`) APK를 설치하고, WSL의 dev 스택
(API `12801` · Postgres `5432`)에 붙여 시드 계정·시드 여행으로 네 항목을 확인했다.

**결과** — ① 여행 생성 날짜 검증: 범위 오류(`종료일은 시작일 이후여야 합니다.`)와 형식 오류
(`날짜는 YYYY-MM-DD 형식으로…`)가 해당 필드에만 붙고 제출이 막히며 편집 시 해제된다. ② POI 재정렬:
낙관적 반영이 서버에 그대로 반영되고(`002s/005k/008c`), API를 내린 상태에서는 원래 순서로 롤백되며
실패가 표면화된다. ③ POI 삭제: `confirmDestructive`가 대상 이름을 담아 확인을 받고 취소는 아무것도
지우지 않는다. ④ 예산 검증: `-100`이 `금액은 0 이상의 숫자로만 입력해 주세요. (예: 30000)`로 막히고
정상값은 저장·반영된다. 위치 동의 gate는 로컬에 VWorld 키 값이 없어(모두 length=0) 지도 표면 자체가
키 오류 화면에서 멈춰 런타임 확인을 못 했다 — 코드 경로(`app/(app)/map.tsx`)는 OS 권한 요청 전에
LBS 약관·개인위치정보 동의를 먼저 받는 구조로 확인했다.

**고친 것** — smoke를 막던 실제 결함 하나. `apps/mobile`이 react/react-dom을 `19.2.6`으로 핀했는데
RN 0.85.3의 렌더러는 `19.2.3` 정확 일치를 요구해 dev client가 부팅 즉시 죽었다(`Incompatible React
versions`). `expo.install.exclude`에 react/react-dom이 들어 있어 `expo install --check`가 이 드리프트를
가려 왔다. 두 패키지를 `19.2.3`으로 내리고 예외 목록에서 빼서 앞으로는 체크에 걸리게 했다. 루트 react는
`19.2.6`·`apps/web`은 `^19.0.0` 그대로라 웹은 영향이 없다(lock diff는 `apps/mobile` 블록의 핀 수정 +
`apps/mobile/node_modules/react*` 추가, 그리고 무관한 `playwright/node_modules/fsevents`의 `dev` 플래그
1줄 — darwin optional 엔트리라 설치·런타임 영향 없음).

**환경** — WSL Metro ↔ Windows 에뮬레이터 조합의 함정 셋(Metro의 IPv6 바인딩, manifest launchAsset이
Metro 자신의 host/port로 생성되는 점, deep link 실행)을 `apps/mobile/README.md`에 절차로 고정했다.
새로 연 것: T-311(expo patch 드리프트 + Hermes V1 + **react 중복**), T-318(`expo-router` hoisting으로
`expo start` 실패), T-319(모바일 실패 문구가 원문 예외 노출).

react 핀을 내리면서 `expo-doctor`의 duplicate 체크가 하나 늘었다(root `19.2.6` ↔ mobile `19.2.3`).
루트 `overrides`로 단일 버전을 강제하는 안을 시험했으나 npm이 `packages/*`의 `react >=18` 때문에
root 19.2.6을 유지해 3벌이 되는 등 웹 런타임까지 건드리는 정렬 작업이라, 이번 PR에서 되돌리고
T-311로 분리했다. 이 체크는 CI를 막지 않는 informational job이다.

## 2026-08-19 — Hallmark 재설계 완주(T-313~T-316)

T-312에서 잠근 시스템(`DESIGN.md`)을 표면에 끝까지 적용했다. T-313 토큰 우회 코드모드(89파일, PR #448),
T-314 앱 셸 하단 탭바·대시보드 상태 UI(PR #450), T-315 모달 셸 수렴(`components/ui/Dialog` + 8종 이관,
PR #452), T-316 요청 수명 계약·모달 격리(portal + 스택 인지형 inert)·파괴적 액션 확인 정책·여행 상세
컨테인먼트·설정/법무/지도/파일 표면·44px 스윕(PR #455).

배운 것 두 가지. (1) **모달의 busy 잠금은 UI 혼자 풀 수 없다** — 닫기만 열어 두면 진행 중 요청이 취소되지
않아 닫은 모달이 되살아나고 비멱등 POST가 중복된다. 탈출구는 반드시 in-flight 취소와 함께 줘야 하고,
클라이언트 취소가 서버 처리를 되돌리지 못하는 비멱등 요청은 "결과 불확실"을 사용자에게 알려야 한다.
(2) **반쯤 맞는 타임아웃은 없느니만 못하다** — 헤더까지만 덮거나 4xx로 표면화하면 취소 계약과
Idempotency-Key 계약을 동시에 깨뜨린다(T-315 3차 리뷰에서 철회 후 T-316에서 요구사항을 갖춰 재도입).

규칙이 다시 새지 않도록 DESIGN.md 항목을 `apps/web/eslint.config.mjs` lint 가드로 옮겼다 — 토큰 우회,
그림자 티어, 임의 z-index/타이포, 44px 미달 컨트롤을 사용자 표면에서 차단한다.

## 2026-08-19 (codex) — T-VN-41S typed snapshot error 소비

- **변경**: 선행 #453이 Map merge `f637f3ad4efa8e601c1aa922ec0aecf624f7bcaf`의 service
  OpenAPI(SHA-256 `8019e36f150ed006f5580e5ff224a0ba72030808b5303273f8c4c51aa0496431`)를
  재vendor·재핀한 뒤, PinVi transport와 root `.env.example`을 같은 final release에 정렬했다.
- **계약**: generic/reconciliation seal `413`은 item 1,000,000개와 canonical material 512 MiB를
  code discriminator로 구분한다. request-bound material compaction `410`은 snapshot UUID/count/root/
  compacted-at receipt를 보존한다. PinVi transport는 두 `413`과 `410`을 자동 재시도하지 않고 fail-close한다.
- **회귀 방어**: typed problem shape와 transport disposition을 고정하고, `.env.example`의 hash/revision/
  generation 3종이 service provenance와 exact 일치하도록 단언한다.
- **증거 경계**: 이전 Map/PinVi 후보의 paired CI·n150 live 결과는 새 artifact의 증거로 재사용하지 않는다.
  #454 CI·리뷰와 새 exact pair live proof 전에는 completion receipt나 production sync enable을 수행하지 않는다.

## 2026-08-19 (claude) — Map service 계약 재vendor + provenance 재핀 (8019e36f / f637f3ad)

- Map `#1000`(T-VN-41S: stream snapshot materialization)이 `openapi.service.json`을 바꿨다
  (`c6f9aba6…` → `8019e36f…`). diff는 **순수 additive** — path 추가/삭제 0, schema 6개 추가
  (`CacheTargetSnapshot{ByteLimit,ItemLimit,MaterialCompacted}{Details,Problem}`), 삭제 0.
  따라서 현행 consumer가 깨지지는 않는다. 새 problem 유형의 소비는 T-VN-41 후속이다.
- lockstep 3곳을 한 커밋에서 옮겼다: vendored 스냅샷 바이트 ·
  `contracts/kor-travel-map-service-provenance-v1.json`(`service_openapi_sha256` +
  `map_release_revision` → Map pair commit `f637f3ad`) ·
  `tests/unit/test_kor_travel_map_cache_target_contract.py`의 `_MAP_RELEASE_REVISION`/`_SNAPSHOT_SHA256`.
- **prod env는 건드릴 필요가 없다**: n150 `.env`가 `PINVI_KOR_TRAVEL_MAP_CACHE_TARGET_SYNC_ENABLED=false`이고
  `..._EXPECTED_SOURCE_REVISION`이 빈 값이라 `config.py`의 lockstep 검증 블록 자체가 돌지 않는다
  (sync가 켜진 환경에서는 그 env도 같은 순간에 옮겨야 한다).
- 왜 지금: Map T-VN-40 인수 ④ receipt가 `map_service_openapi_sha256 == pinvi_service_vendor_sha256`을
  강제하고, cutover(S3~S6)의 pair commit이 `f637f3ad`로 확정됐다. mapping receipt 봉인(S4)은 이 재핀
  **뒤에** 한 번만 한다 — 먼저 봉인하면 preflight가 새 revision 기준으로 `ready=false`가 된다.

## 2026-08-18 (claude) — T-VN-42 라운드 2: 재리뷰 P1 4건 해소(CI red / admin 500 / 문서 모순 / 유령 query)

- **P1 ① 브랜치가 CI red였다**: `test_feature_weather_defaults_known_at_to_now_and_normalises_naive_asof`가
  "naive asof = UTC"라는 **옛 정책**을 단언하는데 최종 구현은 `_require_aware_datetime`으로 naive를
  거절한다(실측 `1 failed`). 테스트를 정책에 맞춰 **둘로 쪼갰다**:
  `…_rejects_naive_asof_before_any_request_goes_out`(naive asof/known_at 모두
  `pytest.raises(ValueError, match="UTC offset")` + **요청이 나가지 않았음**까지 단언 — 거절이 전송
  뒤면 upstream엔 이미 잘못된 시점 조회가 도달한다)와
  `…_defaults_known_at_to_call_time`(aware KST asof로 `before <= known_at <= after`만 단언 +
  명시 offset 보존). docstring도 현재 정책으로 갈아끼웠다.
- **P1 ② admin weather-values가 naive `?asof=`에서 500**: `api/v1/admin/features.py`가
  `normalize_asof_query()`를 건너뛰고 raw query를 client에 넘겨 transport `ValueError`가
  `_map_admin_errors()`(KorTravelMap\* 계열만 포착)를 뚫었다. user 라우터와 **같은 helper**를
  통과시키도록 고쳤고(순환 import 없음 — `app/api/v1/__init__.py`가 `features`를 `admin`보다 먼저
  import), 통합 테스트로 naive `?asof=` 200 + client가 받은 값이 aware KST임을 고정했다. 통합 fake의
  `feature_weather`도 실제 transport 정책(naive 거절)을 흉내내게 해서, 라우터가 다시 보정을 빼먹으면
  fake가 200을 돌려주는 일이 없게 했다. **`ValueError → 422` 방어 매핑은 넣지 않았다**: `ValueError`는
  너무 넓어 이 파일의 모든 핸들러에서 500이어야 할 결함을 "요청이 잘못됐다"로 위장한다(근거는 핸들러
  docstring).
- **P1 ③ `docs/api/admin.md`가 이번 변경과 모순**: §8.1 query 표의 `status`/`provider`/`dataset_key`를
  3축(`lifecycle_state`/`publication_state`/`quality_state`) + `provider_dataset_id`(int≥1)로 갱신하고
  `sort` enum에서 `status`를 뺐다(스냅샷 enum = name/updated_at/created_at/kind/provider/issue_count).
  §8.1·§8.2 응답 예시의 `"status": "active"`도 3축으로 바꿨다. 덤으로 §8.2에
  "`versions`/`change_requests`는 **항상 빈 배열**"(upstream이 주는 list는 sources/issues/overrides/
  files/state_transitions/curations)을, §8.3 sources 예시의 `is_primary_source`가 upstream에 없다는 것을,
  weather-values `asof`가 naive면 KST로 읽힌다는 것을 적었다.
- **P1 ④ `/v1/categories?active_only=` 유령 query**: client가 Map이 더는 선언하지 않는 `active_only`를
  계속 보내고 있었고 **게이트에 구멍**이 있었다 — `_CLIENT_QUERY_PARAMETERS`가 `_CLIENT_PATHS`의
  일부만 덮어서 `/v1/categories`는 검사 자체가 없었다. 셋을 함께 했다:
  1. **폐쇄 단언**(`test_client_query_parameter_table_is_closed`, `set(표) == set(경로)`) + 빠진 10개
     경로의 query 집합을 스냅샷 기준으로 채움(면제 allowlist 없음 — query 없는 경로는 빈 집합).
     `_query_parameter_names`는 POST-only(service profile batch)도 보도록 모든 operation 합집합으로,
     비교는 `_spec_for_path`로 profile을 갈라 본다.
  2. **반대 방향 게이트 신설**(`test_client_never_sends_a_query_the_snapshot_does_not_declare`):
     15개 client 메서드를 optional kwarg 전부 채워 MockTransport로 호출하고, 나간 URL의 query가 표의
     부분집합인지 본다. 표만으로는 "producer가 바꿨다"만 잡고 "우리가 안 쓰는 걸 보낸다"는 못 잡는다.
     `active_only`를 되돌려 red가 되는 것을 실측 확인했다.
  3. client에서 `active_only` 전송 제거.
  4. **경로 목록 자체를 client 소스와 묶었다**(`test_client_path_table_covers_every_path_the_client_module_requests`):
     폐쇄 단언은 표가 `_CLIENT_PATHS`를 덮는 것까지만 보장하고, 그 목록도 수기라 새 메서드가 새 경로를
     부르면 게이트가 그 경로를 아예 보지 않는다(= 이번 사고와 같은 침묵). client 모듈의 `/v1/...` 리터럴을
     스캔해 목록과 **양방향 정확 일치**(빠진 경로 = 검사 구멍, 남은 경로 = 죽은 핀)를 강제하고, 양쪽
     변형(`/v1/categories` 제거 / 유령 경로 추가)이 실제로 red가 되는지 실측했다.
- **공개 `active_only` 파라미터 결정 — 유지하되 Pinvi가 직접 필터한다.** 조사 결과 삭제 전 upstream
  `active_only`도 **목록을 거른 적이 없다**(Map `routers/categories.py`: `_STATIC_CATEGORIES` 전량 반환,
  스위치는 `db_feature_count`/`db_active` 집계 기준만 바꿨다). 즉 위임으로는 원래 동작한 적이 없는
  파라미터다. 삭제 대신 `is_active`(스냅샷상 required bool)로 **로컬 필터**를 구현했다: 공개 계약
  (`packages/api-client` `feature.categories({activeOnly})`, `docs/api/features.md`)을 깨지 않으면서
  "받는 척"을 없애는 쪽. 오늘 카탈로그 145건은 전부 active라 결과는 전량과 동일하고, Map이 항목을
  비활성화하는 순간부터 의미를 갖는다. admin `/admin/category-mappings`도 같은 방식으로 로컬 필터.
  집계 축(`active_only`로 counts 좁히기)은 되살릴 수 없음을 문서에 명시했다(ADR-067 공개 projection 고정).
- **P2**: `packages/api-client/src/query-keys.ts`의 `adminKeys.features` 파라미터 타입을 3축으로 —
  손으로 베끼는 대신 `import type { AdminFeatureListParams }`로 **요청 타입을 재사용**해 key와 request가
  다시는 갈라지지 않게 했다. `apps/web/e2e/admin-priority3.e2e.ts` detail fixture에서 Map이 주지 않는
  `data_origin`/`data_version`/`is_primary_source`를 null로, `versions[]`를 빈 배열로 정리했다.
  web 상세의 `versions {…}`/`changes {…}` 카운트 칩은 **제거**했다 — 늘 0이라 "이력 없음"으로 읽히지만
  실제로는 "가져오지 않는다"인 거짓 0이다. `state_transitions`/`curations`로 대체하지 않은 이유는 Pinvi
  proxy가 아직 두 list를 투영하지 않아 지금 바꾸면 또 다른 거짓 0이 되기 때문(후속 T-VN-42).
- **검증**: `pytest tests/unit` = **943 passed / 38 failed**, 그 38은 전부 이 Windows 호스트의 환경
  artifact다(docker 미설치 provenance·backup·restore 스크립트 26+9건, cp949 locale `read_text` 2건,
  stale sibling worktree를 집는 live-spec staleness 1건 — 마지막 건은 CI에서 skip 조건). 손댄 파일 관련
  실패 0. `ruff check` / `ruff format --check` / `mypy --strict app` 통과(mypy 잔여 1건은
  `os.geteuid` Windows 전용 artifact, 미변경 파일). 통합·e2e는 이 호스트에 Docker/브라우저가 없어 못
  돌렸고, 대신 scratch harness로 라우터 2개를 함수 호출 수준에서 실측했다(naive→KST 보정, 명시 offset
  보존, categories 로컬 필터; 보정을 되돌리면 `ValueError`로 red). TS는 scratch tsc로
  `packages/api-client`+`packages/schemas`(0 errors)와 변경 e2e 파일(0 errors)을, prettier로 변경 3개
  TS/TSX 파일 포맷을 확인했다.

## 2026-08-18 (claude) — T-VN-42 Map user spec 재vendor 후속: `status` 소비 절단 회귀방어 + 시간대 정책 통일

- **배경**: 87c3a574가 Map user OpenAPI를 `95d2c128`(스냅샷 SHA-256 `6a2ee0f9…`)로 재vendor하고
  ① 3축 feature state cutover(`1f2bdc3a`)로 사라진 `status` 소비를 끊고 ② bitemporal weather
  cutover(`6650aa71`)에 맞춰 시점 조회를 `…/weather/snapshot`(`target_at`/`known_at`)으로 복구했다.
  적대적 리뷰 2건이 모두 hold=false를 냈고 P1이 남았다.
- **P1 ① `feature_detail` status 절단이 무방비**: `services/feature_detail.py`의 투영을 되돌려도
  suite가 green이었다 — fixture가 `"status": "active"`를 먹였을 때만 red가 되는데, 그 fixture를
  지우면 이번엔 "없는 키를 읽어 None"이라 되돌려도 green이다. 그래서 (a) 기본 fixture에서 키를
  빼 실제 Map 응답과 맞추고 (b) **dto에 `status`가 섞여 있어도 새어 나오지 않음**을 단위
  (`test_build_card_never_leaks_upstream_status`, 5개 kind)와 통합
  (`test_detail_card_never_leaks_upstream_status`, wire 레벨)에서 따로 단언했다. 투영을 되돌리면
  red가 되는 것을 실측 확인했다(`assert 'active' is None`).
- **P1 ② 공개 API 문서가 거짓**: `docs/api/features.md`의 `"status": "active"` 예시 3곳(in-bounds /
  detail / search)을 `null`로 고치고, §1.1 "`status` 필드 상태"를 새로 두어 근거(Map `1f2bdc3a`,
  대체 필드 없음, 필드 제거는 후속 breaking cutover)와 "클라이언트는 `status`로 분기하지 말 것"을
  명시했다. §2.3에는 (a) 응답 `asof`의 소스가 Map `selected_at`이라는 것(요청 에코가 아님),
  (b) `asof`를 주면 bitemporal snapshot 경로(`target_at`/`known_at`)로 나간다는 것을 적었다.
- **P2 시간대 정책 충돌(조용한 9시간 드리프트)**: 같은 모듈에서 `_require_aware_datetime`은 naive를
  거절하는데 `_as_aware_utc`는 naive를 UTC로 해석했다. 한국 서비스에서 offset 없는 벽시계 시각을
  UTC로 읽으면 9시간 어긋난 시점의 날씨가 오류 없이 돌아온다. **하나로 통일**: transport는 aware만
  받고(`_as_aware_utc` 제거), naive → aware 보정은 시간대 의미를 아는 HTTP 경계가
  `api/v1/features.py normalize_asof_query()`에서 **KST(Asia/Seoul)**로 한다(명시된 offset은 존중).
  근거는 `_require_aware_datetime` docstring에 남겼고 라우터 통합 테스트 2건으로 고정했다.
- **P2 나머지**: `known_at` kwarg는 **유지**하고 이유를 docstring에 적었다(upstream required라 무언가는
  반드시 보내야 하는데 kwarg가 없으면 숨은 `now()`가 되어 고정 불가 / batch 형제와 시그니처 일관 /
  bitemporal 재현엔 두 축이 필요). 통합 fake 시그니처도 실제 client와 맞췄다. `schemas/feature.py`의
  "kor_travel_map가 status를 준다" 계열 주석을 "항상 None + 근거 위치 + 제거는 후속"으로 정정했다.
  `_CLIENT_QUERY_PARAMETERS` 빈 집합 핀이 왜 exact인지(FastAPI가 모르는 query를 422가 아니라 조용히
  버려서 런타임 신호가 0이라 CI가 유일한 탐지 경로) 근거를 달았다.
- **검증**: `tests/unit/test_feature_detail.py` 13 passed, `test_kor_travel_map_contract.py` 15 passed,
  `test_feature_mapping.py` 11 passed. 시간대 정책은 scratch harness로 실측(naive→KST 보정, transport
  naive 거절, 명시 offset 보존). 통합 테스트는 이 호스트에 Docker가 없어 testcontainers 기동 불가 —
  n150 CI-parity 게이트 필요. `test_vendored_snapshot_matches_live_kor_travel_map` 1건 실패는 **환경
  artifact**다: sibling 탐색이 stale worktree(`F:/dev/kor-travel-map-codex`, gitdir 깨짐)를 집는다.
  vendored 바이트는 Map `95d2c128`·`origin/main`(284fd10c) 양쪽과 SHA-256 `6a2ee0f9…`로 동일함을
  직접 확인했다.
- **admin 표면(병렬 레인)**: 같은 cutover가 admin 표면에서도 `status`를 없앴는데 `schemas/admin.py`가
  required로 두고 있어 PinVi admin의 feature 목록/상세가 502 `FEATURE_SERVICE_BAD_GATEWAY`로 통째로
  깨져 있었다. 3축 재배선 + admin client query 이름 교정(`status`/`provider`/`dataset_key` → 3축/
  `provider_dataset_id`)은 같은 PR의 병렬 레인이 진행했다. 남은 후속은 admin weather-values를 admin
  전용 경로로 전환(지금은 user 경로라 비공개 feature가 404), admin OpenAPI 스냅샷 vendoring,
  공개 `status` 필드 제거다.
- **인접 lane에 넘긴 것**: `tests/unit/test_kor_travel_map_client.py`의
  `test_feature_weather_defaults_known_at_to_now_and_normalises_naive_asof`는 naive `asof`가 UTC로
  해석되는 옛 동작을 고정하므로 이번 정책 통일로 red가 된다. 소유 밖 파일이라 손대지 않았고,
  검증까지 마친 교체본을 인수인계했다(naive는 `pytest.raises(ValueError, match="UTC offset")`,
  aware KST는 그대로 통과). `api/v1/admin/features.py`의 weather-values도 `asof`를
  `normalize_asof_query()`에 통과시켜야 한다.

## 2026-08-18 (claude) — #444 후속: service provenance `map_release_revision` 재핀(dangling → Map #975 머지 SHA)

- **문제**: #444가 핀한 Map 후보 `e093e555…`는 어떤 Map 브랜치에도 없는 dangling 커밋(리뷰 P1). Map #975가
  `4672aa96…`로 squash 머지됐고, 그 커밋의 `packages/kor-travel-map-api/openapi.service.json`은 PinVi vendored
  스냅샷과 **바이트 동일**(SHA-256 `c6f9aba6…`, GitHub API로 재계산 확인; Map main HEAD도 동일).
- **변경**: `contracts/kor-travel-map-service-provenance-v1.json` `map_release_revision`, 단위 테스트
  `_MAP_RELEASE_REVISION`, `.env.example` `EXPECTED_SOURCE_REVISION`(+ `EXPECTED_OPENAPI_SHA256`를 vendored 값
  `c6f9aba6…`로 정정 — 이전 값 `5d380911…`/`4b7ef67e…`는 stale), tasks/execplan 서술을 `4672aa96…`로 갱신.
  vendored 바이트·capability는 그대로(재vendor 불필요).
- **CI digest 동반 회전**: `.github/workflows/api.yml` `docker-provenance-image`가 packaged provenance JSON의
  SHA-256을 하드코딩하므로 `a6d501b4…`→`a2d3db8e…`로 함께 갱신했다(리뷰 P1 — 재핀 시 항상 동반되어야 하는 gate).
- **후속(Manager)**: docker-manager tracked v5 pinset은 아직 이 SHA를 모른다 — `MAP_PINNED_RUNTIME_SOURCE`/
  `PINVI_PINNED_RUNTIME_SOURCE`/`pinset_sha256` 재핀 후 trusted release 배포가 F1J-D 재개 전제다.
- **검증**: pin 관련 unit(cache_target_contract·sync_config·kor_travel_map_contract) 75 passed(로컬 sibling
  live 비교 1건은 환경 의존 pre-existing 실패). CI `contract-pin-consistency`가 새 SHA를 checkout해 바이트 동등을
  다시 확인한다.

## 2026-08-18 (codex) — T-VN-41 ABC rebase Map provenance 재핀

- (2026-08-18 재핀으로 **대체됨** — 아래 후보 SHA는 dangling이며 현행 핀은 Map #975 머지 SHA `4672aa96…`다.)
- Map PR #975의 rebase 후 head `e093e5555329234a539a3802566eb5666411b06f`를 PinVi service
  provenance·runtime contract test·Docker packaged-provenance digest에 함께 재핀했다.
  service OpenAPI vendor bytes는 Map artifact와 계속 SHA-256
  `c6f9aba6ab4b815c394e5e1cb5fb4a2c3488d147d5bb1a7e21b92c1796f4aebd`로 일치한다.
- 이 변경은 exact candidate pair만 바꾸며, production sync enable·완료 receipt·PR 병합은
  여전히 final C7 boundary 밖에서 금지한다. paired CI·적대적 재리뷰·n150 isolated Live UI E2E가
  다음 gate다.

## 2026-08-17 (codex) — T-VN-41 ABC Map service provenance 재핀

- Map PR #975의 current-main 후보 `b6685ceb558f41420028e9f1f2488117a73b3e00`를
  PinVi service provenance의 release revision으로 고정했다. vendored service OpenAPI는
  현재 Map artifact와 SHA-256 `c6f9aba6ab4b815c394e5e1cb5fb4a2c3488d147d5bb1a7e21b92c1796f4aebd`가
  이미 byte-for-byte 일치함을 다시 검증했다.
- production cache-target sync는 final C7 root enable boundary 전까지 Settings validation에서
  거부한다. n150 live proof는 `PINVI_ENVIRONMENT=smoke`의 독립 Compose project에서만 sync를
  켤 수 있으며, 이 격리 evidence는 production enable을 대체하지 않는다.
- provenance payload, runtime contract test, Docker provenance CI digest를 한 변경으로
  갱신했다. paired CI·적대적 재리뷰·n150 isolated Live UI E2E 전에는 production sync enable,
  완료 receipt, PR 병합을 수행하지 않는다.

## 2026-08-15 (codex) — PinVi 0053 synthetic catalog forward-upgrade CI 복구

- 0053 historical catalog regression은 0059 뒤의 head에서 revision만 낮춰 stamp하지 않는다.
  0054가 제거할 당시 naming-convention physical boundary CHECK와 0057·0059에만 존재하는
  mapping/backfill guard function을 함께 0053 상태로 되돌린다.
- 따라서 0054~0059 forward migration은 오래된 DB에 없던 object의 존재·이름을 잘못 가정하지
  않고 실제 생성 경로를 재현한다. 실제 0053→head fixture와 canonical importer/receipt integration
  14개가 통과했다.

## 2026-08-15 (codex) — PinVi historical migration CI 격리 정렬

- 0046 receipt backfill 회귀는 forward-only 최신 head를 낮추지 않고 disposable `app` schema를
  실제 0045 revision으로 올려서 검증한다.
- 0053 catalog 합성은 0059 backfill receipt FK를 먼저 제거한 뒤 mapping receipt relation을
  제거한다. 이후 0054~0059 forward migration이 현재 catalog를 다시 만든다.

## 2026-08-15 (codex) — PinVi notice-plan Web E2E locator 안정화

- 목록의 주 제목과 canonical backfill 보조 제목이 모두 `추천 여행`을 포함하므로, Playwright가
  정확한 주 `h1`만 선택하도록 locator를 닫았다.
- 이 변경은 화면·API 계약을 바꾸지 않으며, CI가 실제 목록/필터/편집 링크 시나리오를 계속
  검증하게 한다.

## 2026-08-15 (codex) — PinVi API provenance CI 정합 복구

- wheel·Docker image provenance 검사가 현재 vendored Map service SHA와 artifact SHA를 확인하도록
  재고정했다. 오래된 SHA를 비교해 정상 artifact를 거절하던 CI 경로를 닫는다.
- 적용 이력이 있는 Alembic revision은 Ruff formatter 대상에서 제외하고, API 코드·테스트는 현재
  formatter 결과로 정렬했다. revision byte 불변성과 CI format gate를 함께 유지한다.

## 2026-08-15 (codex) — T-VN-40C Manager principal 결선 PR 대기

- Docker Manager PR #174가 Map API에는 canonical snapshot·cutover mapping digest 두 개만,
  PinVi API에는 대응 원문 token 두 개만 전달하는 immutable compose 경계를 구현했다.
- 이 PinVi 브랜치의 API-only token 결선과 쌍을 이루지만, PR은 아직 draft·미병합이다. n150의
  canonical import/backfill live acceptance와 exact paired receipt 전에는 rollout receipt를 pending으로
  유지하고 legacy source column·route를 물리 삭제하지 않는다.

## 2026-08-15 (codex) — T-VN-40C canonical curation token scope 결선

- compose의 `app-api`에 canonical snapshot과 cutover mapping의 서로 다른 두 원문 token을
  전달하고, `app-web`·Dagster에는 어느 token도 전달하지 않게 했다.
- root/API/production example env가 두 이름을 모두 선언한다. scope를 합치거나 ordinary
  service token으로 대체하지 않는다.
- Map isolated n150 runner는 이 두 원문과 대응하는 Map API digest 두 개를 매 실행 새로 만든다.
  production/Manager 결선과 paired live acceptance가 끝날 때까지 rollout receipt는 pending이다.

## 2026-08-15 (codex) — T-VN-40C legacy admin snapshot runtime 제거

- `POST /admin/notice-plans/imports/kor-travel-map-curated-features`와
  `KorTravelMapAdminClient.get_curated_detail_snapshot()`을 제거했다. legacy snapshot을 plan/POI로
  쓰던 단일 service writer와 request/response DTO도 함께 제거했다.
- Map admin detail snapshot subset, 추출 스크립트, PinVi runtime consumer test와 CI의 별도 Map
  admin checkout을 없앴다. user/service OpenAPI 계약과 canonical collection import/backfill 계약은
  그대로 유지한다.
- `source_curated_feature_*` ORM/DB 컬럼 및 preflight integrity rule은 sealed mapping에 따른 기존
  legacy plan 변환용으로 보존한다. 이 커밋은 data drop이나 production route choreography를 수행하지
  않는다.

## 2026-08-15 (codex) — T-VN-40C canonical backfill admin UI

- admin notice-plan 화면은 sealed mapping/preflight 상태를 읽고, issue가 있으면 canonical backfill
  submit을 잠근다. receipt candidate UUID 목록은 read API에 노출하지 않고, 운영자가 legacy plan UUID를
  입력하면 typed command가 mapping/member를 다시 검증한다.
- `@pinvi/schemas`와 `@pinvi/api-client`에 preflight/backfill request·response를 동일한 UUID,
  digest/count 범위로 추가했다. UI는 terminal success·4xx 뒤 key를 폐기하고 network/5xx에서만
  같은 `Idempotency-Key` replay를 명시적으로 허용한다. `409`은 자동 retry하지 않고 사전 점검을
  다시 실행하도록 안내한다.
- mocked Playwright는 preflight ready·backfill `201`·같은 plan의 다음 terminal command가 새 key를
  쓰고 `409` retry button을 노출하지 않는 경로를 추가했다. workspace TypeScript와 schema Vitest는
  통과했으며, cold Next dev server가 반복 worker를 만들며 준비 시간 제한을 넘겨 Playwright browser
  run은 별도 warm CI/n150 runner에서 재실행해야 한다.

## 2026-08-15 (codex) — T-VN-40C canonical backfill admin command

- `POST /admin/notice-plans/curation-cutover/backfills`는 `notice_plan_id`와 admin-scoped
  `Idempotency-Key`만 받는다. terminal key는 remote fetch 전에 `200`으로 replay하며, 새 command는
  sealed mapping이 정한 collection의 complete snapshot만 요청한다. `304`·mapping 밖 collection·local
  provenance drift는 `409`으로 fail-close한다.
- remote fetch 뒤 새 transaction의 첫 SQL에서 `SERIALIZABLE`을 설정하고 backfill/generic import
  receipt·canonical POI proof·admin audit를 함께 commit한다. `404/409/413/502/503`을 OpenAPI에
  고정했으며, replay response는 rollback 전에 typed DTO로 materialize해 async ORM expiration 경로를
  열지 않는다.
- 실제 HTTP integration은 sealed collection fetch, `201→200` exact replay, remote fetch 1회와
  backfill/audit receipt 각 1개를 검증했다.

## 2026-08-14 (codex) — T-VN-40C sealed legacy plan canonical backfill service

- `apply_curation_cutover_backfill()`은 remote full snapshot을 받은 뒤 새
  `SERIALIZABLE` transaction에서 legacy provenance preflight와 sealed mapping member를 다시
  잠그고 대조한다. Map collection UUID가 mapping과 다르거나 plan identity·중복 canonical plan·기존
  actor/key receipt가 다르면 mutation 전에 fail-close한다.
- 같은 actor/key·collection advisory fence와 legacy plan fence를 잡은 뒤, 기존 active legacy
  source POI만 soft-delete하고 provenance가 모두 `NULL`인 manual POI는 유지한다. 이어 canonical
  snapshot으로 generic `cutover-backfill` import receipt와 canonical POI proof를 만들며, 별도
  backfill receipt까지 같은 transaction에서 terminal seal한다.
- 실제 PostgreSQL integration은 exact mapping 전환, source POI 제거·manual POI 보존,
  generic/backfill receipt 결박, same-key replay와 sealed mapping 밖 snapshot의 전체 rollback을
  검증했다.

## 2026-08-14 (codex) — T-VN-40C typed canonical backfill receipt 경계

- `20260814_0059`은 canonical generic import receipt에 `cutover-backfill` mode를 추가하고,
  `ktm_curation_cutover_backfill_receipts`로 legacy backfill command 자체를 append-only
  terminal evidence로 분리했다. actor/key, request hash, mapping receipt/member, legacy UUID,
  기존 plan 및 generic import receipt는 update 뒤 바꿀 수 없다.
- terminal guard는 sealed mapping member의 collection과 completed generic receipt의
  collection/result plan/actor/mode를 exact 대조하고, plan의 legacy UUID provenance도 엄격히
  확인한다. 모든 plan POI를 순서대로 잠근 뒤 active legacy source POI가 남아 있으면 completion을
  거부한다. manual POI는 legacy provenance가 모두 `NULL`이므로 보존한다.
- historical naming-convention catalog에서 boundary CHECK physical name이 이중 확장된 경우와
  exact name인 경우를 definition으로 식별해 forward migration에서 하나로 수렴시켰다. 0059부터
  final-boundary pin은 head revision과 함께 `20260814_0059`다.
- 다음 서비스 단계는 remote snapshot fetch 뒤 fresh SSI transaction에서 preflight를 재실행하고,
  기존 plan과 legacy/manual POI를 canonical collection import로 전환한 뒤 generic/backfill receipt와
  audit을 하나로 seal해야 한다. 이 command가 완료되기 전 legacy route/column removal은 금지한다.

## 2026-08-14 (codex) — T-VN-40C legacy provenance preflight

- `inspect_curation_cutover_legacy_provenance()`는 현재 vendored Map release의 completed local
  mapping receipt만 cross-DB identity 정본으로 인정한다. receipt 없음·pending·member count
  불일치는 즉시 fail-close하며, 미래 backfill은 별도 `SERIALIZABLE` transaction에서 이 검증을
  다시 실행해야 한다.
- active legacy Map plan의 `source_curated_feature_id`는 UUID로 엄격 해석한다. non-UUID,
  sealed mapping orphan, 문자열 대소문자와 무관한 UUID duplicate, 동일 canonical collection으로
  수렴하는 다중 active plan을 한 report에 모두 수집한다. legacy source POI는 parent UUID와 같은
  source identity와 비어 있지 않은 legacy item identity를 함께 가져야 하고, partial·blank·mismatch는
  fail-close한다. 두 provenance 값이 모두 `NULL`인 manual POI는 보존 대상으로 따로 센다.
- 실제 PostgreSQL integration은 exact mapping+source/manual POI 통과, non-UUID·orphan·duplicate와
  POI partial/blank/mismatch의 동시 report, sealed receipt 부재 차단을 고정했다. 이 report만으로
  쓰기를 허용하지 않으며, canonical collection snapshot을 쓰는 typed backfill command가 같은
  transaction에서 재검증할 때까지 legacy 경로 제거는 금지한다.
- admin은 `GET /admin/notice-plans/curation-cutover/legacy-preflight`로 이 report를 read-only로
  받는다. response는 receipt/root/count·plan/source/manual POI count·모든 issue를 반환하지만,
  backfillable candidate UUID set은 후속 typed write command 내부 evidence로만 유지한다.

## 2026-08-14 (codex) — T-VN-40C Map mapping root capture command

- `POST /admin/notice-plans/curation-cutover/mapping-receipts`는 Map maintenance mapping client의
  closed keyset을 local immutable receipt로 봉인한다. remote call 뒤 auth transaction을 명시적으로
  끝내고, receipt claim·member write·terminal seal·admin audit를 하나의 `SERIALIZABLE` transaction에
  둔다.
- `20260814_0058`은 `map_release_revision` 단일 unique constraint를 추가해 같은 vendored Map release가
  서로 다른 mapping root를 local backfill evidence로 만들지 못하게 한다. exact root/member replay는
  `200`, root/member/pending conflict는 `409`이며, 새 seal은 `201`이다.
- 실제 PostgreSQL integration은 release singleton과 member equality replay, terminal guards, HTTP
  `201→200→409`, 기존 0053 database의 head forward upgrade를 검증했다. cache-target final boundary
  schema pin도 0058로 re-pin했다.

## 2026-08-14 (codex) — T-VN-40C Map identity mapping local receipt seal

- `20260814_0057`은 Map maintenance mapping export의 release revision, root version/root,
  count를 PinVi의 pending→completed receipt로 보관한다. member는 legacy curated-feature UUID와
  canonical collection/item UUID, mapping kind, source row hash를 immutable relation으로 저장한다.
- member INSERT와 terminal completion은 같은 parent receipt를 `FOR UPDATE`로 직렬화한다. 완료
  뒤 member 추가·변경·삭제·truncate는 trigger가 거부하고, terminal은 exact member count가 Map root
  envelope의 count와 다르면 rollback한다. 따라서 partial/late mapping set을 backfill 정본으로 쓸 수 없다.
- cache-target final boundary schema pin도 0057로 함께 전진했고, 실제 PostgreSQL integration은
  정상 terminal seal, incomplete set rollback, 완료 뒤 late insert 거부와 physical constraint/trigger
  이름을 검증한다.

## 2026-08-14 (codex) — T-VN-40C Map identity mapping service artifact vendor

- Map `e31c1c73`의 `GET /v1/service/curation-cutover/identity-mappings`를 byte-exact service
  OpenAPI로 재vendor했다(SHA-256 `c6f9aba6…aebd`). 이 endpoint는 legacy
  `curated_feature_id`에서 canonical collection/item UUID로의 immutable mapping을 maintenance
  fence 동안만 signed keyset, row hash, 전체 root/count와 함께 제공한다.
- PinVi client는 전용 cutover ServiceToken으로만 이 endpoint를 읽고, page receipt 변화·UUID
  중복·keyset 역행·count 불일치를 fail-close한다. snapshot token 또는 다른 Map credential의
  재사용은 Settings validation에서 막는다.
- 다음 consumer migration은 이 artifact만 읽어 PinVi legacy plan/POI provenance를 backfill해야
  하며, Map DB 직접 접근이나 legacy admin snapshot 재호출은 허용하지 않는다.

## 2026-08-14 (codex) — T-VN-40 304 proof 정본과 UI command lifecycle 보강

- `20260814_0056` forward migration으로 cache-target boundary pin을 전진시키고, terminal response의
  `not_modified` boolean을 DB guard에서 명시적으로 요구했다. fresh-key `304`는 같은 source tuple의
  이전 authoritative (`not_modified=false`) receipt proof만 복제하며, 과거 잘못된 304 proof가 현재 POI와
  같은 count만 맞춰 재봉인되는 경로를 conflict로 닫았다.
- legacy 0051 terminal response가 최신 typed DTO를 만족하지 않아도 replay에서 raw validation 예외가
  나지 않게 typed conflict로 변환했다. dataful `0051→head` replay와 poisoned 304 proof chain 회귀를
  PostgreSQL integration으로 추가했다.
- Map canonical plan은 공개 상태만 PATCH하고 source-derived POI 작업은 UI에서 숨긴다. canonical import
  terminal 성공과 4xx 뒤에는 새 `Idempotency-Key`를 생성하고, network/5xx에서만 운영자가 같은 요청을
  명시적으로 재시도할 수 있게 했다. mocked E2E는 create `201`, refresh/304 `200`, terminal `409`의 실제
  HTTP 결과만 사용하도록 정정했다.

## 2026-08-14 (codex) — T-VN-40 canonical collection importer 원자 반영

- 새 admin import endpoint가 Map canonical collection snapshot을 collection UUID로 가져와 plan·canonical
  POI·immutable receipt proof·admin audit를 하나의 `SERIALIZABLE` transaction으로 commit한다.
- actor-scoped `Idempotency-Key` terminal replay, 동일 key 다른 request의 409, source revision 역행
  거부, `304` fresh-key no-op proof를 typed response로 고정했다.
- refresh는 stale canonical POI만 soft-delete하고 수동 POI를 보존한다. audit failure와 같은 key의
  병렬 import는 rollback 또는 하나의 terminal effect로 수렴하는 실제 PostgreSQL integration을 추가했다.

## 2026-08-14 (codex) — T-VN-40 0053 기적용 DB forward repair

- `20260814_0054`가 receipt/receipt-item guard를 재설치해 이전 0053 적용 DB도 soft-deleted
  canonical POI를 포함한 terminal lock 규칙을 받는다.
- cache-target final boundary schema revision과 ORM CHECK를 0054로 함께 전진시켰다.
- 0054 byte hash를 migration immutability gate에 추가했다.

## 2026-08-14 (codex) — T-VN-40 paired snapshot 경계와 terminal seal 재검증

- Map `a345ae75`의 service spec을 exact vendor하고 collection metadata 128/200/300/100 상한을
  PinVi typed client와 contract test에 mirror했다.
- 미배포 0052 preflight의 active POI 판정을 canonical provenance 행으로 한정해 0051의 수동 PO이가
  0053 upgrade를 막지 않게 했고 byte pin을 재고정했다.
- 0053 completion은 result plan의 active/deleted canonical POI를 모두 고정 순서로 잠근 뒤 active set만
  proof와 비교한다. completer-first undelete 차단과 writer-first undelete 후 terminal 거부를 두 세션
  PostgreSQL 회귀로 고정했다.

## 2026-08-14 (codex) — T-VN-40 receipt terminal lock·304 no-op proof

- `20260814_0053`에서 receipt item INSERT가 parent receipt를 `FOR UPDATE`로 잠그게 해 completion 뒤
  member가 끼어드는 TOCTOU를 제거했다. completion은 receipt→result plan→canonical POI 순으로 잠그고
  exact source proof를 검증한다.
- exact count에서 provenance 없는 수동 PO이를 제외했다. 304 fresh-key receipt는 기존 canonical POI의
  originating receipt id를 갱신하지 않고 collection/item/revision/ETag/Feature natural tuple을 다시
  증명하므로 plan/POI/audit no-op과 terminal replay를 함께 만족한다.
- `0052` SHA-256을 immutable migration gate에 추가했다. dataful `0051→0053`, catalog drift,
  manual+canonical, 304 no-op, late proof 2-session 경합을 포함한 integration 6건과 boundary/unit 31건,
  변경 파일 Ruff를 통과했다.

## 2026-08-14 (codex) — T-VN-40 canonical receipt 인과성·bounded consumer 보강

- Map `98489eb4e81fc736c4bb6d16deec0d2033d2e990`의 service OpenAPI를 exact bytes로
  재vendor했다. client는 `item_count <= 2000`, 최대 10 page, 누적 count와 cursor 진행성을 검증해
  over-cap/무한 pagination 응답을 거부한다.
- 배포 가능한 `0050/0051` migration을 원문 SHA-256으로 복원·고정하고, 새 forward-only
  `20260814_0052`에 immutable item proof relation과 INSERT guard를 추가했다. canonical POI는
  canonical collection parent와 동일 receipt item에 composite FK로 결박되고, receipt terminal 전이는
  exact item count와 result plan/source tuple/revision/ETag/hash/response identity 및 실제 active POI
  set이 모두 맞아야 한다. 완료행 직접 INSERT와 terminal UPDATE/DELETE/TRUNCATE도 trigger가 거부한다.
- plan title/category를 기존 200/80에서 300/128로 확장했다. Map producer의 무제한 TEXT와의 최종
  paired 길이 계약은 importer 전 별도 gate로 닫는다. 실제 PostgreSQL에서
  구 c614 bytes의 dataful 0051→0052 upgrade와 ORM 조회, catalog semantic mutation 검출,
  restore/curation receipt 음성 경계를 포함한
  통합 10건과 service client/contract 단위 14건, 변경 Python ruff/mypy를 통과했다.

## 2026-08-14 (codex) — T-VN-40 canonical curation provenance/receipt expand

- `curated_trip_plans`에 Map `collection_id`, bigint revision, raw strong ETag, bounded item-set
  receipt를 추가하고, `curated_plan_pois`에는 stable `curation_item_id`와 bigint revision/ETag를
  추가했다. partial tuple, 잘못된 digest/ETag, 2,000건 초과는 DB가 거부한다.
- `app.ktm_curation_import_receipts`는 admin actor+idempotency key를 unique하게 결박하고,
  request fingerprint/source receipt를 바꾸거나 completed row를 갱신·삭제·truncate하지 못하게 한다.
- 실제 Postgres에서 Alembic head/ORM metadata 일치, partial/duplicate provenance 거부,
  pending→completed 단일 전이와 terminal append-only를 검증했다.
- 다음 checkpoint는 Map canonical collection snapshot client를 이 schema에 연결하고 내부 commit을
  없애 import mutation·audit·receipt를 한 transaction으로 수렴시키는 것이다.

## 2026-08-11 (codex) — T-VN-41: rebased Map service provenance 재고정

- T-VN-41 Map branch가 T-VN-36 final-fence rebase를 반영한 뒤 service OpenAPI를 다시
  대조했다. vendored bytes SHA-256 `53da6a3a1194b9de715e80ed69e016ae15885b81d2909bf2d128773d64f8b2f7`는
  변하지 않았고, runtime이 읽는 provenance와 contract gate의 source revision만 Map
  `9c5332bb7ede81ed199f7ad29bb0976a13eb8e5a`로 함께 올렸다.
- 이 pin은 service vendor, capability generation, restore-fence command의 동일 source를
  fail-closed로 묶는다. paired receipt는 Map consumer rollout에서 PinVi commit을 받은 뒤 갱신한다.

## 2026-08-11 (codex) — T-VN-41 ABC 병렬 restore replay 영수증 수렴

- 같은 `Idempotency-Key`의 병렬 restore runner가 Map의 최초 `201`과 exact replay `200`을
  각각 받더라도, response status 차이만으로 실패하지 않게 했다. terminal receipt는 immutable
  fence payload와 ETag가 같은지만 검증하고, 먼저 저장된 durable receipt를 두 실행 모두에 반환한다.
- 실제 PostgreSQL 병렬 회귀는 두 POST가 같은 pre-CAS ETag를 보낸 뒤 하나의 terminal receipt로
  수렴함을 검증한다. cache-target restore/command/consumer/worker 통합 49건도 통과했다.

## 2026-08-11 (codex) — T-VN-41 ABC restore 응답 유실 영수증과 Map service 재벤더

- Map `56f00e072a433bbe219909f5289d479ec16586d9`의 service OpenAPI를 exact bytes로 재벤더했다.
  `contracts/kor-travel-map-service-provenance-v1.json`과 package resource, `.env.example`, wheel/Docker
  provenance gate는 SHA-256 `53da6a3a1194b9de715e80ed69e016ae15885b81d2909bf2d128773d64f8b2f7`를 함께
  가리킨다. restore-fence route의 최초 `201`과 exact Idempotency-Key replay `200`은 같은 JSON receipt
  schema를 반환하도록 OpenAPI 계약과 consumer test에 함께 고정했다.
- `pinvi-cache-target-restore-fence` one-shot command를 추가했다. sync disabled 상태에서 raw ETag와 expected
  restore epoch로 fence CAS를 호출하고, **POST 전** DB receipt에 raw ETag/control tuple을 immutable하게
  기록한다. Map commit 뒤 응답이 유실된 재실행은 동일 ETag/body를 다시 보내 `200` receipt를 받고, receipt와
  재조회 stream의 epoch/control version/ETag/`fenced` 상태를 대조한다. ordinary consumer/writer는 이 command가
  열지 않으며, 별도 reconciliation/cutover 성공 뒤에만 deployment control plane이 sync를 켤 수 있다.
- 검증: cache-target transport·restore-fence·service contract·sync configuration unit 103건, changed source
  strict mypy, ruff check/format을 통과했다. 다음은 PinVi draft PR push, Map paired receipt 갱신, 두 적대적
  리뷰어의 고정 SHA 재검토와 n150 isolated rehearsal이다.

## 2026-08-18 (claude) — T-312: Hallmark 감사(웹 7표면) → 시스템 잠금 + 공개 표면 재설계

- **감사(`hallmark audit`)**: apps/web 사용자 표면 6개(랜딩·인증·앱셸/대시보드·여행 상세·공유/지도/설정/파일/법무·
  프리미티브/토큰) 코드 감사 + prod 공개 페이지(/, /login, /signup, /legal, 공유 오류) 실렌더 시각 감사를 병렬로
  돌려 병합: **13 critical · 26 major · 19 minor**. 핵심 — (C11) 랜딩이 AI 템플릿 지문 그대로(뷰포트 중앙 hero
  카드 → 동일 아이콘 카드 3장, nav/footer 없음), (C8) 내부 개발 문구 노출("Sprint 4 릴리즈 게이트 충족", "Sprint 1
  scaffolding", "shell로 이동", description "— v2"), (C9) 공개 표면 브랜드 접점 0 + themeColor/favicon이 시스템 밖
  네이비·민트·앰버, (C1) UI 프리미티브 부재(`<button` 290개/79파일, primary 변형 24종+), (C2) 토큰 우회
  (`bg-white` 136 vs `bg-canvas` 20, 유령 `bg-surface`), (C3) 그림자 2단 티어 21곳, (C4) 44px 터치타깃 전면 미달,
  **(C5) white on Rausch #ff385c = 3.5:1(모든 primary CTA AA 미달)**, (C6) Rausch 남발+1차 액션은 ink fill, (C7)
  회색 ground 위 카드 남발·card-in-card, (C10) 파괴적 액션 확인 정책 부재. 전문은 세션 스크래치패드
  `hallmark-audit-punchlist.md`, 요약은 `DESIGN.md` 잠금 섹션 "잔여 이탈"과 `docs/tasks.md` T-313~T-316.
- **시스템 잠금(`hallmark redesign`, design.md-managed 다중 페이지 → 다양화 규칙 역전)**: `DESIGN.md`에 "Hallmark 잠금
  시스템" 섹션을 **추가**(기존 Airbnb reference 보존). genre modern-minimal; family = 마케팅 Narrative Workflow /
  앱 Workbench / 콘텐츠 Long Document; nav N1 + footer Ft2; 토큰 OKLCH 병기. **대비 결정**: 채운 CTA는 새 토큰
  `cta`(#e00b41, 4.9:1)/`cta-hover`(#c8093a), Rausch는 아이콘·워드마크·포커스 링·≥24px 전용, 인라인 링크는 ink
  underline. `focus`, `shadow-overlay`, `zIndex` 5단 추가, `ease-spring` 삭제(사용 0). Pretendard는 CDN @import →
  npm `pretendard` dynamic subset self-host(`font-display: swap`), `html/body overflow-x: clip`, `word-break: keep-all`.
- **프리미티브**: `components/ui/Button.tsx`(Button/ButtonLink — variant primary/secondary/ghost/danger, size md/sm/lg,
  8상태: hover·focus-visible outline·active·disabled 3채널·loading(aria-busy 스피너, 라벨 유지)·error/success
  `data-state`; 44px 기본, `sm`은 coarse pointer에서 44px 승격), `FormField/FormSelect/FormTextArea` →
  `inputClassName`(44px·16px·focus outline·hint/error 단일 슬롯·label 500), globals `.checkbox`(20px 커스텀),
  `.focus-ring`을 ring→outline(transition에 안 묶여 즉시 표시).
- **공개 표면**: 랜딩 `/`을 Narrative Workflow로 재구성 — H2 diptych hero(문장 + 단계 색인 nav) → F4 step
  sequence(1.0 계획 / 2.0 기록 / 3.0 공유, 두꺼운 ink rule, 단계별 Tier-B 손그림 SVG, 사실만: VWorld·카카오/네이버
  검색·일자·공휴일·일출/일몰·날씨·첨부·공유 링크·동행자·Telegram) → 하단 단일 CTA → colophon. 3카드·hover lift·
  Sparkles·"Sprint 4" 배지 삭제. 공용 `PublicMasthead/PublicColophon/Wordmark`(핀 마크 SVG = favicon/앱 아이콘 동일
  path)를 랜딩·(auth) 레이아웃·공유 뷰·404에 적용. (auth) 좌패널을 flat 문장+사실 3줄로(스캐폴딩 문구 삭제, h2>h1
  역전 해소). 로그인: 프리미티브 전환, provider 0개면 '또는' 구분선·섹션 미렌더(로딩 중 44px skeleton으로 layout
  shift 방지), 가짜 글자-원 아이콘 제거, 12px primary 링크 → 14px ink underline, oauth 오류 `role=alert`. 회원가입:
  필드 순서 email→password→nickname→동의, 20px 체크박스 44px 행, 항목별 '전문'(/legal/<slug>) 링크, disabled 사유
  문장. verify-pending dead end → `ResendVerificationButton`(60s 쿨다운, `role=status`, 429 안내), dev 문구
  `NODE_ENV` 가드. 공유 뷰: chrome + h1 truncate→wrap + eyebrow→muted 1줄 + 오류를 h1/원인/홈·로그인 버튼 구조로.
  `FullPageMessage`를 중앙 카드+원형 아이콘 → 좌정렬 flat(ink top rule)로, 404에 chrome. `AppShell` 워드마크 공용화
  - 활성 탭 Rausch pill → ink 밑줄(`aria-current`). themeColor/manifest `#03163B`→canvas, favicon/앱 아이콘 SVG를
    Rausch+white 핀 마크로 재제작하고 PNG 192/512·apple-touch 180·favicon.ico(PNG-in-ICO 16/32/48)를 Playwright
    chromium으로 rasterize(스크립트는 세션 스크래치패드 `render-icons.mjs`; 정본은 SVG).
- **검증**: web typecheck/lint 0, vitest 100, next build 통과(pretendard @import 번들), 로컬 dev 서버 + Playwright
  e2e 9(auth-form-a11y·signup-consents·not-found·shared-trip·oauth-account-match) 통과, 375/1280 실렌더 확인(가로
  스크롤 0, 두 줄 버튼 0, keep-all). not-found e2e는 홈 h1 셀렉터 갱신. Pre-emit critique P4 H4 E4 S4 R5 V4.
- **범위 밖(후속 T-313~T-316)**: 코드모드(bg-white 등), 앱 셸 ground/하단 탭바, 여행 상세 컨테인먼트·Dialog
  프리미티브, 지도/설정/파일/법무.

## 2026-08-06 (codex) — T-VN-41-F1D-C1b PinVi seven-image provenance 보강

- n150 F1D candidate가 DB 변경 전에 `pinvi-web image source revision label is invalid`으로
  fail-close한 원인은 API만 OCI provenance label을 갖고 Web·Dagster build는 revision/environment
  argument를 받지 않은 데 있었다. 기존 runtime/DB/journal은 변경하지 않았다.
- 세 final Docker image가 하나의 validator를 통해 production/staging exact commit을 검증하고
  `org.opencontainers.image.revision`·`io.pinvi.build.environment` label을 기록하게 했다.
  API의 기존 inline 검증도 같은 validator로 통합해 drift를 없앴다.
- app Compose의 Web/Dagster build context도 immutable archive를 받게 하고, deploy wrapper가
  build/pull/up 전 선택한 API/Web/Dagster image label을 build input과 대조하게 했다.
  단일 적대적 재리뷰의 tag TOCTOU 지적도 반영해 검증된 image ID를 세 `PINVI_*_IMAGE` override에
  고정하고, 기동 뒤 API/Web/Dagster container `.Image`를 해당 ID와 대조한다. regression은
  resolved Compose와 shell fake image inspect까지 세 service 경로를 고정했다.
  focused provenance 47건과 Dockerfile syntax check를 통과했다.
- **다음**: PinVi PR의 적대적 리뷰·merge 뒤 frozen pinset을 새 PinVi merge SHA로 원자 갱신하고
  n150 F1D rebuild를 재개한다.

## 2026-08-06 (codex) — T-VN-41-F1D-C1a 후보 head 정적 판정 경계 보강

- 적대적 리뷰 P1/P2를 반영해 candidate `head`가 Alembic `ScriptDirectory`로 revision module을 import하는
  경로를 제거했다. installed `app.commands.admin_bootstrap.__file__`에서만 후보 이미지 루트를 도출하고,
  migration의 module-level literal `revision`/`down_revision` assignment를 AST로 읽어 graph를 계산한다.
- dynamic·중복 assignment, 없는 parent, 순환, empty/multiple head와 CWD decoy는 fail-closed한다. module
  top-level side effect/exception이 실행되지 않는 회귀 test를 추가했다.
- 검증: focused unit 17건, bootstrap integration 12건, `ruff check .`, `mypy --strict app`을 통과했다.
- **다음**: PR #441에 수정 근거와 검증을 남기고 적대적 재리뷰를 받는다.

## 2026-08-06 (codex) — T-VN-41-F1D-C1a 후보 PinVi migration head 검사 진행

- Manager의 C2 rebootstrap이 source checkout 또는 live DB에서 Alembic head를 추측하지 않도록,
  candidate PinVi API image에 `pinvi-admin-bootstrap head` static inspection subcommand를 추가 중이다.
  이 경로는 installed candidate graph에서 exact 한 head만 허용하며 DB session, DSN, credential file,
  bootstrap transaction에 진입하지 않는다.
- 성공 계약은 `{"pinvi_head":"<exact-alembic-head>","schema":"pinvi.candidate-head.v1"}` 한 줄이고,
  config 없음/0개/복수 head는 raw 경로나 credential을 반사하지 않는 typed error JSON으로 종료한다.
- **다음**: CLI unit·static graph 음성 경로를 검증하고 draft PR을 올린 뒤 Manager C2가 candidate receipt에
  이 head를 결박하도록 인계한다.

## 2026-08-06 (codex) — T-VN-41-F1D-C PinVi admin bootstrap one-shot

- API startup의 `PINVI_BOOTSTRAP_ADMIN_EMAIL/PASSWORD` 기반 admin 생성/복구를 제거하고,
  `pinvi-admin-bootstrap` console script를 PinVi migration + 초기 admin 보장의 전용 one-shot
  경로로 추가했다. command는 candidate source static Alembic head로 upgrade한 뒤 DB head를 같은
  transaction에서 확인하고, 그 뒤 credential file을 읽어 admin 계정을 생성/복구한다.
- credential 입력은 `PINVI_BOOTSTRAP_ADMIN_CREDENTIAL_FILE` 하나로 제한했다. 파일은 absolute path,
  regular file, owner=euid, mode `0600`, hardlink count 1, bounded size, `O_NOFOLLOW`, duplicate-key
  rejection을 통과해야 하며, CLI stdout/stderr는 raw email/password 대신 typed code와 email SHA-256만
  출력한다. Docker/deploy fallback scripts의 `migrate`도 one-shot bootstrap으로 전환했다.
- 검증: codegraph impact/sync, `ruff check .`, `ruff format --check .`, `mypy --strict app`,
  `pytest tests/unit/test_admin_bootstrap_command.py -q`, `pytest tests/integration/test_bootstrap_admin.py -q`
  통과. 전체 unit은 927 passed 후 기존 로컬 kor-travel-map live user snapshot drift 1건
  (`test_vendored_snapshot_matches_live_kor_travel_map`)에서만 실패했다.

## 2026-08-06 (codex) — T-VN-41-F1J-D 격리 Docker wheel source 경로 보정

- n150의 새 Compose project·DB·volume과 일회성 credential에서 Map API/UI 기동까지 통과했으나, PinVi API
  Docker build의 첫 `pip install -e .`가 Hatch `force-include` source `../../contracts/...`를 `/contracts`에서
  찾지 못해 실패했다. 이는 기존 DB나 운영 stack과 무관한 image build 결함이며, 격리 자원은 즉시 폐기했다.
- Dockerfile은 canonical provenance source를 editable install 이전에 `/contracts`에 복사하고 두 editable
  build 뒤 제거한다. 새 API CI Docker gate는 실제 build context·두 install·image 내부 package resource의
  exact bytes/SHA와 source helper 미잔존을 검증한다. package destination `app/_contract_data`와 runtime loader는
  유지해 source·wheel·Docker가 동일 bytes를 쓰게 한다. 이 fix merge 뒤 같은 exact pinset의 destructive
  rehearsal과 Playwright UI E2E를 재실행한다.

## 2026-08-06 (codex) — T-VN-41-F1J-C merge 완료, isolated rehearsal 전환

- PinVi PR #435(`2d59855…`)와 docker-manager PR #160(`0ff7f8d…`)이 merge됐다. 일반 Map service
  provenance는 Map #960 release·service SHA·cache-target/C6c capability를 PinVi source/Docker/wheel/CI 및
  Manager preflight에서 같은 bytes로 결박한다. C6c 필드를 기존 compatible-pair manifest v4에 추가하지 않았다.
- 단일 적대적 리뷰는 CI path 우회·wheel package-data 경계, fixed Git artifact/provenance/Map migration drift,
  root-owned worktree preflight와 capability 음성 경로를 검토해 P0/P1 없이 GO였다. 다음 F1J-D는 n150 새
  isolated Compose project/DB/volume에서만 destructive rehearsal과 live UI E2E를 수행하고 즉시 폐기한다.

## 2026-08-06 (codex) — T-VN-41-F1J: provenance CI·wheel 경계 보강

- 단일 적대적 리뷰가 provenance JSON 단독 변경이 API/aggregate gate를 우회하는 P1과 non-editable wheel
  console script가 root source artifact를 찾지 못하는 P2를 발견했다. `contracts/**`를 API workflow trigger와
  aggregate required-check 범위에 넣고, wheel이 동일 provenance bytes를 `app/_contract_data` package data로
  강제 포함하도록 고쳤다.
- CI는 fresh wheel install에서 source checkout 밖의 `app.core.config` import와 cache-target/C6c generation을
  직접 검증한다. Docker도 같은 package-data 위치에 artifact를 복사한다. source tree의 root artifact 탐색은
  editable 개발 전용이며 installed runtime contract fallback이 아니다.

## 2026-08-06 (codex) — T-VN-41-F1J: C6c provenance docs-first

- 서비스 전 단계라는 사용자 지시에 따라 T-VN-41-F의 범위를 production final boundary·운영 DB 보존에서
  C6c **격리** compatible-pair proof로 정정했다. 현재 DB의 backup/restore를 성공 조건으로 두지 않고,
  F1J-D는 새 Compose project/DB/volume에서 destructive rehearsal 후 전부 폐기한다.
- `docs/execplan/t-vn-41-f1j-contract-provenance.md`에 F1J-A(Map #960)·F1J-B(Manager #159) 이후
  F1J-C provenance 재결박과 F1J-D n150 isolated live UI E2E를 PR 단위로 기록했다.
- ADR-061은 cache-target 전용 metadata를 일반 Map service provenance로 clean-cut 전환한다. Map
  `1df45b57…`, service SHA-256 `6ad8c1c9…`, `cache_target=7` 및 `c6c_cancel_probe=2`를 한
  vendored artifact로 결박하되, PinVi ordinary runtime에는 fixture scope/token/route를 주입하지 않는다.
  기존 compatible-pair manifest에는 C6c field를 추가하지 않는다.

## 2026-08-05 (codex) — T-VN-41-F1F-A: 단일 Map release service 계약 재결박

- F1D가 old Map release `c0af…`의 static Alembic head `0082_legacy_write_fence`와 live DB
  `0083_nonderived_uuid_generator`의 불일치를 mutation 전에 차단한 뒤, service 계약을 Map exact release
  `8c5bdcf8ce892439a8bb8e0013edf74127bf076a`로 재vendor했다. vendored
  `openapi.service.json`은 upstream bytes와 exact 동일하며 SHA-256은
  `c7838b20bd70bf333590cb440a705dd7e893f9e366078d6c11200d701d40bdcd`다.
- artifact owner/functional owner 이중 provenance를 control-plane에서 제거했다. runtime config,
  `.env.example`, cutover/canary/final-boundary command gate가 같은 Map release 하나만 허용한다.
  버전 관리되는 비밀값 없는 메타데이터 `contracts/cache-target-upstream-map-v1.json`이 Map release, service SHA,
  generation `7`을 정본화하고 단위 테스트가 metadata·runtime constants·vendor bytes를 함께 대조한다.
- `FeatureAliasMapChecksumData.derivation_enforced` required bool 및 0083 무파생 계약 문구를 service
  snapshot에 반영했다. required CI `contract-pin-consistency`도 metadata를 읽어 service Map checkout과
  byte equality를 검증하도록 전환해, 제거된 owner 상수 grep/ancestry gate를 남기지 않았다.
- 단일 적대적 리뷰에서 CI의 구 owner grep/checkout 잔존 P1을 발견·반영했고 재검토 P0/P1 없음으로
  수렴했다. 검증: `ruff check .`, `ruff format --check .`, `mypy --strict app` 통과; 대상 unit 56 passed;
  전체 unit은 변경과 무관한 local Map user snapshot live-drift 1건에서만 실패(첫 실패 전 521 passed),
  해당 기존 비교를 제외하면 전체 unit 통과; metadata/runtime/vendor 및 Map `8c5` bytes gate 통과.

## 2026-08-05 (claude) — 32C 값 전환 수용: 파생 등식 폐기·자기-정본화 opt-in (feat/tvn32c-nonderived-accept)

- Map 0083(비파생 UUIDv7 generator) 개정 수용: `verify_alias_row`에서 행별
  uuid5 파생 등식 제거(검증 = canonical shape + closed kind + merkle 재계산.
  backfill 세대 파생값은 golden 벡터 직접 대조가 역사 앵커로 고정).
- cutover에 UUID 리터럴 자기-정본(shadow=ref) 능력 추가하되 **opt-in**
  (`accept_uuid_literals`, 기본 off — Map PR-2 배포 전에는 정당한 리터럴이
  존재할 수 없고, UUID 모양 미검증 값의 조용한 정본화는 poi 모델 불변식
  위반. Map측 적대 리뷰 F1) + `self_mapped_refs`/`self_mapped_samples` 분리
  집계. 기본 off·opt-in 양쪽 거동 테스트(17 passed·mypy strict·format green).
- **유예 의무 이행**: Map PR-1(#950)이 merge SHA
  `2a8642bde10ef0cd384001fb72b1a3fc9fb5ae81`로 착지 → ① vendored golden
  재vendor(bytes sha `dc0a6595…` — nonderived_v1 벡터 포함) +
  `_UPSTREAM_MAP_COMMIT` 재핀 + 모듈 docstring·`models/poi.py` 주석 정정 +
  golden `nonderived_v1` 독립 재계산 테스트(leaf·합산 root·정렬), ③
  `contract-staleness`에 alias-map + cache-target-source golden drift 감시
  추가(리뷰 F5) — 이 커밋으로 결선. 핀 과도기 `str | None` 스캐폴딩 제거
  (workflow grep 동반 수정).
- **잔여 유예(PR-2 동봉)**: ② CLI `--accept-uuid-literals` 플래그 + runner
  출력에 self_mapped 분리 표기(리뷰 NEW-2). 부가 후속: Map checksum 응답의
  `derivation_enforced` 표식을 cutover 사전 검사로 배선(True면 경고/거부 —
  리뷰 NEW-3).

- **쌍 PR #430 머지(`6325d814`, squash) + prod 배포(2026-08-05)**: release
  export `pinvi-release-6325d81` + `.env` 2변수 회전 → api/web/dagster 3
  컨테이너 healthy, `PINVI_SOURCE_REVISION=6325d814` 실측. 직후 Map 0083
  배포 게이트 완주(api 먼저 → dagster, `derivation_enforced: false` 실측) —
  Map journal 2026-08-05 (7)·dm#128 기록.

**다음 한 작업**: Map PR-2(응답 값 전환)와 동봉 유예 이행 — CLI
`--accept-uuid-literals`+runner self_mapped 출력, `derivation_enforced`
cutover 사전 검사 배선, user/admin/service 스냅샷 재추출+핀 회전.

## 2026-08-05 (codex) — T-VN-41-F1 완료, F1A bootstrap 공백 확인

- Docker-manager PR #130이 merge되고 trusted n150 Manager release에 설치됐다. installed release와
  tracked manifest의 Map release·functional owner·OpenAPI artifact·PinVi candidate/release provenance를
  read-only로 대조해 F1 완료를 확인했다.
- 그 다음 `cache-target diagnose`는 Docker/DB mutation 전에 production canonical `.env`에 cache-target
  API base URL, 4-role binding, `sync=false`, exact OpenAPI/source/generation pin이 아직 없음을
  fail-close로 발견했다. 현재 CLI에는 이 최초 binding을 direct `.env` 편집 없이 생성하는 product
  command가 없으므로 F2를 시작하지 않았다.
- F1A를 별도 PR 단위로 추가한다. 명령은 root-only atomic env snapshot/lock 안에서 완전 미구성 상태만
  default-off contract로 전환하고 secret-free evidence만 반환해야 한다. 구성 후에도 container/DB/final
  audit을 변경하지 않는다.

## 2026-08-05 (codex) — T-VN-41-F final boundary docs-first·stale pin 차단

- H42 완료와 격리 paired proof 완료 뒤 production final boundary의 최신 Manager를 재검토했다.
  durable writer-drain recovery의 이전 P1은 모두 current main에 반영돼 관련 회귀 150건도 통과했다.
- production manifest는 old Map/PinVi/OpenAPI pair를 고정해 현재 deployed generation 7 pair와
  다르다. 이것은 cutover 시작 전 fail-close해야 하는 release provenance drift이며 운영 env 수동 수정으로
  우회하지 않는다.
- `docs/execplan/t-vn-41-production-final-boundary.md`에 F1(Manager pair re-pin·배포)과 F2
  (n150 diagnose·단일 durable cutover·append-only final audit)를 분리했다. F1이 끝나기 전에는
  consumer enable이나 final boundary mutation을 실행하지 않는다.

## 2026-08-04 (claude) — T-VN-32C 쌍 마무리: Map merge SHA 핀 고정 + service snapshot 재추출

- Map 쌍 PR(#940, T-VN-32A/B/C)이 merge SHA
  `e12494bd5c4b5b2e1d51c72b6ddcf18eead0e53f`로 착지 — 유예했던 마무리 절차 실행.
- **alias-map golden 핀**: `_UPSTREAM_MAP_COMMIT` None → merge SHA. vendored
  golden bytes(`3138587c…`)가 merge SHA 원본과 byte 동일함을 실측.
  contract-pin-consistency에 alias 핀 checkout + byte-diff 단계 추가.
- **service snapshot 재추출**: #940이 service 표면에 alias-map 2 endpoint +
  batch item UUID 필드를 additive로 더해 재추출(sha `144b4335…`). cache-target
  operation은 diff 실측 무변경 — 변경분 전부 T-VN-32 identity additive.
  `_ARTIFACT_COMMIT`·`_FUNCTIONAL_OWNER_COMMIT`를 merge SHA로 회전
  (ancestor 게이트: 직전 owner `9b945ce8…`는 merge SHA의 ancestor — 동일
  commit 핀으로 게이트 유지). config 상수 + `.env.example` 동반 회전.
- **배포 주의(codex T-VN-41-F 인지용)**: sync enable 환경은
  `PINVI_KOR_TRAVEL_MAP_CACHE_TARGET_EXPECTED_OPENAPI_SHA256=144b4335…`,
  `…_EXPECTED_SOURCE_REVISION=e12494bd…`로 같이 회전해야 startup fail-close에
  걸리지 않는다. n150 paired live proof(Map `96efac…`)는 cache-target 표면
  무변경이므로 결과 유효 — final boundary 전 재핀만 이 값으로.
- 검증: 계약 3본 15 passed + config/env/contract 필터 155 passed + ruff clean.
- **잔여(32C tail)**: PinVi deploy + `pinvi-feature-uuid-cutover` 실행 → 양
  저장소 checksum 일치 → Map 응답 feature_id UUID 전환 tail PR 때 user/admin
  스냅샷 재추출로 rollout 완결.

## 2026-08-04 (claude) — Map T-VN-32C 쌍: UUID+alias contract 소비 준비 (feat/tvn32c-uuid-alias)

- **배경**: Map은 feature 정본 PK를 UUID surrogate로 전환 중(Map ADR-068,
  T-VN-32A/B 착지)이고, 32C에서 PinVi가 "검증된 alias map으로 소비 데이터를
  DB-to-DB 이관"한 뒤 양 저장소 checksum 일치 후 Map 응답 `feature_id` 값이
  UUID로 전환된다. Map 쌍 branch가 이관 표면
  (`GET /v1/service/feature-alias-maps`(+`/checksum`) — service token read)과
  공용 golden(`contracts/feature-alias-map-v1-golden.json`)을 착지했다.
- **독립 checksum 구현**: `app/core/feature_alias_contract.py` —
  `feature-alias-map-v1` leaf/merkle/파생 계약을 cache-target 계약과 같은
  패턴으로 독립 구현(namespace는 상수 복사가 아니라
  `uuid5(NAMESPACE_URL,'kor-travel-map:feature-uuid:v1')` 재파생). vendored
  golden(`tests/contract/feature-alias-map-v1-golden.json`, bytes sha 고정
  `3138587c…`)을 `tests/unit/test_feature_alias_contract.py`가 재계산 대조.
  **핀 유예**: `_UPSTREAM_MAP_COMMIT = None` — Map PR 머지 후 merge SHA로
  고정하고 contract-pin-consistency에 byte-diff 단계를 추가한다(그 전에는
  해당 테스트가 skip으로 표시해 잔여를 드러낸다).
- **이관 실행기**: `clients/kor_travel_map_alias_map.py`(keyset 순회 —
  전진하지 않는 keyset·계약 위반 응답 fail-close) +
  `services/feature_uuid_cutover.py`(`pinvi-feature-uuid-cutover` CLI,
  `--dry-run` 지원): pull → **독립 root/count 재계산 + row별 uuid5 파생 검증**
  통과 시에만, 저장 legacy 참조 3열(`trip_day_pois.feature_id`,
  `curated_plan_pois.feature_id`, `feature_suggestions.target_feature_id`)의
  UUID shadow를 rewrite. 검증 실패는 아무것도 쓰지 않고 중단(운영자는 Map
  write fence window에서 재시도), map에 없는 stale 참조는 NULL 유지 + 보고.
- **schema**: alembic `20260804_0049` — 3 table에 nullable UUID shadow 컬럼
  (`feature_uuid`/`target_feature_uuid`) 추가. migration은 backfill하지
  않는다(로컬 파생만으로 채우면 "검증된" 조건 우회 — cutover 실행기 소관).
  legacy 컬럼 제거는 Map T-VN-39 soak 이후 별도 결정.
- **T-VN-41 final boundary contract 의식적 re-pin(동반)**: final boundary는
  finalize 시점 head를 `FINALIZE_SCHEMA_REVISION` + audit DB CHECK
  (`ck_ktm_ct_boundary_contract`)로 이중 pin한다 — head가 전진하면 어떤
  migration이든 boundary 재검토를 강제받는 fail-close 설계라, 0049가 그대로
  들어가면 finalize·canary 통합 4건이 `schema_revision_mismatch`로 죽는다
  (첫 재현: 통합 suite 4 failed). 검토 결론: 0049는 `ktm_cache_target_*`·
  writer registry·boundary 불변식 무접촉 → pin을 `20260804_0049`로 올리고
  DB CHECK를 0049 migration에서 교체(기존 audit 행 0 — 무손실, downgrade는
  0048 복원). production final boundary는 계속 닫혀 있다.
- **소비 계약 문서화**: `schemas/feature.py` — `feature_id`는 불투명 문자열
  (legacy `f_*`든 cutover 후 canonical UUID 문자열이든 byte-for-byte 보존,
  파싱 금지)로 재명시. 기존 스냅샷/핀(user/service/admin-detail)은 **무변경**
  — 재추출·핀 갱신은 Map PR 머지 후(핀이 merge SHA)만 가능하다.
- **검증(CI-parity python:3.12 컨테이너, PostGIS 16-3.5)**: ruff check /
  ruff format --check / mypy --strict app(214 files) clean · unit 912 passed,
  2 skipped(1은 핀 유예 skip) · `alembic upgrade head`(0049 + boundary CHECK
  교체 포함) 성공 · integration 전체 suite(testcontainers) 511 passed /
  3 skipped / 4 failed — 4건 전부 boundary schema pin(위 re-pin 항목의 첫
  재현)이 원인이었고, re-pin 후 해당 모듈
  (`test_cache_target_causal_canary.py`) 재실행 **39 passed**로 수렴.
  contract-pin-consistency의 기존 4 스냅샷·핀은 무변경(green 유지).

## 2026-08-04 — T-VN-32C boundary re-pin 적대 리뷰 판정: 무접촉 확인

Map 쪽 T-VN-32 적대 리뷰 2가 `20260804_0049`의 T-VN-41 final boundary contract
re-pin(`FINALIZE_SCHEMA_REVISION`·audit CHECK 0048→0049)을 8단계 실측으로 검증했다 —
**판정: T-VN-41 계약 무접촉.** fresh head에서 audit 행 0 · shadow 컬럼 3개
nullable/default 없음 · downgrade 왕복 무결 · `PREFLIGHT_SCHEMA_REVISION`(0047)과
`WRITER_REGISTRY_SHA256` 무접촉 · 기존 audit 행이 있어도 CHECK 교체가 IntegrityError로
**배포 차단**될 뿐 무결성 붕괴가 아님(fail-close).

운영 주의 1건: N150은 컨테이너 기동 시 alembic 자동 실행이므로 **audit 행이 존재하는
상태로 0049가 배포되면 crash-loop**가 된다 — 현재 production final boundary 미개방
(행 0, #427)이라 현실 리스크는 낮지만, T-VN-41 소유자(codex)가 boundary 개방 전에
이 재pin을 인지해야 한다.

## 2026-08-04 (codex) — T-VN-41-P n150 격리 paired live 증명 완료

- full clone의 Map `96efac…` / PinVi `20b225…`, generation `7`, vendored service OpenAPI SHA-256
  `622ea54c98e9b0c09592cf84aced36227992c6bdf256742a3532b892f0efccf2`를 ancestry까지 대조했다.
  command/consumer token swap은 source mutation과 event stream read 모두 `403`이었다.
- fixture를 first initial cutover보다 먼저 PinVi durable command outbox에 넣어 `published=1`, count=1
  fixed snapshot을 만들었다. causal canary는 command→state-applied→inbox→ACK→cache generation→tombstone,
  cursor/count/Merkle exact equality와 command backlog 0을 receipt로 확인했다.
- n150 Playwright Docker runner에서 실제 admin 로그인과 browser의 BFF-only 경계를 검증했다.
  dead-letter replay + reconciliation + PinVi recovery drain은 **1 passed (53.9s)**, final ready/backlog·dead=0이다.
  실 claim 재적용은 cache generation `3→4→4`라 duplicate side effect가 한 번임을 확인했다.
- restore fence epoch `1→2`는 active claim 1건을 무효화했고 old ACK는 `409`으로 거부됐다. 이후 새 fixed
  snapshot과 cursor가 ready로 수렴했다. 운영 컨테이너·DB·manifest는 건드리지 않았으며, 증적 요약만 남긴 뒤
  격리 container/volume/image와 임시 token·browser 상태를 폐기했다. production final boundary는 계속 닫혀 있다.

## 2026-08-04 (codex) — T-VN-41-P n150 격리 paired live 증명 계획

- Map producer PR #917/#935와 PinVi generation 7 consumer PR #424가 이미 병합됐음을 대조했다.
  남은 `T-VN-41-P`는 구현 중복이 아니라 n150 paired live 증명이다.
- `docs/execplan/t-vn-41-paired-live-proof.md`에 격리 Compose만 사용하는 실행 범위, role 교차 음성,
  causal canary·duplicate/gap/epoch·UI 증적, terminal fail-close 중단 조건을 고정했다.
- production consumer enable, final boundary, docker-manager 운영 manifest와 PR #119는 이 실행 범위에서
  제외한다. Lane A `T-VN-H42`와 docker-manager 재pin이 완료되기 전에는 그 경계를 열지 않는다.

## 2026-08-04 (claude) — T-VN-SEC-03: npm audit high 7→0 (transitive 정리)

- **작업**: (1) in-range 표적 update — brace-expansion(지수 확장 DoS 3건), form-data(CRLF injection),
  js-yaml(merge-key quadratic DoS), shell-quote(parse quadratic DoS). `npm audit fix`는 Expo SDK-56
  peer graph ERESOLVE(expo-router↔expo)로 실패 → `npm update <4종>` 표적 실행(lock diff 581줄, 이 중
  542줄은 npm 11의 redundant optional-peer 항목 pruning). (2) next-전파분 — next 15.5.22가 최신 15.x라
  자연 해소 불가. postcss@8.4.31(exact-pin, fixed >8.5.22)은 nested lock 항목을 제거해 root
  postcss@8.5.23으로 dedupe. 미사용 optional sharp@0.34.5(fixed ≥0.35.0)는 sharp/@img 항목 제거로
  미설치화(앱은 `next/image` 미사용).
- **overrides 실효성 판정(리뷰로 정정)**: 버전-키 overrides(`"postcss@8.4.31": "^8.5.23"`,
  `"sharp@^0.34.3": "^0.35.0"`)는 **기존 stale lock 항목의 재해석에는 반영되지 않지만**(nested 8.4.31
  잔존 관측 — 그래서 lock 항목 수술이 필요했다), **lockfile을 처음부터 재생성하면 정상 적용**된다
  (리뷰어 재현: lock 삭제 후 npm 11.12 재생성 시 nested postcss 부재 + sharp 0.35.3). 즉 overrides는
  죽은 가드가 아니라 재생성 경로의 실질 가드다 — 삭제 금지. 최종 커밋 상태는 npm 10/11 모두
  `npm install --package-lock-only`가 "up to date"(드리프트 0)로 재해석-안정이다(`npm ls`의 invalid
  표시는 무시 가능, `npm ci` 수용).
- **함정 기록**: stale lock 위에서 `npm install --package-lock-only`를 돌리면 전역 재해석 드리프트
  (~550 항목)가 생겼다 — 수술 후 안정 상태에서는 무해. lockfile을 스크립트로 수정할 때 PowerShell
  `ConvertFrom-Json`은 빈 문자열 key(root "") 때문에 실패 — Node로 수술. `npm install next
--workspace`는 apps/web package.json을 부수적으로 재정렬+bump하므로 되돌렸다.
- **의미 diff 검증**(HEAD 대비 스크립트 대조, 리뷰로 수치 정정): 제거 55 = sharp 계열 27(@img 25 +
  sharp + sharp/semver) + nested postcss 1 + esbuild 계열 27(vitest-nested 24 + niche 플랫폼 3) /
  버전변경 8 / 추가 0 / 키 순서 동일. 수술이 유실시킨 playwright nested fsevents `dev:true` 플래그
  1건은 리뷰에서 발견해 복원(macOS `npm ci --omit=dev` 프로덕션 설치에 install-script 패키지가
  유입되는 것 방지). vitest nested @esbuild 제거는 rolldown-vite optional peer라 무해(구동 확인).
- **검증**: fresh `npm ci` exit 0(수정 lockfile 수용) → web build Compiled successfully(57 static pages),
  lint 무경고, vitest web 100/domain 79/schemas 13, web·domain·mobile typecheck 0.
- **잔여 정직 표기**: 13 moderate 전부 Expo SDK-56/maplibre/next-intl major graph — Sprint M-1
  모바일 하드닝(Expo SDK 상향)과 next-intl major에서 처리. high/critical 0.

## 2026-08-04 (claude) — TDR-mobile: day 표시(색/공휴일/일출·일몰) mobile mirror

- **작업**: 웹 TDR의 day 표시 모델(ADR-055)을 `apps/mobile`에 미러했다. (1) 공용화 — 웹 전용
  `apps/web/lib/tripDateLabels.ts`의 순수 포맷터 6종을 `packages/domain/src/tripDateLabels.ts`로 이관
  (ADR-011 §2.1 platform-agnostic 규칙, `@pinvi/schemas` 타입만 의존). 웹 파일은 re-export로 축소해
  `@/lib/tripDateLabels` 호출부 5곳은 무변경. (2) 신규 `apps/mobile/components/TripDayHeader.tsx` —
  웹 `TripDayHeader` 대응 RN 컴포넌트: `paletteHex(day.marker_color)` 색 swatch, "Day N · title",
  `formatTripDate(effective_date ?? date)` 라벨, `out_of_range` "기간 벗어남" 뱃지, 공휴일 이름 뱃지
  (dedup), 일출/일몰(`rise_set.status==='success'`면 KST HH:MM + `rise_set_reference` "기준",
  `pending_*`면 "일출·일몰 준비 중", failed/null은 미표시 — 웹과 동일 정책). (3) 소비 — 여행 상세
  `(app)/trips/[tripId]/index.tsx`와 익명 공유 `shared/[tripId]/[token].tsx`의 기존 "Day N (date)"
  Subheading 블록을 `<TripDayHeader day={day} />`로 교체.
- **테스트**: `packages/domain/src/tripDateLabels.test.ts` 신설(7) — null→'미정', ko-KR 포맷,
  KST +9h 변환(`2026-07-01T00:00:00Z`→`09:00`), holidayLabel dedup + '공휴일 · ' 접두, range 결합.
- **검증**: domain typecheck + vitest 72(18 files), web typecheck + lint 무경고 + vitest 97(re-export
  경유 기존 tripDateLabels 테스트 통과), mobile typecheck, schemas 8, prettier format:check clean.
- **가정(문서화)**: `formatKstTime`은 `Intl.DateTimeFormat`의 `timeZone: 'Asia/Seoul'`을 쓴다 — Expo
  SDK 56 Hermes는 ICU Intl을 지원하므로 성립. 미지원 런타임이면 throw가 아니라 잘못된 시각이 아닌
  RangeError라 회귀는 명시적으로 드러난다.
- **적대적 리뷰 2인 반영**: (P1, 양측 공통) `TripViewDay.marker_color`는 override 전용(null=기본)인데
  `paletteHex(null)`이 회색(P-13)을 렌더 — 서버 `resolve_day_marker_color`를 미러한
  `@pinvi/domain resolveDayMarkerColor(day_index, override)`(인덱스 기본색 `P-{((i-1)%16)+1}` 순환)를
  신설해 swatch가 항상 일자 팔레트 색을 갖게 수정, 단위 테스트 6 케이스 추가. (P2) `formatTripDate`가
  date-only ISO를 기기 timezone으로 포맷해 UTC 서쪽 기기에서 하루 이전 날짜가 표시 — `timeZone:'UTC'`
  고정으로 수정(웹에서도 잠복하던 버그를 공용화 시점에 해소, 테스트도 timezone-불변으로 강화).
- **문서**: tasks.md(TDR 선점 라인 정리 + T-305 stale `[~]`→`[x]` #401 머지 반영 + 보류 섹션 정리),
  tasks-done.md/resume.md/journal.md 갱신.

## 2026-08-02 (codex) — T-VN-41 final remote deadline·terminal 분류

**작업**: Pin #424 유일 적대 리뷰의 P1/P2를 반영해 causal canary가 PostgreSQL writer fence를 운영자
timeout보다 오래 유지하는 경로와 비재시도 오류의 transient 오분류를 닫았다.
**변경**: 성공 transaction의 remote stream/snapshot bracket을 남은 monotonic budget으로 취소한다.
network/timeout과 exact `429/503 SNAPSHOT_*`만 resumable이며, `401/403`, `413`, other service rejection과
contract/schema 오류는 별도 terminal code로 즉시 fail-close한다. raw exception context는 제거했다.
**검증**: Ruff/format, strict mypy, unit/transport 60건, 실제 PostgreSQL causal integration 39건이 통과했다.
slow snapshot에서 writer가 실제로 block된 뒤 0.3초 deadline 직후 재개되는 회귀와 terminal/resumable run
상태를 포함한다.
**다음**: 보안 감사·push·PR 코멘트 후 동일 리뷰어의 새 exact HEAD 1인 재리뷰를 받는다.

## 2026-08-02 (codex) — T-VN-41 final writer fence 이후 무-HTTP 증거 경계

**작업**: forward commit 직전의 stopped-Map/Pin 증거와 commit 응답 유실 replay를 fail-close하도록 production
boundary helper와 append-only audit를 구현했다.
**변경**: `preflight|finalize` strict JSON 계약, exact schema 0047/0048, Pin DB identity/in-flight 검증,
initial/canary 전체 provenance, app queue 실제 count, Map final typed evidence를 결박했다. final request의
canonical SHA-256, initial/final writer fence, Map/prior/evidence SHA-256을 audit row에 저장하고 모든 mutation을
trigger로 거부한다. concurrent finalize는 선행 `SHARE ROW EXCLUSIVE` lock과 전용 helper session 식별로
직렬화하며 동일 request/audit만 replay한다. causal 공통 검증은 전용 evidence 모듈로 분리했다.
**검증**: Ruff, strict mypy 210 source, 관련 unit 142건, 실제 PostgreSQL causal/schema 37건과
0047→0048→0047→0048 migration cycle이 통과했다.
**다음**: 전체 gate, exact HEAD 독립 적대적 리뷰 1건, n150 paired live proof.

## 2026-08-02 (codex) — T-VN-41 atomic finalization과 remote cursor 독립 증거

**작업**: 적대적 리뷰 A/B가 발견한 net-zero 미소비 remote event와 최초 success provenance race를
fail-close하도록 causal receipt 경계를 보강했다.
**변경**: 성공 transaction이 local mutable table을 bounded writer-fence한 채 PUT/DELETE
command→state-applied event→claim item ACK→claim terminal tuple를 fresh 재검증하고, Map
`get_stream→get_snapshot→get_stream`을 bracket한다. remote restore epoch/control version/ETag와 HTTP snapshot
high-watermark를 local applied/ACK mirror와 별도 typed column으로 저장하며 세 cursor exact 수렴을 요구한다.
migration `0048`은 source command generated UUID, command/event fingerprint, ACK cursor/fingerprint/시각,
claim consumer/status/completion composite FK와 phase/final explicit NULL all-or-none CHECK를 갖는다. CLI parse
오류는 raw argv/usage 없이 typed JSON 한 줄, config/CLI/service timeout NaN/±Inf는 advisory lock 전에 거부한다.
**검증**: CLI/config/service 단위 72건, 실제 PostgreSQL causal/schema 32건 중 remote-cursor test timeout을
보정한 단독 재검증이 통과했다. full PostgreSQL focused 재실행과 strict mypy/CI 동등 gate가 남았다.
**다음**: 전체 gate 후 exact head를 push하고 A/B 재리뷰와 n150 live proof를 수행한다.

## 2026-08-02 (codex) — T-VN-41 적대적 리뷰 A/B NO-GO 반영

**작업**: 성공한 동일 run의 stale receipt, 증거 column 복제, provenance/credential/CLI 누출 경계를
fail-close하도록 보강했다.
**변경**: 성공 재호출도 current stable tombstone, command/event/claim ACK, ready/epoch/cursor/cache,
backlog와 fresh snapshot self-Merkle 및 local/remote identity를 저장 성공 관측값에 다시 대조한다. receipt는
분리된 local/remote/backlog typed column에서만 출력한다. 네 cache-target 역할은 서로뿐 아니라 service,
admin service/proxy, ops, public API, VWorld credential과도 달라야 한다. CLI의 예상하지 못한 Pydantic/URL/token
오류는 raw cause/traceback 없이 고정 internal error JSON 한 줄로 닫는다.
**검증**: strict mypy 207 source, focused unit 50건, PostgreSQL focused 23건을 통과했다. 성공 직후 출력 유실
재호출과 head/ready/epoch/cursor/cache/backlog/valid snapshot identity/self-root drift, command/event/ACK 변조,
DB final evidence/FK 위반을 포함한다.
**다음**: 새 exact head의 CI와 두 독립 적대적 재리뷰를 통과한 뒤 n150 paired live proof를 수행한다.

## 2026-08-02 (codex) — T-VN-41 causal receipt·provenance 재설계

**작업**: 적대적 리뷰에서 확인된 stale same-run receipt와 증거 복제 가능성을 없애도록 migration `0048`의
정본을 서비스 전 단계에서 clean-cut 재설계했다.
**변경**: final local/remote cursor·count·Merkle와 pending/leased/dead-letter 실제 관측값을 각각 typed
column으로 분리하고 all-or-none, equality, backlog zero CHECK로 결박했다. PUT/DELETE command는 target과
generation, event는 generation, ACK는 claim/event 합성키로 canary row에 연결한다. 이미 성공한 run도 current
stable tombstone, provenance, consumer epoch/cursor/cache, backlog와 fresh snapshot/Merkle를 저장 관측값에
재대조해야만 receipt를 다시 반환하는 계약으로 문서를 정정했다.
**다음**: 서비스 재증명, credential trust-boundary startup gate와 secret-free CLI 회귀를 구현한다.

## 2026-08-02 (codex) — T-VN-41 generation 7 exact pair pin

**작업**: 두 독립 적대적 리뷰가 GO한 Map 계약을 PinVi runtime과 vendored service OpenAPI에 exact pin했다.
**변경**: artifact owner `1285ff4974a2fa8d4b71f810dc9fca249397e8fc`, functional owner
`9b945ce832ecc3ed037d66c9d4e7bda9a1a69ae0`, OpenAPI SHA-256
`622ea54c98e9b0c09592cf84aced36227992c6bdf256742a3532b892f0efccf2`, contract generation `7`을 함께
갱신했다. generation 6은 config에서 거부하고 17-route scope/caller inventory와 command/consumer token
swap `403`을 음성 회귀로 고정했다.
**다음**: full gate와 n150 live token-swap/causal canary evidence를 완료한다.

## 2026-08-02 (codex) — T-VN-41 command/consumer 전환 transport 완결

**작업**: generation 7 역할 분리에서 빠져 있던 target source GET, refresh 생성, refresh status GET을
기존 role-bound Map service client에 추가했다.
**변경**: target GET과 refresh status GET은 consumer principal, refresh 생성은 command principal로 HTTP
호출 전에 fail-close한다. target GET의 nullable incarnation/ETag와 refresh request ID/status URL,
202 Location/Retry-After를 strict DTO로 검증한다.
**검증**: command/consumer 서로 다른 token의 생성→조회 전환, active CAS 및 live incarnation이 없는
tombstone source GET, 세 교차 역할 호출의 HTTP 이전 거부를 포함한 transport 40개, Ruff, strict mypy가
통과했다.
**다음**: 전체 API gate와 causal PostgreSQL gate를 재실행하고 Map generation 7 수정본 GO 뒤 exact pin한다.

## 2026-08-02 (codex) — T-VN-41 durable causal canary docs-first

**작업**: docker-manager가 running ordinary API container에서 호출하는 causal canary 계약과 운영 runbook을
추가했다.
**변경**: migration 0048의 typed durable run 정본, 고정 target advisory lock, run별 deterministic PUT/DELETE,
state-applied apply·ACK·cache generation과 최종 count/Merkle/cursor/backlog 검증을 구현했다. timeout과 일시적
최종 수렴 실패는 running을 보존해 같은 run ID로 재개하고 material/snapshot checksum 위반만 terminal로
분류한다. Docker 독립 검증용 JSON은 양쪽 cursor/count/root와 backlog 3종을 각각 노출한다.
**결정**: run UUID와 모든 실행이 재사용하는 deterministic target UUID를 분리해 tombstone 누적 없이
user POI를 건드리지 않는다. stable synthetic tombstone과 실행 감사 row는 유지한다. ordinary
command/consumer token만 사용하며 recovery registry scope는 exact `cache-target:recovery`와
`cache-target:recovery-replay` 두 개다.
**검증**: 실제 PostgreSQL에서 schema CHECK 3건과 PUT timeout 재개, ACK gap 재개, corrupt Merkle fail-close,
concurrent advisory lock 4건이 통과했다.
**다음**: Map generation 7 exact artifact 확정 뒤 pin/OpenAPI negative gate와 두 독립 적대적 리뷰를 완료한다.

## 2026-08-02 (codex) — T-VN-41 generation 7 최소 권한 계약

**작업**: command endpoint를 exact `cache-target:command`로 분리하고 legacy
`cache-target:consumer` umbrella scope 자체를 clean-cut 삭제하는 generation 7 계획을 문서화했다.
**변경**: ADR-059, T-VN-41 execplan, Map integration, tasks/resume를 같은 계약으로 정렬했다.
**결정**: consumer는 역할 이름이고 scope는 `cache-target:read/claim/ack/nack/snapshot` exact 5개 배열이다.
generation 6은 호환 fallback으로 인정하지 않고 command/consumer token swap도 실패해야 한다. Map final
artifact가 확정되기 전에는 placeholder나 임시 provenance를 코드에 넣지 않는다.
**다음**: exact OpenAPI/functional owner를 받은 뒤 runtime pin과 negative test를 추가하고 두 독립 적대적
리뷰를 통과한다.

## 2026-08-02 (codex) — T-VN-41 snapshot lower-bound/backpressure 소비 계약

Map snapshot high-watermark는 exact snapshot cutover가 아니라 system-scoped safe replay lower-bound다.
PinVi는 lower-bound 이후 겹치는 event를 inbox `event_id`/payload fingerprint로 재검증하고 duplicate
side effect와 cache generation 증가를 막는다. snapshot HTTP traversal은 PinVi DB session advisory
lock으로 process/event loop 전체를 직렬화하고 local system lock을 이중 방어로 유지했다. snapshot 전용
70초 timeout은 Map의 5초 barrier와 30초 build budget을 포괄한다. `429 SNAPSHOT_CAPACITY_EXCEEDED`와
명시된 `503` snapshot 경합/timeout만
canonical `Retry-After`로 최대 3회 재시도하며, header 오류와 budget 소진은 fail-close한다. `413
SNAPSHOT_ITEM_LIMIT_EXCEEDED`는 한 번만 호출하고 운영 개입 대상으로 남긴다. 운영 gate에는 exact
100,000개 성공의 wall latency/API·DB peak RSS와 100,001개 413 non-retry를 함께 남긴다. lock 획득 직후
transaction은 commit하고 acquire/commit/body cancellation에는 전용 physical session을 invalidate/close해
pooled session에 stale lock을 남기지 않는다.

Map final commit `5d9c42dfc7d908ace1129c7ca2682bac54d572d7`의 service OpenAPI exact bytes를
SHA-256 `aff24f12e4129c81cd58c96c696e6f900cc031df68e2858c3e4a63963e13baf3`, contract generation `6`으로
재핀했다. generation 6은 trim/NFC identity, 512자 key, refresh key uniqueness와 typed snapshot
backpressure를 함께 고정한다. n150 live 증거만 남았다.

## 2026-08-01 (codex) — T-VN-41 generation 5 snapshot lifetime 계약

Map의 service snapshot DTO가 `created_at`/`expires_at`을 필수화하고 generic 첫 페이지에 최소 1시간의
잔여 traversal window를 보장하도록 바뀌었다. PinVi는 새 service OpenAPI exact bytes
(`12622362c46491d43a4639c7193c7dc959efdf5592e447c4f6558f443602eb73`)를 vendor하고 두 시각의
timezone/lifetime 순서와 page 간 불변성을 strict 검증한다. generic snapshot은 1시간 미만이면
fail-close하지만 request-bound reconciliation snapshot은 running request의 durable receipt이므로
`expires_at` 이후에도 page할 수 있는 경계를 별도 테스트로 고정했다.

서비스 artifact owner `2f7d5911eb7a377d02e71c4ef06b0003a748f301`과 functional owner를 별도 상수로
분리했다. CI는 vendored bytes를 artifact owner와 비교하고 artifact→functional ancestry를 검증하며,
runtime enable 설정은 generation `5`와 functional owner를 exact하게 요구한다. Map background GC가
완성되면 기능 보강 exact commit만 functional owner로 재핀한다.

## 2026-08-01 (codex) — T-VN-41 generation 4 mutation receipt 계약 핀

Map `8af695efc69dffb8778be16a574c6e5c4828c169`가 source ledger에 apply 시점 target
lock version을 불변 receipt로 저장하고 PUT/DELETE 응답과 GET projection DTO를 분리했다. PinVi는 해당
service OpenAPI exact bytes(`9b3986d84a1beab95ac11137d9f66c0aa993779fdfdf14c0dcf00497d2384985`)를
vendor하고 contract generation을 `4`로 올렸다. 계약 테스트는 mutation response가 non-null UUID
`target_id`, strong `entity_tag`, positive `target_sequence`를 사용하고 read response만 nullable
identity를 허용함을 별도로 고정한다. PinVi HTTP 경계는 If-Match PUT/DELETE의 receipt target UUID가
precondition ETag의 target incarnation UUID와 exact하게 같은지도 검증한다. create PUT은
If-None-Match이므로 새 UUID를 허용한다.

PinVi runtime은 DELETE completion에서 historical target identity를 비우고 다음 PUT을
`If-None-Match: *`로 발행하므로 새 producer receipt 의미와 일치한다. 두 독립 적대적 리뷰는 Map의
immutable replay와 PinVi의 causal completion·restore epoch fence·lock order를 최신 코드 기준으로
재검토했고 P0–P2가 없었다. 최종 집중 게이트는 transport·contract·config·publisher·event
consumer·sync worker **74 passed**, Ruff, strict mypy **205 source files**, vendored byte/SHA exact
검사를 통과했다.

## 2026-08-01 (codex) — T-VN-41 delete→put active precondition 복원

n150 isolated 제품 경로에서 POI를 soft-delete한 뒤 즉시 복원하자 DELETE는 성공했지만 다음 PUT이
`TARGET_PRECONDITION_FAILED` 412로 멈췄다. DELETE 응답의 target ID/ETag는 tombstone 처리된
historical row를 가리키는데, publisher가 이를 active target precondition으로 저장해 뒤따르는 PUT이
stale `If-Match`를 보낸 것이 원인이었다.

DELETE 완료 시 remote generation/status/sequence는 보존하되 active target ID/ETag는 `NULL`로
전이한다. 따라서 다음 PUT은 `If-None-Match: *`로 새 active target을 생성한다. HTTP 성공 뒤 local
completion 전에 event consumer가 먼저 commit하는 경계도 함께 닫았다. actual
`cache-target-event-v1` payload의 state/source_event_id/active target ETag를 strict 검증하고,
source event UUID·generation·operation·source fingerprint가 모두 일치하는 local command만 같은
transaction에서 causal success로 종결한다. deleted receipt는 active identity를 비우고, active
receipt는 payload target ID/ETag를 복원한다. consumer→command→head 락 순서를 고정했으며 늦게
도착한 동일 HTTP completion은 idempotent no-op이다. restore fence로 active epoch가 바뀐 뒤 도착한
구 epoch HTTP 성공/실패는 같은 UUID를 새 epoch에 재발행하지 않고 command를 terminal
`superseded`로 종결하며 batch를 halt해 bootstrap 재검증으로 돌아간다. event target material은
정수/bool coercion과 non-canonical ETag version을 거부한다. direct HTTP mutation DTO도 동일하게
tuple strict int, lowercase canonical target UUID, positive canonical-decimal ETag version을 강제한다.
event envelope 자체도 epoch/generation/sequence/order strict int와 lowercase canonical event/target UUID를
요구해 malformed tuple을 저장·ACK하지 않는다.

실제 PostGIS 회귀는 direct DELETE completion과 event-first crash 양쪽에서 epoch/generation/sequence
보존, active identity 제거, following PUT `expected_etag=NULL`, late HTTP completion 무해성, 구 epoch
성공/실패의 supersede와 head/consumer 비오염을 고정한다.
publisher/event consumer/sync worker PostGIS **39 passed**, transport unit **19 passed**와
Ruff·strict mypy가 통과했다.

## 2026-08-01 (codex) — T-VN-41 Map rebase provenance 정합화

Map PR #917의 최신 main rebase로 export/functional commit SHA가 바뀌었다. OpenAPI exact bytes
SHA-256 `4bca03b2f67a24a9e36b628561a6e598955a208420eb8e9f30e7a0c16a701066`과 contract
generation `3`은 그대로지만, CI checkout과 immutable provenance가 release ancestry를 가리키도록
export artifact를 `42c7dbc2dd67fa59d4128b1f1c304ebd78f95ed7`, functional owner를
`1f14bede3622615634bb3273fd6c6d2acd72fdae`, source golden을
`2aa4e4bb121995612f7df9396b1639a52496a145`로 재핀했다. CI는 실제 checkout으로 service
artifact→functional owner ancestry와 service/source vendored bytes를 함께 검증한다.

## 2026-08-01 (codex) — T-VN-41 blocked replay readiness 교착 종결

**Live 발견**: n150의 실제 admin UI에서 dead delivery replay와 reconciliation을 요청하면 Map은
`blocked + active running`을 노출했지만 PinVi ordinary bootstrap은 blocked marker만 보고 거부했다.
completion이 되어야 block이 제거되고, bootstrap이 돼야 completion을 보낼 수 있어 회복이 영구
교착했다.

**변경**: blocked와 running descriptor가 exact하게 결박된 경우만 request-bound snapshot을 채택한다.
completion과 remote ready 확인 뒤 local ready를 계속 닫은 채 consumer-only replay drain을 수행하고,
current-epoch pending expectation이 0이어야 최종 ready를 원자적으로 연다. completion 후
drain 전 crash은 local unready + same-epoch pending expectation으로 추론해 재시작에서 재개한다.
receipt가 retry backoff 중이거나 도중 DB apply가 실패하면 ready를 열지 않는다. 반면 receipt
local apply만 commit되고 ACK가 실패한 경우는 durable active claim으로 exact ACK를 우선
재전송하므로 local-applied readiness 의미를 유지한다.

**리뷰/검증**: 두 독립 적대적 리뷰가 crash window, epoch/state mismatch, pending marker
false-positive/negative, ACK/NACK 순서를 재검토해 잔여 P0–P2 0건으로 종료했다. 실제
PostGIS sync worker·initial cutover 28건과 Ruff·strict mypy·diff check가 통과했다.

## 2026-08-01 (codex) — T-VN-41 applied receipt 복구와 machine-readable 계약

**적대적 리뷰 발견**: expectation이 없는 remote-completed 복구가 같은 request의 exact applied inbox를
확인하지 않고 무조건 `pending` row를 만들었다. 이미 ACK된 duplicate event는 inbox에서 no-op이므로 해당
expectation이 영구 `pending`에 남을 수 있었다. Map OpenAPI도 restore count/request 상관관계를 설명문으로만
표현했고 recovery `operation_id`를 일반 문자열로 광고했다.

**변경**: 복구는 consumer→expectation→event 순서로 잠그고 같은 request 후보가 없으면 `pending`, 유일한
exact applied receipt면 event ID와 `received`를 복원한다. 복수·불일치·미적용 후보는 fail-close한다. local
apply가 ACK보다 먼저 commit되므로 immutable inbox `applied_at`이 received 정본이고 ACK는 기존 claim 복구가
담당한다. Map 계약은 restore pair를 object-level `oneOf`로 표현하고 operation ID를 UUID로 좁혔다.

**계약/검증**: 당시 Map functional `96ce969cea2560972d0f6125a4b56dcbd75ba7c2`, artifact
`7451df426ce50efb0c6d753a9353f9bd74a08f0a`, service SHA-256
`4bca03b2f67a24a9e36b628561a6e598955a208420eb8e9f30e7a0c16a701066`을 generation `3`으로 exact
pin한다. PinVi PostGIS initial-cutover 9건·event consumer 6건, contract/transport unit 20건과 Map
JSON Schema/router/export 회귀가 통과했다.
최신 main rebase 뒤 현행 provenance는 이 문서 상단의 재핀 항목이 정본이다.
Map DB는 fence receipt와 superseded reconciliation을 `(external_system, request_id)` composite FK로
결박해 cross-stream causal link도 raw SQL 단계에서 거부한다.

## 2026-08-01 (codex) — T-VN-41 remote-completed cutover expectation gate

**적대적 리뷰 발견**: initial cutover가 원격 completion 뒤 local ready commit을 복구할 때 consumer의
snapshot identity만 확인해, request-bound reconciliation expectation이 유실돼도 `ready=true`를 열 수 있었다.
`0047` migration은 새 테이블을 비운 채 생성하므로 이는 0045/0046 상태에서 실제로 가능한 upgrade 경로다.
그대로 열면 뒤따르는 terminal receipt를 exact request/snapshot에 결박할 정본이 없다.

**변경**: 복구 transaction은 consumer를 잠그고 canonical snapshot UUID와 source identity를 검증한 뒤 해당
request expectation을 잠근다. row가 없으면 snapshot owner 충돌을 확인하고 exact `pending` row를 먼저
재구성한다. 기존 row는 material을 exact 대조하고, `received`이면 FK로 결박된 applied inbox receipt까지
검증한다. 그 뒤에만 stream ETag, ready, cutover 완료 시각을 함께 commit한다. 불일치·invalidated 상태는
fail-close한다. 기존 정규화 테이블이 이미 필요한 정본을 가지므로 migration은 추가하지 않았다.

**검증**: expectation이 있는 crash replay, 0047 upgrade를 모사한 expectation 부재→재구성, received inbox
결박, mismatch fail-close를 실제 PostGIS에서 고정했다. initial-cutover integration 5건과 집중 unit 35건,
Ruff, 대상 파일 strict mypy를 통과했다.

## 2026-08-01 (codex) — T-VN-41 restore epoch delivery 경계 generation 3

**적대적 리뷰 발견**: Map restore fence가 epoch만 증가시키고 이전 epoch의
`pending/retry/leased/dead` delivery를 남겨 전역 claim·dead 판정을 오염시켰다. PinVi의 올바른 stale epoch
영구 NACK과 결합하면 새 epoch가 영구 차단될 수 있었다.

**계약 갱신**: 당시 Map functional owner `96ce969cea2560972d0f6125a4b56dcbd75ba7c2`, export artifact
`7451df426ce50efb0c6d753a9353f9bd74a08f0a`를 contract generation `3`으로 재핀했다. service OpenAPI exact
bytes의 SHA-256은 `4bca03b2f67a24a9e36b628561a6e598955a208420eb8e9f30e7a0c16a701066`다. generation
3은 restore fence가 이전 epoch의 미종결 delivery와 active reconciliation을 terminal `superseded`로
원자적으로 닫고 새 epoch만 claim·DLQ·replay·완료 판정에 노출하는 의미 계약이다. fence receipt는 영향
count와 대체한 reconciliation request ID를 영속화한다. 이 보장이 없는 producer에는 sync를 열지 않는다.
최신 main rebase 뒤 현행 provenance는 이 문서 상단의 재핀 항목이 정본이다.
service OpenAPI와 strict contract test는 해당 count가 `0`일 때 request ID `null`, `1`일 때 UUID인
상관 불변식을 machine-readable `oneOf`로 고정하고 recovery operation ID도 UUID로 제한한다.

PinVi strict recovery DTO에 Map wire의 nullable `snapshot_id`와 terminal `superseded`를 추가했다. begin은
snapshot 없음, seal은 snapshot 있음, completion은 요청한 snapshot과 exact 일치를 요구해 mock이 감췄던
실응답 `extra_forbidden`과 다른 snapshot receipt 수용을 함께 차단했다.

추가 재리뷰에서 seal/completion의 operation ID를 요청 request ID와 비교하지 않는 P2를 발견했다. 두 응답은
snapshot identity뿐 아니라 operation identity도 exact 대조하며, 다른 reconciliation receipt는 local 상태를
바꾸기 전에 계약 오류로 거부한다.

## 2026-08-01 (codex) — T-VN-41 request-bound reconciliation expectation 분리

**실환경 발견**: n150에서 만료 lease 50건 중 target event 49건은 회수·ACK됐지만 마지막
`cache_target.reconciled`가 dead-letter 됐다. completion 시 채택한 request-bound snapshot ID와 ordinary
startup이 새로 만든 generic snapshot ID는 root/count가 같아도 서로 달랐고, 단일 consumer snapshot
컬럼을 terminal receipt 기대값으로 재사용한 것이 원인이었다.

**변경**: Map receipt의 `request_id`까지 exact contract로 받는다. `20260801_0047`에서
`app.ktm_cache_target_reconciliation_expectations`를 추가해 request/snapshot/epoch/count/root/high-watermark를
generic snapshot과 분리해 고정한다. receipt는 pending expectation을 잠가 exact identity를 검증한 뒤 같은
inbox transaction에서 received로 종결한다. restore epoch 변경은 남은 pending expectation을 invalidated로
닫는다.

Map functional owner `c999a82c0e889806613e1af0e251337873e41fcc`, export artifact
`e315bfc4dcc58e466b11f93b3991d91e7b446cdf`의 service OpenAPI exact bytes를
SHA-256 `af1f15d68b7c503e7fadfbf0bd4dd8903e0fb6b7d7738479d6b0a75568b3ffab`, contract generation
`2`로 재핀했다. generation 2는 required receipt `request_id`와 recovery operation의 nullable
request-bound `snapshot_id`를 포함한다.

**검증**: 최신 generic snapshot이 바뀐 뒤에도 expectation이 유지되는 bootstrap 회귀, 실제 Map wire
receipt→target 연속 ACK, lease 만료 뒤 같은 event 새 claim의 0회 추가 cache generation을 포함한 PostGIS
23건과 Ruff/strict mypy를 통과했다. 별도 migration 회귀는 `0045→0046` actual/legacy Merkle backfill,
invalid NULL의 원자적 upgrade 거부, `0046→0045→0046` nullable/CHECK 복원을 실제 PostGIS에서 고정한다.

## 2026-08-01 (codex) — T-VN-41 n150 stream receipt 계약/health 보정

**작업**: n150 crash/reclaim에서 마지막 50-event lease가 만료돼도 재처리되지 않는 현상을 producer
DB row와 consumer wire validation까지 추적했다.

**원인**: Map ADR-081/OpenAPI는 `cache_target.reconciled`의
`source_payload_fingerprint`를 fixed snapshot Merkle root로 필수화했지만 PinVi가 이를 nullable target
tuple로 잘못 모델링했다. Pydantic `ValidationError`는 consumer loop의 transport 예외 범위 밖이라 task만
조용히 종료됐고 DB readiness는 `matched/ready`로 남았다.

**변경**:

- stream receipt에서도 source fingerprint lowercase SHA-256을 필수로 검증하고 inbox에 그대로 저장한다.
- 실제 Map wire의 `snapshot_id/expected_merkle_root/actual_merkle_root/status/version`만 허용하고
  snapshot Merkle/source fingerprint exact equality를 확인한다. count/high-watermark는 이미 채택한
  request-bound snapshot 값을 유지한다.
- `20260801_0046` migration이 기존 valid payload Merkle를 backfill한 뒤 column `NOT NULL`과 32-byte
  scope CHECK를 강제한다. downgrade는 구 계약의 nullable/null receipt를 명시적으로 복원한다.
- 예상하지 못한 consumer 예외는 로그를 남기고 durable `ready=false/reconcile_status=blocked`로
  전환해 health false-green을 차단한다.
- execplan의 잘못된 nullable wire 설명을 Map ADR-081과 일치시켰다.

**검증**: 관련 PostGIS 22건, Ruff, strict mypy 통과. fresh DB에서 구 null stream receipt를 넣고
`0045 → 0046 → 0045 → 0046` 왕복해 Merkle backfill, nullable 전환, Alembic head를 확인했다.

## 2026-08-01 (codex) — T-VN-41 n150 image command packaging 보정

**작업**: n150 exact candidate image에서 정식 initial-cutover console command가 source package를
찾지 못하는 배포 패키징 결함을 재현하고 수정했다.

**변경**: Docker dependency cache layer는 유지하되 `app` source copy 뒤 project를 `--no-deps` editable
install로 다시 등록한다. 이로써 `pinvi-cache-target-initial-cutover`가 작업 디렉터리의 암묵적 import
path에 의존하지 않는다. Dockerfile 순서를 고정하는 회귀 테스트를 추가했다.

**검증**: unit/Ruff 이후 exact production image를 다시 빌드하고 image console command `--help`와 n150
initial cutover를 실행한다. ordinary API에는 recovery/restore token을 주입하지 않는 경계를 유지한다.

## 2026-07-31 (codex) — T-VN-41-P final service contract/recovery 체크포인트

**작업**: Map producer의 최종 service OpenAPI를 exact bytes로 고정하고 active reconciliation의
request-bound snapshot부터 completion과 ready 확인까지 startup 복구를 닫았다.

**변경**:

- Map export commit `b54ea8aa450800e1ad5db1a71d14310a24cceb5b`의 `openapi.service.json`을
  SHA-256 `11138dd42c6454d7dcb2e86e50a2286cd9bccc5471e9d4cbe2e60dfda62e402a`로 vendor하고
  CI에서 producer bytes와 직접 비교한다. enable 설정은 이 SHA, functional artifact owner
  `686a9b05beed384a8a9b202a515790c7770dd834`, generation `1`만 허용하며 owner revision을 export
  commit이나 배포 이미지 SHA와 비교하지 않는다.
- stream control descriptor가 있으면 request ID에 묶인 snapshot을 cursor 끝까지 읽고 고정 header와
  count/Merkle/high-watermark를 검증한다. local snapshot을 atomic commit한 뒤 deterministic completion을
  보내고 Map의 `ready`와 descriptor 제거를 다시 확인해야 local readiness를 연다.
- batch 중간 semantic poison은 전체 transaction rollback 뒤 성공 prefix만 재적용·commit·ACK하고 첫
  미ACK event를 permanent NACK한다. `dead_letter_requires_prefix_ack`는 local consumer도 blocked로
  fail-close한다.
- 최초 Map 0건·PinVi N건의 bootstrap 교착을 제거했다. `0045` DB trigger/advisory writer fence와 durable
  cutover/request/source identity를 추가하고, 전용 runner가 recovery begin(preparing) → PUT-only ordered
  drain → 별도 reconciliation ETag seal(running) → request-bound snapshot/completion 순서를 실행한다.
  ordinary readiness gate와 default-off는 그대로 유지하고 recovery token은 전용 runner에만 주입한다.
- 원격 completion 성공 뒤 마지막 local `ready` commit 전에 종료돼도 durable request/epoch/snapshot
  count·Merkle·matched 상태를 재검증해 같은 cutover를 안전하게 완료한다.

**검증**: cache-target 전체 61건, 전체 unit 778건, 전체 PostGIS integration 431건(환경 의존 3건 skip),
Ruff, strict mypy(205개 source), Prettier가 통과했다. fresh DB의 `0045 head → 0044 → 0045 head` 왕복에서
컬럼과 writer-fence trigger의 생성·제거·재생성을 확인했고 package command `--help`와 default-off도
확인했다. Map export commit blob과 vendored service artifact의 byte equality 및 SHA-256도 다시 확인했다.

**다음**: paired PR CI를 확인한다. n150 isolated proof는 별도 승인된 후속 단계로 남기며 sync 기본값은
계속 off다.

## 2026-07-31 (codex) — T-VN-41-P cache observer/health 체크포인트

**작업**: DB cache generation을 각 API process가 독립 관찰해 local feature cache를 비우고 paired
worker 상태를 비밀 없이 health에 노출했다.

**변경**:

- Trip feature cache read 전에 `(active_restore_epoch, feature_cache_generation)`을 읽는다. 각 process
  observer는 자기 마지막 관측값과 달라질 때만 전체 cache를 clear한다.
- `/health/cache-target-sync`는 enable/ready/disabled reason, epoch, local/remote ACK cursor,
  아직 어느 claim에서도 ACK되지 않은 applied gap, pending/DLQ command, snapshot count/root와
  reconcile/error code만 반환한다. token/host/problem detail은 반환하지 않는다.
- network default-off, uninitialized/mismatched/blocked consumer와 command DLQ를 서로 다른 reason으로
  표시한다.
- Map의 `cache_target.reconciled` correction에 맞춰 event envelope을 target/stream scope union으로
  바꿨다. stream receipt는 nullable target tuple과 partial unique index를 사용하고 fixed snapshot
  checksum/high-watermark만 적용하며 POI head/cache generation을 바꾸지 않는다.

**검증**: cache-target 집중 33건, 전체 unit 772건, 전체 PostGIS integration 423건 통과(환경 의존
3건 skip). 0044 빈 스키마 `upgrade → downgrade → upgrade head` 왕복도 통과했다. Ruff format/check,
Prettier, strict mypy(202개 source) 통과.

**다음**: 전체 local gate 뒤 final Map OpenAPI fixture/SHA와 source revision을 pin한다.

## 2026-07-31 (codex) — T-VN-41-P bootstrap/worker orchestration 체크포인트

**작업**: startup fixed snapshot bootstrap과 command/consumer background loop를 FastAPI lifespan에
연결했다.

**변경**:

- enable startup은 role-bound consumer로 stream control과 snapshot을 transaction 밖에서 읽고,
  principal-bound consumer ID, active/unblocked stream, 동일 epoch, remote item/local desired Merkle를
  확인한다. 하나라도 다르면 startup을 실패시킨다.
- epoch가 바뀌면 old local/applied cursor, snapshot marker와 head remote tuple을 재사용하지 않고
  cache generation을 증가시킨 뒤 새 snapshot을 atomic 채택한다.
- consumer는 restart durable ACK를 새 claim보다 우선 전송한다. 새 claim은 local commit 후 ACK하고,
  invariant 오류는 permanent NACK+block, DB transient는 transient NACK한다.
- lifespan은 command/consumer task를 각각 하나만 만들고 shutdown 시 cancel 후 5초 bounded drain,
  HTTP client close를 수행한다. default-off면 client/task/network를 만들지 않는다.

**검증**: Ruff, strict mypy와 role transport/NACK, epoch bootstrap, crash/reclaim/gap/checksum,
command classification을 묶은 focused **16 passed**.

**다음**: final Map OpenAPI fixture/SHA pin, cache generation multi-worker 관찰과 전체 gate/n150 proof.

## 2026-07-31 (codex) — T-VN-41-P desired command publisher 체크포인트

**작업**: command outbox를 short DB lease 뒤 network 밖에서 보내고 별도 CAS transaction으로
성공/retry/DLQ/halt를 기록하는 publisher core를 구현했다.

**변경**:

- consumer snapshot이 `matched+ready`이고 active epoch가 있을 때만 target별 가장 이른 nonterminal
  generation을 `FOR UPDATE SKIP LOCKED`로 lease한다. 앞 generation의 pending/leased/DLQ는 뒤를 막는다.
- attempt는 network 전에 durable하게 증가하며 lease expiry 뒤 reclaim된다. timeout과
  `408|425|429|5xx`만 bounded deterministic jitter/Retry-After로 재시도하고 budget 소진 시 DLQ다.
- `401|403`과 generation/epoch 계열 409는 command DLQ와 consumer global halt, `412`는 reconcile
  mismatch, validation/idempotency conflict는 DLQ이며 blind retry하지 않는다.
- 성공 response/ETag와 Map target tuple은 command receipt와 head에 같은 transaction으로 기록한다.

**검증**: Ruff, strict mypy와 실제 PostGIS short-lease/transient/auth-halt/412/422/409 integration
**5 passed**.

**다음**: startup snapshot bootstrap과 command/claim/ACK-NACK lifespan loop를 연결한다.

## 2026-07-31 (codex) — T-VN-41-P role-bound transport/ACK 복구 체크포인트

**작업**: command/consumer principal을 생성 시 고정하는 direct Map HTTP transport와 restart 뒤
durable claim receipt에서 ACK body를 복원하는 경계를 구현했다.

**변경**:

- PUT은 create `If-None-Match: *`, update는 raw strong `If-Match`, DELETE는 strong `If-Match`만
  허용한다. UUID idempotency key와 역할 token 외의 인증 header는 보내지 않는다.
- canonical source 정수는 float를 만들지 않고 고정 6/3자리 decimal string wire body로 변환한다.
  response의 target identity, epoch/generation/source fingerprint와 ETag header/body가 모두 요청과
  일치해야 성공으로 받아들인다.
- 401/403과 non-idempotency 409는 global halt, idempotency 409와 422/428은 DLQ, 412는 reconcile,
  408/425/429/5xx는 retry로 분류한다.
- local commit 후 ACK 전에 재시작하면 active lease의 durable item 순서와 payload fingerprint를 inbox와
  다시 대조해 exact applied list를 복원한다. ACK 성공 뒤에만 remote cursor와 claim/item을 완료한다.

**검증**: transport unit **10 passed**, ACK restart를 포함한 실제 PostGIS consumer **5 passed**,
Ruff와 strict mypy 통과.

**다음**: command short lease/retry/DLQ publisher와 claim/apply/ACK-NACK loop를 연결한다.

## 2026-07-31 (codex) — T-VN-41-P default-off principal gate 체크포인트

**작업**: cache target network worker를 기본 비활성화하고 역할별 credential/paired revision이
완전할 때만 설정 단계에서 활성화를 허용하도록 fail-closed gate를 추가했다.

**변경**:

- command/consumer/restore/recovery token은 각각 32자 이상, whitespace 없음, 상호 불일치이며 기존
  shared service/admin/ops token과도 같을 수 없다. 어떤 fallback도 없다.
- ordinary API compose에는 command/consumer만 전달하고 restore-fence/recovery token은 의도적으로
  전달하지 않는다.
- enable에는 command/consumer token과 exact OpenAPI SHA-256, full Map source revision, 양수 contract
  generation을 모두 요구한다. 빈 pin으로 worker를 켤 수 없다.

**검증**: Ruff, strict mypy와 기존 ops 설정 회귀를 포함한 unit **44 passed**.

**다음**: role-bound HTTP transport와 command/consumer worker를 연결한다.

## 2026-07-31 (codex) — T-VN-41-P commit-before-ACK inbox 체크포인트

**작업**: Map claim을 strict하게 검증한 뒤 event inbox, target tuple, cache generation과 local
checkpoint를 한 transaction에 commit하고 원격 ACK body를 그 이후에만 만드는 경계를 구현했다.

**변경**:

- Map-produced `payload_fingerprint`를 재계산하지 않는 lowercase SHA-256 opaque receipt로 event와
  reclaim item 양쪽에 보존하고, `(external_system, restore_epoch, relay_order)`도 유일하게 고정했다.
- 같은 `event_id`의 immutable material이 다르면 전체 claim을 거부한다. 같은 event의 새 claim/lease
  재전달은 inbox side effect와 cache generation을 반복하지 않고 새 delivery receipt만 남긴다.
- claim 내부와 직전 local prefix 다음의 `relay_order` gap, active epoch와 다른 event를 전부 rollback한다.
- fixed snapshot의 선언 count/root, 전달 item Merkle, PinVi active+tombstone head Merkle를 함께 비교하고
  불일치 시 `ready=false`, `reconcile_status=mismatched`를 durable하게 보존한다.

**검증**: Ruff, strict mypy와 실제 PostGIS 통합 **4 passed**. local commit 뒤 ACK 전 crash,
duplicate reclaim, claim gap, stale epoch, snapshot checksum mismatch를 검증했다.

**다음**: principal별 strict service transport, command lease/retry/DLQ publisher와 remote ACK/NACK
worker를 연결한다.

## 2026-07-31 (codex) — T-VN-41-P source generation/outbox 체크포인트

**작업**: Map shared `cache-target-source-v1` byte 계약을 pin하고 모든 PinVi POI writer를
transaction-coupled generation/outbox로 연결했다.

**변경**:

- 당시 Map `5222536e55720103514852a0bb139fd2b4d488da`의 2,958-byte golden fixture를 exact vendor했고,
  최신 main rebase 뒤 현행 source pin은 이 문서 상단의 재핀 항목이 정본이다.
  SHA-256 `4408ea19ab4853e91ff2c3e2d62920369f01f35e5b262955ab354909702b94a5`로 고정했다.
- PinVi 독립 Python serializer/Merkle v1과 SQL serializer를 구현했다. source decimal은 scale 없는
  `numeric`으로 보존하고 serializer에서만 `ROUND_HALF_EVEN`을 적용한다.
- POI AFTER trigger는 canonical fingerprint가 바뀔 때만 source generation을 증가시키고 같은
  transaction에 PUT/DELETE command를 만든다. unrelated update는 no-op이고 hard-delete tombstone은
  보존된다.
- 기존 active coordinate POI를 generation 1 + PUT으로 backfill하고 5개 direct constructor
  inventory를 architecture gate로 고정했다. CodeGraph의 78-symbol 영향 범위는 DB trigger가 포괄한다.

**검증**: shared source/Merkle vector + writer inventory + 실제 PostGIS trigger integration
**14 passed**. 별도 fresh PostGIS에서 exact half-even golden fingerprint를 backfill한 뒤
`0041→0042→0041→0042`를 왕복했고 command는 1건으로 유지됐다. `0042→0041`에서 trigger/function
0, `0041→0040`에서 table/column/trigger/function/index가 모두 0임을 catalog로 확인한 뒤 최종
`20260731_0042 (head)`로 복귀했다.

**다음**: Map service OpenAPI/event fixture를 pin하고 strict transport + command lease/retry/DLQ를
구현한다.

## 2026-07-31 (codex) — T-VN-41-P durable schema 체크포인트

**작업**: paired 계약의 DB 경계를 실제 PostGIS migration과 ORM으로 구현했다.

**변경**:

- `trip_day_pois.feature_snapshot`의 nested/top-level 좌표를 generated `numeric` column으로
  정규화하고 부분 좌표, 상충하는 두 형태, 비숫자와 대한민국 경계 밖 값을 fail-hard한다.
- POI desired/tombstone head, command outbox, immutable event inbox, local apply와 remote ACK를
  분리한 consumer checkpoint, reclaim별 claim/item receipt 여섯 테이블을 추가했다.
- 일자 cascade hard-delete 뒤에도 delete command와 tombstone이 남도록 head의 POI 식별자는
  논리 참조로 두고 물리 FK를 만들지 않았다.
- generation을 포함한 target tuple 유일성, 만료 lease 회수 index, opaque snapshot ID와
  reconciliation/cache generation 기본 차단 상태를 DB constraint로 고정했다.

**검증**: Ruff와 strict mypy 통과, 실제 PostGIS integration 6개 통과, fresh DB의
`upgrade head → downgrade 20260721_0040 → upgrade head` 왕복 후 head
`20260731_0041`을 확인했다.

**다음**: Map 공유 `cache-target-source-v1` golden fixture SHA를 vendor하고 독립 serializer,
source generation trigger/backfill과 78-symbol writer inventory gate를 구현한다.

## 2026-07-31 (codex) — T-VN-41-P generation/outbox paired 계획 확정

**작업**: Map ADR-081과 호환되는 PinVi cache target producer/consumer의 ADR-058과 실행 계획을
docs-first로 확정했다.

**변경**:

- exact service path와 `event_type` 네 값, global relay prefix ACK, restore fence와
  active+tombstone Merkle v1을 PinVi 통합 계약에 반영했다.
- `TripDayPoi` 78-symbol write graph를 DB projection trigger와 inventory test로 fail-hard하는 구현 순서를
  고정했다.
- command outbox retry/DLQ/replay/idempotency, local apply 후 ACK 전 crash, epoch 전환 시 old
  inbox/checkpoint/cache 격리, principal 4종 분리와 default-off gate를 완료 조건으로 박았다.

**결정**: PinVi 사용자 write에서 Map HTTP를 호출하지 않는다. command는 PinVi DB outbox에서 보내고
Map 결과는 ServiceToken pull stream으로 소비한다. admin 인증·callback push·direct Map DB 접근은 없다.

**발견**: 기존 `FeatureCache`는 process-local이고 여러 POI writer가 user POI service를 우회하므로 한
함수 hook이나 한 worker의 `clear()`만으로는 paired consumer correctness를 보장할 수 없다.

**다음**: draft paired PR을 열고 pinned Map OpenAPI/golden fixture부터 증분 구현한다.

## 2026-07-31 06:27 (codex agent B) — C6c/T-VN 완료 추적 정리

**작업**: 완료된 T-VN-20/#394, T-VN-03-P/#392, T-ADM-C6c를 열린 백로그에서
완료 아카이브로 이관했다.

**변경**:

- `docs/tasks.md`에서 세 완료 항목과 만료된 Codex 선점을 제거했다.
- `docs/tasks-done.md`에 PR merge commit, 로컬/CI gate, n150 production exact-pair
  principal 경계 증거를 task별로 기록했다.
- `docs/resume.md` 상단에 현재 상태와 다음 열린 작업을 갱신했다.

**결정**: 코드 merge만으로 닫지 않았던 T-VN-03-P/C6c는 n150에서 PinVi-origin
관측 read `ops:read` **200** / token 없음 **401**, 전체 principal 경계 **14/14**를
확인한 시점을 운영 완료로 삼는다. T-VN-20은 PR #395의 merge·green CI와 후속 public
key lifecycle 검증을 완료 증거로 사용한다.

**발견**: issue #394는 2026-07-20, issue #392는 2026-07-27에 이미 닫혔지만
`docs/tasks.md`의 열린 항목과 선점 표기가 동기화되지 않았다.

**다음**: 문서 전용 PR을 CI green으로 병합한 뒤 T-VN-SEC-03을 독립 작업으로 진행한다.

## 2026-07-30 (codex) — T-VN-16C weather 다중 날짜 단일 호출 소비

- PinVi PR #421.
- Map PR #902의 sparse `targets[{target_at, feature_ids}]`와 target-local
  `cards[]`/`card_key` 계약으로 전환했다. 날짜별 worker fanout을 제거하고 한 Trip view를
  weather POST 한 번으로 조립한다.
- client는 target 366개·target당 ID 200개·전체 pair 2,000개·
  `pair + 5 × unique feature` planning work 2,500·ID 256자 상한을 preflight한다.
  `known_at`, target 순서·시각·1일 horizon, item ID·순서, card의 정확한 참조 집합과 metric을
  strict decode하며 부분 성공은 노출하지 않는다.
- 10초 view budget과 부모 cancellation은 유지했다. transport·timeout·입력·계약 실패는
  미결 weather 전체를 `unavailable`로 두고, 31일 cap과 `not_requested` 상태는
  Python/Zod/Web에서 제거했다.
- 적대 리뷰에서 같은 card metric을 feature마다 반복 직렬화하는 응답 증폭, DST 전환일의
  `ZoneInfo` 다음 날 offset 비교 오류, 40일차 날씨 component 자체가 없어도 통과하는
  Live false-green을 확인했다. 일자별 `weather_cards` + `found(card_key)`로 정규화하고
  참조 집합 검증, 고정 offset horizon 회귀, 날씨 영역 가시성·내용 assertion을 추가했다.
- 재리뷰에서 `dict.setdefault` 인수 선평가로 metric 변환 자체는 반복되는 문제,
  producer OpenAPI보다 좁은 `card_key` 길이, 공유 화면의 weather props 미배선, 40일차
  API 상태와 UI arm의 느슨한 OR assertion을 추가로 찾았다. 명시적 membership guard와
  호출 횟수 회귀, 길이 제약 제거, 공유 화면 found card E2E, API card metric 기반 arm
  assertion으로 닫았으며 두 리뷰어의 최종 재검토는 P0~P3 0건이다.
- Map OpenAPI 전체 파일을 main `94ace1a9a27d204fabb9645d1ffd43c47ea60079`,
  SHA-256 `0a7cabb3c10fedc55ff306fb3c0d856122108fe74da63877a02c8c8092209990`으로
  교체하고 path→request/response→target/card/item/metric 계약을 고정했다.
- n150 `ktm-tvn45-db`의 migration head `0069_weather_series_catalog`와 실데이터 fixture를
  재확인해 clone·checkpoint·downgrade 없이 재사용했다. 40일·45 POI 파괴적 Live UI는
  한 직접 Trip read당 weather POST 1회, 다섯 parent 상태, weather found/no_data,
  weather-only 503→복구, 단건 weather 0회와 활성 Trip 잔존 0건을 확인해
  리뷰 전 **1 passed (26.5s)**, 리뷰 수정 head 최종 **1 passed (11.9s)**다. 최종 실행은
  40일차 API resolution·card metric과 UI summary/no-data arm이 일치함도 확인했다.
- Live는 실패한 지점부터 재개했다. 첫 실패는 fixture 이름에 좌표까지 포함한 실행값,
  두 번째는 40일 fixture 생성이 격리 API의 분당 60회 제한을 소진해 마지막 cleanup만
  429가 난 문제였다. 해당 prefix 한 건만 soft-delete하고 격리 API rate limit을 끈 뒤
  Playwright 단계만 재실행했다.
- 공유 mocked E2E 첫 재실행은 병렬 리뷰어의 exact-head build가 같은 worktree `.next`를
  갱신한 뒤 기존 Web process가 이전 manifest를 들고 있어 static chunk hash가 어긋났다.
  코드나 DB를 반복하지 않고 현재 build에 Web process만 다시 맞춘 뒤 실패 spec만
  **1 passed (2.7s)**로 통과했다.

## 2026-07-30 (codex) — T-VN-16B weather batch 소비 cutover

- Map T-VN-16A의 `POST /v1/features/weather/batch`를 strict transport로 소비한다.
  요청 ID dedupe·200개 chunk, aware `target_at/known_at`, 정확한 1일 horizon,
  응답 순서/ID와 `found|no_data|retired`, metric optional field 타입을 fail-closed한다.
- 날씨를 POI 영구 속성으로 두지 않고 `TripViewDay.weather_by_feature_id`에 둔다. 같은
  feature도 여행 날짜가 다르면 별도 snapshot이며, 같은 날짜의 중복 POI는 한 번만 조회한다.
  한국 시각 자정을 target으로 보내 해당 날짜 timeline을 받고 view 전체는 한 `known_at`을 쓴다.
- Web `TripWeatherSummary`의 effect 기반 단건 호출을 제거했다. 서버가 준
  `found|no_data|retired|suppressed|missing|unavailable|not_requested` union만 렌더하고
  원천 lifecycle·서비스 장애·조회 상한을 별도 한국어 안내로 표시한다. 상세/공유 API가 같은
  server-side batch 경계를 사용한다.
- 적대 리뷰 2인이 무제한 날짜 fanout, 날짜 경계 500, 거대 JSON 정수 overflow, UTC 날짜
  오분류, lifecycle 의미 소실, global locator false-green, 부모 취소 뒤 orphan worker를
  확인했다. 고유 날짜 31개·worker 4개·전체 10초 상한, `not_requested`, KST effective 시각,
  feature-scoped locator, cancel/gather와 각각의 회귀를 반영했다.
- Map OpenAPI 전체 파일을 main `6650aa71dbe2d6f940789f91e562ac3eec4702a6`,
  SHA-256 `87780f6642e7eb258c88ba62aa0d81fcd046b24917b21b1d03e22be14819436d`로
  갱신하고 path→request/response→union arm→metric field 계약을 고정했다.
- n150 최종 gate: API unit **734 passed, 1 skipped**, Ruff **303 files**, strict mypy
  **196 files**, Web **100**, schemas **8**, domain **71**, 전체 workspace lint/typecheck·
  production build. 사전 전체 integration **397 passed, 3 skipped** 뒤 리뷰 수정 표적
  trip-view integration **25**, Web weather UI **7**, 격리 mocked Playwright **1**도 통과했다.
  첫 mocked 실행은 다른 branch의 기존 12805 서버를 재사용해 과거 `is_broken` 계약으로
  실패했다. 해당 서버를 중단하지 않고 bridge network Docker runner로 실패 지점만 재실행해
  통과했다.
- 보존 `ktm-tvn45-db`는 head가 맞고 weather 실데이터 범위도 확인돼 그대로 재사용한다.
  새 clone/checkpoint/dump와 Alembic downgrade는 만들지 않았다. 리뷰 수정분의 파괴적 Live는
  실제 여섯 parent 상태, weather found/no_data/retired, weather-only 503→복구, 단건 weather
  0회를 UI에서 확인해 **1 passed (8.1s)**이며 활성 Trip 잔존은 0건이다.
- Live 재실행은 실패 체크포인트부터 복구했다. host 격리 API가 container 전용
  `PROMETHEUS_MULTIPROC_DIR`을 상속해 모든 요청을 500으로 만든 문제는 단일 worker에서 해당 env를
  해제했고, 예약 이메일 도메인의 422는 정식 `EmailStr` 통과 계정으로 교체했다. 이후 API CORS와
  direct login 200을 선행 확인하고 UI 단계만 재실행했다.

## 2026-07-30 (codex) — T-VN-11-P typed consumer·revision cache·Live 완료

- kor-travel-map 다섯 상태 batch를 frozen `trip_card`와 PostgreSQL `bigint` revision으로
  엄격히 decode한다. 미지 arm, 요청 순서/ID 불일치, 잘못된 card, 중복 JSON member,
  유한하지 않은 수와 범위 밖 revision은 fail-closed한다.
- `PINVI_KOR_TRAVEL_MAP_BATCH_CHUNK_SIZE`는 `1..200`만 허용한다. cache는 LRU 제한,
  refresh generation, monotonic revision fence를 함께 저장해 병렬 요청의 늦은 응답과
  terminal/missing rollback을 막는다. 전송 실패만 stale snapshot을 `unverified`로 보여준다.
- `FeatureTripCard.as_snapshot()`은 공용 `tripMapPoints`가 읽는 canonical
  `coord: {lon, lat}`를 방출한다. Web·Map·Mobile 상태 문구는 한 domain resolver로 통합했다.
- 독립 적대 리뷰에서 flat 좌표로 인한 복원 마커 소실, out-of-order cache rollback,
  chunk 상한과 trips API 문서 drift를 찾아 모두 회귀와 함께 수정했다.
- 최종 재리뷰는 Map 공개 가시성 변화가 base revision을 올리지 않아도 되는데 negative
  fence가 같은 revision의 authoritative `found`를 영구 차단하는 문제를 재현했다. 최신 refresh
  generation은 동일 revision과 missing 뒤 낮은 revision 재생성을 허용하고, 이전 generation과
  무순서 write만 fence로 막도록 고정했다.
- 생산자 재리뷰에서는 DB `OperationalError`가 계약된 503 대신 generic 500으로 새고,
  200개 planner-default perf target이 3,200행 seed에서 실제 Seq Scan을 고르는 점도 확인했다.
  Map이 `FEATURE_BATCH_UNAVAILABLE` 503과 1.56% selectivity PK-index gate로 보강한 새 OpenAPI를
  다시 vendor했다.
- n150 재사용 `ktm-tvn45-db`의 실데이터로 다섯 원천 상태와 강제 503·회복을 검증했다.
  첫 재실행은 접근성 snapshot의 합쳐진 문구를 한 DOM element로 오인한 locator만 실패했다.
  실제 sibling 경계인 `1일 표시`와 `장소 4곳`으로 나눠 실패 지점부터 재실행해 **1 passed**다.
  fixture는 원복하고 soft-delete 여행·격리 서비스·listener를 정리했다.
- Map OpenAPI snapshot은 main commit `a738cd5529e5a301d3176cffddad2d3824f23d48`,
  SHA-256 `84a23c59032e96d9aafb5ca13ddd4a285c7312457b5121f25618c5f1cae77924`에
  고정했다. 저장소별 PR을 호환 쌍으로 취급해 Map → PinVi 순서로 머지한다.

## 2026-07-29 (claude) — T-VN-H29: 통합검색에서 map-import POI 좌표가 null이던 버그 수정

**결론**: kor-travel-map curated import로 들어온 POI가 `GET /search`에서만 좌표 null이던 실제
버그를 고쳤다. 발견 경위는 T-VN-H07D 적대 리뷰(소비자 전수 감사)다.

- **근인**: `api/v1/search.py::_snapshot_coord`가 중첩 `feature_snapshot["coord"]`만 읽었다.
  그런데 Map 생성부(`CuratedFeatureDetailFeatureSnapshotView`)는 `extra="forbid"`이고 `coord`
  property가 **아예 없어**(T-VN-H07D에서 typed view로 고정) 좌표는 **top-level `lon`/`lat`**에
  온다 → 이 read는 **구조적으로 항상 None**이었다.
- **비대칭이 힌트였다**: 같은 payload를 `services/admin_pois.py::extract_feature_coord`와
  `services/kasi.py::extract_feature_coordinates`는 정상 해석하고 있었다. 즉 admin/일출입 화면은
  좌표가 보이는데 통합검색만 null이었다.
- **수정**: 다섯 번째 추출기를 만들지 않고 정본 `extract_feature_coord`에 위임한다. top-level +
  `coord`/`coordinate`/`location`/`geometry` 중첩, `lon`/`lng`/`longitude`/`x` 별칭, 숫자 강제
  변환까지 처리하므로 기존 동작의 **상위집합**이다.
- **회귀 위험 검증(적대 리뷰 2명)**: PinVi가 쓰는 비-map snapshot(kakao/naver/수동)은 전부 중첩
  `coord`로 저장되고 top-level `x`/`y`/`geometry`/`location` payload는 저장소에 0건이다. 응답 계약도
  기존에 `_coord`/`_float`가 이미 강제 변환·부분좌표 None 처리를 하고 있어 변화 없다. 같은
  `TripDayPoi.feature_snapshot` 컬럼에 `api/v1/admin/trips.py`가 이미 같은 추출기를 쓰고 있어
  오히려 표면 간 해석이 일치하게 됐다.
- **회귀 테스트**: 실제 Map payload key 집합, 중첩 `coord` 호환, required-but-nullable(`lon`/`lat`
  null) payload, 0.0 좌표 보존, 부분/부재 좌표, 그리고 결과 dict→`PlaceSearchResult.coord` 배선.
- 계약 게이트와 통합 문서에 남아 있던 "알려진 열화" 서술을 해소 기록으로 정정했다.

## 2026-07-29 (codex) — curated detail snapshot canonical 경로 전환

- **작업**: `KorTravelMapAdminClient.get_curated_detail_snapshot()`이 OpenAPI에 없는 hidden
  alias(`/v1/admin/curated-features/{id}/detail-snapshot`) 대신 문서화된 canonical
  `/v1/admin/features/curated/{id}/detail-snapshot`을 호출하도록 전환했다.
- **계약**: transport 단위 테스트가 exact canonical path, AdminBFF proxy secret + actor,
  별도 service token을 함께 고정한다. ADR-049는 2026-07-29 보정으로 canonical 경로와
  운영 AdminBFF/local-dev opt-out 경계를 정본화했고, active API·통합 문서도 정렬했다.
- **적대 리뷰**: hidden alias를 여전히 정본으로 둔 ADR·contract 주석·vendor 스크립트와
  service-token-only false-green을 지적한 P2 3건을 모두 반영했다.
- **검증**: n150에서 관련 unit/contract **123 passed, 1 skipped**, strict mypy 통과,
  Ruff check/format 통과. kor-travel-map Claude PR 사후 감사 issue #881의 소비자 선행 수정이다.
- **다음**: PinVi PR을 CI green 후 머지하고, kor-travel-map에서 hidden alias와 alias 전용
  회귀를 제거한다.

## 2026-07-28 (claude) — T-VN-SEC-02 next 15.5.22 보안 패치 (Next 16 major 아님)

- **작업**: `apps/web`의 `next`를 15.5.18→15.5.22(`^15.5.21` floor)로 올려 request-path web CVE 8건을
  제거했다: App Router Server Actions DoS·custom server SSRF·cache confusion(2건)·Edge unbounded payload·
  rewrite SSRF·Image SVG DoS·Server Function endpoint 노출. 8건 모두 advisory fixed range `<15.5.21`이라
  in-range 15.x 패치로 해결된다.
- **SEC-01 전제 정정(중요)**: SEC-01에서 "next high는 Next 16 major 필요"라고 적었는데, 이는 npm audit가
  여러 advisory를 합쳐 보여준 union range(`9.3.4-canary.0 - 16.3.0-preview.7`)를 오독한 것이다. 개별
  advisory를 확인하니 전부 `<15.5.21` fixed였다. 실제로 Next 16 stable(16.2.12)조차 union range 안이라
  더 나빴을 것이고, major 마이그레이션은 불필요·부적절했다. next-intl/`next lint`/async params 변경도 불필요.
- **검증**: next typecheck·lint(무경고)·build(Compiled 14.5s, 57 static pages)·vitest(97) 통과. lock diff는
  `next`+`@next/*`(swc 바이너리/env/eslint-plugin) subtree 한정(48/48 lines).
- **잔여 정직 표기**: npm audit는 여전히 `next high`로 센다(총 7 high 불변). 그러나 이는 next가 **직접**
  취약한 게 아니라(`via=[postcss,sharp]`, direct advisory 0), next가 **exact-pin**한 build-time
  postcss@8.4.31 + **미사용** optional sharp@0.34.5(앱은 `next/image` 미사용, 자체 postcss는 8.5.23)을
  전파하기 때문이다. 앱 request-path에서 exploit 불가. npm `overrides`는 next의 exact pin(`postcss:8.4.31`,
  `sharp:^0.34.3`)을 만족 못 해 "invalid overridden" 상태가 되고 `npm ci`가 거부하므로 적용하지 않았다.
  이 전파분은 next 상위 릴리스가 pin을 올릴 때 풀리며 T-VN-SEC-03로 이관했다.
- **문서**: tasks.md/tasks-done.md/resume.md/journal.md 갱신. SEC-01 항목의 "Next 16 major" 표기도 정정.

## 2026-07-28 (claude) — T-VN-STYLE-01 Prettier baseline 일괄 포맷

- **작업**: `npm run format:check`가 실패하던 219개 파일을 Prettier로 일괄 포맷했다(포맷 전용, 기능 변경 0).
  대상은 TS/TSX 108, MD 103, JSON/JS 7. `prettier --write`를 매칭 glob 그대로 적용하고 package-lock/
  vendored/generated는 건드리지 않았다.
- **P0 자체 차단(핵심)**: `apps/api/tests/contract/kor-travel-map-openapi-user.json`은 upstream 스냅샷을
  byte-for-byte vendor하고 `test_kor_travel_map_contract.py`가 SHA-256(`91b30f40…`)으로 핀 고정해 수기
  graft를 차단하는 파일이다. Prettier 재포맷이 그 핀 해시를 깨서 contract 테스트를 red로 만들 뻔했다.
  원본 바이트로 복원(HEAD 해시 = `91b30f40…` 재확인)하고 신규 `.prettierignore`(`apps/api/tests/contract/`)로
  영구 제외했다. Web-only gate만 돌렸다면 놓쳤을 API pytest 파괴를 사전 차단했다.
- **무결성 검증**: TS/TSX는 AST 보존(따옴표/세미콜론/trailing comma/arrow paren/줄바꿈)이며
  typecheck+lint+vitest(web 97/domain 65/schemas 8) 통과. JSON/JS는 배열 레이아웃만 정규화(값 바이트 동일).
  MD는 YAML frontmatter 따옴표·표 구분자 패딩·코드펜스 내부 JS 포맷·빈 줄 정규화뿐이고 산문 손실은 0
  (ignore-all-space diff 확인). `git diff --check` clean, 최종 format:check clean, `.py`/`apps/api` 파일
  변경 0(contract JSON 복원 후).
- **적대 리뷰**: 독립 2명(byte-sensitive-consumers·scope-ignore-completeness)이 두 번째 byte-핀 소비자
  존재 여부와 `.prettierignore` 적정성을 재검증. format:check는 CI gate가 아니므로(현재 ruff format만
  게이팅) 기능 PR과 분리한 선제 정리다.
- **문서**: tasks.md/tasks-done.md/resume.md/journal.md 갱신(머지 시 tasks 문서 갱신 지시 준수).

## 2026-07-28 (claude) — T-VN-SEC-01 vitest v2→v4로 npm audit critical 제거

- **작업**: `npm audit` critical(dev direct dependency `vitest<=3.2.5`)을 apps/web·packages/domain·
  packages/schemas 3개 workspace를 `vitest@^4.1.10`로 일괄 올려 제거했다. 이 3곳이 vitest를 선언한 전부이며
  root/apps/mobile은 미선언이다.
- **rolldown/oxc 충돌 해결**: vitest 4는 rolldown-vite를 번들하고 변환은 oxc가 담당한다. esbuild 기반
  `@vitejs/plugin-react`가 주입한 JSX 옵션이 rolldown에서 무시("oxc will be used and esbuild ignored")돼
  `.tsx` 7개 suite가 `vite:import-analysis`에서 미변환 상태로 parse 실패했다. plugin-react를 제거하고
  `oxc.jsx`(automatic runtime, importSource `react`)로 직접 변환하도록 바꿔 전부 통과시켰다. React 19의
  automatic runtime과 정합하고, importSource가 틀리면 조용히 통과하지 않고 transform/import에서 hard-fail한다.
- **환경 정리**: vitest v3에서 삭제된 `environmentMatchGlobs`를 제거하고 jsdom 단일 환경으로 통일했다.
  순수 로직 `.test.ts`도 jsdom에서 동일하게 통과한다(DOM 미사용). RTL 자동 cleanup은 `globals:true`로 유지.
- **잔여 audit 정직한 분리**: audit 25(critical 1/high 8/moderate 16) → 20(critical 0/high 7/moderate 13).
  잔여 high는 (1) `next` ≤16.3.0-preview.7 — apps/web `^15`(설치 15.5.18), 정리엔 Next 16 major(breaking),
  (2) next-bundled postcss(apps/web 자체 postcss@8.5.23은 이미 패치됨), (3) Expo SDK-56 build-tooling
  transitive(sharp/brace-expansion/form-data/js-yaml/shell-quote)로 `npm audit fix`가 `@pinvi/mobile`
  Expo peer graph ERESOLVE로 막힌다. 모두 breaking 전용이라 T-VN-SEC-02(Next 16)·T-VN-SEC-03(Expo)로
  분리했다. task 본문이 "critical=vitest, 배포 artifact runtime dep은 분리"로 규정한 범위와 일치한다.
- **검증**: web vitest 16 files/97 tests, domain 17/65, schemas 4/8 pass. web `tsc --noEmit` + `next lint`
  무경고. lockfile에 vitest/@vitest/\* 는 단일 4.1.10 dedupe, sub-v4 잔존 0. 적대적 리뷰 2명
  (correctness-regression·security-scope) 모두 approve. 유일 지적 P3(vitest.setup.ts stale comment) 반영.
- **문서**: 사용자 지시("머지시 tasks 관련 문서도 업데이트")에 따라 tasks.md/tasks-done.md/resume.md/journal.md를
  갱신했다. 최근 doc 없이 머지됐던 T-WS-C7(#410)·T-307 friction 후속(#411)도 소급 아카이브했다.

## 2026-07-26 (codex agent B) — T-VN-08 false-broken 계약·UI hardening

- **작업**: trip view batch의 `found|missing|unverified|not_linked` 해석 상태를 분리하고,
  `feature_id`를 exact 불투명 문자열로 처리했다. 중복 표현이던 POI `is_broken`은 제거하고 UI/지도는
  `feature_resolution_state`에서 missing 여부를 파생한다.
- **계약**: `KorTravelMapClient.get_features`는 2-state exact key 집합, chunk 완전·배타 partition,
  요청 ID, detail 내부 exact `feature_id`와 직접 소비 필드 타입, 중복 JSON member를 fail-closed로
  검증한다. future 5-state key가 섞이면 일부를 조용히 수용하지 않고 전용 contract error로 거부한다.
- **degrade**: builder는 typed `KorTravelMapError`만 저장 snapshot으로 fallback한다. batch의
  transport/rate-limit/계약/인증·4xx는 `unverified`지만 Python 코딩 오류는 숨기지 않는다. cache hit과 uncached outage가 섞여도 각각
  `found|unverified`로 구분되며 잘못된 detail은 캐시에 들어가지 않는다.
- **적대 리뷰 반영**: 독립 리뷰어 2명이 요청한 unverified API/UI 표현, 미래 계약의 원자적 cutover,
  내부 ID/표시 타입 검증, broad exception 제거, cached+uncached outage와 composed real-client 회귀를
  모두 반영했다. PR #840 이후 Claude Code PR 전문 리뷰 결과도 반영했고 5-state는 `T-VN-11-P`로 추적한다.
- **검증**: 변경 전 opaque ID 절단과 false-broken 2건을 red로 재현했다. 최종 n150 gate는 API
  **1,070 passed, 4 skipped**, Ruff check/format 301 files, strict mypy 196 files, Web unit 97,
  schemas 8, domain 65, 전체 TypeScript workspace typecheck를 통과했다. 새 Web image의 mocked Trip
  Playwright는 **14 passed, 1 VWorld-canvas 환경 skip**이다. prod DB linked POI 1행 중 legacy `@` ID는
  **0행**이다.
- **발견 task**: `npm audit` 25건 중 dev direct `vitest` critical major 전환을 `T-VN-SEC-01`로,
  root `format:check` 기존 218파일 baseline 정리를 `T-VN-STYLE-01`로 추가했다. 현재 변경 파일 scoped
  Prettier check와 Web lint는 통과했다.
- **실데이터 live**: n150 격리 branch API/Web image를 실제 PinVi DB와 kor-travel-map API에
  연결했다. 운영 DB가 Alembic 0037에 머문 drift를 발견해 정식 0038→0039→0040 migration을 적용했다.
  UI로 실제 여행을 생성하고 API로 실데이터 POI를 붙인 뒤 실 feature `found` + opaque ID `missing` → Map proxy 강제 503에서
  둘 다 `unverified`/snapshot 유지/broken 0 → 복구 후 `found|missing`/broken 1을 검증했다. test trip은
  soft-delete해 활성 데이터에서 제거했다(DB row/POI는 retention 대상). cache-disabled sentinel,
  고유 run prefix, batch 재호출 증가, 지도 popup/집계까지 보강했다. CI 후속 Web image 재빌드 뒤 새
  prefix로 재실행한 최신 결과도 **Playwright 1 passed (17.4s)**다.
- **최종 재리뷰 1차 반영**: 두 리뷰어가 찾은 batch 4xx/404 500 누출, 비유한 JSON 수 cache poison,
  지도·집계의 삭제/연결 끊김 오표현, live cache/동시 실행/무조건 proxy 정리, Trip API 문서 drift를
  수정하고 회귀를 추가했다.
- **PR #409 CI 후속**: 첫 Web E2E는 VWorld key가 없는 CI fallback에서 MapLibre popup이 마운트되지
  않는데 mocked test가 popup을 요구해 실패했다. 상태→문구를 공유 순수 함수로 수렴하고 4-state
  Vitest를 추가했으며, Web workflow에 `npm test --workspace @pinvi/web` 정규 gate를 신설했다.
- **최종 승인**: 동일 exact diff를 두 적대 리뷰어가 재재검토해 모두 P0/P1/P2 없음으로 승인했다.
- **다음**: PR #409 후속 CI green 확인 → 머지.

## 2026-07-26 12:20 (claude) — T-ADM-C6c 후속: cancel-path 음성 계약 하드닝 + #392 판정

- C6c ops-caller cutover(PR #387 datasets/pipeline + #393 관측 read principal 결선)는 머지·2차 적대 검토
  완료. 본 작업은 검토가 남긴 소규모 후속만 처리.
- **cancel-path 음성 계약 보강**: `test_cancel_ops_pipeline_execution_uses_cancel_principal`이 admin BFF
  자격증명 없이 client를 만들어 admin 헤더 부재를 검증하지 않았다 → cancel 요청에 admin proxy-secret/actor/
  service-token이 additive로 병합되는 회귀가 통과할 여지. read-path 테스트
  (`test_ops_pipeline_overview_uses_read_principal_only`)를 미러: client를 `admin_proxy_secret`/`admin_actor`
  sentinel로 구성하고 세 admin 헤더 부재를 assert(기존 scope==ops:cancel / cancel-token / body 검증 유지).
  `_ops_headers`가 admin 헤더를 방출하지 않으므로 green.
- **stale 문서(선택 task) — skip**: resume.md ~2293 / execplan admin-console-gap-plan.md ~270의 deprecated
  route 서술은 2026-06-27 날짜 이력(T-220 저널 / T-211 완료 plan)이며 그 시점엔 정확했다. 현행 문서
  (resume.md:141, tasks.md:42, integrations/kor-travel-map-rest-api.md:41)는 이미 canonical 전환을 정확히
  기술한다. 날짜 이력을 in-place로 고쳐쓰면 C6c cutover 이력을 흐려 falsify → 미변경(history+current 쌍이 이미 정합).
- **#392 판정 — OPEN 유지**: 코드 컷오버(관측 read 4 caller `ops:read` 결선, admin/service/BFF fallback 부재,
  metrics/health-deep 부재 계약)는 #393로 완료. 그러나 #392 완료조건은 exact-pair manifest v4 + n150 prod
  live + 교차 리뷰 등 **운영 활성화**(docker-manager 배포 단위)를 포함 → 코드 완료+검증 / 활성화 대기 코멘트 후 OPEN 유지.
- 게이트(WSL 미러, pinvi-claude venv): `ruff check .` / `ruff format --check`(343) / `mypy --strict app`(196) /
  `pytest tests/unit` **664 passed·1 skipped**.

## 2026-07-21 11:10 (claude) — TDR T-309a+T-309b(통합 검색 autocomplete + 외부 pick add-POI, web UI 마지막)

- T-302/T-303 backend 계약이 머지돼 unblock. 두 task는 `MapSearchBox`/`TripDetail`를 공유해 커플링이
  커서 1 PR로 진행. **web UI DAG 마무리**.
- **T-309a(autocomplete 재작성)**: `MapSearchBox.onSelect`를 `FeatureSummary` → `PlaceSearchResult`
  union으로 교체(T-302 bridge 제거). 디바운스(2자·250ms) 자동완성 + in-flight 취소(controller identity
  guard) + source별 아이콘/배지(feature/my_poi/address/kakao/naver) + address(road_address ?? address ??
  category) 렌더. 서버 정렬(internal→kakao→naver) 유지. 소비자 2곳 갱신: `TripDetail`(add-POI),
  `FeatureMapView`(fly-to; feature 행만 마커 선택, 외부/주소는 이동만).
- **T-309b(외부 pick add-POI)**: `handleAddPlace`가 feature=feature_id 연결, kakao/naver=source+
  external_ref(서버 best-effort auto-fire), address/my_poi=manual snapshot으로 분기. add 후 외부 pick
  성공 시에만 auto-request 안내(`runMutation` 성공 gate → false-positive 방지, 다음 mutation에서 소거).
- **단일 적대적 리뷰**(effort high) 3건 반영:
  - **P1(§5.1 위반, CONFIRMED)**: kakao/naver pick의 `feature_snapshot.category`(provider 파생)를
    영속화 → ADR-054 §7/§5.1이 금지. **provider 소스면 name+coord+external_ref만 저장**, category/
    marker_color/marker_icon은 null로 전송(external_id 없어 manual로 저장되는 provider 행도 동일).
  - **P2(orphan external POI, CONFIRMED-작업트리 선반영)**: external_id=null인 kakao/naver 행이
    source=kakao+external_ref=null이 되는 문제 → external_id 있을 때만 external_ref 생성, 없으면 manual
    fallback(리뷰 시점 이미 반영).
  - **P3(§5.2 HARD, 반영)**: kakao/naver 행에 가시적 attribution만 있고 `provider_url` back-link 누락 →
    pick 버튼 형제로 `<a target=_blank rel=noopener noreferrer>` back-link 추가(중첩 앵커 회피).
- 신규 `MapSearchBox.test.tsx`(디바운스 검색·source 배지·attribution·back-link·onSelect union·2자 게이트).
- 검증(WSL 미러): web typecheck(tsc 0) + lint(0) + vitest **93 통과**. **다음: N150 live UI e2e**(파괴적 허용).

## 2026-07-21 09:40 (claude) — TDR T-305(일자 rise/set backend) + T-309c(상세 모달 본문) 병행

- 사용자 지시 "병행 가능한 task는 병행해" → T-301~T-304 머지로 web UI가 unblock돼, **T-305(backend)를
  직접 + T-309c(web, disjoint 파일)를 fork(내 컨텍스트 상속) worktree agent로 동시 진행**.
- **T-309c(PR #402 머지 완료)**: #396 shell 위 kind별 detail-card 본문 + 마커→상세 모달(양 지도, 모바일
  bottom-sheet, weather 제외) + 옵트인 enrichment UI(attribution+back-link, matched=false 처리).
  fork 산출물을 cherry-pick verify(typecheck/lint/vitest 82/build) + 링크 보안(rel=noopener)·훅 abort
  검토 후 머지. 6파일(hook/body/controller/2 map view/test).
- **T-305(PR #401, backend 마지막)**: 전용 `app.trip_day_rise_sets`(day-keyed, centroid 기준좌표 +
  created_at-earliest 대표 라벨) + 마이그레이션 0040 + `sync_trip_day_rise_sets`(get_trip 열람 시 유지,
  좌표/날짜 변경분만 stale+pending_fetch) + `build_trip_view` emit + py/zod 계약 + Dagster asset
  `pinvi_trip_day_rise_sets`(KASI `location_rise_set` 배치 fill, 20분 schedule).
- **단일 적대적 리뷰**(T-305) P2 반영: ETL fill의 lost-update/TOCTOU 경합 — select~fill 사이 좌표 변경 시
  stale 좌표로 덮어써 굳는 문제 → UPDATE WHERE에 snapshot guard(locdate/lon/lat 일치) 추가(변경 시 no-op,
  다음 run 재fill). 나머지(float 안정성/locdate 일치/mid-GET sync 안전/PK race self-heal/계약/마이그레이션)는
  sound.
- **부수 수정**: T-303(#399) 이후 slip된 latent domain vitest 회귀(featureRequest source/external_ref) +
  tripMapPoints 픽스처 — CI가 `packages/domain` vitest 미실행으로 놓친 것.
- 검증(WSL): api ruff/mypy --strict(196)/rise-set 11 + etl ruff/mypy/pytest 5(guard 포함) + web
  typecheck/lint/vitest(domain62,web82)/build. 양 PR CI green.
- **다음**: 남은 web UI — T-306(day-delete confirm F2 + out-of-range F1), T-307(일자 색 picker +
  display_marker_color 렌더), T-308(`TripDayHeader` effective date+공휴일+일출/일몰), T-309a(autocomplete),
  T-309b(외부 pick add-POI). 이후 N150 live e2e.

## 2026-07-21 08:40 (claude) — TDR T-304 feature detail-card + 외부 enrichment

- T-303 PR #399 머지 완료(main d0a438b). 이어 T-304(ADR-056) 착수.
- `GET /features/{id}/detail-card` 신설: `FeatureDetailCard` = kind별 discriminated union
  (place/event/notice/price 리치 arm + weather/route/area generic fallback). 서버가 kor_travel_map
  원본 dto(불투명 detail/urls/address dict)를 일반 사용자 노출 필드로 투영하고 원본 dict는 미노출.
  `GET /features/{id}`(FeatureDetail)는 raw/debug로 유지.
- `services/feature_detail.py`: 방어적 키 추출 투영 + address_line 정규화 + **match-confidence 가드**
  (이름 유사도=정규화 포함/문자 bigram(한국어 '점' 접미사 대응) + 좌표 haversine ≤300m). 임계 미만이면
  matched=false로 오귀속(엉뚱한 전화/URL) 차단.
- 옵트인 `?providers=kakao,naver`: **place kind만** 외부 enrichment(T-302 client, display-only·비영속).
  provider당 실패/부재는 `degraded_providers`. 좌표는 feature 공개 좌표(사용자 위치 아님→위치 감사 X).
- `price`를 `_DEFAULT_INBOUNDS_KINDS`에 추가.
- 계약: py+zod `FeatureDetailCard` union + api-client `feature.detailCard(providers)`.
- **단일 적대적 리뷰** 반영: match-confidence 오귀속(false positive) 2건 — (P2) 포함 관계가 짧은
  generic 이름('중앙시장')을 근처 다른 장소('중앙시장주차장')로 매칭 → 포함은 길이비 ≥0.7일 때만
  1.0, 임계 0.6으로 상향. (P3) 좌표 앵커 없으면 동명 타지역 장소 매칭 → 양쪽 좌표 필수(없으면 매칭 안
  함). 나머지(미노출/union/opt-in gating/robustness/공개 좌표만 전달)는 sound로 확인.
- 검증(WSL): ruff/`mypy --strict`(195) + detail-card 15(투영/match/오귀속 2건/enrichment/degrade/404)
  passed; web typecheck/lint/build/schemas·web vitest 통과.
- **다음**: T-305(전용 `app.trip_day_rise_sets` table + ETL asset + day-level rise/set + re-seed).

## 2026-07-21 08:20 (claude) — TDR T-303 외부 pick feature-request 파이프라인

- T-302 PR #398 머지 완료(main 4ae8c8a). 이어 T-303(ADR-054 §7, F4) 착수.
- `trip_day_pois` + `feature_suggestions`에 `source` + `external_ref`(JSONB) 추가(마이그레이션 0039).
  전역 dedup partial unique index(active 제안, provider+external_id) + reconciliation 조회 index.
- `services/feature_request.py`: 전역 dedup 조회 + **best-effort decoupled auto-fire**(분리 세션,
  예외 미전파 → POI 생성 미롤백) + **reconciliation**(external_ref 참조 미연결 POI → feature_id).
  auto-fire는 이미 반영된(`added`) 제안이면 방금 만든 POI를 즉시 연결.
- POI create: source/external_ref 저장 + 외부 pick이면 auto-fire(user-authored name/coord만 사용,
  provider 콘텐츠 미저장). 수동 `request_feature`: external_ref면 전역 dedup(없으면 기존 per-user).
  admin approve: `added`+feature_id면 reconciliation, `kor_travel_map_ref.reconciled_poi_count` 기록.
- 계약: `ExternalRef` + source(py+zod), Poi/FeatureRequest create·response, admin summary.
  JSONB in-place 미추적 이슈로 reconciled_poi_count는 dict 완성 후 한 번에 대입.
- **단일 적대적 리뷰** 반영: P2(전역 dedup이 다른 사용자의 note/name을 응답에 노출 → 교차 사용자
  dedup은 현재 사용자 입력값으로 되돌리는 `_dedup_response`로 차단, PIPA), P2(auto-fire가 per-user 일일
  한도 우회 → 서비스에서 동일 한도 best-effort 적용), P3(require_review 승인은 reconcile 안 됨 → 코드에
  한계 명시). 계약 gap(zod AdminFeatureRequestSummary source/external_ref) 보강. transaction/best-effort/
  마이그레이션/미저장은 sound로 확인.
- 검증(WSL): ruff/`mypy --strict`(194) + pipeline 7(auto-fire/전역dedup/best-effort/reconcile/수동
  dedup/교차사용자 미노출/한도) + 전체 suite 1019 passed; web typecheck/lint/build/schemas·web vitest 통과.
- **다음**: T-304(detail-card — `GET /features/{id}/detail-card` kind별 + 외부 enrichment).

## 2026-07-21 07:10 (claude) — TDR T-302 Kakao/Naver Local + 통합 검색

- T-301 PR #397 머지 완료(main c703bb6). 이어 T-302(ADR-054) 착수.
- 외부 장소 provider Kakao Local + Naver Local을 **표시 전용**으로 도입. client 2종은
  `kor_travel_geo` 미러(factory + `api_call_event_hooks(provider)` + 수동 백오프 + lifespan +
  `app.state` + Depends). client 부재/키 미설정은 hard fail이 아니라 degrade. Kakao=`KakaoAK`
  헤더(기존 OAuth REST 키 재사용), Naver=`X-Naver-Client-Id/Secret`(신규 SecretStr, display≤5).
- `GET /search` 재작성: `{results: PlaceSearchResult[], degraded_sources}` source-tagged
  (feature|my_poi|address|kakao|naver). internal-first short-circuit(내부 ≥ K면 provider 미호출),
  정렬 internal→kakao→naver, 소스별 degrade. "내 주변 검색"(lat+lon) 좌표는 Kakao에만 전달 +
  `location_audit` `third_party_place_search`. `/features/search`(feature-only) 삭제.
- 순수 매핑 `services/place_search.py`(HTML strip, Naver mapx/mapy /1e7, link→external_id).
  provider 파생 콘텐츠(phone/address/category)는 표시 전용 — 저장 대상은 user-authored +
  external_ref뿐(코드 경로상 persist 없음).
- 계약: `schemas/search.py` + `geo.ts` `PlaceSearchResult`/`PlaceSearchResponse`, api-client
  `geoApi.searchPlaces`, `feature.search` 제거. `MapSearchBox`는 통합 검색의 feature-source로
  브리지(전체 union UX는 T-309a). rate-limit `/search` 유지. `docs/api/search.md` 계약 정본.
- 검증(WSL): API ruff/`mypy --strict`(193) + 매핑/2 client/geo 통합 29 + blast-radius 44 passed;
  web typecheck/vitest 76/build 통과. 단일 적대적 리뷰 진행 중.
- **다음**: T-303(feature-request 파이프라인 — source/external_ref first-class).

## 2026-07-20 22:30 (claude) — TDR T-301 day 표시 모델 backend

- 결정: **TDR 전체를 Claude 단독 진행**(레인 A/B 분리 폐지, Codex 미사용). #396(T-306a) 머지 완료.
- ADR-055 구현: `trip_days.date`를 override-only로 전환, effective_date를 read-path에서 파생.
  materialize를 세 경로(create_trip / ensure_trip_day / create_trip_day_endpoint)에서 폐지하고,
  마이그레이션 0038이 과거 auto-derived date를 NULL로 되돌린다(우연 override는 구분 불가→auto 간주).
- 신설 `app/core/markers.py`: 일자 기본색 `P-{((i-1)%16)+1}` + display 색 해석(custom>일자색).
  build_trip_view가 일자별 effective_date/out_of_range/marker_color + POI display_marker_color를 emit,
  공휴일 조회를 effective_date 기준으로 전환.
- `trip_days.marker_color`(nullable 팔레트 키) + PATCH/create/response·zod 계약. rise/set seed는
  공용 `trip_day_effective_locdate`로 파생(정규 create_poi + admin_pois 양쪽 — admin 경로 누락이
  테스트로 드러나 수정).
- DELETE day: POI 있으면 409 `DAY_HAS_POIS`, `?force=true`면 FK CASCADE 삭제. copy_trip 색 보존.
- **단일 적대적 리뷰**(1명, 사용자 지시) 반영: P0/P1 없음. P3 3건 fix(POI custom_marker_color 정규식
  P-01~16 정밀화 py+zod, copy 색 보존, 마이그레이션 주석 정확화), soft-delete cascade는 기존 FK
  동작으로 수용.
- 검증(WSL ext4 mirror): ruff clean, `mypy --strict` 189 files clean, blast-radius pytest 63 passed.
  materialize 가정 테스트 5건(day-layer/hole-fill/cascade/copy/admin-poi) 갱신. 전체 suite 최종 확인 중.
- **다음**: T-302(Kakao/Naver Local + `GET /search`).

## 2026-07-20 21:00 (claude) — TDR T-306a 웹 모달 기반 착수

- TDR 문서 PR #386 머지 확인(main `e60d171`). #387~#395는 admin/ops/kor-travel-map만
  건드려 TDR 파일 소유(trip/day/poi/search)와 무충돌 → 레인 A 파일 소유 계획 그대로 유효.
- 레인 B(Codex)는 `agent/codex-tdr-*` PR 미착수 상태 → 백엔드 무의존 선행분부터 시작.
- 신설: `apps/web/lib/useModalDialog.ts`(focus in/restore, Escape, body scroll-lock
  중첩 참조 카운트, Tab focus-trap, backdrop pointer-safe close, aria 배선),
  `apps/web/components/ui/ConfirmDialog.tsx`(제네릭 확인, danger tone),
  `apps/web/components/map/FeatureDetailModal.tsx`(F5 상세 shell, 모바일 bottom-sheet
  반응형, loading/error/children/footer 슬롯, 데이터 계약 무의존).
- 기존 `ConflictDialog`/`useDialogAutoFocus`/`useEscapeKey`가 흩어놓던 모달 a11y를 한 훅으로 수렴.
- 테스트 신설 3파일: 훅(Escape/backdrop 드래그 안전/aria/scroll-lock/focus-trap/중첩/패널 Shift+Tab),
  ConfirmDialog(confirm·cancel·danger·busy 포커스·testId), FeatureDetailModal(loading/error/footer).
- **적대적 리뷰 2명**(correctness/React-19 + a11y/API 렌즈, workflow)에서 real 3건 반영:
  (P2) 중첩 모달에서 document keydown 리스너에 최상단 가드가 없어 Escape가 전체를 닫고 Tab이 서로
  뺏김 → 모듈 스택 topmost 가드. (P2) 패널 자체 포커스 상태의 Shift+Tab이 트랩 밖으로 누수 →
  `activeEl===panel` 분기 추가. (P3) `ConfirmDialog busy`가 disabled 취소 버튼에 초기 포커스해 다이얼로그
  밖에 머묾 → 훅 rAF에서 패널 폴백 포커스. scroll-lock refcount·SSR 안전·backdrop pointer 로직·aria 배선은
  두 리뷰어 모두 sound로 확인.
- WSL ext4 mirror 게이트: 전체 web unit `76 passed`, `tsc --noEmit` 클린, `next lint` 무경고,
  `next build` 성공. (Playwright e2e는 백엔드 계약 소비 시작 후 T-306/309에서 수행.)
- 태스크: `docs/tasks.md`에 T-306a 신설, T-306/T-309c dep에 T-306a 추가.

## 2026-07-20 09:50 (codex) — T-VN-20 public API key header-only 착수

- kor-travel-map PR #794의 merge commit `cf1f0bb`를 소비 정본으로 확인했다.
- Pinvi public client의 URL `key` query 제거, `X-Kor-Travel-Map-Api-Key` header 전송,
  service token 우선순위와 vendored OpenAPI 계약 갱신 범위를 선점했다.
- `PINVI_KOR_TRAVEL_MAP_SERVICE_TOKEN`이 있으면 service token 헤더만 보내고, 없을 때만
  `PINVI_KOR_TRAVEL_MAP_PUBLIC_API_KEY` 또는 VWorld fallback 값을 public API key 헤더로 보낸다.
  호환 query나 이중 전송은 두지 않는다.
- Map의 header-only clean-cut 뒤 Pinvi main의 public-key-only 호출은 계속 `?key=`를 보내므로 401이
  발생한다. 현재 n150 service-token 경로는 이 drift를 가릴 수 있다.
- client·unit·contract snapshot·통합 문서 diff를 만든 뒤 단일 적대적 리뷰 승인 전에는
  테스트·lint·build를 실행하지 않는다.
- 첫 단일 리뷰의 P1 2건/P2 2건을 반영했다. public auth는 호출별 allowlist로 바꿔 batch에 public key를
  보내지 않고 service-only/public-only/both unit 행렬을 추가했다. 수기 OpenAPI graft는 폐기하고 Map
  #794 전체 파일을 exact vendor했으며 merge commit과 최신 main hash가 모두
  `91b30f4011509c30d2ba8284fad8bf1c0dad695bfc5f05557bec0165124a119f`임을 확인했다.
- root/API/prod env example과 app-api Compose에 API base/service/public credential 배선을 추가하고,
  actual secret/주소를 기록하지 않는 opt-in live HTTP smoke를 추가했다. 재리뷰 승인 전이라 여전히
  테스트·lint·build는 실행하지 않는다.
- 2차 리뷰의 P2 두 건도 반영했다. sibling gate의 project root를 `parents[4]`로 바로잡고 표준
  `kor-travel-map-{codex,claude,antigravity}`/기본 checkout 탐색 helper와 unit 증거를 추가했다.
  VWorld 값은 Geo의 `key` query와 Map의 header fallback을 분리해 설명하고, test strategy와 drift
  gate 문서는 실제 파일·명시적 opt-in·pinned full-byte/security 계약만 가리키도록 정정했다.
- 3차 단일 적대적 리뷰에서 P0~P2 지적 없이 테스트 진행 승인을 받았다. focused auth/contract/live
  smoke는 `32 passed, 4 skipped`, API 전체 unit은 `616 passed, 1 skipped`, Ruff lint/format과 mypy,
  Compose config, exact OpenAPI SHA-256/byte equality, `git diff --check`가 모두 통과했다. 첫 focused
  실행은 이 환경의 pytest capture 임시 파일 오류로 수집 전에 중단되어 동일 범위를 `-s`로 재실행했다.
  live HTTP 4건은 실제 credential/feature id를 커밋하거나 임의 추정하지 않도록 opt-in skip 상태이며,
  배포 시 N150 값으로 실행한다.

## 2026-07-19 (codex) — T-VN-03 관측 read principal docs-first

- PinVi PR #387의 `_ops_headers()`와 실제 관측 read 네 메서드를 대조해, 메서드들이 일반
  `_send()`를 사용하여 Map T-VN-03 gate 뒤 403이 되는 blocker를 확인했다.
- issue #392와 execplan을 만들고 네 메서드를 `ops:read` token/scope 전용으로 전환하며
  BFF/service/legacy fallback을 금지했다. `/ops/metrics`·`health-deep` runtime direct caller는
  전체 exact 문자열 inventory에서 없으므로 새 호출 없이 부재를 계약으로 고정한다.
- CodeGraph 직접 caller는 integrity route 2개, debug-log route 2개, request timeline 2개다.
  DB/schema/DTO/signature 변경은 없다.
- PinVi+Map exact heads를 C6c manifest v4 source pair에 함께 결박하고 동일 리뷰어의 테스트 전 교차
  승인을 받은 뒤에만 gate와 n150 production live E2E를 실행한다.
- source pair 추적 정본은 PinVi [PR #393](https://github.com/digitie/pinvi/pull/393)와 Map
  [PR #782](https://github.com/digitie/kor-travel-map/pull/782)다.
- 네 direct caller를 닫힌 관측 read registry로 모으고 `ops:read` helper만 통과하게 했다. 계약
  테스트는 exact method/path/token/scope, BFF/service/actor 부재, 빈 read token의 fallback 금지,
  metrics/deep-health direct caller 부재를 고정한다. 외부 route·DTO 변화가 없어 생성 artifact는
  갱신하지 않았으며, 전문 리뷰 승인 전이므로 테스트·lint·build는 실행하지 않았다.

## 2026-07-19 (codex) — kor-travel-map T-VN-13 ETag 소비자 결선

- Agent A PR #772을 전문 리뷰어 1명이 테스트 전에 적대적으로 검토해 PinVi Admin의 feature
  PATCH/DELETE가 새 필수 `If-Match` 계약을 소비하지 않는 문제와 upstream 412 손실을 확인했다.
- Admin client는 안정된 revision endpoint를 먼저 조회하고 raw strong ETag를 PATCH/DELETE에
  그대로 전달한다. malformed/missing ETag는 fail-closed하며 upstream 412는
  `KorTravelMapPreconditionFailed`로 분류한다.
- PinVi Admin feature/change-request API는 이 오류를 HTTP 412 `PRECONDITION_FAILED`로 보존해
  운영자가 최신 상태를 새로고침하고 재검토할 수 있게 한다. 자동 재시도나 stale overwrite는 하지 않는다.
- 리뷰 후 Admin client 단위 110건, focused ETag/412 단위 4건, change-request 412/no-audit 통합
  1건과 Ruff·strict mypy 188개 소스를 통과했다.

## 2026-07-19 (codex) — kor-travel-map PR #748 소비자 clean-cut 후속

- Agent A PR #748을 전문 리뷰어 1명이 적대적으로 검토해, 서버에서 제거한 beach
  `include_quality`/`include_forecast` no-op query가 PinVi route·Python/TS client와
  vendored OpenAPI에 남아 모든 목록 호출이 새 계약 밖 query를 전송하는 S2를 확인했다.
- 공개 route와 양 client에서 두 옵션을 제거하고, vendored OpenAPI의 beach operation만
  최신 `integration/t-vn` query shape로 동기화했다. 계약 테스트는 path 집합뿐 아니라
  beach query parameter exact shape와 sibling live spec의 소비 query shape도 대조하도록
  강화했다.
- 같은 리뷰어의 후속 검토에서 scoped snapshot과 전체 path freshness assertion의 충돌,
  상세 client wire assertion 누락을 수정한 뒤 승인받았다. 관련 Python 테스트 31개,
  Ruff lint/format, mypy 188개 소스, API client typecheck, JSON 검증을 통과했다.

## 2026-07-19 (codex) — T-ADM-C7P API image provenance

- C7 운영 증거가 임의의 PinVi source commit을 image ID에 대응시킬 수 있던 차단점을 별도 task로
  분리하고, 구현 전 `docs/tasks.md`와 execplan에 source·build·label 계약을 고정했다.
- `apps/api/Dockerfile`은 `development` 로컬 기본값을 유지하되 staging/production에서 exact 40자리
  소문자 revision만 허용하고 OCI 표준 revision label을 기록한다.
- PinVi compose/wrapper는 immutable build의 worktree root·clean 상태·`HEAD`/요청 arg 일치를 확인하고,
  build·pull·migration·up·smoke에서 실제 image label을 다시 확인한다.
- 적대 리뷰의 TOCTOU 지적에 따라 immutable build context를 exact commit `git archive`로 교체했다.
  ignored/untracked 파일과 symlink control path를 배제하고 최초 환경/revision을 고정한다. tag 검증 뒤
  canonical image ID를 pin해 기동 container와 대조하며, 불일치한 API/Web은 제거한다.
- 운영 entry의 smoke 기본값 fail-open을 막아 mutation 명령은 명시적 staging/production에서만 진행한다.
- 운영 정본 `ktdctl`의 compose/service는 별도 docker-manager 저장소 소유이므로 같은 arg 전달과 C6c
  pair 증거 결박을 cross-repo 후속으로 명시했다. 단일 적대적 리뷰 전에는 테스트를 실행하지 않는다.
- 단일 적대적 리뷰는 P0-P2 없이 `ACCEPT FOR TESTS`를 판정했다. 이후 provenance focused unit 39개,
  API 전체 unit 605개(1 skipped), Ruff lint/format, API mypy strict 188개 source, Bash syntax,
  Compose v5 mapping과 실제 Docker production 음성/smoke 양성 label 검증을 통과했다.
- PR #389의 전체 CI green을 확인하고 squash merge commit `1c5c89c`로 main에 반영했다. 완료된
  T-ADM-C7P는 task archive로 이동했으며 manager 연동과 N150 실증은 cross-repo C6c/C7 gate로 남겼다.

## 2026-07-18 (codex) — T-ADM-C6c 최종 리뷰·로컬 gate

- 사용자 지시에 따라 최종 기능 diff는 단일 적대적 리뷰어가 검토했고 blocker 없이 승인했다.
- API 전체 unit `565 passed, 1 skipped`, integration `354 passed`; 마지막 Python 보정 뒤 Ruff·format·
  strict mypy와 cancellation/config/client 회귀 `361 passed`를 확인했다.
- Web/workspace lint·typecheck, Vitest `120 passed`, Next production build 57 routes를 확인했다.
- 첫 회귀 pytest는 NTFS capture 임시파일 소실로 test collection 뒤 환경 중단됐고, Linux `/tmp`를
  사용한 동일 명령은 `361 passed`로 종료됐다. T-ADM-C6c 완료는 PR/CI와 N150 prod live UI E2E 뒤다.
- push 전 감사에서 테스트 이메일 28곳의 운영 도메인을 `example.com`으로 바꾸고 API 통합 파일을
  최종 상태로 재실행해 `32 passed`를 확인했다. 금지 파일·비밀 재료·운영 식별자 추가는 0건이다.
- PR #387 Web E2E 127 pass/1 fail을 확인했다. 실패 fixture는 `Retry-After: 7`만 주고 실제 API가
  보장하는 CORS expose header를 빠뜨려 브라우저가 값을 읽지 못했다. mock을 실제 계약과 정렬했다.

## 2026-07-18 (codex) — T-ADM-C6c pass13 exact 404 분류

- `404 PIPELINE_EXECUTION_NOT_FOUND`만 확정 거절로 분류해 no-poll/no-lock/form 보존·재시도를 적용했다.
- code 누락·불일치·route drift 404는 미확정 잠금/reconciliation을 유지하고 exact/wrong-code E2E
  fixture를 추가했다. 테스트/lint/build는 실행하지 않았다.

## 2026-07-18 (codex) — T-ADM-C6c pass12 결정적 취소 거절 복구

- 400/401/403/422/429 취소 거절은 canonical 상세 polling과 행 잠금을 즉시 해제하고 입력 form을
  보존해 운영자가 수정 후 재시도할 수 있게 했다. 409·5xx·전송 오류의 job별 reconciliation은 유지한다.
- Pinvi/upstream 사유의 500자 제한·검증·카운터와 422 no-poll/no-lock/retry UI E2E를 추가했다.
  테스트/lint/build는 실행하지 않았다.

## 2026-07-18 (codex) — T-ADM-C6c pass11 retry header/CAS snapshot 고정

- typed in-progress/502/503 raw `Retry-After`를 digit-only 1..300으로 고정하고 unsafe 409에는 header를
  금지했다. Python proxy와 공용 TS API client parser도 같은 범위로 정렬했다.
- attempt finish 전 in-progress member `cancel_failed`/terminal run CAS 중간 snapshot을 허용하되 pending
  run, unknown error와 member/run policy mismatch는 거부했다.
- structured error code/message trim non-empty, member operation kind null/exact trimmed non-empty 제약과
  양·음성 fixture 및 한국어 계약을 갱신했다. 테스트/lint/build는 실행하지 않았다.

## 2026-07-18 (codex) — T-ADM-C6c pass10 retry/failed lifecycle 정합화

- retry lineage는 이전 unresolved run-backed `cancel_failed` subset만 보존하므로 resolved root/requested
  member 누락을 허용하고, 최초 attempt만 full current root topology를 강제했다.
- failed attempt의 definitive attempt error 아래 retryable exact-base evidence와 definitive hidden-base
  evidence가 혼재하는 Map invariant/test 행렬을 반영했다.
- attempt/run timestamp, exact `requires_run_termination`, resolved member/Dagster terminal mapping과 typed
  502/503 outer status/code-detail attempt evidence 결박을 구현했다.
- 양·음성 unit/integration fixture와 한국어 계약을 갱신했다. 테스트/lint/build는 실행하지 않았다.

## 2026-07-18 (codex) — T-ADM-C6c pass9 failed 오류 정책 고정

- attempt `failed`의 attempt/member definitive error는 Map failed canonical code만 허용하고,
  `cancel_failed` run error는 retryable/failed canonical code 합집합만 허용하도록 고정했다.
- hidden frozen-base mismatch의 canonical run 결과 완화와 definitive error 근거를 분리했다.
- allowed failed code 양성, retryable attempt/member error 및 비계약 run error 음성 fixture와 한국어
  계약을 갱신했다. 테스트/lint/build는 실행하지 않았다.

## 2026-07-18 (codex) — T-ADM-C6c pass8 attempt 분기 교정

- canonical run 결과 완화는 definitive `failed`의 frozen-base mismatch에만 적용했다.
- `retryable`은 run-backed failed member/matching run의 exact `cancel_failed`와 attempt/member/run
  retry-capable error code를 모두 요구한다.
- failed 양성, retryable 양성 및 non-run-backed·terminal run·비재시도 오류 음성 fixture와 한국어
  계약을 갱신했다. 테스트/lint/build는 실행하지 않았다.

## 2026-07-18 (codex) — T-ADM-C6c pass7 cancellation transition 보정

- frozen base mismatch가 definitive failure의 근거인 `cancel_failed` member는 모든 canonical run 결과와
  조합할 수 있도록 Map invariant에 맞췄다.
- run `cancelled`·`pending`·`already_terminal` 양성 fixture와 resolved member 불가능 전이/noncanonical
  run enum 음성 fixture를 고정했다.
- 한국어 계약 문서를 갱신했으며 지시대로 테스트/lint/build는 실행하지 않았다.

## 2026-07-18 (codex) — T-ADM-C6c pass6 적대적 리뷰 보강

- root effective vector를 request filter와 representative pair의 exact 합집합으로 검증하고 standalone
  임의 깊이 descendant를 recursive lineage projection으로 허용했다.
- 409 typed problem의 full/root-only/empty shape와 workflow status를 code별로 고정했다. definitive
  failed의 run terminal/member `cancel_failed` 조합은 Map transition matrix에 따라 보존했다.
- dataset row canonical scope, POI allowed scope 순서·종류와 selected projected member status를 검증했다.
- pagination/status placeholder에서 stale 행 action/submit을 잠그고, reconciliation message와 retryable
  안내를 job ID별 상태에 결합했다.
- 단위·통합·UI 음성 fixture와 한국어 계약을 갱신했다. 테스트/lint/build는 실행하지 않았다.

## 2026-07-18 (codex) — T-ADM-C6c pass5 적대적 리뷰 보강

- non-exact update filter와 빈 `provider_datasets`, update/standalone same-root 비대표 child 상세을 실제
  Map 계약대로 허용하고 대표 projection과 filter 배열을 분리했다.
- cancellation full detail, frozen anchor/노출 member topology, member/run 결과와 terminal/error 불변식,
  exact typed 404 및 성공 `meta.duration_ms/request_id` 상관관계를 fail-close했다.
- dataset detail URL, preview/scope-refresh, canonical/orphan 조합과 pair status 기준 active/latest를 검증했다.
- cursor fetch/placeholder 중 이동을 잠그고 stale next cursor 중복을 막았다. reconciliation은 job ID
  집합으로 바꿔 여러 미확정 취소 행의 잠금을 독립적으로 유지했다.
- 단위·통합·UI 회귀 fixture와 한국어 계약 문서를 갱신했다. 지시대로 테스트/lint/build는 실행하지 않았다.

## 2026-07-18 (codex) — T-ADM-C6c 최종 적대적 리뷰 blocker 반영

- 취소 dispatch 뒤 2xx invalid JSON·누락 envelope·예상 밖 5xx·projection drift도 transport loss와 같은
  `PIPELINE_CANCELLATION_OUTCOME_UNCERTAIN`으로 수렴시키고 correlated result audit와 상세 GET 경로를
  보존했다. 502/503은 Map이 정의한 status/code whitelist 쌍만 원형을 유지한다.
- import-job detail의 import/update scope와 root exact member, cancellation operation kind/Dagster run
  topology를 대조했다. provider_dataset 원 scope는 optional이지만 canonical/effective 동일성을 강제하고,
  selector-none의 null 원 scope와 `dataset_wide` effective/direct-member scope를 고정했다. root의 다른
  child pair와 child 상세 요청은 허용하되 pair 중복은 거부한다. cancellation POST/상세는 frozen member의
  non-null run exact 집합과 termination-required non-null을 같은 검증기로 확인한다. 목록 UUID filter는
  Pinvi 경계에서 소문자 hyphen 정규형으로 고정했다.
- import-job 목록 canonical URL/page metadata provenance와 상세의 requested job/execution/import job/
  standalone·update-request root/frozen cancellation member reciprocal identity를 fail-close 검증했다.
- 취소 intent를 upstream POST 전에 감사 원장에 commit하고 성공·typed 실패·transport loss를 같은
  `request_id`와 운영자/사유로 추가 기록하도록 바꿨다.
- 취소 typed 409 whitelist를 cancellation in-progress/unsafe로 한정하고 404 execution-not-found의
  code/details를 보존했다. UI는 성공 뒤 stale 목록과 모든 오류에서 해당 행만 reconciliation 잠그며,
  cursor 다음/이전 이동으로 50개 이후 job도 상태 확인·취소할 수 있다.
- provider read는 operator에게 유지하되 취소 capability/form은 admin에게만 보이도록 RBAC matrix와
  API/UI 음성 fixture를 보강했다.
- 사용자 지시대로 두 적대적 리뷰 승인 전에는 테스트/lint/build를 실행하지 않았다.

## 2026-07-18 (codex) — T-ADM-C6c Alpha 적대적 리뷰 보강

- Codegraph로 `Settings` 변경 반경 94 symbols/49 files를 확인하고 cookie/HSTS/dev safety/webhook/
  rate-limit 소비 지점을 canonical 환경 enum으로 정렬했다.
- 운영 map URL exact allowlist와 비운영 token pair fail-close를 구현했다.
- 취소 typed 409/502/503, 안전한 details, `Retry-After`, transport-loss uncertain 상태를 보존하고
  Pinvi import-job 상세 reconciliation GET을 추가했다.
- UI는 reconciliation 전 취소 재시도를 잠그며, E2E의 blind 두 번째 POST를 제거했다.
- provider schedule 출처 상태/오류를 Python·Zod schema와 API/UI까지 보존하고 degraded 배너를 추가했다.
- 이 단계 지시에 따라 테스트/lint/build는 실행하지 않는다. 최종 확인은 `git diff --check`만 수행하고,
  WSL/N150 gate 전에는 task와 이슈를 완료 처리하지 않는다.

## 2026-07-18 — T-ADM-C6c 구현 전 cross-repo 계약 고정

- kor-travel-map `main@d0609226`과 Pinvi `main@48085afb`를 대조해 삭제된 legacy ops caller를
  재확인했다. alias 복구, frontend BFF secret 공유, trusted CIDR 확대는 선택지에서 제외했다.
- map service/operator principal과 Pinvi canonical caller를 별도 PR로 나눴다. map PR이 인증·
  OpenAPI를 먼저 제공하고, Pinvi PR이 grid/overview/executions/cancel 소비와 projection을 잇는다.
- principal의 read/cancel capability, typed 401/403/422, 고정 server actor, ops 경로 한정, 양 저장소
  삭제 경로 0건 contract test를 구현 전 완료 조건으로 고정했다.

## 2026-07-15 (claude) — TDR 계획·문서화 (ADR-054/055/056 + 실행계획 + task 백로그)

**작업**: 여행 상세 페이지 8개 feature 재작성을 계획하고 문서화했다(구현 전 단계). 사용자 지시대로
플랜 단계부터 적대적 리뷰어를 두고, 플랜 확정 후 문서화까지 진행하는 docs PR이다.

**방법**: (1) 7개 서브시스템(웹 trip-detail/지도·마커/API trip·day·poi/feature·kor-travel-map/검색·geo/
외부 gap/packages 계약) 병렬 이해 패스. (2) 플랜 초안 → 6차원 적대적 리뷰(아키텍처·데이터모델·외부
ToS/보안·UX/모바일·task분할·완결성) + 합의 directive. (3) 5개 문서 병렬 저작 워크플로.

**설계 확정(적대적 리뷰 반영)**: effective_date 항상 파생(materialize 폐지) · 일자 팔레트 색
nullable+inherit · 서버 `display_marker_color` 단일화(지도=리스트) · 전용 `trip_day_rise_sets`(결정적
기준 좌표) · Kakao/Naver **display-only**(ToS: provider 콘텐츠 비영속·비전달, user-authored + opaque
external_ref만) · auto-fire decouple + global dedup + 승인 후 reconciliation · `GET /search` 단일 typed
계약(`/features/search` 삭제) · `detail-card` kind별 투영 + generic fallback + 옵트인 enrichment · 공용
`useModalDialog`(focus trap/restoration/popstate) + 모바일 bottom sheet · DELETE-day 409 `DAY_HAS_POIS`.

**변경(문서만)**:

- `docs/decisions.md`: ADR-054/055/056 추가, "다음 신규 ADR = ADR-057"로 갱신.
- `docs/execplan/trip-detail-rewrite.md`(신규): 마스터 실행계획 + task 표 + DAG + 파일 소유 규칙 +
  테스트/롤아웃 게이트 + out-of-scope.
- `docs/integrations/kakao-naver-local.md`(신규): Kakao Local + Naver Local 표시 전용 provider 계약.
- `docs/tasks.md`: TDR 백로그(T-301~T-309c, 레인 A=Claude / B=Codex, 파일 소유 기반 충돌 회피).
- `docs/design/marker-palette.md`: 일자 색 tier(ADR-055) 반영.
- `CLAUDE.md`: ADR 현황 ADR-056까지, 다음=057, TDR 실행계획 포인터.
- `docs/resume.md`: 계획 세션 기록 + 다음 한 작업.

**주의**: T-300(공휴일 read-path)은 PR #383로 이미 main에 머지됨 → Lane A holiday gate 충족. 검증:
문서 전용 PR(코드 변경 없음). 후속 각 구현 PR에서 tasks-rule §7 게이트(pytest/ruff/mypy/typecheck/lint/
N150 e2e) 적용.

## 2026-07-10 (codex) — Admin 메뉴 정렬 + 여행 날짜 공휴일 표시

**작업**: 사용자 지시에 따라 Admin UI 좌측 메뉴의 선택 항목 글자/아이콘 세로 정렬을 보정하고, 사용자
여행 날짜 UI가 공휴일이면 공휴일명을 함께 표시하도록 했다.

**변경**:

- Admin layout의 좌측 nav link에 `items-center`를 명시해 선택/hover 상태에서도 아이콘과 텍스트 높이가
  어긋나지 않게 했다.
- TripView API 응답 day에 `holidays` 배열을 추가하고, `app.kasi_special_days`의 `is_holiday=true`
  항목만 날짜별로 묶어 내려준다.
- Web 공용 날짜 label helper를 추가해 여행 상세 헤더, 모바일 drawer, 공유 화면, 여행 목록 날짜 범위가
  같은 포맷으로 공휴일을 표시하게 했다.
- 여행 상세 day 목록에 `공휴일 · <이름>` badge를 추가했다.
- API 통합 테스트, Web 단위 테스트, 여행 상세 E2E에 공휴일 표시 검증을 추가했다.
- `CHANGELOG.md` Unreleased에 사용자 가시 변경을 기록했다.

**검증**:

- 로컬 `git diff --check` 통과.
- 로컬
  `PATH="$PWD/apps/api/.venv/bin:$PATH" apps/api/.venv/bin/python -m py_compile apps/api/app/schemas/trip.py apps/api/app/services/trip_view_builder.py apps/api/tests/integration/test_trip_view_builder.py`
  통과.
- 로컬
  `PATH="$PWD/apps/api/.venv/bin:$PATH" apps/api/.venv/bin/python -m pytest -s apps/api/tests/integration/test_trip_view_builder.py -q`
  → 4 passed.
- N150 Docker runner 임시 worktree에서 `npm -w @pinvi/web run typecheck` 통과.
- N150 Docker runner 임시 worktree에서 `npm -w @pinvi/web run test -- tripDateLabels.test.ts`
  → 2 passed.
- N150 Docker runner 임시 worktree에서 `npm -w @pinvi/web run build` 통과.
- N150 Docker runner 임시 worktree에서
  `PLAYWRIGHT_BASE_URL=http://127.0.0.1:12855 npx playwright test -c .codex-playwright.no-webserver.config.ts trip-detail.e2e.ts --grep 공휴일 --workers=1`
  → 1 passed.

**발견**:

- N150의 `12805`는 운영 `pinvi-web-latest` 컨테이너가 점유 중이라 branch code mock E2E는 기존 live
  서버를 재사용하지 않도록 임시 Next 서버 `12855`에서 실행했다.

**다음**: PR을 생성해 머지하고 N150 라이브 UI E2E와 스크린샷 확인을 진행한다.

## 2026-07-10 (codex) — 여행 상세 지도 feature 표시 + 수동 POI 생성

**작업**: 사용자 지시에 따라 여행 상세 지도에서 `kor-travel-map` feature를 보이게 하고, feature가 없는
지도 좌표를 PC 우클릭/모바일 long-touch로 수동 POI로 생성하는 흐름을 추가했다.

**변경**:

- `packages/api-client`에 `geoApi.reverse`를 추가해 Pinvi `/geo/reverse` proxy 계약을 호출한다.
- `TripMapView`가 `showFeatures`일 때 viewport `features/in-bounds`를 조회하고, 이미 여행에 포함된
  feature id는 숨긴다.
- feature marker를 `PinMarker` + maki SVG icon으로 렌더링하고, popup에서 선택 일자에 추가할 수 있게 했다.
- feature가 없는 지도 지점은 desktop 우클릭 mouse down/contextmenu, mobile touch long-press에서 좌표를
  계산해 수동 POI 생성 다이얼로그를 연다.
- `TripManualPoiDialog`를 추가했다. 다이얼로그는 reverse geocode 주소를 보여주고 주소를 이름 기본값으로
  채운다.
- 수동 POI는 `feature_id: null`로 생성하고 `feature_snapshot.coord`, `address_label`, `address`,
  `region`, `reverse_geocode`에 좌표/주소/행정구역 정보를 보존한다.
- `trip-detail.e2e.ts`에 feature marker 표시, 우클릭 POI 생성, 저장 payload의 주소 snapshot 반영 검증을
  추가했다.

**검증**:

- N150 Docker runner `npm -w @pinvi/web run build` 통과.
- N150 Docker runner
  `PINVI_E2E_EXPECT_VWORLD_CANVAS=1 npm -w @pinvi/web run test:e2e -- trip-detail.e2e.ts --workers=1`
  → 11 passed.
- N150 Docker runner
  `PINVI_E2E_EXPECT_VWORLD_CANVAS=1 npm -w @pinvi/web run test:e2e -- trip-detail.e2e.ts trip-mutations.e2e.ts trip-attachment.e2e.ts --workers=1`
  → 15 passed.
- 스크린샷 생성 및 확인:
  `01-desktop-feature-map.png`, `02-desktop-poi-dialog.png`, `03-mobile-longpress-poi-dialog.png`.
- 로컬 `git diff --check` 통과.

**발견**:

- Next web build는 workspace 기준으로 env 파일을 읽으므로 root `.env`의 `NEXT_PUBLIC_VWORLD_API_KEY`를
  `apps/web/.env.local`로 복사해야 실제 VWorld canvas가 뜬다. 값은 출력하지 않았고 파일은 ignore 대상이다.
- MapLibre `contextmenu`만으로는 Playwright 우클릭 재현이 안정적이지 않아, 지도 surface의 우클릭
  mouse down에서도 좌표를 계산하도록 보강했다.

**다음**: PR을 생성해 머지한다.

## 2026-07-10 (codex) — 여행 상세 Day Plan 문구·날씨 API 정합성 정리

**작업**: 사용자 지시에 따라 여행 상세 Day Plan의 weather 조회 기준을 `kor-travel-map` 최신 API에
맞추고, 중복/빈 안내 문구와 모바일 상세 상단/지도 겹침을 정리했다.

**변경**:

- `packages/api-client`의 `featureApi.weather`가 optional `asof` query를 보낼 수 있게 했다.
- `TripWeatherSummary`는 여행 일자 기준 `YYYY-MM-DDT23:59:59+09:00`를 `asof`로 넘겨 날씨를 조회한다.
- Day Plan의 `일정 레이어`, `지도 레이어`, `등록된 장소가 없습니다` 계열 문구를 제거하고, 지도 하단
  chip 문구를 `일 표시`/`장소 N곳`으로 바꿨다.
- 일자 이름 변경은 inline input 대신 별도 팝업에서 처리한다.
- 일자 추가 전 날짜 형식, 종료일 역전, 기간 초과, 중복 day index를 검증한다.
- 모바일 상세 드로어의 `편집`/`일자 추가`/`TripActions`를 최상단으로 올리고, 상단 제목/상태 영역과
  검색 overlay 위치를 조정했다.
- 일자별 이름 변경·삭제 버튼을 텍스트 없는 아이콘 버튼으로 바꿔 일자 제목 오른쪽에 정렬했다.
- 날짜/장소 파일 업로드 버튼을 아이콘 버튼으로 바꾸고, 파일 목록을 기본 닫힘 상태의 접힘 목록으로
  변경했다.
- 여행 상세 지도 마커를 약 2/3 크기인 27px로 줄이고, CSS mask 의존 대신 `PinMarker` 위에 maki SVG
  이미지를 올려 아이콘이 실제 보이도록 했다. `alert`/`camera`/`walking`은 Maki 8.0.0의 존재하는
  아이콘으로 alias 처리했다.
- 관련 Web e2e와 API 통합 테스트 기대값을 갱신했다.
- `CHANGELOG.md` Unreleased에 사용자 가시 변경을 기록했다.

**검증**:

- 로컬 `git diff --check` 통과.
- 로컬 `apps/api/.venv/bin/ruff check apps/api/tests/integration/test_features_api.py` 통과.
- 로컬 `apps/api/.venv/bin/python -m py_compile apps/api/tests/integration/test_features_api.py` 통과.
- 로컬
  `PATH="$PWD/apps/api/.venv/bin:$PATH" apps/api/.venv/bin/python -m pytest -s apps/api/tests/integration/test_features_api.py::test_weather_maps_flat_metrics -q`
  → 1 passed.
- N150 Docker runner 임시 worktree에서 `npm -w @pinvi/web run build` 통과.
- N150 Docker runner 임시 worktree에서
  `PLAYWRIGHT_BASE_URL=http://127.0.0.1:12855 npm -w @pinvi/web run test:e2e -- trip-detail.e2e.ts trip-mutations.e2e.ts trip-attachment.e2e.ts --workers=1`
  → 14 passed.
- N150 모바일 스크린샷 4장(`01-mobile-map.png`, `02-mobile-drawer.png`,
  `03-mobile-day-title-dialog.png`, `04-mobile-files-collapsed.png`)을 생성해 확인했다. summary에서 marker
  `27 x 40.5`, maki `swimming` `naturalWidth=15`, 하단 chip/attribution 비겹침, 파일 목록 기본 접힘을
  확인했다.

**발견**:

- 인접 `kor-travel-map` 저장소의 최신 weather endpoint는 `GET /v1/features/{feature_id}/weather?asof=...`
  형태이며, 응답 shape은 기존 Pinvi `FeatureWeatherCardSchema`와 맞는다.
- 이 worktree에는 Web `node_modules`가 없고 `/mnt/f` 여유 공간이 약 250MB라 로컬 `npm ci`가
  `ENOSPC`/`EIO`로 실패했다. 생성된 partial `node_modules`는 삭제했다. N150에서는 Docker runner의
  `npm ci`, build, targeted e2e가 통과했다.
- N150 운영 checkout은 clean `main`으로 유지했고, 검증용 임시 detached worktree, patch, 임시 VWorld key
  파일은 실행 후 삭제했다.

**다음**: PR을 생성해 머지한다.

## 2026-07-09 (codex) — Day Plan inline 파일·날씨·모바일 선택 개선

**작업**: 여행 상세 Day Plan에서 일자 생성, 장소 선택, 날짜/장소별 파일, 날짜 기반 날씨 표시, 모바일
공간 사용 문제를 함께 정리했다.

**변경**:

- Day Plan 헤더와 빈 상태에 `일자 추가` 버튼을 추가해 여행 날짜가 비어 있어도 새 일자를 만들 수 있게
  했다.
- `TripAttachments`에 compact 모드를 추가하고, Day Plan의 날짜별/장소별 영역에 업로드·목록·삭제
  UI를 노출했다.
- `TripWeatherSummary`를 추가해 feature weather metric 중 day date와 맞는 현재 날씨·예보·미세먼지만
  표시한다. 날짜가 없거나 부합 metric이 없으면 렌더링하지 않는다.
- 모바일 상세 드로어에서 장소를 누르면 선택 상태를 지도에 반영하고 드로어를 닫아 지도 위치 변화를
  바로 볼 수 있게 했다.
- Day Plan 요약 카드와 일자/장소 카드의 테두리·여백을 줄여 모바일 공간 점유를 낮췄다.
- `trip-detail.e2e.ts`에 날짜 없는 일자 생성, inline 날짜/장소 파일·날씨, Samsung Internet 모바일
  장소 선택 회귀 테스트를 추가했다.

**검증**:

- 로컬 `git diff --check` 통과.
- N150 `npm -w @pinvi/web run typecheck` 통과.
- N150 `npm -w @pinvi/web run build` 통과.
- N150 Playwright `trip-detail.e2e.ts` 9 passed. 12805에 배포 컨테이너가 떠 있어 branch code 검증은
  임시 Next 서버 `PLAYWRIGHT_BASE_URL=http://127.0.0.1:12855`로 실행했다.

**다음**: PR을 생성해 머지하고 N150에 배포한다.

## 2026-07-09 (codex) — 여행 목록 예정/지난 탭 정렬

**작업**: 여행 목록을 앞으로 예정된 여행 순서대로 표시하고, 지난 여행은 별도 탭에서 관리하도록
정리했다. 같은 날짜의 여행은 여행명 오름차순으로 정렬한다.

**변경**:

- `TripDashboard` 기본 탭을 `예정`으로 바꾸고 `전체` 탭을 제거했다.
- 각 탭의 목록은 `start_date`/`end_date` 오름차순으로 정렬하고, 날짜가 같으면 한국어 여행명
  오름차순으로 정렬한다.
- 날짜가 없는 초안은 예정 탭의 날짜 있는 여행 뒤에 제목순으로 표시한다.
- `trips-dashboard.e2e.ts`에 예정/지난 탭 분리와 날짜/제목 정렬 회귀 테스트를 추가했다.
- `CHANGELOG.md` Unreleased에 사용자 가시 변경을 기록했다.

**검증**:

- 로컬 `git diff --check` 통과.
- N150 `npm -w @pinvi/web run typecheck` 통과.
- N150 `npm -w @pinvi/web run build` 통과.
- N150 Playwright `trips-dashboard.e2e.ts` 4 passed.

**다음**: PR을 생성해 머지하고 N150에 배포한다.

## 2026-07-08 (codex) — 모바일 여행 상세 지도 우선 레이아웃 압축

**작업**: N150 배포본을 Samsung Internet 모바일 UA로 캡처해 보니 모바일 분기는 적용됐지만, 전역 앱
헤더와 상세 상단 정보가 커서 지도 화면이 충분히 우선되지 않았다. 사용자 지시에 따라 모바일 상세를
지도 중심 화면으로 더 압축했다.

**변경**:

- `AppShell`에서 모바일 웹 + `/trips/{uuid}` 상세 경로일 때만 전역 사용자 메뉴와 main padding을
  제거한다. `/trips` 목록과 PC 웹은 기존 shell을 유지한다.
- 모바일 웹 판정은 폭/모바일 UA뿐 아니라 touch + coarse pointer 조건도 함께 본다.
- `TripDetail` 모바일 루트를 `100svh` 풀스크린 지도 surface로 바꾸고, 뒤로가기·패널 열기·레이어 추가
  아이콘만 담은 compact overlay를 지도 위에 띄운다.
- 상세 탭, 실시간 상태, 편집/복사/삭제 액션은 모바일 드로어 내부로 옮겨 닫힌 상태의 지도 영역을
  최대화한다.
- `trip-detail.e2e.ts`의 Samsung Internet 케이스가 전역 사용자 메뉴 제거, compact top panel 높이,
  지도 surface 상단 배치를 검증하도록 보강했다.

**검증 예정**:

- N150: Web typecheck/build
- N150 Playwright: `trip-detail.e2e.ts`
- PR/GitHub Actions

**다음**: PR 생성 후 머지하고 N150에 배포한다.

## 2026-07-08 (codex) — Samsung Internet 모바일 웹 레이아웃 판정 보강

**작업**: Samsung Internet에서 여행 목록/상세가 PC 레이아웃처럼 보이는 문제를 전체 재점검했다.
`/m/...` 같은 별도 모바일 URI는 만들지 않고, 같은 URI에서 모바일 브라우저/모바일 폭이면 모바일
레이아웃을 선택하도록 보강하는 방향으로 진행한다.

**변경**:

- `useMobileWebLayout` hook을 추가해 `max-width: 1023px` 또는 모바일 브라우저 UA를 모바일 웹
  레이아웃으로 판정한다.
- `/trips`는 hook 판정이 모바일이면 지도 섹션을 숨기고 목록 + 접이식 생성 폼 구조를 유지한다.
- `/trips/[tripId]`는 hook 판정이 모바일이면 `lg:grid`/`lg:flex` 데스크톱 class를 제거해 상세 패널을
  기본 숨김 + 왼쪽 드로어로 유지한다.
- Samsung Internet Android UA + 넓은 layout viewport 조건에서 목록/상세 모바일 레이아웃을 검증하도록
  e2e를 보강했다.

**검증 예정**:

- 로컬: `git diff --check`
- PR/GitHub Actions: `lint-typecheck-build`, `e2e`

**다음**: PR 생성 후 머지한다.

## 2026-07-08 (codex) — `/trips` 모바일 목록 우선 레이아웃

**작업**: 사용자 지시에 따라 모바일 웹의 여행 목록 페이지에서 지도를 숨기고, Samsung Internet에서도
모바일 viewport가 명시적으로 적용되도록 보강했다. PC 웹은 `/trips` 지도 + 관리 패널 레이아웃을
유지한다.

**변경**:

- `TripDashboard`에서 지도 섹션은 `lg` 이상에서만 노출하고, 모바일에서는 여행 목록을 기본 노출한다.
- 모바일의 새 여행 생성 폼은 기존 `관리 열기` 버튼으로 필요할 때만 연다.
- root viewport metadata에 `width=device-width`, `initial-scale=1`, `viewport-fit=cover`를 명시했다.
- `trips-dashboard.e2e.ts`에 Samsung Internet Android UA + 412px viewport에서 지도 숨김, 목록 기본 노출,
  관리 폼 토글을 검증하는 케이스를 추가했다.

**검증 예정**:

- 로컬에서는 `git diff --check` 중심으로 확인한다.
- 빌드/평가와 Playwright 검증은 PR/GitHub Actions 및 N150 배포 절차에서 확인한다.

**다음**: PR 생성 후 머지하고 N150에 배포한다.

## 2026-07-08 (codex) — 여행 상세 모바일 웹 드로어 레이아웃 보강

**작업**: 사용자 지시에 따라 여행 상세 페이지의 모바일 웹 레이아웃을 지도 중심으로 조정했다.
PC 웹은 기존 좌측 패널 + 우측 지도 구조를 유지하고, 모바일 웹에서는 상단 메뉴만 남긴 뒤 상세
패널을 필요할 때 지도 위 왼쪽 드로어로 열도록 바꿨다.

**변경 파일**:

- `apps/web/components/trips/TripDetail.tsx` — 모바일 상세 패널을 문서 흐름에서 빼고 지도 위
  absolute 드로어로 표시. 상단 버튼 메뉴는 모바일에서 한 줄 가로 스크롤로 유지.
- `apps/web/e2e/trip-detail.e2e.ts` — 모바일 viewport에서 기본 패널 숨김과 왼쪽 드로어 overlay
  위치를 검증하는 mock e2e 추가.

**검증**:

- `npm -w @pinvi/web run typecheck` 통과.
- `git diff --check` 통과.
- `npm -w @pinvi/web run test:e2e -- trip-detail.e2e.ts --workers=1`은 테스트 본문 진입 전
  Playwright `webServer` 준비 180초 timeout으로 실패했다. 이후 사용자 지시에 따라 로컬
  `next build`는 중단했고, 남은 빌드/평가는 로컬에서 진행하지 않았다.

**주의**:

- `/mnt/f` 용량 0 상태에서 시작해 재생성 캐시(`apps/web/.next`, Playwright 결과, mypy/ruff cache,
  깨진 `.codegraph`)만 삭제했다. 삭제 후 약 1.3GB 여유가 생겼다.
- CodeGraph 인덱스는 최초 `disk I/O error`로 조회/동기화가 실패했고, 캐시 삭제 후 `Not initialized`
  상태다. 이번 변경의 영향도 평가는 인덱스 기반으로 완료하지 못했다.

**다음**: N150 기준 빌드/평가 정책에 맞춰 여행 상세 모바일 웹 드로어 e2e를 다시 검증한 뒤 PR을
정리한다.

## 2026-07-07 (codex) — 모바일 업로드 / 지도 패널 레이아웃 수정

**작업**: Samsung Internet 파일 업로드 실패, MIME 오류 메시지, 업로드 파일 클릭 시 `127.0.0.1` URL
노출, PC 지도 빈 화면 가능성, 모바일 지도 우선 레이아웃을 정리했다.

**수정**:

- Storage URL 발급을 브라우저용 API 프록시로 전환했다. `/storage/upload-urls`는
  `/storage/uploads/{token}`, 다운로드 URL endpoint들은 `/storage/downloads/{token}`을 반환한다.
- API 프록시 URL은 reverse proxy의 `X-Forwarded-Proto`/`X-Forwarded-Host`를 반영해 공개 HTTPS
  화면에서 `http://pinvi-api...` mixed content 업로드 차단이 나지 않게 했다.
- API 프록시 token은 HMAC 서명과 만료, method, bucket/key, content-type, content-length를 검증하고
  API가 RustFS 내부 endpoint로 PUT/GET을 중계한다.
- MIME 미허용 오류 메시지를 `업로드 가능한 파일 형식은 ...입니다.` 형태로 정리하고, frontend API
  client가 non-JSON 오류도 사람이 읽는 `ApiError`로 처리하게 했다.
- `@pinvi/domain` 업로드 헬퍼가 `File.type`이 비어 있을 때 확장자로 MIME을 추론한다. 여행 첨부,
  Admin 추천 여행 첨부, 사용자/관리자 아바타에 적용했다.
- 여행 상세 왼쪽 패널 접기, 모바일 기본 패널 숨김, `/trips` 모바일 관리 패널 숨김/지도 높이 확대를
  적용했다. `TripMapView` flush 모드의 데스크톱 최소 높이 fallback도 유지했다.

**검증**:

- `python3 -m py_compile` 수정 API 파일 통과.
- `apps/api/.venv/bin/python -m ruff check ...` 통과.
- `cd apps/api && .venv/bin/python -m pytest tests/unit/test_request_url.py tests/unit/test_storage_keys.py -q -s`
  → 13 passed.
- `cd apps/api && PATH="$PWD/.venv/bin:$PATH" .venv/bin/python -m pytest ...` 관련 통합 테스트 3개
  → 3 passed.
- `npx tsc --noEmit --pretty false --project packages/domain/tsconfig.json` 통과.
- `npx tsc --noEmit --pretty false --project packages/api-client/tsconfig.json` 통과.
- `npm --workspace @pinvi/web run typecheck` 통과.
- `npm --workspace @pinvi/web run test:e2e:live-mutating:list -- trip-upload-layout-live-mutating.live.ts`
  → 1 test listed.
- N150 배포 smoke: API `/health`, `/health/db`, Web `/` 200.
- N150 Docker Playwright runner:
  `PINVI_LIVE_ATTACHMENT_E2E=1 npm -w @pinvi/web run test:e2e:live-mutating -- trip-upload-layout-live-mutating.live.ts --workers=1`
  → 1 passed.
- `git diff --check` 통과.

**주의**:

- `npm --workspace @pinvi/domain test -- upload.test.ts`는 Rollup optional native package
  `@rollup/rollup-linux-x64-gnu` 누락으로 Vitest 시작 전에 실패했다.

**다음**: PR을 생성하고 머지한다.

## 2026-07-03 (codex) — `/trips` 지도 중심 화면과 draft 저장 수정

**작업**: 사용자 지시에 따라 `/trips` response shape mismatch, VWorld key 누락, draft 저장 UX, 여행
기간보다 많은 일자 추가, 지도 중심 레이아웃을 한 번에 정리했다.

**변경**:

- envelope meta의 `total/page/limit/version/has_more`가 `null`일 수 있게 schema/client 타입을 완화했다.
- `/trips`를 지도 중심 화면으로 바꾸고, trip detail의 POI를 모아 전체 지도에 표시한다.
- 날짜 없는 draft 여행 저장을 허용하고 `초안 저장` 버튼과 성공 메시지를 추가했다.
- 기간이 있는 trip은 API와 Web 모두 기간보다 큰 day index 추가를 차단한다.
- Pinvi web Docker build/runtime에 `NEXT_PUBLIC_VWORLD_API_KEY`를 전달하도록 Dockerfile, app compose,
  dev-up, runbook을 보강했다.

**N150**:

- `kor-travel-docker-manager` `.env`에서 VWorld key 길이를 확인하고 `PINVI_VWORLD_API_KEY`도 같은 길이로
  보강했다. 값은 출력/문서화하지 않았다.
- 운영 정본 compose의 `pinvi-web` service가 `NEXT_PUBLIC_VWORLD_API_KEY`를 build arg/runtime env로
  전달하지 않아 web env length가 0이었다. N150 운영 compose에 해당 env 전달을 반영하고 web을 재빌드했다.
- 재빌드 후 API/Web/Dagster smoke와 web/api VWorld env length 확인을 통과했다.

**검증**:

- Web/schema/client typecheck 통과.
- API trips integration file 22 passed.
- Next production build 통과.
- N150 deploy smoke: API health/db, Web `/trips`, Dagster `/server_info` 통과.
- N150 Docker runner `trips-dashboard.e2e.ts` 2 passed.

**주의**:

- 최초 `ktdctl pinvi --build`는 Pinvi 컨테이너를 재생성했지만 마지막 geo data check가 빈 `/data/juso`로
  exit 1을 반환했다. Pinvi smoke와 `/trips` e2e는 이후 통과했다.
- 배포 web 대상 `trip-detail.e2e.ts`는 live auth redirect 때문에 기존 mock 테스트가 실패한다. 이번
  `/trips` 검증은 dashboard e2e와 API integration으로 닫았다.

**다음**: PR 머지 후 운영 compose 정본의 Pinvi web VWorld env 전달이 배포 관리 저장소에도 남아 있는지
확인한다.

## 2026-07-01 (codex) — T-273 local mutating smoke + backup root fix

**작업**: T-273의 mutating blocker가 repo/local dev에서 닫히는지 확인하고, backup snapshot local
실행 실패를 수정했다.

**확인**:

- local dev API/Web을 기동했고 N150 Docker Playwright runner를 사용했다.
- `live-mutating` list는 `Total: 2 tests in 2 files`.
- `trip-realtime-live-mutating.live.ts`는 local dev에서 1 passed.
- `admin-backup-live-mutating.live.ts`는 최초 503으로 실패했다.

**수정**:

- `apps/api/app/services/backup_service.py`의 `repo_root()`가 local monorepo에서 `apps/api`를 먼저
  반환해 `apps/api/scripts/backup-db.sh`를 찾던 문제를 수정했다.
- monorepo root는 `package.json` + `scripts/backup-db.sh`로 우선 판별한다.
- Docker image처럼 API package root만 있는 배치는 기존 `pyproject.toml` + `app/` fallback을 유지한다.
- `apps/api/tests/unit/test_backup_service.py`의 repo root 테스트를 새 기준으로 갱신했다.

**검증**:

- `ruff format --check` / `ruff check` 대상: backup service + unit test.
- `tests/unit/test_backup_service.py` 11 passed.
- N150 Docker runner local dev `trip-realtime-live-mutating.live.ts` 1 passed.
- N150 Docker runner local dev `admin-backup-live-mutating.live.ts` 1 passed.
- `npm run dev:down` 후 dev 포트 clear.

**다음**: PR 머지 후 geofence 운영 설정 준비 여부를 확인한다. 전용 staging Web/API는 release evidence
재실행 조건으로 남긴다.

## 2026-07-01 (codex) — T-273 release gate blocker 정리

**작업**: full live e2e를 지금 다시 실행할 필요가 있는지에 대한 판단을 T-273 runbook과 Sprint 6
계획에 반영했다.

**변경**:

- `docs/runbooks/v100-live-gate.md`에 2026-07-01 현재 상태 표를 추가했다.
- `docs/execplan/sprint6-v1.0-plan.md`에 local/fallback smoke 통과와 full live defer 판단을 반영했다.
- `docs/tasks.md`의 T-273 문구를 남은 blocker 중심으로 좁혔다.
- `docs/resume.md`에 다음 에이전트용 판단과 남은 blocker를 기록했다.

**판단**:

- 지금 full live e2e 반복 실행은 필요하지 않다.
- Admin read-only full catalog, local/fallback smoke, MCP live, perf/security smoke, restore staging drill은 이미
  통과 근거가 있다.
- 남은 T-273 blocker는 geofence 운영 설정과 전용 staging Web/API 준비다. 둘 다 repo 코드가 아니라
  외부 운영 상태다.

**검증**:

- `npx prettier --check docs/tasks.md docs/runbooks/v100-live-gate.md docs/execplan/sprint6-v1.0-plan.md`
- `git diff --check`
- `PINVI_V100_LIVE_GATE=1 scripts/verify-v100-live-gate.sh plan admin-live-list live-mutating-list geofence mcp restore-staging perf security`

**다음**: 문서 PR을 머지한 뒤 T-273 외부 blocker 준비 여부를 확인한다. 준비 전에는 full live e2e를
반복하지 않는다.

## 2026-07-01 (codex) — T-122 Naver/Kakao OAuth provider 구현

**작업**: 기존 Google OAuth 안전 매칭을 provider 공통 흐름으로 일반화하고 Naver/Kakao OAuth를 추가했다.

**변경**:

- `apps/api/app/services/oauth_google.py`를 Google 호환 wrapper를 유지한 provider 공통 service로 확장했다.
- `/auth/oauth/{provider}/start`, `/link`, `/callback`, `DELETE /auth/oauth/{provider}` 라우터를
  Google/Naver/Kakao 공통으로 열었다.
- Naver 신규 user는 `pending_verification`으로 생성하고 Pinvi 인증 메일을 발송한다.
- Kakao 신규 user는 `kakao_account.is_email_valid && is_email_verified`가 참일 때만 active로 만든다.
- Web 로그인/프로필 UI와 `@pinvi/api-client`에 provider 공통 OAuth 호출을 추가했다.
- `.env.example`, `docs/api/auth.md`, `docs/integrations/social-login.md`를 T-122 구현 기준으로 갱신했다.

**검증**:

- `ruff format --check` / `ruff check` 대상: OAuth router/service/test
- `cd apps/api && UV_LINK_MODE=copy uv run --extra dev python -m mypy --strict app`
- `tests/integration/test_oauth_google.py` 25 passed
- `tests/integration/test_mobile_oauth_api.py` 11 passed
- `npm -w @pinvi/web run typecheck`
- `npm -w @pinvi/api-client run typecheck`
- OAuth 관련 docs/client/Web 파일 Prettier check
- N150 Docker runner: `npm -w @pinvi/web run test:e2e -- e2e/oauth-account-match.e2e.ts --workers=1` 2 passed
- `npm -w @pinvi/web run lint`는 `next lint` deprecation 경고 후 90초 이상 무출력 상태라 중단했다.

**결과**: PR #370을 squash merge했다. merge commit은 `55040865`다.

**다음**: `tasks.md` cleanup PR을 머지한 뒤 release gate backlog로 복귀한다.

## 2026-07-01 (codex) — T-273 local fallback smoke 확인

**작업**: full live e2e가 지금 필요한지 재판단하고, 현 시점에 필요한 local/fallback smoke evidence를
정리했다.

**확인**:

- local dev DB를 Alembic head까지 migration했다.
- bootstrap admin env는 문서와 shell history에 값을 남기지 않는 방식으로 주입했다.
- `npm run dev:up` 후 API `/health`와 Web `/admin/login` 응답을 확인했다.
- 현재 세션에는 N150 alias/config가 없어 Playwright는 Windows fallback으로만 확인했다.
- Windows fallback Admin live login smoke는 1 passed.
- Windows fallback `PINVI_ADMIN_LIVE_CASE_LIMIT=1` catalog slice는 8 passed.
- `PINVI_ADMIN_LIVE_CASE_LIMIT=200` smoke는 full live e2e가 지금 필요하지 않다는 판단에 따라
  의도적으로 중단했다. 중단 전 33/207 tests가 통과했다.
- `npm run dev:down` 후 `12801/12802/12805`가 모두 free 상태임을 확인했다.

**판단**: 지금은 full live e2e를 실행하지 않는다. full catalog는 release gate 또는 N150/live env가
준비된 시점에 재개하고, 현재 PR은 smoke 근거와 실행 기준만 남긴다.

**다음**: PR 머지 후 T-122 Naver/Kakao OAuth provider 구현으로 이동한다.

## 2026-07-01 (codex) — T-273 local dev API dev-up 수정

**작업**: full catalog local fallback 확인 중 `scripts/dev-up.sh`의 API 프로세스가
`uv run uvicorn` console script를 찾지 못해 실패하는 원인을 수정했다.

**변경**:

- `scripts/dev-up.sh` API 시작 명령을 `uv run python -m uvicorn app.main:app ...`으로 변경했다.
- `docs/runbooks/local-dev.md`의 수동 backend dev 명령도 같은 방식으로 정정했다.

**검증**:

- `uv run python -m uvicorn --version` 성공.
- `bash -n scripts/dev-up.sh scripts/dev-down.sh`
- `npx prettier --check docs/runbooks/local-dev.md`
- `UV_LINK_MODE=copy npm run dev:up` 후 API `/health`와 Web `/admin/login` 모두 응답.
- `npm run dev:down` 후 `12801/12802/12805` free 확인.

**남은 제약**: API는 열리지만 local DB schema/env가 full catalog 실행 조건을 아직 충족하지 않는다.
outbox worker는 `email_queue.last_provider_event_id` 누락 warning을 남겼고 bootstrap admin password는
현재 API 실행 env에서 비활성으로 기록됐다.

## 2026-07-01 (codex) — T-273 Admin live matrix storage state 보강

**작업**: full catalog 실실행이 N150 alias/env와 live credential 부재로 막혀 있어, repo-side에서
credential 원문 없이 재개할 수 있는 실행 경로를 보강했다.

**변경**:

- `apps/web/e2e/admin-live-matrix.live.ts`의 full matrix fixture가
  `PINVI_ADMIN_LIVE_STORAGE_STATE`를 인증 state로 사용할 수 있게 했다.
- email/password가 있으면 기존처럼 주기적 UI login으로 storage state를 갱신한다.
- storage state만 제공된 경우 자동 갱신하지 않고, 세션 만료로 login 화면이 보이면 갱신 가능한
  credential이 필요하다는 오류를 낸다.
- `docs/runbooks/admin-live-e2e.md`, `docs/runbooks/v100-live-gate.md`, `docs/tasks.md`에 storage state
  경로와 한계를 기록했다.

**검증**:

- `npm -w @pinvi/web run typecheck`
- `npm -w @pinvi/web run test:e2e:admin-live:list` → `Total: 6343 tests in 5 files`
- `PINVI_ADMIN_LIVE_E2E=1 PINVI_ADMIN_LIVE_STORAGE_STATE=/tmp/pinvi-nonexistent-storage-state.json PINVI_ADMIN_LIVE_CASE_LIMIT=1 npm -w @pinvi/web run test:e2e:admin-live:list` → `Total: 8 tests in 5 files`
- `PINVI_ADMIN_LIVE_E2E=1 PINVI_ADMIN_LIVE_STORAGE_STATE=/tmp/pinvi-nonexistent-storage-state.json npm -w @pinvi/web run test:e2e:admin-live -- --grep "UI live case catalog" --workers=1` → 1 passed
- `npx prettier --check apps/web/e2e/admin-live-matrix.live.ts docs/tasks.md docs/runbooks/admin-live-e2e.md docs/runbooks/v100-live-gate.md`
- `git diff --check`

**다음**: PR 머지 후 N150 env 또는 fallback storage state가 준비되면 `admin-live-full`을 재개한다.

## 2026-07-01 (codex) — T-273 Admin full catalog 재개 시도

**작업**: 최신 사용자 지시에 따라 T-122 진입을 중단하고 T-273 Admin full catalog 재실행을 먼저
확인했다.

**확인**:

- 브랜치: `agent/codex-t273-infra-blockers`는 최신 `origin/main`과 동일하고 worktree는 clean.
- 열린 PR: #212 문서 PR만 확인.
- N150: 현재 Linux 세션에는 SSH alias/config가 없어 호스트명 해석 단계에서 실패했다.
- Windows fallback: `cmd.exe`에서는 Node/NPM이 동작하지만 `PINVI_ADMIN_LIVE_*` 실행 env가 없다.
- catalog list: Windows fallback에서 `npm -w @pinvi/web run test:e2e:admin-live:list`를 실행해
  `6343 tests in 5 files`를 재확인했다.
- local dev fallback: `npm run dev:up`은 Web/Dagster를 열었지만 API는 `12801`에 2분 이상 응답하지
  않았다. `npm run dev:down`으로 `12801/12802/12805`를 정리했다.

**결론**: 현재 세션만으로는 full catalog browser run을 실질 실행할 수 없다. N150 실행 env 또는
Windows fallback `PINVI_ADMIN_LIVE_*` env가 준비되면 `admin-live-full`을 재개한다.

## 2026-07-01 (codex) — T-273 staging/mutating blocker 재확인

**작업**: PR #364 merge 후 T-273 잔여 mutating Playwright를 운영 public DB가 아닌 local dev/staging으로
닫을 수 있는지 확인했다.

**확인**:

- 고정 dev 포트 `12801`, `12805`, `12802`는 비어 있었다.
- `npm run dev:up` 실행 결과 Web과 Dagster는 기동했지만 API는 2분 동안 `12801`을 열지 못했다.
  로그상 `uv run` dependency/import 단계에서 멈춘 상태였고, direct `.venv/bin/python -c 'from app.main import app'`
  도 15초 timeout으로 끝났다.
- `npm run dev:down`으로 pid와 잔여 포트를 정리했고 `12801`, `12805`, `12802`는 free 상태로 복구했다.

**판단**: mutating Playwright는 계속 전용 staging Web/API blocker로 둔다. 운영 public DB 대상 실행은
runbook 원칙에 맞지 않으므로 실행하지 않았다.

**다음**: docker-manager/edge proxy geofence 설정이 가능하면 N150 geofence smoke를 먼저 닫고,
불가하면 staging Web/API 준비 task로 분리한다.

## 2026-07-01 (codex) — T-273 geofence env passthrough 보강

**작업**: T-273 geofence blocker 중 Pinvi repo에서 닫을 수 있는 compose/env 템플릿 누락을 보강했다.

**변경**:

- `infra/docker-compose.app.yml`의 `app-api`에 `PINVI_GEOFENCE_*` env passthrough를 추가했다.
- `infra/.env.prod.example`에 ADR-018 geofence placeholder와 안전 주의사항을 추가했다.
- `docs/runbooks/docker-app.md` 운영 env 예시에 geofence 기본값과 `BLOCK_UNKNOWN` 주의사항을 추가했다.
- `docs/tasks.md` 선점 브랜치를 현재 geofence 브랜치로 갱신했다.

**남은 차단**: N150 실제 배포는 `kor-travel-docker-manager` compose가 별도 정본이므로 같은 env
passthrough를 그쪽에도 반영해야 한다. 또한 edge proxy가 `CF-IPCountry`와 trusted signal을 API로
전달하는지 확인하기 전에는 운영에서 `PINVI_GEOFENCE_BLOCK_UNKNOWN=true`로 전환하지 않는다.

**다음**: 이 PR을 머지한 뒤 docker-manager/edge proxy 설정을 적용할 수 있으면 N150에서
`scripts/verify-geofence.sh`로 KR health 200 / US root 451 / health bypass 200을 확인한다.

## 2026-07-01 (codex) — T-273 restore staging drill 완료

**작업**: T-273 잔여 gate 중 `restore-staging` phase를 N150 staging Postgres에서 실행했다.

**변경**:

- `scripts/verify-v100-live-gate.sh`에 `PINVI_V100_RESTORE_DOCKER_RUNNER=1` 옵션을 추가했다.
  대상 host에 `pg_restore` / `psql`이 없으면 `postgres:16-alpine` 같은 PostgreSQL image를 일회성
  runner로 사용한다.
- `docs/runbooks/v100-live-gate.md`에 Docker restore runner 실행 예시를 추가했다.
- `docs/tasks.md`, Sprint 6 plan, resume를 restore staging drill 완료와 남은 blocker 기준으로 갱신했다.

**검증**:

- N150 checkout: `4942ec3`로 fast-forward.
- N150 `verify-v100-live-gate` restore Docker runner: 최신 snapshot basename 기준 checksum verified,
  `pg_restore --list` OK, restore success, users `7`, trips `5`, admin audit log `1`, audit chain `valid`,
  rollback precheck guard `schema_unchanged`, complete success.
- host에는 `pg_restore` / `psql`이 없어 Docker runner 방식으로 실행했다.

**다음**: T-273 잔여 blocker는 운영 geofence 설정(`PINVI_GEOFENCE*` + trusted country-header source)
적용 후 US root 451 확인, 그리고 전용 staging Web/API 준비 후 mutating Playwright phase 실행이다.

## 2026-06-30 (codex) — T-273 Admin full catalog + MCP live 검증

**작업**: PR #361 머지 후 최신 main 기준으로 T-273 `v1.0.0` live gate 실제 실행을 이어서 진행했다.

**변경**:

- `admin-live-matrix.live.ts`에 `PINVI_ADMIN_LIVE_CASE_START` /
  `PINVI_ADMIN_LIVE_CASE_END`를 추가해 full catalog를 1-based inclusive 범위로 재개할 수 있게 했다.
- `scripts/verify-mcp.sh`의 Bash 기본값 expansion 문제를 수정했다. 기존 `${3:-{}}`가 POST JSON 뒤에
  `}`를 하나 더 붙여 live MCP POST가 422가 되던 문제다.
- `scripts/verify-geofence.sh` 기본 health path를 운영 API의 `/health`에 맞췄다.
- `docs/tasks.md`, Sprint 6 plan, Admin live / v100 live gate runbook에 재개 범위와 차단 상태를 기록했다.

**검증**:

- Admin live full catalog: N150 Docker runner와 N150 host browser가 각각 runtime 문제로 차단되어
  Windows runner fallback을 사용했다. `CASE_LIMIT=200` smoke `207 passed`, `[0201]` `8 passed`,
  `[0202]..[6336]` 장시간 구간 `6141 passed` + transient `[1755]` 1건, focused rerun `[1755]`
  `8 passed`로 matrix `[0001]..[6336]`을 모두 닫았다.
- catalog list 재개 검증: `PINVI_ADMIN_LIVE_CASE_START=201` → `6143 tests in 5 files`,
  `PINVI_ADMIN_LIVE_CASE_START=201 PINVI_ADMIN_LIVE_CASE_END=203` → `10 tests in 5 files`.
- MCP live phase: 운영 내부 API에서 일회성 token 발급 → `GET /mcp/tools`, `POST list_trips`,
  `POST search_features` 통과 → token 회수 확인.
- geofence live phase: 운영 API에 `PINVI_GEOFENCE*` env가 없어서 KR health 200 / US root 404 /
  health bypass 200, `verify-geofence` exit 1. release 전 ADR-018 운영 설정 적용이 필요하다.
- `bash -n scripts/verify-mcp.sh scripts/verify-geofence.sh scripts/verify-v100-live-gate.sh`

**다음**: geofence 운영 설정과 전용 staging env가 준비되면 T-273 잔여 `geofence`,
`trip-realtime-mutating`, `backup-mutating`, `restore-staging` phase를 실행한다.

## 2026-06-30 (codex) — T-273 v1.0 live gate 실행 자산 1차

**작업**: `v1.0.0` E2E / live gate를 실제 실행하기 전에 phase wrapper와 runbook을 추가했다.

**변경**:

- `docs/tasks.md`에 T-273 선점 브랜치와 충돌 회피 범위를 기록했다.
- T-271 제거 기준에 맞춰 Sprint 6 문서의 Odroid 병행 운영 smoke를 v1.0 blocker에서 제외하고,
  N150 기준 gate로 정렬했다.
- `scripts/verify-v100-live-gate.sh`를 추가했다. 기본 phase는 read-only/list이며,
  `PINVI_V100_LIVE_GATE=1` 없이는 `run`을 거부한다.
- `docs/runbooks/v100-live-gate.md`를 추가해 read-only, mutating/staging, restore, perf/security phase와
  N150 우선 / Windows fallback 기록 기준을 분리했다.
- Admin live runbook의 catalog 수치를 최신 `6343 tests in 5 files` 기준으로 정정했다.

**검증**:

- `bash -n scripts/verify-v100-live-gate.sh`
- `scripts/verify-v100-live-gate.sh plan`
- guard 실패 확인: `scripts/verify-v100-live-gate.sh run admin-live-list` → exit 2
- `PINVI_V100_LIVE_GATE=1 scripts/verify-v100-live-gate.sh run admin-live-list live-mutating-list`
  → Admin live `Total: 6343 tests in 5 files`, live mutating `Total: 2 tests in 2 files`
- `git diff --check`

`shellcheck`는 현재 Linux 환경에 설치되어 있지 않아 실행하지 못했다. 실제 N150 Playwright smoke/full
gate는 이 PR merge 후 T-273 후속 phase로 진행한다.

**다음**: PR을 머지한 뒤 N150 기준 T-273 실제 gate phase를 순서대로 실행한다.

## 2026-06-30 (codex) — T-259 v0.2.0 release 완료

**작업**: `v0.2.0` release gate 문서를 최종 release 상태로 전환했다.

**변경**:

- `CHANGELOG.md`의 `v0.2.0` 후보 섹션을 release 섹션으로 확정했다.
- `docs/tasks.md`에서 T-259를 제거하고 `docs/tasks-done.md`로 이관했다.
- release gate, Sprint 5, resume/journal 문서를 tag/GitHub Release 생성 기준으로 갱신했다.

**검증**:

- PR #359 merge: Admin live full catalog evidence와 retry harness 보강 main 반영.
- release gate 핵심 증적: N150 smoke, backup snapshot, 최신 main API/Web evidence, Admin live
  200/2000, restore staging drill, full catalog `6343 tests in 5 files` 통과.

**다음**: T-273 — `v1.0.0` E2E / Live Gate.

## 2026-06-30 (codex) — T-259 Admin live full catalog 완료

**작업**: 보정된 Admin live full catalog(`6343 tests in 5 files`)를 N150 우선 실행 후 필요한
구간만 Windows fallback으로 완료했다.

**변경**:

- `admin-live-matrix.live.ts`에 login retry 횟수(`PINVI_ADMIN_LIVE_LOGIN_ATTEMPTS`)를 분리하고,
  generic login alert도 retry 대상에 포함했다.
- 장시간 catalog retry backoff를 case 단위로 상한 처리해 transient shell/auth 실패 재시도 시간을
  제한했다.
- `docs/tasks.md`, `CHANGELOG.md`, release gate/resume 문서를 full catalog 완료 기준으로 갱신했다.

**검증**:

- N150 Docker runner full catalog: `[0001]..[3672]` 진행 후 exit 137. OOM 근거 없음.
- N150 Docker runner targeted: `[3673|3674]` 2 passed.
- Windows fallback partition: `[3675]..[6335]` 완료. transient 실패는 focused rerun으로 모두 통과.
- 최종 focused rerun: `[1615|3412|3413|6232]` 4 passed.
- catalog list: `Total: 6343 tests in 5 files`.
- Web lint: 통과.

**다음**: `CHANGELOG.md` release 전환, `v0.2.0` tag/GitHub Release 생성.

## 2026-06-29 (claude) — codex PR 사후 리뷰 수정 21건 (#331-351 → PR #352-357)

**작업**: codex 6개 머지 PR 사후 리뷰 이슈 21건을 전부 수정·머지·close.

**방법**: ultracode 워크플로 — 6개 worktree 격리 에이전트가 영역별 구현 + 적대적 verify, 이후
메인 루프에서 PR→CI→merge(N150 미실행, CI 게이트만). verify가 잡은 보안헤더 회귀(미들웨어
except가 rollback 테스트를 깨뜨림)를 CI 실패 후 exception-handler 방식으로 직접 재수정.

**머지**: #352 notice-plan(reorder 2단계 + IntegrityError→409 + RBAC + FOR UPDATE), #353 category
(트리거 mig 0037 + zod refine + 무수정 override 방지), #354 security(500 exception handler), #355
integrity(dedupe-before-limit + tiebreaker), #356 etl-sql(실행 테스트 강화 + email-template 수렴),
#357 backup(다이얼로그 a11y).

**검증**: 6개 PR 모두 CI(api/web/etl + mock e2e) 통과. #331-351 전부 close.

**다음**: T-259 release / T-273·T-274.

## 2026-06-29 (codex) — T-259 Admin live full catalog 보정

**작업**: N150 Docker runner Admin live full catalog 1차 실패를 분석하고 live catalog를 보정했다.

**변경**:

- `/admin/category-mapping` sort case가 header label 대신 `AdminTable` column key를 사용하도록
  `upstream_icon`, `pinvi_marker`로 수정했다.
- production에서 404 비활성화되는 `/admin/seed`를 table/sort 대상에서 제외하고, live route는
  비활성 안내 또는 dry-run 화면 렌더를 확인하도록 바꿨다.
- live UI catalog 기대값을 6336 browser cases, 전체 list를 `6343 tests in 5 files`로 정렬했다.
- `docs/execplan/v020-release-candidate-gate.md`와 `docs/resume.md`에 1차 full run 실패와 targeted
  재검증 증적을 반영했다.

**검증**:

- N150 full catalog 1차: 6322 passed / 48 failed (14.2h, 보정 전)
- local catalog list: `Total: 6343 tests in 5 files`
- Web lint: 통과
- N150 targeted: seed route/nav + category mapping sort key + debug logs cascade 확인 17 passed
- N150 targeted: `features filter kind=route status=all issue=no q=admin` 2 passed

**다음**: 보정된 Admin live full catalog(`6343 tests in 5 files`)를 N150 Docker runner로 재실행한다.

## 2026-06-29 (codex) — T-259 v0.2.0 release gate 재개

**작업**: T-270 PR #330 머지 후 최신 main에서 T-259를 선점했다.

**확인**:

- 현재 열린 PR은 #212 `Update AGENTS.md`뿐이며 T-259 release gate와 직접 충돌하지 않는다.
- 최근 2일 inline review comments는 없었다. top-level PR comments는 GitHub Actions review reminder와
  작업자 검증 기록 위주라 신규 actionable blocker는 없다.
- 잔여 release blocker는 Admin live full catalog, `CHANGELOG.md` release 전환, `v0.2.0` tag/GitHub
  Release 생성이다.

**다음**: N150 Docker runner로 Admin live full catalog를 실행하고 결과를 release gate 문서에 반영한다.

## 2026-06-29 (codex) — T-270 성능 / 부하 / 보안 점검 완료

**작업**: T-270 성능 / 부하 / 보안 점검 산출물을 구현했다.

**변경**:

- API에 `SecurityHeadersMiddleware`를 추가해 `nosniff`, `Referrer-Policy`, `Permissions-Policy`,
  `X-Frame-Options`, API CSP를 적용했다. HSTS는 production/HTTPS에서만 적용한다.
- `tests/load/api_p95_latency.py`와 `tests/security/csp_cors_rate_limit.py`를 추가했다.
- `docs/runbooks/performance-security-gate.md`와 runbook index를 추가했다.
- `docs/tasks.md`에서 T-270을 제거하고 본 파일과 `tasks-done.md`로 이관했다.

**검증**: ruff, strict mypy, API unit/integration security targeted 27 passed, script `--help`,
`py_compile`, `git diff --check`.

**다음**: PR 머지 후 T-273 또는 T-259 release gate.

## 2026-06-29 (claude/codex) — T-266/T-286 완료처리 + T-291 잔여 종료

**작업**: T-266 MCP 외부 인터페이스 운영 실증, T-286 cross-track review gap closure, T-291 잔여
SQL/audit split 완료 상태를 최신 main 기준으로 정리했다.

**변경**: T-266 — `test_mcp_read_only_tool_scenario`(read-only tool 5종 + 404/422/회수 401, KTM client
stub), `scripts/verify-mcp.sh`, runbook §8(#326). T-286 — `legal-ops-review-gap-crosswalk.md` §6
closure 재감사(G-001~~044 + R-001~~009 머지 확인). T-291-etl-sql-tests(#327)도 closed로 반영해
R-005 잔여 표기를 제거했다.

**검증**: T-266 ruff/py_compile/bash -n OK + api CI 통과(#326 머지). T-286/#328 docs-only CI 통과.

**다음**: T-270 / T-273·T-274(릴리즈).

## 2026-06-29 (codex) — T-291 ETL SQL 실행 테스트 완료

**작업**: PR #273 사후 리뷰의 ETL SQL 실행 테스트와 audit retention 정책 분리를 완료했다.

**변경**:

- ETL 원시 SQL 상수를 `pinvi.etl.sql.outbox` / `pinvi.etl.sql.retention`으로 분리하고,
  ETL asset은 해당 상수를 import하도록 바꿨다.
- `pinvi_pii_retention`은 삭제 계정 PII, OAuth identity, verification/session/OAuth transient 후보만
  집계한다. `location_access_log`는 location archive asset/API summary 단독 책임으로 남겼다.
- Admin ETL/Retention API에 `audit_retention` summary를 추가했다. `admin_audit_log` PII 후보는
  90일 `append_only_cold_storage` 정책으로 집계하고, append-only 원장이므로 execute 결과에는
  `skipped_admin_audit_pii_over_retention` evidence만 남긴다.
- Pydantic/zod/Web Admin retention/ETL 화면과 e2e fixture, Admin API/ETL runbook/architecture 문서를
  같은 계약으로 갱신했다.
- `docs/tasks.md`에서 완료된 T-291 잔여 항목을 제거하고 본 파일과 `tasks-done.md`로 이관했다.

**검증**:

- API ruff targeted, API strict mypy targeted
- ETL ruff targeted, ETL pytest 전체 13 passed
- API integration `test_etl_sql_smoke.py`, `test_admin_etl_provider_sync_api.py`,
  `test_admin_retention_api.py` — 12 passed
- `packages/schemas`, `packages/api-client`, `apps/web` typecheck
- `apps/web` lint
- N150 Playwright Docker runner `admin-etl-provider-sync.e2e.ts` 2 passed,
  `admin-retention.e2e.ts` 1 passed

**다음**: PR 머지 후 최신 main에서 남은 Sprint 6 task를 다시 선점한다.

## 2026-06-29 (claude) — PR #227 지도 마커 튜닝 마무리 + T-268/T-269 완료처리

**작업**: codex PR #227(map marker tuning + viewport caching) 마무리 머지 + T-268/T-269 완료처리.

**변경**: #227을 main에 동기화(98커밋)·충돌 해소 — `FeatureMapView.tsx`(main resolveMarkerStyle +
PR featureKind 병합, isSelected 추출, weather→WeatherMarker, LRU+TTL viewport 캐시), `featureBounds`
(zoom별 bbox precision). docs(tasks/done/resume/journal)에 T-268(#323)·T-269(#324)·#227 완료 반영.

**검증**: lint clean, featureBounds vitest 6 pass, CI(lint-typecheck-build/e2e) 통과 후 머지.
로컬 typecheck의 vworld-map-web implicit-any는 벤더 타입 미해소 아티팩트(CI 신규 설치에서 해소).

**다음**: non-overlap backlog (T-266/T-270/T-286).

## 2026-06-29 (codex) — T-265 Admin notice plan 작성기 완료

**작업**: `/admin/notice-plans` 운영 작성기를 API/Web/Admin 문서까지 완료했다.

**변경**:

- `apps/api/app/api/v1/admin/notice_plans.py`, `apps/api/app/services/notice_plan.py`,
  `apps/api/app/schemas/notice.py`에 plan CRUD, `If-Match` version conflict, POI CRUD/reorder,
  soft delete, audit snapshot을 추가했다.
- `packages/schemas`와 `packages/api-client`에 Admin notice plan/POI create/update/reorder 및
  attachment client 계약을 추가했다.
- Web Admin에 `/admin/notice-plans` 목록/필터, 신규 생성, 편집, `NoticePoiEditor`,
  `NoticeAttachmentPanel`을 추가하고 sidebar/dashboard entry를 연결했다.
- `docs/tasks.md`에서 완료된 T-265를 제거하고 `tasks-done.md`로 이관했다. 사용자 지시에 따라 다음
  작업은 `T-291-etl-sql-tests`로 기록했다.
- `docs/api/admin.md`에 Admin notice plan CRUD/POI/reorder/첨부 계약을 추가했다.
- 로컬 `.env`의 RustFS bucket 값을 `pinvi-media`로 정렬했다.

**검증**:

- `ruff check` / `ruff format --check` (notice plan API/service/schema/tests)
- `python -m mypy --strict` (notice plan API/service/schema)
- `npm run typecheck --workspace packages/schemas`
- `npm run typecheck --workspace packages/api-client`
- `npm run typecheck --workspace apps/web`
- `npm run lint --workspace apps/web`
- `pytest test_admin_notice_plan_crud_api.py test_admin_curated_attachments_api.py test_admin_kor_travel_map_curated_import.py`
  — 8 passed
- `scripts/n150-playwright-runner.sh -- npm -w @pinvi/web run test:e2e -- admin-notice-plans.e2e.ts --workers=1`
  — 2 passed

**다음**: T-265 PR 머지 후 최신 main에서 T-291-etl-sql-tests를 진행한다.

## 2026-06-29 (claude) — T-287 Trip Day optimistic lock / conflict UX

**작업**: day rename/delete에 trip/POI와 동일한 정수 version optimistic lock(If-Match) 도입.

**변경**: migration 0036(`app.trip_days.version`), `models/trip_day.py`, `services/trip.py`
(update/delete_trip_day expected_version 검증+bump), `api/v1/trips.py`(If-Match + 409),
`schemas/trip.py`(TripDayResponse/TripViewDay version) + `trip_view_builder`, zod/api-client,
`TripDetail.tsx`(version 전달+충돌 reload 안내), mobile `edit.tsx` deleteDay version, 통합 테스트.

**검증**: api ruff/format clean(py_compile OK; pytest/mypy CI), web typecheck 신규 0 + mobile
typecheck pass + vitest(web 46 / domain 61) pass.

**다음**: backlog non-overlap task.

## 2026-06-29 (codex) — T-265 Admin notice plan 작성기 착수

**작업**: PR #322 문서 정리 머지 후 T-265 Admin notice plan 작성기 브랜치를 시작했다.

**변경**:

- `docs/tasks.md`에 T-265 Codex 선점과 충돌 회피 범위를 기록했다.
- `docs/resume.md`에 T-265 다음 작업과 병행 PR 회피 범위를 기록했다.

**발견**: 최근 inline PR review comment는 없고, 최근 issue comments는 대부분 MCP review reminder다.
열린 PR #321은 trip day optimistic lock 파일을 수정하므로 T-265에서 `trips` 영역은 건드리지 않는다.

**다음**: CodeGraph로 existing `/admin/notice-plans`, curated plan/POI, Web notice plan 흐름을 확인한 뒤
목록/생성/편집/POI editor 구현 범위를 확정한다.

## 2026-06-29 (codex) — T-113 / T-271 / T-272 / T-285 제거

**작업**: 사용자 지시에 따라 T-113, T-271, T-272, T-285를 열린 backlog에서 제거했다.

**변경**:

- `docs/tasks.md`에서 T-113, T-271, T-272, T-285를 제거했다.
- `docs/tasks-rule.md`에 AI companion 연동 시 신규 repo 신설 대신 기존 `kor-travel-concierge` API를
  활용하는 규칙을 추가했다.
- `docs/tasks-done.md`에 네 task를 "사용자 지시로 scope 제거" 아카이브로 추가했다.
- `docs/execplan/sprint6-v1.0-plan.md`와 `docs/sprints/SPRINT-6.md`의 남은 task/DoD 매핑에서
  T-113/T-271/T-272/T-285를 제거했다.
- `docs/decisions.md` ADR-020에 기존 `kor-travel-concierge` API 활용 amendment를 추가했다.

**병행 상태**: 열린 PR #321은 T-287 Trip Day optimistic lock / conflict UX, 열린 PR #227은 map
marker/tracking 문서 영역이고, T-291-etl-sql-tests는 `apps/etl/**`와 audit retention 정책 영역이다.
문서 정리 PR 머지 후 겹치지 않는 다음 task를 선점한다.

## 2026-06-29 (codex) — T-267 Backup/Restore UI hot-swap 완료

**작업**: 다음 개발 task 진입 전 task 추적 문서를 정리하고 T-267 Backup/Restore UI hot-swap을
완료했다.

**변경**:

- `docs/tasks.md`에서 반복 계획과 긴 task 설명을 줄이고 현재 선점, 충돌 회피, 열린 backlog만 남겼다.
- 반복 체크리스트와 `tasks.md` 금지 항목은 `docs/tasks-rule.md`로 옮겼다.
- Web restore dialog에 snapshot 파일명 직접 입력 확인, Escape/backdrop/focus trap, 실행 중 닫기 잠금,
  성공 후 재제출 방지, 요청 중 pending phase와 완료 phase/result 표시를 추가했다.
- `admin-backup.e2e.ts`에 기본 잠금 경로와 enabled flag restore dialog 경로를 추가했다.
- `CHANGELOG.md`, `docs/api/admin.md`, `docs/runbooks/backup-restore.md`를 UI 안전장치 기준으로 갱신했다.
- PR #319를 squash merge했다(`40a781a`).
- 완료 이관으로 T-267을 `tasks-done.md`에 추가하고 `tasks.md`에서는 제거했다.

**검증**:

- `npm run typecheck --workspace apps/web`
- `npm run lint --workspace apps/web`
- `git diff --check`
- `scripts/n150-playwright-runner.sh -- npm -w @pinvi/web run test:e2e -- admin-backup.e2e.ts --workers=1`
- `NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED=1 scripts/n150-playwright-runner.sh -- npm -w @pinvi/web run test:e2e -- admin-backup.e2e.ts --workers=1`
- `codegraph sync && codegraph status`
- PR #319 CI: Aggregate CI gate, web lint-typecheck-build, web e2e 통과

**병행 상태**: 열린 PR #227은 map marker/tracking 문서 영역이다. T-291-etl-sql-tests는
`apps/etl/**`와 audit retention 정책 영역이다. 다음 task에서도 두 영역을 선점 없이 섞지 않는다.
T-285는 진행하지 않는다.

## 2026-06-29 (claude) — T-260 Sprint 6 실행 계획 + ADR-053

**작업**: Sprint 6 상세 실행 계획 문서화 + 보류 ADR 정리.

**변경**: `docs/execplan/sprint6-v1.0-plan.md` 신규(남은 task 그룹·DoD 매핑·병행 회피),
`decisions.md` **ADR-053**(경로 최적화 = NN + 2-opt, haversine; OR-Tools/실도로 거리 보류; 다음=ADR-054),
`SPRINT-6.md` ADR 후보 노트→확정 ADR-053/052 + execplan 참조 + optimize DoD/산출물 실구현 정합.
docs-only.

**다음**: T-287 Trip Day optimistic lock / conflict UX.

## 2026-06-29 (codex) — T-264 Admin category mapping DB override 완료

**작업**: Sprint 6 T-264 Admin category mapping DB override를 구현했다.

**변경**:

- ADR-052로 upstream category taxonomy는 `kor-travel-map` 정본, Pinvi는 표시명/마커 색/마커 아이콘
  override만 소유한다는 결정을 남겼다.
- `app.category_mappings` migration/model과 Admin API 조회·수정·rollback/audit을 추가했다.
- Web `/admin/category-mapping`에 override editor와 rollback 흐름을 연결하고 API client/schema/e2e를
  갱신했다.
- 사용자 지시에 따라 `tasks.md`에서 완료/머지/검증 이력을 제거하고, 완료 기록은
  `tasks-done.md`, 반복 계획·체크리스트는 `tasks-rule.md`로 이동했다.

**검증**:

- `apps/api/.venv/bin/python -m py_compile ...`
- `apps/api/.venv/bin/ruff check ...`
- `apps/api/.venv/bin/ruff format --check ...`
- `apps/api/.venv/bin/python -m mypy --strict apps/api/app/api/v1/admin/category_mappings.py apps/api/app/models/category_mapping.py`
- `PATH="$PWD/apps/api/.venv/bin:$PATH" apps/api/.venv/bin/pytest apps/api/tests/integration/test_admin_category_mappings_api.py -q --capture=no`
- `npm run typecheck --workspace packages/schemas`
- `npm run typecheck --workspace packages/api-client`
- `npm run typecheck --workspace apps/web`
- `npm run lint --workspace apps/web`
- `scripts/n150-playwright-runner.sh -- npm -w @pinvi/web run test:e2e -- admin-category-mapping.e2e.ts --workers=1`
- `git diff --check`

**병행 상태**: T-291-etl-sql-tests는 `apps/etl/**`와 audit retention 정책을 건드리는 잔여 task다.
열린 PR #227은 map marker tuning과 tracking 문서를 건드리는 오래된 PR이므로 map 파일은 제외한다.
T-285는 진행하지 않는다.

## 2026-06-29 (claude) — 병행 트랙 3건 머지 + tasks 위생

**작업**: codex 병행 트랙(T-289/290, T-291, T-261~263)을 구현·머지하고, 신규 task 진입 전
`tasks.md`를 정리했다.

**머지**: #310(T-289/290 WS reconnect/conflict UX), #312(T-291 ETL run-failure sensor),
#315(T-261~263 스마트 정렬 2-opt). 각 PR CI green(typecheck/lint/vitest/pytest/e2e) 후 머지.

**tasks 위생**: 완료 T-261/262/263·T-291을 `tasks-done.md`로 이관, 스테일 병행 노트 제거,
T-291 잔여를 `T-291-etl-sql-tests`로 분리. 이후 task는 번호 부여→todo→완료 시 done 이관
규칙(tasks-rule §7/§8)을 따른다.

## 2026-06-29 (codex) — T-292 App integrity pagination / producer follow-up 완료

**작업**: PR #283 사후 리뷰의 App integrity pagination / producer / modal 접근성 gap을 닫았다.

**변경**:

- `/admin/integrity/issues?source=all`에 composite cursor를 도입해 Pinvi app issue가 page를 채워도
  upstream `kor-travel-map` issue를 함께 조회한다.
- Pinvi app integrity producer/upsert helper를 추가하고 partial unique index를 실제로 행사하는
  integration test를 작성했다.
- Web Admin `/admin/integrity`에 issue pagination UI를 추가하고 action modal의 Escape/overlay close,
  초기 포커스, Tab focus trap을 보강했다.
- `CHANGELOG.md`, `docs/api/admin.md`, `docs/data-model.md`, `docs/postgres-schema.md`,
  `docs/tasks.md`, `docs/tasks-done.md`, `docs/resume.md`를 현재 상태에 맞게 갱신했다.

**검증**: API targeted ruff/mypy/pytest, `packages/schemas` typecheck, `packages/api-client`
typecheck, `apps/web` typecheck/lint, N150 Playwright Docker runner Admin integrity e2e를 통과했다.

**병행 상태**: PR #312(T-291 failure sensor)는 main에 머지됐다. 열린 PR #227은 map marker tuning과
tracking 문서를 건드리므로 이번 작업은 map 파일을 건드리지 않는다. T-285는 진행하지 않는다.

## 2026-06-29 (codex) — T-288-legacy-task-archive / task 문서 정리

**작업**: 사용자 지시에 따라 T-285는 현재 진행하지 않고, `tasks.md`의 완료/규칙/legacy 항목을
`tasks-done.md`와 `tasks-rule.md`로 이관했다.

**변경**:

- T-285 착수 중 작성했던 미커밋 문서 변경을 제거하고, 새 브랜치
  `agent/codex-tasks-backlog-cleanup`에서 문서 정리만 진행했다.
- `docs/tasks.md`를 열린 backlog 중심으로 축소했다. 완료된 T-281~~T-284, T-289~~T-290,
  Admin 콘솔 보강 legacy, 기존 완료/보류 혼재 섹션, 머지 히스토리는 제거했다.
- `docs/tasks-done.md`에 T-288-legacy-task-archive, 최근 완료 항목, legacy archive, 머지
  히스토리 요약을 추가했다.
- `docs/tasks-rule.md` §8에 병행 작업 기록, 선점 충돌 회피, 신규 task 착수 전 확인,
  완료 후 이관 규칙을 추가했다.
- `docs/resume.md`를 현재 상태와 다음 후보(T-292/T-286) 기준으로 갱신했다.

**검증**:

- Linux git/CodeGraph 환경에서 `git fetch origin main`, `codegraph sync`, 열린 PR 확인을 수행했다.
- PR #312(T-291)가 `apps/etl/**`, `docs/architecture/dagster-etl-bridge.md`,
  `docs/runbooks/etl.md`를 변경 중임을 확인했다. 이번 PR은 해당 파일을 건드리지 않는다.

**다음**: 문서 정리 PR·CI·머지 후 T-292 App integrity pagination / producer follow-up 또는
T-286 Cross-track review gap closure로 진입한다. T-285는 사용자 지시가 바뀌기 전까지 진행하지 않는다.

## 2026-06-29 (codex) — T-284 Mobile v1.0 scope gate

**작업**: 활성 `apps/mobile` track을 `v1.0.0` Web/API/Admin release blocker에서 제외하는 scope gate를
확정했다.

**변경**:

- `apps/mobile/README.md`에 T-284 scope gate를 추가했다. EAS build, 실기기 smoke, store 제출,
  mobile live e2e는 모바일 release train에서 검증하고, `mobile-typecheck` CI gate는 유지한다.
- `docs/architecture/frontend.md`와 `docs/architecture/expo-implementation-plan.md`의 mobile 상태
  drift를 현재 활성 Sprint M-1 track으로 갱신했다.
- ADR-024 WSL/NTFS 실행 문구를 ADR-051 Linux-only 기준으로 교체했다.
- `docs/sprints/SPRINT-6.md`, `CHANGELOG.md`, `docs/tasks.md`, `docs/tasks-done.md`,
  `docs/resume.md`를 T-284 완료 상태로 동기화했다.

**검증**:

- `git diff --check` 통과.
- `npm --workspace @pinvi/mobile run typecheck` 통과.

**다음**: 당시 다음 후보는 T-285 또는 T-292였으나, 2026-06-29 사용자 지시에 따라 T-285는 현재
진행하지 않는다. T-289/T-290은 PR #310으로 main에 머지됐으므로, 같은 영역을 건드릴 때는 최신
main 기준으로 영향도를 다시 확인한다.

## 2026-06-29 (codex) — T-283 Security review / threat model / penetration pass

**작업**: Sprint 6 auth/session/MCP/share token/rate-limit/storage/Admin RBAC/incident 보안 경계
1차 점검을 수행했다.

**변경**:

- `docs/audit/2026-06-29-security-threat-model.md`를 추가해 자산, 신뢰 경계, 위협, 방어,
  기존/신규 테스트 증거, 잔여 운영 리스크를 기록했다.
- `apps/api/tests/integration/test_security_boundaries_api.py`를 추가했다.
  MCP token과 Web access token 상호 재사용 차단, share token route scope/비노출/revoke,
  admin-only storage presign 권한, security incident console operator 은닉을 검증한다.
- `CHANGELOG.md`, `docs/tasks.md`, `docs/sprints/SPRINT-6.md`, `docs/resume.md`를 T-283 완료
  상태로 갱신했다.

**검증**:

- 최근 2일 PR review 확인: 2026-06-27 이후 inline review comment 없음.
- `PATH="$PWD/.venv/bin:$PATH" .venv/bin/python -m pytest
tests/integration/test_security_boundaries_api.py -q --capture=no` 4 passed.

**다음**: PR·CI·머지 후 T-284 Mobile v1.0 scope gate로 진입한다.

## 2026-06-29 (claude) — codex 병행 트랙 착수 + 추적 문서 선반영

**작업**: 사용자 요청 — codex가 T-283(보안 리뷰, PR #308)을 진행하는 동안 충돌이 적은 작업을
병행한다. 추적 문서를 먼저 docs-only PR로 머지(CI 생략 admin-merge)한 뒤 구현에 들어간다.

**선정(2026-06-29 병행 작업 리포트 기준)**:

- T-289 + T-290 — WebSocket reconnect/invalidation + Trip conflict UX 후속(프론트/`packages/api-client`).
- T-291 — ETL failure sensor + compliance SQL 테스트(`apps/etl`).
- T-261~T-263 — 경로 최적화(OR-Tools) + 스마트 정렬 API/UI(신규 `optimize` 모듈).

**변경(본 docs PR)**: `tasks.md`(진행 중에 병행 트랙 노트 + T-289/290/291·T-261~263 진행 표기),
`resume.md`/`journal.md` 2026-06-29 (claude) 엔트리.

**다음**: T-289+T-290 구현.

## 2026-06-29 (codex) — T-282 Rate-limit / abuse admin surface

**작업**: ADR-038 rate-limit bucket 운영 조회와 abuse override 흐름을 구현했다.

**변경**:

- `app.rate_limit_buckets` ORM mapping과 `app.rate_limit_overrides` migration을 추가했다.
  override는 `limit_name`, HMAC `bucket_hash`, `identity_fingerprint`, `identity_label`, TTL,
  생성/rollback admin, 사유를 저장하고 원문 IP/email/share token은 저장하지 않는다.
- `RateLimitMiddleware`가 Postgres backend에서 active `blocked` override를
  `429 RATE_LIMIT_BLOCKED`로 차단하고, active `allowed` override는 counter hit를 우회하도록 했다.
- `/admin/abuse` API를 추가했다. bucket 상태, fail-closed/backend store 상태, 429 bucket count,
  suspicious auth/share/storage activity, override 목록을 반환하고, override 생성/rollback은
  `admin_audit_log`에 `rate_limit_override.create` / `rate_limit_override.rollback`으로 기록한다.
- Web Admin `/admin/abuse` 페이지와 sidebar 메뉴를 추가했다. 운영자는 store 상태, suspicious
  bucket, active overrides를 확인하고 TTL block/allow override 생성 및 rollback을 수행할 수 있다.
- 공유 Zod schema, `@pinvi/api-client`, query key, RBAC permission matrix, API/DB/runbook 문서를
  동기화했다.

**검증**:

- `PATH="$PWD/.venv/bin:$PATH" .venv/bin/python -m mypy --strict app` 통과.
- `.venv/bin/ruff check app/middleware/rate_limit.py app/models/rate_limit.py
app/services/admin_rate_limit_abuse.py app/api/v1/admin/abuse.py app/services/admin_rbac.py
app/schemas/admin.py tests/integration/test_admin_abuse_api.py` 통과.
- `PATH="$PWD/.venv/bin:$PATH" .venv/bin/python -m pytest
tests/integration/test_admin_abuse_api.py tests/unit/test_rate_limit_middleware.py -q --capture=no`
  9 passed.
- `npm run typecheck --workspace packages/schemas` 통과.
- `npm run typecheck --workspace packages/api-client` 통과.
- `npm run typecheck --workspace apps/web` 통과.
- `npm run lint --workspace apps/web` 통과.
- N150 Docker runner:
  `scripts/n150-playwright-runner.sh -- npm -w @pinvi/web run test:e2e -- admin-abuse.e2e.ts --workers=1`
  1 passed.

**다음**: PR·CI·머지 후 T-283 Security review / threat model / penetration pass로 진입한다.

## 2026-06-29 (codex) — T-281 User lifecycle admin actions

**작업**: Admin 사용자 lifecycle 운영 액션과 사용자 self-delete 흐름을 구현했다.

**변경**:

- `app.users.status`에 `pending_delete`를 추가하는 Alembic migration을 추가했다.
- auth dependency, refresh session, MCP token, password reset/verify 경계에서 `pending_delete` /
  `deleted` 사용자를 차단한다.
- Admin 사용자 상세 API에 세션 목록, 세션 단건/전체 강제 로그아웃, 인증 메일 재발송,
  강제 비밀번호 reset, reactivate, delete schedule, anonymize endpoint를 추가했다.
- 세션 목록 응답은 IP 원문 대신 `ip_hash`만 제공한다.
- role 변경, 세션 강제 로그아웃, force-password-reset, disable/delete/reactivate는
  `users.access_token_version`을 증가시켜 기존 access token을 무효화한다.
- `/users/me` DELETE를 추가해 self-service 탈퇴를 `pending_delete` + 세션 revoke + 쿠키 삭제로 처리한다.
- retention 후보 SQL은 `pending_delete`와 `deleted`를 모두 보며, 익명화 후 최종 `status='deleted'`로
  고정한다.
- Web `/admin/users/{user_id}`에 lifecycle 패널과 세션 테이블을 추가했고, API client/Zod schema와
  E2E mock을 갱신했다.

**검증**:

- `apps/api/.venv/bin/ruff check ...` 통과.
- `PATH="$PWD/.venv/bin:$PATH" .venv/bin/python -m mypy --strict app` 통과.
- `PATH="$PWD/.venv/bin:$PATH" .venv/bin/pytest tests/integration/test_admin_users_api.py -q --capture=no`
  10 passed.
- `npm run typecheck --workspace packages/schemas` 통과.
- `npm run typecheck --workspace packages/api-client` 통과.
- `npm run typecheck --workspace apps/web` 통과.
- `npm run lint --workspace apps/web` 통과.
- N150 Docker runner:
  `scripts/n150-playwright-runner.sh -- npm -w @pinvi/web run test:e2e -- admin-users.e2e.ts --workers=1`
  6 passed.

**다음**: PR·CI·머지 후 T-282 Rate-limit / abuse admin surface로 진입한다.

## 2026-06-29 (codex) — T-280 RBAC role grant/revoke / permission matrix

**작업**: Admin RBAC 권한 matrix와 사용자 role 부여/회수 workflow를 구현했다.

**변경**:

- `GET /admin/rbac/permission-matrix` API와 Web Admin `/admin/rbac` 화면을 추가했다. role 설명,
  resource/action/route, 허용 role, 사유 필요 여부, audit 필요 여부를 표시한다.
- 사용자 상세 화면에 역할 관리 섹션을 추가했다. `admin` 권한자는 `admin` / `operator` / `cpo`
  role을 사유와 함께 부여하거나 회수한다.
- role mutation은 `admin` 전용이며, `admin_audit_log`에 `user.role_grant` /
  `user.role_revoke` action과 before/after roles, request id를 남긴다.
- role 배열은 `user`, `admin`, `operator`, `cpo` 순서로 정규화한다.
- 중복 부여, 미보유 role 회수, 자기 admin 회수, 마지막 admin 회수를 guard로 차단한다.
- shared schema, API client, Admin query key, Admin mock Playwright, Admin live matrix catalog를 갱신했다.
- `docs/architecture/admin-rbac.md`, `docs/api/admin.md`, `docs/runbooks/admin.md`, task/resume,
  `CHANGELOG.md`를 갱신했다.

**검증**:

- WSL: `ruff check` targeted RBAC/user admin API/service/schema/test files
- WSL: `python -m mypy` targeted RBAC/user admin API/service/schema files
- WSL: `npm run typecheck --workspace packages/schemas`
- WSL: `npm run typecheck --workspace packages/api-client`
- WSL: `npm run typecheck --workspace apps/web`
- WSL: `npm run lint --workspace apps/web`
- WSL: `PATH="$PWD/.venv/bin:$PATH" python -m pytest tests/integration/test_admin_users_api.py -q -s`
  — 7 passed
- Playwright: N150 alias `n150`, `pinvi-n150`이 현재 Linux 세션에서 해석되지 않아 Windows
  fallback으로
  `npm run test:e2e --workspace apps/web -- admin-users.e2e.ts --project=chromium --workers=1` —
  5 passed

**다음**: PR·CI·머지 후 T-281 User lifecycle admin actions로 진입한다.

## 2026-06-29 (codex) — T-279 Content moderation / takedown workflow

**작업**: 콘텐츠 신고, 게시중단, 복원, 이의제기 workflow를 구현했다.

**변경**:

- `app.content_reports`와 `app.content_moderation_actions` migration/model을 추가했다. 대상 유형은
  trip/comment/attachment/share link이며, 신고 사유, target snapshot, 증거 metadata, 상태, reviewer,
  resolution, appeal, 조치 전후 상태를 저장한다.
- `/users/me/content-reports` API는 사용자 신고 접수/조회와 이의제기를 제공한다.
  `/settings/moderation` 화면은 같은 self-service 흐름을 제공한다.
- `/admin/moderation` API와 Web Admin 화면을 추가했다. 운영자는 신고 목록을 필터링하고
  review/hide/takedown/restore/reject 조치를 수행한다.
- hide/takedown/restore는 여행 visibility/archive, 댓글/첨부 soft-delete, 공유 링크 revoke 상태에
  실제 반영된다.
- 모든 운영 mutation은 `content_moderation.*` 감사 로그와 `access_reason`을 남긴다.
- shared schema, API client, Admin query key, Admin/user mock Playwright를 추가했다.
- `docs/runbooks/content-moderation.md`, `docs/api/admin.md`, `docs/api/users.md`,
  `docs/compliance/pipa.md`, `docs/data-model.md`, `docs/postgres-schema.md`, task/resume,
  `CHANGELOG.md`를 갱신했다.

**검증**:

- WSL: `ruff check` targeted moderation API/model/schema/service/test files
- WSL: `python -m mypy` targeted moderation model/schema/service/Admin/users routes
- WSL: `npm run typecheck --workspace packages/schemas`
- WSL: `npm run typecheck --workspace packages/api-client`
- WSL: `npm run typecheck --workspace apps/web`
- WSL: `npm run lint --workspace apps/web`
- WSL: `python -m pytest tests/integration/test_content_moderation_api.py -q -s` — 3 passed
- Playwright: N150 alias가 현재 Linux 세션에서 해석되지 않아 Windows fallback으로
  `npm run test:e2e --workspace apps/web -- admin-moderation.e2e.ts settings-moderation.e2e.ts` —
  2 passed

**다음**: PR·CI·머지 후 T-280 RBAC role grant/revoke / permission matrix로 진입한다.

## 2026-06-28 (codex) — T-278 DSR intake workflow

**작업**: 개인정보 열람/정정/삭제/처리정지 요청 접수와 CPO 처리 workflow를 구현했다.

**변경**:

- `app.dsr_requests` migration/model을 추가했다. 요청 유형, 상태, 접수 + 10일 `due_at`,
  본인 확인 metadata, result notice hash, export manifest, partial response, evidence attachment id를
  저장한다.
- DSR 행은 원문 이메일을 저장하지 않고 `requester_email_hash`와 `requester_email_masked`만
  보존한다.
- `/users/me/dsr-requests` API는 사용자 접수/조회/철회를 제공한다. `/settings/dsr` 화면은 같은
  self-service 흐름을 제공한다.
- `/admin/dsr` API와 Web Admin 화면을 추가했다. CPO 전용 본인 확인, 처리 시작, 완료/거절 조치를
  제공하고 모든 mutation은 `admin_audit_log`에 `dsr.*` action과 `access_reason`을 남긴다.
- 완료/거절 조치는 `email_queue.template='dsr_result_notice'` row를 만들고 `result_notice_email_id`와
  `result_notice_hash`를 DSR 행에 연결한다.
- shared schema, API client, Admin query key, Admin/user mock Playwright를 추가했다.
- `docs/runbooks/dsr.md`, `docs/api/admin.md`, `docs/api/users.md`, `docs/compliance/pipa.md`,
  `docs/data-model.md`, `docs/postgres-schema.md`, task/resume, `CHANGELOG.md`를 갱신했다.

**검증**:

- WSL: `ruff check` targeted DSR API/model/schema/service/test files
- WSL: `python -m mypy` targeted DSR model/schema/service/Admin/users routes
- WSL: `npm run typecheck --workspace packages/schemas`
- WSL: `npm run typecheck --workspace packages/api-client`
- WSL: `npm run typecheck --workspace apps/web`
- WSL: `npm run lint --workspace apps/web`
- WSL: `PATH="$PWD/.venv/bin:$PATH" python -m pytest tests/integration/test_dsr_requests_api.py -q -s`
  — 3 passed
- Playwright: N150 alias가 현재 Linux 세션에서 해석되지 않아 Windows fallback으로
  `npm run test:e2e --workspace apps/web -- admin-dsr.e2e.ts settings-dsr.e2e.ts` — 2 passed

**다음**: PR·CI·머지 후 T-279 Content moderation / takedown workflow로 진입한다.

## 2026-06-28 (codex) — T-277 Email deliverability / suppression enforcement

**작업**: Resend 발송 차단, webhook 멱등/우선순위, Admin deliverability 상태판을 구현했다.

**변경**:

- `app.email_suppressions`와 `app.resend_webhook_events` migration/model을 추가하고,
  `email_queue.status`에 `delivery_delayed`, `suppressed`를 추가했다.
- `process_pending_email_batch()`가 발송 전 `users.email_status`, active suppression,
  `marketing` consent를 확인해 provider 호출 없이 terminal 상태로 차단한다.
- Resend SDK 직접 호출을 `httpx` 기반 `ResendClient`로 바꾸고
  `api_call_event_hooks(..., provider='resend')`를 연결했다.
- `/webhooks/resend`는 event id/`svix-id` dedupe와 terminal precedence를 적용하고,
  hard bounce/complaint/provider suppression을 suppression source와 사용자 `email_status`에 반영한다.
- `GET /admin/emails/deliverability`, Web Admin `/admin/emails` 상태판, shared schema/API client,
  mock Playwright를 추가했다.
- `docs/execplan/email-deliverability-suppression.md`, `docs/integrations/resend.md`,
  `docs/api/admin.md`, `docs/data-model.md`, `docs/postgres-schema.md`,
  `docs/compliance/data-policy.md`, task/resume, `CHANGELOG.md`를 갱신했다.

**검증**:

- WSL: `python3 -m compileall app`
- WSL: `ruff check` targeted files
- WSL: `python -m mypy --strict` targeted email client/service/webhook/admin route
- WSL: `npm -w @pinvi/schemas run typecheck`, `npm -w @pinvi/api-client run typecheck`,
  `npm -w @pinvi/web run typecheck`, `npm -w @pinvi/web run lint`
- WSL: `pytest --capture=no -q tests/integration/test_email_queue_worker.py
tests/integration/test_resend_webhook.py tests/integration/test_admin_email_deliverability_api.py
tests/integration/test_api_call_logging.py` — 24 passed
- Playwright: N150 alias가 현재 Linux 세션에서 해석되지 않아 Windows fallback으로
  `npm -w @pinvi/web run test:e2e -- admin-emails.e2e.ts --project=chromium --workers=1` — 1 passed

**다음**: PR·CI·머지 후 T-278 DSR intake workflow로 진입한다.

## 2026-06-28 (codex) — T-276 Retention execution / dashboard

**작업**: Sprint 6 보존기간 실행 콘솔을 추가했다.

**변경**:

- `app.retention_runs`와 `app.location_access_log_archive` migration을 추가했다. 모든 dry-run/execute는
  candidate snapshot, result evidence, kill-switch 상태, actor, access reason을 저장한다.
- `app.audit_log_append_only()`는 `location_access_log` DELETE를 retention transaction의
  `app.retention_location_delete_allowed=on` 설정에서만 허용한다. `admin_audit_log` update/delete
  차단은 유지한다.
- `/admin/retention` API와 service를 추가했다. execute는 `PINVI_RETENTION_EXECUTE_ENABLED`,
  confirm phrase, cutoff 이전 pending outbox, hash-chain bridge precheck를 통과해야 한다.
- 실행 범위는 삭제 계정 PII anonymize, OAuth identity 삭제, 만료 verification/session/OAuth transient
  row 삭제, 위치 로그 archive 후 active row 삭제다. `admin_audit_log` PII 후보는 skip count로 기록한다.
- Web Admin `/admin/retention` 화면, sidebar, API client/schema/query key, API integration,
  mock Playwright를 추가했다.
- `docs/api/admin.md`, `docs/runbooks/retention-execution.md`, `docs/compliance/lbs-act.md`,
  `docs/architecture/user-location.md`, `docs/postgres-schema.md`, `docs/data-model.md`, task/resume,
  `CHANGELOG.md`를 갱신했다.

**검증**:

- WSL ext4 mirror: `pytest -q tests/integration/test_admin_retention_api.py` — 3 passed
- WSL ext4 mirror: `ruff check`, `ruff format --check`, `python -m mypy --strict` 대상 신규 API/service
- WSL ext4 mirror: `npm -w @pinvi/schemas run typecheck`, `npm -w @pinvi/api-client run typecheck`,
  `npm -w @pinvi/web run typecheck`, `npm -w @pinvi/web run lint`
- Playwright: N150 SSH alias 후보가 이 세션에서 연결되지 않아 Windows fallback으로
  `npx playwright test e2e/admin-retention.e2e.ts --project=chromium` — 1 passed
- WSL: `git diff --check`

**다음**: 검증·PR·CI·머지 후 T-277 Email deliverability / suppression enforcement로 진입한다.

## 2026-06-28 (codex) — T-275 PIPA security incident console

**작업**: Sprint 6 legal/ops 첫 구현 태스크로 PIPA incident 운영 콘솔을 추가했다.

**변경**:

- `app.security_incidents` workflow migration을 추가해 상태를 `detected` → `triage` →
  `notification_decision` → `reported` → `closed`로 정리하고, CPO 30분 review due,
  72시간 외부 신고 due, CPO notified time, notification decision time, payload hash,
  external report receipt, evidence attachment id를 저장한다.
- `/admin/incidents` API와 service를 추가했다. incident 생성은 Admin Telegram outbox를 남기고,
  CPO 전용 triage/notification decision/notify/report/close 전이는 `admin_audit_log`에 기록한다.
- 정보주체 통지는 deterministic payload hash와 `security_incident_notice` email queue row를 만든다.
  외부 신고 조치는 접수번호를 필수로 받아 `reported` 상태로 전환한다.
- Web Admin `/admin/incidents` 화면을 추가해 목록 필터, 신규 등록, 상태별 조치 패널을 제공하고,
  sidebar 메뉴와 API client/schema/query key를 연결했다.
- `docs/api/admin.md`, `docs/compliance/pipa.md`, `docs/postgres-schema.md`,
  `docs/data-model.md`, `docs/runbooks/security-incidents.md`, `CHANGELOG.md`, task/resume 추적
  문서를 갱신했다.

**검증**:

- WSL/NTFS: `python3 -m compileall app tests/integration/test_admin_incidents_api.py
tests/integration/test_security_incidents_schema.py`
- WSL/NTFS: `npm exec prettier -- --check ...`
- WSL ext4 mirror: `pytest -q tests/integration/test_security_incidents_schema.py
tests/integration/test_admin_incidents_api.py` — 5 passed
- WSL ext4 mirror: `ruff check`, `ruff format --check`, `python -m mypy --strict` 대상 신규 API/service
- WSL ext4 mirror: `npm -w @pinvi/web run typecheck`, `npm -w @pinvi/web run lint`
- Playwright: WSL ext4 mirror는 브라우저 캐시 부재로 실행 전 실패했고, 이 세션에서 N150 SSH alias가
  잡히지 않아 Windows fallback으로 `npx playwright test e2e/admin-incidents.e2e.ts --project=chromium`
  — 1 passed

**다음**: PR CI와 머지 후 T-276 Retention execution / dashboard 구현에 진입한다.

## 2026-06-28 (codex) — T-259 Admin live 2000 / restore staging drill

**작업**: N150 local-only Admin live credential과 disposable restore staging target을 준비해 T-259의
남은 credential/staging blocker를 닫았다.

**변경**:

- `admin-live-matrix.live.ts`의 UI login helper가 login rate-limit 알림을 만나면 동일 case 안에서
  backoff 후 재시도하도록 보강했다.
- `admin-debug-live.live.ts`의 request timeline 검증이 loading 종료를 기다리고, source/event
  empty-state 문구 변형을 허용하도록 안정화했다.
- `admin-feature-detail-subpages.e2e.ts`는 tab link의 `href`를 검증한 뒤 deep link로 직접
  이동하도록 바꿔 CI에서 관측된 tab click timing flake를 제거했다.
- Admin live e2e runbook은 local-only env 파일과 production Web image의 public HTTPS Web origin
  검증 조건을 명시했다.
- Backup/restore runbook은 운영 DB role에 `CREATEDB`가 없을 때 disposable PostgreSQL/PostGIS
  staging container로 drill하는 절차를 추가했다.
- release gate, changelog, tasks, resume가 Admin live 200/2000 및 restore staging drill 통과와
  full catalog/tag 잔여 상태를 가리키도록 갱신했다.

**검증**:

- N150 Docker runner image: `mcr.microsoft.com/playwright:v1.60.0-noble`.
- N150: API login smoke 1건 통과.
- N150: UI login smoke 1건 통과.
- N150: `PINVI_ADMIN_LIVE_CASE_LIMIT=200` — 207 passed (18.4m).
- N150: `PINVI_ADMIN_LIVE_CASE_LIMIT=2000` — 2007 passed (3.5h).
- N150 restore staging drill: `backup://pinvi-app-20260628-101426.dump`, checksum verified,
  `pg_restore --list` ok, `users_count=7`, `trips_count=5`, `admin_audit_log_count=1`,
  audit chain valid, rollback precheck guard schema unchanged.

**다음**: 증적 PR을 머지한 뒤 T-275 PIPA security incident console 구현에 진입한다. Admin live full
catalog와 `v0.2.0` tag/GitHub Release는 최종 release gate로 남긴다.

## 2026-06-28 (codex) — T-259 N150 Playwright Docker runner

**작업**: N150 host Chromium shared library blocker를 우회하기 위해 공식 Playwright Docker image 기반
runner를 추가하고, Linux-only 개발/Playwright 문서의 stale Windows git/runner 문구를 정리했다.

**변경**:

- `scripts/n150-playwright-runner.sh` 추가. lockfile의 `@playwright/test` 버전에 맞춰
  `mcr.microsoft.com/playwright:v<version>-noble` image를 사용하고, `PINVI_*`/`NEXT_PUBLIC_*`
  환경변수는 Docker argv에 값을 노출하지 않고 이름만 전달한다.
- Admin live e2e runbook은 N150 Docker runner를 기본 경로로, host Chromium dependency 설치는
  직접 host 실행이 필요할 때의 보조 절차로 정리했다.
- `local-dev`, runbook index, testing/coding-style, AGENTS/CLAUDE/SKILL, release gate/resume/tasks를
  ADR-051 + N150 Docker runner 기준으로 동기화했다.

**검증**:

- N150 `~/pinvi` checkout `497c7f5414036e8674336a9ad23091d9f03fd489`.
- Docker image: `mcr.microsoft.com/playwright:v1.60.0-noble`.
- N150: `scripts/n150-playwright-runner.sh` 후보 script를 임시 경로로 복사해
  `PINVI_ADMIN_LIVE_E2E=1`, `PINVI_ADMIN_LIVE_WEB_URL=http://127.0.0.1:12805`,
  `--grep "UI login rejects malformed email"` smoke 1건 통과.

**남은 차단**:

- Admin live 2000/full credential.
- Restore staging DB URL/환경.

## 2026-06-28 (codex) — T-259 Web clean manual evidence

**작업**: 최신 main Web evidence를 WSL ext4 mirror clean install 기준으로 확보했다.

**검증**:

- source: `5c0a39b589a7d8d71a103f7534e116cc0f5ba83c`
- 환경: Linux ext4 mirror `~/pinvi-workspaces/pinvi-codex`, Node `v20.20.2`, npm `10.8.2`
- `npm ci --no-audit --no-fund` — 1082 packages 설치, 통과
- `NEXT_PUBLIC_PINVI_API_URL=http://localhost:12801 npm run lint` — 통과
- `NEXT_PUBLIC_PINVI_API_URL=http://localhost:12801 npm run typecheck` — 통과
- `NEXT_PUBLIC_PINVI_API_URL=http://localhost:12801 npm run build` — 통과

**남은 차단**:

- N150 Playwright system dependency 또는 검증용 runner image.
- Admin live 2000/full credential.
- Restore staging DB URL/환경.

## 2026-06-28 (codex) — T-259 N150 backup script rerun

**작업**: PR #295로 보강한 `scripts/backup-db.sh`를 N150 최신 main checkout에서 재실행해 host
`pg_dump` 부재 blocker를 닫았다.

**검증**:

- N150 `~/pinvi` checkout을 `4a1b71e273cda443243618eee1df364d350ba3d4`로 갱신했다.
- `scripts/backup-db.sh` 재실행 결과 `pinvi-app-20260628-101426.dump`를 생성했다.
- snapshot size: `126826`
- `.sha256` 검증: 통과
- `pg_restore --list`: 통과
- 최신 main `4a1b71e` API push CI(`api`, run `28318922089`, `lint-typecheck-test`) 통과.
- Web manual evidence 시도: `npm run lint`는 통과했지만, 기존 `node_modules` 상태의
  `npm run typecheck`는 mobile React Native type/className 오류로 실패했다. `npm ci --no-audit
--no-fund`는 NTFS worktree에서 장시간 무출력 진행되어 중단했으므로 release evidence로 사용하지 않는다.

**남은 차단**:

- N150 Playwright system dependency 또는 검증용 runner image.
- Admin live 2000/full credential.
- Restore staging DB URL/환경.
- `4a1b71e` API push CI는 통과했다. Web clean manual evidence는 후속 `5c0a39b`에서 통과했다.

## 2026-06-28 (codex) — T-259 backup script Docker fallback

**작업**: N150 release gate에서 드러난 host `pg_dump` 부재 blocker를 줄이기 위해 backup script
fallback을 보강했다.

**변경**:

- `scripts/backup-db.sh`가 host `pg_dump`를 우선 사용하고, 없으면
  `PINVI_BACKUP_DOCKER_IMAGE` one-off container로 같은 custom-format dump를 생성한다.
- fallback network/image/binary를 `PINVI_BACKUP_DOCKER_*` 환경변수로 조정할 수 있게 했다.
- API Docker image에 `postgresql-client`와 `scripts/backup-db.sh`를 포함해 Admin snapshot 경로가
  image 내부 `pg_dump`를 사용할 수 있게 했다.
- backup/restore runbook, release gate, tasks/resume 추적 문서를 갱신했다.

**검증**:

- Linux: `bash -n scripts/backup-db.sh`
- Linux: `cd apps/api && .venv/bin/python -m pytest -s tests/unit/test_backup_db_script.py -q` — 2
  passed
- Linux: `cd apps/api && .venv/bin/ruff format --check tests/unit/test_backup_db_script.py && .venv/bin/ruff check tests/unit/test_backup_db_script.py`
- Linux: `docker build --check -f apps/api/Dockerfile .`
- Linux: `npx prettier --check` 대상 문서
- 참고: 같은 pytest를 capture 기본값으로 실행하면 현재 NTFS/WSL venv에서 pytest capture tempfile
  오류가 나며, `-s`에서는 통과한다.

**다음**: 보강된 script를 N150 checkout에 반영한 뒤 `scripts/backup-db.sh` 재실행 증거를
release gate에 추가한다.

## 2026-06-28 (codex) — T-259 v0.2.0 release candidate gate 부분 실행

**작업**: `v0.2.0` release candidate gate를 N150 기준으로 실행하고 차단 항목을 분리했다.

**변경**:

- `docs/execplan/v020-release-candidate-gate.md`를 추가했다.
- `docs/execplan/sprint5-v020-release-plan.md`, `docs/tasks.md`, `docs/resume.md`가 T-259의
  부분 통과와 release 보류 상태를 가리키도록 갱신했다.
- `v0.2.0` tag/GitHub Release는 생성하지 않았다.

**검증**:

- 후보 SHA `98fb3c2`를 N150 `~/pinvi`에 반영했다.
- N150 Docker build는 full `ktdctl pinvi --build`가 디스크 99%로 중단됐고, targeted compose
  build도 dependency 때문에 외부 repo 이미지를 함께 빌드했다. Pinvi 3개 이미지를 확보한 뒤
  디스크 98%에서 중단하고 build cache를 정리했다.
- 새 `pinvi-api`, `pinvi-web`, `pinvi-dagster` 컨테이너를 healthy로 기동했다.
- N150 smoke: API `/health`, `/health/db`, Web `/`, `/admin/login`, Dagster `/server_info`,
  `kor-travel-map` `/health`/OpenAPI가 모두 200.
- N150 Playwright catalog list: 2026-06-28 기준 `6202 tests in 5 files`.
- N150 Playwright browser smoke: Chromium shared library 누락으로 실패. Ubuntu 26.04는
  Playwright 1.60.0의 `install-deps --dry-run chromium` 대상이 아니었고, `ldd` 기준
  `libatk-1.0.so.0`, `libatk-bridge-2.0.so.0`, `libXdamage.so.1`, `libasound.so.2`,
  `libatspi.so.0`가 없었다.
- Windows fallback Playwright: N150 Web SSH tunnel 대상 `--grep malformed` 1건 통과.
- Backup snapshot: `pinvi-app-20260628-094253.dump` 생성, sha256 통과, `pg_restore --list` 통과.

**차단**:

- 최신 main SHA에는 PR monitor check만 있고 `api`/`web` main push CI check가 없다.
- Admin live 2000/full gate에 필요한 `PINVI_ADMIN_LIVE_EMAIL`/`PINVI_ADMIN_LIVE_PASSWORD`가
  N150 local env에 없다.
- Restore staging drill에 필요한 staging DB URL/환경이 없다.
- host `pg_dump`가 없어 `scripts/backup-db.sh`는 직접 실행되지 않는다.
- N150 비대화형 sudo가 없어 Codex가 system dependency를 설치하지 못한다.

**다음**: T-259 차단 항목을 해소하고 `v0.2.0` tag/GitHub Release를 만든다.

## 2026-06-28 (codex) — T-258 Sprint 6 legal/ops implementation prep gate

**작업**: Sprint 6 legal/ops 구현 준비 gate를 확정했다.

**변경**:

- `docs/execplan/legal-ops-implementation-prep-gate.md`를 추가했다.
- T-275~T-286에 대해 API/UI 표면, 상태 모델, due date, evidence/audit, runbook,
  test gate, sign-off 기준을 매핑했다.
- 기존 `KISA 60일 report` 표현은 폐기하고 개인정보보호위원회/KISA 72시간 신고 기준으로
  `docs/compliance/pipa.md`, Sprint 5/6 계획, tasks/crosswalk를 정정했다.
- CPO 30분 review는 Pinvi 내부 운영 SLA로 분리했고, DSR 기본 처리 due는 공식 열람 처리기간
  기준 10일로 문서화했다.
- v1.0 mobile 제외와 user-facing AI companion 제외 범위를 Sprint 6 release checklist에 고정했다.

**검증**:

- 문서-only 변경이며 코드/브라우저 실행은 없다.

**다음**: T-259 Release candidate gate / `v0.2.0`.

## 2026-06-28 (codex) — T-257 Email deliverability / provider tracking preflight

**작업**: Resend deliverability/suppression/provider tracking 구현 전에 현재 repo 상태와
T-277 구현 계약을 분리했다.

**변경**:

- `docs/execplan/email-deliverability-provider-preflight.md`를 추가했다.
- Resend domain verified, SPF/DKIM/DMARC, webhook at-least-once/out-of-order, hard bounce,
  complaint, suppression, provider tracking 기준을 T-277 구현 계약으로 정리했다.
- 현재 구현 완료 범위를 queue worker, Svix 서명 검증, queue 상태 갱신, `/admin/emails`
  queue 화면으로 고정했다.
- `docs/integrations/resend.md`의 stale React Email/checklist를 현재 inline HTML renderer와
  잔여 T-277 항목으로 갱신했다.
- `docs/tasks.md`, `docs/tasks-done.md`, Sprint 5 계획, `docs/resume.md`가 T-257 완료와
  다음 T-258을 가리키도록 정리했다.

**검증**:

- 문서-only 변경이며 코드/브라우저 실행은 없다.

**다음**: T-258 Sprint 6 legal/ops implementation prep gate.

## 2026-06-28 (codex) — T-256 Review gap crosswalk / legal-ops preflight

**작업**: PR 리뷰에서 나온 legal/ops gap과 최근 사후 리뷰 후속을 Task 번호에 매핑했다.

**변경**:

- `docs/execplan/legal-ops-review-gap-crosswalk.md`를 추가했다.
- PR #238/#264 legal/ops 리뷰 gap 44개를 G-001~~G-044로 번호화하고, 각 항목을
  T-257/T-258/T-275~~T-286 등 하나 이상의 대응 Task로 연결했다.
- 최근 2일 PR #265~#289의 사람 리뷰 코멘트를 확인했다. WebSocket, conflict UX,
  ETL compliance SQL/failure sensor, app integrity pagination/producer 후속은 T-289~T-292로
  새 backlog 항목을 만들었다.
- `docs/tasks.md`, `docs/tasks-done.md`, Sprint 5/6 문서, `docs/resume.md`가 같은
  crosswalk 정본을 가리키도록 정리했다.

**검증**:

- `gh issue/pr` comment 조회로 #238/#264 원자료와 #265~#289 최근 리뷰 코멘트를 확인했다.
- 문서-only 변경이며 코드/브라우저 실행은 없다.

**다음**: T-257 Email deliverability / provider tracking preflight.

## 2026-06-28 (codex) — T-255 지도 마커 / 색상 적용 parity

**작업**: 사용자/Admin 지도 marker 색상·아이콘 해석을 공용 resolver로 정리하고 mock/live e2e gate를 추가했다.

**변경**:

- `@pinvi/domain`에 `resolveMarkerStyle`을 추가했다. 우선순위는 custom → server-resolved →
  upstream feature → feature snapshot → category/kind fallback → `P-13` fallback이다.
- `TripMapView`, `FeatureMapView`, Admin Trip POI preview가 같은 resolver를 사용한다.
- Trip 지도와 탐색 지도, Admin POI preview에 marker metadata legend를 추가해 VWorld key가 없어도
  mock e2e에서 색/아이콘/source/selected/broken/cluster 상태를 검증할 수 있게 했다.
- `축제`, `공지`, `트래킹 route`, `국립공원` fallback mapping을 팔레트 문서와 맞췄다.
- `admin-live-map-marker-parity.live.ts`를 추가해 `/map` marker metadata를 read-only live gate로
  확인한다.

**검증**:

- Linux:
  - `npm -w @pinvi/domain run test -- marker.test.ts tripMapPoints.test.ts` → 14 passed
  - `npm -w @pinvi/web run typecheck`
  - `npm -w @pinvi/web run lint`
- Playwright:
  - N150 1차 실행은 `ssh n150` alias가 현재 Linux 환경에서 해석되지 않아 실패했다.
  - Windows fallback: `npm -w @pinvi/web run test:e2e -- trip-detail.e2e.ts admin-trips.e2e.ts --workers=1` → 8 passed
  - Windows fallback: `npm -w @pinvi/web run test:e2e:admin-live -- admin-live-map-marker-parity.live.ts --workers=1` → 1 skipped

**미실행**:

- 실제 N150 live marker parity run은 SSH alias 미해결로 미실행. live spec은 env gate와 데이터 유무
  독립 read-only 검증으로 추가했다.

**다음**: T-256 Review gap crosswalk / legal-ops preflight.

## 2026-06-28 (codex) — T-254 Admin live e2e matrix v0.2.0 확장

**작업**: Admin live read-only matrix를 v0.2.0 release gate용 catalog와 gate 절차로 확장했다.

**변경**:

- `admin-live-matrix.live.ts` catalog를 exact count로 고정해 full catalog drift를 잡는다.
- matrix 공통 route 검증 후 raw secret pattern 미노출을 확인한다.
- `/admin/debug/request/{id}` captured request timeline, feature detail subpage tabs,
  backup restore-lock/mutation guard, ETL app-owned job rows, Grafana dashboard selector와
  WebSocket dashboard case를 추가했다.
- `docs/runbooks/admin-live-e2e.md`에 N150 우선 실행과 `PINVI_ADMIN_LIVE_CASE_LIMIT=200`,
  `2000`, full catalog gate 순서를 고정했다.
- `docs/tasks.md`의 다음 구현을 T-255 지도 마커 / 색상 적용 parity로 넘기고, T-254는
  `docs/tasks-done.md`로 이동했다.

**검증**:

- Linux:
  - `npm -w @pinvi/web run typecheck`
  - `npm -w @pinvi/web run lint`
  - `npm -w @pinvi/web run test:e2e:admin-live -- --grep "UI live case catalog" --workers=1` → 1 passed
  - `git diff --check`
- Playwright:
  - N150 1차 실행은 `ssh n150` alias가 현재 Linux 환경에서 해석되지 않아 실패했다.
  - Windows fallback: `npm -w @pinvi/web run test:e2e:admin-live -- --grep catalog --workers=1` → 1 passed

**미실행**:

- 실제 N150 `PINVI_ADMIN_LIVE_CASE_LIMIT=200`, `2000`, full live run은 SSH alias 미해결로
  미실행. 실행 순서와 env gate는 runbook에 고정했다.

**다음**: T-255 지도 마커 / 색상 적용 parity.

## 2026-06-28 (codex) — T-253 Prometheus/Grafana 운영 가시화 게이트

**작업**: Prometheus scrape target, Grafana dashboard provisioning, Admin Grafana degraded
표시, provider tag tracking을 보강했다.

**변경**:

- observability compose profile에 blackbox exporter를 추가했다. Prometheus target은 API
  `/metrics`, cAdvisor, blackbox, Web health, Dagster health를 분리한다.
- API `/metrics`에 `pinvi_api_db_pool_connections{state=...}` SQLAlchemy pool gauge를 추가했다.
- Grafana provisioning에 API p95/error, DB pool, WebSocket, ETL/backup dashboard 4종을 추가했다.
- `/admin/grafana`에 dashboard selector와 `GET /admin/grafana/health` 기반 `정상`/`강등`
  상태 표시를 추가했다. 서버사이드 health probe는 `PINVI_GRAFANA_HEALTH_URL`이 있으면 해당
  origin을 우선 사용한다.
- production httpx client factory에 `ApiCallTracker` provider tag를 붙였다. 대상은
  `kor_travel_map`, `kor_travel_map_admin`, `kor_travel_geo`, `telegram`, `google_oauth`다.
  `api_call_log.endpoint`는 query secret과 Telegram bot token path를 저장 전에 mask한다.
- Resend는 SDK 직접 호출 경로라 T-257 deliverability/provider tracking preflight로 남겼고,
  T-257 감사에서 T-277의 `provider='resend'` 구현 항목으로 확정했다.
- Grafana mock/live e2e와 observability/Grafana/Admin API runbook을 갱신했다.

**검증**:

- Linux:
  - `cd apps/api && uv run --extra dev ruff check app/api/v1/telegram_targets.py app/clients/kor_travel_geo.py app/clients/kor_travel_map.py app/clients/kor_travel_map_admin.py app/middleware/api_call_logging.py app/middleware/prometheus.py app/services/oauth_google.py app/services/telegram_notify.py tests/integration/test_api_call_logging.py tests/unit/test_prometheus_metrics.py`
  - `cd apps/api && PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m pytest -q -s tests/integration/test_api_call_logging.py tests/unit/test_prometheus_metrics.py -rA` → 6 passed, known `StarletteDeprecationWarning` 1건
  - `cd apps/api && PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m mypy --strict app`
  - `npm -w @pinvi/web run typecheck`
  - `npm -w @pinvi/web run lint`
  - `npm -w @pinvi/web run test -- grafanaEmbedConfig.test.ts` → 7 passed
  - `docker compose -f infra/docker-compose.yml --profile observability config`
  - `docker compose -f infra/docker-compose.app.yml --profile observability config`
  - Grafana dashboard JSON parse 검증
  - `git diff --check`
- Playwright:
  - N150 1차 실행은 `ssh n150` alias가 현재 Linux 환경에서 해석되지 않아 실패했다.
  - Windows fallback: `npm -w @pinvi/web run test:e2e -- admin-grafana.e2e.ts --workers=1` → 2 passed
  - Windows fallback: `npm -w @pinvi/web run test:e2e:admin-live -- admin-live-grafana.live.ts --workers=1` → 1 skipped (`PINVI_ADMIN_LIVE_E2E` gate)

**미실행**:

- 실제 N150 live Grafana e2e는 SSH alias 미해결로 미실행. Windows fallback으로 mock e2e와 env-gated
  live spec skip까지만 확인했다.

**다음**: T-254 Admin live e2e matrix v0.2.0 확장.

## 2026-06-28 (codex) — T-252 Backup/restore live UI e2e

**작업**: `/admin/backup` live read-only와 staging mutating e2e를 분리하고 production restore UI
안전 스위치를 추가했다.

**변경**:

- `/admin/backup` snapshot 목록에 filename/snapshot id/checksum 검색, status filter,
  visible count를 추가했다. 수동 snapshot 생성 후 낙관적 목록도 API limit 50개를 넘지 않게 맞췄다.
- Restore 버튼은 Web 빌드타임 `NEXT_PUBLIC_PINVI_RESTORE_HOTSWAP_UI_ENABLED=1`일 때만
  활성화된다. 기본값은 `0`이며 서버 측 `PINVI_RESTORE_HOTSWAP_EXECUTE` guard는 별도로 유지한다.
- `apps/web/e2e/admin-live-backup.live.ts`를 추가해 live read-only에서 목록/sort/filter/empty,
  restore 버튼 잠금, raw backup path/secret pattern 미노출, backup POST 미발생을 검증한다.
- `apps/web/e2e/admin-backup-live-mutating.live.ts`를 추가했다.
  `PINVI_BACKUP_LIVE_MUTATING_E2E=1` + `PINVI_BACKUP_LIVE_STAGING=1`에서만 staging snapshot 1회 생성,
  `backup.snapshot` audit, `backup://<filename>` masking, 목록 limit cap을 확인한다.
- `.env.example`, Web Docker build args, app compose, `scripts/dev-up.sh`, backup/admin/live e2e
  runbook과 Sprint 추적 문서를 갱신했다.

**검증**:

- Linux: `npm -w @pinvi/web run typecheck`
- Linux: `npm -w @pinvi/web run lint`
- Linux: `bash -n scripts/dev-up.sh`
- Linux: `docker compose -f infra/docker-compose.app.yml config`
- Linux: `npx prettier --check ...`
- Linux: `npm -w @pinvi/web run test:e2e:admin-live -- --grep "catalog" --workers=1`
- Linux: `npm -w @pinvi/web run test:e2e:admin-live -- --grep "backup live read-only" --workers=1` → 1 skipped
- Linux: `npm -w @pinvi/web run test:e2e:live-mutating -- --grep "admin backup staging" --workers=1` → 1 skipped
- Windows fallback: `npm -w @pinvi/web run test:e2e -- admin-backup.e2e.ts --workers=1` → 2 passed
- Windows fallback: `npm -w @pinvi/web run test:e2e -- admin-feature-detail-subpages.e2e.ts --workers=1`
  → 1 passed (CI e2e flake 안정화)

**미실행**:

- N150 runner는 `ssh n150` alias가 현재 Linux 환경에서 해석되지 않아 접근하지 못했다. 따라서 실제
  N150 live read-only와 staging mutating snapshot 생성은 수행하지 못했다.

**다음**: T-253 Prometheus/Grafana 운영 가시화 게이트.

## 2026-06-28 (codex) — T-251 Restore staging drill

**작업**: restore staging drill 스크립트와 runbook 정합화.

**변경**:

- `scripts/restore-staging-drill.sh`를 추가했다. `PINVI_RESTORE_STAGING_DATABASE_URL`이 없으면
  restore를 시작하지 않으며, snapshot은 `backup://<filename>`으로만 출력한다.
- drill은 checksum, `pg_restore --list`, `restore-db.sh`, staging DB health row count,
  `admin_audit_chain_links`, rollback rehearsal 결과를 `DRILL_PHASE`/`DRILL_EVIDENCE`로 남긴다.
- rollback rehearsal은 기본 `precheck`와 선택 `drain` 모드를 지원한다. `drain`은 임시 restore
  schema를 만든 뒤 drain failure를 유도하고 기존 `app` schema OID가 유지되는지 확인한다.
- 신규 backup `.sha256` sidecar는 dump basename 기준으로 생성하고, restore 검증은 sidecar
  checksum 값을 실제 dump hash와 직접 비교하게 정리했다. 운영 snapshot을 staging 경로로
  복사해도 dump와 sidecar를 함께 두면 검증할 수 있다.
- `docs/runbooks/backup-restore.md`, `docs/api/admin.md`, Sprint 5 실행 계획/추적 문서를 갱신했다.

**검증**:

- Linux: `bash -n scripts/backup-db.sh scripts/restore-db.sh scripts/restore-hotswap.sh scripts/restore-staging-drill.sh`
- Linux: `cd apps/api && uv run --extra dev ruff check tests/unit/test_restore_staging_drill_script.py`
- Linux: `cd apps/api && uv run --extra dev ruff format --check tests/unit/test_restore_staging_drill_script.py`
- Linux: `cd apps/api && PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m pytest -q -s tests/unit/test_restore_staging_drill_script.py tests/unit/test_backup_service.py -rA`

**미실행**:

- N150 SSH alias가 현재 Linux 환경에서 해석되지 않아 실제 N150 staging DB restore는 수행하지 못했다.
- UI 변경은 없어서 Playwright는 실행하지 않았다.

**다음**: T-252 Backup/restore live UI e2e.

## 2026-06-28 (codex) — T-250 Backup script / snapshot endpoint hardening

**작업**: backup/restore script와 Admin snapshot endpoint의 checksum, disk guard, path masking,
실패 audit을 보강했다.

**변경**:

- `scripts/backup-db.sh`에 schema name guard, `PINVI_BACKUP_MIN_FREE_BYTES` disk guard, tmp dump
  생성, sha256 sidecar 생성/검증을 추가했다.
- `scripts/restore-db.sh`는 `.sha256` sidecar가 있으면 restore 전에 `sha256sum -c`로 검증한다.
- `backup_service`는 sidecar checksum이 실제 dump와 일치할 때만 snapshot status를 `verified`로
  반환하고, mismatch는 `available`로 낮춘다.
- Admin backup snapshot/restore 응답과 audit/error message에서 host 절대경로를
  `backup://<filename>`으로 mask하고 DB URL credential을 제거한다.
- `POST /admin/backup/snapshot` 실패도 `backup.snapshot_failed` audit으로 남긴다.
- Admin API/runbook/Sprint/tasks/resume/changelog 문서를 갱신했다.

**검증**:

- Linux: `uv run --extra dev ruff check app/services/backup_service.py app/api/v1/admin/backup.py app/core/config.py tests/unit/test_backup_service.py tests/integration/test_admin_backup_api.py`
- Linux: `uv run --extra dev ruff format --check app/services/backup_service.py app/api/v1/admin/backup.py app/core/config.py tests/unit/test_backup_service.py tests/integration/test_admin_backup_api.py`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m pytest -q -s tests/unit/test_backup_service.py tests/integration/test_admin_backup_api.py -rA`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m mypy --strict app`
- Linux: `bash -n scripts/backup-db.sh scripts/restore-db.sh scripts/restore-hotswap.sh`

**주의**:

- 실제 backup 생성과 `pg_restore --list` staging drill은 T-251에서 N150 또는 staging DB 대상으로
  수행한다.
- UI 변경은 없어서 Playwright는 실행하지 않았다.

**다음**: T-251 Restore staging drill.

## 2026-06-28 (codex) — T-249 App-owned integrity source / known orphan fix

**작업**: Pinvi app-owned integrity source를 `/admin/integrity`에 추가하고 known app issue를 같은
table UI에서 구분했다.

**변경**:

- `app.data_integrity_violations` migration/model을 추가했다. active `rule_key`/`entity` 중복 방지
  unique index, status/severity check, entity/status 조회 index를 둔다.
- `GET /admin/integrity/issues`에 `source=all|kor_travel_map|pinvi_app` filter를 추가했다.
  `pinvi_app` source는 persisted row와 broken POI feature link, invalid marker color,
  curated import source drift, active attachment deleted target 계산 rule을 반환한다.
- `pinvi_app:` issue action은 read-only guard로 409
  `PINVI_APP_INTEGRITY_ACTION_UNSUPPORTED`를 반환한다. upstream action relay/audit은
  `kor_travel_map` issue에만 유지한다.
- shared schema/API client/query key에 issue `source`를 추가했다.
- Web `/admin/integrity`에 source filter/column/badge를 추가하고 Pinvi app issue row는 read-only로
  표시한다.
- Admin API, data model, postgres schema, Sprint 5 execplan, tasks/resume/changelog 추적 문서를
  갱신했다.

**검증**:

- Linux: `uv run --extra dev ruff check app/api/v1/admin/integrity.py app/services/admin_app_integrity.py app/models/data_integrity.py app/schemas/admin.py tests/integration/test_admin_dedup_integrity_debug_api.py alembic/versions/20260628_0027_data_integrity_violations.py`
- Linux: `uv run --extra dev ruff format --check app/api/v1/admin/integrity.py app/services/admin_app_integrity.py app/models/data_integrity.py app/schemas/admin.py tests/integration/test_admin_dedup_integrity_debug_api.py alembic/versions/20260628_0027_data_integrity_violations.py`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m pytest -q -s tests/integration/test_admin_dedup_integrity_debug_api.py -rA`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m mypy --strict app`
- Linux: `npm -w @pinvi/web run typecheck`, `npm -w @pinvi/web run lint`
- Linux: `npm -w @pinvi/api-client run typecheck --if-present`, `npm -w @pinvi/schemas run typecheck --if-present`
- Linux: `npx prettier --check packages/schemas/src/admin.ts packages/api-client/src/endpoints/admin.ts packages/api-client/src/query-keys.ts apps/web/app/'(admin)'/admin/integrity/page.tsx apps/web/e2e/admin-dedup-integrity-debug.e2e.ts`
- Windows fallback: `npm -w @pinvi/web run test:e2e -- admin-dedup-integrity-debug.e2e.ts --workers=1`

**주의**:

- N150 Playwright는 이 세션에 `n150` SSH alias가 없어 직접 실행하지 못했다. mock e2e는 규칙대로
  Windows fallback runner에서 실행했다.
- Pinvi app-owned integrity issue는 아직 read-only다. resolve/fix workflow는 별도 task/ADR에서
  lock, idempotency, audit, auto-fix 정책을 먼저 정한다.

**다음**: T-250 Backup script / snapshot endpoint hardening.

## 2026-06-28 (codex) — T-248 Feature detail subpages

**작업**: Admin feature detail의 source/override/weather 하위 화면을 read-only deep link로 추가했다.

**변경**:

- `GET /admin/features/{feature_id}/sources`, `/overrides`, `/weather-values`를 추가했다.
  sources/overrides는 upstream admin detail payload에서 list만 투영하고, weather-values는 기존
  feature weather card의 metrics를 Admin tab용 `items`로 반환한다.
- shared schema/API client/query key에 `AdminFeatureSourcesResponse`,
  `AdminFeatureOverridesResponse`, `AdminFeatureWeatherValuesResponse`를 추가했다.
- Web `/admin/features/{feature_id}/{sources,overrides,weather-values}` route와 공통 tab component를
  추가했다. 기존 `/admin/features` detail inspector는 세 deep link로 이동할 수 있다.
- `admin-feature-detail-subpages.e2e.ts`로 direct deep link, tab navigation, empty state, upstream
  error state를 검증한다.
- `admin-live-matrix.live.ts`에 live weather feature가 있을 때 세 read-only tab route를 순회하는
  guarded case를 추가했다.
- Admin API 문서, Sprint 5 execplan, tasks/resume 추적 문서를 갱신했다.

**검증**:

- Linux: `uv run --extra dev ruff check app/api/v1/admin/features.py app/schemas/admin.py tests/integration/test_admin_features_api.py`
- Linux: `uv run --extra dev ruff format --check app/api/v1/admin/features.py app/schemas/admin.py tests/integration/test_admin_features_api.py`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m pytest -q -s tests/integration/test_admin_features_api.py -rA`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m mypy --strict app`
- Linux: `npm -w @pinvi/web run typecheck`, `npm -w @pinvi/web run lint`
- Linux ext4 mirror: `npm -w @pinvi/web run build`
- Linux ext4 mirror: `npm -w @pinvi/web run test:e2e:admin-live:list -- admin-live-matrix.live.ts`
  (`Total: 6178 tests in 1 file`)
- Windows fallback: `npm -w @pinvi/web run test:e2e -- admin-feature-detail-subpages.e2e.ts`
- Linux: `npx prettier --check ...`, `git diff --check`

**주의**:

- mock Playwright는 N150 runner를 현재 도구 컨텍스트에서 직접 사용할 수 없어 Windows fallback으로
  실행했다. WSL Ubuntu 26.04 Chromium은 Playwright 지원 대상이 아니라 local Linux browser run도
  불가하다.
- NTFS worktree에서 Playwright default config가 `next build`를 시작하면 SIGBUS가 재현된다. Next
  build와 live-list는 ext4 mirror에서 실행한다.

**다음**: T-249 App-owned integrity source / known orphan fix.

## 2026-06-28 (codex) — T-247 Provider sync 운영 mutation 계약 정리

**작업**: provider sync 운영 mutation 범위를 upstream 계약에 맞춰 import job cancel로 확정하고
Pinvi relay/UI를 추가했다.

**변경**:

- upstream `kor-travel-map` `openapi.json`과 router에서 `/v1/ops/import-jobs/{job_id}/cancel`은
  존재하지만 provider 자체 run-now/pause/resume/reset cursor 계약은 없음을 확인했다.
- `POST /admin/provider-sync/import-jobs/{job_id}/cancel`을 추가했다. `admin` 전용,
  `access_reason` 필수, upstream reason fallback, `provider_import_job.cancel` audit, upstream
  409 no-audit 경로를 갖는다.
- Web `/admin/provider-sync`에 queued/running import job 취소 버튼과 사유 입력 패널을 추가했다.
  실패 시 row를 낙관적으로 바꾸지 않고 오류를 표시하며, 성공 시 provider/import job query를 다시
  읽는다.
- `AdminProvider*` schema의 `links`를 upstream list 링크 셰입도 받을 수 있게 넓혔다.
- Admin API 문서, Sprint 5 execplan, tasks/resume 추적 문서를 갱신했다.

**검증**:

- Linux: `uv run --extra dev ruff check app/api/v1/admin/provider_sync.py app/clients/kor_travel_map_admin.py app/schemas/admin.py tests/unit/test_kor_travel_map_admin_client.py tests/integration/test_admin_etl_provider_sync_api.py`
- Linux: `uv run --extra dev ruff format --check app/api/v1/admin/provider_sync.py app/clients/kor_travel_map_admin.py app/schemas/admin.py tests/unit/test_kor_travel_map_admin_client.py tests/integration/test_admin_etl_provider_sync_api.py`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m pytest -q -s tests/unit/test_kor_travel_map_admin_client.py -rA`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m pytest -q -s tests/integration/test_admin_etl_provider_sync_api.py -rA`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m mypy --strict app`
- Linux: `npm -w @pinvi/web run typecheck`, `npm -w @pinvi/web run lint`
- Linux ext4 mirror: `npm -w @pinvi/web run build`
- Windows fallback: `npm -w @pinvi/web run test:e2e -- admin-etl-provider-sync.e2e.ts`
- Linux: `npx prettier --check ...`, `git diff --check`

**주의**:

- WSL/N150 계열 Ubuntu 26.04에서는 Playwright Chromium 설치가 미지원이라 Linux Playwright 실행이
  막힌다. mock e2e는 Windows fallback으로 통과했다.
- provider run-now/pause/resume은 upstream provider mutation 계약 또는 별도 ADR 전까지 Pinvi에
  추가하지 않는다.

**다음**: T-248 Feature detail subpages.

## 2026-06-28 (codex) — T-246 Debug live UI e2e 확장

**작업**: Admin debug live read-only e2e를 별도 live suite로 추가하고 N150 대상 검증까지 수행했다.

**변경**:

- `apps/web/e2e/admin-debug-live.live.ts`를 추가했다. `/admin/debug/logs` render, polling fallback
  status, filter query, live toggle/pause, request timeline 이동, raw secret pattern 미노출을 확인한다.
- 운영 데이터에 matching timeline event가 없을 수 있어 timeline summary 또는 not-found alert를 모두
  정상 route render로 인정한다.
- `KorTravelMapAdminClient.with_request_id()`를 추가해 현재 Pinvi `X-Request-Id`를 upstream
  `kor-travel-map` admin/ops 호출에도 전달한다.
- debug live test는 `PINVI_ADMIN_LIVE_STORAGE_STATE`를 지원한다. N150에서는 짧은 수명의 storage
  state를 생성해 UI password를 셸에 싣지 않고 실행했다.
- Admin API 문서와 Admin live e2e runbook을 갱신했다.

**검증**:

- Linux: `uv run --extra dev ruff check app/clients/kor_travel_map_admin.py tests/unit/test_kor_travel_map_admin_client.py`
- Linux: `uv run --extra dev ruff format --check app/clients/kor_travel_map_admin.py tests/unit/test_kor_travel_map_admin_client.py`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m mypy --strict app`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m pytest -q -s tests/unit/test_kor_travel_map_admin_client.py -rA`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m pytest -q -s tests/integration/test_admin_dedup_integrity_debug_api.py -rA`
- Linux: `npm -w @pinvi/web run typecheck`, `npm -w @pinvi/web run lint`
- Linux: `npm -w @pinvi/web run test:e2e:admin-live:list -- admin-debug-live.live.ts`
- Linux: `npx prettier --check ...`, `git diff --check`
- N150: branch checkout 후 `pinvi-api`/`pinvi-web` rebuild/recreate, API `/health`, API `/health/db`,
  Web `/admin/login` health 확인.
- N150 Playwright: `npx playwright install chromium`이 Ubuntu 26.04 미지원으로 실패했다.
- Windows fallback: N150 Web/API 대상 `admin-debug-live.live.ts` 1건 통과.

**다음**: T-247 Provider sync 운영 mutation 계약 정리.

## 2026-06-28 (codex) — T-245 Debug log polling fallback

**작업**: Loki/Promtail LogQL WebSocket 대신 v0.2.0 Admin debug live mode를 sanitized polling
fallback으로 확정하고 구현했다.

**변경**:

- `GET /admin/debug/logs/stream/status`를 추가했다. 응답은 `mode="polling"`,
  `poll_interval_ms=5000`, `loki_enabled=false`, `sse_enabled=false`, source 목록을 반환한다.
- Web `/admin/debug/logs`에 live toggle과 pause/resume을 추가했다. live 상태에서는 기존
  sanitized system/API logs endpoint를 현재 filter 그대로 interval 재조회한다.
- `@pinvi/schemas`, `@pinvi/api-client`, Admin API 문서와 Sprint/task/resume 추적 문서를 갱신했다.
- Loki/Promtail 실제 도입은 운영 용량과 retention 정책이 확정된 뒤 별도 선택 계층으로 남겼다.

**검증**:

- Linux: `codegraph sync`
- Linux: `uv run --extra dev ruff check ...` (API targeted)
- Linux: `uv run --extra dev ruff format --check ...` (API targeted)
- Linux: `PYTHONPATH=. .venv/bin/python -m mypy --strict app`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m pytest -q -s tests/integration/test_admin_dedup_integrity_debug_api.py -rA`
- Linux: `npm -w @pinvi/schemas run typecheck`, `npm -w @pinvi/api-client run typecheck`,
  `npm -w @pinvi/web run typecheck`, `npm -w @pinvi/web run lint`
- Linux: `npx prettier --check ...`

**주의**:

- Playwright는 N150-first 기준에 따라 로컬 Linux에서 실행하지 않았다. T-246에서 N150 read-only
  `/admin/debug/logs`/`/admin/debug/request/{request_id}`와 masking assertion을 실행한다.

**다음**: T-246 Debug live UI e2e 확장.

## 2026-06-28 (codex) — T-244 Request timeline API

**작업**: Pinvi request id 중심 Admin timeline API와 Web timeline 화면을 구현했다.

**변경**:

- `GET /admin/debug/request/{request_id}`가 `app.api_call_log`, `app.admin_audit_log`,
  `app.location_access_log`/outbox, `payload.request_id`가 있는 `app.email_queue`를 시간순 event로
  조합한다.
- `kor-travel-map` sanitized system/API logs는 같은 request id로 필터해 보조 source로만 붙인다.
  실패 시 전체 요청을 실패시키지 않고 `data.status="partial"`과 source `degraded`로 표시한다.
- timeline detail에서 admin audit `access_reason`/state payload, email 수신자/제목/payload/
  `last_error`, 위치 user id/좌표/IP hash, secret-like query/header 값을 노출하지 않도록 정리했다.
- Web `/admin/debug/logs`에 request id 검색을 추가했고,
  `/admin/debug/request/{request_id}`가 source/event table을 표시한다.
- `@pinvi/schemas`, `@pinvi/api-client`, Admin API 문서와 Sprint/task/resume 추적 문서를 갱신했다.

**검증**:

- Linux: `codegraph sync`
- Linux: `python3 -m compileall ...` (targeted)
- Linux: `uv run --extra dev ruff check ...` (API targeted)
- Linux: `uv run --extra dev ruff format --check ...` (API targeted)
- Linux: `PYTHONPATH=. .venv/bin/python -m mypy --strict app`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m pytest -q -s tests/unit/test_admin_request_timeline.py tests/integration/test_admin_dedup_integrity_debug_api.py -rA`
- Linux: `npm -w @pinvi/schemas run typecheck`, `npm -w @pinvi/api-client run typecheck`,
  `npm -w @pinvi/web run typecheck`, `npm -w @pinvi/web run lint`
- Linux: `npx prettier --check ...`

**주의**:

- Playwright는 ADR-051 기준에 따라 로컬 Linux에서 실행하지 않았다. N150 live read-only
  `/admin/debug/logs`/`/admin/debug/request/{request_id}` 검증은 PR merge 후 배포 환경에서 수행한다.

**다음**: T-245 Loki/Promtail 또는 대체 log stream.

## 2026-06-28 (codex) — T-243 ETL live / Dagster 운영 게이트

**작업**: Admin ETL summary와 Web `/admin/etl`에 Pinvi Dagster live snapshot을 추가했다.

**변경**:

- `/admin/etl/summary`가 `PINVI_DAGSTER_BASE_URL`의 `/server_info`와 `/graphql`을 읽어
  Dagster version, code location repository/job/asset/schedule, 최근 run 상태를 반환한다.
- GraphQL 조회 실패는 `pinvi.status=degraded`로 강등하고, static app-owned registry와
  email/Telegram/PII/location summary는 계속 반환한다.
- Admin 응답의 Pinvi recent run은 `run_id`, `status`, `job_name`, timestamp만 노출하고 run tag
  값은 싣지 않는다.
- Web `/admin/etl`은 app-owned job row마다 live/registry 상태, schedule cron/timezone,
  최신 run status를 표시하고, live code location / recent Pinvi runs 영역을 추가했다.
- `docs/api/admin.md`, `docs/runbooks/etl.md`, `docs/architecture/dagster-etl-bridge.md`,
  Sprint/task/resume 추적 문서를 T-243 상태로 갱신했다.

**검증**:

- Linux: `codegraph sync`
- Linux: `uv run --extra dev ruff check ...` (API targeted)
- Linux: `uv run --extra dev ruff format --check ...` (API targeted)
- Linux: `PYTHONPATH=. .venv/bin/python -m mypy --strict app`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m pytest -q -s tests/unit/test_admin_etl_dagster_probe.py tests/integration/test_admin_etl_provider_sync_api.py -rA`
- Linux: `npm -w @pinvi/schemas run typecheck`, `npm -w @pinvi/api-client run typecheck`,
  `npm -w @pinvi/web run typecheck`, `npm -w @pinvi/web run lint`
- Linux: `npx prettier --check ...`

**주의**:

- `uv run mypy`는 `.venv/bin/mypy` shebang이 과거 worktree 경로를 가리켜 실패했다.
  현재 Python으로 `python -m mypy`를 실행해 통과시켰다.
- N150 API smoke / Playwright live는 현재 브랜치가 아직 운영 배포되지 않아 수행하지 않았다.
  PR merge 후 배포된 환경에서 `/admin/etl`, `/admin/provider-sync` read-only live를 실행한다.

**다음**: T-244 Request timeline API로 진행한다.

## 2026-06-28 (codex) — T-242 Telegram system summary/outbox ETL

**작업**: Telegram system outbox 상태를 발송 없이 집계하는 Pinvi app-owned Dagster asset과
Admin ETL summary 노출을 구현했다.

**변경**:

- `apps/etl`에 `pinvi_telegram_system_outbox` asset을 추가했다. 15분마다
  `app.telegram_system_notification_outbox`의 pending due/backoff/stuck, sent, skipped,
  failed, retry exhausted, category별 retry exhausted 비율을 payload 없이 집계한다.
- Dagster definitions/schedules에 `pinvi_telegram_system_outbox_job`과
  `pinvi_telegram_system_outbox_schedule`을 등록했다.
- `/admin/etl/summary`가 `pinvi.telegram_outbox` summary를 반환하도록 API schema/service와
  `@pinvi/schemas`를 확장했다.
- Web `/admin/etl`에 due/backoff/stuck/retry exhausted, sent/skipped/failed,
  category별 retry exhausted 비율을 표시했다.
- `docs/runbooks/etl.md`, `docs/architecture/dagster-etl-bridge.md`,
  `docs/integrations/telegram.md`, task/resume 추적 문서를 T-242 완료 상태로 갱신했다.
- weekly/daily 사용자 브리프 생성은 후속 `pinvi_telegram_weekly` 범위로 유지했다.

**검증**:

- Linux: `codegraph sync`
- Linux: `uv run --extra dev ruff check ...` (ETL/API targeted)
- Linux: `uv run --extra dev ruff format --check ...` (ETL/API targeted)
- Linux: `PYTHONPATH=. .venv/bin/python -m pytest -q -s tests/test_definitions.py tests/test_telegram_system_outbox.py`
- Linux: `PATH="$PWD/.venv/bin:$PATH" PYTHONPATH=. .venv/bin/python -m pytest -q -s tests/integration/test_admin_etl_provider_sync_api.py -rA`
- Linux: `npm -w @pinvi/schemas run typecheck`, `npm -w @pinvi/api-client run typecheck`,
  `npm -w @pinvi/web run typecheck`, `npm -w @pinvi/web run lint`
- Linux: `npx prettier --check ...`, `git diff --check`

**주의**:

- `uv run` 첫 실행에서 NTFS pytest capture가 임시 파일을 잃어 직접 `.venv/bin/python -m pytest -s`
  방식으로 재실행했다. API 통합 테스트는 fixture가 subprocess로 `alembic`을 호출하므로
  `PATH="$PWD/.venv/bin:$PATH"`가 필요했다.
- root `node_modules/@pinvi/*`가 과거 `tripmate-codex` 경로를 가리켜 웹 typecheck가 처음 실패했다.
  `npm install`을 중단하기 전 workspace symlink가 현재 repo 상대경로로 복구됐고 이후 typecheck/lint는
  통과했다.
- Playwright는 ADR-051 정책상 N150 우선 실행 대상이다. 현재 Codex 세션에는 N150 Playwright runner
  접근 도구가 없어 로컬 Linux/Windows Playwright는 실행하지 않았다.

**다음**: T-243 ETL live / Dagster 운영 게이트로 진행한다.

## 2026-06-28 (codex) — T-289 Linux-only 개발 환경 / ADR-051

**작업**: 사용자 지시에 따라 개발·git·CodeGraph 실행 위치를 Linux로 통일하고, Playwright는
N150 우선 / Windows fallback으로 정리했다.

**변경**:

- `docs/decisions.md`에 ADR-051을 추가하고 ADR-024를 superseded로 표시했다. ADR-017의
  Windows `git.exe` amendment도 ADR-051이 supersede한다고 명시했다.
- `AGENTS.md`, `CLAUDE.md`, `SKILL.md`를 ADR-051 기준으로 동기화했다.
- `docs/dev-environment.md`, `docs/agent-workflow.md`,
  `docs/runbooks/codegraph-worktrees.md`, `docs/agent-failure-patterns.md`를 Linux git /
  Linux native CodeGraph / N150 Playwright 우선 기준으로 재작성했다.
- README 빠른 시작, Sprint ADR 목록, tasks/resume/tasks-done 추적 문서를 갱신했다.
- PR #274(T-241)는 CI success와 inline review thread 0건을 확인하고 squash merge했다.

**검증**:

- Linux: `git worktree repair /mnt/f/dev/pinvi-codex`
- Linux: `git fetch origin && git switch -c agent/codex-linux-dev-workflow origin/main`
- Linux: 최초 `command -v codegraph`가 `/mnt/c/Users/digit/AppData/Roaming/npm/codegraph`로
  잡혀 `npm install -g --prefix "$HOME/.local" @colbymchenry/codegraph`로 Linux native
  `/home/digitie/.local/bin/codegraph`를 설치했다.
- Linux: Linux native `codegraph status && codegraph sync` 통과.

**다음**: 정책 문서 PR 생성/머지 후 T-242 Telegram system summary/outbox ETL로 진행한다.

## 2026-06-28 (codex) — T-241 `pinvi_location_log_archive` Dagster job

**작업**: 위치 접근 로그 archive 후보와 hash-chain bridge 상태를 파괴 작업 없이 집계하는
Pinvi app-owned Dagster asset과 Admin ETL summary 노출을 구현했다.

**변경**:

- `apps/etl`에 `pinvi_location_log_archive` asset을 추가했다. 매일 KST 04:30
  `app.location_access_log`의 6개월 초과 archive 후보, archive tail hash와 active head
  `prev_hash` 연결 상태, 미처리 `location_audit_outbox` blocker, purpose별 후보 수를
  dry-run metadata로 집계한다.
- Dagster definitions/schedules에 `pinvi_location_log_archive_job`과
  `pinvi_location_log_archive_schedule`을 등록했다.
- `/admin/etl/summary`가 `pinvi.location_log_archive` summary를 반환하도록 API schema/service를
  확장했다.
- Web `/admin/etl`에 후보 수, active row 수, pending outbox, chain bridge 일치 여부,
  purpose별 count를 표시했다.
- 실제 archive/delete/anonymize 실행은 T-276 kill-switch/dashboard/evidence log 범위로 유지했다.

**검증**:

- WSL ext4 미러: ETL targeted `ruff check` / `ruff format --check`
- WSL ext4 미러: `python -m pytest -q tests/test_definitions.py tests/test_location_log_archive.py`
- WSL ext4 미러: API targeted `ruff check` / `ruff format --check`
- WSL ext4 미러: `python -m mypy --strict app`
- WSL ext4 미러: `python -m pytest tests/integration/test_admin_etl_provider_sync_api.py -q -rA`
- WSL ext4 미러: `npm -w @pinvi/schemas run typecheck`, `npm -w @pinvi/web run typecheck`,
  `npm -w @pinvi/web run lint`

**다음**: T-241 커밋 후 멈춘다. 재시작 시 사용자 지시에 따라 PR/e2e/merge를 진행하거나,
T-242 Telegram system summary/outbox ETL 진입 전 최근 2일 PR 리뷰 코멘트를 다시 확인한다.

## 2026-06-28 (codex) — T-240 `pinvi_pii_retention` Dagster job

**작업**: PIPA/LBS 보존 기간 만료 후보를 파괴 작업 없이 집계하는 Pinvi app-owned Dagster asset과
Admin ETL summary 노출을 구현했다.

**변경**:

- `apps/etl`에 `pinvi_pii_retention` asset을 추가했다. 매일 KST 04:15 삭제 계정 PII, OAuth identity,
  만료 verification/reset token, 오래된 session, 만료 OAuth transient row, 6개월 초과
  location/admin audit PII 후보를 dry-run metadata로 집계한다.
- Dagster definitions/schedules에 `pinvi_pii_retention_job`과 `pinvi_pii_retention_schedule`을
  등록했다.
- `/admin/etl/summary`가 `pinvi.pii_retention` summary를 반환하도록 API schema/service를 확장했다.
- Web `/admin/etl`에 전체 후보, 삭제 계정, session, token, location log, 권한 계정 제외 수를 표시했다.
- `admin` / `operator` / `cpo` 역할이 있는 삭제 계정은 후보에서 제외하고
  `excluded_privileged_deleted_users`로만 보고한다.
- 실제 delete/anonymize/archive 실행은 T-276 kill-switch/dashboard/evidence log 범위로 유지했다.

**검증**:

- WSL ext4 미러: ETL targeted `ruff check`
- WSL ext4 미러: `uv run --extra dev pytest -q tests/test_definitions.py tests/test_pii_retention.py`
- WSL ext4 미러: API targeted `ruff check`
- WSL ext4 미러: `uv run --extra dev pytest tests/integration/test_admin_etl_provider_sync_api.py -q -rA`
- WSL ext4 미러: `npm -w @pinvi/schemas run typecheck`, `npm -w @pinvi/web run typecheck`,
  `npm -w @pinvi/web run lint`

**다음**: PR 생성 후 e2e/CI/merge를 완료하고, 신규 Task 진입 전 최근 2일 PR 리뷰 코멘트를 다시 확인한다.
다음 구현은 T-241 `pinvi_location_log_archive` Dagster job이다.

## 2026-06-28 (codex) — T-239 `pinvi_email_outbox` Dagster job

**작업**: Pinvi `app.email_queue` 운영 점검 Dagster asset/job과 Admin ETL summary 노출을 구현했다.

**변경**:

- `apps/etl`에 `pinvi_email_outbox` asset을 추가했다. 15분마다 pending due/backoff/stuck,
  failed/bounced/complained, retry exhausted, template별 실패율을 PII 없이 bounded metadata로 남긴다.
- Dagster definitions/schedules에 `pinvi_email_outbox_job`과 `pinvi_email_outbox_schedule`을 등록했다.
- `/admin/etl/summary`가 `pinvi.email_outbox` summary를 반환하도록 API schema/service를 확장했다.
- Web `/admin/etl`에 email outbox due/backoff/stuck/retry exhausted와 template failure rate를 표시했다.
- 실제 메일 발송은 FastAPI lifespan worker가 계속 담당하고, deliverability/suppression 집행은
  T-257/T-277로 유지했다.

**검증**:

- WSL ext4 미러: API targeted `ruff check` / `ruff format --check`
- WSL ext4 미러: `python -m mypy --strict app`
- WSL ext4 미러: `uv run --extra dev pytest tests/integration/test_admin_etl_provider_sync_api.py -q -rA`
- WSL ext4 미러: ETL targeted `ruff check` / `ruff format --check`
- WSL ext4 미러: `uv run --extra dev pytest -q tests/test_definitions.py tests/test_email_outbox.py`
- WSL ext4 미러: `npm -w @pinvi/schemas run typecheck`, `npm -w @pinvi/web run typecheck`,
  `npm -w @pinvi/web run lint`
- Windows Playwright runner: `npm -w @pinvi/web run test:e2e -- admin-etl-provider-sync.e2e.ts --workers=1`

**다음**: PR 생성 후 e2e/CI/merge를 완료하고, 신규 Task 진입 전 최근 2일 PR 리뷰 코멘트를 다시 확인한다.
다음 구현은 T-240 `pinvi_pii_retention` Dagster job이다.

## 2026-06-28 (codex) — T-238 Pinvi app-owned ETL 표준 / ADR

**작업**: Sprint 5의 app-owned ETL job 구현 전에 Pinvi Dagster job 표준을 ADR-050으로 고정했다.

**변경**:

- `docs/decisions.md`에 ADR-050을 추가해 Pinvi `apps/etl`에는 `app` schema 소유 job만 두고,
  feature/provider 적재와 `feature` / `provider_sync` schema 작업은 `kor-travel-map` 책임으로
  유지한다고 명시했다.
- 신규 job 표준으로 import-time side effect 금지, KST schedule, retry/backoff, idempotency,
  bounded metadata/log, `run_failure_sensor` 기반 Sentry/Telegram outbox 알림, destructive dry-run
  gate를 정했다.
- `docs/runbooks/etl.md`와 `docs/architecture/dagster-etl-bridge.md`에 ADR-050 체크리스트와 실패
  알림/파괴적 작업 gate를 반영했다.
- Sprint 5 문서, `AGENTS.md`, `CLAUDE.md`, `docs/tasks.md`, `docs/tasks-done.md`,
  `docs/resume.md`를 같은 기준으로 동기화했다.

**검증**:

- Windows worktree: `git diff --check`

**다음**: PR 생성 후 e2e/CI/merge를 완료하고, 신규 Task 진입 전 최근 2일 PR 리뷰 코멘트를 다시 확인한다.
다음 구현은 T-239 `pinvi_email_outbox` Dagster job이다.

## 2026-06-28 (codex) — T-237 WebSocket backend hardening / metrics

**작업**: Trip WebSocket backend의 운영 관측성과 cap/rate/timeout/permission 회귀 테스트를 보강했다.

**변경**:

- `apps/api/app/services/realtime_metrics.py`를 추가해 WebSocket active connection gauge,
  connection accept/reject counter, close counter, client message counter, broadcast counter,
  send failure counter를 등록했다. metric label은 bounded 값만 쓰고 `trip_id`/`user_id`는 넣지 않는다.
- `RealtimeBroker`가 global broker에서 metric을 기록하도록 하고, custom test broker는
  `metrics_enabled=True`일 때만 metric을 건드리게 했다.
- `WS /ws/trips/{trip_id}` close 경로에 `pinvi.websocket.close` 구조화 로그와 close metric을 추가했다.
- permission denied, rate limit, connection cap, heartbeat timeout 회귀 테스트에 metric delta 검증을
  추가했고, broker 단위 stale-removal/send-timeout metric 테스트를 추가했다.
- WebSocket 문서의 rate-limit grace 설명을 실제 구현처럼 "close까지 slot 유지"로 정정하고,
  Prometheus metric 표를 추가했다.

**검증**:

- WSL ext4 미러: `ruff check app/services/realtime_metrics.py app/services/realtime_broker.py app/api/v1/ws.py tests/unit/test_realtime_broker.py tests/integration/test_ws_trip_channel.py`
- WSL ext4 미러: `ruff format --check app/services/realtime_metrics.py app/services/realtime_broker.py app/api/v1/ws.py tests/unit/test_realtime_broker.py tests/integration/test_ws_trip_channel.py`
- WSL ext4 미러: `mypy --strict app`
- WSL ext4 미러: `pytest -q tests/unit/test_realtime_broker.py`
- WSL ext4 미러: `pytest -q tests/integration/test_ws_trip_channel.py`

**다음**: PR 생성 후 e2e/CI/merge를 완료하고, 신규 Task 진입 전 최근 2일 PR 리뷰 코멘트를 다시 확인한다.

## 2026-06-28 (codex) — T-236a WebSocket multi-client N150 live e2e drill

**작업**: N150 public Web/API를 대상으로 실제 WebSocket broadcast와 reconnect 뒤 Trip snapshot reload를
검증하는 live mutating Playwright drill을 수행했다.

**변경/발견**:

- live mutating 하네스의 클라이언트 직접 close code를 브라우저 허용 범위 밖인 `1012`에서 테스트 전용
  `4000`으로 바꿨다. `1012`는 서버가 보낼 수 있는 close code지만, 브라우저 클라이언트가 직접 호출할
  수 있는 값은 `1000` 또는 `3000~4999` 범위다.
- 운영 `pinvi-api`가 worker 2개로 떠 있으면 HTTP mutation과 WebSocket 연결이 서로 다른 worker에
  배정될 수 있어 process-local realtime broker broadcast가 누락됨을 확인했다. Pinvi compose 기본값과
  `kor-travel-docker-manager` PR #44를 `PINVI_API_WORKERS=1` 계약으로 맞췄다.
- public Web origin의 `/auth/login` preflight가 CORS 400으로 떨어지는 drift를 확인했다.
  `kor-travel-docker-manager` PR #45에서 `PINVI_PUBLIC_API_URL`과 `PINVI_CORS_ALLOWED_ORIGINS`를
  gitignore `.env` 주입값으로 분리해 운영 public origin을 코드/문서에 노출하지 않고 주입하게 했다.

**검증**:

- WSL ext4 미러: `npm -w @pinvi/web run typecheck`
- WSL ext4 미러: `npm -w @pinvi/web run lint`
- Windows Playwright runner: `npm -w @pinvi/web run test:e2e:live-mutating -- --workers=1`
- N150: `pinvi-api` process가 `--workers 1`로 기동하고 API/Web 컨테이너가 healthy임을 확인했다.

**다음**: PR #269를 갱신하고 merge한 뒤 T-237 WebSocket backend hardening / metrics로 진행한다.

## 2026-06-28 (codex) — T-236 WebSocket multi-client collaboration e2e

**작업**: Trip 상세 협업 WebSocket mock e2e를 여러 브라우저 컨텍스트와 재연결 흐름까지 확장했다.
기존 T-236의 N150 staging live 검증은 운영 drill 성격이 커서 T-236a로 분리했다.

**변경**:

- `trip-collab.e2e.ts`에 page별 동적 TripView 응답과 controllable Fake WebSocket helper를 추가했다.
- 2개 브라우저 컨텍스트에서 `presence.update`와 `trip.updated` broadcast reload를 검증했다.
- WebSocket close/reconnect 뒤 새 broadcast가 최신 HTTP snapshot reload로 이어지는지 검증했다.
- 5개 브라우저 컨텍스트에서 presence fan-out와 offline cleanup 상태 문구를 검증했다.
- React Strict Mode 재마운트와 재연결에서 닫힌 socket이 남아도 마지막 active socket으로 서버 이벤트를
  주입하도록 테스트를 정리했다.

**검증**:

- WSL ext4 미러: `npm -w @pinvi/web run typecheck`
- WSL ext4 미러: `npm -w @pinvi/web run lint`
- Windows Playwright runner: `PLAYWRIGHT_BASE_URL=http://localhost:12805 npm -w @pinvi/web run test:e2e -- trip-collab.e2e.ts --workers=1`

**다음**: PR을 만들고 merge한 뒤 신규 Task 진입 전 최근 2일 PR 리뷰 코멘트를 다시 확인한다.
다음 구현은 T-236a WebSocket multi-client N150 live e2e drill이다.

## 2026-06-28 (codex) — T-288 Task 문서 분리 정책 반영

**작업**: `kor-travel-map` task 문서화 정책을 확인하고 Pinvi의 task 추적 문서에도
`tasks.md` / `tasks-done.md` / `resume.md` 분리 규칙을 도입했다.

**변경**:

- `docs/tasks-rule.md`를 추가해 열린 task, 완료 아카이브, task 분리, 신규 task 진입 전
  최근 2일 PR 리뷰 코멘트 확인 규칙을 문서화했다.
- `docs/tasks-done.md`를 추가하고 T-232~T-235 및 T-288 완료 요약을 옮겼다.
- `docs/tasks.md`에서 현재 Sprint 5 완료 항목을 제거하고, legacy 완료 이력 전체 이관을
  `T-288-legacy-task-archive`로 분리했다. 해당 이관은 2026-06-29 완료했다.
- `docs/agent-guide.md`와 `docs/resume.md`의 정본 포인터를 새 정책에 맞췄다.

**발견**: 최근 2일 PR 범위에서 inline review comment는 0건이었다. 사람 top-level 리뷰 코멘트는
#238과 #264의 운영·법무 gap 리뷰 2건이고, #264에서 T-256~T-286으로 이미 반영·답변된 상태다.

**다음**: 문서-only PR을 만들고 merge한 뒤 T-236 WebSocket multi-client collaboration e2e로 진행한다.

## 2026-06-27 (codex) — T-235 Optimistic lock / conflict dialog

**작업**: Trip/POI optimistic lock 409 충돌을 사용자 선택 가능한 다이얼로그로 처리했다.

**변경**:

- `ApiError`에 대한 `isVersionConflictError()` helper를 추가했다.
- Trip 상세 `runMutation`이 `409 VERSION_CONFLICT`를 감지하면 최신 TripView를 재조회하고,
  `ConflictDialog`에서 필드별 서버 값/내 값을 보여준다.
- 사용자는 선택한 내 값만 최신 version으로 재시도하거나, 내 값 전체 LWW 덮어쓰기, 서버 값 사용,
  직접 수정 계속을 선택할 수 있다.
- POI editor는 async 저장 결과가 성공일 때만 닫혀 충돌 시 draft 입력을 유지한다.
- Day rename/delete는 현재 API에 `If-Match`가 없어 T-287 follow-up으로 분리했다.

**검증**:

- WSL ext4 미러: `npm -w @pinvi/api-client run typecheck`
- WSL ext4 미러: `npm -w @pinvi/web run typecheck`
- WSL ext4 미러: `npm -w @pinvi/mobile run typecheck`
- WSL ext4 미러: `npm -w @pinvi/web run test -- conflictResolution.test.ts`
- WSL ext4 미러: `npm -w @pinvi/web run lint`
- WSL ext4 미러: `npm -w @pinvi/web run build`
- WSL ext4 미러: `PATH="$PWD/.venv/bin:$PATH" .venv/bin/python -m pytest tests/integration/test_trips_api.py::test_trip_optimistic_lock tests/integration/test_pois_reorder.py::test_poi_update_stale_version_returns_conflict`
- Windows Playwright runner: `trip-conflict.e2e.ts` 2건

**다음**: PR을 만들고 merge/N150 배포 후 T-236 WebSocket multi-client collaboration e2e로 진행한다.

## 2026-06-27 (codex) — T-234 WebSocket client invalidation / auth close handling

**작업**: Trip WebSocket client의 close code 처리, auth refresh 재연결, UI 상태 안내, realtime event
invalidation key를 구현했다.

**변경**:

- `TripRealtimeClient`가 close code/reason을 `TripRealtimeCloseInfo`로 분류하고 `onClose`,
  `onAuthRefresh`, `refreshing-auth`, `reconnecting`, `permission-denied`, `connection-limited`,
  `rate-limited` 상태를 제공한다.
- `4401` close는 웹에서 `authApi.refresh()` 성공 후 즉시 재연결한다. 실패하면 기존
  `ApiClient.onUnauthorized` 흐름으로 로그인 복귀한다.
- `4403` close는 재연결하지 않고 Trip 상세에 권한 상실 안내와 여행 목록 CTA를 표시한다.
- `4408`/`4429` close는 connection cap/rate-limit 안내와 backoff 상태를 표시한다.
- `tripRealtimeInvalidationKeys()`를 추가해 POI/day/trip/comment domain event별 TanStack Query key를
  정의했다.
- Trip 상세 reload는 in-flight promise를 공유해 HTTP mutation 성공 reload와 WebSocket event reload가
  같은 tick에 겹쳐도 1회 요청으로 합친다.
- `trip-detail.e2e.ts`에 4403 권한 상실과 4429 backoff mock Playwright 케이스를 추가했다.

**검증**:

- WSL ext4 미러: `npm -w @pinvi/api-client run typecheck`
- WSL ext4 미러: `npm -w @pinvi/web run typecheck`
- WSL ext4 미러: `npm -w @pinvi/mobile run typecheck`
- WSL ext4 미러: `npm -w @pinvi/web run test -- tripRealtimeClient.test.ts`
- WSL ext4 미러: `npm -w @pinvi/web run lint`
- WSL ext4 미러: `npm -w @pinvi/web run build`
- Windows Playwright runner: `trip-detail.e2e.ts` 3건

**다음**: PR을 만들고 merge/N150 배포 후 T-235 Optimistic lock / conflict dialog로 진행한다.

## 2026-06-27 (codex) — T-233 리뷰 코멘트 반영 / legal-ops Task 보강

**작업**: PR #264 리뷰 코멘트를 반영해 Sprint 5/6 상세 Task 계획의 누락된 법무/운영/보안 표면을
Task로 보강했다.

**변경**:

- Sprint 5 release gate 직전에 T-256 review gap crosswalk, T-257 email deliverability/provider
  tracking preflight, T-258 Sprint 6 legal/ops implementation prep gate를 추가했다.
- 기존 release candidate gate는 T-259로 조정했다.
- Sprint 6 후속 Task로 T-275~T-286을 추가했다. PIPA incident console, retention 실행/dashboard,
  email deliverability/suppression, DSR intake, content moderation, RBAC grant/revoke, user lifecycle,
  rate-limit/abuse, security threat model, mobile scope, AI companion scope, cross-track #238/#264 gap
  closure가 포함된다.
- `docs/execplan/sprint5-v020-release-plan.md`에 리뷰 항목별 Task crosswalk를 추가했다.
- `docs/tasks.md`, `docs/sprints/SPRINT-5.md`, `docs/sprints/SPRINT-6.md`, `docs/resume.md`를 같은
  번호와 범위로 갱신했다.

**검증**: 문서 diff check와 민감정보 패턴 스캔을 수행한다.

**다음**: PR #264를 merge한 뒤 T-234 WebSocket client invalidation / auth close handling으로 진행한다.

## 2026-06-27 (codex) — T-233 Sprint 5/6 상세 Task 계획

**작업**: Sprint 5 `v0.2.0` 잔여 구현과 Sprint 6 `v1.0.0` 후속 아이템을 Task 단위로 정리했다.

**변경**:

- `docs/execplan/sprint5-v020-release-plan.md`를 추가했다.
- Sprint 5 잔여 Task를 T-234~T-259로 분리했다. WebSocket 후속, optimistic lock/conflict,
  multi-client e2e, ETL job, request timeline/log stream, provider sync 계약, feature detail,
  app integrity, backup/restore, Grafana, Admin live e2e, 지도 마커/색상 parity, release gate를
  포함한다.
- 사용자/Admin 지도뷰의 marker palette, POI custom color/icon, feature snapshot/upstream category
  fallback, selected/broken/cluster 상태 검증을 T-255로 명시했다.
- Sprint 6 초안을 T-260~T-286으로 정리했다. OR-Tools 스마트 정렬, category override,
  Admin notice plan, MCP 운영 실증, backup hot-swap, geofencing, LBS/법무, 성능/보안,
  Odroid+N150 병행 운영, AI companion 분리, v1.0 gate/release를 포함한다.
- ARM image와 GHCR 배포는 제외하고, 운영 노드는 로컬 checkout + 로컬 Docker build 기준으로
  정정했다.
- `docs/tasks.md`, `docs/sprints/SPRINT-5.md`, `docs/sprints/SPRINT-6.md`,
  `docs/resume.md`를 같은 기준으로 갱신했다.

**검증**: 문서 정리 후 `git diff --check`와 민감정보 패턴 스캔을 수행한다.

**다음**: PR 리뷰 반영 후 merge를 진행하고 T-234부터 시작한다.

## 2026-06-27 (codex) — T-232 Trip WebSocket frontend client / presence 첫 연결

**작업**: Sprint 5 WebSocket 협업 게이트의 첫 프론트엔드 수직 슬라이스를 구현했다.

**변경**:

- `packages/api-client/src/websocket.ts`를 추가했다. `TripRealtimeClient`는
  `WS /ws/trips/{trip_id}` URL 생성, heartbeat, `ping`→`pong`, reconnect backoff,
  주입 가능한 WebSocket constructor, event/status/error callback을 제공한다.
- `@pinvi/api-client` public export에 realtime client와 테스트용 최소 WebSocket 타입을 추가했다.
- 사용자 Trip 상세 화면이 실시간 채널에 접속해 presence summary를 보여주고,
  `presence.update` 외 domain event는 250ms debounce reload로 반영한다.
- `tripRealtimeClient.test.ts`를 추가해 URL 변환, open 직후 heartbeat, ping 응답,
  server event forwarding을 검증했다.
- `docs/api/websocket.md`, `CHANGELOG.md`, `docs/tasks.md`, `docs/resume.md`,
  Sprint 5 추적 문서를 갱신했다.

**검증**:

- WSL ext4 미러: `npm -w @pinvi/api-client run typecheck`
- WSL ext4 미러: `npm -w @pinvi/web run typecheck`
- WSL ext4 미러: `npm -w @pinvi/web run test -- tripRealtimeClient.test.ts`
- WSL ext4 미러: `npm -w @pinvi/web run lint`
- WSL ext4 미러: `npm -w @pinvi/mobile run typecheck`

**후속**: TanStack Query invalidation, 공유 presence store, 401 close token refresh, conflict
dialog를 다음 WebSocket task로 분리한다.

## 2026-06-27 (codex) — T-231 v0.2.0 후보 범위 정리

**작업**: `Unreleased`에 쌓인 post-v0.1.0 변경을 Sprint 5 / `v0.2.0` 후보 범위로 재정렬했다.

**변경**:

- `CHANGELOG.md`의 `Unreleased`를 `v0.2.0` 후보로 표시하고, 남은 gate를 명시했다.
- Sprint 5 문서를 in-progress 상태로 바꾸고 이미 main에 반영된 Admin/ETL/Grafana/System 항목과
  남은 gate를 분리했다.
- `docs/sprints/README.md` Sprint 5 상태를 post-v0.1.0 일부 반영 상태로 갱신했다.
- `docs/tasks.md` 다음 작업을 WebSocket, app-owned ETL 추가 job, Loki/request timeline,
  backup/restore 스테이징 훈련 중심으로 정리했다.
- `docs/resume.md` 최신 항목에 같은 범위 정리를 남겼다.

**다음**: `v0.2.0` 구현 gate 중 WebSocket 협업 또는 app-owned ETL 추가 job부터 Task로 쪼개 진행한다.

## 2026-06-27 (codex) — T-230 v0.1.0 릴리즈 상태 정합화

**작업**: `v0.1.0` 릴리즈가 이미 존재하는 상태와 문서의 "tag 대기" 표현 사이 drift를 정리했다.

**확인**:

- Git tag `v0.1.0`은 `2f8da02345581fd3065e9d818352bc187f65b3a9`를 가리킨다.
- GitHub Release `v0.1.0`은 2026-06-13에 게시돼 있다.
- 현재 main `d35f49e1faafa61380d9c2c0e2d6a1cb36d29108`은 post-v0.1.0 변경이다.
- N150 최신 checkout 기준 API/DB/Web/Dagster/`kor-travel-map` smoke는 모두 HTTP 200을 반환했다.

**변경**:

- `CHANGELOG.md`에서 `v0.1.0`을 릴리즈 완료 상태로 바꾸고, `Unreleased`가 post-v0.1.0 변경임을
  명시했다.
- `docs/tasks.md`, `docs/sprints/README.md`, `docs/sprints/SPRINT-4.md`의 "tag 대기" 표현을
  released 상태로 정리했다.
- ADR-016에 맞춰 `AGENTS.md`와 `CLAUDE.md` 현 단계 요약을 함께 갱신했다.
- `docs/resume.md` 최신 항목과 로드맵 표를 실제 release 상태로 맞췄다.

**다음**: v0.2.0 범위 정리로 넘어간다. Odroid 실제 smoke와 backup/restore 복구 훈련은 T-108
설명대로 Sprint 6 운영 게이트로 남긴다.

## 2026-06-27 (codex) — T-229 Admin 완료 감사 / 추적 문서 최신화

**작업**: Admin 보강 프로그램 T-207~T-228의 완료 상태를 다시 감사하고, 추적 문서를 현재 main
상태에 맞췄다.

**변경**:

- `docs/execplan/admin-console-gap-plan.md`의 목적/현재 상태를 초기 placeholder gap 문서에서
  완료 감사 문서로 갱신했다.
- 사용자 명시 요구사항 1~14번을 완료 Task와 API/UI/e2e 증거에 매핑했다.
- `docs/tasks.md`의 Admin 후속 항목과 T-216/T-228 sidebar 설명을 기본 expanded + 선택적
  compact icon-only 토글 기준으로 정정했다.
- `docs/resume.md` 최신 항목에 PR #259 merge, N150 배포 완료, 다음 작업(v0.1.0 릴리즈 정리)을
  반영했다.

**검증**: `git diff --check`가 통과했다. tracked diff URL/IP/credential 패턴 스캔에서 새로 잡힌
값은 민감정보 비노출 정책 문장뿐이었다. 문서-only 변경이므로 N150은 PR merge 후 checkout
fast-forward만 수행하고 컨테이너 재빌드는 생략한다.

**후속**: PR #260을 merge했다. 이후 T-230에서 기존 `v0.1.0` tag/Release 존재를 확인하고
릴리즈 상태 문서를 실제 상태로 정리했다.

## 2026-06-27 (codex) — T-227 Integrity issue status mutation

**작업**: Pinvi Admin `/admin/integrity`에서 `kor-travel-map` integrity issue 상태 조치를 직접
수행할 수 있게 했다.

**결정**:

- `kor-travel-map`의 `/v1/ops/consistency/issues`와 `/v1/ops/consistency/reports`는 read-only다.
- 상태 조치 source of truth는 기존 upstream `PATCH /v1/admin/issues/{issue_id}` 계약이다.
- Pinvi는 `resolve` / `ignore` / `reopen`만 relay한다. 주소/좌표 보정류 action
  (`manual_override`, geocode retry/apply)는 `kor-travel-map` Admin 책임으로 남긴다.

**변경**:

- `KorTravelMapAdminClient.patch_admin_issue()`를 추가해 upstream admin issue PATCH path/body를
  감싼다.
- Pinvi API `POST /admin/integrity/issues/{issue_id}/action`을 추가했다. admin 전용이며,
  `access_reason`과 optional upstream reason을 검증하고 upstream 성공 후
  `integrity_issue.action` audit을 남긴다.
- `@pinvi/schemas`, `@pinvi/api-client`, query keys에 issue action 요청/응답 계약을 추가했다.
- Web `/admin/integrity` issue table에 해결/무시/재오픈 버튼과 reason dialog, 성공 notice,
  list invalidate/refetch를 추가했다.
- `docs/tasks.md`, `docs/resume.md`, 실행 계획을 T-227 완료 상태로 갱신했다.

**검증**: WSL ext4 미러에서 `test_kor_travel_map_admin_client.py` 21건, admin
dedup/integrity/debug integration 7건, ruff, mypy, Web/type package typecheck, 표준 Web lint가
통과했다. Windows Playwright runner는 WSL Next server(12805)를 대상으로
`admin-dedup-integrity-debug.e2e.ts --grep "정합성 페이지"` 1건을 실행했고 통과했다.

**후속**: PR #259를 merge했고 N150 배포와 API/Web/Dagster/upstream smoke를 완료했다.

## 2026-06-27 (codex) — T-228 Admin sidebar 확장/축소 토글 정정

**작업**: 왼쪽 Admin 메뉴를 아이콘 전용으로 고정한 이전 구현을 정정해, 기본은 아이콘+라벨
expanded sidebar이고 필요할 때만 icon-only compact 상태로 접을 수 있게 했다.

**변경**:

- `/admin` layout sidebar의 desktop 기본 폭을 expanded로 바꾸고 그룹 제목과 메뉴 라벨을 표시한다.
- sidebar toggle button을 추가해 expanded/compact 상태를 전환한다.
- compact 상태에서는 기존처럼 아이콘만 보이고, expanded 상태에서는 아이콘과 label이 함께 보인다.
- sidebar 선호 상태는 browser localStorage에 저장한다.
- 기존 active route 판정과 `admin-nav-*` test id는 유지했다.
- `admin-trips.e2e.ts`에 기본 expanded, collapse, expand 동작 assertion을 추가했다.
- T-228을 실행 계획과 tasks/resume에 추가했다.

**검증**: WSL ext4 미러에서 Web typecheck와 Web lint가 통과했다. Windows Playwright runner는
WSL dev server를 대상으로 `admin-trips.e2e.ts`의 여행 상세 focused case 1건을 실행했고 통과했다.

**후속**: PR merge와 N150 배포를 완료했다. 이후 T-229 완료 감사로 추적 문서를 정리했다.

## 2026-06-27 (codex) — T-215 Admin live e2e 확장 + N150 묶음 게이트

**작업**: 최신 Admin 구현 묶음을 N150 live authenticated Playwright gate로 검증하고, 긴 운영
run에서 드러난 테스트 하네스 정책을 보강했다.

**변경**:

- Admin live catalog는 최신 기준 전체 6176건이다. UI matrix 6173건, 로그인 검증 2건,
  catalog sanity 1건으로 구성된다.
- 한 route에 여러 AdminTable이 있는 `provider-sync`, `integrity`, `debug/logs` 화면은 첫
  `admin-table-scroll`을 ready 기준으로 삼도록 했다.
- `/admin/system`은 AdminTable route가 아니므로 `admin-system-containers` ready marker로 검증하고
  sort matrix에서 제외했다.
- 긴 full run 도중 admin access token/cookie TTL을 넘는 경우를 대비해 기본 auth refresh를
  5분으로 줄였다.
- route 진입 또는 navigation 직후 로그인 화면으로 떨어진 경우 UI login을 다시 수행하고 원래
  route로 복귀하도록 했다.
- `docs/runbooks/admin-live-e2e.md`, 실행 계획, tasks/resume을 최신 case count와 N150 gate 결과로
  갱신했다.

**검증**: Windows Playwright runner에서 N150 운영 Web URL을 대상으로
`PINVI_ADMIN_LIVE_CASE_LIMIT=2000` gate를 실행했다. 로그인 검증 2건 + catalog sanity 1건 +
matrix 2000건, 총 2003건이 모두 통과했다(3.1h). 실행 전후 N150 smoke에서 API `/health`,
API `/health/db`, Web `/admin/login`, Dagster, upstream `kor-travel-map` health, Pinvi 컨테이너
healthy 상태를 확인했다. Windows `npm run test:e2e:admin-live:list`는 `6176 tests in 1 file`을
반환했다. WSL ext4 미러에서 Web Prettier check, Web typecheck, Web lint가 통과했다.

**다음**: PR을 만들고 merge한 뒤 N150에 한 번 더 배포한다. 그 후 v0.1.0 릴리즈 정리로 진행한다.

## 2026-06-27 (codex) — T-222 System view Docker / 의존 API 상태

**작업**: Admin `/admin/system` 화면과 `GET /admin/system/detail` API를 추가해 의존 API와 Docker
container 상태를 한 화면에서 볼 수 있게 했다.

**변경**:

- 기존 `/admin/system/summary`는 유지하고, detail endpoint에서 dependency probe와 Docker collector를
  함께 반환한다.
- Docker collector는 Docker Engine Unix socket을 read API로 조회하되, socket 없음/권한 없음/API 오류를
  endpoint 실패로 만들지 않고 `unknown` 또는 `down` 상태로 강등한다.
- container 응답은 id/name/image/state/status/health/compose project/service만 포함한다. raw labels,
  env, 운영 도메인, secret은 노출하지 않는다.
- `PINVI_DOCKER_SOCKET_PATH`, timeout, container limit 설정과 env 예시를 추가했다. compose에는 socket을
  기본 mount하지 않는다.
- Web `/admin/system` route와 sidebar 메뉴를 추가하고, live matrix route/table 목록에 포함했다.
- API integration과 Windows Playwright mock e2e를 추가했다.

**검증**: 로컬 WSL ext4 미러에서 API ruff format/check, 앱 코드 mypy,
`test_admin_system_summary_api.py` 3건, Web Prettier check, Web typecheck, Web lint,
Web Vitest 27건, Web production build가 통과했다. Playwright는 Windows에서 실행했고, WSL Next
서버(12805)를 띄워 `admin-priority3.e2e.ts` 시스템 화면 케이스 1건이 통과했다.

**다음**: PR을 만들고 merge한 뒤 T-215 Admin live e2e 확장 + N150 묶음 게이트로 진행한다.

## 2026-06-27 (codex) — T-221 Dashboard 운영 현황 그래프 / 부하 / 용량

**작업**: Admin `/admin` 대시보드가 단순 count 카드에서 실제 운영 현황을 훑어볼 수 있는
그래프/부하/용량 화면으로 확장되도록 API와 Web을 보강했다.

**변경**:

- `GET /admin/stats/overview`에 `generated_at`, API 실패율, API latency P95, 24시간 hourly
  series, 서버 load average, 첨부 저장소/전역 quota/사용자 quota override/디스크 사용량 snapshot을
  추가했다.
- 통계 endpoint는 storage settings가 없을 때 DB row를 만들지 않고 기본값만 반환한다.
- 디스크 사용량은 `PINVI_BACKUP_DIR`의 가장 가까운 존재 경로 기준 숫자만 반환하고, raw path,
  운영 도메인, secret은 응답하지 않는다.
- `@pinvi/schemas`와 `@pinvi/api-client` 소비 타입을 새 응답 계약에 맞췄다.
- Web `/admin`은 API 호출/실패와 가입/여행 생성 막대 그래프, 서버 부하, 디스크 사용률,
  첨부 저장소 사용량/한도 요약을 표시한다.
- `admin-priority3` API integration과 Playwright mock e2e에 새 필드를 추가했다.

**검증**: 로컬 WSL ext4 미러에서 `ruff check`, 앱 코드 mypy, `test_admin_priority3_api.py` 3건,
Web Prettier check, Web typecheck, Web lint, Web Vitest 27건, Web production build가 통과했다.
테스트 파일까지 포함한 mypy는 기존 fixture 인자 타입 미기재 패턴에서 실패해 앱 코드 대상으로
범위를 좁혀 확인했다. Playwright는 Windows에서 실행했고, WSL Next 서버(12805)를 띄워
`admin-priority3.e2e.ts` 대시보드 케이스 1건이 통과했다.

**다음**: PR을 만들고 merge한 뒤 T-222 System view Docker / 의존 API 상태로 진행한다.

## 2026-06-27 (codex) — T-218 prod Grafana 주소 반영

**작업**: Admin `/admin/grafana`가 prod Web 이미지에서 실제 public Grafana origin을 쓰도록
빌드타임 env와 compose 주입 경로를 정리했다. 실제 운영 도메인은 tracked 파일에 남기지 않았다.

**변경**:

- Web Docker build/runtime stage에 `NEXT_PUBLIC_GRAFANA_URL`,
  `NEXT_PUBLIC_GRAFANA_DASHBOARD_PATH` ARG/ENV를 추가했다.
- `infra/docker-compose.app.yml` app-web build args에 같은 값을 전달하고, Grafana 컨테이너
  `GF_SERVER_ROOT_URL`도 `NEXT_PUBLIC_GRAFANA_URL`과 맞췄다.
- dev/app compose의 Grafana 환경은 embedding/anonymous viewer 설정과 public root URL을 함께
  갖는다.
- `infra/.env.prod.example`, `.env.example`, docker/observability/Grafana runbook은
  `grafana.example.com` placeholder만 사용하도록 정리했다.
- `/admin/grafana` URL 조합 로직을 `apps/web/lib/admin/grafana.ts`로 분리하고 prod URL 조합 및
  fallback Vitest를 추가했다.

**검증**: 로컬 WSL ext4 미러에서 Web Vitest 27건, Web typecheck, Web lint, Web production build,
compose config parse, Prettier check가 통과했다. Playwright는 Windows에서 실행했고, WSL Next
서버(12805)를 띄워 `admin-grafana.e2e.ts` 1건과 admin-live catalog assertion 1건이 통과했다.
N150 live는 T-215 묶음 게이트로 보류한다.

**다음**: PR을 만들고 merge한 뒤 T-221 Dashboard 운영 현황 그래프/부하/용량 상세보기로 진행한다.

## 2026-06-27 (codex) — T-214 Seed / reset dev-only 안전장치

**작업**: Admin `/admin/seed`, `/admin/reset` placeholder를 dev/staging 전용 dry-run 화면으로
교체했다. production에서는 router include를 하지 않고, endpoint guard도 404를 반환한다.

**변경**:

- Pinvi API에 `GET /admin/seed/scenarios`, `POST /admin/seed/scenarios/{scenario_key}`,
  `GET /admin/reset/status`, `POST /admin/reset`를 추가했다.
- 실제 DB reset/seed 실행은 노출하지 않고 `dry_run=true`만 지원한다. `false`는
  `422 DRY_RUN_ONLY`로 거절한다.
- seed는 scenario별 `RUN <scenario_key>`, reset은 `RESET` 확인 문구와 `access_reason`을 요구한다.
- 성공한 dry-run은 `dev_seed.dry_run` 또는 `dev_reset.dry_run` audit을 남긴다.
- Web `/admin/seed`, `/admin/reset`은 dry-run form과 production 404 비활성 상태를 표시한다.
- `admin-live-matrix.live.ts`에서 seed/reset을 placeholder에서 실제 route로 전환했다.

**검증**: 로컬 WSL ext4 미러에서 API ruff format check, ruff check, mypy,
`test_admin_seed_reset_api.py` 4건, schemas/api-client typecheck, Web typecheck, Web lint,
schemas Vitest, Web production build가 통과했다. Playwright는 Windows에서 실행했고, WSL Next
서버(12805)를 띄워 `admin-seed-reset.e2e.ts` 3건과 admin-live catalog assertion 1건이 통과했다.
N150 live는 T-215 묶음 게이트로 보류한다.

**다음**: PR을 만들고 merge한 뒤 T-218 prod Grafana 주소 반영으로 진행한다.

## 2026-06-27 (codex) — T-213 Category mapping 운영 뷰

**작업**: Category mapping source of truth를 `kor-travel-map` `/v1/categories`로 결정하고,
Admin `/admin/category-mapping`을 read-only 운영 화면으로 교체했다.

**변경**:

- Pinvi API에 `GET /admin/category-mappings`를 추가했다. `include_counts`, `active_only`는
  upstream에 전달하고, `q`는 code/label/path/tier/icon 로컬 필터로 적용한다.
- 응답은 `source_of_truth`, `mode=read_only`, total/filtered/active/inactive count,
  `db_feature_total`, category tier/db count 필드를 포함한다.
- `@pinvi/schemas`, `@pinvi/api-client`, query keys에 admin category mappings read 계약을 추가했다.
- Web `/admin/category-mapping`은 summary, 검색, active/count filter, marker swatch preview,
  fallback/icon drift 표시, JSON export 초안을 제공한다.
- `docs/design/marker-palette.md`와 `docs/data-model.md`의 오래된 `app.category_mappings` 전제를
  upstream source-of-truth 기준으로 정리했다.
- `admin-live-matrix.live.ts`에서 category mapping route를 placeholder가 아닌 table route로 전환했다.

**검증**: 로컬 WSL ext4 미러에서 API ruff format check, mypy,
`test_admin_category_mappings_api.py` 2건, schemas/api-client/web typecheck, Web lint,
schemas Vitest, Web production build가 통과했다. Playwright는 Windows에서 실행했고, WSL Next
서버(12805)를 띄워 `admin-category-mapping.e2e.ts` 1건과 admin-live catalog assertion 1건이
통과했다. N150 live는 T-215 묶음 게이트로 보류한다.

**다음**: PR을 만들고 merge한 뒤 T-214 Seed / reset dev-only 안전장치와 운영 비활성화로 진행한다.

## 2026-06-27 (codex) — T-226 Dedup verdict mutation

**작업**: Admin `/admin/dedup-review`에서 pending dedup 후보를 판정할 수 있게 했다. Pinvi는
dedup 판단의 source of truth를 만들지 않고, `kor-travel-map`의
`PATCH /v1/admin/dedup-reviews/{review_id}` 계약을 relay한다.

**변경**:

- `KorTravelMapAdminClient.decide_dedup_review`를 추가했다.
- Pinvi API에 `POST /admin/dedup-review/{review_id}/verdict`를 추가했다.
- 요청은 `decision`, `access_reason`, 선택 `kor_travel_map_reason`, `decision=merged`의
  `master_feature_id`를 검증한다.
- 성공 시 `dedup_review.decide` audit을 같은 transaction에서 남기고, `X-Request-Id` UUID를
  보존한다.
- 공통 `ops_proxy` error mapping에 upstream 404/409와 request id parsing을 추가했다.
- `@pinvi/schemas`, `@pinvi/api-client`, query keys에 dedup verdict 계약을 추가했다.
- Web `/admin/dedup-review` detail panel에 pending 후보 verdict form, master feature 선택,
  Pinvi audit 사유, upstream reason, 성공/실패 표시를 추가했다.
- `kor-travel-map` consistency issue/report 경로는 현재 GET-only라 integrity status/fix mutation은
  T-227로 분리했다.

**검증**: 로컬 WSL ext4 미러에서 API ruff format check, mypy,
`test_kor_travel_map_admin_client.py` + `test_admin_dedup_integrity_debug_api.py` 26건,
schemas/api-client/web typecheck, Web lint, schemas Vitest, Web production build를 통과했다.
Playwright는 Windows에서 실행했고, WSL Next 서버(12805)를 띄워
`admin-dedup-integrity-debug.e2e.ts` 3건과 admin-live catalog assertion 1건이 통과했다.
N150 live는 T-215 묶음 게이트로 보류한다.

**다음**: 검증 후 PR을 만들고 merge한 뒤 T-213 Category mapping 실제 기능 및 source of truth
결정으로 진행한다. T-227은 upstream integrity mutation 계약이 생기면 착수한다.

## 2026-06-27 (codex) — T-212 Dedup / integrity / debug logs 운영 화면

**작업**: Admin `/admin/dedup-review`, `/admin/integrity`, `/admin/debug/logs`를 실제
read-only 운영 조회 화면으로 교체했다. `kor-travel-map` dedup review, consistency issue/report,
sanitized system/API logs를 Pinvi Admin에서 확인할 수 있게 했다.

**변경**:

- `KorTravelMapAdminClient`에 `list_dedup_reviews`, `list_integrity_issues`,
  `list_consistency_reports`, `list_system_logs`, `list_ops_api_call_logs`를 추가했다.
- Pinvi API에 `GET /admin/dedup-review`, `GET /admin/integrity/issues`,
  `GET /admin/integrity/reports`, `GET /admin/debug/logs/system`,
  `GET /admin/debug/logs/api-calls`를 추가했다.
- provider sync와 dedup/integrity/debug route가 같은 upstream ops error mapping을 쓰도록
  `ops_proxy` helper를 추가했다.
- `@pinvi/schemas`, `@pinvi/api-client`, query keys에 새 read-only 계약을 추가했다.
- Web `/admin/dedup-review`는 status/search/min score 필터, 후보 table, feature A/B detail panel을
  제공한다.
- Web `/admin/integrity`는 issue status/severity/provider 필터와 report severity 필터, issue/report
  table을 제공한다.
- Web `/admin/debug/logs`는 system log level/source/q 필터와 upstream API call method/min status/path
  필터를 제공한다.
- `admin-live-matrix.live.ts`에서 세 route를 table route로 전환하고 filter/sort live case를 추가했다.
- dedup verdict, integrity status/fix mutation은 reason/audit/idempotency/kill-switch 기준이 필요해
  T-226으로 분리했다.

**검증**: 로컬 WSL ext4 미러에서 API `ruff check`, mypy,
`test_kor_travel_map_admin_client.py` + `test_admin_dedup_integrity_debug_api.py` +
`test_admin_etl_provider_sync_api.py` 28건, schemas/api-client/web typecheck, Web lint,
schemas Vitest, Web production build를 통과했다. Playwright는 Windows에서 실행했고,
WSL Next 서버(12805)를 띄워 `admin-dedup-integrity-debug.e2e.ts` 3건과 admin-live catalog assertion
1건이 통과했다. N150 live는 T-215 묶음 게이트로 보류한다.

**후속**: T-212 PR은 merge됐고, T-226에서 dedup verdict mutation을 완료했다.

## 2026-06-27 (codex) — T-220 ETL / provider sync / Dagster 운영 화면

**작업**: Admin `/admin/etl`과 `/admin/provider-sync`를 실제 운영 조회 화면으로 교체했다.
Pinvi app-owned ETL 정의와 `kor-travel-map` provider ETL 상태를 같은 Admin 흐름에서 확인할 수
있게 했다.

**변경**:

- `KorTravelMapAdminClient`에 `kor-travel-map` `/v1/ops/dagster/summary`, `/v1/ops/metrics`,
  `/v1/ops/providers`, `/v1/ops/import-jobs` read method를 추가했다.
- Pinvi API에 `GET /admin/etl/summary`, `GET /admin/provider-sync`,
  `GET /admin/provider-sync/import-jobs`를 추가했다. `/admin/etl/summary`는 Pinvi Dagster registry와
  upstream ops 요약을 결합하고, upstream 일부 장애는 `degraded`/`down` 상태로 강등한다.
- Pinvi ETL registry는 현재 실제 정의인 `pinvi_kasi_special_days`, `kasi_special_days_job`,
  `kasi_poi_rise_set_job`, `kasi_special_days_schedule`을 노출한다.
- `@pinvi/schemas`, `@pinvi/api-client`, query keys에 ETL/provider sync 계약을 추가했다.
- Web `/admin/etl`은 Pinvi Dagster 상태, asset/job/schedule 목록, map Dagster counts,
  recent runs, provider import job status filter/table을 표시한다.
- Web `/admin/provider-sync`는 provider/dataset key 검색과 import job status filter/table을 제공한다.
- `admin-live-matrix.live.ts`에서 `/admin/etl`, `/admin/provider-sync`를 table route로 전환하고
  filter/sort live case를 추가했다.
- API 문서, Admin 실행계획, tasks/resume/changelog를 갱신했다.

**검증**: 로컬 WSL ext4 미러에서 API `ruff check`, mypy,
`test_kor_travel_map_admin_client.py` + `test_admin_etl_provider_sync_api.py` 22건,
schemas/api-client/web typecheck, Web lint, schemas Vitest, Web production build를 통과했다.
Playwright는 Windows에서 실행했고, WSL Next 서버(12805)를 띄워
`admin-etl-provider-sync.e2e.ts` 2건과 admin-live catalog assertion 1건이 통과했다. N150 live는
T-215 묶음 게이트로 보류한다.

**다음**: 검증 후 PR을 만들고 merge한 뒤 T-212 Dedup review / integrity / debug logs 운영 화면으로
진행한다.

## 2026-06-27 (codex) — T-210 Pinvi feature request / upstream change request 운영 통합

**작업**: Admin `/admin/features/change-requests`를 실제 운영 화면으로 교체하고, Pinvi 사용자
feature 제안 검토 큐와 `kor-travel-map` upstream change request 큐를 이어 볼 수 있게 했다.

**변경**:

- `KorTravelMapAdminClient.list_change_requests()`에 status/action/q filter를 추가하고, upstream
  409 중 `LOCK_BUSY`가 아닌 상태 충돌을 `INVALID_STATE` 계열 409로 보존하도록 했다.
- Pinvi API에 `/admin/features/change-requests`, `/approve`, `/reject` proxy endpoint를 추가했다.
  mutation은 admin 전용이며 upstream 성공 후 `feature_change_request.approve|reject` audit을 남긴다.
- `@pinvi/schemas`, `@pinvi/api-client`, query keys에 change request 목록/액션 계약을 추가했다.
- Web `/admin/features/change-requests`는 filter/table/detail payload inspector, reason 입력,
  approve/reject action, optimistic update와 실패 rollback을 제공한다.
- 기존 `/admin/feature-requests`는 upstream `request_id`가 있으면 변경 요청 큐로 이동하는 링크를
  표시한다.
- API 문서, Admin 실행계획, tasks/resume/changelog와 e2e/live matrix를 갱신했다.

**검증**: 로컬 WSL ext4 미러에서 API `ruff check`, mypy,
`test_kor_travel_map_admin_client.py` + `test_admin_features_api.py` +
`test_admin_feature_requests_api.py` 28건, schemas/api-client/web typecheck, Web lint,
Web production build를 통과했다. Playwright는 Windows에서 실행했고, WSL Next 서버(12805)를 띄워
`admin-feature-change-requests.e2e.ts` + `admin-feature-requests.e2e.ts` 5건이 통과했다.
N150 live는 T-215 묶음 게이트로 보류한다.

**다음**: 검증 후 PR을 만들고 merge한 뒤 T-220 `/admin/etl` + provider sync + Dagster 운영 화면으로
진행한다.

## 2026-06-27 (codex) — T-225 여행계획/날짜/POI 복사·이동·삭제 오케스트레이션

**작업**: 추가 요청 14번을 T-225로 구현했다. Admin이 여행계획, 날짜, POI를 복사·이동·삭제하고,
삭제/이동 전 영향도와 하위 항목 처리 정책을 확인할 수 있게 했다.

**변경**:

- Admin operation schema와 `AdminOperationImpact` / `AdminOperationResult` 계약을 추가했다.
- `/admin/trips/{trip_id}`에 trip operation impact, copy, owner move, delete endpoint를 추가했다.
  trip copy는 기존 사용자 copy 흐름을 `commit=false`로 재사용해 admin audit과 같은 transaction에
  묶는다.
- `/admin/trips/{trip_id}/days/{day_index}`에 day operation impact, copy, move, delete endpoint를
  추가했다. 대상 여행/day로 POI, 첨부, 댓글을 move/delete 정책에 따라 처리한다.
- `/admin/pois/{poi_id}`에 POI operation impact, copy, move, delete endpoint를 추가했다.
- 현 DB FK 구조상 day/POI/첨부 orphan은 허용하지 않고, impact API와 Web dialog가 불가 사유를
  표시한다.
- `@pinvi/schemas`, `@pinvi/api-client`, Web `/admin/trips/{trip_id}`,
  `/admin/pois/{poi_id}` 상세 화면에 운영 작업 dialog와 e2e 테스트를 추가했다.
- API 문서와 Admin 실행계획, tasks/resume/changelog를 갱신했다.

**검증**: 로컬 WSL ext4 미러에서 API `ruff check`, mypy,
`pytest tests/integration/test_admin_trips_api.py tests/integration/test_admin_pois_api.py -q`
(18 passed), schemas/api-client/web typecheck, Web lint, Web production build를 통과했다.
Playwright는 Windows에서 실행했고, WSL Next 서버(12805)를 재사용해
`admin-trips.e2e.ts` + `admin-pois.e2e.ts` 8건이 통과했다.

**다음**: T-225 PR merge 후 T-210 Pinvi feature request와 upstream change request 운영 통합으로
복귀한다.

## 2026-06-27 (codex) — T-224 여행/날짜/POI 파일 업로드와 용량 정책

**작업**: 추가 요청 13번을 T-224로 구현했다. 사용자가 여행계획, 날짜, POI에 파일을 업로드하고,
사용자와 Admin이 업로드 파일을 모아 보며, Admin이 전역/사용자별 파일 용량 정책을 관리할 수 있게 했다.

**변경**:

- `app.storage_settings`에 파일 정책 3종(개별 파일 최대, 여행계획 총량, 사용자 총량)을 추가하고,
  `app.users`에 사용자별 override 3종을 추가했다.
- `app.curated_plan_attachments`에 `trip_day_index`를 추가해 Trip day 첨부를 표현하고,
  여행/날짜/POI attachment quota를 DB metadata 기준으로 검사한다.
- API에 `/trips/{trip_id}/days/{day_index}/attachments*`, `/trips/{trip_id}/files`,
  `/users/me/files`, `/admin/files`, `/admin/settings/files`,
  `/admin/users/{user_id}/file-quota`를 추가했다.
- Admin 변경은 `settings.files_update`, `user.file_quota_update`, `attachment.delete` audit으로 기록한다.
- `@pinvi/schemas`, `@pinvi/api-client`, Web `/files`, `/admin/files`,
  `/admin/users/{user_id}`, Trip detail attachment UI를 새 계약에 맞췄다.
- API 문서, Admin 실행계획, tasks/resume를 갱신했다.

**검증**: 로컬 WSL ext4 미러에서 API `ruff check`, mypy,
`test_trips_api.py` + `test_admin_users_api.py` 27건, `packages/schemas` /
`packages/api-client` / `apps/web` typecheck, Web lint, Web production build를 통과했다.
Playwright는 Windows에서 실행했고, WSL Next 서버(12805)를 재사용해 신규 `admin-files.e2e.ts` /
`my-files.e2e.ts` 2건과 기존 `admin-users`, `admin-trips`, `trip-attachment`, `trip-detail` 8건이 통과했다.

**다음**: T-224 PR merge 후 T-225 여행계획/날짜/POI 복사·이동·삭제 오케스트레이션으로 진행한다.

## 2026-06-27 (codex) — T-223 사용자 아바타 / RustFS 이미지 관리

**작업**: 추가 요청 12번을 T-223으로 구현했다. 사용자와 Admin이 RustFS에 저장된 아바타 이미지를
조회, 업로드, 교체, 삭제할 수 있게 했다.

**변경**:

- `app.users`에 아바타 RustFS 객체 메타(`avatar_bucket`, `avatar_storage_key`, MIME, 크기,
  갱신 시각)를 추가했다.
- `app.storage_settings` 단일 행을 추가해 전역 아바타 최대 업로드 크기를 운영 중 변경할 수 있게 했다.
- 사용자 API에 `/users/me/avatar/upload-url`, `PUT/DELETE /users/me/avatar`,
  `GET /users/me/avatar/download-url`을 추가했다.
- Admin API에 `/admin/users/{user_id}/avatar/*`와 `/admin/settings/avatar`를 추가했다.
  Admin 변경은 `user.avatar_replace`, `user.avatar_delete`, `settings.avatar_update` audit으로 기록한다.
- `@pinvi/schemas`, `@pinvi/api-client`, Web `/profile`, Web `/admin/users/{user_id}`를 새 계약에 맞췄다.
- API 통합 테스트와 Windows Playwright mock E2E를 추가했다.

**검증**: 로컬 WSL ext4 미러에서 API `ruff check`, mypy, `test_storage_keys.py` 9건,
`test_user_avatar_api.py` + `test_admin_users_api.py` 7건, schemas/api-client/web typecheck,
Web lint, Web production build가 통과했다. Playwright는 Windows에서 실행했고,
WSL Next 서버(12805)를 재사용해 `admin-users.e2e.ts` + `profile-avatar.e2e.ts` 4건이 통과했다.

**다음**: T-223 PR merge 후 T-224 여행/날짜/POI 파일 업로드와 용량 정책으로 진행한다.

## 2026-06-27 (codex) — T-219 POI Admin 직접 생성

**작업**: 추가 요청 7번을 T-219로 구현했다. Admin이 특정 여행계획/day에 POI를 직접 생성하고
생성 사유를 감사 로그에 남길 수 있게 했다.

**변경**:

- `POST /admin/pois`를 추가했다. admin 전용이며 trip 존재 여부를 검증한다.
- admin POI 생성은 `app.trip_day_pois` row, 필요 시 `trip_days` row, KASI rise/set 초기 row,
  `poi.create` audit을 같은 transaction으로 처리한다.
- snapshot 기반 trip primary region 보정은 사용자 POI 생성과 같은 규칙을 따른다.
- `@pinvi/schemas`와 `@pinvi/api-client`에 `AdminPoiCreateRequest` / `createPoi`를 추가했다.
- Web `/admin/pois`에 trip 검색/선택 기반 생성 dialog를 추가했다. POI 이름/좌표/주소는
  `feature_snapshot`으로 조립하고, 생성 성공 시 POI 상세 화면으로 이동한다.
- API 문서와 Admin 실행 계획, tasks/resume/changelog를 갱신했다.

**검증**: 로컬 WSL ext4 미러에서 API focused pytest 8건, API `ruff check`, focused mypy,
`packages/schemas`/`packages/api-client`/`apps/web` typecheck, Web lint, Web production build를
통과했다. WSL Next 서버(12805)를 Windows Playwright runner가 재사용하는 방식으로
`admin-pois.e2e.ts` 3건이 통과했다.

**다음**: T-219 PR merge 후 T-223 사용자 아바타/RustFS 이미지 관리로 진행한다.

## 2026-06-27 (codex) — T-217 Trip Admin 직접 생성

**작업**: 추가 요청 5번을 T-217로 구현했다. Admin이 사용자 owner를 선택해 여행계획을 직접
생성하고, 생성 사유를 감사 로그에 남길 수 있게 했다.

**변경**:

- `POST /admin/trips`를 추가했다. admin 전용이며 owner 존재/활성 여부를 검증한다.
- admin trip 생성은 trip row와 `trip.create` audit을 같은 transaction에 기록한다. owner email
  원문은 응답/감사 로그에 남기지 않고 마스킹 값만 사용한다.
- `@pinvi/schemas`와 `@pinvi/api-client`에 `AdminTripCreateRequest` / `createTrip`을 추가했다.
- Web `/admin/trips`에 owner 검색/선택 기반 생성 dialog를 추가했다. 생성 성공 시 생성된 trip
  상세 화면으로 이동한다.
- API 문서와 Admin 실행 계획, tasks/resume/changelog를 갱신했다.

**검증**: 로컬 WSL ext4 미러에서 API focused pytest 7건, API `ruff check`, focused mypy,
`packages/schemas`/`packages/api-client`/`apps/web` typecheck, Web lint, Web production build를
통과했다. WSL Playwright mock e2e는 Chromium 바이너리 부재로 실행 전 실패했으나, WSL Next
서버(12805)를 Windows Playwright runner가 재사용하는 방식으로 `admin-trips.e2e.ts` 3건이 통과했다.

**다음**: T-217 PR merge 후 T-219 POI Admin 직접 생성으로 진행한다.

## 2026-06-27 (codex) — T-216 Trip Admin 상세 운영성 보강

**작업**: 추가 요청 1~4번, 11번을 T-216으로 구현했다. Admin 좌측 메뉴 active state가
route와 무관하게 dashboard처럼 보이는 문제를 고치고, 여행 상세 운영 화면에 날짜/POI와 사용자
동선을 보강했다.

**변경**:

- Admin sidebar를 icon-only compact view로 전환했다. active state는 가장 긴 href prefix 기준으로
  계산하고, icon link에 title/aria-label/`aria-current`를 부여했다.
- `/admin/trips/{trip_id}` 상세 API에 `days`와 `pois`를 추가했다. POI는 snapshot 기반
  label/주소/좌표, 일정, 메모, 비용, URL, 추가자 마스킹 정보를 포함한다.
- Trip 상세 UI에서 owner/가입 동반자/POI 추가자를 `/admin/users/{user_id}`로 연결하고,
  미가입 초대자는 별도 상태로 표시한다.
- 상세 계획 섹션에 day/POI 목록을 추가하고, POI row 클릭 시 지도 preview, snapshot, 상세정보,
  `/admin/pois/{poi_id}` 링크를 가진 dialog를 띄우도록 했다.
- 추가 요청 12~14번은 T-223 사용자 아바타/RustFS 이미지 관리, T-224 여행/날짜/POI 파일 업로드와
  용량 정책, T-225 여행계획/날짜/POI 복사·이동·삭제 오케스트레이션으로 분리해 execplan/tasks에
  추가했다.

**검증**: 로컬 WSL ext4 미러에서 API focused pytest 4건, API `ruff check`, focused mypy,
`packages/schemas`/`packages/api-client`/`apps/web` typecheck, Web lint, Web production build를
통과했다. local Playwright mock e2e는 WSL Chromium 바이너리 부재로 실행 전 실패했다.

**다음**: T-216 PR merge 후 T-217 여행계획 Admin 직접 생성에 진입한다. T-210 WIP stash는
보존 중이다.

## 2026-06-27 (codex) — T-209 Admin Features read proxy / 실제 화면

**작업**: `kor-travel-map` Admin의 feature 목록/상세 화면과 API 계약을 참고해 Pinvi
`/admin/features` placeholder를 실제 read-only 운영 화면으로 바꿨다.

**변경**:

- `KorTravelMapAdminClient`에 `GET /v1/admin/features`와
  `GET /v1/admin/features/{feature_id}` read method를 추가했다. 반복 query(`kind`,
  `category`, `status`, `provider`, `dataset_key`, `issue_type`)와 cursor/sort/order를 그대로
  upstream에 전달한다.
- FastAPI `/admin/features` / `/admin/features/{feature_id}` proxy router를 추가했다. admin/operator
  전용이며 Pinvi DB `feature.*`를 직접 조회하지 않는다.
- `@pinvi/schemas`, `@pinvi/api-client`, query keys에 Admin feature 목록/상세 계약을 추가했다.
- Web `/admin/features`를 검색/필터/table/cursor pagination/detail inspector로 교체했다. 상세는
  feature core, sources, issues, overrides, versions, change requests, files 묶음을 확인한다.
- live matrix에서 `/admin/features`를 table route로 전환하고 feature filter/sort case를 추가했다.
  mock e2e fixture도 Pinvi proxy 호출과 상세 inspector 검증을 포함하도록 보강했다.

**검증**: 로컬 WSL ext4 미러에서 API focused pytest 15건, API `ruff check`,
`packages/schemas`/`packages/api-client`/`apps/web` typecheck, Web lint, schemas Vitest,
Admin live catalog/list(5966 cases), Admin live catalog assertion, Web `next build`를 통과했다.
local Playwright mock e2e는 WSL Chromium 바이너리 부재로 실행 전 실패했다. N150 live 실행은
T-215 묶음 게이트로 보류한다.

**다음**: T-209 PR merge 후 T-210에서 Pinvi feature request와 upstream change request 운영 통합을
진행한다.

## 2026-06-27 (codex) — T-208 Admin IA / 대시보드 상태판

**작업**: Admin 구현 프로그램의 첫 코드 Task로 메뉴 구조와 대시보드 상태판을 보강했다.

**변경**:

- `/admin` sidebar를 Pinvi 운영 / 지도 데이터 / 시스템 운영 그룹으로 재정렬했다.
- `Features`, `Feature 변경 요청`, `Dedup review`, `Provider sync`, `정합성`, `Debug logs`
  placeholder route를 추가하고 기존 placeholder 문구를 Task ID + 기능 gap 중심으로 바꿨다.
- `/admin/system/summary` read-only API를 추가했다. admin/operator만 접근 가능하며 Pinvi API,
  DB, Web, Dagster, `kor-travel-map` API, RustFS 상태를 `ok/degraded/down/unknown`으로 요약한다.
  raw URL, 운영 도메인, secret은 응답에 넣지 않는다.
- `@pinvi/schemas`, `@pinvi/api-client`, Web 대시보드를 새 system summary 계약에 맞췄다.
- `apps/web/e2e/admin-live-matrix.live.ts`에 새 route와 대시보드 상태 카드 검사를 추가했다.

**검증**: 로컬 WSL ext4 미러에서
`pytest tests/integration/test_admin_system_summary_api.py tests/integration/test_admin_priority3_api.py tests/integration/test_bootstrap_admin.py -q`
(9 passed), API `ruff check`, `packages/schemas`/`packages/api-client`/`apps/web` typecheck,
Web lint, Admin live catalog/list(3633 cases), Admin live catalog assertion, schemas Vitest,
Web `next build`를 통과했다. N150 live browser 실행은 T-215 묶음 게이트로 보류했다.

**다음**: T-208 PR merge 후 T-209에서 `kor-travel-map` Admin proxy foundation과 `/admin/features`
실제 검색/상세 화면을 구현한다.

## 2026-06-27 (codex) — Admin 계획 리뷰 차단 이슈 반영

**작업**: 다른 에이전트가 `docs/execplan/admin-console-gap-plan.md`를 리뷰했고, 구현 진입 전
차단 이슈 2건을 반환했다. 첫째, 공개 추적 문서에 N150 bootstrap admin 이메일/비밀번호 조합으로
읽힐 수 있는 표현이 있었다. 둘째, T-214 seed/reset production 정책이 `404 또는 disabled 응답`을
허용해 기존 `docs/api/admin.md` / SPEC의 router 미등록/404 정책보다 약했다.

**변경**:

- `docs/resume.md`, `docs/journal.md`, `docs/runbooks/{admin,deploy,docker-app}.md`,
  `docs/architecture/map-marker-design.md`, `docs/tasks.md`에서 공개 credential 조합 표현을
  제거하고 placeholder 또는 "bootstrap 대상 계정"으로 바꿨다.
- T-214는 production에서 seed/reset router 미등록 + API 404로 고정했다.
- 보완 권고를 반영해 dedup route를 기존 SPEC/API의 `/admin/dedup-review` 단수로 맞추고,
  Grafana 메뉴 위치, T-209/T-211/T-212 최신 `kor-travel-map` OpenAPI 확인 게이트,
  mutation reason/audit/idempotency/kill-switch 기준을 계획에 추가했다.

**검증**: tracked 문서의 credential 조합 패턴 스캔, `git diff --check`, PR CI.

## 2026-06-27 (codex) — Admin 콘솔 기능 보강 계획 문서화

**작업**: Admin 콘솔에 메뉴만 있고 실제 기능이 비어 있는 영역이 많아, 구현을 계속하기 전에
상세 실행 계획을 먼저 문서화했다. `docs/api/admin.md`, `docs/runbooks/admin.md`,
`docs/spec/v8/04-admin.md`, frontend/testing 문서와 `kor-travel-map` Admin UI 구성을 비교했다.

**정리**:

- `features`, `etl`, `category-mapping`, `seed`, `reset` route가 placeholder 수준임을 명시했다.
- `kor-travel-map` Admin의 feature 목록/상세, change request, dedup review, provider sync,
  integrity, debug/log 화면을 Pinvi에서 참고할 기능으로 분류했다.
- Pinvi가 직접 소유하는 영역과 `kor-travel-map` proxy로만 다룰 영역을 분리했다.
- T-207~T-215 Task를 만들고, 각 Task를 별도 PR로 merge한 뒤 다음 Task에 들어가는 순서를
  정했다.
- 사용자 지시에 따라 단위 기능 검증은 로컬 WSL ext4 미러에서 수행하고, N150은 여러 기능이
  모인 뒤 묶음 live API/UI/e2e 게이트로 사용하도록 계획에 반영했다.

**다음**: 이 계획 PR을 먼저 merge한다. 다른 에이전트가 계획을 리뷰한 뒤 T-208(Admin IA /
메뉴 / 대시보드 상태판 보강)부터 구현을 시작한다.

## 2026-06-27 (codex) — N150 bootstrap admin 복구 + quote 실패 패턴 문서화

**작업**: N150에서 Admin 로그인이 "이메일 또는 비밀번호가 올바르지 않습니다."로
실패하는 원인을 확인했다. 운영 DB에는 bootstrap 대상 계정과 admin role 사용자가 모두
없었고, 문서의 Alembic seed 설명과 실제 코드가 어긋나 있었다.

**변경**:

- `apps/api/app/services/bootstrap_admin.py` — `PINVI_BOOTSTRAP_ADMIN_PASSWORD`가 설정된 경우
  startup에서 bootstrap admin 계정을 생성/복구한다. password hash가 바뀌면 active session을
  폐기하고, 비밀번호 원문은 로그/DB에 남기지 않는다.
- `apps/api/app/main.py` — FastAPI lifespan에 bootstrap admin 보장을 연결했다.
- `infra/docker-compose.app.yml`, `infra/.env.prod.example` — 운영 compose가
  `PINVI_BOOTSTRAP_ADMIN_EMAIL/PASSWORD`를 API 컨테이너에 전달하도록 했다.
- `apps/api/tests/integration/test_bootstrap_admin.py` — skip/create/repair/idempotent 테스트를
  추가했다.
- `docs/runbooks/{admin,docker-app,deploy}.md`, `CHANGELOG.md` — 초기 admin 실제 동작과
  N150 확인 절차를 문서화했다.
- `scripts/remote-docker-python.sh`, `scripts/README.md` — 원격 Docker 컨테이너 Python 확인을
  stdin 전달로 고정해 중첩 quote를 피하는 helper를 추가했다.
- `docs/agent-failure-patterns.md` — PowerShell→WSL→SSH→Docker→Python 중첩 quote 금지와
  stdin/base64 전달 표준 패턴을 추가했다.

**운영 조치**: N150 현재 DB에는 local-only 운영 런북의 임시 credential로 bootstrap 대상
계정을 수동 복구했고 `/auth/login` 200을 확인했다. 후속 배포부터는 startup bootstrap
경로가 같은 누락을 방지한다. 임시 credential은 공개 문서에 기록하지 않는다.

## 2026-06-26 (claude) — 민감 배포 노트(LOCAL) + 푸시 전 보안 감사 절차 (concierge 패턴 정렬)

**작업**: 사용자 지시 — 반복되는 배포 실수를 민감정보 포함해 별도 md에 상세 기록하고 gitignore,
AGENTS.md에서 참조, 각 worktree에 복사, remote push 전 보안 감사를 절차화. **kor-travel-concierge의
기존 패턴(`docs/deploy-runbook.local.md` + AGENTS.md "remote 푸시 전 보안 감사")에 맞춰** 정렬.

**발견(이번 작업이 즉시 잡은 유출)**: 직전 #235에서 노드 사설 IP를 `docs/runbooks/deploy.md`·
`docs/journal.md`에 예시로 적어 public main에 푸시한 상태였다(외부 라우팅 위험 낮으나 ADR-047 위반).
→ 두 곳 redact(placeholder/"런북 참조")로 정정. 보안 감사 절차가 바로 이런 유출을 막는 목적.

**변경**:

- `docs/deploy-runbook.local.md` 신규(**gitignore, LOCAL ONLY, 민감정보 포함**) — prod 접속(n150/router/
  포트/ktdctl/빌드 소스), incident log(IP 유출·runbook drift·GHCR·ktdctl 부작용·stale 소스 등),
  표준 배포 절차, 배포 후 체크리스트, "푸시 전 추가 스캔" 패턴. concierge 런북 구조와 동일.
- `.gitignore`: `*.local.md` + `docs/deploy-runbook.local.md` + `docs/prod-access.local.md` + `.local/`.
- `AGENTS.md` ADR-047 절: "prod 배포 & 민감 운영 노트" + "remote 푸시 전 보안 감사(필수 절차)" 추가
  (`git diff --cached` 비밀 스캔 + 런북 참조). `CLAUDE.md` 체크리스트·포인터 동기(ADR-016).
- `docs/runbooks/deploy.md`·`docs/journal.md` IP redact.
- `docs/deploy-runbook.local.md`를 각 worktree(pinvi/pinvi-codex/pinvi-antigravity)에 복사.

**검증**: 커밋 staged에 `git diff --cached`로 일반 비밀 + 프로젝트 민감값(노드 IP·SSH 사용자·도메인 등)
스캔 — 추가 라인 클린 확인 후 push. `git check-ignore docs/deploy-runbook.local.md` 통과(미추적).

## 2026-06-26 (claude) — Pinvi 이미지 GHCR 폐지 → 로컬 빌드 전환

**작업**: 사용자 지시 — "ghcr에서는 내리고 앞으로는 올리지 마". Pinvi 이미지를 GHCR에서
내리고, 앞으로 GHCR push를 중단한다. kor-travel-map/geo/concierge 스택처럼 운영 노드에서
로컬 빌드(`pinvi-*:latest-main`)로 정렬한다.

**N150 노드 조치**(prod 노드 — 접속/IP는 `docs/deploy-runbook.local.md`):

- 운영 중인 `ghcr.io/digitie/pinvi-{api,web}:deploy-836a18f`(직전 배포 #233+#234 콘텐츠)를
  로컬 `pinvi-{api,web}:latest-main`으로 retag. `~/kor-travel-docker-manager/.env`의
  `PINVI_API_IMAGE`/`PINVI_WEB_IMAGE`를 그 로컬 태그로 변경(.env 백업 후). 운영 컨테이너는
  콘텐츠 동일이라 재생성 없이 그대로 서비스 — GHCR 의존 제거.
- compose에 이미 `build.context: ../pinvi`가 있어 `ktdctl pinvi --build` 로컬 빌드가 가능함을 확인.
  빌드 소스 `~/pinvi`가 `b80ea44`(stale)였어 `origin/main`(`836a18f`)으로 ff 동기 — 다음 `--build`가
  옛 코드로 회귀하지 않도록.

**repo 변경(본 PR)**:

- `.github/workflows/docker-images.yml`(GHCR multi-arch push workflow) 삭제.
- `docs/runbooks/deploy.md`를 실제 흐름(ktdctl 로컬 빌드, GHCR 미사용)으로 재작성 — 기존
  `/opt/pinvi` + `deploy-node.sh` + GHCR pull 서술이 운영 실태(`~/kor-travel-docker-manager` +
  `ktdctl pinvi --build`)와 어긋나 있던 것도 함께 정정.
- `infra/.env.prod.example` 이미지 태그를 로컬(`pinvi-*:latest-main`)로 변경.

**남은 일(사용자 필요)**: GHCR 패키지(`pinvi-api`/`pinvi-web`) 실제 삭제는 현재 `gh` 토큰에
`delete:packages` scope가 없어 403. `gh auth refresh -h github.com -s delete:packages,read:packages`
후 재시도하거나 GitHub 웹 UI(Packages → 삭제)로 내린다.

## 2026-06-26 (claude) — 미인증 로그인 시 재인증 메일 재발송

**작업**: 사용자 지시 — 이메일 인증이 안 된 아이디로 로그인 시도 시 재인증 링크를 제공.
`docs/api/auth.md` §2.3/§3.1에 계약은 이미 문서화돼 있었으나(verify-email/resend endpoint +
login `verification_email_dispatched`) 구현이 비어 있었다. 그 계약을 구현했다.

**변경**:

- `services/user_registration.py` — `resend_verification_email(db, *, email)` 추가. 미인증·미삭제·
  비disabled 사용자에 한해 직전 미사용 signup 토큰을 폐기하고 새 토큰(24h) 발급 + 인증 메일 enqueue.
  같은 사용자 cooldown(`pinvi_email_verification_resend_cooldown_seconds`, 기본 60초) 안에서는 미발송.
- `api/v1/auth.py` — 로그인이 `EmailNotVerifiedError`(비밀번호 검증 통과 후)를 잡으면 자동 재발송하고
  `details.verification_email_dispatched`로 결과를 노출(소유가 비밀번호로 증명돼 enumeration 위험 없음).
  `POST /auth/verify-email/resend`(항상 `accepted=true`, enumeration-safe) 추가.
- 스키마: `schemas/auth.py` + `packages/schemas`(zod) + `packages/api-client`(`resendVerification`).
- 프론트: 로그인 화면이 `EMAIL_NOT_VERIFIED` 시 재발송 안내 + "인증 메일 다시 보내기" 버튼 제공.
- `config.py`에 cooldown 설정 추가. `docs/api/auth.md` §2.3/§3.1 구현 일치하게 보강.

**검증**: WSL ext4 미러 — `ruff check`/`ruff format --check`/`mypy --strict` 통과, 신규 통합
테스트(`test_verify_email_resend_flow.py`) 6건 + 기존 auth 흐름 포함 12 pass. web typecheck/lint/build
통과(전 workspace typecheck 포함).

## 2026-06-25 (codex) — N150 Web healthcheck 포트 보정

**작업**: PR #231 merge 후 N150에 `deploy-3c16b75` 태그로 API/Web을 재빌드·재기동했다.

**발견**: Web 페이지와 Admin route는 `12805`에서 200으로 응답했지만, Docker image healthcheck가
`localhost:3000`만 확인해 `pinvi-web-latest`가 `unhealthy`로 남았다.

**변경**:

- `apps/web/Dockerfile` — healthcheck가 `PINVI_WEB_PORT`, `PORT`, 운영 고정 포트 `12805`,
  기본 포트 `3000` 후보를 검사하도록 수정했다.

**검증**: `git diff --check`와 healthcheck JS 구문 확인을 통과했다. N150에서는 Web image
재빌드 후 `pinvi-api-latest`, `pinvi-dagster-latest`, `pinvi-web-latest`를 재생성했고,
API/DB/Web/Admin/Signup local smoke를 재확인했다.

## 2026-06-25 (codex) — 로컬 env Pinvi 키 반영 + OAuth 설정 판정

**작업**: 로컬 `.env`의 Resend 키 반영 여부, 로그인 인증 시간, Google OAuth 비활성 상태,
Admin 접근 URL을 점검했다.

**변경**:

- 로컬 `.env` — legacy `TRIPMATE_*`/`NEXT_PUBLIC_TRIPMATE_*` 값을 현재
  `PINVI_*`/`NEXT_PUBLIC_PINVI_*` 키로 복사했다(비밀값 출력 없음).
- 로컬 `.env` — ADR-047 dev 고정 포트에 맞춰 Web `12805`, API `12801`, Dagster `12802`
  기준 URL을 보정했다.
- `apps/api/app/core/config.py`, `.env.example` — access token 기본 만료 시간을 10분으로 변경했다.
- `apps/api/app/api/v1/oauth.py`, `apps/api/app/api/v1/mobile.py` — Google OAuth는 client id와
  secret이 모두 있을 때만 configured/started 상태가 되도록 강화했다.
- OAuth 통합 테스트와 `docs/api/auth.md`, `docs/integrations/social-login.md`, `CHANGELOG.md`,
  `docs/resume.md`, `docs/tasks.md`를 갱신했다.

**발견**: Resend API key는 legacy `TRIPMATE_RESEND_API_KEY`에 있었고 현재
`PINVI_RESEND_API_KEY`로 반영했다. Google OAuth client id는 있었지만 client secret이 비어 있어,
현 로컬 기준 Google 로그인/회원가입은 계속 비활성 상태가 맞다.

**검증**: WSL ext4 미러에서 OAuth Web/Mobile 통합 테스트 31건, security 단위 테스트 5건,
변경 API 파일 `ruff check`, 변경 app 파일 `mypy` 통과.

**다음**: Google OAuth를 실제 활성화하려면 로컬 `.env`의
`PINVI_GOOGLE_OAUTH_CLIENT_SECRET`을 채우고 API/Web을 재시작한다. Admin 접근 URL은
`http://localhost:12805/admin`.

## 2026-06-25 (codex) — 회원가입 이메일 outbox worker 연결

**작업**: 회원가입 시 인증 이메일이 실제로 발송되지 않는 문제를 추적했다.

**변경**:

- `apps/api/app/services/email_service.py` — `email_queue`를 주기적으로 drain하는
  FastAPI lifespan worker를 추가했다.
- `apps/api/app/main.py` — 앱 startup/shutdown lifespan에 email outbox worker를 연결했다.
- `apps/api/app/core/config.py`, `.env.example` — worker enable/interval/batch size 환경변수를 추가했다.
- `apps/api/tests/integration/test_email_queue_worker.py` — worker lifespan task 시작/취소와 비활성화 테스트를 추가했다.
- `docs/integrations/resend.md`, `CHANGELOG.md`, `docs/resume.md`, `docs/tasks.md` — Resend 운영 기준과 추적 문서를 갱신했다.

**발견**: `register_user`는 `app.email_queue` row를 만들지만,
`process_pending_email_batch` 호출자가 없어 API 프로세스가 pending 이메일을 발송하지 않았다.

**검증**: WSL ext4 미러에서 email worker focused pytest, 가입/비밀번호 재설정 관련
통합 pytest 10건, 변경 API 파일 `ruff check`, 변경 app 파일 `mypy` 통과.

**다음**: 기존 미커밋 `kor-travel-map` 계약 변경과 충돌 없이 PR 범위를 분리한다.

## 2026-06-24~25 (codex) — Admin live UI e2e 매트릭스 + N150 재배포 검증

**작업**: N150 운영 도메인 기준 Admin UI live e2e 2000개 이상을 Playwright 매트릭스로
생성했다. live 안전 게이트(`PINVI_ADMIN_LIVE_E2E=1`), worker별 UI 로그인 storage state,
route/filter/sort/navigation/dashboard/MCP validation 케이스를 분리했다.

**배포**: `ktdctl`로 Pinvi API/Web/Dagster를 재빌드·재기동했다. 운영 Web image의
`NEXT_PUBLIC_PINVI_API_URL`이 잘못 baked-in 되어 있던 문제를 배포 host compose에서 보정했고,
Web 번들 old URL hit 0건과 API/Web/Dagster 200/healthy를 확인했다.

**수정**:

- `/auth/login` live 응답이 user envelope가 아니라 user object를 직접 반환하는 계약에 맞춰
  web auth client/login page를 정렬했다.
- live case limit을 test registration 전에 적용해 2000개 제한 실행이 실제로 2000개 수준으로
  잘리도록 수정했다.
- 운영 rate-limit에 맞춰 live suite 기본 throttle, per-case retry/backoff, test timeout을 조정했다.
- 컨테이너 내부 backup path 탐색 fallback을 보강해 `/admin/backup` live route가 500으로
  떨어지지 않게 했다.
- 장시간 실행 중 access token/cookie 만료로 admin route가 로그인 화면에 리다이렉트되는 문제를
  worker storage state 10분 주기 UI 재로그인 갱신으로 막았다.

**검증**: Web typecheck/lint/Vitest/Prettier 통과. live e2e catalog는 3233개(매트릭스 3230 +
login 2 + catalog 1)를 생성한다. N150 live authenticated 실행은
`PINVI_ADMIN_LIVE_CASE_LIMIT=2001`, worker 1, throttle 2100ms, auth refresh 600000ms 기준
2004개 테스트가 모두 통과했다(`2004 passed`, 2.8h). 실행 후 임시 admin/session과
Playwright 결과 디렉터리 정리까지 확인했다.

## 2026-06-25 (claude) — map/geo/concierge 최신 API 계약 동기화 (ADR-049)

**작업**: 사용자 지시 — `kor-travel-map`/`kor-travel-geo`/`kor-travel-concierge`의 최신
(origin/main) API를 확인해 Pinvi를 맞춤. 각 저장소를 origin/main으로 점검(map `88316a6` /
geo `5e8a5d4` / concierge `8720dda`). 드리프트는 워크플로(분석 13 agent + 고심각 항목 adversarial
verify)로 도출하고 breaking/important 항목만 적용. 시작 브랜치가 origin/main보다 5 커밋 뒤(이미
머지된 geo v2 key #228 포함)라 origin/main에서 새 브랜치를 끊고 작업.

**변경**:

- **map 큐레이션 import (breaking)** — PR #533("Curated API 범용 계약 정리")이 public
  `GET /v1/curated-features/{id}/pinvi-copy`를 폐지하고 admin
  `GET /v1/admin/curated-features/{id}/detail-snapshot`로 옮김 + snapshot `plan`→`content` 개명.
  `KorTravelMapAdminClient.get_curated_detail_snapshot` 추가, user client `get_curated_pinvi_copy`
  제거, `notice_plan.py`가 admin client + `content` 키 사용, import 라우터에 `KorTravelMapAdminClientDep`
  주입. 큐레이션 import는 이제 admin 서비스 토큰 작업. 단위/통합 테스트 갱신.
- **geo `/v2/regions/within-radius` (breaking)** — 요청 `{radius_m, boundary_level}`→`{radius_km, levels[]}`,
  응답 `candidates[]`→level별 그룹 `{center, radius_km, sido[], sigungu[], emd[]}`(항목
  `{code, name, relation: contains|overlaps}`), enum `legal_dong`→`emd`. `kor_travel_geo.py`/`geo.py`/
  `schemas/geo.py` 갱신(`RegionsWithinRadius`/`RegionWithinRadiusItem` + `_regions_within_radius` 매퍼),
  covering-point 기본 `emd`. Pinvi web/mobile consumer가 없어 라우터 표면을 v2 계약에 그대로 맞춤.
  geocode/reverse/search/geo key(ADR-048)는 이미 일치 → 무변경.
- **concierge** — Pinvi에 client 없음(그쪽 contract도 PinVi 직접 연결 배제). doc-only 유지가 정답.
  `docs/integrations/README.md`의 부정확한 "레거시 Gemini" 표현 + ADR-037(superseded) rename
  tautology 정정. net-new 통합은 Sprint 6 MCP 결정으로 보류.
- ADR-049 추가, `CLAUDE.md` ADR 현황 + `CHANGELOG.md` Unreleased + 계약 문서 다수 동기화
  (rest-api §2.11, requirements §7, api/architecture notice-plans, kor-travel-geo §3.4, api/regions,
  geocoding-open-decisions D5).

**검증**: WSL ext4 미러에서 `ruff check`/`ruff format --check`/`mypy --strict` 통과, unit 169 pass(+1 skip),
영향 통합 테스트(`test_geo_api.py`, `test_admin_kor_travel_map_curated_import.py`) 10 pass.

**후속**: within-radius `relation`(contains/overlaps)을 UI에서 쓰게 되면 표시 규칙 결정.

## 2026-06-24 (codex) — Web Docker image vendor/domain workspace build 복구

**작업**: `kor-travel-geo` v2 대응 PR merge 후 운영 배포를 위해 Docker Images workflow를
수동 실행했으나, Web image build가 `npm install` 단계에서 vendored tarball
`apps/web/vendor/vworld-map-web-1.0.0.tgz`를 찾지 못해 실패.

**원인**: `apps/web/package.json`은 `vworld-map-web`과 `vworld-map-core`를 `file:` tarball로
참조하지만, `apps/web/Dockerfile`의 deps stage는 install cache layer용 package manifest만
복사하고 vendor tarball을 복사하지 않았다. 후속 build 단계에서는 Web 코드가 import하는
`@pinvi/domain` workspace도 Web dependency / Next transpile 대상 / Docker deps manifest 목록에서
빠져 있었다.

**변경**: `apps/web/Dockerfile` deps stage에서 `npm install` 전에
`apps/mobile/vendor/vworld-map-core-1.0.0.tgz`와
`apps/web/vendor/vworld-map-web-1.0.0.tgz`를 함께 복사하도록 수정. `@pinvi/domain`은
`apps/web/package.json` dependency, `next.config.mjs` `transpilePackages`, Docker deps stage package
manifest 복사 목록에 추가했다.

**검증**: WSL ext4 미러에서 `apps/web/Dockerfile` Web Docker image 전체 build 통과. 이후
PR merge, Docker Images workflow 재실행, 운영 노드 배포를 이어간다.

## 2026-06-24 (codex) — kor-travel-geo 신규 v2 API key 계약 대응

**작업**: 사용자 지시 — `kor-travel-geo` 신규 v2 API에 대응. v2 공개 REST `key`는 VWorld
API key와 동일하게 쓰고, key 추출/저장은 `kor-travel-geo`가 소유하도록 Pinvi 소비 계약을 조정.

**변경**:

- `apps/api/app/clients/kor_travel_geo.py` — 모든 v2 POST에
  `key=<PINVI_VWORLD_API_KEY>` query를 붙이고, key 미설정 시 upstream 호출 전
  `KorTravelGeoUnavailable`로 degrade. 로그에는 path만 남김.
- `apps/api/tests/unit/test_kor_travel_geo_client.py` — key query 전달과 key 미설정 시
  네트워크 미호출을 고정.
- ADR-048 추가, `CLAUDE.md` ADR 현황 동기화, `docs/integrations/kor-travel-geo.md`/
  `docs/api/regions.md`/`docs/architecture/geocoding-open-decisions.md`/env 템플릿을 최신
  v2 key·`point{lon,lat}`·`within-radius` 계약으로 정리.

**결정**: 별도 `PINVI_KOR_TRAVEL_GEO_API_KEY`를 만들지 않는다. 운영자는 Pinvi
`PINVI_VWORLD_API_KEY`와 `kor-travel-geo` `KTG_VWORLD_API_KEY`를 같은 raw 값으로 설정하고,
공개 API key hash 저장/검증은 `kor-travel-geo`가 소유한다(ADR-048).

**검증**: WSL ext4 미러에서 API venv를 재생성한 뒤
`pytest tests/unit/test_kor_travel_geo_client.py tests/integration/test_geo_api.py -q`
(16 passed), `ruff check app/clients/kor_travel_geo.py app/core/config.py
tests/unit/test_kor_travel_geo_client.py`, `mypy app/clients/kor_travel_geo.py
app/core/config.py`, Windows `git diff --check` 통과.

**발견**: ext4 미러의 기존 `apps/api/.venv/bin/alembic` shebang이 과거
`/mnt/f/dev/tripmate-codex/...`를 가리켜 통합 테스트 setup이 실패했다. 미러 venv만 삭제 후
`uv sync --project apps/api --extra dev`로 재생성해 해결했다.

**다음**: PR merge 후 v0.1.0 릴리즈 직전 최종 smoke/tag/GitHub Release notes.

## 2026-06-23 (codex) — kor-travel-map #508 계열 prod endpoint redaction 점검

**작업**: 사용자 지시 — `kor-travel-map` issue #508의 prod endpoint 정보 redaction 문제가
Pinvi에도 같은 형태로 남아 있는지 확인하고, 필요한 문서 redaction을 반영한 뒤 PR/merge.

**확인**:

- `kor-travel-map` #508에 기록된 실제 운영 도메인/IP 패턴은 Pinvi tracked 파일에 없음.
- 같은 성격의 공개 문서 잔여로 `docs/journal.md`의 WSL private IP 검증 로그와,
  `docs/runbooks/grafana-admin-embed.md`의 실제처럼 보이는 Grafana 도메인 예시를 확인.

**반영**:

- journal의 `PLAYWRIGHT_BASE_URL` private IP를 `<wsl-playwright-host>` placeholder로 치환.
- journal의 과거 검색 명령 안 legacy API host literal을 `<api-host>` placeholder로 치환.
- Grafana Admin embed runbook의 Grafana/app 도메인 예시는 `grafana.example.com` /
  `pinvi.example.com` / `*.pinvi.example.com` placeholder로 정리.

**검증**: Windows git tracked 검색으로 `kor-travel-map` #508 계열 실제 prod domain/IP 패턴
잔여 0건을 확인. `git diff --check` 통과. 문서 변경만이라 빌드/테스트는 생략.

**다음**: PR merge 후 v0.1.0 릴리즈 직전 최종 smoke/tag/GitHub Release notes.

## 2026-06-22 (claude) — 지도 feature 검색 abort 전파 (kor-travel-concierge #111 유사 패턴 예방)

**작업**: 사용자 지시 — kor-travel-concierge PR #111(BFF 프록시가 `request.signal`을 upstream
fetch에 미전파 → 취소된 POI 검색이 백엔드에서 계속 돌고 undici 커넥션 누수 → 이후 검색
지연/무응답)과 **동일하지 않더라도 비슷한 패턴**을 pinvi에서 검사하고 수정.

**진단**: pinvi는 BFF 프록시가 없고 브라우저가 FastAPI를 `@pinvi/api-client`로 직접 호출한다
(정확한 #111 버그는 부재). 그러나 **apps/web·packages 전체에 AbortSignal/`signal` 사용이 0건**
이었다 — 즉 어떤 fetch도 취소 신호를 전달하지 않는다. 가장 가까운 유사 패턴은 **지도 feature
검색**: `FeatureMapView.fetchInBounds`는 `latestRequest` 카운터로 stale 응답만 무시할 뿐
직전 in-flight 요청을 abort하지 않아, 빠른 pan 시 superseded viewport 검색이 백엔드에서 계속
완료된다(#111의 근본 원인과 동일). `MapSearchBox.submit`도 같은 형태.

**수정**:

- `@pinvi/api-client` feature endpoint(`inBounds`/`search`/`nearby`)에 `opts?: { signal }` 추가
  → `client.request`가 이미 `RequestInit.signal`을 upstream fetch로 전달하므로 그대로 흐른다.
- `FeatureMapView.fetchInBounds`: `AbortController` ref로 새 요청마다 직전 요청 abort + signal
  전달, unmount cleanup에서도 abort, AbortError는 정상 취소로 무시.
- `MapSearchBox.submit`: 새 검색마다 직전 abort + signal 전달, controller 동일성으로 stale
  상태 반영 가드(loading/results/error).
- `apps/web/lib/abort.ts`(`isAbortError`) + `apps/web/tests/apiClientSignal.test.ts`(signal 전파 고정).

**범위 판단**: 다른 fetch는 admin 폼/다이얼로그(빠른 supersession 아님)거나 react-query
`useQuery`(자체 cancellation 보유)다. #111의 typeahead/검색 abort 패턴은 지도 feature 검색뿐이라
거기에 집중했다. api-client가 이제 `signal`을 받으므로 향후 react-query queryFn의 `signal`도 연결 가능.

**검증**: WSL ext4 미러에서 `apps/web` typecheck/lint/unit(apiClientSignal)/전체 test/build 통과.

## 2026-06-20 (codex) — Claude PR #221~#223 사후 리뷰 + 오류 복구 storage 방어

**작업**: 사용자 지시 — 2026-06-19 이후 Claude Code PR을 closed 포함 사후 리뷰하고, 코멘트 작성 후
수정 사항을 한 PR로 모아 머지하는 작업.

**리뷰**:

- #221: ADR-047 운영 도메인 비노출 + Dagster 12802는 현재 main 기준 차단 이슈 없음. #222가
  같은 Dockerfile을 과거 모듈명으로 중복 추가하려는 위험을 코멘트로 기록.
- #222: stale duplicate로 리뷰 코멘트 작성 후 닫음. `apps/etl/tripmate`/`tripmate.etl.definitions`
  경로는 현재 존재하지 않고, #221의 `pinvi.etl.definitions`/12802와 충돌.
- #223: 방향은 정합하지만 error boundary 안에서 `sessionStorage`를 직접 호출해 storage 예외 시
  복구 UI 자체가 다시 깨질 수 있음을 코멘트로 기록.

**반영**:

- `apps/web/lib/error-recovery.ts`에 `claimErrorReloadAttempt` / `clearErrorReloadAttempt`를 추가해
  `window.sessionStorage` 접근을 try/catch로 방어.
- `RouteError` / `global-error`는 직접 storage 호출 대신 새 helper만 사용.
- `apps/web/tests/errorRecovery.test.ts`에 1회 reload guard와 storage 예외 방어 테스트 추가.

**검증**: WSL ext4 미러에서 `npm --workspace apps/web run test --
tests/errorRecovery.test.ts`(5 passed), `npm --workspace apps/web run typecheck`,
`npm --workspace apps/web run lint`, `npm --workspace apps/web run build`,
`npm --workspace apps/web run test`(20 passed) 통과. Windows `git diff --check` 통과.

**다음**: 통합 PR merge 후 v0.1.0 릴리즈 직전 최종 smoke/tag/GitHub Release notes.

## 2026-06-20 (claude) — Admin UI Next 기본 오류 화면 복구 보강 (kor-travel-geo T-278 #391 이식)

**작업**: 사용자 지시 — kor-travel-geo PR #391(T-278, issue #390)을 pinvi에 똑같이 반영.
Firefox 등에서 Admin UI가 Next 기본 전역 오류 화면(`This page couldn’t load` /
`Reload to try again, or go back.`)으로 떨어지고, 좌측 메뉴 이동 중 RSC/client transition
실패가 같은 화면으로 새던 방어 공백을 닫는다.

**현황 차이**: pinvi는 이미 `app/error.tsx`(→ `RouteError`)·`app/global-error.tsx`(인라인
스타일 한국어 화면)·`components/feedback/*`를 갖고 있었다. 부족한 것은 (1) 자동 복구 로직,
(2) `_rsc`를 만들지 않는 링크였다. kor-travel-geo의 raw CSS 패널 대신 pinvi 디자인 토큰/
Tailwind와 기존 `FullPageMessage`를 재사용해 이식했다.

**반영**:

- `apps/web/lib/error-recovery.ts` 신설 — chunk/RSC/network 패턴 분류 +
  `pinvi.web.error-reload:<pathname>` sessionStorage 키. (kor-travel-geo 함수 동등 이식)
- `RouteError`/`global-error.tsx`: recoverable 오류면 같은 pathname에서 1회만 hard reload,
  반복 실패는 복구 패널. 재시도 시 reload flag 제거. recoverable copy 분기.
- `apps/web/components/navigation/DocumentNavLink.tsx` 신설(document navigation `<a>`).
  admin 좌측 메뉴(`app/(admin)/admin/layout.tsx`)의 `next/link`를 DocumentNavLink로 교체해
  메뉴 이동이 `_rsc` client routing을 만들지 않게 했다(#390 "좌측 메뉴 이동 중 RSC 실패").
  RouteError "홈으로"도 document navigation으로 escape.
- `apps/web/tests/errorRecovery.test.ts` 신설(Vitest) — recoverable 분류 + storage key 고정.

**검증**: WSL ext4 미러에서 `apps/web` typecheck/lint/unit(errorRecovery)/전체 test/build.
admin e2e는 nav를 `page.goto()`로 이동(클릭 아님)하고 testid 유지라 영향 없음.

## 2026-06-20 (claude) — prod=ktdctl+공식도메인 / dev=127.0.0.1:12xxx host-mode + 포트 ask-before-kill + Dagster 12802 (ADR-047)

**작업**: 사용자 지시 — (1) 운영 주소(web/api/dagster/RustFS S3·콘솔)를 외부에 노출하지 말고
`.env`에 저장해 prod에서 동작, Dagster webserver 12802. (2) prod는 ktdctl + 공식 도메인,
dev는 여기서 직접 `127.0.0.1`의 12xxx 포트(별도 지시 없으면 dev). (3) dev Docker 네트워크는
host 모드 기본. (4) 고정 포트 점유 시 새 포트로 바꾸지 말고 강제종료 여부를 사용자에게
물어 거부하면 중지.

**문제**: `digitie/pinvi`는 공개 repo인데 운영 도메인(개인 dynamic-DNS)이 추적 파일 23곳에
하드코딩(일부 구 표기 `pinviapi`, 하이픈 없음)되어 있었다. `docker-compose.app.yml`은
`PINVI_ENVIRONMENT: smoke`·CORS·web build arg를 하드코딩해 운영 `.env` override가 막혀
있었고, `apps/etl/Dockerfile`이 없어 Dagster 컨테이너 경로가 미완성, dev compose는
`12802:3000`이었다.

**반영(ADR-047)**:

- 추적 파일 23곳의 실도메인을 `*.example.com` placeholder로 치환(de-leak). 실값은
  gitignore된 `infra/.env.prod`(템플릿 `infra/.env.prod.example`)에만 둔다. 모바일 bundle
  id(`app.json`)는 앱 정체성이라 유지.
- `infra/docker-compose.app.yml` 운영 민감 값(ENVIRONMENT/DATABASE_URL/JWT/CORS/
  WEB_BASE_URL/OAUTH_CALLBACK/RUSTFS public/SENTRY env, web build arg)을
  `${VAR:-smoke기본값}`으로 parameterize + `app-dagster`(profile etl, `12802:12802`) 추가.
- `apps/etl/Dockerfile` 신설(`dagster-webserver -p 12802 -m pinvi.etl.definitions`),
  dev compose dagster `12802:3000` → `12802:12802`.
- `scripts/{deploy-node,docker-app}.sh`에 `PINVI_ENV_FILE`(compose `--env-file`) +
  `PINVI_ENABLE_DAGSTER` 추가. `.gitignore`에 `.env.prod`/`.env.production`.
- CI(`docker-images.yml`)의 빌드타임 API URL은 `secrets.NEXT_PUBLIC_PINVI_API_URL`에서
  받도록 변경(placeholder fallback). presigned 서명 host는 `s3-api`(public endpoint),
  서버→RustFS 내부는 `app-rustfs:9000`로 분리.
- `decisions.md` ADR-047 + `CLAUDE.md`/`AGENTS.md` 동기화, deploy/docker-app 런북 갱신.

**반영(dev/prod 운영 모델)**:

- `scripts/dev-up.sh`: api/web/dagster를 `127.0.0.1`로 bind(`--host 127.0.0.1`,
  next `--hostname 127.0.0.1`), NEXT_PUBLIC도 `http://127.0.0.1`. 시작 시 무조건 dev-down
  하던 것을 제거 → 고정 포트 점유 시 **새 포트로 바꾸지 않고** 강제종료 여부를 묻고(TTY),
  거부/비대화형 기본은 **중지**(exit 3). `PINVI_DEV_FORCE_KILL=1`로만 비대화형 강제종료.
- `infra/docker-compose.yml`: dev 기본 **host 네트워크 모드**. postgres/rustfs/rustfs-init/
  dagster에 `network_mode: host`, RustFS는 `RUSTFS_ADDRESS=:12101`/`:12105` 직접 bind,
  내부 참조는 `127.0.0.1`(DB/rustfs). observability profile은 metric 타겟 때문에 bridge 유지.
- `CLAUDE.md`/`AGENTS.md` 포트 정책을 "먼저 종료 후 재기동" → "ask-before-kill + dev 127.0.0.1
  - prod ktdctl/공식 도메인 + 기본 dev"로 정정. `local-dev.md`/`docker-app.md` 갱신.

**검증**: `docker compose config` (WSL) — app.yml smoke 기본값 유지 + `--env-file
infra/.env.prod --profile etl`에서 실도메인 치환·`app-dagster` 12802 확인. dev compose
host 모드 default/etl/observability profile 모두 config OK. `pinvi-dagster` 이미지 빌드 +
컨테이너 webserver가 `:12802 /server_info` 응답(1.13.10). `bash -n` 스크립트 OK. 추적 파일에
실도메인 0건.

**다음**: 운영 노드에서 `infra/.env.prod`의 시크릿(change-me) 채우기 + repo secret
`NEXT_PUBLIC_PINVI_API_URL` 설정 + reverse proxy(공식 도메인→12xxx 포트) 구성.

## 2026-06-18 (claude) — codex PR #218/#219 사후 상세리뷰 + 문서 drift 반영

**작업**: 어제 fast-merge(리뷰 0건)된 codex PR #218(StyleSeed UI 토큰)·#219(Web 지도
`vworld-map-web` 전환)을 `docs/runbooks/pr-review-sprint4.md` 기준으로 사후 리뷰했다.
5개 차원(map 런타임 / 의존성 / ADR·문서 drift / design token·a11y / cross-PR drift)을
멀티에이전트로 점검하고 각 발견을 적대적으로 교차검증했다(raw 5 → confirmed 5, 0 dropped).

**검증 결과 — 두 PR 모두 기능 정상**:

- #219: WSL ext4 미러 fresh install에서 `npm install`/typecheck/lint/build 전부 통과.
  `maplibre-vworld` 완전 제거(lock 0건·`npm ls` empty·node_modules 부재), `vworld-map-web`/
  `vworld-map-core` `file:` pin 정상 resolve, vendored tgz `index.d.ts` export가 facade
  import을 모두 충족. 드롭한 `maplibre-vworld/style.css`는 신규 패키지가 CSS 미배포라 정합.
- #218: token 값이 기존 hex와 일치(on-primary/ink/muted-soft/primary), `touch`/`ring`/
  `canvas` 토큰 정의·card shadow 8% cap·motion 토큰이 globals.css와 일치.

**반영(문서 drift + 죽은 코드 정리)**:

- `README.md` 3곳(현재상태 callout 8행·책임 목록 71행·외부통합 인덱스 190행)이 여전히
  `maplibre-vworld(-js)`를 현재 Web 지도로 표기 → `vworld-map-web`로 정정. #219가
  AGENTS.md/CLAUDE.md/architecture.md는 갱신했지만 README는 누락(변경 파일 목록에 없었음).
- `docs/resume.md` 릴리즈 로드맵 v0.1.0 행(778)도 `maplibre-vworld` → `vworld-map-web`
  (같은 파일 상단 전환 엔트리·AGENTS.md:225와의 불일치 해소).
- `apps/web/app/globals.css`의 미사용 `:root --duration-*/--ease-*` 변수 제거 — 컴포넌트는
  Tailwind preset utility만 소비하고 `var(--duration*/--ease*)` 소비처 0건. motion 값 중복
  3곳(motion.ts·tailwind-preset.cjs·globals.css) 중 죽은 소스 1곳 정리. canonical 토큰은
  `packages/design-tokens`(motion.ts + preset) 유지.

**검증**: 정정 후 WSL 미러에서 `apps/web` lint/build 재통과.

**다음**: PR 머지 후 v0.1.0 릴리즈 직전 최종 smoke/tag/GitHub Release notes.

## 2026-06-18 (codex) — T-201 Web 지도 `vworld-map-web` 전환

**작업**: 사용자 지시 — "web 지도뷰를 maplibre vworld react로 변경" + "`maplibre-vworld-js`
dependency 삭제". 작업 전 미커밋 agent 설정 파일 변경은 `stash@{0}`에 보존하고,
`origin/main`에서 `agent/codex-web-vworld-map-web` 브랜치를 만들었다.

- `apps/web/vendor/vworld-map-web-1.0.0.tgz`를 `F:\dev\maplibre-vworld-react`에서
  `npm pack`으로 생성해 vendored tarball로 추가. `vworld-map-core`는 npm workspace의
  단일 package instance 유지를 위해 기존 `apps/mobile/vendor/vworld-map-core-1.0.0.tgz`
  file spec을 Web도 공유.
- `apps/web/package.json`/`package-lock.json`: `maplibre-vworld` GitHub archive 의존성 제거,
  `vworld-map-core` + `vworld-map-web` `file:` 의존성 추가.
- `apps/web/components/map/vworldPrimitives.tsx`: `vworld-map-web`의 `VWorldMapView`,
  `ClusterLayer`, `MakiMarker`, `Popup`, `UserLocationMarker`, `MapContextMenu`를 lazy import하고,
  `ClusterPoint`/`MapLibreEvent`/`MapLibreMap`/`MapMouseEvent` 타입을 re-export.
- `MapView`/`FeatureMapView`/`TripMapView`: 직접 `maplibre-vworld`/`maplibre-gl` 타입 import를
  제거하고 `vworldPrimitives` facade를 사용. `maplibre-vworld/style.css`와 T-074 dev React
  `require` shim 제거.
- **ADR-046** 추가: Web 지도 클라이언트도 `maplibre-vworld-react`의 `vworld-map-web`으로 전환.
  ADR-015는 Kakao 폐기 결정은 유지하되 Web 소비 패키지 결정은 ADR-046으로 superseded.
- `AGENTS.md`/`CLAUDE.md`, `docs/integrations/maplibre-vworld.md`, frontend/compliance/sprint/runbook
  문서, `CHANGELOG.md`, `docs/tasks.md`를 새 의존성 기준으로 동기화. T-201 완료 처리.

**검증**: WSL ext4 미러에서 `npm --workspace apps/web run typecheck`, `lint`, `build`,
`test`(Vitest 15) 통과. `npm ls maplibre-vworld`는 empty,
`npm ls vworld-map-web vworld-map-core --workspace apps/web --depth=0` 정상. NTFS→ext4
rsync 중 기존 미러의 `.venv`/`.venv-wsl` 삭제 경고가 있었지만 Web 검증 경로에는 영향 없음.

**다음**: PR 리뷰/머지 후 v0.1.0 릴리즈 직전 최종 smoke/tag/GitHub Release notes.

## 2026-06-18 (codex) — StyleSeed 디자인 규칙 적용 + 문서화

**작업**: `https://styleseed-demo.vercel.app/llms.txt`와 full context의 핵심 규칙을
Pinvi 기존 Airbnb/Rausch 톤에 맞게 흡수했다. StyleSeed는 새 브랜드 스킨이 아니라 AI
UI 작업 품질 게이트로 해석하고, marker 16색은 데이터 표현 예외로 유지했다.

- `docs/design/styleseed-rules.md` 신규 추가: semantic token, 단일 accent, shadow
  8% cap, rhythm, 상태 UI, 접근성, motion/form 규칙과 Pinvi 충돌 해결 순서를 정리.
- `packages/design-tokens`에 motion token(`fast`/`normal`/`moderate`, `pinvi`/`spring`
  easing), Tailwind `min-h-touch`/`min-w-touch`, focus/motion용 토큰을 추가하고 card shadow를
  8% opacity로 낮췄다.
- Web 홈(`/`)을 bare text/button 화면에서 surface 기반 action hub로 정리하고,
  `FullPageMessage`/`PageLoading`/`RouteError`에 surface, focus ring, 44px target,
  reduced-motion 기준을 반영했다.
- 모바일 공용 UI(`apps/mobile/components/ui.tsx`)에서 색상 hex를 semantic token import로
  대체하고, 기본 screen/card spacing과 checkbox/chip touch target을 정렬했다.
- `DESIGN.md`, `docs/architecture/frontend.md`, `docs/design/marker-palette.md`,
  `CHANGELOG.md`에 StyleSeed 적용 기준과 마커 색 예외를 기록했다.

**검증**: WSL ext4 미러에서 `npm install` 후 `npm run typecheck`, `npm run lint`,
`npm --workspace apps/web run build`, `npm run test` 통과. 최초 typecheck는 미러 의존성
미설치로 실패했고, `npm install` 후 재실행해 통과.

**다음**: PR 리뷰/머지 후 v0.1.0 릴리즈 직전 smoke/tag 절차를 이어간다.

## 2026-06-17 (claude) — Admin UI 전체 테이블 TanStack Table + Virtual + Query 전환

**작업**: Admin UI(`apps/web/app/(admin)/admin/**`)의 모든 테이블 15개를 `@tanstack/react-table`
(headless) + `@tanstack/react-virtual` 기반 단일 컴포넌트로 교체하고, 데이터 패칭을 TanStack
Query로 전환. 사용자 결정 = (모든 테이블 / 패리티+신규기능 / Query 도입). 계획·분석은 plan mode
에서 Explore×3 + Plan 에이전트로 수립, 페이지 마이그레이션은 frontend-developer 4개 병렬.

- **공유 컴포넌트** `components/admin/AdminTable.tsx` — `useReactTable`(정렬: 렌더는 `cell`,
  정렬키는 `sortValue`; sticky `<thead z-20>`; 정렬 헤더 `<button>`+`aria-sort`+lucide) +
  `useVirtualizer`(스페이서 `<tr>` 윈도잉으로 네이티브 `<table>` 레이아웃·role 유지, 행수
  ≤ threshold(30)면 전 행 렌더 → e2e 1행 mock 안정). 하위호환: `DataTable`는 re-export.
  순수 윈도우 계산은 `lib/adminTableWindow.ts`로 분리(단위 테스트). `sortDescFirst: false`로
  숫자 컬럼도 첫 클릭 오름차순(일관 UX).
- **Query 도입** — `components/admin/AdminQueryProvider.tsx`를 admin 레이아웃에만 마운트
  (root 비침범), 가드 `me()`를 `useQuery`로. `query-keys.ts`에 `admin` 네임스페이스 추가.
  리스트 10개는 `useQuery`(+페이지네이션군은 `keepPreviousData`)로 전환, 외부 필터/검색/페이지
  네이션·error/empty/loading testid는 그대로. 목록 리로드 mutation(emails resend / mcp revoke /
  feature-requests approve)은 `useMutation`+invalidate, backup 생성은 `setQueryData` 낙관적
  prepend(원래 즉시표시 UX 유지). 상세 3개의 nested raw `<table>` 5개도 `AdminTable`로 교체
  (컨테이너 testid 보존, 데이터/뮤테이션 로직 무변경).
- **테스트** — 단위(`AdminTable.test.tsx` jsdom RTL + `adminTableWindow.test.ts` node, vitest
  jsdom 설정 추가) + 신규 e2e `admin-table.e2e.ts`(헤더/정렬·aria-sort/empty/loading/sticky/
  가상화 mount-on-scroll). 행 정렬·가상화 검증 위해 `admin-table-sort-*`/행 `rowTestId`/
  `admin-table-scroll` testid 추가.

**검증**: (WSL 미러) `npm run typecheck`+`lint`+`build`+`test`(vitest 15) ✅.
(Windows) `npm run test:e2e -- admin` **23 passed**(기존 17 + 신규 admin-table 6). 기존 admin
스펙은 testid 보존으로 회귀 없음. 함정 메모: 응답이 ApiClient Zod 파싱을 거치므로 e2e mock의
user_id/request_id는 UUID여야 한다(아니면 RESPONSE_SHAPE_INVALID로 행 미렌더).

**상세리뷰(멀티에이전트 5차원 + adversarial verify, PR #217)**: 블로커 0, 마이너/nit 10건.
반영: backup 낙관적 insert snapshot_id 중복제거 복원, emails 재발송 실패 배너 필터변경 시 정리,
`queryKeys.admin.{emailsAll,mcpTokensAll,featureRequestsAll}` 추가 후 invalidate에 사용(raw 배열 제거).
후속(별도 PR 권장 — 본 마이그레이션 범위 밖): 11개 admin 페이지 module-level ApiClient→공유
`@/lib/api` 통일(+layout onUnauthorized 결정), 앱 전역 `apiErrorMessage` 헬퍼, `AdminPagination`
컴포넌트 추출 + `ADMIN_PAGE_SIZE` 상수화, emails/feature-requests columns `useMemo`, pois feature
빈값 fallback.

**남은 것**: 행 선택(opt-in 설계만, 미활성), 서버측 정렬(현재 클라이언트·페이지 한정),
나머지 route group의 Query 도입(범위 밖).

## 2026-06-17 (claude) — 이슈 #215 Expo/mobile 사후 리뷰 후속 정리 (P0 + VWorld 정책 + 문서 drift)

**작업**: 이슈 #215(Expo/mobile PR 사후 리뷰)의 완료 조건을 한 묶음으로 처리. 백엔드는
backend-developer, 모바일은 mobile-developer 전문 에이전트로 병렬 처리하고(파일 분리),
문서/ADR은 직접. Expo 플러그인 스킬(`building-native-ui`/`expo-dev-client`) 규칙 + ADR-043~045 기준.

- **#209 OAuth 백엔드(P0 차단)** — (1) Google provider `error` callback이 state를 보기 전에
  웹 `/login`으로 빠져 모바일 흐름이 `pinvi://oauth?error=`를 못 받던 문제: `_provider_error_redirect`로
  state를 조회/소비해 모바일/웹/연결 흐름에 맞게 라우팅. (2) `consume_mobile_exchange`(및
  `consume_login_state`)의 read-then-write 경합: `UPDATE ... WHERE consumed_at IS NULL AND
expires_at > now() RETURNING ...` 원자적 조건부 소비로 1회용 보장. 통합 테스트 4건 추가
  (provider error → 모바일 딥링크 / 웹 /login / 만료 code 401 / 동시 exchange 정확히 1건 성공).
- **#207 공유 URL 1회 손실(P0/P1)** — 생성 응답에만 있는 share `url`을 `Alert.alert`로만 띄워
  닫으면 복구 불가하던 것을, `issuedShareUrl` 상태로 화면에 보존(`<Text selectable>` + 경고 +
  숨기기). 공유 해제는 파괴적 확인 다이얼로그 추가.
- **#202 모바일 부팅 복구(P1)** — 네트워크/일시 오류와 확정 인증 실패(401)를 분리. 401(ApiError,
  refreshingFetcher가 이미 refresh 1회 실패)만 세션/토큰/캐시 정리. 네트워크 실패면 토큰 보존 +
  `lib/user-cache.ts`(AsyncStorage)에 캐시한 프로필로 부팅 + `offline` 플래그 + 홈 배너. 부팅 catch의
  중복 수동 refresh 제거.
- **VWorld 키 런타임 정책(P1, #194/#208)** — **ADR-045**: 현 단계는 인증 게이트 + 감사 로깅의
  "문서화된 운영 제한"으로 raw key 발급을 수용하되, opaque 단기 token/tile proxy를 공개 배포 전
  하드 게이트로 박음. `mobile.py` `get_vworld_token`에 구조화 감사 로그(`mobile.vworld_token_issued`,
  user_id/ttl만 — 키 원본 미로깅) 추가. maplibre-vworld.md에 모바일 키 정책 노트.
- **문서 drift 정리** — README/SKILL/AGENTS/CLAUDE/apps-mobile-README의 `SDK 53`→56, `비활성`→활성,
  `minSdkVersion 23`→24, `(미설치)`→설치 동기화. CLAUDE/AGENTS ADR 현황 ADR-045 반영(다음=ADR-046).

**검증**(WSL ext4 미러): API ruff ✅ + mypy --strict ✅(변경 파일) + pytest 30 passed(oauth 통합,
신규 4건 포함, 104s). 모바일/웹 typecheck ✅(전 9 workspace 포함) + web lint ✅.

**남은 것(실기기 — 코드 외)**: #211 Dev Client Android/iOS 실기기 smoke(로그인/지도/OAuth/공유/오프라인
부팅/foreground)는 물리 기기 필요 — 미수행. P2(#204/205/206 mutation rollback·검증, #203 동의 gate/
파괴적 확인, mobile CI lint/doctor/build gate)는 본 묶음 범위 밖 후속.

## 2026-06-16 (claude) — 모바일 Google OAuth 앱 클라이언트

**작업**: OAuth 대응 2차(모바일 앱). 백엔드(딥링크 1회용 code, 별도 PR) 위에 앱 흐름을 얹었다.

- `expo-web-browser@~56.0.5` 추가(네이티브 — EAS 재빌드 필요).
- `@pinvi/api-client` `mobileAuthApi`에 `oauthGoogleStart`/`oauthExchange` 추가.
- `lib/oauth.ts` — `loginWithGoogle()`: start → `WebBrowser.openAuthSessionAsync(url, 'pinvi://oauth')`
  → 결과 URL의 `code`/`error` 파싱 → `oauthExchange` → `MobileAuthResult`. 취소/에러 분류.
- `(auth)/login.tsx`에 "Google로 로그인" 버튼 + `adoptSession` 결선 + OAuth 에러 한국어 매핑.

**검증**: mobile typecheck ✅. (백엔드 OAuth PR 머지 후 동작. 실기기는 expo-web-browser+maplibre
포함 EAS Dev Client 재빌드 필요.)

## 2026-06-16 (claude) — 모바일 Google OAuth 백엔드 (딥링크 1회용 code)

**작업**: 모바일 OAuth 대응 1차(백엔드). 웹은 callback에서 쿠키를 세팅하지만 모바일은 cookie를
못 쓰므로, 같은 state/PKCE/안전 매칭(G-4)을 재사용하되 **딥링크 1회용 code** 패턴을 추가했다.

- `app.oauth_mobile_exchanges`(0024) — code_hash→user_id, 짧은 TTL + 1회 소비. 토큰을 URL에
  싣지 않도록 세션은 exchange 시점에 발급.
- `oauth_google.py`: `mint_mobile_exchange`/`consume_mobile_exchange`.
- 공통 callback(`/auth/oauth/google/callback`): `return_to`가 앱 딥링크(`pinvi://oauth`)면 쿠키 대신
  `pinvi://oauth?code=`(에러는 `?error=`)로 리다이렉트. 웹 흐름은 그대로.
- `POST /mobile/auth/oauth/google/start`(authorize URL, return_to=딥링크) +
  `POST /mobile/auth/oauth/exchange`(code→access/refresh 토큰 본문).
- config: `pinvi_mobile_oauth_redirect`/`_exchange_ttl_seconds`. 통합 테스트 7건(callback→code→
  exchange e2e, 잘못된/재사용 code 401, 에러 딥링크, start 200/503).

**검증**: ruff format/check 통과, py_compile OK. mypy/pytest는 api CI.

## 2026-06-16 (claude) — 모바일 지도 통합 (vworld-map-rn) + 라이브러리 #21 수정 (ADR-044)

**작업**: 사용자 지시 — maplibre-vworld-react 직접 수정(이슈→PR→머지) 후 모바일에서 소비.

- **라이브러리 점검**: `digitie/maplibre-vworld-react` 선결 이슈 #2~#10이 이미 모두 closed·머지됨
  (이전 세션, tileUrlTransform/camera/redaction/primitives/dist 등 완비, 8/8 그린).
- **소비 중 실제 gap 발견 → 수정(#21)**: `VWorldMapView`의 `markers` 편의 prop이 `color`/
  `highlighted`/`zIndex`/`ariaLabel`를 `<Marker>`에 전달하지 않아 모든 핀이 빨강으로 렌더됐다.
  core `MarkerItem`에 타입 필드 추가 + RN에서 전달 + 회귀 테스트 → PR #22 머지. 16색 마커 parity 확보.
- **Pinvi 소비(ADR-044)**: `vworld-map-core`/`vworld-map-rn`을 `npm pack`해 `apps/mobile/vendor/`에
  vendored tarball로 두고 `file:` 핀(둘 다 핀해야 `rn`의 core 의존 충족 — npm 미발행 방침).
  `@maplibre/maplibre-react-native@^11.3.4` + config plugin(`app.json`) 추가. lockfile 갱신.
- **지도 화면**: `(app)/map.tsx`를 placeholder → 실제 `VWorldMapView`로 교체. server-issued 키
  (`GET /mobile/vworld/token`)를 `apiKey`로 주입(ADR-043, 비번들), 내 위치 마커(파랑, color 전달
  검증) + `flyTo`로 "현재 위치로". 키 미발급 시 안내 화면.

**검증**: 라이브러리 8/8(typecheck/lint/test/build) + Pinvi mobile typecheck ✅. 실기기 동작은
네이티브 모듈 포함 EAS Dev Client 재빌드 필요(별도).

## 2026-06-16 (claude) — 모바일 trip 삭제 + 공유 링크 생성/해제 (lifecycle 완결)

**작업**: "남은 작업 끝까지" 5차(빌드 가능한 CRUD gap 마감).

- **여행 삭제** — 편집 화면 "위험 구역"에 `tripApi.delete`(soft_delete) + 확인 → 목록으로 이동.
  trip 라이프사이클(생성·읽기·수정·삭제) 모바일에서 완결.
- **공유 링크 생성/해제** — 상세 화면에서 `tripApi.createShareToken`(view_only, 생성 시 URL 표시) +
  기존 링크 `revokeShareToken`. (기존 링크 토큰은 응답에 노출 안 됨 — 생성 시 1회만.)

**검증**: mobile typecheck ✅.

**모바일 앱 빌드 라운드 종료**: 외부 의존(지도 라이브러리)·네이티브 재빌드(OAuth/push)·미구현
백엔드(push 토큰 endpoint)에 막힌 항목만 남아 빌드 가능한 잔여를 소진했다(상세는 `docs/resume.md`).

## 2026-06-16 (claude) — 모바일 일자 추가/삭제 + POI 필드 편집

**작업**: "남은 작업 끝까지" 4차(빌드 가능한 잔여 마무리).

- 여행 편집 화면: **일자 추가**(`tripApi.createDay`, day_index=max+1) / **일자 삭제**
  (`deleteDay`, 확인). POI 행을 눌러 편집 화면으로 이동.
- **POI 필드 편집** `(app)/trips/[tripId]/poi/[poiId].tsx` — 메모/예산을 `poiApi.update`(If-Match version)로 저장.
- `(app)/_layout`에 `trips/[tripId]/poi/[poiId]` 라우트 등록.

**검증**: mobile typecheck ✅.

**남은 것(빌드 불가/외부 선결)**: 지도 본체(`maplibre-vworld-react` #2/#3/#8), POI 추가
(feature 검색 — 지도 흐름에 종속), OAuth 연결 시작(expo-web-browser 등 네이티브 dep + dev-client
재빌드), push(expo-notifications + 백엔드 토큰 등록 endpoint 미구현). 이들은 외부 의존/재빌드가
선결이라 본 라운드에서 중단.

## 2026-06-16 (claude) — 모바일 새 여행 생성

**작업**: "남은 작업 끝까지" 3차 — 모바일에서 여행을 만들 수 없던 gap을 메웠다.
`(app)/trips/new.tsx`(제목/지역/날짜/공개범위, `tripApi.create`) 추가 + trips 목록에 "+ 새 여행"
버튼 + `(app)/_layout`에 `trips/new` 라우트 등록. 생성 후 상세로 이동. **검증**: mobile typecheck ✅.

## 2026-06-16 (claude) — 모바일 trip 편집/POI 재정렬 + 모바일 CI 게이트

**작업**: "남은 작업 끝까지" 2차.

- `(app)/trips/[tripId]`를 `[tripId]/index.tsx`(상세) + `[tripId]/edit.tsx`(편집)로 분리.
- 편집 화면: trip 메타 수정(`buildTripUpdate` + `tripApi.update` If-Match version), 일자별 POI
  재정렬(↑/↓ → `reorderMoves` → `poiApi.reorder`), POI 삭제. visibility/status는 칩 선택
  (`ChipGroup` UI 추가). `lib/api.ts`에 `pois` 바인딩 추가.
- **CI 게이트 보강**: 모바일 전용 PR(=`apps/mobile/**`만 변경)은 web.yml/api.yml 경로 필터에 안 걸려
  지금까지 CI typecheck가 없었다. `.github/workflows/mobile.yml`(`mobile-typecheck` job)을 추가하고
  `aggregate-ci.yml`이 `apps/mobile/**`·`packages/**` 변경 시 `mobile-typecheck`를 required check로
  기다리게 했다.

**검증**: mobile typecheck ✅. (다음: 지도는 외부 라이브러리 선결 대기 — 빌드 가능한 잔여 거의 소진.)

## 2026-06-16 (claude) — 모바일 settings 세부 화면 (telegram/consents/mcp-tokens)

**작업**: "남은 작업 끝까지" 1차 — `apps/mobile`에 설정 세부 화면 3종을 추가했다.

- `(app)/settings/telegram.tsx` — `telegramApi`로 대상 목록/연결(chat ID·별칭·기본)/재검증/삭제.
- `(app)/settings/consents.tsx` — `userApi.getConsents`/`withdrawConsent`로 동의 현황 + 선택 항목 철회
  (필수 약관은 철회 제외, 웹과 동일).
- `(app)/settings/mcp-tokens.tsx` — `userApi`로 토큰 발급(만료 칩 30/7/90/무기한, 원문 1회 selectable 표시)/회수.
- `lib/api.ts`에 `user`/`telegram` 바인딩 추가, settings 허브를 세부 화면 링크로 교체, `(app)/_layout`에 3개 라우트 등록.
- 새 네이티브 의존성 없이(클립보드는 `selectable` Text) 기존 dev-client APK 그대로 동작.

**검증**: mobile typecheck ✅. (다음: trip 편집/POI 재정렬.)

## 2026-06-16 (claude) — 모바일 RN 앱 인증 흐름 + 핵심 화면 구현 (Step 2 + 5)

**작업**: "앱 화면 끝까지" — `apps/mobile` RN 기반과 화면을 구현했다
(expo-implementation-plan §7 Step 2·5).

- **공용**: `@pinvi/api-client`에 `mobileAuthApi`(`/mobile/auth/*`) + `MobileAuthResponseSchema` 추가/export.
- **RN 기반**: `lib/tokens.ts`(SecureStore access+refresh), `lib/api.ts`(바인딩 API +
  401 시 single-flight refresh 후 자동 1회 재시도하는 `refreshingFetcher`), `lib/auth.tsx`
  (`AuthProvider`/`useAuth`: 부팅 복구 me→refresh, login/adoptSession/logout, `createAuthStore` 연동),
  `components/ui.tsx`(Screen/Field/Button/Card/Checkbox/EmptyState/ErrorView 등 NativeWind 키트),
  네비 가드(`(app)/_layout` 비인증→`/login`, `(auth)/_layout` 인증→`/`).
- **화면**: `(auth)/login`·`signup`(약관 4종)·`verify-email`(딥링크 토큰), `(app)/profile`,
  `(app)/index`(home), `(app)/map`(placeholder — server-issued 키 + `useUserLocation` 확인),
  `(app)/trips`(목록·검색)·`trips/[tripId]`(상세 읽기), `(app)/notice-plans`(복사),
  `(app)/settings`(허브), `shared/[tripId]/[token]`(익명 공유, 가드 밖).
- 공용 `LoginRequestSchema`/`RegisterRequestSchema`/`validateForm`/`buildCopyRequest`/`paletteHex`/
  `friendlyErrorText` 등 `@pinvi/domain`·`@pinvi/schemas` 재사용.

**검증**: mobile typecheck ✅, root typecheck ✅, web lint ✅, web build ✅(라우트 회귀 없음).
지도(§4)만 `maplibre-vworld-react` 선결(#2/#3/#8) 대기로 placeholder. 후속: trip 편집/POI 재정렬,
settings 세부 폼, OAuth 연결 시작(딥링크), push/offline.

## 2026-06-16 (claude) — 모바일 인증 백엔드 `/mobile/auth/*` (토큰 본문 발급)

**작업**: 모바일 앱은 httpOnly cookie를 못 쓰므로(Bearer 기반), 로그인/토큰 흐름의 서버 측을
구현했다(expo-implementation-plan §5 #2, "앱 화면 끝까지" 1단계).

- **`POST /mobile/auth/login`** — 인증 성공 시 `{user, access_token, refresh_token, expires_at}`를
  **본문**으로 반환(cookie 미세팅). 앱이 SecureStore에 보관.
- **`/mobile/auth/verify-email`** — verify 성공 시 로그인 상태로 토큰 본문 반환.
- **`/mobile/auth/refresh`** — 본문 `refresh_token`으로 회전 발급(옛 토큰 무효).
- **`/mobile/auth/logout`** — 본문 `refresh_token`으로 세션 폐기.
- 웹 `/auth/*`(cookie) 경로는 그대로 두고 같은 인증 서비스(`authenticate`/`issue_user_session`/
  `refresh_user_session`)를 재사용. 통합 테스트 4건(토큰 발급+Bearer 동작, 잘못된 자격 401, refresh
  회전·옛 토큰 무효, logout 폐기).

**검증**: ruff format/check 통과. mypy/pytest는 api CI. 다음 단계: RN 기반(프로바이더·인증 컨텍스트·
UI 키트·네비) + 화면 구현.

## 2026-06-16 (claude) — EAS Android development build 성공 (APK 산출)

**결과**: minSdk 24 수정 후 재빌드(build `c195bd46`)가 **성공**(18분, 10:48→11:06). 설치 가능한
**dev client APK** 산출.

- APK: `https://expo.dev/artifacts/eas/gGm7b6xYaS3aKLxTn0YIhA-KqHW46HNQZUBensU4gl8.apk`
- 빌드 상세: `https://expo.dev/accounts/digitie/projects/pinvi/builds/c195bd46-65c5-4a97-b50d-7a8bdef328e5`
- 사용: Android 기기/에뮬레이터에 APK 설치 → `npm --workspace @pinvi/mobile run start`
  (`expo start --dev-client`)로 Metro 연결.

이로써 Sprint M-1 활성화 + EAS development build까지 완료. 남은 것은 인증/지도/핵심 화면 구현
(`expo-implementation-plan.md` §7, §2).

## 2026-06-16 (claude) — EAS 빌드 1차 실패 → Android minSdk 24로 수정

**작업**: Android development build 1차(build `945c3785`)가 Gradle `processDebugMainManifest`에서
실패. EAS 로그(gzip) 해제로 원인 확인: **`Manifest merger failed : uses-sdk:minSdkVersion 23
cannot be smaller than version 24 declared in library [expo.modules.ui:56.0.18]`**.

- 원인: Expo SDK 56의 `expo.modules.ui`가 **minSdk 24**를 요구(Expo SDK 54+가 Android 최소를
  24로 상향). ADR-043이 23으로 박았던 게 SDK 56과 불일치.
- 수정: `apps/mobile/app.json` `expo-build-properties.android.minSdkVersion` **23 → 24**.
  ADR-043 / frontend.md / expo-implementation-plan / AGENTS.md / CLAUDE.md의 minSdk 23 → 24 정합
  (journal 역사 기록은 유지).
- 재빌드 진행.

## 2026-06-16 (claude) — EAS Android development build 실행 (@digitie/pinvi)

**작업**: 사용자가 EXPO_TOKEN을 제공해 EAS 클라우드 development build를 실제로 실행했다.

- `eas init --force`로 EAS 프로젝트 **`@digitie/pinvi`**(ID `2e24842e-…`) 생성·연결. `app.json`에
  `owner: digitie` + `extra.eas.projectId` 기록(+ expo-location 위치 권한 자동 추가).
- `eas build --platform android --profile development --non-interactive --no-wait`로 빌드 큐 등록.
  빌드: `https://expo.dev/accounts/digitie/projects/pinvi/builds/945c3785-6705-4e5c-a1c9-144459ba2901`
  (Android / internal distribution / SDK 56, in progress).
- npx 임시 eas-cli는 `build` 명령에서 `domino` 모듈 누락으로 실패 → **eas-cli 전역 설치**로 해결.
- EXPO_TOKEN은 secret이라 env로만 사용(커밋/출력 안 함).

**결과**: 클라우드 빌드 완료 시 Build Artifacts(APK) URL 산출 → dev client 설치 후
`expo start --dev-client`로 Metro 연결. 화면 구현이 다음.

## 2026-06-16 (claude) — EAS development build 준비 (expo-doctor 21/21)

**작업**: development build(EAS)를 위해 `apps/mobile`을 빌드 가능 상태로 정비했다.
`expo-doctor`가 4건을 지적해 모두 해소했다.

- **`newArchEnabled` 제거**: SDK 56 app config 스키마가 거부(New Arch는 RN 0.85 기본). app.json에서
  제거 + ADR-043/README/frontend/expo-plan 문서 정합.
- **metro `disableHierarchicalLookup` 제거**: Expo 권장값(false)으로 복원.
- **react 중복 해소**: `apps/mobile` react/react-dom 19.2.3 → 19.2.6으로 정합(root와 단일화, `npm ls`
  valid). Expo 권장 19.2.3 대비 patch 차이는 `expo.install.exclude`로 처리(typescript도).
- 결과: **`expo-doctor` 21/21 통과**. 전 workspace typecheck / web build 35/35 green 유지.

**EAS 빌드 자체는 Expo 계정 로그인(인터랙티브)이 필요**해 자율 실행 불가(`eas whoami`=Not logged in,
EXPO_TOKEN 미설정, app.json projectId 미연결). 사용자가 `eas login` → `eas init` → `eas build
--profile development`을 수행한다(README §활성화 3). 빌드 준비/문서는 본 PR로 완료.

## 2026-06-16 (claude) — Expo `apps/mobile` Sprint M-1 활성화

**작업**: 사용자 지시("m1활성화")대로 `apps/mobile`을 비활성 스캐폴드 → **활성화된 Expo SDK 56
앱**으로 전환했다 (ADR-041 활성화).

- root `package.json` `workspaces`에 `apps/mobile` 등록.
- Expo SDK 56 의존성 설치: package.json을 Expo `bundledNativeModules`(sdk-56) 기준 정확 버전으로
  정합(통합 56.x 체계 — expo-router ~56.2.11, expo-location ~56.0.18 등). `npm install`로 535
  packages 설치 + `package-lock.json` 갱신. `expo install --check`는 네이티브 모듈 전부 SDK 56
  정렬(typescript만 권장 6.0.3 vs repo 5.x — cosmetic, expo-managed 아님).
- **검증**: `apps/mobile` `tsc --noEmit` 통과(실제 Expo/RN 타입 기준). 루트 `npm run typecheck`
  (전 workspace), `npm run lint`, `npm run test`(Vitest 68), `npm run build`(web 35/35) 모두 green.
- 문서: README(활성화됨), ADR-041(활성화 note), expo-implementation-plan §0/§7 갱신.

**영향**: 의도적 CI-safe 유예 종료 — web CI `npm ci`가 Expo 트리를 설치하고 typecheck에
`apps/mobile`을 포함한다(web CI가 다소 무거워짐). 남은 것은 development build + 화면 구현.
WSL 미러 부재로 install/검증은 Windows에서 수행(lockfile은 플랫폼 독립, 권위 검증은 CI).

## 2026-06-16 (claude) — 모바일 기준 Expo SDK 53 → 56 상향

**작업**: 사용자 결정대로 `apps/mobile` 기준 Expo SDK를 53 → 56으로 상향했다
(maplibre-vworld-react example과 동일 기준).

- `apps/mobile/package.json`: `expo ~56.0.12`, `react`/`react-dom 19.2.3`, `react-native 0.85.3`,
  `expo-status-bar ~56.0.4`, `expo-build-properties ~0.13.2`, `typescript ~6.0.3`,
  `@types/react ~19.2.2` 등 SDK 56 정합(미설치 스캐폴드 — 정확한 patch는 활성화 시
  `expo install --check`가 reconcile).
- ADR-043에 2026-06-16 갱신 note 추가. ADR-011 / `frontend.md` / `expo-implementation-plan.md` /
  `apps/mobile/README.md` / `AGENTS.md` / `CLAUDE.md` / `spec/v8/03-frontend.md`의 SDK 53 표기를
  56으로 정합. ADR-041의 "SDK 53 스캐폴드 추가"는 역사 기록으로 유지.
- maplibre-vworld-react 이슈 #7(SDK 53 vs 56)은 이미 closed — Pinvi가 56으로 맞춰 불일치 해소.

**검증**: package.json JSON valid. `apps/mobile`은 root workspaces 밖(미설치)이라 web/api/etl CI
미트리거(문서 + 모바일 스캐폴드 변경).

## 2026-06-16 (claude) — 모바일 VWorld 토큰 endpoint + Bearer 인증 (ADR-043 서버 측)

**작업**: maplibre-vworld-react 이슈 #3(키 proxy/token 주입, `tileUrlTransform`) 해소에 맞춰,
ADR-043 "VWorld 키 비번들 + server-issued"의 **서버 측 짝**을 구현했다.

- **`GET /mobile/vworld/token`** (`app/api/v1/mobile.py`) — 인증된 클라이언트에 server-issued
  VWorld 키(`api_key`/`key_source`/`ttl_seconds`) 발급. 키 미설정 시 503 `VWORLD_NOT_CONFIGURED`.
  설정 `PINVI_VWORLD_API_KEY`(+ ttl) `config.py`에 추가.
- **인증 dep 확장**: `get_current_user_id`가 `pinvi_access` cookie뿐 아니라 `Authorization:
Bearer`도 수용(모바일=Bearer, expo-plan §5 #2). 검증 로직 공유.
- 경로 정합: Pinvi 자체 API는 `/v1` prefix가 없으므로(`app.include_router(api_router)` bare)
  endpoint는 `/mobile/vworld/token`. `apps/mobile`의 `config.ts`/`app.json` tokenPath와 expo-plan을
  맞췄다.
- 통합 테스트: cookie 인증·Bearer 인증 둘 다 키 반환, 미인증 401, 키 미설정 503.

**검증**: ruff/mypy/pytest는 api CI(`api.yml`)에서 실행(로컬 uv 미설치). 변경은 apps/api +
apps/mobile 설정 + 문서.

## 2026-06-16 (claude) — maplibre-vworld-react npm 미발행 = 의도 반영

**작업**: `maplibre-vworld-react`의 npm 미발행은 의도된 방침(Pinvi는 `maplibre-vworld-js`처럼
GitHub tarball/git-URL로 소비)임을 반영했다.

- `docs/architecture/expo-implementation-plan.md`: §4 표의 "npm 미발행" 행을 "git-URL/tarball
  설치 경로 미확정"으로 정정 + §4.2 "소비 모델 — git-URL/tarball(npm 미발행은 의도)" 추가.
  §7 라벨도 "#2(git-install 경로)"로 수정.
- `digitie/maplibre-vworld-react` 이슈 #2를 "npm 발행"이 아니라 **git-URL/tarball 한 줄 설치가
  동작하도록**(`vworld-map-core` `*` 의존 해소 + `dist` 번들)으로 정정.

## 2026-06-16 (claude) — Expo 앱 추가구현 계획 문서화

**작업**: `apps/mobile`(Expo Dev Client) 앱을 실제로 제작하기 위한 추가구현 항목을
`docs/architecture/expo-implementation-plan.md`로 정리했다.

- 공용 패키지 소비(이번 refactor로 `@pinvi/domain` 추가), 화면별 RN 구현 목록(웹 라우트 대응),
  플랫폼 어댑터 현황, **지도 `maplibre-vworld-react` 선결 의존(이슈 #2~#10)**, 백엔드 추가 필요
  (`/v1/mobile/vworld/token` 등), EAS/Dev Client 빌드, 권장 구현 순서를 담았다.
- ADR-043 VWorld 키 server-issued 정책의 서버 측 짝(`lib/config.ts`가 전제하는
  `/v1/mobile/vworld/token`)이 미구현임을 명시했다.
- `frontend.md` §6/§11 + `apps/mobile/README.md`에서 새 문서를 참조하도록 연결.

**검증**: 문서 전용 변경(코드 무변경). CI path-filter 미트리거.

## 2026-06-16 (claude) — Expo/web 공용 코드 정리: packages/domain 신설

**작업**: Expo·web 동시 대응을 위해 `apps/web/lib`의 플랫폼-무관 순수 로직을 공용 패키지로
모았다 (ADR-011 §2.1 `packages/domain` 계획 실현).

- **`packages/domain` 신설** (`@pinvi/domain`): 순수 도메인 로직 16개 모듈 + 각 Vitest 테스트를
  `apps/web/lib` → `packages/domain/src`로 `git mv`(이력 보존): distance, poiRank, comments,
  companion, errorMessage, featureRequest, formValidation, locationConsent, noticePlanCopy,
  poiDetail, shareLink, shareUrl, suggestParam, tripEdit, tripMapPoints, upload + marker.
- **markerPalette 중복 통합**: `apps/web/lib/markerPalette.ts`(labelColor)와 `@pinvi/design-tokens`
  MARKER_PALETTE(label_color) 분기를 해소. 팔레트 데이터는 design-tokens 단일 진실, 스타일 로직
  (paletteHex/markerStyleFor/CATEGORY_MARKER 등)은 `@pinvi/domain/marker`가 design-tokens 팔레트를
  import해 제공.
- **배럴 충돌 해소**: shareLink `VISIBILITY_LABEL` → `SHARE_VISIBILITY_LABEL`(여행 가시성 tripEdit과
  이름 충돌 회피).
- **apps/web import 재배선**: ~21개 component/page의 `@/lib/<moved>` → `@pinvi/domain`(+ MARKER_PALETTE/
  MarkerColorKey는 `@pinvi/design-tokens`). web-only 5개(api/featureBounds/locationAdapter/
  useDialogAutoFocus/useEscapeKey)는 `apps/web/lib` 유지.

**검증**: typecheck(전 workspace), Vitest(@pinvi/domain 17파일·58 + web 4 + schemas 6 = 68 passed),
web `next build` 성공, `next lint` 무경고, **Playwright e2e 52 passed**(기존 web 회귀 없음). `npm install`로
`@pinvi/domain` workspace 심링크 + lockfile 정합(외부 의존 추가 없음).

**다음**: Expo 앱 추가구현 항목 문서화(`apps/mobile`), maplibre-vworld-react 이슈는 등록 완료
(digitie/maplibre-vworld-react #2~#10).

## 2026-06-15 (codex) — 모바일 Expo Dev Client 기준선 반영

**작업**: 사용자 지시에 따라 `apps/mobile` 기준을 Expo Dev Client + EAS Build로
고정하고 Expo Go 미사용, React Native New Architecture, Android `minSdkVersion >= 23`,
VWorld server-issued key 구조를 반영했다.

- ADR-043을 추가해 모바일 런타임/빌드/키 발급 기준선을 accepted decision으로 박았다.
- `apps/mobile/package.json` script를 `expo start --dev-client` 기준으로 바꾸고,
  `expo-dev-client`, `expo-build-properties` 의존성과 EAS build script를 추가했다.
- `apps/mobile/eas.json`을 추가하고 development profile에 `developmentClient: true`를 설정했다.
- `app.json`에 `expo-dev-client`, `expo-build-properties`, Android `minSdkVersion: 23`,
  VWorld server-issued endpoint 설정을 추가했다.
- `apps/mobile/lib/config.ts`를 추가해 Expo `extra` / `EXPO_PUBLIC_PINVI_API_URL` 기반 앱 설정과
  VWorld token endpoint 계산을 분리했다.
- `CLAUDE.md`, `AGENTS.md`, `SKILL.md`, README, frontend 아키텍처, VWorld 통합 문서,
  data-policy, `apps/mobile/README.md`, `CHANGELOG.md`, `docs/resume.md`를 동기화했다.

**검증**:

- Windows: `apps/mobile/package.json`, `apps/mobile/app.json`, `apps/mobile/eas.json`
  JSON parse 통과.
- Windows: `apps/mobile/lib/config.ts`, `apps/mobile/lib/api.ts`, `apps/mobile/app/index.tsx`
  TypeScript syntax transpile 통과.
- Windows: `git diff --check` 통과.
- Windows: 수정 파일 대상 검색에서 Expo Go용 기본 start script와 모바일 public VWorld
  key 값 잔여 없음 확인.
- `apps/mobile`은 root workspace 밖의 비활성 스캐폴드라 전체 `tsc -p apps/mobile`은
  Expo/RN/@pinvi 의존성 미설치로 모듈 해석 단계에서 실패한다. `npm install`, Expo 실행,
  EAS build는 Sprint M-1 활성화 전이라 수행하지 않았다.

**다음**: Sprint M-1에서 `apps/mobile`을 root workspaces에 등록하고 WSL ext4 미러에서
`npm install` + `expo install --check` + EAS development build를 실행한다.

## 2026-06-15 (codex) — Pinvi 웹 favicon/app icon 설정

**작업**: 사용자가 제공한 `pinvi_favicon.svg` / `pinvi_app_icon.svg`를 기준으로
웹 favicon과 홈 화면 앱 아이콘 자산을 설정했다.

- `apps/web/public/favicon.svg`와 `apps/web/public/icons/pinvi-app-icon.svg`를
  원본 SVG로 추가했다.
- favicon SVG를 Playwright 렌더링으로 PNG화한 뒤 `favicon.ico`(16/32/48/64/128/256)를
  생성했다.
- app icon SVG에서 `apple-touch-icon.png`, 192px/512px PNG를 생성하고
  `site.webmanifest`에 연결했다.
- Next.js root metadata에 favicon, shortcut icon, Apple touch icon, manifest,
  `theme-color`를 명시했다.
- `CHANGELOG.md`의 `v0.1.0` 사용자 가시 변경 목록에 아이콘/manifest 추가를 기록했다.

**검증**:

- Windows: 생성된 PNG/ICO 크기와 ICO 포함 크기 확인, 512px/180px 아이콘 시각 확인.
- WSL ext4 mirror: `npm --workspace apps/web run lint`,
  `npm --workspace apps/web run typecheck`, `npm --workspace apps/web run build`,
  `npm --workspace apps/web run test`(62 passed) 통과.
- WSL ext4 mirror: Next build 산출물에서 `favicon.svg`, `favicon.ico`,
  `apple-touch-icon.png`, `site.webmanifest`, `theme-color` head 출력 확인.

**다음**: v0.1.0 릴리즈 직전 main에서 웹 smoke를 돌릴 때 브라우저 탭 favicon과
설치 프롬프트 아이콘도 함께 확인한다.

## 2026-06-13 (codex) — ADR-042 docker-manager 포트 대역 정렬

**작업**: `kor-travel-docker-manager`의 `config/docker-targets.yml` / `docs/ports.md`를
정본으로 삼아 Pinvi와 참조 서비스 포트를 재배정했다.

- ADR-037은 ADR-042로 supersede하고, `CLAUDE.md` / `AGENTS.md` 1쪽 진입 요약을 동기화했다.
- Pinvi API/Web/Dagster 기본 포트를 `12801` / `12805` / `12802`로 변경했다.
- `kor-travel-map` API/Admin API 기본값은 `12701`, `kor-travel-geo` 기본값은 `12501`로
  정렬했다.
- 공용 observability는 Grafana `12205`, cAdvisor `12301`, Prometheus `12401`로 정리하고
  RustFS host `12101`/`12105` ↔ container `9000`/`9001` 계약을 compose에 반영했다.
- `.env.example`, API settings, Web 기본 API URL, Playwright mock, Docker compose,
  dev/smoke/deploy scripts, runbook/API/integration 문서를 같은 포트 정책으로 맞췄다.
- docker-manager가 이미 Pinvi app target을 포함하므로 `ktdctl srv --build`를 1차 Docker
  실행 경로로 문서화하고, `scripts/docker-app.sh`는 폴백/smoke 경로로 낮췄다.

**검증**:

- WSL ext4 mirror: `docker compose -f infra/docker-compose.yml config`,
  `docker compose -f infra/docker-compose.app.yml config` 통과.
- WSL ext4 mirror: `bash -n scripts/dev-up.sh scripts/dev-down.sh scripts/docker-app.sh scripts/deploy-node.sh scripts/ops-node-doctor.sh` 통과.
- WSL ext4 mirror: API OAuth/storage focused pytest 26 passed, Web lint/typecheck/build/Vitest
  62 passed.
- Windows Playwright runner: 포트 표면 e2e 20 passed. 전체 e2e는 기존 auth mock 한계로 43 passed /
  9 failed(`/login` redirect)였고 포트 변경 회귀와는 별개다.
- WSL dev server: API `http://localhost:12801`, Web `http://localhost:12805`, Dagster
  `http://localhost:12802` 기동 및 `/health`/Web 200 확인.
- Windows: `git diff --check` 통과.

## 2026-06-13 (claude) — Expo apps/mobile 구조 스캐폴드 + Docker 진입 경로 docker-manager화

**작업**: 사용자 요청 두 건을 한 PR로 반영했다.

1. **Expo `apps/mobile` 구조 스캐폴드 (ADR-041, ADR-011 실행)** — Next.js 웹과 `@pinvi/*`
   공용 패키지를 공유하는 Expo SDK 53 앱 골격을 박았다. `app/`(Expo Router 진입 + `(auth)`
   group), `lib/`(api=SecureStore / location=expo-location→`@pinvi/hooks` LocationAdapter /
   storage=AsyncStorage→zustand StateStorage / stores=`createAuthStore` 주입), app.json·
   babel·metro(monorepo)·tailwind(NativeWind=`@pinvi/design-tokens` preset)·tsconfig·README.
   `app/index.tsx`가 `@pinvi/schemas`·`@pinvi/api-client` import로 공용 패키지 wiring을
   증명한다(frontend.md §6.2). **CI-safe**: root `workspaces`·`package-lock.json` 미변경 →
   install 그래프 밖 스캐폴드. 활성화(workspaces 등록 + install + 화면 + EAS)는 Sprint M-1.
2. **Docker 진입 경로 docker-manager화 (ADR-040)** — Docker 빌드/실행 1차 경로를
   `kor-travel-docker-manager`(`ktdctl`)로 문서화하고, 불가 시 `scripts/docker-app.sh` 폴백을
   명시했다. `docs/runbooks/docker-app.md` §0(두 책임 경계/1차 경로/폴백 조건), `CLAUDE.md`,
   `AGENTS.md`(ADR-016 동기) 갱신.

**검증**: 변경 파일이 `apps/mobile/**` + `docs/**` + `CLAUDE.md`/`AGENTS.md`뿐이라
web/api/etl path-filtered CI(`npm ci`)를 트리거하지 않는다. aggregate-ci 게이트는 필수 체크
0개로 즉시 green. `git diff --check` 통과.

## 2026-06-13 (codex) — v0.1.0 릴리즈 준비 + T-195/T-108

**작업**: 사용자 지시대로 1) v0.1.0 릴리즈 정리, 2) public/API 공통 rate-limit, 3) 운영 배포 자동화 foundation 순서로 진행했다.

- `CHANGELOG.md`를 추가해 `v0.1.0` 릴리즈 노트 초안을 만들었다. 실제 tag/GitHub
  Release는 PR-only 흐름상 main merge 후 생성한다.
- ADR-038을 추가하고 `RateLimitMiddleware`를 전역 적용했다. production/staging은
  Postgres `app.rate_limit_buckets`, dev/test/smoke는 memory backend를 쓴다.
- rate-limit 정책: `/public/*` IP 60/min, 인증 사용자 user/token 60/min, 로그인/가입/
  재설정/verify 5/min, OAuth 10/min, storage upload 30/min, 공유 토큰 60/min.
- T-108 foundation: `.github/workflows/docker-images.yml`, compose image override,
  `scripts/deploy-node.sh`, `scripts/*-docker-doctor.sh`, N150/Odroid 노드별 runbook을
  추가했다.
- 사용자 지시에 따라 ADR-039를 추가하고 노드 간 DB live sync 관련 문서와
  doctor 상태 점검 코드를 제거했다. Odroid는 실시간 대기 DB 노드가 아니라 ARM64 smoke와
  backup/restore 기반 수동 대체 배포 노드다.

**검증**:

- WSL ext4 mirror: `python -m pytest tests -q`(apps/api) → 342 passed, 1 skipped.
- WSL ext4 mirror: `ruff check --exclude .venv --exclude .venv-wsl .`,
  `ruff format --check --exclude .venv --exclude .venv-wsl .`, `mypy --strict app` 통과.
- WSL ext4 mirror: `npm run lint`, `npm run typecheck`, `npm run build`,
  `npm run test` 통과
  (web 62 passed, schemas 6 passed).
- WSL ext4 mirror: `python -m pytest tests -q`(apps/etl) → 3 passed.
- WSL ext4 mirror: `ruff check pinvi tests`, `ruff format --check pinvi tests`,
  `mypy --strict pinvi` 통과.
- WSL ext4 mirror: `bash -n scripts/deploy-node.sh scripts/ops-node-doctor.sh scripts/n150-docker-doctor.sh scripts/odroid-docker-doctor.sh` 통과.
- WSL ext4 mirror: `docker compose -f infra/docker-compose.yml config` /
  `docker compose -f infra/docker-compose.app.yml config` 통과.
- Windows: `git diff --check` 통과.

**다음**: PR로 올린 뒤 리뷰/merge. merge 후 main에서 `v0.1.0` tag + GitHub Release 생성.

## 2026-06-13 (codex) — T-199 런타임 계약/외부 서비스명 Pinvi hard cutover

**작업**: 호환 별칭 없이 런타임 계약과 외부 서비스명을 새 이름으로 정리했다.

- API 설정/환경변수/쿠키/테스트/문서의 런타임 prefix를 `PINVI_*` / `pinvi_*`로 hard cutover했다.
- 개발 DB명·사용자·compose container/volume은 `pinvi` / `pinvi-*`, RustFS bucket은
  `pinvi-media`로 정렬했다. `kor-travel-geo` 로컬 디렉터리는 현재 `data/juso`만 있어
  DB/RustFS 설정 원본은 없었고, 같은 hyphenated project prefix 규칙으로 맞췄다.
- 이전 지도 서비스명은 `kor-travel-map`, Python 식별자는
  `kor_travel_map`으로 변경했다. user/admin client, OpenAPI snapshot, service token header,
  Admin import route까지 새 이름만 사용한다.
- 이전 주소/지오코딩 서비스명은 `kor-travel-geo`, Python 식별자는
  `kor_travel_geo`로 변경했다.
- 이전 agent 계열 표현은 `kor-travel-concierge`로 정리했다.

**검증**:

- WSL ext4 mirror: `uv run --extra dev python -m pytest tests -q`(apps/api) → 336 passed, 1 skipped.
- WSL ext4 mirror: `uv run --extra dev ruff check app tests`, `uv run --extra dev mypy --strict app` 통과.
- WSL ext4 mirror: `uv run --extra dev python -m pytest tests -q`(apps/etl) → 3 passed.
- WSL ext4 mirror: `uv run --extra dev ruff check pinvi tests`, `uv run --extra dev mypy --strict pinvi` 통과.
- WSL ext4 mirror: `npm --workspace apps/web run lint`, `typecheck`, `test` 통과(62 passed).
- Windows Playwright runner: `npm --workspace apps/web run test:e2e` → 52 passed.
- WSL ext4 mirror: `docker compose -f infra/docker-compose.yml --profile observability config`,
  `docker compose -f infra/docker-compose.app.yml --profile observability config` 통과.
- Windows: `git diff --check` 통과.

## 2026-06-13 (codex) — T-198 프로젝트명/GitHub repo Pinvi 변경

**작업**: 제품/프로젝트 표기와 GitHub repo 식별자를 `Pinvi` / `pinvi`로 정렬했다.

- README/AGENTS/CLAUDE/SKILL의 정체성·GitHub 저장소 값을 `pinvi`로 갱신했다.
- npm root package와 workspace package scope를 `pinvi`, `@pinvi/*`로 변경하고
  `package-lock.json`을 npm workspace 기준으로 정규화했다.
- Python package metadata를 `pinvi-api`, `pinvi-etl`로 바꾸고, ETL import 경로를
  `apps/etl/pinvi` / `pinvi.etl`로 이전했다. Dagster asset/resource 이름도
  `pinvi_kasi_special_days`, `PinviDatabaseResource`로 정리했다.
- 사용자/UI/문서 표시 문자열과 API 제목·로그 prefix·Prometheus metric prefix를
  Pinvi 기준으로 갱신했다.
- 운영 계약 rename은 후속 T-199에서 호환 별칭 없이 `PINVI_*` / `pinvi_*` 기준으로 hard cutover했다.

**검증**:

- WSL ext4 mirror: `npm install --ignore-scripts`로 workspace link/lockfile 정규화.
- WSL ext4 mirror: `uv run --extra dev python -m pytest tests/unit -q` → 162 passed, 1 skipped.
- WSL ext4 mirror: `uv run --extra dev ruff check app tests`,
  `uv run --extra dev mypy --strict app` 통과.
- WSL ext4 mirror: `uv run --extra dev python -m pytest tests -q`(apps/etl) → 3 passed.
- WSL ext4 mirror: `uv run --extra dev ruff check pinvi tests`, `uv run --extra dev mypy --strict pinvi` 통과.
- WSL ext4 mirror: `npm --workspace apps/web run lint`, `typecheck`, `test` 통과.
- WSL ext4 mirror: `docker compose -f infra/docker-compose.yml --profile observability config`,
  `docker compose -f infra/docker-compose.app.yml --profile observability config` 통과.
- Windows: `git diff --check` 통과.

## 2026-06-13 (codex) — T-197 Prometheus 성능 모니터링 추가

**작업**: Prometheus 기반 API 성능 계측과 observability compose profile을 추가했다.

- `apps/api`에 `prometheus-client`를 추가하고 `PrometheusMetricsMiddleware` +
  `GET /metrics`를 연결했다. metric label은 raw URL이 아니라 FastAPI route template을 사용한다.
- Docker API 이미지는 Uvicorn worker 2개 기준으로 `PROMETHEUS_MULTIPROC_DIR`를 설정해
  Prometheus multiprocess registry를 사용한다.
- `infra/docker-compose.yml` / `infra/docker-compose.app.yml`에 `observability` profile로
  Prometheus `12601`, cAdvisor Exporter `12602`, Grafana `12605`를 추가했다.
- Grafana Prometheus datasource와 기본 `Pinvi Overview` dashboard를 provisioning한다.
- `/admin/grafana` 기본 URL과 CSP origin을 `http://localhost:12605`로 정렬하고,
  geofence bypass 기본값에 `/metrics`를 포함했다.
- `docs/runbooks/observability.md`를 추가하고 local-dev/docker-app/Grafana/Sprint 5 문서를 갱신했다.

**검증**:

- WSL ext4 mirror: `uv run --extra dev pytest tests/unit/test_prometheus_metrics.py tests/unit/test_geofence_middleware.py -q`
  → 19 passed.
- WSL ext4 mirror: `uv run --extra dev pytest tests/unit -q` → 162 passed, 1 skipped.
- WSL ext4 mirror: `uv run --extra dev ruff check app tests/unit/test_prometheus_metrics.py tests/unit/test_geofence_middleware.py` 통과.
- WSL ext4 mirror: `uv run --extra dev mypy --strict app` 통과.
- WSL ext4 mirror: `docker compose -f infra/docker-compose.yml --profile observability config` 통과.
- WSL ext4 mirror: `docker compose -f infra/docker-compose.app.yml --profile observability config` 통과.
- WSL ext4 mirror: `npm --workspace apps/web run lint`, `npm --workspace apps/web run typecheck` 통과.
- Windows: Grafana dashboard JSON parse 통과.

## 2026-06-12 (codex) — T-211/T-223d kor_travel_map curated import 연결

**작업**: kor-travel-map T-223c의 Pinvi copy snapshot을 Pinvi admin import로 연결했다.

- `KorTravelMapClient.get_curated_pinvi_copy()` 추가:
  `GET /v1/curated-features/{curated_feature_id}/pinvi-copy`.
- `POST /admin/notice-plans/imports/kor-travel-map-curated-features` 추가. `create` / `upsert` /
  `refresh` mode를 지원하고, source version/etag와 POI 복사·재사용 수를 반환한다.
- `curated_trip_plans` / `curated_plan_pois` provenance 컬럼을 추가해 kor_travel_map source id,
  source item id, version, etag, imported_at을 저장한다.
- import refresh/upsert는 기존 source item 또는 같은 feature-backed POI를 재사용하고, 새 item만
  LexoRank 마지막 뒤에 append한다.
- Pinvi와 관계가 끊긴 `kor-travel-concierge` 잔여 설정(`PINVI_AGENT_API_BASE_URL`, 12401
  예약)을 제거했다. Pinvi curated trip plan 생성에는 `kor-travel-concierge`가 관여하지 않는다.

**검증**: 최종 PR 검증 결과에 기재.

## 2026-06-12 (codex) — T-130 `/public/*` kor_travel_map public view 소비 연결

**작업**: kor-travel-map T-222b로 user OpenAPI에 공개 해수욕장/축제 표면이 생겨 Pinvi
T-130을 연결했다.

- `apps/api/tests/contract/kor-travel-map-openapi-user.json`을 최신 kor_travel_map `openapi.user.json`으로
  교체하고 drift gate에 `/v1/public/beaches*`, `/v1/public/festivals*` 6개 경로와
  public view schema 필드 검사를 추가했다.
- `KorTravelMapClient`에 public beaches/festivals 목록·상세·marker 호출을 추가했다.
- 신규 `/public/beaches`, `/public/beaches/map-markers`, `/public/beaches/{feature_id}`,
  `/public/festivals/monthly`, `/public/festivals/map-markers`,
  `/public/festivals/{feature_id}` 라우터를 추가했다.
- `packages/schemas/src/public.ts`와 `@pinvi/api-client` `publicApi`를 추가했다.
- 앱 내부 공통 rate-limit 미들웨어는 T-195 후속으로 분리했다.

**검증**:

- WSL ext4 mirror: `uv run --extra dev pytest tests/unit/test_kor_travel_map_client.py tests/unit/test_kor_travel_map_contract.py -q`
  → 22 passed, 1 skipped.
- WSL ext4 mirror: `uv run --extra dev pytest tests/integration/test_public_api.py -q`
  → 4 passed.
- WSL ext4 mirror: `uv run --extra dev pytest tests/unit -q` → 158 passed, 1 skipped.
- WSL ext4 mirror: `uv run --extra dev ruff check app tests`, `uv run --extra dev mypy --strict app` 통과.
- WSL ext4 mirror: `npm run typecheck --workspaces --if-present`,
  `npm run lint --workspaces --if-present`, `npm run build --workspaces --if-present` 통과.

## 2026-06-12 (codex) — Docker app RustFS 재시작 정책 보강

**작업**: PR #181 merge 후 `scripts/docker-app.sh smoke --keep-running` 상태 확인에서
`app-rustfs`가 smoke 통과 후 종료된 것을 확인했다. app smoke 스택도 새 RustFS 포트
`12101`/`12105`로 계속 떠 있어야 하므로 `app-rustfs`에 `restart: unless-stopped`를
추가했다.

**검증**:

- WSL ext4 mirror: `scripts/docker-app.sh up`으로 app smoke 스택 재적용.
- WSL ext4 mirror: API `/health`, API `/health/db`, Web `/admin/login`, RustFS
  `/health/live` 확인.
- WSL ext4 mirror: `docker inspect pinvi-app-app-rustfs-1`에서 restart policy
  `unless-stopped`, state `running`, health `healthy` 확인.

## 2026-06-12 (codex) — 로컬/Docker 고정 포트 재배정

**작업**: 사용자 지시에 따라 로컬·Docker·문서 포트를 새 고정값으로 정렬했다.

- PostgreSQL host/container 포트는 표준 `5432`로 정렬.
- RustFS API `12101`, console `12105`; kor-travel-map API/Admin API `12301`;
  Pinvi API `12501`; Web UI `12505`로 고정. agent 포트 예약은 이후 T-196에서 제거.
- 신규 **ADR-037** 추가. `AGENTS.md`/`CLAUDE.md`/`README.md`/`.env.example`/
  `apps/api/.env.example`/`Settings`/Docker compose/runbook 문서를 같은 포트 집합으로 정렬.
- agent API 기본값은 이후 T-196에서 제거했다.

**검증**:

- WSL ext4 mirror: `uv run --extra dev ruff check app tests` 통과.
- WSL ext4 mirror: `uv run --extra dev mypy --strict app` 통과.
- WSL ext4 mirror: `uv run --extra dev pytest tests/integration/test_notice_plan_copy.py tests/integration/test_trip_view_builder.py tests/integration/test_oauth_google.py tests/unit/test_storage_keys.py -q`
  → 35 passed.
- WSL ext4 mirror: `uv run --extra dev pytest tests/unit -q` → 154 passed, 1 skipped.
- WSL ext4 mirror: `npm run lint`, `npm run typecheck`,
  `NEXT_PUBLIC_PINVI_API_URL=http://localhost:12501 npm run build` 통과.
- WSL ext4 mirror: `scripts/docker-app.sh smoke --keep-running` 통과. 실행 후
  `scripts/docker-app.sh status`에서 API `12501`, Web `12505`, RustFS `12101`/`12105`,
  Postgres internal `5432` healthy 확인.

## 2026-06-12 (codex) — 상태 정합 정리 + ADR-036 curated POI feature 연계 정책

**작업**: Sprint 4/v0.1.0 상태 문서 drift 정리 + curated trip plan POI의 feature link 정책을
사용자 정정에 맞춰 반영.

- 상태 정합: `tasks.md`/`resume.md`/`sprints/README.md`/`SPRINT-4.md`/`README.md`/진입 요약을
  "Sprint 4 기능 게이트 충족, v0.1.0 tag/Release notes 대기"로 정렬.
- 신규 **ADR-036**: POI `feature_id`는 nullable 유지. curated trip plan은 POI 묶음이며,
  kor-travel-map import가 feature를 제공할 때만 같은 plan의 feature-backed POI를
  찾아 재사용하고, 없으면 새 `curated_plan_pois` row를 생성. 생성 소스는
  Pinvi-native 큐레이션과 kor-travel-map `curated_features` 1:1 import를 모두 정식으로
  둔다.
- 코드 정합: `trip_day_pois.feature_id` ORM/Pydantic/Zod를 ADR-031대로 nullable로 정렬하고
  Alembic 0021 추가. `copy_plan_to_trip()`의 가짜 `curated:<id>` feature fallback 제거.
  `ensure_plan_poi_for_feature()` helper로 외부 feature-backed upsert 경로 추가.
- 문서 정합: `notice-plans.md`, `pois.md`, `data-model.md`, `postgres-schema.md`, `SKILL.md`,
  `kor-travel-map-requirements.md`, `integrations/kor-travel-map-rest-api.md`의 `feature_id` nullable /
  curated feature-backed upsert / kor_travel_map `curated_features` 후속 import 설명 갱신.
- 후속: T-211 — kor_travel_map `curated_features` REST 상세 계약 확정 후 Pinvi
  `curated_trip_plans` 1:1 import endpoint/client/provenance 컬럼 검토.

**검증**: ruff/mypy/pytest/web typecheck는 본 작업 말미 실행 결과를 최종 응답에 기재.

## 2026-06-11 (claude) — T-130 `/public/*` kor_travel_map-측 필요 작업 문서화

**작업**: `/public/*`(T-130)가 차단된 원인 = kor_travel_map가 해수욕장/축제의 풍부한 도메인 필드를 계약에
안 담음. kor_travel_map가 해야 할 일을 Pinvi 측 요구사항 문서로 저장(추후 kor_travel_map에 전달용).

- `docs/kor-travel-map-requirements.md` **§6 신설** — Public 표면 요구사항(T-130): beach(수질·KHOA
  예보·width/material 등)·festival(기간·상태·주최/내용·월별 집계) `detail` 계약 요청 + 표 매핑
  (Pinvi 노출 필드 ↔ kor_travel_map 필요분) + 비차단/최소안(in-bounds 마커 우선) + kor_travel_map 회신 요청 3건.
  머리에 §0~§5는 REST API 구축으로 대부분 해소·§6만 잔여 상태 배너.
- `docs/api/public.md` 상태 노트 + `tasks.md` T-130에 §6 포인터.

**비고**: Pinvi 코드 변경 없음(docs-only). 도메인 필드가 kor_travel_map 계약에 들어오면 즉시 구현
(라우터·셰입은 public.md에 이미 설계).

## 2026-06-11 (claude) — §7 합의 5건 확정 반영 (kor_travel_map T-217c, item 3)

**작업**: kor_travel_map T-217c(#347)로 사용자 제안 연동 합의 5건이 확정 — Pinvi 측 반영.

- **출처 태깅(#3) 실수정**: `feature_requests.py` 승인 시 operator를 `pinvi-admin:{admin_id}`
  (admin id 노출) → **고정 `"pinvi-admin"`**(익명 D-11)로, reason에 `[suggestion:<request_id>]`
  prefix 추가(change-requests 큐 출처 식별). 기존 4건(review_mode/idempotency/closure/9011 admin)은
  이미 확정값과 일치 — 코드 무변경.
- **§7-pending → 확정 마킹**: `feature_requests.py`/`kor_travel_map_admin.py` docstring, `config.py`
  admin token 주석(인증=인프라 계층), `docs/integrations/kor-travel-map-rest-api.md` §6/§7(5건 상세),
  `tasks.md` 배너.
- 통합 테스트: 승인 테스트의 operator/reason 단언 갱신.

**참고**: kor_travel_map는 T-210e로 `kor-travel-map-user-client` TS 타입 패키지(#348)도 배포 — Pinvi는
당분간 수기 Zod + 본 저장소 드리프트 게이트(#178) 유지(추후 그 패키지 소비 검토 가능).

**→ kor_travel_map 연동 루프 완전 종결**(§7까지). 당시 유일 잔여 = T-130 `/public/*`
(2026-06-12 Codex 작업으로 완료).

**검증**: ruff check + format(clean). mypy/pytest는 CI.

## 2026-06-11 (claude) — T-210e: kor_travel_map openapi 드리프트 게이트 (item 4)

**작업**: 수기 httpx client가 kor_travel_map `openapi.user.json`과 silent drift하는 것을 막는 게이트.

- `apps/api/tests/contract/kor-travel-map-openapi-user.json` — kor_travel_map user 스펙 vendor 스냅샷(pin).
- `apps/api/tests/unit/test_kor_travel_map_contract.py` (CI pytest unit): client 경로(`/v1/features/*`·
  `/v1/categories`) + 매핑 응답 필드(FeatureSummary/Cluster/Detail/Weather/Category/Batch) ⊆
  스냅샷. + 로컬 핀 신선도 검사(sibling kor_travel_map repo와 경로 집합 일치, CI skip,
  `PINVI_KOR_TRAVEL_MAP_OPENAPI_USER_PATH` override).
- `docs/integrations/kor-travel-map-rest-api.md` §8 갱신 절차 + tasks.md T-210e 완료.
- codegen(openapi-typescript)은 미도입(선택) — kor_travel_map 권고대로 수기 client 유지.

**검증**: ruff(clean) + 스냅샷 대조 로컬 통과. mypy/pytest는 CI.

## 2026-06-11 (claude) — T-176 잔여: `/features/categories` + `/public/*` 표면 대기 명시 (item 5)

**작업**: feature read 잔여(카테고리 카탈로그) 추가 + `/public/*`는 kor_travel_map 표면 부재로 대기 명시.

- `GET /features/categories` 신규 — kor_travel_map `GET /v1/categories` 투영(`code`/`label`/`parent_code`/
  `depth`/`path`/`maki_icon`/`is_active`/`sort_order`). 마커 범례·필터 칩용. 라우트는 `/{feature_id}`
  앞에 등록(정적 경로 우선). `active_only` 쿼리.
- `schemas/feature.py` `FeatureCategory` + Zod `FeatureCategorySchema`(+index) + api-client
  `featureApi.categories()`. 매핑 단위 테스트 2 + 통합 테스트 1.
- **T-130 `/public/*` 대기 명시(당시 기준, 2026-06-12 완료)**: kor_travel_map `openapi.user.json`에 전용 public/beach/festival 표면
  (수질·KHOA 예보·축제 상세)이 아직 없음 → 정책("표면 없으면 노출 안 함")대로 미구현. kor_travel_map
  public 표면 추가 시 진입. `docs/api/public.md` 상태 노트 + tasks.md 갱신.

**검증**: ruff check + format(clean, 로컬). mypy/pytest는 CI(api) + web typecheck(packages 변경).

## 2026-06-11 (claude) — T-179: admin feature-request 검토 web UI (PR3c)

**작업**: `/admin/feature-requests` placeholder를 실제 검토 큐 화면으로 교체 — T-179 백엔드
(검토→승인/거절 + kor_travel_map 릴레이) 완결.

- `apps/web/app/(admin)/admin/feature-requests/page.tsx` — 상태 필터(대기/승인/반영/거절) +
  DataTable(유형/이름/kind/좌표/요청자 마스킹/상태/등록) + 행별 "검토" → ReviewPanel.
  ReviewPanel: 제안 상세 + 승인(new_place는 category 코드/marker_color/marker_icon/사유 입력,
  누락 시 클라+서버 422) / 거절(사유). 처리 후 목록 재조회 + notice.
- `packages/schemas/src/admin_feature_request.ts` 신규 — Summary/Paged/Approve/Reject/Result Zod
  (Pydantic 미러) + index 배럴 export.
- `packages/api-client` adminApi에 `listFeatureRequests`/`approveFeatureRequest`/`rejectFeatureRequest` 추가.
- e2e `admin-feature-requests.e2e.ts` 2: 승인 시 kor_travel_map 전달 API 호출 body 검증 + new_place 마커 누락 가드.

**검증**: web typecheck/lint/build + e2e는 CI(web `lint-typecheck-build`).

## 2026-06-11 (claude) — T-179: admin feature-request 검토→승인 릴레이 (백엔드)

**작업**: 사용자 feature 제안(T-177 큐)을 Admin이 검토해 승인 시 kor_travel_map `/v1/admin/features*`
change API(T-180 client)로 전달하는 백엔드 완성. (kor_travel_map ADR-051: 신규 수신 API 없이 기존
change API를 전송 구간으로.)

- `api/v1/admin/feature_requests.py` 신규 — `GET /admin/feature-requests`(pending 큐, 이메일
  마스킹, FIFO), `POST .../{id}/approve`(suggestion_type별 create/patch/delete 호출 → `kor_travel_map_ref`
  저장 + status `approved`/`added`), `POST .../{id}/reject`(rejected). RBAC admin/operator +
  admin_audit chain. kor_travel_map 호출 먼저 → 성공 시에만 commit(실패 시 pending 유지·재시도).
- `schemas/admin_feature_request.py` 신규 — Summary/Paged/Approve/Reject/Result.
- `admin/__init__.py`에 라우터 등록. `feature_suggestions`의 `reviewed_by_admin_id`/`kor_travel_map_ref`/
  `resolved_at`(T-177 기존 컬럼) 사용 — **migration 불요**.
- 통합 테스트 6: list 마스킹 / approve new_place(payload·kor_travel_map_ref·audit) / marker 누락 422 /
  reject / 이미 처리 409 / 비-admin 404.

**§7 기본값 가정**(kor_travel_map T-217c 미확정): create는 Admin이 category(코드)/marker_color/marker_icon
채움. idempotency_key=request_id, 출처 태깅 operator=`pinvi-admin:{id}`(익명, D-11),
closure=DELETE(soft), review_mode=kor_travel_map 설정(applied→added, 그 외→approved). 확정 시 조정.

**범위**: 백엔드만. web 검토 UI는 PR3c.

**검증**: ruff check + format(clean, 로컬). mypy/pytest는 CI.

## 2026-06-11 (claude) — T-180: kor_travel_map admin HTTP client (feature change relay 토대)

**작업**: Pinvi Admin이 승인한 사용자 feature 제안을 kor_travel_map `/v1/admin/features*`로 전송할
admin-path HTTP client 신설. (T-179 검토→승인 플로우의 전송 토대.)

- `clients/kor_travel_map_admin.py` 신규 — `KorTravelMapAdminClient`: create/patch/delete_feature
  (`data.request` 반환) + change-requests list/approve/reject. 재시도·도메인 예외는 user client
  재사용. base = :9011 `/v1/admin/*` (9012는 admin UI라 base 아님), `X-Kor-Travel-Map-Service-Token`.
- config: `pinvi_kor_travel_map_admin_base_url` 기본값 9012→**9011** 정정(§7 admin base 오류 수정) +
  `pinvi_kor_travel_map_admin_service_token`(미설정 시 공용 토큰 fallback) 추가. `.env.example` 2개.
- `main.py` lifespan에 admin client 합성.
- 계약 테스트 `tests/unit/test_kor_travel_map_admin_client.py`(MockTransport, 7): create/patch/delete +
  approve action sub-resource + 404/422/5xx 에러 매핑.

**§7 기본값 가정**(kor_travel_map T-217c 미확정): admin 인증=service token, review_mode=require_review,
closure=DELETE(soft). 확정 시 호출부(T-179) 조정.

**범위**: client 토대만. 사용자 제안 승인→호출 플로우 + web UI는 T-179(후속 PR).

**검증**: ruff check + format(clean, 로컬). mypy/pytest는 CI.

## 2026-06-11 (claude) — T-175: trip view batch를 kor_travel_map HTTP client로 연결 + etl_bridge 제거

**작업**: PR1(#171)에 이어 trip 상세 view의 feature batch 경로를 레거시 stub에서 실 HTTP
client로 전환하고, 더 이상 참조되지 않는 `etl_bridge` 패키지를 완전히 제거.

- `clients/kor_travel_map.py`: `get_optional_kor_travel_map_client`(미주입 시 503 대신 None) +
  `OptionalKorTravelMapHttpClientDep` 추가 — feature가 보조인 경로(trip view)용.
- `services/trip_view_builder.py`: `KorTravelMapClient` import를 `clients`로 교체.
  `features_by_ids(list)->list` → `get_features(ids)->{found, missing}`. `found`(id→detail)를
  canonical feature_id로 재키잉해 fresh_features에 merge + feature_cache 보존. miss/없음은
  snapshot fallback + is_broken 유지.
- `api/v1/trips.py`: `get_trip` / `get_shared_trip`의 `OptionalKorTravelMapClientDep` →
  `OptionalKorTravelMapHttpClientDep`.
- `main.py`: 레거시 `kor_travel_map_lifespan`(in-process Protocol stub) 합성 제거.
- **삭제**: `apps/api/app/etl_bridge/`(kor_travel_map.py + **init**.py) — 마지막 소비처 정리 완료.
- 테스트: `test_trip_view_builder.py` fake를 `get_features`/`{found,missing}` 셰입으로 갱신.

**검증**: ruff check + format(clean, 로컬). mypy/pytest는 CI.

## 2026-06-11 (claude) — T-173/174/176/178: feature read 라우터를 kor_travel_map HTTP client로 cutover

**작업**: `/features/*` read 경로를 레거시 `etl_bridge` in-process Protocol stub에서 실 HTTP
client(`app.clients.kor_travel_map`)로 전환하고 응답 셰입을 kor_travel_map `openapi.user.json` 계약에 정합.

- **schemas** (`apps/api/app/schemas/feature.py` + `packages/schemas/src/feature.ts`): `FeatureSummary`
  `title`→`name` + nullable `coord`/`marker_*` + `status` + nearby `distance_m`. `FeatureCluster`
  `cluster_id`/`center`/`sample_kinds`/`bbox` → `cluster_key`(행정 자연키)/`coord`/`feature_count`.
  `FeaturesInBoundsResponse` `features`→`items` + `cluster_unit`. `FeatureDetail` 구조화 `address`
  객체 + `legal_dong_code`/`sido_code`/`sigungu_code` + `urls`. 날씨 `{short_term,daily}` → 평탄
  `metrics`(+`forecast_style`)/`source_styles`/`is_stale`.
- **router** (`apps/api/app/api/v1/features.py`): `KorTravelMapHttpClientDep`로 교체. in-bounds
  (`min_lon..max_items`, items/clusters/cluster_unit), nearby(`page_size`, distance_m), search(분리
  4-float bbox), get, weather 매핑 재작성. `_map_kor_travel_map_errors` 가드(T-178): 5xx/timeout→503
  `FEATURE_SERVICE_UNAVAILABLE`, 429/409→Retry-After, 404→RESOURCE_NOT_FOUND.
- **T-174**: `services/cluster_query.py`(직접 `feature` SQL = 경계 위반) + 단위 테스트 제거 — 클러스터링은
  kor_travel_map 서버 위임.
- **web**: `FeatureMapView`/`MapSearchBox`/`TripDetail` + map e2e mock을 신 셰입(items/name/cluster_key/
  nullable coord/weather metrics)으로 정합.
- 테스트: `tests/integration/test_features_api.py` 재작성(dependency_overrides 주입, 신 셰입·503),
  `tests/unit/test_feature_mapping.py` 신규(매핑 helper DB-free). `docs/api/features.md` 갱신.

**범위**: read 경로만. trip view batch(`trip_view_builder`/`trips.py`) + `etl_bridge` 제거는 T-175(후속 PR).

**검증**: ruff check + format(clean, 로컬). mypy/pytest는 CI(api `lint-typecheck-test` + web
`lint-typecheck-build`).

## 2026-06-10 (claude) — T-181: kor_travel_map HTTP client를 0e45bd7 계약으로 정렬

**작업**: kor_travel_map `0e45bd7`(ADR-048/T-216a~g) 라이브 계약에 `apps/api/app/clients/kor_travel_map.py` 정렬.

- `_payload(resp) → (data, meta)`로 리팩터(구 `_data`는 위임). 응답 envelope `{data, meta}` 분리 대응.
- **batch**: `data.get("items")` → `data.get("found")`. 반환 키도 `{found, missing}`(inactive feature는 `found`+status, D-12).
- **in-bounds**: 파라미터 `limit` → `max_items`(≤2000). `data.cluster_unit` 폐기 → `meta.cluster.cluster_unit` re-projection.
- **nearby/search**: `data.next_cursor` 폐기 → `meta.page.next_cursor`/`total` threading. search `include_total` opt-in.
- **에러**: `_error_code`를 RFC7807 problem+json top-level `code` 파싱(구 `error.code` fallback).
- 계약 테스트 `tests/unit/test_kor_travel_map_client.py`: batch `found` 갱신 + 신규 5(max_items/cluster_unit·
  nearby page·search page+include_total·problem+json code). 15 pass.

**범위**: client 계층만 — feature 라우터는 아직 레거시 Protocol stub 사용(라우터 cutover = T-173 별도).
`docs/integrations/kor-travel-map-rest-api.md` T-181 항목에 client 완료 표시.

**검증**: ruff(clean) + mypy --strict(clean) + 단위 15(WSL).

## 2026-06-10 (claude) — T-106 종결: 문서 체크리스트 + PIPA

**작업**: T-106 Sprint-4 스코프(신규 trip / 동반자 초대 알림 채널) 종결 문서화.

- `docs/integrations/telegram.md` §10 체크리스트를 현 구현으로 갱신(완료 8 + Sprint5 ETL/후속 표시),
  각 항목에 PR 번호(#160~#168) 명시.
- `docs/compliance/pipa.md` §4.3 Telegram 위탁 내용 구체화(신규/동반자 알림, 수령 = `telegram_chat_id`만,
  메시지 본문 PII 미포함, bot token 미저장).

**T-106 Sprint-4 완료** (#160 client → #161 target CRUD → #163 알림 hook → #164 관리 UI → #165 outbox 재시도 →
#166 trip 링킹 → #168 trip-link UI). **남은 후속(별 스코프)**: weekly/daily summary Dagster(§7, Sprint 5 ETL —
날씨/유가 kor_travel_map 의존), per-user 봇 토큰 vault(현재 단일 시스템 봇).

## 2026-06-10 (claude) — T-106 PR-7: trip 상세 Telegram 연결 UI

**작업**: 여행 상세에서 Telegram 알림 대상을 연결/해제하는 프론트 UI (백엔드 #166 위).

- `packages/api-client/src/endpoints/telegram.ts`: `listTripTargets`/`linkTripTarget`/`unlinkTripTarget` 추가.
- `components/trips/TripTelegramTargets.tsx` 신규: 사용자 target 중 미연결분 select로 연결(최대 3,
  MAX_TARGETS_REACHED 안내) + 연결 목록 + 해제. 설정 페이지 링크 안내. `TripDetail`에 섹션 배치.
- `e2e/trip-telegram.e2e.ts`(1, stateful mock): 초기 연결 표시 → B 연결 → A 해제.

**검증**: tsc + lint(clean) + build + trip-telegram E2E 1 + 회귀(trip-detail/trip-collab/settings-telegram 5) 통과.
**T-106 잔여**: weekly/daily summary Dagster(§7, Sprint 5 ETL — 날씨/유가 kor_travel_map 의존), PIPA 위탁자 명시(§10),
per-user 봇 토큰(vault).

## 2026-06-10 (claude) — T-106 PR-6: trip↔target 링킹 (§6.5/6.6)

**작업**: 여행별 Telegram 대상 연결(≤3) — T-106 백엔드 마지막 조각.

- `models/trip_telegram_target.py` + `alembic/.../20260610_0020`: `app.trip_telegram_targets`
  (복합 PK trip_id+telegram_target_id, 양 FK CASCADE, target index). trip은 user 소유 target을 참조만(§2.2).
- `services/telegram_targets.py`: `link_trip_target`(소유 검증 + ≤3 + 중복 금지) / `unlink_trip_target` /
  `list_trip_targets`. `TripTargetLimitError`(MAX_TARGETS_REACHED) / `TripTargetConflictError`(ALREADY_LINKED).
- `api/v1/trip_telegram_targets.py` 신규: `GET/POST/DELETE /trips/{trip_id}/telegram-targets` — owner-only,
  4번째 연결 시 422+`reason: max_targets_reached`. `__init__` 등록.
- `schemas/telegram.py`: `TripTelegramTargetLink`.
- 테스트(`test_trip_telegram_targets_api.py`, 5): 연결→목록→해제 / 중복 409 / 4번째 422 한도 / 미존재 타겟 404 /
  남의 여행 차단.

**검증**: ruff(clean) + mypy --strict(clean) + trip-link/targets/hooks 통합 15 통과(WSL+Docker).
**T-106 백엔드 완료**: client·target CRUD·hook·outbox·trip링킹. 남은 후속: weekly/daily Dagster 알림(§7), 프론트 trip-link UI.

## 2026-06-10 (claude) — T-106 PR-5: Telegram outbox 재시도 (§8)

**작업**: 알림 전송을 fire-and-forget(BackgroundTasks)에서 **outbox + drain worker**로 전환 — 영속·재시도 보장.

- `models/telegram_outbox.py` + `alembic/.../20260610_0019`: `app.telegram_system_notification_outbox`
  (§2.3 — category/payload/status/attempts/last_error/scheduled_at/sent_at, pending partial index).
  사용자 알림 category(trip_created/companion_invited)도 같은 outbox로 흐름.
- `services/telegram_outbox.py`: `enqueue_user_notification`(요청 트랜잭션에서 적재) +
  `process_pending_telegram_batch`(FOR UPDATE SKIP LOCKED, email_queue와 동일 backoff 30s/5m/30m/1h/4h,
  5회 소진→failed, 대상/토큰 없음→skipped 종결) + `telegram_outbox_worker_lifespan`(location_audit 패턴,
  interval 5s 설정, batch 가득 시 즉시 재drain).
- `services/telegram_notify.py` 리팩터: `send_user_notification`(비전파 wrapper) → `deliver_user_notification`
  (worker용 코어 — 'sent'/'skipped' 반환, 실패는 TelegramError 전파해 worker가 재시도 분류).
- `api/v1/trips.py` hooks: BackgroundTasks 직접 전송 → `enqueue_user_notification` 인라인 적재.
- `main.py`: lifespan에 telegram_outbox_worker 합성. config에 worker 설정 3개.
- 테스트(`test_telegram_notify_hooks.py` 재작성, 5): enqueue→drain 전송 / 초대 알림(스킵 혼합) /
  rate_limited→backoff 재예약 / 소진→failed / 대상 없음→skipped 종결.

**검증**: ruff(clean) + mypy --strict(clean) + telegram 스위트 30 + 전체 unit 138 통과(WSL+Docker).

## 2026-06-10 (claude) — T-106 PR-4: Telegram target 관리 UI (/settings/telegram)

**작업**: 사용자가 알림 대상을 직접 등록/검증/삭제 — T-106이 end-to-end로 완성.

- `packages/schemas/src/telegram.ts`: TelegramTargetCreate/TelegramTarget Zod(백엔드 §6 대응) + index export.
- `packages/api-client/src/endpoints/telegram.ts`: `telegramApi`(listTargets/createTarget/verifyTarget/deleteTarget).
- `apps/web/app/(app)/settings/telegram/page.tsx`: Chat ID(+별칭/기본) 등록 폼(FormField, 필드 오류+포커스),
  대상 목록(별칭·chat·종류·상태) + 재검증/삭제. 그룹 채널 PII 경고 문구(§9).
- `apps/web/app/(app)/settings/layout.tsx` 신규: settings 서브내비 탭(동의/MCP 토큰/Telegram) — 발견 가능성.
- `e2e/settings-telegram.e2e.ts`(2): 등록→스냅샷 표시→삭제 / Chat ID 누락→필드 오류+aria-invalid+포커스.

**검증**: tsc + lint(clean) + build + e2e 3(신규 2 + settings-mcp 회귀 1) + vitest 62 통과.
**T-106 4부작 완료**: client(#160) → target CRUD(#161) → 알림 hook(#163) → 관리 UI. 남은 후속: trip↔target
링킹(§6.5/6.6), weekly/daily Dagster(§7), outbox(§8), per-user 토큰.

## 2026-06-10 (claude) — T-106 PR-3: 신규 trip / 동반자 초대 Telegram 알림 hook

**작업**: T-106 원래 목표 기능 — 즉시 알림 2종이 실제로 동작 시작.

- `services/telegram_messages.py` 신규: `build_trip_created_message`(제목/일정/지역) /
  `build_companion_invited_message`(이메일 등 PII 미포함 — 그룹 채널 가정, §9). plain text.
- `services/telegram_notify.py` 신규: `send_user_notification(user_id, text)` — default(없으면 최신
  enabled) target으로 시스템 봇 전송. **자체 세션**(`db.session` 모듈 속성 동적 참조 — BackgroundTasks는
  request 세션 종료 후 실행) + 실패 절대 비전파(로그 + `last_send_status`, bot_forbidden→비활성).
- `clients/telegram.py`: `parse_mode=None` 허용(plain text — MarkdownV2 escape 회피).
- `api/v1/trips.py`: `create_trip_endpoint` → owner 알림, `invite_trip_member` → 초대된 기존
  사용자(companion.user_id) 알림. 둘 다 FastAPI `BackgroundTasks`(응답 후, 비차단).
- 테스트: messages 단위 4 + client parse_mode 1 + hook 통합 4(생성 알림/타겟 없음 noop/
  전송 실패에도 201+상태 기록/초대 알림 PII 미포함).

**검증**: ruff(clean) + mypy --strict(clean) + telegram 스위트 29 + 전체 unit 138 통과(WSL+Docker).
**남은 T-106**: trip↔target 링킹(§6.5/6.6), weekly/daily Dagster(§7.1/7.2), outbox(§8), per-user 토큰, 프론트 UI.

## 2026-06-10 (claude) — 세션 일단락: resume.md 정리

**작업**: 장시간 세션 마감 — `docs/resume.md`를 현 상태로 정합화.

- 최근 작업 로그 상단에 이번 Claude 세션 요약 추가: 폼 a11y 스윕(#152~#159) + App Router 방어선(#151)
  - T-106 Telegram PR-1(#160, client) / PR-2(#161, target CRUD).
- stale했던 "다음 한 작업"(Sprint 4 PR-B2/PR-C/PR-D — 이미 전부 완료) 블록을 현 비의존 후보로 교체:
  T-106 후속(알림 hook·trip↔target 링킹·UI·per-user 토큰), T-108 배포 자동화, kor_travel_map unblock(T-181/179/180).

**세션 산출(이번 대화)**: 머지 PR 12건 — #151(error boundary) #152~#159(폼 a11y 8건) #160~#161(T-106).
재사용 폼 컴포넌트 5종이 앱 전 입력에 적용됐고, Telegram 알림의 client+target CRUD 기반이 박혔다.
(별개로 사용자 PR #155 kor_travel_map cross-repo 결정 문서는 사용자 지시대로 손대지 않음.)

## 2026-06-10 (claude) — T-106 PR-2: Telegram 알림 대상 CRUD + verify

**작업**: `/users/me/telegram-targets` CRUD(§6.1~6.4) — 모델/마이그레이션/스키마/서비스/라우터.

- `models/telegram_target.py` + `alembic/.../20260610_0018_telegram_targets.py`: `app.telegram_targets`
  (user FK CASCADE, chat_id/type/thread/label/title_snapshot, is_default/is_enabled, last_verified_at,
  last_send_status, soft delete, `telegram_bot_token_ref` 기본 `system`). updated_at 트리거 + partial index.
- `schemas/telegram.py`: TelegramTargetCreate(bot token 안 받음) / TelegramTargetResponse.
- `services/telegram_targets.py`: create(등록 시 verify, 실패 시 미저장) / list / verify_existing(실패 기록+
  bot_forbidden→is_enabled=false) / delete(soft). §5 실패코드→HTTP status 매핑.
- `api/v1/telegram_targets.py`: GET/POST/POST verify/DELETE + `get_telegram_client` 의존성. `__init__` 등록.
- 테스트: `tests/integration/test_telegram_targets_api.py`(5, fake client override) — 생성+verify+삭제 / bot_forbidden 403 미저장 /
  시스템봇 미설정 시 미검증 생성 / verify 엔드포인트 / 404.

**설계 결정**: per-user vault 미구현 → **단일 Pinvi 시스템 봇** 모델 채택. 사용자는 봇을 자기 chat에 추가하고
chat_id만 등록(원시 토큰 DB 저장 X, §1 준수). per-user 봇 토큰(vault)은 후속. trip↔target 링킹(§6.5/6.6, max 3)도 후속 PR.

**검증**: ruff(clean) + mypy --strict(clean) + 단위 15 + 통합 5(WSL+Docker) 통과. (전체 unit 132/133; `test_access_token_expiry`는
시간 의존 flaky로 격리 시 통과 — 무관.)

## 2026-06-10 (claude) — T-106 PR-1: Telegram Bot API client (verify/send)

**작업**: Telegram 알림(T-106) 첫 슬라이스 — 전송 전용 client. DB/마이그레이션 없이 httpx mock으로 완결 단위테스트.

- `apps/api/app/clients/telegram.py` 신규: `TelegramClient`(httpx.AsyncClient 주입) `verify_target`(getChat) /
  `send_to_target`(sendMessage), `TelegramError.code`로 §5 실패 분류(bot_forbidden/invalid_chat/invalid_topic/
  rate_limited/network_error/unknown_error/missing_chat_id), `mask_token`(§9 — token secret 마스킹, 에러 메시지에 token 비노출).
- `apps/api/app/core/config.py`: `pinvi_telegram_{api_base,timeout_seconds,bot_token_default,admin_chat_id}` 설정.
- `apps/api/tests/unit/test_telegram_client.py`(15): verify/send 페이로드·실패 분류·retry_after·timeout·token 마스킹.

**책임 분리**: 사용자용 Telegram Bot(bot token)은 agent용 `mcp-telegram`(MTProto, `.env.mcp-telegram`)과 무관(별 시스템).
bot token 원본은 DB 저장 X(§1), client는 전송만 — DB 모델/outbox/라우터/UI는 후속 PR.

**검증**: ruff(clean) + ruff format + mypy --strict(clean) + 단위테스트 15(WSL `.venv-wsl`) + 전체 unit 133 통과.

## 2026-06-10 (claude) — 폼 a11y 마무리 (admin list 폴리시 + settings/mcp-tokens)

**작업**: 폼 접근성 스윕의 마지막 폴리시 — list filter select 연결 + error region role + 사용자용 mcp-tokens.

- admin list(users/trips/pois/emails): filter `<select>`에 `id` + label `htmlFor` 연결(미연결이던 상태/공개/연결 필터).
- error region `role=alert` 일괄 부여: admin users/trips/pois/emails/audit-location/api-calls list.
- `app/(app)/settings/mcp-tokens/page.tsx`: aria-label-only 입력(이름/만료/발급원문)을 `FormField`/`FormSelect`로 전환(시각적 라벨), error `role=alert`.
- `e2e/settings-mcp-tokens.e2e.ts`(1): 발급 폼 라벨 노출.

**검증**: tsc + lint(clean) + build + settings-mcp E2E 1 + 회귀(admin-users/trips/pois/mcp-tokens 8, testid 보존) 통과.

**폼 a11y 스윕 종료**: FormField/FormTextArea/FormSelect/validateForm/useDialogAutoFocus가 공개 인증·trip/profile·
다이얼로그·PoiEditor·admin 로그인/액션모달/mcp-tokens·list·settings 전반에 적용됨 (#152~#159).

## 2026-06-10 (claude) — admin/mcp-tokens 폼 접근성 (FormSelect 추가)

**작업**: admin MCP 토큰 페이지의 placeholder/aria-label-only 입력들을 시각적 라벨 폼으로 전환(가장 심한 a11y 갭).

- `components/forms/FormSelect.tsx` 신규: FormField의 select 버전(htmlFor/id 연결, option은 children).
- `app/(admin)/admin/mcp-tokens/page.tsx`: 검색/상태 + 발급 폼(user_id/이름/만료/사유) + 발급원문/회수사유 입력을
  `FormField`/`FormSelect`로 전환 — 시각적 라벨·id 연결·`data-testid`(admin-mcp-\*). 발급 시 user_id/사유 필수
  필드 검증(aria-invalid + 포커스), 에러 region `role=alert`.
- `e2e/admin-mcp-tokens.e2e.ts`(2): 발급 폼 라벨 노출(getByLabel) / user_id 없이 발급→필드 오류+aria-invalid+포커스.

**버그 수정(테스트)**: 리스트 목 정규식이 페이지 내비게이션(:9022)까지 가로채 JSON을 반환 → API 포트(9021)

- pathname으로 한정해 해결.

**검증**: tsc + lint(clean) + build + mcp-tokens E2E 2 + 회귀(admin-login/admin-users/form-a11y/dialog-focus 10) 통과.
**남은 후속**: settings/mcp-tokens(사용자용), list 페이지 select `for`/error role=alert 폴리시.

## 2026-06-10 (claude) — admin 로그인 + 액션 모달 폼 접근성

**작업**: admin 콘솔의 실 폼(로그인) + 액션 확인 모달(사유 textarea) a11y 보강.

- `app/(admin)/admin/login/page.tsx`: 공개 로그인과 동일하게 `FormField` + `validateForm` 전환 —
  필드 오류(aria-invalid), `autoComplete`, 첫 오류 필드 포커스, 에러 region `role=alert`.
- `app/(admin)/admin/{users/[user_id],trips/[trip_id],pois/[poi_id]}/page.tsx`: 라벨 없던 사유 textarea를
  `FormTextArea`로 전환(label="사유" + hint). testid 보존.
- `components/forms/FormTextArea.tsx`: `hint` prop 추가(FormField와 동등, aria-describedby 연결).
- `e2e/admin-login.e2e.ts`(2): 잘못된 이메일→필드 오류+aria-invalid+포커스 / `?reason=forbidden`→role=alert.

**검증**: tsc + lint(clean) + build + admin-login E2E 2 + 회귀(admin-users/trips/pois 6, action-reason FormTextArea flow 포함) 통과.
**후속 후보**: admin/mcp-tokens(placeholder-only 라벨 5+개) 대규모 FormField 리팩터, list 페이지 select `for`/error role=alert 폴리시.

## 2026-06-10 (claude) — PoiEditor inline 폼 접근성 (FormTextArea 추가)

**작업**: POI 상세 편집기(inline)의 입력을 FormField/FormTextArea로 통일 — label↔input id 연결.

- `components/forms/FormTextArea.tsx` 신규: FormField의 textarea 버전(htmlFor/id 연결, aria-invalid/role=alert).
- `components/trips/PoiEditor.tsx`: maki 아이콘/도착/출발/예산/실제비용/링크 → `FormField`, 메모 → `FormTextArea`.
  작은 라벨 스타일은 `labelClassName="block text-xs font-semibold text-ink"`로 보존. 마커색 picker(버튼 그룹)는 유지.
- `e2e/trip-mutations.e2e.ts`: 편집기 열림 시 메모/링크/예산 라벨↔입력 연결 단언 추가.

**검증**: tsc + lint(clean) + build + trip-mutations E2E 3(PoiEditor 포함) + 회귀(form-a11y/dialog-focus/auth-form-a11y 8) 통과.

## 2026-06-10 (claude) — kor-travel-map 발 cross-repo 검토 결정 반영 (문서만)

**작업**: kor-travel-map repo에서 수행한 3-시스템 교차 검토(결정 D-01~~13 종결, kor_travel_map
ADR-050~~052 + T-217a~g)의 Pinvi 측 반영. 코드 무변경, 문서 3건.

- `docs/reviews/2026-06-10-kor_travel_map-cross-repo-decisions.md` 신설 — 확정 사항/신규 오류/
  액션 후보 요약.
- `docs/kor-travel-map-integration.md` — 2026-06-06 "kor_travel_map HTTP 미존재" 경고 블록을 현재
  상태(0e45bd7, `/v1` 완비)로 교체 + 전 경로 `/v1`·batch `found` 정정.
- `docs/integrations/kor-travel-map-rest-api.md` — 0e45bd7 재대조: kor_travel_map T-216a~g 머지
  확인 → **T-181 잔여 lockstep 대기 해제**, §7 잔여 2건(batch `found`·`meta.cluster`)
  수용 완료 반영, admin API base 정정(**9011 `/v1/admin/*`** — 9012는 admin UI).
- **핵심 액션**: T-181 잔여 즉시 실행 가능(batch `found`/`max_items`/problem+json/
  `meta.page`), T-180 admin client base 9011 정정, 사용자 제안 흐름(DEC-05)은 kor_travel_map
  ADR-051로 공식 승인 — T-179/T-180 그대로 진행, 합의 5건은 kor_travel_map T-217c 회신 대기.
- **PR #155 리뷰 반영(같은 날)**: ① 이미 머지된 #154 커밋 제거(최신 main 위로 재구성,
  journal 충돌 해소) ② `integrations/kor-travel-map-rest-api.md` 본문 stale 계약 전면 제거
  (§1 envelope/error 확정형, §2 전 경로 `/v1`·`max_items`·`page_size`·`meta.page`,
  §3 T-182 반영, §4/§5/§6 — T-175 `found`, T-179 `/v1/admin/features*`, T-180 base
  9011, `/pinvi/*` 잔재 제거) ③ `docs/tasks.md`(T-175/179/180/181)·`docs/resume.md`
  (kor_travel_map 연동 unblock 블록) 동기 갱신.

## 2026-06-10 (claude) — 모달 다이얼로그 포커스 관리 + 폼 접근성

**작업**: trip 편집 / 추천 복사 / 장소 제안 다이얼로그의 a11y 보강 — 모달 포커스 관리 + FormField 통일.

- `lib/useDialogAutoFocus.ts`: 모달 열림 시 첫 입력으로 포커스(WCAG 2.4.3), 닫힘 시 직전 포커스 요소로 복원. rAF 지연 + `document.contains` 가드.
- `components/forms/FormField.tsx`: `labelClassName` prop 추가(다이얼로그의 굵은 라벨 보존).
- `TripEditDialog` / `NoticePlanCopyDialog` / `FeatureRequestDialog`: 텍스트·날짜 입력 → `FormField`(id 연결),
  제목/이름 입력에 `useDialogAutoFocus` 적용.
- `FeatureRequestDialog`: 제출 버튼을 빈 제목에도 활성화하고(disabled 버튼 안티패턴 제거) 제출 시
  `이름` 필드 오류(aria-invalid) + 포커스로 안내.
- `e2e/dialog-focus.e2e.ts`(2): 다이얼로그 열림→첫 입력 포커스 / 이름 없이 제출→필드 오류+aria-invalid+포커스.
  `e2e/trip-edit.e2e.ts`: 열림 시 제목 자동 포커스 단언 추가.

**검증**: tsc + lint(clean) + build + dialog-focus E2E 2 + 회귀(trip-edit/notice-copy/feature-request/form-a11y/auth-form-a11y) 통과.
(`PoiEditor`는 모달이 아니라 inline 확장 + textarea 포함이라 이번 범위 외.)

## 2026-06-10 (claude) — trip 생성 / 프로필 완성 폼 접근성 (FormField 확장)

**작업**: 인증 폼에 이어 trip 생성·프로필 완성 폼에도 `FormField`/필드 검증 적용 (a11y 일관성).

- `app/(auth)/profile-complete/page.tsx`: 닉네임 → `FormField` + `validateForm`(ProfileCompleteRequestSchema).
  검증 실패 시 nickname 필드 오류 + 포커스. 동의 fieldset 보존.
- `components/trips/TripDashboard.tsx`: 생성 폼 4필드(제목/지역/시작·종료일) → `FormField`. 제목 누락 시
  `titleError`(aria-invalid + role=alert) + 제목 포커스. 각 입력에 `id`+`data-testid`(trip-create-\*) 부여.
- `e2e/form-a11y.e2e.ts`: 제목 없이 제출→필드 오류+aria-invalid+포커스 / label 클릭 포커스 / 프로필 닉네임 검증(3건).

**검증**: tsc + lint(clean) + build + a11y E2E 3 + 회귀(auth-form-a11y 3, user-shells 2) 통과.
(프로필 페이지 `/profile`은 OAuth 링크만이라 텍스트 폼 없음 — 대상 외.)

## 2026-06-10 (claude) — 인증 폼 접근성 강화 (FormField + 필드별 검증)

**작업**: 로그인/회원가입 폼의 a11y·검증 갭 보강.

- `lib/formValidation.ts`: `validateForm(schema, values)` → 필드별 한국어 메시지(이메일/비밀번호 min/너무 긺) +
  `firstField`(포커스 이동용). 순수·테스트(6건).
- `components/forms/FormField.tsx`: a11y 기본 입력 필드 — `htmlFor`/`id` 연결, 오류 시 `aria-invalid` +
  `aria-describedby` + `role=alert`, `forwardRef`(포커스).
- `app/(auth)/login/page.tsx`, `signup/page.tsx`: FormField + validateForm 적용. `autoComplete`
  (email/current-password/new-password/nickname) + `noValidate` + 첫 오류 필드 포커스. OAuth·동의 fieldset 보존.
- `e2e/auth-form-a11y.e2e.ts`: 잘못된 이메일 → 필드 오류 + aria-invalid / label 클릭 포커스 / 비밀번호 8자 검증(3건).

**주의(복구)**: 작업 시작 시 stale `agent/claude-idle`(origin/main −134)에서 편집을 시작 → 발견 후 새 파일
백업·되돌리고 `origin/main` 기준 fresh 브랜치로 재적용. 브랜치 base도 stale(#150)였어서 `git fetch` 후 #151 위로 rebase.

**검증**: tsc + lint(clean) + build + vitest 6 + a11y E2E 3 + 인증 회귀(signup-consents/oauth-account-match 3) 통과.

## 2026-06-10 (claude) — App Router 에러 바운더리 + not-found + 로딩 상태

**작업**: Next.js App Router 전역 품질 방어선 — 에러 바운더리·404·로딩이 전무하던 갭 보강.

- `lib/errorMessage.ts`: `friendlyErrorText(unknown)`(ApiError status별 안내 401/403/404/5xx) +
  `errorDigest`(production digest 추출). 순수·테스트(6건).
- `components/feedback/FullPageMessage.tsx`: 빈/오류/404 공통 표현(아이콘·제목·설명·액션·ref). 훅 없음 → 서버·클라 공용.
- `components/feedback/RouteError.tsx`: segment error boundary 공통 클라 뷰(다시 시도/홈으로).
- `components/feedback/PageLoading.tsx`: 전체 화면 로딩(`role=status`).
- `app/error.tsx` + `app/(app)/error.tsx`: RouteError 얇은 래퍼.
- `app/global-error.tsx`: root layout 붕괴 대비 최후 방어선 — 자체 `<html>/<body>` + 인라인 스타일(CSS 미로드 가정).
- `app/not-found.tsx`: 404 페이지(홈/내 여행 링크).
- `app/loading.tsx` + `app/(app)/loading.tsx`: 라우트 전환 로딩.
- `e2e/not-found.e2e.ts`: 미지 경로 → 404 status + not-found 페이지 + 홈 링크 이동(2건).

**검증**: tsc + lint(clean) + build(`/_not-found` 등) + vitest 6 + not-found E2E 2 + 기존 회귀(trip-detail/map-explore/user-shells 4) 통과.

## 2026-06-10 (claude) — 공유 링크 ↔ 공유뷰 연결

**작업**: 생성된 공유 링크가 실제 `/shared/{id}/{token}` 라우트를 가리키게 연결.

- `lib/shareUrl.ts`: `buildShareUrl(origin, tripId, token)` → 프론트 공유 뷰 URL. 순수·테스트.
- `TripShareLinks`: 서버 `url` 대신 구성 URL 표시 + "열기" 링크(`/shared/{id}/{token}`, new tab).
- `SharedTripView`: 에러 메시지 친절화("만료/유효하지 않음") + "Pinvi 홈으로" 링크.
- `e2e/trip-collab.e2e.ts`: 공유 배너가 `/shared/{tripId}/{token}` 포함 + "열기" href 검증.
- `tests/shareUrl.test.ts` 1건.

**검증**: 로컬 chromium 전 스위트 `32 passed`(CI env port 9021) + tsc + lint + build + vitest.

## 2026-06-10 (claude) — 공유 trip 읽기전용 뷰 라우트 + E2E

**작업**: 토큰 공유 링크용 **공개 읽기전용** 여행 뷰.

- `app/shared/[tripId]/[token]/page.tsx`: route group 밖(인증 불필요) 공개 라우트.
- `components/trips/SharedTripView.tsx`: `tripApi.getShared(id, token)`(TripSharedView) → 헤더
  (제목/일정/지역 + "공유된 여행") + 일자 탭 + 지도(TripMapView) + POI 목록(TripPoiList 읽기전용,
  편집/D&D 없음). 지도↔목록 선택 동기.
- `e2e/shared-trip.e2e.ts`: 로그인 없이 `/shared/{id}/{token}` → 제목·POI 표시 + 편집 버튼 부재 검증.

**검증**: 로컬 chromium 전 스위트 `32 passed`(CI env port 9021) + tsc + lint + build(`/shared` 라우트).

## 2026-06-10 (claude) — trip 메타 편집 다이얼로그 + E2E

**작업**: trip 제목/지역/일정/상태/공개범위 편집.

- `lib/tripEdit.ts`: `buildTripUpdate`(폼→`TripUpdate`, trim/null) + 상태·공개 라벨. 순수·테스트.
- `components/trips/TripEditDialog.tsx`: 제목/지역/시작·종료일/상태(5)/공개(3) 폼 + Escape 닫기.
- `TripDetail`: 헤더 "편집" 버튼 → 다이얼로그 → `tripApi.update(version)`(If-Match) → reload.
- `e2e/trip-edit.e2e.ts`: 제목 변경 → 헤더 반영(stateful PATCH).
- `tests/tripEdit.test.ts` 2건.

**검증**: 로컬 chromium 전 스위트 `31 passed`(CI env port 9021) + tsc + lint + vitest.

## 2026-06-10 (claude) — trip 복사/삭제 액션 + E2E

**작업**: trip `[tripId]` 헤더에 복사·삭제 액션.

- `components/trips/TripActions.tsx`: 복사(`tripApi.copy` → 새 여행으로 `router.push`) + 삭제
  (2-step 확인 → `tripApi.delete` → `/trips` 이동). 에러 `role=alert`.
- `TripDetail` 헤더 상태 배지 아래 배치.
- `e2e/trip-actions.e2e.ts`: 복사 → `/trips/{newId}` 이동 / 삭제 확인 → `/trips` 이동 검증.

**검증**: 로컬 chromium 전 스위트 `30 passed`(CI env port 9021) + tsc + lint.

## 2026-06-10 (claude) — 장소 제안 딥링크(`/map?suggest=`) + E2E

**작업**: 지도 우클릭 없이도 장소 제안 다이얼로그를 열 수 있는 딥링크 + 제안 흐름 E2E.

- `lib/suggestParam.ts`: `parseSuggestParam("lon,lat")` → CoordSchema 검증(한국 범위) coord|null. 순수·테스트.
- `FeatureMapView`: `initialSuggestCoord` prop — requestCoord 초기값으로 다이얼로그 사전 오픈.
- `app/(app)/map/page.tsx`: async + `searchParams.suggest` 파싱 → FeatureMapView 전달(라우트는 dynamic).
- `e2e/feature-request.e2e.ts`: `/map?suggest=126.978,37.566` → 다이얼로그 좌표 표시 → 이름 입력 →
  제출(`features/requests` mock) → "제안이 접수됐습니다". (VWorld 키 없이 검증 가능.)
- `tests/suggestParam.test.ts` 3건.

**검증**: 로컬 chromium 전 스위트 `28 passed` + tsc + lint + vitest.

## 2026-06-10 (claude) — E2E 추가: 최적화/공유/위치동의

**작업**: trip 협업·지도 흐름 E2E 3종(mock).

- `e2e/trip-collab.e2e.ts`: 공유 링크 생성(`share-tokens` POST → `new-share-url` 배너 URL) +
  동선 최적화 미리보기→적용(`days/{n}/optimize` persist false/true → "최단 경로 추정 거리"/1.8km
  표시 후 패널 닫힘).
- `e2e/map-consent.e2e.ts`: 내 위치 버튼 → 미동의 시 동의 다이얼로그 → 동의(`users/consents`
  PUT) → 닫힘. `test.use` geolocation 권한/좌표 주입.

**검증**: 로컬 chromium 전 스위트 `27 passed`(CI env port 9021) + tsc + lint.

## 2026-06-10 (claude) — E2E mutation 흐름 3종 추가

**작업**: trip mutation 흐름 Playwright E2E(mock) 추가 — 이제 CI에서 실제 실행됨.

- `e2e/trip-mutations.e2e.ts`:
  - 동반자 초대 → `members` POST mock + stateful TripView → `companion-list` 에 이메일 표시.
  - POI 삭제 → `pois/{id}` DELETE(204) + stateful TripView → "등록된 장소가 없습니다" 안내.
  - POI 마커 편집기 열기 → 저장(`pois/{id}` PATCH) → 편집기 닫힘.

**검증**: 로컬 chromium 전 스위트 `24 passed`(CI env port 9021) + tsc + lint.

## 2026-06-10 (claude) — E2E web CI 워크플로 (Playwright 실행 게이트)

**작업**: 작성만 해두고 CI에서 안 돌던 Playwright e2e를 실제 실행 게이트로.

- `playwright.config.ts`: `webServer`(`npm run build && npm run start`, :9022, CI에선 새 서버)
  추가 — 모든 e2e가 `page.route` API mock 이라 백엔드 불필요.
- `.github/workflows/web.yml`: `e2e` job 추가 — `playwright install --with-deps chromium` +
  `playwright test`(webServer가 앱 기동). 실패 시 traces artifact 업로드.
- **로컬 chromium 설치 후 전 스위트 실행 검증** — `trip-attachment` 의 `heading '첨부'` 가
  trip 제목("첨부 테스트 여행")과 strict-mode 충돌 → `exact: true` 로 수정. **21/21 통과**.

**검증**: 로컬 `npx playwright test` 21 passed + tsc. CI에선 본 PR의 web `e2e` job이 실증.

## 2026-06-10 (claude) — 프론트 접근성 개선(모달 Escape + 에러 role=alert)

**작업**: 이번 세션 추가 컴포넌트 a11y 점검·개선.

- `lib/useEscapeKey.ts`: Escape 키로 닫기 hook. `LocationConsentDialog`/`FeatureRequestDialog`/
  `NoticePlanCopyDialog` 3개 모달에 적용(키보드 사용자 모달 탈출).
- 에러 메시지 `<p>` 13곳에 `role="alert"` 추가 — 스크린리더가 비동기 에러를 즉시 안내
  (map/trips 컴포넌트 + settings/consents + notice-plans).
- `e2e/notice-copy.e2e.ts`: 다이얼로그 Escape 닫힘 → 재오픈 → 복사 시퀀스 검증 추가.

**검증**: web build / `tsc` / `next lint` / vitest / playwright --list(21) 전부 통과.

## 2026-06-10 (claude) — E2E 추가: 지도/추천복사/첨부업로드

**작업**: PR-C 핵심 흐름 Playwright E2E(mock) 3종.

- `e2e/map-explore.e2e.ts`: `/map` 탐색 셸 — 검색/내 위치 컨트롤 + 지도 fallback|canvas 렌더
  (in-bounds mock, VWorld 키 유무 무관).
- `e2e/notice-copy.e2e.ts`: 추천 여행 카드 → copy 다이얼로그 → `notice-plans/{id}/copy` mock →
  "새 여행을 만들었습니다." + "여행 열기" 링크(`/trips/{id}`) 검증.
- `e2e/trip-attachment.e2e.ts`: TripView+`/storage/upload-urls`+presigned PUT(127.0.0.1:9555)+
  attachments(POST/GET 메서드 분기) mock → `setInputFiles` 업로드 → 목록에 `photo.jpg` 표시.
- `TripAttachments` 파일 input 에 `data-testid="attachment-input"`(E2E 타깃).

**검증**: `tsc`(e2e 포함) + `playwright test --list`(21 tests) + `next lint` + vitest + build. 실행은
브라우저/서버 인프라 별도(CI 미포함).

## 2026-06-10 (claude) — PR-D 착수: trip 상세 E2E + maplibre-vworld v0.1.3 동기화 + tasks.md 정리

**작업**: Sprint 4 v0.1.0 마무리 1차.

- **E2E**: `e2e/trip-detail.e2e.ts` — `GET /trips/{id}`(TripView)·`/auth/me`·comments·attachments 를
  `page.route` mock → 헤더/일자탭/POI 목록/동반자/공유/첨부/댓글 섹션 렌더 검증. `tsc`(e2e 포함) +
  `playwright test --list`(18 tests)로 확인. 실행은 브라우저/서버 환경 별도(CI 미포함).
- **maplibre-vworld 핀 최신화**: `f1dd74b9`(v0.1.2 코드) → **v0.1.3 tag `2a13ce02`**. v0.1.3 은
  src/dist 무변경 docs 릴리스(CHANGELOG 확인)라 코드 영향 없음. package.json + lock + build 확인.
- **docs/tasks.md**: 이번 세션(T-105 #120~#123, RustFS presign #125, PR-C 프론트 #126~#139,
  maplibre v0.1.3) 반영 — T-060 진행 노트 + 신규 절 2개 + 머지 히스토리 행.

**검증**: web build / `tsc` / `next lint` / vitest / playwright --list 전부 통과.

**남은 v0.1.0**: kor-travel-map client 실주입(라이브러리 ready 시) + E2E 실행 게이트 + tag.

## 2026-06-10 (claude) — POI 상세 편집(시간/예산/메모/URL)

**작업**: PoiEditor를 색/아이콘 → 도착·출발/예산·실제/메모/링크까지 풀 편집으로 확장.

- `lib/poiDetail.ts`: `parseAmount`(음수/비숫자/빈값→null) + `datetimeLocalToIso`/
  `isoToDatetimeLocal` + `buildPoiDetailPatch`(폼→`PoiUpdate`). 순수·테스트(parse/build).
- `PoiEditor`: props `poi`+`onSave(patch)` 로 변경, 16색+아이콘+도착/출발(datetime-local)+
  예산/실제(number)+메모+URL.
- `TripPoiList`: `onEditMarker`→`onEditPoi(poi, patch)`. `TripDetail`: `handleEditPoi`로
  `poiApi.update(version)` patch 전송(마커 우클릭/연필 동일).
- `tests/poiDetail.test.ts` 3건.

**검증**: web build(`/trips/[tripId]` 14.1kB) / `tsc` / `next lint` / vitest 44 passed.

## 2026-06-10 (claude) — 일자 동선 최적화 UI

**작업**: 선택 일자 동선 최적화(nearest_neighbor) 미리보기 → 적용.

- `lib/distance.ts`: `formatDistanceMeters`(m/km/null). 순수·테스트.
- `components/trips/TripDayOptimize.tsx`: "동선 최적화" → `optimizeDay(persist=false)` 미리보기
  (추정 거리/변경 수/warnings) → "적용"(`persist=true`) → reload. POI<2 면 숨김.
- `TripDetail` 사이드 패널(선택 일자)에 통합.
- `tests/distance.test.ts` 1건.

**검증**: web build(`/trips/[tripId]` 13.6kB) / `tsc` / `next lint` / vitest 41 passed.

## 2026-06-10 (claude) — 동반자 초대/관리 UI

**작업**: trip `[tripId]` 동반자 초대(이메일+역할)/목록/제거.

- `lib/companion.ts`: `companionDisplayName`(nickname>email>fallback) + `companionJoined` +
  `ROLE_LABEL`. 순수·테스트.
- `components/trips/TripCompanions.tsx`: 이메일+역할(편집/보기/공동소유) → `inviteMember`,
  목록(이름/역할/참여여부) + `removeMember`. `view.companions` + reload.
- `TripDetail` 일자 탭 아래 동반자 섹션.
- `tests/companion.test.ts` 2건.

**검증**: web build(`/trips/[tripId]` 13kB) / `tsc` / `next lint` / vitest 40 passed.

## 2026-06-10 (claude) — trip 댓글(comment) UI

**작업**: trip `[tripId]` 댓글 목록/작성/삭제.

- `lib/comments.ts`: `canDeleteComment`(본인 댓글만 삭제 버튼). 순수·테스트.
- `components/trips/TripComments.tsx`: `listComments` 로드 + `authApi.me` 로 본인 식별,
  textarea 작성(`createComment` target_type=trip) + 본인 댓글 삭제(`deleteComment`).
- `TripDetail` 하단에 댓글 섹션.
- `tests/comments.test.ts` 1건.

**검증**: web build(`/trips/[tripId]` 12.5kB) / `tsc` / `next lint` / vitest 38 passed.

## 2026-06-10 (claude) — feature 제안 폼 (새 장소/이벤트)

**작업**: 지도 우클릭 → 새 장소/이벤트 제안 다이얼로그(`featureApi.request`, `type=new_place`).

- `lib/featureRequest.ts`: `parseCategories`(쉼표·trim·중복·max10) + `buildNewPlaceRequest`
  (kind/title/coord/categories/note → FeatureRequestCreate). 순수·테스트.
- `components/map/FeatureRequestDialog.tsx`: 종류(장소/이벤트)+이름+카테고리+메모, 좌표 표시
  → `featureApi.request` → 접수 안내(관리자 검토).
- `FeatureMapView`: 우클릭 메뉴에 "이 위치 장소 제안" 추가 → 클릭 좌표 prefill 다이얼로그.
- `tests/featureRequest.test.ts` 3건.

**검증**: web build(`/map` 8.1kB) / `tsc` / `next lint` / vitest 37 passed.

## 2026-06-10 (claude) — 첨부 업로드 UI (presigned PUT)

**작업**: trip 첨부 2-phase 업로드 + 목록/삭제/다운로드.

- **api-client**: `storageApi.createUploadUrl`(`POST /storage/upload-urls`) 신규 endpoint +
  `tripApi.attachmentDownloadUrl`(`GET .../download-url`) 추가.
- `lib/upload.ts`: `roleFromContentType`/`buildAttachmentCreate`(순수·테스트) + `putToPresigned`
  (브라우저→RustFS PUT).
- `components/trips/TripAttachments.tsx`: 파일 선택 → upload-url 발급 → RustFS PUT →
  `createAttachment` 등록 → 목록(이름/타입/크기) + 다운로드(presigned GET 새 탭) + 삭제.
- `TripDetail` 하단에 첨부/공유 2열 섹션.
- `tests/upload.test.ts` 3건.

**검증**: web build(`/trips/[tripId]` 11.9kB) / workspace `tsc` / `next lint` / vitest 34 passed.
실 PUT/다운로드는 RustFS 컨테이너 + CORS 필요(런타임).

## 2026-06-10 (claude) — trip 공유 링크 관리 UI

**작업**: trip `[tripId]` 상세에 공유 링크 생성/복사/철회.

- `lib/shareLink.ts`: `shareLinkStatus`(revoked/expired/active) + 권한/상태 라벨. 순수·테스트.
- `components/trips/TripShareLinks.tsx`: 권한(보기/댓글/편집)+만료일 선택 → `createShareToken`
  → 생성 URL 1회 표시(복사). 기존 링크 목록(상태/만료) + active 링크 철회(`revokeShareToken`).
- `TripDetail`: 하단에 공유 섹션(view.share_links + reload). 토큰/URL 은 응답에만 있고
  TripView 엔 없으므로 생성 시 1회 노출.
- `tests/shareLink.test.ts` 3건.

**검증**: web build(`/trips/[tripId]` 10.7kB) / `tsc` / `next lint` / vitest 31 passed.

## 2026-06-10 (claude) — notice-plan copy 다이얼로그

**작업**: 추천 여행(notice-plan)을 trip 으로 가져오는 다이얼로그(기존 1-click 복사 대체).

- `lib/noticePlanCopy.ts`: `buildCopyRequest`(새 여행=trip_title+날짜 / 기존=target_trip_id,
  poi_ids=[] 전체) + `canCopy`. 순수·테스트.
- `components/notice-plans/NoticePlanCopyDialog.tsx`: 새 여행/기존 여행 선택, 새 여행은 제목·
  날짜 편집, 기존은 `tripApi.list` 선택 → `noticePlanApi.copy` → 결과(장소 N곳) + "여행 열기"
  링크(`/trips/{id}`).
- `NoticePlanShelf`: 카드 버튼 → 다이얼로그 오픈(이전 즉시 복사 제거).
- `tests/noticePlanCopy.test.ts` 4건.

**검증**: web build(`/notice-plans` 4.41kB) / `tsc` / `next lint` / vitest 28 passed.

## 2026-06-10 (claude) — Sprint 4 PR-C 잔여: 마커 우클릭 편집 + 동의 철회 UI

**작업**: PR-C 잔여 UI 2종.

- **마커 우클릭 편집**: `MakiMarker.onContextMenu`(라이브러리 `Marker` 상속) → trip 지도 마커
  우클릭 시 해당 POI 선택 + 편집기 오픈. `TripPoiList` 편집 상태를 외부 제어 가능하게 변경
  (`editingPoiId`/`onEditToggle`, 미지정 시 내부 상태 유지) → `TripDetail` 이 마커 우클릭과
  목록 연필을 동일 편집 상태로 묶음.
- **동의 철회 UI**: `app/(app)/settings/consents` 신규 — `getConsents` 현황 + 선택 항목
  (`location_collection`/`demographic_use`/`marketing`) `withdrawConsent` 철회(필수 약관은 제외).

**검증**: web build(`/settings/consents` 신규, `/trips/[tripId]` 9.55kB) / `tsc` / `next lint` /
vitest 24 passed.

## 2026-06-10 (claude) — Sprint 4 PR-C(5): 위치 동의 흐름 + day 관리

**작업**: LBS/PIPA 위치 동의 게이트 + trip day CRUD UI.

- **api-client**: `userApi` 에 `getConsents`/`putConsents`/`withdrawConsent`(`/users/consents`) 추가.
- **위치 동의** (`docs/compliance/lbs-act.md` §2):
  - `lib/locationConsent.ts`: `hasLocationConsent`(lbs_tos+location_collection 유효 확인) +
    `locationConsentItems`(v1.0). 순수·테스트.
  - `components/map/LocationConsentDialog.tsx`: 동의 모달.
  - `FeatureMapView` "내 위치" 버튼 → 동의 확인(`getConsents`) → 미동의 시 다이얼로그 → 동의
    (`putConsents`) 후 geolocation. 철회 케이스도 재동의로 처리.
- **day 관리**: `components/trips/TripDayControls.tsx`(일자 추가/이름수정/삭제) → `TripDetail` 에
  `tripApi.createDay`/`updateDay`/`deleteDay` 배선(mutation 후 재조회).
- `tests/locationConsent.test.ts` 4건.

**검증**: web build(`/map` 7.11kB, `/trips/[tripId]` 9.45kB) / workspace `tsc`/`next lint` /
vitest 24 passed. 실 위치/지오로케이션 E2E(브라우저)는 별도.

**남은 PR-C**: 마커 우클릭 직접 편집, 설정에서 동의 철회 UI(현재는 가입/위치 게이트만).

## 2026-06-10 (claude) — Sprint 4 PR-C(4): POI 추가/재정렬/편집

**작업**: trip `[tripId]` 지도/패널에서 POI 추가·재정렬·마커 편집·삭제. 백엔드 `poiApi` 기존 활용
(변경 없음).

- `lib/poiRank.ts`: `sort_order`(COLLATE "C") 키 생성 — `evenRanks`(균등 base36 고정폭)/`appendRank`
  (suffix)/`arrayMove`/`reorderMoves`(변경분만 move). 순수·테스트.
- `components/trips/PoiEditor.tsx`: 16색 스와치 + maki 아이콘 입력 → `custom_marker_color`/
  `custom_marker_icon`.
- `TripPoiList`: HTML5 D&D 재정렬(`onReorder`) + 편집 토글(PoiEditor) + 삭제. `editable` gate.
- `TripDetail`: 추가(MapSearchBox 결과 → `poiApi.create`, snapshot 에 coord 포함) / 재정렬
  (`poiApi.reorder`) / 편집(`poiApi.update` + If-Match version, optimistic lock) / 삭제. 모든
  mutation 후 `tripApi.get` 재조회, 실패 시 에러 표시 + 재조회.
- `tests/poiRank.test.ts` 5건.

**검증**: web build(`/trips/[tripId]` 9.04kB) / `tsc --noEmit` / `next lint` / vitest 20 passed.
실 D&D·편집 E2E(브라우저)는 별도. 권한 gate(viewer 숨김)는 TripView 에 role 노출 시 후속.

**남은 PR-C**: 위치 동의 흐름(LBS/PIPA), 마커 우클릭 직접 편집, day 추가/관리 UI.

## 2026-06-10 (claude) — Sprint 4 PR-C(3): 지도 검색 + 내 위치 + 우클릭 메뉴

**작업**: 탐색 지도(`/map`)에 인터랙션 3종 추가. 라이브러리 실제 API surface(검증) 기준.

- `components/map/MapSearchBox.tsx`: `/features/search` 검색 박스 — 결과 클릭 시 해당 feature 로
  flyTo + 선택(상세/날씨 팝업).
- `FeatureMapView`: ① 검색 overlay(좌상단) ② 내 위치 버튼(우하단, `navigator.geolocation` →
  `UserLocationMarker` + flyTo, 서버 좌표 전송 없음 — LBS 단순화) ③ 우클릭 `MapContextMenu`
  (`onContextMenu` → "여기서 주변 보기" flyTo / "좌표 복사"). 기존 in-bounds 로딩·클러스터·팝업 유지.
- `vworldPrimitives.tsx`: `UserLocationMarker` / `MapContextMenu` 추가. FeatureMapView 를 공통
  primitives 로 이관(로컬 dynamic 블록·shim 중복 제거).

**검증**: web build(`/map` 3.73kB) / `tsc --noEmit` / `next lint` / vitest 15 passed. 실 지도 인터랙션
E2E(VWorld 키+브라우저)는 별도.

**남은 PR-C**: POI 추가/재정렬(D&D)·편집, 마커 우클릭 색/아이콘, 위치 동의 흐름(LBS/PIPA).

## 2026-06-10 (claude) — Sprint 4 PR-C(2): trip 대시보드 링크 + [tripId] 메인 지도

**작업**: 사용자 여행을 지도에 — `/trips/[tripId]` 메인 지도 + POI 사이드패널(양방향 선택).

- `lib/tripMapPoints.ts`: `TripView` POI(opaque `feature.coord`)를 `CoordSchema` 런타임 검증으로
  지도 포인트로 변환(`extractCoord`/`tripPoiToMapPoint`/`tripDaysToMapPoints`/`pointsBounds`).
  좌표 없거나 한국 범위 밖이면 제외. marker_color → 팔레트 hex.
- `components/map/vworldPrimitives.tsx`: maplibre-vworld 동적 import + dev shim 공통 모듈
  (VWorldMap/ClusterLayer/MakiMarker/Popup/skeleton/fallback) — TripMapView 가 사용.
- `components/trips/TripMapView.tsx`: trip POI 지도 — 로드 시 POI 경계 fitBounds, 마커 클릭 →
  선택, 외부 선택 시 flyTo, broken POI 표시.
- `components/trips/TripPoiList.tsx`: 선택 일자의 POI 목록(순번 색 dot + 도착시각 + 예산 + 메모 +
  broken 배지). 클릭 → 선택(지도와 양방향 동기).
- `components/trips/TripDetail.tsx`: `tripApi.get`(TripView) → 헤더(제목/일정/지역/동반/끊긴
  링크 수) + 일자 탭 + 지도/목록 양방향. raw apiClient 패턴.
- `app/(app)/trips/[tripId]/page.tsx` 라우트 + `TripDashboard` 카드 → `/trips/{id}` 링크.
- `tests/tripMapPoints.test.ts` 6건.

**검증**: web build(`/trips/[tripId]` 6.36kB) / `tsc --noEmit` / `next lint` / vitest 15 passed.
실 지도 렌더 E2E(VWorld 키+브라우저)는 별도.

**남은 PR-C**: POI 추가/재정렬(D&D)·편집, 우클릭 메뉴(4+3), 내 위치+동의 흐름, search overlay.

## 2026-06-10 (claude) — Sprint 4 PR-C(1): 지도 실 feature 로딩 슬라이스

**작업**: shell-only 였던 지도에 실제 `/features/in-bounds` 데이터 로딩 + 16색 팔레트를 입힘.
PR-C 전체 DoD 중 "viewport 기반 feature 로딩 + 클러스터 렌더 + 팔레트" 핵심 슬라이스.

- `apps/web/lib/markerPalette.ts`: 16색 팔레트(P-01~P-16 → hex/labelColor) + `paletteHex`/
  `paletteLabelColor` + 카테고리/kind → maki·색 fallback 매핑(`docs/design/marker-palette.md`).
- `apps/web/lib/featureBounds.ts`: viewport → `lng_min,lat_min,lng_max,lat_max` bbox(한국 범위
  clamp, 소수 5자리) + `clampZoom`(5~19). 순수 함수.
- `apps/web/components/map/FeatureMapView.tsx`: 기존 shell 의 maplibre-vworld 배선을 그대로
  쓰되 load/moveend/zoomend(250ms debounce)에 `featureApi.inBounds` 호출 → 서버 features =
  MakiMarker(팔레트 색·maki 아이콘) / 서버 clusters = 숫자 마커(클릭 시 flyTo zoom-in). 마커
  클릭 → `get`+`weather` 동시 로드 → Popup(제목/카테고리/주소/현재 기온). stale 응답 가드 +
  raw apiClient 패턴(기존 TripDashboard 와 동일).
- `apps/web/app/(app)/map/page.tsx`: "탐색 지도" 라우트. 기존 `/trips/map-shell`(shell)은 유지.
- `apps/web/tests/{markerPalette,featureBounds}.test.ts` + `vitest.config.ts`(e2e 제외, `@` alias).

**검증**: web build / `tsc --noEmit` / `next lint` / vitest 9 passed (workspace 전체 lint+typecheck
포함). 실 지도 렌더(VWorld 키 + 브라우저) E2E 는 별도.

**남은 PR-C(후속 슬라이스)**: POI D&D + 양방향 패널, trip 대시보드/[tripId] 메인 맵, 우클릭 메뉴
4+3종, 내 위치 버튼+동의 흐름, search overlay, CI web 워크플로 e2e 게이트.

## 2026-06-10 (claude) — RustFS presigned 실서명 활성화 (PUT/GET)

**작업**: 그간 placeholder(`X-Amz-Signature=PLACEHOLDER`)였던 presigned URL 을 boto3 실서명으로 전환.

- `rustfs_storage.py`: `make_upload_url`(put_object) / `make_download_url`(get_object) 가
  boto3 `generate_presigned_url`(SigV4 query auth) 사용. 서명 client 는 **public endpoint**
  - path-style addressing(RustFS/MinIO 필수), 설정 조합별 `lru_cache`. 서명은 순수 로컬 연산이라
    async 핸들러 동기 호출에도 블로킹 없음.
- 업로드 헤더에서 불필요한 `x-amz-content-sha256` 제거(query 서명 body=UNSIGNED-PAYLOAD).
  `ContentType` 을 서명에 포함 → 클라이언트는 `Content-Type` 헤더 필수.
- `pyproject.toml`: mypy override `boto3.*` → `["boto3.*", "botocore.*"]`.
- 단위 테스트 2건(upload/download 실서명 검증 — AWS4-HMAC-SHA256 / X-Amz-Signature /
  path-style / placeholder 부재). RustFS 없이 로컬 서명만으로 검증.
- `docs/api/storage.md` §4.1 헤더/서명 노트 갱신.

**검증**(WSL ext4): unit 118 passed, integration 139 passed, mypy --strict 통과, ruff+format clean.

**참고**: admin 객체 list/delete(#122)는 이미 실 boto3. 이로써 RustFS S3 경로(presign+admin)
전부 실서명/실호출. 실제 업로드/다운로드 E2E 는 RustFS 컨테이너 기동 후 별도 확인.

## 2026-06-10 (codex) — Claude PR 사후 리뷰 + T-190~T-194 후속

**작업**: 2026-06-08 00:00 KST 이후 Claude `agent/claude-*` PR 23건(#84/#88/#95/#97/#98/
#102~#106/#109/#110/#113~#123)을 closed 포함 재검토하고, PR별 Codex 사후 리뷰 코멘트를 게시.
취합 문서: `docs/reviews/2026-06-10-claude-pr-review.md`.

- #116 후속(T-190): `get_current_user_id()`가 인증된 user id를 `request.state.user_id`에 저장.
  `RequestIdMiddleware`는 생성/수신 request id를 `request.state.request_id`와 ASGI extensions에
  보존. `LocationAuditMiddleware`는 spoof 가능한 `X-User-Id`를 더 이상 신뢰하지 않고 state 값만
  사용. `/features/requests`는 검증된 body 좌표를 `request.state.location_audit_coord`로 넘겨
  outbox 좌표를 보존.
- #120/#121/#123 후속(T-191~T-192): 첨부 metadata 등록 시 `bucket == PINVI_RUSTFS_BUCKET` +
  `user-uploads/{purpose}/{user_id}/` prefix 검증을 공통 `rustfs_storage.validate_attachment_storage_ref`
  로 강제. trip/POI/admin curated 모두 위반 시 `422 INVALID_ATTACHMENT_STORAGE_REF`.
- #123 후속(T-193): `/storage/upload-urls`에서 `curated_plan_attachment` /
  `curated_poi_attachment` purpose는 admin role만 발급. 비권한은 기존 admin 규약처럼 404.
- #119 후속(T-194): `/features/nearby` query를 `lon`/`lat`로 정렬하고 legacy `lng` 요청은 422.
- 문서: `docs/api/storage.md` 서버 검증 규칙, `docs/api/features.md` nearby 예시, `docs/tasks.md`,
  `docs/resume.md` 갱신.

**검증**: 후속 PR 검증 명령 결과를 PR 본문에 기록.

## 2026-06-10 (claude) — T-105 #1·#2: Admin 큐레이션(plan/POI) 첨부 (§5.3/5.4)

**작업**: `/admin/notice-plans/*` 큐레이션 첨부 CRUD — T-105 첨부 도메인 잔여 마지막 2건.

- `services/admin_curated_attachment.py` 신규 — `ensure_plan`/`ensure_poi`(존재·소속 검증,
  soft-delete 제외) + `list/create/get/delete_curated_attachment`. mutate 는 commit 안 하고
  flush 만(라우터가 audit 와 같은 트랜잭션에 묶어 commit). 개수 상한은 trip 첨부와 동일 설정
  (`pinvi_max_attachments_per_target`) 공유.
- `api/v1/admin/notice_plans.py` 신규 — §5.3 plan 첨부(GET/POST/DELETE) + §5.4 POI 첨부
  (GET/POST/DELETE). `require_role("admin")`→비admin 404. plan/POI 없으면 404 `NOT_FOUND`,
  개수 초과 409. POST/DELETE 는 admin*audit chain 기록(`curated_plan.attachment*_`/`curated*poi.attachment*_`). DELETE 는 soft delete 만 — RustFS object 보존(§5.6, notice→trip
  copy 시 `storage_key` 공유).
- 응답은 `AttachmentResponse`(curated*\* + notice*\* alias 항상 동기). 입력 `AttachmentCreate`
  (storage_key 위생 검증 재사용).
- 테스트 4건(plan CRUD / POI CRUD / unknown-plan 404 / 비admin 404).

**검증**(WSL ext4): integration 133 passed, unit 116 passed, mypy --strict 통과, ruff+format clean.

**완료**: T-105 첨부 도메인 4건(#1·#2 admin curated, #3 rustfs+boto3, #4 download URL) 전부 머지.

## 2026-06-10 (claude) — T-105 #3: /admin/rustfs/\* 객체 관리 (boto3)

**작업**: RustFS(S3) Admin 객체 관리 — 실 ListObjectsV2/DeleteObject. boto3 의존성 추가.

- `boto3>=1.35` 의존성 + mypy `boto3.*` ignore_missing_imports override.
- `services/rustfs_admin.py`: boto3 동기 client를 `asyncio.to_thread`로 감싼 `list_objects`/
  `delete_object`(endpoint/keys는 settings).
- `api/v1/admin/rustfs.py`: `GET /admin/rustfs/objects`(prefix/limit/cursor) +
  `DELETE /admin/rustfs/objects`(key+reason+force). DB 참조(`CuratedPlanAttachment.storage_key`)
  있으면 `force` 없이 `409 OBJECT_REFERENCED`. 삭제는 admin_audit chain 기록. require_role(admin)→404.
- 스키마 `RustfsObject`/`RustfsObjectList`. 테스트(S3 monkeypatch: list/참조-409/force-204/비admin-404).
- **harness fix** `core/deps.py`: `get_db` 가 `db_session.async_session_factory` 를 **모듈 속성으로
  동적 참조**하도록 변경(기존 `from ... import async_session_factory` 이름 바인딩 제거). 통합 테스트가
  엔진을 함수 스코프로 monkeypatch 하는데, 테스트 모듈이 app 을 **top-level import** 하면(본 rustfs
  테스트) collection 시점에 deps 가 패치 이전 기본(localhost) 팩토리를 잡아 전 스위트가
  `relation "app.users" does not exist` 로 무너지던 잠재 버그를 제거.

**참고**: presigned upload/download은 여전히 placeholder(실서명은 RustFS 활성화 시 별도). 본 PR은
admin 객체 조회/삭제만 실 S3.

## 2026-06-10 (claude) — T-105 #4: 첨부 presigned download URL

**작업**: private 첨부 본문 접근용 presigned GET URL. 권한은 attachment-scoped(trip 읽기 권한 →
동반자 포함)로, 단순 storage-key 노출보다 안전.

- `rustfs_storage.make_download_url`(placeholder presigned GET, upload과 동일 패턴, public_url 동반)
  - `DownloadUrlResponse` 스키마 + Zod.
- `trip.get_attachment`(스코프 단건 조회) 서비스.
- `GET /trips/{id}/attachments/{aid}/download-url` + `GET /trips/{id}/pois/{pid}/attachments/{aid}/download-url`
  (읽기 권한, 없는 첨부 404). 라우트 suffix가 distinct라 list/PATCH/DELETE와 충돌 없음.
- 테스트: download-url 200(method GET·storage_key 포함) + 404.

## 2026-06-10 (claude) — T-105 첨부 하드닝(개수 제한 + 재정렬)

**작업**: trip/POI 첨부(이미 T-132로 CRUD 완료)에 남용 방지 + 재정렬을 추가.

- **개수 상한**: 대상(trip 또는 POI)당 첨부 `pinvi_max_attachments_per_target`(기본 30) 초과 시
  `create_attachment`가 `TripAttachmentLimitError` → `409 ATTACHMENT_LIMIT_EXCEEDED`(`_count_attachments`).
- **재정렬/설명 수정**: `update_attachment` 서비스 + `AttachmentUpdate` 스키마(sort_order/description,
  최소 1필드) + `PATCH /trips/{id}/attachments/{aid}` · `PATCH /trips/{id}/pois/{pid}/attachments/{aid}`
  (편집 권한 gate). 목록은 sort_order asc → created_at asc.
- config `pinvi_max_attachments_per_target`, docs/api/storage.md §5 하드닝 노트, 테스트(한도 409 +
  재정렬 후 목록 순서).

**경계**: Admin curated-plan/POI 첨부(§5.3/5.4)는 admin curated-plan 도메인 미구축이라 별도 작업으로 유지.

## 2026-06-09 (claude) — T-182: 좌표 필드명 `lon`/`lat` 정렬 (DEC-07/ADR-048 B)

**작업**: Pinvi 정본 좌표 필드를 kor_travel_map 정렬로 `longitude`/`latitude` → `lon`/`lat` 일괄 리네임
(서브에이전트 기계 sweep + 검증). DEC-07 좌표 sub-decision 확정.

**리네임(우리 Coord/API/테스트)**: `Coord`(Pydantic) + `CoordSchema`(Zod) 필드, 전 `Coord(...)`
생성자·`.lon`/`.lat` 읽기, geo query 파라미터, ws `presence.cursor` 출력, frontend
`useUserLocation`/`locationAdapter` 출력, 전 테스트, `docs/api` JSON 예시.

**keep(경계)**: 외부 kor_travel_map DTO/feature_snapshot tolerant reader(trip `_extract_coord`,
kasi snapshot, location_audit query alias에 `lon` 추가), 브라우저 Geolocation `position.coords.*`,
KASI DB 컬럼(`models/kasi.py` — 리네임은 migration 필요, out of scope).

**검증**: ruff check/format 통과, 잔여 `longitude`/`latitude`는 전부 의도된 keep(외부값·DB·tolerant).
mypy/pytest/web tsc는 CI.

## 2026-06-09 (claude) — T-189 리뷰 잔여 낮음 묶음

**작업**: #108/#316 리뷰에서 남긴 저위험 항목을 한 PR로 정리.

- 사용자 제안 `kind`를 `place`/`event`로 좁힘(#108) — notice/price/weather/route/area는 운영
  데이터라 제안 대상 아님. `FeatureSuggestionKind` 신설(create만, response는 broad 유지) + Zod 미러.
- 제안 rate-limit이 `rejected`/`duplicate`를 카운트에서 제외 → `pending`/`approved`/`added`만
  남용 신호로(거절 다수 사용자가 정당 신규 제안 못 하는 것 방지).
- 테스트: 제안 kind 거부(notice 422) + rate-limit rejected/duplicate 제외(201).

**잔여(미반영, tasks T-189)**: requester FK RESTRICT PIPA 파기 정책, #99 rise_set model_validate,
#93 money quantize(저위험 가설).

## 2026-06-09 (claude) — T-146 완성: feature TTL 캐시 (D-26)

**작업**: trip view마다 kor_travel_map를 재조회하는 단일 노드 hotspot(D-26)을 process-local TTL 캐시로 완화.

**신규/갱신**:

- `services/feature_cache.py` — `FeatureCache`(TTL + LRU maxsize, monotonic clock) + 싱글톤.
  `get_many`(hit/miss 분리) / `put_many`(만료시각·LRU evict) / `clear`.
- `trip_view_builder.build_trip_view` — feature_id를 캐시 조회 → **miss만** `features_by_ids`로
  재조회 후 캐시 적재(반복 view에서 kor_travel_map 호출 0). `pinvi_feature_cache_enabled` 가드.
- config `pinvi_feature_cache_*`(enabled/ttl 60s/max 10000).
- 테스트: 캐시 단위(hit/miss/LRU/TTL/clear) + trip_view 2-build cache-hit(2번째 build fetch 0) +
  conftest autouse `feature_cache.clear()`로 테스트 격리.

T-146 완료(D-20 outbox + D-26 캐시).

## 2026-06-09 (claude) — T-146 slice: location-audit async outbox (D-20)

**작업**: 위치 감사 적재의 요청경로 hotspot(동기 체인 해시 + chain-head 직렬화)을 async outbox로 제거.

**설계**: 요청경로 → `location_audit_outbox`에 fast append(체인 미계산). 단일 writer worker가
`drain_location_audit_outbox`로 outbox를 occurred 순서로 `location_access_log` 체인에 반영
(advisory xact lock으로 동시 drain 체인 fork 방지, 한 트랜잭션에서 flush로 chain-head 진행).

**신규/갱신**:

- migration 0017 `app.location_audit_outbox`(pending 부분 인덱스) + 모델 `LocationAuditOutbox`.
- `services/location_audit.py`: `append_location_log`(체인 primitive, occurred_at/commit 옵션) +
  `enqueue_location_audit_outbox` + `drain_location_audit_outbox` + 백그라운드 `location_audit_outbox_worker_lifespan`.
- 미들웨어: 요청경로를 enqueue로 전환(체인 로직 service로 이전, `_append_log`는 wrapper 유지 →
  기존 직접-적재 테스트 호환).
- config `pinvi_location_audit_outbox_*`(enabled/interval/batch), main.py lifespan 합성.
- 테스트: enqueue→pending 확인→drain→체인 3건/processed + idempotent.

**잔여(T-146/D-26)**: trip view feature 캐시(kor_travel_map batch+join N+1 제거).

## 2026-06-09 (claude) — T-129 완성: `/regions/covering-point` + 통합 `GET /search`

**작업**: T-129 잔여를 닫아 완료 처리.

**신규/갱신**:

- `GET /regions/covering-point` — kor-travel-geo `/v2/reverse` 최선 후보의 `region` pass-through, 미매치 404.
- **통합 `GET /search`**(`apps/api/app/api/v1/search.py`, C-13) — feature(kor_travel_map httpx client) +
  address(kor-travel-geo) + 내 POI(Pinvi `trip_day_pois`, 소유 trip 한정 ILIKE) 3소스 병합.
  외부 소스 한쪽 불가 시 전체 실패 대신 해당 소스만 비우고 `degraded_sources`에 기록(graceful degrade).
  ilike 와일드카드 이스케이프.
- frontend Zod(`packages/schemas/src/geo.ts`): `GeoCandidateList`/`RegionCovering`/
  `UnifiedSearchResult` + index export.
- 테스트: covering-point(region/404) + 통합 search(병합/feature outage degrade).

**경계**: kor_travel_map httpx client를 라우트에서 쓰는 첫 사례(/search). 기존 `/features/*`는 여전히
etl_bridge stub(T-173 cutover 별개). 좌표명 정렬(T-182)도 별개.

## 2026-06-09 (claude) — T-129 slice: `/geo/*` + `/regions/*` (kor-travel-geo v2 REST)

**작업**: T-129의 geo·regions slice를 from-scratch 구현(ADR-025, `docs/integrations/kor-travel-geo.md`).
kor-travel-map 비의존 사용자 경로. 좌표는 `(lon, lat)`, 대한민국 범위(ADR-018).

**신규**:

- `apps/api/app/clients/kor_travel_geo.py` — kor-travel-geo v2 REST httpx client(전송 전용). `geocode`/
  `reverse`/`search`/`regions_within_radius`(POST `/v2/*`) + 도메인 예외(Unavailable/BadRequest) +
  지수 백오프 재시도 + lifespan/dep. 응답 최상위는 `{status, candidates[]}`(envelope `data` 없음).
- `apps/api/app/schemas/geo.py` — `GeoCandidateList`(candidate pass-through).
- `apps/api/app/api/v1/geo.py` — `GET /geo/{geocode,reverse,search}` + `GET /regions/within-radius`
  (인증 필요, Korea 좌표 bounds, client 미주입 시 503 GEOCODING_SERVICE_UNAVAILABLE).
- config `pinvi_kor_travel_geo_*`(base 8888/timeout/max_attempts), main.py lifespan 합성, 라우터 등록.
- 테스트: client MockTransport 계약(경로/payload/재시도/4xx) + 라우터 통합(stub 주입/503/401/422).

**경계**: kor-travel-geo는 별 프로세스(REST), Pinvi는 v2 candidate를 pass-through. 외부 API
(vworld/juso)는 kor-travel-geo 내부 책임.

**잔여(T-129)**: `/regions/covering-point`(→ `/v2/reverse` 매핑), 통합 `GET /search`(features+
addresses+my_pois, C-13), frontend Zod/api-client.

## 2026-06-09 (claude) — T-181 kor_travel_map 외부 `/v1` hard cutover (T-170 client 적응)

**작업**: kor_travel_map `origin/main`이 외부 `/v1` clean cut(PR #319) + batch `/pinvi/features/batch`→
`/v1/features/batch`(PR #318) + 파라미터 개명(PR #321)을 머지함을 `openapi.user.json`로 확인하고
T-170 httpx client를 새 라이브 계약에 맞춰 일괄 교체.

**확인한 라이브 계약**(`openapi.user.json` title `kor-travel-map-user 0.2.0-dev`): 외부 전 표면 `/v1`,
`/health`·`/version`만 비버전. in-bounds=`min_lon/min_lat/max_lon/max_lat`+`limit`+`zoom`+
`cluster_unit`, search=`q`+bbox 4 float+`page_size`+`cursor`, nearby=`lon/lat/radius_m`+`page_size`,
batch=`POST /v1/features/batch {feature_ids[]}`→`{data:{items{},missing[]}}`. **envelope payload/meta
분리(#2)와 problem+json(#5)은 아직 미머지** — `data.next_cursor`·`{error:{code}}` 유지.

**반영**(`apps/api/app/clients/kor_travel_map.py`): 전 feature/category 경로 `/v1` prefix(/health 제외),
batch 경로 교체, `search_features` 시그니처 `bbox`(CSV)→`min_lon/min_lat/max_lon/max_lat` + `limit`→
`page_size`. MCP `_search_features`가 `bounds` CSV를 4 float로 파싱하도록 갱신. MockTransport 계약
테스트(in-bounds/search/batch 경로 + bbox 분리 검증) 추가/갱신.

**잔여**: problem+json 에러·meta.page 분리는 kor_travel_map T-216 머지 시 추종(T-181 잔여로 유지). 라우터
cutover(T-173)·좌표 응답 매핑(T-182)은 별개. 현재 client는 etl_bridge stub 미사용 경로라 라우트 무영향.

## 2026-06-09 (codex) — T-183 Backup hotswap 잔여 보강

**작업**: PR #109에서 남긴 #100 backup hotswap 잔여(self-kill drain, 교차프로세스 lock,
cut-over audit 격리)를 운영 활성화 전 선결 수준으로 닫았다.

**변경**:

- `restore_backup_hotswap()`에 Postgres `pg_try_advisory_lock`을 추가해 다중 API 워커/프로세스가
  동시에 schema-swap을 실행하지 못하게 했다.
- API-triggered restore는 `PINVI_RESTORE_API_TRIGGER=1`을 script에 넘기고,
  `PINVI_RESTORE_DRAIN_COMMAND`가 설정되어 있으면 `draining:failed`로 중단한다. API 호출은
  외부 read-only/drain 완료 후 `PINVI_RESTORE_ALLOW_NO_DRAIN=1`로만 swap을 진행한다.
- swap 전 `backup.restore_hotswap_started` audit를 canonical chain에 먼저 남기고, swap 성공
  reflection은 `app_previous_<restore_id>.admin_audit_log`에 append한다.
- `PINVI_RESTORE_DATABASE_URL`, `PINVI_RESTORE_HOTSWAP_EXECUTE`,
  `PINVI_RESTORE_DRAIN_COMMAND`, `PINVI_RESTORE_ALLOW_NO_DRAIN`,
  `PINVI_RESTORE_APP_ROLE`을 Settings/env/runbook에 정렬했다.

**검증**: backup service unit test, backend ruff/mypy, `git diff --check`, CodeGraph sync.

## 2026-06-09 (claude) — PR #108 리뷰 + T-188(type/target_feature_id 노출)

**작업**: codex PR #108(feature suggestion queue, T-177)을 사후 리뷰([코멘트](https://github.com/digitie/pinvi/pull/108#issuecomment-4656262939))하고
DEC-05 갭을 코드로 반영.

**리뷰 총평**: DEC-05 레이어 1을 정확히 구현(kor_travel_map 직접 호출 없음, dedup partial-unique +
IntegrityError race fallback, 24h rate limit, Korea coord CHECK, owner-only 조회, 라우트 순서).
잔존 [중간] 1건: 테이블·모델은 `type`(new_place/correction/closure)+`target_feature_id`를 갖췄으나
API 미노출 → **new_place만 생성 가능**.

**T-188 반영**: `FeatureRequestCreate/Response`에 `type`+`target_feature_id` 노출 + validator
(correction/closure는 target 필수·new_place는 금지, 422). dedup이 type/target을 구분하도록
`_find_duplicate`(`is_not_distinct_from`) + 마이그레이션 0015(유니크 키에 type+COALESCE(target) 포함).
frontend Zod(`FeatureRequestTypeSchema` + refine) + index export + `docs/api/features.md` + 회귀 테스트.
잔존 낮음(kind 과허용·requester FK RESTRICT·rate-limit status 무관)은 리뷰 코멘트에 기록.

## 2026-06-09 (codex) — T-112 Pinvi MCP 외부 인터페이스

**작업**: ADR-019의 read-only MCP 외부 인터페이스 1차 표면을 Pinvi app 도메인에
구현했다.

**변경**:

- `app.mcp_tokens` 모델과 Alembic migration을 추가했다. MCP 토큰은 `mcp_<JWT>` 원문을
  발급 직후 1회만 반환하고, DB에는 Argon2id hash와 마스킹용 prefix/suffix만 저장한다.
- 사용자 `GET/POST/DELETE /users/me/mcp-tokens`, admin `GET/POST /admin/mcp-tokens`,
  `POST /admin/mcp-tokens/{token_id}/revoke`를 추가했다. admin 발급/회수는
  `admin_audit_log`에 `mcp_token.issue` / `mcp_token.revoke`로 남긴다.
- `/mcp/sse`는 Bearer MCP 토큰 검증 후 5개 read-only tool descriptor를 SSE로 제공하고,
  `/mcp/tools/{tool_name}`은 `list_trips`, `get_trip`, `list_pois`, `search_features`,
  `get_user_profile`을 호출한다. `search_features`는 kor-travel-map OpenAPI HTTP client만
  사용한다.
- `@pinvi/schemas`, `@pinvi/api-client`, `/settings/mcp-tokens`,
  `/admin/mcp-tokens` 화면을 추가했다.

**검증**: backend ruff/mypy, MCP 통합 테스트, schema/api-client/web typecheck, schema test,
web lint/build, `git diff --check`, CodeGraph sync.

## 2026-06-09 (codex) — T-177 사용자 feature 제안 큐

**작업**: DEC-05의 사용자 제안 큐를 Pinvi `app` 도메인에 실체화하고, kor-travel-map
직접 호출 없이 `/features/requests` API가 동작하도록 전환했다.

**변경**:

- `app.feature_suggestions` 모델과 Alembic 마이그레이션을 추가했다. `requester_user_id`,
  제안 type/kind/name/좌표/categories/note/status, admin 처리자, `kor_travel_map_ref`, resolved 시각을
  저장한다.
- `POST /features/requests`는 같은 사용자·kind·정규화 title·소수 6자리 좌표의 pending
  제안을 dedup하고, 신규 등록은 사용자당 24시간 20건으로 제한한다.
- `GET /features/requests/{request_id}`는 본인 제안만 조회하고, 타 사용자 제안은 404로
  숨긴다.
- Pydantic/Zod schema와 `@pinvi/api-client`에 feature request 상세 응답 및
  `getRequest()`를 추가했다.

**검증**: backend ruff/mypy/pytest, schema/api-client/web typecheck, schema test, web lint,
`git diff --check`, CodeGraph sync.

## 2026-06-09 (codex) — T-133 Admin priority-3 결선

**작업**: kor-travel-map 연계가 필요 없는 Admin priority-3 항목을 실제 API/UI로 결선하고,
kor-travel-map 또는 운영 안전장치가 필요한 항목은 문서에서 상태를 명확히 낮췄다.

**변경**:

- `GET /admin/stats/overview`: Pinvi app DB 기준 사용자/여행/POI/email queue/API 호출
  지표를 반환한다. feature/ETL 지표는 외부 결선 전 빈 값/0값으로 고정한다.
- `GET /admin/api-calls`: `app.api_call_log` read-only 조회와 provider/status/error 필터를
  추가했다.
- `GET /admin/audit/location`: CPO 전용 `location_access_log` 조회를 추가했다. 좌표는
  4자리로 마스킹하고, hash chain 깨짐은 `X-Chain-Broken: true` 헤더로 표시한다.
- `/admin`, `/admin/api-calls`, `/admin/audit/location` 화면을 실제 데이터 조회 화면으로
  연결했다.
- `/admin/features`, `/admin/etl`, `/admin/seed`, `/admin/reset`은 각각 kor-travel-map admin API
  또는 운영 안전장치가 필요한 후속 결선으로 문서화했다.

**검증**: backend ruff/mypy/pytest, schema/api-client/web typecheck, schema test,
web lint/build, Windows Playwright e2e(`admin-priority3.e2e.ts`), `git diff --check`,
CodeGraph sync.

## 2026-06-09 (claude) — kor_travel_map PR #316(ADR-048) **3차 검토** — A–F 수렴 확인 + 잔여 정합성 2건

**작업**: 소유자 재지시(호환성 무시, 일관성/확장성/안정성 우선 + gh rate limit 준수)로 PR #316
3차 검토. kor_travel_map 에이전트가 내 재리뷰(A–F)에 **두 코멘트(커밋 3c64b5b, df69057)로 응답**한 것을
확인하고, 최신본(df69057) 직접 정독 후 3차 코멘트 게시 + Pinvi 반영.

**kor_travel_map 응답 확인**: A–F **6건 전부 수용**(df69057):

- A clean cut / B `lon`/`lat`(내 권고 (b) 채택, ADR-048 #10) / **C `cluster_key` 유지 — kor_travel_map가
  2차에서 `cluster_id`로 잘못 개명한 것을 내 C 지적으로 코드확인(행정구역 bjd 코드=자연키) 후 정정** /
  D `feature_id` 값 불변식(§3.2/#11) / E envelope 불변식(§3.3/#12) / F `/vN` 거버넌스(#13).
- kor_travel_map 2차 추가분: **envelope payload/meta 완전 분리(#2)** — `data`=payload만(목록 `{items:[]}`),
  pagination/추적을 `meta{...,page{page_size,next_cursor,total}}`로 일원화 + 단일 정본 수렴(#9).

**3차 검토(PR #316 코멘트)** — A–F 수렴 endorse + envelope 분리 endorse + 잔여 2건:

1. **batch `items`(map) ↔ list `items`(array) 키 충돌**(정합성·codegen): batch `data={items{},
missing[]}`의 `items`(id-map)와 list `data={items:[]}`의 `items`(배열)가 같은 키·다른 타입 →
   `openapi-typescript` 충돌. batch 별도 키(`found` 등) 권장.
2. **`cluster_unit` 위치**(minor): in-bounds `data.cluster_unit`은 메타 성격 → `meta` 후보(판단만).

**Pinvi 반영**: rest-api.md §1(envelope 분리 예고) + §7(A–F 수렴 완료 + 잔여 2건) +
T-181 정교화(list 메서드 `meta.page.next_cursor` threading). tasks.md T-181 갱신.

## 2026-06-09 (claude) — kor_travel_map PR #316(ADR-048) **재리뷰** — 호환성보다 정합성 우선으로 입장 전환

**작업**: 소유자 지시("호환성 신경쓰지 말 것. 지금 다 뒤집더라도 일관성·확장성·안정성 우선")로
PR #316을 한 번 더 리뷰. kor_travel_map 에이전트가 내 1차 리뷰 5건을 **전부 "동결/무중단" 방향으로 반영**
(커밋 7de0668)한 것을 확인하고, 그 전제를 뒤집는 재리뷰를 PR #316에 코멘트로 게시 + Pinvi 반영.

**핵심 모순 발견**: ADR-048 §1.2가 "경로 shim 금지(ADR-046)"와 "구 unprefixed alias 동시지원"을
**한 문단에서 동시에** 말함 — unprefixed alias = 경로 shim이라 자기모순.

**재리뷰 6지점(PR #316 코멘트)**:

- **A. dual-support 창 철회 → hard cutover**: Pinvi 미출시 + `/features/*` 503 + 유일소비자라
  보호할 설치 기반 0. 1차의 "무중단 이중지원" 요청 **철회**, `/v1` 단일 commit cut + lockstep.
- **B. `lon`/`lat` 동결 해제 → 양 repo 정렬**: DEC-07(`longitude`/`latitude`) vs kor_travel_map `lon`/`lat`
  영구 불일치를 동결로 박지 말고 하나로 정렬(경계 매핑 0). → DEC-07 좌표명 하위결정(T-182).
- **C. `cluster_key` merit 분류**: 행정 자연키면 `_key` 유지, surrogate면 `cluster_id`. compat 동결 X.
- **D. `feature_id` 값 안정성 명문화**: v0/v1 행+soft-delete에서 외부 id 불변을 계약에 박기(이름 동결과 별개).
- **E. envelope 불변식**: `meta`/`request_id` 항상 present, `next_cursor` null(omit 금지).
- **F. `/vN` 거버넌스**: pre-1.0 in-place break → v1.0.0 GA에 `/v1` 동결 → 이후 `/v2`+N-1.

**Pinvi 반영**: rest-api.md §1(hard cutover 명시) + §6 **T-181 재정의**(이중지원 의존 제거) +
§7(A~F로 합의항목 교체 + DEC-07 좌표명 하위결정). tasks.md **T-181 재정의 + T-182 신규**.

## 2026-06-09 (claude) — kor_travel_map PR #316(ADR-048) 리뷰 + Pinvi 반영(외부 표준 추종)

**작업**: kor-travel-map PR #316("REST API versioning admin/ops 확장 + 정합성 표준", ADR-048)을
Pinvi consumer 관점에서 리뷰하고 PR에 코멘트를 남긴 뒤, Pinvi 문서/태스크에 반영했다.
ADR-048은 **docs-only OPEN 플랜**(live `openapi.user.json`은 아직 unprefixed) — 차단은 아니나
#317보다 소비자 영향이 크다(외부 표면 표준화).

**PR #316 핵심(Pinvi 영향)**:

- **외부 `/v1` prefix**: 사용자 표면 전체를 `/v1`로(admin/ops/debug까지 통일). T-170 client는
  base path만 config로 바꾸면 되나 **무중단 이중지원 창** 필요.
- **RFC7807 `application/problem+json` 에러**: client `_error_code`(현재 `error.code`)가 확장 멤버
  `code` 파싱으로 갱신 대상. 코드 enum 유지 확인 필요.
- **파라미터 개명**: `search` bbox CSV→4 float, in-bounds `limit`→`max_items`, `total_count`
  opt-in `?include_total=true`. 쿼리 빌더 영향.
- **`*_key`→`*_id` 내부 개명**(경계: `cluster_key`/`feature_id`/`target_key` 보존) + 성공
  `meta.request_id` 추가(하위호환). admin client(T-180)는 신 spec 기준 작성이라 무영향.

**Pinvi 반영**:

- `integrations/kor-travel-map-rest-api.md`: §1(`/v1`/RFC7807 예고 경고) + §6 **T-181** 추가 +
  §7 ADR-048 연동 합의 5건.
- `tasks.md` **T-181** 신규(표준 추종, 현재 대기·차단 아님).

**연동 합의 질의(kor_travel_map PR #316 코멘트)**: ① 외부 `/v1` 이중지원 창+공지, ② 에러 `code`
위치/enum 고정, ③ 소비 read 필드 개명 제외 확인, ④ 외부 파라미터명 확정, ⑤ #317과 외부 spec
반영 순서.

## 2026-06-09 (claude) — kor_travel_map PR #317 리뷰 + Pinvi 반영(K-15 해소)

**작업**: kor-travel-map PR #317("admin feature change API")을 Pinvi consumer 관점에서 리뷰하고
PR에 코멘트를 남긴 뒤, Pinvi 문서/태스크에 반영했다.

**PR #317 핵심(Pinvi 영향)**:

- **K-15 해소**: `POST/PATCH/DELETE /admin/features`(place/event 추가/수정/soft delete) +
  검수 워크플로(`/admin/features/change-requests` approve/reject) + version 0(provider)/1(user)
  분리 + 재적재 보존. → DEC-05 사용자 제안 승인 흐름(T-179) actionable.
- `/pinvi/feature-update-requests*` 제거 → `/admin/feature-update-requests*` 고정(DEC-05 정합).
- **user API(9011) 무영향**: `/pinvi/features/batch`·`/features/*` 유지 → T-170 client 변경 없음.

**Pinvi 반영**:

- `integrations/kor-travel-map-rest-api.md`: §2.8 경로 갱신 + **§2.9 feature change API** 신설 +
  §4(T-170/171 완료) + §5/§6(T-179 actionable, **T-180** admin client) + §7(연동 합의 5건).
- `kor-travel-map-requirements.md` K-15 ✅ resolved. `decisions-needed` DEC-05 갱신.
- `tasks.md` T-179 actionable + T-180 신규.

**연동 합의 질의(kor_travel_map PR #317 코멘트)**: review_mode(이중 검수 방지), idempotency 멱등,
출처 태깅, admin 인증(9012), closure(DELETE vs deactivate).

## 2026-06-09 (claude) — T-170/T-171 kor-travel-map HTTP client + config 배선

**작업**: Pinvi↔kor-travel-map 연결 토대. `docs/integrations/kor-travel-map-rest-api.md` 계약 기준.

- **T-171**: `Settings`에 `pinvi_kor_travel_map_api_base_url`/`admin_base_url`/`service_token`/
  `timeout_seconds`/`max_attempts`/`batch_chunk_size` 필드 추가(기존엔 필드 없어 `.env` 값
  silently ignored) + `.env.example`/`apps/api/.env.example` 블록.
- **T-170**: `apps/api/app/clients/kor_travel_map.py` 신설 — httpx 기반, openapi.user.json 계약
  메서드(features_in_bounds[서버 클러스터]/get_feature[404→None]/get_features[batch,
  cap 청크]/features_nearby/search_features/feature_weather/categories/healthz),
  `{data,meta}` 언랩, 도메인 예외(Unavailable/FeatureNotFound/BadRequest/RateLimited),
  transient(타임아웃/연결/5xx) 지수 백오프 재시도, X-Kor-Travel-Map-Service-Token 전달,
  lifespan(`app.state`) + `get_kor_travel_map_client` 의존성. MockTransport 계약 테스트 10개.
- `main.py` lifespan에 신규 client 등록. 레거시 in-process Protocol stub
  (`etl_bridge/kor_travel_map.py`)은 라우터 cutover(T-173) 후 제거 — 본 PR은 additive.

**검증(WSL 미러)**: ruff check + ruff format --check + mypy --strict app + pytest unit
100 passed. main import OK.

## 2026-06-09 (codex) — T-132 Trip 하위 리소스 API 분할

**작업**: 감사 C-06/D-06 후속으로 Trip 소유 하위 리소스 중 kor-travel-map 연계가 필요 없는
days/shared/attachments/copy/optimize API를 실제 구현했다.

**변경**:

- `DELETE /trips/{trip_id}` soft delete와 owner transfer를 추가했다. owner transfer는
  새 owner를 검증하고 기존 owner를 `co_owner` companion으로 남긴다.
- `/trips/{trip_id}/copy`를 추가했다. `all` / `day` / `range` scope, 날짜 shift, 기존
  target trip append를 지원하고 day/POI/첨부 metadata 복제 건수를 반환한다.
- `/trips/{trip_id}/days` CRUD와 `GET /trips/{trip_id}/shared/{token}` anonymous shared
  view를 추가했다. shared view는 companions/share link 원문 없이 trip/day/POI와
  `broken_feature_count`만 반환한다.
- trip/POI attachment metadata 조회·생성·soft delete API를 `/trips/{trip_id}/attachments`
  및 `/trips/{trip_id}/pois/{poi_id}/attachments`에 연결했다.
- day별 distance matrix와 nearest-neighbor optimize API를 추가했다. optimize는 좌표 없는
  POI를 경고와 함께 뒤에 유지하고, `persist=true`일 때 LexoRank를 재부여한다.
- Pydantic/Zod schema와 `@pinvi/api-client` endpoint를 확장하고, Trip API 통합 테스트에
  day 삭제 cascade, copy + attachment 복제, shared view, distance matrix/optimize 회귀를
  추가했다.

**검증**:

- WSL2 ext4 mirror: `ruff format --check app/api/v1/trips.py app/schemas/trip.py app/services/trip.py tests/integration/test_trips_api.py`
- WSL2 ext4 mirror: `ruff check app/api/v1/trips.py app/schemas/trip.py app/services/trip.py tests/integration/test_trips_api.py`
- WSL2 ext4 mirror: `mypy --strict app/api/v1/trips.py app/schemas/trip.py app/services/trip.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/integration/test_trips_api.py`
- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/schemas`
- WSL2 ext4 mirror: `npm run test --workspace @pinvi/schemas`
- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/api-client`
- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/web`
- WSL2 ext4 mirror: `npm run lint --workspace @pinvi/web`
- WSL2 ext4 mirror: `NEXT_PUBLIC_PINVI_API_URL=http://localhost:8001 npm run build --workspace @pinvi/web`

**다음**: PR 머지 후 남은 kor-travel-map 비의존 후보를 재감사한다. 현재 문서상 다음 후보는
T-133 Admin priority-3 엔드포인트·페이지 실구현(or 상태 강등)이다.

## 2026-06-08 (codex) — T-111 Backup/Restore UI 핫스왑

**작업**: ADR-022/T-145의 동일 DB schema-swap restore를 admin API와 `/admin/backup`
UI에 연결했다.

**변경**:

- `POST /admin/backup/restore-hotswap` API를 추가했다. 요청은 `snapshot_id`,
  `access_reason`, `confirm_schema_swap`을 받으며, 성공/실패 모두 admin audit에 기록한다.
- `backup_service`에 snapshot lookup, restore run/phase 모델, hotswap script 실행 및
  `RESTORE_PHASE=...` 로그 파서를 추가했다.
- `scripts/restore-hotswap.sh`를 추가했다. 기본은 `PINVI_RESTORE_HOTSWAP_EXECUTE=1`
  가드 뒤에서 custom dump를 `app_restore_<ts>` schema로 remap restore하고, 검증/drain 후
  `app` → `app_previous_<ts>`, `app_restore_<ts>` → `app` rename을 수행한다.
- `packages/schemas` / `packages/api-client`에 restore request/run schema와 client 메서드를
  추가했고, `/admin/backup`에 `RestoreHotswapDialog`를 연결했다.
- backup/restore API·아키텍처·runbook·환경변수 예시와 `docs/tasks.md` / `docs/resume.md`를
  T-111 완료 상태로 갱신했다.

**검증**:

- WSL2 ext4 mirror: `ruff format --check app/core/config.py app/services/backup_service.py app/api/v1/admin/backup.py app/schemas/admin.py tests/unit/test_backup_service.py`
- WSL2 ext4 mirror: `ruff check app/core/config.py app/services/backup_service.py app/api/v1/admin/backup.py app/schemas/admin.py tests/unit/test_backup_service.py`
- WSL2 ext4 mirror: `mypy --strict app/core/config.py app/services/backup_service.py app/api/v1/admin/backup.py app/schemas/admin.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/unit/test_backup_service.py`
- WSL2 ext4 mirror: `bash -n scripts/restore-hotswap.sh`
- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/schemas`
- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/api-client`
- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/web`
- WSL2 ext4 mirror: `npm run lint --workspace @pinvi/web`
- WSL2 ext4 mirror: `NEXT_PUBLIC_PINVI_API_URL=http://localhost:8001 npm run build --workspace @pinvi/web`
- Windows Playwright runner → WSL dev server:
  `PLAYWRIGHT_BASE_URL=http://<wsl-playwright-host>:9022 ... @playwright/test@1.60.0 test admin-backup.e2e.ts`
- NTFS worktree: `git diff --check`

**다음**: PR 머지 후 남은 kor-travel-map 비의존 후보를 재감사한다. 현재 문서상 다음 후보는
T-132 trip 하위 리소스 분할이다.

## 2026-06-08 (codex) — T-135 POI rise_set 응답 노출

**작업**: 감사 C-18 후속인 POI 응답 `rise_set` 미노출을 정리했다.

**변경**:

- Pydantic/Zod POI 응답 schema에 `PoiRiseSetResponse`를 추가하고, `PoiResponse`와
  `TripViewPoi`가 `rise_set`을 `null` 또는 KASI 상태 payload로 받도록 맞췄다.
- `POST/PATCH /trips/{trip_id}/pois`와 POI reorder 응답에 `app.trip_poi_rise_sets`
  상태를 붙였다. 생성 직후에는 `pending_date` / `pending_coord` / `pending_fetch`가
  내려갈 수 있다.
- `GET /trips/{trip_id}` 상세 builder는 POI ID 목록으로 `trip_poi_rise_sets`를 batch
  조회해 N+1 없이 `rise_set`을 붙인다.
- API/통합 문서와 `docs/tasks.md` / `docs/resume.md`를 T-135 완료 상태로 갱신했다.

**검증**:

- WSL2 ext4 mirror: `ruff format --check app/api/v1/pois.py app/schemas/poi.py app/schemas/trip.py app/services/poi.py app/services/trip_view_builder.py tests/integration/test_kasi_poi_rise_set.py tests/integration/test_trip_view_builder.py`
- WSL2 ext4 mirror: `ruff check app/api/v1/pois.py app/schemas/poi.py app/schemas/trip.py app/services/poi.py app/services/trip_view_builder.py tests/integration/test_kasi_poi_rise_set.py tests/integration/test_trip_view_builder.py`
- WSL2 ext4 mirror: `mypy --strict app/api/v1/pois.py app/schemas/poi.py app/schemas/trip.py app/services/poi.py app/services/trip_view_builder.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/integration/test_kasi_poi_rise_set.py tests/integration/test_trip_view_builder.py`
- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/schemas`
- WSL2 ext4 mirror: `npm run test --workspace @pinvi/schemas`
- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/api-client`
- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/web`
- WSL2 ext4 mirror: `npm run lint --workspace @pinvi/web`
- WSL2 ext4 mirror: `NEXT_PUBLIC_PINVI_API_URL=http://localhost:8001 npm run build --workspace @pinvi/web`

**다음**: PR 머지 후 남은 kor-travel-map 비의존 후보를 재감사한다. 현재 문서상 다음 후보는
T-111 Backup/Restore UI 핫스왑이다.

## 2026-06-08 (codex) — T-169 MCP list_trips parity + Trip 목록 cursor

**작업**: PR #83 사후 리뷰 잔존인 MCP `list_trips` bucket/cursor parity와
`search_features` HTTP 경계 표현을 정리했다.

**변경**:

- 사용자 `GET /trips`가 `bucket` / `q` / `status` / `visibility` / `date_from` /
  `date_to` / `sort` / `limit` / `cursor` query를 받도록 구현했다.
- `/trips` 목록 응답에 `meta.cursor` / `meta.has_more` / `meta.limit`를 추가하고,
  기존 `data` 배열 shape는 유지했다.
- `packages/api-client`에 envelope meta를 읽는 `requestEnvelope()`와 Trip 목록
  `listPage()`를 추가했다. 기존 `list()`는 배열 반환을 유지한다.
- MCP `list_trips` 문서를 사용자 `GET /trips` query 계약과 맞추고,
  `search_features`는 kor-travel-map Python 함수/DB 직접 호출이 아니라 OpenAPI HTTP
  `GET /features/search` 경유임을 명시했다.
- Sprint 6 `app.mcp_tokens` DDL 골격을 `docs/postgres-schema.md`에 반영했다.

**검증**:

- WSL2 ext4 mirror: `ruff format --check app/api/v1/trips.py app/services/trip.py app/schemas/envelope.py tests/integration/test_trips_api.py`
- WSL2 ext4 mirror: `ruff check app/api/v1/trips.py app/services/trip.py app/schemas/envelope.py tests/integration/test_trips_api.py`
- WSL2 ext4 mirror: `mypy --strict app/api/v1/trips.py app/services/trip.py app/schemas/envelope.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/integration/test_trips_api.py`
- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/api-client`
- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/web`
- WSL2 ext4 mirror: `npm run lint --workspace @pinvi/web`
- WSL2 ext4 mirror: `NEXT_PUBLIC_PINVI_API_URL=http://localhost:8001 npm run build --workspace @pinvi/web`

**다음**: kor-travel-map 비의존 루프는 닫힘. 다음 후보는 T-170 kor-travel-map HTTP client 붙이기.

## 2026-06-08 (claude) — RustFS 설정 배선 (env → Settings)

**작업**: `PINVI_RUSTFS_*` 환경변수를 `Settings`(config.py)에 실제 필드로 배선했다.
기존엔 필드가 없어 `rustfs_storage.py`가 `getattr`/`hasattr` 폴백으로 읽었고 env가 조용히
무시됐다(kor-travel-map config 갭과 같은 부류). 필드 추가로 폴백 제거 + 직접 참조.

**변경**: `config.py`(rustfs 9개 필드 + `public_base_url`), `rustfs_storage.py`(폴백 제거),
`.env.example`/`apps/api/.env.example`(dev 기본값 `rustfsadmin`/`rustfsadmin` 정렬 + public base url),
`docker-compose.yml`/`docker-compose.app.yml`(컨테이너 cred 정렬 + API env 주입), `storage.md`/
`file-storage.md`(문서), `test_storage_keys.py`(Settings env 로드 테스트).

## 2026-06-08 (claude) — DEC-05 교정: 재적재≠제안, kor_travel_map feature 추가 API 신규 필요(K-15)

**교정(사용자)**: 재적재(feature-update-request)와 사용자 제안은 **완전 별개**.

- **재적재** = kor-travel-map **admin 기능**, Pinvi 일반 사용자 **비노출**, 제안 흐름과 무관.
- **사용자 제안** = Pinvi user 제출 → **Pinvi Admin 검사/승인/거절** → 승인 시
  **kor_travel_map feature 추가 API로 추가**(재적재 호출 아님).
- **kor_travel_map 격차 확정**: feature **추가** API가 **없음**(add 경로는 offline-upload 파일뿐,
  `/admin/features`는 list+deactivate만) → kor_travel_map가 **단건 add API를 신규 구축**해야 함.

**반영**: `decisions-needed` DEC-05 재작성, `kor-travel-map-requirements.md` **K-15**(단건 feature
add API, 높음) 신규 등록, `kor-travel-map-rest-api.md` §2.8/§5/§6/§7, `tasks.md` T-179(→feature 추가,
K-15 의존). T-177(사용자 제안 큐)은 그대로.

## 2026-06-08 (claude) — DEC-05 확정: feature 제안/재적재 두 레이어

**결정(사용자)**: kor_travel_map `/pinvi/feature-update-requests`는 **admin 영역**(운영자 재적재
트리거)이고, **사용자 제안 기능도 v1에 구현**한다. → 두 레이어:

- (user) `app.feature_suggestions` 큐 + `POST/GET /features/requests` — 사용자 제출(즉시 201),
  rate-limit/dedup. kor_travel_map 직접 호출 X. (감사 C-12 미존재 테이블 실체화)
- (admin) `/admin/feature-requests` 검수 → approve 시 운영자가 kor_travel_map 재적재 호출(scope) +
  상태조회, RBAC(admin/operator)+audit. 신규장소는 offline-upload 분기.

**반영**: `decisions-needed-2026-06-06.md` DEC-05 확정 기록,
`integrations/kor-travel-map-rest-api.md` §2.8/§5/§6/§7, `tasks.md` T-177(user 큐)/T-179(admin 재적재).

## 2026-06-08 (codex) — T-168 storage AttachmentResponse 호환 alias

**작업**: PR #73 사후 리뷰 잔존인 storage `AttachmentResponse`와 notice-plan attachment
alias 정책 비대칭을 정리했다.

**변경**:

- Pydantic `AttachmentResponse`에 `notice_plan_id` / `notice_poi_id` alias를 추가하고
  `curated_*`와 notice alias를 같은 값으로 정규화한다. 두 값이 불일치하면 validation error.
- Zod `AttachmentResponseSchema`를 추가하고 같은 alias 정규화/불일치 reject 정책을 반영했다.
- storage/notice-plans API 문서에 `curated_*` 정본 + `notice_*` 호환 alias 병행 정책을 명시했다.
- Pydantic unit test와 `packages/schemas` Vitest storage schema 테스트를 추가했다.

**검증**:

- WSL2 ext4 mirror: `ruff format --check app/schemas/storage.py tests/unit/test_schemas.py`
- WSL2 ext4 mirror: `ruff check app/schemas/storage.py tests/unit/test_schemas.py`
- WSL2 ext4 mirror: `mypy --strict app/schemas/storage.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/unit/test_schemas.py`
- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/schemas`
- WSL2 ext4 mirror: `npm run test --workspace @pinvi/schemas`
- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/web`
- WSL2 ext4 mirror: `npm run lint --workspace @pinvi/web`
- WSL2 ext4 mirror: `NEXT_PUBLIC_PINVI_API_URL=http://localhost:8001 npm run build --workspace @pinvi/web`

**다음**: T-169 MCP `list_trips` bucket/cursor parity + `search_features` HTTP 표현 정리.

## 2026-06-08 (codex) — T-167 money 표현 통일

**작업**: PR #79 사후 리뷰 잔존인 admin money `string | number` union과
`packages/schemas` runtime round-trip 테스트 부재를 보강했다.

**변경**:

- `packages/schemas/src/admin.ts`의 admin POI detail `budget_amount` / `actual_amount`를
  `NonNegativeDecimalStringSchema.nullable()`로 통일했다.
- Admin POI detail UI의 `formatAmount` 입력 타입을 `string | null`로 좁혔다.
- `packages/schemas`에 Vitest test script/devDependency와 money response round-trip 테스트를
  추가했다. admin/POI/trip-view/notice-plan 응답 money가 decimal string으로 유지되고
  number/exponential/negative 표현은 거부된다.

**검증**:

- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/schemas`
- WSL2 ext4 mirror: `npm run test --workspace @pinvi/schemas`
- WSL2 ext4 mirror: `npm run typecheck --workspace @pinvi/web`
- WSL2 ext4 mirror: `npm run lint --workspace @pinvi/web`
- WSL2 ext4 mirror: `NEXT_PUBLIC_PINVI_API_URL=http://localhost:8001 npm run build --workspace @pinvi/web`

**다음**: T-168 storage `AttachmentResponse` 필드 호환 정책을 notice-plans와 통일.

## 2026-06-08 (codex) — T-166 admin 감사 hash-chain head 직렬화

**작업**: PR #80 사후 리뷰 잔존인 admin audit hash-chain head fork 가능성을 보강했다.

**변경**:

- `app.admin_audit_log.prev_hash` unique constraint migration/model을 추가해 같은 head에서
  두 row가 갈라지는 fork를 DB 차원에서 차단했다.
- `append_admin_audit()`가 마지막 audit row 조회 전에 PostgreSQL transaction-level advisory
  lock을 잡도록 바꿔 병렬 admin action도 하나의 chain head로 직렬화한다.
- 동시 append가 첫 transaction commit 전까지 대기했다가 직전 `content_hash`를 연결하는
  회귀 테스트와, 수동 fork insert가 unique constraint로 거부되는 테스트를 추가했다.
- ADR-034, schema/data-model/runbook 문서에 `prev_hash` unique + advisory lock 기준을 반영했다.

**검증**:

- WSL2 ext4 mirror: `ruff format --check app/services/admin_audit.py app/models/audit.py tests/integration/test_admin_audit_chain.py alembic/versions/20260608_0013_admin_audit_prev_hash_unique.py`
- WSL2 ext4 mirror: `ruff check app/services/admin_audit.py app/models/audit.py tests/integration/test_admin_audit_chain.py alembic/versions/20260608_0013_admin_audit_prev_hash_unique.py`
- WSL2 ext4 mirror: `mypy --strict app/services/admin_audit.py app/models/audit.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/integration/test_admin_audit_chain.py tests/integration/test_admin_users_api.py tests/integration/test_admin_trips_api.py tests/integration/test_admin_pois_api.py`

**다음**: T-167 money 표현 통일(admin union→decimal-string) + `packages/schemas` round-trip 테스트.

## 2026-06-08 (codex) — T-165 WebSocket cap/grace + broadcast 비동기 분리

**작업**: PR #78 사후 리뷰 잔존인 rate-limit close grace 슬롯 점유와 HTTP mutation
broadcast 대기 결합을 보강했다.

**변경**:

- `RealtimeBroker.publish_event_nowait`를 추가해 HTTP mutation route가 background
  broadcast task만 예약하고 응답 경로에서 fan-out 완료를 기다리지 않게 했다.
- background broadcast task는 broker가 참조를 보관하고 완료 callback에서 예외를 회수해
  누수/미회수 예외 로그를 방지한다. `reset()`은 남은 background task를 cancel한다.
- WebSocket client message rate 초과 시 `RATE_LIMITED` error 전송 직후 broker에서
  connection을 제거해 close grace 동안 trip/process cap slot을 점유하지 않게 했다.
- broker unit test와 WebSocket integration test에 느린 broadcast 비동기 분리, grace 중 cap
  슬롯 반환 회귀를 추가했다.

**검증**:

- WSL2 ext4 mirror: `ruff format --check app/services/realtime_broker.py app/api/v1/ws.py app/api/v1/trips.py app/api/v1/pois.py tests/unit/test_realtime_broker.py tests/integration/test_ws_trip_channel.py`
- WSL2 ext4 mirror: `ruff check app/services/realtime_broker.py app/api/v1/ws.py app/api/v1/trips.py app/api/v1/pois.py tests/unit/test_realtime_broker.py tests/integration/test_ws_trip_channel.py`
- WSL2 ext4 mirror: `mypy --strict app/services/realtime_broker.py app/api/v1/ws.py app/api/v1/trips.py app/api/v1/pois.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/unit/test_realtime_broker.py tests/integration/test_ws_trip_channel.py`

**다음**: T-166 admin 감사 hash-chain head 직렬화(prev_hash unique/advisory lock).

## 2026-06-08 (codex) — T-164 geofence outage guard + 방어심화

**작업**: PR #77 사후 리뷰 잔존인 strict geofence silent outage 풋건과 shared-secret
단일 방어를 보강했다.

**변경**:

- `GeofenceConfigError` / `validate_geofence_configuration` startup guard 추가. strict
  geofence에서 trusted signal이 없으면 API startup이 실패하고, signal이 하나뿐이면 warning을 남긴다.
- country header 신뢰 조건을 shared secret, proxy CIDR allowlist, mTLS verified header 중
  설정된 factor가 모두 통과해야 하는 방식으로 바꿨다.
- `.env.example`, `apps/api/.env.example`, korea-only runbook/architecture에 CIDR/mTLS
  설정과 secret 비로그/회전 운영 기준을 반영했다.
- unit test에 startup guard, proxy CIDR, mTLS verified header, 다중 factor 요구 회귀를 추가했다.

**검증**:

- WSL2 ext4 mirror: `ruff format --check app/core/config.py app/main.py app/middleware/geofence.py tests/unit/test_geofence_middleware.py`
- WSL2 ext4 mirror: `ruff check app/core/config.py app/main.py app/middleware/geofence.py tests/unit/test_geofence_middleware.py`
- WSL2 ext4 mirror: `mypy --strict app/core/config.py app/main.py app/middleware/geofence.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/unit/test_geofence_middleware.py`

**다음**: T-165 WS rate-limit grace 슬롯 점유 cap 우회 차단 + `publish_event` broadcast 비동기 분리.

## 2026-06-08 (codex) — T-163 access JWT 무효화 + refresh race 보강

**작업**: PR #76 사후 리뷰 잔존인 비밀번호 재설정 후 access JWT 유효 시간 잔존과
refresh token 동시 회전 race를 보강했다.

**변경**:

- `app.users.access_token_version` migration/model 추가. access JWT에는 `token_version`
  claim을 싣고, 인증 의존성은 사용자 상태와 현재 version을 DB에서 검증한다.
- 비밀번호 재설정 성공 시 `access_token_version` 증가 + 기존 refresh session 일괄
  revoke + reset 완료 새 session 발급으로 access/refresh 전체 무효화를 맞췄다.
- `refresh_user_session`은 기존 refresh row를 `FOR UPDATE`로 잠근 뒤 revoke/insert를
  수행해 같은 refresh token 동시 재사용이 session을 둘 이상 만들지 못하게 했다.
- reset 전 access cookie 401 회귀 테스트와 refresh 동시 회전 단일 성공 테스트를 추가했다.

**검증**:

- WSL2 ext4 mirror: `ruff format --check app/core/deps.py app/models/user.py app/services/auth_session.py app/services/user_registration.py tests/integration/test_auth_sessions.py tests/integration/test_password_reset_flow.py alembic/versions/20260608_0012_user_access_token_version.py`
- WSL2 ext4 mirror: `ruff check app/core/deps.py app/models/user.py app/services/auth_session.py app/services/user_registration.py tests/integration/test_auth_sessions.py tests/integration/test_password_reset_flow.py alembic/versions/20260608_0012_user_access_token_version.py`
- WSL2 ext4 mirror: `mypy --strict app/core/deps.py app/models/user.py app/services/auth_session.py app/services/user_registration.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/integration/test_auth_sessions.py tests/integration/test_password_reset_flow.py`

**다음**: T-164 geofence outage 풋건 startup 가드 + shared-secret 외 방어심화.

## 2026-06-08 (claude) — kor-travel-map REST API 계약 문서화 (붙이기 청사진)

**작업**: Pinvi↔kor-travel-map 연결 작업 진입 전, 양쪽 docs+code를 대조해 REST API 계약을
정리했다. **중대 변화**: kor-travel-map이 운영 HTTP API(`packages/kor-travel-map-admin`, 포트 9011,
`openapi.user.json`)를 **이미 구축**(HEAD `f442bd0`, T-213a~h 완료) — ADR-026/027/DEC-01=B 충족.
2026-06-06 requirements가 "없다"던 능력(batch/nearby/search/weather/categories/update-request)
대부분 구현됨.

**신규 문서**: `docs/integrations/kor-travel-map-rest-api.md` — 13개 엔드포인트 계약(params/응답
셰입/소비처/주의) + 데이터 계약(feature*id `f*{bjd}_{k}_{sha1[:16]}` 문자열, name/평면 lon,lat/
구조화 address/weather metric 목록/server cluster) + Pinvi 측 작업 A~~H(T-170~~T-178).

**Pinvi 출발점**: httpx client·config·배선 전부 미구현(`etl_bridge/kor_travel_map.py`는
in-process Protocol stub → 모든 `/features/*` 503). #87로 feature_id 문자열화는 1차 반영됨.

**작업 순서 등록**: T-170(client)→T-171(config)→T-172(feature_id 마감) 토대 후 D~H 병행.
(주의: 본 작업 중 worktree에 있던 무관한 미커밋 변경(rustfs/storage/docker)은 stash로 보존.)

## 2026-06-08 (codex) — T-125 feature_id 문자열화

**작업**: ADR-028에 따라 Pinvi의 feature_id UUID 가정을 제거했다.

**변경**:

- `apps/api/app/schemas/feature.py`, `apps/api/app/api/v1/features.py`,
  `apps/api/app/etl_bridge/kor_travel_map.py` — feature read id를 불투명 문자열로 처리.
- `apps/api/app/services/trip_view_builder.py` — trip POI batch 조회가 문자열
  feature_id를 그대로 사용하고 저장 suffix만 제거.
- `packages/schemas/src/feature.ts` — Zod feature_id `.uuid()` 제거.
- `docs/api/features.md`, `docs/resume.md`, `docs/tasks.md` — T-125 완료 반영.

**검증**:

- WSL2 ext4 mirror: `ruff check ...`
- WSL2 ext4 mirror: `ruff format --check ...`
- WSL2 ext4 mirror: `mypy --strict app`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/unit/test_feature_schemas.py tests/integration/test_trip_view_builder.py`
- WSL2 ext4 mirror: `npm run typecheck -w @pinvi/schemas`
- WSL2 ext4 mirror: `npm run typecheck -w @pinvi/api-client`
- WSL2 ext4 mirror: `npx prettier --check packages/schemas/src/feature.ts packages/schemas/src/index.ts`

**다음**: 사용자 지시로 PR 머지 후 중지. 이후 재개 시 T-163.

## 2026-06-08 (codex) — T-162 Resend webhook unsigned opt-in

**작업**: PR #74 사후 리뷰 잔존인 Resend webhook fail-open 위험을 닫았다. 기존에는
`PINVI_ENVIRONMENT` 기본값 `development` 때문에 운영 env 누락 시 unsigned webhook이
열릴 수 있었다.

**변경**:

- `apps/api/app/core/config.py`, `apps/api/app/webhooks/resend.py` —
  `PINVI_RESEND_WEBHOOK_ALLOW_UNSIGNED`를 추가하고, secret 없는 webhook은 로컬성 환경에서
  opt-in이 명시된 경우에만 허용한다.
- `apps/api/tests/integration/test_resend_webhook.py` — 기본 development에서도 opt-in 없이는
  `503`, 로컬 opt-in은 허용, production은 opt-in이 켜져도 secret 없으면 `503`인 회귀 테스트.
- `.env.example`, `apps/api/.env.example`, `docs/integrations/resend.md`,
  `docs/api/common.md` — 로컬 unsigned는 명시 opt-in, 운영/스테이징은 secret 필수 정책 반영.

**검증**:

- WSL2 ext4 mirror: `pytest --capture=no -q tests/integration/test_resend_webhook.py`
- WSL2 ext4 mirror: `ruff check app/core/config.py app/webhooks/resend.py tests/integration/test_resend_webhook.py`
- WSL2 ext4 mirror: `mypy --strict app/core/config.py app/webhooks/resend.py`

## 2026-06-08 (claude) — Codex PR 사후 리뷰 2라운드 (#73~#83) + 수렴 확인

**작업**: Codex PR 11건(#73~#83)을 사후 리뷰하고 각 PR에 코멘트 게시. 대부분 직전 라운드
[높음] 후속 T-154~T-161 + 감사 항목(T-137/126/127) 구현이라 "실제로 닫혔는지"를 검증.

**핵심**: 직전 [높음] 9건 **전부 회귀 테스트 동반 수정 확인**(수렴). 이번 라운드 신규
[높음]/차단 0건. 잔존은 [중간]/[낮음] — fail-open 잔존(#74 env 기본값), reset 후 access
15분 창·refresh race(#76), geofence outage 가드(#77), WS grace 슬롯·coupling(#78),
hash-chain head fork(#80) 등. [중간] 8건을 T-162~T-169로 승격.

**산출물**: `docs/reviews/2026-06-08-codex-pr-review.md`(수렴 표 + 잔존 TODO).
검증 메모: #78 초기 "ADR-035 미존재"는 오탐(ADR-035 실재) — 종합에서 정정.

## 2026-06-07 (codex) — T-131 Trip 상세 view 연결

**작업**: 감사 C-05에서 지적된 `trip_view_builder.build_trip_view` dead code를 닫고,
`GET /trips/{trip_id}`를 trip 메타 전용 응답에서 상세 view 응답으로 연결했다.

**변경**:

- `apps/api/app/api/v1/trips.py`, `apps/api/app/services/trip_view_builder.py` —
  상세 GET에서 builder를 호출하고 trip/day/POI tree, companion 목록, share link metadata,
  `broken_feature_count`를 반환한다. kor-travel-map client가 없으면 저장 snapshot으로 fallback한다.
- `apps/api/app/schemas/trip.py`, `packages/schemas/src/trip.ts`,
  `packages/api-client/src/endpoints/trips.ts` — `TripView` 응답 schema와 api-client `get`
  계약을 추가했다.
- `apps/api/tests/integration/test_trips_api.py`,
  `apps/api/tests/integration/test_pois_reorder.py` — 상세 view 구조, share token 원문 비노출,
  POI snapshot day tree 회귀 테스트를 추가했다.
- `docs/api/trips.md`, `docs/resume.md`, `docs/tasks.md` — 상세 응답 shape와 T-131 완료,
  다음 비-kor_travel_mapmap 작업(T-125)을 반영했다.

**검증**:

- WSL2 ext4 mirror: `ruff check app tests/integration/test_trips_api.py tests/integration/test_pois_reorder.py`
- WSL2 ext4 mirror: `mypy --strict app`
- WSL2 ext4 mirror: `npm run typecheck -w @pinvi/schemas`
- WSL2 ext4 mirror: `npm run typecheck -w @pinvi/api-client`
- WSL2 ext4 mirror: `npx prettier --check packages/schemas/src/trip.ts packages/schemas/src/index.ts packages/api-client/src/endpoints/trips.ts`
- WSL2 ext4 mirror: `PATH=/home/digitie/pinvi-workspaces/pinvi-codex/apps/api/.venv/bin:$PATH pytest --capture=no -q tests/integration/test_trips_api.py tests/integration/test_pois_reorder.py`
- NTFS worktree: `git.exe diff --check`
- NTFS worktree: `codegraph sync`

**다음**: T-125 feature_id 문자열화(C-09).

## 2026-06-07 (codex) — T-127 MCP 외부 인터페이스 정본화

**작업**: 감사 A-02/A-06/A-12에서 지적된 MCP 문서 충돌, trip status enum 불일치,
토큰 endpoint 미명세를 닫았다.

**변경**:

- `docs/architecture/mcp-server.md` — ADR-019 외부 MCP 정본으로 read-only 5개 tool을
  유지하고, `list_trips.status` enum을 `draft/planned/in_progress/completed/archived`로
  정합했다. kor-travel-map 검색은 OpenAPI HTTP `GET /features/search` 경유로 명시했다.
- `docs/architecture/mcp-tools.md` — v1 후보 tool 가이드로 격하하고, 외부 MCP 정본은
  `mcp-server.md`임을 명시했다. `pinvi_db_admin`은 외부 MCP 금지로 정리했다.
- `docs/api/users.md`, `docs/api/admin.md`, `docs/runbooks/mcp-server.md`,
  `docs/sprints/SPRINT-6.md`, `docs/decisions.md` — 사용자/admin MCP 토큰 발급·회수
  endpoint를 `/users/me/mcp-tokens`와 `/admin/mcp-tokens` 계열로 정본화했다.
- `docs/resume.md`, `docs/tasks.md` — T-127 완료와 다음 비-kor_travel_mapmap 작업(T-131)을
  반영했다.

**검증**:

- NTFS worktree: `rg -n "draft.*active.*archived|/mcp/tokens|<api-host>|\bMCP_JWT_SECRET\b" docs/architecture/mcp-server.md docs/architecture/mcp-tools.md docs/runbooks/mcp-server.md docs/decisions.md docs/sprints/SPRINT-6.md`
- NTFS worktree: `rg -n "/users/me/mcp-tokens|/admin/mcp-tokens|draft.*planned.*in_progress.*completed.*archived" docs/architecture/mcp-server.md docs/api/users.md docs/api/admin.md docs/runbooks/mcp-server.md docs/decisions.md docs/sprints/SPRINT-6.md`
- NTFS worktree: `git.exe diff --check`
- NTFS worktree: `codegraph sync`

**다음**: T-131 `GET /trips/{id}` 상세 view 연결.

## 2026-06-07 (codex) — T-161 README `/search` 앵커 정합

**작업**: PR #54 사후 리뷰에서 남은 README `GET /search` dangling anchor를 닫았다.

**변경**:

- `docs/api/features.md` — 통합 검색 heading을 `2.7 GET /search`로 단순화해
  `#27-get-search` anchor가 안정적으로 생성되게 했다.
- `README.md` — `GET /search` 링크를 `docs/api/features.md#27-get-search`로 교정했다.
- `docs/kor-travel-map-requirements.md` — 통합 검색 feature 부분의 잘못된 features.md 절
  번호를 §2.7로 교정했다.
- `docs/resume.md`, `docs/tasks.md` — T-161 완료와 다음 비-kor_travel_mapmap 작업(T-127)을
  반영했다.

**검증**:

- NTFS worktree: `rg -n "#27-get-search|features.md §2.7" README.md docs/api/features.md docs/kor-travel-map-requirements.md`
- NTFS worktree: `git.exe diff --check`
- NTFS worktree: `codegraph sync`

**다음**: T-127 MCP 외부 인터페이스 정본화.

## 2026-06-07 (codex) — T-126 POI 생성 경로 단일화

**작업**: 감사 A-01/C-16에서 지적된 POI 생성 경로 이중 표기를 닫았다. v2 정본은
`POST /trips/{trip_id}/pois`이고 `day_index`는 요청 body에 둔다.

**변경**:

- `docs/api/trips.md` — 오래된 `/trips/{trip_id}/days/{day_index}/items` 문서 블록을
  `/trips/{trip_id}/pois` 정본 설명과 예시 payload로 교체했다.
- `packages/api-client/src/endpoints/pois.ts`, `packages/api-client/src/index.ts` —
  create/update/delete/reorder가 모두 `/trips/{tripId}/pois` 계열만 호출하는 `poiApi`를
  추가했다.
- `packages/schemas/src/poi.ts`, `packages/schemas/src/index.ts` — API client가 쓰는
  `PoiUpdate`, `PoiReorderRequest` 타입 export를 추가했다.
- `docs/resume.md`, `docs/tasks.md` — T-126 완료와 다음 비-kor_travel_mapmap 작업(T-161)을
  반영했다.

**검증**:

- WSL2 ext4 mirror: `npm run typecheck -w @pinvi/api-client`
- WSL2 ext4 mirror: `npm run typecheck -w @pinvi/schemas`
- WSL2 ext4 mirror: `prettier --check packages/api-client/src/endpoints/pois.ts packages/api-client/src/index.ts packages/schemas/src/poi.ts packages/schemas/src/index.ts`
- NTFS worktree: `git.exe diff --check`
- NTFS worktree: `codegraph sync`

**다음**: T-161 README 앵커 정합 일괄.

## 2026-06-07 (codex) — T-160 admin 상태+audit 원자성

**작업**: PR #50/#52/#53 사후 리뷰에서 남은 admin 상태 변경과 audit append 사이의
비원자성 위험을 닫았다.

**변경**:

- `apps/api/app/services/admin_audit.py` — `append_admin_audit()`가 자체 commit을 하지 않고
  flush만 수행하도록 바꿔 호출 라우트가 업무 변경과 감사 로그를 단일 트랜잭션으로 묶게 했다.
- `apps/api/app/services/admin_{users,trips,pois}.py` — 상태 변경 서비스의 내부 commit을
  제거하고, 사용자 force verify/disable은 실제 before_state를 반환한다.
- `apps/api/app/api/v1/admin/{users,trips,pois,backup}.py` — 상태 변경 + audit append 후
  한 번만 commit하고, audit-only 경로도 명시 commit한다.
- `apps/api/tests/integration/test_admin_{users,trips,pois}_api.py` — audit 실패 시 사용자
  status/session revoke, trip status/version, POI link status/version이 rollback되는 회귀
  테스트를 추가했다.

**검증**:

- WSL2 ext4 mirror: `ruff check app/services/admin_audit.py app/services/admin_users.py app/services/admin_trips.py app/services/admin_pois.py app/api/v1/admin/users.py app/api/v1/admin/trips.py app/api/v1/admin/pois.py app/api/v1/admin/backup.py tests/integration/test_admin_users_api.py tests/integration/test_admin_trips_api.py tests/integration/test_admin_pois_api.py`
- WSL2 ext4 mirror: `mypy --strict app/services/admin_audit.py app/services/admin_users.py app/services/admin_trips.py app/services/admin_pois.py app/api/v1/admin/users.py app/api/v1/admin/trips.py app/api/v1/admin/pois.py app/api/v1/admin/backup.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/integration/test_admin_users_api.py tests/integration/test_admin_trips_api.py tests/integration/test_admin_pois_api.py`

**다음**: T-126 POI 생성 경로 단일화 또는 T-161 README 앵커 정합 일괄.

## 2026-06-07 (codex) — T-159 money 응답 Zod 타입 정합

**작업**: PR #67 사후 리뷰에서 남은 `Decimal` 응답과 프론트 Zod schema 불일치를 닫았다.

**변경**:

- `packages/schemas/src/common.ts` — Pydantic `Decimal` JSON 응답용
  `NonNegativeDecimalStringSchema`를 추가했다.
- `packages/schemas/src/poi.ts` — `PoiResponseSchema.budget_amount` /
  `actual_amount`를 nonnegative decimal string으로 정합했다.
- `packages/schemas/src/notice-plan.ts` — `NoticePoiSchema.budget_amount`를 같은 응답
  schema로 정합했다.
- `packages/schemas/src/index.ts`, `docs/resume.md`, `docs/tasks.md` — 공용 export와
  T-159 완료를 반영했다.

**검증**:

- WSL2 ext4 mirror: `npm run typecheck -w @pinvi/schemas`
- WSL2 ext4 mirror: `vite-node` 일회성 Zod parse 검증
- WSL2 ext4 mirror: `prettier --check` (schema 파일)
- NTFS worktree: `git.exe diff --check`
- NTFS worktree: `codegraph sync`

**다음**: T-160 admin 상태변경 status+audit 단일 트랜잭션 또는 T-126 POI 생성 경로 단일화.

## 2026-06-07 (codex) — T-158 Trip WebSocket guard

**작업**: PR #63 사후 리뷰에서 남은 WebSocket 가용성 위험(rate limit 없음,
`presence.cursor` fan-out 증폭, 느린 peer backpressure, connection cap 부재)을 닫았다.

**변경**:

- `apps/api/app/api/v1/ws.py` — client message rate limit(초당 5/분당 60), 초과 시
  `error RATE_LIMITED` 후 close `4429`, `presence.cursor` 좌표 range 검증과 canonical
  `longitude`/`latitude` broadcast를 추가했다.
- `apps/api/app/services/realtime_broker.py` — trip/process connection cap과 broadcast
  send timeout을 추가해 느린 peer를 stale connection으로 제거한다.
- `apps/api/tests/{unit,integration}` — broker cap/timeout, WebSocket rate-limit close,
  connection cap reject, cursor 검증 회귀 테스트를 추가했다.
- `docs/api/websocket.md`, `docs/architecture/websocket-broker.md`,
  `docs/resume.md`, `docs/tasks.md` — 운영 환경변수와 close code를 반영했다.

**검증**:

- WSL2 ext4 mirror: `ruff check app/core/config.py app/api/v1/ws.py app/services/realtime_broker.py tests/unit/test_realtime_broker.py tests/integration/test_ws_trip_channel.py`
- WSL2 ext4 mirror: `mypy --strict app/core/config.py app/api/v1/ws.py app/services/realtime_broker.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/unit/test_realtime_broker.py tests/integration/test_ws_trip_channel.py`

**다음**: T-159 응답 money 필드 Zod 타입 정합 또는 T-126 POI 생성 경로 단일화.

## 2026-06-07 (codex) — T-157 geofence fallback 발신 검증

**작업**: FastAPI geofence fallback이 `CF-IPCountry`만 신뢰하면 직접 접근에서
`CF-IPCountry: KR` spoof로 우회할 수 있던 PR #60 사후 리뷰 후속을 닫았다.

**변경**:

- `apps/api/app/core/config.py`, `apps/api/.env.example` — trusted proxy shared secret
  header 설정(`PINVI_GEOFENCE_TRUSTED_PROXY_*`)을 추가했다.
- `apps/api/app/middleware/geofence.py` — strict 모드에서 shared secret proxy header가
  맞을 때만 country header를 신뢰하고, 누락/오류는 `UNKNOWN`으로 처리한다.
- `apps/api/tests/unit/test_geofence_middleware.py` — KR 허용/US 차단은 trusted proxy
  header가 있을 때만 통과하고, 직접 spoof와 wrong secret은 451 UNKNOWN으로 차단됨을 검증한다.
- `docs/runbooks/korea-only.md`, `docs/architecture/korea-only-policy.md`,
  `docs/resume.md`, `docs/tasks.md` — 운영 secret 주입과 T-157 완료를 반영했다.

**검증**:

- WSL2 ext4 mirror: `ruff check app/core/config.py app/middleware/geofence.py tests/unit/test_geofence_middleware.py`
- WSL2 ext4 mirror: `mypy --strict app/core/config.py app/middleware/geofence.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/unit/test_geofence_middleware.py`

**다음**: T-126 POI 생성 경로 단일화 또는 T-158 WebSocket rate limit/cursor 증폭 차단.

## 2026-06-07 (codex) — T-156 비밀번호 재설정 session 폐기 보강

**작업**: 비밀번호 재설정 후 기존 refresh session이 남으면 탈취 세션이 계속 유효할 수
있다는 PR #71 사후 리뷰 후속을 닫았다.

**변경**:

- `apps/api/app/services/auth_session.py` — 현재 트랜잭션 안에서 사용자 active session을
  일괄 폐기하는 `revoke_active_user_sessions` helper를 추가했다.
- `apps/api/app/services/user_registration.py` — password reset 성공 시 helper로 기존
  active refresh session을 모두 revoke한다.
- `apps/api/tests/integration/test_password_reset_flow.py` — 기존 active session 2개가 모두
  revoked 되고 reset 완료 후 새 session 1개만 active인 회귀 테스트로 강화했다.
- `docs/resume.md`, `docs/tasks.md` — T-156 완료를 반영했다.

**검증**:

- WSL2 ext4 mirror: `ruff check app/services/auth_session.py app/services/user_registration.py tests/integration/test_password_reset_flow.py`
- WSL2 ext4 mirror: `mypy --strict app/services/auth_session.py app/services/user_registration.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/integration/test_password_reset_flow.py`

**다음**: T-126 POI 생성 경로 단일화 또는 T-157 geofence fallback 발신 검증.

## 2026-06-07 (codex) — T-155 Admin access_reason URL 로깅 제거

**작업**: Admin 사용자 상세의 PII reveal 사유가 `access_reason` query string으로 전송돼
nginx/proxy/browser history에 남을 수 있던 PR #50 사후 리뷰 후속을 닫았다.

**변경**:

- `apps/api/app/api/v1/admin/users.py` — PII reveal은
  `POST /admin/users/{user_id}/reveal-pii` + JSON body 사유로 분리하고, GET
  `?reveal=true` misuse는 `422`로 닫는다.
- `packages/api-client/src/endpoints/admin.ts`,
  `apps/web/e2e/admin-users.e2e.ts` — reveal reason을 URL query가 아니라 POST body로
  전송/검증한다.
- `apps/api/tests/integration/test_admin_users_api.py` — query reason이 422로 거부되고
  body reason만 audit에 저장되는 케이스를 추가했다.
- `docs/api/admin.md`, `docs/resume.md`, `docs/tasks.md` — T-155 완료와 body-only
  계약을 반영했다.

**검증**:

- WSL2 ext4 mirror: `ruff check app/api/v1/admin/users.py tests/integration/test_admin_users_api.py`
- WSL2 ext4 mirror: `mypy --strict app/api/v1/admin/users.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/integration/test_admin_users_api.py`
- WSL2 ext4 mirror: `npm run typecheck --workspaces --if-present`

**다음**: T-126 POI 생성 경로 단일화 또는 T-156 비밀번호 재설정 시 기존 refresh session 폐기.

## 2026-06-07 (codex) — T-154 Resend webhook fail-closed 보강

**작업**: PR #70 사후 리뷰에서 재오픈된 C-22를 닫았다. Resend webhook secret이 없는
운영성 환경은 서명 검증을 건너뛰지 않고 `503`으로 닫으며, `whsec_` secret은 표준
base64만 허용한다.

**변경**:

- `apps/api/app/webhooks/resend.py` — dev/test/local만 unsigned webhook을 허용하고,
  그 외 환경의 secret 미설정/형식 오류는 `WEBHOOK_SIGNATURE_NOT_CONFIGURED`로
  fail-closed한다. signature mismatch는 기존대로 `401 WEBHOOK_SIGNATURE_INVALID`.
- `apps/api/tests/integration/test_resend_webhook.py` — 운영 secret 미설정 차단,
  표준 base64 secret 성공, URL-safe secret config 차단을 검증한다.
- `docs/integrations/resend.md`, `docs/api/common.md`, `docs/resume.md`,
  `docs/tasks.md` — C-22 재오픈 후속과 운영 fail-closed 계약을 반영했다.

**검증**:

- WSL2 ext4 mirror: `ruff check app/webhooks/resend.py tests/integration/test_resend_webhook.py`
- WSL2 ext4 mirror: `mypy --strict app/webhooks/resend.py`
- WSL2 ext4 mirror: `pytest --capture=no -q tests/integration/test_resend_webhook.py`

**다음**: T-126 POI 생성 경로 단일화 또는 T-155 admin `access_reason` PII URL 제거.

## 2026-06-07 (codex) — T-137 curated trip plan 스키마 정본화

**작업**: ADR-029의 `notice_plans` 명칭 충돌 결정을 실제 ORM/Alembic/문서에
반영했다. 추천 여행 템플릿은 `curated_*` 계열로 분리하고, `app.notice_plans`는
운영 공지(system notice) 전용으로 남긴다.

**변경**:

- `apps/api/app/models/curated_plan.py`,
  `apps/api/app/models/{notice_plan,attachment}.py` — `CuratedTripPlan`,
  `CuratedPlanPoi`, `CuratedPlanAttachment`를 정본 ORM으로 두고 legacy notice import/
  property alias를 유지했다.
- `apps/api/alembic/versions/20260607_0011_curated_trip_plans.py` —
  `notice_plans` / `notice_pois` / `plan_poi_attachments`를 `curated_trip_plans` /
  `curated_plan_pois` / `curated_plan_attachments`로 rename한다.
- `apps/api/app/services/notice_plan.py`, `apps/api/app/api/v1/notice_plans.py` —
  내부 조회/복사는 curated ORM 필드를 쓰고 `/notice-plans` 응답 필드는 기존
  `notice_plan_id` / `notice_poi_id` alias를 유지한다.
- `apps/api/app/schemas/storage.py`, `packages/schemas/src/storage.ts` — 첨부 purpose와
  response 필드를 `curated_*`로 정본화했다.
- 문서: ADR-013/029, notice-plans architecture/API, storage/admin API,
  data-model/postgres-schema, conventions, file-storage runbook, Sprint 2, resume/tasks.

**검증**:

- WSL2 ext4 mirror: ruff / mypy / notice-plan copy integration tests
- WSL2 ext4 mirror: alembic upgrade head smoke
- WSL2 ext4 mirror: `npm run typecheck --workspaces --if-present`
- NTFS worktree: `git diff --check`

**다음**: T-126 POI 생성 경로 단일화(`/trips/{id}/pois` 정본).

## 2026-06-07 (claude) — Codex PR 사후 리뷰 20건 + 긴급성 종합

**작업**: Codex가 올린 머지 완료 PR 20건(#50, #52~#65, #67~#71)을 각 PR diff + 실제
코드 + 2026-06-06 감사와 대조해 사후 리뷰하고, 각 PR에 "리뷰 결과" 코멘트를 게시했다.

**핵심 발견**: 감사 백로그 대부분이 실구현으로 닫혔으나, 보안/가용성 PR에서 잔존 결함 확인.

- **#70(T-136 resend)**: C-22 **미완결** — secret 미설정 fail-open + `_decode_svix_secret`
  base64 altchars 버그(운영 서명 전부 mismatch).
- **#71(T-134 auth refresh)**: 비밀번호 재설정이 기존 session 미폐기.
- **#60(T-142 geofence)**: header spoof + nginx 강등 우회.
- **#63(T-128 WS)**: rate limit·backpressure 부재(DoS).
- **#67(T-140 budget)**: 응답 money Zod 타입 깨짐.
- **#50/#52/#53 admin**: status+audit 비원자성.

**산출물**: `docs/reviews/2026-06-07-codex-pr-review.md`(긴급성순 통합 TODO + PR별 표).
[높음] 9건을 T-154~T-161로 backlog 승격(`docs/tasks.md`).

## 2026-06-07 (codex) — T-134 auth refresh/session 영속화

**작업**: `pinvi_refresh` cookie가 opaque token으로 내려가지만 DB에 저장되지 않아
`POST /auth/refresh`와 서버 측 세션 폐기가 불가능하던 C-14 감사 항목을 구현했다.

**변경**:

- `apps/api/app/services/auth_session.py`, `apps/api/app/core/session_cookies.py` —
  refresh token SHA-256 hash 저장, refresh rotation, revoke, cookie 세팅/삭제 helper를
  추가했다.
- `apps/api/app/api/v1/auth.py` — login / verify-email / password reset 성공 시
  `app.user_sessions` row를 발급하고, `POST /auth/refresh`와 `POST /auth/logout`을
  구현했다.
- `apps/api/app/api/v1/oauth.py` — Google OAuth callback 성공 시에도 refresh session
  row를 저장하게 했다. Naver/Kakao는 계속 future provider다.
- `packages/api-client/src/endpoints/auth.ts` — refresh 응답 schema를 `AuthUser`로
  맞추고 logout은 204 no-content helper를 사용하게 했다.
- `apps/api/tests/integration/test_auth_sessions.py`,
  `apps/api/tests/integration/test_oauth_google.py` — 세션 저장, refresh rotation,
  만료/폐기 거부, logout revoke, OAuth callback session 저장을 검증한다.
- `docs/api/{auth,common}.md`, `docs/{data-model,postgres-schema,resume,tasks}.md` —
  refresh rotation 계약과 T-134 완료, 다음 후보 T-137을 반영했다.

**검증**:

- WSL2 ext4 mirror: ruff / mypy
- WSL2 ext4 mirror: auth session + OAuth integration tests

**다음**: T-137 notice/curated-plan 스키마 정본화.

## 2026-06-07 (codex) — T-136 Resend webhook Svix 서명 검증

**작업**: `PINVI_RESEND_WEBHOOK_SECRET`이 설정된 운영 환경에서 Resend webhook이
서명 없이 email 상태를 갱신할 수 있던 Sprint 2 임시 구현을 실제 Svix 검증으로
교체했다.

**변경**:

- `apps/api/app/webhooks/resend.py` — JSON 파싱 전 raw body 기준으로
  `svix-id`/`svix-timestamp`/`svix-signature`를 검증한다. `whsec_` secret을 HMAC key로
  쓰고, `id.timestamp.payload` HMAC-SHA256 `v1` signature와 timestamp 300초 허용
  오차를 확인한다. 실패 시 `401 WEBHOOK_SIGNATURE_INVALID`.
- `apps/api/tests/integration/test_resend_webhook.py` — 서명 비활성 dev mode 기존
  동작, 정상 서명 delivered 갱신, 헤더 누락/서명 불일치/오래된 timestamp 거부를
  검증한다.
- `docs/integrations/resend.md`, `docs/api/common.md`, `docs/resume.md`,
  `docs/tasks.md` — Resend webhook 검증 계약과 T-136 완료, 다음 비의존 후보 T-134를
  반영했다.

**검증**:

- WSL2 ext4 mirror: ruff / mypy
- WSL2 ext4 mirror: `pytest --capture=no tests/integration/test_resend_webhook.py`

**다음**: T-134 `POST /auth/refresh` + `user_sessions` 영속화.

## 2026-06-07 (codex) — T-141 trip↔지역 구조적 연결

**작업**: D-11 감사 항목의 `region_hint` 자유텍스트 한계를 줄이기 위해 Pinvi
자체 trip metadata에 구조화 지역 키를 추가했다.

**변경**:

- `apps/api/app/models/trip.py`,
  `apps/api/alembic/versions/20260606_0010_trip_primary_region.py` — `app.trips`에
  `primary_region_code`/`primary_region_source`와 code/source pair 제약, region index를
  추가했다.
- `apps/api/app/schemas/trip.py`, `apps/api/app/services/trip.py`,
  `apps/api/app/api/v1/trips.py` — Trip create/update/response가 수동 region code를
  저장하고 source를 `manual`로 관리하게 했다.
- `apps/api/app/services/poi.py` — POI 생성 시 `feature_snapshot`의 region code가 있으면
  비어 있는 trip primary region을 `poi_snapshot`으로 자동 보강한다.
- Admin API/schema와 `packages/schemas`, web/admin mock·표시 fallback을 구조화 지역
  필드에 맞췄다.
- `apps/api/tests/integration/{test_trips_api.py,test_pois_reorder.py}` — 수동 region
  round-trip/validation/null clear와 POI snapshot 기반 자동 보강을 검증한다.
- `docs/api/{trips,admin}.md`, `docs/{data-model,postgres-schema,resume,tasks}.md` —
  T-141 완료와 다음 비의존 후보 T-136을 반영했다.

**검증**:

- WSL2 ext4 mirror: ruff / mypy /
  `test_trips_api.py test_pois_reorder.py`
- WSL2 ext4 mirror: `npm run typecheck --workspaces --if-present`
- WSL2 ext4 mirror: prettier check (`packages/schemas`, admin/trip TSX/e2e)
- NTFS worktree: `git diff --check`

**다음**: T-136 Resend webhook Svix 서명 검증.

## 2026-06-07 (codex) — PR 리뷰 모니터 MCP 알림 보강

**작업**: PR 모니터가 5분 cron처럼 보이지만 실제 GitHub schedule 실행 간격이
25~30분대로 밀리고, 새 commit(`synchronize`)에는 즉시 반응하지 않는 점을 보강했다.
`kor-travel-map`식 MCP 진입을 PR reminder 본문에 넣고, 모니터 로직을 로컬/Actions
공용 Python 스크립트로 단일화했다.

**변경**:

- `scripts/pr_review_monitor.py` — 열린 PR 또는 지정 PR의 최신 head SHA marker를
  확인하고 없으면 MCP 기반 리뷰 알림 댓글을 남긴다.
- `.github/workflows/codex-pr-review.yml` — `reopened` / `synchronize` 이벤트 추가,
  공용 스크립트 실행으로 변경.
- `.github/workflows/codex-pr-monitor.yml` — GitHub Script matrix 로직 제거,
  공용 스크립트로 열린 PR 전체를 보정 감시.
- 문서: workflow index, Sprint 4 PR review runbook, agent-guide, ADR-021 amendment,
  resume/tasks 갱신.

**검증**: `gh` 기준 현재 열린 PR은 0개. 스크립트 dry-run / py_compile / YAML parse /
`git diff --check` 통과.

## 2026-06-07 (claude) — Telegram 완료 알림 MCP 도입 (모든 agent)

**작업**: kor-travel-map PR #229 패턴을 미러해 Pinvi 모든 agent worktree에서 PR 후
Telegram 완료 알림을 보낼 수 있게 했다. GitHub Actions secret/워크플로 없이
worktree 로컬 credential + MCP로 처리(T-062 0-secret 정책 유지).

**변경**:

- `scripts/mcp_telegram_start.py` — `.env.mcp-telegram`(gitignore) 로드 후
  `mcp-telegram` 실행하는 wrapper.
- `claude.json` / `.codex/config.toml` / `.gemini/mcp.json` / `antigravity.json` —
  각 agent worktree `cwd`로 `mcp-telegram` MCP 서버 등록.
- `.gitignore` — `.env.mcp-telegram` 무시. `.env.mcp-telegram.example` 템플릿 추가.
- 문서: `AGENTS.md`/`CLAUDE.md`/`SKILL.md` "Telegram 완료 알림 MCP" 정책(ADR-016 동기),
  `docs/runbooks/codegraph-worktrees.md` §3.7 셋업(모든 agent),
  `docs/agent-workflow.md` §5 발송 시점.

**검증**: wrapper `version`/JSON·TOML parse/py_compile OK. `mcp-telegram` v0.1.11 +
사용자 전역 세션(`~/.local/state/mcp-telegram/session.session`, kor-travel-map 로그인
재사용)으로 **실제 전송 성공**(Saved Messages, 사용자 수신 확인). `.env.mcp-telegram`은
gitignore되어 tracked secret 없음.

## 2026-06-06 (codex) — T-140 여행 예산/currency + copy 흐름 정합

**작업**: 감사 D-10 범위의 POI 예산/currency domain과 추천 plan copy 보존 흐름을
구현/검증했다.

**변경**:

- `apps/api/app/models/{poi,notice_plan}.py`,
  `apps/api/alembic/versions/20260606_0009_budget_constraints.py` — 금액 nonnegative와
  currency 대문자 3글자 check constraint를 추가했다.
- `apps/api/app/schemas/{poi,notice}.py`, `packages/schemas/src/{poi,notice-plan}.ts`
  — API/Zod schema에 같은 validation을 반영했다.
- `apps/api/app/services/poi.py`, `apps/api/app/api/v1/pois.py` — POI 생성 시
  `planned_arrival_at`, `planned_departure_at`, `budget_amount`, `actual_amount`,
  `currency`, `user_url`을 실제 저장하도록 연결하고 PATCH currency 변경을 허용했다.
- `apps/api/app/services/notice_plan.py` — 추천 plan seed/copy helper가
  `budget_amount`, `currency`, `user_url`, custom marker를 보존하게 했다.
- `apps/api/tests/integration/{test_pois_reorder.py,test_notice_plan_copy.py}` — 예산
  round-trip, 음수 예산 거부, 추천 plan budget/currency 복사를 검증한다.
- `docs/api/{pois,notice-plans}.md`, `docs/{data-model,postgres-schema}.md` — 예산/
  currency 계약과 copy 보존 규칙을 최신화했다.
- `docs/resume.md`, `docs/tasks.md` — T-140 완료와 다음 비의존 후보 T-141을 반영했다.

**검증**:

- WSL2 ext4 mirror: ruff / mypy /
  `test_pois_reorder.py test_notice_plan_copy.py`
- WSL2 ext4 mirror: `npm run typecheck --workspaces --if-present`
- WSL2 ext4 mirror: prettier check (`packages/schemas/src/{poi,notice-plan}.ts`)

**다음**: T-141 trip↔지역 구조적 연결(POI 좌표 유도 or region code).

## 2026-06-06 (codex) — T-139 동반자 초대/댓글/visibility 정합 보강

**작업**: 감사 D-06 범위의 동반자 초대 엔드포인트 부재와
`share_links.visibility='comment'` 대비 댓글 모델/API 부재를 정리했다.

**변경**:

- `apps/api/app/services/trip.py`, `apps/api/app/api/v1/trips.py` — owner-only
  동반자 초대/삭제, 기존 user 이메일 매칭, 중복 초대 방지, 공유 토큰 owner-only 경계,
  로그인 사용자 댓글 조회/작성/삭제를 구현했다.
- `apps/api/app/services/email_service.py` — `trip_invite` email_queue 적재 helper와
  HTML 렌더링을 추가했다.
- `apps/api/app/models/comment.py`, `apps/api/alembic/versions/20260606_0008_trip_comments.py`
  — `app.trip_comments` 테이블, index, updated_at trigger를 추가했다.
- `apps/api/tests/integration/test_trips_api.py` — 기존 user 초대 매칭 + outbox, 동반자
  권한 차단, 동반자 댓글 작성 + owner 삭제 흐름을 검증한다.
- `packages/schemas`, `packages/api-client` — companion/comment/share link schema와
  trip API client 메서드를 추가했다.
- `docs/api/trips.md`, `docs/postgres-schema.md`, `docs/data-model.md` — companion,
  share link, comment 계약과 `comment` visibility 의미를 최신화했다.
- `docs/resume.md`, `docs/tasks.md` — T-139 완료와 다음 비의존 후보 T-140을 반영했다.

**검증**:

- WSL2 ext4 mirror: ruff / mypy / `test_trips_api.py`
- WSL2 ext4 mirror: `npm run typecheck --workspaces --if-present`

**다음**: T-140 여행 예산(budget/currency) 도메인 + 복사 흐름.

## 2026-06-06 (codex) — T-138 사용자/보안 스키마 보강

**작업**: 감사 D-02/D-03 범위의 `users` 문서 drift와 PIPA 침해 대응 테이블 누락을
정리했다.

**변경**:

- `apps/api/app/models/security.py` — `SecurityIncident` 모델을 추가했다.
- `apps/api/alembic/versions/20260606_0007_security_incidents.py` —
  `app.security_incidents` 테이블, status/severity index, updated_at trigger를 추가했다.
- `apps/api/tests/integration/test_security_incidents_schema.py` — Alembic 적용 후 모델
  round-trip과 index 존재를 검증한다.
- `docs/postgres-schema.md`, `docs/data-model.md` — 실제 `users` 모델/마이그레이션의
  `password_hash`, `nickname`, demographic 선택 컬럼, `email_status` 등을 반영했다.
- `docs/compliance/pipa.md` — `security_incidents` foundation 완료와 후속 CPO 알림을
  분리했다.
- `docs/resume.md`, `docs/tasks.md` — T-138 완료와 다음 비의존 후보 T-139를 반영했다.

**검증**:

- WSL2 ext4 mirror: ruff / mypy / `test_security_incidents_schema.py`
- NTFS worktree: `git diff --check`, CodeGraph sync

**다음**: T-139 동반자 초대 흐름 + 댓글 모델/`visibility` 정리.

## 2026-06-06 (codex) — T-128 실시간 협업 백엔드 설계 + WS 계층

**작업**: Sprint 5 실시간 협업의 kor-travel-map 비의존 backend slice를 구현했다.

**변경**:

- `docs/decisions.md` ADR-035 — Trip WebSocket은 단일 프로세스 in-memory broker로
  시작하고, 다중 worker fan-out/durable replay는 후속 ADR로 분리했다.
- `apps/api/app/services/realtime_broker.py` — trip별 connection set, presence,
  JSON envelope broadcast, 테스트 reset/count helper를 추가했다.
- `apps/api/app/api/v1/ws.py` — `WS /ws/trips/{trip_id}` 인증(cookie/query token),
  trip 권한 확인, heartbeat/cursor/error 수신 루프를 추가했다.
- `apps/api/app/api/v1/{trips,pois}.py` — Trip/POI mutation 성공 후 `trip.updated`,
  `poi.created/updated/deleted/reordered` 이벤트를 publish한다.
- `docs/architecture/websocket-broker.md`, `docs/api/websocket.md` — broker 결정,
  close code, presence/broadcast 범위와 구현 체크리스트를 최신화했다.
- `docs/resume.md`, `docs/tasks.md` — T-128 완료와 다음 비의존 후보 T-138을 반영했다.

**검증**:

- WSL2 ext4 mirror: ruff / mypy / realtime broker unit test / WS integration test /
  Trip·POI 기존 통합 테스트
- NTFS worktree: `git diff --check`

**다음**: T-138 `users` 누락 컬럼 + `security_incidents` 테이블 추가.

## 2026-06-06 (codex) — T-145 backup schema-swap 확정

**작업**: 감사 D-19 범위의 Backup/Restore 핫스왑 정책을 Odroid M1S/N150 단일 노드
예산에 맞춰 정리했다.

**변경**:

- `docs/decisions.md` ADR-022 — 신규 DB instance 방식을 폐기하고, 동일 Postgres
  database 안의 `app_restore_<ts>` → `app` schema-swap으로 확정했다.
- `docs/architecture/backup-restore.md`, `docs/runbooks/backup-restore.md` — precheck,
  restore schema 준비, validation, write drain, schema rename, rollback, previous schema
  retention(N150 7일 / Odroid 24시간)을 문서화했다.
- `docs/sprints/SPRINT-6.md` — T-111 산출물/시나리오를 schema-swap 기준으로 정정했다.
- `apps/web/app/(admin)/admin/backup/page.tsx` — Restore placeholder를 신규 DB/DB URL
  cut-over가 아니라 schema-swap future workflow로 고쳤다.
- `docs/resume.md`, `docs/tasks.md` — T-145 완료와 다음 비의존 후보 T-128을 반영했다.

**검증**:

- NTFS worktree: stale 신규 DB/DATABASE_URL cut-over 표현 검색, `git diff --check`
- WSL2 ext4 mirror: Web typecheck

**다음**: T-128 실시간 협업 백엔드 설계 + WS 계층.

## 2026-06-06 (codex) — T-144 여행/장소 검색 UX + 내보내기 설계

**작업**: 감사 D-16/D-17 범위의 사용자 여행 검색, 장소 검색 drawer, PDF/GPX/print
내보내기 설계를 문서화했다.

**변경**:

- `docs/api/trips.md` — `GET /trips` 검색 파라미터(`q`, bucket/status/date/sort)와
  `exports/print-data`, `exports/gpx`, `exports/pdf` 계약을 추가했다.
- `docs/api/features.md` — 장소 검색을 실제 경로 `GET /features/search`로 분리하고,
  통합 `GET /search`는 T-129 future bucket 설계로 정리했다.
- `docs/architecture/frontend.md`, `docs/spec/v8/03-frontend.md` — Trip search bar,
  place search drawer, export menu, print route 책임과 kor-travel-map unavailable UX를
  문서화했다. Naver/Kakao 검색 fallback은 쓰지 않는다.
- `docs/api/common.md`, `docs/api/README.md`, `docs/spec/v8/02-backend.md` — rate limit,
  인덱스, SPEC 적용 노트를 같은 계약으로 맞췄다.
- `docs/resume.md`, `docs/tasks.md` — T-144 완료와 다음 비의존 후보 T-145를 반영했다.

**검증**:

- NTFS worktree: 문서 stale pattern 검색, `git diff --check`

**다음**: T-145 backup 핫스왑 동일호스트 schema-swap 확정.

## 2026-06-06 (codex) — T-142 geofence/admin 정합

**작업**: 감사 D-13/D-24 범위의 geofence admin 우회와 nginx GeoIP2 계층 과잉 표현을
정리했다.

**변경**:

- `apps/api/app/middleware/geofence.py` — KR/우회 path는 그대로 빠르게 통과시키고,
  KR 외 또는 strict unknown 차단 후보일 때만 access token `sub`로 `app.users.roles`를
  조회해 admin/operator/cpo 우회를 판단하도록 변경했다. token `roles` claim은 더 이상
  신뢰하지 않는다.
- `apps/api/tests/unit/test_geofence_middleware.py` — DB-role resolver 기반 admin 우회와
  token `roles` claim 단독 우회 차단 회귀 테스트를 추가했다.
- `docs/architecture/korea-only-policy.md`, `docs/runbooks/korea-only.md` — 단일
  Cloudflare Tunnel 기본 운영은 Cloudflare WAF + FastAPI fallback이며, nginx GeoIP2는
  별도 공개 edge가 있을 때의 선택 계층으로 정리했다.
- `docs/resume.md`, `docs/tasks.md` — T-142 완료와 다음 비의존 후보 T-144를 반영했다.

**검증**:

- WSL2 ext4 mirror: ruff / mypy / geofence unit test
- NTFS worktree: stale token role claim·nginx 3중 필수 표현 검색, `git diff --check`

**다음**: T-144 여행/장소 검색 UX + 내보내기(PDF/GPX/print) 설계.

## 2026-06-06 (codex) — T-147 잔여 문서 정정

**작업**: 감사 D-23/D-25 범위의 KASI rise/set 재계산 정책과 Gemini 문서 SQL 문법을
정리했다.

**변경**:

- `docs/integrations/kasi.md`, `docs/api/pois.md` — POI rise/set은 생성 당시
  `locdate`/좌표 snapshot 기준 1회 저장하며, 날짜/좌표 변경 시 자동 재조회하지 않는다고
  명시했다. 명시적 refresh action은 후속 PR 대상이다.
- `docs/integrations/gemini.md` — partial unique index를 table constraint가 아니라
  `CREATE UNIQUE INDEX ... WHERE deleted_at IS NULL` PostgreSQL 문법으로 정정했다.
- `docs/resume.md`, `docs/tasks.md` — T-147 완료와 다음 비의존 후보 T-142를 반영했다.

**검증**:

- NTFS worktree: `rg`로 미결 rise/set 문구와 invalid inline partial unique 문법 검색
- NTFS worktree: `git diff --check`

**다음**: T-142 geofence admin 우회 RBAC 소스 정정 + nginx 티어 정리.

## 2026-06-06 (codex) — T-143 지도/소셜 문서 정정

**작업**: 감사 D-15/D-21/D-22 범위의 지도 클라이언트, 소셜 로그인 provider,
kor-travel-geo geocoding 경계 문서 드리프트를 정리했다.

**변경**:

- `docs/architecture/frontend.md` — `apps/web/lib`의 폐기된 지도 어댑터 표현을
  `maplibre-vworld`로 바꾸고, 카카오맵 약관 메모가 ADR-015로 superseded됐음을 명시했다.
- `docs/architecture/map-marker-design.md` — 로그인 화면 OAuth 버튼 예시를 Google 하나로
  축소하고 Naver/Kakao는 T-122 전까지 만들지 않는다고 명시했다.
- `docs/integrations/README.md`, `docs/data-sources/README.md` — 현재 직접 OAuth
  provider는 Google이며, 주소/행정구역/geocoding은 `kor-travel-geo` v2 REST 직접
  호출임을 반영했다.
- `docs/architecture/mcp-tools.md` — in-process geocoding 호출 표현을 v2 REST 호출
  기준으로 정정했다.

**검증**:

- NTFS worktree: stale Kakao/Naver/social/kor-travel-geo 표현 검색
- NTFS worktree: `git diff --check`

**다음**: T-147 잔여 문서 정정. kor-travel-map feature read는 계속 T-066 대기.

## 2026-06-06 (codex) — T-151 미기록 ADR 백필

**작업**: Sprint 문서에 placeholder로 남아 있던 인증 토큰 / Admin RBAC / Admin audit
chain 결정을 현재 구현 기준으로 ADR에 박았다.

**변경**:

- `docs/decisions.md` — ADR-032(access JWT + httpOnly cookie), ADR-033(`users.roles[]`
  Admin RBAC), ADR-034(Admin audit hash chain)를 추가하고 다음 신규 ADR을 ADR-035로
  갱신했다.
- `CLAUDE.md`, `docs/sprints/SPRINT-1.md`, `SPRINT-2.md`, `SPRINT-3.md`,
  `SPRINT-5.md`, `SPRINT-6.md` — ADR 번호/후속 후보/구현 기준을 최신화했다.
- `docs/resume.md`, `docs/tasks.md` — T-151 완료와 다음 비의존 후보 T-143을 반영했다.

**검증**:

- NTFS worktree: `rg`로 Sprint/resume/decisions의 `ADR-NNN`, stale ADR-032/T-151 포인터 확인
- NTFS worktree: `git diff --check`

**다음**: T-143 지도/소셜 문서 정정. kor-travel-map feature read는 계속 T-066 대기.

## 2026-06-06 (codex) — T-150 계획/추적 문서 정합화

**작업**: 감사 P-04~21 중 T-150 범위의 sprint status, tracking 문서, ADR 참조
드리프트를 최신 main 기준으로 정리했다.

**변경**:

- `docs/sprints/SPRINT-1.md`, `SPRINT-3.md`, `SPRINT-4.md` 헤더 상태를 merged /
  in progress 기준으로 정정하고, 잘못 배정됐던 Sprint 1 ADR 참조를 실제 ADR 번호와
  T-151 백필 대상으로 분리했다.
- `docs/sprints/SPRINT-5.md`의 Pinvi ETL provider asset 계획을 ADR-026/T-210c
  경계에 맞춰 `app` schema 소유 job만 남기고, feature/provider 적재는 kor-travel-map
  책임으로 정리했다.
- `docs/sprints/README.md` 관련 ADR 목록을 ADR-031까지 확장했다.
- `docs/resume.md`의 stale ADR 후보를 T-151/T-148 후속으로 재분류하고, 박힌 ADR
  목록을 ADR-031까지 갱신했다.
- `docs/tasks.md` 완료/다음 작업/merge history를 최신화했다.

**검증**:

- NTFS worktree: `rg`로 Sprint status / ADR 후보 / T-111 중복 / 보류 `[x]` 혼재
  상태 확인
- NTFS worktree: `git diff --check`

**다음**: T-151 미기록 ADR 백필. kor-travel-map feature read는 계속 T-066 대기.

## 2026-06-06 (codex) — T-149 Gemini 책임 목록 정정

**작업**: ADR-020(`kor-travel-concierge` 별도 repo 분리)에 맞춰, 본 저장소의 현재
책임 목록에 남아 있던 Gemini 직접 통합 표현을 AI companion 호출 계약으로 정정했다.

**변경**:

- `README.md` — 책임/외부 통합 목록에서 Gemini 직접 통합을 제거하고 AI companion
  호출 계약으로 표기했다.
- `AGENTS.md` / `CLAUDE.md` — ADR-016 동기 원칙에 따라 외부 통합 진입 문구를
  AI companion 호출 계약으로 맞췄다.
- `SKILL.md` — DO NOT 항목의 webhook 검증 대상을 Telegram/Resend/AI companion으로
  정리했다.
- `docs/integrations/README.md` — Gemini 문서를 deferred reference로 낮추고,
  AI provider 구현은 `kor-travel-concierge`이 소유한다고 명시했다.

**검증**:

- NTFS worktree: `git diff --check`
- NTFS worktree: stale 책임 표현 검색
  (`외부 통합 .*Gemini`, `Telegram, Gemini`, `Google (OAuth + Gemini)`,
  `Gemini Deep Research (사용자 키) | 4+` 등) — 잔여 없음

**다음**: T-150 계획/추적 문서 정합화. kor-travel-map feature read는 계속 T-066 대기.

## 2026-06-06 (codex) — T-123 문서 정합 일괄 정정

**작업**: 감사 A-14/C-20/C-21/P-10/P-13/P-17/P-18 범위의 저위험 정합 문제를
최신 구현 기준으로 정리했다.

**변경**:

- README/API index에 `GET /search`, `GET /health/external`을 노출하고, OAuth는
  Google만 활성 + Naver/Kakao future provider로 표현을 맞췄다.
- `POST /trips/{trip_id}/share-tokens` URL 생성을 `PINVI_WEB_BASE_URL` 기반으로
  변경하고 통합 테스트를 추가했다.
- feature viewport zoom 하한을 코드/Zod와 같은 5로 문서 정정했다.
- `docs/sprints/SPRINT-4.md`의 dangling `docs/release-plan.md` 링크를 현재 추적
  문서(`sprints/README`, `tasks`, `resume`) 참조로 바꿨다.
- `docs/decisions.md`의 `python-kraddr-map` 오타를 `kor-travel-geo`로 정정했다.
- `docs/agent-guide.md`의 구식 co-author 예시와 잔여 `Restrict force-push` bullet을
  정리했다.
- `docs/tasks.md` merge history에 PR #52/#53을 추가했다.

**검증**:

- WSL2 ext4 mirror:
  `uv run ruff format app/api/v1/trips.py tests/integration/test_trips_api.py`
- WSL2 ext4 mirror:
  `uv run ruff check app/api/v1/trips.py tests/integration/test_trips_api.py`
- WSL2 ext4 mirror: `uv run mypy --strict app`
- WSL2 ext4 mirror: `uv run pytest -s tests/integration/test_trips_api.py -q`
  — 6 passed

**다음**: T-149 Gemini 책임 목록 정정. kor-travel-map feature read는 계속 T-066 대기.

## 2026-06-06 (codex) — T-121 POI Admin 목록/상세/연결 상태 관리

**작업**: kor-travel-map 연계가 필요 없는 admin 후속으로, Pinvi 소유
`app.trip_day_pois` POI 첨부 행의 목록/상세/연결 상태 관리 기능을 구현했다.

**변경**:

- `GET /admin/pois` — `q` 검색(`feature_id`, snapshot JSON, trip 제목, owner email,
  UUID 정확 일치), `trip_id`, `has_broken_link` 필터와 owner 이메일 마스킹을 제공한다.
- `GET /admin/pois/{poi_id}` — feature snapshot, 일정/비용/메모/URL, 추가자 마스킹,
  최근 `admin_audit_log` 10건을 반환한다.
- `PATCH /admin/pois/{poi_id}/link-status` — admin 전용 로컬 연결 상태 변경,
  `access_reason` 필수, `poi.update_link_status` audit 기록.
- `packages/schemas`, `packages/api-client`, Web `/admin/pois` 목록/상세 화면을
  계약에 맞춰 추가했다.
- `apps/api/tests/integration/test_admin_pois_api.py`,
  `apps/web/e2e/admin-pois.e2e.ts` — 검색/마스킹/broken filter/link status audit과
  kor-travel-map 미호출을 검증했다.

**검증**:

- WSL2 ext4 mirror:
  `uv run ruff format app tests/integration/test_admin_pois_api.py`
- WSL2 ext4 mirror:
  `uv run ruff check app tests/integration/test_admin_pois_api.py`
- WSL2 ext4 mirror: `uv run mypy --strict app`
- WSL2 ext4 mirror: `uv run pytest -s tests/integration/test_admin_pois_api.py -q`
  — 4 passed
- WSL2 ext4 mirror:
  `npm run typecheck --workspace packages/schemas`,
  `npm run typecheck --workspace packages/api-client`,
  `npm run typecheck --workspace apps/web`,
  `npm run lint --workspace apps/web`,
  `npm run build --workspace apps/web`
- Windows Playwright runner → WSL dev server:
  `PLAYWRIGHT_BASE_URL=http://<wsl-playwright-host>:9022 ... @playwright/test ... admin-pois.e2e.ts`
  — 2 passed
- WSL2 ext4 mirror: `uv run ruff format --check .`
- NTFS worktree: `git diff --check`

**다음**: T-123 문서 정합 일괄 정정. 구현 feature read와 feature re-link는 계속
kor-travel-map HTTP/OpenAPI 준비 후로 둔다.

## 2026-06-06 (codex) — T-120 여행계획 Admin 목록/상세/상태 관리

**작업**: kor-travel-map 연계가 필요 없는 admin 후속으로, Pinvi 소유 여행계획의
목록/상세/상태 관리 기능을 구현했다.

**변경**:

- `GET /admin/trips` — `q` 검색(제목/지역/owner email 부분 일치, trip_id /
  owner_user_id 정확 일치), `status_filter`, `visibility_filter`, `owner_user_id`
  필터와 day/POI/companion/share count를 제공한다.
- `GET /admin/trips/{trip_id}` — owner 이메일은 마스킹하고, companion/share metadata와
  최근 `admin_audit_log` 10건을 반환한다.
- `PATCH /admin/trips/{trip_id}/status` — admin 전용 상태 변경, `access_reason`
  필수, `trip.update_status` audit 기록.
- `packages/schemas`, `packages/api-client`, Web `/admin/trips` 목록/상세 화면을
  계약에 맞춰 추가했다.
- `apps/api/tests/integration/test_admin_trips_api.py`,
  `apps/web/e2e/admin-trips.e2e.ts` — 검색/마스킹/count/status audit과 kor-travel-map
  미호출을 검증했다.

**검증**:

- WSL2 ext4 mirror:
  `uv run ruff format app tests/integration/test_admin_trips_api.py`
- WSL2 ext4 mirror:
  `uv run ruff check app tests/integration/test_admin_trips_api.py`
- WSL2 ext4 mirror: `uv run mypy --strict app`
- WSL2 ext4 mirror: `uv run pytest -s tests/integration/test_admin_trips_api.py -q`
  — 3 passed
- WSL2 ext4 mirror:
  `npm run typecheck --workspace packages/schemas`,
  `npm run typecheck --workspace packages/api-client`,
  `npm run typecheck --workspace apps/web`,
  `npm run lint --workspace apps/web`,
  `npm run build --workspace apps/web`
- Windows Playwright runner → WSL dev server:
  `PLAYWRIGHT_BASE_URL=http://<wsl-playwright-host>:9022 ... @playwright/test ... admin-trips.e2e.ts`
  — 2 passed

**다음**: T-121 POI Admin 목록/상세/연결 상태 관리. feature re-link는 kor-travel-map
client 준비 후로 두고, 현재는 Pinvi 소유 `trip_day_pois` 영역만 다룬다.

## 2026-06-06 (claude) — T-210c(ADR-045 Phase 6) Pinvi ETL 경계 정합

**작업**: kor-travel-map ADR-045 Phase 6의 T-210c("Pinvi `apps/etl` 레거시 Dagster
이관/삭제") 중 Pinvi가 지금 처리할 수 있는 부분을 수행했다.

**확인**: `apps/etl`은 이미 `app` schema 소유 job만 보유(KASI 특일 asset +
`kasi_poi_rise_set_job` + DB/KASI resource). feature/provider 적재 Dagster 코드는
**없음** → kor-travel-map으로 이관/삭제할 레거시 스켈레톤 자체가 없다(코드 측 T-210c는 N/A).

**변경(문서 phantom 스켈레톤 정합 + 코드 가드)**:

- `docs/architecture/dagster-etl-bridge.md` §2 — 미존재 파일(`sensors.py`,
  `pinvi_kasi_poi_rise_set/telegram_weekly/email_outbox/pii_retention/
location_log_archive`) 나열을 "현재 구현 vs 계획(미구현)"으로 정합. §3.1 asset명을
  `kasi_special_days_daily` → 실제 `pinvi_kasi_special_days`로 정정.
- `docs/runbooks/etl.md` §2 — 동일하게 구현/계획 분리 + T-210c 경계 노트.
- `apps/etl/pinvi/etl/assets/__init__.py` — "feature/provider asset 추가 금지,
  kor-travel-map 소유(ADR-003/026/045 T-210c)" 가드 docstring 추가.
- `docs/tasks.md` — kor-travel-map ADR-045 Phase 6 Pinvi 몫 매핑(T-210b/c 완료,
  T-210d=T-066 대기, T-210e 대기).

## 2026-06-06 (codex) — T-119 회원 관리 Admin 보강

**작업**: kor-travel-map과 무관한 admin 후속으로, 회원 목록 검색과 상세 PII reveal audit
UX를 보강했다.

**변경**:

- `GET /admin/users` — `q` 검색(이메일/닉네임 부분 일치, user_id 정확 일치)과
  `status_filter`를 함께 적용한다.
- `GET /admin/users/{user_id}` — 기본 응답은 이메일을 마스킹하고, `reveal=true` +
  사유가 있을 때만 원본 이메일을 반환하며 `user.reveal_pii` audit을 남긴다.
- `AdminUserDetail` / Web schema / API client — `email_revealed`, `recent_audit`,
  reveal 조회 파라미터를 추가했다.
- `/admin/users` UI — 검색 입력 + 상태 필터 결합 조회를 추가했다.
- `/admin/users/{user_id}` UI — 원본 보기 사유 입력 dialog와 최근 audit 표를 추가했다.
- `apps/api/tests/integration/test_admin_users_api.py`,
  `apps/web/e2e/admin-users.e2e.ts` — 검색/마스킹/reveal audit과 kor-travel-map 미호출을
  검증했다.

**검증**:

- WSL2 ext4 mirror:
  `uv run ruff format app tests/integration/test_admin_users_api.py`
- WSL2 ext4 mirror:
  `uv run ruff check app tests/integration/test_admin_users_api.py`
- WSL2 ext4 mirror: `uv run mypy --strict app`
- WSL2 ext4 mirror: `uv run pytest -s tests/integration/test_admin_users_api.py -q`
  — 2 passed
- WSL2 ext4 mirror:
  `npm run typecheck --workspace packages/schemas`,
  `npm run typecheck --workspace packages/api-client`,
  `npm run typecheck --workspace apps/web`,
  `npm run lint --workspace apps/web`,
  `npm run build --workspace apps/web`
- Windows Playwright runner → WSL dev server:
  `PLAYWRIGHT_BASE_URL=http://<wsl-playwright-host>:9022 ... @playwright/test ... admin-users.e2e.ts`
  — 2 passed

**다음**: T-120 여행계획 Admin 목록/상세/상태 관리.

## 2026-06-06 (codex) — T-118 Google OAuth 계정 매칭 UX

**작업**: kor-travel-map과 무관한 인증 UX 후속으로, Google OAuth의 같은 이메일 자동
연결을 제거하고 명시 연결 안내/충돌 메시지를 보강했다. Naver/Kakao는 계속 T-122
미래 작업으로 둔다.

**변경**:

- `apps/api/app/services/oauth_google.py` — 같은 이메일 로컬 계정이 있으면
  `OAUTH_ACCOUNT_LINK_REQUIRED`를 발생시켜 자동 연결하지 않는다. Google 이메일
  인증 불확실성은 `OAUTH_EMAIL_UNVERIFIED`로 거부한다.
- `apps/api/app/api/v1/oauth.py` — link-mode callback 실패는 `/login`이 아니라
  state의 `return_to`(`/profile`)로 redirect한다.
- `apps/web/app/(auth)/login/page.tsx`, `apps/web/app/(auth)/profile/page.tsx` —
  계정 매칭/연결 충돌 메시지를 code 기반으로 표시한다.
- `apps/api/tests/integration/test_oauth_google.py`,
  `apps/web/e2e/oauth-account-match.e2e.ts` — 자동 연결 금지, profile 충돌 redirect,
  Naver/Kakao 미노출 e2e를 보강했다.
- `docs/api/auth.md`, `docs/integrations/social-login.md`, `docs/tasks.md`,
  `docs/resume.md` — OAuth 매칭 계약과 다음 비의존 후보(T-119)를 반영했다.

**검증**:

- WSL2 ext4 mirror:
  `uv run ruff format app tests/integration/test_oauth_google.py`
- WSL2 ext4 mirror:
  `uv run ruff check app tests/integration/test_oauth_google.py`
- WSL2 ext4 mirror: `uv run mypy --strict app`
- WSL2 ext4 mirror: `uv run pytest -s tests/integration/test_oauth_google.py -q`
  — 18 passed
- WSL2 ext4 mirror:
  `npm run typecheck --workspace apps/web`,
  `npm run lint --workspace apps/web`,
  `npm run build --workspace apps/web`
- Windows Playwright runner → WSL dev server:
  `PLAYWRIGHT_BASE_URL=http://<wsl-playwright-host>:9022 ... @playwright/test ... oauth-account-match.e2e.ts`
  — 2 passed

**다음**: T-119 회원 관리 Admin 보강.

## 2026-06-06 (codex) — T-117 회원가입 약관 동의

**작업**: kor-travel-map과 무관한 가입 UX/컴플라이언스 후보로, 회원가입 단계에서
필수 약관 동의를 받고 `app.user_consents`에 저장하도록 보강했다.

**변경**:

- `apps/api/app/schemas/auth.py`, `packages/schemas/src/auth.ts` —
  `RegisterRequest`에 `consents` 배열을 추가하고 필수 4종 동의 누락/중복을 검증한다.
- `apps/api/app/services/user_registration.py`, `apps/api/app/api/v1/auth.py` —
  가입 트랜잭션 안에서 `UserConsent` row를 생성한다.
- `apps/api/app/core/errors.py` — Pydantic validator의 `ctx.error` 객체가 표준
  validation 응답 직렬화를 깨지 않도록 JSON-safe 변환을 추가했다.
- `apps/web/app/(auth)/signup/page.tsx` — 필수 전체 동의, 필수 4종 체크박스,
  선택 `marketing` 동의를 추가하고 필수 동의 전 제출을 막는다.
- `docs/api/auth.md`, `docs/compliance/lbs-act.md`, `docs/tasks.md`, `docs/resume.md`
  — 회원가입 동의 계약과 다음 비의존 후보(T-118)를 반영했다.

**검증**:

- WSL2 ext4 mirror:
  `uv run pytest -s tests/unit/test_schemas.py tests/integration/test_register_consents.py -q`
  — 9 passed
- WSL2 ext4 mirror:
  `uv run ruff format --check app tests/unit/test_schemas.py tests/integration/test_register_consents.py`
- WSL2 ext4 mirror:
  `uv run ruff check app tests/unit/test_schemas.py tests/integration/test_register_consents.py`
- WSL2 ext4 mirror: `uv run mypy --strict app`
- WSL2 ext4 mirror:
  `npm run typecheck --workspace packages/schemas`,
  `npm run typecheck --workspace packages/api-client`,
  `npm run typecheck --workspace apps/web`,
  `npm run lint --workspace apps/web`,
  `npm run build --workspace apps/web`
- Windows Playwright runner → WSL dev server:
  `PLAYWRIGHT_BASE_URL=http://<wsl-playwright-host>:9022 ... @playwright/test ... signup-consents.e2e.ts`
  — 1 passed

**다음**: T-118 Google OAuth 계정 매칭 UX 보강. Naver/Kakao OAuth는 T-122 미래
작업으로 유지한다.

## 2026-06-06 (claude) — 문서·구현 정합성 전수 감사 + kor-travel-map 요구사항 명세

**작업**: Sprint 1~4 중 계획 변경·Task 분절로 누적된 모순·불일치·누락을 문서 전체 +
`apps/` 코드 + `kor-travel-map`(HEAD `b775c74`) 대조로 전수 점검했다. 5개 병렬
감사(계획/프로세스, 외부 API, 코드 vs 문서, 기능/도메인, kor-travel-map 저장소)를 종합.

**핵심 발견**: Pinvi(ADR-026, HTTP 9011)와 kor-travel-map(in-process 함수 라이브러리,
HTTP는 인증 없는 debug-UI 8087뿐)의 **통합 모델이 정반대**이며, ADR-026이 참조한
kor_travel_map 산출물(`kor-travel-map-admin` 패키지·`openapi.user.json`·`/pinvi/features/batch`)
이 **실재하지 않음**을 확인. 그 외 외부 API 규약 혼재(envelope/pagination/좌표/datetime),
feature read 전 경로 미연결(C-01 client stub), `notice_plans` 명칭 충돌, PIPA `users`
컬럼·`security_incidents` 테이블 누락, 실시간/검색/내보내기/동반자 초대 부재 등.

**신규 문서**:

- `docs/audit/2026-06-06-doc-impl-audit.md` — 감사 종합(증거 ID P/A/C/D, 병합 매핑표
  T-123~~151 / ADR-027~~031).
- `docs/kor-travel-map-requirements.md` — kor-travel-map 에이전트용 요구사항(능력별 왜/언제 +
  현재 상태 + 격차표 K-1~14).
- `docs/decisions-needed-2026-06-06.md` — 결정 DEC-01~10 + 사용자 결정 기록.

**사용자 결정**: DEC-01=운영급 HTTP 서비스(B), DEC-03=`curated_trip_plans` 분리,
DEC-06=kor_travel_map 연동까지 v0.1.0 대기, DEC-07=API 규약 제안 기본값+`/v1`. 나머지는 저위험
권고 기본값 채택.

**반영**: `decisions.md` ADR-027~031 추가, `common.md` 정본 규약(ADR-030),
`kor-travel-map-integration.md` 실재성 정정, `sprints/README.md` status·v0.1.0 게이트,
`tasks.md` 감사 후속 백로그 + 머지표, `notice-plans.md`/`data-model.md` 정정 노트.

## 2026-06-06 (codex) — T-100~T-104 backlog 상태 정정

**작업**: 완료된 T-100~T-104가 `docs/tasks.md`의 `보류` 섹션에 남아 실제 상태와
다르게 읽히던 문서 구조를 정리했다.

**변경**:

- `docs/tasks.md` — T-100~T-104를 `완료` 섹션으로 옮기고 `보류`에는 실제
  보류/미래 항목만 남겼다.
- `docs/agent-guide.md` — `tasks.md` 형식 예시의 T-100 번호를 예시용 T-900으로
  바꿔 실제 backlog와 충돌하지 않게 했다.

**검증**:

- `git diff --check`

**다음**: T-066은 kor-travel-map OpenAPI/client 의존으로 계속 보류한다.

## 2026-06-06 (codex) — T-115 Backup snapshot foundation + T-116 Google-only OAuth

**작업**: kor-travel-map과 무관한 운영/인증 후보로 ADR-022 Sprint 5 backup snapshot
foundation을 구현하고, 현재 OAuth provider 범위를 Google-only로 정리했다.

**변경**:

- `scripts/backup-db.sh`, `scripts/restore-db.sh` — Pinvi 소유 `app` schema custom
  dump / restore 스크립트 추가. backup은 `.dump`와 `.sha256`을 생성한다.
- `apps/api/app/services/backup_service.py`,
  `apps/api/app/api/v1/admin/backup.py` — snapshot 목록 조회와 수동 snapshot 생성
  endpoint(`GET /admin/backup/snapshots`, `POST /admin/backup/snapshot`) 추가.
- `packages/schemas`, `packages/api-client`, `apps/web/app/(admin)/admin/backup/page.tsx`
  — admin backup snapshot 목록 / 수동 trigger UI와 client schema 연결.
- `apps/api/app/api/v1/oauth.py`, `apps/web/app/(auth)/login/page.tsx` — 현재 provider
  응답과 UI를 Google만 활성으로 고정. Naver/Kakao는 T-122 미래 작업으로 분리.
- `.env.example`, `docs/api/{admin,auth}.md`,
  `docs/{architecture,runbooks}/backup-restore.md`,
  `docs/integrations/social-login.md`, `docs/tasks.md`, `docs/resume.md` — backup
  환경변수, API/runbook, Google-only OAuth 정책, 신규 비의존 backlog 반영.

**검증**:

- WSL2 ext4 mirror:
  `uv run pytest -s tests/unit/test_backup_service.py tests/integration/test_oauth_google.py::test_providers_endpoint_exposes_google_only_for_now -q`
  — 4 passed
- WSL2 ext4 mirror:
  `uv run ruff format --check app tests/unit/test_backup_service.py tests/integration/test_oauth_google.py`
- WSL2 ext4 mirror:
  `uv run ruff check app tests/unit/test_backup_service.py tests/integration/test_oauth_google.py`
- WSL2 ext4 mirror: `uv run mypy --strict app`
- WSL2 ext4 mirror:
  `npm run typecheck --workspace packages/schemas`,
  `npm run typecheck --workspace packages/api-client`,
  `npm run typecheck --workspace apps/web`,
  `npm run lint --workspace apps/web`,
  `npm run build --workspace apps/web`
- Windows Playwright runner → WSL dev server:
  `PLAYWRIGHT_BASE_URL=http://<wsl-playwright-host>:9022 ... @playwright/test ... admin-backup.e2e.ts`
  — 1 passed
- NTFS worktree: `git diff --check`

**다음**: T-117 회원가입 약관 동의 화면 + `user_consents` 저장 보강부터 진행한다.
Naver/Kakao OAuth는 현재 사용하지 않고 T-122 미래 작업으로 둔다.

## 2026-06-05 (codex) — T-109 한국 전용 geofencing FastAPI fallback

**작업**: kor-travel-map과 무관한 보안/운영 후보로 ADR-018의 3차 FastAPI fallback을
구현했다.

**변경**:

- `apps/api/app/middleware/geofence.py` — 기본 비활성 geofence middleware 추가.
  활성 시 `CF-IPCountry` 기반으로 허용 국가(`KR`) 외 요청을 451로 차단한다.
- `apps/api/app/core/config.py`, `.env.example` — `PINVI_GEOFENCE_*` 환경변수 추가.
- `apps/api/app/main.py` — Geofence middleware를 API middleware stack에 연결.
- `apps/api/tests/unit/test_geofence_middleware.py` — 비활성 허용, KR 허용, 비KR 차단,
  health 우회, unknown strict 차단, roles claim 기반 admin 우회를 검증.
- `docs/runbooks/korea-only.md`, `docs/architecture/korea-only-policy.md`,
  `resume.md`, `tasks.md` — 현재 FastAPI fallback 계약과 운영 우회 한계를 반영.

**검증**:

- WSL2 ext4 mirror: `uv run pytest -s tests/unit/test_geofence_middleware.py -q` — 6 passed
- WSL2 ext4 mirror:
  `uv run ruff format --check app tests/unit/test_geofence_middleware.py && uv run ruff check app tests/unit/test_geofence_middleware.py`
- WSL2 ext4 mirror: `uv run mypy --strict app`

**다음**: T-111 Backup/Restore UI 핫스왑은 kor-travel-map 비의존이지만 운영 데이터 보호
범위라 ADR-022와 backup runbook을 먼저 확인한다.

## 2026-06-05 (codex) — T-110 Admin Grafana iframe embed

**작업**: kor-travel-map과 무관한 운영 UI 후보로 `/admin/grafana` iframe shell을 먼저
연결했다.

**변경**:

- `apps/web/app/(admin)/admin/grafana/page.tsx` — Grafana iframe, 새로고침, 새 창
  action, embed origin 표시를 추가했다.
- `apps/web/app/(admin)/admin/layout.tsx` — Admin navigation에 Grafana 항목 추가.
- `apps/web/next.config.mjs` — `/admin/grafana`에 Grafana origin 대상 `frame-src`
  CSP를 추가했다.
- `.env.example`, `docs/runbooks/grafana-admin-embed.md` —
  `NEXT_PUBLIC_GRAFANA_URL`, `NEXT_PUBLIC_GRAFANA_DASHBOARD_PATH`를 명시했다.
- `apps/web/e2e/admin-grafana.e2e.ts` — admin guard 뒤에서 iframe shell이 렌더링되고
  kor-travel-map API `9011`을 호출하지 않음을 검증한다.

**검증**:

- WSL2 ext4 mirror:
  `PATH=/home/digitie/.cache/parking-radar-node-v22.15.0/bin:... npm run typecheck --workspace apps/web`
- WSL2 ext4 mirror:
  `PATH=/home/digitie/.cache/parking-radar-node-v22.15.0/bin:... npm run lint --workspace apps/web`
- WSL2 ext4 mirror:
  `PATH=/home/digitie/.cache/parking-radar-node-v22.15.0/bin:... npm run build --workspace apps/web`
- Windows Playwright runner → WSL dev server:
  `PLAYWRIGHT_BASE_URL=http://<wsl-playwright-host>:9022 ... @playwright/test ... admin-grafana.e2e.ts`
  — 1 passed

**다음**: T-109 geofencing은 kor-travel-map 비의존이지만 보안/운영 정책 범위라
ADR-018과 `docs/runbooks/korea-only.md`를 먼저 확인한다.

## 2026-06-05 (codex) — T-075 Trip / notice plan 사용자 shell

**작업**: kor-travel-map feature 조회 없이 Pinvi 자체 Trip / notice plan API만으로
사용자 shell을 연결했다.

**변경**:

- `packages/api-client/src/endpoints/trips.ts`,
  `packages/api-client/src/endpoints/notice-plans.ts` — `GET /trips`,
  `POST /trips`, `GET /notice-plans`, `POST /notice-plans/{id}/copy` 등 사용자
  endpoint client를 추가했다.
- `apps/web/app/(app)/layout.tsx`, `apps/web/components/app/AppShell.tsx` — 사용자
  앱 공통 navigation shell을 추가했다.
- `apps/web/app/(app)/trips/page.tsx`,
  `apps/web/components/trips/TripDashboard.tsx` — Trip 목록, bucket 필터, 빈 상태,
  간단 생성 form을 연결했다.
- `apps/web/app/(app)/notice-plans/page.tsx`,
  `apps/web/components/notice-plans/NoticePlanShelf.tsx` — 추천 여행 목록, category
  필터, 내 여행으로 copy action을 연결했다.
- `apps/web/e2e/user-shells.e2e.ts` — API 응답을 Playwright route mock으로 고정하고
  `/features/*`와 kor-travel-map API `9011` 미호출을 검증했다.

**검증**:

- WSL2 ext4 mirror:
  `PATH=/home/digitie/.cache/parking-radar-node-v22.15.0/bin:... npm run typecheck --workspace packages/api-client`
- WSL2 ext4 mirror:
  `PATH=/home/digitie/.cache/parking-radar-node-v22.15.0/bin:... npm run typecheck --workspace apps/web`
- WSL2 ext4 mirror:
  `PATH=/home/digitie/.cache/parking-radar-node-v22.15.0/bin:... npm run lint --workspace apps/web`
- WSL2 ext4 mirror:
  `PATH=/home/digitie/.cache/parking-radar-node-v22.15.0/bin:... npm run build --workspace apps/web`
- Windows Playwright runner → WSL dev server:
  `PLAYWRIGHT_BASE_URL=http://<wsl-playwright-host>:9022 ... @playwright/test ... map-shell.e2e.ts user-shells.e2e.ts`
  — 3 passed

**다음**: kor-travel-map client 의존 T-066은 계속 보류한다. 남은 비의존 후보는 Sprint
5~6 backlog 중 운영/관리 UI 범위(T-110 등)를 별도 task로 선별한다.

## 2026-06-05 (codex) — T-074 PR-C frontend 지도 shell

**작업**: kor-travel-map feature 조회를 연결하지 않고, Sprint 4 PR-C의 지도 shell을
Pinvi Web에 먼저 붙였다.

**변경**:

- `apps/web/package.json` / `package-lock.json` — `maplibre-vworld`를
  `digitie/maplibre-vworld-js` commit `f1dd74b9...`의 GitHub archive tarball에
  pin하고 `maplibre-gl`, Playwright dev dependency를 추가했다.
- `apps/web/components/map/MapView.tsx` — `VWorldMap`, `ClusterLayer`,
  `MakiMarker`, `Popup`을 dynamic import로 연결하고 정적 서울 샘플 포인트만 렌더링한다.
  `/features/in-bounds` 또는 kor-travel-map API `9011` 호출은 하지 않는다.
- `apps/web/app/(app)/trips/map-shell/page.tsx` — `/trips/map-shell` 지도 shell route
  추가.
- `apps/web/playwright.config.ts`, `apps/web/e2e/map-shell.e2e.ts` — Windows
  Playwright smoke로 shell 렌더링과 kor-travel-map 비호출을 검증.
- `apps/web/next.config.mjs` — `maplibre-vworld` transpile 대상 추가. 라이브러리 dist의
  development JSX runtime이 `require("react")`를 호출하는 dev-only 문제는
  `MapView`의 React require shim으로 보완했다. production build는 정상 통과.
- `docs/integrations/maplibre-vworld.md`, `resume.md`, `tasks.md` — PR-C pin/import/e2e
  상태와 다음 비의존 후속을 갱신.

**검증**:

- WSL2 ext4 mirror: `npm run lint --workspace apps/web`
- WSL2 ext4 mirror: `npm run typecheck --workspace apps/web`
- WSL2 ext4 mirror: `npm run build --workspace apps/web`
- Windows Playwright runner → WSL dev server:
  `PLAYWRIGHT_BASE_URL=http://<wsl-playwright-host>:9022 npx -y @playwright/test@1.60.0 test map-shell.e2e.ts`
  — 1 passed

**다음**: kor-travel-map client 의존 T-066은 계속 보류하고, Trip 대시보드 / notice plan
사용자 shell처럼 feature 조회 없이 가능한 PR-C 후속을 진행한다.

## 2026-06-05 (codex) — T-073 Google OAuth profile 연결/해제 UI

**작업**: kor-travel-map과 무관한 Google OAuth profile 연결/해제 흐름을 Web UI까지
연결했다.

**변경**:

- `/auth/me` — 현재 사용자 응답에 `has_password`와 `oauth_identities`를 포함한다.
- `/auth/oauth/google/link` — 로그인된 사용자용 link state를 발급하고 `user_id`를
  state row에 저장한다.
- `DELETE /auth/oauth/google` — `password_hash`가 없는 소셜-only 계정은 409로 해제
  차단.
- `@pinvi/schemas` / `@pinvi/api-client` — OAuth identity schema,
  `linkGoogleOAuth`, `unlinkGoogleOAuth`, 204 no-content client 처리 추가.
- `apps/web/app/(auth)/profile/page.tsx` — Google 연결 상태, 연결 시작, 해제 UI 추가.
- `docs/api/auth.md`, `docs/integrations/social-login.md`, `resume.md`, `tasks.md` —
  현재 계약과 진행 상태 반영.

**검증**:

- `apps/api`: `python -m pytest -s tests/integration/test_oauth_google.py -q` — 14 passed
- `apps/api`: `ruff format --check app tests/integration/test_oauth_google.py`
- `apps/api`: `ruff check app tests/integration/test_oauth_google.py`
- `apps/api`: `mypy --strict app`
- `apps/web`: `npm run build --workspace apps/web`
- root: `npm run typecheck --workspaces --if-present`
- NTFS worktree: `git diff --check`

**다음**: kor-travel-map client 의존 T-066은 계속 보류하고, PR-C frontend 지도 shell 중
feature 조회를 제외한 범위를 진행한다.

## 2026-06-05 (codex) — T-072 Google OAuth callback 실패 UX

**작업**: Google OAuth callback 실패가 API JSON 오류로 남지 않고 Web 로그인 화면으로
돌아오도록 정리했다.

**변경**:

- `/auth/oauth/google/callback` — provider 거부, 필수 query 누락, state 검증 실패,
  token/userinfo 실패, 매칭 실패를 `/login?error=...&error_description=...` 303
  redirect로 변환.
- `apps/web/app/(auth)/login/page.tsx` — `error` query를 고정 한국어 메시지로 매핑해
  인라인 표시. 임의 `error_description`은 화면에 직접 노출하지 않는다.
- `test_oauth_google.py` — invalid state / provider denied redirect 회귀 테스트 추가.
- `docs/api/auth.md`, `docs/integrations/social-login.md`, `resume.md`, `tasks.md` —
  현재 Google callback 실패 UX 반영.

**검증**: PR 전 API OAuth integration, API lint/typecheck, web lint/typecheck/build를
재실행한다.

**다음**: Google OAuth profile 연결/해제 UI는 별도 비의존 후속으로 진행한다.

## 2026-06-05 (codex) — T-071 Google OAuth 로그인 UI

**작업**: 로컬 Google OAuth client id를 반영한 뒤, 로그인 화면에서 Google OAuth
authorize URL 발급 흐름을 시작할 수 있게 연결했다.

**변경**:

- `/auth/oauth/google/start` — 공통 API client가 읽을 수 있도록 envelope 응답
  (`data.authorize_url`)으로 정리.
- `oauth_google.issue_login_state` / `consume_login_state` — PKCE verifier를 DB 평문
  저장 없이 `state` + 서버 secret으로 재생성해 callback 토큰 교환에 전달.
- `@pinvi/schemas` / `@pinvi/api-client` — OAuth provider 목록과 Google start
  schema/client 메서드 추가.
- `apps/web/app/(auth)/login/page.tsx` — `/auth/oauth/providers` 조회 후 Google 버튼
  활성화, 클릭 시 `authorize_url`로 top-level navigation.
- `apps/web/eslint.config.mjs` — `FlatCompat.baseDirectory`를 file URL이 아닌 절대
  디렉터리 경로로 고쳐 Windows/CI lint 경로 해석을 안정화.

**검증**: `test_oauth_google.py`에 start envelope와 PKCE verifier 재생성 회귀 테스트를
추가했다. 전체 로컬 검증은 PR 전 WSL ext4 미러에서 실행한다.

**다음**: Google OAuth callback 실패 redirect UX와 profile 연결/해제 UI는 별도
비의존 후속으로 분리한다.

## 2026-06-05 (codex) — T-065 aggregate CI gate

**작업**: path-filtered `api` / `web` / `etl` workflow를 유지하면서 docs-only PR도
막히지 않도록 항상 실행되는 aggregate required check를 추가했다.

**변경**:

- `.github/workflows/aggregate-ci.yml` — 모든 PR에서 `Aggregate CI gate` job 실행.
  변경 파일을 기준으로 필요한 check(`lint-typecheck-test`, `lint-typecheck-build`,
  `sanity`)를 GitHub Checks API로 polling한다.
- `.github/workflows/README.md`, `docs/agent-guide.md`, `docs/decisions.md`,
  `docs/sprints/SPRINT-4.md` — required status check 정책을 `Aggregate CI gate`
  하나로 정리.
- `docs/tasks.md`, `docs/resume.md` — T-065 완료와 다음 작업 정리.

**검증**: 로컬 `python3` PyYAML 파싱과 `git diff --check` 통과. `node`/`actionlint`는
현재 WSL PATH에 없어 PR CI에서 workflow 실행으로 최종 확인한다. PR merge 후
`main-pr-only` ruleset에 required status check `Aggregate CI gate`를 적용한다.

**다음**: kor-travel-map 의존 작업은 계속 보류하고, 남은 비의존 frontend/운영 작업 범위를
재확인.

## 2026-06-05 (codex) — T-063 maplibre consumer sync

**작업**: `maplibre-vworld-js` 선행 PR 상태와 Pinvi consumer sync 체크리스트를
정리했다. 라이브러리 저장소에서 PR #46을 생성해 `docs/consumer-feature-catalog.md`
를 T-033~T-037 실제 구현 상태와 맞췄고, `build-and-test` 통과 후 squash merge했다.

**변경**:

- `docs/integrations/maplibre-vworld.md` — §6 snapshot을 PR #37/#46 기준으로 갱신,
  §11.1에 Pinvi consumer sync 결과와 남은 frontend pin/import/e2e 체크 추가.
- `docs/sprints/SPRINT-4.md` — 라이브러리 선행 PR 조건을 완료 처리.
- `docs/tasks.md`, `docs/resume.md` — T-063 완료와 다음 작업 T-065 반영.

**검증**:

- `maplibre-vworld-js` PR #46: `build-and-test` green, merge `f1dd74b9`.
- Pinvi: 문서 전용 변경. `git diff --check` 통과.

**다음**: kor-travel-map 비의존 작업으로 T-065 aggregate CI gate 설계/적용.

## 2026-06-05 (codex) — T-070 Sprint 2 잔여 마감

**작업**: kor-travel-map과 연계하지 않는 Sprint 2 잔여를 마감. `email_queue`
SKIP LOCKED worker batch, 비밀번호 재설정 요청/확정 API, `api_call_log` httpx event
hook 통합 테스트, API CI integration step을 추가했다.

**변경**:

- `apps/api/app/services/email_service.py` — outbox enqueue + `process_pending_email_batch`
  (`FOR UPDATE SKIP LOCKED`) + verify/reset HTML 렌더링.
- `/auth/password/reset-request`, `/auth/password/reset` — enumeration-safe reset 요청,
  token 검증, `password_hash` 갱신, `user_sessions.revoked_at` 처리, cookie 재발급.
- `tests/integration/test_{password_reset_flow,email_queue_worker,api_call_logging}.py`
  신규.
- `.github/workflows/api.yml` — PR에서 `pytest tests/integration -q` 실행.
- Google OAuth client id는 `/mnt/f/dev/pinvi`, `pinvi-codex`,
  `pinvi-claude`, `pinvi-antigravity`의 로컬 `.env`에 반영.

**검증**:

- `apps/api`: `uv run pytest -s tests/unit -q` — 56 passed
- `apps/api`: `uv run pytest -s tests/integration -q` — 35 passed
- `apps/api`: `uv run ruff format --check . && uv run ruff check .`
- `apps/api`: `uv run mypy --strict app`

**다음**: 본 PR 머지 후 kor-travel-map 의존 T-066은 계속 보류하고, T-063 또는 T-065처럼
비의존 작업부터 진행.

## 2026-06-05 (codex) — T-067 KASI Dagster/DB/POI 연동 구현

**작업**: kor-travel-map과 연계하지 않는 KASI 범위를 먼저 구현. `python-kasi-api`와
`DATA_GO_KR_SERVICE_KEY`를 기준으로 특일 계열 upsert asset, POI별 해·달 출몰시각
one-shot Dagster job, API POI 생성 시 fetch 대기 row 생성을 추가했다.

**변경**:

- `app.kasi_special_days`, `app.trip_poi_rise_sets` Alembic migration + ORM 모델.
- POI 생성 시 trip 시작일 기반 `locdate`, feature snapshot 좌표를 읽어
  `pending_date` / `pending_coord` / `pending_fetch` 상태 row 생성.
- `apps/etl` Dagster definitions에 `pinvi_kasi_special_days` asset,
  `kasi_poi_rise_set_job`, `PinviDatabaseResource`, `KasiResource` 추가.
- KASI/ETL/API 문서와 `docs/tasks.md` / `docs/resume.md` 상태 갱신.

**검증**:

- `apps/api`: `uv run pytest -s tests/unit/test_kasi_service.py -q`
- `apps/api`: `uv run pytest -s tests/integration/test_kasi_poi_rise_set.py -q`
- `apps/api`: `uv run ruff check app tests/unit/test_kasi_service.py tests/integration/test_kasi_poi_rise_set.py`
- `apps/api`: `uv run mypy app`
- `apps/etl`: `uv run pytest -s tests -q`
- `apps/etl`: `uv run ruff check .`
- `apps/etl`: `uv run mypy pinvi`

**다음**: 본 PR 머지 후 사용자의 최신 지시에 따라 kor-travel-map 의존 T-066은 보류하고,
T-070(Sprint 2 잔여 마감) 또는 T-065(aggregate CI gate) 같은 비의존 작업부터 진행.

## 2026-06-05 (codex) — production API/Web URL + OAuth 보안 문서화

**작업**: 사용자 지시로 production API/Web 공개 URL을 문서와 환경변수 예시에
명시하고, 관련 보안 처리(OAuth callback, Google JavaScript origin, CORS, CSP,
Secure cookie, open redirect 방지)를 함께 정리.

**결정**:

- API production URL: `https://pinvi-api.example.com` (내부/host port
  `9021`)
- Web production URL: `https://pinvi.example.com` (내부/host port `9022`)
- Google 승인된 JavaScript 원본: `https://pinvi.example.com`
- Google redirect URI:
  `https://pinvi-api.example.com/auth/oauth/google/callback`

**보안 처리**:

- CORS 허용 origin은 Web origin만. API origin과 wildcard는 허용하지 않는다.
- OAuth `return_to`는 상대 경로 또는 `PINVI_WEB_BASE_URL` 하위 경로만 허용해
  open redirect를 차단한다.
- 운영은 `PINVI_ENVIRONMENT=production`으로 cookie `Secure` 속성을 강제한다.
- reverse proxy / Cloudflare Tunnel은 `X-Forwarded-Proto=https`를 보존하고 HTTP를
  HTTPS로 redirect한다.

## 2026-06-04 (codex) — 최신 kor-travel-map/kor-travel-geo/KASI 계약 반영

**작업**: 사용자가 지시한 대로 `kor-travel-map` 최신 `main`을 별도 clean clone으로
받아 `openapi.user.json` / `openapi.json` / `docs/pinvi-rest-api.md`를 확인했다.
`kor-travel-geo` 최신 `main`의 `openapi.json` / `llm-summary.md`와
`python-kasi-api`의 특일·출몰시각 함수도 확인해 Pinvi 문서에 반영했다.

**핵심 결정**:

- ADR-026 추가 — Pinvi ↔ kor-travel-map은 더 이상 함수 직접 호출이 아니라 최신
  OpenAPI HTTP 계약을 사용한다. API `9011`, admin `9012`.
- ADR-002는 `superseded by ADR-026`으로 변경. `feature` / `provider_sync` schema
  책임은 ADR-003 그대로 kor-travel-map 소유.
- kor-travel-geo v2 최신 표면에 `/v2/regions/within-radius`, `point_precision`,
  `distance_m`, `include_geometry`, admin RustFS/ops 경로를 문서화했다.
- KASI는 `python-kasi-api`와 `DATA_GO_KR_SERVICE_KEY`를 사용한다. 별도 `KASI_*`
  API key는 만들지 않는다.

**KASI 계약**:

- 특일 정보는 하루 1회 Dagster job으로 과거 6개월~미래 18개월 월 범위를 조회해
  `app.kasi_special_days`에 upsert한다. 별도 삭제는 없다.
- POI 생성 시 좌표와 방문일로 "위치별 해달 출몰시각 정보조회"를 1회 호출하고
  `app.trip_poi_rise_sets`에 저장한다. 정기 재조회는 없다.

**후속**:

- T-066 — kor-travel-map OpenAPI HTTP client 구현 + drift gate.
- T-067 — KASI Dagster job / POI 생성 enqueue 구현.

## 2026-06-03 (codex) — RustFS 9003/9004 + Docker app 스크립트

**작업**: 사용자 지시로 RustFS 저장소 포트를 API `9003`, console `9004`로 고정하고,
kor-travel-map 독립 프로그램 포트를 API `9011`, admin `9012`로 문서화. 또한
`kor-travel-geo`의 `scripts/docker_app.sh` 패턴을 참고해 Pinvi Docker app
build/run/smoke 스크립트를 추가.

**변경**:

- `infra/docker-compose.yml`, `infra/docker-compose.app.yml` — RustFS 내부/host API
  포트를 `9003`, console 포트를 `9004`로 통일. API/Dagster 내부 endpoint도
  `rustfs:9003` / `app-rustfs:9003`로 정렬.
- `scripts/docker-app.sh` 신규 — `build`, `up`, `down`, `reset`, `status`,
  `logs`, `migrate`, `smoke` 지원. 시작 전 API `9021`, Web `9022`, RustFS
  `9003`/`9004` 점유 컨테이너/프로세스를 정리.
- `scripts/docker-app-smoke-test.sh` — `scripts/docker-app.sh smoke` 호환 wrapper로
  단순화.
- `.env.example`, `package.json`, `README.md`, `SKILL.md`,
  `docs/runbooks/{docker-app,file-storage,etl,README}.md`, `docs/api/storage.md` —
  RustFS 포트와 Docker app 실행 방법 동기화.
- `AGENTS.md`, `CLAUDE.md` — 고정 포트 정책에 RustFS `9003`/`9004`와 Docker app
  스크립트 사용 원칙, kor-travel-map `9011`/`9012` 포트 추가.
- `docs/kor-travel-map-integration.md`, `.env.example` — kor-travel-map API/Admin base URL을
  `9011`/`9012`로 정리하고 예전 debug UI 포트 언급 제거.

**검증**: WSL ext4 미러에 sync 후 `scripts/docker-app.sh smoke --keep-running` 통과.
이미지 빌드, RustFS `/health/live`, Alembic `upgrade head`, API `/health`, API
`/health/db`, Web `/`, RustFS health 응답을 확인했다. Postgres 초기화 race는
Alembic 재시도 루프로 흡수했고, `lsof`가 9022 리스너를 못 잡는 경우를 위해
`fuser` fallback을 보강했다.

## 2026-06-02 (codex) — 로컬 dev 포트 9021/9022/9023 고정

**작업**: 사용자 지시로 로컬 개발 포트 원칙을 고정. API는 `9021`, Web은 `9022`,
Dagster는 `9023`을 항상 사용한다. 해당 포트가 점유되어 있으면 종료하고 같은 포트로
다시 올린다.

**변경**:

- `scripts/dev-up.sh` / `scripts/dev-down.sh` 신규 — 9021/9022/9023 점유 프로세스
  정리 후 API/Web/Dagster dev server 기동.
- `apps/web/package.json` — `next dev` / `next start`를 9022로 고정.
- `.env.example`, `apps/api/app/core/config.py`, `apps/web/**`, `apps/web/Dockerfile` —
  API/Web dev URL 기본값을 9021/9022로 정렬.
- `infra/docker-compose.yml` — Dagster UI host port 9023.
- `infra/docker-compose.app.yml`, `scripts/docker-app-smoke-test.sh` — Docker smoke
  host port도 API 9021 / Web 9022로 정렬.
- `README.md`, `SKILL.md`, `docs/runbooks/{local-dev,README,docker-app,etl}.md`,
  `docs/api/*`, `docs/integrations/*` 등 기존 개발 포트 참조를 새 규칙으로 정정.

**검증 예정**: WSL ext4 미러에 sync 후 `scripts/dev-up.sh`로 포트 점유 종료 +
재기동 확인. 실행 결과는 본 PR 코멘트/최종 보고에 기록.

## 2026-06-02 (codex) — T-062 GitHub Actions secret / branch protection 점검

**작업**: T-062 진행. GitHub Actions secret, branch protection/ruleset, 최근 Actions
실패를 `gh`로 실제 확인하고, 사용자 지시 "API key 안 씀 / 앞으로도 안 씀"과
"프론트엔드 실행은 WSL, e2e Playwright만 Windows"를 운영 문서와 workflow에 반영.

**실측**:

- Actions repository secret은 `0`개. 이는 정책과 일치. `OPENAI_API_KEY`는 등록하지
  않고 앞으로도 사용하지 않는다.
- classic `main` branch protection은 없음(REST 404).
- repository ruleset은 없었으나, `main-pr-only`(id `17146781`)를 적용:
  PR 필수, squash-only, required linear history, force push 차단, branch deletion
  차단, bypass 없음(`current_user_can_bypass=never`).
- 최근 `api` / `web` / `etl` workflow는 PR 또는 push에서 성공 이력 있음.
- 기존 `Codex PR Review` 실패는 `openai/codex-action@v1`의
  `/home/runner/.codex/<run>.json` server info 파일 누락. API key를 쓰지 않는 정책과
  충돌하므로 action 호출을 제거.

**변경**:

- `.github/workflows/codex-pr-review.yml`, `codex-pr-monitor.yml` — 외부 API 호출 없는
  review reminder / head SHA 마커 댓글 workflow로 변경.
- `.github/workflows/README.md`, `docs/runbooks/secrets.md`,
  `docs/runbooks/pr-review-sprint4.md` — API key 미사용, ruleset 실제 상태, required
  status check 보류 사유 기록.
- `AGENTS.md`, `CLAUDE.md`, `docs/dev-environment.md`, `docs/runbooks/local-dev.md` —
  `apps/web` dev/lint/typecheck/build/Vitest는 WSL ext4 미러, Playwright 브라우저
  e2e만 Windows에서 실행하도록 정리.
- `docs/decisions.md` ADR-021 amendment — API key 미사용 + 프론트 실행 경계 반영.
- `docs/tasks.md`, `docs/resume.md` — T-062 완료, 후속 T-065(aggregate CI gate 후
  required status check 적용) 추가.

**후속**: required status check는 현재 `api` / `web` / `etl` path filter 때문에
docs-only PR이 `Expected` 대기에 갇힐 수 있어 바로 적용하지 않음. 항상 실행되는
aggregate gate 설계 후 T-065에서 적용.

## 2026-06-02 (codex) — 최신 main 기준 문서 충돌 정정

**작업**: 최신 `origin/main`(PR #27 이후)에서 문서를 다시 검토하고 ADR-024 개발
환경 모델, ADR-015 지도 클라이언트, ADR-025 geocoding 경계와 충돌하는 잔여 표현을
정정.

**변경 파일**:

- `README.md`, `AGENTS.md`, `CLAUDE.md`, `SKILL.md`, `docs/agent-guide.md`
- `docs/runbooks/local-dev.md`, `docs/runbooks/README.md`, `docs/runbooks/etl.md`
- `docs/architecture.md`, `docs/api/features.md`
- `docs/conventions/coding-style.md`, `docs/conventions/testing.md`
- `docs/sprints/SPRINT-1.md`, `docs/sprints/SPRINT-4.md`
- `docs/spec/v8/00-infrastructure.md`
- `docs/execplan/doc-review-2026-06-02.md`, `docs/resume.md`, `docs/tasks.md`

**결정**: 신규 ADR은 만들지 않음. 기존 accepted ADR-015/024/025를 문서 전반에
적용하는 정합성 수정.

**발견**: `docs/runbooks/local-dev.md`와 `docs/agent-guide.md`에 ADR-024 이전의
"WSL 미러에서 git/commit" 모델과 "코드 작성 금지 단계" 문구가 남아 있었다.
`docs/architecture.md`에는 React 18 / Kakao SDK / `@kor_travel_map/map-marker-react` 시절
표현이 남아 있었고, 진입 문서에는 ADR-023 이전의 Odroid 단일 노드 표기가 남아
있었다.

**다음**: PR 머지 후 실제 다음 작업은 `docs/resume.md`의 Sprint 2 잔여 마감 또는
Sprint 4 PR-B2(features client readiness) 후보 중 선택.

## 2026-06-02 (claude) — geocoding을 kor-travel-geo v2 REST 직접 호출로 (ADR-025)

**작업**: kor-travel-map / kor-travel-geo 문서를 확인하고, Pinvi geocoding을 kor-travel-geo
v2 REST API 직접 접근으로 문서화 (사용자 지시 "geocoding 관련 기능은 kor-travel-geo v2
api에 직접 접근"). 문서화만, 코드 변경 없음.

**핵심 발견(경계)**: Pinvi 외부 데이터 의존이 두 갈래인데 문서가 이를 뭉뚱그려
region/주소를 kor-travel-map 함수 경유로 서술하고 있었다.

1. Feature 데이터(place/event/weather/...) → kor-travel-map **함수 직접 호출**(ADR-002).
2. Geocoding/주소/행정구역 → **kor-travel-geo v2 REST HTTP 직접**(사용자 지시).
   kor-travel-geo는 이미 `POST /v2/{geocode,reverse,search}` candidate 표면 제공, kor-travel-map도
   자기 ETL 적재 때 이 v2를 HTTP로 쓴다(그쪽 ADR-006) → v2가 geocoding 공식 표면.

**신규/변경**:

- ADR-025 신설 — 사용자 대면 geocoding은 kor-travel-geo v2 REST 직접. feature는 종전
  함수 호출 유지. region도 v2(reverse `include_region` / search `type=district`)로
  수렴. VWorld/juso 직접 호출 금지(kor-travel-geo 내부). 다음 ADR 025→026.
- `docs/integrations/kor-travel-geo.md` 신규 — v2 3개 endpoint 정확한 req/resp, 좌표
  `(lon,lat)`·코드 규약, httpx client 주입+lifespan, `/geo/*` 노출 endpoint, 캐싱·
  rate-limit, 위치 감사(`/geo/reverse`), 에러 graceful degrade, 사용처 매핑, AI agent
  구현 체크리스트, 환경변수.
- `docs/architecture/geocoding-open-decisions.md` 신규 — 사용자 판단 대기 8건
  (D1 regions 처리 / D2 fallback=api / D3 캐시 / D4 quantize / D5 within-radius /
  D6 MCP / D7 network·auth / D8 precision 활용). 각 잠정 기본값으로 구현 막지 않음.
- `docs/api/regions.md` 정정(kor-travel-map 경유 → kor-travel-geo v2), `user-location.md`
  역지오코딩 region label + `reverse_geocode` purpose 추가, `kor-travel-map-integration.md`
  경계 명시. CLAUDE/AGENTS 인덱스에 geocoding 행.

**의사결정 별도화**: 사용자 지시대로 열린 결정은 `geocoding-open-decisions.md`에
모으고 잠정값으로 진행(되돌리기 비용 있는 선택만 가시화).

**다음**: 본 PR 머지 → Sprint 4 PR-B2(features) 또는 geocoding `/geo/*` 구현 시
본 문서 기준. open-decisions D1~D8은 사용자 확정 시 ADR로 박음.

## 2026-06-01 (claude) — 에이전트 환경 문서를 kor-travel-geo에 정렬

**작업**: 개발 환경 문서 구조를 별 저장소 `kor-travel-geo`의 성숙한 3-doc 패턴에
맞춰 정렬 (사용자 지시 "python kor-travel-geo에 맞춰").

**배경**: ADR-024로 환경 모델은 확정했으나, kor-travel-geo는 그 위에 (1)
`dev-environment.md`(reference) + (2) `agent-workflow.md`("무엇을 치는가" 런북) +
(3) `agent-failure-patterns.md`(반복 실패 카탈로그) 3단 구조 + `agent/<agent>-idle`
idle 브랜치 컨벤션을 갖고 있었다. pinvi는 (1)만 있고 idle 브랜치는 `-init`이었다.

**신규/정렬**:

- `docs/agent-failure-patterns.md` 신규 — kor-travel-geo 패턴 포팅 + 이번 세션 실측:
  WSL git on NTFS worktree 포인터 혼용, 명령 런처/대량 병렬 backlog, MSYS `grep`의
  `\n` 오해석(정상 문서를 손상으로 오판 → ripgrep/`od -c` 교차검증), async alembic
  미커밋 + pytest-asyncio 루프/풀.
- `docs/agent-workflow.md` 신규 — 두 위치 표 + 함정 먼저(git.exe/PATH/TMP) + 작업
  루프 + 붙여넣기 체크리스트. 스크립트(`agent_env.sh` 등) 대신 수동 명령(사용자
  결정: 스크립트 없이 문서 절차만).
- **idle 브랜치 `agent/<agent>-init` → `-idle`** (kor-travel-geo 통일). worktree 생성을
  Windows git.exe로 하라는 caveat 추가(WSL 생성 시 `/mnt/f` 포인터 사고).
- AGENTS.md worktree 표에 idle branch 열 추가, AGENTS/CLAUDE/dev-environment/
  agent-guide §10에서 신규 2개 문서 cross-link. agent-guide §10의 구 모델 문구
  (양방향 sync) 교체.

**검증**: 내부 링크 점검(깨진 참조 0), `-init` 잔존 0, 신규 문서 2개 + 수정 5개.

**다음**: 본 PR 머지 → 각 에이전트가 `docs/agent-workflow.md` 따라 진입.

## 2026-06-01 (claude) — 개발 환경 모델 확정 (ADR-024)

**작업**: NTFS git + WSL 개발/테스트 환경에서 에이전트(특히 codex)가 반복적으로
헤매던 문제의 근본 원인을 잡고, 따라 할 수 있는 절차로 문서화 (사용자 지시,
`kor-travel-geo` 문서 참고).

**근본 원인**: `docs/dev-environment.md`가 구 모델(ADR-004: "WSL ext4가 표준 작업
위치 / Git source of truth는 ext4 / 양방향 rsync")을 그대로 서술하는데, ADR-017 +
AGENTS/CLAUDE는 신 모델(NTFS worktree + Windows git.exe)을 말해 **문서 간 모순**이
있었다. 그래서 에이전트가 "어디서 commit?"을 헤맸다. 실제 증거:

- codex worktree `.git` = `gitdir: /mnt/f/dev/pinvi/.git/worktrees/pinvi-codex`
  (WSL 생성), claude worktree = `gitdir: F:/dev/pinvi/.git/worktrees/pinvi-geo-claude`
  (Windows 생성, 게다가 stale `-geo-` 이름). 환경 혼용 시 `fatal: not a git
repository` / `prunable` → 잘못된 prune으로 worktree 삭제 위험.

**결정·문서**:

- **ADR-024 신설** — NTFS worktree = git source of truth(Windows git.exe) / WSL ext4
  = 일회용 테스트 미러(단방향 rsync, commit 금지). ADR-004의 source-of-truth 주장만
  supersede(디스크/경로는 유지). 다음 ADR 번호 024→025.
- **`docs/dev-environment.md` 전면 재작성** — §0에 codex가 겪은 함정 4종(포인터
  혼용 / source 모호 / WSL PATH 오염 / TMP=Windows Temp)과 대책, §1~§12에 레이아웃·
  worktree·미러 rsync·셋업·PATH·검증 게이트·DB·체크리스트. `kor-travel-geo`와
  동일 패턴.
- **AGENTS.md / CLAUDE.md 동기**(ADR-016) — 모순됐던 "Git source of truth는 ext4"
  문구 교체, 진입 절차표·§7 인덱스에 dev-environment 행 추가.
- **`docs/runbooks/codegraph-worktrees.md`** — §3.6 Windows/WSL git 포인터 함정 +
  `git worktree repair` 복구 절차 추가, ADR-024 참조.

**검증**: 내부 문서 링크 점검(깨진 참조 0), ADR 번호 정합(024 박힘/다음 025),
AGENTS↔CLAUDE 동기 확인.

**사용자 액션 권장(문서 밖)**: claude worktree의 stale 포인터(`pinvi-geo-claude`)는
trunk에서 `git worktree repair F:\dev\pinvi-claude`로 교정하면 깔끔하다.

**다음**: 본 PR 머지 → 각 에이전트가 `docs/dev-environment.md` 따라 미러 재셋업.

## 2026-06-01 (claude) — Sprint 2 핵심 DoD 마감

**작업**: Sprint 2 잔여 구현 — Google OAuth(G-4 안전 매칭) + Notice plan → trip
copy(ADR-013) + 통합 테스트 harness/스위트 (사용자 지시 "Sprint 2 완료").

**컨텍스트**: Sprint 2 코드는 머지돼 있었으나 (1) OAuth service/route, (2) Notice
plan service/route/copy, (3) `tests/integration` 이 비어 있었음 — 모델/스키마/
마이그레이션은 이미 존재. 본 작업이 service+route+test 계층을 채움.

**신규**:

- `app/services/oauth_google.py` — G-4 안전 매칭(기존 identity 로그인 / Google
  `email_verified=true` + 동일 이메일 로컬계정 → 안전 연결 / 미인증 → 비연결 신규,
  provider-namespaced email 로 UNIQUE 충돌 회피) + state·PKCE + HTTP 분리.
- `app/api/v1/oauth.py` — `/auth/oauth/google/{start,callback}` + `/providers` + unlink.
- `app/services/notice_plan.py` — published listing/상세 + `copy_plan_to_trip`
  (notice_pois → trip_day_pois, LexoRank append, plan_poi_attachments 복제) + seed helper.
- `app/api/v1/notice_plans.py` — listing / 상세 / `POST /{id}/copy`.
- `app/api/v1/users.py` — `PUT /users/me/consents`, `DELETE /.../{type}` REST endpoint.
- `tests/integration/` — conftest harness + 7개 파일 27 테스트.

**부수 버그 수정**:

- **`alembic/env.py`** — async 마이그레이션이 DDL 트랜잭션을 커밋하지 않던 잠재
  버그(`AsyncConnection` 가 commit 없이 롤백). `connection.commit()` 추가.
  testcontainer 로 실제 테이블 생성 검증 중 발견 — CI 는 exit code 만 봐서 미검출.
- `services/poi.py` — sort_order UNIQUE 위반 → `SortOrderConflictError`(409).

**검증** (WSL ext4 미러 + Docker PostGIS, git=Windows git.exe — ADR-017):

- `pytest tests/unit` → 53 passed
- `pytest tests/integration` → **27 passed** (postgis/postgis:16-3.5-alpine)
- `ruff check` / `ruff format --check` / `mypy --strict app` → 통과

**잔여(후속)**: 위치 감사 자동 적재 e2e(`/features/in-bounds` — Sprint 4 kor_travel_map
client 의존), `email_queue` SKIP LOCKED worker + 비밀번호 재설정, `api_call_log`
미들웨어 통합 테스트. 상세 `docs/sprints/SPRINT-2.md` "잔여" 절.

**교훈**: testcontainers + async alembic 은 마이그레이션이 실제로 커밋되는지
(테이블 count) 까지 확인할 것 — exit code 만으로는 부족. pytest-asyncio
function-loop 에서는 엔진을 함수 스코프 + NullPool 로 만들어야 "another operation
in progress" / "Future attached to different loop" 를 피한다.

**다음**: 본 PR 머지 → 실질 다음은 Sprint 4 PR-B2 (kor_travel_map client + 위치 감사 e2e)
또는 PR-C (프론트엔드) — `docs/resume.md`.

## 2026-06-01 (claude)

**작업**: 문서 정합성 점검 + git 실행 정책 / `.codegraph` ignore 명시 (PR #19, #20).

**컨텍스트**: 사용자의 "문서 정합성 확인 + 보완 + git Windows 버전 명시 +
`.codegraph` gitignore" 지시. Windows worktree(`F:/dev/pinvi-claude`, NTFS)에서
작업.

**반영 (유효)**:

- **git 실행 정책** — Windows worktree(NTFS)에서 git 명령은 Windows 버전
  git(`git.exe`) 사용, WSL git으로 `/mnt/f` NTFS 경로 조작 금지. pytest/docker/
  npm은 기존대로 WSL ext4 미러(ADR-004) 유지. `CLAUDE.md` worktree 블록 +
  `AGENTS.md` worktree/WSL 섹션 + `docs/decisions.md` ADR-017 amendment(2026-05-31)에
  동기 반영 (ADR-016 준수).
- **`.codegraph/` ignore** — `.gitignore`에 이미 반영(71~72행, ADR-017 후속)됨을
  확인. 변경 불필요 — ADR-017 amendment에 명시.
- **`docs/decisions.md`** — ADR-017 블록 안에 잘못 들어가 있던 `다음 신규 =
ADR-024.` 중복 라인 제거. 정식 `## 다음 ADR 번호` 섹션(파일 끝)은 유지.
- **`CLAUDE.md` §5** — "가장 중요한 5개" → "6개" (실제 6개 룰 나열에 맞춰 정정).

**정정 기록 (중요)**: PR #19/#20 작업 중 "literal `\n` 직렬화 손상 10개 문서"로
오판해 변환을 수행했으나, **실제 손상이 아니었음**. 원인은 Windows MSYS `grep`이
`\n` 패턴을 개행으로 해석해 정상 문서를 손상으로 표시한 도구 아티팩트.
ripgrep / `od -c` / Read 교차검증 결과 모든 문서는 처음부터 정상 마크다운이며
실내용 변경 없음. 따라서 PR #19/#20 커밋 메시지의 "literal \n 복구" 문구는
부정확 — 실질 변경은 위 git 정책 / 중복 제거 / 카운트 정정뿐. 또한 #19에 실수로
포함된 임시 스크립트 `_verify.js`는 #20에서 제거.

**교훈**: NTFS worktree에서 텍스트 패턴 검사는 MSYS `grep` 대신 ripgrep(Grep
도구)을 쓴다. `\n` 같은 메타문자 카운트는 도구별 해석 차이가 크므로 `od -c` /
Read로 교차검증 후 판단한다.

**후속**: 본 PR(journal) 머지 + 머지된 로컬 브랜치 정리.

## 2026-06-01 10:20 (codex)

**작업**: 기준 문서 정합성 복구. Sprint 상태, 진입 절차, backlog 추적 문서의
시점 불일치를 정리.

**컨텍스트**: `README.md`는 여전히 "Sprint 1 진입 직전 / 문서 전용"으로 남아
있었고, `AGENTS.md`는 코드 작성 금지 규칙을 현재형으로 유지했다. 반면 실제
저장소에는 Sprint 1~3 산출물, Sprint 4 workflow, features API 구현이 이미 있다.
`resume.md`와 `tasks.md`도 최신 `journal.md`보다 과거 시점을 가리켰다.

**갱신 파일**:

- `docs/execplan/doc-sync-2026-06-01.md` — 문서 정합성 복구 범위 기록
- `README.md` — 현재 상태를 Sprint 4 기준선으로 갱신, 진입 순서 정리
- `AGENTS.md` — stale한 "코드 작성 금지"를 현재 단계 정책으로 교체
- `CLAUDE.md` — 현 단계 설명을 Sprint 4 준비/진행으로 갱신
- `SKILL.md` — quick start 주석과 첫 5분 진입 프로토콜 정합화
- `docs/agent-guide.md` — 도구별 1차 진입 파일 기준으로 프로토콜 재정렬
- `docs/resume.md` — PR-A/T-030 등 stale 항목 제거, 다음 작업 재기록
- `docs/tasks.md` — Sprint 4 backlog 중심으로 재정렬, 완료/진행 항목 수정
- `docs/architecture/frontend.md` — `apps/web/lib/kakao.ts` 구 경로 참조 제거

**결정**: 최신 기준선은 "Sprint 1~3 머지 완료 + Sprint 4 준비/진행"으로 본다.
진행 추적은 `resume.md` 단독이 아니라 `resume.md` + `tasks.md` + `journal.md`
교차 확인이 필요하다.

**발견**: 문서 drift의 대부분은 상태 문구가 실제 merge 이후 갱신되지 않은 데서
생겼다. 신규 ADR보다 상태 추적 문서의 정기 정리가 먼저 필요하다.

**다음**: secret / branch protection 실제 적용 여부를 확인하고 Sprint 4 open item을
merge 상태 기준으로 다시 쪼갠다.

## 2026-05-27 16:30 (claude)

**작업**: worktree 이름 prefix `geo-` → `pinvi-` 변경 (ADR-017 amendment).

**컨텍스트**: 사용자 지시. `geo-claude` / `geo-codex` / `geo-antigravity` →
`pinvi-claude` / `pinvi-codex` / `pinvi-antigravity`. 경로 예시도
`F:/dev/pinvi-<agent>` + WSL `~/pinvi-workspaces/pinvi-<agent>`.

**갱신 파일** (정의 문서 4개 — journal 과거 엔트리는 사실 기록이라 유지):

- `docs/decisions.md` — ADR-017 본문 + amendment 노트
- `docs/runbooks/codegraph-worktrees.md` — 전 구간 경로/이름
- `AGENTS.md` — worktree 표 + DO NOT
- `CLAUDE.md` — 머리 박스 + DO NOT #6

**후속**: 본 PR 머지 후 trunk에서 실제 worktree 디렉터리 rename —
`git worktree move ../pinvi-geo-claude ../pinvi-claude`.

## 2026-05-27 16:00 (claude)

**작업**: Sprint 4 진입 PR-B — 백엔드 features API + lifespan + cluster_query +
trip_view_builder.

**컨텍스트**: PR-A (#15) 머지 후 후속. `kor-travel-map` 라이브러리 client는
아직 Sprint 2 라이브러리측 placeholder (실 구현 없음) — Pinvi는 Protocol 정의 +
lazy import 패턴으로 인터페이스 박음. 실 client 주입은 라이브러리 ready 시 후속 PR-B2.

**신규 / 갱신**:

- `apps/api/app/etl_bridge/__init__.py` 신규 디렉토리
- `apps/api/app/etl_bridge/kor_travel_map.py` 신규 — `KorTravelMapClient` Protocol (8 메서드)
  - `kor_travel_map_lifespan` FastAPI lifespan (lazy import, 라이브러리 미주입 시 503)
  - `KorTravelMapClientDep` 의존성 alias
- `apps/api/app/schemas/feature.py` 신규 — Coord / BBox / FeatureSummary /
  FeatureCluster / FeaturesInBoundsResponse / FeatureDetail / WeatherTimepoint /
  FeatureWeatherCard / FeatureRequestCreate / FeatureRequestResponse
- `apps/api/app/api/v1/features.py` 신규 — 6 endpoint (in-bounds / nearby /
  search / get / weather / POST requests)
- `apps/api/app/services/cluster_query.py` 신규 — zoom → mode (sido / sigungu /
  dbscan / individual) + 각 모드 PostGIS raw SQL. TripDayPoi `attachment_id` PK +
  `(trip_id, day_index)` FK 정합
- `apps/api/app/services/trip_view_builder.py` 신규 — `app.trips ↔ feature.feature`
  batch join (N+1 회피) + `feature_link_broken_at` 처리
- `apps/api/app/main.py` — lifespan 합성 (기존 + kor_travel_map_lifespan)
- `apps/api/app/api/v1/__init__.py` — features router 등록
- `packages/schemas/src/feature.ts` 신규 — Zod 11개 schema, 한국 범위 검증 (ADR-018)
- `packages/api-client/src/endpoints/feature.ts` 신규 — 6 endpoint client
- 테스트: `tests/unit/test_feature_schemas.py` (Pydantic validation) +
  `tests/unit/test_cluster_query.py` (zoom → mode 매트릭스)

**제약 / 책임 분리**:

- Pinvi는 wrapper 만들지 않음 (ADR-005) — Protocol은 type contract라 OK
- 라이브러리 client는 lifespan에서 lazy import — placeholder 상태에서는
  ImportError → `None` 으로 두고 503 fallback
- 사용자 데이터 (trip / poi) join은 Pinvi 책임, feature 데이터는 라이브러리
  batch 호출

**다음**: 본 PR 머지 → Sprint 4 PR-C (프론트엔드 — apps/web/components/map/\* +
지도 lib) → PR-D (라이브러리 PR sync + E2E + v0.1.0 tag).

## 2026-05-27 15:00 (claude)

**작업**: Sprint 4 진입 PR-A — GitHub Actions workflow 5개 복원 (ADR-021).
Sprint 1~3 동안 비활성이었던 CI/CD 부활.

**컨텍스트**: PR #14 (Sprint 4~6 plan)에서 ADR-021로 결정 박힘. 본 PR이 실제
workflow YAML을 복원하는 첫 단계. Sprint 4 본격 코드 구현 (features API + 지도
UI) 은 후속 PR.

**복원 / 신규**:

- `.github/workflows/api.yml` 복원 — ruff + format check + mypy --strict +
  pytest + alembic upgrade (PostGIS service container)
- `.github/workflows/web.yml` 복원 — npm ci + lint + typecheck + build
- `.github/workflows/etl.yml` 복원 — ruff + pytest (placeholder, Sprint 5 본격)
- `.github/workflows/codex-pr-review.yml` 복원 — PR open/ready_for_review 자동
  Codex 리뷰 + 코멘트 (`docs/runbooks/pr-review-sprint4.md`)
- `.github/workflows/codex-pr-monitor.yml` 복원 — 5분 cron으로 review 마커
  없는 PR 재리뷰
- `.github/workflows/README.md` 신규 — workflow 인덱스 + branch protection
  설정 안내
- `docs/runbooks/secrets.md` 신규 — GitHub Actions secret 카탈로그
  (`OPENAI_API_KEY` 등, 2026-06-02 사용자 지시로 API key 미사용 정책에 의해 superseded)

**복원 source**: `git show dd11f04~1:.github/workflows/<file>` — Sprint 1 머지
직전 (커밋 `dd11f04` "chore: remove GitHub Actions workflows") 의 직전 상태.

**다음**: PR 머지 → 사용자가 GitHub UI에서 (1) `OPENAI_API_KEY` secret 등록 +
(2) branch protection 활성 → Sprint 4 본격 코드 PR (PR-B 백엔드 / PR-C 프론트엔드).
이 다음 행동은 2026-06-02 T-062에서 superseded: API key는 쓰지 않고, `main-pr-only`
repository ruleset을 적용했다.

## 2026-05-27 13:30 (claude)

**작업**: Sprint 4~6 plan 정밀화 + 릴리즈 마일스톤 (v0.1.0 / v0.2.0 / v1.0.0)

- ADR-018~023 6건 박음. AI agent가 본 문서들만 보고 자율 진행 가능하도록 상세화.

**컨텍스트**: 사용자 8개 지시 일괄 반영:

1. 외부 인터페이스 MCP 서버 — 마지막 Sprint (Sprint 6, v1.0)에 포함 (ADR-019)
2. 지도 = `maplibre-vworld-js` — 공통 기능 라이브러리 PR / Pinvi 전용 분리 명시,
   v0.1.0 게이트 (Sprint 4)
3. GitHub Actions CI/CD 재활성 — Sprint 4 진입 시 (ADR-021, 이전 비활성 결정 뒤집기)
4. T100~T106, T108 진행, T107 보류 — Gemini 별 repo로 분리 (ADR-020)
5. T108 하드웨어 확장 — N150 16GB / NVMe 1TB / Ubuntu 26.04 + Odroid 병행 (ADR-023)
6. 한국 전용 geofencing — Cloudflare WAF + nginx geo + FastAPI middleware 3중
   안전망 (ADR-018)
7. Backup/Restore + UI — 핫스왑 패턴 (ADR-022)
8. Admin Grafana iframe embed — `/admin/grafana` (Sprint 5)

**신규 / 갱신 파일**:

- `docs/decisions.md` — ADR-018 ~ ADR-023 6건 박음
- `docs/sprints/README.md` — 릴리즈 마일스톤 표 + Sprint 1~3 머지 표시
- `docs/sprints/SPRINT-4.md` — v0.1.0 closure + CI/CD 재활성 + §5 라이브러리
  PR / Pinvi 전용 분류 + §6 v0.1.0 절차 + §7 workflow 복원
- `docs/sprints/SPRINT-5.md` — Grafana embed + Backup/Restore 1차 + v0.2.0 tag
- `docs/sprints/SPRINT-6.md` — MCP 외부 인터페이스 + Backup UI 핫스왑 + T108
  Odroid+N150 + Korean geofencing + T-107 defer + E2E 9 시나리오 (기존 6 + 3
  신규) + v1.0.0 tag
- `docs/tasks.md` — T-100~~T-106 상태 갱신 + T-107 deferred + T-108 확장 +
  신규 T-109~~T-114 backlog
- `docs/architecture/mcp-server.md` 신규 — ADR-019 1차 reference
- `docs/architecture/korea-only-policy.md` 신규 — ADR-018 1차 reference
- `docs/architecture/backup-restore.md` 신규 — ADR-022 1차 reference
- `docs/runbooks/mcp-server.md` 신규 — 토큰 발급 / 운영 / 트러블슈팅
- `docs/runbooks/korea-only.md` 신규 — Cloudflare WAF + nginx geo 설정 +
  GeoIP 갱신
- `docs/runbooks/backup-restore.md` 신규 — backup / restore / 핫스왑 절차
- `docs/runbooks/grafana-admin-embed.md` 신규 — Grafana iframe + CSP
- `docs/runbooks/README.md` — 새 runbook 5개 인덱스 갱신
- `docs/integrations/maplibre-vworld.md` — §6에 책임 분류 (라이브러리 PR / Pinvi
  전용 / 분류 변경 절차) 추가
- `CLAUDE.md` — 현 단계 갱신 + §7 인덱스에 4개 신규 문서 추가
- `AGENTS.md` — 릴리즈 로드맵 표 신설

**다음**: PR 생성. 머지 후 사용자 결정 — Sprint 4 진입 PR 시작 (지도 + CI/CD
복원).

## 2026-05-26 23:30 (claude)

**작업**: ADR-017 박음 — CodeGraph 인덱스 + agent별 고정 worktree 운영. 별 PR로
분리 (Sprint 3 admin PR과 무관).

**컨텍스트**: 사용자 지시:

- Claude Code / OpenAI Codex / Google Antigravity 2.0 세 도구가 동시 편집 →
  고정 worktree로 격리 (`geo-claude` / `geo-codex` / `geo-antigravity`).
- 작업마다 worktree 새로 만들지 않고 **브랜치만** 새로 (`git fetch && git
switch -c agent/<agent>-<task> main`).
- `colbymchenry/codegraph`로 의미 인덱스 — worktree마다 1회 `codegraph init -i`,
  이후 task 시작 시 `codegraph sync`.
- `.codegraph/`는 `.gitignore`.

**신규 / 갱신**:

- `docs/decisions.md` — ADR-017 박음
- `docs/runbooks/codegraph-worktrees.md` 신규 — 1회 setup + task 흐름 + 도구별
  메모 + trunk 관계
- `docs/runbooks/README.md` — 인덱스 갱신
- `.gitignore` — `.codegraph/` 추가
- `CLAUDE.md` — 머리 호환성 박스에 worktree 정책 추가 + DO NOT #6 (trunk 직접
  편집 금지) + §7 빠른 문서 검색에 runbook 추가
- `AGENTS.md` — "개발 환경 정책" 머리에 Worktree + CodeGraph 섹션 + 브랜치 명명
  컨벤션 갱신 (`agent/<agent>-<task>`)

**다음**: PR 생성 후 머지 → 실제 codegraph 설치 + geo-claude worktree 생성 +
init -i 실행.

## 2026-05-26 22:00 (claude)

**작업**: Sprint 3 진입 — Admin RBAC + audit chain + 사용자 목록/상세 + force-verify/disable + 이메일 큐 + 감사 로그 chain 검증 + 13페이지 frontend skeleton.

**Backend** (`apps/api/app/`):

- `core/rbac.py` — `require_role()` 의존성. 미권한 → **404** (존재 자체 숨김, SPEC V8 M-4)
- `services/admin_audit.py` — `append_admin_audit()` (prev_hash + content_hash 자동 계산, append-only trigger 호환)
- `services/admin_users.py` — `force_verify` / `disable_user` / `list_users` / `mask_email`
- `schemas/admin.py` — AdminUserSummary (마스킹) / AdminUserDetail (정식) / AdminActionRequest (사유 필수) / AdminAuditEntry / AdminPagedResponse
- `api/v1/admin/users.py` — GET `/admin/users` (page/limit/status_filter), GET `/admin/users/{id}`, POST `{id}/force-verify`, POST `{id}/disable`
- `api/v1/admin/audit.py` — GET `/admin/audit` + GET `/admin/audit/verify-chain` (cpo 권한 전용)
- `api/v1/admin/emails.py` — GET `/admin/emails` (status_filter) + POST `{id}/resend`
- `api/v1/__init__.py` — `admin_router` 통합

**Frontend** (`apps/web/`):

- `app/(admin)/admin/layout.tsx` — 사이드바 13개 + `/auth/me` RBAC guard (admin/operator/cpo 외 → /admin/login)
- `app/(admin)/admin/login/page.tsx` — admin role 검증 후 router push
- `app/(admin)/admin/page.tsx` — 대시보드 8 카드 placeholder
- `app/(admin)/admin/users/page.tsx` — DataTable + status filter + pagination
- `app/(admin)/admin/users/[user_id]/page.tsx` — 상세 + force-verify/disable 다이얼로그 (access_reason 필수)
- `app/(admin)/admin/emails/page.tsx` — DataTable + status filter + 재발송 버튼
- `app/(admin)/admin/audit/page.tsx` — DataTable + chain 검증 버튼
- `app/(admin)/admin/{trips,features,pois,etl,api-calls,feature-requests,category-mapping,seed,reset}/page.tsx` — Placeholder (Sprint 4~6 결선)
- `components/admin/{AdminPage,DataTable,Placeholder}.tsx` — 공통 chrome

**packages**:

- `packages/schemas/src/admin.ts` — Admin Zod 스키마 + envelope
- `packages/api-client/src/endpoints/admin.ts` — listUsers/getUser/forceVerify/disableUser/listAudit/verifyChain/listEmails/resendEmail
- `packages/design-tokens/{tailwind-preset.cjs,src/colors.ts}` — `error-bg` / `success-text` / `success-bg` 시맨틱 색 추가

**테스트**: `tests/unit/test_admin_users.py` (mask_email), `tests/unit/test_admin_audit_hash.py` (chain 안정성/연결).

**제약 유지**: GitHub CI/CD 없음 (local WSL only). main 직접 push 금지 (PR-only).

---

## 2026-05-26 17:00 (claude)

**작업**: Sprint 2 진입 — 도메인 API + DB + 4 분리 동의 + Resend webhook + 위치 감사 + Storage presigned.

**신규 Alembic** (`apps/api/alembic/versions/20260602_*`):

- `0001_trips_and_share` — `trips` + `trip_companions` + `trip_share_links`
- `0002_pois_collate_c` — `trip_days` + `trip_day_pois` (`sort_order TEXT COLLATE "C"`, SPEC V8 E-6 Critical)
- `0003_audit_chain` — `location_access_log` + `admin_audit_log` (content_hash chain + append-only trigger)
- `0004_email_queue_and_api_log` — `email_queue` + `api_call_log` + `user_oauth_identities` + `oauth_login_states`
- `0005_notice_plans_and_attachments` — `notice_plans` + `notice_pois` + `plan_poi_attachments` (단일 테이블 4 대상)

**신규 모델**: trip / trip_day / poi / companion / share_link / audit / email_queue / api_call_log / oauth_identity / notice_plan / attachment

**신규 Pydantic schema**: trip / poi / consent / share_link / notice / storage / oauth.
**신규 Zod schema** (공용): trip / poi / notice-plan / storage.

**신규 services**:

- `hash_chain` — content_hash + GENESIS_HASH
- `lexorank` — between/before/after (POI sort_order, COLLATE "C" 일관)
- `trip` — CRUD + 동반자 + 공유 토큰 발급/revoke + optimistic lock
- `poi` — CRUD + reorder + sort_order conflict 처리
- `consent` — 4 분리 동의 + demographic 부작용 (`gender`/`birth_year_month`/`residence_sigungu_code` NULL)
- `rustfs_storage` — presigned PUT URL 생성 (실서명은 Sprint 5)

**신규 미들웨어**:

- `location_audit` — 좌표 query 자동 detect + `app.location_access_log` chain 적재
- `api_call_logging` — httpx event_hook → `app.api_call_log`

**신규 라우터**:

- `/trips` + `/trips/{id}` (CRUD, If-Match) + `/trips/{id}/share-tokens`
- `/trips/{id}/pois` (CRUD) + `/trips/{id}/pois/reorder` (LexoRank batch)
- `/users/me/profile/complete` + `/users/me/consents` + withdraw
- `/storage/upload-urls` (presigned PUT)
- `/webhooks/resend` (Svix 서명은 Sprint 5에 실 검증)

**프론트**:

- `apps/web/lib/locationAdapter.ts` — `navigator.geolocation` LocationAdapter
- `apps/web/app/(auth)/profile-complete/page.tsx` — 4 분리 동의 UI + (선택) demographic 항목

**단위 테스트**: hash_chain (chain link 검증) / lexorank / consent schema (필수 동의 누락 / demographic 부작용) / storage keys

**보류 (Sprint 2 후속 PR 또는 Sprint 3 시작 PR로 분리)**:

- Google / Naver / Kakao OAuth start/callback 라우터 (모델·schema·migration 박혀 있음)
- Resend Webhook Svix 서명 (Sprint 5)
- Notice plan copy 흐름 (라우터 미작성, schema·model만)
- 통합 테스트 (PostGIS testcontainer + Alembic + httpx ASGI) — DoD pytest sanity는 단위만

**다음**: PR push + 머지 대기 → Sprint 3 (Admin 콘솔 + RBAC + audit chain integration + seed) 진입.

## 2026-05-26 13:00 (claude)

**작업**: 지도 클라이언트를 내부 라이브러리 `maplibre-vworld-js`로 전환
(ADR-015) + AI 에이전트 도구 다중 지원 (`AGENTS.md` ↔ `CLAUDE.md` 동기 정책,
ADR-016).

**컨텍스트**: 사용자 두 요청:

1. "kakao map 쪽은 내부 라이브러리인 maplibre-vworld-js로 대체. 관련 내용 변경
   하고, 추가로 maplibre-vworld-js에 필요한 기능을 정리한 문서를 만들 것."
2. "CLAUDE.md 외 codex와 antigravity 에서도 대응할 수 있도록 AGENTS.md도 항상
   함께 수정."

`maplibre-vworld-js`는 사용자가 보유한 내부 라이브러리 (`F:\dev\maplibre-vworld-js`,
Antigravity 2.0 + Gemini 3.1 Pro로 작성). VWorld + MapLibre GL JS 선언형 React
통합. `VWorldMap` / `ClusterLayer` / `PolygonArea` / `RouteLine` / `Popup` +
도메인 마커 (`PlaceMarker` / `PriceMarker` / `WeatherMarker`) generic primitive
제공 (이후 리팩터로 `MarkerClusterer` → `ClusterLayer`, `MapPopup` → `Popup`
이름 변경, Pinvi 전용 wrapper / 팔레트는 라이브러리에서 제거).

**신규 파일**:

- `docs/integrations/maplibre-vworld.md` — 라이브러리 식별자 + 환경변수 +
  사용 패턴 + 16색 매핑 + 라이브러리 보강 필요 카탈로그 (§6)

**갱신 (Kakao → maplibre-vworld-js)**:

- `docs/integrations/kakao-map.md` — 폐기 표시 + 이전 가이드 표
- `docs/integrations/README.md` — 인덱스
- `docs/architecture/frontend.md` — 스택 표
- `docs/architecture/map-marker-design.md` — Mapbox token 정책
- `docs/architecture/user-location.md` — `setCenter` / `flyTo` → 선언형 prop
- `docs/api/features.md` — zoom 7~19 (VWorld 한계) / Kakao 한도 → VWorld 한도
- `docs/api/common.md` — CSP `connect-src` VWorld 추가
- `docs/spec/v8/00-infrastructure.md` — CSP
- `docs/spec/v8/03-frontend.md` — 스택 채택 표
- `docs/spec/v8/05-execution.md` — A-1 #4 결정 정정
- `docs/sprints/SPRINT-4.md` — 지도 어댑터 / ADR 후보 → ADR-015
- `docs/runbooks/docker-app.md` — 환경변수
- `docs/compliance/data-policy.md` — Kakao Map TOS → VWorld
- `docs/compliance/pipa.md` — 위탁자 (VWorld 추가, Kakao는 OAuth만)
- `docs/conventions/geospatial.md` — Kakao lat-lng 어댑터 폐기
- `docs/integrations/sentry.md` / `loki.md` — Kakao 언급 정정
- `docs/data-sources/README.md` — 지도 SDK 항목
- `docs/compliance/README.md` — provider 목록
- `README.md` — 의존 라이브러리

**ADR 추가**:

- **ADR-015** 지도 클라이언트 변경 (Kakao Maps SDK → `maplibre-vworld-js`)
- **ADR-016** AI 에이전트 도구 다중 지원 — `AGENTS.md` ↔ `CLAUDE.md` 동기 정책

**진입 가이드 강화**:

- `AGENTS.md` 머리 — "AI 에이전트 도구 지원 — `AGENTS.md` 단일 진실" 섹션 +
  도구별 1차 진입 표 (Claude / Codex / Antigravity / Cursor)
- `CLAUDE.md` 머리 — 호환성 안내 추가
- `SKILL.md` 머리 — 도구별 진입 안내
- `docs/agent-guide.md` 머리 — 동기 룰 + §7.1 PR 체크리스트에 동기 항목 추가

**결정**:

- 라이브러리에 `wrapper class` 만들지 않음 (ADR-005 mirror) — 부족 기능 발견
  시 `maplibre-vworld-js` 저장소에 PR
- 좌표 변환 어댑터 (`apps/web/lib/coordAdapter.ts`) 제거 — VWorld는 GeoJSON
  순서 `(lng, lat)` 그대로
- Kakao Local 검색 / 모빌리티 길찾기는 라이브러리 함수 (`kor-travel-map.search`)
  또는 OR-Tools 직선 거리로 대체

**다음**: PR 생성.

## 2026-05-26 02:00 (claude)

**작업**: v1 자산 전수 조사 + 누락 항목 일괄 반영 + 문서 일관성 정리 + AI agent
friendly 보강 (ADR-014).

**컨텍스트**: 사용자 요청. v2 골격 + SPEC V8 + frontend/location/notice 반영
이후, v1의 9개월 운영 자산을 빠짐없이 v2 문서로 가져오고 문서 일관성 정리.

**v1 전수 조사** (`docs/v1-to-v2-mapping.md`):

- v1 docs/ 84개 (api/architecture/data-sources/decisions/execplan/integrations/
  runbooks/skills/PROJECT_BRIEF), apps/api 80+, apps/web 30+, scripts 13, infra 2
- ✅ / 🚚 / 📋 / ⛔ / 🆕 상태로 매핑

**신규 작성** (본 PR — ~30 파일):

- `docs/api/` 11개: README / common / auth / users / trips / pois / features /
  notice-plans / storage / admin / public / regions / health / websocket
- `docs/integrations/` 9개: README / resend / social-login / gemini / telegram /
  kakao-map / sentry / loki
- `docs/runbooks/` 7개: README / local-dev / docker-app / etl / admin /
  file-storage / odroid-docker
- `docs/compliance/` 4개: README / lbs-act / pipa / data-policy
- `docs/conventions/` 6개: README / coding-style / database / testing /
  geospatial / normalization
- `docs/architecture/` 5개 추가: map-marker-design / youtube-travel-intelligence /
  mcp-tools / dagster-etl-bridge / api-contract
- `docs/data-sources/README.md` — cross-ref 인덱스
- `docs/v1-to-v2-mapping.md` — 매핑 매트릭스

**기존 문서 갱신**:

- `README.md` — 문서 인덱스 전면 강화 (역할별 그룹)
- `AGENTS.md` — "AI Agent 작업 진입 절차" 섹션 신규 + 작업 종류별 진입 문서표
- `CLAUDE.md` — §7 빠른 문서 검색 표 추가
- `docs/decisions.md` — ADR-014 박음

**결정**:

- v1 자산 cherry-pick X — 본 문서 + schema 정합성 기준으로 재작성 (특히
  notice_plans Sprint 2 재작성 결정 — ADR-013 mirror)
- v1의 `apps/api/app/etl/`, `dagster_etl/`, `core/{kex,kto}.py`,
  `services/kor_travel_map_*` 는 모두 폐기 (ADR-005 / ADR-006 mirror)
- v1 `docs/data-sources/*` 8개는 모두 라이브러리 위임 — 본 저장소는 인덱스만
- `pyXyz` 짧은 alias 사용 금지 (canonical `python-xyz-api`만)
- AI agent 진입 절차를 AGENTS.md / CLAUDE.md에 명시

**일관성 점검**:

- Pinvi vs `kor-travel-map` 책임 분담을 모든 신규 문서에 명시
- WSL 미러 모델 (ADR-004)이 모든 runbook에 일관 반영
- 환경변수 `PINVI_*` prefix 일관
- 좌표 lon-lat 순서 일관
- 시간 KST aware 일관
- audit log chain (content_hash) 일관
- 동의 4 분리 일관

**다음**: PR 작성 후 사용자 review.

## 2026-05-25 23:51 (codex)

**작업**: PR #9 Sprint 1 scaffolding CI 실패 리뷰 및 수정.

**변경 파일**:

- `apps/api/**` — ruff/mypy strict 실패 정리, JWT `expires_minutes=0` 만료 버그 수정,
  bootstrap admin password 기본값 제거, Alembic version table 생성 전 schema 보장
- `apps/etl/tests/test_definitions.py` — Dagster `Definitions.resolve_asset_graph()`
  API에 맞게 테스트 갱신
- `packages/*/src` — workspace source 패키지를 Next가 직접 transpile할 수 있도록
  내부 TS import의 `.js` 확장자 제거
- `apps/web/app/(auth)/verify-email/page.tsx`, `apps/web/next.config.mjs` — App Router
  Suspense boundary와 Next 15 config 경고 정리
- `package-lock.json`, `.github/workflows/web.yml` — Linux Node 컨테이너에서 lockfile
  생성 후 CI를 `npm ci` + cache 흐름으로 고정

**결정**: lockfile은 Windows npm이 아니라 Linux Node 컨테이너에서 생성한다. CI는
`npm ci`로 재현 가능한 설치를 강제한다.

**발견**: API unit test가 `expires_minutes=0`을 기본 만료 시간으로 처리하는 실제
토큰 만료 버그를 잡았다.

**다음**: 수정 commit push 후 PR #9 CI 재실행 확인.

## 2026-05-25 23:30 (claude)

**작업**: Frontend 스택 상세 + Expo 공용 패키지 + 위치 정보 사양 + v1 notice POI
도메인 보강.

**컨텍스트**: 사용자 요청 3가지:

1. Frontend는 React/Next.js/TanStack Query/Zod/Zustand/RHF/shadcn/ui/Tailwind 기반
   임을 상세 명시. DESIGN.md / palette HTML의 색상톤·UX 따름. 추후 Expo 대응을
   위해 주요 로직 + 데이터 정의 코드를 Next.js / Expo 공용으로 작성. Expo 프론트
   구성도 명시.
2. v1에서 notice POI 관련 문서/코드 확인해서 보강.
3. 웹/앱에서 사용자 위치 정보 획득을 기능 사양에 명시.

v1 탐색 결과: `notice_plans` 도메인은 SPEC V8 D-10의 `notice` feature와 **완전히
다른 개념**. v1 `notice_plans`는 Admin이 작성한 **추천 여행 plan** (사용자가 자기
trip으로 copy 가능). 같은 단어를 쓰는 두 개념이 v2에서 혼동되지 않도록 명명을
분리.

**신규 파일**:

- `docs/architecture/frontend.md` — Next.js + Expo 공용 monorepo 구조,
  `packages/{schemas,api-client,state,design-tokens,hooks,i18n}`, shadcn/ui +
  Tailwind 통합, Airbnb 톤 디자인 토큰, 컴포넌트별 가이드, React Native
  Compatibility 룰
- `docs/architecture/user-location.md` — `navigator.geolocation` /
  `expo-location` 어댑터 추상화, `useUserLocation` 공용 hook, 4 분리 동의
  연계, content_hash chain 적재, fallback chain, UI 가이드
- `docs/architecture/notice-plans.md` — 추천 여행 plan 도메인 (v1에서 가져옴),
  `notice_plans` + `notice_pois` + `plan_poi_attachments` 단일 테이블 4 대상,
  copy 흐름, RustFS 정합, "notice plan ≠ notice feature" 명명 분리

**갱신**:

- `docs/decisions.md` — ADR-011 (Frontend 스택 + Expo 공용), ADR-012 (위치
  정보), ADR-013 (Notice plan 이전 + 명명 분리)
- `docs/spec/v8/03-frontend.md` — 스택 표 갱신 (shadcn/ui 명시) + 새 문서
  cross-reference
- `docs/sprints/SPRINT-1.md` — `packages/*` skeleton 등록 항목 박음
- `docs/sprints/SPRINT-2.md` — notice_plans / plan_poi_attachments Alembic,
  공용 schema/api-client/state/hooks 활성화, 4 분리 동의 UI + 위치 audit
- `docs/sprints/SPRINT-4.md` — 사용자 notice plan listing + copy 다이얼로그 +
  지도 "내 위치로 이동" 버튼
- `docs/sprints/SPRINT-6.md` — Admin notice plan 작성기 UI
- `README.md`, `SKILL.md` — 새 문서 cross-reference + 도메인 어휘
  (Notice plan / Notice feature / Plan POI attachment)
- `docs/architecture.md` §2.2 — Frontend 섹션을 새 `architecture/frontend.md`
  로 위임 + 공용 패키지 + 위치 hook 명시

**v1에서 확인한 자산** (`v1` 브랜치):

- `apps/api/alembic/versions/20260521_0027_notice_plans.py`
- `apps/api/alembic/versions/20260522_0028_plan_poi_attachments.py`
- `apps/api/app/models/trip.py` (`NoticePlan`, `NoticePoi`, `PlanPoiAttachment`)
- `apps/api/app/schemas/notice.py`
- `apps/api/app/services/notice_plan.py` (copy 흐름)
- `apps/api/app/services/plan_poi_attachment.py`
- `apps/api/app/api/routes/notice.py`
- `apps/api/tests/test_notice_plans_api.py`
- `docs/architecture/plan-poi-attachments.md`

**결정**:

- shadcn/ui + Tailwind 채택 — DESIGN.md Airbnb 톤을 컴포넌트 레벨에서 customizing
- `packages/*` 공용 패키지를 v1.0 단계부터 박아 Expo 추가 비용 최소화
- 좌표 서버 전송 시 audit chain 자동 적재. 좌표 정밀도는 UI에 4자리 (~10m) 까지만
- v1 notice plan 도메인은 cherry-pick 안 함 — schema 정합성 위해 재작성 (Sprint 2)
- "notice plan" (Pinvi) vs "notice feature" (라이브러리) 명명 명시 분리

**다음**: PR #5에 추가 커밋 후 push. Sprint 1 진입 승인 시 `apps/` + `packages/`
scaffolding.

## 2026-05-25 22:27 (codex)

**작업**: Sprint 4까지 새 PR을 리뷰 → 상세 코멘트 → 코드 수정 → 기반 라이브러리
sync → 검증 → 머지하는 운영 지시를 문서화하고 자동 리뷰 프롬프트 및 5분 주기
PR 감시 workflow 보강.

**변경 파일**:

- `.github/workflows/codex-pr-review.yml` — PR 자동 리뷰 프롬프트를 장기 설계 관점,
  기반 라이브러리 sync, 상세 코멘트 구조 중심으로 보강 + head SHA 리뷰 마커 추가
- `.github/workflows/codex-pr-monitor.yml` — 5분마다 열린 PR을 감시하고 최신 head
  SHA 리뷰 마커가 없으면 Codex 리뷰 코멘트 작성
- `docs/runbooks/pr-review-sprint4.md` — Sprint 4까지 반복할 PR 운영 runbook 신규
- `AGENTS.md`, `CLAUDE.md`, `docs/agent-guide.md` — 새 PR 운영 지시 cross-reference
- `docs/resume.md`, `docs/tasks.md` — 운영 지시와 완료 항목 반영

**결정**: 변경량 최소화보다 Sprint 1~4 장기 설계 정합성을 우선한다. 올바른 수정
위치가 기반 라이브러리이면 Pinvi wrapper로 덮지 않고 라이브러리 PR → 머지 →
Pinvi sync 순서로 처리한다.

**발견**: Codex 앱의 자동화/모니터 도구는 현재 노출되지 않았고, GitHub PR 조작
도구만 노출된다. 따라서 지속 감시는 GitHub Actions schedule workflow로 구현했다.

**다음**: 새 PR이 올라오면 `docs/runbooks/pr-review-sprint4.md` 절차로 리뷰와
수정/머지 진행.

## 2026-05-25 22:00 (claude)

**작업**: SPEC V8 6편 반영 + v1 자산 일부 복원.

**컨텍스트**: 사용자가 외부 docx 6편(`spec_v8_0_infrastructure` ~ `spec_v8_5_execution`)
제공하면서 "Pinvi에 반영할 것들도 문서화"와 "v1에서 색상맵 html과 DESIGN.md를
v2로 끌고 와" 지시. SPEC V8은 v1 시점에 작성되었지만 후속 메모(M~~R)에 이미
`kor-travel-map` 책임 분리가 반영되어 있어, 본 저장소의 v2 골격(ADR-001~~009)과
정합되게 적용 노트만 작성하면 됨.

**신규 파일**:

- `docs/spec/v8/README.md` — 6편 인덱스 + 책임 매핑
- `docs/spec/v8/00-infrastructure.md` — Odroid M1S, RustFS, Sentry, Loki, 위치정보법
- `docs/spec/v8/01-data.md` — 7 Feature, PostGIS, Record Linkage (라이브러리 위임)
- `docs/spec/v8/02-backend.md` — FastAPI 스택, JWT/OAuth, Resend, OR-Tools
- `docs/spec/v8/03-frontend.md` — Next.js 15, 16색 팔레트, 우클릭, 실시간
- `docs/spec/v8/04-admin.md` — 13 페이지, RBAC, audit chain, debug 콘솔
- `docs/spec/v8/05-execution.md` — 결정 6건, Sprint 1~6
- `docs/design/marker-palette.md` — P-01~P-16 + 카테고리 매핑
- `docs/sprints/SPRINT-2.md` — 도메인 API + DB
- `docs/sprints/SPRINT-3.md` — Admin 데이터 디버그 (Sprint 4 전)
- `docs/sprints/SPRINT-4.md` — 지도 + 사용자 UI
- `docs/sprints/SPRINT-5.md` — 실시간 + ETL + Loki
- `docs/sprints/SPRINT-6.md` — 일정 최적화 + LBS 신고 + 법무

**복원 (v1 → v2)**:

- `airbnb-marker-palette.html` (저장소 루트, 색상 시각 reference)
- `DESIGN.md` (저장소 루트, Airbnb 디자인 토큰 가이드 — 브랜드 확정 전 임시)

**갱신**:

- `docs/decisions.md` ADR-010 추가 (SPEC V8 채택)
- `docs/sprints/README.md` — Sprint 2~6 인덱스 추가
- `docs/sprints/SPRINT-1.md` — SPEC V8 cross-ref §8

**결정**:

- SPEC V8 N-7.2의 "ext4 직접 작업본 + NTFS export" 모델은 ADR-004로 정정 유지
- SPEC V8 D~E (feature schema)는 `kor-travel-map`이 소유 (ADR-003)
- SPEC V8 M-14의 `users.role` RBAC를 따름 (`is_admin BOOLEAN` 정정)
- LBS 사업자 신고는 Sprint 6에 박음 (출시 전 필수)
- Sprint 3 (Admin) ≺ Sprint 4 (지도) 순서 유지

**발견**: SPEC V8 원본의 후속 메모(2026-05-16 ~ 05-20)가 이미 `kor-travel-map`
분리와 wrapper 금지 원칙을 명시 — v2 골격의 ADR-001/002/003/005와 자연스럽게
정합. 별도 충돌 해소 불필요.

**다음**: PR 갱신 (`docs/bootstrap-v2-skeleton` 브랜치에 추가 커밋 후 push).

## 2026-05-25 19:30 (claude)

**작업**: v2 재시작 — v1 보존 + main 골격 재작성.

**컨텍스트**: 사용자 지시. v1은 9개월 운영하면서 책임 경계가 흐려지고 WSL/NTFS
작업 흐름이 두 번 흔들렸다. 사용자 결정으로 (1) `codex/wsl-test-mirror-docs`
브랜치의 unstaged 변경을 마지막 v1 commit으로 박음, (2) v1 브랜치를 main과 동일
시점에서 분기 + origin push, (3) main에서 모든 추적 파일 git rm + 캐시/빌드 정리,
(4) `kor-travel-map`의 문서 구조(README/CLAUDE/AGENTS/SKILL/docs/) 패턴을 본
저장소 컨텍스트로 미러링.

**변경 파일** (신규):

- `.gitignore` — `kor-travel-map` 패턴 + Pinvi dataset/refdocs 보존 정책
- `.gitattributes` — text=auto eol=lf + binary 분류
- `README.md` — 정체성, 빠른 시작, 문서 지도
- `CLAUDE.md` — 1쪽 진입 요약 (Claude Code 우선 진입)
- `AGENTS.md` — 작업 룰, 식별자, 책임 경계
- `SKILL.md` — 도메인 어휘, DO NOT 20항, 자주 묻는 작업
- `docs/architecture.md` — 큰 그림, 의존 방향, Pinvi ↔ kor-travel-map
- `docs/agent-guide.md` — 결정·기록 5종, ADR 규약, PR 워크플로
- `docs/dev-environment.md` — WSL 미러 단일 모델, rsync 절차, 부트스트랩
- `docs/decisions.md` — ADR-001 ~ ADR-009 (v2 시작 결정)
- `docs/journal.md` — 본 파일
- `docs/resume.md` — 다음 한 작업
- `docs/tasks.md` — 백로그
- `docs/data-model.md` — app 도메인 (사용자/여행계획/POI 첨부)
- `docs/postgres-schema.md` — app schema DDL/인덱스 골격
- `docs/test-strategy.md` — 단위/통합/e2e 경계
- `docs/kor-travel-map-integration.md` — DI helper 패턴 + Dagster asset 사용
- `docs/sprints/README.md` — Sprint 1~N 개요
- `docs/sprints/SPRINT-1.md` — 코드 작성 단계 진입 PR plan

**삭제**:

- `.codex/`, `.dockerignore`, `AGENTS.md`(구), `DESIGN.md`, `README.md`(구),
  `airbnb-marker-palette.html`, `apps/`, `config/`, `docs/`(구), `infra/`,
  `package-lock.json`, `package.json`, `scripts/`, `skills/`
- (보존) `.gitattributes`, `.gitignore` (재작성), `.claude/`, `.env`, `dataset/`,
  `refdocs/` (`.gitignore` 보호 항목)

**Git 흐름**:

1. `codex/wsl-test-mirror-docs` 브랜치의 unstaged 변경 16개 → `bc83fb1 Mirror docs
back to WSL test mirror workflow` 커밋 + origin push.
2. `main`을 codex tip(`bc83fb1`)으로 fast-forward.
3. `v1` 브랜치 생성(main의 현재 시점) + origin push.
4. main에서 v2 골격 신규 작성 (본 PR).

**ADR 적용**:

- ADR-001 — v1 보존 + v2 재시작
- ADR-002 — Pinvi ↔ `kor-travel-map` 함수 직접 호출
- ADR-003 — schema 책임 분담 (`app`/`ops` = Pinvi, `feature`/`provider_sync`
  = `kor-travel-map`)
- ADR-004 — WSL 미러 단일 모델
- ADR-005 — provider 어댑터 wrapper 금지
- ADR-006 — Dagster code location 분리 (`apps/etl`)
- ADR-007 — PR-only workflow + main branch protection
- ADR-008 — Postgres extension `x_extension` schema 분리
- ADR-009 — 한국어 문서 정책

**다음**:

- 사용자 review → v2 골격 PR로 main에 push (현재 작업 디렉토리에서 작성된 결과).
- Sprint 1 진입 승인 시 `apps/{api,web,etl}` + `infra/` + `packages/` scaffolding
  첫 PR (`docs/sprints/SPRINT-1.md` 참고).
- v1의 자산(Resend 통합, 소셜 로그인, Notice plan, RustFS Storage API 등)은 v2에서
  한 건씩 ADR로 결정하고 가져온다.

## 2026-08-14 — T-VN-40 canonical importer response seal·관리 UI

- `20260814_0055`가 terminal import response의 source tuple을 DB trigger로 결박하고 downgrade를
  fail-close했다. 304 receipt는 동일 collection/revision/ETag/hash/count의 prior immutable proof를
  재사용한 뒤 current canonical POI와 exact 대조한다.
- Map canonical projection은 generic plan/POI PATCH·DELETE·reorder로 변경할 수 없도록 하고, admin
  response에 source discriminator를 노출했다. canonical import API/UI typed contract와 Playwright
  idempotency·409 recovery 시나리오를 추가했다.
- paired Map service provenance revision을 `13e1852b8049ebd3e1ce6eb58fe16e208cea45e0`로 갱신했다.

## 2026-11-20 — API·ETL 전체 사용 shared Python graph 정렬

- API/ETL은 `uv lock --upgrade`로 전체 graph를 갱신하되 실제 사용하는 Common76 catalog 교집합을 exact 선택했다. guard는 immutable `694b814ce625778d31b6aa57b8ae2c8c4f22a752`의 `--strict-python-application --constraints build-constraints.txt --python-build-tools --python-version 3.12`를 소비한다. consumer merge 전에 이 head의 canonical main ancestry를 확인한다.
- AWS SDK/core는 이번 batch의 `1.44.7`로 고정했다. 이후 릴리스를 추적하지 않는다. 미사용 psycopg3를 추가하지 않았고 ETL Dagster `1.13.24`/postgres `0.29.24` 및 psycopg2-binary `2.9.13`은 유지한다. Common Python ref `67efe2e546ecef41e54a866bf4862d608ace343d`도 유지하고, KASI Git 입력은 canonical `4259e574468435355be79d3fe85b394249ab1989`로 맞춘다.
- build isolation의 pluggy/tomlkit, ETL setuptools를 catalog에 맞췄다. Docker API/ETL과 ETL CI의 pip bootstrap은 `pip==26.3`과 **실제 `--constraint` 입력**을 함께 소비한다. 앱 lock에 installer 전용 package를 추가하지 않는다. `--build-constraint`만으로 bootstrap pip가 설치된다고 주장하지 않는다. 기존 installer/lock 계약 테스트가 bootstrap과 guard 입력도 결박한다.
- 로컬 독립 Python3.12.13 환경에서 초기 API unit 2,365 PASS/기존 9 skip, ETL 82 PASS, Mypy 292 files, 양쪽 Ruff/pip check가 통과했다. 최종 AWS patch/tooling delta 후 API lock·provenance·storage 105 PASS, ETL lock 11 PASS, 양쪽 constrained wheel build와 실제 설치본 교집합 Common76 guard failing=0이다. 초기 ETL focused 실패는 새 `--constraint`가 포함된 실제 명령의 기존 literal 기대를 누락한 한 곳으로, 기대를 실제 계약에 맞춘 뒤 11 PASS를 확인했다.
- API app/ETL 구현, DB schema/Alembic, contracts, web/mobile/Map 및 Common frontend tgz bytes는 a041 기준과 동일하다. 이 기록은 source/로컬 설치 검증이다. 실제 accepted 런타임은 a041/SDK625이며 UI는 a049를 유지한다. 새 source normal/native/public SDK QA는 CI·merge 이후 별도로 수행하고, mobile EAS는 NOT_RUN이다.
