# Migration receipt: gus-274-techniques-from-own-text

Applied 2026-12-30 (WITA), verified on a separate read-only connection
the same day.

## The artefact

- Migration: `db/migrations/gus-274-techniques-from-own-text.sql`,
  sha256 `e8352b88c0041cf8110af5f6f5b2b983eccfe112327f28b38da1089e20cb67af`.
  The digest agrees in three places: the file on `main`, the
  declaration binding in `scripts/live-declared-changes.txt`
  (`dish_dish_techniques -15`), and the ledger row on live.
- Authorisation: PR #678, owner's `approved-live` label, merged
  2026-12-29T17:56:12Z; the owner then directed the apply (2026-12-30).
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), shared `postgres` superuser at the owner's
  direction (the docker gate is unavailable to the agent's account).
- The migration writes no ledger row (Rule 1a); the procedure wrote it.

## Backup

- `gustale-backup.service`: `Result=success`, `ExecMainStatus=0` (last
  daily run before this batch).
- Independent rollback dump, read-only, taken before this apply:
  `backup-pre-gus274.dump` (`pg_dump -Fc`, 5,048,424 bytes, sha256
  `4b12189496f5c88a942fa312d596dd434a31be5915e47efb0b5eff4a297df785`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- The throwaway instance had been stopped overnight (clean shutdown
  2026-12-30 08:03 WITA); it was restarted from its own data
  directory before the rehearsal, still at its stock databases —
  nothing was lost.
- Fresh copy `g274_dry` restored from the dump through the sanctioned
  shim/adapt path; the copy matched live exactly (120/120 public base
  tables, identical row counts; only the extension-owned
  `spatial_ref_sys` data absent, as always).
- Run 1 (fresh copy): `gus-274: 49 change(s) landed this run, on 24
  dish(es)`, `GUS274_TECHNIQUES_FROM_OWN_TEXT_PROOFS: 2 passed, 0
  failed`.
- Run 2 (idempotence): `0 change(s) landed this run, on 0 dish(es)`,
  proofs 2/2.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-274: 49 change(s) landed this run, on 24 dish(es)`,
  `GUS274_TECHNIQUES_FROM_OWN_TEXT_PROOFS: 2 passed, 0 failed`.

## Counts before and after

- Exact `count(*)` snapshot of all 120 public base tables before and
  after. The only difference: `dish_dish_techniques` 184 → 169 (−15).
- This matches the declaration exactly. The remaining 34 changes are
  in-place rewrites, which no row count can see.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-274-techniques-from-own-text`, applied_by
  `Hermes`, sha256 as above, note
  `receipt docs/MIGRATION-RECEIPT-gus-274.md`.
- `scripts/check-live-ledger.py` against live: **PASSED**.

## Production check

- `GET https://api.gustale.com/api/dishes/paella-valenciana`:
  "Simmering" present.
- `GET https://api.gustale.com/api/dishes/char-siu`: "Roasting"
  present.
- `GET https://api.gustale.com/api/dishes/doner-kebab`:
  "Spit-roasting" present.
- No photo was touched; the file was not edited.

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`g274_dry`) was
  dropped by exact name after the checked apply, leaving the instance
  at its stock databases. Nothing else was dropped.
