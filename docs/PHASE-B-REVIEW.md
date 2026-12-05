# Phase B review — the findings, and what was done about them

This is a **code review of PR #409** (Phase B — the journey as dated map
cards, with a grouped bibliography). The review was run against the branch
early in its life. Its three findings were all fixed before the branch was
ready; this file records them so the reasoning is not lost.

## Finding 1 — journey fetch failures were shown as a research gap

**High.** `[slug].astro` initialised `journeyStatus` to `"gap"` and only
changed it when the fetch succeeded. If `getDishJourney` rejected, the page
still mounted the island, which displayed *"No historical journey is
available"* — a claim about the research, when the truth was that the
request failed.

**Fixed.** The status now starts as `"unavailable"` and becomes `"gap"`
only after a successful response confirms it:

```ts
let journeyStatus: "history" | "gap" | "unavailable" = "unavailable";
```

and on failure:

```ts
journeyStatus = "unavailable";
console.error(
  "[dishes/:slug] the journey fetch failed -- the History section will not render:",
  ...
);
```

The section is not rendered at all in that state, so the page does not
claim the dish has no history — because we do not know that.

## Finding 2 — internal source keys could reach the reader

**High.** `DishJourney.tsx` rendered `citationText` directly, and its
locator directly too. The bibliography has helpers to strip capture keys
and Markdown emphasis, but this inline path bypassed them. The
Chongqing-hot-pot journey seed includes source keys in citation text and
in locators.

**Fixed.** Both the citation text and the locator now go through the
shared sanitising helpers:

```ts
const citationText = stripCaptureKey(beat.source?.citationText);
const sourceLabel = citationText || sourceTitle || "Source";
...
· {plainLocator(beat.locator)}
```

The helpers live in `journeyBibliography.ts` and are shared with the
bibliography, so the inline path and the bibliography cannot drift apart
again.

## Finding 3 — ArrowUp and ArrowDown were intercepted inside the rail

**Medium.** `journeyRail.ts` mapped those keys to chapter navigation, and
`JourneyRail.tsx` prevented their default behaviour. That stopped the page
from scrolling vertically while a card had focus — a keyboard trap.

**Fixed.** The rail handles only the keys that belong to a horizontal
control:

```ts
case "ArrowRight": ...
case "ArrowLeft": ...
case "Home": ...
case "End": ...
default:
  return null;
```

ArrowUp and ArrowDown fall through to `null`, which leaves them to the
page.

## Checks with no findings

The rail's position/clamping logic and the bibliography's
number-to-anchor mapping showed no correctness defect on the reviewed
paths. There was no evidence that routes are inferred between consecutive
beats: `JourneyMapCard.tsx` draws only movement rows with a source. Broad
bounds use `fitBounds`, and a beat without a point does not get a marker.
The fetch is awaited before `visibleJourneyBeats` is computed and passed
to the island.

No React state-update loop, no per-render effect resubscription, and no
`lazy()` inside `Suspense` differing between the server and the initial
client render. No missing card key, and no duplicate journey endpoint or
table in the reviewed diff.
