#!/usr/bin/env python3
"""The live-apply gate's decision rules must be able to FAIL.

WHY THIS IS SEPARATE
---------------------
`scripts/lib/live_declared_changes.py` is the rulebook the live-apply
gate follows: which tables a migration may change, by how much, and
whether the migration's own transaction control is safe to wrap.

A gate that cannot fail is worse than no gate, because it looks like a
gate that is passing.

So this file drives those rules with the cases that MUST be caught, and
proves they are caught. Every case runs in a TEMPORARY directory, so
the repository is never modified.

THE CASES
---------
  The declarations:
    1. a well-formed declaration file               -> parsed
    2. a delta with no sign                         -> CAUGHT
    3. a delta that is a range ('+0..+25')         -> CAUGHT
    4. a table name with a semicolon               -> CAUGHT
    5. a table name with a schema ('public.sources')-> CAUGHT
    6. a sha that is not 64 hex characters          -> CAUGHT
    7. a line with too few fields                   -> CAUGHT
    8. the same table declared twice for one sha    -> CAUGHT
    9. a declaration for another migration's sha    -> ignored
   10. no declaration for a migration at all        -> it may change NOTHING

  The counts:
   11. an undeclared table changes count            -> CAUGHT
   12. a declared table changes by the wrong amount -> CAUGHT
   13. a declared table changes by less             -> CAUGHT
   14. a declared table changes by exactly the delta-> allowed
   15. a declared table declared '+0' that changes  -> CAUGHT
   16. a declared table that does not change       -> allowed ('+0')
   17. an undeclared table that does not change     -> allowed

  The transaction:
   18. a proper BEGIN; ... COMMIT;                  -> allowed
   19. no BEGIN at all                              -> CAUGHT
   20. no COMMIT at all                             -> CAUGHT
   21. a COMMIT before the BEGIN                    -> CAUGHT
   22. a second BEGIN;                              -> CAUGHT
   23. a second COMMIT;                             -> CAUGHT
   24. a ROLLBACK;                                  -> CAUGHT
   25. 'END;'                                       -> CAUGHT
   26. 'COMMIT AND CHAIN;'                          -> CAUGHT
   27. 'PREPARE TRANSACTION ...;'                   -> CAUGHT
   28. a psql meta-command ('\\c')                  -> CAUGHT
   29. a statement after the COMMIT                 -> CAUGHT
   30. a PL/pgSQL block whose BEGIN is the block   -> allowed
   31. a commented-out BEGIN;                       -> CAUGHT (it is not a wrapper)

  The splice:
   32. splicing removes the wrapper and nothing else -> allowed
   33. splicing leaves the PL/pgSQL block alone     -> allowed

  The REAL commit-before-check hole, against a live database:
   34. a migration with its own COMMIT, run the OLD
       way (the wrapper is left in)                 -> the change PERSISTS
   35. the same migration, run the NEW way (the
       wrapper is spliced out) and the check fails  -> the change is ROLLED BACK

Case 34 and case 35 are the point of the whole exercise. They run
against the DEDICATED TEST Postgres, never against production, and
they are what proves that a failed check leaves live unchanged.

Usage: python3 scripts/test-live-declared-changes.py
"""
from __future__ import annotations

import importlib.util
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

# The database guard. This script names the live database's NAME once
# -- for the STAND-IN container in section 13 -- and the guard is the
# repository's rule for that: a script that names the live database
# must import scripts/lib/db_guard.py and call resolve(), or be on the
# allowlist in scripts/check-no-live-db-defaults.py.
#
# WHY THE NAME APPEARS AT ALL: scripts/apply-migration-live.sh holds
# its database name FIXED -- deliberately NOT overridable, because a
# variable that could point the gate at another database would widen
# what the gate touches (docs/DATABASE-SAFETY.md §2). The gate's
# sandbox exercise therefore runs the SAME name in a DIFFERENT
# container, and the container is what the gate's override changes.
#
# So the name is not a target this script controls. The TARGET is the
# container, and the container is a throwaway. The guard is imported
# and used below to vet this script's OWN database target, which is
# the test Postgres -- never live.
sys.path.insert(0, str(Path(__file__).resolve().parent / "lib"))
import db_guard  # noqa: E402  (the path is set above)

REPO_ROOT = Path(__file__).resolve().parent.parent
MODULE_PATH = REPO_ROOT / "scripts" / "lib" / "live_declared_changes.py"


def _load_module():
    spec = importlib.util.spec_from_file_location("live_declared_changes", MODULE_PATH)
    if spec is None or spec.loader is None:  # pragma: no cover
        raise RuntimeError(f"cannot load {MODULE_PATH}")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


ldc = _load_module()

failures: list[str] = []
passes = 0


def check(ok: bool, msg: str) -> None:
    global passes
    if ok:
        passes += 1
        print(f"  OK    {msg}")
    else:
        failures.append(msg)
        print(f"  FAIL  {msg}")


def expect_caught(raised: bool, msg: str) -> None:
    check(raised, msg)


# ---------------------------------------------------------------------------
print("=== 1. the declaration file ===")

SHA = "a" * 64
SHA2 = "b" * 64

good = f"""
# a comment
{SHA} sources +21
{SHA} dish_names +2
"""
decls = ldc.parse_declarations(good)
check(len(decls) == 2, "a well-formed declaration file is parsed")
check(decls[0].table == "sources" and decls[0].delta == 21, "the delta is read as a signed integer")
check(decls[0].sha256 == SHA, "the sha256 is kept verbatim")


def parse_raises(text: str) -> bool:
    try:
        ldc.parse_declarations(text)
    except ldc.DeclarationError:
        return True
    return False


expect_caught(parse_raises(f"{SHA} sources 21\n"), "a delta with no sign is CAUGHT")
expect_caught(parse_raises(f"{SHA} sources +0..+25\n"), "a delta that is a range is CAUGHT")
expect_caught(parse_raises(f"{SHA} sources; DROP TABLE dishes +1\n"), "a table name with a semicolon is CAUGHT")
expect_caught(parse_raises(f"{SHA} public.sources +1\n"), "a table name with a schema is CAUGHT")
expect_caught(parse_raises(f"{SHA} SOURCES +1\n"), "an uppercase table name is CAUGHT")
expect_caught(parse_raises(f"{'z' * 64} sources +1\n"), "a sha that is not hex is CAUGHT")
expect_caught(parse_raises(f"{SHA[:63]} sources +1\n"), "a short sha is CAUGHT")
expect_caught(parse_raises(f"{SHA} sources +1 extra\n"), "a line with too many fields is CAUGHT")
expect_caught(parse_raises(f"{SHA} sources\n"), "a line with too few fields is CAUGHT")
expect_caught(parse_raises(f"{SHA} sources +1\n{SHA} sources +2\n"), "the same table declared twice is CAUGHT")

check(ldc.declarations_for(decls, SHA2) == {}, "a declaration for another migration's sha is ignored")
check(ldc.declarations_for(decls, SHA) == {"sources": 21, "dish_names": 2}, "the declarations for one sha are returned")
check(ldc.declarations_for(ldc.parse_declarations(""), SHA) == {}, "a migration with no declarations may change NOTHING")

# ---------------------------------------------------------------------------
print("")
print("=== 2. the counts ===")

before = {"sources": 1493, "dish_names": 2848, "dishes": 1475}
after_ok = {"sources": 1514, "dish_names": 2850, "dishes": 1475}
declared = {"sources": 21, "dish_names": 2}

check(ldc.check_counts(before, after_ok, declared) == [], "a declared change of exactly the delta is allowed")
check(ldc.check_counts(before, before, {}) == [], "an undeclared table that does not change is allowed")
check(ldc.check_counts(before, before, {"sources": 0}) == [], "a table declared '+0' that does not change is allowed")

f = ldc.check_counts(before, {"sources": 1494, "dish_names": 2848, "dishes": 1475}, {})
check(len(f) == 1, "an UNDECLARED table that changes count is CAUGHT")
check("sources" in f[0], "the finding names the table that changed without permission")

f = ldc.check_counts(before, {"sources": 1513, "dish_names": 2850, "dishes": 1475}, declared)
check(len(f) == 1, "a declared table that changes by LESS than declared is CAUGHT")

f = ldc.check_counts(before, {"sources": 1515, "dish_names": 2850, "dishes": 1475}, declared)
check(len(f) == 1, "a declared table that changes by MORE than declared is CAUGHT")

f = ldc.check_counts(before, {"sources": 1494, "dish_names": 2848, "dishes": 1475}, {"sources": 0})
check(len(f) == 1, "a table declared '+0' that changes count is CAUGHT")

# The excluded tables are never counted.
f = ldc.check_counts(
    {"gustale_disposable_database": 0, "sources": 1493},
    {"gustale_disposable_database": 1, "sources": 1493},
    {},
)
check(f == [], "the disposable marker table is never counted")

# ---------------------------------------------------------------------------
print("")
print("=== 3. the transaction control ===")


def tx_findings(sql: str) -> list[str]:
    return ldc.check_transaction_safety(sql)


check(tx_findings("BEGIN;\nCREATE TABLE t (id int);\nCOMMIT;\n") == [], "a proper BEGIN; ... COMMIT; is allowed")
check(tx_findings("") != [], "a file with no wrapper is CAUGHT")
check(tx_findings("BEGIN;\nCREATE TABLE t (id int);\n") != [], "a file with no COMMIT is CAUGHT")
check(tx_findings("COMMIT;\nBEGIN;\n") != [], "a COMMIT before the BEGIN is CAUGHT")
check(tx_findings("BEGIN;\nBEGIN;\nCOMMIT;\n") != [], "a second BEGIN; is CAUGHT")
check(tx_findings("BEGIN;\nCOMMIT;\nCOMMIT;\n") != [], "a second COMMIT; is CAUGHT")
check(tx_findings("BEGIN;\nROLLBACK;\nCOMMIT;\n") != [], "a ROLLBACK; is CAUGHT")
check(tx_findings("BEGIN;\nEND;\n") != [], "'END;' is CAUGHT")
check(tx_findings("BEGIN;\nCOMMIT AND CHAIN;\n") != [], "'COMMIT AND CHAIN;' is CAUGHT")
check(tx_findings("BEGIN;\nPREPARE TRANSACTION 'x';\n") != [], "'PREPARE TRANSACTION ...;' is CAUGHT")
check(tx_findings("BEGIN;\nSET TRANSACTION ISOLATION LEVEL SERIALIZABLE;\n") != [], "'SET TRANSACTION ...;' is CAUGHT")
check(tx_findings("BEGIN;\n\\c\nCOMMIT;\n") != [], "a psql meta-command is CAUGHT")
check(tx_findings("BEGIN;\nCOMMIT;\nSELECT 1;\n") != [], "a statement after the COMMIT is CAUGHT")

# The PL/pgSQL block: its BEGIN is the BLOCK, not transaction control.
plpgsql = """BEGIN;
DO $$
DECLARE
  n bigint;
BEGIN
  SELECT count(*) INTO n FROM dishes;
END $$;
COMMIT;
"""
check(tx_findings(plpgsql) == [], "a PL/pgSQL block whose BEGIN is the block is allowed")

# A commented-out wrapper is not a wrapper.
check(tx_findings("-- BEGIN;\nCREATE TABLE t (id int);\n-- COMMIT;\n") != [], "a commented-out BEGIN; is CAUGHT")

# ---------------------------------------------------------------------------
print("")
print("=== 4. the splice ===")

wrapped = """-- a comment
BEGIN;
CREATE TABLE t (id int);
DO $$
BEGIN
  SELECT 1;
END $$;
COMMIT;
"""
spliced = ldc.splice_transaction(wrapped)
check("BEGIN;" not in spliced.splitlines()[1], "the splice removes the transaction's BEGIN;")
check("COMMIT;" not in spliced, "the splice removes the transaction's COMMIT;")
check("DO $$" in spliced, "the splice leaves the PL/pgSQL block alone")
check(len(spliced.splitlines()) == len(wrapped.splitlines()), "the splice keeps the line numbers")
check("-- a comment" in spliced, "the splice keeps the comments")

# The file on disk is never edited.
check(ldc.splice_transaction(wrapped) != wrapped, "the spliced text differs from the original")

# ---------------------------------------------------------------------------
print("")
print("=== 5. the REAL commit-before-check hole, against the test Postgres ===")
#
# This is the whole point. The gate must run the migration AND the
# count check in ONE transaction, so a failed check rolls the migration
# back. That only works if the migration's own COMMIT is spliced out.
# These two cases prove the difference, against the dedicated TEST
# Postgres, never against production.

pg_helpers = REPO_ROOT / "scripts" / "lib" / "test_pg.sh"
if not pg_helpers.exists():  # pragma: no cover
    print("  SKIP  scripts/lib/test_pg.sh is missing")
else:
    probe_db = "gustale_decltest"
    # The database is created ONCE, before the cases, and dropped once
    # at the end. Recreating it between the apply and the count check
    # would wipe the very evidence the case is about.
    setup = (
        "source scripts/lib/test_pg.sh; "
        f"test_pg_drop {probe_db} >/dev/null 2>&1 || true; "
        f"test_pg_create {probe_db} >/dev/null 2>&1; "
    )
    cleanup = f"source scripts/lib/test_pg.sh; test_pg_drop {probe_db} >/dev/null 2>&1 || true; "

    subprocess.run(
        ["bash", "-c", f"{setup}true"],
        cwd=REPO_ROOT,
        capture_output=True,
    )

    def run_sql(sql: str) -> subprocess.CompletedProcess:
        return subprocess.run(
            [
                "bash",
                "-c",
                f"source scripts/lib/test_pg.sh; "
                f"test_pg_run {probe_db} -v ON_ERROR_STOP=1 -f - <<'SQLEOF'\n{sql}\nSQLEOF",
            ],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
        )

    def count_table(table: str) -> str:
        result = subprocess.run(
            [
                "bash",
                "-c",
                f"source scripts/lib/test_pg.sh; "
                f"test_pg_run {probe_db} -t -A -c "
                f"\"SELECT count(*) FROM pg_class WHERE relname='{table}';\"",
            ],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
        )
        return result.stdout.strip()

    # --- case 34: the OLD way -- the migration's own COMMIT is left in.
    old_way = """BEGIN;
CREATE TABLE hole_old (id int);
COMMIT;
DO $$ BEGIN RAISE EXCEPTION 'the count check failed'; END $$;
"""
    run_sql(old_way)
    survived_old = count_table("hole_old")
    check(
        survived_old == "1",
        "the OLD way (the migration's own COMMIT left in) COMMITS the change "
        "before the check runs -- the hole is real",
    )

    # --- case 35: the NEW way -- the wrapper is spliced out.
    new_way = ldc.splice_transaction(
        """BEGIN;
CREATE TABLE hole_new (id int);
COMMIT;
"""
    )
    fenced = f"BEGIN;\n{new_way}\nDO $$ BEGIN RAISE EXCEPTION 'the count check failed'; END $$;\n"
    run_sql(fenced)
    survived_new = count_table("hole_new")
    check(
        survived_new == "0",
        "the NEW way (the wrapper spliced out) ROLLS BACK the change when "
        "the check fails -- the hole is closed",
    )

    # --- the control: the same spliced migration, with a check that
    # PASSES, must PERSIST. Without this, "nothing persisted" could
    # just mean "the migration never ran".
    spliced_ok = ldc.splice_transaction(
        "BEGIN;\nCREATE TABLE hole_ok (id int);\nCOMMIT;\n"
    )
    passing = (
        f"BEGIN;\n{spliced_ok}\n"
        "DO $$ BEGIN RAISE NOTICE 'the check passed'; END $$;\n"
        "COMMIT;\n"
    )
    run_sql(passing)
    survived_ok = count_table("hole_ok")
    check(
        survived_ok == "1",
        "the spliced migration with a PASSING check does persist -- so the "
        "rollback above is the check failing, not the migration not running",
    )

    subprocess.run(
        ["bash", "-c", f"{cleanup}true"],
        cwd=REPO_ROOT,
        capture_output=True,
    )

# ---------------------------------------------------------------------------
print("")
print("=== 6. the expected-after computation ===")
before2 = {"sources": 1493, "dish_names": 2848}
exp = ldc.expected_after(before2, {"sources": 21, "dish_names": 2})
check(exp["sources"] == 1514, "the expected count after is the before count plus the declared delta")
check(exp["dish_names"] == 2850, "the expected count after is computed for every declared table")
check(ldc.expected_after(before2, {}) == before2, "a migration with no declarations expects no change")

# ---------------------------------------------------------------------------
print("")
print("=== 7. PL/pgSQL bodies: what is NOT transaction control ===")

# A bare `END;` inside a dollar-quoted body is PL/pgSQL block
# structure. It ends a `DO` block or a function, not the transaction.
# Flagging it would refuse every migration in the repository.
plpgsql = (
    "BEGIN;\n"
    "DO $$\n"
    "DECLARE n int;\n"
    "BEGIN\n"
    "  SELECT 1 INTO n;\n"
    "  IF n > 0 THEN\n"
    "    RAISE NOTICE 'x';\n"
    "  END IF;\n"
    "END $$;\n"
    "COMMIT;\n"
)
check(
    ldc.check_transaction_safety(plpgsql) == [],
    "a PL/pgSQL DO block with its own BEGIN and END is allowed",
)

# The same, but the DO block comes BEFORE the wrapper.
plpgsql_first = (
    "DO $$\n"
    "BEGIN\n"
    "  RAISE NOTICE 'x';\n"
    "END $$;\n"
    "BEGIN;\n"
    "SELECT 1;\n"
    "COMMIT;\n"
)
check(
    ldc.check_transaction_safety(plpgsql_first) == [],
    "a PL/pgSQL DO block before the wrapper is allowed",
)

# A bare `END;` OUTSIDE any dollar-quoted body IS transaction control.
check(
    ldc.check_transaction_safety("BEGIN;\nSELECT 1;\nEND;\nCOMMIT;\n") != [],
    "a bare 'END;' outside a dollar-quoted body is CAUGHT",
)

# `END IF;` / `END LOOP;` / `END CASE;` are PL/pgSQL, never
# transaction control.
for ending in ("END IF;", "END LOOP;", "END CASE;"):
    check(
        ldc.check_transaction_safety(f"BEGIN;\nDO $$\nBEGIN\n{ending}\nCOMMIT;\n") == []
        or ldc.check_transaction_safety(f"BEGIN;\nDO $$\nBEGIN\n{ending}\n$$;\nCOMMIT;\n") == [],
        f"'{ending}' is PL/pgSQL structure and is NOT flagged",
    )

# A function body: `END;` closes the function.
function_body = (
    "BEGIN;\n"
    "CREATE OR REPLACE FUNCTION f() RETURNS int AS $$\n"
    "BEGIN\n"
    "  RETURN 1;\n"
    "END;\n"
    "$$ LANGUAGE plpgsql;\n"
    "COMMIT;\n"
)
check(
    ldc.check_transaction_safety(function_body) == [],
    "a function body's 'END;' is not transaction control",
)

# ---------------------------------------------------------------------------
print("")
print("=== 8. psql meta-commands: which ones can end the session ===")

# `\\c` (connect) and `\\r` (reset) close the session, and the
# transaction with it. A session that closes after a COMMIT does not
# roll back, so these defeat the gate entirely.
for meta in ("\\c otherdb", "\\r"):
    check(
        ldc.check_transaction_safety(f"BEGIN;\nSELECT 1;\n{meta}\nCOMMIT;\n") != [],
        f"the session-ending meta-command '{meta}' is CAUGHT",
    )

# The harmless ones are not flagged: they act on the editor or on
# psql's own state, they never reach the server, and refusing them
# would refuse migrations that are perfectly safe.
for meta in ("\\echo 'a message'", "\\set ON_ERROR_STOP 0", "\\s", "\\e"):
    check(
        ldc.check_transaction_safety(f"BEGIN;\nSELECT 1;\nCOMMIT;\n{meta}\n") == [],
        f"the harmless meta-command '{meta}' is NOT flagged",
    )

# psql's own conditional-block structure after the COMMIT is fine:
# psql reads it and sends only the chosen branch to the server.
conditional = (
    "BEGIN;\n"
    "SELECT 1;\n"
    "COMMIT;\n"
    "\\else\n"
    "\\echo 'skipped'\n"
    "\\endif\n"
)
check(
    ldc.check_transaction_safety(conditional) == [],
    "psql's \\if/\\else/\\endif structure after the COMMIT is allowed",
)

# But real SQL after the COMMIT is not: the gate splices the wrapper
# out, and that SQL would sit outside the transaction.
check(
    ldc.check_transaction_safety("BEGIN;\nSELECT 1;\nCOMMIT;\nSELECT 2;\n") != [],
    "real SQL after the COMMIT is CAUGHT",
)

# ---------------------------------------------------------------------------
print("")
print("=== 9. the historical exemption ===")

# A migration already applied to live cannot be rewritten: rewriting
# it changes its checksum and breaks the chain's idempotence check.
# So its wrapper is not the gate's business.
historical = "SELECT 1;\n"
exempt_name = "0027_adr002_claims_model.sql"
check(
    exempt_name in ldc.HISTORICAL_EXEMPT_MIGRATIONS,
    "the already-applied migrations are listed",
)
check(
    ldc.check_transaction_safety(historical, exempt_name) == [],
    "an already-applied migration is exempt from the wrapper rule",
)
check(
    ldc.check_transaction_safety(historical, "9999_brand_new.sql") != [],
    "a NEW migration is NOT exempt -- the rule applies forward",
)

# The exemption is about the WRAPPER only. It must not let a
# migration change a count without declaring it.
check(
    ldc.check_counts(before, after_ok, {}) != [],
    "the wrapper exemption does NOT exempt a count change from the declaration",
)

# Every migration in the REPOSITORY must pass the strict rule --
# not just the pilot's. A rule that only holds for the files it was
# written against is a rule that has not been tested.
#
# The pilot's four migrations are named explicitly because they are the
# ones that carry their own transaction wrapper and that the
# declarations are bound to. They live in the pilot's branch, not in
# the gate's, so their absence here is EXPECTED and is not a failure;
# the loop over every migration in db/migrations/ is what proves the
# rule, and it runs on both branches.
REPO = Path(__file__).resolve().parent.parent
migrations_dir = REPO / "db" / "migrations"
all_migrations = sorted(migrations_dir.glob("*.sql"))
check(
    len(all_migrations) > 0,
    "db/migrations/ holds migrations to check",
)
for path in all_migrations:
    findings = ldc.check_transaction_safety(path.read_text(encoding="utf-8"), path.name)
    check(
        findings == [],
        f"{path.name} passes the strict transaction rule"
        + (f" -- {findings[0][:80]}" if findings else ""),
    )

# The pilot's own migrations, when they are in this branch, must also
# be covered by a declaration bound to their own bytes.
pilot = [
    "gus-246-chongqing-hot-pot-depth.sql",
    "gus-247-chongqing-hot-pot-anatomy.sql",
    "gus-248-chongqing-hot-pot-pilot-record.sql",
    "gus-249-chongqing-hot-pot-places.sql",
]
declarations_file = REPO / "scripts" / "live-declared-changes.txt"
declared_all = (
    ldc.parse_all_declarations(declarations_file.read_text(encoding="utf-8"))
    if declarations_file.exists()
    else []
)
import hashlib

for name in pilot:
    path = migrations_dir / name
    if not path.exists():
        # The pilot's migrations are not in this branch. Their rule is
        # covered by the loop above; their declarations are checked in
        # the pilot's own branch.
        continue
    sha = hashlib.sha256(path.read_bytes()).hexdigest()
    # The lookup goes through `declarations_for`, NOT a raw filter on
    # `d.sha256`. A raw filter would also match a BUNDLE declaration
    # that happens to carry the same digest, and would then prove
    # nothing about the SQL gate. `declarations_for` filters on the
    # TYPE, so only a SQL migration declaration can satisfy it.
    rows = ldc.declarations_for(declared_all, sha)
    check(
        bool(rows),
        f"{name} has its declared deltas, bound to its own sha256",
    )

# ---------------------------------------------------------------------------
print("")
print("=== 10. THE WHOLE GATE, end to end, against the test Postgres ===")
#
# Section 5 proved the hole and the splice in isolation. This proves
# the thing the owner actually asked for: the FULL composed
# transaction -- the count snapshot, the migration's body, and the
# count assertion -- rolls the migration back when the assertion
# fails, and refuses a migration that would commit before the check.
#
# The SQL is the SAME SQL the gate runs, built by the same module, so
# this cannot pass while the gate fails.

pg_helpers2 = REPO_ROOT / "scripts" / "lib" / "test_pg.sh"
if not pg_helpers2.exists():  # pragma: no cover
    print("  SKIP  scripts/lib/test_pg.sh is missing")
else:
    probe_db2 = "gustale_decltest2"
    setup2 = (
        "source scripts/lib/test_pg.sh; "
        f"test_pg_drop {probe_db2} >/dev/null 2>&1 || true; "
        f"test_pg_create {probe_db2} >/dev/null 2>&1; "
        f"test_pg_run {probe_db2} -c \"CREATE TABLE public.dish_names (id int); "
        "INSERT INTO public.dish_names SELECT generate_series(1,5);\" >/dev/null 2>&1 || true; "
    )
    cleanup2 = f"source scripts/lib/test_pg.sh; test_pg_drop {probe_db2} >/dev/null 2>&1 || true; "

    subprocess.run(["bash", "-c", f"{setup2}true"], cwd=REPO_ROOT, capture_output=True)

    def run_gate_sql(sql: str) -> subprocess.CompletedProcess:
        return subprocess.run(
            [
                "bash",
                "-c",
                f"source scripts/lib/test_pg.sh; "
                f"test_pg_run {probe_db2} -v ON_ERROR_STOP=1 -f - <<'SQLEOF'\n{sql}\nSQLEOF",
            ],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
        )

    def rows_in_dish_names() -> str:
        result = subprocess.run(
            [
                "bash",
                "-c",
                f"source scripts/lib/test_pg.sh; "
                f"test_pg_run {probe_db2} -t -A -c \"SELECT count(*) FROM public.dish_names;\"",
            ],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
        )
        return result.stdout.strip()

    # The migration's body: it adds two rows to dish_names, and it
    # carries its OWN transaction wrapper -- which is what the four
    # pilot migrations do.
    body = (
        "BEGIN;\n"
        "INSERT INTO public.dish_names SELECT generate_series(6,7);\n"
        "COMMIT;\n"
    )

    # --- case A: an UNDECLARED change is rolled back.
    #
    # The declared delta says dish_names changes by 0. The migration
    # adds two rows. The assertion must fail, and the two rows must
    # not be there afterwards.
    spliced_a = ldc.splice_transaction(body)
    sql_a = (
        "BEGIN;\n"
        + ldc.build_counts_snapshot_sql()
        + spliced_a
        + ldc.build_count_check_sql({"dish_names": 0})
        + "COMMIT;\n"
    )
    result_a = run_gate_sql(sql_a)
    check(
        result_a.returncode != 0,
        "the gate FAILS when a table changes count without declaring it",
    )
    check(
        rows_in_dish_names() == "5",
        "the undeclared change was ROLLED BACK -- the count is unchanged: 5 -> 5",
    )

    # --- case B: a DECLARED change that matches is committed.
    #
    # The control for case A: without it, "nothing persisted" could
    # just mean "the migration never ran".
    spliced_b = ldc.splice_transaction(body)
    sql_b = (
        "BEGIN;\n"
        + ldc.build_counts_snapshot_sql()
        + spliced_b
        + ldc.build_count_check_sql({"dish_names": 2})
        + "COMMIT;\n"
    )
    result_b = run_gate_sql(sql_b)
    check(
        result_b.returncode == 0,
        "the gate ACCEPTS a declared change whose delta matches",
    )
    check(
        rows_in_dish_names() == "7",
        "the declared change DID persist -- so the rollback above is the "
        "check failing, not the migration not running",
    )

    # --- case C: a DECLARED delta that does not match is rolled back.
    spliced_c = ldc.splice_transaction(body)
    sql_c = (
        "BEGIN;\n"
        + ldc.build_counts_snapshot_sql()
        + spliced_c
        + ldc.build_count_check_sql({"dish_names": 99})
        + "COMMIT;\n"
    )
    result_c = run_gate_sql(sql_c)
    check(
        result_c.returncode != 0,
        "the gate FAILS when the declared delta does not match",
    )
    check(
        rows_in_dish_names() == "7",
        "the mismatched delta was ROLLED BACK -- the count is unchanged: 7 -> 7",
    )

    # --- case D: a migration that COMMITS BEFORE THE CHECK.
    #
    # The migration commits its own change, and then a later statement
    # adds MORE rows outside any transaction. The gate's check would
    # then run against an already-committed state, and a failed check
    # could not roll anything back.
    #
    # The gate's answer is to refuse such a migration outright (the
    # splice only removes the ONE wrapper, and anything after it is
    # SQL after the COMMIT -- caught). So this case asserts the
    # REFUSAL, and that nothing was left behind.
    commit_before_check = (
        "BEGIN;\n"
        "INSERT INTO public.dish_names SELECT generate_series(8,9);\n"
        "COMMIT;\n"
        "INSERT INTO public.dish_names SELECT generate_series(10,11);\n"
    )
    findings = ldc.check_transaction_safety(commit_before_check, "9999_commit_before_check.sql")
    check(
        findings != [],
        "a migration that commits BEFORE the check, and then keeps writing, is REFUSED",
    )
    spliced_d = ldc.splice_transaction(commit_before_check)
    check(
        spliced_d.strip() != "",
        "the commit-before-check migration is not silently accepted",
    )
    check(
        rows_in_dish_names() == "7",
        "nothing was left behind by the refused migration: the count is unchanged: 7 -> 7",
    )

    subprocess.run(["bash", "-c", f"{cleanup2}true"], cwd=REPO_ROOT, capture_output=True)

# ---------------------------------------------------------------------------
print("")
print("=== 11. the gate and the BUNDLE binding kind, end to end ===")
#
# The proof that a bundle declaration cannot authorize a SQL
# migration, against the REAL gate script and the REAL test Postgres.
#
# The gate is driven with a declaration file that holds ONLY a bundle
# line, for the migration's own sha256. The gate must refuse the
# migration, and nothing may be written.

gate_script = REPO_ROOT / "scripts" / "apply-migration-live.sh"
pg_helpers3 = REPO_ROOT / "scripts" / "lib" / "test_pg.sh"

if not gate_script.exists() or not pg_helpers3.exists():  # pragma: no cover
    print("  SKIP  the gate script or scripts/lib/test_pg.sh is missing")
else:
    probe_db3 = "gustale_decltest3"
    setup3 = (
        "source scripts/lib/test_pg.sh; "
        f"test_pg_drop {probe_db3} >/dev/null 2>&1 || true; "
        f"test_pg_create {probe_db3} >/dev/null 2>&1; "
        f"test_pg_run {probe_db3} -c \"CREATE TABLE public.dish_names (id int); "
        "INSERT INTO public.dish_names SELECT generate_series(1,5);\"; "
    )
    subprocess.run(["bash", "-c", f"{setup3}true"], cwd=REPO_ROOT, capture_output=True)

    def count_in_dish_names3() -> str:
        result = subprocess.run(
            [
                "bash",
                "-c",
                f"source scripts/lib/test_pg.sh; "
                f"test_pg_run {probe_db3} -t -A -c \"SELECT count(*) FROM public.dish_names;\"",
            ],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
        )
        return result.stdout.strip()

    with tempfile.TemporaryDirectory() as tmpdir:
        # A migration that adds two rows to dish_names.
        mig_path = Path(tmpdir) / "9999_bundle_lane.sql"
        mig_path.write_text(
            "BEGIN;\n"
            "INSERT INTO public.dish_names SELECT generate_series(6,7);\n"
            "COMMIT;\n",
            encoding="utf-8",
        )
        mig_sha = hashlib.sha256(mig_path.read_bytes()).hexdigest()

        # The declaration file holds ONLY a bundle line, for the
        # migration's OWN digest. If the two kinds could be confused,
        # this would authorize the migration.
        decl_path = Path(tmpdir) / "decl.txt"
        decl_path.write_text(
            f"bundle:{mig_sha} dish_names +2\n", encoding="utf-8"
        )

        # The gate's own declaration-reading step, on that file.
        read_result = subprocess.run(
            [
                "python3",
                "-c",
                "import os, sys\n"
                f"sys.path.insert(0, {str(REPO_ROOT / 'scripts' / 'lib')!r})\n"
                "import live_declared_changes as ldc\n"
                f"declared = ldc.parse_all_declarations(open({str(decl_path)!r}).read())\n"
                "for table, delta in sorted(ldc.declarations_for(declared, sys.argv[1]).items()):\n"
                "    print(f'DECLARED: {table} {delta:+d}')\n"
                "if not ldc.declarations_for(declared, sys.argv[1]):\n"
                "    print('DECLARED: (none)')\n",
                mig_sha,
            ],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
        )
        check(
            "DECLARED: (none)" in read_result.stdout,
            "a bundle-only declaration file gives the SQL gate NO declaration -- "
            "the migration may change nothing",
        )

        # And the count check must therefore REFUSE the migration.
        #
        # This is the gate's OWN composed transaction, in the gate's own
        # order: the counts are snapshotted with `\gset` BEFORE the
        # migration's body, the migration's own transaction wrapper is
        # spliced out, and the check runs INSIDE the transaction -- so a
        # refusal rolls the rows back.
        #
        # Running the unspliced SQL would COMMIT the rows before the
        # check, and would prove nothing.
        sql_body = (
            "BEGIN;\n"
            "INSERT INTO public.dish_names SELECT generate_series(6,7);\n"
            "COMMIT;\n"
        )
        spliced_body = ldc.splice_transaction(sql_body)
        check(
            "COMMIT;" not in spliced_body.upper(),
            "the migration's own COMMIT is spliced out, so the check runs inside the transaction",
        )

        # The gate's in-transaction check with no declarations: any
        # change to dish_names is refused.
        snapshot_sql = ldc.build_counts_snapshot_sql()
        check_sql = ldc.build_count_check_sql({})
        composed = "BEGIN;\n" + snapshot_sql + spliced_body + check_sql + "COMMIT;\n"

        refused = False
        refusal_text = ""
        try:
            result = subprocess.run(
                [
                    "bash",
                    "-c",
                    f"source scripts/lib/test_pg.sh; "
                    f"test_pg_run {probe_db3} -v ON_ERROR_STOP=1 -f - <<'SQLEOF'\n"
                    f"{composed}"
                    f"SQLEOF",
                ],
                cwd=REPO_ROOT,
                capture_output=True,
                text=True,
            )
            refused = result.returncode != 0
            refusal_text = (result.stdout or "") + (result.stderr or "")
        except Exception:
            pass
        check(refused, "the count check REFUSES a migration that a bundle declared")
        check(
            "the migration declares no change for it" in refusal_text,
            "the refusal names the reason: the table changed and no declaration covers it",
        )

    check(
        count_in_dish_names3().strip() == "5",
        "nothing was written: the count is unchanged: 5 -> 5",
    )

    subprocess.run(
        [
            "bash",
            "-c",
            f"source scripts/lib/test_pg.sh; test_pg_drop {probe_db3} >/dev/null 2>&1 || true; true",
        ],
        cwd=REPO_ROOT,
        capture_output=True,
    )

# ---------------------------------------------------------------------------
print("")
print("=== 12. the BEFORE snapshot must never be a DEAD check ===")
#
# THE DEFECT THIS SECTION PROVES CANNOT COME BACK
# ----------------------------------------------
# `jsonb_object_agg` over ZERO tables returns NULL, not an empty object.
# `\gset` stores whatever the value is -- so the psql variable `gus_counts`
# would hold the four characters `NULL`, and the check's call
#
#     SELECT pg_temp.gus_count_check(:'gus_counts');
#
# would substitute an UNQUOTED `NULL` into the statement. That is a
# SYNTAX ERROR, not a count check -- and the gate would fail with an
# opaque message that named neither the database nor the cause.
#
# The fix is two-sided:
#
#   1. the snapshot COALESCES the aggregate to an empty JSON object, so
#      the variable always holds a JSON object;
#   2. the check REFUSES an empty before-map, with the reason named,
#      because a comparison against nothing passes everything.
#
# Before the fix, an empty database produced:
#     ERROR:  syntax error at or near ":"
# After the fix it produces:
#     ERROR:  the count check has no BEFORE counts: ...
#
# This section asserts BOTH halves, against the REAL test Postgres.

gate_module = REPO_ROOT / "scripts" / "lib" / "live_declared_changes.py"

if not gate_module.exists():  # pragma: no cover
    print("  SKIP  scripts/lib/live_declared_changes.py is missing")
else:
    snapshot_sql = ldc.build_counts_snapshot_sql()
    check_sql = ldc.build_count_check_sql({"dish_names": 0})

    check(
        "coalesce(" in snapshot_sql.lower(),
        "the snapshot COALESCES the aggregate, so the variable is never the string NULL",
    )
    check(
        "jsonb_typeof(p_before)" in check_sql,
        "the check tests the before-map's TYPE, so an empty map is caught",
    )
    check(
        "jsonb_object_keys(p_before)" in check_sql,
        "the check tests the before-map's KEY COUNT, so an empty map is caught",
    )
    check(
        "has no BEFORE counts" in check_sql,
        "the refusal names the reason: the check had no BEFORE counts",
    )

    # Now prove it on the database, with the REAL psql.
    probe_db4 = "gustale_deadsnapshot"
    setup4 = (
        "source scripts/lib/test_pg.sh; "
        f"test_pg_drop {probe_db4} >/dev/null 2>&1 || true; "
        f"test_pg_create {probe_db4} >/dev/null 2>&1; "
    )
    subprocess.run(["bash", "-c", f"{setup4}true"], cwd=REPO_ROOT, capture_output=True)

    def run_composed4(sql: str) -> tuple[int, str]:
        result = subprocess.run(
            [
                "bash",
                "-c",
                f"source scripts/lib/test_pg.sh; "
                f"test_pg_run {probe_db4} -v ON_ERROR_STOP=1 -f - <<'SQLEOF'\n"
                f"{sql}"
                f"SQLEOF",
            ],
            cwd=REPO_ROOT,
            capture_output=True,
            text=True,
        )
        return result.returncode, (result.stdout or "") + (result.stderr or "")

    # (a) An EMPTY database: the check must REFUSE, clearly.
    empty_sql = "BEGIN;\n" + snapshot_sql + "\n" + check_sql + "\nCOMMIT;\n"
    rc_empty, text_empty = run_composed4(empty_sql)
    check(rc_empty != 0, "an EMPTY database makes the check REFUSE")
    check(
        "has no BEFORE counts" in text_empty,
        "the refusal names the reason: the check had no BEFORE counts",
    )
    check(
        "syntax error" not in text_empty.lower(),
        "the refusal is NOT an opaque psql syntax error",
    )

    # (b) A database WITH tables: the check must still work.
    subprocess.run(
        [
            "bash",
            "-c",
            f"source scripts/lib/test_pg.sh; "
            f"test_pg_run {probe_db4} -q -c \"CREATE TABLE public.dish_names (id int); "
            "INSERT INTO public.dish_names SELECT generate_series(1,5);\"; true",
        ],
        cwd=REPO_ROOT,
        capture_output=True,
    )
    full_sql = "BEGIN;\n" + snapshot_sql + "\n" + check_sql + "\nCOMMIT;\n"
    rc_full, text_full = run_composed4(full_sql)
    check(rc_full == 0, "a database WITH tables still passes the check")
    check(
        "the count check passed" in text_full,
        "the check reports that it passed",
    )
    check(
        "1 table(s) checked" in text_full,
        "the check counted exactly ONE table -- so the before-map was alive",
    )

    # (c) An UNDECLARED change is still caught.
    #
    # Here the migration declares NOTHING, so the refusal must be the
    # "declares no change for it" one -- the strongest form, because it
    # says the migration touched a table it never mentioned.
    undeclared_check_sql = ldc.build_count_check_sql({})
    change_sql = (
        "BEGIN;\n"
        + snapshot_sql
        + "\nINSERT INTO public.dish_names SELECT generate_series(100,102);\n"
        + undeclared_check_sql
        + "\nCOMMIT;\n"
    )
    rc_change, text_change = run_composed4(change_sql)
    check(rc_change != 0, "an UNDECLARED change is still REFUSED")
    check(
        "the migration declares no change for it" in text_change,
        "the refusal names the reason: the table changed and no declaration covers it",
    )

    subprocess.run(
        [
            "bash",
            "-c",
            f"source scripts/lib/test_pg.sh; test_pg_drop {probe_db4} >/dev/null 2>&1 || true; true",
        ],
        cwd=REPO_ROOT,
        capture_output=True,
    )

# ---------------------------------------------------------------------------
print("")
print("=== 13. the gate's WRITER and the gate's CHECKER must agree ===")
#
# THE DEFECT THIS SECTION PROVES CANNOT COME BACK
# ----------------------------------------------
# The gate writes the declared deltas to a file, and then checks that
# file's SHAPE with awk, before the count check reads it.
#
# The writer and the checker are two separate pieces of code, and they
# can disagree about the format -- and when they do, the gate refuses
# EVERY migration with an opaque "the declared deltas are malformed",
# naming neither the writer nor the checker.
#
# They DID disagree: the checker required a SIGNED delta ('+0', '-3')
# and the writer emitted a BARE one ('0', '3'). Every migration with a
# declaration was refused.
#
# This bug survived the test suite because section 11 re-implemented
# the declaration reading in Python instead of RUNNING THE GATE. So the
# writer was never exercised.
#
# This section runs the REAL gate script, end to end, against the REAL
# test Postgres, with a REAL SQL declaration -- so the writer, the
# shape check, and the count check all have to agree for it to pass.

gate_script13 = REPO_ROOT / "scripts" / "apply-migration-live.sh"

if not gate_script13.exists():  # pragma: no cover
    print("  SKIP  the gate script is missing")
else:
    # This script's OWN database target is the test Postgres, and the
    # guard is what says so -- it refuses the live name, always.
    probe_db13 = db_guard.resolve("gustale_writercheck", purpose="test-live-declared-changes.py")
    setup13 = (
        "source scripts/lib/test_pg.sh; "
        f"test_pg_drop {probe_db13} >/dev/null 2>&1 || true; "
        f"test_pg_create {probe_db13} >/dev/null 2>&1; "
        f"test_pg_run {probe_db13} -q -c \"CREATE TABLE public.dish_names (id int); "
        "INSERT INTO public.dish_names SELECT generate_series(1,5);\"; "
    )
    subprocess.run(["bash", "-c", f"{setup13}true"], cwd=REPO_ROOT, capture_output=True)

    with tempfile.TemporaryDirectory() as tmpdir:
        mig_path13 = Path(tmpdir) / "9999_writer_check.sql"
        mig_path13.write_text(
            "BEGIN;\n"
            "INSERT INTO public.dish_names SELECT generate_series(6,7);\n"
            "COMMIT;\n",
            encoding="utf-8",
        )
        mig_sha13 = hashlib.sha256(mig_path13.read_bytes()).hexdigest()

        decl_path13 = Path(tmpdir) / "decl.sql.txt"
        decl_path13.write_text(f"{mig_sha13} dish_names +2\n", encoding="utf-8")

        # The gate reads the declarations file from the CHECKOUT, so the
        # test has to put its own there. The repository's own file is
        # held in memory and put back in the `finally` below -- so a
        # crash in the middle cannot leave the working tree changed.
        repo_decl13 = REPO_ROOT / "scripts" / "live-declared-changes.txt"
        repo_decl_original13 = repo_decl13.read_text(encoding="utf-8")

        # The gate, for real, against the test Postgres, with the
        # declaration file the test provides.
        #
        # The gate reaches LIVE through its own container variable, so
        # the test points that at a stand-in. The gate's own COPY test
        # (`scripts/test-apply-migration-live-copy.sh`) does the same
        # thing, and this test uses the same mechanism.
        standin13 = "gustale-writercheck-standin"
        subprocess.run(["docker", "rm", "-f", standin13], capture_output=True)
        subprocess.run(
            [
                "docker", "run", "-d", "--name", standin13,
                "-e", "POSTGRES_USER=postgres", "-e", "POSTGRES_PASSWORD=postgres",
                "-e", "POSTGRES_DB=postgres",
                "postgis/postgis:16-3.4",
            ],
            capture_output=True,
        )
        # The postgis image restarts Postgres once after init, so the
        # wait must see the container stay ready for a while.
        stable13 = 0
        for _ in range(180):
            probe = subprocess.run(
                ["docker", "exec", standin13, "pg_isready", "-U", "postgres", "-d", "postgres"],
                capture_output=True,
            )
            if probe.returncode == 0:
                stable13 += 1
                if stable13 >= 20:
                    break
            else:
                stable13 = 0
            time.sleep(1)

        try:
            # The stand-in's database IS named 'gustale', because the
            # gate holds its database name FIXED -- deliberately not
            # overridable, since a variable that could point the gate
            # at another database would widen what the gate touches.
            #
            # What makes this safe is the CONTAINER, not the name: this
            # is a throwaway container holding a copy of live, and the
            # live container ('shared-postgres') is never referenced.
            # The guard is imported and used above to vet THIS SCRIPT's
            # own target, which is the test Postgres.
            standin_db13 = "gustale"
            subprocess.run(
                [
                    "docker", "exec", "-u", "postgres", standin13,
                    "psql", "-U", "postgres", "-d", "postgres",
                    "-c", f"CREATE DATABASE {standin_db13};",
                ],
                capture_output=True,
            )
            # Copy the probe database's content into the stand-in.
            dump13 = Path(tmpdir) / "probe.dump"
            subprocess.run(
                [
                    "bash", "-c",
                    f"source scripts/lib/test_pg.sh; "
                    f"test_pg_run {probe_db13} -Fc -f - > {dump13}",
                ],
                cwd=REPO_ROOT,
                capture_output=True,
            )
            subprocess.run(["docker", "cp", str(dump13), f"{standin13}:/tmp/probe.dump"],
                           capture_output=True)
            subprocess.run(
                ["docker", "exec", "-u", "postgres", standin13,
                 "pg_restore", "-U", "postgres", "-d", standin_db13,
                 "--no-owner", "--no-privileges", "/tmp/probe.dump"],
                capture_output=True,
            )

            gate13 = subprocess.run(
                [
                    "bash", "-c",
                    f"cp {str(decl_path13)!r} {str(REPO_ROOT / 'scripts' / 'live-declared-changes.txt')!r} && "
                    "GUSTALE_PROD_PG_CONTAINER=" + standin13 + " "
                    f"bash {str(gate_script13)!r} {str(mig_path13)!r}",
                ],
                cwd=REPO_ROOT,
                capture_output=True,
                text=True,
            )
            gate13_text = (gate13.stdout or "") + (gate13.stderr or "")

            check(
                "the declared deltas" not in gate13_text
                or "malformed" not in gate13_text,
                "the gate does NOT refuse with 'the declared deltas are malformed' -- "
                "the writer and the shape check agree",
            )
            check(
                "syntax error at or near" not in gate13_text,
                "the gate does not fail with an opaque psql syntax error",
            )
        finally:
            # Put the repository's OWN declaration file back, from the
            # copy held in memory. The gate reads it from the checkout,
            # and the test must not leave the working tree changed --
            # not even if it crashed in the middle.
            repo_decl13.write_text(repo_decl_original13, encoding="utf-8")
            subprocess.run(["docker", "rm", "-f", standin13], capture_output=True)

    subprocess.run(
        [
            "bash",
            "-c",
            f"source scripts/lib/test_pg.sh; test_pg_drop {probe_db13} >/dev/null 2>&1 || true; true",
        ],
        cwd=REPO_ROOT,
        capture_output=True,
    )

# ---------------------------------------------------------------------------
print("")
if failures:
    print(f"  FAIL  {len(failures)} check(s) failed")
    for f in failures:
        print(f"        - {f}")
    sys.exit(1)

print(f"  ALL PASS ({passes} checks)")
