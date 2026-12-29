-- Tests for the ideal schema's structure and constraints.
--
-- The table list is pinned: a change that adds or drops a table updates
-- it. Odo references are plain uuids with no foreign keys, so pinned
-- literals stand in for users and org units. Every row is created here
-- and rolled back.

BEGIN;

SELECT plan(21);

SELECT tables_are('ideal', ARRAY[
    'setting', 'user_pref', 'category', 'strategic_goal', 'department',
    'department_member', 'idea', 'idea_goal', 'idea_support', 'idea_follow',
    'idea_routing', 'comment', 'attachment', 'review_message',
    'feasibility_summary', 'scoping_plan', 'panel_decision', 'status_note',
    'idea_event'
], 'the ideal schema has exactly the expected tables');

SELECT has_extension('pg_trgm', 'pg_trgm is installed for similar-idea matching');

-- Fixtures: one category, one department, two ideas.
INSERT INTO ideal.category (id, name) VALUES (990001, 'pgTAP Category');
INSERT INTO ideal.department (id, name) VALUES (990001, 'pgTAP Department');

-- Org units are plain uuids: ...990000 stands in for the root (system-wide),
-- ...990010 for one location.
INSERT INTO ideal.idea (id, title, summary, details, category_id, impact_org_unit, author_uuid)
VALUES (990001, 'Self-checkout kiosks at every branch',
        'Let patrons check out without waiting in line.',
        'Touchscreen kiosks near the entrance.',
        990001, 'a0000000-0000-4000-a000-000000990000', 'a0000000-0000-4000-a000-000000990001');

SELECT lives_ok(
    $$INSERT INTO ideal.idea (id, title, summary, category_id, impact_org_unit, author_uuid)
      VALUES (990002, 'Longer weekend hours', 'Open earlier on Saturdays.', 990001,
              'a0000000-0000-4000-a000-000000990010',
              'a0000000-0000-4000-a000-000000990002')$$,
    'an idea names the org unit it would start in'
);

-- Area of impact
SELECT throws_ok(
    $$INSERT INTO ideal.idea (title, summary, category_id, author_uuid)
      VALUES ('No area given', 'Missing its org unit.', 990001,
              'a0000000-0000-4000-a000-000000990001')$$,
    '23502', NULL, 'every idea has an area of impact (system-wide is the root unit)'
);

-- Enumerations
SELECT throws_ok(
    $$UPDATE ideal.idea SET stage = 'approved' WHERE id = 990001$$,
    '23514', NULL, 'stage is one of the workflow stages'
);

SELECT throws_ok(
    $$INSERT INTO ideal.idea_event (idea_id, kind) VALUES (990001, 'exploded')$$,
    '23514', NULL, 'event kind is one of the known kinds'
);

-- Project link
SELECT throws_ok(
    $$UPDATE ideal.idea SET project_url = 'javascript:alert(1)' WHERE id = 990001$$,
    '23514', NULL, 'the project link must be https'
);

SELECT lives_ok(
    $$UPDATE ideal.idea SET project_url = 'https://example.org/board/1' WHERE id = 990001$$,
    'an https project link is accepted'
);

-- Moderation and withdrawal fields move together
SELECT throws_ok(
    $$UPDATE ideal.idea SET hidden_at = now() WHERE id = 990001$$,
    '23514', NULL, 'hiding an idea records who and why'
);

SELECT lives_ok(
    $$UPDATE ideal.idea
         SET hidden_at = now(), hidden_by = 'a0000000-0000-4000-a000-000000990003',
             hidden_reason = 'off_topic'
       WHERE id = 990002$$,
    'hiding with who and why is accepted'
);

SELECT throws_ok(
    $$UPDATE ideal.idea SET deleted_at = now() WHERE id = 990001$$,
    '23514', NULL, 'withdrawing an idea records who did it'
);

-- updated_at trigger
UPDATE ideal.idea SET updated_at = '2000-01-01' WHERE id = 990001;
UPDATE ideal.idea SET priority = 'high' WHERE id = 990001;
SELECT ok(
    (SELECT updated_at > '2000-01-02' FROM ideal.idea WHERE id = 990001),
    'an update stamps updated_at'
);

-- Search
SELECT ok(
    EXISTS (SELECT 1 FROM ideal.idea
             WHERE id = 990001
               AND search_vector @@ websearch_to_tsquery('english', 'kiosk entrance')),
    'full-text search matches stemmed words from the title and details'
);

SELECT ok(
    (SELECT similarity(title, 'self checkout kiosk') > 0.3 FROM ideal.idea WHERE id = 990001),
    'a similar title scores above the trigram threshold'
);

-- Comments: replies stay on their parent's idea
INSERT INTO ideal.comment (id, idea_id, author_uuid, body)
VALUES (990001, 990001, 'a0000000-0000-4000-a000-000000990002', 'Yes please');

SELECT lives_ok(
    $$INSERT INTO ideal.comment (idea_id, parent_id, author_uuid, body)
      VALUES (990001, 990001, 'a0000000-0000-4000-a000-000000990001', 'Thanks!')$$,
    'a reply on the same idea is accepted'
);

SELECT throws_ok(
    $$INSERT INTO ideal.comment (idea_id, parent_id, author_uuid, body)
      VALUES (990002, 990001, 'a0000000-0000-4000-a000-000000990001', 'Wrong idea')$$,
    '23503', NULL, 'a reply cannot hang off a comment on another idea'
);

SELECT throws_ok(
    $$INSERT INTO ideal.comment (id, idea_id, parent_id, author_uuid, body)
      VALUES (990009, 990001, 990009, 'a0000000-0000-4000-a000-000000990001', 'Loop')$$,
    '23514', NULL, 'a comment is not its own parent'
);

SELECT throws_ok(
    $$INSERT INTO ideal.comment (idea_id, author_uuid, body)
      VALUES (990001, 'a0000000-0000-4000-a000-000000990001', '   ')$$,
    '23514', NULL, 'a comment is not blank'
);

-- Routing: one primary department per idea
INSERT INTO ideal.department (id, name) VALUES (990002, 'pgTAP Second Department');
INSERT INTO ideal.idea_routing (idea_id, department_id, is_primary, routed_by)
VALUES (990001, 990001, TRUE, 'a0000000-0000-4000-a000-000000990003');

SELECT throws_ok(
    $$INSERT INTO ideal.idea_routing (idea_id, department_id, is_primary, routed_by)
      VALUES (990001, 990002, TRUE, 'a0000000-0000-4000-a000-000000990003')$$,
    '23505', NULL, 'an idea has at most one primary department'
);

-- Reference data
SELECT throws_ok(
    $$INSERT INTO ideal.department (name) VALUES ('PGTAP department')$$,
    '23505', NULL, 'department names are unique regardless of case'
);

-- Panel scores are 1-5
SELECT throws_ok(
    $$INSERT INTO ideal.panel_decision (idea_id, outcome, rationale, score_risk, decided_by)
      VALUES (990001, 'approved', 'Strong case', 6, 'a0000000-0000-4000-a000-000000990003')$$,
    '23514', NULL, 'criteria scores are between 1 and 5'
);

SELECT * FROM finish();

ROLLBACK;
