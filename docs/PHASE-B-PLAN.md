# Phase B — the Dish Field Guide: adjacent journey map cards + a grouped bibliography

**Status:** ready to build. One focused Draft PR off `main`.
**Branch:** `feat/dish-field-guide-phase-b`
**No live writes. No merges. No deploys.**

---

## 0. What Phase B is NOT

It is **not** a new journey table, a new endpoint, or a competing journey stack.

The API already returns everything Phase B needs. It was read on 2026-12-05 from
`https://api.gustale.com/api/dishes/<slug>/journey`:

```
beats:       id, sequence, placeName, lat, lng, yearApprox, dateLabel,
             datePrecision, evidenceKind, confidence, label, locator,
             scopeNote, placeRole, bounds, regions, source { … }
movements:   fromBeatId, toBeatId, label, confidence, sourceId
lineages:    slug, role, explanation, confidenceLevel, changedElements, …
status:      "history" | "gap"
withheld:    <n>
```

`GET /api/dishes/:slug/journey` is the **only** journey endpoint. Phase B must not
add another one.

---

## 1. The state of the world (verified 2026-12-05)

### 1.1 The blueprint's v2 presentation EXISTS and is UNWIRED

`apps/web/src/components/DishJourney.tsx` (486 lines) implements the blueprint:

| Blueprint requirement | Status |
|---|---|
| one map card per chapter | ✅ `JourneyMapCard` (668 lines) |
| 3 columns on desktop | ✅ `--djc-columns`, `Math.min(sorted.length, 3)` |
| map adjacent to its text | ✅ `.djc__map` grid-row = row*2+1, `.djc__text` = row*2+2 |
| lazy-loaded MapLibre per card | ✅ `lazy(() => import("./JourneyMapCard"))` |
| OSM/CARTO pale basemap | ✅ `lib/basemap`, `CARTO_VECTOR_STYLE_URL` |
| visible attribution | ✅ `attributionControl: { compact: true }` |
| readable scale bar | ✅ present in the failure path too |
| per-card extent | ✅ `frameForBeat(beat)` in `lib/journey.ts` |
| movements only where sourced | ✅ `drawableMovements()` — "Never inferred" |
| date precision preserved | ✅ `formatJourneyDate(beat)`, `hasJourneyDate(beat)` |
| evidence-type badge | ✅ `EVIDENCE_KIND_LABELS` |
| expandable "Evidence & limits" | ✅ `<details>` with `chapterEvidence` |
| lineage records below the maps | ✅ `dj__lineage-block` |
| WebGL/tile failure keeps the text readable | ✅ handled in `JourneyMapCard` |

**The gate is `presentation?: boolean`** on `DishJourneyProps`:

```ts
/**
 * The new presentation (separate map cards, visible lineage section).
 * Off by default; the pilot gates it per dish.
 */
presentation?: boolean;
```

`presentation` is **never set to true anywhere in the repository**. So the live
site renders `LegacyJourney` — a plain text list.

### 1.2 The live site proves the gap

`https://gustale.com/dishes/bouillabaisse/` renders:

> No dated history is available for bouillabaisse yet, so this section stays empty
> rather than showing a history that cannot be stood behind.

The API returns **seven dated beats** (1768, 1785, 1900, 1920, 1967, 1980, 2026),
each with a source and a locator.

**This is a separate bug** — the production snapshot cached
`journey: { status: "gap", beats: 0 }` because the bundle write did not move the
dish's `updatedAt`. It is fixed by PR #408 (the content-version endpoint). Phase B
must not treat it as a Phase B issue, and Phase B must not depend on it.

### 1.3 The live History section is `DishHistory`, not `DishJourney`

`apps/web/src/components/DishContentSections.tsx` (502 lines) renders:

```tsx
<section className="dish-content__section dish-history-block">
  <DishHistory dishName={…} beats={visibleJourneyBeats} empty={!hasHistory} withheld={journeyWithheld}>
    {depth ? <DishDepthHistorySubsections depth={depth} /> : null}
  </DishHistory>
</section>
```

`DishHistory` (136 lines) is a **plain `<ol>` of claim rows**. It has no maps, no
date-precision formatting, no evidence-type badge, and no expandable limits.

### 1.4 The two REAL gaps

Everything else is built. These two are not:

**GAP A — the phone rail.**
The blueprint requires: *"on phones use a contained rail, previous/next controls,
position and keyboard navigation."*

The pilot CSS has **no rail**. At `max-width: 1000px` it stacks:

```css
@media (max-width: 1000px) {
  .djc { grid-template-columns: minmax(0, 1fr); }
}
```

So on a phone the cards stack vertically. There is no prev/next, no position
indicator ("3 of 7"), and no arrow-key navigation.

**GAP B — the grouped bibliography.**
The blueprint requires: *"Provide a grouped bibliography, media and map credits and
the existing correction/contribution path so a reader can submit evidence."*
And: *"Make inline citation links ([1], [2], …) jump straight to the matching
bibliography item (opening its group if collapsed) with focus/highlight."*

There is **no bibliography component**. A grep for `bibliograph` across
`apps/web/src/components/` and `apps/web/src/lib/` returns only doc comments.

---

## 2. What to build

### 2.1 Mount the v2 presentation for real dishes

Replace the `DishHistory` mount in `DishContentSections.tsx` with `DishJourney`
with `presentation` on.

**Decide and justify**: does `DishJourney` REPLACE `DishHistory`, or does it sit
beside it? Read `LegacyJourney.tsx` (the `presentation={false}` path) and
`DishHistory.tsx` and pick ONE. Do not render both. Report which and why.

**The `presentation={false}` path must keep working** — `DishJourney` is reachable
from the legacy path and `LegacyJourney` is the fallback. Do not delete it.

### 2.2 GAP A — the phone rail

On phones (and tablets, if that is what the CSS says), the chapter cards become a
**contained horizontal rail**:

- The rail is **contained**: `overflow-x: auto` on a wrapper whose width is
  `100%`; the page itself never scrolls sideways. `document.documentElement.scrollWidth
  <= window.innerWidth` must hold at 320px and 390px.
- **Previous/next controls** — real `<button>`s, not links.
- **A position indicator** — "3 of 7", in an `aria-live="polite"` region so a
  screen reader announces the change.
- **Keyboard navigation** — the ArrowLeft/ArrowRight keys move between cards when
  the rail has focus. The cards must be focusable (`tabindex`) so a keyboard user
  can reach them at all.
- The controls are **disabled** at the ends, not hidden, so the rail's extent is
  always visible.

**Put the geometry and the position maths in a pure, unit-tested module** — the
site already has this pattern (`lib/fieldGuide.ts`, `lib/markerSeparation.ts`,
`lib/journey.ts`). A function like:

```ts
export function railPosition(index: number, total: number): {
  label: string;      // "3 of 7"
  canPrev: boolean;
  canNext: boolean;
  prevIndex: number;  // clamped
  nextIndex: number;  // clamped
}
```

with a unit test for every edge: 0, middle, last, total 1, total 0.

### 2.3 GAP B — the grouped bibliography

A **grouped bibliography** below the journey cards:

- **Groups** — one per source. The site has `sourceClass` (S1…S7) and the tier
  words live in `lib/sourceTier.ts` (`sourceTierWords`). Use the existing
  vocabulary; do not invent a new one.
- **Each item** — the full bibliographic detail the reader can check: the label,
  the title, the publisher, the year, and the locator. **Never the raw URL as link
  text** — the URL is the `href`. This is an existing house rule
  (`components/depthCitation.tsx` states it and the reader must see the same rule
  honoured).
- **Numbered** — `[1]`, `[2]`, … in a stable order.
- **Inline citation links** — the journey's per-chapter citations become `[n]`
  anchors that jump to the matching bibliography item, **open its group if it is
  collapsed**, and **focus and highlight** it.

The jump must work as a real anchor: `href="#bib-3"`, and the target has
`tabindex="-1"` so the focus moves. The highlight must be visible AND must not
be colour alone (the site's rule).

**`[n]` must be a link to the bibliography, and the bibliography must be a link
back.** A citation without a way to check it is a claim.

### 2.4 The five states, explicitly

| State | The visitor must see |
|---|---|
| **populated** | the cards, the dates, the sources, the maps |
| **partial** | the records that exist, with the limits stated — no implication of completeness |
| **zero verified chronology** | the heading and the nav, and an honest research gap. **No invented map, no invented milestone.** |
| **no coordinates** | the readable history and the sources. **No fabricated capital-city pin.** |
| **WebGL / tile / fetch failure** | every date, claim, place label, source and external map link still readable |

`chongqing-hot-pot` is the **no coordinates** case (9 beats, 0 with lat/lng).
`tom-yum` is **partial** (4 beats, 3 with coordinates). `bouillabaisse` is
**populated** (7 beats). A dish with no beats is **zero chronology**.

### 2.5 Never

- Never fabricate a coordinate, a capital-city pin, a date, or a movement.
- Never connect consecutive beats automatically. A movement needs a
  `dish_journey_movements` row with a source.
- Never render a raw URL as the link text.
- Never publish a prototype claim to live.

---

## 3. Where the code goes

| File | What |
|---|---|
| `apps/web/src/lib/journeyBibliography.ts` | **NEW.** The pure grouping + numbering logic. Unit-tested. |
| `apps/web/src/lib/journeyBibliography.test.ts` | **NEW.** The unit tests. |
| `apps/web/src/lib/journeyRail.ts` | **NEW.** The pure rail-position logic. Unit-tested. |
| `apps/web/src/lib/journeyRail.test.ts` | **NEW.** The unit tests. |
| `apps/web/src/components/DishJourneyBibliography.tsx` | **NEW.** The bibliography + the jump handling. |
| `apps/web/src/components/DishJourney.tsx` | The rail's controls and the keyboard nav. |
| `apps/web/src/components/DishContentSections.tsx` | The mount. |
| `apps/web/public/pilot/dish-journey-v2.css` | The rail's CSS. **It is a PUBLIC path, not an import** — a CSS `import` would put it in every dish page's CSS bundle. |

**The pilot stylesheet must stay at its public path.** `DishJourneyPilot.tsx` says
why:

> A CSS `import` in any module makes the bundler hoist the stylesheet into the
> page's CSS bundle, so every dish page downloads it — even with the pilot off.

---

## 4. The verification

### 4.1 The dishes to exercise

| Dish | The state it exercises |
|---|---|
| `chongqing-hot-pot` | 9 beats, **0 with coordinates** → the no-coordinates state |
| `bouillabaisse` | 7 beats, all with coordinates → populated |
| `pho-vietnamese` | the seven researched beats → populated |
| `laksa` | multi-chapter → populated |
| `tom-yum` | 4 beats, 3 with coordinates → **partial** |
| any dish with 0 beats | **zero verified chronology** |
| a WebGL/tile-failure simulation | the fifth state |

### 4.2 The checks

- Unit tests for every pure module.
- Typecheck: `python3 scripts/check-web-typecheck-baseline.py` → 0 errors.
- Biome: 0 errors.
- The full web suite: `cd apps/web && pnpm test`.
- **axe-core: 0 violations** at **320 / 390 / 768 / 1280px**, on an anatomy dish
  and a non-anatomy dish. Reuse `scripts/hermes/phase-a-axe-gate.mjs` — it already
  does the width matrix and the axe injection.
- **Zero horizontal overflow** at 320px and 390px
  (`document.documentElement.scrollWidth <= window.innerWidth`).
- **The keyboard path**: Tab reaches the rail's cards; ArrowRight moves to the
  next card; the position indicator announces; the bibliography link jumps and
  the target receives focus.
- **A timed production build**: `PUBLIC_DOMAIN=geo BUILD_DATA_SOURCE=mock
  PUBLIC_API_BASE=http://127.0.0.1:8742 pnpm exec astro build` — it must finish
  in ~3m50s, not 424 minutes. The direct live-API build is the anti-pattern.

### 4.3 The screenshots

Clean 1280px and 390px PNGs, **no dev toolbar**:

- the adjacent journey map cards (desktop + phone),
- the phone rail with its prev/next and position indicator,
- the grouped bibliography,
- the bibliography with a group opened, showing the focused, highlighted item.

Put them in `docs/field-guide-phase-b-screenshots/` with a `README.md` that
records what each one shows. Reuse `scripts/hermes/phase-a-shots.mjs` — it
already handles the anchor waits and the dev-toolbar suppression.

---

## 5. The gate

Open as a **Draft PR** off `main`. Report back with:

- the diff summary,
- every check's result,
- the screenshots,
- **and an honest list of what you could NOT verify.**

**Do not merge. Do not deploy. Do not write to live.**
