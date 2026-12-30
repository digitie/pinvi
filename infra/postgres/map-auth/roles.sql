-- 유지관리 DB에서만 실행한다. 암호는 이 파일에서 만들거나 바꾸지 않는다.
DO $$
DECLARE
    principal text;
BEGIN
    IF current_database() <> 'postgres' THEN
        RAISE EXCEPTION 'maintenance database required';
    END IF;
    -- 기존 회원 DB의 ACL은 별도 승인된 단계에서만 변경한다. 새 역할이 기본 CONNECT를 받으면 생성 전 중단한다.
    IF EXISTS (
        SELECT FROM pg_database d, LATERAL aclexplode(coalesce(d.datacl,acldefault('d',d.datdba))) a
        WHERE d.datname='pinvi' AND a.grantee=0 AND a.privilege_type='CONNECT'
    ) THEN
        RAISE EXCEPTION 'review PinVi database CONNECT before provisioning';
    END IF;
    FOREACH principal IN ARRAY ARRAY['fuel_ev_auth','forest_auth'] LOOP
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = principal) THEN
            EXECUTE format('CREATE ROLE %I LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', principal);
        END IF;
        IF EXISTS (SELECT FROM pg_database WHERE datname='pinvi'
                   AND has_database_privilege(principal,oid,'CONNECT')) THEN
            RAISE EXCEPTION 'map role has access to PinVi database';
        END IF;
        IF NOT EXISTS (
            SELECT FROM pg_roles r WHERE rolname = principal AND rolcanlogin
            AND NOT (rolinherit OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
            AND NOT EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid OR roleid = r.oid)
            AND NOT EXISTS (SELECT FROM pg_database WHERE datdba = r.oid)
        ) THEN
            RAISE EXCEPTION 'unsafe map auth role';
        END IF;
    END LOOP;
END $$;
