## 2026-12-17 (claude) — 운영 경보 전송·보존 삭제 주기를 common으로

- 운영 경보 Telegram 전송(`ops_failures._send`)의 common 이관은 main #915(common 1.8.1, `TelegramAlerter.send_text`)가 먼저
  들어가 그쪽을 그대로 쓴다 — 이 작업이 처음 넣었던 `telegram_request` 경로와 그 단위 시험(`test_ops_alert_send.py`)은 merge에서 뺐다.
- 보존 삭제 주기(`_purge_loop`)를 common `ops.purge.wait_and_purge`로 바꿨다. 기동 직후 한 번 지우는 동작은 그대로 둔다(interval보다 자주 재시작해도 삭제가 돈다).
  삭제 자체는 그대로 `SECURITY DEFINER` 함수다 — runtime 역할에 DELETE가 없어 common `purge_older_than`은 쓸 수 없다(공용화 남은 틈).
- 예약·결과 갱신 SQL은 0113 표 모양(예약 시각 열 없음)이라 common `claim_alerts`·`finish_alert`로 못 옮겼다(남은 틈).
