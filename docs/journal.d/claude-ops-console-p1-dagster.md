## 2026-12-13 (claude) — 공용 운영 콘솔 P1-3: Dagster 브리지·실패 서명·파이프라인 REST·동작(T-OPS-CONSOLE, #875)

- #874 위에 쌓은 세 번째 백엔드 PR. common py `0.1.0.dev10`의 정본 `Ops*` 파이프라인 모델을 그대로 response_model로 쓴다
  (앱 사본 `app/schemas/ops_console_pipeline.py`는 지웠다 — common에 목록 wrapper가 없는 실행 목록·실행 이벤트만
  `app/schemas/ops_console.py`의 `{items}` 모델).
- migration `20261212_0113`: `ops_console`에 `ops_run_summary`·`ops_failure_signature`·`ops_failure_occurrence`·`ops_alert_delivery`
  (common 생성기에 없어 설계 §8 열 그대로), runtime 역할(`PINVI_APP_DB_USER`)은 SELECT·INSERT·UPDATE만, 보존은 기간을 본문에
  고정한 `purge_pipeline_expired`(run 요약·발생·전달 90일, 서명 180일). bootstrap `apply_ops_console_acl_repair`가 0113 표·함수까지
  복구하고(표가 있을 때만) 0112·0113 head 둘 다에서 돈다. M05 boundary·deploy-node·m05 head 시험을 0113으로.
- 브리지: common `DagsterBridge`를 API lifespan에서(NullPool leader 엔진, live hub). `on_run_finished`가 같은 fenced transaction에서
  run 요약·§8 서명·발생·경보 전달 행과 `failure.signature` 이벤트(자유 텍스트 없음)를 쓴다. 경보는 commit 뒤 전송(첫 줄
  `[{KT_OPS_APP}] job · signature`, 비밀은 Manager canonical env `KT_OPS_TELEGRAM_BOT_TOKEN`·`KT_OPS_TELEGRAM_CHAT_ID`), sweeper 재전송.
  `dependency.health`·`dagster.schedule`·`dagster.sensor` 변화 이벤트. 끄기 `PINVI_OPS_BRIDGE_ENABLED=false`.
- REST(`overview`·`dagster/*`·`failures`)와 `POST actions`(common `ActionStore`). run 상세 동작은 common `run_allowed_actions`
  (정상 취소 tier 2 `SAFE_TERMINATE`·강제 종료 tier 3 끝나지 않은 모든 run·재실행 tier 1) + PinVi 역할·원본당 재실행 1회.
  "결과 확인"(`GET actions/{id}`·recover의 첫 단계)은 대상 재조회로 효과가 확인되면 `ActionStore.resolve_unknown`으로 확정한다.
  `dry_run` 항목은 내지 않는다(PinVi UI가 ui 0.2.11 전). 자유 텍스트(`OpsRunEvent.message`·예외 고리 message·`sample_message`·ack memo)는
  `OPS_REDACTOR`로 가리고 `ops:logs` 없으면 뺀다.
- Dagster 문서는 `KtOps*` 레지스트리(`app/services/ops_dagster.py`, scope 주입·응답 위치 필터) — ETL 시험이 잠긴 dagster 스키마로 검증.
  native webserver에 `launchIdempotentRun`이 없어 재실행은 `launchRunReexecution` + 원본 run advisory 잠금·대체 run tag 확인.
- 다음: 화면 PR(공용 운영 화면 채택 뒤 `/admin/etl/summary` 퇴역), `datasets`·`resources` capability(P3), run worker
  `application_name`·`kortravel/request_id` contextvar.

- 0113에서 dev10 저장소 패치를 동결해 기존 0112 원장에도 재조회 확정 열·감사 보호 함수·열 권한을 적용한다.
