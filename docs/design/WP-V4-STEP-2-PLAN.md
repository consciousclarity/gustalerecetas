# WP-V4 STEP 2 — THE DISHES LIST `/dishes`

**The plan, before the code.** One step, one PR, cut from `origin/main`
after PR #541 (the home page and the masthead) was merged — merge
commit `9c86914e`.

## THE OWNER'S DECISIONS (2026-12-19)

1. **Extend `apps/api/src/routes/dishes.ts` and the mock in this PR.**
   Add `dish_names` matching (endonym / exonym / romanization) to `q`,
   and add `sort=name_asc|updated_desc` (default `name_asc`, **never**
   `view_count DESC`). API Vitest coverage for both.
2. **"Course" maps to the categories vocabulary** (`kind = 'course'`),
   passed through the existing `category` param.
3. **No N+1 detail fetches.** The `/api/dishes` list payload returns the
   primary place's **evidence status**, and the card shows the place
   only when it is Documented or Likely — omitted otherwise.

---

## WHAT THE RESEARCH FOUND — AND WHERE IT CORRECTED THE DECISIONS

The decisions were right in direction. Two of them needed a correction
of FACT, found by reading the live database (read-only) and the schema.

### THE COURSE VOCABULARY IS `course-group`, NOT `course`

`categories.kind` is a four-value convention
(`packages/db/src/schema/index.ts`), and `course` is not one of them:

```
dish-type | cuisine | family | course-group
```

The live database (read-only, 2026-12-19) confirms it:

```
course-group|11   cuisine|36   dish-type|28   family|77
```

**And the eleven `course-group` categories are exactly the courses** —
`mains`, `soups-broths`, `breads-doughs`, `noodles-pasta`,
`small-plates-sides`, `street-foods-snacks`, `sweets-desserts`,
`preserves-condiments`, `rice-grains`, `drinks`, `techniques-bases`.

So the decision's intent is exactly right and its spelling was off by
one word: **the course vocabulary is `kind = 'course-group'`**, and the
filter passes those category slugs through the existing `category`
param, unchanged.

### BUT NO PUBLISHED DISH CARRIES A COURSE — SO THE FILTER WOULD BE EMPTY

This is the finding that changes the step:

```
the join rows by family_class:  FORM 620 | CONTENT TYPE 519 | COURSE 264 | CUISINE 32
the published dishes with a COURSE:  (none)
by dish status:  COURSE → archived 17, draft 247     FORM → published 75, draft 530
```

The COURSE assignments exist — 264 rows — but every one of them is on
a **draft or archived** dish. **Not one of the 100 published dishes
carries a course.** The `dish_place_associations` and `dish_dish_families`
tables are populated on the draft pipeline, and the published set came
through a different path.

**So a "Course" filter over the published catalogue returns an empty
list for every one of the eleven courses.** The filter would ship
working-but-useless: a reader picks "Mains" and gets nothing, and the
page cannot say why, because "no published dish has a course yet" is a
statement about the pipeline, not about food.

**The step therefore renders the Course filter from the live
vocabulary, and says so when it is empty.** The honest behaviour for a
filter whose value set is empty is a filter that says so, not a filter
that silently returns nothing.

### THE PLACE'S EVIDENCE IS `dish_place_associations`, AND IT IS ALMOST ALL `unevidenced`

The live data for the published dishes' place associations:

```
unevidenced | published | unreviewed | 190
unevidenced | published | in_review   |  5
evidenced   | published | accepted    |  3
unevidenced | withdrawn  | unreviewed |  2
```

**195 of 198 are `unevidenced`.** The rule "show the place only when
it is Documented or Likely" would therefore hide the place on **almost
every card** — 3 dishes would keep it.

That is the rule the design asks for, and the rule is right (a place
claim with no source is not a fact the site should print). But the
consequence has to be a **visible design state**, not a card that
looks broken.

**And there is a second, better source of the place's evidence: the
dish's OWN `origin_geo_id`.** The list payload already carries
`originGeoId` and `originName`. The question is whether the dish's
own origin carries an evidence status — because that is the claim the
card is printing ("this dish comes from Greece"), not an association.

### THE API'S `q` AND THE MOCK'S `q` ARE BOTH MISSING THE NAMES

The API's `q` is `canonicalName`, `shortDescription`, `slug`. The
mock's is `canonicalName`, `shortDescription`, `slug`, `originName`,
`familyName`, `familySlug`. **Neither searches `dish_names`.**

And the mock has **no `dish_names` data at all** — no endonym, no
exonym, no romanization. So the mock cannot merely "also search the
names"; it must be **given** them, or the mock's `q` and the API's `q`
would behave differently and every local test would be testing a
different search than production.

---

## THE SHAPE OF THE STEP

### 1. THE API (`apps/api/src/routes/dishes.ts`)

- **`q`** gains `dish_names` matching: a dish matches when any of its
  names matches — `dish_names.name`, for the endonym, the exonym and
  the romanization. The match is on the NAME, in whatever script it is
  written, so "비빔밥" finds the dish.
- **`sort`** gains `name_asc` (default) and `updated_desc`. The
  popularity order (`view_count DESC`) is **removed from the default
  path** — the spec forbids popularity as a sort, and a default the
  spec forbids is still a default the reader gets.
- **The list payload** gains the primary place's **evidence status**,
  so the web never has to fetch a detail per card.
- **`/api/categories`** gains `kind` in its projection, because the
  Course filter needs to ask which categories are courses.

### 2. THE MOCK (`apps/web/scripts/mock-api.mjs`)

The mock must mirror the API **exactly**, or the local build tests a
different product than production does:

- the `q` haystack gains the names,
- `sort` is honoured,
- the list payload carries the place's evidence status,
- `/api/categories` carries `kind`.

**And the mock needs `dish_names` data.** The committed capture
(`mock-api-data.json`) has no names. The mock therefore reads a
**name fixture** — a small committed file of dish → names, with
script and kind — so the search has something real to find and the
test is deterministic.

### 3. THE WEB (`apps/web`)

- **`lib/dishesBrowseModel.ts`** — the model: fetch the catalogue,
  filter, sort, slice for the page's query.
- **`pages/dishes/index.astro`** — the page: H1, lede with the count,
  Sabi's line, the sticky filter bar, the grid, "Load more", the
  crawlable `?page=n` pagination.
- **`styles/dishes.css`** — the stylesheet, tokens only, guarded by
  `scripts/design/check-design-css.mjs`.
- The old `DishExplorer` island and the old `BrowseHeader` usage are
  replaced on this page. **The island is left in place** if other
  pages use it — the recipe and the search pages may — and the step
  only changes what `/dishes` renders.

### 4. THE TESTS

- **API Vitest** (`apps/api/test/dishes-list.test.ts`): `q` finds a
  dish by its endonym / exonym / romanization; `sort=name_asc` is
  alphabetical; `sort=updated_desc` is newest-first; the **default**
  order is `name_asc` and **not** popularity; the list payload
  carries the place's evidence status.
- **Web tests**: the model and the page's contracts, reading the
  mock's **fixture files** — Step 1's rule, because the CI's web-test
  job starts a Postgres and nothing else, so a test that fetches only
  runs on the author's machine.

---

## THE THINGS THAT WILL BE CHECKED BY LOOKING, NOT BY A GATE

From WP-V4 Step 1's lessons, the ones that apply here:

- the **sticky filter bar** must not eat the page's first heading when
  a reader deep-links with `?page=3`;
- the **`row` cards below 900 px** must keep their 44 px touch
  targets;
- the **`-1px` sr-only RTL overflow** the task names — the search
  field's screen-reader label — must be fixed on this page;
- **zero sideways scroll at 320 px** with the filter bar open;
- the **empty-search state** must read as a designed state, not as a
  failure.

---

## WHAT THIS STEP DOES NOT DO

- It does not touch the dish page, the atlas, the thread story, the
  recipes, the ingredient pages or the family pages. Those are V4's
  later steps.
- It does not touch `docs/bundles/**`, `docs/research-pilot-phase5/**`,
  `docs/BUNDLE-RECEIPT-*.md`, `NOT_PUBLISHED_BUNDLES` or
  `scripts/live-declared-changes.txt`.
- It does not write to the live database, the VPS or MinIO.
- It does not merge the PR and does not add `approved-live`.

---

## WHAT THE BUILD CHANGED FROM THE PLAN

**The pagination moved from the query string to the path.** The plan
took "crawlable `?page=n`" at face value, and the build could not
deliver it as written: the site is static HTML served by nginx with
`try_files $uri $uri/index.html =404`, and a query string is not part
of `$uri`, so `/dishes?page=2` and `/dishes` are the SAME BYTES. The
built page showed the same 100 dishes and the same 24 cards whatever
the query string said — which was verified, not assumed.

So the page's number lives in the PATH: `/dishes/page/2/`. Each page
is a real file with its own HTML, so a crawler follows the link and
finds that page's dishes in the markup, and a reader with JavaScript
off finds them too. Five pages, five files, five different lists.

The site's own `lib/filterPages.ts` documents the same division for
the filtered lists — "A path page carries the filtered list in its
HTML, so it works with JavaScript disabled" — and the site's filtered
pages are built with `getStaticPaths`. This step follows the
convention rather than inventing one.

The `?page=n` the design names is still honoured by the API and by
the island's URL state, so the contract is not lost — it is served
from a path, and the reason is recorded here and in DESIGN.md's
decision log.

**The filters became an island, and the page kept the whole
catalogue.** The plan's `?page=n` was going to be a query string
carried through the API. The build found that a static page cannot
vary its HTML by query string at all, so the filters are the
client-side enhancement's work and the page's HTML carries every
dish. The island makes NO request, which is also how the "no N+1"
decision is honoured on the web side: there is no second round of
detail fetches to have an N of.

**The `row` card below 900 px became a CSS decision.** The plan read
PAGES.md's "4 / 3 / `row` cards < 900 px" as three different card
components. The build renders ONE card and lets the width choose its
shape, because the build cannot know the reader's screen: two builds
for one URL would mean two documents for one page.

**The count on a filtered page is the page's count, and it says so.**
The plan said the count is "the number of dishes that match". The
island cannot know that — it sees one page's cards — so it says "1
dish on this page" rather than "1 dish", because the one bread may be
the only bread on this page while more are on page 3.

**The design guard learned to read a `.ts` model.** The plan's model
file has no `<style>` block, so the CSS reader found nothing in it and
the file would have passed without ever being read. The guard now
checks a `.ts` file's raw colours and font families directly, and the
gap is proved with deliberate probes rather than asserted.

**Three fixes the plan did not foresee:**
- The `-1px` sr-only label: the old pattern pushes the hidden box a
  pixel past the content edge in RIGHT-TO-LEFT, so the Arabic page
  scrolled sideways at 320 px. It is `clip-path: inset(50%)` now.
- The touch targets: the selects were 40 px, the button and the sort
  were 24 px, and the page numbers were 24 px — and the page number
  is the one thing on the page a reader taps most.
- The local preview served no `/media`, so every review screenshot
  showed a grid of broken images with the alt text on show. That looks
  like a defect in the page under review and is not one; the preview
  now proxies the media to the live site, read-only.
