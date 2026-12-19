# WP-V4 STEP 3 — THE ATLAS `/atlas`

**The plan, before the code.** One step, one PR, cut from `origin/main`
after PR #544 (the dishes list) was merged — merge commit `cf7d5d9f`.

## WHAT THIS STEP IS

`/atlas` becomes the atlas of **places**: where dishes are associated
with, what each association rests on, and how the places relate.

The page today is a client-side React island (`AtlasIsland.tsx`) that
draws **dish dots**. The design asks for something else: a map of
**places** — teal association areas, ink square venues, one origin pin
— with **every place listed as text below the map**, server-rendered,
so a reader without JavaScript and a screen reader get the same places
the map shows.

## THE SPEC, AS THE DOCS WRITE IT

`docs/design/PAGES.md`:

> H1 "The atlas", lede ("…at the precision its source gives. An area
> stays an area."), Sabi line. Left: filters (find a place, show
> associated / venues / recorded movements, family, evidence labels)
> and the key. Right: the map (MapLibre, etched-paper tint) with a
> place card on selection, and **every place in view listed as text**
> below it.

`docs/design/DISH-PAGE.md` §4.5 gives the marks, and the dish page
already builds them:

> "**Map:** associated places teal (an area at the source's
> precision), venues small ink squares, one origin pin only when the
> origin is Documented, `cooperativeGestures`, "Skip the map" link,
> OSM credit; on WebGL failure the text 'The map couldn't load. Every
> place is listed beside it.'"

`docs/design/COMPONENTS.md` `MapFrame`:

> radius `--radius-lg`, 1px `--line`, "Skip the map" link first, OSM
> credit bottom-right, `role="region"` + `aria-label`, cooperative
> gestures, a text fallback.

---

## WHAT THE RESEARCH FOUND

### THE DISH PAGE ALREADY BUILDS THE MAP THE ATLAS WANTS

`apps/web/src/components/dish/DishMap.tsx` + `DishMapCanvas.tsx` are
exactly the `MapFrame` contract: the "Skip the map" link first, the
`role="region"` and its `aria-label`, `cooperativeGestures: true`, the
OSM credit, the WebGL probe before the MapLibre import, the teal
areas, the ink squares, and the origin pin that appears only when the
record documents the origin.

**So the atlas's map is this map, with the atlas's own data.** Not a
new map: the same marks, the same rules, the same frame. The atlas
adds the three layer toggles and the place card.

### THERE ARE NO PLACE POLYGONS — AND THAT IS A FACT, NOT A GAP

`geo_entities` has a `centroid` (geometry) and an `area_km2`, and
**no polygon column** (`packages/db/src/schema/index.ts`). The
`food_regions` model says in the schema's own comment that
"geometry is NOT stored in the database" and points at
`apps/web/public/data/regions/*.geojson` — and that directory holds
**one sample file**, a demo polygon for "The Levant".

So there is no endpoint that returns a place's territory, and no
territory data to build one from.

**The honest area is the place's CENTROID, drawn as a circle whose
radius grows with the entity's type** — the same device the dish page
already uses (`DishMapCanvas.tsx`: "a country is drawn as a circle
big enough to stand for the country at that zoom, and a city as a
small circle at the point"). A circle sized to the entity type says
"this is an area, roughly here" without claiming a border it does not
have.

**And the page says so.** The key states that the teal areas are
centres, not borders. The lede's own clause — "at the precision its
source gives. An area stays an area." — is the same promise: the map
draws an area as an area, and does not pretend to a boundary.

### THE EVIDENCE IS A JOIN AWAY — NO N+1

`dish_place_associations` carries `evidence_status`, `review_state`
and `publication_state`, and the migration's
`visible_place_associations_for_place(entity_id)` is the established
publication rule that `/api/places` already uses.

`GET /api/places` returns a place's name, type and counts but **not**
its centroid, its family membership or its evidence. `GET
/api/places/:slug` returns the centroid and the evidence, **one place
per request** — which on a page of 37 places is 37 requests.

**So the step adds ONE bulk endpoint** (`GET /api/atlas/places`): one
query that joins places to their published associations through the
existing visibility function, aggregating each place's evidence state
and its families. One request for the page. This is the same rule
Step 2 followed: the list payload carries what the card needs, and the
page makes no per-item request.

### THE FILTERS SPLIT TWO WAYS, LIKE STEP 2

The site's static build cannot vary its HTML by a query string
(nginx serves `dist/` with `try_files $uri $uri/index.html =404`, and a
query string is not part of `$uri`). So:

* **The place list is server-rendered** — every place of the filtered
  set is in the HTML. This is the same convention as
  `DishesListBody.astro` (the whole catalogue in the markup) and
  `DishesLiveFilter.tsx` (an island that shows and hides what is
  already there, fetching nothing).
* **The three map toggles are client-side**, because what the map
  draws is the map's business: "show associated", "show venues", "show
  recorded movements" toggle MapLibre layers. They need no server.

### THE FAMILY FILTER NEEDS A FAMILY VOCABULARY

A place's families come from the dishes associated with it, through
`dish_dish_families`. The atlas's family dropdown therefore lists the
families that places actually carry, and a family filter keeps the
places that have a dish in that family.

---

## THE FILE-BY-FILE PLAN

| Path | New/Modified | Job |
|---|---|---|
| `apps/api/src/routes/atlas-places.ts` | New | `GET /api/atlas/places` — one bulk query: each place with its centroid, entity type, evidence state, family slugs and dish count, through the existing visibility function. |
| `apps/api/src/routes/index.ts` (registration) | Modified | Register the route. |
| `apps/api/test/atlas-places.test.ts` | New | Vitest coverage: the bulk payload, the evidence aggregation, the visibility rule. |
| `apps/web/src/lib/atlasPageModel.ts` | New | The pure model: search, family filter, evidence filter, the place rows, the map features, the key. |
| `apps/web/src/lib/atlasPageModel.test.ts` | New | Self-contained tests against in-memory fixtures. |
| `apps/web/src/components/AtlasMapIsland.tsx` | New | The MapLibre island: teal areas, ink squares, the origin pin, the connection lines, the three layer toggles, the place card on selection. |
| `apps/web/src/components/AtlasPlacesList.astro` | New | The server-rendered place list below the map. |
| `apps/web/src/pages/atlas.astro` | Modified | The page: the heading, the lede, the Sabi line, the two columns, the filters and the key on the left, the map and the list on the right. |
| `apps/web/src/styles/atlas.css` | New | The layout and the components, tokens only. |
| `apps/web/src/lib/api.ts` | Modified | The typed client for the bulk endpoint. |
| `apps/web/scripts/mock-api.mjs` | Modified | The mock's bulk endpoint, so a build and the axe gate work against the mock. |
| `apps/web/scripts/mock-api-data.json` | Modified | The mock's capture of the bulk payload. |
| `scripts/design/check-design-css.mjs` | Modified | `atlasFiles()` — the new CSS, the page, the components, the model. |

## WHAT IS NOT IN THIS STEP

* The localised `/ar/atlas` — a separate step, as `/dishes` proved.
* The old `AtlasIsland.tsx`, `AtlasFilters.tsx` and `PlacePanel.tsx` are
  left in place: other routes may still use them, and deleting a
  component is not this step's business.
