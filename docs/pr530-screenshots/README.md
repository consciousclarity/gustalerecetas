# WP-V3 Step 2 — the review screenshots

The Culture section and the "What's in it" section, at 390 px and 1440 px,
on the fixtures `docs/design/DISH-PAGE.md` §6 names.

**They were taken against the LOCAL BUILD, never live.**
`BASE_URL=http://127.0.0.1:4334 node scripts/hermes/wp-v3-step2-shots.mjs`

## What is here

| File | The dish | What it is for |
|---|---|---|
| `nasi-goreng-{390,1440}.png` | Nasi Goreng | the rich dish — six culture items |
| `chongqing-hot-pot-{390,1440}.png` | Chongqing Hot Pot | the rich dish, a second one |
| `ramen-japanese-{390,1440}.png` | Ramen Japanese | many forms — seven culture items |
| `bulgur-rtl-{390,1440}.png` | Bulgur | **right to left** |
| `moussaka-greek-sparse-{390,1440}.png` | Moussaka | **sparse** — two culture items, and the Tier-2 layers |
| `bouillabaisse-ingredients-{390,1440}.png` | Bouillabaisse | the ingredient lists |

Each file has a `-culture` and a `-made` crop beside it: the section
itself, rather than the first screen.

## Two fixtures are NOT the ones §6 names, and why

**`maqluba` → `bulgur` (the right-to-left fixture).**
§6 names `maqluba`. `maqluba` is **not in the committed mock capture**
(115 published dishes, captured 2026-12-15), so there is no page to
build and nothing to photograph.

`bulgur` **is** in the capture, and it carries the thing the RTL fixture
is *for*: an Arabic **endonym** — `برغل`, language `ar`, script `Arab`,
`kind: endonym`, `isPrimary: true`. So the native name renders in its own
script with `dir="rtl"` and a bidi isolate.

It is a real endonym and not a machine translation, which matters:
**every** dish in the capture has a machine-translated Arabic name, so
"has an Arabic name" would prove nothing. What makes `bulgur` the RTL
fixture is that its Arabic name is the dish's **own** name.

**A dish of its own for the ingredient lists.**
95 of the 100 built dishes have **no ingredient rows**, so the "What's in
it" section is EMPTY on most of them and the section cannot be seen at
all. `moussaka-greek` (23 rows) and `bouillabaisse` (10 rows) have them.

## The Culture data is a fixture

The committed capture carries **no `depth` key**, so every dish's depth
fetch 404s in a mock build and the Culture section renders **nothing** —
and a section that renders nothing cannot be photographed.

`apps/web/scripts/mock-depth-fixture.json` fills that gap. It is a
fixture: it never leaves the machine, and the mock serves it only when
the file is beside the capture.

## What the screenshots caught

Three real defects, all found by **looking at them** rather than by a
passing test:

1. **The "Ingredients" list repeated every ingredient the Tier-2 layers
   had just shown.** The page printed the same twenty names twice, under
   two headings, and a reader could not tell whether the two were the
   same claim or two. §4.4's rule — "only what is not in the legend" —
   applies to the layers too, and the two lists have to be disjoint.

2. **The community account was confined to one column.** §4.3 says
   "full width", and it is a reader's own account of the dish: it is set
   in the display face at the display size, and it is meant to be read as
   a single breath across the page.

3. **A tier with one item left an empty column beside it.** A two-column
   grid with one word in it reads as a broken layout, so the list is
   `auto-fit` with a minimum — two columns where two will fill, one where
   one will.

The crop was also tightened: the first crop started exactly at the
section's left edge, and the review read the result as "the left edge is
clipped". The page was fine; the crop had eaten the first few pixels.
The crop now takes a margin, so a reviewer can tell a clipped page from a
tight crop.
