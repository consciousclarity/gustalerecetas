# Migration receipt: gus-267-kurume-ramen-draft

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-267-kurume-ramen-draft.sql`, sha256
  `78b5c2531f7530250f09e12ee1d83e0e14ee37575597bb6961f57bf040ecf729`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt` (dishes +1, dish_names +3,
  description_sentences +12, dish_dish_families +1, dish_dish_cuisines +1,
  dish_dish_courses +1, dish_dish_techniques +1, ingredients +11,
  dish_ingredients +13, sources +3, citations +3, dish_place_associations
  +1, association_sources +1, dish_accompaniments +1, dish_relations +1),
  and the ledger row on live.
- Authorisation: PR #699, the owner's `approved-live` label, merged
  2026-12-30T08:40:12Z; the owner then directed the apply (2026-12-30).
- Ordering: this link goes FIRST in its chain. The kurume-ramen depth
  bundle that follows it needs the ingredients and the sources this file
  writes.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- `gustale-backup.service`: `Result=success`, `ExecMainStatus=0`, run of
  2026-12-30 09:10:01 → 09:18:52 WITA.
- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-267.dump` (`pg_dump -Fc`, 5,112,923 bytes, sha256
  `aed2defa7d167b53faf1a3445aef594c734103471e28c1abde30d930b34a14c7`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-267_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-267: 54 row(s) landed this run`, proofs
  `5 passed, 0 failed`. The copy's measured delta equalled the declared
  block in all fifteen tables; every other table unmoved.
- Run 2 (idempotence, same copy): `0 row(s) landed this run`, proofs
  `5 passed, 0 failed`, and no row count moved.
- None of the file's guards fired: no "a dish called kurume-ramen exists
  already", no "Fukuoka, the relation type, or a category it needs is
  missing", no "the ingredient list is not complete".

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-267: 54 row(s) landed this run`, `5 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `dishes` 1479 → 1480 (+1), `ingredients` 53 → 64 (+11),
  `sources` 1876 → 1879 (+3), `citations` 180 → 183 (+3),
  `description_sentences` 346 → 358 (+12), `dish_names` 2881 → 2884
  (+3), `dish_ingredients` 56 → 69 (+13), `dish_dish_families` +1,
  `dish_dish_cuisines` +1, `dish_dish_courses` +1, `dish_dish_techniques`
  +1, `dish_place_associations` +1, `association_sources` +1,
  `dish_accompaniments` +1, `dish_relations` +1. Every other table
  unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-267-kurume-ramen-draft`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-267.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- The new dish stays a draft: `GET /api/dishes/kurume-ramen` answers
  **404**, and `public.dishes` holds it with `status = draft`.

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-267_dry`) is
  dropped by exact name at the end of the job.
