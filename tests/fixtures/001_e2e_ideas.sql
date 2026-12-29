-- Ideas the integration suite reads, in IdeaL's database. Applied with
-- ./scripts/manage-database.sh deploy-test after `deploy`; the users
-- named come from tests/fixtures/odo-registration/001_e2e_users.sql (in
-- odo's database), the org units from odo's demo tree (root OLS ...0201,
-- region ERG ...0202, MAIN ...0204 in ERG, HILL ...0206 in WRG).
--
-- Pinned ids from 940001, clear of rows the app creates. Idempotent: every
-- run resets these rows and everything hanging off them. Tests that change
-- things create their own ideas; these are read, and searched by their
-- unusual words (zebracorn, quokka, marmot, ocelot).
--
--   940001  staff's, Submitted, MAIN; 2 supporters; a comment thread
--   940002  staff2's, Feasibility Review (locked for its author), HILL
--   940003  staff's, Launched, system-wide; 3 supporters
--   940004  staff2's, hidden by the director
--   940005  staff's, withdrawn

BEGIN;

INSERT INTO ideal.category (id, name, description, display_order, is_active) VALUES
    (940001, 'E2E Category', 'Fixture category for the integration suite.', 900, TRUE),
    (940002, 'E2E Retired Category', 'Fixture category no longer offered.', 901, FALSE)
ON CONFLICT (id) DO UPDATE
    SET name = EXCLUDED.name, description = EXCLUDED.description,
        display_order = EXCLUDED.display_order, is_active = EXCLUDED.is_active,
        cover_file_uuid = NULL;

-- Everything hanging off the fixture ideas, reset below.
DELETE FROM ideal.idea_event   WHERE idea_id BETWEEN 940001 AND 940099;
DELETE FROM ideal.idea_support WHERE idea_id BETWEEN 940001 AND 940099;
DELETE FROM ideal.idea_follow  WHERE idea_id BETWEEN 940001 AND 940099;
DELETE FROM ideal.idea_goal    WHERE idea_id BETWEEN 940001 AND 940099;
DELETE FROM ideal.attachment   WHERE idea_id BETWEEN 940001 AND 940099;
DELETE FROM ideal.comment      WHERE idea_id BETWEEN 940001 AND 940099;

INSERT INTO ideal.idea
    (id, title, summary, details, category_id, impact_org_unit, author_uuid,
     stage, stage_entered_at, created_at,
     hidden_at, hidden_by, hidden_reason, deleted_at, deleted_by)
VALUES
    (940001, 'E2E Zebracorn reading lounge', 'A quiet zebracorn corner for reading.',
     'Soft chairs by the windows.', 940001, '5eed0000-0000-4000-a000-000000000204',
     'e2e00000-0000-4000-a000-000000000405', 'submitted',
     '2026-01-02 12:00:00+00', '2026-01-02 12:00:00+00', NULL, NULL, NULL, NULL, NULL),
    (940002, 'E2E Zebracorn kiosk lending', 'Lend laptops from a zebracorn kiosk.',
     NULL, 940001, '5eed0000-0000-4000-a000-000000000206',
     'e2e00000-0000-4000-a000-000000000406', 'feasibility_review',
     '2026-01-04 12:00:00+00', '2026-01-03 12:00:00+00', NULL, NULL, NULL, NULL, NULL),
    (940003, 'E2E Quokka maker space', 'A maker space with a quokka mascot.',
     NULL, 940001, '5eed0000-0000-4000-a000-000000000201',
     'e2e00000-0000-4000-a000-000000000405', 'launched',
     '2026-01-05 12:00:00+00', '2026-01-01 12:00:00+00', NULL, NULL, NULL, NULL, NULL),
    (940004, 'E2E Hidden marmot idea', 'A marmot idea a moderator hid.',
     NULL, 940001, '5eed0000-0000-4000-a000-000000000204',
     'e2e00000-0000-4000-a000-000000000406', 'submitted',
     '2026-01-06 12:00:00+00', '2026-01-06 12:00:00+00',
     '2026-01-07 12:00:00+00', 'e2e00000-0000-4000-a000-000000000402', 'off_topic', NULL, NULL),
    (940005, 'E2E Withdrawn ocelot idea', 'An ocelot idea its author withdrew.',
     NULL, 940001, '5eed0000-0000-4000-a000-000000000204',
     'e2e00000-0000-4000-a000-000000000405', 'submitted',
     '2026-01-08 12:00:00+00', '2026-01-08 12:00:00+00',
     NULL, NULL, NULL, '2026-01-09 12:00:00+00', 'e2e00000-0000-4000-a000-000000000405')
ON CONFLICT (id) DO UPDATE
    SET title = EXCLUDED.title, summary = EXCLUDED.summary, details = EXCLUDED.details,
        problem_opportunity = NULL, beneficiary = NULL,
        category_id = EXCLUDED.category_id, impact_org_unit = EXCLUDED.impact_org_unit,
        author_uuid = EXCLUDED.author_uuid, stage = EXCLUDED.stage,
        stage_entered_at = EXCLUDED.stage_entered_at, created_at = EXCLUDED.created_at,
        priority = 'medium', responsible_manager_uuid = NULL, feasibility_due_on = NULL,
        next_step_on = NULL, implementation_path = NULL, est_start = NULL,
        est_completion = NULL, project_url = NULL,
        hidden_at = EXCLUDED.hidden_at, hidden_by = EXCLUDED.hidden_by,
        hidden_reason = EXCLUDED.hidden_reason, hidden_note = NULL,
        deleted_at = EXCLUDED.deleted_at, deleted_by = EXCLUDED.deleted_by;

INSERT INTO ideal.idea_goal (idea_id, goal_id)
SELECT 940001, id FROM ideal.strategic_goal WHERE code = 'organizational_excellence';

INSERT INTO ideal.idea_follow (idea_id, user_uuid) VALUES
    (940001, 'e2e00000-0000-4000-a000-000000000405'),
    (940002, 'e2e00000-0000-4000-a000-000000000406'),
    (940003, 'e2e00000-0000-4000-a000-000000000405');

INSERT INTO ideal.idea_support (idea_id, user_uuid) VALUES
    (940001, 'e2e00000-0000-4000-a000-000000000406'),
    (940001, 'e2e00000-0000-4000-a000-000000000403'),
    (940003, 'e2e00000-0000-4000-a000-000000000405'),
    (940003, 'e2e00000-0000-4000-a000-000000000406'),
    (940003, 'e2e00000-0000-4000-a000-000000000403');

-- On 940001: a root by staff2 with staff's reply, and a deleted root with
-- no replies (left out of listings).
INSERT INTO ideal.comment (id, idea_id, parent_id, author_uuid, body, created_at,
                           deleted_at, deleted_by) VALUES
    (940001, 940001, NULL, 'e2e00000-0000-4000-a000-000000000406',
     'Love the zebracorn corner.', '2026-01-02 13:00:00+00', NULL, NULL),
    (940002, 940001, 940001, 'e2e00000-0000-4000-a000-000000000405',
     'Thanks! Window seats too.', '2026-01-02 14:00:00+00', NULL, NULL),
    (940003, 940001, NULL, 'e2e00000-0000-4000-a000-000000000403',
     'Second thoughts.', '2026-01-02 15:00:00+00',
     '2026-01-02 16:00:00+00', 'e2e00000-0000-4000-a000-000000000403');

COMMIT;
