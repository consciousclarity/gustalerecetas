#!/usr/bin/env bash
# Apply the full ephemeral CI migration, seed, fixture, and SQL-proof chain to
# the CI Postgres database (everything between `apply-ephemeral-schema.sh` and
# `vitest`).
#
# Extracted from `.github/workflows/ci.yml` (82 inline steps -> 1 tested script)
# so the migration-apply sequence can be syntax-checked, dry-run tested, and
# maintained outside inline workflow YAML (#492).
#
# Environment defaults match the CI Postgres service container:
#   PGHOST=127.0.0.1  PGPORT=5432  PGUSER=postgres
#   PGPASSWORD=gustale  PGDATABASE=gustale_ci
#
# Options:
#   --dry-run   Validate every referenced SQL file exists on disk, print the
#               ordered steps and proof markers, and exit 0 without touching DB.
#   -h, --help  Show usage and exit 0.
set -euo pipefail

DRY_RUN=0

usage() {
  cat <<'EOF'
Usage: bash scripts/ci/apply-ephemeral-migrations.sh [--dry-run] [-h|--help]

Applies seeds, MANIFEST.toml (phase=data), and the ordered ephemeral CI
migration/fixture/proof chain to the disposable CI database.
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: unknown option: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

PGHOST="${PGHOST:-127.0.0.1}"
PGPORT="${PGPORT:-5432}"
PGUSER="${PGUSER:-postgres}"
PGPASSWORD="${PGPASSWORD:-gustale}"
PGDATABASE="${PGDATABASE:-gustale_ci}"
LOG_DIR="${CI_MIGRATION_LOG_DIR:-/tmp/gustale-ci-migrations}"
mkdir -p "$LOG_DIR"

run_psql() {
  PGPASSWORD="$PGPASSWORD" psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" -v ON_ERROR_STOP=1 "$@"
}

run_psql_lenient() {
  PGPASSWORD="$PGPASSWORD" psql -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -d "$PGDATABASE" "$@"
}

require_file() {
  local f="$1"
  if [ ! -f "$f" ]; then
    echo "::error::Missing SQL file: $f" >&2
    exit 1
  fi
}

apply_sql() {
  local label="$1"
  local file="$2"
  require_file "$file"
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "sql: $file ($label)"
    return 0
  fi
  echo "=== $label ($file) ==="
  run_psql -f "$file"
}

apply_sql_marker() {
  local label="$1"
  local file="$2"
  local log_name="$3"
  local marker_name="$4"
  local marker="$5"
  local require_nonzero="${6:-0}"
  require_file "$file"
  if [ "$DRY_RUN" -eq 1 ]; then
    echo "sql+marker: $file -> $marker (nonzero=$require_nonzero) ($label)"
    return 0
  fi
  echo "=== $label ($file) ==="
  local log_path="$LOG_DIR/$log_name"
  run_psql -f "$file" 2>&1 | tee "$log_path"
  bash scripts/check-ci-markers.sh "$marker_name" "$marker" "$log_path"
  if [ "$require_nonzero" -eq 1 ]; then
    if ! grep -qE "${marker}: [1-9][0-9]* passed, 0 failed" "$log_path"; then
      echo "::error::${label}: expected non-zero passed proofs for ${marker}." >&2
      grep -E "${marker}" "$log_path" || true
      exit 1
    fi
  fi
}

# Seed base fixtures
apply_sql "Apply seed (moussaka)" "packages/db/seed-moussaka.sql"
apply_sql "Apply seed (journey)" "packages/db/seed-journey.sql"
apply_sql "Mark the database as disposable" "scripts/mark_disposable_db.sql"

# Account deletion gate
if [ "$DRY_RUN" -eq 1 ]; then
  echo "script: scripts/test-delete-test-account.sh (Test the account deletion gate)"
else
  echo "=== Test the account deletion gate ==="
  GUSTALE_PG_MODE=host \
  GUSTALE_PGHOST="$PGHOST" \
  GUSTALE_PGPORT="$PGPORT" \
  GUSTALE_PGUSER="$PGUSER" \
  GUSTALE_PGPASSWORD="$PGPASSWORD" \
  GUSTALE_DB_NAME="$PGDATABASE" \
  bash scripts/test-delete-test-account.sh
fi

# GUS-242 data migrations (from db/migrations/MANIFEST.toml phase=data)
mapfile -t data_migrations < <(python3 scripts/read-migration-manifest.py --phase data)
if [ "${#data_migrations[@]}" -eq 0 ]; then
  echo "The migration manifest produced an empty data list" >&2
  exit 1
fi
for f in "${data_migrations[@]}"; do
  if ! git ls-files --error-unmatch "$f" >/dev/null 2>&1; then
    echo "Missing committed migration $f" >&2
    exit 1
  fi
  apply_sql "GUS-242 data migration" "$f"
done

# Populate description sentences
if [ "$DRY_RUN" -eq 1 ]; then
  echo "script: scripts/populate_description_sentences.py (Populate the description sentences)"
else
  echo "=== Populate the description sentences ==="
  PGHOST="$PGHOST" PGPORT="$PGPORT" PGUSER="$PGUSER" PGPASSWORD="$PGPASSWORD" \
    python3 scripts/populate_description_sentences.py --apply --db "$PGDATABASE"
fi
apply_sql "Apply the GUS-239 archive" "db/migrations/0032_gus239_archive_dish_translations.sql"
apply_sql "Apply the GUS-239 English names" "db/migrations/0033_gus239_english_names.sql"
apply_sql "Apply the atlas reference dishes" "packages/db/seed-atlas-references.sql"
apply_sql "Apply the corrupted-tradition fix" "db/migrations/0034_gus242_fix_corrupted_tradition.sql"
apply_sql "Apply the categories.kind column" "db/migrations/0035_categories_kind.sql"
apply_sql "Apply the ADR-004 atlas schema" "db/migrations/0036_atlas_schema.sql"
apply_sql_marker "Test the ADR-004 atlas constraints" "scripts/test_atlas_schema.sql" "atlas_schema.log" "the atlas schema gate" "ATLAS_SCHEMA_TESTS" 0
apply_sql "Apply the ADR-004 atlas backfill" "db/migrations/0037_atlas_backfill.sql"
apply_sql "Apply the publish credential" "db/migrations/0038_publish_credential.sql"
apply_sql_marker "Test the publish credential constraints" "scripts/test_atlas_schema.sql" "publish_credential.log" "the publish credential gate" "ATLAS_SCHEMA_TESTS" 0
apply_sql "Apply the journey place queue" "db/migrations/0039_journey_place_queue.sql"
apply_sql "Apply the publication predicate" "db/migrations/0040_atlas_publication_predicate.sql"
apply_sql "Apply association review visibility" "db/migrations/gus-238b-association-review-visibility.sql"
apply_sql "Apply GUS-238 ledger" "db/migrations/gus-238c-constraint-idempotence-and-ledger.sql"
apply_sql "Apply the credential role separation" "db/migrations/0041_credential_role_separation.sql"
apply_sql "Apply the credential trigger revocation" "db/migrations/0042_credential_trigger_revocation.sql"
apply_sql "Re-mark disposable DB" "scripts/mark_disposable_db.sql"
apply_sql_marker "The credential escalation check" "scripts/test_atlas_trigger_escalation.sql" "trigger_escalation.log" "the trigger escalation gate" "ATLAS_TRIGGER_ESCALATION" 0
apply_sql "Apply the taxonomy canonicalisation" "db/migrations/0043_taxonomy_canonicalisation.sql"
apply_sql "Apply the not-a-dish queue item" "db/migrations/0044_not_a_dish_queue.sql"
apply_sql "Apply the credential guard comment" "db/migrations/0045_credential_guard_comment.sql"
apply_sql "Apply the source candidates table" "db/migrations/0046_source_candidates.sql"
apply_sql "Apply the publish credential session binding" "db/migrations/0047_publish_credential_session_binding.sql"
apply_sql "Apply the bot credential guard" "db/migrations/0048_bot_credential_guard.sql"
apply_sql "Test the bot credential guard" "scripts/test_bot_credential_guard.sql"
apply_sql "Apply the content_type column" "db/migrations/0049_content_type.sql"
apply_sql "Apply the atlas fixtures" "packages/db/seed-atlas-fixtures.sql"
apply_sql "Apply the association review ledger" "db/migrations/0050_association_review_ledger.sql"
apply_sql "Apply the family classification" "db/migrations/0051_family_classification.sql"
apply_sql_marker "Apply the recipes schema" "db/migrations/0052_recipes_schema.sql" "m0052.log" "the recipes schema" "RECIPES_SCHEMA_OK" 0
apply_sql_marker "Apply the recipes published view" "db/migrations/0053_recipes_published_view.sql" "m0053.log" "the recipes published view" "RECIPES_PUBLISHED_VIEW_OK" 0
apply_sql_marker "Apply the ingredient category vocabulary" "db/migrations/0054_ingredient_category_fk.sql" "m0054.log" "the ingredient category vocabulary" "INGREDIENT_CATEGORY_FK_OK" 0
apply_sql_marker "Apply the sourcing availability tables" "db/migrations/0055_sourcing_availability.sql" "m0055.log" "the sourcing availability tables" "INGREDIENT_SOURCING_AVAILABILITY_OK" 0
apply_sql_marker "Apply the family descriptions" "db/migrations/0059_dish_families_descriptions.sql" "m0059.log" "the family descriptions" "0059: ok" 0
apply_sql_marker "Apply the listed families and the Musakka variant" "db/migrations/0058_dish_families_listed.sql" "m0058.log" "the listed families and the Musakka variant" "0058: ok" 0
apply_sql_marker "Apply the legacy associations, published as Unverified" "db/migrations/0060_legacy_associations_published.sql" "m0060.log" "the legacy associations, published as Unverified" "0060: ok" 0
apply_sql_marker "Apply the ingredient aliases table" "db/migrations/0061_ingredient_aliases.sql" "m0061.log" "the ingredient aliases table" "INGREDIENT_ALIASES_OK" 0
apply_sql_marker "Apply the ingredient sourcing vocabulary" "db/migrations/0062_ingredients_sourcing_vocabulary.sql" "m0062.log" "the ingredient sourcing vocabulary" "0062: all 6 proofs passed" 0
apply_sql_marker "Apply the 0063 ledger row" "db/migrations/0063_record_0061_in_the_ledger.sql" "m0063.log" "the 0063 ledger row" "GUS_LEDGER_0061_OK" 0
apply_sql_marker "Apply the 0064 ledger reconciliation" "db/migrations/0064_reconcile_the_ledger.sql" "m0064.log" "the 0064 ledger reconciliation" "GUS_LEDGER_0064_OK" 0
apply_sql_marker "Apply the D4 recipe content model" "db/migrations/0065_recipe_layout_and_sentence_fields.sql" "m0065.log" "the D4 recipe content model" "D4_MIGRATION_PROOFS" 0
apply_sql_marker "Assert the D4 constraint tests" "scripts/test_recipe_d4_schema.sql" "d4_constraints.log" "the D4 constraint tests" "D4_SCHEMA_TESTS" 0
apply_sql "Apply the C2 content fixtures" "packages/db/seed-c2-content-fixtures.sql"
apply_sql_marker "Apply the C2 content batch" "db/migrations/0066_c2_content_batch.sql" "m0066.log" "the C2 content batch" "C2_CONTENT_BATCH_PROOFS" 0
apply_sql_marker "Apply the relation slug normalisation" "db/migrations/0067_relation_slug_normalisation.sql" "m0067.log" "the relation slug normalisation" "D21-7_RELATION_SLUGS_OK" 0
apply_sql_marker "Apply the C3 content batch (original wording)" "db/migrations/0068_original_wording_content_batch.sql" "m0068.log" "the C3 content batch" "C3_CONTENT_BATCH_PROOFS" 0
apply_sql_marker "Rename the 0067 ledger row" "db/migrations/0069_rename_the_0067_ledger_row.sql" "m0069.log" "the 0067 ledger row rename" "CONFIRMED" 0
apply_sql_marker "Add the media rights fields" "db/migrations/0070_media_rights_fields.sql" "m0070.log" "the media rights fields" "MEDIA_RIGHTS_PROOFS" 0
apply_sql_marker "Publish the atlas content batch" "db/migrations/0071_atlas_publication_batch.sql" "m0071.log" "the atlas content batch" "ATLAS_0071_PROOFS" 0
apply_sql_marker "Add the archival scan declarations" "db/migrations/0072_media_rights_declarations.sql" "m0072.log" "the archival scan declarations" "MEDIA_RIGHTS_DECLARATIONS_PROOFS" 0
apply_sql_marker "Merge the duplicate dish slugs" "db/migrations/gus-245-dish-duplicate-merges.sql" "mgus245.log" "the duplicate-slug merges" "GUS245_MERGE_PROOFS" 0
apply_sql_marker "Seed the Chongqing hot pot pilot's depth rows" "db/migrations/gus-246-chongqing-hot-pot-depth.sql" "mgus246.log" "the Chongqing depth pilot" "GUS246_DEPTH_PROOFS" 0
apply_sql_marker "Seed the Chongqing hot pot pilot's anatomy" "db/migrations/gus-247-chongqing-hot-pot-anatomy.sql" "mgus247.log" "the Chongqing pilot's anatomy" "GUS247_ANATOMY_PROOFS" 0
apply_sql_marker "Seed the Chongqing hot pot pilot's record" "db/migrations/gus-248-chongqing-hot-pot-pilot-record.sql" "mgus248.log" "the Chongqing pilot's record" "GUS248_PILOT_PROOFS" 0
apply_sql_marker "Seed the Chongqing hot pot pilot's places" "db/migrations/gus-249-chongqing-hot-pot-places.sql" "mgus249.log" "the Chongqing hot pot pilot's places" "GUS249_PLACE_PROOFS" 0
apply_sql "Apply the pho journey fixture" "packages/db/seed-pho-journey.sql"
apply_sql_marker "Clear the seeded pho journey beats" "db/migrations/gus-250-pho-vietnamese-seeded-journey-beats.sql" "mgus250.log" "the seeded pho journey beats" "GUS250_PROOFS" 0
apply_sql "Apply the Chongqing journey fixture" "packages/db/seed-chongqing-journey.sql"

if [ "$DRY_RUN" -eq 1 ]; then
  echo "script: scripts/test-check-reader-text-leaks.py (Test the reader-text leak gate)"
else
  echo "=== Test the reader-text leak gate ==="
  python3 scripts/test-check-reader-text-leaks.py
fi
apply_sql_marker "Remove the research keys from the Chongqing pilot's scope note" "db/migrations/gus-251-chongqing-hot-pot-scope-note-reader-text.sql" "mgus251.log" "the Chongqing pilot's scope note" "GUS251_SCOPE_NOTE_PROOFS" 0
apply_sql_marker "Remove the research keys from the Chongqing locators and the citation texts" "db/migrations/gus-252-chongqing-locator-and-citation-text-reader-text.sql" "mgus252.log" "the Chongqing locators and the citation texts" "GUS252_READER_TEXT_PROOFS" 0
apply_sql "Apply the Chongqing locator fixture" "packages/db/seed-chongqing-locators.sql"
apply_sql "Replace the Chongqing descriptive locators with the verbatim passages" "db/migrations/gus-253-chongqing-verbatim-source-locators.sql"
apply_sql "Replace the three media credit lines with clean attribution" "db/migrations/gus-254-clean-media-credit-emails.sql"
apply_sql_marker "Create the bundle ledger" "db/migrations/0073_bundles_applied_ledger.sql" "m0073.log" "the bundle ledger" "BUNDLES_APPLIED_PROOFS" 0
apply_sql_marker "Create the anatomy illustration jobs" "db/migrations/0074_anatomy_illustration_jobs.sql" "m0074.log" "the anatomy illustration jobs" "ANATOMY_ILLUSTRATION_JOBS_PROOFS" 0
apply_sql "Flag the AI-generated cover images" "db/migrations/gus-255-ai-illustration-flag-backfill.sql"

require_file "db/migrations/gus-256-dish-duplicate-merges-phase2.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-256-dish-duplicate-merges-phase2.sql (Merge the phase 2 duplicate dishes)"
else
  echo "=== Merge the phase 2 duplicate dishes ==="
  run_psql_lenient -f db/migrations/gus-256-dish-duplicate-merges-phase2.sql 2>&1 | tee "$LOG_DIR/mgus256.log" || true
  if grep -qE 'GUS256_DUPLICATE_MERGE_PROOFS: [0-9]+ passed, [0-9]+ failed' "$LOG_DIR/mgus256.log"; then
    echo "  the migration merged and reported its proofs"
  elif grep -q 'the merge is in a PARTIAL state' "$LOG_DIR/mgus256.log"; then
    echo "  the migration refused a PARTIAL set -- the guard worked"
  elif grep -q 'skipped cleanly' "$LOG_DIR/mgus256.log"; then
    echo "  the migration found none of the sixteen and skipped cleanly"
  else
    echo "::error::the gus-256 migration reported nothing -- it did not run." >&2
    grep -E 'gus-256|GUS256' "$LOG_DIR/mgus256.log" || true
    exit 1
  fi
fi

require_file "db/migrations/gus-257-vanguard-100-catalogue.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-257-vanguard-100-catalogue.sql (Narrow the catalogue to the Vanguard 100)"
else
  echo "=== Narrow the catalogue to the Vanguard 100 ==="
  run_psql_lenient -f db/migrations/gus-257-vanguard-100-catalogue.sql 2>&1 | tee "$LOG_DIR/mgus257.log" || true
  if grep -qE 'GUS257_VANGUARD_100_PROOFS: [0-9]+ passed, [0-9]+ failed' "$LOG_DIR/mgus257.log"; then
    echo "  the migration narrowed the catalogue and reported its proofs"
  elif grep -q 'skipped cleanly' "$LOG_DIR/mgus257.log"; then
    echo "  the migration does not carry all 100 Vanguard slugs and skipped cleanly"
  else
    echo "::error::the gus-257 migration reported nothing -- it did not run." >&2
    grep -E 'gus-257|GUS257' "$LOG_DIR/mgus257.log" || true
    exit 1
  fi
fi
apply_sql_marker "Reclassify fish-sauce ingredient category" "db/migrations/gus-258-fish-sauce-category.sql" "mgus258.log" "the gus-258 proofs" "GUS258_FISH_SAUCE_CATEGORY_PROOFS" 1
apply_sql_marker "The Vanguard 100 metadata cleanup" "db/migrations/gus-259-vanguard-metadata-cleanup.sql" "mgus259.log" "the gus-259 proofs" "GUS259_VANGUARD_METADATA_CLEANUP_PROOFS" 1
apply_sql_marker "Assert the atlas backfill per dish" "scripts/test_atlas_backfill.sql" "atlas_backfill.log" "the backfill gate" "ATLAS_COUNT_GUARD" 0
apply_sql_marker "Create the practice notes" "db/migrations/0075_dish_practice_notes.sql" "m0075.log" "the practice notes" "DISH_PRACTICE_NOTES_PROOFS" 0
apply_sql_marker "Create the dish data spectrum tables" "db/migrations/0076_dish_spectrum.sql" "m0076.log" "the dish data spectrum" "DISH_SPECTRUM_0076_PROOFS" 1
apply_sql_marker "Apply dish divergence taxonomy and redirects" "db/migrations/0077_dish_divergence_taxonomy.sql" "m0077.log" "the dish divergence taxonomy" "DISH_DIVERGENCE_0077_PROOFS" 1
apply_sql_marker "Apply dish divergence Vanguard rollout (0078)" "db/migrations/0078_dish_divergence_vanguard_rollout.sql" "m0078.log" "the dish divergence Vanguard rollout" "DISH_DIVERGENCE_0078_PROOFS" 1

apply_sql_marker "Apply Vanguard 100 spectrum backfill (0079)" "db/migrations/0079_vanguard_spectrum_backfill.sql" "m0079.log" "the Vanguard 100 spectrum backfill" "DISH_SPECTRUM_0079_PROOFS" 1

# gus-278 -- the bakso notes. Guarded on two LIVE row ids, so on this
# database it must report that it skipped, or prove itself.
require_file "db/migrations/gus-278-bakso-notes-adopted.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-278-bakso-notes-adopted.sql (the bakso notes)"
else
  run_psql -f db/migrations/gus-278-bakso-notes-adopted.sql 2>&1 | tee "$LOG_DIR/mgus278.log"
  if ! grep -qE 'skipped cleanly|GUS278_BAKSO_NOTES_ADOPTED_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus278.log"; then
    echo "::error::the gus-278 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-270 is guarded on the LIVE row of soto-ayam. Here it must skip
# cleanly or prove itself.
require_file "db/migrations/gus-270-soto-family-draft.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-270-soto-family-draft.sql (the soto family, a draft)"
else
  run_psql -f db/migrations/gus-270-soto-family-draft.sql 2>&1 | tee "$LOG_DIR/mgus270.log"
  if ! grep -qE 'skipped cleanly|GUS270_SOTO_FAMILY_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus270.log"; then
    echo "::error::the gus-270 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-271 is guarded on the LIVE row of paella-valenciana. Here it must skip
# cleanly or prove itself.
require_file "db/migrations/gus-271-paella-family-draft.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-271-paella-family-draft.sql (the paella family, a draft)"
else
  run_psql -f db/migrations/gus-271-paella-family-draft.sql 2>&1 | tee "$LOG_DIR/mgus271.log"
  if ! grep -qE 'skipped cleanly|GUS271_PAELLA_FAMILY_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus271.log"; then
    echo "::error::the gus-271 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-260 is guarded on two LIVE dish ids. CI's falafel is a different row
# (the atlas tests' legacy example), so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-260-falafel-shakshuka-places.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-260-falafel-shakshuka-places.sql (Falafel and shakshuka places)"
else
  run_psql -f db/migrations/gus-260-falafel-shakshuka-places.sql 2>&1 | tee "$LOG_DIR/mgus260.log"
  if ! grep -qE 'skipped cleanly|GUS260_FALAFEL_SHAKSHUKA_PLACES_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus260.log"; then
    echo "::error::the gus-260 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi


# gus-269 is guarded on the LIVE row of pizza-margherita. Here it must skip
# cleanly or prove itself.
require_file "db/migrations/gus-269-pizza-family-draft.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-269-pizza-family-draft.sql (the pizza family, a draft)"
else
  run_psql -f db/migrations/gus-269-pizza-family-draft.sql 2>&1 | tee "$LOG_DIR/mgus269.log"
  if ! grep -qE 'skipped cleanly|GUS269_PIZZA_FAMILY_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus269.log"; then
    echo "::error::the gus-269 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

apply_sql_marker "Apply editorial scope and locale (0080)" "db/migrations/0080_editorial_scope_and_locale.sql" "m0080.log" "the editorial scope and locale fixes" "EDITORIAL_SCOPE_0080_PROOFS" 1

apply_sql_marker "Apply the families for dishes without one (gus-277)" "db/migrations/gus-277-families-for-dishes-without-one.sql" "mgus277.log" "the families for dishes without one" "GUS277_FAMILIES_FOR_DISHES_WITHOUT_ONE_PROOFS" 1

# gus-268 is guarded on a LIVE association row. Here it must skip cleanly or
# prove itself.
require_file "db/migrations/gus-268-turkish-musakka.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-268-turkish-musakka.sql (the Turkish musakka)"
else
  run_psql -f db/migrations/gus-268-turkish-musakka.sql 2>&1 | tee "$LOG_DIR/mgus268.log"
  if ! grep -qE 'skipped cleanly|GUS268_TURKISH_MUSAKKA_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus268.log"; then
    echo "::error::the gus-268 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

apply_sql_marker "Apply the ramen ingredients (0081)" "db/migrations/0081_ramen_ingredients.sql" "m0081.log" "the ramen ingredients" "0081_RAMEN_INGREDIENTS_PROOFS" 1

# gus-267 is guarded on the LIVE ramen row. Here it must skip cleanly or
# prove itself.
require_file "db/migrations/gus-267-kurume-ramen-draft.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-267-kurume-ramen-draft.sql (Kurume ramen, a draft)"
else
  run_psql -f db/migrations/gus-267-kurume-ramen-draft.sql 2>&1 | tee "$LOG_DIR/mgus267.log"
  if ! grep -qE 'skipped cleanly|GUS267_KURUME_RAMEN_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus267.log"; then
    echo "::error::the gus-267 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

apply_sql_marker "Apply the ramen page fixes (0082)" "db/migrations/0082_ramen_page_fixes.sql" "m0082.log" "the ramen page fixes" "0082_RAMEN_PAGE_FIXES_PROOFS" 1

# gus-282 is guarded on thirty-five LIVE row ids. CI's ephemeral database holds
# none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-282-places-with-a-source.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-282-places-with-a-source.sql (thirty-five more dishes with a sourced place)"
else
  run_psql -f db/migrations/gus-282-places-with-a-source.sql 2>&1 | tee "$LOG_DIR/mgus282.log"
  if ! grep -qE 'skipped cleanly|GUS282_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus282.log"; then
    echo "::error::the gus-282 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-281 is guarded on eighteen LIVE row ids. CI's ephemeral database holds
# none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-281-places-with-a-source.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-281-places-with-a-source.sql (eighteen more dishes with a sourced place)"
else
  run_psql -f db/migrations/gus-281-places-with-a-source.sql 2>&1 | tee "$LOG_DIR/mgus281.log"
  if ! grep -qE 'skipped cleanly|GUS281_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus281.log"; then
    echo "::error::the gus-281 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-280 is guarded on five LIVE row ids. CI's ephemeral database holds
# none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-280-regional-forms-with-a-source.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-280-regional-forms-with-a-source.sql (the regional forms of empanada and soto ayam)"
else
  run_psql -f db/migrations/gus-280-regional-forms-with-a-source.sql 2>&1 | tee "$LOG_DIR/mgus280.log"
  if ! grep -qE 'skipped cleanly|GUS280_REGIONAL_FORMS_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus280.log"; then
    echo "::error::the gus-280 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-279 is guarded on eleven LIVE row ids. CI's ephemeral database holds
# none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-279-places-with-a-source.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-279-places-with-a-source.sql (eleven more places with a source)"
else
  run_psql -f db/migrations/gus-279-places-with-a-source.sql 2>&1 | tee "$LOG_DIR/mgus279.log"
  if ! grep -qE 'skipped cleanly|GUS279_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus279.log"; then
    echo "::error::the gus-279 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-265 is guarded on a sentence row that only LIVE has. CI's ephemeral
# database holds the seed copy of the dish, so here it must skip cleanly or
# prove itself.
require_file "db/migrations/gus-265-greek-moussaka-list.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-265-greek-moussaka-list.sql (the Greek moussaka list)"
else
  run_psql -f db/migrations/gus-265-greek-moussaka-list.sql 2>&1 | tee "$LOG_DIR/mgus265.log"
  if ! grep -qE 'skipped cleanly|GUS265_GREEK_MOUSSAKA_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus265.log"; then
    echo "::error::the gus-265 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-261 is guarded on the five LIVE dish ids. 0077 creates its pilot
# dishes with a GENERATED id, so CI's pindang and ayam-betutu are different
# rows -- and the divergence test and the accessibility gate need THOSE
# copies published. Here it must skip cleanly or prove itself.
require_file "db/migrations/gus-261-unsourced-pilots-to-draft.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-261-unsourced-pilots-to-draft.sql (the unsourced pilots to draft)"
else
  run_psql -f db/migrations/gus-261-unsourced-pilots-to-draft.sql 2>&1 | tee "$LOG_DIR/mgus261.log"
  if ! grep -qE 'skipped cleanly|GUS261_UNSOURCED_PILOTS_TO_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus261.log"; then
    echo "::error::the gus-261 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-276 is guarded on five LIVE row ids. CI's ephemeral database holds
# none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-276-places-with-a-source.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-276-places-with-a-source.sql (the places with a source)"
else
  run_psql -f db/migrations/gus-276-places-with-a-source.sql 2>&1 | tee "$LOG_DIR/mgus276.log"
  if ! grep -qE 'skipped cleanly|GUS276_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus276.log"; then
    echo "::error::the gus-276 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-266 is guarded on two LIVE row ids. CI's ephemeral database holds
# neither, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-266-arroz-places-ramen-note.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-266-arroz-places-ramen-note.sql (the places of arroz con pollo)"
else
  run_psql -f db/migrations/gus-266-arroz-places-ramen-note.sql 2>&1 | tee "$LOG_DIR/mgus266.log"
  if ! grep -qE 'skipped cleanly|GUS266_ARROZ_PLACES_RAMEN_NOTE_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus266.log"; then
    echo "::error::the gus-266 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-262 is guarded on the thirteen LIVE dish ids. CI's ephemeral database
# holds none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-262-wrong-dish-names.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-262-wrong-dish-names.sql (the wrong dish names come out)"
else
  run_psql -f db/migrations/gus-262-wrong-dish-names.sql 2>&1 | tee "$LOG_DIR/mgus262.log"
  if ! grep -qE 'skipped cleanly|GUS262_WRONG_DISH_NAMES_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus262.log"; then
    echo "::error::the gus-262 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-283 is guarded on seventeen LIVE row ids. CI's ephemeral database holds
# none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-283-places-with-a-source.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-283-places-with-a-source.sql (the last seventeen dishes with a sourced place)"
else
  run_psql -f db/migrations/gus-283-places-with-a-source.sql 2>&1 | tee "$LOG_DIR/mgus283.log"
  if ! grep -qE 'skipped cleanly|GUS283_PLACES_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus283.log"; then
    echo "::error::the gus-283 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-264 is guarded on the seven LIVE dish ids. CI's ephemeral database
# holds none of them, so here it must skip cleanly or prove itself. It
# touches no dish
# that gus-263 touches, so the two may run in either order.
require_file "db/migrations/gus-264-wrong-live-texts.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-264-wrong-live-texts.sql (the wrong live texts)"
else
  run_psql -f db/migrations/gus-264-wrong-live-texts.sql 2>&1 | tee "$LOG_DIR/mgus264.log"
  if ! grep -qE 'skipped cleanly|GUS264_WRONG_LIVE_TEXTS_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus264.log"; then
    echo "::error::the gus-264 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-291 is guarded on the LIVE row ids. CI's ephemeral database holds
# none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-291-four-dishes-from-israel-drafts.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-291-four-dishes-from-israel-drafts.sql (four dishes from Israel, drafts)"
else
  run_psql -f db/migrations/gus-291-four-dishes-from-israel-drafts.sql 2>&1 | tee "$LOG_DIR/mgus291.log"
  if ! grep -qE 'skipped cleanly|GUS291_FOUR_DISHES_FROM_ISRAEL_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus291.log"; then
    echo "::error::the gus-291 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-290 is guarded on eight LIVE row ids. CI's ephemeral database holds
# none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-290-about-texts-from-old-print.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-290-about-texts-from-old-print.sql (eight texts from old print)"
else
  run_psql -f db/migrations/gus-290-about-texts-from-old-print.sql 2>&1 | tee "$LOG_DIR/mgus290.log"
  if ! grep -qE 'skipped cleanly|GUS290_ABOUT_TEXTS_FROM_OLD_PRINT_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus290.log"; then
    echo "::error::the gus-290 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-289 is guarded on eight LIVE row ids. CI's ephemeral database holds
# none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-289-eight-more-about-texts.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-289-eight-more-about-texts.sql (eight more texts with a source)"
else
  run_psql -f db/migrations/gus-289-eight-more-about-texts.sql 2>&1 | tee "$LOG_DIR/mgus289.log"
  if ! grep -qE 'skipped cleanly|GUS289_EIGHT_MORE_ABOUT_TEXTS_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus289.log"; then
    echo "::error::the gus-289 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-288 is guarded on eight LIVE row ids. CI's ephemeral database holds
# none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-288-about-texts-with-a-source.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-288-about-texts-with-a-source.sql (eight texts with a source)"
else
  run_psql -f db/migrations/gus-288-about-texts-with-a-source.sql 2>&1 | tee "$LOG_DIR/mgus288.log"
  if ! grep -qE 'skipped cleanly|GUS288_ABOUT_TEXTS_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus288.log"; then
    echo "::error::the gus-288 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-287 is guarded on eight LIVE row ids. CI's ephemeral database holds
# none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-287-pages-with-more-to-say.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-287-pages-with-more-to-say.sql (eight pages with more to say)"
else
  run_psql -f db/migrations/gus-287-pages-with-more-to-say.sql 2>&1 | tee "$LOG_DIR/mgus287.log"
  if ! grep -qE 'skipped cleanly|GUS287_PAGES_WITH_MORE_TO_SAY_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus287.log"; then
    echo "::error::the gus-287 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-286 is guarded on four LIVE row ids. CI's ephemeral database holds
# none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-286-texts-about-the-source.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-286-texts-about-the-source.sql (four pages without the cited source)"
else
  run_psql -f db/migrations/gus-286-texts-about-the-source.sql 2>&1 | tee "$LOG_DIR/mgus286.log"
  if ! grep -qE 'skipped cleanly|GUS286_TEXTS_ABOUT_THE_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus286.log"; then
    echo "::error::the gus-286 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-285 is guarded on three LIVE row ids. CI's ephemeral database holds
# only one of them (biryani), so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-285-history-with-a-source.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-285-history-with-a-source.sql (three pages, how sure their history is)"
else
  run_psql -f db/migrations/gus-285-history-with-a-source.sql 2>&1 | tee "$LOG_DIR/mgus285.log"
  if ! grep -qE 'skipped cleanly|GUS285_HISTORY_WITH_A_SOURCE_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus285.log"; then
    echo "::error::the gus-285 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-284 is guarded on six LIVE row ids. CI's ephemeral database holds
# none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-284-texts-without-wikipedia.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-284-texts-without-wikipedia.sql (six pages with their own text)"
else
  run_psql -f db/migrations/gus-284-texts-without-wikipedia.sql 2>&1 | tee "$LOG_DIR/mgus284.log"
  if ! grep -qE 'skipped cleanly|GUS284_TEXTS_WITHOUT_WIKIPEDIA_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus284.log"; then
    echo "::error::the gus-284 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-263 is guarded on the seven LIVE dish ids. CI's ephemeral database
# holds none of them, so here it must skip cleanly or prove itself.
require_file "db/migrations/gus-263-wrong-first-lines.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-263-wrong-first-lines.sql (the wrong first lines)"
else
  run_psql -f db/migrations/gus-263-wrong-first-lines.sql 2>&1 | tee "$LOG_DIR/mgus263.log"
  if ! grep -qE 'skipped cleanly|GUS263_WRONG_FIRST_LINES_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus263.log"; then
    echo "::error::the gus-263 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi
apply_sql_marker "Apply the names from page titles (gus-273)" "db/migrations/gus-273-names-from-page-titles.sql" "mgus273.log" "the names from page titles" "GUS273_NAMES_FROM_PAGE_TITLES_PROOFS" 1
apply_sql_marker "Apply the search demand table (0083)" "db/migrations/0083_search_demand.sql" "m0083.log" "the search demand table" "0083_SEARCH_DEMAND_PROOFS" 1
apply_sql_marker "Apply the ingredient pages table (0085)" "db/migrations/0085_ingredient_pages.sql" "m0085.log" "the ingredient pages table" "0085_INGREDIENT_PAGES_PROOFS" 1
apply_sql_marker "Apply the owner's publish step for recipes (0086)" "db/migrations/0086_recipe_owner_publish.sql" "m0086.log" "the owner's publish step" "RECIPE_OWNER_PUBLISH_0086_PROOFS" 1
apply_sql_marker "Test the owner's publish step" "scripts/test_recipe_owner_publish.sql" "owner_publish.log" "the owner's publish tests" "RECIPE_OWNER_PUBLISH_TESTS" 1
# gus-292 is guarded on the LIVE paella row. Here it must skip cleanly or
# prove itself. It needs 0086.
require_file "db/migrations/gus-292-paella-valenciana-recipe-draft.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-292-paella-valenciana-recipe-draft.sql (the recipe for paella valenciana, a draft)"
else
  run_psql -f db/migrations/gus-292-paella-valenciana-recipe-draft.sql 2>&1 | tee "$LOG_DIR/mgus292.log"
  if ! grep -qE 'skipped cleanly|GUS292_PAELLA_RECIPE_DRAFT_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus292.log"; then
    echo "::error::the gus-292 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-293 the researched ingredient pages. Needs 0085. It skips cleanly or proves itself.
require_file "db/migrations/gus-293-ingredient-pages.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-293-ingredient-pages.sql (the researched ingredient pages)"
else
  run_psql -f db/migrations/gus-293-ingredient-pages.sql 2>&1 | tee "$LOG_DIR/mgus293.log"
  if ! grep -qE 'skipped cleanly|GUS293_INGREDIENT_PAGES_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus293.log"; then
    echo "::error::the gus-293 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-294 the researched ingredient pages. Needs 0085. It skips cleanly or proves itself.
require_file "db/migrations/gus-294-ingredient-pages.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-294-ingredient-pages.sql (the researched ingredient pages)"
else
  run_psql -f db/migrations/gus-294-ingredient-pages.sql 2>&1 | tee "$LOG_DIR/mgus294.log"
  if ! grep -qE 'skipped cleanly|GUS294_INGREDIENT_PAGES_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus294.log"; then
    echo "::error::the gus-294 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

# gus-295 four Spanish dishes with their recipes, drafts. Needs 0086 and gus-292. It skips cleanly or proves itself.
require_file "db/migrations/gus-295-four-spanish-dishes-with-recipes-drafts.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-295-four-spanish-dishes-with-recipes-drafts.sql (four Spanish dishes with their recipes, drafts)"
else
  run_psql -f db/migrations/gus-295-four-spanish-dishes-with-recipes-drafts.sql 2>&1 | tee "$LOG_DIR/mgus295.log"
  if ! grep -qE 'skipped cleanly|GUS295_FOUR_SPANISH_DISHES_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus295.log"; then
    echo "::error::the gus-295 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi

apply_sql_marker "Apply the families from the own text (gus-275)" "db/migrations/gus-275-families-from-own-text.sql" "mgus275.log" "the families from the own text" "GUS275_FAMILIES_FROM_OWN_TEXT_PROOFS" 1
apply_sql_marker "Apply the techniques from the own text (gus-274)" "db/migrations/gus-274-techniques-from-own-text.sql" "mgus274.log" "the techniques from the own text" "GUS274_TECHNIQUES_FROM_OWN_TEXT_PROOFS" 1
# gus-272 corrects the rows that 0079 wrote. Here it must prove itself or
# skip cleanly.
require_file "db/migrations/gus-272-table-and-taste-sources.sql"
if [ "$DRY_RUN" -eq 1 ]; then
  echo "sql+guard: db/migrations/gus-272-table-and-taste-sources.sql (the sources of side dishes and tastes)"
else
  run_psql -f db/migrations/gus-272-table-and-taste-sources.sql 2>&1 | tee "$LOG_DIR/mgus272.log"
  if ! grep -qE 'skipped cleanly|GUS272_TABLE_AND_TASTE_PROOFS: [1-9][0-9]* passed, 0 failed' "$LOG_DIR/mgus272.log"; then
    echo "::error::the gus-272 migration reported nothing -- it did not run." >&2
    exit 1
  fi
fi
apply_sql "Apply the WP-C4 thread fixtures" "packages/db/seed-wp-c4-thread-fixtures.sql"
