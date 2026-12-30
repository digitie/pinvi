## 2026-12-31 (codex) — Geo v2 서버 요청을 전용 키 헤더로 전환

- PinVi 987277a7의 URL 키 방식은 Geo #750의 v2 POST에서 거절된다. 주소 변환·역변환·검색·반경 조회와 재시도에 전용 키 헤더를 요청별로 적용했다. 미설정 시 요청 차단과 VWorld 대체 금지를 유지한다.
- 합성 키와 HTTPX 모의 전송으로 수정 전 5건 실패를 재현했다. 수정 후 `apps/api`에서 `python -m pytest -q --tb=no -p no:cacheprovider tests/unit/test_kor_travel_geo*.py tests/unit/test_outbound_provider_resilience.py tests/unit/test_log_redaction.py tests/unit/test_log_secret_leak.py` 80건 통과, `python -m mypy --strict app` 388개 파일과 변경한 Python 파일 4개의 Ruff 검사·형식 검사 모두 종료 코드 0.
- Geo #748(056404d1)의 키 추출·형식 검사와 #750(0a47c21c)의 공용 읽기 정책에 모의 요청 네 종류를 대조했다. 모두 헤더를 허용했고 #750은 URL 키 네 건을 거절했다. 실제 키·DB·운영 호출은 확인하지 않았다.
- 다음: CI와 독립 검토 후 [연동 문서](../integrations/kor-travel-geo.md)의 순서로 PinVi API를 먼저 전환하고 정상 조회를 확인한다.
