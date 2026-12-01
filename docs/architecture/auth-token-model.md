# 인증 토큰 모델(access JWT + httpOnly cookie) — 설계 문서

> 이 문서는 **ADR-032**의 세부 설계다. 결정과 상태는 [ADR-032](../decisions.md#adr-032-인증-토큰-기준은-access-jwt--httponly-cookie)이 정본이고, 아래의 번호 붙은 결정(`결정 N`·`§N`)도 ADR-032과 같은 효력을 가진다. 근거·대안의 전문과 세부 스펙·구현 기록은 이 문서가 정본이다.
> 아래 본문은 ADR에 있던 원문을 그대로 옮긴 것이며(2026-12-01), `결정 N`·`§N` 번호와 절 제목은 ADR 시절 그대로다 — 코드·문서의 `ADR-032 결정 N`·`ADR-032 §N` 인용은 이 문서의 같은 번호를 가리킨다.
> 본문의 상태 줄은 옮긴 날 기준 기록이다.
> 원 제목: 인증 토큰 기준은 access JWT + httpOnly cookie

- **상태**: accepted
- **날짜**: 2026-06-06
- **결정자**: 구현 기준 백필 (T-151)
- **컨텍스트**: Sprint 1~2에서 회원가입/로그인/OAuth vertical slice가 먼저 구현됐지만,
  Sprint 문서에는 인증 토큰 모델이 번호 미배정 placeholder로 남아 있었다. 현재 구현은
  `apps/api/app/core/security.py`, `core/deps.py`, `api/v1/auth.py`에 박혀 있다.
- **결정**:
  - 비밀번호 저장은 Argon2id hash를 사용한다.
  - 인증 성공 시 `pinvi_access` httpOnly cookie에 HS256 access JWT를 저장한다.
    access JWT는 `sub`, `exp`, `iat`, `typ=access`를 담고, 권한 판단은 토큰 claim이
    아니라 서버 DB 조회로 수행한다.
  - `pinvi_refresh`는 opaque httpOnly cookie로 내려보내되, 서버 저장/회전/폐기와
    `POST /auth/refresh` 완성은 T-134의 명시 후속으로 둔다.
  - cookie는 `SameSite=Lax`, 운영 환경 `Secure=true`, access 15분, refresh 7일을
    기본값으로 한다.
  - 현재 활성 OAuth provider는 Google뿐이다. Naver/Kakao는 T-122 future provider로
    보류하며 현재 런타임에서 사용하지 않는다.
- **결과**: 사용자 API는 browser cookie 기반으로 단순하게 시작하고, refresh session
  저장소가 완성될 때까지 재발급/강제 세션 폐기 기능은 제한된다. Admin/RBAC는 access
  token의 `sub`로 사용자를 찾은 뒤 DB roles를 기준으로 판단한다.
- **후속**: T-134에서 `user_sessions` persistence, refresh token rotation, logout all,
  세션 목록/폐기 UI를 구현한다. OAuth provider 확장은 T-122에서 별도 PR로 다룬다.
- **참조**: `docs/api/auth.md`, `docs/integrations/social-login.md`,
  `apps/api/app/core/security.py`, `apps/api/app/api/v1/auth.py`.
