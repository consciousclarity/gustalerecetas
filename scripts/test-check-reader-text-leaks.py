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
# 4b. The TWO COVERAGE GAPS THIS CHANGE CLOSED.
# ---------------------------------------------------------------------
#
# Both were found by reading the live site's own HTML, and both made
# the gate report "reader-facing text is clean" on a database that
# was NOT clean.
#
# ONE. dish_journey_beats.locator -- the column the site renders as
# the beat's citation. Three of the Chongqing pilot's beats named a
# corroborating source by its capture key in it.
#
# TWO. sources.citation_text -- which the API serves verbatim, and
# which sixty live sources carried with a bracketed capture key as a
# PREFIX. The sources table has no dish_id, so it needs its own sweep
# and could not be swept with the join the other tables use.

BEATS = [c for t, _j, c in gate.TABLES if t == "dish_journey_beats"]
check(
    "the sweep covers dish_journey_beats.locator",
    "locator" in (BEATS[0] if BEATS else []),
    f"got {BEATS!r}",
)

check(
    "the sweep covers sources.citation_text",
    "citation_text" in gate.SOURCES,
    f"got {gate.SOURCES!r}",
)

# The keyed LOCATOR -- the exact shape that reached production.
KEYED_LOCATOR = (
    "pp.63\u201365, citing the 1949 primary record. Corroborated by "
    "s09-cng-lanyong and, for the wharf labour, "
    "s23-technium-wan-dechsubha p.713."
)
check(
    "the gate fires on a keyed LOCATOR",
    bool(gate._scan(KEYED_LOCATOR)),
    f"got {gate._scan(KEYED_LOCATOR)!r}",
)

# The keyed CITATION_TEXT -- the exact shape that reached production.
KEYED_CITATION = "[s20-nanningzhiye-liaoxinyue] \u4ece\u996e\u996e\u6587\u5316\u5c42\u89c6\u89d2\u770b\u91cd\u5e86\u706b\u9505\u4e4b\u6d41\u53d8"
check(
    "the gate fires on a keyed CITATION_TEXT",
    bool(gate._scan(KEYED_CITATION)),
    f"got {gate._scan(KEYED_CITATION)!r}",
)

# The FIXED forms must NOT fire. A gate that fires on the replacement
# is a gate that gets switched off.
FIXED_LOCATOR = (
    "pp.63\u201365, citing the 1949 primary record. Corroborated by "
    "National Geography (2014) and, for the wharf labour, Yao Wan and "
    "Thawascha Dechsubha, Technium Social Sciences Journal (2022), "
    "p.713."
)
check(
    "the gate does NOT fire on the fixed LOCATOR",
    not gate._scan(FIXED_LOCATOR),
    f"got {gate._scan(FIXED_LOCATOR)!r}",
)

FIXED_CITATION = "\u4ece\u996e\u996e\u6587\u5316\u5c42\u89c6\u89d2\u770b\u91cd\u5e86\u706b\u9505\u4e4b\u6d41\u53d8"
check(
    "the gate does NOT fire on the fixed CITATION_TEXT",
    not gate._scan(FIXED_CITATION),
    f"got {gate._scan(FIXED_CITATION)!r}",
)


# ---------------------------------------------------------------------
# 4c. The SOURCES sweep reaches a source through its THREE paths.
# ---------------------------------------------------------------------
#
# A source reaches a reader through a citation, a claim_citation or a
# journey beat's source_id. The sweep unions the three, so a source
# cited by a hundred claims is reported ONCE.
#
# The fake below answers the sources query with a keyed row and
# answers everything else with the metadata "1".

def fake_psql_sources(sql: str) -> str:
    """A keyed source row, in the gate's row format."""
    if "information_schema" in sql:
        return "1\n"
    if "FROM sources s" in sql:
        return (
            "00000000-0000-0000-0000-000000000327|"
            "The source of China's mala hot pot is Chongqing|"
            "[s02-cqcb-linwenyu] \u4e2d\u56fd\u9ebb\u8fa3\u706b\u9505\u7684\u6e90\u5934\u5728\u91cd\u5e86\n"
        )
    return ""


source_findings = gate._scan_sources(fake_psql_sources)
check(
    "_scan_sources() finds the keyed citation text",
    bool(source_findings),
    f"got {source_findings!r}",
)
check(
    "_scan_sources() names the offending column",
    any("sources.citation_text" in f for f in source_findings),
    f"got {source_findings!r}",
)
check(
    "_scan_sources() reports the source, not a dish",
    any("00000000-0000-0000-0000-000000000327" in f for f in source_findings),
    f"got {source_findings!r}",
)

# A source whose TITLE carries a pipe must still be parsed correctly.
# The value is taken from the RIGHT of the LAST separator, because a
# pipe in the title would otherwise shift the value and hide the leak.
def fake_psql_sources_piped_title(sql: str) -> str:
    if "information_schema" in sql:
        return "1\n"
    if "FROM sources s" in sql:
        return (
            "src-piped|A Title | With A Pipe|"
            "[s02-cqcb-linwenyu] \u4e2d\u56fd\u9ebb\u8fa3\u706b\u9505\u7684\u6e90\u5934\u5728\u91cd\u5e86\n"
        )
    return ""


piped_findings = gate._scan_sources(fake_psql_sources_piped_title)
check(
    "_scan_sources() finds the leak when the TITLE carries a pipe",
    bool(piped_findings),
    f"got {piped_findings!r}",
)


# A source that NOTHING cites is not on a page, so a key in it is not
# a reader-facing leak -- yet. The sweep must not report it.
def fake_psql_sources_uncited(sql: str) -> str:
    if "information_schema" in sql:
        return "1\n"
    return ""


check(
    "_scan_sources() reports nothing when no source reaches a reader",
    not gate._scan_sources(fake_psql_sources_uncited),
    f"got {gate._scan_sources(fake_psql_sources_uncited)!r}",
)


# AND THE FULL SWEEP MUST ACTUALLY CALL IT.
#
# The tests above drive _scan_sources() DIRECTLY, which proves the
# helper works but NOT that scan() uses it. A sweep whose call to the
# helper was deleted would pass every one of them -- so this test
# drives scan() itself, with a fake that answers the OTHER tables
# cleanly and the sources query with a keyed row.
#
# This is the test that failed when the call was removed, and it is
# the reason the helper is worth having.


def fake_psql_full_sweep(sql: str) -> str:
    """Clean everywhere, except the sources query."""
    if "information_schema" in sql:
        return "1\n"
    if "FROM sources s" in sql:
        return (
            "00000000-0000-0000-0000-000000000327|"
            "The source of China's mala hot pot is Chongqing|"
            "[s02-cqcb-linwenyu] \u4e2d\u56fd\u9ebb\u8fa3\u706b\u9505\u7684\u6e90\u5934\u5728\u91cd\u5e86\n"
        )
    return ""


full_findings = gate.scan(fake_psql_full_sweep)
check(
    "scan() finds the keyed citation text through the FULL sweep",
    any("sources.citation_text" in f for f in full_findings),
    f"got {full_findings!r}",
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
