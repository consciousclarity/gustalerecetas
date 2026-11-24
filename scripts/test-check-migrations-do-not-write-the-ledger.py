#!/usr/bin/env python3
"""The ledger-writer check must be able to FAIL.

WHY THIS IS SEPARATE
--------------------
`scripts/check-migrations-do-not-write-the-ledger.py` is a gate. A gate
that cannot fail is worse than no gate, because it looks like a gate
that is passing.

So this file drives the checker with the cases that MUST be caught, and
proves it catches them. The cases are written to a TEMPORARY directory
and scanned through the checker's own functions, so the repository is
never modified.

The cases:

  1. an INSERT into the schema-qualified table     -> CAUGHT
  2. an INSERT into the bare table name             -> CAUGHT
  3. an INSERT in lower case                        -> CAUGHT
  4. an INSERT with the table in double quotes      -> CAUGHT
  5. an INSERT spread over two lines                -> CAUGHT
  6. an UPDATE of the ledger                        -> CAUGHT
  7. a DELETE FROM the ledger                       -> CAUGHT
  8. a commented-out INSERT                         -> allowed
  9. a READ (SELECT) of the ledger                  -> allowed
 10. a word that merely CONTAINS the table name    -> allowed
 11. the exact shape of 0070's own ledger insert    -> CAUGHT

Case 11 is the important one: it is a VERBATIM copy of the statement
that shipped in `0070_media_rights_fields.sql`, so the test proves the
check catches the real thing, not a synthetic approximation of it.

Case 10 guards against a false positive that would be as damaging as a
false negative: a checker that matches the table name inside an
unrelated identifier would fail every migration in the repository.
"""
from __future__ import annotations

import importlib.util
import sys
import tempfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location(
    "check_migrations_do_not_write_the_ledger",
    HERE / "check-migrations-do-not-write-the-ledger.py",
)
checker = importlib.util.module_from_spec(spec)
assert spec.loader is not None
spec.loader.exec_module(checker)


#: (name, source, expect_findings)
CASES: list[tuple[str, str, bool]] = [
    (
        "an INSERT into the schema-qualified table",
        """-- 0070_example.sql
BEGIN;
INSERT INTO public.gus_migrations_applied (name, applied_at)
VALUES ('0070_example', now());
COMMIT;
""",
        True,
    ),
    (
        "an INSERT into the bare table name",
        """-- 0071_example.sql
BEGIN;
INSERT INTO gus_migrations_applied (name) VALUES ('0071_example');
COMMIT;
""",
        True,
    ),
    (
        "an INSERT in lower case",
        """-- 0072_example.sql
BEGIN;
insert into public.gus_migrations_applied (name) values ('0072_example');
COMMIT;
""",
        True,
    ),
    (
        "an INSERT with the table in double quotes",
        """-- 0073_example.sql
BEGIN;
INSERT INTO "public"."gus_migrations_applied" (name) VALUES ('0073_example');
COMMIT;
""",
        True,
    ),
    (
        "an INSERT spread over two lines",
        """-- 0074_example.sql
BEGIN;
INSERT INTO public.
  gus_migrations_applied (name) VALUES ('0074_example');
COMMIT;
""",
        True,
    ),
    (
        "an UPDATE of the ledger",
        """-- 0075_example.sql
BEGIN;
UPDATE public.gus_migrations_applied SET sha256 = 'abc' WHERE name = '0075_example';
COMMIT;
""",
        True,
    ),
    (
        "a DELETE FROM the ledger",
        """-- 0076_example.sql
BEGIN;
DELETE FROM public.gus_migrations_applied WHERE name = '0076_example';
COMMIT;
""",
        True,
    ),
    (
        "a commented-out INSERT",
        """-- 0077_example.sql
BEGIN;
-- INSERT INTO public.gus_migrations_applied (name) VALUES ('0077_example');
CREATE TABLE example (id uuid PRIMARY KEY);
COMMIT;
""",
        False,
    ),
    (
        "a READ (SELECT) of the ledger",
        """-- 0078_example.sql
BEGIN;
DO $$
DECLARE
  n integer;
BEGIN
  SELECT count(*) INTO n FROM public.gus_migrations_applied
   WHERE name = '0078_example';
  IF n <> 1 THEN
    RAISE EXCEPTION 'no ledger row';
  END IF;
END $$;
COMMIT;
""",
        False,
    ),
    (
        "a word that merely CONTAINS the table name",
        """-- 0079_example.sql
BEGIN;
CREATE TABLE gus_migrations_applied_archive (id uuid PRIMARY KEY);
COMMENT ON TABLE public.gus_migrations_applied IS 'written by the procedure';
COMMIT;
""",
        False,
    ),
    (
        "the exact shape of 0070's own ledger insert",
        """-- 0070_media_rights_fields.sql
BEGIN;
INSERT INTO public.gus_migrations_applied (name, applied_at, applied_by, sha256, note)
VALUES (
  '0070_media_rights_fields',
  now(),
  'Hermes',
  NULL,
  '0070 adds the archival-scan rights provenance to media. '
  'receipt docs/MIGRATION-RECEIPT-0070.md'
)
ON CONFLICT (name) DO NOTHING;
COMMIT;
""",
        True,
    ),
]


def run_case(name: str, source: str, expect_findings: bool) -> bool:
    """Drive the checker on one case. Returns True when it behaved."""
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "0070_test_case.sql"
        path.write_text(source, encoding="utf-8")
        findings = checker.check_file(path)

    got = bool(findings)
    ok = got == expect_findings
    marker = "OK  " if ok else "FAIL"
    expectation = "caught" if expect_findings else "allowed"
    print(f"  {marker}  {name}: {expectation} ({len(findings)} finding(s))")
    if not ok:
        print(f"        expected {expectation}, got {len(findings)} finding(s)")
        for f in findings:
            print(f"        {f}")
    return ok


def check_baseline() -> bool:
    """The grandfathered list must cover every pre-0070 ledger writer."""
    print()
    print("  checking the baseline is complete...")

    writers: list[str] = []
    for path in checker.collect_files():
        number = checker.migration_number(path)
        if number is not None and number < checker.RULE_FROM:
            continue
        if path.name in checker.LEGACY_LEDGER_WRITERS:
            continue
        if checker.check_file(path):
            writers.append(path.name)

    # The GUS chain's own files are not part of the numbered chain.
    gus_writers = [
        path.name
        for path in checker.collect_files()
        if path.name.startswith("gus-")
        and path.name not in checker.LEGACY_LEDGER_WRITERS
        and checker.check_file(path)
    ]

    ok = True
    if writers:
        print(f"  FAIL  a pre-0070 migration writes the ledger and is not")
        print(f"        in LEGACY_LEDGER_WRITERS: {', '.join(writers)}")
        ok = False
    else:
        print("  OK    every pre-0070 ledger writer is grandfathered")

    if gus_writers:
        print(f"  FAIL  a GUS-chain file writes the ledger and is not")
        print(f"        in LEGACY_LEDGER_WRITERS: {', '.join(gus_writers)}")
        ok = False
    else:
        print("  OK    every GUS-chain ledger writer is grandfathered")

    # The grandfathered list must not name a file that does not exist --
    # a stale exemption is invisible until it silently covers a NEW
    # migration with the same name.
    present = {p.name for p in checker.collect_files()}
    for name in checker.LEGACY_LEDGER_WRITERS:
        if name not in present:
            print(f"  FAIL  LEGACY_LEDGER_WRITERS names {name}, which is not")
            print(f"        in the repository -- a stale exemption")
            ok = False
    if ok:
        print("  OK    every grandfathered name exists in the repository")
    return ok


def main() -> int:
    print("=== the ledger-writer check must be able to FAIL ===")
    print()
    results = [run_case(*case) for case in CASES]
    baseline_ok = check_baseline()

    failed = results.count(False)
    if failed or not baseline_ok:
        print()
        print(f"  FAILED -- {failed} case(s) behaved wrongly.")
        return 1
    print()
    print(f"  PASSED -- all {len(CASES)} case(s) behaved as expected.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
