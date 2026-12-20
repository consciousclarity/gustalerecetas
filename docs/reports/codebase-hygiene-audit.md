# Codebase Hygiene & Bloat Audit Report

**Date:** 2026-12-20  
**Base commit:** `origin/main` (`a3f60151`)  
**Scope:** Read-only audit of web CSS bloat (`apps/web/src/styles/`) and workspace TypeScript version skew, plus summary of companion hygiene tracks.  
**Lane respect:** Per `docs/design/DESIGN.md` §4, no files in `docs/design/`, `apps/web/src/styles/`, or page layouts were modified. All CSS items below are **proposals for Alejandro's Design-lane approval**.

---

## 1. Executive Summary

| Finding | Current Measurement | Root Cause | Recommended Action |
|---|---|---|---|
| `apps/web/src/styles/noto.css` | **1,272,389 B (1.27 MB)** · 11,636 lines · 1,452 `@font-face` rules | 4 CJK families × 3 static weights (`400;500;700`) × ~101–124 `unicode-range` slices = 97.3% of the file, unconditionally `@import`ed by `global.css` on every page | **Design-lane PR:** Switch CJK to variable fonts (`wght@400..700`, −66% CSS size) and/or split per-script CSS loaded only when needed |
| `apps/web/src/styles/global.css` | **216,727 B (212 KB)** · 8,586 lines · 88 sections · 8 duplicate selectors | Monolithic catch-all stylesheet loaded by `Layout.astro` and `AdminLayout.astro`; holds both core design tokens and legacy page-specific rules | **Design-lane PR (during WP-V4):** Extract `base.css` (reset, tokens, typography, evidence labels) and migrate page-specific rules out as V4 progresses |
| `apps/web/src/styles/dish-page.css` | **100,424 B (98 KB)** · 3,954 lines · 44 sections · 0 `!important` | All dish-page sections + shared primitives (`Section`, `EmptyState`, `SabiNote`, `DishCard`) live in one file; `home.css` also depends on it | **Design-lane PR (post-V3):** Extract shared primitives into `styles/primitives.css` and split dish sections into `styles/dish/*.css` partials |
| TypeScript version skew | Root, `api`, `db`, `sourcing`, `ui`: **`^7.0.2`** · `apps/web`: **`^6.0.3`** | `@astrojs/check@0.9.12` declares `peerDependencies: { "typescript": "^5.0.0 || ^6.0.0" }` | Keep pin intentionally until `@astrojs/check` adds TS 7 peer support; track in a single follow-up issue |

---

## 2. CSS Bloat Audit (Read-Only)

### 2.1 Full Stylesheet Inventory (`apps/web/src/styles/`)

| File | Size (Bytes) | Lines | `@font-face` | `@import` | CSS Custom Properties |
|---|---:|---:|---:|---:|---:|
| `noto.css` | 1,272,389 | 11,636 | 1,452 | 0 | 0 |
| `global.css` | 216,727 | 8,586 | 1 | 3 | 67 |
| `dish-page.css` | 100,424 | 3,954 | 0 | 0 | 8 |
| `field-guide.css` | 51,020 | 1,949 | 0 | 0 | 5 |
| `admin.css` | 28,607 | 1,307 | 0 | 0 | 37 |
| `home.css` | 22,259 | 832 | 0 | 0 | 1 |
| `thread.css` | 20,834 | 947 | 0 | 0 | 0 |
| `recipes-island.css` | 20,305 | 1,040 | 0 | 0 | 16 |
| `recipe-hub.css` | 18,460 | 653 | 0 | 0 | 0 |
| `compare.css` | 18,359 | 807 | 0 | 0 | 10 |
| `dishes.css` | 17,364 | 651 | 0 | 0 | 0 |
| `atlas.css` | 15,265 | 669 | 0 | 0 | 0 |
| `masthead.css` | 13,850 | 478 | 0 | 0 | 1 |
| `atlas-island.css` | 12,667 | 676 | 0 | 0 | 29 |
| `a2ui-explore.css` | 12,577 | 694 | 0 | 0 | 1 |
| `diffusion-map.css` | 10,684 | 482 | 0 | 0 | 0 |
| `brand-fonts.css` | 7,852 | 202 | 19 | 1 | 0 |
| `a2ui-draft.css` | 4,773 | 242 | 0 | 0 | 0 |
| `recipes-theme.css` | 3,343 | 77 | 0 | 0 | 4 |
| `tokens.css` | 1,087 | 29 | 0 | 0 | 17 |

The top three files (`noto.css`, `global.css`, `dish-page.css`) account for **1.59 MB (85%)** of the 1.87 MB total CSS source in `apps/web/src/styles/`.

---

### 2.2 Why `noto.css` Is 1.27 MB

`scripts/fetch_noto_fonts.mjs` fetches `@font-face` declarations from the Google Fonts CSS API for 9 Noto families. Each CJK family is requested with **three static weights (`400;500;700`)**, and Google Fonts splits each weight into 101–124 `unicode-range` blocks:

| Font Family | Weights Requested | `@font-face` Blocks | Size (KB) | Share of `noto.css` |
|---|---|---:|---:|---:|
| `Noto Sans TC` | 400, 500, 700 | 324 (108 × 3) | 338.6 KB | 27.3% |
| `Noto Sans JP` | 400, 500, 700 | 372 (124 × 3) | 309.8 KB | 24.9% |
| `Noto Sans SC` | 400, 500, 700 | 303 (101 × 3) | 305.6 KB | 24.6% |
| `Noto Sans KR` | 400, 500, 700 | 372 (124 × 3) | 253.4 KB | 20.4% |
| `Noto Naskh Arabic` | 400, 500, 700 | 15 (5 × 3) | 12.9 KB | 1.0% |
| `Noto Sans` (Latin/Greek/etc.) | 400, 500, 600, 700 | 32 (8 × 4) | 9.2 KB | 0.7% |
| `Noto Serif` | 400, 600 | 16 (8 × 2) | 6.0 KB | 0.5% |
| `Noto Sans Devanagari` | 400, 500, 700 | 9 (3 × 3) | 3.3 KB | 0.3% |
| `Noto Sans Thai` | 400, 500, 700 | 9 (3 × 3) | 3.0 KB | 0.2% |
| **Total** | | **1,452** | **1,241.8 KB** (1,272,389 B) | **100%** |

**Impact:** `global.css` imports `./noto.css` unconditionally (`@import "./noto.css";`). Although browsers only download `.woff2` files for matching `unicode-range` glyphs, **every page load** — including Latin-only pages — ships, parses, and retains 1,452 `@font-face` rules (~1.27 MB uncompressed) in the global stylesheet bundle.

**Design-Lane Proposals (for Alejandro's approval):**
1. **Proposal CSS-1a (Quick win — ~66% reduction, zero visual change):** Update `scripts/fetch_noto_fonts.mjs` to request variable weight ranges (`wght@400..700`) for `Noto Sans SC/TC/JP/KR` (or drop weight `500` if unused in CJK). Collapsing 3 static weights into 1 variable range per `unicode-range` slice cuts `noto.css` from ~1.27 MB (1,452 blocks) to **~425 KB (~490 blocks)**.
2. **Proposal CSS-1b (High impact — ~97% reduction on non-CJK pages):** Split the generated output into:
   - `noto-core.css` (~34 KB: Latin, Arabic, Devanagari, Thai) imported in `global.css`
   - `noto-cjk-sc.css`, `noto-cjk-tc.css`, `noto-cjk-jp.css`, `noto-cjk-kr.css` loaded conditionally by locale (`zh`, `ja`, `ko`) and on dish pages whose `dish_names` contain CJK codepoints (known statically at Astro SSG build time).

---

### 2.3 Why `global.css` Is 216 KB (8,586 lines)

- `global.css` is imported by `Layout.astro` and `AdminLayout.astro` and serves as the legacy catch-all stylesheet for the entire site (88 major sections, 33 `@media` blocks, 7 `!important` overrides).
- It mixes **foundational rules** (lines 1–498: ADR-003 font stacks, 67 design tokens, evidence labels, archival plate palette, base reset, focus/link/button/form/card primitives) with **~8,000 lines of page- and island-specific styles** (view switcher, map explorer, browse toolbar, search hits, modals, legacy dish/recipe views).
- It contains **8 duplicate exact selectors**: `body` (×2), `.browse-search-field:focus-visible` (×2), `.places-list` (×2), `.filt-select` (×2), `.idx-row` (×2), `.gs-hit-name` (×2), `.browse-toolbar-island` (×2), `.gst-locales__suggested` (×2).

**Design-Lane Proposal (CSS-2):**
- Align with WP-V4 (`docs/design/DESIGN.md` §7): extract lines 1–498 into `styles/base.css` (reset, tokens, typography, evidence labels, base controls) and move page-specific blocks out into their respective page stylesheets as each page is migrated in V4, bringing them under `scripts/design/check-design-css.mjs`.

---

### 2.4 Why `dish-page.css` Is 100 KB (3,954 lines)

- `dish-page.css` is well-disciplined (`0 !important`, guarded by `scripts/design/check-design-css.mjs`, only 2 duplicate exact selectors: `.dp-map__credit a` and `.dp-sources__supports`).
- Its size reflects holding **both** shared design-system primitives (`Section`, `EmptyState`, `SabiNote`, `DishCard`, `InkRule`, lines 1–300) **and** all 8 dish-page sections (first screen, culture, anatomy, where it belongs + map + venues, history/journey, variants, connections, recipes, sources) in a single file.
- Notably, `home.css` and `components/dish/{Section,EmptyState,SabiNote,DishCard}.astro` reference `dish-page.css`, coupling non-dish pages to dish-page-specific rules.

**Design-Lane Proposal (CSS-3):**
- Once WP-V3 completes, extract lines 1–300 into `styles/primitives.css` (so `home.css` and future V4 pages do not pull in dish-page CSS) and split the dish sections into `styles/dish/*.css` partials, extending `scripts/design/check-design-css.mjs` to cover `styles/primitives.css` and `styles/dish/`.

---

## 3. TypeScript Version Skew Audit

### 3.1 Measured Versions Across Workspaces

| Package | `typescript` Constraint | Related Tooling |
|---|---|---|
| Root (`package.json`) | `^7.0.2` | `@biomejs/biome: 2.6.10` |
| `@gustale/api` (`apps/api/package.json`) | `^7.0.2` | `tsx: ^4.23.15`, `vitest: ^5.1.2` |
| `@gustale/db` (`packages/db/package.json`) | `^7.0.2` | `drizzle-kit: ^0.31.11`, `vitest: ^5.1.2` |
| `@gustale/sourcing` (`packages/sourcing/package.json`) | `^7.0.2` | — |
| `@gustale/ui` (`packages/ui/package.json`) | `^7.0.2` | — |
| `@gustale/web` (`apps/web/package.json`) | **`^6.0.3`** | `astro: ^7.5.1`, `@astrojs/check: ^0.9.12` |

### 3.2 Root Cause

Inspecting `apps/web/node_modules/@astrojs/check/package.json` (`@astrojs/check@0.9.12`):

```json
{
  "peerDependencies": {
    "typescript": "^5.0.0 || ^6.0.0"
  },
  "dependencies": {
    "@astrojs/language-server": "^2.17.3"
  }
}
```

`@astrojs/check` (which powers `astro check` via `scripts/check-web-typecheck-baseline.py`) does **not** yet support TypeScript 7 (`^7.0.0`). Pinning `apps/web` to `typescript: ^6.0.3` is therefore **intentional and currently required** to keep `pnpm --filter @gustale/web typecheck` working.

### 3.3 Risk & Recommended Follow-Up

- **Risk:** Workspace packages (`@gustale/ui`, `@gustale/db`) are compiled and typechecked with TS 7.0.2, while `apps/web` typechecks imports from `@gustale/ui` with TS 6.0.3. Any TS 7-specific syntax or emitted `.d.ts` feature incompatible with TS 6 would break `apps/web` typecheck.
- **Recommendation (Code-lane follow-up):**
  1. Keep `apps/web` on `typescript: ^6.0.3` until `@astrojs/check` publishes a release with `typescript: "... || ^7.0.0"` in `peerDependencies`.
  2. When `@astrojs/check` adds TS 7 support, bump `apps/web/package.json` to `^7.0.2` in a dedicated PR and verify `pnpm --filter @gustale/web typecheck` (against `scripts/web_typecheck_baseline.json`) and `pnpm --filter @gustale/web build`.

---

## 4. Recommended Follow-Up PR Sequence

| Priority | Lane | Proposed PR | Decision Needed From Alejandro |
|---|---|---|---|
| 1 | Design | **CSS-1a/1b:** Variable-weight CJK + per-script split for `noto.css` via `scripts/fetch_noto_fonts.mjs` | Choose Option 1a (variable fonts, −66%), Option 1b (per-script conditional loading, −97% on Latin pages), or both |
| 2 | Design | **CSS-3:** Extract `styles/primitives.css` from `dish-page.css` and split dish sections into `styles/dish/*.css` | Approve timing (after WP-V3 closes) |
| 3 | Design | **CSS-2:** Extract `styles/base.css` from `global.css` and retire duplicate selectors as WP-V4 migrates pages | Approve as part of WP-V4 roadmap |
| 4 | Code | **TS-1:** Align `apps/web` `typescript` to `^7.0.2` once `@astrojs/check` supports TS 7 | No action needed now; monitor `@astrojs/check` releases |
