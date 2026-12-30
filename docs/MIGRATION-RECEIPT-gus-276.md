# Migration receipt: gus-276-places-with-a-source

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-276-places-with-a-source.sql`, sha256
  `57d93efa1a1a5ceeadfe1d5e7c34f107c50eaf7b15365cb216915917eba1a7a7`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt`
  (`dish_place_associations +8`, `association_sources +9`, `sources +7`,
  `dishes +0`), and the ledger row on live.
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
  `backup-pre-gus-276.dump` (`pg_dump -Fc`, 5,049,199 bytes, sha256
  `636a71331c35d5c1a685b471ca79294fb2beba054211b21b10249b0fac4f8729`).
  It was taken after gus-275 landed, so it is this link's own rollback
  point.

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-276_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**. The copy matched live on 120 of 120
  public base tables; only the extension-owned `spatial_ref_sys` data is
  absent, as always.
- The copy carries working spatial stand-ins that READ the stored
  coordinates (the dump's geometry values are converted to text), because
  this migration both reads and writes the two map pins. The live bounds
  CHECK constraints are kept in the copy and were exercised by the pin
  writes.
- Run 1 (fresh copy): `gus-276: 31 change(s) landed this run`,
  `GUS276_PLACES_WITH_A_SOURCE_PROOFS: 4 passed, 0 failed`. Measured on
  the copy: `dish_place_associations` +8, `association_sources` +9,
  `sources` +7, every other table unmoved.
- Run 2 (idempotence, same copy): `gus-276: 0 change(s) landed this run`,
  proofs 4 passed / 0 failed, and no row count moved.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-276: 31 change(s) landed this run`,
  `GUS276_PLACES_WITH_A_SOURCE_PROOFS: 4 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- Exact `count(*)` snapshot of all 120 public base tables immediately
  before and after the apply: `dish_place_associations` 2711 → 2719 (+8),
  `association_sources` 23 → 32 (+9), `sources` 1769 → 1776 (+7),
  `dishes` unmoved. Every other table unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-276-places-with-a-source`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-276.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- `GET /api/dishes/tarte-tatin`: `origin.lat` = 47.6011,
  `origin.lng` = 2.0256.
- Database read-back of the two pins: tarte-tatin x=2.0256 y=47.6011
  srid=4326; poutine x=-72.23 y=45.92 srid=4326.
- The eight new place rows carry their citations: chicken-tikka-masala
  (GB), empanada (ES, AR, CL), gado-gado (ID), jollof-rice (NG, two
  citations), poutine (CA-QC), tarte-tatin (FR, historical_emergence).

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-276_dry`) is
  dropped by exact name at the end of the job.
