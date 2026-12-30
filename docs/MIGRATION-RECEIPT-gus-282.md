# Migration receipt: gus-282-places-with-a-source

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-282-places-with-a-source.sql`, sha256
  `14219cb48b0139cb755fa7634b282516f972512382cab94bd323e09383c3291c`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt`
  (`dish_place_associations +35`, `association_sources +35`,
  `sources +16`, `dishes +0`), and the ledger row on live.
- Authorisation: PR #688, the owner's `approved-live` label, merged
  2026-12-30T02:01:48Z; the owner then directed the apply (2026-12-30).
- Ordering: this link needs gus-280 and gus-281 on live (it reuses one
  source from each); both were applied and checked before this one.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- `gustale-backup.service`: `Result=success`, `ExecMainStatus=0`, run of
  2026-12-30 09:10:01 → 09:18:52 WITA.
- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-282.dump` (`pg_dump -Fc`, 5,062,381 bytes, sha256
  `296fcecc9da202d64ca661c766ec5ab9a8d7aca76682052781ed7ad80503a965`),
  taken after gus-275, gus-276, gus-277, gus-279, gus-280 and gus-281 had
  landed.

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-282_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-282: 121 change(s) landed this run`,
  `GUS282_PLACES_WITH_A_SOURCE_PROOFS: 3 passed, 0 failed`. Measured on
  the copy: `dish_place_associations` +35, `association_sources` +35,
  `sources` +16, every other table unmoved.
- Run 2 (idempotence, same copy): `gus-282: 0 change(s) landed this run`,
  proofs 3 passed / 0 failed, and no row count moved.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-282: 121 change(s) landed this run`,
  `GUS282_PLACES_WITH_A_SOURCE_PROOFS: 3 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `dish_place_associations` 2750 → 2785 (+35); `association_sources` 63 →
  98 (+35); `sources` 1803 → 1819 (+16); `dishes` unmoved. Every other
  table unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-282-places-with-a-source`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-282.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- Database read-back: thirty-five new published place rows, each with one
  citation (for example sushi → Japan, established_tradition, citing
  「にぎり寿司にワサビがつくようになったのはいつ頃か」).
- `GET /api/dishes/sushi`: `origin.name` = "Japan".
- The API's dish payload renders only the origin place, so a second place
  is not visible in that payload; the place itself is served:
  `GET /api/places/goa` answers 200 with `place.isoCode` `IN-GA`, the
  group "Established tradition" holding vindaloo, and that dish's
  evidence status `evidenced`.
- The served static pages still show the state before this batch until
  the rebuild timer runs.

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-282_dry`) is
  dropped by exact name at the end of the job.
