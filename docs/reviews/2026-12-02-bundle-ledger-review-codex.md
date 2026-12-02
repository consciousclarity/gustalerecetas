# Codex review: the bundle ledger migration (PR 3a)

**Reviewer:** OpenAI Codex CLI, via `ask_codex`, read-only mode.
**Reviewed:** `db/migrations/0073_bundles_applied_ledger.sql` and its registration.

This review was written against the FIRST draft of the migration, in which
`bundle_sha256` was the PRIMARY KEY. Both findings below were reproduced
against the live SQL and fixed before the migration was committed.

## The findings, and what was done

No critical findings. The migration should apply to a database with an empty `public` schema, but it fails on a valid rerun once the importer has written a ledger row.

1. **MAJOR — Proof 6 rejects a populated ledger.** The unconditional `count(*) = 0` check raises an exception after the importer records its first bundle, even when the schema is correct and both `CREATE` statements are no-ops. This breaks the rerun requirement and the first-apply convention used by `0072`. Capture whether the table exists before `CREATE TABLE`, then fail only when `NOT v_table_existed AND EXISTS (SELECT 1 FROM public.gus_bundles_applied)`. [Proof 6](/home/alex/projects/gustale.com/db/migrations/0073_bundles_applied_ledger.sql:251), [0072’s first-apply check](/home/alex/projects/gustale.com/db/migrations/0072_media_rights_declarations.sql:107)

2. **MAJOR — The column proofs accept an incompatible existing table.** Proofs 3 and 4 omit `applied_at` and `pr_number`, check only `row_deltas`’s type, and check neither default. For example, an empty ledger missing `applied_at` can pass every proof because `CREATE TABLE IF NOT EXISTS` leaves its definition as-is. Replace the partial checks with an expected-column list that verifies all eight names, types, and nullability, plus `now()` for `applied_at` and `'{}'::jsonb` for `row_deltas`. [Column proofs](/home/alex/projects/gustale.com/db/migrations/0073_bundles_applied_ledger.sql:167)

3. **MINOR — The index proof checks only the relation name.** An index with that name on another table can cause `CREATE INDEX IF NOT EXISTS` to skip creation and still satisfy the proof. Join `pg_index` on `indexrelid`, require `indrelid` to be the ledger’s OID, and check for a valid, non-partial B-tree index with `dish_slug` as its sole key. [Proof 5](/home/alex/projects/gustale.com/db/migrations/0073_bundles_applied_ledger.sql:237), [PostgreSQL `CREATE INDEX`](https://www.postgresql.org/docs/17/sql-createindex.html), [PostgreSQL `pg_index`](https://www.postgresql.org/docs/17/catalog-pg-index.html)

4. **MINOR — The structural proof can miss rewrite rules and incoming foreign keys.** `pg_constraint.contype = 'r'` does not detect rules. An incoming foreign key uses `confrelid` for the ledger, so the current `conrelid` filter misses it, and the trigger check excludes its internal triggers. Use `contype = 'f' AND (conrelid = v_table_oid OR confrelid = v_table_oid)` for foreign keys and a separate `NOT EXISTS` on `pg_rewrite` with `ev_class = v_table_oid` for rules. If the proof is also meant to enforce the header’s no-RLS contract, check `pg_class.relrowsecurity`. [Proof 7](/home/alex/projects/gustale.com/db/migrations/0073_bundles_applied_ledger.sql:272), [PostgreSQL `pg_constraint`](https://www.postgresql.org/docs/17/catalog-pg-constraint.html), [PostgreSQL `pg_rewrite`](https://www.postgresql.org/docs/17/catalog-pg-rewrite.html)

The Drizzle declaration matches the SQL DDL across all eight columns, including nullability, defaults, the primary key, and the index name. The guarded DDL scopes changes to the bundle ledger and its indexes. The migration writes zero rows, references no domain tables, and complies with Rule 1a. All three consumers apply `0073` at the end of the chain and check its proof marker, consistent with the validator’s convention for `chain` entries.

The manifest, transaction, ledger-write, shell syntax, and `git diff --check` checks passed. PostgreSQL execution was unverified. `git status` showed the migration SQL as untracked, so it still needs to be included in the commit. No files were modified.
