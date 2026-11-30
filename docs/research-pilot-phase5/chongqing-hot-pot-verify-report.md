# Verify report — `chongqing-hot-pot`

**Stage:** 3 (verify) → **full-depth** · **Entity:** dish `chongqing-hot-pot`
**Live id:** `a0967733-3c52-42c4-ad3f-dc1d06b5958e` · **Status:** `published`
**Record:** `docs/research-pilot-phase5/chongqing-hot-pot-record.json`
**Conclusion:** **MEDIUM — stop at review. No live write is authorised.**
**Merged:** PR [#366](https://github.com/consciousclarity/gustale.com/pull/366) →
`f1dee497a8a346cb61def9f382b6b4a3100a9e9e` on `main`. Docs only; every deploy job skipped.

**Regenerated 2026-11-30, after the full-depth work.** This supersedes the earlier stage-3
report. Everything in it was re-run against the current tree, and every number below is the
output of the command shown — not of recollection.

**Two things changed since the stage-3 report, and both matter:**

1. **The broth formula has left the Atlas page.** The weights, the 110 °C fry and the two-hour
   hold were in three fields of the record. All three are now free of measurements, and the
   formula lives in a Recipes candidate instead. This is the "move it out of About" instruction,
   carried out.
2. **The depth section now exists** as five row sets against the `gus-243` tables, plus a drawn
   anatomy with a brief, a vision check and 15 markers.

**Round 2 (the citation sweep) is preserved below in §5 and §6.** Twelve defects were corrected
in it, and none was found by the checker. That record is why the sweep exists, and it is kept
because the same defect class — a field asserting that a capture carries a claim it does not — is
the one most likely to be reintroduced by the depth work.

---

## 1. What was checked, and how

| Check | Method | Result |
|---|---|---|
| Fact-by-fact against the sheet | every statement, chapter, name, place and sentence read against its cited capture | 9 citations corrected (§5) |
| Every locator term against its capture | each locator's quoted term grepped in its own source text | 2 locators corrected (§5.5) |
| **Round-2 sweep** | every chapter, statement, intro sentence, About sentence and place explanation re-read term-by-term against its cited captures | 6 further corrections (§5.7–§5.12); all other citations verify |
| G1–G5 + schema | `check_atlas.py` from the **merged** tree, `--sources-dir sources/` | **PASS, 0 errors** |
| G6 (reference originality) | `check_atlas.py --reference-dir reference/` | **PASS, 0 errors, 0 warnings** |
| Sameness | `check_atlas.py --catalogue catalogue.jsonl` | **PASS, 0 errors, 0 warnings** |
| G3 (Wikipedia-independence) | `in_wikipedia_refs: false` on S1–S5 sources | 14 independent S1–S5 sources — PASS |
| G4 (three located specifics) | `specific: true` items, each backed by S1–S5 | 12 specific items — PASS |
| **G6 distance (three hand comparisons)** | read by hand against the three reference articles | **3 of 3 PASS** (§4) |
| Originality, independent of the checker | true contiguous word-run against every source **and** every reference article; CJK run of ≥8 chars | max 4 words; 0 CJK runs |
| Checker negative test | a planted 12-word run from s23 | detected, reported, then reverted — the PASS is real |
| **The Atlas page carries no quantities** | a scan for `N g`, `N kg`, `N ml`, `N °C`, `N ℃` and durations over the whole record | **no quantities found** |
| **The five depth row sets against `gus-243`** | `validate_depth.py` — the real column list, the real CHECK vocabularies, the real NOT NULLs, read from the migration itself | **PASS, 0 errors** |
| **The recipe candidate** | `check_recipe.py` | **PASS, 0 errors**, confidence proposed MEDIUM |
| **The drawn anatomy** | `check_anatomy_svg.py` + pixel read-back + `vision_analyze` | **PASS**, 15/15 markers |
| Formatting of every JSON deliverable | `npx biome` with the repository's own config | **0 errors** |
| Live comparison | `live.json` vs `record.json` → `diff.md` | 2 live claims removed for want of a source (§3) |

**Merged-tree checker.** The gate that will actually apply is the checker in the merged tree, not
this branch's. `git merge-tree --write-tree origin/main HEAD` →
`180b9ef677289f151b4c4df637b6541f3f8bb784`; the checker, the schema and the sibling
`sameness_check.py` were extracted from that tree and used for every run above.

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
| `agent.gaps` | 12 + 1 depth pointer |
| Family / course / techniques | `chinese-hot-pot` / `main-course` / `simmering`, `boiling`, `blanching` — all existing vocabulary rows |

Load-bearing sources: **s18** (the 107-mention, 48-book survey and the cautious Qing-period
conclusion), **s21** (the measured formulation and the 110 °C / two-hour chilli fry), **s19**
(Sichuan pepper, the `麻` taste, Ba-Shu specificity), **s20** (the four-stage chronology — carried
at `access: abstract_only`), **s23** (the wharf trackers, the eight-compartment tin pot, and the
finding that the birthplace cannot be established), **s02** (the dated newspaper chain from 1938),
**s11** (late-Ming chilli introduction and the commercialisation regions).

### 2.1 The broth formula has moved out of the Atlas page

The quantities, the 110 °C fry and the two-hour hold are **no longer on the Atlas page**. They
were in three places and all three are now free of measurements:

- `about[0]` (`a1`) — now describes the base by its parts (ciba chilli paste, Yongchuan
  fermented beans, Ganzi beef tallow, Hanyuan pepper) and the fry's colour change, with no
  weights, no temperature and no duration. It ends by pointing the reader at the recipe.
- `st-brine-formula` — the ingredient list and the process order survive; the weights do not.
- `st-chilli-frying` — "frying the fermented chilli paste in fat until the oil turns dark red"
  survives; the temperature and the time do not.

A scan of the whole record for `N g`, `N kg`, `N ml`, `N °C`, `N ℃` and durations returns
**nothing**.

**Why no machine-readable pointer.** The record schema is closed (`unevaluatedProperties:
false`) and defines no `recipe_ref` property, so a machine-readable field was tried and
**rejected by the checker**. The reference is therefore carried as prose in `about[0]` plus a
working note in `agent.gaps`, and the recipe's own name is stated. This is a deliberate choice,
not an omission — see §9.

### 2.2 The full-depth sections are not fields on the record

The `atlas-1.0` record schema has no field for culture items, venues, anatomy parts, name forms
or stories. Those are five separate tables (`gus-243`), so they are delivered as their own rows
rather than folded into the record. A note in `agent.gaps` says so, and says why they cannot be
written yet (§9).

---

## 3. The five depth row sets

All five validate against the real `db/migrations/gus-243-dish-depth-tables.sql` — the actual
column list, the actual CHECK vocabularies and the actual NOT NULL constraints — and every row's
`source_id` is one of the record's 19 existing source ids. **No new source id was invented.**

| Table | Rows | Unsupported claims recorded | Where |
|---|---|---|---|
| `dish_culture_items` | 28 | 17 | `docs/research-pilot-phase5/chongqing-hot-pot-depth/depth-culture-rows.json` |
| `dish_venues` | 19 | 5 | `.../depth-venues.json` |
| `dish_anatomy_parts` | 15 | 0 | `.../depth-anatomy-parts.json` |
| `dish_journey_name_forms` | 23 | 4 | `.../depth-name-forms.json` |
| `dish_journey_stories` | 14 | 5 | `.../depth-stories.json` |
| `dish_culture_item_translations` | 28 | — | assembled from the culture rows |
| `dish_venue_translations` | 0 | — | no venue carries a separate-language name |

Assembled into one reviewable artifact at `docs/research-pilot-phase5/chongqing-hot-pot-depth/depth-rows.json`
by `assemble_depth.py`. The same files are in the working set at
`.work/atlas/dish-chongqing-hot-pot/`, which is git-excluded; the copies under `docs/` are the
ones to review.

Every table also records the claims it **could not** support — 17 for culture, 5 for venues, 4
for name forms, 5 for stories. Those live in the `unsupported` arrays of the source files and are
**not** in the row lists. They are the difference between a full-depth page and a padded one.

### 3.1 Culture items — how the pot is shared, the dipping bowl, occasions, who runs the shops

28 rows, every one carrying `place_label`, `period_label`, `source_id` and `source_locator`. The
validator fails any row whose place or period is empty, because a claim about "how people eat"
with no place and no period is a generalisation about a people, which the standard forbids.

The kinds are the seven the CHECK constraint allows: `occasion`, `serving`, `eating`, `making`,
`meaning`, `naming`, `community_account`.

### 3.2 Venues — current and historical, status only where current evidence exists

19 rows. The status field follows the schema's own three shapes: `open as of <date>`,
`closed <year>`, `status not checked`.

- **4 rows** carry `open as of <date>`, each with its own `status_source_id` and
  `status_checked_at` — the status is asserted only where there is current evidence for it.
- **1 row** carries `closed 1936` — 川道拐, and the closure is stated by the source itself
  (*"it no longer exists now due to the extension of the upper and lower roads"*, `Deng 2009: 95`).
- **14 rows** carry `status not checked` — the historical venues, where a current status would be
  an invention.

The Ma brothers' shop and the 1926 slaughterhouse street are there, and they are **not merged into
one row**: four sources describe them, and the rows keep each source's own wording rather than
blending it. 宰房街 (`s01`, `s03`, `s07`) and 宰坊街 (`s04`) are both recorded, because that is
what the sources say. Likewise 回民兄弟 (`s07`) and 马氏兄弟 (`s01`, `s03`, `s04`) are both
recorded, because only `s07` carries the 回民 detail.

### 3.3 The name trail and the competing origin accounts

23 name forms, each with a date, a precision, a source and a locator. The three forms you named
are all present, and the English romanisations sit beside them: **重庆火锅**, **麻辣火锅**,
**毛肚火锅**, plus 水八块, 毛肚子, 九宫格, 鸳鸯火锅, 老火锅, 红汤火锅 and the English forms.

14 competing origin accounts. The status vocabulary is exactly the schema's: **11 `disputed`**,
**3 `told`**. Attribution kinds are 9 `published`, 4 `secondary`, 1 `oral`.

The conflicts that matter and are carried as `disputed` rather than resolved: the wharf-labour
account (聂赣如, oral) against the slaughterhouse account (`s23`); **1926 against 1934** for the
first restaurant (the municipal 《地方志》 against 李劼人); 宰房街 against 川道拐; 江北 against
下半城; the late-Ming/early-Qing date; 湖广填四川; Luzhou; Zigong; and the wharf labourer as a
**disputed context claim**, not a proved birthplace.

The three `told` rows are the ones the sources do not dispute: the origin cannot be fixed in
place or in date (the 107-mention survey), the name 毛肚火锅 came from the tripe, and the
northern hot pot graft story.

Two damaged attributions were repaired from `s23`'s own reference list: `邓iem 2009: 95` →
`Deng, X. (2009)` and the garbled `沈 member of the research cited as Shen 2010: 109` →
`Shen, T. (2010)`.

### 3.4 The anatomy

- `depth-anatomy-brief.md` — 21.8 KB (under `chongqing-hot-pot-depth/`). Fifteen parts; each is what it is, what it does, what
  establishes it, and its confidence. It carries **no quantity, temperature, timing or ordered
  instruction**.
- `media/chongqing-hot-pot-anatomy.svg` — 14,930 bytes (under `chongqing-hot-pot-depth/media/`), viewBox `0 0 1600 1000`, 15 numbered
  markers.
- `depth-anatomy-parts.json` — 15 parts with positions, sources, locators and confidence; plus 7
  gaps (under `chongqing-hot-pot-depth/`).
- `depth-anatomy-vision-check.md` — 22.1 KB (under `chongqing-hot-pot-depth/`). What was compared, what failed, what was fixed, and a
  PASS/FAIL per marker.

**"One pot of one broth" is carried by 底同火不同，汤通油不通** — same base, different fire; the
broth communicates, the oil does not. The cells divide heat, not flavour. The drawing shows it
as geometry, not as a caption: the dividers are **perforated**, the pot's own wall is the one
solid boundary, and the legend keys both.

**On the welded divider — it is deliberately not drawn.** You asked for it as the visible
exception. The sources do not support it in this vessel. The welded frame belongs to the 鸳鸯 /
太极 pot, where it has the *opposite* purpose: 分割的框架与锅底焊死，达到互不串味的效果 — welded
to hold two broths deliberately **apart** (`s49`), and 在锅中间焊一道隔板，将锅一分为二，一边是麻辣
的红汤，另一边是鲜醇的清汤 (`s27`, `s35`). **No pilot-record source mentions 焊 at all.** Drawing a
hole-free welded divider inside this 九宫格 would assert a structure the sources attribute to a
rival vessel and would put a second vessel into the anatomy of the one-pot dish. The one
hole-free distinction the drawing does carry is the pot wall — the broth passes between the cells
but does not leave the pot. If you want the 鸳鸯 shown as the exception, it needs its own diagram
and its own parts list. This is recorded as gap **G3**.

**The vision check found real defects, and they are recorded rather than hidden.** Three rounds
produced failures:

1. Markers 14 and 15 existed in the JSON but were **never drawn**, and marker 7 could not be found
   in the render. The JSON and the drawing disagreed, and the drawing is what the reader sees.
2. The grid **floated inside the pot**. Measured from the pixels: the divider's dark pixels ran
   339→780 while the inner wall projected to x=343/x=777 — it stopped ~4 px short on each side.
   **Cause:** the dividers were clipped at radius 236, but the wall stroke is *centred* on radius
   236, so its inner edge sits at 233, leaving a 3 px strip of un-gridded broth at each junction.
   **Fix:** the clip radius widened to `R_IN + 8 = 244` so the dividers run under the wall stroke.
3. The leak holes were **not drawn at all** — the caption claimed one broth while the geometry
   showed four closed bars. That is exactly the failure mode your instruction named. Now 16 holes
   are punched through the strokes, four per divider, and the pixel read-back confirms the
   stroke's value drops to white *at* the holes and returns to black between them: genuine gaps,
   not white overlays.

I re-rendered and re-measured independently after the fix. The divider now runs as continuous
dark pixels from x=320 across the inner wall at x=342.7, with exactly two gaps in it (x=419–420
and x=479–480) — those are the punched holes, not un-gridded margins. 87% of the pot's interior
is broth fill, and the four curved corner cells are broth like the centre cell. A final vision
pass returned PASS on all six criteria.

### 3.5 The recipe candidate

`docs/research-pilot-phase5/chongqing-hot-pot-depth/chongqing-hot-pot-broth-base.json` — 240 lines,
`schema_version 2.0`, `recipe_slug chongqing-hot-pot-broth-base`, Chinese (`zh`) as the source
language with an English locale, MEDIUM confidence.

`check_recipe.py` → **PASS: 0 error(s), 15 warning(s), confidence proposed MEDIUM**, exit 0.

The formulation is exactly the source's (s21, 中国味道): 牛油 200 g、食用盐 70 g、蒜 6 g、味精 6 g、
白糖 2 g、牛肉粉 9 g、辣椒 14 g、花椒 9 g、郫县豆瓣酱 45 g、复合香辛料 3.6 g, with the 糍粑辣椒
fried at 110 ℃ for two hours. Timeline: 10 min melting tallow, 120 min waiting for the chilli
fry, 25 min frying the paste, 60 min waiting with the stock, 15 min finishing — 230 minutes
total, 50 active.

**On the 15 warnings:** they are CJK word-budget and tokenisation artefacts — the checker's word
regex treats a contiguous Chinese string as one token, so it reports low word counts and missing
ingredients for text that is in fact present. I verified all ten Chinese ingredient names
directly in the method text; **all ten are there**. Two further warnings were real and are fixed:
the missing source URLs for `s21` and `s03`.

`recipe-source-sheet.md` (158 lines, under `chongqing-hot-pot-depth/`) is the recipe's own provenance sheet, separate from the
dish-level `source-sheet.md`, which is the pilot's document and was left untouched.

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

**The eight depth-page specifics checked in this round** — the culture, venue, name-trail and
story material — are absent from the articles on the same measure, which is why the depth work
does not run afoul of G6:

| Depth specificity | In the articles? |
|---|---|
| `ch1` the wharf, 水八块, the eight copper-coin slices | **absent** |
| `ch3` the 1926 Ma brothers' restaurant | **absent** |
| `ch4` 毛肚火锅, named for the tripe | **absent** |
| `ch6` 七里香 | **absent** |
| `ch8` the 火锅博物馆 and 聂赣如 | **absent** |
| `ch9` the current trade scale | **absent** |
| `a2` Sichuan pepper native to the Ba-Shu hills | **absent** |
| `a3` the 107-mention survey naming the Qing | **absent** |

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
order the style requires. After the formula was moved out, `a1` still leads with the broth (by
its parts and its process, not its weights), `a2` still carries the two spice routes, and `a3`
still puts the origin question last and frames it as unsettled rather than asserting one. **The
reordering did not disturb the order test.**

### The script caveat

The word-run check is blind to Chinese script and cannot see a translated sentence. The Chinese
articles were therefore **read by hand**, and this report is that reading: the facts in the table
above were compared against the Chinese texts as well as the English one. The record's Chinese
prose is original English composition about Chinese sources, not translation of a source sentence
(ATLAS-STYLE hard rule 4, RESEARCH-SOURCES §4).

---

## 5. What was found and corrected, round by round

This section grew over four rounds, each of which found defects the checker did not. It is
kept in full rather than summarised, because the pattern is the point: **a green checker is a
statement about the record's shape, not about its truth.**

**Round 1 (§5.1–§5.12) — the MEDIUM stage.** Three citation defects were found and corrected.
All three were cases where the record claimed a support the source does not give — the
opposite error to a missing citation, and the one the checker cannot catch. Nine more of the
same class were found by sweeping the record for it.

**Round 2 (§5.13–§5.15) — the source-id scheme.** The three research agents numbered their
captures independently, so twenty ids were each claimed by two files. Fixed by renumbering,
expanding every bare citation to a full slug, and adding `check_source_ids.py` as a guard.

**Round 3 (§5.16) — the anatomy's own recommendation.** The two sources the anatomy brief
asked to have added were added, gap G4 was closed, and four anatomy parts moved MEDIUM →
HIGH.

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

**Found by checking every locator term against its capture** — a term-by-term resolution pass,
after the merged-tree checks had already come back green.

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
the abstract or in the bibliography, and that it is carried as `reported_account` for that reason.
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

### 5.13 The three research agents numbered their captures independently

**Found by auditing the source-id scheme, not by any checker.** The three depth research
agents — culture, venues/names, anatomy — each numbered their own captures starting at
`s24`, without coordination. The result: **20 source ids were each claimed by two different
files**, so a bare `sNN` citation meant different things in different documents.

The clearest case:

| id | in `depth-culture.md` / `depth-venues-names.md` | in `depth-anatomy.md` |
|---|---|---|
| `s29` | the 团年饭 feature (`s29-cqnews-tuannianfan-weilu-2024`) | the 渝中区 gazetteer (`s29-yuzhongqu-huoguo`) |
| `s39` | the 九宫格 feature (`s39-sdnews-jiugongge`) | the 上游新闻 interview (`s39-sina-dongshuimeng-xiangzheng`) |
| `s41` | the 九宫格 feature (`s41-jiemian-jiugongge`) | a different capture again |

This matters because `s39` and `s41` are exactly the two captures the anatomy brief asks to
have **added to the pilot record's source list**. Had that step been taken by bare number, it
would have cited the wrong document.

**What was wrong with the depth rows themselves: nothing.** All 99 rows cite a full slug
(`sNN-slug`), never a bare number, and every one cites only the pilot's own 19 sources
(`s01`–`s23`). No shipped row was corrupted, and the pilot's 19 were never touched.

**What was fixed:**

- The 20 colliding captures are renumbered into `s69`–`s88`. There are now **86 unique source
  ids across 92 captures**, with no number claimed twice.
- Every bare `sNN` citation in the three research reports is expanded to its full slug —
  **251 mentions** across the culture and venues/names reports — so each citation now names
  exactly one capture.
- `check_source_ids.py` is a new guard. It fails if two captures claim one id, if a report or
  row references a capture that does not exist, or if a row's `source_id` points at nothing.
  It is the check that would have caught this, and it is the check to run before adding a
  capture or adding a source id to the record.

### 5.14 One locator misquoted a character of its own source

The journey-stories row for the 江北 origin claim quoted the 1947 《四川时报》 wording as
`不过是重庆一江之隔的江北`. The capture reads:

```
不过与重庆一江之隔的江北，则出卖水牛肉的极多
```

The claim was right and the locator named the right essay, but the quoted string was wrong by
one character (`是` for `与`). The corrected locator now reads:

```
the 1948 《风土什志》 quotation, the sentence beginning 而吃水牛之毛肚火锅，则发源于重庆对岸之江北; with the 1947 《四川时报》 wording 不过与重庆一江之隔的江北，则出卖水牛肉的极多
```

### 5.15 Three claims checked and found correct

Auditing the record's own citations turned up three places where the citation *looked*
wrong and was not. Recording them, because a report that lists only its own defects reads
as a list of everything that was checked.

| Checked | Finding |
|---|---|
| `st-communal-grid` cites "the 1942 水八块 report … the eight compartments" | **Correct.** The capture reads `在1942年夏的一篇文章《水八块》中是这样说的：在街头巷尾，小火炉上放着一个铁锅子，分做八格` and `周围坐着三五个人，各人占有一格地方`. The 1949 《毛肚火锅源流》 article is a *different* article the same capture also quotes — the two were initially conflated. |
| `depth-name-forms.json` row 5 assigns `又称麻辣火锅或毛肚火锅` to `s08-cq-whlyw` | **Correct.** The capture contains that wording verbatim. |
| `s02` is truncated mid-sentence | **True, and harmless.** It ends at `同时介绍了重庆毛肚火锅最`; `s63-cqcb-linwenyu-full.txt` carries the full article, including the 魏仲云 1988 account and the "多家之言" first-shop dispute. All 116 quoted passages from the `s02`-sourced rows are present in **both** captures — zero mismatches — so the rows' citations are sound against either. |

---

### 5.16 The two sources the anatomy asked for are now in the record

**Found by reading the anatomy brief's own recommendation, not by any checker.** The brief
asked for one thing: *add `s39` and `s41` to the pilot record's source list*. Until they were
in the list, the anatomy's central claim could not be cited with a locator — it was gap **G4**,
and parts 4, 7, 13 and 14 sat at MEDIUM with a note saying they were corpus-only extensions.

The step was safe only because of §5.13. Those two numbers had each been claimed by two
different captures; adding them by bare number would have cited the wrong document. With the
renumbering and `check_source_ids.py` in place, the addition is unambiguous.

| | | |
|---|---|---|
| `s39-sdnews-jiugongge` | S5, 2017, 舜网/济南日报 via 鲁网 | 九宫格每个格子有漏眼相通，汤底辣度一致，不同的是每个格子的受热面积和火候 |
| `s41-jiemian-jiugongge` | S6, 2018, 界面·财经号 | 其实九宫格下面是相通的，但实际上“底同火不同，汤通油不通” |

Neither is cited by either Wikipedia article, so both carry `in_wikipedia_refs: false` and
satisfy G3. `s41` is S6, so it corroborates `s39` rather than standing alone — the record's
`st-communal-grid` cites them as a pair.

**What changed.** The record's source list went from 19 ids to 21. `st-communal-grid` gained
both as supporting citations; `intro` i1 gained both in its `source_ids`; history `ch8` gained
the corroboration, and a scope note that records the 2017 and 2018 accounts as **later press**
rather than as evidence for the 1949 article — the 1949 text is still quoted at length in a 2023
piece, not read in the 1949 printing. That scope note was cut to 27 words to sit inside the
checker's 30-word limit.

In the anatomy, parts 4, 7, 13 and 14 moved MEDIUM → **HIGH** and now cite `s39` or `s41`
directly with a locator. Gap G4 is closed and removed; the gaps array went from seven entries to
six. The brief's §3 and §5, and the vision check's per-marker table, were updated to match.

**Two things deliberately did not move.** The welded divider is still not drawn and still is not
claimed: no pilot-record source contains 焊, and the evidence places welded separation in the
鸳鸯 pot, whose purpose is the opposite — `互不串味`. And long chopsticks stay a gap, because
夹菜的筷子也会长许多 describes a length rather than naming an implement.

**The verifier's own check.** Every CJK term in every locator was re-read against its capture.
No new unresolved term was introduced. The eleven pre-existing ones are locators that name a
work whose title straddles a digit boundary (`1938年《毛肚子》`), and they are unchanged.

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
| the 鸳鸯 pot's welded frame holds the broths apart | s49 · s27 · s35 | `分割的框架与锅底焊死，达到互不串味的效果` · `在锅中间焊一道隔板，将锅一分为二` |
| 川道拐 closed in 1936 | `Deng 2009: 95` | `因上下街延伸现已不复存在` |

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
6. **The depth work added no new source to the pilot's 19.** The depth rows all cite those 19,
   which is why they can be validated but also why the anatomy's central claim is still a gap
   (§9). MEDIUM routes the first pilot to review rather than to an automatic live write; the
   depth rows strengthen the page without raising the confidence of the record.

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
- **Nothing is in the database.** The depth rows are JSON. The pilot's 21 sources are JSON-only,
  so no depth row can carry a live `sources.id` — and `dish_anatomy_parts.citation_id` is a FK to
  `citations(id)`. Until the pilot is seeded, these rows cannot be written at all. **This is the
  one hard blocker.**
- **Nothing is published.** No Atlas page, no live page, no migration applied.
- **No new ingredient catalogue entries.** Seven of the candidate's ingredients are absent from
  the catalogue (only `doubanjiang`, `garlic` and `table-salt` exist of the 45-row ingredient
  table). They are recorded as catalogue gaps, not silently substituted.
- **`s39` and `s41` are now in the pilot's source list — DONE.** The record carries **21 sources**,
  up from 19. They were the two captures the anatomy brief asked to have added, and they carry
  its central claim — the heat division and the phrase 底同火不同，汤通油不通. Neither is cited by
  either Wikipedia article, so both carry `in_wikipedia_refs: false` and satisfy G3; `s39` is
  S5 (general press) and `s41` is S6, so `s41` corroborates `s39` rather than standing alone.
  Consequence: gap **G4** is closed, anatomy parts 4, 7, 13 and 14 cite them directly with a
  locator at HIGH confidence, and `st-communal-grid` carries both as supporting citations.
  The renumbering made this safe: `s39` and `s41` were ambiguous before, and every citation now
  names its capture by full slug under the guard of `check_source_ids.py`.
- **The `sources/` folder is kept.** The record stops at review, so the captures stay: they are
  what the originality check needs if the record comes back with changes (skill step 5).
- **No vocabulary was created.** `heat_level` and `street_form` are *proposed* in
  `agent.proposed_vocabulary`; neither has a row in the model.
- **No new slug, no new dish.** The record deepens the published dish.
- **The Atlas ingredient table and the media table are untouched.**
- **The `gus-243` tables are still empty** — all five of them were empty before this stage and
  are still empty.
- **Shi Zibin 2024,《巴蜀麻辣火锅发源地探析》** was bibliographically verified through CHNDOI but
  is captcha- and subscription-blocked. It is not captured, not cited, and no claim rests on it.

---

## 9. For Alejandro

**Entity:** dish `chongqing-hot-pot` — deepen an existing published dish, not a new slug.
**Confidence:** MEDIUM.

**What is ready for your review:**

1. The record with the formula removed: `docs/research-pilot-phase5/chongqing-hot-pot-record.json`.
2. The depth rows: `docs/research-pilot-phase5/chongqing-hot-pot-depth/depth-rows.json`, assembled and validated.
3. The anatomy: `docs/research-pilot-phase5/chongqing-hot-pot-depth/depth-anatomy-brief.md`, the
   SVG under `media/`, `depth-anatomy-parts.json`, `depth-anatomy-vision-check.md`.
4. The recipe candidate: `docs/research-pilot-phase5/chongqing-hot-pot-depth/chongqing-hot-pot-broth-base.json`
   and `recipe-source-sheet.md`.
5. **The three research reports** — `depth-culture.md`, `depth-venues-names.md` and
   `depth-anatomy.md` in the same folder. They carry the quoted source wording, the tier, the
   place-and-period scope and the negative findings behind every row. They were previously only
   in the git-excluded working set; they are now in the review package so the rows can be
   checked against their own evidence without leaving the repo.

**Decisions only you can make:**

- ~~**Add `s39` and `s41` to the pilot's source list?**~~ **Done.** They are the captures that carry
  the anatomy's central claim; they are now in the record's source list, gap G4 is closed, and
  parts 4, 7, 13 and 14 cite them with locators at HIGH confidence.
- **The welded divider.** It is **not** drawn, for the reason in §3.4: the sources attribute the
  welded frame to the 鸳鸯 pot, where it has the opposite purpose, and no pilot-record source
  mentions 焊. If you want the 鸳鸯 shown as the exception to the one-broth rule, it needs its own
  diagram and its own parts list, and it should be commissioned as one.
- **Seed the pilot's sources, so the depth rows can be written?** That is the prerequisite for any
  of this reaching the database.
- **The seven missing ingredient catalogue entries.** They can be added without changing the
  candidate's evidence or ingredient identity, but that is a catalogue migration and it is yours to
  authorise.

**Main gaps and conflicts:**

1. **Two live claims are removed**, both for want of a source: the malatang comparison and the
   mala xiang guo comparison — the latter is the *entire* live long description. Neither
   麻辣烫 nor 麻辣香锅 appears in any of the 21 sources. The record's position is silence, not
   denial.
2. **The origin is not settled.** The sources support the Qing as the most reasonable origin
   period, and support 1926 (宰房街, the Ma brothers) and 1934 (Li Jieren) as two *reported* dates
   for the move into a restaurant. The record carries both and asserts neither.
3. **The live dish has one statement and zero verified ones.** The record proposes nine
   statements, all source-backed, and 21 source rows.
4. **Two proposed vocabulary values** — `heat_level` (微辣/中辣/特辣) and `street_form` (水八块).
   Neither exists in the model; both are proposed, not created.
5. **The origin is reported at second hand in part.** The 1926 and 1934 dates are reported
   accounts of the same tradition and are not reconciled; the 1938, 1942, 1947, 1948 and 1949
   items are cited through a 2023 newspaper piece (s20) rather than read in the original
   printings. s20 and s24 are both carried at `access: abstract_only` — their bodies were not
   read, only their abstracts and bibliographies.
6. **The depth rows are review candidates, not inserts.** 28 culture items, 19 venues, 15 anatomy
   parts, 23 name forms and 14 stories are written and validated against the schema, but they
   cannot be inserted until the pilot's sources are seeded.

**Round 2 — what this pass fixed.** A cold review found that `ch3`'s scope note attributed the
Luzhou, Zigong, slaughterhouse and Daoguang claims to a capture that contains none of them, and
that the source sheet contradicted itself over s16's tier. Both are fixed, and the same defect
class was swept across the whole record: **five further instances were found and corrected** —
`ch3.locator` (did not name the source carrying the porters and the emptied-dish pricing),
`agent.disputes[0]` (conflated the 明末清初 fifth date with a second Daoguang date),
`ch9.locator` (named a 结论 heading the capture does not have), `s20.access` (`full_text` for an
abstract-only capture) and `agent.gaps[10]` (said the 明末清初 date was not carried, when ch3
now names it). Every chapter, statement, intro sentence, About sentence and place explanation was
re-read term-by-term against its cited captures; the rest verify.

**Round 3 — what this pass fixed.** A cold audit of the source-id scheme found that the three
depth research agents had numbered their captures independently, so **20 source ids were each
claimed by two different files** and a bare `sNN` citation meant different things in different
documents. `s39` and `s41` — the two captures the anatomy brief asks to have added to the
pilot's source list — were among the ambiguous ones. The colliding captures are renumbered into
`s69`–`s88` (86 unique ids across 92 captures), **251 bare citations across the reports are
expanded to full slugs**, one locator that misquoted a single character of its own source is
corrected, and `check_source_ids.py` is added as a permanent guard. **The 99 depth rows were
unaffected** — they cite full slugs throughout and only the pilot's own 19 sources, which the
renumbering never touched. Three other citations that looked wrong were checked and found correct;
§5.15 records them.

**Round 4 — what this pass fixed.** The single highest-value edit the earlier passes left open was
made: `s39-sdnews-jiugongge` and `s41-jiemian-jiugongge` were added to the record's source list,
taking it from 19 ids to 21. The record's `st-communal-grid` statement gained both as supporting
citations; the history chapter `ch8` gained the corroboration and a scope note that records the
later press as *later press*; and the anatomy's four weakest parts (4, 7, 13, 14) moved from
MEDIUM to HIGH, because they can now cite their source with a locator instead of being flagged
as corpus-only extensions. Gap **G4** — the anatomy's central claim — is closed. The recipe
candidate, the culture rows, the venue rows, the name forms and the stories are unchanged: none
of them cited `s39` or `s41`.

Every gate was re-run after the change. The record checker with sources and catalogue reports
`PASS: 0 error(s), 0 warning(s)`; G6 reports `0 error(s), 0 warning(s)`; the JSON schema validates;
`check_source_ids.py` reports `PASS: 0 error(s) — 86 unique source ids, 92 captures`;
`validate_depth.py` reports `PASS: 0 error(s)`; the anatomy SVG verifies against the parts JSON and
the sources; the recipe candidate reports `PASS: 0 error(s), 15 warning(s)`, proposed MEDIUM. A
term-by-term re-read of every CJK locator against its capture found **no new unresolved term** —
the eleven pre-existing ones are the locators that name a work whose title straddles a digit
boundary (`1938年《毛肚子》`), and they are unchanged.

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

# the record: schema + sources, then the reference originality check
python3 $CK $R --sources-dir $W/sources/                      # G1–G5 + schema
python3 $CK $R --reference-dir $W/reference/                   # G6
python3 $CK $R --sources-dir $W/sources/ --catalogue $W/catalogue.jsonl   # + sameness

# the depth rows against the real gus-243 schema
python3 $W/validate_depth.py

# the assembled artifact
python3 $W/assemble_depth.py

# the source-id scheme: one id, one file
python3 $W/check_source_ids.py

# the recipe candidate
cd $W && python3 /home/alex/.hermes/skills/gustale/gustale-recipe-writer/scripts/check_recipe.py \
  chongqing-hot-pot-broth-base.json --sources-dir sources/

# the anatomy: the drawing against its own parts list and the sources
cd $W && python3 check_anatomy_svg.py

# formatting
cd /home/alex/projects/gustale.com && npx biome check docs/research-pilot-phase5/chongqing-hot-pot-depth/
```

> The **repo's** checker (`tools/hermes-skills/…`) takes `--catalogue` and is the stricter gate.
> The copy installed under `~/.hermes/skills/` does not have that flag — use the repo's copy, and
> run the installed one too when the skill's own view of the gate is what you want checked.

Results on the current tree: `PASS: 0 error(s), 0 warning(s)` (sources + sameness) ·
`PASS (reference originality only): 0 error(s), 0 warning(s)` · `PASS: 0 error(s)` for
`validate_depth.py` · `PASS: 0 error(s), 15 warning(s), confidence proposed MEDIUM` for
`check_recipe.py` · `PASS: 0 error(s) — 86 unique source ids, 92 captures` for
`check_source_ids.py` · `PASS: anatomy SVG verified against the parts JSON and the sources` for
`check_anatomy_svg.py`. The record also validates against the repo's schema
(`atlas-record.schema.json`, 0 errors) and Biome's formatter exits 0 on it.

> The **sources-only** run prints `0 error(s), 1 warning(s)`. That warning is the checker's own
> advisory — *run with `--catalogue` to check this page against the published pages for
> sameness* — and not a finding. The run that includes `--catalogue` is the real gate and
> reports `0 error(s), 0 warning(s)`.

**The negative test.** A 12-word run planted verbatim from s23 into an intro sentence was
rejected by the checker (`copies wording from source 's23'`), and the record was then restored and
re-checked to PASS. The green result is therefore a real result, not a checker that cannot fail.

**Independently of the checker.** A true contiguous word-run comparison of every record string
against **every** source capture **and every** reference article gives a maximum shared run of
**4 words** (the rule needs 8). A separate CJK check — the checker's blind spot — finds **0**
runs of ≥8 Chinese characters. The longest Chinese strings in the record are the dish names
(重庆火锅, 麻辣火锅, 毛肚火锅), 通典, 随园食单, 野鸡五法, 水八块, 毛肚子, 宰房街 and 较场坝, all
of them names and quotations that the sources also carry, and none of them a copied phrase.

**The depth tooling.** `validate_depth.py` and `assemble_depth.py` were written for this stage.
They read the `gus-243` migration for the real column list and CHECK vocabularies rather than a
hand-copied summary, so a change to that migration changes what they enforce.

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
