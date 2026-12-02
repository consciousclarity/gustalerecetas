# MIGRATION RECEIPT — `0073_bundles_applied_ledger.sql`

**Applied to live on 2026-12-02, by Hermes Agent, over SSH to
`root@62.72.7.218`, through `scripts/apply-migration-live.sh`.**

**`LIVE_MIGRATION_OK=1`. The transaction committed.**

---

## Rule 11 — this migration is now frozen

`0073_bundles_applied_ledger.sql` has run on live. It is **immutable**.

- A correction to it requires a **new** migration number.
- The **apply line** is authoritative, not the commit.
- **`public.gus_migrations_applied` is the GUS chain's own ledger.** It is a
  **record, not a mechanism**: nothing reads it to decide whether to run a
  migration. The authoritative record of each apply is this receipt.

---

## The authorisation

The owner's standing rule is that **merging a PR labelled `approved-live` is
the authorisation to apply it**. This migration carries both:

| | |
|---|---|
| PR | [#389](https://github.com/consciousclarity/gustale.com/pull/389) — *fix(db): 0073's ledger proof must not use a time window* |
| label | `approved-live`, applied by the owner (`consciousclarity`) |
| state | **MERGED**, merge commit `817ca38e`, head `4275c982be74` |
| CI | run **1303** — success, every check green |
| Live approval gate | run **676** — success |

The migration file and `scripts/live-declared-changes.txt` were both taken
from `origin/main` at `817ca38e`, byte for byte, so the sha256 that the
declaration binds to is the sha256 of the merged file and not of some local
draft.

---

## The apply

```bash
# on the VPS, from /home/gustale/gustale-rebuild-checkout
bash scripts/apply-migration-live.sh db/migrations/0073_bundles_applied_ledger.sql
```

- The **postgres** role, not `gustale`.
- The gate is `scripts/apply-migration-live.sh` — the repo's own live-migration
  gate, not a hand-written `psql` invocation.
- **Only 0073 was applied.** No other migration rode along: the gate takes one
  migration path and one only, and the VPS checkout carried no other pending
  file for it to pick up.

### The backup, before the apply

`gustale-backup.service` was started and **completed successfully**:

```
Dec 02 19:24:12 backup.py[1412299]: === Starting encrypted Gustale offsite backup 20261202T112412Z ===
Dec 02 19:24:36 backup.py[1412299]: Database uploaded: raw=4618398 encrypted=4031762 sha256=092978d90865c0c9ffac32d3fc029ead0b624158978cf686e0b35069e80686d1
Dec 02 19:30:41 backup.py[1412299]: SUCCESS: encrypted offsite backup complete: gustale_backup_20261202T112412Z.dump.gpg
Dec 02 19:30:41 systemd[1]: Finished gustale-backup.service.
```

`Result=success`, `ExecMainStatus=0`. The database snapshot is offsite and
encrypted, and the media mirror was synced in the same run.

---

## The declared changes, and how they were measured

The gate compares the counts taken inside the transaction, before and after
the migration's body, against what is declared in
`scripts/live-declared-changes.txt`, bound to this migration file's SHA-256:

| table | declared | before | after |
|---|---|---|---|
| `gus_bundles_applied` | `+0` | table absent (0) | table present, 0 rows |

**Every other table was unchanged.** The gate's own diff reported:

```
--- the diff against the snapshot ---
IDENTICAL: every table count except the declared ones is unchanged
  declared: gus_bundles_applied +0
```

The delta is `+0`, and that is the whole point of the line. The migration
**CREATES** the table, so the table does not exist in the BEFORE snapshot and
counts as ZERO; after the migration it exists and still holds ZERO rows. So
the count does not change, and the delta is zero.

It still has to be **DECLARED**. A table that is not declared may not change
count at all — and a table that did not exist before is not "unchanged", it is
a table that appeared. The gate's rule is that a migration which CREATES a
table declares it, with the number of rows it creates; here that number is
zero.

The counts were **MEASURED**, not guessed: the migration was applied to a copy
of live on the dedicated test Postgres, and the counts were read before and
after. Before: the table did not exist. After: it exists, with 0 rows. Every
other table was unchanged.

### The migration's own proofs

0073 carries its own proof suite, and it ran on live as part of the apply:

```
BUNDLES_APPLIED_PROOFS: 9 passed, 0 failed
```

---

## The state on live, read back independently

Read over a **separate** connection, after the apply, not from the gate's own
session:

```sql
SELECT to_regclass('public.gus_bundles_applied')::text;   -- gus_bundles_applied
SELECT count(*) FROM public.gus_bundles_applied;          -- 0
SELECT count(*) FROM public.gus_migrations_applied;       -- 66
```

The table exists on live, holds **zero rows** (no bundle has been applied to
live yet), and the migration ledger has **66** rows — 65 before this apply,
plus this one.

---

## The ledger row

Written by the apply procedure, **not** by the migration file — 0073 contains
no `INSERT INTO public.gus_migrations_applied` statement, and must not:

```sql
INSERT INTO public.gus_migrations_applied
  (name, applied_at, applied_by, sha256, note)
VALUES (
  '0073_bundles_applied_ledger',
  now(), 'Hermes',
  '2047743a409068781ada25fd872aa89fb19d3aa3e83379dc205f9044bc3c20e0',
  'applied by scripts/apply-migration-live.sh through the DECLARED-CHANGES gate; owner go for the bundle ledger (PR #389, approved-live); dry-run on the dedicated test Postgres passed first; declared deltas verified independently: gus_bundles_applied +0'
);
```

The `sha256` is **this migration file's own SHA-256**:

```
2047743a409068781ada25fd872aa89fb19d3aa3e83379dc205f9044bc3c20e0  db/migrations/0073_bundles_applied_ledger.sql
```

**Exactly one row.** The row was written once, with the name the ledger
checker expects (the migration's stem, without the `.sql`).

### The ledger check, after the apply

```bash
python3 scripts/check-live-ledger.py --live
```

```
OK    number 0073 names exactly one migration

PASSED -- every migration file has exactly one ledger row with the same
number and checksum, and every ledger row has exactly one migration file.
```

---

## What this migration is, and what it is not

`public.gus_bundles_applied` is the ledger of the **bundle** chain, and it is
deliberately **not** a row in `public.gus_migrations_applied`:

- `gus_migrations_applied` is the index of the **MIGRATION** chain — one row
  per SQL file.
- `gus_bundles_applied` records the **DISH DEPTH BUNDLES** applied to this
  database by `scripts/gustale-import`. A bundle is a declarative YAML file
  carrying one dish's depth record; it is applied as **one transaction**.

They are separate mechanisms and they do not satisfy each other. The bundle
chain's binding lives in `scripts/live-declared-changes.txt` as
`bundle:<sha256> <table> <delta>` — a **different shape** from the SQL
migration's `<sha256> <table> <delta>`, so a bundle's digest can never
authorize a migration and a migration's digest can never authorize a bundle.
`scripts/lib/live_declared_changes.py` enforces that with two distinct
types, and the SQL gate refuses a bundle line outright.

---

## The next step

0073 is the mechanism. The **first bundle** — the canonical Chongqing hot pot
bundle — is applied by `scripts/gustale-import`, not by this migration, and
it writes the **first** row of `gus_bundles_applied` when it is applied to
live. That apply is a separate authorisation and a separate receipt.
