# WP-C3b — the atlas teaches ONE key, and the source switch can finally be honest

The blueprint's WP-C3b row is the contract:

> Reopened by D21-1, D21-4, D21-12. Atlas, with the parity table.

Blueprint: `~/projects/gustale-state/docs/blueprint/2026-11-15/GUSTALE-BLUEPRINT-2026-11-15.md` line 377.

WP-C3 (the atlas's own page) is already merged. This PR is the **second half**
of it: the relationship key the atlas teaches, and the source switch WP-C3
said it could not build.

---

## 1. What WP-C3 said it could not do, and why it was right

WP-C3's own PR body closed with:

> **Not built here, on purpose**
>
> - The mockup's **"Only claims with a source"** checkbox. The API exposes no
>   per-connection source flag — `reason` is free text — so a checkbox over it
>   would filter on nothing. WP-C3's acceptance contract does not require it.

That was **correct**, and it was the right call: building the switch over
`reason` would have produced a checkbox that filtered on a free-text field.

This PR builds the switch over a signal that actually **exists**, and it is
measured below against production, not assumed.

## 2. The signal: `hasSource`, computed server-side

`GET /api/atlas/connections` now returns `hasSource` on every connection.

**Where the answer had to be looked for.** The schema forbids the obvious
place:

- `dish_relations` has **NO source column**. The relation table cannot say
  why a claim holds.
- `statements.subject_type` is CHECK-constrained to
  `('dish','place','recipe')`. A statement — and therefore a citation —
  **cannot be attached to a relation row**.

So the source is looked for on the **dishes** the connection joins: either
endpoint dish has a claim carrying a citation, or a journey beat that names a
source.

**The honest limit of the answer** — stated in the API's docstring, in the
SQL comment, and in the UI copy, because it is the difference between a
filter and a lie:

> `hasSource: true` does NOT mean "a source states this transmission". It
> means "an editor asserted this connection, and at least one of the two
> dishes has published evidence behind it". Those are different claims.

A relation row that records *why* it holds is what the schema cannot yet
express. That is a data-model gap, not something this PR can close.

**What this changed in the reader-facing copy.** WP-C3's switch did not exist.
This PR writes it, so it was written to be true:

| before | after |
|---|---|
| — | "Only claims with a source" |
| — | tooltip: "Show only the connections where at least one of the two dishes has a published source behind it. The source backs the dish — it does not necessarily state the link between them." |

The first draft of this PR said a published source **"backs"** the
connection. That overclaims what the flag proves, and a reader would have
read it as exactly that. The wording was corrected before the PR was opened,
and a test now pins it — see §6.

## 3. The legend teaches THREE kinds; the map still draws FOUR groups

D21-4:

> **One relationship key everywhere.** Three kinds — **Associated with ·
> Resembles · Influenced** — drawn by the WP-A2 component on every page that
> shows relationships, the Atlas included. … The Atlas text "Same family —
> the strongest claim of the four" goes.

The Atlas was teaching **four** kinds ("Same family · Resemblance · Descent ·
Migration") while the home page and the evidence page already taught the
public three. One site, two vocabularies.

**The drawing layer stays at four; the label layer is three.** Descent and
Migration are *different assertions* and are still drawn differently, but a
reader does not need to know which of the two it was to understand a line.
Both are taught as **Influenced**.

**"Same family" is GONE from the legend.** A family is a classification, not
a relationship between two dishes, and the atlas already refused to draw it
(`NEVER_DRAWN` in `atlas-filters.ts` — `?kinds=family` cannot bring it back).
A legend entry promising a line the map will never draw taught the reader a
kind that does not exist. Of the 82 live connections, 47 were family rows, so
the honest number of connections is **35**, and the legend now says 35.

**"Associated with" is in the rail but says it is not drawn.** The reader may
still want to know the connection exists, so the checkbox is shown — and it
says so, rather than offering a switch that silently does nothing.

**The mapping lives in ONE place.** `atlas-connection-kinds.ts` owns the
kind → drawing-group mapping, next to the labels, so the legend and the
filter rail cannot disagree. `drawingGroupsForKind("associated")` returns `[]`
and `NEVER_DRAWN` represents the non-drawn kind.

## 4. The legend's labels are the SITE's labels, not a copy

The labels are read from `RelationshipKey.tsx` — the component the home page
and the evidence page already use. The test reads the actual strings out of
that file rather than keeping a hand-maintained copy, so the two cannot
drift.

## 5. What the switch actually returns, measured against production

Measured against the **live** API and the live dish pages, not against the
fixture.

**First, a fact that decides the whole design.** The live API's own counts
endpoint reports:

```
claims: 0        connections: 82
```

The `statements` table is **empty in production**. So the
"claim with a citation" branch of `hasSource` is **always false** — if that
branch had been the only one, the switch would have shown an empty map.

The branch that actually works is **journey beats with a source**: across the
42 dishes involved in drawable connections, **12 of 35** drawable connections
survive the source-only filter.

| | count |
|---|---|
| live connections | 82 |
| …of which family (never drawn) | 47 |
| **drawable connections** | **35** |
| **…that have `hasSource: true`** | **12** |
| connections by kind (live) | family 47 · similar_form 14 · similar_technique 12 · similar_serving 7 · shared-ingredient 2 |

**12 of 35** is a meaningful subset — a filter that can filter — and not the
empty map that the `statements` branch alone would have produced.

The measured split by kind, taken **through the real code path** — the live
API's `byRelationship` counts fed through `relationshipKindFor()` and
`drawingGroupsForKind()`:

```
live rows by DRAWING group:   { family: 47, likeness: 35 }
drawable total:               35

kind associated -> drawing groups []
kind resembles  -> drawing groups ["likeness"]
kind influenced -> drawing groups ["descent", "migration"]
```

Note the live vocabulary spells two of its types with a **hyphen**
(`similar-serving`, `shared-ingredient`) where the others use an underscore.
`relationship-grammar.ts` accepts **both** spellings — an earlier version of
that map used only the underscore, so the two hyphenated types were
unclassified and their edges were silently skipped. This PR's mapping is
derived **from** the grammar, so it inherits that handling and cannot
reintroduce the bug.

## 6. The tests are proven to FAIL without the fix

A test that cannot fail is worth nothing, so each guard was mutated and the
failure observed.

| guard | mutation | result |
|---|---|---|
| the source switch's wording | "The source backs the CONNECTION — it states the link between them." | **fails**, naming the overclaim: `the filter rail still tells the reader "a published source backs", which overstates what the source flag proves` |
| `drawingGroupsForKind("associated")` | returns a group | fails |
| `NEVER_DRAWN` membership | — | fails |
| `hasSource` on a relation with no evidence | — | fails |
| `sourceOnly=true` query parameter | — | fails |

**One test was WRONG and was fixed.** The membership check was written as
`assert.deepEqual(groups, [])`, which narrows `groups` to `never[]` and makes
the following `groups.includes(NEVER_DRAWN)` invalid — a TypeScript error,
not a runtime one, and the kind that hides behind a `@ts-expect-error`.

**The wording guard scans the READER-FACING copy only** — the `title=`
attribute, the label's text, and the hint paragraph — because a test that
greps the whole file would also match the code comments, and a comment is
where the *reasoning* belongs. The first version of this test grepped the
whole file and passed against a mutation that broke the visible copy; that
was a test that could not fail, and it was rewritten.

## 7. What was verified, and how

| check | result |
|---|---|
| **API typecheck** | **0 errors** |
| **web typecheck** | **79 errors — identical to `main`**, byte-for-byte the same error set in the same 6 files; **0 new** |
| **web unit tests** | **378 / 378 pass** (0 fail) |
| **API unit tests** | **190 pass / 45 fail** — the 45 are **identical to pristine `main`** (verified by diffing the failing-test lists) |
| **lint (repo-wide)** | **0 errors, 759 warnings — identical to `main`** |
| **geo build** | **110 pages**, `post-build.mjs` prune OK, `validate-build.mjs` **all taxonomy + domain checks passed** |
| **axe accessibility gate** | **PASSED — 0 violations across 7 pages × 2 viewports** (1440 + 390) |
| **live API** | 82 connections / 47 family / 35 drawable; `claims: 0` |
| **live source filter** | **12 of 35** drawable connections carry `hasSource` |
| **live dish pages** | 42 dishes probed, 0 errors; journey beats with sources confirmed present |
| **diff scope** | 11 paths, all Atlas-scoped; `mock-api-data.json` **unchanged** |

### The web typecheck parity was measured, not asserted

The base worktree (`8d694fd`, the exact base commit) was checked out
separately and compiled. Both sides produce **79 errors in the same 6 files**
(`WorldMap` 33, `GustaleHomeIsland` 26, `DishMap` 15, `JourneyMapCard` 3,
`journeyPublishRule.test` 1, `RelationshipLayer` 1). The two error sets diff
to nothing but the worktree path and ±2 line offsets, which are my edits
shifting `WorldMap`'s lines.

The first attempt to establish this baseline failed —
`fatal: not a git repository` — because the assumed base path was not a
worktree. The baseline was then taken from the real base worktree.

### The API suite, honestly

**45 of 235 API tests fail locally — and they fail exactly the same way on
pristine `main`.** This was verified by running the full suite on both sides
and diffing the failing-test lists: the two lists are **identical**. The
cause is this machine's environment (a stale test snapshot), not this
branch. In CI the suite is the authority that matters.

### The lint gate caught 3 of mine, and they are fixed

CI's `Lint + typecheck` job is error-level. The first local run found **3
errors** — all in *my* files, and all **format or import order**, not a
broken rule:

- `apps/api/test/atlas-connections-source.test.ts` — formatting
- `apps/web/src/lib/atlas-connection-kinds.test.ts` — formatting + import order

`biome check --write` fixed both. It also surfaced **one unused import**
(`PublicRelationshipKind`) in the new test, which is removed. After the fix
the branch is at **exact parity with `main`: 759 warnings, 0 errors** — the
same 759, in the same files.

### The first build failed on a stale `dist/` — the cause was the BUILD INVOCATION

`post-build.mjs` refused to prune: `dist/dishes/ has 5 directories (expected
≥20)`. The refusal is the script working correctly — it refuses to prune a
dist that looks partial.

The cause was **not** a stale `dist/` (it had been cleaned). It was the
build invocation: the build reads `PUBLIC_API_BASE`, and the variable I had
set was `API_BASE_URL`. With `PUBLIC_API_BASE` unset, `getStaticPaths` took
its documented fallback path and returned a single placeholder dish
(`moussaka-greek`), so the build produced 5 dish directories instead of the
mock's 100+.

Rebuilt with the correct variable, the build is clean:

```
PUBLIC_API_BASE=http://127.0.0.1:8744 BUILD_DATA_SOURCE=mock pnpm --filter @gustale/web run build:geo
→ 110 page(s) built in 3m 10s
→ [post-build] ok
→ [validate-build] all taxonomy + domain checks passed.
```

### The axe gate needed a browser library on this host

The first axe run failed before reaching the gate:

```
chrome-headless-shell: error while loading shared libraries: libnspr4.so
```

This is the host, not the branch — WSL2 without passwordless sudo. The repo
already carries the answer: `scripts/smoke/fetch-browser-libs.sh` downloads
and extracts `libnspr4`/`libnss3` **without root** into a gitignored
directory. With `LD_LIBRARY_PATH` pointed at it, the gate runs:

```
axe gate: PASSED — 0 violations across 7 pages x 2 viewports.
```

## 8. Not built here, on purpose

- **Timeline** is WP-C4's work. The switcher control is present; the view is
  not.
- **A relation-level source.** The schema cannot express *why* a relation
  row holds, and that is a data-model change, not a UI one. `hasSource` says
  what it can honestly say.
- **The dish page's three connection columns.** D21-11 explicitly keeps
  "Resembles · Influenced by · Same family" on the **dish page** — the Atlas
  is the map, and the two are not the same surface. The dish page is
  WP-C2b's, and that PR is open separately.

## 9. Scope

11 paths, all Atlas-scoped:

```
apps/api/src/routes/atlas-connections.ts        +116/-    the hasSource signal
apps/api/test/atlas-connections-source.test.ts  new       9 contract tests
apps/web/src/lib/atlas-connection-kinds.ts      new       the ONE kind → group map
apps/web/src/lib/atlas-connection-kinds.test.ts new       the vocabulary guards
apps/web/src/lib/atlas-filters.ts               +17
apps/web/src/lib/api.ts                         +27
apps/web/src/components/AtlasFilters.tsx        +163/-24  the rail, and the honest copy
apps/web/src/components/AtlasIsland.tsx         +62
apps/web/src/components/RelationshipLegend.tsx  +174/-    three kinds, and the counts
apps/web/src/components/WorldMap.tsx            +73
apps/web/src/pages/atlas.astro                  +4
```

**`apps/web/scripts/mock-api-data.json` is unchanged.** An earlier attempt
reserialised it with `ensure_ascii=False` and produced **12,694 lines** of
pure Unicode-escaping churn; that was reverted, and `hasSource` is computed
server-side, so the mock needs no B2 change.

---

## Revert

```
git revert <this commit>
```
