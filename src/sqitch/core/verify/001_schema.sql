-- Verify ideal:001_schema on pg

-- Structure only, so it holds on any database at this change.

BEGIN;

SELECT pg_catalog.has_function_privilege('ideal.set_updated_at()', 'execute');
SELECT 1/count(*) FROM pg_catalog.pg_extension WHERE extname = 'pg_trgm';

SELECT name, value, description, updated_at, updated_by
  FROM ideal.setting WHERE FALSE;

SELECT user_uuid, email_notifications, created_at, updated_at
  FROM ideal.user_pref WHERE FALSE;

SELECT id, name, description, cover_file_uuid, display_order, is_active, created_at, updated_at
  FROM ideal.category WHERE FALSE;

SELECT id, code, label, display_order, is_active
  FROM ideal.strategic_goal WHERE FALSE;

SELECT id, name, description, is_active, created_at, updated_at
  FROM ideal.department WHERE FALSE;

SELECT department_id, user_uuid, added_by, created_at
  FROM ideal.department_member WHERE FALSE;

SELECT id, title, summary, details, problem_opportunity, beneficiary, category_id,
       impact_org_unit, author_uuid, stage, stage_entered_at,
       priority, responsible_manager_uuid, feasibility_due_on, next_step_on,
       implementation_path, est_start, est_completion, project_url,
       hidden_at, hidden_by, hidden_reason, hidden_note, deleted_at, deleted_by,
       search_vector, created_at, updated_at
  FROM ideal.idea WHERE FALSE;

SELECT idea_id, goal_id FROM ideal.idea_goal WHERE FALSE;
SELECT idea_id, user_uuid, created_at FROM ideal.idea_support WHERE FALSE;
SELECT idea_id, user_uuid, created_at FROM ideal.idea_follow WHERE FALSE;

SELECT idea_id, department_id, is_primary, routed_by, created_at
  FROM ideal.idea_routing WHERE FALSE;

SELECT id, idea_id, parent_id, author_uuid, body, edited_at,
       hidden_at, hidden_by, hidden_reason, hidden_note, deleted_at, deleted_by,
       created_at, updated_at
  FROM ideal.comment WHERE FALSE;

SELECT id, idea_id, file_uuid, filename, content_type, size_bytes, uploaded_by,
       created_at, deleted_at, deleted_by
  FROM ideal.attachment WHERE FALSE;

SELECT id, idea_id, author_uuid, body, created_at
  FROM ideal.review_message WHERE FALSE;

SELECT idea_id, feasibility, cost, security, resources, recommendation,
       created_by, updated_by, created_at, updated_at
  FROM ideal.feasibility_summary WHERE FALSE;

SELECT idea_id, pilot_design, testing_scope, success_metrics, resource_needs,
       dependencies_risks, change_management, equity_accessibility, budget_path,
       created_by, updated_by, created_at, updated_at
  FROM ideal.scoping_plan WHERE FALSE;

SELECT id, idea_id, outcome, rationale, score_impact, score_cost, score_risk,
       score_equity, score_scalability, score_alignment, meeting_on, decided_by, decided_at
  FROM ideal.panel_decision WHERE FALSE;

SELECT id, idea_id, stage, body, author_uuid, created_at, deleted_at, deleted_by
  FROM ideal.status_note WHERE FALSE;

SELECT id, idea_id, kind, actor_uuid, from_stage, to_stage, department_id, comment_id,
       note, detail, created_at
  FROM ideal.idea_event WHERE FALSE;

ROLLBACK;
