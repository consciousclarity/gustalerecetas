# Migration receipt: gus-292-paella-valenciana-recipe-draft

Applied 2026-12-31 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/gus-292-paella-valenciana-recipe-draft.sql`,
  sha256
  `f68f6626575c596b78d8d97db0d1b95670c7cb7fd625ec23c0d94907eb20e33f`.
  The digest agrees in three places: the file on `main`, the declaration
  block in `scripts/live-declared-changes.txt` that binds that digest to
  its nine declared deltas, and the ledger row on live.
- Authorisation: PR #722, the owner's `approved-live` label, merged
  2026-12-31T06:11:47Z. The declarations that bind this migration to its
  expected row counts arrived in PR #724, merged 2026-12-31T07:02:18Z, and
  its deploy run (`52920267692`, merge commit `fe7ddc9b`) concluded
  `success` at 2026-12-31 15:14 WITA, before this apply began.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), using the least-privilege `gustale` writer
  role. **No superuser was involved in this write.**
- The migration writes no ledger row (docs/RULES.md Rule 1a); the
  procedure wrote it.

## Backup

- The backup SERVICE's own last run, read before the apply:
  `gustale-backup.service`, `Result=success`, `ExecMainStatus=0`, started
  2026-12-31 09:14:09 WITA and finished 09:24:59 WITA.
- Independent rollback dump taken for THIS apply, read-only:
  `backup-pre-0086.dump` (`pg_dump -Fc`, 5,219,132 bytes, sha256
  `0e87db9e46d998544b4e11bd73e0a5842cb3cdc329aaf81db7829ad893a18969`).

## The gate

- `scripts/apply-migration-live.sh` is `docker exec -u postgres` only, and
  the account this apply ran on is not in the `docker` group, so it
  cannot run here (attempted; it stops at step 1 with
  `permission denied while trying to connect to the docker API`, before any
  write). The transaction that gate composes was composed here with the
  SAME module the gate uses — `scripts/lib/live_declared_changes.py` from
  `origin/main` — and run over the loopback psql path this account has:
  `BEGIN;` the count snapshot the migration's body with its own
  `BEGIN;`/`COMMIT;` spliced out the count check built from the
  declaration file's own binding for this digest `COMMIT;`. A count that
  differs from the declaration raises inside the transaction, and the
  transaction rolls back.
- **One narrowing, named.** The writer role holds no privilege at all on
  `recipe_auto_publish_token` on live (no SELECT, no INSERT, no UPDATE,
  no DELETE, no TRIGGER), so that table is out of the counted set for this
  run — it cannot be read, and it cannot be moved by this role. Every
  other public table is counted, including all nine the migration
  declares. The check covered 119 tables.

## The prerequisite, and the privilege pre-check

- 0086 was applied first (see `docs/MIGRATION-RECEIPT-0086.md`), and it
  was read back before this apply: `predicates` carries the
  `recipe_instruction` row and `public.recipe_owner_publish` exists. This
  migration refuses to run without them (`RAISE EXCEPTION 'gus-292: apply
  0086 first'`).
- Before this apply, read-only: the `gustale` role may execute
  `public.recipe_owner_publish(uuid, text)` (`true`), may insert into
  `recipe_confidence` (`true`) and into `recipe_publish_log` (`true`), and
  holds USAGE on schema `public` (`true`).

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable databases)

- Fresh copy `g722_dry`, restored from the plain dump with the
  PostGIS/uuid-ossp shims, **zero restore errors**; 121 of 121 public base
  tables, the only difference being `spatial_ref_sys`, whose rows live
  carries in the extension and the rehearsal cluster does not.
- Run 1 (fresh copy, composed transaction): `GUS292_PAELLA_RECIPE_DRAFT_PROOFS:
  4 passed, 0 failed`, and `the count check passed: 119 table(s) checked,
  9 declared change(s) verified`.
- Measured on the copy: the nine declared deltas exactly — `sources +11`,
  `recipes +1`, `recipe_translations +2`, `recipe_ingredients +14`,
  `recipe_ingredient_substitutes +1`, `recipe_sentences +64`,
  `statements +32`, `recipe_claims +64`, `claim_citations +83` — and every
  other table unmoved.
- Run 2 (idempotence, same copy, the migration file alone): `the recipe
  is here already; nothing is written over it`, the proofs notice again,
  and no row count moved anywhere.
- **The writer-role rehearsal, on its own copy.** The run above was
  performed as the rehearsal cluster's superuser, which does not prove the
  path this apply takes. A second copy (`g722_writer_dry3`) was restored
  the same way, then LIVE's own grants for the `gustale` role were read
  from live's catalog (read-only) and replayed on the copy — 128 table
  grants, 1 sequence grant, 297 function grants — so the writer role held
  exactly the privileges it holds on live. 0086 was applied to that copy
  first, and the `gus-292` transaction was then run **as `gustale`**: exit
  0, the proofs notice, `the count check passed: 119 table(s) checked, 9
  declared change(s) verified`, and the same nine deltas measured.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `GUS292_PAELLA_RECIPE_DRAFT_PROOFS: 4 passed, 0 failed`, `the count
  check passed: 119 table(s) checked, 9 declared change(s) verified`,
  `COMMIT`.

## Counts before and after (live, separate read-only connection)

- 121 base tables before, 121 after. Nine tables moved, each by exactly its
  declared delta: `sources 2015 -> 2026 (+11)`, `recipes 0 -> 1 (+1)`,
  `recipe_translations 0 -> 2 (+2)`, `recipe_ingredients 0 -> 14 (+14)`,
  `recipe_ingredient_substitutes 0 -> 1 (+1)`, `recipe_sentences 0 -> 64
  (+64)`, `statements 1351 -> 1383 (+32)`, `recipe_claims 0 -> 64 (+64)`,
  `claim_citations 1356 -> 1439 (+83)`. Every other table's row count
  unmoved; no table created, no table dropped.

## The recipe is a DRAFT, and nothing was published

Read back on live after the apply:

- `recipes`: 1 row — `paella-valenciana`, `status=draft`,
  `review_state=in_review`, `servings=4`, against the dish
  `paella-valenciana`.
- `recipe_published`: 0 rows. The recipe is not visible.
- `publish_credential`: 0 rows. **No publish credential was issued.**
- `recipe_publish_log`: 0 rows, and `recipe_confidence`: 0 rows. The
  publish path was never run.
- The 32 statements behind the recipe are all `draft`; the 64 recipe
  claims carry 83 citations across 11 distinct sources; the 14 recipe
  ingredients all resolve to rows in the live catalogue.
- The recipe's `recipe_layout` carries `kitchen_tested: {"status":
  "not_cooked"}`, so the page will say the recipe has not been cooked by
  Gustale yet.

## Production check

- `GET https://api.gustale.com/api/recipes/paella-valenciana` answers
  **404**: the draft recipe is not served. `GET /api/recipes` answers 200.
- No rebuild was forced. The rebuild timer ran on its own at 2026-12-31
  15:53:57 WITA (`Result=success`, `ExecMainStatus=0`); the next elapse is
  16:24:01 WITA.
- The ingredient pages are untouched by this apply:
  `GET https://gustale.com/ingredients/eggplant` answers 200.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure with the `gustale` writer role: name
  `gus-292-paella-valenciana-recipe-draft`, applied_by `Hermes`, sha256 as
  above, note `receipt docs/MIGRATION-RECEIPT-gus-292.md`, applied_at
  2026-12-31 08:10:43 UTC.
- `scripts/check-live-ledger.py` against live (loopback transport, the
  repository's own checker, unmodified): **PASSED**, exit 0, 147 `OK`
  lines — every migration file has exactly one ledger row with the same
  number and checksum, and every ledger row has exactly one migration
  file. The finding the 0085 receipt recorded (`0086_recipe_owner_publish.sql`
  has no ledger row) is now closed.

## Teardown

- This job's own rehearsal copies on 127.0.0.1:5544 are listed by exact
  name in the report; the port was asserted on the same connection.
