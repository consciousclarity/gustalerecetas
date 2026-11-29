# Verify report — `chongqing-hot-pot`

**Stage:** 3 (verify) · **Entity:** dish `chongqing-hot-pot` ·
**Live id:** `a0967733-3c52-42c4-ad3f-dc1d06b5958e` · **Status:** `published`
**Record:** `record.json`, 35,883 bytes, SHA-256
`05a042acf1051f74…` (identical byte-for-byte to the committed
`docs/research-pilot-phase5/chongqing-hot-pot-record.json` after Biome's formatter)
**Conclusion:** **MEDIUM — stop at review. No live write is authorised.**
**Merged:** PR [#366](https://github.com/consciousclarity/gustale.com/pull/366) →
`f1dee497a8a346cb61def9f382b6b4a3100a9e9e` on `main`. Docs only; every deploy job skipped.

This report replaces the earlier one, which was written before the write stage ran and
described a record that did not yet exist in its final form. Everything below was re-checked
against the retained source captures on 2026-11-30.

---

## 1. What was checked, and how

| Check | Method | Result |
|---|---|---|
| Fact-by-fact against the sheet | every statement, chapter, name, place and sentence read against its cited capture | 3 citations corrected (§5) |
| G1–G5 + schema | `check_atlas.py` from the **merged** tree, `--sources-dir sources/` | PASS, 0 errors, 1 advisory warning |
| G6 (reference originality) | `check_atlas.py --reference-dir reference/` | PASS, 0 errors, 0 warnings |
| Sameness | `check_atlas.py --catalogue catalogue.jsonl` | PASS, 0 errors, 1 advisory warning |
| G3 (Wikipedia-independence) | `in_wikipedia_refs: false` on S1–S5 sources | 14 independent S1–S5 sources — PASS |
| G4 (three located specifics) | `specific: true` items, each backed by S1–S5 | 12 specific items — PASS |
| G6 distance (three hand comparisons) | read against the three reference articles | 3 of 3 PASS (§4) |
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
(Sichuan pepper, the `麻` taste, Ba-Shu specificity), **s20** (the four-stage chronology),
**s23** (the wharf trackers, the eight-compartment tin pot, and the finding that the birthplace
cannot be established), **s02** (the dated newspaper chain from 1938), **s11** (late-Ming chilli
introduction and the commercialisation regions).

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

### 5.5 Source-sheet fact 17 conflated two peppers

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

**No live write has been made.** This is the first record of its kind, so it stops at review
even if the gates are green. To approve: reply **APPROVED** on the card, and the record is
applied through the existing write paths and the English sentences are queued for translation.

---

## 10. Reproducing this

```bash
cd .work/atlas/dish-chongqing-hot-pot
CK=/tmp/merged_tools/tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py
python3 $CK record.json --sources-dir sources/       # G1–G5 + schema
python3 $CK record.json --reference-dir reference/    # G6
python3 $CK record.json --catalogue catalogue.jsonl   # sameness
```

The merged tree used for the checker:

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
