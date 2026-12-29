# IdeaL prototype: domain logic

Paths are relative to `../ideal-prototype/server/src` unless stated. `S/` = `services/`, `V` = `validators/schemas.js`. Endpoint details are in `api.md`.

---

## 1. Idea workflow (stage state machine)

`Idea.status` (enum `IdeaStatus`, `prisma/schema.prisma:19-30`) is the "stage". Ten values: SUBMITTED, FEASIBILITY_REVIEW, PANEL_REVIEW, REVISIONS_REQUESTED, SCOPING, IMPLEMENTATION, LAUNCHED, CLOSED_CRITERIA, CLOSED_NOT_FEASIBLE, CLOSED_REFERRED_OUT. Wire keys and labels are in `api.md`.

### 1.1 The intended happy path (what the UI draws)

The client progress bar is `submitted > feasibility > panel > scoping > implementation > launched`; `revisions` is drawn at the panel position (`client/src/screens/IdeaScreen.jsx` `WF_STAGES`/`WF_IDX`, around line 570).

```
SUBMITTED --assign (MGR)--> FEASIBILITY_REVIEW --stage (dept Manager or MGR; needs FeasibilitySummary)--> PANEL_REVIEW
PANEL_REVIEW --panel-decision (MGR)--> SCOPING                (APPROVED)
                                   --> REVISIONS_REQUESTED    (REVISIONS_REQUESTED)
                                   --> CLOSED_CRITERIA        (CLOSED_CRITERIA)
                                   --> CLOSED_NOT_FEASIBLE    (CLOSED_NOT_FEASIBLE)
                                   --> CLOSED_REFERRED_OUT    (CLOSED_REFERRED_OUT)
SCOPING --implementation {path} (MGR)--> IMPLEMENTATION
IMPLEMENTATION --stage (MGR)--> LAUNCHED
```

(`S/workflow.service.js:22-63,127-171,196-241,296-310`.)

### 1.2 Every mutation path that changes `status`

The code does NOT implement a transition table. It enforces a few preconditions and otherwise allows MGR to move anywhere.

| Path (endpoint) | Who | From | To | Preconditions / errors | Writes |
|---|---|---|---|---|---|
| `POST /ideas/:id/assign` | MGR (`MANAGER`, `SITE_ADMIN`) | **any** (no check) | FEASIBILITY_REVIEW | ≥1 valid department; optional manager must exist | Deletes then recreates all `IdeaRouting` (index 0 = primary, `assignedById` = actor); sets `assignedManagerId`, `feasibilityDueAt = now + feasibilitySlaDays*24h`; `RoutingEvent ASSIGNED` (`departmentId`=first dept, `toStatus`, note). **Does not set `fromStatus`**. No notifications, no point changes (`workflow.service.js:22-63`) |
| `POST /ideas/:id/unassign` | MGR | SUBMITTED, FEASIBILITY_REVIEW only (400 `"Only ideas in intake or feasibility review can be returned to intake"`) | SUBMITTED | | Deletes routings; clears `assignedManagerId`, `feasibilityDueAt`; `RoutingEvent STATUS_CHANGED` note `"Returned to intake — assignment cleared"` (`:98-121`) |
| `POST /ideas/:id/manager` | MGR | FEASIBILITY_REVIEW only | unchanged | 400 `"The responsible manager can only be changed during feasibility review"` | `RoutingEvent ASSIGNED` (no status change) |
| `POST /ideas/:id/stage` | gate is DEPT middleware. MGR: any stage. SUPERVISOR: only FEASIBILITY_REVIEW to PANEL_REVIEW (403 `"You can only send an idea from Feasibility Review to Panel Review"`) | any | any (same stage returns `{ok:true}` without writes) | FEASIBILITY_REVIEW to PANEL_REVIEW needs a `FeasibilitySummary` row (400 `"Add a Feasibility & Cost Summary before sending to the panel"`) | `idea.status`, `nextStepDueAt=null`; `RoutingEvent` typed `FEASIBILITY_SUBMITTED` (feasibility to panel), `IMPLEMENTATION_SET` (target IMPLEMENTATION), `LAUNCHED` (target LAUNCHED), else `STATUS_CHANGED`, with `fromStatus`, `toStatus`, internal `note`; optional `publicNote` creates a `StatusNote` (status = target); LAUNCHED entry awards `IDEA_LAUNCHED` to the author, leaving LAUNCHED voids it; **notifies followers** `IDEA_STATUS {toLabel}` (`:127-171`) |
| `PATCH /ideas/:id/status` | MGR | any | any | none | Same as `/stage` except: event type is always `STATUS_CHANGED`; the `note` (if any) is written to BOTH the event and a public `StatusNote`; no FeasibilitySummary check; same points and notification (`S/idea.service.js:468-496`) |
| `POST /ideas/:id/panel-decision` | MGR | PANEL_REVIEW only (400 `"Idea is not in Panel Review"`) | per outcome (see 1.1) | `rationale` required 1-4000; scores 1-5 optional | `PanelDecision{outcome,rationale,decidedById,meetingId?,impact,cost,risk,equity,scalability,alignment}`; `RoutingEvent PANEL_DECISION` (`fromStatus` PANEL_REVIEW) note `"Panel: <Approved\|Revisions Requested\|Did Not Meet Criteria\|Not Feasible\|Referred Out> — <rationale>"`; notifies followers. Does not clear `nextStepDueAt` or `panelMeetingId` (`:204-241`) |
| `POST /ideas/:id/implementation` | MGR | SCOPING or IMPLEMENTATION (400 `"Set an implementation pathway from Scoping"`) | IMPLEMENTATION | path one of PILOT, FULL, RESEARCH, GRANT, PARKING_LOT | `Idea.implementationPath`; `RoutingEvent IMPLEMENTATION_SET` note = label. No notification (`:296-310`) |
| `POST /ideas/:id/routings` | MGR | any | unchanged | | Adds routing; event ROUTED or COREVIEW_ADDED |
| Merge | MGR | | loser tombstoned (not a status change) | | see 4.5 |

**Consequences a rebuild must decide on**

- Backward moves, skips (SUBMITTED straight to LAUNCHED), and leaving closed states are all permitted for MGR. `REVISIONS_REQUESTED` has no dedicated "resubmit" action; a Director uses `/stage` or `/assign`, which (via `/assign`) resets the SLA clock.
- `assign` can pull a LAUNCHED idea back to FEASIBILITY_REVIEW **without voiding the author's `IDEA_LAUNCHED` points** (only `/stage` and `/status` do that).
- `feasibilityDueAt` is set only by `assign` and cleared only by `unassign`. It is not reset when the idea re-enters FEASIBILITY_REVIEW via `/stage`.
- `SUBMITTED` ideas with routings (via `POST /routings`) vanish from the "unassigned" intake bucket but remain SUBMITTED with no due date or manager.

### 1.3 Artifacts per stage

| Artifact | Model / field | Written by | Visible to |
|---|---|---|---|
| Routing events | `RoutingEvent {type, actorId, departmentId, fromStatus, toStatus, note}` (13 types, `schema.prisma:95-109`; `SCOPING_SAVED` is never written) | all workflow mutations, create (`SUBMITTED`), merge (`MERGED`) | DEPT only (`GET /ideas/:id/routing-events`). Status-type events also feed the public activity feed and reports (time-in-stage, heat panel-exit boost) |
| Public status notes | `StatusNote {ideaId, authorId, status, body}` | `POST /ideas/:id/status-notes` (MGR), `/stage` `publicNote`, `/status` `note` | any signed-in user |
| Feasibility & Cost Summary | `FeasibilitySummary` (1:1) fields feasibility, cost, security, resources (required) + recommendation | `PUT /ideas/:id/feasibility` (DEPT) | DEPT |
| Panel decision | `PanelDecision` (many per idea; history) | panel-decision (MGR) | outcome + rationale + decidedBy public (inside `GET /ideas/:id` `decisions[]`); scores DEPT-only |
| Scoping plan | `ScopingPlan` (1:1) 8 optional text fields | `PUT /ideas/:id/scoping` (DEPT), no stage guard | DEPT |
| Implementation path | `Idea.implementationPath` | `/implementation` | public (shown in detail DTO) |
| Tracking | `Idea.estStart/estCompletion/targetDate` (free text), `mondayUrl`, `nextStepDueAt` (DateTime) | `PATCH /ideas/:id/tracking` (MGR) | public (in the detail DTO) |

### 1.4 SLA and due dates

- `Settings.feasibilitySlaDays` (default 14): `feasibilityDueAt = now + N days` at `assign` (`workflow.service.js:36-37`).
- `Settings.feasibilityDueSoonDays` (default 3): in `getQueue`/`listDepartments`/reports, an idea is **overdue** if status = FEASIBILITY_REVIEW and `feasibilityDueAt < now`. It is **due soon** if not overdue and `feasibilityDueAt <= now + dueSoon days` (`S/review.service.js:89-108`, `reports.service.js:133-142`). Only FEASIBILITY_REVIEW ideas are flagged. SLAs are computed, never notified. There is no scheduler.
- `nextStepDueAt`: manager-set "anticipated next step" date. It is reset to null on every `/stage`, `/status`, and merge-less status change. It is not reset by panel-decision or implementation. The client suggests a date: if status is `submitted`, the feasibility SLA date; if `feasibility`, the slated `panelMeeting.scheduledFor`, else the next panel date by rule (`client/src/screens/IdeaScreen.jsx:~580-596`).

### 1.5 Panel and agenda

- A single `Panel` row (seeded: name `"Technology Innovation Criteria Review Panel"`, chair = first SITE_ADMIN, `prisma/seed.js:139-149`). All panel services use `findFirst order by createdAt asc` and return 404 `"No review panel configured"` if none (`S/panel.service.js:16-20`). `PanelMember` rows are informational only. **Decision rights are not tied to membership**; MGR gates decisions.
- `PanelMeeting {scheduledFor, notes}`. Agenda = ideas with status PANEL_REVIEW (not hidden or merged). Scheduling an idea to a meeting sets `Idea.panelMeetingId` ("slated for"). It is distinct from `PanelDecision.meetingId` (where the decision was recorded). It is only allowed while the idea is in PANEL_REVIEW. Deleting a meeting is blocked if it has decisions; slated ideas fall back to unscheduled via FK SET NULL (`panel.service.js:101-113,169-180`).
- **Default meeting rule** = `Settings.panelDefaultWeekday` (0=Sun..6=Sat, default 1) and `panelDefaultWeekOfMonth` (1..5, 5 = last; default 1), i.e. "1st Monday". **It is computed only on the client**: `nextPanelDate` (`client/src/lib/panelDate.js:12-32`) finds the Nth weekday in the current month (`day = 1 + ((weekday - firstWeekday + 7) % 7) + (N-1)*7`; if beyond month end then minus 7), and if that date is before today uses next month. The server stores the settings but never schedules meetings itself (grep: no server use). Admin panel UI pre-fills the default date from it (`AdminPanelScreen.jsx:137`).

---

## 2. Visibility and access rules

### 2.1 Roles matrix

| Capability | EMPLOYEE | SUPERVISOR ("Manager") | MANAGER ("Director") | SITE_ADMIN |
|---|---|---|---|---|
| Register/login; browse public ideas; vote, follow, comment, volunteer; create ideas | yes | yes | yes | yes |
| Edit/delete own idea and its attachments, own comments | yes | yes | yes | yes (and ANY idea/comment/attachment) |
| Create idea as private (`isPrivate`); view private ideas; toggle privacy of any idea | no | yes | yes | yes |
| Review area (`/review/*`), reports, panel pages, news authoring, challenge management | no | yes | yes | yes |
| Review queue scope | n/a | only departments they belong to | all + `unassigned` | all + `unassigned` |
| Private workspace (DEPT): private thread, routing list/events, feasibility, scoping, decisions list | no (never, even as author) | only if idea routed to one of their departments | all ideas | all ideas |
| Send FEASIBILITY_REVIEW to PANEL_REVIEW | no | yes (DEPT ideas only) | yes | yes |
| Any stage change, status notes, tracking, assign/unassign/manager, routings, priority/category review edits, implementation pathway, panel decision, merge, duplicates, moderation (flag/archive/restore/dismiss/rescan), user directory, data export | no | no | yes | yes |
| Permanently delete content (moderation delete); manage users/roles/passwords; departments; categories; settings; badges/levels; form help | no | no | no | yes |
| See hidden (archived) comments/attachments in lists | no | no | yes | yes |
| Panel membership/meetings CRUD | no | yes (any supervisor!) | yes | yes |

Sources: `M/requireRole.js`, `M/requireDeptAccess.js`, route files. Role changes: demotion bumps `tokenVersion`; promotion does not (`S/user.service.js:121-134`). A SUPERVISOR with zero `SupervisorDepartment` rows sees an empty queue and never passes DEPT.

### 2.2 Private ideas

- `Idea.isPrivate`. Set at creation only if the author's role is in REVIEW (`S/idea.service.js:384`), else silently ignored. Toggle via `PATCH /ideas/:id/privacy` by any REVIEW user (`ideas.routes.js:94`).
- Feed/list/similar/activity: non-REVIEW viewers are filtered to `isPrivate:false`, even their own private ideas (`idea.service.js:164,178`). The author-exception exists only in the per-idea gate `assertCanViewIdea` (`:167-171`), which applies where `requireIdeaVisible` is used. Because only REVIEW users can author private ideas, the author branch matters only after a demotion.

### 2.3 The private manager thread and department routing

- `IdeaRouting(ideaId, departmentId, isPrimary, assignedById)`, unique per pair. Co-review = more than one row. One `PrivateMessage` thread per idea shared by all routed departments (`schema.prisma:571-599`).
- Access = DEPT middleware (see api.md): MGR always; SUPERVISOR iff a department overlap; nobody else, deliberately including the idea's author (`M/requireDeptAccess.js:5-9`).
- Public "who owns my idea": `departments[]` (id, key, name, isPrimary) and `assignedManager {id,name}` ARE exposed in every list/detail DTO, while history/threads are not (`idea.service.js:95-101`).
- Archived departments (`active=false`) are hidden from new-routing pickers but remain in the review chips while ideas are still routed (`review.service.js:68-78`). Deletion requires archived, no routings, no supervisors.
- Removing the primary routing auto-promotes the oldest remaining one.

### 2.4 Moderation hiding

- Idea/Comment/Attachment each carry `flaggedAt`, `hiddenAt`, `hiddenById`, `moderationReason`, `moderationNote`. FLAG = open concern, still visible; ARCHIVE = hidden and reversible; RESTORE clears; DELETE is a hard delete (ADMIN). Every action writes `ModerationLog` with snapshots (`targetSnippet`, `actorName`) and plain-scalar references so it survives deletes (`schema.prisma:475-493`).
- Hidden ideas are excluded from: feed list, similar, my-ideas, contributions, activity ideas/comments/votes, review queue, agenda, reports/export, challenge analytics, news link display, duplicate scans (NOT excluded from duplicates). They are **still returned by `GET /ideas/:id`** with `hiddenAt` set. Hidden comments: excluded from comment lists for non-MGR, comment counts, heat, reports. Hidden attachments: 404 on byte route for non-MGR, excluded from lists and covers.
- Notification: only when `notifyAuthor` AND action ∈ {ARCHIVE, DELETE}; `CONTENT_MODERATED` with `data {targetType, action, reason, snippet}`; linked to the parent idea unless the target is the idea itself.
- Points: idea ARCHIVE voids the author's `IDEA_CREATED` and `IDEA_LAUNCHED`; RESTORE restores them; comment ARCHIVE or DELETE voids `COMMENT_POSTED`, RESTORE restores; idea DELETE voids every event for the idea (`moderation.service.js:56-97`).
- **Auto-moderation** (comments only): see `integrations.md`.

### 2.5 Merged-idea tombstones

- `Idea.mergedIntoId/mergedAt/mergedById`. The loser stays in the DB. All feeds, reports, agenda, queue, activity, my-ideas hide it. `GET /ideas/:id` still returns it with `mergedIntoId` so the client redirects. Notifications and comments are re-pointed to the survivor. Merge is pairwise, not undoable (no un-merge endpoint), audited only by the `MERGED` routing event on the winner (`merge.service.js:136-231`).
- Survivor suggestion: higher stage rank (SUBMITTED 0, FEASIBILITY 1, PANEL/REVISIONS 2, SCOPING 3, IMPLEMENTATION 4, LAUNCHED 5, CLOSED_* 1), then net votes, then comments, then older (`:60-64,118-126`).

---

## 3. Algorithms

### 3.1 "Heat" sort (`S/idea.service.js:14-44`)

```
decay(t) = 2 ^ ( -(now - t) / (heatHalfLifeHours * 3600s) )
heat(idea) = heatWeightNew  * decay(idea.createdAt)
           + heatWeightView * log10(1 + viewCount) * decay(idea.createdAt)
           + Σ over every Vote            heatWeightVote    * decay(vote.createdAt)   (UP and DOWN count the same)
           + Σ over every non-hidden Comment heatWeightComment * decay(comment.createdAt)
           + heatWeightPanel * decay(most recent RoutingEvent with fromStatus = PANEL_REVIEW)   (one-shot, latest only)
```

Defaults: half-life 168 h; weights new 3, vote 1, comment 2, panel 8, view 1. Rounded to 1 decimal. `sort=heat` orders by heat desc, then newest. Computed for every matching idea on every list call (no cache) and is also shown as `heat` in every list item. The reports use the same function (`topByHeat`). Vote updates (flips) do not refresh `createdAt`, so a flip does not renew heat.

Other sorts: `new` (createdAt desc), `votes` (net score desc, ties by newest), `comments` (visible comment count desc, ties by newest). Net score = UP count minus DOWN count.

### 3.2 Similar ideas (typeahead on submit) — `S/idea.service.js:498-516`

Not fuzzy. Take the title, split on whitespace, keep words ≥3 chars, first 6. SQL `OR` of `title ILIKE %full title%` and `title ILIKE %word%` for each word. Excludes merged/hidden/private (for non-REVIEW). Max 6 results (unordered) with the list DTO.

### 3.3 Duplicate detection (admin tool) — `S/merge.service.js:19-133`

- Normalize: lowercase, non-alphanumerics to space.
- Tokens: words length ≥3 excluding stopwords `the,and,for,with,from,that,this,are,was,our,your,idea,ideas,new,get,let`.
- Trigrams (pg_trgm style): each word padded `"  w "` (two leading, one trailing space), all 3-grams.
- Score = `max( Dice(trigrams) = 2|A∩B|/(|A|+|B|),  Jaccard(token sets) = |A∩B|/|A∪B| )`. Pairs with score ≥ **0.4**, sorted desc, top **40**. O(n²) over all unmerged ideas (including private and hidden).
- Output `score` is `round(score*100)`.

### 3.4 Points ledger (`S/points.service.js`)

- `PointEvent {userId, type, points, ideaId?, commentId?, voidedAt?, createdAt}`; types `IDEA_CREATED, COMMENT_POSTED, VOTE_CAST, IDEA_LAUNCHED, VOLUNTEER_JOINED`. Points are stamped at earn time from Settings (`pointsPerIdea` 100, `pointsPerComment` 5, `pointsPerVote` 2, `pointsPerLaunch` 250, `pointsPerVolunteer` 25). Weight 0 means no row (`:19-33`).
- `award` is idempotent: it looks for an *active* matching row. Key for VOTE_CAST and VOLUNTEER_JOINED = (type, userId, ideaId); with `commentId` = (type, commentId); else (type, ideaId). Vote flips do not re-award. Un-vote then re-vote creates a fresh event at the current weight.
- `voidFor` soft-voids matching active rows (refuses an empty filter). `restoreFor` un-voids (used by moderation RESTORE only; no un-void on other paths).
- Award/void triggers:

| Action | Effect |
|---|---|
| Create idea | award `IDEA_CREATED` to author (in tx) |
| Vote cast / flip | award `VOTE_CAST` (once) |
| Clear vote | void that user's `VOTE_CAST` on the idea |
| Comment | award `COMMENT_POSTED` |
| Delete comment | void it |
| Volunteer / leave | award / void `VOLUNTEER_JOINED` |
| Enter LAUNCHED via `/stage` or `/status` | award `IDEA_LAUNCHED` to the **author** |
| Leave LAUNCHED via `/stage` or `/status` | void it |
| Delete idea (author/admin) | void everything for the idea, then delete |
| Moderation archive/restore/delete | see 2.4 |
| Merge | void loser's `IDEA_CREATED` and `IDEA_LAUNCHED` |

- Totals/leaderboard: `groupBy userId` over non-voided rows; optional window `createdAt >= now - N days` (range 90/365/all). Rank = sort by points desc, then ideas desc. Backfill script `prisma/backfillPoints.js` (runs on every container start; skips if any `PointEvent` exists). Votes by an idea's hidden status do not void voters' events.
- Hidden or merged ideas: the voters' and commenters' events stay.

### 3.5 Badges, levels, streaks (`S/badge.service.js`, `S/gamification.service.js`)

- **Metrics** (catalog): IDEAS, LAUNCHED, COMMENTS, VOTES_CAST, VOLUNTEERS (all from ledger counts of active events), STREAK_DAYS, POINTS (all-time), RANK_TOP (rank <= goal, "ranked": lower is better).
- **Earned** = metric value ≥ goal (RANK_TOP: rank not null and ≤ goal). Badge definitions live in the DB. Defaults (`:42-51`): First Idea (IDEAS 1), Prolific (IDEAS 5), Launched (LAUNCHED 1), Connector (COMMENTS 10), Active Voter (VOTES_CAST 25), On a Roll (STREAK_DAYS 3), Top 10 (RANK_TOP 10), 1,000 Club (POINTS 1000). Seeded by `ensureDefaults()` only if the table is empty.
- **Levels**: current = highest `minPoints <= points`; default ladder Newcomer 0, Contributor 100, Builder 300, Innovator 750, Champion 2000, Luminary 5000. `next = {name, pointsToNext, progress = (points-cur.min)/(next.min-cur.min) clamped 0..1}`.
- **Streak**: set of distinct local-calendar days (server timezone) with ≥1 active ledger event in the last 31 days; walk back from today (or from yesterday if today has none). Max 31. A void can erase a day.
- **Inline author badges** (`earnedBadgesByUser`, limit 3): per metric keep only the top tier earned (largest goal; for rank, smallest), then sort by `sortOrder` desc. This runs a full-ledger `tallies()` on every list/detail call that shows authors.

### 3.3b View counting

`viewCount` is incremented by an atomic `UPDATE ... increment 1` on **every** `GET /ideas/:id` (`idea.service.js:255-260`), including the author's own views, refreshes, and the client's own mutation re-fetches. No dedupe by user or session. It feeds heat via `log10(1+views)`.

### 3.6 Contribution summaries (profile)

`GET /users/me/contributions`: last 25 each of the caller's votes, comments, and volunteerings (excluding hidden/merged ideas and hidden comments), merged, sorted by time desc, truncated to 25 (`idea.service.js:554-582`). `GET /users/me/ideas`: the caller's own ideas (merged and hidden excluded; private included).

### 3.7 Reports aggregations (`S/reports.service.js`)

All scoped by `createdAt` window on the idea (not on activity), excluding merged/hidden; private IS included. Totals bucket: SUBMITTED to `submitted`, LAUNCHED to `launched`, CLOSED_* to `closed`, the rest of the five middle stages to `inProgress`. By category (an idea counts in each of its categories), by status (pipeline order), by goal (4 fixed, zeros shown). Over-time: weekly buckets (Monday start) if span ≤100 days else monthly. Pipeline: avg days createdAt to first LAUNCHED event; avg days createdAt to first event with `fromStatus = PANEL_REVIEW` ("decision"); feasibility overdue/due-soon counts; time-in-stage = now minus latest RoutingEvent time (or createdAt) per current status, averaged (note: a non-status event such as a routing change also resets the clock). Engagement: top 5 authors by idea count; top 5 by net votes, comments, heat; top 8 by volunteer count. Comment tone: sentiment label groupBy over visible comments in window; `unscored` = null label.

---

## 4. Other behaviours

### 4.1 Notifications

In-app only (`Notification` table). Created by:

| Trigger | Recipients | Type / data |
|---|---|---|
| Stage change via `/stage`, `/status`, panel-decision | all followers except actor | `IDEA_STATUS {toLabel}` |
| New comment | followers except commenter | `IDEA_COMMENT {snippet ≤100 chars}` |
| Volunteer joins | idea author (unless self) | `VOLUNTEER_JOINED` |
| Moderation archive/delete with `notifyAuthor` (also automod hide) | content author | `CONTENT_MODERATED` |

Follows are auto-created for: idea author on create, commenter, volunteer. Not notified: assignment, routing, feasibility/panel scheduling, implementation pathway, status notes, private messages, merges, challenge open/close, SLA.

### 4.2 Comments

One reply level only (reply-to-reply attaches to root). Edit by author/admin at any time. Upvote only (no downvote). Comments have `sentimentLabel/Scores` and `moderationScores`.

### 4.3 Challenges

`DRAFT, ACTIVE, CLOSED`. Ideas link M:N (`IdeaChallenge`). On submit, only ACTIVE challenges allowed. On edit, any existing challenge. Lazy auto-transition on read (see integrations.md). Matchups: manager pits two ideas of the challenge; one vote per user per matchup, can switch or retract; live tallies; no close date.

### 4.4 News

Draft/published, pinned first, linked idea/challenge, optional cover. Drafts visible to SUPERVISOR+ only.

### 4.5 Merge details

See `api.md` section 12. The transaction de-dupes unique-constrained rows (votes, follows, tags, categories, challenges, routings), moves everything else, keeps the survivor's feasibility/scoping if it has one, clears the loser's cover if the winner has one.

---

## 5. Settings singleton (`Settings` id=1, `schema.prisma:754-774`; DTO `S/settings.service.js`)

Created lazily on the first `getSettings()`.

| Field (default) | Read by |
|---|---|
| `feasibilitySlaDays` (14) | `workflow.assign` (due date); client `IdeaScreen` next-step suggestion |
| `feasibilityDueSoonDays` (3) | `review.getQueue`, `review.listDepartments`, `reports.getReports`; client `MgmtScreens.jsx:601` |
| `panelDefaultWeekday` (1), `panelDefaultWeekOfMonth` (1) | **client only**: `AdminPanelScreen`, `IdeaScreen`, `AdminSettingsScreen` |
| `heatHalfLifeHours` (168), `heatWeightNew` (3), `heatWeightVote` (1), `heatWeightComment` (2), `heatWeightPanel` (8), `heatWeightView` (1) | `idea.heatMap` (list `heat` and sort, reports `topByHeat`) |
| `pointsPerIdea` (100), `pointsPerComment` (5), `pointsPerVote` (2), `pointsPerLaunch` (250), `pointsPerVolunteer` (25) | `points.award` (weight at earn time). `leaderboardFromLedger` returns only the first four as `weights` (`points.service.js:96`) |

---

## 6. Seed and reference data (`prisma/seed.js`, idempotent; runs on every container start per `Dockerfile` CMD)

| Item | Detail |
|---|---|
| Departments (4) | `branch` Branch Technology; `programs` Programs & Outreach; `equity` Equity & Inclusion; `facilities` Facilities & Ops (`seed.js:14-19`). Shape `{key,name,description?,active,leadUserId?}` |
| Categories (7) | Branch Services, Programs, Hours & Access, Technology, Facilities, Operations, Equity & Inclusion (`:21-29`). Stock photos in `../ideal-prototype/stock_photos/` (7 PNGs named after the categories) exist, but nothing in the repo references them (not loaded by seed; presumably uploaded via the admin UI, unverified) |
| Form help (10 keys) | title, category, summary, areaOfImpact, details, problemOpportunity, beneficiary, alignedGoals, challenges, tags. Created if absent only (`:47-65`) |
| Library locations (70 rows) | From `prisma/data/regions_and_libraries.csv`, header `library_official_name,region_2020`: 70 entries across 10 "regions": Alder, Cascade, Cedar, Glacier, Lakeview, Olympic, Rainier, Riverview, Soundview, plus "Service Center" (14 non-branch units). Includes branches plus non-branch units (e.g. "Service Center", "Ask KCLS", "Outreach", "Shipping", "Lockers" sites). Shape `{name unique, region, active}`; the CSV is split on plain commas (names with commas would break) |
| Site admin (1) | From `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD`/`SEED_ADMIN_NAME`. The seed **throws** if unset. Upsert: role forced to SITE_ADMIN, **password not updated on re-run** |
| Panel (1) | Technology Innovation Criteria Review Panel, chair = first SITE_ADMIN |
| Demo (optional) | `SEED_DEMO=true` creates one idea "Self-checkout kiosks at every branch" in IMPLEMENTATION |
| Summary backfill | For ideas with null summary and a description: first 200 chars |
| Gamification | 8 badges, 6 levels (see 3.5) via `ensureDefaults` |
| `scripts/setup-its.mjs` (manual, not run on deploy) | Creates a Director + 4 department managers (Business Applications, Client Technology Services, Cybersecurity, Infrastructure; named real staff), their departments (`its-<slug>` keys) and `SupervisorDepartment` rows, and a 5-member panel; one hard-coded shared temp password for all five accounts |
| Other scripts | `prisma/backfillPoints.js` (runs each deploy), `prisma/backfill-author-follows.js` (one-off), `prisma/cover-images.mjs` (dry-run by default; `--apply` attaches stock covers via the image service) |
| Settings | Row created lazily with schema defaults |

Migrations: 33 Prisma migrations from `20260612185818_init` to `20260925220547_add_user_dark_mode`.

---

## 7. Business process from reference docs

Sources: the PDFs in `../ideal-prototype/reference docs/` (page renders read in 7.0), `Innovation Planning.docx` (meeting notes dated 6/10), `basic_Features.md`, and the `Screenshot 2026-06-12` PNG (an "OpenideaL Demo" feed of the product this clones: Main/Ideas/Challenges/News/Reports nav, counters for ideas/members/comments/votes, "Latest updates" rail).

### 7.0 The published KCLS documents (PDFs)

**`Technology Innovation Workflow.pdf`** (intranet page by the ITS Director) is the process the prototype's workflow implements, nearly one to one:

1. **Idea Submission** through the Innovation Portal; each submission is logged and routed to the ITS Director for intake.
2. **Manager Assignment for Feasibility Review (14 days).** The Director assigns each idea to the most relevant ITS Manager by topic area (Infrastructure, Business Applications, CTS, Cybersecurity). The manager reviews technical feasibility, cost, security implications and required resources ("not an approval or a denial process"), may contact the submitter, and completes within 14 calendar days "if feasible"; if more time is needed "a note will be added to the portal". Output: a short **Feasibility & Cost Summary**, entered "as a comment or attachment for panel review".
3. **Criteria Review Panel Evaluation (monthly).** A five-member panel chaired by the ITS Director, meeting the first Monday of each month, evaluates with the "Technology Innovation Criteria Tool (e.g., impact, cost, risk, equity, scalability, alignment with KCLS goals)" and decides: Approve for next-stage development; Request revisions or clarifications; Closed – Did Not Meet Criteria (with rationale); Closed – Not Feasible (with rationale); Closed – Referred Out. Decisions are recorded in the portal.
4. **Project Scoping & Planning** (approved ideas): the assigned manager and the submitter develop a plan: pilot or prototype design; testing scope and success metrics; resource needs and timelines; dependencies and risks; communication and change management; equity and accessibility; budget or funding path.
5. **Implementation Path:** Pilot or Prototype; Full Implementation; Further Research & Exploration; Grant-Driven Project; Innovation Pipeline Parking Lot. "Progress is tracked within the Innovation Portal, so submitters can follow the lifecycle of their idea."

The prototype matches all five steps: stages, the 14-day SLA, the summary's four fields, the panel's six criteria and five outcomes, the scoping plan's seven topics (plus "budget path"), and the five pathways. What the PDF adds: the process is framed for **technology** ideas with **ITS** managers; the prototype generalizes it to any department.

**`innovation hub and idea portal launch.pdf`** (launch announcement): categories at launch are "Technology Innovations" and "Process Improvements", with Services, Programs, Collections and Facilities to follow. "The portal will also serve as an archive of ideas, allowing staff to search and see whether an idea has already been submitted and what the outcome was." Ideas may be submitted on behalf of a group, but only the submitter's name is shown. It replaces an older tool, "Write Idea".

**`submit an idea.pdf`** (the production intake today: a Microsoft Lists form). Fields, required unless noted: Title (optional on the form; "Aim for less than 50 characters"), Category, Summary ("one sentence … under 20 words"), Problem / Opportunity (~40 words), Mission Alignment (~75 words), Proposal (~40 words), Intended Result (~60 words), Implementation Examples (~30 words), Beneficiary, Area of Impact ("Where and how widely do you recommend that your idea be implemented to start with?"), Aligned Goals (optional; "Which of KCLS' four strategic goals"), Attachments (optional). The prototype's form drops Mission Alignment, Proposal, Intended Result and Implementation Examples in favour of an optional "Details", and makes Problem/Opportunity and Beneficiary optional.

**`whiteboard_doc-1.pdf`**: a hand-drawn sketch matching the `Innovation Planning.docx` notes below (Innovation Queue, AI POC, "Layers of views after review", review by the innovation team, KLT / IV team / Rejected-Redirected / "not right now", then Prototype Requirements, Pilot or Grant, Roadmap; and an idea → prototype → approval → engineering → test → production cycle with an owning team).

### 7.1 Intended innovation flow (from `Innovation Planning.docx`)

1. Ideas come from front-line staff, service-center staff, and leadership.
2. They flow to an **innovation team** (solution architect, emerging tech, UX) for **initial review**.
3. After initial review, the idea is: directed to the leadership team (KLT) or the innovation team; **rejected** (outside mission/vision/values); **redirected** (it's really a ticket); or put on a **backlog** ("not right now").
4. If the team proceeds: **prototype and requirements** (heavy stakeholder input; may need engineering).
5. Some go to engineering teams, then production via the business-application / owning team.
6. After a prototype: a **pilot**, or a recommendation for more development that needs a **grant** (hand-off to the foundation).
7. Top priorities listed: an innovation queue, AI proof-of-concept handling, "visibility to all with layers of views after review".
8. Open questions in the notes: when to go to pilot/grant/engineering; POC pipeline decision criteria; when to publish the roadmap/backlog; support for idea champions; engineering overload from maintenance of launched products; pre-submission path for AI POCs.

### 7.2 Intended feature set (from `basic_Features.md`)

Idea submission with a similar-ideas hint; idea page with votes and comments; admin edit ("process status", "worth checking", block comments, unpublish, remove); predefined tags; a "Worth checking out" activity score (comments, votes, time since last activity); notifications and followed ideas; +/- voting once per member; configurable user points; abuse flagging with a configurable report threshold, with manager approve/disapprove, user blocking, and thread closing; share/RSS; FAQ; blog/news; anti-spam; optional featured ideas, community leaders, head-to-head, challenges (ideas auto-tagged with the challenge category), analysis pane, **find and merge**.

### 7.3 Where the prototype matches or departs

| Reference intent | Prototype |
|---|---|
| Innovation team does initial review, then triage | Matches loosely: Director (MANAGER) triages the unassigned SUBMITTED bucket and `assign`s to department(s)+manager with a 14-day feasibility SLA. There is no "innovation team" entity; departments are the generic review unit, and the seeded script models ITS teams |
| Outcomes: KLT / reject / redirect-to-ticket / backlog | Mapped to CLOSED_CRITERIA, CLOSED_NOT_FEASIBLE, CLOSED_REFERRED_OUT (panel outcomes), and `PARKING_LOT` (implementation path "Innovation Pipeline Parking Lot"). There is **no "backlog / not right now" stage** before panel, and no KLT routing |
| Prototype and requirements (stakeholder input) | Departs: no dedicated stage. SCOPING ("Scoping & Planning", 8-field plan) approximates it |
| Pilot / full / further research / grant / engineering | `ImplementationPath`: PILOT, FULL, RESEARCH, GRANT, PARKING_LOT. Engineering hand-off and grant hand-off are labels only. No workflow beyond status |
| Visibility to all with layers of views after review | Matches in part: public idea page plus status notes and public panel outcome/rationale; private manager thread and scores for reviewers; "private idea" flag for REVIEW roles. Roadmap/backlog publication is not modelled beyond News (SPOTLIGHT/PILOT categories) |
| AI POC pre-submission path | Not present |
| Idea champion support | Volunteers/"implementation team" (opt-in, points) is the nearest; no mentoring or guidance flow |
| Worth-checking-out score | Implemented as "heat" (time-decayed votes/comments/newness/panel exit + log views) |
| Points configurable | Implemented (ledger, 5 weights); plus badges/levels/streak (not in the reference list) |
| Abuse flagging with threshold and user reports | Departs: no staff self-reporting and no threshold; managers flag/archive/delete; automod via Azure replaces the report threshold; no user blocking and no "close discussion" (comments can't be disabled per idea) |
| Tags from predetermined list | Departs: tags are free-form; categories (admin-managed) are the fixed taxonomy |
| Challenges, head-to-head, find & merge, analysis pane | All implemented (challenges with analytics, matchups, duplicates/merge, reports) |
| Notifications, subscribe to ideas | In-app only, follow-based; no email/digests |
| Share to social, RSS, FAQ, anti-spam | Not implemented (TODO lists none). Reports export is JSON/xlsx on the client |
| Edit idea: process status, unpublish, remove | Author/admin edit; status via workflow; unpublish = moderation ARCHIVE; remove = delete. No "block comments" |
| Featured ideas (manual), community leaders | Leaderboard yes; featured ideas no (News pinning only) |
| Panel review | Not in `basic_Features.md`; present because of the Technology Innovation Workflow (7.0). The six criteria (impact, cost, risk, equity, scalability, alignment), the five outcomes and the first-Monday default all match that document |
