#!/usr/bin/env bash
# THE PHASE C PREVIEW FIXTURE.
#
# WHAT IT DOES
# ------------
# Seeds ONE dish -- `laksa` -- into the LOCAL scratch database, with
# the REAL MiniMax illustration that was generated for this Phase C
# proof, and a set of annotations placed on it by the click-to-annotate
# editor.
#
# It writes to `gustale_preview_phasec` and reads the image from
# `apps/web/public/preview/`. NOTHING HERE TOUCHES LIVE. The image is
# NOT approved for readers in the live database; it is a fixture.
#
# WHY IT IS A SCRIPT AND NOT A TEST
# ---------------------------------
# Because it seeds DATA, not assertions. The tests prove the
# behaviour; this proves the THING LOOKS RIGHT, which is a different
# question and needs a browser.
#
# Usage:
#   bash scripts/hermes/phase-c-preview-fixture.sh [DB] [IMAGE] [MODE]
#
#   MODE is 'confirmed' (the default) or 'invalidated'.
#
# Exit codes:
#   0  the fixture is ready
#   1  it is not, and the reason is printed

set -euo pipefail

cd "$(dirname "$0")/../.."
REPO="$(pwd)"

DB="${1:-gustale_preview_phasec}"
IMAGE="${2:-apps/web/public/preview/laksa-illustration.jpg}"

# THE GUARD. `DROP DATABASE` is CLUSTER-SCOPED, so the target is vetted
# by NAME before anything is dropped -- exactly as
# scripts/rebuild-chongqing-preview.sh does.
PYTHON_BIN="${PYTHON_BIN:-python3}"
command -v "$PYTHON_BIN" >/dev/null 2>&1 || {
  echo "::error::no python3 on PATH; cannot vet the fixture's target database."
  exit 1
}

GUSTALE_PREVIEW_DB="$("$PYTHON_BIN" scripts/lib/db_guard.py phase-c-preview-fixture.sh "$DB")" || {
  echo "::error::the fixture's target database was refused by the guard."
  exit 1
}

if [ ! -f "$IMAGE" ]; then
  echo "::error::the illustration is not at $IMAGE"
  echo "::error::generate it first: the proof writes laksa-proof.jpg"
  exit 1
fi

echo "==> the target database is $GUSTALE_PREVIEW_DB"

# ── the database ──────────────────────────────────────────────────────
psql_admin() {
  docker exec -u postgres -i gustale-test-postgres psql -U postgres -d "$1" -v ON_ERROR_STOP=1 -v "asset_version=$2" -v "brief_hash_1=$3" -v "brief_hash_2=$4" -v "annotation_version=$5" -v "annotation_state=$6"
}

echo "==> dropping and recreating $GUSTALE_PREVIEW_DB"
# The API may still hold sessions open on this database, and Postgres
# refuses to drop a database that is in use. So the sessions are ended
# FIRST -- otherwise the DROP fails, the script carries on (the failure
# is in a subshell), and the fixture silently re-seeds the OLD data.
# A fixture that cannot replace its own rows tests nothing.
docker exec -u postgres -i gustale-test-postgres psql -U postgres -d postgres -v ON_ERROR_STOP=1 <<SQL
SELECT pg_terminate_backend(pid)
  FROM pg_stat_activity
 WHERE datname = '${GUSTALE_PREVIEW_DB}'
   AND pid <> pg_backend_pid();
DROP DATABASE IF EXISTS ${GUSTALE_PREVIEW_DB};
CREATE DATABASE ${GUSTALE_PREVIEW_DB};
SQL

echo "==> applying the migration chain"
GUSTALE_PREVIEW_DB="$GUSTALE_PREVIEW_DB" bash scripts/repro-ci-db.sh "$GUSTALE_PREVIEW_DB" >/tmp/phasec-fixture-repro.log 2>&1 || {
  echo "::error::the chain did not apply; see /tmp/phasec-fixture-repro.log"
  tail -20 /tmp/phasec-fixture-repro.log
  exit 1
}
grep -q 'CI_DB_REPRO_OK=1' /tmp/phasec-fixture-repro.log || {
  echo "::error::the chain did not report CI_DB_REPRO_OK=1"
  tail -20 /tmp/phasec-fixture-repro.log
  exit 1
}
echo "    the chain applied"

# ── the dish ──────────────────────────────────────────────────────────
echo "==> seeding the laksa dish and its illustration"

# The asset version is the sha256 of the MASTER bytes -- the same digest
# the job runner computes, so the fixture exercises the version-match
# path exactly as production does.
# THE MODE.
#
#   confirmed  -- the annotations were checked against the picture the
#                 editor is showing. They are APPROVED.
#   invalidated -- the picture was replaced, so the annotations were
#                 measured against the OLD picture. They are flagged
#                 and the editor shows them as needing re-confirming.
#
# BOTH are reviewable states, so the fixture can produce either.
MODE="${3:-confirmed}"
case "$MODE" in
  confirmed|invalidated) ;;
  *)
    echo "::error::the mode must be 'confirmed' or 'invalidated', not '$MODE'"
    exit 1
    ;;
esac
if [ "$MODE" = "invalidated" ]; then
  ANNOTATION_VERSION="bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  ANNOTATION_STATE="needs_review"
else
  ANNOTATION_VERSION="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  ANNOTATION_STATE="approved"
fi

ASSET_VERSION="$(sha256sum "$IMAGE" | cut -d' ' -f1)"
# The brief revision hashes are the job ledger's key, and the migration
# checks them for being real sha256 digests. So they are real digests.
BRIEF_HASH_1="$(printf 'fixture-brief-1' | sha256sum | cut -d' ' -f1)"
BRIEF_HASH_2="$(printf 'fixture-brief-2' | sha256sum | cut -d' ' -f1)"
echo "    the asset version is $ASSET_VERSION"

psql_admin "$GUSTALE_PREVIEW_DB" "$ASSET_VERSION" "$BRIEF_HASH_1" "$BRIEF_HASH_2" "$ANNOTATION_VERSION" "$ANNOTATION_STATE" <<'SQL'
INSERT INTO dishes (
  id, canonical_name, slug, short_description, long_description,
  status, view_count, edit_count, contributor_count,
  created_at, updated_at, created_by, content_type
) VALUES (
  'b7c3d9e2-4f18-4a6b-9c25-7e0a1d3f5b82',
  'laksa',
  'laksa',
  'A Southeast Asian noodle soup built on a rich, aromatic broth.',
  'Laksa is a noodle soup found across Southeast Asia. The version shown here is Singapore-style laksa: a coconut and shrimp broth, thick rice noodles, prawns, fish cake, tofu, a soft-boiled egg and bean sprouts.',
  'published', 0, 0, 0,
  now(), now(), 'phase-c-preview-fixture', 'dish'
)
ON CONFLICT (id) DO NOTHING;

-- THE ILLUSTRATION.
--
-- The media row is the AI illustration, with its provenance, its scope
-- caption and its credit. The credit is the ORDINARY `credit` column,
-- never one of the archival-rights columns: filling those would
-- classify the row as an archival scan.
INSERT INTO media (
  id, storage_key, mime_type, byte_size, width, height,
  alt_text, credit, license, variants, uploaded_at,
  asset_version, scope_caption, provenance, is_ai_illustration
) VALUES (
  'c9d4e8b1-6a02-4f37-8d51-2b7c9e0a4f63',
  'preview/laksa-illustration.jpg',
  'image/jpeg',
  446672,
  1024, 1024,
  'An overhead illustration of a bowl of Singapore-style laksa, showing shrimp broth, thick rice noodles, a halved soft-boiled egg, two grilled prawns, slices of fish cake, fried tofu, bean sprouts, mint and lime.',
  'AI-generated illustration, made with MiniMax image-01 on 2026-12-06.',
  'CC-BY-SA-4.0',
  '{"1024": "preview/laksa-illustration.jpg"}'::jsonb,
  now(),
  :'asset_version',
  'An illustration of Singapore-style laksa as it is served, showing the parts of the dish as they are described in the sources. It shows where the ingredients sit, not the history of the dish.',
  '{"provider":"minimax","model":"image-01","generatedAt":"2026-12-06T09:55:00.000Z"}'::jsonb,
  true
)
ON CONFLICT (id) DO NOTHING;

-- THE REPLACEMENT PICTURE.
--
-- It is the NEWER approved asset, so it is the one the editor shows and
-- the one the reader's annotations are checked against. Its asset
-- version is DIFFERENT from the first picture's -- which is exactly
-- what makes the first picture's annotations stale.
INSERT INTO media (
  id, storage_key, mime_type, byte_size, width, height,
  alt_text, credit, license, variants, uploaded_at,
  asset_version, scope_caption, provenance, is_ai_illustration
) VALUES (
  'f2a3b4c5-6b02-4a37-8e51-9c0d2f3b5a74',
  'preview/laksa-illustration.jpg',
  'image/jpeg',
  446672,
  1024, 1024,
  'An overhead illustration of a bowl of Singapore-style laksa.',
  'AI-generated illustration, made with MiniMax image-01 on 2026-12-06.',
  'CC-BY-SA-4.0',
  '{"1024": "preview/laksa-illustration.jpg"}'::jsonb,
  now() - interval '1 hour',
  'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
  'An illustration of Singapore-style laksa as it is served, showing the parts of the dish as they are described in the sources. It shows where the ingredients sit, not the history of the dish.',
  '{"provider":"minimax","model":"image-01","generatedAt":"2026-12-06T10:55:00.000Z"}'::jsonb,
  true
)
ON CONFLICT (id) DO UPDATE SET
  asset_version = EXCLUDED.asset_version,
  scope_caption = EXCLUDED.scope_caption;

-- THE JOB LEDGER.
--
-- The editor's panel shows the APPROVED asset, and the panel finds it
-- through the job ledger -- not through the media table. So a fixture
-- that only seeds `media` shows an EMPTY panel, which is not the state
-- the editor is meant to be reviewed in.
--
-- TWO jobs:
--
--   1. THE APPROVED ONE -- the illustration the editor is looking at.
--   2. THE REPLACEMENT -- a NEWER job that has REPLACED the approved
--      picture and therefore invalidated the annotations on it.
--
-- The second one is what puts the editor in its most important state:
-- the annotations on the picture are flagged, and the editor can see
-- that they need re-confirming before a reader sees them.
INSERT INTO anatomy_illustration_jobs (
  id, dish_id, preparation_key, brief_revision_hash, brief, status,
  provider, model, prompt, prompt_revision, aspect_ratio,
  asset_media_id, approved_media_id, error_code, error_message,
  attempt_count, created_by, created_at, updated_at
) VALUES
  (
    'e1f2a3b4-0001-4a11-9b22-c3d4e5f60718',
    'b7c3d9e2-4f18-4a6b-9c25-7e0a1d3f5b82',
    'default',
    :'brief_hash_1',
    '{"preparation":"Singapore-style laksa","servingMoment":"set down on the table","vessel":"a deep white ceramic bowl","angle":"three-quarter overhead","visibleComponents":["shrimp broth with coconut milk","thick rice noodles","a halved soft-boiled egg","two grilled prawns","slices of fish cake","a block of fried tofu","a small pile of bean sprouts","a sprig of fresh mint and a slice of lime"],"exclusions":["chopsticks","a spoon","a bowl of rice","a second bowl","people","hands","text"],"scopeCaption":"An illustration of Singapore-style laksa as it is served, showing the parts of the dish as they are described in the sources. It shows where the ingredients sit, not the history of the dish."}'::jsonb,
    'superseded',
    'minimax', 'image-01',
    'An editorial food illustration of Singapore-style laksa, a coconut milk and shrimp broth noodle soup.',
    'fixture-prompt-1', '1:1',
    'c9d4e8b1-6a02-4f37-8d51-2b7c9e0a4f63',
    'c9d4e8b1-6a02-4f37-8d51-2b7c9e0a4f63',
    NULL, NULL,
    1, 'phase-c-preview-fixture', now() - interval '2 hours', now() - interval '2 hours'
  ),
  (
    'e1f2a3b4-0002-4a11-9b22-c3d4e5f60718',
    'b7c3d9e2-4f18-4a6b-9c25-7e0a1d3f5b82',
    'default',
    :'brief_hash_2',
    '{"preparation":"Singapore-style laksa","servingMoment":"set down on the table","vessel":"a deep white ceramic bowl","angle":"three-quarter overhead","visibleComponents":["shrimp broth with coconut milk"],"exclusions":["chopsticks"],"scopeCaption":"A replacement."}'::jsonb,
    'succeeded',
    'minimax', 'image-01',
    'An editorial food illustration of Singapore-style laksa (replacement).',
    'fixture-prompt-2', '1:1',
    'f2a3b4c5-6b02-4a37-8e51-9c0d2f3b5a74',
    'f2a3b4c5-6b02-4a37-8e51-9c0d2f3b5a74',
    NULL, NULL,
    1, 'phase-c-preview-fixture', now() - interval '1 hour', now() - interval '1 hour'
  )
ON CONFLICT (id) DO UPDATE SET
  approved_media_id = EXCLUDED.approved_media_id,
  status = EXCLUDED.status,
  updated_at = now();



-- THE ANNOTATIONS.
--
-- Eight parts, placed by the click-to-annotate editor, all confirmed
-- against THIS picture's asset version -- which is what the depth route
-- checks before it serves them.
INSERT INTO dish_anatomy_parts (
  id, dish_id, media_id, number, component_ref,
  label, label_zh, what_it_does,
  x_pct, y_pct, asset_version, review_state, reviewed_by, reviewed_at, created_at
) VALUES
  ('d1e2f3a4-0001-4a11-9b22-c3d4e5f60718', 'b7c3d9e2-4f18-4a6b-9c25-7e0a1d3f5b82', 'f2a3b4c5-6b02-4a37-8e51-9c0d2f3b5a74', 1, 'shrimp-broth-with-coconut-milk', 'Shrimp broth with coconut milk', '虾米椰汤', 'The broth the whole dish is built on: shrimp stock loosened with coconut milk.', '75.00', '50.00', :'annotation_version', :'annotation_state', 'phase-c-preview-fixture', now(), now()),
  ('d1e2f3a4-0002-4a11-9b22-c3d4e5f60718', 'b7c3d9e2-4f18-4a6b-9c25-7e0a1d3f5b82', 'f2a3b4c5-6b02-4a37-8e51-9c0d2f3b5a74', 2, 'thick-rice-noodles', 'Thick rice noodles', '粗米粉', 'The rice noodles, thick enough to hold the broth and to be lifted as a bundle.', '30.00', '57.00', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'approved', 'phase-c-preview-fixture', now(), now()),
  ('d1e2f3a4-0003-4a11-9b22-c3d4e5f60718', 'b7c3d9e2-4f18-4a6b-9c25-7e0a1d3f5b82', 'f2a3b4c5-6b02-4a37-8e51-9c0d2f3b5a74', 3, 'halved-soft-boiled-egg', 'Halved soft-boiled egg', '对半熟蛋', 'A halved egg, its yolk still soft.', '49.00', '41.00', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'approved', 'phase-c-preview-fixture', now(), now()),
  ('d1e2f3a4-0004-4a11-9b22-c3d4e5f60718', 'b7c3d9e2-4f18-4a6b-9c25-7e0a1d3f5b82', 'f2a3b4c5-6b02-4a37-8e51-9c0d2f3b5a74', 4, 'grilled-prawns', 'Grilled prawns', '烤虾', 'The prawns, grilled until their shells take colour.', '55.00', '73.00', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'approved', 'phase-c-preview-fixture', now(), now()),
  ('d1e2f3a4-0005-4a11-9b22-c3d4e5f60718', 'b7c3d9e2-4f18-4a6b-9c25-7e0a1d3f5b82', 'f2a3b4c5-6b02-4a37-8e51-9c0d2f3b5a74', 5, 'fish-cake', 'Fish cake', '鱼饼', 'Slices of fish cake, a common laksa topping.', '44.00', '30.00', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'approved', 'phase-c-preview-fixture', now(), now()),
  ('d1e2f3a4-0006-4a11-9b22-c3d4e5f60718', 'b7c3d9e2-4f18-4a6b-9c25-7e0a1d3f5b82', 'f2a3b4c5-6b02-4a37-8e51-9c0d2f3b5a74', 6, 'fried-tofu', 'Fried tofu', '炸豆腐', 'A block of fried tofu, soaked through with broth.', '35.00', '39.00', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'approved', 'phase-c-preview-fixture', now(), now()),
  ('d1e2f3a4-0007-4a11-9b22-c3d4e5f60718', 'b7c3d9e2-4f18-4a6b-9c25-7e0a1d3f5b82', 'f2a3b4c5-6b02-4a37-8e51-9c0d2f3b5a74', 7, 'bean-sprouts', 'Bean sprouts', '豆芽', 'A small pile of bean sprouts, added at the last moment.', '32.00', '51.00', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'approved', 'phase-c-preview-fixture', now(), now()),
  ('d1e2f3a4-0008-4a11-9b22-c3d4e5f60718', 'b7c3d9e2-4f18-4a6b-9c25-7e0a1d3f5b82', 'f2a3b4c5-6b02-4a37-8e51-9c0d2f3b5a74', 8, 'mint-and-lime', 'Mint and lime', '薄荷与酸橙', 'Fresh mint and a slice of lime, squeezed over at the table.', '76.00', '59.00', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', 'approved', 'phase-c-preview-fixture', now(), now())
ON CONFLICT (id) DO UPDATE SET
  x_pct = EXCLUDED.x_pct,
  y_pct = EXCLUDED.y_pct,
  label = EXCLUDED.label,
  label_zh = EXCLUDED.label_zh,
  what_it_does = EXCLUDED.what_it_does,
  asset_version = EXCLUDED.asset_version,
  review_state = EXCLUDED.review_state,
  reviewed_at = now();

SQL

echo "==> the fixture is ready"
echo "    database: $GUSTALE_PREVIEW_DB"
echo "    image:    $IMAGE"
echo "    asset version: $ASSET_VERSION"
