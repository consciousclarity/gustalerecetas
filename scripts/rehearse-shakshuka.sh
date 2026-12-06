#!/usr/bin/env bash
# Rehearse the SHAKSHUKA bundle against the LOCAL scratch database.
#
# This is the §9.6 reuse acceptance test in its strongest available
# form: the dish reaches the database through `scripts/gustale-import`
# -- the same entry point an editor uses -- from the bundle, with NO
# script that knows the dish's name and no hand-written SQL for it.
#
# It is a REHEARSAL, not a publish. It writes to the local scratch
# database only. Nothing here can touch live: the target name is
# vetted before anything is written, and the live name is refused
# outright.
#
# What it proves:
#
#   1. the bundle parses and validates;
#   2. the importer's DRY RUN is clean -- no refusal, and it says
#      exactly what it would write;
#   3. the APPLY writes the rows, including the practice notes;
#   4. a SECOND apply is 0-delta -- which is what "idempotent" means
#      for the reuse test: the workflow can be run again without
#      changing anything;
#   5. the practice notes landed with the right shape.
#
# Usage:
#   bash scripts/rehearse-shakshuka.sh [DB]

set -euo pipefail

cd "$(dirname "$0")/.."

BUNDLE=docs/bundles/shakshuka.depth.yaml
DB="${1:-gustale_preview_phased}"
CONTAINER=gustale-test-postgres
CATALOGUE="${GUSTALE_SAMENESS_CATALOGUE:-$(pwd)/.work/catalogue/catalogue.jsonl}"

# THE GUARD. The rehearsal must never write to live.
case "$DB" in
  gustale)
    echo "REFUSED: this rehearsal will not touch the live database." >&2
    exit 1
    ;;
  gustale_preview_*|gustale_*_copy|gustale_*_local) : ;;
  *)
    echo "REFUSED: '$DB' is not a rehearsal database name." >&2
    exit 1
    ;;
esac

export DATABASE_URL="postgres://postgres@localhost:5432/${DB}"

echo "=== the shakshuka rehearsal ($DB) ==="

# ── 1. THE BUNDLE PARSES ─────────────────────────────────────────────
python3 -c "
import sys
sys.path.insert(0, 'scripts/lib')
from lib import bundle
b = bundle.parse_bundle(open('$BUNDLE', 'rb').read(), path='$BUNDLE')
print(f'  ok  the bundle parses: {len(b.culture_items)} culture item(s), {len(b.practice_notes)} practice note(s)')
assert len(b.practice_notes) >= 5, 'the bundle must declare the practice notes'
"

# ── 2. THE DRY RUN ───────────────────────────────────────────────────
echo "  -- the dry run"
DRY=$(bash scripts/gustale-import "$BUNDLE" 2>&1) || {
  echo "$DRY" | tail -30 >&2
  echo "FAILED: the dry run refused" >&2
  exit 1
}
echo "$DRY" | grep -iE 'practice|refus|error' | head -8 | sed 's/^/     /'
echo "$DRY" | grep -qiE 'refus|error' && {
  echo "$DRY" | tail -30 >&2
  echo "FAILED: the dry run reported a refusal" >&2
  exit 1
}
echo "  ok  the dry run is clean"

# ── 3. THE APPLY ─────────────────────────────────────────────────────
echo "  -- the apply"
if [ -f "$CATALOGUE" ]; then
  export GUSTALE_SAMENESS_CATALOGUE="$CATALOGUE"
else
  unset GUSTALE_SAMENESS_CATALOGUE || true
fi
APPLY=$(bash scripts/gustale-import "$BUNDLE" --apply 2>&1) || {
  echo "$APPLY" | tail -40 >&2
  echo "FAILED: the apply refused" >&2
  exit 1
}
echo "$APPLY" | tail -4 | sed 's/^/     /'

# ── 4. THE SECOND APPLY IS 0-DELTA ───────────────────────────────────
echo "  -- the second apply"
SECOND=$(bash scripts/gustale-import "$BUNDLE" --apply 2>&1) || {
  echo "$SECOND" | tail -30 >&2
  echo "FAILED: the second apply refused" >&2
  exit 1
}
if echo "$SECOND" | grep -qiE '^[0-9]+ insert|^[0-9]+ update|^[0-9]+ delete'; then
  echo "$SECOND" | tail -20 >&2
  echo "FAILED: the second apply was not 0-delta" >&2
  exit 1
fi
echo "  ok  the second apply wrote nothing -- the workflow is idempotent"

# ── 5. THE NOTES LANDED ──────────────────────────────────────────────
echo "  -- the notes landed"
docker exec -u postgres "$CONTAINER" psql -U postgres -d "$DB" -t -A -c "
  SELECT n.kind || ' / ' || coalesce(n.dimension, '-') || ' / ' || n.sequence
    FROM public.dish_practice_notes n
    JOIN public.dishes d ON d.id = n.dish_id
   WHERE d.slug = 'shakshuka'
   ORDER BY n.kind, n.dimension, n.sequence;
" | sed 's/^/     /'

COUNT=$(docker exec -u postgres "$CONTAINER" psql -U postgres -d "$DB" -t -A -c "
  SELECT count(*) FROM public.dish_practice_notes n
    JOIN public.dishes d ON d.id = n.dish_id
   WHERE d.slug = 'shakshuka';")
if [ "$COUNT" -lt 5 ]; then
  echo "FAILED: only $COUNT practice notes landed." >&2
  exit 1
fi
echo "  ok  $COUNT practice notes landed, through the documented workflow"

echo "=== the rehearsal is clean ==="
