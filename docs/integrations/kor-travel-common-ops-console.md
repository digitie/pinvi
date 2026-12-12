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
