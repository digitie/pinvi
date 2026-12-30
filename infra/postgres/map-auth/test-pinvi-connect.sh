#!/usr/bin/env bash
# 운영 DSN·소켓을 받지 않고 일회용 PG18 내부에서만 시험한다.
set -euo pipefail
cd "$(dirname "$0")"
test "$WSL_DISTRO_NAME" = Ubuntu-26.04
for dir in . /var/lib/docker /var/lib/containerd; do
    test "$(findmnt -no FSTYPE -T "$dir")" = ext4
done
d=(docker --context default)
test "$(docker context inspect default --format '{{.Endpoints.docker.Host}}')" = unix:///var/run/docker.sock
test "$(docker --context default info --format '{{.Name}} {{.DockerRootDir}}')" = "$(uname -n) /var/lib/docker"
image=postgis/postgis:18-3.6-alpine
test "$(docker --context default image inspect --platform linux/amd64 "$image" --format '{{.Os}}/{{.Architecture}}')" = linux/amd64
cid=$("${d[@]}" run --rm -d --platform linux/amd64 --pull never --network none --cpus 1 --memory 512m \
    --log-driver none --mount "type=bind,src=$PWD,dst=/cases,readonly" \
    -e POSTGRES_USER=shared_admin -e POSTGRES_HOST_AUTH_METHOD=trust \
    "$image" postgres -c listen_addresses= -c fsync=off)
[[ "$cid" =~ ^[0-9a-f]{64}$ ]]
trap '"${d[@]}" rm -f "$cid" >/dev/null' EXIT
"${d[@]}" exec -i -u postgres "$cid" sh -seu <<'INNER'
cd /cases
export PGUSER=shared_admin PGDATABASE=postgres PGHOST=/var/run/postgresql
sql() { psql -XqAtw -v ON_ERROR_STOP=1 "$@"; }
i=0
until [ "$(head -1 "$PGDATA/postmaster.pid" 2>/dev/null)" = 1 ] && sql -c 'SELECT 1' >/dev/null 2>&1; do
    i=$((i+1)); [ "$i" -lt 60 ]; sleep 1
done
ok() { printf '%s\n' "PASS $1"; }
deny() {
    reason=$1; shift
    if result=$("$@" 2>&1); then echo "unexpected success: $reason"; exit 1; fi
    printf '%s\n' "$result" | grep -Fq "$reason" || { printf '%s\n' "$result"; exit 1; }
    ok "$reason"
}
check() { [ "$(sql -c "$2")" = t ] || { echo "FAIL $1"; exit 1; }; ok "$1"; }
connect() { sql -v pinvi_restore=approved_original_public -v pinvi_action="$1" -v pinvi_review="$review" -v pinvi_paths=owner_and_cluster_admin_only -f pinvi-connect.sql; }
snapshot() {
    output=$(sql -f pinvi-connect.sql 2>&1) || { echo "$output" >&2; exit 1; }
    review=$(printf '%s\n' "$output" | sed -n 's/.*pinvi_review=\([a-f0-9]*\)$/\1/p')
    [ "${#review}" = 64 ]
}
sql <<'SQL'
CREATE ROLE pinvi_application_runtime LOGIN;
CREATE ROLE pinvi_migration_owner NOLOGIN;
CREATE ROLE kt_ops_monitor NOLOGIN;
CREATE ROLE other_tenant LOGIN;
CREATE DATABASE pinvi OWNER pinvi_application_runtime;
CREATE DATABASE another OWNER other_tenant;
REVOKE CONNECT ON DATABASE postgres FROM PUBLIC;
\connect pinvi
SET ROLE pinvi_application_runtime;
CREATE SCHEMA app;
CREATE TABLE app.synthetic (id int PRIMARY KEY);
INSERT INTO app.synthetic VALUES (1);
SQL
deny 'wrong maintenance context' sql -U pinvi_application_runtime -d pinvi -f pinvi-connect.sql
check baseline "SELECT has_database_privilege('other_tenant','pinvi','CONNECT')"
deny 'review PinVi database CONNECT' sql -f provision.sql
check no_new_roles "SELECT NOT EXISTS (SELECT FROM pg_roles WHERE rolname IN ('fuel_ev_auth','forest_auth'))"
snapshot
deny 'review scheduled jobs' sql -v pinvi_action=apply -v pinvi_review="$review" -f pinvi-connect.sql
deny 'review changed' sql -v pinvi_action=apply -v pinvi_paths=owner_and_cluster_admin_only -f pinvi-connect.sql
deny 'wrong maintenance context' sql -d another -f pinvi-connect.sql
deny 'CONNECT verification failed' connect verify
sql -c 'ALTER DATABASE pinvi OWNER TO other_tenant'
deny 'query returned no rows' connect apply
sql -c 'ALTER DATABASE pinvi OWNER TO pinvi_application_runtime'
sql -c 'ALTER ROLE pinvi_migration_owner LOGIN'
deny 'unreviewed role' connect apply
sql -c 'ALTER ROLE pinvi_migration_owner NOLOGIN'
sql -c 'GRANT pinvi_application_runtime TO other_tenant'
deny 'unreviewed role' connect apply
sql -c 'REVOKE pinvi_application_runtime FROM other_tenant'
sql -c 'GRANT CONNECT ON DATABASE pinvi TO other_tenant'
deny 'unexpected ACL' connect apply
sql -c 'REVOKE CONNECT ON DATABASE pinvi FROM other_tenant'
sql -c 'ALTER ROLE other_tenant IN DATABASE pinvi SET statement_timeout=1000'
deny 'unreviewed role' connect apply
sql -c 'ALTER ROLE other_tenant IN DATABASE pinvi RESET ALL'
sql -d pinvi -c 'GRANT USAGE ON SCHEMA app TO other_tenant'
deny 'unreviewed role' connect apply
sql -d pinvi -c 'REVOKE USAGE ON SCHEMA app FROM other_tenant'
sql -c 'GRANT pinvi_migration_owner TO other_tenant'
sql -d pinvi -c 'GRANT USAGE ON SCHEMA app TO pinvi_migration_owner'
deny 'unreviewed role' connect apply
sql -d pinvi -c 'REVOKE USAGE ON SCHEMA app FROM pinvi_migration_owner'
sql -c 'REVOKE pinvi_migration_owner FROM other_tenant'
sql -U other_tenant -d pinvi -c 'SELECT pg_sleep(3)' >/dev/null &
worker=$!
i=0
until [ "$(sql -c "SELECT EXISTS(SELECT FROM pg_stat_activity WHERE datname='pinvi' AND usename='other_tenant')")" = t ]; do
    i=$((i+1)); [ "$i" -lt 20 ]; sleep 0.1
done
deny 'unreviewed role' connect apply
wait "$worker"
check refused_unchanged "SELECT has_database_privilege('other_tenant','pinvi','CONNECT')"
snapshot
sql -c 'CREATE ROLE new_tenant LOGIN'
deny 'review changed' connect apply
sql -c 'DROP ROLE new_tenant'
snapshot
sql -d pinvi -U pinvi_application_runtime -c 'SELECT pg_sleep(3)' >/dev/null &
existing=$!
i=0
until [ "$(sql -c "SELECT EXISTS(SELECT FROM pg_stat_activity WHERE datname='pinvi' AND usename='pinvi_application_runtime')")" = t ]; do
    i=$((i+1)); [ "$i" -lt 20 ]; sleep 0.1
done
connect apply
connect apply
connect verify
wait "$existing"
ok original_session_preserved
check scoped "SELECT NOT has_database_privilege('other_tenant','pinvi','CONNECT') AND has_database_privilege('other_tenant','pinvi','TEMP') AND has_database_privilege('other_tenant','another','CONNECT')"
deny 'permission denied for database' sql -U other_tenant -d pinvi -c 'SELECT 1'
[ "$(sql -d pinvi -U pinvi_application_runtime -c 'SELECT count(*) FROM app.synthetic')" = 1 ]
[ "$(sql -d pinvi -U shared_admin -c 'SELECT count(*) FROM app.synthetic')" = 1 ]
ok owner_and_admin_reconnect
deny 'separate rollback approval' sql -v pinvi_action=rollback -v pinvi_review="$review" -v pinvi_paths=owner_and_cluster_admin_only -f pinvi-connect.sql
sql -c 'CREATE ROLE new_tenant LOGIN'
deny 'review changed' connect rollback
sql -c 'DROP ROLE new_tenant'
connect rollback
connect rollback
check restored "SELECT has_database_privilege('other_tenant','pinvi','CONNECT')"
snapshot
connect apply
sql -c 'CREATE ROLE forest_auth LOGIN NOINHERIT; GRANT CONNECT ON DATABASE pinvi TO forest_auth'
deny 'map role has access' sql -f provision.sql
sql -c 'REVOKE CONNECT ON DATABASE pinvi FROM forest_auth; DROP ROLE forest_auth'
sql -f provision.sql
connect verify
deny 'review changed' connect rollback
check map_roles_denied "SELECT NOT has_database_privilege('forest_auth','pinvi','CONNECT') AND NOT has_database_privilege('fuel_ev_auth','pinvi','CONNECT')"
check owner_not_expanded "SELECT NOT has_database_privilege('pinvi_application_runtime','fuel_ev_auth','CONNECT') AND NOT has_database_privilege('pinvi_application_runtime','forest_auth','CONNECT')"
ok completed
INNER
