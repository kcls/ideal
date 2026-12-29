# Vendored: odo's UI library

This is `src/ui/core` from [odo](https://github.com/kcls/odo) at **v3.2.0**,
the release the API service is pinned to (`src/rust/ideal/Cargo.toml`).
odo-admin uses it as the package `@odo/core`; this app does the same through
an alias (`vite.config.ts`, `tsconfig.app.json`), as Current vendors its
copy, so the UI builds without odo's repository.

It holds odo's client side of sign-in: local and SAML login, the access
token and its refresh, permission checks, and odo-org lookups.

Local changes, to carry over on an update:

- `utils/api-config.ts`: `@ts-expect-error` became `@ts-ignore`. odo's
  build does not know Vite's `import.meta.env` and needs the directive;
  this one does, and fails on a directive with nothing to excuse (Current
  made the same change).

Not used, for gaps recorded in docs/plan.md (Odo platform work): `orgUnitApi`'s
tree, which drops the uuids IdeaL stores (`src/api/org.ts` calls odo-org),
and `uploadService`, whose `entity_type` allows only `incident` and
`patron` (`src/api/assets.ts` uploads with `idea`).

To update, copy `src/ui/core/{index.ts,api,types,utils}` from the odo
release the service moves to, reapply the changes above, and update the
version.
