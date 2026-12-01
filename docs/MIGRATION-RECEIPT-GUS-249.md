# MIGRATION RECEIPT — `gus-249-chongqing-hot-pot-places.sql`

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

`gus-249-chongqing-hot-pot-places.sql` has run on live. It is **immutable**.

- A correction to it requires a **new** migration number.
- The **apply line** is authoritative, not the commit.
- **`public.gus_migrations_applied` is the GUS chain's own ledger.** It is a
  **record, not a mechanism**: nothing reads it to decide whether to run a
  migration. The authoritative record of each apply is this receipt.

---

## The apply

```bash
# on the VPS, from /home/gustale/gustale-rebuild-checkout at b44983c
bash scripts/apply-migration-live.sh db/migrations/gus-249-chongqing-hot-pot-places.sql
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
| `dish_place_associations` | `+3` | 2713 | 2716 |
| `association_sources` | `+6` | 0 | 6 |
| `association_review_log` | `+3` | 50 | 53 |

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
dish_place_associations=2716 association_sources=6 association_review_log=53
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
  'gus-249-chongqing-hot-pot-places.sql',
  now(), 'Hermes',
  '0010fb73b2394b5bff714cb53503c7d6a463a86a8d6a0f2f3bbc02fc3ba3ac60',
  'applied by scripts/apply-migration-live.sh through the DECLARED-CHANGES gate; ...'
);
```

The `sha256` is **this migration file's own SHA-256**:

```
0010fb73b2394b5bff714cb53503c7d6a463a86a8d6a0f2f3bbc02fc3ba3ac60  db/migrations/gus-249-chongqing-hot-pot-places.sql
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

---

## The endpoint check, after the fourth apply

With all four migrations committed, the read-only check against the running
API on `127.0.0.1:4000`:

```
GET /api/dishes/chongqing-hot-pot/depth   -> HTTP 200   (20811 bytes)
```

```
TOP KEYS: ['dish', 'culture', 'venues', 'nameTrail', 'stories', 'anatomy']
  culture: 7 entries
  venues: today / history
  nameTrail: 8 entries
  stories: 6 entries
  anatomy: media / parts
```

The 500 that the `b44983c` deploy produced is gone:

```
chongqing-hot-pot    200      (was 500)
ramen                200      (was 500)
goulash              200      (was 500)
congee               200      (was 500)
```

The cause was the missing `dish_venues.confidence` column, which
`gus-246` carried. The endpoint read `confidence` from a table that had no
such column, so every dish with a venue row returned 500.

---

## `gus-245` was deliberately NOT applied

The live ledger ends at `gus-244`, then jumps to `gus-246`. `gus-245`
(`dish-duplicate-merges`) merges three duplicate slugs — `shakshouka` ->
`shakshuka`, `manti-food` -> `manti`, `menemen-food` -> `menemen` — and does
not touch the pilot dish.

It was left unapplied on purpose: it has **no declarations** in
`scripts/live-declared-changes.txt`, and the gate refuses a migration that
declares nothing while changing anything. The gate has **no contiguity
rule**, so its absence did not block `gus-246`..`gus-249`. Its receipt,
`docs/MIGRATION-RECEIPT-GUS-245.md`, already reads "NOT YET APPLIED TO LIVE",
which matches the ledger.

Applying `gus-245` later needs its own declarations and its own owner's go.
