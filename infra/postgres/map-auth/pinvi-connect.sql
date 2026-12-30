-- Manager 공유 PG18 단일 역할 배포 전용. 기본은 읽기 전용이며 provision.sql에서 호출하지 않는다.
-- 승인 대상과 복귀 제한은 docs/execplan/map-auth.md 참조. psql -X -d postgres -f ... 로 단독 실행한다.
\set ON_ERROR_STOP on
\if :{?pinvi_action}
\else
  \set pinvi_action inspect
\endif
\if :{?pinvi_review}
\else
  \set pinvi_review ''
\endif
\if :{?pinvi_paths}
\else
  \set pinvi_paths ''
\endif
\if :{?pinvi_restore}
\else
  \set pinvi_restore ''
\endif
SELECT :'pinvi_action' IN ('apply', 'rollback') AS changing \gset
\if :changing
  BEGIN;
\else
  BEGIN READ ONLY;
\endif
SET LOCAL search_path = pg_catalog;
SET LOCAL client_min_messages = notice;
SET LOCAL lock_timeout = '1s';
SET LOCAL statement_timeout = '5s';
SET LOCAL idle_in_transaction_session_timeout = '10s';
SELECT set_config('pinvi_acl.action', :'pinvi_action', true) AS mode,
       set_config('pinvi_acl.review', :'pinvi_review', true) AS review,
       set_config('pinvi_acl.restore', :'pinvi_restore', true) AS restore,
       set_config('pinvi_acl.paths', :'pinvi_paths', true) AS paths \gset acl_

DO $guard$
DECLARE
    action text := current_setting('pinvi_acl.action');
    changing boolean := action IN ('apply', 'rollback');
    db oid;
    owner_id oid;
    admin_id oid;
    public_connect boolean;
    stamp text;
BEGIN
    IF action NOT IN ('inspect','apply','verify','rollback')
       OR current_database() <> 'postgres' OR current_user <> session_user
       OR current_user <> 'shared_admin' OR pg_is_in_recovery()
       OR current_setting('server_version_num')::int / 10000 <> 18 THEN
        RAISE EXCEPTION 'wrong maintenance context';
    END IF;
    IF changing THEN
        IF current_setting('pinvi_acl.paths') <> 'owner_and_cluster_admin_only' THEN
            RAISE EXCEPTION 'review scheduled jobs, deployment, backup and operations first';
        END IF;
        -- 다른 관리자 변경과 경쟁하지 않는다. 잠금 대기나 오류 시 단일 트랜잭션을 폐기한다.
        LOCK TABLE pg_database IN SHARE ROW EXCLUSIVE MODE NOWAIT;
        LOCK TABLE pg_authid, pg_auth_members, pg_db_role_setting IN SHARE MODE NOWAIT;
    END IF;

    SELECT oid INTO STRICT admin_id FROM pg_roles
      WHERE rolname = current_user AND rolsuper AND rolcanlogin;
    SELECT d.oid, r.oid INTO STRICT db, owner_id
      FROM pg_database d JOIN pg_roles r ON r.oid = d.datdba
      WHERE d.datname = 'pinvi' AND d.datallowconn AND NOT d.datistemplate
        AND d.datconnlimit <> 0 AND r.rolname = 'pinvi_application_runtime'
        AND r.rolcanlogin AND r.rolconnlimit <> 0
        AND (r.rolvaliduntil IS NULL OR r.rolvaliduntil > now())
        AND NOT (r.rolsuper OR r.rolcreaterole OR r.rolcreatedb OR r.rolreplication OR r.rolbypassrls);

    -- 현재 세션을 허용 목록으로 승격하지 않는다. 휴면 역할·그룹 경유·외부 예약 경로도 검토한다.
    IF EXISTS (SELECT FROM pg_roles WHERE rolcanlogin AND oid NOT IN (owner_id,admin_id)
                AND (rolsuper OR rolname ~ '^pinvi(_|$)'))
       OR EXISTS (SELECT FROM pg_auth_members WHERE member = owner_id OR roleid = owner_id)
       OR EXISTS (SELECT FROM pg_shdepend dep JOIN pg_roles r
                    ON pg_has_role(r.oid,dep.refobjid,'MEMBER')
                  WHERE dep.dbid = db AND dep.refclassid = 'pg_authid'::regclass
                    AND r.rolcanlogin AND r.oid NOT IN (owner_id,admin_id))
       OR EXISTS (SELECT FROM pg_db_role_setting WHERE setdatabase=db
                  AND setrole NOT IN (0, owner_id, admin_id))
       OR EXISTS (SELECT FROM pg_prepared_xacts WHERE database = 'pinvi')
       OR EXISTS (SELECT FROM pg_settings WHERE name = 'cron.database_name')
       OR EXISTS (SELECT FROM pg_stat_activity WHERE datid = db
                  AND backend_type = 'client backend' AND (usesysid IS NULL OR usesysid NOT IN (owner_id,admin_id))) THEN
        RAISE EXCEPTION 'unreviewed role, session or scheduled path';
    END IF;

    -- 기본 ACL 또는 거기서 PUBLIC CONNECT 하나만 제거한 상태여야 한다. TEMP는 양쪽 모두 유지한다.
    WITH rights AS (
        SELECT a.* FROM pg_database d,
        LATERAL aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) a WHERE d.oid=db
    ), defaults AS (SELECT * FROM aclexplode(acldefault('d',owner_id)))
    SELECT EXISTS (SELECT FROM rights WHERE grantee=0 AND privilege_type='CONNECT')
      INTO public_connect
      WHERE NOT EXISTS (SELECT * FROM rights EXCEPT ALL SELECT * FROM defaults)
        AND NOT EXISTS (SELECT * FROM defaults WHERE NOT (grantee=0 AND privilege_type='CONNECT')
                        EXCEPT ALL SELECT * FROM rights);
    IF public_connect IS NULL OR NOT has_database_privilege(owner_id,db,'CONNECT')
       OR NOT has_database_privilege(admin_id,db,'CONNECT') THEN
        RAISE EXCEPTION 'unexpected ACL';
    END IF;

    -- 같은 클러스터·DB·역할·멤버십의 변경 전 점검에만 결박한다. 비밀번호·개인정보는 포함하지 않는다.
    SELECT encode(sha256(convert_to(jsonb_build_array(
        (SELECT system_identifier FROM pg_control_system()), db, owner_id, admin_id,
        (SELECT jsonb_agg(jsonb_build_array(oid,rolname,rolcanlogin,rolsuper,rolinherit,
            rolcreaterole,rolcreatedb,rolreplication,rolbypassrls,rolconnlimit) ORDER BY oid) FROM pg_roles),
        (SELECT jsonb_agg(to_jsonb(m) ORDER BY m.oid) FROM pg_auth_members m)
    )::text,'UTF8')),'hex') INTO stamp;

    IF action='inspect' AND public_connect THEN
        RAISE NOTICE 'pinvi_review=%', stamp;
    END IF;
    IF changing THEN
        IF action='rollback' AND current_setting('pinvi_acl.restore') <> 'approved_original_public' THEN
            RAISE EXCEPTION 'separate rollback approval required';
        END IF;
        IF current_setting('pinvi_acl.review') IS DISTINCT FROM stamp
           OR EXISTS (SELECT FROM pg_roles WHERE rolname IN ('fuel_ev_auth','forest_auth'))
           OR EXISTS (SELECT FROM pg_database WHERE datname IN ('fuel_ev_auth','forest_auth')) THEN
            RAISE EXCEPTION 'review changed or map stores already present';
        END IF;
        IF action='apply' AND public_connect THEN
            REVOKE CONNECT ON DATABASE pinvi FROM PUBLIC;
        ELSIF action='rollback' AND NOT public_connect THEN
            GRANT CONNECT ON DATABASE pinvi TO PUBLIC;
        END IF;
        PERFORM pg_stat_clear_snapshot();
        IF EXISTS (SELECT FROM pg_stat_activity WHERE datid=db AND backend_type='client backend'
                   AND (usesysid IS NULL OR usesysid NOT IN (owner_id,admin_id))) THEN
            RAISE EXCEPTION 'unexpected connection during change';
        END IF;
    END IF;

    SELECT EXISTS (SELECT FROM pg_database d, LATERAL aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) a
                   WHERE d.oid=db AND a.grantee=0 AND a.privilege_type='CONNECT') INTO public_connect;
    IF NOT has_database_privilege(owner_id,db,'CONNECT')
       OR NOT has_database_privilege(admin_id,db,'CONNECT')
       OR (action='rollback' AND NOT public_connect)
       OR (action IN ('apply','verify') AND (public_connect OR EXISTS (
           SELECT FROM pg_roles WHERE rolcanlogin AND oid NOT IN (owner_id,admin_id)
               AND has_database_privilege(oid,db,'CONNECT')
       ))) THEN
        RAISE EXCEPTION 'CONNECT verification failed';
    END IF;
    RAISE NOTICE 'owner_session=% admin_session=%',
        EXISTS(SELECT FROM pg_stat_activity WHERE datid=db AND usesysid=owner_id AND backend_type='client backend'),
        EXISTS(SELECT FROM pg_stat_activity WHERE datid=db AND usesysid=admin_id AND backend_type='client backend');
    RAISE NOTICE 'owner_connect=yes admin_connect=yes public_connect=%', public_connect;
END
$guard$;
COMMIT;
