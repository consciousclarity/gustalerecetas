# Migration receipt: gus-273-names-from-page-titles

Applied 2026-12-30 (WITA), verified on a separate read-only connection
the same day.

## The artefact

- Migration: `db/migrations/gus-273-names-from-page-titles.sql`,
  sha256 `962855ee68000f75a4498ea073545a4f0b4f65996fe564979906251f59a6b572`.
  The digest agrees in three places: the file on `main`, the
  declaration binding in `scripts/live-declared-changes.txt`
  (`dish_names -28`, `dishes +0`), and the ledger row on live.
- Authorisation: PR #676, owner's `approved-live` label, merged
  2026-12-29T17:34:06Z; the owner then directed the apply (2026-12-30).
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), shared `postgres` superuser at the owner's
  direction (the docker gate is unavailable to the agent's account).
- The migration writes no ledger row (Rule 1a); the procedure wrote it.

## Backup

- `gustale-backup.service`: last run 2026-12-29 09:13:08–09:24:59 WITA,
  `Result=success`, `ExecMainStatus=0` — before any write of this
  batch.
- Independent rollback dump, read-only, taken before this apply:
  `backup-pre-gus273.dump` (`pg_dump -Fc`, 5,043,951 bytes, sha256
  `8700b392b38926349f357be2ad4d3e15e415fd1694f06448c6e72597aa1f0447`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `g273_dry` restored from the dump through the sanctioned
  shim/adapt path; the copy matched live exactly (120/120 public base
  tables, identical row counts; only the extension-owned
  `spatial_ref_sys` data absent, as always).
- Run 1 (fresh copy): `gus-273: 63 change(s) landed this run`,
  `GUS273_NAMES_FROM_PAGE_TITLES_PROOFS: 3 passed, 0 failed`.
- Run 2 (idempotence): `0 change(s) landed this run`, proofs 3/3.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-273: 63 change(s) landed this run`,
  `GUS273_NAMES_FROM_PAGE_TITLES_PROOFS: 3 passed, 0 failed`.

## Counts before and after

- Exact `count(*)` snapshot of all 120 public base tables before and
  after. The only difference: `dish_names` 2909 → 2881 (−28).
- This matches the declaration exactly: `dish_names -28`, `dishes +0`.
  The remaining 35 changes are in-place rewrites (name corrections,
  "main name" marks, guessed year ranges out, updated_at bumps), which
  no row count can see.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-273-names-from-page-titles`, applied_by
  `Hermes`, sha256 as above, note
  `receipt docs/MIGRATION-RECEIPT-gus-273.md`.
- `scripts/check-live-ledger.py` against live: **PASSED**.

## Production check

- `GET https://api.gustale.com/api/dishes/vada`: HTTP 200; the names
  list leads with "Vada"; "Vada (Gericht)" occurs **0** times.
- `GET https://api.gustale.com/api/dishes/tarte-tatin`: HTTP 200;
  `originDateEarliest` and `originDateLatest` are `null` (verified in
  the database as well: both columns empty).
- No photo was touched; the file was not edited.

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`g273_dry`)
  was dropped by exact name after the checked apply, leaving the
  instance at its stock databases. Nothing else was dropped.
