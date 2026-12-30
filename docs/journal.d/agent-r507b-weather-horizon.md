## 2026-12-31 (codex) — 날씨 보존 기간 점검을 API 내부 인증 경로로 전환

- T-367의 매일 05시 점검에서 Dagster의 Weather 직접 호출을 제거했다. [보존 점검](integrations/kor-travel-weather.md)은 기존 알림 계획 인증을 사용한다. API만 날씨 서비스 자격을 사용하고 고정한 지점 탐색과 이력 조회를 한 번씩 수행한다.
- 로컬 API 관련 시험 248건, ETL 전체 172건, 기존 알림 통합 시험 54건 통과. 실제 앱과 ETL을 격리 PostgreSQL 및 합성 Weather 응답에 연결해 호출 두 건을 확인했다. API 형식·타입 및 OpenAPI 일치 검사, ETL Ruff 통과. 수정 뒤 추가한 설정 검사와 동시 실행 시험은 API 단위 시험에 포함했다.
- 다음: CI와 독립 검토 후 API부터 전환할 수 있는지 확인한다. 운영 변경과 실제 Weather 호출은 하지 않았다.
