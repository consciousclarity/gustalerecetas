#!/usr/bin/env python3
"""
Check that `db/migrations/MANIFEST.toml` is a complete, unambiguous manifest.

WHY THIS EXISTS

The migration list used to be written down three times -- once in
`.github/workflows/ci.yml`, once in `scripts/ci-migration-chain.sh` and
once in `scripts/repro-ci-db.sh` -- and the three were kept in sync by a
person editing all three in the same commit. They HAD drifted:

  - `0034_gus242_fix_corrupted_tradition.sql` was in the chain script and
    missing from ci.yml
  - `0035_categories_kind.sql` was in neither, because it did not exist
    when the lists were written

The result was a CI database that did not match the chain script's
database, and a nightly database that matched neither. A migration that is
not applied is a schema that does not exist, and the route that reads it
returns 500 -- which is exactly what happened to `GET /api/dishes` with
`categories.kind`.

There is now ONE list, so this check no longer compares three of them.
It checks the one list against the files on disk, which is the check that
was never possible before: a migration file that nobody added to the
manifest is a migration nobody runs.

WHAT IT CHECKS

  1. The manifest parses, and every entry names a file that exists.
  2. Every `db/migrations/*.sql` on disk is in the manifest, exactly once.
  3. No entry is listed twice.
  4. The phases are contiguous: all `schema`, then all `data`, then all
     `chain`. A migration that jumps between phases is a migration whose
     position in the chain is ambiguous.
  5. The order is the one the chain script actually applies.

Usage:
    python3 scripts/validate-migration-manifest.py

Exit 0 = the manifest is complete and unambiguous; 1 = it is not (the
problems are printed).
"""

from __future__ import annotations

import importlib.util
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
MANIFEST = REPO / "db" / "migrations" / "MANIFEST.toml"
MIGRATIONS_DIR = REPO / "db" / "migrations"

sys.path.insert(0, str(REPO / "scripts"))
# The module's filename has a dash, so it cannot be imported by name.
_spec = importlib.util.spec_from_file_location(
    "read_migration_manifest", REPO / "scripts" / "read-migration-manifest.py"
)
assert _spec is not None and _spec.loader is not None
_reader = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_reader)
parse_manifest = _reader.parse_manifest
ManifestError = _reader.ManifestError
PHASES = _reader.PHASES

# The phase order. A migration's phase says WHERE in the chain it belongs,
# so the phases must not interleave.
PHASE_ORDER = ("schema", "data", "chain")


def migrations_on_disk(migrations_dir: Path | None = None) -> set[str]:
    """Every `db/migrations/*.sql` that is committed."""
    directory = migrations_dir if migrations_dir is not None else MIGRATIONS_DIR
    found: set[str] = set()
    for path in directory.glob("*.sql"):
        found.add(f"db/migrations/{path.name}")
    return found


def check_order(entries: list[tuple[str, str]]) -> list[str]:
    """The phases must run in order and not interleave.

    Interleaving is checked on EVERY entry, not on the first appearance
    of each phase. `schema -> data -> schema` is an interleaving: the
    runners regroup the entries by phase, so the order the manifest
    declares is not the order the runners apply.
    """
    problems: list[str] = []
    seen: list[str] = []
    for file, phase in entries:
        if seen and seen[-1] != phase and phase in seen:
            problems.append(
                f"  {file} is phase {phase}, but the manifest already left "
                f"the {phase} phase for {seen[-1]} -- the phases interleave"
            )
        if not seen or seen[-1] != phase:
            if phase not in seen:
                seen.append(phase)
    expected = [p for p in PHASE_ORDER if p in seen]
    if seen != expected:
        problems.append(
            "  the phases run "
            + " -> ".join(seen)
            + ", but they must run "
            + " -> ".join(expected)
        )
    return problems


def check_against_chain(
    entries: list[tuple[str, str]], chain: Path | None = None
) -> list[str]:
    """The manifest order must be the order the chain script applies.

    The chain script is the reference because it is the one that runs
    outside CI: if it applies 0065 before 0063, the manifest that says
    otherwise is describing a chain nobody runs.
    """
    chain_script = chain if chain is not None else REPO / "scripts" / "ci-migration-chain.sh"
    if not chain_script.exists():
        return []

    text = chain_script.read_text()

    # Resolve the variables first, so that `run_pg -f - < "$MIGRATION_0065"`
    # can be read as the file it names.
    var_paths: dict[str, str] = {}
    for match in re.finditer(
        r'^([A-Z0-9_]+)=(db/migrations/[A-Za-z0-9_.-]+\.sql)\s*$', text, re.M
    ):
        var_paths[match.group(1)] = match.group(2)

    # Walk the script top to bottom, in the order it runs. A file that is
    # applied twice (the chain script applies gus-238b twice) keeps its
    # FIRST position: the manifest lists it once.
    order: list[str] = []
    for line in text.splitlines():
        for match in re.finditer(r'run_pg -f - < "([^"]+)"', line):
            target = match.group(1)
            if target.startswith("$"):
                path = var_paths.get(target[1:])
                if not path:
                    continue
            else:
                path = target
            if path.startswith("db/migrations/") and path not in order:
                order.append(path)

    manifest_order = [file for file, _ in entries]
    problems: list[str] = []
    if not order:
        return problems

    # The chain script applies the schema and data phases through two
    # arrays, which this scan does not walk. Compare only the migrations
    # the scan can see, and only their relative order.
    chain_set = set(order)
    common = [p for p in manifest_order if p in chain_set]
    chain_common = [p for p in order if p in set(manifest_order)]

    if common != chain_common:
        problems.append("  the manifest order and the chain script's order differ:")
        for i, (a, b) in enumerate(zip(common, chain_common)):
            if a != b:
                problems.append(f"    position {i + 1}: manifest has {a}")
                problems.append(f"    position {i + 1}: the chain has {b}")
                break
    return problems


def scan_consumer(text: str) -> set[str]:
    """Every migration path a consumer actually applies.

    A consumer names a migration in one of two ways:

      - a literal:  `psql -f db/migrations/0064_....sql`
      - a variable: `MIGRATION_0064=db/migrations/0064_....sql` and
                     later `run_pg -f - < "$MIGRATION_0064"`

    Both are collected. The variable form is resolved first so that the
    `run_pg` line can be read as the file it names.
    """
    var_paths: dict[str, str] = {}
    for match in re.finditer(
        r'([A-Z0-9_]+)=["\']?(db/migrations/[A-Za-z0-9_.-]+\.sql)["\']?\s*$', text, re.M
    ):
        var_paths[match.group(1)] = match.group(2)

    found: set[str] = set()

    # Literal paths, however they are spelled: `psql -f <path>`,
    # `run_pg -f - < <path>`, `run_pg -f <path>`.
    for match in re.finditer(r"db/migrations/[A-Za-z0-9_.-]+\.sql", text):
        found.add(match.group(0))

    # Variables that are defined but never used are still "applied by
    # this consumer" -- the definition IS the consumer's promise.
    for path in var_paths.values():
        found.add(path)

    return found


def check_consumers(
    entries: list[tuple[str, str]], repo: Path | None = None
) -> list[str]:
    """Every migration must be applied by EVERY consumer.

    THIS IS THE CHECK THAT MATTERS.

    The `schema` and `data` phases are applied BY THE MANIFEST: each
    consumer reads them out of it and applies them as a batch. Their
    paths therefore do not appear literally in the consumer files, and
    there is nothing to check for them.

    The `chain` phase is different. Those migrations are applied one at
    a time with their own proofs between them, so each consumer names
    them explicitly. That is the one place where the list still exists
    in more than one place -- and it is exactly the place where the
    original bug lived: `0064_reconcile_the_ledger.sql` was merged into
    main and was in NEITHER the old lists NOR any consumer, so it was
    never applied anywhere.

    So a chain migration that no consumer applies is a migration that
    passes every other check and never runs. That is the hole this
    check closes.
    """
    problems: list[str] = []
    base = repo if repo is not None else REPO

    ci_yml = base / ".github" / "workflows" / "ci.yml"
    ci_script = base / "scripts" / "ci" / "apply-ephemeral-migrations.sh"
    if ci_script.exists():
        if not ci_yml.exists():
            problems.append(f"  the CI workflow is missing ({ci_yml}) -- cannot check it")
        elif "scripts/ci/apply-ephemeral-migrations.sh" not in ci_yml.read_text():
            problems.append(
                "  scripts/ci/apply-ephemeral-migrations.sh exists but .github/workflows/ci.yml "
                "does not invoke it"
            )
        ci_consumer_path = ci_script
    else:
        ci_consumer_path = ci_yml

    consumers = {
        "the CI workflow": ci_consumer_path,
        "the nightly chain script": base / "scripts" / "ci-migration-chain.sh",
        "the local reproduction": base / "scripts" / "repro-ci-db.sh",
    }

    # Only the chain phase is named in the consumer files.
    chain_files = {file for file, phase in entries if phase == "chain"}
    all_files = {file for file, _ in entries}

    for label, path in consumers.items():
        if not path.exists():
            problems.append(f"  {label} is missing ({path}) -- cannot check it")
            continue

        applied = scan_consumer(path.read_text())

        # A chain migration in the manifest that this consumer never
        # applies. This is the check that would have caught 0064.
        for file in sorted(chain_files - applied):
            problems.append(
                f"  {file} is in the manifest but {label} never applies it "
                f"-- it would never run"
            )

        # A migration this consumer applies that the manifest does not
        # list at all.
        for file in sorted(applied - all_files):
            if file.endswith(".sql"):
                problems.append(
                    f"  {label} applies {file}, which is NOT in the manifest"
                )

    return problems


def collect_problems(
    repo: Path, entries: list[tuple[str, str]], chain: Path | None = None
) -> list[str]:
    """Every way the manifest can be wrong, as a list of messages."""
    problems: list[str] = []

    # 1. every entry names a file that exists
    missing = [file for file, _ in entries if not (repo / file).exists()]
    for file in missing:
        problems.append(f"  the manifest names {file}, which does not exist")

    # 1b. every entry names a MIGRATION: a .sql file under db/migrations/
    for file, _ in entries:
        if not file.startswith("db/migrations/"):
            problems.append(
                f"  {file} is not a migration -- it must be under db/migrations/"
            )
        elif not file.endswith(".sql"):
            problems.append(f"  {file} is not a .sql file")

    # 2. every migration on disk is in the manifest
    on_disk = migrations_on_disk(repo / "db" / "migrations")
    in_manifest = {file for file, _ in entries}
    for file in sorted(on_disk - in_manifest):
        problems.append(
            f"  {file} is on disk but NOT in the manifest -- "
            "it would never be applied"
        )

    # 3. no entry is listed twice
    seen: set[str] = set()
    for file, _ in entries:
        if file in seen:
            problems.append(f"  {file} is listed in the manifest twice")
        seen.add(file)

    # 4. the phases do not interleave
    problems += check_order(entries)

    # 5. the order is the chain script's order
    problems += check_against_chain(entries, chain)

    # 6. every consumer applies every migration
    problems += check_consumers(entries, repo)

    return problems


def main() -> int:
    if not MANIFEST.exists():
        print(f"FAIL: {MANIFEST} not found", file=sys.stderr)
        return 1

    try:
        entries = parse_manifest(MANIFEST.read_text())
    except ManifestError as exc:
        print(f"FAIL: {MANIFEST}: {exc}", file=sys.stderr)
        return 1

    problems = collect_problems(REPO, entries)

    if not problems:
        print(f"Migration manifest OK ({len(entries)} migrations, all present)")
        return 0

    print("Migration manifest PROBLEM:", file=sys.stderr)
    for line in problems:
        print(line, file=sys.stderr)
    print(
        "\nThe manifest is the ONE list of migrations. A migration file\n"
        "that is not in it is a migration nobody runs, and the route\n"
        "that reads its schema returns 500.\n"
        "\n  db/migrations/MANIFEST.toml              -- the list\n"
        "  scripts/read-migration-manifest.py       -- reads the list\n"
        "  scripts/validate-migration-manifest.py   -- this check",
        file=sys.stderr,
    )
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
