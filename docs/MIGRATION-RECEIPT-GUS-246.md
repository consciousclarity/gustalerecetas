# MIGRATION RECEIPT — `gus-246-chongqing-hot-pot-depth.sql`

**Applied to live on 2026-12-01, by Hermes Agent, over SSH to
`root@62.72.7.218`, through `scripts/apply-migration-live.sh`.**

**`LIVE_MIGRATION_OK=1`. The transaction committed.**

This receipt is one of four. `gus-246`, `gus-247`, `gus-248` and `gus-249`
were applied **sequentially**, each through its own full gate cycle — dry run
on the dedicated test Postgres first, then the live apply, then independent
verification. See also `docs/MIGRATION-RECEIPT-GUS-247.md`,
`docs/MIGRATION-RECEIPT-GUS-248.md` and
`docs/MIGRATION-RECEIPT-GUS-249.md`.

---

## Rule 11 — this migration is now frozen

`gus-246` has run on live. It is **immutable**.

- A correction to it requires a **new** migration number.
- The **apply line** is authoritative, not the commit.
- **`public.gus_migrations_applied` is the GUS chain's own ledger.** It is a
  **record, not a mechanism**: nothing reads it to decide whether to run a
  migration. The authoritative record of each apply is this receipt.

---

## The apply

```bash
# on the VPS, from /home/gustale/gustale-rebuild-checkout at b44983c
bash scripts/apply-migration-live.sh db/migrations/gus-246-chongqing-hot-pot-depth.sql
```

- The **postgres** role, not `gustale`.
- The gate is `scripts/apply-migration-live.sh` — the repo's own live-migration
  gate, not a hand-written `psql` invocation.
- The migration carries its own `BEGIN;`/`COMMIT;`. The gate **splices that
  wrapper out** and owns the transaction itself, so the count check runs
  inside the same transaction as the migration's body.

---

## The declared changes, and how they were measured

The gate compares the counts taken inside the transaction, before and after
the migration's body, against what is declared in
`scripts/live-declared-changes.txt`, bound to this migration file's SHA-256:

| table | declared | before | after |
|---|---|---|---|
| `sources` | `+21` | 1493 | 1514 |
| `dish_culture_items` | `+7` | 0 | 7 |
| `dish_culture_item_translations` | `+7` | 0 | 7 |
| `dish_journey_stories` | `+6` | 0 | 6 |
| `dish_journey_name_forms` | `+8` | 0 | 8 |
| `dish_venues` | `+4` | 0 | 4 |
| `dish_venue_translations` | `+4` | 0 | 4 |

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
sources=1514 dish_culture_items=7 dish_culture_item_translations=7
dish_journey_stories=6 dish_journey_name_forms=8 dish_venues=4
dish_venue_translations=4
```

That is a fresh `psql` session against the production database, not the
gate's own session.

---

## The schema change this carried

`gus-246` also runs:

```sql
ALTER TABLE dish_venues ADD COLUMN IF NOT EXISTS confidence text;
```

**This column is what the deployed API needed and did not have.** The API
image built from PR #373's commit (`b44983c`) queries
`dish_venues.confidence`, but the live `dish_venues` table — created by
`gus-243` — had no such column. Every dish with a venue row therefore
returned **HTTP 500** from `GET /api/dishes/<slug>/depth`:

```
ERROR: column dish_venues.confidence does not exist
```

After this migration, the column exists and those endpoints return 200.
See `docs/MIGRATION-RECEIPT-GUS-249.md` for the endpoint check.

---

## The ledger row

Written by the apply procedure, **not** by the migration file:

```sql
INSERT INTO public.gus_migrations_applied
  (name, applied_at, applied_by, sha256, note)
VALUES (
  'gus-246-chongqing-hot-pot-depth',
  now(), 'Hermes',
  '27d8a015af2ce5368e1dfd71fa1cfb97d55adbb278f5596144752db563d0ddcb',
  'applied by scripts/apply-migration-live.sh through the DECLARED-CHANGES gate; ...'
);
```

The `sha256` is **this migration file's own SHA-256**:

```
27d8a015af2ce5368e1dfd71fa1cfb97d55adbb278f5596144752db563d0ddcb  db/migrations/gus-246-chongqing-hot-pot-depth.sql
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
