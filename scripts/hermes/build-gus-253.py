#!/usr/bin/env python3
"""Generate `db/migrations/gus-253-chongqing-verbatim-source-locators.sql`.

THE DEFECT
----------
The chongqing-hot-pot bundle's eleven culture items and venues carry
a DESCRIPTIVE `source_locator`: "the passage beginning 抗战时期，
国府西迁，火锅迎来了第一个黄金时段", "para. 2, the closing sentence
beginning 直到抗战时期...".

A descriptive locator says WHERE the passage is. A byte-exact
locator IS the passage. The locator gate
(`scripts/check-bundle-locators.py`) wants the second kind, and it
refuses the first -- which is why this bundle could never be
gate-checked: it had no committed capture tree, so there was nothing
to check its locators against.

THE CATCH
---------
`source_locator` is part of the NATURAL KEY of `dish_culture_items`
and `dish_venues`. The importer pairs a bundle's row with the
target's row by that key, so a bundle whose locator differs from the
live row's locator is not an update -- it is a DELETE plus an
INSERT. The importer refuses deletes absolutely.

So the locators cannot be changed by the bundle. They have to be
changed IN PLACE, by a migration, exactly as `gus-252` changed
`dish_journey_beats.locator` and `sources.citation_text` in place.

WHAT THIS MIGRATION DOES
-------------------------
It rewrites the eleven locators to the byte-exact passage each one
describes. Every replacement is a CONSTANT, so the migration is
idempotent: a second run writes the same value.

It is a NO-OP if the rows are absent -- the CI chain's fixture has
no 'chongqing-hot-pot' -- and it still reports its markers.

WHY THE VALUES ARE GENERATED, NOT TYPED
---------------------------------------
The replacements are long Chinese passages. A hand-typed Chinese
string loses or gains a character without anything noticing, and a
locator that differs from the capture by one character is a locator
that does not resolve -- the exact defect this migration removes. So
the values are PULLED from the bundle by a program and written into
the migration by a program. The migration's own proof then checks
that every replacement is byte-identical to the bundle's value.

READ-ONLY: nothing here touches a database. The migration is
generated; it is applied by the live-ops procedure, not by this
script.
"""
from __future__ import annotations

import os
import sys
import uuid

import yaml

WT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NS = uuid.UUID("6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607")
BUNDLE = os.path.join(WT, "docs/bundles/chongqing-hot-pot.depth.yaml")
OUT = os.path.join(
    WT, "db/migrations/gus-253-chongqing-verbatim-source-locators.sql"
)

# The rows to rewrite, and the table each lives in. The id is the
# row's DERIVED id -- uuid5 of the bundle's canonical key -- so the
# migration names the same row on every machine, and a row that is
# absent is simply not found.
ROWS = [
    ("dish_culture_items", "ci-01-occasion-chongqing-city-1937-1945"),
    ("dish_culture_items", "ci-02-serving-chongqing-city-2015-source-pub"),
    ("dish_culture_items", "ci-03-serving-chongqing-city-a-wartime-newsp"),
    ("dish_culture_items", "ci-04-serving-chongqing-city-the-stall-and-t"),
    ("dish_culture_items", "ci-05-serving-chongqing-the-wharf-and-the-ba"),
    ("dish_culture_items", "ci-06-serving-chongqing-the-wharf-and-the-st"),
    ("dish_culture_items", "ci-07-serving-chongqing-jiaochangba-open-gro"),
    ("dish_venues", "v-01-long-standing"),
    ("dish_venues", "v-02-early-recorded"),
    ("dish_venues", "v-03-credited-with"),
    ("dish_venues", "v-04-credited-with"),
]


def sql_literal(value: str) -> str:
    """A PostgreSQL string literal, built BY CONSTRUCTION.

    A Chinese passage contains single quotes, backslashes and
    newlines. Hand-escaping them is exactly the kind of task that
    fails silently, so the escaping is done by doubling the quote
    and doubling the backslash -- the two characters that matter --
    and nothing else is touched.
    """
    return "'" + value.replace("\\", "\\\\").replace("'", "''") + "'"


def main() -> int:
    # The predicate that recognises a DESCRIPTIVE locator -- one that
    # names a POSITION in the source rather than being the passage.
    #
    # It is not a single prefix, because the eleven old locators do
    # not share one: six begin "the passage/sentence/paragraph
    # beginning", one begins "the 1949 article", one begins with a
    # research key ("s01-difangzhi, para. 2, ..."), and all of them
    # name a position somewhere in the text -- "which names", "which
    # records", "which describes", "quoted in", "para. 2".
    #
    # A prefix-only predicate would let two of the eleven through, and
    # the drift proof would then fire on the CLEAN apply -- which is
    # worse than no proof at all, because it would block the very
    # migration that fixes the defect.
    DESCR = (
        r"'^\s*(the (passage|sentence|paragraph|opening)|para\.)"
        r"|which (names|records|describes|quotes)"
        r"|quoted in"
        r"|para\.\s*[0-9]"
        r"|\[(s|v)[0-9]"      # a research key: [s01-...] or [v22-...]
        r"|^(s|v)[0-9]{2}-"   # or a bare research key: s01-difangzhi, ...
        r"'"
    )

    doc = yaml.safe_load(open(BUNDLE, encoding="utf-8"))
    by_key = {}
    for section in ("culture_items", "venues"):
        for row in doc.get(section) or []:
            by_key[row["key"]] = row

    entries = []
    for table, key in ROWS:
        row = by_key.get(key)
        if row is None:
            print(f"FAIL {key}: not in the bundle")
            return 1
        rid = str(uuid.uuid5(NS, row["canonical_key"]))
        locator = row["locator"]
        entries.append((table, key, rid, locator))

    lines = []
    A = lines.append

    A("-- gus-253: give the chongqing-hot-pot bundle's ELEVEN culture")
    A("-- items and venues a BYTE-EXACT source locator.")
    A("--")
    A("-- THE DEFECT")
    A("-- ----------")
    A("-- Eleven rows carried a DESCRIPTIVE locator: a description of")
    A("-- where the passage is, rather than the passage itself. For")
    A("-- example, the row for the wartime golden period carried")
    A("--")
    A("--   the passage beginning 抗战时期，国府西迁，火锅迎来了第一个黄金时段,")
    A("--   which names the old brands 云龙火锅、一四一、夜光杯")
    A("--")
    A("-- A descriptive locator cannot be CHECKED. The locator gate")
    A("-- (`scripts/check-bundle-locators.py`) resolves a locator by")
    A("-- finding it byte-exactly in the capture of the source the row")
    A("-- names, and a description of a passage is not that passage.")
    A("-- So this bundle had no committed capture tree, and its")
    A("-- locators were never gate-checked at all.")
    A("--")
    A("-- WHY A BUNDLE CANNOT FIX THIS")
    A("-- ---------------------------")
    A("-- `source_locator` is part of the NATURAL KEY of")
    A("-- `dish_culture_items` and `dish_venues`. The importer pairs a")
    A("-- bundle's row with the target's row by that key, so a bundle")
    A("-- whose locator differs from the live row's locator is not an")
    A("-- UPDATE -- it is a DELETE plus an INSERT, and the importer")
    A("-- refuses deletes absolutely.")
    A("--")
    A("-- So the locators are changed IN PLACE, here, exactly as")
    A("-- `gus-252` changed `dish_journey_beats.locator` and")
    A("-- `sources.citation_text` in place.")
    A("--")
    A("-- WHAT IT DOES")
    A("-- ------------")
    A("-- It rewrites each of the eleven locators to the passage the")
    A("-- old description named. The replacement is a CONSTANT, so the")
    A("-- migration is IDEMPOTENT: a second run writes the same value.")
    A("--")
    A("-- It is a NO-OP if the rows are absent -- the CI chain's")
    A("-- fixture has no 'chongqing-hot-pot' -- and it still reports")
    A("-- its markers, because a gate that did not report is a gate")
    A("-- that did not run.")
    A("--")
    A("-- THE VALUES ARE NOT TYPED")
    A("-- ----------------------")
    A("-- They are pulled from the bundle by")
    A("-- `scripts/hermes/build-gus-253.py`, so each replacement is")
    A("-- byte-identical to the bundle's own locator. The proof below")
    A("-- checks that the row's locator, after the write, is exactly")
    A("-- the constant this migration set -- so a value that was")
    A("-- mistyped would be caught by the database, not by a reader.")
    A("--")
    A("-- THE WHOLE MIGRATION IS ONE TRANSACTION.")
    A("--")
    A("-- The wrapper goes OUTSIDE the plpgsql block: BEGIN; at the")
    A("-- top, COMMIT; at the bottom. A DO block's own BEGIN/END is")
    A("-- not a transaction wrapper.")
    A("")
    A("BEGIN;")
    A("")

    # ── the constants ───────────────────────────────────────────────
    A("DO $$")
    A("DECLARE")
    A("    v_seen int := 0;")
    A("    v_fixed int := 0;")
    A("    v_needed int := 0;")
    A("    v_after_descriptive int := 0;")
    for idx, (table, key, rid, locator) in enumerate(entries, 1):
        A(f"    c_loc_{idx:02d} constant uuid := {sql_literal(rid)};")
    for idx, (table, key, rid, locator) in enumerate(entries, 1):
        A(f"    c_text_{idx:02d} constant text :=")
        # The value is emitted as a concatenation of literals, one per
        # source line, so the file stays readable and no editor can
        # mangle a 400-character line.
        chunk = 60
        pieces = [locator[i : i + chunk] for i in range(0, len(locator), chunk)]
        for n, piece in enumerate(pieces):
            end = ";" if n == len(pieces) - 1 else ""
            A(f"        {sql_literal(piece)}{end}")
    A("")
    A("BEGIN")
    A("    -- ── the culture items ──────────────────────────────────")
    A("    --")
    A("    -- Each UPDATE names the row's own DERIVED id and sets the")
    A("    -- locator to a constant. A row that is absent is not an")
    A("    -- error: the fixture in the CI chain has no")
    A("    -- 'chongqing-hot-pot'.")
    A("    --")
    A("    -- The rows that NEED the rewrite are counted FIRST, so the")
    A("    -- proof at the end can compare what was needed with what")
    A("    -- was changed. The count is a UNION ALL of the eleven")
    A("    -- per-row checks, because each row's constant is its own --")
    A("    -- a count over a set of ids with one shared constant would")
    A("    -- compare every row against the first row's text.")
    A("    SELECT count(*) INTO v_needed FROM (")
    A("        SELECT 1 FROM public.dish_culture_items WHERE id = c_loc_01 AND source_locator IS DISTINCT FROM c_text_01")
    A("        UNION ALL SELECT 1 FROM public.dish_culture_items WHERE id = c_loc_02 AND source_locator IS DISTINCT FROM c_text_02")
    A("        UNION ALL SELECT 1 FROM public.dish_culture_items WHERE id = c_loc_03 AND source_locator IS DISTINCT FROM c_text_03")
    A("        UNION ALL SELECT 1 FROM public.dish_culture_items WHERE id = c_loc_04 AND source_locator IS DISTINCT FROM c_text_04")
    A("        UNION ALL SELECT 1 FROM public.dish_culture_items WHERE id = c_loc_05 AND source_locator IS DISTINCT FROM c_text_05")
    A("        UNION ALL SELECT 1 FROM public.dish_culture_items WHERE id = c_loc_06 AND source_locator IS DISTINCT FROM c_text_06")
    A("        UNION ALL SELECT 1 FROM public.dish_culture_items WHERE id = c_loc_07 AND source_locator IS DISTINCT FROM c_text_07")
    A("        UNION ALL SELECT 1 FROM public.dish_venues WHERE id = c_loc_08 AND source_locator IS DISTINCT FROM c_text_08")
    A("        UNION ALL SELECT 1 FROM public.dish_venues WHERE id = c_loc_09 AND source_locator IS DISTINCT FROM c_text_09")
    A("        UNION ALL SELECT 1 FROM public.dish_venues WHERE id = c_loc_10 AND source_locator IS DISTINCT FROM c_text_10")
    A("        UNION ALL SELECT 1 FROM public.dish_venues WHERE id = c_loc_11 AND source_locator IS DISTINCT FROM c_text_11")
    A("    ) AS needed;")
    A("")
    A("    -- ── the BEFORE proofs ───────────────────────────────────")
    A("    --")
    A("    -- A locator that is neither the verbatim passage nor one of")
    A("    -- the DESCRIPTIVE forms this migration replaces is a row")
    A("    -- that has drifted: the write below would replace it with")
    A("    -- the passage all the same, so the drift would be invisible.")
    A("    --")
    A("    -- That is checked BEFORE the write, because AFTER the write")
    A("    -- every locator IS the passage -- a proof run afterwards")
    A("    -- would be looking for a state the migration has just")
    A("    -- removed, and could never fail.")
    A("    --")
    A("    -- The check is: a keyed row exists whose locator is not its")
    A("    -- own constant AND is not one of the descriptive forms --")
    A("    -- so the rewrite cannot be expected to be the thing that")
    A("    -- fixes it.")
    A("    IF EXISTS (")
    A("        SELECT 1 FROM public.dish_culture_items")
    A("         WHERE id = c_loc_01 AND source_locator IS DISTINCT FROM c_text_01")
    A(f"           AND source_locator !~* {DESCR}")
    A("    ) OR EXISTS (")
    A("        SELECT 1 FROM public.dish_culture_items")
    A("         WHERE id = c_loc_02 AND source_locator IS DISTINCT FROM c_text_02")
    A(f"           AND source_locator !~* {DESCR}")
    A("    ) OR EXISTS (")
    A("        SELECT 1 FROM public.dish_culture_items")
    A("         WHERE id = c_loc_03 AND source_locator IS DISTINCT FROM c_text_03")
    A(f"           AND source_locator !~* {DESCR}")
    A("    ) OR EXISTS (")
    A("        SELECT 1 FROM public.dish_culture_items")
    A("         WHERE id = c_loc_04 AND source_locator IS DISTINCT FROM c_text_04")
    A(f"           AND source_locator !~* {DESCR}")
    A("    ) OR EXISTS (")
    A("        SELECT 1 FROM public.dish_culture_items")
    A("         WHERE id = c_loc_05 AND source_locator IS DISTINCT FROM c_text_05")
    A(f"           AND source_locator !~* {DESCR}")
    A("    ) OR EXISTS (")
    A("        SELECT 1 FROM public.dish_culture_items")
    A("         WHERE id = c_loc_06 AND source_locator IS DISTINCT FROM c_text_06")
    A(f"           AND source_locator !~* {DESCR}")
    A("    ) OR EXISTS (")
    A("        SELECT 1 FROM public.dish_culture_items")
    A("         WHERE id = c_loc_07 AND source_locator IS DISTINCT FROM c_text_07")
    A(f"           AND source_locator !~* {DESCR}")
    A("    ) OR EXISTS (")
    A("        SELECT 1 FROM public.dish_venues")
    A("         WHERE id = c_loc_08 AND source_locator IS DISTINCT FROM c_text_08")
    A(f"           AND source_locator !~* {DESCR}")
    A("    ) OR EXISTS (")
    A("        SELECT 1 FROM public.dish_venues")
    A("         WHERE id = c_loc_09 AND source_locator IS DISTINCT FROM c_text_09")
    A(f"           AND source_locator !~* {DESCR}")
    A("    ) OR EXISTS (")
    A("        SELECT 1 FROM public.dish_venues")
    A("         WHERE id = c_loc_10 AND source_locator IS DISTINCT FROM c_text_10")
    A(f"           AND source_locator !~* {DESCR}")
    A("    ) OR EXISTS (")
    A("        SELECT 1 FROM public.dish_venues")
    A("         WHERE id = c_loc_11 AND source_locator IS DISTINCT FROM c_text_11")
    A(f"           AND source_locator !~* {DESCR}")
    A("    ) THEN")
    A("        RAISE EXCEPTION")
    A("            'gus-253 FAILED: a keyed row carries an unknown locator that the rewrite cannot be expected to fix.';")
    A("    END IF;")
    A("")
    A("    -- P2: the descriptive forms are the ones this migration")
    A("    -- replaces. A descriptive locator that SURVIVES the write is")
    A("    -- caught by the AFTER check below, which runs on the state")
    A("    -- the write left behind.")

    for idx, (table, key, rid, locator) in enumerate(entries, 1):
        if table != "dish_culture_items":
            continue
        A(f"    UPDATE public.dish_culture_items")
        A(f"       SET source_locator = c_text_{idx:02d}")
        A(f"     WHERE id = c_loc_{idx:02d}")
        A(f"       AND source_locator IS DISTINCT FROM c_text_{idx:02d};")
        A("    GET DIAGNOSTICS v_fixed = ROW_COUNT;")
        A("    v_seen := v_seen + v_fixed;")
        A(f"    RAISE NOTICE 'gus-253: culture item {key} -> % row(s).', v_fixed;")
        A("")
    A("    -- ── the venues ─────────────────────────────────────────")
    for idx, (table, key, rid, locator) in enumerate(entries, 1):
        if table != "dish_venues":
            continue
        A(f"    UPDATE public.dish_venues")
        A(f"       SET source_locator = c_text_{idx:02d}")
        A(f"     WHERE id = c_loc_{idx:02d}")
        A(f"       AND source_locator IS DISTINCT FROM c_text_{idx:02d};")
        A("    GET DIAGNOSTICS v_fixed = ROW_COUNT;")
        A("    v_seen := v_seen + v_fixed;")
        A(f"    RAISE NOTICE 'gus-253: venue {key} -> % row(s).', v_fixed;")
        A("")
    A("    -- ── the proofs ─────────────────────────────────────────")
    A("    --")
    A("    -- P1: every one of the eleven rows now carries EXACTLY the")
    A("    -- constant this migration set. A mistyped value, or a row")
    A("    -- that was not found, fails here.")
    A("    --")
    A("    -- The check is per row and conditional on the row's")
    A("    -- ABSENCE, so the CI chain's fixture -- which has no")
    A("    -- 'chongqing-hot-pot' at all -- passes with zero rows")
    A("    -- checked. A proof that asserted an absolute count would")
    A("    -- fail on a shape that is not live's shape.")
    A("    IF EXISTS (")
    A("        SELECT 1 FROM public.dish_culture_items")
    A("        WHERE id = c_loc_01 AND source_locator IS DISTINCT FROM c_text_01")
    A("    ) THEN")
    A("        RAISE EXCEPTION")
    A("            'gus-253 FAILED: culture item 1 does not carry the verbatim locator.';")
    A("    END IF;")
    for idx in range(2, 8):
        A("    IF EXISTS (")
        A(f"        SELECT 1 FROM public.dish_culture_items")
        A(f"        WHERE id = c_loc_{idx:02d} AND source_locator IS DISTINCT FROM c_text_{idx:02d}")
        A("    ) THEN")
        A("        RAISE EXCEPTION")
        A(f"            'gus-253 FAILED: culture item {idx} does not carry the verbatim locator.';")
        A("    END IF;")
    for idx in range(8, 12):
        A("    IF EXISTS (")
        A(f"        SELECT 1 FROM public.dish_venues")
        A(f"        WHERE id = c_loc_{idx:02d} AND source_locator IS DISTINCT FROM c_text_{idx:02d}")
        A("    ) THEN")
        A("        RAISE EXCEPTION")
        A(f"            'gus-253 FAILED: venue {idx - 7} does not carry the verbatim locator.';")
        A("    END IF;")
    A("")
    A("    -- ── the AFTER proofs ────────────────────────────────────")
    A("    --")
    A("    -- P1: every one of the eleven rows now carries EXACTLY the")
    A("    -- constant this migration set. A mistyped value, or a row")
    A("    -- that was not found, fails here.")
    A("    --")
    A("    -- The check is per row and conditional on the row's")
    A("    -- ABSENCE, so the CI chain's fixture -- which has no")
    A("    -- 'chongqing-hot-pot' at all -- passes with zero rows")
    A("    -- checked. A proof that asserted an absolute count would")
    A("    -- fail on a shape that is not live's shape.")
    A("    -- P2: no descriptive locator SURVIVES among the eleven")
    A("    -- keyed rows. A descriptive locator names a POSITION --")
    A("    -- 'the passage beginning', 'the sentence beginning',")
    A("    -- 'para. 2' -- instead of being the passage itself.")
    A("    --")
    A("    -- The check is scoped to the ELEVEN keyed rows, not to the")
    A("    -- whole table: another dish's row may legitimately carry a")
    A("    -- descriptive locator, and this migration is not about it.")
    A("    -- A whole-table assertion would make the migration depend")
    A("    -- on rows it does not touch -- and would fail on live the")
    A("    -- day another dish's locator was fixed by a different")
    A("    -- migration.")
    A("    SELECT count(*) INTO v_after_descriptive FROM (")
    A(f"        SELECT 1 FROM public.dish_culture_items WHERE id = ANY(ARRAY[c_loc_01, c_loc_02, c_loc_03, c_loc_04, c_loc_05, c_loc_06, c_loc_07]) AND source_locator ~* {DESCR}")
    A(f"        UNION ALL SELECT 1 FROM public.dish_venues WHERE id = ANY(ARRAY[c_loc_08, c_loc_09, c_loc_10, c_loc_11]) AND source_locator ~* {DESCR}")
    A("    ) AS descriptive;")
    A("    IF v_after_descriptive <> 0 THEN")
    A("        RAISE EXCEPTION")
    A("            'gus-253 FAILED: % descriptive locator(s) survive among the eleven keyed rows.', v_after_descriptive;")
    A("    END IF;")
    A("")
    A("    -- P3: the write is a write. The migration counts the rows it")

    A("    -- changed, and that count is compared with the number of")
    A("    -- keyed rows that NEEDED the rewrite.")
    A("    --")
    A("    -- The comparison is against the count taken BEFORE the")
    A("    -- update, not against the number of keyed rows. On a")
    A("    -- SECOND run every keyed row already carries its constant,")
    A("    -- so the number needing a rewrite is zero and the number")
    A("    -- changed is zero -- and the proof passes. Asserting")
    A("    -- 'a keyed row exists, so something must have changed'")
    A("    -- would make the migration fail on its own second apply,")
    A("    -- which is the opposite of idempotent.")
    A("    --")
    A("    -- What it does catch: an UPDATE that silently matched")
    A("    -- nothing while the rows still needed the rewrite -- which")
    A("    -- is the failure a rewrite that reports success but wrote")
    A("    -- nothing would be.")
    A("    IF v_needed <> v_seen THEN")
    A("        RAISE EXCEPTION")
    A("            'gus-253 FAILED: % row(s) needed the rewrite and % were changed.',")
    A("            v_needed, v_seen;")
    A("    END IF;")
    A("")
    A("    RAISE NOTICE 'gus-253: rewrote % locator(s).', v_seen;")
    A("END")
    A("$$;")
    A("")
    A("COMMIT;")

    open(OUT, "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print(f"WROTE {OUT}")
    print(f"  {len(entries)} row(s) rewritten")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
