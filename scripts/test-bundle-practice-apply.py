#!/usr/bin/env python3
"""
PHASE D -- THE PRACTICE NOTES IN THE IMPORTER.

The bundle's `practice_notes` section has to survive the whole importer
path, and the importer has to stay IDEMPOTENT for it.

THESE PROOFS, against the test Postgres. Never against live.

  1. A bundle with practice notes applies: the rows land, with their
     kinds, dimensions, sequences and evidence.
  2. The SECOND apply produces ZERO deltas. The ids are DERIVED, so a
     second apply is a no-op rather than a duplicate.
  3. A bundle with NO practice notes produces ZERO deltas for the
     practice-notes table -- even when the table already holds rows
     from a previous bundle. The bundle is not allowed to delete a
     claim it does not make.
  4. CHANGING a note's TEXT is an update, not a new row.
  5. RE-ORDERING the notes within a kind is an update of `sequence`, not
     a rewrite of the rows' identity. The unique constraint on
     (dish_id, kind, sequence) must not bite.

The dish is seeded by the test itself, on a scratch database. The
database name comes from GUSTALE_IMPORT_TEST_DB and is refused if it is
the live name -- the guard in scripts/lib/db_guard.py is not optional.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(REPO, "scripts", "lib"))

CONTAINER = "gustale-test-postgres"
DB = os.environ.get("GUSTALE_IMPORT_TEST_DB", "gustale_cichain_test")
PORT = "5434"

# THE TEST'S OWN DECLARATION FILE.
#
# The importer refuses a bundle whose bytes are not bound by a
# declaration. The checked-in `scripts/live-declared-changes.txt` binds
# the REVIEWED bundles -- and a test's bundle is not one of them. So
# the test writes its own file and points the importer at it. The
# override is refused on the live database, and this test never goes
# near live.
DECLARATIONS = "/tmp/practice-declarations.txt"

_failures: list[str] = []
_checks = 0


def check(ok: bool, label: str, detail: str = "") -> None:
    global _checks
    _checks += 1
    if ok:
        print(f"  ok   {label}")
    else:
        print(f"  FAIL {label}")
        if detail:
            for line in detail.splitlines():
                print(f"       {line}")
        _failures.append(label)


def psql(sql: str, db: str = DB) -> str:
    proc = subprocess.run(
        [
            "docker", "exec", "-u", "postgres", "-i", CONTAINER,
            "psql", "-U", "postgres", "-d", db, "-v", "ON_ERROR_STOP=1",
            "-t", "-A", "-c", sql,
        ],
        capture_output=True, text=True, timeout=180,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"psql failed: {proc.stderr.strip()[:400]}")
    return proc.stdout.strip()


def import_bundle(path: str, *args: str) -> subprocess.CompletedProcess:
    """Run the importer against the test database."""
    env = dict(os.environ)
    env["PGHOST"] = "127.0.0.1"
    env["PGPORT"] = PORT
    env["PGUSER"] = "postgres"
    env["PGPASSWORD"] = os.environ.get("PGPASSWORD", "postgres")
    env["GUSTALE_SAMENESS_CATALOGUE"] = os.environ.get(
        "GUSTALE_SAMENESS_CATALOGUE",
        "/home/alex/projects/gustale.com/.work/catalogue/catalogue.jsonl",
    )
    # The declaration file is the gate that binds a bundle's sha256 to
    # the review that allowed it. A TEST needs to bind its own bundle,
    # and the checked-in file is not the test's to write -- which is
    # exactly why `GUSTALE_DECLARATION_FILE` exists, and why the
    # importer REFUSES the override on the live database.
    #
    # The test WRITES its own declaration file (see `bind_bundle`), so
    # the importer must be pointed at THAT file. Previously the test
    # only passed the override through if the ambient environment
    # already had it -- which meant the test passed on a machine whose
    # shell happened to export it, and failed on one that did not. The
    # test's own file is always the right one, so it is always used.
    env["GUSTALE_DECLARATION_FILE"] = DECLARATIONS
    return subprocess.run(
        [sys.executable, os.path.join(REPO, "scripts", "gustale-import"), path, *args],
        capture_output=True, text=True, env=env, timeout=300,
    )


def diff_of(path: str) -> dict:
    proc = import_bundle(path, "--db", DB, "--json")
    if proc.returncode != 0:
        raise RuntimeError(
            f"the importer refused {os.path.basename(path)}:\n"
            f"{proc.stdout[-1200:]}\n{proc.stderr[-600:]}"
        )
    # The importer prints human lines first, then the JSON, then more
    # human lines. `raw_decode` reads the JSON object and stops at its
    # end, so the trailing text is not part of it.
    text = proc.stdout
    start = text.find("{")
    if start < 0:
        raise RuntimeError(f"the importer printed no JSON:\n{text[-1200:]}")
    try:
        value, _end = json.JSONDecoder().raw_decode(text[start:])
    except json.JSONDecodeError as exc:
        raise RuntimeError(
            f"the importer's JSON could not be read: {exc}\n{text[-1200:]}"
        ) from exc
    return value


def source_id_for(key: str) -> str:
    """The DERIVED id of a source key -- the same one the reader wants."""
    from lib import bundle as _bundle

    return _bundle.uuid5(_bundle.SOURCE_UUID_NAMESPACE, key)


def write_bundle(path: str, notes_yaml: str, slug: str = "practice-test") -> str:
    """Write a bundle whose only content is the practice notes."""
    # The bundle reader DERIVES the source's id from its key, so a
    # hand-edited id would point one source at another source's row.
    src_id = source_id_for("s01")
    body = f"""format_version: 1
bundle_key: dish.{slug}
dish:
  slug: {slug}
  name: Practice test
sources:
  - key: s01
    id: {src_id}
    source_type: web
    title: A source
culture_items:
  - key: ci-01
    kind: serving
    label: A culture item that exists so the bundle declares something.
    source: s01
    locator: a locator
practice_notes:
{notes_yaml}"""
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(body)
    return path


def reset_database() -> None:
    """Seed the dish the bundle deepens, on the chain database.

    The chain database is the one with the FULL schema -- the importer
    refuses to guess a schema, and the real schema is the only one
    worth testing against.

    Only the dish is touched. The rest of the database is left exactly
    as the migration chain built it.
    """
    # The real `dishes` shape: a canonical name, a slug, a status, a
    # content type and the counters. A bundle deepens a dish; it does
    # not create one, so the dish has to be here.
    psql(
        "INSERT INTO public.dishes "
        "(canonical_name, slug, status, content_type, view_count, edit_count, "
        " contributor_count, sentence_managed) VALUES "
        "('Practice test', 'practice-test', 'published', 'dish', 0, 0, 0, true), "
        "('Practice empty', 'practice-empty', 'published', 'dish', 0, 0, 0, true) "
        "ON CONFLICT (slug) DO NOTHING;"
    )
    # The source the bundle cites. The bundle reader DERIVES the id
    # from the key, so the row must carry the derived id.
    #
    # The row's MANAGED columns must match what the bundle declares
    # EXACTLY, or the diff sees an UPDATE -- and a bundle may only
    # change the tables its binding declares. The published bundles
    # satisfy this because their sources already exist with this
    # content; the test does the same by seeding the row identically.
    psql(
        "INSERT INTO public.sources (id, source_type, title, language) VALUES "
        f"('{source_id_for("s01")}', 'web', 'A source', 'zh') "
        "ON CONFLICT (id) DO UPDATE SET source_type = EXCLUDED.source_type, "
        "title = EXCLUDED.title, language = EXCLUDED.language;"
    )
    # A clean slate for the notes this dish owns, so the counts below
    # are about THIS test and not about an earlier run.
    psql("DELETE FROM public.dish_practice_notes WHERE dish_id IN "
         "(SELECT id FROM public.dishes WHERE slug IN ('practice-test','practice-empty'));")


def bind_bundle(path: str, declarations: str, deltas: dict[str, str]) -> str:
    """Bind a bundle's sha256 to the tables it is allowed to change.

    The binding is `bundle:<sha256> <table> <delta>` -- the `bundle:`
    prefix is what keeps a bundle's digest from being mistaken for a
    SQL migration's.
    """
    import hashlib

    with open(path, "rb") as fh:
        digest = hashlib.sha256(fh.read()).hexdigest()
    lines = [f"bundle:{digest} {table} {delta}" for table, delta in deltas.items()]
    with open(declarations, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    return digest


def main() -> int:
    print("PHASE D -- the practice notes in the importer")
    print("")

    if DB == "gustale":
        print("  FAIL this test must not run against the live database")
        return 1

    reset_database()

    notes_v1 = """  - key: p-dolsot
    kind: preparation
    dimension: vessel
    sequence: 1
    label: Dolsot bibimbap
    label_local: 돌솥비빔밥
    what_changes: The rice is served in a heated stone bowl.
    how_achieved: The bowl is heated over a flame.
    what_is_perceived: The rice crusts at the bottom.
    source: s01
    locator: the paragraph on the dolsot
  - key: p-jeonju
    kind: preparation
    dimension: regional_style
    sequence: 2
    label: Jeonju bibimbap
    what_changes: The seasoning is gochujang and the beef is rare.
    source: s01
    locator: the paragraph on Jeonju
  - key: s-portrait
    kind: sensory
    sequence: 1
    label: The sensory portrait
    sensory_text: Hot, sweet, savoury and smoky at once.
  - key: q-oil
    kind: question
    sequence: 1
    label: Is the oil sesame?
    question_text: Is the oil sesame or perilla?
    answer_text: Sesame, in the Jeonju style.
  - key: t-eat
    kind: at_the_table
    sequence: 1
    label: At the table
    instruction_text: Mix everything thoroughly before the first spoonful.
  - key: c-us
    kind: present_day
    context_kind: adoption
    country: United States
    sequence: 1
    label: In the United States
    difference: The sesame oil is often replaced with a neutral oil.
"""

    path = write_bundle("/tmp/practice-test.depth.yaml", notes_v1)
    # The bundle must be BOUND before it may be applied: the binding
    # is what keeps a reviewed bundle honest. The test binds its own
    # bundle, in its own declaration file.
    bind_bundle(path, DECLARATIONS,
                {"dish_culture_items": "+1", "dish_practice_notes": "+6"})

    # ── PROOF 1: the first apply LANDS the rows ──────────────────────────
    print("  -- the first apply")
    try:
        d = diff_of(path)
    except RuntimeError as exc:
        check(False, "the importer accepts a bundle with practice notes", str(exc))
        print("")
        print("THE PRACTICE NOTES DID NOT APPLY")
        return 1
    check(True, "the importer accepts a bundle with practice notes")

    proc = import_bundle(path, "--db", DB, "--apply")
    check(
        proc.returncode == 0,
        "the apply succeeds",
        f"rc={proc.returncode}\n{proc.stdout[-800:]}\n{proc.stderr[-400:]}",
    )

    rows = psql(
        "SELECT kind || '|' || coalesce(dimension,'') || '|' || sequence || '|' || label "
        "FROM public.dish_practice_notes ORDER BY kind, sequence;"
    )
    landed = [line for line in rows.split("\n") if line.strip()]
    check(
        len(landed) == 6,
        "SIX notes land in the table",
        f"got {len(landed)}: {rows!r}",
    )
    check(
        "preparation|vessel|1|Dolsot bibimbap" in rows,
        "the preparation note lands with its dimension and sequence",
        rows,
    )
    check(
        "sensory||1|The sensory portrait" in rows,
        "the sensory note lands",
        rows,
    )
    check(
        "present_day||1|In the United States" in rows,
        "the present-day context lands",
        rows,
    )

    label_local = psql(
        "SELECT label_local FROM public.dish_practice_notes "
        "WHERE label = 'Dolsot bibimbap';"
    )
    check(
        label_local == "돌솥비빔밥",
        "the LOCAL NAME survives the round trip",
        f"got {label_local!r}",
    )

    locator = psql(
        "SELECT coalesce(locator,'') FROM public.dish_practice_notes "
        "WHERE label = 'Dolsot bibimbap';"
    )
    check(
        locator == "the paragraph on the dolsot",
        "the EVIDENCE survives the round trip",
        f"got {locator!r}",
    )

    # ── PROOF 2: the SECOND apply is a no-op ─────────────────────────────
    print("")
    print("  -- the second apply")
    d2 = diff_of(path)
    text2 = json.dumps(d2)
    check(
        "dish_practice_notes" not in text2,
        "the second apply produces NO practice-note delta",
        text2[:800],
    )

    # ── PROOF 3: a bundle with NO practice notes deletes NOTHING ────────
    print("")
    print("  -- a bundle with no practice notes")
    # An empty section, written as a YAML list under the key -- a bare
    # `[]` on its own line is not valid there.
    empty = write_bundle("/tmp/practice-empty.depth.yaml", "  []\n", slug="practice-empty")
    bind_bundle(empty, DECLARATIONS,
                {"dish_culture_items": "+1", "dish_practice_notes": "+0"})
    # The empty bundle names a dish that exists too.
    try:
        d3 = diff_of(empty)
        text3 = json.dumps(d3)
        check(
            "dish_practice_notes" not in text3,
            "a bundle with no practice notes produces NO practice-note delta",
            text3[:800],
        )
    except RuntimeError as exc:
        check(False, "the importer accepts a bundle with no practice notes", str(exc))

    after = psql("SELECT count(*) FROM public.dish_practice_notes;")
    check(
        after == "6",
        "the SIX notes are still there -- the empty bundle deleted nothing",
        f"got {after!r}",
    )

    # ── PROOF 4: CHANGING the text is an UPDATE ──────────────────────────
    print("")
    print("  -- changing a note's text")
    notes_v2 = notes_v1.replace(
        "The rice is served in a heated stone bowl.",
        "The rice is served in a heated stone bowl, and it crusts.",
    )
    path2 = write_bundle("/tmp/practice-test-2.depth.yaml", notes_v2)
    # The EXPLICIT form, because this bundle UPDATES a row. The legacy
    # form is a net row-count delta, which cannot express an update --
    # so a binding that approves a rewrite has to say so.
    bind_bundle(path2, DECLARATIONS,
                {"dish_culture_items": "+1", "dish_practice_notes": "+0 +0 +1"})
    d4 = diff_of(path2)
    text4 = json.dumps(d4)
    check(
        "dish_practice_notes" in text4,
        "the change IS a practice-note delta",
        text4[:600],
    )
    # The change is an UPDATE, not an INSERT. The counts are read from
    # the JSON's own `counts` block, not by searching the text -- the
    # word "insert" also appears inside "inserts".
    counts4 = d4.get("counts", {}).get("dish_practice_notes", {})
    check(
        counts4.get("insert", 0) == 0,
        "the change is an UPDATE, not an INSERT -- the id is derived",
        f"counts: {counts4}",
    )
    check(
        counts4.get("update", 0) >= 1,
        "the change is reported as an UPDATE",
        f"counts: {counts4}",
    )
    import_bundle(path2, "--db", DB, "--apply")
    after4 = psql("SELECT count(*) FROM public.dish_practice_notes;")
    check(
        after4 == "6",
        "STILL six notes -- the change did not create a row",
        f"got {after4!r}",
    )
    changed = psql(
        "SELECT what_changes FROM public.dish_practice_notes "
        "WHERE label = 'Dolsot bibimbap';"
    )
    check(
        "crusts" in changed,
        "the changed text landed",
        f"got {changed!r}",
    )

    # ── PROOF 5: RE-ORDERING within a kind is an update of `sequence` ────
    print("")
    print("  -- re-ordering the notes within a kind")
    notes_v3 = notes_v1.replace(
        "    dimension: vessel\n    sequence: 1\n    label: Dolsot bibimbap",
        "    dimension: vessel\n    sequence: 2\n    label: Dolsot bibimbap",
    ).replace(
        "    dimension: regional_style\n    sequence: 2\n    label: Jeonju bibimbap",
        "    dimension: regional_style\n    sequence: 1\n    label: Jeonju bibimbap",
    )
    path3 = write_bundle("/tmp/practice-test-3.depth.yaml", notes_v3)
    bind_bundle(path3, DECLARATIONS,
                {"dish_culture_items": "+1", "dish_practice_notes": "+0 +0 +2"})
    d5 = diff_of(path3)
    check(
        "dish_practice_notes" in json.dumps(d5),
        "the re-order IS a delta",
        json.dumps(d5)[:600],
    )
    proc5 = import_bundle(path3, "--db", DB, "--apply")
    check(
        proc5.returncode == 0,
        "the re-order APPLIES -- the unique constraint did not bite",
        f"rc={proc5.returncode}\n{proc5.stdout[-800:]}\n{proc5.stderr[-400:]}",
    )
    after5 = psql("SELECT count(*) FROM public.dish_practice_notes;")
    check(
        after5 == "6",
        "STILL six notes after the re-order",
        f"got {after5!r}",
    )
    order = psql(
        "SELECT label FROM public.dish_practice_notes WHERE kind='preparation' "
        "ORDER BY sequence;"
    )
    check(
        order.split("\n")[0] == "Jeonju bibimbap",
        "the order is the NEW one",
        f"got {order!r}",
    )

    print("")
    if _failures:
        print(f"THE PRACTICE NOTES DID NOT APPLY -- {len(_failures)} failure(s)")
        for f in _failures:
            print(f"  - {f}")
        return 1

    print(f"THE PRACTICE NOTES APPLY ({_checks} checks passed)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
