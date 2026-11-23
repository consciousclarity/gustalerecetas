# MIGRATION RECEIPT — `0069_rename_the_0067_ledger_row.sql`

**Renames the ledger row that 0067 wrote for itself.**

**NOT APPLIED TO LIVE.** This receipt records the migration, the defect
it repairs, the branches it takes and the tests that prove each one.
The owner applies it to production by direct `psql` — the command is
below.

| | |
|---|---|
| File | `db/migrations/0069_rename_the_0067_ledger_row.sql` |
| SHA-256 | *see the ledger row below — the file records itself with a NULL sha256, like 0064 does* |
| Written | 2026-11-23 |
| Dry run | three branches, each applied twice, on the test Postgres |
| Live apply | **not done** |

---

## The defect it repairs

`0067_relation_slug_normalisation.sql` writes its own ledger row —
every migration in this chain does — but it writes it under the name
the file had **before** it was renumbered:

```sql
INSERT INTO public.gus_migrations_applied (name, applied_at, applied_by, sha256, note)
VALUES (
  '0065_relation_slug_normalisation',     -- <-- the pre-rename name
  '2026-11-21'::timestamptz,
  'Hermes',
  NULL,
  'D21-7: ... receipt docs/MIGRATION-RECEIPT-0064-relation-slugs.md'
)
```

The file was renumbered from `0065_` to `0067_` and the INSERT was
never updated with it.

**Two consequences.**

**1. The ledger claims one migration twice.** On production, the apply
of 0067 was followed by a correct row for the same migration, and
`scripts/check-live-ledger.py` reported:

```
FAILED -- 2 finding(s):

  * the ledger row 0065_relation_slug_normalisation has NO matching migration file
  * the migration number 0065 names more than one thing: 0065_recipe_layout_and_sentence_fields, 0065_relation_slug_normalisation
```

Note that number `0065` is **also a real migration** —
`0065_recipe_layout_and_sentence_fields` — so the collision is with a
different migration entirely, not merely with itself.

**2. Any database built from the chain alone ends up with a broken
ledger.** The CI chain and `scripts/repro-ci-db.sh` apply the
migrations in order, so a fresh database gets the wrong row and no
migration file matches it.

**Production was repaired directly on 2026-11-23**, in the same session
as the apply of 0067 — see `docs/MIGRATION-RECEIPT-0067.md`, "The
duplicate ledger row". The ledger check passed after that repair.

**This migration fixes every OTHER database**: the CI chain, the local
reproduction, and any fresh build.

## Why 0067's file was not edited

**Rule 11 freezes an applied migration's file.** 0067 is applied to
production, so `0067_relation_slug_normalisation.sql` cannot be
edited. The data is repaired by a NEW migration instead — the same
pattern `0064_reconcile_the_ledger.sql` used for
`0054_ingredients_category_fk`, a renamed migration whose ledger row
kept the old name. 0064's guard is followed here too: the rename is
skipped when a row with the correct name already exists, so this
migration can never create a duplicate and can never fail on a
database that is already right.

## The three branches

The migration takes exactly one of three branches, and each is a
no-op on the other two shapes.

| the ledger holds | the migration does | the notice |
|---|---|---|
| only `0065_relation_slug_normalisation` | **renames** it to `0067_relation_slug_normalisation` | `CONFIRMED: renamed the ledger row ...` |
| **both** rows | **removes** the stale one — the correct row already exists | `CONFIRMED: removed the duplicate ledger row ...` |
| only `0067_relation_slug_normalisation` | **nothing** — the database is already right | `NOTE: there is no ledger row named 0065_relation_slug_normalisation on this database` |

A fourth case — a row named `0065_relation_slug_normalisation` that is
**not** the one 0067 wrote (it has a sha256, or a different note) — is
**left alone**, and the migration says so. It never rewrites a row
somebody has since corrected.

### The guard on the row it touches

Both the rename and the delete match on **three** predicates, not one:

```sql
WHERE name = old_name
  AND (sha256 IS NULL OR sha256 = '')
  AND note LIKE stale_note_prefix || '%'
```

- the **name**, so it can only ever touch that one row;
- the **NULL sha256**, which is how the row 0067 wrote identifies itself
  — it could not hash itself;
- the **note**, so a row somebody has since edited is never rewritten.

**The trailing `%` matters.** A LIKE pattern without one demands that
the WHOLE note equal the prefix, so a prefix match against a longer
note is **false** — the statement would match zero rows while still
appearing to succeed. This migration uses `stale_note_prefix || '%'`.

The migration also reports the number of rows it actually changed, via
`GET DIAGNOSTICS affected = ROW_COUNT`, so a statement that silently
matched nothing can never be reported as a success.

## The tests

All three branches were applied on the **test** Postgres
(`gustale-test-postgres`, the CI image), each twice, on a disposable
database.

**Branch A — only the stale row (the fresh-chain case):**

```
--- before ---
0065_relation_slug_normalisation
NOTICE:  CONFIRMED: renamed the ledger row 0065_relation_slug_normalisation to 0067_relation_slug_normalisation
NOTICE:  CONFIRMED: the ledger row for 0067 carries the correct name
COMMIT
--- after ---
0067_relation_slug_normalisation
0069_rename_the_0067_ledger_row

--- the second run ---
NOTICE:  NOTE: there is no ledger row named 0065_relation_slug_normalisation on this database
NOTICE:  CONFIRMED: the ledger row for 0067 carries the correct name
COMMIT
2 rows
```

**Branch B — both rows (the production shape):**

```
NOTICE:  CONFIRMED: removed the duplicate ledger row 0065_relation_slug_normalisation -- the correct row 0067_relation_slug_normalisation already exists
NOTICE:  CONFIRMED: the ledger row for 0067 carries the correct name
COMMIT
--- after ---
0067_relation_slug_normalisation
0069_rename_the_0067_ledger_row
```

**Branch C — only the correct row (production today):**

```
NOTICE:  NOTE: there is no ledger row named 0065_relation_slug_normalisation on this database
NOTICE:  CONFIRMED: the ledger row for 0067 carries the correct name
COMMIT
0067_relation_slug_normalisation
0069_rename_the_0067_ledger_row
```

## The CI chain

| file | what was added |
|---|---|
| `scripts/ci-migration-chain.sh` | `MIGRATION_0069=...` and the run block, **last** |
| `scripts/repro-ci-db.sh` | the same step, for the local reproduction |
| `.github/workflows/ci.yml` | the same step, in this PR's own workflow |

All three lists agree:

```
CI migration chain OK (68 migrations, all three lists agree)
```

The migration is wrapped in a single `BEGIN;` … `COMMIT;`, so
`scripts/check-migrations-are-transactional.py` passes.

## Applying it to live

**The owner runs this.** The agent does not write to the live database.

```console
$ scp db/migrations/0069_rename_the_0067_ledger_row.sql \
      root@62.72.7.218:/tmp/0069.sql

$ ssh root@62.72.7.218 \
    'docker exec -u postgres -i shared-postgres \
       psql -U postgres -d gustale -v ON_ERROR_STOP=1 -f - < /tmp/0069.sql'
```

**On production this takes branch C** — the correct row is already
there and the stale one was removed on 2026-11-23 — so it reports the
NOTE branch and changes nothing. That is the expected outcome, and it
is the point: the migration is the repair for every database that was
built from the chain without the manual fix.

Expected output:

```
BEGIN
INSERT 0 1
DO
DO
COMMIT
```

with a NOTICE that the row for 0067 carries the correct name.

**Take a backup first.** See the backup section of
`docs/MIGRATION-RECEIPT-0063.md` for the established procedure.

**Then re-run it** to prove idempotence on live the same way it was
proved on the test database: the second run must report the NOTE
branch and change nothing.

## The live ledger

`public.gus_migrations_applied` holds **17 rows** after the apply of
0067 and the duplicate-row repair. There is **exactly one `0067` row**,
carrying the sha256 of the file as applied:

```
                  name                  |       applied_at       | applied_by |     sha
----------------------------------------+------------------------+------------+------------------
 0067_relation_slug_normalisation       | 2026-11-23 07:41:00+00 | Hermes     | ba6e84b065b7
 0066_c2_content_batch                  | 2026-11-22 13:52:00+00 | Hermes     | fe0a5bf21774
 0065_recipe_layout_and_sentence_fields | 2026-11-22 12:12:00+00 | Hermes     | 151e0db7ca7f
```

There is **no `0069` row** until this migration is applied.

`drizzle.__drizzle_migrations` does NOT record this chain and is not
the ledger.

**After this receipt is merged the migration file is FROZEN** (Rule 11).
