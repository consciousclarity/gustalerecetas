#!/usr/bin/env bash
# THE MERGE-GROUP LIVE-APPROVAL GATE.
#
# WHY THIS IS A SEPARATE SCRIPT
# -----------------------------
#
# The pull-request gate (`scripts/check-live-approval.sh`) judges ONE
# pull request: it diffs the PR's base against the PR's head, and if
# the result touches the live surface it demands the owner's
# `approved-live` label on THAT pull request.
#
# A MERGE GROUP IS NOT A PULL REQUEST. It is a synthetic commit that
# GitHub builds from the base branch plus every pull request queued
# ahead of this one plus this one. There is no pull request object in
# the event, there is no label on a merge group, and there is no
# "the PR" to diff.
#
# So this script does the equivalent work for the group as a whole,
# and it does it with the SAME rule and the SAME gated-path list:
#
#   1. Compute the union of everything the group would land: the diff
#      from the group's merge base with main to the group's head.
#      That is EXACT -- it is literally what the group would put on
#      main -- and it cannot be argued with.
#
#   2. If NOTHING in that union touches the live surface, the gate
#      passes, and it does so WITHOUT MAKING A SINGLE API CALL. A
#      merge group of documentation is a merge group of documentation.
#
#   3. If something in the union DOES touch the live surface, then
#      EVERY pull request in the group must carry the owner's
#      `approved-live` label -- and the approval is RE-DERIVED here,
#      not read from a check run. See "WHY THE APPROVAL IS RE-DERIVED"
#      below.
#
#   4. AND every gated file in the union must be COVERED by at least
#      one of those pull requests -- by CONTENT, not by name. See
#      "THE COVERAGE CHECK" below.
#
# THE RULE IS NOT WEAKENED. IT IS THE SAME RULE, APPLIED TO A GROUP.
#
# WHERE THE ENFORCEMENT LIVES
# ---------------------------
#
# One thing this script CANNOT enforce, and it is worth being exact
# about it, because getting it wrong is how a queue becomes a way
# around a gate.
#
# A `merge_group` run uses the workflow file FROM THE GROUP'S COMMIT.
# So a group could carry a workflow that no-ops the gate -- and then
# THIS SCRIPT WOULD NOT RUN AT ALL. No check inside this script can
# prevent that, because a script cannot verify that it was called.
#
# The thing that prevents it is the PULL-REQUEST PATH: the
# `protect-main` ruleset requires the "Live approval gate" check on
# pull requests, and that check runs on `pull_request_target`, which
# uses MAIN's workflow and MAIN's gate script. So a pull request that
# edits the gate's workflow cannot merge without the owner's
# `approved-live` label -- and the gate's own workflow is in
# GATED_PATHS precisely so that editing it is a gated change.
#
# That is the enforcement point, and it is the right one: it runs from
# the trusted branch.
#
# What this script does is make sure the group's GATED CONTENT is
# covered by an owner-approved pull request. The gate's own files are
# in GATED_PATHS, so they are covered by the same rule as everything
# else: the group's bytes at each must be byte-identical to the bytes
# in an approved pull request.
#
# And an approved gate edit is ALLOWED here. That is not a hole: the
# pull-request gate already demanded the owner's label for it before
# the pull request could enter the group, so the label IS the
# authorization. Refusing it here would deadlock the queue for a
# legitimate gate update -- including this very change.
#
# NEVER GREEN-STAMP
# -----------------
#
# Every uncertain step FAILS. An unreachable API, an empty queue, a
# missing entry, a PR whose head cannot be resolved, a group diff that
# cannot be computed -- all of them fail the gate. A gate that cannot
# look does not get to say there is nothing to approve. That is the
# same principle the pull-request gate has always had, and it is why
# this script is written to fail rather than to be lenient.
#
# WHY THE APPROVAL IS RE-DERIVED, NOT READ FROM A CHECK RUN
# -----------------------------------------------------------
#
# The obvious shortcut is: "the per-PR `Live approval gate` check must
# have passed, because it is a required check, so the PR could not have
# been enqueued otherwise." That shortcut is wrong in three ways.
#
#   * IT IS THE WRONG SUBJECT. The per-PR check ran against the PR's
#     OWN head commit. The group contains a SYNTHETIC commit built
#     from the PR's changes, rebased on top of whatever was already in
#     the queue. The check said something true about the PR's head;
#     the gate has to say something true about the group.
#   * IT IS FORGEABLE IN THEORY. Checks are matched by NAME. Nothing
#     stops a pull request from adding a workflow whose job is called
#     "Live approval gate" and always succeeds. The structural test
#     forbids a second definition in the BASE tree; it cannot forbid
#     one in a pull request's tree.
#   * IT IS A SNAPSHOT. The label can be withdrawn after the check ran.
#
# So the gate reads the owner's label itself, through the same
# timeline-replay logic the pull-request gate uses, and it calls the
# pull-request gate script per PR so there is ONE implementation of
# "did the owner approve this".
#
# THE COVERAGE CHECK
# ------------------
#
# Suppose the group's diff touches `db/migrations/0075.sql`, but no
# pull request in the group is listed as touching it. That can happen
# because a PR was pushed to after it was enqueued (so the queue's
# entry no longer describes the group's content), because the entry
# list was truncated, or because the group's conflict resolution
# introduced content from neither PR.
#
# In every one of those cases the group would land a migration that no
# approved pull request accounts for. So the gate requires that every
# gated file in the group's union is covered by at least one of the
# group's pull requests' own diffs. A gated file nobody accounts for
# FAILS.
#
# THE COVERAGE CHECK IS BY CONTENT, NOT BY NAME.
#
# Comparing names would be a hole, and a wide one. If PR A carries the
# owner's label and changes `db/migrations/0075.sql`, and the group
# resolves a conflict in a way that leaves DIFFERENT bytes at
# `db/migrations/0075.sql`, the filename still appears in A's diff --
# so a name-based check passes. The group would land a migration whose
# landed CONTENT no approved pull request accounts for.
#
# So the comparison is on the BLOB id, which is the content's
# identity: `git rev-parse <tree>:<path>` gives the same id for the
# same bytes and a different id for any difference. The group's blob
# for a path must equal some approved pull request's blob for that
# path.
#
# A DELETION IS A STATE TOO. A gated path the group does not have was
# DELETED, and that has to be accounted for as well: the group's state
# is "absent", and an approved pull request's state is "present" --
# they disagree, and the group is refused. Skipping absent paths (as
# an earlier version did) let a gated deletion through that no
# approved pull request had made.
#
# The coverage check is what makes the entry list safe to rely on.
# The entry list is GitHub's own statement of what is in the queue,
# and it can be incomplete or stale; the coverage check does not trust
# it to be complete.
#
# THE ORDER OF THE FILE
# ---------------------
#
# The cheapest, most decisive check comes first: does the group touch
# the live surface at all? If not, the gate passes with no API call.
# Only if it does are the pull requests enumerated and judged.
#
# USAGE
# -----
#
#   scripts/check-live-approval-merge-group.sh <base-ref> <base-sha> <head-sha>
#
# The three arguments come from the merge_group event payload. They
# are passed as arguments rather than read from the environment so
# that the script's input is visible in its own command line, and so
# the tests can drive it without a GitHub event.
set -euo pipefail

BASE_REF="${1:?usage: check-live-approval-merge-group.sh <base-ref> <base-sha> <head-sha>}"
BASE_SHA="${2:-}"
HEAD_SHA="${3:-}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# THE GATED PATHS AND THE MATCHER COME FROM THE SHARED FILE.
#
# The pull-request gate reads the same list, from the same place. Two
# copies of a safety list would drift, and drift here fails OPEN.
# shellcheck source=scripts/lib/live_gated_paths.sh
. "$SCRIPT_DIR/lib/live_gated_paths.sh"

# The repository. In CI the runner sets it; outside CI it falls back to
# the origin remote, exactly as the pull-request gate does.
REPO="${GITHUB_REPOSITORY:-}"
if [ -z "$REPO" ]; then
  REPO="$(git config --get remote.origin.url 2>/dev/null \
    | sed -E 's|^[^:]+@[^:]+:||; s|^git@||; s|.*github\.com[:/]+||; s|\.git$||' || true)"
fi
if [ -z "$REPO" ] || [ "$REPO" = "$REPO.git" ]; then
  echo "::error::cannot determine the repository (set GITHUB_REPOSITORY)"
  exit 1
fi

# THE MARKER EVERY FAILURE PRINTS, so a failure is legible in the log
# without reading the whole thing.
fail() {
  echo "::error::$1"
  echo "::endgroup::"
  echo "MERGE_GROUP_LIVE_APPROVAL_GATE=$2"
  exit 1
}

echo "::group::the merge-group live-approval gate"
echo "    base ref: $BASE_REF"
echo "    base sha: $BASE_SHA"
echo "    head sha: $HEAD_SHA"

# ── 1. THE INPUTS MUST BE WHAT THEY CLAIM ───────────────────────────
#
# The base ref must be the branch the ruleset protects. A merge group
# for some other branch is not the thing this gate judges, and the
# gate must not quietly widen itself.
if [ "$BASE_REF" != "refs/heads/main" ]; then
  fail "the merge group's base ref is '$BASE_REF', not refs/heads/main." "wrong_base_ref"
fi

# The SHAs must LOOK like commit ids before they are used. An empty or
# malformed value would otherwise be resolved by `git rev-parse` to
# whatever HEAD happens to be -- which, on a merge group, is the
# group's own synthetic commit -- and the diff would be empty and the
# gate would wave the group through.
for sha in "$BASE_SHA" "$HEAD_SHA"; do
  if ! printf '%s' "$sha" | grep -Eq '^[0-9a-f]{7,40}$'; then
    fail "'$sha' is not a commit id." "bad_sha"
  fi
done

# ── 2. THE GROUP'S HEAD MUST BE RESOLVABLE ──────────────────────────
#
# The group's head commit lives on a read-only queue branch
# (`refs/heads/gh-readonly-queue/main/pr-N-<sha>`). It is not in the
# default branch, so the checkout does not have it until it is
# fetched.
#
# If it cannot be resolved, the gate cannot see what the group
# contains, so it cannot clear it -- and "I could not look" is never
# "there is nothing to approve".
if ! git rev-parse --verify --quiet "${HEAD_SHA}^{commit}" >/dev/null 2>&1; then
  echo "    the group's head commit is not in this checkout; fetching it"
  git fetch --no-tags origin "+${HEAD_SHA}:refs/gate/merge-group-head" >/dev/null 2>&1 || true
fi
if ! git rev-parse --verify --quiet "${HEAD_SHA}^{commit}" >/dev/null 2>&1; then
  fail "the merge group's head commit could not be resolved." "missing_head"
fi

# ── 3. THE UNION OF WHAT THE GROUP WOULD LAND ───────────────────────
#
# The diff is taken from the MERGE BASE with the default branch, not
# from the event's `base_sha`.
#
# The reason is STACKING. When several pull requests are queued at
# once, the group's `base_sha` is the PREVIOUS group's synthetic
# commit, not main's tip. Diffing against that would only show the
# last pull request in the stack, and the earlier ones -- which may
# include a migration -- would be invisible to the gate.
#
# The merge base with main shows EVERYTHING the group would put on
# main. It is CONSERVATIVE: it can show more files than the group
# actually adds, never fewer. For a safety gate, more is the right
# direction to be wrong in.
if ! git rev-parse --verify --quiet "origin/main^{commit}" >/dev/null 2>&1; then
  git fetch --no-tags origin main >/dev/null 2>&1 || true
fi
if ! git rev-parse --verify --quiet "origin/main^{commit}" >/dev/null 2>&1; then
  fail "the default branch could not be resolved." "missing_base"
fi

MERGE_BASE="$(git merge-base origin/main "$HEAD_SHA" 2>/dev/null || true)"
if [ -z "$MERGE_BASE" ]; then
  fail "the merge base between main and the group's head could not be computed." "missing_merge_base"
fi

echo "    merge base with main: $MERGE_BASE"

# `--no-renames`, `--no-ext-diff` and `--no-textconv` for the same
# reasons the pull-request gate uses them: a rename out of the gated
# tree must still show the file that LEFT, and the diff must not run
# anything the tree asks it to run.
#
# THE CHANGED FILES GO TO A FILE, NOT INTO A VARIABLE.
#
# `git diff --name-only -z` writes NUL-delimited records, and a bash
# variable CANNOT HOLD A NUL BYTE: `$(...)` strips them, leaving the
# records concatenated with no separator at all. So the output goes
# straight to a file, and the file is read with `read -d ''`.
#
# `-z` IS LOAD-BEARING. A git filename may contain a NEWLINE, and
# `git diff --name-only` shows such a path QUOTED --
# `"scripts/gus-a\nxledger.sql"` -- which does NOT match the glob
# `scripts/gus-*ledger*.sql`, because the leading quote and the
# literal backslash-n are part of the string. A genuinely gated file
# would then be treated as NOT gated, and the group would take the
# `not_required` pass path. `-z` emits the RAW bytes, with no
# quoting at all.
GATE_TMP="$(mktemp -d)"
trap 'rm -rf "$GATE_TMP"' EXIT
CHANGED_FILE="$GATE_TMP/changed"
GATED_FILE="$GATE_TMP/gated"
# THE COVERED SET IS A FILE, NOT A VARIABLE.
#
# It holds NUL-delimited (path, state) pairs, and a bash variable
# CANNOT HOLD A NUL BYTE -- `$(...)` would strip them and leave the
# records concatenated with no separator.
COVERED_FILE="$GATE_TMP/covered"
: > "$COVERED_FILE"
if ! git diff --name-only -z --no-renames --no-ext-diff --no-textconv "$MERGE_BASE" "$HEAD_SHA" > "$CHANGED_FILE"; then
  fail "the group's diff could not be computed." "diff_failed"
fi

echo "--- the group's changed files:"
if [ ! -s "$CHANGED_FILE" ]; then
  echo "(none)"
else
  # FOR DISPLAY ONLY. The display form is newline-delimited, so a path
  # containing a newline prints across two lines -- which is why the
  # matching never reads the display form.
  tr '\0' '\n' < "$CHANGED_FILE" | sed 's/^/    /' 
fi

# ── 4b. THE GATE'S OWN FILES ARE GATED CONTENT ──────────────────────
#
# THESE FOUR FILES DECIDE THE VERDICT:
#
#   .github/workflows/live-approval.yml
#   scripts/check-live-approval.sh
#   scripts/check-live-approval-merge-group.sh
#   scripts/lib/live_gated_paths.sh
#
# They are ALREADY in GATED_PATHS, so the ordinary coverage check
# below treats them like any other gated file: the group's bytes at
# each of them must be byte-identical to the bytes in an owner-approved
# pull request. Nothing special is needed here.
#
# WHY NOTHING SPECIAL IS NEEDED, AND WHY THAT MATTERS
# ----------------------------------------------------
#
# A `merge_group` run uses the workflow file FROM THE GROUP'S COMMIT,
# not from the default branch. GitHub documents this: `pull_request`
# and `merge_group` both run the workflow from the merge commit, and
# only `pull_request_target` runs it from the default branch.
#
# So the WORKFLOW is the one untrusted file here. The SCRIPTS are not:
# this job checks out `base_ref` -- main's tip -- and runs main's copy
# of the gate. The group's copies of the scripts are never executed.
#
# And here is the thing that makes the rule simple: A GROUP CANNOT
# CONTAIN A PULL REQUEST THAT DID NOT PASS THE PULL-REQUEST GATE.
#
# Every pull request in the group landed (or is landing) on main, and
# the `protect-main` ruleset requires the "Live approval gate" check on
# pull requests -- which runs on `pull_request_target`, from MAIN's
# workflow, with MAIN's script. So a pull request that edited the gate
# workflow needed the owner's `approved-live` label to get that far.
#
# So the owner's label on a workflow edit IS the authorization for the
# group to carry that edit. Rejecting it here would be wrong twice
# over: it would deadlock the queue for a legitimate gate update --
# including this very change -- and it would put a policy in a place
# that cannot enforce it.
#
# THE LIMIT OF WHAT THIS PATH CAN DO, STATED PLAINLY
# ---------------------------------------------------
#
# A pull request could edit the workflow to skip the gate entirely. If
# it did, THIS SCRIPT WOULD NOT RUN -- the group's edited workflow
# would not call it. So no check inside this script can prevent that.
#
# The thing that prevents it is the PULL-REQUEST PATH: main's workflow
# refuses to let an unapproved pull request that touches a gated path
# merge, and the ruleset requires that check. That is the enforcement
# point, and it is the right one -- it runs from the trusted branch.
#
# This path's job is to make sure the group's gated content is
# covered by an approved pull request, which is what the coverage check
# below does. Between the two, the invariant holds: a gate edit
# needs the owner's label before it can enter the group, and the group
# can only carry what the owner approved.
#
# The reference IS the base branch, which is what this job checked out.
# `base_ref` is `refs/heads/main` -- the tip of the branch the ruleset
# protects, and the copy of the gate that is actually running right
# now. Using `origin/main` instead would compare against a possibly
# STALE remote-tracking ref, and a stale reference would report a
# difference where there is none -- or miss one where there is. The
# base ref is the truth here: it is what the job checked out.
BASE_REF_COMMIT="$(git rev-parse --verify --quiet "${BASE_REF}^{commit}" 2>/dev/null || true)"
if [ -z "$BASE_REF_COMMIT" ]; then
  fail "the base branch could not be resolved from the checkout." "missing_base_ref"
fi

# ── 4. DOES THE GROUP TOUCH THE LIVE SURFACE AT ALL? ───────────────
#
# The cheapest and most decisive question. A group that touches
# nothing live needs no approval, and it gets none -- and it does not
# cost a single API call.
gated_files_from "$CHANGED_FILE" "$GATED_FILE"

if [ ! -s "$GATED_FILE" ]; then
  echo "--- the group does NOT touch the live surface — the gate passes."
  echo "::endgroup::"
  echo "MERGE_GROUP_LIVE_APPROVAL_GATE=not_required"
  exit 0
fi

echo "--- the group TOUCHES the live surface:"
gated_files_for_display "$GATED_FILE" | sed 's/^/    /'

# ── 5. THE PULL REQUESTS IN THE GROUP ───────────────────────────────
#
# The merge_group payload does NOT list the pull requests in the
# group. The merge QUEUE does: `repository.mergeQueue(branch:).entries`
# gives each queued entry's pull request and its head commit.
#
# The entries whose head commit IS this group's head are this group's
# pull requests. The entries ahead of it belong to earlier groups.
#
# EVERY FAILURE HERE FAILS THE GATE. The list is GitHub's own
# statement of what is queued, and the coverage check in step 7 does
# not trust it to be complete -- but it must at least be READABLE and
# must at least CONTAIN this group.
GRAPHQL_QUERY='
query($owner: String!, $repo: String!, $branch: String!) {
  repository(owner: $owner, name: $repo) {
    mergeQueue(branch: $branch) {
      entries(first: 100) {
        pageInfo { hasNextPage }
        nodes {
          position
          state
          headCommit { oid }
          pullRequest {
            number
            state
            baseRefName
            headRefOid
          }
        }
      }
    }
  }
}'

OWNER="${REPO%%/*}"
NAME="${REPO#*/}"

ENTRIES_JSON="$(gh api graphql \
  -f query="$GRAPHQL_QUERY" \
  -F owner="$OWNER" -F repo="$NAME" -F branch="main" 2>&1)" || true

# `gh api graphql` exits non-zero on an API error, and its error text
# is in the captured output. The payload is JSON; an error payload
# carries an `errors` array and no `data`.
ENTRIES_PARSED="$(printf '%s' "$ENTRIES_JSON" | python3 -c '
import json, sys
raw = sys.stdin.read()
try:
    doc = json.loads(raw)
except Exception:
    print("PARSE_ERROR")
    raise SystemExit(0)
if not isinstance(doc, dict):
    print("PARSE_ERROR")
    raise SystemExit(0)
if doc.get("errors"):
    print("API_ERROR")
    raise SystemExit(0)
data = doc.get("data")
if not isinstance(data, dict):
    print("NO_DATA")
    raise SystemExit(0)
repo = data.get("repository")
if not isinstance(repo, dict):
    print("NO_REPO")
    raise SystemExit(0)
queue = repo.get("mergeQueue")
if queue is None:
    # The queue is not enabled, or the branch has no queue. Either
    # way there is no way to say what is in this group.
    print("NO_QUEUE")
    raise SystemExit(0)
entries = queue.get("entries")
if not isinstance(entries, dict):
    print("NO_ENTRIES")
    raise SystemExit(0)
page = entries.get("pageInfo") or {}
if page.get("hasNextPage"):
    # The list was TRUNCATED. A truncated list can be missing the
    # entry that owns a gated file, so the coverage check would not
    # save us.
    print("TRUNCATED")
    raise SystemExit(0)
nodes = entries.get("nodes")
if not isinstance(nodes, list):
    print("NO_NODES")
    raise SystemExit(0)
print("OK")
for node in nodes:
    if not isinstance(node, dict):
        continue
    pr = node.get("pullRequest") or {}
    commit = node.get("headCommit") or {}
    print("\t".join([
        str(node.get("position", "")),
        str(node.get("state", "")),
        str(commit.get("oid", "")),
        str(pr.get("number", "")),
        str(pr.get("state", "")),
        str(pr.get("baseRefName", "")),
        str(pr.get("headRefOid", "")),
    ]))
' || true)"

STATUS="$(printf '%s' "$ENTRIES_PARSED" | head -1)"
case "$STATUS" in
  OK) ;;
  API_ERROR)
    fail "the merge queue could not be read — the gate fails closed." "queue_unreadable"
    ;;
  NO_QUEUE)
    fail "the repository has no merge queue, so the group's pull requests cannot be read." "no_queue"
    ;;
  TRUNCATED)
    fail "the merge queue's entry list was truncated, so it cannot be trusted to be complete." "queue_truncated"
    ;;
  *)
    fail "the merge queue's response could not be understood (status: $STATUS)." "queue_unreadable"
    ;;
esac

# THE GROUP'S OWN ENTRIES.
#
# An entry belongs to THIS group when its head commit IS this group's
# head commit. If no entry matches, the gate cannot say which pull
# requests are in this group -- so it fails.
GROUP_ENTRIES=""
GROUP_POSITION=""
while IFS=$'\t' read -r position state commit pr_number pr_state base_ref pr_head; do
  [ -z "$position" ] && continue
  if [ "$commit" = "$HEAD_SHA" ]; then
    GROUP_ENTRIES="${GROUP_ENTRIES}${position}|${state}|${pr_number}|${pr_state}|${base_ref}|${pr_head}
"
    GROUP_POSITION="$position"
  fi
done <<EOF
$(printf '%s' "$ENTRIES_PARSED" | tail -n +2)
EOF

if [ -z "$GROUP_ENTRIES" ]; then
  fail "no merge-queue entry matches this group's head commit, so the group's pull requests are unknown." "group_not_found"
fi

echo "--- the group's pull requests (queue position $GROUP_POSITION):"
printf '%s' "$GROUP_ENTRIES" | sed 's/^/    /'

# ── 6. EVERY ONE OF THEM MUST BE APPROVED BY THE OWNER ──────────────
#
# The approval is RE-DERIVED by calling the pull-request gate script,
# which is the ONE implementation of "did the owner approve this".
# The pull request's own diff is what it judges, so a pull request
# that touches the live surface is judged as one.
#
# A pull request in the group that is not OPEN, or whose base is not
# main, is refused: the gate judges pull requests that target main.
# THE COVERED SET IS A FILE, NOT A VARIABLE.
#
# It holds NUL-delimited (path, state) pairs, and a bash variable
# CANNOT HOLD A NUL BYTE -- `$(...)` would strip them and leave the
# records concatenated with no separator.
COVERED_FILE="$GATE_TMP/covered"
: > "$COVERED_FILE"
while IFS='|' read -r position state pr_number pr_state base_ref pr_head; do
  [ -z "$pr_number" ] && continue

  if [ "$pr_state" != "OPEN" ]; then
    fail "pull request #$pr_number in the merge group is $pr_state, not OPEN." "pr_not_open"
  fi
  if [ "$base_ref" != "main" ]; then
    fail "pull request #$pr_number in the merge group targets '$base_ref', not main." "pr_wrong_base"
  fi
  if [ -z "$pr_head" ]; then
    fail "pull request #$pr_number in the merge group has no readable head commit." "pr_no_head"
  fi

  echo "--- pull request #$pr_number:"

  # The pull request's head must be in the object store. GitHub
  # mirrors every pull request's head into the base repository as
  # refs/pull/<n>/head -- including a FORK's head -- so fetching that
  # ref is what puts the real commits there.
  if ! git rev-parse --verify --quiet "${pr_head}^{commit}" >/dev/null 2>&1; then
    git fetch --no-tags origin "+refs/pull/${pr_number}/head:refs/gate/pr-${pr_number}" >/dev/null 2>&1 || true
  fi
  if ! git rev-parse --verify --quiet "${pr_head}^{commit}" >/dev/null 2>&1; then
    fail "pull request #$pr_number's head commit could not be resolved." "pr_missing_head"
  fi

  # The pull request's own diff, against the merge base with main.
  PR_MERGE_BASE="$(git merge-base origin/main "$pr_head" 2>/dev/null || true)"
  if [ -z "$PR_MERGE_BASE" ]; then
    fail "the merge base for pull request #$pr_number could not be computed." "pr_missing_merge_base"
  fi

  # THE OWNER'S APPROVAL, RE-DERIVED.
  #
  # The pull-request gate checks the label's presence AND who applied
  # it, and it fails closed when it cannot read the timeline. Its exit
  # status is the verdict, so there is nothing to interpret here.
  #
  # It is invoked through `bash` rather than executed directly, so the
  # gate does not depend on the file's mode bit -- a script that has
  # lost its +x would otherwise fail with "Permission denied", which
  # reads like a missing approval.
  if ! bash "$SCRIPT_DIR/check-live-approval.sh" "$pr_number" "$PR_MERGE_BASE" "$pr_head"; then
    fail "pull request #$pr_number in the merge group is not approved by the owner." "pr_not_approved"
  fi

  # WHAT THIS PULL REQUEST COVERS -- BY CONTENT, NOT BY NAME.
  #
  # For every gated file this pull request touches, the group must
  # contain the SAME BYTES.
  #
  # Comparing only the FILENAME would be a hole, and a wide one. If
  # pull request A carries the owner's label and changes
  # `db/migrations/0075.sql`, and the group resolves a conflict in a
  # way that leaves DIFFERENT bytes at `db/migrations/0075.sql` -- or
  # the group's conflict resolution introduced content from neither
  # pull request -- then the filename still appears in A's diff, so a
  # name-based coverage check passes. The group would land a migration
  # whose landed CONTENT no approved pull request accounts for.
  #
  # The blob id is the content's identity: `git rev-parse <tree>:<path>`
  # gives the same id for the same bytes and a different id for any
  # difference. So the group's blob must equal SOME approved pull
  # request's blob for that path.
  #
  # A DELETION IS A STATE TOO, AND IT MUST BE ACCOUNTED FOR.
  #
  # A pull request that DELETES a gated file has no blob for it. If
  # the group also lacks it, the two agree and the deletion is
  # accounted for. If the group still HAS the file, the group is
  # landing content the approved pull request did not approve.
  #
  # The absence of a blob is therefore recorded explicitly, as the
  # literal marker `DELETED`, rather than being skipped. Skipping it
  # was a hole: a pull request that changed a migration and a second
  # pull request that DELETED it would leave the group without the
  # file, the coverage loop would skip the path, and a gated deletion
  # that no approved pull request accounted for would pass.
  PR_CHANGED_FILE="$GATE_TMP/pr-changed"
  PR_GATED_FILE="$GATE_TMP/pr-gated"
  git diff --name-only -z --no-renames --no-ext-diff --no-textconv "$PR_MERGE_BASE" "$pr_head" > "$PR_CHANGED_FILE" 2>/dev/null || : > "$PR_CHANGED_FILE"
  gated_files_from "$PR_CHANGED_FILE" "$PR_GATED_FILE"
  if [ -s "$PR_GATED_FILE" ]; then
    echo "    it touches the live surface:"
    gated_files_for_display "$PR_GATED_FILE" | sed 's/^/        /'
  fi
  while IFS= read -r -d "" gated_file; do
    [ -z "$gated_file" ] && continue
    pr_blob="$(git rev-parse --verify --quiet "${pr_head}:${gated_file}" 2>/dev/null || true)"
    if [ -z "$pr_blob" ]; then
      # This pull request DELETED the file (or never had it).
      pr_blob="DELETED"
    fi
    # The pair is (path, state). The group's state for that path must
    # match this pull request's state.
    #
    # THE RECORD IS NUL-DELIMITED, IN BOTH PLACES. A path may contain
    # a TAB or a NEWLINE, and either would break a tab- or
    # newline-delimited record: two records could then read as one, or
    # one record could read as two, and the coverage answer would be
    # wrong in whichever direction that goes.
    printf '%s\0%s\0' "$gated_file" "$pr_blob" >> "$COVERED_FILE"
  done < "$PR_GATED_FILE"
done <<EOF
$GROUP_ENTRIES
EOF

# ── 7. EVERY GATED FILE MUST BE ACCOUNTED FOR ───────────────────────
#
# The gate's list of what is in the group comes from the queue, and
# the queue's list can be incomplete or stale: a pull request pushed
# to after it was enqueued, a truncated list, or conflict resolution
# that introduced content from neither pull request.
#
# So the group's own diff is the authority on WHAT lands, and the
# pull requests are the authority on WHO APPROVED IT. A gated file
# that no pull request accounts for is a change to the live surface
# that nobody approved -- so it fails.
#
# AND THE ACCOUNTING IS BY CONTENT, NOT BY NAME.
#
# For each gated file in the group, the group's VERSION of that file
# must be byte-identical to the version in at least one approved pull
# request. Comparing only the name would let a group land different
# bytes at a path an approved pull request happens to mention -- a
# conflict resolution, or content from neither pull request.
#
# The blob id is the content's identity, so the comparison is exact:
# same bytes, same id; any difference, a different id.
UNCOVERED=""
while IFS= read -r -d "" gated_file; do
  [ -z "$gated_file" ] && continue

  # The group's version of this file. An absent blob means the group
  # DELETED it -- which is a state that has to be accounted for, not a
  # state to skip.
  group_blob="$(git rev-parse --verify --quiet "${HEAD_SHA}:${gated_file}" 2>/dev/null || true)"
  if [ -z "$group_blob" ]; then
    group_blob="DELETED"
  fi

  # Does any approved pull request carry the SAME BYTES at this path --
  # or the same deletion?
  #
  # The covered set is a list of NUL-delimited (path, state) pairs, so
  # the pair is compared as two consecutive fields. `grep -z -Fxq` with
  # the PAIR surrounded by NULs is not available, so the comparison is
  # done by reading the records: each record is (path, state), and the
  # pair matches when both fields match.
  COVERED_MATCH=0
  while IFS= read -r -d "" rec_path && IFS= read -r -d "" rec_state; do
    if [ "$rec_path" = "$gated_file" ] && [ "$rec_state" = "$group_blob" ]; then
      COVERED_MATCH=1
      break
    fi
  done < "$COVERED_FILE"
  if [ "$COVERED_MATCH" -eq 0 ]; then
    UNCOVERED="${UNCOVERED}${gated_file}
"
  fi
done < "$GATED_FILE"

if [ -n "$UNCOVERED" ]; then
  echo "--- these gated files are in the group but in NO pull request:"
  printf '%s' "$UNCOVERED" | sed 's/^/    /'
  fail "the merge group changes the live surface in a way no pull request accounts for." "uncovered_gated_file"
fi

echo "--- every gated file is accounted for, and every pull request is approved."
echo "::endgroup::"
echo "MERGE_GROUP_LIVE_APPROVAL_GATE=approved"
exit 0
