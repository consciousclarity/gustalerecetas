#!/usr/bin/env python3
"""Build the editorial-sameness CATALOGUE from the live public site.

The sameness check compares a bundle's claims against the text of every
ALREADY-PUBLISHED page, so it needs that corpus on disk. The catalogue
does NOT ship with the repository: it is a snapshot of the live public
API, and a stale or partial one makes every check pass vacuously.

So the catalogue is BUILT FROM LIVE, and the COUNT of what it produced
is the evidence that it is the whole corpus. An empty catalogue, or one
with far fewer pages than the database says are published, is a failed
build -- not a passing check.

    python3 scripts/build-sameness-catalogue.py --out .work/catalogue.jsonl

The output is one JSON object per line:

    {"slug": "...", "name": "...", "intro": "..."}

`intro` is the page's first prose sentence or two, joined, because that
is what `sameness_check.py` compares -- the OPENING of a page.
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
API_BASE = "https://api.gustale.com"
USER_AGENT = "GustaleResearch/1.0 (https://gustale.com)"


def fetch(slug: str, timeout: int = 30) -> dict | None:
    url = f"{API_BASE}/api/dishes/{slug}"
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as err:
        if err.code == 404:
            return None
        raise
    except Exception:
        return None


def intro_of(record: dict) -> str:
    """The page's opening prose.

    `descriptionSentences` is the rendered prose, and it is the honest
    source for "what the page opens with". The flat `shortDescription`
    is the same text and is used as the fallback.
    """
    dish = record.get("dish") or {}
    sentences = dish.get("descriptionSentences") or []
    parts: list[str] = []
    for sentence in sentences:
        text = (sentence.get("text") or "").strip()
        if text:
            parts.append(text)
    if parts:
        return " ".join(parts)
    return (dish.get("shortDescription") or "").strip()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--slugs", type=Path,
                        help="a file of slugs, one per line (default: ask the API)")
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--expect", type=int, default=0,
                        help="fail unless at least this many pages were captured")
    parser.add_argument("--delay", type=float, default=0.25,
                        help="seconds between requests")
    args = parser.parse_args()

    if args.slugs:
        slugs = [line.strip() for line in
                 args.slugs.read_text(encoding="utf-8").splitlines()
                 if line.strip() and not line.startswith("#")]
    else:
        slugs = None

    if slugs is None:
        print("ERROR: no slug list. Pass --slugs <file> with one slug per line.",
              file=sys.stderr)
        print("       The live site does not expose a dish index the importer can",
              file=sys.stderr)
        print("       read without its own credentials, so the slug list is",
              file=sys.stderr)
        print("       gathered from the database and written here.", file=sys.stderr)
        return 2

    args.out.parent.mkdir(parents=True, exist_ok=True)
    written = 0
    skipped = 0
    with args.out.open("w", encoding="utf-8") as out:
        for index, slug in enumerate(slugs, 1):
            record = fetch(slug)
            if record is None:
                skipped += 1
                continue
            dish = record.get("dish") or {}
            name = dish.get("canonicalName") or dish.get("name") or slug
            out.write(json.dumps(
                {"slug": slug, "name": name, "intro": intro_of(record)},
                ensure_ascii=False) + "\n")
            written += 1
            if index % 100 == 0:
                print(f"  {index}/{len(slugs)} asked, {written} captured")
            time.sleep(args.delay)

    print(f"CATALOGUE PAGES: {written}")
    print(f"SKIPPED (not reachable): {skipped}")
    if args.expect and written < args.expect:
        print(f"ERROR: captured {written} pages, expected at least {args.expect}. "
              f"A short catalogue makes every sameness check pass vacuously.",
              file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
