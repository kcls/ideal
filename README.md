# IdeaL

IdeaL is KCLS's staff idea portal, built on the
[Odo](https://github.com/kcls/odo) platform: staff submit ideas, support
and discuss them, and follow each one through a review workflow
(feasibility review, criteria panel, scoping, implementation) to its
outcome.

It is being rebuilt from a prototype as a native Odo application; see
[`docs/plan.md`](docs/plan.md) for where it stands, what's next and the
design. This README grows with it.

## Quick install guide for developers

Requires a running Odo platform. IdeaL deploys into the same dev cluster,
using the build, deploy and database scripts from an Odo checkout on the
same machine. Point `$ODO_HOME` at that checkout (IdeaL's own scripts
fall back to an `odo` checkout next to this one when it is unset):

```bash
ODO_HOME="$(cd .. && pwd)/odo"
```

### Create the database

IdeaL has its own database. Create its role and an empty database it
owns by hand; IdeaL never creates them. For development, the PostgreSQL
server Odo uses will do:

```bash
sudo -u postgres psql
CREATE USER ideal WITH PASSWORD '...';
CREATE DATABASE ideal OWNER ideal;
\c ideal
-- pgTAP is not a trusted extension: a superuser creates it once, for
-- the database tests. pg_trgm is trusted; the schema creates it.
CREATE EXTENSION pgtap;
```

### Set up IdeaL

```bash
# The secret holding DATABASE_URL (a dev stub, applied by hand)
kubectl apply -f ./k8s/services/ideal/secrets.yaml

# Point it at the database. The host must be reachable from the cluster
# and from this machine: a LAN address or DNS name, not localhost.
./scripts/manage-secrets.sh update-db-url

# Schema, then optional demo data (sample review departments)
./scripts/manage-database.sh deploy
./scripts/manage-database.sh deploy-demo

# What IdeaL installs in Odo's database: permissions, roles and grants,
# ideal-user as a SAML default role, notification templates and asset
# directories (src/sqitch/odo-registration, sqitch project ideal-odo).
# Connects to Odo's database, not IdeaL's. Also revert-, status- and
# verify-registration; Odo's revert-all and reset-demo refuse while it
# is deployed.
./scripts/manage-database.sh deploy-registration

# Build and deploy the API service (k8s/services/ideal; NodePort 30052)
# and the UI (k8s/services/ui-ideal), served at http://localhost:30080/ideal/
$ODO_HOME/scripts/build-and-deploy-service.sh ideal
$ODO_HOME/scripts/build-and-deploy-service.sh ui-ideal

# The next UI, built on odo-ui-shell (k8s/services/ui-ideal-next), served
# at http://localhost:30080/ideal-next/
$ODO_HOME/scripts/build-and-deploy-service.sh ui-ideal-next
```

### Test setup (dev and CI only)

The fixtures create test accounts with well-known passwords.

```bash
# The e2e users and their roles, in Odo's database
# (tests/fixtures/odo-registration/)
./scripts/manage-database.sh deploy-test-registration

# The rows the integration suite reads (tests/fixtures/*.sql); idempotent
./scripts/manage-database.sh deploy-test

# Unit tests and clippy; pgTAP; the integration suite against the cluster
./scripts/run-tests.sh --all

# The UI's lint and unit tests; Playwright smoke tests through the gateway
./scripts/run-tests.sh --ui --e2e
```

The integration suite calls the service on its NodePort and odo-auth on
its own (`IDEAL_URL`, `ODO_AUTH_URL` and `GATEWAY_URL` override them),
signing in as the fixture users.

### API changes

Handlers carry utoipa annotations, registered in `ApiDoc`
(`src/rust/ideal/src/bin/ideal.rs`). After changing one, regenerate the
committed spec; CI fails if it is out of date:

```bash
./scripts/generate-openapi.sh
```

## Releases

A release is a `vX.Y.Z` tag. `release-build.yml` then publishes four
images to `ghcr.io/<owner>/<repo>/`:

- `ideal`, the API;
- `ui-ideal`, the UI, served under `IDEAL_BASE_PATH` (set when the
  container starts; default `/ideal`);
- `ui-ideal-next`, the next UI, built on odo-ui-shell, served under
  `IDEAL_NEXT_BASE_PATH` (default `/ideal-next`);
- `ideal-migrate`, sqitch with the release's core schema and its
  registration in Odo's database, which a site runs before the services
  (an ArgoCD PreSync Job).

A published tag is never moved: a bad release is superseded by the next
patch. A push to a `build/<name>` branch publishes `:<short-sha>` images,
for trying a commit on a site.

### The Odo it needs

IdeaL builds against `odo-client` and `odo-service` at v3.2.0, but runs
only on an Odo release that has:

- odo-notify's per-app inbox: on an older one, the bell lists and "Mark
  all read" clears every app's notifications;
- odo-asset's checks of each directory's permissions, which keep IdeaL's
  files to IdeaL's roles;
- SAML default roles (ODO-99, its `015_saml_default_roles`): IdeaL's
  registration requires that change, and sqitch refuses to deploy it
  into an Odo without it.

The root org unit's time zone (odo's `016_root_timezone`) is optional:
`IDEAL_TIME_ZONE` stands in.

### A site

A site keeps its own copies of `k8s/services/*` in its deployment
repository, with its own values: `IDEAL_PUBLIC_URL` (the links in
emails; its path matches the UI's `IDEAL_BASE_PATH` and route), no
NodePort, and the release's image tags. Give IdeaL an ArgoCD Application
of its own, so a failing schema Job holds back only IdeaL. Before the
first sync, create IdeaL's role and database by hand (as above) and set
the `ideal-api` secret. Give the schema Job `ODO_DATABASE_URL` (Odo's
`postgres-credentials`) beside `DATABASE_URL`: it then deploys IdeaL's
registration into Odo's database after IdeaL's schema. Without it, the
Job leaves Odo's database alone. Grant the roles in odo-admin.
