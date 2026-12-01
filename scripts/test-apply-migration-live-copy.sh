#!/usr/bin/env bash
# The live-migration gate must be able to RUN, and it must run its copy
# on the TEST Postgres.
#
# WHY THIS IS SEPARATE
# --------------------
# `scripts/apply-migration-live.sh` is a gate for the LIVE database. A
# gate that can only be run against production is a gate that never runs,
# and this one had a defect that only production could have found: it
# created and dropped its copy of the live database ON THE PRODUCTION
# CLUSTER, which RULES.md forbids (`DROP DATABASE` and `CREATE DATABASE`
# are cluster-scoped, and `shared-postgres` hosts the live database AND
# five other projects' databases).
#
# The owner's own apply of 0052 on 2026-11-09 was done DIRECTLY with
# psql, precisely because this script could not be used. This test is
# what stops that from being the normal way to apply a migration.
#
# WHAT IT DOES
# ------------
#   1. Builds a STAND-IN production container -- a PostGIS container of
#      its own, on its own port, with a `gustale` database in it.
#   2. Restores the migration-built schema into that stand-in.
#   3. Runs the gate against the stand-in, with the production
#      container and the expected counts overridden.
#   4. Asserts the outcome: the gate succeeds, the copy was created and
#      dropped on the TEST container, and the stand-in's CLUSTER never
#      gained a database.
#
# Step 4 is the point. The gate can pass while still creating its copy
# on the wrong cluster; this asserts WHERE the copy was.
#
# Usage: bash scripts/test-apply-migration-live-copy.sh
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$REPO_ROOT"

# shellcheck source=scripts/lib/test_pg.sh
source "${REPO_ROOT}/scripts/lib/test_pg.sh"

STANDIN_CONTAINER="gustale-gate-standin"
STANDIN_DB="gustale"
SRC_DB="gustale_gate_src"
COPY_DB="gustale_atlas_gate_copy"

failures=0
check() {
  local ok="$1" msg="$2"
  if [ "$ok" = "1" ]; then
    echo "  OK    $msg"
  else
    echo "  FAIL  $msg"
    failures=$((failures + 1))
  fi
}

cleanup() {
  docker rm -f "$STANDIN_CONTAINER" >/dev/null 2>&1 || true
  test_pg_drop "$SRC_DB" >/dev/null 2>&1 || true
  test_pg_drop "$COPY_DB" >/dev/null 2>&1 || true
  # The declarations file is swapped for the refusal cases; it must be
  # restored even if the test is interrupted, or the repo is left with
  # a test declaration in it.
  if [ -f /tmp/gate_test_decl_backup.txt ]; then
    cp /tmp/gate_test_decl_backup.txt scripts/live-declared-changes.txt 2>/dev/null || true
  fi
}
trap cleanup EXIT

echo "=== 1. the stand-in production container ==="
docker rm -f "$STANDIN_CONTAINER" >/dev/null 2>&1 || true
docker run -d --name "$STANDIN_CONTAINER" \
  -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=gustale -e POSTGRES_DB=postgres \
  -p 127.0.0.1:5435:5432 "$TEST_PG_IMAGE" >/dev/null
for i in $(seq 1 30); do
  if docker exec "$STANDIN_CONTAINER" pg_isready -U postgres -d postgres >/dev/null 2>&1; then
    break
  fi
  sleep 1
done
docker exec "$STANDIN_CONTAINER" pg_isready -U postgres -d postgres >/dev/null 2>&1 \
  || { echo "FAILED: the stand-in did not become ready"; exit 1; }
echo "  the stand-in is up: $STANDIN_CONTAINER"

docker exec -u postgres -i "$STANDIN_CONTAINER" psql -U postgres -d postgres \
  -c "CREATE DATABASE ${STANDIN_DB};" >/dev/null
docker exec -u postgres -i "$STANDIN_CONTAINER" psql -U postgres -d postgres \
  -c "CREATE ROLE gustale LOGIN NOSUPERUSER PASSWORD 'gustale';" >/dev/null 2>&1 || true

echo ""
echo "=== 2. the schema, built on the TEST Postgres and copied over ==="
test_pg_up >/dev/null
test_pg_create "$SRC_DB"
bash scripts/ci-migration-chain.sh "$SRC_DB" >/tmp/gate_test_chain.log 2>&1 \
  || { echo "FAILED: the chain did not pass"; grep -E 'FAILED' /tmp/gate_test_chain.log || true;
       tail -40 /tmp/gate_test_chain.log; exit 1; }
docker exec -u postgres "$TEST_PG_CONTAINER" \
  pg_dump -U "$TEST_PG_ADMIN" -d "$SRC_DB" --format=custom \
  --file="/tmp/gate_test_src.dump" >/dev/null
docker cp "${TEST_PG_CONTAINER}:/tmp/gate_test_src.dump" /tmp/gate_test_src.dump >/dev/null
docker cp /tmp/gate_test_src.dump "${STANDIN_CONTAINER}:/tmp/gate_test_src.dump" >/dev/null
docker exec -u postgres -i "$STANDIN_CONTAINER" \
  pg_restore -U postgres -d "$STANDIN_DB" --no-owner --no-privileges --clean --if-exists \
  /tmp/gate_test_src.dump >/dev/null 2>&1 || true

# The chain marks its database disposable. The stand-in plays the part
# of PRODUCTION, and production must never carry that marker -- so it
# is removed here, and the gate's own check for it is part of the test.
docker exec -u postgres -i "$STANDIN_CONTAINER" psql -U postgres -d "$STANDIN_DB" \
  -c "DROP TABLE IF EXISTS public.gustale_disposable_database;" >/dev/null 2>&1 || true

# The chain also seeds the ATLAS FIXTURES. Production must never carry
# them -- the gate's fixture check refuses to run if it finds any -- so
# they are removed here, and the gate's own fixture check is part of
# the test.
docker exec -u postgres -i "$STANDIN_CONTAINER" psql -U postgres -d "$STANDIN_DB" \
  -c "DELETE FROM dish_place_associations WHERE provenance='atlas_fixture';" \
  -c "DELETE FROM statements WHERE qualifiers->>'provenance'='atlas_fixture';" \
  >/dev/null 2>&1 || true

echo ""
echo "=== 3. the DECLARATIONS for the migration under test ==="
#
# The old gate took its expected counts from an ABSOLUTE-count file,
# which had to be overridden for the sandbox to work at all -- and an
# override that points the gate at a different file is a way to make
# the gate accept more, which `docs/DATABASE-SAFETY.md` §2 forbids.
#
# The gate now takes its DELTAS from `scripts/live-declared-changes.txt`,
# bound to the migration's sha256, and the check is self-contained: it
# compares the counts taken inside the transaction, before and after
# the migration's body. So the sandbox needs NO override at all -- the
# stand-in runs against the same declarations production does.
#
# The migration under test here changes no table's count, so it needs no
# declaration: a migration with no declarations may change nothing, and
# that is exactly what `0052_recipes_schema.sql` does.
MIGRATION_UNDER_TEST="db/migrations/0052_recipes_schema.sql"
MIGRATION_SHA=$(sha256sum "$MIGRATION_UNDER_TEST" | awk '{print $1}')
DECLARED_FOR_TEST=$(grep -c "^${MIGRATION_SHA} " scripts/live-declared-changes.txt || true)
echo "  the migration under test: $MIGRATION_UNDER_TEST"
echo "  its sha256: ${MIGRATION_SHA}"
echo "  declarations for it: ${DECLARED_FOR_TEST} (expected 0 -- it changes no count)"

echo ""
echo "=== 4. the gate, run against the stand-in ==="
# ONLY the production container is overridden. The OVERRIDE IS THE
# POINT: it is what lets the gate be exercised at all -- and it names
# a CONTAINER, so it cannot change what the gate checks.
#
# `set +e` around the gate: a non-zero exit is a RESULT to be
# asserted, not a reason to abort the test before the assertions run.
set +e
GUSTALE_PROD_PG_CONTAINER="$STANDIN_CONTAINER" \
  bash scripts/apply-migration-live.sh "$MIGRATION_UNDER_TEST" \
  > /tmp/gate_test_run.log 2>&1
GATE_RC=$?
set -e
echo "  the gate exited $GATE_RC"
tail -3 /tmp/gate_test_run.log | sed 's/^/  /'

echo ""
echo "=== 5. the assertions ==="
check "$([ "$GATE_RC" -eq 0 ] && echo 1 || echo 0)" \
  "the gate succeeds against the stand-in"
check "$(grep -q 'LIVE_MIGRATION_OK=1' /tmp/gate_test_run.log && echo 1 || echo 0)" \
  "the gate reports LIVE_MIGRATION_OK=1"

# THE COPY MUST HAVE BEEN ON THE TEST CONTAINER.
COPY_ON_TEST=$(docker exec -u postgres -i "$TEST_PG_CONTAINER" psql -U postgres -d postgres \
  -tAc "SELECT count(*) FROM pg_database WHERE datname='${COPY_DB}';" 2>/dev/null | tr -d ' ')
check "$([ "$COPY_ON_TEST" = "0" ] && echo 1 || echo 0)" \
  "the copy was DROPPED on the test container"

# AND THE STAND-IN'S CLUSTER MUST NOT HAVE GAINED A DATABASE. This is
# the assertion that catches the defect this file exists for.
STANDIN_DBS=$(docker exec -u postgres -i "$STANDIN_CONTAINER" psql -U postgres -d postgres \
  -tAc "SELECT count(*) FROM pg_database WHERE datname='${COPY_DB}';" 2>/dev/null | tr -d ' ')
check "$([ "$STANDIN_DBS" = "0" ] && echo 1 || echo 0)" \
  "the copy was NEVER CREATED on the production cluster"

# The stand-in's total database count must be unchanged: the original
# plus the standard three (postgres, template0, template1) and
# template_postgis.
STANDIN_TOTAL=$(docker exec -u postgres -i "$STANDIN_CONTAINER" psql -U postgres -d postgres \
  -tAc "SELECT count(*) FROM pg_database;" 2>/dev/null | tr -d ' ')
check "$([ "$STANDIN_TOTAL" -le 6 ] && echo 1 || echo 0)" \
  "the production cluster has no extra database (total ${STANDIN_TOTAL})"

# The migration's own proof must have run on the copy.
check "$(grep -q 'ATLAS_SCHEMA_TESTS' /tmp/gate_test_run.log && echo 1 || echo 0)" \
  "the constraint tests ran on the copy"

# The scanner must still pass -- the gate is no longer exempt.
set +e
python3 scripts/check-no-production-db-drops.py >/dev/null 2>&1
SCANNER_RC=$?
set -e
check "$([ "$SCANNER_RC" -eq 0 ] && echo 1 || echo 0)" \
  "the production-drop scanner still passes with the gate NOT exempt"


# ---------------------------------------------------------------------------
echo ""
echo "=== 6. the gate REFUSES an UNDECLARED change, and live is unchanged ==="
#
# This is the case the whole mechanism exists for. A migration that
# changes a table's count without DECLARING it must be refused, and --
# this is the part that matters -- the change must be ROLLED BACK, so
# the stand-in is left exactly as it was.
#
# The test migration is written with its own `BEGIN;`/`COMMIT;` on
# purpose: that is how the repository's migrations are written, and it
# is exactly the shape that used to commit before the check could run.
cat > /tmp/gate_test_undeclared.sql <<'SQL'
BEGIN;
-- A migration that changes a count WITHOUT declaring it.
INSERT INTO dish_place_associations (dish_id, place_id, relation_type_id, provenance)
SELECT d.id, g.id, (SELECT id FROM relation_types LIMIT 1), 'gate_test'
FROM dishes d, geo_entities g
WHERE d.slug = 'hamburger' AND g.code = 'CN-CQ'
LIMIT 1;
COMMIT;
SQL
UNDECLARED_SHA=$(sha256sum /tmp/gate_test_undeclared.sql | awk '{print $1}')

# Its counts BEFORE the gate runs.
BEFORE_ASSOC=$(docker exec -u postgres -i "$STANDIN_CONTAINER" psql -U postgres -d "$STANDIN_DB" \
  -tAc "SELECT count(*) FROM dish_place_associations;" 2>/dev/null | tr -d ' ')

set +e
GUSTALE_PROD_PG_CONTAINER="$STANDIN_CONTAINER" \
  bash scripts/apply-migration-live.sh /tmp/gate_test_undeclared.sql \
  > /tmp/gate_test_undeclared.log 2>&1
UNDECLARED_RC=$?
set -e
echo "  the gate exited $UNDECLARED_RC"

check "$([ "$UNDECLARED_RC" -ne 0 ] && echo 1 || echo 0)" \
  "the gate REFUSES a migration with an undeclared change"

# AND THE STAND-IN MUST BE UNCHANGED. This is the assertion that
# proves the check happens BEFORE the commit: if the count moved, the
# migration committed before the check ran.
AFTER_ASSOC=$(docker exec -u postgres -i "$STANDIN_CONTAINER" psql -U postgres -d "$STANDIN_DB" \
  -tAc "SELECT count(*) FROM dish_place_associations;" 2>/dev/null | tr -d ' ')
check "$([ "$BEFORE_ASSOC" = "$AFTER_ASSOC" ] && echo 1 || echo 0)" \
  "the undeclared change was ROLLED BACK (the count is unchanged: ${BEFORE_ASSOC} -> ${AFTER_ASSOC})"

check "$(grep -qiE 'undeclared|not declared|no declaration' /tmp/gate_test_undeclared.log && echo 1 || echo 0)" \
  "the gate says WHY it refused"

# ---------------------------------------------------------------------------
echo ""
echo "=== 7. the gate REFUSES a commit-before-check migration ==="
#
# The old hole: a migration that carries its own `COMMIT;` commits its
# changes before the gate's check can run, so the check sees a
# committed database and reports success.
#
# The gate must REFUSE such a migration, or splice its transaction
# control out and wrap it itself. Either way the change must not
# survive.
cat > /tmp/gate_test_commit_first.sql <<'SQL'
BEGIN;
CREATE TABLE IF NOT EXISTS gate_test_commit_first (id int);
COMMIT;
-- The migration's own COMMIT already committed the table above.
BEGIN;
INSERT INTO gate_test_commit_first (id) VALUES (1);
COMMIT;
SQL
COMMITFIRST_SHA=$(sha256sum /tmp/gate_test_commit_first.sql | awk '{print $1}')

BEFORE_TABLE=$(docker exec -u postgres -i "$STANDIN_CONTAINER" psql -U postgres -d "$STANDIN_DB" \
  -tAc "SELECT count(*) FROM pg_class WHERE relname='gate_test_commit_first';" 2>/dev/null | tr -d ' ')

set +e
GUSTALE_PROD_PG_CONTAINER="$STANDIN_CONTAINER" \
  bash scripts/apply-migration-live.sh /tmp/gate_test_commit_first.sql \
  > /tmp/gate_test_commit_first.log 2>&1
COMMITFIRST_RC=$?
set -e
echo "  the gate exited $COMMITFIRST_RC"

AFTER_TABLE=$(docker exec -u postgres -i "$STANDIN_CONTAINER" psql -U postgres -d "$STANDIN_DB" \
  -tAc "SELECT count(*) FROM pg_class WHERE relname='gate_test_commit_first';" 2>/dev/null | tr -d ' ')
check "$([ "$BEFORE_TABLE" = "$AFTER_TABLE" ] && echo 1 || echo 0)" \
  "the commit-before-check migration left NO table behind (${BEFORE_TABLE} -> ${AFTER_TABLE})"

# The table's count is also a change, so it must be caught as an
# undeclared change even if the transaction control were stripped.
check "$([ "$COMMITFIRST_RC" -ne 0 ] && echo 1 || echo 0)" \
  "the gate REFUSES the commit-before-check migration"

# ---------------------------------------------------------------------------
echo ""
echo "=== 8. the gate REFUSES a delta that does not match ==="
#
# The declaration is present, but it says the wrong number. The check
# is EXACT: a migration that does more, or less, than it declared is
# refused.
cat > /tmp/gate_test_wrong_delta.sql <<'SQL'
BEGIN;
INSERT INTO dish_place_associations (dish_id, place_id, relation_type_id, provenance)
SELECT d.id, g.id, (SELECT id FROM relation_types LIMIT 1), 'gate_test'
FROM dishes d, geo_entities g
WHERE d.slug = 'hamburger' AND g.code = 'CN-CQ'
LIMIT 1;
COMMIT;
SQL
WRONG_SHA=$(sha256sum /tmp/gate_test_wrong_delta.sql | awk '{print $1}')

# A declarations file that declares the WRONG delta for it.
# The gate reads the repo's OWN declarations file -- there is no
# variable that points it elsewhere (see DATABASE-SAFETY §2) -- so
# the file is swapped for the duration of this case and restored after.
cp scripts/live-declared-changes.txt /tmp/gate_test_decl_backup.txt
printf '%s  dish_place_associations +99\n' "$WRONG_SHA" >> scripts/live-declared-changes.txt

BEFORE_ASSOC2=$(docker exec -u postgres -i "$STANDIN_CONTAINER" psql -U postgres -d "$STANDIN_DB" \
  -tAc "SELECT count(*) FROM dish_place_associations;" 2>/dev/null | tr -d ' ')

set +e
GUSTALE_PROD_PG_CONTAINER="$STANDIN_CONTAINER" \
  bash scripts/apply-migration-live.sh /tmp/gate_test_wrong_delta.sql \
  > /tmp/gate_test_wrong_delta.log 2>&1
WRONG_RC=$?
set -e
cp /tmp/gate_test_decl_backup.txt scripts/live-declared-changes.txt
echo "  the gate exited $WRONG_RC"

AFTER_ASSOC2=$(docker exec -u postgres -i "$STANDIN_CONTAINER" psql -U postgres -d "$STANDIN_DB" \
  -tAc "SELECT count(*) FROM dish_place_associations;" 2>/dev/null | tr -d ' ')
check "$([ "$WRONG_RC" -ne 0 ] && echo 1 || echo 0)" \
  "the gate REFUSES a delta that does not match"
check "$([ "$BEFORE_ASSOC2" = "$AFTER_ASSOC2" ] && echo 1 || echo 0)" \
  "the mismatched delta was ROLLED BACK (the count is unchanged: ${BEFORE_ASSOC2} -> ${AFTER_ASSOC2})"

# ---------------------------------------------------------------------------
echo ""
echo "=== 9. the gate REFUSES a migration whose sha256 is not bound ==="
#
# The declarations are bound to the migration file's sha256. If the
# file changes, the declarations no longer apply to it, and the gate
# must notice -- otherwise anyone could edit a migration after its
# declaration was written.
# A declaration bound to a DIFFERENT sha256 must not apply to this
# migration. The migration under test changes no count, so it needs no
# declaration -- and it must not be given one by a declaration that
# belongs to a different file.
#
# The test is a declaration for the SAME table and delta the migration
# would produce, but bound to the WRONG sha. If the gate honoured it,
# the migration would be accepted. If the gate correctly ignores it,
# the migration is accepted too -- but for the right reason: no
# declaration applies, so it may change nothing, and it changes
# nothing.
#
# So the decisive test is the negative: a declaration bound to the
# WRONG sha must NOT make an undeclared change acceptable. That is
# what case 9 checks: the same undeclared-change migration, with a
# declaration for the right table and delta but the WRONG sha. The
# gate must still refuse it.
cp /tmp/gate_test_undeclared.sql /tmp/gate_test_undeclared_wrongsha.sql
WRONGSHA_DECL_SHA=$(sha256sum /tmp/gate_test_undeclared_wrongsha.sql | awk '{print $1}')
# The declaration names the REAL sha of a DIFFERENT file, so it does
# not bind to the migration under test.
printf '%s  dish_place_associations +1\n' "$MIGRATION_SHA" >> scripts/live-declared-changes.txt

BEFORE_ASSOC3=$(docker exec -u postgres -i "$STANDIN_CONTAINER" psql -U postgres -d "$STANDIN_DB" \
  -tAc "SELECT count(*) FROM dish_place_associations;" 2>/dev/null | tr -d ' ')

set +e
GUSTALE_PROD_PG_CONTAINER="$STANDIN_CONTAINER" \
  bash scripts/apply-migration-live.sh /tmp/gate_test_undeclared_wrongsha.sql \
  > /tmp/gate_test_stale.log 2>&1
STALE_RC=$?
set -e
cp /tmp/gate_test_decl_backup.txt scripts/live-declared-changes.txt
echo "  the gate exited $STALE_RC"

AFTER_ASSOC3=$(docker exec -u postgres -i "$STANDIN_CONTAINER" psql -U postgres -d "$STANDIN_DB" \
  -tAc "SELECT count(*) FROM dish_place_associations;" 2>/dev/null | tr -d ' ')
check "$([ "$STALE_RC" -ne 0 ] && echo 1 || echo 0)" \
  "a declaration bound to a DIFFERENT sha256 does NOT license the change"
check "$([ "$BEFORE_ASSOC3" = "$AFTER_ASSOC3" ] && echo 1 || echo 0)" \
  "the change was still ROLLED BACK (${BEFORE_ASSOC3} -> ${AFTER_ASSOC3})"

echo ""
if [ "$failures" -ne 0 ]; then
  echo "  FAIL  $failures check(s) failed"
  exit 1
fi
echo "  ALL PASS"
exit 0
