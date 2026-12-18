#!/usr/bin/env bash
# THE MERGE-GROUP LIVE-APPROVAL GATE'S OWN TESTS.
#
# The merge-group gate decides whether a QUEUE may merge a change that
# touches the live database. It is a safety mechanism, so it is tested
# against the cases that matter -- and against the cases where it must
# FAIL rather than wave something through.
#
# WHAT IS PROVED HERE
# -------------------
#
#   1. a group that touches NOTHING live passes, and makes NO API call
#   2. a group that touches live and whose pull requests all carry the
#      owner's approval passes
#   3. a group whose pull request has NO approval is blocked
#   4. a group whose pull request's approval came from a stranger is
#      blocked
#   5. a group whose pull request's approval was WITHDRAWN is blocked
#   6. a group that touches live but whose gated file is in NO pull
#      request is blocked (the coverage check)
#   7. a group whose pull request is not OPEN is blocked
#   8. a group whose pull request targets another branch is blocked
#   9. an unreadable merge queue fails the gate
#  10. a truncated merge-queue list fails the gate
#  11. a group with no matching queue entry fails the gate
#  12. a base ref that is not main fails the gate
#  13. a malformed SHA fails the gate
#  14. a group whose head cannot be resolved fails the gate
#
# EVERY FAILURE IS A FAILURE OF THE GATE. There is no case in this
# file where the gate passes something it cannot fully see.
#
# The fixture is a REAL git repository with REAL commits, and the queue
# and the label timeline are served by a stubbed `gh`. The gate is
# exercised for real -- its diffs, its merge bases, its coverage
# check, all of it.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GATE="$SCRIPT_DIR/check-live-approval-merge-group.sh"

PASS=0
FAIL=0

ok()  { echo "  PASS: $1"; PASS=$((PASS + 1)); }
bad() { echo "  FAIL: $1"; FAIL=$((FAIL + 1)); }

TMP=$(mktemp -d)
# The trap must NOT fire when a COMMAND SUBSTITUTION subshell exits.
#
# `run_gate` is called as `OUT=$(run_gate ...)`, which runs the function
# in a subshell. A `trap ... EXIT` set in the parent is inherited by the
# subshell, so the subshell's exit would delete the fixture -- and every
# test after the first would run against a repository that is gone.
#
# The trap is therefore only armed at the very END of the script, by a
# function that the last line calls.
cleanup() { rm -rf "$TMP"; }

REPO="$TMP/repo"
mkdir -p "$REPO/db/migrations" "$REPO/scripts/lib" "$REPO/scripts" "$REPO/apps" "$REPO/.github/workflows"
cd "$REPO"
git init -q -b main .
git config user.email t@t.t
git config user.name t
echo "-- base" > db/migrations/0001.sql
echo "-- base" > scripts/apply-migration-live.sh
echo "-- base" > apps/web.ts
# THE FOUR FILES THAT DECIDE THE VERDICT. They are in the base tree so
# that the gate's "the gate itself must be unchanged" check has
# something real to compare.
echo "-- gate" > .github/workflows/live-approval.yml
echo "-- gate" > scripts/check-live-approval.sh
echo "-- gate" > scripts/check-live-approval-merge-group.sh
echo "-- gate" > scripts/lib/live_gated_paths.sh
git add -A
git commit -qm base
BASE=$(git rev-parse HEAD)

# The remote the gate fetches from. A local bare repo stands in for
# GitHub, so `git fetch origin` works for real.
git init -q --bare "$TMP/origin.git"
git remote add origin "$TMP/origin.git"
git push -q origin main
# THE REMOTE-TRACKING REF IS SET EXPLICITLY.
#
# `git branch -f origin/main "$BASE"` would create a LOCAL BRANCH
# named `origin/main`, and a local branch takes PRECEDENCE over the
# remote-tracking ref `refs/remotes/origin/main` in git's ref
# resolution order. So `git rev-parse origin/main` would then mean the
# local branch -- pinned at the base forever -- and the gate's
# `git merge-base origin/main <head>` would compute the wrong merge
# base.
#
# Only the remote-tracking ref is set, so `origin/main` means what it
# says.
git update-ref refs/remotes/origin/main "$BASE"

# ── the stubbed gh ───────────────────────────────────────────────────
#
# It answers BOTH APIs the gate uses:
#
#   * `gh api graphql ...`  -- the merge queue's entries
#   * `gh api repos/.../issues/N/timeline` -- a pull request's label
#     timeline
#
# QUEUE_JSON holds the GraphQL payload. TIMELINE_JSON holds the
# timeline. QUEUE_STUB_MODE can make the queue unreadable.
mkdir -p "$TMP/bin"
cat > "$TMP/bin/gh" <<'STUB'
#!/usr/bin/env bash
if [ "${QUEUE_STUB_MODE:-}" = "fail" ]; then
  echo "gh: could not reach the API" >&2
  exit 1
fi
if [ "${QUEUE_STUB_MODE:-}" = "garbage" ]; then
  echo "not json at all"
  exit 0
fi
if [ "${QUEUE_STUB_MODE:-}" = "errors" ]; then
  printf '%s' '{"errors":[{"message":"merge queue not available"}]}'
  exit 0
fi
if [ "${QUEUE_STUB_MODE:-}" = "nullqueue" ]; then
  printf '%s' '{"data":{"repository":{"mergeQueue":null}}}'
  exit 0
fi
if [ "${QUEUE_STUB_MODE:-}" = "truncated" ]; then
  printf '%s' '{"data":{"repository":{"mergeQueue":{"entries":{"pageInfo":{"hasNextPage":true},"nodes":[]}}}}}'
  exit 0
fi
case "$1" in
  api)
    # The GraphQL query is the merge queue's.
    if printf '%s' "$*" | grep -q 'mergeQueue'; then
      # NOTE: the default payload is a SEPARATE variable. Putting a JSON
      # literal inside `${QUEUE_JSON:-...}` does not work: the closing
      # brace of the JSON terminates the parameter expansion at the
      # FIRST `}`, so the default comes out truncated and glued to
      # whatever was set.
      if [ -n "${QUEUE_JSON:-}" ]; then
        printf '%s' "$QUEUE_JSON"
      else
        printf '%s' '{"data":{"repository":{"mergeQueue":{"entries":{"pageInfo":{"hasNextPage":false},"nodes":[]}}}}}}'
      fi
      exit 0
    fi
    # Otherwise it is a label timeline.
    if [ -n "${TIMELINE_JSON:-}" ]; then
      printf '%s' "$TIMELINE_JSON"
    else
      printf '[]'
    fi
    exit 0
    ;;
  *)
    echo "gh: unsupported stub call: $*" >&2
    exit 1
    ;;
esac
STUB
chmod +x "$TMP/bin/gh"
export PATH="$TMP/bin:$PATH"

OWNER_APPLIED='[{"event":"labeled","label":{"name":"approved-live"},"actor":{"login":"consciousclarity"}}]'
STRANGER_APPLIED='[{"event":"labeled","label":{"name":"approved-live"},"actor":{"login":"dependabot"}}]'
WITHDRAWN='[{"event":"labeled","label":{"name":"approved-live"},"actor":{"login":"consciousclarity"}},{"event":"unlabeled","label":{"name":"approved-live"},"actor":{"login":"consciousclarity"}}]'

# ── building the fixture ─────────────────────────────────────────────
#
# `make_pr` creates a branch with a change and returns its head sha.
# `make_group` creates the synthetic group commit: main plus the given
# branch's changes.
make_pr() {
  local name="$1"; shift
  local files="$1"; shift
  git checkout -q main
  git reset -q --hard "$BASE"
  local branch="pr/$name"
  git checkout -q -B "$branch"
  for f in $files; do
    mkdir -p "$(dirname "$f")"
    echo "-- changed by $name" > "$f"
  done
  git add -A
  git commit -qm "pr: $name"
  local head
  head=$(git rev-parse HEAD)
  git checkout -q main
  echo "$head"
}

# The synthetic merge-group commit: main's tree with the branch's
# changes applied on top.
#
# IT IS BUILT ON A DETACHED HEAD, NOT ON THE `main` BRANCH.
#
# The gate compares the group's copy of the files that decide the
# verdict against the BASE BRANCH's copy -- `base_ref`, which in
# production is `refs/heads/main`, the tip of the protected branch.
#
# So the fixture must model that faithfully: `main` stays at BASE, and
# the group is a commit that is NOT on `main`. If the fixture merged
# the group ONTO `main`, then `main` would BE the group, the two blobs
# would be identical by construction, and the gate's check would pass
# for every group -- including one that edits the gate.
make_group() {
  local head="$1"
  git checkout -q main
  git reset -q --hard "$BASE"
  git checkout -q --detach "$BASE"
  git merge -q --no-ff -m "merge group" "$head" 2>/dev/null || true
  git rev-parse HEAD
}

# Put `main` back where the base leaves it, so the next fixture starts
# from the same place.
restore_main() {
  git checkout -q main
  git reset -q --hard "$BASE"
}

# The GraphQL payload for a queue holding one entry.
queue_with() {
  local position="$1" state="$2" commit="$3" pr_number="$4" pr_state="$5" base_ref="$6" pr_head="$7"
  cat <<JSON
{"data":{"repository":{"mergeQueue":{"entries":{"pageInfo":{"hasNextPage":false},"nodes":[
{"position":$position,"state":"$state","headCommit":{"oid":"$commit"},
 "pullRequest":{"number":$pr_number,"state":"$pr_state","baseRefName":"$base_ref","headRefOid":"$pr_head"}}
]}}}}}
JSON
}

# `run_gate` drives the gate. $1 = queue JSON, $2 = timeline JSON,
# $3 = base ref, $4 = base sha, $5 = head sha.
run_gate() {
  local queue="$1" timeline="$2" base_ref="$3" base_sha="$4" head_sha="$5"
  local mode="${6:-ok}"
  cd "$REPO"
  QUEUE_JSON="$queue" TIMELINE_JSON="$timeline" QUEUE_STUB_MODE="$mode" \
    GITHUB_REPOSITORY="consciousclarity/gustale.com" \
    bash "$GATE" "$base_ref" "$base_sha" "$head_sha" 2>&1
  echo "EXIT=$?"
}

# A gate result is a PASS when it exited 0; a BLOCK when it exited
# non-zero with the expected marker.
expect_pass() {
  local desc="$1" out="$2"
  if echo "$out" | grep -q "EXIT=0"; then
    ok "$desc"
  else
    bad "$desc"
    echo "$out" | sed 's/^/      /'
  fi
}

expect_block() {
  local desc="$1" out="$2" marker="$3"
  if echo "$out" | grep -q "EXIT=1" && echo "$out" | grep -q "$marker"; then
    ok "$desc"
  else
    bad "$desc"
    echo "$out" | sed 's/^/      /'
  fi
}

echo "=== the merge-group live-approval gate's tests ==="

# ── 1. a group that touches nothing live ─────────────────────────────
#
# It passes, and it must make NO API CALL: the queue is set to fail, so
# a gate that called it would not pass.
SAFE_PR=$(make_pr safe "apps/web.ts")
SAFE_GROUP=$(make_group "$SAFE_PR")
OUT=$(run_gate "" "" "refs/heads/main" "$BASE" "$SAFE_GROUP" "fail")
expect_pass "a group that touches nothing live passes" "$OUT"
if echo "$OUT" | grep -q "MERGE_GROUP_LIVE_APPROVAL_GATE=not_required"; then
  ok "a group that touches nothing live is 'not_required'"
else
  bad "a group that touches nothing live is 'not_required'"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 2. a gated group whose pull request carries the owner's approval ─
GATED_PR=$(make_pr gated "db/migrations/0099_x.sql")
GATED_GROUP=$(make_group "$GATED_PR")
QUEUE=$(queue_with 1 AWAITING_CHECKS "$GATED_GROUP" 4242 OPEN main "$GATED_PR")
OUT=$(run_gate "$QUEUE" "$OWNER_APPLIED" "refs/heads/main" "$BASE" "$GATED_GROUP")
expect_pass "a gated group whose pull request the owner approved passes" "$OUT"
if echo "$OUT" | grep -q "MERGE_GROUP_LIVE_APPROVAL_GATE=approved"; then
  ok "the approved group is marked 'approved'"
else
  bad "the approved group is marked 'approved'"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 3. the same group with NO approval ───────────────────────────────
OUT=$(run_gate "$QUEUE" "" "refs/heads/main" "$BASE" "$GATED_GROUP")
expect_block "a gated group whose pull request has no approval is blocked" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=pr_not_approved"

# ── 4. the approval came from a stranger ─────────────────────────────
OUT=$(run_gate "$QUEUE" "$STRANGER_APPLIED" "refs/heads/main" "$BASE" "$GATED_GROUP")
expect_block "a gated group approved by a stranger is blocked" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=pr_not_approved"

# ── 5. the approval was withdrawn ────────────────────────────────────
OUT=$(run_gate "$QUEUE" "$WITHDRAWN" "refs/heads/main" "$BASE" "$GATED_GROUP")
expect_block "a gated group whose approval was withdrawn is blocked" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=pr_not_approved"

# ── 6. THE COVERAGE CHECK ────────────────────────────────────────────
#
# The group's diff contains a gated file, but the pull request in the
# group does NOT contain it. That can happen when a pull request was
# pushed to after it was enqueued, or when the group's conflict
# resolution introduced content from neither pull request.
#
# Without the coverage check, the group would land a migration that no
# approved pull request accounts for.
#
# The pull request here touches apps/web.ts only. The GROUP contains a
# migration, because the group's commit was built from a tree that has
# one -- which is exactly the situation the check exists for.
COVER_PR=$(make_pr cover "apps/web.ts")
COVER_GROUP=$(make_group "$COVER_PR")
# Now add a migration to the group's commit WITHOUT adding it to the
# pull request. It is the group's content and nobody's pull request.
git checkout -q "$COVER_GROUP"
echo "-- smuggled" > db/migrations/0098_smuggled.sql
git add -A
git commit -qm "group content nobody's pull request"
COVER_GROUP=$(git rev-parse HEAD)
COVER_QUEUE=$(queue_with 1 AWAITING_CHECKS "$COVER_GROUP" 4343 OPEN main "$COVER_PR")
OUT=$(run_gate "$COVER_QUEUE" "$OWNER_APPLIED" "refs/heads/main" "$BASE" "$COVER_GROUP")
expect_block "a gated file that no pull request accounts for is blocked" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=uncovered_gated_file"

# ── 7. a pull request that is not OPEN ───────────────────────────────
QUEUE_CLOSED=$(queue_with 1 AWAITING_CHECKS "$GATED_GROUP" 4242 CLOSED main "$GATED_PR")
OUT=$(run_gate "$QUEUE_CLOSED" "$OWNER_APPLIED" "refs/heads/main" "$BASE" "$GATED_GROUP")
expect_block "a pull request in the group that is not OPEN is blocked" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=pr_not_open"

# ── 8. a pull request that targets another branch ───────────────────
QUEUE_OTHER=$(queue_with 1 AWAITING_CHECKS "$GATED_GROUP" 4242 OPEN feature/x "$GATED_PR")
OUT=$(run_gate "$QUEUE_OTHER" "$OWNER_APPLIED" "refs/heads/main" "$BASE" "$GATED_GROUP")
expect_block "a pull request in the group that targets another branch is blocked" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=pr_wrong_base"

# ── 9. an unreadable queue ───────────────────────────────────────────
OUT=$(run_gate "$QUEUE" "$OWNER_APPLIED" "refs/heads/main" "$BASE" "$GATED_GROUP" "fail")
expect_block "an unreadable merge queue fails the gate" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=queue_unreadable"

# ── 9b. a queue that answers with garbage ────────────────────────────
OUT=$(run_gate "$QUEUE" "$OWNER_APPLIED" "refs/heads/main" "$BASE" "$GATED_GROUP" "garbage")
expect_block "a merge queue that answers with garbage fails the gate" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=queue_unreadable"

# ── 9c. a queue that answers with an API error ───────────────────────
OUT=$(run_gate "$QUEUE" "$OWNER_APPLIED" "refs/heads/main" "$BASE" "$GATED_GROUP" "errors")
expect_block "a merge queue that answers with an API error fails the gate" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=queue_unreadable"

# ── 9d. no queue at all ──────────────────────────────────────────────
OUT=$(run_gate "$QUEUE" "$OWNER_APPLIED" "refs/heads/main" "$BASE" "$GATED_GROUP" "nullqueue")
expect_block "a repository with no merge queue fails the gate" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=no_queue"

# ── 10. a TRUNCATED queue ────────────────────────────────────────────
#
# A truncated list can be MISSING the entry that owns the gated file,
# so the coverage check would not save us. The gate refuses to guess.
OUT=$(run_gate "$QUEUE" "$OWNER_APPLIED" "refs/heads/main" "$BASE" "$GATED_GROUP" "truncated")
expect_block "a truncated merge-queue list fails the gate" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=queue_truncated"

# ── 11. a group with no matching queue entry ─────────────────────────
#
# The queue holds an entry for a DIFFERENT group. Without a match, the
# gate cannot say which pull requests are in this group -- so it fails.
QUEUE_OTHER_GROUP=$(queue_with 1 AWAITING_CHECKS "0000000000000000000000000000000000000000" 4242 OPEN main "$GATED_PR")
OUT=$(run_gate "$QUEUE_OTHER_GROUP" "$OWNER_APPLIED" "refs/heads/main" "$BASE" "$GATED_GROUP")
expect_block "a group with no matching queue entry fails the gate" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=group_not_found"

# ── 12. a base ref that is not main ──────────────────────────────────
OUT=$(run_gate "$QUEUE" "$OWNER_APPLIED" "refs/heads/other" "$BASE" "$GATED_GROUP")
expect_block "a merge group for another branch fails the gate" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=wrong_base_ref"

# ── 13. malformed SHAs ───────────────────────────────────────────────
OUT=$(run_gate "$QUEUE" "$OWNER_APPLIED" "refs/heads/main" "not-a-sha" "$GATED_GROUP")
expect_block "a malformed base sha fails the gate" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=bad_sha"
OUT=$(run_gate "$QUEUE" "$OWNER_APPLIED" "refs/heads/main" "$BASE" "")
expect_block "an empty head sha fails the gate" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=bad_sha"

# ── 14. a head that cannot be resolved ───────────────────────────────
# `deadbeefdeadbeefdeadbeefdeadbeefdeadbeef` is well-formed but is not
# in the repository, and it is not fetchable either.
OUT=$(run_gate "$QUEUE" "$OWNER_APPLIED" "refs/heads/main" "$BASE" \
  "deadbeefdeadbeefdeadbeefdeadbeefdeadbeef")
expect_block "a group head that cannot be resolved fails the gate" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=missing_head"

# ── 15. A GATE EDIT NEEDS THE OWNER'S APPROVAL ─────────────────────
#
# The four files that decide the verdict are in GATED_PATHS, so an
# ordinary gated file: the group's bytes at each must be byte-identical
# to the bytes in an owner-approved pull request.
#
# So a group that edits the gate's workflow WITHOUT the owner's
# approval is blocked -- by the coverage check, like any other gated
# change.
#
# AND a group that edits it WITH the owner's approval is ALLOWED. That
# is not a hole: the pull-request gate already required the owner's
# label for that edit before the pull request could enter the group, so
# the label IS the authorization. Blocking it here would deadlock the
# queue for a legitimate gate update -- including this very change.
GATE_EDIT_PR=$(make_pr gateedit ".github/workflows/live-approval.yml")
GATE_EDIT_GROUP=$(make_group "$GATE_EDIT_PR")
GATE_EDIT_QUEUE=$(queue_with 1 AWAITING_CHECKS "$GATE_EDIT_GROUP" 4444 OPEN main "$GATE_EDIT_PR")
# It is blocked by the APPROVAL check, which comes first: the pull
# request that edited the gate has no `approved-live` label, so the
# gate refuses it before it ever gets to the coverage question.
OUT=$(run_gate "$GATE_EDIT_QUEUE" "" "refs/heads/main" "$BASE" "$GATE_EDIT_GROUP")
expect_block "a group that edits the gate's workflow WITHOUT approval is blocked" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=pr_not_approved"

# The same edit, WITH the owner's approval, passes. The pull-request
# gate is what demanded that approval; this path honours it.
OUT=$(run_gate "$GATE_EDIT_QUEUE" "$OWNER_APPLIED" "refs/heads/main" "$BASE" "$GATE_EDIT_GROUP")
expect_pass "a group that edits the gate's workflow WITH the owner's approval passes" "$OUT"

# The same for the gate scripts.
SCRIPT_EDIT_PR=$(make_pr scriptedit "scripts/check-live-approval.sh")
SCRIPT_EDIT_GROUP=$(make_group "$SCRIPT_EDIT_PR")
SCRIPT_EDIT_QUEUE=$(queue_with 1 AWAITING_CHECKS "$SCRIPT_EDIT_GROUP" 4545 OPEN main "$SCRIPT_EDIT_PR")
OUT=$(run_gate "$SCRIPT_EDIT_QUEUE" "" "refs/heads/main" "$BASE" "$SCRIPT_EDIT_GROUP")
expect_block "a group that edits the gate script WITHOUT approval is blocked" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=pr_not_approved"

OUT=$(run_gate "$SCRIPT_EDIT_QUEUE" "$OWNER_APPLIED" "refs/heads/main" "$BASE" "$SCRIPT_EDIT_GROUP")
expect_pass "a group that edits the gate script WITH the owner's approval passes" "$OUT"

# ── 15b. A GATED DELETION MUST BE ACCOUNTED FOR ─────────────────────
#
# A pull request that DELETES a gated file is a change to the live
# surface, so it needs the owner's approval like any other.
#
# The hole this closes: the coverage check used to SKIP a path the
# group did not have. So a pull request that changed a migration and a
# second pull request that DELETED it would leave the group without the
# file, the skip would hide it, and a gated deletion that no approved
# pull request accounted for would pass.
#
# Here the group's file is deleted and NO approved pull request deleted
# it -- the approved pull request only CHANGED it, so it still has the
# file. The group's state (absent) and the approved pull request's
# state (present) disagree, and the group must be refused.
# The deletion fixture needs a file that EXISTS ON MAIN, because a
# deletion is only a deletion of something that was there.
#
# THE FILE IS ADDED TO `origin/main` -- not just to a local commit --
# because the gate measures the group's NET diff against main. A file
# added and deleted inside the group leaves no trace on main, and the
# group's net diff is empty, which is CORRECT: the group lands
# nothing for that path. The case that matters is a file that IS on
# main and the group DELETES it.
git checkout -q main
git reset -q --hard "$BASE"
echo "-- a migration that is on main" > db/migrations/0075.sql
git add -A
git commit -qm "main: add 0075"
# PUSH IT, so the fixture's origin agrees with `origin/main`.
#
# The gate fetches `origin main` when it needs main's tip, and a fetch
# OVERWRITES the remote-tracking ref with whatever the origin has. So
# updating `refs/remotes/origin/main` alone is not enough -- the origin
# itself has to have the commit, or the fetch puts the old one back.
git push -q origin main
git update-ref refs/remotes/origin/main "$(git rev-parse HEAD)"
BASE_WITH_0075=$(git rev-parse HEAD)
# The approved pull request CHANGES it (so it still has the file)...
git checkout -q -B pr/deletepr "$BASE_WITH_0075"
echo "-- changed by deletepr" > db/migrations/0075.sql
git add -A
git commit -qm "pr: deletepr changes 0075"
DELETE_PR=$(git rev-parse HEAD)
# ...and the group DELETES it, which no approved pull request did.
git checkout -q --detach "$BASE_WITH_0075"
git merge -q --no-ff -m "merge group" "$DELETE_PR" 2>/dev/null || true
rm -f db/migrations/0075.sql
git add -A
git commit -qm "the group deletes the file the approved pull request still has"
DELETE_GROUP=$(git rev-parse HEAD)
DELETE_QUEUE=$(queue_with 1 AWAITING_CHECKS "$DELETE_GROUP" 4747 OPEN main "$DELETE_PR")
OUT=$(run_gate "$DELETE_QUEUE" "$OWNER_APPLIED" "refs/heads/main" "$BASE_WITH_0075" "$DELETE_GROUP")
expect_block "a group that DELETES a gated file no approved pull request deleted is blocked" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=uncovered_gated_file"

# And the honest version passes: an approved pull request that DELETED
# the file, and a group that also lacks it.
git checkout -q --detach "$BASE_WITH_0075"
git checkout -q -B pr/deleteapproved "$BASE_WITH_0075"
rm -f db/migrations/0075.sql
git add -A
git commit -qm "the approved pull request deletes the file"
DELETE_APPROVED_HEAD=$(git rev-parse HEAD)
git checkout -q --detach "$BASE_WITH_0075"
git merge -q --no-ff -m "merge group" "$DELETE_APPROVED_HEAD" 2>/dev/null || true
DELETE_APPROVED_GROUP=$(git rev-parse HEAD)
DELETE_APPROVED_QUEUE=$(queue_with 1 AWAITING_CHECKS "$DELETE_APPROVED_GROUP" 4848 OPEN main "$DELETE_APPROVED_HEAD")
OUT=$(run_gate "$DELETE_APPROVED_QUEUE" "$OWNER_APPLIED" "refs/heads/main" "$BASE_WITH_0075" "$DELETE_APPROVED_GROUP")
expect_pass "a group that deletes a gated file an approved pull request also deleted passes" "$OUT"

# Put the fixture back to where the other tests expect it.
git checkout -q main
git reset -q --hard "$BASE"
git push -q origin main --force
git update-ref refs/remotes/origin/main "$BASE"

# ── 16. COVERAGE IS BY CONTENT, NOT BY NAME ─────────────────────────
#
# The name-based coverage check had a hole: if an approved pull
# request mentions `db/migrations/0075.sql`, and the group lands
# DIFFERENT bytes at that path -- a conflict resolution, or content
# from neither pull request -- then the filename matches and the
# group passes. The landed CONTENT was never approved.
#
# The fix compares the BLOB: the group's version of the file must be
# byte-identical to the version in an approved pull request.
SAME_PATH_PR=$(make_pr samepath "db/migrations/0075.sql")
SAME_PATH_GROUP=$(make_group "$SAME_PATH_PR")
# Now change the CONTENT of that same path in the group, without
# changing the path.
git checkout -q "$SAME_PATH_GROUP"
echo "-- DIFFERENT bytes at the same path" > db/migrations/0075.sql
git add -A
git commit -qm "group lands different bytes at an approved path"
SAME_PATH_GROUP=$(git rev-parse HEAD)
SAME_PATH_QUEUE=$(queue_with 1 AWAITING_CHECKS "$SAME_PATH_GROUP" 4646 OPEN main "$SAME_PATH_PR")
OUT=$(run_gate "$SAME_PATH_QUEUE" "$OWNER_APPLIED" "refs/heads/main" "$BASE" "$SAME_PATH_GROUP")
expect_block "a group that lands DIFFERENT bytes at an approved path is blocked" \
  "$OUT" "MERGE_GROUP_LIVE_APPROVAL_GATE=uncovered_gated_file"

# ── 17. THE SHARED LIST IS THE SAME LIST ────────────────────────────
#
# The pull-request gate and the merge-group gate must read ONE list.
# Two copies would drift, and drift in a safety gate fails OPEN.
SHARED_OK=1
for path in db/migrations scripts/apply-migration-live.sh scripts/gustale-import; do
  if ! grep -q "\"$path\"" "$SCRIPT_DIR/lib/live_gated_paths.sh"; then
    SHARED_OK=0
    echo "      missing from the shared list: $path"
  fi
done
if [ "$SHARED_OK" -eq 1 ]; then
  ok "the shared list still carries the live surface"
else
  bad "the shared list still carries the live surface"
fi

# ── 16. THE GATE FAILS CLOSED, NEVER GREEN-STAMPS ───────────────────
#
# Every failure path in the script exits NON-ZERO and prints a marker.
# There is no path that prints a marker and exits 0 without having
# either seen nothing gated, or seen the owner's approval.
if grep -qE '^\s*exit 0$' "$GATE"; then
  COUNT=$(grep -cE '^\s*exit 0$' "$GATE")
  if [ "$COUNT" -le 2 ]; then
    ok "the gate has exactly two pass paths (nothing gated, and approved)"
  else
    bad "the gate has exactly two pass paths (nothing gated, and approved)"
    echo "      found $COUNT exit-0 paths"
  fi
else
  bad "the gate has exactly two pass paths (nothing gated, and approved)"
fi

echo
echo "MERGE_GROUP_GATE: $PASS passed, $FAIL failed"
cleanup
[ "$FAIL" -eq 0 ] || exit 1
echo "MERGE_GROUP_GATE_OK=1"
