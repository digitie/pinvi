-- psql -X -d postgres -f infra/postgres/map-auth/provision.sql
-- 두 DB 소유자는 설치 계정이다. 런타임 역할에는 소유권을 주지 않는다.
\set ON_ERROR_STOP on
\ir roles.sql
SELECT format('CREATE DATABASE %I TEMPLATE template0', db)
FROM (VALUES ('fuel_ev_auth'), ('forest_auth')) AS names(db)
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = db)
\gexec
\connect fuel_ev_auth
\ir schema.sql
\connect forest_auth
\ir schema.sql
