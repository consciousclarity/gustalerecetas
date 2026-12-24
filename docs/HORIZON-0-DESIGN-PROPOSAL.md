# HORIZON 0 — DESIGN PROPOSAL

**Status:** the four items are **approved**. The owner approved the CI
cuts `D + A + B + E` (56.7% savings) and **rejected F and G**, closed the
self-hosted-runner option, and parked `gus-245`. Delivery is in three
separate pull requests, in order: **PR 1** (the CI cuts), **PR 2** (the
single migration manifest), **PR 3** (the bundle + `gustale-import`).
**See "APPROVED SCOPE — 2026-12-01" at the end of this document: where
it disagrees with the body below, it wins.**
**Date:** 2026-12-01
**Scope:** the four items below: (a) the Dish Depth Bundle + `gustale-import`,
(b) the single migration manifest, (c) the CI-minute cuts and the
self-hosted-runner question, (d) repo and state hygiene.

Every number below was **measured**, not estimated. The measurement command
and the raw output are named next to each figure.

---

## 0. Why Horizon 0 exists

The Chongqing hot-pot pilot landed four migrations to live (`gus-246` …
`gus-249`) and cost **10 merged pull requests** to do it, plus one that
was closed:

| # | What it carried |
|---|---|
| #366 | the `chongqing-hot-pot` record + its stage-3 verification |
| #367 | the pilot report with the live-state proof |
| #368 | the record's scope note (main's checker caught a gap) |
| #369 | the citations, corrected against the captures |
| #370 | the last contradictory gap, closed |
| #371 | the pilot content itself — culture, venues, anatomy, name trail, stories |
| #373 | `gus-246` … `gus-249` — the four SQL migrations + 21 sources |
| #377 | the declaration gate — `scripts/lib/live_declared_changes.py`, the rule module, the tests |
| #378 | the 16 declaration lines + the four migration receipts |
| #379 | the web build fix (depth capture + the thread-page check) |
| #376 | **closed** — its unique diff deleted CI chain coverage |

The two costs of that shape:

1. **Every dish is a schema-shaped problem.** A new dish needs new SQL,
   new declarations, new receipts, and a fresh PR parade — even when the
   new dish's depth fits the tables that already exist.
2. **The safety work is the expensive part, and it is paid per dish.** The
   declaration gate, the test-Postgres rehearsal, the transaction
   ownership rule, the audit row — none of that is dish-specific, yet all
   of it is re-litigated per dish.

Horizon 0 separates the two. **The schema stays fixed; the data becomes
declarative.** A Dish Depth Bundle carries the content; one importer
applies it under the safety rules that are already proven. After
Horizon 0, Dish #2 needs **one PR** (the bundle) and **one apply**
(the importer), not four migrations and ten PRs.

**Horizon 0 does not weaken any safety invariant.** It *moves* them from
per-migration SQL into a per-bundle importer, and it keeps the gate's
narrowing-only semantics exactly as they are.

---

## (a) Declarative Dish Depth Bundle + `gustale-import`

### A.1 What already exists (this is not a greenfield design)

The pilot did not invent a data format — it used one. The research package
already ships a declarative record with a version, sources, claims,
citations and a `source_ids` map:

```
docs/research-pilot-phase5/chongqing-hot-pot-record.json
  schema_version: "atlas-1.0"
  sources[] / claims[] / citations[] / source_ids{}
```

And the depth content already ships as JSON next to it:

```
docs/research-pilot-phase5/chongqing-hot-pot-depth/
  depth-anatomy-parts.json      depth-culture-rows.json
  depth-name-forms.json         depth-stories.json
  depth-venues.json             depth-rows.json
  media/chongqing-hot-pot-anatomy.svg
```

`gus-246` … `gus-249` are **transcriptions** of those JSON files into
SQL `INSERT`s. Horizon 0 removes the transcription step: the JSON *is*
the input.

Zod 4 is already a dependency of both `packages/db` and `apps/api`
(`packages/db/package.json:28`, `apps/api/package.json:30`), so the
validator needs no new dependency.

### A.2 The bundle format

One file per dish. JSON or YAML (YAML is parsed into the same Zod schema,
so there is one validator, not two).

```yaml
# docs/research-pilot-phase5/<dish>-bundle.yaml
schema_version: depth-1.0
dish: chongqing-hot-pot          # must exist on live, or the bundle creates nothing

anatomy:
  drawing:
    path: media/chongqing-hot-pot-anatomy.svg
    alt: "Nine-cell Chongqing hot pot, seen from above"
    credit: "CC BY-SA 4.0"
    width: 1600
    height: 1000
  parts:
    - n: 1
      name_zh: 铁盆 / 赤铜小锅
      name_en: The pot
      text: "A red-copper pot..."
      source: { id: "cq-gov-01", locator: "§3" }
      media: null

culture:
  - text: "..."
    source: { id: "cq-gov-01", locator: "§4" }

venues:
  today:
    - name: "..."
      place: { name: "重庆江北", lat: 29.58, lon: 106.61 }
      text: "..."
      source: { id: "cq-gov-01", locator: "§5" }
  history:
    - name: "..."
      year: 1926
      text: "..."
      source: { id: "cq-gov-01", locator: "§6" }

nameTrail:
  - name: 毛肚火锅
    period: "1920s–1930s"
    text: "..."
    source: { id: "cq-gov-01", locator: "§7" }

stories:
  - claim: "The dish's true home is 重庆江北..."
    status: documented           # documented | disputed | traditional
    source: { id: "cq-gov-01", locator: "§8" }
```

**The Zod schema is the contract.** It is strict: unknown keys rejected
(`.strict()`), every `source.id` must resolve to a source the bundle
declares or that already exists on live, every `locator` required
(non-empty string), every `n` unique and contiguous from 1.

**The schema lives in one place** — `packages/db/src/schemas/depth-bundle.ts`
— so the importer, the CI validator and the research writer all read the
same definition. There is no second copy to drift.

### A.3 The importer: `scripts/gustale-import`

One command, one transaction, idempotent.

```
scripts/gustale-import <bundle.yaml> [--apply]
```

`--apply` is optional. **Without it the importer validates and reports
and writes nothing.** That is the default, and the live run requires it
explicitly.

### A.4 The safety invariants — how each one is preserved

This is the part that matters. Each invariant below is **already proven**
in the pilot; the proposal says exactly where it moves to.

| Invariant | Today (per SQL migration) | In `gustale-import` |
|---|---|---|
| **Same-tenant / same-DB check** | the apply script copies live into `gustale-test-postgres` and compares a fingerprint | unchanged: the importer dry-runs against a fresh copy of live in the test container and compares the fingerprint before writing |
| **Source-tier / capture check** | asserted inside the SQL, e.g. `GUS247_ANATOMY_PROOFS`, and by the atlas-writer skill's G3/G4 rules | the importer runs the **same** tier rules (`SOURCE-TIER-LIST.md`, S1–S5 usable, S6 corroboration-only) as a Zod refinement + a DB check; a claim with no S1–S5 source is refused |
| **Test-Postgres dry run** | `scripts/apply-migration-live.sh` copies live → test, applies there, compares | the importer's own dry run, on the same copy, through the same copy-and-fingerprint path |
| **Declared deltas** | `scripts/live-declared-changes.txt` — one `<sha256> <table> <delta>` per table, computed before the write and asserted after | **the same mechanism, reused verbatim.** The bundle's canonical sha256 replaces the migration file's sha256 as the binding key. The deltas are *computed from the bundle* (row counts per table) instead of hand-written in the declaration file |
| **Audit row in `edit_history`** | per-migration, hand-written | the importer writes **one `edit_history` row per bundle apply**, recording: bundle path, bundle sha256, importer version, per-table row deltas, and the approving PR |
| **Transaction ownership** | the migration file owns its transaction; the gate splices out top-level `BEGIN;`/`COMMIT;` and asserts no commit before the checks | the importer owns the transaction. It is **one** transaction: the Zod parse, the source checks, the deltas and the writes are all inside it, or none of them are. A pre-check commit is structurally impossible — there is no per-statement commit |
| **Narrowing-only guard variables** | every guard may only narrow | unchanged: the importer takes no guard variable at all. It has no flag that widens what is permitted |
| **Idempotence** | proven by applying four times and comparing a fingerprint | the importer keys every write on a natural key (`dish_id` + `section` + `n` + `source.id`), so a second apply updates the same rows. The fingerprint after apply #2 must equal the fingerprint after apply #1 — asserted, not assumed |
| **Sameness check** | the bundle must describe *exactly* the state it claims to describe | before any write, the importer computes a **fingerprint of the bundle** (canonical serialisation + sha256) and compares it against the fingerprint recorded in `gus_bundles_applied`. If the bundle is byte-identical to one already applied, the importer is a **no-op** and exits 0. If it differs, it must be declared as an update. Separately, a **row-level sameness check** compares the bundle's intended end-state against the live rows it is about to touch: any row the bundle does not mention is left alone, and any row it mentions that already matches the target value is not rewritten. A bundle may therefore never silently "fix" a row it did not describe. |
| **Bundle vs. migration separation** | content is not schema | bundles are recorded in `gus_bundles_applied` (fingerprint + applied_at + actor), **not** in `gus_migrations_applied`. Only a bundle that changes schema needs a `gus-2xx` migration and a declaration. |
| **Migration ledger** | the apply procedure writes `public.gus_migrations_applied` | the importer writes a **bundle ledger**: `public.gus_bundles_applied`. A bundle is content, not schema — it does not belong in the migration ledger, and putting it there would make `check-live-ledger.py` (a schema-ledger tool) the wrong owner. **The shape changed from the sketch below — see A.8.9** |

**One important consequence.** The declaration file stays the gate's
input, but the *bundle's* sha256 is bound in it:

```
<sha256>  <table>  <delta>
```

becomes

```
bundle:<sha256>  <table>  <delta>
```

`scripts/lib/live_declared_changes.py` gains one binding kind. The
existing "a migration with no declarations may change NOTHING" rule is
unchanged and still applies to SQL migrations.

### A.5 What Horizon 0 does NOT change

- **The schema.** No `gus-250+` migration is proposed. The tables
  `gus-243` created are the tables the bundles write into.
- **The gate.** `scripts/apply-migration-live.sh` stays, for SQL
  migrations. The importer is a *sibling* of it, not a replacement.
- **The live-approval gate.** `approved-live` is still required, and it
  is still an owner label the agent cannot set.
- **The source-tier rules.** S1–S5 usable, S6 corroboration-only,
  G3/G4 unchanged.

### A.6 The recipe for Dish #2 after Horizon 0

| | Today | After Horizon 0 |
|---|---|---|
| Research package | 1 PR | 1 PR (the same) |
| SQL migrations | 4 files | 0 |
| Declaration lines | 16 hand-written | computed by the importer |
| Receipts | 4 files | 1 row in `edit_history` + the bundle ledger |
| CI list sync | 3 files edited by hand | 0 (the manifest is generated) |
| PRs | 10 | 1 (the bundle) + 1 (the importer, once) |
| Live apply | 4 separate applies | 1 apply |
| Safety checks | 4 × (rehearsal + deltas + audit) | 1 × (rehearsal + deltas + audit) |

### A.7 Build order

1. `packages/db/src/schemas/depth-bundle.ts` — the Zod schema + its tests.
2. `scripts/gustale-import` — validate-only mode first. It reads a
   bundle, validates it, resolves its sources against live **read-only**,
   and prints the per-table deltas it *would* cause. No writes.
3. The declaration-file binding for bundles (`bundle:<sha256>`), plus
   the `gus_bundles_applied` table.
4. The dry run: apply the bundle to a test-Postgres copy, assert the
   fingerprint and the deltas.
5. `--apply` against live, behind `approved-live`.
6. Re-express **Chongqing hot pot** as a bundle and prove the importer
   reproduces the live state exactly — the bundle is idempotent against
   a database that already has the data. That is the acceptance test:
   the importer must be able to *re-apply* the pilot's own content
   with zero delta.

### A.8 What the adversarial review changed (2026-12-02)

The importer design was put to Codex and to Claude. Codex was asked to be
adversarial — *where does this break?* — and its findings were each
reproduced locally before any of them was accepted. The full transcript is
in `docs/reviews/2026-12-02-bundle-importer-review-codex.md`.

Three findings **block `--apply`** as it was sketched. Each changes the
design, so each is recorded here with what was verified and how.

#### 1. The live gate cannot authorize a bundle today — VERIFIED

The proposal (A.4) said the declaration file gains one binding kind:

```
bundle:<sha256>  <table>  <delta>
```

That does not work yet, and the failure is worse than "not supported".
`parse_declarations` in `scripts/lib/live_declared_changes.py` requires
the sha field to match `^[0-9a-f]{64}$`. A `bundle:` line therefore does
not parse as "an unknown kind" — it **raises**, and because the parser
reads the *whole* file before selecting entries, one bundle line poisons
the SQL gate for every other migration.

Reproduced locally:

```
bundle:aaaa...  sources +1              -> DeclarationError: is not a sha256
<sha> sources +1  (alone)                -> accepted
<sha> sources +1  +  a bundle: line      -> DeclarationError on the bundle line
```

So the extension is not optional garnish on the importer; it is a change
to the gate, with its own tests, and it must land **before** the importer
can be trusted. The design keeps the binding **typed** — a SQL declaration
must not be able to authorize a bundle, and a bundle declaration must not
be able to authorize a SQL migration — because a single flat
`<sha> <table> <delta>` grammar cannot tell them apart.

#### 2. A net row count can hide a changed database — VERIFIED

The proposal's delta check is per-table row counts. That is not enough,
and the pilot itself proves why: `gus-248` updates the dish's own fields
and its names and replaces a family link, and `gus-249` updates the
geography rows and withdraws legacy associations. **None of those change
a row count.** A replay of the pilot's own SQL against a database that
already has the pilot's rows can therefore produce a zero net delta and a
*different* database.

`gus-249` is the sharper case: its place upsert bumps `updated_at` even
when every business field already matches, because its conflict target is
the id and the `WHERE` clause is true for the conflicting row.

So the importer's delta assertion becomes **keyed before/after**, not
counted: for every table the bundle declares, the importer computes the
set of keys it intends to insert, update and delete, with before and after
values, and compares the database's actual change against that set. A
count-only check is kept as a summary in `row_deltas`, never as the
assertion.

This also decides what `row_deltas` contains: separate insert, update and
delete counts, plus a versioned digest of the canonical keyed diff. The
counts are the summary a reviewer reads; the keyed diff is the evidence.

#### 3. The pilot's rows are keyed by natural keys, not by uuid — VERIFIED

This is the finding that decided the importer's shape.

The pilot's rows are not identified by their uuid. Their real
constraints are:

| table | the key that actually decides |
|---|---|
| culture / venue translations | `(culture_item_id, locale)`, `(venue_id, locale)` |
| anatomy parts | `(media_id, number)` |
| journey name forms | `(dish_id, name, date_label)` |
| journey beats | `(dish_id, sequence)` |
| dish names / families | `(dish_id, language, script, name)`, family `slug` |
| association evidence | `(association_id, source_id, locator)` + partial unique on `(association_id) WHERE is_primary` |

So an importer that derives a *different* uuid for a row the pilot
already has does not silently duplicate it — it **hits a secondary unique
constraint**. And `ON CONFLICT (id) DO NOTHING` would be the wrong
answer twice over: it conceals a row whose contents disagree, and an
untargeted `DO NOTHING` conceals the wrong collision.

The importer therefore resolves the **actual identity** of every row it
touches — a table-by-table identity map — and distinguishes three cases
that are otherwise all "the row already exists":

* the row is **equivalent** (same content) — leave it, do not rewrite;
* the row is an **approved change** — update it, and record the update;
* the row **conflicts** (same key, different content, not declared) —
  refuse, and roll back.

#### 4. The pilot's source ids ARE reproducible — VERIFIED BY COMPUTATION

This is the finding that makes the whole exercise possible, and it was
found by reverse-engineering rather than by reading.

The pilot's source uuids are:

```sql
uuid_generate_v5('6f2a1b9c-4d3e-5f60-8a71-b2c3d4e5f607'::uuid, <bare source key>)
```

The namespace is written in the migration's own **P10 proof**
(`db/migrations/gus-246-chongqing-hot-pot-depth.sql:580`), which asserts
that every source row carries the derived id. The name is the bare key —
`s01-difangzhi`, not `source:s01-difangzhi` and not the slug.

Independently recomputed for all 21 pilot sources: **21/21 match** the
literals in the migration. Codex had checked the same 21 by the same
route and reached the same formula; the common namespaces (DNS, NIL, URL,
OID) and eight alternative name forms were all tested and all failed.

This is what lets a bundle regenerate the pilot's **exact** ids instead of
creating a parallel set — and therefore what makes acceptance proof 2
("the same row counts as gus-246..249") a statement about *identity*, not
just about counts.

#### 5. The pilot writes no `edit_history` rows — VERIFIED

The proposal (A.4) says the importer writes one `edit_history` row per
bundle apply. That is a **new** behaviour: `edit_history` has **no
trigger**, and all four pilot migrations contain **zero** mentions of it.
The table is written explicitly, by hand, by the migrations that choose
to.

So the importer's audit row is not "what the pilot did" — it is a new
guarantee, and that is a good reason to be explicit about it. The row's
shape is fixed by the table: `id`, `user_id` (nullable), `target_type`
(not null), `target_id` (not null), `action` (not null), `diff` (jsonb,
nullable), `comment`, `created_at`. The `action` vocabulary is fixed and
small: `create`, `update`, `archive`, `restore`, `flag`, `review`.

A bundle apply is `create` or `update` against the dish; the bundle's
path, sha256, importer version, per-table deltas and approving PR belong
in `diff` and `comment`.

One caveat the pilot does not have to worry about: `edit_history.id` has
a `uuid_generate_v4()` default, and **sequences and uuid defaults do not
roll back cleanly** — a rolled-back import leaves a gap in the id space.
That is harmless for uuids (they are not sequential), and it is recorded
here so it is a decision rather than a surprise.

#### 6. One transaction — but only over PostgreSQL

The importer owns one transaction, and nothing inside it may commit early.
The pilot's four migrations each end with an explicit `COMMIT`, so
**the importer must not replay those files inside its own transaction**:
a top-level `COMMIT` inside the importer's transaction would end it
before the delta assertion ran. The bundle carries *data*; the schema
changes stay in the migration chain.

Checked and clean: no `CREATE INDEX CONCURRENTLY` (which cannot run inside
a transaction), no `ALTER TYPE ... ADD VALUE`, no advisory lock, no
`SET SESSION` in `gus-246`..`gus-249`. The importer will use
transaction-scoped locks (`pg_advisory_xact_lock`) and `SET LOCAL` where
it needs them, because **session**-scoped advisory locks survive a
rollback and **session** settings can persist on a pooled connection.

And the honest limit: the anatomy SVG is an object-store asset.
PostgreSQL rollback cannot undo an object-store write, so the importer
requires the asset to be **already present under an immutable key** and
verifies it, rather than uploading inside the transaction. The atomicity
claim is over the database.

#### 7. The ledger's key changed — `bundle_sha256` is NOT the primary key

The sketch above proposed `bundle_sha256` as the PK. That is wrong, and it
looks right, which is why it was worth changing.

With the hash as the key, "has this exact content ever been applied?" is
one lookup. But the importer needs a different question: **is the
database currently at this content?** Those are not the same question, and
the hash-keyed ledger answers the wrong one:

* **A → B → A.** Apply A, edit to B and apply, revert to A. A hash-keyed
  ledger says "already applied, no-op" while the database is at B — and
  the revert silently never happens. This is the case that matters most,
  because it is exactly what the acceptance proofs are about.
* **The same bytes, a different result.** After a fix to the importer, the
  same file should re-apply and produce *different* rows. A hash primary
  key refuses to record that second apply at all: the INSERT fails on the
  duplicate key.

So the shipped ledger has a **surrogate `id uuid` primary key** — one row
per APPLY — with `bundle_sha256` as an ordinary indexed column, plus:

* `bundle_key` — the bundle's identity **across edits**; it does not
  change when the content does. This is what "current state" is keyed on.
* `superseded_by` — links an older apply to its replacement, without
  deleting anything and without a cascade.
* a partial index on `bundle_key WHERE superseded_by IS NULL` — the
  current apply for a bundle key.
* `dish_id` — nullable, and deliberately **not** a foreign key.
  `dishes.slug` is mutable and a renamed or merged dish must not stop the
  audit trail from recording history.

The importer's own decision procedure follows from this: "is this a
no-op?" is decided by computing the **dry-run delta against the current
state** and checking that every count is zero — not by looking up the
hash. `row_deltas` records what an apply *did*; it is not that test.

This is shipped in PR #384 (`db/migrations/0073_bundles_applied_ledger.sql`).

#### 8. What is still open

* **The Chongqing fixture is not yet a bundle.** The pilot directory holds
  174 files in several shapes, and they disagree with each other: the
  builder output has 20 sources and 5 chapters, the verified record has
  19 sources and 9 chapters, the review assembly has 28 culture items,
  and the *curated* rows hold 8 culture rows and 5 venues where the
  applied pilot has **7** and **4**. Taking the curated rows at face value
  already breaks parity. A **conversion** step is needed, and it must be
  deterministic: run twice from the same inputs, byte-identical, same
  sha256.
* **The `edit_history` actor.** `user_id` is nullable and the current
  Drizzle model carries no foreign key, but the historical baseline
  added one. A synthetic actor must not violate whatever the live catalog
  actually enforces. This is a catalog check, not a guess.
* **Bundle identity through a slug rename.** `bundle_key` is stable across
  edits; `dish_slug` is not. A renamed dish must not orphan its history.
* **Omission semantics.** "The bundle describes the whole depth record"
  and "a row the bundle does not mention is left alone" are in tension:
  if omissions leave rows untouched, replaying A cannot undo rows
  introduced by B. Ownership and retirement must be defined before the
  importer can claim to be idempotent in the A → B → A case.

---

## (b) Single migration manifest

### B.1 The problem, measured

The migration list exists in **three** places, as three literal blocks of
the same 78 file paths:

| File | The list |
|---|---|
| `.github/workflows/ci.yml` | line ~1023, inside the CI database setup step |
| `scripts/ci-migration-chain.sh` | line ~69, the chain array |
| `scripts/repro-ci-db.sh` | line ~127, the repro array |

Measured, not assumed:

```
=== the three lists ===
ci.yml   total: 78   chain-only: 0   ci-only: 0
chain    total: 78
repro    total: 78
union: 78        ->  the three lists are IDENTICAL today
```

They are in sync **right now** — and that is exactly the problem. They
are in sync because a person edited all three in the same commit, every
time, and because `scripts/validate-ci-migration-chain.py` fails CI when
they drift. The cost is not the drift; it is the **three-way edit** and
the **validator that exists only to catch the mistake**.

`scripts/validate-ci-migration-chain.py` says so in its own header: the
lists *had* drifted, and the check was added to close that half of the
problem. This proposal closes it properly.

### B.2 The manifest

One file, `db/migrations/MANIFEST.toml` (or `.json` — TOML reads better
for an ordered list with comments):

```toml
# db/migrations/MANIFEST.toml
# The canonical order in which migrations are applied.
# ONE list. ci.yml, ci-migration-chain.sh and repro-ci-db.sh all read it.

[[migration]]
file = "db/migrations/gus-242-schema-prep.sql"
role = "schema"

[[migration]]
file = "db/migrations/gus-243-dish-depth-tables.sql"
role = "schema"

[[migration]]
file = "db/migrations/gus-246-chongqing-hot-pot-depth.sql"
role = "content"
```

**How the three consumers read it.**

1. **`scripts/ci-migration-chain.sh`** — the array becomes
   `mapfile -t MIGRATIONS < <(python3 scripts/read-migration-manifest.py)`.
   The list is gone from the script.
2. **`scripts/repro-ci-db.sh`** — same one-line read.
3. **`.github/workflows/ci.yml`** — the inline list becomes
   ```yaml
   run: |
     mapfile -t MIGRATIONS < <(python3 scripts/read-migration-manifest.py)
     for m in "${MIGRATIONS[@]}"; do
       psql -v ON_ERROR_STOP=1 -f "$m"
     done
   ```
   The 78-line literal block becomes 4 lines.

**The manifest is the only place a migration is added.** `validate-ci-migration-chain.py` becomes a **manifest checker**, not a three-way comparator: it asserts that every `db/migrations/*.sql` file is in the manifest exactly once, that the manifest order matches the numeric prefix, and that no file is missing. It can no longer detect drift between three lists, because there is only one list.

**The generated-file escape hatch.** `ci.yml` is a YAML file with a
`run:` block; the list is inside it as shell. If the manifest read needs
to be a literal (for example, for a `needs:`-style matrix), a generator
writes `db/migrations/.chain.generated.txt` and CI asserts it matches the
manifest. The assertion is one `diff` — and the *generator* is the only
writer.

**A migration's own file must not write the ledger.** That rule
(`docs/RULES.md` Rule 1a) is unchanged and is checked by
`scripts/check-migrations-do-not-write-the-ledger.py`.

### B.3 The blast radius

| File | Change |
|---|---|
| `db/migrations/MANIFEST.toml` | **new** — 78 entries |
| `scripts/read-migration-manifest.py` | **new** — emits the ordered paths |
| `scripts/ci-migration-chain.sh` | 78-line array → 1-line read |
| `scripts/repro-ci-db.sh` | 78-line array → 1-line read |
| `.github/workflows/ci.yml` | 78-line array → 4-line loop |
| `scripts/validate-ci-migration-chain.py` | three-way comparator → manifest checker |

**Net: 234 hand-maintained list entries become 78, and the drift check
becomes impossible to violate** because there is nothing to drift.

### B.4 One manifest, two kinds of entry

The manifest also carries the **bundle** entries from (a), so the whole
content pipeline is one file:

```toml
[[bundle]]
file = "docs/research-pilot-phase5/chongqing-hot-pot-bundle.yaml"
role = "depth"
```

The CI chain then knows whether a given dish's depth arrives by SQL
migration or by bundle, and the two cannot be confused.

---

## (c) CI minutes and workflow simplification

### C.1 The baseline

`docs/ACTIONS-MINUTES-2026-11-28.md` records the 2026-11-21 →
2026-11-28 window:

```
total_minutes: 1764.8     runs: 299
CI:            1697.0 min  (153 runs)
Live approval:   27.1 min  (135 runs)
Nightly:         33.7 min  (  7 runs)
```

Re-running the repo's own tool over the same window reproduces it
exactly (`python3 scripts/measure-actions-minutes.py --days 7 --end
2026-11-28T00:00:00Z` → 1764.78 min, 299 runs). The tool and the
document agree, so the baseline is trustworthy.

**But that window is already out of date, and the direction is bad.**
The same tool over the *current* week (2026-11-24 → 2026-12-01):

```
total_minutes: 2241.9     runs: 365     (+27.0% week over week)
CI:            2160.3 min  (178 runs)
```

| Job | 11-21 → 11-28 | 11-24 → 12-01 | Δ |
|---|---|---|---|
| Docker build (gustale-web-geo) | 368.2 (106 runs) | 491.6 (121 runs) | **+34%** |
| Lint + typecheck | 190.4 (153) | 301.7 (178) | **+58%** |
| Docker build (gustale-api) | 269.0 (153) | 340.8 (178) | +27% |
| Accessibility gate (axe) | 344.4 (153) | 406.8 (178) | +18% |
| Tests (vitest + postgis) | 214.2 (153) | 273.8 (178) | +28% |
| Deploy to Hostinger | 310.7 (153) | 311.1 (178) | +0% |
| Live approval gate | 27.1 (134) | 32.5 (167) | +20% |
| CI gate | — | 20.4 (80) | new |
| Detect changed paths | — | 14.1 (78) | new |

**CI runs grew 16.3% but minutes grew 27.0%** — the average CI run went
from 11.09 to 12.14 minutes (**+9.4%**). The cost per run is rising, not
just the run count. The web-geo image build is the biggest absolute
mover: **+123.4 minutes**, and its per-run cost rose from 3.5 to 4.1
minutes.

**This is the argument for Horizon 0 in one number.** The pilot's PR
parade is exactly what drives the run count. If Dish #2+ each cost ten
PRs, the minute curve keeps climbing at this rate — the cuts below have
to be made *now*, not after the next pilot.

### C.1.1 Where the minutes actually go

**The dominant fact: most CI runs are thrown away.** Measured over the
full current window:

```
CI runs in window: 178 (134 pull_request + 42 push)
branches: 57
PR branches: 56, with more than one PR run: 23 of 56
runs per PR branch (average):          2.39
superseded PR runs:                    78 of 134   (58.2%)
superseded runs (all events):         121 of 178   (68.0%)
of those, already COMPLETED when superseded:  75   <- pure waste
```

Of those superseded runs, the ones that had already *finished* when
their successor arrived are **pure waste** — they billed full price and
their result was thrown away. `cancel-in-progress: true` cannot help
there: it only cancels a run that is *still running* when the next push
lands.

**A direct job-record measurement over the whole window** (raw
`started_at`→`completed_at` per job from the GitHub API, 178 runs) gives
the per-job cost:

```
BASELINE: 2149.1 min over 178 runs  =  12.07 min/run

  Docker build (gustale-web-geo)   491.6 min  22.9%   n=121  avg 4.1 min
  Accessibility gate (axe)         406.3 min  18.9%   n=178  avg 2.3 min
  Docker build (gustale-api)       340.4 min  15.8%   n=178  avg 1.9 min
  Deploy to Hostinger              310.1 min  14.4%   n=178  avg 1.7 min
  Lint + typecheck                 301.6 min  14.0%   n=178  avg 1.7 min
  Tests (vitest + postgis)         273.6 min  12.7%   n=178  avg 1.5 min
  Detect changed paths              14.1 min   0.7%   n=78
  CI gate                           11.9 min   0.6%   n=78
```

The PR cost is the lever, and it is the larger half:

```
pull_request runs:  1409.1 min  (65.6% of CI minutes)  134 runs
push (main) runs:    715.4 min  (33.3% of CI minutes)   42 runs
```

**Almost two thirds of the CI bill is spent on pull requests, and 78 of
the 134 PR runs are superseded** — i.e. re-running a pipeline whose
result was replaced by a newer push. That is the waste.

### C.2 What the waste actually is, structurally

Before quantifying, name the shape of it. In this repository, one
dish's depth became **10 merged PRs** (plus one closed as a regression)
spread across the depth programme — the depth tables (#355), the
citation and identity fixes (#361, #364, #366–#371), the record and
the report — and each of them carried its own CI run, its own Docker
builds, its own a11y gate and its own deploy attempt. That is the
mechanism, and it is not specific to that one dish: it is what happens
to any PR that gets pushed more than twice.

So there are two independent multipliers:

1. **Runs per PR.** A branch with *n* pushes produces *n* CI runs, of
   which *n-1* are superseded. The average PR branch in this window ran
   **2.39 times**.
2. **Jobs per run.** Each run carries 8-9 jobs, of which the four
   expensive ones (web-geo image, a11y gate, API image, tests) do not
   depend on the diff at all for most PRs.

Multiply those and the waste is structural, not accidental. Cut D
attacks the first multiplier; cuts A, B, E, F, G attack the second.

**The measurement.** Every CI job record in the true 7-day window
(2026-11-24 → 2026-12-01), fetched run by run from the GitHub Actions
API and summed as `completed_at - started_at` per job:

```
CI runs in window:      178
CI job wall-clock:    2149.1 min
  pull_request:       1409.1 min  (134 runs, 57 branches, 78 superseded)
  push (main):         715.4 min  (42 runs)
  workflow_dispatch:    24.6 min  (2 runs)
```

A further 5 runs in the window have **no job records at all** — the
invalid-workflow failures listed by `measure-actions-minutes.py`. They
consume a run slot and **0.0 minutes**, and are excluded from every
figure above.

This reconciles with the repo's own `scripts/measure-actions-minutes.py`
(**2160.3 CI minutes** for the same window) to within 0.5%, so the
baseline is trustworthy.

Each cut below is computed over **disjoint run sets**, so no minute is
counted twice:

| # | Cut | Saves | % of 2149.1 min |
|---|---|---|---|
| **D** | **Stop re-running a superseded PR pipeline.** Cancel the old run *and* skip the re-run when the new push is docs-only or touches nothing buildable. | **760.5 min** | **35.4%** |
| **A** | **Move the axe a11y gate off pull requests.** Run it on `main` (and on the merge queue), not on every PR push. It is a *release* gate, not a *draft* gate. | **149.8 min** | **7.0%** |
| **B** | **Build the web-geo image once, on main.** The PR only needs the API image to prove it compiles; the web image is a 3–5-minute-per-run artefact of a 16,000-page Astro build that is redone for every push. | **182.0 min** | **8.5%** |
| | **A + B + D** | **1092.2 min** | **50.8%** |
| **E** | Skip the API Docker build on PRs that touch no `apps/` or `packages/` path. | 125.9 min | 5.9% |
| **F** | Run `lint + typecheck` on `main` only; the PR gate runs a fast type-check instead. | 97.0 min | 4.5% |
| **G** | Run the full `vitest + postgis` suite on `main` only; PRs run the fast subset. | 80.1 min | 3.7% |
| | **A + B + D + E** | **1218.2 min** | **56.7%** |
| | **A + B + D + E + F** | **1315.1 min** | **61.2%** ✅ |
| | **ALL (A…G)** | **1395.2 min** | **64.9%** |

```
REMAINING after A…G:  753.9 min = 35.1%
  of which Deploy to Hostinger: 310.1 min (14.4%) - irreducible, it IS the deploy
```

**What counts as waste, precisely.** A superseded run is waste only if it
had already *finished* — a run that was still in flight when its
successor arrived was **cancelled**, and a cancelled run bills only the
minutes it actually ran. So cut D counts the superseded PR runs whose
conclusion was `success` or `failure` (75 runs, 760.5 min) and excludes
the 3 `cancelled` ones (4.5 min, which was already saved by the
cancellation). Counting the cancelled runs as savings would claim minutes
that were never spent.

**How to reach the >60% target — and it needs five cuts, not two.**

| Cuts | Result | Risk |
|---|---|---|
| **D alone** | 35.1% | none — it is *deleting work that was thrown away* |
| **A + B + D** | 50.8% | low — a11y moves to main; the web image is built once |
| **A + B + D + E** | 56.7% | low — E uses a path filter that already exists |
| **A + B + D + E + F** | **61.2%** ✅ | medium — PRs stop running the full lint |
| **A…G** | 64.9% | medium-high — PRs stop running the full test suite |

**The honest recommendation: do D, A, B and E first (56.7%), then
decide on F and G with eyes open.** F and G are the two cuts that
change what a pull request actually *proves* — F means a PR no longer
guarantees it lints, G means a PR no longer guarantees the whole suite
passes. That is a real reduction in the safety net, and it should be a
conscious decision, not a side effect of a minutes target.

**One lever was tested and is NOT available.** "Cut H — stop running the
CI workflow twice for the same commit" (a `push` and a `pull_request`
run for the identical SHA) **does not apply to this repo**: the
`push` trigger is `branches: [main]`, so a branch push never triggers a
second run. Measured over the window, only **3 of 180** distinct head
SHAs have more than one run, and **none** of them is a push/PR pair. The
duplicate-trigger saving is **0.0 minutes**. It is recorded here because
it is the obvious thing to reach for, and it is worth knowing that the
answer is already "no".

**What is beyond dispute, and is the reason to act now:**

1. **58.2% of PR runs are superseded** (78 of 134 PR runs in the
   window; 75 of them had already completed). That is a structural
   fact, not a sampling artefact.
2. **The waste is concentrated in one cut** — don't re-run a superseded
   pipeline — and it is **the cheapest change to make**: three lines in
   the `changes` job, no new capability.
3. **CI minutes are compounding**: +27% week over week, with the
   per-run cost also up 9.4%. Each new pilot-style PR parade adds more.

**Cut D is the one to do first, and it is nearly free.** It is not a
workflow change; it is three lines in the `changes` job: if the new push
is docs-only, the heavy jobs are skipped (that already exists), and if a
run is already superseded, it is cancelled rather than left to finish.
The repository's own `scripts/measure-actions-savings.py` already
computes CUT 1 and CUT 2 this way, for the 2026-11-28 window — this
proposal extends the same measurement to the current window and to CUT A.

### C.3.1 The repository's own tool agrees

Running the repo's existing measurement over the current window
(`python3 scripts/measure-actions-savings.py --days 7 --end
2026-12-01T00:00:00Z`) produces an **independent** confirmation, from a
different code path and a different 365-run sample:

```
WINDOW 2026-11-24T00:00:00Z -> 2026-12-01T00:00:00Z
runs: 365
branches mapped to a pull request: 103

=== CUT 1: CI runs superseded by a later push on the same branch ===
  branches with more than one PR CI run: 23
  superseded runs: 78
  minutes spent on them: 766.5

=== CUT 2: Docker builds for PRs that changed no apps/ or packages/ path ===
  PR CI runs with Docker build jobs: 134
  touched an image input:             61
  skippable:                          28
  minutes spent on them:              209.3

=== CUT 3: runner time for the PR deploy job ===
  PR deploy jobs: 125
  of which skipped: 125
  minutes actually spent: 0.0

=== TOTAL POTENTIAL SAVING ===
  TOTAL: 975.8 min  (16.3 hours)
```

**The two measurements agree on the shape**, which is the important part:
both identify *superseded runs* as the single largest pool, and both
identify the *Docker builds* as the second.

They also agree on the *amount*, to within 0.8% — but they count
slightly different populations, so the small gap is expected rather
than a contradiction:

| | repo tool | exhaustive job records |
|---|---|---|
| scope | all 365 runs, all workflows | CI workflow only, 178 runs |
| superseded rule | any run with a later push on the same branch | completed (`success`/`failure`) superseded PR runs |
| superseded minutes | **766.5** | **760.5** |
| skippable Docker | **209.3** | E = 125.9 (API image only; the tool counts both images) |

The repo tool's total of **975.8 minutes** is **45.5%** of the 2149.1 CI
minutes, or **43.5%** of the 2241.9 minutes counted across every
workflow. That is the conservative, whole-estate figure; the CI-only
ladder in C.3 is the planning figure.

**One more thing the repo tool found that the CI table hides: the PR
deploy job already costs 0 minutes.** All 125 PR deploy jobs were
*skipped* (the deploy is gated on `main`). So "Deploy to Hostinger" in
the baseline table is **main-only** time, not PR time — it is the
irreducible cost of actually shipping, and no path filter can touch it.

**CUT 2 is already half-implemented.** The repo tool reports 28 PR
Docker-build runs that touched no image input and were skippable. The
`changes` job already computes this — the mechanism exists, it just is
not being used for the web image, which is why CUT B is still on the
table.

### C.4 The workflow after the cuts

```
pull_request  ──┬── changes (0.2 min)  ──┬── ci-gate (0.2 min)   [the required check]
                │                        ├── lint   (1.7 min)
                │                        └── test   (1.4 min)
                │                              └── api docker (1.5 min)   [PR only]
                └── docs-only? -> stop here (0.4 min total)

push to main  ──┬── changes ── lint ── test ── api docker ── web-geo docker ── deploy
```

Two smaller structural wins that come free with the above:

- **The `changes` job becomes the single dispatcher.** It already computes
  `docs_only`. Extend it to compute `needs_api_image` and `needs_web_image`
  from the changed paths. Every `if:` in the workflow reads an output
  instead of re-deriving a path list. This also removes the second copy
  of the path list that `scripts/test-ci-gate-paths.py` currently has to
  keep in sync.
- **The `Live approval` workflow runs 135 times for 27.1 minutes.** It
  is a label check, not a build. It is already cheap; leave it.

### C.5 Self-hosted runner on the Geekom/VPS — **CLOSED: skipped, not deferred**

> **DECISION (2026-12-01):** *"Self-hosted runner: agreed, skip it (do
> not put CI runners on the prod VPS)."* — the owner
>
> This option is **closed**. The analysis below is kept because it is
> the reasoning behind the decision, and because it would have to be
> re-derived if the question is ever reopened. The figures in the
> "when it becomes worth it" paragraph are **stale** (they predate the
> final cut ladder); the current post-cut remainder is **930.9 minutes
> per week — 43.3%**.

**Recommendation: do not move CI to a self-hosted runner now.** The
reason is not principle, it is arithmetic:

| | GitHub-hosted | VPS (`62.72.7.218`) |
|---|---|---|
| CPU | 4 vCPU per runner | **4 cores total**, shared |
| RAM | 7 GB per runner | 15 GB total, **9 GB available**, 5 GB used |
| Disk | ephemeral | **19 GB free of 193 GB (91% used)** |
| Load | n/a | load average **0.60** — quiet |
| Already running | — | `gustale-api`, `gustale-web-geo`, `gustale-api-staging`, `gustale-web-staging`, `shared-postgres`, `gustale-test-postgres`, the nightly rebuild timer, the backup timer, **and the live production database** |

**The blocking argument:** the VPS holds **the production database**. A
CI runner needs `apt`, a docker daemon, and write access to `/var/lib`
and `/tmp` — that is exactly the blast radius of a compromised build
step, and the last thing anyone wants is a CI job able to write to the
host that serves `gustale.com` and holds `shared-postgres`. The current
design is good: **CI builds, the VPS deploys.** The deploy is a single
SSH step that pulls a signed image by tag.

**The second argument:** a self-hosted runner saves *minutes*, not
*money*, and only if it is fast. The VPS's 4 cores would build the
web-geo image roughly at GitHub's pace, at best — while competing with
the production containers for the same 4 cores. The deploy job alone has
a 75-minute timeout because a web build at 1,474 dishes takes ~15 minutes
*per variant*; running that on the production host risks the deploy
window, not the CI budget.

**When it becomes worth it:** after the cuts land, the remaining CI
minutes are **753.9 per week** (35.1% of 2149.1), of which **310.1** is
the deploy itself — irreducible. The addressable remainder is ~450
minutes a week, about 6.4 hours. The self-hosted-runner question only
becomes interesting if (i) the per-dish PR parade is replaced by *many*
small bundle PRs — i.e. a much higher PR rate — or (ii) GitHub's minutes
become a real cost line. **Neither is true today.**

**One correction to the framing, carried over from
`docs/ACTIONS-MINUTES-2026-11-28.md`:** the repository was **public
until 2026-11-21**, and public repositories get *free, unlimited* Actions
minutes. Turning on billing exposed a pipeline that had been running at
full tilt for months without anyone counting it. So these minutes are
**real, paid runner time**, and the framing is "the CI budget is
expensive", not "fragile".

One honest caveat: these figures are **measured runner time**, computed
from the run and job records (`/actions/runs` and
`/actions/runs/{id}/jobs`), not GitHub's invoice. The invoice applies
the plan's runner multiplier and any spending-limit rules on top, so
the cash figure will differ from 2149.1 minutes. The *relative* savings
below are unaffected — a cut that removes 760.5 minutes of runner time
removes 760.5 minutes of runner time whatever the multiplier is. The
billing pages cannot be read by the `gustale-bot` App (no
`Administration`), so the exact invoice is yours to check.

**If it is revisited, the safe shape is:** a **runner on the Geekom host,
not the VPS**, running only `lint` + `test` + the API image build (the
three jobs that need no database and no network to the production host),
with the VPS left as a deploy-only target and `shared-postgres` reachable
only through the same read-only gate the live-approval workflow uses.

---

## (d) Repo and state hygiene

### D.1 The 37 worktrees — measured

```
git worktree list  ->  37 worktrees
```

Classified against `origin/main` (`c640e94f`), by whether the worktree
is dirty and whether its HEAD is already an ancestor of main:

| Class | Count | What it means |
|---|---|---|
| **clean + merged into main** | **6** | nothing to lose — safe to remove |
| **clean + NOT in main** | **25** | the branch may hold work |
| **dirty (real edits)** | **7** | uncommitted changes on disk |
| **dirty (only `node_modules`)** | **2** | untracked, regenerable — free to remove |

**The critical finding: 24 of the 25 "unmerged" branches exist only
locally.** Their commits are not on `origin` at all. And `git cherry`
against `origin/main` shows how much of that work is genuinely new:

```
TOTAL commits that exist ONLY locally (not in main by patch-id): 95
```

Examples: `feat/d21-2-dish-page` (14 commits), `db/d21-7-relation-slug-normalisation`
(11), `feature/writing-skills` (9), `docs/redesign-followup-check` (9),
`db/0066-c2-content-batch` (8), `feat/d21-1-home` (9).

**So "delete the stale worktrees" would destroy 95 commits of real work.**
The cleanup is a **push, not a delete**.

### D.2 The safe cleanup plan

Four steps, each reversible, each verified before the next.

**Step 1 — record everything first.** Write
`gustale-state: .hermes/REPORTS/moved-from-public-2026-12-24/WORKTREE-INVENTORY-2026-12-01.md` listing all 37 worktrees with
path, branch, HEAD sha, dirty state, whether the branch is on `origin`,
and the `git cherry` counts. This file is the receipt; if step 3 goes
wrong, the inventory is what tells you what to restore.

**Step 2 — remove the 6 merged worktrees.** These are already in main:
`gus-dish-journey`, `wt-361`, `wt-a1`, `wt-main-0039`, `/tmp/mainlint`,
`/tmp/wt-main`. `git worktree remove <path>` for each, then
`git worktree prune`.

Note `wt-a1` is *both* merged **and** dirty — its three edited files are
its own work on top of an already-merged commit, so it is handled in
step 4's dirty list, not here.

**Step 3 — preserve the 24 local-only branches BEFORE removing their
worktrees.** For each branch that is not on `origin`:

```bash
git push origin <branch>:<branch>          # push the branch
git tag backup/<branch>-<sha> <sha>        # and tag the exact sha
```

Both. The push makes the work visible to GitHub and to any other clone;
the tag pins the exact commit even if the branch is later moved or
deleted. **After this step, removing a worktree destroys nothing that is
not already recoverable from `origin` or from a local tag.**

**Step 4 — remove the worktrees, then the branches, then the merged
ones.** With step 3 done, `git worktree remove` is safe for all 37. The
branches themselves stay until their PRs are opened or closed — deleting
a branch is a *content* decision, not a hygiene one.

**The 7 dirty worktrees need a separate look.** Two are dirty only by
`node_modules` (`gustale-d4`, `wt-315`) — untracked, regenerable, free to
discard. The other seven have real edits:

| Worktree | The edits | Note |
|---|---|---|
| `wt-a1` | `Nav.astro`, `sections.ts`, `sections.test.ts` (3 paths) | branch already merged |
| `wt-gus245` | three `[slug].astro` pages + a new `retiredDishes.ts` (4 paths) | the `gus-245` merge's redirect handling |
| `wt-laneB4` | **135 paths** | a whole work package: `feat/wp-c4-history-threads` — API routes, tests, `nginx.conf`, `mock-api-data.json`, 69 deletions and 56 modifications |
| `wt-sitemap-sources` | 1 untracked file (`SCRIPTS-STRUCTURE.md`) | documentation |
| `/home/alex/work/dish-page` | 11 paths — `DishCover`, `DishDetail`, `DishFactsTable`, `DishFirstScreen`, `creditText`, `dishFacts`, `dishSections`, `global.css` + a new script | a dish-page rewrite |
| `/tmp/wt-main` | `biome.jsonc` | tool config |
| `gustale.com` (this checkout) | this proposal | — |

**`wt-laneB4` is the one to look at first.** 135 changed paths is a
work package in flight, not a scratch state, and its branch
(`feat/wp-c4-history-threads`) is a merge of `origin/main` into itself —
so it was mid-integration when it was parked.

These must be **committed to a branch and pushed** before their worktree
is removed. `wt-gus245` is the most interesting: it holds work on the
`gus-245` merge's redirect handling.

**The actual disk cost.** The 37 worktrees occupy **11.8 GB**, of which
**11.2 GB is `node_modules`** — regenerable, and removable with no risk
at all:

```
total            11,789,380 KB
node_modules     11,211,656 KB   (95.1%)
real content        577,724 KB   (4.9%)
```

**Recommendation: do step "delete node_modules from stale worktrees"
FIRST.** It reclaims 11.2 GB immediately, touches no git state, and
risks nothing. The git-level worktree removal can then happen at leisure
over the following days.

### D.3 `CLAUDE.md`

`CLAUDE.md` (9,896 bytes) is the repo's agent-facing brief. Two things
are wrong with it:

1. **It points at a private repo for state** —
   `.hermes/SHARED_STATE.md` in `gustale-state`. A private repo is not a
   reliable dependency for a public repo's instructions.
2. **It does not state the invariants that are now enforced by code.**
   The declaration gate, the transaction-ownership rule, the
   narrowing-only guard semantics, the "a migration never writes the
   ledger" rule — these are all in `docs/DATABASE-SAFETY.md` and
   `docs/RULES.md`, and all enforced by scripts. `CLAUDE.md` should say
   *what the rules are* and point at the enforcement, so an agent reading
   only `CLAUDE.md` cannot accidentally violate one.

**The update:** keep `CLAUDE.md` as the *entry point* — how to run the
tests, how to open a PR, what the approval gates are, and the five
invariants that are non-negotiable — and delete from it anything that
duplicates a script's own error message. It should be **under 200 lines**
and should not restate the repo's history.

**Concretely, add:**
- the four `approved-live` / `approved` labels and who owns them;
- "a migration file never writes `public.gus_migrations_applied` — the
  apply procedure writes it";
- "a guard variable may only narrow what is permitted";
- "the live database is read-only to agents; probes run on a copy in
  `gustale-test-postgres`";
- "the CI migration list lives in exactly one place — `db/migrations/MANIFEST.toml`"
  (after (b)).

### D.4 `SHARED_STATE.md` — make it derived, not written

**Measured:** `gustale-state/.hermes/SHARED_STATE.md` is **1,809 lines /
100 KB**. Its structure is the problem:

```
## Last updated
### 2026-10-30 by Hermes (previous) — ...
### 2026-11-18 by Hermes — ...
### 2026-11-17 by Hermes — ...
...
## Current status
## What's deployed on main
## Live features (verified)
## Open bugs / known issues
## Next build (priority order)
## Conventions (for both agents to follow)
## Recent decisions log
## Active blockers
```

It is **two documents wearing one name**: a *current state* section
(lines 937–1616) and a *chronological log* (lines 89–936, plus the
`###` entries under "Last updated"). The log grows forever. It is
already 100 KB — one more month and it is 130 KB, and no agent reads
130 KB.

**The fix: split it, and derive the current half.**

| File | Content | Who writes it |
|---|---|---|
| `.hermes/SHARED_STATE.md` | **the current state only** — deployed SHA, live feature list, open bugs, next-build priority, blockers. Target: **under 150 lines.** | hand-edited, but only when something changes |
| `.hermes/STATE-HISTORY.md` | the chronological log, **one entry per state change**, dated | appended by the same process that writes the current file |
| `.hermes/STATE-DERIVED.md` | **generated**, never hand-edited | a script |

**What can be derived, and by what:**

| Currently hand-written in SHARED_STATE.md | Derived from | By |
|---|---|---|
| "What's deployed on main" — the SHA | `git rev-parse origin/main` + the API's `/health` | a script |
| the live migration ledger | `SELECT * FROM public.gus_migrations_applied` (read-only) | a script |
| the live row counts per table | `pg_class.reltuples` (read-only) | a script |
| the open PR list | the GitHub API | a script |
| the CI minutes of the last 7 days | `scripts/measure-actions-minutes.py` | the existing tool |
| "Open bugs / known issues" | **hand-written — must stay hand-written** | a human/agent |
| "Next build (priority order)" | **hand-written — must stay hand-written** | a human/agent |

The rule that makes this work: **anything that can be read from a system
is read from that system, not copied into a document.** A document that
copies a fact becomes wrong the moment the fact changes, and then it is
worse than no document — because it looks authoritative.

**A `make state` / `scripts/refresh-derived-state.sh`** writes
`STATE-DERIVED.md` and prints the drift between the derived facts and
the hand-written ones (e.g. "SHARED_STATE.md says the deployed SHA is
`abc123`; it is actually `def456`"). That drift check is the mechanism
that keeps the hand-written half honest — the same idea as
`validate-ci-migration-chain.py`, applied to the state doc.

### D.5 `gus-245` — **keep it parked, but land its declarations now**

**Recommendation: land a clean declarations PR for `gus-245`, and keep
the migration itself unapplied.**

**Why the migration stays unapplied.** `gus-245` is a *merge* migration,
not an additive one. It **moves** material between dishes and **archives**
three retired slugs. Every safety instrument we have was built for
*additive* migrations:

| Instrument | Behaviour on `gus-245` |
|---|---|
| declared deltas | `dish_names` 2848 → 2848 (3 move, 0 created); `dish_place_associations` 2713 → 2709 (4 dropped, 1 moved); `statements` 1354 → 1353. A **negative** delta on a table where the gate's `assert_count` expects a non-negative change |
| "a migration with no declarations may change NOTHING" | it changes plenty — correctly |
| transaction + rollback | sound, but the rollback is not meaningful: a half-merged set of dishes is not a state the database can be left in, and the rollback would restore the *rows*, not the *decision* |

**The declarations are still worth landing.** The reason `gus-245` is
parked is that it has **no declaration lines at all** — so the gate, run
against it, sees a migration with zero declarations and would refuse it
under the "may change NOTHING" rule. That is the correct behaviour for
an *additive* migration and the *wrong* behaviour for a merge.

**The clean PR.** A dedicated branch that adds only the `gus-245`
declaration lines, with the negative deltas expressed the way the merge
actually behaves:

```
<sha256-of-gus-245>  statements                 -1
<sha256-of-gus-245>  claim_citations            -1
<sha256-of-gus-245>  dish_place_associations    -4
<sha256-of-gus-245>  dish_names                  0   (3 moved, 0 created)
```

...and a rule extension in `scripts/lib/live_declared_changes.py`: **a
merge migration may declare a negative delta, and a table whose delta is
zero must still be *listed* if the migration touched it.** That last
clause matters: `dish_names` is touched (three rows move) and its count
does not change. Under the current rule, "delta 0" is indistinguishable
from "not touched".

**This PR is worth landing** because it makes the park *explicit* rather
than accidental: today `gus-245` is deferred because nobody wrote its
declarations; after the PR it is deferred because the merge semantics
are a deliberate, documented decision — and the next person to look at it
can see exactly what would happen.

**It stays parked** because the redirect map
(`apps/web/src/lib/dish-redirects.ts`) and the nginx rules are already on
main but the merge has not been applied, so the redirects point at
slugs that are still live. Applying the merge needs the owner's
`approved-live`, and the redirect mechanism deserves its own apply with
its own verification (a real nginx 1.27.5 check of all 10 redirect
cases, as the receipt already records).

### D.6 The other hygiene items, briefly

- **`.hermes/` is gitignored** (`.gitignore:99`) — so the repo's own
  working notes never ship. Correct; leave it.
- **The `gustale-state` repo** is the private source of truth for
  cross-agent state. Keep it private. The change is to what lives in it
  (D.4), not to its visibility.
- **`TASKS.md`** (299 lines / 30 KB) is a queue, and a queue *should*
  be append-only — it is the one file in the state repo where the
  chronological growth is legitimate. But it should be **trimmed when
  items reach `done`**, and it currently keeps `done` items inline.

---

## Appendix — how each number in this document was produced

| Number | How |
|---|---|
| 1764.8 min / 299 runs baseline | `python3 scripts/measure-actions-minutes.py --days 7 --end 2026-11-28T00:00:00Z` (reproduces `docs/ACTIONS-MINUTES-2026-11-28.md` exactly) |
| 2241.9 min / 365 runs (current week) | same tool with `--end 2026-12-01T00:00:00Z` |
| +27.0% minutes vs +16.3% runs; 11.09 → 12.14 min per CI run | the two windows above, compared |
| **2149.1 min / 178 CI runs / 12.07 min per run** | per-job `started_at`→`completed_at` from the GitHub Actions API, **every** CI run in 2026-11-24→12-01 (reconciles with the repo tool's 2160.3 to within 0.5%) |
| PR 1409.1 min (65.6%) / push 715.4 min (33.3%); 78 of 122 PR runs superseded | same fetch, grouped by `head_branch`, all-but-last per branch by `created_at` |
| CUT D = 760.5 min (35.4%) | superseded PR runs whose conclusion was `success`/`failure` (already finished → billed in full → thrown away); the 3 `cancelled` ones (4.5 min) are excluded because a cancelled run bills only the time it ran |
| CUT A = 149.8 min; CUT B = 182.0 min; CUT E = 125.9 min; CUT F = 97.0 min; CUT G = 80.1 min | the surviving (non-superseded) PR runs, by job name |
| A+B+D = 1092.2 (50.8%); +E = 1218.2 (56.7%); +F = 1315.1 (**61.2%**); all = 1395.2 (64.9%) | computed over disjoint run sets |
| 766.5 min superseded / 209.3 min skippable Docker / 975.8 min total = **45.5% of the 2149.1 CI min** | `python3 scripts/measure-actions-savings.py --days 7 --end 2026-12-01T00:00:00Z` (the repo's own tool; independent code path, same answer) |
| duplicate-trigger saving is **0.0 min** (3 of 180 SHAs have >1 run; none is a push/PR pair) | `on: push: branches: [main]` — a branch push never triggers a second run |
| PR deploy jobs cost 0 minutes (125 skipped) | same tool; the `deploy` job's `if:` is `github.ref == 'refs/heads/main'` |
| 78 migrations × 3 lists, identical | `grep -oE 'db/migrations/[a-z0-9_-]+\.sql'` on each of the three files |
| 37 worktrees; 6 merged / 25 unmerged / 7 dirty-with-edits / 2 dirty-node_modules-only | `git worktree list --porcelain`, `git merge-base --is-ancestor`, `git status --porcelain` |
| 95 local-only commits | `git cherry origin/main <branch>` over the 24 local-only branches |
| 11.8 GB total; 11.2 GB node_modules | `du -sk` per worktree |
| 1,809 lines / 100 KB SHARED_STATE.md | `wc -l -c` in `gustale-state` |
| VPS 4 cores / 9 GB free RAM / 19 GB free disk / load 0.60 | `nproc`, `free -g`, `df -h`, `uptime` on `62.72.7.218` |
| Chongqing depth counts (culture 7, venues 1+3, nameTrail 8, stories 6, anatomy 8) | `GET https://gustale.com/api/dishes/chongqing-hot-pot/depth` on the live image, verified in a browser |

---

## The recommendation, in one paragraph

Do **cut D** first — it is the cheapest and the least risky, it is three
lines in the `changes` job, and it needs no new capability. The
structural fact behind it is that **58.2% of PR runs are superseded**
(78 of 134 over the full current week, 75 of them already completed),
and those runs billed in full for results that were thrown away. Then **cut B** (build the web image
once, on main) and **cut A** (the a11y gate moves to main). Measured
measured over the whole window, cut D alone is **35.4%**, D+A+B is
**50.8%**, and D+A+B+E is **56.7%**. The repo's own tool independently
lands at 975.8 minutes (**45.5%** of CI) by a different route, so the
order of magnitude is solid. Leave the CI alone otherwise, and **do not**
move to a self-hosted runner: the minutes after these cuts are a
fraction of 2241.9 per week, and the VPS that would host the runner is
the one holding the production database. For the data pipeline, build
the **bundle format and the importer in that order** — schema, then
validate-only, then the bundle binding, then the dry run, then `--apply`
— and prove it by re-applying the pilot's own content with zero delta.
For hygiene, **delete the `node_modules` first** (11.2 GB, zero risk),
push the 24 local-only branches with a backup tag *before* touching any
worktree, split `SHARED_STATE.md` into a current half and a history half
with the derived facts generated by a script, and land `gus-245`'s
declarations as a small standalone PR so its park is a decision rather
than an oversight — while the merge itself stays unapplied, awaiting
`approved-live`.

---

## APPROVED SCOPE — 2026-12-01 (owner decision)

This section records the decisions taken after the proposal above was
written. **Where the two disagree, this section wins.** The proposal's
body is left as written so the reasoning behind each number survives.

### The approved cuts: **D + A + B + E** — and only those

| Cut | What it does | Savings (window 2026-11-24 .. 2026-12-01) |
|---|---|---|
| **D** | superseded completed PR runs → the draft gate | **760.5 min — 35.4%** |
| **A** | the axe accessibility gate moves to the push to main | **149.8 min — 7.0%** |
| **B** | the web image is built on the push to main, not per PR | **182.0 min — 8.5%** |
| **E** | the API image is built per PR only when the API's bytes can change | **125.9 min — 5.9%** |
| | **D + A + B + E** | **1,218.2 min — 56.7%** |

Remaining after the cuts: **930.9 minutes — 43.3%**.

### Cuts F and G are **NOT** approved

The owner rejected both:

- **F** (run lint/typecheck/tests on a subset instead of the full suite)
  would change **what a pull request proves**. A pull request must still
  prove that the whole suite passes. **Lint, typecheck and the full test
  suite stay on every ready pull request.**
- **G** (more aggressive cancellation) was not proposed as approved
  scope either.

The earlier text in this document that described F as the way to "clear
60%" is **superseded**. The target is **56.7%**, and that is the whole
of it. The 61.2% and 64.9% figures are recorded as arithmetic, not as a
recommendation.

### The runner: **skipped**

The owner agreed with the analysis and closed the option:

> Self-hosted runner: agreed, skip it (do not put CI runners on the prod VPS).

This document's section (C.5) argues for the same conclusion; the
option is now **closed**, not merely deferred.

### `gus-245`: **parked, and no time spent on it**

> keep it parked for now — do not spend time on negative-delta semantics
> until Horizon 0 core is done.

So the negative-delta semantics that `gus-245` would need are **not**
part of Horizon 0's core, and no work is authorised for them now. The
merge stays unapplied and awaits `approved-live`.

### The VPS checkout repair: **approved**

The production VPS checkout was found at a **detached HEAD**. The owner
approved the repair to a tracked `main`. *(This was a read-only finding
that has since been fixed.)*

### The delivery shape: **small, separate pull requests, in order**

1. **PR 1** — the CI cuts (`D + A + B + E`), this document, and the
   draft-aware pipeline.
2. **PR 2** — `db/migrations/MANIFEST.toml` + its validator.
3. **PR 3** — the Dish Depth Bundle + `scripts/gustale-import`.

Repo and state hygiene runs alongside PR 1–2.

### How cut D's savings are actually captured

Cut D is only worth anything if the minutes stop being spent, so the
draft gate is the mechanism, not a comment:

- `pull_request.types` gains **`ready_for_review`**. Without it, a pull
  request opened as a draft and later marked ready would never run CI
  at all.
- The heavy work jobs (lint, typecheck, tests) are gated on
  `!github.event.pull_request.draft`. A WIP branch stays a **Draft**,
  so its pushes start no run at all.
- `cancel-in-progress: true` stays, so the run that was in flight when
  the next commit lands is cancelled rather than left to finish.
- The `changes` job stays the **single dispatcher** and now exposes
  `docs_only`, `needs_api_image` and `needs_web_image`.

### The safety consequence of moving three jobs to `main`

Moving the axe gate, the API image and the web image off the pull
request means the merge gate is the **only** place they run. That is
acceptable because `main` is protected, but it means the CI gate has to
know the difference between "this job correctly did not run on a pull
request" and "this job ran and failed".

`scripts/check-ci-gate.py` therefore gained:

- `CI_PUSH_ONLY_JOBS` / `CI_PUSH_ONLY_JOB_PREFIXES` — the three jobs
  whose **absence** on a pull request is correct, but whose **failure**
  is still a failure.
- **Rule 3** — a **draft** pull request passes the gate. It cannot be
  merged, and the draft gate means it has no lint or test job to judge.

And `scripts/test-ci-gate-paths.py` gained the drift guard: it reads the
workflow's own `if:` conditions and proves they say what the gate
assumes — that the three jobs run only on a push, that the deploy still
needs the API build (it pulls `gustale-api:${DEPLOY_SHA}` by SHA and
refuses to swap a container if that image is missing), and that the
deploy no longer needs the web build (it builds the web image on the
VPS itself, so the CI web build was a duplicate preview).
