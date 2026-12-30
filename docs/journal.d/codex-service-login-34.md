## 2026-12-31 (codex) — 지도 로그인 분리와 PinVi Google 로그인 공용화

- [지도 로그인 분리](execplan/map-auth.md)에 따라 PinVi에서 지도 인증 경로와 전용 DB 의존을 제거했다. 회원 DB의 CONNECT 점검 도구는 분리해 보존했다. 기존 Map M05와 날씨 보존 경로는 유지한다.
- Google 코드 교환·PKCE·검증을 Common에 연결했다. 웹의 로그인 유지 선택과 웹·앱의 요청 본문 처리를 공용화했다. PinVi 계정, 타 제공자와 세션 정책, 모바일 딥링크는 유지한다.
- Ubuntu-26.04 WSL2 ext4에서 Common 로컬 구현과 연계해 API 408건, 웹 46건, 모바일 23건이 통과했다. 격리 PostgreSQL 18 권한 검사와 OpenAPI, Ruff, mypy, 웹·앱 TypeScript 검사를 통과했다. 실제 Google·단말·운영 검증은 하지 않았다.
- 후속 작업은 Common 최종 배포본과 잠금 파일 반영 후 재검증이다.
