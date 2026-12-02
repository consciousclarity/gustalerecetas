# Codex review: the live gate's BUNDLE binding kind -- what it found

**Reviewer:** OpenAI Codex CLI, via `ask_codex`, read-only mode.
**Date:** 2026-12-02
**Reviewed:** the proposed extension of `scripts/lib/live_declared_changes.py`
so that a data BUNDLE can be authorized in the declarations file alongside a
SQL MIGRATION.

Codex was asked to be adversarial about a safety-critical component: what
would let one kind of binding authorize the other's work?

## The problem

`scripts/live-declared-changes.txt` holds declarations in the form:

```
<64 lowercase hex chars> <bare lowercase sql identifier> <signed integer>
```

The first field is the SHA-256 of a migration FILE's raw bytes. A bundle is
DATA -- a YAML file -- and has no migration file, so it has no digest the
gate can bind to today. Adding a `bundle:<sha256>` line to the file would
be REFUSED by `parse_declarations`, and because that parser reads the WHOLE
file, one bundle line would poison the SQL gate for every other migration.

## What Codex found

### 1. The `bundle:` prefix is sound -- the two grammars are DISJOINT

A sha256 is 64 characters drawn from `[0-9a-f]`. The prefix contains a
colon, which is not in that alphabet. **No sequence of bytes can hash to a
digest that begins with `bundle:`**, so a migration's digest can never be
mistaken for a bundle's -- not even when the two digests are byte-for-byte
identical.

That last case is the one that matters. If the two kinds could be confused
when their digests are identical, they could be confused in an attack too.
So the central test uses the SAME digest on both sides.

### 2. The type distinction must live in the TYPE, not only in the lookup

A separate `BundleDeclaration` class that does **not** inherit from
`Declaration`, with the digest attribute named `bundle_sha256` (not
`sha256`), gives the strongest available guarantee:

* `declarations_for()` filters on `isinstance(d, Declaration)`, so a
  `BundleDeclaration` is never returned for a migration -- whatever its
  digest;
* `bundle_declarations_for()` filters on `isinstance(d,
  BundleDeclaration)`, so a `Declaration` is never returned for a bundle;
* a leftover `declaration.sha256` on a bundle object raises
  `AttributeError` instead of quietly returning the wrong digest.

`BundleDeclaration.sha256` exists as a derived property for convenience
(so digest-comparison code does not care which kind it holds), but **the
lookups never use it**.

### 3. A DIGEST-ONLY consumer would have accepted a bundle declaration as SQL coverage

`scripts/test-live-declared-changes.py` filtered `d.sha256 == sha` directly
against the parsed list. Such a filter matches a `BundleDeclaration` too,
because it also carries a 64-hex digest -- so a bundle declaration would
have satisfied a check that was supposed to prove a MIGRATION was declared.

Fixed: the test now goes through `declarations_for()`, which filters on the
type.

### 4. `int()` on an oversized digit string raises a bare `ValueError`

The parser called `int(delta_text)` after a regex check. Python's
integer-string conversion limit means a delta of 100 digits raised
`ValueError` -- not `DeclarationError` -- and so escaped the gate's
`DECLARATIONS_REFUSED` handling entirely, producing an unhandled traceback
instead of a clean refusal.

Fixed: the delta is range-checked at the parse, and the limit is the
32-bit signed integer the gate's own count check narrows to.

### 5. The gate PARSED THE DECLARATIONS FILE TWICE

The gate read the file once to print the declared deltas, and again -- in a
separate `python3` block -- to produce the machine-readable list the SQL
count check consumed. Two parses means the deltas the gate **prints** and
the deltas the gate **enforces** came from two separate reads of the same
file, and the printed ones are what a reviewer reads.

Fixed: the file is now parsed **exactly once**. The deltas are written to
the gate's declared-deltas file from that single parse, and the SQL check
reads that file. The file's shape is validated where it is written, not
re-derived.

### 6. The second parse had no refusal path at all

The second parse block had no `DECLARATIONS_REFUSED` handling. A malformed
line there would have produced a confusing failure much later, in the SQL
count check -- or, worse, an empty declaration list, which would refuse
everything (so it fails closed) but with a misleading message.

Fixed: with the second parse gone, there is no second place where the
file's contents can disagree with themselves.

## What this PR does

| Change | Why |
|---|---|
| `BundleDeclaration`, separate from `Declaration`, digest attribute named `bundle_sha256` | Codex 2 -- the type distinction IS the guarantee |
| `parse_all_declarations()` reads the file; `parse_declarations()` keeps its SQL-only meaning and **refuses** a bundle line | Codex 1 -- the SQL-only parser refusing a bundle line is what keeps the two apart |
| `declarations_for()` filters on `isinstance(d, Declaration)` | Codex 2, 3 |
| `bundle_declarations_for()` filters on `isinstance(d, BundleDeclaration)` | Codex 2 |
| Deltas range-checked at the parse | Codex 4 |
| The gate parses the file ONCE; the SQL check reads the written deltas | Codex 5, 6 |
| The test suite's digest-only filter replaced with `declarations_for()` | Codex 3 |

## The proofs

`scripts/test-bundle-declarations.py` (70 checks) and
`scripts/test-live-declared-changes.py` (170 checks, up from 165).

The claims they prove:

1. The two grammars are disjoint -- no string is both kinds.
2. With the **same digest** as both kinds, the SQL lookup sees only the SQL
   delta and the bundle lookup sees only the bundle delta -- in either file
   order.
3. A bundle-only declaration file authorizes **no** migration; a SQL-only
   declaration file authorizes **no** bundle.
4. The SQL-only parser **refuses** a bundle line, so one bundle line cannot
   poison the SQL gate for every other migration.
5. Every malformed bundle line is refused loudly -- never skipped -- and one
   malformed line poisons the whole file for both kinds (fail closed).
6. The checked-in declaration file parses to exactly the same SQL
   declarations, in the same order, with the same values, as before.
7. End to end against the real gate and the real test Postgres: a
   declaration file holding only a bundle line gives the SQL gate no
   declaration, the count check **refuses** the migration with the reason
   named, and the rows are rolled back.

## A seventh finding, found while verifying this PR

While proving the claims above against the real test Postgres, the
BEFORE-count snapshot turned out to be able to die in a way that made the
gate's count check a check that could not fail.

`jsonb_object_agg` over ZERO tables returns NULL, not an empty object.
`\gset` stores whatever the value is -- so the psql variable
`gus_counts` would hold the four characters `NULL`, and the check's call

```sql
SELECT pg_temp.gus_count_check(:'gus_counts');
```

would substitute an UNQUOTED `NULL` into the statement. That is a
**syntax error**, not a count check, and the gate failed with

```
ERROR:  syntax error at or near ":"
```

which named neither the database nor the cause.

The fix is two-sided:

1. the snapshot **COALESCES** the aggregate to an empty JSON object, so
   the variable always holds a JSON object; and
2. the check **REFUSES** an empty before-map, with the reason named --
   because a comparison against nothing passes everything.

After the fix the same case says:

```
ERROR:  the count check has no BEFORE counts: the database had no
countable public tables when the migration began. A check that counted
nothing checks nothing, so this is refused rather than passed.
```

This was reachable: the gate's OUTER snapshot already refuses an empty
database, but that refusal happens after the inner snapshot has been
composed -- so without the COALESCE the two disagreed about what an
empty database means, and the inner one won by crashing.

Section 12 of `scripts/test-live-declared-changes.py` (12 new checks)
proves all three cases against the real test Postgres: an empty database
is refused clearly and is NOT an opaque syntax error; a database with
tables still passes and reports the table count; and an undeclared
change is still caught.

## An eighth finding, found by running the gate for real

Rehearsing this PR's gate against a copy of live found a defect that no
unit test could see, because the two halves of the gate disagreed with
each other.

The gate writes the declared deltas to a file, and then checks that
file's SHAPE with awk, before the count check reads it. The writer
required a SIGNED delta (`+0`, `-3`); the writer emitted a BARE one
(`0`, `3`). So every migration with a declaration was refused with

```
FAILED: the declared deltas in '.../atlas_live_declared.txt' are
malformed.
```

which named neither the writer nor the checker -- the gate looked
broken rather than the two pieces of code looking broken.

The fix: the writer now emits the signed form, which is also the form
the gate already PRINTS (`DECLARED: dish_names +2`). One rule drives all
three -- the sign, then the digits.

The test that proves it (section 13, 2 checks) runs the REAL gate
script, end to end, against the REAL test Postgres, with a REAL SQL
declaration. The bug survived the earlier suite because section 11
re-implemented the declaration reading in Python instead of RUNNING THE
GATE, so the writer was never exercised.

The test's teeth were verified: with the writer fix reverted, section
13 fails with exactly the right message; with it restored, it passes.

## What this PR does NOT do

It does not authorize any bundle. There is no `bundle:<sha256>` line in
`scripts/live-declared-changes.txt`, and the importer that would consume
one is a separate PR. This PR only makes the KIND parseable, and proves
the kind cannot cross into the other kind's lane.
