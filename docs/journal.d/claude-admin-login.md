## 2026-12-23 (claude) — 관리자 로그인 분리 1단계 (T-ADMIN-LOGIN, ADR-089)

- 관리 화면은 관리자 전용 계정(kor-travel-common T-523)으로 로그인하고, 관리 API는 웹 서버를 거쳐 부른다. 일반 사용자, 앱, 소셜 세션으로는
  관리 API가 열리지 않고 관리자 세션으로는 사용자 API가 열리지 않는다. 라우터 전체를 도는 시험으로 지킨다.
- migration `20261223_0118`: `app.admin_accounts`와 `app.admin_auth_events`를 더하고, 관리자가 채우는 열의 외래 키를 옮겼다. 기록의 값은
  바꾸지 않았다.
- 사용자에게 관리자 역할을 주고 빼는 API와 화면을 없앴다. 이미 준 권한은 `pinvi-admin-roles`로 뺀다.
- 배포와 전환 순서: [admin-login.md](runbooks/admin-login.md).
- 다음: 소유자가 새 로그인을 확인한 뒤 일반 계정의 관리자 권한을 뺀다. 그 뒤 관리 화면을 별도 주소로 옮긴다.
