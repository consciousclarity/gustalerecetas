#!/usr/bin/env bash
# The regression test for the base-branch live-approval gate.
#
# WHAT THIS PROVES
# ----------------
# The live-approval gate decides whether a PR that touches the live
# database may be merged. The gate script lives in the repository, so
# the obvious attack is: a PR that touches db/migrations/ ALSO edits
# scripts/check-live-approval.sh in the same diff, weakening the rule
# that is supposed to judge it.
#
# That attack worked while the gate ran on `pull_request`, because
# `pull_request` checks out the PR's own code: CI ran the PR's
# weakened gate against the PR.
#
# The fix is `pull_request_target`, which runs the workflow from the
# BASE branch. This test asserts that structure is in place, and that
# the base branch's copy of the gate is what runs.
#
# The gate lives in its own workflow, live-approval.yml. It must never
# appear in ci.yml again: there it had to be skipped on `pull_request`
# runs, and GitHub reports a skipped job as SUCCESS, which satisfies a
# required status check of the same name.
#
# It is a STATIC test on the workflow definition — it cannot prove the
# runtime behaves, but it does prove the configuration that makes the
# runtime safe, and it fails loudly the moment someone moves the gate
# back onto `pull_request`.

set -uo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WF_DIR="$REPO_ROOT/.github/workflows"
CI_YML="$WF_DIR/ci.yml"
LIVE_YML="$WF_DIR/live-approval.yml"

PASS=0
FAIL=0

check() {
  local desc="$1"
  shift
  if "$@" >/dev/null 2>&1; then
    echo "  PASS: $desc"
    PASS=$((PASS + 1))
  else
    echo "  FAIL: $desc"
    FAIL=$((FAIL + 1))
  fi
}

# Run a python snippet against a workflow file; the snippet exits non-zero
# to fail the check.
py() {
  local file="$1" code="$2"
  python3 - "$file" "$WF_DIR" <<PY
import sys, glob, yaml
d = yaml.safe_load(open(sys.argv[1]))
on = d.get("on", d.get(True, {})) or {}
wf_dir = sys.argv[2]
$code
PY
}

echo "=== the base-branch live-approval gate ==="

# ── 1. The gate workflow fires on pull_request_target, and on
#       merge_group, and on NOTHING ELSE ─────────────────────────────
# On `pull_request` it would use the PR's own copy of the script, which
# is the whole vulnerability.
#
# `merge_group` IS allowed, and is REQUIRED. The `protect-main` ruleset
# requires the "Live approval gate" check, and a merge group is not a
# pull request: without a merge_group trigger the check is never
# reported on the group's commit, and the queue waits forever. That is
# the deadlock this file's sibling change exists to remove.
check "the gate workflow exists" test -f "$LIVE_YML"
check "the gate workflow triggers on pull_request_target and merge_group, and nothing else" \
  py "$LIVE_YML" 'raise SystemExit(0 if set(on) == {"pull_request_target", "merge_group"} else f"triggers: {list(on)}")'

# ── 1b. The merge_group trigger is the RIGHT KIND ───────────────────
# `checks_requested` is the only activity type the merge_group event
# has. A `merge_group` trigger with the wrong type never fires, and the
# queue deadlocks again -- silently, because the workflow looks fine.
check "the merge_group trigger asks for checks_requested" \
  py "$LIVE_YML" 'types = (on["merge_group"] or {}).get("types", [])
raise SystemExit(0 if types == ["checks_requested"] else f"merge_group types: {types}")'
check "the merge_group trigger targets main" \
  py "$LIVE_YML" 'branches = (on["merge_group"] or {}).get("branches", [])
raise SystemExit(0 if branches == ["main"] else f"merge_group branches: {branches}")'
check "the merge_group trigger has no path filter" \
  py "$LIVE_YML" 't = on["merge_group"] or {}
raise SystemExit(0 if not ({"paths", "paths-ignore"} & set(t)) else "the merge_group trigger is path-filtered")'

# ── 2. Applying or removing the label re-runs the gate ───────────────
check "the gate re-runs on labeled and unlabeled" \
  py "$LIVE_YML" 'types = (on["pull_request_target"] or {}).get("types", [])
raise SystemExit(0 if {"labeled", "unlabeled"} <= set(types) else f"types: {types}")'

# ── 3. The gate always runs: no path filter ─────────────────────────
# A required check that is filtered out never reports, and the PR waits
# forever.
check "the gate trigger has no path filter" \
  py "$LIVE_YML" 't = on["pull_request_target"] or {}
raise SystemExit(0 if not ({"paths", "paths-ignore"} & set(t)) else "the gate is path-filtered")'

# ── 4. Nothing else may produce a check named "Live approval gate" ───
# A skipped job reports SUCCESS and satisfies a required check of the
# same name. Only live-approval.yml may define a job with that name.
check "no other workflow has a job named 'Live approval gate'" \
  py "$LIVE_YML" 'bad = []
for f in glob.glob(wf_dir + "/*.yml") + glob.glob(wf_dir + "/*.yaml"):
    if f.endswith("/live-approval.yml"):
        continue
    w = yaml.safe_load(open(f)) or {}
    for jid, job in (w.get("jobs") or {}).items():
        if jid == "live-approval" or (job or {}).get("name") == "Live approval gate":
            bad.append(f"{f}:{jid}")
raise SystemExit(0 if not bad else f"also defined in {bad}")'

# ── 5. ci.yml never runs on pull_request_target ─────────────────────
# Its build and test jobs execute the PR's code; with a
# pull_request_target token that code would run privileged.
check "ci.yml does not trigger on pull_request_target" \
  py "$CI_YML" 'raise SystemExit(0 if "pull_request_target" not in on else "ci.yml runs on pull_request_target")'

# ── 6. The gate checks out the BASE, never the PR head ──────────────
check "the gate job checks out the base branch's code" \
  grep -q 'ref: ${{ github.event.pull_request.base.sha }}' "$LIVE_YML"
check "the gate job does NOT check out the PR head" \
  bash -c "! grep -qE 'ref: \\\$\{\{ github.event.pull_request.head.(sha|ref) \}\}' '$LIVE_YML'"

# ── 6b. THE MERGE-GROUP PATH CHECKS OUT main, NEVER THE GROUP ─────
#
# This is the load-bearing assertion of the whole merge-group change.
#
# A `merge_group` run uses the workflow file FROM THE GROUP'S COMMIT,
# and the group's commit contains the pull requests' code. Checking it
# out and running anything from it would execute untrusted code with
# the runner's token.
#
# `base_ref` is `refs/heads/main` -- the tip of the protected branch.
# `base_sha` is what the group was BUILT ON, which in a stacked queue
# is the PREVIOUS group's synthetic commit: that carries a previous
# pull request's code, so it is not a safe thing to run either.
#
# So: the group's head sha and head ref must appear NOWHERE as a
# checkout ref.
check "the merge-group path checks out the base REF" \
  grep -q 'ref: ${{ github.event.merge_group.base_ref }}' "$LIVE_YML"
check "the merge-group path does NOT check out the group's head commit" \
  bash -c "! grep -qE 'ref: \\\$\{\{ github.event.merge_group.head_(sha|ref) \}\}' '$LIVE_YML'"
check "the merge-group path does NOT check out the group's base commit" \
  bash -c "! grep -qE 'ref: \\\$\{\{ github.event.merge_group.base_sha \}\}' '$LIVE_YML'"
check "the merge-group path does NOT check out the group's ref" \
  bash -c "! grep -qE 'ref: \\\$\{\{ github.event.merge_group.head_ref \}\}' '$LIVE_YML'"

# ── 6c. THE TWO PATHS ARE STEPS, NOT TWO JOBS ──────────────────────
#
# A second job named "Live approval gate" would be a hole: GitHub
# reports a SKIPPED job as SUCCESS, and a skipped job satisfies a
# required check of the same name. So there must be EXACTLY ONE job
# with that name, and it must not have a job-level `if:` -- the two
# paths are chosen at STEP level, so the job always runs and its
# conclusion is always the verdict.
check "there is exactly ONE job named 'Live approval gate'" \
  py "$LIVE_YML" 'hits = []
for jid, job in (d.get("jobs") or {}).items():
    if jid == "live-approval" or (job or {}).get("name") == "Live approval gate":
        hits.append(jid)
raise SystemExit(0 if len(hits) == 1 else f"jobs: {hits}")'
check "the gate job has no job-level 'if:' (so it can never be skipped)" \
  py "$LIVE_YML" 'job = d["jobs"]["live-approval"]
raise SystemExit(0 if "if" not in job else "the job has a job-level if:")'
check "the gate job has steps for BOTH paths" \
  py "$LIVE_YML" 'steps = d["jobs"]["live-approval"].get("steps") or []
ifs = [str(s.get("if") or "") for s in steps]
want_pr = any("pull_request_target" in i for i in ifs)
want_mg = any("merge_group" in i for i in ifs)
raise SystemExit(0 if want_pr and want_mg else f"step ifs: {ifs}")'

# ── 6d. EVERY STEP IS CONDITIONED ON THE EVENT ─────────────────────
#
# A step with NO `if:` runs on BOTH paths.
#
# The pull-request-only test steps used to be unconditioned. On a
# merge-group run the pull-request checkout was skipped and the base
# checkout had not happened yet, so the tests ran in an EMPTY workspace,
# failed on a missing file, and blocked the queue with a failure that
# had nothing to do with the group.
#
# So every step in this job must carry an event condition. A step that
# belongs to one path and has no condition is a bug -- and a bug that
# reads as "the queue is broken" rather than "the workflow is wrong".
check "EVERY step in the gate job is conditioned on the event" \
  py "$LIVE_YML" 'steps = d["jobs"]["live-approval"].get("steps") or []
unconditioned = [str(s.get("name") or s.get("uses") or "?") for s in steps if not s.get("if")]
raise SystemExit(0 if not unconditioned else f"unconditioned steps: {unconditioned}")'

# ── 6e. THE MERGE-GROUP PATH ENFORCES THE INVARIANT ────────────────
#
# A `merge_group` run uses the workflow file FROM THE GROUP'S COMMIT.
# So the workflow that is running the merge-group path may be the
# group's own -- an edited one.
#
# The four files that decide the verdict are in GATED_PATHS, so an
# ordinary gated file: the group's bytes at each must be byte-identical
# to the bytes in an owner-approved pull request. The coverage check
# below enforces that.
#
# A group that edits the gate's workflow WITHOUT the owner's approval
# is blocked by the coverage check. A group that edits it WITH the
# owner's approval is ALLOWED -- and that is correct: the pull-request
# gate already demanded that approval before the pull request could
# enter the group, so the label IS the authorization. Blocking it on
# the queue path would deadlock the queue for a legitimate gate update.
#
# This asserts the script has the coverage machinery for it.
check "the merge-group gate compares covered files by CONTENT (blob), not by name" \
  grep -q 'git rev-parse --verify --quiet "${HEAD_SHA}:${gated_file}"' \
  "$REPO_ROOT/scripts/check-live-approval-merge-group.sh"
check "the merge-group gate compares each pull request's blob for the covered file" \
  grep -q 'git rev-parse --verify --quiet "${pr_head}:${gated_file}"' \
  "$REPO_ROOT/scripts/check-live-approval-merge-group.sh"

# ── 6e2. THE CHANGED FILES ARE NUL-DELIMITED ────────────────────────
#
# A git filename may contain a NEWLINE, and `git diff --name-only`
# shows such a path QUOTED -- `"scripts/gus-a\nxledger.sql"` -- which
# does NOT match the glob `scripts/gus-*ledger*.sql`, because the
# leading quote and the literal backslash-n are part of the string.
# A genuinely gated file would then be treated as NOT gated, and a
# change to the live ledger's scripts would sail through.
#
# `-z` emits the RAW bytes, NUL between records, with no quoting.
check "the pull-request gate reads the changed files NUL-delimited (-z)" \
  grep -q 'git diff --name-only -z --no-renames' "$REPO_ROOT/scripts/check-live-approval.sh"
check "the merge-group gate reads the changed files NUL-delimited (-z)" \
  grep -q 'git diff --name-only -z --no-renames' "$REPO_ROOT/scripts/check-live-approval-merge-group.sh"
check "the gates' changed-file list is a FILE, not a shell variable" \
  grep -q 'CHANGED_FILE=' "$REPO_ROOT/scripts/check-live-approval.sh"
check "the shared list reads NUL-delimited records" \
  grep -q 'read -r -d ""' "$REPO_ROOT/scripts/lib/live_gated_paths.sh"

# ── 6f. A GATED DELETION IS A STATE TOO ──────────────────────────────
#
# The coverage check used to SKIP a path the group did not have. So a
# pull request that changed a migration and a second pull request that
# DELETED it would leave the group without the file, the skip would
# hide it, and a gated deletion that no approved pull request
# accounted for would pass.
#
# The absence of a blob has to be recorded as a state -- `DELETED` --
# and matched, not skipped.
check "the merge-group gate records a deletion as a state, not as a skip" \
  grep -q 'group_blob="DELETED"' "$REPO_ROOT/scripts/check-live-approval-merge-group.sh"
check "the merge-group gate records a pull request's deletion too" \
  grep -q 'pr_blob="DELETED"' "$REPO_ROOT/scripts/check-live-approval-merge-group.sh"

# ── 6g. THE GATE'S OWN FILES ARE GATED PATHS ────────────────────────
# So a pull request that edits the gate needs the owner's label, which
# is what stops a group from carrying an unapproved gate edit.
check "the gate's own workflow is in the gated paths" \
  grep -q '"\.github/workflows/live-approval\.yml"' "$REPO_ROOT/scripts/lib/live_gated_paths.sh"
check "the merge-group gate script is in the gated paths" \
  grep -q '"scripts/check-live-approval-merge-group\.sh"' "$REPO_ROOT/scripts/lib/live_gated_paths.sh"
check "the shared gated-path list is in the gated paths" \
  grep -q '"scripts/lib/live_gated_paths\.sh"' "$REPO_ROOT/scripts/lib/live_gated_paths.sh"

# ── 7. The gate's permissions stay minimal ──────────────────────────
check "the gate workflow and job have no write permissions" \
  py "$LIVE_YML" 'perms = dict(d.get("permissions") or {})
perms.update(d["jobs"]["live-approval"].get("permissions") or {})
bad = {k: v for k, v in perms.items() if v not in ("read", "none")}
raise SystemExit(0 if perms and not bad else f"permissions: {perms}")'

# ── 8. The gate script is present and still demands label + owner ───
check "the gate script exists" test -f "$REPO_ROOT/scripts/check-live-approval.sh"
check "the gate still requires the approved-live label" \
  grep -q 'LABEL="approved-live"' "$REPO_ROOT/scripts/check-live-approval.sh"
check "the gate still requires the owner's actor" \
  grep -q 'OWNER="consciousclarity"' "$REPO_ROOT/scripts/check-live-approval.sh"

# ── 8b. THE MERGE-GROUP GATE EXISTS, AND IS GATED ITSELF ───────────
#
# The merge-group gate decides what the QUEUE will allow, so it is
# part of the gate in exactly the way the apply script is.
check "the merge-group gate script exists" \
  test -f "$REPO_ROOT/scripts/check-live-approval-merge-group.sh"
check "the merge-group gate's own tests exist" \
  test -f "$REPO_ROOT/scripts/test-live-approval-merge-group-gate.sh"
check "the shared gated-path list exists" \
  test -f "$REPO_ROOT/scripts/lib/live_gated_paths.sh"

# THE GATE HAS TO BE ABLE TO GATE ITSELF.
#
# On a `merge_group` run the workflow file comes from the GROUP's
# commit, not from main. So a pull request that edits
# `.github/workflows/live-approval.yml` would otherwise be able to
# decide the verdict of the very merge group that carries the edit --
# it could edit the workflow to always succeed, and the queue would
# merge it on the strength of its own edit.
#
# The fix is to put the workflow (and the merge-group script, and the
# shared list) into the gated paths, so that editing any of them
# needs the owner's label like every other live-surface change.
# ── 8c. THE TWO GATES READ THE SAME LIST ───────────────────────────
#
# Two copies of the gated-path list would drift, and drift in a safety
# gate fails OPEN: a change the pull-request gate stops could be
# waved through by the merge-group gate. So there is ONE list, and
# both gates source it.
check "the pull-request gate sources the shared gated-path list" \
  grep -q 'lib/live_gated_paths\.sh' "$REPO_ROOT/scripts/check-live-approval.sh"
check "the merge-group gate sources the shared gated-path list" \
  grep -q 'lib/live_gated_paths\.sh' "$REPO_ROOT/scripts/check-live-approval-merge-group.sh"
check "the pull-request gate no longer defines its own GATED_PATHS array" \
  bash -c "! grep -qE '^GATED_PATHS=\(' '$REPO_ROOT/scripts/check-live-approval.sh'"

# ── 9. Concurrency: PR runs never share a group with main's runs ─────
# With cancel-in-progress, a shared group lets PR activity cancel main's
# in-progress build and deploy.
#
# THE EVENT NAME IS PART OF THE KEY, so a pull-request run and a
# merge-group run can never cancel each other. Without it, the empty
# `github.event.pull_request.number` on a merge-group run would put
# every merge group into one shared group with the PR runs, and
# `cancel-in-progress` would let a PR's run cancel a group's run --
# leaving a required check unreported and the queue stuck.
check "the gate's concurrency group is keyed by PR number" \
  py "$LIVE_YML" 'g = str((d.get("concurrency") or {}).get("group", ""))
raise SystemExit(0 if "github.event.pull_request.number" in g and "github.ref" not in g else f"group: {g}")'
check "the gate's concurrency group is keyed by the EVENT NAME too" \
  py "$LIVE_YML" 'g = str((d.get("concurrency") or {}).get("group", ""))
raise SystemExit(0 if "github.event_name" in g else f"group: {g}")'
check "the gate's concurrency group falls back to the merge group's head" \
  py "$LIVE_YML" 'g = str((d.get("concurrency") or {}).get("group", ""))
raise SystemExit(0 if "github.event.merge_group.head_sha" in g else f"group: {g}")'
check "cancel-in-progress is NOT unconditional (a merge group must not be cancelled)" \
  py "$LIVE_YML" 'c = (d.get("concurrency") or {}).get("cancel-in-progress")
raise SystemExit(0 if c is not True else "cancel-in-progress is unconditionally true")'
check "ci.yml's concurrency group is keyed by event and PR number" \
  py "$CI_YML" 'g = str((d.get("concurrency") or {}).get("group", ""))
raise SystemExit(0 if "github.event_name" in g and "github.event.pull_request.number" in g else f"group: {g}")'

echo
echo "BASE_BRANCH_GATE: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ] || exit 1
echo "BASE_BRANCH_GATE_OK=1"
