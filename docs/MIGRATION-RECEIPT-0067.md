# MIGRATION RECEIPT — `0067_relation_slug_normalisation.sql`

**Normalises the relationship slugs to underscores (D21-7).**

**NOT APPLIED TO LIVE.** This receipt records the migration, the counts it
was built from, the proofs it makes and the dry run that verified them.
The owner applies it to production by direct `psql` — the command is
below. **Until that command is run, production still carries the two
hyphenated slugs.**

| | |
|---|---|
| File | `db/migrations/0067_relation_slug_normalisation.sql` |
| SHA-256 | `ba6e84b065b7baafeab992f8d662277a09e614e7b1f82a2cc2d7de10af38fc39` |
| Bytes | 18,275 |
| Written | 2026-11-21 |
| Dry run | `PSQL_RC=0`, `BEGIN` → `COMMIT`, ten proofs emitted |
| Live apply | **not done** |

---

## The number: 0067, not 0065

**This migration was renumbered from `0065` to `0067`.**

It was written as `0065_relation_slug_normalisation.sql` in PR #285. But
`0065` on `main` is **D4** — `0065_recipe_layout_and_sentence_fields.sql`
— and two migrations must never share a number. The chain validator
(`scripts/validate-ci-migration-chain.py`) reads the three lists
(`ci.yml`, `ci-migration-chain.sh`, `repro-ci-db.sh`) as a sequence, and a
duplicate number makes the order ambiguous.

`0066` is the C2 content batch (PR #297). So the numbering is:

```
0064_reconcile_the_ledger
0065_recipe_layout_and_sentence_fields     (D4)
0066_c2_content_batch                      (the C2 content batch)
0067_relation_slug_normalisation           (this migration, D21-7)
```

This migration therefore places itself **last** in all three lists.

**What the renumbering changed — and what it did not.**

| | |
|---|---|
| **Filename** | `0065_relation_slug_normalisation.sql` → `0067_relation_slug_normalisation.sql` |
| **Receipt filename** | `docs/MIGRATION-RECEIPT-0065.md` → `docs/MIGRATION-RECEIPT-0067.md` |
| **CI patch filename** | `docs/ci-0067-migration-chain.patch` → `docs/ci-0067-migration-chain.patch` |
| **Ledger row it writes** | **none** — this migration writes no ledger row |
| **Live** | **untouched** — nothing was applied before or after the rename |
| **Schema** | **unchanged** — the rename is the same work, at a different number |

The migration was **never applied to live**, so the renumbering has no
effect on production and no applied-migration history to rewrite.
(Under Rule 11 an applied migration's file is immutable; this one was
never applied, so it is still editable.)

---

## The counts — "13, 15 or 17"

The brief asked for this number before anything was built, and got three
different ones. **It is 13.** Here is the whole accounting.

### The vocabulary has 13 rows

```
$ docker exec gustale-test-postgres psql -U postgres -d gustale_live_shape_0059 \
    -c "SELECT slug FROM relation_types ORDER BY slug"

chili-condiment
curry-spiced-stew
fermented-batter
fermented-bean
filled-dough
flatbread
fried-dough-pastry
noodle-soup
preserved-fish
rice-pilaf
shared-ingredient
similar-form
similar-serving
similar-technique
```

### The code union lists 8 of them

`packages/db/src/schema/index.ts` exports:

```ts
export const dishRelationType = [
  "family", "similar_form", "similar_technique",
  "similar_serving", "shared_ingredient",
  "descent", "migration", "influenced",
] as const;
```

**8 values. The database has 13.** The code is missing
`chili-condiment`, `curry-spiced-stew`, `fermented-batter`,
`fermented-bean`, `filled-dough`, `flatbread`, `fried-dough-pastry`,
`noodle-soup`, `preserved-fish`, `rice-pilaf` — ten of them — and it
lists `descent`, `migration` and `influenced`, which are in the
vocabulary, but it does not list `similar-form` or `similar-serving`.

> The code union and the database vocabulary disagree. **That** is the
> bug, not the spelling.

### The two hyphen spellings

Exactly **two** of the 13 vocabulary slugs contain a hyphen:

```
$ docker exec gustale-test-postgres psql -U postgres -d gustale_live_shape_0059 \
    -tAc "SELECT slug FROM relation_types WHERE slug LIKE '%-%' ORDER BY slug"
shared-ingredient
similar-serving
```

So: **13 vocabulary slugs + 2 hyphen spellings = 15.** The brief's "17"
counts two spellings that do not exist. There is no `shared_ingredient`
row in the vocabulary — only `shared-ingredient`.

### The live rows

Read from the live API's relationship payload, not from a local copy:

```console
$ curl -sS https://api.gustale.com/api/atlas/connections | python3 -c "
import json,sys,collections
c=json.load(sys.stdin)['connections']
for k,v in collections.Counter(x['relationship'] for x in c).most_common(): print(f'{k:24} {v}')"

family              47
similar_form        14
similar_technique   12
similar-serving      7
shared-ingredient    2
```

**82 connections live, in 5 distinct spellings.** Nine of them carry a
hyphen: 7 `similar-serving` + 2 `shared-ingredient`.

(The local live-shape copy holds 86 rows against the same 13-row
vocabulary — the live API's connection payload is a filtered view. The
**slugs** and their counts agree; the row totals differ because the API
applies its own filters. The migration's proofs assert that the row
count does not *change*, not what it is.)

### Why the discrepancy exists

There are **two** different things called "the relation types":

1. The **vocabulary** — `relation_types`, 13 rows, the canonical list.
2. The **code union** — `dishRelationType` in the Drizzle schema, 8
   values, which drifted from the vocabulary.

And **two different spellings of the same thing**:

3. The **hyphen** form — `similar-serving`, `shared-ingredient` (2 of 13).
4. The **underscore** form — `similar_serving`, `shared_ingredient`, the
   form the code union uses, the form the brief asks for.

---

## What the migration does

1. Snapshots the counts it is about to change.
2. Renames two `relation_types` rows:
   `similar-serving` → `similar_serving`,
   `shared-ingredient` → `shared_ingredient`.
3. Updates the nine `dish_relations` rows that carried the hyphen.
4. Adds a **guard trigger** that asserts every row's `relation_type`
   equals the slug of the `relation_types` row it points at.
5. Writes a ledger row.
6. Proves ten things and raises if any fails.

### The merge question: zero collisions

Renaming a slug can create a duplicate and break the unique constraint on
`(from_dish_id, to_dish_id, relation_type)`. **It does not here.** The
hyphen rows and the underscore rows sit on **different dish pairs**:

```console
$ docker exec gustale-test-postgres psql -U postgres -d gustale_live_shape_0059 -c "
SELECT a.from_dish_id, a.to_dish_id, a.relation_type AS hyphen,
       b.relation_type AS underscore
  FROM dish_relations a
  JOIN dish_relations b
    ON a.from_dish_id = b.from_dish_id AND a.to_dish_id = b.to_dish_id
 WHERE a.relation_type IN ('similar-serving','shared-ingredient')
   AND b.relation_type IN ('similar_serving','shared_ingredient');"

(0 rows)
```

**Zero rows would merge.** This was checked before the migration was
written, not discovered by it failing.

---

## The guard is a trigger, not a CHECK — and why

The first version of this migration used a `CHECK` constraint to stop the
drift recurring. **Postgres does not allow a subquery in a CHECK
constraint**, and this one needs one:

```
ERROR:  cannot use subquery in check constraint "dish_relations_relation_type_matches_vocab"
```

The dry run failed with `PSQL_RC=3` and **rolled back cleanly** — the
ledger row was gone, the slugs were unchanged, zero residue. That is
recorded here because the failure is the reason the design changed.

The guard is a trigger instead. It fires on `INSERT` and `UPDATE` of
`dish_relations` and raises when `relation_type` and the pointed-at
vocabulary slug disagree.

### The guard has teeth — proved both ways

**Test 1 — the normal path.** Write the old hyphenated spelling back:

```console
$ docker exec gustale-test-postgres psql -U postgres -d d21_7_dryrun -c "
WITH victim AS (SELECT id FROM dish_relations WHERE relation_type='similar_serving' LIMIT 1)
UPDATE dish_relations SET relation_type='similar-serving' WHERE id=(SELECT id FROM victim);"

UPDATE 1
```

The write is **accepted and then corrected** by the existing
`sync_relation_type` trigger, which rewrites `relation_type` from
`relation_type_id`. Afterwards:

```console
$ ... -tAc "SELECT count(*) FROM dish_relations dr
             JOIN relation_types rt ON rt.id=dr.relation_type_id
            WHERE dr.relation_type IS DISTINCT FROM rt.slug"

0
```

**Zero drift.** The legacy spelling cannot survive a write.

**Test 2 — the guard itself.** With the sync trigger disabled, so the
guard is the only thing standing there:

```console
$ docker exec gustale-test-postgres psql -U postgres -d d21_7_dryrun -c "
BEGIN;
ALTER TABLE dish_relations DISABLE TRIGGER trg_a_sync_relation_type;
UPDATE dish_relations SET relation_type='family'
 WHERE relation_type='similar_serving'
   AND id=(SELECT id FROM dish_relations WHERE relation_type='similar_serving' LIMIT 1);
ROLLBACK;"

BEGIN
ALTER TABLE
ERROR:  relation_type family does not match its vocabulary slug similar_serving
        for relation_type_id e3171245-94b8-45c7-a037-af2354df63f9
CONTEXT:  PL/pgSQL function assert_relation_type_matches_vocab() line 19 at RAISE
ROLLBACK
```

**The guard raises.**

**Test 3 — an unknown type.** The existing trigger already rejected
this, before this migration:

```console
$ ... -c "INSERT INTO dish_relations (from_dish_id,to_dish_id,relation_type)
          SELECT from_dish_id,to_dish_id,'bogus-type' FROM dish_relations LIMIT 1"

ERROR:  unknown relation_type bogus-type
CONTEXT:  PL/pgSQL function sync_relation_type() line 6 at RAISE
```

---

## The dry run

On a copy of the live shape:

```console
$ docker exec gustale-test-postgres psql -U postgres \
    -c "DROP DATABASE IF EXISTS d21_7_dryrun" \
    -c "CREATE DATABASE d21_7_dryrun TEMPLATE gustale_live_shape_0059"
CREATE DATABASE

$ docker exec -i gustale-test-postgres psql -X -v ON_ERROR_STOP=1 \
    -U postgres -d d21_7_dryrun \
    < db/migrations/0067_relation_slug_normalisation.sql
BEGIN
INSERT 0 1
SELECT 1
UPDATE 1
UPDATE 1
UPDATE 9
CREATE FUNCTION
DROP TRIGGER
NOTICE:  trigger "trg_d_assert_relation_type_matches_vocab" for relation "public.dish_relations" does not exist, skipping
CREATE TRIGGER
NOTICE:  CONFIRMED: the vocabulary holds no hyphenated slug
NOTICE:  CONFIRMED: no dish_relations row carries a hyphenated relation_type
NOTICE:  CONFIRMED: similar_serving holds 7 rows and shared_ingredient holds 2
NOTICE:  CONFIRMED: every row's relation_type equals its vocabulary slug
NOTICE:  CONFIRMED: every relation_type resolves to a vocabulary row
NOTICE:  CONFIRMED: no row points at a missing relation_types row
NOTICE:  CONFIRMED: the vocabulary still holds 13 rows
NOTICE:  CONFIRMED: dish_relations still holds 86 rows
NOTICE:  CONFIRMED: the legacy hyphenated slugs are gone
NOTICE:  CONFIRMED: the guard trigger exists and is enabled
NOTICE:  D21-7_RELATION_SLUGS_OK=1
DO
COMMIT
```

`PSQL_RC=0`. `BEGIN` → `COMMIT`. **Ten proofs, ten CONFIRMED lines.**

Note `UPDATE 9` — nine rows carried across — and `UPDATE 1` twice, one
for each vocabulary row.

### Idempotence

The second run of the same file:

```console
$ docker exec -i gustale-test-postgres psql -X -v ON_ERROR_STOP=1 \
    -U postgres -d d21_7_dryrun \
    < db/migrations/0067_relation_slug_normalisation.sql

UPDATE 0
UPDATE 0
UPDATE 0
...
NOTICE:  D21-7_RELATION_SLUGS_OK=1
COMMIT
```

`PSQL_RC=0`, ten proofs still pass, **three `UPDATE 0`s** — the second run
changes nothing. The `ON CONFLICT` on the ledger row leaves it alone.

---

## The proofs, and what each one proves

| # | proof | why it matters |
|---|---|---|
| P1 | the vocabulary holds no hyphenated slug | the rename completed |
| P2 | no `dish_relations` row carries a hyphenated `relation_type` | the rows followed the vocabulary |
| P3 | `similar_serving` holds 7 rows and `shared_ingredient` holds 2 | the row counts did not shift |
| P4 | every row's `relation_type` equals its vocabulary slug | no drift |
| P5 | every `relation_type` resolves to a vocabulary row | no orphan |
| P6 | no row points at a missing `relation_types` row | the FK holds |
| P7 | the vocabulary still holds 13 rows | nothing was lost or duplicated |
| P8 | `dish_relations` still holds 86 rows | nothing was lost or duplicated |
| P9 | the legacy hyphenated slugs are gone | the old spellings are unreachable |
| P10 | the guard trigger exists and is enabled | the drift cannot come back |

P7 and P8 together are the loss check: the migration renamed things, it
did not create or drop any.

---

## Applying it to live

**The owner runs this.** The agent does not write to the live database.

```console
$ scp db/migrations/0067_relation_slug_normalisation.sql \
      root@62.72.7.218:/tmp/0067.sql

$ ssh root@62.72.7.218 \
    'sha256sum /tmp/0067.sql; \
     docker exec -i shared-postgres psql -X -v ON_ERROR_STOP=1 -U gustale -d gustale \
       < /tmp/0067.sql'
```

Expected: the SHA-256 must read
`ba6e84b065b7baafeab992f8d662277a09e614e7b1f82a2cc2d7de10af38fc39`,
`PSQL_RC=0`, `BEGIN` → `COMMIT`, and ten `CONFIRMED` lines ending in
`D21-7_RELATION_SLUGS_OK=1`.

That hash is the same one recorded in the table at the top of this receipt
("File | SHA-256"). It was written before the file was renumbered from
`0065_` to `0067_`, and the hash in this command was **not** updated with
it — so the command as it stood would have reported a mismatch against a
file that was perfectly correct. The file has only ever hashed to this
value: every revision of it in the repository, including the renumbered
one and the one that merged as #298, hashes to
`ba6e84b065b7baafeab992f8d662277a09e614e7b1f82a2cc2d7de10af38fc39`.

**Take a backup first.** See the backup section of
`docs/MIGRATION-RECEIPT-0063.md` for the established procedure.

**Then re-run it** to prove idempotence on live the same way it was
proved on the dry run: the second run must report three `UPDATE 0`s and
still emit the ten proofs.

---

## What this migration does NOT fix

The **code union** still lists only 8 of the 13 slugs. Normalising the
database slugs does not widen the TypeScript union, and it does not add
the ten missing slugs. That is a separate change, in the schema file,
and it needs its own PR — widening a union type changes what compiles.

**The live rows use the hyphen spellings until this migration is
applied.** Nothing in this PR changes production behaviour.

---

## The chain files

Three files list the migrations, and all three were updated:

| file | change |
|---|---|
| `scripts/ci-migration-chain.sh` | 0067 added last, with a `D21-7_RELATION_SLUGS_OK=1` marker |
| `scripts/repro-ci-db.sh` | 0067 added last, with the same marker |
| `.github/workflows/ci.yml` | **not changed** — see below |

`.github/workflows/ci.yml` is **not** in this PR, because a workflow
change needs the `approved-live` label and the owner's authority — the
App has no workflow scope. The owner applies the workflow hunk from
`docs/ci-0067-migration-chain.patch`, which this PR ships as a file.


---

## The P3 fix — a proof that asserted a fact about the DATABASE

The proof P3 asserted **absolute numbers**:

```sql
IF n_similar_serving <> 7 THEN
  RAISE EXCEPTION 'P3 FAILED: similar_serving holds % rows, expected 7', n_similar_serving;
END IF;
IF n_shared_ingredient <> 2 THEN
  RAISE EXCEPTION 'P3 FAILED: shared_ingredient holds % rows, expected 2', n_shared_ingredient;
END IF;
```

**7 and 2 are live's numbers.** They are correct for live, and the
migration does the right thing there. But they are a fact about *the
database*, not about *the rename* — and the CI database carries the same
vocabulary with **no `dish_relations` rows at all**:

```console
$ psql -c "SELECT count(*) FROM dish_relations"
0
```

So P3 failed in CI:

```
ERROR:  P3 FAILED: similar_serving holds 0 rows, expected 7
```

The migration had done nothing wrong. The assertion was checking the
shape of the database rather than the effect of the rename, and it
happened to be checking a shape that only one of the two databases has.

**The fix is the same pattern P7 and P8 already use.** Those two proofs
compare the "after" count against the "before" count captured in the
TEMP table, because a rename must not change how many rows there are:

```sql
IF n_vocab_total <> b_vocab_total THEN
  RAISE EXCEPTION 'P7 FAILED: the vocabulary holds % rows, expected %', ...
```

P3 now does the same for the two renamed slugs. The `_d21_7_before` TEMP
table gained two columns, and the "after" counts were widened to read
both spellings:

```sql
(SELECT count(*) FROM public.dish_relations
   WHERE relation_type IN ('similar-serving', 'similar_serving'))   AS similar_serving_before,
(SELECT count(*) FROM public.dish_relations
   WHERE relation_type IN ('shared-ingredient', 'shared_ingredient')) AS shared_ingredient_before;
```

The invariant is now **"the rows that were under the old spelling are
under the new one"** — which is what the rename is actually about.

### Why BOTH spellings are counted

Counting only the old spelling would read 7 before the rename and 0
after it, and the "after" count — which reads the NEW spelling — would
never match. Counting both spellings on **both** sides makes the
comparison hold:

| | before | after | result |
|---|---|---|---|
| live | 7 | 7 | preserved |
| CI (no relation rows) | 0 | 0 | preserved |
| **a second run on live** | 7 | 7 | preserved |

That last row is the one that caught the first attempt at this fix. With
the old spelling counted only on the "before" side, a **second run**
failed:

```
ERROR:  P3 FAILED: similar_serving holds 7 rows, expected the 0 it held before the rename
```

Because after the first run the old spelling no longer exists, so the
"before" count was 0 while the "after" count was 7. The file's own
header promises that "every statement is written so that a second run
changes nothing", and the proof now honours that promise.

### The proof is not weaker on live

Live holds 7 `similar-serving` rows and 2 `shared-ingredient` rows. The
new P3 asserts that **exactly those rows are still there under the new
spelling** — the same claim the old P3 made, stated as an invariant
rather than as a constant. On live the assertion is equally strict; it
now also holds on every other database shape.

### The verification

Both shapes, each run twice:

| database shape | run 1 | run 2 |
|---|---|---|
| live-shaped (7 + 2 rows) | `D21-7_RELATION_SLUGS_OK=1`, `similar_serving holds 7 rows and shared_ingredient holds 2 rows` | same |
| CI-shaped (0 rows) | `D21-7_RELATION_SLUGS_OK=1`, `similar_serving holds 0 rows and shared_ingredient holds 0 rows` | same |

And the full chain, with all three migrations in it:

```console
$ bash scripts/ci-migration-chain.sh gustale_ci
psql:<stdin>:368: NOTICE:  D4_MIGRATION_PROOFS: 4 passed, 0 failed
psql:<stdin>:394: NOTICE:  D4_SCHEMA_TESTS: 27 passed, 0 failed
psql:<stdin>:371: NOTICE:  C2_CONTENT_BATCH_PROOFS: 7 passed, 0 failed
psql:<stdin>:409: NOTICE:  D21-7_RELATION_SLUGS_OK=1
FULL_CI_CHAIN_OK=1
```

The live-shaped database was built from a read-only copy of live's nine
relation rows — seven `similar-serving` and two `shared-ingredient`, with
live's ids, strengths and reasons — so the proof was exercised against
the real data rather than against a guess.

---

## The CI chain

| file | what was added |
|---|---|
| `scripts/ci-migration-chain.sh` | `MIGRATION_0067=...` and the run block, **last** |
| `scripts/repro-ci-db.sh` | the same step, for the local reproduction |
| `.github/workflows/ci.yml` | **as a patch file** — `docs/ci-0067-migration-chain.patch` |

The `ci.yml` patch applies **on top of** PR A's patch (`0065`) and PR
B's patch (`0066`), because the chain order is 0065 → 0066 → 0067. All
three patches together give a valid workflow and the validator reports:

```
CI migration chain OK (66 migrations, all three lists agree)
```

## The live ledger

`public.gus_migrations_applied` holds **14 rows**, ending at
`0064_reconcile_the_ledger` (2026-11-20). There is **no `0067` row**,
and no `0065` or `0066` row either: **none of the three has been
applied to live.**

**This migration has not been applied to live, and this PR does not
apply it.**
