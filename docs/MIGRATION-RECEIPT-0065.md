# MIGRATION RECEIPT — `0065_recipe_layout_and_sentence_fields.sql`

**The D4 migration: the recipe layout column and the widened
`recipe_sentences.field` vocabulary.**

**APPLIED TO LIVE — 2026-11-22 (WITA).** The migration was applied to
the live production database (`gustale` on `shared-postgres`) by direct
`psql`, with `-v ON_ERROR_STOP=1`.

`PSQL_RC=0` and the migration's own four proofs were emitted:
`D4_MIGRATION_PROOFS: 4 passed, 0 failed`. The backup, the dry-run, the
independent verification and the idempotence proof are all below.

**The migration does not write its own ledger row** — the owner supplies
it, and the row was written separately, in its own transaction, after the
apply. It is recorded in `public.gus_migrations_applied` as
`0065_recipe_layout_and_sentence_fields`.

**This migration is now FROZEN** — Rule 11. The file as applied is
byte-identical to the file in the repository at `main` (`de06bb7`).

---

## What it does

| object | before | after |
|---|---|---|
| `recipes.recipe_layout` | **absent** | `jsonb`, nullable |
| `recipe_sentences.field` CHECK | `CHECK (field IN ('step','note','intro'))` | `CHECK (field IN ('step','note','intro','precondition','key_moment','failure','variation','keeping','evidence'))` — **nine** values |
| `dishes.description_sentences` | **present** — 313 rows, created by `0025` | **unchanged — this migration does not touch it** |

### On `description_sentences`

An earlier version of the handoff listed `dishes.description_sentences` as
a `0065` artifact. **That was wrong, and this receipt corrects it.**
`0065` does not mention `description_sentences` at all — `grep` over the
applied file returns nothing.

**Corrected 2026-11-23.** An earlier version of this section said the
Atlas-era migrations "were never applied to live", and that
`description_sentences` was therefore "a pre-existing condition of live,
unchanged by `0065`". **Both halves of that were wrong.** The live
evidence:

```
ledger | 0052_recipes_schema  | 2026-11-08 00:00:00+00
ledger | 0065_recipe_layout_and_sentence_fields | 2026-11-22 12:12:00+00
ledger | 0066_c2_content_batch | 2026-11-22 13:52:00+00
rows   | description_sentences rows | 313
```

- **`0052_recipes_schema` WAS applied to live**, on **2026-11-08**. The
  ledger read-back further down in this receipt already says so — this
  sentence contradicted the receipt's own evidence.
- **`description_sentences` EXISTS on live**, with 313 rows. It is not
  absent.
- **`0052` did not create it.** `0052_recipes_schema.sql` only *mentions*
  `description_sentences` in order to leave it untouched: "which stays
  untouched -- the Atlas dish pages". The table was created by
  **`0025_adr002_description_sentences.sql`**, whose live shape matches
  the file exactly (`field` as an enum, `source_sentence_id`,
  `anchor_status`).
- **The Atlas-era migrations are not recorded in `public.gus_migrations_applied`.**
  That ledger records the GUS chain only. `0024`, `0025` and `0033` are
  absent from it — so their absence from the ledger is **not** evidence
  that they were never applied. The table and its 313 rows are the
  evidence that `0025` was.

So the correct statement is: `description_sentences` **is** present on live,
it was created by `0025`, `0065` did not touch it, and `0066` — applied
later, on 2026-11-22 — **updated** it. `0065` is not part of its history
and does not need to be.

*Found by the owner, 2026-11-23: "It says 0052_recipes_schema was never
applied to live, but your own ledger read-back lists 0052 on 2026-11-08,
and 0066 just updated description_sentences on live."*

---

## 1. The backup

`gustale-backup.service` was started and confirmed `SUCCESS` before
anything was written.

```
Result=success
ExecMainStatus=0
InactiveExitTimestamp=Sun 2026-11-22 20:01:24 WITA
```

The journal shows the offsite encrypted backup completing:

```
backup.py: Database uploaded: raw=4536471 encrypted=3994804
  sha256=d0671c392fc94bda72cee2ba8ffb828e3984fd240d9ecd152d82b36d808b1f9e
backup.py: SUCCESS: encrypted offsite backup complete:
  gustale_backup_20261122T120124Z.dump.gpg
systemd[1]: gustale-backup.service: Deactivated successfully.
```

### The rollback dump

A separate `pg_dump` was taken for the rollback, using the `docker cp`
method (the host and the container do **not** share `/tmp`):

| | |
|---|---|
| path | `/home/gustale/backups/pre-0065-20261122T120947Z.dump` |
| size | 4,536,471 bytes |
| TOC entries | 1,712 |
| sha256 | `b08348dbd16c8e8b89a95e4325c4a8d02fd64022973c6ba09c97fe3ac0a7a675` |

---

## 2. The dry-run — on the TEST Postgres, never on production

The dump was restored into a copy on `gustale-test-postgres`
(127.0.0.1:5434) and the migration was applied there. **`shared-postgres`
never hosts a throwaway database** — `DROP DATABASE` and `CREATE
DATABASE` are cluster-scoped and would put five other projects' data at
risk.

```
docker exec -u postgres gustale-test-postgres \
  pg_restore -U postgres -d gustale_0065_dryrun \
  --no-owner --no-privileges /tmp/pre-0065.dump
→ 1475 dishes restored
```

### First apply

```
NOTICE:  dropped the old recipe_sentences.field CHECK
NOTICE:  added the widened recipe_sentences.field CHECK
NOTICE:  CONFIRMED: recipes.recipe_layout exists and is jsonb
NOTICE:  CONFIRMED: the CHECK carries all nine values
NOTICE:  CONFIRMED: a value outside the vocabulary is still refused
NOTICE:  CONFIRMED: the proof rows were removed
NOTICE:  D4_MIGRATION_PROOFS: 4 passed, 0 failed
PSQL_RC=0
```

### Second apply — the idempotence proof

```
NOTICE:  column "recipe_layout" of relation "recipes" already exists, skipping
NOTICE:  the recipe_sentences.field CHECK is already widened; leaving it alone
NOTICE:  recipe_sentences_field_check already exists; nothing to add
NOTICE:  D4_MIGRATION_PROOFS: 4 passed, 0 failed
PSQL_RC=0
```

**The migration is idempotent.** Every object is checked before it is
dropped or added, and the second apply detected all three and changed
nothing.

---

## 3. The apply — direct `psql`

```
docker exec -u postgres -i shared-postgres \
  psql -U postgres -d gustale -v ON_ERROR_STOP=1 -f - < /tmp/0065.sql
```

```
NOTICE:  dropped the old recipe_sentences.field CHECK
NOTICE:  added the widened recipe_sentences.field CHECK
NOTICE:  CONFIRMED: recipes.recipe_layout exists and is jsonb
NOTICE:  CONFIRMED: the CHECK carries all nine values
NOTICE:  CONFIRMED: a value outside the vocabulary is still refused
NOTICE:  CONFIRMED: the proof rows were removed
NOTICE:  D4_MIGRATION_PROOFS: 4 passed, 0 failed
PSQL_RC=0
```

---

## 4. The independent verification — read back from live

Not the migration's own report: fresh queries against live, with
**independent** predicates.

### 4.1 The new objects exist

| check | expected | found |
|---|---|---|
| `recipes.recipe_layout` column | 1 | **1** |
| `recipes.recipe_layout` is `jsonb` | yes | **yes** |
| `recipe_sentences.field` CHECK | nine values | **`('step','note','intro','precondition','key_moment','failure','variation','keeping','evidence')`** |

The old three-value vocabulary is **gone** — the constraint was dropped
and re-added with the widened set.

### 4.2 The legacy counts are unchanged

Every count was read **before** the apply and **again after**, and every
one is identical.

| table | before | after |
|---|---|---|
| `dishes` | 1,475 | **1,475** |
| `recipes` | 0 | **0** |
| `recipe_sentences` | 0 | **0** |
| `statements` | 1,354 | **1,354** |
| `relation_types` | 13 | **13** |
| `dish_relations` | 86 | **86** |
| `sources` | 1,486 | **1,486** |
| `users` | 1 | **1** |
| `media` | 1,339 | **1,339** |
| `dish_names` | 2,848 | **2,848** |
| `dish_families` | 306 | **306** |
| `geo_entities` | 3,892 | **3,892** |
| `dish_traditions` | 433 | **433** |
| `vocabulary_labels` | 35,871 | **35,871** |
| `claim_citations` | 1,354 | **1,354** |

**`recipe_sentences` is empty on live** (`recipes` is 0), so the widened
CHECK has no existing row to conflict with. The migration touches **no**
`description_sentences` data at all — `grep` over the applied file returns
nothing — so the widening is a schema change that prepares for content,
and the content comes later.

*(`0066`, applied on 2026-11-22, is the migration that wrote
`description_sentences` — 313 rows, of which the two sentence-managed
dishes carry the C2 batch's rewrites. `0065` is not part of that
history.)*

---

## 5. The ledger row

`0065` does not write its own ledger row. The owner supplied it, in
its own transaction, after the apply:

```sql
BEGIN;
INSERT INTO public.gus_migrations_applied
  (name, applied_at, applied_by, sha256, note)
VALUES (
  '0065_recipe_layout_and_sentence_fields',
  '2026-11-22 20:12:00+08'::timestamptz,
  'Hermes',
  '151e0db7ca7fe9942e083f6364eeafa71bb75cf619c3293940b1223be605d448',
  'applied by direct psql on 2026-11-22 after PR #296 merged; ...'
)
ON CONFLICT (name) DO NOTHING;
COMMIT;
```

### The checksum

`151e0db7ca7fe9942e083f6364eeafa71bb75cf619c3293940b1223be605d448` is the
sha256 of the file **as applied**. It was computed independently on the
VPS and in `main` at `de06bb7`, and the two are byte-identical.

### The ledger, read back — 15 rows

```
0052_recipes_schema                        2026-11-08
0053_recipes_published_view                2026-11-09
0055_sourcing_availability                 2026-11-10
0054_ingredient_category_fk                2026-11-10
0062_ingredients_sourcing_vocabulary       2026-11-11
gus-238-journey-editorial-fields           2026-11-14
gus-238b-association-review-visibility     2026-11-15
gus-238c-constraint-idempotence-and-ledger 2026-11-15
0059_dish_families_descriptions            2026-11-16
0058_dish_families_listed                  2026-11-16
0060_legacy_associations_published         2026-11-17
0061_ingredient_aliases                    2026-11-19
0063_record_0061_in_the_ledger             2026-11-19
0064_reconcile_the_ledger                  2026-11-20
0065_recipe_layout_and_sentence_fields     2026-11-22  ← this migration
```

---

## 6. The production check

Read after the apply, against **production**, not staging.

| URL | status |
|---|---|
| `https://api.gustale.com/health` | **200** |
| `https://gustale.com/` | **200** |
| `https://gustale.com/recipes` | **200** |
| `https://gustale.com/dishes/moussaka-greek` | **200** |
| `https://gustale.com/dishes/biryani-hyderabadi` | **200** |
| `https://gustale.com/api/atlas/counts` | **200** |
| `https://api.gustale.com/api/dishes/moussaka-greek` | **200** |
| `https://api.gustale.com/api/recipes` | **200** |

(`https://gustale.com/recipes/` and `https://gustale.com/map` return 301
— the expected trailing-slash / canonical-path redirects.)

The dish payload comes back with real content, including the
`descriptionSentences` array whose entries carry a `field` value:

```json
{"slug":"moussaka-greek","name":"Moussaka",
 "descriptionSentences":[{"id":"2d184934-…","field":"short","position":1,
   "text":"A layered casserole of fried e…"}]}
```

The API container's log for the 15 minutes around the apply carries
**no error, no 500, no exception** — only `statusCode:200` request
completions.

---

## 7. The rollback

If the change must be undone, the rollback dump above is the restore
point. The migration is additive and the reversed DDL is small, so the
schema can also be reverted directly, in one transaction:

```sql
BEGIN;
ALTER TABLE public.recipes DROP COLUMN IF EXISTS recipe_layout;
ALTER TABLE public.recipe_sentences
  DROP CONSTRAINT IF EXISTS recipe_sentences_field_check;
ALTER TABLE public.recipe_sentences
  ADD CONSTRAINT recipe_sentences_field_check
  CHECK (field IN ('step','note','intro'));
DELETE FROM public.gus_migrations_applied
 WHERE name = '0065_recipe_layout_and_sentence_fields';
COMMIT;
```

**`recipe_sentences` is empty on live, so the narrowed CHECK cannot
reject any existing row.** The rollback is safe.

---

## 8. The summary

| step | what | result |
|---|---|---|
| 1 | `gustale-backup.service` | **SUCCESS**, offsite dump verified |
| 1 | rollback `pg_dump` | 4,536,471 bytes, 1,712 TOC entries, sha256 recorded |
| 2 | dry-run on the **test** Postgres | **4 passed, 0 failed**; second apply idempotent |
| 3 | the apply — direct `psql`, `ON_ERROR_STOP=1` | **RC=0**, **4 passed, 0 failed** |
| 4 | independent verification | all 15 counts unchanged; the new objects present |
| 5 | the ledger row | **15 rows**, ending at `0065` |
| 6 | the production check | 8 URLs **200**; no API errors |

**Nothing else was touched.** No other table, no content row, no
fixture, no other migration.

---

## 9. The CI note

`0065` is **on `main`** (it arrived with PR #296) but the CI workflow
step that runs it is **not** — `main`'s `ci.yml` still lacks the
`0065` step, so the chain validator reports:

```
CI migration chain MISMATCH:
  in scripts/ci-migration-chain.sh but NOT in .github/workflows/ci.yml:
    db/migrations/0065_recipe_layout_and_sentence_fields.sql
```

The GitHub App cannot write `.github/workflows/*`, so the owner applies
the patch:

```bash
git apply docs/ci-recipe-d4-0065-migration-chain.patch
```

**The patch must be applied on the branch it belongs to.** `main`'s copy
of `docs/ci-recipe-d4-0065-migration-chain.patch` was the **old** one
(blob `9427ba5b`) and it fails against `main` at `ci.yml:1386`; the
corrected patch (blob `588363f0`, from PR #296) applies cleanly.
