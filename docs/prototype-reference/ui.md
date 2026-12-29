# IdeaL prototype — UI reference

Source: `../ideal-prototype` (client `client/src/`, server `server/src/`). Read-only inventory for a rebuild on Vite + React Router + Tailwind + shadcn/ui + react-i18next.

Conventions in this doc:
- `file:line` is relative to `client/src/` unless prefixed `server/`.
- "warm" is the target theme. It is the only theme reachable in production: `EXPOSE_SKETCH = false` (`lib/theme.js:14`) forces `getStoredTheme()` to return `'warm'` (`lib/theme.js:17-19`). Sketch only appears via the dev-only Tweaks panel (`components/TweaksPanel.jsx:94`, mounted only when `import.meta.env.DEV`, `components/AppChrome.jsx:23,137`). Sketch is described only where a screen forks and the warm version lacks something.
- Strings are quoted exactly as in source. Curly quotes/ellipses are preserved.
- Role labels (`lib/roles.js:5-10`): `EMPLOYEE` = "Employee", `SUPERVISOR` = "Manager", `MANAGER` = "Director", `SITE_ADMIN` = "Site admin". Helper semantics (`lib/roles.js:14-18`): `canReview` = SUPERVISOR+MANAGER+SITE_ADMIN ("Manager and up"); `isManager` = MANAGER+SITE_ADMIN ("Director and up"; the name is misleading); `isAdmin` = SITE_ADMIN. Below, "Manager" always means the SUPERVISOR enum, "Director" the MANAGER enum.
- There is NO toast system in the prototype. Feedback is inline text ("saved ✓", "Saved ✓", button label swaps like "Saving…"), `window.confirm`, `window.alert`, and `ErrorCard`/`FieldError`. Every "toast" below is therefore an inline message. The rebuild should decide whether to adopt shadcn `Sonner`; the current strings are listed so they can be ported.
- Prototype dependencies (`client/package.json`): react 18, react-router-dom 6, @tanstack/react-query 5, recharts 3 (Reports only), xlsx (dynamic import, Reports export only). Fonts and styling are hand-written CSS + inline styles, not Tailwind.

---

## 1. Navigation

### 1.1 Routing and auth gates (`App.jsx`)

Provider order: `QueryClientProvider` → `ThemeProvider` → `BrowserRouter` → `AuthProvider` (`App.jsx:39-42`). `RequireAuth` wraps everything except `/login` (`App.jsx:46-52`); `RequireRole` redirects to `/` when the role is not in the list (`auth/RequireRole.jsx:6-10`), silently (no message). Unknown paths redirect to `/` (`App.jsx:128`). While `/auth/me` loads, `RequireAuth` shows the splash text "Loading KCLS IdeaL…" (`auth/RequireAuth.jsx:14`). Unauthenticated → `/login` with `state.from`, and login returns to `from.pathname` (`screens/AuthScreen.jsx:54,77`).

`REVIEW_ROLES = [SUPERVISOR, MANAGER, SITE_ADMIN]`, `MANAGER_ROLES = [MANAGER, SITE_ADMIN]` (`App.jsx:34-35`).

### 1.2 Warm top bar (`components/AppChrome.jsx:61-140`)

A single white (`var(--card)`) sticky-less header, height 64px, padding `0 26px`, bottom border `1px solid var(--line)` (`AppChrome.jsx:70`). Class `warm-topbar`. Left to right:

1. **Brand** (click → `/`): 34×34 accent rounded tile (radius 11) with the letter "i", then "KCLS IdeaL" (800 weight, 18px) (`:71-74`). The brand is a clickable `<div>`, not a link/button.
2. **Pill nav** (`WARM_NAV`, `:62`): "Home" (`/`, exact match), "Challenges" (`/challenges`), "Leaderboard" (`/leaderboard`), "News" (`/news`). Active pill = `var(--accent-soft)` background, `var(--accent)` text, weight 700; inactive transparent, `var(--ink2)`, weight 600; padding `8px 15px`, radius 999, 13.5px (`:63-66`). Active test: exact for Home, `pathname.startsWith(to)` otherwise (`:54`).
3. **"⚙ Manage ▾" dropdown** — only rendered if `manageItems.length > 0` (`:79`). Button toggles `menuOpen`; active (dark `var(--ink)` bg, `#fff` text) when pathname starts with `/review`, `/private-ideas` or `/admin` (`:53,81`). Panel: absolute, `top:110%`, left 0, min-width 190, white card, radius 12, `var(--shadow-card)`, padding 6, with a full-screen transparent backdrop that closes it (`:82-91`). Items (`:45-51`), emoji prefix included in the label:
   - "📋 Manager review" → `/review` (canReview)
   - "🔒 Private ideas" → `/private-ideas` (canReview)
   - "📊 Reports" → `/admin/reports` (canReview)
   - "🛠️ Admin dashboard" → `/admin` (isManager = Director/Site admin)
   - "👥 Users & access" → `/admin/users` (isAdmin)
   Selecting an item navigates and closes. No "current item" highlight in the warm menu (sketch has `.tabmenu-item.on`, `:168`). No Escape handling, no arrow-key navigation, no ARIA roles.
4. **Search** (hidden ≤860px via `.warm-search`, `styles/sketch.css:487-488`): pill input, `flex:1; max-width:340`, `var(--paper)` background, "⌕" glyph, placeholder "Search the community…", `aria-label="Search the community"`. Enter → `navigate('/?q=<encoded>')` or `/` if empty (`:57,97-104`). The input state is local and never re-syncs from the URL.
5. Spacer, then `<NotificationBell/>` (§3.5).
6. **"+ New idea"** button (accent pill, `var(--shadow-pri)`) → `/ideas/new` (`:108`). Visible to every role.
7. **Avatar button** (36px circle, accent bg, white initials = first letters of the name's words, first 2, uppercased, `:56`), `title="{name} · {roleLabel}"`. Opens menu (min-width 210, right-aligned, `:111-131`):
   - Header block: user name (13.5px bold) and `roleLabel(role)` (11.5px)
   - "My profile" → `/profile`
   - "My ideas" → `/my-ideas`
   - "🌙 Dark mode" toggle row (`aria-pressed={dark}`, `title="Toggle dark mode"`) with a 34×18 switch; calls `setDark(next)` (localStorage `kcls-mode` + `<html data-mode>`) then `PATCH /api/users/me {darkMode}` (`:36`). On mount, account's `user.darkMode` overrides the local cache (`:40-43`).
   - divider, then "Log out" (red, `var(--s-stop)`) → `POST /api/auth/logout`, clears query cache, navigate `/login` (`:128`; `auth/AuthProvider.jsx:38-43`). No `.catch` on the logout promise.
8. Below the header: `<Shell hideSidebar>` → `.shell > .frame > main.content` containing the route `<Outlet/>` (`components/Shell.jsx:34-41`).

≤860px: the top bar wraps (`height:auto`, gap 10) and the search is hidden (`styles/sketch.css:483-489`).

Not in the warm top bar but in the product: "Submit idea", "My ideas", "Profile" tabs exist only in the sketch chrome (`AppChrome.jsx:13-20`). In warm they are reached via "+ New idea" and the avatar menu.

### 1.3 Sketch chrome (for reference only; unreachable in prod)

Dark sticky `.switcher` bar (`AppChrome.jsx:144-184`): brand "KCLS IdeaL", tabs `MAIN_TABS` = "Home feed", "Submit idea", "My ideas", "Challenges", "News", "Profile" (`:13-20`), the same "⚙ Manage ▾" menu, bell, a `rolebadge` "{name} · {role}" and a "Log out" tab. Plus a left sidebar (`Shell.jsx:9-18,44-66`) with "Home", "Submit idea", "Challenges", "News", "Review" (canReview), "Review panel" (canReview, → `/admin/panel`), "Reports" (isManager, → `/admin`), "Leaderboard", a user block and "{role} view". Note the sketch sidebar is the ONLY place the prototype links to `/admin/panel` for Managers — see §5.

### 1.4 What each role sees

| Item | Employee | Manager (SUPERVISOR) | Director (MANAGER) | Site admin |
|---|---|---|---|---|
| Pills Home/Challenges/Leaderboard/News | yes | yes | yes | yes |
| "+ New idea", bell, avatar menu | yes | yes | yes | yes |
| "⚙ Manage ▾" | hidden | shown | shown | shown |
| 📋 Manager review `/review` | – | yes (own departments only) | yes (all + Intake) | yes |
| 🔒 Private ideas `/private-ideas` | – | yes | yes | yes |
| 📊 Reports `/admin/reports` | – | yes | yes | yes |
| 🛠️ Admin dashboard `/admin` | – | – | yes | yes |
| 👥 Users & access `/admin/users` | – | – | – | yes |
| Admin dashboard tiles | – | – | Reports, Review panel, Merge duplicates, Moderation | all 10 tiles |

Route gates that are NOT reachable from any warm menu: `/admin/panel` and `/admin/panel/meeting/*` (gate: REVIEW_ROLES, but the only warm link is the Director+ "Review panel" tile on `/admin`, `screens/MgmtScreens.jsx:922`), `/admin/duplicates`, `/admin/moderation` (tiles + a banner on `/review` for Director+). Managers have no link to the panel (see §5).

Server enforcement mirrors this and sometimes differs: see per-screen notes. `server/src/middleware/requireRole.js` defines `MANAGER_OR_ADMIN` (Director, Site admin), `REVIEW_ROLES`. CSRF: all `/api` mutations require header `X-Requested-With: XMLHttpRequest` (`server/src/middleware/csrf.js`; client `lib/apiClient.js:16`). Auth is cookie-based (`credentials: 'include'`).

---

## 2. Screens (in `App.jsx` order)

Shared conventions used by every screen:
- Loading: `LoadingCard` — bordered card, big `.hand` label (default "Loading…") + grey skeleton bars (`components/states.jsx:5-12`).
- Error: `ErrorCard` — red-bordered card, "⚠ Couldn’t load this", message (`error.message` or "Something went wrong"), optional "Try again" button (`states.jsx:14-23`).
- Empty: `EmptyCard` — dashed-border card with muted text (`states.jsx:25-31`).
- Field error: `FieldError` — red 12px hint line (`states.jsx:33-36`).
- React Query: `staleTime` 30s, no refetch on focus, retries once except for 401/403/404 (`lib/queryClient.js`).
- Feed pagination: `PAGE_SIZE = 12`, "Load more" button, `hasMore` from the server (`hooks/useIdeas.js:21-33`). No infinite scroll.
- Body-class side effects that widen the shell: `home-wide` (Home, My ideas), `challenge-wide` (Challenge detail), `review-wide` (Manager review with an idea open, Panel meeting with an idea open) — max-width `min(1760px, 97vw)` instead of 1280 (`styles/sketch.css:188-193`).

### 2.1 `/login` — LoginScreen (`screens/AuthScreen.jsx`, 208 lines)

Gate: public; if already authenticated, redirect to `from` or `/` (`:53-56`).

Warm layout (`:93-148`): full-viewport 2-column. Left panel 46% wide, gradient `linear-gradient(150deg,#6248e0,#3d2aa0)`, white text, padding 44: "i" tile + "KCLS IdeaL" (21px), headline "Where good ideas<br/>find each other." (34px, 800), paragraph "Share what you’d change, vote on what matters, and watch the best ideas become how KCLS works.", three bullets with emoji tiles ("💡 Share what you’d change", "🚀 See the best ideas launch", "🤝 Built with colleagues across KCLS"), footer "King County Library System · Staff innovation portal". Right: 340px form column.

Form column:
- Heading: "Welcome back" / "Create your account"; sub: "Sign in with your KCLS staff account." / "Join with your KCLS staff account."
- Disabled primary button with Microsoft 4-square logo, `title="Entra ID SSO will be enabled later"` (label text is cut off in my read of the line at `:119`; the sketch version says "Sign in with Microsoft (coming soon)", `:162`). Divider "or use email".
- Fields (all `<input class="inp">`, label above, no `htmlFor`):
  - Login: "Email" (type email, placeholder "you@kcls.org", autocomplete email), "Password" (type password).
  - Register adds: "Full name" (first), after password: "Work location (optional)" (placeholder "e.g. Bellevue Library") with quick-fill tag pills "Bellevue", "Redmond", "Renton", "Service Center" (`:129-131`), "Department / team (optional)" (placeholder "e.g. Circulation"). No "confirm password".
- Primary button: "Sign in →" / "Create account →" / "Please wait…" while busy. It is a plain `Btn` inside the form, so Enter submits (`:60-62`).
- Toggle link: "New to IdeaL?" + "Create an account" / "Already have an account?" + "Sign in". (Sketch copy: "New to KCLS IdeaL?" / "Create one".) Footer: "Access is limited to active KCLS staff (@kcls.org)".
- API: `POST /api/auth/login {email,password}`; `POST /api/auth/register {name,email,password,workLocation,team}` (both set `['me']` from `res.user`, `AuthProvider.jsx:26-36`). Errors: `ApiError.fieldErrors` map onto the matching `Input`'s `error`; otherwise `formError` red text; network error text "Network error — please try again" (`:83`). Server rules: password min 8, email lower-cased, registration restricted to `ALLOWED_EMAIL_DOMAIN` default `kcls.org` (`server/src/validators/schemas.js:10-21`, `server/src/config/env.js:20`).

### 2.2 `/` — HomeScreen (`screens/HomeScreen.jsx`, 631 lines)

Gate: any signed-in user. Purpose: the idea feed.

Warm layout (`:505-528`): `.warm-cols` = main column + 288px `WarmRail`.

Main column:
1. **Sort/filter bar** (`WarmSortTabs`, `:362-399`). Sort tabs as pills (active = `var(--ink)` bg + `#fff` text): "🔥 Hot" (`heat`, default), "New" (`new`), "Top" (`votes`) (`SORT_TABS`, `:348`). Right: status `<select>` (title "Filter by status"; options "All statuses" + 10 statuses: Submitted, Feasibility Review, Panel Review, Revisions Requested, Scoping, Implementation, Launched, "Closed — Criteria", "Closed — Not Feasible", "Closed — Referred", `STATUS_FILTERS`, `:350-361`) and category `<select>` ("All categories" + categories; title "Filter by category"). Selected status select turns accent-colored.
2. States: `LoadingCard "Loading ideas…"` (4 lines); `ErrorCard` with retry; `EmptyCard`: if `q || categoryId || status` → "No ideas match your search or filter." else "No ideas yet. Be the first to **+ New Idea**." (`:512-514`).
3. Vertical list of `WarmFeedCard` (§3.1), gap 14.
4. "Load more ideas ↓" ghost button (shows "Loading…" while fetching).

Right rail (`WarmRail`, `:407-468`):
- "🎯 Active challenge" dark panel (`var(--ink-panel)`), shown only if some challenge has `status === 'ACTIVE'` (first one): title (accent-light #c7bdf5), 2-line clamped description, "{n} idea(s)" + " · ends in {d}d" (if `closesAt` in future), accent "View" pill → `/challenges/:id`.
- "🏆 Top contributors" card: top 3 (`useContributors(3)`): rank number (1st accent), initials circle, name, `workLocation`, points (`toLocaleString`); row click → `/leaderboard`. Empty: "No contributors yet."
- "Recent activity" card: 4 items (`useActivity(4)`): colored dot by type, text, relative time ("just now", "Nm ago", "Nh ago", "Nd ago", else "Mon D"); clickable if `ideaId` → `/ideas/:id`. Empty: "No recent activity."

Filters sent: `GET /api/ideas?sort=&categoryId=&challengeId=&status=&q=&following=true&page=&pageSize=12` (`:500`; schema `server/src/validators/schemas.js:74-86`: sort ∈ new|votes|comments|heat). The server hides private ideas and archived content from non-privileged users (see §2.20/§5).

Warm omissions vs sketch (parity gaps to decide on): the warm page has no title search box (only the top-bar `?q=`, synced via `useSearchParams`, debounced 300ms, `:479-492`), no "Following" filter toggle, no challenge filter row, no "Most discussed" sort, no stat chips (Ideas / Active challenges / Comments / Votes from `GET /api/stats`), no "★ My ideas" button. `followingOnly` and `challengeId` state exist but are unreachable in warm (`:474-477`).

Sketch layout (`:531-630`): "Staff Idea Board" / "Ideas & updates across KCLS", stat chips, toolrow (search "🔍 Search ideas by title…", sort select "🔥 Heat" | "Newest" | "Top (votes)" | "Most discussed", status select, "☆ Following"/"★ Following" toggle titled "Show only ideas you follow", "★ My ideas", "+ New Idea"), category pill row with note "tags & categories filter the feed", "🎯 Challenge:" pill row (non-DRAFT challenges), 2-col (3-col at ≥1200px with `home-wide`) grid of `SketchFeedCard`, and a dark "Welcome, {firstName} 👋" `ActivityRail` ("Recent activity across KCLS IdeaL", "Loading activity…", "No activity yet — submit the first idea!"; tags IDEA/STATUS/VOTE/COMMENT/JOINED, `:292-345`). Sketch empty text for Following: "You’re not following any ideas yet — tap the ☆ on a card to follow one."

Calls on the card: `PUT/DELETE /api/ideas/:id/vote` ({value:'UP'|'DOWN'}; same value again = clear), `PUT/DELETE /api/ideas/:id/follow` (`hooks/useIdeas.js:107-137`). Both stop propagation so they don't open the idea. Click on the card → `/ideas/:id`.

### 2.3 `/ideas/new` — SubmitScreen (`screens/IdeaScreen.jsx:1204-1302`)

Gate: any signed-in user. Query `?challenge=<id>` pre-selects a challenge (`:1213-1214`).

Warm layout (`:1257-1290`): `.warm-cols`. Main: title "Share a new idea", sub "Big or small — if it could make KCLS better, we want to hear it.", `WarmDupAlert` (similar-ideas inline alert, §3.3), then `IdeaForm` (§3.2). Rail: dark card "💡 Tips for a great idea" (4 bullets: "• Lead with the **problem**, then your fix.", "• Be specific — who benefits and how?", "• One idea per post keeps voting clean.", "• Check similar ideas and add your vote there instead if it already exists.") and a card "What happens next" with 3 numbered steps: "**Community votes** and discusses your idea.", "**Feasibility review** by the innovation team.", "**Panel review** decides what moves forward."

Props to the form: submit label "Submit idea", `enableAttachments`, `allowPrivate = canReview(role)`, challenges = ACTIVE only, cancel → `/`.

Submit sequence (`:1223-1236`): `POST /api/ideas` (payload = form minus file/cover fields) → if cover file: `POST /api/ideas/:id/attachments` (multipart, `cover=true`); else if stock URL: `POST /api/ideas/:id/attachments/from-url {url, cover:true}`; then one `POST /api/ideas/:id/attachments` per extra file (sequential, uncaught failures abort the loop and show the generic error but the idea already exists) → navigate to `/ideas/:id`. Errors: `fieldErrors` → per-field `FieldError`; else `formError` (error message or "Something went wrong"). Server validation: `createIdeaSchema` (`server/src/validators/schemas.js:97-110`): title 3–180, summary 3–300, description ≤8000, problemOpportunity ≤2000, beneficiary ≤500, alignedGoals ≤4, categoryIds 1–6, challengeIds ≤10, tags ≤12×40, impactScope required, `isPrivate` only honored for REVIEW_ROLES.

Sketch layout: title "Share a new idea" / "Tell us how we can make KCLS better" + a right rail `SimilarRail` (§3.3).

### 2.4 `/ideas/:id/edit` — EditIdeaScreen (`IdeaScreen.jsx:1304-1399`)

Gate: route is open to any signed-in user, but the screen renders `ErrorCard` "You can only edit your own ideas." unless `user.id === idea.author.id` or Site admin (`:1333-1334`); server enforces the same (`server/src/services/idea.service.js:407`). Merged ideas redirect to the survivor (`:1319-1321`). Single layout (no warm fork): "Edit idea" / "Update your idea — changes save when you click “Save changes”." (sketch headings and `.psub` styling). Form is `IdeaForm` with `submitLabel="Save changes"`, `enableAttachments`, no `allowPrivate`, no `onTitleChange` (so no similar-ideas panel). Challenge options = ACTIVE + any the idea is already in.

Save sequence (`:1340-1360`): `PATCH /api/ideas/:id`; then cover handling (`POST /api/ideas/:id/attachments` cover=true | `POST …/attachments/from-url` | `PATCH /api/attachments/:id/cover` | `DELETE /api/attachments/:id` for a cleared cover; when a cover is replaced the old cover attachment is deleted too), then `DELETE /api/attachments/:id` for staged removals, then uploads; navigate to `/ideas/:id`. All sequential and non-transactional.

Known issue: the form only holds one category (`initial.categoryIds?.[0]`, `IdeaForm.jsx:94`) and submits `[categoryId]`, so saving an idea that has multiple categories silently drops all but the first.

### 2.5 `/ideas/:id` — IdeaScreen (`IdeaScreen.jsx:987-1093`, warm `:848-985`)

Gate: any signed-in user (server `requireIdeaVisible`, 403/404 for private ideas the user can't see). Effects: merged idea → redirect to `mergedIntoId`; archived (`hiddenAt`) and viewer not Director+ → redirect `/` (`:859-862`). States: `LoadingCard "Loading idea…"`, `ErrorCard`.

Warm layout: breadcrumb, optional archived banner, `PrivacyBanner`, then `.warm-cols`.

- **Breadcrumb**: "Home" (link) " / " first category name or "Ideas" " / " title (`:883-887`).
- **Archived banner** (Director+ only, `:889-893`): red-bordered card "**Archived (hidden from staff)** — {reason label}{: note}. Only managers/admins can see this."
- **PrivacyBanner** (`:336-357`, only if idea is private or viewer `canReview`): private → accent-soft card "🔒 Private idea" + "Visible only to managers & directors." + (canReview) ghost button "🌐 Make public" ("Publishing…" while pending); public (reviewers only) → "This idea is public." + "🔒 Make private" ("Updating…"). Calls `PATCH /api/ideas/:id/privacy {isPrivate}` (server: REVIEW_ROLES).
- **Main card** (`W_CARD_BIG`, radius 20, padding 22, shadow, flex): big vote column (`WarmBigVote`: 44×44 ▲/▼ tiles, 22px score; tiles take accent / `--s-stop` when active; `PUT/DELETE /ideas/:id/vote`) + content:
  - category chip (first category, else "Ideas") + `WarmStatusChip` (colored dot + full label e.g. "Closed — Did Not Meet Criteria")
  - H1 title (26px/800)
  - author row: avatar, name + `AuthorBadges`, "{roleLabel} · {workLocation} · {MM/DD/YYYY}", then pills "✋ I’ll help build this" / "✓ Helping" (`PUT/DELETE /ideas/:id/volunteer`) and "☆ Follow" / "★ Following" (`PUT/DELETE /ideas/:id/follow`)
  - cover image (250px tall, radius 14), `summary` (semi-bold), `description` (pre-wrap)
  - grey card: "Problem / Opportunity:", "Who benefits:", "Aligned goals:" + chips (labels via `goalLabel`)
  - tag chips "#tag"
  - footer: "💬 {n} comments", "👁 {n} views", right-aligned "✎ Edit" (author/Site admin), and for Director+ "⚑ Report" (opens `ModerationDialog`) or "Restore" when archived (`POST /api/moderation/restore`).
- **Discussion card** (`WarmDiscussion`, §3.4): "Discussion · {n}" + composer + threaded comments.
- **Right rail** (`:954-977`):
  1. `WarmWorkflow` "Workflow status": vertical 6-step timeline (Submitted, Feasibility review, Panel review, Scoping & planning, Implementation, Launched) with green ✓ done, accent ● current ("In progress"), grey future; closed ideas mark all as done (`cur = 6`); the Submitted step shows the created date; the step after the current one shows `NextStepEditor` (§below).
  2. "🙌 Helping build this ({n})": volunteer list (avatar, name, "{role label} · {workLocation}") or "No volunteers yet — be the first to help build this."
  3. "Details": Category(ies), Department(s) (or "Not yet assigned"), "Assigned to", "Submitted" (MM/DD/YYYY), "Heat score" "🔥 {round(heat)}" (colour `#e0912f`), "Views", "Area of impact" (`areaOfImpact.label`).
  4. Action card: "📊 Implementation status" (→ `/ideas/:id/track`), "🔗 View in Monday.com" (only if `mondayUrl`, opens new tab), "✎ Edit idea" (author/Site admin), "🗑 Delete idea" (author/Site admin; `window.confirm("Delete this idea? This also removes its votes and comments and cannot be undone.")` → `DELETE /api/ideas/:id` → navigate `/`; label "Deleting…").
  5. "Challenges" card (if any): "🎯 {title}" chips → `/challenges/:id`.
  6. "Similar ideas" card (`WarmSimilar`, only if results): thumbnail/placeholder, title, "▲ {score} · 💬 {commentCount}"; each is `<a href="/ideas/:id" target="_blank">`. Uses `GET /api/ideas/similar?title=` with the idea's own title.
- `ModerationDialog` for idea/comment moderation (§3.6).

`NextStepEditor` (`:600-642`): shows "🗓 Anticipated by **{MM/DD/YYYY}**" to everyone; for Director+ an "edit" link / button "＋ Set anticipated date" opens a date input with "Save" ("Saving…") / "Cancel" / "Clear" and a suggestion chip "Suggested: {date} · {reason}" ("Feasibility SLA", "Feasibility SLA ({n}d)", "Next panel meeting", "Next panel ({rule})" computed from settings via `lib/panelDate.js`). Saves via `PATCH /api/ideas/:id/tracking {nextStepDueAt}` (server: Director+).

Warm omissions vs sketch (these are real feature gaps in warm): (a) no `AttachmentsPanel` — non-cover attachments are not listed anywhere on the warm detail page (sketch: "Attachments ({n})" with "+ Add file", per-file "Set cover" / "Delete" / moderation "⚑"/"Restore", `:252-296`), (b) no manager challenge curation (`ChallengeManagePanel`: add/remove idea to challenges via `POST/DELETE /api/challenges/:id/ideas`, `:300-332`), (c) no "Manager review" lock-link (sketch `IdeaNav`, `:431-448`), (d) no attachment moderation, (e) no "Area of impact" in the main card (it is in Details), (f) no `targetDate` ("Target") row.

Sketch layout (`:992-1093`): tab strip "💬 Discussion" | "📊 Status" | 🔒 "Manager review" (link for reviewers, inert lock otherwise); sketch vote box; breadcrumb "Ideas › {categories}"; H1; "📍 Area of impact:" panel; "Attachments"; "Comments ({n})" with composer ("Add a comment…", "Post comment"/"Posting…", "No comments yet — start the discussion.", sketch comments have no replies or upvotes); right rail "This idea" (Status/Category/Department/"Assigned to"/Challenge/"Submitted"/"Target", Follow, volunteer, "📊 Implementation status", "🔗 View in Monday.com"), "🙌 Helping out ({n})", "Challenges", and "Manage" ("✎ Edit idea" / "🗑 Delete idea", note "only you (the author) and site admins can edit or delete this").

### 2.6 `/ideas/:id/track` — TrackScreen (`screens/MgmtScreens.jsx:59-176`)

Gate: any signed-in user (no RequireRole). No warm fork — sketch-styled markup under warm tokens. Purpose: implementation tracking / status history; Director+ can edit.

Layout: header "Implementation tracking", subtitle = idea title (click → `/ideas/:id`), `Status` pill. "Lifecycle" panel: `Stepper` (Submitted ✓ Feasibility ✓ Panel ✓ Scoping ✓ Implementation ✓ Launched; `components/primitives.jsx:123-141`) + either "Off the main path:" + status (closed/revisions) or note "the panel can also close an idea or request revisions at review". Left column: "Timeline" (Pathway label from `IMPL_PATHS`: "Pilot / Prototype", "Full Implementation", "Further Research & Exploration", "Grant-Driven Project", "Innovation Pipeline Parking Lot"; "Start: {estStart || '—'}" · "Target go-live: {estCompletion || '—'}"; "🔗 View full plan in Monday.com"), "Status notes — public" (each: status pill, body, "{Mon D} · {author}"; empty "No status notes yet."), and `DecisionsTimeline` ("Panel decisions", outcome label, rationale, "{decidedBy} · {date}") when `idea.decisions` present. Right rail:
- Director+ → "Director controls" panel: "Change status" `<select>` (all 10 statuses incl. closed variants, labels from `STATUS`), "Est. start" (placeholder "Mar 2026"), "Est. completion" (placeholder "Sep 2026"), "Monday.com link" (placeholder "https://…"), "Public status note" textarea (placeholder "Add an update everyone can see…"), button "Save updates" / "Saving…" — fires `PATCH /api/ideas/:id/tracking {estStart,estCompletion,mondayUrl}` and, if status changed or a note was typed, `PATCH /api/ideas/:id/status {status,note}` concurrently (`:87-92`; no error display).
- Others → "Status" panel with skeleton lines + note "only directors can change status".
Server: `PATCH /ideas/:id/status`, `/tracking`, `POST /status-notes` are Director+ (`server/src/routes/ideas.routes.js` ~ lines 117-124, 262-272); `GET /status-notes` has no visibility check.

### 2.7 `/review` and `/review/:id` — DiscussionScreen ("Manager review") (`MgmtScreens.jsx:713-892`)

Gate: REVIEW_ROLES. Manager (SUPERVISOR) sees only departments where `d.mine`; Director+ also sees "📥 Intake" and "All" (`canSeeAll = isManager`). Server: `/review/*` Supervisor+; per-idea private workspace endpoints use `requireDeptAccess` — Director/Site admin, or a Manager whose departments intersect the idea's routed departments; submitter never (`server/src/middleware/requireDeptAccess.js`).

Warm overview (no `:id`, `:746-818`): title "Manager review", sub "Move ideas through the pipeline, request revisions, and keep the discussion healthy." Four stat cards: "In your queue", "Needs feasibility" (+ "{n} overdue"), "In panel", "Overdue / due soon". Director+ banner (clickable → `/admin/moderation`): "⚑ **Keep the discussion healthy** Review flagged comments & attachments in the moderation queue." + button-ish "Review flags →". Queue table card "Review queue" with department chips (active = dark pill): "📥 Intake {n}", "All {n}", then each department "{name} {count}" (chip click sets `?dept=`; "unassigned" | "all" | dept id). Columns: Idea / Priority / ▲ / Status / Action ("Review →"). Row shows title, "{submitter} · {depts}" + " · ⚠ overdue" / " · ⏳ due soon". Empty: "No unassigned ideas — all caught up." (intake) / "No ideas routed to this department yet." Calls: `GET /api/review/departments`, `GET /api/review/queue?departmentId=` (and a second call with `unassigned` for the Intake count, Director+ only).

Workspace (with `:id`, same for warm and sketch, `:820-891`): header "Manager review" / "Ideas routed to manager departments — private" + `Lock` "private workspace"; note "nothing here is visible to the submitter or the public"; department chip panel ("Manager department:", chips with SLA badges red=overdue/amber=due-soon; note for Director+ "admins & directors can view any department and reassign ideas"; for Managers "you see only ideas routed to your department"). Three columns: queue list (46% wide with no idea open; 220–300px with one), `ReviewDetail` (§2.7.1), and sticky `NotesPanel` (§2.7.2).

#### 2.7.1 ReviewDetail (`:572-711`) — also used by Panel meeting
Header: idea title, "submitted by {author} · public votes ▲{score}", `Lock` "internal". Meta row: `Status`, "· Manager: **{name}**", "· feasibility due {date}", pills "⚠ overdue" / "⏳ due soon" (window from `settings.feasibilityDueSoonDays`, default 3), pathway label. Sections, in order:
1. **AssignPanel** (Director+, status submitted|feasibility; `:445-536`). Intake: "Assign for feasibility review — pick at least one department", department pills (toggle; active = `Pill cat`), red hint "Select a department above to enable assignment.", "Responsible manager:" `<select>` ("— unassigned —" + managers belonging to the selected dept(s); `role === 'SUPERVISOR'` users only), button "Assign →" ("Assigning…") disabled without a department → `POST /api/ideas/:id/assign {departmentIds, managerId}`; hint "starts the 14-day feasibility clock" (number is hard-coded text; the real SLA is the setting `feasibilitySlaDays`). After assignment: collapsed "▶ Feasibility review assignment · Manager: **{name}** · edit"; expanded shows manager select, "Update manager" (`POST /ideas/:id/manager`), and red-bordered "Unassign — return to intake" (confirm: "Return this idea to intake? This clears the assigned department(s), responsible manager, and feasibility due date." → `POST /ideas/:id/unassign`).
2. **Routing/co-review card** "Assigned manager department(s)": pills with " ★" on the primary dept; Director+ can expand to remove (×, `DELETE /ideas/:id/routings/:departmentId`) or add ("+ Add department…" + "Add", `POST /ideas/:id/routings {departmentId}`); badge "👥 co-review · {n}" when >1; "Not routed yet"; note "add more than one department to co-review — the idea shows in each queue and shares this private thread".
3. `FeasibilitySummaryCard` (status feasibility|panel|revisions): "Feasibility & Cost Summary", note "the Manager's assessment the panel reviews — not an approval/denial"; textareas "Technical feasibility", "Cost considerations", "Security implications", "Required resources" (all required to enable save) and "Recommendation (optional)"; button "Save summary" / "Update summary" / "Saving…", "saved ✓", "last updated {date}" → `PUT /api/ideas/:id/feasibility`.
4. `PanelDecisionForm` (Director+, status panel): "Record panel decision": Outcome `<select>` ("Approve → Scoping", "Request revisions", "Closed — Did Not Meet Criteria", "Closed — Not Feasible", "Closed — Referred Out"), "Rationale" (required; placeholder "Recorded with the decision and shown to the submitter"; error "Rationale is required"), "Criteria scores (1–5, optional)" six selects (Impact, Cost, Risk, Equity, Scalability, KCLS alignment), "Meeting (optional)" select ("— not tied to a meeting —" + meeting dates, only if meetings exist), "Record decision" / "Recording…" → `POST /api/ideas/:id/panel-decision`. Director+ only server-side.
5. `DecisionsTimeline` "Panel decisions" with scores line.
6. `ScopingPlanCard` (status scoping|implementation): "Scoping & Planning", note "develop the approved idea into a defined initiative with the submitter"; 8 textareas — "Pilot / prototype design", "Testing scope", "Success metrics", "Resource needs & timelines", "Dependencies & risks", "Communication & change management", "Equity & accessibility", "Budget / funding path"; "Save plan"/"Update plan"/"Saving…" → `PUT /api/ideas/:id/scoping`.
7. `ImplementationPicker` (Director+, status scoping): "Move to implementation", pathway select (5 options above), "Advance → Implementation" → `POST /api/ideas/:id/implementation {path}`.
8. `StageActions` ("Stage actions", `:221-280`): feasibility → "Send to Panel Review →" (disabled with `title="Add a Feasibility & Cost Summary first"` until a summary exists; available to Managers too), Director+: "Request revisions", "Close — Not Feasible"; revisions (Director+) → "Back to Feasibility", "Send to Panel"; implementation (Director+) → "Launch →"; launched/closed (Director+) → "Reopen → Feasibility". All are `POST /api/ideas/:id/stage {status, note?, publicNote?}`. "Request revisions" opens an inline form: "Internal note (routing history — not shown to the submitter)" (required; button disabled with title "An internal note is required") and "Public note to submitter (optional — visible to the submitter)"; buttons "Cancel", "Request revisions" / "Saving…". Server: Managers may only move feasibility → panel (`server/src/services/workflow.service.js:133-140`); sending to panel requires a feasibility summary ("Add a Feasibility & Cost Summary before sending to the panel").
9. **Routing history** (collapsed by default, count in parens): event labels from `EVENT_LABEL` ("Submitted to the board", "Routed to a department", "Co-review added", "Co-review removed", "Status changed", "Primary department changed", "Assigned for review", "Feasibility submitted", "Panel decision", "Scoping saved", "Implementation path set", "Launched") + " · {dept}" + " → {status label}", note, "{actor} · {Mon D}"; empty "No history yet."

#### 2.7.2 NotesPanel (`:540-570`)
Sticky right column: "Private discussion" (+ " · shared across {n} departments" when co-reviewed), amber left border list of "{author} · {Mon D}" notes ("No internal notes yet."), textarea "Add an internal note…", button "Post note" / "Posting…" → `POST /api/ideas/:id/private-messages {body}`.

Other server notes: `GET /api/users` (used to populate the manager picker) is Director+ only (`server/src/routes/users.routes.js:~52`), so a Manager opening a review gets 403 there; harmless because the pickers are Director+ only.

Sketch: header "Manager review" / "Ideas routed to manager departments — private".

### 2.8 `/profile` — ProfileScreen (`screens/ProfileScreen.jsx`, 345 lines)

Gate: any signed-in user. Warm layout (`:204-286`):
- Header card (radius 20, shadow): 96px gradient banner (`linear-gradient(120deg,var(--accent),#8a74ff)`), 84px rounded-square initials avatar overlapping it, name (22px), sub line `{roleLabel} · {workLocation} · Joined {Mon YYYY}`, button "✎ Edit profile" / "Close settings".
- 4 stat tiles: "Ideas posted", "Launched" (status === launched), "Contributions", "Points · #{rank} this Q" (or "Points"), value = leaderboard `me.points` (quarter, `useLeaderboard(90)`), accent.
- Settings (collapsed by default, `settingsOpen`): left `DetailsCard`, right `SecurityCard` + `NotifyCard`.
  - **Profile details**: "Name · from login" and "Email · from login" read-only boxes with 🔒; "Work location" (placeholder "e.g. Bellevue Library"), "Department / team" (placeholder "e.g. Circulation"); button "Save changes" / "Saving…" / "Saved ✓" → `PATCH /api/users/me {workLocation, team}`.
  - **Security**: note "change your password"; "Current password", "New password" (placeholder "at least 8 characters"), "Confirm new password"; client errors "Enter your current password", "Password must be at least 8 characters", "Passwords do not match"; button "Change password" / "Updating…" / "Password updated ✓" → `POST /api/users/me/password {currentPassword,newPassword}`; failure → server fieldErrors or `{form: message}` / "Could not change password".
  - **Notifications**: note "preferences are display-only in v1"; four non-interactive switches: "Activity on my ideas" (on), "Replies to my comments" (on), "Status changes on ideas I follow" (on), "Weekly digest email" (off). The switch is a `<span>`, not a control; nothing is saved.
- Tabs (pills, active = ink): "Ideas ({n})" (grid of `WarmMiniCard`, auto-fill min 220; empty "You haven’t submitted any ideas yet."; Launched ideas show a green "Launched" chip instead of the category), "Contributed ({n})" (rows "{action} {title}", empty "No contributions yet — vote or comment on an idea."), "Badges" (`WarmLevel` + `WarmBadges`, max-width 440).
Data: `GET /api/users/me/ideas`, `GET /api/users/me/contributions`, `GET /api/stats/leaderboard?range=90`, `GET /api/stats/gamification`.

Sketch: "My profile" / "Your ideas, activity & settings", `ProfileHeader` with a disabled "📷" "Change photo (coming soon)" button, "Profile photo — photo upload — coming soon" card (`PhotoCard`), and all cards always visible in a right rail.

### 2.9 `/my-ideas` — MyIdeasScreen (`screens/MyIdeasScreen.jsx`, 287 lines)

Gate: any signed-in user. Warm layout (`:159-216`, `.warm-cols`): "My ideas" / "Everything you’ve submitted, saved, or joined in on."; underline-style tabs `Submitted {n}` | `Following {n}` | `Contributed {n}` (default Submitted). The first two use `GET /api/ideas?authorId=<me>&sort=new` / `?following=true&sort=new` (same infinite feed as Home) and render `WarmIdeaRow` (56px thumb or 💡, category chip, `MiStatus` dot label, title, "Submitted {Mon D} · 💬 {n}", big score + "votes"). Empty: "You haven’t submitted any ideas yet — **+ New idea**." / "You’re not following any ideas yet — tap ☆ on any idea." "Load more ↓". Contributed: rows (action chip + title) from `GET /api/users/me/contributions`; empty "No contributions yet — vote or comment on an idea to see it here."

Rail: `WarmImpact` (gradient card "Your impact this quarter", big "{points} pts", "Rank #{rank} of {members} staff" or "Not ranked yet — post an idea to get on the board.", per-action lines "{n} idea(s) posted +{pts}" etc. from leaderboard `weights`, link "View leaderboard →"), `WarmLevel`, `WarmBadges`, `WarmPointsHistory` ("Recent points": "+{points}", label from `PH_LABEL` — "Posted an idea", "Commented", "Cast a vote", "Idea launched 🚀" — and relative age; `GET /api/stats/points-history?limit=12`).

The `sort` state exists but warm has no sort control (always "new"). Sketch: pill tabs "My ideas (n)", "★ Following (n)", "Contributed (n)" + sort select (Newest / 🔥 Heat / Top (votes) / Most discussed) + rich `FeedCard` grid, plus "+ New Idea".

### 2.10 `/private-ideas` — PrivateIdeasScreen (`screens/PrivateIdeasScreen.jsx`, 83 lines)

Gate: REVIEW_ROLES (server `GET /api/ideas/private` is also REVIEW_ROLES). No warm fork; uses `.phead`/`.ptitle` classes. Title "🔒 Private ideas", sub "Manager- and director-only ideas — not visible to other staff until published.", "+ New idea". Toolbar: text input "🔍 Search private ideas…" (debounced 300ms), status select ("All statuses" + same 10), category select ("All categories"). Always `sort=new`. Cards = `FeedCard` (warm horizontal) in a `.grid2` (2-col). Empty: "No private ideas match your filter." / "No private ideas yet. Create one with the 🔒 Private option on the idea form." "Load more ↓".

### 2.11 `/challenges` — ChallengesScreen (`screens/ChallengesScreen.jsx`, 223 lines)

Gate: any signed-in user (Drafts are hidden from non-reviewers server-side, `server/src/services/challenge.service.js:74-76`; creating/managing is reviewers).
Warm (`:174-199`): header "Challenges" / "Focused calls for ideas around a specific theme. Jump in and rack up points." + (canReview) `NewChallengeForm`. States: `LoadingCard "Loading challenges…"`; empty: reviewers "No challenges yet — create the first one." / others "No active challenges right now."
- **Featured** (first ACTIVE challenge; `WarmFeatured`, `:113-138`): gradient hero card (accent → accent-strong), chip "🔴 Live now · ends in {d} day(s)", title (30px), description, counters "{n} ideas" / "{n} contributors" (from `GET /api/challenges/:id/analytics`, which is reviewer-only — for employees this call 403s and the count shows 0, avatars omitted), up to 4 avatar circles, buttons "View challenge" (outline; text not captured in grep but the destination is `/challenges/:id`) and "Submit an idea →" (`/ideas/new?challenge=:id`).
- **Grid** of the rest (min 240px): `WarmChallengeCard` — cover (132px or accent-soft block), status chip ("● Open" `#e7f4ec/#3f9d5a`, "✓ Closed" `#f0edf7/#6b6778`, "Draft" `#f9f0dd/#c98a2a`), title, 56px description, "{n} ideas · ends {d}d" | "ended" | "open", and "Join" / "View results" pill. Closed cards at 0.86 opacity + grayscale.
- **NewChallengeForm** (`:59-106`): "+ New challenge" button toggles an inline panel "New challenge": "Title…", description textarea ("What's the theme / prompt? What kind of ideas are you soliciting?"), "Status" select ("Draft (hidden from staff)" | "Active (open for ideas)" | "Closed"; default ACTIVE), "Opens" and "Closes" date inputs, "Cancel", "Create challenge" / "Creating…" (disabled until title and description are filled) → `POST /api/challenges {title,description,status,opensAt,closesAt}`; note "add a cover image after creating, from the challenge page". In warm this panel renders inside the header flex row, so it is squeezed next to the title (unsure whether intended).
Sketch: card grid with ribbon "CHALLENGE", status pill, timeline text via `timeline()` ("Ended {date}", "⏳ {n} days left", "⏳ 1 day left", "⏳ closes today", "past close date", "Open", "Draft"), "💡 {n} ideas ▲ {n} votes".

### 2.12 `/challenges/:id` — ChallengeDetailScreen (`screens/ChallengeDetailScreen.jsx`, 336 lines)

Gate: any signed-in user (draft → 404 for non-reviewers). **No warm fork**: renders the sketch markup under warm tokens (ribbon hidden by CSS, `.hand` heading in sans).
Layout: "← Challenges" ghost button; hero card (150px cover or `Img` placeholder, status pill "Active"/"Closed"/"Draft" + `timeline()` text, H2 title (30px `.hand`), description (pre-wrap), "💡 {n} ideas · ▲ {n} votes", and for ACTIVE: primary "+ Add an idea to this challenge" → `/ideas/new?challenge=:id`).
- **Manage challenge** (canReview): panel with "🔍 Search stock photos" ("Applying…"; `ImagePicker` → `POST /api/challenges/:id/image/from-url {url}`), "Upload cover" (`POST /api/challenges/:id/image`, "Uploading…"), "Remove cover" (`DELETE /api/challenges/:id/image`), "Edit", red "Delete" (confirm "Delete this challenge? Ideas stay, but lose this grouping." → `DELETE /api/challenges/:id` → `/challenges`). Edit form: title, description, Status select, Opens/Closes dates, "Cancel", "Save"/"Saving…" → `PATCH /api/challenges/:id`.
- "Ideas in this challenge ({n})": `GET /api/ideas?challengeId=:id&sort=votes` feed of `FeedCard` (3-up grid at ≥1200px thanks to `challenge-wide`), "Load more ↓", empty "No ideas yet — be the first to add one." (ACTIVE) / "No ideas were submitted to this challenge."
- **⚔ Head to head** (`HeadToHead`, `:221-262`; visible to everyone only if matchups exist, else reviewers): note "pick which idea you’d back — live tally, change your vote anytime"; reviewers: two selects "Idea A…" / "Idea B…" + "+ Matchup" / "Adding…" (error "Pick two different ideas"); note "add at least two ideas to the challenge to create a matchup". Each `MatchupCard`: two buttons (title, "✓ your pick · {n} vote(s) · {pct}%"; title attribute "Click to undo your vote" / "Vote for this idea"), "vs", reviewer × ("Delete matchup", confirm "Delete this matchup and its votes?"), A/B split bar. Calls: `GET/POST /api/challenges/:id/matchups`, `POST …/matchups/:mid/vote {side}`, `DELETE …/matchups/:mid/vote`, `DELETE …/matchups/:mid` (server: create/delete = reviewers). Empty "No matchups yet."
- **Analytics** (reviewers, collapsible "Show ▼"/"Hide ▲", `aria-expanded`): metric tiles Ideas / Votes / Comments / Advancing / Launched / "→ scoping+"; "Stage funnel" bars per `Status`; "Submissions over time" mini column chart by week; "Top contributors" list ("{n} idea(s)"). Empty "No ideas yet — analytics will appear once ideas are submitted." `GET /api/challenges/:id/analytics`.

### 2.13 `/news` — NewsScreen (`screens/NewsScreen.jsx`, 376 lines)

Gate: any signed-in user can read PUBLISHED posts; reviewers (`canReview`) also see drafts and can write/manage (`server/src/services/news.service.js:10,50-60`; routes `server/src/routes/news.routes.js`).
Warm (`:304-336`, `.warm-cols`): header "News & announcements" / "What’s happening with staff ideas across KCLS." + (canPost, not composing) "+ New post". `GET /api/news?category=`. Empty: "No posts yet — write the first one." / "No news yet — check back soon." The first post renders as a "featured" card (200px cover, category chip `{emoji} {label}`, "Draft" chip, date, title (21px), 3-line clamp body, `LinkedRef`, author avatar+name); the rest as compact rows (72×64 thumb or emoji tile). Category styles (`NEWS_STYLE`, hex, not tokenised): ANNOUNCEMENT `#6248e0/#efeafc 📣`, PILOT `#3f9d5a/#e7f4ec 🚀`, SPOTLIGHT `#c98a2a/#f9f0dd ⭐`, EVENT `#2f6fd6/#e5f0fb 📅`. Pinned state is NOT displayed in warm (sketch shows "📌 PINNED" ribbon), though the server sorts pinned first.
- Manager actions on each card (reviewers): "✎ Edit", "📌 Pin"/"📌 Unpin" (`PATCH /api/news/:id {pinned}`), "Publish"/"Unpublish" (`PATCH {status: 'PUBLISHED'|'DRAFT'}`), "Delete" (`window.confirm("Delete this post?")` → `DELETE /api/news/:id`).
- **NewsEditor** (`:138-237`) — inline above the list; titles "Write a news post" / "Edit post". Fields: "Headline" (required; client error "Title is required"; placeholder "A clear, engaging title…"), "Category" select ("— none —" + Announcements | Pilots | Staff spotlight | Events), "Body" textarea (placeholder "Write your update…"), "Promote an idea (optional)" select (latest feed page of ideas, `GET /api/ideas?sort=new`; limited to 12), "Promote a challenge (optional)" select, "Cover image (optional)" (existing cover with "Remove cover" (`DELETE /api/news/:id/image`), "🔍 Search stock photos" + native `<input type=file accept=image/*>`, preview "stock photo selected" with "× clear"). Buttons: "Cancel"; create → "Save draft" and "Publish"/"Publishing…"; edit → "Save changes"/"Saving…". `POST /api/news` or `PATCH /api/news/:id`, then image `POST /api/news/:id/image` (multipart) or `POST /api/news/:id/image/from-url`.
- `LinkedRef` (`:115-135`): tappable accent-soft card "💡 LINKED IDEA" / "🚩 LINKED CHALLENGE" + title + `Status` pill / challenge status pill + "→"; → `/ideas/:id` or `/challenges/:id`.
- **Rail** (`WarmNewsRail`): "Categories" list ("All updates", then "📣 Announcements", "🚀 Pilots", "⭐ Staff spotlight", "📅 Events"); dark card "🔔 Stay in the loop" / "Get a weekly digest of launches and new challenges in your inbox." with button-like "Manage notifications" → `/profile`. No digest exists (Profile switches are display-only) — copy is misleading.
Sketch: header "News & updates" / "Announcements & stories from across KCLS"; non-reviewers see "📣 Only supervisors, directors & admins can publish news posts."; cards with ribbon "NEWS"/"📌 PINNED".

### 2.14 `/admin` — AdminScreen (Admin dashboard) (`MgmtScreens.jsx:897-1042`)

Gate: Director + Site admin (`MANAGER_ROLES`).
Warm (`WarmAdmin`, `:897-996`): "Admin dashboard" / "The health of staff innovation across KCLS." Four stat cards: "Total ideas", "Active participants" (`stats.members`), "Launched to date", "Avg. time to decision" ("{n}d"). Two cards: bar chart "Ideas submitted — recent weeks|recent months" (last 8 points, hand-rolled flex bars; last 3 bars accent, others `#c3b3f2`; empty "No submissions in range.") and donut (conic-gradient, `PIE = #6248e0 #e0912f #2f6fd6 #3f9d5a #b0476a`) "Ideas by category" top 5 with percentages (empty "No categorized ideas yet."). "Manage" tile grid (auto-fit 220px; icon, name, sub): "📊 Reports & analytics — Category, status & pipeline" (`/admin/reports`), "👥 Users & roles — Access & permissions" (`/admin/users`, admin), "🏷️ Categories & tags — Categories & stock photos" (`/admin/categories`, admin), "🏢 Departments — Routing & leads" (`/admin/departments`, admin), "🏅 Badges & levels — Gamification rules" (`/admin/badges`, admin), "🗳 Review panel — Meetings & decisions" (`/admin/panel`), "🔀 Merge duplicates — Find & merge ideas" (`/admin/duplicates`), "🛡️ Moderation — Flagged content" (`/admin/moderation`), "⚙️ Settings — Board configuration" (`/admin/settings`, admin), "ⓘ Submit-form help — Field tooltips" (`/admin/form-help`, admin). Only tiles the role may use are shown. Calls: `GET /api/stats`, `GET /api/reports?range=0`.
Sketch: "Admin & analytics" / "Classify, moderate & measure" + role badge, a promo card "📊 Reports & analytics" with "Open Reports →" and an "Admin tools" button list (includes a second "⚙ Points config" button → `/admin/settings`) with note "most admin tools arrive in a later phase".

### 2.15 `/admin/users` — AdminUsersScreen (`screens/AdminUsersScreen.jsx`, 251 lines)

Gate: Site admin (all `/users` mutations are Site admin on the server; `GET /users` is Director+). Sketch-style layout under warm tokens (no warm fork). Header "Users & access" / "Assign roles and manager departments" + role badge "Site admin only".
- "Add a user" panel: "Full name…", "name@kcls.org", role select (labels via `roleLabel`: Employee, Manager, Director, Site admin), "+ Add user" / "Creating…" (disabled until name+email) → `POST /api/users {name,email,role}`; success banner "✓ Created {name} ({email})", "Temporary password: `{tempPassword}`", "Share this with the user now — it won't be shown again. They can change it after signing in.", "Dismiss". Errors: first of `fieldErrors.email|name` or message, "Could not create user".
- Search input "🔍 Search by name or email…" → `GET /api/users?q=` (no debounce; each keystroke refetches); note "promote a user to Manager, then assign their department(s) so they see that review queue".
- Table "User | Role | Manager departments". User cell: name, email, "✎ Edit" (inline name + email inputs, "Save"/"Saving…", "Cancel"; `PATCH /api/users/:id`, only changed fields), "🔑 Reset password" (expands: "Generate a temporary password to share, or type a specific one.", "Generate temp", password input "or type a new password", "Set password"; client error "Password must be at least 8 characters"; results "Temporary password: …" + "Share this with {name} now — it won't be shown again." or "✓ Password updated for {name}.", "Done"; `POST /api/users/:id/password`). Role cell: `<select>`; disabled for yourself; change fires `PATCH /api/users/:id/role {role}` immediately (no confirmation). Departments cell: only for role SUPERVISOR ("Manager"): pills with × (`DELETE /api/users/:id/supervisor-departments/:deptId`), "+ dept…" select + "Add" (`POST …/supervisor-departments {departmentId}`); others "— (managers only)". Empty "No users found."

### 2.16 `/admin/categories` — CategoriesAdminScreen (`screens/CategoriesAdminScreen.jsx`, 134 lines)

Gate: Site admin (server: taxonomy admin routes). Header "Categories & stock photos" / "Manage categories and their default cover images" + "Site admin only". "Add a category": input "New category name…" (Enter adds), "+ Add category"/"Adding…", note "a category’s stock photo becomes the cover for ideas in it, unless the idea has its own cover". "All categories ({n})" rows: 88×60 thumb or "no photo" placeholder, name + "{n} idea(s)", "Rename" (inline input + "Save"/"Cancel"; `PATCH /api/categories/:id`), "🔍 Search stock photos" (`ImagePicker` → `POST /api/categories/:id/image/from-url`), "Upload photo" (`POST /api/categories/:id/image`), "Remove photo" (`DELETE …/image`), red "Delete" (confirm `Delete category “{name}”? Ideas in it will become uncategorized.` → `DELETE /api/categories/:id`). Create: `POST /api/categories {name}`. Empty "No categories yet — add one above."

### 2.17 `/admin/departments` — DepartmentsAdminScreen (`screens/DepartmentsAdminScreen.jsx`, 160 lines)

Gate: Site admin (server `adminOnly`, `server/src/routes/departments.routes.js:9`). "Departments" / "Manager review & triage routing" + "Site admin only"; note "Departments route ideas to managers for review — separate from **categories**, which are idea topics. Ideas can be co-reviewed by several departments." "Add a department": "Department name…", "Description (optional)", "+ Add department" → `POST /api/departments`. "All departments ({n})" cards: name, "archived" pill, "{n} idea(s)", description; "Edit" (name + description "What does this department handle?", `PATCH /api/departments/:id`); "Lead:" select ("— none —" + SUPERVISOR/MANAGER/SITE_ADMIN users as "{name} ({role label})") → `PATCH {leadUserId}`; "Archive"/"Unarchive" (`PATCH {active}`); "Delete" enabled only for archived, empty, manager-less departments (confirm `Permanently delete “{name}”? This only works for an archived, empty department.`, failure → `window.alert`); "Managers" roster: pills with × (`DELETE /api/departments/:id/supervisors/:userId`), "+ add manager…" + "Add" (`POST …/supervisors {userId}`), hint "staff must have the Manager role to appear here (set roles in Users & access)". Empty "No departments yet — add one above."

### 2.18 `/admin/badges` — BadgesAdminScreen (`screens/BadgesAdminScreen.jsx`, 220 lines)

Gate: Site admin (`server/src/routes/badges.routes.js` `adminOnly`). "Badges & levels" / "Manage gamification — what earns each badge, and the points ladder" + "Site admin only". "Add a badge": emoji input (52px, maxLength 8, placeholder "🏅", title "Emoji icon"), "Badge name", "Description", "Metric…" select (from `GET /api/badges/metrics`), numeric "Goal" (min 1) → "+ Add badge" (disabled until name+metric+goal) → `POST /api/badges`; note "badges are earned when the chosen metric reaches the goal — “top N” badges use rank (lower is better) and show no progress bar". "Badges ({n})": row = icon, label (+ "(disabled)"), description, "🎯 {criteria}" where criteria text per metric: IDEAS "Submit {n} idea(s)", LAUNCHED "Have {n} idea(s) reach Launched", COMMENTS "Post {n} comment(s)", VOTES_CAST "Cast {n} vote(s)", VOLUNTEERS "Volunteer on {n} idea(s)", STREAK_DAYS "Be active {n} day(s) in a row", POINTS "Earn {n} point(s)", RANK_TOP "Reach the top {n} on the leaderboard"; buttons "Disable"/"Enable" (`PATCH {enabled}`), "Edit" (inline same fields; `PATCH /api/badges/:id`), red "Delete" (confirm `Delete the “{label}” badge?` → `DELETE`). "Add a level": "Level name", "Min points" → "+ Add level" (`POST /api/levels`); note "a user’s level is the highest one whose minimum points they’ve reached"; "Levels ({n})" rows "🏅 {name}" "{min}+ pts", "Edit"/"Delete" (confirm `Delete the “{name}” level?`; failures use `window.alert`).

### 2.19 `/admin/settings` — AdminSettingsScreen (`screens/AdminSettingsScreen.jsx`, 185 lines)

Gate: Site admin for writes (`PATCH /api/settings`); `GET /api/settings` is any signed-in user (read by Leaderboard and Idea detail). Header "Settings" / "Workflow configuration" + "Site admin only". Single 560px panel; one "Save settings" button for everything:
- "Feasibility review period" number 1–365 + "days" (hint "the due-date window set when an idea is assigned for feasibility review (applies to new assignments)").
- "“Due soon” warning window" number 0–60 + "days before due" (hint "feasibility-review ideas within this many days of their due date get an amber “due soon” flag on the manager review screens (0 disables)").
- "Default panel meeting date": selects "1st|2nd|3rd|4th|last" and "Sunday…Saturday" + "of each month"; live hint "new panel meetings pre-fill to the next **{rule}** → {YYYY-MM-DD}".
- "🔥 Heat scoring" (hint: "“Heat” blends recency of the idea, votes, and comments, plus a boost when an idea leaves Panel Review. Each signal halves every half-life; weights scale each signal's contribution."): "Half-life (hours)" (min 1), "Newness weight", "Per-vote weight", "Per-comment weight", "Panel-exit weight", "Views weight"; hint "168 hours = 7 days. Changes re-rank the feed immediately."
- "🏆 Points & scoring" (hint "Leaderboard points reward each action. Set a value to **0** to stop rewarding that action. Points are locked when earned, so changes apply to **future** actions only."): "Per idea posted", "Per comment posted", "Per vote cast", "Per idea launched", "Per volunteer joining a team".
- Client validation messages: "Feasibility period must be 1–365 days", "Due-soon window must be 0–60 days", "Heat half-life must be at least 1 hour", "Heat weights must be whole numbers ≥ 0", "Point values must be whole numbers ≥ 0". Success "saved ✓"; note "changes apply going forward — existing feasibility due dates and scheduled meetings are unchanged".

### 2.20 `/admin/form-help` — FormHelpAdminScreen (`screens/FormHelpAdminScreen.jsx`, 72 lines)

Gate: Site admin (writes `PUT /api/form-help/:key {text}`; `GET` any signed-in). "Submit-form help text" / "Edit the ⓘ tooltips shown next to each field on the Submit an Idea form" + "← Admin". Note "Hover the ⓘ next to a field label to preview its tooltip. Empty text hides the icon." One row per field (`lib/formFields.js`: title "Title", category "Category", summary "Summary", areaOfImpact "Area of Impact", details "Details", problemOpportunity "Problem / Opportunity", beneficiary "Who benefits", alignedGoals "Aligned strategic goals", challenges "Challenges", tags "Tags"): label + live `InfoTip` preview + key code, textarea (placeholder "Tooltip text (leave empty to remove the ⓘ icon for this field)"), "Save"/"Saving…"/"Saved ✓" (disabled until dirty). Note: `initialText` is captured on first render (`useState(initialText)`), so a refetch after another admin's change won't update an open row.

### 2.21 `/admin/duplicates` — MergeDuplicatesScreen (`screens/MergeDuplicatesScreen.jsx`, 247 lines)

Gate: Director + Site admin (`GET /api/ideas/duplicates`, `POST /api/ideas/merge` are `MANAGER_OR_ADMIN`). "Find & merge duplicates" / "Consolidate duplicate ideas into one, keeping all votes & comments" + "← Admin". Flash banner after merge: `Merged “{title}” — moved {n} votes, {n} comments, {n} followers.` with ×. "Suggested duplicates" (note "ideas with similar titles — review each pair before merging"; "Scanning for duplicates…"; empty "No likely duplicates found. You can still merge any two ideas manually below."): each pair = "{score}% title match", "Review & merge →", two `IdeaMini` cards (author, status, "▲ n · 💬 n · date") with hover preview (320px: title, status, author·date, excerpt, stats, ≤3 categories). "Merge manually": note "search by title, pick two ideas — the first becomes the survivor (you can swap in the next step)", picked pills "✓ {title} ×", search "🔍 Search ideas by title…" (debounced 300ms; `GET /api/ideas?q=&sort=new` — also fires with an empty `q`), results list with hover previews (max two selectable; "No ideas match “{q}”."), "Review & merge →". **MergeModal**: "Merge duplicate ideas", note `“{loser title}” will be merged into the survivor. Its votes, comments, followers & attachments move over, and its page will redirect to the survivor. This isn’t easily undone.`, "✓ Survivor (kept)" vs "Merged away" cards, "⇄ Swap", "Cancel", "Merge ideas"/"Merging…" → `POST /api/ideas/merge {winnerId, loserId}`; error `e.message` or "Merge failed". Overlay: fixed, `rgba(20,20,25,.5)`, click-outside closes, no ARIA.

### 2.22 `/admin/moderation` — ModerationScreen (`screens/ModerationScreen.jsx`, 241 lines)

Gate: Director + Site admin (server `MANAGER_OR_ADMIN`; `/moderation/delete` Site admin only). "Moderation queue" / "Review, archive, or remove inappropriate content" + "← Admin". `GET /api/moderation/queue` → {flagged, archived, recentLog}. Panels:
1. "⚑ Flagged — awaiting review ({n})" (empty "Nothing flagged. Flag content from an idea or from the recent-comments list below."): `ContentRow` per item (type icon 💡/💬/📎, snippet, pills: target type, `Author`, reason label (`MOD_REASONS`), "🤖 Auto" when note starts "Auto-screened:", tone pill, per-category Azure severity pills "{cat} {v}/6" coloured amber/orange/red, "open idea →", "note: …"). Actions: "Archive" (opens `ModerationDialog` with ['ARCHIVE','DELETE']) and "Dismiss" (`POST /moderation/dismiss`).
2. "🗄 Archived ({n})" (empty "No archived content."): "Restore" (`POST /moderation/restore`), Site admin "Delete" (dialog with ['DELETE']).
3. "💬 Recent comments": "🤖 Scan existing comments" ("⏳ Scanning…"; title "Run auto-moderation (Azure Content Safety) over existing visible comments") → `POST /api/moderation/rescan`; result message built from `moderation`/`tone` (e.g. "Harm scan: {n} checked, {n} flagged, {n} archived. {n} left." / "Harm scan off (set AUTOMOD_ENABLED)." / "Tone: {n} tagged (🙂 {n} · 😐 {n} · 😠 {n} · 😕 {n}). {n} unscored. {n} left." / "Scan failed — check the server logs."); note "scan recent comments — flag or archive anything inappropriate"; tone filter chips "All", "🙂 Positive", "😐 Neutral", "😠 Negative", "😕 Mixed" (`GET /api/moderation/comments?tone=`, default `all`; empty "No comments yet." / "No {tone} comments."); row action "Moderate…" (dialog with FLAG/ARCHIVE/DELETE).
4. "🧾 Recent moderation actions": "{Flagged|Archived|Restored|Deleted|Dismissed}" pill, "**{Target}** “{snippet}” · {reason}", " — {actor} · author notified", relative time. Empty "No actions yet."
Tone pill: "{emoji} {label} {pct}" with tooltip "Tone: … (Azure AI Language)". Colors are hard-coded hex (`#dc2626`, `#ea580c`, `#ca8a04`, `#16a34a`).

### 2.23 `/admin/reports` — ReportsScreen (`screens/ReportsScreen.jsx`, 446 lines)

Gate: REVIEW_ROLES (`GET /api/reports*` = Supervisor+; `GET /api/reports/export/ideas` = Director+ — server `routes/reports.routes.js`). Header "Reports & analytics" / "Idea pipeline & engagement metrics". Range controls: select "Last 90 days" (default) | "Last 30 days" | "Last 12 months" | "All time" | "Custom range" (appears when dates are edited) + two date inputs (titles "Start date"/"End date", prefilled with the preset window; editing flips to custom). `GET /api/reports?range=` or `?from=&to=`; loading "Crunching numbers…".
Dashboard: stat chips (Ideas, "New / submitted", "In progress", "Launched", "Closed"); "⤓ Export" menu — "📊 All charts — Excel", "📊 All charts — JSON", and (Director+) "📄 Ideas + comments — Excel" / "— JSON" (`GET /api/reports/export/ideas`; failure `window.alert("Export failed — please try again.")`); "✎ Customize layout" ↔ "✓ Done" + "↺ Reset" (edit mode: hint "Drag the ⠿ handle to reorder · use 👁 to show/hide · changes save automatically"; HTML5 drag-and-drop; persisted per user via `PATCH /api/users/me {reportsLayout: {order,hidden}}`, reset sends `null`). Panels in default order (2-col `.grid2`): "Submissions over time" (area chart; subtitle "by week"/"by month"), "Ideas by status" (horizontal bar, palette), "Ideas by category", "Ideas by strategic goal" (colour `#7a5ac0`), "💬 Comment tone" (only if data; stat chips; subtitle "{n} comment(s) · Azure AI Language sentiment"), "Pipeline health" (chips "avg days to decision", "avg days to launch", "feasibility overdue", "due soon" + bar "Avg days in current stage"), "Top contributors", "Top ideas by votes", "Top ideas by comments", "🔥 Hottest ideas", "🙌 Ideas by number of helpers" (subtitle "people who volunteered to help build it"). Each panel has a per-chart "⤓ CSV"/"⤓ JSON" export. Bars are clickable and open **DrillDialog** (`GET /api/reports/ideas?range|from|to&dimension=status|category|goal&value=`): title "{bar label} — {n} idea(s)", list of ideas (title, "{author} · ▲ n · 💬 n", `Status`) → `/ideas/:id`, "✕" close. Empty chart text "No data in this range." Charts use recharts with hard-coded `ACCENT = #0a6cb0` and `PALETTE = ['#0a6cb0','#3f9d5a','#c98a2a','#7a5ac0','#b5482f','#5aa9d6','#8a877e']` (sketch blue; not themed to the warm violet).

### 2.24 `/admin/panel` — AdminPanelScreen (`screens/AdminPanelScreen.jsx:205-224`)

Gate in router: REVIEW_ROLES; the server also allows Supervisor+ for the whole `/api/panel` router including mutations (`server/src/routes/panel.routes.js:10`), while the page badge says "Managers, directors & admins". Header "Review panel" / "Criteria Review Panel — members, meetings & agenda". Left column: `MembersCard` (panel name, "Chair: **{name}**", "Members" pills with ×, "no members yet", "+ add member…" select of Manager/Director/Site admin users as "{name} ({role})" + "Add" (`POST /api/panel/members {userId}`, `DELETE /api/panel/members/:userId`); the user list comes from Director+-only `GET /users`, so a Manager sees an empty add-list) and `MeetingsCard` ("Meetings", note "the panel meets monthly ({rule}) · drag an agenda idea onto a meeting to slate it", date input pre-filled with the next default date, "Notes (optional)", "+ Schedule" / "Scheduling…" (error "Pick a date"), meeting rows). `MeetingRow`: "{date} ↗" (→ `/admin/panel/meeting/:id`), "{n} slated · {n} decision(s) · {notes}", "edit" (inline date, notes, "Save"/"Saving…", "Cancel"), "delete" (confirm "Delete this meeting? Any ideas slated to it return to the unscheduled agenda."), drag-drop target; slated idea pills (drag to another meeting, click → `/review/:id`, × "Unschedule"). Empty "No meetings scheduled." Rail: `AgendaCard` "Agenda — unscheduled ({n})", note "ideas in Panel Review not yet slated · drag one onto a meeting to schedule it (drop here to unschedule)", draggable idea cards ("by {submitter} · 👤 {manager}"), empty "All agenda ideas are scheduled." / "Nothing awaiting the panel right now." Calls: `GET /api/panel`, `/panel/meetings`, `/panel/agenda`, `POST/PATCH/DELETE /api/panel/meetings`, `POST /api/panel/agenda/:ideaId/meeting {meetingId|null}`. Drag-and-drop is mouse-only (no keyboard alternative).

### 2.25 `/admin/panel/meeting/:meetingId` and `/…/:ideaId` — PanelMeetingScreen (`AdminPanelScreen.jsx:255-303`)

Gate: REVIEW_ROLES. "Panel meeting" / "{date}{ · notes}", "← Review panel". Left: "Agenda ({n})" with `AgendaSummaryCard` (title, `Status`, "by {submitter}", dept pills, "▲ score", "👤 manager", pill "✓ Feasibility ready" / "⚠ No summary yet", pill "🗳 {outcome}"); empty "No ideas slated to this meeting yet — drag ideas onto it from the Review panel." Selecting an idea puts its id in the URL and renders `ReviewDetail` + `NotesPanel` (§2.7) on the right (`review-wide`). `GET /api/panel/meetings/:id`.

### 2.26 `/leaderboard` — LeaderboardScreen (`screens/LeaderboardScreen.jsx`, 162 lines)

Gate: any signed-in user. Warm only: "Community leaders" / "Points for ideas, comments, and votes that move things forward."; range segmented control "This quarter" (90, default) | "This year" (365) | "All time" (0) → `GET /api/stats/leaderboard?range=`. Podium of top 3 (order 2nd, 1st, 3rd; 1st = gradient card with "👑", others "🥈"/"🥉"; initials circle, name, workLocation, "{points} pts"). Ranked table (grid `56px 1fr 120px 90px 90px`): "Rank", "Member", "Ideas", "Votes cast", "Points"; the viewer's row highlighted (`--surface-2`, 3px accent left border, avatar "YOU", "You ({name})"); if the viewer isn't in the list, an extra row is appended; copy "Only the podium so far — more members will appear here as they contribute."; empty "No ranked activity in this range yet — submit and vote on ideas to climb."; unranked hint "You’re not on the board yet — submit an idea or get votes to earn points." Below: "How points are scored" card ("Points add up from everyday contributions. The board can be viewed by quarter, year, or all time.") listing live per-action values from `GET /api/settings` ("💡 Submit an idea", "🚀 An idea you authored reaches Launched", "🙌 Volunteer to help build an idea", "💬 Post a comment", "👍 Cast a vote"; zero-point actions omitted) and the footnote "Points are locked in at the value earned — changing these amounts only affects future activity. If content is hidden or removed by a moderator, its points are reversed." Sketch placeholder: "Leaderboard" / "Community points & top contributors" / "Points & leaderboard arrive in a later phase."

---

## 3. Shared components

### 3.1 Feed card (`FeedCard` in `screens/HomeScreen.jsx:287-290`; also used by Challenge detail, Private ideas, sketch My-ideas)

Warm `WarmFeedCard` (`:246-285`): `<article class="rough2 shadow">` (white, 1px line border, radius 20 in warm, overflow hidden), flex row, whole card clickable → `/ideas/:id`.
1. **Vote column** (`WarmVote`, `:197-216`): 64px wide, `var(--surface-2)` background, right border `var(--faint)`; ▲ tile (34×34, radius 11, resting `var(--surface-2)` bg with `#a79ed4` glyph; active up = accent bg white glyph; active down = `var(--s-stop)`), score (16px/800), ▼ tile. Tooltips "Upvote"/"Downvote"; click again = clear; busy guard; keyboard via `buttonKeys` (Enter/Space on a `role=button` span).
2. **Body** (padding `16px 18px`): meta row — first category chip (accent-soft / accent, 11px/700), "🔒 Private" chip (accent bg) when `isPrivate`, author name (11.5px), `AuthorBadges` (emoji icons with `title`=label), " · {shortAgo}" (m/h/d/w, then "Mon D"); title (17px/800, tight tracking); excerpt (2-line clamp, 13px, `var(--ink2)`; fallback "No description provided."); chip row (gap 14, wrap): "💬 {n} comments" (paper bg pill), department chip "🏢 {first}" with " +{n-1}", manager chip "👤 {name}" (`assignedManager`), **`WarmStatus`** (progress stepper + label), and the **follow pill** pushed right (`margin-left:auto`): "☆ Follow" / "★ Following" (title "Follow this idea" / "Following — click to unfollow").
3. **Thumbnail**: 118×96 `coverUrl`, radius 14, only if a cover exists.

`WarmStatus` (`:153-194`): stage progress "stepper" = 6 connected dots (6px; current 9px; 7×2 connectors), filled with the status colour up to the current stage, rest `var(--line)`; then the label (11.5px/700, same colour); `title="{label} · step {n} of 6"`. Stage order `WF_ORDER` = submitted, feasibility, panel, scoping, implementation, launched; `STAGE_IDX` maps revisions → panel's index (2). Closed statuses render only a dot + "Closed". Card labels/colours (`WARM_STATUS`): submitted "Submitted" `--s-new`; feasibility "In Review" `--s-prog`; panel "Panel Review" `--s-planned`; revisions "Revisions" `--s-review`; scoping "Scoping" `--s-review`; implementation "Implementation" `--s-prog`; launched "Launched" `--s-done`; closed_* "Closed" `--s-stop`.

Not on the warm card (sketch only, `SketchFeedCard` `:93-140`): corner ribbon "IDEA", top-right follow star (`★`/`☆`, title "Follow this idea"/"Following — click to unfollow"), 🔒 Private badge over the cover, `MetaRow` "👁 {viewCount}  💬 {commentCount}  🔥 {round(heat)}" (the **heat badge** and views exist only here), `Status` pill with dot, up to 2 category pills + "+{n}" or "Uncategorized", "🏢" and "👤" cat pills, and `MM/DD/YYYY`. A warm rebuild that wants the heat badge must add it; `heat` is in the DTO and in the warm detail page ("Heat score").

### 3.2 Idea form (`components/IdeaForm.jsx`, 464 lines)

Container: `.rough2.shadow`, padding 22 (`:229`). Field label style: 13px/700 above control; required fields have no asterisk — they are listed in a banner on failure. Order and details:

1. **Missing-field banner** (`role="alert"`, red-soft bg, 2px red border): "⚠ Please complete the required field{s}: Title, Category, Summary, Area of Impact." (only the missing ones, `:230-234`). On a failed submit the first `.err-field` is scrolled into view and focused (`:196-199`).
2. **"🔒 Private idea — visible only to managers & directors"** checkbox card (only when `allowPrivate`; i.e. Submit by Manager/Director/Site admin): hint "Other staff won’t see this until you publish it — you can make it public later from the idea page." (`:235-245`). Not available on Edit.
3. **Title** — required; `<input>`; placeholder "A short, clear title — e.g. “Short ‘Ask IT’ microlearning videos for staff”"; warm shows a live counter "{n}/80" (turns red above 80 but nothing enforces it; server max is 180). Local error "Title is required"; server min 3. `InfoTip` `help.title`. Typing calls `onTitleChange` (drives similar-ideas).
4. **Category** — required; single choice. Warm: pill buttons (selected = accent bg white text; others white with `var(--line)` border). Sketch: `<select>` "Choose a category…". Error "Choose a category". `help.category`.
5. **Summary** — required `<input>`; placeholder "One sentence: the key point of your idea"; error "Add a one-sentence summary". `help.summary`.
6. **Area of Impact** — required; two cascading selects: first "Where should this start?…" / "System-wide (all regions)" / "{region} region"; second (only for a region) "All of {region} region" + locations (`GET /api/locations` → `[{region, locations:[{id,name}]}]`); hint "Pick a region, then optionally narrow to one library or department."; error "Choose an area of impact". Payload: `{impactScope:'SYSTEMWIDE'}` | `{impactScope:'LOCATION', impactLocationId}` | `{impactScope:'REGION', impactRegion}`. `help.areaOfImpact`.
7. **Details** "(optional)" textarea; placeholder "Describe the idea in more detail — what you’re proposing and how it would work."; hint "Tip: paste a screenshot here to attach it to the idea." (when attachments enabled); pasting an image attaches it and shows "📎 Attached {n} pasted image(s)". `help.details`.
8. **Problem / Opportunity** "(optional)" textarea (min-height 60); placeholder "What prompted this — the problem it solves or the opportunity it opens." `help.problemOpportunity`.
9. **Who benefits** "(optional)" input; placeholder "e.g. adults learning computer skills; staff working the service desk". `help.beneficiary`.
10. **Aligned strategic goals** "(optional — pick any that apply)": toggle buttons (`btn sm`, "✓ " prefix when on) for "Organizational Excellence", "Strategic Communication", "Responsive, Inspirational Service", "Communities of Inclusion and Belonging" (enum keys `ORGANIZATIONAL_EXCELLENCE`, `STRATEGIC_COMMUNICATION`, `RESPONSIVE_SERVICE`, `INCLUSION_BELONGING`). `help.alignedGoals`.
11. **Challenges** "(optional — group this idea under a campaign)" — only if any open challenges; toggle pills (`Pill cat` when selected, `Pill tag` otherwise). `help.challenges`.
12. **Tags** "(optional)" input; placeholder "patron-experience automation capital"; hint "space- or comma-separated; the leading # is optional" (split on `/[,\s]+/`). `help.tags`.
13. **Cover image** "(optional, shows on the card)" (only if `enableAttachments`): dashed drop zone (focusable, `title="Drop an image here, click and paste (Ctrl+V), or choose a file"`) supporting drag-drop, paste, "🔍 Search stock photos" (opens `ImagePicker`, §3.7) and "⬆ Upload photo"; preview ≤88×160 with a round "×" ("Remove cover image"); empty text "Drag & drop an image, or click here and paste (Ctrl+V)…"; status hints "selected: {name}", "selected a stock photo", "using an existing attachment as the cover", "cover will be removed when you save". Preview precedence: stock → new file → promoted existing attachment → saved cover (unless cleared).
14. **Attachments** "(optional — images, PDF, docs ≤10MB; drag, paste, or choose)": dashed zone "Drag & drop files here, or" + "Choose files" (multiple); chips: existing attachments (image thumb or 📎, filename, "☆ cover" to promote an image (title "Make this the cover"), × "Remove when saved") and new `FileChip`s (× "Remove"); hint "{n} attachment(s) will be removed when you save". The 10MB limit is stated but only enforced server-side (`server/src/middleware/upload.js`).
15. Form-level error (red text), then buttons right-aligned: "Cancel" (ghost, if `onCancel`) and primary `submitLabel` ("Submit idea" / "Save changes"); label becomes "Saving…" when `pending`, but the button is not disabled (double-submit possible, `:458`).

Similar-ideas panel (sketch rail `SimilarRail`, `IdeaScreen.jsx:1130-1162`; warm `WarmDupAlert`, `:1177-1202`; hover card `SimilarHoverPreview`, `:1098-1128`): `GET /api/ideas/similar?title=` debounced 700ms, only when the trimmed title ≥3 chars (`hooks/useIdeas.js:278-291`; keeps prior results while refetching). Warm: appears above the form only if results exist: "✨ {n} similar idea(s) already exist — hover to preview before posting" + "opening one uses a new tab, so your draft here stays put"; each row = thumbnail/placeholder, title, "▲ {score} · 💬 {commentCount}", "View ↗" (new tab). Hover/focus shows a 300px preview card (title, status chip, "{author} · {date}", excerpt, "▲ · 💬 · 👁", ≤3 categories). Sketch rail copy: "Similar ideas" + note "start typing a title — we’ll check for duplicates"; found: "⚠ Similar ideas found" + "hover to preview — opens in a new tab so your draft stays put"; none: "No similar ideas — looks original!"; links "Open in new tab ↗".

Pasting: `imageFilesFromClipboard` (renames anonymous "image.png" to `pasted-{ts}-{n}.{ext}`), drag-drop via `filesFromDrop` (`IdeaForm.jsx:17-48`), previews through `URL.createObjectURL` with revoke on cleanup.

### 3.3 `ImagePicker` (stock photo modal, `components/ImagePicker.jsx`)

Fixed overlay `rgba(20,20,25,.5)`, z-index 200; card max-width 720, max-height 85vh. Header "Search stock photos" + ghost "Close"; note "free-to-use stock photos from Pexels & Pixabay — the one you pick is saved to this item"; search input (autofocus, placeholder "🔍 Search e.g. “library”, “teamwork”, “artificial intelligence”…") + "Search" (disabled <2 chars). Pre-searches the idea/challenge/category/post title on open; afterwards only on submit. States: "Type at least 2 characters, then press Search.", "Searching…", error text, "No images found — try different words." Results: auto-fill grid of 140px buttons (thumb 110px, license label; title attribute "{title} — {creator} [{license}]"); click → `onPick({url,thumbnail,title,creator,license})`. Backdrop only closes if the mousedown also started on the backdrop (protects text-selection drags). `GET /api/images/search?q=` (provider keys server side; any signed-in user). Callers then fetch the chosen URL server-side (`…/attachments/from-url`, `…/image/from-url`).

### 3.4 Comment thread (warm: `IdeaScreen.jsx:730-846`)

Card "Discussion · {count}" → `WarmComposer` (avatar, textarea placeholder "Add a comment…", paste/drag-drop image or file attaching, `CommentAttachDraft` dashed row "📎 Drag, paste, or" + "Choose files" (file chips with × ), "Cancel" (replies only), "Post"/"Posting…"). Post = `POST /api/ideas/:id/comments {body, parentId?}` (body trimmed, max 4000) then one `POST /api/comments/:id/attachments` per file via `Promise.allSettled`; the comment persists even if uploads fail and the composer shows "{n} file(s) couldn't be attached." (`hooks/useIdeas.js:152-177`). Invalidates comments, idea and `['me']`. Threading: roots = comments without `parentId`; replies one level deep (server flattens deeper replies). Each comment: avatar (initials), name, `AuthorBadges`, " · {shortAgo}", body (pre-wrap, 0.6 opacity + `[hidden — {reason}]` when moderated), attachments (92px image thumbnails opening a new tab; files as chips "📎 {name} {size}"), then an action row: "▲ {upvotes}" toggle (accent when `myUpvote`; `PUT/DELETE /api/comments/:id/upvote`; no downvote), "Reply" (toggles an inline compact composer "Write a reply…"), and for Director+ "⚑ Moderate" / "Restore". Empty: "No comments yet — start the discussion." Loading: "Loading…". No edit/delete UI for comments exists in the client (server has `PATCH`/`DELETE /comments/:id`).
Sketch comments (`CommentsBlock`/`CommentItem`, `:115-186`) additionally show a "you" pill and the moderation pills "Hidden — {reason}" / "⚑ Flagged", but have no replies/upvotes.

### 3.5 Notification bell (`components/NotificationBell.jsx`)

Button with 🔔, `title="Notifications"`, `aria-label="Notifications (n unread)"`; red badge `{n>9 ? '9+' : n}` (16px, `--s-stop`). Polls `GET /api/notifications` every 30s → `{items, unread}`. Dropdown (340px, max 90vw, `top: calc(100% + 8px)`, right-aligned, backdrop closes): header "Notifications" + "Mark all read" (`POST /api/notifications/read-all`; a `role=button tabIndex=0` span without key handler); list (max-height 380, scroll); empty text "No notifications yet. Follow an idea (☆) to get updates on its progress and discussion." Row: unread dot + accent-soft background, text, optional quoted comment snippet, relative time. Click → closes, `POST /api/notifications/:id/read` if unread, navigate `/ideas/:id`. Text by `type` (`:18-30`): `IDEA_STATUS` "{who} moved “{title}” to {toLabel|'a new stage'}"; `IDEA_COMMENT` "{who} commented on “{title}”" (+ snippet); `VOLUNTEER_JOINED` "{who} volunteered to help build “{title}”"; `CONTENT_MODERATED` "A moderator {removed|hidden} your {idea|comment|attachment} — {reason label}"; fallback "Update on {title}" (`who` defaults "Someone", title "an idea"). Timestamps: "just now", "{n}m ago", "{n}h ago", "{n}d ago", then "Mon D". The dropdown frame uses sketch styling even in warm (2px ink border, asymmetric radius, hard shadow) — it should be restyled.

### 3.6 `ModerationDialog` (`components/ModerationDialog.jsx`)

Overlay modal (max 520). Title "Moderate {idea|comment|attachment}"; quoted snippet note; "Reason" select (`MOD_REASONS`: "Not appropriate", "Unrelated / Not applicable", "Satirical / joke", "Targeting an individual", "Foul language", "Confidential / private info", "Spam / advertising", "Duplicate", "Other"; default NOT_APPROPRIATE or the item's existing reason); "Note (required)" when Other else "Note (optional)" (placeholder "Context for the log / the author"); checkbox "Notify the author (on archive/delete)" (default on). Buttons: "Cancel"; "⚑ Flag" (`POST /moderation/flag`); "Archive" / "Archiving…" (`POST /moderation/archive`, primary); "Delete" (Site admin only, red; `window.confirm("Permanently delete this content? This cannot be undone.")` → `POST /moderation/delete`). Body `{targetType, targetId, reason, note?, notifyAuthor}`. Errors: "Please add a note for “Other”." client-side; server message or "Action failed". Callers: idea detail (actions FLAG/ARCHIVE/DELETE), moderation queue (varies). Restore/Dismiss are one-click `POST /moderation/restore|dismiss` outside the dialog.

### 3.7 `InfoTip` (`components/InfoTip.jsx`)

15px circular "i" button, `aria-label="More information"`; opens a 260px dark popover (`var(--ink-panel)`, `#f1efe7` text, 12px, `role="tooltip"`) on hover, focus or click; renders nothing when no text. Text comes from `GET /api/form-help` keyed by field key.

### 3.8 Gamification (`components/Gamification.jsx`)

- `WarmLevel`: card "🏅 {level.name}" + "{points} pts", 8px progress bar (accent on `--faint`), caption "{n} pts to **{next.name}**" or "Max level reached 🎉". Data: `GET /api/stats/gamification` → `{level, next:{name,pointsToNext,progress}, points, badges[]}`.
- `BadgeGrid`/`WarmBadges`: card "Badges · {earned}/{total}", 66px-wide tiles: 46px rounded-square emoji (earned = accent-soft; unearned = paper, 0.4 opacity), label (10px), unearned progress "{value}/{goal}"; tooltip `description — value/goal`.
- `AuthorBadges` (`primitives.jsx:48-57`): inline emoji icons with `title`/`aria-label` = badge label, fed by `author.badges` on feed/detail/comments.
- Points history and "impact" card live on My ideas (§2.9); leaderboard (§2.26).

### 3.9 Primitives and tokens (`components/primitives.jsx`)

`Btn` (props `pri`, `sm`, `ghost`, `disabled`, `title`), `Pill` (`cat`/`tag` variants), `Av`, `Author`, `AuthorBadges`, `Img` (cross-hatch placeholder), `Ribbon` (hidden in warm), `Note` (annotation chip, dev "notes" — still rendered in production, styled as an accent-soft dashed note; see §4), `Lock` ("🔒"-prefixed amber badge), `Status`, `STATUS` map, `Vote` (static display), `Field` (unused placeholder), `MetaRow`, `STAGES`/`Stepper` (used on Track page), `Bar`, `Lines`.

Status keys and labels (`primitives.jsx:76-87`, server `lib/serializers.js`): `submitted` "Submitted"; `feasibility` "Feasibility Review"; `panel` "Panel Review"; `revisions` "Revisions Requested"; `scoping` "Scoping & Planning"; `implementation` "Implementation"; `launched` "Launched"; `closed_criteria` "Closed — Did Not Meet Criteria"; `closed_infeasible` "Closed — Not Feasible"; `closed_referred` "Closed — Referred Out". The stepper shows the 6-step main path and treats revisions/closed as off-ramps.

---

## 4. Visual design

All tokens are CSS custom properties in `styles/sketch.css`. `:root` holds sketch values (`:8-50`); `:root[data-theme="warm"]` overrides them (`:53-89`); `:root[data-theme="warm"][data-mode="dark"]` overrides again (`:92-122`). Dark mode exists only for warm; sketch has none. `main.jsx` applies `data-theme`/`data-mode` before first paint from localStorage (`kcls-theme`, `kcls-mode`).

### 4.1 Fonts
Warm: `Plus Jakarta Sans` (400/500/600/700/800) for both body and headings, fallback `system-ui,-apple-system,sans-serif` (`:54-55`), loaded via Google Fonts `@import` (`:6`). Headings in warm are 800 weight with negative tracking (e.g. page title 26px/800/-0.5px; `.panel-h` 16px/800; `.psub` 14px). Sketch used Caveat + Kalam (drop). The login screen hard-codes `'Plus Jakarta Sans'` inline (`AuthScreen.jsx:95`). Base body size is not set globally (~14px used throughout; many inline sizes 11–13.5px).

### 4.2 Warm palette (light) → shadcn mapping hints

| Token | Light | Dark | Use | Suggested shadcn var |
|---|---|---|---|---|
| `--paper` | `#f4f2fb` | `#141019` | page background, input/muted fills | `--background` |
| `--card` | `#ffffff` | `#1e1a29` | cards, top bar, dropdowns | `--card`, `--popover` |
| `--ink` | `#211d2e` | `#ece9f5` | primary text; active chip bg | `--foreground` |
| `--ink2` | `#6b6778` | `#a49eb8` | secondary text | `--muted-foreground` |
| `--ink-panel` | `#211d2e` | `#2a2438` | dark rails (Active challenge, Tips), InfoTip, menus (sketch) | custom `--panel` |
| `--faint` | `#f0edf7` | `#241f31` | dividers, progress track, skeleton bars | `--muted` |
| `--line` | `#eae7f2` | `#332c46` | borders | `--border`, `--input` |
| `--ink-body` | `#43404f` | `#cbc6da` | body copy (idea text, comments) | `--foreground` variant |
| `--surface-2` | `#faf9fe` | `#241f31` | vote column, subtle raised surface | `--secondary`/`--muted` |
| `--accent` | `#6248e0` | `#8b74ff` | primary brand violet | `--primary` |
| `--accent-strong` | `#4a34c0` | `#a390ff` | hover/gradient | `--primary` hover |
| `--accent-soft` | `#efeafc` | `#2b2350` | selected chip/active pill bg | `--accent` (shadcn) |
| `--ribbon-idea` | `#3f9d5a` | `#4fae6a` | (ribbon hidden in warm) | – |
| `--ribbon-news` | `#b0476a` | `#d06a88` | USER/JOINED activity tag | – |
| `--s-new` | `#9b9890` | `#a6a2b4` | status Submitted | custom |
| `--s-review` | `#c98a2a` | `#e0a94a` | Revisions, Scoping (card), amber SLA | custom `--warning` |
| `--s-planned` | `#7a5ac0` | `#a888e8` | Panel Review | custom |
| `--s-prog` | `#2f6fd6` | `#5a8ef0` | Feasibility, Implementation | custom `--info` |
| `--s-done` | `#3f9d5a` | `#54b46f` | Launched, completed steps, Active challenge | custom `--success` |
| `--s-stop` | `#b5482f` | `#e0674a` | Closed, errors, danger | `--destructive` |
| `--s-new-soft` | `#eef0ef` | `#26232f` | status chip bg | |
| `--s-review-soft` | `#f9f0dd` | `#332a1a` | | |
| `--s-planned-soft` | `#f1ecfa` | `#2a2340` | | |
| `--s-prog-soft` | `#e5f0fb` | `#1c2740` | | |
| `--s-done-soft` | `#e7f4ec` | `#1b2f22` | | |
| `--s-stop-soft` | `#fdf1f2` | `#3a221c` | error banner bg, field error bg | |
| `--radius-card` | `20px` | | cards (`.rough2`; `.rough` = 16px) | `--radius` = 12–20px |
| `--radius-btn` | `12px` | | buttons | |
| `--radius-pill` | `999px` | | chips, nav pills, status | |
| `--shadow-card` | `0 1px 2px rgba(33,29,46,.04), 0 8px 22px rgba(33,29,46,.05)` | `0 1px 2px rgba(0,0,0,.4), 0 10px 26px rgba(0,0,0,.55)` | | |
| `--shadow-pri` | `0 8px 18px rgba(98,72,224,.30)` | `0 8px 20px rgba(0,0,0,.6)` | primary buttons / "+ New idea" | |
| `--border-card` | `1px solid var(--line)` | | | |
Dark also sets `color-scheme: dark`.

Gradients (hard-coded): login left panel `linear-gradient(150deg,#6248e0,#3d2aa0)`; featured challenge/leaderboard #1/My-ideas impact `linear-gradient(120|135deg, var(--accent), var(--accent-strong))`; profile banner `linear-gradient(120deg,var(--accent),#8a74ff)`.

### 4.3 Status/stage colour use
- Feed card (`WARM_STATUS`) and My-ideas (`MI_STATUS`, hex) use the `--s-*` colour on a dot + text with no chip background; detail page (`W_ST`, hex) and `Status` (CSS `.st-*`) use soft chips: Submitted `--s-new`/`--s-new-soft`; Feasibility `--s-review` (sketch/CSS) but `#2f6fd6` blue "In Review" in the warm detail/feed (inconsistent); Revisions `--s-review`; Panel `--s-planned`; Scoping `--accent`/`--accent-soft` (CSS) vs amber in warm detail/feed; Implementation `--s-prog`; Launched `--s-done`; Closed `--s-stop`. The rebuild should pick one mapping (suggested: CSS `.st-*` set in §sketch.css:414-422).
- Challenge status: ACTIVE `#e7f4ec/#3f9d5a`, CLOSED `#f0edf7/#6b6778`, DRAFT `#f9f0dd/#c98a2a`.
- News categories: see §2.13. Activity-rail tags: IDEA `--accent`, STATUS `--s-planned`, VOTE `--s-done`, COMMENT `--s-review`, JOINED `--ribbon-news` (`HomeScreen.jsx:292-298`).
- SLA: overdue = `--s-stop`, due soon = `#b26a00` (hard-coded amber, `MgmtScreens.jsx:195,201`).
- Moderation severity: `#dc2626` (≥6), `#ea580c` (≥4), `#ca8a04` (≥2); tone positive `#16a34a`.

### 4.4 Dark mode
Toggle: avatar menu → `PATCH /users/me {darkMode}` + localStorage cache + `data-mode="dark"` on `<html>`. Several components use hard-coded light hex values and are NOT dark-safe: `W_ST` (IdeaScreen), `W_CH_STATUS`, `NEWS_STYLE`, `MI_STATUS`, gamification greys `#b7b2c4`, vote tile glyph `#a79ed4`, table row borders `#f7f5fb`/`#f0edf7`, `.tbl tr:hover td #faf9fe`, warm `.btn{background:#fff}` (`sketch.css:401`; white buttons with light `--ink` text in dark mode), active chips `background:var(--ink); color:#fff` (low contrast in dark: `--ink` becomes near-white), recharts colours. See §5.

### 4.5 Layout notes
- Page shell: `.shell` max-width 1280, margin `22px auto`, padding `0 18px`; `.frame` (warm) = 1px border, radius 20, shadow, `flex:1`; `.content` padding `22px 24px 30px` (`sketch.css:188-214,381`). Wide variant `min(1760px,97vw)`.
- Two-column pages use `.warm-cols` (flex gap 22; `.warm-main` fluid; `.warm-rail` 288px fixed with 16px vertical gap); stacks below 860px (`:478-489`). Older/unforked screens use `.row` + `.rail` (300px) and `.grid2` (1fr 1fr, 3 cols at ≥1200px on wide pages; 1 col ≤860px).
- Warm cards: white, 1px `--line` border, radius 18–22, `--shadow-card` or `0 6px 16px rgba(33,29,46,.04)`. Dark info rails: `--ink-panel`, white text, secondary text `#a29cb5`/`#c7c2d6`.
- Pills: radius 999, 11–13px, weight 600–700. Tabs: filled ink pill (active) vs white bordered pill; underline tabs on My ideas.
- Warm still ships the sketch utility classes (`.rough2`, `.panel`, `.btn`, `.field .inp`, `.tbl`, `.statchip`, `.hand`, `.tabstrip`) restyled via `:root[data-theme="warm"]` overrides (`:375-466`). These are what most admin/manager screens use. The rebuild should map them to shadcn `Card`, `Button` (variants default/outline/ghost; `.sm`), `Badge`, `Input`, `Textarea`, `Select`, `Table`.
- `.btn` warm: 14px, weight 700, border `--line`, radius 12; `.pri` accent bg + `--shadow-pri`; `.ghost` transparent; `.sm` 12px/4×10px. Inputs `.inp` warm: 1.5px `--line` border radius 12, focus-within accent border; error state 2px `--s-stop` + `--s-stop-soft`.
- Focus ring: global `:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px }` for a, button, `.btn`, `.pill`, `.tab`, inputs and any `[tabindex]` (`sketch.css:495-513`).
- `Note` (dashed accent "✎" annotation chips) appears in production on many admin/manager screens as help text (e.g. "most admin tools arrive in a later phase"). Treat as design-time scaffolding: convert to plain helper text or drop.
- `index.html` title is "KCLS IdeaL — Wireframes" (should be changed).

---

## 5. Accessibility gaps and UI bugs

Accessibility
1. Clickable non-interactive elements without keyboard support: brand `<div>` (`AppChrome.jsx:71`); notification rows and "Mark all read" (`NotificationBell.jsx:82-87,99-102`); Home activity items (`HomeScreen.jsx:329-338,457`); Featured challenge card (`ChallengesScreen.jsx:118`); idea-detail "Challenges" removal ×, routing/department/member/supervisor × spans (`IdeaScreen.jsx:314`, `MgmtScreens.jsx:648`, `AdminPanelScreen.jsx:43,113,120`, `AdminUsersScreen.jsx:187`, `DepartmentsAdminScreen.jsx:216`); Reports `RankList`, drill-down rows (`ReportsScreen.jsx:106,135`); Moderation "open idea →" (`ModerationScreen.jsx:83`); Merge duplicates ×, candidate picks (`MergeDuplicatesScreen.jsx:147,171`); comment/idea "Moderate"/"Restore" in sketch. The `buttonKeys` helper (`lib/a11y.js`) covers only some screens.
2. Modals (`ModerationDialog`, `ImagePicker`, `MergeModal`, `DrillDialog`) have no `role="dialog"`/`aria-modal`/labelling, no focus trap, no focus return, no Escape handling (`ModerationDialog.jsx:32`, `ImagePicker.jsx:20`, `MergeDuplicatesScreen.jsx:74`, `ReportsScreen.jsx:122`). Dropdown menus (Manage, avatar, bell, Export) have no `aria-expanded`/`aria-haspopup`/roles, no Escape, no arrow-key nav (`AppChrome.jsx:81,110`).
3. Labels are not programmatically associated (no `htmlFor`/`id`, no wrapping) anywhere except a few wrapped `<label>`s in Settings; many inputs rely only on placeholders (admin add forms, Track, challenge forms, news editor). `.field label` is a sibling of the input in IdeaForm, Login, Profile, Track.
4. `InfoTip` popover lacks `aria-describedby`/`aria-expanded`; the tooltip text is not announced reliably (`InfoTip.jsx:29-39`).
5. Live regions: only IdeaForm's banner has `role="alert"`. Inline success/errors ("Saved ✓", "saved ✓", `FieldError`, ErrorCard) are not announced.
6. Status is conveyed by colour alone in several places (feed progress dots have a text label, but SLA badges, tone/severity colours, challenge status, vote active state do not). Low-contrast text: `#b7b2c4` on white (counts, locked badge labels, "pts" captions), `#a79ed4` vote glyphs, `#a9a4b6` times, sketch greys. Active filter chips in dark mode (`var(--ink)` bg + `#fff` text).
7. Touch targets under 44px: vote tiles 34px (feed) / `.btn.sm`, follow pills (TODO.md acknowledges this, `TODO.md` "≥44px touch targets").
8. Drag-and-drop-only features: Reports layout reorder (`ReportsScreen.jsx:385-391`), panel agenda scheduling (`AdminPanelScreen.jsx:18-21,101-105`). No keyboard alternative exists for either (the meeting rows have edit/delete but no "move idea to meeting" control).
9. Vote controls are `<span role=button>` with `title` only; no `aria-pressed` to expose the viewer's current vote (`HomeScreen.jsx:211-213`, `IdeaScreen.jsx:501-503`).
10. Tab/filter groups (`Sort tabs`, profile tabs, my-ideas tabs) are `<span>`s with `aria-current` but not `role=tablist/tab`; `<table class=tbl>` fine but `<th>` has no scope.
11. Images: cover/thumbnail `alt=""` throughout (acceptable for decorative) but attachment thumbnails use filename; `aria-label` on emoji-only buttons is inconsistent (bell has one; 📷 has `title` only).
12. The warm title counter "{n}/80" is visual only (`IdeaForm.jsx:250`).

UI bugs / inconsistencies (second-order items worth deciding on before porting)
1. Warm idea detail lost features that exist in sketch: attachment list/add/delete/moderate, manager challenge curation, Manager-review link (`IdeaScreen.jsx:954-977` vs `:252-332,431-448,1078,1081`).
2. Warm Home lost the Following filter, challenge filter, comments sort, title search box, stat chips (`HomeScreen.jsx:505-528` vs `:541-605`); `followingOnly`/`challengeId` state is dead in warm. "Most discussed" sort is not offered in warm either, though the server supports `sort=comments`.
3. Managers (SUPERVISOR) cannot navigate to `/admin/panel` in warm (duplicates/moderation are Director+ by design); panel route gate is REVIEW_ROLES, server allows Supervisor+ mutations on the whole panel router, UI badge says "Managers, directors & admins", yet the only warm entry is a Director+ tile (`App.jsx:115-126`, `MgmtScreens.jsx:922`, `server/src/routes/panel.routes.js:10`). The Panel "add member" list is empty for Managers (403 on `GET /users`).
4. Multi-category data loss on Edit (`IdeaForm.jsx:94,213`; server allows 1–6).
5. Title length: counter says /80 and turns red but nothing enforces it; server allows 180 (`IdeaForm.jsx:250`, `server/src/validators/schemas.js:98`).
6. Submit/Save button not disabled while pending → double submit possible; Submit never resets `busy` on success, and multi-step upload failures after a successful idea create leave a created idea plus a generic error (`IdeaForm.jsx:458`, `IdeaScreen.jsx:1223-1236`).
7. Track page fires two mutations in parallel with no combined error/success feedback (`MgmtScreens.jsx:87-92`); the Director-only status dropdown lists every status with no transition rules, while the stage endpoint restricts Managers.
8. AssignPanel hint says "starts the 14-day feasibility clock" (`MgmtScreens.jsx:533`) but the SLA is configurable (`feasibilitySlaDays`).
9. News rail promises "Get a weekly digest of launches and new challenges in your inbox." (`NewsScreen.jsx:107`) but notification preferences are display-only and no digest exists (`ProfileScreen.jsx:175-190`). Notify switches look interactive but are inert `<span>`s.
10. Reports charts use sketch blue `#0a6cb0` palette in warm and light-only tooltip styling (`ReportsScreen.jsx:19-20`).
11. Warm `.btn` is `#fff` in dark mode; active chips `var(--ink)` + `#fff`; numerous hard-coded light hex (see §4.4).
12. Notification dropdown retains sketch frame in warm (`NotificationBell.jsx:75-76`).
13. Warm Challenges: `NewChallengeForm` renders inline in the title flex row (`ChallengesScreen.jsx:184`).
14. `ChallengeDetailScreen`, `TrackScreen`, `PrivateIdeasScreen`, all admin screens, and `EditIdeaScreen` have no warm layout — they rely on token overrides; headings keep `.hand`/`.ptitle` classes with inline font sizes (30–32px, not the 26px used by forked pages).
15. Date formatting is inconsistent: custom `MM/DD/YYYY` (`fmtDate` in IdeaScreen/HomeScreen) vs `toLocaleDateString` with several option sets vs "Mon D". `timeAgo`/`shortAgo`/`agoShort`/`ptAgo` are duplicated 6× with slightly different outputs ("3m" vs "3m ago").
16. Featured challenge shows contributor counts from the reviewer-only analytics endpoint; employees see "0 contributors" (403 swallowed) (`ChallengesScreen.jsx:114`, `server/src/routes/challenge.routes.js:29`).
17. `AdminUsersScreen` search refetches on every keystroke (no debounce); role changes apply immediately with no confirm; Manual Merge fires an unfiltered feed query before any text is typed (`MergeDuplicatesScreen.jsx:129`).
18. Top-bar search input state never reflects the current `?q=` (e.g. after navigating back) (`AppChrome.jsx:31,57`).
19. `useUsers` is called by `ReviewDetail` for every role reaching the review workspace; Managers get a 403 for it. Harmless but noisy.
20. Logout error path is unhandled (`AppChrome.jsx:128`).
21. Role rename is display-only: enum values (`SUPERVISOR`, `MANAGER`) stay in the API/DB while labels are "Manager"/"Director"; `isManager()` means Director. Keep a single mapping in the new codebase (and in i18n).

Things I could not fully verify
- The text of the outline "View challenge" button inside `WarmFeatured` (`ChallengesScreen.jsx:132`) — it is a long inline line; its destination is `/challenges/:id`.
- The visible label of the disabled Microsoft button in the warm login (`AuthScreen.jsx:119` is truncated by my reading tool; sketch label is "Sign in with Microsoft (coming soon)").

---

## 6. Closing table — screens, complexity, main API calls

Complexity: S (<150 lines, little interaction), M (150–350 lines or several forms), L (>350 lines or deep interactions).

| Screen (route) | Lines | Complexity | Role gate | Main API calls |
|---|---|---|---|---|
| Login `/login` | 208 | S | public | POST /auth/login, /auth/register, GET /auth/me |
| Home `/` | 631 | L | any | GET /ideas (infinite), PUT/DELETE /ideas/:id/vote, /follow, GET /categories, /challenges, /stats/contributors, /activity, /stats |
| Submit `/ideas/new` (+IdeaForm 464, ImagePicker 66) | ~230 + 530 | L | any | POST /ideas, POST /ideas/:id/attachments(+/from-url), GET /ideas/similar, /categories, /challenges, /locations, /form-help, /images/search |
| Edit `/ideas/:id/edit` | ~95 + form | M | author or Site admin | GET /ideas/:id, PATCH /ideas/:id, POST/PATCH/DELETE /attachments/*, POST /ideas/:id/attachments |
| Idea detail `/ideas/:id` | ~1000 (warm ≈ 640) | L | any (private: reviewers/author) | GET /ideas/:id, /ideas/:id/comments, PUT/DELETE vote/follow/volunteer, POST comments + /comments/:id/attachments, PUT/DELETE /comments/:id/upvote, PATCH /ideas/:id/privacy, /tracking, DELETE /ideas/:id, POST /moderation/*, GET /ideas/similar, /settings |
| Track `/ideas/:id/track` | 118 | M | any (edit: Director+) | GET /ideas/:id, /status-notes, PATCH /ideas/:id/tracking, /status |
| Manager review `/review[/:id]` (+ReviewDetail, NotesPanel) | ~500 (in 1042-line file) | L | Supervisor+ (dept-scoped) | GET /review/departments, /review/queue, /ideas/:id/routings, /routing-events, /private-messages, /feasibility, /decisions, /scoping; POST /ideas/:id/assign, /unassign, /manager, /stage, /routings, /private-messages, /panel-decision, /implementation; PUT /feasibility, /scoping; GET /users, /settings |
| Profile `/profile` | 345 | M | any | PATCH /users/me, POST /users/me/password, GET /users/me/ideas, /contributions, /stats/leaderboard, /stats/gamification |
| My ideas `/my-ideas` | 287 | M | any | GET /ideas?authorId, ?following, /users/me/contributions, /stats/leaderboard, /stats, /stats/points-history, /stats/gamification |
| Private ideas `/private-ideas` | 83 | S | Supervisor+ | GET /ideas/private, /categories |
| Challenges `/challenges` | 223 | M | any (create: Supervisor+) | GET /challenges, /challenges/:id/analytics, POST /challenges |
| Challenge detail `/challenges/:id` | 336 | L | any (manage: Supervisor+) | GET /challenges/:id, /ideas?challengeId, /challenges/:id/analytics, /matchups; PATCH/DELETE /challenges/:id, POST/DELETE /challenges/:id/image(+from-url), POST/DELETE matchups + vote |
| News `/news` | 376 | L | any (write: Supervisor+) | GET /news, POST/PATCH/DELETE /news, POST/DELETE /news/:id/image(+from-url), GET /ideas, /challenges |
| Admin dashboard `/admin` | ~145 | S–M | Director+ | GET /stats, /reports |
| Users `/admin/users` | 251 | M | Site admin | GET/POST /users, PATCH /users/:id, /role, POST /users/:id/password, POST/DELETE /users/:id/supervisor-departments, GET /review/departments |
| Categories `/admin/categories` | 134 | S–M | Site admin | GET/POST/PATCH/DELETE /categories, POST/DELETE /categories/:id/image(+from-url) |
| Departments `/admin/departments` | 160 | M | Site admin | GET/POST/PATCH/DELETE /departments, POST/DELETE /departments/:id/supervisors, GET /users |
| Badges & levels `/admin/badges` | 220 | M | Site admin | GET /badges, /badges/metrics, /levels; POST/PATCH/DELETE /badges, /levels |
| Settings `/admin/settings` | 185 | M | Site admin (read: any) | GET/PATCH /settings |
| Submit-form help `/admin/form-help` | 72 | S | Site admin | GET /form-help, PUT /form-help/:key |
| Merge duplicates `/admin/duplicates` | 247 | M | Director+ | GET /ideas/duplicates, GET /ideas?q, POST /ideas/merge |
| Moderation `/admin/moderation` | 241 | M | Director+ (delete: Site admin) | GET /moderation/queue, /moderation/comments, POST /moderation/flag, /archive, /restore, /dismiss, /delete, /rescan |
| Reports `/admin/reports` | 446 | L | Supervisor+ (raw export: Director+) | GET /reports, /reports/ideas, /reports/export/ideas, PATCH /users/me {reportsLayout} |
| Review panel `/admin/panel` | ~220 | M | Supervisor+ (see §5 #3) | GET /panel, /panel/meetings, /panel/agenda, POST/DELETE /panel/members, POST/PATCH/DELETE /panel/meetings, POST /panel/agenda/:id/meeting |
| Panel meeting `/admin/panel/meeting/:m[/:idea]` | ~50 + ReviewDetail | M | Supervisor+ | GET /panel/meetings/:id + all ReviewDetail calls |
| Leaderboard `/leaderboard` | 162 | S–M | any | GET /stats/leaderboard?range, /settings |
| Chrome: AppChrome + NotificationBell + dark mode | 191 + 126 | M | any | GET /notifications (30s poll), POST /notifications/read-all, /:id/read, PATCH /users/me {darkMode}, POST /auth/logout |

Heaviest five (by lines + interaction): Idea detail (+ comments), Manager review workspace (ReviewDetail), Home feed, IdeaForm/Submit, Reports. News and Challenge detail are close behind.
