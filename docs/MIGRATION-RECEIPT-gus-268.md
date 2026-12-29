# Migration receipt: gus-268-turkish-musakka

Applied 2026-12-29 (WITA), verified on a separate read-only connection
the same day.

## The artefact

- Migration: `db/migrations/gus-268-turkish-musakka.sql`, sha256
  `ed86219d6c815d745983c568132a0a0854fa6ba8c4a5096f75f10a4240bb9b5b`.
  The digest agrees in three places: the file on `main`, the
  declaration binding in `scripts/live-declared-changes.txt`, and the
  ledger row on live.
- Authorisation: PR #667, owner's `approved-live` label, merged
  2026-12-29T09:57:08Z; the owner then directed the apply (2026-12-29).
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), shared `postgres` superuser at the owner's
  direction (the docker gate is unavailable to the agent's account).
- The migration writes no ledger row (Rule 1a); the procedure wrote it.

## Backup

- `gustale-backup.service`: last run 2026-12-29 09:13:08–09:24:59 WITA,
  `Result=success`, `ExecMainStatus=0` — before any write of this
  batch.
- Independent rollback dump, read-only, taken before this apply:
  `backup-pre-gus268.dump` (`pg_dump -Fc`, 5,047,365 bytes, sha256
  `7d58876df8a42347d8d0a60b0e54171a2e8e5c6e2e9d294ef69aa44851c6d5b4`).

## Rehearsal (test Postgres, disposable database)

- Restore of the fresh dump into a disposable database on the test
  Postgres cluster (sanctioned rehearsal shim). The copy matched live
  exactly: 120/120 public base tables with identical row counts (only
  the extension-owned `spatial_ref_sys` data is absent, as always).
- Run 1 (fresh copy): `3 ingredient(s) added to the catalogue, 6 found
  there`, `gus-268: 30 change(s) landed this run`,
  `GUS268_TURKISH_MUSAKKA_PROOFS: 4 passed, 0 failed`.
- Run 2 (idempotence): `in place already`, `0 change(s) landed this
  run`, proofs 4/4.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `gus-268: 30 change(s) landed this run`,
  `GUS268_TURKISH_MUSAKKA_PROOFS: 4 passed, 0 failed`.

## Counts before and after

- Exact `count(*)` snapshot of all 120 public base tables before and
  after. The only differences:
  `citations` 129 → 131, `description_sentences` 342 → 346,
  `dish_locations` 28 → 27, `association_sources` 22 → 23,
  `dish_place_associations` 2710 → 2711, `ingredients` 50 → 53,
  `sources` 1760 → 1764, `dish_ingredients` 47 → 56.
- This matches the declaration exactly: `dishes +0`,
  `description_sentences +4`, `ingredients +3`, `dish_ingredients +9`,
  `sources +4`, `citations +2`, `dish_place_associations +1`,
  `association_sources +1`, `dish_locations -1`,
  `dish_sensory_profiles +0`, `dish_accompaniments +0`.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-268-turkish-musakka`, applied_by `Hermes`,
  sha256 as above, note `receipt docs/MIGRATION-RECEIPT-gus-268.md`.
- `scripts/check-live-ledger.py` against live: **PASSED**.

## Production check

- `GET https://gustale.com/dishes/musakka-turkish`: HTTP 200.
- `GET https://api.gustale.com/health`: ok, build `5b3304d`.
- No photo was touched; no migration file was edited.
