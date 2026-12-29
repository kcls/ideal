# IdeaL prototype: integrations and time-based behaviour

Paths are relative to `../ideal-prototype/server/src` unless stated.

## 1. Summary

| Concern | Present? | Where |
|---|---|---|
| Azure AI Content Safety (comment auto-moderation) | yes, off by default | `services/contentsafety.service.js`, `services/automod.service.js` |
| Azure AI Language (comment sentiment) | yes, **on whenever `LANGUAGE_KEY` is set** (not gated by `AUTOMOD_ENABLED`) | `services/language.service.js`, `services/tone.service.js` |
| Stock photo search | Pexels (primary) + Pixabay (fallback). **Openverse is NOT implemented**, although `TODO.md` ("Stock image search") and its `OPENVERSE_CLIENT_ID/SECRET` mention describe it; `rg -i openverse` hits only `TODO.md` | `services/image.service.js` |
| Server-side image download | yes | `services/image.service.js:105-119` |
| Email / SMTP / push | **none** (no mail dependency in `package.json`; `TODO.md` lists email as deferred) | |
| Scheduled / cron / background jobs | **none** (no `setInterval`, no cron lib). Only lazy-on-read logic and fire-and-forget promises | |
| SSO | none (email + password; README says Entra ID is planned) | |
| File storage | Postgres `bytea` | see 4 |
| Anti-spam (Mollom in reference doc) | none | |

## 2. Azure AI Content Safety: auto-moderation

- Trigger: `addComment` calls `scanComment(...)` **fire-and-forget** after the comment is created and followers are notified (`services/engagement.service.js:188-189`). Failures are logged and swallowed.
- Gate: `AUTOMOD_ENABLED === 'true'` (`config/env.js:33`, `automod.service.js:39`) and both endpoint and key non-empty (`contentsafety.service.js:18`). Note `CONTENT_SAFETY_ENDPOINT` has a **hard-coded default** Azure endpoint (`env.js:31`), so only the key gates the call.
- Call: `POST {endpoint}/contentsafety/text:analyze?api-version=2024-09-01` with header `Ocp-Apim-Subscription-Key`, body `{text: first 10000 chars, categories: [Hate, Sexual, SelfHarm, Violence], outputType: "FourSeverityLevels"}`, 10 s timeout (`contentsafety.service.js:17-45`). Returns `{Category: severity}` on the 0/2/4/6 scale, or `null` on any failure (so "no signal" = "unavailable").
- Decision (`automod.service.js:38-70`): severity = max over categories.
  - `< AUTOMOD_FLAG_SEVERITY` (default 2): clean, nothing happens.
  - `>= AUTOMOD_HIDE_SEVERITY` (default 4): **ARCHIVE** the comment (actor = synthetic `{id:null, name:"Auto-moderation"}`), `notifyAuthor: true`, reason `TARGETING_INDIVIDUAL` if the top category is Hate or Violence else `NOT_APPROPRIATE`.
  - otherwise (2 to <4): **FLAG** (stays visible, enters the manager queue), no author notice.
  - Note: `AUTOMOD_*_SEVERITY` parsing uses `Number(x) || default`, so an explicit `0` falls back to the default.
  - Note text: `"Auto-screened: <Cat sev, ...> (Azure Content Safety)"` stored as `moderationNote`; raw scores saved to `Comment.moderationScores` (best-effort).
  - It reuses `moderation.service` actions, so it writes a `ModerationLog` row and voids the comment's points on archive. The comment's followers were already notified with its snippet before the scan finishes.
- Backfill: `POST /api/moderation/rescan` (MGR) runs `scanExistingComments` (default limit 1000, concurrency 5) over visible, unflagged comments, in parallel with the tone backfill.
- Scope: comments only. Ideas, private messages, status notes, news, and attachments are never auto-screened. Comment **edits** are not rescanned (`engagement.service.js:195-207`).
- Env: `AUTOMOD_ENABLED`, `CONTENT_SAFETY_ENDPOINT`, `CONTENT_SAFETY_KEY`, `AUTOMOD_HIDE_SEVERITY`, `AUTOMOD_FLAG_SEVERITY`.

## 3. Azure AI Language: sentiment ("tone")

- Trigger: `addComment` calls `tagCommentTone` fire-and-forget (`engagement.service.js:190-191`), for **every** comment (not only moderated ones, despite the `.env.example` comment saying "comments that get queued").
- Gate: `languageEndpoint && languageKey` (`language.service.js:18`). `LANGUAGE_ENDPOINT` also has a hard-coded default Azure endpoint (`env.js:42`). So setting `LANGUAGE_KEY` alone enables it, and **comment text is sent to Azure** without `AUTOMOD_ENABLED`.
- Call: `POST {endpoint}/language/:analyze-text?api-version=2024-11-01`, body `{kind:"SentimentAnalysis", parameters:{opinionMining:false}, analysisInput:{documents:[{id:"1", language:"en", text: first 5000 chars}]}}`, 10 s timeout. Result `{label: positive|neutral|negative|mixed, positive, neutral, negative}` stored in `Comment.sentimentLabel` and `sentimentScores`.
- Uses: moderation queue priority (negative score desc), `GET /moderation/comments?tone=`, reports `commentTone`, and the export (`sentiment`). It **never** hides or flags by itself. Language is hard-coded to `en`.
- Backfill: `tagExistingCommentsTone` over comments with null label (same rescan endpoint).
- Env: `LANGUAGE_ENDPOINT`, `LANGUAGE_KEY`.

## 4. Stock photo search and image download

- Search: `GET /api/images/search?q=` (AUTH). Query length ≥2. 1-hour in-memory `Map` cache keyed by trimmed query, only for non-empty results (`image.service.js:11-14,73-101`).
  - **Pexels** (`:18-43`): `GET https://api.pexels.com/v1/search?query=<q>&per_page=24`, header `Authorization: <PEXELS_API_KEY>`, 15 s timeout. Maps `src.large2x|large|original` to `url`, `src.medium|small|tiny|large` to `thumbnail`, `alt`, `photographer`, `photo url`.
  - **Pixabay** (`:46-71`): `GET https://pixabay.com/api/?key=<PIXABAY_API_KEY>&q=<q>&image_type=photo&safesearch=true&per_page=24` (**key in the query string**). Maps `largeImageURL|fullHDURL|webformatURL`.
  - Pixabay is queried only if Pexels returned <6 results; results are merged and de-duplicated by URL, cut to 18. Errors are logged and swallowed as `[]`. If neither key is set: 400 `"Image search is unavailable right now — try again shortly."`.
  - User-Agent: `KCLS-IdeaL/1.0 (staff idea board images)`. Both providers' licenses are treated as no-attribution; no credit is stored.
- Download (`downloadImage`, `:105-119`): requires URL to start with `https://`; `fetch(url, {redirect:'follow', 20 s timeout})`; requires `Content-Type` to start with `image/`; reads the whole body into memory; rejects if >10 MB. **No allowlist of hosts, no private-IP blocking, no body streaming limit.** Used by: `POST /ideas/:id/attachments/from-url`, `POST /news/:id/image/from-url`, `POST /challenges/:id/image/from-url`, `POST /categories/:id/image/from-url`, and `prisma/cover-images.mjs` (its own `download`).
- Env: `PEXELS_API_KEY`, `PIXABAY_API_KEY` (both optional).

## 5. File and image storage

- All binary data is in Postgres `bytea`: `Attachment.data`, `Category.imageData`, `Challenge.imageData`, `NewsPost.imageData` (with `imageMime`). The code comment says a `storageKey` could replace `data` later; all byte access goes through `services/attachment.service.js`.
- Upload (multer memory): 10 MB per file, 1 file per request, field `file`; allowed MIME (client-declared, not sniffed): image/png, jpeg, jpg, webp, gif; application/pdf; text/plain; text/csv; msword; docx; ms-excel; xlsx (`middleware/upload.js`). Express JSON body limit 1 MB.
- Image-only slots (idea cover, category/challenge/news image) require MIME `startsWith('image/')`. Via upload the allowlist excludes SVG, but via `from-url` any `image/*` (including `image/svg+xml`) is accepted and stored.
- Attachments: per idea, many; at most one `isCover` (enforced in service transactions); comment attachments carry `commentId` and are excluded from the idea panel and cover logic. No count or total-size cap per idea.
- Serving: `GET /api/attachments/:id` (inline, `Cache-Control: private, max-age=60`); images at `/api/categories/:id/image`, `/api/challenges/:id/image`, `/api/news/:id/image`. All require sign-in; only attachments check moderation `hiddenAt`.
- Cover resolution for feeds: the idea's own cover attachment (non-hidden), else the first category (name-sorted) with an image (`idea.service.js:201-210`).

## 6. Time-based and lazy behaviours (there is no scheduler)

| Behaviour | Mechanism | Where |
|---|---|---|
| Challenge DRAFT to ACTIVE at `opensAt`; ACTIVE to CLOSED at `closesAt` | **Lazy reconcile**: two `updateMany` calls run at the start of `GET /challenges`, `GET /challenges/:id`, and `assertActiveChallenges` (idea create). Only acts if the date is set and has passed. Side effect: a manually reopened challenge whose `closesAt` is past is re-closed on the next read; a manually DRAFTed challenge with a past `opensAt` is re-activated | `services/challenge.service.js:68-71`; documented in `TODO.md` |
| Feasibility SLA overdue / due soon | Computed at read time from `feasibilityDueAt` vs. now (queue, department chips, reports). No alerts | `services/review.service.js:89-108` |
| Heat decay | Computed per request | `services/idea.service.js:14-44` |
| Streak | Computed per request from the last 31 days of ledger events, server-local timezone | `services/gamification.service.js:23-38` |
| Settings row creation | Lazy on first `getSettings()` | `services/settings.service.js:29-34` |
| Default badges/levels | Lazy on first `GET /stats/gamification` and in `seed.js` | `services/badge.service.js:64-75` |
| Automod + tone scans | Fire-and-forget promises after the response is built (lost on process crash; no retry queue; backfill endpoint is the recovery) | `services/engagement.service.js:188-191` |
| Image-search cache | In-process memory, 1 h TTL, unbounded size, lost on restart | `services/image.service.js:11-14` |
| Notification refresh | Client polls `GET /notifications` every 30 s; the idea feed refetches every 30 s (`client/src/hooks/useNotifications.js:10`, `useIdeas.js:74`) | |
| Startup tasks | Container CMD: `prisma migrate deploy` then `seed` then `backfillPoints.js` then server (`../ideal-prototype/Dockerfile` last line) | |
| Graceful shutdown | SIGTERM/SIGINT closes the server and Prisma (`index.js:12-20`) | |

Deferred per `TODO.md` (not built): challenge open/close reminders, SLA digests, panel-meeting reminders, email delivery, notification preferences.

## 7. Environment variables

| Variable | Required | Default | Used by |
|---|---|---|---|
| `DATABASE_URL` | yes (process exits if missing) | | Prisma (`config/env.js:3-8`) |
| `JWT_SECRET` | yes (exits if missing) | | `lib/jwt.js` (no minimum length check) |
| `NODE_ENV` | no | `development` | `isProd`: serves `client/dist`, hides error `detail`, disables morgan |
| `PORT` | no | `4000` (Dockerfile `EXPOSE 3001`; Railway injects) | `index.js` |
| `COOKIE_NAME` | no | `kcls_session` | cookies |
| `COOKIE_SECURE` | no | false | set `true` in prod |
| `ALLOWED_EMAIL_DOMAIN` | no | `kcls.org`; empty string disables | register, admin create/edit user |
| `JWT_TTL` | no | `7d` | token expiry (cookie max-age is a fixed 7 d) |
| `PEXELS_API_KEY`, `PIXABAY_API_KEY` | no | empty | image search |
| `CONTENT_SAFETY_ENDPOINT` / `CONTENT_SAFETY_KEY` / `AUTOMOD_ENABLED` / `AUTOMOD_HIDE_SEVERITY` / `AUTOMOD_FLAG_SEVERITY` | no | hard-coded endpoint / empty / false / 4 / 2 | automod |
| `LANGUAGE_ENDPOINT` / `LANGUAGE_KEY` | no | hard-coded endpoint / empty | sentiment |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME` | yes for seed (seed throws if email/password unset; Dockerfile runs seed on every boot, so effectively required) | name `Site Admin` | `prisma/seed.js` |
| `SEED_DEMO` | no | false | demo idea |
| `OPENVERSE_CLIENT_ID/SECRET` | n/a | | mentioned only in `TODO.md`; not read by any code |

## 8. Hosting facts

Single Railway service from a multi-stage Dockerfile (Node 20-slim) plus Railway Postgres. Express serves the built React app and `/api` on one origin. Healthcheck `/api/health`, 120 s timeout, restart ON_FAILURE x5 (`railway.json`). `helmet` with CSP disabled (`app.js:40`). No CORS middleware (same-origin only; Vite dev proxies `/api`).
