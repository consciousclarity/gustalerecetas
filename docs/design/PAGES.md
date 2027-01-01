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
Phone: one column; the menu is a full-screen sheet with search and the nav (no quick results: removed 2027-01-01, they only took up space).

## Dishes `/dishes`
H1, lede with the count, a Sabi line ("Not sure where to start? Try a family, or a place you know."). A sticky filter
bar: search (names, native scripts, also-called, flavor tags), Family · Course · Place, plus a progressive `<details>`
disclosure ("Taste & serving") carrying Flavor · Heat · Temp · Occasion when the catalogue holds Dish Data Spectrum
(0076) data, the live count, sort (A–Z, Recently updated, never popularity). `standard` card grid (4 / 3 / `row` cards
< 900 px). "Load more" plus crawlable `?page=n` (`/dishes/page/<n>/`).

## Atlas `/atlas`
**One map, one instruction** (owner's decision, 2026-12-31). H1 "The atlas", lede "Choose a country to see its dishes.",
one Sabi line. Then one row of controls, the map with a panel beside it, and a key of two lines. Nothing else.

- **Two views, one switch:** "Dishes by country" and "A dish through time".
- **Controls, by country:** one search field that finds countries, regions and dishes; "Type of dish" (the family); "Clear"
  when either is in use. Everything acts at once, there is no "Apply".
- **The map:** a country with dishes is shaded, darker with more dishes, and a number says how many. A country's dishes
  include those of its regions. Choosing one zooms in and opens the panel; the reader stays on the map. A country opened
  shows a solid pin for each town or region a source names.
- **The panel:** beside the map from 900 px, under it on a phone. The country's dishes by name, each with one sentence,
  its region when a source names one, and its evidence label unless it is Documented. Then the local versions, and a
  link to the country's own page.
- **A dish through time:** only dishes with at least one located record. The records are numbered in the order of their years, on
  the map and in the panel, each with its source. A record without a place says "Not on the map".
- **No list of every country on this page.** "Browse places without the map" leads to `/places`.
- **Left out on purpose:** the evidence, flavor, heat and divergence filters, the four layer switches, the lines between
  dishes and the era buttons. The lines are on the routes and on the dish pages.

| The rule | The implementation | Held by |
| --- | --- | --- |
| The map is in the HTML | An SVG drawn at build time from `public/data/countries.json` (Natural Earth); no map library, no tiles | `validate-build.mjs` |
| Every country is reachable without a mouse and without JavaScript | Each is a link to `/places/<slug>`, named "Indonesia, 20 dishes"; "Skip the map" comes first | `atlasPage.test.ts`, `validate-build.mjs`, the axe gate |
| A country stands for its regions | `buildAtlasModel()` adds a region's dishes to its country and says "From Fukuoka" | `atlasModel.test.ts` |
| A pin only where a source names the town or region (2026-12-30) | `pinKind()` in `lib/placePins.ts` | `atlasModel.test.ts` |
| A country never borrows a dish's point | `pinPoint()` in `lib/placePins.ts` | `placePins.test.ts` |
| Opening France shows France | `countryGeometry()` leaves far and small parts out of the zoom | `atlasModel.test.ts` |
| Marks never cover each other | `drawMarks()` keeps the larger one; the other appears on a closer zoom | `scripts/atlasExplorer.ts` |
| The page's scroll is never trapped | A wheel and one finger scroll the page; drag, two fingers and the buttons move the map | `atlasPage.test.ts` |
| A state is an address | `?place=id`, `?family=curry`, `?journey=pizza`; Back closes the country | `scripts/atlasExplorer.ts` |
| Reduced motion | The map jumps instead of flying | `scripts/atlasExplorer.ts` |
| Tokens only, targets ≥ 44 px, no sideways scroll at 320 px | `styles/atlas.css` | `check-design-css.mjs`, `test-layout.mjs` |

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

## Ingredients `/ingredients`
Approved by Alejandro, 2026-12-31, from a clickable prototype. A reader looks for an ingredient where it stands in a
kitchen, not in a list from A to Z.

1. **Head.** H1, one sentence with the count, and the search field. It finds the other names of a researched ingredient
   too ("pomodoro", "大蒜"). Below it "By shelf" and "A to Z".
2. **The tiles.** One for each shelf that holds something: a drawing from that shelf, its name, how many. Four in a row,
   two on a phone. A tile leads to its shelf.
3. **The shelves.** Ingredients with a drawing are cards: the drawing, the name, one sentence and "Travel map" once it is
   researched. The others are names beside the cards. Both by name. Each new drawing turns a name into a card.

**No category name and no dish count is shown.** The shelf comes from the category (`lib/ingredientShelves.ts`), so a new
ingredient finds its place by itself. An ingredient that a cook looks for elsewhere has a line of its own there. What has
no kitchen shelf stands under "More ingredients", never nowhere.

| The rule | The implementation | Held by |
| --- | --- | --- |
| Every category has a shelf | `shelfOf()`, checked against all 380 FoodOn categories of migration 0020 | `ingredientShelves.test.ts` |
| Every ingredient is on one shelf, and no shelf is empty | `fillShelves()` | `ingredientShelves.test.ts` |
| The search knows other names, accents and scripts | `searchWords()`, `matchesSearch()` | `ingredientShelves.test.ts` |
| Every link without JavaScript | The search and "A to Z" appear only when the script runs | the page itself |

## Ingredient `/ingredients/<slug>`
Approved by Alejandro, 2026-12-31, from a clickable prototype. Everything but the dishes comes from one researched and
checked document per ingredient (`ingredient_pages`, contract: `apps/api/src/lib/ingredient-page-schema.ts`).

1. **First screen.** H1, category and scientific name in one line, one sentence that says what it is, the drawing, a short
   text, "What people call it" (names in their own scripts; six, then "‹n› more").
2. **How it travelled.** The travel map: one map, one time slider with "Play", one to seven steps. Each step has a place, a
   date as exact as the source, one or two sentences and one source. Then Sabi says what no source tells yet.
3. **In the kitchen.** "What you can get" beside "How it is used", a warning where an official source gives one, and what it
   is mixed up with.
4. **Dishes with ‹ingredient›.** Cards with the dish's own photo. Dishes that cannot do without it come first; the others say
   "optional".
5. **Sources**, closed.

**The map's rules.** An arrow only where a source says it was carried from there. A hollow mark where it was recorded and
nobody says how it came. A country is shaded, a region or town is a point. The line is not the road, and the key says so.
**No step is ever taken from a dish that uses the ingredient**, and two mentions are never joined into a movement.

**The drawing.** Every ingredient gets one: archival ink like the anatomy plates, no text in the image, 4:3. It says that
it is an AI-generated illustration. A researched page goes live together with its drawing; a drawing may come first. Until
then there is no empty box. The drawings are files in `apps/web/src/assets/ingredients/`, so nobody uploads them: a merge
puts them live.

**Not researched yet:** H1, category, "Its journey has not been researched yet." with "Add a source", and the dishes.

## Family `/family/<slug>`
H1, the definition and the fixed sentence "A family groups dishes by what they are. It says nothing about where they
came from." Sabi: "Looking for history? Families don't carry any. Follow a thread instead." Card grid, then related
families and threads as chips.

## Place `/places/<slug>`
H1 with its kind (country, region, historical state with dates), a map at the source's precision, a Sabi line when
most associations are Unverified. Dishes as rows with their evidence label; historic venues here; threads passing
through.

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
| **INGREDIENT** (rebuilt 2026-12-31) | | |
| The page is one checked document, or it is not shown | `ingredient-page-schema.ts`, read by `GET /api/ingredients/:slug` as `page` | `ingredient-page.test.ts` |
| An arrow only where a source names the way | The contract refuses a road on any step but `carried`, and a `carried` step without one | `ingredient-page.test.ts` |
| The whole journey without JavaScript | `IngredientJourney.astro` draws the map at build time; the steps are `<details>` | `ingredientJourney.test.ts` |
| Marks and labels stay readable at 390 px | The phone has its own map; a step too small for it gets a close one | `ingredientJourney.test.ts` |
| Names in their scripts | `splitNames()` | `entityModel.test.ts` |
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
confirmed it."), filters (dish family, time, "easy to source where I live", shown once a recipe has a sourcing rating), cards with "Not yet cooked by Gustale ·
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
