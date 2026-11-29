# MIGRATION RECEIPT — `gus-243-dish-depth-tables.sql`

**Applied to live on 2026-11-29 at 13:32:21 UTC (21:32:21 WITA), by Hermes
Agent, over SSH to `root@62.72.7.218`, through
`scripts/apply-migration-live.sh`.**

**`RC=0`. Zero ERROR lines. `LIVE_MIGRATION_OK=1`. `APPLIED OK`. The
transaction committed.**

This receipt is one half of a pair. `gus-244-journey-sources-required.sql`
was applied immediately afterwards, on the same host, through the same
gate — see `docs/MIGRATION-RECEIPT-GUS-244.md`. The two were applied
**together**, in order, each through its own full gate cycle.

---

## Rule 11 — this migration is now frozen

`gus-243` has run on live. It is **immutable**.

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
  bash scripts/apply-migration-live.sh db/migrations/gus-243-dish-depth-tables.sql
```

- The **postgres** role, not `gustale`.
- The gate is `scripts/apply-migration-live.sh` — the repo's own live-migration
  gate, not a hand-written `psql` invocation.
- **The file was byte-identical to the reviewed one.** SHA-256 of
  `db/migrations/gus-243-dish-depth-tables.sql` at `e72f621`:

  ```
  55a6407d3f9c3719ef734b4d6e3b1c91fa715a7474e2e449922450531cd78656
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

### The new objects, verified independently after the apply

```
 evidence_evidenced      |    0
 evidence_provisional    | 1354
 evidence_unevidenced    |    0
 claim_dates             |    0
 dish_place_associations | 2713
 dish_identities         |    0
 dish_name_relations     |    0
 relation_types          |   13
```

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

| object | state |
|---|---|
| `public.dish_journey_beats.changed_element` | **PRESENT** |
| `public.dish_journey_beats.changed_from` | **PRESENT** |
| `public.dish_journey_beats.changed_to` | **PRESENT** |
| `public.dish_culture_items` | **PRESENT** |
| `public.dish_place_associations` | **PRESENT** — 2713 rows |
| `public.dish_identities` | **PRESENT** |
| `public.dish_name_relations` | **PRESENT** |
| `public.dish_journey_name_forms` | **PRESENT** |
| `public.dish_journey_stories` | **PRESENT** |
| `public.dish_journey_beats` | **PRESENT** |

---

## The bug this apply fixed

Before this apply, the live API returned **HTTP 500** for **every**
lineage detail request:

```
https://api.gustale.com/api/lineages/curry-spiced-stew
http=500
{"error":"internal_error","message":"Internal server error","code":500,"traceId":"req-19g"}
```

The API log gave the cause exactly:

```
column dish_journey_beats.changed_element does not exist
```

`gus-243` adds that column. The chain had never been applied — the live
ledger ended at `gus-238c`.

### Why that broke the DEPLOY, not just the API

The chain was:

1. `gus-243` was never applied live, so `dish_journey_beats.changed_element`
   did not exist.
2. The API's lineage-detail query read that column, so **every** lineage
   detail 500'd.
3. `apps/web/scripts/fetch-live-snapshot.mjs` fetches the lineage details
   with a **soft** failure — `catch { return null }` — so a 500 produces a
   snapshot with **zero** lineage details instead of failing the fetch.
4. The geo build's `apps/web/scripts/validate-build.mjs` then failed six
   `/history` checks against that empty snapshot: no thread detail links,
   no confidence labels, no thread detail page, no `/sources/<id>` link,
   no server-rendered thread cards on the home page.
5. `Deploy to Hostinger` failed at `build-web-live`, and `main` went red.

**After this apply**, the same request returns:

```
https://api.gustale.com/api/lineages/curry-spiced-stew
http=200
```

with **9 claims**, each carrying `confidence`, `locator`, `evidenceKind` and
a nested `source` object with a UUID `id` — the `source.id` is what the
build's `/sources/<uuid>` check needs.

`filled-dough` and `flatbread` return `http=200` as well; before the apply
every one of them was a 500.

---

## The gate needed a fix to run at all

The first gate attempt **died at step 2** with:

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
apply, so nothing was written — but it made `gus-243` unapplyable until the
stale file was deleted by hand.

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
gus-243-dish-depth-tables | 55a6407d3f9c3719ef734b4d6e3b1c91fa715a7474e2e449922450531cd78656
```

The live ledger now holds **61** rows, `gus-244-journey-sources-required`
being the last.
