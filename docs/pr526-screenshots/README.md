# WP-V3 Step 1 — the review screenshots

The first screen and the rail, on the fixtures `docs/design/DISH-PAGE.md`
§6 names, at the two widths the design names.

**They were taken against the LOCAL BUILD, never live.**
`BASE_URL=http://127.0.0.1:4333 node scripts/hermes/wp-v3-step1-shots.mjs`

## What is here

| File | The dish | What it is for |
|---|---|---|
| `nasi-goreng-{390,1440}.png` | Nasi Goreng | the rich dish — the full first screen |
| `chongqing-hot-pot-{390,1440}.png` | Chongqing Hot Pot | the rich dish, a second one |
| `ramen-japanese-{390,1440}.png` | Ramen Japanese | the dish with many forms |
| `bulgur-rtl-{390,1440}.png` | Bulgur | **right to left** — the Arabic endonym |
| `moussaka-greek-sparse-{390,1440}.png` | Moussaka | the **sparse** dish — the empty states |
| `bouillabaisse-ingredients-{390,1440}.png` | Bouillabaisse | the **ingredient chips** and the `+N` |

Each file has a `-rail` companion: a crop of the rail alone.

## Two fixtures are NOT the ones §6 names, and why

**`maqluba` → `bulgur` (the right-to-left fixture).**
§6 names `maqluba`. `maqluba` is **not in the committed mock capture**
(115 published dishes, captured 2026-12-15), so there is no page to
build and nothing to photograph.

`bulgur` **is** in the capture, and it carries the thing the RTL
fixture is *for*: an Arabic **endonym** — `برغل`, language `ar`, script
`Arab`, `kind: endonym`, `isPrimary: true`. So the native name renders
in its own script with `dir="rtl"` and a bidi isolate.

It is a real endonym and not a machine translation, which matters:
**every** dish in the capture has a machine-translated Arabic name, so
"has an Arabic name" would prove nothing. What makes `bulgur` the RTL
fixture is that its Arabic name is the dish's **own** name.

**The ingredient chips needed a dish of their own.**
§6's five fixtures do not cover the chips: **95 of the 100** built
dishes in the capture have **no ingredient rows at all**, so a fixture
set without one of these shows a first screen with the chips *missing*
and a reviewer cannot tell a missing feature from a dish with no data.
`bouillabaisse` has ten ingredient rows, so it shows six chips and the
`+4 more`.

## What the screenshots caught

Two real defects, both found by LOOKING at them rather than by a
passing test:

1. **The H1 was BELOW the cover instead of beside it.** The cover was
   given `grid-row: 3`, so the two-column grid placed the image in the
   second column but left the text in the first column's own rows — the
   reader met the photograph before the dish's name.
2. **The document scrolled sideways by 341 px on a 390 px phone.** A
   grid's implicit column is sized to its content, and the content
   included the cover image's 693 px intrinsic width, so the column
   grew to 695 px and every piece of the first screen ran off the
   right edge. `minmax(0, 1fr)` plus `min-width: 0` on the items is
   the fix.

Both are recorded in the stylesheet, next to the rule that fixes them.
