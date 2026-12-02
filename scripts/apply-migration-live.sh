#!/usr/bin/env bash
# The live-DB gate for the atlas schema (RULES.md §3, KANBAN.md §4):
#
#   snapshot -> dry-run on a copy -> apply + count check IN ONE
#   transaction -> independent verification
#
# WHAT THIS SCRIPT ACTUALLY DOES, IN ORDER
# -----------------------------------------
#   0. read the DECLARATIONS for this migration, and refuse the
#      migration if it carries transaction control the gate does not
#      control
#   1. THE SNAPSHOT -- the counts BEFORE the write
#   1b. THE FIXTURE CHECK -- the fixtures must NOT be on live
#   2. THE DRY RUN -- a copy of live, restored on the DEDICATED TEST
#      Postgres, the migration run on it, the count check run on it, the
#      atlas constraint suite run on it. A failure here STOPS
#      EVERYTHING: live is not touched at all. This runs BEFORE the
#      live apply -- the old gate ran it AFTER, which meant a dry-run
#      failure was discovered only once live had already changed.
#   3. THE APPLY -- the migration AND the count check, in ONE
#      transaction, so a failed check ROLLS THE MIGRATION BACK and live
#      is unchanged
#   4. INDEPENDENT VERIFICATION -- the counts are read back on a
#      separate connection and compared against the declared deltas
#
# THE COUNT CHECK, AND WHY IT IS INSIDE THE TRANSACTION
# ----------------------------------------------------
# A migration may change the row count of a table only if it DECLARES
# that change, in `scripts/live-declared-changes.txt`, bound to the
# migration file's sha256. An undeclared change -- or a change that is
# not exactly the declared delta -- is a FAILURE.
#
# The check runs in the SAME transaction as the migration. That is the
# whole point, and it is not a detail:
#
#   * If the check ran AFTER the apply, a failed check would only be
#     DETECTED. The change would already be committed, and nothing
#     would roll it back.
#   * A migration that carries its own `BEGIN;`/`COMMIT;` would
#     COMMIT the gate's transaction early -- the check would then run
#     against an already-committed state, and a failed check would NOT
#     roll anything back. That is not a theoretical hole: it is what
#     `gus-244` and `gus-249` do, and what the pilot's four migrations
#     all do.
#
# So the gate SPLICES the migration's own transaction wrapper out, wraps
# the body itself, and runs the check before the COMMIT. The file on
# disk is never edited, so `scripts/check-migrations-are-transactional.py`
# -- which requires every migration to carry its own wrapper -- keeps
# passing.
#
# The proof that this works -- that a failed check rolls the migration
# back, and that the OLD way did not -- is in
# `scripts/test-live-declared-changes.py`.
#
# WHERE THE COPY RUNS
# -------------------
# The constraint tests run on a COPY of live, and that copy is created
# and dropped on the DEDICATED TEST POSTGRES (gustale-test-postgres,
# 127.0.0.1:5434) -- NEVER on the production cluster. `DROP DATABASE` and
# `CREATE DATABASE` are cluster-scoped, so a throwaway database on
# `shared-postgres` is a hazard for the live site AND for the five other
# projects' databases on that cluster. This script used to do exactly
# that; it was the reason the owner applied 0052 with psql directly on
# 2026-11-09 rather than through this gate.
#
# The LIVE database is touched here in exactly three ways: a read-only
# `pg_dump` snapshot, the apply itself, and read-only verification
# queries. It is never created, never dropped, never marked disposable.
#
# Usage: apply-migration-live.sh <migration.sql> [expect-db-name]
set -euo pipefail

# The repo root, so the script works from any directory.
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# The rule module's directory, ABSOLUTE. The Python blocks below import
# `live_declared_changes` from it. It is absolute on purpose: a
# relative "scripts/lib" only resolves when the current directory
# happens to be the repo root, and a gate that silently imports a
# DIFFERENT copy of its own rules is a gate that can pass with rules
# nobody is reading.
export GUSTALE_SCRIPT_LIB="${REPO_ROOT}/scripts/lib"

# The PRODUCTION container. It is the live `gustale` database's
# Postgres, and it is shared with five other projects' databases.
#
# It is overridable ONLY so the script can be exercised against a
# stand-in in the sandbox -- a test that can only run against production
# is a test that never runs. The default is the production container,
# and `scripts/check-no-production-db-drops.py` reads the DEFAULT, not
# this variable, so overriding it cannot smuggle a cluster-scoped
# statement past the scanner.
PROD_PG_CONTAINER="${GUSTALE_PROD_PG_CONTAINER:-shared-postgres}"

# The live database's name. NOT overridable.
#
# The old gate took this from `GUSTALE_LIVE_DB_NAME`, and that variable
# could point the gate at a DIFFERENT database -- which is a way to
# widen what the gate touches, and `docs/DATABASE-SAFETY.md` §2 says
# every variable in the guard can only ever narrow what is permitted.
#
# The sandbox exercise does not need it: the stand-in runs the same
# `gustale` name in a different CONTAINER, and the container is what
# the variable below overrides.
DB="gustale"

MIGRATION="${1:?usage: apply-migration-live.sh <migration.sql>}"
# The migration path is absolute, so the script works from any directory.
case "$MIGRATION" in
  /*) ;;
  *) MIGRATION="${REPO_ROOT}/${MIGRATION}" ;;
esac

# A PRIVATE temporary directory for this run's scratch files.
#
# WHY NOT A HARDCODED /tmp PATH
# ------------------------------
# The gate used to write its scratch files to fixed names in /tmp
# (/tmp/atlas_live_assertions.sql and friends). That breaks on any host
# with `fs.protected_regular = 2` -- the default on Ubuntu -- because
# that sysctl refuses to open for write a file in a world-writable
# sticky directory that the writer does not own. The live VPS runs it.
#
# So the gate, running as root, could not overwrite a /tmp/atlas_*.sql
# left behind by an earlier run under the `gustale` account, and it
# died at step 2 with "Permission denied" -- AFTER the snapshot, BEFORE
# the apply, which is the safe place to die, but it still made the
# migration unapplyable until the stale file was deleted by hand.
#
# `mktemp -d` gives this run a directory it alone owns. Nothing else on
# the host can be at that path, so the write cannot be refused, and the
# directory is removed on exit so the scratch files do not outlive the
# run. This is the same convention the rest of scripts/ already uses.
GATE_TMP="$(mktemp -d "${TMPDIR:-/tmp}/gustale-live-gate.XXXXXXXX")"
SNAPSHOT_FILE="${GATE_TMP}/atlas_live_snapshot.txt"
AFTER_FILE="${GATE_TMP}/atlas_live_after.txt"
ASSERTIONS_FILE="${GATE_TMP}/atlas_live_assertions.sql"
SPLICED_FILE="${GATE_TMP}/atlas_live_spliced.sql"
DECLARED_FILE="${GATE_TMP}/atlas_live_declared.txt"

# The gate's scratch files, AND the copy it makes, are cleaned up on
# exit -- including when the gate fails part-way. A copy left behind on
# the test Postgres is a copy that outlives its run.
COPY_DB=""
cleanup_gate_tmp() {
  rm -rf "$GATE_TMP"
  if [ -n "$COPY_DB" ]; then
    # shellcheck source=scripts/lib/test_pg.sh
    source "${REPO_ROOT}/scripts/lib/test_pg.sh" 2>/dev/null || true
    test_pg_drop "$COPY_DB" >/dev/null 2>&1 || true
  fi
}
trap cleanup_gate_tmp EXIT

if [ ! -f "$MIGRATION" ]; then
  echo "FAILED: the migration file '$MIGRATION' does not exist." >&2
  exit 1
fi

# ---------------------------------------------------------------------------
echo "=== 0. THE DECLARATIONS AND THE TRANSACTION CHECK ==="
#
# The rules live in a Python module, because they are the part of the
# gate that matters most and the part that is hardest to see in shell.
# The module is driven by `scripts/test-live-declared-changes.py`, which
# proves it can fail.
# THERE IS EXACTLY ONE DECLARATIONS FILE, AND IT IS IN THE REPO.
#
# There is no environment variable that points the gate at a different
# one, and that is deliberate. `docs/DATABASE-SAFETY.md` §2 says every
# variable in the guard may only ever NARROW what is permitted -- there
# is no variable that widens it. A variable naming the declarations
# file would WIDEN it: a file with fewer declarations for a table
# would let a change through that the repo's file refuses, and a file
# with an extra declaration would allow a change the repo never
# approved. So there is no such variable.
#
# The file is read from the repo, so the declarations travel with the
# code that is reviewed, and a change to either is a change to the
# same PR.
DECLARATIONS_FILE="${REPO_ROOT}/scripts/live-declared-changes.txt"
if [ ! -f "$DECLARATIONS_FILE" ]; then
  echo "FAILED: the declarations file '$DECLARATIONS_FILE' does not exist." >&2
  exit 1
fi

MIGRATION_SHA="$(sha256sum "$MIGRATION" | awk '{print $1}')"
echo "  the migration:  $(basename "$MIGRATION")"
echo "  its sha256:     ${MIGRATION_SHA}"

# The declarations for THIS migration, and the refusal if the migration
# carries transaction control the gate does not control.
#
# The two checks run together, and both can REFUSE the migration before
# anything is written to live.
#
# THE DECLARATIONS FILE IS PARSED EXACTLY ONCE.
#
# The parsed deltas are written to $DECLARED_FILE, and the SQL count
# check below reads THAT FILE -- it does not re-parse the
# declarations. A second parse would be a second chance for the file
# to disagree with itself: the deltas the gate PRINTS and the deltas
# the gate ENFORCES would come from two different reads, and the
# printed ones are what a reviewer reads.
set +e
DECLARATION_OUT="$(python3 - "$DECLARATIONS_FILE" "$MIGRATION" "$MIGRATION_SHA" "$SPLICED_FILE" "$DECLARED_FILE" <<'PYEOF' 2>&1
import os
import sys

sys.path.insert(0, os.environ["GUSTALE_SCRIPT_LIB"])
import live_declared_changes as ldc

declarations_file, migration_file, sha = sys.argv[1], sys.argv[2], sys.argv[3]
spliced_file, declared_file = sys.argv[4], sys.argv[5]
migration_name = os.path.basename(migration_file)

try:
    with open(declarations_file, encoding="utf-8") as handle:
        declared = ldc.parse_all_declarations(handle.read())
except ldc.DeclarationError as exc:
    print(f"DECLARATIONS_REFUSED: {exc}")
    sys.exit(1)

with open(migration_file, encoding="utf-8", errors="replace") as handle:
    text = handle.read()

findings = ldc.check_transaction_safety(text)
if findings:
    print("TRANSACTION_REFUSED:")
    for finding in findings:
        print(f"  {finding}")
    sys.exit(1)

# The spliced body, written out for the gate to use.
spliced = ldc.splice_transaction(text)
with open(spliced_file, "w", encoding="utf-8") as handle:
    handle.write(spliced)

# The deltas this migration declares, keyed by table.
#
# `declarations_for` filters on the TYPE of the declaration, so a
# BUNDLE declaration in the file -- which is a different kind of
# binding, and is authorized by a different gate -- can never
# contribute a delta here.
deltas = ldc.declarations_for(declared, sha)

# The machine-readable list, written ONCE, from the parse above.
#
# The delta is written SIGNED -- '+0', '-3' -- not '0' and '3'. The
# shape check in the shell (awk) requires the signed form, because a
# signed delta says what the change IS: a deletion reads '-3' and an
# addition reads '+3', where the bare number '3' says only how much.
#
# The writer and the check must agree on the shape, so they are both
# driven by the same rule: a sign, then the digits.
with open(declared_file, "w", encoding="utf-8") as handle:
    for table, delta in sorted(deltas.items()):
        handle.write(f"{table}\t{delta:+d}\n")

for table, delta in sorted(deltas.items()):
    print(f"DECLARED: {table} {delta:+d}")
if not deltas:
    print("DECLARED: (none -- this migration may not change any table's count)")
PYEOF
)"
DECLARATION_RC=$?
set -e

if [ "$DECLARATION_RC" -ne 0 ]; then
  echo "$DECLARATION_OUT"
  echo ""
  echo "FAILED: the gate refuses this migration. Nothing was written to live."
  exit 1
fi

echo "$DECLARATION_OUT" | sed 's/^/  /'

if [ ! -f "$SPLICED_FILE" ]; then
  echo "FAILED: the spliced migration was not written to '$SPLICED_FILE'." >&2
  exit 1
fi

if [ ! -f "$DECLARED_FILE" ]; then
  echo "FAILED: the declared deltas were not written to '$DECLARED_FILE'." >&2
  exit 1
fi

# The declared deltas were written to $DECLARED_FILE by the parse above.
#
# This block does NOT re-parse the declarations file. It used to, and
# that was a real hazard: the deltas the gate PRINTS and the deltas
# the gate ENFORCES came from two separate reads of the same file, so
# the two could disagree -- and the printed ones are the ones a
# reviewer reads. One parse, one set of deltas, printed and enforced
# from the same source.
#
# The file is checked for shape instead. It must exist, and every line
# must be 'table<TAB>delta'. A malformed line here would mean the
# writer and the reader disagree, which is exactly the hazard this
# change removes, so it is refused loudly rather than ignored.
if [ -s "$DECLARED_FILE" ]; then
  if ! awk -F'\t' 'NF != 2 || $1 !~ /^[a-z_][a-z0-9_]*$/ || $2 !~ /^[+-][0-9]+$/ { exit 1 }' "$DECLARED_FILE"; then
    echo "FAILED: the declared deltas in '$DECLARED_FILE' are malformed." >&2
    cat "$DECLARED_FILE" >&2
    exit 1
  fi
fi

# ---------------------------------------------------------------------------
echo ""
echo "=== 1. THE SNAPSHOT — the counts BEFORE the write ==="
#
# The tables are COUNTED DYNAMICALLY, not from a hand-kept list.
#
# The old gate had three hand-kept lists -- the BEFORE query, the AFTER
# query, and the expected-counts file -- and they had already drifted
# apart: `relation_types` was in the BEFORE query and NOT in the AFTER
# query, so its "documented change" exemption checked nothing at all.
#
# Enumerating from `pg_class` means a table the gate does not know
# about is still counted, and a table that does not exist yet is
# counted as zero -- so a migration that CREATES a table must declare
# it.
# The count query, built from the table list.
TABLES_SQL="$(docker exec -u postgres "$PROD_PG_CONTAINER" psql -U postgres -d "$DB" -t -A -c "
SELECT string_agg(format('SELECT %L||count(*) FROM %I.%I', c.relname, n.nspname, c.relname), ' UNION ALL ')
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r','p')
  AND c.relname NOT IN ('gustale_disposable_database','publish_credential');")"

if [ -z "$TABLES_SQL" ]; then
  echo "FAILED: the live database has no countable tables." >&2
  exit 1
fi

docker exec -u postgres "$PROD_PG_CONTAINER" psql -U postgres -d "$DB" -t -A -F'|' -c "$TABLES_SQL" \
  | tee "$SNAPSHOT_FILE"

TABLE_COUNT=$(wc -l < "$SNAPSHOT_FILE")
echo "  the snapshot holds $TABLE_COUNT table counts"
if [ "$TABLE_COUNT" -eq 0 ]; then
  echo "FAILED: the snapshot is empty. A gate that counted nothing checks nothing." >&2
  exit 1
fi

# ---------------------------------------------------------------------------
echo ""
echo "=== 1b. THE FIXTURE CHECK — the fixtures must NOT be on live ==="
#
# The brief's §13: "Fixtures never enter the live database or the
# production content pipeline."
#
# The fixtures are a SEED (packages/db/seed-atlas-fixtures.sql) and the
# live migration chain never runs it. But a seed could be applied by
# hand, or a migration could carry one by accident, so the gate CHECKS
# rather than trusting the chain.
#
# If a fixture row is here, the gate STOPS — before it writes anything.
#
# THE CHECK FAILS CLOSED. It used to end in `2>/dev/null || echo "0"`,
# which reads a QUERY ERROR as "no fixtures" -- so a broken query
# silently passed the check. An error here is an error, not a zero.
FIXTURE_ROWS=$(docker exec -u postgres "$PROD_PG_CONTAINER" psql -U postgres -d "$DB" -tAc "
  SELECT
    (SELECT count(*) FROM dish_place_associations WHERE provenance = 'atlas_fixture')
    + (SELECT count(*) FROM statements WHERE qualifiers->>'provenance' = 'atlas_fixture');
")
if [ -z "$FIXTURE_ROWS" ]; then
  echo "FAILED: the fixture check did not run. The gate cannot verify the live database." >&2
  exit 1
fi
if [ "$FIXTURE_ROWS" != "0" ]; then
  echo "FAILED: the live database carries $FIXTURE_ROWS FIXTURE row(s)."
  echo "The fixtures are CI/dev only (brief §13) and must never be on live."
  echo "The gate will not run while a fixture is present."
  exit 1
fi
echo "  the live database carries no fixture row — correct"

# ---------------------------------------------------------------------------
echo ""
echo "=== 2. THE DRY RUN — on a COPY, on the TEST Postgres ==="
#
# The copy is made from a READ-ONLY `pg_dump` of live, and it lives on
# the DEDICATED TEST POSTGRES (gustale-test-postgres, 127.0.0.1:5434).
# NEVER on the production cluster.
#
# The migration AND the count check run on the copy FIRST. If either
# fails there, the gate stops before live is touched at all. This is
# the rehearsal; the apply in step 3 is the real thing.
#
# The old gate did this in the WRONG ORDER: the copy was taken AFTER
# the live apply, so the "dry run" ran against an already-migrated
# database and proved only that the migration was idempotent.
#
# shellcheck source=scripts/lib/test_pg.sh
source "${REPO_ROOT}/scripts/lib/test_pg.sh"

if ! test_pg_status >/dev/null 2>&1; then
  echo "  starting the test Postgres for the copy"
  test_pg_up
fi
test_pg_status

# A per-run copy name. The old gate used a FIXED name, so two runs
# would collide, and nothing dropped the copy when the gate failed.
COPY_DB="gustale_atlas_gate_copy_$$"

# The live snapshot, taken INSIDE the production container, because that
# is where pg_dump lives -- the host has no pg_dump binary -- and then
# COPIED OUT with `docker cp`. The host and the container do NOT share
# /tmp, so a plain `cp` from the host cannot move it; `docker cp` is
# the only thing that works.
#
# The container-side name is also per-run, for the same
# `fs.protected_regular = 2` reason as the host-side scratch files: a
# fixed /tmp name inside the container can be left behind by an earlier
# run under the `postgres` account and then be unopenable for write.
CONTAINER_SNAPSHOT="/tmp/gustale_atlas_gate_snapshot.$$.dump"
# It lives INSIDE the private gate directory on the HOST side, and the
# cleanup trap is EXTENDED rather than replaced -- a second `trap ... EXIT`
# would silently discard the first one and leave the gate's scratch
# directory behind.
HOST_SNAPSHOT="${GATE_TMP}/gustale_atlas_gate_snapshot.dump"

docker exec -u postgres "$PROD_PG_CONTAINER" pg_dump -U postgres -d "$DB" --format=custom \
  --file="$CONTAINER_SNAPSHOT" >/dev/null
docker exec -u postgres "$PROD_PG_CONTAINER" ls -la "$CONTAINER_SNAPSHOT"
# Copy it OUT of the production container onto the host.
docker cp "${PROD_PG_CONTAINER}:${CONTAINER_SNAPSHOT}" "$HOST_SNAPSHOT"

# Create the copy on the TEST container -- never on production.
test_pg_create "$COPY_DB"
# The archive is copied INTO the test container, because pg_restore runs
# inside it.
docker cp "$HOST_SNAPSHOT" "${TEST_PG_CONTAINER}:${CONTAINER_SNAPSHOT}" >/dev/null
# The restore's exit code is captured, NOT swallowed. The old gate ended
# the restore with `>/dev/null 2>&1 || true`, which discarded every
# error -- so a partial restore (a PostGIS version mismatch, say) gave
# a rehearsal on a broken database, and the rehearsal would then fail
# for the wrong reason.
set +e
docker exec -u postgres "$TEST_PG_CONTAINER" \
  pg_restore -U "$TEST_PG_ADMIN" -d "$COPY_DB" \
  --no-owner --no-privileges "$CONTAINER_SNAPSHOT" > "${GATE_TMP}/restore.log" 2>&1
RESTORE_RC=$?
set -e
if [ "$RESTORE_RC" -ne 0 ]; then
  echo "FAILED: the copy could not be restored (pg_restore exit $RESTORE_RC)."
  tail -20 "${GATE_TMP}/restore.log" | sed 's/^/  /'
  echo "The gate stops here. Live has not been touched."
  exit 1
fi
echo "  the copy is restored on ${TEST_PG_CONTAINER} (port ${TEST_PG_PORT}), db '${COPY_DB}'"

# The grants the API needs.
test_pg_run "$COPY_DB" \
  -c "GRANT ALL ON SCHEMA public TO gustale;" \
  -c "GRANT ALL ON ALL TABLES IN SCHEMA public TO gustale;" \
  -c "GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO gustale;" >/dev/null

echo "  marking the copy '$COPY_DB' as disposable"
test_pg_run "$COPY_DB" -f - < "${REPO_ROOT}/scripts/mark_disposable_db.sql" >/dev/null 2>&1 \
  || { echo "FAILED: the copy '$COPY_DB' could not be marked disposable."; exit 1; }

# The live database must NOT be marked. If it is, something has applied
# the marker to production, and the gate stops.
LIVE_MARKED=$(docker exec -u postgres "$PROD_PG_CONTAINER" psql -U postgres -d "$DB" -tAc \
  "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name='gustale_disposable_database';" 2>/dev/null || echo 0)
if [ "$LIVE_MARKED" != "0" ]; then
  echo "FAILED: the live database '$DB' carries the disposable marker."
  echo "The constraint tests must never run against production, and the live"
  echo "database must never be marked disposable."
  exit 1
fi
echo "  the live database '$DB' is NOT marked disposable — correct"

# The rehearsal: the migration AND the count check, in ONE transaction,
# on the copy. This is the SAME script the live apply runs, so a bug in
# it is caught here rather than on live.
#
# The count check is built the same way for both, by a helper, so the
# rehearsal and the apply cannot drift apart.
# The count check, as SQL.
#
# The check is built by the SAME Python module that decides the rules,
# so the rehearsal and the live apply cannot drift apart. The counts
# are taken INSIDE the transaction -- before and after the migration's
# body -- so a concurrent write to the live database cannot make the
# check pass or fail by accident.
#
# The check is a `DO $do$ ... $do$` block that RAISEs EXCEPTION on any
# undeclared change or any delta that does not match. With
# `ON_ERROR_STOP=1`, psql exits non-zero on that exception, and the
# session ending rolls the transaction back.
# The counts snapshot, and the count check, as SQL.
#
# Both come from the SAME Python module that decides the rules, so the
# rehearsal and the live apply cannot drift apart.
build_counts_snapshot_sql() {
  python3 - <<'PYEOF'
import os
import sys

sys.path.insert(0, os.environ["GUSTALE_SCRIPT_LIB"])
import live_declared_changes as ldc

print(ldc.build_counts_snapshot_sql(), end="")
PYEOF
}

build_check_sql() {
  local declared_file="$1"
  python3 - "$declared_file" <<'PYEOF'
import os
import sys

sys.path.insert(0, os.environ["GUSTALE_SCRIPT_LIB"])
import live_declared_changes as ldc

declared = {}
with open(sys.argv[1], encoding="utf-8") as handle:
    for line in handle:
        if not line.strip():
            continue
        table, delta = line.rstrip("\n").split("\t")
        declared[table] = int(delta)

print(ldc.build_count_check_sql(declared), end="")
PYEOF
}

echo ""
echo "  --- the rehearsal: the migration and the count check, in one transaction ---"
#
# The rehearsal runs the EXACTLY SAME composed transaction as the live
# apply -- the same snapshot, the same spliced body, the same check --
# so a failure here is a failure there. The only difference is the
# database it runs on.
#
# The composed file is built once and used for BOTH, so the two cannot
# drift apart.
build_apply_sql() {
  local out_file="$1"
  {
    echo "BEGIN;"
    build_counts_snapshot_sql
    cat "$SPLICED_FILE"
    build_check_sql "$DECLARED_FILE"
    echo "COMMIT;"
  } > "$out_file"
}

build_apply_sql "${GATE_TMP}/atlas_live_apply.sql"

set +e
test_pg_run "$COPY_DB" -v ON_ERROR_STOP=1 -f - < "${GATE_TMP}/atlas_live_apply.sql" > "${GATE_TMP}/rehearsal.log" 2>&1
REHEARSAL_RC=$?
set -e
if [ "$REHEARSAL_RC" -ne 0 ]; then
  echo "  FAILED: the rehearsal failed (psql exit $REHEARSAL_RC)."
  tail -25 "${GATE_TMP}/rehearsal.log" | sed 's/^/    /'
  echo "  The gate stops here. Live has not been touched."
  exit 1
fi
echo "  the migration and the count check both pass on the copy"

# The atlas constraint suite, on the copy. Its output is NOT discarded:
# the old gate ran it with `>/dev/null 2>&1`, so a dry-run failure was
# silent. And its "tests passed" marker is ASSERTED, not assumed.
set +e
test_pg_run "$COPY_DB" -f - < "${REPO_ROOT}/scripts/test_atlas_schema.sql" \
  > "${GATE_TMP}/atlas_suite.log" 2>&1
SUITE_RC=$?
set -e
if [ "$SUITE_RC" -ne 0 ] || ! grep -q "ATLAS_SCHEMA_TESTS" "${GATE_TMP}/atlas_suite.log"; then
  echo "  FAILED: the atlas constraint suite failed on the copy (exit $SUITE_RC)."
  grep -E "ATLAS_SCHEMA_TESTS|ERROR|REFUSED|FAILED" "${GATE_TMP}/atlas_suite.log" | tail -15 | sed 's/^/    /'
  echo "  The gate stops here. Live has not been touched."
  exit 1
fi
grep -E "ATLAS_SCHEMA_TESTS" "${GATE_TMP}/atlas_suite.log" | tail -1 | sed 's/^/  /'

# ---------------------------------------------------------------------------
echo ""
echo "=== 3. THE APPLY — the migration AND the count check, in ONE transaction ==="
#
# THIS IS THE CHANGE THAT MATTERS.
#
# The migration's own `BEGIN;`/`COMMIT;` were SPLICED OUT in step 0,
# and the gate wraps the body itself:
#
#     BEGIN;
#       <the migration's body>
#       <the count check>
#     COMMIT;
#
# So a failed check -- an undeclared change, or a delta that does not
# match -- aborts the transaction, and the session ending rolls it
# back. Live is unchanged.
#
# The count check compares the counts taken INSIDE this transaction,
# before and after the migration's body, against the declared deltas.
# It is the SAME rule the rehearsal ran, from the SAME module.
set +e
docker exec -u postgres -i "$PROD_PG_CONTAINER" psql -U postgres -d "$DB" -v ON_ERROR_STOP=1 \
  -f - < "${GATE_TMP}/atlas_live_apply.sql" > "${GATE_TMP}/apply.log" 2>&1
APPLY_RC=$?
set -e

# The counts BEFORE the apply, as the check saw them. They are printed
# so a receipt shows what the check actually compared.
echo "--- the counts the check compared ---"
grep -E "NOTICE:  the count check" "${GATE_TMP}/apply.log" | sed 's/^/  /' || true

# The full output is kept, and two specific strings are fatal: they are
# the runtime signature of a transaction that was committed or closed
# before the check ran.
if grep -q "there is already a transaction in progress" "${GATE_TMP}/apply.log" \
   || grep -q "there is no transaction in progress" "${GATE_TMP}/apply.log"; then
  echo "FAILED: the transaction was closed or committed before the check could run."
  echo "The migration's own transaction control must be spliced out by the gate."
  grep -E "transaction in progress" "${GATE_TMP}/apply.log" | sed 's/^/  /'
  exit 1
fi

if [ "$APPLY_RC" -ne 0 ]; then
  echo "THE MIGRATION WAS REFUSED (psql exit $APPLY_RC)."
  echo ""
  echo "--- the count check's own findings ---"
  grep -E "NOTICE|ERROR" "${GATE_TMP}/apply.log" | tail -20 | sed 's/^/  /'
  echo ""
  echo "The migration and the count check ran in ONE transaction, so this was"
  echo "ROLLED BACK: live is unchanged. Re-read the counts below to confirm."
  exit "$APPLY_RC"
fi
echo "APPLIED OK — the migration and the count check both succeeded, and the"
echo "transaction was committed."

echo ""
echo "--- the counts, read back ---"
grep -E "NOTICE" "${GATE_TMP}/apply.log" | tail -12 | sed 's/^/  /'

# ---------------------------------------------------------------------------
echo ""
echo "=== 4. INDEPENDENT VERIFICATION ==="
echo "--- the counts, read back on a SEPARATE connection ---"
#
# The check ran inside the transaction. This reads the counts back
# afterwards, on a new connection, and compares them with the declared
# deltas -- so a bug in the check itself cannot hide a change.
docker exec -u postgres "$PROD_PG_CONTAINER" psql -U postgres -d "$DB" -t -A -F'|' -c "$TABLES_SQL" \
  | tee "$AFTER_FILE"

AFTER_COUNT=$(wc -l < "$AFTER_FILE")
if [ "$AFTER_COUNT" -ne "$TABLE_COUNT" ]; then
  echo "FAILED: the verification read $AFTER_COUNT tables; the snapshot read $TABLE_COUNT."
  echo "A table appeared or vanished during the apply. That is not a change the"
  echo "gate can accept, and it was not declared."
  exit 1
fi

echo ""
echo "--- the diff against the snapshot ---"
# The declared tables are EXPECTED to differ. Every other table must be
# IDENTICAL. The check is done by the same module that ran inside the
# transaction, so the two cannot disagree.
set +e
python3 - "$SNAPSHOT_FILE" "$AFTER_FILE" "$DECLARED_FILE" <<'PYEOF'
import os
import sys

sys.path.insert(0, os.environ["GUSTALE_SCRIPT_LIB"])
import live_declared_changes as ldc


def read_counts(path):
    counts = {}
    with open(path, encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line or "|" not in line:
                continue
            table, count = line.split("|", 1)
            try:
                counts[table] = int(count)
            except ValueError:
                continue
    return counts


snapshot, after, declared_file = sys.argv[1], sys.argv[2], sys.argv[3]

declared = {}
with open(declared_file, encoding="utf-8") as handle:
    for line in handle:
        if not line.strip():
            continue
        table, delta = line.rstrip("\n").split("\t")
        declared[table] = int(delta)

findings = ldc.check_counts(read_counts(snapshot), read_counts(after), declared)
if findings:
    print("DIFFERENCE — the migration changed a table count it did not declare.")
    for finding in findings:
        print(f"  {finding}")
    sys.exit(1)

print("IDENTICAL: every table count except the declared ones is unchanged")
for table, delta in sorted(declared.items()):
    print(f"  declared: {table} {delta:+d}")
PYEOF
DIFF_RC=$?
set -e
if [ "$DIFF_RC" -ne 0 ]; then
  echo ""
  echo "FAILED: the independent verification found a change the migration did"
  echo "not declare. The apply is not a valid state; restore from the backup."
  exit 1
fi

echo ""
echo "--- the fixture check, again, AFTER the apply ---"
# The apply must not have created a fixture row. The predicate
# migration asserts this too, but the gate verifies independently.
FIXTURE_AFTER=$(docker exec -u postgres "$PROD_PG_CONTAINER" psql -U postgres -d "$DB" -tAc "
  SELECT
    (SELECT count(*) FROM dish_place_associations WHERE provenance = 'atlas_fixture')
    + (SELECT count(*) FROM statements WHERE qualifiers->>'provenance' = 'atlas_fixture');
")
if [ -z "$FIXTURE_AFTER" ]; then
  echo "FAILED: the post-apply fixture check did not run." >&2
  exit 1
fi
if [ "$FIXTURE_AFTER" != "0" ]; then
  echo "FAILED: the apply created $FIXTURE_AFTER fixture row(s) on live."
  echo "The fixtures are CI/dev only (brief §13)."
  exit 1
fi
echo "  still no fixture row — correct"

echo ""
echo "--- the new objects, verified independently ---"
docker exec -u postgres "$PROD_PG_CONTAINER" psql -U postgres -d "$DB" -c "
SELECT 'evidence_evidenced' k, count(*) v FROM statements WHERE evidence_status='evidenced'
UNION ALL SELECT 'evidence_provisional', count(*) FROM statements WHERE evidence_status='provisional'
UNION ALL SELECT 'evidence_unevidenced', count(*) FROM statements WHERE evidence_status='unevidenced'
UNION ALL SELECT 'claim_dates', count(*) FROM claim_dates
UNION ALL SELECT 'dish_place_associations', count(*) FROM dish_place_associations
UNION ALL SELECT 'dish_identities', count(*) FROM dish_identities
UNION ALL SELECT 'dish_name_relations', count(*) FROM dish_name_relations
UNION ALL SELECT 'relation_types', count(*) FROM relation_types;"

# The copy is dropped on the TEST container, where it was created. The
# EXIT trap drops it too, if the gate fails part-way.
test_pg_drop "$COPY_DB"
COPY_DB=""

echo ""
echo "LIVE_MIGRATION_OK=1"
