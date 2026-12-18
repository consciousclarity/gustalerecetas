# WP-V3 Step 3 — "Where it belongs" screenshots

The captures for **WP-V3 Step 3** (DISH-PAGE.md §4.5): the place list beside
the map, the historic venues, and the "Find it near you" band.

## What these are

LOCAL BUILDS of the branch, taken against the **mock API**
(`apps/web/scripts/mock-api.mjs` serving the committed capture
`apps/web/scripts/mock-api-data.json`) with
`BUILD_DATA_SOURCE=mock`. Nothing here comes from the live site, and
nothing in this PR touched the live database, the VPS or MinIO.

They were taken with `scripts/hermes/wp-v3-step3-shots.mjs`:

```
BASE_URL=http://127.0.0.1:4334 SHOT_DIR=/tmp/wp-v3-step3-shots \
  node scripts/hermes/wp-v3-step3-shots.mjs
```

**The map is a live tile map.** The script scrolls each map into view
and waits for `.dp-map__canvas.is-ready` before shooting, so a shot is
never of the "Loading the map…" state.

### A preview-server fix these captures depend on

`scripts/hermes/serve-dist.mjs` had no MIME entry for `.mjs`, so
MapLibre's Web Worker was served as `application/octet-stream` and the
browser refused to run it:

```
Error: Worker failed to load. Check that the worker URL is correct.
```

Every MapLibre map in the preview therefore showed its own fallback and
never painted a tile. The fix is one line in the serve script's MIME
table. It is a **preview** fix, not a site fix — the production
container serves `.mjs` as JavaScript already.

## The fixtures, and what each one shows

| Fixture | File prefix | What it shows |
| --- | --- | --- |
| `nasi-goreng` | `nasi-goreng` | The legacy group, two ordinary venues, the map with its teal mark over Indonesia, and the "Before you order" questions. |
| `chongqing-hot-pot` | `chongqing-hot-pot` | The **"Places of related dishes"** group with its dashed mark, and the **competing claims**: two venues both credited with the dish, under a Disputed label, with no winner. |
| `ramen-japanese` | `ramen-japanese` | One venue whose status was checked more than 12 months ago, so it reads **"Status not checked"**. |
| `bulgur` | `bulgur-rtl` | The right-to-left fixture. |
| `moussaka-greek` | `moussaka-greek-sparse` | The **sparse** one: no venues at all, so the "Historic venues" H3 must not appear. There are no `-venues` crops for it, and that is the point. |

### Two substitutions, and why

* **`maqluba` → `bulgur`.** `maqluba` is not in the committed capture,
  so it has no page to shoot. `bulgur` stands in — and it is the RIGHT
  substitute, because its Arabic name is a true **endonym**
  (`kind: endonym`), not a machine translation. Every other dish in the
  capture has a machine-translated Arabic name, so "has an Arabic name"
  would prove nothing; "has a name a speaker would recognise at home"
  does.
* **The venues and the practice questions are FIXTURES.** They live in
  `apps/web/scripts/mock-depth-fixture.json`, which never leaves the
  machine. The live API does not yet ship historic venues with a
  `credited_with` role, nor the authored practice questions, so the
  fixture is what makes the competing-claims path and the "Before you
  order" block visible at all.

## The crop names

Each fixture has a full-page shot at 390 px and 1440 px, plus three
crops taken from the viewport with a 24 px margin on the left:

* `-where` — the list beside the map.
* `-venues` — the historic venues. Absent for `moussaka-greek`, which
  has none.
* `-nearby` — the "Find it near you" band on the ink ground.

## What the captures cannot show

* **The live site's tiles.** These are CARTO/OSM tiles in a local
  build.
* **The live site's content.** Every dish's places, venues and
  questions here are the capture's or the fixture's.
* **A dish with a documented origin.** The origin pin appears only when
  the record documents the origin (§4.5), and **no** fixture has a
  documented origin — so **no capture shows the origin pin**. The rule
  is enforced in the page and asserted in
  `apps/web/src/lib/designLaneStep3.test.ts`.
