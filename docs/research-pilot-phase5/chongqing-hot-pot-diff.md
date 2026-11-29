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

Three citation defects were found by reading each cited capture against the claim it was asked to
support. All three were cases where the record claimed a support the source does not give — the
checker cannot catch that, because it proves the flags exist and the source ids resolve, not that
the source says the thing.

| # | Where | Was | Now | Why |
|---|---|---|---|---|
| 1 | `st-communal-grid` | `s22-hsscom-tang-ma`, *"section 3, on the nine-grid vessel"* | `s02-cqcb-linwenyu`, *"the 1942 水八块 report, on the eight compartments and the diners they served"* | s22 discusses branding, not the vessel. A full-text scan for the pot terms returns one hit — a bibliography entry for a Gu Zheng piece. s02 says the 1942 pot had eight compartments and that each of the three to five diners occupied one. |
| 2 | `pl-sichuan` | `source_ids: [s19, s22]` | `source_ids: [s19]` | s22 names peppercorns only as a flavouring. s19 alone carries the claim: the pepper was *"limited only to the Ba-Shu region (i.e. present-day Chongqing and Sichuan)"*. |
| 3 | `agent.proposed_vocabulary` | *"**S03's** official Chongqing Culture and Tourism Commission entry…"* | *"The official Chongqing Culture and Tourism Commission entry (**s08**)…"* | s03 is the China Cuisine Association article. s08 is the Commission page, and it carries the three grades: `分为微辣、中辣、特辣等味型`. |

A fourth correction was to the **source sheet**, not the record: facts row 17 read *"The **pepper**
that makes the dish **numbing** was traded into China from America by the late Ming"*, which
conflated the capsicum with the Sichuan pepper. s10 says 辣椒起源于美洲 (the **chilli**); s19 says
the numbing spice *"originates in China"*. The sheet now reads *"The **chilli** that makes the
dish **hot**…"*. The record's `a2` already drew the distinction correctly, so no prose changed.

None of the four changes alters the shape of this diff: the two live removals, the four
dimensions and the evidence counts are unchanged. `verify-report.md` §5 has the full account.
