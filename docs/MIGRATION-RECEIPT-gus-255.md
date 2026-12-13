# MIGRATION RECEIPT — gus-255-ai-illustration-flag-backfill

**APPLIED TO LIVE AND VERIFIED.** This receipt records the artefact, the
rehearsal, the apply and the read-back verification. The apply was
performed on the live database through the same gated path as its
predecessors, and the state below was measured on live afterwards with
read-only queries.

## THE ARTEFACT

| | |
|---|---|
| Migration | `db/migrations/gus-255-ai-illustration-flag-backfill.sql` |
| sha256 | `7d72a5ebfa4479b2a4822317f7bf1ba3d85d17f324a9a5567dd4c1b803a8ae78` |
| Ledger row | `gus-255-ai-illustration-flag-backfill` — applied 2026-12-13 15:19:42 UTC |
| Ledger note | `Applied live via apply-migration-live.sh (PR #474)` |
| PR | #474, merged as `fd2db83` |

## THE DEFECT

Ten rows in the `media` table carry the licence `AI-generated` and the
credit `AI illustration - MiniMax image-01 - 2026-10-17`. Their boolean
`is_ai_illustration`, however, is **false on every one of them**.

The column and the licence disagree about the same rows:

| column | value on all ten |
|---|---|
| `license` | `AI-generated` |
| `credit` | `AI illustration - MiniMax image-01 - 2026-10-17` |
| `is_ai_illustration` | **false** |

That column is not decoration. It is what distinguishes an AI
illustration from an archival scan, and the reader-facing and editorial
paths branch on it. A row that says it is an AI illustration in its
licence, and in its credit, and in its own asset history, while the
boolean says it is not, is a row classified two ways at once.

The column was added with `NOT NULL DEFAULT false`, and that default is
**correct**: a media row is not an AI illustration until something says
it is. The ten rows were produced by the image pipeline, and the
pipeline wrote the licence and the credit but never set the boolean, so
the default stood.

## THE TEN ROWS

Each row was read from live, one per dish, and each row's own licence
was checked against it:

| dish | `is_ai_illustration` (before) |
|---|---|
| `babi-guling` | false |
| `gado-gado` | false |
| `nasi-goreng` | false |
| `pempek` | false |
| `rawon` | false |
| `rendang` | false |
| `sambal` | false |
| `satay` | false |
| `sate-lilit` | false |
| `soto-ayam` | false |

Across the whole `media` table: **1340** rows, of which these ten carry
the `AI-generated` licence, and of which **zero** carry
`is_ai_illustration = true`.

## THE FIX

Set `is_ai_illustration = true` on exactly those ten rows. **Nothing
else is touched**: no row is added, removed or moved; no credit,
licence or any other column is written; no row outside the list is
written, even if its licence mentions AI in another way; and the update
is keyed on the row's exact UUID and on the condition that the flag is
not already true.

## THE REHEARSAL

Rehearsed against a **copy of live's own media shape**, taken with a
read-only SELECT — all 1340 rows, with their ids, storage keys,
licences, credits and flags — loaded into a scratch database. Live was
not written to at any point.

| shape | result |
|---|---|
| live's real media shape, first run | 10 rows present, 10 flagged, **3 proofs passed, 0 failed** |
| live's real media shape, second run | 10 rows present, 0 needing the flag, 0 written, **3 proofs passed** |
| the ten rows absent (the CI fixture shape) | 0 rows present, 0 written, **3 proofs passed** |
| a target row whose licence is *not* `AI-generated` | **P2 failed, transaction rolled back**, row unchanged |

A row-by-row comparison against the copy showed **exactly ten rows
changed**, and on every one of them the only column that moved was the
flag:

| column | rows changed |
|---|---|
| `is_ai_illustration` | **10** |
| `credit` | 0 |
| `license` | 0 |
| `storage_key` | 0 |

The `media` row count was **1340 before and 1340 after** — the declared
delta is `media +0`.

## THE PROOFS

Three, each conditional on the row being **present**. The CI migration
chain's fixture database does not carry these ten media rows, and a
proof that asserted an absolute count would fail there for the wrong
reason, and would make this migration depend on rows it does not own.

| proof | what it asserts |
|---|---|
| **P1** | every target row that is present carries `is_ai_illustration = true` — an update that matched nothing while the row still needed it fails here |
| **P2** | every target row that is present still carries the licence `AI-generated` — the flag now agrees with the licence, and a row with some other licence means the flag was set on a row this migration was never measured against |
| **P3** | the number of rows **changed** equals the number that **needed** the change, measured before the write — so a second run changes nothing, and a write that reported success but changed nothing still fails |

The migration reports its proofs as
`GUS255_AI_ILLUSTRATION_FLAG_PROOFS: 3 passed, 0 failed`, and the CI
wiring requires that exact line, plus a non-zero pass count, so a
migration whose proofs did not run cannot pass.

## THE WIRING

The migration is registered everywhere its predecessor is:

- the migration chain manifest, as `phase = "chain"`;
- the CI migration chain, which runs it and asserts the proof marker;
- the CI workflow's own database job, which runs it and asserts the
  proof marker;
- the local reproduction script, which runs it and asserts the proof
  marker;
- the live declared-changes file, bound to the sha256 above with the
  measured delta `media +0`.

## THE ORDERING CONSTRAINT

**This migration runs after 0074, not with the other GUS migrations, and
that is a requirement rather than a preference.**

0074 is what **creates** `media.is_ai_illustration` — it adds the column
with `NOT NULL DEFAULT false`. A migration placed before 0074 has run
therefore fails with:

```
ERROR:  column "is_ai_illustration" does not exist
```

The first attempt at this PR put the migration with the other GUS
migrations, and CI's own fixture caught it: the chain job and the
live-migration gate both failed with exactly that error. The migration
was correct; its **place in the chain** was not.

So the migration, its manifest entry and all three CI wirings sit after
0074:

| where | placement |
|---|---|
| the chain manifest | after the 0074 entry — the manifest's order must be the order the chain script applies, and the manifest validator enforces it |
| the CI migration chain | after the 0074 run and its proof checks |
| the CI workflow's database job | after the 0074 step |
| the local reproduction script | after the 0074 run |

The ordering was verified by replaying the sequence on a scratch
database: with the column absent the migration fails with the error
above, and with 0074's `ALTER` applied first it runs, flags the row
and passes its proofs.

## WHAT THE APPLY NEEDED

The apply took the same gated path as its predecessors:
`scripts/apply-migration-live.sh` takes a snapshot, checks the fixture
is not on live, dry-runs the migration and the count check against a
restore of live on the dedicated test database, then applies the
migration and the count check **in one transaction**, and verifies the
counts back on a separate connection.

The delta to declare was `media +0`, measured above, and the read-back
agrees: the `media` row count is 1340 after the apply, exactly as it
was before it.

## THE LEDGER ROW

`gus-255-ai-illustration-flag-backfill`, applied 2026-12-13 15:19:42
UTC, with the note `Applied live via apply-migration-live.sh (PR #474)`.

The ledger holds 74 rows after the apply. The row before it was
`gus-254-clean-media-credit-emails`, applied 2026-12-09.

## THE PRODUCTION CHECK

The checks below were run against the live database with read-only
queries after the apply, and are what this receipt's claim rests on.

**The ten rows carry `is_ai_illustration = true`, and their licences and
credits are unchanged.** All ten were read back individually:

| storage key | licence | credit | `is_ai_illustration` |
|---|---|---|---|
| `dishes/babi-guling/cover-1536w.webp` | `AI-generated` | `AI illustration - MiniMax image-01 - 2026-10-17` | **true** |
| `dishes/gado-gado/cover-1536w.webp` | `AI-generated` | `AI illustration - MiniMax image-01 - 2026-10-17` | **true** |
| `dishes/nasi-goreng/cover-1536w.webp` | `AI-generated` | `AI illustration - MiniMax image-01 - 2026-10-17` | **true** |
| `dishes/pempek/cover-1536w.webp` | `AI-generated` | `AI illustration - MiniMax image-01 - 2026-10-17` | **true** |
| `dishes/rawon/cover-1536w.webp` | `AI-generated` | `AI illustration - MiniMax image-01 - 2026-10-17` | **true** |
| `dishes/rendang/cover-1536w.webp` | `AI-generated` | `AI illustration - MiniMax image-01 - 2026-10-17` | **true** |
| `dishes/sambal/cover-1536w.webp` | `AI-generated` | `AI illustration - MiniMax image-01 - 2026-10-17` | **true** |
| `dishes/satay/cover-1536w.webp` | `AI-generated` | `AI illustration - MiniMax image-01 - 2026-10-17` | **true** |
| `dishes/sate-lilit/cover-1536w.webp` | `AI-generated` | `AI illustration - MiniMax image-01 - 2026-10-17` | **true** |
| `dishes/soto-ayam/cover-1536w.webp` | `AI-generated` | `AI illustration - MiniMax image-01 - 2026-10-17` | **true** |

Ten rows carry the licence, and **ten rows carry the flag** — the
disagreement the migration existed to fix is gone. No row outside the
ten carries the flag: the count of rows with `is_ai_illustration = true`
anywhere in `media` is **10**, which is the same ten.

**The `media` row count is unchanged at 1340.** The declared delta was
`media +0`, and the read-back agrees.

**The export is unchanged, and its privacy scan still passes.** The
latest Open Data v1 build was re-verified against live with
`scripts/test-export-open-data-live.sh` and the live DSN:

```
manifest: 1.0.0, build 742922440687
fingerprint: 742922440687...
verified 45 file checksums
sqlite: 53 tables and views
sqlite: 1435 distinct dish slugs
live: 1435 published, 40 not published; exported set matches exactly
sqlite: 3 place associations, all evidenced
sqlite: v_dish_media has 1311 row(s)
jsonld: 1435 nodes
jsonld: every @id is on https://gustale.com/
jsonld: no forbidden column name is a key
manifest: 0 media credit(s) contain an email address
sqlite: every exported source_id resolves to an exported source

ALL CHECKS PASS
```

**The host is healthy.** `scripts/hermes/ops-health-check.sh` reports
**healthy — 0 FAIL, 0 WARN**, with disk at 41% and every deployed
artefact in sync with its source.

## A NOTE ON THE ORDERING OF THIS RECEIPT

This receipt was written before the apply and updated after it. Between
those two moments the truth on the host changed: the migration was
merged but not yet applied, and a read-only check at that point found
the ten flags still `false` and no ledger row. The apply then ran, and
the ledger row records it at 15:19:42 UTC.

So the receipt's earlier statement — that the apply was outstanding —
was accurate when it was written, and it is replaced here rather than
edited around. The verification above is what live says now, and it was
measured after the apply.

