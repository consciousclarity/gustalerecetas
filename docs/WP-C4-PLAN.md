# WP-C4 (D21-5): History — threads on a map with claims

**Blueprint:** `gustale-state/docs/blueprint/2026-11-15/GUSTALE-BLUEPRINT-2026-11-15.md`
line 421 (the package table) and line 82 (decision D21-5).

**Type:** UI + API. **Live write:** none. **Scope:** web only, revertable.

## Objective

The public name for a lineage is **"thread"**. The site says "thread" on
the home page but `/lineages` is the route and every thread page is
titled "Lineage". This moves the public URLs to `/threads/<slug>`, labels
every surface "Thread", adds the claims that make Journey 4 walkable,
and hides the two threads that have no dishes.

## D21-5, verbatim

> **Public name "thread".** The UI says Thread and Threads everywhere:
> titles, breadcrumbs, eyebrows, browser title. Public URLs move to
> `/threads/<slug>`, with 301s from `/lineages/<slug>`, done inside
> WP-C4. The data model, the ATLAS_STYLE and the skill keep "lineage".
> A raw slug never appears on a page.

## The package row, verbatim

> | WP-C4 | Thread pages with map and claims | `pages/lineages.astro`,
> `pages/lineages/[slug].astro` to `pages/history/…`, `LineageBrowse.tsx`,
> `apps/api/src/routes/lineages.ts` | Relabel to History and threads. Link
> representative dishes that exist. Render regional adaptations as
> Influenced only where a source exists, else Resembles. Hide the two
> threads with no dishes | Journey 4 completable; `/lineages/*` redirects
> 301 | Web only; revert |

## Journey 4 (the acceptance criterion)

> **Claim to evidence.** Thread page, claim 4 "Curry reaches Japan
> through British contact", evidence label and source, source page, other
> dishes and places that source supports.

## What the live data actually holds

Measured on the live-shaped copy (2026-11-22):

- **14 lineages.** 12 with at least one published dish; **2 with none**
  (`preserved-fish`, `wrapped-leaf`).
- **34 `dish_lineages` edges**, 32 to published dishes.
- **36 `dish_journey_beats`**, 21 with a `source_id`.
- **1,354 `statements` — ALL `research_pending` / `provisional`, ZERO
  published, and NONE with `subject_type = 'lineage'`.**
- **Every source on live is S6 / Wikipedia** (`sources.source_type = 'web'`,
  `source_class = 'S6'`, 1,486 rows, all of them).

**This is the crucial constraint for Journey 4.** There is no published
claim to link to. The claim content that *does* exist is the journey
beats: numbered, dated, placed, and sourced. So Journey 4's "claim" is
rendered from the journey beats, each carrying its own evidence label
and its source — which is exactly what WP-C2 already does on the dish
page. WP-C4's job is to make that reachable from the thread page.

## The design decisions

1. **The route moves to `/threads/<slug>`, and `/lineages/*` 301s.**
   The redirect map already declares this:
   `apps/web/src/lib/redirects.ts` has `{from: "/lineages", to: "/history",
   targetBuiltBy: "WP-C4", targetExists: false}`.

   **The map says `/history`, D21-5's prose says `/threads`.** They
   conflict, and the owner was asked (2026-11-22) without an answer
   before the work was due to ship.

   **Shipped reading: index `/history`, detail `/history/<slug>`.**

   The blueprint's OWN path table settles it. Line 183:

   ```
   | History | `/history`, `/history/<slug>` | `/lineages`, `/lineages/<slug>` | Thread index; thread page |
   ```

   The package row (line 421) says the pages move to `pages/history/…`,
   requirement R2 (line 507) says "`/history` replaces `/lineages` with
   redirects", and the redirect map already declares `to: "/history"`.
   D21-5's "`/threads/<slug>`" is the lone outlier.

   The PUBLIC WORD is still "Thread" everywhere — the index is
   "History", each page is a "Thread", and `/history/<slug>` is its
   URL. Line 204: "Use **History & connections** for the section and
   **thread** for one story."

   **If the owner wants `/threads/<slug>`, it is two lines:**
   `redirects.ts` (`to: "/threads"`) and `sections.ts` (`History:
   "/threads"`). The page code does not change.

2. **"Other" is not a family; "lineage" is not a public word.** The
   data model keeps `lineages`, `dish_lineages`, `lineage_id` and the
   API route `/api/lineages` — only the PUBLIC surface changes. The
   public page says "Thread"; the URL says `/threads/<slug>`.

3. **"Influenced" only where a source exists, else "Resembles".**
   A `regional_variant` edge whose confidence is `documented` or
   `likely` renders as **Influenced**; anything weaker (`possible`,
   `uncertain`, `parallel_evolution`) renders as **Resembles**. The
   edge's own `explanation` is the one-line reason Resembles requires.

4. **The two empty threads are hidden**, not deleted. They stay in the
   database; the index and the build skip them.

5. **Journey 4's claims come from the journey beats.** Each beat has a
   title, a place, a year, a confidence, and sometimes a source. A beat
   WITH a source renders its evidence label and a link to the source; a
   beat WITHOUT one renders the "no dated history yet" empty state
   rather than a claim with nothing behind it.

## The work list

### Web

- `apps/web/src/pages/threads/index.astro` — new (from `lineages.astro`).
  Title "History", eyebrow, count = the number of threads WITH dishes.
- `apps/web/src/pages/threads/[slug].astro` — new (from
  `lineages/[slug].astro`). Title "Thread", breadcrumb "Threads", the
  map, and the claims.
- `apps/web/src/pages/lineages.astro` + `lineages/[slug].astro` — become
  301 stubs, or are removed once the redirect covers them.
- `apps/web/src/components/LineageBrowse.tsx` — relabel to Thread;
  hide the empty threads.
- `apps/web/src/lib/sections.ts` — `History: "/history"`.
- `apps/web/src/lib/redirects.ts` — the two rules, `targetExists: true`.
- `apps/web/src/pages/index.astro` — the home page's thread links move
  to `/threads/<slug>`.
- `apps/web/src/components/PlacePanel.tsx`, `LegacyJourney.tsx`,
  `DishJourney.tsx`, `family/[slug].astro` — any `/lineages` link.

### API

- `apps/api/src/routes/lineages.ts` — add the claims to the detail
  response; the Influenced-vs-Resembles decision; the "has dishes"
  filter.

### Tests

- `apps/web/src/lib/redirects.test.ts` — the two new rules.
- `apps/web/src/lib/sections.test.ts` — the History path.
- A new API test for the detail response's claims and the empty-thread
  filter.

### The source leg (Journey 4's last leg) — ADDED 2026-11-22

Journey 4 reads, in full:

> "Claim to evidence. Thread page, claim 4 'Curry reaches Japan
> through British contact', evidence label and source, **source page,
> other dishes and places that source supports**."

The last leg was MISSING when this lane started: the thread page named
a source, and the name was a dead end. There was no `/sources` page
and no `/api/sources` endpoint at all, so "the source page" had
nowhere to live and the reader could not follow the evidence.

So this lane builds the leg:

- `apps/api/src/routes/sources.ts` — NEW.
  - `GET /api/sources` — the sources that support at least one
    PUBLISHED claim.
  - `GET /api/sources/:id` — the source's own record, every dish it
    supports (with the claims behind each), and every place those
    claims are about.
  - A source that supports nothing published yet is a **200 with an
    empty list**, not a 404: the source exists, and "nothing yet" is
    the honest answer. A 404 would be a lie about its existence.
- `apps/api/src/routes/places.ts` — `slugifyPlace` is now EXPORTED,
  not copied. The source page's place links are built with the same
  function the place pages use, so they cannot drift apart.
- `apps/web/src/pages/sources/index.astro` — NEW. The source index.
- `apps/web/src/pages/sources/[id].astro` — NEW. What this source
  supports.
- `apps/web/src/pages/history/[slug].astro` — the claim's source
  title now links to `/sources/<id>`. The link to the ORIGINAL stays,
  beside it and smaller, because the source page is where the reader
  learns what else rests on the source, and the original is where they
  read it.
- `apps/web/src/types/source.ts` — NEW.
- `apps/web/scripts/mock-api.mjs` — the mock DERIVES its sources from
  the claims it already has, so the mock and the real API cannot
  disagree about the shape.

**What the data actually holds today:** 21 sources, each supporting
exactly ONE published dish and ONE claim. That is because every
attached source is S6/Wikipedia-derived and NAMED AFTER THE DISH
("Rendang — Wikipedia", "Goulash — Wikipedia"). So the source page is
structurally correct and currently thin. That is the data, not the
code, and WP-R is where the sources get their own identity.

### Build

- `apps/web/scripts/validate-build.mjs` — the retired-route check gains
  `/lineages` → `/history`; plus the `/sources` checks: the index
  exists, a thread claim links to `/sources/<id>`, and the index
  renders either the list or the honest empty state.
- `apps/web/scripts/generate-redirect-rules.mjs` — the nginx block
  regenerates from the map (no hand edit).
- `scripts/generate_sitemaps.mjs` — `sources` joins the sitemap as a
  section; `/sources` joins the shared pages.

## Open question for the owner

**The index path: `/history` or `/threads`?**

- The blueprint's package row: `pages/lineages.astro` → `pages/history/…`
- The blueprint's redirect map + requirement R2: "`/history` replaces
  `/lineages` with redirects"
- Decision D21-5: "Public URLs move to `/threads/<slug>`"

The reading that satisfies all three: the **index** is `/history` and
the **details** are `/history/<slug>`.

**As shipped, both are `/history`.** D21-5's "`/threads/<slug>`" is the
single outlier against the path table, the package row, R2 and the
redirect map, all of which say `/history`. Shipping one URL family is
better than shipping two for the same thing, so the implementation
follows the majority and keeps `/threads` out. If the owner wants
`/threads/<slug>` for the details after all, it is one line in
`redirects.ts`, one in `sections.ts`, and one in the sitemap
generator — and the `/history/<slug>` 301s stay either way.

## Verification plan

- Mutation-test the new API contract (hide the empty threads; the
  Influenced/Resembles rule).
- Build the geo site; audit that every `/history/<slug>` link has a
  page and every public `/lineages` link is gone.
- Prove the 301s: `/lineages/<slug>` → `/history/<slug>` → 200.
- axe: 0 violations on the index, a thread page, and a dish page.
- Parity: web tests, TypeScript, lint against the base.

---

## Verification evidence (2026-11-22)

Every number below is the output of a command that was actually run on
this branch, `feat/wp-c4-history-threads`, based on `87d854b`.

### The test suites

| gate | branch | base `87d854b` | verdict |
|---|---|---|---|
| API tests | 6 failed / 238 passed / 254 total | 6 failed / 238 passed / 254 total | **identical failure lists** (diffed) |
| web tests | 380 passed / 0 failed | — | green |
| API TypeScript | exit 0 | exit 0 | green |
| web TypeScript | 79 errors | 79 errors | exact parity |
| Biome | 0 errors / 689 warnings / 64 infos | 0 errors / 684 warnings / 64 infos | 0 errors; +5 warnings, all the same `.astro` frontmatter false positive |

The API comparison is not a claim, it is a `diff` of the two failure
lists:

```
FAIL test/dishes-slug.test.ts  > preparations carry the method slug and a steps string
FAIL test/dishes-slug.test.ts  > primary category is flagged
FAIL test/dishes-slug.test.ts  > returns at least one variant, ingredient, category, preparation, source, media
FAIL test/search.test.ts        > returns no unpublished dishes
FAIL test/search.test.ts        > returns the families that have dishes behind them
FAIL test/translation-review.test.ts > lists the machine translations with their English source
```

Six failures on the branch, six on the base, the same six. WP-C4 adds
**14 new API contracts, all passing, and zero new failures.** The base
run was done in a separate worktree at `/tmp/wt-base-c4` so the branch
tree was never touched.

The +5 Biome warnings are `noUnusedVariables` / `noUnusedImports` on the
two new `.astro` source pages. Biome parses only the frontmatter, so a
variable used **in the template** looks unused. The base carries the
identical false positive on `lineages.astro` (5 + 3) and
`lineages/[slug].astro` (8 + 2 + 1); the new pages carry the same
classes in the same counts. `biome check --write --unsafe` "fixes"
this by prefixing the identifier with `_` — which then breaks the
template. See the `biome-format-errors-vs-lint-rules` skill.

### The build

```
[build] 16680 page(s) built in 2m 30s
[build] Complete!
EXIT=0
```

Built against the refreshed mock capture (12 threads, 21 claims, 13
sources). Sitemap: 13 source pages, 12 threads, 0 empty threads. The 2
empty threads (`preserved-fish`, `wrapped-leaf`) are absent from the
sitemap, as intended.

### The build validator

```
[validate-build] domain=gustale.com — 101 passed, 1 failed
  ✗ no page contains an unfilled angle-bracket placeholder — 2 page(s):
      dist/dishes/ansungtangmyun/index.html contains the placeholder(s) <ansungtangmyun>
      dist/dishes/chapagetti/index.html contains the placeholder(s) <chapagetti>
```

The one failure is **not a WP-C4 defect**. It is live database data:
two dishes carry an unfilled `<DishName>` placeholder in their media
alt text. See `docs/MEDIA-ALT-TEXT-PLACEHOLDER-PROPOSAL.md` — it is a
proposal, and it needs the owner's `approved-live` because the agent
never writes to the live database.

### axe

```
axe gate: PASSED — 0 violations across 8 pages x 2 viewports.
```

Covering `/history` and `/sources` on both viewports, plus the home
page, a dish page, a place page, `/families` and `/about`.

**axe caught a real bug**: the source card used `background: var(--paper)`
and `--paper` is not a token that exists anywhere in this codebase, so
the card had no background at all and the muted text on it failed
color-contrast at 4.11:1 (26 violations). Fixed to `var(--bg)`.

### The browser walk

Journey 4 is walked by CLICKING, not by grepping the HTML:

```
thread page → a claim → the source title → the source page → the dish it supports
```

Asserted on the built site: 12 thread cards, 9 claims on
`curry-spiced-stew`, 3 Influenced + 3 Resembles, every Resembles dish
carries a reason, the source page shows `1 claim · 1 dish · 1 place`
and its dish link resolves, no console errors, no failed requests.

The script is `scripts/hermes/wp-c4-browser-check.mjs`.

### What the browser pass also needed

Two gaps that had to be closed for the walk to mean anything:

1. **`scripts/serve-dist.mjs`** — a static server with an `/api`
   proxy. A plain `python3 -m http.server` returns 404 for every
   `/api/...` path, so a client-hydrated island renders empty and the
   walk would pass without ever proving the data loads.
2. **`/api/auth/get-session`** in the mock — it was a 404 on every
   page of the site.

### The mock is an honest subset

The refreshed mock capture holds 12 threads, 21 claims, 13 sources (13
sourced claims + 8 explicitly unsourced). The real API returns 21
sources. The 8 that are missing belong to claims outside the 12
captured threads — the mock captures only what the published threads
show. For every source ID both have, the supported-dish count agrees
exactly: **0 mismatches**.

One place slug differs: the real API can derive `/places/goa` from the
broader `geo_entities` table, while the mock's published-place list has
no Goa because Goa has no published dish association. The mock and the
real API agree on all 178 published places. This is a mock coverage
limitation, and it was left that way rather than synthesising a place
row.

### The second bug the gates found

The build validator's source-link check read the thread **index**,
which lists threads and never shows their claims — so the link could
never be there and the check could only ever fail. It now reads a
thread detail page. Without the fix the validator reports 101 passed,
1 failed; with it, the same 101/1 but the remaining failure is the
live-data placeholder rather than the check itself.

## Shipped

- Branch: `feat/wp-c4-history-threads`, based on `87d854b`.
- Commits: `347eda9` (the lane), `21605f7` (screenshots).
- Draft PR: **#294** — https://github.com/consciousclarity/gustale.com/pull/294
- Base: `fix/main-red-2026-11-21`. Mergeable, draft, open.
- D21-6 is **not** absorbed: `git diff --name-only 87d854b HEAD` does
  not list `family-directory.ts`, and #293 is untouched (still 15 files
  at `87d854b`).
- External check-runs: at `21605f7` (the code commit) both Cursor
  agents **passed** — Cursor Security Agent `success`, Cursor Approval
  Agent `success`. The head commit `1646232` touches
  `docs/WP-C4-PLAN.md` only, so it is the same reviewed code; the bots
  have not re-run on it, and the head SHA reports 0 check-runs and 0
  commit statuses. `mergeable_state: clean`.
- **No GitHub Actions runs** — every workflow targets `main` only, so
  "no checks reported" on a stacked lane PR is structural, not a
  failure.
