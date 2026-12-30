# Migration receipt: gus-270-soto-family-draft

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-270-soto-family-draft.sql`, sha256
  `2e3f28a7a8a7ab6905e2d840c7ae50ced11cf915ad47b2fdeb3b4a1a6337d284`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt` (dishes +1, dish_names +4,
  description_sentences +16, dish_dish_families +1, dish_dish_cuisines +1,
  dish_dish_courses +1, dish_dish_techniques +1, ingredients +12,
  dish_ingredients +17, sources +3, citations +4, dish_place_associations
  +1, association_sources +1, dish_relations +1), and the ledger row on
  live.
- Authorisation: PR #699, the owner's `approved-live` label, merged
  2026-12-30T08:40:12Z; the owner then directed the apply (2026-12-30).
- Ordering: this link runs after the pizza pair and before the soto depth
  bundle, which needs the ingredients and the sources it writes.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- `gustale-backup.service`: `Result=success`, `ExecMainStatus=0`, run of
  2026-12-30 09:10:01 → 09:18:52 WITA.
- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-270.dump` (`pg_dump -Fc`, 5,144,013 bytes, sha256
  `017c2c1a3093da0899240c5a40d9246c4a6e0122e45f54eca715de36c5397388`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-270_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-270: 68 row(s) landed this run`, proofs
  `6 passed, 0 failed`. The copy's measured delta equalled the declared
  block in all fourteen tables; every other table unmoved.
- Run 2 (idempotence, same copy): `0 row(s) landed this run`, proofs
  `6 passed, 0 failed`, and no row count moved.
- None of the file's guards fired: no "a dish called soto exists already",
  no "the country, the relation type, or a category it needs is missing",
  no "soto-ayam has ingredients already", no "the intro of soto-ayam was
  edited".

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-270: 68 row(s) landed this run`, `6 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `dishes` 1481 → 1482 (+1), `ingredients` 71 → 83 (+12),
  `sources` 1902 → 1905 (+3), `citations` 187 → 191 (+4),
  `description_sentences` 373 → 389 (+16), `dish_names` 2895 → 2899
  (+4), `dish_ingredients` 81 → 98 (+17), `dish_dish_families` +1,
  `dish_dish_cuisines` +1, `dish_dish_courses` +1, `dish_dish_techniques`
  +1, `dish_place_associations` +1, `association_sources` +1,
  `dish_relations` +1. Every other table unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-270-soto-family-draft`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-270.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- The new dish stays a draft: `GET /api/dishes/soto` answers **404**, and
  `public.dishes` holds it with `status = draft`.
- The published page it stands on: `GET /api/dishes/soto-ayam` returns
  **17 ingredients**, the declared count.

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-270_dry`) is
  dropped by exact name at the end of the job.
