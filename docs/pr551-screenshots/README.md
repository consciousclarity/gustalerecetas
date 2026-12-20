# WP-V4 Step 5 — the search, ingredient, family and place pages

The screenshots for [PR #551](https://github.com/consciousclarity/gustalerecetas/pull/551).

**THEY ARE TAKEN AGAINST THE LIVE SNAPSHOT.** The site ships a static
build made from `apps/web/scripts/live-snapshot.json`, so a capture
build is not what readers see. These were captured from a build made
with `BUILD_DATA_SOURCE=snapshot`.

**Captured at** 1440 px, 390 px and 320 px, plus one JavaScript-off
capture at 390 px for each of the four page types. The 320 px captures
are the ones that prove the sideways-scroll requirement: the document's
scroll width equals the viewport's at every width.

| file | what it shows |
|---|---|
| `search-1440.png` | the query field, the six chips with their counts, the grouped results with the matches marked |
| `search-390.png` | the same at a phone's width |
| `search-320.png` | the same at the narrowest width the site supports |
| `search-nojs-390.png` | the page with JavaScript off: the field still works, and the block says plainly that the grouped results need JavaScript |
| `ingredient-1440.png` | the breadcrumb, the kicker, the H1, the fact list, the botanical plate frame, the dish grid, the journey chapters |
| `ingredient-390.png` | the same at a phone's width |
| `ingredient-320.png` | the same at the narrowest width |
| `ingredient-nojs-390.png` | the same page with JavaScript off |
| `family-1440.png` | the H1, the definition, the fixed sentence, Sabi's line, the dish grid, the related families and the threads as chips |
| `family-390.png` | the same at a phone's width |
| `family-320.png` | the same at the narrowest width |
| `family-nojs-390.png` | the same page with JavaScript off |
| `place-1440.png` | the H1 with its kind, the map, Sabi's line, the dish rows with their evidence labels, the historic venues, the threads |
| `place-390.png` | the same at a phone's width |
| `place-320.png` | the same at the narrowest width |
| `place-nojs-390.png` | the same page with JavaScript off — the map is the one thing JavaScript adds |

The capture script is `scripts/hermes/wp-v4-step5-shots.mjs`. It writes
16 captures and runs 44 measurements beside them: the sideways-scroll
check at every width, the 44 px touch-target check, the
prefers-reduced-motion check, and the JavaScript-off content check.

**THE REDUCED-MOTION CHECK IS A REAL CHECK.** It reads the computed
transition and animation duration of every element and fails on any
that is not zero. It caught seven navigation links animating for a
reader who asked the system not to animate anything — the masthead's
rule named `.gst-navlink` while the rule that applied was
`.gst-navlinks a`, and specificity decided it.
