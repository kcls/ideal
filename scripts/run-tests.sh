#!/bin/bash
# Run IdeaL's test suites.
#
#   scripts/run-tests.sh --unit                 # Rust unit tests and clippy
#   scripts/run-tests.sh --ui                   # both UIs' unit tests, the current one's lint
#   scripts/run-tests.sh --db --integration     # the cluster suites
#   scripts/run-tests.sh --e2e                  # UI smoke tests (cluster)
#   scripts/run-tests.sh --all
#
# The database suite reads its connection from the ideal-api secret
# (service-map.yaml); PG* variables override it. The integration suite runs
# against the dev cluster: IDEAL_URL, ODO_AUTH_URL and GATEWAY_URL override
# its endpoints (tests/integration/src/lib.rs). The e2e suite drives the UI
# through the gateway; BASE_URL overrides it (tests/e2e/playwright.config.ts).

set -e

RUN_DB=false
RUN_INTEGRATION=false
RUN_UNIT=false
RUN_UI=false
RUN_E2E=false

YELLOW='\033[1;33m'
GREEN='\033[0;32m'
NC='\033[0m'

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

source "$SCRIPT_DIR/lib/odo-home.sh"

print_section() {
    echo
    echo -e "${YELLOW}>>> $1${NC}"
    echo
}

run_unit_tests() {
    print_section "Running Rust unit tests and clippy"
    cd "$PROJECT_ROOT/src/rust/ideal"
    cargo clippy --all-targets -- -D warnings
    cargo test
    cd "$PROJECT_ROOT/tests/integration"
    cargo clippy --tests -- -D warnings
    echo "Rust unit tests passed"
}

run_pgtap_tests() {
    print_section "Running pgTAP tests"
    ODO_PROJECT_ROOT="$PROJECT_ROOT" "$ODO_HOME/scripts/run-db-tests.sh"
    echo "pgTAP tests passed"
}

run_integration_tests() {
    print_section "Running IdeaL integration tests"
    cd "$PROJECT_ROOT/tests/integration"
    cargo test
    echo "Integration tests passed"
}

run_ui_tests() {
    print_section "Running the UI's lint and unit tests"
    cd "$PROJECT_ROOT/src/ui/ideal"
    [[ -d node_modules ]] || npm ci
    npm run lint
    npx vitest run
    echo "UI tests passed"

    print_section "Running the next UI's typecheck and unit tests"
    cd "$PROJECT_ROOT/src/ui/ideal-next"
    [[ -d node_modules ]] || npm ci
    npm run typecheck
    npx vitest run
    echo "Next UI tests passed"
}

run_e2e_tests() {
    print_section "Running UI smoke tests"
    cd "$PROJECT_ROOT/tests/e2e"
    [[ -d node_modules ]] || npm ci
    npx playwright test
    echo "UI smoke tests passed"
}

usage() {
    echo "Usage: $0 [--db] [--integration] [--unit] [--ui] [--e2e] [--all]"
    echo
    echo "  --db           pgTAP database tests"
    echo "  --integration  Rust integration tests (against the cluster)"
    echo "  --unit         Rust unit tests and clippy"
    echo "  --ui           both UIs' unit tests, the current one's lint"
    echo "  --e2e          UI smoke tests (against the cluster)"
    echo "  --all          every suite above"
    echo "  --help, -h     this help"
}

if [[ $# -eq 0 ]]; then
    usage
    exit 1
fi

while [[ $# -gt 0 ]]; do
    case $1 in
        --db) RUN_DB=true ;;
        --integration) RUN_INTEGRATION=true ;;
        --unit) RUN_UNIT=true ;;
        --ui) RUN_UI=true ;;
        --e2e) RUN_E2E=true ;;
        --all)
            RUN_DB=true; RUN_INTEGRATION=true; RUN_UNIT=true
            RUN_UI=true; RUN_E2E=true ;;
        --help|-h) usage; exit 0 ;;
        *) echo "Unknown option: $1"; usage; exit 1 ;;
    esac
    shift
done

# Plain ifs rather than `cond && suite`: set -e is easy to lose in an
# && list, and a failed suite must fail the script.
ran=()
if [[ "$RUN_UNIT" == true ]]; then run_unit_tests; ran+=("unit"); fi
if [[ "$RUN_DB" == true ]]; then run_pgtap_tests; ran+=("database"); fi
if [[ "$RUN_INTEGRATION" == true ]]; then run_integration_tests; ran+=("integration"); fi
if [[ "$RUN_UI" == true ]]; then run_ui_tests; ran+=("ui"); fi
if [[ "$RUN_E2E" == true ]]; then run_e2e_tests; ran+=("e2e"); fi
print_section "All selected tests passed"
echo -e "${GREEN}Completed: ${ran[*]}${NC}"
