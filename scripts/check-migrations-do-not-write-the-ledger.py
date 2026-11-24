#!/usr/bin/env python3
"""From 0070 on, a migration must NOT write the ledger.

WHY THIS EXISTS
---------------
The ledger (`public.gus_migrations_applied`) is the GUS chain's index of
what has actually been applied to production. A migration that writes its
OWN ledger row cannot do it correctly: a file cannot contain its own
sha256. So the row it writes carries a NULL checksum, and someone has to
patch the checksum in afterwards, out of band.

That is exactly what happened:

  * `0070_media_rights_fields.sql` writes its own row with a NULL
    sha256 -- a self-referential hash is impossible.
  * `0067_relation_slug_normalisation.sql` writes its own row under the
    name the file had BEFORE it was renumbered, so the ledger claimed one
    migration twice and collided with the real `0065`.
  * `0069_rename_the_0067_ledger_row.sql` exists ONLY to repair the row
    0067 wrote for itself.

The convention the owner decided on 2026-11-24:

    THE APPLY PROCEDURE WRITES THE LEDGER ROW. THE MIGRATION NEVER DOES.

After a successful apply, the procedure inserts exactly one row carrying
the sha256 of the file AS APPLIED, then runs
`scripts/check-live-ledger.py --live`.

THE BASELINE
------------
The rule applies from 0070 on. Migrations 0060 to 0069 predate the
decision; they are applied, they are frozen (Rule 11), and they are not
rewritten. They are listed in `LEGACY_LEDGER_WRITERS` with the reason
each one is exempt, so the exemption is visible in a diff rather than
being a silent grandfather clause.

`LEGACY_LEDGER_WRITERS` only ever shrinks.

WHAT IT CHECKS
--------------
For each migration in `db/migrations/` numbered 0070 or later:

  * it must not INSERT into `public.gus_migrations_applied`;
  * and it must not UPDATE or DELETE that table either -- the procedure
    owns the row, so the migration has no business touching it.

A migration is also allowed to READ the table (a proof that checks the
row count), and a READ is not a write.

The check distinguishes an INSERT from a SELECT. It looks for the
statement that WRITES to the table -- `INSERT INTO`, `UPDATE`, `DELETE
FROM` -- targeting either the schema-qualified name
(`public.gus_migrations_applied`) or the bare name, and it does not
care how the name is capitalised or whether it is quoted.

Usage:
    python3 scripts/check-migrations-do-not-write-the-ledger.py

Exit 0 = no migration from 0070 on writes the ledger; 1 = one does.
"""
from __future__ import annotations

import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
MIGRATIONS_DIR = REPO / "db" / "migrations"

#: The first migration number the rule applies to.
#:
#: The owner decided the convention on 2026-11-24. Everything numbered
#: below this is pre-decision, applied, and frozen (Rule 11).
RULE_FROM = 70

#: The migrations that write the ledger and are exempt because they
#: predate the decision.
#:
#: Each one is here DELIBERATELY. Adding a name to this list is a
#: decision to accept a migration that writes the ledger, and it is
#: visible in the diff. The list only ever shrinks.
LEGACY_LEDGER_WRITERS: dict[str, str] = {
    "0060_legacy_associations_published.sql": (
        "Creates the ledger table itself. Pre-dates the convention. "
        "Applied to live on 2026-11-17 and frozen (Rule 11)."
    ),
    "0063_record_0061_in_the_ledger.sql": (
        "Exists to back-fill the row 0061 forgot. Pre-dates the "
        "convention. Applied to live on 2026-11-19 and frozen (Rule 11)."
    ),
    "0064_reconcile_the_ledger.sql": (
        "The ledger reconciliation. Pre-dates the convention. Applied to "
        "live on 2026-11-20 and frozen (Rule 11)."
    ),
    "0067_relation_slug_normalisation.sql": (
        "Writes its own row under its PRE-RENAME name, which is why the "
        "ledger claimed one migration twice. Pre-dates the convention. "
        "Applied to live on 2026-11-23 and frozen (Rule 11). The damage "
        "is repaired forward by 0069, not by editing this file."
    ),
    "0069_rename_the_0067_ledger_row.sql": (
        "Exists ONLY to repair the row 0067 wrote for itself. "
        "Pre-dates the convention. Applied to live on 2026-11-23 and "
        "frozen (Rule 11)."
    ),
    "gus-238c-constraint-idempotence-and-ledger.sql": (
        "A GUS-chain migration, not part of the numbered chain. It "
        "records its own row. Pre-dates the convention. Applied to live "
        "on 2026-11-15 and frozen (Rule 11)."
    ),
}

#: A statement that WRITES to the ledger table.
#:
#: The table name may be schema-qualified or bare, capitalised any way,
#: and each part may be quoted independently -- `"public"."gus_migrations_applied"`
#: is legal SQL and is what a person writes when they are being careful.
#:
#: The matching happens against a WHITESPACE-NORMALISED copy of the
#: statement, so a name split across two lines is still caught.
_IDENT = r"(?:\"[^\"]+\"|`[^`]+`|[A-Za-z_][A-Za-z0-9_$]*)"
_TABLE = rf"(?:{_IDENT}\s*\.\s*)?(?:{_IDENT}\s*\.\s*)?{_IDENT}"

_WRITE_RE = re.compile(
    rf"\b(?:INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+(?P<table>{_TABLE})",
    re.IGNORECASE,
)

#: The bare table name, matched on its own. Used to tell a real write to
#: THE ledger from a write to a table whose name merely CONTAINS it
#: (`gus_migrations_applied_archive`).
_BARE_TABLE_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_$]*$")

#: A file name that starts with a four-digit migration number.
_NUMBER_RE = re.compile(r"^(\d{4})_")


def _strip_sql_comments(text: str) -> str:
    """Blank out `--` comments and `/* */` blocks, keeping line numbers.

    A commented-out INSERT is not a write. The line numbers are
    preserved so a finding can point at the real line.
    """
    out = []
    in_block = False
    for line in text.splitlines():
        stripped = line.strip()
        if in_block:
            out.append("")
            if "*/" in stripped:
                in_block = False
            continue
        if stripped.startswith("/*"):
            out.append("")
            if "*/" not in stripped:
                in_block = True
            continue
        if stripped.startswith("--"):
            out.append("")
            continue
        # A `--` at the end of a code line. Careful with a `--` inside a
        # string literal, which is rare in a migration but not
        # impossible.
        idx = line.find("--")
        if idx >= 0:
            before = line[:idx]
            if before.count("'") % 2 == 0:
                out.append(before)
                continue
        out.append(line)
    return "\n".join(out)


def migration_number(path: Path) -> int | None:
    """The four-digit number of a migration file, or None."""
    match = _NUMBER_RE.match(path.stem)
    if match is None:
        return None
    return int(match.group(1))


def _unquote(identifier: str) -> str:
    """Strip the quotes from an SQL identifier and lowercase it."""
    identifier = identifier.strip()
    if len(identifier) >= 2 and identifier[0] == identifier[-1] and identifier[0] in "\"`":
        identifier = identifier[1:-1]
    return identifier.lower()


def _matched_is_the_ledger(table_expression: str) -> bool:
    """Is the table expression the ledger, and not a table that merely
    contains its name?

    `gus_migrations_applied_archive` is a DIFFERENT table. A checker
    that matches the ledger's name inside it would fail every migration
    in the repository, and a check that fires on everything is a check
    that gets disabled.
    """
    parts = [p for p in re.split(r"\s*\.\s*", table_expression.strip()) if p]
    if not parts:
        return False
    last = _unquote(parts[-1])
    if last != "gus_migrations_applied":
        return False
    # A schema qualifier, if there is one, must be `public` -- the
    # ledger lives in `public`.
    for part in parts[:-1]:
        if _unquote(part) != "public":
            return False
    return True


def check_file(path: Path) -> list[str]:
    """Return the findings for one migration. Empty list means clean."""
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError as exc:  # pragma: no cover - unreadable file
        return [f"{path.name}: could not be read ({exc})"]

    code = _strip_sql_comments(text)
    # The whole file is matched against ONE whitespace-normalised string,
    # so a table name split across two lines is caught too. The line
    # number of each finding is recovered by counting the newlines that
    # were consumed before the match.
    #
    # The normalisation preserves the NEWLINE COUNT but not the
    # character offsets, so the line number is tracked as the string is
    # built rather than recovered afterwards.
    normalised_parts: list[str] = []
    normalised_line_of_offset: list[int] = []
    line_number = 1
    for raw_line in code.splitlines():
        words = raw_line.split()
        for word in words:
            # A space BEFORE each word, so two words never run together.
            # The space belongs to the line the word starts on.
            normalised_line_of_offset.append(line_number)
            normalised_parts.append(" ")
            for char in word:
                normalised_line_of_offset.append(line_number)
            normalised_parts.append(word)
        line_number += 1
    normalised = "".join(normalised_parts)

    findings = []
    for match in _WRITE_RE.finditer(normalised):
        table_expression = match.group("table")
        if not _matched_is_the_ledger(table_expression):
            continue
        start = match.start()
        found_line = (
            normalised_line_of_offset[start]
            if start < len(normalised_line_of_offset)
            else line_number
        )
        original_lines = code.splitlines()
        original_line = original_lines[found_line - 1] if found_line <= len(original_lines) else ""
        findings.append(
            f"{path.name}:{found_line}: this migration WRITES to the ledger "
            f"({original_line.strip()[:70]}). From {RULE_FROM:04d} on, the "
            f"apply PROCEDURE writes the ledger row -- exactly one row, "
            f"carrying the sha256 of the file as applied -- and the "
            f"migration never touches the table. A file cannot contain "
            f"its own hash, so a self-written row always carries a NULL "
            f"checksum and has to be patched out of band afterwards."
        )
    return findings


def collect_files() -> list[Path]:
    if not MIGRATIONS_DIR.is_dir():
        return []
    return sorted(MIGRATIONS_DIR.glob("*.sql"))


def main() -> int:
    print("=== from 0070 on, a migration must not write the ledger ===")
    files = collect_files()
    if not files:
        print(f"  FAIL  no migrations found in {MIGRATIONS_DIR}", file=sys.stderr)
        return 1

    findings: list[str] = []
    checked = 0
    grandfathered = 0
    for path in files:
        if path.name in LEGACY_LEDGER_WRITERS:
            grandfathered += 1
            continue
        number = migration_number(path)
        # A `gus-*` file is not part of the numbered chain. The rule is
        # about the numbered chain, and the GUS files are applied by the
        # owner directly.
        if number is None or number < RULE_FROM:
            continue
        checked += 1
        findings.extend(check_file(path))

    if not findings:
        print(f"  OK  {checked} migration(s) from {RULE_FROM:04d} on checked;")
        print("      none of them writes the ledger.")
        print(f"      ({grandfathered} pre-decision file(s) are exempt -- see")
        print("      LEGACY_LEDGER_WRITERS in this file.)")
        print()
        print("  The apply PROCEDURE writes the ledger row: exactly one")
        print("  row, carrying the sha256 of the file as applied, followed")
        print("  by scripts/check-live-ledger.py --live.")
        return 0

    print("  FAIL  a migration from 0070 on writes the ledger:", file=sys.stderr)
    for f in findings:
        print(f"    {f}", file=sys.stderr)
    print(
        "\n"
        "  Delete the INSERT (and the migration's own ledger proof, if it\n"
        "  only exists to check the row the migration wrote). The apply\n"
        "  procedure writes the row:\n"
        "\n"
        "    INSERT INTO public.gus_migrations_applied\n"
        "           (name, applied_at, applied_by, sha256, note)\n"
        "    VALUES ('0070_...', now(), 'Hermes', '<sha256 of the file as applied>',\n"
        "            'receipt docs/MIGRATION-RECEIPT-0070.md');\n"
        "\n"
        "  then run scripts/check-live-ledger.py --live.",
        file=sys.stderr,
    )
    return 1


if __name__ == "__main__":
    sys.exit(main())
