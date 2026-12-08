#!/usr/bin/env python3
"""Repair the 11 pre-existing descriptive locators in the Chongqing bundle.

THE PROBLEM
-----------
Eleven rows in `docs/bundles/chongqing-hot-pot.depth.yaml` -- seven
`culture_items` and four `venues` -- carry a DESCRIPTIVE locator:
"the passage beginning 抗战时期，国府西迁，火锅迎来了第一个黄金时段",
"the sentence beginning 直到抗战时期..." and so on.

A descriptive locator says WHERE the passage is. A byte-exact locator
IS the passage. The locator gate wants the second kind, and it fails on
the first -- which is why this bundle has never had a committed
capture tree: there was nothing to check the locators against.

THE FIX
-------
Every one of the eleven descriptive locators names a passage that the
committed capture tree now contains verbatim. So the repair is to
replace the description with the actual bytes of the passage it named.

This is NOT a substitution of a different passage. Each repair is
checked twice: the replacement must (a) resolve byte-exactly in the
capture of the source the row already names, and (b) CONTAIN the
fragments that the old descriptive locator named. A repair that
resolved but did not contain those fragments would be a different
passage wearing the old one's name, and it would be rejected.

WHY IT MATTERS
--------------
These rows are already LIVE. Their reader-facing text does not change;
only the locator does, and a locator is not reader-facing. So the
repair must produce ZERO deltas against live -- which is exactly what
the rehearsal proves.

The old descriptive locator is kept in a comment on the repaired row,
so the reason the row exists stays legible.
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import os
import re
import sys

WT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(WT, "scripts"))
_spec = importlib.util.spec_from_file_location(
    "gate", os.path.join(WT, "scripts/check-bundle-locators.py")
)
gate = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gate)

CANDS = "/home/alex/.hermes/cache/scratch/chq_candidates.json"
CAPTURES = os.path.join(WT, "docs/research-pilot-phase5/chongqing-hot-pot-captures")

# row key -> (candidate id, fragments the OLD locator named)
REPAIRS = {
    "ci-01-occasion-chongqing-city-1937-1945": ("F02", ("云龙火锅", "一四一", "夜光杯")),
    "ci-02-serving-chongqing-city-2015-source-pub": ("C02", ("附属重庆火锅的味碟也很多", "蒜泥、蛋清")),
    "ci-03-serving-chongqing-city-a-wartime-newsp": ("B05", ("牛腹内的", "又脆又有味")),
    "ci-04-serving-chongqing-city-the-stall-and-t": ("F02", ("赤铜小锅", "食客自行配合")),
    "ci-05-serving-chongqing-the-wharf-and-the-ba": ("A06", ("围炉而坐", "其乐融融")),
    "ci-06-serving-chongqing-the-wharf-and-the-st": ("C03", ("自选一格", "拈起碟里的生片")),
    "ci-07-serving-chongqing-jiaochangba-open-gro": ("B03", ("八格", "每一个人占一格")),
    "v-01-long-standing": ("E02", ("地下之城老火锅", "清凉天地")),
    "v-02-early-recorded": ("C05", ("马姓老妪", "较场口")),
    "v-03-credited-with": ("D01", ("火锅博物馆", "九龙坡")),
    "v-04-credited-with": ("A08", ("清朝道光年间", "雏形")),
}


def yaml_quote(value: str) -> str:
    """Quote a string for YAML, BY CONSTRUCTION.

    The closing quote is added by the builder, never by hand. A
    hand-quoted Chinese string loses or gains a character without
    anything noticing, and a locator that differs from the verified
    bytes by one character is a bundle the importer refuses.
    """
    import json

    return json.dumps(value, ensure_ascii=False)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument(
        "--bundle",
        default=os.path.join(WT, "docs/bundles/chongqing-hot-pot.depth.yaml"),
    )
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()

    cands = {c["id"]: c for c in json.load(open(CANDS, encoding="utf-8"))}
    caps = {
        n[:-4]: open(os.path.join(CAPTURES, n), encoding="utf-8").read()
        for n in os.listdir(CAPTURES)
        if n.endswith(".txt")
    }

    # ── VERIFY EVERY REPAIR BEFORE TOUCHING THE FILE ─────────────────
    plan = {}
    for row_key, (cid, frags) in REPAIRS.items():
        c = cands[cid]
        loc = c["locator_recommended"]
        cap = caps.get(c["key"])
        if cap is None:
            print(f"FAIL {row_key}: no capture for {c['key']}")
            return 1
        good, how = gate.resolve(loc, cap)
        if not good:
            print(f"FAIL {row_key}: the quote does not resolve ({how})")
            return 1
        missing = [f for f in frags if f not in loc]
        if missing:
            print(f"FAIL {row_key}: the quote does not contain {missing}")
            return 1
        plan[row_key] = loc
        print(f"ok   {row_key:46s} <- {cid} {c['key']}")

    if not args.write:
        print(f"\n{len(plan)} repair(s) verified; --write not given")
        return 0

    # ── APPLY: replace the locator LINE only ──────────────────────────
    #
    # The bundle's locator values are written one per line as
    # `    locator: "..."`. Only that line is rewritten. Every other
    # byte of the file -- including the 29 lines of hand-written
    # commentary and the long wrapped scalars -- is left exactly as
    # it was.
    raw = open(args.bundle, encoding="utf-8").read()
    lines = raw.split("\n")

    # Map each row key to the index of its locator line.
    #
    # The locator line is the one whose value is a QUOTED STRING. A
    # comment line also begins with `locator:` once the repair has run
    # once, and matching it would rewrite the comment instead of the
    # locator -- which is how a second run corrupts the file. So the
    # value must be a quote, and a line whose first non-space character
    # is `#` is never a mapping line.
    locator_idx = {}
    current = None
    for i, ln in enumerate(lines):
        stripped = ln.lstrip()
        if stripped.startswith("#"):
            continue
        m = re.match(r"\s*-?\s*key:\s*(\S+)\s*$", ln)
        if m:
            current = m.group(1).strip("\"'")
        # The value must be a quoted string: `locator: "..."`.
        if re.match(r'\s*locator:\s*"', ln) and current:
            locator_idx.setdefault(current, i)

    applied = 0
    # Collect the edits FIRST, then apply them from the END of the file
    # backwards. Inserting a comment line shifts every later index, so
    # editing in place while iterating would repair the first row and
    # then rewrite the second row's COMMENT instead of its locator.
    edits = []
    skipped = 0
    for row_key, loc in plan.items():
        idx = locator_idx.get(row_key)
        if idx is None:
            print(f"FAIL {row_key}: no locator line found")
            return 1
        old = lines[idx]
        m = re.match(r"^(\s*)(locator:\s*)(.*)$", old)
        if not m:
            print(f"FAIL {row_key}: the locator line does not match: {old[:60]!r}")
            return 1
        # A row that ALREADY carries the repaired quote is left alone.
        # Without this the script is not idempotent: a second run would
        # find the verbatim quote where the description used to be and
        # add a second comment block describing the verbatim quote.
        if old.strip() == f"locator: {yaml_quote(loc)}":
            skipped += 1
            continue
        # The TRUE indent is the whitespace alone. Group 2 is the key
        # and its trailing space -- using it as an indent would put the
        # word `locator:` in front of every comment line, and the file
        # would carry eleven comment lines that look like mapping
        # lines to YAML and to every reader after it.
        indent = m.group(1)
        # Keep the old description in a comment so the reason the row
        # exists stays legible to the next reader.
        #
        # The comment must be a PURE comment line -- it must not be
        # `locator: # ...`, because that is still a mapping line as far
        # as YAML is concerned, and a second run of this script (or
        # any reader scanning for `locator:` lines) would take it for
        # the row's locator. So the comment starts with the hash and
        # the word `locator` appears only after it.
        comment = (
            f"{indent}# formerly described as:"
            f"\n{indent}#   {old.strip()[len('locator:'):].strip()[:180]}"
        )
        edits.append((idx, comment, f"{indent}locator: {yaml_quote(loc)}"))
    for idx, comment, new_line in sorted(edits, key=lambda e: -e[0]):
        lines[idx] = new_line
        lines.insert(idx, comment)
        applied += 1

    open(args.bundle, "w", encoding="utf-8").write("\n".join(lines))
    print(f"\nAPPLIED {applied} locator repair(s), skipped {skipped} already repaired")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
