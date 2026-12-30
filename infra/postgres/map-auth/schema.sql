BEGIN;
SET LOCAL search_path = pg_catalog;
DO $$
DECLARE
    db text := current_database();
BEGIN
    IF db NOT IN ('fuel_ev_auth', 'forest_auth')
       OR NOT EXISTS (SELECT FROM pg_database WHERE datname = db AND datdba = current_user::regrole)
       OR EXISTS (SELECT FROM pg_namespace WHERE nspname NOT IN ('public','information_schema','map_auth') AND nspname !~ '^pg_')
       OR EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace)
       OR (to_regnamespace('map_auth') IS NOT NULL AND to_regclass('map_auth.store') IS NULL) THEN
        RAISE EXCEPTION 'dedicated map auth database required';
    END IF;
    EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC, fuel_ev_auth, forest_auth', db);
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', db, db);
    -- 이 로그인 역할의 SQL 바인드 값은 느린 쿼리와 오류 로그에도 싣지 않는다.
    EXECUTE format('ALTER ROLE %I IN DATABASE %I SET log_parameter_max_length = 0', db, db);
    EXECUTE format('ALTER ROLE %I IN DATABASE %I SET log_parameter_max_length_on_error = 0', db, db);
END $$;

REVOKE ALL ON SCHEMA public FROM PUBLIC, fuel_ev_auth, forest_auth;
CREATE SCHEMA IF NOT EXISTS map_auth;
REVOKE ALL ON SCHEMA map_auth FROM PUBLIC, fuel_ev_auth, forest_auth;

-- 관리 계정만 저장소 표식을 쓴다. 다른 DB를 복사하거나 이름만 바꾸면 거부한다.
CREATE TABLE IF NOT EXISTS map_auth.store (
    version integer PRIMARY KEY CHECK (version = 1),
    name text NOT NULL CHECK (name IN ('fuel_ev_auth','forest_auth'))
);
INSERT INTO map_auth.store VALUES (1, current_database()) ON CONFLICT DO NOTHING;
DO $$
BEGIN
    IF NOT EXISTS (SELECT FROM map_auth.store WHERE version = 1 AND name = current_database()) THEN
        RAISE EXCEPTION 'wrong map auth store';
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS map_auth.users (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    google_sub varchar(255) COLLATE "C" NOT NULL UNIQUE CHECK (google_sub ~ '^[!-~]+$'),
    verified_email varchar(254) NOT NULL CHECK (verified_email <> ''),
    created_at timestamptz NOT NULL DEFAULT now(),
    last_login_at timestamptz
);
CREATE TABLE IF NOT EXISTS map_auth.grants (
    digest varchar(64) PRIMARY KEY CHECK (digest ~ '^[a-f0-9]{64}$'),
    client varchar(12) NOT NULL CHECK (
        (current_database() = 'fuel_ev_auth' AND client IN ('fuel','ev','fuel-android'))
        OR (current_database() = 'forest_auth' AND client = 'forest')
    ),
    kind varchar(8) NOT NULL CHECK (kind IN ('state','code','session')),
    challenge varchar(43),
    remember boolean NOT NULL,
    expires_at timestamptz NOT NULL,
    user_id uuid REFERENCES map_auth.users(id) ON DELETE CASCADE,
    CHECK ((kind = 'state') = (user_id IS NULL)),
    CHECK ((kind = 'session') = (challenge IS NULL))
);
CREATE INDEX IF NOT EXISTS grants_expires_at_idx ON map_auth.grants (expires_at);
CREATE INDEX IF NOT EXISTS grants_user_idx ON map_auth.grants (user_id) WHERE user_id IS NOT NULL;
-- 공용 PostgresRateLimitBackend와 같은 고정 구간 형식이다.
CREATE TABLE IF NOT EXISTS map_auth.rate_limit_buckets (
    bucket_hash text NOT NULL,
    window_start timestamptz NOT NULL,
    limit_name text NOT NULL,
    count integer NOT NULL CHECK (count > 0),
    expires_at timestamptz NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (bucket_hash, window_start)
);
CREATE INDEX IF NOT EXISTS rate_limit_expires_idx ON map_auth.rate_limit_buckets (expires_at);
REVOKE ALL ON ALL TABLES IN SCHEMA map_auth FROM PUBLIC, fuel_ev_auth, forest_auth;
DO $$
DECLARE
    principal text := current_database();
BEGIN
    EXECUTE format('GRANT USAGE ON SCHEMA map_auth TO %I', principal);
    EXECUTE format('GRANT SELECT ON map_auth.store TO %I', principal);
    EXECUTE format('GRANT SELECT (id,google_sub), INSERT (google_sub,verified_email), UPDATE (verified_email,last_login_at) ON map_auth.users TO %I', principal);
    EXECUTE format('GRANT SELECT,INSERT,DELETE ON map_auth.grants TO %I', principal);
    EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON map_auth.rate_limit_buckets TO %I', principal);
END $$;
COMMIT;
