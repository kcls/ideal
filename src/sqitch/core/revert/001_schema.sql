-- Revert ideal:001_schema from pg

-- pg_trgm stays: it may predate this change, and other schemas may use it.

BEGIN;

DROP SCHEMA ideal CASCADE;

COMMIT;
