# Phase B — the journey as dated map cards

**Branch:** `feat/dish-field-guide-phase-b`
**Base:** `main` at `0819563971d2ec4b934c0bad2c6b29cb43e65e0e`
**Status:** Draft PR, for review. Nothing is live.

---

## What this is

Phase A put the anatomy, the hero actions and "find the dish" on the dish
page. Phase B does the second half of the blueprint: the **History section
becomes the journey**, rendered as dated map cards beside the claims they
support, with a grouped bibliography the reader can jump to.

The dish page rendered History as a plain text list. The journey
architecture was already there and already good — `dish_journey_beats`,
`dish_journey_movements`, `/api/dishes/:slug/journey`, `JourneyMapCard.tsx`,
`lib/journey.ts` — and it was **not mounted**. Phase B mounts it. **No new
table and no new endpoint.**

---

## The layout

| Width | Layout |
|---|---|
| ≥1001px | three columns, map above its own chapter |
| 720–1000px | two columns |
| ≤719px | one card at a time in a **contained** horizontal rail |

The phone rail has previous/next buttons, a position indicator in an
`aria-live="polite"` region, and arrow-key navigation. The cards are
focusable, and pressing "next" moves the focus **to the card** — a reader
who used the keyboard must land where they were sent.

**The rail is contained.** The *track* scrolls sideways; the *page* never
does. The gate measures the document's overflow, not just the track's.

---

## The five states, each handled honestly

| State | Behaviour |
|---|---|
| Populated | the cards, the maps, the bibliography |
| Partial | only the chapters the visibility rule allows |
| Zero verified chronology | an honest research gap — **no invented map** |
| No coordinates | a readable card without a fake pin |
| WebGL / tile / fetch failure | every date, claim, place label, source and external link stays readable, and the map panel says why it is empty |

The zero-chapter state is owned by **one** place. If the gap lived in the
static section and the cards lived in the island, the two presentations
would drift and one would quietly claim a gap the other had filled.

---

## Two real defects found while looking at the maps

Neither was visible in a screenshot, because **a Playwright screenshot does
not composite a WebGL canvas at all**. A blank map in a screenshot proves
nothing — the same canvas, dumped with `toDataURL()`, showed the
Mediterranean, Marseille, Aix-en-Provence, Toulon and the Riviera. The
screenshot was wrong; the map was fine.

Both defects were found by reading the **geometry**:

1. **The basemap attribution and the scale bar were drawn above the map
   frame**, off the visible area. MapLibre's canvas container is
   `position: static`, so every absolutely positioned child inside it was
   positioned against the *page*. The site's own basemap policy requires the
   attribution to be visible.

2. **The numbered marker was painted over** by the frame's own background.
   The site's `.jmc__canvas` rule lost the cascade to MapLibre's
   `.maplibregl-map`, which sets `position: relative`, so the wrapper was in
   flow with a height of zero.

The fix is a two-class selector, which wins the cascade without
`!important`.

---

## Two reader-facing defects found in the bibliography

- **A capture key was reaching the page.** The bibliography showed
  `[s03-achard-dictionnaire-provence-1785] Dictionnaire de la Provence`. The
  key is internal bookkeeping; it says nothing a reader can use. It is
  stripped from the label. The key stays in the data.

- **A locator was showing its Markdown literally**: `signed by **17**
  restaurateurs`. The bibliography prints locators as plain text, so the
  emphasis markers were asterisks on the screen. The markers go; the
  **words do not** — a quotation is not ours to edit.

---

## The screenshots

`scripts/hermes/phase-b-shots.mjs` takes them, with the canvas composited
in so the map is actually in the picture.

| File | What it shows |
|---|---|
| `bouillabaisse-1280-cards.png` | three columns, the map above each chapter, the numbered pin, the scale bar and the attribution |
| `bouillabaisse-1280-bibliography.png` | the grouped sources, with the capture key gone and the locator plain |
| `bouillabaisse-390-rail.png` | the phone rail: one card, "1 of 7", previous/next |
| `moussaka-1280-gap.png` | the zero-chapter dish — the honest research gap |
| `bouillabaisse-1280-webgl-failure.png` | with WebGL disabled: every claim still readable, the map panel saying why it is empty |

---

## The verification

```
scripts/hermes/phase-b-gate.mjs     41 checks, 0 failures
apps/web  pnpm test                  678/678
scripts/check-web-typecheck-baseline.py   0 errors
pnpm exec biome check <the files>    0 errors
```

The gate covers: the cards render; the rail is present and contained; the
maps are real canvases; the marker, the attribution and the scale bar are
**inside the frame**; the canvas is **painted with cartography**; the
inline citation jumps to the matching bibliography item, opens its group
and moves the focus; the phone rail scrolls and the page does not; the
arrow keys move the rail and the focus; the zero-chapter dish says so; and
everything survives a WebGL failure.

---

## The files

| File | What it is |
|---|---|
| `apps/web/src/components/JourneyRail.tsx` | the rail: the track, the buttons, the position, the keys |
| `apps/web/src/components/DishJourneyBibliography.tsx` | the grouped bibliography and the inline citation |
| `apps/web/src/components/DishJourneyIsland.tsx` | the island's boundary — data in, no elements |
| `apps/web/src/lib/journeyRail.ts` | the rail's pure geometry |
| `apps/web/src/lib/journeyBibliography.ts` | the bibliography's pure grouping, numbering and label logic |
| `apps/web/public/pilot/dish-journey-v2.css` | the rail and the bibliography's styles |
| `scripts/hermes/phase-b-gate.mjs` | the gate |
| `scripts/hermes/phase-b-shots.mjs` | the screenshots |

### The boundary between Astro and React carries **values**, never elements

The History section is an island because the cards hold a MapLibre map and
must hydrate; the sections around it are static. Passing a React **element**
into a static component does not work: `renderToStaticMarkup` cannot
serialise one, and the page fails with *"Objects are not valid as a React
child"*. So the island is a **sibling** of the static sections, and the
boundary carries data.

### `lazy()` inside `Suspense` is a hydration trap

The server resolves the lazy import immediately; the client's first render
suspends. The two trees differ, and React says so. The maps render nothing
until the client has taken over — which costs nothing, because WebGL is
client-only anyway.
