#!/usr/bin/env bash
# THE LIVE-DATA SURFACE, AND THE RULE THAT MATCHES IT.
#
# WHY THIS IS ITS OWN FILE
# -------------------------
#
# Two gates read the same list: the pull-request gate
# (`scripts/check-live-approval.sh`) and the merge-group gate
# (`scripts/check-live-approval-merge-group.sh`).
#
# They MUST agree. If the pull-request gate sees a path as gated and
# the merge-group gate does not -- or the other way round -- then a
# change can be waved through the queue that the pull-request gate
# would have stopped. Two COPIES of this list would drift, and drift
# here fails OPEN, which is the worst direction for a safety gate to
# fail in.
#
# So the list and the matcher live HERE, and both gates source this
# file. There is one list. There is one matcher.
#
# WHAT THE LIST MEANS
# -------------------
#
# A path in this list is part of "the live surface": changing it can
# change what is applied to the production database, or change the
# rules that decide what may be applied. A change to the live surface
# needs the OWNER's explicit `approved-live` label before it merges.
#
# THE GENERAL RULE
# ----------------
#
# **A file that decides whether or how live may be written is part of
# the gate** -- whether it is a migration, an importer, a connection, a
# guard, a declaration, or the gate itself.
#
# The gate has to be able to gate itself, or it is not a gate.

# The live-data surface.
#
# db/migrations/** is the schema and data migration chain -- applying one
# of these changes the live database.
#
# scripts/apply-migration-live.sh and scripts/dryrun-migration.sh are the
# GATE itself. Changing them changes what "safe" means, so a change to
# them is a change to live's safety envelope and needs the same go.
#
# The marker script decides which database is disposable. Changing it
# could un-mark production.
#
# scripts/gus-*ledger*.sql write to the LIVE ledger -- the receipt table
# that records which migrations have been applied to the production
# database. A PR that adds or edits one of these writes to live the
# moment it is merged and the script is run, exactly as a migration does,
# so it needs the same go.
#
# THE GAP THIS CLOSES
# --------------------
# The gate covered db/migrations/** and the apply scripts. It did NOT
# cover the ledger scripts, so PR #320 (the 0039 ledger row) and PR #321
# (the 0015-0051 backfill) both wrote to the live ledger and passed the
# gate without the owner's label. The gate's own docstring said "a PR
# that touches the live database's schema or its data may not be merged
# until Alejandro has explicitly approved" -- and the ledger IS live
# data. The path list was narrower than the rule it was implementing.
#
# The ledger scripts are the SANCTIONED way to write a receipt (Rule 1a
# forbids a migration from writing its own row), so they must be gated.
#
# The declaration file and the rule module are gated for the same
# reason as the apply script itself: they decide WHAT MAY BE APPLIED TO
# LIVE. The apply script was gated, but the two files that tell it what
# to allow were not -- so a PR could add a declaration line, or soften
# the rule module, and the gate would wave it through. That was the
# same class of gap the ledger scripts were.
GATED_PATHS=(
  "db/migrations"
  "scripts/apply-migration-live.sh"
  "scripts/dryrun-migration.sh"
  "scripts/mark_disposable_db.sql"
  "scripts/gus-*ledger*.sql"
  # The declaration file says WHAT the gate permits: one line per
  # migration, per table, per expected delta, bound to the migration
  # file's sha256. Adding a line to it licenses a change to live that
  # the gate would otherwise refuse, so it is part of the gate.
  "scripts/live-declared-changes.txt"
  # The rule module IS the gate's logic: it decides what counts as
  # transaction control, what a delta is, and what fails. Weakening it
  # widens live's safety envelope exactly as weakening the shell does.
  "scripts/lib/live_declared_changes.py"
  # ── the live-WRITING code, and the guard that stands in front of it ──
  #
  # THE SAME CLASS OF GAP, THREE MORE TIMES.
  #
  # The gate's rule is that a PR which touches the live surface needs
  # the owner's `approved-live` label. The "live surface" was defined
  # as the MIGRATION chain and the scripts that apply it. But a bundle
  # apply does not go through the migration chain at all -- it goes
  # through `scripts/gustale-import`, which writes to the live depth
  # tables directly. And the code that decides whether that write is
  # allowed at all is `scripts/lib/db_guard.py`.
  #
  # So the gate had a hole shaped exactly like the three gaps it had
  # already been patched for:
  #
  #   * `scripts/gustale-import` -- the live bundle IMPORTER. A PR
  #     could change what it writes, how it computes its diff, or
  #     whether it commits, and the gate would wave it through.
  #   * `scripts/lib/bundle_db.py` -- the connection the importer
  #     writes through. A PR could point it at a different database, or
  #     make it COMMIT what the importer believes is a rollback.
  #   * `scripts/lib/db_guard.py` -- the guard that decides whether ANY
  #     script may touch live, and which ones may WRITE. It is the
  #     safety envelope itself: a PR could add a script to
  #     `ALLOWED_LIVE_WRITERS` and that script would then be able to
  #     write to live without the owner ever approving it.
  #   * `scripts/check-live-approval.sh` -- the gate ITSELF. A PR
  #     could delete a path from `GATED_PATHS`, or weaken the label
  #     check, and the gate would wave THAT through. The gate has to
  #     be able to gate itself, or it is not a gate.
  #
  # The general rule these four share: **a file that decides whether
  # or how live may be written is part of the gate**, whether it is a
  # migration, an importer, a connection, a guard, or the gate.
  "scripts/gustale-import"
  "scripts/lib/bundle_db.py"
  "scripts/lib/db_guard.py"
  "scripts/check-live-approval.sh"
  # ── the merge-queue gate, and the workflow that runs it ──
  #
  # THE SAME CLASS OF GAP, AGAIN, AND THIS TIME IT MATTERS MOST.
  #
  # A `merge_group` run uses the workflow file FROM THE GROUP'S COMMIT,
  # not from the default branch. GitHub documents this: `pull_request`
  # and `merge_group` both run the workflow from the merge commit, and
  # only `pull_request_target` runs it from the default branch.
  #
  # So before the merge queue existed, the worst a PR could do by
  # editing `.github/workflows/live-approval.yml` was to weaken the
  # gate for FUTURE pull requests -- the gate that judged THIS pull
  # request still ran from the base branch. With the merge queue, the
  # same edit would decide the verdict of the very merge group that
  # carries it. A PR could edit the workflow to always succeed, and
  # the merge queue would merge it on the strength of its own edit.
  #
  # So the workflow file is gated, exactly like the gate script is.
  # A pull request that edits it needs the owner's label, which means
  # the merge group that carries the edit cannot be waved through by
  # the edit itself.
  #
  # The merge-group orchestrator and the shared list are gated for the
  # same reason: they decide what the queue will allow.
  ".github/workflows/live-approval.yml"
  "scripts/check-live-approval-merge-group.sh"
  "scripts/lib/live_gated_paths.sh"
)

# Does the changed file fall inside the gated path $1?
#
# A path with no glob metacharacter is matched exactly, and as a
# directory prefix -- the behaviour db/migrations/** relies on.
#
# A path WITH a glob is matched as a glob against the changed file name.
#
# THE GLOB IS NEVER EXPANDED AGAINST THE FILESYSTEM
# --------------------------------------------------
# An earlier version of this function expanded the glob with
# `git ls-tree` and then matched the expanded file list. That is wrong
# in a way that fails OPEN: the expansion resolves against the tree at
# $HEAD_SHA, and a file the PR is ADDING is not always in it, so the
# expansion can come back empty and the pattern -- the only thing that
# would have matched -- is lost.
#
# The same trap exists if the pattern is ever passed through an
# unquoted `$(...)`: the shell pathname-expands it against the LOCAL
# working tree, silently replacing the pattern with whatever happens to
# be on disk. The gate would then match only files that already exist
# locally, and a PR that adds a NEW gated file would sail through.
#
# So the pattern is matched directly, as a pattern, against the name of
# the file the PR changed. No expansion, no filesystem, no tree lookup.
# A file that does not exist yet is still matched, because the pattern
# is what is being tested -- not the file.
gated_match() {
  local f="$1" p="$2"
  case "$p" in
    *\*?*|*\[*)
      case "$f" in
        $p) return 0 ;;
      esac
      return 1
      ;;
    *)
      case "$f" in
        "$p"|"$p"/*) return 0 ;;
      esac
      return 1
      ;;
  esac
}

# THE GATED FILES AMONG A LIST OF CHANGED FILES.
#
# THE LIST IS NUL-DELIMITED, AND IT IS NOT A SHELL VARIABLE.
#
# BASH VARIABLES CANNOT HOLD A NUL BYTE. `$(git diff --name-only -z)`
# therefore loses every NUL: the command substitution's result is the
# records CONCATENATED with no separator at all, and no way to tell
# where one record ends and the next begins.
#
# So the list is passed as a FILE PATH, and the file is read with
# `read -d ''`, which stops at the NUL. The caller writes the NUL-
# delimited output to a temporary file and passes its path.
#
# WHY NUL AT ALL
# --------------
#
# A git filename may contain a NEWLINE. It is legal, git will store
# it, and `git diff --name-only` will show it -- QUOTED:
#
#     "scripts/gus-a\nxledger.sql"
#
# That quoted form does not match the glob `scripts/gus-*ledger*.sql`
# -- the leading quote and the literal backslash-n are part of the
# string -- so a genuinely gated file would be treated as NOT gated,
# and the gate would wave a change to the live ledger's scripts
# through.
#
# `git diff --name-only -z` emits the RAW bytes, NUL between records,
# with no quoting at all. A path containing a newline then arrives
# intact and the glob matches it as it should.
#
# So the list is NUL-delimited end to end. Nothing here is
# newline-delimited, because a newline is not a safe separator when
# the data can contain one.
#
# $1 is the PATH of a file holding the NUL-delimited changed-file
# list. The gated paths are written to $2 (also a file), NUL-
# delimited. A non-empty $2 is appended to, so several calls can
# accumulate into it.
gated_files_from() {
  local in_file="$1" out_file="$2" f p
  : > "$out_file"
  while IFS= read -r -d "" f; do
    [ -z "$f" ] && continue
    for p in "${GATED_PATHS[@]}"; do
      if gated_match "$f" "$p"; then
        printf '%s\0' "$f" >> "$out_file"
        break
      fi
    done
  done < "$in_file"
}

# THE GATED FILES, ONE PER LINE, FOR A HUMAN TO READ.
#
# $1 is the PATH of a file holding the NUL-delimited gated-file list.
#
# This is the PRINT form -- for a log, or for a message. It is NOT
# for matching, because it re-introduces the newline separator that
# the NUL-delimited form exists to avoid. A path containing a newline
# will print across two lines here, so this output must never be fed
# back into a comparison.
gated_files_for_display() {
  local in_file="$1" f
  while IFS= read -r -d "" f; do
    [ -z "$f" ] && continue
    printf '%s\n' "$f"
  done < "$in_file"
}
