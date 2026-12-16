#!/usr/bin/env python3
"""The tests for `scripts/sweep-orphan-media.sh`.

WHAT THESE TESTS PROVE
----------------------
The sweeper DELETES objects. A defect in it does not produce a wrong
number in a report -- it destroys a live object that a dish page is
still serving, and MinIO has no undo. So the properties worth pinning
are not "does it find orphans" but "does it ever call an orphan
something it is not allowed to delete".

  1. A key named in `media.storage_key` is never an orphan.
  2. A key named ONLY in the `media.variants` JSON map is never an
     orphan. This is the case a naive `storage_key`-only check deletes,
     and it is the reason the reference query reads BOTH columns.
  3. An object younger than the age cutoff is not even a candidate. An
     upload that is still being attached must never be a candidate.
  4. An old object that no row references IS reported as an orphan.
  5. The default mode is REPORT ONLY and issues no delete at all, and
     `--delete` deletes EXACTLY the keys the report listed -- no more,
     no fewer, and never a referenced one.
  6. A reference query that FAILS stops the sweep: non-zero exit, no
     delete, no report. A failed query must never be read as "nothing
     references this key", which is the reading that deletes a live
     object.
  7. The reference match is a LITERAL substring search, not a `LIKE`
     pattern. A key carrying a `LIKE` metacharacter is still recognised
     as referenced.
  8. `--help` prints the WHOLE header -- the usage, the `--delete` flag
     and the `GUSTALE_LIVE_DB_ALLOW=1` requirement -- and needs no
     opt-in to be read. The help text IS the header comment, so a fixed
     line range silently truncates it as the header grows.
  9. A key referenced ONLY inside `variants`, by a value carrying a
     BACKSLASH, is never an orphan. `variants::text` is JSONB rendered
     as JSON, and in JSON text a backslash inside a string value is
     written DOUBLED -- so a literal search of the RENDERED column
     cannot see it, and the object would have been deleted. The
     reference queries now read the JSONB VALUES
     (`jsonb_each_text`), which yield the value unescaped.
 10. An object whose BASENAME is named by a row holding a DIFFERENT
     path, inside `variants`, is never an orphan -- including when
     that basename carries a backslash, and including when the row's
     `variants` is a NON-OBJECT that `jsonb_each_text` cannot read at
     all (the rendered-column term is kept for exactly that shape).
 11. A `variants` value that is NOT a string -- a number, a boolean,
     a JSON null -- must not make the reference query FAIL.
 12. The SQL the sweeper sends pins `standard_conforming_strings`, so
     a backslash inside a key stays a literal in the statement text --
     and the fake MODELS the `off` semantics and honours a `SET` only
     when it precedes the `SELECT`, so the pin is load-bearing rather
     than decorative.
 13. A key carrying a SINGLE QUOTE is still found, and the query the
     sweeper sends is well-formed: the quote is DOUBLED in the literal,
     and an un-doubled one would split the literal in two and hand the
     database a key the object does not have.
 14. The `jsonb_each_text` guard is a `CASE` inside the call, not an
     `AND` outside it. Postgres does not promise to evaluate the
     operands of an `AND` left to right, and the fake evaluates every
     operand of an `AND`/`OR` for exactly that reason: a fake that
     short-circuited would model a stronger guarantee than the database
     gives, and would pass a query Postgres is free to reject.
 15. `psql` is invoked with `-q`, and the fake emits the `SET` command
     tag when it is absent -- so dropping the flag turns a test red
     instead of quietly feeding `SET` into the answer the sweeper
     parses.
 16. The row count of `public.media` is LOGGED alongside the two
     reference queries, so a sweep that finds nothing can be read as
     "the table is empty" rather than as "no references exist". It is a
     log line and not a refusal: an empty table legitimately means every
     candidate is an orphan, and a FAILED query already refuses.

WHY THE REFERENCE QUERIES READ THE JSONB VALUES
------------------------------------------------
`variants` is JSONB. The sweeper used to ask whether the RENDERED
column (`variants::text`) contains the key. Postgres renders a
backslash inside a JSON string value DOUBLED, so a reference to a key
carrying a backslash is not a literal substring of the rendered
column, and BOTH the `LIKE` form and the `position()` form missed it.
The row really did reference the object, and the query answered
"nothing references this" -- which is the answer that DELETES a live
object.

`jsonb_each_text(CASE WHEN jsonb_typeof(m.variants) = 'object' THEN
m.variants ELSE '{}'::jsonb END)` yields each value as text with its
escapes already resolved, so the backslash is single again. MEASURED
AGAINST POSTGRES 18.1 -- the fixture and the exact commands that
reproduce the measurement are recorded in the SWEEPER'S OWN HEADER, under
MEASURED, AND HOW TO REPRODUCE IT, because this repository's CI database
is a different version (postgis/postgis:16-3.4) and can only exercise
this fake, never those rows:

  * it does NOT raise on a value that is not a string -- a number, a
    boolean, an object and an array come back as their rendered text,
    and a JSON null comes back as SQL NULL;
  * it DOES raise on a column whose TOP-LEVEL value is not an object
    (`cannot call jsonb_each_text on a non-object`), which is why the
    sweeper guards the call -- with a `CASE` INSIDE it, not with an
    `AND` outside it;
  * `CASE` is documented to evaluate only the subexpressions it needs,
    so the branch that can reach `jsonb_each_text` is taken only for an
    object, and a NULL column takes the `ELSE` branch and yields no
    rows.

The fake below models all three, because a fake that rendered the
column wrongly would make a referenced key look unreferenced -- the
reading that deletes a live object.

WHY THE NAIVE APPROACH IS WRONG
-------------------------------
`POST /api/media/upload` writes the MinIO object first and inserts the
`media` row second. When the insert fails the cleanup can fail too, and
the object is left under `unattached/` with no row pointing at it. The
sweep exists to reclaim those.

The trap is that a `media` row does not name its objects in one place.
It names the master in `storage_key` and its renditions in the
`variants` JSON map, so a row can reference an object through EITHER
column. A sweep that checked only `storage_key` would find the
rendition unreferenced and delete a file a published dish is serving.
That is why the script asks the database about both columns, and why
test 2 above exists: it is the test that catches the naive version most
DIRECTLY -- the object it names is the one a `storage_key`-only check
deletes. It is not the only test that would fail: several others assert
the EXACT orphan list, so a sweep that reported a referenced object as
an orphan would fail them too. Test 2 is simply the one whose failure
names the defect.

The deliberate break is a thing the author does BY HAND: break the
sweeper on purpose, run the suite, watch it go red, restore the
sweeper. The CI step this change adds only RUNS the suite; it does not
perform the break, so the suite has to be exercised that way by whoever
edits the sweeper.

WHY A FAKE `docker` INSTEAD OF THE REAL ONE
-------------------------------------------
The sweeper reaches MinIO and Postgres through `docker exec` into
`shared-minio` and `shared-postgres`. A test that used the real
containers would need the production host, so it could not run in CI --
and a test that cannot run in CI is a test that stops being run. It
would also be a test that DELETES, which is the opposite of what a test
should do to a production bucket.

So these tests put a fake executable named `docker` first on `PATH`.
The fake answers the three shapes of call the sweeper makes:

  * `exec <minio> sh -c '<listing script>'` -- prints the fixture
    objects in the exact `mc ls --recursive` line format the sweeper's
    awk parses, one bucket at a time, for the buckets the sweeper asked
    for;
  * `exec -i <pg> psql ...` with the reference query on stdin -- reads
    the SQL, works out WHICH query it is from the UNNEST ALIAS, and
    ANSWERS IT BY EVALUATING IT against the fixture rows;
  * `exec <minio> mc rm --force local/<bucket>/<key>` -- records the
    delete into a log and removes nothing.

Every call is appended to a log, so the tests assert on what the
sweeper ASKED FOR and what it DID, never on the sweeper's own text.

The fake can also be told to FAIL a call on purpose -- a delete, or
either one of the two reference queries -- so the tests can prove what
the sweeper does when a step it depends on goes wrong.

THE FAKE EVALUATES THE QUERY; IT DOES NOT REPLAY AN ANSWER
----------------------------------------------------------
This is the part that gives the tests teeth. The fake does not return a
canned list of referenced keys -- it parses the query's own `WHERE`
terms and evaluates them against the fixture rows. If the sweeper
stopped asking about the `variants` column, the fake would answer
differently, because a different question was asked. A fake that
replayed a fixed answer would keep passing no matter what the sweeper
asked, and would prove nothing.

The two reference queries are told apart by their UNNEST ALIAS, which
is the only thing that actually differs between them: the full-key
query is `unnest(...) AS k(key)` selecting `DISTINCT k.key`, and the
basename query is `unnest(...) AS b(name)` selecting `DISTINCT b.name`.
There is no word "basename" anywhere in either query, so a fake that
matched on that word would answer both with the same list and the
whole suite would pass vacuously.

A term the fake does not recognise is a HARD FAILURE, not a silent
"no match": an unrecognised predicate must never be quietly read as
"nothing references this key", because that is the reading that
deletes a live object.

THE TWO MATCH OPERATORS ARE EVALUATED AS WHAT THEY ARE
------------------------------------------------------
The sweeper asks whether a column CONTAINS a key, and there are two
ways to write that in SQL that look equivalent and are not:

  * `position(<key> in coalesce(<column>, '')) > 0` -- a LITERAL
    substring search. `NULL` becomes `''` and the key is looked for
    exactly as it stands;
  * `<column> LIKE '%' || <key> || '%'` -- a PATTERN search. Inside a
    LIKE pattern `_` matches any single character, `%` matches any run
    of them, and a backslash is the ESCAPE character, so a key carrying
    one of those is matched as a pattern rather than as itself.

The fake implements BOTH, each with its real semantics, because it
answers by evaluating the query. Emulating `LIKE` as a plain substring
match would have been wrong: it would have made a fake agree with a
query Postgres would not have answered that way, and the test that pins
the literal search would have passed under an implementation that is
not literal.

A `LIKE` pattern whose escape is dangling -- a pattern ENDING in a
backslash -- is refused by Postgres rather than answered: "LIKE pattern
must not end with escape character". The refusal is LAZY, though: it is
raised only when the matcher REACHES the trailing escape while it is
still matching, so the same pattern against data that has already
failed to match simply answers false. This fake refuses it EAGERLY,
when it parses the pattern. That is the safe direction -- a refusal
instead of an answer -- and it cannot be reached by the sweeper, whose
pattern is always `'%' || key || '%'` and so never ends in a backslash.

THE `variants` COLUMN IS RENDERED THE WAY POSTGRES RENDERS JSONB
----------------------------------------------------------------
The fake answers `variants::text`, so it has to produce the text
Postgres would produce. Two properties of `json.dumps` get that wrong:

  * `ensure_ascii=True` (the default) writes every non-ASCII character
    as a `uXXXX` escape. Postgres's `escape_json` does not: it escapes
    the quote, the backslash, the five short escapes and any other byte
    below 0x20, and emits every character from 0x20 up AS ITSELF. A fake
    that escaped `é` would therefore be sending text Postgres never
    sends, and a referenced key carrying one would be reported as an
    orphan -- the reading that deletes a live object.
  * `sort_keys=True` sorts alphabetically. `jsonb` does not preserve
    the input order, but it does not sort alphabetically either: it
    stores keys by LENGTH first and breaks ties bytewise.

WHAT IS NEVER TOUCHED
---------------------
Nothing real. The fake never invokes the real `docker`, so no
container, no MinIO bucket and no database is reached. The sweeper is
pointed at a scratch DATABASE NAME and at fixture BUCKET names, both
overridden through the environment the sweeper already reads, so even
a mistake in the fake could not name a production target. No network,
no live database, stdlib only.

    python3 scripts/test-sweep-orphan-media.py
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

HERE = Path(__file__).resolve().parent
SWEEPER = HERE / "sweep-orphan-media.sh"

# ── The fixture's shape ─────────────────────────────────────────────────────

#: The buckets the fixture lists.
#:
#: They are OVERRIDDEN through `SWEEP_BUCKETS`, which the sweeper already
#: reads, rather than left at the script's defaults. The override is not
#: cosmetic: it means the test can never be mistaken for a run against a
#: production bucket, and it keeps this file free of production bucket
#: names entirely.
PRIVATE_BUCKET = "media-private"
PUBLIC_BUCKET = "media-public"
BUCKETS = f"{PRIVATE_BUCKET} {PUBLIC_BUCKET}"

#: The prefix the upload route writes to, and the cutoff the sweeper
#: applies. Both are passed explicitly so the tests do not silently
#: depend on the script's defaults moving.
ORPHAN_PREFIX = "unattached/"
MIN_AGE_SECONDS = 3600

#: The containers the sweeper execs into. These are the names the script
#: already uses; the fake never reaches them.
MINIO_CONTAINER = "shared-minio"
PG_CONTAINER = "shared-postgres"

#: A scratch database and role.
#:
#: The sweeper's own default is the live database name. A test must never
#: hand a script the live name, so the harness overrides it through
#: `GUSTALE_DB_NAME` -- the same variable the sweeper reads -- and one
#: test asserts the fake really was asked for this name.
SCRATCH_DB = "sweep_orphan_media_test"
SCRATCH_USER = "sweep_test"

#: The two reference queries, named by the UNNEST ALIAS column the fake
#: reads out of the SQL it is sent: `k(key)` is the full-key query and
#: `b(name)` is the looser basename query. `fail_psql` is a list of
#: these, so a test can fail one query and leave the other alone -- the
#: sweeper dies on the first failure it sees, so failing both at once
#: would prove only half of what it should.
PSQL_MODE_KEY = "key"
PSQL_MODE_NAME = "name"

#: The row count the sweeper logs alongside the two reference queries.
#: It is a DIAGNOSTIC: a reference query that answers with nothing reads
#: either as "no row references these keys" or as "there is no row to
#: reference anything", and only the count tells the two apart. It is
#: logged, never acted on -- an empty `media` table legitimately means
#: every candidate is an orphan.
PSQL_MODE_COUNT = "count"

# ── The fixture's objects ───────────────────────────────────────────────────

#: Referenced through `media.storage_key`. Must never be an orphan.
KEY_STORAGE_KEY = "unattached/referenced-by-storage-key.webp"

#: Referenced ONLY through a row's `variants` map. This is the object a
#: `storage_key`-only sweep deletes, and the reason test 2 exists.
KEY_VARIANTS_ONLY = "unattached/referenced-only-in-variants.webp"

#: Referenced ONLY by a row whose `variants` names a DIFFERENT path with
#: the same basename -- the looser second query's whole job.
KEY_BASENAME_ONLY = "unattached/referenced-by-basename-only.webp"

#: Older than the cutoff and referenced by nothing. The real orphan.
KEY_ORPHAN = "unattached/truly-orphaned.webp"

#: An orphan in the SECOND bucket, so both buckets are proven swept.
KEY_PUBLIC_ORPHAN = "unattached/orphan-in-public-bucket.webp"

#: Younger than the cutoff. Never a candidate, whatever references it.
KEY_TOO_YOUNG = "unattached/too-young.webp"

#: Old, but outside the orphan prefix. Never a candidate.
KEY_OUTSIDE_PREFIX = "dishes/shakshuka/cover-1536w.webp"

#: A candidate key carrying a BACKSLASH -- the one `LIKE` metacharacter
#: that makes the pattern fail to match the very string it was built
#: from, so a REFERENCED object would be reported as unreferenced and
#: deleted.
#:
#: An underscore is deliberately NOT used: inside a `LIKE` pattern `_`
#: matches any single character, so a key carrying one can only ever make
#: `LIKE` match TOO MUCH -- the safe direction, and one that would not
#: tell the two implementations apart. A backslash is the escape
#: character, so `back\slash` in a pattern means the literal text
#: `backslash`, which is not the text the row holds.
KEY_LIKE_METACHARACTER = "unattached/back\\slash-in-the-key.webp"

#: The basename of that key, which is what the looser second query asks
#: about.
BASENAME_LIKE_METACHARACTER = "back\\slash-in-the-key.webp"

#: The row that references it: a DIFFERENT path carrying the same
#: basename, so the full-key query cannot see it and only the basename
#: query can.
#:
#: The reference is through `storage_key`, which is plain text, rather
#: than through `variants`: `variants::text` is JSON, in which a
#: backslash inside a string value is written DOUBLED, so a `variants`
#: reference would not be found by `position()` either -- and the test
#: would pass under both implementations for a reason that has nothing
#: to do with the operator.
ROW_LIKE_METACHARACTER = {
    "storage_key": "archive/2026/back\\slash-in-the-key.webp",
    "variants": {"thumb": "archive/2026/another-rendition.webp"},
}

#: A candidate key carrying a SINGLE QUOTE, referenced through
#: `storage_key`.
#:
#: The keys go into the query as quoted literals in a VALUES list, and a
#: single quote inside a key is DOUBLED -- the SQL escape -- so the key
#: stays a VALUE and never becomes a fragment of SQL. Before the
#: doubling existed a quote broke the query outright, which failed
#: closed: the script died rather than answering about a string the
#: object does not have. Fail-closed is safe, but it stops every sweep
#: until someone repairs the data, so the doubling is what keeps a
#: quoted key sweepable -- and this fixture is the only thing that
#: proves it.
#:
#: The reference is through `storage_key`, which is plain text, so the
#: question is purely "did the literal arrive intact": a `variants`
#: reference would add a second axis (how the fake renders JSON) and
#: would muddy which thing broke.
KEY_SINGLE_QUOTE = "unattached/it's-in-the-key.webp"

BASENAME_SINGLE_QUOTE = "it's-in-the-key.webp"

ROW_SINGLE_QUOTE = {
    "storage_key": KEY_SINGLE_QUOTE,
    "variants": {"thumb": "archive/2026/another-rendition.webp"},
}

#: A candidate key carrying a NON-ASCII character, referenced only
#: through a row's `variants` map.
#:
#: `variants::text` is JSONB rendered as text, and Postgres's `escape_json`
#: emits every character from 0x20 up AS ITSELF -- a non-ASCII character
#: is NEVER written as a `uXXXX` escape. So the literal `position()`
#: search finds this key in the rendered column, and a fake that escaped
#: it to a `uXXXX` sequence would be answering a question Postgres was
#: never asked: it would report a REFERENCED object as an orphan, and
#: `--delete` would remove a file a published dish is serving.
#:
#: The key is server-generated today (`unattached/<uuid>.<ext>`), so this
#: cannot arise in production YET -- but the fake is meant to model what
#: Postgres would send, and a fake that lies about that is worse than no
#: fake at all: the test would pass while the sweeper deleted a live
#: object.
KEY_NON_ASCII = "unattached/café-800w.webp"

#: The row that references it. The reference is through `variants`, not
#: through `storage_key`: `storage_key` is PLAIN TEXT and would be
#: rendered verbatim under any escaping, so a `storage_key` reference
#: would pass under both the old fake and the fixed one and would prove
#: nothing about how `variants::text` is rendered.
#:
#: The row's own `storage_key` deliberately names neither the key nor
#: its basename, so the looser basename query cannot find it either --
#: this key is reachable ONLY through the rendered JSON.
ROW_NON_ASCII = {
    "storage_key": "dishes/creme-brulee/cover-1536w.webp",
    "variants": {"800": KEY_NON_ASCII},
}

#: A candidate key referenced ONLY inside a row's `variants` map, by a
#: value carrying a BACKSLASH.
#:
#: This is the row the RENDERED column cannot show. `variants::text` is
#: JSON, and in JSON text a backslash inside a string value is written
#: DOUBLED -- so `position(key in coalesce(variants::text, ''))` does
#: not find a key that the row really does hold, and the object is
#: reported as an orphan and deleted. `jsonb_each_text` yields the
#: value with its escapes resolved, so the backslash is single again
#: and the reference is found.
#:
#: The row's own `storage_key` names neither the key nor its basename,
#: so the looser basename query cannot rescue it either: this key is
#: reachable ONLY through the JSONB values.
KEY_VARIANTS_BACKSLASH = "unattached/back\\slash-in-variants.webp"

ROW_VARIANTS_BACKSLASH = {
    "storage_key": "dishes/creme-brulee/cover-1536w.webp",
    "variants": {"800": KEY_VARIANTS_BACKSLASH},
}

#: A candidate whose BASENAME is named by a row holding a DIFFERENT
#: path inside `variants`, and that basename carries a backslash.
#:
#: The full-key query cannot see it (the path differs), and the
#: basename query cannot see it in the RENDERED column either (the
#: backslash is doubled there). Only the JSONB values can.
KEY_BASENAME_BACKSLASH = "unattached/other-dir-back\\slash.webp"

BASENAME_BACKSLASH = "other-dir-back\\slash.webp"

ROW_BASENAME_BACKSLASH = {
    "storage_key": "dishes/moussaka-greek/cover-1536w.webp",
    "variants": {"thumb": f"archive/2026/{BASENAME_BACKSLASH}"},
}

#: A row whose `variants` map holds values that are NOT strings -- a
#: number, a boolean, a JSON null, a nested object and a nested array --
#: next to a reference that only the JSONB values can see.
#:
#: The query must not FAIL on the non-string values: Postgres's
#: `jsonb_each_text` returns a number, a boolean, an object and an array
#: as their rendered text, and a JSON null as SQL NULL, so nothing
#: raises; a fake that raised here would be modelling a database that
#: does not exist, and the sweep would die on data that live would
#: answer happily.
#:
#: The reference it carries has its OWN key and its OWN backslash, so
#: this fixture discriminates the JSONB term on its own: dropping that
#: term turns THIS key into an orphan, and the failure names it.
KEY_NON_STRING_BACKSLASH = "unattached/back\\slash-beside-non-strings.webp"

ROW_NON_STRING_VALUES = {
    "storage_key": "dishes/tomyum/cover-1536w.webp",
    "variants": {
        "width": 1536,
        "webp": True,
        "ratio": None,
        "nested": {"800": "unattached/not-a-candidate.webp"},
        "list": ["unattached/also-not-a-candidate.webp"],
        "800": KEY_NON_STRING_BACKSLASH,
    },
}

#: A candidate named by a row whose `variants` is a JSON ARRAY.
#:
#: `jsonb_each_text` cannot be called on it at all: Postgres answers
#: `cannot call jsonb_each_text on a non-object`. That is why the
#: sweeper guards the call, and why it KEEPS the rendered-column term
#: alongside the JSONB one: dropping that term would turn this row from
#: "found" into "nothing references this", which is a NEW blind spot in
#: a script that deletes.
KEY_NON_OBJECT_VARIANTS = "unattached/named-by-an-array-variants.webp"

ROW_NON_OBJECT_VARIANTS = {
    "storage_key": "dishes/lasagna/cover-1536w.webp",
    "variants": [KEY_NON_OBJECT_VARIANTS],
}

#: A candidate named by a row whose `variants` is a JSON SCALAR -- a
#: bare string, not an object.
#:
#: Same shape of hazard as the array, and a different one from a JSON
#: null: the rendered column DOES hold the key (a string scalar renders
#: with its quotes around it), so the rendered term finds it, while the
#: JSONB term reads nothing at all. Dropping the rendered term turns
#: this key into an orphan.
KEY_SCALAR_VARIANTS = "unattached/named-by-a-scalar-variants.webp"

ROW_SCALAR_VARIANTS = {
    "storage_key": "dishes/pad-thai/cover-1536w.webp",
    "variants": KEY_SCALAR_VARIANTS,
}

#: A row whose `variants` column holds the JSON value `null` -- which is
#: NOT the same thing as an SQL NULL column, and the fake represents the
#: two separately (`variants_json_null`) precisely so this case is
#: testable at all.
#:
#: `jsonb_typeof('null'::jsonb)` is `'null'`, the rendered column is the
#: four characters `null`, and `coalesce` leaves it alone -- so a guard
#: written only for SQL NULL would let this column reach
#: `jsonb_each_text` and raise. The candidate is referenced through the
#: row's `storage_key`; the JSON null column names nothing, and must
#: neither raise nor invent a match.
KEY_JSON_NULL_COLUMN = "unattached/beside-a-json-null-column.webp"

ROW_JSON_NULL_VARIANTS = {
    "storage_key": KEY_JSON_NULL_COLUMN,
    "variants_json_null": True,
}

#: How old the "old" objects are and how old the "young" one is. Both are
#: measured from the moment the fixture is built, because the sweeper
#: computes the age with `date -u -d "<timestamp>" +%s` against its own
#: `date -u +%s` -- so a fixed calendar date would drift out of the
#: cutoff as the tests age.
OLD_AGE = timedelta(days=58)
YOUNG_AGE = timedelta(minutes=5)

#: The `media` rows the fixture database holds.
#:
#: Each row names a master in `storage_key` and its renditions in the
#: `variants` map, exactly as a real row does. Row 2 is the one that
#: matters: its `storage_key` is a `dishes/` path, so the ONLY thing
#: naming `KEY_VARIANTS_ONLY` is the `variants` map.
FIXTURE_ROWS = [
    {
        "storage_key": KEY_STORAGE_KEY,
        "variants": {"800": "unattached/referenced-by-storage-key-800w.webp"},
    },
    {
        "storage_key": KEY_OUTSIDE_PREFIX,
        "variants": {"800": KEY_VARIANTS_ONLY},
    },
    {
        "storage_key": "dishes/moussaka-greek/cover-1536w.webp",
        # A DIFFERENT path carrying the same basename. Only the looser
        # basename query can see this one.
        "variants": {"thumb": "archive/2026/referenced-by-basename-only.webp"},
    },
]

#: The orphans the fixture must produce, in the order the sweeper produces
#: them.
#:
#: The order is not arbitrary and is not ours: the sweeper pipes its
#: candidates through `sort -k2`, which sorts on the KEY, not the bucket.
#: `orphan-in-public-bucket` therefore precedes `truly-orphaned`, and the
#: bucket only shows up in the tie-break. Both the report and the delete
#: are asserted against this exact list, in this exact order, which is
#: what "the delete is computed from the SAME listing as the report"
#: means in practice.
EXPECTED_ORPHANS = [
    f"{PUBLIC_BUCKET}/{KEY_PUBLIC_ORPHAN}",
    f"{PRIVATE_BUCKET}/{KEY_ORPHAN}",
]

#: The candidates the fixture must produce: under the prefix AND older
#: than the cutoff. The young object and the out-of-prefix object are
#: deliberately absent.
EXPECTED_CANDIDATE_COUNT = 5
EXPECTED_KEPT_COUNT = 3


def _stamp(age: timedelta) -> str:
    """An `mc ls` timestamp, `YYYY-MM-DD HH:MM:SS`, UTC, no offset.

    The sweeper rebuilds the timestamp from three whitespace-separated
    fields and hands it to `date -u -d`, so it must be exactly this
    shape -- no `T`, no `+00:00`, no fractional seconds.
    """
    moment = datetime.now(timezone.utc) - age
    return moment.strftime("%Y-%m-%d %H:%M:%S")


def _fixture_objects() -> list[dict[str, str]]:
    """Every object the fake MinIO holds, across both buckets."""
    old = _stamp(OLD_AGE)
    young = _stamp(YOUNG_AGE)
    return [
        {"bucket": PRIVATE_BUCKET, "key": KEY_STORAGE_KEY, "modified": old, "size": "114KiB"},
        {"bucket": PRIVATE_BUCKET, "key": KEY_VARIANTS_ONLY, "modified": old, "size": "98KiB"},
        {"bucket": PRIVATE_BUCKET, "key": KEY_BASENAME_ONLY, "modified": old, "size": "76KiB"},
        {"bucket": PRIVATE_BUCKET, "key": KEY_ORPHAN, "modified": old, "size": "64KiB"},
        {"bucket": PRIVATE_BUCKET, "key": KEY_TOO_YOUNG, "modified": young, "size": "32KiB"},
        {"bucket": PRIVATE_BUCKET, "key": KEY_OUTSIDE_PREFIX, "modified": old, "size": "240KiB"},
        {"bucket": PUBLIC_BUCKET, "key": KEY_PUBLIC_ORPHAN, "modified": old, "size": "51KiB"},
    ]


# ── The fake `docker` ───────────────────────────────────────────────────────

#: The fake executable, written into a temp directory and put first on
#: `PATH`. It is a Python script because the reference query has to be
#: PARSED and EVALUATED, which is not a job for a shell one-liner.
FAKE_DOCKER_SOURCE = r'''#!/usr/bin/env python3
"""A stand-in for `docker`, so the sweeper can be exercised with no daemon.

WHY A FAKE
----------
The sweeper reaches MinIO and Postgres through `docker exec`. A test that
used the real containers would need the production host, so it could not
run in CI, and it would be a test that DELETES from a production bucket.
This fake answers the three shapes of call the sweeper makes, records
every one of them, and touches nothing.

THE THREE SHAPES
----------------
  exec <minio> sh -c "<listing script>"    -> print `mc ls --recursive` lines
  exec -i <pg> psql ... (SQL on stdin)     -> answer the reference query
  exec <minio> mc rm --force local/<b>/<k> -> record the delete, remove nothing

The reference query is answered by EVALUATING it against the fixture
rows, never by returning a canned list. A canned answer would keep
passing if the sweeper stopped asking about the `variants` column, and
the whole point of these tests is that it must not.

An unrecognised WHERE term is a hard failure, not a silent "no match":
reading an unknown predicate as "nothing references this key" is the
reading that deletes a live object.
"""
import json
import os
import re
import sys


def record(log_path, *fields):
    with open(log_path, "a", encoding="utf-8") as handle:
        handle.write("\t".join(str(field) for field in fields) + "\n")


def fail(message):
    sys.stderr.write("fake docker: %s\n" % message)
    return 4


def jsonb_key_order(key):
    """Postgres's jsonb object-key order: LENGTH first, then bytewise.

    `jsonb` does NOT preserve the order its keys were written in -- only
    the `json` type does. It stores an object's pairs sorted by
    `lengthCompareJsonbString` (jsonb_util.c): the SHORTER key first, and
    only a tie is broken by a bytewise comparison of the UTF-8 octets. So
    `{"aa": 1, "b": 2}` is stored, and printed, as `{"b": 2, "aa": 1}` --
    which neither an alphabetical sort nor the input order produces.
    """
    encoded = key.encode("utf-8")
    return (len(encoded), encoded)


def order_jsonb(value):
    """Re-key every object in `value` the way jsonb STORES it."""
    if isinstance(value, dict):
        return {
            key: order_jsonb(value[key])
            for key in sorted(value, key=jsonb_key_order)
        }
    if isinstance(value, list):
        return [order_jsonb(item) for item in value]
    return value


def render_jsonb(value):
    """`variants::text` -- the way Postgres PRINTS a jsonb value.

    Two properties matter to a query that searches the rendered text for
    a key, and Python's `json.dumps` defaults get the first one wrong:

      * `ensure_ascii=False`. Postgres's `escape_json` escapes only the
        quote, the backslash, the five short escapes and any other byte
        below 0x20 (as a lowercase `\\u00xx`); every character from 0x20
        up -- including every multi-byte UTF-8 character -- is emitted AS
        ITSELF. Python's default would write a `café` key as
        `caf\\u00e9`, which is text Postgres never sends, so a key
        carrying a non-ASCII character would be reported as an orphan by
        a fake that rendered it that way.

      * key order. jsonb sorts by length and then bytewise, as above.

    The separators are already Postgres's: `", "` between pairs and
    `": "` after a key.
    """
    return json.dumps(order_jsonb(value), ensure_ascii=False)


class _JsonNull(object):
    """A jsonb column holding the JSON value `null` -- NOT SQL NULL.

    Python's `None` cannot carry both meanings, and the two behave
    differently in every clause the sweeper writes: `coalesce` replaces
    an SQL NULL with `{}`, but a JSON null is a real value whose
    `jsonb_typeof` is `'null'` and whose rendered text is the four
    characters `null`. A fake that conflated them would answer a
    question Postgres was never asked -- and would let a guard that
    only handles SQL NULL pass while a JSON null column still raised.
    """

    def __repr__(self):
        return "JSON_NULL"


JSON_NULL = _JsonNull()


def variants_of(row):
    """The row's `variants` column: SQL NULL, a jsonb value, or JSON null."""
    if row.get("variants_json_null"):
        return JSON_NULL
    return row.get("variants")


def render(row, column):
    """The text a query's match operator would see for one row, one column.

    `None` means SQL NULL. The two operators treat NULL differently --
    `NULL LIKE ...` is NULL (not true), while `coalesce(col, '')` hands
    `position()` the empty string -- so the caller decides what to do
    with it rather than having it decided here.
    """
    if column == "storage_key":
        value = row.get("storage_key")
        return value if isinstance(value, str) else None
    if column == "variants::text":
        variants = variants_of(row)
        if variants is None:
            return None
        if variants is JSON_NULL:
            return "null"
        return render_jsonb(variants)
    return None


EQUAL_TERM = re.compile(r"^m\.storage_key\s*=\s*(\w+)\.(\w+)$", re.IGNORECASE)
LIKE_TERM = re.compile(
    r"^m\.(storage_key|variants::text)\s+LIKE\s+'%'\s*\|\|\s*(\w+)\.(\w+)\s*\|\|\s*'%'$",
    re.IGNORECASE,
)
POSITION_TERM = re.compile(
    r"^position\(\s*(\w+)\.(\w+)\s+in\s+coalesce\(\s*"
    r"m\.(storage_key|variants::text)\s*,\s*''\s*\)\s*\)\s*>\s*0$",
    re.IGNORECASE,
)

# The JSONB-VALUES terms. `jsonb_typeof(coalesce(m.variants, '{}'::jsonb))
# = 'object'` is the guard that keeps the sweeper from calling
# `jsonb_each_text` on a column whose TOP-LEVEL value is not an object,
# which Postgres refuses with `cannot call jsonb_each_text on a
# non-object`.
TYPEOF_TERM = re.compile(
    r"^jsonb_typeof\(\s*coalesce\(\s*m\.variants\s*,\s*'\{\}'::jsonb\s*\)\s*\)"
    r"\s*=\s*'object'$",
    re.IGNORECASE,
)
EACH_TEXT_FROM = re.compile(
    r"FROM\s+jsonb_each_text\(\s*coalesce\(\s*m\.variants\s*,\s*'\{\}'::jsonb\s*\)\s*\)"
    r"\s+AS\s+(\w+)\s*\(\s*(\w+)\s*,\s*(\w+)\s*\)",
    re.IGNORECASE,
)
# The CASE guard the sweeper actually sends. `CASE` is documented to
# evaluate only the subexpressions it needs, so the `THEN` branch -- the
# only one that can reach `jsonb_each_text` -- is taken only for an
# object, and a non-object column reads as "this row names nothing
# here" instead of an error. This fake models that faithfully; the
# AND form below is the one it must NOT short-circuit.
EACH_TEXT_CASE_FROM = re.compile(
    r"FROM\s+jsonb_each_text\(\s*CASE\s+WHEN\s+jsonb_typeof\(\s*m\.variants\s*\)\s*"
    r"=\s*'object'\s+THEN\s+m\.variants\s+ELSE\s+'\{\}'::jsonb\s+END\s*\)"
    r"\s+AS\s+(\w+)\s*\(\s*(\w+)\s*,\s*(\w+)\s*\)",
    re.IGNORECASE,
)
# The row count the sweeper logs alongside the reference queries.
COUNT_QUERY = re.compile(
    r"SELECT\s+count\(\s*\*\s*\)\s+FROM\s+public\.media",
    re.IGNORECASE,
)
# Every `SET <name> = <value>;` statement, which psql echoes as a
# command tag unless it was given `-q`.
SET_STATEMENT = re.compile(r"SET\s+\w+\s*=\s*\w+\s*;", re.IGNORECASE)
# Inside that subquery the only two shapes the sweeper writes:
# `v.value = k.key` and `position(k.key in v.value) > 0`.
VALUE_EQUAL_TERM = re.compile(r"^(\w+)\.(\w+)\s*=\s*(\w+)\.(\w+)$", re.IGNORECASE)
VALUE_POSITION_TERM = re.compile(
    r"^position\(\s*(\w+)\.(\w+)\s+in\s+(\w+)\.(\w+)\s*\)\s*>\s*0$",
    re.IGNORECASE,
)


def jsonb_typeof(value):
    """`jsonb_typeof` -- and SQL NULL for a NULL column."""
    if value is None:
        return None
    if value is JSON_NULL:
        return "null"
    if isinstance(value, dict):
        return "object"
    if isinstance(value, list):
        return "array"
    if isinstance(value, str):
        return "string"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, (int, float)):
        return "number"
    return None


def coalesce_variants(row):
    """`coalesce(m.variants, '{}'::jsonb)` -- NULL becomes an empty object.

    ONLY SQL NULL. A JSON null is a real value and passes through
    unchanged, exactly as `coalesce` leaves it.
    """
    variants = variants_of(row)
    return {} if variants is None else variants


def case_variants(row):
    """`CASE WHEN jsonb_typeof(m.variants) = 'object' THEN m.variants ELSE '{}' END`.

    The branch Postgres is documented to take for a non-object -- and
    the reason this fake can answer the sweeper's query at all for an
    array, a scalar or a JSON null column.
    """
    variants = variants_of(row)
    return variants if jsonb_typeof(variants) == "object" else {}


def jsonb_each_text(value):
    """The `(key, text)` pairs `jsonb_each_text` yields, in jsonb order.

    MEASURED AGAINST POSTGRES 18.1, and modelled here exactly:

      * a TOP-LEVEL value that is not an object is REFUSED with
        `cannot call jsonb_each_text on a non-object`. This fake raises
        the same thing: a fake that quietly returned no rows would be
        answering a question Postgres refuses to answer, and "no rows"
        is the reading that deletes a live object;
      * a VALUE that is not a string does NOT raise -- a number, a
        boolean, an object and an array come back as their rendered
        text, and a JSON null comes back as SQL NULL;
      * a STRING value comes back UNESCAPED: one backslash, where the
        rendered column writes two.
    """
    if not isinstance(value, dict):
        raise ValueError("cannot call jsonb_each_text on a non-object")
    pairs = []
    for key in sorted(value, key=jsonb_key_order):
        item = value[key]
        if item is None:
            pairs.append((key, None))
        elif isinstance(item, str):
            pairs.append((key, item))
        else:
            pairs.append((key, render_jsonb(item)))
    return pairs


def _matching_paren(text, open_index):
    """The index of the `)` that closes the `(` at `open_index`.

    Quote-aware, because a string literal may hold a parenthesis, and
    a doubled quote inside a literal is an escaped quote rather than
    the end of the literal.
    """
    depth = 0
    quote = None
    i = open_index
    while i < len(text):
        ch = text[i]
        if quote is not None:
            if ch == quote:
                if i + 1 < len(text) and text[i + 1] == quote:
                    i += 2
                    continue
                quote = None
            i += 1
            continue
        if ch in "'\"":
            quote = ch
        elif ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
            if depth == 0:
                return i
        i += 1
    raise ValueError("unbalanced parentheses in the reference query")


def _scan_top_level(text, pattern):
    """The matches of `pattern` that sit at paren depth 0, outside quotes."""
    depth = 0
    quote = None
    i = 0
    while i < len(text):
        ch = text[i]
        if quote is not None:
            if ch == quote:
                if i + 1 < len(text) and text[i + 1] == quote:
                    i += 2
                    continue
                quote = None
            i += 1
            continue
        if ch in "'\"":
            quote = ch
            i += 1
            continue
        if ch == "(":
            depth += 1
            i += 1
            continue
        if ch == ")":
            depth -= 1
            i += 1
            continue
        if depth == 0:
            match = pattern.match(text, i)
            if match is not None:
                yield match
                i = match.end()
                continue
        i += 1


def _split_top_level(text, word):
    """Split on `word` at paren depth 0 only.

    The sweeper's WHERE clause nests an `EXISTS (...)` inside an `OR`,
    so a split that ignored depth would tear the inner `OR` out of the
    subquery it belongs to and hand the parser a fragment.
    """
    pattern = re.compile(r"\s+" + word + r"\s+", re.IGNORECASE)
    parts = []
    start = 0
    for match in _scan_top_level(text, pattern):
        parts.append(text[start : match.start()])
        start = match.end()
    parts.append(text[start:])
    return [part for part in (piece.strip() for piece in parts) if part]


def _check_candidate(term_alias, term_column, alias, column):
    if (term_alias, term_column) != (alias, column):
        raise ValueError(
            "term references %s.%s but the array alias is %s(%s)"
            % (term_alias, term_column, alias, column)
        )


def _check_pair(term_alias, term_column, pair):
    if pair is None or (term_alias, term_column) != pair:
        raise ValueError(
            "term references %s.%s but the jsonb_each_text alias is %r"
            % (term_alias, term_column, pair)
        )


def like_match(pattern, text):
    """Postgres `LIKE`, with backslash as the default escape character.

    `position()` asks whether a string CONTAINS a substring; `LIKE` asks
    whether a string matches a PATTERN, and inside a pattern `%` matches
    any run of characters, `_` matches any single one, and a backslash
    escapes whatever follows it. So a key carrying one of those is
    matched as a pattern rather than as itself -- and a key carrying a
    backslash produces a pattern that does not match the very string it
    was built from.

    A pattern ending in a dangling escape is an ERROR in Postgres, not a
    match, so it is raised here and the query fails. A fake that quietly
    answered it would be answering a question Postgres refuses to answer.
    Postgres raises it only when the matcher reaches the trailing escape
    while it is still matching; this fake raises it as soon as it parses
    the pattern. Both refuse, and the sweeper's pattern shape
    (`'%' || key || '%'`) never ends in a backslash, so the difference
    cannot be reached.
    """
    out = []
    index = 0
    while index < len(pattern):
        char = pattern[index]
        if char == "\\":
            if index + 1 >= len(pattern):
                raise ValueError("LIKE pattern ends with a dangling escape: %r" % pattern)
            out.append(re.escape(pattern[index + 1]))
            index += 2
            continue
        if char == "%":
            out.append(".*")
        elif char == "_":
            out.append(".")
        else:
            out.append(re.escape(char))
        index += 1
    return re.fullmatch("".join(out), text, re.DOTALL) is not None


def parse_atom(text, alias, column, level, pair):
    """One WHERE term, as a tuple the evaluator understands.

    `level` is `"row"` for a term over `public.media m` and `"pair"`
    for a term inside the `jsonb_each_text(...) AS v(name, value)`
    subquery. A term that is not recognised is a HARD FAILURE, never a
    silent "no match": reading an unknown predicate as "nothing
    references this key" is the reading that deletes a live object.
    """
    if level == "pair":
        equal = VALUE_EQUAL_TERM.match(text)
        if equal is not None:
            _check_pair(equal.group(1), equal.group(2), pair)
            _check_candidate(equal.group(3), equal.group(4), alias, column)
            return ("value_equal",)
        position = VALUE_POSITION_TERM.match(text)
        if position is not None:
            _check_pair(position.group(3), position.group(4), pair)
            _check_candidate(position.group(1), position.group(2), alias, column)
            return ("value_position",)
        raise ValueError("unrecognised term inside jsonb_each_text: %r" % text)

    exists = re.match(r"^EXISTS\s*\(", text, re.IGNORECASE)
    if exists is not None:
        open_index = text.index("(", exists.start())
        body = text[open_index + 1 : _matching_paren(text, open_index)]
        case_source = EACH_TEXT_CASE_FROM.search(body)
        source = EACH_TEXT_FROM.search(body)
        if case_source is None and source is None:
            raise ValueError("an EXISTS subquery that is not over jsonb_each_text: %r" % text)
        where_matches = list(_scan_top_level(body, re.compile(r"\bWHERE\b", re.IGNORECASE)))
        if not where_matches:
            raise ValueError("no WHERE inside the jsonb_each_text subquery")
        if case_source is not None:
            pair_alias = (case_source.group(1), case_source.group(3))
            inner = parse_expr(body[where_matches[0].end() :], alias, column, "pair", pair_alias)
            return ("each_text_case", inner)
        pair_alias = (source.group(1), source.group(3))
        inner = parse_expr(body[where_matches[0].end() :], alias, column, "pair", pair_alias)
        return ("each_text", inner)

    if TYPEOF_TERM.match(text) is not None:
        return ("typeof_object",)

    equal = EQUAL_TERM.match(text)
    if equal is not None:
        _check_candidate(equal.group(1), equal.group(2), alias, column)
        return ("equal", "storage_key")

    like = LIKE_TERM.match(text)
    if like is not None:
        _check_candidate(like.group(2), like.group(3), alias, column)
        return ("like", like.group(1).lower())

    position = POSITION_TERM.match(text)
    if position is not None:
        _check_candidate(position.group(1), position.group(2), alias, column)
        return ("position", position.group(3).lower())

    raise ValueError("unrecognised WHERE term: %r" % text)


def parse_expr(text, alias, column, level="row", pair=None):
    """A WHERE clause, as a nested `or` / `and` tree of atoms.

    The splits are DEPTH-AWARE: the sweeper's clause nests an
    `EXISTS (...)` inside an `OR`, and its inner `OR` must stay inside
    the subquery it belongs to.
    """
    text = " ".join(text.split()).rstrip(";").strip()
    if not text:
        raise ValueError("an empty WHERE term in the reference query")
    parts = _split_top_level(text, "OR")
    if len(parts) > 1:
        return ("or", [parse_expr(part, alias, column, level, pair) for part in parts])
    parts = _split_top_level(text, "AND")
    if len(parts) > 1:
        return ("and", [parse_expr(part, alias, column, level, pair) for part in parts])
    if text.startswith("(") and _matching_paren(text, 0) == len(text) - 1:
        return parse_expr(text[1:-1], alias, column, level, pair)
    return parse_atom(text, alias, column, level, pair)


def evaluate(expr, row, value, pair=None):
    """Is `expr` true for one row, one candidate value and one pair?

    `AND` and `OR` evaluate EVERY operand here, and an operand that
    raises fails the whole query. Postgres does not promise to evaluate
    the operands of `AND`/`OR` left to right, so a fake that
    short-circuited would model a STRONGER guarantee than the database
    gives: it would answer a query Postgres is free to reject. That is
    exactly the shape of the bug the CASE guard exists to remove -- an
    `AND` whose second operand raises on a non-object column.
    """
    kind = expr[0]
    if kind in ("or", "and"):
        error = None
        outcomes = []
        for child in expr[1]:
            try:
                outcomes.append(evaluate(child, row, value, pair))
            except ValueError as exc:
                if error is None:
                    error = exc
        if error is not None:
            raise error
        return any(outcomes) if kind == "or" else all(outcomes)
    if kind == "typeof_object":
        return jsonb_typeof(coalesce_variants(row)) == "object"
    if kind == "each_text":
        # Postgres refuses a non-object here, and so does this fake.
        # The sweeper guards the call; a query that reached this
        # unguarded must FAIL, not answer "no rows".
        for _key, text in jsonb_each_text(coalesce_variants(row)):
            if evaluate(expr[1], row, value, text):
                return True
        return False
    if kind == "each_text_case":
        # The CASE guard: the function is only ever handed an object, so
        # this can never raise. `CASE` is documented to evaluate only the
        # subexpressions it needs, so modelling it as eager would be a
        # lie in the OTHER direction.
        for _key, text in jsonb_each_text(case_variants(row)):
            if evaluate(expr[1], row, value, text):
                return True
        return False
    if kind == "equal":
        text = render(row, expr[1])
        # SQL NULL: `NULL = x` is NULL, so the term is not true.
        return text is not None and text == value
    if kind == "like":
        text = render(row, expr[1])
        return text is not None and like_match("%" + value + "%", text)
    if kind == "position":
        # `coalesce(col, '')` turns NULL into the empty string, and
        # `position(x in '')` is 1 for an empty `x` and 0 otherwise --
        # which `x in ""` reproduces.
        text = render(row, expr[1])
        return value in ("" if text is None else text)
    if kind == "value_equal":
        # A JSON null value comes back from jsonb_each_text as SQL
        # NULL, and `NULL = x` is NULL -- not true, and not an error.
        return pair is not None and pair == value
    if kind == "value_position":
        return pair is not None and value in pair
    raise ValueError("unevaluated term %r" % (expr,))


def unescape_literal(text):
    """The string a literal denotes under `standard_conforming_strings = off`.

    With the setting OFF a backslash inside a string literal is an
    ESCAPE, so the very key this suite exists for would be mangled
    before the query ever compared it. Modelling that is what makes the
    sweeper's `SET standard_conforming_strings = on` load-bearing: a
    fake that ignored the setting would answer a question Postgres was
    never asked, and the sweeper could drop the `SET` with the whole
    suite still green.
    """
    simple = {"b": "\b", "f": "\f", "n": "\n", "r": "\r", "t": "\t", "\\": "\\"}
    out = []
    index = 0
    while index < len(text):
        char = text[index]
        if char != "\\":
            out.append(char)
            index += 1
            continue
        if index + 1 >= len(text):
            raise ValueError("a string literal ends with a dangling backslash")
        nxt = text[index + 1]
        if nxt in simple:
            out.append(simple[nxt])
            index += 2
            continue
        if nxt == "x":
            match = re.match(r"\\x([0-9A-Fa-f]{1,2})", text[index:])
            if match is None:
                raise ValueError("a bad \\x escape in a string literal")
            out.append(chr(int(match.group(1), 16)))
            index += match.end()
            continue
        if nxt == "u":
            match = re.match(r"\\u([0-9A-Fa-f]{4})", text[index:])
            if match is None:
                raise ValueError("a bad \\u escape in a string literal")
            out.append(chr(int(match.group(1), 16)))
            index += match.end()
            continue
        if nxt in "01234567":
            match = re.match(r"\\([0-7]{1,3})", text[index:])
            out.append(chr(int(match.group(1), 8)))
            index += match.end()
            continue
        out.append(nxt)
        index += 2
    return "".join(out)


def session_setting(sql, fixture):
    """The `standard_conforming_strings` the FIRST SELECT runs under.

    A `SET` only takes effect for the statements that FOLLOW it, so a
    `SET` placed after the `SELECT` does not protect it. When there is
    no `SET` before the `SELECT`, the server default applies -- and this
    fake's default is `off`, which is precisely the session an operator
    can have changed and the reason the sweeper pins the setting.
    """
    select = re.search(r"\bSELECT\b", sql, re.IGNORECASE)
    head = sql[: select.start()] if select is not None else sql
    match = re.search(
        r"SET\s+standard_conforming_strings\s*=\s*(\w+)", head, re.IGNORECASE
    )
    if match is not None:
        return match.group(1).lower()
    return str(fixture.get("server_standard_conforming_strings", "off")).lower()


def array_literals(array_text, conforming):
    """The `text[]` elements an `ARRAY[...]` literal denotes."""
    values = []
    for raw in re.findall(r"'((?:[^']|'')*)'", array_text):
        text = raw.replace("''", "'")
        if conforming != "on":
            text = unescape_literal(text)
        values.append(text)
    return values


def answer_query(sql, rows, fixture):
    """Evaluate the reference query against the fixture rows.

    Returns the sorted list of candidate values some row references.
    """
    alias_match = re.search(r"AS\s+(\w+)\s*\(\s*(\w+)\s*\)", sql, re.IGNORECASE)
    if alias_match is None:
        raise ValueError("no unnest alias in the reference query")
    alias, column = alias_match.group(1), alias_match.group(2)

    array_match = re.search(r"ARRAY\s*\[(.*?)\]\s*::\s*text\s*\[\]", sql, re.IGNORECASE | re.DOTALL)
    if array_match is None:
        raise ValueError("no ARRAY[...]::text[] of candidate values")
    values = array_literals(array_match.group(1), session_setting(sql, fixture))

    exists_match = re.search(r"\bEXISTS\s*\(", sql, re.IGNORECASE)
    if exists_match is None:
        raise ValueError("no EXISTS subquery in the reference query")
    open_index = exists_match.end() - 1
    body = sql[open_index + 1 : _matching_paren(sql, open_index)]

    where_matches = list(_scan_top_level(body, re.compile(r"\bWHERE\b", re.IGNORECASE)))
    if not where_matches:
        raise ValueError("no WHERE inside the EXISTS subquery")
    expr = parse_expr(body[where_matches[0].end() :], alias, column)

    referenced = []
    for value in values:
        for row in rows:
            if evaluate(expr, row, value):
                referenced.append(value)
                break
    return sorted(set(referenced))


def main(argv):
    fixture_path = os.environ["FAKE_DOCKER_FIXTURE"]
    log_path = os.environ["FAKE_DOCKER_LOG"]
    with open(fixture_path, encoding="utf-8") as handle:
        fixture = json.load(handle)

    args = argv[1:]
    if not args or args[0] != "exec":
        record(log_path, "OTHER", " ".join(args))
        return fail("only `docker exec` is faked, got %r" % (args[:1],))

    rest = args[1:]
    while rest and rest[0].startswith("-"):
        rest = rest[1:]
    if not rest:
        record(log_path, "OTHER", " ".join(args))
        return fail("no container in %r" % (args,))
    container = rest[0]
    command = rest[1:]

    # ── the listing ────────────────────────────────────────────────────
    if command[:2] == ["sh", "-c"]:
        script = command[2]
        if "mc ls --recursive" not in script:
            record(log_path, "OTHER", container, script)
            return fail("not a listing script")
        buckets_match = re.search(r"for\s+b\s+in\s+([^;]+);", script)
        if buckets_match is None:
            record(log_path, "OTHER", container, script)
            return fail("could not read the bucket list out of the listing script")
        buckets = buckets_match.group(1).split()
        record(log_path, "LS", container, " ".join(buckets))
        for bucket in buckets:
            for obj in fixture["objects"]:
                if obj["bucket"] != bucket:
                    continue
                # EXACTLY what `mc ls --recursive` prints, with the bucket
                # in front: the timestamp spans three fields, the size is
                # the fifth, STANDARD the sixth, the key is the rest.
                print(
                    "%s [%s UTC] %s STANDARD %s"
                    % (bucket, obj["modified"], obj["size"], obj["key"])
                )
        return 0

    # ── the reference query ────────────────────────────────────────────
    if command and command[0] == "psql":
        sql = sys.stdin.read()
        dbname = command[command.index("-d") + 1] if "-d" in command else ""
        alias_match = re.search(r"AS\s+(\w+)\s*\(\s*(\w+)\s*\)", sql, re.IGNORECASE)
        if alias_match is not None:
            mode = alias_match.group(2)
        elif COUNT_QUERY.search(sql) is not None:
            mode = "count"
        else:
            mode = "?"
        flat = " ".join(sql.split())
        record(log_path, "PSQL", container, mode, dbname, flat)
        record(log_path, "PSQL_ARGV", mode, " ".join(command))
        if mode in fixture.get("fail_psql", []):
            # An INJECTED failure. The call is recorded first, so the
            # test can still see that the sweeper ASKED -- what must not
            # happen is an ANSWER.
            #
            # Nothing is written at all: no stdout rows, and no stderr
            # diagnostic either. A silent non-zero exit is the harshest
            # shape a failure can take, and it is the one the sweeper's
            # `|| die` exists for. If that guard were ever weakened to
            # `|| true`, this is exactly what would be swallowed: an
            # empty answer that reads as "no row references this key",
            # which makes EVERY candidate an orphan.
            return 1
        # psql echoes a COMMAND TAG for every `SET` it runs unless it was
        # given `-q`. Modelling that is what makes `-q` load-bearing: a
        # fake that never emitted the tag would let the sweeper drop the
        # flag and leave the whole suite green, while a real run quietly
        # fed `SET` into the answer the sweeper parses.
        if "-q" not in command:
            for _ in SET_STATEMENT.finditer(sql):
                print("SET")
                record(log_path, "PSQL_TAG", mode, "SET")
        if mode == "count":
            answer = str(len(fixture["media"]))
            print(answer)
            record(log_path, "PSQL_OUT", mode, answer)
            return 0
        try:
            referenced = answer_query(sql, fixture["media"], fixture)
        except ValueError as exc:
            return fail(str(exc))
        for value in referenced:
            print(value)
            record(log_path, "PSQL_OUT", mode, value)
        return 0

    # ── the delete ─────────────────────────────────────────────────────
    if command and command[0] == "mc":
        target = command[-1]
        if "rm" not in command or not target.startswith("local/"):
            record(log_path, "OTHER", container, " ".join(command))
            return fail("not a remove I recognise: %r" % (command,))
        bucket, _, key = target[len("local/") :].partition("/")
        record(log_path, "RM", container, bucket, key)
        for entry in fixture.get("fail_deletes", []):
            if entry == [bucket, key]:
                return 1
        return 0

    record(log_path, "OTHER", container, " ".join(command))
    return fail("unrecognised command %r" % (command,))


if __name__ == "__main__":
    sys.exit(main(sys.argv))
'''


# ── Reading the sweeper's own output ────────────────────────────────────────

#: The per-object report row: `  <bucket> <key> <age>d  <reason>`.
REPORT_ROW = re.compile(r"^ {2}(\S+)\s+(\S+)\s+(\d+)d\s+(.*\S)\s*$")

#: A line of the printed orphan list: `    <bucket>/<key>  (<n>s old)`.
#:
#: MULTILINE, because it is scanned across the whole tail of the output
#: rather than line by line, and without it `^`/`$` would only ever match
#: the ends of the string -- so the list would parse as EMPTY and every
#: "is this an orphan?" assertion would silently pass.
ORPHAN_LINE = re.compile(r"^ {4}(\S+)\s+\((\d+)s old\)$", re.MULTILINE)

#: The script's own summary of what it decided.
MARKER = re.compile(r"^SWEEP_ORPHAN_MEDIA=(\w+)(.*)$", re.MULTILINE)

#: The three reasons the sweeper can give for a candidate.
REASON_KEY = "referenced by a media row"
REASON_BASENAME = "a media row names this basename"
REASON_ORPHAN = "no media row references it"


def parse_marker(stdout: str) -> dict[str, object]:
    """The `SWEEP_ORPHAN_MEDIA=...` line, as a dict of ints.

    Every assertion about counts goes through here rather than through a
    substring, so "the orphan count is 2" cannot be satisfied by the
    digits `2` appearing somewhere else in the output.
    """
    match = MARKER.search(stdout)
    if match is None:
        raise AssertionError(f"the sweep printed no summary marker:\n{stdout}")
    fields: dict[str, object] = {"mode": match.group(1)}
    for pair in match.group(2).split():
        name, _, value = pair.partition("=")
        fields[name] = int(value)
    return fields


def parse_orphan_list(stdout: str) -> list[str]:
    """The `bucket/key` entries under `the orphan list:`."""
    _, _, tail = stdout.partition("the orphan list:")
    return [m.group(1) for m in ORPHAN_LINE.finditer(tail)]


def parse_report_rows(stdout: str) -> dict[str, str]:
    """`key -> reason` for every candidate in the report table."""
    rows: dict[str, str] = {}
    for line in stdout.splitlines():
        match = REPORT_ROW.match(line)
        if match:
            rows[match.group(2)] = match.group(4)
    return rows


def parse_sql_array(sql: str) -> list[str]:
    """The elements of the `ARRAY[...]::text[]` literal in `sql`, un-doubled.

    Written here rather than reusing the fake's parser on purpose: this
    is the assertion that the SQL the sweeper SENT is well-formed, and a
    test that checked it with the same code that answered it would be
    checking the fake, not the query.

    An un-doubled quote inside a key splits one literal into two and
    leaves a dangling quote behind, which raises here -- so a malformed
    query fails the test instead of silently parsing into the wrong
    values.
    """
    match = re.search(r"ARRAY\s*\[(.*?)\]\s*::\s*text\s*\[\]", sql, re.IGNORECASE | re.DOTALL)
    if match is None:
        raise AssertionError(f"no ARRAY[...]::text[] in the query:\n{sql}")
    body = match.group(1)
    values: list[str] = []
    index = 0
    while index < len(body):
        if body[index] != "'":
            index += 1
            continue
        index += 1
        out: list[str] = []
        while True:
            if index >= len(body):
                raise AssertionError(
                    f"an unterminated string literal in the ARRAY -- the query is "
                    f"not well-formed:\n{sql}"
                )
            if body[index] == "'":
                if index + 1 < len(body) and body[index + 1] == "'":
                    out.append("'")
                    index += 2
                    continue
                index += 1
                break
            out.append(body[index])
            index += 1
        values.append("".join(out))
    return sorted(values)


# ── The harness ─────────────────────────────────────────────────────────────


class SweepTestCase(unittest.TestCase):
    """Runs the real sweeper against a fake `docker` and a fixture."""

    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory(prefix="sweep-orphan-media-")
        self.addCleanup(self._tmp.cleanup)
        self.root = Path(self._tmp.name)

        self.bin_dir = self.root / "bin"
        self.bin_dir.mkdir()
        self.docker = self.bin_dir / "docker"
        self.docker.write_text(FAKE_DOCKER_SOURCE, encoding="utf-8")
        self.docker.chmod(0o755)

        self.fixture_path = self.root / "fixture.json"
        self.log_path = self.root / "docker-calls.log"

    def write_fixture(
        self,
        *,
        objects: list[dict[str, str]] | None = None,
        rows: list[dict[str, object]] | None = None,
        fail_deletes: list[list[str]] | None = None,
        fail_psql: list[str] | None = None,
        server_standard_conforming_strings: str = "off",
    ) -> None:
        self.fixture_path.write_text(
            json.dumps(
                {
                    "objects": _fixture_objects() if objects is None else objects,
                    "media": FIXTURE_ROWS if rows is None else rows,
                    "fail_deletes": fail_deletes or [],
                    "fail_psql": fail_psql or [],
                    # The session default the fake models when the query
                    # does not pin the setting before its SELECT. `off` is
                    # exactly the session an operator can have changed, and
                    # it is what makes the sweeper's `SET` load-bearing: a
                    # fake that defaulted to `on` would let the sweeper drop
                    # the statement with the whole suite still green.
                    "server_standard_conforming_strings": server_standard_conforming_strings,
                }
            ),
            encoding="utf-8",
        )

    def env(self, **overrides: str) -> dict[str, str]:
        """A deliberately MINIMAL environment.

        Nothing is inherited except `PATH`, because a test that inherited
        the operator's shell could pick up a stray `GUSTALE_*` export and
        run against something it did not mean to. Everything the sweeper
        reads is named here, including the scratch database.
        """
        env = {
            "PATH": f"{self.bin_dir}{os.pathsep}{os.environ.get('PATH', '')}",
            "HOME": str(self.root),
            "TMPDIR": str(self.root),
            "LC_ALL": "C",
            "TZ": "UTC",
            "GUSTALE_LIVE_DB_ALLOW": "1",
            "GUSTALE_DB_NAME": SCRATCH_DB,
            "GUSTALE_DB_USER": SCRATCH_USER,
            "MINIO_CONTAINER": MINIO_CONTAINER,
            "PG_CONTAINER": PG_CONTAINER,
            "SWEEP_BUCKETS": BUCKETS,
            "ORPHAN_PREFIX": ORPHAN_PREFIX,
            "MIN_AGE_SECONDS": str(MIN_AGE_SECONDS),
            "FAKE_DOCKER_FIXTURE": str(self.fixture_path),
            "FAKE_DOCKER_LOG": str(self.log_path),
        }
        env.update(overrides)
        return env

    def run_sweep(self, *args: str, **env_overrides: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            ["bash", str(SWEEPER), *args],
            capture_output=True,
            text=True,
            env=self.env(**env_overrides),
            timeout=120,
            check=False,
        )

    def calls(self) -> list[list[str]]:
        if not self.log_path.exists():
            return []
        return [
            line.split("\t")
            for line in self.log_path.read_text(encoding="utf-8").splitlines()
            if line
        ]

    def calls_of(self, kind: str) -> list[list[str]]:
        return [call for call in self.calls() if call[0] == kind]

    def deletes(self) -> list[str]:
        """`bucket/key` for every `mc rm` the sweeper issued, in order."""
        return [f"{call[2]}/{call[3]}" for call in self.calls_of("RM")]

    def assert_ran(
        self, result: subprocess.CompletedProcess[str], *, expect_success: bool = True
    ) -> None:
        """The sweep must have actually REACHED the report.

        A suite that only asserts "the orphan is absent" would pass
        vacuously if the script had refused to run at all, so every test
        first proves the script ran and decided something.

        `expect_success` exists for the one run whose CORRECT outcome is a
        non-zero exit: a sweep whose delete failed must fail the run.
        """
        if expect_success:
            self.assertEqual(
                result.returncode,
                0,
                f"the sweep did not succeed:\n{result.stdout}\n{result.stderr}",
            )
        self.assertIn("=== the sweep report ===", result.stdout)
        self.assertEqual(len(self.calls_of("LS")), 1, "the listing was not fetched")
        self.assertEqual(
            [call[2] for call in self.calls_of("PSQL")],
            [PSQL_MODE_COUNT, PSQL_MODE_KEY, PSQL_MODE_NAME],
            "the sweep must ask the row count and BOTH reference queries: "
            "the full key and the basename",
        )

    def queries(self) -> dict[str, str]:
        """`mode -> the SQL the sweeper sent`, for the two REFERENCE queries.

        The fake records a PSQL call as six tab-separated fields:
        `PSQL`, container, mode, dbname, sql. Reading them by position is
        brittle, so they are read here once and nowhere else. The row
        count the sweeper also logs is deliberately excluded: it is a
        diagnostic, not one of the two questions the report is decided
        from, and folding it in would make every `set(queries)` assertion
        about the reference queries ambiguous.
        """
        return {
            call[2]: call[4]
            for call in self.calls_of("PSQL")
            if call[2] in (PSQL_MODE_KEY, PSQL_MODE_NAME)
        }

    def psql_argv(self) -> dict[str, str]:
        """`mode -> the argv psql was invoked with`, as the fake recorded it."""
        return {call[1]: call[2] for call in self.calls_of("PSQL_ARGV")}

    def answered(self, mode: str) -> list[str]:
        """The rows the fake printed for one query, in order."""
        return [call[2] for call in self.calls_of("PSQL_OUT") if call[1] == mode]

    def command_tags(self) -> list[str]:
        """Every psql COMMAND TAG the fake emitted -- empty when `-q` was passed."""
        return [call[2] for call in self.calls_of("PSQL_TAG")]

    def queried_databases(self) -> list[str]:
        """Every database name the sweeper asked `psql` for."""
        return [call[3] for call in self.calls_of("PSQL")]


class ReferenceResolutionTest(SweepTestCase):
    """Which candidate is an orphan, and which is not."""

    def test_a_key_in_storage_key_is_not_reported_as_an_orphan(self) -> None:
        self.write_fixture()
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertEqual(parse_report_rows(result.stdout)[KEY_STORAGE_KEY], REASON_KEY)
        self.assertNotIn(f"{PRIVATE_BUCKET}/{KEY_STORAGE_KEY}", parse_orphan_list(result.stdout))

        marker = parse_marker(result.stdout)
        self.assertEqual(marker["mode"], "report")
        self.assertEqual(marker["orphans"], len(EXPECTED_ORPHANS))
        self.assertEqual(marker["candidates"], EXPECTED_CANDIDATE_COUNT)
        self.assertEqual(marker["kept"], EXPECTED_KEPT_COUNT)

    def test_a_key_named_only_in_the_variants_map_is_not_reported_as_an_orphan(
        self,
    ) -> None:
        """The case a `storage_key`-only sweep deletes.

        The row's `storage_key` is a `dishes/` path, so the ONLY thing
        naming this object is the `variants` map. If the sweeper stopped
        reading that column, this object would land in the orphan list
        and `--delete` would remove a file a published dish serves.
        """
        self.write_fixture()
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertEqual(parse_report_rows(result.stdout)[KEY_VARIANTS_ONLY], REASON_KEY)
        self.assertNotIn(
            f"{PRIVATE_BUCKET}/{KEY_VARIANTS_ONLY}",
            parse_orphan_list(result.stdout),
            "an object named only in the variants map was treated as an orphan",
        )
        self.assertEqual(parse_orphan_list(result.stdout), EXPECTED_ORPHANS)

    def test_a_key_named_only_by_its_basename_is_not_reported_as_an_orphan(self) -> None:
        """The looser second query keeps an object the first cannot see.

        The row names a DIFFERENT path carrying the same basename, so the
        full-key query cannot match it and only the basename query can.
        The basename check is deliberately looser, so it can only ever
        keep MORE objects -- never fewer.
        """
        self.write_fixture()
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertEqual(
            parse_report_rows(result.stdout)[KEY_BASENAME_ONLY], REASON_BASENAME
        )
        self.assertNotIn(
            f"{PRIVATE_BUCKET}/{KEY_BASENAME_ONLY}", parse_orphan_list(result.stdout)
        )

    def test_a_key_carrying_a_like_metacharacter_is_not_reported_as_an_orphan(
        self,
    ) -> None:
        """A referenced key containing a backslash must still be kept.

        The reference queries ask whether a column CONTAINS a key. There
        are two ways to write that in SQL and they are not equivalent:
        `position(key in coalesce(col, '')) > 0` is a LITERAL substring
        search, while `col LIKE '%' || key || '%'` is a PATTERN search in
        which a backslash is the escape character. A key carrying a
        backslash therefore builds a pattern that does not match the very
        string it was built from -- `back\\slash` in a pattern means the
        literal text `backslash` -- so a REFERENCED object would be
        reported as unreferenced and `--delete` would remove a live file.

        A backslash is the character that tells the two implementations
        apart. An underscore would not: inside a LIKE pattern `_` matches
        any single character, so it can only ever make LIKE match TOO
        MUCH, which is the safe direction.

        The row references the key through `storage_key`, not through
        `variants`: `variants::text` is JSON, in which a backslash inside
        a string value is written DOUBLED, so a `variants` reference would
        be missed by `position()` too and the test would pass under both
        implementations for a reason that has nothing to do with the
        operator.

        The fixture also holds a genuine orphan, because the sweeper
        prints its per-object report table only when there is at least
        one orphan to list. Without it the table would be absent and the
        "which reason was this key given?" assertion could not be made.
        """
        self.write_fixture(
            objects=[
                {
                    "bucket": PRIVATE_BUCKET,
                    "key": KEY_LIKE_METACHARACTER,
                    "modified": _stamp(OLD_AGE),
                    "size": "64KiB",
                },
                {
                    "bucket": PRIVATE_BUCKET,
                    "key": KEY_ORPHAN,
                    "modified": _stamp(OLD_AGE),
                    "size": "64KiB",
                },
            ],
            rows=[ROW_LIKE_METACHARACTER],
        )
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertEqual(
            parse_report_rows(result.stdout)[KEY_LIKE_METACHARACTER],
            REASON_BASENAME,
            "a referenced key carrying a LIKE metacharacter was not recognised",
        )
        self.assertEqual(
            parse_orphan_list(result.stdout),
            [f"{PRIVATE_BUCKET}/{KEY_ORPHAN}"],
            "a referenced key carrying a LIKE metacharacter was reported as an orphan",
        )
        marker = parse_marker(result.stdout)
        self.assertEqual(marker["orphans"], 1)
        self.assertEqual(marker["kept"], 1)

        # The sweeper really did ask about this basename, so the fake
        # answered the question it was asked rather than one it invented.
        self.assertIn(BASENAME_LIKE_METACHARACTER, self.queries()[PSQL_MODE_NAME])

    def test_a_key_carrying_a_non_ascii_character_is_not_reported_as_an_orphan(
        self,
    ) -> None:
        """A referenced key containing a non-ASCII character must be kept.

        This pins the FAKE's fidelity, not the sweeper's logic: the
        reference query searches `variants::text`, so the answer depends
        on how the fake RENDERS that column. Postgres's `escape_json`
        escapes only the quote, the backslash, the five short escapes
        and any other byte below 0x20 -- every character from 0x20 up,
        including a multi-byte UTF-8 one, is emitted AS ITSELF. So a key
        carrying `é` is found by the literal `position()` search.

        A fake that rendered the column with `json.dumps` defaults would
        write that character as a `uXXXX` escape instead, and the search
        would miss it: the object would be reported as an orphan and
        `--delete` would remove a file a published dish is serving. That
        is the fake lying about what Postgres sends, and a test that lies
        about production behaviour is worse than no test at all.

        The reference is through `variants` and NOT through
        `storage_key`, which is plain text and would be rendered verbatim
        under either escaping -- a `storage_key` reference would pass
        under the old fake too and would prove nothing. The row's own
        `storage_key` names neither the key nor its basename, so the
        looser basename query cannot rescue it either.

        The fixture also holds a genuine orphan, because the sweeper
        prints its per-object report table only when there is at least
        one orphan to list.
        """
        self.write_fixture(
            objects=[
                {
                    "bucket": PRIVATE_BUCKET,
                    "key": KEY_NON_ASCII,
                    "modified": _stamp(OLD_AGE),
                    "size": "64KiB",
                },
                {
                    "bucket": PRIVATE_BUCKET,
                    "key": KEY_ORPHAN,
                    "modified": _stamp(OLD_AGE),
                    "size": "64KiB",
                },
            ],
            rows=[ROW_NON_ASCII],
        )
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertEqual(
            parse_report_rows(result.stdout)[KEY_NON_ASCII],
            REASON_KEY,
            "a referenced key carrying a non-ASCII character was not recognised",
        )
        self.assertEqual(
            parse_orphan_list(result.stdout),
            [f"{PRIVATE_BUCKET}/{KEY_ORPHAN}"],
            "a referenced key carrying a non-ASCII character was reported as an orphan",
        )
        marker = parse_marker(result.stdout)
        self.assertEqual(marker["orphans"], 1)
        self.assertEqual(marker["kept"], 1)

        # The sweeper really did ask about this key, unescaped, so the
        # fake answered the question it was asked rather than one it
        # invented.
        self.assertIn(KEY_NON_ASCII, self.queries()[PSQL_MODE_KEY])

    def test_a_key_referenced_only_inside_variants_by_a_backslash_value_is_not_reported_as_an_orphan(
        self,
    ) -> None:
        """The blind spot the JSONB-values check exists to close.

        `variants` is JSONB, and the reference query used to search the
        column RENDERED as text. In JSON text a backslash inside a
        string value is written DOUBLED, so a `variants` reference to a
        key carrying a backslash is not a literal substring of the
        rendered column -- `position()` misses it, and so does `LIKE`.
        The row really does reference the object, and the old query
        answered "nothing references this", which is the answer that
        DELETES a live object.

        The query now reads the JSONB VALUES with
        `jsonb_each_text(coalesce(m.variants, '{}'::jsonb))`, which
        yields each value with its escapes resolved -- one backslash --
        so the reference is found.

        The row's own `storage_key` names neither the key nor its
        basename, so the looser basename query cannot rescue it: this
        key is reachable ONLY through the JSONB values. The fixture
        also holds a genuine orphan, because the sweeper prints its
        per-object report table only when there is at least one orphan
        to list.
        """
        self.write_fixture(
            objects=[
                {
                    "bucket": PRIVATE_BUCKET,
                    "key": KEY_VARIANTS_BACKSLASH,
                    "modified": _stamp(OLD_AGE),
                    "size": "64KiB",
                },
                {
                    "bucket": PRIVATE_BUCKET,
                    "key": KEY_ORPHAN,
                    "modified": _stamp(OLD_AGE),
                    "size": "64KiB",
                },
            ],
            rows=[ROW_VARIANTS_BACKSLASH],
        )
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertEqual(
            parse_report_rows(result.stdout)[KEY_VARIANTS_BACKSLASH],
            REASON_KEY,
            "a key referenced only inside variants, by a value carrying a "
            "backslash, was not recognised",
        )
        self.assertEqual(
            parse_orphan_list(result.stdout),
            [f"{PRIVATE_BUCKET}/{KEY_ORPHAN}"],
            "a referenced backslash key was reported as an orphan",
        )
        marker = parse_marker(result.stdout)
        self.assertEqual(marker["orphans"], 1)
        self.assertEqual(marker["kept"], 1)

    def test_a_key_whose_backslash_basename_is_named_by_a_row_holding_a_different_path_is_not_reported_as_an_orphan(
        self,
    ) -> None:
        """The looser query must read the JSONB values too.

        The row names a DIFFERENT path carrying the same basename, so
        the full-key query cannot see it and only the basename query
        can -- and the basename carries a backslash, so the RENDERED
        column cannot show it either. The basename query is
        deliberately looser: it can only ever keep MORE objects, never
        fewer, so it must be the one that keeps this one.
        """
        self.write_fixture(
            objects=[
                {
                    "bucket": PRIVATE_BUCKET,
                    "key": KEY_BASENAME_BACKSLASH,
                    "modified": _stamp(OLD_AGE),
                    "size": "76KiB",
                },
                {
                    "bucket": PRIVATE_BUCKET,
                    "key": KEY_ORPHAN,
                    "modified": _stamp(OLD_AGE),
                    "size": "64KiB",
                },
            ],
            rows=[ROW_BASENAME_BACKSLASH],
        )
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertEqual(
            parse_report_rows(result.stdout)[KEY_BASENAME_BACKSLASH],
            REASON_BASENAME,
            "a backslash basename named by a row holding a different path "
            "was not recognised",
        )
        self.assertEqual(
            parse_orphan_list(result.stdout),
            [f"{PRIVATE_BUCKET}/{KEY_ORPHAN}"],
            "a referenced backslash basename was reported as an orphan",
        )
        marker = parse_marker(result.stdout)
        self.assertEqual(marker["orphans"], 1)
        self.assertEqual(marker["kept"], 1)

        # The sweeper really did ask about this basename.
        self.assertIn(BASENAME_BACKSLASH, self.queries()[PSQL_MODE_NAME])

    def _object(self, key: str, size: str = "64KiB") -> dict[str, str]:
        return {
            "bucket": PRIVATE_BUCKET,
            "key": key,
            "modified": _stamp(OLD_AGE),
            "size": size,
        }

    def test_a_non_string_variants_value_does_not_make_the_reference_query_fail(
        self,
    ) -> None:
        """A `variants` value that is not a string must not break the query.

        MEASURED AGAINST POSTGRES 18.1: `jsonb_each_text` does NOT raise
        on a value that is not a string -- a number, a boolean, an
        object and an array all come back as their rendered text, and a
        JSON null comes back as SQL NULL. So a map holding all of those
        must not stop the sweep, and the reference sitting next to them
        must still be found.

        This fixture discriminates ONE thing, on its own key: the JSONB
        term. The reference it carries has a backslash, which the
        rendered column hides, so dropping the JSONB term turns THIS key
        into an orphan and the failure names it. The shapes that need
        the RENDERED term -- an array, a scalar, a JSON null column --
        each have their own test below, so a red here cannot be
        mistaken for a red there.
        """
        self.write_fixture(
            objects=[self._object(KEY_NON_STRING_BACKSLASH), self._object(KEY_ORPHAN)],
            rows=[ROW_NON_STRING_VALUES],
        )
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertEqual(
            parse_report_rows(result.stdout)[KEY_NON_STRING_BACKSLASH],
            REASON_KEY,
            "a reference held next to non-string variants values was not found",
        )
        self.assertEqual(
            parse_orphan_list(result.stdout),
            [f"{PRIVATE_BUCKET}/{KEY_ORPHAN}"],
            "a referenced object was reported as an orphan",
        )
        marker = parse_marker(result.stdout)
        self.assertEqual(marker["orphans"], 1)
        self.assertEqual(marker["kept"], 1)

    def test_a_reference_held_by_an_array_variants_column_is_still_found(self) -> None:
        """The rendered term must survive the JSONB one.

        `jsonb_each_text` cannot read a column whose top-level value is
        an ARRAY -- Postgres answers `cannot call jsonb_each_text on a
        non-object` -- so for that shape the JSONB term reads nothing
        and the RENDERED term is the only thing keeping the object. Drop
        it and this key becomes an orphan, and `--delete` removes a live
        file.

        The guard matters as much as the term: the CASE inside the
        function call is what stops this row from raising, and a guard
        that relied on `AND` evaluation order would let the fake's
        order-independent `AND` raise here.
        """
        self.write_fixture(
            objects=[self._object(KEY_NON_OBJECT_VARIANTS), self._object(KEY_ORPHAN)],
            rows=[ROW_NON_OBJECT_VARIANTS],
        )
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertEqual(
            parse_report_rows(result.stdout)[KEY_NON_OBJECT_VARIANTS],
            REASON_KEY,
            "a reference held by an array variants column was not found",
        )
        self.assertEqual(
            parse_orphan_list(result.stdout),
            [f"{PRIVATE_BUCKET}/{KEY_ORPHAN}"],
            "a reference held by an array variants column was reported as an orphan",
        )
        marker = parse_marker(result.stdout)
        self.assertEqual(marker["orphans"], 1)
        self.assertEqual(marker["kept"], 1)

    def test_a_reference_held_by_a_scalar_variants_column_is_still_found(self) -> None:
        """A SCALAR `variants` column is searched by the rendered term too.

        A bare JSON string is not an object, so `jsonb_each_text` cannot
        read it -- but the RENDERED column holds it (with the quotes JSON
        puts around a string), so the rendered term finds it. Same
        property as the array, on a different shape, so a failure names
        which one broke.
        """
        self.write_fixture(
            objects=[self._object(KEY_SCALAR_VARIANTS), self._object(KEY_ORPHAN)],
            rows=[ROW_SCALAR_VARIANTS],
        )
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertEqual(
            parse_report_rows(result.stdout)[KEY_SCALAR_VARIANTS],
            REASON_KEY,
            "a reference held by a scalar variants column was not found",
        )
        self.assertEqual(
            parse_orphan_list(result.stdout),
            [f"{PRIVATE_BUCKET}/{KEY_ORPHAN}"],
            "a reference held by a scalar variants column was reported as an orphan",
        )

    def test_a_top_level_json_null_variants_column_does_not_break_the_query(self) -> None:
        """A column holding the JSON value `null` is not an SQL NULL.

        `coalesce` replaces only SQL NULL, so a JSON null reaches
        `jsonb_each_text` unless the guard handles it -- and
        `jsonb_typeof('null'::jsonb)` is `'null'`, so the CASE guard does.
        Python's `None` cannot represent both meanings, which is why the
        fake carries a separate sentinel for this case; without it this
        shape would be untestable.

        The row references its candidate through `storage_key`, so the
        sweep must reach its report, keep that key, and still list the
        genuine orphan -- the JSON null column names nothing and must
        neither raise nor invent a match.
        """
        self.write_fixture(
            objects=[self._object(KEY_JSON_NULL_COLUMN), self._object(KEY_ORPHAN)],
            rows=[ROW_JSON_NULL_VARIANTS],
        )
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertEqual(
            parse_report_rows(result.stdout)[KEY_JSON_NULL_COLUMN],
            REASON_KEY,
            "a reference held beside a JSON null variants column was not found",
        )
        self.assertEqual(
            parse_orphan_list(result.stdout),
            [f"{PRIVATE_BUCKET}/{KEY_ORPHAN}"],
            "a JSON null variants column changed which objects are orphans",
        )

    def test_a_key_carrying_a_single_quote_is_not_reported_as_an_orphan(self) -> None:
        """A quoted key must arrive intact, and the query must stay well-formed.

        The sweeper doubles a single quote inside a key -- the SQL
        escape -- so the key stays a VALUE and never becomes a fragment
        of SQL. Before the doubling existed a quote broke the query
        outright: the script died, which fails closed, but stops every
        sweep until someone repairs the data.

        Two things are asserted, because either alone would be satisfied
        by a query that is wrong in a different way: the sweep must find
        the reference (so the literal arrived intact), and the SQL it
        sent must parse back to exactly the candidate keys (so it is
        well-formed rather than merely lucky).
        """
        self.write_fixture(
            objects=[self._object(KEY_SINGLE_QUOTE), self._object(KEY_ORPHAN)],
            rows=[ROW_SINGLE_QUOTE],
        )
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertEqual(
            parse_report_rows(result.stdout)[KEY_SINGLE_QUOTE],
            REASON_KEY,
            "a referenced key carrying a single quote was not recognised",
        )
        self.assertEqual(
            parse_orphan_list(result.stdout),
            [f"{PRIVATE_BUCKET}/{KEY_ORPHAN}"],
            "a referenced key carrying a single quote was reported as an orphan",
        )

        # The query is WELL-FORMED: re-reading the ARRAY literal the
        # sweeper sent gives back exactly the candidate keys, with the
        # quote un-doubled. An un-doubled quote would split one literal
        # into two and hand the database a key the object does not have.
        queries = self.queries()
        self.assertEqual(
            parse_sql_array(queries[PSQL_MODE_KEY]),
            sorted([KEY_SINGLE_QUOTE, KEY_ORPHAN]),
        )
        self.assertEqual(
            parse_sql_array(queries[PSQL_MODE_NAME]),
            sorted([BASENAME_SINGLE_QUOTE, KEY_ORPHAN.split("/")[-1]]),
        )
        # And the doubling really is in the text the database was sent.
        self.assertIn("it''s-in-the-key.webp", queries[PSQL_MODE_KEY])

    def test_the_reference_query_reads_the_jsonb_values(self) -> None:
        """The question the sweeper ASKS must be the JSONB-values one.

        Asserted on what the fake recorded the sweeper sending, not on
        the script's own text: a query that still searched only the
        rendered column would produce a plausible-looking report, so
        the assertion is on the question rather than the answer.

        The guard is asserted as a SHAPE, not just as a name: a
        `jsonb_typeof` anywhere in the query would be satisfied by the
        `AND` guard this suite exists to remove, and Postgres does not
        promise to evaluate the operands of an `AND` left to right.
        """
        self.write_fixture()
        result = self.run_sweep()
        self.assert_ran(result)

        queries = self.queries()
        self.assertEqual(set(queries), {"key", "name"})
        for mode, sql in queries.items():
            self.assertIn(
                "jsonb_each_text",
                sql,
                f"the {mode} query never reads the JSONB values",
            )
            self.assertIn(
                "CASE WHEN jsonb_typeof(m.variants) = 'object'",
                sql,
                f"the {mode} query does not guard jsonb_each_text with a CASE",
            )
            self.assertNotIn(
                "AND EXISTS",
                sql,
                f"the {mode} query guards jsonb_each_text with an AND, whose "
                f"evaluation order Postgres does not promise",
            )

    def test_the_reference_query_does_not_carry_the_redundant_equality(self) -> None:
        """`position(k.key in v.value) > 0` already covers `v.value = k.key`.

        If the value EQUALS the key then the key is certainly a substring
        of it, and `position('' in x)` is 1 for an empty key too, so the
        equality added no case the substring search does not already
        cover. Asserted on the SQL the fake recorded, so a re-added
        equality is caught here rather than sitting in the query as
        decoration.
        """
        self.write_fixture()
        result = self.run_sweep()
        self.assert_ran(result)

        for mode, sql in self.queries().items():
            self.assertNotIn(
                "v.value =",
                sql,
                f"the {mode} query carries the redundant equality again",
            )
            self.assertIn("position(", sql)

    def test_the_reference_query_pins_standard_conforming_strings(self) -> None:
        """A backslash in a key must stay a literal in the SQL text.

        Under `standard_conforming_strings = off` a backslash inside a
        string literal is an ESCAPE, so the very key this change exists
        for would be mangled before the query ever compared it -- and
        the query would answer about a string the object does not have.
        The default is `on`, but it is a SESSION setting, so the sweeper
        sets it explicitly on every connection it makes.

        Three things are asserted, because the NAME alone would be
        satisfied by `SET standard_conforming_strings = off`, or by a
        comment that merely mentions it: the STATEMENT is really sent,
        its VALUE is `on`, and it comes BEFORE the `SELECT` it protects
        -- a `SET` placed after the query changes nothing about the
        query that was already sent.
        """
        self.write_fixture()
        result = self.run_sweep()
        self.assert_ran(result)

        for mode, sql in self.queries().items():
            statement = re.search(
                r"SET\s+standard_conforming_strings\s*=\s*(\w+)\s*;",
                sql,
                re.IGNORECASE,
            )
            if statement is None:
                self.fail(
                    f"the {mode} query sends no SET standard_conforming_strings statement"
                )
            self.assertEqual(
                statement.group(1).lower(),
                "on",
                f"the {mode} query pins the WRONG value for standard_conforming_strings",
            )
            select = re.search(r"\bSELECT\b", sql, re.IGNORECASE)
            if select is None:
                self.fail(f"the {mode} query has no SELECT at all")
            self.assertLess(
                statement.start(),
                select.start(),
                f"the {mode} query sets the session AFTER the SELECT it must protect",
            )

    def test_the_reference_queries_pass_quiet_to_psql(self) -> None:
        """`-q` keeps psql's command tags out of the answer the sweeper parses.

        Without it psql echoes a `SET` command tag for the statement the
        sweeper sends first, and that line lands in the very answer the
        sweeper greps for candidate keys. The fake emits the tag
        whenever `-q` is absent, so dropping the flag turns this test red
        instead of leaving the whole suite green.
        """
        self.write_fixture()
        result = self.run_sweep()
        self.assert_ran(result)

        argv = self.psql_argv()
        self.assertEqual(set(argv), {"count", "key", "name"})
        for mode, command in argv.items():
            self.assertIn(
                "-q",
                command.split(),
                f"the {mode} query was not run with -q",
            )
        self.assertEqual(
            self.command_tags(),
            [],
            "psql emitted a command tag into the answer the sweeper parses",
        )

    def test_the_sweep_logs_the_media_row_count(self) -> None:
        """A reference query that answers NOTHING must not read as "no references".

        Two readings are indistinguishable from the reference queries
        alone: "no row references any of these keys" and "there is no row
        to reference anything". They mean very different things to
        whoever reads the report, so the row count is logged alongside
        them.

        It is a LOG LINE and deliberately not a refusal: an empty `media`
        table legitimately means every candidate is an orphan, and
        refusing on it would make the sweeper unable to reclaim the one
        case it exists for. A FAILED query is the thing that must never
        be read as an answer, and that already refuses.
        """
        self.write_fixture()
        result = self.run_sweep()
        self.assert_ran(result)

        expected = str(len(FIXTURE_ROWS))
        self.assertIn(f"the media table holds {expected} row(s)", result.stdout)
        self.assertEqual(self.answered(PSQL_MODE_COUNT), [expected])

        # And an EMPTY table is a legitimate answer, not a refusal: the
        # sweep still reaches its report and still lists EVERY candidate
        # as an orphan, because nothing references any of them.
        self.log_path.unlink()
        self.write_fixture(rows=[])
        empty = self.run_sweep()
        self.assert_ran(empty)
        self.assertIn("the media table holds 0 row(s)", empty.stdout)
        self.assertEqual(
            parse_orphan_list(empty.stdout),
            [
                f"{PUBLIC_BUCKET}/{KEY_PUBLIC_ORPHAN}",
                f"{PRIVATE_BUCKET}/{KEY_BASENAME_ONLY}",
                f"{PRIVATE_BUCKET}/{KEY_STORAGE_KEY}",
                f"{PRIVATE_BUCKET}/{KEY_VARIANTS_ONLY}",
                f"{PRIVATE_BUCKET}/{KEY_ORPHAN}",
            ],
            "with no rows at all, every candidate must be an orphan",
        )

    def test_an_object_younger_than_the_cutoff_is_not_a_candidate(self) -> None:
        """An upload still being attached must never be a candidate.

        Asserted through the CANDIDATE count, not only through the orphan
        list: an object that is not a candidate is never even asked about,
        so it cannot appear in either list, and only the count proves the
        age filter ran at all.
        """
        self.write_fixture()
        result = self.run_sweep()
        self.assert_ran(result)

        rows = parse_report_rows(result.stdout)
        self.assertNotIn(KEY_TOO_YOUNG, rows)
        self.assertNotIn(f"{PRIVATE_BUCKET}/{KEY_TOO_YOUNG}", parse_orphan_list(result.stdout))
        self.assertEqual(parse_marker(result.stdout)["candidates"], EXPECTED_CANDIDATE_COUNT)

    def test_an_old_unreferenced_object_is_reported_as_an_orphan(self) -> None:
        self.write_fixture()
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertEqual(parse_report_rows(result.stdout)[KEY_ORPHAN], REASON_ORPHAN)
        self.assertEqual(parse_report_rows(result.stdout)[KEY_PUBLIC_ORPHAN], REASON_ORPHAN)
        self.assertEqual(parse_orphan_list(result.stdout), EXPECTED_ORPHANS)
        self.assertEqual(parse_marker(result.stdout)["orphans"], 2)

    def test_an_object_outside_the_orphan_prefix_is_never_a_candidate(self) -> None:
        """The sweep reclaims `unattached/` only.

        A `dishes/` object is the one a dish page serves directly, so it
        must not become a candidate however old it is.
        """
        self.write_fixture()
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertNotIn(KEY_OUTSIDE_PREFIX, parse_report_rows(result.stdout))
        self.assertEqual(parse_marker(result.stdout)["candidates"], EXPECTED_CANDIDATE_COUNT)

    def test_the_reference_query_asks_about_both_columns(self) -> None:
        """Both queries must read `storage_key` AND `variants`.

        This is what the fake recorded the sweeper ASKING the database --
        observable behaviour, not the script's own text. A query that
        read one column would still produce a plausible-looking report,
        so the assertion is on the question, not the answer.
        """
        self.write_fixture()
        result = self.run_sweep()
        self.assert_ran(result)

        queries = self.queries()
        self.assertEqual(set(queries), {"key", "name"})
        for mode, sql in queries.items():
            self.assertIn("m.storage_key", sql, f"the {mode} query never reads storage_key")
            self.assertIn("m.variants", sql, f"the {mode} query never reads variants")

    def test_the_sweep_reads_a_scratch_database_not_the_live_one(self) -> None:
        """The database the sweeper asked for is the one the harness named.

        The sweeper's own default is the live database name. The harness
        overrides it, and this proves the override actually reached the
        `psql` invocation -- a test that let the default through would be
        a test that names production.
        """
        self.write_fixture()
        result = self.run_sweep()
        self.assert_ran(result)

        for dbname in self.queried_databases():
            self.assertEqual(dbname, SCRATCH_DB)


class ModeTest(SweepTestCase):
    """Report is the default, and delete deletes exactly the report."""

    def test_the_default_mode_is_report_only_and_deletes_nothing(self) -> None:
        self.write_fixture()
        result = self.run_sweep()
        self.assert_ran(result)

        self.assertIn("REPORT-ONLY. Nothing was deleted.", result.stdout)
        marker = parse_marker(result.stdout)
        self.assertEqual(marker["mode"], "report")
        self.assertEqual(marker["orphans"], len(EXPECTED_ORPHANS))
        self.assertNotIn("deleted", marker, "a report run must not report a delete count")
        self.assertEqual(
            self.calls_of("RM"),
            [],
            "report mode issued an mc rm -- the default must never delete",
        )

    def test_an_explicit_report_run_deletes_nothing(self) -> None:
        self.write_fixture()
        result = self.run_sweep("--report")
        self.assert_ran(result)

        self.assertIn("REPORT-ONLY. Nothing was deleted.", result.stdout)
        self.assertEqual(parse_marker(result.stdout)["mode"], "report")
        self.assertEqual(self.calls_of("RM"), [])

    def test_delete_removes_exactly_what_the_report_listed(self) -> None:
        """`--delete` must delete the report's list, and nothing else.

        The two runs use the SAME fixture, so the report's list and the
        delete's list must be identical -- which is what "the delete is
        computed from the SAME listing as the report" means.
        """
        self.write_fixture()
        report = self.run_sweep()
        self.assert_ran(report)
        listed = parse_orphan_list(report.stdout)
        self.assertEqual(listed, EXPECTED_ORPHANS)
        self.assertEqual(self.calls_of("RM"), [])

        self.log_path.unlink()
        delete = self.run_sweep("--delete")
        self.assert_ran(delete)

        self.assertEqual(self.deletes(), listed)
        marker = parse_marker(delete.stdout)
        self.assertEqual(marker["mode"], "delete")
        # The two markers are NOT the same shape: report mode reports the
        # candidate count, delete mode reports what it removed. Pinning the
        # field set means a marker that quietly lost a field cannot pass.
        self.assertEqual(
            set(marker),
            {"mode", "orphans", "deleted", "failed", "kept"},
            f"the delete marker changed shape: {marker}",
        )
        self.assertEqual(marker["orphans"], len(EXPECTED_ORPHANS))
        self.assertEqual(marker["deleted"], len(EXPECTED_ORPHANS))
        self.assertEqual(marker["failed"], 0)
        self.assertEqual(marker["kept"], EXPECTED_KEPT_COUNT)

    def test_delete_never_removes_a_key_a_row_references(self) -> None:
        """No referenced key, young key or out-of-prefix key is ever removed."""
        self.write_fixture()
        result = self.run_sweep("--delete")
        self.assert_ran(result)

        removed = self.deletes()
        self.assertEqual(removed, EXPECTED_ORPHANS)
        for key in (
            KEY_STORAGE_KEY,
            KEY_VARIANTS_ONLY,
            KEY_BASENAME_ONLY,
            KEY_TOO_YOUNG,
            KEY_OUTSIDE_PREFIX,
        ):
            for target in removed:
                self.assertNotIn(
                    key,
                    target,
                    f"{key} was deleted, but it must never be a delete target",
                )


class RefusalTest(SweepTestCase):
    """The ways the sweep must refuse rather than guess."""

    def test_the_sweep_refuses_without_the_live_allow_variable(self) -> None:
        """No `GUSTALE_LIVE_DB_ALLOW=1` means no sweep at all.

        The point of the refusal is that it happens BEFORE anything is
        read, so the fake's log must stay empty: a refusal that still
        listed the bucket would not be a refusal.
        """
        self.write_fixture()
        env = self.env()
        del env["GUSTALE_LIVE_DB_ALLOW"]
        result = subprocess.run(
            ["bash", str(SWEEPER)],
            capture_output=True,
            text=True,
            env=env,
            timeout=120,
            check=False,
        )

        self.assertNotEqual(result.returncode, 0)
        self.assertIn("GUSTALE_LIVE_DB_ALLOW", result.stderr)
        self.assertEqual(self.calls(), [], "the sweep reached docker despite refusing")

    def test_an_empty_listing_is_refused_rather_than_read_as_an_empty_bucket(
        self,
    ) -> None:
        """An empty listing is a MinIO FAILURE, not an empty bucket.

        Reading it as "there is nothing to delete" would turn a transient
        listing failure into a clean exit that looks like a successful
        sweep. It must refuse, and it must not delete anything.
        """
        self.write_fixture(objects=[])
        result = self.run_sweep("--delete")

        self.assertNotEqual(result.returncode, 0)
        self.assertIn("EMPTY", result.stdout + result.stderr)
        self.assertEqual(self.calls_of("RM"), [])
        self.assertEqual(self.calls_of("PSQL"), [], "it asked the database about nothing")

    def test_a_failed_reference_query_refuses_and_deletes_nothing(self) -> None:
        """A FAILED reference query must never be read as "nothing references it".

        The sweeper asks the live `media` table which candidate keys a row
        still references, and it guards that question with
        `|| die "the reference query failed -- refusing to treat anything
        as an orphan"`. If that guard were ever weakened to `|| true`,
        the failed query would answer with NOTHING, every candidate would
        count as an orphan, and `--delete` would remove live objects a
        published dish is serving. Every other test in this file feeds the
        sweeper a query that SUCCEEDS, so none of them would notice.

        The fake is told to fail the FULL-KEY query and to leave the
        basename query alone: the sweeper dies on the first failure it
        sees, so failing both at once would prove nothing about which
        query was asked.
        """
        self.write_fixture(fail_psql=[PSQL_MODE_KEY])
        result = self.run_sweep("--delete")

        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(
            self.calls_of("RM"),
            [],
            "a failed reference query must delete nothing at all",
        )
        self.assertIsNone(
            MARKER.search(result.stdout),
            "the sweep printed a summary marker, so it reached a decision "
            "it had no answer to make",
        )
        self.assertIn("the reference query failed", result.stderr)
        # The fake recorded the call BEFORE failing, so the refusal is
        # about a query the sweeper really did ask. The row count runs
        # first and succeeds, so the log holds it too.
        self.assertEqual(
            [call[2] for call in self.calls_of("PSQL")],
            [PSQL_MODE_COUNT, PSQL_MODE_KEY],
        )

    def test_a_failed_basename_reference_query_refuses_and_deletes_nothing(
        self,
    ) -> None:
        """The SECOND reference query's guard must hold on its own.

        The basename query has its own `|| die`, and it is the one that
        keeps an object the full-key query cannot see. Failing only that
        one leaves the first query succeeding, so the sweep gets all the
        way to a decision with one answer missing -- which is precisely
        the shape in which a weakened guard would report a referenced
        object as an orphan and delete it.
        """
        self.write_fixture(fail_psql=[PSQL_MODE_NAME])
        result = self.run_sweep("--delete")

        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(
            self.calls_of("RM"),
            [],
            "a failed basename reference query must delete nothing at all",
        )
        self.assertIsNone(
            MARKER.search(result.stdout),
            "the sweep printed a summary marker, so it reached a decision "
            "it had no answer to make",
        )
        self.assertIn("the basename reference query failed", result.stderr)
        # The full-key query ran and succeeded first, so both calls are in
        # the log and the second one is the one that failed.
        self.assertEqual(
            [call[2] for call in self.calls_of("PSQL")],
            [PSQL_MODE_COUNT, PSQL_MODE_KEY, PSQL_MODE_NAME],
        )

    def test_an_unknown_argument_is_refused(self) -> None:
        self.write_fixture()
        result = self.run_sweep("--purge-everything")

        self.assertEqual(result.returncode, 2)
        self.assertIn("unknown argument", result.stderr)
        self.assertEqual(self.calls(), [])

    def test_a_failed_delete_is_reported_and_fails_the_run(self) -> None:
        """A delete that fails must not be counted as a success.

        The sweeper deletes objects one at a time, so a partial failure is
        possible. It has to surface it -- in the counts and in the exit
        code -- or a run that removed nothing would look like a run that
        removed everything.
        """
        self.write_fixture(fail_deletes=[[PRIVATE_BUCKET, KEY_ORPHAN]])
        result = self.run_sweep("--delete")
        self.assert_ran(result, expect_success=False)

        marker = parse_marker(result.stdout)
        self.assertEqual(marker["orphans"], len(EXPECTED_ORPHANS))
        self.assertEqual(marker["deleted"], len(EXPECTED_ORPHANS) - 1)
        self.assertEqual(marker["failed"], 1)
        self.assertIn("FAILED to delete", result.stdout)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(self.deletes(), EXPECTED_ORPHANS)


class HelpTextTest(SweepTestCase):
    """`--help` must print a help text a reader can actually act on."""

    def test_help_prints_the_usage_and_the_live_allow_requirement(self) -> None:
        """The help text IS the header comment, so it must not be truncated.

        The sweeper used to print its header with a FIXED line range
        (`sed -n '2,45p'`). The header grows every time the problem is
        explained better, and it grew past that range -- so `--help`
        printed a help text that stopped partway through and never
        reached the `# USAGE` section. A reader running `--help` was
        therefore never told the two things they must know: how to
        invoke the script, and that `GUSTALE_LIVE_DB_ALLOW=1` is
        required. It is now printed by RANGE -- from the line after the
        shebang up to the line before the first executable one -- and
        this test is what stops a short range being reintroduced.

        The opt-in is deliberately REMOVED from the environment here.
        A help text you cannot read without the opt-in is not much of a
        help text, and the script answers `--help` in its argument loop,
        before the `GUSTALE_LIVE_DB_ALLOW` check is ever reached.

        Nothing may be touched: `--help` must exit before it reaches
        `docker`, so the fake's log must stay empty. It must also exit
        ZERO -- a help text that reports failure is a help text nobody
        trusts.
        """
        self.write_fixture()
        env = self.env()
        del env["GUSTALE_LIVE_DB_ALLOW"]
        result = subprocess.run(
            ["bash", str(SWEEPER), "--help"],
            capture_output=True,
            text=True,
            env=env,
            timeout=120,
            check=False,
        )

        self.assertEqual(
            result.returncode,
            0,
            f"--help did not succeed:\n{result.stdout}\n{result.stderr}",
        )
        self.assertIn(
            "USAGE",
            result.stdout,
            "the help text never reached the usage section -- it is truncated",
        )
        self.assertIn(
            "GUSTALE_LIVE_DB_ALLOW=1",
            result.stdout,
            "the help text never said the sweep needs the per-invocation opt-in",
        )
        self.assertIn(
            "--delete",
            result.stdout,
            "the help text never named the flag that actually removes things",
        )
        self.assertIn(
            "REPORT ONLY",
            result.stdout,
            "the help text never said the default mode only reports",
        )
        self.assertEqual(
            self.calls(),
            [],
            "--help reached docker; it must print the header and stop",
        )
        self.assertIsNone(
            MARKER.search(result.stdout),
            "--help printed a summary marker, so it ran a sweep it must not run",
        )


if __name__ == "__main__":
    unittest.main(verbosity=2)
