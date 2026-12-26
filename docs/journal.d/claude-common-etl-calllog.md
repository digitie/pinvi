## 2026-12-17 (claude) — ETL 아웃바운드 호출도 운영 콘솔 호출 로그에

- `apps/etl`에 common `[ops]` extra를 더하고 `pinvi/etl/ops_calllog.py`를 만들었다. asset 본문을 `call_log_scope(context)`로 감싸면
  그 안에서 resource가 만든 httpx client가 common `AsyncCallLogTransport`를 거쳐 `ops_console.ops_call_log`에 run(`run_id`·`step_key`)과
  함께 남는다(Map `infra/outbound_http`·`dagster/ops_telemetry` 패턴, 싱크는 asset 범위 common `QueueCallSink`).
- 대상: KASI 특일(`kasi`, 라이브러리에 기록 transport를 단 session 주입), kor-travel-weather 보존 가드(`kor_travel_weather`),
  알림 planner의 API 호출(`pinvi_api`). schedule 평가의 동기 gate client는 범위 밖이라 기록하지 않는다.
- 켜짐: `PINVI_DATABASE_URL`이 있고 `PINVI_ETL_CALL_LOG_ENABLED`가 참이거나, 없으면 `PINVI_ENVIRONMENT`가 production·smoke.
- 남은 틈: 실패 서명의 `upstream`은 아직 이 기록을 읽지 않는다. KASI 라이브러리에 `http_transport` 인자가 없어 session을 PinVi가 만든다.
