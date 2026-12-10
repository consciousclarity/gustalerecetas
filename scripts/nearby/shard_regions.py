#!/usr/bin/env python3
"""
Split the region list into balanced shards, so several machines can
download and filter at the same time.

    python3 scripts/nearby/shard_regions.py SHARDS < regions-sized.txt
    python3 scripts/nearby/shard_regions.py --summary '<the JSON above>'

Input lines: `<id> <url> <bytes>` (bytes may be 0 when unknown).
Output: one JSON array for a GitHub Actions matrix, e.g.

    [{"shard": 1, "bytes": 9100000000, "regions": "africa https://…\\n…"}, …]

WHY: Geofabrik serves each download at roughly 1-2 MB/s. The whole world
is about 85 GB, so one machine downloading region after region needs
about 12 hours, past GitHub's 6-hour limit for a hosted job (measured on
run 48454008900: 62 of 151 regions in 5.5 hours). Split across shards,
each machine downloads a share at the same speed, in parallel.

Shards are balanced by size: the largest region goes to the lightest
shard, and so on (greedy). A region of unknown size counts as 1 GB.
"""

from __future__ import annotations

import json
import sys

UNKNOWN_SIZE = 1_000_000_000


def shard(lines: list[str], count: int) -> list[dict]:
    regions = []
    for line in lines:
        parts = line.split()
        if not parts:
            continue
        if len(parts) < 2:
            raise SystemExit(f"bad line: {line!r}")
        region_id, url = parts[0], parts[1]
        size = int(parts[2]) if len(parts) > 2 and parts[2].isdigit() else 0
        regions.append((size or UNKNOWN_SIZE, region_id, url))

    count = max(1, min(count, len(regions)))
    shards: list[dict] = [{"shard": i + 1, "bytes": 0, "items": []} for i in range(count)]
    for size, region_id, url in sorted(regions, key=lambda r: (-r[0], r[1])):
        lightest = min(shards, key=lambda s: (s["bytes"], s["shard"]))
        lightest["bytes"] += size
        lightest["items"].append(f"{region_id} {url}")

    return [
        {"shard": s["shard"], "bytes": s["bytes"], "regions": "\n".join(s["items"])}
        for s in shards
        if s["items"]
    ]


def summary(shards: list[dict]) -> str:
    """A readable plan for the job log."""
    total = sum(s["bytes"] for s in shards)
    count = sum(len(s["regions"].splitlines()) for s in shards)
    lines = [f"{count} regions, {total / 1e9:.1f} GB, {len(shards)} shards"]
    for s in shards:
        names = [r.split()[0] for r in s["regions"].splitlines()]
        lines.append(
            f"  shard {s['shard']}: {s['bytes'] / 1e9:.1f} GB, "
            f"{len(names)} regions: {' '.join(names)}"
        )
    return "\n".join(lines)


def main(argv: list[str]) -> int:
    if len(argv) == 2 and argv[0] == "--summary":
        print(summary(json.loads(argv[1])))
        return 0
    if len(argv) != 1 or not argv[0].isdigit():
        print(__doc__, file=sys.stderr)
        return 2
    result = shard(sys.stdin.read().splitlines(), int(argv[0]))
    print(json.dumps(result, separators=(",", ":")))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
