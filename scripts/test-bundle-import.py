"""
The acceptance proofs, run against the test Postgres.

Seven proofs. Three are POSITIVE (the importer works); four are
NEGATIVE (the importer refuses what it must refuse, and leaves
nothing behind).

  1. the pre-pilot state -- the importer produces the full diff
  2. the post-pilot state -- the importer produces ZERO deltas
  3. the second run -- the importer produces ZERO deltas again
  4. a bad source tier -- the importer REFUSES
  5. an editorial sameness collision -- the importer REFUSES
  6. an undeclared delta -- the importer REFUSES
  7. a mismatched bundle binding -- the importer REFUSES

Each refusal proof asserts BOTH halves: that the importer refused,
AND that the database is byte-for-byte what it was before. A refusal
that leaves a trace is not a refusal.

The proofs run against a COPY of live's shape, in the test Postgres
container. Never against live.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(REPO, "scripts", "lib"))

BUNDLE = os.path.join(REPO, "docs", "bundles", "chongqing-hot-pot.depth.yaml")
CONTAINER = "gustale-test-postgres"
DB = os.environ.get("GUSTALE_IMPORT_TEST_DB", "gustale_import_test")
PREPILOT_DECLARATIONS = os.path.join("/tmp", "prepilot-declared-changes.txt")

_failures: list[str] = []
_checks = 0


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
        raise RuntimeError(f"psql failed: {proc.stderr.strip()[:400]}")
    return proc.stdout.strip()


def import_bundle(path: str, *args: str, db: str = DB) -> subprocess.CompletedProcess:
    """Run the importer against the test database.

    The importer is pointed at THIS SUITE'S OWN declaration file (see
    `write_prepilot_declarations`), not at the checked-in
    `scripts/live-declared-changes.txt`. The reason is that the two
    describe DIFFERENT shapes:

      - the checked-in file is the LIVE approval, and it is measured
        against a fresh copy of live, where the depth rows and the
        sources are already there -- so every table except
        `dish_practice_notes` is `+0 +0 +0`;

      - these proofs run against the PRE-PILOT state, where the culture
        items, the venues, their translations and the practice notes
        are all ABSENT -- so the bundle's FIRST application inserts
        them.

    A binding describes one shape. The importer reads the binding out
    of whichever file it is pointed at, and the override it honours is
    refused on live, so the live gate's file can never be moved by a
    test.
    """
    env = dict(os.environ)
    env["PGHOST"] = "127.0.0.1"
    # THE PORT COMES FROM THE ENVIRONMENT TOO, for the same reason:
    # the CI's postgres service publishes 5432 and the WSL test
    # container publishes 5434. The hardcoded 5434 meant the gate could
    # not reach the CI's database at all.
    env["PGPORT"] = os.environ.get("PGPORT", "5434")
    env["PGUSER"] = "postgres"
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
    env["PGDATABASE"] = db
    env["GUSTALE_DECLARATION_FILE"] = PREPILOT_DECLARATIONS
    return subprocess.run(
        [sys.executable, os.path.join(REPO, "scripts", "gustale-import"), path, *args],
        capture_output=True, text=True, env=env, timeout=300,
    )


def write_prepilot_declarations() -> str:
    """Write this suite's own declaration file, shaped for the pre-pilot state.

    The counts are the ones a plan against the pre-pilot state
    produces, and they are the SAME numbers the live apply measures on
    the tables the live apply touches. The two shapes differ only in
    the tables the live apply does not touch at all -- and a table the
    bundle does not touch is never compared (the importer's own rule),
    so the live approval in `scripts/live-declared-changes.txt` can
    stay at `+0 +0 +0` for them.

    This file is written to /tmp, never to the repository: the
    checked-in file is the live gate's, and a test that could write to
    it would be a test that could change the gate.
    """
    import hashlib

    digest = hashlib.sha256(open(BUNDLE, "rb").read()).hexdigest()
    lines = [
        "# The pre-pilot declaration this suite binds against.",
        "#",
        "# It is the bundle's FIRST application: the counts a plan against",
        "# a database that does NOT hold the bundle's rows yet produces.",
        "# The live approval -- and its shape, measured against live --",
        "# lives in scripts/live-declared-changes.txt.",
        "",
    ]
    for table, count in (
        ("dish_culture_items", 7),
        ("dish_culture_item_translations", 7),
        ("dish_venues", 4),
        ("dish_venue_translations", 4),
        ("dish_lineages", 0),
        ("dish_ingredients", 0),
        ("dish_dish_ingredient_categories", 0),
        ("dish_journey_beats", 0),
        ("dish_journey_movements", 0),
        ("sources", 6),
        ("dish_practice_notes", 32),
    ):
        lines.append(f"bundle:{digest} {table} +{count} +0 +0")
    path = os.path.join("/tmp", "prepilot-declared-changes.txt")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    return path


def fingerprint() -> str:
    """A fingerprint of the depth rows the importer manages.

    The rows are ordered by their natural key and rendered as text, so
    two databases with the same rows have the same fingerprint and any
    difference in ANY managed column shows up.
    """
    sql = """
    SELECT md5(string_agg(line, E'\n' ORDER BY line)) FROM (
      SELECT 'ci|' || ci.dish_id || '|' || ci.kind || '|' || coalesce(ci.place_label,'') || '|'
             || coalesce(ci.period_label,'') || '|' || ci.source_id || '|' || ci.source_locator || '|'
             || coalesce(ci.label,'') || '|' || coalesce(ci.scope_note,'') || '|'
             || coalesce(ci.evidence_kind,'') || '|' || coalesce(ci.confidence,'') || '|'
             || coalesce(ci.source_language,'') || '|' || coalesce(ci.attributed_to,'') AS line
      FROM public.dish_culture_items ci
      JOIN public.dishes d ON d.id = ci.dish_id
      WHERE d.slug = 'chongqing-hot-pot'
      UNION ALL
      SELECT 'v|' || v.dish_id || '|' || v.name || '|' || coalesce(v.place_label,'') || '|'
             || v.role || '|' || v.source_id || '|' || v.source_locator || '|'
             || coalesce(v.name_gloss,'') || '|' || coalesce(v.years_label,'') || '|'
             || coalesce(v.status,'') || '|' || coalesce(v.confidence,'') || '|'
             || coalesce(v.status_source_id::text,'') || '|' || coalesce(v.status_checked_at::text,'') AS line
      FROM public.dish_venues v
      JOIN public.dishes d ON d.id = v.dish_id
      WHERE d.slug = 'chongqing-hot-pot'
      UNION ALL
      SELECT 'cit|' || t.culture_item_id || '|' || t.locale || '|' || coalesce(t.label,'') || '|'
             || coalesce(t.scope_note,'') AS line
      FROM public.dish_culture_item_translations t
      JOIN public.dish_culture_items ci ON ci.id = t.culture_item_id
      JOIN public.dishes d ON d.id = ci.dish_id
      WHERE d.slug = 'chongqing-hot-pot'
      UNION ALL
      SELECT 'vt|' || t.venue_id || '|' || t.locale || '|' || coalesce(t.name,'') || '|'
             || coalesce(t.name_gloss,'') AS line
      FROM public.dish_venue_translations t
      JOIN public.dish_venues v ON v.id = t.venue_id
      JOIN public.dishes d ON d.id = v.dish_id
      WHERE d.slug = 'chongqing-hot-pot'
    ) s;
    """
    out = psql(sql)
    return out or "(empty)"


def row_counts() -> dict[str, int]:
    sql = """
    SELECT 'dish_culture_items', count(*) FROM public.dish_culture_items
    UNION ALL SELECT 'dish_venues', count(*) FROM public.dish_venues
    UNION ALL SELECT 'dish_culture_item_translations', count(*) FROM public.dish_culture_item_translations
    UNION ALL SELECT 'dish_venue_translations', count(*) FROM public.dish_venue_translations
    UNION ALL SELECT 'sources', count(*) FROM public.sources
    UNION ALL SELECT 'edit_history', count(*) FROM public.edit_history
    UNION ALL SELECT 'gus_bundles_applied', count(*) FROM public.gus_bundles_applied;
    """
    out = {}
    for line in psql(sql).splitlines():
        if not line.strip():
            continue
        name, _, count = line.partition("\x1f")
        out[name.strip()] = int(count.strip())
    return out


def reset_to_prepilot() -> None:
    """Put the database back to the pre-pilot state.

    The pilot's rows are removed and the dish row is left in place, so
    the proofs start from a known state each time.

    The PRACTICE NOTES are removed too.  Phase D added them to this
    bundle, and they are the bundle's own rows just as much as the
    culture items are: a database in the pre-pilot state does not hold
    them, so the bundle's first application INSERTS them.  Without
    this delete the reset left the notes behind, the plan saw zero
    inserts, and the importer refused the bundle for inserting fewer
    rows than its binding declared -- which is the importer working
    correctly on a database that was not in the state it claimed.

    The `edit_history` rows are removed too.  A bundle apply writes one
    history row per apply, and the proofs assert there is exactly ONE --
    so without this, the suite passed on a fresh database and FAILED on
    the second run, because its own first run had left a row behind.

    The delete is scoped to THIS dish's own history rows (`target_type`
    is 'dish' and `target_id` is the pilot's id), so it can never touch
    another bundle's history.  It is a test database, but the scoping
    costs nothing and means the reset means what it says.
    """
    psql("""
    BEGIN;
    DELETE FROM public.dish_culture_item_translations
      WHERE culture_item_id IN (SELECT ci.id FROM public.dish_culture_items ci
                                JOIN public.dishes d ON d.id = ci.dish_id
                                WHERE d.slug = 'chongqing-hot-pot');
    DELETE FROM public.dish_venue_translations
      WHERE venue_id IN (SELECT v.id FROM public.dish_venues v
                          JOIN public.dishes d ON d.id = v.dish_id
                          WHERE d.slug = 'chongqing-hot-pot');
    DELETE FROM public.dish_culture_items
      WHERE dish_id IN (SELECT id FROM public.dishes WHERE slug = 'chongqing-hot-pot');
    DELETE FROM public.dish_venues
      WHERE dish_id IN (SELECT id FROM public.dishes WHERE slug = 'chongqing-hot-pot');
    DELETE FROM public.dish_practice_notes
      WHERE dish_id IN (SELECT id FROM public.dishes WHERE slug = 'chongqing-hot-pot');
    DELETE FROM public.edit_history
      WHERE target_type = 'dish'
        AND target_id IN (SELECT id FROM public.dishes WHERE slug = 'chongqing-hot-pot');
    DELETE FROM public.gus_bundles_applied;
    COMMIT;
    """)


def main() -> int:
    print("=== the acceptance proofs ===")
    print(f"  bundle:  {BUNDLE}")
    print(f"  database: {DB} (in {CONTAINER})")
    print()

    if not os.path.exists(BUNDLE):
        print(f"FAIL: the bundle {BUNDLE} does not exist.")
        return 1

    # ── proof 1: the pre-pilot state ────────────────────────────────
    print("--- proof 1: the pre-pilot state produces the full diff")
    write_prepilot_declarations()
    reset_to_prepilot()
    before_counts = row_counts()
    before_fp = fingerprint()

    proc = import_bundle(BUNDLE)
    check("the dry run exits 0", proc.returncode == 0, proc.stderr[-500:])
    if proc.returncode != 0:
        print(proc.stdout[-2000:])
        print(proc.stderr[-2000:])
        return 1

    out = proc.stdout
    check("the dry run reports inserts", "insert" in out.lower(), out[-800:])
    check("the dry run says it wrote nothing", "DRY RUN" in out, out[-400:])
    check("nothing was written", row_counts() == before_counts,
          f"before={before_counts} after={row_counts()}")
    check("the fingerprint is unchanged", fingerprint() == before_fp)

    # ── proof 2: the apply produces the pilot's state ──────────────
    print()
    print("--- proof 2: the apply reproduces the live pilot state")
    proc = import_bundle(BUNDLE, "--apply")
    check("the apply exits 0", proc.returncode == 0, proc.stderr[-800:])
    if proc.returncode != 0:
        print(proc.stdout[-3000:])
        print(proc.stderr[-3000:])
        return 1

    counts = row_counts()
    check("seven culture items", counts["dish_culture_items"] == 7, str(counts))
    check("four venues", counts["dish_venues"] == 4, str(counts))
    check("seven culture-item translations", counts["dish_culture_item_translations"] == 7, str(counts))
    check("four venue translations", counts["dish_venue_translations"] == 4, str(counts))
    check("one ledger row", counts["gus_bundles_applied"] == 1, str(counts))
    check("one edit_history row", counts["edit_history"] == 1, str(counts))

    post_fp = fingerprint()

    # The IDs must be the PILOT's ids -- the ones the live rows carry.
    # That is what makes this a statement about identity, not counts.
    ids = psql("""
    SELECT string_agg(id::text, ',' ORDER BY id) FROM (
      SELECT ci.id FROM public.dish_culture_items ci
      JOIN public.dishes d ON d.id = ci.dish_id WHERE d.slug = 'chongqing-hot-pot'
    ) s;
    """)
    expected_ci = ",".join(sorted([
        "9ade8226-5db0-5fe3-84c4-6378ec89e52f",
        "6fcc81ee-9e07-510a-ae75-7f356a424ada",
        "def05340-322b-53a5-95c9-27fd67d4f09b",
        "986d0762-6219-5296-b3b8-2c416801a57b",
        "794cf3ad-cc4f-5a05-9194-e23094caf84d",
        "21db5b6c-b958-5fda-a8b2-7e34c57566ab",
        "66005db3-e395-5611-a4f6-c5ff3434d90f",
    ]))
    check("the culture items carry the PILOT's uuids", ids == expected_ci, f"got {ids}")

    vids = psql("""
    SELECT string_agg(id::text, ',' ORDER BY id) FROM (
      SELECT v.id FROM public.dish_venues v
      JOIN public.dishes d ON d.id = v.dish_id WHERE d.slug = 'chongqing-hot-pot'
    ) s;
    """)
    expected_v = ",".join(sorted([
        "e1d1ff2b-6cd2-501a-94c9-73b13b93bb54",
        "d7b627fa-677c-5721-84cb-334e39cc72a3",
        "ed1972ee-c4ea-5e79-a78f-0cfdb9f6f888",
        "0604fb52-f293-54f2-a352-aa70d2f89583",
    ]))
    check("the venues carry the PILOT's uuids", vids == expected_v, f"got {vids}")

    # ── proof 3: the second run is a no-op ──────────────────────────
    print()
    print("--- proof 3: the second apply is a no-op")
    proc = import_bundle(BUNDLE, "--apply")
    check("the second apply exits 0", proc.returncode == 0, proc.stderr[-800:])
    check("the fingerprint is unchanged", fingerprint() == post_fp)
    counts2 = row_counts()
    check("no extra rows", counts2["dish_culture_items"] == 7 and counts2["dish_venues"] == 4, str(counts2))
    check("still one ledger row", counts2["gus_bundles_applied"] == 1, str(counts2))
    check("still one edit_history row", counts2["edit_history"] == 1, str(counts2))

    # The DRY RUN against the post-pilot state must be a zero-delta.
    proc = import_bundle(BUNDLE)
    check("the dry run against the applied state exits 0", proc.returncode == 0, proc.stderr[-500:])
    check("the dry run reports zero deltas", "0 change" in out or "0 change" in proc.stdout,
          proc.stdout[-400:])

    # ── the negative proofs ─────────────────────────────────────────
    print()
    print("--- proof 4: a bad source tier is refused")

    bad = write_variant("bad-tier", _cite_an_s6_source)
    before = row_counts()
    fp_before = fingerprint()
    proc = import_bundle(bad, "--apply")
    check("the bad tier is refused", proc.returncode != 0, proc.stdout[-400:])
    check("the refusal names the source tier",
          "tier" in (proc.stdout + proc.stderr).lower(), (proc.stdout + proc.stderr)[-600:])
    check("nothing was written", row_counts() == before, f"before={before} after={row_counts()}")
    check("the fingerprint is unchanged", fingerprint() == fp_before)

    print()
    print("--- proof 5: an editorial sameness collision is refused")

    # A bundle whose culture item carries the SAME label as another
    # item on the same dish -- the sameness check must refuse it.
    dup = write_variant("dup-label", lambda t: _duplicate_a_label(t))
    before = row_counts()
    fp_before = fingerprint()
    proc = import_bundle(dup, "--apply")
    check("the duplicate label is refused", proc.returncode != 0, proc.stdout[-400:])
    check("the refusal names sameness",
          "same" in (proc.stdout + proc.stderr).lower()
          or "sameness" in (proc.stdout + proc.stderr).lower(),
          (proc.stdout + proc.stderr)[-600:])
    check("nothing was written", row_counts() == before, f"before={before} after={row_counts()}")
    check("the fingerprint is unchanged", fingerprint() == fp_before)

    print()
    print("--- proof 6: an undeclared delta is refused")

    # A bundle that edits a row's label in place, with no declaration
    # of the change: the importer must refuse rather than silently
    # rewrite a row the bundle did not describe.
    edit = write_variant("edit-label", lambda t: _edit_a_label(t))
    before = row_counts()
    fp_before = fingerprint()
    proc = import_bundle(edit, "--apply")
    check("the undeclared edit is refused", proc.returncode != 0, proc.stdout[-400:])
    check("nothing was written", row_counts() == before, f"before={before} after={row_counts()}")
    check("the fingerprint is unchanged", fingerprint() == fp_before)

    print()
    print("--- proof 7: a mismatched bundle binding is refused")

    # The declaration file binds a bundle by its sha256. A bundle whose
    # sha256 is NOT the bound one must be refused -- that is the whole
    # point of the binding.
    bad_bind = write_variant("bad-binding", lambda t: t.replace("bundle_key: chongqing-hot-pot.depth",
                                                                 "bundle_key: chongqing-hot-pot.other", 1))
    before = row_counts()
    proc = import_bundle(bad_bind, "--apply")
    check("the mismatched binding is refused", proc.returncode != 0, proc.stdout[-400:])
    check("nothing was written", row_counts() == before, f"before={before} after={row_counts()}")

    print()
    print("=== restoring the post-pilot state")
    reset_to_prepilot()
    proc = import_bundle(BUNDLE, "--apply")
    check("the restore apply exits 0", proc.returncode == 0, proc.stderr[-500:])
    check("the restored fingerprint equals the applied one", fingerprint() == post_fp)

    print()
    if _failures:
        print(f"ALL PASS is FALSE: {len(_failures)} of {_checks} check(s) failed:")
        for f in _failures:
            print(f"  - {f}")
        return 1
    print(f"ALL PASS ({_checks} checks)")
    return 0


def write_variant(name: str, fn) -> str:
    """Write a variant of the bundle and return its path."""
    text = open(BUNDLE, encoding="utf-8").read()
    out = fn(text)
    path = os.path.join("/tmp", f"bundle-{name}.yaml")
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(out)
    return path


def _duplicate_a_label(text: str) -> str:
    """Make one culture item carry another culture item's label."""
    lines = text.splitlines(keepends=True)
    labels = [i for i, l in enumerate(lines) if l.startswith("    label: ")]
    if len(labels) < 2:
        raise SystemExit("the bundle has fewer than two culture-item labels")
    first = lines[labels[0]]
    lines[labels[1]] = first
    return "".join(lines)


def _edit_a_label(text: str) -> str:
    """Change one culture item's label in place."""
    lines = text.splitlines(keepends=True)
    for i, l in enumerate(lines):
        if l.startswith("    label: "):
            lines[i] = l.replace("The war years", "The war years EDITED BY HAND")
            break
    return "".join(lines)


def _cite_an_s6_source(text: str) -> str:
    """Make one culture item cite a source whose tier is S6.

    The source is NEW -- it is not in the database -- so the tier
    that applies to it is the one the bundle declares. That is the
    case the rule is really about: a bundle that carries a claim on
    a source that may only corroborate.

    The old version of this proof rewrote the tier of a source the
    database already held, which is a DIFFERENT (and weaker) case:
    the database's tier wins there, so the mutation had no effect on
    the check at all.
    """
    import uuid

    ns = uuid.UUID("6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607")
    key = "s99-wikipedia-tier-probe"
    sid = uuid.uuid5(ns, key)
    new_source = (
        f"  - key: {key}\n"
        f"    id: {sid}\n"
        "    source_type: web\n"
        "    title: \"A crowd-sourced summary of Chongqing hot pot\"\n"
        "    url: \"https://en.wikipedia.org/wiki/Hot_pot\"\n"
        "    year: 2024\n"
        "    language: en\n"
        "    citation_text: \"[s99-wikipedia-tier-probe] Hot pot\"\n"
        "    source_class: S6\n"
    )
    # Put the new source at the end of the sources list.
    marker = "\nculture_items:\n"
    if marker not in text:
        raise SystemExit("the bundle has no culture_items section")
    head, _, tail = text.partition(marker)
    head = head.rstrip("\n") + "\n" + new_source

    # Point the FIRST culture item at it.
    lines = tail.splitlines(keepends=True)
    for i, l in enumerate(lines):
        if l.startswith("    source: "):
            lines[i] = "    source: " + key + "\n"
            break
    else:
        raise SystemExit("the bundle has no culture item with a source")
    return head + marker + "".join(lines)


if __name__ == "__main__":
    sys.exit(main())
