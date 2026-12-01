# THE DISH READER — a proposal for five new sections on the dish page

**Status:** proposal — the content fixes are on the branch, nothing is built, nothing is live
**Pilot dish:** `chongqing-hot-pot`
**Depends on:** PR #373 (the 21 sources and the depth rows) — which stays unapplied until this ships
**Owner:** Alejandro

---

## 1. What is being asked for

Five new sections on the dish page:

| # | Section | Reads from |
|---|---|---|
| 1 | **Culture** | `dish_culture_items` + translations |
| 2 | **Where to eat it** | `dish_venues` + translations |
| 3 | **Name trail** | `dish_journey_name_forms` |
| 4 | **Stories** | `dish_journey_stories` |
| 5 | **Anatomy** | `dish_anatomy_parts` + one media asset |

Today nothing reads these six tables. They exist; no page shows them.

---

## 2. The three content fixes (done, on the branch)

### Fix 1 — one story, one place

The Ma brothers' founding was in **Culture**, twice. It moves:

- **Venues** — one row, `马记老正兴（马氏兄弟火锅店）`, role `credited_with`, period
  民国十五年 (1926), carrying **all four** of its sources: `s01-difangzhi`,
  `s03-ccas-renminwang`, `s04-chinanews-nieganru`, `s07-3gmuseum-huoguo`.

  `dish_venues` has one `source_id` column and no join table, so the four
  attestations live in the row's `source_locator` and the primary one in
  `source_id`. The reader therefore resolves the additional sources **server-side**
  and shows all four as citations — the locator itself is never returned. Each
  source row carries its research key in `sources.citation_text` as `[sNN-name]`,
  which is what makes the resolution a join rather than a string parse.
- **Stories** — the competing versions, all six rows `disputed`.

**Three** Ma rows left Culture, not two. The third was easy to miss: it sat in
Culture citing the gazetteer's 民国十五年 sentence (马氏兄弟正式把火锅经营进饭店,
and with it the three stages 担上/摊上/桌上) and read as a founding account even
though it carried no brothers in the label. It duplicated Story 5 and the founder
venue.

All three are replaced by **eating and serving** items taken from the research
pool:

| Row | Label | Source |
|---|---|---|
| 6 | "An early shared pot: a divided tin pan of eight compartments over a small stove, one diner to a cell." | `s02-cqcb-linwenyu` line 45 |
| 7 | "At the stall the diner cooked their own slices and dipped them in sesame paste and garlic." | `s03-ccas-renminwang` line 13 |
| 8 | "The tripe was washed, scalded in boiling water and cut into fine strips, then dipped briefly into the spiced pot." | `s02-cqcb-linwenyu`, the 1938 notice 《毛肚子——重庆食品介绍之七》 |

Row 6 says **an early** shared pot, not **the first**: the source calls 水八块 the
雏形 and does not date the form more precisely than that.

Row 8 is the earliest newspaper record of the dish, and it is about how the meat
was cut and cooked — a serving detail nothing else in Culture covers.

The row count stays **8**. The deterministic ids of rows 6, 7 and 8 are unchanged,
so every other row's id is untouched.

### Fix 2 — reader-facing text only

Every row's **label** is now a plain sentence about the dish. Every row's
**scope note** is now a short secondary line: what the source does *not*
establish.

What that removed from the reader-facing columns: the quoted passage, the file
name, the line number, the `sNN` id. Those live in the `source_locator` column,
which the page does not read. They stay in the research files and in the database.

### Fix 3 — community accounts are people's own words

A community account is an oral history, an interview, a cook quoted in the press.
The founding story is not one. **No `community_account` row remains in Culture.**

### Also fixed, from the earlier review

- `火炉子` → `连锅闹` (attested, `s01-difangzhi` line 9)
- The museum's opening year → "no opening date is given"
- `九宫格`'s 1949 date → "later than the eight-section pot; the source gives no date"
- `马姓老妪` → "an old woman surnamed Ma" (not "widow")
- The Technium attribution → "Yao Wan and Thawascha Dechsubha"

---

## 3. What the reader shows, and what it does not

### It shows

- A **label** — one plain sentence about the dish.
- A **scope note** — one short secondary line.
- A **place and a period** — the meta line.
- A **citation** — `title · publisher, year · link`.

### It does not show

- file names, line numbers, paragraph numbers, `sNN` ids
- raw quotations
- the `source_locator` column
- the venue `name_gloss` and the name-form `note` as they stand in the database —
  these are **research prose** carrying the whole evidence chain. The reader gets
  a short plain-sentence gloss instead; the research gloss stays in the database.

---

## 4. The API contract

A new route, `GET /api/dishes/:slug/depth`, following the shape of the existing
`/api/dishes/:slug/journey` route.

The contract **selects only the reader-safe columns**. It is not a table dump:

```jsonc
{
  "dishId": "…",
  "culture": [
    {
      "kind": "serving",
      "label": "At the stall the diner cooked their own slices …",
      "scopeNote": "It does not establish that the street form preceded the shop form.",
      "place": "Chongqing, the wharf and the street stalls",
      "period": "late Qing to early Republic",
      "source": { "title": "…", "publisher": "…", "year": "2015", "url": "https://…" }
    }
  ],
  "venues": [
    { "role": "credited_with", "name": "…", "gloss": "…", "place": "…",
      "period": "…", "sources": [ { "title": "…", "publisher": "…", "year": "…", "url": "…" } ] }
  ],
  "nameTrail": [
    { "name": "连锅闹", "language": "zh", "date": "清末民初至民国（wharf form）",
      "note": "…", "source": { … } }
  ],
  "stories": [
    { "claim": "…", "attributedTo": "…", "status": "disputed", "source": { … } }
  ],
  "anatomy": {
    "image": { "url": "/media/dishes/chongqing-hot-pot/anatomy.png", "alt": "…" },
    "parts": [ { "number": 1, "label": "Pot body (iron, then copper)",
                 "zh": "铁盆 / 赤铜小锅", "what": "Holds the broth and holds the heat…",
                 "source": { "title": "…", "publisher": "…", "year": "2015", "url": "…" } } ]
  }
}
```

**Every row cites its sources the same way.** A venue carries a *list*, because one
venue can be attested by several sources; every other section carries a single
source object.

**An undated source shows `n.d.`** in the year place. One of the 21 —
`s16-meiweisichuan`, an unattributed web page — carries no publication date, and
inventing one would be a false claim. `n.d.` is the standard way to say so, and the
year field stays present either way.

**What the query does not select**, and must never select:
`source_locator`, `evidence`, `attribution_note`, `note`, `name_gloss` (the
research one), `confidence`, `citation_text`, `source_id`, `evidence_id`.

`sources.citation_text` is read **only** to resolve a venue's additional source
keys, and only the four fields below are ever put in the response. The key itself
never leaves the server.

The source object is built by a helper that takes exactly four columns:
`sources.title`, `sources.publisher`, `sources.year`, `sources.url`.

---

## 5. The build

### 5.1 The API

- `apps/api/src/routes/dishes.ts` — a new `GET /:slug/depth` route.
- The reader-safe projection lives in one place, so a second reader cannot
  accidentally start returning locators.
- The route returns `404` when the dish has no depth rows, so the web can
  render nothing rather than empty headings.

### 5.2 The web

- `apps/web/src/lib/api.ts` — `getDishDepth(slug)`, mirroring `getDishJourney`.
- `apps/web/src/types/dish.ts` — the `DishDepth` types.
- A new component, `apps/web/src/components/DishDepthSections.tsx`, rendering the
  five sections as **static HTML** — no `client:` directive, so it ships no
  JavaScript, like the rest of `DishContentSections`.
- `apps/web/src/pages/dishes/[slug].astro` — renders the component where the
  blueprint's order puts it, and only when the dish has depth rows.

### 5.3 The house components the reader reuses

- `DishSectionNav` — the sticky in-page nav, already in the house, already
  handles `scroll-margin-top` so a sticky header cannot hide a heading.
- `EvidenceLabel` — the one badge. The house vocabulary is
  `documented | likely | disputed | unverified`, and the section uses it rather
  than inventing new chips.

### 5.4 The anatomy image

The drawing already exists in the research:
`.work/atlas/dish-chongqing-hot-pot/media/chongqing-hot-pot-anatomy.svg` (15 KB)
and the matching PNG (191 KB), with 15 numbered parts in
`depth-anatomy-parts.json`. **All six of its sources are inside the 21-source
pilot set**, so every part can carry a citation from the same set — no new source
is needed for the drawing.

Shipping it needs a `media` row, a `media_attachments` row with role `anatomy`,
and the file in the `gustale-public` bucket, because `dish_anatomy_parts.media_id`
points at a `media` row and `media.storage_key` is served from the bucket at
`/media/<key>`. That is a **VPS change** and it needs your explicit OK, separately
from this proposal.

**Consequence for the sequencing:** the anatomy parts and their citations cannot
be in PR #373, because #373 is the sources and the depth rows and the drawing
needs a stored asset first. The plan is:

- PR #373 applies the 21 sources and the depth rows — Culture, Venues, Name
  trail, Stories. **This is the live apply you asked for.**
- The reader builds and ships with those four sections.
- The Anatomy section ships when the drawing is uploaded, in its own PR, seeded
  by its own migration.

The anatomy in the screenshots below is therefore rendered from the **research
file**, not from the database — it is the same data, and it is what the page will
show, but it is not yet behind an API route.

---

## 6. The anatomy

15 parts, each with a source:

```
 1  Pot body (iron, then copper)      铁盆 / 赤铜小锅
 2  Pot rim                           锅口
 3  Grid walls                        格子
 4  Centre cell                       中间格
 5  Middle cells                      中间格
 6  Corner cell                       四角格
 7  Hole in a divider                 漏眼
 8  Stove below the pot               泥炉
 9  Table opening the pot sits in     桌子挖洞
10  Oil dish                          油碟 / 味碟
11  Sesame oil + garlic + coriander   香油 · 蒜泥 · 香菜
12  Plates of raw slices              碟子里的生片
13  One broth, shared by every cell   一锅汤
14  Holes: the cells communicate      漏眼相通
15  Diners around one pot             围炉而坐
```

Two notes for your call:

- **#4 and #5 share the Chinese gloss 中间格.** That is the source's own word for
  both, so the Chinese does not distinguish them the way the English does. I did
  not invent a second term.
- Parts 4, 5 and 6 carry a note in the research file saying the **heat ranking**
  (centre hottest, corners coolest) is corpus-only and not yet citable. The
  reader therefore does not claim it. If you want it on the page, it needs a
  source we do not have yet.

---

## 7. Order of operations

1. **Your OK on this proposal** (the screenshots).
2. Build the reader: API route → web component → the page. The four data
   sections (Culture, Venues, Name trail, Stories) and the Anatomy section.
3. Seed the anatomy media (a VPS change — a separate OK, and the upload).
4. Apply PR #373 to live: the 21 sources and the depth rows.
5. The reader and the data go live **together**.

The seven ingredient slugs are yours to label whenever that PR is ready.

---

## 7a. What is verified, and what is not

**Verified against the database** (the disposable test database the migration
writes to, not the mock):

- The counts are 21 sources / 8 culture / 5 venues / 8 names / 6 stories.
- **No Ma row remains in Culture**, and no `community_account` row remains.
- All 21 sources have a title, a publisher, a URL and a year, except `s16`, which
  has no date and shows `n.d.`.
- All eight Culture labels are plain sentences; all eight scope notes are one
  short line.
- The name forms are the eight the research supports, `连锅闹` among them.
- The six stories are all `disputed`, and each one's claim is a plain-English
  retelling with no raw Chinese quotation on the page.
- The Ma venue resolves to all four of its sources.

**Verified in the browser** (Playwright, 390 px and 1440 px, at
`deviceScaleFactor: 2`):

- No horizontal overflow at either width: `scrollWidth === clientWidth`, and no
  element crosses the viewport edge.
- No text is clipped, and no link leaves an orphaned character.
- All CJK renders.

**Not verified, and I want to be straight about it:**

- The screenshots are of a **mock built from the real rows** using the house
  tokens and the house nav and badge markup. They are not screenshots of the
  Astro route, because that route does not exist yet — the build comes after
  your OK. What is mocked is the presentation, not the data.
- The anatomy drawing is **not yet a stored asset**. It renders from the
  research file.
- Nothing has been applied to live. No live write has been made at any point.

**The proofs behind the migration** (all on disposable databases, none on live):

| Proof | Result |
|---|---|
| the full CI chain | `FULL_CI_CHAIN_OK=1` |
| the write path | 21 passed, 0 failed |
| the counts | 21 / 8 / 8 / 5 / 5 / 8 / 6 |
| a second apply | unchanged — the migration is idempotent |
| the teeth | 16/16 cases fired as expected |

The ordinary CI run on the branch head is green on all seven checks
(`CI` run **1245**, at `f95d3a9`). The `Live approval gate` fails by design: the
`approved-live` label is yours, and it is not applied here.

The teeth harness now finds the field it mutates **by position, not by its text**,
so it no longer breaks every time a sentence is rewritten — which is what
happened when the third Ma row was replaced.

---

## 8. The screenshots

Rendered from the mock at `/home/alex/.hermes/cache/scratch/reader/`, which is
built from the rows the migration actually writes, so the screenshots cannot
drift from what will ship. The copies in this repository are in
`docs/reader-proposal-screenshots/`.

| File | What it shows |
|---|---|
| `reader-390.webp` | the top of the page at 390 px |
| `reader-1440.webp` | the top of the page at 1440 px |
| `r390-culture.webp` | Culture at 390 px |
| `r1440-culture.webp` | Culture at 1440 px |
| `r390-venues.webp` | Where to eat it at 390 px |
| `r1440-venues.webp` | Where to eat it at 1440 px |
| `r390-names.webp` | Name trail at 390 px |
| `r1440-names.webp` | Name trail at 1440 px |
| `r390-stories.webp` | Stories at 390 px |
| `r1440-stories.webp` | Stories at 1440 px |
| `r390-anatomy.webp` | Anatomy at 390 px |
| `r1440-anatomy.webp` | Anatomy at 1440 px |

Rendered at `deviceScaleFactor: 2`, so the images are twice the CSS size.

### What the reader looks like, section by section

**Culture** — eight cards. Each is a plain sentence about the dish, a short
secondary line saying what the source does *not* establish, the place and the
period, and one citation.

**Where to eat it** — five cards. The Ma brothers' shop is **one** card, and it
shows **all four** of its sources: the first on the card, the other three indented
under a hairline, so the group reads as one claim rather than four.

**Name trail** — the eight names the dish has gone by, each with the date its
source gives, a one-line note and a citation. Where a source gives only a
relative date, that is what is shown.

**Stories** — six cards, all of them `Disputed`, because the founding is not
agreed on. Each claim is a plain-English retelling of one account, with the
teller named. The raw Chinese stays in the research.

**Anatomy** — the drawing, and fifteen legend cards: the number, the English
name, the Chinese term, what the part does, and its citation.
