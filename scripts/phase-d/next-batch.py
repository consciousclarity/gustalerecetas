#!/usr/bin/env python3
"""
Phase D Autonomous Batch Picker (`scripts/phase-d/next-batch.py`).

Deterministically selects the next N published dishes that do not yet have a
Phase D depth bundle (`docs/bundles/<slug>.depth.yaml`), computes the next
batch number from existing `docs/BUNDLE-RECEIPT-phase-d-batch*.md` files, and
optionally scaffolds empty capture directories so an agent (Hermes/Antigravity)
can run batches back-to-back without guessing or colliding.

Usage:
  python3 scripts/phase-d/next-batch.py
  python3 scripts/phase-d/next-batch.py --size 3 --json
  python3 scripts/phase-d/next-batch.py --size 3 --scaffold
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
BUNDLES_DIR = REPO / "docs" / "bundles"
CAPTURES_ROOT = REPO / "docs" / "research-pilot-phase5"
MOCK_DATA = REPO / "apps" / "web" / "scripts" / "mock-api-data.json"

# Non-food / drink entries or slugs intentionally deferred from dish practice-note batches.
DEFAULT_SKIP = frozenset(
    {
        "bir-pletok",
        "es-doger",
        "es-goyobod",
    }
)


def existing_bundle_slugs(bundles_dir: Path = BUNDLES_DIR) -> set[str]:
    if not bundles_dir.exists():
        return set()
    return {
        p.name.removesuffix(".depth.yaml")
        for p in bundles_dir.glob("*.depth.yaml")
    }


def next_batch_number(docs_dir: Path = REPO / "docs") -> int:
    highest = 0
    for p in docs_dir.glob("BUNDLE-RECEIPT-phase-d-batch*.md"):
        m = re.search(r"batch(\d+)\.md$", p.name)
        if m:
            highest = max(highest, int(m.group(1)))
    return highest + 1


def load_published_dishes(mock_path: Path = MOCK_DATA) -> list[dict[str, str]]:
    data = json.loads(mock_path.read_text(encoding="utf-8"))
    raw_list = data.get("list", [])
    out: list[dict[str, str]] = []
    for item in raw_list:
        slug = item.get("slug")
        if not slug:
            continue
        out.append(
            {
                "slug": slug,
                "name": item.get("canonicalName") or item.get("name") or slug,
                "shortDescription": item.get("shortDescription") or "",
            }
        )
    out.sort(key=lambda d: d["slug"])
    return out


def compute_next_batch(
    size: int = 3,
    skip: set[str] | frozenset[str] = DEFAULT_SKIP,
    after: str | None = None,
    bundles_dir: Path = BUNDLES_DIR,
    docs_dir: Path = REPO / "docs",
    mock_path: Path = MOCK_DATA,
) -> dict:
    bundled = existing_bundle_slugs(bundles_dir)
    all_dishes = load_published_dishes(mock_path)
    eligible = [
        d
        for d in all_dishes
        if d["slug"] not in bundled
        and d["slug"] not in skip
        and (after is None or d["slug"] > after)
    ]
    picked = eligible[: max(0, size)]
    batch_num = next_batch_number(docs_dir)
    total_eligible_catalogue = len([d for d in all_dishes if d["slug"] not in skip])
    done_count = len(bundled)
    return {
        "batch_number": batch_num,
        "branch": f"feat/phase-d-batch{batch_num}",
        "receipt_path": f"docs/BUNDLE-RECEIPT-phase-d-batch{batch_num}.md",
        "dishes": picked,
        "slugs": [d["slug"] for d in picked],
        "bundled_count": done_count,
        "remaining_count": len(eligible),
        "catalogue_count": total_eligible_catalogue,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Pick the next Phase D batch deterministically.")
    parser.add_argument("--size", type=int, default=3, help="Number of dishes in the batch (default: 3)")
    parser.add_argument("--after", type=str, default=None, help="Only consider slugs alphabetically after this slug")
    parser.add_argument("--skip", type=str, default="", help="Comma-separated extra slugs to skip")
    parser.add_argument("--include-defaults", action="store_true", help="Do not apply DEFAULT_SKIP exclusions")
    parser.add_argument("--scaffold", action="store_true", help="Create capture directories for picked dishes")
    parser.add_argument("--json", action="store_true", help="Print machine-readable JSON")
    args = parser.parse_args(argv)

    skip = set() if args.include_defaults else set(DEFAULT_SKIP)
    if args.skip.strip():
        skip.update(s.strip() for s in args.skip.split(",") if s.strip())

    plan = compute_next_batch(size=args.size, skip=skip, after=args.after)

    if args.scaffold:
        created: list[str] = []
        for slug in plan["slugs"]:
            cdir = CAPTURES_ROOT / f"{slug}-captures"
            cdir.mkdir(parents=True, exist_ok=True)
            created.append(str(cdir.relative_to(REPO)))
        plan["scaffolded_dirs"] = created

    if args.json:
        print(json.dumps(plan, indent=2, ensure_ascii=False))
    else:
        print(f"Next Phase D batch: Batch {plan['batch_number']} ({plan['branch']})")
        print(
            f"Progress: {plan['bundled_count']} bundled, "
            f"{plan['remaining_count']} remaining (catalogue: {plan['catalogue_count']})"
        )
        print("Dishes:")
        for d in plan["dishes"]:
            print(f"  - {d['slug']:28s} | {d['name']}")
        if plan.get("scaffolded_dirs"):
            print("Scaffolded capture dirs:")
            for p in plan["scaffolded_dirs"]:
                print(f"  + {p}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
