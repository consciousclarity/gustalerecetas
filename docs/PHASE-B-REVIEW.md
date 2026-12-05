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


## Finding 4 — the map's scale bar was unreadable on a phone

**Medium.** The journey maps put the scale bar at MapLibre's
`"bottom-left"` — which is where the attribution lives. On a wide map
the two sit side by side. At 390px the map frame is 335px wide and the
compact attribution is 283px of it, so the attribution covered 49px of
the 80px scale bar: the reader saw `00 km`, not `100 km`.

**Fixed.** The scale bar goes in MapLibre's **bottom-left slot** — which
is *empty*, because MapLibre puts the attribution in the bottom-*right*
— and the CSS raises it clear of the attribution.

Two things about that fix were only discoverable by measuring:

- **The obvious alternative was worse.** Moving the scale bar to the
  map's top-left (and then its top-right) put it **under the sticky
  section nav**, which at 320px, 390px and 768px hangs over the map's
  top edge across its whole width. Every DOM measurement said the
  control was visible and un-clipped. Only the screenshot showed it,
  and `document.elementFromPoint` at the control's centre named the
  culprit.
- **The map on a phone had to get taller.** At `3 / 2` the 320px map
  was 183px tall, which cannot hold the nav's overlap, the scale bar
  and the attribution at once. It is `4 / 3` now — 206px.

Two CSS details that each silently did nothing until measured:

- MapLibre's own rule sets **both** `top` and `bottom` on the control
  container, so overriding `bottom` alone leaves the container
  stretched. `top: auto` is not optional.
- MapLibre's rule has **one** class and is loaded later, so a
  one-class rule here loses the cascade. It needs two.

**The check that proves it** is
`scripts/hermes/check-map-control-overlap.mjs`. It checks the scale bar
against the attribution, against the sticky nav, and against the *pixel
at its own centre* — so a control that is positioned correctly but
painted over is a failure. It also fails if it judges nothing, so it
cannot pass by checking nothing. Reverting the fix makes it fail with
23 errors, so it has teeth.

## Finding 5 — the dish name read as a lowercase word in a sentence

**Low.** The gap state said *"No historical journey is available for
moussaka yet"* — a lowercase word in the middle of an English
sentence.

**Fixed, narrowly.** The stored name is left alone: 548 published
dishes have a lowercase name and most of those are right (`agnolotti`,
`appam`), and capitalising them would change how the dish is named
everywhere to fix one sentence. Only the *sentence* capitalises the
first letter, via `dishNameInProse()`.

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

## The final state

| Check | Result |
| --- | --- |
| axe gate | 0 violations, 11 pages x 2 viewports |
| Phase B gate | 47/47 |
| web tests | 700 pass, 0 fail |
| typecheck | 0 errors |
| Lint + typecheck job | every step passes |

The five screenshots under `docs/field-guide-phase-b-screenshots/` are
regenerated from this build.
