# Migration receipt: gus-287-pages-with-more-to-say

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-287-pages-with-more-to-say.sql`, sha256
  `dd44f0d045bce31972bf07782fbc87383f34d5b2a3410091718d7cb91d544936`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt` (`sources +7`,
  `citations +16`, `description_sentences +0`, `dishes +0`), and the
  ledger row on live.
- Authorisation: PR #698, the owner's `approved-live` label, merged
  2026-12-30T06:43:01Z; the owner then directed the apply (2026-12-30).
- Ordering: this link reuses sources from gus-282 and gus-283, both of
  which were on live and checked before it.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- `gustale-backup.service`: `Result=success`, `ExecMainStatus=0`, run of
  2026-12-30 09:10:01 → 09:18:52 WITA.
- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-287.dump` (`pg_dump -Fc`, 5,109,379 bytes, sha256
  `e35fe2244ca7adaceeaf1db1db637878982da9f9bef6197ef34b0a4436e22976`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-287_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-287: 36 change(s) landed this run`,
  `GUS287_PAGES_WITH_MORE_TO_SAY_PROOFS: 3 passed, 0 failed`. Measured on
  the copy: `sources` +7, `citations` +16, `description_sentences` and
  `dishes` unmoved, every other table unmoved.
- Run 2 (idempotence, same copy): `gus-287: 0 change(s) landed this run`,
  proofs 3 passed / 0 failed, and no row count moved.
- Neither of the file's own guards fired: no "a text was edited", no "a
  source it needs is missing".

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-287: 36 change(s) landed this run`,
  `GUS287_PAGES_WITH_MORE_TO_SAY_PROOFS: 3 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `citations` 164 → 180 (+16); `sources` 1869 → 1876 (+7);
  `description_sentences` and `dishes` unmoved. Every other table
  unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-287-pages-with-more-to-say`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-287.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- `GET /api/dishes/javanese-fried-rice`: the long text carries "sekul
  goreng".
- `GET /api/dishes/es-goyobod`: the long text carries "Garut".
- The source "Almanak Sumatera 1969" is marked `language = id`
  (Indonesian), as the file's third proof requires.
- The reader-text leak gate on live (loopback, read-only): clean,
  `GUS_READER_TEXT_LEAK_PROOFS: 1 passed, 0 failed`.

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-287_dry`) is
  dropped by exact name at the end of the job.
