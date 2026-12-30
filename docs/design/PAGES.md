# Every page except the dish page

**Status:** approved 2026-12-17 (direction 2). The dish page is in `DISH-PAGE.md`. Sabi's rules are in `SABI.md`.
Renders: `reference/v2-*.jpg`. All pages share the masthead (Sabi mark + wordmark, Atlas · Dishes · Routes ·
Ingredients · Recipes, search, "Add a dish"), the footer, the tokens and the components in `COMPONENTS.md`.
Every page works at 390 px and 1440 px; "‹…›" below means data from the API.

## Home `/`
1. **Hero** (two columns ≥ 900 px): kicker "An open atlas of food · ‹n› dishes · every claim sourced"; H1 "Every dish
   has a place, a path and a *paper trail.*"; lede; the big search; a Sabi guide line. Right: a spot illustration and
   the "Dish of the week" card (cover, place, one sourced line with its label).
2. **Thread band** (ink ground): one featured thread, its dishes as a dotted timeline, a Sabi line, "Follow the thread →".
3. **Start with a dish:** 4 `DishCard`s, "All ‹n› dishes →".
4. **Three ways in:** By place (atlas) · By form (families) · By ingredient — cards with a spot illustration each.
5. **Evidence strip:** "Every claim carries one label." + the four labels + Sabi: "And when nobody knows yet, I'll say so."
Phone: one column; the menu is a full-screen sheet with search, quick results and the nav.

## Dishes `/dishes`
H1, lede with the count, a Sabi line ("Not sure where to start? Try a family, or a place you know."). A sticky filter
bar: search (names, native scripts, also-called, flavor tags), Family · Course · Place, plus a progressive `<details>`
disclosure ("Taste & serving") carrying Flavor · Heat · Temp · Occasion when the catalogue holds Dish Data Spectrum
(0076) data, the live count, sort (A–Z, Recently updated, never popularity). `standard` card grid (4 / 3 / `row` cards
< 900 px). "Load more" plus crawlable `?page=n` (`/dishes/page/<n>/`).

## Atlas `/atlas`
H1 "The atlas", lede ("…at the precision its source gives. An area stays an area."), Sabi line.

**Layout & filters (updated 2026-12-30, #715):**
- **Map-first, full-width flow** at both 1440 px and 390 px (no 900+ px left sidebar burying the map on mobile).
- **One unified horizontal filter bar** directly above the map (matching `/dishes`):
  - Primary row: `Find a place` search input · `Family` select · `Evidence` select · `More filters` disclosure (with a visible chevron) holding `Taste & divergence` and the map layer switches (`Associated areas`, `Venues`, `Recorded movements`).
  - **Every control filters live** as soon as it changes (no split between instant search and a hidden `Apply` button); the underlying `<form method="get">` stays intact for JS-off fallback.
  - **Active filter chips** directly under the bar with one-click `×` removal and a `Clear all` button when any filter is active.
- **The map (MapLibre, etched-paper tint):**
  - Visible `+` / `−` / `Reset view` controls; non-overlapping OSM/CARTO credit; `cooperativeGestures` so scrolling never traps the page.
  - **Hovering** an active country shows a compact tooltip (`‹Country› · ‹n› dishes`).
  - **Clicking** a country navigates to `/atlas/<country>` (e.g. `/atlas/algeria`). On touch devices, first tap shows a preview pill (`Open ‹Country› map →`) so panning never triggers accidental navigation.
  - Clearing a focused Dish Journey resets the map camera back to the world framing.
- **Compact horizontal key** directly beneath the map (visible above the fold), explaining every mark honestly.
- **Journeys through time** (Era Ribbon + Dish Journey Focus Mode) beneath the key.
- **Every place in view listed as text** below the map (server-rendered; JS-off and screen readers reach every place; clicking a country links straight to `/atlas/<country>` and a non-country place links to `/places/<slug>`). The global `Regional variations` list does not appear inside a single-place card.

## Country atlas `/atlas/<country>`
**Canonical route for countries (Option 2B, #715).** Every country with published associations gets its own static page at `/atlas/<country>` (e.g. `/atlas/algeria`, `/atlas/india`). `/places/<country>` 301-redirects to `/atlas/<country>` (`src/lib/redirects.ts`, `targetExists: true`, nginx rules generated from that map). Sub-national regions and historical states remain on `/places/<slug>`.

1. **Header & navigation:** Breadcrumb `Home › Atlas › ‹Country›`, a prominent `← World atlas` link, a quick country switcher, H1 with the country's name and kind kicker, and a Sabi line (e.g. when most associations are Unverified).
2. **Dedicated country map (MapLibre, etched-paper tint):**
   - Auto-fitted to the country's Natural Earth polygon bounding box (`public/data/countries.json`), with the country polygon highlighted in `--association` and neighboring countries muted so the country's shape reads immediately.
   - Visible `+` / `−` / `Reset` controls, `"Skip the map"` link, non-overlapping OSM/CARTO credit, WebGL fallback, and a compact key directly beneath the map.
   - **Marks plotted inside the country:** town/region pins for sub-national provenance, **country-scoped** regional variations only (never the global list), dish journey beats inside the country, and an optional toggle for cross-border recorded movements connected to this country.
   - **Honest country-only precision ("An area stays an area"):** dishes sourced only to the country never get an invented city pin; the country polygon stays shaded and those dishes are labeled clearly in the list below.
3. **Dishes in ‹Country› (server-rendered):**
   - Immediately visible beside/below the map (works with JS off): every dish associated with the country as rows/cards carrying its name, family, evidence label (`lib/evidenceLabel.ts`), and provenance precision (`Town/region` vs `Country only`).
   - When both sub-regional and country-only dishes exist, group or badge them clearly so the reader sees which dishes are pinned to a town and which belong to the country as a whole.
4. **Regional variations in ‹Country›:** only this country's regional variations, or a one-line empty state.
5. **Historic venues here & Routes passing through:** same honest joins as Place (`dish_place_associations` → `dish_venues` and `dish_lineages`), each with its one-line empty state when empty.
6. **Constraints:** Direction 2 tokens only, touch targets ≥ 44 px, zero sideways scroll at 320 px, `pnpm a11y:gate` green, works with JS off.

### WP-V4 Step 3 — the implemented Atlas

What the spec asks for, and where it is. Every row is a contract the tests or the
guard hold, not a claim about the intent.

| The spec | The implementation | Held by |
| --- | --- | --- |
| H1 "The atlas" | `pages/atlas.astro`, `ATLAS_TITLE` | `atlasPageModel.test.ts` |
| Lede "…at the precision its source gives. An area stays an area." | `ATLAS_LEDE` — the spec's clause, word for word | `atlasPageModel.test.ts` |
| A Sabi line | One `SabiNote`: "Not sure where to start? Pick a place you know." — a guide, never a fact | `atlasPageModel.test.ts` |
| Two columns, stacked on a phone | `.atlas-page__columns` — `4fr`/`8fr` above 900 px, one column below | `atlas.css` |
| The rail is first in the reading order | The rail is first in the **DOM**, and no rule reorders it | `atlasPageModel.test.ts` |
| Left: find a place | `input[name=q]` — the name, the local name and the ISO code | `atlasPageModel.test.ts` |
| Left: show associated / venues / recorded movements | Three map switches, owned by the map island — what the map draws is the map's business. Each carries the COUNT of what it turns on, so a switch that turns on nothing says zero | `atlasPageModel.test.ts` |
| Left: family | A `select` of only the families the places carry | `atlasPageModel.test.ts` |
| Left: evidence labels | The site's four, from `lib/evidenceLabel.ts` — one vocabulary | `atlasPageModel.test.ts` |
| Left: the key | Four marks, each saying what it **claims** — the teal area is a centre, not a border | `atlasPageModel.test.ts` |
| Right: the map (MapLibre, etched-paper tint) | `AtlasMapIsland.tsx` — the paper tint, `--bg` under the canvas | `atlas.css` |
| Teal `--association` areas | The `circle` layer in `--association`, 0.18 opacity | `atlasPageModel.test.ts` |
| Ink square venues | A real SQUARE — an ink square added as an image, because a MapLibre `circle` layer cannot draw one. The catalogue carries **no** place of that kind yet, and the key says so | `atlasPageModel.test.ts` |
| Two kinds of pin, only when Documented (owner's decision, 2026-12-30) | `pinKind()` — solid when a source names the town or region, a hollow ring when the sources name only the country | `atlasPageModel.test.ts` |
| A place's mark stands in the place | `pinPoint()` in `lib/placePins.ts` — a country at its label point, a region at its centre (Natural Earth), never at the point of one of its dishes | `placePins.test.ts` |
| "Skip the map" link | First in the map frame, pointing at the list | `atlasPageModel.test.ts` |
| OSM credit | Bottom-right of the frame | `atlasPageModel.test.ts` |
| A WebGL fallback | "The map couldn't load. Every place is listed below it." | `atlasPageModel.test.ts` |
| A place card on selection | `.atlas-card` — the server's, always present with its empty copy | `atlas.astro` |
| **Every place in view listed as text below the map** | `AtlasPlacesList.astro` — every place, server-rendered | `atlasPageModel.test.ts` |
| JS-off and screen readers reach every place | The list is in the HTML; the island only shows and hides rows | `atlasPageModel.test.ts` |
| One request, not one per place | `GET /api/atlas/places` | `atlas-places.test.ts` |
| Zero sideways scroll at 320 px | The 320 px rules; every long value wraps | the screenshot gate |
| Touch targets ≥ 44 px | Every control is `min-height: 44px` | `atlasPageModel.test.ts` |
| Direction 2 tokens only | No raw hex, no raw px font-size, no raw font-family | `check-design-css.mjs` |

**THE LIST'S MEANING.** The site is static: nginx serves `dist/` with `try_files $uri
$uri/index.html =404`, and a query string is not part of `$uri`. So the server cannot know
which places the reader's map viewport holds, and the server renders **every** place of the
page's set. "The places in view" means the places of the current set — and the map's
fallback says so, and it is true.

**THE VENUES ARE ZERO, AND THE PAGE SAYS SO.** The catalogue's places are
countries and regions — there is no place of the kind a VENUE is — so the
venue layer draws nothing today. The switch says **0**, and the key says
"The catalogue carries none yet." A switch that turns on nothing and a
key that promises a mark the reader will never see are both controls that
lie.

**THE MOVEMENTS ARE REAL — AND FOCUS-ON-DEMAND THROUGH TIME.** `GET /api/atlas/connections` gives each
recorded relation between two dishes with BOTH endpoints' coordinates, rendered as muted curved ambient
arcs until a place or arc is selected (avoiding a spaghetti web). Documented single-dish journeys from
`diffusion-graph.json` (`dish_journey_movements` gated by `sourceClass` S1–S7 and `plotted`) are paired
with an **Era Ribbon** (`All eras · Before 1600 · 1600–1850 · 1850–1950 · 1950–present · Undated`) and
a **Dish Journey Focus Mode** (curved terracotta arcs with directional chevrons, numbered beats `1, 2, 3`,
clickable movement inspection, and a synchronized chronological strip that still lists unplotted or undated
beats honestly). A connection whose endpoint has no coordinates is never drawn as a half-line.

**A COUNTRY IS SHADED WHOLE; A REGION IS A CENTRE.** (Owner's decision, 2026-12-23.) A
country-level association is shaded as the whole country, from Natural Earth shapes keyed by
ISO alpha-2 (`public/data/countries.json`, built by `scripts/build-country-shapes.mjs`). Before,
it was a circle on the country's stored coordinate. That coordinate is often the capital
(Jakarta, Beirut, Lima), so the circle read as "this dish comes from the capital".
`geo_entities` carries no polygon for a sub-national region, so a region stays the translucent
circle at its centre. A city stays a point. The key says "A country is shaded whole; a smaller
region is drawn at its centre, so its area is approximate." A country with no shape in the file
falls back to the circle.

## Route `/routes/<slug>` — the scroll story
**Name (2026-12-24):** the section is **Routes** in the menu, the page title and the address. It used to be
"Threads" in the menu, "History & connections" on the page and `/history` in the address — three names for one place.
`/history/*` and `/lineages/*` 301 to `/routes/*` (`lib/redirects.ts`). "Route" fits the atlas: a dish idea travels
along a route between places. Internal names (`thread.css`, `ThreadGlance`, `lineage` in the API) stay as they are.

Header: kicker "Route · ‹n› dishes · ‹label›", H1, the definition, a Sabi line, and the note "A route records a
shared idea… a resemblance never becomes an arrow." Body ≥ 1200 px: a **sticky map** (7fr) and the **steps** (5fr). As
a step enters the viewport its point grows, the others become outlined circles, and Sabi flies to it. Lines only
for recorded movements. Between two steps with no source linking them, Sabi says so. "Skip the story, show the list"
link above. Then **"The route at a glance"**: small multiples, one mini map per dish, same scale and key.
< 1200 px: steps stacked, each with a static locator; no scroll-driven map. Reduced motion: no flying, no camera moves.

### WP-V4 Step 4 — the implemented Thread

What the spec asks for, and where it is. Every row is a contract the tests or the
guard hold, not a claim about the intent.

| The spec | The implementation | Held by |
| --- | --- | --- |
| Kicker "Thread · ‹n› dishes · ‹label›" | `thread-head__kicker` — the count is the number of STEPS, the label is the thread's own evidence, read through `lib/evidenceLabel.ts` | `threadStrings.test.ts` |
| H1 | The thread's own name | `validate-build.mjs` |
| The definition | The thread's own `shortDescription` — the record's words | `validate-build.mjs` |
| A Sabi line | One `SabiNote`: "I'll walk you through the thread. Where no source links two places, I won't draw a line." — a guide and a promise, never a fact | `threadStrings.test.ts` |
| The note "A thread records a shared idea… a resemblance never becomes an arrow." | `THREAD_SHARED_IDEA_NOTE` — the page's own voice, because it is a statement about what the page SHOWS, not a fact about a dish | `threadStrings.test.ts` |
| "Skip the story, show the list" link above | A real LINK to `#thread-list`, so it works with JavaScript off and the keyboard reaches it first | `validate-build.mjs` |
| Body ≥ 1200 px: a sticky map (7fr) and the steps (5fr) | `.thread-story` — `7fr`/`5fr` at 1200 px, one column below. The sticky rule is on the MAP's own wrapper, not on the page's grid | `thread.css` |
| A sticky map | `position: sticky` on `.thread-story__map` — the map's wrapper holds ONE thing, so it is not a grid | `thread.css` |
| The steps | One per dish, in the editorial order — the number, the name, the place, the relation, the evidence, the claims and the sources | `thread-story.test.ts` |
| As a step enters the viewport its point grows | `ThreadStoryObserver.tsx` — an `IntersectionObserver` over the steps, and the map is told through a `setFeatureState` | `threadStoryModel.test.ts` |
| The others become outlined circles, NEVER by opacity | ONE layer, and the PAINT reads the feature state: the inactive mark is the paper with an ink ring, the active mark is the accent with a paper ring. A faded mark is a mark the reader cannot see; an outlined circle is still a circle | `threadStrings.test.ts` |
| Sabi flies to it | The observer dispatches `thread:step-active` and the map follows. **It never rebuilds the map**, so the reader keeps their pan and zoom | `threadStoryModel.test.ts` |
| Lines only for recorded movements | `threadLines()` returns a line ONLY for a connection whose status is `recorded` — and only between two steps that both carry a point | `threadStoryModel.test.ts` |
| Between two steps with no source linking them, Sabi says so | Every NEIGHBOURING pair has an entry, whatever the record says, and the gap line says so in words — in the HTML, so it works with JavaScript off | `thread-story.test.ts` |
| "The thread at a glance": small multiples, one mini map per dish | `ThreadGlance.astro` — one SVG per dish, STATIC, so it works with JavaScript off and eight MapLibre instances do not exist | `threadStoryModel.test.ts` |
| Same scale and key | ONE frame, computed from every located step, and every miniature is a view into THAT frame. A miniature with its own bounds would make eight dishes look like eight different scales | `threadStoryModel.test.ts` |
| < 1200 px: steps stacked, each with a static locator | One column below 1200 px, and the step's place is in the card. There is NO scroll-driven map at that width | `thread.css` |
| Reduced motion: no flying, no camera moves | The map never moves the camera — the active step is a feature-state change, not a flight — and the stylesheet carries the promise too | `thread.css` |
| Works with JavaScript off | Every step, every dish, every place, every gap line and every recorded movement is SERVER-RENDERED. The map island ADDS a picture to a page that already works | `validate-build.mjs` |
| Zero sideways scroll at 320 px | Every long value wraps; `minmax(0, 1fr)` and `min-width: 0` on the grid items | the screenshot gate |
| Touch targets ≥ 44 px | Every control is `min-height: 44px` | the screenshot gate |
| Direction 2 tokens only | No raw hex, no raw px font-size, no raw font-family | `check-design-css.mjs` |
| The map's colours are the tokens' values | A MapLibre paint property cannot be `var()`, so the island carries the literals — and a test reads `tokens.json` and asserts they match | `threadStrings.test.ts` |
| Sabi only guides and admits unknowns | Every Sabi line: ≤ 25 words, first person, no digit, no exclamation. A digit is a fact, and Sabi states no facts | `threadStrings.test.ts` |

**THE STEPS ARE THE DISHES, NOT THE CLAIMS.** A claim is a dated, sourced chapter, and a
dish can have six of them (six claims are all about Laksa) or none at all. The story walks
the PLACES — one step per dish, in the editorial order — and the claims hang off the place
they happened in.

**THE POINT IS THE DISH'S OWN.** `dishes.origin_location` is the dish's geometry. It is NOT
`geo_entities.centroid`: that column is NULL for every one of the 3,892 places in the live
database, while 40 of the 50 dishes in a thread carry an `origin_location`. A step's point
comes from the dish, and the place's NAME comes from the geo entity.

**A PLACE'S NAME IS NOT PROOF OF A POINT.** A step whose dish names a place but carries no
coordinate says `named_only`, and the page says so rather than guessing a point for it. A
place the reader can read but not point at is an honest thing to show.

**A LINE MEANS A RECORDED MOVEMENT, AND NOTHING ELSE GETS A LINE.** Not the thread's own
membership edge — a dish's "Influenced"/"Resembles" says nothing about whether a movement
ran between two STEPS. Not a role name. Not proximity, and not adjacency: two steps next to
each other on the page are not thereby connected. What counts is a SOURCED relation between
the two dishes. `dish_relations` has no source column, so the source is looked for where the
evidence lives, on the two dishes — the same expression the atlas's connections route uses,
so the two agree. A pair with no sourced relation is `no_recorded_movement`: not a claim
that nothing happened, but the honest statement that the record carries none.

**THE RECORD CARRIES VERY FEW OF THEM, AND THE PAGE SAYS SO.** In the shipped capture, the
`curry-spiced-stew` thread has EIGHT steps and exactly ONE sourced relation between two of
them — Laksa and Tom Yum, which are steps 7 and 8, and so neighbours. So the map draws one
line, and the six other neighbouring pairs each say, in words, that nothing in the record
links them. That is the page's promise made visible: a thread records a shared idea, and a
resemblance never becomes an arrow.

**MAPLIBRE DOES NOT SUPPORT `feature-state` IN A LAYER FILTER.** The style-spec says so
outright, and the map says it at runtime:

    layers.outline.filter: "feature-state" data expressions are not
    supported with filters.

And the failure is SILENT from the reader's side: the layers are NOT created, the map draws
its basemap, and the reader sees a map with identical pins and no active step — while a test
that COUNTS marks passes, because the marks are there. So the active flag lives in the
PAINT, where the style-spec does support it:

    "circle-radius": ["case", ["boolean", ["feature-state", "active"], false], 11, 6]

One layer, one feature, and the paint reads the state. `threadStrings.test.ts` pins the
rule — no filter may read the feature state, and there is exactly ONE circle layer.

**THE TWO ISLANDS MOUNT AT DIFFERENT TIMES, SO THE MAP READS THE READER'S POSITION.**
The observer is `client:load` and the map is `client:visible`, so the observer's FIRST event
fires before the map exists and the map never hears it. A map that only listens for the
event therefore starts with NO active step. So the map READS the active step from the DOM
(`.thread-step--active`, the observer's own record of where the reader is) when it becomes
ready, and again shortly after — and then follows the events.

**THE STEP ORDER IS THE EDGES' ORDER, NOT THE GROUPS' ORDER.** The API's steps are the
`dish_lineages` EDGES, ordered by `sortOrder DESC, canonicalName` — across every role. The
capture's GROUPS are those same edges bucketed BY ROLE, so flattening the groups in group
order gives a DIFFERENT order whenever the roles' sort orders interleave — and they do, for
`curry-spiced-stew`. The two orders mean two different stories: different step numbers, and
a different set of NEIGHBOURING pairs, which is exactly which pairs the page says have no
recorded movement. So the mock sorts the way the API sorts.

**A DISH CANNOT BE TWO STEPS.** `dish_lineages_natural_key` is `UNIQUE (dish_id,
lineage_id)`, so a dish has at most ONE edge to a thread — one step per dish, always, and
the live database holds no duplicate edges.

**THE MOCK'S `map` HAS TWO SHAPES, AND ONLY THE PRODUCTION BUILD HAS THE OTHER ONE.**
`apps/web/scripts/mock-api-data.json` — the committed capture — holds `map` as a FLAT
ARRAY of dish records. `apps/web/scripts/live-snapshot.json` — the snapshot the production
image build reads — holds `map` in the API's shape: an OBJECT with the dish list under
`dishes`. So a reader that reads `DATA.map` as an array works perfectly against the
capture (which is what every LOCAL build and every local screenshot uses) and finds NOTHING
against the snapshot (which is what the PRODUCTION build uses).

The thread story's step points were read that way, so the production build found no points,
every step claimed to have no coordinate, the small multiples section was empty, and the
build gate failed with *"the thread page carries no small multiples"* — a failure that
appears ONLY in the production build, and only after the page had been reviewed and merged.

So `DATA.map` is read in exactly ONE place — `MAP`, at the top of `mock-api.mjs` — and
everything else reads `MAP`. `mockDataShapes.test.ts` pins that: no other read of
`DATA.map` may exist, and the normalisation must accept both shapes.

**AND THE GATE WAS SHOWN TO FAIL BEFORE THE FIX WAS BELIEVED.** The build was run with the
fix reverted and the snapshot in place, and it failed with the exact production message.
A gate that has never been seen to fail is a gate whose passing means nothing.

## Search `/search?q=`
The query in a large field, result-type chips with counts (All · Dishes · Ingredients · Places · Routes · Families),
grouped results with the match highlighted (`--accent-soft`). An empty group gets a Sabi suggestion.

When no result fits the word (`outcome` is `weak` or `none` in `/api/search`), the page and the header's search show one
box above the similar names: "“‹word›” is not in the atlas yet." with the button "Ask for this dish". It says "Saved" only
when the server saved it. Finished searches are counted per word, language and day, with nothing about the reader; one
sentence under the field says so. The admin sees the list at `/admin/wanted`.

## Ingredient `/ingredients/<slug>`
Breadcrumb, kicker, H1, other names in their scripts, intro, a fact list (category, in ‹n› dishes, families), a
botanical plate (archival ink, no text). "Dishes with ‹ingredient›" card grid. "How it travelled": the ingredient's
journey chapters, or Sabi's gap line with "Add a source".

## Family `/family/<slug>`
H1, the definition and the fixed sentence "A family groups dishes by what they are. It says nothing about where they
came from." Sabi: "Looking for history? Families don't carry any. Follow a thread instead." Card grid, then related
families and threads as chips.

## Place `/places/<slug>`
Non-country places (sub-national regions, cities, historical states with dates); country slugs 301-redirect to `/atlas/<country>` (#715). H1 with its kind (region, historical state with dates), a map at the source's precision, a Sabi line when most associations are Unverified. Dishes as rows with their evidence label; historic venues here; routes passing through.

### WP-V4 Step 5 — the implemented Search, Ingredient, Family and Place

What the spec asks for, and where it is. Every row is a contract the tests or the
guard hold, not a claim about the intent.

**THE FAMILY ROUTE IS THE PLURAL ONE.** The spec names `/family/<slug>`, and the
site's canonical route is `/families/<slug>` — the families index links to it and the
plural matches the directory. So the PLURAL is the page and the singular REDIRECTS to
it (`src/lib/redirects.ts`, `targetExists: true`, and the nginx rules generated from
that map). The redirect was HELD until this step, because a 301 to a 404 is worse than
no redirect at all — and there was no plural detail page to point at.

| The spec | The implementation | Held by |
| --- | --- | --- |
| **SEARCH** | | |
| The query in a large field | `search.astro` — a plain `GET` form, so it works with JavaScript off | `validate-build.mjs` |
| Result-type chips with counts (All · Dishes · Ingredients · Places · Routes · Families) | `SearchResultsIsland.tsx` — the order is `SEARCH_GROUP_ORDER`, and a chip's count is the API's `total`, never an invented one | `entityModel.test.ts` |
| Grouped results | One `SearchGroupBlock` per group, each with its own heading and count | `entityModel.test.ts` |
| The match highlighted (`--accent-soft`) | `entityStrings.ts` — the matched text is a `<mark>`, and the mark carries the token | `check-design-css.mjs` |
| An empty group gets a Sabi suggestion | `SEARCH_GROUP_EMPTY` — one line per group, because "no threads" and "no places" are different gaps | `entityModel.test.ts` |
| **THE SEARCH RESULTS ARE THE ISLAND'S WORK, AND THAT IS THE BUILD'S FACT.** The site is static: nginx serves `dist/` with `try_files`, and a query string is not part of the file path — so `/search?q=x` and `/search` are the SAME BYTES. The island therefore reads the query from the BROWSER'S url, not from the page's frontmatter | `SearchResultsIsland.tsx` — `urlParam()` | the axe gate |
| The no-JS reader is told the truth | `SEARCH_NO_JS` says the grouped results need JavaScript, points at the field (which works) and at the five directories (which always do). The old version rendered six filter links with an EMPTY query — `/search?q=&type=dish`, six times, every one a dead end | `entityModel.test.ts` |
| **INGREDIENT** | | |
| Breadcrumb | `Breadcrumbs.astro` — `Home › Ingredients › ‹name›` | `validate-build.mjs` |
| Kicker | `ingredientKicker()` — the category and the dish count are the RECORD's facts, so they are written where the facts are | `entityModel.test.ts` |
| H1 | The ingredient's own name | `validate-build.mjs` |
| Other names in their scripts | The ingredient's other names, each in its own script, with the script's own direction | `ingredients/[slug].astro` |
| Intro | The record's own words | `ingredients/[slug].astro` |
| A fact list (category, in ‹n› dishes, families) | `INGREDIENT_FACT_CATEGORY`, `INGREDIENT_FACT_DISHES`, `INGREDIENT_FACT_FAMILIES` — three facts, and a family the record does not carry says "No evidence" | `entityModel.test.ts` |
| A botanical plate (archival ink, no text) | A `figure` with the archival frame and `aria-hidden` — a SILENT stand-in until a plate exists. It carries no caption, because a caption would claim a plate has been found | `ingredients/[slug].astro` |
| "Dishes with ‹ingredient›" card grid | `DishCard` in a `standard` grid, the heading from `ingredientDishesHeading()` | `validate-build.mjs` |
| "How it travelled": the ingredient's journey chapters | The journey chapters of the DISHES that carry the ingredient, each naming the dish whose journey it is, with its evidence label. The ingredient has no journey of its own, and the page does not pretend it has | `ingredients/[slug].astro` |
| Or Sabi's gap line with "Add a source" | `INGREDIENT_SABI_NO_JOURNEY` and `INGREDIENT_ADD_SOURCE` — the gap names what is missing and asks for it | `entityModel.test.ts` |
| **FAMILY** | | |
| H1 | The family's own name | `validate-build.mjs` |
| The definition | The taxonomy endpoint's own `definition` — the record's words | `families/[slug].astro` |
| The fixed sentence "A family groups dishes by what they are. It says nothing about where they came from." | `FAMILY_FIXED_SENTENCE` — the spec's words, word for word. It is the PAGE's voice, because it is a statement about what the page SHOWS | `entityModel.test.ts` |
| Sabi: "Looking for history? Families don't carry any. Follow a thread instead." | `FAMILY_SABI_NO_HISTORY` — the spec's words, word for word | `entityModel.test.ts` |
| The page says WHICH dimension it is showing | The taxonomy slug resolves against all five dimensions, so the page names it — "Food family", "Preparation technique", "Culinary course". A reader who cannot tell a food form from a preparation method is reading a number without a meaning | `families/[slug].astro` |
| Card grid | `DishCard` in a `standard` grid | `validate-build.mjs` |
| Then related families and threads as chips | Both come from the record's own vocabulary: `GET /api/lineages`, whose `relatedFamilies` names the families a THREAD connects. The page's threads are the threads that NAME this family; the related families are the OTHER families those same threads name | `entityModel.test.ts`, `validate-build.mjs` |
| The canonical route | `/families/<slug>` is the page; `/family/<slug>` is a generated 301 to it | `redirects.test.ts`, `validate-build.mjs` |
| **PLACE** | | |
| H1 with its kind (country, region, historical state with dates) | `placeKindLabel()` — the kind comes from the record's `entity_type`, and a historical state carries the `dissolved` date. A place still in existence says so; it does not print a date it does not have | `places/[slug].astro` |
| A map at the source's precision | `PlaceMapIsland.tsx` — the place's OWN point, and only that. A dish's origin is the DISH's claim; the place page does not borrow one to stand in for the place's position | `entityModel.test.ts` |
| "Skip the map" | A real link, first in the map frame, pointing at the dish list | `axe-accessibility-gate.mjs` |
| The OSM credit | `PLACE_MAP_CREDIT`, bottom-right of the frame | `entityModel.test.ts` |
| A WebGL fallback | `PLACE_MAP_FALLBACK` — "The map couldn't load. Every place is listed below it." | `entityModel.test.ts` |
| `cooperativeGestures` | The map's own gesture handling — the reader can scroll the page past the map | `PlaceMapIsland.tsx` |
| A Sabi line when most associations are Unverified | `PLACE_SABI_MOST_UNVERIFIED` — and the page computes "most" from the record's counts, rather than asserting it | `entityModel.test.ts` |
| Dishes as rows with their evidence label | One row per dish, with the site's four labels from `lib/evidenceLabel.ts` — one vocabulary | `evidenceLabel.ts` |
| Historic venues here | The venues of the place's ASSOCIATED DISHES, joined through `dish_place_associations`. A text match on the venue's own `place_label` was tried and REJECTED: the label holds a street address, and only 4 of the 23 published venues have one that begins with a `geo_entities` name | `apps/api/test/places.test.ts` |
| Threads passing through | The threads of the place's dishes, joined through the dish-to-thread table — the API's own join, and the mock mirrors it | `places.test.ts`, `validate-build.mjs` |
| **ALL FOUR** | | |
| Server-rendered HTML (works with JavaScript off) | The place page's dishes, evidence, venues and threads are in the HTML; the ingredient's cards and journey chapters are in the HTML; the family's grid and chips are in the HTML. The SEARCH results are the island's work, and the no-JS block says so | the screenshot gate — the JS-off capture |
| Zero sideways scroll at 320 px | Every long value wraps; `minmax(min(20rem, 100%), 1fr)` on the search results grid | the screenshot gate |
| Touch targets ≥ 44 px | Every control is `min-height: 44px` — including the breadcrumb link, which was 28 × 15 | the screenshot gate |
| Direction 2 tokens only | No raw hex, no raw px font-size, no raw font-family. The map's paint carries the TOKENS' values, because a MapLibre paint property cannot be `var()` | `check-design-css.mjs`, `entityModel.test.ts` |
| Sabi guides and admits unknowns, never states facts | One `SabiNote` per region, and every empty state says what is missing | `entityModel.test.ts` |
| The map's colours are the tokens' values | `PLACE_MAP_ACCENT` / `_INK` / `_BG` are pinned against `tokens.json` — the same rule the atlas map obeys | `entityModel.test.ts` |

**THE VENUES BELONG TO THE PLACE THROUGH THE DISH.** A venue is a row on a dish, and
the dish is associated with the place. The join is `dish_place_associations` →
`dish_venues`, and it is the record's own link. The text match on `place_label` was
tried and rejected: `dish_venues.place_label` holds a street address ("12 quai du Port,
13002 Marseille"), and only four of the twenty-three published venues have a label that
begins with a `geo_entities` name. A label match would have shown four venues and
silently hidden nineteen — and the page would have claimed a place carries no venues when
it carries nine.

**THE THREADS ARE THE SOURCE, NOT THE DISHES.** Both the family page's threads and
the place page's threads were first read from each dish's JOURNEY — a dish's own
chapters — and both came out EMPTY on every page. The reason is the same in each
case: a thread can belong to a dish whose chapters have not been written up yet, and
most dishes in the capture have none. The record's own link is the `dish_lineages`
JOIN — the dish-to-thread table — and the API reads the place page's threads from
there. The family page reads the same relationship from the other end: a THREAD that
names the family in its `relatedFamilies` passes through it. Live, the dumpling
family's two threads are `filled-dough` and `stuffed-pasta`, and BOTH name
"dumpling".

**A FAMILY IS NOT RELATED TO ITSELF, AND THE RELATED FAMILIES ARE NOT THE DISHES'
FAMILIES.** A dish carries exactly ONE canonical family row, so deriving the related
families from the dishes' other taxonomy rows is EMPTY BY CONSTRUCTION — the only
family a dumpling-family dish has is the dumpling family. The first implementation
did that, and every family page rendered no chips at all while no test failed: an
empty array is a valid answer to "which families are related".

**THE FAMILY PAGES COME FROM TWO SOURCES, UNIONED.** The canonical source is the
CATALOGUE (`buildFamilyDirectory` over `listAllDishes`) — the vocabulary the site's own
families index displays. The legacy source is `/api/categories`, and it is not
redundant: it carries the families with no canonical dish relation, and the CI
pagination fixture family (`late-page-family`), which the mock deliberately keeps off
the dish list's first page so the offset paging is exercised. The canonical source wins
a collision, and a missing `/api/categories` route leaves the canonical directory
intact.

**THE SR-ONLY BOXES NO LONGER CARRY A NEGATIVE MARGIN.** The classic trick pulls a
1 px box's edges over its own bounds, and in RIGHT-TO-LEFT that pushed the box a pixel
past the content edge and the DOCUMENT sideways. `clip-path: inset(50%)` hides the box
just as completely. This step fixed the four that were left: the global search's label
and status, the browse filter's sr-only, the field guide's practice announcement and the
diffusion map's hidden box.


## Recipes `/recipes` and a recipe page — herb-green theme only here
**Hub:** H1 "Cook it", lede, Sabi ("I can't cook, I'm a bird. So every recipe says so until a person has made it and
confirmed it."), filters (dish family, time, "easy to source where I live"), cards with "Not yet cooked by Gustale ·
needs review", and a "Have you cooked one?" card.
**Recipe:** title, one-line description, the review label and "Built from ‹n› sources", serves / prep / cooking. A
sticky ingredient list with a servings stepper and each ingredient's **sourcing rating for the reader's country**
(Easy · Moderate · Hard · Unknown). Method steps: done steps struck through in `--sub`, **the current step
highlighted with "Now" and its key quantity in bold**, a timer button where a step waits. Sources at the end.

## About and evidence `/about`, `/about/evidence`
"An atlas that shows its working." Sabi's portrait and introduction. The four evidence labels, the three
relationships, "What Sabi will and won't say", open data.

## Add a dish `/contribute`, `/dishes/new`
Left (sticky): H1, lede, Sabi on moderation ("Your dish waits for a moderator before it goes live…"), the three steps.
Right: the form — dish name, its own name (own script), where it belongs, **one source (not Wikipedia)**, what it is —
and "Send for review". No account needed to browse; one is needed to send.

## 404
A large Sabi, H1 "This page isn't on the map.", Sabi: "I flew too far. Let's go back to somewhere we know.", search,
links home / all dishes / the atlas.
