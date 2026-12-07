# The diffusion map — screenshots

PR #429. The `/atlas/diffusion/` page, from the **built** site (not a dev
server), against the mock API.

Every shot is a full-page. There is no dev toolbar in any of them, and no
browser extension overlay.

## `diffusion-desktop-1280.png` — 1280 px wide

The desktop view. It shows:

- **The map**, drawn: the OpenStreetMap/CARTO basemap, with the rust-red
  pins for the beats that have coordinates (around Marseille, across
  Southeast Asia, and at Asunción) and the arcs for the movements that
  can be drawn. The map is **framed over its own data** — the camera is
  fitted to the plotted beats, so the whole spread from Asunción to
  Saigon is in shot at every width.
- **The era scrubber**, with the count of beats in each era: *All eras*,
  *Before 1600* (0), *1600–1850* (3), *1850–1950* (15), *1950–present*
  (14). Under it, the honest note: **2** beats have no date at all and
  **2** fall on an era boundary and are counted in both.
- **The counts row**, which distinguishes the two movement numbers:
  **32 beats · 5 dishes · 7 arcs drawn · 10 evidenced movements in
  total · 10 with no place on the map**. Ten movements are evidenced and
  seven of them can be drawn, because three have an end with no
  coordinates — they are listed rather than drawn, and the row says so
  rather than quietly reporting the smaller number.
- **The ingredient filter**, in its empty state — the committed snapshot
  carries ingredients for one dish only, so it says *"No ingredient
  category is evidenced for the dishes on screen"* rather than inventing
  a list. **On production this is not empty**: the build now reads the
  live snapshot, so the filter carries the real categories.
- **The beat list**: all 32 beats, grouped by dish, with the place, the
  date, and the evidence tier — and a *NOT ON THE MAP* badge on the
  beats that have no coordinates.
- **The evidenced movements list**: all 10 movements, with the same
  *NOT ON THE MAP* badge on the three that have no arc.

## `diffusion-mobile-390.png` — 390 px wide

The same page on a phone. The map is drawn, the scrubber is a single
wrapping row of buttons, the list is one column, and nothing overflows
the viewport horizontally. The map shows **both** Southeast Asia and
South America — the camera is fitted to the evidence, so a narrow
screen no longer crops the story down to one region.

## `diffusion-mobile-390-card-open.png` — 390 px, a beat card open

The card open on a phone. Its rows are stacked in **one column** — the
label above its value — so a long place name wraps instead of being
squeezed. This is what the CSS class fix was for: the mobile rule
spelled the class `dm__card__row` with two underscores, while the
component renders `dm-card__row` with a hyphen, so the rule matched
nothing and the card kept its two-column layout at the narrowest
width.

The card also carries the **Compare it** link to `/compare?a=<slug>`,
alongside the link to the dish itself.

## `diffusion-desktop-1280-movement-card.png` — 1280 px, a movement card open

What an **arc** opens. A movement is a different kind of claim from a
beat — a claim that the dish went from one place to another — so it
gets its own card: the dish, the two ends with their places and their
dates, the confidence word, the source with its class, and the links to
the dish and to the comparison.

## `diffusion-desktop-1280-webgl-off.png` — 1280 px, WebGL disabled

The **fallback**, with WebGL turned off before any script runs. The map
area is empty and the page says why, in words: *"The map could not
start (WebGL2 is required to display this map)."*

And the page still carries everything: **all 32 beats** with their
places, dates and evidence tiers, and **all 10 evidenced movements**
with their routes — three of them badged *NOT ON THE MAP*. The lede
promises that a movement with an end that has no coordinates "is listed
rather than drawn"; this is where that promise is kept, for exactly the
readers it was made for.

## What these shots were for

The screenshot gate (`apps/web/scripts/shoot-diffusion-map.mjs`) does not
only photograph — it asserts. It caught the map coming up **blank**:
MapLibre's Web Worker 404s under Astro 7 unless its URL is set with the
bundler's `?url` import, and no axe rule can see an empty grey
rectangle. The map now sets `data-map-state="ready"` on its container
when it has really loaded, and both gates read it.

The **axe gate** now also checks the map's **framing**: the map
publishes the bounds it fitted to (`data-map-bounds`), and the gate
compares them against the graph's own coordinates to assert that every
plotted beat is inside the visible frame. That check caught a real
defect — at 320 px the map was fitting to a zoom below `minZoom` and
MapLibre clamped it, cutting Saigon off the right edge while every
other width was fine.
