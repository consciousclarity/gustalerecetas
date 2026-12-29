# Migration receipt: gus-272-table-and-taste-sources

Applied 2026-12-30 (WITA), verified on a separate read-only connection
the same day.

## The artefact

- Migration: `db/migrations/gus-272-table-and-taste-sources.sql`,
  sha256 `8e7b87b3efad474aad014f95ecd1b501d3f9a1984aaafaf29541e668aecc35b0`
  (the file as corrected by PR #680 — it brings the two sources live
  did not have).
- The digest agrees in three places: the file on `main`, the
  declaration binding in `scripts/live-declared-changes.txt`, and the
  ledger row on live.
- Authorisation: PR #674 (owner's `approved-live` label, merged
  2026-12-29T11:41:49Z) corrected by PR #680 (owner's `approved-live`
  label, merged 2026-12-29T17:04:53Z); the owner directed the apply
  (2026-12-29).
- First apply attempt (file from #674, digest `ae0eaee3…`) was STOPPED
  at the dry run: the migration refused with `a source it needs is
  missing` because two sources it names were never applied to live.
  The owner identified them as belonging to the baba-ganoush and
  babi-guling depth bundles (#549, never applied) and shipped the
  correction as #680. Nothing was written to live in that attempt.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), shared `postgres` superuser at the owner's
  direction (the docker gate is unavailable to the agent's account).
- The migration writes no ledger row (Rule 1a); the procedure wrote it.

## Backup

- `gustale-backup.service`: last run 2026-12-29 09:13:08–09:24:59 WITA,
  `Result=success`, `ExecMainStatus=0` — before any write of this
  batch.
- Independent rollback dump, read-only, taken before this apply:
  `backup-pre-gus272b.dump` (`pg_dump -Fc`, 5,052,564 bytes, sha256
  `3a9a5295060bbb44c3cbae7968fc58d6e6278b7cf0bd48a59e7e9f33c3f8cdab`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `g272b_dry` restored from the dump through the sanctioned
  shim/adapt path; the copy matched live exactly (120/120 public base
  tables, identical row counts; only the extension-owned
  `spatial_ref_sys` data absent, as always).
- Run 1 (fresh copy): `gus-272: 70 change(s) landed this run`,
  `GUS272_TABLE_AND_TASTE_PROOFS: 4 passed, 0 failed`.
- Run 2 (idempotence): `0 change(s) landed this run`, proofs 4/4.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-272: 70 change(s) landed this run`,
  `GUS272_TABLE_AND_TASTE_PROOFS: 4 passed, 0 failed`.

## Counts before and after

- Exact `count(*)` snapshot of all 120 public base tables before and
  after. The only difference: `sources` 1767 → 1769 (+2 — the two
  sources the corrected file brings: Lebanese Baba Ganoush
  `5f7d63f5…` and Babi Guling `a5ec684d…`). The 70 changes are
  in-place rewrites of labels, statuses, sources and locators, which
  no row count can see. No other count changed.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-272-table-and-taste-sources`, applied_by
  `Hermes`, sha256 as above, note
  `receipt docs/MIGRATION-RECEIPT-gus-272.md`.
- `scripts/check-live-ledger.py` against live: **PASSED**.

## Production check

- API (reads the database live):
  `GET https://api.gustale.com/api/dishes/doner-kebab` — HTTP 200; the
  accompaniment now reads label `Flatbread` (labelLocal `lavaş`, the
  Turkish word for flatbread, sourced to Hürriyet); the old English
  text "pide or lavaş" occurs **0** times.
  `GET https://api.gustale.com/api/dishes/tom-yum` — HTTP 200;
  "Steamed rice" present.
- Public pages (static, rebuilt by `gustale-rebuild-web.timer`):
  checked after the rebuild of 2026-12-30 01:29 WITA —
  `https://gustale.com/dishes/doner-kebab` shows "Flatbread" and no
  longer "pide or lavaş"; `https://gustale.com/dishes/tom-yum` shows
  "Steamed rice".
- No photo was touched; the file was not edited.

## Housekeeping

- The job's own disposable databases on 127.0.0.1:5544 were dropped by
  exact name after the checked apply (`g272_dry` from the stopped
  first attempt, `g272b_dry` from the successful one), leaving the
  instance at its stock databases. Nothing else was dropped.
