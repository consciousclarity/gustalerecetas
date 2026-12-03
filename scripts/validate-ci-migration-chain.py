#!/usr/bin/env python3
"""Check that the migration lists agree.

KEPT AS A NAME BECAUSE THINGS CALL IT
--------------------------------------
This script used to compare the migration list written in
`.github/workflows/ci.yml`, the one in `scripts/ci-migration-chain.sh`
and the one in `scripts/repro-ci-db.sh` -- three copies of one thing,
which drifted (0034 was in the chain script and missing from ci.yml;
0035 was in neither; and 0064_reconcile_the_ledger.sql was merged into
main by PR #277 and was in NONE of them, so no CI database, no nightly
database and no local database ever ran it).

There is now ONE list: `db/migrations/MANIFEST.toml`. All three
consumers read it, so there is nothing left to compare.

So this script now validates the manifest itself. It is a thin wrapper
that exists because `.hermes/run-lint-job.sh` and several docs call this
name, and a caller that suddenly fails with "no such file" is a broken
caller, not a useful signal.

Usage:
    python3 scripts/validate-ci-migration-chain.py

Exit 0 = the manifest is complete and consistent; 1 = it is not (the
problems are printed).

The real validator, with the full explanation, is
`scripts/validate-migration-manifest.py`. Its own test is
`scripts/test-validate-migration-manifest.py`.
"""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent

spec = importlib.util.spec_from_file_location(
    "validate_migration_manifest", HERE / "validate-migration-manifest.py"
)
assert spec is not None
assert spec.loader is not None
validator = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validator)


def main() -> int:
    if not validator.MANIFEST.exists():
        print(f"FAIL: {validator.MANIFEST} not found", file=sys.stderr)
        return 1

    try:
        entries = validator.parse_manifest(validator.MANIFEST.read_text())
    except validator.ManifestError as exc:
        print(f"FAIL: {validator.MANIFEST}: {exc}", file=sys.stderr)
        return 1

    problems = validator.collect_problems(validator.REPO, entries)

    if problems:
        print("Migration manifest PROBLEM:", file=sys.stderr)
        for line in problems:
            print(line, file=sys.stderr)
        print(
            "\nThe migration list is written down ONCE, in "
            "db/migrations/MANIFEST.toml.\n"
            "A migration that is not applied is a schema that does not exist,\n"
            "and the route that reads it returns 500.",
            file=sys.stderr,
        )
        return 1

    print(f"Migration manifest OK ({len(entries)} migrations, all present)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
