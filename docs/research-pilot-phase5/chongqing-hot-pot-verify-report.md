# Verify report — `chongqing-hot-pot` (Atlas pilot 1)

**Dish:** `chongqing-hot-pot` · id `a0967733-3c52-42c4-ad3f-dc1d06b5958e` · status `published`
**Record:** `.work/atlas/dish-chongqing-hot-pot/record.json` · 35,857 bytes
**SHA-256:** `544ea2119b9de37ca06db07bcab4ae5240fe79033bc255622e48614d8d11f8bd`
**Confidence proposed:** MEDIUM · **Stage:** 3 (verify) · **Write stage:** not run

This pilot **deepens an existing published dish**. It creates no new slug.

---

## 1. What the live page was before

| Field | Live value |
|---|---|
| `shortDescription` | The English Wikipedia lead: *"A Chinese hot pot called Chongqing hot pot, spicy hot pot, or mala hotpot, is usually eaten in restaurants. It resembles roadside malatang…"* |
| `descriptionSentences` | `[]` — no sentence rows |
| `statementCount` / `verifiedCount` | 1 / 0 |
| `unevidenced` | `true` |
| `sources` | `[]` |
| `categories` | `[]` |
| `dimensions` | cuisine `chinese` only |
| family | `dish` (a CONTENT TYPE, 397 published dishes), provenance `wikidata-class` |

The page carried a Wikipedia paragraph as its own description, with no sentence
rows, no source rows, and no verified statement. The pilot replaces the
Wikipedia text with sourced prose and populates the dimensions.

---

## 2. Sources — 19, all independent of Wikipedia

| Tier | Count | Meaning |
|---|---|---|
| S2 | 8 | peer-reviewed journal article |
| S3 | 5 | scholarly / official body |
| S5 | 1 | museum or professional publication |
| S6 | 5 | news, trade press, unattributed web |

**None** is cited in either Wikipedia article's reference list, except
`s16-meiweisichuan` (S6), which is retained only as a general reference for the
dipping-dish detail and supports **no** independent specific claim. The four
recovered Wikipedia-dependent sources (`s06-lifeweek`, `s15-cnwest`,
`s16-meiweisichuan`, `s17-dalongyi`) were audited; three were dropped outright.

### The load-bearing sources

| Source | Tier | What it carries |
|---|---|---|
| 王猛 & 仪德刚, 《农业考古》 2022(3) | S2 | the 107-mentions-across-48-books survey; the Qing as "the most reasonable origin period"; the other uses of the word 火锅 (medical pan, army issue, salt boiler) |
| 廖新月 & 蓝希瑜, 《南宁职业技术学院学报》 2023 | S2 | the four-stage Chongqing sequence: late-Qing boatmen's 开船肉 → early-Republic 水八块 → 1930s popularisation → wartime banquet |
| 肖坤冰 & 李怡婷, 《民族学刊》 2022 | S2 | Sichuan pepper, the 麻 flavour, Ba-Shu specificity |
| 宁静 et al., 《中国调味品》 2019 | S2 | the measured base formula and the 110 °C / 2-hour ciba-chilli fry |
| Wan & Dechsubha, *Technium Social Sciences Journal* 32(1) 2022 | S2 | the wharf-tracker account; the conclusion that the birthplace **cannot be established** |
| Tang, Ma & Gu, *Humanities and Social Sciences Communications* 2026 | S2 | the branding/translanguaging study; the beef-tallow and canella-oil base |
| 于帅 & 王思明, 《农业考古》 2022(3) | S2 | the late-Qing chilli market, from a 46-item gazetteer list |
| 林文郁, 《重庆晨报》 2023 | S6 | a dated source chain quoting 1938, 1942, 1946, 1947, 1948 and 1949 publications |
| 蓝勇, 《中国国家地理》 2014(02) | S6 | the three origin schools, and the note that no documentary proof exists |

**Shi Zibin 2024** (《巴蜀麻辣火锅发源地探析》) is bibliographically verified
through the authoritative CHNDOI resolver but its full text is captcha- and
subscription-blocked. It is **not** cited, and no fact rests on it.

---

## 3. The three gates

| Gate | Command | Result |
|---|---|---|
| G1–G5 sources + schema | `check_atlas.py record.json --sources-dir sources/` | `PASS: 0 error(s), 1 warning(s)` |
| G6 reference originality | `check_atlas.py record.json --reference-dir reference/` | `PASS (reference originality only): 0 error(s), 0 warning(s)` |
| Sameness vs published catalogue | `check_atlas.py record.json --catalogue catalogue.jsonl` | `PASS: 0 error(s), 1 warning(s)` |

The remaining warning in each case is the advisory that the *other* check was
not run in that invocation.

Run against the **merged tree** (`35f3efcc7821287ca546f51c3bc257dd3c0b366f`),
with its own 839-line checker and its own schema: **0 errors** on all three
gates. The merged checker is byte-identical to the branch copy.

### Formatting
The file is Biome-formatted: `biome format --write` over it is a no-op, and
`biome check .` over the whole repository reports **0 errors** — the same as pristine
`origin/main`, which reports 810 warnings and 0 errors.

The first draft of this record was written with `indent=1` and did not satisfy the
repository's `indentWidth: 2`. That was caught by the CI lint gate, not by the Atlas
checker, which reads JSON and does not care how it is laid out.

---

## 4. The three hand G6 comparisons

### 4.1 Comparison 1 — the English lead
The live description *was* the English Wikipedia lead. The record's
distinguishing content is the three Chinese names — 重庆火锅, 麻辣火锅 and
毛肚火锅 — and the explanation that 毛肚火锅 is named for tripe. The English
lead names the dish "Chongqing hot pot, spicy hot pot, or mala hotpot" and
does not give the Chinese names at all.

**Result:** distinct.

### 4.2 Comparison 2 — specific facts absent from all three reference texts
55 probes were checked against the English `chongqing-hot-pot`, Chinese
`麻辣火鍋` and Chinese `火鍋` extracts. **40 are absent from all three**,
including:

`宰房街` `水八块` `较场坝` `较场口` `保安路` `临江路` `毛肚火锅` `开船肉`
`民国23年` `肖坤冰` `李怡婷` `廖新月` `蓝希瑜` `王猛` `仪德刚` `宁静`
`许耀鹏` `杜阿如娜` `杨瑞香` `吴楠` `110` `糍粑` `200 g` `45 g` `14 g`
`9 g` `甘孜` `汉源` `1926` `1938` `1942` `1946` `1947` `1948` `1949` `水煮`
`菌汤`

The 15 probes that *do* occur were each checked against the record:

- `牛油` occurs in the record only inside the **citation title** of
  宁静 et al., not as prose.
- `九宫格` occurs in the record only in the **locator** `井字格（现九宫格）`
  and in ch8's differentiated claim.
- `1934` occurs only inside ch7's label and the gap noting that the 1926 and
  1934 restaurant dates are **not reconciled**.
- `毛肚` occurs in the record's own naming claim, the 1938 chapter, and the
  `names` block.
- `郫县` `永川` `黄喉` `鸭肠` `鸡杂` `猪脑` `涮` `油碟` `干碟` `豌豆`
  `醪糟` `鸳鸯` — the reference article's own vocabulary — occur **nowhere**
  in the record.

**Result:** the record does not borrow the reference article's vocabulary.

### 4.3 Comparison 3 — order and the two contested overlaps
The English lead's order is *Etymology → General recipes → History → In
Chongqing → In Sichuan → Ingredients and preparation → Culture → Regional
variations → Similar dishes*. The Chinese `麻辣火鍋` order is *起源 → 锅底 →
配菜 → 蘸料 → 衍生*. The record's About order is *broth and formulation →
the two spice routes → the origin question* — a third order, and the first
paragraph starts at the base rather than at a definition.

Two overlaps needed explicit differentiation:

**袁枚.** The general `火鍋` article cites only 《随园食单》〈戒火鍋〉 and
characterises 袁枚 as *disliking* hot pot. The record's ch2 cites a **different
passage from the same book** — 卷2《野鸡五法》, raw pheasant sliced thin and
put into the pot to be eaten the moment it is cooked — and the article's text
contains no occurrence of 野鸡. The record's ch2 scope note states that the
pot is a northern cooking vessel in that passage and that the Chongqing red
broth is not described there. The two do not contradict each other: one is a
complaint about the fashion for hot pot, the other a recipe in the same book.

**九宫格.** The general article attributes the grid to 重庆江边小贩, for
easier checkout. The record's ch8 makes a **chronological** claim instead —
that the grid is described as later than the eight-section pot it replaced —
which the article does not make. The article's reason for the grid and the
record's date for it are different claims.

**Result:** distinct on both.

---

## 5. Vocabulary decisions — checked against the live table

The `references/vocabulary-snapshot.md` is dated 2026-11-20 and says the live
host was unreachable, so it was transcribed from migrations. The live tables
have since drifted (115 families now carry a published dish, not 123; there are
35 contexts, not 4). The snapshot's own instruction — *"The writer must pick
from the table, not from this file"* — was followed, and every value used was
queried from the restored live dump.

| Dimension | Value used | Live check |
|---|---|---|
| family | `chinese-hot-pot` | exists, `FORM`, `listed=true`, parent `soup`, 0 published dishes |
| technique | `simmering`, `boiling`, `blanching` | all three exist in `dish_techniques`; `simmer` does not |
| course | `main-course` | exists in `dish_courses` |
| cuisine | `chinese` | exists, already attached to the dish |
| place | `CN`, `CN-CQ`, `CN-SC` | exist in `geo_entities.iso_code` |

**On the legacy category `hot-pots-communal-simmer`:** it is a `categories`
slug, and `apps/api/src/routes/atlas.ts` reads only the five dimension tables
(`dish_dish_families`, `_techniques`, `_courses`, `_ingredient_categories`,
`_contexts`) and deliberately **excludes** the legacy `dish_categories` flat
taxonomy. Writing a legacy category would be invisible on the Atlas page, so
it is not written. The dimension family carries the classification.

**On `facts.family`:** the live record's family is `dish` — a CONTENT TYPE
with 397 published dishes, attached with provenance `wikidata-class`. That is
a Wikidata placeholder, not a classification. `chinese-hot-pot` is the real
family for this dish; this pilot is its first published user.

**On the statement predicates:** the style guide is explicit that *"the writer
never creates a predicate. It proposes one in `agent.proposed_vocabulary`."*
An earlier draft of this record used 11 invented predicates. All 9 surviving
statements now use the **live** predicate vocabulary only:
`contains_ingredient` (4), `eaten_in_context` (2), `originated_at` (1),
`cooked_by` (1), `originated_at` (1).

Two genuinely new concepts are proposed rather than invented:
`heat_level` and `street_form`.

---

## 6. What is in the record

| Section | Count | Notes |
|---|---|---|
| sources | 19 | S2=8, S3=5, S5=1, S6=5 |
| statements | 9 | all live predicates |
| intro | 3 sentences, 69 words | budget 35–70 |
| about | 3 paragraphs, 238 words | budget 80–250 |
| places | 3 | `CN-CQ`, `CN-SC`, `CN` |
| names | 6 | 3 endonyms, 1 historical, 1 exonym, 1 romanization |
| history chapters | 9 | vessel → 袁枚 → wharf → 1926 shop → 1938 → 1942 → shoulder-pole → grid → 2022 survey |
| movements | 2 | `ch3 → ch7`, `ch7 → ch8` |
| variants | 0 | see below |
| connections | 0 | see below |
| proposed_vocabulary | 2 | |
| agent.gaps | 12 | |

**Variants are empty on purpose.** `variants[].target` must be an existing
catalogue dish slug, not a pot-configuration name. The nine-grid and yin-yang
forms are therefore carried in the prose and in ch8, not as variants. An
earlier draft that used free-form targets failed schema validation.

**Connections are empty on purpose.** There is no honest catalogue-level
`sichuan-hot-pot`, `malatang` or `shabu` dish to compare against. A weak
comparison would be worse than none.

**The dish record's own dimension set is untouched** — the Atlas API reads
five dimension tables and the record fills four of them.

---

## 7. The gaps (12)

Recorded in `agent.gaps` and worth the reviewer's attention:

1. The origin is **not settled**, and the record says so. 王猛 & 仪德刚 name the
   Qing only as *the most reasonable period on the evidence now available*;
   Wan & Dechsubha conclude the birthplace *cannot be established*. The
   wharf-labourer account, the Luzhou account, the Zigong account and the
   1926 宰房街 account are all carried, each marked as an account. Nothing in
   the record asserts a birthplace.
2. The 1926 and 1934 restaurant dates are **not reconciled**; both are carried.
3. McDougall 2020 is cited from its published abstract only — the full text is
   paywalled and was not read. No fact rests on it alone.
4. The modern trade figures (32,000 businesses, a 330-billion-yuan full-chain
   scale) come from a single 2026 S6 report and are **not** properties of the
   dish, so `st-industry` was removed rather than published.
5. The three heat grades (微辣, 中辣, 特辣) are recorded by the Chongqing Culture
   and Tourism Commission but the record model has no field for them.
6. The climate explanation is scholarly interpretation in the sources and is not
   written as prose.
7. `s08`'s 起源明末清初 dating is S3 reporting of a summary, not a sourced
   history, and is not carried as an origin statement.
8. Nine of the newspaper chapters rest on a 2023 article **quoting** the
   1938–1949 originals rather than the originals themselves; they are marked
   `reported_account`, `likely`, `specific: false`.

---

## 8. Review stop

This is stage 3. The write stage has **not** been run and no live write is
authorised. The pilot stops here for review.

**Not done, and why:**
- No live database write. `chongqing-hot-pot` is unchanged.
- The record is not committed; it lives under the gitignored `.work/`.
- `docs/research-pilot-phase5/chongqing-hot-pot-record.json` is still the
  earlier thin draft (3 statements, 5 chapters, `family: null`, invalid
  technique `simmer`). Replacing it is the next step, after review.
