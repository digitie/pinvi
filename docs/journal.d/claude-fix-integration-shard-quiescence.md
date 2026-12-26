## 2026-12-18 (claude) — 통합 shard 4 `database_not_quiescent` 경합 수정(cache target canary)

- 증상: #914(duration 기반 shard 분할) 이후 main의 `integration-test (4)`에서
  `test_cache_target_causal_canary.py`가 `database_not_quiescent`로 실패했다. main은
  `[DELETE]` 첫 `asyncio.gather` finalize(줄 993), #916은 preflight 첫 호출(줄 1072)이었다.
- 원인: 경계 서비스는 현재 DB의 다른 non-idle backend(`idle in transaction` 포함)가 있으면 거절한다.
  시험 DB 엔진은 NullPool이라 세션을 닫으면 바로 돌아오지만 서버 backend는 잠시 남는다. 실패는 모두
  앞선 경계 세션·시험(중단된 transaction으로 끝난 `[UPDATE]`, 의도적으로 연 held 세션)이 끝난 직후의 첫 경계
  호출이었다. shard 재배치로 부하가 큰 shard 4에서 이 창이 드러났다. 다른 시험이 세션을 연 채로 새는 흔적은
  없었다(로컬 shard 4 재현에서 남은 세션은 canary 자신의 held 세션뿐).
- 수정(시험만): canary 모듈에 autouse fixture `_quiescent_database`를 두어 각 시험 전에 다른 non-idle backend가
  빠질 때까지 최대 10초 기다린다(남으면 그 세션 목록과 함께 실패 — 새는 세션은 그대로 드러난다).
  held 세션은 `_held_boundary_transaction`으로 묶어 나갈 때 rollback하고 같은 대기를 한다.
  `pg_stat_activity`는 transaction 안에서 값을 유지하므로 대기 루프는 매번 rollback한다.
- 검증: 로컬 WSL에서 canary 파일을 CPU 1개 고정·부하 아래 3회 통과. 로컬에서는 main도 재현되지 않아
  최종 확인은 CI shard 4다.
