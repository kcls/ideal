-- Revert ideal-odo:001_ideal_registration from pg
--
-- Deliberately removes nothing. The deploy inserted only what was
-- missing, and nothing records which rows those were: where odo-register
-- ran, it installed them all first. Deleting IdeaL's roles, grants and
-- templates here would take them from every user and notification that
-- depends on them, which is a decision to make on purpose (odo-admin),
-- not a side effect of a revert.

BEGIN;

COMMIT;
