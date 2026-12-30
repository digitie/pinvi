# 인증 API (`/auth/*`)

이메일 가입 + verify + JWT 로그인 + Google/Naver/Kakao OAuth + 비밀번호 재설정.
공통 규약은 [`common.md`](./common.md). 소셜 로그인 흐름 디테일은
[`docs/integrations/social-login.md`](../integrations/social-login.md).

현재 OAuth provider는 **Google, Naver, Kakao**다. `/auth/oauth/providers`는 세 provider를
반환하고 설정값이 없는 provider는 `enabled: false`다.

## 1. 모델

| 테이블                         | 용도                                                                        |
| ------------------------------ | --------------------------------------------------------------------------- |
| `app.users`                    | 계정 (`email` UNIQUE, `password_hash` Argon2id nullable for social-only)    |
| `app.user_sessions`            | refresh 토큰 hash + IP/UA + 만료/폐기 + 회전 계열·로그인 유지·절대 만료     |
| `app.user_email_verifications` | verify/reset 토큰 (해시만 저장)                                             |
| `app.user_oauth_identities`    | provider + provider_user_id (Google `sub`, Naver `response.id`, Kakao `id`) |
| `app.user_consents`            | 4 분리 동의 (`tos`/`privacy`/`lbs_tos`/`location_collection`/...)           |
| `app.oauth_login_states`       | OAuth state/nonce/PKCE hash, TTL 10분                                       |

자세히는 `docs/data-model.md` + `docs/postgres-schema.md`.

## 2. 이메일 가입 / verify

### 2.1 `POST /auth/register`

```http
POST /auth/register
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "MinLen8...",
  "nickname": "user-nick",
  "consents": [
    { "consent_type": "tos", "version": "v1.0" },
    { "consent_type": "privacy", "version": "v1.0" },
    { "consent_type": "lbs_tos", "version": "v1.0" },
    { "consent_type": "location_collection", "version": "v1.0" },
    { "consent_type": "marketing", "version": "v1.0" }
  ]
}
```

응답 201:

```jsonc
{
  "data": {
    "user": {
      "user_id": "uuid",
      "email": "user@example.com",
      "status": "pending_verification",
      "email_verified_at": null,
    },
    "verification_email_dispatched": true,
  },
}
```

- Argon2id로 `password_hash` 저장 (passlib 또는 `argon2-cffi`)
- 가입 화면에서 필수 4종 동의(`tos`, `privacy`, `lbs_tos`, `location_collection`)를
  받아 `app.user_consents`에 같은 트랜잭션으로 저장한다.
- `marketing`은 선택 동의다. `demographic_use`는 성별/생년월/거주지 입력이 있는
  프로필 보강 단계에서만 받는다.
- `app.user_email_verifications` row + Resend로 verify 메일 발송
  (`PINVI_RESEND_API_KEY` 미설정 시 console-log 모드)
- Resend HTTP 오류 → `503 SERVICE_UNAVAILABLE` + 트랜잭션 롤백
  (`verification_email_dispatched: false`)

에러:

- `409 EMAIL_ALREADY_USED` — 동일 email 활성 row 있음
- `422 VALIDATION_ERROR` — 형식/길이/약한 비밀번호
- `422 VALIDATION_ERROR` — 필수 약관 동의 누락 또는 동의 항목 중복
- `429 RATE_LIMITED`

### 2.2 `POST /auth/verify-email`

```http
POST /auth/verify-email
Content-Type: application/json

{ "token": "<43-char URL-safe base64>" }
```

응답 200:

```jsonc
{
  "data": {
    "user": { "user_id": "...", "email": "...", "email_verified_at": "..." },
    "access_token_dispatched": true, // cookie도 함께 발급
  },
}
```

Set-Cookie: `pinvi_access`, `pinvi_refresh`.

- `app.user_email_verifications` 검증 (해시 비교 + `expires_at > now()` + `used_at IS NULL`)
- 성공 시 `users.email_verified_at = now()`, `users.status = 'pending_profile'`
- `used_at = now()` 마킹 (재사용 차단)
- 인증 메일 만료/사용됨 → `422 VALIDATION_ERROR` (`details.token = "expired"`)

### 2.3 `POST /auth/verify-email/resend`

```http
POST /auth/verify-email/resend
Content-Type: application/json

{ "email": "user@example.com" }
```

- 이메일 존재 여부에 관계없이 `200 OK`, body는 `{ "accepted": true }`만 (계정 enumeration 차단)
- 미인증 user가 있으면 새 signup verify 토큰(24h) 발급 + 발송, 직전 미사용 signup 토큰 `used_at = now()`로 폐기
- cooldown: 같은 사용자 재발송 최소 간격은 `pinvi_email_verification_resend_cooldown_seconds`(기본 60초).
  cooldown 안이면 새 메일을 보내지 않는다(직전 메일 확인 유도)
- 로그인(`POST /auth/login`)이 미인증 계정을 감지하면 이 재발송을 자동 호출한다(§3.1, 같은 cooldown 공유)

## 3. 로그인 / 로그아웃 / refresh

### 3.1 `POST /auth/login`

```http
POST /auth/login
Content-Type: application/json

{ "email": "user@example.com", "password": "...", "remember_me": true }
```

- `remember_me`(선택, 기본 `false`): 로그인 화면의 "로그인 유지". 세션 수명은 §3.5.

응답 200:

```jsonc
{
  "data": {
    "user": { "user_id": "...", "email": "...", "status": "active", "roles": ["user"] },
  },
}
```

Set-Cookie 두 개. `pinvi_refresh` Max-Age는 발급된 refresh session 만료까지다(§3.5).

에러:

- `401 AUTH_INVALID_CREDENTIALS` — 이메일 X 또는 비밀번호 X. user enumeration 차단 위해 동일 메시지
- `401 EMAIL_NOT_VERIFIED` — 비밀번호 검증을 통과한 미인증 계정. 가입 인증(재인증) 메일을 자동
  재발송하고(§2.3, cooldown 적용), `error.details.verification_email_dispatched: bool`로 새 메일
  발송 여부를 알린다. 클라이언트(로그인 화면)는 "인증 메일 다시 보내기" 버튼도 함께 제공한다
- `403 PERMISSION_DENIED` — `users.status = 'disabled'`
- `401 AUTH_INVALID_CREDENTIALS` 또는 `TOKEN_INVALID` — `users.status`가 `pending_delete` /
  `deleted`인 계정

### 3.2 `POST /auth/refresh`

```http
POST /auth/refresh
Cookie: pinvi_refresh=<opaque>
```

응답 200: 새 `pinvi_access` cookie + 새 `pinvi_refresh` cookie.

- 서버: `app.user_sessions` row hash 일치 + `revoked_at IS NULL` + `expires_at > now()` →
  기존 row lock 후 `revoked_at=now()`·`rotated_at=now()` + 새 session row 발급(refresh rotation).
  새 row는 같은 `family_id`·`remember_me`·`absolute_expires_at`을 잇는다(§3.5). 같은 refresh
  token 동시 재사용은 첫 요청만 성공한다.
- 폐기됨 / 만료됨 → `401 TOKEN_EXPIRED` (cookie 삭제)
- 재사용 감지: 회전으로 폐기된 토큰이 `rotated_at`에서 15초(`REFRESH_REUSE_GRACE`)가 지난 뒤, 또는
  15초 안이라도 그 계열이 그 뒤 다시 회전한 다음에 오면 탈취된 사본으로 보고 그 계열의 살아 있는 row를
  모두 폐기하고 `users.access_token_version`을 올린다(`auth.refresh_reuse_detected` 경고 로그). 다른
  계열(다른 기기 로그인)의 refresh session은 살아 있고 access JWT만 한 번 갱신된다. 이미 폐기된 계열의
  옛 토큰은 아무것도 바꾸지 않는다(되풀이해 다른 기기 access를 끊지 못한다). 15초 안의 단순 재사용(탭 두
  개의 동시 갱신)은 계열을 건드리지 않고 `401 TOKEN_EXPIRED`만 돌려준다. 회전 응답을 받지 못한 기기(앱
  suspend·타임아웃)는 다음 갱신에서 옛 토큰을 내므로 그 기기는 다시 로그인해야 한다 — 변경 전과 같다.
- 직렬화: 회전·로그아웃·재사용 계열 폐기·사용자 전체 폐기(비밀번호 재설정·비활성화 등)·관리자 세션 폐기는
  `app.users` row를 `FOR NO KEY UPDATE`로 먼저 잠근다(락 순서 users → user_sessions). 폐기가 진행 중인
  회전이 막 만든 새 row를 놓치지 않는다.

### 3.3 `POST /auth/logout`

```http
POST /auth/logout
Cookie: pinvi_refresh=...
```

응답 204. 현재 `pinvi_refresh`에 해당하는 `app.user_sessions.revoked_at = now()` +
그 사용자(및 `pinvi_access` JWT의 사용자)의 `users.access_token_version` +1 + Set-Cookie로 두 cookie 삭제.
access JWT는 stateless라 refresh session 폐기만으로는 만료(기본 10분)까지 살아 있었다 —
version을 올려 로그아웃 직후 같은 access JWT의 `/auth/me`도 401이 된다(#672). 같은 사용자의
다른 기기 access JWT도 무효가 되지만 그 refresh session은 살아 있어 다음 요청에서 한 번 갱신된다.
모바일 `POST /mobile/auth/logout`도 `Authorization: Bearer`가 있으면 같은 규칙이다.

### 3.4 `GET /auth/me`

```http
GET /auth/me
Cookie: pinvi_access=...
```

응답 200:

```jsonc
{
  "data": {
    "user_id": "...",
    "email": "...",
    "nickname": "...",
    "avatar_url": "...",
    "status": "active",
    "roles": ["user"],
    "email_verified_at": "...",
    "has_password": true,
    "consents": [
      { "consent_type": "tos", "agreed_at": "...", "version": "v1.0" },
      {
        "consent_type": "location_collection",
        "agreed_at": "...",
        "withdrawn_at": null,
        "version": "v1.0",
      },
    ],
    "oauth_identities": [
      {
        "provider": "google",
        "provider_email": "...",
        "provider_email_verified": true,
        "display_name": "...",
        "linked_at": "...",
        "last_login_at": "...",
      },
    ],
  },
}
```

### 3.5 로그인 유지(`remember_me`)

로그인 1회가 refresh 회전 계열(`user_sessions.family_id`) 하나를 연다. access JWT 수명은 로그인
유지와 무관하게 `PINVI_ACCESS_TOKEN_MINUTES`(기본 10분)다.

| 구분                     | refresh session 만료                                           | `pinvi_refresh` cookie                 |
| ------------------------ | -------------------------------------------------------------- | -------------------------------------- |
| 유지 안 함(기본)         | 회전마다 now + `PINVI_REFRESH_TOKEN_DAYS`(7일) 미끄럼, 절대 만료로 자름 | Max-Age = 남은 만료(≤ 7일) — 변경 전과 같음 |
| 로그인 유지              | 절대 만료(로그인 + `PINVI_REMEMBER_ME_DAYS`, 기본 365일) 고정   | Max-Age = 남은 만료(≤ 365일)           |

- **절대 상한**: 모든 계열의 `absolute_expires_at` = 로그인 + 365일. 회전은 이 시각을 넘겨 연장하지
  않는다 — 유지하지 않은 7일 미끄럼 세션도 1년이 지나면 다시 로그인해야 한다(변경 전에는 상한이 없었다).
  DB CHECK `expires_at <= absolute_expires_at`.
- **운영 권한 역할 제외**: `admin`/`operator`/`cpo` 역할 계정은 `remember_me=true`를 보내도 서버가
  유지하지 않은 세션으로 발급한다(`docs/compliance/pipa.md` §6 Admin 세션). 역할 부여는 기존 세션을
  모두 폐기하므로 일반 사용자 때 연 1년 세션이 권한 계정 세션으로 남지 않는다.
- **폐기**: 로그아웃·관리자 개별 세션 폐기·재사용 감지(그 계열 전체), 비밀번호 재설정·관리자 강제
  재설정·비활성화·삭제 예약·역할 변경·관리자 전체 세션 폐기(그 사용자 전체). 로그인 유지 계열도 똑같이
  즉시 끊긴다.
- **cookie**: `HttpOnly`, `SameSite=Lax`, production에서 `Secure` — 변경 전과 같다. Max-Age만 서버
  세션 만료에 맞춘다(cookie가 서버 세션보다 오래 남지 않는다).
- **OAuth**: `POST /auth/oauth/{provider}/start`의 `remember_me`를 `oauth_login_states.remember_me`에
  저장하고 callback은 소비한 state의 값만 쓴다(§6.2~6.3). 계정 연결(`/link`) callback은 새 세션을
  발급하지 않는다(§6.4) — 연결할 때마다 절대 만료가 다시 시작되지 않는다.
- **모바일**: `POST /mobile/auth/login` 본문 `remember_me`, `POST /mobile/auth/oauth/google/start`
  본문 `{ "remember_me": bool }`(선택 — 본문 없는 이전 앱은 `false`). 모바일 OAuth는 login state →
  `oauth_mobile_exchanges.remember_me` → 교환 시점 발급으로 서버 쪽에서만 옮긴다. 응답 `expires_at`이
  refresh session 만료다.
- **보존**: 세션 row는 폐기 또는 만료 + 30일 뒤 일일 PII 보존 job이 지운다(`docs/compliance/pipa.md`
  §2). 유지 중인(폐기·만료 전) row는 지우지 않으므로 로그인 유지 row의 `user_agent`/`ip_address`는 최대
  365일 + 30일 남는다.
- 기존 row(0110 이전 발급): `remember_me=false`, `absolute_expires_at` = 그 row의 `created_at`(마지막
  회전) + 365일, `family_id`는 row마다 새 값. 지금 로그인한 사용자는 로그아웃되지 않는다.
- 권한 역할 계정이 일반 `/login`에서 체크해도 응답은 같다(서버가 조용히 일반 세션으로 발급). 관리자 사용자
  상세의 세션 표가 실제 적용 여부("· 로그인 유지")를 보여 준다.
- **롤백 주의**: 0110을 둔 채 API 코드만 이전 버전으로 되돌리면 그동안의 회전이 기본값 row(`remember_me=false`,
  새 `family_id`)를 만들어 로그인 유지가 7일 세션으로 풀리고 재사용 감지가 끊긴다. 다시 전진하면 새 로그인부터
  정상이다.

## 4. 프로필 완성

### 4.1 `POST /auth/profile/complete`

회원가입 후 동의 + 닉네임/아바타/선택 정보 입력 (status `pending_profile` → `active`).

```http
POST /auth/profile/complete
Content-Type: application/json
Cookie: pinvi_access=...

{
  "nickname": "user-nick",
  "avatar_kind": "default" | "upload",
  "avatar_attachment_id": "uuid",   // upload면 storage 먼저 거침
  "gender": "female" | "male" | "non_binary" | "no_answer",
  "birth_year_month": "199003",      // YYYYMM (선택)
  "residence_sigungu_code": "11680", // 시군구 코드 (선택)
  "consents": [
    { "consent_type": "tos", "version": "v1.0" },
    { "consent_type": "privacy", "version": "v1.0" },
    { "consent_type": "lbs_tos", "version": "v1.0" },
    { "consent_type": "location_collection", "version": "v1.0" },
    { "consent_type": "demographic_use", "version": "v1.0" },     // 선택
    { "consent_type": "marketing", "version": "v1.0" }            // 선택
  ]
}
```

- 필수 동의 4건 (`tos`, `privacy`, `lbs_tos`, `location_collection`) 누락 → `422`
- 선택 정보(`gender`, `birth_year_month`, `residence_sigungu_code`)는 `demographic_use`
  동의 있을 때만 저장. 미동의 + 입력 → `422` (UI 토스트로 처리)
- 성공 시 `users.status = 'active'`

## 5. 비밀번호 재설정

### 5.1 `POST /auth/password/reset-request`

```http
POST /auth/password/reset-request
Content-Type: application/json

{ "email": "user@example.com" }
```

응답 200 (enumeration 차단으로 항상). 메일 queue 적재는 user가 있고 이메일 인증이
끝났을 때만.

```json
{ "data": { "accepted": true } }
```

### 5.2 `POST /auth/password/reset`

```http
POST /auth/password/reset
Content-Type: application/json

{ "token": "<43-char>", "new_password": "..." }
```

- 토큰 검증 + `password_hash` 갱신 + `users.access_token_version += 1` +
  모든 `user_sessions` `revoked_at = now()` (access/refresh 전체 무효화)
- 응답 200, Set-Cookie 두 개 (자동 로그인)

## 6. Google OAuth

자세한 흐름은 [`docs/integrations/social-login.md`](../integrations/social-login.md).

### 6.1 `GET /auth/oauth/providers`

응답 200:

```jsonc
{
  "data": {
    "providers": [
      { "provider": "google", "enabled": true },
      { "provider": "naver", "enabled": false },
      { "provider": "kakao", "enabled": false },
    ],
  },
}
```

Google/Naver는 client id와 client secret이 모두 설정되어 있을 때만 `enabled: true`다. Kakao는
REST API key가 설정되어 있으면 `enabled: true`다.

### 6.2 `POST /auth/oauth/{provider}/start`

```http
POST /auth/oauth/google/start
Content-Type: application/json

{ "return_to": "/trips", "mode": "login", "remember_me": true }
```

- `remember_me`(선택, 기본 `false`): 로그인 화면의 "로그인 유지". `oauth_login_states.remember_me`에
  저장되고 provider authorize URL에는 싣지 않는다. callback은 소비한 state의 값으로 세션 수명을
  정한다(callback 쿼리 값은 무시 — §3.5).
- `mode`: `login` 기본. `/start`의 `mode=link`는 `400 OAUTH_LINK_REQUIRES_AUTH`로
  거부하며, 기존 user 연결은 6.4의 `/link` endpoint를 사용한다.
- `return_to`: Pinvi 내부 경로만 허용 (allowlist), `/`로 시작
- 응답 200: `{ "data": { "authorize_url": "https://accounts.google.com/..." } }`
- 클라이언트는 `authorize_url`로 top-level navigation
- `app.oauth_login_states` row 생성 (state/nonce/PKCE hash, TTL 10분). PKCE verifier는
  `state`와 서버 secret으로 재생성하므로 DB에는 hash만 남긴다.

### 6.3 `GET /auth/oauth/{provider}/callback`

```http
GET /auth/oauth/google/callback?code=...&state=...
```

처리:

1. `state` hash 검증 + `expires_at > now()` + `consumed_at IS NULL`
2. `code` → provider access token 교환
3. provider userinfo 호출 → `provider_user_id`, `email`, `email_verified`
4. `app.user_oauth_identities` 조회/upsert
5. 로그인 / 신규 가입 분기:
   - 기존 identity(`provider + provider_user_id`) 있음 → 해당 user 로그인
   - 기존 identity 없음 + 같은 이메일 로컬 계정 있음 → 자동 연결 금지,
     `OAUTH_ACCOUNT_LINK_REQUIRED`
   - 기존 identity 없음 + Google/Kakao verified email + 신규 이메일 → provider-only active user 생성
   - 기존 identity 없음 + Naver 신규 이메일 → `pending_verification` user 생성 + Pinvi 인증 메일 발송
   - provider 또는 Pinvi 이메일 인증 불확실 → `OAUTH_EMAIL_UNVERIFIED`

응답:

- 성공: 303 → `${return_to}` + Set-Cookie 두 개. 세션 수명은 state의 `remember_me`(§3.5).
- 실패: 303 → `${PINVI_WEB_BASE_URL}/login?error=<code>&error_description=...&provider=<provider>`
  - `mode=link` state 소비 뒤의 실패는 `return_to`(기본 `/profile`)로 redirect한다.
  - 현재 구현: `OAUTH_ACCOUNT_LINK_REQUIRED` / `OAUTH_CALLBACK_INVALID` /
    `OAUTH_EMAIL_UNVERIFIED` / `OAUTH_PROVIDER_DENIED` / `OAUTH_STATE_INVALID` /
    `OAUTH_PROVIDER_ERROR`

### 6.4 `POST /auth/oauth/{provider}/link`

기존 user 계정에 provider 연결 (이미 로그인 상태).

```http
POST /auth/oauth/google/link
Content-Type: application/json
Cookie: pinvi_access=...

{ "return_to": "/profile" }
```

응답 200: `{ "data": { "authorize_url": "..." } }`. 클라이언트가 top-level
navigation. 연결 callback은 성공하면 `return_to`로 303만 하고 **세션 cookie를 새로 발급하지 않는다** —
지금 세션이 그대로 이어진다. (변경 전에는 새 세션을 발급했는데, 그러면 로그인 유지의 절대 만료가 연결마다
다시 시작되고, state가 브라우저에 묶여 있지 않아 다른 브라우저에서 열린 callback이 그 브라우저를 연결한
사용자로 로그인시켰다.)

### 6.5 `DELETE /auth/oauth/{provider}`

```http
DELETE /auth/oauth/google
Cookie: pinvi_access=...
```

- 비밀번호 설정돼 있어야 (`password_hash IS NOT NULL`) — 소셜-only는 거부
- `app.user_oauth_identities` row 삭제 + `admin_audit_log`/`app` audit 기록
- 응답 204

### 6.6 지도용 Google 로그인

기존 Google 클라이언트와 등록된 `/auth/oauth/google/callback`을 사용한다. 지도는 `openid email`을 요청한다. Google의 [UserInfo](https://developers.google.com/identity/openid-connect/openid-connect#obtainuserinfo)에서 유효한 `sub`와 이메일, 불리언 `email_verified=true`를 모두 확인한다. 사용자 식별에는 저장소 안의 Google `sub`만 쓴다. 같은 이메일의 다른 계정을 연결하지 않는다. 이름·사진·공급자 토큰은 저장하지 않는다. PinVi 계정과 로그인·관리 권한은 독립적이다.

Fuel 웹·Android와 EV는 `fuel_ev_auth`에서 한 사용자를 공유한다. Forest는 `forest_auth`에서 별도로 식별한다. 각 DB의 `map_auth.users`에 내부 UUID, Google 주체, 검증된 이메일과 생성 시각을 저장한다. 동일 주체가 다시 인증하면 검증된 이메일을 갱신하고, 교환권을 세션으로 바꿀 때 마지막 로그인 시각을 기록한다. 계정 정보는 지도 API 응답에 포함하지 않는다. [전용 DB 설치와 연결 조건](../execplan/map-auth.md)을 따른다.

경로는 `/map-auth/{client}` 아래에 있다. 서버에 설정된 HTTPS 콜백 기준 주소가 `https://pinvi-api.example.com`이면 fuel, ev, forest의 고정 출처는 각각 `https://fuel.example.com`, `https://ev.example.com`, `https://fr.example.com`이다. 요청의 Host, 전달 헤더, 임의 복귀 URL을 참조하지 않는다. 웹은 같은 출처 프록시에서 브라우저의 Origin을 그대로 전달한다. 모든 웹 POST는 해당 Origin이 정확히 한 번 필요하다. GET은 이 값 또는 생략만 허용한다. fuel-android는 Origin을 보내지 않는다. CORS를 열지 않으며 응답은 캐시하지 않는다.

| 호출 | 요청과 결과 |
|---|---|
| POST start | JSON `code_challenge`, `remember_me` → `authorize_url`. 클라이언트는 32바이트 난수의 base64url 무패딩 verifier를 보관하고 S256 challenge만 전송한다. |
| GET Google callback | 서버가 발급한 10분 state를 먼저 소비하고 별도 Google S256으로 검증한다. 웹 `/#map_code=…`, 앱 `digitie-fuel://oauth?map_code=…`로 303 이동한다. 거절은 같은 목적지에 `map_error=denied`를 쓴다. 식별 불가·위조된 요청은 실패할 수 있다. |
| POST exchange | JSON `code`, `code_verifier`. 90초 교환권과 앱별 증명을 함께 확인해 한 번만 소비한다. 웹은 `__Host-kt-{client}` 쿠키(Secure, HttpOnly, SameSite=Lax, Path=/), 앱은 JSON의 `token`을 받는다. |
| GET session | 해당 앱의 쿠키 또는 Android Bearer로 `authenticated`, `remember_me`를 조회한다. 실패 시 401. |
| GET check | 게이트웨이용 204 또는 401. fuel의 check에만 fuel-android Bearer를 추가 허용한다. 사용자 자격을 데이터 서버로 넘기지 않는다. |
| POST logout | JSON `{}`와 해당 자격으로 즉시 폐기하고 204를 반환한다. 웹 쿠키도 삭제한다. |

응답은 최상위 JSON이다. 로그인 유지 시 30일, 그 외 서버에서 12시간이 지나면 만료된다. 웹은 유지 시에만 Max-Age를 설정한다. 앱은 유지 시에만 안전한 기기 저장소에 보관한다. 전용 DB의 `map_auth.grants`에는 목적·소비자·만료·유지 여부, 다이제스트와 임시 challenge를 둔다. 교환권과 세션은 내부 UUID를 참조한다. 같은 DB를 쓰더라도 자격은 소비자별로 분리한다. 시작과 교환 요청은 주소별 OAuth 한도를, 게이트웨이 요청은 지도 세션별 한도를 적용한다. 프록시에서도 질의 문자열, Location, 인증 헤더, 쿠키, 요청·응답 본문을 로그에 남기지 않는다. 클라이언트는 복귀 즉시 fragment를 지우고 자신이 시작한 흐름의 verifier만 사용한다.

## 7. 탈퇴

### 7.1 `DELETE /users/me`

```http
DELETE /users/me
Cookie: pinvi_access=...
```

- 성공: `204 No Content`
- `users.status='pending_delete'`, `is_active=false`, `deleted_at=now()`로 전환한다.
- 모든 active session을 revoke하고 `users.access_token_version`을 증가시키며, 응답에서
  `pinvi_access` / `pinvi_refresh` cookie를 삭제한다.
- `admin` / `operator` / `cpo` role 계정은 self-delete를 차단한다.
- 최종 PII 익명화는 retention 실행 또는 Admin `lifecycle/anonymize`가 `status='deleted'`로 고정한다.

## 8. 작업 체크리스트 (AI agent)

새 인증 endpoint 추가 시:

- [ ] `apps/api/app/schemas/auth.py` Pydantic 추가
- [ ] `packages/schemas/src/auth.ts` Zod 추가
- [ ] `apps/api/app/services/auth/<feature>.py` 비즈니스 로직
- [ ] `apps/api/app/api/v1/auth.py` 라우터
- [ ] 통합 테스트 `apps/api/tests/integration/test_auth_<feature>.py`
- [ ] (OAuth) `apps/api/app/services/oauth/<provider>.py` httpx 호출
- [ ] (이메일) `apps/api/app/services/email_service.py` template + queue
- [ ] Sentry `before_send` PII 마스킹 확인 (이메일/비밀번호/token)
- [ ] Rate limit 적용
- [ ] 본 문서 + `common.md` 표준 에러 코드 갱신
