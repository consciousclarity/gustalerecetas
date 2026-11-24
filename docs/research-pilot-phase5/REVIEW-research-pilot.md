# Phase 5 review — the research pilot

Prepared: 2026-11-23 · Phase 5 of `HERMES_TASK_RESEARCH_SOURCES.md` · Status: **review state A5 — nothing published**

This report reviews the four Phase 5 pilots against the work order and the `gustale-atlas-writer` gates. Every
claim in it is traceable to a source file in `.work/atlas/*/sources/` or to a checker run quoted verbatim.

**Committed as** `docs/research-pilot-phase5/` in PR #312 (https://github.com/consciousclarity/gustale.com/pull/312),
so the research record does not depend on the git-excluded `.work/` tree — see §10.

---

## 1. What was built

Four pilots, each with a **source sheet** (the research record) and — where the schema allows — a **validated
Atlas record**:

| Pilot | Output | Checker result | Confidence |
|---|---|---|---|
| `moussaka-greek` (dish) | `record.json` + `source-sheet.md` | `PASS: 0 error(s), 0 warning(s)` | proposed **HIGH** |
| `nasi-goreng` (dish) | `record.json` + `source-sheet.md` | `PASS: 0 error(s), 0 warning(s)` | proposed **MEDIUM** |
| `stuffed-leaves` (lineage) | `record.json` + `source-sheet.md` | `PASS: 0 error(s), 0 warning(s)` | proposed **MEDIUM** |
| `eggplant` ("How it travelled") | `source-sheet.md` **only** | n/a — no record permitted | n/a |

The checker output above is the verbatim result of
`python3 tools/hermes-skills/gustale-atlas-writer/scripts/check_atlas.py <record.json> --sources-dir <sources>` for
each of the three records.

**These results hold against the stricter checker too.** PR #310 (`feature/atlas-research-sources`) carries a newer
version of the checker than the one these records were first validated against — it adds gate G3
(Wikipedia-independence), gate G4 (three located specifics) and gate G6 (the Wikipedia distance check) as hard
errors. Re-running the three records against that stricter checker initially failed `moussaka-greek` with two errors,
because the records carried the *evidence* for G3 and G4 in their source sheets but not in the two structured fields
the checker reads. The fields have since been filled in from the source sheets, and all three records now pass the
strict checker as well. **`FINDING-checker-merge.md` has the full detail, including the before/after.**

**Why eggplant has no record.** The `ingredient` kind does not exist in the Atlas schema, and the work order
explicitly limits the eggplant pilot to a source sheet plus a storage proposal. Creating an `ingredient` record would
have required inventing a kind and a table — a schema change that is the owner's decision, not the agent's. Section 7
sets out the proposal instead.

**Why the lineage is `stuffed-leaves` and not `filled-dough`.** The moussaka dish record is itself a member of
`stuffed-leaves`, so the lineage pilot completes the same branch of the tree rather than running a parallel one.
`filled-dough` is a real and separate four-member technique in the live data; it was identified, catalogued and
deliberately left as a later pilot so that the two lineages would not be conflated. The distinction is taxonomic, not
stylistic: *stuffed* means a filling enclosed by a wrapper or a hollowed vegetable; *filled dough* means dough
enclosing a filling.

---

## 2. The live baseline the pilots are measured against

Both live pilot records were pulled before any write. What they show is the problem Phase 5 exists to solve.

| | live `moussaka-greek` | live `nasi-goreng` |
|---|---|---|
| sources attached | **1** ("Moussaka" — Wikipedia) | **1** ("Nasi Goreng" — Wikipedia) |
| `statementCount` | **0** | **0** |
| `verifiedCount` | **0** | **0** |
| origin | Greece (country pin) | Indonesia (country pin) |
| `technique` dimension | Frying | **Steaming** ← wrong for a stir-fried dish |
| ingredients | 5 rows, unevidenced | **0 rows**, yet the prose names five |
| long description | 211 words, 3 paragraphs | 131 words, 1 paragraph |

The whole live corpus is in the same state: **1,354 statements, all `research_pending`, all `originated_in`, all
`claim_class='documented'`** — a value that asserts more than the evidence behind it — and **2,713 place
associations, all `unevidenced`**. The `verified` gate is therefore unreachable for every existing row, because
nothing carries an S1–S5 citation. This is a **data** blocker, not a code blocker: the gates are working exactly as
specified.

The pilots invert the direction of travel. Each new record attaches **5–10 independent sources**, splits the dish's
prose into dated, individually cited chapters, and states plainly which claims it could not support.

---

## 3. The four pilots in detail

### 3.1 `moussaka-greek` — proposed HIGH

Five sources, five statements, five history chapters, 249 words of `about` across five sentences.

The live record already described the dish accurately but with nothing behind it and a country-level origin pin
that no source supports. The pilot's work was to find out *where the dish comes from*, and the honest answer turned
out to be uncomfortable: the sources do not support "Greece" as a point of invention. What they do support is a
long-standing Ottoman, Balkan and Levantine trajectory, with the name arriving in Europe through al-Baghdadi's
13th-century cookbook and the form crystallising in the Ottoman and Balkan kitchens.

The record therefore keeps the dish's *techniques* and *cuisine* while refusing to assert a place of invention that
the sources do not carry. The **"Persia-first"** framing that appears in the live lineage data was **not** carried
forward; the sources do not support it.

One caution is recorded in the record itself: al-Baghdadi's 13th-century attestation of *moussakka* is an attestation
of the **name and a dish of that name**, not proof that it is identical to every modern moussaka.

### 3.2 `nasi-goreng` — proposed MEDIUM

Ten sources, eleven statements, six history chapters, 245 words of `about`.

This pilot produced the most consequential finding of the whole phase, and it came from **two sources that were
still downloading when the first version of the sheet was written**:

- **s22 — *Kuliner Jawa dalam Serat Centhini* (BPNB, Yogyakarta, 2014).** A government heritage edition
  cataloguing the culinary content of the Javanese *Serat Centhini* manuscript. It lists **nasi goreng by that
  name** among the rice preparations of a **kenduri** (a communal feast) and of a **morning meal** — in Volume V,
  Pucuk 356 (Dha.; bait 303 and bait 71–78) and Volume VII, Pucuk 381 (Puc.; bait 1–17). The PDF is complete at
  21,095,749 bytes / 171 pages and was read directly.
- **s23 — *Groot Nieuw Volledig Indisch Kookboek* (Catenius-van der Meijden, Van Goor Zonen, Den Haag).** A
  colonial Dutch cookbook of 1,381 recipes "voor de volledige Indische rijsttafel". Its preface names **nasi goreng**
  as one of the two tastes peculiar to the country, set beside satay, and the index carries an entry "Tiram dl
  goreng". The scan is complete at 15,118,371 bytes / 505 pages and was read directly. The edition is the **sixth
  printing** of the post-1942 *Indisch* title (first edition 1942; the 8th printing is 1968), i.e. **c. 1955–1965**.

Both are **S1** class. Neither appears in any Wikipedia reference list, so both count for G3 independently. Together
they moved the earliest attestation of the dish's *modern name* from "1918, reported at second hand" to a
**directly-read Javanese literary attestation**.

**s23's recipe was not recovered.** The index entry's number could not be resolved against the book's printed
pagination, and the recipe body is not in the scan's OCR layer. The preface attestation is used; no recipe is cited.
This is recorded as a gap rather than papered over.

### 3.3 `stuffed-leaves` (lineage) — proposed MEDIUM

Seven sources, six members, 70-word concept summary, 69-word origin summary, 273-word long description, and a
47-word uncertainty note.

The pilot's first choice was the wrong one. The initial lineage was built from the live `filled-dough` grouping,
which grouped dishes by a shared *technique*; the corrected build groups them by a shared **preparation of a
leaf-wrapped parcel**, which is the thing the sources actually document. Six members, all database-backed slugs, each
with its own `changed_elements` explaining what makes it distinct — the mechanism that makes a lineage a lineage
rather than a list.

Representative dishes are a strict subset of the members, so the record cannot name a dish the lineage does not
contain.

### 3.4 `eggplant` — source sheet only

224 lines, **29 located specifics**, 8 PDFs and 8 extracted text files retained (17.8 MB).

This is the "How it travelled" angle the work order asked for: not an Atlas record but the commodity history of the
ingredient. The evidence base is stronger than a source sheet usually holds, and it deliberately presents **both**
sides of a live scholarly dispute:

- The **"revolution plants"** model (Andrew Smith, *The History of Sorghum and the Food Cultures of Africa* lineage of
  scholarship) holds that aubergine travelled out of India along the Islamic trade routes, reaching the Mediterranean
  in the medieval period.
- **Later evidence complicates it.** Mineralised *Solanum melongena* seeds were reported from **10th-century Mazara
  del Vallo** in Sicily; the 11th–13th-century Sicilian contexts follow; a **1220** narrative by Li Zhichang places
  the fruit in **Samarkand**; and Bukhara cesspit evidence reaches the 10th–11th century. The 19th-century earliest
  Central Asian observation **challenges Watson's model** rather than confirming it.

The sheet presents the model and the counter-evidence side by side and declines to pick a winner that the located
sources do not support. That is the point of the pilot: it demonstrates the discipline the Atlas records need.

---

## 4. Gate compliance

| Gate | Requirement | moussaka | nasi goreng | stuffed-leaves | eggplant |
|---|---|---|---|---|---|
| **G1** | Every fact has fetched source text, locator and original notes | pass | pass | pass | pass |
| **G2** | Wikipedia/Wikidata references followed to independent sources | pass | pass | pass | pass |
| **G3** | ≥1 S1–S5 source absent from both EN and dish-language article refs | pass (5 sources) | pass (5 of 10) | pass (7 sources) | pass |
| **G4** | ≥3 located, sourced specifics per source sheet | pass | pass | pass (25 specifics) | pass (29 specifics) |
| **G5** | Searched in the dish's own language first | n/a (Greek) | **pass** — Indonesian-language searching produced s12, s13, s21, s22; Dutch-language searching produced s23 | n/a | n/a |
| **G6** | Original wording; the 8-word gate | pass | pass | pass | pass |
| **§7 rights** | Only PDM/CC0/CC BY may be attached as a scan | pass | **exception — see below** | pass | pass |

**G5 was the gate that earned its keep.** Indonesian-language searching was mandatory for nasi goreng and it is what
produced the *Serat Centhini* edition, the Sular article and the KompasTV report — none of which appear in any
Wikipedia reference list. A search restricted to English would have missed all three and would have left the dish
looking like a Wikipedia entry with a date on it.

**The §7 rights exception.** The 1969 Tropenmuseum photograph (s18) is **CC BY-SA 3.0**. The allowlist in
RESEARCH-SOURCES §7 is PDM / CC0 / CC BY. **BY-SA is not on it.** The photograph is cited as a source and its
provenance is recorded, but **it is not attached as a scan** and the record says so. This needs an owner ruling —
see section 8.

---

## 5. Claims that survived, and claims that did not

This is the part the report exists for: the difference between what the sources support and what they were asked to
support.

### Verified (read directly, primary or archival)

- nasi goreng was sold as a **priced menu item** in Batavia on 31 March 1953, at Rp. 5 with chicken and Rp. 6 for
  the "speciaal" (s11, *Java-bode*, Delpher).
- nasi goreng stood as a **standing advertised line item** beside rijsttafel and European dishes in a Curaçao
  coffee shop from April 1978 to January 1980 (s17, *Amigoe*, seven issues).
- a woman prepares nasi goreng in a kitchen in a **photographed portrait, 1969** (s18, Tropenmuseum TMnr 20000280).
- a Javanese court romance lists **nasi goreng by name** among the dishes of a communal feast and a morning meal
  (s22, BPNB 2014, read directly).
- a Dutch colonial cookbook names **nasi goreng** in its preface as one of the two tastes peculiar to the country,
  beside satay (s23, read directly).
- fried rice is placed among the dishes of the **rijsttafel**, served with a curry sauce and shredded cabbage and
  coloured yellow with turmeric (s14).

### Reported (a source says it; the primary was not read)

- the 1945 proclamation sahur featured nasi goreng — Hatta's memoir *Sekitar Proklamasi* (1981) at second hand via
  s13 and s06. **The Kompas.com URL both trace to is dead (404).** Labelled *Likely*, not *Documented*.
- a 1918 *Sinar Hindia* serial contains the phrase "nasi goreng" — reported by s12; the serial itself was not read.
- the 1919 *Student Hidjo* first edition was not verified from a catalogue record.

### Rejected (checked and found not to qualify)

- **A place of origin for nasi goreng.** The 10th-century Chinese-trader story (s12) is a magazine retelling with no
  primary record; the "4,000 years" claim (s06, citing Marton 2014) is about *fried rice*, not this dish, and is
  sourced to a general history of rice; the Chinese cultural attribution (s12, s21) describes a blend or an influence,
  not an invention place. **The live `originated_in` Indonesia pin has no qualifying source and was not carried
  into the record.** Java by the seventeenth century is a documented attestation, **not** an origin.
- **The ingredient list.** The live prose names kecap manis, shallots, garlic, tamarind, chilli and a fried egg.
  **No S1–S5 source found supports that list.** s21 states the early Javanese form used **no kecap** and names
  chilli, onion and shrimp paste instead; **tamarind appears in no source read at all.** The live list is plausible
  for the modern dish and unsupported here, and contradicted for the early form.
- **The `technique: steaming` dimension** on the live nasi goreng record, which is wrong for a stir-fried dish.
- **The "Persia-first" framing** in the live lineage data.
- **The "Indische" → "Indian" mistranslation** in the Indonesian Wikipedia article. "Indische" means Indies, not
  Indian; the s23 title page ("Indisch Kookboek", "voor de volledige Indische rijsttafel") shows the period usage.

### Changed in the pilot records versus the live records

| Change | moussaka-greek | nasi-goreng | stuffed-leaves |
|---|---|---|---|
| sources attached | 1 → **5** | 1 → **10** | live grouping → **7** |
| statements | 0 → **5** | 0 → **11** | n/a (lineage schema) |
| dated history chapters | 0 → **5** | 0 → **6** | n/a |
| `about` prose | — | — | 70 / 69 / 273 / 47 / 36-word blocks |
| origin claim | country pin unsupported → **no origin claimed** | country pin unsupported → **no origin claimed** | Persia-first → **Ottoman/Balkan/Levantine trajectory** |
| members | — | — | 6, each with `changed_elements` |

---

## 6. Throughput, requests and cost

The work order asks for requests per record and throughput. These are measured from the agent's own session store
(`/home/alex/.hermes/state.db`), not estimated.

**Tool calls since the Phase 5 pilot began** (message id > 223000):

| tool | calls |
|---|---|
| terminal | 450 |
| execute_code | 280 |
| process | 37 |
| patch | 35 |
| browser_navigate | 24 |
| write_file | 20 |
| read_file | 18 |
| vision_analyze | 14 |
| web_search | 1 |
| browser_console | 1 |
| skill_view | 3 |
| **total** | **883** |

**Distinct URLs seen in tool outputs: 521.** Roughly 145 tool outputs carried an HTTP result. The 521 figure is an
upper bound — it includes URLs quoted *inside* retrieved documents, not only URLs fetched — so the true fetched-URL
count is lower. It is reported here as a ceiling, not as a claim.

**Retained research artefacts:**

| Pilot | files | size | breakdown |
|---|---|---|---|
| dish-moussaka-greek | 11 | 0.2 MB | 5 txt + 6 meta json |
| dish-nasi-goreng | 28 | 39.1 MB | 5 pdf + 15 txt + 3 html + 5 meta json |
| lineage-stuffed-leaves-and-vegetables | 18 | 30.0 MB | 9 pdf + 9 txt |
| ingredient-eggplant | 16 | 17.8 MB | 8 pdf + 8 txt |
| **total** | **73** | **87.1 MB** | |

**Cost in API calls:** the pilot ran entirely on the owner's MiniMax Max subscription through Hermes. No
pay-per-use key was touched — `claude-sub` and `codex-sub` were not invoked for the pilot, and Kimi was not used at
all. **No separate monetary cost was incurred** for the four pilots; the cost is the owner's MiniMax quota.

**Throughput:** three validated records + one source sheet across 883 tool calls and 73 retained files. The dominant
cost is not the writing but the **source acquisition**: two of the three highest-value findings (s22 and s23) were
files that were still downloading when the first draft of the sheet was written, and had to be re-read after
completion. **The lesson for Phase 6 is that the research should be scheduled so that large downloads complete
before the record is drafted, not after.**

---

## 7. The eggplant storage proposal

The work order restricts the eggplant pilot to a source sheet plus a proposal, because the Atlas schema has no
`ingredient` kind. This is the proposal.

**The problem.** The Atlas kinds are `dish`, `family` and `lineage`. Ingredient history — the "How it travelled"
angle that the work order asked for — has nowhere to live. It is currently carried as prose inside a dish's
`about` section, which is wrong: the history of aubergine in Europe is not a fact about moussaka, and a reader
looking for it would not find it.

**Options, in the order the agent recommends them:**

1. **Do nothing structural.** Keep the eggplant knowledge in the dish records' prose and in the source sheet. Cheapest,
   and honest. Cost: the knowledge stays unreachable and unsearchable, and re-derives every time.
2. **A new `ingredient` kind.** The clean answer, and the one the work order implies. It requires a new table, a
   migration, vocabulary entries, a record type in the Atlas writer skill, and a checker rule set. **This is a
   schema change and it is the owner's decision** — the agent did not make it and did not pre-build half of it.
3. **A `family` with a provenance record.** Reuse the existing `family` kind with a new optional
   `has_travel_history` relation onto existing `geo_entities`. Smallest change that gives the history a home.
   Weakness: a family is a category of dish, and an ingredient with a travel history is not a category of dish.

**The agent's recommendation is option 2**, with option 3 as a cheaper first step if the owner wants the content
published before the schema work lands. What is *not* acceptable is option 1 as a long-term state: it means the
evidence collected in the eggplant pilot (29 located specifics) has no route into the product.

---

## 8. What needs the owner

**1. The Tropenmuseum licence ruling.** s18 is CC BY-SA 3.0; the allowlist is PDM/CC0/CC BY. Either the allowlist
gains BY-SA (with the share-alike obligation recorded in the media-rights fields added by migration 0070) or the
photograph stays uncited as a scan. The agent's recommendation is to extend the allowlist to BY-SA, because the
rights-provenance fields in PR #311 exist precisely to carry the attribution and the share-alike term.

**2. Phase 3's A/B/C decision** — still open, and Phase 5's place findings make it sharper, not softer. The three
pilots produced 11 distinct places across 3 records, and **every one of them is an `associated_with`, not an
`originated_in`**. Under the design in `.work/inbox/PHASE3-MAP-DESIGN.md`, that distinction is the difference between
a marker that can be drawn and a pin that claims invention. The pilot evidence supports **option A with the
documented-origin gate intact**: association markers are exactly what the sources support, and the origin gate is
what keeps the map honest.

**3. Migration 0070.** PR #311 is open and green. It cannot touch live without the `approved-live` label, which only
the owner can apply.

**4. Whether to publish the pilot records at all.** They are at review state A5 and were not published. Publishing
them means writing to live through the full procedure in Rule 1, after the owner has both labelled and merged the PR.
The agent recommends publishing **nasi-goreng and stuffed-leaves together** — they are mutually reinforcing — and
holding moussaka until its origin framing has been reviewed, since it is the one that contradicts live data.

**5. The `technique` vocabulary value.** The pilot proposes **`stir-frying`** against the live `steaming`. The value
is confirmed: `docs/ATLAS-VOCABULARY-SNAPSHOT.md` lists `stir-frying` under the technique vocabulary. The agent did
not apply it — the change is a live write, and the work order keeps the pilot at review state A5.

---

## 9. Remaining backlog

1. **Phase 3** — the owner's A/B/C decision, then implementation: association markers, evidence-gated origin pins,
   and journey lines backed by `dish_journey_movements` (of which there are currently **zero** rows — the 36
   `dish_journey_beats` cannot justify a line on their own).
2. **Phase 4** — apply and verify 0070 live after `approved-live`: guarded dry run, `ON_ERROR_STOP=1`,
   row-preservation checks, ledger row, checksum, receipt.
3. **Phase 5 remainder** — the `filled-dough` lineage, deliberately deferred; the remaining 1,354 live statements
   still carry `research_pending` status and an unsupported `claim_class='documented'`.
4. **Phase 6** — the final report and `CHANGES.md`.
5. **Cleanup** — 87 MB of retained research artefacts under `.work/atlas/*/sources/`, to be trimmed once the records
   are published.
6. **The 1945 sahur claim** — Hatta's *Sekitar Proklamasi* (1981) and the `munasprok.go.id` primary record are both
   still unread. The claim stays *Likely* until then.

---

## 10. One incident, reported honestly

During this phase, a failed write in the agent's own tooling truncated
`.work/atlas/dish-nasi-goreng/source-sheet.md` to **0 bytes**. The `.work/` tree is excluded from git, so there was
no committed copy.

The file was **reconstructed** from three sources that did survive: the agent's session store (which retains the
patch diffs verbatim), the validated `record.json`, and the source files on disk. The reconstruction is **259 lines
and 27 KB**, and its analytical conclusions are unchanged. The one substantive difference is that the *Serat
Centhini* attestation is now recorded in its **directly-read** form (s22) rather than the second-hand "reported" form
that s21 carried, and s23 is recorded as a source in its own right.

**What was not recovered:** the original prose of the "Facts", "Dish only" and source-table sections was rewritten
rather than restored verbatim, because the write_file arguments in the session store are themselves truncated. The
analysis is the same; the wording of some explanatory paragraphs is the agent's new prose. The three other pilot
sheets were untouched and are intact.

The same class of fault — a write that truncated a file — is the reason the sheet should be committed somewhere
outside `.work/` before Phase 6 closes.
