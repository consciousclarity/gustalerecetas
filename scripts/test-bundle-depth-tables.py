"""
The acceptance proofs for the DEPTH TABLES: the five tables a bundle
carries from Dish #2 onward, so the Diffusion Map has real data.

  dish_lineages                  -- the dish's place in a food tradition
  dish_ingredients               -- what is in it
  dish_dish_ingredient_categories -- what KIND of thing it is
  dish_journey_beats             -- attested moments in its story
  dish_journey_movements         -- how it travelled from one to the next

WHAT THIS PROVES
----------------
  1. a bundle carrying all five blocks produces the full diff
  2. the apply writes the rows, with the right values
  3. the VOCABULARY slugs are RESOLVED to ids -- and a slug the
     platform does not have is REFUSED, with the vocabulary listed
  4. the second apply is a no-op: same fingerprint, no extra rows
  5. re-ordering the journey beats moves the rows in place, and does
     not trip the UNIQUE(dish_id, sequence) constraint
  6. an undeclared delta in a depth table is refused

THE PROOFS RUN AGAINST A COPY
-----------------------------
Never against live. The database is the test Postgres container, and
the dish is a scratch dish the proof creates and drops.
"""

from __future__ import annotations

import os
import subprocess
import sys
import uuid

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(REPO, "scripts", "lib"))

CONTAINER = "gustale-test-postgres"
DB = os.environ.get("GUSTALE_IMPORT_TEST_DB", "gustale_import_test")

#: The declaration file the proofs bind their own bundles in. It is
#: the PROOFS' file, not the live gate's: `GUSTALE_DECLARATION_FILE`
#: points the importer at it, so the checked-in
#: `scripts/live-declared-changes.txt` is never written by a test.
DECLARATION_FILE = "/tmp/bundle-depth-probe-declared-changes.txt"

_failures: list[str] = []
_checks = 0

#: The scratch dish the proofs write to. It is created and dropped by
#: the proofs, so a run leaves the database as it found it.
SCRATCH_SLUG = "zz-bundle-depth-probe"
SCRATCH_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"

#: The namespace the bundle's derived ids live in -- the SAME one the
#: importer uses, so the ids in the proof bundle are the ids the
#: importer will derive.
NAMESPACE = uuid.UUID("6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607")


def check(label: str, ok: bool, detail: str = "") -> bool:
    """Assert one thing, and say so."""
    global _checks
    _checks += 1
    if ok:
        print(f"  ok   {label}")
    else:
        print(f"  FAIL {label}{(': ' + detail) if detail else ''}")
        _failures.append(label)
    return ok


def psql(sql: str, db: str = DB) -> str:
    """Run SQL in the test container and return its output."""
    proc = subprocess.run(
        ["docker", "exec", "-i", "-u", "postgres", CONTAINER,
         "psql", "-U", "postgres", "-d", db, "-t", "-A", "-F", "\x1f", "-f", "-"],
        input=sql, capture_output=True, text=True, timeout=180,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"psql failed: {proc.stderr.strip()[:600]}")
    return proc.stdout.strip()


def import_bundle(path: str, *args: str, db: str = DB) -> subprocess.CompletedProcess:
    """Run the importer against the test database.

    The database is in a CONTAINER, so the importer's `psql` runs
    inside it -- which is what `GUSTALE_PG_CONTAINER` names.

    The DECLARATION file is the test's own: the importer refuses a
    bundle that is not bound, and the checked-in declaration file
    binds only the Chongqing bundle. So the proof writes its own
    binding file and points the importer at it -- which is why
    `GUSTALE_DECLARATION_FILE` exists. The live gate's file is never
    written to by a test.
    """
    env = dict(os.environ)
    env["GUSTALE_PG_CONTAINER"] = CONTAINER
    env["GUSTALE_DECLARATION_FILE"] = DECLARATION_FILE
    env["PGHOST"] = "127.0.0.1"
    # THE PORT COMES FROM THE ENVIRONMENT TOO, for the same reason:
    # the CI's postgres service publishes 5432 and the WSL test
    # container publishes 5434. The hardcoded 5434 meant the gate could
    # not reach the CI's database at all.
    env["PGPORT"] = os.environ.get("PGPORT", "5434")
    env["PGUSER"] = "postgres"
    env["PGDATABASE"] = db
    # THE PASSWORD COMES FROM THE ENVIRONMENT, and the default is the
    # test container's own: `gustale-test-postgres` is created with
    # POSTGRES_PASSWORD=gustale, and the CI's postgres service is
    # created with the same value. This line used to hardcode
    # "postgres", which is neither -- so the gate could not connect at
    # all, here or in the CI, and every assertion after it was
    # unreachable.
    #
    # The convention is the repo's: `${PGPASSWORD:-gustale}`, as in
    # scripts/ci-migration-chain.sh and
    # scripts/verify-atlas-tests-detect-regression.sh.
    env["PGPASSWORD"] = os.environ.get("PGPASSWORD", "gustale")
    proc = subprocess.run(
        [sys.executable, os.path.join(REPO, "scripts", "gustale-import"),
         path, *args],
        capture_output=True, text=True, timeout=600, env=env, cwd=REPO,
    )
    return proc


def depth_counts(db: str = DB) -> dict[str, int]:
    """The row counts of the five depth tables, for the scratch dish."""
    sql = """
    SELECT
      (SELECT count(*) FROM public.dish_lineages
        WHERE dish_id = '{sid}') AS lineages,
      (SELECT count(*) FROM public.dish_ingredients
        WHERE dish_id = '{sid}') AS ingredients,
      (SELECT count(*) FROM public.dish_dish_ingredient_categories
        WHERE dish_id = '{sid}') AS categories,
      (SELECT count(*) FROM public.dish_journey_beats
        WHERE dish_id = '{sid}') AS beats,
      (SELECT count(*) FROM public.dish_journey_movements
        WHERE dish_id = '{sid}') AS movements
    """.format(sid=SCRATCH_ID)
    out = psql(sql, db)
    parts = out.split("\x1f")
    return {
        "lineages": int(parts[0]),
        "ingredients": int(parts[1]),
        "categories": int(parts[2]),
        "beats": int(parts[3]),
        "movements": int(parts[4]),
    }


def fingerprint(db: str = DB) -> str:
    """A fingerprint of the five depth tables for the scratch dish."""
    sql = """
    SELECT md5(string_agg(x, '|' ORDER BY x)) FROM (
      SELECT 'L:' || lineage_id::text || ':' || role || ':' || coalesce(sort_order::text, '')
        FROM public.dish_lineages WHERE dish_id = '{sid}'
      UNION ALL
      SELECT 'I:' || ingredient_id::text || ':' || coalesce(position::text, '')
        FROM public.dish_ingredients WHERE dish_id = '{sid}'
      UNION ALL
      SELECT 'C:' || value_id::text || ':' || coalesce(status, '')
        FROM public.dish_dish_ingredient_categories WHERE dish_id = '{sid}'
      UNION ALL
      SELECT 'B:' || id::text || ':' || sequence::text || ':' || coalesce(place_name, '')
        FROM public.dish_journey_beats WHERE dish_id = '{sid}'
      UNION ALL
      SELECT 'M:' || from_beat_id::text || ':' || to_beat_id::text
        FROM public.dish_journey_movements WHERE dish_id = '{sid}'
    ) t
    """.format(sid=SCRATCH_ID)
    return psql(sql, db)


def make_scratch_dish(db: str = DB) -> None:
    """Create the scratch dish, and drop any previous one."""
    psql(
        f"""
        DELETE FROM public.dish_relations WHERE dish_id = '{SCRATCH_ID}'
          OR from_dish_id = '{SCRATCH_ID}' OR to_dish_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_journey_movements WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_journey_beats WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_dish_ingredient_categories WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_ingredients WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_lineages WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.gus_bundles_applied WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.edit_history WHERE target_id = '{SCRATCH_ID}';
        DELETE FROM public.dishes WHERE id = '{SCRATCH_ID}';
        """,
        db,
    )
    psql(
        f"""
        INSERT INTO public.dishes (id, slug, canonical_name, status)
        VALUES ('{SCRATCH_ID}', '{SCRATCH_SLUG}', 'Depth probe', 'draft');
        """,
        db,
    )


def drop_scratch_dish(db: str = DB) -> None:
    """Remove the scratch dish and everything that hangs off it."""
    make_scratch_dish(db)
    psql(f"DELETE FROM public.dishes WHERE id = '{SCRATCH_ID}';", db)


def _src(key: str, title: str, url: str) -> str:
    """One source block, with its DERIVED id."""
    sid = uuid.uuid5(NAMESPACE, key)
    return (
        f"  - key: {key}\n"
        f"    id: {sid}\n"
        "    source_type: web\n"
        f"    title: \"{title}\"\n"
        f"    url: \"{url}\"\n"
        "    language: en\n"
        "    citation_text: \"[probe] the probe\"\n"
        "    source_class: S4\n"
    )


#: The two journey beats, as SEPARATE blocks, so the reorder proof
#: can swap them without rewriting the YAML by hand.
BEAT_FIRST = """  - key: b01-first
    place_name: The first place
    lat: 1.5
    lng: 103.5
    year_approx: 1900
    label: The first attested moment
    confidence: likely
    source: s01-probe
    title: A probe title
    date_label: "c. 1900"
    date_precision: circa
    evidence_kind: reference_work
    locator: p. 1
    authors: A. Probe
    place_role: attestation
    scope_note: A probe scope note.
    bounds: [1.0, 2.0, 103.0, 104.0]
    regions: [SG]
"""

BEAT_SECOND = """  - key: b02-second
    place_name: The second place
    lat: 2.5
    lng: 104.5
    year_approx: 1950
    label: The second attested moment
    confidence: possible
    source: s02-probe
    title: A second probe title
    date_label: "c. 1950"
    date_precision: circa
    evidence_kind: comparison
    locator: p. 2
    authors: B. Probe
    place_role: circulation
    scope_note: Another probe scope note.
    bounds: [2.0, 3.0, 104.0, 105.0]
    regions: [MY]
"""

#: The movement that joins them.
#:
#: NOTE: no `locator`. `dish_journey_movements` has no such column, so
#: a bundle may not carry one -- the SOURCE carries the locator
#: instead. A bundle that carried one would look like evidence and be
#: dropped on the floor.
MOVEMENT = """journey_movements:
  - key: m01-movement
    from: b01-first
    to: b02-second
    label: The move between the two places
    confidence: likely
    source: s01-probe
"""


def bundle_text(lineages: str = "", ingredients: str = "",
                categories: str = "", beats: str = "",
                movements: str = "") -> str:
    """A probe bundle carrying the five depth blocks."""
    return f"""
format_version: 1
bundle_key: zz-bundle-depth-probe.depth

dish:
  slug: {SCRATCH_SLUG}
  name: Depth probe

sources:
{_src("s01-probe", "A probe source", "https://example.org/probe-1")}
{_src("s02-probe", "A second probe source", "https://example.org/probe-2")}
{lineages}{ingredients}{categories}{beats}{movements}"""


def write_bundle(text: str, name: str = "depth-probe") -> str:
    """Write a bundle to /tmp and return its path."""
    path = os.path.join("/tmp", f"bundle-{name}.yaml")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(text)
    return path


#: A catalogue for the duplication proof: the shape the real one has --
#: a JSONL file of {slug, name, intro} records, one per published page.
#: The proof builds one with a page whose text is COPIED into a claim.
CATALOGUE = "/tmp/bundle-depth-probe-catalogue.jsonl"


def write_catalogue(pages: list[tuple[str, str, str]]) -> str:
    """Write a catalogue of published pages."""
    import json as _json
    with open(CATALOGUE, "w", encoding="utf-8") as fh:
        for slug, name, intro in pages:
            fh.write(_json.dumps({"slug": slug, "name": name, "intro": intro},
                                  ensure_ascii=False) + "\n")
    return CATALOGUE


def bundle_sha(path: str) -> str:
    """The sha256 of a bundle's BYTES.

    The binding names the bytes, so the proof must hash the same
    bytes the importer reads -- the file's own bytes, not a
    re-serialisation of what was parsed.
    """
    import hashlib
    with open(path, "rb") as fh:
        return hashlib.sha256(fh.read()).hexdigest()


def write_declaration(lines: list[str]) -> None:
    """Write the proofs' own declaration file.

    The importer refuses a bundle that is not bound, and it refuses a
    bundle whose binding does not match what the apply would do. So
    the proof binds its bundle with the EXPLICIT form -- the insert,
    delete and update counts -- and the importer checks them one for
    one.
    """
    with open(DECLARATION_FILE, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")


def bind(sha: str, tables: dict[str, tuple[int, int, int]]) -> None:
    """Bind one bundle, with the explicit per-action counts."""
    lines = [f"bundle:{sha} {table} +{ins} +{dele} +{upd}"
             for table, (ins, dele, upd) in sorted(tables.items())]
    write_declaration(lines)


def main() -> int:
    print("=== the depth-table acceptance proofs ===")
    print(f"  database: {DB} (in {CONTAINER})")
    print(f"  dish:     {SCRATCH_SLUG}")

    print()
    print("--- setup: the scratch dish and the vocabulary")

    make_scratch_dish()

    # The vocabulary the probe names. The slugs must EXIST in the
    # platform's vocabulary, or the importer must refuse -- so the
    # proof reads the live vocabulary rather than assuming one.
    vocab = psql(
        """
        SELECT l.slug, i.slug, c.slug FROM public.lineages l
        CROSS JOIN LATERAL (SELECT slug FROM public.ingredients LIMIT 1) i
        CROSS JOIN LATERAL (SELECT slug FROM public.ingredient_categories LIMIT 1) c
        LIMIT 1
        """
    )
    check("the platform's vocabulary is readable", bool(vocab), vocab)
    if not vocab:
        return 1
    lineage_slug, ingredient_slug, category_slug = vocab.split("\x1f")
    print(f"  lineage={lineage_slug} ingredient={ingredient_slug} "
          f"category={category_slug}")

    print()
    print("--- proof 1: a bundle carrying all five blocks produces the full diff")

    full = bundle_text(
        lineages=f"""
lineages:
  - key: l01-lineage
    lineage: {lineage_slug}
    role: regional_variant
    explanation: The probe names a lineage the platform holds.
    changed_elements: [spice_profile]
    confidence_level: likely
    sort_order: 1
""",
        ingredients=f"""
ingredients:
  - key: i01-ingredient
    ingredient: {ingredient_slug}
    position: 1
    quantity: "200"
    unit: g
    is_optional: false
    preparation_note: Chopped.
""",
        categories=f"""
ingredient_categories:
  - key: c01-category
    category: {category_slug}
    provenance: preparation
    status: active
""",
        beats="\njourney_beats:\n" + BEAT_FIRST + BEAT_SECOND,
        movements="\n" + MOVEMENT,
    )
    path = write_bundle(full)

    # The binding: the EXPLICIT form, with the counts the apply will
    # make. The importer checks them one for one, so a bundle that
    # did something else is refused.
    bind(bundle_sha(path), {
        "dish_lineages": (1, 0, 0),
        "dish_ingredients": (1, 0, 0),
        "dish_dish_ingredient_categories": (1, 0, 0),
        "dish_journey_beats": (2, 0, 0),
        "dish_journey_movements": (1, 0, 0),
        "sources": (2, 0, 0),
    })

    proc = import_bundle(path)
    out = proc.stdout + proc.stderr
    check("the dry run exits 0", proc.returncode == 0, out[-800:])
    for table in ("dish_lineages", "dish_ingredients",
                  "dish_dish_ingredient_categories", "dish_journey_beats",
                  "dish_journey_movements"):
        check(f"the dry run names {table}", table in out, out[-800:])

    print()
    print("--- proof 2: the apply writes the rows, with the right values")

    proc = import_bundle(path, "--apply")
    out = proc.stdout + proc.stderr
    check("the apply exits 0", proc.returncode == 0, out[-800:])

    counts = depth_counts()
    check("one lineage row", counts["lineages"] == 1, str(counts))
    check("one ingredient row", counts["ingredients"] == 1, str(counts))
    check("one category row", counts["categories"] == 1, str(counts))
    check("two journey beats", counts["beats"] == 2, str(counts))
    check("one journey movement", counts["movements"] == 1, str(counts))

    # The slug became the id. The row must point at the vocabulary's
    # row, not at a slug.
    lineage_id = psql(
        f"SELECT lineage_id::text FROM public.dish_lineages "
        f"WHERE dish_id = '{SCRATCH_ID}'")
    expected_lineage = psql(
        f"SELECT id::text FROM public.lineages WHERE slug = '{lineage_slug}'")
    check("the lineage slug was resolved to its id",
          lineage_id == expected_lineage,
          f"got={lineage_id} expected={expected_lineage}")

    ingredient_id = psql(
        f"SELECT ingredient_id::text FROM public.dish_ingredients "
        f"WHERE dish_id = '{SCRATCH_ID}'")
    expected_ingredient = psql(
        f"SELECT id::text FROM public.ingredients WHERE slug = '{ingredient_slug}'")
    check("the ingredient slug was resolved to its id",
          ingredient_id == expected_ingredient,
          f"got={ingredient_id} expected={expected_ingredient}")

    # The beats' sequence is 1-based, in the bundle's order.
    seqs = psql(
        f"SELECT sequence FROM public.dish_journey_beats "
        f"WHERE dish_id = '{SCRATCH_ID}' ORDER BY sequence").replace("\n", "\x1f")
    check("the beats are sequenced 1 and 2", seqs == "1\x1f2", seqs)

    # The movement points at the two beats.
    endpoints = psql(
        f"SELECT count(*) FROM public.dish_journey_movements m "
        f"JOIN public.dish_journey_beats b ON b.id = m.from_beat_id "
        f"JOIN public.dish_journey_beats c ON c.id = m.to_beat_id "
        f"WHERE m.dish_id = '{SCRATCH_ID}'")
    check("the movement points at two real beats", endpoints == "1", endpoints)

    # The jsonb columns carry JSON, not Python's repr.
    bounds = psql(
        f"SELECT bounds::text FROM public.dish_journey_beats "
        f"WHERE dish_id = '{SCRATCH_ID}' ORDER BY sequence LIMIT 1")
    check("the bounds column holds JSON", bounds.startswith("["), bounds)
    check("the bounds column is not a Python repr",
          "'" not in bounds, bounds)

    print()
    print("--- proof 3: the second apply is a no-op")

    fp_before = fingerprint()
    counts_before = depth_counts()

    proc = import_bundle(path, "--apply")
    out = proc.stdout + proc.stderr
    check("the second apply exits 0", proc.returncode == 0, out[-800:])
    check("the row counts are unchanged", depth_counts() == counts_before,
          f"before={counts_before} after={depth_counts()}")
    check("the fingerprint is unchanged", fingerprint() == fp_before)

    proc = import_bundle(path)
    out = proc.stdout + proc.stderr
    check("the dry run against the applied state exits 0",
          proc.returncode == 0, out[-800:])
    check("the dry run reports zero deltas",
          "0" in out and ("delta" in out.lower() or "no change" in out.lower()),
          out[-500:])

    print()
    print("--- proof 4: a slug the platform does not have is REFUSED")

    before = depth_counts()
    fp_before = fingerprint()
    bad = write_bundle(
        bundle_text(
            lineages=f"""
lineages:
  - key: l01-lineage
    lineage: not-a-real-lineage-slug
    role: regional_variant
    explanation: A slug the platform does not hold.
    changed_elements: [spice_profile]
    confidence_level: likely
    sort_order: 1
""",
        ),
        "depth-bad-slug",
    )
    bind(bundle_sha(bad), {"dish_lineages": (1, 0, 0), "sources": (2, 0, 0)})
    proc = import_bundle(bad, "--apply")
    out = proc.stdout + proc.stderr
    check("the unknown slug is refused", proc.returncode != 0, out[-500:])
    check("the refusal names the slug",
          "not-a-real-lineage-slug" in out, out[-800:])
    check("the refusal names the vocabulary",
          "lineage" in out.lower(), out[-800:])
    check("nothing was written", depth_counts() == before,
          f"before={before} after={depth_counts()}")
    check("the fingerprint is unchanged", fingerprint() == fp_before)

    print()
    print("--- proof 5: re-ordering the beats moves the rows IN PLACE")

    # The beats' ids are DERIVED from their keys, so re-ordering the
    # bundle's list does not change WHICH row is which -- it changes
    # the `sequence` of two rows that already exist. The database's
    # UNIQUE(dish_id, sequence) constraint makes that a two-phase
    # write, and this proof is what proves the two-phase write works.
    ids_before = psql(
        f"SELECT id::text FROM public.dish_journey_beats "
        f"WHERE dish_id = '{SCRATCH_ID}' ORDER BY sequence").replace("\n", "\x1f")
    # The reorder SWAPS the two blocks: the second beat now comes
    # first in the list, so it takes sequence 1 and the first takes
    # sequence 2. Each beat keeps its own content -- only the ORDER
    # of the list changes.
    swapped = full.replace(
        BEAT_FIRST + BEAT_SECOND, BEAT_SECOND + BEAT_FIRST
    )
    check("the reordered bundle really swapped the beats",
          swapped != full)
    # The movement still joins the same two beats -- the movement is
    # a FACT about the story, not a position in it -- so it is
    # unchanged.
    path2 = write_bundle(swapped, "depth-reordered")

    # The reorder UPDATES the two beats' sequence -- the rows are the
    # same rows, moved. So the binding says two updates, not two
    # inserts and two deletes.
    bind(bundle_sha(path2), {
        "dish_journey_beats": (0, 0, 2),
        "dish_journey_movements": (0, 0, 0),
        "sources": (0, 0, 0),
    })

    proc = import_bundle(path2, "--apply")
    out = proc.stdout + proc.stderr
    check("the reordered apply exits 0", proc.returncode == 0, out[-800:])

    ids_after = psql(
        f"SELECT id::text FROM public.dish_journey_beats "
        f"WHERE dish_id = '{SCRATCH_ID}' ORDER BY sequence").replace("\n", "\x1f")
    check("the beats are still two rows", depth_counts()["beats"] == 2,
          str(depth_counts()))
    check("the ids moved with the sequence",
          sorted(ids_before.split("\x1f")) == sorted(ids_after.split("\x1f")),
          f"before={ids_before} after={ids_after}")
    check("the order actually changed", ids_before != ids_after,
          f"before={ids_before} after={ids_after}")

    # The sequence is still 1 and 2, and still unique.
    seqs = psql(
        f"SELECT sequence FROM public.dish_journey_beats "
        f"WHERE dish_id = '{SCRATCH_ID}' ORDER BY sequence").replace("\n", "\x1f")
    check("the beats are still sequenced 1 and 2", seqs == "1\x1f2", seqs)

    print()
    print("--- proof 6: an undeclared delta in a depth table is refused")

    before = depth_counts()
    fp_before = fingerprint()
    edited = swapped.replace(
        "    label: The first attested moment",
        "    label: The first attested moment EDITED",
    )
    path3 = write_bundle(edited, "depth-edited")

    # The edited bundle makes ONE update, to the beats' label. The
    # binding does NOT name the beats at all -- so the table the
    # bundle changes is a table the binding does not declare.
    #
    # This is the case a NET count cannot catch on its own: the row
    # count does not move, so a net binding would see nothing wrong.
    bind(bundle_sha(path3), {
        "dish_journey_movements": (0, 0, 0),
        "sources": (0, 0, 0),
    })

    proc = import_bundle(path3, "--apply")
    out = proc.stdout + proc.stderr
    check("the undeclared table is refused", proc.returncode != 0, out[-500:])
    check("the refusal names the undeclared table",
          "dish_journey_beats" in out, out[-500:])
    check("nothing was written", depth_counts() == before,
          f"before={before} after={depth_counts()}")
    check("the fingerprint is unchanged", fingerprint() == fp_before)

    print()
    print("--- proof 7: the binding's counts are compared BY ACTION")

    # The binding says what the review approved. So the counts it
    # carries are compared with the counts the apply would make -- one
    # action at a time, because a NET count cannot tell an insert
    # from an insert-and-a-delete, and cannot see an update at all.
    #
    # Three cases:
    #   a) the counts MATCH -> the apply is allowed.
    #   b) the counts DISAGREE -> the apply is refused.
    #   c) the bundle DELETES a row -> the apply is refused, whatever
    #      the binding says, because the importer does not delete.
    #
    # The proof uses the reordered bundle, which is already applied, so
    # the counts here are all zeros -- which is exactly the case that
    # is easiest to get wrong: a zero-diff apply is the idempotent
    # one, and the binding must not refuse it.

    print()
    print("  a) the counts match -> the apply is allowed")

    before = depth_counts()
    fp_before = fingerprint()
    sha = bundle_sha(path2)
    bind(sha, {
        "dish_journey_beats": (0, 0, 0),
        "dish_journey_movements": (0, 0, 0),
        "sources": (0, 0, 0),
    })
    proc = import_bundle(path2, "--apply")
    out = proc.stdout + proc.stderr
    check("the matching binding lets the apply through", proc.returncode == 0,
          out[-500:])
    check("the idempotent apply wrote nothing", depth_counts() == before,
          f"before={before} after={depth_counts()}")
    check("the idempotent apply changed nothing", fingerprint() == fp_before)

    print()
    print("  b) the counts disagree -> the apply is refused")

    # The EDITED bundle would make ONE update to the beats: the
    # label it changes. The binding declares the beats, but says TWO
    # updates. So the review approved less than the bundle does, and
    # the importer must refuse.
    #
    # The counts are compared per action, so a binding that is wrong
    # about the UPDATES is caught even though the row count does not
    # move at all -- which is exactly what a net count would miss.
    bind(bundle_sha(path3), {
        "dish_journey_beats": (0, 0, 2),
        "dish_journey_movements": (0, 0, 0),
        "sources": (0, 0, 0),
    })
    proc = import_bundle(path3, "--apply")
    out = proc.stdout + proc.stderr
    check("the mismatched binding is refused", proc.returncode != 0, out[-500:])
    check("the refusal names the action and the counts",
          "update" in out and "binding declares" in out, out[-500:])
    check("the refused apply wrote nothing", depth_counts() == before,
          f"before={before} after={depth_counts()}")
    check("the refused apply changed nothing", fingerprint() == fp_before)

    print()
    print("  c) a bundle that DELETES a row -> the apply is refused")

    # A bundle that names FEWER beats than the database holds would
    # delete the beat it drops -- except that the importer refuses
    # deletions outright, and the refusal happens before any write.
    #
    # The bundle under test declares ONE beat where two are applied,
    # so the second beat is a row the bundle no longer wants. The
    # movement goes too, because it names the beat that is going
    # away -- a movement whose endpoint is not declared is a bundle
    # the parser refuses anyway.
    one_beat = bundle_text(
        beats="journey_beats:\n" + BEAT_FIRST,
        movements="",
    )
    path_del = write_bundle(one_beat, "depth-delete")
    bind(bundle_sha(path_del), {
        "dish_journey_beats": (0, 1, 0),
        "dish_journey_movements": (0, 0, 0),
        "sources": (0, 0, 0),
    })
    proc = import_bundle(path_del, "--apply")
    out = proc.stdout + proc.stderr
    check("the delete is refused", proc.returncode != 0, out[-500:])
    # The refusal must be the DELETE refusal, not some other error
    # that happens to stop the apply -- a test that passes for the
    # wrong reason is worse than no test.
    check("the refusal is the delete refusal",
          "DELETE" in out and "does not delete" in out, out[-800:])
    check("the refusal names the table",
          "dish_journey_beats" in out, out[-800:])
    check("the refused delete wrote nothing", depth_counts() == before,
          f"before={before} after={depth_counts()}")
    check("the refused delete changed nothing", fingerprint() == fp_before)
    check("both beats are still there", depth_counts()["beats"] == 2,
          str(depth_counts()))

    print()
    print("--- proof 8: a FAILED apply leaves nothing behind")

    # The apply runs inside a transaction, so a failure takes the
    # half-written work back with it.
    #
    # This matters more than it looks: `psql` autocommits by default,
    # so without an explicit BEGIN a failed apply would leave the rows
    # it had already written committed -- content with no
    # edit_history row and no ledger row, which is the worst state
    # this importer can leave behind.
    print()
    print("  the session's transaction really rolls back")

    # The `psql` the connection runs is inside the CONTAINER, so the
    # container has to be named -- exactly as `import_bundle` does it
    # for the importer.
    os.environ["GUSTALE_PG_CONTAINER"] = CONTAINER

    from bundle_db import Connection  # noqa: E402

    conn = Connection(DB)
    with conn:
        conn.execute("DROP TABLE IF EXISTS zz_depth_tx_probe")
        conn.execute("CREATE TABLE zz_depth_tx_probe (id int)")
        conn.execute("INSERT INTO zz_depth_tx_probe (id) VALUES (1)")
    conn2 = Connection(DB)
    with conn2:
        gone = conn2.query(
            "SELECT count(*) AS n FROM information_schema.tables "
            "WHERE table_name = 'zz_depth_tx_probe'"
        )
        check("an uncommitted write does not survive the session",
              gone[0]["n"] == 0, str(gone))
        conn2.execute("DROP TABLE IF EXISTS zz_depth_tx_probe")

    conn3 = Connection(DB)
    with conn3:
        conn3.execute("CREATE TABLE zz_depth_tx_probe (id int)")
        conn3.execute("INSERT INTO zz_depth_tx_probe (id) VALUES (1)")
        conn3.commit()
    conn4 = Connection(DB)
    with conn4:
        there = conn4.query(
            "SELECT count(*) AS n FROM information_schema.tables "
            "WHERE table_name = 'zz_depth_tx_probe'"
        )
        check("a committed write does survive the session",
              there[0]["n"] == 1, str(there))

    # The probe table is dropped in its OWN COMMITTED transaction.
    #
    # The DROP cannot live inside the `with` block above: that block
    # rolls back unless `commit()` was called, so a DROP there would
    # be rolled back with everything else and the table would SURVIVE.
    #
    # And a surviving probe table breaks the NEXT run of this suite:
    # the first check here asks whether an uncommitted table is visible
    # to a second session, and it would see the table the PREVIOUS run
    # committed -- so the suite passed once and failed on every run
    # after it. The proof was measuring the previous run's leftovers.
    #
    # The table is the suite's own scratch object, named `zz_` so it
    # cannot collide with a real one.
    cleanup = Connection(DB)
    with cleanup:
        cleanup.execute("DROP TABLE IF EXISTS zz_depth_tx_probe")
        cleanup.commit()

    print()
    print("--- proof 9: a claim that COPIES a published page is refused")

    # The sameness check finds pages that follow ONE TEMPLATE. It
    # cannot see a claim that copies ONE page's text: the copied
    # sentence's frame is identical to that page's own frame, but that
    # frame lives on exactly ONE dish and the frame threshold is
    # THREE. So the copy passes the sameness check.
    #
    # The duplication check is the importer's own, and it catches that.
    #
    # The catalogue here has ONE page, and the claim copies its text
    # word for word.

    copied_intro = (
        "A bowl of broth, rice noodles and a scatter of herbs, assembled "
        "at the counter and eaten at once with the spoon."
    )
    write_catalogue([
        ("published-other-dish", "Another Dish", copied_intro),
    ])
    os.environ["GUSTALE_SAMENESS_CATALOGUE"] = CATALOGUE

    copied = swapped.replace(
        "    label: The first attested moment",
        f'    label: "{copied_intro}"',
    )
    path_copy = write_bundle(copied, "depth-copied")
    bind(bundle_sha(path_copy), {
        "dish_journey_beats": (0, 0, 0),
        "dish_journey_movements": (0, 0, 0),
        "sources": (0, 0, 0),
    })

    before = depth_counts()
    fp_before = fingerprint()
    proc = import_bundle(path_copy, "--apply")
    out = proc.stdout + proc.stderr
    check("the copied claim is refused", proc.returncode != 0, out[-500:])
    check("the refusal names the duplication",
          "copies the text" in out, out[-800:])
    check("the refusal names the published page",
          "published-other-dish" in out, out[-800:])
    check("nothing was written", depth_counts() == before,
          f"before={before} after={depth_counts()}")
    check("the fingerprint is unchanged", fingerprint() == fp_before)

    # And the claim's OWN dish page is not a collision: restating the
    # dish's own page is a no-op the keyed diff already handles.
    write_catalogue([
        (SCRATCH_SLUG, "The Scratch Dish", copied_intro),
    ])
    own = swapped.replace(
        "    label: The first attested moment",
        f'    label: "{copied_intro}"',
    )
    path_own = write_bundle(own, "depth-own-page")
    # The beats are already there from the earlier proofs, and this
    # bundle changes one beat's label -- so the apply is ONE update.
    bind(bundle_sha(path_own), {
        "dish_journey_beats": (0, 0, 1),
        "dish_journey_movements": (0, 0, 0),
        "sources": (0, 0, 0),
    })
    before = depth_counts()
    proc = import_bundle(path_own, "--apply")
    out = proc.stdout + proc.stderr
    check("the dish's own page is not a collision", proc.returncode == 0,
          out[-800:])
    check("the own-page apply wrote the beats",
          depth_counts()["beats"] == 2, str(depth_counts()))

    print()
    print("--- proof 10: the \"unset\" marker goes when the bundle supplies the source")

    # A dish may carry a row in `dish_dimension_unset`: "no value
    # recorded and no source yet". The database refuses to hold both
    # that row and a value for the same dimension, so a bundle that
    # supplies the value must clear the marker first -- in the SAME
    # transaction. 379 published dishes carry such a marker, so this
    # is the normal case.
    #
    # A marker for a dimension the bundle says NOTHING about stays:
    # "we know nothing about this dish's technique" is still true.

    # The values go FIRST: the "unset" trigger refuses to record a
    # dimension as unset while a value row still exists for it, and it
    # refuses LOUDLY only for the value side -- on the unset side it
    # returns NULL, which cancels the insert SILENTLY. So a marker
    # that never landed looks exactly like a marker that was cleared.
    psql(
        f"""
        DELETE FROM public.dish_dimension_unset WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_dish_ingredient_categories WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_ingredients WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_lineages WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_journey_beats WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_journey_movements WHERE dish_id = '{SCRATCH_ID}';
        """,
        DB,
    )
    psql(
        f"""
        INSERT INTO public.dish_dimension_unset (dish_id, dimension, reason, note)
        VALUES ('{SCRATCH_ID}', 'ingredient_category', 'no_evidence',
                'No value recorded and no source yet.'),
               ('{SCRATCH_ID}', 'tradition', 'no_evidence',
                'No value recorded and no source yet.');
        """,
        DB,
    )

    def markers() -> str:
        return psql(
            f"""
            SELECT dimension FROM public.dish_dimension_unset
            WHERE dish_id = '{SCRATCH_ID}' ORDER BY dimension;
            """,
            DB,
        )

    check("both markers actually landed",
          markers().split() == ["ingredient_category", "tradition"], repr(markers()))
    # The bundle carries ingredient categories, so that marker must go.
    # The `tradition` marker must stay: the bundle says nothing about
    # traditions.
    # The depth rows from the earlier proofs go, so this proof's apply
    # is the FIRST write of these rows -- and the marker is still in
    # the way when it happens.
    psql(
        f"""
        DELETE FROM public.gus_bundles_applied WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.edit_history WHERE target_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_journey_movements WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_journey_beats WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_dish_ingredient_categories WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_ingredients WHERE dish_id = '{SCRATCH_ID}';
        DELETE FROM public.dish_lineages WHERE dish_id = '{SCRATCH_ID}';
        """,
        DB,
    )
    # The bundle that carries ingredient categories is proof 1's
    # bundle -- `path`. `bind()` REPLACES the declaration file, and
    # proof 9 rebound it for its own bundle, so this proof binds
    # again before it applies.
    # A bundle of its own, so its sha is its own and its binding can
    # be written fresh. The content is proof 1's bundle, rewritten to
    # a new file: the point of the proof is the unset marker, not the
    # bundle.
    own10 = write_bundle(full, "depth-unset")
    bind(bundle_sha(own10), {
        "dish_lineages": (1, 0, 0),
        "dish_ingredients": (1, 0, 0),
        "dish_dish_ingredient_categories": (1, 0, 0),
        "dish_journey_beats": (2, 0, 0),
        "dish_journey_movements": (1, 0, 0),
        "sources": (2, 0, 0),
    })
    proc = import_bundle(own10, "--apply")
    out = proc.stdout + proc.stderr
    check("the apply succeeds past the unset marker",
          proc.returncode == 0, out[-800:])

    markers = markers()

    check("the marker for the dimension the bundle fills is gone",
          "ingredient_category" not in markers, str(markers))
    check("the marker for the dimension the bundle does not fill stays",
          "tradition" in markers, str(markers))

    print()
    print("--- proof 11: the CLOSED vocabularies are refused at PARSE time")

    # `dish_culture_items.kind` and `dish_venues.role` have CHECK
    # constraints, so a value outside the list is refused by the WRITE
    # -- after the bundle parsed, the plan was built and the diff was
    # printed. That is a bad way to learn a bundle is wrong, so the
    # parser refuses it here, where the message can name the field and
    # list the values that would have worked.

    before = depth_counts()
    fp_before = fingerprint()

    cases = (
        ("a culture item's kind", """
culture_items:
  - key: ci-01
    kind: record
    label: A record of the dish's first appearance.
    source: s01-source
    locator: the paragraph about the first stall
""", "'record'"),
        ("a venue's role", """
venues:
  - key: v-01
    name: Marine Parade Laksa
    place_label: Marine Parade, Singapore
    role: hawker stall where laksa was sold
    source: s01-source
    locator: the paragraph about the 1963 stall
""", "hawker stall"),
    )
    for label, body, needle in cases:
        bad_vocab = write_bundle(bundle_text(body), "depth-bad-vocab")
        proc = import_bundle(bad_vocab, "--apply")
        out = proc.stdout + proc.stderr
        check(label + " outside the vocabulary is refused",
              proc.returncode != 0, out[-500:])
        check("the refusal names the offending value", needle in out, out[-800:])
        check("the refusal names the field",
              "'kind'" in out or "'role'" in out, out[-800:])

    check("nothing was written", depth_counts() == before,
          "before=" + str(before) + " after=" + str(depth_counts()))
    check("the fingerprint is unchanged", fingerprint() == fp_before)

    print()
    print("=== cleanup: the scratch dish goes away")
    drop_scratch_dish()
    check("the scratch dish is gone",
          psql(f"SELECT count(*) FROM public.dishes WHERE id = '{SCRATCH_ID}'") == "0")

    print()
    if _failures:
        print(f"ALL PASS is FALSE: {len(_failures)} of {_checks} check(s) failed:")
        for f in _failures:
            print(f"  - {f}")
        return 1
    print(f"ALL PASS ({_checks} checks)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
