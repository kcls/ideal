-- Review departments and ideas in review, for the integration suite.
-- Applied after 001 by ./scripts/manage-database.sh deploy-test; users from
-- tests/fixtures/odo-registration/001_e2e_users.sql.
--
--   department 940001  E2E Review Team A: e2e.ideal.reviewer
--   department 940002  E2E Review Team B: e2e.ideal.reviewer2
--   department 940003  E2E Archived Team (inactive)
--   idea 940010  in feasibility review for team A, overdue since 2026-01-01
--   idea 940011  in feasibility review for team B, due tomorrow
--
-- 940011's due date is relative to the day this runs, so it drifts:
-- reload the fixtures (deploy-test) if a day or two has passed and the
-- due-soon test fails. Idempotent: every run resets these rows.

BEGIN;

INSERT INTO ideal.department (id, name, description, is_active) VALUES
    (940001, 'E2E Review Team A', 'Fixture review team.', TRUE),
    (940002, 'E2E Review Team B', 'Fixture review team.', TRUE),
    (940003, 'E2E Archived Team', 'Fixture team no longer reviewing.', FALSE)
ON CONFLICT (id) DO UPDATE
    SET name = EXCLUDED.name, description = EXCLUDED.description,
        is_active = EXCLUDED.is_active;

DELETE FROM ideal.department_member WHERE department_id IN (940001, 940002, 940003);
INSERT INTO ideal.department_member (department_id, user_uuid, added_by) VALUES
    (940001, 'e2e00000-0000-4000-a000-000000000403', 'e2e00000-0000-4000-a000-000000000401'),
    (940002, 'e2e00000-0000-4000-a000-000000000404', 'e2e00000-0000-4000-a000-000000000401');

DELETE FROM ideal.idea_routing        WHERE idea_id BETWEEN 940010 AND 940019;
DELETE FROM ideal.feasibility_summary WHERE idea_id BETWEEN 940010 AND 940019;
DELETE FROM ideal.scoping_plan        WHERE idea_id BETWEEN 940010 AND 940019;
DELETE FROM ideal.panel_decision      WHERE idea_id BETWEEN 940010 AND 940019;
DELETE FROM ideal.status_note         WHERE idea_id BETWEEN 940010 AND 940019;
DELETE FROM ideal.review_message      WHERE idea_id BETWEEN 940010 AND 940019;
DELETE FROM ideal.idea_event          WHERE idea_id BETWEEN 940010 AND 940019;

INSERT INTO ideal.idea
    (id, title, summary, category_id, impact_org_unit, author_uuid,
     stage, stage_entered_at, created_at, responsible_manager_uuid, feasibility_due_on)
VALUES
    (940010, 'E2E Overdue wombat review', 'A review that ran past its due date.',
     940001, '5eed0000-0000-4000-a000-000000000204', 'e2e00000-0000-4000-a000-000000000406',
     'feasibility_review', '2025-12-18 12:00:00+00', '2025-12-17 12:00:00+00',
     'e2e00000-0000-4000-a000-000000000403', '2026-01-01'),
    (940011, 'E2E Due soon wallaby review', 'A review due tomorrow.',
     940001, '5eed0000-0000-4000-a000-000000000206', 'e2e00000-0000-4000-a000-000000000406',
     'feasibility_review', now() - interval '13 days', now() - interval '14 days',
     'e2e00000-0000-4000-a000-000000000404', CURRENT_DATE + 1)
ON CONFLICT (id) DO UPDATE
    SET title = EXCLUDED.title, summary = EXCLUDED.summary, details = NULL,
        problem_opportunity = NULL, beneficiary = NULL,
        category_id = EXCLUDED.category_id, impact_org_unit = EXCLUDED.impact_org_unit,
        author_uuid = EXCLUDED.author_uuid, stage = EXCLUDED.stage,
        stage_entered_at = EXCLUDED.stage_entered_at, created_at = EXCLUDED.created_at,
        priority = 'medium', responsible_manager_uuid = EXCLUDED.responsible_manager_uuid,
        feasibility_due_on = EXCLUDED.feasibility_due_on, next_step_on = NULL,
        implementation_path = NULL, est_start = NULL, est_completion = NULL,
        project_url = NULL, hidden_at = NULL, hidden_by = NULL, hidden_reason = NULL,
        hidden_note = NULL, deleted_at = NULL, deleted_by = NULL;

INSERT INTO ideal.idea_routing (idea_id, department_id, is_primary, routed_by) VALUES
    (940010, 940001, TRUE, 'e2e00000-0000-4000-a000-000000000402'),
    (940011, 940002, TRUE, 'e2e00000-0000-4000-a000-000000000402');

COMMIT;
