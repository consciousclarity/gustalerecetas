#!/usr/bin/env bash
# Rehearse the pho bundle against a production-shaped copy of live.
#
# The copy is rebuilt from the live dump every time, so a failed apply
# cannot leave half-written rows behind for the next run to find. The
# bundle's sha256 is re-stamped into the declaration file each time the
# bundle's bytes change -- the binding says "THESE bytes were
# reviewed", so it must name the bytes that exist.
#
# RUN IT TWICE, BACK TO BACK. Run 1 proves the bundle APPLIES. Run 2
# must be a 0-DELTA NO-OP: the same bundle applied to a database that
# already has those rows must change nothing.
set -euo pipefail

cd /home/alex/projects/gustale.com

BUNDLE=docs/bundles/pho-vietnamese.depth.yaml
COPY=gustale_pho_copy
DUMP=/tmp/live-pho-copy.dump
CONTAINER=gustale-test-postgres
CAPTURES=docs/research-pilot-phase5/pho-captures
[[ -d "$CAPTURES" ]] || { echo "missing $CAPTURES -- captures are private (Rule 13): run bash scripts/sync-captures.sh" >&2; exit 1; }

# The python that has PyYAML.
#
# The bundle reader imports `yaml`, so a python without it cannot parse
# the bundle at all. `python3` on PATH is not always the same python:
# an activated virtualenv shadows the system one, and a bare venv
# often has no PyYAML. So the script picks a python that can actually
# import yaml, and fails loudly if there is none.
PYTHON_BIN="${PYTHON_BIN:-}"
if [ -z "$PYTHON_BIN" ]; then
  for candidate in python3 /usr/bin/python3 /usr/bin/python3.12 python3.12; do
    if command -v "$candidate" >/dev/null 2>&1 \
       && "$candidate" -c 'import yaml' >/dev/null 2>&1; then
      PYTHON_BIN="$candidate"
      break
    fi
  done
fi
if [ -z "$PYTHON_BIN" ]; then
  echo "no python with PyYAML was found; the bundle reader needs it." >&2
  echo "Set PYTHON_BIN to one that can 'import yaml'." >&2
  exit 1
fi
echo "PYTHON: $PYTHON_BIN ($("$PYTHON_BIN" -c 'import yaml; print(yaml.__version__)'))"

# 0. every locator resolves in its own capture
#
# A locator is a POINTER into a source. Before any database is touched,
# the pointer must point at something real: the claim's quoted text must
# be found in the capture of the source it names. The captures are
# committed under docs/research-pilot-phase5/ so this check does not
# depend on the git-excluded .work/ tree.
"$PYTHON_BIN" scripts/check-bundle-locators.py --bundle "$BUNDLE" --research "$CAPTURES"

# 1. the binding follows the bytes
SHA=$(sha256sum "$BUNDLE" | cut -d' ' -f1)
"$PYTHON_BIN" - "$SHA" <<'PY'
import re, sys
sha = sys.argv[1]
p = "scripts/live-declared-changes.txt"
src = open(p, encoding="utf-8").read()

# The pho bundle's binding is a CONTIGUOUS BLOCK of eight lines. The
# re-stamp must touch that block and NOTHING ELSE.
#
# A per-table regex is not safe here: two bundles can declare the same
# table with the same counts -- tom-yum and pho both declare
# `dish_culture_items +10 +0 +0` -- so matching on the table alone
# would rewrite the OTHER bundle's digest. That is what happened the
# first time this ran: the tom-yum block was silently re-bound to the
# pho digest and the file then refused to parse, because one digest
# declared the same table twice.
#
# So the block is found by its ANCHOR -- a table/count pair unique to
# pho -- and the re-stamp is applied only to the contiguous run of
# `bundle:` lines that contains it.
PHO_TABLES = (
    "dish_culture_items +10 +0 +0",
    "dish_venues +6 +0 +0",
    # `dish_lineages` is an UPDATE, not an insert.
    #
    # `dish_lineages` keys on `(dish_id, lineage_id)` -- the row already
    # exists on live and the bundle revises its managed columns, so the
    # row COUNT does not change. An insert delta of +1 here would be a
    # false claim about the delta, and the importer's binding check
    # would refuse the bundle.
    "dish_lineages +0 +0 +1",
    "dish_ingredients +6 +0 +0",
    "dish_dish_ingredient_categories +16 +0 +0",
    "dish_journey_beats +6 +0 +0",
    "dish_journey_movements +2 +0 +0",
    # 13 sources, not 11: the phở Bắc / phở Nam geography needs two
    # more -- the Tuổi Trẻ report of the Michelin Guide's contrast
    # between the two styles, and the Government Newspaper's account of
    # the Saigon shops. Both are cited by a row that ships; a declared
    # source that no row cites would create a live row no page
    # references.
    "sources +13 +0 +0",
)
# `dish_venues +6 +0 +0` appears only in the pho block: tom-yum has
# +5, laksa +2, and the chongqing bundle +4.
ANCHOR = "dish_venues +6 +0 +0"

lines = src.splitlines(keepends=True)
anchor_at = None
for i, line in enumerate(lines):
    if re.match(r"^bundle:[0-9a-f]{64}\s+" + re.escape(ANCHOR) + r"\b", line):
        anchor_at = i
        break
if anchor_at is None:
    print(
        f"the pho bundle's declaration block was not found in {p}: no "
        f"line declares {ANCHOR!r}. The rehearsal cannot bind its rows "
        "to its bytes.",
        file=sys.stderr,
    )
    raise SystemExit(1)

# Walk the contiguous run of `bundle:` lines around the anchor.
start = anchor_at
while start > 0 and lines[start - 1].startswith("bundle:"):
    start -= 1
end = anchor_at
while end + 1 < len(lines) and lines[end + 1].startswith("bundle:"):
    end += 1

block = lines[start:end + 1]
stamped = 0
for j, line in enumerate(block):
    m = re.match(r"^bundle:[0-9a-f]{64}(\s+.*)$", line)
    if not m:
        continue
    table_part = m.group(1).strip()
    if table_part not in PHO_TABLES:
        # A line in the run that is not one of pho's tables: it belongs
        # to a neighbouring bundle that happens to be adjacent. Leave
        # it alone.
        continue
    # Keep the line's own terminator: group(1) does not include it.
    ending = "\n" if line.endswith("\n") else ""
    block[j] = f"bundle:{sha}{m.group(1)}{ending}"
    stamped += 1

if stamped != len(PHO_TABLES):
    print(
        f"the pho declaration block has {stamped} of {len(PHO_TABLES)} "
        "lines stamped; the block does not match what the bundle ships.",
        file=sys.stderr,
    )
    raise SystemExit(1)

lines[start:end + 1] = block
open(p, "w", encoding="utf-8").write("".join(lines))
print(f"STAMPED: {stamped} declaration line(s) -> bundle:{sha[:12]}...")
PY
echo "BUNDLE SHA: $SHA"

# 2. a clean copy of live
#
# The copy is DROPPED and re-created every run, so the target has to be
# vetted before the DROP, not after. `db_guard.resolve` refuses the live
# database by NAME and unconditionally -- no environment variable can
# override it -- so the script cannot be pointed at production by
# accident, which is the failure the guard was written for.
COPY=$("$PYTHON_BIN" scripts/lib/db_guard.py "the pho rehearsal" "$COPY" 2>&1) || {
  echo "$COPY" >&2
  exit 1
}
echo "REHEARSAL COPY: $COPY"
if [ ! -f "$DUMP" ]; then
  echo "MISSING DUMP $DUMP" >&2
  echo "Take a read-only snapshot of live first. See scripts/apply-migration-live.sh" >&2
  echo "for the pg_dump/docker-cp sequence; the snapshot never touches live." >&2
  exit 1
fi
docker exec -u postgres "$CONTAINER" psql -U postgres \
  -c "DROP DATABASE IF EXISTS $COPY" >/dev/null
docker exec -u postgres "$CONTAINER" psql -U postgres \
  -c "CREATE DATABASE $COPY" >/dev/null
docker cp "$DUMP" "${CONTAINER}:/tmp/live-pho-copy.dump" >/dev/null
docker exec -u postgres "$CONTAINER" pg_restore -U postgres -d "$COPY" \
  --no-owner --no-privileges /tmp/live-pho-copy.dump \
  > /tmp/restore-pho.log 2>&1 || true
echo "RESTORE ERRORS: $(grep -c 'ERROR' /tmp/restore-pho.log || true)"

# 3. the SEEDED journey beats are cleared by the migration
#
# The seed gave `pho-vietnamese` three unsourced journey beats. The
# importer REFUSES a bundle that deletes a row, and it cannot match the
# seeded rows either: a bundle beat's id is DERIVED (uuid5 over
# `journey-beat:<slug>:<key>`) while the seeded rows carry RANDOM ids
# the seeder let Postgres generate. So the migration clears them first
# and the bundle then writes the researched ones.
#
# The order matters, and it is the order the live apply will use: the
# migration runs, THEN the bundle. A rehearsal that skipped the
# migration would be rehearsing a different apply than the one that
# happens on live.
#
# The migration is copied INTO the container and run there. NOT
# `psql -f - < file`: the stdin form silently reads NOTHING through
# `docker exec`, so the migration appears to succeed while doing
# nothing at all -- a "pass" that proves nothing.
docker cp db/migrations/gus-250-pho-vietnamese-seeded-journey-beats.sql \
  "${CONTAINER}:/tmp/gus250.sql" >/dev/null
docker exec -u postgres "$CONTAINER" psql -U postgres -d "$COPY" \
  -v ON_ERROR_STOP=1 -f /tmp/gus250.sql 2>&1 | tee /tmp/rehearse-gus250.log
grep -E 'GUS250_PROOFS' /tmp/rehearse-gus250.log | tail -1

# 4. the rehearsal, PASS 1
#
# PASS 1 proves the bundle APPLIES. It is allowed to create rows.
export GUSTALE_PG_CONTAINER="$CONTAINER"
export GUSTALE_SAMENESS_CATALOGUE=.work/catalogue/catalogue.jsonl
"$PYTHON_BIN" scripts/gustale-import "$BUNDLE" --db "$COPY" --apply

# 5. the rehearsal, PASS 2 -- on the SAME copy, without rebuilding it
#
# PASS 2 must be a 0-DELTA NO-OP: the same bundle applied to a database
# that ALREADY holds those rows must change nothing. Zero rows inserted,
# zero updated, zero deleted.
#
# This is NOT the same as running the whole script twice: the script
# DROPs and re-CREATEs the copy from the live dump at the top, so a
# second run starts from a clean database and proves only that the
# bundle applies -- never that it is idempotent. The idempotence test
# has to be a second IMPORT against the copy the first import already
# wrote to.
#
# A bundle that inserts on every apply is not idempotent, and that
# defect reaches live as a duplicated dish.
echo
echo "=== PASS 2: the same bundle, the same copy, must be a 0-delta no-op ==="
"$PYTHON_BIN" scripts/gustale-import "$BUNDLE" --db "$COPY" --apply | tee /tmp/rehearse-pho-pass2.log

# The assertion, stated in the log so it cannot be missed.
#
# PASS 2's diff line must read "no changes". If it reads anything else,
# the bundle writes on every apply -- and that defect reaches live as a
# duplicated dish.
if grep -qE 'diff: +no changes' /tmp/rehearse-pho-pass2.log; then
  echo "PASS 2: OK -- the second apply changed nothing (0-delta no-op)."
else
  echo "PASS 2: FAILED -- the second apply was NOT a no-op:" >&2
  grep -E 'diff:|APPLIED' /tmp/rehearse-pho-pass2.log >&2
  exit 1
fi
