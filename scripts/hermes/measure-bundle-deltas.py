#!/usr/bin/env python3
"""Measure a bundle's per-table deltas, WITHOUT the declaration gate.

WHY THIS EXISTS
---------------
The importer's order of checks is: parse, source tiers, editorial
checks, THE DIFF, the out-of-scope check, and only THEN the binding.
So the diff is computed BEFORE the binding is consulted -- but the
binding is what the declaration file holds, and the declaration file
is what we are trying to WRITE.

That is a chicken-and-egg: to write the declaration we need the
measured numbers, and to get the measured numbers out of the
importer we would have to pass a declaration we have not written yet.

So this harness calls the importer's OWN `build_plan` -- the same
function, the same diff, the same counts -- and prints the result
without consulting the binding at all. The numbers it prints are the
numbers an apply would make, because they come from the code that
makes them.

It is not a way around the gate: the gate still runs on the real
apply, and the declaration this script writes is the one that gate
checks. This only removes the need to write a declaration twice.
"""
from __future__ import annotations

import argparse
import json
import os
import sys

WT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(WT, "scripts"))
sys.path.insert(0, os.path.join(WT, "scripts/lib"))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("bundle")
    ap.add_argument("--db", required=True)
    ap.add_argument(
        "--table",
        action="append",
        default=None,
        help="a table to report; repeatable. Defaults to every table.",
    )
    args = ap.parse_args()

    # The importer is a SCRIPT with no `.py` extension, so the loader
    # has to be given explicitly -- `spec_from_file_location` cannot
    # guess one from a name it does not recognise as Python source.
    import importlib.machinery
    import importlib.util

    path = os.path.join(WT, "scripts/gustale-import")
    loader = importlib.machinery.SourceFileLoader("gustale_import", path)
    spec = importlib.util.spec_from_loader("gustale_import", loader)
    assert spec is not None
    imp = importlib.util.module_from_spec(spec)
    loader.exec_module(imp)

    from bundle import load_bundle  # noqa: E402

    bundle = load_bundle(args.bundle)

    os.environ.setdefault("GUSTALE_PG_CONTAINER", "gustale-test-postgres")
    os.environ.setdefault(
        "GUSTALE_SAMENESS_CATALOGUE",
        "/home/alex/projects/gustale.com/.work/catalogue/catalogue.jsonl",
    )

    # The importer's OWN connect(), so the harness uses the same
    # session the real apply would. The connection is entered the way
    # the importer enters it -- the session is not open until then.
    conn = imp.connect(args.db)
    with conn:
        diff = imp.build_plan(bundle, conn)

    counts = diff.counts
    out = {}
    for table, c in counts.items():
        if args.table and table not in args.table:
            continue
        out[table] = {
            "inserts": int(c.get("insert", 0)),
            "deletes": int(c.get("delete", 0)),
            "updates": int(c.get("update", 0)),
        }
    print(json.dumps({"bundle_key": bundle.bundle_key, "tables": out}, indent=1))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
