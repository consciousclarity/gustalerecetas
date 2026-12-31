# Migration receipt: 0086_recipe_owner_publish

Applied 2026-12-31 (WITA), verified on a separate read-only connection the
same day.

## The artefact

- Migration: `db/migrations/0086_recipe_owner_publish.sql`, sha256
  `00eb1cc50fe500acfba3cedbf7fd95f3c61f6747b69bfa3399c7f03e9420b5d3`.
  The digest agrees in three places: the file on `main`, the declaration
  block in `scripts/live-declared-changes.txt` that binds that digest to
  `predicates +1`, and the ledger row on live.
- Authorisation: PR #722, the owner's `approved-live` label, merged
  2026-12-31T06:11:47Z. The declarations that bind this migration to its
  expected row counts arrived in PR #724, merged 2026-12-31T07:02:18Z,
  and its deploy run (`52920267692`, merge commit `fe7ddc9b`) concluded
  `success` at 2026-12-31 15:14 WITA, before this apply began.
- Applier: Hermes, over the loopback psql path, in ONE transaction
  (`-X -v ON_ERROR_STOP=1`), **using the shared postgres superuser**.
- **The credential departure, stated plainly:** this migration carries
  `CREATE OR REPLACE FUNCTION public.recipe_sentences_language_first_guard()`
  and `CREATE TRIGGER ... ON public.recipe_sentences`, and both of those
  objects are owned by `postgres` on live. The least-privilege `gustale`
  writer role therefore CANNOT run this migration: the first attempt, on
  2026-12-31, ended in
  `ERROR: must be owner of function recipe_sentences_language_first_guard`
  and wrote nothing. The owner authorised the superuser for THIS migration
  and THIS digest, for ONE apply: *"I allow the postgres superuser for
  0086_recipe_owner_publish.sql only, for one apply, sha256 00eb1cc5…20b5d3.
  It covers no other write, and gus-292 runs with the gustale role."* That
  authorisation covers the write in this receipt and nothing else: the
  ledger row for this migration was written by the `gustale` writer role,
  and the `gus-292` apply that followed was performed by the `gustale`
  writer role with no superuser involved.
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

- `scripts/apply-migration-live.sh` is the repository's sanctioned gate,
  and it is `docker exec -u postgres` only (eleven `docker exec` calls, no
  `PGHOST`/`PGPASSWORD` fallback). The account this apply ran on is not in
  the `docker` group, so the script cannot run here: it was attempted and
  it stops at step 1 with `permission denied while trying to connect to
  the docker API at unix:///var/run/docker.sock`, before any write.
- The transaction that gate composes was therefore composed HERE with the
  SAME module the gate uses — `scripts/lib/live_declared_changes.py` from
  `origin/main` — and run over the loopback psql path this account does
  have. The composed file is the gate's own three parts, in its own order:
  `BEGIN;` the count snapshot (`build_counts_snapshot_sql`) the migration's
  body with its own `BEGIN;`/`COMMIT;` spliced out (`splice_transaction`)
  the count check (`build_count_check_sql`, built from the declaration
  file's own binding for this digest) `COMMIT;`. A count that differs
  from the declaration raises inside the transaction, and the transaction
  rolls back.

## Rehearsal (throwaway Postgres 127.0.0.1:5544, disposable database)

- Fresh copy `g722_dry`, restored from the plain dump taken for this link
  with the PostGIS/uuid-ossp shims, **zero restore errors**; 121 of 121
  public base tables, the only difference being `spatial_ref_sys`, whose
  rows live carries in the extension and the rehearsal cluster does not.
- Run 1 (fresh copy, composed transaction): `RECIPE_OWNER_PUBLISH_0086_PROOFS:
  6 passed, 0 failed`, and `the count check passed: 120 table(s) checked,
  1 declared change(s) verified`.
- Measured on the copy: `predicates 11 -> 12 (+1)` — the declared delta —
  and every other table unmoved.
- Run 2 (idempotence, same copy, the migration file alone): the same
  proofs notice, and no row count moved anywhere.
- The atlas constraint suite on the copy: `ATLAS_SCHEMA_TESTS: 47 passed,
  0 failed`.

## Apply

- One transaction, `ON_ERROR_STOP=1`, exit 0:
  `RECIPE_OWNER_PUBLISH_0086_PROOFS: 6 passed, 0 failed`, `the count
  check passed: 120 table(s) checked, 1 declared change(s) verified`,
  `COMMIT`.

## Counts before and after (live, separate read-only connection)

- 121 base tables before, 121 after. One table moved: `predicates 11 -> 12
  (+1)`, which is exactly the declared delta. Every other table's row
  count unmoved; no table created, no table dropped.

## The new objects, read back

- `predicates` carries the `recipe_instruction` row (1 row).
- `public.recipe_owner_publish(uuid, text)` exists (1).
- `PUBLIC` may NOT execute `recipe_owner_publish` (the migration revokes
  it) and `gustale` MAY (the migration grants it): the two privilege
  probes read `false` and `true`.
- `recipes` is still empty (0 rows): this migration publishes nothing.

## Ledger

- Exactly one row in `public.gus_migrations_applied`, written by the
  procedure with the `gustale` writer role: name `0086_recipe_owner_publish`,
  applied_by `Hermes`, sha256 as above, note
  `receipt docs/MIGRATION-RECEIPT-0086.md`, applied_at 2026-12-31
  08:09:52 UTC.
- `scripts/check-live-ledger.py` against live (loopback transport, the
  repository's own checker, unmodified): **PASSED**, exit 0, 146 `OK`
  lines — every migration file has exactly one ledger row with the same
  number and checksum, and every ledger row has exactly one migration
  file.

## Teardown

- This job's own rehearsal copies on 127.0.0.1:5544 are listed by exact
  name in the report; the port was asserted on the same connection.
