## 2026-12-13 (claude) — 공용 운영 콘솔 P1-1: `ops_console` 원장·저장 레코드와 관측 기록(T-OPS-CONSOLE, #873)

- kor-travel-common 공용 운영 콘솔(설계 `docs/architecture/ops-console.md`, ADR-022·023) PinVi 채택의 데이터 평면이다. common py는
  `0.1.0.dev10`(`f874eaf`, extra `ops`)로 핀했다.
- migration `20261212_0112`: `ops_console` 스키마에 common DDL 생성기로 원장(`ops_event`·pending·txmark·watermark·ticket claim·브리지 상태)과
  저장 레코드(`ops_action`·`ops_log`·`ops_request_log`·`ops_call_log`)를 만든다. 기존 `ops` 스키마는 M05 봉인 객체 자리라 섞지 않았다.
  `app` 밖이라 M05 catalog fingerprint·`--schema=app` 백업 범위에 들지 않는다(관측 데이터). 0112 이전 백업을 제자리 복원해도 재실행되도록
  `ops_console`을 지우고 다시 만든다. runtime 역할(`PINVI_APP_DB_USER`)은 common runtime 권한만 받고, 보존 삭제는 기간을 본문에 고정한
  `SECURITY DEFINER` 함수 둘(`purge_expired`·`advance_ledger_watermark`)만 연다(별도 정비 login이 없어서). `app.api_call_log`는 퇴역.
- 요청 ID는 common `RequestIdMiddleware` — 수신 `X-Request-Id`는 `PINVI_OPS_TRUST_INCOMING_REQUEST_ID`일 때만 믿는다(기본 서버 발급).
  관리자 감사 행은 헤더가 아니라 미들웨어가 정한 값(`app.core.request_ids.audit_request_id`)을 쓴다 — 감사·응답·호출 로그가 한 값이다.
- 아웃바운드 호출은 common `record_call`(예외 격리)로 `ops_call_log`에, URL은 common 규칙 + PinVi 추가(`OPS_REDACTOR`: 공유·저장소
  경로 token, `sig`)로 가린다. 인바운드 요청 로그·structlog JSON을 푸는 `OpsLogHandler`(`ops_log` + 원장 `log.tail`)·처리되지 않은 500
  로그·보존 삭제 loop(API lifespan, 1시간).
- 리뷰: 2인 적대 리뷰(DB·마이그레이션·보안 / 런타임·회귀) — 종료 drain 무한 대기, 0112 재실행, 감사 request ID 분기, 새 DB 복원에서
  bootstrap 권한 복구 실패를 고쳤다. CI가 찾은 IP host 가림 뒤 URL 파싱 예외(업무 호출까지 실패)는 common dev9가 근본 수정했다
  (`record_call`·구조 유지 가림) — PinVi 쪽 우회는 지웠다.
