# Permissions

IdeaL checks Odo permissions instead of the prototype's `User.role`.
They are installed in Odo's database with their grants by the sqitch
project in
[`src/sqitch/odo-registration`](../src/sqitch/odo-registration) and
named in code in `src/rust/ideal/src/perms.rs`, with unit tests keeping
the two in step. This page maps the
prototype's endpoints onto them; endpoint rows refer to
[`prototype-reference/api.md`](prototype-reference/api.md).

## Roles

| Odo role | Prototype role (shown as) | Assigned |
|---|---|---|
| `ideal-user` | `EMPLOYEE` (Employee) | All staff: a SAML default role, installed by the same project (`authz.saml_default_role`, TODO Q17); also by hand in odo-admin for non-SAML users |
| `ideal-reviewer` | `SUPERVISOR` (Manager) | odo-admin by hand, plus department membership in IdeaL's admin |
| `ideal-director` | `MANAGER` (Director) | odo-admin by hand |
| `ideal-admin` | `SITE_ADMIN` (Site admin) | odo-admin by hand |

Every grant is `min_depth` 0 and every check is made at the root org
unit, so a role held anywhere in the tree applies everywhere, as the
prototype's roles do. Each role holds everything the one below it holds,
so a user needs only one. The UI keeps the prototype's labels, Manager
and Director.

**Department scope** (TODO Q5): `ideal.review.access` lets a reviewer
into the review workspace, but only for ideas routed to a department
they're a member of. Membership is IdeaL data (`department_member`).
`ideal.review.manage` (directors) covers every idea.

## Permissions

| Permission | user | reviewer | director | admin | Covers |
|---|:---:|:---:|:---:|:---:|---|
| `odo.auth.session` | ✓ | ✓ | ✓ | ✓ | Sign in |
| `ideal.access` | ✓ | ✓ | ✓ | ✓ | Browse, search and read ideas (not hidden ones), their comments, public timeline and attachments; own preferences; the notification inbox |
| `ideal.idea.write` | ✓ | ✓ | ✓ | ✓ | Submit; edit own idea while in intake; withdraw own idea while Submitted; support, follow, comment, edit and delete own comments; attach files to own idea |
| `odo.asset.ideal.read` | ✓ | ✓ | ✓ | ✓ | Read IdeaL's files from odo-asset |
| `odo.asset.ideal.write` | ✓ | ✓ | ✓ | ✓ | Upload idea attachments to odo-asset |
| `ideal.review.access` | | ✓ | ✓ | ✓ | Review queue (own departments); for ideas routed to own departments: private discussion, history, feasibility summary, scoping plan, send Feasibility Review → Panel Review, public notes |
| `ideal.review.manage` | | | ✓ | ✓ | Intake queue and all queues; every idea's workspace; assign, route, co-review, responsible manager, return to intake, reopen a launched or closed idea; every stage change in the transition table, and closing; panel decisions; implementation pathway; tracking fields and priority; edit any idea, remove any attachment |
| `ideal.moderate` | | | ✓ | ✓ | Hide and restore ideas and comments; see hidden ones (TODO Q1) |
| `ideal.reference.admin` | | | | ✓ | Categories (and their covers), departments, department members |
| `odo.asset.ideal.category.write` | | | | ✓ | Upload category cover images to odo-asset |
| `odo.auth.user.read` | | | | ✓ | Search Odo's users when adding department members |
| `ideal.settings.admin` | | | | ✓ | Settings |

No role holds `odo.notify.send`: IdeaL's service sends notifications as
`odo-notify-service` (TODO Q10).

## Prototype gates

The prototype's gates (`api.md`, Conventions) map as follows. Where the
prototype let a lower role do something, the change is listed.

| Prototype gate | Becomes |
|---|---|
| AUTH (any signed-in user) | `ideal.access` for reads, `ideal.idea.write` for writes |
| VISIBLE (private ideas) | Private ideas are after v1; hidden ideas need `ideal.moderate` |
| REVIEW (Manager and up) | `ideal.review.access` |
| DEPT (Director, or a Manager of a routed department) | `ideal.review.access` plus membership, or `ideal.review.manage` |
| MGR (Director and up) | `ideal.review.manage`, or `ideal.moderate` for moderation |
| ADMIN (Site admin) | `ideal.reference.admin` or `ideal.settings.admin` |

Changes from the prototype:

- **Panel meetings and membership** were editable by any Manager; they
  are after v1 (TODO Q1).
- **Status notes** were readable by anyone for any idea, including
  private and hidden ones; IdeaL serves them with the idea, under the
  idea's own visibility.
- **User directory and user admin** (`/users`) move to odo-admin; the
  department member picker uses `odo.auth.user.read` (TODO Q14).
- **Moderation** keeps the prototype's Director-and-up gate; permanent
  deletion (Site admin) is not in v1.

## Endpoints

Every handler checks exactly one permission first, at the root org unit.

| Endpoint | Permission | Notes |
|---|---|---|
| `me/get` | `ideal.access` | The caller's uuid, name, the IdeaL permissions they hold, their preferences |
| `me/preferences/update` | `ideal.access` | The caller's own preferences only |
| `settings/get` | `ideal.access` | |
| `settings/update` | `ideal.settings.admin` | Takes the `updated_at` read; 409 `SETTINGS_CHANGED` if stale |
| `category/list`, `goal/list` | `ideal.access` | |
| `idea/list` | `ideal.access` | Never withdrawn ideas; hidden ones only with `include_hidden` and `ideal.moderate` |
| `idea/get` | `ideal.access` | 404 for withdrawn ideas, and for hidden ones without `ideal.moderate` |
| `idea/similar` | `ideal.access` | Never hidden or withdrawn ideas |
| `idea/create` | `ideal.idea.write` | |
| `idea/update` | `ideal.idea.write` | Its author while Submitted (else 409 `IDEA_LOCKED`), or `ideal.review.manage` at any time; takes the `updated_at` read (409 `IDEA_CHANGED`) |
| `idea/withdraw` | `ideal.idea.write` | Its author, while Submitted |
| `idea/support`, `idea/follow` | `ideal.idea.write` | The caller's own support or follow |
| `comment/list` | `ideal.access` | Hidden comments' text only with `ideal.moderate` |
| `comment/create` | `ideal.idea.write` | |
| `comment/update`, `comment/delete` | `ideal.idea.write` | Its author only |
| `attachment/add`, `attachment/remove` | `ideal.idea.write` | As `idea/update`; the file must be the caller's own upload to `ideal/ideas` |
| `idea/timeline` | `ideal.access` | Public progress: stages, panel outcomes and rationale, pathway, public notes |
| `department/list` | `ideal.review.access` | |
| `review/queue` | `ideal.review.access` | `scope: mine`; `intake` and `all` need `ideal.review.manage` |
| `review/get`, `review/history`, `review/message/list`, `review/message/create` | `ideal.review.access` | And the workspace: a member of a routed department, or `ideal.review.manage` |
| `review/feasibility/save`, `review/scoping/save`, `review/note/add` | `ideal.review.access` | And the workspace; removing a note: its author or a director |
| `review/transition` | `ideal.review.access` | And the workspace; each move names who may make it (`workflow.rs`): a reviewer sends Feasibility Review to the panel, directors make every other move |
| `review/route`, `review/manager`, `review/tracking`, `review/panel-decision` | `ideal.review.manage` | |
| `idea/hide`, `idea/restore`, `comment/hide`, `comment/restore` | `ideal.moderate` | A reason from the list to hide (a note too for `other`); 409 `ALREADY_HIDDEN`, `NOT_HIDDEN` (TODO Q31) |
| `category/create`, `category/update` | `ideal.reference.admin` | Covers must be images uploaded to `ideal/categories`; an update takes the `updated_at` read (409 `CATEGORY_CHANGED`); 409 `CATEGORY_EXISTS` (TODO Q33) |
| `department/create`, `department/update` | `ideal.reference.admin` | As categories: `DEPARTMENT_CHANGED`, `DEPARTMENT_EXISTS` |
| `department/member/add`, `department/member/remove` | `ideal.reference.admin` | Any active Odo user (TODO Q34); removing one clears them as manager where no reviewing department keeps them |

Notifications need no permission of the caller's: the service sends them
as `odo-notify-service` (TODO Q10).
