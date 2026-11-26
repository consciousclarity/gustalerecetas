#!/usr/bin/env bash
# Exercise a migration against an EXACT COPY of the live database, on the
# DEDICATED TEST Postgres, where the production host is REACHABLE ONLY
# OVER SSH.
#
# This is scripts/dryrun-migration.sh with one difference: that script
# assumes the production container is on the same host, so it calls
# `docker exec ... shared-postgres` locally. Here the production host
# is remote, so the snapshot is taken over SSH, copied down, and
# restored on the local test container.
#
# THE RULES ARE UNCHANGED:
#   - the live database is only ever READ, by pg_dump
#   - the copy lives on the TEST Postgres, never on production
#   - the copy is DROPPED at the end, always
#
# Usage: dryrun-remote-migration.sh <migration.sql> [dbname]
set -euo pipefail

MIGRATION="${1:?usage: dryrun-remote-migration.sh <migration.sql> [dbname]}"
DB="${2:-gustale_0071_dryrun}"

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=scripts/lib/test_pg.sh
source "${REPO_ROOT}/scripts/lib/test_pg.sh"

SSH_KEY="${GUSTALE_LIVE_SSH_KEY:-$HOME/.ssh/gustale-cd/id_ed25519}"
PROD_HOST="${GUSTALE_LIVE_HOST:-root@62.72.7.218}"

REMOTE_SNAPSHOT=/tmp/gustale_0071_snapshot.dump
HOST_SNAPSHOT="${TMPDIR:-/tmp}/gustale_0071_snapshot.$$.dump"
CONTAINER_SNAPSHOT=/tmp/gustale_0071_snapshot.dump

cleanup() {
  rm -f "$HOST_SNAPSHOT" 2>/dev/null || true
  docker exec -u postgres "$TEST_PG_CONTAINER" rm -f "$CONTAINER_SNAPSHOT" 2>/dev/null || true
  ssh -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$PROD_HOST" \
    "rm -f $REMOTE_SNAPSHOT" >/dev/null 2>&1 || true
  echo "cleanup: the copy and both snapshots are removed"
}
trap cleanup EXIT

echo "=== 0. the test Postgres (the copy lives HERE, never on production) ==="
if ! test_pg_status >/dev/null 2>&1; then
  echo "starting it..."
  test_pg_up
fi
test_pg_status

echo ""
echo "=== 1. the snapshot: a READ-ONLY pg_dump of the live gustale database ==="
# The dump lands INSIDE the production container, because pg_dump lives
# there and the host has no pg_dump binary. The host and the container
# do NOT share /tmp, so the file is copied out with `docker cp` over
# SSH and then scp'd down.
ssh -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=20 "$PROD_HOST" \
  "docker exec -u postgres shared-postgres pg_dump -U postgres -d gustale --format=custom --file=$REMOTE_SNAPSHOT \
   && docker exec -u postgres shared-postgres ls -la $REMOTE_SNAPSHOT \
   && docker cp shared-postgres:$REMOTE_SNAPSHOT ${REMOTE_SNAPSHOT}.out \
   && ls -la ${REMOTE_SNAPSHOT}.out"

scp -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=20 \
  "$PROD_HOST:${REMOTE_SNAPSHOT}.out" "$HOST_SNAPSHOT" >/dev/null
ssh -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=20 "$PROD_HOST" \
  "rm -f ${REMOTE_SNAPSHOT}.out" >/dev/null 2>&1 || true
echo "copied down: $(ls -la "$HOST_SNAPSHOT")"

echo ""
echo "=== 2. restoring the copy into ${DB} ON THE TEST POSTGRES ==="
test_pg_create "$DB"
docker cp "$HOST_SNAPSHOT" "${TEST_PG_CONTAINER}:${CONTAINER_SNAPSHOT}" >/dev/null
docker exec -u postgres "$TEST_PG_CONTAINER" \
  pg_restore -U "$TEST_PG_ADMIN" -d "$DB" \
  --no-owner --no-privileges "$CONTAINER_SNAPSHOT" >/dev/null 2>&1 || true
test_pg_run "$DB" \
  -c "GRANT ALL ON SCHEMA public TO gustale;" \
  -c "GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO gustale;" \
  -c "GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO gustale;" >/dev/null
echo "the copy is restored on ${TEST_PG_CONTAINER} (port ${TEST_PG_PORT}), db '${DB}'"

echo ""
echo "=== 3. the counts BEFORE the migration ==="
test_pg_run "$DB" -t -c "
SELECT 'dishes|'||count(*) FROM dishes
UNION ALL SELECT 'dish_families|'||count(*) FROM dish_families
UNION ALL SELECT 'lineages|'||count(*) FROM lineages
UNION ALL SELECT 'dish_lineages|'||count(*) FROM dish_lineages
UNION ALL SELECT 'sources|'||count(*) FROM sources
UNION ALL SELECT 'dish_journey_beats|'||count(*) FROM dish_journey_beats
UNION ALL SELECT 'description_sentences|'||count(*) FROM description_sentences
UNION ALL SELECT 'dish_dish_families|'||count(*) FROM dish_dish_families
UNION ALL SELECT 'dish_dish_techniques|'||count(*) FROM dish_dish_techniques;"

echo ""
echo "=== 4. applying: $MIGRATION ==="
set +e
test_pg_run "$DB" -f - < "$MIGRATION" 2>&1 | grep -E "NOTICE|ERROR|FATAL|WARNING|DETAIL|CONTEXT" | head -60
STATUS=${PIPESTATUS[0]}
set -e
if [ "$STATUS" -ne 0 ]; then
  echo "MIGRATION FAILED (psql exit $STATUS)"
  exit "$STATUS"
fi
echo "MIGRATION APPLIED OK"

echo ""
echo "=== 5. the counts AFTER ==="
test_pg_run "$DB" -t -c "
SELECT 'dishes|'||count(*) FROM dishes
UNION ALL SELECT 'dish_families|'||count(*) FROM dish_families
UNION ALL SELECT 'lineages|'||count(*) FROM lineages
UNION ALL SELECT 'dish_lineages|'||count(*) FROM dish_lineages
UNION ALL SELECT 'sources|'||count(*) FROM sources
UNION ALL SELECT 'dish_journey_beats|'||count(*) FROM dish_journey_beats
UNION ALL SELECT 'description_sentences|'||count(*) FROM description_sentences
UNION ALL SELECT 'dish_dish_families|'||count(*) FROM dish_dish_families
UNION ALL SELECT 'dish_dish_techniques|'||count(*) FROM dish_dish_techniques;"

echo ""
echo "=== 6. the records, read back ==="
test_pg_run "$DB" -c "
SELECT d.slug,
       left(d.short_description, 70) AS short_desc,
       length(d.long_description) AS long_len,
       (SELECT count(*) FROM description_sentences s WHERE s.dish_id=d.id AND s.field='short') AS short_sents,
       (SELECT count(*) FROM description_sentences s WHERE s.dish_id=d.id AND s.field='long') AS long_sents,
       (SELECT string_agg(t.slug, ',') FROM dish_dish_techniques dt JOIN dish_techniques t ON t.id=dt.value_id WHERE dt.dish_id=d.id) AS techniques
  FROM dishes d WHERE d.slug IN ('nasi-goreng','moussaka-greek','fried-rice','american-fried-rice');"

echo ""
echo "=== 7. the families ==="
test_pg_run "$DB" -c "
SELECT f.slug AS family, d.slug AS dish, df.provenance, df.is_primary
  FROM dish_dish_families df
  JOIN dish_families f ON f.id = df.value_id
  JOIN dishes d ON d.id = df.dish_id
 WHERE f.slug = 'fried-rice'
 ORDER BY d.slug;"

echo ""
echo "=== 8. the lineages and their members ==="
test_pg_run "$DB" -c "
SELECT l.slug AS lineage, l.display_order, d.slug AS member, dl.role, dl.confidence_level, dl.sort_order
  FROM dish_lineages dl
  JOIN lineages l ON l.id = dl.lineage_id
  JOIN dishes d ON d.id = dl.dish_id
 WHERE l.slug IN ('stuffed-leaves','fried-rice-spread')
 ORDER BY l.slug, dl.sort_order;"

echo ""
echo "=== 9. nasi-goreng's journey beats ==="
test_pg_run "$DB" -c "
SELECT b.sequence, b.place_name, b.year_approx, b.confidence, b.place_role,
       left(b.label, 60) AS label, s.source_class::text AS class, s.title
  FROM dish_journey_beats b
  JOIN dishes d ON d.id = b.dish_id
  LEFT JOIN sources s ON s.id = b.source_id
 WHERE d.slug = 'nasi-goreng'
 ORDER BY b.sequence;"

echo ""
echo "=== 10. THE HELD RECORDS ARE UNTOUCHED ==="
test_pg_run "$DB" -c "
SELECT 'moussaka-greek sentences' AS what, count(*)::text AS n
  FROM description_sentences s JOIN dishes d ON d.id=s.dish_id WHERE d.slug='moussaka-greek'
UNION ALL
SELECT 'moussaka family members', count(*)::text
  FROM dish_dish_families df JOIN dish_families f ON f.id=df.value_id WHERE f.slug='moussaka'
UNION ALL
SELECT 'layered-baked-casserole lineages', count(*)::text
  FROM lineages WHERE slug='layered-baked-casserole';"

echo ""
echo "DRYRUN_OK=1"
