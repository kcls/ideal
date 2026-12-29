# IdeaL: the web UI

How to work on this web UI. It started as a copy of odo-ui-shell's, and every UI
started from the shell carries this file. Paths are relative to this folder.

The design is odo-ui-shell's `docs/DESIGN.md`, a snapshot of the shell's UI;
`docs/PATTERNS.md` there has draft patterns for lists, forms and charts. Copy
from the existing pages rather than inventing new patterns.

## Layout

- `src/frame.ts`: the app's frame (side bar, global search, footer). No env var or
  `.env` switches it, so the dev server and images agree.
- `src/odo/`: the Odo core. It is edited only in odo-ui-shell; anywhere else it is
  a copy, kept in step by `scripts/sync-odo-core.sh` at the repository root (see
  `src/odo/README.md`). It may import only itself, packages, and shadcn's
  `components/ui/*` and `lib/utils`; `src/odo/boundary.test.ts` fails otherwise.
  In it:
  - Sign-in is odo-auth's: `odo-auth.ts` (the client: access token in memory, refresh
    token in an HttpOnly cookie, nothing in browser storage; `authFetch` for calls to
    odo APIs), `session.ts` (the signed-in user and the session's working location,
    for the app; the location is the token's `org_unit`, as in Current), `sign-in.ts`
    (sign-in URLs and the return-target check), `sign-in-page.tsx` (local and SAML
    sign-in; SSO options come from odo-auth per site origin; the app's
    `src/pages/sign-in.tsx` gives it the app's name), `start.ts` (restores the
    session before the router loads).
  - Permissions: `permissions.ts` (`requireAuth` on the shell route, `requirePerm`
    route middleware, `usePerm`, `hasPerm`), asking odo-auth where the API will
    check: `"working-location"`, `{ orgUnit }` or `"root"`. Never infer access from
    role names.
  - Other odo APIs go through `odoAuth.authFetch`, one small typed client per service:
    `odo-org.ts` (the org tree; `isWorkingLocation` decides by a unit type's presence,
    never its label), `odo-notify.ts` (the user's inbox) and `odo-asset.ts` (uploads,
    and files fetched with the token as object URLs). `odo-api.ts` (`odoPost`,
    `OdoApiError`) is their request helper; the app's own API can use it too.
    `LocationPicker` (`location-picker.tsx`) is the searchable tree for any location
    choice; `NotificationBell` (`notification-bell.tsx`) is the top bar's bell, given
    `notificationSource` from `src/frame.ts`.
  - `api/`: generated in odo-ui-shell from odo's committed OpenAPI specs, at the odo
    release pinned there; never edit by hand. odo-auth's SAML endpoints aren't in its
    spec, so `SsoConfig` is hand-written against odo-auth's `saml.rs`.
  - `route-error.tsx` (errors and refusals in place of a page), `form-bits.tsx`
    (required marks, field errors, the error summary), and `locales/en.json`, the
    `odo` text namespace.
- `Dockerfile`, `nginx.conf.template`, `docker-entrypoint.d/`: the image. The base
  path is applied at container start from `IDEAL_NEXT_BASE_PATH`, as in odo-admin,
  Current and PAT-v2; keep the placeholder (`/__IDEAL_NEXT_BASE_PATH__/`) in the
  Dockerfile and the script in step. The repository's `service-map.yaml` and `k8s/`
  deploy it as service `ui-ideal-next`, served at `/ideal-next`.

## Commands

- `npm run dev`: dev server; `/api` proxies to the dev cluster's gateway (`ODO_API_TARGET`)
- `npm run typecheck`: TypeScript, including translation keys. Run it before finishing.
- `npx vitest run`: unit tests (`src/**/*.test.ts`)
- `npm run build`: production build

Deploy to a dev cluster from anywhere in the repository:
`$ODO_HOME/scripts/build-and-deploy-service.sh ui-ideal-next`.

## Must

- **Stack:** Vite, React Router (data router, `lazy` routes), Tailwind 4, shadcn/ui, react-i18next. Don't add Next.js or another router or UI kit.
- **Text:** all interface text through `t("ns:key")`, with English in `src/locales/en/<ns>.json`; `src/odo`'s own is the `odo` namespace, in `src/odo/locales/en.json`. No literal UI strings in components.
- **src/odo:** keep app code out of it: what an app supplies goes in as arguments (as `SignInPage` takes the app's name). Outside odo-ui-shell, never edit it: change the shell, release it, and sync.
- **Pages:** each page is a lazy route with `handle.titleKey`. Tabs and sub-sections are nested routes with their own URLs.
- **Heading:** one `<PageHeading>` (the h1) per page.
- **Colours:** only tokens (`bg-primary`, `text-muted-foreground`, `text-destructive-text`…), never raw colours.
- **RTL-safe utilities:** `ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`; never `ml-`, `mr-`, `left-`, `right-`.
- **Sign-in:** every page is behind sign-in: add pages under the `shell` route, never beside it. Inside the shell, `useUser()` gives the signed-in user. Never build a sign-in dialog, and never keep the user or a token in browser storage.
- **Base path:** in-app paths go through the router (`Link`, `navigate`, `redirect`), which adds the basename. A raw `href` or `window.location` needs `import.meta.env.BASE_URL`.

## Adding things

- **A page:** `src/pages/<name>.tsx` → route in `src/router.tsx` (with `middleware: [requirePerm(...)]` if it needs a perm) → `NAV` entry in `sidebar.tsx` (side bar UIs) → `src/locales/en/<name>.json` + `src/types/i18next.d.ts`.
- **A setting:** a section page in `src/pages/settings/`, a route under `settings` with its own `titleKey`, an entry in `SECTIONS` in `settings-layout.tsx`, and a field in `Prefs` (`src/lib/prefs.tsx`) if it's saved on the device.
  Settings apply as they change, with no Save button: give the section `useSavedStatus()`'s
  `saved` and call `markSaved()` once a change is stored, rather than a toast.
