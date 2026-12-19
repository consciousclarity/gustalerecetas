#!/usr/bin/env python3
"""Gate: no reader-facing row may carry research furniture.

WHY THIS EXISTS
---------------
The site's reader-text guard (scripts/lib/bundle_reader_text.py) is
wired into the DEPTH-BUNDLE path: scripts/lib/bundle.py and
scripts/check-bundle-locators.py both call it. The MIGRATION path has
no such guard.

So a migration that wrote reader prose could ship research furniture --
a bare capture key like "s23", an internal identifier, a file
extension -- and nothing would stop it. That is exactly what happened:
gus-248 wrote the Chongqing pilot's journey beats, and beat 3's
scope_note named the capture carrying each claim as "(s23)", "(s09)"
and "s08". The intent was honest attribution; the form was unreadable,
because a reader has no way to resolve a capture key.

gus-250 fixed that one row. This gate stops the next one.

WHAT IT CHECKS
--------------
Every reader-facing column of every table the API serves prose from.
The column list is the one in scripts/lib/bundle_reader_text.py's
READER_FIELDS, plus the columns the compare and dish routes serve.

HOW IT RUNS
-----------
Against a database. The CI chain's fixture and the local reproduction
both have one; the live database is reachable read-only over ssh.
Nothing here writes.

    python3 scripts/check-reader-text-leaks.py --db-url ...
    python3 scripts/check-reader-text-leaks.py --live
    python3 scripts/check-reader-text-leaks.py --container gustale-test-postgres \
        --database gustale_ci_local

It defaults to NEITHER live nor any database: it requires one of the
three, and says so if none is given. The live read is READ-ONLY -- it
issues SELECTs and never writes to the database it reads.

The exit code is what the CI workflow reads: 0 for clean, 1 for a
leak. The marker GUS_READER_TEXT_LEAK_PROOFS is printed for the
workflow to grep, because a gate that ran but did not report is
treated as a gate that did not run.

WHAT IT COVERS NOW, AND WHY IT GREW
-----------------------------------
The gate swept eight tables, and two reader-facing columns were
MISSING from it. Both were found the same way: by reading the live
site's own HTML.

ONE. dish_journey_beats.locator.

The locator is "where in that source to look", and the site renders
it as the beat's citation -- so it reaches the reader. The gate read
the beat's label, title, scope_note and place_name, and NOT its
locator. Three of the Chongqing pilot's nine beats named a
corroborating source by its capture key in their locator
("... Corroborated by s09-cng-lanyong and, for the wharf labour,
s23-technium-wan-dechsubha p.713."), and the gate could not see it.

TWO. sources.citation_text.

The gate did not read the sources table AT ALL, because a source
reaches a dish through the citations table and not through a
dish_id -- so there was no join column to hang the sweep on. But
citation_text is what the site renders as a source's citation, and
the API serves it verbatim (apps/api/src/routes/dishes.ts,
lineages.ts and sources.ts all pass it through). Sixty live sources
carried the capture key as a PREFIX:

    "[s20-nanningzhiye-liaoxinyue] 从饮食文化层视角看重庆火锅之流变"

and the key reached the served HTML of /dishes/laksa/,
/dishes/bouillabaisse/, /dishes/pho-vietnamese/ and
/dishes/chongqing-hot-pot/.

So the gate reported "reader-facing text is clean in LIVE" on a
database that carried 3 locator leaks and 60 citation_text leaks.
A gate that cannot see the defect is not a gate.
"""
from __future__ import annotations

import argparse
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# The DEFECT CLASS, narrowed.
#
# scripts/lib/bundle_reader_text.py refuses five things in reader
# text: a research key, an internal identifier, a file extension, and
# two families of research meta-commentary. That guard is right for
# the DEPTH-BUNDLE path, where it reads hand-written bundles and a
# conservative "the articles" is worth refusing.
#
# It is too broad for a sweep of a LIVE DATABASE. The database holds
# ordinary prose written by many hands, and two of those five rules
# fire on it falsely:
#
#   - "a file extension" matches a missing space: the ukwa-food row
#     reads "...southeastern Nigeria.The seeds can be eaten...", and
#     ".The" is a file extension to the regex. That is a typo in the
#     content, not research furniture.
#   - "a possessive research noun" matches ordinary prose: the
#     bacon-explosion row reads "the articles began to discuss the
#     Internet buzz itself", and "the articles" is a possessive
#     research noun to the regex.
#
# A gate that fires on those is a gate that gets switched off, and a
# switched-off gate protects nothing. So this gate checks the three
# patterns that ARE the defect class -- a research key, a capture id
# and an internal identifier -- and leaves the prose rules to the
# bundle path that they were written for.
#
# The patterns come from the shared module, so they cannot drift.
from lib.bundle_reader_text import _INTERNAL_ID_RE, _KEY_RE  # noqa: E402

# The capture id. The bundle guard has no pattern for it, but the
# research directory uses "vNN" for venue captures the same way it
# uses "sNN" for source captures, and a reader cannot resolve one
# either.
_CAPTURE_RE = re.compile(r"\bv\d{2}\b")


def _scan(text: str) -> list[str]:
    """The defect-class furniture in one piece of reader text."""
    hits: list[str] = []
    m = _KEY_RE.search(text)
    if m:
        hits.append(f"a research key ({m.group(0)!r})")
    m = _CAPTURE_RE.search(text)
    if m:
        hits.append(f"a capture id ({m.group(0)!r})")
    m = _INTERNAL_ID_RE.search(text)
    if m:
        hits.append(f"an internal identifier ({m.group(0)!r})")
    return hits

# The reader-facing tables, with the columns that reach a reader.
#
# The join column is how each table reaches its dish; the reader
# columns are the ones the API serves.
TABLES: list[tuple[str, str, list[str]]] = [
    ("dishes", "id", ["short_description", "long_description"]),
    ("dish_culture_items", "dish_id", ["label", "scope_note", "place_label", "period_label"]),
    ("dish_venues", "dish_id", ["name", "name_gloss", "place_label", "years_label"]),
    # `locator` was MISSING here, and it is the column the site renders
    # as the beat's citation. See the module docstring.
    ("dish_journey_beats", "dish_id",
     ["label", "title", "scope_note", "place_name", "locator"]),
    ("dish_journey_movements", "dish_id", ["label", "scope_note"]),
    ("dish_ingredients", "dish_id", ["note"]),
    ("dish_lineages", "dish_id", ["name", "scope_note"]),
    ("dish_dish_ingredient_categories", "dish_id", ["name", "note"]),
    ("dish_practice_notes", "dish_id", [
        "label", "label_local", "what_changes", "how_achieved",
        "what_is_perceived", "sensory_text", "instruction_text",
        "question_text", "answer_text", "country", "region",
        "difference", "study_payload", "scope_caption", "alt_text",
        "scope_note",
    ]),
]

# The SOURCES table, which is swept SEPARATELY because it has no
# dish_id to join on.
#
# A source reaches a reader through the claims that cite it: a
# citation row, a claim_citation row, or a journey beat's source_id.
# The sweep therefore reports the source's own TITLE rather than a
# dish slug -- a source is a reader-facing object in its own right,
# and the site's /sources/ pages show it without any dish around it.
#
# The join is a UNION of the three paths, deduplicated, so a source
# cited by a hundred claims is reported ONCE.
SOURCES: tuple[str, ...] = ("citation_text",)

# The live read. It uses GUSTALE_LIVE_SSH_KEY and GUSTALE_LIVE_HOST,
# the same names scripts/check-live-ledger.py uses, so a caller that
# points one script at a host points this one at it too.
#
# The live read is READ-ONLY. This script issues SELECTs and never
# writes to the database it reads.
SSH_KEY = os.environ.get(
    "GUSTALE_LIVE_SSH_KEY",
    os.path.join(os.path.expanduser("~"), ".ssh", "gustale-cd", "id_ed25519"),
)
SSH_HOST = os.environ.get("GUSTALE_LIVE_HOST", "root@62.72.7.218")


def _ssh_psql(sql: str) -> str:
    """Run a read-only query against live and return stdout."""
    cmd = [
        "ssh",
        "-i",
        SSH_KEY,
        SSH_HOST,
        f'docker exec -u postgres shared-postgres psql -U postgres -d gustale '
        f'-t -A -c "{sql}"',
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    if proc.returncode != 0:
        raise RuntimeError(f"psql failed: {proc.stderr.strip()[:300]}")
    return proc.stdout


def _local_psql(db_url: str, sql: str) -> str:
    """Run a query against a database given by URL.

    The password may come from PGPASSWORD, the way every other script
    in this repo connects -- so the URL does not have to carry a
    secret, and the gate can be run by a CI step without a credential
    in its command line.
    """
    env = dict(os.environ)
    env.setdefault("PGPASSWORD", "gustale")
    proc = subprocess.run(
        ["psql", db_url, "-t", "-A", "-c", sql],
        capture_output=True,
        text=True,
        timeout=120,
        env=env,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"psql failed: {proc.stderr.strip()[:300]}")
    return proc.stdout


def _container_psql(container: str, database: str, sql: str) -> str:
    """Run a query inside a local postgres container, as the superuser.

    This is the convention the repo's own scripts/repro-ci-db.sh uses:
    the ATLAS migrations run as the `postgres` SUPERUSER, exactly as
    they run on live, so the arrangement is identical.
    """
    proc = subprocess.run(
        [
            "docker",
            "exec",
            "-u",
            "postgres",
            "-i",
            container,
            "psql",
            "-U",
            "postgres",
            "-d",
            database,
            "-t",
            "-A",
            "-c",
            sql,
        ],
        capture_output=True,
        text=True,
        timeout=120,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"psql failed: {proc.stderr.strip()[:300]}")
    return proc.stdout


def scan(psql) -> list[str]:
    """Every reader-facing leak, as readable lines."""
    findings: list[str] = []
    for table, join, columns in TABLES:
        # Skip a table that does not exist in this database.
        if not psql(
            "SELECT count(*) FROM information_schema.columns "
            f"WHERE table_name = '{table}'"
        ).strip() or psql(
            "SELECT count(*) FROM information_schema.columns "
            f"WHERE table_name = '{table}'"
        ).strip() == "0":
            continue
        for column in columns:
            if psql(
                "SELECT count(*) FROM information_schema.columns "
                f"WHERE table_name = '{table}' AND column_name = '{column}'"
            ).strip() == "0":
                continue
            if table == "dishes":
                # The dish table IS the dish; there is no join, and
                # therefore no `d` alias to select from.
                select = f"SELECT t.slug, t.{column} FROM {table} t"
            else:
                select = (
                    f"SELECT d.slug, t.{column} FROM {table} t "
                    f"JOIN dishes d ON d.id = t.{join}"
                )
            rows = psql(f"{select} WHERE t.{column} IS NOT NULL").splitlines()
            for line in rows:
                # The slug and the value are separated by the first "|".
                if "|" not in line:
                    continue
                slug, _, value = line.partition("|")
                hits = _scan(value)
                if hits:
                    findings.append(
                        f"[{table}.{column}] {slug.strip()}: "
                        f"{'; '.join(hits)} -- {value[:140]!r}"
                    )

    findings.extend(_scan_sources(psql))
    return findings


def _scan_sources(psql) -> list[str]:
    """Every reader-facing leak in the SOURCES table.

    The sources table has no dish_id, so it cannot be swept with the
    join the other tables use. A source reaches a reader three ways:
    a citation row, a claim_citation row, or a journey beat's
    source_id.

    Only the sources that actually REACH a reader are swept. A source
    that nothing cites is not on a page, so a key in it is not a
    reader-facing leak -- yet -- and sweeping those would report
    research furniture that no reader can see.

    The sources are reported by their own title, because a source is a
    reader-facing object in its own right: /sources/ shows it with no
    dish around it.
    """
    findings: list[str] = []

    if not psql(
        "SELECT count(*) FROM information_schema.columns "
        "WHERE table_name = 'sources'"
    ).strip() or psql(
        "SELECT count(*) FROM information_schema.columns "
        "WHERE table_name = 'sources'"
    ).strip() == "0":
        return findings

    for column in SOURCES:
        if psql(
            "SELECT count(*) FROM information_schema.columns "
            f"WHERE table_name = 'sources' AND column_name = '{column}'"
        ).strip() == "0":
            continue

        # The three paths a source reaches a reader by, unioned and
        # deduplicated so a heavily-cited source is reported once.
        #
        # The EXISTS clauses are each guarded on the TABLE existing, so
        # a database without a claim_citations table still works: the
        # subquery would raise otherwise, and a gate that raises on a
        # database it simply does not apply to is a gate that fails for
        # the wrong reason.
        select = f"""
            SELECT s.id, s.title, s.{column}
              FROM sources s
             WHERE s.{column} IS NOT NULL
               AND (
                    EXISTS (SELECT 1 FROM citations c
                             WHERE c.source_id = s.id)
                 OR EXISTS (SELECT 1 FROM claim_citations cc
                             WHERE cc.source_id = s.id)
                 OR EXISTS (SELECT 1 FROM dish_journey_beats b
                             WHERE b.source_id = s.id)
               )
             ORDER BY s.id
        """

        try:
            rows = psql(select).splitlines()
        except RuntimeError:
            # A database without one of the three path tables. The
            # citation path alone is enough to reach a reader, so the
            # sweep falls back to it rather than skipping the table.
            rows = psql(
                f"""
                    SELECT s.id, s.title, s.{column}
                      FROM sources s
                     WHERE s.{column} IS NOT NULL
                       AND EXISTS (SELECT 1 FROM citations c
                                    WHERE c.source_id = s.id)
                     ORDER BY s.id
                """
            ).splitlines()

        for line in rows:
            # The id, the title and the value are separated by "|".
            # The TITLE may itself contain a "|", so the value is
            # taken from the RIGHT: the value is the text after the
            # LAST separator. A source title with a pipe in it would
            # otherwise shift the value and hide the leak.
            if "|" not in line:
                continue
            head, _, value = line.rpartition("|")
            if not head:
                continue
            hits = _scan(value)
            if hits:
                label = head.split("|", 1)[0]
                findings.append(
                    f"[sources.{column}] {label.strip()}: "
                    f"{'; '.join(hits)} -- {value[:140]!r}"
                )
    return findings


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--db-url", help="a postgres url to scan")
    group.add_argument(
        "--live", action="store_true", help="scan the LIVE database, read-only"
    )
    group.add_argument(
        "--container",
        help="a local postgres container, e.g. gustale-test-postgres",
    )
    # --database is a MODIFIER of --container, not an alternative to
    # it, so it lives outside the mutually exclusive group.
    parser.add_argument(
        "--database",
        default="gustale_ci_local",
        help="the database inside --container (default: gustale_ci_local)",
    )
    args = parser.parse_args()

    if args.live:
        psql = _ssh_psql
        label = "LIVE"
    elif args.container:
        psql = lambda sql: _container_psql(args.container, args.database, sql)
        label = f"{args.container}:{args.database}"
    else:
        psql = lambda sql: _local_psql(args.db_url, sql)
        label = args.db_url

    try:
        findings = scan(psql)
    except Exception as exc:  # noqa: BLE001
        print(f"reader-text leak gate could not run: {exc}")
        print("GUS_READER_TEXT_LEAK_PROOFS: 0 passed, 1 failed -- the gate did not run")
        return 1

    if findings:
        print(f"reader-facing research furniture in {label}:")
        for finding in findings:
            print(f"  - {finding}")
        print()
        print(
            "A reader has no way to resolve a capture key. Attribute the claim to "
            "a SOURCE a reader can look up, not to an id."
        )
        print(
            "The fix is a NEW migration: an applied migration is immutable "
            "(docs/RULES.md Rule 1a)."
        )
        print(f"GUS_READER_TEXT_LEAK_PROOFS: 0 passed, {len(findings)} failed")
        return 1

    print(f"reader-facing text is clean in {label}")
    print("GUS_READER_TEXT_LEAK_PROOFS: 1 passed, 0 failed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
