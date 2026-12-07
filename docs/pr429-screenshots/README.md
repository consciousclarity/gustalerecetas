# The diffusion map — screenshots

PR #429. The `/atlas/diffusion/` page, from the **built** site (not a dev
server), against the mock API.

Both shots are full-page. There is no dev toolbar in either, and no
browser extension overlay.

## `diffusion-desktop-1280.png` — 1280 px wide

The desktop view. It shows:

- **The map**, drawn: the OpenStreetMap/CARTO basemap, with the rust-red
  pins for the beats that have coordinates (around Marseille, across
  Southeast Asia, and at Asunción) and the arcs for the movements that
  can be drawn.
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
  a list.
- **The beat list**: all 32 beats, grouped by dish, with the place, the
  date, and the evidence tier — and a *NOT ON THE MAP* badge on the
  beats that have no coordinates.

## `diffusion-mobile-390.png` — 390 px wide

The same page on a phone. The map is drawn, the scrubber is a single
wrapping row of buttons, the list is one column, and nothing overflows
the viewport horizontally.

## What these shots were for

The screenshot gate (`apps/web/scripts/shoot-diffusion-map.mjs`) does not
only photograph — it asserts. It caught the map coming up **blank**:
MapLibre's Web Worker 404s under Astro 7 unless its URL is set with the
bundler's `?url` import, and no axe rule can see an empty grey
rectangle. The map now sets `data-map-state="ready"` on its container
when it has really loaded, and both gates read it.
