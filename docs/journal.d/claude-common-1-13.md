## 2026-12-24 (claude) — kor-travel-common 1.13.0·UI 1.11.0 채택 (T-COMMON-113)

- `test_cache_target_causal_canary.py`의 `database_not_quiescent`: PostgreSQL은 transaction을 끝낼 때 lock을 먼저 놓고 그다음에 자기 상태를
  `idle`로 적는다. 동시 finalize 시험에서 lock을 받은 쪽이 그 사이에 앞 세션을 아직 도는 것으로 셌다. 서비스가 판정하기 직전에 앞 세션이 빠지기를
  최대 10초 기다린다. 시험만 바꿨고 서비스의 판정은 그대로다.
- 되돌릴 커밋을 `bb9bbbf1`로 바꿨다.
- 작업 기록(`ops_action`)은 관리자에게는 모두, 운영자에게는 자기 것만 보인다. 대상별 이력뿐 아니라 로그의 audit, 요청 흐름, 개요의 최근 작업에도 같은
  조건을 붙였다. 요청 흐름의 관리자 감사 줄도 같다. 보이지 않는 다른 계정의 결과 미상 작업은 관리자만 확정한다.
- 실시간 `action` 이벤트는 `ops:audit` 권한이 있어야 온다. 화면이 쓰지 않으므로 아무에게도 주지 않았다. 감지기로 도는 수집은 PinVi에 없다.
- 방문 지역 다시 찾기는 실행을 마쳐 `deploy.md`에서 지웠다.
