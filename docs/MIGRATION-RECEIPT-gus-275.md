# Migration receipt: gus-275-families-from-own-text

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-275-families-from-own-text.sql`, sha256
  `ada889176db385fac26c93760006898f6a5209f9309cce384856183af6dbd6a8`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt`
  (`dish_categories -7`, `dish_dish_families +0`), and the ledger row on
  live.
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
  `backup-pre-gus-275.dump` (`pg_dump -Fc`, 5,049,078 bytes, sha256
  `67532a7883a06b69052bb6f1ca757a1d1c0bc590ad8580748e17c3963076683a`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-275_dry`, restored from the plain dump taken for this
  link (ACLs not dumped; postgis and uuid-ossp shimmed as plain SQL; the
  dump's geometry values converted to text so the spatial stand-ins read
  the real coordinates). The restore reported **zero errors**.
- The copy matched live on 120 of 120 public base tables with identical
  row counts; only the extension-owned `spatial_ref_sys` data is absent,
  as always.
- Run 1 (fresh copy): `gus-275: 14 change(s) landed this run (7 families,
  7 old categories out)`, `GUS275_FAMILIES_FROM_OWN_TEXT_PROOFS: 3 passed,
  0 failed`. Measured on the copy: `dish_categories` 338 → 331 (−7), every
  other table unmoved.
- Run 2 (idempotence, same copy): `gus-275: 0 change(s) landed this run
  (0 families, 0 old categories out)`, proofs 3 passed / 0 failed, and no
  row count moved.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-275: 14 change(s) landed this run (7 families, 7 old categories out)`,
  `GUS275_FAMILIES_FROM_OWN_TEXT_PROOFS: 3 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- Exact `count(*)` snapshot of all 120 public base tables before and
  after. `dish_categories` 338 → 331 (−7); `dish_dish_families` 1435 →
  1435 (+0, the family rows are changed in place); `dishes` 1479 → 1479.
- Every other table unmoved, with one exception that is NOT the
  migration's: `rate_limit` 82 → 85 (+3). No migration in this batch
  names that table; it is the API's own rate-limit table (columns `id`,
  `key`, `count`, `last_request`, keyed by `/get-session` from public
  addresses), and the isolated copy — same file, same data, no API
  traffic — moved `dish_categories` and nothing else.
- In one line: `rate_limit` +3 is the API's own counter, not a migration
  write.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-275-families-from-own-text`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-275.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- `GET /api/dishes/pad-thai`: the payload's dimensions carry
  `noodle-dish` / "Noodle Dish".
- Database read-back of the seven dishes: pad-thai → Noodle Dish,
  dan-dan-noodles → Noodle Dish, babi-guling → Pork Dish,
  bulgur → Cooked Grain, festival-food → Bread, congee → Porridge,
  goulash-hungarian → Soup.

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-275_dry`) is
  dropped by exact name at the end of the job, together with the copies of
  the other links; the post-drop database list is recorded with the
  teardown.
