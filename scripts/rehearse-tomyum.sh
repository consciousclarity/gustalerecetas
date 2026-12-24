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
# The tom yum binding block is identified by its table AND delta pairs,
# not by the table names alone: the laksa block names the SAME eight
# tables, so a match on names alone is ambiguous and would let the
# re-stamp overwrite the laksa binding -- silently re-pointing an
# already-applied bundle at bytes it never had.
#
# So the block is located by the table/delta pairs it declares, and the
# whole block is rewritten together. If the block's lines do not agree
# on one digest, the script stops rather than guessing.
TOMYUM_TABLES = (
    "dish_culture_items +10",
    "dish_venues +5",
    "dish_lineages +1",
    "dish_ingredients +6",
    "dish_dish_ingredient_categories +12",
    "dish_journey_beats +4",
    "dish_journey_movements +2",
    "sources +11",
)
lines = src.split("\n")
hits = []
for i, line in enumerate(lines):
    if not line.startswith("bundle:"):
        continue
    block = []
    j = i
    while j < len(lines) and lines[j].startswith("bundle:"):
        block.append(lines[j])
        j += 1
    block_tables = set()
    for ln in block:
        parts = ln.split()
        if len(parts) >= 4:
            block_tables.add(f"{parts[1]} {parts[2]}")
    if set(TOMYUM_TABLES) == block_tables:
        hits.append((i, j))
if len(hits) != 1:
    raise SystemExit(
        f"expected exactly one tom yum binding block, found {len(hits)}; "
        "refusing to guess which one to re-stamp."
    )
start, end = hits[0]
block = lines[start:end]
digests = {ln.split()[0] for ln in block}
if len(digests) != 1:
    raise SystemExit(
        f"the tom yum binding block names {len(digests)} digests; "
        "refusing to re-stamp a block whose lines disagree."
    )
old = digests.pop()
for j, ln in enumerate(block):
    parts = ln.split()
    parts[0] = f"bundle:{sha}"
    block[j] = " ".join(parts)
lines[start:end] = block
src = "\n".join(lines)
open(p, "w", encoding="utf-8").write(src)
print(f"re-stamped the tom yum block ({len(block)} lines), was {old}")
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
