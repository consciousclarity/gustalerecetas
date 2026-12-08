#!/usr/bin/env python3
"""Print PARAGRAPH-level candidates from a capture, with line numbers.

The sentence-level miner is good for finding WHERE a topic is, but a
locator has to be a contiguous run of bytes, and a practice note wants a
whole thought -- a recipe step, a list of ingredients, a description
of a service -- not a clause that happens to contain a keyword.

So this prints the paragraphs, with their line numbers, so a locator can
be chosen as an exact substring of a specific line range.

Every paragraph printed is VERIFIED against its own capture with the
gate's own resolver, so a paragraph that appears here will be accepted
by the locator gate when it is quoted.

Usage:
    python3 scripts/hermes/show-paragraphs.py --capture <file> [--grep TERM]
"""
from __future__ import annotations

import argparse
import importlib.util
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

# The capture's own header block is the capture's metadata, not the
# source's text. Everything after this marker is the source.
#
# TWO header shapes exist in this tree. The `sNN` captures end their
# header with `=== END HEADER ===`. The `vNN` captures end theirs with
# a long run of `=` characters. Both must be recognised, or the
# metadata (the URL, the fetch method, the NOTE line) is treated as
# the source's text and every paragraph drawn from it is a locator
# that names the capture rather than the source.
HEADER_END = "=== END HEADER ==="
HEADER_RULE = re.compile(r"^={10,}\s*$", re.M)


def strip_header(raw: str) -> str:
    if HEADER_END in raw:
        return raw.split(HEADER_END, 1)[1]
    m = HEADER_RULE.search(raw)
    if m:
        return raw[m.end():]
    return raw


def paragraphs(text: str) -> list[tuple[int, int, str]]:
    """Return (start_line, end_line, text) for each paragraph."""
    lines = text.split("\n")
    out = []
    start = None
    buf = []
    for i, ln in enumerate(lines, 1):
        stripped = ln.strip()
        if not stripped:
            if start is not None:
                out.append((start, i - 1, "\n".join(buf)))
                start, buf = None, []
            continue
        if start is None:
            start = i
        buf.append(stripped)
    if start is not None:
        out.append((start, len(lines), "\n".join(buf)))
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--capture", required=True)
    ap.add_argument("--grep", default=None)
    ap.add_argument("--min-chars", type=int, default=60)
    ap.add_argument("--max-chars", type=int, default=700)
    args = ap.parse_args()

    path = args.capture
    if not os.path.isabs(path):
        path = os.path.join(WT, path)
    raw = open(path, encoding="utf-8", errors="replace").read()
    raw = strip_header(raw)

    shown = 0
    for start, end, para in paragraphs(raw):
        if not (args.min_chars <= len(para) <= args.max_chars):
            continue
        if args.grep and args.grep.lower() not in para.lower():
            continue
        ok, _ = gate.resolve(para, raw)
        if not ok:
            continue
        shown += 1
        print(f"--- lines {start}-{end}  ({len(para)} chars)")
        print(para)
        print()
    print(f"{shown} paragraph(s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
