# 개인정보보호법 (PIPA) 2024 점검 매트릭스

2024 개정 PIPA — 과징금 산정 기준이 **전체 매출액의 최대 3%** (특정 조건 10%)로
강화. 침해 "가능성 인지 시점" 즉시 통지. SPEC V8 O-4 ~ O-8 정합.

> T-258 확인(2026-06-28): 기존 문서의 "KISA 60일 신고" 표현은 폐기한다.
> 개인정보 유출 신고 대상이면 개인정보보호위원회/KISA에 **72시간 이내 신고**를 기준으로
> UI due date와 runbook checklist를 설계한다. CPO 30분 review는 Pinvi 내부 운영 SLA다.
> 자세한 Sprint 6 구현 계약은
> [`legal-ops-implementation-prep-gate.md`](../execplan/legal-ops-implementation-prep-gate.md).

## 1. 핵심 의무

| 의무                    | 기준                                                     | 본 저장소 대응                                |
| ----------------------- | -------------------------------------------------------- | --------------------------------------------- |
| 과징금                  | 전체 매출액 최대 3% (고의·중대 10%)                      | 위반 방지 — 본 매트릭스 준수                  |
| 침해 통지               | "가능성 인지 시점" 즉시 정보주체 통지 + 72시간 이내 신고 | §3 자동 트리거                                |
| 처리방침 의무 기재      | 자동화 결정 / 국외 이전 / 위탁자 / 보존기간 / 파기 절차  | `docs/legal/privacy-policy.md`                |
| 개인정보 영향평가 (PIA) | 일정 규모 이상 처리 시                                   | v1 단계 미해당, v2 사용자 사진 도입 시 재검토 |

## 2. 수집 / 보존 / 파기

### 2.1 수집 항목 (PII)

| 항목                            | 수집 시점   | 동의                  | 보존                                  |
| ------------------------------- | ----------- | --------------------- | ------------------------------------- |
| `email`                         | 가입        | `tos`, `privacy`      | 탈퇴 + 30일                           |
| `password_hash` (Argon2id)      | 가입        | `tos`, `privacy`      | 탈퇴 + 30일                           |
| `nickname`                      | 가입        | `tos`, `privacy`      | 탈퇴 + 30일                           |
| `avatar_url` (선택)             | 프로필 완성 | `tos`, `privacy`      | 탈퇴 + 30일 (RustFS object 별도 30일) |
| `gender` (선택)                 | 프로필 완성 | `demographic_use`     | 동의 철회 시 즉시 NULL                |
| `birth_year_month` (선택)       | 프로필 완성 | `demographic_use`     | 동일                                  |
| `residence_sigungu_code` (선택) | 프로필 완성 | `demographic_use`     | 동일                                  |
| `lat`/`lng` (위치)              | API 호출 시 | `location_collection` | **6개월 후 파기** (ADR-083)           |
| `ip_hash`                       | 요청 시     | `tos`, `privacy`      | 6개월 (audit chain)                   |
| `user_agent` (`user_sessions`)  | 로그인 시   | `tos`, `privacy`      | session 만료·폐기 + 30일 ¹            |
| `provider_email` (OAuth Google) | 소셜 가입   | `tos`, `privacy`      | 탈퇴 + 30일                           |
| Telegram `chat_id`              | target 등록 | (사용자 선택)         | 해제 시 즉시                          |

¹ session 만료는 기본 7일 미끄럼(회전마다 연장), "로그인 유지"를 고른 세션은 로그인 + 365일이고
어느 세션도 로그인 + 365일을 넘지 않는다(`docs/api/auth.md` §3.5). 따라서 `user_sessions`의
`user_agent`·`ip_address`는 최대 365일 + 30일 남는다. 로그아웃·비밀번호 재설정·계정 비활성화·탈퇴
요청은 즉시 폐기하므로 그 시점 + 30일에 지워진다.

### 2.2 보존 만료 자동 파기

**승인 후 매일 자동 실행**(2026-11-30 소유자 결정 + 적대 리뷰, ADR-083). API 안 worker(`app/services/retention_scheduler.py`)가
KST 04:45 뒤 하루 한 번 돈다. kill-switch `pinvi_retention_execute_enabled`·`pinvi_retention_auto_execute_enabled` 기본 false.
켜도 관리자가 예약 dry-run 영수증을 승인하고 24시간이 지나야 실제로 지운다(그 전엔 dry-run 영수증만). Dagster
`pinvi_pii_retention`(KST 05:30)은 dry-run 집계 + 예약 영수증 감시(범위별 실패·2일 멈춤(승인 여부 무관)·승인 없이 3일이면 경보, 자동
무효화는 정보성 알림 — ADR-083 §8):

- 탈퇴 (`users.status='pending_delete'`) + 30일 경과 → PII 컬럼 NULL 또는
  `deleted+<uid>@deleted.pinvi.local`, 최종 `users.status='deleted'`
- 그 탈퇴자의 콘텐츠(같은 트랜잭션): 가입한 동반자가 있는 여행은 최선순위 동반자(활성 → co_owner > editor > viewer →
  먼저 합류)에게 이전(메일·실시간 이벤트·감사, 탈퇴자 공유 링크 폐기), 동반자 없는 단독 여행만 휴지통(`deleted_at = now`,
  30일 유예), 남의 여행의 동반자 행 삭제·댓글 작성자 NULL, MCP 토큰 폐기. 텔레그램 채팅 ID는 탈퇴 신청 즉시 지운다
- `location_access_log` 6개월 경과 → archive 이전 후 같은 실행에서 archive도 파기(마지막 해시만
  `location_access_log_purge_anchor`에 남김)
- `email_queue` 마지막 발송·전달 + 30일 → 삭제(DSR 결과 통지 메일은 그 DSR 동안 보존, 토큰 링크는 발송 직후 제거)
- `user_consent_events` 다음 이벤트로 끝난 뒤 3년(탈퇴자는 탈퇴 신청 + 3년), `dsr_requests` 종결 + 3년 → 삭제
- `admin_auth_events`(관리자 로그인·로그아웃) 기록 + 1년 → 삭제. 관리자 작업 기록(`admin_audit_log`)은 지우지 않는다
- `user_sessions` `revoked_at` + 30일, 또는 폐기 없이 `expires_at` + 30일 → hard delete

자세히는 `docs/data-model.md` §8 보존 정책.

## 3. 침해 통지 자동 트리거

"가능성 인지 시점"의 객관적 조건:

### 3.1 이상 접근 감지

- 같은 `user_id` 짧은 시간 (5분 이내) 3개 이상 IP/지역에서 접근
  - 처리: 강제 로그아웃 (모든 `user_sessions.revoked_at = now()`) + 사용자 알림
- 단시간 비밀번호 시도 5회 이상 (5분 이내)
  - 처리: 30분 IP 차단 + alert
- admin이 1시간 내 1,000 row 이상 export
  - 처리: CPO Telegram 알림 + admin_audit_log `target_pii_fields` 자세히 기록

### 3.2 데이터 무결성

- `admin_audit_log` chain 깨짐
- `location_access_log` chain 깨짐
- DB 인증 실패 / 외부 접근 알람 (PostgreSQL log)

### 3.3 처리 흐름

```
1) 자동 또는 수동 감지 → app.security_incidents row insert (`incident_type`, `severity`, `details`)
2) CPO/Admin Telegram system outbox 적재 + `cpo_notified_at` 기록
3) CPO가 30분 내 검토 (`/admin/incidents/{id}/triage`)
4) "정보주체 통지 필요" 판정 → 사용자 이메일 outbox 적재 (`POST /admin/incidents/{id}/notify`)
5) 72시간 이내 개인정보보호위원회/KISA 신고 (자동 X — CPO 수동) 후 접수번호 기록
6) 증적 확인 후 `/admin/incidents/{id}/close`
```

## 4. 처리방침 의무 기재

`docs/legal/privacy-policy.md`에 다음 항목 포함:

### 4.1 수집 항목 / 목적 / 보존

(§2.1 표를 사용자 친화 한국어로)

### 4.2 자동화된 결정

- 일정 자동 최적화 (OR-Tools) — "단순 거리 계산. 개인 프로파일링 X"
- Record Linkage (라이브러리 측) — "지도 데이터 중복 제거. 사용자 데이터 X"

### 4.3 국외 이전·위탁·외부 전송 (2026-11-29 코드 전수 조사로 재작성)

처리방침 §6~§8이 사용자용 정본이다. 아래는 판정 근거다(근거 file:line은 §9).

| 상대                                                 | 위치                                              | 판정                                                                                                                             | 실제로 받는 것                                                  |
| ---------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Resend (Plus Five Five, Inc.)                        | 미국 저장(발송 리전 도쿄 ap-northeast-1은 경로뿐) | **위탁 + 국외 이전**(제28조의8 ①3호 가목)                                                                                        | 수신 이메일, 제목, HTML 본문(링크·여행 제목·DSR 결과·침해 통지) |
| Telegram Messenger Inc.                              | 국가 미특정                                       | **국외 이전**(사용자 opt-in) — 근거 조항 변호사 검토                                                                             | chat_id + 일정 본문(여행·일차·장소·메모·닉네임), 이메일 없음    |
| Google LLC                                           | 미국                                              | 이전 아님 — 사용자가 Google에 직접 로그인, Pinvi는 결과 수신                                                                     | (Pinvi→Google) client_id·state·nonce·PKCE만                     |
| Naver / Kakao (로그인)                               | 국내                                              | **현재 미제공**(2026-11-30 소유자 결정) — 키가 있어도 `pinvi_{naver,kakao}_oauth_enabled`(기본 false)가 켜져야 열린다 | —                                                               |
| Kakao·Naver Local 검색 API                           | 국내                                              | 외부 API 이용, 식별정보 없음                                                                                                     | 검색어 / (Kakao) 장소 이름·좌표                                 |
| 한국관광공사 이미지(`*.visitkorea.or.kr`)            | 국내                                              | 이용자 단말 직접 요청(제공·위탁 아님, 작성지침 "제3자 직접 수집" 안내 권장 수준)                                                 | 단말 IP·UA·시각, Referer 없음(no-referrer)                      |
| 국가유산청 이미지(`www.khs.go.kr`, 내부 테스트 단계) | 국내                                              | 이용자 단말 직접 요청(위 행과 같음). `PINVI_UNVERIFIED_HERITAGE_IMAGES_ENABLED`가 켜져 있을 때만                                 | 단말 IP·UA·시각, Referer 없음(no-referrer)                      |
| VWorld 타일(`api.vworld.kr`)                         | 국내                                              | 이용자 단말 직접 요청                                                                                                            | 단말 IP·UA·시각·타일 좌표                                       |
| unpkg.com (maki 아이콘)                              | 국외 CDN                                          | 이용자 단말 직접 요청 — **자체 호스팅 전환 권장(tasks)**                                                                         | 단말 IP·UA·시각, Referer 기본 정책                              |
| kor-travel-map / geo / weather                       | 같은 운영자 내부                                  | 제3자 아님                                                                                                                       | 장소 좌표·bbox·검색어, 사용자 식별자 없음                       |
| OpenWeatherMap·WeatherAPI·Open-Meteo·wttr.in 등      | 국외                                              | **해당 없음** — kor-travel-weather `/resolve`는 자체 DB만 읽고, 외부 provider에는 AirKorea 관측소 좌표만 Dagster 스케줄로 보낸다 | 이용자·여행 정보 없음                                           |
| Sentry                                               | 미국                                              | **해당 없음** — API는 SDK 미초기화, ETL은 DSN 미설정                                                                             | —                                                               |
| Gemini / BackBlaze B2                                | —                                                 | **해당 없음** — 코드·배포에 없음                                                                                                 | —                                                               |

종전 표의 "해외 날씨 provider 4곳 국외 이전"(T-366)은 사실이 아니었다(Pinvi는 내부 kor-travel-weather만 부르고,
이 서비스가 요청 좌표를 외부로 전달하지 않는다). 날씨 provider를 실시간 프록시로 바꾸면 다시 이전 대상이 된다.

### 4.4 위탁자 명시 시 추가 정보

각 위탁자별:

- 위탁 업무 (예: "이메일 발송 — 회원가입 인증 / 비밀번호 재설정")
- 수령 정보 (예: "이메일 주소, 닉네임, IP")
- 보존 기간 (예: "Resend 30일 자동 삭제")
- 위탁 동의 통합 (가입 시 동의 안내)

### 4.5 파기 절차

- 시점: 보존기간 만료 즉시
- 방법:
  - 전자 파일: `UPDATE ... SET email = NULL` (PII) + `DELETE FROM` (id row)
  - RustFS object: `DELETE` (강제 삭제)
  - 백업: Manager `run-standalone-backup.sh pinvi 7`(하루 1회, 최근 7개) 순환 — 결정 상한 30일. 서버 밖 사본을 두게 되면
    30일 정리를 함께 정하고 처리방침에 적는다

### 4.6 정보주체 권리

- 접수/조회/철회: `/settings/dsr`, `GET/POST /users/me/dsr-requests`,
  `POST /users/me/dsr-requests/{request_id}/withdraw`
- CPO 처리: `/admin/dsr`
- 상태: `received` → `identity_check` → `processing` → `completed` / `rejected` /
  `withdrawn`
- 처리 due: 접수 시각 + 10일
- 결과 통지: `email_queue.template='dsr_result_notice'`, `result_notice_hash`,
  `result_notice_email_id`
- 열람/정정/삭제/처리정지 유형은 `request_type = access | correction | delete | suspend`
- 기존 즉시 처리 alias:
  - 내 정보 조회: `GET /users/me`
  - 프로필 정정: `PATCH /users/me`
  - 탈퇴: `DELETE /users/me`
  - 동의 철회: `POST /users/me/consents/withdraw`

자세한 운영 절차는 [`docs/runbooks/dsr.md`](../runbooks/dsr.md).

- 이의제기 / 손해배상: support@example.com

## 5. 고유식별정보 (v2 이후)

v1 단계 수집 안 함 (주민등록번호 / 여권번호). v2에서 항공권 / 해외 예약 도입 시:

- 일반 `users` 테이블과 **물리적 격리** — 별도 schema + 다른 DB 인스턴스 권장
- AES-256 양방향 암호화 (pgcrypto + KMS / Vault)
- 접근 권한: CPO + 특정 결제 처리 시스템 계정만
- 조회 시 마스킹 (`123456-1******`)

ADR 필요 — Sprint 6 또는 v2.

## 6. Admin 접근 통제 (O-6)

관리자 전용 계정 `app.admin_accounts`의 권한 3종 (`admin` / `operator` / `cpo`, ADR-089) — 자세히는
[`lbs-act.md`](./lbs-act.md) + `docs/api/admin.md`.

- 최소 권한 원칙
- 마스킹 default (`a***@gmail.com`)
- 사유 입력 후에만 원본 reveal
- Admin 로그인 2FA (v2 후보)
- 관리자 세션 8시간(`pinvi_admin_session`). 일반 사용자 세션과 서로 열지 못한다
- 관리자 로그인과 로그아웃은 `app.admin_auth_events`에 남긴다. 접속 주소는 hash로만 둔다. 1년 보관한다
- "로그인 유지"(365일) 미적용 — `admin`/`operator`/`cpo` 역할 계정은 `remember_me`를 보내도 서버가
  일반(7일 미끄럼) 세션으로 발급한다(`docs/api/auth.md` §3.5)
- IP 화이트리스트 옵션

## 7. Privacy by Design 체크리스트 (PR 템플릿)

새 기능 추가 PR마다:

```markdown
## PIPA 점검

- [ ] 새로 수집하는 개인정보가 있는가? 있다면 항목 / 목적 / 보존 명세 (`docs/legal/privacy-policy.md` 갱신)
- [ ] 위치 데이터 새로 처리? `app.location_access_log` 미들웨어 적용
- [ ] 새 데이터 저장 시 암호화·해싱?
- [ ] 외부에 공유·제공? 동의·법적 근거 + 위탁자 명시
- [ ] 처리방침 갱신 필요?
- [ ] Admin 노출 시 권한·마스킹 적용?
- [ ] 자동화된 결정 사용? 처리방침에 설명?
```

## 8. AI agent 작업 체크리스트

본 컴플라이언스 매트릭스 구현 시:

- [ ] `app.user_consents` 4 분리 + 부작용 트리거
- [ ] PII 마스킹 (Sentry / Loki / API 응답)
- [ ] PII 보존 만료 Dagster job
- [ ] 침해 자동 트리거 (이상 IP / admin export / chain 깨짐)
- [x] `app.security_incidents` 테이블 foundation
- [x] CPO/Admin Telegram outbox 알림 (`security_incident`)
- [x] `/admin/incidents` 페이지 + 사용자 통지 mailing outbox
- [x] DSR 접수/처리 workflow (`/settings/dsr`, `/admin/dsr`, `app.dsr_requests`)
- [x] 콘텐츠 신고/게시중단/복구/이의제기 workflow (`/settings/moderation`, `/admin/moderation`,
      `app.content_reports`)
- [x] 처리방침 구체화 (`docs/legal/privacy-policy.md` draft-0.2, 2026-11-29 — 남은 갭은 §9.2)
- [ ] PR 템플릿에 PIPA 점검 체크리스트
- [ ] CHANGELOG에 PII 영향 변경 명시

## 9. 처리방침 draft-0.2 근거와 남은 갭 (2026-11-29 전수 조사)

### 9.1 처리방침 문장 ↔ 코드 근거

| 처리방침                                                                                      | 근거                                                                                                                                                                                   |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| §2 Google 수신 항목(sub·email·email_verified·name, 사진 미저장), scope `openid email profile` | `apps/api/app/services/oauth_google.py:164,386-394,567-578`                                                                                                                            |
| §2 네이버·카카오(키가 있을 때만)                                                              | `oauth_google.py:168-197`, 배포 compose는 Google 키만 `infra/docker-compose.app.yml:149-150`                                                                                           |
| §2 비밀번호 Argon2id                                                                          | `apps/api/app/core/security.py:18`                                                                                                                                                     |
| §2 세션 IP 원문·User-Agent                                                                    | `apps/api/app/models/session.py:57-58`, `apps/api/app/services/auth_session.py:139-140`                                                                                                |
| §2 초대 이메일(비회원 가능)                                                                   | `apps/api/app/models/companion.py:33-37`, `apps/api/app/services/email_service.py:117-144`                                                                                             |
| §2 만 14세 확인 없음                                                                          | `apps/api/app/schemas/auth.py:15-32`(가입 필드), `apps/api/app/schemas/consent.py:48`                                                                                                  |
| §3 탈퇴 유예 30일·세션 +30일·감사 90일 skip                                                   | `apps/api/app/services/admin_etl.py:118-121`, `apps/api/app/services/admin_retention.py:634-716`                                                                                       |
| §3 위치 확인자료 6개월 → archive → 파기(체인 앵커)                                            | `admin_retention.py:738-769`                                                                                                                                                           |
| §3 휴지통 30일·신고 증거 180일·텔레그램 본문 30일·MCP 30일                                    | `apps/api/app/services/storage_lifecycle.py:27`, `apps/api/app/core/config.py:706,1014,1016`                                                                                           |
| §3·§10 세션 7일 미끄럼 / 로그인 유지 365일 / access 10분                                      | `config.py:698-703`, `auth_session.py:103-107,172`                                                                                                                                     |
| §4 승인 후 매일 자동 파기                                                                     | `retention_scheduler.py`, `config.py`(`pinvi_retention_*`)                                                                                                                                    |
| §6·§7 Resend 전송 필드                                                                        | `email_service.py:351-365`, `config.py:711`                                                                                                                                            |
| §7 Telegram 본문 항목                                                                         | `apps/api/app/services/telegram_itinerary.py:30-56`, `apps/api/app/services/telegram_messages.py:22-56`                                                                                |
| §8 visitkorea 이미지 no-referrer·lazy                                                         | `apps/web/components/map/SourceIntroduction.tsx:36,45-47`, `apps/api/app/services/source_introduction.py:56,204`                                                                       |
| §8 VWorld 타일 단말 직접                                                                      | `apps/web/vendor/vworld-map-web-1.0.4.tgz`(`dist/vworldTileRequest.js`), `apps/web/tests/vworldTileScheme.test.ts:22`                                                                  |
| §8 unpkg maki 아이콘                                                                          | `packages/domain/src/markerIcons.ts:12,25`, `apps/web/components/map/MakiIcon.tsx:59`                                                                                                  |
| §8 날씨는 내부 DB만                                                                           | `apps/api/app/services/poi_weather.py:34-38`, kor-travel-weather `routers/weather.py`(`/resolve`)                                                                                      |
| §8 Kakao·Naver 검색어·장소 좌표                                                               | `apps/api/app/api/v1/search.py:253-289`, `apps/api/app/services/poi_kakao_phone.py:91`                                                                                                 |
| §9 기기 좌표 미전송                                                                           | `apps/web/lib/useLocationFollow.ts:18,54`, `apps/web/components/map/FeatureMapView.tsx:540-576`, `apps/web/components/map/MapSearchBox.tsx:69-72`, `apps/mobile/lib/location.ts:45-50` |
| §9 확인자료 기록 항목                                                                         | `apps/api/app/models/audit.py:31-52`, `apps/api/app/middleware/location_audit.py:127`                                                                                                  |
| §10 쿠키 속성                                                                                 | `apps/api/app/core/session_cookies.py:25-42`                                                                                                                                           |
| §10 공유 토큰 sessionStorage                                                                  | `apps/web/lib/sharedTokenStash.ts:8-22`                                                                                                                                                |
| §11 DSR 10일                                                                                  | `apps/api/app/services/dsr_requests.py:30,65`                                                                                                                                          |
| §12 관리자 가림·사유 후 열람                                                                  | `apps/api/app/api/v1/admin/users.py:89,117-124,238-250`                                                                                                                                |

### 9.2 코드·운영 갭 (공개 전 해소 — `docs/tasks.md` T-PRIVACY-GAPS)

2026-11-30 소유자 결정("권장대로 진행", ADR-083)으로 1~7을 해소했다(처리방침 draft-0.3):

1. ~~파기 실행이 수동~~ → 관리자 승인 24시간 뒤부터 매일 자동(`retention_scheduler`, kill-switch·예약 기본 off). 승인 신선도·
   무효화·범위 급증 재승인·수동 실행 dry-run 게이트는 ADR-083 §8
2. ~~탈퇴 시 단독 소유 여행·메모·댓글·첨부가 남는다~~ → 유예 30일 뒤 동반자 이전, 단독만 휴지통(30일 유예)·기여분 익명화
   (`record_retention.execute_withdrawn_content`)
3. ~~`email_queue` 파기 없음~~ → 30일, 토큰 링크는 발송 직후 제거(재발송 409)
4. ~~`location_access_log_archive` 파기 없음~~ → 6개월 뒤 파기 + 체인 앵커. **남은 것**: 현행 위치정보법 제16조 제2항
   (2025-10-01 시행본)에 보존 기간 문구가 없다 — 6개월 근거는 변호사 검토
5. 백업: Manager가 소유(하루 1회 7개 순환 — 30일 이내). 예약은 2026-12-23에 확인했다. 서버 밖 사본을 두게 되면 30일 정리를 함께 정한다
6. ~~로그의 이메일·IP 원문~~ → 이메일 `a***@domain`, 접근 기록 IP `/24`·`/48`. 컨테이너 로그는 Manager `x-logging`
   (json-file 50 MB x 5, 2026-11-03부터 — 종전 "회전 없음" 기록은 낡은 정보)으로 크기 순환. **남은 것**: 90일 시간 기준 보장
7. ~~동의·철회 이력, DSR 기록 보관 기간 미정~~ → 각 3년
8. 만 14세 미만 확인 없음
9. unpkg.com 외부 아이콘 → 자체 호스팅이면 §8 한 줄이 빠진다
10. 가입 시 위치 동의(`lbs_tos`, `location_collection`)가 필수인데 기기 좌표를 서버로 보내는 기능은 없다 — 최소 수집 관점 검토
11. ~~네이버·카카오 로그인 제공 여부~~ → 2026-11-30 소유자 결정: 지금은 쓰지 않는다. 처리방침에서 서술을 빼고("현재 미제공"),
    코드는 명시 플래그(기본 false)로만 열리게 했다(카카오 로그인 키를 Kakao Local 검색이 공유해 키만으로 열리던 구조 차단)
