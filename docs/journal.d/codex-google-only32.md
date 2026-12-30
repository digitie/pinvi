## 2026-12-30 (codex) — 지도 전용 Google 로그인 API와 독립 저장소

- 기존 Google 콜백에서 지도 state만 별도로 처리한다. Google용 PKCE와 클라이언트용 PKCE를 분리하고 교환권을 한 번만 소비한다. Fuel·EV와 Forest는 별도 DB와 역할을 쓴다. 사용자 식별은 각 DB의 Google 주체만 사용한다. 이메일은 검증 후 기록하며 PinVi 사용자와 세션에는 연결하지 않는다.
- 배포 전 지도 리비전과 관련된 변경을 걷어 PinVi Alembic head는 기존 20261229_0125다. 전용 DB 설치와 연결 조건은 [지도 인증 계획](execplan/map-auth.md)에 있다.
- Ubuntu-26.04 WSL2 ext4에서 격리 PostgreSQL 18.6에 설치 SQL을 반복 적용했다. 사용자·세션 보존, 서로 다른 DB의 로그인 거부, PinVi DB에 전용 스키마 설치 거부를 확인했다. API 관련 시험 256건, 추가 인증·관리자 등 90건 통과. PostgreSQL 저장값만 검사하는 메모리 변형 1건은 기존 조건대로 생략했다. Ruff, 포맷, 엄격한 mypy, OpenAPI 일치 검사 통과.
- Google HTTP는 모의 응답을 사용했다. 실제 Google 인증, 운영 DB·Manager 설정, 전체 배포·브라우저·실기기 연동은 미실행이다.
- 다음: 독립 검토 후 전용 역할별 자격과 API 환경 연결을 확인한다.
