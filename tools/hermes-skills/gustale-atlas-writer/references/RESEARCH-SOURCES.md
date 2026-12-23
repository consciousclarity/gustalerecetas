# Atlas research — where the facts come from

**For:** the research stage of `gustale-atlas-writer` (the research card on `gustale-atlas`), plus one verify step ·
**Owner:** Alejandro · **Written:** 2026-11-23 (Claude) · **Installs as:** `references/RESEARCH-SOURCES.md` in the
skill · **Extends:** ATLAS-STYLE.md, adding decisions A6–A12 (§12) · **Scope:** dish pages, lineages, and the
"How it travelled" section of ingredient pages. Recipes keep their own rules (RECIPE-STYLE.md).

This file says where Hermes looks, in what order, what each source can and cannot establish, and what goes on the
source sheet. It does not change the voice ("The Working Record"), the evidence labels, the S1–S6 tiers
(SOURCE-TIER-LIST.md), the schema, the budgets or the publish gates, except where §12 says so. Where this file and
ATLAS-STYLE.md disagree, ATLAS-STYLE.md wins.

---

## 1. Why pages read like reworded Wikipedia

A page can pass the 8-word originality rule and still read like Wikipedia. That happens when:
- the facts come from what the model already knows, which is mostly Wikipedia-shaped, so the same facts arrive in
  the same order with the same weight
- the sources are the ones Wikipedia cites, so they give the same facts
- the English secondary sources repeat Wikipedia, and each other
- the page follows the encyclopedia order: definition, origin, etymology, variants.

**Gustale's character comes from specifics, not adjectives.** The voice stays plain, exact and calm. What changes is
what the research brings back: facts a reader won't find in the encyclopedia entry, each tied to a record.

A **specific** is a located, sourced detail about how a dish is made, eaten, named or recorded:
- the vessel, the fuel, the heat, or a doneness cue a cookbook gives (colour, sound, smell, texture)
- the occasion, and who cooks or eats it, as a cookbook or ethnography describes it
- a regional or historical name, as a source uses it
- a dated record: a named cookbook with its edition and page, a menu, a register entry
- a market, street, port or community, as a source names it
- a quantity or method in a historical recipe that differs from today's.

These are not specifics: superlatives, general claims about "the region's cuisine", anything without a locator, and
anything that only a reference work states.

## 2. The rules

**G1 Zero inference.**
- Every fact on the source sheet was read in a source fetched during this research card, and it carries a locator.
- Hermes's own knowledge may suggest search terms, names and places to look. It never supplies a fact.
- Every **environmental** (climate, terrain, preservation need), **trade** (route, port, arrival, exchange) and
  **sensory** (taste, smell, texture, colour, sound) statement comes directly from a cited cookbook, ethnography or
  paper (S1–S5).
- No source, no sentence: the point becomes a gap in `agent.gaps`.

**G2 Wikipedia is not a source, a structure or a template**, in any language edition.
- It may be used only to find search terms, and to follow its reference list to the real sources, which Hermes then
  reads itself.
- Wikidata is the same: IDs, labels and links for discovery, never evidence (S6).

**G3 Independent of Wikipedia.** For HIGH, at least one of the two (or more) independent S1–S5 sources is not cited in
the Wikipedia article on the dish, in English or in the dish's own language. The source sheet marks every source
`in_wikipedia_refs: true | false`.

**G4 Specifics.**
- A dish's source sheet needs at least **3 specifics** from S1–S5 sources.
- At least one of them comes from a primary record or a dish-language source, when one exists.
- Fewer is allowed, and nothing is ever padded, but then the record cannot be HIGH, and `agent.gaps` says where
  Hermes looked.

**G5 Dish language first.**
- Search order: the dish's own language and script, then the languages of the places it is associated with, then
  English.
- Native-language and regional archives and indexes have **equal standing**. A paper in an Indonesian or Japanese
  journal gets the same S-tier as an English one, and a national heritage or GI register is treated like UNESCO or
  eAmbrosia.

**G6 Wikipedia distance check**, in the verify stage (§9).

## 3. Source lanes

On Gustale, "tier" means S1–S6 and nothing else. The sources below are grouped in **lanes**, run roughly in this
order. Each source found gets its S-tier from SOURCE-TIER-LIST.md.

| Lane | Used for | Can establish | Never establishes | Counts toward the 2 independent sources |
|---|---|---|---|---|
| **A** Identity and place | IDs, names to search, place coordinates | nothing on the page by itself | any fact about a dish | no |
| **B** Botany | the native range of an ingredient plant | botanical facts on ingredient pages | when an ingredient reached a place; anything about a dish | only for an ingredient's native range |
| **C** Registers | official status and legal definitions | an inscription or registration, its year and country; a protected name, its defined area and method | the origin or age of a dish | yes |
| **D** Scholarship | history, etymology, ethnography, regional variation | what the work argues or reports, within its scope | more than the work says | yes |
| **E** Primary records | historical recipes, menus, the earliest records found | what a dated record shows | that it is the first ever | yes |

**The full address book** is `source_register` in `config/research.yaml` (added 2026-12-24): 65 sources for dishes and
drinks, each with its place, languages, tier, lane and what it holds.
- Pick the rows for the dish's country and language first, then the worldwide rows.
- `checked: home` means only the front page was opened. Read a real record before the first citation, and cite that
  record, never the front page.
- The register is part of this skill, and rule 6 of SKILL.md applies to it: never edit it during research. When a
  `home` source turns out to hold real records, or a source has moved or closed, propose the change to Alejandro in the
  card summary. The register changes only through a pull request.
- `browser_only` sources refuse automated requests. Never work around a bot check: list the search as a gap, or ask
  Alejandro to open it.

### Lane A — identity and place

**Wikidata.**
- Find the item: `https://www.wikidata.org/w/api.php?action=wbsearchentities&search={name}&language={lang}&type=item&format=json`
- Then query `https://query.wikidata.org/sparql` with `Accept: application/sparql-results+json` and the User-Agent
  from §8:

```sparql
SELECT ?label ?alt ?origin ?ingredient ?describedBy WHERE {
  VALUES ?dish { wd:Q000 }                         # the Q-ID found above
  OPTIONAL { ?dish rdfs:label ?label }
  OPTIONAL { ?dish skos:altLabel ?alt }
  OPTIONAL { ?dish wdt:P495 ?origin }              # country of origin: a lead to check
  OPTIONAL { ?dish wdt:P186|wdt:P527 ?ingredient } # made from material / has part(s): leads
  OPTIONAL { ?dish wdt:P1343 ?describedBy }        # described by source: works to look up
}
```

- Use labels and alternative labels in every language as **search terms**. Treat country of origin and ingredients
  as leads to check, and "described by source" as a reading list.
- Dishes rarely carry coordinates (P625). Coordinates come from the **place**.
- A name found in Wikidata goes into "Also called" (`dish_names`) only after a fetched S1–S5 source uses it.

**Places.**
- Modern places come from GeoNames:
  `https://secure.geonames.org/searchJSON?q={place}&maxRows=5&featureClass=A&featureClass=P&lang={lang}&username=$GEONAMES_USERNAME`
- Historical states (the Qing dynasty, for example), which appear as places on Gustale, have no GeoNames entry.
  Use their Wikidata Q-ID instead.
- Credit GeoNames (CC BY) in the map attribution.

### Lane B — botany (ingredients only)

- **Native range:** Kew's Plants of the World Online (POWO), looked up by accepted name. Cite the taxon page.
- **GBIF**, to resolve names and as a second checklist:
  - `https://api.gbif.org/v1/species/match?name={scientific name}` gives a `usageKey`
  - `https://api.gbif.org/v1/species/{usageKey}/distributions` gives native or introduced status, by checklist.
- GBIF **occurrence** records (`/v1/occurrence/search`) show where a plant has been recorded, mostly recently and
  including cultivated plants. They are never used as a native range. If they are ever displayed, filter
  `license=CC0_1_0&license=CC_BY_4_0`.
- Botany shows where a plant is native. When it reached a place, and how it entered a dish, need Lane D or E
  sources. Never call a dish "pre-Columbian" or "post-Columbian" from botany alone.

### Lane C — registers

**UNESCO Intangible Cultural Heritage** (data.unesco.org, Opendatasoft Explore v2.1).
- The dataset ID is unconfirmed (`ich001` or `ich`). Resolve it once with
  `https://data.unesco.org/api/explore/v2.1/catalog/datasets?where=search("intangible")&limit=20`, and pin it in
  `config/research.yaml`.
- Then query `…/catalog/datasets/{id}/records?where=search(title,"{term}")&limit=10`.
- Cite the element's page on ich.unesco.org.
- Take facts only: title, year, list and countries. Never use UNESCO prose, and never the logo.
- An inscription covers a practice or tradition. It is not an origin statement.

**EU geographical indications (eAmbrosia, the legal register).**
- List: `https://webgate.ec.europa.eu/eambrosia-api/api/v1/geographical-indications`
- One GI: `…/api/v1/geographical-indications/{giIdentifier}`
- The product specification is an attachment: `…/api/v1/attachments/{attachmentId}`
- It gives the scheme (PDO, PGI or TSG), the registration date, the defined area and the required method.
- GIview (EUIPO) covers non-EU GIs protected in the EU.
- A GI protects a product name. It does not date the dish.

**National registers** have equal standing. Examples: Indonesia's Warisan Budaya Takbenda (intangible heritage)
inventory and its geographical-indication register (DJKI), India's GI Registry, and Japan's GI register (MAFF).
Add others to `config/research.yaml` as you find them.

**Not used:** Open Food Facts. It describes shop products, not dishes or legal definitions.

### Lane D — scholarship

**International indexes**
- **OpenAlex.** A key has been required since February 2026, and the free key gives $1 a day.
  `https://api.openalex.org/works?search={term}&filter=language:{iso639-1}&per_page=100&select=id,doi,title,publication_year,language,open_access,primary_location,abstract_inverted_index&api_key=$OPENALEX_API_KEY`
  Don't restrict the search to `is_oa:true`. A closed paper can be cited for what was actually read (§4).
- **Crossref.** `https://api.crossref.org/works?query.bibliographic={terms}&rows=20&mailto=$GUSTALE_CONTACT_EMAIL`
  It has no `OR` operator, because the query is ranked by relevance. Use `/works/{doi}` to confirm a citation.
- **Semantic Scholar.**
  `https://api.semanticscholar.org/graph/v1/paper/search?query={terms}&fields=title,year,externalIds,openAccessPdf,abstract`
  with the header `x-api-key: $S2_API_KEY`, at most 1 request a second.
- **CORE**, for the full text of open-access papers and theses. `https://api.core.ac.uk/v3/search/works?q={terms}`
  with the header `Authorization: Bearer $CORE_API_KEY`.

**Regional indexes.** These are searched first for dishes of that language, and they have equal standing:

| Language or region | Indexes |
|---|---|
| Indonesian, Malay | Garuda, SINTA, Perpusnas (including Khastara manuscripts) |
| Japanese | CiNii Research, J-STAGE, NDL Digital Collections |
| Korean | KCI, RISS |
| Chinese | CNKI (metadata and abstracts), Chinese Text Project (classical texts) |
| Spanish, Portuguese | SciELO, Redalyc, Dialnet, Biblioteca Digital Hispánica |
| French | HAL, Persée, Gallica |
| Turkish | DergiPark |
| Russian | CyberLeninka |
| South Asia | Shodhganga (theses) |
| Africa | AJOL |

When you find another useful index, add it to `config/research.yaml` and log it in `CHANGES.md`.

### Lane E — primary records

**Where to search**
- **Internet Archive and Open Library.**
  - Metadata: `https://archive.org/advancedsearch.php?q={terms} AND mediatype:texts&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=date&fl[]=language&fl[]=licenseurl&rows=50&output=json`
  - Full text inside books: `https://openlibrary.org/search/inside.json?q={term}`
  - Cite `https://archive.org/details/{identifier}/page/{n}`.
- **Delpher** (KB, the Dutch national library): books, newspapers and periodicals, including Indische
  (Dutch-Indonesian) cookbooks. Use the KB's API, and register for a key only if the collection needs one.
- **Gallica** (BnF): `https://gallica.bnf.fr/SRU?operation=searchRetrieve&version=1.2&query=gallica%20all%20%22{term}%22`
- **HathiTrust** full-text search (web), for older books.
- **Europeana:**
  `https://api.europeana.eu/record/v2/search.json?wskey=$EUROPEANA_API_KEY&query={terms}&reusability=open`.
  `open` still includes CC BY-SA, so also check each record's `edm:rights` against the allowlist in §7.
- **Library of Congress:** `https://www.loc.gov/search/?q={terms}&fo=json`
- **National digital libraries** in the dish's language (NDL Japan, Perpusnas, Biblioteca Digital Hispánica, …).

**Rules for records**
- Search historical spellings too. Indonesian before 1972, for example, wrote *dj* for j, *tj* for c, *j* for y,
  *nj* for ny, *sj* for sy and *ch* for kh, and *oe* for u until 1947: *goela* for gula, *djahe* for jahe.
- OCR misreads words. Open the page image and confirm the dish name and the passage before writing the locator.
- The earliest record found is "the earliest record found in [the collections searched]", never "the first". The
  scope note names the collections.
- Read the record itself. A record that is only described by another source is "reported", and the scope note says
  it wasn't read directly (as ATLAS-STYLE already requires).

## 4. Access

- Use legal access only: open access, the publisher's free abstract, a library's free scan. Never use shadow
  libraries (Sci-Hub, LibGen, Anna's Archive) or any way around a paywall.
- A fact taken from an abstract is cited to the paper, and the scope note says "abstract only".
- Source text is never published. It goes into `sources/<id>.txt` only, for the originality check.
- **Never translate a source's sentence into English and use it.** Write the fact as a short note in your own words,
  then write the page from the note. A translated sentence is still the source's sentence.

## 5. The source sheet: added fields

**Per source**, on top of the current template:

| Field | Content |
|---|---|
| `language` | the source's ISO 639 code |
| `title_original` | the title as published, in its own script |
| `title_gloss` | an English gloss, only where the schema needs one |
| `tier` | S1–S6, from SOURCE-TIER-LIST.md |
| `lane` | A–E |
| `access` | full text · page image · abstract only · reported by another source |
| `in_wikipedia_refs` | true / false (G3) |
| `rights` | scans only: the rights URI, `source_url` and the holding institution |

**Per fact:**

| Field | Content |
|---|---|
| `type` | identity, place, date, technique, sensory, environment, trade, naming or record |
| `locator` | page, recipe number, section or timestamp |
| `specific` | true if it meets the definition in §1 |
| `note` | Hermes's own words, in English, at most 25 words |

**Citations are stored as published**, in their original script and language. If the `sources` table has only one
title field, store `title_original [title_gloss]`.

## 6. When research stops

Research stops when all of these hold:
1. At least 2 independent S1–S5 sources cover the core: what the dish is and where it belongs. Lanes A and B don't
   count, except Lane B for an ingredient's native range.
2. At least one of those sources is not in the Wikipedia article's references (G3).
3. Every candidate History chapter has a source with a locator.
4. A dish has at least 3 specifics (G4).
5. The dish's own language has been searched in Lanes C, D and E.

It also stops when every lane has been searched. The record then can't be HIGH, and `agent.gaps` says where Hermes
looked.

## 7. Maps and scans

**Map**
- A single origin pin appears only when an `originated_in` or `originated_at` statement is **Documented** (S1 or S2,
  with the excerpt checked).
- Otherwise the map shows every place in `dish_place_associations`, as points or areas.
- Lines appear only for `dish_journey_movements`, which need a record of transmission. Never draw a line from
  proximity, chapter order, a shared name or a lineage link.
- Coordinates and shapes come from the place (its GeoNames ID, or a Wikidata Q-ID for a historical state), at the
  precision the source gives. A province stays a province.

**Archival scans** (a cookbook page, a menu, a register page)
- Allowed only with an explicit rights statement from the holding institution, and only one of these:
  - Public Domain Mark 1.0
  - CC0 1.0
  - CC BY, any version.
  - CC BY-SA, any version — **on condition that the scan is shown unmodified** (owner ruling, 2026-11-24).
- Banned:
  - anything NC or ND
  - "in copyright", "no known copyright" and country-limited public-domain statements
  - anything with no rights statement.
- Never infer public domain from a date.
- Store each scan with `rights_statement` (the URI), `source_url` (the item page), the holding institution, a credit
  line, and the citation it illustrates.
- Attach it to the History chapter it supports, as a primary record. The caption gives the title, year, page and
  institution. Alt text is at most 125 characters (ATLAS-STYLE §5).
- A scan never replaces the dish cover.
- If `media` has no columns for these fields, attach no scans until a migration adds them. Migration 0070 added
  the four rights columns, so scans may be attached now.

**A BY-SA scan** (the owner's ruling of 2026-11-24)
- The share-alike obligation is a condition of use, not a reason to refuse the scan. It travels with the image.
- **Resizing and format conversion are allowed.** Cropping, retouching and overlays are **not**: a BY-SA scan is
  shown unmodified. A PDM, CC0 or CC BY scan may still be cropped to the relevant page or recipe, with no
  retouching.
- The record states which transformations were applied (`transformations`: `none`, `resize`, or
  `resize-and-format-conversion`, or `format-conversion` when the source was re-encoded at the same
  dimensions) and carries the share-alike obligation (`share_alike`), so the obligation
  reaches the public page.
- Next to the image, display the credit line with a link to the licence URI. The credit names the creator, the
  holding institution, the licence and the source page.
- `scripts/check_atlas.py` enforces all of this: it reads the licence as a **URI**, never as a label, because
  "CC BY-SA 3.0", "CC BY-SA 4.0" and "cc-by-sa" name one licence and must not be read as three. The cases are in
  `scripts/test-check-atlas-rights.py`.

## 8. Keys, politeness and cache

| Service | Key | Env var | Notes |
|---|---|---|---|
| OpenAlex | required | `OPENALEX_API_KEY` | $1 a day free; use `per_page=100` |
| GeoNames | username | `GEONAMES_USERNAME` | after registering, enable the free web services on the account page; 1,000 credits an hour, 10,000 a day |
| Europeana | project key | `EUROPEANA_API_KEY` | a project key, not a personal one, for production |
| CORE | required | `CORE_API_KEY` | confirm the free tier allows use on a commercial site |
| Semantic Scholar | optional | `S2_API_KEY` | works without a key at a lower shared rate until the key is approved |
| KB / Delpher | only if needed | `KB_API_KEY` | |
| Wikidata, Crossref, GBIF, POWO, UNESCO, eAmbrosia, Internet Archive, Open Library, Gallica, LoC | none | — | |

- Every request sends `User-Agent: GustaleResearch/1.0 (https://gustale.com; $GUSTALE_CONTACT_EMAIL)`. Crossref also
  gets `mailto`.
- Keys live only in the gustale profile's environment on geekobot. Never put them in the repo, source sheets, logs or
  reports. Name the env var instead.
- Send at most 1 request a second to each service, unless its docs allow more, and back off on a 429.
- **Cache** every API response under `$REPO/.work/cache/<service>/<sha256 of the URL>.json`, with `fetched_at`.
  Reuse it for 90 days, or 30 days for registers.
- Before creating a `sources` row, look for an existing one by DOI, archive identifier or URL, and reuse it.

## 9. Verify: the Wikipedia distance check (G6)

In the verify card, after `check_atlas.py`:
1. Fetch the Wikipedia article on the dish, in English and in the dish's own language, into
   `.work/atlas/<kind>-<slug>/reference/`. It never goes into `sources/`, is never shown to the writer, and is never
   cited.
2. Run the originality check against it: `check_atlas.py <record> --sources-dir reference/`. A shared run of 8 or
   more words is an error, and 6 or more is flagged, as for sources.
3. Compare facts, not words:
   - The intro has at least one fact that is not in the article's lead.
   - The page (intro, About and History) has at least 3 specifics that are not in the article.
   - The About section does not follow the article's order (definition, origin, etymology, variants).
4. If any of these fails, the record can't be HIGH. If the source sheet already holds specifics the writer didn't
   use, the record goes back to write. Otherwise it goes to MEDIUM, with the failure in `verify-report.md`.

## 10. Per kind

- **Dish:** everything above.
- **Drink** (`content_type = drink`): everything above, plus `source_register.drinks`.
  - A legal standard or GI proves what may carry the name today. It does not date the drink.
  - A trade body's recipe (IBA, for example) proves that body's current specification, nothing about who invented it.
  - A bar's or brand's own origin story is a claim by an interested party: attribute it, never state it as fact.
  - Health claims are left out.
- **Lineage:**
  - Look for comparative sources that discuss more than one member together.
  - A transmission role (ancestor, adaptation, diaspora, trade-route or colonial spread) needs a source that states
    the transmission.
  - A resemblance role needs a source for the shared feature only.
  - "Not established" is a valid origin summary.
- **Ingredient, "How it travelled":**
  - The native range comes from Lane B (POWO, GBIF checklists).
  - Each arrival or spread step comes from Lane D or E, with its own date, as precise as the source gives it.
  - No step comes from botany alone, and no step is inferred from a dish that uses the ingredient.

## 11. The pattern (shape only, no content)

**Encyclopedia-shaped intro (don't):**
> [Dish] is a traditional [category] from [country]. It is made with [A], [B] and [C], and is often served on special
> occasions.

**Gustale-shaped intro:** it opens with the dish as it is made and eaten, carries at least one specific from the source
sheet, and places the dish with the precision the source gives:
> [The form, as it is served], [the doneness cue a named cookbook gives]. [The associated place, at source precision,
> with the community a source names]. [When and how it is eaten, as an ethnography describes it.]

## 12. Amendments to ATLAS-STYLE.md

**§9 Decisions.** Add:
- **A6 Research sources.** Research follows `references/RESEARCH-SOURCES.md`.
- **A7 Zero inference.** Environmental, trade and sensory statements come only from a cited S1–S5 cookbook,
  ethnography or paper, with a locator. Hermes's own knowledge never supplies a fact.
- **A8 Languages.** Dish-language and regional sources have equal standing and are searched first. Citations stay in
  their original script and language, with an English gloss in brackets only where the schema needs one.
- **A9 Map.** A single origin pin appears only with a Documented origin statement. Otherwise the map shows the
  association places, with lines only for sourced movements.
- **A10 Scans.** Archival scans need Public Domain Mark, CC0 or CC BY, stored with `rights_statement` and
  `source_url`. NC, ND and BY-SA are banned.
- **A11 Wikipedia independence.** HIGH also needs one independent source not cited by Wikipedia (G3), at least 3
  specifics for a dish (G4), and a passed distance check (G6).
- **A12 Scope.** A6–A11 apply to dishes, lineages and ingredient "How it travelled". Recipes keep RECIPE-STYLE.md.

**§7 Writer prompt, hard rule 1.** Add: "Environmental, trade and sensory statements need a cited S1–S5 source like
any other fact. Use the specifics marked on the source sheet; the intro carries at least one."

**§5 Images.** Add: "Real archival scans follow RESEARCH-SOURCES.md §7. They are records, not generated images, and
are attached to the History chapter they support."

**§6 Gate, HIGH.** Add: "…and the G3, G4 and G6 checks in RESEARCH-SOURCES.md pass."
