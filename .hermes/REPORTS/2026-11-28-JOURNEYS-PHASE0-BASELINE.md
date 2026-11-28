# Phase 0 — Journeys baseline (read-only)

**Task:** HERMES_TASK_JOURNEYS.md, Phase 0.
**Date:** 2026-11-28.
**Source:** the LIVE database, read-only, via the sanctioned path
(`GUSTALE_LIVE_DB_ALLOW=1 bash scripts/dbq.sh` on the VPS, `shared-postgres`).
**Nothing was written.** No migration, no API call, no label, no merge.

The live ledger shows the last journey-related migrations as `0039_journey_place_queue`
(2026-11-01), `gus-238-journey-editorial-fields` (2026-11-14), `gus-238c-constraint-idempotence-and-ledger`
(2026-11-15) and `0071_atlas_publication_batch` (2026-11-27, 01:10 UTC). The nasi goreng journey is the
0071 batch; the other twelve are older and were inserted by `0039`/`gus-238`.

---

## 1. Coverage: how many published dishes have a History chapter

| | count | share of published |
|---|---|---|
| Published dishes | **1438** | 100% |
| …with ≥ 1 History chapter | **13** | **0.9%** |
| …with none | **1425** | **99.1%** |

All 13 dishes that have chapters are `status = 'published'`. There are 37 archived dishes and none of
them carry a chapter, so the 13/1438 figure is the whole of the History section on the live site today.

Total chapters (journey beats) live: **43**.

## 2. Chapters by confidence, movements, scans

**By confidence** (`dish_journey_beats.confidence`, CHECK-constrained to exactly these four values):

| confidence | chapters | share |
|---|---|---|
| documented | 24 | 56% |
| likely | 17 | 40% |
| possible | 1 | 2% |
| parallel | 1 | 2% |

**Movements** (`dish_journey_movements`): **0 rows.** The table exists, is constrained
(`confidence` CHECK, FKs to beats and `sources`), and is empty. No dish on the live site has a recorded
transmission edge. This is consistent with the rule in the table's own comment — an edge only exists when a
record supports it — but it also means the "movement" half of the History section has never been exercised
on live data.

**Archival scans attached to chapters: 0.** `media` has 1339 rows and the rights columns
(`rights_statement`, `source_url`, `holding_institution`, `rights_credit`, `rights_transformations`,
`rights_share_alike`) exist, but **all six are NULL on every row** and `media_attachments` contains exactly
one kind of row: 1338 `target_type='dish', role='cover'`. There is no `role` value for a scan, and no
attachment of any kind targets a journey beat. So the "Evidence on view" affordance in Phase 1 has no
storage and no precedent — both the column values and the attachment vocabulary are new.

## 3. The 20 dishes with the most chapters

There are only 13 dishes with chapters, so this list is the complete set — there is no tail to cut.

| # | dish | chapters | chapter shape |
|---|---|---|---|
| 1 | **nasi-goreng** | **7** | full ATLAS_STYLE field set |
| 2 | banh-mi | 3 | legacy |
| 3 | ceviche-peruvian | 3 | legacy |
| 4 | chicken-tikka-masala | 3 | legacy |
| 5 | falafel | 3 | legacy |
| 6 | hamburger-american | 3 | legacy |
| 7 | jollof-rice | 3 | legacy |
| 8 | pho-vietnamese | 3 | legacy |
| 9 | pizza-margherita | 3 | legacy |
| 10 | poutine | 3 | legacy |
| 11 | sushi | 3 | legacy |
| 12 | tagine-moroccan | 3 | legacy |
| 13 | vindaloo | 3 | legacy |

Nasi goreng has more than twice the chapters of any other dish, and it is the only one written to the
current standard. The "20 dishes" the brief asks for does not exist yet; the list is 13 long.

## 4. The nasi goreng journey, field by field against ATLAS_STYLE §1

This is the benchmark, and it is a **good** one. Every ATLAS_STYLE §1 chapter field is populated on all 7
chapters, with no NULLs.

| ATLAS_STYLE §1 field | rule | nasi goreng | verdict |
|---|---|---|---|
| Title | ≤ 8 words, names what the record shows | 5–6 words each, all naming a concrete thing ("A priced dish in The Hague", "Number nine on a Padang menu", "A French crust in a Greek manual" is the style's own example) | **PASS** |
| Date label + precision | exactly as the source supports | `date_label` + `date_precision` on all 7; precision ∈ {exact, circa, range, century, decade, bce, ce, unknown} | **PASS** |
| Place and role | attestation / preparation context / adaptation / reception / circulation / regional identity; **never a birthplace** | `place_role` on all 7: attestation ×4, circulation ×1, preparation_context ×1, reception ×1. No role is a birthplace | **PASS** |
| Label | ≤ 45 words | 115–141 **characters** (~20–24 words) | **PASS** |
| Scope note | ≤ 30 words | 106–134 **characters** (~18–22 words) | **PASS** |
| Evidence kind | primary record / scholarly interpretation / reported account / reference work / archival record / comparison | `primary_record` ×6, `reference_work` ×1 | **PASS** |
| Confidence | documented / likely / possible / parallel | documented ×6, likely ×1 | **PASS** |
| Source and locator | required; locator is page, recipe number or section | `source_id` on all 7, `locator` on all 7 ("Art. 26", "printed p. 66", "pp. 38-39") | **PASS** |
| `authors` | — | populated on all 7 | **PASS** |

**Sources (all 7 chapters carry a source row).** Six S1, one S5:

| seq | source | class | type | year | lang | archive |
|---|---|---|---|---|---|---|
| 1 | Haagsche courant, 17 jan 1888, Art. 26 | S1 | archive | 1888 | nl | Delpher |
| 2 | Bataviaasch handelsblad, 14 jul 1888, Art. 17 | S1 | archive | 1888 | nl | Delpher |
| 3 | De Soerabaajasche Courant, 14 dec 1901 | S1 | archive | 1901 | nl | Delpher |
| 4 | Sumatra-bode, 5 & 10 okt 1903 | S1 | archive | 1903 | nl | Delpher |
| 5 | Neerlands taal in 't verre Oosten | S1 | web | 1906 | nl | DBNL |
| 6 | De Haagsche vrouwenkroniek, 16 aug 1924 | S1 | archive | 1924 | nl | Delpher |
| 7 | Simple Oriental Cookery | S5 | web | 1960 | en | Internet Archive |

**What the benchmark reveals beyond the field table.** The scope notes carry the epistemic weight:
chapter 1 says the price list *"was read off the page image because the OCR of it is corrupt"*; chapter 4 says
*"the OCR interleaves numbers and prices, so the tiers are read from the layout"*; chapter 7 says *"One
household's version in the United States, not a statement of the dish in Indonesia."* That is exactly the
"what the record does not establish" discipline the brief asks for, and it is doing real work — it is the
reason the journey is honest rather than merely long.

**The one thing nasi goreng does not have:** `bounds` and `regions` are `[]` on all 7 beats. A chapter with a
place name has coordinates nowhere. The map cannot be drawn from this data as it stands.

### The other twelve are a different shape entirely — this is the key finding

The 36 beats on the other 12 dishes are **legacy rows**, and they do not carry the ATLAS_STYLE chapter
fields. Measured across all 43 beats:

| field | beats with the field | nasi goreng (7) | the other 12 dishes (36) |
|---|---|---|---|
| `title` | **7** | 7/7 | **0/36** |
| `date_label` | **7** | 7/7 | 0/36 |
| `date_precision` | **7** | 7/7 | 0/36 |
| `place_role` | **7** | 7/7 | 0/36 |
| `evidence_kind` | **7** | 7/7 | 0/36 |
| `locator` | **7** | 7/7 | 0/36 |
| `scope_note` | **7** | 7/7 | 0/36 |
| `authors` | **7** | 7/7 | 0/36 |
| `source_id` | 28 | 7/7 | 21/36 |
| `label` | 43 | 7/7 | 36/36 |

So the 36 legacy beats have exactly four populated fields: `place_name`, `year_approx`, `label`,
`confidence` — plus `source_id` on 21 of them. **No locator on any of them**, and their labels run 82–131
characters where ATLAS_STYLE's budget is ≤ 45 words (so length is not the issue; **structure** is).

A legacy beat, `banh-mi` sequence 1, in full:

| field | value |
|---|---|
| place_name | France |
| year_approx | 1850 |
| confidence | documented |
| label | "French baguette and pâté techniques enter Indochina with colonial administration" |
| title / date_label / date_precision / place_role / evidence_kind / locator / scope_note / authors | **all NULL** |

And `banh-mi` sequence 3: `place_name='Global diaspora'`, `year_approx=1990`, confidence `likely`, label
"Refugee and migrant communities carry bánh mì worldwide as a signature Vietnamese…", no source.

**Two consequences for the brief.**

1. **The "20 dishes with the most chapters" table in Phase 0 cannot be populated as a ranked list of
   comparable journeys.** Twelve of the thirteen are not comparable to nasi goreng; they are a different,
   thinner artefact wearing the same table name. A reader-facing rollout that treats them as equivalent
   chapters would publish twelve chapters with no locator, no evidence kind and no scope note — which the
   Phase 1 standard bans outright ("any chapter without a source and locator").
2. **Those 36 beats are the strongest argument for the Phase 1 standard, and they are also a migration
   problem.** They cannot be brought up to the standard by adding columns; they need rewriting, because
   the editorial content (what changed, the role, the scope) has to be written, and the sources behind them
   have to be re-found and re-located. That is Phase 2 pilot work, not a migration.

## 5. What the journey data cannot store today — proposals only, nothing migrated

Five Phase 1 features have no home. For each: what is missing, and the field or table I would propose.

### 5.1 "What changed" (ingredient / technique / form / name / serving / meaning)

**Missing.** `label` is a free-text prose sentence of what the record shows, and it is the only place this
can live today. There is no way to say *"the technique changed"* as a queryable fact, distinguish an
attestation from a change event, or render a "what changed" column. ATLAS_STYLE says a chapter with no
change is an attestation and must say so — but "attestation" is a `place_role` value, which means the same
column is currently asked to carry two different things (where it was recorded, and what role it played),
and neither is machine-readable as a change.

**Proposed.** A nullable column on `dish_journey_beats`:

```
ALTER TABLE dish_journey_beats
  ADD COLUMN changed_element text,      -- the vocabulary below
  ADD COLUMN changed_from   text,
  ADD COLUMN changed_to     text;
```

with a CHECK on `changed_element` against the vocabulary, and `changed_element IS NULL` meaning "this
chapter is an attestation; nothing changed".

**The vocabulary already exists and is wider than the brief's six words.** The Atlas *record* schema
(`atlas-record.schema.json`) already defines `$defs.changedElement` as a 14-value enum, used today for
**lineage members**:

> ingredient, spice_profile, cooking_method, shape, filling, dough, grain, preservation_method,
> serving_context, religious_rule, local_availability, cooking_fat, wrapper, fermentation_time

**It is not used on history chapters** — `dishRecord.history.chapters[]` has no `changed_elements` field;
only `lineageRecord.members[]` has it. So the vocabulary is a house asset, and the brief's six words
(ingredient / technique / form / name / serving / meaning) are a **shorter, differently-cut** set: the
existing enum has no `name` and no plain `form`/`meaning`, and it has `spice_profile`, `filling`, `dough`
etc. that the brief does not name.

**Recommendation: reuse the existing enum rather than mint a second one.** The brief's "name" maps to
`serving_context`/`spice_profile` only loosely, and a "name trail" is a separate feature (5.2) with its own
table, so the chapter's change-element should not try to carry it. If the brief's "name" is genuinely needed
as a change element, the enum gets one addition — `name` — rather than a parallel vocabulary. Proposing a
new value is `agent.proposed_vocabulary`'s job, per ATLAS_STYLE §7 rule 4.

One column pair rather than a table, because a chapter attests to at most one change — and if a record
shows two, that is two chapters, which is the rule the brief states ("one sourced moment where something is
recorded, changes or moves").

*Alternative, if "what changed" should be able to hold several things:* a side table
`dish_journey_changes(beat_id, element, from, to)`. I would start with the columns and promote to the table
only when a real chapter needs two changes.

**Record-schema half (Phase 1 must change both).** `atlas-record.schema.json` needs
`changed_elements` (array, same enum) added to `dishRecord.history.chapters[]`, so the writer can express
it and `check_atlas.py` can require it.

### 5.2 The name trail (dated forms of the dish's name, each with its record)

**Missing, and this is the sharpest gap.** `dish_names` exists and holds
`(dish_id, language, script, name, kind, is_primary, source, source_ref)` — but it has **no date column**,
and no link to a journey beat. So the name trail cannot be dated, and a name form cannot be tied to the
record that witnesses it. The brief requires "the dated forms of the dish's name, each with its record" and
"only attested forms, never an etymology guessed from sound" — today there is nowhere to put a date, and
no way to bind a name to the chapter that attests it.

**Proposed.** A side table, because a name form is a per-language, per-date fact and the same form can recur:

```
CREATE TABLE dish_journey_name_forms (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dish_id   uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  beat_id    uuid REFERENCES dish_journey_beats(id) ON DELETE SET NULL,  -- the record that witnesses it
  name       text NOT NULL,
  language   text,
  script     text,
  date_label text,
  date_precision text,
  source_id  uuid REFERENCES sources(id) ON DELETE SET NULL,
  locator    text,
  note       text,
  UNIQUE (dish_id, name, date_label)
);
```

`beat_id` is what makes it a *trail* rather than a list: each form points at the chapter that recorded it.
`source_id` + `locator` carry the "each with its record" requirement. This can be a view over
`dish_names` + `dish_journey_beats` later, but it needs its own table because `dish_names` cannot be
altered without touching the "names are review-only" rule the skill records.

### 5.3 Stories told (attributed origin accounts, with their label; Disputed when they conflict)

**Missing.** Nothing in the schema distinguishes an *attributed account* from a *record*. `confidence` has
the four values documented/likely/possible/parallel — there is no "disputed", and no field carries the
attribution ("X's family says…"), which the brief requires and which ATLAS_STYLE requires for the
Disputed label ("Each account, with its source, and no winner").

**Proposed.** A side table, not a column — the brief is explicit that "where they conflict, the label is
Disputed and **every account is shown**", so one story per row:

```
CREATE TABLE dish_journey_stories (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dish_id    uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  claim      text NOT NULL,          -- the story, in the story-teller's terms
  attributed_to text,                -- "X's family"; "a 1920s guidebook"
  attribution_kind text,             -- oral | published | secondary
  status      text NOT NULL,         -- told | disputed
  source_id   uuid REFERENCES sources(id) ON DELETE SET NULL,
  locator     text,
  beat_id     uuid REFERENCES dish_journey_beats(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (status IN ('told','disputed'))
);
```

`status='disputed'` is what the renderer uses to show every account with no winner. The brief also says
stories "never appear in a headline" — that is a renderer rule, but the table makes it possible to enforce
(a story is a separate row, not a chapter title).

### 5.4 The gap line ("what the records don't show yet", from `agent.gaps`)

**Missing, and there is no gaps table anywhere.** I searched `information_schema.columns` for any column
named like `%gap%` across the whole `public` schema: **zero rows**. `agent.gaps` is a field in the Atlas
*record JSON* (the agent's working file), not in the database. So the gap line — which the brief wants
rendered on every journey, "naming where Hermes looked", ending with a link to contribute a source — has
nowhere to live on the live site, and would be lost the moment the record JSON is discarded.

**Proposed.** A table keyed to the dish, with the look-where provenance:

```
CREATE TABLE dish_journey_gaps (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  dish_id   uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  gap       text NOT NULL,      -- what the records do not show
  looked_where text NOT NULL,   -- "Delpher full-text 1860-1900, Indonesian-language cookbooks"
  looked_when  date,
  status    text NOT NULL DEFAULT 'open',   -- open | contributed | closed
  contribution_url text,        -- the "contribute a source" link
  created_at timestamptz NOT NULL DEFAULT now()
);
```

One row per journey is enough for the brief's "one line per journey"; the table allows more if a journey
has several distinct gaps. `looked_where` is what makes the line honest rather than a shrug.

### 5.5 The continue link ("continues in Ketchup → How it travelled")

**Missing.** `dish_journey_movements` links beat→beat **within one dish**. There is no way to link a chapter
to *another dish's* History section. The brief's example — a chapter on hamburger that continues into
ketchup — is a cross-dish edge, and nothing in the schema can express it. The `dish_relations` table is a
different thing (resemblance/influence/variant between dishes) and reusing it would conflate "these two
dishes are related" with "this chapter's record continues in that dish's journey", which are different
claims with different evidence.

**Proposed.** A side table for cross-dish chapter links:

```
CREATE TABLE dish_journey_continues (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  from_beat_id uuid NOT NULL REFERENCES dish_journey_beats(id) ON DELETE CASCADE,
  to_dish_id   uuid NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  to_beat_id   uuid REFERENCES dish_journey_beats(id) ON DELETE SET NULL,
  label        text,       -- "continues in Ketchup → How it travelled"
  source_id    uuid REFERENCES sources(id) ON DELETE SET NULL,
  confidence   text,
  CHECK (confidence IS NULL OR confidence IN ('documented','likely','possible','parallel'))
);
```

Note the asymmetry with `dish_journey_movements`: a continuation is a *pointer for the reader*, so it can
point at a dish without a specific target beat (`to_beat_id` nullable). A movement is a *claim about
transmission*, so it needs both ends and a source.

### 5.6 Two things Phase 1 needs that are not in the brief's list

**Archival scans on a chapter.** `media_attachments` has `target_type` and `role`, and `media` has the six
rights columns — but all six rights columns are NULL on all 1339 rows, the only `role` in use is `'cover'`,
and the only `target_type` is `'dish'`. Attaching a scan to a beat needs (a) a new `target_type` value
(`'journey_beat'`), (b) a new `role` value (`'scan'`), and (c) the rights columns actually populated with
Public Domain Mark / CC0 / CC BY plus `source_url` and `holding_institution` — per ATLAS_STYLE A10, which
bans NC, ND and BY-SA. **The `is_scan` flag that migration 0072's archival-cover guard reportedly uses does
not exist in this schema** — I found no `%scan%` column at all; the guard in the skill notes and the live
schema disagree, which is worth a look before Phase 1 relies on it.

**Quotations** (the decision Alejandro has now given — see below). `source_candidates` already has `excerpt`
and `locator` columns and is the closest existing shape, but it holds **0 rows** and is a candidate-review
table, not a published-content table. A quote needs: the text, the language, the year, the page, the
original spelling, an English gloss, and a visible "this is a quotation" mark.

**Proposed** (a separate table, so the quotation is a first-class published object and not a free-text
field on a beat):

```
CREATE TABLE dish_journey_quotes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  beat_id     uuid NOT NULL REFERENCES dish_journey_beats(id) ON DELETE CASCADE,
  source_id   uuid NOT NULL REFERENCES sources(id) ON DELETE RESTRICT,
  quote_text  text NOT NULL,        -- verbatim, original language and spelling
  word_count  int NOT NULL,         -- <= 25, CHECK-enforced
  language    text,
  gloss       text,                 -- short English gloss, in our own words
  title       text,                 -- title of the record
  year        int,
  page        text,                 -- page / locator
  rights_statement text,            -- Public Domain Mark | CC0 | CC BY
  verified_against_image boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (word_count <= 25),
  CHECK (word_count > 0)
);
```

`verified_against_image` is the column that carries Alejandro's "read the quote off the page image" rule
into the database, and `word_count <= 25` as a CHECK means the budget cannot be exceeded by a writer who
does not count. The one-quote-per-chapter rule is a partial unique index:

```
CREATE UNIQUE INDEX dish_journey_quotes_one_per_beat
  ON dish_journey_quotes (beat_id);
```

### 5.7 Summary of the proposed schema (for the Phase 1 migration PR)

| # | feature | proposal | kind |
|---|---|---|---|
| 1 | what changed | `changed_element`, `changed_from`, `changed_to` on `dish_journey_beats` | 3 nullable columns + CHECK |
| 2 | name trail | `dish_journey_name_forms` | new table |
| 3 | stories told | `dish_journey_stories` | new table |
| 4 | gap line | `dish_journey_gaps` | new table |
| 5 | continue link | `dish_journey_continues` | new table |
| 6 | quotations | `dish_journey_quotes` | new table + unique index |
| 7 | scans on a chapter | `media_attachments.target_type` + `role` values; populate `media.rights_*` | vocabulary + data |

**None of this is migrated.** Every proposal above is additive and nullable, so it can be applied without
touching the 43 existing beats, and — per the brief — it goes in its own PR for Alejandro's `approved-live`
label.

---

## The quotation decision (Alejandro, 2026-11-28)

Given in the chat, to be written into ATLAS_STYLE §1 and the atlas skill in the same PR as the journey
standard. Recorded here verbatim as the decision of record:

- **Sources allowed:** primary records only — cookbooks, menus, registers, letters — **published before 1900**.
- **Author:** if the author is named, they must have **died more than 70 years ago**.
- **Also allowed:** records marked **Public Domain Mark** or **CC0** by the holding institution.
- **Never:** a modern book, article, paper, website or interview — **not even one line**.
- **Length:** at most **25 words** per quote, and **at most one quote per chapter**.
- **Presentation:** keep the original language and spelling; add a short English gloss in our own words,
  plus title, year and page.
- **Verification:** read the quote **off the page image**, not just the machine-read text, and **string-match
  it against the cached source**. If it does not match, do not use it.
- **Display:** mark it visibly as a quote and credit the source.
- **The verifier agent checks every quote.**
- **The originality check exempts marked quotes only, nothing else.**

**Two implementation consequences I want on the record before Phase 1.**

1. "String-match it against the cached source" and "read it off the page image" are in tension for OCR
   sources. Nasi goreng chapter 1 records that the OCR of that very page image is corrupt, and chapter 4
   that the OCR interleaves numbers and prices. A strict byte-match against the OCR text will **fail for
   exactly the archival pages the standard cares about**. The workable reading: the quote must match the
   **page image** (read by eye or by an OCR pass over the image, not against the provider's text layer), and
   the string-match is against **that** captured text — not against the provider's own OCR string. I propose
   the record keeps the image-derived capture, and the match is run against that capture. I will put this
   interpretation in ATLAS_STYLE so the verifier is not left guessing.
2. "The originality check exempts marked quotes only" means the 8-word rule in `check_atlas.py` /
   `check-content-originality.py` needs an explicit exemption path for a value in the quotations table —
   otherwise every legitimate quotation is an originality violation. The exemption must be narrow: it
   applies to the quote text, not to the chapter prose around it.

---

## Verified vs not verified

**Verified by reading live (read-only queries):**
- the 1438/13/1425 coverage split, the 43 chapter count;
- the confidence distribution (24/17/1/1) and the four-value CHECK constraint on `confidence`;
- that `dish_journey_movements` has 0 rows;
- that `media` has 1339 rows with all six rights columns NULL, and `media_attachments` has only
  `dish/cover` rows;
- the full nasi goreng field-by-field table, with the actual label/scope-note character counts and the
  actual source rows (titles, classes, years, languages, archives);
- that only nasi goreng carries the ATLAS_STYLE chapter fields, and the 7-of-43 vs 0-of-36 split;
- the absence of any `%gap%` column anywhere in `public`;
- the absence of any `%scan%` column anywhere in `public` (contradicting the skill's note about an
  `is_scan` flag);
- the ledger rows and applied dates for the journey migrations;
- the schema of `sources`, `citations`, `dish_names`, `source_candidates`, `media`, `media_attachments`.

**Not verified — could not be checked from here, or not checked at all:**
- **I did not verify the nasi goreng prose against the archived pages.** The label and scope-note text was
  read from the database, not re-checked against Delpher/DBNL/Internet Archive. A chapter reading "the OCR
  of it is corrupt" is exactly the claim that needs a page-image check, and Phase 0 is read-only on the
  *database*, not a re-verification of sources.
- **I did not check the 36 legacy beats for whether their `source_id` values are correct**, only that 21 of
  them carry one and that none carries a locator. Whether those 21 sources actually support the labels they
  are attached to is a Phase 2 question.
- **I did not open the 12 legacy dishes' public pages.** Whether the site renders these legacy beats as
  "chapters" today, and with what wording, is a rendering question I answered only at the data layer.
- **I did not check the *record* half of the schema for the name trail, stories, gaps, continue links or
  quotations.** I read `atlas-record.schema.json` for the chapter shape, `changedElement`, and `agent` —
  which is where the correction in 5.1 came from — but I did not systematically confirm that "name trail",
  "stories told", "continue link" and "quotation" have no field in the record format either. They almost
  certainly have none (`history.chapters[]` has `additionalProperties: false` and a fixed 14-field list,
  `history` has exactly `chapters` and `movements`, and `agent` has exactly `confidence`, `gaps`,
  `disputes`, `proposed_vocabulary`), but "almost certainly" is inference, and Phase 1 must read it properly.
  **What I did confirm:** `agent.gaps` **does** exist in the record schema — it is `array of string`, and it
  is **required** on every record. So the gap line's content exists in the record format and has no
  database home; the Phase 1 work is to add a *table* and keep the record field as the writer's input.
  `agent.disputes` (also required, array of string) is the nearest existing thing to "stories told", and
  `agent.proposed_vocabulary` is where a new change-element value would be proposed.
- **The `check_atlas.py` budgets are in WORDS** (title ≤ 8, label ≤ 45, scope ≤ 30) and I first measured the
  live labels in CHARACTERS. I then re-measured in words: nasi goreng's labels are **19–24 words** (budget
  45) and its scope notes **17–25 words** (budget 30); the 36 legacy labels are **10–22 words**, so **zero
  live rows violate the word budgets**. The legacy beats are not too long — they are structurally
  incomplete, which is the point of §4.
- I did not open the repo's `.hermes/` task state or the `#344` fixes mentioned in the brief; the brief says
  those come first, and Phase 0 is independent of them.

## Waiting on Alejandro

- **The quotation decision is answered** — recorded above, to be implemented in the Phase 1 PR.
- Everything else in Phase 0 is a report; nothing in it is blocked on an approval.
