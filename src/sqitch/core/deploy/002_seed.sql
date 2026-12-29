-- Deploy ideal:002_seed to pg
-- requires: 001_schema

-- Reference data every installation starts with. Admins change it from
-- there; this change is never re-run.
--
-- * Settings: the defaults of KCLS's Technology Innovation Workflow
--   (14-day feasibility review; the panel meets on the first Monday).
-- * Strategic goals: KCLS's four, as the prototype has them.
-- * Categories: those of KCLS's portal launch announcement. Two are open
--   at launch; the other four are announced as coming, so they start
--   inactive (TODO Q16).

BEGIN;

INSERT INTO ideal.setting (name, value, description) VALUES
    ('feasibility.sla_days', '14',
     'Days a responsible manager has for the feasibility review. The due '
     'date is set when an idea enters feasibility review.'),
    ('feasibility.due_soon_days', '3',
     'How many days before its due date a feasibility review is shown as '
     'due soon.'),
    ('panel.default_weekday', '1',
     'Day of the week the criteria panel usually meets: 0 = Sunday ... '
     '6 = Saturday.'),
    ('panel.default_week_of_month', '1',
     'Which occurrence of that weekday in the month the panel meets: '
     '1-4, or 5 for the last.');

INSERT INTO ideal.strategic_goal (code, label, display_order) VALUES
    ('organizational_excellence', 'Organizational Excellence', 1),
    ('strategic_communication', 'Strategic Communication', 2),
    ('responsive_service', 'Responsive, Inspirational Service', 3),
    ('inclusion_belonging', 'Communities of Inclusion and Belonging', 4);

INSERT INTO ideal.category (name, description, display_order, is_active) VALUES
    ('Technology Innovations',
     'New activities, products or features that use technology.', 1, TRUE),
    ('Process Improvements',
     'Changes to how work is done, to make a workflow more efficient or '
     'improve the quality of what it produces.', 2, TRUE),
    ('Services', NULL, 3, FALSE),
    ('Programs', NULL, 4, FALSE),
    ('Collections', NULL, 5, FALSE),
    ('Facilities', NULL, 6, FALSE);

COMMIT;
