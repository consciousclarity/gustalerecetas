#!/usr/bin/env bash
# REBUILD THE LOCAL PREVIEW DATABASE FOR THE CHONGQING PILOT.
#
# WHAT IT DOES, and why each step is here:
#
#   1. clones the CI chain's final database -- the schema, exactly as CI
#      sees it, so the preview is not a hand-made schema
#   2. seeds the ONE dish row the pilot needs, taken from the live row
#      but with the geo id resolved by ISO CODE, because the live CN row
#      and the chain's CN row are different rows with different ids
#   3. applies gus-246, gus-247, gus-248 and gus-249 in that order
#
# THE ORDER MATTERS:
#
#   gus-246  the depth rows. It is GUARDED on the dish existing, so it
#            does nothing until step 2 has run.
#   gus-247  the anatomy. Same guard.
#   gus-248  the pilot RECORD: the title, the names, the family. Same
#            guard, and it is the one that creates the 'chinese-hot-pot'
#            FORM family and joins the dish to it.
#   gus-249  the pilot's PLACES: Chongqing, Sichuan and China as reviewed
#            place associations, with their citations. Same guard, and it
#            cites the sources gus-246 seeds, so it has to come last.
#
# NOTHING HERE TOUCHES LIVE. It reads from the local test Postgres only.

set -euo pipefail

cd "$(dirname "$0")/.."
REPO="$(pwd)"

DB="${1:-gustale_preview_chongqing}"
CHAIN_DB="${2:-gustale_cichain_final2}"
DISH_ID="a0967733-3c52-42c4-ad3f-dc1d06b5958e"

# THIS SCRIPT DROPS A DATABASE, so it must resolve its target through
# the guard. `DROP DATABASE` is CLUSTER-SCOPED: `bash
# scripts/rebuild-chongqing-preview.sh gustale` would DROP THE LIVE
# DATABASE and recreate it empty. The name-based scan in
# scripts/check-no-live-db-defaults.py sees only `$DB` and passes it --
# the danger is in the ARGUMENT, not in the text. So the guard vets the
# name before anything is dropped, exactly as
# scripts/ci-migration-chain.sh does.
PYTHON_BIN="${PYTHON_BIN:-python3}"
command -v "$PYTHON_BIN" >/dev/null 2>&1 || {
  echo "::error::no python3 on PATH; cannot vet the preview's target database."
  exit 1
}

GUSTALE_PREVIEW_DB="$("$PYTHON_BIN" scripts/lib/db_guard.py rebuild-chongqing-preview.sh "$DB")" || {
  echo "::error::the preview builder refuses to target the live database."
  echo "::error::It DROPs and recreates its target, so live must never be one."
  echo "::error::Use a throwaway database."
  exit 1
}
DB="$GUSTALE_PREVIEW_DB"

PSQL=(docker exec -i gustale-test-postgres psql -U postgres)

echo "--- the clone"
"${PSQL[@]}" -d postgres -c "DROP DATABASE IF EXISTS ${DB} WITH (FORCE);" >/dev/null
"${PSQL[@]}" -d postgres -c "CREATE DATABASE ${DB} TEMPLATE ${CHAIN_DB};" >/dev/null
echo "    ${DB} is a clone of ${CHAIN_DB}"

echo "--- the dish row"
# The dish row is seeded with the geo id resolved BY ISO CODE. The live
# row points at the live CN geo row; the chain's CN geo row is a
# different row with a different id, so the live id would fail the FK.
"${PSQL[@]}" -d "${DB}" -v ON_ERROR_STOP=1 <<SQL
INSERT INTO dishes (
  id, canonical_name, slug, short_description, long_description,
  origin_geo_id, origin_location, status, view_count, edit_count,
  contributor_count, created_at, updated_at, created_by,
  last_edited_by, pool_a_batch, sentence_managed, content_type
) VALUES (
  '${DISH_ID}',
  'mala hot pot',
  'chongqing-hot-pot',
  'A Chinese hot pot called Chongqing hot pot, spicy hot pot, or mala hotpot, is usually eaten in restaurants. It resembles roadside malatang outside restaurants and dry stir-fried mala xiang guo in restaurants.',
  'Chongqing hot pot is similar to the dry stir-fried mala xiang guo (麻辣香锅) which is also eaten in restaurants.',
  (SELECT id FROM geo_entities WHERE iso_code = 'CN'),
  NULL, 'published', 2384, 0, 0,
  now(), now(), 'wikidata-derived', NULL, NULL, 'f', 'dish'
)
ON CONFLICT (id) DO NOTHING;

-- The legacy name row, copied from the live row EXACTLY: same id, same
-- language, same SCRIPT, same kind. The script matters -- a row with a
-- NULL script is a DIFFERENT row from the one gus-248 demotes, and a
-- scriptless primary row outranks the one the migration makes primary,
-- so the H1 would keep reading the old name.
INSERT INTO dish_names (id, dish_id, language, script, name, kind, is_primary)
VALUES (
  'afbae55d-db5c-42ed-bf96-8ab6495d3816',
  '${DISH_ID}', 'en', 'Latn', 'mala hot pot', 'endonym', true
)
ON CONFLICT (id) DO NOTHING;
SQL
echo "    the dish row is in"

echo "--- the migrations"
for m in \
  gus-246-chongqing-hot-pot-depth \
  gus-247-chongqing-hot-pot-anatomy \
  gus-248-chongqing-hot-pot-pilot-record \
  gus-249-chongqing-hot-pot-places
do
  printf '    %-46s ' "${m}"
  out=$("${PSQL[@]}" -d "${DB}" -v ON_ERROR_STOP=1 -f - < "db/migrations/${m}.sql" 2>&1) || {
    echo "FAILED"
    echo "${out}" | grep -E 'ERROR|NOTICE' | tail -12
    exit 1
  }
  echo "${out}" | grep -oE 'GUS2[0-9]+_[A-Z_]+: [0-9]+ passed, [0-9]+ failed[^,]*' | tail -1 || echo "ok"
done

echo "--- the counts"
"${PSQL[@]}" -d "${DB}" -t -A -F ' ' -c "
SELECT
  (SELECT count(*) FROM dishes WHERE slug='chongqing-hot-pot'),
  (SELECT count(*) FROM dish_culture_items WHERE dish_id='${DISH_ID}'),
  (SELECT count(*) FROM dish_journey_stories WHERE dish_id='${DISH_ID}'),
  (SELECT count(*) FROM dish_anatomy_parts WHERE dish_id='${DISH_ID}'),
  (SELECT count(*) FROM dish_journey_beats WHERE dish_id='${DISH_ID}'),
  (SELECT count(*) FROM dish_place_associations WHERE dish_id='${DISH_ID}');
" | sed 's/^/    the dish, culture, stories, anatomy, beats, places: /'
