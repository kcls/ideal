-- Verify ideal:002_seed on pg

-- Structure only: admins may since have changed or deactivated the seeded
-- rows, so their values are not asserted.

BEGIN;

SELECT name, value FROM ideal.setting WHERE FALSE;
SELECT code, label FROM ideal.strategic_goal WHERE FALSE;
SELECT name, is_active FROM ideal.category WHERE FALSE;

ROLLBACK;
