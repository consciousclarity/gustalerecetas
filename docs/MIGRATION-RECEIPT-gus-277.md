# Migration receipt: gus-277-families-for-dishes-without-one

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-277-families-for-dishes-without-one.sql`,
  sha256 `e6e83f52c1b532e8b72f575241770a10fe4b1e01ec29fc3839dd1c2ba7c4bf40`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt`
  (`dish_dish_families +12`, `dish_dimension_unset -12`, `dishes +0`), and
  the ledger row on live.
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
  `backup-pre-gus-277.dump` (`pg_dump -Fc`, 5,052,229 bytes, sha256
  `f664e369572cfb135bea181e9eb078de83ec93245c11dbdfeaceaf5dd622333b`),
  taken after gus-275 and gus-276 had landed.

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-277_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-277: 24 change(s) landed this run, on 12
  dish(es)`, `GUS277_FAMILIES_FOR_DISHES_WITHOUT_ONE_PROOFS: 2 passed, 0
  failed`. Measured on the copy: `dish_dish_families` +12,
  `dish_dimension_unset` −12, every other table unmoved.
- Run 2 (idempotence, same copy): `gus-277: 0 change(s) landed this run,
  on 0 dish(es)`, proofs 2 passed / 0 failed, and no row count moved.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-277: 24 change(s) landed this run, on 12 dish(es)`,
  `GUS277_FAMILIES_FOR_DISHES_WITHOUT_ONE_PROOFS: 2 passed, 0 failed`,
  `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `dish_dish_families` 1435 → 1447 (+12); `dish_dimension_unset` 376 → 364
  (−12); `dishes` unmoved. Every other table unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-277-families-for-dishes-without-one`, applied_by
  `Hermes`, sha256 as above, note
  `receipt docs/MIGRATION-RECEIPT-gus-277.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- `GET /api/dishes/chow-mein`: the payload's dimensions carry
  `noodle-dish` / "Noodle Dish".
- Database read-back: the twelve dishes that gained a family are
  bubur-ayam (Porridge), ceviche-peruvian (Fish Dish), char-siu (Pork
  Dish), chiles-en-nogada (Stuffed Pepper), chow-mein (Noodle Dish),
  ikan-bakar (Fish Dish), kung-pao-chicken (Chicken Dish), lomo-saltado
  (Beef Dish), menemen (Egg Dish), poutine (Potato Dish), shakshuka (Egg
  Dish), sushi (Rice Dish).

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-277_dry`) is
  dropped by exact name at the end of the job.
