#!/usr/bin/env python3
"""
Print the migration paths from `db/migrations/MANIFEST.toml`, in order.

The manifest is the ONE list of migrations. This script is how the three
consumers read it:

  scripts/ci-migration-chain.sh   the Nightly database
  scripts/repro-ci-db.sh          the LOCAL reproduction
  .github/workflows/ci.yml        the CI database

WHY NOT TOML

Because Python 3.11 ships `tomllib` and that is enough -- but the CI runs
on a mix of Python versions, so this parses the narrow subset of TOML the
manifest actually uses (`[[migration]]` tables with `file = "..."` and
`phase = "..."`) with a parser that fails loudly on anything else. A
manifest written in a syntax this script cannot read would be a manifest
nobody reads.

Usage:
    python3 scripts/read-migration-manifest.py            # one path per line
    python3 scripts/read-migration-manifest.py --phase data
    python3 scripts/read-migration-manifest.py --format tsv  # path<TAB>phase

Exit 0 = the manifest parsed; 1 = it did not (the reason is printed).
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
MANIFEST = REPO / "db" / "migrations" / "MANIFEST.toml"

# The phases the manifest may use. A typo in a phase name would silently
# create a phase that nothing reads, so the set is closed.
PHASES = ("schema", "data", "chain")


class ManifestError(Exception):
    """The manifest cannot be read as it is written."""


def parse_manifest(text: str) -> list[tuple[str, str]]:
    """The (file, phase) pairs of the manifest, in the order they appear.

    Deliberately a narrow parser: it understands `[[migration]]` tables with
    `file = "..."` and `phase = "..."` and refuses everything else, so a
    manifest that uses a syntax this parser mis-reads is an error rather
    than a silent mis-ordering.
    """
    entries: list[tuple[str, str]] = []
    current: dict[str, str] | None = None
    in_table = False

    def close() -> None:
        """Fold the [[migration]] table that just ended into the list."""
        nonlocal current
        if current is None:
            return
        for key in ("file", "phase"):
            if key not in current:
                raise ManifestError(
                    f"a [[migration]] entry has no '{key}'"
                )
        entries.append((current["file"], current["phase"]))
        current = None

    for lineno, raw in enumerate(text.splitlines(), 1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue

        if line.startswith("[["):
            close()
            # The table header must be EXACTLY `[[migration]]`. A
            # truncated `[[migration` is a malformed manifest, and a
            # parser that accepts it would silently read a list that is
            # not the list that was written.
            if not line.endswith("]]"):
                raise ManifestError(
                    f"line {lineno}: '{line}' is not a closed [[...]] table header"
                )
            name = line[2:-2].strip()
            if name != "migration":
                raise ManifestError(
                    f"line {lineno}: unknown table [[{name}]]; "
                    "only [[migration]] is allowed"
                )
            current = {}
            in_table = True
            continue

        if "=" in line and in_table:
            key, _, value = line.partition("=")
            key = key.strip()
            value = value.strip()
            if value.startswith('"') and value.endswith('"') and len(value) >= 2:
                value = value[1:-1]
            else:
                raise ManifestError(
                    f"line {lineno}: value for '{key}' must be a quoted string"
                )
            if key in current:
                raise ManifestError(
                    f"line {lineno}: '{key}' is set twice in one [[migration]]"
                )
            current[key] = value
            continue

        raise ManifestError(f"line {lineno}: cannot parse '{line}'")

    close()

    if not entries:
        raise ManifestError("the manifest lists no migrations")

    for file, phase in entries:
        if not file:
            raise ManifestError("a [[migration]] entry has no 'file'")
        if not phase:
            raise ManifestError(f"{file} has no 'phase'")
        if phase not in PHASES:
            raise ManifestError(
                f"{file} has phase '{phase}'; the phases are {', '.join(PHASES)}"
            )

    return entries


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--phase", choices=PHASES, help="only this phase")
    parser.add_argument(
        "--format", choices=("path", "tsv"), default="path", help="output format"
    )
    args = parser.parse_args()

    if not MANIFEST.exists():
        print(f"FAIL: {MANIFEST} not found", file=sys.stderr)
        return 1

    try:
        entries = parse_manifest(MANIFEST.read_text())
    except ManifestError as exc:
        print(f"FAIL: {MANIFEST}: {exc}", file=sys.stderr)
        return 1

    for file, phase in entries:
        if args.phase and phase != args.phase:
            continue
        if args.format == "tsv":
            print(f"{file}\t{phase}")
        else:
            print(file)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
