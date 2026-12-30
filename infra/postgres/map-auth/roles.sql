-- 유지관리 DB에서만 실행한다. 암호는 이 파일에서 만들거나 바꾸지 않는다.
DO $$
DECLARE
    principal text;
BEGIN
    IF current_database() <> 'postgres' THEN
        RAISE EXCEPTION 'maintenance database required';
    END IF;
    FOREACH principal IN ARRAY ARRAY['fuel_ev_auth','forest_auth'] LOOP
        IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = principal) THEN
            EXECUTE format('CREATE ROLE %I LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS', principal);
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
