# Source sheet — <kind> <slug>

Researched: <YYYY-MM-DD> · Live record: live.json (<exists / new>) · Vocabularies: vocab.json

Write the facts as your own short notes. Never paste a source's sentences here; source text lives only in
`sources/<source-id>.txt`, for the originality check.

## Sources

| id | title | author / publisher | year | url or isbn | tier (S1–S6) | type | accessed | independent? (or copy of …) |
|---|---|---|---|---|---|---|---|---|
| src-… | | | | | | | | |

Added by RESEARCH-SOURCES.md §5 (one row per source, same ids). Citations are stored as published, in their own
script and language; if the `sources` table has only one title field, store `title_original [title_gloss]`.

| id | language (ISO 639) | title_original | title_gloss (only where the schema needs one) | lane (A–E) | access (full text · page image · abstract only · reported by another source) | in_wikipedia_refs (true / false, G3) | rights (scans only: rights URI · source_url · holding institution · credit) |
|---|---|---|---|---|---|---|---|
| src-… | | | | | | | |

In the record these are `language`, `title_original`, `title_gloss`, `lane`, `access` (`full_text`, `page_image`,
`abstract_only`, `reported`), `in_wikipedia_refs` and `rights` (`statement`, `source_url`, `institution`, `credit`).
Mark `in_wikipedia_refs` for **every** source, from the Wikipedia article in English and in the dish's own language;
an unmarked source never counts as "not in Wikipedia".

## Facts

| # | fact (your note) | sources (id + locator) | strongest tier | label it earns (Documented / Likely / Disputed / Unverified) |
|---|---|---|---|---|
| 1 | | | | |

Added by RESEARCH-SOURCES.md §5 (one row per fact, same numbers). The note is in your own words, in English, at most
25 words: never a source's sentence, never a translated one (§4).

| # | type (identity · place · date · technique · sensory · environment · trade · naming · record) | locator (page · recipe number · section · timestamp) | specific (true if it meets §1) | note (own words, ≤ 25) |
|---|---|---|---|---|
| 1 | | | | |

A **specific** (§1) is a located, sourced detail about how a dish is made, eaten, named or recorded: the vessel, fuel,
heat or a doneness cue; the occasion and who cooks or eats it; a regional or historical name as a source uses it; a
dated record with edition and page; a market, street, port or community a source names; a historical quantity or
method that differs from today's. Superlatives, "the region's cuisine" and anything a reference work alone states
are not specifics. Environmental, trade and sensory facts need an S1–S5 source and a locator (G1).

**Specifics count (G4, dish):** <N> from S1–S5 sources · at least one from a primary record or dish-language source:
<yes / none exists — where looked>. Fewer than 3 is allowed, nothing is padded, but the record then cannot be HIGH.

## Dish only

- **Names:** language · script · name · kind (endonym / exonym / romanization / alternative / historical) · sources
- **Places:** relationship type · place or community · what the source establishes · sources
- **Records for History:** date as given · place · what it shows · what it does not establish · read directly or
  reported · evidence kind · source + locator
- **Transmissions** (only where a record states one): from chapter · to chapter · sources
- **Connections:** type · other dish · direction (source = predecessor) · shared feature or documented link · sources
- **Variants:** other dish · identity kind · what differs · sources
- **Facts table values** (from vocab.json only): family · served as (course facet) · technique

## Family only

- Membership test (what a dish must have to belong) · range · nearest family and what separates them · sources
- Representative dishes (3–8)

## Lineage only

- The idea that travels · what varies · what is known about the start (or "not established") · historical forces
- Members: dish · role · what is shared · what changed · confidence · sources

## Where sources differ

- <what> — <source A> says … ; <source B> says …

## Gaps

- Facts table rows with no qualifying source: …
- Claims found only in S6: …
- Vocabulary that would be needed but does not exist: …
