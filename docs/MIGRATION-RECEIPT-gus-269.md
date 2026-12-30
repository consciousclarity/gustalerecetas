# Migration receipt: gus-269-pizza-family-draft

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-269-pizza-family-draft.sql`, sha256
  `30e3abaebc9b1267ed750ae3028bd8188624f7e50cf606887da34ee7ef48a6b0`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt` (dishes +1, dish_names
  +11, description_sentences +15, dish_dish_families +1,
  dish_dish_cuisines +1, dish_dish_courses +1, dish_dish_techniques +1,
  ingredients +7, dish_ingredients +12, sources +3, citations +4,
  dish_place_associations +1, association_sources +1, dish_accompaniments
  −1, dish_relations +1), and the ledger row on live.
- Authorisation: PR #699, the owner's `approved-live` label, merged
  2026-12-30T08:40:12Z; the owner then directed the apply (2026-12-30).
- Ordering: this link runs after the kurume-ramen pair and before the
  pizza depth bundle, which needs the ingredients and the sources it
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
  `backup-pre-gus-269.dump` (`pg_dump -Fc`, 5,127,812 bytes, sha256
  `af8ef4cb11b7946f6de37ee130a3ec42f08cf60f78ea2538ead2ec3bfd1198e7`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-269_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-269: 63 row(s) landed this run`, proofs
  `5 passed, 0 failed`. The copy's measured delta equalled the declared
  block in all fifteen tables; every other table unmoved.
- Run 2 (idempotence, same copy): `0 row(s) landed this run`, proofs
  `5 passed, 0 failed`, and no row count moved.
- None of the file's guards fired: no "a dish called pizza exists
  already", no "the country, the relation type, or a category it needs is
  missing", no "pizza-margherita has ingredients already; not the page I
  know".

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-269: 63 row(s) landed this run`, `5 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `dishes` 1480 → 1481 (+1), `ingredients` 64 → 71 (+7),
  `sources` 1886 → 1889 (+3), `citations` 183 → 187 (+4),
  `description_sentences` 358 → 373 (+15), `dish_names` 2884 → 2895
  (+11), `dish_ingredients` 69 → 81 (+12), `dish_dish_families` +1,
  `dish_dish_cuisines` +1, `dish_dish_courses` +1, `dish_dish_techniques`
  +1, `dish_place_associations` +1, `association_sources` +1,
  `dish_accompaniments` 242 → 241 (−1), `dish_relations` +1. Every other
  table unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-269-pizza-family-draft`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-269.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- The new dish stays a draft: `GET /api/dishes/pizza` answers **404**,
  and `public.dishes` holds it with `status = draft`.
- The published page it stands on: `GET /api/dishes/pizza-margherita`
  returns **12 ingredients**, the declared count.

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-269_dry`) is
  dropped by exact name at the end of the job.
