#!/bin/bash
set -e

# Regenerate the committed OpenAPI spec for IdeaL (openapi/ideal.json).
#
# The spec is produced at compile time from the service's utoipa ApiDoc via
# `--dump-openapi`, which writes the file and exits before any startup work.
# It never contacts a running service or a database.
#
# The UIs' TypeScript types (src/ui/<ui>/src/api/types) are generated
# from it too.
#
# Usage:
#   scripts/generate-openapi.sh          # regenerate the spec
#   scripts/generate-openapi.sh --check  # fail if regenerating would change it (CI)

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

OPENAPI_DIR="openapi"

# service name -> cargo manifest lives at src/rust/<name>
SERVICES=(ideal)

CHECK_MODE=0
[ "${1:-}" = "--check" ] && CHECK_MODE=1

mkdir -p "$OPENAPI_DIR"

echo "Dumping OpenAPI specs..."
for svc in "${SERVICES[@]}"; do
    cargo run --quiet --manifest-path "src/rust/$svc/Cargo.toml" --bin "$svc" -- \
        --dump-openapi "$OPENAPI_DIR/$svc.json"
done

# OpenAPI requires unique operation ids, and generated types key on them;
# utoipa takes them from handler names, which can repeat.
for svc in "${SERVICES[@]}"; do
    dups=$(jq -r '[.paths[][] | .operationId] | group_by(.) | map(select(length > 1) | .[0]) | .[]' \
        "$OPENAPI_DIR/$svc.json")
    if [ -n "$dups" ]; then
        echo "ERROR: $svc.json repeats operation ids (set operation_id on one):" >&2
        echo "$dups" >&2
        exit 1
    fi
done

# The UIs' types. openapi-typescript runs through npx, at a pinned version,
# outside the UIs' own dependencies: its releases require TypeScript 5,
# which the UIs' TypeScript cannot share a tree with.
UIS=(ideal ideal-next)
OPENAPI_TS="openapi-typescript@7.13.0"
TS_OUT_DIRS=()
echo "Generating TypeScript types..."
for ui in "${UIS[@]}"; do
    TS_OUT_DIR="src/ui/$ui/src/api/types"
    TS_OUT_DIRS+=("$TS_OUT_DIR")
    mkdir -p "$TS_OUT_DIR"
    for svc in "${SERVICES[@]}"; do
        npx --yes "$OPENAPI_TS" "$OPENAPI_DIR/$svc.json" -o "$TS_OUT_DIR/$svc.ts" >/dev/null
    done
done

if [ "$CHECK_MODE" = "1" ]; then
    # Untracked counts too: a spec that was never committed is out of date.
    if ! git diff --quiet -- "$OPENAPI_DIR" "${TS_OUT_DIRS[@]}" 2>/dev/null \
        || [ -n "$(git ls-files --others --exclude-standard -- "$OPENAPI_DIR" "${TS_OUT_DIRS[@]}")" ]; then
        echo >&2
        echo "ERROR: the committed OpenAPI spec or UI types are out of date." >&2
        echo "Run scripts/generate-openapi.sh and commit the result." >&2
        git --no-pager diff --stat -- "$OPENAPI_DIR" "${TS_OUT_DIRS[@]}" >&2
        git ls-files --others --exclude-standard -- "$OPENAPI_DIR" "${TS_OUT_DIRS[@]}" >&2
        exit 1
    fi
    echo "OpenAPI spec and UI types are up to date."
fi
