## 2026-12-17 (claude) — 운영 경보 전송·보존 삭제 주기를 common으로

- 운영 경보 Telegram 전송(`ops_failures._send`)을 사용자 알림용 `app.clients.telegram.TelegramClient`에서 common
  `ops.alert_delivery.telegram_request`(Map과 같은 발송기)로 바꿨다. hook 없는 전용 client로 보내고 실패는 분류 코드만 남긴다
  (`TELEGRAM_HTTP_<status>`·`TELEGRAM_NETWORK`·`TELEGRAM_REJECTED`·`TELEGRAM_BAD_RESPONSE`; 옛 `BOT_FORBIDDEN`류 코드는 새 행에서 사라진다).
- 보존 삭제 주기(`_purge_loop`)를 common `ops.purge.wait_and_purge`로 바꿨다. 기동 직후 한 번 지우는 동작은 그대로 둔다(interval보다 자주 재시작해도 삭제가 돈다).
  삭제 자체는 그대로 `SECURITY DEFINER` 함수다 — runtime 역할에 DELETE가 없어 common `purge_older_than`은 쓸 수 없다(공용화 남은 틈).
- 예약·결과 갱신 SQL은 0113 표 모양(예약 시각 열 없음)이라 common `claim_alerts`·`finish_alert`로 못 옮겼다(남은 틈).
- 다음: ETL 아웃바운드 호출 기록(`ops.calllog`) 배선.
