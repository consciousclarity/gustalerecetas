#!/usr/bin/env python3
"""PROVE THE FIXED LOCATOR GATE HAS TEETH.

The gate's pairing was wrong, and the fix pairs each locator with
its own row's source. The RISK of that fix is that it now accepts
things it should reject -- specifically, a locator that points at the
WRONG source.

So three bundles are built on purpose:

  1. THE MISPAIRING: a row whose `source:` is A and whose locator
     quotes B. Under the OLD gate this was the false failure; under
     the new gate it must be a REAL failure -- the quote is not in A.

  2. THE BROKEN LOCATOR: a locator whose quote is nowhere in the
     capture at all.

  3. THE GOOD BUNDLE: a locator that IS in its own capture. This one
     must PASS, or the gate has been broken in the other direction.

The verdict comes from the gate's own `resolve`, so it cannot
disagree with the gate.
"""

import importlib.util
import sys
import tempfile
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
sys.path.insert(0, f"{REPO}/scripts")

spec = importlib.util.spec_from_file_location(
    "gate", f"{REPO}/scripts/check-bundle-locators.py"
)
assert spec is not None and spec.loader is not None
gate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gate)

CAPTURE = (
    "The passage about Penang asam laksa and its sour taste from "
    "tamarind and pineapple, with fish stock.\n"
)

OTHER = (
    "Something about Singapore's creamy coconut milk curry, which is "
    "a different dish entirely.\n"
)

BUNDLE_TEMPLATE = """format_version: 1
bundle_key: teeth-test
dish:
  slug: teeth-test
sources:
  - key: alpha
    id: 11111111-1111-5111-8111-111111111111
    source_type: web
    title: "Alpha"
    url: "https://example.com/alpha"
    publisher: "Example"
    year: 2020
    language: en
    citation_text: "Alpha"
    source_class: S3
  - key: beta
    id: 22222222-2222-5222-8222-222222222222
    source_type: web
    title: "Beta"
    url: "https://example.com/beta"
    publisher: "Example"
    year: 2020
    language: en
    citation_text: "Beta"
    source_class: S3
culture_items:
  - key: the-item
    label: "The item"
    evidence_kind: reported_account
    confidence: documented
    source: {source}
    locator: "{locator}"
"""

CASES = [
    (
        "the MISPAIRING: the locator quotes beta, the source says alpha",
        "alpha",
        "Something about Singapore's creamy coconut milk curry, which is a different dish entirely.",
        False,
    ),
    (
        "the BROKEN locator: the quote is nowhere at all",
        "alpha",
        "A sentence that appears in no capture, written for this test.",
        False,
    ),
    (
        "the GOOD locator: the quote IS in its own capture",
        "alpha",
        "The passage about Penang asam laksa and its sour taste from tamarind and pineapple, with fish stock.",
        True,
    ),
]


def main():
    failures = []
    for name, source, locator, should_resolve in CASES:
        with tempfile.TemporaryDirectory() as tmp:
            bundle = Path(tmp) / "teeth.depth.yaml"
            bundle.write_text(
                BUNDLE_TEMPLATE.format(source=source, locator=locator),
                encoding="utf-8",
            )
            pairs = gate.read_pairs(str(bundle))
            if len(pairs) != 1:
                print(f"  FAIL  {name} -- the gate read {len(pairs)} pair(s), expected 1")
                failures.append(name)
                continue
            got_source, got_locator = pairs[0]
            resolved, how = gate.resolve(got_locator, CAPTURE)
            ok = resolved == should_resolve
            print(
                f"  {'ok  ' if ok else 'FAIL'}  {name}"
                f"  -> resolved={resolved} ({how[:48]})"
            )
            if not ok:
                failures.append(name)

    print("")
    if failures:
        print(f"THE FIXED GATE DOES NOT HOLD -- {len(failures)} failure(s)")
        for f in failures:
            print(f"  - {f}")
        sys.exit(1)
    print("the fixed gate HOLDS: it rejects a wrong-source locator and a "
          "broken locator, and accepts a good one")


main()
