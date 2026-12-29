# IdeaL — guidance for Claude

IdeaL rebuilds the KCLS IdeaL prototype (`../ideal-prototype`, Express +
Prisma + React) from scratch as an Odo application modelled on Current
(`../current`) and PAT-v2 (`../pat-odo-migration-temp`). The prototype
never ran live: the database is designed fresh, with no adoption,
cutover or parity work.

- `docs/plan.md` is the tracker and the design: where things stand,
  what's next (the next UI's port and the switch to it, the release),
  the decisions (Q numbers) and the reasons. Check it before starting
  anything, and keep it current rather than a log: git has the history.
  Comments cite a decision as `TODO Qn` (the tracker was `TODO.md`).
- `docs/prototype-reference/` maps the prototype's API, logic, outside
  services and UI with file:line citations. Verify against the
  prototype's source before relying on a detail.
- odo-deploy's `APP-DEV.md` (`../odo-deploy/APP-DEV.md`) is the guide
  to building and porting Odo apps. Revise it there when this port
  teaches something it gets wrong or lacks.

## Developer preferences

- Do not add 'Co-authored-by' metadata to commit messages.
- Author all git commits as the human user.
- Keep commit message bodies concise, limited to 2 paragraphs.

## Never commit

- `*.local.md` (git-ignored). `docs/prototype-reference/findings.local.md`
  holds the prototype's security weaknesses, and
  `docs/security-review.local.md` the notes that can't be public yet.
  Describe what they cover neutrally in tracked files and commit
  messages.
- Production data, or anything that names a real person.

## Layout (as built so far)

- `src/rust/ideal/` — the API service (axum, SeaORM), pinned to odo
  v3.2.0's `odo-client`/`odo-service`. `caller.rs` is `authorize`: every
  handler starts with `caller::authorize(&state, perms::X)` (the odo
  permission at the root, then the caller's uuid); `perms.rs` names the
  permissions, its tests keep them in step with the odo registration; `me.rs`
  (the caller, preferences); `settings.rs` (typed settings with the
  seed's defaults; updates take the `updated_at` read, else 409
  `SETTINGS_CHANGED`); `reference.rs` (category and goal lists; category admin, TODO Q33);
  `ideas.rs` (create, get, update, withdraw, list with full-text search,
  similar titles by trigram, support, follow; the visibility and edit
  rules); `comments.rs` (one reply level, soft delete with placeholders);
  `moderation.rs` (hide and restore ideas and comments, TODO Q31, Q32);
  `attachments.rs` (attach a caller's own odo-asset upload);
  The review: `workflow.rs` (the transition table, TODO Q4, as pure
  `moves()`, and `review/transition`, `review/panel-decision`);
  `departments.rs` (membership, the workspace check `require_workspace`;
  department and member admin, TODO Q34);
  `routing.rs` (route, manager, tracking); `documents.rs` (feasibility
  summary, scoping plan, public notes); `review.rs` (queue, workspace
  view, history, private messages); `timeline.rs` (the public
  timeline); `clock.rs` (today and due dates in the org's time zone,
  TODO Q23); `notify.rs` (notifications through odo-notify as the
  `odo-notify-service` account, sent after commit in the background;
  TODO Q29, Q30; the templates are in the odo registration).
  `lookup.rs` (names and org labels from Odo, best-effort); `events.rs`
  (the audit trail); `form.rs` (field checks); `stage.rs` (the stages).
  `src/entity/` is generated:
  `sea-orm-cli generate entity -s ideal --with-serde both -o src/entity`
  against a freshly deployed database; regenerate rather than hand-edit.
- `openapi/ideal.json` — committed spec; `./scripts/generate-openapi.sh`
  regenerates it, `--check` is CI's drift gate.
- `tests/integration/` — Rust suite against the dev cluster, signing in as
  the fixture users; `./scripts/run-tests.sh --integration`.
  `tests/fixtures/001_e2e_ideas.sql` (`manage-database.sh deploy-test`)
  pins the ideas it reads (ids from 940001, searched by their unusual
  words); `002_e2e_review.sql` the review teams (A: reviewer, B:
  reviewer2) and two ideas in feasibility review, one overdue and one due
  tomorrow (relative to the load: reload if the due-soon test fails).
  Tests that change things create their own ideas and finish them
  (withdraw, launch or close) so the queues stay clean.
- `src/ui/ideal/` — the web UI (Vite, React Router 8, Tailwind 4,
  shadcn/ui, react-i18next), built from PAT's; odo's UI core is vendored
  in `src/core` (`VENDORED.md`). `src/api/types/ideal.ts` is generated
  by `generate-openapi.sh`. Permission checks read `me/get`'s list
  (`auth/me.ts`), not odo-auth, and dates use its `time_zone`. The
  org tree (`api/org.ts`) and uploads (`api/assets.ts`) call odo-org and
  odo-asset directly: the vendored core drops uuids and limits entity
  types (`docs/plan.md`, Odo platform work). Strings
  are in `src/locales/en/`, typed by `i18n/i18next.d.ts`. `npm run
  lint`, `npx vitest run`, `npm run build` (which typechecks).
- `src/ui/ideal-next/` — the next UI, started from odo-ui-shell
  (`../odo-ui-shell`) and so far only the staff side (TODO Q53-Q58); it
  will replace `src/ui/ideal`. Its own `CLAUDE.md` has the shell's rules.
  `src/odo` is the shell's core: never edit it here; change the shell,
  then `scripts/sync-odo-core.sh <ref>` (`--check`; CI's `ui-next` job,
  which would run it, is off for now). IdeaL's API is called through
  the core's `odoPost` (`src/api/ideal.ts`), and its
  types come from `generate-openapi.sh` as the old UI's do. Permissions
  are asked of odo-auth at the root (`requirePerm`, `usePerm`), and
  `src/lib/me.ts` loads `me/get` for the time zone and preferences.
  `npx vitest run`, `npm run build` (which typechecks); no lint yet.
  `k8s/services/ui-ideal-next/` serves it at `/ideal-next`
  (`IDEAL_NEXT_BASE_PATH`); deploy it as `ui-ideal-next`.
- `tests/e2e/` — Playwright smoke tests of the UI against the dev
  cluster, a spec per stage 8 part (`./scripts/run-tests.sh --e2e`);
  `tests/e2e/tests/next/` holds the next UI's (`signInNext` in
  `support.ts`). `--ui` runs both UIs' unit tests, and the current
  UI's lint.
- `k8s/services/ideal/` — deployment, NodePort 30052, gateway routes and
  JWT policy; `secrets.yaml` is a dev stub applied by hand.
  `k8s/services/ui-ideal/` — the UI's nginx, served at `/ideal`
  (`IDEAL_BASE_PATH`); deploy it as `ui-ideal`.
- `src/sqitch/core/` — sqitch project `ideal`: the `ideal` schema
  (`001_schema`) and reference data (`002_seed`). `src/sqitch/demo-data/`
  — `ideal-demo`, sample review departments. `src/sqitch/{Dockerfile,
  migrate.sh}` — the `ideal-migrate` image.
- `src/sqitch/odo-registration/` — sqitch project `ideal-odo`, deployed
  into **odo's** database: everything IdeaL installs in the platform
  (permissions, roles, grants, `ideal-user` as a SAML default role,
  notification templates, asset directories). It replaced the manifest
  odo-register applied, which could only create; changes here can update
  and remove too. Rules and the tables it may write: odo's
  `docs/tech-docs/writing-data-in-sql.md` (the default role is a site
  table there; IdeaL writes it by TODO Q17). `ideal-migrate` deploys it
  after IdeaL's schema when given `ODO_DATABASE_URL`; in dev,
  `manage-database.sh deploy-registration`. Keep its deploy scripts in
  the shape `src/rust/ideal/src/registration.rs` reads (a row per line;
  templates in a `$templates$` JSON block with their `sample_data`):
  the perms, notify and UI permission tests read them, and every
  template is rendered with its sample data, the check odo-notify's API
  made on create. `docs/permissions.md` maps the roles.
- `tests/fixtures/odo-registration/` — e2e users (`e2e.ideal.*`, uuids
  `e2e00000-…04xx`) and their roles, in odo's database
  (`manage-database.sh deploy-test-registration`). `tests/db/` — pgTAP.
- `scripts/` — thin wrappers over odo's (`manage-database.sh`,
  `manage-secrets.sh`).

## Conventions

- Every reference to Odo data is a uuid with no foreign key; names and
  labels come from Odo's APIs at read time.
- Enumerations are TEXT with a CHECK; the API uses the same strings.
- Ideas, comments and attachments are soft-deleted; the service never
  deletes them.
- A verify script asserts structure only. `tests/db/schema_tests.sql`
  pins the table list: a change that adds or drops a table updates it.
- Pinned test ids start at 990001 (pgTAP) and are uuids `e2e00000-…04xx`
  for users.
- Schema work can be tried on a scratch cluster: `initdb` and `pg_ctl`
  from `/usr/lib/postgresql/18/bin`, which has pgTAP.
