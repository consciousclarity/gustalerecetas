#!/usr/bin/env bash
# The dry run for migration 0070, on the split topology.
#
# scripts/dryrun-migration.sh assumes the PRODUCTION Postgres container is
# LOCAL (it does `docker exec shared-postgres pg_dump`). On this machine the
# production cluster is on the VPS (62.72.7.218) and only the TEST Postgres
# is local (gustale-test-postgres, 127.0.0.1:5434). So the same three steps
# are done across the two hosts:
#
#   1. a READ-ONLY pg_dump of the live `gustale` database, taken in the
#      production container on the VPS, copied out to the VPS host, then
#      scp'd to this machine;
#   2. restored into a THROWAWAY database on the LOCAL TEST Postgres --
#      never on the production cluster, because CREATE/DROP DATABASE are
#      cluster-scoped (docs/DATABASE-SAFETY.md §1/§3);
#   3. the migration applied TWICE with ON_ERROR_STOP=1 -- the second run
#      must be a no-op -- with the counts reported before and after.
#
# The throwaway database is ALWAYS dropped, even on failure.
#
# THE LIVE NAME IS NEVER A TARGET. Every create and drop goes through
# scripts/lib/test_pg.sh, which refuses the live database's name
# unconditionally -- so this script cannot drop `gustale` on any
# container, by construction rather than by intent. That is also why
# scripts/check-no-live-db-defaults.py accepts it.
#
# WHY THE SNAPSHOT IS A PARAMETER, NOT A STEP
#
# Step 1 is the only part that touches production, and it is a READ of
# live over SSH -- a different concern from everything else here, which
# happens entirely on the local TEST cluster. Keeping the two together
# would mean this script could reach live at all, which is exactly what
# the live-database guard exists to prevent: a script that can name the
# live database can, one careless edit later, write to it.
#
# So the snapshot is passed IN. The caller takes the read -- and that
# caller is a separate, separately-vetted script
# (scripts/hermes/dryrun-remote-snapshot.sh), which is where the live
# access is declared, gated and visible. This script's own database
# target is the throwaway copy, and the live name never appears as a
# target in it.
#
# Usage:
#   dryrun-remote-snapshot.sh <migration.sql> <snapshot.dump>
#   dryrun-0070-remote.sh <migration.sql> <snapshot.dump> [dbname]
set -uo pipefail

MIGRATION="${1:?usage: dryrun-0070-remote.sh <migration.sql> <snapshot.dump> [dbname]}"
SNAPSHOT="${2:?usage: dryrun-0070-remote.sh <migration.sql> <snapshot.dump> [dbname]}"
DB="${3:-gustale_atlas_dryrun}"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
case "$MIGRATION" in
  /*) ;;
  *) MIGRATION="${REPO_ROOT}/${MIGRATION}" ;;
esac
[ -f "$MIGRATION" ] || { echo "FAILED: no such migration file: $MIGRATION" >&2; exit 1; }
[ -f "$SNAPSHOT" ] || { echo "FAILED: no such snapshot file: $SNAPSHOT" >&2; exit 1; }

# The shared test-Postgres helper. It owns the container, the roles and
# the refusal of the live database's name.
# shellcheck source=scripts/lib/test_pg.sh
source "${REPO_ROOT}/scripts/lib/test_pg.sh"

LOCAL_SNAPSHOT="$SNAPSHOT"

cleanup() {
  echo "--- cleanup"
  # test_pg_drop refuses the live name itself.
  test_pg_drop "$DB" >/dev/null 2>&1 || true
  test_pg_psql postgres -t -A -c \
    "SELECT count(*) FROM pg_database WHERE datname='${DB}';" 2>/dev/null \
    | sed 's/^/    remaining copies: /'
}
trap cleanup EXIT

echo "=== 0. the test Postgres (the copy lives HERE, never on production) ==="
test_pg_status || true
if ! docker ps --format '{{.Names}}' | grep -qx "$TEST_PG_CONTAINER"; then
  echo "FAILED: the test container $TEST_PG_CONTAINER is not running." >&2
  exit 1
fi

echo
echo "=== 1. the snapshot: a READ-ONLY dump of the live database, taken elsewhere ==="
ls -l "$LOCAL_SNAPSHOT"
sha256sum "$LOCAL_SNAPSHOT"

echo
echo "=== 2. restore the snapshot into a throwaway database on the TEST Postgres ==="
test_pg_create "$DB" \
  || { echo "FAILED: CREATE DATABASE failed." >&2; exit 1; }
docker cp "$LOCAL_SNAPSHOT" "$TEST_PG_CONTAINER:/tmp/dryrun.dump" >/dev/null
docker exec -u postgres "$TEST_PG_CONTAINER" \
  pg_restore -U "$TEST_PG_ADMIN" -d "$DB" --no-owner --no-privileges /tmp/dryrun.dump \
  > /tmp/dryrun-restore.log 2>&1
echo "restore rc=$? (see /tmp/dryrun-restore.log)"
docker exec -u postgres "$TEST_PG_CONTAINER" rm -f /tmp/dryrun.dump

echo
echo "=== 3. the counts BEFORE the migration ==="
COUNTS_SQL="
SELECT 'MEDIA_TOTAL=' || count(*) FROM public.media
UNION ALL SELECT 'MEDIA_ATTACHMENTS=' || count(*) FROM public.media_attachments
UNION ALL SELECT 'DISHES=' || count(*) FROM public.dishes
UNION ALL SELECT 'CATEGORIES=' || count(*) FROM public.categories
UNION ALL SELECT 'LEDGER_ROWS=' || count(*) FROM public.gus_migrations_applied
UNION ALL SELECT 'RIGHTS_COLUMNS=' || count(*) FROM information_schema.columns
 WHERE table_schema='public' AND table_name='media'
   AND column_name IN ('rights_statement','source_url','holding_institution','rights_credit')
ORDER BY 1;"
test_pg_run "$DB" -X -A -t -F'=' -c "$COUNTS_SQL"

echo
echo "=== 4. the FIRST apply ==="
docker exec -i -u postgres "$TEST_PG_CONTAINER" \
  psql -U "$TEST_PG_ADMIN" -d "$DB" -X -v ON_ERROR_STOP=1 --single-transaction < "$MIGRATION" \
  > /tmp/dryrun-apply1.log 2>&1
APPLY1_RC=$?
echo "apply 1 rc=$APPLY1_RC"
grep -E "NOTICE|ERROR|FATAL" /tmp/dryrun-apply1.log | sed 's/^/    /'
if [ "$APPLY1_RC" -ne 0 ]; then
  echo "FAILED: the first apply did not succeed." >&2
  tail -20 /tmp/dryrun-apply1.log
  exit 1
fi

echo
echo "=== 5. the counts AFTER the first apply ==="
test_pg_run "$DB" -X -A -t -F'=' -c "$COUNTS_SQL"

echo
echo "=== 6. the SECOND apply (it must be a NO-OP: idempotence) ==="
docker exec -i -u postgres "$TEST_PG_CONTAINER" \
  psql -U "$TEST_PG_ADMIN" -d "$DB" -X -v ON_ERROR_STOP=1 --single-transaction < "$MIGRATION" \
  > /tmp/dryrun-apply2.log 2>&1
APPLY2_RC=$?
echo "apply 2 rc=$APPLY2_RC"
grep -E "NOTICE|ERROR|FATAL" /tmp/dryrun-apply2.log | sed 's/^/    /'
if [ "$APPLY2_RC" -ne 0 ]; then
  echo "FAILED: the second apply did not succeed -- the migration is NOT idempotent." >&2
  tail -20 /tmp/dryrun-apply2.log
  exit 1
fi

echo
echo "=== 7. the counts AFTER the second apply (must equal the ones after the first) ==="
test_pg_run "$DB" -X -A -t -F'=' -c "$COUNTS_SQL"

echo
echo "=== 8. the ledger on the COPY (0070 must have NO row: Rule 1a) ==="
test_pg_run "$DB" -X -A -t -c \
  "SELECT count(*) FROM public.gus_migrations_applied WHERE name LIKE '0070%';"

echo
if [ "$APPLY1_RC" -eq 0 ] && [ "$APPLY2_RC" -eq 0 ]; then
  echo "DRYRUN_OK=1  (both applies succeeded; the copy is dropped on exit)"
  exit 0
fi
echo "DRYRUN_OK=0"
exit 1
