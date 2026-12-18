## 2026-12-18 (claude) — cache target canary 동시 finalize를 lock 대기 뒤에 풀어 순서를 고정

- #917(앞선 세션 backend 대기)만으로는 부족했다. #916의 main 병합 뒤 CI에서 통합 shard 2·4가
  `test_cache_target_causal_canary.py`의 같은 지점(동시 `asyncio.gather` finalize, 줄 1040)에서
  `database_not_quiescent`로 다시 실패했다. main `1703438e`의 실패(줄 993)도 같은 지점이다.
- 실제 원인: 경계 서비스는 audit 직렬화 lock(`SHARE ROW EXCLUSIVE`)을 **기다리는** 같은 이름의 대기자만
  정숙 판정에서 뺀다(application_name만으로는 빼지 않는다). 두 finalize를 그냥 `gather`하면, 앞선 쪽이
  lock을 잡고 정숙 여부를 볼 때 뒤 쪽이 아직 lock 앞 문장(`SET TRANSACTION`·`SET LOCAL application_name`)
  사이에서 `idle in transaction`일 수 있다. 부하가 큰 CI shard에서 이 창이 드러났다. 서비스 동작(fail-closed)은
  바꾸지 않는다.
- 수정(시험만): `_finalize_twice_serialized`가 다른 이름의 세션으로 같은 lock을 먼저 잡고, 두 finalize가 모두
  그 lock을 기다리고 그 둘 말고 남은 non-idle 세션(앞 단계에서 막 닫힌 backend)이 빠진 것을 `pg_stat_activity`·`pg_locks`로
  확인한 뒤 놓는다(10초 안에 안 빠지면 그 세션 목록과 함께 실패). 첫 CI에서 두 대기자 확인만으로는 shard 4가 또 실패했다. 서비스가 빼 주도록 설계된 상태에서만
  정숙 판정이 일어나 순서가 항상 같다. #917의 대기(앞선 backend가 빠질 때까지)는 그대로 둔다.
- 검증: 로컬 WSL에서 canary 파일을 CPU 1개 고정·부하 아래 반복 통과. 최종 확인은 CI 통합 shard다.
