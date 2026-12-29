-- Revert ideal:002_seed from pg

-- Removes the seeded rows only while nothing refers to them; once ideas
-- use a category or goal, the foreign keys stop this revert, which is
-- the point.

BEGIN;

DELETE FROM ideal.category
 WHERE name IN ('Technology Innovations', 'Process Improvements',
                'Services', 'Programs', 'Collections', 'Facilities');

DELETE FROM ideal.strategic_goal
 WHERE code IN ('organizational_excellence', 'strategic_communication',
                'responsive_service', 'inclusion_belonging');

DELETE FROM ideal.setting
 WHERE name IN ('feasibility.sla_days', 'feasibility.due_soon_days',
                'panel.default_weekday', 'panel.default_week_of_month');

COMMIT;
