# Ledger backfill — the numbered migrations applied before the ledger table existed

**Status:** **APPLIED TO LIVE 2026-11-26 14:45 UTC** (2026-11-26 22:45 WITA —
the VPS host clock runs WITA, so its `+0800` timestamp is 8 hours ahead
of UTC). The script is `scripts/gus-ledger-backfill-0015-0051.sql`,
applied with the owner's explicit go ("run the backfill now"). Live holds
**57** ledger rows: the 21 it held before, plus these 36.

The apply record — backup artefact, dry-run, apply output, the ledger
read-back, the authoritative checker, and the production check — is in
**§ "The live apply, 2026-11-26"** at the end of this receipt.

---

## What is missing, and what is not

`public.gus_migrations_applied` was created by
`gus-238c-constraint-idempotence-and-ledger`, applied 2026-11-15. Its
seed list starts at the GUS chain and the post-ledger-era numbered
migrations, and it **omits the numbered chain applied before
2026-11-08**.

Those migrations **are applied to live**. Every one of their effects is
present in the live schema and data — checked object by object, not by
grep. What is missing is only the **receipt**: the row that says which
file ran, when, and with what result.

PR #320 closed that gap for `0039`. This backfill closes it for the
other **36** migrations, `0015` to `0051` less `0039`.

**Nothing is re-run.** The script inserts 36 rows into the ledger table
and nothing else. It creates no schema, changes no data, and does not
re-execute any migration's SQL.

---

## The two kinds of `applied_at`, and why the difference is recorded

The ledger's `applied_at` is `NOT NULL`, so an unknown apply date cannot
be written as SQL `NULL`. The repo's own evidence standard
(`docs/AUDIT-MIGRATION-AUTHORISATION-2026-11-24.md`) requires the
**apply time** to be read from the live ledger, and the `0039` receipt
(`docs/MIGRATION-RECEIPT-LEDGER-0039.md`) shows the method for a
migration that predates the ledger: a shared `created_at` across the
rows the migration wrote is the signature of one transaction, and that
timestamp is the apply time.

**18 rows have a MEASURED apply time.** The migration inserted rows on
live, and those rows still carry the timestamp of the transaction that
wrote them. The proof for each is in the row's own `note`.

**18 rows have a DATE-ONLY apply time** (`00:00:00+00`). The migration
left no rows on live whose `created_at` could date it — it created a
table, an index, a function or a trigger, and **Postgres does not
record when an object was created**. For those the value is the day of
the migration's last commit, which is the day it was applied.

**That is not a measured time, and every one of those 18 rows says so in
its own note.** It is the same convention the ledger already uses for
`0052` to `0061` and `0063`, all of which carry date-only values.

---

## The `sha256` values: 34 certain, 2 uncertain

**34 rows** carry the digest of the file as it stands in the repository,
and that digest is provably the digest of the file that ran:

- 29 of them have **exactly one commit** in their history and were
  never edited after they ran, so the applied file and the repository
  file are the same bytes;
- 5 of them were **edited after they ran**, and the live state proves
  the final version is the one that ran:

  * `0021` — live has NONE of the four `*_wikidata_id_key` UNIQUE indexes. The original version CREATED them; the final version DROPs them.
  * `0041` — live's credential trigger body uses `pg_has_role`, and the role `gustale_credential_issuer` exists. Only the final version writes that GRANT.
  * `0046` — live has `source_candidates_statement_work_uniq` and NOT `source_candidates_statement_doi_url_uniq`. Only the final version replaces that index.
  * `0047` — live's `publish_credential_owner_guard()` body reads the login table `"user"` and NOT the editorial `users` table. Only the final version does that.
  * `0049` — live's `pelamushi` row carries `provenance='curator-verified'`, a string only the final version's UPDATE writes.

**2 rows are marked UNCERTAIN**, and their notes say exactly what makes
them uncertain:

  * `0020` — The two versions differ ONLY in whether the Q6 assertion is conditional. Live has 5 dish-ingredient-category links and 0 orphans, which satisfies BOTH versions' assertions.
  * `0034` — The `UPDATE` is BYTE-IDENTICAL in both versions; only the pre-assertion differs (strict vs tolerant). Live's `algerian-cuisine` row matches both exactly.

For those two the recorded `sha256` is the **current repository file**.
The file that ran may have been its predecessor. The note says so, so a
reader is not misled. The same situation is already recorded for `0058`
and `0059` — see `docs/MIGRATION-RECEIPT-LEDGER-0059-0058.md`.

---

## The full list

| migration | sha256 | applied_at |
|---|---|---|
| `0015_gus242_resync` | `3a2960dbded55b11…` | 2026-10-29 04:22:57+00  **measured** |
| `0016_gus242_cuisines` | `85a071207fb0c38b…` | 2026-10-29 04:22:57+00  **measured** |
| `0017_gus242_cuisine_corrections` | `281ce7c0d1f614b9…` | 2026-10-29 04:22:57+00  **measured** |
| `0018_gus242_vocab_1f` | `fa69b1985040adbf…` | 2026-10-29 04:35:46+00  **measured** |
| `0019_gus242_traditions_1e` | `e183bed0006f0950…` | 2026-10-29 04:40:22+00  **measured** |
| `0020_gus242_ingredient_categories` | `86228a7079633b65…`  **UNCERTAIN** | 2026-10-29 05:44:57+00  **measured** |
| `0021_adr003_vocabulary_labels` | `ba6ed67143ef9be1…`  **proved** | 2026-10-29 00:00:00+00  *(date-only)* |
| `0022_adr003_vocabulary_labels` | `a7af1a7c7986c074…` | 2026-10-29 07:43:46+00  **measured** |
| `0023_adr003_dish_names` | `c0047b600d9f7b90…` | 2026-10-29 00:00:00+00  *(date-only)* |
| `0024_adr003_dish_names_data` | `6f07f648239cb994…` | 2026-10-29 08:12:31+00  **measured** |
| `0025_adr002_description_sentences` | `58da86f6072150ad…` | 2026-10-29 09:23:29+00  **measured** |
| `0026_adr003_sentence_translations` | `236d93848ae90571…` | 2026-10-29 14:58:24+00  **measured** |
| `0027_adr002_claims_model` | `ac99eab6755d8852…` | 2026-10-29 12:15:31+00  **measured** |
| `0028_adr003_translation_cleanup` | `8ad167ca45b1b208…` | 2026-10-29 00:00:00+00  *(date-only)* |
| `0029_adr003_cjk_script_cleanup` | `7baa283bfdc44280…` | 2026-10-29 00:00:00+00  *(date-only)* |
| `0030_adr003_clear_test_residue` | `6b24e73c53f3974f…` | 2026-10-29 00:00:00+00  *(date-only)* |
| `0031_pool_a_review_sample` | `0cec064be8e90d94…` | 2026-10-29 15:27:59+00  **measured** |
| `0032_gus239_archive_dish_translations` | `b315ce0df2c8aaf8…` | 2026-10-30 00:00:00+00  *(date-only)* |
| `0033_gus239_english_names` | `7046aa14e6bf958d…` | 2026-10-29 17:18:44+00  **measured** |
| `0034_gus242_fix_corrupted_tradition` | `7adf3b2c37eb8a24…`  **UNCERTAIN** | 2026-10-31 00:00:00+00  *(date-only)* |
| `0035_categories_kind` | `2e0cd5d2bc42fa4b…` | 2026-10-31 00:00:00+00  *(date-only)* |
| `0036_atlas_schema` | `cfb9f884c7020f14…` | 2026-10-31 10:44:35+00  **measured** |
| `0037_atlas_backfill` | `2161b804b6280736…` | 2026-10-31 10:58:25+00  **measured** |
| `0038_publish_credential` | `5008794a4247dfab…` | 2026-11-01 00:00:00+00  *(date-only)* |
| `0040_atlas_publication_predicate` | `dfd41d2ddb63057e…` | 2026-11-01 00:00:00+00  *(date-only)* |
| `0041_credential_role_separation` | `447346cc4d922054…`  **proved** | 2026-11-01 00:00:00+00  *(date-only)* |
| `0042_credential_trigger_revocation` | `9fb90cf371a24eaf…` | 2026-11-02 00:00:00+00  *(date-only)* |
| `0043_taxonomy_canonicalisation` | `6286089b9f025fab…` | 2026-10-31 10:54:55+00  **measured** |
| `0044_not_a_dish_queue` | `5c9a8f7d3563714a…` | 2026-11-02 00:00:00+00  *(date-only)* |
| `0045_credential_guard_comment` | `dda4fe4211fb0013…` | 2026-11-02 00:00:00+00  *(date-only)* |
| `0046_source_candidates` | `0ff73ce9565cb15a…`  **proved** | 2026-11-02 00:00:00+00  *(date-only)* |
| `0047_publish_credential_session_binding` | `368e59f3e40a1152…`  **proved** | 2026-11-02 00:00:00+00  *(date-only)* |
| `0048_bot_credential_guard` | `3166258921032309…` | 2026-11-02 00:00:00+00  *(date-only)* |
| `0049_content_type` | `0cdf055e7581f9b2…`  **proved** | 2026-11-06 00:00:00+00  *(date-only)* |
| `0050_association_review_ledger` | `4bc40c873cc2b4fc…` | 2026-11-07 12:47:07+00  **measured** |
| `0051_family_classification` | `9ea356efe6dfce34…` | 2026-11-07 12:47:11+00  **measured** |

---

## What this does NOT change

`scripts/check-live-ledger.py` skips every numbered migration below
`0060` as *"applied before the ledger table existed"* — **by
derivation**, from the number of the migration that created the ledger
table, not from a hand-kept list. That rule is historically true
whatever the ledger says, so it stays.

These rows are therefore **added truth, not a change to the check**: the
checker will still `SKIP` these files, and it will still report `0071`
as the one file with no ledger row — which is correct, because `0071` is
**not applied to live**.

---

## The proof

The script ends with a `DO $$` block that reads the ledger back **in the
same session** and asserts:

- all 36 rows are present, and each one's note begins with the
  `LEDGER ONLY -- the row was missing` marker;
- exactly **18** rows claim a MEASURED apply time and exactly **18**
  claim a DATE-ONLY one — so no row rests on evidence its note does not
  describe;
- the ledger's row count, and the names of every row written.

It prints `GUS_LEDGER_BACKFILL_OK=1`.

### Rehearsed against a copy of the live ledger

The script was run against a local database holding the live ledger's
exact **21** rows, the same table definition and the same
`PRIMARY KEY (name)`:

```
before:  21 rows
run 1:   INSERT 0 36   ->  57 rows   GUS_LEDGER_BACKFILL_OK=1
run 2:   INSERT 0 0    ->  57 rows   GUS_LEDGER_BACKFILL_OK=1
```

The second run inserted nothing and the ledger's content hash was
**identical** before and after, so the insert is idempotent.

The rehearsal also caught two defects in the first draft of the script —
a missing `ON CONFLICT (name) DO NOTHING` clause and a trailing comma
in the proof's `IN` list — which is why it was run at all.

---

## The live apply, 2026-11-26

Applied with the owner's explicit go ("run the backfill now"). The file
applied is the **byte-identical** copy of the merged file at `73149be`
(PR #321), verified by sha256 on both sides before the apply.

### The file as applied

```
5d41810256a29d94972db1b17618e6bb6c2f76a5a8e8906d78a04fb043b5cf3f  gus-ledger-backfill-0015-0051.sql
```

The same digest was computed on the VPS, on the local copy, and on the
merged file at `73149be` — all three identical. The file was copied to
the VPS and applied from there, so the bytes that ran are the bytes that
were merged.

### 1. The backup

`gustale-backup.service` was started first. The unit is `disabled`;
`start` works and `enable` is not needed. It takes ~8 minutes and the
SSH call times out — the service keeps running after the session drops.

```
Result=success
ExecMainStatus=0
ActiveState=inactive
```

`ActiveState=inactive` alone is not success — a failed run also goes
inactive. The gate is `Result=success` AND `ExecMainStatus=0`. The
journal confirms the offsite upload:

```
Nov 26 22:40:51 backup.py[362275]: SUCCESS: encrypted offsite backup complete: gustale_backup_20261126T143417Z.dump.gpg
Nov 26 22:40:51 systemd[1]: gustale-backup.service: Deactivated successfully.
```

### 2. The rollback dump

Taken on the VPS, from INSIDE the production container (`docker cp`, not
`cp` — the host and the container do not share `/tmp`):

```
/home/deploy/gustale.com/backups/pre-ledger-backfill-20261126T144226Z.dump
size:    4533190 bytes
objects: 1719 (pg_restore --list)
sha256:  ec61f20fe1114cb94a166377e111a38e116ef7ada31b284014da103accf9e298
```

The same sha256 was computed after the copy down to the local machine —
identical, so the copy is intact.

### 3. The dry-run — on the LOCAL test Postgres, never on production

The dump was restored into a throwaway database on `gustale-test-postgres`
(127.0.0.1:5434), a container of its own. `shared-postgres` hosts the
live database plus five other projects' databases; `CREATE`/`DROP
DATABASE` are cluster-scoped, so the throwaway copy never went there.
The create and the drop went through `scripts/lib/test_pg.sh`, whose
helpers refuse the live database's name unconditionally.

```
before:   21 rows
run 1:    INSERT 0 36  ->  57 rows   GUS_LEDGER_BACKFILL_OK=1
run 2:    INSERT 0 0   ->  57 rows   GUS_LEDGER_BACKFILL_OK=1
```

The idempotence proof is the **content hash**, not just the count:

```
md5(string_agg(name||applied_at||sha256||note ORDER BY name))
  after run 1:  d90b0c7110044b0d1c20a09beb772839
  after run 2:  d90b0c7110044b0d1c20a09beb772839   <- identical
```

The second apply inserted nothing and left every field byte-identical.

`scripts/check-live-ledger.py` was also run against the 57-row dry-run
database: **PASSED**.

The dry-run database was dropped at the end of the run.

### 4. The apply — direct `psql` on the VPS

```bash
docker exec -u postgres -i shared-postgres \
  psql -U postgres -d gustale -v ON_ERROR_STOP=1 -f - < /tmp/gus-ledger-backfill-0015-0051.sql
```

```
APPLY_RC=0
INSERT 0 36
NOTICE:  CONFIRMED: the ledger holds 57 rows
NOTICE:  CONFIRMED: 18 rows carry a MEASURED apply time
NOTICE:  CONFIRMED: 18 rows carry a DATE-ONLY apply time
NOTICE:  GUS_LEDGER_BACKFILL_OK=1
```

### 5. The ledger read-back — independent of the script's own proof

```
SELECT count(*) FROM public.gus_migrations_applied;                        -> 57
SELECT count(*) FROM public.gus_migrations_applied
 WHERE note LIKE 'LEDGER ONLY -- the row was missing%';                    -> 36
```

21 + 36 = 57. Nothing was re-run: no schema object changed, and no
migration's SQL was re-executed.

### 6. The authoritative check

```
python3 scripts/check-live-ledger.py --live
```

```
OK    number 0022 names exactly one migration
...
OK    number 0070 names exactly one migration

PASSED -- every migration file has exactly one ledger row with the same
number and checksum, and every ledger row has exactly one migration file.
```

The checker still `SKIP`s every migration below `0060` by derivation,
exactly as before — these rows are added truth, not a change to the check.

### 7. The production check

```
https://api.gustale.com/health                       200
https://gustale.com/recipes                          200
https://gustale.com/dishes/moussaka-greek            200
https://api.gustale.com/api/dishes/moussaka-greek    200
```

The API container's log for the 15 minutes around the apply: **0** entries
matching `statusCode":500` or `"level":50`.

### The rollback

Restore `pre-ledger-backfill-20261126T144226Z.dump` over the live
database to return it to its 21-row state. The backfill is a pure INSERT
of ledger metadata, so a rollback is a `DELETE` of the 36 rows marked
`LEDGER ONLY -- the row was missing%` — the dump is the belt-and-braces
copy.
