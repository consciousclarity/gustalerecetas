# Deterministic Screenshot Tests (DESIGN.md §7, Step V5)

`pnpm test:screenshots` captures 22 full-page screenshots (11 routes × 2 widths) of the mock-data static build (`apps/web/dist/`) and compares them byte-for-byte against baselines in `scripts/screenshots/baselines/`.

## Covered routes & widths

- **Widths:** `390 px` (`390×844`) and `1440 px` (`1440×900`)
- **Routes:**
  - `/dishes/bouillabaisse` (`dish-rich`) — rich dish fixture
  - `/dishes/pindang` (`dish-sparse`) — sparse dish fixture
  - `/ar/dishes/bulgur` (`dish-ar`) — Arabic RTL dish page
  - `/` (`home`)
  - `/dishes` (`dishes`)
  - `/atlas` (`atlas`)
  - `/recipes` (`recipes`)
  - `/compare/?a=laksa&b=tom-yum` (`compare`) — side-by-side comparison (served via local mock API)
  - `/routes/curry-spiced-stew` (`route`) — thread scroll-story page
  - `/ingredients/fish-sauce` (`ingredient`) — ingredient page
  - `/places/greece` (`place`) — place page

## Determinism rules

1. **Mock data only:** Served from `apps/web/dist/` over a local HTTP server; all external network requests are aborted. Offline `/media/*` paths return a deterministic 1×1 archival-well PNG.
2. **Fixed clock:** `Date` is frozen to `2026-12-25T12:00:00.000Z`.
3. **Animations off:** `reducedMotion: "reduce"`, `animations: "disabled"`, and injected CSS zeroing all transitions/animations.
4. **Fonts loaded:** Awaits `document.fonts.ready` and image decoding before capture.
5. **Map tiles hidden:** External tile URLs are aborted and `.maplibregl-canvas` is hidden so GPU/tile variation cannot cause pixel noise.

## Usage

```bash
# 0. One-time browser setup on a fresh machine
pnpm exec playwright install chromium

# 1. Build the geo site against the mock API
node apps/web/scripts/mock-api.mjs --port 8742 &
MOCK_PID=$!
node apps/web/scripts/wait-for-api.mjs http://127.0.0.1:8742
PUBLIC_DOMAIN=geo PUBLIC_API_BASE=http://127.0.0.1:8742 pnpm --filter @gustale/web run build:geo
kill $MOCK_PID

# 2. Run the screenshot regression check
pnpm test:screenshots

# 3. Update baselines after an intentional design change
pnpm test:screenshots -- --update
```

You can also point the script at another worktree's build:

```bash
pnpm test:screenshots -- --dist /path/to/other-worktree/apps/web/dist
```
