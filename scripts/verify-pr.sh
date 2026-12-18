#!/usr/bin/env bash
# Local pre-push PR verification script (`pnpm verify:pr`).
#
# Runs the fast, zero-live-ops checks that mirror the blocking PR checks in CI:
#   1. Lint (`pnpm lint` / Biome)
#   2. Typecheck (`pnpm typecheck` across api, db, mcp, web baseline)
#   3. Web unit & contract tests (`pnpm --filter @gustale/web test`)
#   4. CI gate tests + `.github/workflows/ci.yml` YAML validation
#   5. Migration manifest + live-declared-changes binding validation
#   6. The design lane's raw-value guard + the guard's own test
#
# Optional flags:
#   --with-db-chain   Also run `bash scripts/ci-migration-chain.sh` against the
#                     local disposable test Postgres container.
#   --list            Print the steps that would run and exit 0.
#   -h, --help        Show this help text and exit 0.
set -euo pipefail

WITH_DB_CHAIN=0
LIST_ONLY=0

usage() {
  cat <<'EOF'
Usage: pnpm verify:pr [--with-db-chain] [--list] [-h|--help]

Runs local pre-push verification checks before opening or updating a PR:
  1. Lint               (pnpm lint)
  2. Typecheck          (pnpm typecheck)
  3. Web tests          (pnpm --filter @gustale/web test)
  4. CI gate & YAML     (.github/workflows/ci.yml + scripts/test-ci-gate.sh)
  5. Migration manifest (validate-migration-manifest.py + declared-changes)
  6. Design guard       (scripts/design/check-design-css.mjs + its own test)

Options:
  --with-db-chain  Also run bash scripts/ci-migration-chain.sh (throwaway DB)
  --list           Print the steps that will run and exit 0
  -h, --help       Show this help message and exit 0
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --with-db-chain)
      WITH_DB_CHAIN=1
      shift
      ;;
    --list)
      LIST_ONLY=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ "$LIST_ONLY" -eq 1 ]; then
  echo "1. lint: pnpm lint"
  echo "2. typecheck: pnpm typecheck"
  echo "3. web-tests: pnpm --filter @gustale/web test"
  echo "4. ci-gate: ci.yml YAML + bash scripts/test-ci-gate.sh"
  echo "5. migration-manifest: validate-migration-manifest.py + check-declared-changes-bind-to-files.py"
  echo "6. design-guard: node scripts/design/check-design-css.mjs + its own test"
  if [ "$WITH_DB_CHAIN" -eq 1 ]; then
    echo "7. db-chain: bash scripts/ci-migration-chain.sh"
  fi
  exit 0
fi

START_SECONDS="$SECONDS"

run_step() {
  local label="$1"
  shift
  echo ""
  echo "=== [verify:pr] ${label} ==="
  "$@"
}

run_step "1/6 Lint (Biome)" pnpm lint
run_step "2/6 Typecheck (workspace)" pnpm typecheck
run_step "3/6 Web tests" pnpm --filter @gustale/web test
run_step "4/6 CI workflow YAML & CI gate tests" bash -c '
  set -euo pipefail
  python3 -c "import yaml; yaml.safe_load(open(\".github/workflows/ci.yml\")); print(\"ci.yml YAML OK\")"
  bash scripts/test-ci-gate.sh
'
run_step "5/6 Migration manifest & declared-changes binding" bash -c '
  set -euo pipefail
  python3 scripts/validate-migration-manifest.py
  python3 scripts/check-declared-changes-bind-to-files.py
'
run_step "6/6 Design lane raw-value guard" bash -c '
  set -euo pipefail
  node scripts/design/check-design-css.mjs
  node scripts/design/test-design-css-guard.mjs
'

if [ "$WITH_DB_CHAIN" -eq 1 ]; then
  run_step "7/7 Throwaway CI migration chain" bash scripts/ci-migration-chain.sh
fi

ELAPSED="$((SECONDS - START_SECONDS))"
echo ""
echo "=== [verify:pr] ALL CHECKS PASSED (${ELAPSED}s) ==="
