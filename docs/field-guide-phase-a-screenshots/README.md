# The Field Guide's Phase A screenshots

These are the REAL preview screenshots, taken against the local
read-only preview of the live site (`PUBLIC_API_BASE=https://api.gustale.com`,
`PUBLIC_DOMAIN=geo`) with a real browser.

They are in the repository rather than attached to the PR so that a
reviewer can look at them without fetching anything, and so that a
later change to the Field Guide can be compared against them.

## How they were taken

```bash
export LD_LIBRARY_PATH="$HOME/.local/chromium-libs:$LD_LIBRARY_PATH"
cd /home/alex/projects/gustale.com
node scripts/hermes/phase-a-shots.mjs
```

The script writes to a scratch directory and is not part of the
repository's own tooling.

## What each one shows

### The anatomy

| The file | The width | What it is |
|---|---|---|
| `chongqing-1280.png` | 1280px | The drawing with its eight numbered markers, the two-column legend, and the detail panel below. |
| `chongqing-390.png` | 390px | The same anatomy on a phone. The markers are **indicators** here, not buttons: the drawing is 280x176, and eight compliant touch targets do not fit in it. The legend carries the interaction. |
| `chongqing-390-legend.png` | 390px | The legend alone at 390px. |

### The hero -- the first screen

| The file | The width | What it is |
|---|---|---|
| `chongqing-1280-hero.png` | 1280px | The dish's own image, its name, and the two actions -- Save and Share. |
| `chongqing-390-hero.png` | 390px | The same first screen on a phone. |
| `laksa-1280-hero.png` | 1280px | The hero for a dish with no anatomy yet. |
| `laksa-390-hero.png` | 390px | The same, on a phone. |

### "Find the dish. Start a conversation."

| The file | The width | What it is |
|---|---|---|
| `chongqing-1280-find.png` | 1280px | The block that sends the reader to a map with the dish's own name and the city typed out in front of them, and that gives them two questions to ask. |
| `chongqing-390-find.png` | 390px | The same on a phone. |
| `laksa-1280-find.png` | 1280px | The same block for a dish with no anatomy. |
| `laksa-390-find.png` | 390px | The same, on a phone. |

### The baseline -- a dish with no anatomy yet

| The file | The width | What it is |
|---|---|---|
| `laksa-1280-baseline.png` | 1280px | The informative baseline: the dish's own ingredients, and an honest note about what the Field Guide is waiting for. Not an empty frame. |
| `laksa-390-baseline.png` | 390px | The same baseline on a phone. The ingredients are wrapped chips, and all of them fit. |

### The fixture

| The file | The width | What it is |
|---|---|---|
| `bibimbap-fixture-1280.png` | 1280px | The **preview fixture** -- a labelled, unpublished second drawing with a different image, a different aspect ratio and a different spread of markers. It exists so the explorer is not fitted to the one Chongqing drawing. |
| `bibimbap-fixture-390.png` | 390px | The same fixture on a phone. |

## What the fixture is for

The Chongqing anatomy is a **line drawing** that already carries its own
numbered dots. The fixture is a **photograph** with no marks on it at
all.

The two together are what proved the marker badge needed to carry its
own contrast: a terracotta disc reads well on the line drawing and
vanishes against a photograph of dark food. Four of the fixture's eight
markers were effectively invisible against spinach and mushrooms before
the fix.

The fixture is **not published content**. It lives under `/preview/`,
it is `noindex`, and it says on the page that it is a fixture and
publishes nothing about bibimbap.

And it does not reach production: `post-build.mjs` strips
`dist/preview/` on every build, and
`apps/web/scripts/test-post-build-preview-strip.mjs` proves that a
normal build emits zero preview files -- the pages AND their images.

## A note on the image

The pack ships TWO bibimbap photographs. The coordinates in
`bibimbap.json` were measured against the **overhead** one
(`bibimbap-hero.jpg`), and the fixture uses that one.

Swapped onto the angled stone bowl, four of the eight markers land on
the outside of the pot -- on the rim, the fabric and the shadow -- and
the reader is told the egg is in the bowl when the marker is pointing
at the tablecloth. The coordinates and the image are one thing.

## Two markers were on the wrong thing, and nothing caught it

The image was fixed, and the photograph was the right one -- but two
of the eight markers were still pointing at the wrong thing, and
**no check in the build could tell**:

* **Marker 5, "Mushrooms"** was at `79.0/35.0`. That is the bowl's
  dark inner rim, in shadow. The pixel under it is RGB (20, 13, 7),
  luminance 14 -- the darkest thing in the frame, and not food. The
  reader was told "mushrooms" and shown a patch of shadow.
* **Marker 2, "Spinach"** was at `30.0/13.0`. That is the TOASTED
  EDGE of the greens: its neighbourhood was 62% warm brown and 38%
  green. A marker on the boundary is a marker the reader cannot read.

They went unnoticed because every check that existed looked at the
DOM, and the DOM is perfectly happy with a marker in the wrong place.
The axe gate checks accessibility, and a marker on the rim is exactly
as accessible as a marker on a mushroom slice.

So the markers are now MEASURED against the photograph itself:

```bash
export LD_LIBRARY_PATH="$HOME/.local/chromium-libs:$LD_LIBRARY_PATH"
node --experimental-strip-types scripts/hermes/measure-fixture-markers.mjs
```

It reads the JPEG's real pixels through a canvas and reports, for each
marker, the fraction of a 37x37 neighbourhood that matches the colour
of the ingredient the marker names.

| The marker | Before | After |
|---|---|---|
| 2 Spinach | 37.3% green -- the toasted edge | **84.6%** -- the leaves |
| 5 Mushrooms | 0.6% mushroom -- the bowl's rim | **85.8%** -- a slice |

`apps/web/src/lib/fieldGuideFixtureMarkers.test.ts` pins the
positions, so a marker cannot drift off the food without the test
noticing, and
`apps/web/src/lib/fieldGuideFixtureMarkers.ts` holds the colour rules
that the tool and the test SHARE -- so the two cannot disagree about
what "on the mushroom" means.
