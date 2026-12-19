# WP-V4 STEP 1 — HOME `/`, AND THE SHARED MASTHEAD AND FOOTER

**The plan, before the code.** One step, one PR, one template per page type.

## WHAT THE SPEC ASKS FOR

`docs/design/PAGES.md` "Home `/`", five sections in this order:

1. **Hero** (two columns ≥ 900 px): kicker "An open atlas of food · ‹n› dishes ·
   every claim sourced"; H1 "Every dish has a place, a path and a *paper
   trail.*"; lede; the big search; a Sabi guide line. Right: a spot illustration
   and the "Dish of the week" card (cover, place, one sourced line with its
   label).
2. **Thread band** (ink ground): one featured thread, its dishes as a dotted
   timeline, a Sabi line, "Follow the thread →".
3. **Start with a dish:** 4 `DishCard`s, "All ‹n› dishes →".
4. **Three ways in:** By place (atlas) · By form (families) · By ingredient —
   cards with a spot illustration each.
5. **Evidence strip:** "Every claim carries one label." + the four labels + Sabi:
   "And when nobody knows yet, I'll say so."

Phone: one column; the menu is a full-screen sheet with search, quick results
and the nav.

All pages share the masthead (Sabi mark + wordmark, Atlas · Dishes · Threads ·
Ingredients · Recipes, search, "Add a dish"), the footer, the tokens and the
components in `COMPONENTS.md`.

## THE DECISIONS, AND WHY

### The home page's CSS moves to `apps/web/src/styles/home.css`

The dish page already did this: its CSS is in `styles/dish-page.css` and its
markup is in `components/DishPageBody.astro`. The home page carries 611 lines
of inline `<style>` with a `home__` prefix, which means **the design guard
cannot see it** — the guard reads the stylesheets it is given, and an inline
`<style>` block in a `.astro` file is not one of them.

So:

- the CSS moves to `apps/web/src/styles/home.css`, imported by the page's
  frontmatter (the same way the dish page's body imports its own);
- the class prefix becomes `home-` (BEM, hyphenated) rather than `home__`, so
  it matches `dp-` and reads as one system. **The old `home__` classes are
  removed, not renamed in place** — the page's markup is rewritten anyway, and
  a half-renamed stylesheet is a stylesheet with two dead halves.

The markup stays in `pages/index.astro`. The home page is ONE page type and
one template; a body component would only exist if a second page rendered it,
and none does. (The dish page has one because the **localised** route renders
it too.)

### The shared masthead IS in scope, and its navigation changes

`PAGES.md` names the shared masthead and the task puts it in scope, so:

- `lib/sections.ts` becomes **Atlas · Dishes · Threads · Ingredients ·
  Recipes** — five, in that order. "Threads" replaces "History" (the same
  destination, `/history`, which lists the threads) and "Families" leaves the
  top level (the home's "By form" card still links to `/families`).
- The masthead gains the **Sabi mark** beside the wordmark, which is what the
  spec asks for and what the logo mark in `SABI.md` §4 describes ("The logo
  carries a small Sabi mark (36 px desktop, 30 px phone) beside the wordmark").
- The phone menu becomes a **full-screen sheet** with search, **quick results**
  and the nav. The current panel is a drawer with search and nav and no quick
  results.

The nav is defined in ONE place, so the masthead, the phone sheet and the
footer all change together and cannot drift.

### The "Dish of the week" card reads a REAL sourced line

The card needs "one sourced line with its label". That is a claim with an
evidence badge, and the record has exactly that shape: `getDishDepth(slug)`
returns `culture[]`, and each row carries `label` (the sentence), `evidence`
(`documented | likely | disputed | unverified`) and `citation`.

So the card shows **one culture row's own sentence** with **that row's own
badge**. It never invents a claim, never attaches a dish-level badge to an
unrelated sentence, and when the depth fetch fails the card says so instead of
showing a line with no source.

### The thread band reads the thread's DISHES, in one request

`listLineages()` returns summaries (a count, some regions, a confidence) — not
the dishes. But `getLineage(slug)` returns `groupedDishes[]`, each group with
its dishes: slug, name, role, relation and confidence, in `sortOrder`. That is
**one request** for the whole timeline, not one per dish.

### THE SPOT ILLUSTRATIONS ARE STAND-INS, AND THAT IS A CONTENT-LANE GAP

`COMPONENTS.md` lists `SpotIllustration` as an approved component, and
`SABI.md` §6 says the illustrations come through the Phase C pipeline — the
**content lane**, after V2. There are no spot illustrations in the repository
yet: `public/assets/` holds `ink-rule.svg` and `sabi-standin.svg` and nothing
else.

So this step builds the **frame** — the `--archival-well` ground, the radius,
the fixed aspect ratio and the "Illustration" caption — and fills it with a
stand-in, the same way the dish page's missing anatomy plate falls back to
`--archival-well`. When the illustrations land, the frame takes them without a
markup change.

### THE FIVE SECTIONS ALWAYS RENDER

"Fixed order, variable depth" (AGENTS.md): a section never disappears. The
current home page **omits** a section when its data is missing, which is the
opposite rule and is how a section silently disappears from a reader's view of
the site. Every one of the five renders, and a section whose data is missing
shows its empty state.

### THE LCP STAYS A DISH PHOTO

The current page deliberately gives the first dish cover
`loading="eager" fetchpriority="high"`, because the LCP element is measured
and the criterion is that **when** the LCP is an image it is a dish photo — not
the hero map, not a placeholder. The new hero's "Dish of the week" cover is a
dish photo and sits high in the document, so it takes that role; the spot
illustration is an inline SVG and is not an LCP image candidate.

## THE FILES

| File | What |
|---|---|
| `apps/web/src/styles/home.css` | **new** — the home page's stylesheet, `home-` prefix |
| `apps/web/src/pages/index.astro` | rewritten: the five sections, the new data model |
| `apps/web/src/lib/homePageModel.ts` | **new** — the build-time data model, like `dishPageModel.ts` |
| `apps/web/src/lib/homeStrings.ts` | **new** — the home page's interface strings (Sabi's lines live here) |
| `apps/web/src/lib/sections.ts` | the five nav sections |
| `apps/web/src/components/Nav.astro` | the Sabi mark, the full-screen phone sheet, quick results |
| `apps/web/src/layouts/Layout.astro` | the shared footer, for the new nav |
| `scripts/design/check-design-css.mjs` | **extended** to cover `home.css` and the new files |

## THE RISKS, RANKED

1. **A wrong claim on the front door.** The "Dish of the week" card pairs a
   sentence with a badge. If the sentence and the badge come from different
   rows, or the badge is a dish-level tier, the front door makes a claim the
   record does not make. Mitigated by reading one row's `label` and one row's
   `evidence` — the same row — and by a test that asserts it.
2. **An LCP regression.** The first dish photo must stay eager and
   high-priority, and must be a dish photo. Measured, not assumed.
3. **A section disappearing.** Every one of the five renders.
4. **The a11y gate.** The section shells carry `id` on the H2 and
   `aria-labelledby` on the `<section>`; the phone sheet is a dialog with
   focus handling; quick results are announced.
5. **The guard's blind spot.** Extended in the same PR, with the new
   stylesheet and files in its list.
6. **Nav drift.** The desktop masthead, the phone sheet and the footer all
   read `siteSections()`, so they cannot disagree.

## THE VERIFICATION

`pnpm verify:pr` · `node scripts/design/check-design-css.mjs` ·
`pnpm a11y:gate` against the mock API · 390 px, 1440 px and 320 px
screenshots of `/`, including the phone menu sheet, inspected visually before
pushing.

---

## WHAT THE BUILD CHANGED FROM THE PLAN

Four things the plan could not have known, and the reason each one moved.

**1. The phone sheet had to stop being a two-mode drawer.** The plan
said "the menu is a full-screen sheet with search, quick results and
the nav" — which is `PAGES.md`'s own sentence. The sheet was a drawer
with two modes, SEARCH or MENU, and the menu button opened the MENU,
which **hid the search**. So the sheet a reader opened by tapping the
menu button had no search in it. The sheet is now one mode with all
three things in it.

**2. The native name is the site's rule, not a new one.** The plan
said the card shows the dish's native name. The record's `names[]`
holds **one name per language** — every translation — and marks them
all `kind: "endonym"`, so "the first endonym" is a translation
presented as an endonym. The first draft of this step put the ARABIC
name under a GREEK dish. The model now calls `lib/dishFacts.ts`'s
`ownLanguageName()`, which is the rule the dish page already uses:
the dish's own language, in that language's own script.

**3. The sections needed the site's own `.wrap`.** The plan had the
five sections in place; it did not say each one carries a `.wrap`.
Without it the content ran edge to edge, and the "All ‹n› dishes →"
link ended 60 px past the gutter. The dish page's sections each carry
one, and the home's do too now.

**4. The gate asserted the old home.** `apps/web/scripts/validate-build.mjs`
pinned the six-section nav and the V1 classes
(`home__dish-card`, `home__thread-card`, `home__chip`). Those
contracts were rewritten to the new one — keeping each check's
point — and the PR body has the full table of what moved and why.
