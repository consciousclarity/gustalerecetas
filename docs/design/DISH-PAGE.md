# The dish page — `/dishes/<slug>` and `/<locale>/dishes/<slug>`

**Status:** approved 2026-12-17 (direction 2 applies: see §7). §2 and §4 rewritten for the four chapters, approved 2026-12-23 (DESIGN.md §8). Read `DESIGN.md` first. Tokens: `tokens.json`. Building blocks: `COMPONENTS.md`.
**Renders:** `reference/dish-desktop-*.jpg`, `reference/dish-phone-*.jpg`, `reference/dish-sparse-and-phone-end.jpg`.

One template draws every dish. Every name, place, date, count and sentence comes from the API.
Never put sample content in a live-data build.

## 1. What the page does

A visitor lands from search, usually on a phone. Within the first screen they learn what the dish is,
what it looks like, what it is made of, where it belongs and how sure Gustale is. Then the page draws
them in — who eats it and how, what is inside it, where to eat it, how it travelled, its forms and its
relatives — until they want to eat it or cook it.

## 2. The four chapters, in order

The body has four chapters and a ledger, not one section per database table. The tables stay separate for search,
filters and maps; `lib/editorial/chapters.ts` is the view between them and the reader.

| # | H2 | Kicker | Owns | Never holds |
|---|---|---|---|---|
| – | *(first screen, no H2)*, rail label "Overview" | – | name, description, pills, facts | – |
| 1 | Essence & flavor | What it is | long description, portrait, flavor and texture, sentences about taste | events the timeline tells, regional breakdowns |
| 2 | Craft & regional variants | How it is made | anatomy, ingredients, one technique summary, one variants table | a second "how it is prepared" |
| 3 | Chronicle & standing | How it travelled and changed | register callout, one timeline, name and meaning, stories, where it stands today | anything told twice |
| 4 | At the table & kinship | How it is eaten | serving, sides, places and map, venues, nearby, related dishes, recipes, ways on | – |
| 5 | Sources & provenance | Evidence | edit line, the ledger | – |

**One owner per fact.** An official inscription belongs to the callout; a dated event to the timeline; what is in one
region's bowl to that region's row; everything else to the table. A record that repeats a fact its owner already tells is
not drawn again. Its source still counts. "Repeats" means that ONE text on the page carries at least 80% of its words:
two methods that share most of their words are still two methods. A detail the variants row has no room for goes behind
its disclosure. Nothing recorded and readable is dropped.

**Practice notes** go by facet: `cooking_technique` → the technique summary, `component_dish` and `component_link` →
"Parts and related forms", `regional_style` → the variants table, `sensory` → the portrait, then a list under the taste
tags, `question` → "Questions and answers" in chapter 4.

**Questions and answers** (`#questions`, H3, only with ≥ 1): a recorded question in 600, its sourced answer under it, the
source number, always open. A question without a recorded answer is not shown: "Does the lime juice kill the parasites?"
with no answer is worse than silence. An answer may repeat a fact told above; the question is another way in.
An answer that says food keeps without a refrigerator carries the storage line under it (`lib/editorial/foodSafety.ts`):
"This is what the source reports, not storage advice. Food-safety agencies say to refrigerate perishable food within two
hours." with a link to the FDA. The audit fails on a claim without it.

**The notice under the description** (an entry with no verified statement): "This entry started from Wikipedia and has
not been checked against a source yet…" only while the page cites no independent source. Once it does: "Details with a
number on this page rest on the source with that number. The rest has not been checked yet, so treat it as a starting
point."

Chapters never move and never disappear: one without records says so in one line. H3 names a part, from one dictionary
(`DISH_CHAPTER_STRINGS`). Every anchor the page has ever used still resolves.

## 3. Layout

**Wrap:** max 1320 px; inline padding 40 px (20 px below 600 px). Logical properties everywhere, so `ar` mirrors.

**First screen:** ≥ 900 px a two-column grid (text 5fr · cover 7fr, gap `--space-7`); below 900 px one column with the
cover full-bleed directly under the native name.

**Body (everything after the first screen):**
- **≥ 1200 px:** `grid-template-columns: var(--rail-w) minmax(0,1fr)`, gap `--space-8`. The rail is a vertical,
  sticky `nav` in column 1: mono caps heading "On this page", links at 15 px, the active link ink 600 with a 2px
  terracotta bar on its inline-start edge.
- **< 1200 px:** one column. The rail becomes a horizontal sticky bar under the masthead, height `--rail-h`, scrolling
  sideways with snap; active link has a 2px terracotta underline; links ≥ 44 px tall.
- **Margin notes:** ≥ 1280 px a cited sentence has its source beside it in the margin (`MarginNote`, `aria-hidden`: the
  ledger is the accessible copy). Below 1280 px each chapter ends with a drawer, "Sources for this chapter (‹n›)".
- Prose is capped at `--measure` (68ch). Maps, the anatomy, card grids and the Connections columns use the full column.

**Section rhythm:** `border-top: 1px solid var(--line)`, `padding-block: var(--space-8)` (≥ 900 px) / `--space-7`.
Kicker → H2 `--space-2`; H2 → lede `--space-3`; lede → content `--space-6`; list items `--space-5`.
`html { scroll-padding-top: calc(var(--nav-h) + var(--rail-h) + var(--space-4)) }`.

**Type:** H1 `--fs-display-1` / 0.95 · native name `--script` · H2 `--fs-display-2` · chapter, venue and card titles
`--fs-display-3` (Instrument Serif) · H3 Work Sans 600 18 px · intro and ledes `--fs-lede` · body `--fs-body` / 1.6 ·
notes, captions, scope notes `--fs-small` `--sub` · kickers and meta `--fs-meta` mono caps `--tracking-caps`.

## 4. Each section

### 4.1 First screen (`DishHeader`) — DOM order is reading order
1. Breadcrumb: Dishes › ‹Family› › ‹Dish› (no family: Dishes › ‹Dish›).
2. Eyebrow: `Dish · ‹Family› · ‹Course›` — reads `family` and `course` from `dimensions` first (falling back to legacy course categories); leave out a missing part; never "No evidence" here.
3. H1, then the **native name** in its own script (`lang`, `dir`; RTL gets `unicode-bidi: isolate`).
4. Cover (3:2, LCP, `fetchpriority=high`, rendered once) with caption; a generated image reads "‹caption› · Illustration".
5. Intro (`--fs-lede`, 35–70 words).
6. **Made with:** 6–8 chips by structural role (base · protein and starch · aromatics · acid and seasoning), read from the
   ingredients and the anatomy plate together (`editorial/madeWith.ts`). What the drawing shows comes first; the list
   fills the rest. What only one form uses goes to the variants table.
   No records, no chips: nothing is guessed. Below 900 px one sideways-scrolling row.
7. **Actions**, each only when its count > 0: outline pill "Eat it · ‹n› places · ‹m› historic venues" → Where;
   "Cook it · ‹n› recipes" → Recipes; text link "Follow its history · ‹n› chapters →"; "See ‹n› forms →" when n ≥ 4.
   Below 900 px the pills are full width, 48 px.
8. **Facts** `<dl>`, always all five rows, 9rem label column, hairline under each row but the last:
   Associated with (place; "Unverified" only when no documented record on the page places the dish there,
   `editorial/countryStatus.ts`) · Family (link, or "Not yet classified") · Served as (reads `serving`, `course`, or `context`) · Technique (closed list with
   rules per family, `editorial/technique.ts`: a soup is never braised) ·
   Also called (≤ 5 names in `lang`, then `+N` as `<details>`). An empty row reads **"No evidence"**.
9. *(Flavor and serving moved to chapters 1 and 4.)*
10. **Geographic divergence & disambiguation banner (`DishDivergenceBanner`)**, rendered directly above the facts table only when a dish carries Tier 1–4 divergence metadata or a `parentHub` link: Tier 4 lexical homonyms use `--evidence-disputed-bg` with an explicit false-friend warning and direct links to each distinct regional dish; Tier 1–3 hubs show a quiet `--bg-soft` scope summary; child variants link back to their parent hub (`Part of ‹Hub›`).

### 4.2 Essence & flavor (`EssenceBody`)
Portrait line (`--fs-display-3`), long description at `--measure`, flavor and texture tags. A source about one form
cannot support the whole dish: the tags then read "Unverified", the source moves to that form's row, and a line links to
the table. A gallery row of up to 4 figures stays in the first screen.

### 4.3 Sourced sentences (`StatementList`)
A record is a sentence with a superscript, not a card. Meta line only for a place or period the reader would not assume.
**Quiet baseline, loud exceptions:** Documented and Likely show no badge; **Disputed**, **Oral tradition** and
**Unverified** do. What a record does not establish is in the ledger.
**Language:** page copy is in the page's locale. Above 15% foreign-script letters a string is a quotation, shown only as
"Original source (‹Language›)". A record with no translation says so.
A community account names its teller.

### 4.4 What's in it (`DishMadeOf` + `AnatomyFigure`)
**With a plate:** figure (7fr) beside a numbered legend (5fr); below 900 px figure full width, legend under it.
Markers sit at `x_pct`/`y_pct` (anatomy number style). Selecting a marker or a legend row highlights both
(`data-active`; the row gets `aria-current="true"` and an `--accent-soft` ground). Esc clears. Works without hover and,
as anchors, without JS. Legend rows link to the ingredient page and show `[n]` when cited.
Caption: "Editorial diagram · AI-assisted". The tool and model stay internal. A part shows its own native name or none:
never the dish's, and only in a script its country uses.
**Ingredients:** H3 "Also in it" (only what is not in the legend) or, without a plate, H3 "Ingredients";
H3 "Prepared components". 2 columns, links, "optional" / "regional variation" in `--sub`, never quantities. Compound ingredients with recorded component breakdowns render a quiet inline "Made from:" sub-list of clickable component links beside their inline `EvidenceLabel`.
**Without a plate** the ingredients are grouped into the four Tier-2 layers (Base & medium · Aromatics & seasoning ·
Core & carrier · Optional & finishing); a layer with nothing in it is not rendered.

### 4.5 Where it belongs (`DishWhere`, `HistoricVenues`, `DishNearby`, `DishMap`)
Lede: "The places this dish is associated with, and what each association rests on."
List (5fr) beside the map (7fr, sticky within the section); below 900 px list first, then map at 4:3.
**Place entry:** name (link, 18 px 600, dates for historical places) · relationship kind in teal mono caps + evidence
label · its source numbers · explanation ≤ 25 words. The name links to `/places/<slug of the name>`, never to the ISO
code. Groups: "Where the dish is at home" (emergence, earliest record, established tradition) → "Where it travelled" (adaptation, later introduction; dashed mark)
→ unverified legacy. Every row is about this dish.
**Map:** it draws the places of the list beside it, never the dish's stored origin point. Associated places teal (an area at the source's precision: a country shaded whole, a region a circle at its centre, a city a point), venues small ink squares, a solid pin only for a
town or region a source names (owner's decision, 2026-12-30). Under the map one line says what the pin rests on, or "Country only: no town or region is recorded for this dish yet." `mapMarksFor()` in `lib/placePins.ts` decides, `cooperativeGestures`, "Skip the map" link, OSM credit; on WebGL failure the text
"The map couldn't load. Every place is listed beside it."
**Historic venues** (H3, only when ≥ 1): name in its script, place · years, role in words (Credited with the dish ·
Earliest record found · Long association), status ("Status not checked" unless checked within 12 months), source.
Two or more `credited_with` → grouped under "Competing claims" with a Disputed label; no winner.
**Find it near you** (last block, on the ink ground, `--bg` text): city field, Search, "Use my location". Copy: "A live search of OpenStreetMap kitchens … Not a
recommendation." Never ratings, prices, booking links or Google data.

### 4.6 History (`DishHistory`, `JourneyMap`)
Lede: "Records of ‹Dish› across time and place, with dates as precise as each source allows." plus "The earliest
surviving record is not the moment of invention."
1. **The name over time** (H3, only with ≥ 2 forms): forms joined by thin rules, never arrows.
2. **Chapters** `<ol>`: chapter number (terracotta circle) on a vertical hairline · date (mono, as precise as the
   source) · title (`--fs-display-3`) · meta `‹place› · ‹role› · ‹evidence kind›` · label ≤ 45 words ·
   source number, a badge only for an exception, "Original source" · "Next: ‹…› →".
   Above the timeline, the **register callout** (`RegisterCallout`): one row per official register. A bid, a dossier or a
   promise is not an entry. Below it, "Name and meaning" and "Where it stands today".
3. **Stories told about it** (only with stories; conflicting ones open with "These accounts conflict. Each is shown
   with its source; none is preferred.").
4. **What the records don't show yet** (dashed box): the gap, "Searched: ‹where› (‹when›).", "Add a source →".

**Journey map:** ≥ 1200 px and ≥ 2 located chapters → chapters 7fr beside a sticky map 5fr; the active chapter's point
grows, the others show as outlined circles (never by opacity: it fails contrast). Lines only for recorded movements.
900–1199 px: map above the chapters. < 900 px: a 96×64 static locator beside each date, the first 3 chapters, then
"Chapters 04–‹n›: ‹first place, year› to ‹last place, year› →" and a full-width "Show the journey on a map".

### 4.7 Regional variants (`VariantMatrix`)
One `<table>`: Form · What sets it apart · Base · Carries · On the palate. Each cell cites its own form's source: evidence
is scoped to (form, claim). Below 900 px each row becomes a labelled block. A form with its own page links to it. Plain
variant rows without research keep `DishVariants` under the table. Empty: "No regional forms recorded yet."

### 4.8 Connections (`DishConnections`)
Relationship key at the top right of the H2 row. Three equal columns (stacked < 900 px): **Resembles** (dashed mark;
mini cards with a reason ≤ 20 words, no history words) · **Influenced by** (terracotta arrow; reason + label; true
direction only) · **Same family** (mono caps; "‹Family› · classification only", then ≤ 3 members). Empty texts:
"No resemblance recorded." · "No recorded influence." · "Not yet classified." Diaspora on its own line below.
**Threads** (H3): rows of thread name (links to that dish; there is no `/threads/` page) · role and explanation ≤ 30 words · label; resemblance roles add
"Membership records a shared idea, not descent."

### 4.9 Recipes (`DishRecipes`)
Herb-green theme scoped to this section. Cards 3 per row ≥ 1200 px. Every recipe shows "not yet cooked by Gustale,
needs review" until confirmed. Empty: compact "No recipe yet. Browse recipes →".

### 4.10 Continue exploring
Up to four paths, each only when it returns something: Same thread · More from this family · Shares a key ingredient ·
Eaten in the same place. 3 mini cards each, then "All ‹n› →". No dish repeated from Variants or Connections;
deterministic order (with a cover first, then by name); never by popularity. Not in the rail.

### 4.11 Edit line and ledger (`EditLine`, `SourcesLedger`)
Edit line: "Curated by Alejandro · last updated ‹YYYY-MM-DD›"; the count only from 1 up, never "0 edits".
**Ledger:** one `<details>`, "Sources & provenance ledger · ‹n› sources". One number per document for the whole page,
`id="source-‹n›"`: title (link to `/sources/<id>`) · year, tier in public words, host · locators · "Supports:" back-links ·
"What this does not establish". A link to `#source-‹n›` opens it. Wikipedia is never a source for a claim.

### 4.12 The audit
`node --experimental-strip-types scripts/audit_dish_quality.ts` reads every page and record and counts eleven kinds of
defect. It shares its rules with the page. Run it after a content batch.

## 5. Density: the same template, any amount of data

`sectionDensity(pageData)` returns `empty | sparse | rich` per section. **Empty** = the compact form: no kicker,
H2 at `--fs-display-3` in a 14rem column, the empty line on its baseline to the right (below 900 px under it),
`padding-block: var(--space-5)`. The rail keeps the link in `--sub`. Empty lines, verbatim:

| Section | Empty line |
|---|---|
| Essence & flavor | No flavor record yet. |
| What's in it | No ingredients recorded yet. |
| Where it belongs | No place associations yet. |
| History | No dated history for ‹Dish› yet. Add a source → |
| Regional variants | No regional forms recorded yet. |
| Connections | No resemblance recorded · No recorded influence · Not yet classified. |
| Recipes | No recipe yet. Browse recipes → |

A failed fetch is not "empty": it reads "‹Section› couldn't be loaded for this version of the page."

## 6. Build order (WP-V3)

1. First screen + rail + section shells (`Section`, `EmptyState`) with today's content inside them.
2. Culture and What's in it. 3. Where it belongs (+ venues, nearby, map restyle). 4. History.
5. Variants, Connections, Recipes, Continue exploring, edit line, Sources. 6. Locale parity, cleanup, performance.
Each PR: parity table and 390/1440 screenshots of the fixtures (rich: `nasi-goreng`, `chongqing-hot-pot`; many forms:
`ramen`; right-to-left: `maqluba`; sparse: a dish with only an intro) and the live page.

## 7. Direction 2 on the dish page (Sabi and the warmer look)

Renders: `reference/v2-dish-*.jpg`. Everything above stays; these are added:
- Every H2 gets the hand-inked stroke under it (`InkRule`); sections use `padding-block: 80px` on desktop.
- **First screen:** one Sabi guide line between the actions and the facts: "Start with who eats it, or follow its
  paper trail. I'll stop wherever a source does."
- **Culture:** a spot illustration (archival ink) at the top right of the section header, ≥ 900 px only.
- **History:** "Stories told about it" empty → Sabi: "No stories recorded yet. If you've heard one, I'd love to know
  where it was written down." Gap lines are shown beside Sabi (framing per SABI.md §3).
- **Recipes empty:** Sabi: "No Gustale recipe for this one yet. I'm keeping watch." + "Browse recipes →".
- **A newly added dish:** a Sabi line above the intro ("This dish has only just arrived. Its page grows as sources are
  found."), and the empty lines of §5 for Culture, History and Recipes are spoken by Sabi:

| Section | Sabi's empty line |
|---|---|
| Culture | I haven't found who eats it, or when, yet. · *Know a source? Add it →* |
| History | No dated record found yet. The trail starts with your source. · *Add a source →* |
| Variants | No other forms recorded yet. |
| Recipes | No recipe yet. I'm keeping watch. |

What's in it, Where it belongs and Connections keep their plain empty lines. Sabi never appears inside a claim, a
label, a fact row or a source.

## 8. Performance and accessibility (non-negotiable)

LCP ≤ 2.5 s · CLS ≤ 0.05 · INP ≤ 200 ms · initial JS ≤ 50 KB gzip (MapLibre excluded, loaded only near the viewport) ·
self-hosted woff2 fonts with `font-display: swap`. WCAG 2.2 AA: one H1, an H2 per section; landmarks; labels are text,
never colour alone; targets ≥ 44 px on touch; focus never hidden under the sticky bars; works with JS off; 200% zoom
and 320 px with no sideways scroll except the deliberate scroll rows; native scripts render with no tofu.
