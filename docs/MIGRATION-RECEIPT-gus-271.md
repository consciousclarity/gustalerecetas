# Migration receipt: gus-271-paella-family-draft

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-271-paella-family-draft.sql`, sha256
  `20fea4604414e2e12485891d45f9473c8b75c6e77f0250341d12620d24e95a29`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt` (dishes +1, dish_names +8,
  description_sentences +17, dish_dish_families +1, dish_dish_cuisines
  +1, dish_dish_courses +1, dish_dish_techniques +1, ingredients +9,
  dish_ingredients +15, sources +4, citations +5, dish_place_associations
  +1, association_sources +1, dish_relations +1), and the ledger row on
  live.
- Authorisation: PR #699, the owner's `approved-live` label, merged
  2026-12-30T08:40:12Z; the owner then directed the apply (2026-12-30).
- Ordering: this link runs after the soto pair and before the paella depth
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
  `backup-pre-gus-271.dump` (`pg_dump -Fc`, 5,159,105 bytes, sha256
  `8921a36f33c955f037bbcf269d5a59b692af207f40a2f2d649500870b3b509cd`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-271_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-271: 77 row(s) landed this run`, proofs
  `6 passed, 0 failed`. The copy's measured delta equalled the declared
  block in all fourteen tables; every other table unmoved.
- Run 2 (idempotence, same copy): `0 row(s) landed this run`, proofs
  `6 passed, 0 failed`, and no row count moved.
- None of the file's guards fired: no "a dish called paella exists
  already", no "the country, the relation type, or a category it needs is
  missing", no "paella-valenciana has ingredients already", no "the intro
  of paella-valenciana was edited", no "the name or the long text of
  paella-valenciana was edited".

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-271: 77 row(s) landed this run`, `6 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `dishes` 1482 → 1483 (+1), `ingredients` 83 → 92 (+9),
  `sources` 1922 → 1926 (+4), `citations` 191 → 196 (+5),
  `description_sentences` 389 → 406 (+17), `dish_names` 2899 → 2907
  (+8), `dish_ingredients` 98 → 113 (+15), `dish_dish_families` +1,
  `dish_dish_cuisines` +1, `dish_dish_courses` +1, `dish_dish_techniques`
  +1, `dish_place_associations` +1, `association_sources` +1,
  `dish_relations` +1. Every other table unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-271-paella-family-draft`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-271.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- The new dish stays a draft: `public.dishes` holds `paella` with
  `status = draft`, and `GET /api/dishes/paella` answers **301**, the
  redirect to `/dishes/paella-valenciana` — the page of the published dish
  the new one stands beside.
- The published page it stands on: `GET /api/dishes/paella-valenciana`
  returns **15 ingredients**, the declared count.

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-271_dry`) is
  dropped by exact name at the end of the job.
