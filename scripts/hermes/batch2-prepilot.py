#!/usr/bin/env python3
"""Put a scratch database into the PRE-PILOT state for a Batch 2 bundle.

WHY
---
A bundle binding describes what the bundle does to a database that does
NOT hold its rows yet -- the importer's own words. So the deltas in
`scripts/live-declared-changes.txt` are measured against that state,
and this script produces it.

It removes the bundle's OWN rows and leaves everything else alone:
the dish row stays (the bundle does not create the dish), and no other
bundle's rows are touched.

For tom yum and chongqing hot pot the rows to remove are the ones the
bundle itself carries, so the removal is expressed as "the rows that
belong to this dish" -- which is the same scoping the test
`scripts/test-bundle-import.py` uses for its own reset.

READ-ONLY with respect to live: the target is a scratch database on
the local test postgres. `scripts/lib/db_guard.py` refuses the live
name.
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys

WT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(WT, "scripts", "lib"))

CONTAINER = "gustale-test-postgres"

# The rows each bundle carries, and the table each rides in.
#
# The translations are removed BEFORE their parents, because the
# translation table's foreign key points at them.
TABLES_BY_SLUG = {
    "chongqing-hot-pot": [
        "dish_culture_item_translations",
        "dish_venue_translations",
        "dish_culture_items",
        "dish_venues",
        "dish_practice_notes",
    ],
    "tom-yum": [
        "dish_journey_movements",
        "dish_journey_beats",
        "dish_dish_ingredient_categories",
        "dish_ingredients",
        "dish_lineages",
        "dish_culture_items",
        "dish_venues",
        "dish_practice_notes",
    ],
}

# The SOURCES a bundle's rows cite.
#
# `sources` is not scoped by dish -- a source is shared -- so the rows
# a bundle would INSERT are the sources it declares, and those are
# removed by their own ids. The ids are derived, so the same rows come
# out on every machine.
#
# A source that ANOTHER dish's rows cite is left alone: removing it
# would take another bundle's rows with it, and the measurement would
# then be of a database nobody applies to.
SOURCE_KEYS = {
    "chongqing-hot-pot": [
        "s01-difangzhi", "s02-cqcb-linwenyu", "s03-ccas-renminwang",
        "s04-chinanews-nieganru", "s05-xinhua-2026", "s07-3gmuseum-huoguo",
    ],
    "tom-yum": [
        "s01-ich-thailand-tomyum-kung", "s03-thaijo-100-years-tomyum-recipe",
        "s19-michelin-thai-soups-explained-tom-yum", "s20-mfa-th-unesco-tomyum",
        "s23-ich-thailand-ebook-tomyam", "s24-timeout-tomyum-goong-banglamphu",
        "v01-ich-tomyum-knowledgebook", "v02-mitr-koyuan",
        "v10-michelin-akkee-tomyum", "v22-thairath-jayfai-retraction",
        "v25-blueelephant-aboutus",
    ],
}


def psql(db: str, sql: str) -> str:
    proc = subprocess.run(
        [
            "docker", "exec", "-u", "postgres", CONTAINER,
            "psql", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1", "-tAc", sql,
        ],
        capture_output=True,
        text=True,
        timeout=120,
    )
    if proc.returncode != 0:
        raise SystemExit(f"psql failed on {db}: {proc.stderr.strip()[:600]}")
    return proc.stdout.strip()


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--db", required=True)
    ap.add_argument("--slug", required=True)
    ap.add_argument(
        "--keep-sources",
        action="store_true",
        help=(
            "leave the bundle's sources in place. The LIVE shape: the "
            "sources are already live, so the bundle does not create them "
            "and `sources` is not part of its first application."
        ),
    )
    args = ap.parse_args()

    from db_guard import resolve  # noqa: PLC0415

    db = resolve(args.db, purpose="the pre-pilot reset")

    slug = args.slug

    # THE DISH ROW IS A PREREQUISITE, NOT SOMETHING THE BUNDLE CREATES.
    #
    # "A bundle deepens a dish; it does not create one" -- the
    # importer refuses a bundle whose dish is not on the database. So
    # the pre-pilot state needs the dish to be THERE, with none of the
    # bundle's own rows.
    #
    # The CI-shaped database carries a fixture of twenty-five dishes and
    # 'tom-yum' is not among them, so the dish is created here, in the
    # 'draft' status the fixtures use -- a draft dish is invisible to
    # the API's dish list, so it cannot change what the API tests
    # assert.
    existing = psql(db, f"SELECT id::text FROM public.dishes WHERE slug = '{slug}' LIMIT 1;")
    if not existing:
        psql(
            db,
            f"""INSERT INTO public.dishes
                (id, slug, canonical_name, short_description, long_description,
                 status, created_by, last_edited_by)
                VALUES ('00000000-0000-0000-0000-000000000317'::uuid, '{slug}',
                        '{slug}', 'A dish the Batch 2 pre-pilot measurement deepens.',
                        'CI fixture dish for the Batch 2 pre-pilot measurement.',
                        'draft', 'ci-fixture', 'ci-fixture');""",
        )
        print(f"  dishes: created the {slug} dish")

    for table in TABLES_BY_SLUG[slug]:
        if table.endswith("_translations"):
            parent = table[: -len("_translations")]
            # dish_culture_item_translations -> dish_culture_items
            if parent == "dish_culture_item":
                parent = "dish_culture_items"
            elif parent == "dish_venue":
                parent = "dish_venues"
            key = "culture_item_id" if "culture" in parent else "venue_id"
            sql = (
                f"DELETE FROM public.{table} WHERE {key} IN "
                f"(SELECT x.id FROM public.{parent} x "
                f"JOIN public.dishes d ON d.id = x.dish_id WHERE d.slug = '{slug}');"
            )
        else:
            sql = (
                f"DELETE FROM public.{table} WHERE dish_id IN "
                f"(SELECT id FROM public.dishes WHERE slug = '{slug}');"
            )
        out = psql(db, sql)
        print(f"  {table}: {out or '0'} row(s) removed")

    # The bundle's own SOURCES go too -- unless they are being kept.
    #
    # `sources` is not scoped by dish, so the rows the bundle would
    # insert are the sources it declares. Their ids are derived, so
    # the same rows come out on every machine.
    #
    # A source that another bundle's rows also cite is left alone --
    # removing it would take that bundle's rows with it. And a source
    # that ANOTHER row still references cannot be removed at all: the
    # foreign key forbids it, and it should, because that row is
    # another bundle's business.
    #
    # TWENTY tables carry a foreign key into `sources`, and the list
    # changes as the schema grows. So rather than enumerate them by
    # hand -- a list that would silently rot -- the removal is driven
    # by the DATABASE'S OWN constraint list, and a source that is
    # still referenced is left in place.
    #
    # A source that IS referenced stays, and the measurement then
    # finds that source already present -- which is correct: the
    # bundle would not have created it either.
    import uuid as _uuid

    ns = _uuid.UUID("6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607")
    removed = 0
    kept = 0
    if args.keep_sources:
        print("  sources: kept (the LIVE shape -- they are already live)")
    else:
        # The referencing table/column pairs, read from the CATALOGUE
        # of foreign keys into public.sources.
        #
        # `information_schema.constraint_column_usage` names the
        # REFERENCED column, not the referencing one, so it cannot
        # build the guard. `pg_constraint`'s conkey/confkey pairs do
        # -- and the query is the database's own list, so it cannot
        # rot when a table is added.
        refs = psql(
            db,
            """SELECT src_ns.nspname||'.'||src.relname||'.'||a.attname
                 FROM pg_constraint con
                 JOIN pg_class src ON src.oid = con.conrelid
                 JOIN pg_namespace src_ns ON src_ns.oid = src.relnamespace
                 JOIN pg_class tgt ON tgt.oid = con.confrelid
                 JOIN pg_namespace tgt_ns ON tgt_ns.oid = tgt.relnamespace
                 JOIN LATERAL unnest(con.conkey, con.confkey) AS k(conk, confk)
                   ON true
                 JOIN pg_attribute a
                   ON a.attrelid = con.conrelid AND a.attnum = k.conk
                 WHERE con.contype = 'f'
                   AND tgt_ns.nspname = 'public'
                   AND tgt.relname = 'sources'
                   AND a.attnum = k.conk
                 GROUP BY 1;""",
        )
        for key in SOURCE_KEYS.get(slug, []):
            rid = str(_uuid.uuid5(ns, key))
            # `ref` is `public.<table>.<column>`, so the table and the
            # column come straight off it.
            guard = " AND ".join(
                f"NOT EXISTS (SELECT 1 FROM {ref.rsplit('.', 1)[0]} t "
                f"WHERE t.{ref.rsplit('.', 1)[1]} = '{rid}')"
                for ref in refs.split("\n")
                if ref.strip()
            )
            out = psql(
                db,
                f"DELETE FROM public.sources WHERE id = '{rid}' AND {guard};",
            )
            if out.startswith("DELETE") and out.split()[1] != "0":
                removed += 1
            else:
                kept += 1

    print(f"  sources: {removed} removed, {kept} kept (still referenced by other rows)")

    # The ledger and the history rows for this dish go too, so the
    # measurement starts from a state with no record of the bundle.
    psql(db, f"DELETE FROM public.gus_bundles_applied WHERE dish_slug = '{slug}';")
    psql(
        db,
        f"DELETE FROM public.edit_history WHERE target_type = 'dish' "
        f"AND target_id IN (SELECT id FROM public.dishes WHERE slug = '{slug}');",
    )
    print(f"PRE-PILOT: {db} is reset for {slug}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
