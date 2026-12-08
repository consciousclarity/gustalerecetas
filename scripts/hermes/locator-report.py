#!/usr/bin/env python3
"""List every practice note's locator and whether it resolves in its capture.

A DIFFERENT report from `scripts/check-bundle-locators.py`: that one
gates, this one EXPLAINS. When a locator fails, this prints the source
it names, the capture tree it looked in, and the NEAREST text in that
capture -- so the failure can be fixed from the report instead of by
guessing.

It reads the PARSED bundle (never the bundle's text), so a locator is
paired with the source it actually names.
"""
from __future__ import annotations

import argparse
import difflib
import importlib.util
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import yaml  # noqa: E402

# `normalise` is the gate's own four-artefact folding, so this helper
# resolves a locator EXACTLY as the gate does. The gate lives in
# `scripts/` with a DASH in its name, so it is loaded by path.
_GATE = os.path.join(
    os.path.dirname(os.path.abspath(__file__)), "..", "check-bundle-locators.py"
)
_spec = importlib.util.spec_from_file_location("_gustale_locator_gate", _GATE)
assert _spec and _spec.loader
_gate = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_gate)
normalise = _gate.normalise


def resolve(locator: str, capture: str) -> tuple[bool, str]:
    """Is this locator present in this capture?  Returns (resolved, how)."""
    haystack = normalise(capture)
    needle = normalise(locator)
    if not needle:
        return False, "the locator is empty"
    if needle in haystack:
        return True, "exact"
    # A truncated quotation: the locator is a prefix of the capture.
    if haystack.startswith(needle):
        return True, "prefix"
    return False, "not found"


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--bundle", required=True)
    ap.add_argument("--research", required=True)
    ap.add_argument("--section", default="practice_notes")
    ap.add_argument("--only-failing", action="store_true")
    args = ap.parse_args()

    data = yaml.safe_load(open(args.bundle, encoding="utf-8"))
    notes = data.get(args.section) or []
    if not notes:
        print(f"the bundle declares no {args.section}")
        return 0

    captures: dict[str, str] = {}
    for name in os.listdir(args.research):
        if name.endswith(".txt"):
            captures[name[:-4]] = open(
                os.path.join(args.research, name), encoding="utf-8", errors="replace"
            ).read()

    bad = 0
    for note in notes:
        source = note.get("source")
        locator = note.get("locator") or ""
        capture = captures.get(source)
        if capture is None:
            ok, how = False, f"no capture named {source}.txt in {args.research}"
        else:
            ok, how = resolve(locator, capture)
        if not ok:
            bad += 1
        if args.only_failing and ok:
            continue
        mark = "ok  " if ok else "FAIL"
        print(f"{mark} {note.get('key')}")
        print(f"       kind={note.get('kind')} source={source} ({how})")
        if not ok:
            print(f"       locator: {locator[:200]}")
            if capture:
                norm = normalise(capture)
                head = normalise(locator)[:60]
                close = difflib.get_close_matches(head, norm.split(". "), n=2, cutoff=0.4)
                for c in close:
                    print(f"       nearest: {c[:200]}")

    print(f"\n{len(notes) - bad}/{len(notes)} locator(s) resolve in their own capture")
    return 1 if bad else 0


if __name__ == "__main__":
    raise SystemExit(main())
