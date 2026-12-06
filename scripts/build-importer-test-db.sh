#!/usr/bin/env bash
# Build the test database the BUNDLE IMPORTER is proved against.
#
# WHY THIS EXISTS
# --------------
# `scripts/repro-ci-db.sh` reproduces the CI database. That database is
# a FIXTURE of 25 dishes, and 'chongqing-hot-pot' is not among them.
#
# The Chongqing pilot migrations -- gus-246 through gus-249 -- all
# begin with the same shape:
#
#     SELECT count(*) INTO v_dish_present
#       FROM dishes WHERE id = 'a0967733-3c52-42c4-ad3f-dc1d06b5958e';
#
#     IF v_dish_present = 0 THEN
#       RAISE NOTICE '...skipped cleanly...';
#       RETURN;
#     END IF;
#
# So on the CI fixture they SKIP. And they skip the SCHEMA too, not
# just the rows: `ALTER TABLE dish_venues ADD COLUMN IF NOT EXISTS
# confidence text` sits INSIDE that guard, because the column is part
# of the pilot's evidence tier.
#
# The consequence for the importer is sharp:
#
#   * the CI database's `dish_venues` has NO `confidence` column;
#   * LIVE's `dish_venues` HAS one.
#
# An importer proved against the CI fixture would therefore be proved
# against a schema that does not exist in production -- and the first
# bundle applied to live would fail on a column the importer had
# never heard of.
#
# So the importer is proved against a database where the pilot's
# migrations actually RAN. That means the dish must EXIST before
# gus-246 runs.
#
# HOW IT WORKS
# ------------
# This script does NOT reimplement the CI build. The CI build has a
# delicate ORDER -- the sentence population refuses to append to a
# non-empty table, 0032 asserts every published dish has a name and a
# short sentence, 0033 writes the English names, and 0071 asserts
# over exactly the fixture's dish count. Getting that order wrong
# costs a build to discover, and `scripts/repro-ci-db.sh` already
# encodes it.
#
# So:
#
#   1. `scripts/repro-ci-db.sh` builds the CI database, in its order.
#   2. THIS script seeds the pilot's dish -- with the LIVE id, the
#      LIVE slug and the LIVE canonical name -- plus its name row and
#      its short sentence.
#   3. THIS script applies the pilot migrations (gus-246 .. gus-249)
#      and 0073 on top.
#
# The result is a database that has the CI fixture's shape AND the
# pilot's schema -- which is what live has.
#
# The dish is seeded AFTER the CI build because the pilot migrations
# are the LAST thing that runs: they only need the dish to be there,
# and the CI build does not care about it.
#
# USAGE
#   bash scripts/build-importer-test-db.sh [database-name]
#
# The database is a DISPOSABLE COPY. It is created in the TEST
# container, never in the live one.

set -uo pipefail

DB="${1:-gustale_import_test}"

REPO="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO"

# shellcheck source=scripts/lib/test_pg.sh
source scripts/lib/test_pg.sh
CONTAINER="$TEST_PG_CONTAINER"

PILOT_DISH_ID="a0967733-3c52-42c4-ad3f-dc1d06b5958e"
PILOT_DISH_SLUG="chongqing-hot-pot"
PILOT_DISH_NAME="Chongqing hot pot"

fail=0
step() { echo "--- $1"; }
log() { grep -E 'ERROR|NOTICE' "$1" 2>/dev/null | head -4; }

run_pg() {
  docker exec -u postgres -i "$CONTAINER" psql -U postgres -d "$DB" \
    -v ON_ERROR_STOP=1 "$@"
}

echo "=== building $DB in $CONTAINER ==="

step "the CI database"
#
# `repro-ci-db.sh` owns the CI build and its order. It prints its own
# verdict, and it exits non-zero if anything failed.
bash scripts/repro-ci-db.sh "$DB" > /tmp/build_importer_ci.log 2>&1
ci_exit=$?
grep -E 'REPRO_CI_DB_OK|FAILED' /tmp/build_importer_ci.log | tail -6 || true
if [ $ci_exit -ne 0 ]; then
  echo "  FAILED: the CI build"
  grep -E 'FAILED|ERROR' /tmp/build_importer_ci.log | head -8
  fail=1
fi

step "the pilot's dish -- and its name and sentence"
#
# The dish is seeded HERE, after the CI build, so the pilot
# migrations -- which run next -- find it.
#
# The LIVE id, the LIVE slug, the LIVE canonical name: an importer
# proved against a dish with a DIFFERENT id would be proved against
# a fixture that does not resemble production.
#
# The name row and the short sentence are needed because 0032's
# assertion ("every published dish has a name and a short sentence")
# has already run, and because the pilot's own migrations write
# against a published dish.
#
# `dish_names.kind` is CHECKed to 'endonym' | 'exonym' |
# 'romanization'. The English name of the dish is an EXONYM.
run_pg <<'SQL' >/tmp/build_importer_dish.log 2>&1 || { echo "  FAILED: the pilot dish"; log /tmp/build_importer_dish.log; fail=1; }
-- `origin_geo_id` points at the dish's country. gus-249's P12 proof
-- checks that the dish's origin still resolves and that the country
-- row is undisturbed, so the dish must have an origin.
--
-- The origin is taken from the LOCAL CN geo row rather than the live
-- one, because the geo rows are derived per-database: the CI
-- fixture's CN row has its own id.
\set pilot_id 'a0967733-3c52-42c4-ad3f-dc1d06b5958e'
\set pilot_slug 'chongqing-hot-pot'
\set pilot_name 'Chongqing hot pot'

-- THE SEEDED ROW IS REPLACED, NOT DUPLICATED.
--
-- The CI build seeds the pilot dish too -- `seed-chongqing-journey.sql`
-- creates it with the CI's own id. So by the time this script runs,
-- the SLUG is already taken, by a row with a different id.
--
-- A plain INSERT would then violate `dishes_slug_unique` (the
-- `ON CONFLICT (id)` does not cover a slug conflict), and the build
-- would stop. And simply skipping the insert would be worse: the
-- pilot migrations hard-code the LIVE id, so the fixture has to carry
-- that id or they would write to a dish that does not exist.
--
-- So the seeded row goes, and the live-id row takes its place. The
-- seeded row's own rows go with it -- they are the CI fixture's
-- journey beat, which the importer test does not use, and the pilot
-- migrations write their own.
--
-- The FK is immediate, so the dependents are removed BEFORE the dish.
DELETE FROM dish_journey_beats WHERE dish_id IN (
  SELECT id FROM dishes WHERE slug = :'pilot_slug' AND id <> :'pilot_id'
);
DELETE FROM dishes
 WHERE slug = :'pilot_slug'
   AND id <> :'pilot_id';

INSERT INTO dishes (
  id, slug, canonical_name, status, origin_geo_id, created_at, updated_at
)
SELECT :'pilot_id', :'pilot_slug', :'pilot_name',
       'published', g.id, now(), now()
  FROM geo_entities g
 WHERE g.iso_code = 'CN'
ON CONFLICT (id) DO NOTHING;

INSERT INTO dish_names (
  id, dish_id, language, script, name, kind, is_primary, source, created_at
)
SELECT gen_random_uuid(), :'pilot_id', 'en', 'Latn',
       :'pilot_name', 'exonym', true, 'manual', now()
WHERE NOT EXISTS (
  SELECT 1 FROM dish_names n WHERE n.dish_id = :'pilot_id'
);

INSERT INTO description_sentences (
  id, dish_id, field, locale, position, text, created_at, updated_at
)
SELECT gen_random_uuid(), :'pilot_id', 'short', 'en', 1,
       'A Chongqing hot pot: a divided pot of fierce broth, offal and
chiles, cooked at the table.', now(), now()
WHERE NOT EXISTS (
  SELECT 1 FROM description_sentences s
   WHERE s.dish_id = :'pilot_id' AND s.field = 'short'
);
SQL

step "the pilot migrations"
#
# These are the ones that SKIP when the dish is absent. With the dish
# here, they run -- and they create the pilot's schema, including
# `dish_venues.confidence`.
for f in \
  db/migrations/gus-246-chongqing-hot-pot-depth.sql \
  db/migrations/gus-247-chongqing-hot-pot-anatomy.sql \
  db/migrations/gus-248-chongqing-hot-pot-pilot-record.sql \
  db/migrations/gus-249-chongqing-hot-pot-places.sql
do
  [ -f "$f" ] || { echo "  (no $f)"; continue; }
  base="$(basename "$f" .sql)"
  run_pg -f - < "$f" > "/tmp/build_importer_${base}.log" 2>&1 \
    || { echo "  FAILED: $f"; log "/tmp/build_importer_${base}.log"; fail=1; }
done

step "the bundle ledger (0073)"
run_pg -f - < db/migrations/0073_bundles_applied_ledger.sql > /tmp/build_importer_0073.log 2>&1 \
  || { echo "  FAILED: 0073"; log /tmp/build_importer_0073.log; fail=1; }
grep -E 'BUNDLES_APPLIED_PROOFS' /tmp/build_importer_0073.log | tail -1 || true

# THE PRACTICE NOTES (0075).
#
# Phase D's importer writes the practice notes, and it refuses to
# guess: if the table is not there, the apply is REFUSED rather than
# half-done. So the importer's own test database has to have the
# table, or every importer proof would be measuring the refusal
# instead of the apply.
#
# The migration is strictly additive -- one table, no rows -- so it
# cannot change what the earlier proofs see.
step "the practice notes (0075)"
run_pg -f - < db/migrations/0075_dish_practice_notes.sql > /tmp/build_importer_0075.log 2>&1 \
  || { echo "  FAILED: 0075"; log /tmp/build_importer_0075.log; fail=1; }
grep -E 'DISH_PRACTICE_NOTES_PROOFS' /tmp/build_importer_0075.log | tail -1 || true

#
# The dish's `content_type` is NOT changed. On live the pilot's dish
# is `content_type = 'dish'`, and the pilot migrations do not
# mention the column at all -- so 'depth' would be the importer
# inventing a value production does not have.
step "the schema the importer will meet"
run_pg -tAc "
  SELECT 'dish_venues.confidence: ' ||
         CASE WHEN EXISTS (
           SELECT 1 FROM information_schema.columns
           WHERE table_name='dish_venues' AND column_name='confidence'
         ) THEN 'PRESENT' ELSE 'ABSENT' END;
  SELECT 'the pilot rows: culture items=' ||
         (SELECT count(*) FROM dish_culture_items) ||
         ', venues=' || (SELECT count(*) FROM dish_venues);
  SELECT 'the bundle ledger: ' || count(*) FROM public.gus_bundles_applied;
"

echo ""
if [ $fail -eq 0 ]; then
  echo "IMPORTER_TEST_DB_OK=1"
else
  echo "IMPORTER_TEST_DB_OK=0"
fi
exit $fail
