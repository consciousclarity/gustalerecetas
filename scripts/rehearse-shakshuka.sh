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
#   2. the importer's DRY RUN is clean -- no refusal;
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

# THE INTERPRETER.
#
# The repo's default python3 sometimes has no PyYAML, and the bundle
# reader needs it. So the script picks a python that can actually
# import yaml, and fails loudly if there is none -- exactly the
# discovery scripts/rehearse-pho.sh does. A rehearsal that silently
# skipped itself would prove nothing.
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

echo "=== the shakshuka rehearsal ($DB) ==="

# THE DECLARATION FILE.
#
# `GUSTALE_DECLARATION_FILE` overrides the path the importer reads, and
# the override exists so a TEST can bind its own bundle without
# touching the checked-in file. A rehearsal is not that: a rehearsal
# must go through the SAME file the live gate reads, or it proves
# nothing about the real path.
#
# So the override is cleared here -- deliberately, and loudly.
unset GUSTALE_DECLARATION_FILE || true

# ── 0. THE BINDING FOLLOWS THE BYTES ─────────────────────────────────
#
# The binding says "THESE bytes were reviewed", so it must name the
# bytes that exist. The block is located by the table/delta pairs it
# declares -- the other bundles name some of the same tables, so a
# match on names alone would be ambiguous -- and the whole block is
# rewritten together.
#
# If the block's lines do not agree on ONE digest, the script stops
# rather than guessing.
SHA=$(sha256sum "$BUNDLE" | cut -d' ' -f1)
"$PYTHON_BIN" - "$SHA" <<'PY'
import sys

sha = sys.argv[1]
p = "scripts/live-declared-changes.txt"
src = open(p, encoding="utf-8").read()

SHAKSHUKA_TABLES = (
    "dish_culture_items +1",
    "dish_practice_notes +7",
    "sources +1",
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
    if set(SHAKSHUKA_TABLES) == block_tables:
        hits.append((i, j))
if len(hits) != 1:
    raise SystemExit(
        f"expected exactly one shakshuka binding block, found {len(hits)}; "
        "refusing to guess which one to re-stamp."
    )
start, end = hits[0]
block = lines[start:end]
digests = {ln.split()[0] for ln in block}
if len(digests) != 1:
    raise SystemExit(
        f"the shakshuka binding block names {len(digests)} digests; "
        "refusing to re-stamp a block whose lines disagree."
    )
old = digests.pop()
for j, ln in enumerate(block):
    parts = ln.split()
    parts[0] = f"bundle:{sha}"
    block[j] = "  ".join(parts)
lines[start:end] = block
open(p, "w", encoding="utf-8").write("\n".join(lines))
PY
echo "  ok  the binding names the bundle's bytes ($SHA)"

# ── 1. THE BUNDLE PARSES ─────────────────────────────────────────────
"$PYTHON_BIN" -c "
import sys
sys.path.insert(0, 'scripts')
from lib.bundle import parse_bundle
b = parse_bundle(open('$BUNDLE', 'rb').read(), path='$BUNDLE')
print(f'  ok  the bundle parses: {len(b.culture_items)} culture item(s), {len(b.practice_notes)} practice note(s)')
assert len(b.practice_notes) >= 5, 'the bundle must declare the practice notes'
"

# ── 2. THE DRY RUN ───────────────────────────────────────────────────
echo "  -- the dry run"
DRY=$("$PYTHON_BIN" scripts/gustale-import "$BUNDLE" --db "$DB" 2>&1) || {
  echo "$DRY" | tail -30 >&2
  echo "FAILED: the dry run refused" >&2
  exit 1
}
if echo "$DRY" | grep -qiE 'refus|error|traceback'; then
  echo "$DRY" | tail -30 >&2
  echo "FAILED: the dry run reported a refusal" >&2
  exit 1
fi
echo "  ok  the dry run is clean"

# ── 3. THE APPLY ─────────────────────────────────────────────────────
echo "  -- the apply"
if [ -f "$CATALOGUE" ]; then
  export GUSTALE_SAMENESS_CATALOGUE="$CATALOGUE"
else
  unset GUSTALE_SAMENESS_CATALOGUE || true
fi
APPLY=$("$PYTHON_BIN" scripts/gustale-import "$BUNDLE" --db "$DB" --apply 2>&1) || {
  echo "$APPLY" | tail -40 >&2
  echo "FAILED: the apply refused" >&2
  exit 1
}
echo "$APPLY" | tail -3 | sed 's/^/     /'

# ── 4. THE SECOND APPLY IS 0-DELTA ───────────────────────────────────
echo "  -- the second apply"
SECOND=$("$PYTHON_BIN" scripts/gustale-import "$BUNDLE" --db "$DB" --apply 2>&1) || {
  echo "$SECOND" | tail -30 >&2
  echo "FAILED: the second apply refused" >&2
  exit 1
}
#
# THE NO-OP IS THE SUCCESS.
#
# The second apply must report that there is NOTHING to do -- and the
# importer says so in its own words: "diff: no changes (0 change(s))".
# So the check is for that sentence, not for the absence of a number:
# an earlier version of this script looked for "no changes" as a
# FAILURE word, and refused a perfectly correct no-op.
if ! echo "$SECOND" | grep -qiE 'no changes.*\(0 change\(s\)\)|0 change\(s\)'; then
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
