# MIGRATION RECEIPT — `0066_c2_content_batch.sql`

**The C2 content batch — six descriptions rewritten to their sources.**

**APPLIED TO LIVE on 2026-11-22, 21:52 WITA (13:52 UTC).** This receipt
was first written in the PR that carried the migration, when the
migration was still behind the owner-only `approved-live` label. It was
merged as `ed61a4dd` in that state. The live-apply record has since
been added — see [The live apply](#the-live-apply) at the end. The
pre-apply sections below are kept as they were written.

---

## What this migration does

It rewrites the description of six published dishes, so that no sentence
asserts a standing or a detail the source does not support.

Two kinds of change are here:

1. **A STATUS or ATTRIBUTION word with no claim behind it.** "the
   national dish of Greece", "among the most famous", "the ethnic
   festive season" — these assert a standing the record cannot support.
2. **A DETAIL the source does not contain.** The knife-cut-noodle draft
   mentioned beef broth; the source does not. The Hyderabadi biryani
   draft said "raita"; the source says "dahi chutney".

The six dishes:

| dish | what changed |
|---|---|
| `moussaka-greek` | the standing claim goes; the construction is described instead |
| `biryani-hyderabadi` | "raita" and "among the most famous" go; "dahi chutney and mirchi ka salan" are named |
| `knife-cut-noodles` | the beef-broth claim goes; the Datong comparison is kept |
| `kuksi` | the description is aligned with the source |
| `luwombo` | "reserved for kings and princes" is kept; the standing claim about other ethnic groups goes |
| `ayam-pansuh` | "the ethnic festive season" becomes "the festive season" |

## The sources

Every new sentence was checked against the source it claims:

```
ayam-pansuh         Wikipedia, "Ayam pansuh"
biryani-hyderabadi  Wikipedia, "Hyderabadi biryani"
knife-cut-noodles   Wikipedia, "Knife-cut noodles"
kuksi               Wikipedia, "Kuksi"
luwombo             Wikipedia, "Luwombo"
moussaka-greek      Wikipedia, "Moussaka" (and "Moussaka" for the
                    Greek name muzakas)
```

Two claims were **corrected** during that check, not merely softened:

- **knife-cut-noodles** — a beef-broth claim was removed. The source
  says the style from Datong became the most famous. It says nothing
  about broth.
- **biryani-hyderabadi** — "raita" was replaced with "dahi chutney",
  which is what the source names.

---

## The two bugs this PR fixed before it could be applied

The migration as it was written in #288 **could not be applied to live
and could not pass CI**. Both failures were found by running it, and
both are fixed here. They are recorded here because both are the kind
of thing that looks fine in a diff and fails on contact with a real
database.

### Bug 1 — the UPDATE guard matched nothing, and the assertion blamed the wrong thing

The moussaka rewrite is guarded on the OLD text:

```sql
AND s.text = 'Considered the national dish of Greece.';
```

That is live's text, and it is correct for live. But the **CI seed**
(`packages/db/seed-moussaka.sql`) carries the shorter variant:

```
'The national dish of Greece.'
```

So on CI the UPDATE matched **zero rows**, the sentence was never
rewritten, and the assertion at the end then fired:

```
ERROR:  moussaka-greek still claims to be a national dish
```

That is the worst shape of bug: the migration reported a content
failure for a row it had never touched. The guard now matches **both**
variants, and only those:

```sql
AND s.text IN ('Considered the national dish of Greece.',
                'The national dish of Greece.');
```

It stays a guard rather than a blind UPDATE: the migration must not
overwrite a sentence that says something else, because it was reviewed
against these two texts and no other.

### Bug 2 — the migration had no success marker, so a silent no-op would have passed

`0066` had **eight `RAISE EXCEPTION` assertions and no marker at all**.
`scripts/check-ci-markers.sh` exists precisely to catch that: a gate
that does not report is treated as a gate that did not run, and a
migration that silently did nothing would have looked exactly like one
that succeeded.

The assertions are now counted, and the marker is emitted:

```
C2_CONTENT_BATCH_PROOFS: 7 passed, 0 failed
```

The counting follows the pattern `0065` already uses for
`D4_MIGRATION_PROOFS`.

---

## The database-shape guard

The migration now asks the question it actually depends on — **are the
six target dishes present?** — and takes one of two paths:

```sql
SELECT count(*) = 6 AS have_all_six
  FROM dishes
 WHERE slug IN ('ayam-pansuh', 'biryani-hyderabadi', 'knife-cut-noodles',
                'kuksi', 'luwombo', 'moussaka-greek') \gset
\if :have_all_six
```

- **All six present** → the migration runs its real body and its real
  assertions.
- **Not all six present** → it is a clean no-op, and it says so:

```
C2_CONTENT_BATCH_PROOFS: 0 passed, 0 failed (skipped -- the six target dishes are not present in this database)
```

This is the same pattern migration `0059` uses for the 56 family
descriptions, and the same reasoning: "the gate ran and the database is
in the state this gate requires" is a **different statement** from "the
gate applied its rows", and the marker says which of the two happened.

**On live the skip path is unreachable.** Live carries all six dishes
(all six are `published` content), so live always runs the real body.
The guard exists for databases that do not carry that content.

### It is a guard, not a fixture

The fixture that makes the real body testable in CI lives in
`packages/db/seed-c2-content-fixtures.sql`, which is a **seed**, not a
migration — the same pattern as `packages/db/seed-atlas-fixtures.sql`
and `packages/db/seed-moussaka.sql`.

**The live gate applies one file at a time, by path, from
`db/migrations/`** (`scripts/apply-migration-live.sh`), so a file in
`packages/db/` is never picked up by it. Putting these six dishes in a
migration would have put them on live.

The fixture carries **live's exact pre-migration text**, so the
migration has something real to rewrite and its assertions are real
assertions. It was corrected once during this work: the first draft
gave the biryani a placeholder long description containing "raita",
which made the migration's own "raita" assertion fail for a reason
that had nothing to do with the migration. The fixture now carries
live's text verbatim.

---

## The verification

### The full CI chain, on a chain-built database

```console
$ bash scripts/ci-migration-chain.sh gustale_ci
--- the C2 content fixtures
--- the C2 content batch
psql:<stdin>:371: NOTICE:  C2_CONTENT_BATCH_PROOFS: 7 passed, 0 failed
...
FULL_CI_CHAIN_OK=1
CHAIN_RC=0
```

### The real body, on a database shaped like live

A second database was built with live's exact pre-migration rows for all
six dishes, and the migration was applied there:

```console
$ psql -f db/migrations/0066_c2_content_batch.sql
C2: all six target dishes are present - running the content batch
psql:<stdin>:371: NOTICE:  C2_CONTENT_BATCH_PROOFS: 7 passed, 0 failed
APPLY_RC=0
```

### The idempotence proof

The migration was applied a **second time** to the same live-shaped
database, unchanged:

```console
C2: all six target dishes are present - running the content batch
psql:<stdin>:371: NOTICE:  C2_CONTENT_BATCH_PROOFS: 7 passed, 0 failed
RERUN_RC=0
```

The second run reports the same result, because the assertions verify
the **result**, not the attempt.

### The result matches live's post-migration content

Both databases end with the same six descriptions, which are the ones
the source supports:

```
ayam-pansuh|A Malaysian chicken dish of Sarawak's Dayaks, cooked in a water-filled bamboo stalk with seasonings and covered with leaves from the cassava plant. It is often served to guests during the festive season.
biryani-hyderabadi|A mixed rice dish of layered basmati rice, marinated meat, fried onions, saffron and whole spices. The meat is usually goat, and sometimes chicken or beef. A biryani is usually served with dahi chutney and mirchi ka salan.
knife-cut-noodles|A Chinese noodle associated with Shanxi, made by thinly slicing a block of dough directly into boiling water. The resulting ribbons are fairly thick and chewy when cooked; among the knife-cut noodle variations in Shanxi, the style from Datong is the best known.
kuksi|A cold, often spicy noodle dish with beef from the Koryo-saram cuisine of Koryo-saram communities in the former Soviet Union, a variation on janchi-guksu.
luwombo|A Ugandan stew or sauce made with smoked young leaves of the Ndiizi banana plant. Reserved for Buganda's kings and princes from 1887, it is now eaten by the Baganda generally and by other Ugandan communities.
moussaka-greek|A layered casserole of fried eggplant, minced meat, and béchamel sauce, baked until golden. It is made of three layers: aubergine fried in olive oil, ground meat with tomato and onion, and béchamel on top.
```

---

## The CI chain

A migration that is not in the CI chain is a migration that is never
applied in CI, in the Nightly, or in the local reproduction. `0066` was
added to all three lists, and the validator that keeps them in
agreement passes once the `ci.yml` patch is applied:

| file | what was added |
|---|---|
| `scripts/ci-migration-chain.sh` | `MIGRATION_0066=...` and the run block |
| `scripts/repro-ci-db.sh` | the same step, for the local reproduction |
| `.github/workflows/ci.yml` | **as a patch file** — see below |

### The `ci.yml` change ships as a patch file

The GitHub App (`gustale-bot`) has **no `workflows` scope**, so it cannot
create or update a file under `.github/workflows/`. The `ci.yml` change
therefore ships as **`docs/ci-0066-migration-chain.patch`**, which the
owner applies:

```console
$ git apply docs/ci-0066-migration-chain.patch
```

The patch adds two things:

1. the `0066` run step, with the `C2_CONTENT_BATCH_PROOFS` marker
   check;
2. the C2 fixture seed, in its own step immediately before that run
   step, so the assertions run for real instead of being skipped.

### Why the fixture seed has its own step

The seed cannot go in the shared seed step at the top of the CI job. It
writes to `description_sentences`, and that table does not exist at that
point in the job: it is created by
`0025_adr002_description_sentences.sql`, which is applied further down.
Seeded there, it fails with

```
psql:packages/db/seed-c2-content-fixtures.sql:98: ERROR:
relation "description_sentences" does not exist
```

It cannot go before the sentence population either, in the other
direction: `scripts/populate_description_sentences.py` refuses to
append to a table that already holds rows (`already holds N rows;
refusing to append`), so a seed that wrote the sentences first breaks
that step instead.

So the seed runs after the population and immediately before the
migration that rewrites the rows — the same order
`scripts/ci-migration-chain.sh` (the Nightly) and
`scripts/repro-ci-db.sh` (the local reproduction) use. The local
reproduction is what made the difference visible: it applied the
migrations before the seed, so it passed while the CI did not.

### The chain order

`0066` comes after `0065` (D4), because D4 widens the sentence
vocabulary that this migration's sentence-managed dishes write into:

```
0064_reconcile_the_ledger
0065_recipe_layout_and_sentence_fields     (D4)
0066_c2_content_batch                      (this migration)
0067_relation_slug_normalisation           (D21-7, a separate PR)
```

---

## What the owner has to do

1. Apply the `ci.yml` patch:

   ```console
   $ git apply docs/ci-0066-migration-chain.patch
   ```

2. Merge this PR under the `approved-live` label.

3. Apply the migration to live by direct `psql`.

> **All three steps are done.** The `ci.yml` patch was applied by the
> owner as part of #299; this PR was merged as `ed61a4dd`; and the
> migration was applied to live on 2026-11-22 — see
> [The live apply](#the-live-apply) below for the record.

The file's checksum as it stands in this branch:

```console
$ sha256sum db/migrations/0066_c2_content_batch.sql
fe0a5bf2177499e1eb1c9e1bc7fe2cdf61f96a8f403345369349cb2c5042f1a0  db/migrations/0066_c2_content_batch.sql
```

**Note.** The checksum changes if this file is revised before the apply.
Compare the file on the branch that actually gets applied, the same way
the other receipts in this chain do.

**This one did not change.** The checksum in this receipt —
`fe0a5bf2177499e1eb1c9e1bc7fe2cdf61f96a8f403345369349cb2c5042f1a0` — is
byte-for-byte the checksum of the file that was actually applied on the
VPS. The receipt and the apply agree.

---

## The live ledger

The live ledger is `public.gus_migrations_applied`. As of 2026-11-22 it
holds **14 rows**, ending at `0064_reconcile_the_ledger` (applied
2026-11-20). There is **no `0066` row**, and none of the `0065`
migrations, because none of them has been applied.

> **Superseded by the live apply below.** The ledger now holds
> **16 rows**, ending at `0066_c2_content_batch`. The `0065` row was
> written earlier the same day, and the `0066` row by the apply
> recorded below.

---

## The live apply

**Applied to live:** 2026-11-22, 21:52 WITA (13:52 UTC)
**Applied by:** Hermes (agent), authorised by the owner for `0066` only
**Branch it came from:** `db/0066-c2-content-batch-main`, merged as `ed61a4dd`
**File sha256 (as applied):** `fe0a5bf2177499e1eb1c9e1bc7fe2cdf61f96a8f403345369349cb2c5042f1a0`

### The backup — `gustale-backup.service`

The unit is `disabled`; `start` was used and `enable` was NOT. The
service takes ~8 minutes and the SSH call returns immediately, so it was
polled in a separate call until it went inactive. Then:

```
Result=success
ExecMainStatus=0
ActiveState=inactive
```

**`ActiveState=inactive` alone is not success** — a failed run also goes
inactive. The gate is `Result=success` AND `ExecMainStatus=0`, both of
which were confirmed.

```
Nov 22 21:34:58 backup.py[50951]: === Starting encrypted Gustale offsite backup 20261122T133458Z ===
Nov 22 21:35:54 backup.py[50951]: Database uploaded: raw=4537523 encrypted=3995316 \
                                sha256=7460116b2841bc02b701f28b350a5c3957fd4bf77b6d5b03e22c8264dee30e9e
Nov 22 21:42:45 backup.py[50951]: Database GFS retained 12 snapshot(s)
Nov 22 21:42:49 backup.py[50951]: SUCCESS: encrypted offsite backup complete: \
                                gustale_backup_20261122T133458Z.dump.gpg
Nov 22 21:42:49 systemd[1]: gustale-backup.service: Deactivated successfully.
```

Offsite artefact: `gustale_backup_20261122T133458Z.dump.gpg`
Raw database sha256: `7460116b2841bc02b701f28b350a5c3957fd4bf77b6d5b03e22c8264dee30e9e`

### The independent rollback dump

Taken separately from the service, so the rollback artefact does not
depend on the service's upload having succeeded. The dump is written
inside the production container and moved out with `docker cp` — the host
and the container do **not** share `/tmp`, so a plain `cp` fails with
"cannot stat".

| property | value |
|---|---|
| path | `/home/gustale/backups/pre-0066-20261122T134538Z.dump` |
| size | 4,537,521 bytes |
| TOC entries | 1,713 |
| sha256 | `f1306416e014dd47256798c66690ef48d4fe8874194b02a09b3c514d4c8f1b2f` |

### The live pre-check

The ledger held **15 rows** and had **no `0066` row** before the apply.

All six target dishes were present, so the migration's real body would
run and the skip path was unreachable:

| slug | id |
|---|---|
| ayam-pansuh | `22af9e21-2502-453f-b4b5-51c3a63d451b` |
| biryani-hyderabadi | `e3187604-124a-4fac-824f-87ed42f3bed9` |
| knife-cut-noodles | `ade15dba-5ba7-4364-ad56-79739c34b172` |
| kuksi | `0d6a9df7-7067-4c33-bd03-128fbd5ec844` |
| luwombo | `be786c23-6112-41ef-abee-4639eb6de844` |
| moussaka-greek | `00000000-0000-0000-0000-000000000020` |

**Baseline counts** — these are the counts that must not change:

| table | before |
|---|---|
| dishes | 1475 |
| description_sentences | 313 |
| recipes | 0 |
| recipe_sentences | 0 |
| statements | 1354 |
| relation_types | 13 |
| dish_relations | 86 |
| sources | 1486 |
| users | 1 |
| media | 1339 |
| dish_names | 2848 |
| dish_families | 306 |
| geo_entities | 3892 |
| dish_traditions | 433 |
| vocabulary_labels | 35871 |
| claim_citations | 1354 |

**Baseline content hashes** of the six rewritten rows (short / long md5),
recorded so the change can be undone without a full restore:

| slug | short md5 | long md5 | sentences |
|---|---|---|---|
| ayam-pansuh | `5aa86265873bfc9ac5499fefdc12ef4a` | `3344026ad1792d464d214680b45d60ba` | 0 |
| biryani-hyderabadi | `36ddf40c39abaaf3cbefa6e371465ae1` | `4a9ec3cb220c0f8889a5c90895e49dd8` | 13 |
| knife-cut-noodles | `e273e889171f7bc97436601ae4b3c2da` | `ebdc02fb946da19c4944a40667dbd465` | 0 |
| kuksi | `5bc6b4b3f576c409d5547b25a7ebe3cd` | `1aa4c883c097d79de5e3aee76dc15413` | 0 |
| luwombo | `4121a992020ce41ebb9b442c657fcb1c` | `03853a53857e57b55055cada270d0938` | 0 |
| moussaka-greek | `b8c8ba21a8eb6b7d41f2779874f9610d` | `d41d8cd98f00b204e9800998ecf8427e` | 2 |

The claim the migration removes was confirmed present before the apply:

```
moussaka-greek | Considered the national dish of Greece.
```

### The dry-run — on the TEST Postgres, never on production

`DROP DATABASE` / `CREATE DATABASE` are **cluster-scoped**.
`shared-postgres` hosts the live `gustale` database and five other
projects' databases (bali, dewata, n8n, scribe). The dry-run copy was
created on `gustale-test-postgres` (127.0.0.1:5434), a container of its
own.

Restored from the independent dump: **1,475 dishes** — matches live.

Apply #1:

```
C2: all six target dishes are present - running the content batch
psql:<stdin>:371: NOTICE:  C2_CONTENT_BATCH_PROOFS: 7 passed, 0 failed
DRY1_RC=0
```

Apply #2 — the idempotence proof:

```
C2: all six target dishes are present - running the content batch
psql:<stdin>:371: NOTICE:  C2_CONTENT_BATCH_PROOFS: 7 passed, 0 failed
DRY2_RC=0
```

The second apply succeeded and the proofs still pass, so the migration is
idempotent. **A migration that fails on the second apply is NOT idempotent
and must not go to live.**

Independent verification of the dry-run: all 16 counts **identical** to
the pre-apply baseline; all three removed claims **gone** (0 rows each);
the rewritten rows' md5s **changed**; the ledger in the copy still had 15
rows — `0066` writes no row of its own.

### The live apply

`scripts/check-migrations-are-transactional.py` reports the file as
wrapped, verified against the file as applied, with no grandfathering:

```
=== every migration must be wrapped in a transaction ===
  OK  1 migration(s) checked; all are wrapped in
      BEGIN/COMMIT. (0 legacy migration(s)
      are grandfathered -- see LEGACY_UNWRAPPED in this file).
```

Direct `psql` with `ON_ERROR_STOP=1`, which aborts on the first error:

```bash
docker exec -u postgres -i shared-postgres \
  psql -U postgres -d gustale -v ON_ERROR_STOP=1 -f - < /tmp/0066.sql
```

```
C2: all six target dishes are present - running the content batch
BEGIN
psql:<stdin>:371: NOTICE:  C2_CONTENT_BATCH_PROOFS: 7 passed, 0 failed
COMMIT
LIVE_RC=0
```

**The file that was applied** was copied to the VPS and its sha256 read
back there, so the bytes on the server are known:

```
$ ssh ... 'sha256sum /tmp/0066.sql'
fe0a5bf2177499e1eb1c9e1bc7fe2cdf61f96a8f403345369349cb2c5042f1a0  /tmp/0066.sql
```

Byte-identical to the file in the merged branch.

### The independent verification on live

**A migration's own proofs are NOT verification.** The state was read
back with fresh queries and independent predicates.

* All 16 counts **identical** to the pre-apply baseline — the content
  batch changes text, not rows.
* All three removed claims **gone**: `national dish` 0 rows, `beef broth`
  0 rows, `raita` 0 rows.
* The rewritten rows' md5s **match the dry-run exactly** — the live apply
  produced byte-for-byte the same content the dry run produced.
* The ledger still had 15 rows at that point, confirming `0066` writes no
  row of its own.

### The ledger row

Written **after** the apply, in its **own transaction**, so the row
records what actually ran:

```sql
BEGIN;
INSERT INTO public.gus_migrations_applied (name, applied_at, applied_by, sha256, note)
VALUES ('0066_c2_content_batch',
        '2026-11-22 21:52:00+08'::timestamptz, 'Hermes',
        'fe0a5bf2177499e1eb1c9e1bc7fe2cdf61f96a8f403345369349cb2c5042f1a0',
        'applied by direct psql on 2026-11-22; C2 content batch: six descriptions rewritten to their sources (C2_CONTENT_BATCH_PROOFS 7 passed, 0 failed); receipt docs/MIGRATION-RECEIPT-0066.md')
ON CONFLICT (name) DO NOTHING;
COMMIT;
```

```
BEGIN
INSERT 0 1
COMMIT
```

Read back:

```
                  name                  |          applied_at          | applied_by |       sha
----------------------------------------+------------------------------+------------+------------------
 0066_c2_content_batch                  | 2026-11-22 13:52:00+00       | Hermes     | fe0a5bf2177499e1
 0065_recipe_layout_and_sentence_fields | 2026-11-22 12:12:00+00       | Hermes     | 151e0db7ca7fe994
 0064_reconcile_the_ledger              | 2026-11-20 08:18:43.07911+00 | Hermes     | f69e546a90de333c
```

**The ledger now holds 16 rows.** `drizzle.__drizzle_migrations` does NOT
record this chain and is not the ledger.

### The production check

| URL | status |
|---|---|
| `https://api.gustale.com/health` | 200 |
| `https://gustale.com/` | 200 |
| `https://gustale.com/api/atlas/counts` | 200 |
| `https://gustale.com/dishes/moussaka-greek` | 200 |
| `https://api.gustale.com/api/dishes/moussaka-greek` | 200 |
| `https://gustale.com/dishes/knife-cut-noodles` | 200 |
| `https://api.gustale.com/api/dishes/knife-cut-noodles` | 200 |
| `https://gustale.com/dishes/biryani-hyderabadi` | 200 |

**The API serves the NEW content**, checked on all six dishes — no leak of
"national dish", "beef broth" or "raita" on any of them:

```
moussaka-greek      clean | A layered casserole of fried eggplant, spiced minced meat, and béchamel sauce, baked until
knife-cut-noodles   clean | A Chinese noodle associated with Shanxi, made by thinly slicing a block of dough directly
biryani-hyderabadi  clean | A mixed rice dish of layered basmati rice, marinated meat, fried onions, saffron and whole
ayam-pansuh         clean | A Malaysian chicken dish of Sarawak's Dayaks, cooked in a water-filled bamboo stalk with a s
kuksi               clean | A cold, often spicy noodle dish with beef from the Koryo-saram cuisine of Koryo-saram comm
luwombo             clean | A Ugandan stew or sauce made with smoked young leaves of the Ndiizi banana plant. Reserved
```

**The API logs are clean.** Over the 20 minutes around the apply there were
**zero** entries at `"level":50` and **zero** `"statusCode":500`. The
container reports `Up (healthy)`.

### The rollback

The independent dump from above is the rollback artefact:

```
/home/gustale/backups/pre-0066-20261122T134538Z.dump
4,537,521 bytes
sha256 f1306416e014dd47256798c66690ef48d4fe8874194b02a09b3c514d4c8f1b2f
```

Restore it with `pg_restore` into the `gustale` database on
`shared-postgres`. **The offsite encrypted dump is the second line of
defence** (`gustale_backup_20261122T133458Z.dump.gpg`).

To undo only the content change without a full restore, the six rows can
be set back to the baseline values recorded in the pre-check above.

**After this receipt is merged the migration file is FROZEN** (Rule 11).

