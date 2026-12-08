#!/usr/bin/env python3
"""Strip the research-key prefix from the bundles' `sources.citation_text`.

THE PROBLEM
-----------
Eleven source rows across the two Batch 2 bundles carry a
citation_text that begins with the research key in brackets:

    [s01-difangzhi] 【重庆非遗】重庆火锅

That prefix is an INTERNAL research artefact. It is the handle the
research pipeline used to pair a claim with its capture, and it has
no business in a reader-facing attribution. It is also a leak: the
reader-text gate rejects `sNN-...` patterns in reader-facing columns,
and `sources.citation_text` is one of them.

Live ALREADY carries the clean form. The `gus-252` migration removed
the leading `[key] ` prefix from sixty rows and kept the rest of each
citation verbatim, so live now holds:

    【重庆非遗】重庆火锅

THE DANGER OF LEAVING IT
------------------------
The importer compares the bundle's row against the row on the target
and writes the bundle's value. Leaving the prefix in the bundle would
make the apply REWRITE those eleven rows with the prefixed form --
which is (a) a reader-text leak, and (b) an UPDATE on rows that
should not change at all. The requirement is zero unexpected updates,
so the bundle has to match live.

WHY THE STRIPPED FORM IS PULLED FROM LIVE, NOT TYPED
-----------------------------------------------------
The strip is mechanical -- drop `[key] ` -- but the REMAINING text is
Thai, Chinese and English with curly quotes and em-dashes. A
hand-typed replacement is one invisible character away from being
wrong, and a citation that differs from live by one character is an
UPDATE, which is exactly what this change exists to prevent.

So the new value is read from the LIVE COPY and written verbatim. The
check afterwards is the same one that matters: the bundle's value and
live's value must be byte-identical.

READ-ONLY: the live database is only ever READ, through the local
copy of its dump. Nothing is written to any live database.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import sys
import uuid

import yaml

WT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NS = uuid.UUID("6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607")
COPY_DB = os.environ.get("GUSTALE_REHEARSAL_COPY", "gustale_batch2_copy")

BUNDLES = [
    os.path.join(WT, "docs/bundles/tom-yum.depth.yaml"),
    os.path.join(WT, "docs/bundles/chongqing-hot-pot.depth.yaml"),
]

PREFIXED = re.compile(r"^\[[^\]]+\]\s*")


def psql(sql: str) -> str:
    out = subprocess.run(
        [
            "docker", "exec", "-u", "postgres", "gustale-test-postgres",
            "psql", "-U", "postgres", "-d", COPY_DB, "-tAc", sql,
        ],
        capture_output=True,
        text=True,
        timeout=120,
    )
    return out.stdout.strip()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--write", action="store_true")
    args = ap.parse_args()

    plan = {}
    for path in BUNDLES:
        doc = yaml.safe_load(open(path, encoding="utf-8"))
        for s in doc["sources"]:
            ct = (s.get("citation_text") or "").strip()
            if not PREFIXED.match(ct):
                continue
            ck = s.get("canonical_key") or s["key"]
            sid = str(uuid.uuid5(NS, ck))
            live = psql(
                f"SELECT coalesce(citation_text,'') FROM sources WHERE id = '{sid}';"
            )
            if not live:
                print(f"FAIL {s['key']}: no live row {sid}")
                return 1
            if live == ct:
                print(f"ok   {s['key']}: already matches live")
                continue
            if live != PREFIXED.sub("", ct):
                print(f"FAIL {s['key']}: live is NOT the stripped form")
                print(f"      bundle: {ct}")
                print(f"      live  : {live}")
                return 1
            plan[(path, s["key"])] = live
            print(f"ok   {s['key']:44s} strip -> {live[:80]}")

    print(f"\n{len(plan)} row(s) to clean")
    if not args.write:
        print("(--write not given; nothing written)")
        return 0

    # ── WRITE: replace the citation_text LINE, nothing else ───────────
    #
    # The bundle is hand-maintained with long wrapped scalars and
    # hand-written commentary, so it is edited by LINE, not re-dumped:
    # a re-dump would reflow the whole file and make the diff
    # unreadable.
    import json as _json

    for path in BUNDLES:
        lines = open(path, encoding="utf-8").read().split("\n")
        current = None
        out = []
        for ln in lines:
            stripped = ln.lstrip()
            if stripped.startswith("#"):
                out.append(ln)
                continue
            m = re.match(r"\s*-?\s*key:\s*(\S+)\s*$", ln)
            if m:
                current = m.group(1).strip("\"'")
            m2 = re.match(r"^(\s*)citation_text:\s*(.*)$", ln)
            if m2 and current in {k for (p, k) in plan if p == path}:
                indent = m2.group(1)
                out.append(f"{indent}citation_text: {_json.dumps(plan[(path, current)], ensure_ascii=False)}")
                continue
            out.append(ln)
        open(path, "w", encoding="utf-8").write("\n".join(out))
        print(f"WROTE {path}")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
