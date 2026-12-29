# Migration receipt: gus-266-arroz-places-ramen-note

Applied 2026-12-29 (WITA), verified on a separate read-only connection
the same day. The ramen bundle was NOT applied (owner's instruction).

## The artefact

- Migration: `db/migrations/gus-266-arroz-places-ramen-note.sql`,
  sha256 `7db532f9442d15bc241339b24c3b5c8730836ef4130e7c77c00a91b4b1292372`.
  The digest agrees in three places: the file on `main`, the
  declaration binding in `scripts/live-declared-changes.txt`, and the
  ledger row on live.
- Authorisation: PR #664, owner's `approved-live` label, merged
  2026-12-29T09:39:21Z; the owner then directed the apply (2026-12-29),
  with the explicit instruction not to apply the ramen bundle.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), shared `postgres` superuser at the owner's
  direction (the docker gate is unavailable to the agent's account).
- The migration writes no ledger row (Rule 1a); the procedure wrote it.

## Backup

- `gustale-backup.service`: last run 2026-12-29 09:13:08–09:24:59 WITA,
  `Result=success`, `ExecMainStatus=0` — before any write of this
  batch.
- Independent rollback dump, read-only, taken before this apply:
  `backup-pre-gus266.dump` (`pg_dump -Fc`, 5,045,818 bytes, sha256
  `18fee5df2d342d760f6022e0bea2019466de16dfd77596aa257cf0c5d2e4c449`).

## Rehearsal (test Postgres, disposable database)

- Restore of the fresh dump into a disposable database on the test
  Postgres cluster (sanctioned rehearsal shim). The copy matched live
  exactly: 120/120 public base tables with identical row counts (only
  the extension-owned `spatial_ref_sys` data is absent, as always).
- Run 1 (fresh copy): `gus-266: 14 change(s) landed this run`,
  `GUS266_ARROZ_PLACES_RAMEN_NOTE_PROOFS: 5 passed, 0 failed`.
- Run 2 (idempotence): `0 change(s) landed this run`, proofs 5/5.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-266: 14 change(s) landed this run`,
  `GUS266_ARROZ_PLACES_RAMEN_NOTE_PROOFS: 5 passed, 0 failed`.

## Counts before and after

- Exact `count(*)` snapshot of all 120 public base tables before and
  after. The only differences: `dish_place_associations` 2706 → 2710,
  `association_sources` 18 → 22, `sources` 1757 → 1760.
- This matches the declaration exactly:
  `dish_place_associations +4`, `association_sources +4`,
  `sources +3`, `dish_dish_techniques +0`, `dish_practice_notes +0`,
  `dishes +0`.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-266-arroz-places-ramen-note`, applied_by
  `Hermes`, sha256 as above, note
  `receipt docs/MIGRATION-RECEIPT-gus-266.md`.
- `scripts/check-live-ledger.py` against live: **PASSED**.

## Production check

- `GET https://gustale.com/dishes/arroz-con-pollo`: HTTP 200.
- `GET https://gustale.com/dishes/ramen`: HTTP 200 (untouched — the
  ramen bundle was not applied).
- No photo was touched; no migration file was edited.
