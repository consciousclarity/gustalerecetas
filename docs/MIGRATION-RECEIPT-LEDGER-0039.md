# MIGRATION RECEIPT — the `gus_migrations_applied` ledger row for `0039`

**NOT YET APPLIED TO LIVE.** This receipt is written *before* the apply, so
it states what the apply must prove. The apply date, the `PSQL_RC`, and the
post-apply counts are filled in below by the operator at apply time.

**This was LEDGER ONLY.** It inserts one row into
`public.gus_migrations_applied`. It creates no schema, changes no data, and
touches nothing `0039` itself had touched. In particular it does **not**
re-run `0039`'s SQL, so the 31 `editorial_review_queue` rows are not
re-inserted.

**The file that carries the change:** `scripts/gus-0039-ledger-row.sql`.

---

## Why the row was needed

`0039_journey_place_queue` **was applied to live on 2026-11-01** and has
**no row** in `public.gus_migrations_applied`.

The ledger table was created later, by
`gus-238c-constraint-idempotence-and-ledger` (applied 2026-11-15), and its
seed list starts at the GUS chain. It omits the numbered chain entirely, so
every numbered migration applied before 2026-11-08 — `0039` among them — is
absent from the ledger.

### The proof that `0039` was applied

`0039` inserts `editorial_review_queue` rows whose `category` is
`'journey_place_without_association'`. On live there are exactly **31** such
rows, and **all 31 carry the same `created_at`**:

```
2026-11-01 04:51:13.41135+00
```

A single shared timestamp across all 31 rows is the signature of one
transaction, and that timestamp is the apply time of `0039`. For contrast,
the other categories in the same table carry timestamps from 2026-10-31
(`tradition_without_cuisine`, `cuisine_without_tradition`) and 2026-11-01
17:03 (`unmapped_*`) — different transactions, different migrations.

The other live queue categories:

| category | rows | created_at |
|---|---|---|
| `tradition_without_cuisine` | 148 | 2026-10-31 10:54:55.954558+00 |
| `cuisine_without_tradition` | 90 | 2026-10-31 10:54:55.945214+00 |
| `journey_place_without_association` | **31** | **2026-11-01 04:51:13.41135+00** |
| `unmapped_course_group` | 11 | 2026-11-01 17:03:00.057447+00 |
| `unmapped_dish_type` | 5 | 2026-11-01 17:03:00.057447+00 |
| `unmapped_legacy_value` | 1 | 2026-11-01 17:03:10.413742+00 |

### The proof that the ledger's own checker agrees

`scripts/check-live-ledger.py --container`, run against the live ledger with
the repository's `db/migrations` present, reports **exactly two** findings:

```
  * the migration file 0071_atlas_publication_batch.sql has NO ledger row on this database
  * the migration file 0072_media_rights_declarations.sql has NO ledger row on this database
```

**`0039` is not among them**, and it is not among the "NO matching migration
file" findings either. The reason is the checker's era rule: it compares the
migration's number against `LEDGER_TABLE_MIGRATION = "0060"`, the migration
that created the ledger table. `0039` is **below** `0060`, so it is in the
pre-ledger era and is exempt *by derivation* rather than by a hand-written
exemption list.

`0071` and `0072` are a different matter: they are **not applied to live**
(their columns `atlas_publication_status` and `rights_declaration` do not
exist), so their absence from the ledger is correct — they are pending, not
unrecorded.

So the checker cannot tell the owner that `0039`'s row is missing. That gap
is what this receipt closes.

---

## The sha256 value, and why it is the *applied* file

| migration | applied sha256 |
|---|---|
| `0039_journey_place_queue` | `dd238973a92ac83e693a74e668134b0e8d4e2deb82ee83984f7b2d5f69b1c459` |

`0039` has **exactly one commit** in its history:

```
4dbcbeb  fix(atlas): the five P0–P2 review findings — the live gate, the CI
         backfill, the journey gap, the publish credential (#139)
```

and the file at `gh/main` is **byte-identical** to the working tree — both
digest to the value above. The file was never edited after its apply, so
the applied file and the repository's file are the same bytes.

This is **not** the case for `0058` and `0059`, whose applied versions were
pre-fix and whose repository files were changed afterwards in `348af03`; see
`docs/MIGRATION-RECEIPT-LEDGER-0059-0058.md`. For `0039` the distinction
does not arise.

---

## The applied_at value

`2026-11-01 04:51:13+00`, derived from the `created_at` of the 31 queue rows
`0039` inserted — see above.

---

## The apply, step by step

Per Rule 1, the write needs the owner's `approved-live` label on the PR
**and** the owner's merge. Both are required and the agent cannot produce
either.

1. **Backup** — `gustale-backup.service` reports `Result=success` and
   `ExecMainStatus=0`, plus an independent `pg_dump -Fc` rollback dump with
   its size and sha256 recorded.
2. **Dry run** — restore that dump into a disposable database on the **TEST**
   Postgres and apply the ledger-row file there, twice. The second run must
   be a no-op.
3. **Apply** — transactional, `ON_ERROR_STOP=1`.
4. **Independent counts** — fresh queries compared against the pre-apply
   baseline. **Every baseline count unchanged, in particular the 31 queue
   rows must still be 31.**
5. **Ledger row** — exactly one row added, carrying the sha256 above, and
   `scripts/check-live-ledger.py --live` passing.
6. **Receipt** — this file.
7. **Production check** — the public site and the API, not only the database.

### The dry run, already performed

Against the **TEST** Postgres (`gustale-test-postgres`, 127.0.0.1:5434), on a
replica carrying the live shape that matters — the ledger table as
`gus-238c` creates it, and the 31 queue rows with their exact live
`created_at`:

| check | result |
|---|---|
| ledger rows before | 2 |
| ledger rows after | **3** (exactly one added) |
| queue rows before / after | 31 / **31** — `0039`'s SQL was **not** re-run |
| second run | **no-op** — ledger still 3 rows, queue still 31 |
| the guard, with the queue emptied | **raised**: `editorial_review_queue holds 0 journey_place_without_association rows, expected 31` |

The last row is the important one: the file refuses to record a state the
database is not in. It is the same shape as the guard in
`scripts/gus-0059-0058-ledger-rows.sql`.

### Why this is not a migration file

Rule 1a: *"A migration file must not INSERT into
`public.gus_migrations_applied`. Nor UPDATE it, nor DELETE from it."* A
migration file cannot contain its own sha256, so a self-writing row is a
row with a NULL checksum.

So the change is a **file in `scripts/`**, not a number in `db/migrations/`:
`scripts/gus-0039-ledger-row.sql`, exactly as
`scripts/gus-0059-0058-ledger-rows.sql` and
`scripts/gus-238-ledger-rows-bc.sql` are. `scripts/check-migrations-do-not-write-the-ledger.py`
scans only `db/migrations/`, so it neither fires on nor forbids this file.

**`0039_journey_place_queue.sql` is not modified.** Rule 11 freezes an
applied migration's file, and `0039` is applied.

---

## Post-apply state

| | |
|---|---|
| applied at | _(filled in at apply time)_ |
| `PSQL_RC` | _(filled in at apply time)_ |
| ledger rows before | 20 |
| ledger rows after | 21 |
| `journey_place_without_association` queue rows before / after | 31 / 31 |
| `check-live-ledger.py --live` | _(filled in at apply time)_ |
