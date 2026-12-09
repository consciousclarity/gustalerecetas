# Phase C — the archival monograph style, and the Tier-2 Component Stack

Screenshots for PR #463. Captured from the local `astro dev` preview
(`PUBLIC_DOMAIN=geo`) against the live API, read-only.

| File | Dish | Width | What it proves |
|---|---|---|---|
| `laksa-1280.png` | laksa | 1280 | The new Tier-2 Component Stack: **three** layers (01, 02, 04), the botanical layer marks, the per-layer accent rules, and the `OPTIONAL` chips. |
| `laksa-390.png` | laksa | 390 | The same stack at phone width — the heading fully clear of the sticky bars, no clipped text, no clipped chip, no horizontal overflow. |
| `chongqing-hot-pot-1280.png` | chongqing-hot-pot | 1280 | The **existing** interactive anatomy: the whole drawing with all **8** numbered markers, beside its numbered legend — preserved, not replaced by the stack. |
| `chongqing-hot-pot-390.png` | chongqing-hot-pot | 390 | The same drawing at phone width, now **full width** with its 8 markers, and the legend stacked beneath it. |
| `moussaka-greek-1280.png` | moussaka-greek | 1280 | The **universal** fallback on an ordinary dish: **four** layers (01, 02, 03, 04), populated by the taxonomy, with no slug-specific branch anywhere. |
| `moussaka-greek-390.png` | moussaka-greek | 390 | The same fallback at phone width. |

## What each dish shows

The layers are numbered by their ROLE, so a dish does not always
show all four. Where one is absent, the page says so.

**laksa — three layers.** `01 Base & Medium`: Coconut milk, Tomato
paste (optional). `02 Aromatics & Seasoning`: Tamarind. `04 Optional &
Finishing`: Fish sauce (optional). There is **no `03`**, and the page
says why: *"Layer 03 is not shown: everything that would have gone in
it is optional."* The fish sauce is in the live ingredient table under
the category `fish` — a raw-protein category — so on its own it would
have been the dish's "core", which is a claim the dish's own data does
not support. It is optional, so it is filed as optional.

**moussaka-greek — four layers.** `01 Base & Medium`: Béchamel sauce,
Milk, Butter, Olive oil, Tomato paste (optional). `02 Aromatics &
Seasoning`: Onion, Garlic, Salt, Black pepper, Bay leaf, Nutmeg,
Cinnamon, Allspice. `03 Core & Carrier`: Eggplant, Lamb minced, Tomato,
Potato, Carrot (optional), Egg, Flour, Kefalotyri, Beef minced (lamb
alternative, optional). `04 Optional & Finishing`: Parsley.

**chongqing-hot-pot — the interactive anatomy**, not the stack. It has
a hand-authored drawing with 8 markers, and this change leaves it
alone.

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
  it is in frame and **not under the sticky bars** — a screenshot of the
  wrong section is worse than no screenshot;
- the pad clears **BOTH** sticky bars — the site header, and the dish
  section rail (`.dsn`), which is sticky directly below the header on
  a phone. Both are **measured from the live DOM**, and the rail's
  pinned bottom is computed from its CSS `top` offset and its own
  height, because a sticky element's live rect is still at its natural
  position before the scroll;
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
