# kor-travel-common 공용 운영 콘솔(ops console) — PinVi 채택 포인터

> **정본은 kor-travel-common이다.** 설계 [`docs/architecture/ops-console.md`](https://github.com/digitie/kor-travel-common/blob/main/docs/architecture/ops-console.md)
> (accepted 2026-12-12, common PR #112), 결정 [ADR-022](https://github.com/digitie/kor-travel-common/blob/main/docs/adr/022-ops-live-websocket-protocol-and-fanout.md)
> (WS 실시간 채널·이벤트 원장·fan-out), [ADR-023](https://github.com/digitie/kor-travel-common/blob/main/docs/adr/023-ops-telemetry-commonization-reopens-adr-020.md)
> (요청 ID·로그·호출 로그 공통화, common ADR-020 일부 대체). 이 문서는 PinVi에 무엇을 뜻하는지만 요약하고 계약을 복사하지 않는다.
> 채택 작업은 `docs/tasks.md`의 `T-OPS-CONSOLE`.

## 단계

common P0(공용 프리미티브 — Python `kortravelcommon` `ops` extra, `@kor-travel/ui` 계약 타입·`ops-status` 레지스트리·`useOpsLive`·
`ActionButton`·`JsonModal`)가 먼저다. **PinVi는 P1 — 진행 중(common P0 먼저)**, Map도 P1, geo·transport·weather는 P2(나중, 다른 에이전트),
호스트 지표는 P3(kor-travel-docker-manager 외부 선행).

## PinVi에 뜻하는 것

- **채택 화면**: 운영 개요·Dagster 카탈로그·job 상세·실행 상세·실패 알림·스케줄·센서·데이터셋 신선도·자원·실시간 지표·API 호출·로그
  (공용 관리자 셸 "운영" 묶음, 앱 고유 화면은 확장 칸). PinVi P1의 우선 범위는 **요청 타임라인·로그·API 호출**이다.
- **대체되는 PinVi 자산**: `GET /admin/debug/request/{request_id}`(앱 간 요청 타임라인 — 공용 `GET {ops}/timeline/{request_id}`의 선례),
  `GET /admin/debug/logs/{system,api-calls}`와 5초 polling `stream/status`(→ `log.tail` topic), `api_call_logging` httpx hook과
  `app.api_call_log`(→ 공용 `ops.calllog` 훅·`ops_call_log` 레코드, 이 hook이 이식 원천), `GET /admin/etl/summary` + common
  `DagsterOperations` 30초 polling(→ 공용 카탈로그·실행 상세 + 원장 WS).
- **백엔드 계약**: `{ops}`는 PinVi 관리자 접두 아래에 둔다. 공용 접미사(`capabilities`·`overview`·`dagster/*`·`failures`·`datasets`·
  `resources`·`calls/*`·`logs`·`timeline/{request_id}`·`actions`), 공용 envelope·서명 keyset cursor. 쓰기는 `POST {ops}/actions` 하나
  (`Idempotency-Key`, 결과 `accepted·unchanged·blocked·unknown·rejected`, 서버가 `allowed_actions` 판정). 기존 RBAC(권한 없으면 404)·
  JWT 쿠키 세션이 scope(`ops:read`·`ops:logs`·`ops:metrics`)로 바뀐다.
- **WS `{ops}/live`**: 브라우저가 PinVi **API origin에 직접** 붙는다(Next BFF 중계 없음). 세션이 API에 있으므로 ticket은 API가
  `POST {ops}/live/ticket`으로 발급한다. 서버 `Origin` 허용 목록(관리자 화면 origin만) + 30초 1회용 ticket(`Sec-WebSocket-Protocol`로
  전달, 서버는 `kt-ops-live.v1`만 되돌림), lease 15분 뒤 `since` 재개. 사용자 기능인 trip WS(`/ws/trips/{trip_id}`, ADR-035)는 이
  채널과 분리되며 옮기지 않는다(close code 어휘만 공유).
- **이벤트 원장**: PinVi DB에 `ops_event`(transactional outbox). 도메인 쓰기와 같은 transaction에서 `emit_event`, commit 순서 `seq`,
  두 번 미루는 deferred trigger로 원장 잠금이 transaction의 마지막 잠금이다. runtime 역할은 `emit_event` EXECUTE만, 보존 24시간.
- **Dagster 브리지**: API 프로세스 중 leader 하나(전용 세션 advisory lock + epoch fencing)가 **PinVi 자체 Dagster instance**를
  2~5초 적응형 polling해 run·step·schedule·sensor 변화를 원장에 낸다(공용 webserver가 아니다).
- **지표**: 호스트·컨테이너는 Prometheus(Manager 소유), DB 활동은 Manager가 PinVi DB에 만든 `ops_monitor` `SECURITY DEFINER` 함수.
- **경보**: 다섯 앱 공용 Telegram 운영 bot·그룹 하나(메시지에 앱 이름, 비밀은 Manager 주입). PinVi 사용자 알림 Telegram outbox와는 별개다.
- **가림·보존**: 가림 규칙 정본은 common `kortravelcommon/ops/redaction.json`(앱은 더할 수만 있다 — 기존 `sanitize_url`을 대체),
  저장 전·외부 전송 전·응답 직렬화 전 적용, 원장에 자유 텍스트 없음. 보존: 원장 24시간·`ops_log` 14일·요청 로그 7일·호출 로그 30일·
  `ops_action` 400일(지금 `app.api_call_log`는 보존 없음).

## 채택 현황(PinVi P1)

| 단계 | 브랜치·PR | 내용 |
|---|---|---|
| P1-1 | `claude/ops-console-p1-backend` (#873) | migration 0112 `ops_console` 스키마(common DDL 생성기 — 원장·ticket claim·브리지 상태·`ops_action`·`ops_log`·`ops_request_log`·`ops_call_log`), 요청 ID·호출·요청·system 로그 |
| P1-2 | `claude/ops-console-p1-rest` (#874) | `{ops}` 로그·호출·요청 타임라인 REST, WS `{ops}/live` |
| P1-3 | `claude/ops-console-p1-dagster` | Dagster 브리지·파이프라인 REST(`overview`·`dagster/*`·`failures`)·동작(`POST {ops}/actions`), migration 0113 |

P1-3에서 열린 것:

- **capability** `overview`·`dagster`·`failures`(+ P1-2의 `logs`·`calls`·`live`). 경로: `GET overview`, `GET dagster/catalog`,
  `GET dagster/jobs/{job_key}`, `GET dagster/runs`(서명 cursor), `GET dagster/runs/{run_id}`·`/events`(`ops:logs`)·`/stall`(`ops:metrics`),
  `GET dagster/schedules`, `GET failures`·`GET failures/{signature}`, `POST actions`·`GET actions/{action_id}`·`POST actions/{action_id}/recover`.
  응답 모델은 common py `0.1.0.dev10` 정본 `Ops*`(`kortravelcommon.ops.models`)다. 목록은 `{items}` — `OpsFailureList`·`OpsScheduleList`,
  common에 wrapper가 없는 실행 목록·실행 이벤트는 `app/schemas/ops_console.py`의 `RunListData`·`RunEventListData`. `failures/{signature}`는
  `OpsFailureSignature` 하나(발생 run은 `GET dagster/runs?signature=`). 개요는 `provided`로 PinVi가 주는 카드만 밝힌다.
- **브리지**: common `DagsterBridge`를 API lifespan에서 띄운다(`app/services/ops_console_bridge.py`). leader 선출은 같은 DSN의 **NullPool**
  전용 엔진, `code_locations=[PINVI_DAGSTER_LOCATION_NAME]`, live hub 연결(휘발 `dagster.run_log`). `on_run_finished`가 같은 fenced
  transaction에서 `ops_run_summary`·실패 서명(§8)·발생·경보 전달 행과 `failure.signature` 이벤트(자유 텍스트 없음)를 쓴다. leader는 Dagster
  조회 성공·실패가 바뀔 때 `dependency.health`(`dagster`)를, 60초마다 schedule·sensor 변화(`dagster.schedule`·`dagster.sensor`)를 낸다.
  `PINVI_OPS_BRIDGE_ENABLED=false`면 띄우지 않는다. Dagster 불통은 common 브리지 backoff(1→60초), 요청 경로 영향 없음.
- **동작**: `run.cancel`(2, `SAFE_TERMINATE` — 대기·실행 중이고 `canTerminate`)·`run.force_terminate`(3, 끝나지 않은 모든 run, 문구 = run_id
  앞 8자, admin만)·`run.reexecute`(1)·`schedule.start/stop`·`sensor.start/stop`(1)·`failure.ack`(0, memo 가림)·`failure.mute`(2, 1~168시간)·
  `failure.unmute`(0). run 상세 목록은 common `run_allowed_actions` + PinVi 역할(`FORBIDDEN`)·원본당 재실행 1회(`ALREADY_REEXECUTED`).
  common `ActionStore`(멱등·재생 `Idempotency-Replayed`·mismatch 409·lease 만료 `unknown`). "결과 확인"(`GET actions/{id}`, recover의
  첫 단계)은 대상을 다시 조회해 효과가 확인되면 `resolve_unknown`으로 확정하고(다시 실행하지 않는다), 아니면 recover가 역할·tier를 다시
  확인한 뒤 새 시도로 다시 보낸다. `dry_run` 항목은 PinVi UI가 ui 0.2.11 이상이 된 뒤에만 낸다.
- **경보**: `ops_alert_delivery`. 운영 Telegram 비밀(Manager canonical env `KT_OPS_TELEGRAM_BOT_TOKEN`·`KT_OPS_TELEGRAM_CHAT_ID`)이 없으면 `disabled`, 있으면 `pending` →
  commit 뒤 전송(`[{KT_OPS_APP}] job · signature` 첫 줄, 분류 코드만) → `sent`·`failed`. 전송은 common `ops.alert_delivery.TelegramAlerter.send_text`
  (요청마다 만드는 전용 client, `PINVI_TELEGRAM_API_BASE`는 `api_base`로, 잘못된 설정은 `TELEGRAM_BAD_CONFIG`, 그 밖 실패는 대문자 분류 코드)이고
  사용자 알림용 `app.clients.telegram`·시스템 알림 outbox(`ops_console.ops_outbox`)와 섞지 않는다. 예약·결과 갱신(`_claim`·`deliver`)은 0113 표 모양(별도 예약 시각 없음) 때문에 PinVi SQL이다 — common
  `claim_alerts`·`finish_alert`는 `next_attempt_at`·`job_key` 열을 전제한다. leader sweeper가 실패·미전송을 5·15·35·75분… 간격으로
  5회까지 다시 보낸다(하루 지나면 포기, at-least-once).

### 수집 일정 화면(보기만)

`/admin/ops/collections`(일정, 부하, 상세). common `CollectionConsole`과 `OpsCollectionsScreen`을 쓴다. 붙이는 법의 정본은 common
`docs/runbooks/dagster-adoption.md` §23이다.

- **보기만 한다**: 일정 여섯 개가 모두 잠겨 있고 이유가 함께 보인다. 주기 바꾸기와 지금 실행은 없다. `applier`를 주지 않아 동작이 나오지 않고
  `collection_preview` 경로도 열지 않는다. 주기는 `apps/etl/pinvi/etl/schedules.py`에서만 바꾼다.
- **백업은 여기에 없다**: 백업은 PinVi의 Dagster 일정이 아니라 Manager가 돌린다. 관리자 백업 화면에서 본다.
- **설명**: `apps/api/app/services/ops_collections_catalog.py`. 일정을 더하면 여기, `ops_registry.py`, ETL의 `label`을 함께 고친다(시험이 견준다).
- **표**: migration `20261223_0120`이 `ops_console`에 셋을 만든다. API와 ETL이 같은 runtime 역할로 접속하므로 권한은 한 번 준다. 저장한 주기 표는
  읽기만, 부하 기록은 지우지 못한다. 오래된 기록은 API의 보존 삭제가 `purge_collection_loads`로 지운다(90일, job마다 최근 2,000회).
- **측정**: ETL code server가 실행마다 CPU, 메모리, 디스크, DB를 잰다(`apps/etl/pinvi/etl/collection_loads.py`). 실행의 자원(`db`,
  `notification_planner`, `kor_travel_weather`)이 시작할 때 자기 실행을 알린다. 새 job은 이 셋 중 하나를 써야 부하가 남는다.
- **다른 앱의 일정**: 겹치는 시각을 보이려고 공유 Dagster의 모든 코드 위치를 읽는다. 읽기 질의만 보내는 별도 통로
  (`PinviDagsterGraphQL.read_shared`)를 쓴다. 다른 앱의 이름과 시각만 보이고 바꿀 수 없다.

### PinVi 고유 편차(이유)

- **스키마 `ops_console`**: `ops`는 M05 봉인 객체 자리라 섞지 않는다. `app` 밖이라 M05 catalog fingerprint·`--schema=app` 백업 범위 밖.
- **정비 역할 대신 보존 기간 고정 함수**: PinVi에는 별도 정비 login이 없다. 기간을 본문에 고정한 `SECURITY DEFINER` 함수
  (`purge_expired`·`advance_ledger_watermark`·`purge_pipeline_expired`·`purge_collection_loads`)만 runtime에 열어 감사·관측 행을 기간 전에 지울 수 없게 한다.
  그래서 직접 DELETE하는 common `ops.purge.purge_older_than`은 쓰지 않고, 주기 실행만 common `wait_and_purge`로 돈다(기동 직후 한 번 더).
- **파이프라인 표는 PinVi DDL**(0113): common dev10 생성기에도 `ops_run_summary`·`ops_failure_*`·`ops_alert_delivery`가 없어 설계 §8 열 그대로
  만들었다. common이 생성기를 내면 그 문장으로 바꾼다. 전달 상태에 `disabled`를 더했다(§2.3 `delivery` domain).
- **계약 모델**: common dev10 정본 `Ops*`를 그대로 쓴다. PinVi가 두는 것은 common에 없는 목록 wrapper(`InboundListData`·`RunListData`·
  `RunEventListData`)뿐이다.
- **`/calls/outbound/list` 확장**: 호출 표 화면용 PinVi 확장(common `CallRecord` 항목).
- **Dagster 인스턴스**: PinVi location을 읽는다. 자체 instance든 공유 webserver든 레지스트리 scope 주입(`dagster/code_location` tag·repository
  selector 덮어쓰기)과 응답 `repositoryOrigin` 필터로 다른 앱 run은 보이지도 바뀌지도 않는다(수집 일정 화면의 읽기만 예외). 문서는 `app/services/ops_dagster.py`의
  `OPS_DAGSTER_DOCUMENTS`이고 ETL 시험(`apps/etl/tests/test_ops_dagster_operations_schema.py`)이 잠긴 dagster 스키마로 검증한다.
- **재실행 멱등**: native Dagster webserver에는 `launchIdempotentRun`(common `dagster_webserver` 확장)이 없다. 그래서 `launchRunReexecution`을
  원본 run 단위 PinVi advisory 잠금 안에서 "대체 run(`kortravel/operator-source-run` tag)이 이미 있나" 확인 뒤 보낸다 — 원본 run당 1회
  불변(다른 `action_id`의 두 번째 요청은 `unchanged`)은 같고, `dagster_submission_key`는 쓰지 않는다(recover는 `kortravel/action_id` tag로 찾는다).
- **정체 추정**: DB 활동 함수(`ops_monitor`, Manager 외부 선행)와 procstat 수집기가 없어 `postgres`·`procstat` 원천이 `unavailable`, 추정은
  `UNKNOWN`(low). `suspected`는 경과 > `dagster/max_runtime`(없으면 600초)만 본다. `ops_run_summary`의 최대 CPU·RSS는 NULL이다.
- **서명 구성 요소**: PinVi ETL은 KASI·kor-travel-weather·API planner 호출을 `ops_call_log`에 run(`run_id`·`step_key`)과 함께 남기지만
  (`apps/etl/pinvi/etl/ops_calllog.py`, common `AsyncCallLogTransport`) 서명 산출은 아직 그 기록을 읽지 않고, GraphQL 오류에는 SQLSTATE가 없어
  `upstream`·`sqlstate`는 빈 값이다. 앱 frame 접두는 `pinvi`.
- **역할**: `admin`·`operator`가 콘솔 전체와 동작을, `run.force_terminate`는 `admin`만 한다. 그 밖 주체에는 경로 자체가 404다.

### 남은 일

- 화면 PR(공용 `@kor-travel/ui` 운영 화면 채택) 뒤 `GET /admin/etl/summary`·`DagsterOperations` 30초 polling 퇴역.
- `datasets`·`resources` capability(데이터셋 레지스트리·호스트 지표 — P3 외부 선행), run worker `application_name`·`kortravel/request_id`
  contextvar(체크리스트 ⑧), `run` 로그 원천(`GET logs?source=run`).
