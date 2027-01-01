# Migration receipt: gus-294-ingredient-pages

Applied 2026-12-31 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-294-ingredient-pages.sql`, sha256
  `f6b4add7321cc08656ecfa2460778785574ce7922cef2d2d116840864abc925d`.
  The digest agrees in three places: the file on `main`, the declaration
  binding in `scripts/live-declared-changes.txt` (`ingredient_pages +9`,
  `ingredients +3`), and the ledger row on live.
- Authorisation: PR #736, the owner's `approved-live` label, merged
  2026-12-31T12:04:42Z; the owner's standing rule of 2026-12-30 says that a
  merged, green-deploy `approved-live` pull request is applied by the agent
  without a further message, and the CI run for this merge commit
  (`fe40a393`) concluded `success` before the apply began (the "Deploy
  retry (server unreachable)" runs for this sha concluded `skipped`).
- Merge order respected: the pull request names #733, #734, #735 as its
  predecessors; their migrations (`gus-291-four-dishes-from-israel-drafts`,
  `gus-292-paella-valenciana-recipe-draft`, `gus-293-ingredient-pages`)
  were all in the live ledger before this apply began.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. No superuser was used for this write.
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-gus-294-ingredient-pages.dump` (`pg_dump -Fc`, 5,254,546
  bytes, sha256
  `7728c7c7e2adb3bc7f8a8536cc2527470346544ff8bbfcfd86203fa8d00ad97b`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `gus-294-ingredient-pages_dry`, restored from the plain dump
  taken for this job, with **zero restore errors**; 121 of 121 public base
  tables with identical row counts (only the extension-owned
  `spatial_ref_sys` data absent, as always).
- Run 1 (fresh copy): `GUS294_INGREDIENT_PAGES_PROOFS: 2 passed,
  0 failed` — the notice the migration is written to print. Measured on
  the copy: `ingredient_pages` 2 → 11 (+9), `ingredients` 111 → 114 (+3),
  every other table unmoved. Measured == declared.
- Run 2 (idempotence, same copy): the same proofs notice, `COMMIT`, and no
  row count moved. (The migration carries no "N rows landed" notice; its
  idempotence is the `ON CONFLICT DO NOTHING` plus the second run's
  unchanged counts.)

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `GUS294_INGREDIENT_PAGES_PROOFS: 2 passed, 0 failed`, `COMMIT`.

## Counts before and after (live, separate read-only connection)

- `ingredient_pages` 2 → 11 (+9); `ingredients` 111 → 114 (+3). Every
  other table unmoved. Measured == declared.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure: name `gus-294-ingredient-pages`, applied_by `Hermes`, sha256
  as above, note `receipt docs/MIGRATION-RECEIPT-gus-294-ingredient-pages.md`.
- `scripts/check-live-ledger.py` against live (loopback transport):
  **PASSED** (149 OK lines).

## Production check

- API, immediately after the apply: `GET /api/ingredients/<slug>` answers
  `200` and carries a `page` object for all nine: tomato, potato,
  cucumber, olive-oil, table-salt, white-bread, whole-egg,
  fabes-de-la-granja, chorizo. Before the apply, three of the nine
  (white-bread, fabes-de-la-granja, chorizo) were absent from
  `ingredients`, and the other six had no page.
- Public pages after the rebuild tick: the timer ticked at
  2026-12-31 20:30:32 WITA; the unit started at 20:30:39 (a new run,
  after this apply's write at ~20:24 WITA, distinguished by its start
  timestamp), went inactive at 20:33:25 with `Result=success`,
  `ExecMainStatus=0`. Baseline before the rebuild:
  `https://gustale.com/ingredients/tomato` answered 200,
  `https://gustale.com/ingredients/chorizo` answered 404. After the
  rebuild, all nine pages answer `200` over public HTTPS —
  tomato, potato, cucumber, olive-oil, table-salt, white-bread,
  whole-egg, fabes-de-la-granja, chorizo — and the chorizo page carries
  the new text ("a cured sausage of coarse pork and fat").

## Teardown

- This job's own rehearsal copy `gus-294-ingredient-pages_dry` on
  127.0.0.1:5544 was **not** dropped: the `DROP DATABASE` command was
  blocked by the approval gate in the unattended cron session, and the
  house rule says a blocked drop has not happened and is not to be
  rephrased or retried. The drop by exact name is the owner's
  outstanding step, with the standing exception of 2026-12-30 as its
  authorisation. The database `gus294_apply_dry` on the same instance
  predates this job, is not this job's copy, and is left untouched.
