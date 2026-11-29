# Verify report — `chongqing-hot-pot`

**Stage:** 3 (verify) · **Entity:** dish `chongqing-hot-pot` ·
**Live id:** `a0967733-3c52-42c4-ad3f-dc1d06b5958e` · **Status:** `published`
**Record:** `record.json`, 36,296 bytes, SHA-256
`c7caae7983b1a1e0…` (identical byte-for-byte to the committed
`docs/research-pilot-phase5/chongqing-hot-pot-record.json` after Biome's formatter)
**Conclusion:** **MEDIUM — stop at review. No live write is authorised.**
**Merged:** PR [#366](https://github.com/consciousclarity/gustale.com/pull/366) →
`f1dee497a8a346cb61def9f382b6b4a3100a9e9e` on `main`. Docs only; every deploy job skipped.

This report replaces the earlier one, which was written before the write stage ran and
described a record that did not yet exist in its final form. Everything below was re-checked
against the retained source captures on 2026-11-30.

**Round 2.** A cold review of the stage-3 deliverable found one recurring defect class — a record
field asserting that a capture carries a claim it does not — and named `ch3` as an instance.
That class was swept across the whole record and four more instances were found and corrected
(§5.7–§5.12). The sweep is the evidence that the class is now closed: every chapter, statement,
intro sentence, About sentence and place explanation was read against its cited captures, term by
term. The two live removals, the four dimensions and the confidence are unchanged.

---

## 1. What was checked, and how

| Check | Method | Result |
|---|---|---|
| Fact-by-fact against the sheet | every statement, chapter, name, place and sentence read against its cited capture | 9 citations corrected (§5) |
| Every locator term against its capture | each locator's quoted term grepped in its own source text | 2 locators corrected (§5.5) |
| **Round-2 sweep** | every chapter, statement, intro sentence, About sentence and place explanation re-read term-by-term against its cited captures | 6 further corrections (§5.7–§5.12); all other citations verify |
| G1–G5 + schema | `check_atlas.py` from the **merged** tree, `--sources-dir sources/` | PASS, 0 errors, 1 advisory warning |
| G6 (reference originality) | `check_atlas.py --reference-dir reference/` | PASS, 0 errors, 0 warnings |
| Sameness | `check_atlas.py --catalogue catalogue.jsonl` | PASS, 0 errors, 1 advisory warning |
| G3 (Wikipedia-independence) | `in_wikipedia_refs: false` on S1–S5 sources | 14 independent S1–S5 sources — PASS |
| G4 (three located specifics) | `specific: true` items, each backed by S1–S5 | 12 specific items — PASS |
| G6 distance (three hand comparisons) | read against the three reference articles | 3 of 3 PASS (§4) |
| Originality, independent of the checker | true contiguous word-run against every source **and** every reference article; CJK run of ≥8 chars | max 4 words; 0 CJK runs |
| Checker negative test | a planted 12-word run from s23 | detected, reported, then reverted — the PASS is real |
| Live comparison | `live.json` vs `record.json` → `diff.md` | 2 live claims removed for want of a source (§3) |

**Merged-tree checker.** The gate that will actually apply is the checker in the merged tree, not
this branch's. `git merge-tree --write-tree origin/main HEAD` →
`180b9ef677289f151b4c4df637b6541f3f8bb784`; the checker, the schema and the sibling
`sameness_check.py` were extracted from that tree and used for every run above. `origin/main` was
confirmed current against GitHub's API (`4541f44f578d4acce06e2398bf9c430743d8e9d4`).

---

## 2. The record

| | |
|---|---|
| Confidence proposed | `MEDIUM` |
| Sources | 19 — S2 ×8, S3 ×5, S5 ×1, S6 ×5 |
| Statements | 9, every one source-backed |
| History chapters | 9, plus 2 movements |
| Names | 6 |
| Places | 3 |
| Variants / connections | 0 / 0 |
| `agent.gaps` | 12 |
| Family / course / techniques | `chinese-hot-pot` / `main-course` / `simmering`, `boiling`, `blanching` — all existing vocabulary rows |

Load-bearing sources: **s18** (the 107-mention, 48-book survey and the cautious Qing-period
conclusion), **s21** (the measured formulation and the 110 °C / two-hour chilli fry), **s19**
(Sichuan pepper, the `麻` taste, Ba-Shu specificity), **s20** (the four-stage chronology — carried
at `access: abstract_only`), **s23** (the wharf trackers, the eight-compartment tin pot, and the
finding that the birthplace cannot be established), **s02** (the dated newspaper chain from 1938),
**s11** (late-Ming chilli introduction and the commercialisation regions).

---

## 3. Diff against live

Full detail in `diff.md`. The live baseline was re-read and confirmed: `statementCount` 1,
`verifiedCount` 0, `unevidenced: true`, `sources: []`, `categories: []`,
`descriptionSentences: []`, cuisine `chinese` only, family `dish` (397 published dishes,
provenance `wikidata-class`).

**Two live claims are removed**, and this is the reason the record stops at review:

1. *"It resembles roadside malatang outside restaurants"* — removed.
2. *"…and dry stir-fried mala xiang guo in restaurants"* / *"Chongqing hot pot is similar to the
   dry stir-fried mala xiang guo (麻辣香锅) which is also eaten in restaurants"* — removed. The
   long description is *entirely* this one sentence.

**Verified independently of the write stage:** neither `麻辣烫` nor `麻辣香锅` occurs in **any**
of the 19 captured sources — `grep` over `sources/` returns zero hits for both. Both live
claims are Wikipedia-lead derivations with no qualifying source, so the record's silence on them
is correct. Nothing in the record contradicts them; `agent.gaps` records that two comparisons
were dropped and why.

Everything else is kept or restated: the three English aliases are retained through the record's
exonym and romanization names; "a Chinese hot pot" is kept via the existing `originGeoId` and
the new `CN` place; "usually eaten in restaurants" is kept in substance by the intro and by the
1934 move from the shoulder pole to the table.

---

## 4. G6 — the Wikipedia distance check

### The articles fetched

| File | Article | Language |
|---|---|---|
| `reference/en-Chongqing_hot_pot.txt` | Chongqing hot pot | en |
| `reference/zh-麻辣火鍋.txt` | 麻辣火鍋 | zh |
| `reference/zh-火鍋.txt` | 火鍋 | zh |

Also captured and used only for the comparison: `zh-麻辣烫`, `zh-冒菜`, `zh-火锅`,
`en-Malatang` (with their `.wiki.txt` raw forms). All twelve files live in `reference/`, never in
`sources/`, and none is cited in the record.

### The checker

```
python3 check_atlas.py record.json --reference-dir reference/
PASS (reference originality only): 0 error(s), 0 warning(s), dish 'chongqing-hot-pot'
```

### The three hand comparisons

**Comparison 1 — the intro has at least one fact not in the article's lead. PASS.**

The English lead is: *"A Chinese hot pot called Chongqing hot pot, spicy hot pot, or mala hotpot,
is usually eaten in restaurants. It resembles roadside malatang outside restaurants and dry
stir-fried mala xiang guo in restaurants."*

The intro's three sentences carry facts the lead does not: the beef-tallow and chilli broth with
Sichuan pepper (`i1`), the divided pot each diner cooks in (`i1`), tripe and offal (`i1`), the
oil dish of garlic, coriander and sesame oil (`i2`), and the three Chinese names 重庆火锅 /
麻辣火锅 / 毛肚火锅 (`i3`). The lead names the dish and says where it is eaten; it says nothing
about the pot, the broth, the offal or the dip. **Atoms absent from the whole English article:
"divided pot", "simmer", "offal".**

**Comparison 2 — the page has at least three specifics not in the article. PASS.**

Twenty-one candidate specifics were probed against all three reference texts. **Fifteen are
absent from every one of them:**

| Record item | Specific absent from all three references |
|---|---|
| `a1` | 200 g of tallow with 14 g of chilli, 9 g of pepper and 45 g of the paste |
| `a1` | 郫县豆瓣, 永川豆豉, 甘孜 tallow, 汉源 pepper as the named ingredients |
| `a1` | the paste fried at 110 °C for two hours |
| `a2` | Sichuan pepper already growing in the Ba-Shu hills |
| `a2` | the late-Ming arrival of the chilli and the three production regions |
| `a3` | a survey of 107 hot-pot mentions across 48 books |
| `ch1` | 火锅 first recorded in Du You's 通典, in a military list |
| `ch1` | the term also covers a medical pan, an army issue and a salt boiler |
| `ch2` | 袁枚《随园食单》, raw pheasant sliced thin |
| `ch4` | 宰房街 and the Ma brothers, 1926 |
| `ch5` | 1938《毛肚子》 |
| `ch6` | 1942《水八块》, eight compartments, three to five diners |
| `ch7` | the shoulder pole, the divided basin over a clay stove, 1934 |
| `ch8` | the nine-grid later than the eight-section pot |
| `ch9` | the survey's conclusion that the Qing is the most reasonable origin period |

The two overlaps the write stage flagged are real but narrow, and neither is used as a
specification: 袁枚 appears in `zh-火鍋` (one mention, a different framing from the record's), and
九宫格 appears in `zh-火鍋` (the grid and its street-vendor origin — a fact the record's `ch8`
reaches from s02's dated newspaper chain instead). The record's versions of both are carried by
s18 and s02, and are stated with the source's own hedging.

**Comparison 3 — the About section does not follow the article's order. PASS.**

| | Order |
|---|---|
| English article | Etymology → General recipes → History → Ingredients → Culture → Variations |
| `zh-麻辣火鍋` | 起源 → 锅底 → 配菜 → 蘸料 → 衍生 |
| **The record's About** | **the base and its formulation → the two spice routes → the origin question** |

A third order, and it begins at the broth rather than at a definition or an etymology — the
order the style requires.

### The script caveat

The word-run check is blind to Chinese script and cannot see a translated sentence. The Chinese
articles were therefore **read by hand**, and this report is that reading: the facts in the table
above were compared against the Chinese texts as well as the English one. The record's Chinese
prose is original English composition about Chinese sources, not translation of a source sentence
(ATLAS-STYLE hard rule 4, RESEARCH-SOURCES §4).

---

## 5. What changed in this stage

Three citation defects were found and corrected. All three were cases where the record claimed a
support the source does not give — the opposite error to a missing citation, and the one the
checker cannot catch.

### 5.1 `st-communal-grid` cited a source that does not discuss the pot

**Was:** `s22-hsscom-tang-ma`, locator *"section 3, on the nine-grid vessel"*.

**Verified:** s22 is a branding and translanguaging study of Sichuan-Chongqing hot pot in
Chengdu (557 photographs, 26 interviews). A full-text scan for *grid / grids / iron basin / tin
pot / clay stove / divided pot / compartment* returns **one** hit — a bibliography entry for a
Gu Zheng composition called *'Spicy Nine-Grid Hot pot Concerto'*. s22 does not discuss the
nine-grid vessel. The source sheet never claimed it did: its only s22 facts are #20 (the branding
method) and #21 (a Chengdu slogan).

**Now:** `s02-cqcb-linwenyu`, locator *"the 1942 水八块 report, on the eight compartments and the
diners they served"*. s02 supports this better than anything else in the set — the 1942 report
says the iron pot was divided into eight compartments, that three to five people sat around it,
and that **each occupied one compartment** (*各人占有一格地方*). s23 remains as the second
citation, and supports the claim directly: *"A pot with eight grids is made of tin, one for each
person."*

### 5.2 `pl-sichuan` cited a source that does not support the explanation

**Was:** `source_ids: ["s19-minzuxuekan-xiaokunbing", "s22-hsscom-tang-ma"]`, explanation *"The
neighbouring province whose hills grow the pepper that supplies the numbing half of the dish's
taste."*

**Verified:** s22 mentions peppercorns only as a flavouring (*"flavored with various chilies,
peppercorns, and onions"*) and as a derivative culture. It says nothing about the pepper growing
in Sichuan's hills. s19 alone carries that: *"Fagara had never been widely used across the
nation, being limited only to the Ba-Shu region (i.e. present-day Chongqing and Sichuan). The
distinctive geography and climate of the southwest mountainous region might explain why fagara
was only utilized in this area."*

**Now:** `source_ids: ["s19-minzuxuekan-xiaokunbing"]`. The place stays `specific: true` — s19 is
S2 and supports it directly.

### 5.3 `agent.proposed_vocabulary` attributed the heat grades to the wrong source

**Was:** *"**S03's** official Chongqing Culture and Tourism Commission entry records the three
grades."*

**Verified:** s03 is the China Cuisine Association article; the Commission entry is **s08**
(`s08-cq-whlyw.txt`, the 重庆市文化和旅游发展委员会 page), which says *"分为微辣、中辣、特辣等味型"*
and names 鸳鸯锅. The source sheet's own fact #13 already had this right (`s08 (variants and heat
profiles)`).

**Now:** *"The official Chongqing Culture and Tourism Commission entry (s08) records the three
grades."*

### 5.4 `ch3.scope_note` exceeded the merged checker's 30-word limit

**Found by running the gate against `main`'s own tree** — the tree the record will actually be
judged by once merged — rather than against the tree this branch's checker came from.

**Was:** *"The start is disputed: other accounts name Luzhou, Zigong and a slaughterhouse (s23);
the Daoguang date lacks documentary support (s09); s08 gives a fifth date, late Ming and early
Qing."* — 35 words.

```
ERROR history.ch3.scope_note: 35 words; max 30
FAIL: 1 error(s), 1 warning(s), dish 'chongqing-hot-pot', confidence proposed MEDIUM
```

**Now:** the same sentence without the trailing date expansion — *"…s08 gives a fifth date."* —
25 words. All three disputes are still recorded; what was cut is the expansion of the fifth date,
which `ch3`'s `locator` and `agent.gaps` already carry in full.

**This is the third distinct checker tree** the record has been validated against, and each one
found something the previous one did not:

| Tree | Checker | Result |
|---|---|---|
| `180b9ef` | `origin/main` + the original branch | PASS |
| `90faf05` | `origin/main` + this branch | PASS |
| `0db5ea3` | **`main` after the merge** | **FAIL → fixed → PASS** |

The lesson is the one the skill records: a record validated against its own branch's checker
proves nothing about the merged tree. It was validated against the merged tree throughout — but
the merged tree changed when the PR merged, and the stricter rule only appeared in `main` itself.

### 5.5 Two locators pointed at a paragraph s18 does not have

**Found by checking every locator term against its capture** — a term-by-term resolution pass, after
the merged-tree checks had already come back green.

**Was** — `st-origin-period` and `ch9` both cited s18 with a locator ending *"and the 结论
paragraph"*.

**Verified:** s18 has **no 结论 paragraph at all**. It has three sections —

```
一、火锅的起源与流传      (line 10)
二、古代火锅的功用        (line 26)
三、火锅的发展现状        (line 48)
```

— and no conclusion heading, no 结语, no 小结, no 综述. `grep` for 结论, 结语, 小结 and 综上
returns **nothing**. The locator named a paragraph that does not exist.

**Now** — both locators name passages that do:

| Where | Locator now | Resolves to |
|---|---|---|
| `st-origin-period` | the 中国基本古籍库 retrieval paragraph (48 books, 107 entries) and **the closing paragraph of 一、火锅的起源与流传**, which names the Qing as the most reasonable origin period | line 24 — `视清代为我国火锅的起源时间亦是最为合乎情理的` |
| `ch9` | the 中国基本古籍库 retrieval paragraph, **the closing paragraph of 一、火锅的起源与流传** (the precise origin cannot be fixed), **and the 总而言之 paragraph that closes the survey** | line 24 — `很难确定火锅的具体起源时间` — and line 54, `总而言之` |

The second locator was also over-narrow: it cited only two paragraphs when the chapter's claim —
*the survey finds the precise origin cannot be fixed, and lists the competing accounts beside its
own* — rests on three: the retrieval paragraph, the closing paragraph of section 一, and the
`总而言之` paragraph that closes section 三.

Every term in both locators now resolves:

```
中国基本古籍库                     1 hit
总而言之                            1 hit
最为合乎情理                         1 hit
很难确定火锅的具体起源时间            1 hit
火锅的起源与流传                     1 hit
```

### 5.6 Source-sheet fact 17 conflated two peppers

**Was:** *"The **pepper** that makes the dish **numbing** was traded into China from America by
the late Ming and spread up the Yangtze."*

**Verified:** this is a terminology error in the sheet. s10 says 辣椒起源于美洲 — the **chilli**
originates in America. s11 says 辣椒于明末传入中国 and names the south-west, the middle Yangtze and
the north as the later production regions. s19 establishes the opposite for the numbing spice:
*"Fagara (also known as Sichuan pepper) originates in China."* The record's `a2` already draws
this distinction correctly — the late-Ming arrival is the chilli, the Ba-Shu hills are the
Sichuan pepper.

**Now** (in `source-sheet.md`, facts table row 17 and the row-17 mirror in the specifics table):
*"The **chilli** that makes the dish **hot** was traded into China from America by the late
Ming…"* The row's source list is unchanged — s10, s11 and s12 all concern the capsicum.

### 5.7 `ch3.scope_note` attributed four claims to a capture that holds none of them

**Was:** *"The starting place is disputed: other accounts name Luzhou, Zigong and a slaughterhouse,
and the Daoguang date is held to have no documentary support."*

**Verified:** ch3's `source` is `s20-nanningzhiye-liaoxinyue`. A term scan of that 4,475-byte
capture returns **zero** hits for 泸州, 自贡, 屠宰场 and 道光. The claims are real, but they are
not in s20:

| Claim | The capture that carries it | The passage |
|---|---|---|
| Luzhou origin | `s23-technium-wan-dechsubha` | *"Chongqing hotpot originated from a millet stall in Luzhou(泸州) in the Qing Dynasty"* |
| Zigong origin | `s23-technium-wan-dechsubha` | *"The current Chongqing hotpot originated in Zigong and spread to Luzhou"* — written in Latin script, which is why a 自贡 scan missed it |
| city-centre slaughterhouse | `s23-technium-wan-dechsubha` | *"Another theory is that the Chongqing hotpot originated from a cattle slaughterhouse in the city center."* |
| the Daoguang date has no documentary support | `s09-cng-lanyong` | *"以前人们认为重庆火锅可能是起源于清道光年间，但并没有确切的历史文献记载可以支撑"* |
| the fifth date, 明末清初 | `s08-cq-whlyw` | *"重庆火锅文化厚重，起源明末清初"* |

**Now:** *"The start is disputed: other accounts name Luzhou, Zigong and a slaughterhouse (s23); the
Daoguang date lacks documentary support (s09); s08 gives a fifth date."* — 25 words, inside the
checker's 30-word budget, with every claim attributed to the capture that carries it and the
fifth date named.

**Two things that were checked and are *not* defects.** `s06-lifeweek-meishanshan` contains 屠宰场
once, but in the definition of 屠场毛肚 and a discussion of its authenticity, supply and price —
**not** an origin account; it is not used for the slaughterhouse claim. And `s23` contains no
Chinese 自贡: the Zigong claim is written in Latin script there, which a Chinese-character scan
misses. Both checks were run before the correction was written.

### 5.8 `ch3.locator` did not name the source that carries the porters and the pricing

**Was:** *"pp.63–65, citing the 1949 primary record. Corroborated by s09-cng-lanyong."*

**Verified:** the chapter's `label` claims *"Boatmen **and porters** are recorded cooking at the
wharves, and a street pot called 水八块 sold thin offal **by the emptied dish**."* s20's abstract
carries the boatmen and the 水八块 name, but not the porters and not the emptied-dish pricing.
s23 carries *porters* (6 occurrences), the wharves (5) and the emptied-dish pricing. s02 carries
the 1942 水八块 report, which prices the pot by the compartment count after eating.

**Now:** *"pp.63–65, citing the 1949 primary record. Corroborated by s09-cng-lanyong and, for the
wharf labour, s23-technium-wan-dechsubha p.713."* A history chapter has exactly one `source`
field and the schema forbids additional properties, so the corroborating ids and their locators
belong in `locator` — the `ch4` pattern.

### 5.9 `agent.disputes[0]` conflated the fifth date with the Daoguang date

**Was:** *"…and a fifth date is given for the Daoguang reign."*

**Verified:** the fifth date is **not** another Daoguang date. It is 起源明末清初, the late Ming
and early Qing, from s08 — a different period entirely. The old sentence told a reader that two
distinct reign-periods are disputed, when one of them is not a reign date at all.

**Now:** *"…and a fifth date, the late Ming and early Qing, is given for the dish's beginning."*

### 5.10 `ch9.locator` named a paragraph heading the capture does not have

**Found by the round-2 sweep**, not by the review.

**Was:** *"the 中国基本古籍库 retrieval paragraph and the 结论 paragraph"*

**Verified:** `s18-nongyekaogu-wangmeng.txt` contains **no** 结论. The survey's conclusion opens
with **总而言之** (*"in sum"*), and that same paragraph carries the chapter's two claims:
*"难以得出定论"* (the precise origin cannot be fixed) and *"起源亦是存在多种说法"* (several
accounts exist). The claim was supported; only the locator's pointer to it was wrong.

**Now:** *"the 中国基本古籍库 retrieval paragraph, and the 总而言之 paragraph that closes the
survey"*

### 5.11 `s20.access` said `full_text` for a capture that is abstract + references only

**Was:** `access: "full_text"` — in the record and in the source sheet's source table.

**Verified:** `s20-nanningzhiye-liaoxinyue.txt` is 4,475 bytes and holds the title, the abstract,
the reference list and one endnote. The body of the 2023 article was not read; the CNKI portal
serves the abstract. The rule this breaks is the research-source rule that a fact taken from an
abstract is cited to the paper **and the scope note says "abstract only"** — the sheet already
applies exactly this to s24.

**Now:** `access: "abstract_only"` in both places. The value is in the schema's enum. The sheet
gains a paragraph stating what the capture holds, that everything the record takes from s20 is in
the abstract or the bibliography, and that it is carried as `reported_account` for that reason.
No fact changes and no confidence changes: the same claims were already read from the same text,
and the weight they carried (`reported_account`, `possible`) was already right.

### 5.12 `agent.gaps[10]` contradicted `ch3.scope_note`

**Was:** *"…That is S3 reporting of a summary, not a sourced history, and it is not carried as an
origin statement."*

**Verified:** after §5.7, chapter 3's scope note **does** carry the 明末清初 date — as one of the
competing dates, attributed to s08: *"…s08 gives a fifth date."* The gap entry and the chapter
disagreed. The gap entry was the one out of date: the date is not carried as an **origin
statement** (it never was, and it should not be — s08 is a summary, not a sourced history), but it
is carried as one of the **competing dates** in the chapter's scope note, which is where a
disputed date belongs.

**Now:** *"…so it is not carried as an origin statement; it is named in chapter 3's scope note as
one of the competing dates, attributed to s08."*

This is the last of the defect class the review named — a field asserting something the record
does not do — closed across the whole record.

---

### The lesson this stage teaches

Twelve defects were corrected, and **none of them was found by the checker**. The checker found
one thing (`ch3.scope_note` over the word limit) and only once the merged tree it was validated
against had itself changed.

| What found it | What it found |
|---|---|
| the checker, against **main's** tree | `ch3.scope_note`: 35 words against a 30-word limit |
| reading each capture against its claim | 3 citations that named a source which does not support the claim |
| grepping every locator's terms in its source | 2 locators pointing at a paragraph s18 does not have |
| sweeping the record for the same defect class | 5 more — a scope note attributing four claims to a capture holding none, a locator that did not name the source carrying its claim, a dispute conflating two dates, an `access` field overstating a capture, and a gap that contradicted its own chapter |

**A green checker is a statement about the record's shape, not about its truth.** It proves the
schema holds, the flags exist and are source-backed, the wording is not copied, and the page is
not a copy of another page. It cannot read a source and notice that the source does not say what
the citation claims — and every one of the eleven other defects was exactly that.

The one thing the checker *did* catch was only visible because the tree it gates against changed
after the merge. The record was validated against three checker trees in all, and each found
something the previous one did not:

| Tree | Checker | Result |
|---|---|---|
| `180b9ef` | `origin/main` + the original branch | PASS |
| `90faf05` | `origin/main` + this branch | PASS |
| `0db5ea3` | **main, after the merge** | **FAIL → fixed → PASS** |

That is the version-sensitivity the skill warns about, arriving from a direction nobody planned:
the gate moved because the branch moved, not because the checker moved.

---

## 6. Facts verified against the captures

Each of these was read in the retained text during this stage.

| Claim | Source | The passage |
|---|---|---|
| 200 g tallow, 14 g chilli, 9 g pepper, 45 g 郫县豆瓣 | s21 | `牛油200 g` · `辣椒添加量14 g` · `花椒添加量9 g` · `郫县豆瓣酱添加量45 g` |
| the paste fried at 110 °C for two hours | s21 | optimum `110 ℃、时间选择2 h` |
| the named traditional ingredients | s03 | `郫县辣豆瓣、永川豆豉、甘孜的牛油、汉源花椒` |
| 107 mentions across 48 books | s18 | `仅笔者查阅到的就有107条，涉及48种书` |
| 火锅 in Du You's 通典, in a military list | s18 | 杜佑《通典》卷148《兵一》 |
| 袁枚《随园食单》, raw slices eaten straight from the pot | s18 | `生片其肉，入火锅中，登时便吃` |
| the cautious origin conclusion | s18 | `视清代为我国火锅的起源时间亦是最为合乎情理的` |
| the 1938 and 1942 newspapers | s02 | 1938《毛肚子——重庆食品介绍之七》 · 1942《水八块》 |
| eight compartments, three to five diners | s02 | `铁锅中放置的是八个格子` · `周围坐着三五个人，各人占有一格地方` |
| the nine-grid is later than the eight-section pot | s02 | `井字格（现九宫格）更容易制作、能容纳更多的客人` |
| the shoulder pole, clay stove, 1934, copper pot | s02 | `架上一副担子` · `一只泥火炉` · `分格的洋铁盆` · `直到民国23年…从担头移到桌上` · `换成了赤铜小锅` |
| the 1926 move into a restaurant | s01 | `民国十五年（公元1926年），宰房街…马氏兄弟正式把火锅经营进饭店` |
| the four-stage sequence | s20 | `"开船肉"、"水八块小吃"、"市井火锅"和"火锅宴"` |
| the eight-grid tin pot, one for each diner | s23 | `A pot with eight grids is made of tin, one for each person` |
| the birthplace cannot be established | s23 | `the birthplace of the Chongqing hotpot is still inconclusive` |
| the chilli originates in America | s10 | `辣椒起源于美洲` |
| the chilli reached China by the late Ming | s11 | `辣椒于明末传入中国` |
| Sichuan pepper is native, Ba-Shu-specific | s19 | `Fagara…originates in China` · `limited only to the Ba-Shu region` |
| the three heat grades | s08 | `分为微辣、中辣、特辣等味型` |
| the beef-tallow or canola base | s22 | `based on beef tallow or canola oil, flavored with various chilies, peppercorns, and onions` |
| the Luzhou origin account | s23 | `Chongqing hotpot originated from a millet stall in Luzhou(泸州) in the Qing Dynasty` |
| the Zigong origin account | s23 | `The current Chongqing hotpot originated in Zigong and spread to Luzhou` |
| the city-centre slaughterhouse theory | s23 | `Another theory is that the Chongqing hotpot originated from a cattle slaughterhouse in the city center.` |
| the Daoguang date lacks documentary support | s09 | `以前人们认为重庆火锅可能是起源于清道光年间，但并没有确切的历史文献记载可以支撑` |
| the fifth origin date, 明末清初 | s08 | `重庆火锅文化厚重，起源明末清初` |
| the wharf boatmen, the 开船肉 and the 水八块 street pot | s20 | `重庆火锅源自清末川江船工的"开船肉"，发端于民国初年较场坝的"水八块"小吃` |
| the survey's conclusion marker | s18 | `总而言之` · `难以得出定论` · `起源亦是存在多种说法` |
| the wharf porters | s23 | *porters* (6 occurrences), alongside the wharves (5) |

---

## 7. Confidence: MEDIUM

**The record would pass the checker at HIGH.** Setting `agent.confidence` to `HIGH` and re-running
the merged-tree checker gives `PASS: 0 error(s)`. G3, G4 and G6 all pass on the checker as well
as by hand. The record is held at MEDIUM for reasons the checker cannot see:

1. **Two live claims are removed.** The skill sends a record to review whenever a live claim
   would be removed or contradicted, whatever the confidence. Both removals are sound — neither
   live claim has a source — but soundness is not the test; the rule is the rule.
2. **The first record of its kind stops at review (style §9, A5).** This is the pilot's first
   Atlas dish record. It cannot publish on the strength of its own gates.
3. **The origin chronology is reported, not archival.** The 1926 and 1934 dates are both
   reported accounts of the same tradition and they are not reconciled; the 1938, 1942, 1947,
   1948 and 1949 items are cited at second hand through a 2023 newspaper piece rather than read in
   the original printings. The record says so in `ch4`, `ch7` and `ch8`, and `agent.gaps` records
   it. Nothing is asserted that the evidence does not carry — but it is not the same as
   documentary proof.
4. **s24 was not read.** The McDougall article is carried at `access: abstract_only`, paywalled;
   its metadata and published abstract only were read. No claim rests on it.
5. **s20 was not read in full either.** The 2023 南宁职业技术学院学报 article is carried at
   `access: abstract_only`; the capture is the title, abstract, reference list and one endnote.
   Every claim the record takes from it is in that abstract or in the bibliography, and it is
   carried as `reported_account` because the 1949 newspaper primary record it cites was read at
   second hand. `agent.gaps` and the source sheet both say so.

**What would move it to HIGH:** a decision on the two removals (approve the record's silence on
malatang and mala xiang guo), the first-record gate cleared, and the reported chronology either
archival or explicitly accepted as reported.

---

## 8. Not done, deliberately

- **No live write.** No statement status change, no sentence write, no place association, no
  dimension change, no name insert, no source row, no history chapter. The live dish
  `a0967733-3c52-42c4-ad3f-dc1d06b5958e` is untouched.

  **Proof, read back from the public API after the merge** (`GET https://api.gustale.com/api/dishes/chongqing-hot-pot`,
  2026-11-30): `updatedAt` is still `2026-10-30T13:31:44.766Z`, `editCount` is `0`,
  `descriptionSentences` is `[]`, `statementCount` 1, `verifiedCount` 0, `sources` `[]`,
  `categories` `[]`, and the short and long descriptions are still the Wikipedia lead. The only
  field that moved is `viewCount` (2371 → 2374), which is a read counter.
- **The `sources/` folder is kept.** The record stops at review, so the captures stay: they are
  what the originality check needs if the record comes back with changes (skill step 5).
- **No vocabulary was created.** `heat_level` and `street_form` are *proposed* in
  `agent.proposed_vocabulary`; neither has a row in the model.
- **No new slug, no new dish.** The record deepens the published dish.
- **Shi Zibin 2024,《巴蜀麻辣火锅发源地探析》** was bibliographically verified through CHNDOI but
  is captcha- and subscription-blocked. It is not captured, not cited, and no claim rests on it.

---

## 9. For Alejandro

**Entity:** dish `chongqing-hot-pot` — deepen an existing published dish, not a new slug.
**Confidence:** MEDIUM.
**Main gaps and conflicts:**

1. **Two live claims are removed**, both for want of a source: the malatang comparison and the
   mala xiang guo comparison — the latter is the *entire* live long description. Neither
   麻辣烫 nor 麻辣香锅 appears in any of the 19 sources. The record's position is silence, not
   denial.
2. **The origin is not settled.** The sources support the Qing as the most reasonable origin
   period, and support 1926 (宰房街, the Ma brothers) and 1934 (Li Jieren) as two *reported* dates
   for the move into a restaurant. The record carries both and asserts neither.
3. **The live dish has one statement and zero verified ones.** The record proposes nine
   statements, all source-backed, and 19 source rows.
4. **Two proposed vocabulary values** — `heat_level` (微辣/中辣/特辣) and `street_form` (水八块).
   Neither exists in the model; both are proposed, not created.
5. **Nine source captures remain in the working tree** and are not published.
6. **The origin is reported at second hand in part.** The 1926 and 1934 dates are reported
   accounts of the same tradition and are not reconciled; the 1938, 1942, 1947, 1948 and 1949
   items are cited through a 2023 newspaper piece (s20) rather than read in the original
   printings. s20 and s24 are both carried at `access: abstract_only` — their bodies were not
   read, only their abstracts and bibliographies.

**Round 2 — what this pass fixed.** A cold review found that `ch3`'s scope note attributed the
Luzhou, Zigong, slaughterhouse and Daoguang claims to a capture that contains none of them, and
that the source sheet contradicted itself over s16's tier. Both are fixed, and the same defect
class was swept across the whole record: **five further instances were found and corrected** —
`ch3.locator` (did not name the source carrying the porters and the emptied-dish pricing),
`agent.disputes[0]` (conflated the 明末清初 fifth date with a second Daoguang date),
`ch9.locator` (named a 结论 heading the capture does not have), `s20.access` (`full_text` for an
abstract-only capture) and `agent.gaps[10]` (said the 明末清初 date was not carried, when ch3
now names it). Every chapter, statement, intro sentence, About sentence and place explanation was
re-read term-by-term against its cited captures; the rest verify. The record's shape, the two
live removals and the MEDIUM confidence are unchanged.

**No live write has been made.** This is the first record of its kind, so it stops at review
even if the gates are green. To approve: reply **APPROVED** on the card, and the record is
applied through the existing write paths and the English sentences are queued for translation.

---

## 10. Reproducing this

**Round 2 was validated against the checker in `main` itself** — PR #366 is merged
(`f1dee49`), so the gate that applies is now the repository's own copy, not a temporary merge
tree. The repo's checker is a superset of the installed skill's (it adds the rights checks and
the `sameness_check` module), so the repo's copy is the stricter gate and was the one used.

```bash
cd /home/alex/projects/gustale.com
W=.work/atlas/dish-chongqing-hot-pot
CK=tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py
R=docs/research-pilot-phase5/chongqing-hot-pot-record.json

python3 $CK $R --sources-dir $W/sources/       # G1–G5 + schema
python3 $CK $R --reference-dir $W/reference/    # G6
python3 $CK $R --catalogue $W/catalogue.jsonl   # sameness
```

Results on the round-2 record: `PASS: 0 error(s), 1 warning(s)` ·
`PASS (reference originality only): 0 error(s), 0 warning(s)` ·
`PASS: 0 error(s), 1 warning(s)`. The record also validates against the repo's schema
(`atlas-record.schema.json`, 0 errors) and Biome's formatter exits 0 on it.

**The negative test.** A 12-word run planted verbatim from s23 into an intro sentence was
rejected by the checker (`copies wording from source 's23'`), and the record was then restored and
re-checked to PASS. The green result is therefore a real result, not a checker that cannot fail.

**Independently of the checker.** A true contiguous word-run comparison of every record string
against **every** source capture **and every** reference article gives a maximum shared run of
**4 words** (the rule needs 8). A separate CJK check — the checker's blind spot — finds **0**
runs of ≥8 Chinese characters. The longest Chinese strings in the record are the dish names
(重庆火锅, 麻辣火锅, 毛肚火锅), 通典, 随园食单, 野鸡五法, 水八块, 毛肚子, 宰房街 and 较场坝, all
of them names and quotations that the sources also carry, and none of them a copied phrase.

**The merged tree used for the checker in round 1** (kept for the record; `main` now carries the
checker directly):

```bash
cd /home/alex/projects/gustale.com
git merge-tree --write-tree origin/main HEAD   # 180b9ef677289f151b4c4df637b6541f3f8bb784
git archive 180b9ef677289f151b4c4df637b6541f3f8bb784 \
  tools/hermes-skills/gustale-atlas-writer | tar -x -C /tmp/merged_tools
```

The whole `gustale-atlas-writer` directory must be extracted, not just `check_atlas.py` — the
checker imports the sibling `sameness_check.py` and fails with
`ModuleNotFoundError: No module named 'sameness_check'` otherwise. The schema is at
`tools/hermes-skills/gustale-atlas-writer/scripts/atlas-record.schema.json`, **not**
`schemas/atlas-record.schema.json`.
