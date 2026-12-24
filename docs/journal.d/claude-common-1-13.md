## 2026-12-24 (claude) — kor-travel-common 1.13.0·UI 1.11.0 채택 (T-COMMON-113)

- `test_cache_target_causal_canary.py`의 `database_not_quiescent`: PostgreSQL은 transaction을 끝낼 때 lock을 먼저 놓고 그다음에 자기 상태를
  `idle`로 적는다. 동시 finalize 시험에서 lock을 받은 쪽이 그 사이에 앞 세션을 아직 도는 것으로 셌다. 서비스가 판정하기 직전에 앞 세션이 빠지기를
  최대 10초 기다린다. 시험만 바꿨고 서비스의 판정은 그대로다.
- 되돌릴 커밋을 `bb9bbbf1`로 바꿨다.
