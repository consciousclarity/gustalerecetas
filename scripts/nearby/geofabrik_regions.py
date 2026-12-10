#!/usr/bin/env python3
"""
Print the Geofabrik extracts that together cover the world, one
`<id> <pbf-url>` per line, small enough to process one at a time.

    python3 scripts/nearby/geofabrik_regions.py index-v1-nogeom.json

The input is Geofabrik's region index
(https://download.geofabrik.de/index-v1-nogeom.json). The continents are
used whole, except the ones in SPLIT, which are too large for a CI
runner's disk; those are replaced by their children, recursively. The
regions overlap at their borders; the builder de-duplicates by OSM id.
"""

from __future__ import annotations

import json
import sys

# Continents and countries replaced by their children: each is larger
# than a CI runner can hold alongside its own filtered output.
SPLIT = {"europe", "asia", "north-america", "us"}

# Groupings that sit beside the countries they are made of, so taking
# them as well would only download the same places twice. An id here
# that Geofabrik no longer lists is simply never met.
SKIP = {
    "alps",
    "britain-and-ireland",
    "dach",
    # Great Britain is inside "united-kingdom"; South-East Asia ("sea")
    # is the sum of countries Asia also lists one by one. Both were
    # downloaded twice in run 48454008900 (1.8 GB and 3.7 GB).
    "great-britain",
    "sea",
    "us-midwest",
    "us-northeast",
    "us-pacific",
    "us-south",
    "us-west",
}

# The top of the tree. Russia sits outside Europe and Asia in Geofabrik's
# index, so it is listed on its own.
ROOTS = [
    "africa",
    "antarctica",
    "asia",
    "australia-oceania",
    "central-america",
    "europe",
    "north-america",
    "russia",
    "south-america",
]


def regions(index: dict) -> list[tuple[str, str]]:
    by_id: dict[str, dict] = {}
    children: dict[str, list[str]] = {}
    for feature in index["features"]:
        props = feature["properties"]
        by_id[props["id"]] = props
        parent = props.get("parent")
        if parent:
            children.setdefault(parent, []).append(props["id"])

    out: list[tuple[str, str]] = []

    def visit(region_id: str) -> None:
        props = by_id.get(region_id)
        if props is None:
            raise SystemExit(f"region {region_id!r} is not in the Geofabrik index")
        if region_id in SPLIT and children.get(region_id):
            for child in sorted(children[region_id]):
                if child not in SKIP:
                    visit(child)
            return
        url = props.get("urls", {}).get("pbf")
        if not url:
            raise SystemExit(f"region {region_id!r} has no .osm.pbf download")
        out.append((region_id, url))

    for root in ROOTS:
        visit(root)
    return out


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print(__doc__, file=sys.stderr)
        return 2
    with open(argv[0], encoding="utf-8") as fh:
        index = json.load(fh)
    for region_id, url in regions(index):
        print(region_id, url)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
