# src/odo

odo-ui-shell's Odo core: odo-auth sign-in and the sign-in page, the session and
working location, permission checks, odo's API clients and their types, the
location picker, the notifications bell, the error page, form error bits, and
their text (the `odo` namespace).

In an app this folder is a copy. Don't edit it: change odo-ui-shell, release it,
and run `scripts/sync-odo-core.sh <tag>`. `VERSION` says which release the copy is;
`scripts/sync-odo-core.sh --check` fails if the folder has changed since.

It imports only itself, packages, and shadcn's `@/components/ui/*` and
`@/lib/utils` (`boundary.test.ts` fails otherwise). The app supplies the rest:

- `src/pages/sign-in.tsx` renders `SignInPage` with the app's name and version,
  and re-exports its `loader`.
- `src/main.tsx` starts with
  `const router = await startSession(() => import("./router").then((m) => m.router))`.
- `src/router.tsx` puts `requireAuth` on the route that holds every page but
  sign-in, `RouteError` as its error boundary, and `requirePerm(...)` on pages
  that need a permission.
- `src/i18n.ts` loads the `odo` namespace from `src/odo/locales/<lng>.json`, and
  `src/types/i18next.d.ts` declares it.
