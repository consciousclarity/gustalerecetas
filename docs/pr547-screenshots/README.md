# PR #547 -- the Thread page's screenshots

The Thread page at `/history/<slug>` (WP-V4 Step 4), captured with
`scripts/hermes/thread-screenshots.mjs` against the mock build and
LOOKED AT -- the first pass caught three defects that the tests did
not: the active mark never grew (MapLibre does not support
`feature-state` in a layer filter), the touch targets were 15-39px, and
the map was still on the page below 1200px.

| The file | What it shows |
| --- | --- |
| `thread-1440-top.png` | The story at 1440px: the header, the sticky map beside the steps, the map's active mark filled in terracotta and the others as outlined circles. |
| `thread-1440-step.png` | A step further down: the active step is marked on the map and on its card, and the gap line says, in words, that nothing in the record links the two places. |
| `thread-1440-glance.png` | "The thread at a glance": the small multiples, one per dish, all drawing the SAME frame. |
| `thread-390-top.png` | 390px: the header, and the steps STACKED. |
| `thread-390-step.png` | 390px: a step card with its STATIC locator -- the same picture as the small multiples, at the size of a stacked column. |
| `thread-390-glance.png` | 390px: the small multiples in one column. |
| `thread-320-top.png` | 320px: no sideways scroll. |
| `thread-320-step.png` | 320px: the step cards. |
| `thread-320-glance.png` | 320px: the small multiples. |
| `thread-reduced-motion.png` | 1440px under `prefers-reduced-motion: reduce`: the map drawn and settled, the steps readable, nothing mid-flight. |

The fixture is `curry-spiced-stew` -- the thread with eight placed
steps and exactly ONE sourced relation between two of them.
