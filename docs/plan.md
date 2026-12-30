# IdeaL on Odo

IdeaL is KCLS's staff idea portal: staff submit ideas, discuss and
support them, and follow each one through a review workflow
(feasibility, criteria panel, scoping, implementation) to an outcome.
This repository rebuilds the prototype (`../ideal-prototype`, Express +
Prisma + React) from scratch as a native Odo application, modelled on
Current (`../current`) and PAT-v2 (`../pat-odo-migration-temp`).

This file is the tracker and the design: where things stand, what's
next, the decisions (Q numbers) and the reasons. Code and SQL comments
cite a decision as `TODO Qn`, from when the tracker was `TODO.md`. The
next decision is Q59.

- `docs/prototype-reference/`: the prototype inventoried with
  `file:line` citations: `api.md`, `domain-logic.md` (workflow, access
  rules, algorithms, and the business process from KCLS's own
  documents), `integrations.md`, `ui.md`. Check a claim against the
  prototype's source before relying on it.
- `docs/permissions.md`: roles, permissions and what each endpoint
  needs.
- odo-deploy's `APP-DEV.md`: the guide to building and porting Odo
  apps, revised as this port teaches us things. Its sections on
  adopting a live database, cutover and parity don't apply.
- Git-ignored `*.local.md` files hold what can't be public yet.

## Where things stand

- **The API, schema and Odo registration: v1 is done.** Submitting,
  search, discussion, the review workflow, notifications, admin and
  moderation, with unit, pgTAP and integration suites. Deployed on dev.
- **The current UI (`src/ui/ideal`, `/ideal`): v1 is done.** Staff,
  review, admin, moderation, and four themes (light, high contrast,
  dark, the device's). On dev. It gets fixes only: the next UI replaces
  it.
- **The next UI (`src/ui/ideal-next`, `/ideal-next`): the staff side is
  done and on dev.** Review, admin and moderation are next; see "The
  next UI".
- **Release:** the build is rehearsed; v1.0.0 waits on an Odo release
  and the public repository. See "Release".
- **Repository:** the work began in a private migration repository
  (`kcls/ideal-odo-migration`), which keeps its history; the public
  `kcls/ideal` starts from a single commit of its tree.

## Needs a decision

1. **Which UI v1.0.0 ships.** The current UI now, with the next one
   replacing it in a later release; or v1.0.0 waits until the next UI
   covers everything.
2. **High contrast in the next UI.** Q54 left the warm theme and High
   contrast (Q51) behind "for now". The choices: add High contrast to
   odo-ui-shell, for every Odo UI; add it to IdeaL's own stylesheet; or
   go without it.

## The next UI

`src/ui/ideal-next` (`ui-ideal-next`, served at `/ideal-next`) is built
from odo-ui-shell (Q53-Q58). Once it covers everything the current UI
does, it takes `src/ui/ideal`'s name and `/ideal`. Until then, new UI
work goes into it, and `src/ui/ideal` gets fixes only.

How it differs from the current UI:

- The shell's frame: a side bar (Ideas, My ideas, Share an idea), the
  top bar's global search, the bell, and settings pages (Q55, Q58).
- The shell's Odo theme, light and dark, with the stage colours as
  tokens (Q54).
- `src/odo` is odo-ui-shell's core, synced by `scripts/sync-odo-core.sh`
  (at the shell's 22271ea) and never edited here: a change to it goes
  into the shell first. It calls odo-org, odo-notify and odo-asset
  itself, so the vendored core's gaps (`src/ui/ideal/src/core`) go away.
- Permissions are asked of odo-auth at the root (`requirePerm`,
  `usePerm`), where the current UI reads `me/get`'s list.
- The area of impact is the shell's location picker (Q57).

**Done, on dev at `/ideal-next/`:** the feed (cards, search, filters,
sorts, paging); an idea's page (support, follow, progress, timeline,
attachments, comments with replies, edit and withdraw); sharing and
editing an idea (similar ideas, area of impact, goals, files); My ideas
(Submitted and Following); the bell; settings (display, accessibility,
the email preference). Unit tests (with the stage colours' contrast) and
the smoke tests in `tests/e2e/tests/next/` pass.

**To do before it replaces the current UI:**

- [ ] Review: the queue (Q42), and an idea's workspace with its tabs
      (Q43): the moves, the panel decision, routing, the manager,
      tracking, public notes (Q28), the feasibility summary, the scoping
      plan, private discussion, history. The refusal for another team's
      workspace (Q44). Review in the side bar.
- [ ] Moderation: hiding and restoring ideas and comments, with the
      reasons and the author's notice (Q31, Q32); what moderators see of
      hidden content; the feed's Include hidden (Q37, Q56).
- [ ] Admin: categories with covers, departments and members, settings
      (Q47). Admin in the side bar.
- [ ] Directors' edits of any idea (Q7): the edit page follows the API's
      `can_edit`, but no one has tried it as a director yet.
- [ ] High contrast, or not ("Needs a decision", 2).
- [ ] Smoke tests for each part in `tests/e2e/tests/next/`, and a
      headless walk-through as each role.
- [ ] CI's `ui-next` job is off (`if: false`). Turning it back on needs
      `actions/checkout@v6` (6.0.3 or later) for odo-ui-shell, whose
      repository uses SHA-256 object ids, which v4 can't fetch; and read
      access to `kcls/odo-ui-shell`, if that repository is private.

**The switch:**

- [ ] Delete `src/ui/ideal`, `k8s/services/ui-ideal` and the current
      UI's smoke tests. Move `src/ui/ideal-next` to `src/ui/ideal` and
      its service to `ui-ideal` at `/ideal` (`IDEAL_BASE_PATH`, the
      Dockerfile's placeholder, `service-map.yaml`,
      `k8s/kustomization.yaml`); `/ideal-next` goes.
- [ ] Follow it through `generate-openapi.sh` (`UIS`), `run-tests.sh
      --ui`, CI's UI jobs, the release (four images back to three),
      `tests/e2e` (`signInNext` becomes `signIn`), the README and
      `CLAUDE.md`. odo-deploy needs nothing if the service keeps the
      name `ui-ideal`.

## Release

- [ ] An Odo release with O1, O2 and ODO-99 (Q49): odo's
      `chore/release-3.3-prep`, tagged `v3.3.0-dev1` so far (yours).
      IdeaL's crates pin odo v3.2.0 (`Cargo.toml`); moving the pin to the
      release also brings odo-service's request-tracing fix.
- [ ] The public `kcls/ideal`, from the single-commit seed (yours).
- [ ] `v1.0.0-rc1` there, tried on sjora-dev (Q48, Q50). odo-deploy's
      IdeaL changes are committed on its `feature/IDL-1-ideal-sjora-dev`
      and pushed once the images exist: sjora-dev's `ideal`, `ui-ideal`
      and `ideal-migrate`, an `ideal` Application, `bump-images.sh
      --ideal`, and `ODO_DATABASE_URL` for the migrate Job, which also
      deploys IdeaL's Odo registration.
- [ ] `v1.0.0`; stage and production copy sjora-dev.

What a release publishes, the Odo it needs and what a site provides:
README, "Releases".

## Odo platform work

Odo's repository, yours to approve. O1, O2, O5 and O6 are on odo's
`chore/release-3.3-prep` (from `v3.3.0-dev1`).

- **O1. odo-asset's directory permissions.** `files/delete` needs the
  directory's write permission (Q18), `files/get` omits unreadable
  files, and responses are `private`. Follow-up: a delete permission per
  directory, separate from upload.
- **O2. A per-app inbox.** odo-notify's `inbox/list`, `mark-all-read`
  and `dismiss-all` take an optional `source_service`. IdeaL sends and
  reads with `"ideal"`; Current's bell does the same with `"current"`
  on Current's `feat/CRT-XXX-scope-notify-inbox` (bf261ab, not in a
  release branch yet).
- **O3. `odo.notify.send` is all-or-nothing.** IdeaL sends as a service
  account instead (Q10).
- **O4. The routing registry** that Odo's `CLAUDE.md` points to isn't in
  Odo's README. IdeaL claims `/api/v1/ideal`, `/ideal` and
  `/ideal-next`.
- **O5. Default roles for SAML sign-ins** (Q17, ODO-99): roles every SAML
  user gets at their working locations. IdeaL's Odo registration
  installs `ideal-user` as one; no site has default roles yet. sjora-dev
  gets `ideal-user` when IdeaL's registration is deployed there (Q50).
- **O6. The root org unit's time zone** (Q23): odo's `016_root_timezone`
  (deploy-time variable `root_timezone`, default America/Los_Angeles).
- odo-notify's spec gives `inbox/mark-read` and `inbox/dismiss` a body
  of `{id}`, but they read `{delivery_id}`: `inbox.rs` and
  `delivery_admin.rs` each have a `DeliveryIdRequest`, and the spec
  keeps one. Renaming one fixes it; odo-ui-shell's client sends
  `delivery_id`.
- odo's UI core, vendored in `src/ui/ideal`, drops each org unit's
  `uuid` from its tree and allows only two upload entity types, so the
  current UI calls odo-org and odo-asset directly. Moot once the next UI
  replaces it.
- odo's `011` verify fails on a database at `014` or later (`014`
  deletes the role `011`'s verify checks for).
- Current's `CLAUDE.md` says a trigger blocks hard deletes; its schema
  has none (Odo's does).

## Goals

- A native Odo app: a Rust service on `odo-service`/`odo-client`, its
  own Postgres database, and Odo's platform APIs for identity, org
  structure, files and notifications.
- **All org unit data comes from odo-org** (Q6), unless there's a good
  reason not to, which we discuss first. The one exception so far is
  departments (Q5): they are review teams, not places.
- **A new database, designed fresh.** The prototype never ran live, so
  there is no data to carry over and no cutover.
- **The MVP is the idea lifecycle, made transparent:** submitting,
  finding, discussing, reviewing and tracking ideas to an outcome. KCLS's
  launch post says what it's for: staff can "search and see whether an
  idea has already been submitted and what the outcome was"
  (`domain-logic.md` §7.0).
- Fix the prototype's bugs and access gaps as we go.

## Scope

**In v1:**

- Sign-in through Odo; the app's shell and themes.
- Submit, edit and withdraw ideas (the streamlined form, area of impact
  from odo-org, strategic goals, attachments, similar ideas).
- The feed with search, filters and sorts; an idea's page with support
  (support-only voting, Q3), follows and one-level comment threads.
- The full review workflow: intake, routing to one or more departments,
  a responsible manager and a 14-day due date, private discussion, the
  feasibility summary, the panel decision with criteria scores, the
  scoping plan, the implementation pathway, launch and close, public
  notes and the timeline, the audit history.
- Notifications by email and in-app.
- Admin: categories (with covers), departments and members, settings.
- Light moderation (Q1, Q31): directors hide or restore an idea or
  comment, with a reason and an audit entry; the author may be told
  (Q32).

**After v1**, roughly in order of value:

1. Panel meetings and agendas, panel membership.
2. Due-date and panel reminders, digests (the first background jobs).
3. Reports and analytics: counts, charts, drill-down, CSV export.
4. A "heat" or trending sort.
5. Find and merge duplicates.
6. A moderation queue, staff reporting, and auto-moderation and
   sentiment (Azure AI), on top of v1's hide and restore.
7. Challenges, with head-to-head matchups and analytics.
8. News.
9. Points, a leaderboard, badges and levels.
10. Smaller items: volunteers, comment upvotes, comment attachments,
    private ideas, drafts, per-idea covers and stock photo search, an
    editor for the form's help text (v1 keeps it in i18n strings), tags,
    view counts, sharing and RSS.

## Naming

| Thing | Name |
|---|---|
| App short name | `ideal` (shown as "IdeaL") |
| API service and crate | `ideal`, `src/rust/ideal/`, paths `/api/v1/ideal/...` |
| UI services | `ui-ideal`, `src/ui/ideal/`, at `/ideal` (`IDEAL_BASE_PATH`); `ui-ideal-next`, `src/ui/ideal-next/`, at `/ideal-next` (`IDEAL_NEXT_BASE_PATH`) |
| Database, role, sqitch projects | `ideal` / `ideal` / `ideal` (core), `ideal-demo` (demo data), `ideal-odo` (the Odo registration, in odo's database) |
| Migrate image | `ideal-migrate` |
| Odo roles | `ideal-user`, `ideal-reviewer`, `ideal-director`, `ideal-admin` |
| Permissions | `ideal.<area>.<verb>` |
| Notification templates | `ideal-<event>` |
| Asset directory | `ideal` (`odo.asset.ideal.read` / `.write`) |
| NodePort (dev) | 30052 (Odo uses 30040-30046, Current 30048, PAT 30050) |
| Jira key | `IDL` |

## Repository layout

The same as Current and PAT (`APP-DEV.md` §4); `CLAUDE.md` maps it.
Both UIs use Vite, React Router 8 data routers, Tailwind 4, shadcn/ui on
`radix-ui` and react-i18next, **not** Current's MUI. `src/ui/ideal` was
built from PAT's UI, with odo's framework-free UI core vendored
(`src/core/VENDORED.md`) and the prototype's top bar (Q35).
`src/ui/ideal-next` was built from odo-ui-shell (see "The next UI").

## Database

- Its own Postgres database, created by hand with a non-superuser owner,
  as Current's is. Schema in sqitch (`src/sqitch/core`), demo data in
  `src/sqitch/demo-data`, test rows in `tests/fixtures/*.sql`, pgTAP in
  `tests/db/`.
- Integer identity primary keys (Current's convention). They also suit
  odo-notify, whose `source_entity_id` is an integer.
- Everything lives in the `ideal` schema, as Current's lives in
  `incidents`.
- Every reference to Odo data is a uuid with no foreign key: users
  (`*_uuid`, `*_by`) and org units. Names come from odo-auth's
  `user/name-batch` and labels from odo-org's `unit/label-batch`, at
  read time. Nothing else about a unit is copied: an idea's area of
  impact is one unit uuid, where the root means system-wide, and
  filtering by an area expands it to its descendants through odo-org.
- Soft deletes (`deleted_at`) on ideas, comments and attachments; the
  service never deletes them. There is no trigger blocking hard deletes,
  because the test fixtures need to reset rows.
- Enumerations are TEXT with a CHECK (Current's convention), the same
  strings the API uses.
- `pg_trgm` (a trusted extension, so the app's owner can create it) for
  similar ideas, and a generated `tsvector` for search.
- Times are `timestamptz`. Due dates and "today" use the organisation's
  time zone (Q23), not UTC.

The tables (`src/sqitch/core/deploy/001_schema.sql` is the source):

| Table | Holds |
|---|---|
| `idea` | title, summary, details, problem/opportunity, beneficiary, category, area of impact (one org unit uuid; the root is system-wide), author uuid, stage, implementation path, responsible manager uuid, feasibility due date, next-step date, target dates, timestamps, soft-delete and hide fields, search vector |
| `idea_goal` | idea ↔ strategic goal |
| `category` | name, description, cover image (asset uuid), sort order, active |
| `strategic_goal` | KCLS's four goals, seeded |
| `department`, `department_member` | review teams ideas are routed to, and their members (user uuids) |
| `idea_routing` | idea ↔ department, primary flag, who routed it |
| `idea_support`, `idea_follow` | one per user per idea |
| `comment` | one reply level, edit and hide fields |
| `attachment` | idea, odo-asset file uuid, name, type, size, uploader |
| `review_message` | the private reviewer thread |
| `feasibility_summary`, `scoping_plan` | one per idea |
| `panel_decision` | outcome, rationale, six criteria scores, decided by and when (history) |
| `status_note` | public notes on the idea's timeline |
| `idea_event` | the audit trail: every stage change, routing, assignment and edit |
| `setting` | key/value app settings (SLA days, due-soon days, panel default day) |
| `user_pref` | per-user preferences (email notifications on or off) |

## Identity, roles and permissions

- **odo-auth does all authentication** (SSO through SAML). The
  prototype's sign-up, passwords and user screens are dropped (Q14).
  Roles are assigned in odo-admin; `ideal-user` comes to every SAML user
  as a SAML default role (Q17).
- **Roles:** the prototype's four, renamed to what they're called on
  screen. Each grant is `min_depth` 0 and every check is made at the
  root org unit, as PAT does.

  | Prototype (shown as) | Odo role | Assigned |
  |---|---|---|
  | EMPLOYEE (Employee) | `ideal-user` | SAML default role: all staff |
  | SUPERVISOR (Manager) | `ideal-reviewer` | odo-admin, plus membership of one or more departments in IdeaL |
  | MANAGER (Director) | `ideal-director` | odo-admin |
  | SITE_ADMIN (Site admin) | `ideal-admin` | odo-admin |

- **Department scope stays in IdeaL** (Q5). The role grants the
  capability ("can work in the review workspace"); membership of a
  department, kept in IdeaL, grants the scope ("for ideas routed to
  these departments"). Departments are review teams, not places, so they
  don't belong in the shared org tree, where they'd appear in every
  app's location pickers. Odo can't list a role's holders, so members
  are picked through `user/search`.
- The permissions and what each endpoint needs: `docs/permissions.md`.
- **A small profile:** no copy of names, emails or roles; a `user_pref`
  row per user who has changed a preference.

## API

Odo style, as `APP-DEV.md` §7 describes: `POST
/api/v1/ideal/<noun>/<verb>`, snake_case bodies, Odo's error envelope
with stable codes, flattened `Page`/`Sort` with allow-listed sort keys,
`{rows, total}` lists, utoipa on everything, a committed
`openapi/ideal.json` with a CI drift gate, and optimistic concurrency
(`updated_at`) on shared records. Each handler checks exactly one
permission first. Integration tests cover every endpoint.

## The idea workflow

The stages are KCLS's Technology Innovation Workflow (`domain-logic.md`
§7.0), as the prototype has them:

```
Submitted ─assign─▶ Feasibility Review ─send (needs summary)─▶ Panel Review
Panel Review ─decision─▶ Scoping & Planning | Revisions Requested | Closed (3 kinds)
Revisions Requested ─resubmit─▶ Feasibility Review or Panel Review
Scoping & Planning ─pathway─▶ Implementation ─▶ Launched
```

A transition table (Q4) replaces the prototype's "a Director can move
anything anywhere". Each stage lists the next steps it allows. Directors
can also return an idea to intake, or close it, from any open stage,
with a reason, and reopen a launched or closed idea to intake (Q24).
Every change writes an `idea_event`, can carry a public note, and
notifies followers. Re-entering Feasibility Review resets the due date
(Q15).

## Notifications (odo-notify)

- **Email and in-app**, through seven templates in IdeaL's Odo
  registration (`ideal-idea-stage`, `ideal-idea-decision`,
  `ideal-idea-comment`, `ideal-idea-routed`, `ideal-idea-assigned`, and
  the moderation notices `ideal-idea-hidden` and `ideal-comment-hidden`,
  Q32). Admins can edit their text in odo-admin.
- **Who gets what** (Q30): followers get stage changes, panel outcomes
  and new comments; authors auto-follow their own ideas, and commenters
  what they comment on. The responsible manager gets an assignment,
  department members a routing.
- **Sent by IdeaL's service, not the user** (Q10). Odo forwards the
  caller's JWT, so if users sent notifications, every role would need
  `odo.notify.send`, which is all-or-nothing (O3). Instead, IdeaL
  enqueues as the `odo-notify-service` account, as Current's background
  job does.
- **Email opt-out** is IdeaL's own preference, because odo-notify has
  none. In-app always goes through.
- **Sent after the change commits**, in the background and best-effort
  (Q29), as Current does.
- **The inbox is scoped per app** (O2): IdeaL sends with
  `source_service` "ideal", and its bell reads the inbox with it.

## Files (odo-asset)

The browser uploads to odo-asset directly, into the `ideal` directory.
IdeaL stores the file uuid, and checks that the caller uploaded it,
before attaching it to an idea (Current's pattern). v1 attachments are
idea attachments only (no comment attachments, no private review
files), so every file is readable by every staff member, which the
single directory permission handles. It relies on odo-asset's directory
permission checks (O1, Q2). There is no image resizing in Odo: category
covers are uploaded once by an admin, and the UI scales them with CSS.

## Search and similar ideas

- Feed search: Postgres full-text search (`websearch_to_tsquery`), plus
  filters (category, stage, area of impact, mine, following) and sorts,
  all kept in the URL (Q21, Q37).
- Similar ideas while typing a title: `pg_trgm` similarity on titles
  (Q22). That replaces the prototype's word-by-word `ILIKE`.

## UI screens (v1)

The current UI has them all; the next UI keeps the same paths (with My
ideas' tabs and the settings sections as nested routes).

| Route | Who | Notes |
|---|---|---|
| `/` | all | The feed: search, filters, sort, cards (cover, title, summary, category, stage, department, supporters, comments) |
| `/ideas/new`, `/ideas/:id/edit` | all (own) / director | The form with similar ideas, area of impact, goals and attachments |
| `/ideas/:id` | all | Fields, attachments, stage, the public timeline, support, follow, comments; hide and restore for moderators |
| `/my-ideas` | all | Submitted and Following |
| `/review` | reviewer+ | Queues: intake (director), my departments, all (director), panel; due and overdue flags |
| `/review/:id/...` | reviewer+ (scoped) | Workspace tabs as routes: overview and actions, feasibility, scoping, private discussion, history |
| `/admin/...` | admin | Categories, departments, settings |
| (everywhere) | all | The bell; preferences and the theme |

Plus i18n for every string, deep links, `requirePerm` route middleware
mirroring the API, accessibility fixes (`ui.md` §5 lists the
prototype's gaps), and dates in the organisation's time zone through
`Intl`.

## Background jobs

None in v1 (Q1). The first, after v1, are the reminders. They'll follow
PAT's pattern: off unless `IDEAL_JOBS_ENABLED=true`, a database lock so
only one replica runs each job, and a panic in one tick doesn't stop
the loop.

## Deployment

As Current: `service-map.yaml` (services `ideal`, `ui-ideal`,
`ui-ideal-next`; image `ideal-migrate`), k8s manifests per service
(deployment, NodePort, HTTPRoutes in `default`, JWT SecurityPolicy), the
migrate image as an ArgoCD PreSync Job, `release-build.yml` publishing
to ghcr. A site in odo-deploy gets its own ArgoCD Application for IdeaL
(Q50). IdeaL has no public (unauthenticated) routes in v1.

## Testing

Unit tests in the crate (the transition table, due dates, search query
building, validation) and in each UI (vitest). An integration suite
against the dev cluster, with per-role test users (`e2e.ideal.*`,
pinned `e2e00000-…04xx` uuids; Current uses `02xx`, PAT `03xx`) in
`tests/fixtures/odo-registration/`. pgTAP for the schema. Playwright
smoke tests of each UI part (`tests/e2e`), not exhaustive, since the
integration suite covers the rules; a headless walk-through of each
screen as each role before a UI review. `scripts/run-tests.sh` runs
them all.

## Bug-fix policy

There's no live prototype and no users yet, so `APP-DEV.md`'s
"any visible change is a decision" applies to the **design**, not to
compatibility. A change from the prototype that users would notice is
a decision below. Fixes for the prototype's bugs and access gaps
(`ui.md` §5, and the git-ignored `findings.local.md`) go in without one.

## Decisions

| Q | Decision |
|---|---|
| Q1 | v1 adds light moderation: directors hide or restore an idea or comment, with a reason and an audit entry. Panel meetings and agendas, reminder emails and reports wait until after v1 |
| Q2 | Fix O1 (odo-asset's directory permission checks) and O2 (one inbox shared by all apps) in Odo; IdeaL pins the Odo release that includes them |
| Q3 | Voting is support-only: one support per person per idea, shown as a count. The prototype: up/down with a net score |
| Q4 | Stage changes follow a transition table. Directors can also return an idea to intake, or close it, from any open stage, with a reason. The prototype lets directors move an idea anywhere |
| Q5 | Departments are review teams kept in IdeaL, with members by user uuid. `ideal-reviewer` grants the capability and membership grants the scope. The one exception to Q6: review teams are not org units (they are not places, and would appear in every app's location pickers). The prototype: the same, with app-owned users |
| Q6 | All org unit data comes from odo-org, whatever the prototype holds, unless there is a good reason not to (to be discussed; Q5 is the one so far). Labels may differ from the prototype's. An idea's area of impact is one org unit uuid: the root means system-wide, a Region unit a region, any unit below a single location; its label, type and place in the tree come from odo-org, and IdeaL stores nothing else about it. The prototype's `regions_and_libraries.csv` (70 entries, 10 regions, its own `LibraryLocation` table) is not used; 11 of its entries are service-center functions that aren't org units |
| Q7 | Authors edit their idea until it leaves intake, and can withdraw it (soft delete) while it is Submitted. Directors edit any idea at any time, logged in the history. The prototype: the author or an admin edits or hard-deletes at any time |
| Q8 | One category per idea, no tags in v1. The prototype: many categories (the UI shows one), free-form tags |
| Q9 | Cover images come from the category only (admin-uploaded). The prototype: per-idea covers from attachments or stock photo search |
| Q10 | IdeaL sends notifications as `odo-notify-service`, and no IdeaL role holds `odo.notify.send` |
| Q11 | The submit form keeps the prototype's streamlined fields: Title, Category, Summary and Area of impact required; Details, Problem/Opportunity, Who benefits and Goals optional; attachments. Title is limited to 120 characters. The prototype: 180 on the server, with a counter showing 80 |
| Q12 | The tracking link (`mondayUrl`) stays, as an optional https-only "Project link". The prototype: any URL scheme, rendered as a link |
| Q13 | Light/dark is a per-browser choice (localStorage), defaulting to the system setting. The prototype: per account |
| Q14 | No sign-up, passwords or user admin in IdeaL: odo-auth and odo-admin handle them. The prototype: its own accounts and user admin |
| Q15 | Re-entering Feasibility Review resets the due date. The prototype sets it only at assignment |
| Q16 | The seeded categories are those of KCLS's portal launch post: Technology Innovations and Process Improvements active; Services, Programs, Collections and Facilities inactive until launched. The prototype: seven categories (Branch Services, Programs, Hours & Access, Technology, Facilities, Operations, Equity & Inclusion) |
| Q17 | Odo gains default roles for SAML sign-ins: roles every SAML user gets at their working locations, alongside the attribute maps (O5, ODO-99). IdeaL's Odo registration installs `ideal-user` as one; `incident-staff` and `attendance-user` are to follow. No odo-deploy site gets default roles yet |
| Q18 | Deleting an odo-asset file needs the write permission of its directory (O1), not uploader-only, which would break Current's patron photo deletes. A separate per-directory delete permission is Odo follow-up work |
| Q19 | Deleting a comment is soft: one with replies stays as a "deleted" placeholder so the thread still reads; edits are marked "edited". The prototype hard-deletes comments and doesn't mark edits |
| Q20 | Attachments: at most 10 per idea, odo-asset's file types and size limit (50 MB by default); removing one keeps the file in odo-asset. The prototype: 10 MB, its own MIME list, bytes in Postgres |
| Q21 | Feed search is full-text (stemmed; quoted phrases, -exclusions) over title, summary, details, problem and beneficiary, ranked by relevance; the area filter includes the units below the one chosen. The prototype: a title search |
| Q22 | Similar ideas on the submit form match titles by trigram similarity (top 5 above 0.3) and never show hidden or withdrawn ideas. The prototype: word-by-word `ILIKE` on titles, up to 6 |
| Q23 | "Today" and due dates use the root org unit's time zone, which Odo's core data now sets (O6). `IDEAL_TIME_ZONE` stays as a fallback, with a warning, for a root without one. The prototype used the server's clock |
| Q24 | Directors can reopen a launched or closed idea: back to intake, with an internal reason, and the same effects as returning to intake (routing, manager and due date cleared). The history records it as a return to intake from the final stage. Without it, only a database fix undoes a mistaken close |
| Q25 | The responsible manager must be a member of a department the idea is routed to; rerouting away from all of their departments clears them. The prototype allowed any user |
| Q26 | The feasibility summary is written in Feasibility Review, and revised in Revisions Requested or Panel Review; the scoping plan in Scoping and Implementation. The prototype allowed feasibility edits at any time in the workspace, and scoping with no stage check |
| Q27 | Returning to intake (any open stage but Submitted) needs an internal reason and clears the routing, the manager and the due date; closing (any open stage) needs a public reason, shown on the timeline. The prototype returned to intake only from Submitted or Feasibility Review, kept the due date, and asked for no reasons |
| Q28 | Reviewers of the routed departments may add public notes, not only directors as in the prototype |
| Q29 | Notifications go out after the change commits, in the background and best-effort, as Current's do: a failure is logged and the change stands. No outbox or retries in v1; an outbox would be the first job after v1. The prototype wrote in-app rows in the change's own transaction |
| Q30 | Who hears what: followers get stage changes (with the public note, never the internal reason), panel decisions (with the rationale) and comments (a one-line excerpt); members of a newly routed department get the routing; the new responsible manager gets the assignment. Never the actor, and nothing about a hidden or withdrawn idea. In-app and email, unless the recipient turned email off. Standalone public notes don't notify. The prototype: in-app only, followers get stage changes and comments, no routing or assignment notices |
| Q31 | Hiding needs a reason from the prototype's list of nine (a note too for "other"); the note is for moderators only. A hidden idea or comment disappears for everyone but moderators, its author included; a hidden comment can't be edited or replied to, and stays as a placeholder while it has replies. Hiding what is hidden, or restoring what isn't, is a 409. Restoring takes an optional note. Both go in the history. The prototype flagged, archived, dismissed and deleted, and showed authors the moderation fields |
| Q32 | A moderator may tell the author of a hide (`notify_author`, off unless asked): the reason's label, never the note. No notice on restore. The notice about a hidden idea has no link, since its author can't open it; the one about a comment links to the idea. The prototype's notice was in-app only |
| Q33 | Categories and departments are deactivated, never deleted; names are unique ignoring case; updates take the `updated_at` read. A category cover is an image the admin uploads to odo-asset as a category cover. No admin for strategic goals in v1 |
| Q34 | Any active Odo user can be made a department member; IdeaL doesn't check that they hold `ideal-reviewer`, and IdeaL admins are not granted `odo.auth.user_role.read`. That permission is global: it reads every user's role assignments and effective permissions in every app. Odo's `users-with-role` checks a role only at one unit and its ancestors, missing one held lower in the tree. The admin page says members need the role; without it a member is refused the review endpoints. Removing a member clears them as responsible manager of open ideas none of whose reviewing departments has them, as rerouting does (Q25). The prototype had no role check either |
| Q35 | The current UI's shell is the prototype's warm top bar (the brand, the pages as pills, the search, the account menu): v1 has too few pages for a sidebar. Review and admin are in the prototype's "Manage" menu. On a phone the search takes its own row rather than disappearing. The next UI has the shell's side bar instead (Q55) |
| Q36 | Light, dark or the device's setting, kept per browser rather than on the account: preferences hold only what the server acts on (email). In the current UI the account menu also holds the email preference (the next UI: Q58). The prototype: dark mode only, stored on the account |
| Q37 | The feed: sorts New, Top (supporters), Most discussed and Recently updated, plus Best match while searching (no heat score in v1); filters by stage, category and Following, and Include hidden for moderators; 12 ideas a page with previous and next links, every choice in the URL. No right rail: challenges, the leaderboard and the activity feed aren't in v1. Cards show the category, author, age, title, summary, comments, supporters, the reviewing department, the stage stepper and the category's cover |
| Q38 | One stage colour mapping everywhere (submitted grey, feasibility and revisions amber, panel violet, scoping accent, implementation blue, launched green, closed red). Where its colours fail WCAG AA as text (grey, amber, green), labels use a darker shade of the same hue and dots keep the original; in the current UI's dark mode primary buttons take dark text. The current UI bundles its font, Plus Jakarta Sans, rather than fetching it from Google |
| Q39 | Attachments are chosen on the submit form and uploaded once the idea exists; a file that fails doesn't undo the idea, and the author is told which to add again. After that they are added and removed on the idea's page by whoever may edit it, not in the edit form. Files are refused before upload by odo-asset's own list of types. No cover per idea (covers are per category, Q33), no stock photos, no pasting |
| Q40 | The idea's page: one Support toggle with its count, Follow, the public progress newest first, the workflow status (with the next step's date) and details in the rail, and a Manage card (edit, withdraw, hide or restore). Comments have one level of replies; their authors edit and delete them; moderators hide and restore them. Not in v1: views, the heat score, volunteers, challenges, comment upvotes and attachments, delete (withdraw instead) |
| Q41 | In the current UI the area of impact is picked in two steps from odo-org's tree: system-wide or an area (the root's children), then optionally one place in it, at any depth (the next UI: Q57). The prototype: a region, then a library, from its own list of 70 |
| Q42 | The review queue is a table: reviewers see their departments' ideas; directors also have Intake, All and Panel (ideas in panel review) tabs. Filters by department and due status; sorted soonest due (the default), longest waiting or newest; 25 a page; all in the URL. Due flags are words as well as colours |
| Q43 | An idea's workspace is its own page (`/review/:id`) with tabs as routes: overview, feasibility, scoping, private discussion, history. The overview offers exactly the moves `review/get` allows the caller, each in a dialog asking for what it needs (a pathway, a reason) and an optional public and internal note; a move waiting on routing or a summary shows disabled, saying why. Directors record the panel's decision there (outcome, rationale, six optional 1-5 scores, the meeting's date), route (one primary), pick the manager from the routed departments' members, and set tracking. The feasibility due date shows only during feasibility review. No panel meetings or agenda in v1 (Q1) |
| Q44 | A page someone can't open inside IdeaL (another team's workspace) says "You can't open this", with a way home; the "no access" page with its sign-out is only for someone without IdeaL at all |
| Q45 | The bell shows IdeaL's notifications from the caller's odo-notify inbox (only IdeaL's), checking each minute and on opening. Opening one marks it read and follows its link when that is a path in the app; "Mark all read" marks only IdeaL's. No dismissing single notifications in v1 |
| Q46 | My ideas has two tabs, Submitted and Following, most recently updated first. No points, levels or impact card (no gamification in v1) |
| Q47 | Admin (for holders of either admin permission) has three tabs: categories (a table; add and edit in a dialog with the cover upload; retired, never deleted), departments (cards; members found through odo-auth's user search, which IdeaL's admin role may use; archived ones behind a toggle; removing a member warns that it can clear them as responsible manager), and settings (the feasibility days, the due-soon days, the panel's usual weekday and week). People's roles stay in odo-admin |
| Q48 | The first release is `v1.0.0` (the MVP is "v1"), tagged in the public `kcls/ideal`, so its images are `ghcr.io/kcls/ideal/<service>`; `v1.0.0-rcN` first, to try on sjora-dev. The tag is the version: `Cargo.toml` (0.1.0, which the OpenAPI spec shows) and `package.json` aren't bumped per release, as in Current |
| Q49 | IdeaL's first release needs an Odo release with O1 (directory permissions), O2 (the per-app inbox) and ODO-99 (SAML default roles); it doesn't work around their absence on v3.2.0. O6 (the root's time zone) stays optional |
| Q50 | In odo-deploy, IdeaL goes to sjora-dev first, as an ArgoCD Application of its own (`ideal`: the `ideal-migrate` PreSync Job, which also deploys IdeaL's Odo registration, then the API and UI, two replicas each spread over nodes, request bodies kept out of logs), served at `/ideal`. Stage and production copy it later. `bump-images.sh --ideal` moves its tags |
| Q51 | The current UI has a fourth Appearance choice, High contrast (Light, High contrast, Dark, Match my device): a light theme whose text is at least 7:1 (WCAG AAA) on every surface it sits on, with control edges, the focus ring and the stage dots at least 3:1, focus drawn as a solid 2px outline, the search box bordered and the sign-in panel solid. `lib/contrast.test.ts` measures it from `index.css`. Match my device picks it when the device asks for more contrast (`prefers-contrast: more`) and isn't dark; there's no dark high-contrast theme |
| Q52 | The current UI's warm and dark themes meet WCAG 1.4.11 too: input borders, the focus ring and the stage dots at 3:1 or more, the sign-in footer at AA |
| Q53 | The next UI starts from odo-ui-shell, for staff first (the feed, an idea's page, submit and edit, My ideas, the bell, the email preference); review, admin, moderation and directors' edits follow. It is `src/ui/ideal-next`, served at `/ideal-next`, beside `src/ui/ideal`, which stays untouched until the new one covers everything and takes its name. Its permission checks ask odo-auth at the root, the shell's way, where `src/ui/ideal` reads `me/get`'s list |
| Q54 | The next UI wears the shell's Odo theme (cyan, Inter, light and dark), with Q38's stage mapping as Odo tokens (`lib/contrast.test.ts` holds them to 3:1 for dots and 4.5:1 for text on cards and the page, in both modes). The warm theme, Plus Jakarta Sans and High contrast (Q51) don't come with it for now |
| Q55 | The next UI has the shell's side bar (Ideas, My ideas, Share an idea; Review and Admin to follow), in place of Q35's top bar with pills. The top bar's global search runs the feed's full-text search; below 768 px, where the top bar has no search, the feed shows its own search box |
| Q56 | The next UI's feed stays cards (Q37), 12 a page, with the shell's filter bar: a search box, then stage, category and sort as drop-downs and a Following toggle. Moderators' Include hidden waits for moderation. My ideas is a table (the shell's single-action grid, 25 a page), its Submitted and Following tabs as routes |
| Q57 | In the next UI the area of impact is the shell's location picker: one searchable tree, System-wide first, every unit choosable, regions included. It replaces Q41's two steps |
| Q58 | The next UI's settings: Display and Accessibility from the shell, kept per browser; Notifications holds IdeaL's email preference, kept on the account. Work location from the shell: the session's working location, which SSO sets at sign-in. Staff can always change it there, whatever it means for permissions; IdeaL's own checks are at the root and don't read it |
