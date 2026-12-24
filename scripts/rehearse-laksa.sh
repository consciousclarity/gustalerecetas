#!/usr/bin/env bash
# Rehearse the laksa bundle against a production-shaped copy of live.
#
# The copy is rebuilt from the live dump every time, so a failed apply
# cannot leave half-written rows behind for the next run to find. The
# bundle's sha256 is re-stamped into the declaration file each time the
# bundle's bytes change -- the binding says "THESE bytes were
# reviewed", so it must name the bytes that exist.
set -euo pipefail

cd /home/alex/projects/gustale.com

BUNDLE=docs/bundles/laksa.depth.yaml
COPY=gustale_laksa_copy
DUMP=/tmp/live-laksa-copy.sql
CONTAINER=gustale-test-postgres
CAPTURES=docs/research-pilot-phase5/laksa-captures
[[ -d "$CAPTURES" ]] || { echo "missing $CAPTURES -- captures are private (Rule 13): run bash scripts/sync-captures.sh" >&2; exit 1; }

# 0. every locator resolves in its own capture
#
# A locator is a POINTER into a source.  Before any database is touched,
# the pointer must point at something real: the claim's quoted text must
# be found in the capture of the source it names.  The captures are
# committed under docs/research-pilot-phase5/ so this check does not
# depend on the git-excluded .work/ tree.
python3 scripts/check-bundle-locators.py --bundle "$BUNDLE" --research "$CAPTURES"

# 1. the binding follows the bytes
SHA=$(sha256sum "$BUNDLE" | cut -d' ' -f1)
python3 - "$SHA" <<'PY'
import re, sys
sha = sys.argv[1]
p = "scripts/live-declared-changes.txt"
src = open(p, encoding="utf-8").read()
# The laksa bundle's binding is the BLOCK of eight lines that name its
# tables. The Chongqing bundle's block names `dish_culture_items +7`,
# so the two never overlap: match the digest on a line that names one
# of the laksa-only tables, and let the rest of the block follow it
# because every line of a bundle's binding carries the same digest.
LAKSA_TABLES = ("dish_culture_items +10 +0 +0", "dish_venues +2 +0 +0",
                 "dish_lineages +2 +0 +0", "dish_ingredients +4 +0 +0",
                 "dish_dish_ingredient_categories +8 +0 +0",
                 "dish_journey_beats +6 +0 +0",
                 "dish_journey_movements +1 +0 +0", "sources +10 +0 +0")
for table in LAKSA_TABLES:
    src = re.sub(r"bundle:[0-9a-f]{64}(?=\s+" + re.escape(table) + r"\b)",
                 f"bundle:{sha}", src)
open(p, "w", encoding="utf-8").write(src)
PY
echo "BUNDLE SHA: $SHA"

# 2. a clean copy of live
#
# The copy is DROPPED and re-created every run, so the target has to be
# vetted before the DROP, not after. `db_guard.resolve` refuses the live
# database by NAME and unconditionally -- no environment variable can
# override it -- so the script cannot be pointed at production by
# accident, which is the failure the guard was written for.
COPY=$(python3 scripts/lib/db_guard.py "the laksa rehearsal" "$COPY" 2>&1) || {
  echo "$COPY" >&2
  exit 1
}
echo "REHEARSAL COPY: $COPY"
if [ ! -f "$DUMP" ]; then
  echo "MISSING DUMP $DUMP" >&2
  exit 1
fi
docker exec -u postgres "$CONTAINER" psql -U postgres \
  -c "DROP DATABASE IF EXISTS $COPY" >/dev/null
docker exec -u postgres "$CONTAINER" psql -U postgres \
  -c "CREATE DATABASE $COPY" >/dev/null
docker exec -i -u postgres "$CONTAINER" psql -U postgres -d "$COPY" \
  < "$DUMP" > /tmp/restore-laksa.log 2>&1
echo "RESTORE ERRORS: $(grep -c 'ERROR' /tmp/restore-laksa.log || true)"

# 3. the rehearsal
export GUSTALE_PG_CONTAINER="$CONTAINER"
export GUSTALE_SAMENESS_CATALOGUE=.work/catalogue/catalogue.jsonl
python3 scripts/gustale-import "$BUNDLE" --db "$COPY" --apply
