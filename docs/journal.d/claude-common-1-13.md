## 2026-12-24 (claude) — kor-travel-common 1.13.1·UI 1.11.1 채택 (T-COMMON-113)

- `test_cache_target_causal_canary.py`의 `database_not_quiescent`: PostgreSQL의 autovacuum worker가 도는 세션으로 세어진 것이었다. worker가 뜨는
  간격을 1초로 줄이면 60번 중 2번 났고, 끄면 60번 모두 통과했다. 이 파일의 시험이 도는 동안만 autovacuum을 끈다. 서비스의 판정은 그대로다.
- Map #1732의 관리 명세를 동기화했다. Map이 병합되면 커밋 핀만 병합 커밋으로 옮긴다(`scripts/repin_openapi.py`).
- 되돌릴 커밋을 `bb9bbbf1`로 바꿨다.
- 작업 기록(`ops_action`)은 관리자에게는 모두, 운영자에게는 자기 것만 보인다. 대상별 이력뿐 아니라 로그의 audit, 요청 흐름, 개요의 최근 작업에도 같은
  조건을 붙였다. 요청 흐름의 관리자 감사 줄도 같다. 보이지 않는 다른 계정의 결과 미상 작업은 관리자만 확정한다.
- 실시간 `action` 이벤트는 `ops:audit` 권한이 있어야 온다. 화면이 쓰지 않으므로 아무에게도 주지 않았다. 감지기로 도는 수집은 PinVi에 없다.
- 방문 지역 다시 찾기는 실행을 마쳐 `deploy.md`에서 지웠다.
