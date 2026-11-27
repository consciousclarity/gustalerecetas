# 0071 — the Atlas publication batch

**Status:** **APPLIED TO LIVE 2026-11-27, 09:10:28 WITA (01:10:28 UTC).**
The owner's go was explicit — *"Apply 0071 after the merge and run the
ledger checker. That's your go for 0071."* (PR #315) — and PR #315
merged to `main` as `63f21a0` at 2026-11-26 23:17:08 UTC, **before**
the apply. The full apply record is in [The apply record](#the-apply-record)
below.

**Date:** 2026-11-24 (prepared) / 2026-11-27 (applied)
**Author:** Hermes Agent, for Alejandro
**Migration:** `db/migrations/0071_atlas_publication_batch.sql` (1569 lines as merged)
**SHA-256 as applied:** `8109d90d75e6087a42a99fe5fbd846d037b40bc8474bd279a0cefd83e6b039d4`

---

## What it publishes

Three Atlas records, atomically, in one transaction:

1. **nasi-goreng** — the researched wording (1 short sentence, 10 long), the
   technique correction (`steaming` → `stir-frying`), seven journey beats,
   seven new sources, and the seven journey places queued for editorial review.
2. **stuffed-leaves** — the researched lineage prose and the four new members
   (the lineage threading Alejandro asked for, task `t_a75e9d31`).
3. **fried-rice** — the family fix (six members, five moves) and the new
   `fried-rice-spread` lineage with eight members.

The public wording is in `docs/0071-PR-DESCRIPTION.md`.

## What it deliberately does not touch

- `moussaka-greek`, the `moussaka` family, `layered-baked-casserole` — held for
  the vocabulary decision.
- The `chow-mein` `dish_dimension_unset` row — `ddu_guard_value` refuses a
  family value for a dish whose family is recorded as unset.
- The live `dish_preparations` row for nasi-goreng — the recipe-category slot
  is correct and is not the technique slot.
- `public.gus_migrations_applied` — **no ledger row**. Rule 1a: the apply
  procedure writes that row, with this file's SHA-256, and then runs
  `scripts/check-live-ledger.py --live`.

## The two database shapes

The CI and Nightly databases are built by applying the migration chain to an
empty database and seeding a small fixture set. Live carries 1475 dishes, 14
lineages and 1486 sources; the chain database carries 21 dishes, 0 lineages and
3 sources at the point 0071 runs.

0071 therefore **creates what it needs** in `SECTION 0a`, with live's own
values and `ON CONFLICT (slug) DO NOTHING`:

- thirteen dishes (nasi-goreng, fried-rice, american-fried-rice,
  burmese-fried-rice, java-rice, javanese-fried-rice, yin-yang-fried-rice,
  dolma, dolmadaki, sarmale, sogan-dolma, chow-mein, hummus)
- the `stuffed-leaves` lineage

On live every one of these rows already exists and the INSERTs write nothing.
On a chain-built database they are created, so the two databases converge.

**Why this is not a workaround.** The alternative — weakening the pre-flight
guard that caught the missing dishes — would have let the migration publish
against a database that does not have the records it publishes. The guard did
its job: it aborted with `representative dish missing or unpublished`. The
fix is to make the two shapes agree, not to stop checking.

### The assertions are invariants, not absolutes

Every count assertion is a RANGE that covers both shapes (27 assertions, all
passing on both). The counts are also conditional on what the migration
changes: "the four new stuffed-leaves members are present", "the six
fried-rice family members are present", "the thirteen created dishes are
present and published".

### The one absolute that had to become conditional

`nasi-goreng` sat in `rice-dish` on the chain database and in `fried-rice` on
live. `SECTION 9` now deletes by DISH rather than by family, so nasi-goreng is
moved the same way on both. Without that, the two databases would not
converge on the one dish the batch publishes.

## The invariant the chain caught

The full chain reproduction failed on a **platform invariant**, not on 0071:
`scripts/test_atlas_backfill.sql` asserts that every place named in a dish's
journey that no place association covers must be in the editorial review
queue, or the gap is a silent drop.

0071 adds seven journey beats whose places (The Hague, Batavia, Soerabaja,
Padang, New York) have no place association. `SECTION 4a` writes the queue
rows — the house query from migration 0039, one row per (dish, place).

## Verification

| Check | Result |
|---|---|
| `bash scripts/repro-ci-db.sh` (the full chain, from empty) | `CI_DB_REPRO_OK=1` |
| 0071's own proofs, in the chain | `ATLAS_0071_PROOFS: 27 passed, 0 failed` |
| `bash scripts/dryrun-remote-migration.sh` (live snapshot) | `DRYRUN_OK=1` |
| 0071's own proofs, against live | `ATLAS_0071_PROOFS: 27 passed, 0 failed` |
| `scripts/check-migrations-do-not-write-the-ledger.py` | no ledger writer; RC=0 |
| `scripts/check-migrations-are-transactional.py` | wrapped in BEGIN/COMMIT; RC=0 |
| **atomicity**, proved | a deliberately failing assertion leaves the copy EXACTLY as it was — see below |
| `scripts/validate-ci-migration-chain.py` | 70 migrations, all three lists agree; RC=0 |
| the `ci.yml` step, applied to a fresh `main` clone | the three lists agree, RC=0 |
| the same patch, plus the scripts and the migration, against a fresh `main` clone | `validate-ci-migration-chain.py` RC=0 |

### The atomicity, proved

The file was first written WITHOUT an explicit transaction wrapper, and
`scripts/check-migrations-are-transactional.py` caught it: the `BEGIN` and
`COMMIT` in the file were the PL/pgSQL *block* boundaries, not transaction
control. So the migration would have run in AUTOCOMMIT, and a failure
part-way through would have left partial state behind. The header's claim --
"the three records publish ATOMICALLY" -- was false.

The fix is the house pattern (0068): `\set ON_ERROR_STOP on`, then `BEGIN;`
before the body and `COMMIT;` after the last assertion.

**The proof that it now rolls back.** A copy of the live database was restored
on the test Postgres, the migration was applied with its LAST assertion
replaced by a deliberate `RAISE EXCEPTION`, and the result was read back:

| | before | after the failure |
|---|---|---|
| nasi-goreng sentences | 7 | 7 |
| sources | 1486 | 1486 |
| fried-rice family members | 1 | 1 |
| journey beats | 36 | 36 |
| stuffed-leaves lineage members | 2 | 2 |
| nasi-goreng technique | `steaming` | `steaming` |

psql exited 3. Nothing survived. The transaction wrapper is the reason, and
the assertion is what aborts it.

### The guard, proved on the path that matters

`description_sentences_guard_short_description_trg` fires **BEFORE UPDATE on
`dishes`**, and it reads `OLD.sentence_managed`. On live, nasi-goreng is
`sentence_managed = TRUE`, so the guard is armed for exactly the row 0071
rewrites.

The chain-built CI database does **not** exercise that path: the seed row
0071 creates for nasi-goreng (Section 0a) carries `sentence_managed = false`,
so on CI the guard returns early and the UPDATE is never checked against it.
A green CI run therefore proves nothing about the guard.

So it was checked separately, against a **copy of live**, where
`sentence_managed` is true:

- the copy's nasi-goreng started at `sentence_managed=true`, 1 short and 6 long
  sentences;
- 0071 applied to it: psql exit 0, `ATLAS_0071_PROOFS: 27 passed, 0 failed`;
- after the apply: 1 short and 10 long sentences, the stored `short_description`
  equals `string_agg(text,'' ORDER BY position)` of the short sentences -- the
  guard's own comparison -- so the guard would accept the stored value;
- the technique is `stir-frying`, the fried-rice family has 6 members, the
  stuffed-leaves lineage 6, fried-rice-spread 8, and sources 1493.

### The `edit_history` rule does not apply here

The rule that a publish must leave a matching `edit_history` row lives in the
**API route** `POST /api/dishes/:slug/publish`
(`apps/api/src/routes/dishes-write.ts`): the status flip and its audit row
land in one transaction, so a dish cannot go live with no record of who
approved it. There is **no database trigger** for it -- no function reads
`edit_history`.

0071 does not publish anything. Every dish it touches is already `published`
on live, and 0071 writes no `status` column: it rewrites the *content* of
published dishes and adds memberships. The house content batch `0068` does
the same and writes no `edit_history` row either. A raw content migration
correctly has no audit row to write.

### One finding about live data, NOT about 0071

`lineages.representative_dishes` is a free-text `jsonb` array with no
constraint and no mapping table. Live uses it **inconsistently**:

| lineage | entries | form | resolve to a live dish |
|---|---|---|---|
| `stuffed-leaves` (live, pre-existing) | 8 | display **names** ("Dolma", "Sarma", "Gemista") | 1 of 8 |
| `fried-rice-spread` (new in 0071) | 8 | **slugs** | 8 of 8 |

The stuffed-leaves names come from the seed data, whose own comment says they
are "illustrative -- NOT necessarily present in the current Gustale dataset",
and the web renders them as plain `<li>` text, not links. **0071 does not
write this column for stuffed-leaves** -- Section 0a's `INSERT` is
`ON CONFLICT (slug) DO NOTHING` (it writes nothing on live) and the prose
`UPDATE` does not include it. So this is a pre-existing live inconsistency,
left alone deliberately: the authoritative dish-to-lineage link is
`dish_lineages`, which 0071 does write, and the seed names are not factually
wrong -- "Dolma" and "Sarma" are the real names of dishes that ARE in the
dataset under other slugs.

Flagged, not fixed: changing the live column is the owner's call.

`scripts/dryrun-remote-migration.sh` is new. The existing
`scripts/dryrun-migration.sh` assumes production PostgreSQL is a local Docker
container; production is a remote host, so the dry run needs its own path:
read-only snapshot over SSH, `docker cp` the dump out, restore it into
`gustale-test-postgres`, apply, check, restore.

## The three copies

0071 is in all three lists CI compares:

- `scripts/ci-migration-chain.sh` (Nightly)
- `scripts/repro-ci-db.sh` (local reproduction)
- `.github/workflows/ci.yml` (CI)

**The `ci.yml` copy is IN the PR.** The App has no `workflows` scope for a
push that touches a workflow file *on a protected branch*, but it CAN push a
BRANCH whose diff includes a workflow file, and GitHub accepts that diff in a
pull request. So the `ci.yml` step rides along in PR #315 itself: one PR, one
merge, no patch to apply separately.

(This was verified on 2026-11-24 with a throwaway probe PR #316, which was
closed and whose branch was deleted. A push of the same change straight to
`main` was refused by the branch protection rules, as expected.)

`docs/ci-0071-migration-chain.patch` was the earlier fallback, for the case
where the `ci.yml` copy could not ride along. It is no longer needed and has
been removed.

## The apply record

**Applied to live: 2026-11-27, 09:10:28 WITA (01:10:28 UTC).**

The procedure that was planned:

1. Back up production.
2. Dry-run against a production snapshot — apply **twice**.
3. Apply transactionally.
4. Write the ledger row with this file's SHA-256 (the migration does not).
5. `python3 scripts/check-live-ledger.py --live` — expect PASS.
6. Rebuild the web image and check the three public pages.

### The order of events

All times UTC on 2026-11-26/27. WITA is UTC+1.

| when | what | who |
|---|---|---|
| 2026-11-26 23:17:08 | PR #315 merged to `main` as `63f21a0` | owner (`consciousclarity`) |
| 2026-11-27 00:04:27 | **the encrypted offsite backup starts** | `gustale-backup.service` |
| 2026-11-27 00:10:52 | the offsite backup completes — `Result=success`, `ExecMainStatus=0` | `gustale-backup.service` |
| 2026-11-27 00:10:25 | **the independent rollback dump** is taken (`pre-0071-20261127T001025Z.dump`) | Hermes (agent) |
| 2026-11-27 00:11 | **the dry run** on the TEST Postgres: apply, then apply again | Hermes (agent) |
| 2026-11-27 00:16 | the migration file is copied to the VPS and its sha256 re-checked there | Hermes (agent) |
| **2026-11-27 01:10:28** | **0071 applied to live** — `BEGIN` … `COMMIT`, rc=0 | Hermes (agent) |
| 2026-11-27 01:10:28 | **the procedure writes the one ledger row** — `INSERT 0 1` | Hermes (agent) |
| 2026-11-27 01:11 | `check-live-ledger.py --live` → **PASSED** | Hermes (agent) |
| 2026-11-27 01:12 | the production check: the site and the API | Hermes (agent) |

**The merge happened before the apply.** The gap between the merge and
the apply is **1 hour 53 minutes** — the time the backup took plus the
dry run.

### 1. The backup

**Two backups, because they are different things.**

#### The service backup (the offsite one)

`gustale-backup.service` was started before the apply. It uploads an
**ENCRYPTED** dump offsite, so the local `pre-*.dump` files are not
what it wrote.

```
Nov 27 08:04:36  Database uploaded: raw=4529270 encrypted=3984488
                 sha256=32d73bcf86b9dc55fd629863549ddc9c5fafd0bcd6fd9cc5ed4e774482dd2c48
Nov 27 08:10:52  SUCCESS: encrypted offsite backup complete:
                 gustale_backup_20261127T000427Z.dump.gpg
```

The gate is `Result` AND `ExecMainStatus`, not `ActiveState` — a failed
run also goes inactive:

```
Result=success
ExecMainStatus=0
ActiveState=inactive
InactiveExitTimestamp=Fri 2026-11-27 08:04:27 WITA
```

#### The independent rollback dump

The dump is written INSIDE the production container (that is where
`pg_dump` lives) and moved OUT with `docker cp` — the host and the
container do not share `/tmp`.

```bash
docker exec -u postgres shared-postgres \
  pg_dump -U postgres -d gustale --format=custom --file=/tmp/pre-0071-20261127T001025Z.dump
docker cp shared-postgres:/tmp/pre-0071-20261127T001025Z.dump \
  /home/gustale/backups/pre-0071-20261127T001025Z.dump
```

| artefact | value |
|---|---|
| path on the VPS | `/home/gustale/backups/pre-0071-20261127T001025Z.dump` |
| size | 4 529 396 bytes |
| `pg_restore --list` entries | 1719 (non-zero — the dump is not empty) |
| **sha256** | **`35839ff4ac8ec3989ce94a5a919c1214d1d33a1f8eb5cd5a80843c468544ef19`** |

The sha256 was re-checked after the `scp` down to the agent's machine
and matched byte for byte.

### 2. The dry run — applied TWICE, on the TEST Postgres

The copy lived on `gustale-test-postgres` (127.0.0.1:5434), **never**
on the production cluster. Every create and drop went through
`scripts/lib/test_pg.sh`, whose helpers refuse the live database's name
unconditionally.

```bash
source scripts/lib/test_pg.sh
test_pg_create gustale_0071_idem
docker cp /tmp/pre-0071.dump gustale-test-postgres:/tmp/pre-0071.dump
docker exec -u postgres gustale-test-postgres \
  pg_restore -U postgres -d gustale_0071_idem --no-owner --no-privileges /tmp/pre-0071.dump
```

108 public tables restored.

#### The counts before

```
claim_citations=1354   dish_dish_families=1446   dishes=1475
dish_families=306       dish_lineages=34          dish_names=2848
dish_relations=86       dish_traditions=433       geo_entities=3892
ledger_rows=57          lineages=14               media=1339
media_attachments=1338  recipes=0                 recipe_sentences=0
relation_types=13       sources=1486              statements=1354
users=3                 vocabulary_labels=35871
```

#### The FIRST apply

```
EXIT=0
psql:<stdin>:1557: NOTICE:  ATLAS_0071_PROOFS: 27 passed, 0 failed
COMMIT
```

#### The SECOND apply — a true no-op in content

```
EXIT=0
INSERT 0 0
INSERT 0 0
DO
psql:<stdin>:1557: NOTICE:  ATLAS_0071_PROOFS: 27 passed, 0 failed
COMMIT
```

**Apply 2 exits 0** — a migration that fails on the second apply is
not idempotent and must not go to live.

#### The three hashes

A raw `pg_dump --data-only | sha256sum` is **not** a good idempotence
hash on this schema, because 0071 ends with an unconditional
`updated_at = now()` on `dishes`. So the proof uses three hashes.

| hash | after apply 1 | after apply 2 | verdict |
|---|---|---|---|
| A. `pg_dump --data-only` sha256 | `6358d672cd383b561efc6a23cba367a7da4389e7520f683037b993bd550ed761` | `f4b9ef2133d1e647953bbbb7c60b0c190bb631e9ad47091e90c000ee9eb5f84e` | **differs** |
| B. content md5 over every public table/column, minus the volatile timestamps | `bcc954e6ddc30a996a89399aeafb8bb4` (677 498 branches) | `bcc954e6ddc30a996a89399aeafb8bb4` (677 498 branches) | **identical** |
| C. the data-only dump with all wall-clock timestamps normalised | `28e57aec9ba07c1c15a4e4598eaf286821d68283e017b05e7ac77b7f58c2f10b` | `28e57aec9ba07c1c15a4e4598eaf286821d68283e017b05e7ac77b7f58c2f10b` | **identical** |

**The byte-level proof.** The two dumps differ by **8 bytes** in
14 823 098 — a single `dishes.updated_at` value on `nasi-goreng`,
re-stamped:

```
A: 2026-11-27 00:16:28.986872+00
B: 2026-11-27 00:16:31.818309+00
```

#### The verdict, stated precisely

- "The second apply changes no DATA" → **YES**, and the content hash
  proves it.
- "The second apply issues zero WRITES" → **NO**. The unconditional
  `updated_at = now()` at `db/migrations/0071_atlas_publication_batch.sql:446-456`
  re-stamps one row every time.

So **0071 is idempotent in content**. The only write on the second
apply is a timestamp.

#### The counts after the first apply

Only the three tables the migration writes moved:

| table | before | after |
|---|---|---|
| `dish_lineages` | 34 | **46** |
| `lineages` | 14 | **15** |
| `sources` | 1486 | **1493** |

`dishes` (1475), `statements` (1354), `claim_citations` (1354),
`dish_dish_families` (1446), `media` (1339), `media_attachments` (1338),
`users` (3), `recipes` (0) and `ledger_rows` (57) were **unchanged**.

`ledger_rows` is 57 after both applies — the migration correctly does
not write its own row.

Both throwaway databases were dropped and their absence proved.

### 3. The apply

The file was copied to the VPS and its sha256 re-checked **there**, so
the applied file is byte-identical to the merged file:

```
8109d90d75e6087a42a99fe5fbd846d037b40bc8474bd279a0cefd83e6b039d4  db/migrations/0071_atlas_publication_batch.sql   (repo, origin/main)
8109d90d75e6087a42a99fe5fbd846d037b40bc8474bd279a0cefd83e6b039d4  /tmp/0071_atlas_publication_batch.sql           (on the VPS)
```

**The sha256 of the file as applied** — the value the ledger row carries:

```
8109d90d75e6087a42a99fe5fbd846d037b40bc8474bd279a0cefd83e6b039d4
```

The apply, by direct `psql` with `ON_ERROR_STOP=1`:

```bash
docker exec -u postgres -i shared-postgres \
  psql -U postgres -d gustale -v ON_ERROR_STOP=1 -f - < /tmp/0071_atlas_publication_batch.sql
```

```
BEGIN
INSERT 0 0
INSERT 0 0
DO
INSERT 0 1
... (the content inserts) ...
UPDATE 1
DELETE 1
INSERT 0 1
INSERT 0 7
INSERT 0 1
...
INSERT 0 6
psql:<stdin>:1557: NOTICE:  ATLAS_0071_PROOFS: 27 passed, 0 failed
DO
COMMIT
```

**`APPLY_EXIT=0`.** The whole migration is one transaction: a failure
part-way through would have rolled back everything.

`python3 scripts/check-migrations-are-transactional.py` → `OK: 58
migration(s) checked; all are wrapped in BEGIN/COMMIT.`

### 4. The independent counts

**A migration's own proofs are NOT verification.** These are fresh
queries, read back after the apply, with the agent's own predicates.

| table | before | after | |
|---|---|---|---|
| `dishes` | 1475 | 1475 | unchanged |
| `lineages` | 14 | **15** | +1 (`fried-rice-spread`) |
| `dish_lineages` | 34 | **46** | +12 |
| `sources` | 1486 | **1493** | +7 |
| `statements` | 1354 | 1354 | unchanged |
| `claim_citations` | 1354 | 1354 | unchanged |
| `dish_dish_families` | 1446 | 1446 | unchanged (5 removed, 5 added) |
| `media` | 1339 | 1339 | unchanged |
| `media_attachments` | 1338 | 1338 | unchanged |
| `recipes` | 0 | 0 | unchanged |
| `users` | 3 | 3 | unchanged |

#### The content itself, read back

| check | result |
|---|---|
| nasi-goreng's history chapters (`dish_journey_beats`) | **7** |
| nasi-goreng's description sentences | **11** |
| nasi-goreng's technique | **Stir Frying** (corrected from `steaming`) |
| `fried-rice-spread` lineage | **exists**, with **8** members |
| `stuffed-leaves` lineage | **6** members (4 new + 2 existing) |
| the `fried-rice` family | **exactly 6** members: `american-fried-rice`, `burmese-fried-rice`, `fried-tapis`, `java-rice`, `javanese-fried-rice`, `nasi-goreng` |
| the five moved dishes' OLD family memberships | **none** — the query returns empty |

The last row is the one that proves the *moves* were moves and not
adds: `dish_dish_families` has `UNIQUE (dish_id)`, so each of the five
dishes had its old row deleted inside the same transaction.

### 5. The ledger row — written by the PROCEDURE

Rule 1a: the migration file never writes `public.gus_migrations_applied`.
The procedure writes it, after the apply, with the sha256 of the exact
file applied.

```sql
BEGIN;
INSERT INTO public.gus_migrations_applied (name, applied_at, applied_by, sha256, note)
VALUES ('0071_atlas_publication_batch',
        now(),
        'Hermes',
        '8109d90d75e6087a42a99fe5fbd846d037b40bc8474bd279a0cefd83e6b039d4',
        'applied by direct psql on 2026-11-27; owner go via PR #315; backup pre-0071-20261127T001025Z.dump sha256=35839ff4ac8ec3989ce94a5a919c1214d1d33a1f8eb5cd5a80843c468544ef19; dry-run apply x2 content hash identical bcc954e6ddc30a996a89399aeafb8bb4')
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
0071_atlas_publication_batch | 2026-11-27 01:10:28.439546+00 | Hermes | 8109d90d75e6087a42a99fe5fbd846d037b40bc8474bd279a0cefd83e6b039d4
```

#### The ledger check

```bash
python3 scripts/check-live-ledger.py --live
```

```
OK    number 0067 names exactly one migration
OK    number 0068 names exactly one migration
OK    number 0069 names exactly one migration
OK    number 0070 names exactly one migration
OK    number 0071 names exactly one migration

PASSED -- every migration file has exactly one ledger row with the same
number and checksum, and every ledger row has exactly one migration file.
```

### 6. The production check

```
https://api.gustale.com/health                     200
https://gustale.com/                                200
https://gustale.com/dishes                          200
https://gustale.com/dishes/nasi-goreng              200
https://gustale.com/dishes/moussaka-greek           200
https://gustale.com/recipes                         200
https://api.gustale.com/api/dishes/nasi-goreng      200
https://api.gustale.com/api/dishes/moussaka-greek   200
```

The API container's log for the 90 minutes around the apply, searched
for `"statusCode":500` and `"level":50`:

```
0
```

**Zero.** (The search is deliberate: `grep -i "500"` matches
`responseTime:1500.234` and manufactures fake errors.)

And the content is live, not just the status code:

```
$ curl -s https://api.gustale.com/api/dishes/nasi-goreng
slug: nasi-goreng
name: Nasi Goreng
short_desc: Fried rice with garlic, shallot and chilli, tossed in a wok
or frying pan and served with egg, prawns or chicken.
```

### 7. The rollback

The rollback dump is on the VPS, outside the container, and its sha256
is recorded above:

```
/home/gustale/backups/pre-0071-20261127T001025Z.dump
35839ff4ac8ec3989ce94a5a919c1214d1d33a1f8eb5cd5a80843c468544ef19
```

To roll back 0071: restore that dump over `gustale` on the
`shared-postgres` container, and delete the ledger row
`0071_atlas_publication_batch` from `public.gus_migrations_applied`.

**Rolling back the DATA is not enough on its own** — the API and the
web images are on `63f21a0`, which contains 0071's content in its
code. A rollback that leaves the new API running against the old data
serves the restored content correctly (0071 changed no schema), so
this is a data-only operation.

**The migration file is FROZEN now** — Rule 11. A fix goes into a new
number.

## Files

- `db/migrations/0071_atlas_publication_batch.sql` — the migration
- `scripts/generators/gen-0071.py` — the generator that writes it
- `scripts/dryrun-remote-migration.sh` — the remote dry run, on the
  live-database-defaults allowlist with a reason, like its local twin
  `scripts/dryrun-migration.sh`
- `docs/0071-PR-DESCRIPTION.md` — the public wording, for the owner
