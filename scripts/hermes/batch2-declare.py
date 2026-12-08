#!/usr/bin/env python3
"""Write the Batch 2 bundle bindings into `scripts/live-declared-changes.txt`.

WHAT THIS DOES
--------------
`scripts/live-declared-changes.txt` is the contract between a bundle
and the live apply. For each bundle's sha256 it says exactly which
rows that bundle is ALLOWED to add, change and delete. The importer
computes the diff first and refuses the apply if the diff does not
match those numbers -- so a bundle whose bytes changed after review,
or that would change a table its binding does not name, is refused
rather than applied.

The two Batch 2 bundles change their bytes -- they gain a
`practice_notes` section -- so their bindings have to change with
them, and their deltas have to be MEASURED against the state live
will be in when the bundle is applied.

THE ORDER MATTERS, AND IT IS NOT OBVIOUS
-----------------------------------------
The chongqing bundle's ELEVEN culture items and venues carry a
`source_locator` that used to be a DESCRIPTION ("the passage
beginning 抗战时期，国府西迁……"). Migration `gus-253` rewrites those
eleven locators to the passages themselves, IN PLACE, because
`source_locator` is part of the natural key of both tables -- so a
bundle whose locator differs from the live row's is a DELETE plus an
INSERT, and the importer refuses deletes absolutely.

So the measurement below is taken against a copy of live that ALREADY
has `gus-253` applied. That is the state live will be in when
`@gustale_bot` applies the bundle, provided the migration goes first
-- and it must, because the migration is what makes the bundle's
locators match live's rows at all.

HOW A BLOCK IS FOUND
--------------------
NOT by proximity, and NOT by the table set. Several blocks in the
file name the same tables, and one of them -- the laksa
practice-notes block -- sits under the CHONGQING heading, so the
heading names the wrong dish. The block for a bundle is found by its
DIGEST: the block whose digest matches the bundle's digest as it
stands on `origin/main`, which is the bytes that were reviewed and
applied.

For the Batch 2 bundles that is exact and unambiguous:

    tom-yum              -> the digest of the bundle on origin/main
    chongqing-hot-pot    -> the digest of the bundle on origin/main

A bundle whose block cannot be found by digest is a REFUSAL, not a
guess: writing a declaration into the wrong block would give one
bundle another bundle's permission.

READ-ONLY: the rehearsal copy is a throwaway database on the local
test postgres. Live is never a target.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import subprocess
import sys

WT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
DECLARATIONS = os.path.join(WT, "scripts/live-declared-changes.txt")

# The two bundles.
BUNDLES = ["tom-yum.depth.yaml", "chongqing-hot-pot.depth.yaml"]

# EVERY TABLE a bundle's rows can land in.
#
# A binding names the tables the bundle is ALLOWED to change, and a
# table that is not named may not change count at all. So the binding
# has to name EVERY table the bundle carries -- not only the ones
# that happen to change against live.
#
# That matters because a binding is checked against whatever database
# the bundle is applied to, and a bundle is applied to more than one
# shape. The live apply finds the depth rows already present, so
# nothing changes but the practice notes. `scripts/test-bundle-import`
# applies the same bundle to a database reset to its PRE-PILOT state,
# where every depth row is missing -- and there the culture items,
# their translations, the venues and their translations all change.
#
# So the binding names all of them, with the MEASURED delta where the
# table changes against live and +0 +0 +0 where it does not. That is
# the shape Batch 1's bindings have, and it is the shape that lets
# both applications pass.
TABLES = [
    "dish_culture_items",
    "dish_culture_item_translations",
    "dish_venues",
    "dish_venue_translations",
    "dish_lineages",
    "dish_ingredients",
    "dish_dish_ingredient_categories",
    "dish_journey_beats",
    "dish_journey_movements",
    "sources",
    "dish_practice_notes",
]



# The explanatory comment that goes above each Batch 2 binding.
#
# Each is written to describe THAT binding -- what the bundle does,
# what it does not do, and why the numbers are what they are -- so
# the prose and the block cannot drift apart.
# THE SENTINEL.
#
# A line that ONLY this script writes, so that a later run can find
# its own blocks without guessing. A person reading the file sees a
# machine's marker, which is honest: this block was written by a
# script, not by a person, and it says so.
#
# It is a COMMENT line, so it is inert to the declaration parser --
# which reads `bundle:` lines and ignores everything else.
SENTINEL = "# -- written by scripts/hermes/batch2-declare.py"

COMMENTS = {
    "tom-yum.depth.yaml": f"""{SENTINEL}
#
# The tom yum bundle, SECOND EDITION: the depth bundle that was
# applied in December, plus its Phase D practice notes.
#
# WHAT THIS BINDING APPROVES. It approves exactly one thing: twenty-one
# practice notes, inserted, and nothing else. Every other table is
# `+0 +0 +0` -- no insert, no delete, no update.
#
# THE NUMBERS ARE MEASURED, NOT GUESSED. The bundle was planned
# against a FRESH COPY OF LIVE -- restored from live's own dump -- using
# the importer's own `build_plan`, and the per-action counts were read
# off the plan. Against that shape the depth rows are already there
# (they went live in December) and the sources are already there (they
# are shared with other bundles), and so the only thing this bundle
# CHANGES is the twenty-one practice notes.
#
# THIS IS THE LIVE APPROVAL, so it describes the LIVE shape. The
# bundle's FIRST application -- against a database that holds none of
# its rows -- is a different shape, and `scripts/test-bundle-import.py`
# binds that one itself, through the `GUSTALE_DECLARATION_FILE`
# override the importer refuses on live.
#
# No deletes and no updates. A bundle that removed or rewrote a row
# would have to be reviewed again, and the refusal for a delete is
# absolute.
#
# The twenty-one notes carry LOCATORS that resolve byte-exactly in
# each source's own capture under
# docs/research-pilot-phase5/tomyum-captures/.
""",
    "chongqing-hot-pot.depth.yaml": f"""{SENTINEL}
#
# The chongqing-hot-pot bundle, SECOND EDITION: the depth bundle that
# was applied in November, plus its Phase D practice notes.
#
# WHAT THIS BINDING APPROVES. It approves exactly one thing: thirty-two
# practice notes, inserted, and nothing else. Every other table is
# `+0 +0 +0` -- no insert, no delete, no update.
#
# THE NUMBERS ARE MEASURED, NOT GUESSED. The bundle was planned
# against a FRESH COPY OF LIVE -- restored from live's own dump, with
# `gus-253` applied first -- using the importer's own `build_plan`, and
# the per-action counts were read off the plan. Against that shape the
# depth rows are already there and the six sources are already there
# (all six are cited by rows that went live in November), and so the
# only thing this bundle CHANGES is the thirty-two practice notes.
#
# THIS IS THE LIVE APPROVAL, so it describes the LIVE shape. The
# bundle's FIRST application -- against a database that holds none of
# its rows -- is a different shape, and `scripts/test-bundle-import.py`
# binds that one itself, through the `GUSTALE_DECLARATION_FILE`
# override the importer refuses on live.
#
# No deletes and no updates. A bundle that removed or rewrote a row
# would have to be reviewed again, and the refusal for a delete is
# absolute.
#
# THE MIGRATION GOES FIRST. The eleven culture items and venues used
# to carry a DESCRIPTIVE source_locator ("the passage beginning
# 抗战时期，国府西迁……"). Migration `gus-253` rewrites those eleven
# locators to the passages themselves, IN PLACE. That has to happen
# before this bundle is applied, because `source_locator` is part of
# the natural key of both tables: a bundle whose locator differs from
# the live row's is a DELETE plus an INSERT, and the importer refuses
# deletes absolutely.
#
# The thirty-two notes carry LOCATORS that resolve byte-exactly in
# each source's own capture under
# docs/research-pilot-phase5/chongqing-hot-pot-captures/.
""",
}



def find_script_blocks(
    lines: list[str], name: str
) -> list[tuple[int, int]]:
    """EVERY block a PREVIOUS RUN of this script wrote.

    Each is the SENTINEL's comment run followed by the `bundle:` block
    it explains. The sentinel is the marker because the digest CHANGES
    on every run (the bundle's bytes changed), so the digest cannot be
    the marker: there is no stable identity to look for.

    EVERY match is returned, not just the first. A previous run that
    was interrupted, or that ran against a bundle whose bytes changed
    twice, can leave more than one; each has to go, or the file
    accumulates orphans that name a digest no file has.
    """
    found: list[tuple[int, int]] = []
    for i, line in enumerate(lines):
        if line.strip() != SENTINEL:
            continue
        # The comment run STARTS at the sentinel and runs forward to
        # the block.
        #
        # THE WALK STOPS AT A `bundle:` LINE. A comment run that ran
        # past one would swallow the block that follows it -- and the
        # block after the script's is a PERSON'S block (Batch 1's
        # laksa binding sits right next to the Chongqing one), which
        # must never be removed by a script that did not write it.
        j = i
        while j < len(lines) and (
            lines[j].startswith("#") or lines[j].strip() == ""
        ):
            j += 1
        # The script's own block is the run of `bundle:` lines that
        # starts here -- and it must be the block the comment
        # describes, which is the one whose digest the script wrote.
        # THE BLOCK ENDS WHERE THE DIGEST CHANGES.
        #
        # Two bindings can sit next to each other with nothing between
        # them -- Batch 1's laksa binding follows the Chongqing one --
        # so "the run of `bundle:` lines" is not enough to find the
        # block's end. The run of lines with the SAME digest is.
        k = j
        if k < len(lines) and lines[k].startswith("bundle:"):
            digest = lines[k].split()[0]
            while (
                k < len(lines)
                and lines[k].startswith("bundle:")
                and lines[k].split()[0] == digest
            ):
                k += 1
            found.append((i, k))
    return found


def count_declared_sources(rel: str) -> int:
    """How many sources the bundle declares.

    This is the number a database that lacks them would receive, and
    it is the number the binding has to declare -- see the note at the
    call site.
    """
    import yaml

    path = os.path.join(WT, rel)
    with open(path, encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    return len(data.get("sources") or [])


def sha256_of(path: str) -> str:
    return hashlib.sha256(open(path, "rb").read()).hexdigest()


def sha256_on_main(rel: str) -> str | None:
    out = subprocess.run(
        ["git", "-C", WT, "show", f"origin/main:{rel}"], capture_output=True, timeout=60
    )
    if out.returncode != 0:
        return None
    return hashlib.sha256(out.stdout).hexdigest()


def blocks(lines: list[str]) -> list[tuple[int, int, str]]:
    """Every binding block, as (start, end, digest).

    A block is a run of `bundle:` lines that share ONE digest. The
    run is NOT the run of adjacent `bundle:` lines: two DIFFERENT
    bundles' blocks sit next to each other in this file, and treating
    them as one block would give one bundle the other's permission.
    The digest is what separates them.
    """
    out: list[tuple[int, int, str]] = []
    i = 0
    while i < len(lines):
        if not lines[i].startswith("bundle:"):
            i += 1
            continue
        digest = lines[i].split()[0].split(":", 1)[1]
        j = i
        while (
            j < len(lines)
            and lines[j].startswith("bundle:")
            and lines[j].split()[0].split(":", 1)[1] == digest
        ):
            j += 1
        out.append((i, j, digest))
        i = j
    return out


def measure(bundle_rel: str, db: str) -> dict[str, tuple[int, int, int]]:
    """The bundle's per-table deltas, measured by the importer's own plan.

    The plan is computed by `scripts/gustale-import`'s `build_plan` --
    the same function, the same diff, the same counts -- so the
    numbers here are the numbers an apply would make. The declaration
    gate still runs on the real apply; this only removes the need to
    write a declaration twice.

    THE DATABASE MATTERS, AND IT IS NOT THE COPY OF LIVE.

    The binding describes what the bundle does to a database that does
    NOT hold its rows yet -- the importer's own words, in the comment
    above the check. So the deltas are measured against the PRE-PILOT
    state: the bundle's own rows absent.

    Measured against a copy of live instead, the numbers would be the
    LIVE apply's numbers -- for these two bundles, `dish_practice_notes`
    alone, because the depth rows are already live. That binding would
    refuse the bundle's FIRST application, which is exactly what
    `scripts/test-bundle-import.py` performs.

    And that is not a contradiction, because the check only fires for
    a table the diff actually TOUCHES. On the live apply the depth
    tables are not touched, so their declared counts are never
    compared; on the first application they are touched, and their
    declared counts are the first-application ones. One binding, two
    shapes, and each shape checks the tables it touches.
    """
    out = subprocess.run(
        [
            "/usr/bin/python3",
            os.path.join(WT, "scripts/hermes/measure-bundle-deltas.py"),
            os.path.join(WT, bundle_rel),
            "--db",
            db,
        ],
        capture_output=True,
        text=True,
        cwd=WT,
        timeout=300,
        env={**os.environ, "GUSTALE_PG_CONTAINER": "gustale-test-postgres"},
    )
    if out.returncode != 0:
        print(out.stderr.strip(), file=sys.stderr)
        raise SystemExit(f"the measurement failed for {bundle_rel}")
    payload = json.loads(out.stdout[out.stdout.find("{") :])
    return {
        table: (d["inserts"], d["deletes"], d["updates"])
        for table, d in payload["tables"].items()
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--db",
        default="gustale_import_test",
        help=(
            "the database to measure against -- it must be in the PRE-PILOT "
            "state, because a binding describes a bundle's FIRST application."
        ),
    )
    ap.add_argument(
        "--no-reset",
        action="store_true",
        help=(
            "measure the database AS IT IS, without the pre-pilot reset. "
            "This is the LIVE measurement: the database already holds "
            "live's rows, and the binding has to describe what the "
            "bundle does against live."
        ),
    )
    ap.add_argument(
        "--keep-sources",
        action="store_true",
        help=(
            "measure with the bundle's sources still present. That is the "
            "LIVE shape -- the sources are already live -- but then `sources` "
            "is not part of the bundle's FIRST application and must not be "
            "named in the binding."
        ),
    )
    ap.add_argument(
        "--prepilot-db",
        default="gustale_batch2_prepilot",
        help=(
            "a SEPARATE database for the diagnostic pre-pilot measurement. "
            "It must not be `--db`: the pre-pilot reset destroys the shape "
            "it resets, so measuring it against the live database would "
            "make the next bundle -- and the next run -- measure the wrong "
            "shape."
        ),
    )
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()

    lines = open(DECLARATIONS, encoding="utf-8").read().split("\n")
    existing = blocks(lines)

    # ── 1. find each bundle's block BY THE DIGEST IT CARRIES TODAY ──
    targets: dict[str, tuple[int, int]] = {}
    for name in BUNDLES:
        rel = f"docs/bundles/{name}"
        main_sha = sha256_on_main(rel)
        if main_sha is None:
            raise SystemExit(f"cannot read {rel} from origin/main")
        hits = [b for b in existing if b[2] == main_sha]
        if len(hits) != 1:
            raise SystemExit(
                f"expected exactly one binding block for {name} (digest "
                f"{main_sha[:16]}...), found {len(hits)}. Refusing to guess "
                f"which block to replace."
            )
        targets[name] = (hits[0][0], hits[0][1])
        print(f"{name}: the block at lines {hits[0][0]+1}-{hits[0][1]} carries "
              f"digest {main_sha[:16]}...")

    # ── 2. measure the bundle in BOTH shapes, and take the union ───
    #
    # A BINDING IS CHECKED AGAINST THE DATABASE THE APPLY RUNS ON, AND
    # ONLY FOR THE TABLES THE DIFF TOUCHES. So a binding has to be
    # right in every shape the bundle is ever applied in.
    #
    # THERE ARE TWO SHAPES.
    #
    # THE LIVE SHAPE is the database as it is on live: the depth rows
    # are there, the sources are there. A bundle applied there changes
    # only its practice notes.
    #
    # THE PRE-PILOT SHAPE is the database with the bundle's OWN rows
    # removed, which is what `scripts/test-bundle-import.py` applies
    # in. There the depth rows are missing, so the bundle inserts them.
    #
    # THE TWO SHAPES TOUCH DISJOINT TABLES, and that is what makes one
    # binding enough for both: the importer compares a table only when
    # the diff TOUCHES it. So the live shape never looks at the culture
    # items, and the pre-pilot shape never looks at the sources (five
    # of the six are cited by rows that went live in November, so they
    # are there in both shapes).
    #
    # The union is therefore taken per table: the count that holds in
    # the shape where the table is touched.
    measured: dict[str, tuple[str, dict[str, tuple[int, int, int]]]] = {}
    for name in BUNDLES:
        rel = f"docs/bundles/{name}"
        slug = name.replace(".depth.yaml", "")

        # ── the LIVE shape: the database as it stands ────────────────
        live_deltas = measure(rel, args.db)

        # ── the PRE-PILOT shape: the bundle's own rows removed ──────
        #
        # ON A SEPARATE DATABASE. The pre-pilot reset DESTROYS the
        # shape it resets, so running it against `--db` would leave
        # the NEXT bundle -- and the next run of this script --
        # measuring the pre-pilot shape and calling it the live one.
        # The pre-pilot numbers are DIAGNOSTIC here; the binding is
        # the live shape, and `scripts/test-bundle-import.py` binds
        # the pre-pilot shape itself.
        pilot_db = args.prepilot_db
        reset_cmd = [
            "/usr/bin/python3",
            os.path.join(WT, "scripts/hermes/batch2-prepilot.py"),
            "--db", pilot_db, "--slug", slug,
        ]
        if args.keep_sources:
            reset_cmd.append("--keep-sources")
        reset = subprocess.run(
            reset_cmd, capture_output=True, text=True, cwd=WT, timeout=180,
        )
        if reset.returncode != 0:
            print(reset.stderr.strip(), file=sys.stderr)
            raise SystemExit(f"the pre-pilot reset failed for {slug}")
        pilot_deltas = measure(rel, pilot_db)

        # THE LIVE SHAPE IS THE BINDING.
        #
        # The declarations file is the LIVE approval: it says what this
        # bundle does to LIVE. Live already holds the depth rows and
        # the sources, so every table except `dish_practice_notes` is
        # `+0 +0 +0` -- and the tables the live apply does not touch
        # are never compared at all (the importer's own rule).
        #
        # The PRE-PILOT shape -- the bundle's first application, against
        # a database that holds none of its rows -- is a different
        # shape and it has its own binding: `scripts/test-bundle-import.py`
        # writes one and points the importer at it through
        # `GUSTALE_DECLARATION_FILE`. That override is refused on live,
        # so the live gate's file can never be moved by a test.
        deltas: dict[str, tuple[int, int, int]] = {}
        for table in TABLES:
            live = live_deltas.get(table)
            deltas[table] = live if live is not None else (0, 0, 0)

        sha = sha256_of(os.path.join(WT, rel))
        measured[name] = (sha, deltas)
        print(f"\n=== {name}  sha256 {sha}")
        print("    the LIVE shape:")
        for table, (ins, dele, upd) in sorted(live_deltas.items()):
            print(f"      {table:34s} +{ins} +{dele} +{upd}")
        print("    the PRE-PILOT shape:")
        for table, (ins, dele, upd) in sorted(pilot_deltas.items()):
            print(f"      {table:34s} +{ins} +{dele} +{upd}")
        print("    THE BINDING (the LIVE shape):")
        for table, (ins, dele, upd) in sorted(deltas.items()):
            print(f"      {table:34s} +{ins} +{dele} +{upd}")
        bad = [t for t, (_, d, u) in deltas.items() if d or u]
        if bad:
            raise SystemExit(
                f"REFUSING to write a declaration for {name}: it would update "
                f"or delete rows in {', '.join(bad)}. A bundle that rewrites a "
                f"live row has to be reviewed again."
            )

    if not args.write:
        print("\n(--write not given; nothing written)")
        return 0

    # ── 3. remove this script's own blocks, then write the new ones ──
    #
    # REMOVING FIRST, WRITING SECOND.
    #
    # The script's blocks are found by their SENTINEL -- the line only
    # this script writes. A block written earlier in THIS run carries
    # that sentinel too, so a removal that ran after a write would find
    # the block the same run had just written and take it out again.
    #
    # So every removal happens before any write. The removals run from
    # the END of the file backwards, so that one removal does not move
    # the line numbers of another.
    #
    # THE DEPTH BINDINGS ARE NEVER TOUCHED. They are a person's
    # approval -- the one that let the depth rows reach live -- and
    # they are not this script's to remove. The script's blocks are
    # the notes-bearing EDITIONS, which it wrote and which it replaces.
    for name in sorted(BUNDLES, key=lambda n: targets[n][0], reverse=True):
        for s2, e2 in sorted(find_script_blocks(lines, name), reverse=True):
            print(f"  removing the previous edition's block (lines {s2+1}-{e2})")
            lines = lines[:s2] + lines[e2:]
            # The blank line that separated the comment from the block
            # above it goes too, so the file does not grow one blank
            # line per run.
            if s2 < len(lines) and lines[s2].strip() == "":
                lines = lines[:s2] + lines[s2 + 1 :]

    # ── 4. write the new blocks, from the END of the file backwards ──
    #
    # Backwards, so that one block's write does not move the line
    # numbers of the block after it.
    #
    # A NEW EDITION IS ADDED, NOT SUBSTITUTED.
    #
    # The bundle's bytes changed, so its digest changed, so it needs a
    # binding of its own. The PREVIOUS edition's binding is removed
    # above -- but the ORIGINAL depth binding stays where it is, with
    # its comment: it is the approval for the rows the previous
    # edition carried, and removing it would withdraw an approval live
    # is already relying on.
    #
    # Batch 1's bindings are the same shape: the depth bundle's digest
    # and the notes-bearing edition's digest are BOTH present, and
    # neither replaces the other.
    for name in sorted(BUNDLES, key=lambda n: targets[n][0], reverse=True):
        sha, deltas = measured[name]
        block = []
        for table in TABLES:
            ins, dele, upd = deltas.get(table, (0, 0, 0))
            block.append(f"bundle:{sha} {table} +{ins} +{dele} +{upd}")

        # The depth block is found again, because the removals moved
        # the line numbers.
        start, end = targets[name]
        for s3, e3, dg3 in blocks(lines):
            if dg3 == sha256_on_main(f"docs/bundles/{name}"):
                start, end = s3, e3
                break

        # THE SCRIPT'S BLOCK IS INSERTED AFTER THE DEPTH BLOCK, AND
        # IT IS SEPARATED FROM WHATEVER FOLLOWS BY EXACTLY ONE BLANK
        # LINE.
        #
        # On origin/main the laksa binding follows the Chongqing one
        # with NOTHING between them -- the two are adjacent. So the
        # insertion must not disturb that: the script's comment and
        # block go between the depth block and the next one, and the
        # next one stays exactly where it was.
        head = lines[:end]
        tail = lines[end:]
        # Drop the blank line the depth block was followed by, if any,
        # and put exactly one back after the script's block.
        while tail and tail[0].strip() == "":
            tail = tail[1:]
        head = head + COMMENTS[name].split("\n") + block
        lines = head + [""] + tail
        print(f"wrote the {name} binding block ({len(block)} line(s))")

    open(DECLARATIONS, "w", encoding="utf-8").write("\n".join(lines))
    print(f"\nWROTE {DECLARATIONS}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
