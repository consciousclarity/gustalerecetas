# Migration receipt: gus-264-wrong-live-texts

Applied 2026-12-29 (WITA), verified on a separate read-only connection
the same day.

## The artefact

- Migration: `db/migrations/gus-264-wrong-live-texts.sql`, sha256
  `75d3920f86ef6af741659742eaaa31d80150b3c69045d171d1ff39bf2f611d2e`.
  The digest agrees in three places: the file on `main`, the
  declaration binding in `scripts/live-declared-changes.txt`, and the
  ledger row on live.
- Authorisation: PR #662, owner's `approved-live` label, merged
  2026-12-29T06:19:20Z; the owner then directed the apply (2026-12-29).
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), shared `postgres` superuser at the owner's
  direction (the docker gate is unavailable to the agent's account).
- The migration writes no ledger row (Rule 1a); the procedure wrote it.

## Backup

- `gustale-backup.service`: last run 2026-12-29 09:13:08–09:24:59 WITA,
  `Result=success`, `ExecMainStatus=0` — before any write of this
  batch.
- Independent rollback dump, read-only, taken before any write on
  2026-12-29: `backup-pre-gus264.dump` (`pg_dump -Fc`, 5,045,057 bytes,
  sha256 `9bce4704773fac678f65af0caa0432f693791f5afbecce99570517ba3960e29b`).

## Rehearsal (test Postgres, disposable database)

- Restore of the fresh dump into a disposable database on the test
  Postgres cluster (sanctioned rehearsal shim for the missing
  postgis/uuid-ossp extensions). The copy matched live exactly:
  120/120 public base tables with identical row counts (the only
  difference is the extension-owned `spatial_ref_sys` data, not carried
  in dumps).
- Run 1 (fresh copy): `gus-264: 30 change(s) landed this run`,
  `GUS264_WRONG_LIVE_TEXTS_PROOFS: 7 passed, 0 failed`.
- Run 2 (idempotence): `0 change(s) landed this run`, proofs 7/7.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-264: 30 change(s) landed this run`,
  `GUS264_WRONG_LIVE_TEXTS_PROOFS: 7 passed, 0 failed`.

## Counts before and after

- Exact `count(*)` snapshot of all 120 public base tables before and
  after. The only difference: `dish_dish_techniques` 185 → 184.
- This matches the declaration exactly: `description_sentences +0`,
  `dishes +0`, `dish_dish_techniques -1`,
  `description_sentence_translations +0`. The 30 changes are in-place
  rewrites of texts, which no row count can see — exactly what the
  declaration says.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-264-wrong-live-texts`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-264.md`.
- `scripts/check-live-ledger.py` against live: **PASSED**.

## Production check

- All seven affected pages answer HTTP 200:
  ceviche-peruvian, tagine-moroccan, arroz-con-pollo, nasi-campur-bali,
  bir-pletok, hamburger-american, goulash-hungarian.
- `GET https://api.gustale.com/health`: ok, build `5b3304d`.
- No photo was touched; no migration file was edited.
