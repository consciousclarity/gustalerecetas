# Migration receipt: gus-283-places-with-a-source

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-283-places-with-a-source.sql`, sha256
  `a188a921b0349830a0ef41001330135f28922e9246554ec3d0fb236f5303ebe6`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt`
  (`dish_place_associations +20`, `association_sources +20`,
  `sources +19`, `dishes +0`), and the ledger row on live.
- Authorisation: PR #689, the owner's `approved-live` label, merged
  2026-12-30T03:33:34Z; the owner then directed the apply (2026-12-30).
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- `gustale-backup.service`: `Result=success`, `ExecMainStatus=0`, run of
  2026-12-30 09:10:01 → 09:18:52 WITA.
- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-283.dump` (`pg_dump -Fc`, 5,067,712 bytes, sha256
  `06f31c07469ff26df3d550ecdcbc25119a4a816d49f4049a92eefb70053d5b62`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-283_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-283: 77 change(s) landed this run`,
  `GUS283_PLACES_WITH_A_SOURCE_PROOFS: 4 passed, 0 failed`. Measured on
  the copy: `dish_place_associations` +20, `association_sources` +20,
  `sources` +19, every other table unmoved.
- Run 2 (idempotence, same copy): `gus-283: 0 change(s) landed this run`,
  proofs 4 passed / 0 failed, and no row count moved.
- Neither of the file's own guards fired: no "a place it needs is
  missing", no "the text of fried rice was edited".

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-283: 77 change(s) landed this run`,
  `GUS283_PLACES_WITH_A_SOURCE_PROOFS: 4 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `dish_place_associations` 2785 → 2805 (+20); `association_sources` 98 →
  118 (+20); `sources` 1819 → 1838 (+19); `dishes` unmoved. Every other
  table unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-283-places-with-a-source`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-283.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- `GET /api/places/hong-kong`: place Hong Kong (`HK`), group
  "Established tradition" holding `yin-yang-fried-rice`.
- `GET /api/places/syria`: place Syria (`SY`), group "Earliest
  documentation" holding `bulgur` (and "Established tradition" holding
  `stuffed-leaves`, from the same link).
- `GET /api/dishes/fried-rice`: the short description now reads "… A
  legend links it to the Sui emperor Yang and the city of Yangzhou, but
  its beginnings are not known. It spread through Chinese migration."
- Database read-back of the two rows: bulgur → SY,
  `earliest_documentation`, citing *The Natural History of Aleppo* (S1);
  yin-yang-fried-rice → HK, `established_tradition`, citing *Vibrant Hong
  Kong Table* (S4).

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-283_dry`) is
  dropped by exact name at the end of the job.
