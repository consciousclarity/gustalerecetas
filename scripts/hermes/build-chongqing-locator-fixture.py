#!/usr/bin/env python3
"""Generate `packages/db/seed-chongqing-locators.sql`.

WHY A FIXTURE IS NEEDED
-----------------------
`gus-253` rewrites the `source_locator` of eleven Chongqing culture
items and venues from a DESCRIPTION ("the passage beginning 抗战时期，
国府西迁，火锅迎来了第一个黄金时段") into the PASSAGE itself.

The CI database is a FIXTURE of 25 dishes, and 'chongqing-hot-pot' is
not among them. So on CI the migration would find no rows, report
"rewrote 0 locator(s)", and pass -- while the rewrite, which is the
entire point of the migration, went UNTESTED.

That is the same trap `gus-251` and `gus-252` fell into, and the
reason `check-ci-markers.sh` exists: it only rejects a NON-ZERO failed
count, so a "0 passed, 0 failed -- skipped cleanly" line is ACCEPTED
and the run goes GREEN having proved nothing.

So this fixture creates the eleven rows, with their DESCRIPTIVE
locators, so the migration has something to rewrite on CI.

WHAT THE FIXTURE IS NOT
-----------------------
It is not a copy of live's data. It is the SHAPE the migration reads:
the derived ids, the eleven keyed rows, and the descriptive locators
that the migration is expected to replace.

THE VALUES ARE PULLED, NOT TYPED
--------------------------------
The eleven old locators are long English descriptions with embedded
Chinese passages, and the new ones are long Chinese passages. A
hand-typed character in either is a character that does not match the
bundle, and the migration would then rewrite the row with a locator
that does not resolve. So the fixture is generated: the old locators
come from the copy of live, and the new ones from the bundle.

The fixture's ids are the DERIVED ids -- uuid5 of the bundle's
canonical key -- because that is the id the migration's UPDATE names.
A fixture row with a different id would simply not be found.

READ-ONLY: nothing here touches a database.
"""
from __future__ import annotations

import os
import subprocess
import uuid

import yaml

WT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
NS = uuid.UUID("6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607")
BUNDLE = os.path.join(WT, "docs/bundles/chongqing-hot-pot.depth.yaml")
OUT = os.path.join(WT, "packages/db/seed-chongqing-locators.sql")

# The dish the fixture's rows belong to. Its id is FIXED, and it is
# the id the existing `seed-chongqing-journey.sql` fixture uses, so
# the two fixtures compose -- whichever runs first creates the dish
# and the other finds it.
DISH_ID = "00000000-0000-0000-0000-000000000316"
DISH_SLUG = "chongqing-hot-pot"

# The source the rows point at. It is the source the fixture for
# gus-251/252 already creates, so the two fixtures share one source
# row and cannot collide.
SOURCE_ID = "00000000-0000-0000-0000-000000000327"


def sql_literal(value: str) -> str:
    """A PostgreSQL string literal, built BY CONSTRUCTION.

    A single quote is doubled and a backslash is doubled; nothing
    else is touched. The values are Chinese passages and English
    descriptions containing apostrophes ("the dish's own"), so the
    escaping has to be right the first time.
    """
    return "'" + value.replace("\\", "\\\\").replace("'", "''") + "'"


def live_locators() -> dict[tuple[str, str], str]:
    """The eleven OLD locators, read from the copy of live.

    They are read from the bundle ON `origin/main` -- not from this
    branch's bundle, and not from a database.

    Two reasons, and both matter.

    This branch's bundle carries the VERBATIM locators (that is the
    whole point of the change), so reading from it would give the
    fixture the AFTER state, and the migration would find nothing to
    rewrite -- the fixture would test nothing.

    And a database cannot be trusted for this: the copy of live is
    the very database the migration is rehearsed against, so once the
    rehearsal has run, the copy holds the AFTER state too. Reading
    the BEFORE state from the database the rehearsal mutates is a
    circular dependency.

    `origin/main` is the authority for the BEFORE state: it is the
    reviewed, applied bytes -- the descriptive locators that are on
    live right now.
    """
    raw = subprocess.run(
        ["git", "-C", WT, "show", "origin/main:docs/bundles/chongqing-hot-pot.depth.yaml"],
        capture_output=True,
        timeout=60,
    )
    if raw.returncode != 0:
        raise SystemExit(
            "FAIL: cannot read docs/bundles/chongqing-hot-pot.depth.yaml from "
            "origin/main. Run `git fetch origin main` first."
        )
    doc = yaml.safe_load(raw.stdout.decode("utf-8"))

    found: dict[tuple[str, str], str] = {}
    for section, table in (("culture_items", "dish_culture_items"), ("venues", "dish_venues")):
        for row in doc.get(section) or []:
            old = (row.get("locator") or "").strip()
            if not old:
                raise SystemExit(f"FAIL {row['key']}: origin/main's bundle has no locator.")
            found[(table, row["key"])] = old
    return found


def main() -> int:
    doc = yaml.safe_load(open(BUNDLE, encoding="utf-8"))
    olds = live_locators()

    lines = []
    A = lines.append

    A("-- The Chongqing locator fixture.")
    A("--")
    A("-- `gus-253` rewrites the `source_locator` of eleven Chongqing")
    A("-- culture items and venues from a DESCRIPTION of a passage into")
    A("-- the passage itself.")
    A("--")
    A("-- The CI database is a FIXTURE of 25 dishes, and")
    A("-- 'chongqing-hot-pot' is not among them. So without this")
    A("-- fixture the migration would find no rows, report \"rewrote 0")
    A("-- locator(s)\", and PASS -- while the rewrite, which is the")
    A("-- entire point of the migration, went untested.")
    A("--")
    A("-- `scripts/check-ci-markers.sh` only rejects a NON-ZERO failed")
    A("-- count, so a \"0 passed, 0 failed -- skipped cleanly\" line is")
    A("-- ACCEPTED and the run goes GREEN having proved nothing. That is")
    A("-- the trap `gus-251` and `gus-252` fell into.")
    A("--")
    A("-- WHAT THIS CREATES")
    A("-- ------------------")
    A("-- The eleven keyed rows, with the DESCRIPTIVE locators they")
    A("-- carry on live. The migration replaces those; the fixture is")
    A("-- what gives it something to replace.")
    A("--")
    A("-- The ids are the DERIVED ids -- uuid5 of the bundle's canonical")
    A("-- key -- because that is the id the migration's UPDATE names. A")
    A("-- row with any other id would simply not be found.")
    A("--")
    A("-- The dish is the one `seed-chongqing-journey.sql` creates, and")
    A("-- the source is the one it creates too, so the two fixtures")
    A("-- compose whichever runs first.")
    A("--")
    A("-- The values are PULLED, not typed: the descriptive locators")
    A("-- come from the copy of live and the verbatim ones from the")
    A("-- bundle. A hand-typed character in either would be a")
    A("-- character that does not match, and the migration would then")
    A("-- write a locator that does not resolve.")
    A("--")
    A("-- The dish is 'draft', so it is invisible to the API's dish")
    A("-- list and cannot change what CI asserts.")
    A("--")
    A("-- The venue rows do NOT name `confidence`: live's")
    A("-- `dish_venues` has that column, but the CI CHAIN's does not")
    A("-- yet, so a fixture that named it would fail on CI with")
    A("-- \"column confidence of relation dish_venues does not exist\" --")
    A("-- and a fixture that fails is a fixture that never loads, so")
    A("-- the migration would find nothing to rewrite and the step")
    A("-- would prove nothing. The fixture names only the columns that")
    A("-- BOTH shapes have.")
    A("--")
    A("-- `source_locator` is the column the migration reads and writes,")
    A("-- so it is the only one that matters here.")
    A("")

    A("BEGIN;")
    A("")

    A("-- The dish. 'draft', so it never appears in the API's list.")
    A("INSERT INTO dishes (")
    A("  id, slug, canonical_name, short_description, long_description,")
    A("  status, created_by, last_edited_by")
    A(")")
    A("VALUES (")
    A(f"  '{DISH_ID}'::uuid,")
    A(f"  '{DISH_SLUG}',")
    A("  'Chongqing hot pot',")
    A("  'A Sichuanese hot pot whose roots are contested.',")
    A("  'CI fixture dish for the Chongqing culture items and venues whose "
      "descriptive source locators the reader-text migration rewrites.',")
    A("  'draft',")
    A("  'ci-fixture',")
    A("  'ci-fixture'")
    A(")")
    A("ON CONFLICT (id) DO NOTHING;")
    A("")

    A("-- The source the rows point at. It is the source")
    A("-- `seed-chongqing-journey.sql` already creates, so the two")
    A("-- fixtures share one source row and cannot collide.")
    A("INSERT INTO sources (")
    A("  id, source_type, title, citation_text, language, reliability,")
    A("  created_at, created_by")
    A(")")
    A("VALUES (")
    A(f"  '{SOURCE_ID}'::uuid,")
    A("  'web',")
    A("  'The source of China''s mala hot pot is Chongqing',")
    A("  '中国麻辣火锅的源头在重庆',")
    A("  'zh',")
    A("  'secondary',")
    A("  now(),")
    A("  'ci-fixture'")
    A(")")
    A("ON CONFLICT (id) DO NOTHING;")
    A("")

    A("-- The eleven rows.")
    A("--")
    A("-- Each row carries the DESCRIPTIVE locator it has on live, so")
    A("-- the migration's BEFORE proof sees the state it expects and")
    A("-- its write has real work to do.")
    for section, table, extra in (
        ("culture_items", "dish_culture_items", None),
        ("venues", "dish_venues", None),
    ):
        A(f"-- ── the {section.replace('_', ' ')} ──")
        for row in doc.get(section) or []:
            rid = str(uuid.uuid5(NS, row["canonical_key"]))
            old = olds[(table, row["key"])]
            if section == "culture_items":
                A("INSERT INTO dish_culture_items (")
                A("  id, dish_id, kind, place_label, period_label, label,")
                A("  scope_note, evidence_kind, confidence, source_id,")
                A("  source_locator, source_language, attributed_to")
                A(")")
                A("VALUES (")
                A(f"  '{rid}'::uuid,")
                A(f"  '{DISH_ID}'::uuid,")
                A(f"  {sql_literal(row['kind'])},")
                A(f"  {sql_literal(row.get('place_label') or '')},")
                A(f"  {sql_literal(row.get('period_label') or '')},")
                A(f"  {sql_literal(row['label'])},")
                A(f"  {sql_literal(row.get('scope_note') or '')},")
                A(f"  {sql_literal(row.get('evidence_kind') or '')},")
                A(f"  {sql_literal(row.get('confidence') or '')},")
                A(f"  '{SOURCE_ID}'::uuid,")
                A(f"  {sql_literal(old)},")
                A(f"  {sql_literal(row.get('source_language') or 'zh')},")
                A(f"  {sql_literal(row.get('attributed_to') or '')}")
                A(")")
                A("ON CONFLICT (id) DO NOTHING;")
            else:
                A("INSERT INTO dish_venues (")
                A("  id, dish_id, name, name_gloss, place_label, role,")
                A("  years_label, source_id, source_locator, status,")
                A("  status_source_id, status_checked_at")
                A(")")
                A("VALUES (")
                A(f"  '{rid}'::uuid,")
                A(f"  '{DISH_ID}'::uuid,")
                A(f"  {sql_literal(row['name'])},")
                A(f"  {sql_literal(row.get('name_gloss') or '')},")
                A(f"  {sql_literal(row['place_label'])},")
                A(f"  {sql_literal(row['role'])},")
                A(f"  {sql_literal(row.get('years_label') or '')},")
                A(f"  '{SOURCE_ID}'::uuid,")
                A(f"  {sql_literal(old)},")
                A(f"  {sql_literal(row.get('status') or '')},")
                A(f"  '{SOURCE_ID}'::uuid,")
                _ts = row.get("status_checked_at") or ""
                A(f"  {sql_literal(_ts)}::timestamptz" if _ts else "  NULL")
                A(")")
                A("ON CONFLICT (id) DO NOTHING;")
        A("")

    A("COMMIT;")

    open(OUT, "w", encoding="utf-8").write("\n".join(lines) + "\n")
    print(f"WROTE {OUT}")
    print(f"  {len(olds)} row(s) created")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
