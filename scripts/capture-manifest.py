#!/usr/bin/env python3
"""The public record of the private source captures (Rule 13).

A capture is a full copy of someone else's web page, so it stays in the
private gustale-state repo. What this repo keeps, per capture, is what
the evidence method needs: the source's URL, when it was retrieved, and
the sha256 of the capture. The matched quote is the bundle's `locator`.
If the page changes later, the date and the hash show what was seen.

    python3 scripts/capture-manifest.py --write    # after adding captures
    python3 scripts/capture-manifest.py --verify   # local captures match
    python3 scripts/capture-manifest.py --check    # CI: needs no captures

`retrieved` is copied from the capture's own header, or from the dish's
source ledger. Where neither has one it is null, and `first_committed` is the latest it can have
been retrieved. A date is never guessed.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import re
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "scripts"))
ROOT = REPO / "docs" / "research-pilot-phase5"
MANIFEST = ROOT / "captures-manifest.json"
FIELDS = {"url", "retrieved", "first_committed", "sha256", "bytes"}

RETRIEVED = re.compile(
    r"(?im)^[\W_]*(?:date )?(?:retrieved|fetched|accessed|captured?|"
    r"(?:capture|retrieval)[_ ]date)\b[^\n]{0,60}?"
    r"(\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?(?:\.\d+)?"
    r"(?:Z|[+-]\d{2}:?\d{2})?)?|\d{1,2} [A-Z][a-z]+ \d{4})"
)
HEADER_URL = re.compile(r"(?im)^[\W_]*(?:source[_ ])?url\b\W+(https?://\S+)")


def retrieved(head: str) -> str | None:
    match = RETRIEVED.search(head)
    if not match:
        return None
    value = match.group(1)
    if re.match(r"\d{4}-", value):
        return value
    for fmt in ("%d %B %Y", "%d %b %Y"):
        try:
            return dt.datetime.strptime(value, fmt).date().isoformat()
        except ValueError:
            continue
    return None


def bundle_urls() -> dict[str, set[str]]:
    from lib.bundle import load_bundle

    urls: dict[str, set[str]] = {}
    for path in sorted((REPO / "docs" / "bundles").glob("*.depth.yaml")):
        for source in load_bundle(str(path)).sources:
            if getattr(source, "url", None):
                urls.setdefault(source.key, set()).add(source.url)
    return urls


def ledger_rows() -> dict[str, dict]:
    """URL and access date from `<dish>-source-ledger.json`, by capture path."""
    rows: dict[str, dict] = {}
    for path in ROOT.glob("*-source-ledger.json"):
        folder = path.name.replace("-source-ledger.json", "-captures")
        for source in json.loads(path.read_text(encoding="utf-8")).get("sources", []):
            slug = source.get("slug") or source.get("key")
            if slug:
                rows[f"{folder}/{slug}.txt"] = source
    return rows


def first_committed(rel: str) -> str | None:
    out = subprocess.run(
        ["git", "log", "--diff-filter=A", "--format=%as", "--", f"docs/research-pilot-phase5/{rel}"],
        cwd=REPO,
        capture_output=True,
        text=True,
        check=True,
    ).stdout.split()
    return out[-1] if out else None


def local_captures() -> dict[str, Path]:
    return {
        str(p.relative_to(ROOT)): p for p in sorted(ROOT.glob("*-captures/*")) if p.is_file()
    }


def load() -> dict[str, dict]:
    if not MANIFEST.exists():
        return {}
    return json.loads(MANIFEST.read_text(encoding="utf-8"))["captures"]


def write() -> int:
    rows = load()
    urls, ledger = bundle_urls(), ledger_rows()
    for rel, path in local_captures().items():
        data = path.read_bytes()
        digest = hashlib.sha256(data).hexdigest()
        if rows.get(rel, {}).get("sha256") == digest:
            continue
        head = data.decode("utf-8", errors="replace")[:2500]
        header = HEADER_URL.search(head)
        known = urls.get(path.stem, set())
        url = header.group(1).rstrip(">).,") if header else None
        listed = ledger.get(rel, {})
        url = url or listed.get("url") or (next(iter(known)) if len(known) == 1 else None)
        rows[rel] = {
            "url": url,
            "retrieved": retrieved(head) or listed.get("accessed"),
            "first_committed": first_committed(rel),
            "sha256": digest,
            "bytes": len(data),
        }
    doc = {
        "about": "Rule 13. The captures are private (gustale-state, captures/). "
        "Written by scripts/capture-manifest.py; do not edit by hand.",
        "captures": dict(sorted(rows.items())),
    }
    MANIFEST.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    undated = sum(r["retrieved"] is None for r in rows.values())
    no_url = [k for k, r in rows.items() if r["url"] is None]
    print(f"wrote {len(rows)} rows; {undated} with no recorded retrieval date; {len(no_url)} with no URL")
    for key in no_url:
        print(f"  no URL: {key}")
    return 0


def verify() -> int:
    rows, local = load(), local_captures()
    bad = [
        f"{rel}: {'not in the manifest' if rel not in rows else 'hash differs'}"
        for rel, path in local.items()
        if rel not in rows or rows[rel]["sha256"] != hashlib.sha256(path.read_bytes()).hexdigest()
    ]
    for line in bad:
        print(f"  {line}")
    if bad:
        print(f"FAIL: {len(bad)} capture(s) do not match {MANIFEST.name}")
        return 1
    print(f"OK: {len(local)} local capture(s) match the manifest ({len(rows)} rows)")
    return 0


def check() -> int:
    rows = load()
    bad = []
    for rel, row in rows.items():
        if set(row) != FIELDS:
            bad.append(f"{rel}: fields {sorted(row)}")
        elif not re.fullmatch(r"[0-9a-f]{64}", row["sha256"]):
            bad.append(f"{rel}: bad sha256")
        elif row["retrieved"] is None and row["first_committed"] is None:
            bad.append(f"{rel}: no retrieval date; add a 'Retrieved: YYYY-MM-DD' line to the capture")
    if not rows:
        bad.append("the manifest is empty or missing")
    for line in bad:
        print(f"  {line}")
    print("FAIL" if bad else f"OK: {len(rows)} capture records are well formed")
    return 1 if bad else 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    mode = parser.add_mutually_exclusive_group(required=True)
    for name in ("write", "verify", "check"):
        mode.add_argument(f"--{name}", action="store_true")
    args = parser.parse_args()
    return write() if args.write else verify() if args.verify else check()


if __name__ == "__main__":
    sys.exit(main())
