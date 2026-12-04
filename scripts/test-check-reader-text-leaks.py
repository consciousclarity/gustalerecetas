#!/usr/bin/env python3
"""Test: the reader-text leak gate fires on the defect class, and only it.

WHY THIS EXISTS
---------------
`scripts/check-reader-text-leaks.py` is the gate that stops a MIGRATION
from writing reader prose carrying research furniture -- a bare capture
key like "s23", a capture id, an internal identifier.

A gate with no test is a gate that rots silently. Two of its rules are
deliberately NARROWER than the bundle path's five rules, because two of
those fire on ordinary live prose:

  - "a file extension" matches a missing space -- ".The" is a file
    extension to the regex, and the ukwa-food row reads
    "Nigeria.The seeds can be eaten...";
  - "a possessive research noun" matches ordinary prose -- "the articles"
    is one to the regex, and the bacon-explosion row reads "the articles
    began to discuss the Internet buzz itself".

A gate that fires on those is a gate that gets switched off. So these
cases pin the NARROW set, and pin the two exclusions, so that a future
edit that widens the gate trips here instead of on live.

WHAT IT RUNS
-------------
The gate's pure functions: `_scan` on one piece of text, and `scan` on
a fake psql. No database is needed, so this runs everywhere.
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# The module's name carries a DASH, so it cannot be imported by name.
# It is loaded by path instead -- the same way the other scripts in
# this repo load a dashed sibling.
import importlib.util  # noqa: E402

_SPEC = importlib.util.spec_from_file_location(
    "check_reader_text_leaks",
    os.path.join(os.path.dirname(os.path.abspath(__file__)), "check-reader-text-leaks.py"),
)
assert _SPEC is not None and _SPEC.loader is not None
gate = importlib.util.module_from_spec(_SPEC)
_SPEC.loader.exec_module(gate)

failures: list[str] = []
checks = 0


def check(label: str, condition: bool, detail: str = "") -> None:
    global checks
    checks += 1
    if not condition:
        failures.append(f"{label}{(': ' + detail) if detail else ''}")


# ---------------------------------------------------------------------
# 1. The DEFECT CLASS fires.
# ---------------------------------------------------------------------
#
# These are the three shapes the gate exists to catch. The first two
# are the ones that reached production: gus-248 wrote the Chongqing
# pilot's beat 3 with "(s23)", "(s09)" and "s08" in its scope_note.

for label, text in (
    ("a parenthesised research key", "a slaughterhouse (s23)"),
    ("a bare research key", "s08 gives a fifth date"),
    ("a capture id", "the venue v04"),
    ("an internal identifier", "see gus-251 for the rest"),
):
    hits = gate._scan(text)
    check(f"the gate fires on {label}", bool(hits), f"got {hits!r}")

# The Chongqing row verbatim -- the one that reached production.
CHONGQING = (
    "The start is disputed: other accounts name Luzhou, Zigong and a "
    "slaughterhouse (s23); the Daoguang date lacks documentary support "
    "(s09); s08 gives a fifth date."
)
check(
    "the gate fires on the Chongqing scope_note verbatim",
    len(gate._scan(CHONGQING)) >= 1,
)

# And the FIXED text must NOT fire -- otherwise the migration's own
# replacement text would be flagged by the gate the migration enables.
FIXED = (
    "The start is disputed: accounts name Luzhou, Zigong and a "
    "slaughterhouse (Technium, 2022); the Daoguang date lacks support "
    "(National Geography, 2014); a fifth date comes from Chongqing's "
    "culture commission (2024)."
)
check(
    "the gate does NOT fire on the replacement text",
    not gate._scan(FIXED),
    f"got {gate._scan(FIXED)!r}",
)

# ---------------------------------------------------------------------
# 2. The EXCLUSIONS hold.
# ---------------------------------------------------------------------
#
# These are the two rules the bundle path has and this gate does not.
# If either starts firing here, the gate will fire on ordinary live
# prose and get switched off -- which protects nothing.

for label, text in (
    ("a missing space after a full stop", "southeastern Nigeria.The seeds can be eaten"),
    ("an ordinary possessive research noun", "the articles began to discuss the Internet buzz itself"),
):
    check(f"the gate does NOT fire on {label}", not gate._scan(text), f"got {gate._scan(text)!r}")

# ---------------------------------------------------------------------
# 3. The scan() SWEEP finds a leak in a row.
# ---------------------------------------------------------------------
#
# `scan(psql)` takes a callable that runs a SELECT and returns its
# rows. The fake below answers one table's worth of rows, so the sweep
# can be driven without a database.

LEAK_ROW = ("chongqing-hot-pot", "The wharf pots of the late Qing", CHONGQING)
CLEAN_ROW = ("chongqing-hot-pot", "The wharf pots of the late Qing", FIXED)


def fake_psql_leaky(sql: str) -> str:
    """A row that carries the defect, in the gate's row format.

    The gate asks three kinds of question: does this table exist,
    does this column exist, and here are the rows. The metadata
    answers are "1" (yes), and the row answer is the slug and the
    value separated by a "|".
    """
    if "information_schema" in sql:
        return "1\n"
    return f"{LEAK_ROW[0]}|{LEAK_ROW[1]}|{LEAK_ROW[2]}\n"


def fake_psql_clean(sql: str) -> str:
    """A row that does not carry the defect."""
    if "information_schema" in sql:
        return "1\n"
    return f"{CLEAN_ROW[0]}|{CLEAN_ROW[1]}|{CLEAN_ROW[2]}\n"


def fake_psql_empty(sql: str) -> str:
    """No rows at all, but the tables and columns exist."""
    if "information_schema" in sql:
        return "1\n"
    return ""


found = gate.scan(fake_psql_leaky)
check("scan() finds the leak in a keyed row", bool(found), f"got {found!r}")
check(
    "scan() names the offending column",
    any("scope_note" in f for f in found),
    f"got {found!r}",
)

clean = gate.scan(fake_psql_clean)
check("scan() finds nothing in a clean row", not clean, f"got {clean!r}")

empty = gate.scan(fake_psql_empty)
check("scan() finds nothing in an empty result", not empty, f"got {empty!r}")

# ---------------------------------------------------------------------
# 4. The TABLES list is the one the API serves prose from.
# ---------------------------------------------------------------------
#
# A reader-facing column that is NOT swept is a column a leak can hide
# in. These are the tables the gate must cover.

COVERED = {t for t, _join, _cols in gate.TABLES}
for required in (
    "dishes",
    "dish_culture_items",
    "dish_venues",
    "dish_journey_beats",
    "dish_journey_movements",
    "dish_ingredients",
    "dish_lineages",
    "dish_dish_ingredient_categories",
):
    check(f"the sweep covers {required}", required in COVERED)

# The beat's scope_note is the column the defect reached through.
BEATS = [c for t, _j, c in gate.TABLES if t == "dish_journey_beats"]
check(
    "the sweep covers dish_journey_beats.scope_note",
    "scope_note" in (BEATS[0] if BEATS else []),
)

# ---------------------------------------------------------------------
# 5. The gate defaults to NO database.
# ---------------------------------------------------------------------
#
# A gate that defaulted to live would be a gate that could WRITE to
# live by accident. It requires an explicit --live, --container or
# --db-url, and says so if none is given.

import subprocess  # noqa: E402

here = os.path.dirname(os.path.abspath(__file__))
script = os.path.join(here, "check-reader-text-leaks.py")
proc = subprocess.run(
    [sys.executable, script],
    capture_output=True,
    text=True,
    timeout=120,
)
out = (proc.stdout + proc.stderr).lower()
check(
    "the gate refuses to run with no database named",
    proc.returncode != 0,
    f"exit {proc.returncode}",
)
check(
    "the gate says it needs a database",
    ("--live" in out or "container" in out or "db-url" in out) and "usage" in out,
    out[:200],
)

# ---------------------------------------------------------------------
# The report.
# ---------------------------------------------------------------------
if failures:
    print(f"FAIL: {len(failures)} of {checks} checks failed")
    for f in failures:
        print(f"  - {f}")
    sys.exit(1)

print(f"ALL PASS ({checks} checks)")
