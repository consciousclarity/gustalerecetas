# Migration receipt: gus-280-regional-forms-with-a-source

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-280-regional-forms-with-a-source.sql`,
  sha256 `0f75f047b7c1b788375edbd8511f1ed8dc0f1f4a2310eae2793325bc89af2b35`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt`
  (`sources +4`, `dish_practice_notes +0`, `dishes +0`), and the ledger
  row on live.
- Authorisation: PR #688, the owner's `approved-live` label, merged
  2026-12-30T02:01:48Z; the owner then directed the apply (2026-12-30).
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- `gustale-backup.service`: `Result=success`, `ExecMainStatus=0`, run of
  2026-12-30 09:10:01 → 09:18:52 WITA.
- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-280.dump` (`pg_dump -Fc`, 5,056,473 bytes, sha256
  `b8a916171fbd860cd078afd089426c3f11542717085e10b3d33789e3bf58bb09`),
  taken after gus-275, gus-276, gus-277 and gus-279 had landed.

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-280_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-280: 11 change(s) landed this run`,
  `GUS280_REGIONAL_FORMS_WITH_A_SOURCE_PROOFS: 3 passed, 0 failed`.
  Measured on the copy: `sources` +4, every other table unmoved
  (`dish_practice_notes` and `dishes` are rewritten in place).
- Run 2 (idempotence, same copy): `gus-280: 0 change(s) landed this run`,
  proofs 3 passed / 0 failed, and no row count moved.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-280: 11 change(s) landed this run`,
  `GUS280_REGIONAL_FORMS_WITH_A_SOURCE_PROOFS: 3 passed, 0 failed`,
  `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `sources` 1787 → 1791 (+4); `dish_practice_notes` and `dishes`
  unmoved. Every other table unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-280-regional-forms-with-a-source`, applied_by
  `Hermes`, sha256 as above, note
  `receipt docs/MIGRATION-RECEIPT-gus-280.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- Database read-back: the four new sources are in `public.sources`
  (Las empanadas gallegas 2004; Sabores del Norte 2026; Una mirada al
  delicioso mundo de su majestad, la empanada 2019; Cempaka et al.,
  Characteristics of Soto 2023), and the practice notes of empanada and
  soto ayam now carry a `source_id` (for example the empanada preparation
  "Colombian Cornmeal Style" cites "Una mirada al delicioso mundo de su
  majestad, la empanada").

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-280_dry`) is
  dropped by exact name at the end of the job.
