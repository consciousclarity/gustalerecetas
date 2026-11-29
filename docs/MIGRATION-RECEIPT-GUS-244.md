# MIGRATION RECEIPT — `gus-244-journey-sources-required.sql`

**Applied to live on 2026-11-29 at 13:35:43 UTC (21:35:43 WITA), by Hermes
Agent, over SSH to `root@62.72.7.218`, through
`scripts/apply-migration-live.sh`.**

**`RC=0`. Zero ERROR lines. `LIVE_MIGRATION_OK=1`. `APPLIED OK`. The
transaction committed.**

This receipt is one half of a pair. `gus-243-dish-depth-tables.sql` was
applied immediately before it, on the same host, through the same gate — see
`docs/MIGRATION-RECEIPT-GUS-243.md`. The two were applied **together**, in
order, each through its own full gate cycle.

---

## Rule 11 — this migration is now frozen

`gus-244` has run on live. It is **immutable**.

- A correction to it requires a **new** migration number.
- The **apply line** is authoritative, not the commit.
- **`public.gus_migrations_applied` is the GUS chain's own ledger.** It is a
  **record, not a mechanism**: nothing reads it to decide whether to run a
  migration. The authoritative record of each apply is the receipt in
  `docs/MIGRATION-RECEIPT-*.md`.

---

## The apply

```bash
# on the VPS, from /home/deploy/gustale-build at e72f621
GUSTALE_LIVE_EXPECTED_COUNTS=/tmp/live-expected-counts-2026-11-29.txt \
  bash scripts/apply-migration-live.sh db/migrations/gus-244-journey-sources-required.sql
```

- The **postgres** role, not `gustale`.
- The gate is `scripts/apply-migration-live.sh` — the repo's own live-migration
  gate, not a hand-written `psql` invocation.
- **The file was byte-identical to the reviewed one.** SHA-256 of
  `db/migrations/gus-244-journey-sources-required.sql` at `e72f621`:

  ```
  1c0ab51e43ebf01ed2a133d94d807828d813037f2afa2e29066ff4611cc00718
  ```

  The same digest was computed on the **reviewing host**, on the **VPS
  checkout**, and inside the **gate itself**, immediately before the write.
  All three agree.

---

## The gate's own steps, in order

| step | what it proved |
|---|---|
| 1. THE SNAPSHOT | 12 legacy counts read from live, **before** the write |
| 1b. THE FIXTURE CHECK | the live database carries **no fixture row** |
| 2. THE ASSERTIONS | all 12 legacy counts still unchanged; `dish_place_associations: 2713 rows`; `editorial_review_queue: 291 rows` |
| 3. APPLY | `APPLIED OK` |
| 4. INDEPENDENT VERIFICATION | 12 counts read back; **IDENTICAL** to the snapshot; the new objects present; the constraint tests run **on the copy, not on live** |

### The counts, before and after

| table | before | after |
|---|---|---|
| statements | 1354 | 1354 |
| claim_citations | 1354 | 1354 |
| dish_relations | 86 | 86 |
| dish_families | 306 | 306 |
| dishes | 1475 | 1475 |
| sources | 1493 | 1493 |
| geo_entities | 3892 | 3892 |
| dish_traditions | 433 | 433 |
| users | 1 | 1 |
| media | 1339 | 1339 |
| dish_names | 2848 | 2848 |
| vocabulary_labels | 35871 | 35871 |

The gate's own line: `IDENTICAL: every legacy count except the documented
one is unchanged`.

### The constraint tests

Run on the **dry-run copy** on `gustale-test-postgres` (127.0.0.1:5434),
never on live:

```
NOTICE:  ATLAS_SCHEMA_TESTS: 47 passed, 0 failed
LIVE_MIGRATION_OK=1
```

The copy was marked disposable and dropped. The live database was **never**
marked disposable — the gate says so explicitly: `the live database
'gustale' is NOT marked disposable — correct`.

---

## What is now on live, verified by querying it directly

This migration's whole point is that a name form and a story must **cite
their own record**. The constraints are live and they **restrict**:

```
dish_journey_name_forms_source_id_fkey | FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE RESTRICT
dish_journey_stories_source_id_fkey     | FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE RESTRICT
dish_journey_name_forms_dish_id_fkey    | FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE
dish_journey_name_forms_beat_id_fkey    | FOREIGN KEY (beat_id) REFERENCES dish_journey_beats(id) ON DELETE SET NULL
dish_journey_stories_dish_id_fkey       | FOREIGN KEY (dish_id) REFERENCES dishes(id) ON DELETE CASCADE
dish_journey_stories_beat_id_fkey       | FOREIGN KEY (beat_id) REFERENCES dish_journey_beats(id) ON DELETE SET NULL
```

**`ON DELETE RESTRICT` on both `source_id` foreign keys** — so a source
cited by a name form or by a story **cannot be deleted**. That is the
behaviour PR #361's proof asserts, and it now holds on live.

### What the proof proves, and how

PR #361 added a dedicated source for each of the two tables and asserted
that deleting each one is refused:

| source | cited by | refusal constraint |
|---|---|---|
| `31313131-3131-3131-3131-313131313131` (`ZZ Name Form Source`) | **only** a `dish_journey_name_forms` row | `dish_journey_name_forms_source_id_fkey` |
| `32323232-3232-3232-3232-323232323232` (`ZZ Story Source`) | **only** a `dish_journey_stories` row | `dish_journey_stories_source_id_fkey` |

Because each source is cited by exactly one row in exactly one table, each
refusal is attributable to the intended constraint and nothing else.

The local proof on the merged branch produced **exactly 20 refusals** on
stderr, including both constraint names above, and the CI gate passed on
that branch before it was merged.

The live apply itself ran the gate's constraint tests on the copy:
`ATLAS_SCHEMA_TESTS: 47 passed, 0 failed`.

---

## The gate needed a fix to run at all

The first gate attempt for this migration family **died at step 2** with:

```
scripts/apply-migration-live.sh: line 148: /tmp/atlas_live_assertions.sql: Permission denied
```

**Root cause.** The gate wrote its scratch files to fixed names in `/tmp`.
The live VPS runs `fs.protected_regular = 2` — the Ubuntu default — and that
sysctl refuses to open for write a file that sits in a world-writable
sticky directory and is owned by somebody else. The kernel protection is
**not** a DAC check, so **root is subject to it too**. A
`/tmp/atlas_live_assertions.sql` left behind by an earlier run under the
`gustale` account (2026-11-06) was therefore unopenable.

The failure was **safe** — it happened *after* the snapshot and *before* the
apply, so nothing was written — but it made the migration unapplyable until
the stale file was deleted by hand.

**The fix** is `fix/live-gate-private-tmp`: the gate now takes a per-run
private directory from `mktemp -d` (the convention the rest of `scripts/`
already uses) and keeps every scratch file inside it. The container-side
`pg_dump` name is per-run for the same reason. The gate's cleanup is now
the **only** `EXIT` trap — the old second `trap ... EXIT` would have
silently replaced it and left the gate's directory behind.

Nothing about the apply itself changed: same steps, same order, same
assertions. Only the scratch paths moved.

---

## The expected-counts file was overridden, and why

The gate was run with an explicit counts file:

```bash
GUSTALE_LIVE_EXPECTED_COUNTS=/tmp/live-expected-counts-2026-11-29.txt
```

`scripts/live-expected-counts.txt` in the repo was **recorded on
2026-11-09 and never refreshed**. Since then the live `sources` table grew
from **1486** to **1493** through ordinary content work, so the repo's file
no longer described live, and the gate's unchanged-count assertion would
have aborted the apply on a table **neither migration touches**.

The override is the gate's own documented mechanism. It does **not** weaken
the gate:

- The **before/after protection is the gate's own step-1 snapshot** compared
  against its step-4 independent read. That comparison is what proves the
  apply changed nothing it should not have, and it ran and passed.
- The counts file is only the **pre-condition**: "live looks like this
  before we start."

The file's counts were read from live on 2026-11-29, in the same query the
gate's snapshot uses.

---

## The ledger row

The migration file never writes `public.gus_migrations_applied` — that is
the rule, so the row is written by the apply procedure, with the file's
own sha256:

```
gus-244-journey-sources-required | 1c0ab51e43ebf01ed2a133d94d807828d813037f2afa2e29066ff4611cc00718
```

The live ledger now holds **61** rows, `gus-244-journey-sources-required`
being the last.
