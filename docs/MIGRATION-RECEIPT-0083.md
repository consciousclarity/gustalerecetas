# Migration receipt: 0083_search_demand

Applied 2026-12-29 (WITA), verified on a separate read-only connection
the same day.

## The artefact

- Migration: `db/migrations/0083_search_demand.sql`, sha256
  `9c58e611269a2b1f2a9ecefe4dfa3f494e1c86be3be426be0b7f8281b9a832ae`.
  The digest agrees in three places: the file on `main`, the file as
  applied, and the ledger row on live.
- Authorisation: PR #661, owner's `approved-live` label, merged
  2026-12-29T01:33:37Z; the owner then directed the apply ("Apply
  db/migrations/0083_search_demand.sql to live, with the full procedure
  of Rule 1", 2026-12-29).
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), shared `postgres` superuser at the owner's
  direction (the docker gate is unavailable to the agent's account).
- The migration writes no ledger row (Rule 1a); the procedure wrote it.

## Backup

- `gustale-backup.service`: last run 2026-12-29 09:13:08–09:24:59 WITA,
  `Result=success`, `ExecMainStatus=0` — before any write.
- Independent rollback dump, read-only, taken before any write on
  2026-12-29: `backup-pre-0083.dump` (`pg_dump -Fc`, 5,040,509 bytes,
  sha256 `6b7b8554417cfc456904b2216b15a0e8b89c08a401404b5bc49828666adaed6f`).

## Rehearsal (test Postgres, disposable database)

- Restore of the fresh dump into a disposable database on the test
  Postgres cluster (via the sanctioned rehearsal shim for the missing
  postgis/uuid-ossp extensions). The copy matched live exactly: 119/119
  public base tables with identical row counts (the only difference is
  the extension-owned `spatial_ref_sys` data, not carried in dumps).
- Run 1 (fresh copy): `0083_SEARCH_DEMAND_PROOFS: 4 passed, 0 failed`.
- Run 2 (idempotence): relation already exists, skipped; proofs 4/4;
  `search_demand` still empty.
- The rehearsal database was dropped after the apply; the test cluster
  holds only its stock databases again.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `CREATE TABLE`, `CREATE INDEX`, `COMMENT`,
  `0083_SEARCH_DEMAND_PROOFS: 4 passed, 0 failed`, `COMMIT`.

## Counts before and after

- Exact `count(*)` snapshot of all 119 public base tables before and
  after. The only difference is the new `search_demand` table (0 rows).
  Every other baseline count unchanged.

## What the apply created, and what it did not

- `public.search_demand` (empty) with `search_demand_pkey` and
  `search_demand_day_idx`, nothing else. No other table changed.
- The API's database user (`gustale`) already holds SELECT, INSERT,
  UPDATE and DELETE on the new table (verified with
  `has_table_privilege` after the apply; no GRANT was needed and none
  was issued).
- No declaration entry in `scripts/live-declared-changes.txt` — 0083
  changes no existing row, so there is nothing to declare.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `0083_search_demand`, applied_by `Hermes`, sha256 as
  above, note `receipt docs/MIGRATION-RECEIPT-0083.md`.
- `scripts/check-live-ledger.py` against live: **PASSED** — every
  migration file has exactly one ledger row with the same number and
  checksum, and every ledger row has exactly one migration file.

## Production check

- `GET https://api.gustale.com/api/search?q=laksa`: answers (HTTP 200,
  one dish group, Laksa first).
- `GET https://api.gustale.com/api/admin/search-demand` without a
  sign-in answered HTTP **404** at check time — not the 401 the merged
  code specifies (`requireRole("admin")` throws 401 for an anonymous
  request). The reason: the serving API process (`node
  apps/api/dist/index.js`, up since 2026-12-21) predates the PR #661
  merge, so the route is not registered yet. `search_demand` was still
  empty after the laksa search, confirming the demand-recording code is
  not live either. The 401 becomes true once the API is redeployed;
  that deploy is the owner's deploy lane, not this apply.
- No test searches or test requests were sent beyond these two reads.
