# Migration receipt: 0085_ingredient_pages

Applied 2026-12-31 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/0085_ingredient_pages.sql`,
  sha256 `62c95b8ebccc426d772ff6d97704e03c55d041201dbd5fd95e55e2bc636ae6b3`.
  The digest agrees in two places: the file on `main`, and the ledger row
  on live. (This migration has no block in
  `scripts/live-declared-changes.txt`: it creates one table and writes no
  rows, so there is no per-table delta to declare. The expectation comes
  from the pull request: one empty table, `ingredient_pages`, and no
  existing row touched.)
- Authorisation: PR #721, the owner's `approved-live` label, merged
  2026-12-31T05:50:52Z; the owner's standing rule of 2026-12-30 says that a
  merged, green-deploy `approved-live` pull request is applied by the agent
  without a further message, and the CI run for this merge commit
  (`83bd957`) concluded `success` before the apply began.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-0085.dump` (`pg_dump -Fc`, 5,215,575 bytes, sha256
  `bb676fd8376e24fa20770a6801d7b5e8889686c90ea6e002e7e1a5e5e1e0ae1a`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `0085_dry`, restored from the plain dump taken for this link,
  with **zero restore errors**; 120 of 120 public base tables with
  identical row counts to live.
- Run 1 (fresh copy): `0085_INGREDIENT_PAGES_PROOFS: 3 passed, 0 failed` —
  the notice the pull request states. Measured on the copy: the only
  change is the NEW table `ingredient_pages` with 0 rows; no table
  dropped, no row count moved anywhere else.
- Run 2 (idempotence, same copy): the same proofs notice, and no row
  count moved (`CREATE TABLE IF NOT EXISTS` is the whole second run).

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `0085_INGREDIENT_PAGES_PROOFS: 3 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- 120 base tables before, 121 after; the only new table is
  `ingredient_pages` with 0 rows. No table dropped; every pre-existing
  table's row count unmoved.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `0085_ingredient_pages`, applied_by `Hermes`, sha256 as
  above, note `receipt docs/MIGRATION-RECEIPT-0085.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **FAILED, one finding: `0086_recipe_owner_publish.sql` has no ledger
  row.** That is the correct mid-chain state, not a defect of this apply:
  0086 belongs to PR #722 and was not yet applied when this receipt was
  written. The checker passed on all 145 other rows, this one included.

## Production check

- API, immediately after the apply: `GET /api/ingredients/eggplant`
  answers 200 with `page: null` — read by VALUE, not by key presence —
  against the now-existing empty table, exactly the behaviour the pull
  request specifies (the code went live before the migration; while the
  table is empty, `page` is `null`). `GET /api/ingredients/garlic`
  answers 404 because garlic is a draft ingredient, which is correct and
  unrelated to this migration.
- Public page after the rebuild tick: the timer ticked at 2026-12-31
  14:51:10 WITA, the unit went inactive at 14:53:42 with `Result=success`,
  `ExecMainStatus=0` — a new run, distinguished from the previous one by
  its start timestamp (the previous run started 14:18:41). After the tick,
  `https://gustale.com/ingredients/eggplant` serves 200 and carries "Its
  journey has not been researched yet." — the correct rendering while the
  table is empty — and `GET /api/ingredients/eggplant` still answers
  `page: null`. 0085 moved no content row, so the rebuild had no page
  change to publish; the check is that the served surface is unchanged
  and healthy after the tick.

## Teardown

- This job's own rehearsal copy `0085_dry` on 127.0.0.1:5544 was dropped
  by its exact name after the apply was verified (port asserted on the
  same connection: 5544). Nothing else was dropped.
