-- Deploy ideal-odo:001_ideal_registration to pg
-- requires: odo:002_odo_seed
-- requires: odo:003_directory_upload_mapping
-- requires: odo:015_saml_default_roles
--
-- Everything IdeaL installs in odo's database: its permissions, the
-- ideal-* roles and their grants, ideal-user as a SAML default role, its
-- notification templates and its asset directories, with their upload
-- routing. Until this change it was the registration manifest
-- (src/odo-registration/manifest.json) that odo-register applied through
-- odo's APIs.
--
-- Grants are min_depth 0 and IdeaL checks them at the root org unit, so
-- a role held anywhere in the tree applies everywhere. Each role holds
-- everything the one below it does, so a user needs only one. No role
-- holds odo.notify.send: the service sends as odo-notify-service
-- (docs/plan.md, TODO Q10). src/rust/ideal/src/perms.rs tests all three.
--
-- Each row is inserted only when its natural key is missing, so on a
-- database where odo-register installed them this changes nothing, not
-- even a row someone has edited since in odo-admin. Later changes are
-- where rows get updated.
--
-- Rows belong to the odo-registration account (002_odo_seed pins its
-- uuid), as they did under odo-register: templates name it as their
-- creator, and app.actor_id makes it the author of their version rows.
-- Templates sit at the root org unit, as the API put them; the column's
-- own default is a hard-coded id.

BEGIN;

DO $$
BEGIN
    PERFORM set_config('app.actor_id', id::text, true)
       FROM auth.usr
      WHERE uuid = '5eed0000-0000-4000-a000-000000000002';
END
$$;

INSERT INTO authz.permission (code, description) VALUES
    ('ideal.access',                   'Use IdeaL: browse, search and read ideas, and manage your own preferences'),
    ('ideal.idea.write',               'Submit ideas and edit or withdraw your own; support, follow and comment on ideas; attach files'),
    ('ideal.review.access',            'Work in the review workspace of ideas routed to your departments: private discussion, feasibility summary, scoping plan, sending to the panel'),
    ('ideal.review.manage',            'Manage every idea''s review: intake and routing, every stage change, panel decisions, public notes, editing any idea'),
    ('ideal.moderate',                 'Hide and restore ideas and comments'),
    ('ideal.reference.admin',          'Manage categories, departments and department members'),
    ('ideal.settings.admin',           'Manage IdeaL''s settings'),
    ('odo.asset.ideal.read',           'Read IdeaL''s files (idea attachments, category covers)'),
    ('odo.asset.ideal.write',          'Upload IdeaL idea attachments'),
    ('odo.asset.ideal.category.write', 'Upload IdeaL category cover images')
ON CONFLICT (code) DO NOTHING;

INSERT INTO authz.role (code, label, description) VALUES
    ('ideal-user',     'IdeaL User',     'Submit, support, follow and discuss ideas in IdeaL. Assigned to all staff.'),
    ('ideal-reviewer', 'IdeaL Reviewer', 'Department manager (shown as "Manager" in IdeaL): reviews the ideas routed to their IdeaL departments. Also holds everything ideal-user does.'),
    ('ideal-director', 'IdeaL Director', 'Runs the review process (shown as "Director" in IdeaL): intake, routing, stage changes, panel decisions, moderation. Also holds everything ideal-reviewer does.'),
    ('ideal-admin',    'IdeaL Admin',    'IdeaL administrator: categories, departments, settings. Also holds everything ideal-director does.')
ON CONFLICT (code) DO NOTHING;

INSERT INTO authz.role_permission (role, perm, min_depth) VALUES
    ('ideal-admin',    'ideal.access',                   0),
    ('ideal-admin',    'ideal.idea.write',               0),
    ('ideal-admin',    'ideal.moderate',                 0),
    ('ideal-admin',    'ideal.reference.admin',          0),
    ('ideal-admin',    'ideal.review.access',            0),
    ('ideal-admin',    'ideal.review.manage',            0),
    ('ideal-admin',    'ideal.settings.admin',           0),
    ('ideal-admin',    'odo.asset.ideal.category.write', 0),
    ('ideal-admin',    'odo.asset.ideal.read',           0),
    ('ideal-admin',    'odo.asset.ideal.write',          0),
    ('ideal-admin',    'odo.auth.session',               0),
    ('ideal-admin',    'odo.auth.user.read',             0),
    ('ideal-director', 'ideal.access',                   0),
    ('ideal-director', 'ideal.idea.write',               0),
    ('ideal-director', 'ideal.moderate',                 0),
    ('ideal-director', 'ideal.review.access',            0),
    ('ideal-director', 'ideal.review.manage',            0),
    ('ideal-director', 'odo.asset.ideal.read',           0),
    ('ideal-director', 'odo.asset.ideal.write',          0),
    ('ideal-director', 'odo.auth.session',               0),
    ('ideal-reviewer', 'ideal.access',                   0),
    ('ideal-reviewer', 'ideal.idea.write',               0),
    ('ideal-reviewer', 'ideal.review.access',            0),
    ('ideal-reviewer', 'odo.asset.ideal.read',           0),
    ('ideal-reviewer', 'odo.asset.ideal.write',          0),
    ('ideal-reviewer', 'odo.auth.session',               0),
    ('ideal-user',     'ideal.access',                   0),
    ('ideal-user',     'ideal.idea.write',               0),
    ('ideal-user',     'odo.asset.ideal.read',           0),
    ('ideal-user',     'odo.asset.ideal.write',          0),
    ('ideal-user',     'odo.auth.session',               0)
ON CONFLICT (role, perm) DO NOTHING;

-- Every user who signs in through SAML gets ideal-user at their working
-- locations (TODO Q17). Default roles are otherwise a site's data; IdeaL
-- installs this one itself by that decision. A site that doesn't want it
-- deactivates it in odo-admin, and this leaves it as the site set it.
INSERT INTO authz.saml_default_role (role) VALUES
    ('ideal-user')
ON CONFLICT (role) DO NOTHING;

-- On path alone: a routing (entity_type, category) another directory
-- already holds fails the deploy rather than being skipped.
INSERT INTO asset.directory (path, read_perm, write_perm, entity_type, category, description) VALUES
    ('ideal',            'odo.asset.ideal.read', 'odo.asset.ideal.write',          NULL,       NULL,    'IdeaL files'),
    ('ideal/ideas',      'odo.asset.ideal.read', 'odo.asset.ideal.write',          'idea',     NULL,    'Idea attachments (any category)'),
    ('ideal/categories', 'odo.asset.ideal.read', 'odo.asset.ideal.category.write', 'category', 'photo', 'Category cover images')
ON CONFLICT (path) DO NOTHING;

-- A template code stays taken after the template is deleted, so a
-- deleted one stays deleted.
INSERT INTO notification.template (
    code, name, description, org_unit, subject_template, body_template,
    body_template_html, sample_data, is_active, created_by)
SELECT t.code, t.name, t.description,
       (SELECT id FROM org.unit WHERE parent IS NULL AND deleted_at IS NULL),
       t.subject_template, t.body_template, t.body_template_html,
       t.sample_data, t.is_active,
       (SELECT id FROM auth.usr
         WHERE uuid = '5eed0000-0000-4000-a000-000000000002')
  FROM jsonb_to_recordset($templates$[
  {
    "code": "ideal-idea-stage",
    "name": "IdeaL: idea moved to a new stage",
    "description": "To an idea's followers when it moves to a new stage, with the public note if there is one",
    "subject_template": "“{{idea_title}}” moved to {{stage_label}}",
    "body_template": "{{actor_name}} moved “{{idea_title}}” to {{stage_label}}.{{#if public_note}}\n\n{{public_note}}{{/if}}",
    "body_template_html": "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"UTF-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n  <meta name=\"color-scheme\" content=\"light dark\">\n  <title>“{{idea_title}}” moved to {{stage_label}}</title>\n</head>\n<body style=\"margin:0; padding:0; background-color:#f5f5f5; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;\">\n  <table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"background-color:#f5f5f5;\">\n    <tr>\n      <td align=\"center\" style=\"padding:24px 16px;\">\n        <table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"max-width:520px; background-color:#ffffff; border-radius:8px; box-shadow:0 1px 3px rgba(0,0,0,0.08);\">\n          <tr>\n            <td style=\"padding:20px 32px 14px 32px; border-bottom:1px solid #e5e7eb;\">\n              <span style=\"font-size:20px; font-weight:600; color:#3730a3; letter-spacing:-0.3px;\">IdeaL</span>\n            </td>\n          </tr>\n          <tr>\n            <td style=\"padding:24px 32px;\">\n              <h1 style=\"margin:0 0 16px 0; font-size:18px; font-weight:600; color:#111827; line-height:1.4;\">“{{idea_title}}” moved to {{stage_label}}</h1>\n              <p style=\"margin:0 0 20px 0; font-size:14px; color:#4b5563; line-height:1.5;\">{{actor_name}} moved it to <strong style=\"color:#111827;\">{{stage_label}}</strong>.</p>\n              {{#if public_note}}<div style=\"margin:0 0 20px 0; padding:10px 14px; border-left:3px solid #c7d2fe; background-color:#f8fafc; font-size:14px; color:#374151; line-height:1.5; white-space:pre-line;\">{{public_note}}</div>{{/if}}\n              <table role=\"presentation\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\">\n                <tr>\n                  <td style=\"border-radius:6px; background-color:#3730a3;\">\n                    <a href=\"{{url}}\" target=\"_blank\" style=\"display:inline-block; padding:12px 24px; font-size:14px; font-weight:500; color:#ffffff; text-decoration:none;\">View the idea</a>\n                  </td>\n                </tr>\n              </table>\n            </td>\n          </tr>\n          <tr>\n            <td style=\"padding:16px 32px 24px 32px; border-top:1px solid #e5e7eb;\">\n              <p style=\"margin:0; font-size:12px; color:#9ca3af; line-height:1.5;\">You're receiving this because you follow this idea. To stop these emails, turn off email notifications in IdeaL's preferences.</p>\n            </td>\n          </tr>\n        </table>\n      </td>\n    </tr>\n  </table>\n</body>\n</html>",
    "sample_data": {
      "idea_id": 12,
      "idea_title": "Seed library at Main Street",
      "actor_name": "Jordan Lee",
      "action_url": "/ideas/12",
      "url": "https://staff.example.org/ideal/ideas/12",
      "stage": "feasibility_review",
      "stage_label": "Feasibility Review",
      "public_note": "The Facilities team is looking at space and cost."
    },
    "is_active": true
  },
  {
    "code": "ideal-idea-decision",
    "name": "IdeaL: the panel decided",
    "description": "To an idea's followers when the review panel decides on it, with the panel's reasons",
    "subject_template": "The panel's decision on “{{idea_title}}”: {{outcome_label}}",
    "body_template": "The panel's decision on “{{idea_title}}”: {{outcome_label}}.{{#if stage_label}} It moves to {{stage_label}}.{{/if}}\n\n{{rationale}}",
    "body_template_html": "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"UTF-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n  <meta name=\"color-scheme\" content=\"light dark\">\n  <title>The panel's decision on “{{idea_title}}”</title>\n</head>\n<body style=\"margin:0; padding:0; background-color:#f5f5f5; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;\">\n  <table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"background-color:#f5f5f5;\">\n    <tr>\n      <td align=\"center\" style=\"padding:24px 16px;\">\n        <table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"max-width:520px; background-color:#ffffff; border-radius:8px; box-shadow:0 1px 3px rgba(0,0,0,0.08);\">\n          <tr>\n            <td style=\"padding:20px 32px 14px 32px; border-bottom:1px solid #e5e7eb;\">\n              <span style=\"font-size:20px; font-weight:600; color:#3730a3; letter-spacing:-0.3px;\">IdeaL</span>\n            </td>\n          </tr>\n          <tr>\n            <td style=\"padding:24px 32px;\">\n              <h1 style=\"margin:0 0 16px 0; font-size:18px; font-weight:600; color:#111827; line-height:1.4;\">The panel's decision: {{outcome_label}}</h1>\n              <p style=\"margin:0 0 20px 0; font-size:14px; color:#4b5563; line-height:1.5;\">On “{{idea_title}}”{{#if stage_label}}, which moves to <strong style=\"color:#111827;\">{{stage_label}}</strong>{{/if}}.</p>\n              {{#if rationale}}<div style=\"margin:0 0 20px 0; padding:10px 14px; border-left:3px solid #c7d2fe; background-color:#f8fafc; font-size:14px; color:#374151; line-height:1.5; white-space:pre-line;\">{{rationale}}</div>{{/if}}\n              <table role=\"presentation\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\">\n                <tr>\n                  <td style=\"border-radius:6px; background-color:#3730a3;\">\n                    <a href=\"{{url}}\" target=\"_blank\" style=\"display:inline-block; padding:12px 24px; font-size:14px; font-weight:500; color:#ffffff; text-decoration:none;\">View the idea</a>\n                  </td>\n                </tr>\n              </table>\n            </td>\n          </tr>\n          <tr>\n            <td style=\"padding:16px 32px 24px 32px; border-top:1px solid #e5e7eb;\">\n              <p style=\"margin:0; font-size:12px; color:#9ca3af; line-height:1.5;\">You're receiving this because you follow this idea. To stop these emails, turn off email notifications in IdeaL's preferences.</p>\n            </td>\n          </tr>\n        </table>\n      </td>\n    </tr>\n  </table>\n</body>\n</html>",
    "sample_data": {
      "idea_id": 12,
      "idea_title": "Seed library at Main Street",
      "actor_name": "Jordan Lee",
      "action_url": "/ideas/12",
      "url": "https://staff.example.org/ideal/ideas/12",
      "outcome": "approved",
      "outcome_label": "Approved",
      "stage_label": "Scoping & Planning",
      "rationale": "A strong fit with the strategic goals, at low cost."
    },
    "is_active": true
  },
  {
    "code": "ideal-idea-comment",
    "name": "IdeaL: new comment",
    "description": "To an idea's followers when someone comments on it",
    "subject_template": "{{actor_name}} commented on “{{idea_title}}”",
    "body_template": "{{comment_snippet}}",
    "body_template_html": "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"UTF-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n  <meta name=\"color-scheme\" content=\"light dark\">\n  <title>{{actor_name}} commented on “{{idea_title}}”</title>\n</head>\n<body style=\"margin:0; padding:0; background-color:#f5f5f5; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;\">\n  <table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"background-color:#f5f5f5;\">\n    <tr>\n      <td align=\"center\" style=\"padding:24px 16px;\">\n        <table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"max-width:520px; background-color:#ffffff; border-radius:8px; box-shadow:0 1px 3px rgba(0,0,0,0.08);\">\n          <tr>\n            <td style=\"padding:20px 32px 14px 32px; border-bottom:1px solid #e5e7eb;\">\n              <span style=\"font-size:20px; font-weight:600; color:#3730a3; letter-spacing:-0.3px;\">IdeaL</span>\n            </td>\n          </tr>\n          <tr>\n            <td style=\"padding:24px 32px;\">\n              <h1 style=\"margin:0 0 16px 0; font-size:18px; font-weight:600; color:#111827; line-height:1.4;\">{{actor_name}} commented on “{{idea_title}}”</h1>\n              <p style=\"margin:0 0 20px 0; font-size:14px; color:#4b5563; line-height:1.5;\">A new comment in the discussion:</p>\n              {{#if comment_snippet}}<div style=\"margin:0 0 20px 0; padding:10px 14px; border-left:3px solid #c7d2fe; background-color:#f8fafc; font-size:14px; color:#374151; line-height:1.5; white-space:pre-line;\">{{comment_snippet}}</div>{{/if}}\n              <table role=\"presentation\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\">\n                <tr>\n                  <td style=\"border-radius:6px; background-color:#3730a3;\">\n                    <a href=\"{{url}}\" target=\"_blank\" style=\"display:inline-block; padding:12px 24px; font-size:14px; font-weight:500; color:#ffffff; text-decoration:none;\">Read the discussion</a>\n                  </td>\n                </tr>\n              </table>\n            </td>\n          </tr>\n          <tr>\n            <td style=\"padding:16px 32px 24px 32px; border-top:1px solid #e5e7eb;\">\n              <p style=\"margin:0; font-size:12px; color:#9ca3af; line-height:1.5;\">You're receiving this because you follow this idea. To stop these emails, turn off email notifications in IdeaL's preferences.</p>\n            </td>\n          </tr>\n        </table>\n      </td>\n    </tr>\n  </table>\n</body>\n</html>",
    "sample_data": {
      "idea_id": 12,
      "idea_title": "Seed library at Main Street",
      "actor_name": "Jordan Lee",
      "action_url": "/ideas/12",
      "url": "https://staff.example.org/ideal/ideas/12",
      "comment_snippet": "We tried this at Lakeside last spring; happy to share what worked."
    },
    "is_active": true
  },
  {
    "code": "ideal-idea-routed",
    "name": "IdeaL: idea routed for review",
    "description": "To the members of the departments an idea is routed to for review",
    "subject_template": "“{{idea_title}}” was routed to {{departments}} for review",
    "body_template": "{{actor_name}} routed “{{idea_title}}” to {{departments}} for review.",
    "body_template_html": "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"UTF-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n  <meta name=\"color-scheme\" content=\"light dark\">\n  <title>“{{idea_title}}” was routed to {{departments}}</title>\n</head>\n<body style=\"margin:0; padding:0; background-color:#f5f5f5; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;\">\n  <table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"background-color:#f5f5f5;\">\n    <tr>\n      <td align=\"center\" style=\"padding:24px 16px;\">\n        <table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"max-width:520px; background-color:#ffffff; border-radius:8px; box-shadow:0 1px 3px rgba(0,0,0,0.08);\">\n          <tr>\n            <td style=\"padding:20px 32px 14px 32px; border-bottom:1px solid #e5e7eb;\">\n              <span style=\"font-size:20px; font-weight:600; color:#3730a3; letter-spacing:-0.3px;\">IdeaL</span>\n            </td>\n          </tr>\n          <tr>\n            <td style=\"padding:24px 32px;\">\n              <h1 style=\"margin:0 0 16px 0; font-size:18px; font-weight:600; color:#111827; line-height:1.4;\">An idea for {{departments}} to review</h1>\n              <p style=\"margin:0 0 20px 0; font-size:14px; color:#4b5563; line-height:1.5;\">{{actor_name}} routed “{{idea_title}}” to {{departments}} for review.</p>\n              \n              <table role=\"presentation\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\">\n                <tr>\n                  <td style=\"border-radius:6px; background-color:#3730a3;\">\n                    <a href=\"{{url}}\" target=\"_blank\" style=\"display:inline-block; padding:12px 24px; font-size:14px; font-weight:500; color:#ffffff; text-decoration:none;\">Open the review</a>\n                  </td>\n                </tr>\n              </table>\n            </td>\n          </tr>\n          <tr>\n            <td style=\"padding:16px 32px 24px 32px; border-top:1px solid #e5e7eb;\">\n              <p style=\"margin:0; font-size:12px; color:#9ca3af; line-height:1.5;\">You're receiving this because you review ideas for one of these departments. To stop these emails, turn off email notifications in IdeaL's preferences.</p>\n            </td>\n          </tr>\n        </table>\n      </td>\n    </tr>\n  </table>\n</body>\n</html>",
    "sample_data": {
      "idea_id": 12,
      "idea_title": "Seed library at Main Street",
      "actor_name": "Jordan Lee",
      "action_url": "/review/12",
      "url": "https://staff.example.org/ideal/review/12",
      "departments": "Facilities and Collections"
    },
    "is_active": true
  },
  {
    "code": "ideal-idea-assigned",
    "name": "IdeaL: responsible manager named",
    "description": "To the reviewer named an idea's responsible manager",
    "subject_template": "You're the responsible manager for “{{idea_title}}”",
    "body_template": "{{actor_name}} made you the responsible manager for “{{idea_title}}”.",
    "body_template_html": "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"UTF-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n  <meta name=\"color-scheme\" content=\"light dark\">\n  <title>You're the responsible manager for “{{idea_title}}”</title>\n</head>\n<body style=\"margin:0; padding:0; background-color:#f5f5f5; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;\">\n  <table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"background-color:#f5f5f5;\">\n    <tr>\n      <td align=\"center\" style=\"padding:24px 16px;\">\n        <table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"max-width:520px; background-color:#ffffff; border-radius:8px; box-shadow:0 1px 3px rgba(0,0,0,0.08);\">\n          <tr>\n            <td style=\"padding:20px 32px 14px 32px; border-bottom:1px solid #e5e7eb;\">\n              <span style=\"font-size:20px; font-weight:600; color:#3730a3; letter-spacing:-0.3px;\">IdeaL</span>\n            </td>\n          </tr>\n          <tr>\n            <td style=\"padding:24px 32px;\">\n              <h1 style=\"margin:0 0 16px 0; font-size:18px; font-weight:600; color:#111827; line-height:1.4;\">You're the responsible manager for “{{idea_title}}”</h1>\n              <p style=\"margin:0 0 20px 0; font-size:14px; color:#4b5563; line-height:1.5;\">{{actor_name}} named you its responsible manager: you see its review through.</p>\n              \n              <table role=\"presentation\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\">\n                <tr>\n                  <td style=\"border-radius:6px; background-color:#3730a3;\">\n                    <a href=\"{{url}}\" target=\"_blank\" style=\"display:inline-block; padding:12px 24px; font-size:14px; font-weight:500; color:#ffffff; text-decoration:none;\">Open the review</a>\n                  </td>\n                </tr>\n              </table>\n            </td>\n          </tr>\n          <tr>\n            <td style=\"padding:16px 32px 24px 32px; border-top:1px solid #e5e7eb;\">\n              <p style=\"margin:0; font-size:12px; color:#9ca3af; line-height:1.5;\">You're receiving this because you were named this idea's responsible manager. To stop these emails, turn off email notifications in IdeaL's preferences.</p>\n            </td>\n          </tr>\n        </table>\n      </td>\n    </tr>\n  </table>\n</body>\n</html>",
    "sample_data": {
      "idea_id": 12,
      "idea_title": "Seed library at Main Street",
      "actor_name": "Jordan Lee",
      "action_url": "/review/12",
      "url": "https://staff.example.org/ideal/review/12"
    },
    "is_active": true
  },
  {
    "code": "ideal-idea-hidden",
    "name": "IdeaL: idea hidden by a moderator",
    "description": "To an idea's author when a moderator hides it and chooses to tell them, with the reason",
    "subject_template": "A moderator hid your idea “{{idea_title}}”",
    "body_template": "A moderator hid your idea “{{idea_title}}”, so it no longer shows in IdeaL. Reason: {{reason_label}}.\n\nIf you have questions about it, contact the IdeaL team.",
    "body_template_html": "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"UTF-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n  <meta name=\"color-scheme\" content=\"light dark\">\n  <title>A moderator hid your idea “{{idea_title}}”</title>\n</head>\n<body style=\"margin:0; padding:0; background-color:#f5f5f5; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;\">\n  <table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"background-color:#f5f5f5;\">\n    <tr>\n      <td align=\"center\" style=\"padding:24px 16px;\">\n        <table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"max-width:520px; background-color:#ffffff; border-radius:8px; box-shadow:0 1px 3px rgba(0,0,0,0.08);\">\n          <tr>\n            <td style=\"padding:20px 32px 14px 32px; border-bottom:1px solid #e5e7eb;\">\n              <span style=\"font-size:20px; font-weight:600; color:#3730a3; letter-spacing:-0.3px;\">IdeaL</span>\n            </td>\n          </tr>\n          <tr>\n            <td style=\"padding:24px 32px;\">\n              <h1 style=\"margin:0 0 16px 0; font-size:18px; font-weight:600; color:#111827; line-height:1.4;\">Your idea was hidden</h1>\n              <p style=\"margin:0 0 20px 0; font-size:14px; color:#4b5563; line-height:1.5;\">A moderator hid “{{idea_title}}”, so it no longer shows in IdeaL. Reason: <strong style=\"color:#111827;\">{{reason_label}}</strong>. If you have questions about it, contact the IdeaL team.</p>\n            </td>\n          </tr>\n          <tr>\n            <td style=\"padding:16px 32px 24px 32px; border-top:1px solid #e5e7eb;\">\n              <p style=\"margin:0; font-size:12px; color:#9ca3af; line-height:1.5;\">You're receiving this because you submitted this idea. To stop these emails, turn off email notifications in IdeaL's preferences.</p>\n            </td>\n          </tr>\n        </table>\n      </td>\n    </tr>\n  </table>\n</body>\n</html>",
    "sample_data": {
      "idea_id": 12,
      "idea_title": "Seed library at Main Street",
      "actor_name": "Jordan Lee",
      "reason_label": "Unrelated or not applicable"
    },
    "is_active": true
  },
  {
    "code": "ideal-comment-hidden",
    "name": "IdeaL: comment hidden by a moderator",
    "description": "To a comment's author when a moderator hides it and chooses to tell them, with the reason",
    "subject_template": "A moderator hid your comment on “{{idea_title}}”",
    "body_template": "A moderator hid your comment on “{{idea_title}}”, so others no longer see it. Reason: {{reason_label}}.\n\n{{comment_snippet}}",
    "body_template_html": "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"UTF-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n  <meta name=\"color-scheme\" content=\"light dark\">\n  <title>A moderator hid your comment on “{{idea_title}}”</title>\n</head>\n<body style=\"margin:0; padding:0; background-color:#f5f5f5; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;\">\n  <table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"background-color:#f5f5f5;\">\n    <tr>\n      <td align=\"center\" style=\"padding:24px 16px;\">\n        <table role=\"presentation\" width=\"100%\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\" style=\"max-width:520px; background-color:#ffffff; border-radius:8px; box-shadow:0 1px 3px rgba(0,0,0,0.08);\">\n          <tr>\n            <td style=\"padding:20px 32px 14px 32px; border-bottom:1px solid #e5e7eb;\">\n              <span style=\"font-size:20px; font-weight:600; color:#3730a3; letter-spacing:-0.3px;\">IdeaL</span>\n            </td>\n          </tr>\n          <tr>\n            <td style=\"padding:24px 32px;\">\n              <h1 style=\"margin:0 0 16px 0; font-size:18px; font-weight:600; color:#111827; line-height:1.4;\">Your comment was hidden</h1>\n              <p style=\"margin:0 0 20px 0; font-size:14px; color:#4b5563; line-height:1.5;\">A moderator hid your comment on “{{idea_title}}”, so others no longer see it. Reason: <strong style=\"color:#111827;\">{{reason_label}}</strong>. If you have questions about it, contact the IdeaL team.</p>\n              {{#if comment_snippet}}<div style=\"margin:0 0 20px 0; padding:10px 14px; border-left:3px solid #c7d2fe; background-color:#f8fafc; font-size:14px; color:#374151; line-height:1.5; white-space:pre-line;\">{{comment_snippet}}</div>{{/if}}\n              <table role=\"presentation\" cellspacing=\"0\" cellpadding=\"0\" border=\"0\">\n                <tr>\n                  <td style=\"border-radius:6px; background-color:#3730a3;\">\n                    <a href=\"{{url}}\" target=\"_blank\" style=\"display:inline-block; padding:12px 24px; font-size:14px; font-weight:500; color:#ffffff; text-decoration:none;\">View the idea</a>\n                  </td>\n                </tr>\n              </table>\n            </td>\n          </tr>\n          <tr>\n            <td style=\"padding:16px 32px 24px 32px; border-top:1px solid #e5e7eb;\">\n              <p style=\"margin:0; font-size:12px; color:#9ca3af; line-height:1.5;\">You're receiving this because you wrote this comment. To stop these emails, turn off email notifications in IdeaL's preferences.</p>\n            </td>\n          </tr>\n        </table>\n      </td>\n    </tr>\n  </table>\n</body>\n</html>",
    "sample_data": {
      "idea_id": 12,
      "idea_title": "Seed library at Main Street",
      "actor_name": "Jordan Lee",
      "action_url": "/ideas/12",
      "url": "https://staff.example.org/ideal/ideas/12",
      "reason_label": "Spam or advertising",
      "comment_snippet": "Visit my shop for the best deals on seeds."
    },
    "is_active": true
  }
]$templates$::jsonb) AS t (
        code text, name text, description text, subject_template text,
        body_template text, body_template_html text, sample_data jsonb,
        is_active boolean)
ON CONFLICT (code) DO NOTHING;

COMMIT;
