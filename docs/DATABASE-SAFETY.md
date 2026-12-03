# Database safety rules

These rules are about **the live database** (`gustale`, on the `shared-postgres`
container on the production VPS). They are enforced in code as well as written
here: see [the enforcement](#where-each-rule-is-enforced).

## 1. Never DROP or CREATE a database on `shared-postgres`

**No `DROP DATABASE`, no `CREATE DATABASE`, no `DROP ROLE`, no `CREATE ROLE` on
`shared-postgres` — ever, for any reason, under any environment variable.**

`DROP DATABASE` and `CREATE DATABASE` are **cluster-scoped**: they act on the
whole Postgres instance, not on one database. `shared-postgres` is shared with
other projects (bali, dewata, n8n, scribe) as well as with the live `gustale`
database, so a throwaway database created there is a hazard for all of them.

### This has already happened

On **2026-11-06** the live `gustale` database was dropped and recreated empty.
A diagnostic script ran

```sql
DROP DATABASE IF EXISTS gustale; CREATE DATABASE gustale;
```

against `shared-postgres`, while a stale `GUSTALE_DB_IS_THROWAWAY=1` was
exported in the shell. The guard was supposed to stop exactly this and did not,
because the variable could widen the permission it existed to restrict.

The database was restored from a backup. The full report, including the
timeline and the data-loss analysis, is
[docs/INCIDENT-2026-11-06-live-db-drop.md](docs/INCIDENT-2026-11-06-live-db-drop.md).

## 2. The live database's NAME is refused always

`resolve("gustale")` in [`scripts/lib/db_guard.py`](scripts/lib/db_guard.py)
**always raises**. No environment variable can widen that permission.

In particular **not** `GUSTALE_DB_IS_THROWAWAY=1`. That variable used to be able
to turn the refusal off, which is precisely how the incident happened: the CI's
Postgres service container was also named `gustale`, so the guard had to ask
*which server* it was talking to, and a stale export of that flag on the
production host made the guard hand out the live name.

The CI's database is now named `gustale_ci`, so the live name is unique on
every host and can be refused by name alone.

**Every variable in the guard can only ever narrow what is permitted.** There
is no variable that widens it.

## 3. Test and throwaway databases live on the dedicated test Postgres

A throwaway database does not live on the production cluster at all. It lives
on `gustale-test-postgres`, port **5434** (production is 5432), with the same
PostGIS image production uses.

```bash
source scripts/lib/test_pg.sh
test_pg_up                       # start it
test_pg_create "$DB"             # create a throwaway database
test_pg_run "$DB" -f some.sql    # run SQL against it
test_pg_drop "$DB"               # drop it
```

The helper refuses the live name itself, unconditionally.

## 4. A copy of the live database is still a copy

Some scripts must make a copy of the live database — the live-migration gate
and the account-deletion gate. Those copies are made **on
`shared-postgres`**, because a `pg_dump | pg_restore` copy, and a
`CREATE DATABASE ... TEMPLATE` copy, have to be on the same cluster to be
faithful.

Those scripts:

- create and drop only the **copy** (`gustale_atlas_gate_copy`,
  `gustale_delacct_$$`), never the live database;
- must never name the live database as their drop target;
- are listed, with their reasons, in the allowlist of
  [`scripts/check-no-production-db-drops.py`](scripts/check-no-production-db-drops.py).

### The dry-run is NOT one of them

`scripts/dryrun-migration.sh` used to make its copy on `shared-postgres`
too, and used to be exempt from the production-cluster scanner. Both
were wrong, and both were corrected on **2026-11-07**.

The exemption's reason was "the copy must be on the same cluster to be
a faithful copy". That is not true: a `pg_dump | pg_restore` copy is
faithful **wherever** it is restored. The dry-run now restores its copy
on the **dedicated test Postgres** (`gustale-test-postgres`, port 5434),
and drops the copy and both snapshots when it finishes, so it leaves
nothing behind.

The live database is only ever **read** by the dry-run, and only by
`pg_dump`. The snapshot is taken inside the production container —
because that is where the `pg_dump` binary is — and copied out with
`docker cp`, because the host and the container do not share `/tmp`.

Its exemption has been **removed** from
[`scripts/check-no-production-db-drops.py`](scripts/check-no-production-db-drops.py),
and
[`scripts/test-check-no-production-db-drops.py`](scripts/test-check-no-production-db-drops.py)
has a case that drives the scanner with the dry-run's old shape and
proves it is caught. So the rule is now enforced, not just written down.

## 5. Approval for a live action is per operation and must be explicit

Never infer approval for a live action from an earlier approval, from a general
permission, or from CI being green. A hold ("not yet", "wait for CI", "hold
until X") is a hold on **that operation** until the owner lifts it in a message
that names it.

A live write goes through:

1. the live-approval gate (`scripts/check-live-approval.sh`) — the owner's
   `approved-live` label on the specific PR;
2. `scripts/apply-migration-live.sh` — the only sanctioned path to a live
   schema change, which reads the declared changes, snapshots, makes a copy,
   dry-runs the migration **and** the count check on that copy, applies both
   in **one transaction** to live, and verifies independently afterwards;

   ### The declared changes

   The gate does not compare live against a fixed list of counts. It compares
   live against **what the migration says it will change**, declared in
   [`scripts/live-declared-changes.txt`](../scripts/live-declared-changes.txt):

   ```
   <the migration file's sha256>  <table>  <expected delta>
   ```

   One line per migration, per table, per expected delta, bound to the
   migration file's sha256. **An undeclared change fails, and a delta that
   does not match fails.** The check runs **before** the commit: the
   migration's body and the count assertion run in one transaction, so a
   failed check means `ROLLBACK` and live stays unchanged.

   The file holds **two kinds of binding**, and they cannot satisfy each
   other:

   ```
   <64 hex>          <table>  <delta>   # a SQL MIGRATION
   bundle:<64 hex>   <table>  <delta>   # a data BUNDLE
   ```

   A bundle is DATA -- a YAML file -- and has no migration file, so it is
   bound to the sha256 of its own bytes instead. The two kinds are
   **disjoint**: a sha256 is 64 characters drawn from `[0-9a-f]`, and the
   prefix contains a colon, so no digest can ever begin with `bundle:`.
   The lookups filter on the **type** of the declaration, so a bundle
   declaration can never authorize a SQL migration, and a SQL declaration
   can never authorize a bundle -- not even when the two digests are
   byte-for-byte identical. A malformed line of either kind is refused
   loudly, and it poisons the whole file, so one bad line cannot leave the
   gate with a partial view.

   The gate owns the transaction. A migration's own `BEGIN;`/`COMMIT;` is
   spliced out and the gate wraps the body itself — otherwise the migration
   would commit before the check could run. A migration that carries
   transaction control the gate cannot control is **refused**.

   There is **no environment variable** that points the gate at a different
   declarations file. A variable naming it could widen the permission, and
   §2 says no variable widens the guard. The file lives in the repo, so the
   declarations travel with the code that is reviewed.
3. the guard's three-signal opt-in — the calling script must be on the
   guard's allowed-writers list, `GUSTALE_LIVE_DB_ALLOW=1` must be set for that
   invocation, and `GUSTALE_LIVE_PURPOSE` must name the operation.

## Where each rule is enforced

| Rule | Enforced by |
|---|---|
| The live name is refused always | `scripts/lib/db_guard.py` → `resolve()` |
| No env var can widen the guard | `scripts/test-db-guard.py` (the incident's exact combination is a test case) |
| The vitest suite never runs on live | `apps/api/test/setup.ts` |
| No script drops a DB on production | `scripts/check-no-production-db-drops.py` |
| …and that gate can fail | `scripts/test-check-no-production-db-drops.py` |
| No script defaults to the live DB | `scripts/check-no-live-db-defaults.py` |
| …and that gate can fail | `scripts/test-check-no-live-db-defaults.py` |
| Every new migration is transactional | `scripts/check-migrations-are-transactional.py` |
| …and that gate can fail | `scripts/test-check-migrations-are-transactional.py` |
| A live change must be declared, and the declaration must match | `scripts/live-declared-changes.txt` → `scripts/lib/live_declared_changes.py` |
| …and that gate can fail | `scripts/test-live-declared-changes.py` (184 checks) and `scripts/test-apply-migration-live-copy.sh` (the refusal cases) |
| A bundle declaration can never authorize a SQL migration, and the reverse | `scripts/lib/live_declared_changes.py` (the separate `BundleDeclaration` type) → `scripts/test-bundle-declarations.py` (70 checks) |
| The count check can never be a DEAD check (one that passes everything) | `scripts/lib/live_declared_changes.py` (the snapshot COALESCES, and the check REFUSES an empty before-map) → `scripts/test-live-declared-changes.py` §12 |
| The gate's WRITER and its SHAPE CHECK cannot disagree | `scripts/apply-migration-live.sh` (the writer emits a signed delta) → `scripts/test-live-declared-changes.py` §13 (runs the REAL gate) |
| The gate runs its copy on the TEST Postgres, never on production | `scripts/test-apply-migration-live-copy.sh` |
| The declarations and the rule module are gated too | `scripts/check-live-approval.sh` (`GATED_PATHS`) |
| …and that gate can fail | `scripts/test-live-approval-gate.sh` |

All of these run in CI. A gate that cannot fail is not a gate, so each scanner
has a test that drives it with the cases it must catch.
