# WP-V3 Step 1 — review screenshots (PR #527)

The first screen, the sticky rail (desktop vertical sidebar ≥ 1200 px and mobile horizontal sticky bar < 1200 px), and the section shells on the fixtures `docs/design/DISH-PAGE.md` §6 names, at 390 px and 1440 px.

**Taken against the local mock-data build, never live.**
`BASE_URL=http://127.0.0.1:4333 SHOT_DIR=docs/pr527-screenshots node scripts/hermes/wp-v3-step1-shots.mjs`

## What is here

| File | Dish | What it verifies |
|---|---|---|
| `nasi-goreng-{390,1440}{,-scrolled}.png` | Nasi Goreng | Rich dish — two-column 5fr/7fr first screen, breadcrumb `Dishes › Fried Rice › Nasi Goreng`, `Eat it` action pill, Sabi line, facts table, sticky rail after scroll |
| `chongqing-hot-pot-{390,1440}{,-scrolled}.png` | Chongqing Hot Pot | Second rich dish — first screen + sticky rail after scroll |
| `ramen-japanese-{390,1440}{,-scrolled}.png` | Ramen Japanese | Many forms — first screen + sticky rail after scroll |
| `bulgur-rtl-{390,1440}{,-scrolled}.png` | Bulgur | Right-to-left — Arabic endonym `برغل` (`lang="ar"`, `dir="rtl"`, `unicode-bidi: isolate`, `justify-self: start`) |
| `moussaka-greek-sparse-{390,1440}{,-scrolled}.png` | Moussaka | Sparse dish — first screen + sticky rail + compact empty states |
| `bouillabaisse-ingredients-{390,1440}{,-scrolled}.png` | Bouillabaisse | `Made with` ingredient chips (6 chips + `+4 more`), 48 px mobile action pills, `Follow its history` link |

## Fixture substitutions (unchanged from initial PR)

- **`maqluba` → `bulgur`**: `maqluba` is not in the committed mock capture (115 published dishes), whereas `bulgur` carries a genuine Arabic endonym (`برغل`, `kind: endonym`, `isPrimary: true`).
- **`bouillabaisse` added for ingredient chips**: 95 of 100 built dishes in the capture have no ingredient rows; `bouillabaisse` has 10 rows and exercises both the 6-chip cap and the `+4 more` jump link.
