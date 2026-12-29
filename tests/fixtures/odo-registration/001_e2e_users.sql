-- IdeaL's e2e test users, in odo's database. Dev and CI only: the
-- passwords are well known. Applied from this checkout by odo's
-- manage-database.sh deploy-test-registration, after deploy-registration
-- (their roles).
--
-- They are IdeaL's own accounts, with pinned e2e00000-...-04xx uuids
-- (Current uses 02xx, PAT 03xx): no grants on the platform's e2e.* users.
-- Department memberships for the reviewers are IdeaL data, in
-- tests/fixtures/*.sql. All log in locally with test123!.
--
--   e2e.ideal.admin      ...0401  ideal-admin @ OLS
--   e2e.ideal.director   ...0402  ideal-director @ OLS
--   e2e.ideal.reviewer   ...0403  ideal-reviewer @ OLS
--   e2e.ideal.reviewer2  ...0404  ideal-reviewer @ OLS
--   e2e.ideal.staff      ...0405  ideal-user @ OLS
--   e2e.ideal.staff2     ...0406  ideal-user @ OLS
--
-- Idempotent: safe to re-run (resets passwords and role assignments).

BEGIN;

DO $$
BEGIN
    IF (SELECT count(*) FROM authz.role
         WHERE code IN ('ideal-admin', 'ideal-director', 'ideal-reviewer',
                        'ideal-user')) < 4 THEN
        RAISE EXCEPTION 'IdeaL''s ideal-* roles are missing from odo''s database'
            USING HINT = 'Run scripts/manage-database.sh deploy-registration first.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM org.unit
                    WHERE code = 'OLS' AND deleted_at IS NULL) THEN
        RAISE EXCEPTION 'Org unit OLS is missing from odo''s database'
            USING HINT = 'These fixtures expect a dev install''s root org unit (code OLS).';
    END IF;
END $$;

-- Upsert by username (partial unique index over live users). Users are
-- never hard-deleted, so re-runs update in place. display_name comes from
-- a trigger.
INSERT INTO auth.usr (username, email, auth_method, status, first_given_name, family_name, uuid)
VALUES
    ('e2e.ideal.admin', 'e2e.ideal.admin@ideal.example.org', 'local', 'active',
     'E2E', 'IdeaL Admin', 'e2e00000-0000-4000-a000-000000000401'),
    ('e2e.ideal.director', 'e2e.ideal.director@ideal.example.org', 'local', 'active',
     'E2E', 'IdeaL Director', 'e2e00000-0000-4000-a000-000000000402'),
    ('e2e.ideal.reviewer', 'e2e.ideal.reviewer@ideal.example.org', 'local', 'active',
     'E2E', 'IdeaL Reviewer', 'e2e00000-0000-4000-a000-000000000403'),
    ('e2e.ideal.reviewer2', 'e2e.ideal.reviewer2@ideal.example.org', 'local', 'active',
     'E2E', 'IdeaL Reviewer Two', 'e2e00000-0000-4000-a000-000000000404'),
    ('e2e.ideal.staff', 'e2e.ideal.staff@ideal.example.org', 'local', 'active',
     'E2E', 'IdeaL Staff', 'e2e00000-0000-4000-a000-000000000405'),
    ('e2e.ideal.staff2', 'e2e.ideal.staff2@ideal.example.org', 'local', 'active',
     'E2E', 'IdeaL Staff Two', 'e2e00000-0000-4000-a000-000000000406')
ON CONFLICT (username) WHERE deleted_at IS NULL DO UPDATE SET
    email = EXCLUDED.email,
    auth_method = EXCLUDED.auth_method,
    status = EXCLUDED.status,
    first_given_name = EXCLUDED.first_given_name,
    family_name = EXCLUDED.family_name,
    uuid = EXCLUDED.uuid;

-- Reset passwords to test123!.
DELETE FROM auth.local_account
 WHERE usr IN (SELECT id FROM auth.usr
                WHERE uuid::text LIKE 'e2e00000-0000-4000-a000-0000000004__');

INSERT INTO auth.local_account (usr, password_hash)
SELECT id, crypt('test123!', gen_salt('bf'))
  FROM auth.usr
 WHERE uuid::text LIKE 'e2e00000-0000-4000-a000-0000000004__';

-- Reset role assignments to exactly the fixture set.
DELETE FROM authz.usr_role_org_map
 WHERE usr IN (SELECT id FROM auth.usr
                WHERE uuid::text LIKE 'e2e00000-0000-4000-a000-0000000004__');

INSERT INTO authz.usr_role_org_map (usr, role, org_unit)
SELECT u.id, a.role, ou.id
  FROM (VALUES
        ('e2e00000-0000-4000-a000-000000000401', 'ideal-admin', 'OLS'),
        ('e2e00000-0000-4000-a000-000000000402', 'ideal-director', 'OLS'),
        ('e2e00000-0000-4000-a000-000000000403', 'ideal-reviewer', 'OLS'),
        ('e2e00000-0000-4000-a000-000000000404', 'ideal-reviewer', 'OLS'),
        ('e2e00000-0000-4000-a000-000000000405', 'ideal-user', 'OLS'),
        ('e2e00000-0000-4000-a000-000000000406', 'ideal-user', 'OLS')
       ) AS a (usr_uuid, role, unit_code)
  JOIN auth.usr u ON u.uuid = a.usr_uuid::uuid
  JOIN org.unit ou ON ou.code = a.unit_code AND ou.deleted_at IS NULL;

COMMIT;
