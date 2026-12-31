#!/usr/bin/env bash
# The live-approval gate.
#
# WHAT THIS IS
# ------------
# A PR that touches the live database's schema or its data may not be
# merged until Alejandro has explicitly approved that PR for live.
#
# WHY A MERGE NEEDS APPROVAL AT ALL
# ---------------------------------
# Merging does NOT apply migrations. The deploy job (ci.yml, "Deploy to
# Hostinger") pulls the API image, swaps the containers, and rebuilds the
# web images — it contains no psql invocation and no reference to
# db/migrations. The only path from a merged PR to a changed live
# database is a human running scripts/apply-migration-live.sh.
#
# So the label is not a technical barrier; it is the RECORD of the
# decision, and the record is what the standing rule turns on:
#
#     MERGE = APPLY.
#
# A migration PR may not be merged until the go has been given for that
# PR. Merging it is the authorisation to apply it to live. The merge
# therefore cannot be the thing that creates the approval.
#
# THE RULE THIS ENFORCES
# -----------------------
#   * A PR touching db/migrations/** (or the live-data surface below)
#     requires the `approved-live` label.
#   * The label must have been applied by the repository owner
#     (consciousclarity). A label applied by anybody else, by a bot, or
#     by an automation account does not count — the decision has to be
#     Alejandro's, not a machine's.
#   * The check FAILS CLOSED. If the timeline cannot be read, the check
#     fails. It never passes on an error.
#
# USAGE
# -----
#   scripts/check-live-approval.sh <pr-number> <base-sha> <head-sha>
#
# The SHAs are used to decide whether the PR touches the live surface.
# The PR number is used to read the label and who applied it.
set -euo pipefail

PR="${1:?usage: check-live-approval.sh <pr-number> <base-sha> <head-sha>}"
BASE_SHA="${2:?usage: check-live-approval.sh <pr-number> <base-sha> <head-sha>}"
HEAD_SHA="${3:?usage: check-live-approval.sh <pr-number> <base-sha> <head-sha>}"

LABEL="approved-live"
# The only actor whose label application counts as the go.
OWNER="consciousclarity"
# The repository. In CI this is set by the runner; outside CI (the
# script's own tests, or a local dry run) it falls back to the origin
# remote. Unbound would abort under `set -u`, so it is given a default.
REPO="${GITHUB_REPOSITORY:-}"
if [ -z "$REPO" ]; then
  # The origin remote is not always an https URL — on this host it is an
  # SSH remote of the form git@github-gustale:consciousclarity/gustale.com.git.
  # A naive "github.com[:/]" match leaves the "git@github-gustale:" prefix
  # attached and produces a repository name that does not exist, which
  # the API answers with a 404 that the gate would then read as "no
  # label". Strip any leading user@host: first, then take owner/repo.
  REPO="$(git config --get remote.origin.url 2>/dev/null \
    | sed -E 's|^[^:]+@[^:]+:||; s|^git@||; s|.*github\.com[:/]+||; s|\.git$||' || true)"
fi
if [ -z "$REPO" ] || [ "$REPO" = "$REPO.git" ]; then
  echo "::error::cannot determine the repository (set GITHUB_REPOSITORY)"
  exit 1
fi

# THE LIVE SURFACE AND THE MATCHER LIVE IN ONE SHARED FILE.
#
# `scripts/lib/live_gated_paths.sh` holds the list of gated paths and
# the matcher, because the MERGE-GROUP gate
# (`scripts/check-live-approval-merge-group.sh`) has to read the SAME
# list. Two copies would drift, and drift in a safety gate fails OPEN.
#
# Sourcing it here does not change this script's behaviour: the list
# and the matcher are byte-identical to the ones that were here, plus
# three entries added for the merge-queue gate (see the library for
# why each of them is part of the gate).
#
# THE LIST AND THE MATCHER
# ------------------------
#
# The live-data surface:
#
#   * db/migrations/** is the schema and data migration chain.
#   * scripts/apply-migration-live.sh, scripts/dryrun-migration.sh,
#     scripts/mark_disposable_db.sql and scripts/gus-*ledger*.sql are
#     the apply path and the live receipt ledger.
#   * scripts/live-declared-changes.txt and
#     scripts/lib/live_declared_changes.py decide WHAT may be applied.
#   * scripts/gustale-import, scripts/lib/bundle_db.py and
#     scripts/lib/db_guard.py are the live bundle writer, its
#     connection, and the guard that stands in front of them.
#   * scripts/check-live-approval.sh, the merge-group gate, its
#     workflow, and the shared list itself: the gate has to be able to
#     gate itself, or it is not a gate.
#
# The matcher:
#
#   * A path with no glob metacharacter is matched exactly, and as a
#     directory prefix -- the behaviour db/migrations/** relies on.
#   * A path WITH a glob is matched as a glob against the changed file
#     name.
#   * THE GLOB IS NEVER EXPANDED AGAINST THE FILESYSTEM. An earlier
#     version expanded it with `git ls-tree` and matched the expanded
#     list, which fails OPEN: the expansion resolves against the tree
#     at $HEAD_SHA, and a file the PR is ADDING is not always in it,
#     so the expansion can come back empty and the pattern -- the only
#     thing that would have matched -- is lost. The same trap exists
#     if the pattern is ever passed through an unquoted `$(...)`: the
#     shell pathname-expands it against the LOCAL working tree, and a
#     PR that adds a NEW gated file would sail through.
#
# So the pattern is matched directly, as a pattern, against the name of
# the file the PR changed. No expansion, no filesystem, no tree lookup.
# A file that does not exist yet is still matched, because the pattern
# is what is being tested -- not the file.

# shellcheck source=scripts/lib/live_gated_paths.sh
. "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/lib/live_gated_paths.sh"

echo "::group::the live-approval gate"

echo "--- the changed files:"

# THE HEAD MUST BE RESOLVABLE BEFORE THE DIFF MEANS ANYTHING.
#
# This gate runs from the BASE branch (pull_request_target), so the
# checkout holds the BASE repository's history -- and a pull request
# from a FORK has its head commit in the FORK's repository, not in
# this one. `git diff` against a commit that is not in the object
# store FAILS, and the old code swallowed that failure with
# `|| true`: an empty diff, read as "this PR touches nothing live",
# and the gate PASSED a pull request whose head it had never seen.
#
# That is the whole attack: a fork PR that changes db/migrations/ and
# waits for a label it will never get.
#
# GitHub mirrors every pull request's head into the BASE repository
# as refs/pull/<n>/head, so THAT is what is fetched. The fork's
# commits are then in the object store and the diff is real.
#
# If the head still cannot be resolved, the gate FAILS CLOSED. It
# cannot see what the PR changes, so it cannot clear it -- and
# "I could not look" is never "there is nothing to approve".
HEAD_SHA_RESOLVED=""
# The head must LOOK like a commit id before it is resolved. An empty
# or malformed head would otherwise be resolved by `git rev-parse` to
# whatever HEAD happens to be -- which is the base branch, so the diff
# would be empty and the gate would wave the PR through.
if printf '%s' "$HEAD_SHA" | grep -Eq '^[0-9a-f]{7,40}$'; then
  HEAD_SHA_RESOLVED="$HEAD_SHA"
fi

if [ -n "$HEAD_SHA_RESOLVED" ] && \
   ! git rev-parse --verify --quiet "${HEAD_SHA_RESOLVED}^{commit}" >/dev/null 2>&1; then
  echo "    the head commit is not in this checkout; fetching refs/pull/$PR/head"
  # GitHub mirrors EVERY pull request's head into the BASE repository
  # as refs/pull/<n>/head -- including a pull request from a FORK,
  # whose commits exist only in the fork's repository. Fetching that
  # ref is what puts the head in this object store, so the diff below
  # is a diff of what the pull request really changes.
  #
  # The fetch is NOT allowed to be optional. If it fails, the head is
  # still unknown, and an unknown head is not an empty diff.
  if git fetch --no-tags origin "+refs/pull/${PR}/head:refs/gate/pr-${PR}" >/dev/null 2>&1; then
    FETCHED_SHA="$(git rev-parse --verify --quiet "refs/gate/pr-${PR}^{commit}" 2>/dev/null || true)"
    if [ -n "$FETCHED_SHA" ]; then
      # The fetched head may be NEWER than the one the event carried:
      # the pull request moved on between the event and this run.
      # That is still this pull request's head, and judging the newest
      # one is the CONSERVATIVE choice -- more files in the diff, never
      # fewer.
      if [ "$FETCHED_SHA" != "$HEAD_SHA" ]; then
        echo "    note: the PR has moved since the event; judging its current head"
      fi
      HEAD_SHA_RESOLVED="$FETCHED_SHA"
    fi
  fi
fi

if [ -z "$HEAD_SHA_RESOLVED" ] || \
   ! git rev-parse --verify --quiet "${HEAD_SHA_RESOLVED}^{commit}" >/dev/null 2>&1; then
  echo "::error::the head commit could not be resolved -- not in this checkout, and not in refs/pull/$PR/head."
  echo "::error::The gate cannot see what this pull request changes, so it cannot clear it."
  echo "::error::A gate that cannot look does not get to say there is nothing to approve."
  echo "::endgroup::"
  echo "LIVE_APPROVAL_GATE=missing_head"
  exit 1
fi

# The diff itself must SUCCEED. `|| true` here would turn a failed
# diff into an empty one, and an empty one into a pass.
# THE DIFF MUST SEE THE FILE THAT LEFT, NOT ONLY THE FILE THAT ARRIVED.
#
# `--no-renames` is load-bearing. `git diff --name-only` has RENAME
# DETECTION ON by default, so moving a file prints only its
# DESTINATION:
#
#     $ git diff --name-only HEAD~1 HEAD      # a migration moved out
#     docs/moved.sql
#
# and `docs/moved.sql` is not a gated path -- so moving a migration OUT
# of db/migrations/ would produce an empty gated set and the gate would
# pass. The migration that left the gated tree is exactly the change
# that needs the owner's go, and it is invisible without this flag.
#
# `--no-ext-diff` and `--no-textconv` stop the diff from running any
# external driver or text conversion, which a `.gitattributes` in the
# tree could otherwise arrange. This gate reads the tree; it must not
# execute anything the tree says to execute.
#
# `-z` MAKES THE OUTPUT NUL-DELIMITED, AND THAT IS LOAD-BEARING.
#
# A git filename may contain a NEWLINE. `git diff --name-only` shows
# such a path QUOTED:
#
#     "scripts/gus-a\nxledger.sql"
#
# and that quoted form does NOT match the glob `scripts/gus-*ledger*.sql`
# -- the leading quote and the literal backslash-n are part of the
# string. So a genuinely gated file would be treated as NOT gated, and
# the gate would wave a change to the live ledger's scripts through.
#
# `-z` emits the RAW bytes, NUL between records, with no quoting at
# all. A path with a newline in it then arrives intact and the glob
# matches it as it should.
#
# THE CHANGED FILES GO TO A FILE, NOT INTO A VARIABLE.
#
# `git diff --name-only -z` writes NUL-delimited records, and a bash
# variable CANNOT HOLD A NUL BYTE: `$(...)` strips them, leaving the
# records concatenated with no separator at all. So the output goes
# straight to a file, and the file is read with `read -d ''`.
#
# A FILE PATH IS ALSO SAFER THAN A VARIABLE WITH A NEWLINE IN IT: a
# path containing a newline cannot be smuggled into a command line.
GATE_TMP="$(mktemp -d)"
CHANGED_FILE="$GATE_TMP/changed"
GATED_FILE="$GATE_TMP/gated"
# WHAT THE PR CHANGES IS COUNTED FROM WHERE IT LEFT main.
#
# Compared with the tip of main, a PR that is merely BEHIND also shows every
# file main has changed since. So #723 and #728 (2026-12-31) were asked for
# the label because of migrations and declarations that OTHER pull requests
# had already merged. GitHub's own file list, and the merge-group gate, count
# from the merge base too.
#
# `--all`: history can have more than one merge base. A file counts when it
# differs from ANY of them, so the choice of base can never hide a file. No
# merge base at all is an unknown change, and the gate fails closed.
MERGE_BASES="$(git merge-base --all "$BASE_SHA" "$HEAD_SHA_RESOLVED" 2>/dev/null || true)"
diff_from_the_merge_bases() {
  [ -n "$MERGE_BASES" ] || return 1
  local base
  : > "$GATE_TMP/raw"
  for base in $MERGE_BASES; do
    git diff --name-only -z --no-renames --no-ext-diff --no-textconv "$base" "$HEAD_SHA_RESOLVED" >> "$GATE_TMP/raw" || return 1
  done
  sort -zu "$GATE_TMP/raw" > "$CHANGED_FILE"
}
if ! diff_from_the_merge_bases; then
  echo "::error::the diff between the base and the head failed."
  echo "::error::The gate fails closed: it will not guess what a pull request touches."
  echo "::endgroup::"
  echo "LIVE_APPROVAL_GATE=diff_failed"
  exit 1
fi
if [ ! -s "$CHANGED_FILE" ]; then
  echo "(the diff came back empty — treating as NO change)"
else
  # FOR DISPLAY ONLY. The display form is newline-delimited, so a path
  # containing a newline prints across two lines -- which is why the
  # matching below never reads the display form.
  tr '\0' '\n' < "$CHANGED_FILE" | sed 's/^/    /'
fi

# Does any changed file fall inside a gated path?
#
# The patterns are the expanded form of GATED_PATHS: a literal path is
# matched exactly (and as a directory prefix), while a glob is matched
# as a glob against the changed file name.
gated_files_from "$CHANGED_FILE" "$GATED_FILE"
TOUCHES_LIVE=0
if [ -s "$GATED_FILE" ]; then
  TOUCHES_LIVE=1
fi

if [ "$TOUCHES_LIVE" -eq 0 ]; then
  echo "--- the PR does not touch the live surface — the gate passes."
  echo "::endgroup::"
  echo "LIVE_APPROVAL_GATE=not_required"
  exit 0
fi

echo "--- the PR TOUCHES the live surface:"
gated_files_for_display "$GATED_FILE" | sed 's/^/    /'

# Now the label. The timeline gives both the label's presence and WHO
# applied it, which a plain label list cannot.
#
# `gh`'s stderr goes to a PRIVATE temporary file, never to a fixed
# path.
#
# A fixed path in /tmp is wrong twice over. It COLLIDES: this host's
# `gustale` account had already created /tmp/live-approval-err, so the
# redirect failed with "Permission denied" and the gate failed closed
# for every account that did not own it -- the run could not be
# verified at all, and the failure looked like a missing approval
# rather than a missing permission. And a PREDICTABLE name in a
# world-writable directory is a symlink waiting to be pointed at some
# other file, which the redirect would then truncate.
#
# `mktemp` gives a private file this run alone, and the trap removes
# it. TMPDIR is honoured, so on an account with a scratch directory the
# file never touches /tmp at all.
ERR_FILE=$(mktemp "${TMPDIR:-/tmp}/live-approval-err.XXXXXX")
# ONE TRAP, FOR BOTH TEMPORARIES.
#
# A second `trap ... EXIT` REPLACES the first one -- it does not add to
# it. So the trap that removes the changed-file directory has to be the
# same trap that removes the error file, or one of them leaks.
cleanup() {
  rm -f "$ERR_FILE"
  rm -rf "$GATE_TMP"
}
trap cleanup EXIT

LABELS_JSON=$(gh api "repos/$REPO/issues/$PR/timeline" \
  --paginate \
  -H "Accept: application/vnd.github+json" 2>"$ERR_FILE" || true)

if [ -z "$LABELS_JSON" ]; then
  echo "::error::could not read the PR timeline — the gate fails closed"
  cat "$ERR_FILE" 2>/dev/null || true
  echo "::endgroup::"
  echo "LIVE_APPROVAL_GATE=error"
  exit 1
fi

# Pull out every (label, actor) pair for the approved-live label.
APPLIED_BY=$(printf '%s' "$LABELS_JSON" | python3 -c '
import json, sys
raw = sys.stdin.read()

# `gh api --paginate` concatenates SEVERAL JSON arrays — one per page.
# The raw_decode loop below walks every document, so a "labeled" event
# on page 3 is found just like one on page 1. Reading only the first
# document is what made the gate miss real labels.
docs, dec, idx = [], json.JSONDecoder(), 0
while idx < len(raw):
    while idx < len(raw) and raw[idx].isspace():
        idx += 1
    if idx >= len(raw):
        break
    try:
        obj, end = dec.raw_decode(raw, idx)
    except json.JSONDecodeError:
        # A trailing fragment that is not JSON: skip it rather than
        # failing the whole gate, but it must not be silently ignored
        # as a label either.
        break
    docs.append(obj)
    idx = end

label = "approved-live"

# The timeline is an EVENT LOG, not a state. A label that was applied
# and then REMOVED leaves BOTH a "labeled" and an "unlabeled" event
# behind, so counting the "labeled" events would keep an approval alive
# after it was withdrawn.
#
# The state is reconstructed by replaying the events in order:
#   labeled    -> the label is present, applied by this actor
#   unlabeled  -> the label is absent
#
# Two facts are needed at the end: whether the label is present, and who
# applied it. The label is present if the LAST label event was a
# "labeled". The actor is the one who applied it — and if somebody else
# also applied it while it was present, that is a second, unauthorised
# claim, so the list of applicants is kept and checked as a whole.
present = False
applicants = []
for doc in docs:
    if not isinstance(doc, list):
        continue
    for ev in doc:
        if not isinstance(ev, dict):
            continue
        if (ev.get("label") or {}).get("name") != label:
            continue
        kind = ev.get("event")
        if kind == "labeled":
            present = True
            actor = (ev.get("actor") or {}).get("login")
            if actor and actor not in applicants:
                applicants.append(actor)
        elif kind == "unlabeled":
            present = False
            applicants = []
if not present:
    applicants = []
print(" ".join(applicants))
')

if [ -z "$APPLIED_BY" ]; then
  echo "::error::the PR touches the live surface and has no '$LABEL' label."
  echo "::error::Merging a migration PR is the go to apply it to live."
  echo "::error::Ask Alejandro for approval, and set the label yourself."
  echo "::endgroup::"
  echo "LIVE_APPROVAL_GATE=missing_label"
  exit 1
fi

echo "--- the '$LABEL' label was applied by: $APPLIED_BY"

# Every application must be by the owner. A label applied by a bot or
# by another account does not count, even if the label is present.
#
# The count is of applications by the OWNER, and the total is of all
# applications. The label passes only when the owner applied it AND
# nobody else did. A stranger's application is not merely ignored — it
# is a second, unauthorised claim on the approval, so the gate refuses.
OWNER_APPLIED=0
TOTAL_APPLIED=0
for a in $APPLIED_BY; do
  TOTAL_APPLIED=$((TOTAL_APPLIED+1))
  if [ "$a" = "$OWNER" ]; then
    OWNER_APPLIED=$((OWNER_APPLIED+1))
  else
    # An AUTOMATION account is never the owner, whatever it is
    # named. This is the separation that makes the check above
    # mean anything: the agent's own GitHub work runs as an App, so
    # an approval it applied is attributed to the App and is refused
    # here. If the owner account ever became a bot, or the owner
    # constant ever pointed at one, this still refuses it.
    case "$a" in
      *"[bot]")
        echo "::error::the '$LABEL' label was applied by '$a' -- an automation account."
        echo "::error::A machine cannot approve a live migration. Only $OWNER can."
        ;;
      *)
        echo "::error::the '$LABEL' label was applied by '$a', who is not $OWNER."
        echo "::error::Only the owner can approve a live migration."
        ;;
    esac
  fi
done

if [ "$OWNER_APPLIED" -ne 1 ] || [ "$TOTAL_APPLIED" -ne 1 ]; then
  if [ "$OWNER_APPLIED" -eq 0 ]; then
    echo "::error::no approval by $OWNER on this PR."
  else
    echo "::error::the '$LABEL' label was applied $TOTAL_APPLIED times — the approval must be the owner's alone."
  fi
  echo "::endgroup::"
  echo "LIVE_APPROVAL_GATE=wrong_actor"
  exit 1
fi

echo "--- the approval is the owner's."
echo "::endgroup::"
echo "LIVE_APPROVAL_GATE=approved"
exit 0
