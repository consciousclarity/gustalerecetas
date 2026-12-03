# Tom Yum — research depth

The research behind `docs/bundles/tom-yum.depth.yaml`. This is the third depth
bundle and the first whose research layer is **Thai-first**: the primary material
is Thai-language and Thai-publisher, and an English source is used only where a
Thai source does not cover the claim.

## What shipped

The research pool is 32 culture items and 9 venues. The bundle ships a
**curated** subset of them: a dish page is an encyclopedia entry, not a
research record, and a reader who wants to know what tom yum IS should not
have to scroll past thirty culture items to find out.

| row type | researched | shipped | in the bundle |
|---|---|---|---|
| culture items | 32 | **10** | 10 |
| venues | 9 | **5** | 5 |
| sources | 27 read | **11** | 11 |
| lineage links | — | **2** | 2 |
| ingredient links | — | **6** | 6 |
| ingredient categories | — | **12** | 12 |
| journey beats | — | **4** | 4 |
| journey movements | — | **2** | 2 |

The curated culture items by kind:

- `serving` — 4
- `occasion` — 3
- `naming` — 1
- `making` — 1
- `meaning` — 1

All ten curated items are `documented`: curation dropped every `likely` and
`possible` item before it dropped anything else.

The curated venues by role:

- `early_recorded` — 1 (ต้มยำกุ้งบางลำพู)
- `long_standing` — 4 (มิตรโกยัน, เจ๊ไฝ, อัคกี้, บลูเอเลเฟนต์)

Venue status: `operating` — 1 (เจ๊ไฝ, the one venue with a dated status
source); `status not checked` — 4.

### The curation

The selection and, for each dropped item, the reason it was dropped, live in
the generator's input files:

- `.work/research/tom-yum/_culture_curation.json`
- `.work/research/tom-yum-venues/_venue_curation.json`

The generator refuses to build if any staged row is neither kept nor dropped,
so the curation cannot silently lose an item. The pattern in the dropped set
is near-duplication: several items asserted the same fact from a different
source, and a reader does not benefit from reading the same claim twice.

Two drops are worth naming because they were not obvious:

- **ต้มยำเขมร (แกงนอกหม้อ)** is a *different dish* from tom yum kung. The
  1949 book it comes from is the earliest printed source for that dish, not
  for this one, so it was dropped rather than shipped as an origin story.

- **Four of the nine venues are noodle stalls** whose dish happens to be
  tom yum -- ก๋วยเตี๋ยวต้มยำซี่โครง, ก๋วยเตี๋ยวต้มยำสุโล, ผัวกี๊เย็นตาโฟ and an
  unnamed, relocated stall at Wat Phriawas. Their own names say the noodle
  is the dish. Shipping them would present noodle shops as tom yum venues.

## The graph rows

The bundle also carries the Horizon 1 graph data that `/compare` and the
Diffusion Map draw on -- the same shape laksa shipped in PR #392, so the
next build can put tom yum on the same axes as the other two.

| graph row | count |
|---|---|
| `dish_lineages` | 2 |
| `dish_ingredients` | 6 |
| `dish_dish_ingredient_categories` | 12 |
| `dish_journey_beats` | 4 |
| `dish_journey_movements` | 2 |

**Two lineage rows, not one.** The bundle carries `noodle-soup` (the cousin
row live already held) *and* `curry-spiced-stew`. The first is carried
verbatim, so it applies as a no-op; the second is new. A bundle that shipped
only the second would have shown the live row as a DELETE, and the importer
refuses a delete -- correctly, because a bundle a person reviewed must not
be removed by a later bundle without an explicit approval the platform
cannot record.

The two lineages are also the honest answer to "what is tom yum, then":
a hot-and-sour herb soup that is a cousin of the noodle soups it is
served beside, and *not* a curry. The `curry-spiced-stew` row records
exactly that -- no spice paste, no coconut fat in its clear form, acidity
from lime rather than tamarind -- which is the claim that separates it
from laksa's curry register.

**Ingredient and category slugs are resolved against the live catalogue, not
invented.** The live catalogue holds 45 ingredients and 435 ingredient
categories. Six tom yum ingredients exist in it and are shipped: `fish-sauce`,
`makrut-lime-leaves`, `garlic`, `tamarind`, `coconut-milk`, `onion`. Twelve
categories exist and are shipped, including `shrimp`, `shellfish`,
`aromatic-herbs`, `aromatic-base`, `chili`, `garlic-and-similar`,
`shallots-and-similar`, `root-and-rhizome-spices`, `citrus`, `paste`, `fish`
and `spice`.

Tom yum's signature aromatics -- shrimp, galangal, lemongrass -- have **no
ingredient row in the catalogue yet**. They are represented by their CATEGORY
rows and by the reader-facing culture card, not by an invented ingredient
row. Adding those ingredient rows is a separate editorial act against the
catalogue, not something one dish's bundle may smuggle in.

Each ingredient's `preparation_note` is a claim, so each one is traceable to a
shipped source: the Department of Cultural Promotion for the three-seasoning
core, the torn kaffir leaves and the toasted aromatics; the Michelin-listed
Akkee kitchen for the fried shallot in the prawn stock.

## Why Thai-first

The dish is Thai. Its official inscription, its recipe history, its place in
household cooking and its present-day spread all live in Thai sources: the
Department of Cultural Promotion, the Senate's press office, the Ministry of
Foreign Affairs, the government portal, Chulalongkorn and Ramkhamhaeng
university work, and Thai newspaper features on the restaurants that still serve
it. Writing the page from English material alone would have produced a page
that restates what the international press already says about a dish that the
international press generally describes in two paragraphs.

The one place the English material does the work is the UNESCO listing itself
and the knowledge book, which are published in English and English/Thai
parallel, and the two practitioner quotes from the knowledge book, which are
English in the original.

## What the research did NOT claim

- **No inventor.** The research found an explicit statement that the evidence
  does not show who created the dish, and it carried that as its own claim
  rather than as an absence. (Both rows making that claim were dropped in
  curation: it is a caveat about the evidence, not an encyclopedia item, and
  two rows saying it was one too many.)

- **No single origin.** An Indian-influence claim, a Chinese-shop folk story and
  the refutation of that story are three separate sourced claims. They are not
  merged into one verdict.

- **No current operating status, except where a source says so.** Four of the
  five shipped venues carry `status not checked`: their sources are historical
  features and say nothing about the present. Jay Fai is the one venue with a
  dated status source -- a report that retracts the closure announcement and
  says the restaurant is still selling.

- **No continuity claim for the unnamed stall.** The source says the stall
  moved; it does not prove the later operation is the same vendor, so the row
  is named as having no shop name. (That stall was dropped in curation.)

- **No founding year for ต้มยำกุ้งบางลำพู.** The source gives its address and
  opening hours, and no founding year. The 1964 first record is a *royal
  household cookbook*, not that restaurant -- the two are separate facts and
  the bundle keeps them separate.

## Where the evidence lives

- `../tomyum-captures/` -- the raw captures. Every locator in the bundle is a
  verbatim span of text in the capture of the source it names.

- `../tomyum-source-ledger.json` -- every source, its tier, its publisher, and
  every quote the bundle drew from it.

- `../tomyum-source-sheet.md` -- the source sheet, with the tier table and the
  sources that were read but not shipped.

- `../../bundles/tom-yum.depth.yaml` -- the bundle itself.

## How to check it

The bundle is GENERATED, never hand-edited. The staged research is the
record; the bundle is what the record produces.

```
python3 scripts/sync-tomyum-staging.py     # .work/ -> the tracked copy
python3 scripts/build-tomyum-bundle.py     # the tracked copy -> the bundle
python3 scripts/check-bundle-locators.py \
  --bundle docs/bundles/tom-yum.depth.yaml \
  --research docs/research-pilot-phase5/tomyum-captures
```

The staged research lives in two places on purpose:

- `.work/research/tom-yum/` and `.work/research/tom-yum-venues/` -- the
  working record. Research is edited here; it is git-excluded scratch
  space.
- `docs/research-pilot-phase5/tomyum-staging/` -- the tracked copy. This
  is what makes the bundle reproducible: a fresh checkout can regenerate
  the bundle from it, byte for byte, and a reviewer can check what was
  shipped without the machine it was researched on.

`scripts/sync-tomyum-staging.py --check` verifies the two agree, and
fails when they do not. A stale tracked copy is a silent trap: the
generator prefers whichever copy is newer, so the bundle would be
rebuilt from yesterday's research and nobody would notice.

**The generator is deterministic.** It once iterated a `set` of keys to
order the shipped rows, and Python's hash randomization meant a
different bundle -- and a different sha256 -- on every run. That broke
the declaration's binding for no reason and made the bundle impossible to
reproduce. The rows now ship in the staged pool's order, which is the
editor's order, and the bundle is byte-identical across hash seeds and
across a fresh checkout.

The check proves two things: every locator resolves as verbatim text in the
capture of its own source, and no reader-facing field carries a research key or
a derivation note. A locator that points at nothing, or a locator that points
at the wrong capture, fails the check.

The reader-grade ceilings are enforced by the parser itself: a bundle with
more than 12 culture items or more than 6 venues is refused before anything is
applied, so a later dish cannot quietly ship a research record as a page.

## Why Thai-first

The dish is Thai. Its official inscription, its recipe history, its place in
household cooking and its present-day spread all live in Thai sources: the
Department of Cultural Promotion, the Senate's press office, the Ministry of
Foreign Affairs, the government portal, Chulalongkorn and Ramkhamhaeng
university work, and Thai newspaper features on the restaurants that still serve
it. Writing the page from English material alone would have produced a page
that restates what the international press already says about a dish that the
international press generally describes in two paragraphs.

The one place the English material does the work is the UNESCO listing itself
and the knowledge book, which are published in English and English/Thai
parallel, and the two practitioner quotes from the knowledge book, which are
English in the original.

## What the research did NOT claim

- **No inventor.** The research found an explicit statement that the evidence
  does not show who created the dish, and it carried that as its own claim
  rather than as an absence.

- **No single origin.** An Indian-influence claim, a Chinese-shop folk story and
  the refutation of that story are three separate sourced claims. They are not
  merged into one verdict.

- **No current operating status, except where a source says so.** Eight of the
  nine venues carry `status not checked`: their sources are historical features
  and say nothing about the present. Jay Fai is the one venue with a dated
  status source -- a report that retracts the closure announcement and says the
  restaurant is still selling. The Wat Phriawas stall carries `relocated`, because
  its source says it moved.

- **No continuity claim for the unnamed stall.** The source says the stall
  moved; it does not prove the later operation is the same vendor, so the row
  is named as having no shop name.

## Where the evidence lives

- `../tomyum-captures/` -- the raw captures. Every locator in the bundle is a
  verbatim span of text in the capture of the source it names.

- `../tomyum-source-ledger.json` -- every source, its tier, its publisher, and
  every quote the bundle drew from it.

- `../tomyum-source-sheet.md` -- the source sheet, with the tier table and the
  two sources that were read but not shipped.

- `../../bundles/tom-yum.depth.yaml` -- the bundle itself.

## How to check it

```
python3 scripts/check-bundle-locators.py \
  --bundle docs/bundles/tom-yum.depth.yaml \
  --research docs/research-pilot-phase5/tomyum-captures
```

The check proves two things: every locator resolves as verbatim text in the
capture of its own source, and no reader-facing field carries a research key or
a derivation note. A locator that points at nothing, or a locator that points
at the wrong capture, fails the check.
