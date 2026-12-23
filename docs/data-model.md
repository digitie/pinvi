# data-model.md — Pinvi `app` 도메인 데이터 모델

본 문서는 Pinvi가 소유하는 `app` schema의 도메인 모델이다. 지도 feature
도메인(`feature` schema)은 `kor-travel-map`이 소유하며 본 문서 범위 밖이다.

`feature` schema의 데이터 모델은 `kor-travel-map`의 `docs/data-model.md` 참고.

> **감사 후속 (2026-06-06, `docs/audit/2026-06-06-doc-impl-audit.md`)**:
> ADR-029에 따라 사용자 대면 추천 여행은 `curated_trip_plans` 계열로 분리했고,
> `notice_plans`는 운영 공지 전용으로 남긴다. DEC-05 사용자 제안 큐는 T-177에서
> `feature_suggestions`로 실체화했다. `security_incidents`와 누락 `users` 컬럼 문서
> 정합은 T-138, `trip_day_pois` 예산/currency 정합은 T-140에서 반영했다. ADR-036에
> 따라 curated plan POI는 feature 없이도 존재할 수 있고, 외부 연계가 feature를 줄 때만
> feature-backed POI로 upsert한다. Curated trip plan의 소스는 Pinvi-native 큐레이션과
> kor-travel-map `curated_features` 1:1 import가 모두 가능하다.

## 1. 큰 그림

```
┌──────────────────────────────────────────────────────────────────┐
│ app schema (Pinvi 소유)                                        │
│                                                                  │
│  app.users                                                       │
│   ├── app.user_oauth_identities  (kakao/naver/google/email)      │
│   ├── app.user_sessions                                          │
│   └── app.user_email_verifications                               │
│                                                                  │
│  app.trips                                                       │
│   ├── app.trip_days                                              │
│   │    └── app.trip_day_pois  (POI 첨부 — feature_id reference)  │
│   │         └── app.trip_poi_rise_sets  (KASI 위치별 해·달 출몰시각) │
│   ├── app.trip_companions                                        │
│   └── app.trip_share_links                                       │
│                                                                  │
│  app.attachments  (RustFS 메타 — Trip/POI/사용자 첨부)            │
│                                                                  │
│  app.curated_trip_plans  (Admin 추천 여행 템플릿)                 │
│   ├── app.curated_plan_pois                                      │
│   └── app.curated_plan_attachments                               │
│                                                                  │
│  app.notice_plans  (Admin이 운영하는 공지)                       │
│   └── app.notice_plan_audiences                                  │
│                                                                  │
│  app.feature_suggestions  (사용자 feature 제안 큐)                │
│                                                                  │
│  app.admin_audit_logs                                            │
│  app.rate_limit_buckets  (운영 HTTP rate-limit counter)           │
│  app.rate_limit_overrides (Admin abuse TTL block/allow)           │
│                                                                  │
│  app.import_jobs  (Dagster job/run 영속화 — ops와 분리)          │
│                                                                  │
└──────────────────────────────────────────────────────────────────┘
                              │
                              ▼ feature_id (외부 schema reference)
┌──────────────────────────────────────────────────────────────────┐
│ feature schema (kor-travel-map 소유)                          │
│   feature.features, feature.source_records, ...                  │
└──────────────────────────────────────────────────────────────────┘
```

`app.trip_day_pois.feature_id`와 `app.curated_plan_pois.feature_id`는 nullable이며,
값이 있을 때는 `feature.features.feature_id`를 가리킨다. 두 컬럼에는
**외래키 제약은 두지 않는다** (schema 책임 분리 — 라이브러리 schema가 우선
변경되면 Pinvi의 제약이 깨질 수 있음). 정합성은 응용 레이어에서 처리.

## 2. 엔티티 카탈로그

### 2.1 사용자 / 인증

#### `app.users`

| 컬럼                     | 타입                                 | 비고                                                                                                    |
| ------------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `user_id`                | `uuid` (PK)                          | `gen_random_uuid()`                                                                                     |
| `email`                  | `varchar(320)` UNIQUE NOT NULL       | 가입/로그인 email                                                                                       |
| `password_hash`          | `varchar(255)`                       | Argon2id hash. OAuth-only 계정은 null 가능                                                              |
| `nickname`               | `varchar(80)`                        | 표시 이름                                                                                               |
| `avatar_url`             | `varchar(1024)`                      | RustFS 또는 OAuth 공급자 URL                                                                            |
| `avatar_kind`            | `varchar(16)`                        | `default` 등 avatar source                                                                              |
| `gender`                 | `varchar(16)`                        | `demographic_use` 동의 시에만 저장                                                                      |
| `birth_year_month`       | `varchar(6)`                         | YYYYMM. `demographic_use` 동의 시에만 저장                                                              |
| `residence_sigungu_code` | `varchar(5)`                         | 거주 시군구. `demographic_use` 동의 시에만 저장                                                         |
| `status`                 | `varchar(32)`                        | `pending_verification` / `pending_profile` / `active` / `disabled` / `pending_delete` / `deleted`       |
| `roles`                  | `varchar(16)[]`                      | `user` / `admin` / `operator` / `cpo` (SPEC V8 M-14). 기본 `['user']`                                   |
| `email_verified_at`      | `timestamptz`                        | null이면 미인증                                                                                         |
| `email_status`           | `varchar(16)`                        | `active` / `bounced` / `complained` / `suppressed`                                                      |
| `access_token_version`   | `integer` NOT NULL DEFAULT 0         | access JWT `token_version` claim 검증. role 변경, 강제 로그아웃, 비밀번호 reset, 삭제 대기 전환 시 증가 |
| `is_active`              | `boolean`                            | 서버 로그인 가능 여부                                                                                   |
| `deleted_at`             | `timestamptz`                        | soft delete 시각                                                                                        |
| `created_at`             | `timestamptz` NOT NULL DEFAULT now() | KST aware는 응용에서 변환                                                                               |
| `updated_at`             | `timestamptz` NOT NULL DEFAULT now() | trigger                                                                                                 |

#### `app.user_oauth_identities`

| 컬럼                      | 타입                           | 비고                                                  |
| ------------------------- | ------------------------------ | ----------------------------------------------------- |
| `identity_id`             | `uuid` (PK)                    |                                                       |
| `user_id`                 | `uuid` NOT NULL → `app.users`  | ON DELETE CASCADE                                     |
| `provider`                | `varchar(32)` NOT NULL         | 현재 활성은 `google`; `naver`/`kakao`는 미래 provider |
| `provider_user_id`        | `varchar(255)` NOT NULL        | 공급자 측 사용자 ID                                   |
| `provider_email`          | `varchar(320)`                 | nullable                                              |
| `provider_email_verified` | `boolean`                      | provider가 확인한 email 여부                          |
| `display_name_snapshot`   | `varchar(120)`                 | provider 표시명 snapshot                              |
| `linked_at`               | `timestamptz` NOT NULL         |                                                       |
| `last_login_at`           | `timestamptz`                  |                                                       |
| `created_at`              | `timestamptz` NOT NULL         |                                                       |
| `updated_at`              | `timestamptz` NOT NULL         |                                                       |
| UNIQUE                    | `(provider, provider_user_id)` |                                                       |
| UNIQUE                    | `(user_id, provider)`          | 사용자별 provider 1개                                 |

#### `app.user_sessions`

| 컬럼                 | 타입                           | 비고                                                                                 |
| -------------------- | ------------------------------ | ------------------------------------------------------------------------------------ |
| `session_id`         | `uuid` (PK)                    | `gen_random_uuid()`                                                                  |
| `user_id`            | `uuid` NOT NULL → `app.users`  |                                                                                      |
| `session_token_hash` | `varchar(128)` UNIQUE NOT NULL | refresh token SHA-256 hash                                                           |
| `expires_at`         | `timestamptz` NOT NULL         |                                                                                      |
| `revoked_at`         | `timestamptz`                  | nullable. refresh rotation/logout 시 기존 row 폐기. rotation은 기존 row lock 후 처리 |
| `family_id`          | `uuid` NOT NULL                | 로그인 1회의 refresh 회전 계열. 회전 row가 잇는다(0110)                              |
| `remember_me`        | `boolean` NOT NULL             | "로그인 유지" 계열(0110, 기본 false)                                                 |
| `absolute_expires_at` | `timestamptz` NOT NULL        | 계열 절대 만료 = 로그인 + 365일. `expires_at` ≤ 이 값(CHECK, 0110)                   |
| `rotated_at`         | `timestamptz`                  | 회전으로 폐기된 row만. 15초 뒤 재사용 → 계열 폐기(0110)                               |
| `user_agent`         | `varchar(512)`                 |                                                                                      |
| `ip_address`         | `inet`                         |                                                                                      |
| `created_at`         | `timestamptz` NOT NULL         |                                                                                      |
| `updated_at`         | `timestamptz` NOT NULL         |                                                                                      |

#### `app.user_email_verifications`

| 컬럼              | 타입                           | 비고                                         |
| ----------------- | ------------------------------ | -------------------------------------------- |
| `verification_id` | `uuid` (PK)                    |                                              |
| `user_id`         | `uuid` NOT NULL → `app.users`  |                                              |
| `token_hash`      | `varchar(128)` UNIQUE NOT NULL | verify/reset token hash                      |
| `purpose`         | `varchar(32)`                  | `signup` / `email_change` / `password_reset` |
| `expires_at`      | `timestamptz` NOT NULL         |                                              |
| `used_at`         | `timestamptz`                  | nullable                                     |
| `created_at`      | `timestamptz` NOT NULL         |                                              |
| `updated_at`      | `timestamptz` NOT NULL         |                                              |

#### `app.security_incidents`

| 컬럼                          | 타입                   | 비고                                                                    |
| ----------------------------- | ---------------------- | ----------------------------------------------------------------------- |
| `incident_id`                 | `uuid` (PK)            |                                                                         |
| `incident_type`               | `varchar(64)`          | `admin_export_anomaly`, `audit_chain_broken` 등                         |
| `severity`                    | `varchar(16)`          | `low` / `medium` / `high` / `critical`                                  |
| `status`                      | `varchar(32)`          | `detected` / `triage` / `notification_decision` / `reported` / `closed` |
| `source`                      | `varchar(64)`          | 감지 소스                                                               |
| `summary`                     | `varchar(240)`         | CPO 목록용 한 줄 설명                                                   |
| `details`                     | `jsonb`                | 원인/근거 payload                                                       |
| `affected_user_count`         | `int`                  | 추정 영향 사용자 수                                                     |
| `notification_required`       | `boolean`              | 정보주체 통지 필요 판정                                                 |
| `assigned_cpo_user_id`        | `uuid` → `app.admin_accounts` | 담당 CPO, nullable                                                      |
| `request_id`                  | `uuid`                 | 관련 API request id, nullable                                           |
| `detected_at`                 | `timestamptz` NOT NULL | 감지 시각                                                               |
| `cpo_review_due_at`           | `timestamptz` NOT NULL | 내부 CPO review due (`detected_at + 30m`)                               |
| `external_report_due_at`      | `timestamptz` NOT NULL | 개인정보보호위원회/KISA 신고 due (`detected_at + 72h`)                  |
| `cpo_notified_at`             | `timestamptz`          | CPO/Admin Telegram outbox 적재 시각                                     |
| `acknowledged_at`             | `timestamptz`          | CPO 확인 시각                                                           |
| `notification_decision_at`    | `timestamptz`          | 정보주체 통지 필요성 판정 시각                                          |
| `resolved_at`                 | `timestamptz`          | 종료 시각                                                               |
| `notified_at`                 | `timestamptz`          | 사용자 통지 시각                                                        |
| `kisa_reported_at`            | `timestamptz`          | KISA 신고 시각                                                          |
| `notification_payload_hash`   | `varchar(64)`          | 정보주체 통지 payload hash                                              |
| `external_report_receipt_ref` | `varchar(160)`         | 개인정보보호위원회/KISA 접수번호                                        |
| `evidence_attachment_id`      | `uuid`                 | 증적 첨부 id, nullable                                                  |
| `created_at`                  | `timestamptz` NOT NULL |                                                                         |
| `updated_at`                  | `timestamptz` NOT NULL |                                                                         |

#### `app.dsr_requests`

| 컬럼                      | 타입                   | 비고                                                                                  |
| ------------------------- | ---------------------- | ------------------------------------------------------------------------------------- |
| `request_id`              | `uuid` (PK)            | 개인정보 권리행사 요청 id                                                             |
| `user_id`                 | `uuid` → `app.users`   | 요청 사용자, 삭제 후 증적 보존 위해 nullable                                          |
| `request_type`            | `varchar(16)`          | `access` / `correction` / `delete` / `suspend`                                        |
| `status`                  | `varchar(32)`          | `received` / `identity_check` / `processing` / `completed` / `rejected` / `withdrawn` |
| `request_summary`         | `varchar(500)`         | 사용자 입력 요약                                                                      |
| `request_details`         | `jsonb`                | 범위/상세 요청 payload                                                                |
| `identity_proof_metadata` | `jsonb`                | authenticated session, CPO 확인 결과, 증적 metadata                                   |
| `requester_email_hash`    | `varchar(64)`          | 원문 이메일 미저장, normalized hash                                                   |
| `requester_email_masked`  | `varchar(320)`         | 목록 표시용 마스킹 이메일                                                             |
| `assigned_cpo_user_id`    | `uuid` → `app.admin_accounts` | 담당 CPO, nullable                                                                    |
| `received_at`             | `timestamptz` NOT NULL | 접수 시각                                                                             |
| `due_at`                  | `timestamptz` NOT NULL | 접수 + 10일 처리 due                                                                  |
| `identity_verified_at`    | `timestamptz`          | 본인 확인 완료 시각                                                                   |
| `processing_started_at`   | `timestamptz`          | 처리 시작 시각                                                                        |
| `completed_at`            | `timestamptz`          | 완료 시각                                                                             |
| `rejected_at`             | `timestamptz`          | 거절 시각                                                                             |
| `withdrawn_at`            | `timestamptz`          | 사용자 철회 시각                                                                      |
| `rejection_reason`        | `text`                 | 거절 사유                                                                             |
| `result_summary`          | `text`                 | 완료/거절 결과 요약                                                                   |
| `result_notice_hash`      | `varchar(64)`          | 결과 통지 payload hash                                                                |
| `result_notice_email_id`  | `uuid` → `email_queue` | `dsr_result_notice` queue row                                                         |
| `export_manifest`         | `jsonb`                | export 파일/마스킹/부분 제공 bounded evidence                                         |
| `partial_response`        | `boolean`              | 부분 제공 여부                                                                        |
| `evidence_attachment_id`  | `uuid`                 | 증적 첨부 id, nullable                                                                |
| `created_at`              | `timestamptz` NOT NULL |                                                                                       |
| `updated_at`              | `timestamptz` NOT NULL |                                                                                       |

#### `app.content_reports`

| 컬럼                   | 타입                   | 비고                                                                                      |
| ---------------------- | ---------------------- | ----------------------------------------------------------------------------------------- |
| `report_id`            | `uuid` (PK)            | 콘텐츠 신고 id                                                                            |
| `target_type`          | `varchar(32)`          | `trip` / `comment` / `attachment` / `share_link`                                          |
| `target_id`            | `uuid`                 | 대상 row id                                                                               |
| `target_trip_id`       | `uuid` → `app.trips`   | 대상이 속한 여행, nullable                                                                |
| `target_owner_user_id` | `uuid` → `app.users`   | 대상 소유자/작성자, nullable                                                              |
| `reporter_user_id`     | `uuid` → `app.users`   | 신고자, 삭제 후 증적 보존 위해 nullable                                                   |
| `reason_code`          | `varchar(32)`          | `spam` / `harassment` / `privacy` / `illegal` / `safety` / `other`                        |
| `reason_text`          | `text`                 | 사용자 입력 신고 내용                                                                     |
| `status`               | `varchar(32)`          | `received` / `reviewing` / `hidden` / `taken_down` / `rejected` / `appealed` / `restored` |
| `target_snapshot`      | `jsonb`                | 접수 시점 대상 bounded metadata                                                           |
| `evidence`             | `jsonb`                | 사용자 제공 증빙 metadata                                                                 |
| `reviewer_user_id`     | `uuid` → `app.admin_accounts` | 마지막 admin/operator 조치자                                                              |
| `resolution_summary`   | `text`                 | admin 처리 요약                                                                           |
| `appeal_summary`       | `text`                 | 사용자 이의제기 사유                                                                      |
| `reviewed_at`          | `timestamptz`          | 검토 시작 시각                                                                            |
| `actioned_at`          | `timestamptz`          | 숨김/게시중단/기각 시각                                                                   |
| `appealed_at`          | `timestamptz`          | 이의제기 시각                                                                             |
| `restored_at`          | `timestamptz`          | 복구 시각                                                                                 |
| `created_at`           | `timestamptz` NOT NULL |                                                                                           |
| `updated_at`           | `timestamptz` NOT NULL |                                                                                           |

#### `app.content_moderation_actions`

| 컬럼            | 타입                           | 비고                                                             |
| --------------- | ------------------------------ | ---------------------------------------------------------------- |
| `action_id`     | `uuid` (PK)                    | moderation action id                                             |
| `report_id`     | `uuid` → `app.content_reports` | 신고 id                                                          |
| `actor_user_id` | `uuid` → `app.users`           | appeal 사용자(0118 전에는 관리자도), nullable                    |
| `actor_admin_id` | `uuid` → `app.admin_accounts` | 조치한 관리자, nullable. `actor_user_id`와 함께 채우지 않는다    |
| `action`        | `varchar(32)`                  | `review` / `hide` / `takedown` / `restore` / `reject` / `appeal` |
| `action_reason` | `text`                         | admin 처리 요약 또는 사용자 appeal 사유                          |
| `before_state`  | `jsonb`                        | 조치 전 target/report state                                      |
| `after_state`   | `jsonb`                        | 조치 후 target/report state                                      |
| `created_at`    | `timestamptz` NOT NULL         |                                                                  |

#### `app.rate_limit_buckets`

운영/staging에서 HTTP 공통 rate-limit counter를 worker/노드 간 공유하기 위한 고정
window bucket이다(ADR-038). 개발/테스트/smoke는 process-local memory backend를 쓴다.

| 컬럼                       | 타입          | 비고                                                   |
| -------------------------- | ------------- | ------------------------------------------------------ |
| `bucket_hash`              | `varchar(64)` | 정책명 + IP/user/token/email 식별자를 HMAC-SHA256한 값 |
| `window_start`             | `timestamptz` | fixed-window 시작 시각                                 |
| `limit_name`               | `varchar(80)` | `public`, `auth_low`, `authenticated_default` 등       |
| `count`                    | `integer`     | 현재 window 누적 요청 수                               |
| `expires_at`               | `timestamptz` | cleanup 기준                                           |
| `created_at`, `updated_at` | `timestamptz` |                                                        |

원문 IP/email/token은 저장하지 않는다.

#### `app.rate_limit_overrides`

Admin `/admin/abuse`의 TTL block/allow override다. 원문 IP/email/share token은 저장하지 않고
같은 bucket hash와 `identity_fingerprint`, `identity_label`만 저장한다.

| 컬럼                       | 타입           | 비고                                        |
| -------------------------- | -------------- | ------------------------------------------- |
| `override_id`              | `uuid`         | PK                                          |
| `limit_name`               | `varchar(80)`  | 적용 정책                                   |
| `bucket_hash`              | `varchar(64)`  | ADR-038과 같은 HMAC bucket                  |
| `identity_kind`            | `varchar(32)`  | `ip` / `ip_email` / `user` / `shared_token` |
| `identity_fingerprint`     | `varchar(64)`  | 원문 없이 운영 표시/감사용 hash             |
| `identity_label`           | `varchar(160)` | `ip_email_hash:...`, `user:<uuid>` 등       |
| `action`                   | `varchar(16)`  | `blocked` 또는 `allowed`                    |
| `reason`                   | `text`         | 생성 사유                                   |
| `created_by_user_id`       | `uuid`         | override 생성 admin                         |
| `expires_at`               | `timestamptz`  | TTL 만료                                    |
| `revoked_at`               | `timestamptz`  | rollback 시각                               |
| `revoked_by_user_id`       | `uuid`         | rollback admin                              |
| `revoked_reason`           | `text`         | rollback 사유                               |
| `created_at`, `updated_at` | `timestamptz`  |                                             |

active `blocked` row는 Postgres rate-limit backend에서 `429 RATE_LIMIT_BLOCKED`를 반환하고,
active `allowed` row는 TTL 동안 counter hit를 우회한다.

### 2.2 여행 계획

#### `app.trips`

| 컬럼                       | 타입                          | 비고                                                           |
| -------------------------- | ----------------------------- | -------------------------------------------------------------- |
| `trip_id`                  | `uuid` (PK)                   |                                                                |
| `owner_user_id`            | `uuid` NOT NULL → `app.users` |                                                                |
| `title`                    | `text` NOT NULL               |                                                                |
| `description`              | `text`                        | nullable, markdown 허용                                        |
| `start_date`               | `date` NOT NULL               |                                                                |
| `end_date`                 | `date` NOT NULL               | `>= start_date`                                                |
| `region_hint`              | `text`                        | 예: "부산", "강릉"                                             |
| `primary_region_code`      | `varchar(10)`                 | 선택. 지역 기반 알림/질의용 sido/sigungu/bjd code              |
| `primary_region_source`    | `varchar(16)`                 | `manual` / `poi_snapshot` / `geocoded`                         |
| `cover_attachment_id`      | `uuid` → `app.attachments`    | nullable                                                       |
| `visibility`               | `text`                        | `private` / `unlisted` / `public`                              |
| `status`                   | `text`                        | `draft` / `planned` / `in_progress` / `completed` / `archived` |
| `created_at`, `updated_at` | `timestamptz`                 |                                                                |

`region_hint`는 사용자 표시용 자유텍스트이고, `primary_region_code`는 텔레그램 brief,
지역 날씨/유가 후보 질의처럼 구조화 지역 키가 필요한 흐름에서 사용한다. 사용자가
직접 입력하면 `manual`, POI `feature_snapshot`에서 보강되면 `poi_snapshot`이다.

#### `app.trip_days`

| 컬럼        | 타입                          | 비고               |
| ----------- | ----------------------------- | ------------------ |
| `day_id`    | `uuid` (PK)                   |                    |
| `trip_id`   | `uuid` NOT NULL → `app.trips` | ON DELETE CASCADE  |
| `day_index` | `int` NOT NULL                | 0 = 첫 날          |
| `date`      | `date`                        | nullable (확정 전) |
| `title`     | `text`                        | nullable           |
| `note`      | `text`                        | markdown           |
| UNIQUE      | `(trip_id, day_index)`        |                    |

#### `app.trip_day_pois`

POI 첨부 — feature 도메인 `feature_id` reference + 사용자 메모. **순서는
LexoRank fractional indexing + COLLATE "C"** (SPEC V8 E-6 Critical).

| 컬럼                       | 타입                            | 비고                                                       |
| -------------------------- | ------------------------------- | ---------------------------------------------------------- |
| `attachment_id`            | `uuid` (PK)                     |                                                            |
| `trip_id`, `day_index`     | `uuid`, `int` → `app.trip_days` | 복합 FK                                                    |
| `sort_order`               | `text COLLATE "C"` NOT NULL     | LexoRank. JS ASCII와 PG 정렬을 맞추기 위해 C 콜레이션 강제 |
| `feature_id`               | `text`                          | nullable. `feature.features.feature_id` 참조 (제약 없음)   |
| `feature_snapshot`         | `jsonb`                         | denormalized 캐시 (이름/좌표/카테고리)                     |
| `custom_marker_color`      | `text`                          | P-01~P-16 (사용자 override)                                |
| `custom_marker_icon`       | `text`                          | maki id (사용자 override)                                  |
| `planned_arrival_at`       | `timestamptz`                   | KST aware                                                  |
| `planned_departure_at`     | `timestamptz`                   |                                                            |
| `user_note`                | `text`                          | markdown                                                   |
| `budget_amount`            | `numeric(12,2)`                 | 예상 비용. null 또는 0 이상                                |
| `actual_amount`            | `numeric(12,2)`                 | 실제 지출. null 또는 0 이상                                |
| `currency`                 | `varchar(3)`                    | 대문자 3글자. 기본 `KRW`                                   |
| `user_url`                 | `text`                          | 사용자 참고 URL                                            |
| `version`                  | `int`                           | optimistic lock — `PATCH` 시 `If-Match` 헤더 (SPEC V8 J-2) |
| `created_at`, `updated_at` | `timestamptz`                   |                                                            |

`feature_snapshot`은 적재 시점의 정보를 보존하는 캐시 — 라이브러리 schema가
바뀌어도 UI 표시는 유지. 실제 최신 좌표/이름은 `feature_id`로 조회.

#### `app.trip_poi_rise_sets` (0109에서 삭제)

> **2026-11-17 은퇴(0109)**: KASI 해·달 출몰 저장 표(`trip_day_rise_sets`·`trip_poi_rise_sets`)와 그 Dagster job(`pinvi_trip_day_rise_sets`·`kasi_poi_rise_set_job`)은 없어졌다. 일출·일몰·월출·월몰은 API가 응답을 만들 때 `astral`로 계산한다(`apps/api/app/services/sun_times.py`, KASI 고시값과 ±1분). 아래 서술은 은퇴 전 기록이다.


POI 생성 시 `python-kasi-api`의 `rise_set.location`(`getLCRiseSetInfo`,
위치별 해달 출몰시각 정보조회)을 1회 호출한 결과를 POI 부속 정보로 저장한다.
재계산 schedule은 두지 않는다.

| 컬럼                        | 타입                                            | 비고                                                                      |
| --------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------- |
| `poi_id`                    | `uuid` (PK) → `app.trip_day_pois.attachment_id` | ON DELETE CASCADE                                                         |
| `locdate`                   | `date`                                          | 조회 기준일 (`trip_days.date`)                                            |
| `longitude`, `latitude`     | `double precision`                              | 요청 좌표 snapshot                                                        |
| `sunrise_at`, `sunset_at`   | `timestamptz`                                   | 파싱 가능할 때                                                            |
| `moonrise_at`, `moonset_at` | `timestamptz`                                   | 파싱 가능할 때                                                            |
| `status`                    | `text`                                          | `pending_date` / `pending_coord` / `pending_fetch` / `success` / `failed` |
| `raw_payload`               | `jsonb`                                         | KASI 원문 payload                                                         |
| `error`                     | `jsonb`                                         | 실패 시 redacted error                                                    |
| `fetched_at`                | `timestamptz`                                   | 마지막 호출 시각                                                          |
| `created_at`, `updated_at`  | `timestamptz`                                   |                                                                           |

#### `app.kasi_special_days`

Dagster `kasi_special_days_daily`가 하루 1회, 실행일 기준 과거 6개월부터 미래
18개월까지 KASI 특일 계열 dataset을 조회해 upsert한다. 별도 삭제는 없다.

| 컬럼                                     | 타입          | 비고                                                                                  |
| ---------------------------------------- | ------------- | ------------------------------------------------------------------------------------- |
| `special_day_id`                         | `uuid` (PK)   |                                                                                       |
| `dataset`                                | `text`        | `holidays` / `national_holidays` / `anniversaries` / `solar_terms_24` / `sundry_days` |
| `sol_date`                               | `date`        | 양력 기준일                                                                           |
| `name`                                   | `text`        | 특일명                                                                                |
| `sequence`                               | `text`        | provider sequence가 있으면 저장                                                       |
| `is_holiday`                             | `bool`        | 공휴일 여부를 알 수 있을 때                                                           |
| `raw_payload`                            | `jsonb`       | KASI 원문 payload                                                                     |
| `fetched_at`, `created_at`, `updated_at` | `timestamptz` |                                                                                       |

#### `app.trip_companions`

| 컬럼                       | 타입                          | 비고                                 |
| -------------------------- | ----------------------------- | ------------------------------------ |
| `companion_id`             | `uuid` (PK)                   |                                      |
| `trip_id`                  | `uuid` NOT NULL → `app.trips` |                                      |
| `user_id`                  | `uuid` → `app.users`          | 가입 user 매칭 시 채움               |
| `invited_email`            | `varchar(320)`                | 미가입 초대 또는 초대 메일 수신 주소 |
| `invited_nickname`         | `varchar(80)`                 | 초대 화면 표시명                     |
| `role`                     | `text`                        | `co_owner` / `editor` / `viewer`     |
| `invited_at`               | `timestamptz`                 |                                      |
| `joined_at`                | `timestamptz`                 |                                      |
| `created_at`, `updated_at` | `timestamptz`                 |                                      |

`(trip_id, user_id)`와 `(trip_id, lower(invited_email))`는 partial unique index로
중복 초대를 막는다. 초대 API는 이메일로 기존 user를 매칭해 `user_id`와 `joined_at`을
즉시 채우고, `app.email_queue.template='trip_invite'` row를 적재한다.

#### `app.trip_share_links`

| 컬럼                       | 타입                           | 비고                             |
| -------------------------- | ------------------------------ | -------------------------------- |
| `share_id`                 | `uuid` (PK)                    |                                  |
| `trip_id`                  | `uuid` NOT NULL → `app.trips`  |                                  |
| `token_hash`               | `varchar(128)` UNIQUE NOT NULL | 원문 token은 응답 1회만 노출     |
| `created_by_user_id`       | `uuid` NOT NULL → `app.users`  | owner-only 발급                  |
| `visibility`               | `text`                         | `view_only` / `comment` / `edit` |
| `expires_at`               | `timestamptz`                  | nullable                         |
| `revoked_at`               | `timestamptz`                  |                                  |
| `last_used_at`             | `timestamptz`                  |                                  |
| `created_at`, `updated_at` | `timestamptz`                  |                                  |

`visibility='comment'`는 shared-token 보기에서 댓글 작성까지 허용하는 의미다. 로그인
사용자 댓글 API는 아래 `app.trip_comments`에 먼저 구현되어 있고, 비로그인
shared-token 댓글 라우트는 shared-token 조회 구현 시 같은 테이블로 연결한다.

#### `app.trip_comments`

| 컬럼                       | 타입                          | 비고                             |
| -------------------------- | ----------------------------- | -------------------------------- |
| `comment_id`               | `uuid` (PK)                   |                                  |
| `trip_id`                  | `uuid` NOT NULL → `app.trips` | ON DELETE CASCADE                |
| `author_user_id`           | `uuid` → `app.users`          | 삭제 user 보존 위해 nullable     |
| `body`                     | `text` NOT NULL               | 1~2000자                         |
| `target_type`              | `text`                        | `trip` / `day` / `poi`           |
| `target_id`                | `uuid`                        | `target_type='poi'` 등일 때 선택 |
| `day_index`                | `int`                         | `target_type='day'`일 때 선택    |
| `deleted_at`               | `timestamptz`                 | soft delete                      |
| `created_at`, `updated_at` | `timestamptz`                 |                                  |

### 2.3 파일 첨부

#### `app.attachments`

| 컬럼                 | 타입                          | 비고                                                                        |
| -------------------- | ----------------------------- | --------------------------------------------------------------------------- |
| `attachment_id`      | `uuid` (PK)                   |                                                                             |
| `owner_user_id`      | `uuid` NOT NULL → `app.users` |                                                                             |
| `bucket`             | `text` NOT NULL               | `pinvi-app` 기본                                                            |
| `object_key`         | `text` NOT NULL               | RustFS key                                                                  |
| `mime_type`          | `text` NOT NULL               |                                                                             |
| `byte_size`          | `bigint` NOT NULL             |                                                                             |
| `display_name`       | `text`                        | 원본 파일명                                                                 |
| `category`           | `text`                        | `trip_cover` / `day_photo` / `poi_note` / `user_avatar` / `notice`          |
| `linked_entity_kind` | `text`                        | `trip` / `trip_day` / `poi_attachment` / `user` / `curated_plan` / `notice` |
| `linked_entity_id`   | `uuid`                        | 카테고리에 따라 reference                                                   |
| `created_at`         | `timestamptz`                 |                                                                             |
| UNIQUE               | `(bucket, object_key)`        |                                                                             |

`linked_entity_kind` + `linked_entity_id`는 폴리모픽 참조. 외래키 제약은 두지
않고 응용에서 검증. RustFS 버킷 분리 정책은 ADR-013.

### 2.4 추천 여행 템플릿 (Curated trip plan)

외부 API 경로는 Sprint 4 호환을 위해 `/notice-plans`를 유지하지만, DB/ORM 정본은
ADR-029의 `curated_*` 이름이다. `app.notice_plans`는 아래 §2.5의 운영 공지 전용이다.
생성 소스는 Pinvi 안에서 직접 만든 큐레이션과 kor-travel-map `curated_features`를
REST로 조회해 1:1 복사한 큐레이션을 모두 포함한다.

#### `app.curated_trip_plans`

| 컬럼                                         | 타입                    | 비고                                  |
| -------------------------------------------- | ----------------------- | ------------------------------------- |
| `curated_plan_id`                            | `uuid` (PK)             |                                       |
| `slug`                                       | `varchar(160)` NOT NULL | partial unique (`deleted_at IS NULL`) |
| `title`                                      | `varchar(200)` NOT NULL |                                       |
| `category`                                   | `varchar(80)`           | `recommended` 기본                    |
| `summary`                                    | `text`                  |                                       |
| `source_name`                                | `varchar(200)`          |                                       |
| `destination`                                | `varchar(120)`          |                                       |
| `starts_on`, `ends_on`                       | `date`                  | 둘 다 null이거나 둘 다 채움           |
| `is_published`                               | `boolean`               | published만 일반 사용자 노출          |
| `created_by_admin_id`, `updated_by_admin_id` | `uuid` → `app.admin_accounts` |                                       |
| `version`                                    | `int`                   | optimistic lock                       |
| `deleted_at`, `created_at`, `updated_at`     | `timestamptz`           |                                       |

현재 스키마의 출처 표시는 `source_name`과 `feature_snapshot` 중심이다. kor_travel_map
`curated_features` REST 계약이 확정되고 import idempotency/refresh 추적이 필요해지면
별도 migration으로 다음 후보 컬럼을 검토한다.

| 후보 컬럼                        | 대상                 | 용도                                             |
| -------------------------------- | -------------------- | ------------------------------------------------ |
| `source_system`                  | `curated_trip_plans` | `pinvi` / `kor-travel-map` 등 생성 소스          |
| `source_curated_feature_id`      | `curated_trip_plans` | kor_travel_map curated feature 원본 id           |
| `source_curated_feature_version` | `curated_trip_plans` | refresh/idempotency 판단용 원본 버전             |
| `source_imported_at`             | `curated_trip_plans` | 마지막 import 시각                               |
| `source_curated_feature_item_id` | `curated_plan_pois`  | kor_travel_map curated feature 하위 항목 원본 id |

위 후보는 설계 메모이며 현 migration에는 포함하지 않는다.

#### `app.curated_plan_pois`

| 컬럼                                                | 타입                                       | 비고                                                 |
| --------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------- |
| `curated_poi_id`                                    | `uuid` (PK)                                |                                                      |
| `curated_plan_id`                                   | `uuid` NOT NULL → `app.curated_trip_plans` | ON DELETE CASCADE                                    |
| `day_index`                                         | `int`                                      | 1 이상                                               |
| `sort_order`                                        | `text COLLATE "C"`                         | LexoRank                                             |
| `feature_id`                                        | `text`                                     | nullable. kor-travel-map feature id 값 참조(FK 없음) |
| `feature_snapshot`                                  | `jsonb`                                    | 적재 시점 캐시                                       |
| `memo`                                              | `text`                                     |                                                      |
| `budget_amount`                                     | `numeric(12,2)`                            | 0 이상                                               |
| `currency`                                          | `varchar(3)`                               | ISO 4217                                             |
| `user_url`                                          | `text`                                     |                                                      |
| `custom_marker_color`, `custom_marker_icon`         | `text`                                     |                                                      |
| `version`, `deleted_at`, `created_at`, `updated_at` |                                            |                                                      |

kor_travel_map `curated_features` import가 제공한 하위 항목은 이 테이블에 복사한다.
항목이 kor_travel_map `feature_id`를 가지면 `feature_id`에 저장하고, 없으면 nullable POI로 둔다.
Pinvi-native 큐레이션에서 직접 만든 자유 POI도 같은 규칙을 따른다.

#### `app.curated_plan_attachments`

`trip` / `trip_poi` / `curated_plan` / `curated_poi` 중 정확히 하나를 가리키는
RustFS 메타 테이블이다. curated → trip copy 시 새 row의 `source_attachment_id`에
원본 row를 남기고 RustFS object 자체는 복사하지 않는다.

| 컬럼                                                         | 타입                                       | 비고                                              |
| ------------------------------------------------------------ | ------------------------------------------ | ------------------------------------------------- |
| `attachment_id`                                              | `uuid` (PK)                                |                                                   |
| `trip_id`                                                    | `uuid` → `app.trips`                       | 선택                                              |
| `trip_poi_id`                                                | `uuid` → `app.trip_day_pois.attachment_id` | 선택                                              |
| `curated_plan_id`                                            | `uuid` → `app.curated_trip_plans`          | 선택                                              |
| `curated_poi_id`                                             | `uuid` → `app.curated_plan_pois`           | 선택                                              |
| `source_attachment_id`                                       | `uuid` → `app.curated_plan_attachments`    | copy 원본                                         |
| `bucket`, `storage_key`, `original_filename`, `content_type` | `text`                                     | RustFS 메타                                       |
| `byte_size`                                                  | `bigint`                                   | 0보다 큼                                          |
| `role`                                                       | `varchar(40)`                              | `attachment` / `image` / `document` / `reference` |
| `description`, `sort_order`, `uploaded_by_user_id`           |                                            |                                                   |
| `deleted_at`, `created_at`, `updated_at`                     | `timestamptz`                              |                                                   |

### 2.5 공지 (Notice plan)

#### `app.notice_plans`

| 컬럼                       | 타입                          | 비고                                             |
| -------------------------- | ----------------------------- | ------------------------------------------------ |
| `notice_id`                | `uuid` (PK)                   |                                                  |
| `title`                    | `text` NOT NULL               |                                                  |
| `body`                     | `text` NOT NULL               | markdown                                         |
| `category`                 | `text`                        | `general` / `maintenance` / `event` / `incident` |
| `priority`                 | `int` NOT NULL DEFAULT 0      | 큰 수가 더 우선                                  |
| `starts_at`                | `timestamptz` NOT NULL        |                                                  |
| `ends_at`                  | `timestamptz`                 | nullable                                         |
| `status`                   | `text`                        | `draft` / `scheduled` / `active` / `archived`    |
| `created_by`               | `uuid` NOT NULL → `app.users` | admin                                            |
| `created_at`, `updated_at` | `timestamptz`                 |                                                  |

#### `app.notice_plan_audiences`

| 컬럼             | 타입                                 | 비고                                 |
| ---------------- | ------------------------------------ | ------------------------------------ |
| `audience_id`    | `uuid` (PK)                          |                                      |
| `notice_id`      | `uuid` NOT NULL → `app.notice_plans` | ON DELETE CASCADE                    |
| `audience_kind`  | `text`                               | `all` / `role` / `user` / `region`   |
| `audience_value` | `text`                               | role 이름, user_id, 시도/시군구 코드 |

### 2.5 운영 / 로그

#### `app.admin_accounts`, `app.admin_auth_events`

관리자 계정의 사본(ID, 아이디, 권한, 사용 여부)과 관리자 로그인 기록이다. 비밀번호는 없다.
로그인 기록은 1년 보관하고 보존기한 파기(ADR-083)가 지운다. 계정 사본은 지우지 않는다.
[postgres-schema.md](postgres-schema.md) §6.0, [admin-login.md](architecture/admin-login.md).

#### `app.admin_audit_log`

| 컬럼                          | 타입                          | 비고                                             |
| ----------------------------- | ----------------------------- | ------------------------------------------------ |
| `log_id`                      | `bigserial` (PK)              |                                                  |
| `actor_user_id`               | `uuid` → `app.admin_accounts` |                                                  |
| `action`                      | `varchar(64)` NOT NULL        | `user.force_verify` / `trip.update_status` / ... |
| `resource_type`               | `varchar(64)` NOT NULL        | `user` / `trip` / `poi` / `backup` / ...         |
| `resource_id`                 | `varchar(128)`                | uuid 또는 자연키                                 |
| `before_state`, `after_state` | `jsonb`                       | nullable                                         |
| `access_reason`               | `text`                        | 위험 액션 사유                                   |
| `target_pii_fields`           | `varchar(64)[]`               | 접근한 PII 필드                                  |
| `ip_hash`                     | `varchar(64)` NOT NULL        | HMAC-SHA256(IP), 키는 JWT 비밀에서 파생. 2026-12-23 전 기록은 SHA-256(IP) |
| `user_agent`                  | `text`                        |                                                  |
| `request_id`                  | `uuid` NOT NULL               |                                                  |
| `prev_hash`                   | `varchar(64)` NOT NULL UNIQUE | chain fork 차단                                  |
| `content_hash`                | `varchar(64)` NOT NULL        |                                                  |
| `occurred_at`                 | `timestamptz` NOT NULL        |                                                  |

#### `app.import_jobs`

Dagster run을 영속화하는 ops 보조 테이블. Dagster 자체 storage(`ops` schema)와
분리해서 Pinvi 도메인 관점의 메타를 둔다.

| 컬럼         | 타입          | 비고                                                         |
| ------------ | ------------- | ------------------------------------------------------------ |
| `job_id`     | `uuid` (PK)   | Dagster run_id mapping                                       |
| `kind`       | `text`        | `feature_event_festivals` / `feature_place_rest_areas` / ... |
| `state`      | `text`        | `queued` / `running` / `success` / `failed`                  |
| `started_at` | `timestamptz` |                                                              |
| `ended_at`   | `timestamptz` |                                                              |
| `payload`    | `jsonb`       | 입력 파라미터                                                |
| `result`     | `jsonb`       | 산출 메타                                                    |
| `error`      | `jsonb`       | 실패 시                                                      |

## 3. 좌표 / 시간 정책

- 모든 `timestamptz` 컬럼은 UTC 저장 + KST(`Asia/Seoul`)로 응용에서 변환.
- 좌표는 본 schema에 정규 컬럼으로 갖지 않는다. feature-backed POI는 `feature_id`로
  참조하고, 자유 POI는 `feature_snapshot`에 표시용 이름/좌표 snapshot을 둘 수 있다.

## 4. UI 모델 / API 응답

응용 레이어는 `app` 도메인 모델과 `feature` 도메인 모델을 join해서 사용자에게
보여준다. 백엔드 응답 셰입은 다음 패턴:

```jsonc
{
  "trip": {
    "trip_id": "...",
    "title": "...",
    "days": [
      {
        "day_id": "...",
        "date": "2026-06-01",
        "pois": [
          {
            "attachment_id": "...",
            "feature_id": "f_2611000000_p_...",
            "feature": {
              // kor-travel-map에서 join해 가져온 최신 정보
              "name": "...",
              "category": "...",
              "coord": [lon, lat]
            },
            "feature_snapshot": { /* 적재 시점의 cache (백업) */ },
            "user_note": "..."
          }
        ]
      }
    ]
  }
}
```

응답 빌더는 `apps/api/app/services/trip_view_builder.py`에 둔다. `feature_id`가 있는
POI만 kor-travel-map `POST /v1/features/batch`로 batch 조회 후 join하고, feature 없는
POI는 `feature_snapshot`으로 표시한다.

## 5. 인덱스 전략 (요약)

자세한 DDL/인덱스는 `postgres-schema.md`. 핵심:

- `app.users(email)` UNIQUE
- `app.user_sessions(user_id, expires_at)` partial WHERE `revoked_at IS NULL`
- `app.trips(owner_user_id, status, start_date)` 합성
- `app.trip_day_pois(day_id, position)` UNIQUE 합성
- `app.trip_day_pois(feature_id)` — feature schema join용 (B-tree)
- `app.attachments(linked_entity_kind, linked_entity_id)` 합성
- `app.curated_trip_plans(is_published, updated_at)` 합성
- `app.curated_plan_pois(curated_plan_id, day_index)` 합성
- `app.notice_plans(status, starts_at)` 합성
- `app.feature_suggestions(requester_user_id, created_at)` 합성
- `app.feature_suggestions(status, created_at)` 합성
- `app.feature_suggestions(requester_user_id, kind, lower(name), lng, lat)` partial UNIQUE
  WHERE `status='pending'` — 사용자 pending 중복 방지
- `app.admin_audit_logs(created_at)` BRIN (대량 append)

## 6. 마이그레이션 정책

- 본 schema의 Alembic은 `apps/api/alembic/versions/...`에서 관리.
- 파일명 규약: `YYYYMMDD_NNNN_<short_slug>.py` (v1 패턴 유지).
- Down migration은 비어 있어도 무방하나 schema 추가/변경은 가능하면 작성.
- DDL과 backfill을 분리 — 한 migration에 데이터 변환을 섞지 않는다.

## 7. 의존 다이어그램 (외부 schema)

```
app schema (Pinvi)
  └─ feature schema (kor-travel-map)
       └─ source_records → provider_sync (kor-travel-map)
```

`app`은 `feature`를 컬럼 값(`feature_id`)으로만 참조한다. 외래키 없음. join은
응용에서 처리.

## 8. SPEC V8 추가 테이블 (`app` schema)

SPEC V8 #4 M-6, M-14 + #0 O장에서 도입한 추가 테이블. 자세한 DDL은
`postgres-schema.md`.

### 8.1 `app.user_consents`

4 분리 동의 + 철회 (SPEC V8 G-5):

| 컬럼                | 비고                                                                                           |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| `user_id` (FK + PK) |                                                                                                |
| `consent_type` (PK) | `tos` / `privacy` / `lbs_tos` / `location_collection` / `marketing` / `demographic_use`        |
| `version` (PK)      | 약관 버전                                                                                      |
| `agreed_at`         |                                                                                                |
| `withdrawn_at`      | 철회 시. 위치 동의 철회 → 새 위치 수집 비활성, 기존 확인자료는 법정 보존기간 후 archive/delete |

### 8.1a `app.user_consent_events` (동의/철회 이력, T-326)

`user_consents`는 type+version당 1행의 **현재 상태**만 담고 재동의가 그 row를 되살리므로,
"언제 동의했고 언제 철회했는가"는 이 append 전용 테이블이 갖는다. 이용약관 제4조가 고지하는
"시점·버전과 함께 기록된 동의 이력"의 실체다.

| 컬럼           | 비고                                                                       |
| -------------- | -------------------------------------------------------------------------- |
| `event_id` (PK) | `gen_random_uuid()`                                                        |
| `user_id` (FK)  | `ON DELETE CASCADE`                                                        |
| `consent_type`  | `user_consents`와 동일한 6종 CHECK                                         |
| `version`       | 동의 당시 약관 버전. 허용 목록 CHECK를 두지 않는다(과거 표기 드리프트 보존) |
| `event`         | `agreed` / `withdrawn`                                                     |
| `source`        | `register` / `profile_complete` / `settings` / `backfill`                  |
| `occurred_at`   | 이벤트 시각                                                                |

애플리케이션은 INSERT만 한다. hash chain·append-only 트리거는 이번 범위 밖이며, 실제 긴장은
`CASCADE` FK다(사용자 하드 삭제가 생기면 보존 정책을 먼저 정해야 한다).
`source='backfill'` 행은 마이그레이션 `0064`가 현재 상태에서 **복원 가능한 것만** 유도한 것이라,
이미 덮어써진 과거 사이클은 포함하지 않는다.

### 8.2 `app.location_access_log` (위치정보법 O-3)

`content_hash` chain:

| 컬럼                        | 비고                                                    |
| --------------------------- | ------------------------------------------------------- |
| `id` (PK, bigserial)        |                                                         |
| `user_id`                   |                                                         |
| `occurred_at`               |                                                         |
| `endpoint`, `purpose`       | 호출 컨텍스트                                           |
| `lat`, `lng`                | 호출 시 사용자 좌표 (있을 때만)                         |
| `request_id`                | X-Request-Id 매칭                                       |
| `ip_hash`                   | HMAC-SHA256(IP), 키는 JWT 비밀에서 파생 — 원본 IP 직접 저장 X. 2026-12-23 전 기록은 SHA-256(IP) |
| `prev_hash`, `content_hash` | 직전 row content_hash + 현재 row 표현 → SHA-256 → chain |

- 6개월 retention (Dagster dry-run + `/admin/retention` kill-switch execute)
- CPO 권한만 SELECT (`roles` 검사 + RBAC dependency)

### 8.3 `app.email_queue` (SPEC V8 M-6 / G-6)

Resend 통합:

| 컬럼                                               | 비고                                                                                                       |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `id` (uuid)                                        |                                                                                                            |
| `to_email`                                         | CITEXT                                                                                                     |
| `template`                                         | `verify` / `reset` / `invite` / `system` / `share_link` 등                                                 |
| `payload`                                          | jsonb — react-email props                                                                                  |
| `status`                                           | `pending` / `sent` / `delivered` / `delivery_delayed` / `bounced` / `complained` / `suppressed` / `failed` |
| `resend_id`                                        | Resend 측 이메일 ID — Resend 대시보드 deep link                                                            |
| `last_provider_event_id`, `last_provider_event_at` | queue 상태를 마지막으로 바꾼 Resend event                                                                  |
| `bounce_type`                                      | `hard` / `soft`                                                                                            |
| `attempts`, `last_error`                           |                                                                                                            |

### 8.4 `app.email_suppressions`

Resend hard bounce / complaint / provider suppression 및 manual suppression source.
원문 이메일은 저장하지 않고 normalized email SHA-256 hash만 저장한다.

| 컬럼                                                   | 비고                                                           |
| ------------------------------------------------------ | -------------------------------------------------------------- |
| `suppression_id` (uuid PK)                             |                                                                |
| `email_hash`                                           | normalized email SHA-256. unique                               |
| `reason`                                               | `hard_bounce` / `complaint` / `provider_suppressed` / `manual` |
| `source`                                               | `resend` / `admin`                                             |
| `provider_event_id`                                    | Resend event id                                                |
| `first_seen_at`, `last_seen_at`                        | 최초/최근 감지 시각                                            |
| `released_at`, `released_by_user_id`, `release_reason` | 해제 audit. active suppression은 `released_at IS NULL`         |

### 8.5 `app.resend_webhook_events`

Resend/Svix webhook at-least-once delivery에 대한 idempotency ledger.

| 컬럼               | 비고                                     |
| ------------------ | ---------------------------------------- |
| `event_id` (PK)    | Resend event id 또는 `svix-id`           |
| `svix_id`          | Svix delivery id. unique                 |
| `event_type`       | `email.delivered`, `email.bounced`, ...  |
| `entity_ref`       | `app.email_queue.email_id`               |
| `resend_email_id`  | Resend email id                          |
| `event_created_at` | provider event time                      |
| `payload_summary`  | raw payload 대신 bounded metadata만 저장 |
| `processed_at`     | Pinvi 처리 시각                          |

### 8.6 외부 API 호출 로그 — `ops_console.ops_call_log` (SPEC V8 M-6)

옛 `app.api_call_log`는 migration `20261212_0112`에서 퇴역했다. 아웃바운드 호출 기록은 kor-travel-common 공용 운영 콘솔
저장 레코드 `ops_console.ops_call_log`(common `store_upgrade_sql`, 설계 §9.2)가 맡는다 — `call_id`·`request_id`·`run_id`·
`target`(호출 지점 provider tag)·`method`·`url`(가린 값)·`status`·`duration_ms`·`error_class`·`started_at`·`ended_at`, 보존 30일.
인바운드 요청은 `ops_console.ops_request_log`(7일), system 로그는 `ops_console.ops_log`(14일). 요약은
[`docs/integrations/kor-travel-common-ops-console.md`](integrations/kor-travel-common-ops-console.md).

### 8.7 `app.feature_suggestions` (SPEC V8 H-6 / DEC-05)

사용자 feature 추가/정정/폐쇄 제안 큐. Pinvi `app` schema가 소유하고,
`POST /features/requests`는 kor-travel-map을 직접 호출하지 않는다. Admin 검사/승인 후
kor-travel-map feature change API로 반영하는 흐름은 T-179에서 연결한다.

| 컬럼                                       | 비고                                                                  |
| ------------------------------------------ | --------------------------------------------------------------------- |
| `request_id` (uuid PK)                     |                                                                       |
| `requester_user_id`                        | `app.users` FK. 제안 소유자                                           |
| `type`                                     | `new_place` / `correction` / `closure`                                |
| `target_feature_id`                        | 기존 feature 정정/폐쇄 대상. FK 없음                                  |
| `kind`                                     | `place` / `event` / `notice` / `price` / `weather` / `route` / `area` |
| `name`, `lng`, `lat`, `categories`, `note` | 사용자 입력 제안 내용                                                 |
| `status`                                   | `pending` / `approved` / `rejected` / `added` / `duplicate`           |
| `reviewed_by_admin_id`                     | Admin 처리자. nullable                                                |
| `kor_travel_map_ref`                       | 승인 후 kor_travel_map `feature_id`/`request_id`/state 참조 payload   |
| `resolved_at`                              | 종료 시각                                                             |

pending 상태에서는 같은 사용자·kind·정규화 이름·소수 6자리 좌표 조합을 중복 등록하지
않는다. API 레이어는 사용자당 24시간 20건 rate-limit을 적용한다.

### 8.8 `app.category_mappings` (SPEC V8 I-6 / M-2, ADR-052)

category taxonomy와 upstream `maki_icon` 정본은 `kor-travel-map` `/v1/categories`다.
Pinvi는 category tree를 복제하지 않고, Admin UX용 presentation override만 저장한다.

| 컬럼                       | 비고                           |
| -------------------------- | ------------------------------ |
| `category_key` (PK)        | `kor-travel-map` category code |
| `display_name_ko`          | Pinvi 표시명 override          |
| `marker_color`             | `P-01` ~ `P-16` override       |
| `marker_icon`              | maki icon override             |
| `created_by_user_id`       | `app.users` FK, 삭제 시 NULL   |
| `updated_by_user_id`       | `app.users` FK, 삭제 시 NULL   |
| `created_at`, `updated_at` | override row lifecycle         |

`PATCH /admin/category-mappings/{category_key}`와 rollback `DELETE`는 `admin` 전용이며
`access_reason`과 `admin_audit_log` 기록을 필수로 한다. `operator`는 merge된 catalog 조회만 가능하다.
rollback은 row 삭제이며 upstream taxonomy에는 mutation을 보내지 않는다.

### 8.9 `app.data_integrity_violations` (SPEC V8 M-11)

`/admin/integrity` 1차 소스:

| 컬럼                         | 비고                                             |
| ---------------------------- | ------------------------------------------------ |
| `id` (bigserial PK)          |                                                  |
| `rule_key`                   | `orphan_poi`, `sort_order_duplicate`, ...        |
| `entity_kind`, `entity_id`   |                                                  |
| `severity`                   | `info` / `warning` / `error` / `critical`        |
| `message`                    | 운영자 표시 메시지                               |
| `details`                    | jsonb                                            |
| `status`                     | `open` / `acknowledged` / `resolved` / `ignored` |
| `detected_at`, `resolved_at` |                                                  |
| `auto_fixable`               | bool                                             |

T-249 기준 `/admin/integrity`는 이 table의 persisted row와 Pinvi 계산 rule
(`broken_poi_feature_link`, `invalid_trip_day_poi_marker_color`,
`curated_import_source_drift`, `active_attachment_deleted_target` 등)을 `source="pinvi_app"`로
반환한다. `kor-travel-map` consistency issue는 `source="kor_travel_map"`으로 구분한다.
계산 rule producer는 active `rule_key` + `entity_kind` + `entity_id` partial unique index를
기준으로 upsert하며, `/admin/integrity` read 경로는 row를 쓰지 않는다.

### 8.10 `app.admin_audit_log` (보강)

SPEC V8 O-6 / M-14에 따라 컬럼 추가:

| 추가 컬럼                   | 비고                                                                                                                 |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `access_reason`             | 위험 액션 시 강제 입력                                                                                               |
| `target_pii_fields`         | text[] — 접근한 PII 필드 목록                                                                                        |
| `prev_hash`, `content_hash` | chain (audit log chain 깨짐 → 즉시 CPO 알림). `prev_hash`는 unique이며 append 경로는 advisory lock으로 head를 직렬화 |

### 8.11 `app.dsr_requests`

`/settings/dsr`와 `/admin/dsr`의 개인정보 권리행사 접수/처리 증적이다. 원문 이메일은 저장하지
않고 hash/masked 값만 보존하며, 완료/거절 결과 통지는 `email_queue`의 `dsr_result_notice`와
`result_notice_hash`로 연결한다.

### 8.12 `app.retention_runs` / `app.location_access_log_archive`

`/admin/retention` 실행 증적과 위치 로그 archive 저장소:

| 테이블                            | 비고                                                                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `app.retention_runs`              | dry-run/execute mode, scope, status, candidate snapshot, result evidence, kill-switch 상태, 실행 사유, actor, 시작/완료 시각 |
| `app.location_access_log_archive` | 6개월 초과 `location_access_log` row를 active table 삭제 전에 동일 payload로 복사(무손실 — 원본 컬럼이 늘면 아카이브도 함께 늘려야 한다, T-332). `retention_run_id`로 실행 run에 연결      |

실행 전 `location_audit_outbox` cutoff 이전 pending row와 hash-chain bridge mismatch를 차단한다.
`admin_audit_log` PII 후보는 별도 `audit_retention` summary로 집계한다. append-only 감사 원장이라
삭제하지 않고 run result에 skip count로 남긴다.

0111(ADR-083): `retention_runs.trigger`(`admin`|`schedule`)·`schedule_date`(KST)·`approved_by_user_id`·`approved_at` — 예약
파기 행은 actor가 없고 날짜당 한 행(부분 unique)이며, 예약 dry-run 행의 관리자 승인(`status=approved`)이 24시간 지나야 예약
실행이 지운다(무효화되면 `revoked` + `approval_revoked_*`). 예약 행 unique는 `(schedule_date, scope)` — 실행은 `pii`·`location`
두 행. `app.location_access_log_purge_anchor`(log_id PK, append-only)는 파기한 아카이브 행 가운데 남는 행의 직전 행과 마지막 행의
`log_id`·`content_hash`만 담아 hash chain 앵커로 쓴다(개인정보 없음). 보존기간: `email_queue` 종결 + 30일,
`user_consent_events` 다음 이벤트 + 3년(탈퇴자는 탈퇴 + 3년), `dsr_requests` 종결 + 3년, `admin_auth_events` 1년, 위치 확인자료 6개월.

`app.location_audit_outbox`에서 처리가 끝난 행(`processed_at`이 있음)은 `location_access_log`에 옮긴 사본이라 원본과 같은 기한에
지운다. 원본 파기가 커밋된 뒤 PK 순서로 나눠 지우고, 지운 수를 그 run의 `result.location.outbox_rows_deleted`에 남긴다. 처리하지
못한 행은 유일한 원본이라 나이와 상관없이 남긴다. 대기열은 hash chain 밖에 있어 검증값이 바뀌지 않는다.

## 9. 향후 확장 후보 (ADR 후보)

- ADR-NNN: 사용자 직접 입력 POI (feature가 없는 자유 메모) 모델
- ADR-NNN: 여행 일정 자동 생성 (Gemini integration)
- ADR-NNN: 동행자 공유 권한 모델 상세화 (ACL/RBAC)
- ADR-NNN: 사용자 활동 로그 (시간순 timeline view)
- ADR-NNN: GPX 업로드 (route feature 사용자 생성)

## 보존 첨부의 수명 (ADR-078)

여행 삭제는 30일 휴지통이며 purge_started_at 뒤 영구 정리로 진행한다. 파일 참조의 purged_at은 물리 정리 확인 또는 다른 살아 있는 참조가 보호하는 객체에 대한 참조 정리 완료를 뜻한다. moderation_hold는 신고 복원용 보존이며 미과금 면제를 뜻하지 않는다. hold 파일은 신고 처리(restore)로 풀릴 때까지 장소·일자·여행 삭제와 휴지통 만료에도 정리하지 않으며, 그 여행 행도 최종 삭제되지 않는다.

attachment_upload_intents가 미등록 업로드의 예약·일회성 시작/완료를 기록하고 attachment_gc_objects가 영구 폐기 키·lease·안전한 실패·재확인을 기록한다. 삭제 부모를 포함한 보존 참조와 미등록 예약은 총량을 계속 차지한다. 신뢰할 수 있는 원장 없이 버킷 전체를 추측해 GC하지 않는다.

일자 CASCADE 전 과금 보존용으로 분리한 첨부는 restore_blocked=true로 원래 부모 소실을 영속화한다. 신고 복원으로 여행 수준 파일을 되살리지 못한다. moderation_hold는 일자 삭제로 풀지 않으며(2026-11-06 소유자 결정), 복원할 자리가 영구히 없을 때(restore_blocked·부모 POI 소실·여행 휴지통 기한 경과/정리 시작) 신고 restore는 파일을 되살리지 않고 hold만 풀어 정리 자격을 돌려준다. 관리자 파일 목록·count·다운로드도 purged_at이 있는 실제 폐기 파일을 제외한다.

## #637 Telegram 기상특보 (0105)

telegram_notification_preferences에 기본 false weather_enabled와 nullable timezone-aware weather_enabled_at을 추가한다. 서버의 off→on 전환 시각이며 클라이언트 입력을 받지 않는다. telegram_weather_observations는 trip_id/announcement_id 복합 PK와 event_id/cancelled/ambiguous/generation을 저장한다. Trip FK는 영구 삭제 시 CASCADE이며 여행 soft delete는 worker 정책에서 차단한다. 원천 raw·수신자 credential은 저장하지 않는다.

## Telegram planner 상한·전송 lease·본문 보존 (0106)

모두 nullable 열과 부분 index라 기존 행과 이전 코드에 영향이 없다.

- telegram_notification_preferences.last_planned_at (timestamptz): planner 순환 cursor. 시간 예산을 넘긴 tick 뒤 다음 tick은 이 값이 가장 오래된(NULL 먼저) 사용자부터 처리한다. 동의 generation과 무관한 운영 상태다.
- telegram_notification_deliveries.claim_token (uuid): Telegram 호출 동안의 lease token. 설정된 동안 scheduled_at은 lease 만료 시각이며, 결과는 같은 token·pending일 때만 기록한다. 만료된 예약의 조기 정리는 lease 중인 행을 건너뛴다.
- telegram_notifications.body_purged_at (timestamptz): 보존 기한(기본 30일, `PINVI_TELEGRAM_NOTIFICATION_RETENTION_DAYS`)이 지나 본문을 지운 시각. chunks는 같은 개수의 빈 문자열, schedule_snapshot은 `{}`, 전송 오류 상세 문구는 NULL이 된다. 발생키·분류·상태·시각·오류 코드는 남는다.
- ix_telegram_notifications_body_retained: `created_at` 부분 index(`WHERE body_purged_at IS NULL`). API worker의 1시간 주기 정리 후보 조회용.

기존 telegram_notifications/deliveries를 재사용한다. 취소 tombstone은 관측 순서와 무관하게 유지하며 모호한 비취소 관측은 전송하지 않는다. Trip 잠금 아래 관측을 합치고 worker는 Delivery→Pref→Trip→User→Target 정책 순서를 보존한다.

## 확정 takedown 증거 보존 (0107)

curated_plan_attachments.evidence_hold_started_at (timestamptz, nullable): 확정 takedown 시각. moderation_hold이고 이 값이 있으면 `PINVI_MODERATION_EVIDENCE_RETENTION_DAYS`(기본 180일) 동안 증거로 보존하며 업로더·여행 용량 합산에서 제외한다. 기간이 지나고 같은 첨부에 열린 신고(received·reviewing·hidden·appealed)가 없으면 정리 자격을 얻어 객체가 삭제되고 purged_at이 기록되며, 남은 참조가 없는 휴지통 여행은 정상 삭제된다. restore는 hold와 함께 이 값을 지운다. 0107은 nullable 열 추가와, 현재 hold 중인 첨부에 대한 taken_down 신고의 조치 시각 backfill만 한다.

## 장소 영업 정보 (0108)

trip_poi_place_details: 여행 장소(trip_day_pois) 하나에 붙는 영업 정보 사본. PK = poi_id(FK
trip_day_pois.attachment_id ON DELETE CASCADE). status('ready'|'empty'), opening_hours(jsonb 문자열 배열,
요일별 표시 줄), closed_days(text), phone(text), website(text), sources(jsonb, 필드→출처 이름),
fetched_at(timestamptz), created_at/updated_at. 장소 정보 패널을 처음 열 때 한 번 받아 저장하고, 장소
soft delete 때 서비스가 행을 지우며(영구 삭제는 CASCADE), 같은 곳을 다시 넣으면 새 POI라 다시 받는다.
"다시 읽어오기"는 값을 덮어쓴다(같은 장소 60초에 1회). 전역 장소 데이터로 쓰지 않는다. 저장 출처는
kor-travel-map feature(공공데이터)뿐이다 — Kakao/Naver Local 응답과 Google Places 콘텐츠는 약관상
저장하지 않는다.
