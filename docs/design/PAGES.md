# Every page except the dish page

**Status:** approved 2026-12-17 (direction 2). The dish page is in `DISH-PAGE.md`. Sabi's rules are in `SABI.md`.
Renders: `reference/v2-*.jpg`. All pages share the masthead (Sabi mark + wordmark, Atlas · Dishes · Threads ·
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
bar: search (names, native scripts, also-called), Family · Course · Place, the live count, sort (A–Z, Recently updated,
never popularity). `standard` card grid (4 / 3 / `row` cards < 900 px). "Load more" plus crawlable `?page=n`.

## Atlas `/atlas`
H1 "The atlas", lede ("…at the precision its source gives. An area stays an area."), Sabi line. Left: filters (find a
place, show associated / venues / recorded movements, family, evidence labels) and the key. Right: the map (MapLibre,
etched-paper tint) with a place card on selection, and **every place in view listed as text** below it.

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
| One origin pin, only when Documented | `originPinPlaces()` — `evidenced` and a centroid, nothing else | `atlasPageModel.test.ts` |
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

**THE MOVEMENTS ARE REAL.** `GET /api/atlas/connections` gives each
recorded relation between two dishes with BOTH endpoints' coordinates, so
the map draws the line without a second lookup. A connection whose
endpoint has no coordinates is not drawn: a half-line would be a movement
that goes nowhere.

**THE AREAS ARE CENTRES.** `geo_entities` carries a centroid and no territory polygon, and
the only region GeoJSON on disk is a sample. So the teal areas are the places' centres, and
the key says "drawn at its centre… the map shows where, not the borders." Drawing borders
the sources do not carry would overstate them.

## Thread `/history/<slug>` — the scroll story
Header: kicker "Thread · ‹n› dishes · ‹label›", H1, the definition, a Sabi line, and the note "A thread records a
shared idea… a resemblance never becomes an arrow." Body ≥ 1200 px: a **sticky map** (7fr) and the **steps** (5fr). As
a step enters the viewport its point grows, the others become outlined circles, and Sabi flies to it. Lines only
for recorded movements. Between two steps with no source linking them, Sabi says so. "Skip the story, show the list"
link above. Then **"The thread at a glance"**: small multiples, one mini map per dish, same scale and key.
< 1200 px: steps stacked, each with a static locator; no scroll-driven map. Reduced motion: no flying, no camera moves.

## Search `/search?q=`
The query in a large field, result-type chips with counts (All · Dishes · Ingredients · Places · Threads · Families),
grouped results with the match highlighted (`--accent-soft`). An empty group gets a Sabi suggestion.

## Ingredient `/ingredients/<slug>`
Breadcrumb, kicker, H1, other names in their scripts, intro, a fact list (category, in ‹n› dishes, families), a
botanical plate (archival ink, no text). "Dishes with ‹ingredient›" card grid. "How it travelled": the ingredient's
journey chapters, or Sabi's gap line with "Add a source".

## Family `/family/<slug>`
H1, the definition and the fixed sentence "A family groups dishes by what they are. It says nothing about where they
came from." Sabi: "Looking for history? Families don't carry any. Follow a thread instead." Card grid, then related
families and threads as chips.

## Place `/places/<slug>`
H1 with its kind (country, region, historical state with dates), a map at the source's precision, a Sabi line when
most associations are Unverified. Dishes as rows with their evidence label; historic venues here; threads passing
through.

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
