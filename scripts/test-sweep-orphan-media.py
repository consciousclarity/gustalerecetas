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
        variants = row.get("variants")
        if variants is None:
            return None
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


def answer_query(sql, rows):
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
    values = [
        raw.replace("''", "'")
        for raw in re.findall(r"'((?:[^']|'')*)'", array_match.group(1))
    ]

    exists_match = re.search(r"EXISTS\s*\((.*)\)", sql, re.IGNORECASE | re.DOTALL)
    if exists_match is None:
        raise ValueError("no EXISTS subquery in the reference query")
    where_match = re.search(r"\bWHERE\b(.*)", exists_match.group(1), re.IGNORECASE | re.DOTALL)
    if where_match is None:
        raise ValueError("no WHERE inside the EXISTS subquery")

    terms = re.split(r"\s+OR\s+", where_match.group(1), flags=re.IGNORECASE)
    parsed = []
    for raw_term in terms:
        term = " ".join(raw_term.split()).rstrip(";").strip()
        if not term:
            continue
        equal = EQUAL_TERM.match(term)
        like = LIKE_TERM.match(term) if equal is None else None
        position = (
            POSITION_TERM.match(term) if equal is None and like is None else None
        )
        if equal is not None:
            kind, column_name = "equal", "storage_key"
            term_alias, term_column = equal.group(1), equal.group(2)
        elif like is not None:
            kind, column_name = "like", like.group(1).lower()
            term_alias, term_column = like.group(2), like.group(3)
        elif position is not None:
            kind, column_name = "position", position.group(3).lower()
            term_alias, term_column = position.group(1), position.group(2)
        else:
            raise ValueError("unrecognised WHERE term: %r" % term)
        if (term_alias, term_column) != (alias, column):
            raise ValueError(
                "term references %s.%s but the array alias is %s(%s)"
                % (term_alias, term_column, alias, column)
            )
        parsed.append((kind, column_name))

    referenced = []
    for value in values:
        hit = False
        for kind, column_name in parsed:
            for row in rows:
                text = render(row, column_name)
                if kind == "position":
                    # `coalesce(col, '')` turns NULL into the empty
                    # string, and `position(x in '')` is 1 for an empty
                    # `x` and 0 otherwise -- which `x in ""` reproduces.
                    if value in ("" if text is None else text):
                        hit = True
                elif text is None:
                    # SQL NULL: `NULL = x` and `NULL LIKE p` are NULL,
                    # so the term is not true.
                    continue
                elif kind == "equal" and text == value:
                    hit = True
                elif kind == "like" and like_match("%" + value + "%", text):
                    hit = True
                if hit:
                    break
            if hit:
                break
        if hit:
            referenced.append(value)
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
        mode = alias_match.group(2) if alias_match else "?"
        flat = " ".join(sql.split())
        record(log_path, "PSQL", container, mode, dbname, flat)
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
        try:
            referenced = answer_query(sql, fixture["media"])
        except ValueError as exc:
            return fail(str(exc))
        for value in referenced:
            print(value)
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
    ) -> None:
        self.fixture_path.write_text(
            json.dumps(
                {
                    "objects": _fixture_objects() if objects is None else objects,
                    "media": FIXTURE_ROWS if rows is None else rows,
                    "fail_deletes": fail_deletes or [],
                    "fail_psql": fail_psql or [],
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
            len(self.calls_of("PSQL")),
            2,
            "the sweep must ask BOTH reference queries: the full key and the basename",
        )

    def queries(self) -> dict[str, str]:
        """`mode -> the SQL the sweeper sent`, from the fake's own log.

        The fake records a PSQL call as six tab-separated fields:
        `PSQL`, container, mode, dbname, sql. Reading them by position is
        brittle, so they are read here once and nowhere else.
        """
        return {call[2]: call[4] for call in self.calls_of("PSQL")}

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
        # about a query the sweeper really did ask.
        self.assertEqual([call[2] for call in self.calls_of("PSQL")], [PSQL_MODE_KEY])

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
            [PSQL_MODE_KEY, PSQL_MODE_NAME],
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
