# MIGRATION RECEIPT — `gus-247-chongqing-hot-pot-anatomy.sql`

**Applied to live on 2026-12-01, by Hermes Agent, over SSH to
`root@62.72.7.218`, through `scripts/apply-migration-live.sh`.**

**`LIVE_MIGRATION_OK=1`. The transaction committed.**

This receipt is one of four. `gus-246`, `gus-247`, `gus-248` and `gus-249`
were applied **sequentially**, each through its own full gate cycle — dry run
on the dedicated test Postgres first, then the live apply, then independent
verification. See also `docs/MIGRATION-RECEIPT-GUS-246.md`,
`docs/MIGRATION-RECEIPT-GUS-247.md`, `docs/MIGRATION-RECEIPT-GUS-248.md` and
`docs/MIGRATION-RECEIPT-GUS-249.md`.

---

## Rule 11 — this migration is now frozen

`gus-247-chongqing-hot-pot-anatomy.sql` has run on live. It is **immutable**.

- A correction to it requires a **new** migration number.
- The **apply line** is authoritative, not the commit.
- **`public.gus_migrations_applied` is the GUS chain's own ledger.** It is a
  **record, not a mechanism**: nothing reads it to decide whether to run a
  migration. The authoritative record of each apply is this receipt.

---

## The apply

```bash
# on the VPS, from /home/gustale/gustale-rebuild-checkout at b44983c
bash scripts/apply-migration-live.sh db/migrations/gus-247-chongqing-hot-pot-anatomy.sql
```

- The **postgres** role, not `gustale`.
- The gate is `scripts/apply-migration-live.sh` — the repo's own live-migration
  gate, not a hand-written `psql` invocation.

---

## The declared changes, and how they were measured

The gate compares the counts taken inside the transaction, before and after
the migration's body, against what is declared in
`scripts/live-declared-changes.txt`, bound to this migration file's SHA-256:

| table | declared | before | after |
|---|---|---|---|
| `dish_anatomy_parts` | `+8` | 0 | 8 |
| `citations` | `+8` | 121 | 129 |
| `media` | `+1` | 1339 | 1340 |

**Every other table was unchanged.** The gate's own diff reported:

```
IDENTICAL: every table count except the declared ones is unchanged
```

The deltas were **measured**, not guessed: the migration was applied to a
**copy** of live on the dedicated test Postgres, and the counts were read
before and after.

---

## Independent verification

Read back on a **separate connection**, after the gate's transaction had
committed:

```
dish_anatomy_parts=8 citations=129 media=1340
```

That is a fresh `psql` session against the production database, not the
gate's own session.

---

## The ledger row

Written by the apply procedure, **not** by the migration file:

```sql
INSERT INTO public.gus_migrations_applied
  (name, applied_at, applied_by, sha256, note)
VALUES (
  'gus-247-chongqing-hot-pot-anatomy.sql',
  now(), 'Hermes',
  'df8233b69d9d2903bf85ea0d22e7148d18d30f957cb2a8391c55ae84d3e5c6e6',
  'applied by scripts/apply-migration-live.sh through the DECLARED-CHANGES gate; ...'
);
```

The `sha256` is **this migration file's own SHA-256**:

```
df8233b69d9d2903bf85ea0d22e7148d18d30f957cb2a8391c55ae84d3e5c6e6  db/migrations/gus-247-chongqing-hot-pot-anatomy.sql
```

---

## The dry run came first

The gate's order is: snapshot → dry run on a copy → apply + count check in
one transaction → independent verification.

The dry run ran on a **copy of live restored on the dedicated test
Postgres** (`gustale-test-postgres`, 127.0.0.1:5434) — **never** on the
production cluster. A dry-run failure stops everything, and live is not
touched at all. The copy was dropped afterwards; the production cluster's
database count was unchanged (9) after all four applies.
