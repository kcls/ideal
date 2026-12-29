#!/bin/bash
# Keep an Odo app's src/odo in step with odo-ui-shell's. Run it in the app.
#
#   scripts/sync-odo-core.sh <ref>          replace src/odo with the shell's at <ref>
#   scripts/sync-odo-core.sh --force <ref>  the same, even over changes made in the app
#   scripts/sync-odo-core.sh --check        exit 1 if src/odo isn't the shell's at the
#                                           commit in src/odo/VERSION, or the app lacks
#                                           something src/odo imports
#
# src/odo is the part of the shell apps never edit: odo-auth sign-in, the session and
# working location, permission checks, odo's API clients and types, and the pages and
# components built on them. Fixes are made in odo-ui-shell, released, then synced.
#
# <ref> is a shell release tag (vX.Y.Z) or commit, read from an odo-ui-shell checkout
# at $ODO_UI_SHELL_HOME, else ../odo-ui-shell beside this repository; never from that
# checkout's working tree. The app's copy is found as src/ui/*/src/odo; set
# ODO_CORE_DIR (relative to the repository root) when there is more than one. In odo-ui-shell itself, where src/odo is
# edited, --check only checks the shell has what src/odo imports.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SHELL_REPO="${ODO_UI_SHELL_HOME:-$ROOT/../odo-ui-shell}"
IN_SHELL=src/ui/shell/src/odo

die() {
    echo "$*" >&2
    exit 1
}

usage() {
    sed -n '2,8s/^# \{0,1\}//p' "${BASH_SOURCE[0]}" >&2
    exit 2
}

mode=sync
force=false
ref=""
while (($#)); do
    case "$1" in
        --check) mode=check ;;
        --force) force=true ;;
        -h | --help) usage ;;
        -*) usage ;;
        *)
            [[ -z "$ref" ]] || usage
            ref="$1"
            ;;
    esac
    shift
done
[[ "$mode" == check && -z "$ref" && "$force" == false ]] || [[ "$mode" == sync && -n "$ref" ]] || usage

git -C "$SHELL_REPO" rev-parse --git-dir >/dev/null 2>&1 ||
    die "No odo-ui-shell git checkout at $SHELL_REPO; set ODO_UI_SHELL_HOME."
is_shell=false
[[ "$(realpath "$ROOT")" == "$(realpath "$(git -C "$SHELL_REPO" rev-parse --show-toplevel)")" ]] && is_shell=true

if [[ -n "${ODO_CORE_DIR:-}" ]]; then
    core="$(cd "$ROOT" && realpath -m "$ODO_CORE_DIR")"
else
    shopt -s nullglob
    found=("$ROOT"/src/ui/*/src/odo)
    shopt -u nullglob
    ((${#found[@]} == 1)) || die "Expected one src/ui/*/src/odo in $ROOT, found ${#found[@]}; set ODO_CORE_DIR."
    core="${found[0]}"
fi
src="$(dirname "$core")"
package_json="$(dirname "$src")/package.json"
[[ -f "$package_json" ]] || die "No package.json at $package_json, beside $src."

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# extract <commit> <dir>: the shell's src/odo at <commit>, as <dir>.
extract() {
    git -C "$SHELL_REPO" cat-file -e "$1:$IN_SHELL" 2>/dev/null || die "odo-ui-shell at $1 has no $IN_SHELL."
    mkdir -p "$2"
    git -C "$SHELL_REPO" archive --format=tar "$1" "$IN_SHELL" | tar -x -C "$2" --strip-components=5
}

# differences <shell copy> <label>: what differs between it and the app's src/odo,
# VERSION aside; empty when nothing does.
differences() {
    local out status=0
    out="$(diff -rq -x VERSION "$1" "$core")" || status=$?
    ((status <= 1)) || die "Couldn't compare $core with odo-ui-shell's copy."
    out="${out//"$1"/$2}"
    printf '%s' "${out//"$core"/src/odo}"
}

# The commit the app's src/odo was synced from; empty if it never was.
synced_commit() {
    if [[ -f "$core/VERSION" ]]; then
        awk '$1 == "commit" { print $2 }' "$core/VERSION"
    fi
}

# Every module src/odo imports, one per line.
imported() {
    local out status=0
    out="$(grep -rhoE --include='*.ts' --include='*.tsx' '(from |import\(|import )"[^"]+"' "$core")" || status=$?
    ((status <= 1)) || die "Couldn't read $core."
    [[ -z "$out" ]] || sed -E 's/^[^"]*"([^"]+)"$/\1/' <<<"$out" | sort -u
}

# The app must have what src/odo imports from outside itself: shadcn's components
# and utilities under src/, and packages in package.json.
check_needs() {
    local spec rel name missing=()
    local -a specs
    mapfile -t specs < <(imported)
    ((${#specs[@]} > 0)) || die "Found no imports in $core."
    for spec in "${specs[@]}"; do
        case "$spec" in
            @/odo/* | ./* | ../*) ;;
            @/*)
                rel="${spec#@/}"
                [[ -e "$src/$rel.ts" || -e "$src/$rel.tsx" || -e "$src/$rel" ]] ||
                    missing+=("$spec (src/$rel.ts or .tsx)")
                ;;
            *)
                name="$(sed -E 's#^(@[^/]+/[^/]+|[^/]+).*$#\1#' <<<"$spec")"
                jq -e --arg n "$name" '(.dependencies // {}) + (.devDependencies // {}) | has($n)' "$package_json" >/dev/null ||
                    missing+=("package $name")
                ;;
        esac
    done
    if ((${#missing[@]})); then
        echo "src/odo needs what this app lacks:" >&2
        printf '  %s\n' "${missing[@]}" | sort -u >&2
        echo "Add them as odo-ui-shell has them (shadcn components, npm packages)." >&2
        exit 1
    fi
}

if [[ "$mode" == check ]]; then
    if $is_shell; then
        check_needs
        echo "This is odo-ui-shell, where src/odo is edited; it has everything src/odo imports."
        exit 0
    fi
    commit="$(synced_commit)"
    [[ -n "$commit" ]] || die "src/odo has never been synced (no src/odo/VERSION); run $0 <ref>."
    extract "$commit" "$tmp/synced"
    diffs="$(differences "$tmp/synced" "odo-ui-shell")"
    if [[ -n "$diffs" ]]; then
        echo "src/odo has changed since it was synced from odo-ui-shell $commit:" >&2
        echo "$diffs" >&2
        echo "Make the change in odo-ui-shell, release it, and sync." >&2
        exit 1
    fi
    check_needs
    echo "src/odo is odo-ui-shell's at $commit, and the app has what it imports."
    exit 0
fi

$is_shell && die "This is odo-ui-shell itself: src/odo is edited here, not synced."
commit="$(git -C "$SHELL_REPO" rev-parse --verify --quiet "$ref^{commit}")" ||
    die "odo-ui-shell has no $ref. Fetch it: git -C \"$SHELL_REPO\" fetch --tags"
extract "$commit" "$tmp/new"

# Changes made in the app belong in the shell, so don't overwrite them unasked.
old="$(synced_commit)"
if [[ -d "$core" ]] && ! $force; then
    if [[ -n "$old" ]]; then
        extract "$old" "$tmp/old"
        diffs="$(differences "$tmp/old" "odo-ui-shell")"
        what="odo-ui-shell $old, which it was synced from"
    else
        diffs="$(differences "$tmp/new" "odo-ui-shell")"
        what="odo-ui-shell $ref, and has never been synced"
    fi
    if [[ -n "$diffs" ]]; then
        echo "src/odo differs from $what:" >&2
        echo "$diffs" >&2
        echo "Those changes belong in odo-ui-shell; --force replaces them." >&2
        exit 1
    fi
fi

rm -rf "$core"
mkdir -p "$core"
cp -R "$tmp/new/." "$core/"
{
    echo "# odo-ui-shell's src/odo, copied by scripts/sync-odo-core.sh. Don't edit this"
    echo "# folder: change odo-ui-shell, release it, and sync again."
    echo "ref $ref"
    echo "commit $commit"
} >"$core/VERSION"
echo "Synced src/odo to odo-ui-shell $ref ($commit)."
if [[ -n "$old" && "$old" != "$commit" ]]; then
    git -C "$SHELL_REPO" --no-pager diff --stat "$old" "$commit" -- "$IN_SHELL"
fi
check_needs
