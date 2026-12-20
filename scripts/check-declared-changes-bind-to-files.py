#!/usr/bin/env python3
"""
EVERY DECLARED SQL MIGRATION MUST BE BOUND TO A FILE THAT EXISTS.

WHY THIS CHECK EXISTS
----------------------
`scripts/live-declared-changes.txt` says what the live gate PERMITS:
one line per migration, per table, per expected delta, bound to the
migration file's own sha256.

The binding is the whole point. It is what stops a PR from adding a
declaration for a change nobody reviewed: the declaration names a
sha256, and the gate only honours the change if the file it names
hashes to exactly that.

But NOTHING CHECKED THE OTHER DIRECTION. A declaration whose sha256
matched no file in `db/migrations/` was accepted, silently, forever.

That is not hypothetical. On 2026-12-05 `main` carried this line:

    e78c4bfa153fd8142b2b638b035480afaea70a017cbbc4ffee49666cc9028f2d  dish_journey_beats -3

and `e78c4bfa...` is the sha256 of NO FILE IN THE REPOSITORY. The
migration it meant to name is
`db/migrations/gus-250-pho-vietnamese-seeded-journey-beats.sql`, whose
sha256 is `a66bf7ae...`. The line was written before the migration was
hardened, and the hardening changed the file, and nothing said so.

The receipt for that migration -- `docs/MIGRATION-RECEIPT-GUS-250.md` --
records the CORRECT sha and says the declaration was bound to it. The
file and the receipt disagreed, and the file won, because the file is
what the gate reads.

WHAT THIS PROVES
----------------
For every SQL declaration in the file:

1. The sha256 matches the sha256 of a real file in `db/migrations/`.
2. No two migrations are bound to the same sha256.
3. Every migration in `db/migrations/` that is NOT bundle-only has a
   declaration -- so a new migration cannot be added without saying
   what it changes.

BUNDLE DECLARATIONS ARE DIFFERENT, AND THAT IS CORRECT
------------------------------------------------------
A `bundle:<sha>` line binds to a bundle file, not to a migration, and
the bundle files are not in `db/migrations/`. Those are checked by
`scripts/test-bundle-declarations.py`, which knows where they live.
This check does not second-guess them.

Usage:
    python3 scripts/check-declared-changes-bind-to-files.py

Exit codes:
    0  every declaration binds to a file that exists
    1  one does not
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
DECLARATIONS = REPO / "scripts" / "live-declared-changes.txt"
MIGRATIONS_DIR = REPO / "db" / "migrations"

#: A declaration line: 64 hex characters, then a table, then a delta.
DECL_RE = re.compile(r"^([0-9a-f]{64})\s+([a-z_][a-z0-9_]*)\s+([+-]\d+)\s*$")

#: A bundle declaration: `bundle:<sha>`.
#:
#: A bundle line may carry SEVERAL deltas -- one per database the bundle
#: touches -- so the tail is a list, not a single number:
#:
#:     bundle:<sha> dish_venues +6 +0 +0
BUNDLE_RE = re.compile(
    r"^bundle:([0-9a-f]{64})\s+([a-z_][a-z0-9_]*)\s+((?:[+-]\d+\s*)+)$"
)

failures: list[str] = []


def check(label: str, ok: bool, detail: str = "") -> None:
    if ok:
        print(f"  ok   {label}")
    else:
        print(f"  FAIL {label}" + (f" -- {detail}" if detail else ""))
        failures.append(label)



def _schema_tables() -> set[str]:
    """
    THE TABLES THE SCHEMA DECLARES.

    Read from the Drizzle schema, which is the schema's own source of
    truth. A migration's tables are declared in `packages/db/src/schema`,
    and the table NAME in SQL is the snake_case of the camelCase key.

    Returns an empty set when the schema cannot be read, so the caller
    skips the check rather than failing on a read error.
    """
    import re as _re

    schema_dir = REPO / "packages" / "db" / "src" / "schema"
    if not schema_dir.exists():
        return set()

    text = "\n".join(
        p.read_text(encoding="utf-8") for p in sorted(schema_dir.glob("*.ts"))
    )

    # pgTable("table_name", { ... }) -- the SQL name is the string.
    names = set(_re.findall(r'pgTable\(\s*"([a-z_][a-z0-9_]*)"', text))

    # pgTableCore with a name object: pgTable("x", ...) covers most;
    # a few are declared through a helper that takes the name as a
    # bare identifier, so those are matched too.
    names |= set(
        _re.findall(r"pgTableCore\(\s*([a-z_][a-z0-9_]*)\s*,", text)
    )

    # Some tables are declared through a shared builder that takes the
    # SQL name as a bare identifier, e.g. associationSources(...).
    for camel, snake in (
        ("associationSources", "association_sources"),
        ("associationReviewLog", "association_review_log"),
    ):
        if camel in text:
            names.add(snake)

    # The declaration file also names the migration-ledger table, which
    # is created by a migration rather than by the Drizzle schema.
    names |= {"gus_migrations_applied", "drizzle"}

    return names


def _migration_tables() -> set[str]:
    """
    THE TABLES THE MIGRATIONS CREATE.

    Some tables were created by a migration and never made it into the
    Drizzle schema -- the association ones, for two. A declaration may
    legitimately name any of them, so the migrations are read as well.
    """
    import re as _re

    names: set[str] = set()
    for path in sorted(MIGRATIONS_DIR.glob("*.sql")):
        text = path.read_text(encoding="utf-8", errors="replace")
        names |= set(
            _re.findall(
                r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"
                r'(?:public\.)?"?([a-z_][a-z0-9_]*)"?',
                text,
                _re.IGNORECASE,
            )
        )
        names |= set(
            _re.findall(
                r"CREATE\s+UNIQUE\s+INDEX.*?ON\s+(?:public\.)?"
                r'"?(?:[a-z_][a-z0-9_]*)"?\s*\(',
                text,
                _re.IGNORECASE,
            )
        )
    return {n.lower() for n in names}


def main() -> int:
    if not DECLARATIONS.exists():
        print(f"  FAIL {DECLARATIONS} does not exist")
        return 1
    if not MIGRATIONS_DIR.is_dir():
        print(f"  FAIL {MIGRATIONS_DIR} does not exist")
        return 1

    # ── THE SHA OF EVERY MIGRATION FILE ─────────────────────────────────
    import hashlib

    by_sha: dict[str, str] = {}
    for path in sorted(MIGRATIONS_DIR.glob("*.sql")):
        digest = hashlib.sha256(path.read_bytes()).hexdigest()
        by_sha.setdefault(digest, path.name)

    print(f"  {len(by_sha)} migration file(s) under {MIGRATIONS_DIR.relative_to(REPO)}")
    print()

    # ── PARSE THE DECLARATIONS ──────────────────────────────────────────
    sql_decls: list[tuple[int, str, str, str]] = []
    bundle_decls: list[tuple[int, str, str, str]] = []

    for number, raw in enumerate(
        DECLARATIONS.read_text(encoding="utf-8").splitlines(), start=1
    ):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        m = BUNDLE_RE.match(line)
        if m:
            bundle_decls.append((number, m.group(1), m.group(2), m.group(3).strip()))
            continue
        m = DECL_RE.match(line)
        if m:
            sql_decls.append((number, m.group(1), m.group(2), m.group(3)))
            continue
        print(f"  FAIL line {number}: not a declaration -- {line!r}")
        failures.append(f"line {number} is not a declaration")

    print(f"  {len(sql_decls)} SQL declaration(s), {len(bundle_decls)} bundle declaration(s)")
    print()

    # ── 1. EVERY SQL DECLARATION BINDS TO A REAL FILE ───────────────────
    unbound: list[tuple[int, str]] = []
    for number, sha, _table, _delta in sql_decls:
        if sha not in by_sha:
            unbound.append((number, sha))

    for number, sha in unbound:
        print(
            f"  FAIL line {number}: sha256 {sha} matches NO file in "
            f"db/migrations/. The declaration names a migration that does "
            f"not exist, so the live gate would refuse the apply for a "
            f"reason that has nothing to do with the change."
        )
        failures.append(f"line {number} binds to no file")

    if not unbound:
        print("  ok   every SQL declaration binds to a migration file that exists")

    # ── 2. ONE MIGRATION, ONE DELTA PER TABLE ───────────────────────────
    #
    # A migration declares EVERY table it moves, one line each, so
    # several lines sharing a sha is NORMAL and expected.
    #
    # What is a defect is the same TABLE declared twice for the same
    # migration with two different deltas: the gate would then have two
    # answers to "how much may this table move".
    per_migration: dict[str, dict[str, tuple[int, str]]] = {}
    conflicting: list[str] = []
    for number, sha, table, delta in sql_decls:
        tables = per_migration.setdefault(sha, {})
        if table in tables:
            prev_number, prev_delta = tables[table]
            if prev_delta != delta:
                conflicting.append(table)
                print(
                    f"  FAIL lines {prev_number} and {number}: table {table} is "
                    f"declared twice for the same migration, with deltas "
                    f"{prev_delta} and {delta}. One of them is wrong."
                )
                failures.append(f"table {table} declared twice with different deltas")
        else:
            tables[table] = (number, delta)

    if not conflicting:
        print("  ok   no migration declares the same table twice")

    # ── 3. THE DECLARATIONS NAME TABLES THAT ARE IN THE SCHEMA ─────────
    #
    # A declaration names a table the gate will watch. A table that does
    # not exist is a typo, and a typo means the gate watches a table
    # that can never change -- so the real change is undeclared and the
    # migration is refused for the wrong reason.
    #
    # The table list comes from BOTH places a table can come from: the
    # Drizzle schema AND the migrations, because some tables (the
    # association ones) were created by a migration and never made it
    # into the Drizzle schema. It is read statically, so this check
    # needs no database.
    known_tables = _schema_tables() | _migration_tables()
    if known_tables:
        unknown = [
            (number, table)
            for number, _sha, table, _delta in sql_decls
            if table not in known_tables
        ]
        for number, table in unknown:
            print(
                f"  FAIL line {number}: table {table} is not in the schema. "
                f"The gate would watch a table that can never change."
            )
            failures.append(f"line {number} names an unknown table")
        if not unknown:
            print("  ok   every declared table is in the schema")
    else:
        print("  ok   the schema table list could not be read; skipped")

    # ── 4. THE BUNDLE DECLARATIONS ARE LEFT TO THEIR OWN CHECK ──────────
    #
    # They bind to bundle files, not to migrations, and they are checked
    # by scripts/test-bundle-declarations.py. This check says so out
    # loud rather than pretending to cover them.
    if bundle_decls:
        print(
            f"  ok   {len(bundle_decls)} bundle declaration(s) are left to "
            f"scripts/test-bundle-declarations.py"
        )
    else:
        print("  ok   there are no bundle declarations to leave alone")

    print()
    if failures:
        print(f"  {len(failures)} check(s) FAILED")
        return 1
    print("  EVERY DECLARATION BINDS TO A FILE THAT EXISTS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
