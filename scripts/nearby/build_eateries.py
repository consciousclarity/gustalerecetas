#!/usr/bin/env python3
"""
Build the "Find it near you" data file from OpenStreetMap extracts.

    python3 scripts/nearby/build_eateries.py --out DIR  a.osm.pbf b.osm.pbf ...

Each input is an OSM file that has ALREADY been cut down to eating places
with `osmium tags-filter` (which keeps the nodes a way needs, so a way's
position can be worked out). Inputs may overlap — Geofabrik's regions
share their borders — and a place seen twice is kept once.

WHAT IS KEPT
------------
Nodes and ways tagged `amenity` = restaurant, fast_food, cafe, pub or
food_court, that have a `name`. A place with no name cannot be shown to a
reader, so it is not kept. A way (a building outline) is placed at the
average of its nodes.

For each place: its kind, its OSM id, its position (5 decimals, ~1 m),
`amenity`, `name`, its other names (`name:*`, `alt_name`, `old_name`,
`official_name`, `short_name`, `int_name`, `loc_name`, `brand`), its
`cuisine` values, and a short address.

THE OUTPUT
----------
Two files and a licence note, written to --out:

    eateries.bin   the places, cut into tiles of TILE_DEG x TILE_DEG
                   degrees; each tile is one gzip member holding a JSON
                   array of rows (see ROW below)
    index.json     {"format": 1, "tileDeg": ..., "count": ...,
                    "built": ..., "sources": [...],
                    "tiles": {"<row>:<col>": [offset, length, count]}}
    LICENSE.txt    the ODbL attribution this data requires

ROW: [kind, id, lat, lng, amenity, name, other_names, cuisine, address]
     kind is "n" or "w"; other_names and cuisine are lists.

The API reads only the tiles that cover a reader's search circle, so a
lookup touches a few hundred kilobytes, not the whole file.
"""

from __future__ import annotations

import argparse
import datetime as dt
import gzip
import json
import math
import os
import sys
from collections import defaultdict

import osmium

EATING = {"restaurant", "fast_food", "cafe", "pub", "food_court"}
TILE_DEG = 0.25
OTHER_NAME_KEYS = (
    "alt_name",
    "old_name",
    "official_name",
    "short_name",
    "int_name",
    "loc_name",
    "brand",
)
MAX_OTHER_NAMES = 12
MAX_FIELD = 200


def clean(value: str | None) -> str | None:
    if value is None:
        return None
    value = " ".join(value.split())
    return value[:MAX_FIELD] if value else None


def other_names(tags, name: str) -> list[str]:
    seen = {name.casefold()}
    out: list[str] = []

    def add(raw: str | None) -> None:
        for part in (raw or "").split(";"):
            v = clean(part)
            if v and v.casefold() not in seen:
                seen.add(v.casefold())
                out.append(v)

    for key, value in tags:
        if key.startswith("name:"):
            add(value)
    for key in OTHER_NAME_KEYS:
        add(tags.get(key))
    return out[:MAX_OTHER_NAMES]


def address(tags) -> str | None:
    street = clean(tags.get("addr:street"))
    number = clean(tags.get("addr:housenumber"))
    if street:
        return f"{street} {number}" if number else street
    for key in ("addr:suburb", "addr:neighbourhood", "addr:city"):
        v = clean(tags.get(key))
        if v:
            return v
    return None


def cuisine(tags) -> list[str]:
    raw = tags.get("cuisine") or ""
    return [c.strip().lower() for c in raw.split(";") if c.strip()][:8]


class Collector(osmium.SimpleHandler):
    """Collects eating places; keyed by (kind, id) so overlaps collapse."""

    def __init__(self, places: dict) -> None:
        super().__init__()
        self.places = places
        self.skipped_no_location = 0

    def _keep(self, kind: str, oid: int, tags, lat: float, lng: float) -> None:
        name = clean(tags.get("name"))
        if not name:
            return
        self.places[(kind, oid)] = [
            kind,
            oid,
            round(lat, 5),
            round(lng, 5),
            tags.get("amenity"),
            name,
            other_names(tags, name),
            cuisine(tags),
            address(tags),
        ]

    def node(self, n) -> None:
        if n.tags.get("amenity") not in EATING or not n.location.valid():
            return
        self._keep("n", n.id, n.tags, n.location.lat, n.location.lon)

    def way(self, w) -> None:
        if w.tags.get("amenity") not in EATING:
            return
        points = [(nd.lat, nd.lon) for nd in w.nodes if nd.location.valid()]
        if not points:
            self.skipped_no_location += 1
            return
        # A closed way repeats its first node at the end; drop the repeat
        # so it does not count twice in the average.
        if len(points) > 1 and points[0] == points[-1]:
            points = points[:-1]
        lat = sum(p[0] for p in points) / len(points)
        lng = sum(p[1] for p in points) / len(points)
        self._keep("w", w.id, w.tags, lat, lng)


def tile_key(lat: float, lng: float) -> str:
    return f"{math.floor(lat / TILE_DEG)}:{math.floor(lng / TILE_DEG)}"


def write_output(places: dict, out_dir: str, sources: list[str]) -> dict:
    os.makedirs(out_dir, exist_ok=True)
    tiles: dict[str, list] = defaultdict(list)
    for row in places.values():
        tiles[tile_key(row[2], row[3])].append(row)

    index_tiles: dict[str, list[int]] = {}
    offset = 0
    with open(os.path.join(out_dir, "eateries.bin"), "wb") as bin_file:
        for key in sorted(tiles):
            rows = sorted(tiles[key], key=lambda r: (r[0], r[1]))
            payload = json.dumps(rows, ensure_ascii=False, separators=(",", ":"))
            blob = gzip.compress(payload.encode("utf-8"), compresslevel=6, mtime=0)
            bin_file.write(blob)
            index_tiles[key] = [offset, len(blob), len(rows)]
            offset += len(blob)

    index = {
        "format": 1,
        "tileDeg": TILE_DEG,
        "count": len(places),
        "built": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "sources": sources,
        "attribution": "© OpenStreetMap contributors, ODbL 1.0",
        "tiles": index_tiles,
    }
    with open(os.path.join(out_dir, "index.json"), "w", encoding="utf-8") as fh:
        json.dump(index, fh, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(out_dir, "LICENSE.txt"), "w", encoding="utf-8") as fh:
        fh.write(
            "This data is derived from OpenStreetMap.\n"
            "© OpenStreetMap contributors. Available under the Open Database\n"
            "License (ODbL) 1.0: https://opendatacommons.org/licenses/odbl/1-0/\n"
            "See https://www.openstreetmap.org/copyright\n"
        )
    return index


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[1])
    parser.add_argument("--out", required=True, help="output directory")
    parser.add_argument("inputs", nargs="+", help="filtered OSM files")
    args = parser.parse_args(argv)

    places: dict = {}
    skipped = 0
    for path in args.inputs:
        handler = Collector(places)
        handler.apply_file(path, locations=True)
        skipped += handler.skipped_no_location
        print(f"{os.path.basename(path)}: {len(places)} places so far", flush=True)

    index = write_output(places, args.out, [os.path.basename(p) for p in args.inputs])
    size = os.path.getsize(os.path.join(args.out, "eateries.bin"))
    print(
        f"done: {index['count']} places in {len(index['tiles'])} tiles, "
        f"{size / 1e6:.1f} MB; {skipped} ways skipped without node locations"
    )
    return 0 if index["count"] > 0 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
