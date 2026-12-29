-- Verify ideal-demo:001_demo_departments on pg

BEGIN;

SELECT id, name, description, is_active FROM ideal.department WHERE FALSE;

ROLLBACK;
