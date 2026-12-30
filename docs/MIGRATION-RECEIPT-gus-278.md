# Migration receipt: gus-278-bakso-notes-adopted

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-278-bakso-notes-adopted.sql`, sha256
  `42ac24c1f37706e55f451afa12f9224713da9d87c80f64acf22c99d4ecbf3967`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt` (`dish_practice_notes +0`,
  `dishes +0`), and the ledger row on live.
- Authorisation: PR #690, the owner's `approved-live` label, merged
  2026-12-30T05:01:29Z; the owner then directed the apply (2026-12-30).
  The file was first merged in #688 and re-bound by #690; the version on
  `main` is the one that was applied.
- Ordering: this link adopts two practice notes for bakso, so it runs
  BEFORE the bakso depth bundle, which is bound to those rows.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- `gustale-backup.service`: `Result=success`, `ExecMainStatus=0`, run of
  2026-12-30 09:10:01 → 09:18:52 WITA.
- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-278.dump` (`pg_dump -Fc`, 5,089,202 bytes, sha256
  `2945e173ad1524d98e9f871f637defd4fe56d9de9835a86554525351b76ae136`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-278_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-278: 3 change(s) landed this run`,
  `GUS278_BAKSO_NOTES_ADOPTED_PROOFS: 2 passed, 0 failed`.
- Run 2 (idempotence, same copy): `gus-278: 0 change(s) landed this run`,
  proofs 2 passed / 0 failed, and no row count moved.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-278: 3 change(s) landed this run`,
  `GUS278_BAKSO_NOTES_ADOPTED_PROOFS: 2 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- Exact `count(*)` snapshot of all 120 public base tables before and
  after: **no row count moved** — the file adopts rows that were already
  there. Every table unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-278-bakso-notes-adopted`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-278.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- `GET /api/dishes/bakso/depth`: 21 practice notes — the 19 the bakso
  depth bundle adds, on top of the two this file adopted.

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-278_dry`) is
  dropped by exact name at the end of the job.
