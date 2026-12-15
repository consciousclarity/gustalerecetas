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
#
# THE GATE IS NOW THE LAST JOB OF ci.yml
# --------------------------------------
# It used to be a separate workflow file that POLLED the Actions API for
# up to eight minutes, waiting for ci.yml's run to finish. That failed
# the way it always fails: PR CI routinely takes seven to nine minutes,
# so the wait expired DURING a normal run and the gate reported red for
# a pull request whose CI then went green.
#
# The gate is now a job OF ci.yml, so GitHub guarantees every job it
# `needs` has concluded before it starts. Nothing to wait for, so
# nothing to poll, and no deadline that can expire during a healthy run.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PY="${PYTHON:-python3}"
CI="$ROOT/.github/workflows/ci.yml"
SCRIPT="$ROOT/scripts/check-ci-gate.py"

echo "=== 1. the decision logic ==="
"$PY" "$ROOT/scripts/test-ci-gate-paths.py"

echo
echo "=== 2. the gate's structure inside ci.yml ==="

# ── The gate must be a job of ci.yml. ──────────────────────────────
if ! grep -qE '^\s*ci-gate:' "$CI"; then
  echo "  FAIL the gate is not a job of ci.yml"
  exit 1
fi
echo "  ok   the gate is a job inside ci.yml"

# ── ci.yml must NOT skip itself for pull requests. ─────────────────
# The whole point of moving the gate inside ci.yml is that ci.yml must
# always start. If ci.yml has a paths-ignore on pull_request, a
# docs-only PR produces NO run, and the required check is reported as
# "Expected -- Waiting for status to be reported" forever.
if awk '/^  pull_request:/{f=1;next} /^  [a-z_]+:/{f=0} f' "$CI" | grep -qE '^\s*paths-ignore:'; then
  echo "  FAIL ci.yml's pull_request trigger has a paths-ignore -- a docs-only PR"
  echo "       would get no CI run at all, and the gate would never be reported"
  exit 1
fi
echo "  ok   ci.yml's pull_request trigger has no paths-ignore"

# ── The gate must be the LAST job: it starts only after every job it
#    needs has concluded, and it must come after the jobs it judges. ─
GATE_LINE=$(grep -nE '^\s*ci-gate:$' "$CI" | cut -d: -f1)
LAST_JOB=$(grep -nE '^  [a-z0-9_-]+:$' "$CI" | tail -1 | cut -d: -f1)
if [ "$GATE_LINE" != "$LAST_JOB" ]; then
  echo "  FAIL the gate job is at line $GATE_LINE but the last job is at $LAST_JOB"
  echo "       -- the gate must be last, so it runs after every job it judges"
  exit 1
fi
echo "  ok   the gate is the last job in ci.yml"

# ── The gate must name itself exactly "CI gate". ──────────────────
# That string is the required status check in the branch protection
# rule. Renaming the job would leave every open PR waiting on a check
# that will never be reported.
if ! grep -qE '^\s*name:\s*CI gate\s*$' "$CI"; then
  echo "  FAIL no job is named exactly 'CI gate' -- that is the required check name"
  exit 1
fi
echo "  ok   the job is named exactly 'CI gate'"

# ── The gate must run on always(). ────────────────────────────────
# Without it, a FAILED job would skip the gate, and a skipped required
# check is reported as "Expected -- Waiting for status to be reported":
# the exact state the gate exists to prevent.
#
# The condition is `always() && github.event_name == 'pull_request'`.
# Both halves are required and the ORDER matters:
#   * `always()` FIRST -- GitHub evaluates the condition left to
#     right, and `always()` is what stops a FAILED upstream job from
#     skipping the gate. Without it a failed job skips the gate, and
#     a skipped required check reports nothing.
#   * the event check SECOND -- the gate judges a PULL REQUEST. On a
#     push to main there is no PR, the number argument becomes 0, the
#     script asks GitHub for pull request #0, gets a 404, and FAILS.
#     That is what turned every merge to main red.
if ! awk '/^\s*ci-gate:/{f=1} f && /^\s*if:\s*always\(\) && (\(github\.event_name == .pull_request. \|\| github\.event_name == .merge_group.\)|github\.event_name == .pull_request.)\s*$/{found=1} f && /^\s*steps:/{exit} END{exit found?0:1}' "$CI"; then
  echo "  FAIL the gate job does not run on always() && pull_request/merge_group -- a failed"
  echo "       job would skip it, and a push would ask for PR #0 and fail"
  exit 1
fi
echo "  ok   the gate runs on always() && pull_request: it reports when a job"
echo "       failed, and it does not run on a push"

# ── The gate must depend on every work job. ───────────────────────
GATE_BLOCK=$(awk '/^\s*ci-gate:$/{f=1} f{print} f && /^\s*steps:$/{exit}' "$CI")
NEEDS=$(echo "$GATE_BLOCK" | grep -oE 'needs:\s*\[.*\]' | head -1)
for job in lint test a11y build build-web; do
  if ! echo "$NEEDS" | grep -q "$job"; then
    echo "  FAIL the gate does not need '$job' -- it would judge that job before it ran"
    exit 1
  fi
done
echo "  ok   the gate needs every work job: $NEEDS"

# ── The gate must NOT need `deploy`. ──────────────────────────────
# `deploy` only runs on a push to main; on a pull request it is
# skipped. Needing it would make the gate wait for a job that will
# never run.
if echo "$NEEDS" | grep -q 'deploy'; then
  echo "  FAIL the gate needs 'deploy' -- that job is skipped on pull requests"
  exit 1
fi
echo "  ok   the gate does not need 'deploy'"

# ── There must be NO separate polling gate workflow. ──────────────
if [ -f "$ROOT/.github/workflows/ci-gate.yml" ]; then
  echo "  FAIL .github/workflows/ci-gate.yml still exists -- the polling gate is gone"
  exit 1
fi
echo "  ok   there is no separate polling gate workflow"

# ── Nothing in the GATE may poll. ─────────────────────────────────
# The whole point of the rebuild: the gate reads a FINISHED run once.
# A sleep loop is the bug this PR exists to remove.
#
# The check is scoped to the gate's own script and to the gate's job
# block. The deploy job's SSH steps sleep while they wait for a
# container to come up, and that has nothing to do with the gate.
if grep -nE '\bsleep\b|time\.sleep|CI_GATE_WAIT_SECONDS' "$SCRIPT" 2>/dev/null | grep -v ':[[:space:]]*#'; then
  echo "  FAIL the gate script still sleeps or waits -- it must read the finished run once"
  exit 1
fi
if echo "$GATE_BLOCK" | grep -nE '\bsleep\b|CI_GATE_WAIT_SECONDS' | grep -v ':#'; then
  echo "  FAIL the gate job still sleeps or waits -- it must read the finished run once"
  exit 1
fi
echo "  ok   the gate never sleeps: it reads the finished run once"

# ── The gate must call the script, and the script must exist. ───────
grep -q 'check-ci-gate.py' "$CI" || { echo "  FAIL ci.yml never calls check-ci-gate.py"; exit 1; }
[ -f "$SCRIPT" ] || { echo "  FAIL scripts/check-ci-gate.py is missing"; exit 1; }
echo "  ok   ci.yml calls scripts/check-ci-gate.py, and it exists"

# ── The gate itself must need no write access. ────────────────────
# The gate only READS the pull request and the workflow run.
#
# The workflow as a whole DOES need `packages: write`: the Docker build
# jobs push images to ghcr.io, and the deploy job needs to read them.
# So this check is scoped to the gate's own job block, not to the
# workflow's top-level `permissions`.
if echo "$GATE_BLOCK" | grep -qE '^\s*(permissions|contents|packages|pull-requests|actions):\s*write'; then
  echo "  FAIL the gate job grants a write permission -- the gate only reads"
  exit 1
fi
echo "  ok   the gate job grants itself no write permission"

# The gate's step must not be given a write-scoped token beyond what
# the workflow already has, and it must not push anything.
if echo "$GATE_BLOCK" | grep -qE 'git push|gh release|gh pr merge|--admin'; then
  echo "  FAIL the gate job writes to GitHub -- the gate only reads"
  exit 1
fi
echo "  ok   the gate job only reads"

# ── The gate must be the ONE required check, so the individual jobs
#    must NOT also be required. This test asserts the repo does not
#    mark individual jobs required via a ruleset file. ────────────────
if [ -d "$ROOT/.github/rulesets/" ] && grep -rqiE 'required.*(Lint \+ typecheck|Tests \(vitest)' "$ROOT/.github/rulesets/" 2>/dev/null; then
  echo "  FAIL an individual CI job is marked required -- a docs-only PR would wait forever"
  exit 1
fi
echo "  ok   no individual CI job is marked required in .github/rulesets/"

echo
echo "ALL PASS"
