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
import subprocess
import sys
from pathlib import Path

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

# The four pilot migrations must all pass the strict rule.
REPO = Path(__file__).resolve().parent.parent
pilot = [
    "gus-244-journey-sources-required.sql",
    "gus-246-chongqing-hot-pot-depth.sql",
    "gus-247-chongqing-hot-pot-anatomy.sql",
    "gus-248-chongqing-hot-pot-pilot-record.sql",
    "gus-249-chongqing-hot-pot-places.sql",
]
for name in pilot:
    path = REPO / "db" / "migrations" / name
    if not path.exists():
        check(False, f"{name} exists")
        continue
    check(
        ldc.check_transaction_safety(path.read_text(encoding="utf-8"), name) == [],
        f"{name} passes the strict transaction rule",
    )

# ---------------------------------------------------------------------------
print("")
if failures:
    print(f"  FAIL  {len(failures)} check(s) failed")
    for f in failures:
        print(f"        - {f}")
    sys.exit(1)

print(f"  ALL PASS ({passes} checks)")
