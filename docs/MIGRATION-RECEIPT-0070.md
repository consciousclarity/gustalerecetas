# MIGRATION RECEIPT — `0070_media_rights_fields.sql`

**Adds the four archival-scan rights columns to `public.media`.**

**APPLIED TO LIVE: 2026-11-24, 08:44:16 WITA (06:44:16 UTC)**

Applied by the agent (Hermes), under the full Rule 1 procedure. The
`approved-live` label was on PR #311 and PR #311 was merged **before**
the apply — the order Rule 1 requires. Unlike 0069, nothing here was
applied early.

**This is the first migration applied under Rule 1a.** The migration
file does **not** write its own ledger row. The *procedure* wrote it,
after the apply committed, carrying the sha256 of the file as applied.

---

## The order of events

All times UTC on 2026-11-24. WITA is UTC+1.

| when | what | who |
|---|---|---|
| 06:01:03 | `approved-live` label added to PR #311 | owner (`consciousclarity`) |
| 06:24:32 | PR #311 merged to `main` as `86e8098` | owner (`consciousclarity`) |
| 06:30:09 | **the encrypted offsite backup starts** (`gustale_backup_20261124T063009Z.dump.gpg`) | `gustale-backup.service` |
| 06:38:42 | the offsite backup completes — `Result=success`, `ExecMainStatus=0` | `gustale-backup.service` |
| 06:42 | **the independent rollback dump** is taken (`pre-0070-20261124T064200Z.dump`) | Hermes (agent) |
| 06:43 | **the dry run** on the TEST Postgres: apply, then apply again | Hermes (agent) |
| 06:43 | the migration file is copied to the VPS and its sha256 re-checked there | Hermes (agent) |
| **06:44:16** | **0070 applied to live** — `BEGIN` … `COMMIT`, rc=0 | Hermes (agent) |
| 06:44:16 | **the procedure writes the one ledger row** — `INSERT 0 1` | Hermes (agent) |
| 06:45 | `check-live-ledger.py --live` → **PASSED** | Hermes (agent) |
| 06:46 | the production check: the site and the API | Hermes (agent) |

**Every step happened after both the label and the merge.** The gap
between the merge (06:24:32) and the apply (06:44:16) is 19 minutes
44 seconds — the time the backup took.

---

## 1. The backup

**Two backups, because they are different things.**

### The service backup (the offsite one)

`systemctl start gustale-backup.service`:

```
[INFO] === Starting encrypted Gustale offsite backup 20261124T063009Z ===
[INFO] Database uploaded: raw=4522609 encrypted=3979146
       sha256=6b9da6ae6980361a498395e3b9512ccf65baa5795ab219cad57f37f8c8746140
[INFO] SUCCESS: encrypted offsite backup complete: gustale_backup_20261124T063009Z.dump.gpg
[INFO] gustale-backup.service: Deactivated successfully.
```

`Result=success`, `ExecMainStatus=0`.

### The independent rollback dump

The service writes the **encrypted offsite** artefact, not the local
plain dump, so the rollback dump had to be taken separately — the
procedure asks for an *independent* one.

```
/home/gustale/backups/pre-0070-20261124T064200Z.dump
size   4,522,655 bytes
sha256 884d7271dca74bd9d1a3613271238146ccf766fcddc152d8920025e84d94dd02
```

Taken with `docker exec -u postgres shared-postgres pg_dump -Fc -d gustale`
in the production container. `PGDUMP_RC=0`.

---

## 2. The dry run — applied TWICE, on the TEST Postgres

`scripts/dryrun-migration.sh` assumes the production Postgres is
**local** (it does `docker exec shared-postgres pg_dump`). On this
machine the production cluster is on the VPS and only the test
Postgres is local, so the same three steps were run across the two
hosts by **two** scripts:

- `scripts/hermes/dryrun-remote-snapshot.sh` — the **read-only** step.
  It takes `pg_dump -Fc` of live inside the production container on the
  VPS, copies it out and `scp`s it down, and reports its size and
  sha256.
- `scripts/hermes/dryrun-0070-remote.sh` — the rest. It takes the
  finished snapshot as a **parameter** and never touches production
  itself.

**Why the snapshot is a parameter and not a step.** A read of live is
the one operation that must be visible as such, in its own file. The
first version of the dry-run script took the live read itself, and
`scripts/check-no-live-db-defaults.py` refused it — correctly:

```
FAIL  scripts/hermes/dryrun-0070-remote.sh: DROPs a database or a
      role (DROP DATABASE) without refusing the live database as a
      target
FAIL  scripts/hermes/dryrun-0070-remote.sh: names the live database
      but does not import scripts/lib/db_guard.py
```

Both findings were true and the fix was structural, not cosmetic:

- the creates and drops now go through `scripts/lib/test_pg.sh`, whose
  `test_pg_create` / `test_pg_drop` **refuse the live database's name
  unconditionally** — so the script cannot drop `gustale` on any
  container, by construction rather than by intent;
- the live read moved into its own file, so the dry run script has no
  live database target at all.

**CI caught this, and it was the CI gate working.** The first push of
PR #313 failed the `Lint + typecheck` job on exactly this step:

```
failure  Lint + typecheck
         STEP FAILED: No diagnostic may default to the live database
```

So the split is not a stylistic preference — it is what the live
database guard demands.

The three steps, across the two hosts:

1. a read-only `pg_dump` of live, taken in the production container on
   the VPS, copied out and `scp`'d down;
2. restored into a **throwaway database on the local TEST Postgres**
   (`gustale-test-postgres`, 127.0.0.1:5434) — never on the
   production cluster, because `CREATE DATABASE` / `DROP DATABASE`
   are cluster-scoped and that cluster hosts the live database and
   five others;
3. the migration applied **twice** with `ON_ERROR_STOP=1`.

### The counts before

```
CATEGORIES=152   DISHES=1475   LEDGER_ROWS=19
MEDIA_TOTAL=1339  MEDIA_ATTACHMENTS=1338   RIGHTS_COLUMNS=0
```

### The FIRST apply

```
BEGIN / ALTER TABLE ×4 / COMMENT ×4 / DO / DO / COMMIT
NOTICE:  CONFIRMED: the four rights columns exist on media and are all text
NOTICE:  CONFIRMED: all four rights columns are nullable
NOTICE:  CONFIRMED: no row claims rights without a source URL and a holding institution
NOTICE:  MEDIA_RIGHTS_PROOFS: 3 passed, 0 failed
```

### The SECOND apply — a true no-op

```
NOTICE:  column "rights_statement" of relation "media" already exists, skipping
NOTICE:  column "source_url" of relation "media" already exists, skipping
NOTICE:  column "holding_institution" of relation "media" already exists, skipping
NOTICE:  column "rights_credit" of relation "media" already exists, skipping
NOTICE:  MEDIA_RIGHTS_PROOFS: 3 passed, 0 failed
```

**The counts after the second apply were identical to the ones after
the first** — 1339 media rows, 1338 attachments, 1475 dishes, 152
categories, 19 ledger rows, 4 rights columns.

**The ledger on the copy**

```
0070 rows on the copy: 0
```

**This is the Rule 1a check, and it passed in practice, not only on
paper**: the migration applied twice on a copy of live and still wrote
no ledger row. The row was written afterwards, by the procedure, on
live.

> **A note on re-running the dry run.** The snapshot the dry run uses
> is a copy of live **as it is when the snapshot is taken**. The run
> above was taken BEFORE the apply, so its copy had 19 ledger rows and
> no 0070 row. If you re-run the dry run now, the snapshot carries the
> 0070 row the procedure wrote, and the copy will show
> `LEDGER_ROWS=20` and `0070 rows on the copy: 1` — because the row
> is already on live, not because the migration wrote one. **The proof
> that the migration does not write its own row is the *second* apply
> on a copy that already has the row:** the row count does not change
> between apply 1 and apply 2.

The throwaway database was dropped on exit (`remaining copies: 0`).

---

## 3. The apply

The file was copied to the VPS and its sha256 re-checked **there**, so
the checksum in the ledger is the checksum of the file as applied:

```
LOCAL_SHA=487040f2319cd91e401acf00ebd1d00718267679f6b45d06e928f769be0976e6
REMOTE   =487040f2319cd91e401acf00ebd1d00718267679f6b45d06e928f769be0976e6
```

The migration is one transaction (`BEGIN;` … `COMMIT;` inside the
file), applied with `ON_ERROR_STOP=1`:

```
BEGIN
ALTER TABLE
ALTER TABLE
ALTER TABLE
ALTER TABLE
COMMENT
COMMENT
COMMENT
COMMENT
NOTICE:  CONFIRMED: the four rights columns exist on media and are all text
NOTICE:  CONFIRMED: all four rights columns are nullable
NOTICE:  CONFIRMED: no row claims rights without a source URL and a holding institution
DO
DO
NOTICE:  MEDIA_RIGHTS_PROOFS: 3 passed, 0 failed
COMMIT
```

`APPLY_RC=0`.

**The proofs are three, not four.** The fourth — "the ledger holds
exactly one row for 0070" — was removed before the merge, because
under Rule 1a the row does not exist while the migration runs. It is
proved by the procedure instead, below.

---

## 4. The independent counts

Fresh queries of my own, not the migration's internal proofs. **The
pre-apply baseline was taken BEFORE the apply**, on live.

| count | before | after | verdict |
|---|---|---|---|
| `media` rows | 1339 | 1339 | unchanged |
| `media` rows with a `credit` | 1339 | 1339 | unchanged |
| `media` rows with a `license` | 1339 | 1339 | unchanged |
| `media_attachments` | 1338 | 1338 | unchanged |
| `dishes` | 1475 | 1475 | unchanged |
| `categories` | 152 | 152 | unchanged |
| ledger rows | 19 | 19 | unchanged (the row came next) |
| rights columns on `media` | 0 | 4 | the migration |
| rows claiming rights without backing | — | 0 | correct |
| rows with a non-NULL `rights_statement` | — | 0 | correct |
| rows with a non-NULL `source_url` | — | 0 | correct |
| rows with a non-NULL `holding_institution` | — | 0 | correct |
| rows with a non-NULL `rights_credit` | — | 0 | correct |

**Every baseline count is unchanged.** The migration is additive in the
strict sense: it adds four nullable columns and rewrites no row. All
four are NULL for all 1339 existing rows, so every row keeps working
exactly as it did and every page keeps rendering the cover it renders.

---

## 5. The ledger row — written by the PROCEDURE

```sql
INSERT INTO public.gus_migrations_applied
       (name, applied_at, applied_by, sha256, note)
VALUES ('0070_media_rights_fields', now(), 'Hermes',
        '487040f2319cd91e401acf00ebd1d00718267679f6b45d06e928f769be0976e6',
        'receipt docs/MIGRATION-RECEIPT-0070.md');
```

`INSERT 0 1` — **exactly one row.**

Read back from live:

```
name|applied_at|applied_by|sha256|note
0070_media_rights_fields|2026-11-24 06:44:16.262997+00|Hermes|
487040f2319cd91e401acf00ebd1d00718267679f6b45d06e928f769be0976e6|
receipt docs/MIGRATION-RECEIPT-0070.md
(1 row)

total ledger rows: 20
```

The ledger went from 19 rows to 20. The checksum is the sha256 of the
file **as applied**, verified on the VPS before the apply.

### The ledger check

```
$ python3 scripts/check-live-ledger.py --live
...
  OK    number 0067 names exactly one migration
  OK    number 0068 names exactly one migration
  OK    number 0069 names exactly one migration
  OK    number 0070 names exactly one migration

PASSED -- every migration file has exactly one ledger row with the same
number and checksum, and every ledger row has exactly one migration file.

LEDGER_CHECK_RC=0
```

---

## 6. The production check

The site and the API, not just the database.

| what | result |
|---|---|
| `https://api.gustale.com/health` | **200** |
| `https://api.gustale.com/api/dishes/nasi-goreng` | **200** |
| `https://api.gustale.com/api/dishes?limit=3` | **200** |
| `https://api.gustale.com/api/atlas/counts` | **200** |
| `https://api.gustale.com/api/categories` | **200** |
| `https://api.gustale.com/api/places` | **200** |
| `https://gustale.com/` | **200** |
| `https://gustale.com/dishes/nasi-goreng` | **200** |
| the media file `https://gustale.com/media/dishes/nasi-goreng/cover-1536w.webp` | **200**, `image/webp`, 105,862 bytes |

The dish page still references its cover (`cover-1536w.webp`), and the
media payload still carries every field it carried before —
`altText`, `attachedAt`, `attachmentId`, `byteSize`, `credit`, `height`,
`license`, `mediaId`, `mimeType`, `position`, `publicUrl`, `role`,
`storageKey`, `uploadedAt`, `variants`, `variantsUrls`, `width`.

The API container is **healthy**, and there are **no errors in the API
log** since the apply.

---

## 7. What is NOT in this migration

Worth stating, because the four columns could be mistaken for more
than they are.

- **It does not backfill anything.** All four columns are NULL for all
  1339 rows. The rights data for the existing scans is not in the
  database yet; the Atlas writer writes it when a record is published.
- **It does not enforce the §7 allowlist.** `rights_statement` is
  free text with no CHECK constraint, because the table also holds
  covers (769 of them) whose licence is CC BY-SA — a legitimate licence
  for a cover and a banned one only for an archival scan. A database
  CHECK cannot tell a scan from a cover; `check_atlas.py` can, and does.
- **It does not change any page.** No route reads the new columns yet.

---

## 8. The CI guard is active

`scripts/check-migrations-do-not-write-the-ledger.py` fails the build
if any migration from 0070 on writes the ledger. It is in
`ci.yml` on `main` (the owner applied
`docs/ci-ledger-writer-check.patch`), and its own test runs first,
because a gate that cannot fail is not a gate.

**0070 is the first migration that obeys the rule the guard
enforces** — and it is the first one the guard protects. Its own
ledger row was written by the procedure, after the apply, with a real
checksum and no NULL patch afterwards.

---

## 9. Files

| file | what |
|---|---|
| `db/migrations/0070_media_rights_fields.sql` | the migration, as applied |
| `scripts/hermes/dryrun-remote-snapshot.sh` | the read-only live snapshot (the only part that touches production) |
| `scripts/hermes/dryrun-0070-remote.sh` | the dry run on the split topology (never touches production) |
| `scripts/check-migrations-do-not-write-the-ledger.py` | the Rule 1a guard |
| `scripts/test-check-migrations-do-not-write-the-ledger.py` | its test (11 cases) |
| `docs/ci-ledger-writer-check.patch` | the owner-applied CI patch |
| `docs/RULES.md` Rule 1a | the convention |
| `docs/AGENT-RUNBOOK.md` §1 step 5 | the procedure |

**Rule 11 applies from now on: this file is frozen.** A defect found
after the apply is repaired by a **new** migration, never by editing
this one.

---

## 10. The receipt's own PR

**PR #313** — `docs/0070-receipt-and-atlas-cards` →
[consciousclarity/gustale.com#313](https://github.com/consciousclarity/gustale.com/pull/313).

It carries this receipt, the three blocked Atlas cards, and the two
dry-run scripts.

**Its CI, at head `ec498bb`:**

```
PR #313  head=ec498bbfc01b  branch=docs/0070-receipt-and-atlas-cards
   CI: success / completed  run=1088  CI  at ec498bbfc01b
       [ok  ] Lint + typecheck
       [ok  ] Tests (vitest + postgis)
       [ok  ] Accessibility gate (axe)
       [ok  ] Docker build (gustale-web-geo)
       [ok  ] Docker build (gustale-api)
       [skip] Deploy to Hostinger
   CI: success / completed  run=478  Live approval  at ec498bbfc01b
       [ok  ] Live approval gate
```

`Deploy to Hostinger` is **skipped** — a docs-and-scripts PR does not
rebuild the site, and the live site was verified directly in §6
instead.

**The first push of this PR failed CI, and that failure was worth
having.** The `Lint + typecheck` job refused the dry-run script for
reaching live (see §2). The fix was to move the live read into its own
file and route every create and drop through `scripts/lib/test_pg.sh`.
So the CI gate did exactly what it is for: it stopped a script that
could have named the live database from reaching `main`.

---

## 11. The timeline

| when (UTC) | what |
|---|---|
| 06:01:03 | PR #311 labelled `approved-live` |
| 06:24:32 | PR #311 merged as `86e8098` |
| 06:30:09 | the backup service finished (`Result=success`, `ExecMainStatus=0`) |
| 06:41 | the independent rollback dump taken (4,522,655 bytes) |
| 06:42 | the dry run, twice, on the test Postgres — `DRYRUN_OK=1` |
| 06:44:16 | **the apply to live** — `BEGIN` … `COMMIT`, `MEDIA_RIGHTS_PROOFS: 3 passed, 0 failed` |
| 06:44:20 | the counts compared: unchanged |
| 06:44:40 | the procedure wrote the one ledger row |
| 06:45 | `check-live-ledger.py --live` → **PASSED** |
| 06:46 | the production check — every endpoint 200 |
| 07:10 | PR #313's axe gate: 0 violations across 8 pages × 2 viewports |

**The label and the merge both precede the apply.** The order was:
label 06:01 → merge 06:24 → apply 06:44.
