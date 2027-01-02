# postgres-schema.md — `app` schema 골격

본 문서는 `pinvi` PostgreSQL 데이터베이스의 `app` schema DDL 골격이다. 실제
DDL은 Alembic migration이 박는다 (코드 작성 단계 진입 후 `apps/api/alembic/
versions/...`).

다른 schema:

- `feature`, `provider_sync` — `kor-travel-map` 소유. 그쪽 저장소의
  `docs/postgres-schema.md` 참고.
- `ops` — Dagster run/event storage. Dagster가 자체 관리. Pinvi는 `app.import_jobs`
  로 도메인 관점의 메타만 둔다.
- `x_extension` — PostGIS / pg_trgm / pgcrypto.

SPEC V8 cross-reference: spec/v8/01-data.md §2 (Pinvi가 박는 항목 매핑).

## 1. 부트스트랩

```sql
CREATE SCHEMA IF NOT EXISTS app;
CREATE SCHEMA IF NOT EXISTS ops;
CREATE SCHEMA IF NOT EXISTS x_extension;

CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA x_extension;
CREATE EXTENSION IF NOT EXISTS pg_trgm  SCHEMA x_extension;

-- 접속 시 search_path
ALTER ROLE pinvi SET search_path TO public, x_extension;

-- updated_at trigger (공통)
CREATE OR REPLACE FUNCTION app.touch_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;
```

## 2. 사용자 / 인증

### 2.1 `app.users`

```sql
CREATE TABLE app.users (
  user_id                 uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  email                   varchar(320) NOT NULL,
  password_hash           varchar(255),
  nickname                varchar(80),
  avatar_url              varchar(1024),
  avatar_kind             varchar(16) NOT NULL DEFAULT 'default',
  gender                  varchar(16),
  birth_year_month        varchar(6),
  residence_sigungu_code  varchar(5),
  status                  varchar(32) NOT NULL DEFAULT 'pending_verification',
  roles                   varchar(16)[] NOT NULL DEFAULT ARRAY['user']::varchar[],
  email_verified_at       timestamptz,
  email_status            varchar(16) NOT NULL DEFAULT 'active',
  access_token_version    integer NOT NULL DEFAULT 0,
  is_active               boolean NOT NULL DEFAULT true,
  deleted_at              timestamptz,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_users_status CHECK (
    status IN (
      'pending_verification',
      'pending_profile',
      'active',
      'disabled',
      'pending_delete',
      'deleted'
    )
  ),
  CONSTRAINT ck_users_email_status CHECK (
    email_status IN ('active', 'bounced', 'complained', 'suppressed')
  ),
  CONSTRAINT ck_users_gender CHECK (
    gender IS NULL OR gender IN ('female', 'male', 'non_binary', 'no_answer')
  ),
  CONSTRAINT ck_users_access_token_version_nonnegative CHECK (access_token_version >= 0)
);

CREATE UNIQUE INDEX uq_users_email ON app.users (email);
CREATE INDEX ix_users_status ON app.users (status);

CREATE TRIGGER trg_users_touch_updated_at
BEFORE UPDATE ON app.users
FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
```

### 2.2 `app.user_oauth_identities`

```sql
CREATE TABLE app.user_oauth_identities (
  identity_id      uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES app.users(user_id) ON DELETE CASCADE,
  provider         varchar(32) NOT NULL,
  provider_user_id varchar(255) NOT NULL,
  provider_email   varchar(320),
  provider_email_verified boolean,
  display_name_snapshot varchar(120),
  linked_at        timestamptz NOT NULL DEFAULT now(),
  last_login_at    timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_user_oauth_identities_provider_subject UNIQUE (provider, provider_user_id),
  CONSTRAINT uq_user_oauth_identities_user_provider UNIQUE (user_id, provider),
  CONSTRAINT ck_user_oauth_identities_provider CHECK (provider IN ('google', 'naver', 'kakao'))
);
```

### 2.3 `app.user_sessions`

```sql
CREATE TABLE app.user_sessions (
  session_id          uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  user_id             uuid NOT NULL REFERENCES app.users(user_id) ON DELETE CASCADE,
  session_token_hash  varchar(128) NOT NULL UNIQUE,
  expires_at          timestamptz NOT NULL,
  revoked_at          timestamptz,
  -- 0110 로그인 유지: 회전 계열 / 유지 여부 / 계열 절대 만료 / 회전 폐기 시각
  family_id           uuid NOT NULL DEFAULT gen_random_uuid(),
  remember_me         boolean NOT NULL DEFAULT false,
  absolute_expires_at timestamptz NOT NULL DEFAULT (now() + interval '365 days'),
  rotated_at          timestamptz,
  user_agent          varchar(512),
  ip_address          inet,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_user_sessions_expires_within_absolute CHECK (expires_at <= absolute_expires_at)
);

CREATE INDEX user_sessions_active_idx
  ON app.user_sessions (user_id, expires_at)
  WHERE revoked_at IS NULL;
CREATE INDEX ix_user_sessions_family_active
  ON app.user_sessions (family_id)
  WHERE revoked_at IS NULL;
```

로그인 1회가 `family_id` 하나를 연다. refresh 회전은 새 row에 `family_id`·`remember_me`·
`absolute_expires_at`을 그대로 잇고 옛 row에 `revoked_at`·`rotated_at`을 찍는다. 유지하지 않은 계열은
`expires_at` = min(now + 7일, `absolute_expires_at`), 로그인 유지 계열은 `expires_at` =
`absolute_expires_at`(로그인 + 365일). `rotated_at`이 찍힌 토큰이 15초 뒤(또는 계열이 다시 회전한 뒤)
다시 오면 그 계열을 모두 폐기한다(재사용 감지). `oauth_login_states.remember_me`·`oauth_mobile_exchanges.remember_me`(0110,
`boolean NOT NULL DEFAULT false`)는 OAuth start의 선택을 callback·모바일 교환까지 서버 쪽에서 옮긴다.
자세히는 `docs/api/auth.md` §3.5.

`access_token_version`은 access JWT의 `token_version` claim과 비교한다. 비밀번호 재설정
등 전체 세션 무효화 이벤트에서 증가하며, 이전 access JWT는 만료 시간 전이라도 거부된다.

`session_token_hash`는 refresh token 원문이 아닌 SHA-256 hash다. refresh 성공 시 기존
row의 `revoked_at`을 채우고 새 row를 발급한다. 회전 처리는 기존 row를 잠가 같은 refresh
token 동시 재사용이 새 session을 둘 이상 만들지 못하게 한다.

### 2.4 `app.user_email_verifications`

```sql
CREATE TABLE app.user_email_verifications (
  verification_id uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  user_id         uuid NOT NULL REFERENCES app.users(user_id) ON DELETE CASCADE,
  token_hash      varchar(128) NOT NULL UNIQUE,
  purpose         varchar(32) NOT NULL DEFAULT 'signup',
  expires_at      timestamptz NOT NULL,
  used_at         timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_user_email_verifications_purpose CHECK (
    purpose IN ('signup', 'password_reset', 'email_change')
  )
);
```

### 2.5 `app.mcp_tokens` (Sprint 6)

```sql
CREATE TABLE app.mcp_tokens (
  token_id           uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  user_id            uuid NOT NULL REFERENCES app.users(user_id) ON DELETE CASCADE,
  token_hash         varchar(255) NOT NULL UNIQUE,
  token_prefix       varchar(16) NOT NULL,
  token_suffix       varchar(12) NOT NULL,
  name               varchar(120) NOT NULL,
  scopes             varchar(32)[] NOT NULL DEFAULT ARRAY['mcp:read']::varchar[],
  expires_at         timestamptz,
  last_used_at       timestamptz,
  last_used_ip_hash  varchar(128),
  revoked_at         timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_mcp_tokens_scope_read_only CHECK (scopes <@ ARRAY['mcp:read']::varchar[])
);

CREATE INDEX ix_mcp_tokens_user_active
  ON app.mcp_tokens (user_id, expires_at)
  WHERE revoked_at IS NULL;

CREATE TRIGGER trg_mcp_tokens_touch_updated_at
BEFORE UPDATE ON app.mcp_tokens
FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
```

원본 MCP 토큰은 발급 직후 1회만 표시하고 DB에는 Argon2id hash(`token_hash`)만 저장한다.
목록 마스킹용으로 원본 앞/뒤 일부만 `token_prefix` / `token_suffix`에 보존한다.
1차 외부 MCP는 read-only라 `mcp:read` scope만 허용한다(ADR-019).

## 3. 여행 계획

### 3.1 `app.trips`

```sql
CREATE TABLE app.trips (
  trip_id           uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  owner_user_id     uuid NOT NULL REFERENCES app.users(user_id) ON DELETE CASCADE,
  title             text NOT NULL,
  description       text,
  start_date        date NOT NULL,
  end_date          date NOT NULL,
  region_hint       text,
  primary_region_code varchar(10),
  primary_region_source varchar(16),
  cover_attachment_id uuid,
  visibility        text NOT NULL DEFAULT 'private',
  status            text NOT NULL DEFAULT 'draft',
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT trips_dates_chk CHECK (end_date >= start_date),
  CONSTRAINT ck_trips_primary_region_code CHECK (
    primary_region_code IS NULL OR primary_region_code ~ '^[0-9]{2,10}$'
  ),
  CONSTRAINT ck_trips_primary_region_source CHECK (
    primary_region_source IS NULL OR primary_region_source IN ('manual', 'poi_snapshot', 'geocoded')
  ),
  CONSTRAINT ck_trips_primary_region_pair CHECK (
    (primary_region_code IS NULL AND primary_region_source IS NULL)
    OR (primary_region_code IS NOT NULL AND primary_region_source IS NOT NULL)
  ),
  CONSTRAINT trips_visibility_chk CHECK (visibility IN ('private', 'unlisted', 'public')),
  CONSTRAINT trips_status_chk CHECK (status IN ('draft', 'planned', 'in_progress', 'completed', 'archived'))
);

CREATE INDEX trips_owner_status_idx ON app.trips (owner_user_id, status, start_date DESC);
CREATE INDEX trips_public_idx ON app.trips (start_date DESC) WHERE visibility = 'public';
CREATE INDEX ix_trips_primary_region
  ON app.trips (primary_region_code)
  WHERE primary_region_code IS NOT NULL AND deleted_at IS NULL;

CREATE TRIGGER trips_touch_updated_at
BEFORE UPDATE ON app.trips
FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
```

### 3.2 `app.trip_days`

```sql
CREATE TABLE app.trip_days (
  day_id    uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  trip_id   uuid NOT NULL REFERENCES app.trips(trip_id) ON DELETE CASCADE,
  day_index int NOT NULL,
  date      date,
  title     text,
  note      text,
  UNIQUE (trip_id, day_index),
  CONSTRAINT trip_days_index_chk CHECK (day_index >= 0)
);

CREATE INDEX trip_days_trip_idx ON app.trip_days (trip_id, day_index);
```

### 3.3 `app.trip_day_pois`

```sql
CREATE TABLE app.trip_day_pois (
  attachment_id        uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  trip_id              uuid NOT NULL,
  day_index            int NOT NULL,
  sort_order           text COLLATE "C" NOT NULL,    -- SPEC V8 E-6 (Critical) — LexoRank
  feature_id           text,                          -- nullable. feature.features.feature_id 참조 (FK 없음)
  feature_link_broken_at timestamptz,
  feature_snapshot     jsonb NOT NULL DEFAULT '{}'::jsonb,
  cache_target_lon     numeric GENERATED ALWAYS AS
    (coalesce(feature_snapshot #>> '{coord,lon}', feature_snapshot ->> 'lon')::numeric) STORED,
  cache_target_lat     numeric GENERATED ALWAYS AS
    (coalesce(feature_snapshot #>> '{coord,lat}', feature_snapshot ->> 'lat')::numeric) STORED,
  cache_target_radius_km numeric NOT NULL DEFAULT 5.000,
  cache_target_update_enabled boolean NOT NULL DEFAULT true,
  custom_marker_color  text,                          -- 사용자 override (P-01..P-16)
  custom_marker_icon   text,                          -- 사용자 override (maki id)
  planned_arrival_at   timestamptz,
  planned_departure_at timestamptz,
  user_note            text,
  budget_amount        numeric(12,2),
  actual_amount        numeric(12,2),
  currency             varchar(3) NOT NULL DEFAULT 'KRW',
  user_url             text,
  added_by_user_id     uuid NOT NULL REFERENCES app.users(user_id) ON DELETE RESTRICT,
  version              int NOT NULL DEFAULT 1,        -- optimistic lock (SPEC V8 J-2)
  deleted_at           timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fk_trip_day_pois_day
    FOREIGN KEY (trip_id, day_index) REFERENCES app.trip_days(trip_id, day_index) ON DELETE CASCADE,
  CONSTRAINT ck_trip_day_pois_budget_nonnegative
    CHECK (budget_amount IS NULL OR budget_amount >= 0),
  CONSTRAINT ck_trip_day_pois_actual_nonnegative
    CHECK (actual_amount IS NULL OR actual_amount >= 0),
  CONSTRAINT ck_trip_day_pois_currency CHECK (currency ~ '^[A-Z]{3}$'),
  CONSTRAINT ck_trip_day_pois_cache_coord_pair
    CHECK ((cache_target_lon IS NULL) = (cache_target_lat IS NULL)),
  CONSTRAINT ck_trip_day_pois_cache_lon_korea
    CHECK (cache_target_lon IS NULL OR cache_target_lon BETWEEN 124 AND 132),
  CONSTRAINT ck_trip_day_pois_cache_lat_korea
    CHECK (cache_target_lat IS NULL OR cache_target_lat BETWEEN 33 AND 39.5),
  CONSTRAINT ck_trip_day_pois_cache_radius
    CHECK (cache_target_radius_km > 0 AND cache_target_radius_km <= 100),
  CONSTRAINT ck_tdp_cache_lon_consistent CHECK (
    feature_snapshot #>> '{coord,lon}' IS NULL OR feature_snapshot ->> 'lon' IS NULL OR
    (feature_snapshot #>> '{coord,lon}')::numeric =
      (feature_snapshot ->> 'lon')::numeric
  ),
  CONSTRAINT ck_tdp_cache_lat_consistent CHECK (
    feature_snapshot #>> '{coord,lat}' IS NULL OR feature_snapshot ->> 'lat' IS NULL OR
    (feature_snapshot #>> '{coord,lat}')::numeric =
      (feature_snapshot ->> 'lat')::numeric
  )
);

-- 정렬·중복 방지: ASCII 바이트 순서 강제 (en_US.utf8 정렬과 다름)
CREATE UNIQUE INDEX uq_trip_day_pois_day_sort
  ON app.trip_day_pois (trip_id, day_index, sort_order COLLATE "C")
  WHERE deleted_at IS NULL;
CREATE INDEX ix_trip_day_pois_feature ON app.trip_day_pois (feature_id);
CREATE INDEX ix_trip_day_pois_trip_day ON app.trip_day_pois (trip_id, day_index);

CREATE TRIGGER trip_day_pois_touch_updated_at
BEFORE UPDATE ON app.trip_day_pois
FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
```

### 3.3.1 `app.trip_poi_rise_sets` (0109에서 삭제)

> **2026-11-17 은퇴(0109)**: KASI 해·달 출몰 저장 표(`trip_day_rise_sets`·`trip_poi_rise_sets`)와 그 Dagster job(`pinvi_trip_day_rise_sets`·`kasi_poi_rise_set_job`)은 없어졌다. 일출·일몰·월출·월몰은 API가 응답을 만들 때 `astral`로 계산한다(`apps/api/app/services/sun_times.py`, KASI 고시값과 ±1분). 아래 서술은 은퇴 전 기록이다.


```sql
CREATE TABLE app.trip_poi_rise_sets (
  poi_id       uuid PRIMARY KEY REFERENCES app.trip_day_pois(attachment_id) ON DELETE CASCADE,
  locdate      date,
  longitude    double precision,
  latitude     double precision,
  sunrise_at   timestamptz,
  sunset_at    timestamptz,
  moonrise_at  timestamptz,
  moonset_at   timestamptz,
  status       text NOT NULL DEFAULT 'pending_date',
  raw_payload  jsonb NOT NULL DEFAULT '{}'::jsonb,
  error        jsonb,
  fetched_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT trip_poi_rise_sets_status_chk
    CHECK (status IN ('pending_date', 'pending_coord', 'pending_fetch', 'success', 'failed'))
);

CREATE INDEX trip_poi_rise_sets_locdate_idx ON app.trip_poi_rise_sets (locdate);

CREATE TRIGGER trip_poi_rise_sets_touch_updated_at
BEFORE UPDATE ON app.trip_poi_rise_sets
FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
```

POI 생성 시 `python-kasi-api`의 위치별 해달 출몰시각 정보조회 결과를 1회 저장한다.
별도 주기 재조회는 없다.

### 3.3.2 kor-travel-map cache target 동기화 상태

`app.trip_day_pois`의 두 canonical snapshot 형태(`coord.{lon,lat}`와 top-level
`lon,lat`)를 generated column으로 한 번만 정규화한다. 두 형태가 함께 있으면 같은
`numeric` 값이어야 하며, 일부 좌표·숫자가 아닌 좌표·대한민국 경계 밖 좌표는 DB write를
거부한다. source column은 scale 없는 `numeric`으로 원문 decimal을 보존하고, shared
`cache-target-source-v1` serializer에서만 `ROUND_HALF_EVEN`을 적용한다. DB column cast가 먼저
다른 방식으로 반올림해 canonical fingerprint를 바꾸면 안 된다. 따라서 user/admin/notice/copy 등
어느 writer도 projection을 우회할 수 없다.

| 테이블                                   | 역할                                                            | 핵심 불변식                                                                                                                                                                 |
| ---------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app.ktm_cache_target_heads`             | POI별 desired active/tombstone head와 마지막 Map 적용 tuple     | `(external_system, target_key)` 유일, `target_key=lower(poi_id::text)`, source generation 양수, fingerprint 32바이트, hard-delete 뒤 tombstone 보존을 위해 POI 물리 FK 없음 |
| `app.ktm_cache_target_commands`          | 사용자 transaction과 결합되는 PUT/DELETE/refresh command outbox | POI·generation·상태 명령 유일, pending/leased due index, lease expiry index, 응답·오류 보존                                                                                 |
| `app.ktm_cache_target_events`            | Map at-least-once 결과의 immutable inbox                        | `event_id` PK, state-applied의 `source_event_id` generated UUID, target event tuple partial unique, `cache_target.reconciled`는 네 target tuple이 모두 NULL인 stream receipt, 모든 event의 source/payload fingerprint는 32-byte 필수, exact `event_type` 4종, relay order 양수           |
| `app.ktm_cache_target_consumers`         | 전역 stream checkpoint와 reconciliation gate                    | local applied/remote ACK cursor 분리, opaque snapshot ID, snapshot count/Merkle root, feature cache generation, `ready` 기본 false                                          |
| `app.ktm_cache_target_reconciliation_expectations` | request-bound fixed snapshot과 terminal receipt 결박 | request ID PK, snapshot ID 유일, epoch/count/root/high-watermark 고정, pending/received/invalidated 상태와 receipt event·종결 시각 조건부 CHECK |
| `app.ktm_cache_target_canary_runs`       | production causal canary의 실행별 crash-safe 감사 정본          | run UUID PK, 고정 synthetic target·consumer FK, running target partial unique, command fingerprint·event source command/source+payload fingerprint·claim item/claim terminal tuple composite FK, phase별 explicit all-or-none, final remote control과 cursor 3종·count·Merkle·backlog 3종 all-or-none/equality CHECK |
| `app.ktm_cache_target_boundary_audits`   | generation 7 forward commit의 append-only Pin final receipt 정본 | transaction UUID PK, cutover unique, initial/final writer fence·Map final evidence·prior receipt·canonical request/evidence SHA-256, initial reconciliation/canary composite FK, expected/unexpected count CHECK, UPDATE/DELETE/TRUNCATE 거부 trigger |
| `app.ktm_cache_target_event_claims`      | pull claim별 mutable lease와 ACK prefix                         | reclaim마다 새 claim/lease token, active lease expiry index, 완료 상태와 완료 시각 결박, canary terminal provenance용 claim/consumer/status/cursor/completed tuple unique                                                                  |
| `app.ktm_cache_target_event_claim_items` | claim-event별 delivery/ACK receipt                              | 같은 immutable event의 여러 reclaim 허용, claim 안 cursor/position 유일, payload fingerprint 32바이트, 미ACK gap index, canary용 claim/event/cursor/fingerprint/acked tuple unique                                                         |

`20260731_0042`는 shared v1 byte 계약을 독립 SQL로 구현한다. POI INSERT/UPDATE/DELETE의 AFTER
trigger가 canonical fingerprint가 바뀔 때만 자연키별 source generation을 올리고 같은 transaction에
PUT/DELETE command를 기록한다. unrelated update는 generation과 outbox를 늘리지 않는다. 기존 active
좌표 POI는 migration에서 generation 1 + PUT으로 backfill하고, 기존 head와 충돌하면 중복 command를
만들지 않는다. network relay/consumer는 여전히 default-off다.

### 3.3.3 `app.poi_research_requests` (0115)

여행에 저장된 Map 장소별 [조사 요청 원장](execplan/trip-place-research.md)이다.
`feature_id varchar(200)`를 기본 키로 사용한다. `state`는 `pending`, `accepted`, `failed` 중 하나다.
`attempts`는 선점 횟수, `claim_id`는 워커 선점용 임시 UUID다.
`next_attempt_at`은 선점 만료, 다음 시도 또는 실패 후 재등록 가능 시각이며 접수되면 비운다.
`pending` 행에만 `(next_attempt_at, feature_id)` 색인을 둔다.
여행과 사용자에 대한 외래 키, 요청 본문, 조사 결과는 없다. 이관 시 기존 여행을 읽거나 일괄 등록하지 않는다.

### 3.4 `app.trip_companions`

```sql
CREATE TABLE app.trip_companions (
  companion_id     uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  trip_id          uuid NOT NULL REFERENCES app.trips(trip_id) ON DELETE CASCADE,
  user_id          uuid REFERENCES app.users(user_id) ON DELETE SET NULL,
  invited_email    varchar(320),
  invited_nickname varchar(80),
  role             varchar(16) NOT NULL DEFAULT 'editor',
  invited_at       timestamptz NOT NULL DEFAULT now(),
  joined_at        timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_trip_companions_target CHECK ((user_id IS NOT NULL) OR (invited_email IS NOT NULL)),
  CONSTRAINT ck_trip_companions_role CHECK (role IN ('co_owner', 'editor', 'viewer'))
);

CREATE INDEX ix_trip_companions_trip ON app.trip_companions (trip_id);
CREATE INDEX ix_trip_companions_user ON app.trip_companions (user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX uq_trip_companions_trip_user
  ON app.trip_companions (trip_id, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX uq_trip_companions_trip_invited
  ON app.trip_companions (trip_id, lower(invited_email)) WHERE invited_email IS NOT NULL;
```

### 3.5 `app.trip_share_links`

```sql
CREATE TABLE app.trip_share_links (
  share_id           uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  trip_id            uuid NOT NULL REFERENCES app.trips(trip_id) ON DELETE CASCADE,
  token_hash         varchar(128) NOT NULL UNIQUE,
  created_by_user_id uuid NOT NULL REFERENCES app.users(user_id) ON DELETE RESTRICT,
  visibility         varchar(16) NOT NULL DEFAULT 'view_only',
  expires_at         timestamptz,
  revoked_at         timestamptz,
  last_used_at       timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_trip_share_links_visibility CHECK (visibility IN ('view_only', 'comment', 'edit'))
);

CREATE INDEX ix_trip_share_links_trip_active
  ON app.trip_share_links (trip_id) WHERE revoked_at IS NULL;
```

`visibility='comment'`는 공유 보기에서 댓글 작성까지 허용하는 링크다. 현재 구현된
로그인 사용자 댓글 API는 `app.trip_comments`를 사용하며, 비로그인 shared-token 댓글
작성 라우트는 `GET /trips/{trip_id}/shared/{token}` 구현과 함께 연결한다.

### 3.6 `app.trip_comments`

```sql
CREATE TABLE app.trip_comments (
  comment_id     uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  trip_id        uuid NOT NULL REFERENCES app.trips(trip_id) ON DELETE CASCADE,
  author_user_id uuid REFERENCES app.users(user_id) ON DELETE SET NULL,
  body           text NOT NULL,
  target_type    varchar(16) NOT NULL DEFAULT 'trip',
  target_id      uuid,
  day_index      int,
  deleted_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_trip_comments_target_type CHECK (target_type IN ('trip', 'day', 'poi')),
  CONSTRAINT ck_trip_comments_body_len CHECK (length(body) BETWEEN 1 AND 2000)
);

CREATE INDEX ix_trip_comments_trip_created_at
  ON app.trip_comments (trip_id, created_at) WHERE deleted_at IS NULL;
CREATE INDEX ix_trip_comments_author
  ON app.trip_comments (author_user_id) WHERE author_user_id IS NOT NULL;

CREATE TRIGGER trip_comments_touch_updated_at
BEFORE UPDATE ON app.trip_comments
FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
```

### 3.7 추천 여행 템플릿 (`curated_*`)

외부 API는 Sprint 4 호환을 위해 `/notice-plans` 경로와 `notice_plan_id` 응답 alias를
유지하지만, DB/ORM 정본은 ADR-029의 `curated_*` 이름이다.

```sql
CREATE TABLE app.curated_trip_plans (
  curated_plan_id     uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  slug                varchar(160) NOT NULL,
  title               varchar(200) NOT NULL,
  category            varchar(80) NOT NULL DEFAULT 'recommended',
  summary             text,
  source_name         varchar(200),
  destination         varchar(120),
  starts_on           date,
  ends_on             date,
  is_published        boolean NOT NULL DEFAULT false,
  created_by_admin_id uuid NOT NULL REFERENCES app.admin_accounts(admin_id) ON DELETE RESTRICT,
  updated_by_admin_id uuid NOT NULL REFERENCES app.admin_accounts(admin_id) ON DELETE RESTRICT,
  version             int NOT NULL DEFAULT 1,
  deleted_at          timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_curated_trip_plans_date_range CHECK (
    (starts_on IS NULL AND ends_on IS NULL)
    OR (starts_on IS NOT NULL AND ends_on IS NOT NULL AND ends_on >= starts_on)
  )
);

CREATE UNIQUE INDEX uq_curated_trip_plans_slug_active
  ON app.curated_trip_plans (slug)
  WHERE deleted_at IS NULL;
CREATE INDEX ix_curated_trip_plans_published
  ON app.curated_trip_plans (is_published, updated_at DESC);
CREATE INDEX ix_curated_trip_plans_category
  ON app.curated_trip_plans (category, updated_at DESC);

CREATE TRIGGER trg_curated_trip_plans_touch_updated_at
BEFORE UPDATE ON app.curated_trip_plans
FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

-- kor_travel_map curated_features 1:1 import를 붙일 때 출처 추적이 필요하면
-- source_system, source_curated_feature_id, source_curated_feature_version,
-- source_imported_at 같은 컬럼을 후속 migration으로 추가한다.
-- 현재 DDL은 Pinvi-native 큐레이션과 kor_travel_map import가 같은 테이블을 공유한다는
-- 정책만 반영하고, 상세 REST 계약 확정 전 source 컬럼을 선행 확정하지 않는다.

CREATE TABLE app.curated_plan_pois (
  curated_poi_id      uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  curated_plan_id     uuid NOT NULL REFERENCES app.curated_trip_plans(curated_plan_id) ON DELETE CASCADE,
  day_index           int NOT NULL DEFAULT 1,
  sort_order          text COLLATE "C" NOT NULL,
  feature_id          text,                           -- nullable. 외부 연계 시 feature-backed POI lookup
  feature_snapshot    jsonb NOT NULL DEFAULT '{}'::jsonb,
  memo                text,
  budget_amount       numeric(12,2),
  currency            varchar(3) NOT NULL DEFAULT 'KRW',
  user_url            text,
  custom_marker_color varchar(16),
  custom_marker_icon  varchar(64),
  version             int NOT NULL DEFAULT 1,
  deleted_at          timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_curated_plan_pois_day_index CHECK (day_index >= 1),
  CONSTRAINT ck_curated_plan_pois_budget_nonnegative CHECK (budget_amount IS NULL OR budget_amount >= 0),
  CONSTRAINT ck_curated_plan_pois_currency CHECK (currency ~ '^[A-Z]{3}$')
);

CREATE INDEX ix_curated_plan_pois_plan_day
  ON app.curated_plan_pois (curated_plan_id, day_index)
  WHERE deleted_at IS NULL;
CREATE INDEX ix_curated_plan_pois_feature
  ON app.curated_plan_pois (feature_id)
  WHERE deleted_at IS NULL AND feature_id IS NOT NULL;
CREATE UNIQUE INDEX uq_curated_plan_pois_plan_day_sort
  ON app.curated_plan_pois (curated_plan_id, day_index, sort_order COLLATE "C")
  WHERE deleted_at IS NULL;

-- kor_travel_map curated_features 하위 item과의 대응이 필요하면
-- source_curated_feature_id/source_curated_feature_item_id를 후속 migration으로 추가한다.
-- feature_id는 계속 nullable이다. kor_travel_map item이 feature를 제공하지 않거나
-- Pinvi-native 자유 POI이면 NULL로 둔다.

CREATE TABLE app.curated_plan_attachments (
  attachment_id        uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  trip_id              uuid REFERENCES app.trips(trip_id) ON DELETE CASCADE,
  trip_poi_id          uuid REFERENCES app.trip_day_pois(attachment_id) ON DELETE CASCADE,
  curated_plan_id      uuid REFERENCES app.curated_trip_plans(curated_plan_id) ON DELETE CASCADE,
  curated_poi_id       uuid REFERENCES app.curated_plan_pois(curated_poi_id) ON DELETE CASCADE,
  source_attachment_id uuid REFERENCES app.curated_plan_attachments(attachment_id) ON DELETE SET NULL,
  bucket               varchar(80) NOT NULL,
  storage_key          varchar(1024) NOT NULL,
  original_filename    varchar(255) NOT NULL,
  content_type         varchar(255) NOT NULL,
  byte_size            bigint NOT NULL,
  public_url           text,
  checksum_sha256      varchar(64),
  role                 varchar(40) NOT NULL DEFAULT 'attachment',
  description          text,
  sort_order           int NOT NULL DEFAULT 0,
  uploaded_by_user_id  uuid REFERENCES app.users(user_id) ON DELETE RESTRICT,
  uploaded_by_admin_id uuid REFERENCES app.admin_accounts(admin_id) ON DELETE RESTRICT, -- 둘 중 하나만
  deleted_at           timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_curated_plan_attachments_single_target
    CHECK (num_nonnulls(trip_id, trip_poi_id, curated_plan_id, curated_poi_id) = 1),
  CONSTRAINT ck_curated_plan_attachments_role
    CHECK (role IN ('attachment', 'image', 'document', 'reference')),
  CONSTRAINT ck_curated_plan_attachments_byte_size CHECK (byte_size > 0),
  CONSTRAINT ck_curated_plan_attachments_sort_order CHECK (sort_order >= 0)
);

CREATE INDEX ix_curated_plan_attachments_trip
  ON app.curated_plan_attachments (trip_id, sort_order)
  WHERE trip_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX ix_curated_plan_attachments_trip_poi
  ON app.curated_plan_attachments (trip_poi_id, sort_order)
  WHERE trip_poi_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX ix_curated_plan_attachments_curated_plan
  ON app.curated_plan_attachments (curated_plan_id, sort_order)
  WHERE curated_plan_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX ix_curated_plan_attachments_curated_poi
  ON app.curated_plan_attachments (curated_poi_id, sort_order)
  WHERE curated_poi_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX ix_curated_plan_attachments_storage_key
  ON app.curated_plan_attachments (bucket, storage_key);
```

### 3.8 `app.data_integrity_violations`

Pinvi app-owned `/admin/integrity` persisted source다. `kor-travel-map` consistency issue는
별도 OpenAPI source로만 조회하며, 이 table에 복제하지 않는다.
Pinvi app 계산 rule producer는 active `rule_key` + `entity_kind` + `entity_id` partial unique
index를 conflict target으로 upsert하고, `/admin/integrity` read 경로는 이 table에 쓰지 않는다.

```sql
CREATE TABLE app.data_integrity_violations (
  id           bigserial PRIMARY KEY,
  rule_key     varchar(120) NOT NULL,
  entity_kind  varchar(80) NOT NULL,
  entity_id    text NOT NULL,
  severity     varchar(16) NOT NULL DEFAULT 'warning'
    CHECK (severity IN ('info', 'warning', 'error', 'critical')),
  message      text NOT NULL,
  details      jsonb NOT NULL DEFAULT '{}'::jsonb,
  status       varchar(16) NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'acknowledged', 'resolved', 'ignored')),
  detected_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at  timestamptz,
  auto_fixable boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ix_data_integrity_violations_status_severity_detected
  ON app.data_integrity_violations (status, severity, detected_at);
CREATE INDEX ix_data_integrity_violations_entity
  ON app.data_integrity_violations (entity_kind, entity_id);
CREATE UNIQUE INDEX uq_data_integrity_violations_active_rule_entity
  ON app.data_integrity_violations (rule_key, entity_kind, entity_id)
  WHERE status IN ('open', 'acknowledged') AND resolved_at IS NULL;
```

## 4. 첨부

### 4.1 `app.attachments`

```sql
CREATE TABLE app.attachments (
  attachment_id      uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  owner_user_id      uuid NOT NULL REFERENCES app.users(user_id) ON DELETE CASCADE,
  bucket             text NOT NULL,
  object_key         text NOT NULL,
  mime_type          text NOT NULL,
  byte_size          bigint NOT NULL CHECK (byte_size >= 0),
  display_name       text,
  category           text,
  linked_entity_kind text,
  linked_entity_id   uuid,
  created_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bucket, object_key)
);

CREATE INDEX attachments_owner_idx ON app.attachments (owner_user_id, created_at DESC);
CREATE INDEX attachments_linked_idx ON app.attachments (linked_entity_kind, linked_entity_id)
  WHERE linked_entity_kind IS NOT NULL;
```

## 5. 공지 (Notice plan)

### 5.1 `app.notice_plans`

```sql
CREATE TABLE app.notice_plans (
  notice_id   uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  title       text NOT NULL,
  body        text NOT NULL,
  category    text NOT NULL DEFAULT 'general',
  priority    int  NOT NULL DEFAULT 0,
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz,
  status      text NOT NULL DEFAULT 'draft',
  created_by  uuid NOT NULL REFERENCES app.users(user_id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notice_plans_status_chk CHECK (status IN ('draft', 'scheduled', 'active', 'archived')),
  CONSTRAINT notice_plans_dates_chk CHECK (ends_at IS NULL OR ends_at >= starts_at)
);

CREATE INDEX notice_plans_active_idx ON app.notice_plans (status, starts_at DESC);

CREATE TRIGGER notice_plans_touch_updated_at
BEFORE UPDATE ON app.notice_plans
FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
```

### 5.2 `app.notice_plan_audiences`

```sql
CREATE TABLE app.notice_plan_audiences (
  audience_id    uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  notice_id      uuid NOT NULL REFERENCES app.notice_plans(notice_id) ON DELETE CASCADE,
  audience_kind  text NOT NULL,
  audience_value text,
  CONSTRAINT notice_plan_audiences_kind_chk CHECK (audience_kind IN ('all', 'role', 'user', 'region'))
);

CREATE INDEX notice_plan_audiences_notice_idx ON app.notice_plan_audiences (notice_id);
```

### 5.3 `app.feature_suggestions`

```sql
CREATE TABLE app.feature_suggestions (
  request_id           uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  requester_user_id    uuid NOT NULL REFERENCES app.users(user_id) ON DELETE RESTRICT,
  type                 varchar(16) NOT NULL DEFAULT 'new_place',
  target_feature_id    text,
  kind                 varchar(16) NOT NULL,
  name                 varchar(200) NOT NULL,
  lng                  numeric(9,6) NOT NULL,
  lat                  numeric(8,6) NOT NULL,
  categories           varchar(80)[] NOT NULL DEFAULT ARRAY[]::varchar[],
  note                 text,
  status               varchar(16) NOT NULL DEFAULT 'pending',
  reviewed_by_admin_id uuid REFERENCES app.admin_accounts(admin_id) ON DELETE RESTRICT,
  kor_travel_map_ref           jsonb,
  resolved_at          timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_feature_suggestions_type
    CHECK (type IN ('new_place', 'correction', 'closure')),
  CONSTRAINT ck_feature_suggestions_status
    CHECK (status IN ('pending', 'approved', 'rejected', 'added', 'duplicate')),
  CONSTRAINT ck_feature_suggestions_kind
    CHECK (kind IN ('place', 'event', 'notice', 'price', 'weather', 'route', 'area')),
  CONSTRAINT ck_feature_suggestions_korea_coord
    CHECK (lng >= 124.0 AND lng <= 132.0 AND lat >= 33.0 AND lat <= 43.0),
  CONSTRAINT ck_feature_suggestions_name CHECK (char_length(name) BETWEEN 1 AND 200),
  CONSTRAINT ck_feature_suggestions_note CHECK (note IS NULL OR char_length(note) <= 2000)
);

CREATE INDEX ix_feature_suggestions_requester_created_at
  ON app.feature_suggestions (requester_user_id, created_at);
CREATE INDEX ix_feature_suggestions_status_created_at
  ON app.feature_suggestions (status, created_at);
CREATE UNIQUE INDEX ux_feature_suggestions_user_pending_dedup
  ON app.feature_suggestions (requester_user_id, kind, lower(name), lng, lat)
  WHERE status = 'pending';

CREATE TRIGGER trg_feature_suggestions_touch_updated_at
BEFORE UPDATE ON app.feature_suggestions
FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
```

사용자 `POST /features/requests`는 이 테이블에만 적재하고 kor-travel-map을 직접 호출하지
않는다. Admin 검사/승인 후 kor_travel_map feature change API로 반영하는 단계는 T-179에서 연결한다.

### 5.4 `app.category_mappings`

Pinvi-local category presentation override. Category taxonomy 정본은 `kor-travel-map`
`/v1/categories`이며, 이 테이블은 표시명/마커 색/아이콘만 저장한다.

```sql
CREATE TABLE app.category_mappings (
  category_key       text PRIMARY KEY,
  display_name_ko    text,
  marker_color       text,
  marker_icon        text,
  created_by_user_id uuid REFERENCES app.admin_accounts(admin_id) ON DELETE RESTRICT,
  updated_by_user_id uuid REFERENCES app.admin_accounts(admin_id) ON DELETE RESTRICT,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_category_mappings_display_name
    CHECK (display_name_ko IS NULL OR length(btrim(display_name_ko)) BETWEEN 1 AND 120),
  CONSTRAINT ck_category_mappings_marker_color
    CHECK (marker_color IS NULL OR marker_color ~ '^P-(0[1-9]|1[0-6])$'),
  CONSTRAINT ck_category_mappings_marker_icon
    CHECK (marker_icon IS NULL OR marker_icon ~ '^[a-z0-9_-]{1,64}$')
);

CREATE INDEX ix_category_mappings_updated_at
  ON app.category_mappings (updated_at);

CREATE TRIGGER trg_category_mappings_touch_updated_at
BEFORE UPDATE ON app.category_mappings
FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
```

Admin mutation은 `admin_audit_log`에 `category_mapping.update` /
`category_mapping.rollback`으로 기록한다. Upstream `kor-travel-map` category table에는 쓰지 않는다.

## 6. 운영 / 로그

### 6.0 `app.admin_accounts`, `app.admin_auth_events`

관리자 계정의 사본과 로그인 기록이다(revision `20261223_0118`, ADR-089). 정본은 관리 화면 웹의 계정 저장소이고 비밀번호와 해시는
여기에 없다. `legacy`는 분리 전의 관리자다. 기록이 가리키는 ID를 남기려고 두며, 이 줄로는 로그인할 수 없다. 이전 이미지로 되돌린 동안
일반 계정에 준 관리자 역할도 `app.users`의 트리거 `trg_users_legacy_admin`이 `legacy` 줄로 남긴다.

```sql
CREATE TABLE app.admin_accounts (
  admin_id   uuid PRIMARY KEY,
  username   text,                          -- legacy는 NULL. 유일하지 않다
  roles      text[] NOT NULL DEFAULT '{}',  -- admin / operator / cpo
  active     boolean NOT NULL,
  legacy     boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  synced_at  timestamptz
);

CREATE TABLE app.admin_auth_events (
  event_id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  event_type  text NOT NULL,                -- login / logout
  outcome     text NOT NULL,                -- succeeded / failed / denied
  reason      text,
  username    text,
  admin_id    uuid REFERENCES app.admin_accounts(admin_id) ON DELETE RESTRICT,
  ip_hash     text,
  user_agent  text
);
```

관리자가 채우는 열의 외래 키는 이름이 `*_user_id`여도 `app.admin_accounts`를 가리킨다.

### 6.1 `app.admin_audit_log`

```sql
CREATE TABLE app.admin_audit_log (
  log_id            bigserial PRIMARY KEY,
  actor_user_id     uuid NOT NULL REFERENCES app.admin_accounts(admin_id) ON DELETE RESTRICT,
  action            varchar(64) NOT NULL,
  resource_type     varchar(64) NOT NULL,
  resource_id       varchar(128),
  before_state      jsonb,
  after_state       jsonb,
  access_reason     text,
  target_pii_fields varchar(64)[],
  ip_hash           varchar(64) NOT NULL,
  user_agent        varchar(512),
  request_id        uuid NOT NULL,
  prev_hash         varchar(64) NOT NULL UNIQUE,
  content_hash      varchar(64) NOT NULL,
  occurred_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ix_admin_audit_log_occurred
  ON app.admin_audit_log USING brin (occurred_at);
CREATE INDEX ix_admin_audit_log_resource
  ON app.admin_audit_log (resource_type, resource_id, occurred_at DESC);
```

`append_admin_audit()`는 마지막 row 조회 전 PostgreSQL transaction-level advisory lock을
잡아 head를 직렬화한다. `prev_hash` unique constraint는 같은 head에서 두 row가 갈라지는
fork를 DB 차원에서 차단한다.

### 6.2 `app.import_jobs`

```sql
CREATE TABLE app.import_jobs (
  job_id      uuid PRIMARY KEY,                -- Dagster run_id mapping
  kind        text NOT NULL,
  state       text NOT NULL DEFAULT 'queued',
  started_at  timestamptz,
  ended_at    timestamptz,
  payload     jsonb NOT NULL DEFAULT '{}'::jsonb,
  result      jsonb NOT NULL DEFAULT '{}'::jsonb,
  error       jsonb,
  CONSTRAINT import_jobs_state_chk CHECK (state IN ('queued', 'running', 'success', 'failed'))
);

CREATE INDEX import_jobs_kind_state_idx ON app.import_jobs (kind, state);
CREATE INDEX import_jobs_started_idx ON app.import_jobs (started_at DESC) WHERE started_at IS NOT NULL;
```

### 6.3 Email outbox / deliverability

```sql
CREATE TABLE app.email_queue (
  email_id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                uuid REFERENCES app.users(user_id) ON DELETE SET NULL,
  to_email               varchar(320) NOT NULL,
  template               varchar(64) NOT NULL,
  subject                varchar(255) NOT NULL,
  payload                jsonb NOT NULL DEFAULT '{}'::jsonb,
  status                 varchar(16) NOT NULL DEFAULT 'pending',
  resend_id              varchar(128),
  last_provider_event_id varchar(128),
  last_provider_event_at timestamptz,
  bounce_type            varchar(16),
  attempts               integer NOT NULL DEFAULT 0,
  last_error             text,
  scheduled_at           timestamptz NOT NULL DEFAULT now(),
  sent_at                timestamptz,
  delivered_at           timestamptz,
  bounced_at             timestamptz,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_email_queue_status CHECK (
    status IN (
      'pending', 'sent', 'delivered', 'delivery_delayed',
      'bounced', 'complained', 'suppressed', 'failed'
    )
  ),
  CONSTRAINT ck_email_queue_bounce_type CHECK (
    bounce_type IS NULL OR bounce_type IN ('hard', 'soft')
  )
);

CREATE INDEX ix_email_queue_pending ON app.email_queue (scheduled_at)
  WHERE status = 'pending';
CREATE INDEX ix_email_queue_to_email ON app.email_queue (to_email);
CREATE INDEX ix_email_queue_provider_event ON app.email_queue (last_provider_event_id);

CREATE TABLE app.email_suppressions (
  suppression_id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email_hash          varchar(64) NOT NULL UNIQUE,
  reason              varchar(32) NOT NULL,
  source              varchar(32) NOT NULL DEFAULT 'resend',
  provider_event_id   varchar(128),
  first_seen_at       timestamptz NOT NULL DEFAULT now(),
  last_seen_at        timestamptz NOT NULL DEFAULT now(),
  released_at         timestamptz,
  released_by_user_id uuid REFERENCES app.admin_accounts(admin_id) ON DELETE RESTRICT,
  release_reason      text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_email_suppressions_reason CHECK (
    reason IN ('hard_bounce', 'complaint', 'provider_suppressed', 'manual')
  ),
  CONSTRAINT ck_email_suppressions_source CHECK (source IN ('resend', 'admin'))
);

CREATE INDEX ix_email_suppressions_active_hash ON app.email_suppressions (email_hash)
  WHERE released_at IS NULL;

CREATE TABLE app.resend_webhook_events (
  event_id         varchar(128) PRIMARY KEY,
  svix_id          varchar(128) UNIQUE,
  event_type       varchar(64) NOT NULL,
  entity_ref       uuid,
  resend_email_id  varchar(128),
  event_created_at timestamptz,
  payload_summary  jsonb NOT NULL DEFAULT '{}'::jsonb,
  processed_at     timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX ix_resend_webhook_events_processed
  ON app.resend_webhook_events (processed_at);
CREATE INDEX ix_resend_webhook_events_entity
  ON app.resend_webhook_events (entity_ref, processed_at);
```

`email_suppressions.email_hash`는 normalized email SHA-256이며 원문 이메일을 저장하지 않는다.
worker는 `users.email_status`, active suppression, `marketing` consent를 발송 전 확인한다.
Resend webhook은 `resend_webhook_events`로 중복을 제거하고 terminal suppression event가
`delivered`보다 우선한다.

### 6.4 `app.api_call_log` — 퇴역(0112)

`20261212_0112`에서 지웠다. 외부 호출 기록은 `ops_console.ops_call_log`(kor-travel-common 공용 운영 콘솔 DDL 생성기,
`ops_console` 스키마 — `--schema=app` 백업 범위 밖의 관측 데이터)다. Resend 발송도 `target='resend'`로 거기 남는다.

### 6.4.1 `ops_console.ops_action` — 운영자 확정 열(0116)

`20261218_0116`은 common py 1.7.0 `store_patch_sql`을 동결해 `ops_console.ops_action`에 운영자 확정 열
(`resolution_actor`·`resolution_reason`, `resolved_by`에 `operator` 허용), 모양 제약 `ops_action_operator_resolution`,
대상 이력 색인 `ops_action_target_idx`를 더하고 감사 보호 함수를 바꾼다. runtime 역할은 새 두 열의 UPDATE만 더 받는다.
common `ActionStore`가 이 열을 읽고, PinVi `POST {ops}/actions/{id}/resolve`·대상별 이력 경로가 쓴다.

### 6.4.2 `app.telegram_system_notification_outbox` — 이관 원천(0117)

`20261218_0117`부터 시스템 Telegram 알림은 `ops_console.ops_outbox`(kor-travel-common `outbox_upgrade_sql`, channel
`telegram`, 수신자 `user:<id>`·`admin`)에 적재·전송한다. 0117이 옛 대기 행을 옮기고 `skipped`(경로 없는 행은 `failed`)로
닫았고, 배포 중 옛 코드가 넣은 행은 API worker가 같은 규칙으로 옮긴다. 옛 표는 cleanup migration 전까지 남는다.
`ops_console`은 `--schema=app` 백업 범위 밖이라 복원 때 아직 보내지 않은 알림은 되살아나지 않는다. runtime 역할은
SELECT·INSERT·상태 열 UPDATE와 기간 고정 보존 함수 `purge_outbox_expired`(본문 30일·행 90일) EXECUTE만 받는다.

### 6.5 `app.kasi_special_days`

```sql
CREATE TABLE app.kasi_special_days (
  special_day_id uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  dataset        text NOT NULL,
  sol_date       date NOT NULL,
  name           text NOT NULL,
  sequence       text,
  is_holiday     boolean,
  raw_payload    jsonb NOT NULL DEFAULT '{}'::jsonb,
  fetched_at     timestamptz NOT NULL DEFAULT now(),
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT kasi_special_days_dataset_chk CHECK (
    dataset IN ('holidays', 'national_holidays', 'anniversaries', 'solar_terms_24', 'sundry_days')
  )
);

CREATE UNIQUE INDEX kasi_special_days_source_uk
  ON app.kasi_special_days (dataset, sol_date, (coalesce(sequence, '')), name);
CREATE INDEX kasi_special_days_date_idx ON app.kasi_special_days (sol_date);

CREATE TRIGGER kasi_special_days_touch_updated_at
BEFORE UPDATE ON app.kasi_special_days
FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
```

Dagster가 하루 1회 실행일 기준 과거 6개월부터 미래 18개월까지 upsert한다. 별도
삭제는 없다.

## 7. 권한 / 보안

### 7.1 `app.security_incidents`

```sql
CREATE TABLE app.security_incidents (
  incident_id            uuid PRIMARY KEY DEFAULT x_extension.gen_random_uuid(),
  incident_type          varchar(64) NOT NULL,
  severity               varchar(16) NOT NULL,
  status                 varchar(32) NOT NULL DEFAULT 'detected',
  source                 varchar(64),
  summary                varchar(240) NOT NULL,
  details                jsonb NOT NULL DEFAULT '{}'::jsonb,
  affected_user_count    int NOT NULL DEFAULT 0,
  notification_required  boolean NOT NULL DEFAULT false,
  assigned_cpo_user_id   uuid REFERENCES app.admin_accounts(admin_id) ON DELETE RESTRICT,
  request_id             uuid,
  detected_at            timestamptz NOT NULL DEFAULT now(),
  cpo_review_due_at      timestamptz NOT NULL DEFAULT now() + interval '30 minutes',
  external_report_due_at timestamptz NOT NULL DEFAULT now() + interval '72 hours',
  cpo_notified_at        timestamptz,
  acknowledged_at        timestamptz,
  notification_decision_at timestamptz,
  resolved_at            timestamptz,
  notified_at            timestamptz,
  kisa_reported_at       timestamptz,
  notification_payload_hash varchar(64),
  external_report_receipt_ref varchar(160),
  evidence_attachment_id uuid,
  created_at             timestamptz NOT NULL DEFAULT now(),
  updated_at             timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_security_incidents_severity_allowed CHECK (
    severity IN ('low', 'medium', 'high', 'critical')
  ),
  CONSTRAINT ck_security_incidents_status_allowed CHECK (
    status IN ('detected', 'triage', 'notification_decision', 'reported', 'closed')
  )
);

CREATE INDEX ix_security_incidents_status_detected_at
  ON app.security_incidents (status, detected_at);
CREATE INDEX ix_security_incidents_severity_detected_at
  ON app.security_incidents (severity, detected_at);
CREATE INDEX ix_security_incidents_external_report_due_at
  ON app.security_incidents (external_report_due_at)
  WHERE status <> 'closed';

CREATE TRIGGER trg_security_incidents_touch_updated_at
BEFORE UPDATE ON app.security_incidents
FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
```

PIPA 침해 가능성 감지와 CPO workflow 상태를 저장한다. `/admin/incidents`는 incident
생성, CPO 30분 review, 정보주체 통지 payload hash, 개인정보보호위원회/KISA 72시간 신고
접수번호, 종결 증거를 이 테이블과 `admin_audit_log`에 남긴다. 이상 IP/admin bulk export/
audit chain 깨짐 같은 자동 트리거는 후속 security review/abuse surface에서 확장한다.

### 7.2 `app.dsr_requests`

```sql
CREATE TABLE app.dsr_requests (
  request_id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                 uuid REFERENCES app.users(user_id) ON DELETE SET NULL,
  request_type            varchar(16) NOT NULL,
  status                  varchar(32) NOT NULL DEFAULT 'received',
  request_summary         varchar(500) NOT NULL,
  request_details         jsonb NOT NULL DEFAULT '{}'::jsonb,
  identity_proof_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  requester_email_hash    varchar(64) NOT NULL,
  requester_email_masked  varchar(320) NOT NULL,
  assigned_cpo_user_id    uuid REFERENCES app.admin_accounts(admin_id) ON DELETE RESTRICT,
  result_notice_email_id  uuid REFERENCES app.email_queue(email_id) ON DELETE SET NULL,
  evidence_attachment_id  uuid,
  received_at             timestamptz NOT NULL DEFAULT now(),
  due_at                  timestamptz NOT NULL DEFAULT now() + interval '10 days',
  identity_verified_at    timestamptz,
  processing_started_at   timestamptz,
  completed_at            timestamptz,
  rejected_at             timestamptz,
  withdrawn_at            timestamptz,
  rejection_reason        text,
  result_summary          text,
  result_notice_hash      varchar(64),
  export_manifest         jsonb NOT NULL DEFAULT '{}'::jsonb,
  partial_response        boolean NOT NULL DEFAULT false,
  created_at              timestamptz NOT NULL DEFAULT now(),
  updated_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_dsr_requests_request_type_allowed CHECK (
    request_type IN ('access', 'correction', 'delete', 'suspend')
  ),
  CONSTRAINT ck_dsr_requests_status_allowed CHECK (
    status IN ('received', 'identity_check', 'processing', 'completed', 'rejected', 'withdrawn')
  )
);

CREATE INDEX ix_dsr_requests_user_created
  ON app.dsr_requests (user_id, created_at DESC);
CREATE INDEX ix_dsr_requests_status_due
  ON app.dsr_requests (status, due_at);
CREATE INDEX ix_dsr_requests_type_status
  ON app.dsr_requests (request_type, status);
CREATE INDEX ix_dsr_requests_assigned_cpo
  ON app.dsr_requests (assigned_cpo_user_id)
  WHERE assigned_cpo_user_id IS NOT NULL;
CREATE INDEX ix_dsr_requests_open_due
  ON app.dsr_requests (due_at)
  WHERE status IN ('received', 'identity_check', 'processing');

CREATE TRIGGER trg_dsr_requests_touch_updated_at
BEFORE UPDATE ON app.dsr_requests
FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();
```

`/users/me/dsr-requests`는 사용자 self-service 접수/조회/철회를 제공하고, `/admin/dsr`는
CPO 본인 확인, 처리 시작, 완료/거절 통지를 제공한다. 완료/거절 시
`email_queue.template='dsr_result_notice'` row를 만들고 `result_notice_hash`와
`result_notice_email_id`로 결과 통지 증적을 연결한다.

### 7.3 `app.content_reports` / `app.content_moderation_actions`

```sql
CREATE TABLE app.content_reports (
  report_id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_type          varchar(32) NOT NULL,
  target_id            uuid NOT NULL,
  target_trip_id       uuid REFERENCES app.trips(trip_id) ON DELETE SET NULL,
  target_owner_user_id uuid REFERENCES app.users(user_id) ON DELETE SET NULL,
  reporter_user_id     uuid REFERENCES app.users(user_id) ON DELETE SET NULL,
  reason_code          varchar(32) NOT NULL,
  reason_text          text NOT NULL,
  status               varchar(32) NOT NULL DEFAULT 'received',
  target_snapshot      jsonb NOT NULL DEFAULT '{}'::jsonb,
  evidence             jsonb NOT NULL DEFAULT '{}'::jsonb,
  reviewer_user_id     uuid REFERENCES app.admin_accounts(admin_id) ON DELETE RESTRICT,
  resolution_summary   text,
  appeal_summary       text,
  reviewed_at          timestamptz,
  actioned_at          timestamptz,
  appealed_at          timestamptz,
  restored_at          timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_content_reports_target_type_allowed CHECK (
    target_type IN ('trip', 'comment', 'attachment', 'share_link')
  ),
  CONSTRAINT ck_content_reports_reason_code_allowed CHECK (
    reason_code IN ('spam', 'harassment', 'privacy', 'illegal', 'safety', 'other')
  ),
  CONSTRAINT ck_content_reports_status_allowed CHECK (
    status IN ('received', 'reviewing', 'hidden', 'taken_down', 'rejected', 'appealed', 'restored')
  )
);

CREATE INDEX ix_content_reports_status_created
  ON app.content_reports (status, created_at DESC);
CREATE INDEX ix_content_reports_target
  ON app.content_reports (target_type, target_id);
CREATE INDEX ix_content_reports_reporter_created
  ON app.content_reports (reporter_user_id, created_at DESC)
  WHERE reporter_user_id IS NOT NULL;
CREATE INDEX ix_content_reports_owner_created
  ON app.content_reports (target_owner_user_id, created_at DESC)
  WHERE target_owner_user_id IS NOT NULL;
CREATE INDEX ix_content_reports_trip_created
  ON app.content_reports (target_trip_id, created_at DESC)
  WHERE target_trip_id IS NOT NULL;
CREATE INDEX ix_content_reports_open
  ON app.content_reports (created_at)
  WHERE status IN ('received', 'reviewing', 'appealed');

CREATE TRIGGER trg_content_reports_touch_updated_at
BEFORE UPDATE ON app.content_reports
FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TABLE app.content_moderation_actions (
  action_id     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id     uuid NOT NULL REFERENCES app.content_reports(report_id) ON DELETE CASCADE,
  actor_user_id uuid REFERENCES app.users(user_id) ON DELETE SET NULL,
  actor_admin_id uuid REFERENCES app.admin_accounts(admin_id) ON DELETE RESTRICT, -- 둘을 함께 채우지 않는다
  action        varchar(32) NOT NULL,
  action_reason text NOT NULL,
  before_state  jsonb NOT NULL DEFAULT '{}'::jsonb,
  after_state   jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_content_moderation_actions_action_allowed CHECK (
    action IN ('review', 'hide', 'takedown', 'restore', 'reject', 'appeal')
  )
);

CREATE INDEX ix_content_moderation_actions_report_created
  ON app.content_moderation_actions (report_id, created_at DESC);
CREATE INDEX ix_content_moderation_actions_actor_created
  ON app.content_moderation_actions (actor_user_id, created_at DESC)
  WHERE actor_user_id IS NOT NULL;
```

콘텐츠 신고 접수와 moderation 조치 이력을 저장한다. `/users/me/content-reports`는 신고 접수와
사용자 appeal을 만들고, `/admin/moderation`은 숨김/게시중단/복구/기각을 수행한다.
실제 대상 row는 기존 soft state를 재사용한다: `trips.visibility/status/deleted_at`,
`trip_comments.deleted_at`, `curated_plan_attachments.deleted_at`, `trip_share_links.revoked_at`.

### 7.4 `app.retention_runs` / `app.location_access_log_archive`

> 0111(ADR-083): `trigger varchar(16) NOT NULL DEFAULT 'admin'`(`admin`|`schedule`), `schedule_date date`,
> `approved_by_user_id uuid`(FK users RESTRICT)·`approved_at` + `ck_retention_runs_approval`(approved는 예약 dry-run 행만),
> `actor_user_id` nullable + `ck_retention_runs_trigger_actor`(admin ⇔ actor 있음·날짜 없음, schedule ⇔ actor 없음·날짜
> 있음), `approval_revoked_at`·`approval_revoked_reason`·`approval_revoked_by_user_id`(status `revoked` 추가),
> `uq_retention_runs_schedule_date`(`(schedule_date, scope)` 부분 unique `WHERE trigger = 'schedule'`). 새 표
> `app.location_access_log_purge_anchor`(`log_id` PK, `content_hash`, `retention_run_id`, `purged_at`, UPDATE·DELETE·TRUNCATE 금지
> 트리거).
> `app.audit_log_append_only()`는 아카이브 DELETE를 `app.retention_location_archive_purge_allowed = on`이고 그 행이 6개월
> 지났을 때만 허용한다. 0111 downgrade는 예약 파기·앵커가 생긴 뒤 거부된다(forward-fix만).

```sql
CREATE TABLE app.retention_runs (
  run_id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mode                varchar(16) NOT NULL,
  scope               varchar(32) NOT NULL DEFAULT 'all',
  status              varchar(32) NOT NULL,
  candidate_snapshot  jsonb NOT NULL DEFAULT '{}'::jsonb,
  result              jsonb NOT NULL DEFAULT '{}'::jsonb,
  kill_switch_enabled boolean NOT NULL DEFAULT false,
  confirm_phrase      text,
  access_reason       text NOT NULL,
  actor_user_id       uuid NOT NULL REFERENCES app.users(user_id) ON DELETE RESTRICT,
  error_message       text,
  started_at          timestamptz,
  completed_at        timestamptz,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_retention_runs_mode CHECK (mode IN ('dry_run', 'execute')),
  CONSTRAINT ck_retention_runs_scope CHECK (scope IN ('all', 'pii', 'location')),
  CONSTRAINT ck_retention_runs_status CHECK (
    status IN ('dry_run', 'approved', 'executing', 'completed', 'failed', 'rolled_back')
  )
);

CREATE TABLE app.location_access_log_archive (
  log_id            bigint PRIMARY KEY,
  user_id           uuid NOT NULL REFERENCES app.users(user_id) ON DELETE RESTRICT,
  occurred_at       timestamptz NOT NULL,
  endpoint          text NOT NULL,
  purpose           varchar(64) NOT NULL,
  coord_source      text,             -- 'device' | 'map_pick' | NULL, 원본과 동일 (ADR-063)
  lat               numeric(9,6),
  lng               numeric(9,6),
  request_id        uuid NOT NULL,
  ip_hash           varchar(64) NOT NULL,
  prev_hash         varchar(64) NOT NULL,
  content_hash      varchar(64) NOT NULL,
  retention_run_id  uuid NOT NULL REFERENCES app.retention_runs(run_id) ON DELETE RESTRICT,
  archived_at       timestamptz NOT NULL DEFAULT now()
);
```

아카이브는 원본의 **무손실 사본**이어야 한다. 아카이브 직후 원본이 삭제되므로 이것이 유일한
사본이 되고, `content_hash`가 원본의 모든 필드를 커밋하고 있어 하나라도 빠지면 그 행은 영구히
재검증 불가가 된다. 원본에 컬럼을 추가하면 **여기와 `_ARCHIVE_LOCATION_SQL`의 나열도 함께**
늘려야 하며, 두 테이블의 컬럼 일치는 `tests/integration/test_retention_archive_fidelity.py`가
강제한다(T-332).

파괴 SQL·`completed` UPDATE·admin audit 적재는 **한 트랜잭션**이다. 영수증 행만 그 앞에서 따로
커밋되므로, `executing`/`failed`는 곧 **아무것도 지워지지 않았다**를 뜻한다(T-338/T-339).

`/admin/retention`은 dry-run/execute batch evidence를 `retention_runs`에 남긴다.
위치 로그 execute는 6개월 초과 `location_access_log` row를 archive table에 복사한 뒤 active
table에서 삭제한다. `app.audit_log_append_only()`는
`current_setting('app.retention_location_delete_allowed', true) = 'on'`인 retention transaction의
`location_access_log` DELETE만 허용하고, `admin_audit_log` update/delete 차단은 유지한다.

### 7.5 운영 권한

- DB 사용자 `pinvi`는 `app`, `ops`, `feature`, `provider_sync` schema에 모두
  CRUD. 단 `feature`, `provider_sync`의 DDL은 `kor-travel-map` Alembic으로만 실행.
- 운영에서는 별도 read-only 사용자 `pinvi_ro`를 두어 BI/모니터링에 사용.
- 패스워드/토큰 hash 컬럼은 절대 평문 저장 금지 (argon2/bcrypt).
- `app.admin_audit_log`는 append-only — DELETE 막는 trigger 또는 권한 분리.

### 7.6 `app.rate_limit_buckets`

HTTP 공통 rate-limit의 운영/staging shared counter다(ADR-038). 원문 IP/email/token은
저장하지 않고 정책명+식별자를 HMAC-SHA256한 bucket hash만 저장한다.

```sql
CREATE TABLE app.rate_limit_buckets (
  bucket_hash  varchar(64) NOT NULL,
  window_start timestamptz NOT NULL,
  limit_name   varchar(80) NOT NULL,
  count        integer NOT NULL DEFAULT 0,
  expires_at   timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_rate_limit_buckets PRIMARY KEY (bucket_hash, window_start),
  CONSTRAINT ck_rate_limit_buckets_count_nonnegative CHECK (count >= 0)
);

CREATE INDEX ix_rate_limit_buckets_expires_at
  ON app.rate_limit_buckets (expires_at);
CREATE INDEX ix_rate_limit_buckets_limit_updated
  ON app.rate_limit_buckets (limit_name, updated_at);
```

`RateLimitMiddleware`가 요청마다 atomic upsert로 `count`를 증가시키고, 만료 bucket은
opportunistic cleanup으로 제거한다. 로컬 개발/테스트/smoke는 기본 memory backend를
사용해 이 테이블에 쓰지 않는다.

### 7.7 `app.rate_limit_overrides`

Admin `/admin/abuse`의 TTL block/allow override다. override도 원문 IP/email/share token을
저장하지 않고, 같은 HMAC bucket hash와 표시용 fingerprint만 저장한다.

```sql
CREATE TABLE app.rate_limit_overrides (
  override_id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  limit_name           varchar(80) NOT NULL,
  bucket_hash          varchar(64) NOT NULL,
  identity_kind        varchar(32) NOT NULL,
  identity_fingerprint varchar(64) NOT NULL,
  identity_label       varchar(160) NOT NULL,
  action               varchar(16) NOT NULL,
  reason               text NOT NULL,
  created_by_user_id   uuid NOT NULL REFERENCES app.users(user_id) ON DELETE RESTRICT,
  expires_at           timestamptz NOT NULL,
  revoked_at           timestamptz,
  revoked_by_user_id   uuid REFERENCES app.users(user_id) ON DELETE SET NULL,
  revoked_reason       text,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_rate_limit_overrides_identity_kind_allowed
    CHECK (identity_kind IN ('ip', 'ip_email', 'user', 'shared_token')),
  CONSTRAINT ck_rate_limit_overrides_action_allowed
    CHECK (action IN ('blocked', 'allowed'))
);

CREATE INDEX ix_rate_limit_overrides_bucket_active
  ON app.rate_limit_overrides (bucket_hash, limit_name, expires_at);
CREATE INDEX ix_rate_limit_overrides_created_at
  ON app.rate_limit_overrides (created_at);
CREATE INDEX ix_rate_limit_overrides_expires_at
  ON app.rate_limit_overrides (expires_at);
```

`blocked` active row는 Postgres backend에서 `429 RATE_LIMIT_BLOCKED`를 반환하고,
`allowed` active row는 TTL 동안 해당 bucket의 counter hit를 우회한다. `revoked_at`이 있거나
`expires_at <= now()`이면 적용하지 않는다.

## 8. 데이터 보존 / GDPR / 탈퇴

- `app.users.status IN ('pending_delete', 'deleted')`이고 `deleted_at`이 retention cutoff를 지났을 때
  PII 마스킹 잡 schedule (Dagster):
  - `email` → `deleted+<user_id>@deleted.pinvi.local`
  - `nickname` → `null`
  - `avatar_url` → `null`
  - 관련 세션 / verification token 일괄 `revoked_at = now()`.
- `app.attachments`는 RustFS 객체와 함께 hard-delete (사용자 명시 요청 시).
- 로그(`admin_audit_logs`)는 90일 보관 후 cold storage 이전 (보존 정책은 설계 문서·runbook에 쓴다 — 축이 바뀔 때만 ADR).

## 9. 마이그레이션 운영

- 두 Alembic이 같은 DB를 친다 — 실행 순서:
  1. `kor-travel-map alembic upgrade head` (feature/provider_sync)
  2. PinVi deploy/runtime은 `pinvi-admin-bootstrap` one-shot (app/ops migration +
     초기 admin 보장). 개발/CI schema smoke에서는 `pinvi alembic upgrade head`를 직접 실행할 수 있다.
- 충돌 가능 항목: schema 이름 / 확장 설치 / 함수 정의.
- 가능한 한 본 schema에서 `feature` schema 객체를 참조하지 않는다 (FK 없음).
- backfill은 별도 Dagster job으로 분리 — DDL migration에 데이터 변환 섞지 않음.

## 10. v1 → v2 마이그레이션 매핑

v1의 `apps/api/alembic/versions/`에서 v2로 그대로 가져올 항목:

| v1 migration                               | v2 ADR                    | 비고                                                         |
| ------------------------------------------ | ------------------------- | ------------------------------------------------------------ |
| 0001 initial_core (user/session/trip 기본) | T-105 (대기)              | 컬럼 정렬은 본 §2~§3 골격 사용                               |
| 0023 widen mid-term weather summary        | (`kor-travel-map`에 이관) | feature schema 소유                                          |
| 0024 library spec v3 schema                | (`kor-travel-map`에 이관) | feature schema                                               |
| 0025 provider_source_weather_state         | (`kor-travel-map`에 이관) | provider_sync                                                |
| 0026 outdoor_feature_profiles              | (`kor-travel-map`에 이관) | feature schema                                               |
| 0027 notice_plans                          | T-102 (대기)              | system notice는 본 §5 골격 사용                              |
| 0028 plan_poi_attachments                  | T-137 완료                | 추천 여행 첨부는 본 §3.7의 `curated_plan_attachments`로 개명 |

자세한 매핑은 v2 코드 작성 단계에서 이 문서와 설계 문서에 쓴다(데이터 모델의 축이 바뀔 때만 ADR).


## 첨부 수명·휴지통 정리 (#667, 0103)

- trips.purge_started_at은 30일이 지난 휴지통 정리의 비가역 시작 표식이다. 일반/신고 복원은 이 표식과 보존 기한을 검사한다.
- curated_plan_attachments.purged_at은 보존 참조의 과금 종료 표식이다. 공유 참조가 남으면 객체는 보존하고 삭제 대상 참조만 정리한다. 마지막 참조는 물리 삭제 확인 뒤에만 과금을 해제한다.
- attachment_upload_intents는 첨부 purpose의 URL 발급·예약 크기·만료·실제 PUT 완료 크기·등록/정리를 기록한다. 미등록 예약도 사용자 총량에 포함하며 등록과 과금 전환은 원자적이다.
- attachment_gc_objects의 (bucket,storage_key) 기본키는 영구 tombstone이다. lease token·기한·시도 횟수·비밀 없는 provider 오류 코드를 보존한다. 새 참조와 실제 proxy PUT은 같은 객체별 advisory 잠금을 사용한다.
- 보존 첨부의 사용자/여행/POI 합산에는 purged_at IS NULL 부분 인덱스를 제공한다. 0103은 app schema만 변경하며 M05 boundary의 과거 revision OR 리터럴을 보존하고 새 head를 추가한다.

### 0103 수명 상태의 세부 의미 (ADR-078)

- curated_plan_attachments.moderation_hold: hide/takedown 뒤 신고 복원용 보존. 이력이 없는 최초 reject와 실제 hide 뒤 appeal/review/reject를 구분하며, 같은 시각의 조치는 보수적으로 보존한다.
- attachment_upload_intents.write_token/write_started_at: 네트워크 PUT 전에 커밋하는 일회성 시작 표식. uploaded_bytes는 실제 성공 완료 확인이며 등록의 필수 조건이다. 미등록·만료 예약은 정리까지 과금한다. 시작했으나 완료가 불확실하면 시작 후30분까지 보호한다.
- attachment_gc_objects.last_verified_at: 물리 삭제 또는 후속 재확인 시각. 삭제된 영구 표식도 한 시간 뒤부터 제한된 재삭제 대상으로 삼아 늦게 남은 옛 PUT를 정리한다.
- attachment_gc_objects.last_verification_attempt_at: 실패를 포함한 마지막 재검증 시작 시각. 누적 삭제 시도 횟수와 무관하게 오래 기다린 항목부터 처리해 대상 순환을 보장한다.
- lease_token 일치 조건으로만 결과를 반영하여 옛 worker가 새 실행의 성공 상태를 덮어쓰지 못한다. 오류는 안전한 code:operation만 기록한다.
- purged_at 부분 covering index는 업로더/여행/POI 총량 조회를 지원한다. 신규 두 테이블의 SELECT/INSERT/UPDATE/DELETE는 M05 runtime ACL repair 대상이며 runtime에 DDL이나 alembic_version 쓰기 권한을 추가하지 않는다.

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

## KASI 해·달 출몰 표 은퇴 (0109)

trip_day_rise_sets·trip_poi_rise_sets를 삭제한다. 일출·일몰·월출·월몰은 API가 응답 때 `astral`로 계산하고
(`apps/api/app/services/sun_times.py` — 일자 = 그 일자 장소 centroid, 장소 = 그 좌표, KST 민간일, 분 반올림)
저장하지 않는다. 두 표를 채우던 Dagster job(`pinvi_trip_day_rise_sets` 20분 주기, `kasi_poi_rise_set_job`)도
은퇴했다. POI 표는 채우는 job이 없어 운영에서 전부 `pending_fetch`였다(2026-11-16 8,966행). 운영 KASI 성공 행
표본 25건과 astral 값은 해·달 모두 ±1분이었다. downgrade는 0100 baseline 구조로 빈 표를 다시 만든다.

## Telegram 시스템 알림 수신 설정 (0123)

`app.telegram_notification_preferences`의 `trip_created_enabled`와 `companion_invited_enabled`는 각각 여행 생성과 동행 초대 알림을 제어한다. 두 열은 `boolean NOT NULL DEFAULT true`이며 발송에는 사용자가 지정한 검증된 활성 기본 대상이 필요하다. 설정 행이 없을 때도 같은 규칙을 적용한다. 대상 등록·활성화와 일정·특보 수신 동의는 변경하지 않는다.

`ops_console.ops_outbox`의 `block_legacy_telegram_lease` 트리거는 0123 발송 정책 표시가 없는 워커의 사용자 알림 예약·갱신을 차단한다. 표시는 워커 트랜잭션에만 적용한다. [운영 복귀](runbooks/deploy.md#3-rollback) 시 DB는 유지한다. 시험용 downgrade에서는 0123 감사 기록이 있으면 이전 CHECK를 `NOT VALID`로 복원해 기존 이력을 보존하고 새 행에 이전 계약을 적용한다.

## 내 차 (0126)

새 표 네 개만 더한다. 모두 `app` schema이고 사용자 행이 지워지면 함께 지워진다. 규칙은
[내 차 연동](integrations/my-car.md)에 있다.

- car_link_states: 진행 중인 연결 시도. PK = user_id라 사용자마다 하나다. state_hash(UNIQUE), handoff_hash,
  code_ciphertext, return_to(`web`|`app`), expires_at. 한 번 쓰면 지우고, 끝난 것은 보존 작업이 지운다.
- car_connections: PK = user_id. connection_id(연결할 때마다 새 값), access_ciphertext, refresh_ciphertext,
  access_expires_at, status(`active`|`expired`), problem(`unavailable`|`refused`|`consent`), connected_at, read_started_at, read_at, reading(읽는 중).
- car_vehicles: PK = vehicle_id, FK car_connections ON DELETE CASCADE. car_id_hash((user_id, car_id_hash)
  UNIQUE), name, kind, position, is_primary(사용자마다 하나, 부분 UNIQUE), fuel_type(사용자가 고름).
- car_readings: PK = vehicle_id, FK car_vehicles ON DELETE CASCADE. 차마다 마지막 값 한 벌 — 거리·누적 거리·배터리·충전과
  각 값의 기준 시각, warnings(jsonb, 경고등 이름 → true|false|null과 `incomplete`), unread(jsonb, 마지막 읽기에서 답을 받지
  못한 항목의 이름).
