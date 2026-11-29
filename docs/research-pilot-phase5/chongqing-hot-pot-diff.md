# Diff — `chongqing-hot-pot`, record vs live

**Live:** `live.json`, fetched 2026-11-30 from the live catalogue. Dish
`a0967733-3c52-42c4-ad3f-dc1d06b5958e`, slug `chongqing-hot-pot`, status `published`,
`updatedAt 2026-10-30T13:31:44.766Z`, `poolABatch 3`, `viewCount 2371`.

**Record:** `.work/atlas/dish-chongqing-hot-pot/record.json`.

This is the stage-3 comparison: every live claim the record does not carry, and why.

---

## 1. The live text, in full

**shortDescription / description** (identical strings, one row):

> A Chinese hot pot called Chongqing hot pot, spicy hot pot, or mala hotpot, is usually eaten in
> restaurants. It resembles roadside malatang outside restaurants and dry stir-fried mala xiang
> guo in restaurants.

**longDescription:**

> Chongqing hot pot is similar to the dry stir-fried mala xiang guo (麻辣香锅) which is also eaten
> in restaurants.

Both strings are the English Wikipedia lead. `descriptionSentences` is `[]`, so the live
sentence table has **no rows at all** — the paragraph is stored outside the sentence structure.

## 2. Live state that the record leaves alone

| Field | Live | After |
|---|---|---|
| `id`, `slug`, `status` | as above | unchanged — this pilot writes no new slug |
| `canonicalName` / `name` | `mala hot pot` | unchanged |
| `contentType` | `dish` | unchanged |
| `originGeoId` | `dcb1f3c8-c9a1-5ea2-91a0-da6c996deb0a` (China) | unchanged; the record adds `CN` as a place association, not a new origin |
| `poolABatch` | 3 | unchanged |
| `viewCount`, `createdAt`, `updatedAt` | — | unchanged |
| `machineTranslated` | `false` | unchanged |
| `availableNameLanguages`, `availableLanguages` | en, zh | unchanged |

## 3. Live claims the record does NOT carry

### 3.1 "It resembles roadside malatang outside restaurants"

**Removed.** No S1–S5 source in this set supports any resemblance between this dish and
麻辣烫. The claim appears in the English Wikipedia lead and in the Chinese `麻辣火鍋` article,
and in **no** independent source among the 19. It is a lead-derived comparison, and the
comparisons the sources do support are different ones — the northern hot pot and the Sichuan
form (s01, s03), which is what the record's About section now carries instead.

**This is a removal, not a contradiction.** Nothing in the sources says the two dishes are
*unlike*. The claim simply has no source.

### 3.2 "…and dry stir-fried mala xiang guo in restaurants" / "similar to the dry stir-fried mala xiang guo (麻辣香锅)"

**Removed.** Same finding: the mala xiang guo comparison occurs in the Wikipedia lead and in no
independent source in this set. It was carried twice in the live text — once in the short
description, once as the whole of the long description — so the record removes it in both
places.

**This is the larger of the two removals.** The long description is *entirely* this one
unsourced sentence. There is no independent content in the live long description to preserve.

### 3.3 "…is usually eaten in restaurants"

**Kept, but not as a claim.** The sentence is true as far as the sources go — s04 and s05
describe the restaurant scene, and the 1947 account moves the dish from the street to a
restaurant. The record says it differently: the intro says diners cook at a divided pot, the
history carries the move from the shoulder pole to the table in 1934, and the street form is
proposed as vocabulary (`street_form`) because the model has no slot for it.

### 3.4 "…called Chongqing hot pot, spicy hot pot, or mala hotpot"

**Kept, in the record's own names.** The live text offers three English aliases. The record
carries six names: `重庆火锅`, `麻辣火锅`, `毛肚火锅` (endonyms), one historical name, one
exonym, one romanization. The aliases are retained through the exonym and romanization entries
rather than as a list of "also called".

### 3.5 "A Chinese hot pot"

**Kept.** The live `originGeoId` already records China, and the record adds `CN` to the place
list with the same meaning.

## 4. Live dimensions the record changes

| Dimension | Live | After | Basis |
|---|---|---|---|
| family | `dish` (CONTENT TYPE, 397 published dishes, provenance `wikidata-class`) | `chinese-hot-pot` (FORM, listed, parent `soup`) | the real family for this dish; `dish` is a Wikidata placeholder |
| technique | none | `simmering`, `boiling`, `blanching` | the base is simmered; the diner's swishing through boiling broth is blanching; all three exist in `dish_techniques` |
| course | none | `main-course` | exists in `dish_courses` |
| category | none | **none written** | the legacy `dish_categories` taxonomy is excluded by `apps/api/src/routes/atlas.ts`; writing it would be invisible |
| cuisine | `chinese` | `chinese` | unchanged |
| place | origin geo `China` only | `CN`, `CN-CQ`, `CN-SC` | the dish is documented in Chongqing and Sichuan; the local streets stay in prose because the catalogue has no rows for them |

## 5. Live evidence state

| | Live | After |
|---|---|---|
| `statementCount` | 1 | 9 |
| `verifiedCount` | 0 | 9 statements, all source-backed |
| `unevidenced` | `true` | `false` once the statements land |
| source rows | 0 | 19 |
| sentence rows | 0 | the intro and About paragraphs, split into sentences |
| history chapters | 0 | 9 |

## 6. Nothing in the record contradicts a live claim

Every live claim is either **kept in substance** (§3.3, §3.4, §3.5), **removed for want of a
qualifying source** (§3.1, §3.2), or **restated from a source the live text did not use**
(the dimensions, §4).

There is no claim in the record that contradicts the live text. The record's position on the
one thing the live text asserts that a source does not — the malatang and mala xiang guo
comparisons — is silence, not denial, and `agent.gaps` records that two comparisons were
dropped and why.

## 7. What the write stage would change, precisely

Nothing in this diff needs owner approval to *explain*; it needs approval to *apply*. The
write is: replace the two description strings with the split sentences, insert 19 source rows
and 9 statement rows with their citations, insert the 9 history chapters and 2 movements,
insert the 3 place associations and the 4 dimension values, and set `unevidenced` to false.

The live short description must equal the ordered concatenation of the sentence rows, so the
two are written in one transaction or the page renders a broken paragraph in between.

## 8. Corrections made at the verify stage

### 8.0 Round 1 (before the first review)

Four citation defects were found by reading each cited capture against the claim it was asked to
support. All four were cases where the record claimed a support the source does not give — the
checker cannot catch that, because it proves the flags exist and the source ids resolve, not that
the source says the thing.

| # | Where | Was | Now | Why |
|---|---|---|---|---|
| 1 | `st-communal-grid` | `s22-hsscom-tang-ma`, *"section 3, on the nine-grid vessel"* | `s02-cqcb-linwenyu`, *"the 1942 水八块 report, on the eight compartments and the diners they served"* | s22 discusses branding, not the vessel. A full-text scan for the pot terms returns one hit — a bibliography entry for a Gu Zheng piece. s02 says the 1942 pot had eight compartments and that each of the three to five diners occupied one. |
| 2 | `pl-sichuan` | `source_ids: [s19, s22]` | `source_ids: [s19]` | s22 names peppercorns only as a flavouring. s19 alone carries the claim: the pepper was *"limited only to the Ba-Shu region (i.e. present-day Chongqing and Sichuan)"*. |
| 3 | `agent.proposed_vocabulary` | *"**S03's** official Chongqing Culture and Tourism Commission entry…"* | *"The official Chongqing Culture and Tourism Commission entry (**s08**)…"* | s03 is the China Cuisine Association article. s08 is the Commission page, and it carries the three grades: `分为微辣、中辣、特辣等味型`. |
| 4 | `ch3.scope_note` | 35 words | 25 words | The merged tree's checker enforces a 30-word limit on a chapter scope note. |

A fifth correction was to the **source sheet**, not the record: facts row 17 read *"The **pepper**
that makes the dish **numbing** was traded into China from America by the late Ming"*, which
conflated the capsicum with the Sichuan pepper. s10 says 辣椒起源于美洲 (the **chilli**); s19 says
the numbing spice *"originates in China"*. The sheet now reads *"The **chilli** that makes the
dish **hot**…"*. The record's `a2` already drew the distinction correctly, so no prose changed.

### 8.1 Round 2 (after the first review)

The review found one defect class recurring — **a record field asserting that a capture carries a
claim it does not** — and named ch3 as the instance. That class was swept across the whole
record, and four more instances were found and corrected. Two of them are in fields the review
did not name.

| # | Where | Was | Now | Why |
|---|---|---|---|---|
| 5 | `ch3.scope_note` | *"The starting place is disputed: other accounts name Luzhou, Zigong and a slaughterhouse, and the Daoguang date is held to have no documentary support."* | *"The start is disputed: other accounts name Luzhou, Zigong and a slaughterhouse (**s23**); the Daoguang date lacks documentary support (**s09**); **s08 gives a fifth date**."* | The old text attributed Luzhou, Zigong, the slaughterhouse and the Daoguang claim to ch3's cited source, **s20**, whose capture contains **none** of 泸州 / 自贡 / 屠宰场 / 道光. Those claims live in s23 (Luzhou, Zigong, the city-centre cattle-slaughterhouse theory), s09 (*"以前人们认为重庆火锅可能是起源于清道光年间，但并没有确切的历史文献记载可以支撑"*) and s08 (*"重庆火锅文化厚重，起源明末清初"*). Each is now attributed to the capture that carries it, and the fifth date is named. |
| 6 | `ch3.locator` | *"pp.63–65, citing the 1949 primary record. Corroborated by s09-cng-lanyong."* | *"… Corroborated by s09-cng-lanyong and, for the wharf labour, s23-technium-wan-dechsubha p.713."* | The chapter's `label` claims boatmen **and porters** and the 水八块 pot priced by the emptied dish. s20 carries the boatmen and the 水八块 name but not the porters and not the pricing; s23 carries *porters* (6×) and the emptied-dish pricing. The chapter has one `source` field, so the corroborating ids and their locators belong in `locator`, following the `ch4` pattern. |
| 7 | `agent.disputes[0]` | *"…and a fifth date is given for the Daoguang reign."* | *"…and a fifth date, the late Ming and early Qing, is given for the dish's beginning."* | The fifth date is **not** a second Daoguang date — it is 起源明末清初 from s08. The old sentence conflated the two and would have told a reader that two distinct reign-periods are disputed, when one of them is the late Ming and early Qing. |
| 8 | `ch9.locator` | *"the 中国基本古籍库 retrieval paragraph and the 结论 paragraph"* | *"the 中国基本古籍库 retrieval paragraph, and the **总而言之** paragraph that closes the survey"* | The capture has no paragraph headed 结论. Its conclusion opens with 总而言之 (*"in sum"*), and the same paragraph carries the chapter's two claims: *"难以得出定论"* (the origin cannot be fixed) and *"起源亦是存在多种说法"* (several accounts exist). The locator now names the marker that is actually in the text. |
| 9 | `s20.access` (record + source sheet) | `full_text` | `abstract_only` | The capture is the **title, abstract, reference list and one endnote** — the body of the 2023 article was not read. `full_text` overstated what was read. The value is in the schema's enum, and the sheet now says what the capture holds and that everything the record takes from s20 is in the abstract or the bibliography and is carried as `reported_account` for that reason. |

**On #5 — why s20 stays the chapter's source.** The schema allows exactly one `source` per
history chapter and forbids additional properties, so the competing accounts cannot be given
their own chapter-level source ids. s20 remains ch3's source because its abstract does carry the
chapter's own framing: *"重庆火锅源自清末川江船工的'开船肉'，发端于民国初年较场坝的'水八块'小吃"* —
the wharf boatmen, the 开船肉 and the 水八块 street pot. The chapter's `evidence_kind` is
`reported_account` and its `confidence` is `possible`, which is the correct weight for a claim
reached through a 1949 newspaper primary record read at second hand.

### 8.2 The sweep that found #8

Every chapter, statement, intro sentence, About sentence and place explanation was read against
its cited captures, term by term, for the distinctive strings each one leans on. The other eight
chapters and every statement, intro, About and name citation check out; only ch3 and ch9 failed.
The place explanations are composite sentences — `pl-chongqing` names the wharves, the 1926 shop
at 宰房街 and the 较场坝 street pots — and `source_ids` is a flat list with no per-claim
attribution, so each claim there is checked against *some* cited source: the wharves and 宰房街
and 1926 are in s01 and s07, the 较场坝 street pots in s20 (4×) and s02 (3×). Every claim has a
source that carries it, so no place citation was changed.

None of the nine changes alters the shape of this diff: the two live removals, the four
dimensions and the evidence counts are unchanged. `verify-report.md` §5 has the full account.

