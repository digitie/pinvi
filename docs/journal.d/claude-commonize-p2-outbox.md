## 2026-12-17 (claude) — 시스템 Telegram 알림 outbox를 common `ops.outbox`로 이관(공용화 2단계 B18)

- 무엇: `app.telegram_system_notification_outbox` + 자체 drain(`process_pending_telegram_batch`)을 kor-travel-common
  `kortravelcommon.ops.outbox`(통합 브랜치 8b0797fe 핀)로 바꿨다. 설계 정본은 common `docs/architecture/ops-outbox.md` §6.
  - migration `20261218_0117_common_ops_outbox`(처음 0116 — main #916 0116 뒤로 재번호): `outbox_upgrade_sql(cfg)`로 `ops_console.ops_outbox`를 만들고(지문 시험
    `tests/unit/test_ops_outbox_migration.py`), 옛 대기 행을 §6.3 문장으로 옮긴 뒤 옛 행은 `skipped`(경로 없는 행 `failed`)로
    닫는다. 옛 표는 지우지 않는다. downgrade는 대기 행을 옛 표로 되돌린다.
  - 적재: `enqueue_user_notification`·`enqueue_admin_notification` → common `enqueue`(수신자 `user:<id>`·`admin`, payload 모양
    유지). ETL 실패 sensor·보존 알림도 같은 표에 common `enqueue`와 같은 한 문장으로 적재하고 `dedupe_key`
    (`<분류>:<run id>`)로 한 번만 넣는다.
  - 전송: `_drain_loop`가 common `process_outbox(..., send=TelegramOutboxSender(client, resolve), on_result=...)`를 돈다.
    `resolve`가 봇/Admin chat 미설정·대상 없음을 `SendOutcome(skipped=True)`로, 대상(default → 최신 enabled)을
    `TelegramDestination`으로 돌려주고, `on_result`가 대상 `last_send_status`와 403(`bot_forbidden`) 비활성화·세대 변경을
    세대가 그대로일 때만 기록한다. 예약 잠금 키 3(원장 1·브리지 2와 다름). 운영 경보는 다른 봇(`KT_OPS_TELEGRAM_BOT_TOKEN`)이라
    `share_alert_budget=False`, `alert_budget_index_sql` 없음.
  - 호출 기록: common 전송 경계는 event hook 있는 client를 거부하므로 `ApiCallLoggingTransport`(transport 래퍼)를 더해
    `ops_call_log`(target `telegram`) 관측을 유지했다(live e2e NTF-012 증거 경로).
  - 보존: PinVi에는 정비 login이 없어 common `purge_outbox`(정비 역할 DELETE) 대신 같은 두 문장을 기간 고정
    `SECURITY DEFINER` 함수 `ops_console.purge_outbox_expired`(본문 30일·행 90일)로 두고 `run_body_retention`이 함께 부른다.
    runtime ACL 복구(`bootstrap-pinvi-runtime-role.sh`)에 outbox 권한 블록과 0117 exact-head 분기를 더했다.
  - 배포 중 옛 API·ETL 코드가 옛 표에 넣는 행은 새 worker의 `sweep_legacy_outbox`가 같은 규칙으로 옮기고 닫는다(SKIP LOCKED —
    옛 worker가 쥔 행은 건드리지 않아 같은 알림을 두 번 보내지 않는다). 운영 요약(admin ETL·Dagster asset)과 cache-target
    경계 대기 수는 새 표를 읽는다.
- 동작 차이: 수신자별 초당 1·분당 18, 봇 초당 25건 한도. 400·401·403·404·`ok=false`는 즉시 영구 실패(옛 worker는 소진까지
  재시도). 본문 4096자 초과·잘못된 봇 키 형식은 `TELEGRAM_BAD_DESTINATION` 영구 실패. `PINVI_TELEGRAM_API_BASE`는 이 경로에 쓰이지
  않는다(common 경계가 Telegram 공개 API 주소 고정). `ops_console`은 `--schema=app` 백업 밖이라 복원 때 미전송 알림은 되살아나지
  않는다. 보존 알림 dedupe는 새 표 기준이라 이관 당일 7일 조회 창 안의 이미 보낸 알림이 한 번 더 나갈 수 있다.
- 다음: 옛 표·모델(`TelegramNotificationOutbox`)·`sweep_legacy_outbox`를 지우는 cleanup migration(모든 API·ETL이 0117 코드로
  올라간 뒤). common `TelegramOutboxSender`에 `api_base` 인자가 생기면 `PINVI_TELEGRAM_API_BASE`를 다시 잇는다. 일정 알림
  (`telegram_notifications`·deliveries)의 common outbox 이관은 별도(chunk 진행 표 유지 여부 결정 필요).
