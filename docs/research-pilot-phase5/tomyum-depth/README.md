# Tom Yum — research depth

The research behind `docs/bundles/tom-yum.depth.yaml`. This is the third depth
bundle and the first whose research layer is **Thai-first**: the primary material
is Thai-language and Thai-publisher, and an English source is used only where a
Thai source does not cover the claim.

## What shipped

| row type | shipped | in the bundle |
|---|---|---|
| culture items | **31** | 31 |
| venues | **9** | 9 |
| sources | **25** | 25 of 27 read |

Culture items by kind:

- `meaning` — 11
- `serving` — 7
- `occasion` — 5
- `making` — 4
- `community_account` — 3
- `naming` — 1

Confidence:

- `documented` — 23
- `likely` — 7
- `possible` — 1

Venue roles:

- `early_recorded` — 1
- `long_standing` — 8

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
