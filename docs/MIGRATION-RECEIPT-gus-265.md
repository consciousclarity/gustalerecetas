# Migration receipt: gus-265-greek-moussaka-list

Applied 2026-12-29 (WITA), verified on a separate read-only connection
the same day.

## The artefact

- Migration: `db/migrations/gus-265-greek-moussaka-list.sql`, sha256
  `9ddc55113fad41de8bbbaf9867bd1c8300717b0d3af88d4399c127d9d4bbb815`.
  The digest agrees in three places: the file on `main`, the
  declaration binding in `scripts/live-declared-changes.txt`, and the
  ledger row on live.
- Authorisation: PR #663, owner's `approved-live` label, merged
  2026-12-29T07:40:11Z; the owner then directed the apply (2026-12-29).
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), shared `postgres` superuser at the owner's
  direction (the docker gate is unavailable to the agent's account).
- The migration writes no ledger row (Rule 1a); the procedure wrote it.

## Backup

- `gustale-backup.service`: last run 2026-12-29 09:13:08–09:24:59 WITA,
  `Result=success`, `ExecMainStatus=0` — before any write of this
  batch.
- Independent rollback dump, read-only, taken before this apply:
  `backup-pre-gus265.dump` (`pg_dump -Fc`, 5,045,840 bytes, sha256
  `33b6681067d6a1168c096383a640c869402e1cd173bb144594a35e67897f78b2`).

## Rehearsal (test Postgres, disposable database)

- Restore of the fresh dump into a disposable database on the test
  Postgres cluster (sanctioned rehearsal shim). The copy matched live
  exactly: 120/120 public base tables with identical row counts (only
  the extension-owned `spatial_ref_sys` data is absent, as always).
- Run 1 (fresh copy): `gus-265: 42 change(s) landed this run`,
  `GUS265_GREEK_MOUSSAKA_PROOFS: 5 passed, 0 failed`.
- Run 2 (idempotence): `the ingredient list is in place already`,
  `0 change(s) landed this run`, proofs 5/5.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-265: 42 change(s) landed this run`,
  `GUS265_GREEK_MOUSSAKA_PROOFS: 5 passed, 0 failed`.

## Counts before and after

- Exact `count(*)` snapshot of all 120 public base tables before and
  after. The only differences: `ingredients` 48 → 50,
  `dish_ingredients` 52 → 47.
- This matches the declaration exactly: `dish_ingredients -5`,
  `ingredients +2`, `dishes +0`, `description_sentences +0`,
  `description_sentence_translations +0`, `dish_anatomy_parts +0`,
  `dish_preparations +0`, `dish_accompaniments +0`.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-265-greek-moussaka-list`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-265.md`.
- `scripts/check-live-ledger.py` against live: **PASSED**.

## Production check

- `GET https://gustale.com/dishes/moussaka-greek`: HTTP 200.
- `GET https://api.gustale.com/health`: ok, build `5b3304d`.
- No photo was touched; no migration file was edited.
