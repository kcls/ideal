# IdeaL prototype: API reference (157 endpoints)

Source: `../ideal-prototype/server/src`. Everything is mounted under `/api` (`routes/index.js:27-48`), behind `csrfGuard` (`app.js:46`).

## Conventions

**Path shorthand.** `R/` = `server/src/routes/`, `S/` = `server/src/services/`, `V` = `server/src/validators/schemas.js`, `M/` = `server/src/middleware/`.

**Roles.** DB enum `EMPLOYEE`, `SUPERVISOR` (shown as "Manager"), `MANAGER` (shown as "Director"), `SITE_ADMIN` (`M/requireRole.js:9-14`, labels in `client/src/lib/roles.js:6-11`).

| Gate name used below | Meaning | Source |
|---|---|---|
| AUTH | any signed-in user (`authRequired`) | `M/authRequired.js:8-25` |
| REVIEW | `[SUPERVISOR, MANAGER, SITE_ADMIN]` (`REVIEW_ROLES`) | `M/requireRole.js:21` |
| MGR | `[MANAGER, SITE_ADMIN]` (`MANAGER_OR_ADMIN`) | `M/requireRole.js:17` |
| ADMIN | `[SITE_ADMIN]` | |
| DEPT | `requireDeptAccess`: 404 if idea missing; passes for MGR, or for a SUPERVISOR whose `SupervisorDepartment` rows intersect the idea's `IdeaRouting` departments; otherwise 403 `"You do not have access to this idea’s manager review workspace"`. Authors get no access. | `M/requireDeptAccess.js:10-36` |
| VISIBLE | `requireIdeaVisible`: 404 `"Idea not found"` if the idea is private and the caller is neither in REVIEW nor the author | `R/ideas.routes.js:43-46`, `S/idea.service.js:166-171,442-446` |

**Cross-cutting behaviour**

- **Auth.** httpOnly, SameSite=Lax cookie (default name `kcls_session`) holding a JWT `{sub, tv}`. Role is re-read from the DB on every request. `tv` must equal `User.tokenVersion` (`M/authRequired.js:18-19`, `lib/jwt.js:6-29`). The cookie max-age is a fixed 7 days (`lib/jwt.js:20`). JWT TTL comes from `JWT_TTL` (default `7d`, `config/env.js:21`).
- **CSRF.** Every non-GET/HEAD/OPTIONS request needs `X-Requested-With: XMLHttpRequest`, else 403 `"Missing X-Requested-With header"` (`M/csrf.js:8-12`).
- **Body limit.** JSON up to 1 MB (`app.js:41`). Uploads are multipart `file` field, memory storage, 10 MB, 1 file.
- **Allowed upload MIME types** (`M/upload.js:6-19`): png, jpeg, jpg, webp, gif, pdf, text/plain, text/csv, msword, docx, ms-excel, xlsx. Anything else gives 400 `Unsupported file type: <mime>`.
- **Errors.** JSON `{error, code?, fieldErrors?}`. Statuses come from `AppError` (400/401/403/404/409). Zod failure gives 400 `"Validation failed"`, `code: "VALIDATION"`, `fieldErrors{path: firstMessage}` (`M/validate.js:6-21`). Prisma P2002 gives 409 `"That record already exists"`. P2025 gives 404 `"Not found"`. Other Prisma errors such as P2003 FK give 500 (`M/errorHandler.js:8-36`). Multer size gives 400 `"File is too large (max 10MB)"`.
- **Unknown `/api/*`** gives 404 `{error:"Not found", code:"NOT_FOUND"}` (`app.js:47`, `M/errorHandler.js:38`).
- **Status keys on the wire** (`lib/serializers.js:5-16`):

| DB enum | Wire key | Label |
|---|---|---|
| SUBMITTED | `submitted` | Submitted |
| FEASIBILITY_REVIEW | `feasibility` | Feasibility Review |
| PANEL_REVIEW | `panel` | Panel Review |
| REVISIONS_REQUESTED | `revisions` | Revisions Requested |
| SCOPING | `scoping` | Scoping & Planning |
| IMPLEMENTATION | `implementation` | Implementation |
| LAUNCHED | `launched` | Launched |
| CLOSED_CRITERIA | `closed_criteria` | Closed — Did Not Meet Criteria |
| CLOSED_NOT_FEASIBLE | `closed_infeasible` | Closed — Not Feasible |
| CLOSED_REFERRED_OUT | `closed_referred` | Closed — Referred Out |

- **Priority** is `High`/`Med`/`Low` on the wire (`serializers.js:34-35`).
- **`publicUser`** = `{id,name,email,role,workLocation,team,avatarUrl,reportsLayout,darkMode}` (`serializers.js:60-73`). **`authorRef`** = `{id,name,avatarUrl}`.
- **Pagination.** Only `GET /ideas` and `/ideas/private` paginate. Others return whole lists (notifications `take 20`, moderation `take` 1-100).

Where a section says "notifies followers", that means `notifyFollowers` (`S/notification.service.js:10-20`). It creates one `Notification` row per `Follow` on the idea, excluding the actor.

---

## 1. Health (1)

| Endpoint | Gate | Notes |
|---|---|---|
| `GET /api/health` | none | `{status:"ok"}` (`R/health.routes.js:4`). Used by Railway healthcheck (`railway.json`). |

## 2. Auth (4) — `R/auth.routes.js`

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `POST /auth/register` (`:12`) | none | body `registerSchema`: `name` trim 1-120; `email` trim, lowercased, email; `password` 8-200; `workLocation?` ≤120 or ""; `team?` ≤120 or "" (`V:10-16`) | 201 `{user}`; sets session cookie. Creates `EMPLOYEE`. Domain check: `ALLOWED_EMAIL_DOMAIN` (default `kcls.org`; empty disables) gives 400 `"Registration is limited to @kcls.org accounts"`, code `EMAIL_DOMAIN`. Duplicate gives 409 `"An account with that email already exists"`, code `EMAIL_TAKEN` (`S/auth.service.js:6-37`). No email verification. bcrypt cost 12 (`lib/password.js:3`). |
| `POST /auth/login` (`:22`) | none | `{email, password(min1)}` (`V:18-21`) | 200 `{user}` + cookie. 401 `"Incorrect email or password"` (`S/auth.service.js:39-45`). |
| `POST /auth/logout` (`:32`) | none | | Clears the cookie only. Tokens are not revoked. `{ok:true}`. |
| `GET /auth/me` (`:37`) | AUTH | | `{user: publicUser}` |

## 3. Users (12) — `R/users.routes.js` (all AUTH via `router.use`, `:30`)

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `PATCH /users/me` (`:33`) | AUTH | `updateMeSchema`: `name` 1-120; `workLocation`/`team` ≤120 nullable; `avatarUrl` url ≤500 nullable; `reportsLayout {order[≤50 strs ≤40], hidden[...]}` nullable; `darkMode` bool (`V:23-34`) | `{user}`. Passed straight to `prisma.user.update` (`S/user.service.js:35-38`). |
| `POST /users/me/password` (`:39`) | AUTH | `{currentPassword, newPassword 8-200}` | Verifies the current password (400 `"Current password is incorrect"`) and rejects a reuse (400 `"New password must be different"`). Does NOT bump `tokenVersion` (`S/user.service.js:42-52`). |
| `GET /users/me/ideas` (`:46`) | AUTH | | `{items}`: the caller's ideas, excluding merged and hidden, newest first (`S/idea.service.js:543-552`). Includes the caller's private ideas. |
| `GET /users/me/contributions` (`:47`) | AUTH | | `{items}`: merged list of last 25 votes, comments, and volunteerings, each `{action:'voted on'/'commented on'/'volunteering on', ideaId,title,at}` (`S/idea.service.js:554-582`). |
| `GET /users` (`:53`) | MGR | `?q` substring on name/email | `{items}`: publicUser plus `departments[]` (supervisor-department memberships) (`S/user.service.js:89-111`). |
| `POST /users` (`:59`) | ADMIN | `createUserSchema`: `name`, `email`, `role?` (any of 4), `workLocation?`, `team?` (`V:41-47`) | 201 `{user, tempPassword}`. Random 9-byte base64url temp password, returned once. Applies the domain check and 409 on dup (`S/user.service.js:11-33`). |
| `GET /users/:id` (`:66`) | AUTH | | `{user: publicUser}` (includes email) for any user id. |
| `PATCH /users/:id` (`:69`) | ADMIN | `{name?, email?}` at least one (`V:50-57`) | Domain and uniqueness checked. Sessions stay valid. |
| `PATCH /users/:id/role` (`:78`) | ADMIN | `{role}` | Admin cannot change own role away from SITE_ADMIN (400 `"You cannot change your own admin role"`). A demotion (by rank EMPLOYEE<SUPERVISOR<MANAGER<SITE_ADMIN) bumps `tokenVersion`, which invalidates JWTs (`S/user.service.js:121-134`). |
| `POST /users/:id/password` (`:88`) | ADMIN | `{newPassword? 8-200}` | `{user, tempPassword}`. `tempPassword` is null if the admin typed one. No session invalidation (`S/user.service.js:56-62`). |
| `POST /users/:id/supervisor-departments` (`:97`) | ADMIN | `{departmentId}` | Upserts `SupervisorDepartment`. `{departments[]}` (`S/user.service.js:136-147`). Does not check the target's role. |
| `DELETE /users/:id/supervisor-departments/:departmentId` (`:106`) | ADMIN | | `{departments[]}` |

## 4. Ideas: list, read, write (9) — `R/ideas.routes.js` (AUTH for all, `:40`)

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `GET /ideas` (`:49`) | AUTH | `ideaListQuerySchema`: `status` (a status key), `categoryId`, `challengeId`, `tag`, `authorId`, `following` (`z.coerce.boolean`), `q` ≤200 (title contains, case-insens.), `sort` `new\|votes\|comments\|heat` (default `new`), `page`≥1, `pageSize` 1-50 default 12 (`V:74-86`) | `{items,total,page,pageSize,hasMore}`. Item: `{id,title,excerpt,status,priority,score,commentCount,viewCount,coverUrl,categories,challenges,tags,departments,assignedManager,author{+badges},createdAt,isPrivate,myVote,following,heat}`. Excludes merged (`mergedIntoId`) and archived (`hiddenAt`) ideas. Non-REVIEW viewers get `isPrivate:false` only, even for their own private ideas. Loads ALL matching ideas into memory, then sorts and slices (`S/idea.service.js:173-253`). See domain-logic for heat. |
| `GET /ideas/private` (`:56`) | REVIEW | same query | Same, with `isPrivate:true` only. |
| `GET /ideas/similar` (`:63`) | AUTH | `?title` 2-180 (`V:203`) | `{items}` ≤6: ideas whose title contains the whole title or any of the first 6 words ≥3 chars (case-insens. `contains`). Excludes merged, hidden, and private (for non-REVIEW) (`S/idea.service.js:498-516`). Not trigram-based. |
| `POST /ideas` (`:83`) | AUTH | `createIdeaSchema`: `title` 3-180; `summary` 3-300; `description?` ≤8000; `problemOpportunity?` ≤2000; `beneficiary?` ≤500; `alignedGoals?` ≤4 of ORGANIZATIONAL_EXCELLENCE\|STRATEGIC_COMMUNICATION\|RESPONSIVE_SERVICE\|INCLUSION_BELONGING; `categoryIds` 1-6 (required); `challengeIds?` ≤10; `tags?` ≤12 each 1-40; `impactScope` SYSTEMWIDE\|REGION\|LOCATION (required); `impactRegion?`; `impactLocationId?`; `isPrivate?` (`z.coerce.boolean`). REGION needs `impactRegion` ("Choose a region"), LOCATION needs `impactLocationId` ("Choose a library or department") (`V:88-112`) | 201 `{idea}` (full detail). Transaction (`S/idea.service.js:371-401`): creates the idea (status SUBMITTED, priority MED); **RoutingEvent `SUBMITTED`** (actor = author); **auto-Follow by author**; **PointEvent `IDEA_CREATED`** (`pointsPerIdea`, default 100). `isPrivate` honoured only if author role is in REVIEW. Challenges must be ACTIVE (400 `"One or more challenges are not open for submissions"`; runs `reconcileChallengeStatuses` first). Location resolved to region (400 `"Unknown location"`). Tags: lowercased, `#` stripped, deduped, connect-or-create. Category ids that don't exist give a Prisma P2025, which maps to 404. No automod and no notifications. |
| `GET /ideas/:id` (`:91`) | VISIBLE | | `{idea}` detail (`S/idea.service.js:255-349`): all fields, `areaOfImpact`, `score`, `commentCount`, `viewCount`, `volunteers[]`, `myVote`, `following`, `volunteering`, `attachments[]` (hidden ones only for MGR), `decisions[]` (public: outcome, rationale, decidedBy, decidedAt; no scores), `panelMeeting`, `feasibilityDueAt`, `nextStepDueAt`, `implementationPath`, `mergedIntoId`, `hiddenAt`, `flaggedAt`, `moderationReason/Note`, `coverUrl`. **Side effect: `viewCount += 1` on every call** (`:256-260`), before the privacy check. Archived and merged ideas are still returned (client is expected to redirect). |
| `PATCH /ideas/:id/privacy` (`:94`) | REVIEW | `{isPrivate: coerce.boolean}` | Any REVIEW user (not just the author) can flip it. Returns idea (`S/idea.service.js:450-455`). No event or notification. |
| `PATCH /ideas/:id` (`:101`) | AUTH; service: author or SITE_ADMIN, else 403 `"Only the author or a site admin can edit this idea"` | `updateIdeaSchema`: partial of create fields (`categoryIds` ≤6 but may be empty, since `min(1)` is not enforced) (`V:144-157`) | Replaces categories, challenges, and tags wholesale when supplied (delete-all then create). Challenges must merely exist (not ACTIVE) on edit. No status restriction, so edits are allowed at any stage. No RoutingEvent. |
| `DELETE /ideas/:id` (`:109`) | author or SITE_ADMIN (403 `"Only the author or a site admin can delete this idea"`) | | Voids ALL point events for the idea, then hard-deletes (cascades comments, votes, routing, etc.) (`S/idea.service.js:457-466`). |
| `PATCH /ideas/:id/status` (`:117`) | MGR | `{status: key, note? ≤2000}` (`V:159-162`) | "Escape hatch": any stage to any stage, with no transition check (`S/idea.service.js:468-496`). Sets `nextStepDueAt=null`; RoutingEvent `STATUS_CHANGED` (from/to/note); if `note`, also a public `StatusNote`; enter LAUNCHED awards `IDEA_LAUNCHED` to the author, leaving it voids; notifies followers `IDEA_STATUS {toLabel}`. |

## 5. Engagement on ideas (8) — `R/ideas.routes.js`

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `PUT /ideas/:id/vote` (`:127`) | VISIBLE | `{value:'UP'\|'DOWN'}` | Upserts the single `Vote(user,idea)`; awards `VOTE_CAST` once per user/idea (idempotent); returns `{score, myVote}` (`S/engagement.service.js:25-35`). Self-voting is allowed. |
| `DELETE /ideas/:id/vote` (`:133`) | VISIBLE | | Deletes the vote and voids `VOTE_CAST` for that user and idea. |
| `PUT /ideas/:id/follow` (`:140`) / `DELETE` (`:145`) | VISIBLE | | Idempotent. `{following}`. |
| `PUT /ideas/:id/volunteer` (`:152`) | VISIBLE | | Upserts `IdeaVolunteer`; auto-follows; awards `VOLUNTEER_JOINED` (`pointsPerVolunteer`, 25); notifies the author (`VOLUNTEER_JOINED`) unless self. `{volunteering, volunteerCount}` (`S/engagement.service.js:64-84`). |
| `DELETE /ideas/:id/volunteer` (`:157`) | VISIBLE | | Removes it and voids the points (follow stays). |
| `GET /ideas/:id/comments` (`:164`) | VISIBLE | | `{items}` flat list ordered oldest-first; each `{id,body,parentId,author{+badges},authorId,createdAt,hidden,flagged,moderationReason,moderationNote,upvotes,myUpvote,attachments[]}`. Hidden comments are included only for MGR (`S/engagement.service.js:112-136`). |
| `POST /ideas/:id/comments` (`:165`) | VISIBLE | `{body 1-4000, parentId?}` (`V:181-184`) | 201 `{comment}`. A reply to a reply is flattened to the root, and the parent must belong to the same idea (404 `"Parent comment not found"`). Awards `COMMENT_POSTED` (+5); auto-follows; notifies followers `IDEA_COMMENT {snippet ≤100 chars}`; **fire-and-forget** `scanComment` (Azure Content Safety automod) and `tagCommentTone` (Azure Language sentiment) (`S/engagement.service.js:159-193`). |

## 6. Comments (5) — `R/comments.routes.js` (AUTH, no VISIBLE check)

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `PATCH /comments/:commentId` (`:32`) | author or SITE_ADMIN (403 `"Only the author or a site admin can edit this comment"`) | `{body 1-4000}` | Updates the body. No re-moderation and no re-tone (`S/engagement.service.js:195-207`). |
| `DELETE /comments/:commentId` (`:40`) | author or SITE_ADMIN | | Voids `COMMENT_POSTED`; hard-deletes (replies, if any, are expected to be orphaned to a null parent by the Prisma default SetNull on the optional relation (not tested)). |
| `PUT /comments/:commentId/upvote` (`:23`) / `DELETE` (`:27`) | AUTH | | Idempotent. `{upvotes, myUpvote}`. No points. |
| `POST /comments/:commentId/attachments` (`:14`) | comment author or SITE_ADMIN | multipart `file` | 201 `{attachment}`. Row carries `ideaId` + `commentId`, never cover (`S/attachment.service.js:113-130`). Same MIME and size limits. |

## 7. Attachments (3 + 3 under ideas) — `R/attachments.routes.js`

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `GET /attachments/:id` (`:13`) | AUTH. Hidden (`hiddenAt`) attachments give 404 unless MGR. | | Streams bytes: `Content-Type` = stored MIME, `Content-Disposition: inline; filename="<encodeURIComponent>"`, `Cache-Control: private, max-age=60`. |
| `DELETE /attachments/:id` (`:26`) | comment attachment: comment author/admin; idea attachment: idea author/admin | | `{items}`: the idea's remaining idea-level attachments. |
| `PATCH /attachments/:id/cover` (`:31`) | idea author/admin | | Must be an image and not a comment attachment. Clears other covers (one cover per idea). `{items}`. |
| `GET /ideas/:id/attachments` (`ideas.routes.js:239`) | VISIBLE | | Idea-level attachments only (`commentId` null), hidden excluded. |
| `POST /ideas/:id/attachments` (`:240`) | idea author or SITE_ADMIN (403 `"Only the author or a site admin can change attachments"`) | multipart `file`; `cover=true` in body or query | 201 `{attachment}`. `cover` requires an image (400 `"Cover image must be an image file"`). `file` missing gives 400 `"No file uploaded"`. Bytes stored in Postgres `Attachment.data`. |
| `POST /ideas/:id/attachments/from-url` (`:250`) | author/admin | `{url https ≤2000, cover?}` (`V:230-233`); cover defaults to true unless `cover:false` | **Server downloads the URL** (`downloadImage`, `S/image.service.js:105-119`): https only, follows redirects, 20 s timeout, must have `image/*` content-type, ≤10 MB. Stored as `stock-image.<ext>`. |

## 8. Taxonomy (9) — `R/taxonomy.routes.js` (mounted at `/`, so paths are `/api/categories`, `/api/tags`)

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `GET /categories` (`:14`) | AUTH | | `{items:[{id,name,imageUrl,ideaCount}]}` sorted by name. |
| `GET /tags` (`:15`) | AUTH | | `{items}`: first 100 tags alphabetically (hard `take: 100`, `S/taxonomy.service.js:26-28`). |
| `GET /categories/:id/image` (`:18`) | AUTH | | Bytes, `private, max-age=60`; 404 `"No image for this category"`. |
| `POST /categories` (`:30`) | ADMIN | `{name 1-60}` | 201; 409 `"A category with that name already exists"`. |
| `PATCH /categories/:id` (`:36`) | ADMIN | `{name}` | |
| `DELETE /categories/:id` (`:42`) | ADMIN | | Cascades `IdeaCategory`; ideas can end up with zero categories. |
| `POST /categories/:id/image` (`:50`) | ADMIN | multipart `file`, must be `image/*` | Stores bytes in `Category.imageData/imageMime`. |
| `POST /categories/:id/image/from-url` (`:56`) | ADMIN | body `{url}` (no zod; `req.body?.url`) | `downloadImage`. |
| `DELETE /categories/:id/image` (`:61`) | ADMIN | | |

## 9. Review queue / routing / private manager thread (2 + 8) 

Review area: `R/review.routes.js` (AUTH + REVIEW for all, `:8-11`).

| Endpoint | Gate | Input | Output |
|---|---|---|---|
| `GET /review/departments` (`:13`) | REVIEW | | `{items:[{id,key,name,active,count,overdue,dueSoon,mine}]}`. Active departments plus archived ones that still have routed ideas. `overdue`/`dueSoon` count ideas in FEASIBILITY_REVIEW by `feasibilityDueAt` vs. `feasibilityDueSoonDays`. `mine` = SUPERVISOR membership (`S/review.service.js:43-79`). |
| `GET /review/queue` (`:19`) | REVIEW | `?departmentId` = id, `all`, or `unassigned` | `{items:[{id,title,status,priority,submitter,score,departments[],coReview,assignedManager,feasibilityDueAt,overdue,dueSoon}]}`. `unassigned` (MGR only, else 403 `Not allowed`) = status SUBMITTED with zero routings. MGR otherwise sees all routed ideas (optionally by department). SUPERVISOR sees only their departments (403 `"Not your department"` if filtering on another). Excludes hidden and merged. Sorted overdue first, then due-soon (both by soonest due), then newest (`S/review.service.js:121-169`). Private ideas are included. |

Idea-scoped routing endpoints (`R/ideas.routes.js`):

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `GET /ideas/:id/routings` (`:276`) | DEPT | | `[{routingId,departmentId,key,name,isPrimary}]`, primary first. |
| `GET /ideas/:id/routing-events` (`:277`) | DEPT | | Timeline `[{id,type,actor,department,fromStatus,toStatus,note,createdAt}]` ascending. Types: SUBMITTED, ROUTED, COREVIEW_ADDED, COREVIEW_REMOVED, STATUS_CHANGED, PRIMARY_CHANGED, ASSIGNED, FEASIBILITY_SUBMITTED, PANEL_DECISION, SCOPING_SAVED, IMPLEMENTATION_SET, LAUNCHED, MERGED (`schema.prisma:95-109`). `SCOPING_SAVED` is never written. |
| `GET /ideas/:id/private-messages` (`:278`) | DEPT | | `{items:[{id,body,author,createdAt}]}` ascending. |
| `POST /ideas/:id/private-messages` (`:279`) | DEPT | `{body 1-4000}` | 201 `{message}`. No notification. One thread per idea, shared across co-reviewing departments. |
| `POST /ideas/:id/routings` (`:289`) | MGR | `{departmentId}` | Adds a routing; first routing becomes primary. RoutingEvent `ROUTED` (first) or `COREVIEW_ADDED`. 409 `"Idea is already routed to that department"`. **Does not change status**, set a due date, or set a manager (`S/review.service.js:193-215`). |
| `DELETE /ideas/:id/routings/:departmentId` (`:295`) | MGR | | Cannot remove the last routing (400 `"Cannot remove the only department; route to another first"`). If primary is removed, the oldest remaining is promoted (event `PRIMARY_CHANGED`). Event `COREVIEW_REMOVED`. |
| `PATCH /ideas/:id/routings/:routingId/primary` (`:300`) | MGR | | Event `PRIMARY_CHANGED`. |
| `PATCH /ideas/:id/review` (`:305`) | MGR | `{priority?: High\|Med\|Low, categoryIds? ≤6}` | Sets priority; replaces categories. No event. |

## 10. Workflow / stage transitions (11) — `R/ideas.routes.js`, `S/workflow.service.js`

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `POST /ideas/:id/assign` (`:175`) | MGR | `{departmentIds[] ≥1, managerId?}` (`V:296-299`) | Intake. Replaces ALL routings (first id = primary), sets `assignedManagerId`, `feasibilityDueAt = now + feasibilitySlaDays`, status to FEASIBILITY_REVIEW. RoutingEvent `ASSIGNED` (dept = first, toStatus, note `"Assigned to <name> for feasibility review"` or `"Assigned for feasibility review"`). 400 `"Unknown department"`/`"Unknown manager"`. **No status precondition and no notifications** (`:22-63`). `managerId` is not required to be a SUPERVISOR. |
| `POST /ideas/:id/unassign` (`:183`) | MGR | | Only from SUBMITTED or FEASIBILITY_REVIEW (400 `"Only ideas in intake or feasibility review can be returned to intake"`). Deletes routings, clears manager and `feasibilityDueAt`, sets SUBMITTED; event `STATUS_CHANGED` note `"Returned to intake — assignment cleared"` (`:98-121`). |
| `POST /ideas/:id/manager` (`:188`) | MGR | `{managerId?}` (empty clears) | Only in FEASIBILITY_REVIEW (400 `"The responsible manager can only be changed during feasibility review"`). Event `ASSIGNED` note `"Responsible manager set to <name>"`/`"... cleared"`. No notification. |
| `POST /ideas/:id/stage` (`:194`) | DEPT; service: MGR any stage, SUPERVISOR only FEASIBILITY_REVIEW to PANEL_REVIEW (else 403 `"You can only send an idea from Feasibility Review to Panel Review"`) | `{status, note? ≤2000 (internal), publicNote? ≤2000 (public)}` (`V:305-309`) | Same-stage is a no-op. FEASIBILITY_REVIEW to PANEL_REVIEW requires a FeasibilitySummary (400 `"Add a Feasibility & Cost Summary before sending to the panel"`). Sets `nextStepDueAt=null`. RoutingEvent type: `FEASIBILITY_SUBMITTED` (feasibility to panel), `IMPLEMENTATION_SET` (to implementation), `LAUNCHED` (to launched), else `STATUS_CHANGED`; `publicNote` creates a `StatusNote`; LAUNCHED award/void as in `PATCH status`; notifies followers (`:127-171`). The SUPERVISOR need not be the assigned manager, only in a routed department. |
| `GET /ideas/:id/feasibility` (`:204`) | DEPT | | `{summary}` or null. |
| `PUT /ideas/:id/feasibility` (`:205`) | DEPT | `feasibilitySchema`: `feasibility`, `cost`, `security`, `resources` each 1-4000 required; `recommendation?` ≤4000 (`V:347-353`) | Upsert (one per idea; `authorId` = first saver). No stage restriction, no event. |
| `POST /ideas/:id/panel-decision` (`:213`) | MGR | `outcome` APPROVED\|REVISIONS_REQUESTED\|CLOSED_CRITERIA\|CLOSED_NOT_FEASIBLE\|CLOSED_REFERRED_OUT; `rationale` 1-4000 required; `meetingId?`; `scores?{impact,cost,risk,equity,scalability,alignment}` each int 1-5 nullable (`V:370-385`) | Requires status PANEL_REVIEW (400 `"Idea is not in Panel Review"`). Creates `PanelDecision`; sets status (APPROVED to SCOPING, REVISIONS_REQUESTED to REVISIONS_REQUESTED, CLOSED_* to matching closed state); RoutingEvent `PANEL_DECISION` note `"Panel: <label> — <rationale>"`; notifies followers. Does NOT create a StatusNote, clear `nextStepDueAt`, or clear `panelMeetingId` (`:204-241`). |
| `GET /ideas/:id/decisions` (`:221`) | DEPT | | Decisions with scores (desc). Public detail omits scores. |
| `GET /ideas/:id/scoping` (`:224`) / `PUT` (`:225`) | DEPT | `scopingSchema`: 8 optional text fields ≤4000: pilotDesign, testingScope, successMetrics, resourceNeeds, dependenciesRisks, changeMgmt, equityAccessibility, budgetPath | Upsert. No stage restriction. |
| `POST /ideas/:id/implementation` (`:231`) | MGR | `{path: PILOT\|FULL\|RESEARCH\|GRANT\|PARKING_LOT}` | Only from SCOPING or IMPLEMENTATION (400 `"Set an implementation pathway from Scoping"`). Sets `implementationPath` and status IMPLEMENTATION; event `IMPLEMENTATION_SET` note = path label. **No follower notification, no `nextStepDueAt` reset** (`:296-310`). Path labels: Pilot / Prototype, Full Implementation, Further Research & Exploration, Grant-Driven Project, Innovation Pipeline Parking Lot. |

## 11. Status notes + tracking (3) — `R/ideas.routes.js`

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `GET /ideas/:id/status-notes` (`:259`) | AUTH only (no VISIBLE) | | `{items:[{id,status,body,author,createdAt}]}` ascending. Public notes shown to the submitter. |
| `POST /ideas/:id/status-notes` (`:260`) | MGR | `{status: key, body 1-2000}` | 201 `{note}`. Not tied to a transition, and no follower notification (`S/review.service.js:328-340`). |
| `PATCH /ideas/:id/tracking` (`:268`) | MGR | `estStart`, `estCompletion`, `targetDate` (free text ≤60 nullable), `nextStepDueAt` (≤40; ISO/`YYYY-MM-DD`/''), `mondayUrl` (url ≤500 or '') (`V:164-170`) | `{ok}`. An unparseable `nextStepDueAt` yields Invalid Date, so a Prisma error and 500 (`S/review.service.js:308`). |

## 12. Duplicates and merge (2) — `R/ideas.routes.js:71-81`

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `GET /ideas/duplicates` | MGR | | `{items:[{score(0-100), suggestedWinnerId, a, b}]}`, top 40 pairs with score ≥0.4 (title trigram Dice / word Jaccard, max of the two). Scans all unmerged ideas, including private and hidden, O(n²) (`S/merge.service.js:67-133`). |
| `POST /ideas/merge` | MGR | `{winnerId, loserId}`, different (`V:239-244`) | `{winner(idea detail), loserId, moved{votes,followers,comments,attachments}}`. Transaction moves/de-dupes votes, follows, tags, categories, challenges, routings (one primary), comments, notifications, private messages, routing events, status notes, panel decisions, attachments (one cover), feasibility and scoping (survivor wins), matchups; tombstones the loser (`mergedIntoId`, `mergedAt`, `mergedById`, `panelMeetingId=null`); RoutingEvent `MERGED` on the winner (note `Merged in “<loser title>”`); voids the loser's `IDEA_CREATED` and `IDEA_LAUNCHED` points. 400 if either is already merged. **Not moved**: volunteers, news links, vote/comment/volunteer points (`S/merge.service.js:136-231`). |

## 13. Departments (6) — `R/departments.routes.js` (ADMIN for all)

| Endpoint | Input | Output / side effects |
|---|---|---|
| `GET /departments` (`:12`) | | `{items:[{id,key,name,description,active,lead,ideaCount,supervisors[]}]}` (active first) |
| `POST /departments` (`:14`) | `{name 1-60, description? ≤500, leadUserId?}` | 201. `key` = slug (≤40) deduped with `-2`, `-3`...; 409 `"A department with that name already exists"` (case-insens.). |
| `PATCH /departments/:id` (`:21`) | `{name?, description?, leadUserId?, active?}` | `active:false` archives. |
| `DELETE /departments/:id` (`:28`) | | 409 unless archived, has no routings, and has no supervisors (`S/department.service.js:97-107`). |
| `POST /departments/:id/supervisors` (`:37`) | `{userId}` | Upserts membership. |
| `DELETE /departments/:id/supervisors/:userId` (`:44`) | | |

## 14. Panel (10) — `R/panel.routes.js` (gate for ALL: REVIEW, i.e. SUPERVISOR+MGR, `:11`)

| Endpoint | Input | Output / side effects |
|---|---|---|
| `GET /panel` (`:13`) | | `{panel:{id,name,chair,members[]}}` or null. A single panel is assumed (first by `createdAt`). |
| `POST /panel/members` (`:14`) | `{userId}` | Upsert. Any SUPERVISOR can do this. |
| `DELETE /panel/members/:userId` (`:15`) | | |
| `GET /panel/meetings` (`:17`) | | `{items:[{id,scheduledFor,notes,decisionCount}]}` desc. 404 `"No review panel configured"` if none. |
| `GET /panel/meetings/:id` (`:18`) | | `{meeting, items:[{id,title,submitter,status,priority,score,departments,assignedManager,feasibilityReady,decision}]}`: ideas slated (any status) |
| `POST /panel/meetings` (`:19`) | `{scheduledFor (any string, parsed by Date), notes? ≤2000}` | 400 `"Invalid meeting date"`. |
| `PATCH /panel/meetings/:id` (`:20`) | partial | |
| `DELETE /panel/meetings/:id` (`:21`) | | 400 `"Cannot delete a meeting that has recorded decisions"`; slated ideas fall back to unscheduled. |
| `GET /panel/agenda` (`:23`) | | `{items}`: ideas in PANEL_REVIEW (not hidden/merged) with `panelMeetingId`. |
| `POST /panel/agenda/:ideaId/meeting` (`:24`) | `{meetingId?}` (null/'' = unschedule) | Only for PANEL_REVIEW ideas (400 `"Only ideas awaiting panel review can be scheduled"`); 400 `"Unknown meeting"`. No notification. |

## 15. Challenges (17) — `R/challenge.routes.js` (AUTH; `manage` = `MANAGE_ROLES = [SUPERVISOR, MANAGER, SITE_ADMIN]`, `S/challenge.service.js:10`)

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `GET /challenges` (`:16`) | AUTH | | `{items:[{id,title,description,status,opensAt,closesAt,imageUrl,ideaCount,voteTotal}]}`. **Lazily runs `reconcileChallengeStatuses`**. Non-managers don't see DRAFT. `voteTotal` = sum of net votes across linked ideas (includes private and hidden). |
| `GET /challenges/:id` (`:17`) | AUTH | | `{challenge}`; DRAFT gives 404 for non-managers. |
| `GET /challenges/:id/image` (`:18`) | AUTH | | Bytes. No draft check. |
| `GET /challenges/:id/analytics` (`:29`) | manage | | `{total,votes,comments,advancing,launched,funnel[],contributors[≤5],weekly[≤12 weeks]}` over visible ideas (not hidden or merged) (`S/challenge.service.js:177-233`). "advancing" = SCOPING/IMPLEMENTATION/LAUNCHED. |
| `GET /challenges/:id/matchups` (`:32`) | AUTH (no draft check) | | `[{id,ideaA{id,title},ideaB,votesA,votesB,myPick}]` |
| `POST /challenges/:id/matchups` (`:33`) | manage | `{ideaAId, ideaBId}` | 201. Different ideas, both must be in the challenge (400 `"Both ideas must be in this challenge"`). |
| `POST /challenges/:id/matchups/:mid/vote` (`:39`) | AUTH | `{side:'A'\|'B'}` | Upsert; `{ok}`. The matchup is not checked to belong to `:id`. No points. |
| `DELETE /challenges/:id/matchups/:mid/vote` (`:44`) | AUTH | | |
| `DELETE /challenges/:id/matchups/:mid` (`:45`) | manage | | |
| `POST /challenges` (`:48`) | manage | `challengeSchema`: `title` 1-120, `description` 1-8000, `status?` DRAFT\|ACTIVE\|CLOSED (default DRAFT), `opensAt?`, `closesAt?` (strings parsed by Date; 400 `"Invalid date"`) (`V:119-125`) | 201 |
| `PATCH /challenges/:id` (`:54`) | manage | partial | |
| `DELETE /challenges/:id` (`:60`) | manage | | Cascades `IdeaChallenge`, matchups. |
| `POST /challenges/:id/ideas` (`:69`) / `DELETE .../ideas/:ideaId` (`:75`) | manage | `{ideaId}` | Curation. Works on any idea (private, hidden included) and any challenge status. |
| `POST /challenges/:id/image` (`:81`) | manage | multipart (image/*) | |
| `POST /challenges/:id/image/from-url` (`:87`) | manage | `{url}` unvalidated by zod | `downloadImage` |
| `DELETE /challenges/:id/image` (`:92`) | manage | | |

## 16. News (9) — `R/news.routes.js` (AUTH; `manage` = SUPERVISOR+MGR)

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `GET /news` (`:15`) | AUTH | `?category` ANNOUNCEMENT\|PILOT\|SPOTLIGHT\|EVENT (unvalidated) | `{items}` pinned first, then by `publishedAt||createdAt` desc. Non-managers see PUBLISHED only. Linked idea hidden from the DTO if hidden/merged. |
| `GET /news/:id` (`:16`) | AUTH | | `{post}`; DRAFT gives 404 for non-managers. |
| `GET /news/:id/image` (`:17`) | AUTH | | Bytes (no draft check) |
| `POST /news` (`:28`) | manage | `newsSchema`: `title` 1-180; `body?` ≤20000; `category?`; `ideaId?`; `challengeId?`; `status?` DRAFT\|PUBLISHED; `pinned?` (`V:219-227`) | 201. `publishedAt` is stamped when PUBLISHED. Linked ids are validated (400 `"Linked idea not found"`). |
| `PATCH /news/:id` (`:29`) | manage | partial | `publishedAt` stamped the first time it is published only. |
| `DELETE /news/:id` (`:30`) | manage | | |
| `POST /news/:id/image` (`:31`) | manage | multipart image/* | |
| `POST /news/:id/image/from-url` (`:32`) | manage | `{url}` (`imageUrlSchema`) | `downloadImage` |
| `DELETE /news/:id/image` (`:33`) | manage | | |

## 17. Notifications (3) — `R/notifications.routes.js` (AUTH)

| Endpoint | Output |
|---|---|
| `GET /notifications` (`:10`) | `{items[≤20 newest], unread}`; item `{id,type,read,createdAt,idea{id,title}|null,actor,data}`. Types: `IDEA_STATUS` (`data.toLabel`), `IDEA_COMMENT` (`data.snippet`), `CONTENT_MODERATED` (`data{targetType,action,reason,snippet}`), `VOLUNTEER_JOINED`. |
| `POST /notifications/read-all` (`:13`) | `{unread:0}` |
| `POST /notifications/:id/read` (`:16`) | `{unread}`. Scoped to the owner; others' ids are silently no-ops. |

Client polls every 30 s (`client/src/hooks/useNotifications.js:10`). There is no email and no push.

## 18. Moderation (8) — `R/moderation.routes.js` (AUTH)

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `GET /moderation/queue` (`:15`) | MGR | | `{flagged[], archived[], recentComments[25], recentLog[30]}`. Flagged is sorted by comment negative-sentiment score desc, then recency (`S/moderation.service.js:131-157`). |
| `GET /moderation/comments` (`:18`) | MGR | `?tone=positive\|neutral\|negative\|mixed`, `?take` 1-100 (default 50) | `{items}` visible comments. |
| `POST /moderation/flag` / `archive` / `restore` / `dismiss` (`:26-29`) | MGR | `moderationActionSchema`: `targetType` IDEA\|COMMENT\|ATTACHMENT; `targetId`; `reason?` one of NOT_APPROPRIATE\|OFF_TOPIC\|SATIRICAL\|TARGETING_INDIVIDUAL\|FOUL_LANGUAGE\|CONFIDENTIAL\|SPAM\|DUPLICATE\|OTHER (**required for FLAG/ARCHIVE/DELETE**, 400 `"A reason is required"`); `note?` ≤2000; `notifyAuthor?` (`V:207-215`) | `{ok}`. FLAG sets `flaggedAt`+reason/note. ARCHIVE sets `hiddenAt/hiddenById`, clears flag. RESTORE clears all. DISMISS clears the flag. Always writes a `ModerationLog` row (with snapshot, actor name). Notification `CONTENT_MODERATED` to the author only if `notifyAuthor` AND action ∈ {ARCHIVE, DELETE} AND author ≠ actor. Points: idea ARCHIVE voids author's `IDEA_CREATED` and `IDEA_LAUNCHED` (RESTORE restores); comment ARCHIVE/DELETE voids `COMMENT_POSTED` (RESTORE restores) (`:35-97`). |
| `POST /moderation/delete` (`:32`) | ADMIN | same | Hard delete of the target. Idea delete voids all points tied to the idea. |
| `POST /moderation/rescan` (`:36`) | MGR | `{limit?}` | Runs automod scan AND tone backfill in parallel over existing comments (default 1000 each, concurrency 5). `{moderation:{status,scanned,flagged,archived,clean,noSignal,errored,remaining}, tone:{tagged,positive,neutral,negative,mixed,noSignal,errored,remaining}}`. `moderation.status` is `disabled` if `AUTOMOD_ENABLED` is not true. |

## 19. Stats, leaderboard, points, badges (5 + 9) 

`R/stats.routes.js` (AUTH):

| Endpoint | Input | Output |
|---|---|---|
| `GET /stats` (`:11`) | | `{ideas,inProgress,completed,members,comments,votes}`. Raw counts over ALL rows (including private, hidden, merged) (`S/idea.service.js:518-530`). |
| `GET /stats/contributors` (`:13`) | `?limit` 1-20 (default 5) | Top by ledger points. |
| `GET /stats/leaderboard` (`:18`) | `?range` 90 or 365 (anything else = all-time) | `{items[≤20 ranked], me, weights{pointsPerIdea,pointsPerComment,pointsPerVote,pointsPerLaunch}}`; item `{id,name,workLocation,ideas,comments,votesCast,launched,volunteers,points,rank,...}` (`S/points.service.js:84-98`). |
| `GET /stats/points-history` (`:24`) | `?limit` 1-50 (default 20) | `{items:[{id,type,points,ideaId,at}]}` of the caller's active events. |
| `GET /stats/gamification` (`:29`) | | `{points,rank,totalRanked,level{name,index},next{name,pointsToNext,progress}|null,streakDays,badges[{key,icon,label,description,earned,progress,value,goal}]}`. Calls `ensureDefaults()` (seeds badges and levels if the tables are empty) (`S/gamification.service.js:40-70`). |

`R/badges.routes.js` (ADMIN; mounted at `/` so paths are `/api/badges`, `/api/levels`):

| Endpoint | Input | Notes |
|---|---|---|
| `GET /badges/metrics` (`:16`) | | Metric catalog: IDEAS, LAUNCHED, COMMENTS, VOTES_CAST, VOLUNTEERS, STREAK_DAYS, POINTS, RANK_TOP (`S/badge.service.js:13-22`). |
| `GET /badges` (`:19`) | | `{items}` |
| `POST /badges` (`:20`) | `icon` 1-8, `label` 1-40, `description` 1-140, `metric` (must be in catalog), `goal` int ≥1, `enabled?` (`V:252-259`) | 201. `key` = slug of label, uniquified. `sortOrder` = max+1. |
| `PATCH /badges/:id` (`:21`) | partial + `sortOrder` | |
| `DELETE /badges/:id` (`:22`) | | |
| `GET /levels` (`:25`) | | ordered by `minPoints` |
| `POST /levels` (`:26`) | `name` 1-40, `minPoints` int ≥0 (`V:269-272`) | 409 if the name or `minPoints` already exists. |
| `PATCH /levels/:id` (`:27`) | | |
| `DELETE /levels/:id` (`:28`) | | 400 `"At least one level is required"` on the last. |

## 20. Reports (3) — `R/reports.routes.js` (AUTH)

Window params: `?range` ∈ {30, 90, 365, 0=all}, default 90, or `?from=&to=` (any `Date`-parseable; either one overrides range; `to` is inclusive of the whole day) (`:10-23`).

| Endpoint | Gate | Output |
|---|---|---|
| `GET /reports` (`:27`) | REVIEW | `{range, totals{ideas,submitted,inProgress,launched,closed}, byCategory[{id,label,count}], byStatus[{key,label,count}], byGoal[{key,count}], overTime{granularity week\|month, points[{label,count}]}, pipeline{avgDaysToLaunch,avgDaysToDecision,feasibilityOverdue,feasibilityDueSoon,timeInStage[]}, engagement{topContributors,topByVotes,topByComments,topByHeat,topByHelpers}, commentTone{positive,neutral,negative,mixed,unscored,total}}` |
| `GET /reports/ideas` (`:34`) | REVIEW | `?dimension=status\|category\|goal&value=...` gives `{items:[{id,title,status,author,createdAt,score,commentCount}]}`; invalid params give `{items:[]}`. |
| `GET /reports/export/ideas` (`:46`) | MGR | `{generatedAt,count,ideas[{...fields, authorEmail, isPrivate, comments[{author,body,sentiment,createdAt}]}]}`. The client builds the xlsx (SheetJS). Includes private ideas, author emails, and all visible comments. |

## 21. Settings (2) — `R/settings.routes.js`

| Endpoint | Gate | Input | Output |
|---|---|---|---|
| `GET /settings` (`:13`) | AUTH | | `{settings}` (creates the id=1 row on first read) |
| `PATCH /settings` (`:16`) | ADMIN | `settingsSchema` (`V:320-336`): `feasibilitySlaDays` 1-365, `feasibilityDueSoonDays` 0-60, `panelDefaultWeekday` 0-6, `panelDefaultWeekOfMonth` 1-5, `heatHalfLifeHours` 1-8760, `heatWeightNew/Vote/Comment/Panel/View` 0-1000, `pointsPerIdea/Comment/Vote/Launch/Volunteer` 0-1000 (all `coerce.number().int()`, optional) | `{settings}` |

## 22. Locations (1), Form help (2), Images (1), Activity (1)

| Endpoint | Gate | Input | Output / side effects |
|---|---|---|---|
| `GET /locations` (`R/location.routes.js:10`) | AUTH | | `{regions:[{region, locations:[{id,name}]}]}` active only, sorted by region then name. |
| `GET /form-help` (`R/formHelp.routes.js:13`) | AUTH | | `{help:{key:text}}` |
| `PUT /form-help/:key` (`:16`) | ADMIN | `{text ≤1000}`; empty text deletes the row | `{key,text}`. `:key` is not validated against a known list. |
| `GET /images/search` (`R/image.routes.js:10`) | AUTH | `?q` (≥2 chars after trim, else `{results:[]}`) | `{results:[{url,thumbnail,title,creator,license,source}]}` ≤18. Pexels first; Pixabay merged in if Pexels returns <6. 1 h in-memory cache of non-empty results. 400 `"Image search is unavailable right now — try again shortly."` if no provider key is set (`S/image.service.js:73-101`). |
| `GET /activity` (`R/activity.routes.js:9`) | AUTH | `?limit` 1-30 (default 12) | `{items:[{type: IDEA\|STATUS\|VOTE\|COMMENT\|USER, text, ideaId, at}]}`. Merge of recent ideas, routing events with `toStatus`, votes (including who up/downvoted), comments, and new users, with private ideas filtered for non-REVIEW viewers (`S/activity.service.js:9-77`). |

---

## Endpoint counts by area

| Area | Count |
|---|---|
| Health | 1 |
| Auth | 4 |
| Users | 12 |
| Ideas core (list/private/similar/create/get/privacy/patch/delete/status) | 9 |
| Engagement on ideas (vote, follow, volunteer, comments list/create) | 8 |
| Comments (`/comments/*`) | 5 |
| Attachments (`/attachments/*` 3 + idea-scoped 3) | 6 |
| Taxonomy (categories/tags) | 9 |
| Review queue | 2 |
| Routing / private thread / review fields (idea-scoped) | 8 |
| Workflow (assign/unassign/manager/stage/feasibility×2/decision/decisions/scoping×2/implementation) | 11 |
| Status notes + tracking | 3 |
| Merge (duplicates + merge) | 2 |
| Departments | 6 |
| Panel | 10 |
| Challenges + matchups | 17 |
| News | 9 |
| Notifications | 3 |
| Moderation | 8 |
| Stats / leaderboard / points / gamification | 5 |
| Badges + levels admin | 9 |
| Reports | 3 |
| Settings | 2 |
| Locations | 1 |
| Form help | 2 |
| Images | 1 |
| Activity | 1 |
| **Total** | **157** |

(Ideas router total = 44: 9 + 8 + 3 attachments + 3 status/tracking + 8 routing + 11 workflow + 2 merge.)
