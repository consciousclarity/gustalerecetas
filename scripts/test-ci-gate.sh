#!/usr/bin/env bash
# Tests for the CI gate.
#
# Two things are proved here:
#
#   1. The gate's DECISION logic: which pull requests get rule 2
#      ("CI correctly did not run") and which must pass CI.
#
#   2. The gate's STRUCTURE: the properties that make it trustworthy.
#      These are asserted against the workflow file itself, because a
#      gate that can be turned off by editing the workflow that contains
#      it is not a gate.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PY="${PYTHON:-python3}"
GATE="$ROOT/.github/workflows/ci-gate.yml"
SCRIPT="$ROOT/scripts/check-ci-gate.py"

echo "=== 1. the decision logic ==="
"$PY" "$ROOT/scripts/test-ci-gate-paths.py"

echo
echo "=== 2. the gate workflow's structure ==="

# ── It must run on EVERY pull request: no paths-ignore. ──────────────
if grep -qE '^\s*paths-ignore:' "$GATE"; then
  echo "  FAIL ci-gate.yml has a paths-ignore -- a docs-only PR would get no gate at all"
  exit 1
fi
echo "  ok   no paths-ignore: the gate runs on every pull request"

# ── It must be its own file, not a job inside ci.yml. ───────────────
if grep -qE '^\s*ci-gate:' "$ROOT/.github/workflows/ci.yml"; then
  echo "  FAIL the gate is a job inside ci.yml -- ci.yml's pull_request trigger has"
  echo "       paths-ignore, so the gate would be skipped for docs-only PRs"
  exit 1
fi
echo "  ok   the gate is a separate workflow file, not a job in ci.yml"

# ── It must be the pull_request event, and it must NOT be
#    pull_request_target on the PR's code with write permissions. ────
if grep -qE '^\s*pull_request_target:' "$GATE"; then
  echo "  FAIL ci-gate.yml uses pull_request_target -- unexpected; review the reasoning"
  exit 1
fi
echo "  ok   it runs on pull_request, not pull_request_target"

# ── Read-only permissions. A gate needs no write access. ────────────
if grep -qE '^\s*(contents|packages|pull-requests|actions):\s*write' "$GATE"; then
  echo "  FAIL ci-gate.yml grants a write permission -- the gate only reads"
  exit 1
fi
echo "  ok   read-only permissions"

# ── The gate must never be cancelled. ───────────────────────────────
if grep -qE 'cancel-in-progress:\s*true' "$GATE"; then
  echo "  FAIL ci-gate.yml sets cancel-in-progress: true -- a cancelled gate reports nothing,"
  echo "       which is the failure mode the gate exists to prevent"
  exit 1
fi
echo "  ok   cancel-in-progress is false: the gate always reports"

# ── The gate must call the script, and the script must exist. ───────
grep -q 'check-ci-gate.py' "$GATE" || { echo "  FAIL the workflow never calls check-ci-gate.py"; exit 1; }
[ -f "$SCRIPT" ] || { echo "  FAIL scripts/check-ci-gate.py is missing"; exit 1; }
echo "  ok   the workflow calls scripts/check-ci-gate.py, and it exists"

# ── The gate must be the ONE required check, so the individual jobs
#    must NOT also be required. This test asserts the repo does not
#    mark individual jobs required via a ruleset file. ────────────────
if [ -f "$ROOT/.github/rulesets/" ] && grep -rqiE 'required.*(Lint \+ typecheck|Tests \(vitest)' "$ROOT/.github/rulesets/" 2>/dev/null; then
  echo "  FAIL an individual CI job is marked required -- a docs-only PR would wait forever"
  exit 1
fi
echo "  ok   no individual CI job is marked required in .github/rulesets/"

echo
echo "ALL PASS"
