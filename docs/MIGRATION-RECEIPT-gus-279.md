# Migration receipt: gus-279-places-with-a-source

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-279-places-with-a-source.sql`, sha256
  `a2ac5c5605f360c3ccb6b34f4bf4fdbdee8b5f361af25896ae3e22139392df93`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt`
  (`dish_place_associations +12`, `association_sources +12`,
  `sources +11`, `dishes +0`), and the ledger row on live.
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
  `backup-pre-gus-279.dump` (`pg_dump -Fc`, 5,052,724 bytes, sha256
  `bcb52fb999db2c2b9f79616b351fdc9d4d521078aa820501062fd55d557f987d`),
  taken after gus-275, gus-276 and gus-277 had landed.

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-279_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-279: 46 change(s) landed this run`,
  `GUS279_PLACES_WITH_A_SOURCE_PROOFS: 3 passed, 0 failed`. Measured on
  the copy: `dish_place_associations` +12, `association_sources` +12,
  `sources` +11, every other table unmoved.
- Run 2 (idempotence, same copy): `gus-279: 0 change(s) landed this run`,
  proofs 3 passed / 0 failed, and no row count moved.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-279: 46 change(s) landed this run`,
  `GUS279_PLACES_WITH_A_SOURCE_PROOFS: 3 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `dish_place_associations` 2719 → 2731 (+12); `association_sources` 32 →
  44 (+12); `sources` 1776 → 1787 (+11); `dishes` unmoved. Every other
  table unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-279-places-with-a-source`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-279.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- Database read-back of the twelve new place rows, each with one
  citation: congee (CN), kung-pao-chicken (CN), lomo-saltado (PE),
  mole-poblano (MX), peking-duck (CN), pierogi (PL), rawon (ID), satay
  (ID), vindaloo (IN, earliest_documentation), vindaloo (IN-GA,
  established_tradition), wiener-schnitzel (AT), xiaolongbao (CN).

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-279_dry`) is
  dropped by exact name at the end of the job.
