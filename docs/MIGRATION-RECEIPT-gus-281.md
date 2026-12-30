# Migration receipt: gus-281-places-with-a-source

Applied 2026-12-30 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-281-places-with-a-source.sql`, sha256
  `e15c488b604bf72440338ae04fe11320f9c9230da96a975e3fb36c38ddde48ef`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt`
  (`dish_place_associations +19`, `association_sources +19`,
  `sources +12`, `dishes +0`), and the ledger row on live.
- Authorisation: PR #688, the owner's `approved-live` label, merged
  2026-12-30T02:01:48Z; the owner then directed the apply (2026-12-30).
- Ordering: this link needs gus-279 on live (it reuses one of that
  link's sources); gus-279 was applied and checked before this one.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- `gustale-backup.service`: `Result=success`, `ExecMainStatus=0`, run of
  2026-12-30 09:10:01 → 09:18:52 WITA.
- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-281.dump` (`pg_dump -Fc`, 5,057,417 bytes, sha256
  `2dbcd153ae3c3be348ed63813bbc441c119f5ad9d5d0662c1d20fea3ce76149d`),
  taken after gus-275, gus-276, gus-277, gus-279 and gus-280 had landed.

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-281_dry`, restored from the plain dump taken for this
  link, with **zero restore errors**; 120 of 120 public base tables with
  identical row counts (only the extension-owned `spatial_ref_sys` data
  absent, as always).
- Run 1 (fresh copy): `gus-281: 68 change(s) landed this run`,
  `GUS281_PLACES_WITH_A_SOURCE_PROOFS: 3 passed, 0 failed`. Measured on
  the copy: `dish_place_associations` +19, `association_sources` +19,
  `sources` +12, every other table unmoved.
- Run 2 (idempotence, same copy): `gus-281: 0 change(s) landed this run`,
  proofs 3 passed / 0 failed, and no row count moved.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-281: 68 change(s) landed this run`,
  `GUS281_PLACES_WITH_A_SOURCE_PROOFS: 3 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `dish_place_associations` 2731 → 2750 (+19); `association_sources` 44 →
  63 (+19); `sources` 1791 → 1803 (+12); `dishes` unmoved. Every other
  table unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-281-places-with-a-source`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-281.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED**.

## Production check

- Database read-back of the nineteen new place rows, each with one
  citation: adobo-filipino (PH), bacalhau-a-bras (PT), bandeja-paisa
  (CO), bibimbap (KR), biryani-hyderabadi (IN), boeuf-bourguignon (FR),
  bouillabaisse (FR), cacio-e-pepe (IT), char-siu (CN),
  chiles-en-nogada (MX), goulash-hungarian (HU), hainanese-chicken-rice
  (SG), halo-halo (PH), kimchi-jjigae (KR), laksa (SG), laksa (MY),
  masala-dosa (IN), pho-vietnamese (VN), tom-yum (TH).

## Housekeeping

- The job's own disposable database on 127.0.0.1:5544 (`gus-281_dry`) is
  dropped by exact name at the end of the job.
