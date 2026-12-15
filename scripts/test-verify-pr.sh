#!/usr/bin/env bash
# Tests for scripts/verify-pr.sh and the root `pnpm verify:pr` script (#492).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

pass=0
fail=0

ok() {
  echo "  ok   $1"
  pass=$((pass + 1))
}

bad() {
  echo "  FAIL $1" >&2
  fail=$((fail + 1))
}

echo "=== scripts/verify-pr.sh tests ==="

if bash -n scripts/verify-pr.sh; then
  ok "scripts/verify-pr.sh passes bash -n syntax check"
else
  bad "scripts/verify-pr.sh has a syntax error"
fi

if [ -x scripts/verify-pr.sh ]; then
  ok "scripts/verify-pr.sh is executable"
else
  bad "scripts/verify-pr.sh is not executable"
fi

if node -e 'const p = JSON.parse(require("node:fs").readFileSync("package.json", "utf8")); process.exit(p.scripts && p.scripts["verify:pr"] === "bash scripts/verify-pr.sh" ? 0 : 1);'; then
  ok "package.json defines verify:pr -> bash scripts/verify-pr.sh"
else
  bad "package.json is missing verify:pr script"
fi

if bash scripts/verify-pr.sh --help >/dev/null; then
  ok "--help exits 0"
else
  bad "--help failed"
fi

list_out="$(bash scripts/verify-pr.sh --list)"
for expected in "lint:" "typecheck:" "web-tests:" "ci-gate:" "migration-manifest:"; do
  if printf '%s\n' "$list_out" | grep -q "$expected"; then
    ok "--list includes ${expected}"
  else
    bad "--list missing ${expected}"
  fi
done

list_db_out="$(bash scripts/verify-pr.sh --with-db-chain --list)"
if printf '%s\n' "$list_db_out" | grep -q "db-chain:"; then
  ok "--with-db-chain --list includes db-chain"
else
  bad "--with-db-chain --list missing db-chain"
fi

if bash scripts/verify-pr.sh --not-a-real-flag >/dev/null 2>&1; then
  bad "unknown flag unexpectedly succeeded"
else
  ok "unknown flag fails closed with non-zero exit"
fi

echo ""
if [ "$fail" -eq 0 ]; then
  echo "ALL PASS (${pass} checks)"
  exit 0
else
  echo "FAILED (${fail} failed, ${pass} passed)" >&2
  exit 1
fi
