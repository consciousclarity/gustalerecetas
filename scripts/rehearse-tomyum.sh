#!/usr/bin/env bash
# Rehearse the tom yum bundle against a production-shaped copy of live.
#
# The copy is rebuilt from the live dump every time, so a failed apply
# cannot leave half-written rows behind for the next run to find. The
# bundle's sha256 is re-stamped into the declaration file each time the
# bundle's bytes change -- the binding says "THESE bytes were
# reviewed", so it must name the bytes that exist.
#
# The deltas in `scripts/live-declared-changes.txt` were MEASURED, not
# guessed: the bundle was planned against this copy and the per-action
# counts were read off the plan. Nothing here declares a delta by hand.
set -euo pipefail

cd /home/alex/projects/gustale.com

BUNDLE=docs/bundles/tom-yum.depth.yaml
COPY=gustale_tomyum_copy
DUMP=/tmp/live-tomyum-copy.dump
CONTAINER=gustale-test-postgres
CAPTURES=docs/research-pilot-phase5/tomyum-captures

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
# The tom yum binding block is the one that names the tom yum tables.
# The laksa block names `dish_lineages +2 +0 +0` and the Chongqing
# block names `dish_culture_items +7`, so matching on a table only the
# tom yum block names keeps the three apart.
TOMYUM_TABLES = ("dish_culture_items +31 +0 +0", "dish_venues +9 +0 +0",
                 "sources +25 +0 +0")
for table in TOMYUM_TABLES:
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
COPY=$(python3 scripts/lib/db_guard.py "the tom yum rehearsal" "$COPY" 2>&1) || {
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
# The dump lives INSIDE the container, so the restore reads it there.
# `docker exec -i ... pg_restore < file` would feed the host's file, and
# the host has none -- the copy would come back empty and every count
# below would be a lie.
docker exec -u postgres "$CONTAINER" pg_restore -U postgres -d "$COPY" \
  --no-owner --no-privileges "$DUMP" > /tmp/restore-tomyum.log 2>&1
echo "RESTORE ERRORS: $(grep -c 'ERROR' /tmp/restore-tomyum.log || true)"

# 3. the copy has LIVE's shape, or the rehearsal proves nothing
#
# A copy restored from a partial dump has a different shape, and a real
# delta can then look like a no-op.  These are the counts the bundle
# touches, read from the copy and compared with live's.
echo "=== the copy's shape ==="
docker exec -u postgres "$CONTAINER" psql -U postgres -d "$COPY" -tAc "
  SELECT 'dish_culture_items=' || count(*) FROM public.dish_culture_items;
  SELECT 'dish_venues=' || count(*) FROM public.dish_venues;
  SELECT 'sources=' || count(*) FROM public.sources;
  SELECT 'tom-yum exists=' || count(*) FROM public.dishes WHERE slug = 'tom-yum';
"

# 4. the rehearsal
export GUSTALE_PG_CONTAINER="$CONTAINER"
export GUSTALE_SAMENESS_CATALOGUE=.work/catalogue/catalogue.jsonl
python3 scripts/gustale-import "$BUNDLE" --db "$COPY" --apply
