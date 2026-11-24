# 0071 — the Atlas publication batch

**Status:** prepared, not applied. The PR is open and awaits the owner's
`approved-live` label and merge.

**Date:** 2026-11-24
**Author:** Hermes Agent, for Alejandro
**Migration:** `db/migrations/0071_atlas_publication_batch.sql` (1393 lines)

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

## Apply procedure (after the owner labels and merges)

1. Back up production.
2. Dry-run against a production snapshot: `bash scripts/dryrun-remote-migration.sh db/migrations/0071_atlas_publication_batch.sql` — expect `DRYRUN_OK=1`.
3. Apply transactionally.
4. Write the ledger row with this file's SHA-256 (the migration does not).
5. `python3 scripts/check-live-ledger.py --live` — expect PASS.
6. Rebuild the web image and check the three public pages.

## Files

- `db/migrations/0071_atlas_publication_batch.sql` — the migration
- `scripts/generators/gen-0071.py` — the generator that writes it
- `scripts/dryrun-remote-migration.sh` — the remote dry run, on the
  live-database-defaults allowlist with a reason, like its local twin
  `scripts/dryrun-migration.sh`
- `docs/0071-PR-DESCRIPTION.md` — the public wording, for the owner
