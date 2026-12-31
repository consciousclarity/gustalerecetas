# Migration receipt: gus-293-ingredient-pages

Applied 2026-12-31 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-293-ingredient-pages.sql`, sha256
  `6f77e238272c4fe6ae7616c8451ab15c647e6c4d01f84882c1a32ba3d8d0c10d`.
  The digest agrees in three places: the file on `main`, the declaration
  block in `scripts/live-declared-changes.txt` that binds that digest to
  its two declared deltas, and the ledger row on live.
- Authorisation: PR #734, the owner's `approved-live` label, merged
  2026-12-31T11:39:33Z (merge commit `9566fcb58c4900e3c34f2589e7c5396705d7d5a8`).
  The deploy run on that merge commit concluded `success` before this
  apply began.
- Applier: Hermes — **this agent**, over the loopback psql path, in ONE
  transaction (`-X -v ON_ERROR_STOP=1`), using the least-privilege
  `gustale` writer role. **No superuser was involved in this write** — the owner did not
  name one, so none was used (Rule 1).
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- The backup SERVICE's own last run, read before the apply:
  `gustale-backup.service`, `Result=success`, `ExecMainStatus=0`, started
  2026-12-31 09:14:09 WITA and finished 09:24:59 WITA.
- Independent rollback dump taken for THIS apply, read-only:
  `pre-gus293-20261231-115547.dump` (`pg_dump -Fc`, 5,247,833 bytes,
  sha256 `95038d03297186cfe41d16a8ccb4a86a7be8b18655aca60cd0204f0f67691a28`).

## The rehearsal

- A fresh copy of live, restored from that dump into a disposable
  database on the THROWAWAY Postgres instance — the house's disposable
  rehearsal instance on the loopback interface, never the live one.
  Zero restore errors; live's own grants for the writer role replayed
  on it, zero grant errors.
- Run 1, as the writer role: `GUS293_INGREDIENT_PAGES_PROOFS: 2 passed,
  0 failed`, and the count check passed — 119 tables checked, 2 declared
  changes verified.
- The measured delta: `ingredient_pages` 0 → 2 (**+2**), `ingredients`
  111 → 111 (**+0**), every other table unmoved. That is exactly the
  declaration bound to this digest.
- Run 2, the migration file alone: no row count moved.

## The apply

- One transaction over loopback psql on 2026-12-31. COMMIT.
  `GUS293_INGREDIENT_PAGES_PROOFS: 2 passed, 0 failed`, and the count
  check passed — 119 tables checked, 2 declared changes verified —
  identical to the rehearsal.
- The independent read-back, on a SEPARATE read-only connection:
  `ingredient_pages` 0 → 2 (**+2**), `ingredients` 111 → 111 (**+0**),
  and no other table's count moved.
- The rows, read back: `eggplant` — published, scientific name
  `Solanum melongena`, `last_edited_by='gus-293'`; `garlic` — published,
  scientific name `Allium sativum`, `last_edited_by='gus-293'`; and one
  `ingredient_pages` row each, `checked_on=2026-12-31`.

## The ledger

- `gus_migrations_applied`: `gus-293-ingredient-pages`, sha256
  `6f77e238272c4fe6ae7616c8451ab15c647e6c4d01f84882c1a32ba3d8d0c10d`,
  `applied_by='Hermes'`, applied_at 2026-12-31 11:56:06 UTC, note naming
  the receipt. Exactly one row.
- `scripts/check-live-ledger.py --db-url <loopback>` run over the live
  database afterwards: **PASSED** — every migration file has exactly one
  ledger row with the same number and checksum, and every ledger row has
  exactly one migration file. Its own line for this migration reads
  `OK    gus-293-ingredient-pages  6f77e238272c4fe6ae7616c8451ab...`.

## The production check

- The API, immediately after the apply:
  `GET /api/ingredients/garlic` → **200**, `page` present and not null;
  `GET /api/ingredients/eggplant` → **200**, `page` present and not
  null. Before the apply, `/api/ingredients/garlic` answered **404** and
  both pages' `page` was null, so the write is what changed them.
- The PUBLIC pages, after the rebuild: `https://gustale.com/ingredients/garlic`
  → **200** and carrying the new page text; the same for
  `/ingredients/eggplant`.
- The rebuild was NOT forced. The rebuild timer fired at 20:00:32 WITA and
  exited in 0 seconds — its step 1 takes the shared deploy lock, and the
  CI deploy of `a156728e` (11:51:36 → 12:02:50 UTC) held that lock at
  the time. The new content reached the served pages when that CI deploy
  published its build at 12:02:50 UTC, which the watcher recorded as the
  transition from `content=absent` to `content=PRESENT` between 12:02:23
  and 12:02:53 UTC.
- The pages are still served: `https://gustale.com/ingredients/garlic`
  returns 200 (185,112 bytes) and `/ingredients/eggplant` returns 200
  (161,272 bytes), both carrying the new body, re-checked after the
  later rebuild of `fe40a393` that published the gus-294 pages.

## The teardown

- The rehearsal copy this apply created, `gus293_apply_dry`, was dropped
  by its EXACT name afterwards, with the port asserted in the SAME
  connection that issued the drop. The throwaway instance holds only its
  stock `postgres` database again.

## Outstanding

- `gus-294-ingredient-pages` (PR #736) is a SEPARATE artefact and is NOT
  applied by this receipt. It carries its own declaration, its own
  rehearsal and its own ledger row, and it needs the owner's
  `approved-live` label and merge before it can be applied.
