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

| The file | The width | What it is |
|---|---|---|
| `chongqing-1280.png` | 1280px | The anatomy: the drawing with its eight numbered markers, the two-column legend, and the detail panel below. |
| `chongqing-390.png` | 390px | The same anatomy on a phone. The markers are **indicators** here, not buttons: the drawing is 280x176, and eight compliant touch targets do not fit in it. The legend carries the interaction. |
| `chongqing-390-legend.png` | 390px | The legend alone at 390px. |
| `laksa-1280-baseline.png` | 1280px | A dish with **no anatomy yet**: the informative baseline, the dish's own ingredients, and an honest note about what the Field Guide is waiting for. Not an empty frame. |
| `laksa-390-baseline.png` | 390px | The same baseline on a phone. |
| `bibimbap-fixture-1280.png` | 1280px | The **preview fixture** -- a labelled, unpublished second drawing with a different image, a different aspect ratio and a different spread of markers. It exists so the explorer is not fitted to the one Chongqing drawing. |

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
