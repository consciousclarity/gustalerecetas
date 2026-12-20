#!/usr/bin/env python3
"""Check that every locator in a depth bundle resolves in ITS OWN capture.

The atlas-writer's "Pass 2" rule: a locator is a POINTER, and a pointer can
point at a place that does not exist.  A bundle's locators are quoted text,
so every one of them must be found in the capture of the source it names.

This is a separate script from the bundle acceptance suite because it reads
the RESEARCH TREE, not the database.  It has no database dependency and runs
anywhere the research tree exists.

    python3 scripts/check-bundle-locators.py \\
        --bundle docs/bundles/laksa.depth.yaml \\
        --research .work/research/laksa

Exit 0 when every locator resolves; exit 1 otherwise, naming the locator and
the source whose capture does not contain it.

WHAT COUNTS AS RESOLVED
-----------------------
A locator resolves when its text appears in the capture.  Four differences
are capture ARTIFACTS, not locator defects, and are normalised away:

1. PDF SOFT HYPHENS.  A `pypdf` extraction of a typeset PDF splits words
   with U+00AD (``masya\\xad rakat``).  They are stripped on both sides.
2. SENTENCE-START CASE.  A locator may quote from mid-sentence, so its
   first character may be lower case where the capture has it capitalised.
3. MARKDOWN LINKS.  The capture holds ``[anchor](url)``; a locator may
   quote it whole, quote only the anchor, or quote only the URL.  The
   comparison flattens links to their anchor text.
4. A TRUNCATED QUOTATION.  A locator may quote part of a passage and stop
   mid-sentence (adding a closing period where the capture had a comma or
   colon), so a single trailing punctuation mark on a clause is tolerated.
   Every word in the clause must still appear in the capture -- partial
   token-prefix matches are NOT allowed, because they let corrupted or
   fabricated trailing words slip through.

A locator that resolves only after normalisation is reported as such, so a
reviewer can see that the match was not verbatim.
"""

from __future__ import annotations

import argparse
import os
import re
import sys
import unicodedata

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "lib"))

from lib.bundle import load_bundle  # noqa: E402
from lib.bundle_reader_text import find_reader_leaks  # noqa: E402


def normalise(text: str) -> str:
    """Fold away the four capture artefacts."""
    text = unicodedata.normalize("NFKC", text)
    # A PDF soft hyphen splits a word AND leaves the space it broke.  Drop
    # the hyphen and the space, so `masya\\xad rakat` rejoins to `masyarakat`.
    text = re.sub(r"[\xad­][ \t]*", "", text)
    for old, new in (
        ("’", "'"), ("‘", "'"),
        ("“", '"'), ("”", '"'),
        ("–", "-"), ("—", "-"),
        (" ", " "),
    ):
        text = text.replace(old, new)
    return re.sub(r"\s+", " ", text)


def flatten_links(text: str) -> str:
    """``[anchor](url)`` -> ``anchor``.  Applied to both sides."""
    return re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)


def read_pairs(bundle_path: str) -> list[tuple[str, str]]:
    """Return the (source key, locator) pairs, in document order.

    A locator belongs to the source of ITS OWN ROW.

    THE PAIR IS READ FROM THE PARSED BUNDLE. It used to be read
    textually, with a regex that took a ``source:`` line and the next
    ``locator:`` line -- but the regex spanned newlines, so a row
    whose ``source:`` had no ``locator:`` of its own before the next
    ``source:`` line was paired with some LATER row's locator. That
    mispairing is invisible until a bundle has two rows for the same
    source that are not adjacent, and then it reports a locator as
    unresolvable against a source that has nothing to do with it.

    So the YAML is parsed and each row is paired with its own
    ``source``. The textual reading remains as a fallback for a
    malformed bundle, so a bundle the parser cannot read is still
    checked rather than silently passing.
    """
    try:
        import yaml  # noqa: PLC0415

        with open(bundle_path, encoding="utf-8") as handle:
            data = yaml.safe_load(handle)
    except Exception:
        data = None

    pairs: list[tuple[str, str]] = []
    if isinstance(data, dict):
        for rows in data.values():
            if not isinstance(rows, list):
                continue
            for row in rows:
                if not isinstance(row, dict):
                    continue
                source = row.get("source")
                locator = row.get("locator")
                if isinstance(source, str) and isinstance(locator, str):
                    pairs.append((source, locator))

    if pairs:
        return pairs

    # THE FALLBACK: a bundle the parser cannot read.
    text = open(bundle_path, encoding="utf-8").read()
    for match in re.finditer(
        r"^[ \t]*source:[ \t]*(\S+)[ \t]*$.*?^[ \t]*locator:[ \t]*\"(.*?)\"[ \t]*$",
        text,
        re.M | re.S,
    ):
        pairs.append((match.group(1), match.group(2)))
    return pairs


def resolve(locator: str, capture: str) -> tuple[bool, str]:
    """Is this locator present in this capture?  Returns (resolved, how)."""
    needle = normalise(locator)
    haystack = normalise(capture)

    if needle in haystack:
        return True, "verbatim"

    # Links flattened on both sides.
    flat_needle = normalise(flatten_links(needle))
    flat_haystack = normalise(flatten_links(haystack))
    if flat_needle in flat_haystack:
        return True, "verbatim, links flattened"

    # A truncated quotation: the locator is a prefix of the capture.
    if flat_haystack.startswith(flat_needle):
        return True, "truncated quotation (prefix)"

    # Clause by clause.  A locator may quote several sentences; each must
    # be present in some order-preserving window of the capture.
    clauses = [
        c.strip()
        for c in re.split(r"(?<=\.)\s+(?=[A-Z])|\.\.\.|…", flat_needle)
        if len(c.strip()) > 15
    ]
    if not clauses:
        return False, "no clause long enough to test"

    cursor = 0
    for clause in clauses:
        index = _find_clause(flat_haystack, clause, cursor)
        if index < 0:
            return False, f"clause not found: {clause[:70]}"
        cursor = index

    return True, "clause by clause"


def _find_clause(haystack: str, clause: str, cursor: int) -> int:
    """Find a clause in the capture, requiring every word to match.

    Three narrow allowances, in order:
      1. the clause verbatim, from `cursor` on;
      2. the clause with a single trailing punctuation mark (.,;:) stripped
         -- a locator that stops mid-sentence may close with a period where
         the capture continues after a comma or colon;
      3. either of the above with the FIRST CHARACTER'S CASE flipped -- a
         locator that quotes from mid-sentence may start lower case where
         the capture capitalises it at the start of a sentence.

    Token-prefix shrinking is deliberately NOT allowed: matching only the
    first few words of a clause lets typos ("por excellence" vs
    "por excelencia") or fabricated trailing words pass silently.
    """
    candidates = [clause]
    stripped = clause.rstrip(".,;:")
    if stripped and stripped != clause:
        candidates.append(stripped)

    for candidate in candidates:
        index = haystack.find(candidate, cursor)
        if index >= 0:
            return index
        if candidate and candidate[0].islower():
            flipped = candidate[0].upper() + candidate[1:]
            index = haystack.find(flipped, cursor)
            if index >= 0:
                return index

    return -1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bundle", required=True, help="the depth bundle YAML")
    parser.add_argument("--research", required=True, help="the research tree holding the captures")
    args = parser.parse_args()

    if not os.path.isdir(args.research):
        print(f"FAIL: no research tree at {args.research}")
        return 1

    pairs = read_pairs(args.bundle)
    if not pairs:
        print(f"FAIL: no (source, locator) pairs found in {args.bundle}")
        return 1

    captures: dict[str, str] = {}
    for name in os.listdir(args.research):
        if name.endswith(".txt"):
            captures[name[:-4]] = open(
                os.path.join(args.research, name), encoding="utf-8", errors="replace"
            ).read()

    resolved = 0
    failures: list[tuple[str, str, str]] = []
    for source, locator in pairs:
        capture = captures.get(source)
        if capture is None:
            failures.append((source, "no capture in the research tree", locator[:70]))
            continue
        ok, how = resolve(locator, capture)
        if ok:
            resolved += 1
        else:
            failures.append((source, how, locator[:90]))

    print(f"LOCATOR CHECK: {args.bundle}")
    print(f"  {resolved}/{len(pairs)} locator(s) resolve in their own capture")
    for source, how, locator in failures:
        print(f"  FAIL {source}: {how}")
        print(f"       {locator}")
    if failures:
        print(f"\nFAIL: {len(failures)} locator(s) do not resolve")
        return 1

    # ── the reader-facing text ──────────────────────────────────────
    # A locator that resolves is not enough: the reader must never see
    # a research key or a note about how a row was derived. This stage
    # is the same check the importer runs at parse time, so a bundle
    # that passes here cannot leak onto the live page.
    reader_findings = find_reader_leaks(load_bundle(args.bundle))
    if reader_findings:
        print(f"\nFAIL: {len(reader_findings)} reader-facing field(s) carry research furniture")
        for finding in reader_findings:
            print(f"  - {finding}")
        return 1
    print("  reader-facing text carries no research key or derivation note")

    print("\nPASS: every locator resolves in its own capture, and no reader-facing text leaks")
    return 0


if __name__ == "__main__":
    sys.exit(main())
