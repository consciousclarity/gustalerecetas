#!/usr/bin/env bash
# The live-approval gate's own tests.
#
# The gate is a safety mechanism, so it is tested against the four cases
# that matter:
#
#   1. a PR that does NOT touch the live surface passes without a label
#   2. a PR that touches the live surface and has NO label fails
#   3. a PR that touches the live surface and has the label applied by
#      somebody OTHER than the owner fails
#   4. a PR that touches the live surface and has the label applied by
#      the owner passes
#
# The label/actor logic is exercised through the same JSON shape the
# timeline API returns, so the test parses the real decision path rather
# than a mock of it.
set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
GATE="$SCRIPT_DIR/check-live-approval.sh"

PASS=0
FAIL=0

ok()   { echo "  PASS: $1"; PASS=$((PASS+1)); }
bad()  { echo "  FAIL: $1"; FAIL=$((FAIL+1)); }

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# ── the fixture repo ──────────────────────────────────────────────────
REPO="$TMP/repo"
mkdir -p "$REPO/db/migrations" "$REPO/scripts"
cd "$REPO"
git init -q .
git config user.email t@t.t
git config user.name t
echo "-- base" > db/migrations/0001.sql
echo "-- base" > scripts/apply-migration-live.sh
echo "-- base" > apps-web.ts
git add -A
git commit -qm base
BASE=$(git rev-parse HEAD)

# ── the fake gh ───────────────────────────────────────────────────────
# A stub on PATH that returns a canned timeline, and records whether the
# script even asked for it.
mkdir -p "$TMP/bin"
cat > "$TMP/bin/gh" <<'STUB'
#!/usr/bin/env bash
# The stub answers the timeline API with whatever TIMELINE_JSON holds.
# An EMPTY TIMELINE_JSON means "the label is not there" — that is a
# normal answer, not an API failure, so it succeeds with an empty array.
if [ "${TIMELINE_STUB_MODE:-}" = "fail" ]; then
  echo "gh: could not reach the API" >&2
  exit 1
fi
if [ -n "${TIMELINE_JSON:-}" ]; then
  printf '%s' "$TIMELINE_JSON"
else
  printf '[]'
fi
exit 0
STUB
chmod +x "$TMP/bin/gh"
export PATH="$TMP/bin:$PATH"

# ── the gate under test ───────────────────────────────────────────────
# The gate resolves git diff relative to the CWD, and calls gh for the
# timeline. Both are exercised for real.

run_gate() {
  # $1 = the label JSON (or empty for "the label is not there")
  # $2 = the files to change
  # $3 = "fail" to make the timeline API unreachable
  local timeline="$1"; shift
  local files="$1"; shift
  local mode="${1:-ok}"

  cd "$REPO"
  git checkout -q "$BASE"
  for f in $files; do
    mkdir -p "$(dirname "$f")"
    echo "-- changed" > "$f"
    git add -A
  done
  git commit -qm "change: $files"
  local head
  head=$(git rev-parse HEAD)

  TIMELINE_JSON="$timeline" TIMELINE_STUB_MODE="$mode" \
    GITHUB_REPOSITORY="consciousclarity/gustale.com" \
    bash "$GATE" 1234 "$BASE" "$head" 2>&1
  echo "EXIT=$?"
}

OWNER_APPLIED='[{"event":"labeled","label":{"name":"approved-live"},"actor":{"login":"consciousclarity"}}]'
STRANGER_APPLIED='[{"event":"labeled","label":{"name":"approved-live"},"actor":{"login":"dependabot"}}]'
OTHER_LABEL='[{"event":"labeled","label":{"name":"bug"},"actor":{"login":"consciousclarity"}}]'
BOTH='[{"event":"labeled","label":{"name":"approved-live"},"actor":{"login":"dependabot"}},{"event":"labeled","label":{"name":"approved-live"},"actor":{"login":"consciousclarity"}}]'
# The timeline is an EVENT LOG. A label that was applied and then
# REMOVED leaves both events behind, and only the final state counts.
WITHDRAWN='[{"event":"labeled","label":{"name":"approved-live"},"actor":{"login":"consciousclarity"}},{"event":"unlabeled","label":{"name":"approved-live"},"actor":{"login":"consciousclarity"}}]'
# Re-applied after being withdrawn: the owner is the last actor.
REAPPLIED='[{"event":"labeled","label":{"name":"approved-live"},"actor":{"login":"consciousclarity"}},{"event":"unlabeled","label":{"name":"approved-live"},"actor":{"login":"consciousclarity"}},{"event":"labeled","label":{"name":"approved-live"},"actor":{"login":"consciousclarity"}}]'

echo "=== the live-approval gate's tests ==="

# ── 1. a PR that does not touch the live surface ─────────────────────
OUT=$(run_gate "" "apps-web.ts")
if echo "$OUT" | grep -q "EXIT=0" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=not_required"; then
  ok "a PR that does not touch the live surface passes with no label"
else
  bad "a PR that does not touch the live surface passes with no label"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 2. a migration PR with NO label ──────────────────────────────────
OUT=$(run_gate "" "db/migrations/0042_x.sql")
if echo "$OUT" | grep -q "EXIT=1" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=missing_label"; then
  ok "a migration PR with no label is blocked"
else
  bad "a migration PR with no label is blocked"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 2b. the label must be the RIGHT label ─────────────────────────────
OUT=$(run_gate "$OTHER_LABEL" "db/migrations/0042_x.sql")
if echo "$OUT" | grep -q "EXIT=1" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=missing_label"; then
  ok "a different label does not satisfy the gate"
else
  bad "a different label does not satisfy the gate"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 3. the label applied by somebody else ─────────────────────────────
OUT=$(run_gate "$STRANGER_APPLIED" "db/migrations/0042_x.sql")
if echo "$OUT" | grep -q "EXIT=1" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=wrong_actor"; then
  ok "a label applied by a non-owner is blocked"
else
  bad "a label applied by a non-owner is blocked"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 3b. the owner among several applicants ───────────────────────────
OUT=$(run_gate "$BOTH" "db/migrations/0042_x.sql")
if echo "$OUT" | grep -q "EXIT=1" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=wrong_actor"; then
  ok "a label applied by BOTH a stranger and the owner is blocked"
else
  bad "a label applied by BOTH a stranger and the owner is blocked"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 4. the label applied by the owner ────────────────────────────────
OUT=$(run_gate "$OWNER_APPLIED" "db/migrations/0042_x.sql")
if echo "$OUT" | grep -q "EXIT=0" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=approved"; then
  ok "a label applied by the owner passes"
else
  bad "a label applied by the owner passes"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 5. a WITHDRAWN approval is not an approval ───────────────────────
# The timeline keeps the "labeled" event after the label is removed, so
# a gate that only counts "labeled" events would keep honouring an
# approval that was taken back.
OUT=$(run_gate "$WITHDRAWN" "db/migrations/0042_x.sql")
if echo "$OUT" | grep -q "EXIT=1" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=missing_label"; then
  ok "a withdrawn approval does not count"
else
  bad "a withdrawn approval does not count"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 5b. re-applying after a withdrawal IS an approval ────────────────
OUT=$(run_gate "$REAPPLIED" "db/migrations/0042_x.sql")
if echo "$OUT" | grep -q "EXIT=0" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=approved"; then
  ok "an approval re-applied after a withdrawal counts"
else
  bad "an approval re-applied after a withdrawal counts"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 6. the gate itself is gated ──────────────────────────────────────
OUT=$(run_gate "$OWNER_APPLIED" "scripts/apply-migration-live.sh")
if echo "$OUT" | grep -q "EXIT=0" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=approved"; then
  ok "a change to the gate script itself requires the label"
else
  bad "a change to the gate script itself requires the label"
  echo "$OUT" | sed 's/^/      /'
fi

OUT=$(run_gate "" "scripts/apply-migration-live.sh")
if echo "$OUT" | grep -q "EXIT=1"; then
  ok "a change to the gate script is blocked without the label"
else
  bad "a change to the gate script is blocked without the label"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 6. the marker script is gated ────────────────────────────────────
OUT=$(run_gate "" "scripts/mark_disposable_db.sql")
if echo "$OUT" | grep -q "EXIT=1"; then
  ok "a change to the disposable-db marker is blocked without the label"
else
  bad "a change to the disposable-db marker is blocked without the label"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 6c. the DECLARATIONS and the RULE MODULE are gated ─────────────────
# These two files decide WHAT MAY BE APPLIED TO LIVE. The apply script
# was gated, but the files that tell it what to allow were not -- so a
# PR could add a declaration line, or soften the rule module, and the
# gate would wave the change through. That is the same class of gap as
# the ledger scripts.
OUT=$(run_gate "" "scripts/live-declared-changes.txt")
if echo "$OUT" | grep -q "EXIT=1"; then
  ok "a change to the declarations file is blocked without the label"
else
  bad "a change to the declarations file is blocked without the label"
  echo "$OUT" | sed 's/^/      /'
fi

OUT=$(run_gate "" "scripts/lib/live_declared_changes.py")
if echo "$OUT" | grep -q "EXIT=1"; then
  ok "a change to the rule module is blocked without the label"
else
  bad "a change to the rule module is blocked without the label"
  echo "$OUT" | sed 's/^/      /'
fi

# And with the owner's label they pass, like any other gated path.
OUT=$(run_gate "$OWNER_APPLIED" "scripts/live-declared-changes.txt")
if echo "$OUT" | grep -q "EXIT=0" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=approved"; then
  ok "the declarations file with the owner's label passes"
else
  bad "the declarations file with the owner's label passes"
  echo "$OUT" | sed 's/^/      /'
fi

OUT=$(run_gate "$OWNER_APPLIED" "scripts/lib/live_declared_changes.py")
if echo "$OUT" | grep -q "EXIT=0" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=approved"; then
  ok "the rule module with the owner's label passes"
else
  bad "the rule module with the owner's label passes"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 6b. the LIVE-LEDGER scripts are gated ──────────────────────────────
# The ledger scripts write to the live ledger -- the receipt table that
# records which migrations reached production. A PR that edits one of
# them writes to live when it is merged, so it needs the same go as a
# migration. Before this rule existed, PR #320 and PR #321 both passed
# the gate without the owner's label.
OUT=$(run_gate "" "scripts/gus-0039-ledger-row.sql")
if echo "$OUT" | grep -q "EXIT=1" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=missing_label"; then
  ok "a change to a live-ledger script is blocked without the label"
else
  bad "a change to a live-ledger script is blocked without the label"
  echo "$OUT" | sed 's/^/      /'
fi

# A ledger script the pattern has never seen: the glob must cover a
# script that did not exist when the pattern was written.
OUT=$(run_gate "" "scripts/gus-ledger-backfill-0015-0051.sql")
if echo "$OUT" | grep -q "EXIT=1" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=missing_label"; then
  ok "a NEW live-ledger script is blocked without the label"
else
  bad "a NEW live-ledger script is blocked without the label"
  echo "$OUT" | sed 's/^/      /'
fi

# The ledger scripts are a NORMALISED family: one that does not match
# the pattern is NOT gated, so the glob is narrow on purpose.
OUT=$(run_gate "" "scripts/gus-999-other-task.sql")
if echo "$OUT" | grep -q "EXIT=0" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=not_required"; then
  ok "a scripts/ file that is not a ledger script is not gated"
else
  bad "a scripts/ file that is not a ledger script is not gated"
  echo "$OUT" | sed 's/^/      /'
fi

# With the owner's label, the same script passes.
OUT=$(run_gate "$OWNER_APPLIED" "scripts/gus-ledger-backfill-0015-0051.sql")
if echo "$OUT" | grep -q "EXIT=0" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=approved"; then
  ok "a live-ledger script with the owner's label passes"
else
  bad "a live-ledger script with the owner's label passes"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 6d. the LIVE-WRITING code and the guard are gated ──────────────────
#
# THE SAME CLASS OF GAP, THREE MORE TIMES.
#
# The gate's "live surface" was the migration chain and the scripts that
# apply it. But a bundle apply does not go through the migration chain
# at all -- it goes through `scripts/gustale-import`, which writes to
# the live depth tables directly. And the code that decides whether
# that write is allowed is `scripts/lib/db_guard.py`.
#
# Each of these four was therefore a way to change what live gets,
# without the owner's label:
#
#   * the importer -- what it writes, how it diffs, whether it commits
#   * the connection -- which database, and whether it commits
#   * the guard -- whether a script may write to live AT ALL
#   * the gate itself -- whether the gate applies at all
#
# The rule they share: a file that decides WHETHER or HOW live may be
# written is part of the gate.
GATED_NEW_PATHS=(
  "scripts/gustale-import"
  "scripts/lib/bundle_db.py"
  "scripts/lib/db_guard.py"
  "scripts/check-live-approval.sh"
)

for gated_path in "${GATED_NEW_PATHS[@]}"; do
  OUT=$(run_gate "" "$gated_path")
  if echo "$OUT" | grep -q "EXIT=1" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=missing_label"; then
    ok "a change to $gated_path is blocked without the label"
  else
    bad "a change to $gated_path is blocked without the label"
    echo "$OUT" | sed 's/^/      /'
  fi
done

# And with the owner's label they pass, like any other gated path.
for gated_path in "${GATED_NEW_PATHS[@]}"; do
  OUT=$(run_gate "$OWNER_APPLIED" "$gated_path")
  if echo "$OUT" | grep -q "EXIT=0" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=approved"; then
    ok "$gated_path with the owner's label passes"
  else
    bad "$gated_path with the owner's label passes"
    echo "$OUT" | sed 's/^/      /'
  fi
done

# A label applied by somebody ELSE is still not a go, for these paths
# too. The importer and the guard are exactly the files where a
# stranger's label must not be enough.
for gated_path in "${GATED_NEW_PATHS[@]}"; do
  OUT=$(run_gate "$STRANGER_APPLIED" "$gated_path")
  if echo "$OUT" | grep -q "EXIT=1" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=wrong_actor"; then
    ok "a stranger's label does not unlock $gated_path"
  else
    bad "a stranger's label does not unlock $gated_path"
    echo "$OUT" | sed 's/^/      /'
  fi
done

# The gate must be able to gate ITSELF: changing the gate's own source
# is exactly the change that would otherwise let everything through.
# The same test asserts the WHOLE FILE is gated, not just a path in it
# -- so deleting a line from GATED_PATHS is itself a gated change.
OUT=$(run_gate "" "scripts/check-live-approval.sh")
if echo "$OUT" | grep -q "EXIT=1"; then
  ok "editing the gate itself is blocked without the label"
else
  bad "editing the gate itself is blocked without the label"
  echo "$OUT" | sed 's/^/      /'
fi

# ── THE GATE'S OWN WORKFLOW IS GATED ────────────────────────────────
#
# THIS IS THE MERGE-QUEUE INVARIANT.
#
# A `merge_group` run uses the workflow file FROM THE GROUP'S COMMIT,
# not from the default branch. GitHub documents this: `pull_request`
# and `merge_group` both run the workflow from the merge commit, and
# only `pull_request_target` runs it from the default branch.
#
# So a pull request that edits `.github/workflows/live-approval.yml`
# would otherwise decide the verdict of the very merge group that
# carries the edit: it could edit the workflow to always succeed, and
# the queue would merge it on the strength of its own edit.
#
# The gate's answer is that the workflow file is part of the live
# surface, so editing it needs the owner's label like any other
# change to live's safety envelope.
OUT=$(run_gate "" ".github/workflows/live-approval.yml")
if echo "$OUT" | grep -q "EXIT=1"; then
  ok "editing the gate's own workflow is blocked without the label"
else
  bad "editing the gate's own workflow is blocked without the label"
  echo "$OUT" | sed 's/^/      /'
fi

# The merge-group gate and the shared list are gated for the same
# reason: they decide what the QUEUE will allow.
OUT=$(run_gate "" "scripts/check-live-approval-merge-group.sh")
if echo "$OUT" | grep -q "EXIT=1"; then
  ok "editing the merge-group gate is blocked without the label"
else
  bad "editing the merge-group gate is blocked without the label"
  echo "$OUT" | sed 's/^/      /'
fi

OUT=$(run_gate "" "scripts/lib/live_gated_paths.sh")
if echo "$OUT" | grep -q "EXIT=1"; then
  ok "editing the shared gated-path list is blocked without the label"
else
  bad "editing the shared gated-path list is blocked without the label"
  echo "$OUT" | sed 's/^/      /'
fi

# ── A RENAME OUT OF THE GATED TREE IS STILL GATED ───────────────────
#
# `git diff --name-only` has RENAME DETECTION ON by default, so moving
# a migration prints only its DESTINATION:
#
#     $ git diff --name-only HEAD~1 HEAD
#     docs/moved.sql
#
# and `docs/moved.sql` is not a gated path -- so moving a migration OUT
# of db/migrations/ produced an empty gated set and the gate PASSED.
# The migration that left the gated tree is exactly the change that
# needs the owner's go, and it was invisible.
#
# The fix is `--no-renames`, so the file that LEFT is named too.
cd "$REPO"
git checkout -q "$BASE"
mkdir -p db/migrations docs
git mv db/migrations/0001.sql docs/moved.sql
git commit -qm "rename: move the migration out of the gated tree"
RENAME_HEAD=$(git rev-parse HEAD)
TIMELINE_JSON="" TIMELINE_STUB_MODE="ok" \
  GITHUB_REPOSITORY="consciousclarity/gustale.com" \
  bash "$GATE" 1234 "$BASE" "$RENAME_HEAD" 2>&1 > /tmp/rename-gate-out.txt
RENAME_EXIT=$?
if [ "$RENAME_EXIT" -eq 1 ] && grep -q "LIVE_APPROVAL_GATE=missing_label" /tmp/rename-gate-out.txt; then
  ok "moving a migration OUT of db/migrations is blocked without the label"
else
  bad "moving a migration OUT of db/migrations is blocked without the label"
  sed 's/^/      /' /tmp/rename-gate-out.txt
fi
# Put the fixture back for the tests that follow.
git checkout -q "$BASE"

# ── A FILENAME CONTAINING A NEWLINE IS STILL A GATED PATH ───────────
#
# A git filename may contain a NEWLINE. It is legal, git stores it, and
# `git diff --name-only` shows it QUOTED:
#
#     "scripts/gus-a\nxledger.sql"
#
# The quoted form does NOT match the glob `scripts/gus-*ledger*.sql` --
# the leading quote and the literal backslash-n are part of the string.
# So a file whose real name IS `scripts/gus-a<newline>xledger.sql`
# would be treated as NOT gated, and a change to the live ledger's
# scripts would sail through.
#
# The fix is `git diff --name-only -z`, which emits the RAW bytes with
# a NUL between records and no quoting at all.
cd "$REPO"
git checkout -q "$BASE"
git branch -f newline-test "$BASE" 2>/dev/null || true
git checkout -q newline-test
mkdir -p scripts
NL_PATH=$(printf 'scripts/gus-a\nxledger.sql')
printf 'evil\n' > "$NL_PATH"
git add -A
git commit -qm "a gated filename containing a newline"
NEWLINE_HEAD=$(git rev-parse HEAD)
TIMELINE_JSON="" TIMELINE_STUB_MODE="ok" \
  GITHUB_REPOSITORY="consciousclarity/gustale.com" \
  bash "$GATE" 1235 "$BASE" "$NEWLINE_HEAD" > /tmp/newline-gate-out.txt 2>&1
NEWLINE_EXIT=$?
if [ "$NEWLINE_EXIT" -eq 1 ] && grep -q "LIVE_APPROVAL_GATE=missing_label" /tmp/newline-gate-out.txt; then
  ok "a gated filename containing a newline is blocked without the label"
else
  bad "a gated filename containing a newline is blocked without the label"
  sed 's/^/      /' /tmp/newline-gate-out.txt
fi
git checkout -q "$BASE"

# A file that merely LOOKS like a gated one is not gated. The patterns
# are exact, so a sibling in the same directory is ordinary code.
OUT=$(run_gate "" "scripts/gustale-import-helper.sh")
if echo "$OUT" | grep -q "EXIT=0" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=not_required"; then
  ok "a file that only resembles a gated path is not gated"
else
  bad "a file that only resembles a gated path is not gated"
  echo "$OUT" | sed 's/^/      /'
fi

OUT=$(run_gate "" "scripts/lib/bundle_db_helper.py")
if echo "$OUT" | grep -q "EXIT=0" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=not_required"; then
  ok "a helper beside a gated module is not gated"
else
  bad "a helper beside a gated module is not gated"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 7. FAIL CLOSED: the timeline API failing must fail the gate ───────
OUT=$(run_gate "" "db/migrations/0042_x.sql" fail)
if echo "$OUT" | grep -q "EXIT=1" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=error"; then
  ok "the gate fails closed when the timeline cannot be read"
else
  bad "the gate fails closed when the timeline cannot be read"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 8. a PR that does not touch the live surface passes even when the
#       timeline API is unreachable — the gate is not consulted at all,
#       so an API outage cannot block ordinary work. ───────────────────
OUT=$(run_gate "" "apps-web.ts" fail)
if echo "$OUT" | grep -q "EXIT=0" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=not_required"; then
  ok "an ordinary PR is not blocked by a timeline API outage"
else
  bad "an ordinary PR is not blocked by a timeline API outage"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 9. a FORK PR: the head is NOT in the checkout ─────────────────────
# THE REPORTED BUG, REPRODUCED FOR REAL.
#
# The gate used to compute the changed files with
#
#     git diff --name-only "$BASE_SHA" "$HEAD_SHA" || true
#
# This gate runs from the BASE branch (pull_request_target), so the
# checkout holds the BASE repository's history. A pull request from a
# FORK has its head commit in the FORK's repository -- the base
# checkout does not have it -- so `git diff` FAILS. `|| true` turned
# that failure into an EMPTY diff, the empty diff into "this PR
# touches nothing live", and the gate PASSED a fork PR that changed
# db/migrations/ and had never been looked at.
#
# The fix fetches refs/pull/<n>/head first. This test builds that
# situation for real: the head commit exists ONLY in the remote, under
# refs/pull/1234/head, and is absent from the checkout.
FORK_BARE="$TMP/fork.git"
FORK_WORK="$TMP/fork-work"
git init -q --bare "$FORK_BARE"
git clone -q "$REPO" "$FORK_WORK" 2>/dev/null
cd "$FORK_WORK"
# The clone does not inherit the fixture repo's local identity, and
# this host's global identity has an EMPTY name -- so without this the
# commit fails and the test would silently test nothing.
git config user.email t@t.t
git config user.name t
git checkout -q "$BASE" 2>/dev/null || true
mkdir -p db/migrations
echo "-- fork change" > db/migrations/0099_fork.sql
git add -A
git commit -qm "fork: a migration"
FORK_HEAD=$(git rev-parse HEAD)
git push -q "$FORK_BARE" "HEAD:refs/pull/1234/head" 2>/dev/null

cd "$REPO"
git remote add origin "$FORK_BARE" 2>/dev/null || true
OUT=$(TIMELINE_JSON="" GITHUB_REPOSITORY="consciousclarity/gustale.com" \
      bash "$GATE" 1234 "$BASE" "$FORK_HEAD" 2>&1; echo "EXIT=$?")
if echo "$OUT" | grep -q "EXIT=1" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=missing_label"; then
  ok "a fork PR whose head is only in refs/pull/N/head is judged, not waved through"
else
  bad "a fork PR whose head is only in refs/pull/N/head is judged, not waved through"
  echo "$OUT" | sed 's/^/      /'
fi

# And with the owner's label, that same fork PR is approved -- which
# proves the fetch produced a REAL diff of the fork's own commit, and
# not an empty one.
OUT=$(TIMELINE_JSON="$OWNER_APPLIED" GITHUB_REPOSITORY="consciousclarity/gustale.com" \
      bash "$GATE" 1234 "$BASE" "$FORK_HEAD" 2>&1; echo "EXIT=$?")
if echo "$OUT" | grep -q "EXIT=0" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=approved"; then
  ok "a fork PR with the owner's label passes (the diff is the fork's real diff)"
else
  bad "a fork PR with the owner's label passes (the diff is the fork's real diff)"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 10. a head that CANNOT be resolved fails the gate CLOSED ─────────
# The head is unknown: it is in no checkout and in no pull ref. The
# gate cannot see what the PR changes, so it must not clear it.
NOHEAD_REPO="$TMP/nohead-repo"
mkdir -p "$NOHEAD_REPO/db/migrations"
cd "$NOHEAD_REPO"
git init -q .
git config user.email t@t.t
git config user.name t
echo "-- base" > db/migrations/0001.sql
git add -A
git commit -qm base
NOHEAD_BASE=$(git rev-parse HEAD)
OUT=$(TIMELINE_JSON="$OWNER_APPLIED" GITHUB_REPOSITORY="consciousclarity/gustale.com" \
      bash "$GATE" 999 "$NOHEAD_BASE" "0000000000000000000000000000000000000000" 2>&1; echo "EXIT=$?")
if echo "$OUT" | grep -q "EXIT=1" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=missing_head"; then
  ok "a PR whose head cannot be resolved FAILS the gate (it is not 'nothing to approve')"
else
  bad "a PR whose head cannot be resolved FAILS the gate (it is not 'nothing to approve')"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 11. a diff that ERRORS also fails the gate CLOSED ────────────────
# The head is there but the BASE is not, so the diff cannot be
# computed. `|| true` used to turn that into an empty diff and a
# pass. It must not.
OUT=$(TIMELINE_JSON="$OWNER_APPLIED" GITHUB_REPOSITORY="consciousclarity/gustale.com" \
      bash "$GATE" 999 "0000000000000000000000000000000000000000" "$NOHEAD_BASE" 2>&1; echo "EXIT=$?")
if echo "$OUT" | grep -q "EXIT=1" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=diff_failed"; then
  ok "a PR whose diff cannot be computed FAILS the gate"
else
  bad "a PR whose diff cannot be computed FAILS the gate"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 12. an AUTOMATION account's approval is not an approval ───────────
# The gate must be able to tell the OWNER from a MACHINE. The agent's
# own GitHub work runs as an App, and an App's label application is
# attributed to the App -- so this is the case the separation exists
# for: a bot's label must never unlock a live migration.
BOT_APPLIED='[{"event":"labeled","label":{"name":"approved-live"},"actor":{"login":"gustale-bot[bot]"}}]'
OUT=$(run_gate "$BOT_APPLIED" "db/migrations/0042_x.sql")
if echo "$OUT" | grep -q "EXIT=1" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=wrong_actor"; then
  ok "a label applied by the App (a bot) does not unlock a live migration"
else
  bad "a label applied by the App (a bot) does not unlock a live migration"
  echo "$OUT" | sed 's/^/      /'
fi

# ── 13. a PR that is only BEHIND main ─────────────────────────────────
# main gained a migration after the PR branched off. That is not a change of
# this PR (#723 and #728, 2026-12-31).
BEHIND_REPO="$TMP/behind-repo"
mkdir -p "$BEHIND_REPO/db/migrations"
cd "$BEHIND_REPO"
git init -q .
git config user.email t@t.t
git config user.name t
commit_file() { mkdir -p "$(dirname "$1")"; echo "$2" > "$1"; git add -A; git commit -qm "$1: $2"; git rev-parse HEAD; }
judge() {
  # $1 = main, $2 = the PR's head, $3 = exit code, $4 = verdict, $5 = the name
  OUT=$(TIMELINE_JSON="" GITHUB_REPOSITORY="consciousclarity/gustale.com" \
        bash "$GATE" 1234 "$1" "$2" 2>&1; echo "EXIT=$?")
  if echo "$OUT" | grep -q "EXIT=$3" && echo "$OUT" | grep -q "LIVE_APPROVAL_GATE=$4"; then
    ok "$5"
  else
    bad "$5"
    echo "$OUT" | sed 's/^/      /'
  fi
}
START=$(commit_file db/migrations/0001.sql base)
MAIN=$(commit_file db/migrations/0002.sql "merged by another PR")
git checkout -q "$START"
WEB_PR=$(commit_file apps-web.ts "the PR")
judge "$MAIN" "$WEB_PR" 0 not_required "a PR that is only behind main needs no label for main's own migration"
git merge -q --no-edit "$MAIN"
judge "$MAIN" "$(git rev-parse HEAD)" 0 not_required "the same PR after 'Update branch' needs no label"
REVERTS=$(git rm -q db/migrations/0002.sql && git commit -qm "drop it" && git rev-parse HEAD)
judge "$MAIN" "$REVERTS" 1 missing_label "a PR that merged main and then removes its migration is blocked"
git checkout -q "$START"
judge "$MAIN" "$(commit_file db/migrations/0003.sql "the PR")" 1 missing_label "a PR that is behind AND adds a migration is blocked"
git checkout -q "$START"
judge "$MAIN" "$(commit_file db/migrations/0002.sql "another text")" 1 missing_label "a PR that is behind and writes main's migration differently is blocked"

# Two merge bases: main and the PR have merged each other's first commit.
# The PR then takes main's migration back. Seen from one of the two bases
# nothing is changed, so only the union of both shows it.
git checkout -q "$START"
A=$(commit_file db/migrations/0004.sql "on main")
git checkout -q "$START"
B=$(commit_file apps-web.ts "on the PR")
CROSS_MAIN=$(git checkout -q "$A" && git merge -q --no-edit "$B" && git rev-parse HEAD)
git checkout -q "$B"
git merge -q --no-edit "$A"
git rm -q db/migrations/0004.sql
git commit -qm "take it back"
CROSS_PR=$(git rev-parse HEAD)
if [ "$(git merge-base --all "$CROSS_MAIN" "$CROSS_PR" | wc -l)" -eq 2 ]; then
  ok "the fixture has two merge bases"
else
  bad "the fixture has two merge bases"
fi
judge "$CROSS_MAIN" "$CROSS_PR" 1 missing_label "with two merge bases a removed migration cannot hide"

git checkout -q --orphan unrelated
git commit -qm "no common history"
judge "$MAIN" "$(git rev-parse HEAD)" 1 diff_failed "a PR without any common history FAILS the gate"

echo ""
echo "=== the live-approval gate: $PASS passed, $FAIL failed ==="
[ "$FAIL" -eq 0 ] || exit 1
exit 0
