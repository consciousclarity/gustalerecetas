# WP-V3 Step 4 — History: the screenshots

The 390 px and 1440 px captures of the History section for PR #533
(`feat/design-v3-step4-history`), built against the committed mock API
capture.

## What each cut is

| Suffix | What it shows |
|---|---|
| `-history` | The whole `.dp-history__layout` — the map **and** the section, side by side at 1440 px and stacked at 390 px. |
| `-chapters` | The `.dp-journey` map wrapper on its own, with the summary line and the phone's button. |
| `-map` | The map frame alone, so a missing mark can be told apart from a crop that cut it off. |

## The fixtures, and what each one proves

| Fixture | What it shows |
|---|---|
| `nasi-goreng` | **The name over time** — three forms in a row, joined by thin rules, no arrows — and the dashed **gap box** with "Searched: … (2026-11)." and "Add a source →". |
| `chongqing-hot-pot` | Nine chapters, and the **conflicting stories**: the block opens with "These accounts conflict. Each is shown with its source; none is preferred." and both accounts are shown, neither preferred. |
| `bouillabaisse` | **The map fixture** — seven located chapters and three recorded movements. It is the one dish in the capture whose chapters carry coordinates, so it is the only fixture where the map has points and lines to draw. |
| `ramen-japanese` | One story and **no** conflict sentence — the conflict line appears only when the accounts actually conflict. |
| `bulgur` | The right-to-left fixture (`bulgur` stands in for `maqluba`, which is not in the capture; `bulgur`'s Arabic name is a true endonym, not a machine translation). |
| `moussaka-greek` | The sparse dish: no chapters, no name trail, no stories, no gap. The section still shows, because a section that disappears is a reader who cannot tell "no history" from "not looked". |

## Reproducing them

```bash
node apps/web/scripts/mock-api.mjs &          # the committed capture, on :8742
cd apps/web && PUBLIC_DOMAIN=geo BUILD_DATA_SOURCE=mock \
  PUBLIC_API_BASE=http://127.0.0.1:8742 ./node_modules/.bin/astro build
cd ../.. && node scripts/hermes/serve-dist.mjs 4335 apps/web/dist &
node scripts/hermes/wp-v3-step4-shots.mjs     # into /tmp/wp-v3-step4-shots
```

## Two notes on the captures

**The map is waited for, not assumed.** It is a `client:visible` island, so it hydrates when it scrolls into view and its Web Worker has to load before a tile paints. The script scrolls the map into view and waits for `.dp-jmap__canvas.is-ready`. A capture taken at first paint shows "Loading the map…", which looks like a broken map and is not one.

**The site's fixed header is made static for the map crop.** The header covers the top of any element screenshot whose element starts near the top of the viewport — and the map's frame does — so the crop would show the header with a sliver of map under it, and the map's "Skip the map" link would be invisible in the capture. Making the header static changes the crop, not the page.
