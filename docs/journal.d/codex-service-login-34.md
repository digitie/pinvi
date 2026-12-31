## 2026-12-31 (codex) — 지도 로그인 분리와 PinVi Google 로그인 공용화

- [지도 로그인 분리](execplan/map-auth.md)에 따라 PinVi에서 지도 인증 경로와 전용 DB 의존을 제거했다. 회원 DB의 CONNECT 점검 도구는 분리해 보존했다. 기존 Map M05와 날씨 보존 경로는 유지한다.
- Google 코드 교환·PKCE·검증을 Common에 연결했다. 웹의 로그인 유지 선택과 웹·앱의 요청 본문 처리를 공용화했다. PinVi 계정, 타 제공자와 세션 정책, 모바일 딥링크는 유지한다.
- Ubuntu-26.04 WSL2 ext4에서 Common 로컬 구현과 연계해 API 408건, 웹 46건, 모바일 23건이 통과했다. 격리 PostgreSQL 18 권한 검사와 OpenAPI, Ruff, mypy, 웹·앱 TypeScript 검사를 통과했다. 실제 Google·단말·운영 검증은 하지 않았다.
- Android Google 로그인은 일회용 nonce로 ID 토큰을 검증하고 기존 OAuth 상태를 원자적으로 소비한다. 네이티브 로그인을 사용할 수 없을 때만 브라우저로 전환한다. 로그아웃 시 기기 자격 증명 상태를 초기화한다.
- Common Python 1.20.0과 UI·tokens 1.19.0을 적용했다. 모바일은 웹 UI와 Radix 없이 로컬 패키지 `@pinvi/mobile-login`을 사용한다. `python3 scripts/mobile-login.py --write`로 발행 UI에서 로그인 JS·타입과 Expo Android 모듈을 복사한다. CI는 원장 SRI, 원본 바이트와 Android 단일 연결을 확인한다. API는 service-login extra를 사용하고 ETL은 기존 extra를 유지한다.
- 배포용 wheel과 연계한 API 173건, 웹 44건, 모바일 35건, API 클라이언트 10건과 Common 소비자 검사, Android 네이티브 모듈 자동 연결 검사를 통과했다.
