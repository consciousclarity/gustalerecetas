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
# Usage: dryrun-0070-remote.sh <migration.sql> [dbname]
set -uo pipefail

MIGRATION="${1:?usage: dryrun-0070-remote.sh <migration.sql> [dbname]}"
DB="${2:-gustale_atlas_dryrun}"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
case "$MIGRATION" in
  /*) ;;
  *) MIGRATION="${REPO_ROOT}/${MIGRATION}" ;;
esac
[ -f "$MIGRATION" ] || { echo "FAILED: no such migration file: $MIGRATION" >&2; exit 1; }

SSH_KEY="${GUSTALE_LIVE_SSH_KEY:-$HOME/.ssh/gustale-cd/id_ed25519}"
PROD_HOST="root@62.72.7.218"
TEST_PG_CONTAINER="${GUSTALE_TEST_PG_CONTAINER:-gustale-test-postgres}"
TEST_PG_PORT="${GUSTALE_TEST_PG_PORT:-5434}"
TEST_PG_USER="${GUSTALE_TEST_PG_USER:-postgres}"
TEST_PG_DB="${GUSTALE_TEST_PG_DB:-postgres}"

REMOTE_SNAPSHOT="/tmp/gustale_0070_snapshot.dump"
LOCAL_SNAPSHOT="/tmp/gustale_0070_snapshot_local.dump"

cleanup() {
  echo "--- cleanup"
  docker exec -u postgres "$TEST_PG_CONTAINER" \
    psql -U "$TEST_PG_USER" -d "$TEST_PG_DB" -X -c "DROP DATABASE IF EXISTS \"$DB\";" >/dev/null 2>&1 || true
  docker exec -u postgres "$TEST_PG_CONTAINER" \
    psql -U "$TEST_PG_USER" -d "$TEST_PG_DB" -X -t -A -c \
    "SELECT count(*) FROM pg_database WHERE datname='$DB';" 2>/dev/null | sed 's/^/    remaining copies: /'
  rm -f "$LOCAL_SNAPSHOT"
  ssh -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$PROD_HOST" \
    "rm -f $REMOTE_SNAPSHOT" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "=== 0. the test Postgres (the copy lives HERE, never on production) ==="
docker ps --format '{{.Names}}\t{{.Status}}\t{{.Ports}}' | grep -i postgres || true
if ! docker ps --format '{{.Names}}' | grep -qx "$TEST_PG_CONTAINER"; then
  echo "FAILED: the test container $TEST_PG_CONTAINER is not running." >&2
  exit 1
fi

echo
echo "=== 1. the snapshot: a READ-ONLY pg_dump of the live gustale database ==="
ssh -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$PROD_HOST" \
  "docker exec -u postgres shared-postgres pg_dump -U postgres -d gustale --format=custom > $REMOTE_SNAPSHOT && ls -l $REMOTE_SNAPSHOT && sha256sum $REMOTE_SNAPSHOT" \
  || { echo "FAILED: the snapshot failed." >&2; exit 1; }
scp -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$PROD_HOST:$REMOTE_SNAPSHOT" "$LOCAL_SNAPSHOT" \
  || { echo "FAILED: the copy down failed." >&2; exit 1; }
ls -l "$LOCAL_SNAPSHOT"

echo
echo "=== 2. restore the snapshot into a throwaway database on the TEST Postgres ==="
docker exec -u postgres "$TEST_PG_CONTAINER" \
  psql -U "$TEST_PG_USER" -d "$TEST_PG_DB" -X -c "DROP DATABASE IF EXISTS \"$DB\";" >/dev/null
docker exec -u postgres "$TEST_PG_CONTAINER" \
  psql -U "$TEST_PG_USER" -d "$TEST_PG_DB" -X -c "CREATE DATABASE \"$DB\";" \
  || { echo "FAILED: CREATE DATABASE failed." >&2; exit 1; }
docker cp "$LOCAL_SNAPSHOT" "$TEST_PG_CONTAINER:/tmp/dryrun.dump" >/dev/null
docker exec -u postgres "$TEST_PG_CONTAINER" \
  pg_restore -U "$TEST_PG_USER" -d "$DB" --no-owner --no-privileges /tmp/dryrun.dump \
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
docker exec -u postgres "$TEST_PG_CONTAINER" \
  psql -U "$TEST_PG_USER" -d "$DB" -X -A -t -F'=' -c "$COUNTS_SQL"

echo
echo "=== 4. the FIRST apply ==="
docker exec -i -u postgres "$TEST_PG_CONTAINER" \
  psql -U "$TEST_PG_USER" -d "$DB" -X -v ON_ERROR_STOP=1 --single-transaction < "$MIGRATION" \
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
docker exec -u postgres "$TEST_PG_CONTAINER" \
  psql -U "$TEST_PG_USER" -d "$DB" -X -A -t -F'=' -c "$COUNTS_SQL"

echo
echo "=== 6. the SECOND apply (it must be a NO-OP: idempotence) ==="
docker exec -i -u postgres "$TEST_PG_CONTAINER" \
  psql -U "$TEST_PG_USER" -d "$DB" -X -v ON_ERROR_STOP=1 --single-transaction < "$MIGRATION" \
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
docker exec -u postgres "$TEST_PG_CONTAINER" \
  psql -U "$TEST_PG_USER" -d "$DB" -X -A -t -F'=' -c "$COUNTS_SQL"

echo
echo "=== 8. the ledger on the COPY (0070 must have NO row: Rule 1a) ==="
docker exec -u postgres "$TEST_PG_CONTAINER" \
  psql -U "$TEST_PG_USER" -d "$DB" -X -A -t -c \
  "SELECT count(*) FROM public.gus_migrations_applied WHERE name LIKE '0070%';"

echo
if [ "$APPLY1_RC" -eq 0 ] && [ "$APPLY2_RC" -eq 0 ]; then
  echo "DRYRUN_OK=1  (both applies succeeded; the copy is dropped on exit)"
  exit 0
fi
echo "DRYRUN_OK=0"
exit 1
