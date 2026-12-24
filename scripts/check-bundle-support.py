#!/usr/bin/env python3
"""The support audit: does a row's own quote carry the whole row?

WHY THIS EXISTS
---------------
The locator gate proves that a quote EXISTS in the capture. It does not
prove that the quote SUPPORTS the text. A row that says "simmered for
2-8 hours" while its own quote says nothing about time passes the gate
and is still wrong, and the reader is told something the source never
said.

The dish method (step 5) makes this a gate:

    support audit, N/N: each quote supports the whole text of its row,
    including names, numbers and dates

WHAT THIS CHECKS
----------------
The part a machine can check honestly: every NUMBER in a row's text --
a year, a time, a quantity, a count -- must appear in that row's own
locator.

It runs only on rows whose source is in ENGLISH, because a number in an
English sentence cannot be expected in a Japanese quote.

WHAT THIS DOES NOT CHECK
------------------------
Names, dates written in words, and the general sense of a claim. Those
need a verifier who did not write the page to open the sources again,
which is the dish method's own step 5. A clean run here is a floor, not
a proof.

Usage:
    scripts/check-bundle-support.py docs/bundles/<dish>.depth.yaml

Exit codes:
    0  every checked row carries no number its own quote lacks
    1  at least one row does
    2  the bundle could not be read
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

import yaml

# The fields a reader sees on a row. A number in any of them must be in
# the row's own locator.
TEXT_FIELDS = (
    "label",
    "what_changes",
    "how_achieved",
    "what_is_perceived",
    "sensory_text",
    "instruction_text",
    "question_text",
    "answer_text",
    "difference",
    "scope_caption",
    "alt_text",
    "scope_note",
    "date_label",
)

NUMBER = re.compile(r"\d+(?:[.,]\d+)*")


def numbers_in(text: str) -> list[str]:
    """Every number in `text`, with the thousands separators removed."""
    out = []
    for raw in NUMBER.findall(text):
        out.append(raw.replace(",", ""))
    return out


def carries(locator: str, number: str) -> bool:
    """Is `number` in `locator`, not as part of a longer number?"""
    pattern = rf"(?<!\d){re.escape(number)}(?!\d)"
    return re.search(pattern, locator) is not None


def carries_grouped(locator: str, number: str) -> bool:
    """Is `number` in `locator` written with thousands separators?

    `numbers_in` strips a thousands separator from the TEXT, so the
    number it hands over is bare ("8200"). A quote that writes the same
    number the way a reader does -- "8,200" -- does not contain "8200",
    so the row is reported as unsupported by its own quote. Only the
    integer part is grouped, and only in threes from the right, which is
    the only form a writer produces by hand. The digit boundaries are the
    same as `carries`, so a grouped match inside a longer number is still
    refused.
    """
    if not number.isdigit() or len(number) < 4:
        return False
    groups = []
    for end in range(len(number), 0, -3):
        start = max(end - 3, 0)
        groups.append(number[start:end])
    grouped = ",".join(reversed(groups))
    pattern = rf"(?<!\d){re.escape(grouped)}(?!\d)"
    return re.search(pattern, locator) is not None


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    path = Path(sys.argv[1])
    try:
        bundle = yaml.safe_load(path.read_text(encoding="utf-8"))
    except Exception as exc:  # noqa: BLE001 - the message is the point
        print(f"SUPPORT CHECK: could not read {path}: {exc}")
        return 2

    sources = {s.get("key"): s for s in bundle.get("sources", [])}

    rows: list[tuple[str, str, dict]] = []
    for note in bundle.get("practice_notes", []):
        rows.append(("practice note", note.get("key", "?"), note))
    for beat in bundle.get("journey_beats", []):
        rows.append(("journey beat", beat.get("key", "?"), beat))
    for item in bundle.get("culture_items", []):
        rows.append(("culture item", item.get("key", "?"), item))

    checked = 0
    skipped = 0
    failures: list[tuple[str, str, str, str]] = []

    for kind, key, row in rows:
        source = sources.get(row.get("source")) or {}
        language = row.get("source_language") or source.get("language")
        if language != "en":
            skipped += 1
            continue

        locator = row.get("locator") or ""
        if not locator:
            failures.append((kind, key, "(no locator)", ""))
            continue

        checked += 1
        text = " ".join(
            str(row[field]) for field in TEXT_FIELDS if row.get(field)
        )
        for number in numbers_in(text):
            if not carries(locator, number) and not carries_grouped(
                locator, number
            ):
                failures.append((kind, key, number, text[:160]))
                break

    print(f"SUPPORT CHECK: {path}")
    print(
        f"  {checked - len(failures)}/{checked} row(s) carry no number their own"
        f" quote lacks ({skipped} skipped: the source is not in English)"
    )

    if failures:
        print("")
        print("  A row's text says a number its own locator does not contain:")
        for kind, key, number, text in failures:
            print(f"    {kind} {key}: {number}")
            if text:
                print(f"      {text}")
        print("")
        print(
            "  Lengthen the quote to the sentence that carries the number, or"
            " cut the number from the text."
        )
        return 1

    print("  PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
