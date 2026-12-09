# Phase C — the archival monograph style, and the Tier-2 Component Stack

Screenshots for PR #463. Captured from the local `astro dev` preview
(`PUBLIC_DOMAIN=geo`) against the live API, read-only.

| File | Dish | Width | What it proves |
|---|---|---|---|
| `laksa-1280.png` | laksa | 1280 | The new Tier-2 Component Stack: four layers, the botanical layer marks, and the `OPTIONAL` chips. |
| `laksa-390.png` | laksa | 390 | The same stack at phone width — no clipped text, no clipped chip, no horizontal overflow. |
| `chongqing-hot-pot-1280.png` | chongqing-hot-pot | 1280 | The **existing** interactive anatomy, with its numbered markers on the drawing — preserved, not replaced by the stack. |
| `chongqing-hot-pot-390.png` | chongqing-hot-pot | 390 | The same drawing at phone width. |
| `moussaka-greek-1280.png` | moussaka-greek | 1280 | The **universal** fallback on an ordinary dish: three layers, populated by the taxonomy, with no slug-specific branch anywhere. |
| `moussaka-greek-390.png` | moussaka-greek | 390 | The same fallback at phone width. |

## How they were taken

`scripts/hermes/phase-c-archival-shots.mjs`, which is committed with
this PR:

- the Astro **dev toolbar is removed from the DOM**, not hidden with CSS
  — it lives in a shadow root, and a toolbar hidden with `visibility`
  still casts a shadow into the capture. The removal runs twice,
  because Astro's dev client mounts the toolbar asynchronously and
  undoes a single removal, and the count is taken **after** the
  removal;
- each shot **scrolls its subject into view** and then **asserts** that
  it is in frame and **not under the sticky header** — a screenshot of
  the wrong section is worse than no screenshot;
- the scroll is taken, settled, and taken **again**, because the page
  may have grown while the islands hydrated;
- **horizontal overflow is measured** on every dish at 320, 390, 768
  and 1280 — 320 and 768 are measured but not captured.

To regenerate:

```bash
cd apps/web
PUBLIC_API_BASE=https://api.gustale.com PUBLIC_DOMAIN=geo \
  pnpm exec astro dev --host 127.0.0.1 --port 4321

# in another shell
export LD_LIBRARY_PATH="$HOME/.local/chromium-libs:$LD_LIBRARY_PATH"
BASE_URL=http://127.0.0.1:4321 \
  OUT_DIR=docs/pr463-screenshots \
  node scripts/hermes/phase-c-archival-shots.mjs
```
