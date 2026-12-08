#!/usr/bin/env bash
# Restore the READ-ONLY live snapshot into the LOCAL test postgres as a
# throwaway rehearsal database, and report its shape.
#
# The copy is rebuilt from the live dump every time, so a failed apply
# cannot leave half-written rows behind for the next run to find.
#
# `db_guard.resolve` refuses the live database by NAME and
# unconditionally -- no environment variable can override it -- so the
# script cannot be pointed at production by accident.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/../.."

BUNDLES="${*:-}"
COPY="${GUSTALE_REHEARSAL_COPY:-gustale_batch2_copy}"
DUMP="${GUSTALE_REHEARSAL_DUMP:-/tmp/live-batch2-copy.dump}"
CONTAINER="${GUSTALE_PG_CONTAINER:-gustale-test-postgres}"

# 1. the guard names the copy, and refuses live by name
COPY="$(python3 scripts/lib/db_guard.py "the batch 2 rehearsal" "$COPY" 2>&1)" || {
  echo "$COPY" >&2
  exit 1
}
echo "REHEARSAL COPY: $COPY"

if [ ! -f "$DUMP" ]; then
  echo "MISSING DUMP $DUMP -- take a read-only snapshot first" >&2
  exit 1
fi

# 2. drop + create on the TEST container only
docker exec -u postgres "$CONTAINER" psql -U postgres \
  -c "DROP DATABASE IF EXISTS $COPY" >/dev/null
docker exec -u postgres "$CONTAINER" psql -U postgres \
  -c "CREATE DATABASE $COPY" >/dev/null

# 3. the dump lives INSIDE the container, so the restore reads it there.
#    `docker exec -i ... pg_restore < file` would feed the host's file.
docker cp "$DUMP" "${CONTAINER}:/tmp/live-batch2-copy.dump" >/dev/null
docker exec -u postgres "$CONTAINER" pg_restore -U postgres -d "$COPY" \
  --no-owner --no-privileges /tmp/live-batch2-copy.dump \
  > /tmp/restore-batch2.log 2>&1 || true
echo "RESTORE ERRORS: $(grep -c 'ERROR' /tmp/restore-batch2.log || true)"

# 4. the copy has LIVE's shape, or the rehearsal proves nothing
echo "=== the copy's shape ==="
docker exec -u postgres "$CONTAINER" psql -U postgres -d "$COPY" -tAc "
  SELECT 'dish_culture_items=' || count(*) FROM public.dish_culture_items;
  SELECT 'dish_venues=' || count(*) FROM public.dish_venues;
  SELECT 'dish_lineages=' || count(*) FROM public.dish_lineages;
  SELECT 'dish_ingredients=' || count(*) FROM public.dish_ingredients;
  SELECT 'dish_dish_ingredient_categories=' || count(*) FROM public.dish_dish_ingredient_categories;
  SELECT 'dish_journey_beats=' || count(*) FROM public.dish_journey_beats;
  SELECT 'dish_journey_movements=' || count(*) FROM public.dish_journey_movements;
  SELECT 'dish_practice_notes=' || count(*) FROM public.dish_practice_notes;
  SELECT 'sources=' || count(*) FROM public.sources;
  SELECT 'tom-yum=' || count(*) FROM public.dishes WHERE slug = 'tom-yum';
  SELECT 'chongqing=' || count(*) FROM public.dishes WHERE slug = 'chongqing-hot-pot';
  SELECT 'gus_bundles_applied=' || count(*) FROM public.gus_bundles_applied;
"
